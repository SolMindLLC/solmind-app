import "server-only";
import {
  AUTHORIZED_VIRTUAL_GUIDE_CONTEXT_CONTRACT_VERSION,
  composeAuthorizedVirtualGuideContext,
} from "./authorizedVirtualGuideContext";
import type {
  ExplorerConversationContextBuilder, ExplorerConversationDependencies,
  PrivateExplorerConversationContextBuilder,
} from "./explorerConversationComposition";
import {
  EXPLORER_COMPASS_CONTEXT_ROUTE_KINDS,
  EXPLORER_COMPASS_CONTEXT_VERSION,
  EXPLORER_COMPASS_TIME_CONTEXT_CONTRACT_VERSION,
  EXPLORER_MEMORY_CONTEXT_VERSION,
  EXPLORER_MEMORY_TIME_CONTEXT_CONTRACT_VERSION,
  EXPLORER_ONBOARDING_CONTINUITY_FIELDS,
  EXPLORER_SAFE_CONTEXT_LIMITS,
  EXPLORER_TIME_CONTEXT_VERSION,
  explorerBackAfterThirtyMinutes,
  parseExplorerMemoryEvidence,
  type ExplorerMemoryEvidence,
} from "../context/explorerSafeContext";
import { SOLMIND_EXPLORER_STRUCTURED_FORM_FIELDS } from "../onboarding";
import { types } from "node:util";
import {
  effectiveMethodologySignalAborted,
  parseEffectiveMethodologyReadInput,
  parseEffectiveMethodologyScope,
  parseEffectiveMethodologySelection,
  type EffectiveMethodologyScope,
  type EffectiveMethodologySource,
} from "./effectiveMethodologyContext";

// Selection revision is serialized into each new context and fingerprint.
// Historical supportNow-only snapshots keep their original version and bytes.
export const EXPLORER_CONVERSATION_CONTEXT_SELECTION_VERSION = "wi007-v0.1+onboarding-fields-v2";
// Chat step slice S3 (2026-11-03): the private (AV3) entries add the saved Compass and
// Waypoint section for ordinary replies; classification-only turns and AV2 use the base revision.
// Message times (item 2, 2026-12-14): every ordinary reply also carries the time section, so both revisions below
// now end in "+time-v1". Classification-only turns and AV2 are unchanged and carry no times.
export const EXPLORER_PRIVATE_CONVERSATION_CONTEXT_SELECTION_VERSION = EXPLORER_COMPASS_TIME_CONTEXT_CONTRACT_VERSION;
// Memory step 2 (2026-11-17): an ordinary reply in a conversation whose read supplies memory evidence also carries
// the memory section, under its own revision. Classification-only turns, AV2 and a null evidence are unchanged.
export const EXPLORER_PRIVATE_MEMORY_CONVERSATION_CONTEXT_SELECTION_VERSION = EXPLORER_MEMORY_TIME_CONTEXT_CONTRACT_VERSION;

type VersionedText = Readonly<{ version: string; text: string }>;
// Supplied only by a future explicitly approved server activation. This is not
// evidence that a configured pack exists in a methodology-management database.
export type ExplorerConversationContextConfiguration = Readonly<{
  methodologyContextPackVersionId: string;
  promptVersion: string;
  instructionVersion: string;
  roleVersion: string;
  globalPolicy: VersionedText;
  roleBehavior: VersionedText;
  crisisBehavior: VersionedText;
  methodologyContext: VersionedText;
}>;
export type GovernedExplorerConversationContextConfiguration = Omit<
  ExplorerConversationContextConfiguration,
  "methodologyContextPackVersionId" | "methodologyContext"
