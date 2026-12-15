import { createElement, createRef, type FormEvent } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExplorerConversation } from "../ExplorerConversation";
import type { ConnectedConversationActions, ConnectedConversationView } from "../ExplorerConversationConnectedScreen";
import type { ExplorerConversationState } from "../../../lib/solmind/explorerConversationContract";
import { EXPLORER_MEMORY_REFUSED_BUTTON_NOTE, EXPLORER_MEMORY_REFUSED_RETRY_DRAFT, EXPLORER_MEMORY_REFUSED_WARNING_DRAFT,
  EXPLORER_PRIVATE_RESPONSE_VERSION, parseExplorerPrivateConversationResponse,
  type ExplorerPrivateAssistance } from "../../../lib/solmind/explorerPrivateConversationResponse";

// Failed-Send build, piece C1 (the Executor's screen design, c1/C1_SCREEN_DESIGN.md; Paul's answers 1a and 1b of
// 2026-12-04): how the conversation screen shows the memory-refusal warning (assistance kind "memory_refused"). The
// tests carry the design's numbers 1 to 9. The words are the approved words of explorerPrivateConversationResponse.ts
// (2026-12-14), and the tests follow them. The controller runs under the same stand-in hooks as
// ExplorerConversationFailedReply.test.tsx; screenMarkup draws the real connected screen from the controller's view.

const hooks = vi.hoisted(() => ({ slots: [] as unknown[], cursor: 0, effects: [] as (() => void | (() => void))[],
  actions: null as ConnectedConversationActions | null, view: null as ConnectedConversationView | null,
  screen: null as typeof import("../ExplorerConversationConnectedScreen").ExplorerConversationConnectedScreen | null }));
vi.mock("react", async original => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => {
    const index = hooks.cursor++;
    if (!(index in hooks.slots)) hooks.slots[index] = initial;
    return [hooks.slots[index], (next: unknown) => {
      hooks.slots[index] = typeof next === "function" ? next(hooks.slots[index]) : next;
    }];
  },
  useRef: (initial: unknown) => {
    const index = hooks.cursor++;
    if (!(index in hooks.slots)) hooks.slots[index] = { current: initial };
    return hooks.slots[index];
  },
  useCallback: (callback: unknown) => callback,
  useEffect: (effect: () => void | (() => void)) => {
    const index = hooks.cursor++;
    if (!(index in hooks.slots)) { hooks.slots[index] = true; hooks.effects.push(effect); }
  },
}));
// A pass-through spy on the screen's response parser (it returns exactly what the real parser returns), so a test can
// tell whether the screen shows the server's own notice object or a copy it made.
vi.mock("../../../lib/solmind/explorerPrivateConversationResponse", async original => {
  const actual = await original<typeof import("../../../lib/solmind/explorerPrivateConversationResponse")>();
  return { ...actual, parseExplorerPrivateConversationResponse: vi.fn(actual.parseExplorerPrivateConversationResponse) };
});
vi.mock("../ExplorerConversationConnectedScreen", async original => {
  hooks.screen = (await original<typeof import("../ExplorerConversationConnectedScreen")>()).ExplorerConversationConnectedScreen;
  return {
    ExplorerConversationConnectedScreen: ({ actions, view }: { actions: ConnectedConversationActions; view: ConnectedConversationView }) => {
      hooks.actions = actions; hooks.view = view; return null;
    },
  };
});

