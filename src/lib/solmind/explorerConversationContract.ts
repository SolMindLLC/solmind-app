// Browser-safe feature shapes. All identifiers are opaque selections, never authority.
export const EXPLORER_CONVERSATION_VERSION = "explorer-conversation.v1" as const;
export const EXPLORER_COMPASS_ANCHORS = ["apex", "upper_left", "upper_right", "side_left", "side_right", "lower_left", "lower_center", "lower_right"] as const;
export type ExplorerCompassAnchor = typeof EXPLORER_COMPASS_ANCHORS[number];
export type ExplorerCompassArrangementItem = Readonly<{
  compassItemId: string; anchor: ExplorerCompassAnchor | null; emphasis: 1 | 2 | 3;
}>;
export const EXPLORER_CONVERSATION_LIMITS = Object.freeze({
  messageCharacters: 8_192,
  labelCharacters: 160,
  waypointCharacters: 1_000,
  endingCharacters: 2_048,
  messages: 100,
  compassItems: 24,
  visibleCompassItems: 8,
  // Projection/read bound only. Product capacity comes from the server.
  waypointPage: 20,
});

export type ExplorerConversationMessage = Readonly<{
  id: string;
  role: "explorer" | "virtualGuide";
  body: string;
  createdAt: string;
  // Stored reply suggestions only. S4 does not render or execute them.
  choices?: readonly Readonly<{ label: string }>[];
}>;
export type ExplorerConversationCompassItem = Readonly<{
  id: string;
  sourceMessageId: string;
  label: string;
  // Absent on retained fixtures; rejected points never enter browser state.
  formation?: "saved" | "forming" | "automatic";
  topicId?: string;
  // Latest saved Virtual Guide message for forming wording, separate from its original source.
  wordingMessageId?: string;
  anchor?: ExplorerCompassAnchor | null;
  emphasis?: 1 | 2 | 3 | null;
  mergedIntoItemId?: string | null;
}>;
export type ExplorerCompassCategorySource = Readonly<{
  compassItemId: string;
  sourceMessageId: string;
  label: string;
  mergedIntoItemId: string | null;
  anchor: ExplorerCompassAnchor | null;
  emphasis: 1 | 2 | 3 | null;
}>;
export type ExplorerCompassCategoryChange = Readonly<{
  targetItemId: string;
  memberItemIds: readonly string[];
  beforeItems: readonly ExplorerCompassCategorySource[];
  label: string;
}>;
export const EXPLORER_WAYPOINT_COMPONENTS = ["destination", "meaning", "arrivalSignal"] as const;
export type ExplorerWaypointComponent = typeof EXPLORER_WAYPOINT_COMPONENTS[number];
export const EXPLORER_WAYPOINT_QUESTION_KEYS = Object.freeze({
  destination: "waypoint.destination.v1",
  meaning: "waypoint.meaning.v1",
  arrivalSignal: "waypoint.arrivalSignal.v1",
} as const);
// Virtual Guide wording that the Explorer confirmed in an offer (the .v1 keys stay a fixed application question
// answered by typing).
export const EXPLORER_WAYPOINT_OFFER_QUESTION_KEYS = Object.freeze({
  destination: "waypoint.destination.offer.v1",
  meaning: "waypoint.meaning.offer.v1",
  arrivalSignal: "waypoint.arrivalSignal.offer.v1",
} as const);
export type ExplorerWaypointClarificationAnswer = Readonly<{
  component: ExplorerWaypointComponent; answer: string;
}>;
export type ExplorerWaypointClarification = ExplorerWaypointClarificationAnswer & Readonly<{
  questionKey: typeof EXPLORER_WAYPOINT_QUESTION_KEYS[ExplorerWaypointComponent]
    | typeof EXPLORER_WAYPOINT_OFFER_QUESTION_KEYS[ExplorerWaypointComponent]; recordedAt: string;
}>;
export type ExplorerWaypointLifecycle = Readonly<{
  predecessorWaypointId: string;
  creationReason: "revision" | "revisit";
  clarifications: readonly ExplorerWaypointClarification[];
}>;

export type ExplorerConversationWaypoint = Readonly<{
  id: string;
  // Authoritative currentness; absence of a successor in a page proves nothing.
  isCurrent: boolean;
  createdAt: string;
  sourceMessageId: string;
  title: string;
  destination: string;
  meaning: string;
  arrivalSignal: string;
  status: "chosen" | "reached";
  reachedEvidence?: string | null;
  reachedAt?: string | null;
  release?: Readonly<{ operationId: string; releasedAt: string }>;
  lifecycle?: ExplorerWaypointLifecycle;
}>;
export type ExplorerConversationWaypointDraft = Readonly<{
  id: string;
  title: string | null;
  destination: string | null;
  whyItMatters: string | null;
  arrivalSignal: string | null;
  suggestionMessageId: string;
  // Server-derived (REV473d): the next typed message could be applied to this forming Waypoint as its answer.
  // The database always sends it; retained in-memory fixtures may omit it.
  typedAnswerEligible?: boolean;
}>;
// Saved Waypoint offers (migration 20261116000000_explorer_waypoint_offers.sql). An offer is what the Virtual Guide
// puts under its reply for the Explorer's yes or no: mark a Waypoint Reached, change its wording, or revisit it.
export const EXPLORER_WAYPOINT_OFFER_KINDS = ["reached", "change", "revisit"] as const;
export type ExplorerWaypointOfferKind = typeof EXPLORER_WAYPOINT_OFFER_KINDS[number];
export const EXPLORER_WAYPOINT_OFFER_STATUSES = ["proposed", "confirmed", "declined", "superseded"] as const;
export const EXPLORER_WAYPOINT_OFFER_DROP_REASONS = ["invalid", "target_not_available", "already_offered",
  "evidence_not_found", "no_change", "not_allowed_now"] as const;
