import { afterEach, describe, expect, it, vi } from "vitest";

import { announceSendAccepted, focusByApp, isAppFocusMove } from "../conversationAppFocus";
import { useConversationComposerFocus } from "../useConversationComposerFocus";

// Render the hook with stable refs. After each commit the changed layout
// effects run first and the changed passive effects after them, as in React.
const hooks = vi.hoisted(() => {
  const refs: { current: unknown }[] = [];
  const effects: { deps?: readonly unknown[]; cleanup?: void | (() => void) }[] = [];
  const pending = { layout: [] as (() => void)[], passive: [] as (() => void)[] };
  const cursor = { ref: 0, effect: 0 };
  const effect = (kind: "layout" | "passive") => (run: () => void | (() => void), deps?: readonly unknown[]) => {
    const index = cursor.effect++;
    const previous = effects[index];
    if (deps && previous?.deps?.length === deps.length &&
        deps.every((value, i) => Object.is(value, previous.deps![i]))) return;
    pending[kind].push(() => {
      previous?.cleanup?.();
      effects[index] = { deps, cleanup: run() };
    });
  };
  return { refs, effects, pending, cursor, effect };
});
vi.mock("react", async original => ({
  ...await original<typeof import("react")>(),
  useRef: (initial: unknown) => hooks.refs[hooks.cursor.ref++] ??= { current: initial },
  useEffect: hooks.effect("passive"),
  useLayoutEffect: hooks.effect("layout"),
}));

// What a focus() call on a test element does; each setup supplies its own.
let takeFocus: ((element: TestElement) => void) | null = null;
afterEach(() => {
  for (const entry of hooks.effects) entry.cleanup?.();
  hooks.refs.length = hooks.effects.length = hooks.pending.layout.length = hooks.pending.passive.length = 0;
  takeFocus = null;
  vi.unstubAllGlobals();
});

