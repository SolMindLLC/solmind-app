import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExplorerConversationConnectedScreen, type ConnectedConversationActions,
  type ConnectedConversationView } from "../ExplorerConversationConnectedScreen";
import { ExplorerConversationTour } from "../ExplorerConversationTour";
import { useConversationComposerFocus } from "../useConversationComposerFocus";
import { cardState } from "../../../../tests/browser/connectedCardFixture";

const hooks = vi.hoisted(() => ({ slots: [] as unknown[], cursor: 0, effects: [] as (() => unknown)[] }));
vi.mock("../useConversationComposerFocus", () => ({ useConversationComposerFocus: vi.fn() }));
vi.mock("react", async original => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => {
    const index = hooks.cursor++;
    if (!(index in hooks.slots)) hooks.slots[index] = typeof initial === "function" ? initial() : initial;
    return [hooks.slots[index], (next: unknown) => {
      hooks.slots[index] = typeof next === "function" ? next(hooks.slots[index]) : next;
    }];
  },
  useRef: (initial: unknown) => ({ current: initial ?? null }),
  useEffect: (effect: () => unknown) => { hooks.effects.push(effect); },
}));
type Props = { children?: ReactNode; choicesDismissed?: boolean; actions?: ConnectedConversationActions;
  onClose?: () => void; opener?: HTMLElement | null; onShowTour?: (invoker: HTMLElement) => void;
  returnTo?: { current: unknown }; openerLeaving?: boolean; type?: string;
  onClick?: (event: { currentTarget: unknown }) => void };
function elements(node: ReactNode): ReactElement<Props>[] {
  return Children.toArray(node).flatMap(child => isValidElement<Props>(child)
    ? [child, ...elements(child.props.children)] : []);
}
beforeEach(() => {
  hooks.slots = []; hooks.cursor = 0; hooks.effects = []; vi.stubGlobal("fetch", vi.fn());
  vi.stubGlobal("HTMLElement", class Element {});
  vi.stubGlobal("document", { activeElement: null });
});
afterEach(() => vi.unstubAllGlobals());

