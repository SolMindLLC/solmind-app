// Browser-safe projection only. Policy, evidence, actor and configuration stay server-side.
import { EXPLORER_CONVERSATION_LIMITS, parseExplorerConversationResult, parseExplorerWaypointOfferOperationResult,
  type ExplorerConversationResult, type ExplorerWaypointOfferOperationResult } from "./explorerConversationContract";

export const EXPLORER_PRIVATE_RESPONSE_VERSION = "explorer-private-conversation-response.v1" as const;
// "paused" is the hard-stop pause notice: the server writes the whole body, so no pause or safety fact
// reaches the browser except as the Explorer's own notice text.
// "memory_refused" is the warning for a turn closed under Paul's four-case option (2026-12-03),
// cases 1 to 4, including a passing database conflict such as a lock time-out or deadlock, which Paul accepted.
// Its own admission rule is in the parser below (piece B4 of the failed-Send build plan). Unlike "reply_failed" it
// is admitted while the Guide is unavailable or the message room is used up, because the warning must show when Send
// is off. It is never admitted with a failed result, without a conversation, while a turn waits (an uncertain close
// stays waiting) or for an ended conversation.
export const EXPLORER_PRIVATE_ASSISTANCE_KINDS = Object.freeze(["support", "adult_policy", "temporarily_unavailable", "paused", "reply_failed", "memory_refused"] as const);
// The screen shows this in place of the server's failed-reply sentence when the Send was started by a button (a reply
// choice or a suggestion answer): those words were never typed, so "Your words are still in the message box" would be
// untrue. It is the 2026-11-06 draft wording, unchanged; what this case should say or do waits for Paul (2026-11-10).
export const EXPLORER_FAILED_REPLY_BUTTON_NOTE = "The reply did not come through. You can try again.";
// The memory-refusal warning in Paul's approved words (2026-12-14, MEMORY_WORDS_FOR_PAUL.md); a button-started
// Send gets the same words. The constant names are kept.
export const EXPLORER_MEMORY_REFUSED_BUTTON_NOTE = "There was a problem, and your Virtual Guide's reply wasn't saved. If you asked for something in your message, it wasn't recorded.";
// The server's two bodies for the "memory_refused" warning (piece B4), in Paul's approved words of 2026-12-14;
// the first is the button note's sentence. The second adds the
// invitation to Send again. The server sends it only with the result of that Send or of its exact Retry (the
// Explorer's words can still be in the message box), and only when Send works; the parser below refuses it when
// the Guide is unavailable, the safety state is not the ordinary one, or there is no room for a message and its
// reply. A plain read (a Reload, a newly opened screen, another device) always gets the first. The constant names
// are kept. The server's composition keeps its own copy of both (it may import only types from this
// module); its tests compare what it returns with these.
export const EXPLORER_MEMORY_REFUSED_WARNING_DRAFT = EXPLORER_MEMORY_REFUSED_BUTTON_NOTE;
export const EXPLORER_MEMORY_REFUSED_RETRY_DRAFT = EXPLORER_MEMORY_REFUSED_WARNING_DRAFT + " To try again, choose Send.";
export type ExplorerPrivateAssistance = Readonly<{
  kind: typeof EXPLORER_PRIVATE_ASSISTANCE_KINDS[number];
  body: string;
  persisted: false;
}>;
export type ExplorerPrivateConversationResponse = Readonly<{
  version: typeof EXPLORER_PRIVATE_RESPONSE_VERSION;
  result: ExplorerConversationResult;
  assistance: ExplorerPrivateAssistance | null;
  // Only beside the saved result of a button answer to a saved offer: that answer's own stored result.
  waypointOfferResult?: ExplorerWaypointOfferOperationResult;
}>;
function object(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null;
}
function exact(value: Record<string, unknown>, keys: readonly string[]): boolean {
  return Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}
function body(value: unknown): value is string {
  if (typeof value !== "string" || value.trim().length === 0 || value.length > 8192 ||
    /[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/u.test(value)) return false;
  for (let index = 0; index < value.length; index += 1) {
    const unit = value.charCodeAt(index);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(++index);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) return false;
  }
  return true;
}
export function parseExplorerPrivateConversationResponse(value: unknown): ExplorerPrivateConversationResponse | null {
  const hasOfferResult = object(value) && Object.hasOwn(value, "waypointOfferResult");
  if (!object(value) || !exact(value, ["version", "result", "assistance", ...(hasOfferResult ? ["waypointOfferResult"] : [])]) ||
    value.version !== EXPLORER_PRIVATE_RESPONSE_VERSION) return null;
  const result = parseExplorerConversationResult(value.result);
  if (!result) return null;
  if (hasOfferResult) {
    // A button answer's stored result travels only with the successful state it was verified against: never
    // with a failure, with assistance, without a conversation, or for a typed answer.
    const stored = parseExplorerWaypointOfferOperationResult(value.waypointOfferResult);
    if (stored === null || stored.typed || !result.ok || result.state.conversationId === null || value.assistance !== null) return null;
    return Object.freeze({ version: EXPLORER_PRIVATE_RESPONSE_VERSION, result, assistance: null, waypointOfferResult: stored });
  }
  if (value.assistance === null) return Object.freeze({ version: EXPLORER_PRIVATE_RESPONSE_VERSION, result, assistance: null });
  // Static failure assistance can survive lost authority; no private state or
  // generated candidate is admitted by this separate transient projection.
  if (!object(value.assistance) ||
    !exact(value.assistance, ["kind", "body", "persisted"]) || value.assistance.persisted !== false ||
    !(EXPLORER_PRIVATE_ASSISTANCE_KINDS as readonly unknown[]).includes(value.assistance.kind) || !body(value.assistance.body)) return null;
  if (value.assistance.kind === "reply_failed" && (!result.ok || result.state.providerState !== "available" || result.state.pendingTurn)) return null;
  // The memory-refusal warning shows even when Send is off, so its rule does not ask for an available Guide or for
  // message room. It asks for a saved conversation whose turn is closed (a waiting turn means the close is
  // uncertain) and that is not ended. The body that invites another Send is admitted only when Send works: the
  // Guide available, the ordinary safety state, and room for a message and its reply.
  if (value.assistance.kind === "memory_refused" && (!result.ok || result.state.conversationId === null ||
    result.state.pendingTurn || result.state.sessionStatus === "ended" ||
    (value.assistance.body === EXPLORER_MEMORY_REFUSED_RETRY_DRAFT && (result.state.providerState !== "available" ||
      result.state.compassSuggestionReplies !== "available" ||
      result.state.messages.length > EXPLORER_CONVERSATION_LIMITS.messages - 2)))) return null;
  return Object.freeze({ version: EXPLORER_PRIVATE_RESPONSE_VERSION, result,
    assistance: Object.freeze({ kind: value.assistance.kind as ExplorerPrivateAssistance["kind"], body: value.assistance.body, persisted: false }) });
}