export const EXPLORER_WAYPOINT_OFFER_REFUSAL_REASONS = ["history_limit", "active_limit", "target_changed"] as const;
export type ExplorerConversationWaypointOffer = Readonly<{
  id: string;
  status: typeof EXPLORER_WAYPOINT_OFFER_STATUSES[number];
  waypointId: string;
  // The target as it was when the offer was saved; the state itself carries only current versions.
  targetBefore: Readonly<{ title: string; destination: string; whyItMatters: string; arrivalSignal: string;
    stage: "formed" | "reached" | "released" }>;
  suggestionMessageId: string;
  resultWaypointId: string | null;
  // Server-derived facts: the target still equals the snapshot; the next typed message could answer this offer.
  targetCurrent: boolean;
  typedAnswerEligible: boolean;
  // Only for the current presentation of an offer that is still waiting.
  typedAnswerRefusal: typeof EXPLORER_WAYPOINT_OFFER_REFUSAL_REASONS[number] | null;
}> & (
  | Readonly<{ kind: "reached"; evidence: string }>
  | Readonly<{ kind: "change" | "revisit"; title: string; destination: string; whyItMatters: string; arrivalSignal: string }>
);
export type ExplorerConversationWaypointOfferDrop = Readonly<{
  kind: ExplorerWaypointOfferKind | null; reason: typeof EXPLORER_WAYPOINT_OFFER_DROP_REASONS[number];
}>;
// The whole, immutable result of one answer to an offer, taken from that answer's own receipt and never from the
// offer's current row.
export type ExplorerWaypointOfferOperationResult = Readonly<{
  offerId: string; kind: ExplorerWaypointOfferKind; waypointId: string; suggestionMessageId: string;
  response: ExplorerCompassSuggestionResponse; typed: boolean;
  outcome: "confirmed" | "declined" | "kept_open"; resultWaypointId: string | null;
}>;
export type ExplorerConversationRouteEvent = Readonly<{
  operationId: string;
  revision: number;
  kind: "priority_confirmed" | "priority_reoriented" | "attention_changed";
  compassItemId: string;
  label: string;
  recordedAt: string;
  // Historical attention events omit this key; those were Explorer commands.
  actor?: "explorer" | "virtual_guide";
}> | Readonly<{
  operationId: string; revision: number; kind: "arrangement_confirmed";
  previousPriorityId: string | null; priorityId: string | null;
  items: readonly (ExplorerCompassArrangementItem & Readonly<{ label: string }>)[];
  recordedAt: string;
}> | Readonly<{
  operationId: string; revision: number; kind: "category_confirmed";
  change: ExplorerCompassCategoryChange;
  recordedAt: string;
}>;
export type ExplorerConversationEnding = Readonly<{
  operationId: string;
  revision: number;
  endedAt: string;
  directionsTaken: string;
  routeThroughRevision: number;
}>;
export type ExplorerCompassSuggestionResponse = "right" | "close" | "not_it";
export type ExplorerCompassSuggestionReplies = "available" | "support" | "adult_policy" | "unavailable";
export type ExplorerWaypointCapacity = Readonly<{
  activeCount: number;
  activeLimit: number;
  historyRoom: boolean;
  // Lane 12: whether this conversation can still form a different Waypoint (fewer than five originals).
  conversationRoom: boolean;
}>;
// What a capacity check is for: a new Waypoint needs every room, a revisit history and an active place,
// and a revision only history.
export type ExplorerWaypointCapacityPurpose = "new" | "revisit" | "revision";
export type ExplorerWaypointProjection = Readonly<{
  kind: "current_heads";
  limit: 20;
  hasMore: boolean;
  totalHeads: number;
}>;
export type ExplorerCompassChangeBundle = Readonly<{
  operationId: string; replyMessageId: string; revision: number;
  changes: readonly Readonly<{ kind: "added"; pointId: string; label: string;
    anchor: ExplorerCompassAnchor; noticeKind: "early_topic" | "not_yet_clear" }>[];
}>;
export type ExplorerConversationState = Readonly<{
  // Optional on retained in-memory fixtures; parsed results always supply both.
  compassMode?: "legacy" | "automatic";
  compassChanges?: readonly ExplorerCompassChangeBundle[];
  version: typeof EXPLORER_CONVERSATION_VERSION;
  conversationId: string | null;
  revision: number;
  pendingTurn: boolean;
  turnedDownLimitReached: boolean;
  providerState: "unavailable" | "available";
  // Server-derived presentation capability; never browser authority.
  compassSuggestionReplies?: ExplorerCompassSuggestionReplies;
  messages: readonly ExplorerConversationMessage[];
  compassItems: readonly ExplorerConversationCompassItem[];
  priorityId: string | null;
  attentionId: string | null;
  waypoints: readonly ExplorerConversationWaypoint[];
  waypointCapacity: ExplorerWaypointCapacity;
  waypointProjection: ExplorerWaypointProjection;
  waypointDraft: ExplorerConversationWaypointDraft | null;
  // The saved offer state. The database always sends the three together; retained in-memory fixtures may omit
  // all three, which reads as no offer, no dropped offer and no Reached offer made.
  waypointOffer?: ExplorerConversationWaypointOffer | null;
  waypointOfferDrop?: ExplorerConversationWaypointOfferDrop | null;
  reachedOfferedWaypointIds?: readonly string[];
  route?: readonly ExplorerConversationRouteEvent[];
  sessionStatus?: "active" | "ended" | null;
  ending?: ExplorerConversationEnding | null;
}>;
type CommandBase = Readonly<{ operationId: string; expectedRevision: number }>;
export type ExplorerConversationCommand = CommandBase & (
  // timeZone and utcOffsetMinutes (memory step 2): where the Explorer is when they send, as the browser reports it;
  // recorded with the Send so that memory can date what was said. Neither is required and neither changes the reply.
  | Readonly<{ kind: "send"; body: string; replyChoice?: true; timeZone?: string; utcOffsetMinutes?: number }>
  | Readonly<{ kind: "end_conversation"; conversationId: string }>
  | Readonly<{ kind: "add_compass"; sourceMessageId: string; label: string }>
  | Readonly<{ kind: "confirm_priority"; itemId: string }>
  | Readonly<{ kind: "set_attention"; itemId: string }>
  | Readonly<{ kind: "respond_compass_suggestion"; itemId: string; response: ExplorerCompassSuggestionResponse }>
  | Readonly<{ kind: "respond_waypoint_draft"; draftId: string; response: ExplorerCompassSuggestionResponse }>
  | Readonly<{ kind: "respond_waypoint_offer"; offerId: string; response: ExplorerCompassSuggestionResponse }>
  | Readonly<{ kind: "confirm_compass_arrangement"; priorityId: string | null; items: readonly ExplorerCompassArrangementItem[] }>
  | Readonly<{ kind: "confirm_compass_category"; targetItemId: string; memberItemIds: readonly string[]; label: string }>
  | Readonly<{ kind: "confirm_waypoint"; sourceMessageId: string; destination: string;
      meaning: string; arrivalSignal: string }>
  | Readonly<{ kind: "confirm_reached"; waypointId: string; evidence: string }>
  | Readonly<{ kind: "release_waypoint"; waypointId: string }>
  | Readonly<{ kind: "revise_waypoint"; waypointId: string; answers: readonly ExplorerWaypointClarificationAnswer[] }>
  | Readonly<{ kind: "revisit_waypoint"; waypointId: string; answers: readonly ExplorerWaypointClarificationAnswer[] }>
);
export type ExplorerConversationError =
  | "unavailable" | "denied" | "refresh_required" | "provider_unavailable";