>;
type Authority = {
  accountId: string; explorerId: string; relationshipId: string; guideId: string;
  practiceId: string; organizationId: string; applicationSessionId: string;
  applicationSessionExpiresAt: string; relationshipStatus: "active" | "paused";
  onboardingStatus: "active"; adultAffirmation: true; authorizationVersion: string;
  onboarding: { responseId: string; answers: Record<string, string> };
  requiredConsentDocumentIds: string[];
  compassEvidence?: readonly { id: string; label: string; pointId: string | null; supportingMessageIds: readonly string[] }[];
  formingAttentionMove?: { pointId: string | null; revision: number; recordedAt: string };
  // Memory step 2: null or absent means no memory section (the read decides; see explorerMemoryEvidence.ts).
  memoryEvidence?: ExplorerMemoryEvidence | null;
};
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const FIELDS = EXPLORER_ONBOARDING_CONTINUITY_FIELDS;
const REQUIRED_FIELDS = new Set(SOLMIND_EXPLORER_STRUCTURED_FORM_FIELDS.filter(field => field.required).map(field => field.key));
function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !types.isProxy(value) && !Array.isArray(value) &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value)) &&
    Reflect.ownKeys(value).every(key => typeof key === "string" && Object.getOwnPropertyDescriptor(value, key)?.enumerable &&
      "value" in (Object.getOwnPropertyDescriptor(value, key) ?? {}));
}
function exact(value: Record<string, unknown>, names: readonly string[]): boolean {
  return Object.keys(value).length === names.length && names.every((name) => Object.hasOwn(value, name));
}
function invalid(): never { throw new Error("explorer_conversation_context_unavailable"); }
// The database's bound on listed sources: distinct, bounded, sorted. It was 169 (since a waiting offer became a
// source); memory step 2 raised it to 600 on both sides (migration 20261118000000_explorer_memory_saving.sql),
// because every listed note, every open stop and the asked question are sources too.
export const EXPLORER_CONTEXT_SOURCE_ID_LIMIT = 600;
export function explorerContextSourceIds(sources: readonly string[]): string[] {
  if (new Set(sources).size !== sources.length || sources.length > EXPLORER_CONTEXT_SOURCE_ID_LIMIT) invalid();
  return [...sources].sort();
}
// Failed-Send fix (migration 20261204000000_explorer_memory_refused_reason.sql): the two marks the read may add to
// the authority object about a Send closed with the reason memory_refused. latestSendMemoryRefused is on every read
// from that close until the next Send of the conversation is prepared, so the next Send's own reads carry it.
// replayMemoryRefused is on an exact Retry of that Send.
const MEMORY_REFUSED_MARKS: readonly string[] = ["latestSendMemoryRefused", "replayMemoryRefused"];
function authority(value: unknown, expectedContract: "AV2" | "AV3" = "AV2"): Authority {
  const ids = ["accountId", "explorerId", "relationshipId", "guideId", "practiceId", "organizationId", "applicationSessionId"];
  const hasFormingMove = record(value) && Object.hasOwn(value, "formingAttentionMove");
  // Memory step 2: the read adds memoryEvidence beside compassEvidence whenever a conversation exists. The key is
  // allowed only under AV3; when it is absent there is no memory section, exactly as for null.
  const hasMemoryEvidence = expectedContract === "AV3" && record(value) && Object.hasOwn(value, "memoryEvidence");
  // Failed-Send fix: the two marks are allowed only under AV3 and only as exactly true, because the database sends
  // each only when true. They are not authorization facts: both are left out of what is returned, so that the
  // comparison of the facts in the final read stays stable. Without this allowance the strict key list below
  // refused every Send that followed a Send closed as memory_refused.
  const refusedMarks = expectedContract === "AV3" && record(value)
    ? MEMORY_REFUSED_MARKS.filter(key => Object.hasOwn(value, key)) : [];
  if (!record(value) || !exact(value, [...ids, "applicationSessionExpiresAt", "relationshipStatus", "onboardingStatus",
    "adultAffirmation", "authorizationVersion", "onboarding", "requiredConsentDocumentIds",
    ...(hasFormingMove ? ["formingAttentionMove"] : []), ...(expectedContract === "AV3" ? ["compassEvidence"] : []),
    ...(hasMemoryEvidence ? ["memoryEvidence"] : []), ...refusedMarks]) ||
    !refusedMarks.every(key => value[key] === true) ||
    !ids.every((key) => typeof value[key] === "string" && UUID.test(value[key] as string)) ||
    !["active", "paused"].includes(value.relationshipStatus as string) || value.onboardingStatus !== "active" ||
    value.adultAffirmation !== true || typeof value.authorizationVersion !== "string" ||
    !(expectedContract === "AV2" ? /^AV2:[A-F0-9]{64}$/ : /^AV3:[A-F0-9]{64}$/).test(value.authorizationVersion) ||
    typeof value.applicationSessionExpiresAt !== "string" || !Number.isFinite(Date.parse(value.applicationSessionExpiresAt)) ||
    !record(value.onboarding) || !exact(value.onboarding, ["responseId", "answers"]) ||
    typeof value.onboarding.responseId !== "string" || !UUID.test(value.onboarding.responseId) ||
    !record(value.onboarding.answers) || !exact(value.onboarding.answers, FIELDS) ||
    !FIELDS.every((field) => typeof (value.onboarding as Record<string, unknown>).answers === "object" &&
      typeof ((value.onboarding as Record<string, unknown>).answers as Record<string, unknown>)[field] === "string") ||
    !Array.isArray(value.requiredConsentDocumentIds) || value.requiredConsentDocumentIds.length === 0 ||
    value.requiredConsentDocumentIds.length > 16 || !value.requiredConsentDocumentIds.every((id) => typeof id === "string" && UUID.test(id)) ||
    new Set(value.requiredConsentDocumentIds).size !== value.requiredConsentDocumentIds.length) invalid();
  if (hasFormingMove) {
    const move = value.formingAttentionMove;
    if (expectedContract !== "AV3" || !record(move) || !exact(move, ["pointId", "revision", "recordedAt"]) ||
        !(move.pointId === null || (typeof move.pointId === "string" && UUID.test(move.pointId))) ||
        typeof move.revision !== "number" || !Number.isSafeInteger(move.revision) || move.revision < 1 || move.revision > 2_147_483_647 ||
        typeof move.recordedAt !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|\+00:00)$/.test(move.recordedAt) ||
        !Number.isFinite(Date.parse(move.recordedAt)) || new Date(move.recordedAt).toISOString().slice(0, 19) !== move.recordedAt.slice(0, 19)) invalid();
  }
  if (expectedContract === "AV3") {
    if (!Array.isArray(value.compassEvidence) || types.isProxy(value.compassEvidence) || value.compassEvidence.length > 24) invalid();
    const topics = new Set<string>(), labels = new Set<string>(), points = new Set<string>();
    for (const entry of value.compassEvidence) {
      if (!record(entry) || !exact(entry, ["id", "label", "pointId", "supportingMessageIds"]) ||
          typeof entry.id !== "string" || !UUID.test(entry.id) || topics.has(entry.id) ||
          typeof entry.label !== "string" || !entry.label || entry.label !== entry.label.trim() || entry.label.length > 160 ||
          labels.has(entry.label) || !(entry.pointId === null || (typeof entry.pointId === "string" && UUID.test(entry.pointId))) ||
          (entry.pointId !== null && points.has(entry.pointId as string)) || !Array.isArray(entry.supportingMessageIds) ||
          types.isProxy(entry.supportingMessageIds) || entry.supportingMessageIds.length < 1 || entry.supportingMessageIds.length > 3 ||
          !entry.supportingMessageIds.every(id => typeof id === "string" && UUID.test(id)) ||
          new Set(entry.supportingMessageIds).size !== entry.supportingMessageIds.length ||
          (entry.pointId !== null && entry.supportingMessageIds.length !== 3)) invalid();
      topics.add(entry.id); labels.add(entry.label);
      if (entry.pointId !== null) points.add(entry.pointId as string);
    }
  }
  // Strict, like compassEvidence: null is accepted, a malformed value refuses the whole context.
  if (hasMemoryEvidence) {
    try { parseExplorerMemoryEvidence(value.memoryEvidence); } catch { invalid(); }
  }
  return Object.fromEntries(Object.entries(structuredClone(value))
    .filter(([key]) => !refusedMarks.includes(key))) as Authority;
}
function configuration(value: ExplorerConversationContextConfiguration): ExplorerConversationContextConfiguration {
  if (!record(value) || !exact(value, ["methodologyContextPackVersionId", "promptVersion", "instructionVersion", "roleVersion",
    "globalPolicy", "roleBehavior", "crisisBehavior", "methodologyContext"]) || !UUID.test(value.methodologyContextPackVersionId)) invalid();
  for (const label of [value.promptVersion, value.instructionVersion, value.roleVersion]) {
    if (typeof label !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(label)) invalid();
  }
  // The banked S03A assembler owns exact versioned-text limits and Unicode rules.
  for (const part of [value.globalPolicy, value.roleBehavior, value.crisisBehavior, value.methodologyContext]) {
    if (!record(part) || !exact(part, ["version", "text"]) || typeof part.version !== "string" ||
        !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(part.version) || typeof part.text !== "string") invalid();
  }
  return structuredClone(value);
}