const id = (n: number) => `82000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const JSON_HEADERS = { headers: { "Content-Type": "application/json" } };
const INVITATION = "To try again, choose Send";
const TEMPORARY = "This assistance is temporary and is not a saved conversation reply.";
// The words in the message box: typed by loaded() before every test. For a typed Send they are the Send's own words;
// for a Send started by a button they are other text, which the button's Send leaves in the box.
const typed = "My own words for the Guide.";
const label = "I have a question";
const open: ExplorerConversationState = { version: "explorer-conversation.v1", conversationId: id(1), revision: 2,
  pendingTurn: false, turnedDownLimitReached: false, waypointDraft: null, providerState: "available", compassSuggestionReplies: "available",
  waypointCapacity: { activeCount: 0, activeLimit: 20, historyRoom: true, conversationRoom: true },
  waypointProjection: { kind: "current_heads", limit: 20, totalHeads: 0, hasMore: false },
  messages: [
    { id: id(2), role: "explorer", body: "An earlier thought.", createdAt: "2026-12-04T10:00:00Z" },
    { id: id(3), role: "virtualGuide", body: "An earlier synthetic reply.", createdAt: "2026-12-04T10:00:05Z" },
  ], compassItems: [], priorityId: null, attentionId: null, waypoints: [] };
// The same conversation with reply choices on its latest reply.
const offered: ExplorerConversationState = { ...open, messages: [open.messages[0],
  { id: id(3), role: "virtualGuide", body: "An earlier synthetic reply.", createdAt: "2026-12-04T10:00:05Z", choices: [{ label }] }] };
// A conversation after a Send whose reply could not be saved: the Explorer's line is saved, no reply, the turn closed.
function refusedAfter(body: string, from: ExplorerConversationState = open): ExplorerConversationState {
  return { ...from, revision: from.revision + 2, messages: [...from.messages,
    { id: id(4), role: "explorer", body, createdAt: "2026-12-04T10:01:00Z" }] };
}
const refused = refusedAfter("The words of the refused Send.");
const waypointDraft = { id: id(5), title: "A calm conversation", destination: "Speak without rushing",
  whyItMatters: "We can hear each other", arrivalSignal: "We each finish a thought", suggestionMessageId: id(3) };

function notice(kind: ExplorerPrivateAssistance["kind"], body: string) { return { kind, body, persisted: false as const }; }
const warning = () => notice("memory_refused", EXPLORER_MEMORY_REFUSED_WARNING_DRAFT);
const invitation = () => notice("memory_refused", EXPLORER_MEMORY_REFUSED_RETRY_DRAFT);
const RELEASE = { kind: "release_waypoint", waypointId: id(9) } as const;

const cleanups: (() => void)[] = [];
function render() { hooks.cursor = 0; renderToStaticMarkup(createElement(ExplorerConversation)); }
function screenMarkup(layoutSlots: unknown[] = []) {
  // Keep the screen's layout slots separate from its controller and its rendered children.
  const saved = { slots: hooks.slots, cursor: hooks.cursor, effects: hooks.effects };
  hooks.slots = layoutSlots; hooks.cursor = 0; hooks.effects = [];
  function Screen() {
    const tree = hooks.screen!({ view: hooks.view!, actions: hooks.actions!,
      headingRef: createRef<HTMLHeadingElement>(), composerRef: createRef<HTMLTextAreaElement>() });
    hooks.slots = []; hooks.cursor = 0;
    return tree;
  }
  try {
    return renderToStaticMarkup(createElement(Screen));
  } finally {
    hooks.slots = saved.slots; hooks.cursor = saved.cursor; hooks.effects = saved.effects;
  }
}
const renderedText = (text: string) => renderToStaticMarkup(createElement("span", null, text)).slice(6, -7);
function expectMessageBox(html: string, text: string) {
  const field = html.match(/<textarea\b([^>]*)>([\s\S]*?)<\/textarea>/);
  expect(field).not.toBeNull();
  expect(field![2]).toBe(renderedText(text));
}
// The inside of the alert that shows the given notice body, or null when no alert shows it.
function alertWith(html: string, body: string): string | null {
  for (const [, inside] of html.matchAll(/<div[^>]*role="alert"[^>]*>([\s\S]*?)<\/div>/g)) {
    if (inside.includes(renderedText(body))) return inside;
  }
  return null;
}
function response(result: unknown, assistance: unknown = null) {
  return new Response(JSON.stringify({ version: EXPLORER_PRIVATE_RESPONSE_VERSION, result, assistance }), JSON_HEADERS);
}
beforeEach(() => {
  vi.useFakeTimers(); hooks.slots = []; hooks.cursor = 0; hooks.effects = []; hooks.actions = null; hooks.view = null;
  vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn(),
    location: { href: "http://localhost/explorer/conversation" } });
});
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  vi.useRealTimers(); vi.unstubAllGlobals();
});
// The page-open read answers with `initial` and `read` (its notice), then the Explorer types `typed`.
async function loaded(initial: ExplorerConversationState = open, read: unknown = null) {
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => response({ ok: true, state: initial, error: null }, read));
  vi.stubGlobal("fetch", fetch); render();
  for (const effect of hooks.effects) { const cleanup = effect(); if (cleanup) cleanups.push(cleanup); }
  await vi.advanceTimersByTimeAsync(0); render();
  expect(fetch).toHaveBeenCalledOnce();
  expect(fetch.mock.calls[0][0]).toBe("/explorer/conversation/state");
  expect(hooks.view).toMatchObject({ busy: false, uncertain: false, errorCode: null, state: { conversationId: initial.conversationId } });
  hooks.actions!.onDraftChange(typed); render(); fetch.mockClear();
  return fetch;
}
function send() { hooks.actions!.onSend({ preventDefault: vi.fn() } as unknown as FormEvent<HTMLFormElement>); }
// Holds every later request until the test answers it; a request aborted by the screen's time limit rejects.
function hold(fetch: Awaited<ReturnType<typeof loaded>>) {
  let resolve: (response: Response) => void = () => {};
  let reject: (reason: unknown) => void = () => {};
  fetch.mockImplementation((_url, init) => new Promise<Response>((yes, no) => {
    resolve = yes; reject = no;
    init!.signal!.addEventListener("abort", () => no(new DOMException("Aborted", "AbortError")), { once: true });
  }));
  return { resolve: (value: Response) => resolve(value), reject: (error: unknown) => reject(error) };
}
// A typed Send from `open` whose answer carries the warning with the invitation, as for test 3.
async function typedSendWithInvitation(fetch: Awaited<ReturnType<typeof loaded>>) {
  const saved = refusedAfter(typed);
  fetch.mockImplementation(async () => response({ ok: true, state: saved, error: null }, invitation()));
  send(); await vi.advanceTimersByTimeAsync(0); render();
  expect(hooks.view).toMatchObject({ busy: false, uncertain: false, errorMessage: null, draft: typed });
  expect(hooks.view!.assistance).toEqual(invitation());
  fetch.mockClear();
  return saved;
}

describe("failed-Send build, piece C1: the memory-refusal warning on the conversation screen", () => {
  it("C1 test 1: a page-open read carrying the warning shows it, and so does a Reload", async () => {
    const fetch = await loaded(refused, warning());
    expect(hooks.view!.assistance).toEqual(warning());
    expect(alertWith(screenMarkup(), EXPLORER_MEMORY_REFUSED_WARNING_DRAFT)).not.toBeNull();
    // A Reload whose read carries no notice shows none; the next Reload whose read carries the warning shows it.
    fetch.mockImplementation(async () => response({ ok: true, state: refused, error: null }));
    hooks.actions!.onReload(); await vi.advanceTimersByTimeAsync(0); render();
    expect(hooks.view!.assistance).toBeNull();
    fetch.mockImplementation(async () => response({ ok: true, state: refused, error: null }, warning()));
    hooks.actions!.onReload(); await vi.advanceTimersByTimeAsync(0); render();
    expect(fetch.mock.calls.map(([url, init]) => `${init!.method} ${url}`)).toEqual(
      ["GET /explorer/conversation/state", "GET /explorer/conversation/state"]);
    expect(hooks.view).toMatchObject({ busy: false, uncertain: false, errorMessage: null, draft: typed });
    expect(hooks.view!.assistance).toEqual(warning());
    const html = screenMarkup();
    expect(alertWith(html, EXPLORER_MEMORY_REFUSED_WARNING_DRAFT)).not.toBeNull();
    expect(html).not.toContain(INVITATION);
  });

  it.each([["paused", true], ["support", false], ["adult_policy", false], ["temporarily_unavailable", false],
    ["reply_failed", false]] as const)("C1 test 2: a page-open read and a Reload carrying a %s notice: shown %s, as before",
    async (kind, shown) => {
      const read = notice(kind, `Synthetic ${kind} notice.`);
      const fetch = await loaded(refused, read);
      expect(hooks.view!.assistance).toEqual(shown ? read : null);
      fetch.mockImplementation(async () => response({ ok: true, state: refused, error: null }, read));
      hooks.actions!.onReload(); await vi.advanceTimersByTimeAsync(0); render();
      expect(fetch).toHaveBeenCalledOnce();
      expect(hooks.view).toMatchObject({ busy: false, uncertain: false, errorMessage: null });
      expect(hooks.view!.assistance).toEqual(shown ? read : null);
    });

  it("C1 test 3: a typed Send whose answer carries the invitation shows it and keeps the typed words in the box", async () => {
    const fetch = await loaded(open);
    const saved = refusedAfter(typed);
    fetch.mockImplementation(async () => response({ ok: true, state: saved, error: null }, invitation()));
    send(); await vi.advanceTimersByTimeAsync(0); render();
    expect(fetch).toHaveBeenCalledOnce();
    const sent = JSON.parse(fetch.mock.calls[0][1]!.body as string);
    expect(sent).toMatchObject({ kind: "send", body: typed, expectedRevision: 2 });
    expect(sent.replyChoice).toBeUndefined();
    expect(hooks.view).toMatchObject({ busy: false, uncertain: false, errorMessage: null, draft: typed,
      state: { messages: saved.messages } });
    expect(hooks.view!.assistance).toEqual(invitation());
    const html = screenMarkup();
    expect(alertWith(html, EXPLORER_MEMORY_REFUSED_RETRY_DRAFT)).not.toBeNull();
    expectMessageBox(html, typed);
  });

  it.each(["its first answer", "its exact Retry"] as const)(
    "C1 test 4: a reply choice's Send made while the box holds other text, %s carrying the invitation: the button note, never the invitation, and the other text stays",
    async path => {
      const fetch = await loaded(offered);
      const saved = refusedAfter(label, offered);
      if (path === "its exact Retry") fetch.mockImplementationOnce(async () => new Response("malformed", JSON_HEADERS));
      fetch.mockImplementation(async () => response({ ok: true, state: saved, error: null }, invitation()));
      hooks.actions!.onReplyChoice(label); await vi.advanceTimersByTimeAsync(0); render();
      if (path === "its exact Retry") {
        expect(hooks.view).toMatchObject({ uncertain: true, assistance: null, draft: typed });
        hooks.actions!.onRetry(); await vi.advanceTimersByTimeAsync(0); render();
        expect(fetch).toHaveBeenCalledTimes(2);
        expect(fetch.mock.calls[1][1]!.body).toBe(fetch.mock.calls[0][1]!.body);
      } else {
        expect(fetch).toHaveBeenCalledOnce();
      }
      expect(JSON.parse(fetch.mock.calls.at(-1)![1]!.body as string)).toMatchObject({ kind: "send", body: label, replyChoice: true });
      expect(hooks.view).toMatchObject({ busy: false, uncertain: false, errorMessage: null, draft: typed,
        state: { messages: saved.messages } });
      expect(hooks.view!.assistance).toEqual(notice("memory_refused", EXPLORER_MEMORY_REFUSED_BUTTON_NOTE));
      expect(hooks.view!.assistance!.body).not.toContain(INVITATION);
      const html = screenMarkup();
      expect(alertWith(html, EXPLORER_MEMORY_REFUSED_BUTTON_NOTE)).not.toBeNull();
      expect(html).not.toContain(INVITATION);
      expectMessageBox(html, typed);
    });

  it("C1 test 4, contrast: a reply choice's Send whose answer carries the warning without the invitation (Send off after the close) shows the server's notice as it came", async () => {
    const fetch = await loaded(offered);
    const saved = { ...refusedAfter(label, offered), providerState: "unavailable" as const };
    fetch.mockImplementation(async () => response({ ok: true, state: saved, error: null }, warning()));
    const parse = vi.mocked(parseExplorerPrivateConversationResponse);
    parse.mockClear();
    hooks.actions!.onReplyChoice(label); await vi.advanceTimersByTimeAsync(0); render();
    expect(fetch).toHaveBeenCalledOnce();
    expect(parse).toHaveBeenCalledOnce();
    const served = parse.mock.results[0].value as ReturnType<typeof parseExplorerPrivateConversationResponse>;
    expect(served!.assistance).toEqual(warning());
    // Only the invitation body is replaced: the plain warning is the server's own notice object, unchanged.
    expect(hooks.view!.assistance).toBe(served!.assistance);
    expect(hooks.view).toMatchObject({ busy: false, uncertain: false, errorMessage: null, draft: typed, sendUnavailable: true });
  });

  it.each(["the invitation, after a typed Send", "the plain warning, from a read"] as const)(
    "C1 test 5: with %s showing, a confirmed command other than Send with no notice keeps the warning, as the plain warning",
    async start => {
      let fetch: Awaited<ReturnType<typeof loaded>>;
      if (start === "the plain warning, from a read") fetch = await loaded(refused, warning());
      else { fetch = await loaded(open); await typedSendWithInvitation(fetch); }
      const current = hooks.view!.state!;
      const shown = hooks.view!.assistance;
      expect(shown).toEqual(start === "the plain warning, from a read" ? warning() : invitation());
      const held = hold(fetch);
      hooks.actions!.onCommand(RELEASE); render();
      expect(JSON.parse(fetch.mock.calls[0][1]!.body as string)).toMatchObject(RELEASE);
      // While the command runs the warning is not cleared: the same notice object stays on screen.
      expect(hooks.view).toMatchObject({ busy: true, awaitingReply: false });
      expect(hooks.view!.assistance).toBe(shown);
      held.resolve(response({ ok: true, state: { ...current, revision: current.revision + 1 }, error: null }));
      await vi.advanceTimersByTimeAsync(0); render();
      expect(fetch).toHaveBeenCalledOnce();
      expect(hooks.view).toMatchObject({ busy: false, uncertain: false, errorMessage: null, draft: typed,
        state: { revision: current.revision + 1 } });
      expect(hooks.view!.assistance).toEqual(warning());
      // The plain warning stays the same object, so it is not announced again; the invitation becomes the plain warning.
      if (start === "the plain warning, from a read") expect(hooks.view!.assistance).toBe(shown);
      else expect(hooks.view!.assistance).not.toBe(shown);
      const html = screenMarkup();
      expect(alertWith(html, EXPLORER_MEMORY_REFUSED_WARNING_DRAFT)).not.toBeNull();
      expect(html).not.toContain(INVITATION);
    });

  it("C1 test 5, contrast: a pause notice is still cleared by the same command, as before (only the warning stays)", async () => {
    const paused = notice("paused", "Synthetic pause notice.");
    const fetch = await loaded(refused, paused);
    expect(hooks.view!.assistance).toEqual(paused);
    const held = hold(fetch);
    hooks.actions!.onCommand(RELEASE); render();
    expect(hooks.view).toMatchObject({ busy: true, assistance: null });
    held.resolve(response({ ok: true, state: { ...refused, revision: refused.revision + 1 }, error: null }));
    await vi.advanceTimersByTimeAsync(0); render();
    expect(hooks.view).toMatchObject({ busy: false, uncertain: false, errorMessage: null, assistance: null });
  });

  it.each(["support", "adult_policy", "paused", "temporarily_unavailable"] as const)(
    "C1 test 6: with the warning showing, a command whose answer carries a %s notice shows that notice", async kind => {
      const fetch = await loaded(refused, warning());
      expect(hooks.view!.assistance).toEqual(warning());
      const other = notice(kind, `Synthetic ${kind} notice.`);
      fetch.mockImplementation(async () => response({ ok: true, state: { ...refused, revision: refused.revision + 1 }, error: null }, other));
      hooks.actions!.onCommand(RELEASE); await vi.advanceTimersByTimeAsync(0); render();
      expect(fetch).toHaveBeenCalledOnce();
      expect(hooks.view).toMatchObject({ busy: false, uncertain: false, errorMessage: null });
      expect(hooks.view!.assistance).toEqual(other);
    });

  it.each(["an unreadable answer", "a failed request", "the time limit", "a refusal that keeps the conversation",
    "a refusal that asks for a reload", "an answer for another conversation", "an ended conversation",
    "a confirmed answer in which a turn waits (a later Send, from another tab)", "a lost sign-in"] as const)(
    "C1 test 7: with the warning showing, %s clears it", async outcome => {
      const fetch = await loaded(refused, warning());
      const held = hold(fetch);
      hooks.actions!.onCommand(RELEASE); render();
      expect(hooks.view!.assistance).toEqual(warning());
      const next = { ...refused, revision: refused.revision + 1 };
      if (outcome === "an unreadable answer") held.resolve(new Response("malformed", JSON_HEADERS));
      else if (outcome === "a failed request") held.reject(new Error("Synthetic transport failure"));
      else if (outcome === "the time limit") {
        await vi.advanceTimersByTimeAsync(69_999);
        expect(hooks.view!.assistance).toEqual(warning());
        await vi.advanceTimersByTimeAsync(1);
      } else if (outcome === "a refusal that keeps the conversation") held.resolve(response({ ok: false, state: null, error: "provider_unavailable" }));
      else if (outcome === "a refusal that asks for a reload") held.resolve(response({ ok: false, state: null, error: "refresh_required" }));
      else if (outcome === "an answer for another conversation") held.resolve(response({ ok: true, state: { ...next, conversationId: id(50) }, error: null }));
      else if (outcome === "an ended conversation") held.resolve(response({ ok: true, error: null,
        state: { ...next, providerState: "unavailable", sessionStatus: "ended", ending: null } }));
      // Fix round R2: a later Send was prepared (here from another tab), which ends the warning (Paul's answer 1a).
      else if (outcome === "a confirmed answer in which a turn waits (a later Send, from another tab)") held.resolve(response({ ok: true, error: null,
        state: { ...next, pendingTurn: true, messages: [...next.messages,
          { id: id(51), role: "explorer", body: "A later Send from another tab.", createdAt: "2026-12-04T10:02:00Z" }] } }));
      else held.resolve(response({ ok: false, state: null, error: "denied" }));
      await vi.advanceTimersByTimeAsync(0); render();
      expect(fetch).toHaveBeenCalledOnce();
      expect(hooks.view!.busy).toBe(false);
      expect(hooks.view!.assistance).toBeNull();
      // Which existing rule answered (the warning is cleared on every one of them).
      if (["an unreadable answer", "a failed request", "the time limit", "an answer for another conversation"].includes(outcome)) {
        expect(hooks.view).toMatchObject({ uncertain: true, errorCode: null });
      } else if (outcome === "a refusal that keeps the conversation") {
        expect(hooks.view).toMatchObject({ uncertain: false, errorCode: "provider_unavailable", state: { conversationId: id(1) } });
      } else if (outcome === "a refusal that asks for a reload") {
        expect(hooks.view).toMatchObject({ uncertain: false, errorCode: "refresh_required", state: null });
      } else if (outcome === "an ended conversation") {
        expect(hooks.view).toMatchObject({ uncertain: false, errorCode: null, ended: true });
      } else if (outcome === "a confirmed answer in which a turn waits (a later Send, from another tab)") {
        expect(hooks.view).toMatchObject({ uncertain: false, errorCode: null, state: { pendingTurn: true } });
        expect(hooks.view!.state!.messages.at(-1)).toMatchObject({ id: id(51), role: "explorer" });
      } else {
        expect(hooks.view).toMatchObject({ uncertain: false, errorCode: "denied", signInRequired: true, state: null });
      }
      expect(screenMarkup()).not.toContain(renderedText(EXPLORER_MEMORY_REFUSED_WARNING_DRAFT));
    });

  it.each(["typed", "button-started (the automatic follow-up of a Waypoint draft answer)"] as const)(
    "C1 test 8: with the warning showing, a %s Send clears it at its start, and an answer with no notice leaves none",
    async kind => {
      const initial = kind === "typed" ? refused : { ...refused, waypointDraft };
      const fetch = await loaded(initial, warning());
      expect(hooks.view!.assistance).toEqual(warning());
      const held = hold(fetch);
      let body = typed;
      let answered = initial;
      if (kind === "typed") send();
      else {
        body = `That's right: "${waypointDraft.title}"`;
        hooks.actions!.onCommand({ kind: "respond_waypoint_draft", draftId: waypointDraft.id, response: "right" }); render();
        // The Waypoint answer is not a Send: the warning stays while it runs and after its confirmed answer.
        expect(hooks.view!.assistance).toEqual(warning());
        answered = { ...initial, revision: initial.revision + 1, waypointDraft: null };
        held.resolve(response({ ok: true, state: answered, error: null }));
        await vi.advanceTimersByTimeAsync(0);
        expect(fetch).toHaveBeenCalledTimes(2);
      }
      render();
      const sent = JSON.parse(fetch.mock.calls.at(-1)![1]!.body as string);
      expect(sent).toMatchObject({ kind: "send", body, expectedRevision: answered.revision });
      // At the Send's start the warning is gone.
      expect(hooks.view).toMatchObject({ busy: true, awaitingReply: true, assistance: null });
      held.resolve(response({ ok: true, error: null, state: { ...answered, revision: answered.revision + 2, messages: [...answered.messages,
        { id: id(6), role: "explorer", body, createdAt: "2026-12-04T10:02:00Z" },
        { id: id(7), role: "virtualGuide", body: "A saved synthetic answer.", createdAt: "2026-12-04T10:02:05Z" }] } }));
      await vi.advanceTimersByTimeAsync(0); render();
      expect(hooks.view).toMatchObject({ busy: false, awaitingReply: false, uncertain: false, errorMessage: null, assistance: null,
        draft: kind === "typed" ? "" : typed });
      expect(screenMarkup()).not.toContain(renderedText(EXPLORER_MEMORY_REFUSED_WARNING_DRAFT));
    });

  it("C1 test 9: the connected screen shows no temporary-assistance line under the memory warning, and still shows it under a support notice", async () => {
    const fetch = await loaded(open);
    // The invitation after a typed Send.
    const saved = await typedSendWithInvitation(fetch);
    let html = screenMarkup();
    const invited = alertWith(html, EXPLORER_MEMORY_REFUSED_RETRY_DRAFT);
    expect(invited).not.toBeNull();
    expect(invited).not.toContain(TEMPORARY);
    expect(html).not.toContain(TEMPORARY);
    // The plain warning on a Reload.
    fetch.mockImplementation(async () => response({ ok: true, state: saved, error: null }, warning()));
    hooks.actions!.onReload(); await vi.advanceTimersByTimeAsync(0); render();
    expect(hooks.view!.assistance).toEqual(warning());
    html = screenMarkup();
    const plain = alertWith(html, EXPLORER_MEMORY_REFUSED_WARNING_DRAFT);
    expect(plain).not.toBeNull();
    expect(plain).not.toContain(TEMPORARY);
    expect(html).not.toContain(TEMPORARY);
    // A support notice on a Send's answer keeps the line.
    const support = notice("support", "Synthetic support notice.");
    fetch.mockImplementation(async () => response({ ok: true, state: { ...saved, revision: saved.revision + 2, messages: [...saved.messages,
      { id: id(6), role: "explorer", body: typed, createdAt: "2026-12-04T10:02:00Z" }] }, error: null }, support));
    send(); await vi.advanceTimersByTimeAsync(0); render();
    expect(hooks.view!.assistance).toEqual(support);
    html = screenMarkup();
    expect(alertWith(html, support.body)).toContain(TEMPORARY);
  });
});