export type ExplorerConversationResult =
  | Readonly<{ ok: true; state: ExplorerConversationState; error: null }>
  | Readonly<{ ok: false; state: null; error: ExplorerConversationError }>;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function object(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
function keys(value: Record<string, unknown>, expected: readonly string[]): boolean {
  const actual = Object.keys(value);
  return actual.length === expected.length && actual.every((key) => expected.includes(key));
}
function id(value: unknown): value is string { return typeof value === "string" && UUID.test(value); }
function text(value: unknown, maximum: number, multiline = false): value is string {
  if (typeof value !== "string" || !value.trim() || value.length > maximum) return false;
  if ((multiline ? /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f]/ : /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/).test(value)) return false;
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(++index);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
    } else if (code >= 0xdc00 && code <= 0xdfff) return false;
  }
  return true;
}
// The same bounded text rule for the private Your Waypoints contract (explorerYourWaypointsContract.ts).
export function isExplorerConversationText(value: unknown, maximum: number, multiline = false): value is string {
  return text(value, maximum, multiline);
}
export function parseExplorerConversationWaypointDraft(value: unknown): ExplorerConversationWaypointDraft | null | undefined {
  if (value === null) return null;
  const hasEligible = object(value) && Object.hasOwn(value, "typedAnswerEligible");
  if (!object(value) || !keys(value, ["id", "title", "destination", "whyItMatters", "arrivalSignal", "suggestionMessageId",
      ...(hasEligible ? ["typedAnswerEligible"] : [])]) ||
      Reflect.ownKeys(value).length !== (hasEligible ? 7 : 6) || Object.keys(value).some(key => {
        const descriptor = Object.getOwnPropertyDescriptor(value, key);
        return !descriptor?.enumerable || !("value" in descriptor);
      }) || !isExplorerConversationId(value.id) ||
      !isExplorerConversationId(value.suggestionMessageId) ||
      (hasEligible && typeof value.typedAnswerEligible !== "boolean")) return undefined;
  for (const field of ["title", "destination", "whyItMatters", "arrivalSignal"] as const) {
    const part = value[field];
    if (part !== null && (!text(part, EXPLORER_CONVERSATION_LIMITS.waypointCharacters, true) || part !== part.trim() ||
        /[\u0009\u200b-\u200d\u202a-\u202e\u2060\u2066-\u2069\ufeff]/u.test(part))) return undefined;
  }
  return Object.freeze({ id: value.id, title: value.title as string | null, destination: value.destination as string | null,
    whyItMatters: value.whyItMatters as string | null, arrivalSignal: value.arrivalSignal as string | null,
    suggestionMessageId: value.suggestionMessageId,
    ...(hasEligible ? { typedAnswerEligible: value.typedAnswerEligible as boolean } : {}) });
}
function ownData(value: Record<string, unknown>, count: number): boolean {
  return Reflect.ownKeys(value).length === count && Object.keys(value).every(key => {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return descriptor !== undefined && descriptor.enumerable === true && "value" in descriptor;
  });
}
function offeredText(value: unknown): value is string {
  return text(value, EXPLORER_CONVERSATION_LIMITS.waypointCharacters, true) && value === value.trim() &&
    !/[\u0009\u200b-\u200d\u202a-\u202e\u2060\u2066-\u2069\ufeff]/u.test(value);
}
// The saved offer of the conversation state: null when there is none, undefined when the value is not a valid offer.
export function parseExplorerConversationWaypointOffer(value: unknown): ExplorerConversationWaypointOffer | null | undefined {
  if (value === null) return null;
  const common = ["id", "kind", "status", "waypointId", "targetBefore", "suggestionMessageId", "resultWaypointId",
    "targetCurrent", "typedAnswerEligible", "typedAnswerRefusal"];
  if (!object(value) || !Object.hasOwn(value, "kind") || !("value" in (Object.getOwnPropertyDescriptor(value, "kind") ?? {}))) return undefined;
  const reached = value.kind === "reached";
  const own = [...common, ...(reached ? ["evidence"] : ["title", "destination", "whyItMatters", "arrivalSignal"])];
  if (!keys(value, own) || !ownData(value, own.length) ||
      !EXPLORER_WAYPOINT_OFFER_KINDS.includes(value.kind as ExplorerWaypointOfferKind) ||
      !EXPLORER_WAYPOINT_OFFER_STATUSES.includes(value.status as ExplorerConversationWaypointOffer["status"]) ||
      !isExplorerConversationId(value.id) || !isExplorerConversationId(value.waypointId) ||
      !isExplorerConversationId(value.suggestionMessageId) ||
      !(value.resultWaypointId === null || isExplorerConversationId(value.resultWaypointId)) ||
      // A result Waypoint exists exactly when the offer was confirmed: the target itself for Reached, a new version otherwise.
      (value.resultWaypointId !== null) !== (value.status === "confirmed") ||
      (value.resultWaypointId !== null && reached !== (value.resultWaypointId === value.waypointId)) ||
      typeof value.targetCurrent !== "boolean" || typeof value.typedAnswerEligible !== "boolean" ||
      (value.typedAnswerEligible && value.status !== "proposed") ||
      !(value.typedAnswerRefusal === null || (value.status === "proposed" &&
        EXPLORER_WAYPOINT_OFFER_REFUSAL_REASONS.includes(value.typedAnswerRefusal as typeof EXPLORER_WAYPOINT_OFFER_REFUSAL_REASONS[number])))) return undefined;
  const before = value.targetBefore;
  if (!object(before) || !keys(before, ["title", "destination", "whyItMatters", "arrivalSignal", "stage"]) || !ownData(before, 5) ||
      !["formed", "reached", "released"].includes(before.stage as string) ||
      // Reached and change start from a Waypoint in progress; revisit from one that is Reached or Released.
      (value.kind === "revisit") === (before.stage === "formed") ||
      ![before.title, before.destination, before.whyItMatters, before.arrivalSignal]
        .every(part => text(part, EXPLORER_CONVERSATION_LIMITS.waypointCharacters, true))) return undefined;
  if (reached ? !text(value.evidence, EXPLORER_CONVERSATION_LIMITS.waypointCharacters, true)
    : ![value.title, value.destination, value.whyItMatters, value.arrivalSignal].every(offeredText)) return undefined;
  const shared = { id: value.id, status: value.status as ExplorerConversationWaypointOffer["status"], waypointId: value.waypointId,
    targetBefore: Object.freeze({ title: before.title as string, destination: before.destination as string,
      whyItMatters: before.whyItMatters as string, arrivalSignal: before.arrivalSignal as string,
      stage: before.stage as "formed" | "reached" | "released" }),
    suggestionMessageId: value.suggestionMessageId, resultWaypointId: value.resultWaypointId as string | null,
    targetCurrent: value.targetCurrent, typedAnswerEligible: value.typedAnswerEligible,
    typedAnswerRefusal: value.typedAnswerRefusal as ExplorerConversationWaypointOffer["typedAnswerRefusal"] };
  return reached ? Object.freeze({ ...shared, kind: "reached" as const, evidence: value.evidence as string })
    : Object.freeze({ ...shared, kind: value.kind as "change" | "revisit", title: value.title as string,
      destination: value.destination as string, whyItMatters: value.whyItMatters as string,
      arrivalSignal: value.arrivalSignal as string });
}
// The quiet fact that the latest reply's offer was not saved: null when there is none, undefined when invalid.
export function parseExplorerConversationWaypointOfferDrop(value: unknown): ExplorerConversationWaypointOfferDrop | null | undefined {
  if (value === null) return null;
  if (!object(value) || !keys(value, ["kind", "reason"]) || !ownData(value, 2) ||
      !(value.kind === null || EXPLORER_WAYPOINT_OFFER_KINDS.includes(value.kind as ExplorerWaypointOfferKind)) ||
      !EXPLORER_WAYPOINT_OFFER_DROP_REASONS.includes(value.reason as ExplorerConversationWaypointOfferDrop["reason"])) return undefined;
  return Object.freeze({ kind: value.kind as ExplorerWaypointOfferKind | null,
    reason: value.reason as ExplorerConversationWaypointOfferDrop["reason"] });
}
// One answer's stored result: the outcome fits the answer, and a result Waypoint is named exactly when confirmed.
export function parseExplorerWaypointOfferOperationResult(value: unknown): ExplorerWaypointOfferOperationResult | null {
  if (!object(value) || !keys(value, ["offerId", "kind", "waypointId", "suggestionMessageId", "response", "typed",
      "outcome", "resultWaypointId"]) || !ownData(value, 8) ||
      !isExplorerConversationId(value.offerId) || !isExplorerConversationId(value.waypointId) ||
      !isExplorerConversationId(value.suggestionMessageId) ||
      !EXPLORER_WAYPOINT_OFFER_KINDS.includes(value.kind as ExplorerWaypointOfferKind) ||
      !["right", "close", "not_it"].includes(value.response as string) || typeof value.typed !== "boolean" ||
      value.outcome !== (value.response === "right" ? "confirmed" : value.response === "not_it" ? "declined" : "kept_open") ||
      (value.kind === "reached" && value.response === "close") ||
      !(value.resultWaypointId === null || isExplorerConversationId(value.resultWaypointId)) ||
      (value.resultWaypointId !== null) !== (value.outcome === "confirmed") ||
      (value.resultWaypointId !== null && (value.kind === "reached") !== (value.resultWaypointId === value.waypointId))) return null;
  return Object.freeze({ offerId: value.offerId, kind: value.kind as ExplorerWaypointOfferKind, waypointId: value.waypointId,
    suggestionMessageId: value.suggestionMessageId, response: value.response as ExplorerCompassSuggestionResponse,
    typed: value.typed, outcome: value.outcome as ExplorerWaypointOfferOperationResult["outcome"],
    resultWaypointId: value.resultWaypointId as string | null });
}
function revision(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 2_147_483_647;
}
export function parseExplorerWaypointCapacity(value: unknown): ExplorerWaypointCapacity | null {
  if (!object(value) || !keys(value, ["activeCount", "activeLimit", "historyRoom", "conversationRoom"]) ||
      Reflect.ownKeys(value).length !== 4 ||
      Object.keys(value).some(key => !("value" in (Object.getOwnPropertyDescriptor(value, key) ?? {}))) ||
      !revision(value.activeCount) || !revision(value.activeLimit) || value.activeLimit < 1 ||
      typeof value.historyRoom !== "boolean" || typeof value.conversationRoom !== "boolean") return null;
  return Object.freeze({ activeCount: value.activeCount, activeLimit: value.activeLimit, historyRoom: value.historyRoom,
    conversationRoom: value.conversationRoom });
}

export function waypointHasCapacity(state: Pick<ExplorerConversationState, "waypointCapacity">,
  purpose: ExplorerWaypointCapacityPurpose = "new"): boolean {
  const capacity = parseExplorerWaypointCapacity(state.waypointCapacity);
  return capacity !== null && capacity.historyRoom &&
    (purpose !== "new" || capacity.conversationRoom) &&
    (purpose === "revision" || capacity.activeCount < capacity.activeLimit);
}
function instant(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|\+00:00)$/.test(value)) return false;
  const milliseconds = Date.parse(value);
  return Number.isFinite(milliseconds) && new Date(milliseconds).toISOString().slice(0, 19) === value.slice(0, 19);
}
// Exact selectors/times for new lifecycle surfaces. Keep prior parsers' behavior unchanged.
export function isExplorerConversationId(value: unknown): value is string {
  return typeof value === "string" && UUID.exec(value)?.[0] === value;
}
export function isExplorerConversationInstant(value: unknown): value is string {
  return typeof value === "string" &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|\+00:00)$/.exec(value)?.[0] === value && instant(value);
}
// Application questions and Explorer answers are explicit clarification sources,
// never copied conversation quotations or a claim of a model-generated message.
export function parseExplorerWaypointClarificationAnswers(value: unknown): readonly ExplorerWaypointClarificationAnswer[] | null {
  if (!Array.isArray(value) || value.length > EXPLORER_WAYPOINT_COMPONENTS.length) return null;
  const answers: ExplorerWaypointClarificationAnswer[] = [];
  let previousComponent = -1;
  for (const item of value) {
    if (!object(item) || !keys(item, ["component", "answer"]) || Reflect.ownKeys(item).length !== 2 ||
        !EXPLORER_WAYPOINT_COMPONENTS.includes(item.component as ExplorerWaypointComponent) ||
        !text(item.answer, EXPLORER_CONVERSATION_LIMITS.waypointCharacters, true) || item.answer !== item.answer.trim()) return null;
    const component = item.component as ExplorerWaypointComponent;
    const position = EXPLORER_WAYPOINT_COMPONENTS.indexOf(component);
    if (position <= previousComponent) return null;
    previousComponent = position;
    answers.push(Object.freeze({ component, answer: item.answer }));
  }
  return Object.freeze(answers);
}