type ConversationState = Parameters<NonNullable<ExplorerConversationDependencies["buildContext"]>>[0]["state"];
type RouteEvent = NonNullable<ConversationState["route"]>[number];
type PointRouteEvent = Extract<RouteEvent, { compassItemId: string }>;
const ROUTE_KINDS: readonly string[] = EXPLORER_COMPASS_CONTEXT_ROUTE_KINDS;
function pointRouteEvent(event: RouteEvent): event is PointRouteEvent {
  return ROUTE_KINDS.includes(event.kind) && Object.hasOwn(event, "compassItemId");
}
// State timestamps are validated UTC instants. Keep PostgreSQL's microseconds so
// a move and a reply in the same millisecond are ordered the same on both sides.
function comparableInstant(value: string): string {
  return value.slice(0, 19) + "." + (/\.(\d{1,6})/.exec(value)?.[1] ?? "").padEnd(6, "0");
}
// REV391 v8 is rebuilt independently by 20261111000000_explorer_automatic_compass_v1.sql.
// Only current non-forming points enter, in saved display order; Priority is null.
// Private topic evidence supplies counts and exact-window references without old bodies.
// The last five eligible needle moves use current labels, never historical snapshots.
// Waypoint selection, the forming Waypoint draft and choice verification stay unchanged.
function compassContext(state: ConversationState, formingMove: Authority["formingAttentionMove"], evidence: NonNullable<Authority["compassEvidence"]>,
  command: Parameters<ExplorerConversationContextBuilder>[0]["command"]) {
  const points = state.compassItems.filter((item) => item.mergedIntoItemId == null && item.formation !== "forming");
  const automatic = state.compassMode === "automatic";
  if (!automatic && evidence.length !== 0) invalid();
  const history = state.messages.slice(-24);
  const refs = history.flatMap((message, order) => message.role === "explorer" ? [{ ref: "h" + order, order }] : []);
  for (const topic of evidence) {
    if (topic.supportingMessageIds.some(id => !state.messages.some(message => message.id === id && message.role === "explorer")) ||
        (topic.pointId !== null && !points.some(point => point.id === topic.pointId && point.topicId === topic.id && point.label === topic.label))) invalid();
  }
  const currentLabels = new Map(points.filter((item) => item.formation !== "forming").map((item) => [item.id, item.label]));
  const moves = (state.route ?? []).filter(pointRouteEvent);
  const latestMove = moves.at(-1);
  // State messages retain saved sequence order; timestamps can tie or arrive out of order.
  const previousReplyId = state.messages.findLast(message => message.role === "virtualGuide")?.id;
  // A browser flag alone carries no meaning. Use saved sequence order and exact
  // label equality; an intervening Explorer message or duplicate match drops it.
  // Parity with SQL relies on prepare refusing context content that differs from the
  // raw body (supabase/migrations/20261106010000_explorer_reply_choice_voice.sql).
  const preceding = state.messages.at(-1);
  const immediateMessageIsReplyChoice = command.replyChoice === true && preceding?.role === "virtualGuide" &&
    preceding.choices?.filter(choice => choice.label === command.body).length === 1;
  const lastReplyAt = state.messages.filter((message) => message.role === "virtualGuide")
    .map((message) => comparableInstant(message.createdAt)).sort().at(-1);
  const formingPoint = formingMove === undefined ? undefined : state.compassItems.find(point => point.id === formingMove.pointId);
  if (formingMove !== undefined) {
    // A rejected latest move retains only its chronology, preventing an older
    // acknowledgment from resurfacing without exposing the rejected point id.
    if ((formingMove.pointId === null ? state.attentionId !== null || formingMove.revision >= state.revision
      : formingPoint?.formation !== "forming" || state.attentionId !== formingMove.pointId) ||
        formingMove.revision > state.revision || moves.some(event => event.revision >= formingMove.revision) ||
        (lastReplyAt !== undefined && comparableInstant(formingMove.recordedAt) <= lastReplyAt)) invalid();
  }
  // Filtered to current points before the cap, so a combined-away point's move leaves room for an older one.
  const recentRoute = moves.flatMap((event) => {
    const label = currentLabels.get(event.compassItemId);
    const actor = event.actor ?? "explorer";
    // Only the next saved reply may acknowledge the latest Explorer move. A tie
    // is deliberately ineligible, and a newer move on a retired point still wins.
    const awaitingReply = formingMove === undefined && actor === "explorer" && event === latestMove &&
      event.compassItemId === state.attentionId && currentLabels.has(event.compassItemId) &&
      (lastReplyAt === undefined || comparableInstant(event.recordedAt) > lastReplyAt);
    return label === undefined ? [] : [{ kind: event.kind, pointId: event.compassItemId, label, actor, awaitingReply }];
  });
  // The partial projection marks current heads authoritatively. Missing successors
  // never establish currentness. Match SQL: active first, newest creation instant
  // first within each group, then UUID ascending, including microsecond ties.
  const heads = state.waypoints.filter((waypoint) => waypoint.isCurrent)
    .sort((left, right) => {
      const leftClosed = left.status === "reached" || left.release !== undefined;
      const rightClosed = right.status === "reached" || right.release !== undefined;
      if (leftClosed !== rightClosed) return leftClosed ? 1 : -1;
      const leftAt = comparableInstant(left.createdAt);
      const rightAt = comparableInstant(right.createdAt);
      if (leftAt !== rightAt) return leftAt > rightAt ? -1 : 1;
      return left.id < right.id ? -1 : left.id > right.id ? 1 : 0;
    }).slice(0, EXPLORER_SAFE_CONTEXT_LIMITS.compassWaypointCount);
  // v9 (migration 20261116000000_explorer_waypoint_offers.sql rebuilds the same two entries): only an offer that is
  // still waiting is model context, and the current Waypoints for which Reached was already offered once.
  const offer = state.waypointOffer?.status === "proposed" ? state.waypointOffer : null;
  const reachedOffered = new Set(state.reachedOfferedWaypointIds ?? []);
  return {
    section: {
      version: EXPLORER_COMPASS_CONTEXT_VERSION,
      mode: automatic ? "automatic" : "legacy_read_only",
      topics: evidence.map(topic => ({ id: topic.id, label: topic.label, pointId: topic.pointId,
        supportCount: topic.supportingMessageIds.length, countedRefs: refs.filter(ref =>
          topic.supportingMessageIds.includes(history[ref.order].id)).map(ref => ref.ref) })),
      messageRefs: { history: refs, immediate: "now" },
      capacity: { originalsRemaining: automatic ? Math.max(0, 24 - state.compassItems.length) : 0,
        topicSlotsRemaining: automatic ? Math.max(0, 24 - evidence.length) : 0,
        visibleSlotsRemaining: automatic ? Math.max(0, 8 - points.length) : 0 },
      points: points.map((item, order) => ({ id: item.id, label: item.label, order, formation: item.formation ?? "saved",
        anchor: item.anchor ?? null, emphasis: item.emphasis ?? null })),
      priorityId: null, attentionId: points.some(point => point.id === state.attentionId) ? state.attentionId : null,
      recentRoute: recentRoute.slice(-EXPLORER_SAFE_CONTEXT_LIMITS.compassRouteEventCount),
      waypoints: heads.map((waypoint) => ({ id: waypoint.id, title: waypoint.title,
        destination: waypoint.destination, meaning: waypoint.meaning, arrivalSignal: waypoint.arrivalSignal,
        stage: waypoint.status === "reached" ? "reached" : waypoint.release === undefined ? "formed" : "released",
        reachedEvidence: waypoint.status === "reached" ? waypoint.reachedEvidence ?? null : null })),
      drafts: state.waypointDraft === null ? [] : [{ id: state.waypointDraft.id, title: state.waypointDraft.title,
        destination: state.waypointDraft.destination, whyItMatters: state.waypointDraft.whyItMatters,
        arrivalSignal: state.waypointDraft.arrivalSignal, suggestedInPreviousReply:
          previousReplyId !== undefined && state.waypointDraft.suggestionMessageId === previousReplyId }],
      offers: offer === null ? [] : [{ id: offer.id, kind: offer.kind, waypointId: offer.waypointId,
        stage: offer.targetBefore.stage,
        suggestedInPreviousReply: previousReplyId !== undefined && offer.suggestionMessageId === previousReplyId,
        ...(offer.kind === "reached" ? { evidence: offer.evidence } : { title: offer.title,
          destination: offer.destination, whyItMatters: offer.whyItMatters, arrivalSignal: offer.arrivalSignal }) }],
      reachedOfferedWaypointIds: heads.filter(waypoint => reachedOffered.has(waypoint.id)).map(waypoint => waypoint.id),
      immediateMessageIsReplyChoice,
    },
    messageSourceIds: [...new Set(evidence.flatMap(topic => topic.supportingMessageIds))],
    sourceIds: [...evidence.map(topic => topic.id), ...points.map((item) => item.id), ...heads.map((waypoint) => waypoint.id),
      ...(state.waypointDraft === null ? [] : [state.waypointDraft.id]), ...(offer === null ? [] : [offer.id])],
  };
}
// Memory step 2: this conversation's memory section (INTERFACE_SPEC section 4; the database rebuilds it and compares
// everything exactly except each label, which must be a non-empty beginning of the stored label). Notes carry no
// text. Every open stop is always listed, in order, none dropped: when the whole labels do not fit the 1,000-token
// allowance they are shortened to equal shares.
// Fix round (Paul's decision 4(2)): when the labels cannot fit even shortened, the section is still built, with every
// label cut to its first character, and marked overAllowance. That context exists only so that prepare can save the
// Explorer's message and count the Send; the composition makes no AI call for it and settles the Send as a failed
// reply. It is never sent.
//
// The counter is a capability supplied to the builder (explorerMemoryTokenCount.ts, the only module that imports the
// approved token-counting library; the server composition passes its fitExplorerMemoryLabels). This file keeps its
// closed list of imports. Without the counter no memory section can be built: a conversation with memory evidence
// then gets no context at all, never an uncounted one. What the counter returns is checked again here: one label
// per stop, each a non-empty beginning of the stored label, null exactly where the stored label is null.
export const EXPLORER_MEMORY_OUTSTANDING_COUNTING_REFERENCE = "s999";
export type ExplorerMemoryLabelFitter = (stops: readonly Readonly<{ ref: string; label: string | null }>[]) =>
  Readonly<{ labels: readonly (string | null)[]; overAllowance?: boolean }>;