describe("Fixed tour choice interception", () => {
  function setup(overrides: Partial<ConnectedConversationView> = {},
    stateOverrides: Partial<NonNullable<ConnectedConversationView["state"]>> = {}) {
    const saved = cardState({ providerState: "available", compassSuggestionReplies: "available" });
    const state = { ...saved, messages: [...saved.messages.slice(0, -1), {
      ...saved.messages.at(-1)!, choices: [{ label: "Show me around" }, { label: "I have a question" }],
    }], ...stateOverrides };
    const view: ConnectedConversationView = { state, sendSequence: 0, busy: false, statusText: "", errorCode: null, lastCheckConfirmed: false, assistance: null,
      awaitingReply: false,
      sendingMessage: null,
      sendingFromComposer: false,
      errorMessage: null, signInRequired: false, uncertain: false, reloadAvailable: true, draft: "My draft", draftError: "",
      endReviewOpen: false, staleEndReview: false, ended: false, endBlocked: false, held: false, sendUnavailable: false,
      atMessageCapacity: false, ...overrides };
    const actions: ConnectedConversationActions = { onReload: vi.fn(), onRetry: vi.fn(), onDraftChange: vi.fn(),
      onSend: vi.fn(), onReviewEnd: vi.fn(), onConfirmEnd: vi.fn(), onKeepOpen: vi.fn(), onCommand: vi.fn(), onReplyChoice: vi.fn() };
    const headingRef = { current: null as HTMLHeadingElement | null };
    const render = () => {
      hooks.cursor = 0;
      return ExplorerConversationConnectedScreen({ view, actions, composerRef: { current: null }, headingRef });
    };
    // What the reply-choice button does: it hands itself over with its label.
    const choose = (label: string, invoker?: unknown) => elements(render()).find(element => element.props.choicesDismissed !== undefined)!
      .props.actions!.onReplyChoice(label, invoker as HTMLElement | undefined);
    // Draws the conversation area itself and presses the real "Show me around" button under the welcome.
    const pressWelcomeButton = (button: unknown) => {
      const area = elements(render()).find(element => element.props.onShowTour !== undefined)!;
      // Its own state is kept apart from the screen's.
      hooks.cursor = 800;
      const drawn = (area.type as unknown as (props: Props) => ReactNode)(area.props);
      const found = elements(drawn).filter(element => element.type === "button" && element.props.children === "Show me around");
      expect(found).toHaveLength(1);
      found[0].props.onClick!({ currentTarget: button });
    };
    const shown = () => elements(render()).find(element => element.type === ExplorerConversationTour);
    // Runs the shown tour as the page would, then closes it: its effects, the latest "leaving" answer, its cleanup.
    const closeShownTour = () => {
      const props = shown()!.props as Parameters<typeof ExplorerConversationTour>[0];
      hooks.effects = [];
      hooks.cursor = 900;
      ExplorerConversationTour(props);
      const [open, , keepLeaving] = hooks.effects;
      const cleanup = open() as () => void;
      keepLeaving();
      cleanup();
    };
    return { render, choose, pressWelcomeButton, shown, closeShownTour, actions, view, headingRef };
  }

  it.each(["none", "End Session", "tour", "Waypoint offer"])(
    "passes the open screen dialog to the composer focus hook: %s", dialog => {
      const f = setup({ endReviewOpen: dialog === "End Session" }, dialog === "Waypoint offer" ? {
        waypointOffer: {
          id: "offer", kind: "reached", evidence: "I arrived.", status: "proposed", waypointId: "waypoint",
          targetBefore: { title: "A walk", destination: "The park", whyItMatters: "Fresh air",
            arrivalSignal: "See the park", stage: "formed" },
          suggestionMessageId: cardState().messages.at(-1)!.id, resultWaypointId: null, targetCurrent: true,
          typedAnswerEligible: true, typedAnswerRefusal: null,
        },
      } : {});
      if (dialog === "tour") f.choose("Show me around");
      vi.mocked(useConversationComposerFocus).mockClear();
      const html = renderToStaticMarkup(f.render());
      expect(html).toContain('role="log"');
      if (dialog === "Waypoint offer") expect(html).toContain('data-waypoint-offer="reached"');
      if (dialog === "tour") expect(html).toContain("<dialog");
      expect(useConversationComposerFocus).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({ dialogOpen: dialog !== "none" }),
      );
    },
  );

  it("opens locally before Send, preserves its opener and draft, and closes with no request", () => {
    class Element { isConnected = true; focus = vi.fn(); }
    const opener = new Element();
    vi.stubGlobal("HTMLElement", Element);
    vi.stubGlobal("document", { activeElement: opener });
    const f = setup();
    f.choose("Show me around", opener);
    const tour = elements(f.render()).find(element => element.type === ExplorerConversationTour);
    expect(tour).toBeDefined();
    expect(tour!.props.opener).toBe(opener);
    tour!.props.onClose!();
    expect(elements(f.render()).some(element => element.type === ExplorerConversationTour)).toBe(false);
    expect(f.view.draft).toBe("My draft");
    expect(f.view.sendSequence).toBe(0);
    for (const action of Object.values(f.actions)) expect(action).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  // Review 893, finding 7; review 896, finding 8; review 899, finding 3. The tour is opened with the real
  // welcome button during the first Send's wait, with the focus on the page itself (a tap that moved none).
  it("opened by the real welcome button during the first wait: stays open across the first saved number, and closing returns focus to the title before and after the reply", () => {
    class Element { isConnected = true; focus = vi.fn(); }
    const page = new Element();
    const button = new Element();
    const title = new Element();
    vi.stubGlobal("HTMLElement", Element);
    vi.stubGlobal("document", { activeElement: page, body: page, documentElement: new Element() });
    const waiting = { awaitingReply: true, busy: true, held: true, sendingMessage: "An invented first message.", sendingFromComposer: true };
    const f = setup(waiting, { conversationId: null, revision: 0, messages: [], sessionStatus: null });
    f.headingRef.current = title as unknown as HTMLHeadingElement;
    f.pressWelcomeButton(button);
    expect(f.shown()).toBeDefined();
    expect(f.shown()!.props.opener).toBe(button);
    expect(f.shown()!.props.returnTo).toBe(f.headingRef);
    // Closing before the reply: the button is still on screen but the reply will remove it.
    expect(f.shown()!.props.openerLeaving).toBe(true);
    f.closeShownTour();
    expect(button.focus).not.toHaveBeenCalled();
    expect(title.focus).toHaveBeenCalledTimes(1);
    // The first reply arrives: the conversation has its number and its first messages, nothing is awaited
    // any more, and the welcome with its button is gone.
    const saved = cardState({ providerState: "available", compassSuggestionReplies: "available" });
    const withState = (state: typeof saved) => Object.assign(f.view as { state: unknown }, { state });
    withState(saved);
    Object.assign(f.view as Record<string, unknown>, { awaitingReply: false, busy: false, held: false, sendingMessage: null, sendingFromComposer: false });
    button.isConnected = false;
    f.render();
    expect(f.shown()).toBeDefined();
    expect(f.shown()!.props.opener).toBe(button);
    expect(f.shown()!.props.openerLeaving).toBe(false);
    // Closing after the reply: the button has left the screen.
    f.closeShownTour();
    expect(button.focus).not.toHaveBeenCalled();
    expect(title.focus).toHaveBeenCalledTimes(2);
    // The same conversation again: still open.
    withState({ ...saved, revision: saved.revision + 2 });
    f.render();
    expect(f.shown()).toBeDefined();
    // Another conversation: closed, as before.
    withState({ ...saved, conversationId: "90000000-0000-4000-8000-000000000009" });
    f.render();
    expect(f.shown()).toBeUndefined();
    for (const action of Object.values(f.actions)) expect(action).not.toHaveBeenCalled();
  });

  it("the real welcome button with nothing being sent: the button stays the opener and takes the focus back on close", () => {
    class Element { isConnected = true; focus = vi.fn(); }
    const page = { activeElement: null as unknown, body: new Element(), documentElement: new Element() };
    page.activeElement = page.body;
    const button = new Element();
    button.focus = vi.fn(() => { page.activeElement = button; });
    const title = new Element();
    vi.stubGlobal("HTMLElement", Element);
    vi.stubGlobal("document", page);
    const f = setup({ sendUnavailable: true }, { conversationId: null, revision: 0, messages: [], sessionStatus: null });
    f.headingRef.current = title as unknown as HTMLHeadingElement;
    f.pressWelcomeButton(button);
    expect(f.shown()!.props.opener).toBe(button);
    expect(f.shown()!.props.openerLeaving).toBe(false);
    f.closeShownTour();
    expect(button.focus).toHaveBeenCalledOnce();
    expect(title.focus).not.toHaveBeenCalled();
  });

  // Review 899, finding 2: only a button that handed itself over is the opener.
  it("never infers the opener from where the focus is: a reply choice with no button handed over returns to the title", () => {
    class Element { isConnected = true; focus = vi.fn(); }
    const unrelated = new Element();
    const title = new Element();
    vi.stubGlobal("HTMLElement", Element);
    // A screen reader activated the choice while the focus was on another control (here: any element).
    vi.stubGlobal("document", { activeElement: unrelated, body: new Element(), documentElement: new Element() });
    const f = setup();
    f.headingRef.current = title as unknown as HTMLHeadingElement;
    f.choose("Show me around");
    expect(f.shown()!.props.opener).toBeNull();
    expect(f.shown()!.props.returnTo).toBe(f.headingRef);
    // A reply choice is not the welcome's button: it is not marked as leaving, also while a Send is awaited.
    expect(f.shown()!.props.openerLeaving).toBe(false);
    Object.assign(f.view as { awaitingReply: boolean }, { awaitingReply: true });
    expect(f.shown()!.props.openerLeaving).toBe(false);
    f.closeShownTour();
    expect(unrelated.focus).not.toHaveBeenCalled();
    expect(title.focus).toHaveBeenCalledOnce();
  });

  it("takes the reply-choice button that handed itself over as the opener, wherever the focus is", () => {
    class Element { isConnected = true; focus = vi.fn(); }
    const unrelated = new Element();
    const choice = new Element();
    vi.stubGlobal("HTMLElement", Element);
    vi.stubGlobal("document", { activeElement: unrelated, body: new Element(), documentElement: new Element() });
    const f = setup();
    f.choose("Show me around", choice);
    expect(f.shown()!.props.opener).toBe(choice);
    expect(f.shown()!.props.openerLeaving).toBe(false);
  });

  it("still closes a tour opened on a saved conversation when that conversation is replaced or ends", () => {
    const f = setup();
    f.choose("Show me around");
    const shown = () => elements(f.render()).find(element => element.type === ExplorerConversationTour);
    expect(shown()).toBeDefined();
    Object.assign(f.view as { ended: boolean }, { ended: true });
    f.render();
    expect(shown()).toBeUndefined();
  });

  it.each([{ held: true }, { sendUnavailable: true }, { atMessageCapacity: true }])(
    "opens the shown local tour despite Send gates while other choices stay gated: %j", overrides => {
      const f = setup(overrides);
      f.choose("I have a question");
      expect(elements(f.render()).some(element => element.type === ExplorerConversationTour)).toBe(false);
      f.choose("Show me around");
      expect(elements(f.render()).some(element => element.type === ExplorerConversationTour)).toBe(true);
      expect(f.view.draft).toBe("My draft");
      expect(f.view.sendSequence).toBe(0);
      for (const action of Object.values(f.actions)) expect(action).not.toHaveBeenCalled();
      expect(fetch).not.toHaveBeenCalled();
    });

  it.each(["support", "adult_policy", "unavailable"] as const)("does not invent a tour offer when choices are hidden: %s", availability => {
    const f = setup({}, { compassSuggestionReplies: availability });
    f.choose("Show me around");
    expect(elements(f.render()).some(element => element.type === ExplorerConversationTour)).toBe(false);
    for (const action of Object.values(f.actions)) expect(action).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("opens from the welcome's Show me around button in a new conversation, with no message, request or AI call", () => {
    class Element { isConnected = true; focus = vi.fn(); }
    const opener = new Element();
    vi.stubGlobal("HTMLElement", Element);
    vi.stubGlobal("document", { activeElement: opener });
    const f = setup({ sendUnavailable: true }, { conversationId: null, revision: 0, messages: [], sessionStatus: null });
    f.pressWelcomeButton(opener);
    const tour = elements(f.render()).find(element => element.type === ExplorerConversationTour);
    expect(tour).toBeDefined();
    expect(tour!.props.opener).toBe(opener);
    expect(f.view.draft).toBe("My draft");
    expect(f.view.sendSequence).toBe(0);
    for (const action of Object.values(f.actions)) expect(action).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("still sends another exact offered choice through the controller", () => {
    const f = setup();
    f.choose("I have a question");
    expect(f.actions.onReplyChoice).toHaveBeenCalledExactlyOnceWith("I have a question");
    expect(elements(f.render()).some(element => element.type === ExplorerConversationTour)).toBe(false);
  });
});