// A bounded page can omit ancestors. Where both versions are present, retain
// the full lineage checks; SQL validates complete lineage before projection.
export function waypointLineageValid(waypoints: readonly ExplorerConversationWaypoint[]): boolean {
  const byId = new Map(waypoints.map(item => [item.id, item]));
  const predecessors = new Set<string>();
  for (const item of waypoints) {
    const lifecycle = item.lifecycle;
    if (lifecycle === undefined) continue;
    const predecessor = byId.get(lifecycle.predecessorWaypointId);
    if (lifecycle.predecessorWaypointId === item.id || predecessors.has(lifecycle.predecessorWaypointId) ||
        (lifecycle.creationReason === "revision" && lifecycle.clarifications.length === 0)) return false;
    predecessors.add(lifecycle.predecessorWaypointId);
    if (!predecessor) continue;
    if (predecessor.isCurrent || item.sourceMessageId !== predecessor.sourceMessageId) return false;
    if (lifecycle.creationReason === "revision"
      ? predecessor.status !== "chosen" || predecessor.release !== undefined || lifecycle.clarifications.length === 0
      : predecessor.status !== "reached" && predecessor.release === undefined) return false;
    let changed = false;
    for (const component of EXPLORER_WAYPOINT_COMPONENTS) {
      const clarification = lifecycle.clarifications.find(answer => answer.component === component);
      if (item[component] !== (clarification?.answer ?? predecessor[component])) return false;
      if (item[component] !== predecessor[component]) changed = true;
    }
    if (lifecycle.creationReason === "revision" && !changed) return false;
  }
  for (const item of waypoints) {
    const visited = new Set<string>();
    let current: ExplorerConversationWaypoint | undefined = item;
    while (current !== undefined) {
      if (visited.has(current.id)) return false;
      visited.add(current.id);
      current = current.lifecycle === undefined ? undefined : byId.get(current.lifecycle.predecessorWaypointId);
    }
  }
  return true;
}

function anchor(value: unknown): value is ExplorerCompassAnchor | null {
  return value === null || EXPLORER_COMPASS_ANCHORS.includes(value as ExplorerCompassAnchor);
}
function emphasis(value: unknown): value is 1 | 2 | 3 {
  return value === 1 || value === 2 || value === 3;
}
function arrangementValid(items: readonly ExplorerCompassArrangementItem[], priorityId: string | null): boolean {
  const identifiers = new Set(items.map(item => item.compassItemId));
  const visible = items.filter(item => item.anchor !== null);
  return identifiers.size === items.length && visible.length <= EXPLORER_CONVERSATION_LIMITS.visibleCompassItems &&
    new Set(visible.map(item => item.anchor)).size === visible.length &&
    (priorityId === null || items.some(item => item.compassItemId === priorityId && item.anchor === "apex"));
}

// The bounded retained-point graph is conversation-local. Retired originals may
// keep old layout, but every link must terminate at one retained current head.
function mergeGraphValid(items: readonly Readonly<{ id: string; mergedIntoItemId?: string | null }>[]): boolean {
  const byId = new Map(items.map(item => [item.id, item]));
  for (const item of items) {
    const visited = new Set<string>();
    let current: typeof item | undefined = item;
    while (current) {
      if (visited.has(current.id)) return false;
      visited.add(current.id);
      if (current.mergedIntoItemId == null) break;
      current = byId.get(current.mergedIntoItemId);
      if (!current) return false;
    }
  }
  return true;
}