// Supply selector matches for each test element and walk its actual test ancestry.
class TestElement {
  constructor(
    readonly tag: string,
    readonly parentElement?: TestElement,
    readonly selectors: string[] = [],
  ) {}
  matches(query: string) {
    return query.toLowerCase().replace(/["']/g, "").split(/,\s*/)
      .some(selector => {
        const [include, exclude] = selector.replace(/\)$/, "").split(":not(");
        return (include === this.tag || this.selectors.includes(include)) &&
          (!exclude || !this.selectors.includes(exclude));
      });
  }
  closest(query: string): TestElement | null {
    return this.matches(query) ? this : this.parentElement?.closest(query) ?? null;
  }
  contains(other: TestElement | undefined): boolean {
    return other !== undefined && (other === this || this.contains(other.parentElement));
  }
  getClientRects() { return [{}]; }
  focus(options?: FocusOptions) {
    void options;
    takeFocus?.(this);
  }
}
const asHtml = (element: TestElement | null) => element as unknown as HTMLElement | null;

type FocusState = Pick<Parameters<typeof useConversationComposerFocus>[0],
  "sendSequence" | "busy" | "replyId" | "dialogOpen">;
type CommitSteps = Readonly<{ beforeLayout?: () => void; betweenEffects?: () => void }>;

function FocusProbe(props: Parameters<typeof useConversationComposerFocus>[0]) {
  useConversationComposerFocus(props);
  return null;
}

function setup(mediaQueries = ["(hover: hover) and (pointer: fine)"], firstRender = true) {
  const html = new TestElement("html");
  const body = new TestElement("body", html);
  const transcript = new TestElement("div", body, ["[role=log]", "[tabindex]"]);
  const dialogs: TestElement[] = [];
  const doc = Object.assign(new EventTarget(), {
    documentElement: html, body, activeElement: body,
    querySelectorAll: (query: string) => dialogs.filter(dialog => dialog.matches(query)),
  });
  const frames = new Map<number, FrameRequestCallback>();
  let nextFrame = 0;
  const requestAnimationFrame = (callback: FrameRequestCallback) => {
    frames.set(++nextFrame, callback);
    return nextFrame;
  };
  const cancelAnimationFrame = (id: number) => frames.delete(id);
  const matchMedia = (query: string) => ({
    matches: mediaQueries.includes(query),
  });
  const win = Object.assign(new EventTarget(), { document: doc, requestAnimationFrame, cancelAnimationFrame, matchMedia });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("window", win);
  vi.stubGlobal("Element", TestElement);
  vi.stubGlobal("getComputedStyle", () => ({ display: "block", visibility: "visible" }));

  function dispatch(target: TestElement, type: string, props = {}) {
    const event = Object.assign(new Event(type, { cancelable: true }), props);
    Object.defineProperty(event, "target", { value: target });
    doc.dispatchEvent(event);
    return event;
  }
  // Focus that arrives with no mark: a press, a key, a screen reader, a test.
  function focus(target: TestElement) {
    doc.activeElement = target;
    dispatch(target, "focusin");
  }
  takeFocus = focus;
  // Focus the app places through its shared helper.
  const appFocus = (target: TestElement) => focusByApp(asHtml(target), { preventScroll: true });
  // A real press: pointerdown, then the browser moves focus to the target.
  function press(target: TestElement, focusTarget = target) {
    dispatch(target, "pointerdown");
    if (doc.activeElement !== focusTarget) focus(focusTarget);
  }
  // The window or tab is left, then returned to: the browser sends focusin
  // again for the element that already held focus.
  function leaveAndReturn(returnTo = doc.activeElement) {
    win.dispatchEvent(new Event("blur"));
    doc.activeElement = returnTo;
    dispatch(returnTo, "focusin");
  }
  const field = Object.assign(new TestElement("textarea", body), {
    value: "", selectionStart: 0, selectionEnd: 0, disabled: false, maxLength: 600,
    focus: vi.fn(() => focus(field)),
    setRangeText(text: string, start: number, end: number) {
      field.value = field.value.slice(0, start) + text + field.value.slice(end);
      field.selectionStart = field.selectionEnd = start + text.length;
    },
  });
  const args = {
    composerRef: { current: field as unknown as HTMLTextAreaElement },
    transcriptRef: { current: transcript as unknown as HTMLDivElement },
    sendSequence: 0, busy: false, replyId: "saved" as string | null, dialogOpen: false,
    onDraftChange: vi.fn(),
  };
  function render(next: Partial<FocusState> = {}, steps: CommitSteps = {}) {
    Object.assign(args, next);
    hooks.cursor.ref = hooks.cursor.effect = 0;
    FocusProbe(args);
    steps.beforeLayout?.();
    for (const commit of hooks.pending.layout.splice(0)) commit();
    steps.betweenEffects?.();
    for (const commit of hooks.pending.passive.splice(0)) commit();
  }
  function paint() {
    const callbacks = [...frames.values()];
    frames.clear();
    for (const callback of callbacks) callback(0);
  }
  function settle() {
    paint();
    paint();
  }
  // The screen accepts the Send first; React shows it as busy in a later commit.
  const send = (steps?: CommitSteps, continued = false) => {
    announceSendAccepted(continued);
    render({ sendSequence: args.sendSequence + 1, busy: true }, steps);
  };
  const reply = (replyId: string) => render({ busy: false, replyId });
  const key = (key: string, props = {}) => dispatch(doc.activeElement, "keydown", { key, ...props });
  const row = () => new TestElement("li", transcript, ["[tabindex]", "[tabindex=-1]"]);
  const heading = () => new TestElement("h1", body, ["[tabindex]", "[tabindex=-1]"]);
  if (firstRender) render();
  return { doc, win, body, transcript, dialogs, field, focus, appFocus, press, leaveAndReturn, key, row, heading,
    render, paint, settle, send, reply, args };
}

describe("message box focus on a Virtual Guide reply", () => {
  it("waits for the rendered reply and focuses once per successful send", () => {
    const f = setup();
    f.settle();
    expect(f.field.focus).not.toHaveBeenCalled();
    for (const reply of ["one", "two"]) {
      f.field.focus.mockClear();
      f.send();
      f.settle();
      expect(f.field.focus).not.toHaveBeenCalled();
      f.reply(reply);
      f.paint();
      expect(f.field.focus).not.toHaveBeenCalled();
      f.paint();
      expect(f.field.focus).toHaveBeenCalledOnce();
      expect(f.doc.activeElement).toBe(f.field);
      f.render();
      f.settle();
      expect(f.field.focus).toHaveBeenCalledOnce();
      f.focus(f.body);
    }
  });

  it("leaves focus alone after a failed send or a reload of saved replies", () => {
    const f = setup();
    f.send();
    f.render({ busy: false });
    f.settle();
    f.render({ busy: true });
    f.reply("reloaded");
    f.settle();
    expect(f.field.focus).not.toHaveBeenCalled();
  });

  it("remembers a reply rendered before the pending send clears", () => {
    const f = setup();
    f.send();
    f.render({ replyId: "new" });
    f.settle();
    expect(f.field.focus).not.toHaveBeenCalled();
    f.render({ busy: false });
    f.settle();
    expect(f.doc.activeElement).toBe(f.field);
  });

  it.each([
    { device: "touch-only device", media: ["(any-pointer: coarse)"] },
    { device: "tablet with a trackpad", media: ["(hover: hover) and (pointer: fine)", "(any-pointer: coarse)"] },
  ])("keeps the keyboard closed on a $device after a reply", ({ media }) => {
    const f = setup(media);
    f.send();
    f.reply("new");
    f.settle();
    expect(f.field.focus).not.toHaveBeenCalled();
  });

  it("focuses the message box when the original Send control still has focus", () => {
    const f = setup();
    f.press(new TestElement("button", f.body));
    f.send();
    f.reply("new");
    f.settle();
    expect(f.doc.activeElement).toBe(f.field);
  });
});

describe("who moved focus since the Send", () => {
  it.each(["before", "during"])("gives way when the app placed focus on a transcript row (%s the Send)", stage => {
    const f = setup();
    const row = f.row();
    if (stage === "before") f.appFocus(row);
    f.send();
    if (stage === "during") f.appFocus(row);
    expect(f.doc.activeElement).toBe(row);
    f.reply("new");
    f.settle();
    expect(f.field.focus).toHaveBeenCalledOnce();
    expect(f.doc.activeElement).toBe(f.field);
  });

  it("keeps focus a screen reader moved to the same row with no key or press", () => {
    const f = setup();
    const row = f.row();
    f.send();
    f.focus(row);
    f.reply("new");
    f.settle();
    expect(f.doc.activeElement).toBe(row);
    expect(f.field.focus).not.toHaveBeenCalled();
  });

  it("marks only the app's own call: the mark is gone when the call returns", () => {
    const f = setup();
    const row = f.row();
    const seen: boolean[] = [];
    f.doc.addEventListener("focusin", () => seen.push(isAppFocusMove()));
    expect(f.appFocus(row)).toBe(true);
    expect(isAppFocusMove()).toBe(false);
    f.focus(f.heading());
    expect(seen).toEqual([true, false]);
    expect(focusByApp(null)).toBe(false);
  });

  it("gives way to the box when a key came just before the Send and the app then placed focus", () => {
    const f = setup();
    const row = f.row();
    f.key("Enter");
    f.send();
    f.appFocus(row);
    f.reply("new");
    f.settle();
    expect(f.doc.activeElement).toBe(f.field);
  });

  // Review 896, finding 10. The mark covers the whole focus() call the app makes, so a redirect made inside
  // it (a control whose own focus handler passes the focus on) is the app's move too, not the person's. That
  // is intended; no current focus target redirects.
  it("ignores a redirect made inside a focus() the app makes: the reply still takes focus to the message box", () => {
    const f = setup();
    const row = f.row();
    const destination = f.row();
    Object.assign(row, { focus: () => { f.focus(row); destination.focus(); } });
    f.send();
    expect(f.appFocus(row)).toBe(false);
    expect(f.doc.activeElement).toBe(destination);
    f.reply("new");
    f.settle();
    expect(f.field.focus).toHaveBeenCalledOnce();
    expect(f.doc.activeElement).toBe(f.field);
  });

  it("counts the same redirect as the person's move when the person, not the app, started it", () => {
    const f = setup();
    const row = f.row();
    const destination = f.row();
    Object.assign(row, { focus: () => { f.focus(row); destination.focus(); } });
    f.send();
    row.focus();
    f.reply("new");
    f.settle();
    expect(f.field.focus).not.toHaveBeenCalled();
    expect(f.doc.activeElement).toBe(destination);
  });

  it("does not take the app's focus as the person's when a key was pressed during the Send", () => {
    const f = setup();
    const row = f.row();
    f.send();
    f.key("Shift");
    f.appFocus(row);
    f.reply("new");
    f.settle();
    expect(f.doc.activeElement).toBe(f.field);
  });

  it("respects the person's click on the conversation heading during Send", () => {
    const f = setup();
    const heading = f.heading();
    f.send();
    f.press(heading);
    f.reply("new");
    f.settle();
    expect(f.doc.activeElement).toBe(heading);
    expect(f.field.focus).not.toHaveBeenCalled();
  });

  it("respects a press on the element that already holds focus", () => {
    const f = setup();
    const heading = f.heading();
    f.appFocus(heading);
    f.send();
    f.press(new TestElement("span", heading), heading);
    f.reply("new");
    f.settle();
    expect(f.doc.activeElement).toBe(heading);
    expect(f.field.focus).not.toHaveBeenCalled();
  });

  it("keeps focus moved directly to the transcript during Send", () => {
    const f = setup();
    f.send();
    f.focus(f.transcript);
    f.reply("new");
    f.settle();
    expect(f.doc.activeElement).toBe(f.transcript);
  });

  it.each(["confirmation", "follow-up"])("honors a focus move during the Waypoint %s", stage => {
    const f = setup();
    const privacy = new TestElement("button", f.body);
    f.render({ busy: true, dialogOpen: true });
    if (stage === "confirmation") f.focus(privacy);
    f.render({ sendSequence: 1, dialogOpen: false });
    if (stage === "follow-up") f.focus(privacy);
    f.reply("new");
    f.settle();
    expect(f.doc.activeElement).toBe(privacy);
  });

  it.each(["input", "button", "select"])("honors a focus move to a %s even after blur", tag => {
    const f = setup();
    f.send();
    f.focus(new TestElement(tag, f.body));
    f.focus(f.body);
    f.reply("new");
    f.settle();
    expect(f.field.focus).not.toHaveBeenCalled();
  });

  it("honors focus changes between showing the reply and the next frame", () => {
    const f = setup();
    f.send();
    f.reply("new");
    f.paint();
    const link = new TestElement("a", f.body, ["a[href]"]);
    f.focus(link);
    f.settle();
    expect(f.doc.activeElement).toBe(link);
  });

  it("treats a press on the page itself as no move", () => {
    const f = setup();
    f.send();
    f.press(f.body);
    f.reply("new");
    f.settle();
    expect(f.doc.activeElement).toBe(f.field);
  });

  it("does not count the browser's own focusin when the window is left and returned to", () => {
    const f = setup();
    const row = f.row();
    f.send();
    f.appFocus(row);
    f.leaveAndReturn();
    f.reply("new");
    f.settle();
    expect(f.doc.activeElement).toBe(f.field);
  });

  it("skips only the first focusin after the return", () => {
    const f = setup();
    const row = f.row();
    f.send();
    f.appFocus(row);
    f.leaveAndReturn();
    // Focus falls to the page with no focusin; the same row then takes focus again.
    f.doc.activeElement = f.body;
    f.focus(row);
    f.reply("new");
    f.settle();
    expect(f.doc.activeElement).toBe(row);
    expect(f.field.focus).not.toHaveBeenCalled();
  });

  // Review 644 (medium) and review 893 (finding 3): only the browser's immediate restoration is exempt.
  it("counts a deliberate move back to the same element when the return restored nothing", () => {
    const f = setup();
    const row = f.row();
    f.send();
    f.appFocus(row);
    f.win.dispatchEvent(new Event("blur"));
    f.win.dispatchEvent(new Event("focus"));
    // A frame passes with no restoration focusin; then a screen reader moves to the same row.
    f.paint();
    f.focus(row);
    f.reply("new");
    f.settle();
    expect(f.doc.activeElement).toBe(row);
    expect(f.field.focus).not.toHaveBeenCalled();
  });

  // Review 899, finding 1: the window is left while a row holds focus, focus falls to the page with no
  // restoration, and on return the person presses that same row before the next frame.
  it("counts a press on the same row made right after the return, before the first frame", () => {
    const f = setup();
    const row = f.row();
    f.send();
    f.appFocus(row);
    f.win.dispatchEvent(new Event("blur"));
    f.doc.activeElement = f.body;
    f.win.dispatchEvent(new Event("focus"));
    f.press(row);
    f.reply("new");
    f.settle();
    expect(f.doc.activeElement).toBe(row);
    expect(f.field.focus).not.toHaveBeenCalled();
  });

  it("counts a press on the same row made while the window is still marked as left", () => {
    const f = setup();
    const row = f.row();
    f.send();
    f.appFocus(row);
    f.win.dispatchEvent(new Event("blur"));
    f.doc.activeElement = f.body;
    // The press that brings the window back can arrive before the window's own focus event.
    f.press(row);
    f.win.dispatchEvent(new Event("focus"));
    f.reply("new");
    f.settle();
    expect(f.doc.activeElement).toBe(row);
    expect(f.field.focus).not.toHaveBeenCalled();
  });

  it("still skips the browser's own restoration that comes with the return", () => {
    const f = setup();
    const row = f.row();
    f.send();
    f.appFocus(row);
    f.win.dispatchEvent(new Event("blur"));
    f.win.dispatchEvent(new Event("focus"));
    f.focus(row);
    f.paint();
    f.reply("new");
    f.settle();
    expect(f.doc.activeElement).toBe(f.field);
  });

  it("starts the exemption anew when the window is left again before the frame", () => {
    const f = setup();
    const row = f.row();
    f.send();
    f.appFocus(row);
    f.win.dispatchEvent(new Event("blur"));
    f.win.dispatchEvent(new Event("focus"));
    f.win.dispatchEvent(new Event("blur"));
    // The frame of the first return passes while the window is away again: it must not end the exemption.
    f.paint();
    f.win.dispatchEvent(new Event("focus"));
    f.focus(row);
    f.reply("new");
    f.settle();
    expect(f.doc.activeElement).toBe(f.field);
  });

  it("counts a return that lands on another element than the one that held focus", () => {
    const f = setup();
    const heading = f.heading();
    f.send();
    f.appFocus(f.row());
    f.leaveAndReturn(heading);
    f.reply("new");
    f.settle();
    expect(f.doc.activeElement).toBe(heading);
    expect(f.field.focus).not.toHaveBeenCalled();
  });
});

describe("focus tracking is tied to its own Send", () => {
  it("lets a second Send before the first reply's second frame keep its own state", () => {
    const f = setup();
    f.send();
    f.reply("one");
    f.paint();
    f.send();
    f.settle();
    expect(f.field.focus).not.toHaveBeenCalled();
    f.reply("two");
    f.paint();
    expect(f.field.focus).not.toHaveBeenCalled();
    f.paint();
    expect(f.field.focus).toHaveBeenCalledOnce();
    expect(f.doc.activeElement).toBe(f.field);
  });

  it("keeps a move made during the second Send when the first reply's frames were still waiting", () => {
    const f = setup();
    const heading = f.heading();
    f.send();
    f.reply("one");
    f.paint();
    f.send();
    f.press(heading);
    f.settle();
    f.reply("two");
    f.settle();
    expect(f.doc.activeElement).toBe(heading);
    expect(f.field.focus).not.toHaveBeenCalled();
  });

  it.each(["beforeLayout", "betweenEffects"] as const)(
    "keeps a move made between the accepted Send and the busy commit (%s)", step => {
      const f = setup();
      const heading = f.heading();
      f.send({ [step]: () => f.focus(heading) });
      f.reply("new");
      f.paint();
      expect(f.doc.activeElement).toBe(heading);
      f.paint();
      expect(f.doc.activeElement).toBe(heading);
      expect(f.field.focus).not.toHaveBeenCalled();
    },
  );

  it("credits a move made right after the second Send is accepted to that Send, not the first", () => {
    const f = setup();
    const heading = f.heading();
    f.send();
    f.reply("one");
    f.paint();
    f.send({ beforeLayout: () => f.focus(heading) });
    f.reply("two");
    f.settle();
    expect(f.doc.activeElement).toBe(heading);
    expect(f.field.focus).not.toHaveBeenCalled();
  });

  it("keeps the watch through the automatic follow-up Send of a Waypoint answer", () => {
    const f = setup();
    const privacy = new TestElement("button", f.body);
    announceSendAccepted(false);
    f.render({ busy: true }, { beforeLayout: () => f.focus(privacy) });
    f.send(undefined, true);
    f.reply("new");
    f.settle();
    expect(f.doc.activeElement).toBe(privacy);
    expect(f.field.focus).not.toHaveBeenCalled();
  });

  // Review 653, the Retry gap: a failed Send's last effect can run about a frame after its commit. A Retry
  // accepted in that frame has opened its own watch, which that late effect must not clear.
  it("keeps a move made right after a Retry is accepted within a frame of the failed Send", () => {
    const f = setup();
    const privacy = new TestElement("button", f.body);
    f.send();
    // The failure's commit (no new reply); Retry is accepted and the person moves before its passive effects run.
    f.render({ busy: false }, { betweenEffects: () => {
      announceSendAccepted(false);
      f.focus(privacy);
    } });
    // The Retry's busy commit, heard already: the busy-commit fallback must not replace its watch.
    f.render({ sendSequence: f.args.sendSequence + 1, busy: true });
    f.reply("new");
    f.settle();
    expect(f.doc.activeElement).toBe(privacy);
    expect(f.field.focus).not.toHaveBeenCalled();
  });

  it("still returns focus to the box after a Retry accepted within a frame of the failed Send when the person did not move", () => {
    const f = setup();
    f.send();
    f.render({ busy: false }, { betweenEffects: () => announceSendAccepted(false) });
    f.render({ sendSequence: f.args.sendSequence + 1, busy: true });
    f.reply("new");
    f.settle();
    expect(f.doc.activeElement).toBe(f.field);
    expect(f.field.focus).toHaveBeenCalledOnce();
  });

  // Review 653, the first-appearance gap: the listeners are installed in the commit that first draws the
  // message box, so a reply choice activated before the first passive effects run is heard.
  it("hears a Send accepted, and the person's move, in the first frame of a saved conversation", () => {
    const f = setup(undefined, false);
    const heading = f.heading();
    f.render({}, { betweenEffects: () => {
      announceSendAccepted(false);
      f.focus(heading);
    } });
    f.render({ sendSequence: f.args.sendSequence + 1, busy: true });
    f.reply("new");
    f.settle();
    expect(f.doc.activeElement).toBe(heading);
    expect(f.field.focus).not.toHaveBeenCalled();
  });

  // The busy-commit fallback (the second Claude review of round 6): a wait whose acceptance this hook did not
  // hear is still watched from its busy commit, and the fallback never replaces a watch already open.
  it("watches a wait it did not hear being accepted from the busy commit on", () => {
    const f = setup();
    const heading = f.heading();
    f.render({ sendSequence: f.args.sendSequence + 1, busy: true });
    f.focus(heading);
    f.reply("one");
    f.settle();
    expect(f.doc.activeElement).toBe(heading);
    expect(f.field.focus).not.toHaveBeenCalled();
    // And with no move during such a wait, the reply still brings focus to the box.
    f.focus(f.body);
    f.render({ sendSequence: f.args.sendSequence + 1, busy: true });
    f.reply("two");
    f.settle();
    expect(f.doc.activeElement).toBe(f.field);
    expect(f.field.focus).toHaveBeenCalledOnce();
  });

  it("keeps an older reply's frame from using or closing a later Send's state", () => {
    const f = setup();
    f.send();
    f.reply("one");
    f.paint();
    // The first reply's second frame runs inside the second Send's commit,
    // after the layout effects and before the passive cleanup cancels it.
    f.send({ betweenEffects: () => f.paint() });
    expect(f.field.focus).not.toHaveBeenCalled();
    f.reply("two");
    f.settle();
    expect(f.field.focus).toHaveBeenCalledOnce();
    expect(f.doc.activeElement).toBe(f.field);
  });

  it("does not carry a move made while the first reply's frames waited into the second Send", () => {
    const f = setup();
    const heading = f.heading();
    f.send();
    f.reply("one");
    f.paint();
    f.press(heading);
    f.send();
    f.reply("two");
    f.settle();
    expect(f.doc.activeElement).toBe(f.field);
  });

  it("forgets a move made during an earlier Send once a later Send is accepted", () => {
    const f = setup();
    const heading = f.heading();
    f.send();
    f.press(heading);
    f.reply("one");
    f.settle();
    expect(f.doc.activeElement).toBe(heading);
    f.send();
    f.reply("two");
    f.settle();
    expect(f.doc.activeElement).toBe(f.field);
  });

  it("hears a move made after the reply is shown and before its second frame", () => {
    const f = setup();
    const row = f.row();
    f.send();
    f.reply("new");
    f.paint();
    f.focus(row);
    f.paint();
    expect(f.doc.activeElement).toBe(row);
    expect(f.field.focus).not.toHaveBeenCalled();
  });
});

describe("the strip's stand-in for a control that left the screen", () => {
  it.each(["beforeLayout", "betweenEffects"] as const)(
    "gives way to the box when the strip moved focus in the busy commit (%s)", step => {
      const f = setup();
      const heading = f.heading();
      f.send({ [step]: () => f.appFocus(heading) });
      expect(f.doc.activeElement).toBe(heading);
      f.reply("new");
      f.settle();
      expect(f.doc.activeElement).toBe(f.field);
    },
  );
});

describe("a screen dialog opened between the reply's two frames (review 644, medium)", () => {
  it("keeps focus out of the box when the final frame runs before the dialog commit's passive effects", () => {
    const f = setup();
    f.send();
    f.reply("new");
    f.paint();
    // The end review, the tour, the drawer or an offer box opens; the final frame fires before the effect
    // that would have cancelled it.
    f.render({ dialogOpen: true }, { betweenEffects: () => f.paint() });
    f.settle();
    expect(f.field.focus).not.toHaveBeenCalled();
    expect(f.doc.activeElement).not.toBe(f.field);
  });
});

describe("dialog exclusions for both focus behaviors", () => {
  it.each(["screen dialog", "dialog[open]", "[role=dialog]", "[role=alertdialog]"])(
    "preserves focus and keys with an open %s", selector => {
      const f = setup();
      f.send();
      if (selector === "screen dialog") f.render({ dialogOpen: true });
      else f.dialogs.push(new TestElement(selector === "dialog[open]" ? "dialog" : "div", f.body, [selector]));
      f.reply("new");
      f.settle();
      expect(f.key("a").defaultPrevented).toBe(false);
      expect(f.field.focus).not.toHaveBeenCalled();
      expect(f.args.onDraftChange).not.toHaveBeenCalled();
    },
  );
});

describe("typing into the message box from the conversation", () => {
  it.each(["background", "transcript", "transcript paragraph", "transcript row"])(
    "inserts the first letter once at the selection and keeps focus from the %s", origin => {
      const f = setup();
      const paragraph = new TestElement("p", f.transcript);
      f.focus(origin === "background" ? f.body : origin === "transcript" ? f.transcript
        : origin === "transcript row" ? f.row() : paragraph);
      Object.assign(f.field, { value: "a?z", selectionStart: 1, selectionEnd: 2 });
      expect(f.key("B", { shiftKey: true }).defaultPrevented).toBe(true);
      expect(f.args.onDraftChange).toHaveBeenCalledExactlyOnceWith("aBz");
      expect(f.doc.activeElement).toBe(f.field);
      expect(f.key("c").defaultPrevented).toBe(false);
    },
  );

  it.each([
    ["the conversation heading", "h1", ["[tabindex]", "[tabindex=-1]"]],
    ["an alert outside the transcript", "div", ["[role=alert]", "[tabindex]", "[tabindex=-1]"]],
    ["plain text outside the transcript", "p", []],
  ] as [string, string, string[]][])("leaves a letter typed on %s alone", (_name, tag, selectors) => {
    const f = setup();
    f.focus(new TestElement(tag, f.body, selectors));
    expect(f.key("a").defaultPrevented).toBe(false);
    expect(f.field.focus).not.toHaveBeenCalled();
    expect(f.args.onDraftChange).not.toHaveBeenCalled();
  });

  it.each([
    { device: "phone with a keyboard", media: ["(any-pointer: coarse)"] },
    { device: "tablet with a keyboard and trackpad", media: ["(hover: hover) and (pointer: fine)", "(any-pointer: coarse)"] },
  ])("leaves a letter alone on a $device", ({ media }) => {
    const f = setup(media);
    for (const origin of [f.body, f.transcript]) {
      f.focus(origin);
      expect(f.key("a").defaultPrevented).toBe(false);
    }
    expect(f.field.focus).not.toHaveBeenCalled();
    expect(f.args.onDraftChange).not.toHaveBeenCalled();
  });

  // Review 899, finding 4: while a Send awaits its reply the box is switched off, and a letter typed on the
  // page or the transcript must not replace the selected words kept in it.
  it("leaves a letter alone while the box is switched off, with the kept words selected", () => {
    const f = setup();
    Object.assign(f.field, { disabled: true, value: "Kept words", selectionStart: 0, selectionEnd: 10 });
    for (const origin of [f.body, f.transcript]) {
      f.focus(origin);
      expect(f.key("a").defaultPrevented).toBe(false);
    }
    expect(f.field.focus).not.toHaveBeenCalled();
    expect(f.field.value).toBe("Kept words");
    expect(f.args.onDraftChange).not.toHaveBeenCalled();
    // Usable again: the same letter replaces the selection, as before.
    Object.assign(f.field, { disabled: false });
    expect(f.key("a").defaultPrevented).toBe(true);
    expect(f.field.value).toBe("a");
    expect(f.args.onDraftChange).toHaveBeenCalledExactlyOnceWith("a");
  });

  // The held-key fix: only a fresh press starts typing from the page.
  it("held key: a repeated letter from the page or the transcript does not replace the selected kept words", () => {
    const f = setup();
    Object.assign(f.field, { value: "Kept words", selectionStart: 0, selectionEnd: 10 });
    for (const origin of [f.body, f.transcript]) {
      f.focus(origin);
      expect(f.key("a", { repeat: true }).defaultPrevented).toBe(false);
    }
    expect(f.field.focus).not.toHaveBeenCalled();
    expect(f.field.value).toBe("Kept words");
    expect(f.args.onDraftChange).not.toHaveBeenCalled();
    // The same letter, pressed afresh, replaces the selection as before.
    expect(f.key("a", { repeat: false }).defaultPrevented).toBe(true);
    expect(f.field.value).toBe("a");
    expect(f.args.onDraftChange).toHaveBeenCalledExactlyOnceWith("a");
  });

  it("held key: a letter held since the box was switched off types nothing when the box is usable again", () => {
    const f = setup();
    Object.assign(f.field, { disabled: true, value: "Kept words", selectionStart: 0, selectionEnd: 10 });
    f.focus(f.transcript);
    // The fresh press arrives while a Send is awaited: refused, as before.
    expect(f.key("a").defaultPrevented).toBe(false);
    // The reply arrives and the box is usable; the key is still down and repeats.
    Object.assign(f.field, { disabled: false });
    expect(f.key("a", { repeat: true }).defaultPrevented).toBe(false);
    expect(f.key("a", { repeat: true }).defaultPrevented).toBe(false);
    expect(f.field.value).toBe("Kept words");
    expect(f.args.onDraftChange).not.toHaveBeenCalled();
  });

  it("held key: a letter held inside the message box itself is never handled here, so it repeats as usual", () => {
    const f = setup();
    f.focus(f.field);
    f.field.focus.mockClear();
    // The box is not a place type-to-compose starts from: the browser types the letter and its repeats.
    expect(f.key("a").defaultPrevented).toBe(false);
    expect(f.key("a", { repeat: true }).defaultPrevented).toBe(false);
    expect(f.field.focus).not.toHaveBeenCalled();
    expect(f.args.onDraftChange).not.toHaveBeenCalled();
  });

  it("held key: composition keys are left alone as before, repeated or not", () => {
    const f = setup();
    f.focus(f.transcript);
    for (const repeat of [false, true]) {
      expect(f.key("a", { repeat, isComposing: true }).defaultPrevented).toBe(false);
      expect(f.key("a", { repeat, keyCode: 229 }).defaultPrevented).toBe(false);
    }
    expect(f.args.onDraftChange).not.toHaveBeenCalled();
  });

  it.each(["ctrlKey", "altKey", "metaKey"])("preserves a letter with %s", modifier => {
    const f = setup();
    expect(f.key("x", { [modifier]: true }).defaultPrevented).toBe(false);
    expect(f.field.focus).not.toHaveBeenCalled();
    expect(f.args.onDraftChange).not.toHaveBeenCalled();
  });

  it.each(["\u00e9", "\u{10400}"])("accepts the Unicode letter %s from the transcript", letter => {
    const f = setup();
    f.focus(f.transcript);
    expect(f.key(letter).defaultPrevented).toBe(true);
    expect(f.args.onDraftChange).toHaveBeenCalledExactlyOnceWith(letter);
    expect(f.doc.activeElement).toBe(f.field);
  });

  it.each(["Tab", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight", "PageUp", "PageDown",
    "Home", "End", " ", "Enter", "Escape", "/", "1", "\u{1f642}", "ab"])("preserves the native action for %j", key => {
    const f = setup();
    f.focus(f.transcript);
    expect(f.key(key).defaultPrevented).toBe(false);
    expect(f.field.focus).not.toHaveBeenCalled();
    expect(f.args.onDraftChange).not.toHaveBeenCalled();
  });

  it.each([
    ["button", []], ["a", ["a[href]"]], ["input", []], ["textarea", []], ["select", []],
    ["div", ["[role=button]"]], ["div", ["[contenteditable]", "[contenteditable=true]"]],
  ] as [string, string[]][])("preserves typing inside a %s %j control in the transcript", (tag, selectors) => {
    const f = setup();
    const control = new TestElement(tag, f.transcript, selectors);
    f.focus(tag === "button" || tag === "a" ? new TestElement("span", control) : control);
    expect(f.key("a").defaultPrevented).toBe(false);
    expect(f.field.focus).not.toHaveBeenCalled();
    expect(f.args.onDraftChange).not.toHaveBeenCalled();
  });
});