function memoryContext(state: ConversationState, evidence: ExplorerMemoryEvidence, fitLabels: ExplorerMemoryLabelFitter | undefined) {
  const history = state.messages.slice(-24);
  const refs = history.flatMap((message, order) => message.role === "explorer" ? [{ ref: "h" + order, id: message.id }] : []);
  const sourceRefs = (messageIds: readonly string[]) => refs.filter(ref => messageIds.includes(ref.id)).map(ref => ref.ref);
  // A listed note, and a candidate of a pending clarification, rest only on messages of this conversation: the
  // evidence is one conversation's and nothing from another conversation is accepted here.
  const candidates = evidence.stops.flatMap(stop => stop.candidates ?? []);
  if ([...evidence.notes, ...candidates].some(item => item.sourceMessageIds.some(id => !state.messages.some(message => message.id === id)))) invalid();
  if (typeof fitLabels !== "function") invalid();
  let fit: ReturnType<ExplorerMemoryLabelFitter>;
  // The counter throws only for input it cannot count: then nothing is built.
  // Round 8 (Paul's case A): the labels of the outstanding requests share the same allowance. Each is counted as
  // one more line, after the stops, as if it had the reference s999 (the costliest reference a stop can have under
  // the ceiling of stop number 999): a stand-in for counting only, never sent. So 166 open stops, recorded and
  // outstanding together, always fit (166 lines of at most 6 tokens).
  const lines = [...evidence.stops.map(stop => ({ ref: stop.ref, label: stop.label })),
    ...evidence.outstanding.map(request => ({ ref: EXPLORER_MEMORY_OUTSTANDING_COUNTING_REFERENCE, label: request.label }))];
  try { fit = fitLabels(lines); } catch { return invalid(); }
  if (fit === null || typeof fit !== "object" || !Array.isArray(fit.labels) || fit.labels.length !== lines.length ||
      lines.some((line, index) => {
        const label: unknown = fit.labels[index];
        return line.label === null ? label !== null
          : typeof label !== "string" || label.length === 0 || label !== label.trim() || !line.label.startsWith(label);
      })) invalid();
  return {
    section: {
      version: EXPLORER_MEMORY_CONTEXT_VERSION,
      notes: evidence.notes.map(note => ({ id: note.id, version: note.version, whoseWords: note.whoseWords,
        highlight: note.highlight, state: note.state, notImportant: note.notImportant,
        sourceRefs: sourceRefs(note.sourceMessageIds) })),
      stops: evidence.stops.map((stop, index) => ({ ref: stop.ref, kind: stop.kind, scope: stop.scope,
        topicId: stop.topicId, label: fit.labels[index],
        candidates: stop.candidates === null ? null
          : stop.candidates.map(candidate => ({ id: candidate.id, sourceRefs: sourceRefs(candidate.sourceMessageIds) })) })),
      // Round 8: data only (no id, no reference); a label may be shortened like a stop's, an entry is never dropped.
      outstanding: evidence.outstanding.map((request, index) => ({ kind: request.kind, scope: request.scope,
        topicId: request.topicId, label: fit.labels[evidence.stops.length + index] })),
      question: evidence.question === null ? null : { id: evidence.question.id, kind: evidence.question.kind,
        stopRef: evidence.question.stopRef, noteId: evidence.question.noteId },
    },
    // Anything but an explicit false-or-absent from the counter keeps the context from being sent.
    overAllowance: fit.overAllowance !== undefined && fit.overAllowance !== false,
    messageSourceIds: [...new Set([...evidence.notes, ...candidates].flatMap(item => item.sourceMessageIds))],
    sourceIds: [...new Set([...evidence.notes.map(note => note.id), ...evidence.stops.map(stop => stop.id),
      ...candidates.map(candidate => candidate.id), ...(evidence.question === null ? [] : [evidence.question.id])])],
  };
}