function parseCategoryChange(value: unknown, retained: readonly ExplorerConversationCompassItem[]): ExplorerCompassCategoryChange | null {
  if (!object(value) || !keys(value, ["targetItemId", "memberItemIds", "beforeItems", "label"]) ||
      !isExplorerConversationId(value.targetItemId) || !text(value.label, EXPLORER_CONVERSATION_LIMITS.labelCharacters) ||
      !Array.isArray(value.memberItemIds) || value.memberItemIds.length < 1 ||
      value.memberItemIds.length > EXPLORER_CONVERSATION_LIMITS.compassItems ||
      !value.memberItemIds.every(isExplorerConversationId) ||
      new Set(value.memberItemIds).size !== value.memberItemIds.length || !value.memberItemIds.includes(value.targetItemId) ||
      value.memberItemIds.some((item, index, all) => index > 0 && all[index - 1] >= item) ||
      !Array.isArray(value.beforeItems) || value.beforeItems.length < value.memberItemIds.length ||
      value.beforeItems.length > EXPLORER_CONVERSATION_LIMITS.compassItems) return null;
  const memberItemIds = value.memberItemIds as string[];
  const retainedById = new Map(retained.map(item => [item.id, item]));
  const beforeItems: ExplorerCompassCategorySource[] = [];
  for (const item of value.beforeItems) {
    if (!object(item) || !keys(item, ["compassItemId", "sourceMessageId", "label", "mergedIntoItemId", "anchor", "emphasis"]) ||
        !isExplorerConversationId(item.compassItemId) || !isExplorerConversationId(item.sourceMessageId) ||
        retainedById.get(item.compassItemId)?.sourceMessageId !== item.sourceMessageId ||
        !text(item.label, EXPLORER_CONVERSATION_LIMITS.labelCharacters) ||
        !(item.mergedIntoItemId === null || isExplorerConversationId(item.mergedIntoItemId)) ||
        (!(item.anchor === null && item.emphasis === null) && (!anchor(item.anchor) || !emphasis(item.emphasis))) ||
        (beforeItems.length > 0 && beforeItems[beforeItems.length - 1].compassItemId >= item.compassItemId)) return null;
    beforeItems.push(Object.freeze({ compassItemId: item.compassItemId, sourceMessageId: item.sourceMessageId,
      label: item.label, mergedIntoItemId: item.mergedIntoItemId as string | null,
      anchor: item.anchor as ExplorerCompassAnchor | null, emphasis: item.emphasis as 1 | 2 | 3 | null }));
  }
  const graph = beforeItems.map(item => ({ id: item.compassItemId, mergedIntoItemId: item.mergedIntoItemId }));
  if (!mergeGraphValid(graph)) return null;
  const heads = beforeItems.filter(item => item.mergedIntoItemId === null);
  if (heads.length !== memberItemIds.length ||
      heads.some(item => !memberItemIds.includes(item.compassItemId))) return null;
  const visibleHeads = heads.filter(item => item.anchor !== null);
  if (new Set(visibleHeads.map(item => item.anchor)).size !== visibleHeads.length) return null;
  return Object.freeze({ targetItemId: value.targetItemId, memberItemIds: Object.freeze([...memberItemIds]),
    beforeItems: Object.freeze(beforeItems), label: value.label });
}
// Memory step 2: the two optional Send fields. The same rules are checked by the database when it stores them
// (public.solmind_prepare_explorer_conversation_turn_v3): an IANA zone name of 1 to 64 characters, and whole minutes
// east of UTC from -840 to 840.
export function isExplorerSendTimeZone(value: unknown): value is string {
  return typeof value === "string" && value.length >= 1 && value.length <= 64 && /^[A-Za-z0-9_+\-/]+$/.test(value);
}
export function isExplorerSendUtcOffsetMinutes(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= -840 && value <= 840;
}
// What the browser can tell about the Explorer's time zone right now. A value it cannot give, or one that would
// not pass the checks above, is left out, so these fields can never be the reason a Send is refused.
export function readExplorerSendTimeZone(now: Date = new Date()): Readonly<{ timeZone?: string; utcOffsetMinutes?: number }> {
  let timeZone: unknown;
  try { timeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { timeZone = undefined; }
  let utcOffsetMinutes: unknown;
  // getTimezoneOffset counts minutes west of UTC; the Send carries minutes east. 0 - x also turns -0 into 0.
  try { utcOffsetMinutes = 0 - now.getTimezoneOffset(); } catch { utcOffsetMinutes = undefined; }
  return Object.freeze({ ...(isExplorerSendTimeZone(timeZone) ? { timeZone } : {}),
    ...(isExplorerSendUtcOffsetMinutes(utcOffsetMinutes) ? { utcOffsetMinutes } : {}) });
}
export function parseExplorerConversationCommand(value: unknown): ExplorerConversationCommand | null {
  if (!object(value) || !id(value.operationId) || !revision(value.expectedRevision)) return null;
  const base = ["kind", "operationId", "expectedRevision"];
  switch (value.kind) {
    case "send": {
      const hasReplyChoice = Object.hasOwn(value, "replyChoice");
      // Memory step 2 (2026-11-17): the Explorer's time zone and offset, each optional and checked when present.
      const hasTimeZone = Object.hasOwn(value, "timeZone");
      const hasUtcOffset = Object.hasOwn(value, "utcOffsetMinutes");
      const optional = [...(hasReplyChoice ? ["replyChoice"] : []), ...(hasTimeZone ? ["timeZone"] : []),
        ...(hasUtcOffset ? ["utcOffsetMinutes"] : [])];
      if (!keys(value, [...base, "body", ...optional]) ||
          Reflect.ownKeys(value).length !== 4 + optional.length ||
          (hasReplyChoice && value.replyChoice !== true) ||
          (hasTimeZone && !isExplorerSendTimeZone(value.timeZone)) ||
          (hasUtcOffset && !isExplorerSendUtcOffsetMinutes(value.utcOffsetMinutes)) ||
          !text(value.body, EXPLORER_CONVERSATION_LIMITS.messageCharacters, true)) return null;
      break;
    }
    case "end_conversation":
      if (!keys(value, [...base, "conversationId"]) || !isExplorerConversationId(value.operationId) ||
          !isExplorerConversationId(value.conversationId)) return null;
      break;
    case "add_compass":
      if (!keys(value, [...base, "sourceMessageId", "label"]) || !id(value.sourceMessageId) || !text(value.label, EXPLORER_CONVERSATION_LIMITS.labelCharacters)) return null;
      break;
    case "confirm_priority": case "set_attention":
      if (!keys(value, [...base, "itemId"]) || !id(value.itemId)) return null;
      break;
    case "respond_compass_suggestion":
      if (!keys(value, [...base, "itemId", "response"]) || Reflect.ownKeys(value).length !== 5 ||
          !isExplorerConversationId(value.operationId) || !isExplorerConversationId(value.itemId) ||
          !["right", "close", "not_it"].includes(value.response as string)) return null;
      break;
    case "respond_waypoint_draft":
      if (!keys(value, [...base, "draftId", "response"]) || Reflect.ownKeys(value).length !== 5 ||
          !isExplorerConversationId(value.operationId) || !isExplorerConversationId(value.draftId) ||
          !["right", "close", "not_it"].includes(value.response as string)) return null;
      break;
    case "respond_waypoint_offer":
      if (!keys(value, [...base, "offerId", "response"]) || Reflect.ownKeys(value).length !== 5 ||
          !isExplorerConversationId(value.operationId) || !isExplorerConversationId(value.offerId) ||
          !["right", "close", "not_it"].includes(value.response as string)) return null;
      break;
    case "confirm_compass_arrangement": {
      if (!keys(value, [...base, "priorityId", "items"]) || !(value.priorityId === null || id(value.priorityId)) ||
          !Array.isArray(value.items) || value.items.length > EXPLORER_CONVERSATION_LIMITS.compassItems) return null;
      const items: ExplorerCompassArrangementItem[] = [];
      for (const item of value.items) {
        if (!object(item) || !keys(item, ["compassItemId", "anchor", "emphasis"]) || !id(item.compassItemId) ||
            !anchor(item.anchor) || !emphasis(item.emphasis)) return null;
        items.push(Object.freeze({ compassItemId: item.compassItemId, anchor: item.anchor, emphasis: item.emphasis }));
      }
      if (!arrangementValid(items, value.priorityId as string | null)) return null;
      return Object.freeze({ kind: value.kind, operationId: value.operationId, expectedRevision: value.expectedRevision,
        priorityId: value.priorityId as string | null, items: Object.freeze(items) });
    }
    case "confirm_compass_category": {
      if (!keys(value, [...base, "targetItemId", "memberItemIds", "label"]) || !isExplorerConversationId(value.targetItemId) ||
          !Array.isArray(value.memberItemIds) || value.memberItemIds.length < 1 ||
          value.memberItemIds.length > EXPLORER_CONVERSATION_LIMITS.compassItems ||
          !value.memberItemIds.every(isExplorerConversationId) || new Set(value.memberItemIds).size !== value.memberItemIds.length ||
          !value.memberItemIds.includes(value.targetItemId) || !text(value.label, EXPLORER_CONVERSATION_LIMITS.labelCharacters)) return null;
      return Object.freeze({ kind: value.kind, operationId: value.operationId, expectedRevision: value.expectedRevision,
        targetItemId: value.targetItemId, memberItemIds: Object.freeze([...value.memberItemIds]), label: value.label });
    }
    case "confirm_waypoint":
      if (!keys(value, [...base, "sourceMessageId", "destination", "meaning", "arrivalSignal"]) || !id(value.sourceMessageId) ||
          !text(value.destination, EXPLORER_CONVERSATION_LIMITS.waypointCharacters, true) ||
          !text(value.meaning, EXPLORER_CONVERSATION_LIMITS.waypointCharacters, true) ||
          !text(value.arrivalSignal, EXPLORER_CONVERSATION_LIMITS.waypointCharacters, true)) return null;
      break;
    case "revise_waypoint": case "revisit_waypoint": {
      if (!keys(value, [...base, "waypointId", "answers"]) || !isExplorerConversationId(value.operationId) ||
          !isExplorerConversationId(value.waypointId)) return null;
      const answers = parseExplorerWaypointClarificationAnswers(value.answers);
      if (answers === null || (value.kind === "revise_waypoint" && answers.length === 0)) return null;
      return Object.freeze({ kind: value.kind, operationId: value.operationId, expectedRevision: value.expectedRevision,
        waypointId: value.waypointId, answers });
    }
    case "release_waypoint":
      if (!keys(value, [...base, "waypointId"]) || !isExplorerConversationId(value.operationId) ||
          !isExplorerConversationId(value.waypointId)) return null;
      break;
    case "confirm_reached":
      if (!keys(value, [...base, "waypointId", "evidence"]) || !id(value.waypointId) || !text(value.evidence, EXPLORER_CONVERSATION_LIMITS.waypointCharacters, true)) return null;
      break;
    default: return null;
  }
  return Object.freeze({ ...value }) as ExplorerConversationCommand;
}

// The source message is checked by the conversation parser. Private history
// reads carry source/conversation identities without disclosing the transcript.
export function parseExplorerConversationWaypoint(item: unknown): ExplorerConversationWaypoint | null {
  if (!object(item) || Reflect.ownKeys(item).length !== Object.keys(item).length ||
      Object.keys(item).some(key => !("value" in (Object.getOwnPropertyDescriptor(item, key) ?? {})))) return null;
  const hasReached = Object.hasOwn(item, "reachedEvidence") || Object.hasOwn(item, "reachedAt");
  const hasRelease = Object.hasOwn(item, "release");
  const hasWaypointLifecycle = Object.hasOwn(item, "lifecycle");
  if (!keys(item, ["id", "isCurrent", "createdAt", "sourceMessageId", "title", "destination", "meaning", "arrivalSignal", "status", ...(hasReached ? ["reachedEvidence", "reachedAt"] : []), ...(hasRelease ? ["release"] : []), ...(hasWaypointLifecycle ? ["lifecycle"] : [])]) ||
      !isExplorerConversationId(item.id) || typeof item.isCurrent !== "boolean" || !isExplorerConversationInstant(item.createdAt) ||
      !isExplorerConversationId(item.sourceMessageId) ||
      !text(item.title, EXPLORER_CONVERSATION_LIMITS.waypointCharacters, true) ||
      !text(item.destination, EXPLORER_CONVERSATION_LIMITS.waypointCharacters, true) ||
      !text(item.meaning, EXPLORER_CONVERSATION_LIMITS.waypointCharacters, true) ||
      !text(item.arrivalSignal, EXPLORER_CONVERSATION_LIMITS.waypointCharacters, true) ||
      !["chosen", "reached"].includes(item.status as string)) return null;
  if (hasReached && (item.status === "chosen"
    ? item.reachedEvidence !== null || item.reachedAt !== null
    : !text(item.reachedEvidence, EXPLORER_CONVERSATION_LIMITS.waypointCharacters, true) || !instant(item.reachedAt))) return null;
  let release: ExplorerConversationWaypoint["release"];
  if (hasRelease) {
    const captured = item.release;
    if (item.status !== "chosen" || !object(captured) || Reflect.ownKeys(captured).length !== 2 ||
        !keys(captured, ["operationId", "releasedAt"]) || !isExplorerConversationId(captured.operationId) ||
        !isExplorerConversationInstant(captured.releasedAt)) return null;
    release = Object.freeze({ operationId: captured.operationId, releasedAt: captured.releasedAt });
  }
  let lifecycle: ExplorerWaypointLifecycle | undefined;
  if (hasWaypointLifecycle) {
    const saved = item.lifecycle;
    if (!object(saved) || !keys(saved, ["predecessorWaypointId", "creationReason", "clarifications"]) ||
        Reflect.ownKeys(saved).length !== 3 || !isExplorerConversationId(saved.predecessorWaypointId) ||
        saved.predecessorWaypointId === item.id ||
        !["revision", "revisit"].includes(saved.creationReason as string) || !Array.isArray(saved.clarifications) ||
        saved.clarifications.length > EXPLORER_WAYPOINT_COMPONENTS.length ||
        (saved.creationReason === "revision" && saved.clarifications.length === 0) ||
        (item.status === "reached" && !hasReached)) return null;
    const clarifications: ExplorerWaypointClarification[] = [];
    let previousComponent = -1;
    // Either the typed-answer keys or the offer keys, never both in one version.
    let offerKeys = false;
    for (const answer of saved.clarifications) {
      if (!object(answer) || !keys(answer, ["component", "questionKey", "answer", "recordedAt"]) ||
          Reflect.ownKeys(answer).length !== 4 ||
          !EXPLORER_WAYPOINT_COMPONENTS.includes(answer.component as ExplorerWaypointComponent) ||
          !text(answer.answer, EXPLORER_CONVERSATION_LIMITS.waypointCharacters, true) || answer.answer !== answer.answer.trim() ||
          !isExplorerConversationInstant(answer.recordedAt)) return null;
      const component = answer.component as ExplorerWaypointComponent;
      const position = EXPLORER_WAYPOINT_COMPONENTS.indexOf(component);
      const offerKey = answer.questionKey === EXPLORER_WAYPOINT_OFFER_QUESTION_KEYS[component];
      if (position <= previousComponent || (clarifications.length > 0 && offerKey !== offerKeys) ||
          (!offerKey && answer.questionKey !== EXPLORER_WAYPOINT_QUESTION_KEYS[component]) ||
          answer.answer !== item[component]) return null;
      previousComponent = position; offerKeys = offerKey;
      clarifications.push(Object.freeze({ component,
        questionKey: offerKey ? EXPLORER_WAYPOINT_OFFER_QUESTION_KEYS[component] : EXPLORER_WAYPOINT_QUESTION_KEYS[component],
        answer: answer.answer, recordedAt: answer.recordedAt }));
    }
    lifecycle = Object.freeze({ predecessorWaypointId: saved.predecessorWaypointId,
      creationReason: saved.creationReason as ExplorerWaypointLifecycle["creationReason"],
      clarifications: Object.freeze(clarifications) });
  }
  return Object.freeze({ id: item.id, isCurrent: item.isCurrent, createdAt: item.createdAt,
    sourceMessageId: item.sourceMessageId, title: item.title, destination: item.destination,
    meaning: item.meaning, arrivalSignal: item.arrivalSignal, status: item.status as ExplorerConversationWaypoint["status"],
    ...(hasReached ? { reachedEvidence: item.reachedEvidence as string | null, reachedAt: item.reachedAt as string | null } : {}),
    ...(release === undefined ? {} : { release }), ...(lifecycle === undefined ? {} : { lifecycle }) });
}

export function parseExplorerConversationResult(value: unknown): ExplorerConversationResult | null {
  if (!object(value) || !keys(value, ["ok", "state", "error"])) return null;
  if (value.ok === false && value.state === null &&
      ["unavailable", "denied", "refresh_required", "provider_unavailable"].includes(value.error as string)) {
    return Object.freeze({ ok: false, state: null, error: value.error as ExplorerConversationError });
  }
  if (value.ok !== true || value.error !== null || !object(value.state)) return null;
  const state = value.state;
  const hasCompassMode = Object.hasOwn(state, "compassMode") || Object.hasOwn(state, "compassChanges");
  const compassMode = hasCompassMode ? state.compassMode : "legacy";
  if (compassMode !== "legacy" && compassMode !== "automatic") return null;
  const hasRoute = Object.hasOwn(state, "route");
  const hasLifecycle = Object.hasOwn(state, "sessionStatus") || Object.hasOwn(state, "ending");
  const hasSuggestionReplies = Object.hasOwn(state, "compassSuggestionReplies");
  const hasOffers = Object.hasOwn(state, "waypointOffer") || Object.hasOwn(state, "waypointOfferDrop") ||
    Object.hasOwn(state, "reachedOfferedWaypointIds");
  if (!keys(state, ["version", "conversationId", "revision", "pendingTurn", "turnedDownLimitReached", "providerState", "messages", "compassItems", "priorityId", "attentionId", "waypoints", "waypointDraft", "waypointCapacity", "waypointProjection", ...(hasRoute ? ["route"] : []), ...(hasLifecycle ? ["sessionStatus", "ending"] : []), ...(hasSuggestionReplies ? ["compassSuggestionReplies"] : []), ...(hasCompassMode ? ["compassMode", "compassChanges"] : []), ...(hasOffers ? ["waypointOffer", "waypointOfferDrop", "reachedOfferedWaypointIds"] : [])]) ||
      state.version !== EXPLORER_CONVERSATION_VERSION || !revision(state.revision) ||
      typeof state.pendingTurn !== "boolean" ||
      typeof state.turnedDownLimitReached !== "boolean" ||
      !(state.conversationId === null || id(state.conversationId)) ||
      !["available", "unavailable"].includes(state.providerState as string) ||
      (hasSuggestionReplies && !["available", "support", "adult_policy", "unavailable"].includes(state.compassSuggestionReplies as string)) ||
      !Array.isArray(state.messages) || state.messages.length > EXPLORER_CONVERSATION_LIMITS.messages ||
      !Array.isArray(state.compassItems) || state.compassItems.length > EXPLORER_CONVERSATION_LIMITS.compassItems ||
      !Array.isArray(state.waypoints) || state.waypoints.length > EXPLORER_CONVERSATION_LIMITS.waypointPage) return null;
  const capacityDescriptor = Object.getOwnPropertyDescriptor(state, "waypointCapacity");
  const projectionDescriptor = Object.getOwnPropertyDescriptor(state, "waypointProjection");
  if (!capacityDescriptor || !("value" in capacityDescriptor) ||
      !projectionDescriptor || !("value" in projectionDescriptor)) return null;
  const waypointCapacity = parseExplorerWaypointCapacity(capacityDescriptor.value);
  const projection = projectionDescriptor.value;
  if (waypointCapacity === null || !object(projection) ||
      !keys(projection, ["kind", "limit", "hasMore", "totalHeads"]) || Reflect.ownKeys(projection).length !== 4 ||
      Object.keys(projection).some(key => !("value" in (Object.getOwnPropertyDescriptor(projection, key) ?? {}))) ||
      projection.kind !== "current_heads" || projection.limit !== EXPLORER_CONVERSATION_LIMITS.waypointPage ||
      typeof projection.hasMore !== "boolean" || !revision(projection.totalHeads) ||
      state.waypoints.length !== Math.min(projection.totalHeads, projection.limit) ||
      projection.hasMore !== (projection.totalHeads > state.waypoints.length)) return null;
  const waypointProjection: ExplorerWaypointProjection = Object.freeze({ kind: "current_heads", limit: 20,
    hasMore: projection.hasMore, totalHeads: projection.totalHeads });
  const messages: ExplorerConversationMessage[] = [];
  const messageIds = new Set<string>();
  for (const message of state.messages) {
    if (!object(message)) return null;
    const hasChoices = Object.hasOwn(message, "choices");
    if (!keys(message, ["id", "role", "body", "createdAt", ...(hasChoices ? ["choices"] : [])]) || !id(message.id) || messageIds.has(message.id) ||
        !["explorer", "virtualGuide"].includes(message.role as string) || !text(message.body, EXPLORER_CONVERSATION_LIMITS.messageCharacters, true) ||
        !instant(message.createdAt)) return null;
    const choices: Readonly<{ label: string }>[] = [];
    if (hasChoices) {
      if (message.role !== "virtualGuide" || !Array.isArray(message.choices) ||
          message.choices.length < 1 || message.choices.length > 3) return null;
      for (const choice of message.choices) {
        if (!object(choice) || !keys(choice, ["label"]) || Reflect.ownKeys(choice).length !== 1 ||
            !text(choice.label, 80) || choice.label !== choice.label.trim() || [...choice.label].length > 40 ||
            /[\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/.test(choice.label)) return null;
        choices.push(Object.freeze({ label: choice.label }));
      }
    }
    messageIds.add(message.id);
    messages.push(Object.freeze({ id: message.id, role: message.role as ExplorerConversationMessage["role"], body: message.body,
      createdAt: message.createdAt, ...(hasChoices ? { choices: Object.freeze(choices) } : {}) }));
  }
  const compassItems: ExplorerConversationCompassItem[] = [];
  const compassIds = new Set<string>();
  const anchors = new Set<ExplorerCompassAnchor>();
  const topicIds = new Set<string>();
  for (const item of state.compassItems) {
    if (!object(item)) return null;
    const hasLayout = Object.hasOwn(item, "anchor") || Object.hasOwn(item, "emphasis");
    const hasMerge = Object.hasOwn(item, "mergedIntoItemId");
    const hasFormation = Object.hasOwn(item, "formation");
    const hasWordingMessage = Object.hasOwn(item, "wordingMessageId");
    const hasTopic = Object.hasOwn(item, "topicId");
    if (!keys(item, ["id", "sourceMessageId", "label", ...(hasLayout ? ["anchor", "emphasis"] : []), ...(hasMerge ? ["mergedIntoItemId"] : []), ...(hasFormation ? ["formation"] : []), ...(hasWordingMessage ? ["wordingMessageId"] : []), ...(hasTopic ? ["topicId"] : [])]) || !id(item.id) || compassIds.has(item.id) ||
        !id(item.sourceMessageId) || !messageIds.has(item.sourceMessageId) || !text(item.label, EXPLORER_CONVERSATION_LIMITS.labelCharacters)) return null;
    if (hasFormation && item.formation !== "saved" && item.formation !== "forming" && item.formation !== "automatic") return null;
    if (item.formation === "automatic") {
      if (compassMode !== "automatic" || !id(item.topicId) || topicIds.has(item.topicId) || item.topicId === item.id ||
          item.label !== item.label.trim() || /[\r\n\u2028\u2029]/u.test(item.label) ||
          item.anchor == null || !anchor(item.anchor) || item.emphasis !== 1 || item.mergedIntoItemId != null || hasWordingMessage ||
          !messages.some(message => message.id === item.sourceMessageId && message.role === "virtualGuide")) return null;
      topicIds.add(item.topicId);
    } else if (hasTopic || compassMode === "automatic") return null;
    if (hasWordingMessage && (item.formation !== "forming" || !isExplorerConversationId(item.wordingMessageId) ||
        !messages.some(message => message.id === item.wordingMessageId && message.role === "virtualGuide"))) return null;
    if (hasMerge && !(item.mergedIntoItemId === null || isExplorerConversationId(item.mergedIntoItemId))) return null;
    if (hasLayout && !(item.anchor === null && item.emphasis === null) &&
        (!anchor(item.anchor) || !emphasis(item.emphasis))) return null;
    if (hasLayout && item.anchor !== null && item.mergedIntoItemId == null) {
      if (anchors.has(item.anchor as ExplorerCompassAnchor)) return null;
      anchors.add(item.anchor as ExplorerCompassAnchor);
    }
    compassIds.add(item.id);
    compassItems.push(Object.freeze({ id: item.id, sourceMessageId: item.sourceMessageId, label: item.label,
      ...(hasLayout ? { anchor: item.anchor as ExplorerCompassAnchor | null, emphasis: item.emphasis as 1 | 2 | 3 | null } : {}),
      ...(hasMerge ? { mergedIntoItemId: item.mergedIntoItemId as string | null } : {}),
      ...(hasWordingMessage ? { wordingMessageId: item.wordingMessageId as string } : {}),
      ...(hasFormation ? { formation: item.formation as ExplorerConversationCompassItem["formation"] } : {}),
      ...(hasTopic ? { topicId: item.topicId as string } : {}) }));
  }
  if (!mergeGraphValid(compassItems) || [...topicIds].some(topic => compassIds.has(topic) || messageIds.has(topic)) ||
      (compassMode === "automatic" && (state.priorityId !== null || compassItems.length > 8))) return null;
  const compassChanges: ExplorerCompassChangeBundle[] = [];
  const bundleOperations = new Set<string>(), bundleReplies = new Set<string>(), addedPoints = new Set<string>();
  let previousBundleRevision = 0, previousReplyIndex = -1;
  if (hasCompassMode) {
    if (!Array.isArray(state.compassChanges) || state.compassChanges.length > 24 ||
        (compassMode === "legacy" && state.compassChanges.length !== 0)) return null;
    for (const bundle of state.compassChanges) {
      if (!object(bundle) || !keys(bundle, ["operationId", "replyMessageId", "revision", "changes"]) ||
          !id(bundle.operationId) || !id(bundle.replyMessageId) || bundleOperations.has(bundle.operationId) ||
          bundleReplies.has(bundle.replyMessageId) || !revision(bundle.revision) || bundle.revision < 2 ||
          bundle.revision <= previousBundleRevision || bundle.revision > state.revision ||
          !Array.isArray(bundle.changes) || bundle.changes.length < 1 || bundle.changes.length > 3) return null;
      const replyIndex = messages.findIndex(message => message.id === bundle.replyMessageId && message.role === "virtualGuide");
      if (replyIndex <= previousReplyIndex) return null;
      const changes: ExplorerCompassChangeBundle["changes"][number][] = [];
      const bundleAnchors = new Set<string>();
      for (const change of bundle.changes) {
        if (!object(change) || !keys(change, ["kind", "pointId", "label", "anchor", "noticeKind"]) ||
            change.kind !== "added" || !id(change.pointId) || addedPoints.has(change.pointId) || change.anchor == null || !anchor(change.anchor) ||
            bundleAnchors.has(change.anchor) || (change.noticeKind !== "early_topic" && change.noticeKind !== "not_yet_clear")) return null;
        const point = compassItems.find(item => item.id === change.pointId);
        if (point?.formation !== "automatic" || point.label !== change.label || point.anchor !== change.anchor ||
            point.sourceMessageId !== bundle.replyMessageId) return null;
        addedPoints.add(change.pointId); bundleAnchors.add(change.anchor);
        changes.push(Object.freeze({ kind: "added", pointId: change.pointId, label: point.label, anchor: change.anchor,
          noticeKind: change.noticeKind as "early_topic" | "not_yet_clear" }));
      }
      bundleOperations.add(bundle.operationId); bundleReplies.add(bundle.replyMessageId);
      previousBundleRevision = bundle.revision; previousReplyIndex = replyIndex;
      compassChanges.push(Object.freeze({ operationId: bundle.operationId, replyMessageId: bundle.replyMessageId,
        revision: bundle.revision, changes: Object.freeze(changes) }));
    }
  }
  if (compassItems.some(point => point.formation === "automatic" && !addedPoints.has(point.id))) return null;
  const currentCompass = compassItems.filter(item => item.mergedIntoItemId == null);
  const currentCompassIds = new Set(currentCompass.map(item => item.id));
  if (!(state.priorityId === null || (id(state.priorityId) && currentCompassIds.has(state.priorityId))) ||
      !(state.attentionId === null || (id(state.attentionId) && currentCompassIds.has(state.attentionId)))) return null;
  // Once a Compass is arranged the Priority sits at the apex. Current attention
  // may be on any current point, placed or not, since migration 20261103180000
  // (Paul's decision, decision queue 2026-11-03 18:05:33 CST): the server now
  // saves such a needle, so its state must still parse.
  if (currentCompass.some(item => item.emphasis != null) &&
      state.priorityId !== null && !currentCompass.some(item => item.id === state.priorityId && item.anchor === "apex")) return null;
  const waypoints: ExplorerConversationWaypoint[] = [];
  const waypointIds = new Set<string>();
  for (const item of state.waypoints) {
    const waypoint = parseExplorerConversationWaypoint(item);
    if (!waypoint || !waypoint.isCurrent || waypointIds.has(waypoint.id) || !messageIds.has(waypoint.sourceMessageId)) return null;
    waypointIds.add(waypoint.id);
    waypoints.push(waypoint);
  }
  if (!waypointLineageValid(waypoints)) return null;
  const waypointDraft = parseExplorerConversationWaypointDraft(state.waypointDraft);
  if ([...topicIds].some(topic => waypointIds.has(topic)) ||
      (waypointDraft != null && topicIds.has(waypointDraft.id))) return null;
  if (waypointDraft === undefined || (waypointDraft !== null &&
      (state.conversationId === null || waypointIds.has(waypointDraft.id) || compassIds.has(waypointDraft.id) ||
        !messages.some(message => message.id === waypointDraft.suggestionMessageId && message.role === "virtualGuide")))) return null;
  let waypointOffer: ExplorerConversationWaypointOffer | null = null;
  let waypointOfferDrop: ExplorerConversationWaypointOfferDrop | null = null;
  const reachedOfferedWaypointIds: string[] = [];
  if (hasOffers) {
    const offer = parseExplorerConversationWaypointOffer(state.waypointOffer);
    const drop = parseExplorerConversationWaypointOfferDrop(state.waypointOfferDrop);
    if (offer === undefined || drop === undefined || !Array.isArray(state.reachedOfferedWaypointIds) ||
        state.reachedOfferedWaypointIds.length > waypoints.length ||
        ((offer !== null || drop !== null) && state.conversationId === null)) return null;
    // An offer is its own record: never a point, topic, Waypoint, forming Waypoint or message, and always carried
    // by a saved Virtual Guide reply.
    if (offer !== null && (waypointIds.has(offer.id) || compassIds.has(offer.id) || topicIds.has(offer.id) ||
        messageIds.has(offer.id) || waypointDraft?.id === offer.id ||
        !messages.some(message => message.id === offer.suggestionMessageId && message.role === "virtualGuide"))) return null;
    for (const reached of state.reachedOfferedWaypointIds) {
      if (!isExplorerConversationId(reached) || !waypointIds.has(reached) || reachedOfferedWaypointIds.includes(reached)) return null;
      reachedOfferedWaypointIds.push(reached);
    }
    waypointOffer = offer; waypointOfferDrop = drop;
  }
  const route: ExplorerConversationRouteEvent[] = [];
  const routeIds = new Set<string>();
  if (hasRoute) {
    if (!Array.isArray(state.route)) return null;
    let previousRevision = 0;
    for (const event of state.route) {
      if (!object(event) || !id(event.operationId) || routeIds.has(event.operationId) || !revision(event.revision) ||
          event.revision <= previousRevision || event.revision > state.revision || !instant(event.recordedAt)) return null;
      if (event.kind === "category_confirmed") {
        if (!keys(event, ["operationId", "revision", "kind", "change", "recordedAt"])) return null;
        const change = parseCategoryChange(event.change, compassItems);
        if (!change) return null;
        route.push(Object.freeze({ operationId: event.operationId, revision: event.revision, kind: event.kind,
          change, recordedAt: event.recordedAt }));
      } else if (event.kind === "arrangement_confirmed") {
        if (!keys(event, ["operationId", "revision", "kind", "previousPriorityId", "priorityId", "items", "recordedAt"]) ||
            !(event.previousPriorityId === null || (id(event.previousPriorityId) && compassIds.has(event.previousPriorityId))) ||
            !(event.priorityId === null || (id(event.priorityId) && compassIds.has(event.priorityId))) ||
            (event.previousPriorityId !== null && event.priorityId === null) ||
            !Array.isArray(event.items) || event.items.length > EXPLORER_CONVERSATION_LIMITS.compassItems) return null;
        const items: (ExplorerCompassArrangementItem & Readonly<{ label: string }>)[] = [];
        for (const item of event.items) {
          if (!object(item) || !keys(item, ["compassItemId", "label", "anchor", "emphasis"]) ||
              !id(item.compassItemId) || !compassIds.has(item.compassItemId) ||
              !text(item.label, EXPLORER_CONVERSATION_LIMITS.labelCharacters) || !anchor(item.anchor) || !emphasis(item.emphasis)) return null;
          items.push(Object.freeze({ compassItemId: item.compassItemId, label: item.label, anchor: item.anchor, emphasis: item.emphasis }));
        }
        if (!arrangementValid(items, event.priorityId as string | null) ||
            (event.previousPriorityId !== null && !items.some(item => item.compassItemId === event.previousPriorityId))) return null;
        route.push(Object.freeze({ operationId: event.operationId, revision: event.revision, kind: event.kind,
          previousPriorityId: event.previousPriorityId as string | null, priorityId: event.priorityId as string | null,
          items: Object.freeze(items), recordedAt: event.recordedAt }));
      } else {
        const hasActor = Object.hasOwn(event, "actor");
        if (!keys(event, ["operationId", "revision", "kind", "compassItemId", "label", "recordedAt", ...(hasActor ? ["actor"] : [])]) ||
          !["priority_confirmed", "priority_reoriented", "attention_changed"].includes(event.kind as string) ||
          !id(event.compassItemId) || !compassIds.has(event.compassItemId) ||
          !text(event.label, EXPLORER_CONVERSATION_LIMITS.labelCharacters) ||
          (hasActor && (event.kind !== "attention_changed" || !["explorer", "virtual_guide"].includes(event.actor as string)))) return null;
      route.push(Object.freeze({ operationId: event.operationId, revision: event.revision,
        kind: event.kind as "priority_confirmed" | "priority_reoriented" | "attention_changed", compassItemId: event.compassItemId,
        label: event.label, recordedAt: event.recordedAt,
        ...(hasActor ? { actor: event.actor as "explorer" | "virtual_guide" } : {}) }));
      }
      routeIds.add(event.operationId);
      previousRevision = event.revision;
    }
  }
  if (state.conversationId === null && (state.revision !== 0 || state.pendingTurn || state.turnedDownLimitReached || messages.length || compassItems.length || waypoints.length || route.length)) return null;
  let ending: ExplorerConversationEnding | null = null;
  if (hasLifecycle) {
    if (state.conversationId === null) {
      if (state.sessionStatus !== null || state.ending !== null) return null;
    } else {
      if (!isExplorerConversationId(state.conversationId) ||
          !["active", "ended"].includes(state.sessionStatus as string)) return null;
      if (state.sessionStatus === "active") {
        if (state.ending !== null) return null;
      } else {
        if (state.providerState !== "unavailable" || state.pendingTurn) return null;
        if (state.ending !== null) {
          const saved = state.ending;
          if (!object(saved) || !keys(saved, ["operationId", "revision", "endedAt", "directionsTaken", "routeThroughRevision"]) ||
              !isExplorerConversationId(saved.operationId) || routeIds.has(saved.operationId) ||
              !revision(saved.revision) || saved.revision < 1 || saved.revision !== state.revision ||
              !revision(saved.routeThroughRevision) || saved.routeThroughRevision !== saved.revision - 1 ||
              route.some(event => event.revision > (saved.routeThroughRevision as number)) ||
              !isExplorerConversationInstant(saved.endedAt) ||
              !text(saved.directionsTaken, EXPLORER_CONVERSATION_LIMITS.endingCharacters, true)) return null;
          ending = Object.freeze({ operationId: saved.operationId, revision: saved.revision, endedAt: saved.endedAt,
            directionsTaken: saved.directionsTaken, routeThroughRevision: saved.routeThroughRevision });
        }
      }
    }
  }
  return Object.freeze({ ok: true, error: null, state: Object.freeze({ version: EXPLORER_CONVERSATION_VERSION,
    conversationId: state.conversationId as string | null, revision: state.revision,
    pendingTurn: state.pendingTurn,
    turnedDownLimitReached: state.turnedDownLimitReached,
    providerState: state.providerState as ExplorerConversationState["providerState"], messages: Object.freeze(messages),
    compassMode, compassChanges: Object.freeze(compassChanges),
    compassItems: Object.freeze(compassItems), priorityId: state.priorityId as string | null,
    attentionId: state.attentionId as string | null, waypoints: Object.freeze(waypoints), waypointDraft,
    waypointCapacity, waypointProjection,
    ...(hasOffers ? { waypointOffer, waypointOfferDrop,
      reachedOfferedWaypointIds: Object.freeze(reachedOfferedWaypointIds) } : {}),
    ...(hasRoute ? { route: Object.freeze(route) } : {}),
    ...(hasSuggestionReplies ? { compassSuggestionReplies: state.compassSuggestionReplies as ExplorerCompassSuggestionReplies } : {}),
    ...(hasLifecycle ? { sessionStatus: state.sessionStatus as "active" | "ended" | null, ending } : {}) }) });
}

export function parseExplorerConversationState(value: unknown): ExplorerConversationState | null {
  const parsed = parseExplorerConversationResult({ ok: true, state: value, error: null });
  return parsed?.ok ? parsed.state : null;
}
