import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConnectedConversationActions } from "../ExplorerConversationConnectedScreen";
import type { ExplorerConversationState } from "../../../lib/solmind/explorerConversationContract";
import { EXPLORER_PRIVATE_RESPONSE_VERSION } from "../../../lib/solmind/explorerPrivateConversationResponse";
import { CONVERSATION_SEND_ACCEPTED_EVENT, type ConversationSendAccepted } from "../conversationAppFocus";
import { ExplorerConversation } from "../ExplorerConversation";

// The message box focus round: the conversation's one request owner announces every accepted command on the
// document, before it shows the screen as busy, so the focus hook watches from that moment. These tests use the
// real owner (the harness of ExplorerConversationCommandGate.test.tsx) and fail when its announcement is removed.
// Invented content only.
const captured = vi.hoisted(() => ({
  effects: [] as (() => void | (() => void))[],
  actions: null as ConnectedConversationActions | null,
  updates: [] as unknown[],
}));
vi.mock("../../../lib/solmind/explorerEarlyTestNoticeRecheck", () => ({
  useExplorerEarlyTestNoticeRecheck: () => () => undefined,
}));
vi.mock("react", async (original) => {
  const actual = await original<typeof import("react")>();
  return { ...actual, useEffect: (effect: () => void | (() => void)) => { captured.effects.push(effect); },
    useState: (initial: unknown) => {
      const [value, setValue] = actual.useState(initial);
      return [value, (next: unknown) => { captured.updates.push(next); setValue(next); }];
    } };
});
vi.mock("../ExplorerConversationConnectedScreen", () => ({
  ExplorerConversationConnectedScreen: ({ actions }: { actions: ConnectedConversationActions }) => {
    captured.actions = actions;
    return null;
  },
}));

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const REPLY = id(13);
const DRAFT = id(31);
const DRAFT_TITLE = "Rest on Sundays";
function state(overrides: Partial<ExplorerConversationState> = {}): ExplorerConversationState {
  return { version: "explorer-conversation.v1", conversationId: id(1), revision: 7, pendingTurn: false,
    turnedDownLimitReached: false, providerState: "available", compassSuggestionReplies: "available",
    messages: [
      { id: id(12), role: "explorer", body: "An invented message.", createdAt: "2026-11-16T09:01:00Z" },
      { id: REPLY, role: "virtualGuide", body: "An invented reply.", createdAt: "2026-11-16T09:02:00Z" },
    ], compassItems: [], priorityId: null, attentionId: null, waypoints: [],
    waypointCapacity: { activeCount: 3, activeLimit: 20, historyRoom: true, conversationRoom: true },
    waypointProjection: { kind: "current_heads", limit: 20, hasMore: false, totalHeads: 0 },
    waypointDraft: null, waypointOffer: null, waypointOfferDrop: null, reachedOfferedWaypointIds: [], ...overrides };
}
const draft = () => ({ id: DRAFT, title: DRAFT_TITLE, destination: "Keep Sunday free",
  whyItMatters: "I start the week calmer", arrivalSignal: "Three free Sundays", suggestionMessageId: REPLY,
  typedAnswerEligible: true }) as NonNullable<ExplorerConversationState["waypointDraft"]>;
const JSON_HEADERS = { headers: { "Content-Type": "application/json" } };
const answerOf = (next: ExplorerConversationState) => new Response(JSON.stringify({
  version: EXPLORER_PRIVATE_RESPONSE_VERSION, result: { ok: true, state: next, error: null }, assistance: null }), JSON_HEADERS);