// Message times (item 2, Paul's answers of 2026-12-14). The time section of an ordinary reply's context:
// - the time each supplied message was saved, in universal time, cut (not rounded) to the second;
// - the time of the immediate message: this server's clock now (the message is not saved yet; the database accepts
//   the value only inside a plausibility window around its own clock and saves its own time a moment later);
// - backAfterThirtyMinutes, worked out here: at least thirty minutes between the last supplied message and now;
// - for each open "not now" stop, earlierDay, worked out here from the set-down's local date in the server-only
//   memory evidence and today's date at the offset the browser reported with this Send. It is null (unknown) when
//   this Send has no offset or the evidence has no date; nothing is guessed from the server's clock or a zone name.
// The offset, the time zone name and every local date stay out of the section. The database rebuilds the same
// section (ai.solmind_time_context_v1) and refuses any difference.
function timeContext(state: ConversationState, evidence: ExplorerMemoryEvidence | undefined,
  command: Parameters<ExplorerConversationContextBuilder>[0]["command"], now: () => number) {
  if (typeof now !== "function") invalid();
  const clock: unknown = now();
  if (typeof clock !== "number" || !Number.isFinite(clock) || Math.abs(clock) > 8_640_000_000_000_000) invalid();
  const immediate = new Date(clock).toISOString().slice(0, 19) + "Z";
  // Each saved time is read as a time, whatever offset and precision the database wrote it with, and then cut
  // (not rounded) to the second in universal time.
  const messages = state.messages.slice(-24).map((message, order) => {
    const saved = typeof message.createdAt === "string" ? Date.parse(message.createdAt) : Number.NaN;
    if (!Number.isFinite(saved)) invalid();
    return { order, sentAt: new Date(saved).toISOString().slice(0, 19) + "Z" };
  });
  const offset = command.utcOffsetMinutes;
  const today = typeof offset === "number" && Number.isSafeInteger(offset) && offset >= -840 && offset <= 840
    ? new Date(Date.parse(immediate) + offset * 60_000).toISOString().slice(0, 10) : null;
  return {
    version: EXPLORER_TIME_CONTEXT_VERSION,
    messages,
    immediate: { sentAt: immediate },
    backAfterThirtyMinutes: explorerBackAfterThirtyMinutes(
      messages.length === 0 ? null : messages[messages.length - 1].sentAt, immediate),
    setDown: (evidence?.stops ?? []).filter(stop => stop.kind === "not_now").map(stop => ({ stopRef: stop.ref,
      earlierDay: today === null || stop.setDownLocalDate === null ? null : stop.setDownLocalDate < today })),
  };
}