// What the document heard: each announcement, and whether the owner had already shown the screen as busy or sent the request.
type Heard = { continued: boolean; busyBefore: boolean; requestsBefore: number };
const cleanups: (() => void)[] = [];
let heard: Heard[] = [];
let requests = 0;
beforeEach(() => {
  vi.useFakeTimers();
  captured.effects = [];
  captured.actions = null;
  captured.updates = [];
  heard = [];
  requests = 0;
  vi.stubGlobal("window", { addEventListener: vi.fn(), removeEventListener: vi.fn() });
  const doc = new EventTarget();
  doc.addEventListener(CONVERSATION_SEND_ACCEPTED_EVENT, event => {
    heard.push({ continued: (event as CustomEvent<ConversationSendAccepted>).detail.continued,
      busyBefore: captured.updates.includes(true), requestsBefore: requests });
  });
  vi.stubGlobal("document", doc);
});
afterEach(() => {
  for (const cleanup of cleanups.splice(0)) cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
async function loaded(saved: ExplorerConversationState) {
  const fetch = vi.fn<(url: string, init?: RequestInit) => Promise<Response>>(async () => answerOf(saved));
  vi.stubGlobal("fetch", fetch);
  renderToStaticMarkup(createElement(ExplorerConversation));
  for (const effect of captured.effects) {
    const cleanup = effect();
    if (cleanup) cleanups.push(cleanup);
  }
  await vi.advanceTimersByTimeAsync(0);
  expect(fetch).toHaveBeenCalledOnce();
  expect(captured.actions).not.toBeNull();
  fetch.mockClear();
  captured.updates = [];
  // Opening the screen and reading the saved conversation is not an accepted command.
  expect(heard).toEqual([]);
  return { fetch, actions: captured.actions! };
}
// The typed Send reaches the owner through this same function (its form handler calls it with this intent).
const sendIntent = { kind: "send", body: "An invented typed message." } as unknown as Parameters<ConnectedConversationActions["onCommand"]>[0];

describe("the conversation announces each accepted command for the message box focus watch", () => {
  it("announces a Send once, in the same turn, before the screen is shown as busy and before the request", async () => {
    const f = await loaded(state());
    f.fetch.mockImplementation(() => { requests += 1; return new Promise<Response>(() => undefined); });
    f.actions.onCommand(sendIntent);
    expect(heard).toEqual([{ continued: false, busyBefore: false, requestsBefore: 0 }]);
    expect(f.fetch).toHaveBeenCalledOnce();
    expect(captured.updates).toContain(true);
  });

  it("announces nothing for a command refused while another is in flight", async () => {
    const f = await loaded(state());
    f.fetch.mockImplementation(() => new Promise<Response>(() => undefined));
    f.actions.onCommand(sendIntent);
    f.actions.onCommand(sendIntent);
    f.actions.onRetry();
    expect(heard).toHaveLength(1);
    expect(f.fetch).toHaveBeenCalledOnce();
  });

  it("announces nothing for a command refused locally, or for a Reload", async () => {
    const f = await loaded(state({ providerState: "unavailable" }));
    f.actions.onCommand(sendIntent);
    f.actions.onReload();
    await vi.advanceTimersByTimeAsync(0);
    expect(heard).toEqual([]);
  });

  it("announces an exact Retry as a new accepted command", async () => {
    const f = await loaded(state());
    let answers = 0;
    f.fetch.mockImplementation(async () => {
      answers += 1;
      return answers === 1 ? new Response("malformed", JSON_HEADERS) : answerOf(state({ revision: 9 }));
    });
    f.actions.onCommand(sendIntent);
    await vi.advanceTimersByTimeAsync(0);
    expect(heard.map(each => each.continued)).toEqual([false]);
    f.actions.onRetry();
    expect(heard.map(each => each.continued)).toEqual([false, false]);
    await vi.advanceTimersByTimeAsync(0);
    expect(f.fetch).toHaveBeenCalledTimes(2);
    expect(f.fetch.mock.calls[1][1]!.body).toBe(f.fetch.mock.calls[0][1]!.body);
    expect(heard).toHaveLength(2);
  });

  it("announces a Waypoint answer, then its automatic follow-up Send as continued", async () => {
    const f = await loaded(state({ waypointDraft: draft() }));
    const answered = state({ revision: 8, waypointDraft: null });
    f.fetch.mockImplementation(async (_url, init) => {
      const command = JSON.parse(init!.body as string) as { kind: string };
      return answerOf(command.kind === "send" ? { ...answered, revision: 10 } : answered);
    });
    f.actions.onCommand({ kind: "respond_waypoint_draft", draftId: DRAFT, response: "not_it" });
    expect(heard.map(each => each.continued)).toEqual([false]);
    await vi.advanceTimersByTimeAsync(0);
    const kinds = f.fetch.mock.calls.map(call => (JSON.parse(call[1]!.body as string) as { kind: string }).kind);
    expect(kinds).toEqual(["respond_waypoint_draft", "send"]);
    expect(heard.map(each => each.continued)).toEqual([false, true]);
  });
});