type SharedContextBuilder = (turn: Parameters<ExplorerConversationContextBuilder>[0] &
  Partial<Pick<Parameters<PrivateExplorerConversationContextBuilder>[0], "mode">>) => ReturnType<ExplorerConversationContextBuilder>;
function validatePrivateMode(authorizationContract: "AV2" | "AV3", mode: unknown): void {
  if (authorizationContract === "AV3" && mode !== "classification_only" && mode !== "classification_and_reply") invalid();
}

type ConversationContextBuilderInput = {
  repository: Pick<ExplorerConversationDependencies["repository"], "read">;
  configuration: ExplorerConversationContextConfiguration;
  // Memory step 2: the token counter for the recognition labels (see memoryContext above). Optional only so that
  // builders for conversations without memory evidence are created as before.
  fitMemoryLabels?: ExplorerMemoryLabelFitter;
  // Message times (item 2): this server's clock in milliseconds, Date.now when absent. Supplied only by tests.
  now?: () => number;
};
function createConversationContextBuilder(input: ConversationContextBuilderInput,
  authorizationContract: "AV2" | "AV3",
): SharedContextBuilder {
  const config = configuration(input.configuration);
  return async ({ actor, row, state, command, ids, signal, mode }) => {
    validatePrivateMode(authorizationContract, mode);
    const facts = authority(row.authority_context, authorizationContract);
    if (signal?.aborted || facts.accountId !== actor.accountId || facts.applicationSessionId !== actor.applicationSessionId) invalid();
    const binding = { explorerId: facts.explorerId, sessionId: ids.conversationId, continuityBindingId: facts.relationshipId };
    // These are the existing submitted continuity fields, in banked form order.
    // Blank optional answers carry no context. Required blanks remain candidates
    // so the assembler rejects them; neither text nor per-answer IDs are invented.
    const selectedFields = FIELDS.filter(field => REQUIRED_FIELDS.has(field) || facts.onboarding.answers[field].trim().length > 0);
    const recent = state.messages.slice(-24);
    // Classification-only AV3 omits the section and its sources before assembly and hashing; AV2 is unchanged.
    const compass = authorizationContract === "AV3" && mode === "classification_and_reply"
      ? compassContext(state, facts.formingAttentionMove, facts.compassEvidence ?? [], command) : undefined;
    // Memory step 2: the memory section only beside the Compass section (so never in classification-only mode) and
    // only when the read supplied memory evidence; null or absent evidence leaves the context exactly as before.
    const memory = compass !== undefined && facts.memoryEvidence != null
      ? memoryContext(state, facts.memoryEvidence, input.fitMemoryLabels) : undefined;
    // Message times (item 2): the time section whenever the Compass section is built, so never in
    // classification-only mode and never under AV2.
    const time = compass === undefined ? undefined
      : timeContext(state, facts.memoryEvidence ?? undefined, command, input.now ?? Date.now);
    const contextInput = {
      contractVersion: compass === undefined ? EXPLORER_CONVERSATION_CONTEXT_SELECTION_VERSION
        : memory === undefined ? EXPLORER_PRIVATE_CONVERSATION_CONTEXT_SELECTION_VERSION
        : EXPLORER_PRIVATE_MEMORY_CONVERSATION_CONTEXT_SELECTION_VERSION,
      aiRole: "solmind_virtual_guide", actorRoleContext: "explorer",
      explorerBinding: binding,
      globalPolicy: config.globalPolicy, roleBehavior: config.roleBehavior,
      crisisBehavior: config.crisisBehavior, methodologyContext: config.methodologyContext,
      sessionContext: { sessionType: "explorer_virtual_guide", ...binding, explorerDisplayName: null,
        activeFocusItems: [], nextAppointment: null, explorerSafeGuardrail: null },
      continuityCandidates: selectedFields.map((field, order) => ({ kind: "onboarding_answer",
        sourceId: facts.onboarding.responseId, order, ...binding, field, content: facts.onboarding.answers[field] })),
      ...(compass === undefined ? {} : { compassContext: compass.section }),
      ...(memory === undefined ? {} : { memoryContext: memory.section }),
      ...(time === undefined ? {} : { timeContext: time }),
      currentSessionMessages: recent.map((message, order) => ({ messageId: message.id, order,
        explorerId: facts.explorerId, sessionId: ids.conversationId,
        role: message.role === "explorer" ? "explorer" : "solmind_virtual_guide", content: message.body })),
      immediateExplorerMessage: { messageId: ids.messageId, explorerId: facts.explorerId,
        sessionId: ids.conversationId, role: "explorer", content: command.body },
      outputRequirements: { format: "plain_text", includeCitations: false, allowMarkdown: false },
    };
    const composed = await composeAuthorizedVirtualGuideContext({
      request: { contractVersion: AUTHORIZED_VIRTUAL_GUIDE_CONTEXT_CONTRACT_VERSION, invocationId: ids.invocationId,
        requestedExplorerId: facts.explorerId, requestedSessionId: ids.conversationId, contextSnapshotId: ids.snapshotId },
      source: {
        loadAuthorizationSnapshot: async () => ({ authorizationVersion: facts.authorizationVersion,
          actor: { accountId: facts.accountId, roleContext: "explorer" },
          explorer: { explorerId: facts.explorerId, accountId: facts.accountId,
            onboardingStatus: facts.onboardingStatus, adultAffirmation: facts.adultAffirmation },
          relationship: { relationshipId: facts.relationshipId, explorerId: facts.explorerId, status: facts.relationshipStatus },
          activeRequiredConsentDocumentIds: facts.requiredConsentDocumentIds,
          acceptedRequiredConsentDocumentIds: facts.requiredConsentDocumentIds, contextInput }),
        revalidateAuthorization: async (proof) => {
          if (signal?.aborted) invalid();
          const current = await input.repository.read(actor);
          if (signal?.aborted || current.outcome !== "ok" ||
              JSON.stringify(authority(current.authority_context, authorizationContract)) !== JSON.stringify(facts) ||
              JSON.stringify(current.conversation_state) !== JSON.stringify(row.conversation_state) ||
              proof.actorAccountId !== facts.accountId || proof.relationshipId !== facts.relationshipId) invalid();
          return { authorizationVersion: facts.authorizationVersion, status: "current" };
        },
      }, signal,
    });
    // Every record the context includes is listed: the current points and Waypoint heads join
    // the private sources (the database rebuilds the same set and refuses cross-kind reuse).
    const messageSources = [...new Set([ids.messageId, ...recent.map(message => message.id),
      ...(compass?.messageSourceIds ?? []), ...(memory?.messageSourceIds ?? [])])];
    // Memory step 2: note ids, stop ids and the question id join the sources as the Compass ids do; the notes'
    // source messages joined the message sources above.
    const allSources = [facts.onboarding.responseId, config.methodologyContextPackVersionId,
      ...messageSources, ...(compass?.sourceIds ?? []), ...(memory?.sourceIds ?? [])];
    const sourceIds = explorerContextSourceIds(allSources);
    return Object.freeze({ request: composed.conversationRequest,
      // Fix round: set only when the memory labels cannot fit; such a context is recorded and never sent.
      ...(memory?.overAllowance === true ? { memoryLabelsOverAllowance: true as const } : {}), evidence: Object.freeze({
      p_context_source_ids: Object.freeze(sourceIds), p_authorization_version: facts.authorizationVersion,
      p_intake_response_set_id: facts.onboarding.responseId,
      p_methodology_context_pack_version_id: config.methodologyContextPackVersionId,
      p_prompt_version: config.promptVersion, p_policy_version: config.globalPolicy.version,
      p_behavior_version: config.roleBehavior.version, p_crisis_version: config.crisisBehavior.version,
      p_role_version: config.roleVersion, p_instruction_version: config.instructionVersion,
    }) });
  };
}

function governedConfiguration(input: GovernedExplorerConversationContextConfiguration): GovernedExplorerConversationContextConfiguration {
  function copy(value: unknown, keys: readonly string[]): Record<string, unknown> {
    if (value === null || typeof value !== "object" || Array.isArray(value) || types.isProxy(value)) invalid();
    if (![Object.prototype, null].includes(Object.getPrototypeOf(value))) invalid();
    const ownKeys = Reflect.ownKeys(value);
    if (ownKeys.length !== keys.length || ownKeys.some(key => typeof key !== "string" || !keys.includes(key))) invalid();
    const result: Record<string, unknown> = Object.create(null);
    for (const key of keys) {
      const descriptor = Object.getOwnPropertyDescriptor(value, key);
      if (!descriptor || !descriptor.enumerable || !("value" in descriptor)) invalid();
      result[key] = descriptor.value;
    }
    return result;
  }
  try {
    const raw = copy(input, ["promptVersion", "instructionVersion", "roleVersion", "globalPolicy", "roleBehavior", "crisisBehavior"]);
    const label = (value: unknown): string => {
      if (typeof value !== "string" || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,119}$/.test(value)) invalid();
      return value;
    };
    const text = (value: unknown): VersionedText => {
      const part = copy(value, ["version", "text"]);
      if (typeof part.text !== "string") invalid();
      return Object.freeze({ version: label(part.version), text: part.text });
    };
    return Object.freeze({
      promptVersion: label(raw.promptVersion), instructionVersion: label(raw.instructionVersion), roleVersion: label(raw.roleVersion),
      globalPolicy: text(raw.globalPolicy), roleBehavior: text(raw.roleBehavior), crisisBehavior: text(raw.crisisBehavior),
    });
  } catch { return invalid(); }
}

/**
 * Prospective governed builder only. The shipped request factory intentionally
 * supplies neither this builder nor a provider. A real closed SQL source and
 * governed prepare repository are required before separate activation.
 */
type GovernedConversationContextBuilderInput = {
  repository: Pick<ExplorerConversationDependencies["repository"], "read">;
  configuration: GovernedExplorerConversationContextConfiguration;
  packId: string;
  expectedScope: EffectiveMethodologyScope;
  methodologySource: EffectiveMethodologySource;
  // Memory step 2: the token counter for the recognition labels, passed on to the assembling builder.
  fitMemoryLabels?: ExplorerMemoryLabelFitter;
  // Message times (item 2): this server's clock, passed on to the assembling builder. Supplied only by tests.
  now?: () => number;
};
function createGovernedConversationContextBuilder(input: GovernedConversationContextBuilderInput,
  authorizationContract: "AV2" | "AV3",
): SharedContextBuilder {
  const config = governedConfiguration(input.configuration);
  const expectedScope = parseEffectiveMethodologyScope(input.expectedScope);
  const packId = input.packId;
  if (typeof packId !== "string" || !UUID.test(packId)) invalid();
  return async (turn) => {
    try {
      validatePrivateMode(authorizationContract, turn.mode);
      const facts = authority(turn.row.authority_context, authorizationContract);
      if (facts.accountId !== turn.actor.accountId || facts.applicationSessionId !== turn.actor.applicationSessionId ||
          expectedScope.id !== facts.guideId || effectiveMethodologySignalAborted(turn.signal)) invalid();
      const request = parseEffectiveMethodologyReadInput({
        actor: turn.actor, packId, expectedScope, ...(turn.signal === undefined ? {} : { signal: turn.signal }),
      });
      const load = async () => {
        if (effectiveMethodologySignalAborted(turn.signal)) invalid();
        const selection = parseEffectiveMethodologySelection(await input.methodologySource.read(request), { packId, expectedScope });
        if (effectiveMethodologySignalAborted(turn.signal)) invalid();
        return selection;
      };
      // Never pin methodology to a conversation or to builder construction.
      // The old synthetic builder still owns the exact S03A/S03C assembly.
      const selected = await load();
      const build = createConversationContextBuilder({
        repository: input.repository,
        configuration: {
          ...config, methodologyContextPackVersionId: selected.versionId,
          methodologyContext: { version: `methodology:${selected.versionId}`, text: selected.contentMarkdown },
        },
        ...(input.fitMemoryLabels === undefined ? {} : { fitMemoryLabels: input.fitMemoryLabels }),
        ...(input.now === undefined ? {} : { now: input.now }),
      }, authorizationContract);
      const context = await build(turn);
      // S03C has just reread authority/history. Re-resolve methodology before
      // releasing context; atomic governed SQL preparation closes the remaining
      // cross-transaction race, including a change after this final read.
      const current = await load();
      if (JSON.stringify(current) !== JSON.stringify(selected)) invalid();
      return Object.freeze({ request: context.request,
        ...(context.memoryLabelsOverAllowance === true ? { memoryLabelsOverAllowance: true as const } : {}), evidence: Object.freeze({
        ...context.evidence,
        p_methodology_context_pack_id: selected.packId,
        p_methodology_content_sha256: selected.contentSha256,
        p_methodology_authorization_version: selected.methodologyAuthorizationVersion,
      }) });
    } catch { return invalid(); }
  };
}

// Explicit entry points keep legacy AV2 meaning unchanged. AV3 means the
// successor owned/support authority plus separately bound current policy;
// accepting it here grants neither readiness nor a provider capability.
export function createExplorerConversationContextBuilder(
  input: ConversationContextBuilderInput,
): ExplorerConversationContextBuilder {
  return createConversationContextBuilder(input, "AV2");
}
export function createGovernedExplorerConversationContextBuilder(
  input: GovernedConversationContextBuilderInput,
): ExplorerConversationContextBuilder {
  return createGovernedConversationContextBuilder(input, "AV2");
}
export function createPrivateExplorerConversationContextBuilder(
  input: ConversationContextBuilderInput,
): PrivateExplorerConversationContextBuilder {
  return createConversationContextBuilder(input, "AV3");
}
export function createPrivateGovernedExplorerConversationContextBuilder(
  input: GovernedConversationContextBuilderInput,
): PrivateExplorerConversationContextBuilder {
  return createGovernedConversationContextBuilder(input, "AV3");
}
