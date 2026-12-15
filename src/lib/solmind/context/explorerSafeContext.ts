import "server-only";

import {
  SOLMIND_AI_ROLES,
  isAiRoleAllowedInContext,
} from "./aiRoleContext";
import {
  SOLMIND_GUIDE_EXPLORER_RELATIONSHIP_STATUSES,
  SOLMIND_SUMMARY_PUBLICATION_STATUSES,
  SOLMIND_SUMMARY_REVISION_STATUSES,
  SOLMIND_SUMMARY_SECTION_TYPES,
  SOLMIND_SUMMARY_SECTION_VISIBILITIES,
  SOLMIND_SUMMARY_STATUSES,
  SOLMIND_SUMMARY_TYPES,
  isExplorerFacingContextItemAllowed,
  type SolMindGuideExplorerRelationshipStatus,
  type SolMindReflectionConfirmationStatus,
  type SolMindReflectionVisibility,
  type SolMindSummaryPublicationStatus,
  type SolMindSummaryRevisionStatus,
  type SolMindSummarySectionType,
  type SolMindSummarySectionVisibility,
  type SolMindSummaryStatus,
  type SolMindSummaryType,
} from "./explorerContext";

export const EXPLORER_SAFE_CONTEXT_LIMITS = Object.freeze({
  versionLabelCharacters: 64,
  explorerDisplayNameCharacters: 120,
  explorerSafeGuardrailCharacters: 2_000,
  policyTextCharacters: 20_000,
  // Paul's approved figure (25,000 on 2026-11-16; 27,000 on 2026-12-14 at 23:13:09 CST): the Virtual Guide's own
  // role rules only. The policy and crisis texts keep policyTextCharacters. The database holds the same figure
  // (ai.solmind_inspect_explorer_context_v3).
  roleBehaviorTextCharacters: 27_000,
  methodologyTextCharacters: 24_000,
  onboardingAnswerCharacters: 2_000,
  focusItemCount: 8,
  focusItemCharacters: 512,
  continuityItemCount: 32,
  continuityItemCharacters: 4_096,
  currentSessionMessageCount: 24,
  messageCharacters: 8_192,
  appointmentTimezoneCharacters: 64,
  appointmentLocationCharacters: 256,
  appointmentChannelCharacters: 64,
  serializedUtf8Bytes: 524_288,
  compassPointCount: 24,
  compassLabelCharacters: 160,
  compassRouteEventCount: 5,
  compassWaypointCount: 20,
  compassWaypointCharacters: 1_000,
} as const);

// Chat step slice S3 (Paul's decision 4, decision queue 2026-11-03 12:38:07 CST, and
// his go-ahead at 20:50:45 CST): the saved Compass and Waypoint section. It is tied to
// its own contract version both ways: that version requires the section and every
// other version forbids it, so the older twelve-layer envelope keeps its exact bytes.
// Migration 20261106010000_explorer_reply_choice_voice.sql rebuilds the same
// section from the saved rows and compares it exactly before a Send is prepared.
export const EXPLORER_COMPASS_CONTEXT_VERSION = "explorer-compass-context.v9" as const;
export const EXPLORER_COMPASS_CONTEXT_CONTRACT_VERSION =
  "wi007-v0.1+onboarding-fields-v2+compass-v9" as const;
// Memory step 2 (2026-11-17): this conversation's memory section. Like the Compass section it is tied to its own
// contract version both ways: that version requires both sections and no other version allows the memory section,
// so a context without it keeps its exact bytes. Migration 20261118000000_explorer_memory_saving.sql rebuilds the
// section from the saved rows; it accepts each label as a non-empty beginning of the stored label.
export const EXPLORER_MEMORY_CONTEXT_VERSION = "explorer-memory-context.v1" as const;
export const EXPLORER_MEMORY_CONTEXT_CONTRACT_VERSION =
  "wi007-v0.1+onboarding-fields-v2+compass-v9+memory-v1" as const;
// Message times (item 2, Paul's answers of 2026-12-14 to his test of 2026-12-02): one more section, timeContext,
// in every ordinary reply's context. It carries the time each supplied message was sent, the time of the immediate
// message, a yes or no worked out by SolMind for "back after at least thirty minutes", and for each open "not now"
// stop whether its latest set-down was on an earlier day for the Explorer (true, false, or null for unknown). No time
// zone, offset or local time is in it. The Compass section (version 9) and the memory section (version 1) keep
// their exact bytes. The section is tied to two contract versions both ways: they require it and no other version
// allows it. The two versions above without "+time-v1" are no longer built and the assembler refuses them; their
// constants stay as the names of the section revisions the new versions extend. Migration
// 20261215000000_explorer_message_times.sql rebuilds the section and compares it exactly before a Send is prepared.
export const EXPLORER_TIME_CONTEXT_VERSION = "explorer-time-context.v1" as const;
export const EXPLORER_COMPASS_TIME_CONTEXT_CONTRACT_VERSION =
  "wi007-v0.1+onboarding-fields-v2+compass-v9+time-v1" as const;
export const EXPLORER_MEMORY_TIME_CONTEXT_CONTRACT_VERSION =
  "wi007-v0.1+onboarding-fields-v2+compass-v9+memory-v1+time-v1" as const;
// "Back after at least thirty minutes": the immediate message's time is at least this many seconds after the time
// of the last supplied message. The database holds the same figure (ai.solmind_time_context_v1).
export const EXPLORER_TIME_CONTEXT_RETURN_SECONDS = 1_800;
export const EXPLORER_MEMORY_CONTEXT_LIMITS = Object.freeze({
  // Bounds of the lists as read; the sources bound of a Send is the tighter limit in practice.
  notes: 256, stops: 256, noteSourceMessages: 16, labelCharacters: 80,
  // Round 8 (Paul's cases A and E): outstanding requests. The database's ceiling is 166 open stops, recorded stops
  // and outstanding requests together, so this list alone can never be longer.
  outstanding: 166,
} as const);
// The eight saved anchors (kept here so this module adds no import edge).
const COMPASS_ANCHORS = Object.freeze([
  "apex", "upper_left", "upper_right", "side_left", "side_right",
  "lower_left", "lower_center", "lower_right",
] as const);
// Only needle moves: Paul's go-ahead names "recent needle moves" (decision queue 2026-11-03
// 20:50:45 CST), so Priority changes, arrangement and category snapshots (and their
// before-labels) are never model context. Each event carries its point's current label.
export const EXPLORER_COMPASS_CONTEXT_ROUTE_KINDS = Object.freeze([
  "attention_changed",
] as const);

export const EXPLORER_SAFE_CONTEXT_ERROR_CODES = Object.freeze([
  "explorer_context_invalid_envelope",
  "explorer_context_unknown_key",
  "explorer_context_invalid_role_alignment",
  "explorer_context_missing_required_layer",
  "explorer_context_invalid_text",
  "explorer_context_text_limit_exceeded",
  "explorer_context_collection_limit_exceeded",
  "explorer_context_invalid_candidate_kind",
  "explorer_context_candidate_not_eligible",
  "explorer_context_invalid_order",
  "explorer_context_duplicate_source",
] as const);

export type ExplorerSafeContextErrorCode =
  (typeof EXPLORER_SAFE_CONTEXT_ERROR_CODES)[number];

export class ExplorerSafeContextValidationError extends Error {
  readonly code: ExplorerSafeContextErrorCode;

  constructor(code: ExplorerSafeContextErrorCode) {
    super(code);
    this.name = "ExplorerSafeContextValidationError";
    this.code = code;
  }
}

type DeepReadonly<T> = T extends (...args: never[]) => unknown
  ? T
  : T extends ReadonlyArray<infer U>
    ? ReadonlyArray<DeepReadonly<U>>
    : T extends object
      ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
      : T;

type VersionedText = {
  version: string;
  text: string;
};

type ExplorerBinding = {
  explorerId: string;
  sessionId: string;
  continuityBindingId: string;
};

type FocusItem = {
  id: string;
  order: number;
  text: string;
};

type NextAppointment = {
  startsAt: string;
  timezone: string;
  mode: "video" | "phone" | "in_person";
  status: "scheduled" | "confirmed";
  location: string | null;
  channel: string | null;
};

type SessionContext = {
  sessionType: "explorer_virtual_guide";
  explorerId: string;
  sessionId: string;
  continuityBindingId: string;
  explorerDisplayName: string | null;
  activeFocusItems: ReadonlyArray<FocusItem>;
  nextAppointment: NextAppointment | null;
  explorerSafeGuardrail: string | null;
};

export const EXPLORER_ONBOARDING_CONTINUITY_FIELDS = Object.freeze([
  "supportNow",
  "usefulOutcome",
  "supportStyle",
  "guideContext",
  "communicationPreference",
  "doNotEmphasize",
] as const);

type ExplorerOnboardingContinuityField =
  (typeof EXPLORER_ONBOARDING_CONTINUITY_FIELDS)[number];

type ReflectionCandidate = {
  kind: "reflection";
  sourceId: string;
  order: number;
  explorerId: string;
  sessionId: string;
  continuityBindingId: string;
  confirmationStatus: SolMindReflectionConfirmationStatus;
  visibility: SolMindReflectionVisibility;
  content: string;
};

type SummaryCandidate = {
  kind: "summary";
  sourceId: string;
  order: number;
  explorerId: string;
  sessionId: string;
  continuityBindingId: string;
  summaryType: SolMindSummaryType;
  summaryStatus: SolMindSummaryStatus;
  publicationStatus: SolMindSummaryPublicationStatus;
  relationshipStatus: SolMindGuideExplorerRelationshipStatus;
  revisionStatus: SolMindSummaryRevisionStatus;
  sectionType: SolMindSummarySectionType;
  sectionVisibility: SolMindSummarySectionVisibility;
  content: string;
};

type SharedSnapshotCandidate = {
  kind: "shared_snapshot";
  sourceId: string;
  order: number;
  explorerId: string;
  sessionId: string;
  continuityBindingId: string;
  confirmationStatus: "confirmed";
  content: string;
};

type OnboardingAnswerCandidate = {
  kind: "onboarding_answer";
  sourceId: string;
  order: number;
  explorerId: string;
  sessionId: string;
  continuityBindingId: string;
  field: ExplorerOnboardingContinuityField;
  content: string;
};

type ContinuityCandidate =
  | ReflectionCandidate
  | SummaryCandidate
  | SharedSnapshotCandidate
  | OnboardingAnswerCandidate;

type ApprovedContinuityItem = {
  sourceId: string;
  order: number;
  kind: ContinuityCandidate["kind"];
  field: ExplorerOnboardingContinuityField | null;
  content: string;
};

type CurrentSessionMessage = {
  messageId: string;
  order: number;
  explorerId: string;
  sessionId: string;
  role: "explorer" | "solmind_virtual_guide";
  content: string;
};

type ImmediateExplorerMessage = {
  messageId: string;
  explorerId: string;
  sessionId: string;
  role: "explorer";
  content: string;
};

type OutputRequirements = {
  format: "plain_text";
  includeCitations: boolean;
  allowMarkdown: boolean;
};

type CompassPoint = {
  id: string;
  label: string;
  order: number;
  formation: "saved" | "automatic";
  anchor: (typeof COMPASS_ANCHORS)[number] | null;
  emphasis: 1 | 2 | 3 | null;
};

type CompassRouteEvent = {
  kind: (typeof EXPLORER_COMPASS_CONTEXT_ROUTE_KINDS)[number];
  pointId: string;
  label: string;
  actor: "explorer" | "virtual_guide";
  awaitingReply: boolean;
};

type CompassWaypoint = {
  id: string;
  title: string;
  destination: string;
  meaning: string;
  arrivalSignal: string;
  stage: "formed" | "reached" | "released";
  reachedEvidence: string | null;
};
type CompassWaypointDraft = {
  id: string;
  title: string | null;
  destination: string | null;
  whyItMatters: string | null;
  arrivalSignal: string | null;
  suggestedInPreviousReply: boolean;
};

// A saved offer that is still waiting (migration 20261116000000_explorer_waypoint_offers.sql): the stage is the
// target's stage when the offer was saved.
type CompassWaypointOffer = {
  id: string;
  kind: "reached" | "change" | "revisit";
  waypointId: string;
  stage: "formed" | "reached" | "released";
  suggestedInPreviousReply: boolean;
} & ({ evidence: string } | { title: string; destination: string; whyItMatters: string; arrivalSignal: string });

export type ExplorerCompassContext = {
  version: typeof EXPLORER_COMPASS_CONTEXT_VERSION;
  mode: "automatic" | "legacy_read_only";
  points: ReadonlyArray<CompassPoint>;
  priorityId: null;
  topics: ReadonlyArray<{
    id: string; label: string; pointId: string | null; supportCount: 1 | 2 | 3; countedRefs: readonly string[];
  }>;
  messageRefs: { history: ReadonlyArray<{ ref: string; order: number }>; immediate: "now" };
  capacity: { originalsRemaining: number; topicSlotsRemaining: number; visibleSlotsRemaining: number };
  attentionId: string | null;
  recentRoute: ReadonlyArray<CompassRouteEvent>;
  waypoints: ReadonlyArray<CompassWaypoint>;
  drafts: ReadonlyArray<CompassWaypointDraft>;
  offers: ReadonlyArray<CompassWaypointOffer>;
  reachedOfferedWaypointIds: ReadonlyArray<string>;
  immediateMessageIsReplyChoice: boolean;
};

// Memory step 2. Notes carry no text: the model needs their ids and versions to correct, retire or mark them. A stop
// is a "not now", a "don't use that" or a pending clarification, named by a fixed short reference; its label is the
// stored recognition label or a beginning of it (null only for a "not now" on a supplied Compass topic).
export type ExplorerMemoryContextNote = {
  id: string; version: number; whoseWords: "explorer_words" | "virtual_guide_reading"; highlight: boolean;
  state: "current" | "retired" | "out_of_date"; notImportant: boolean; sourceRefs: readonly string[];
};
// Fix round (2026-11-18): a fourth kind, stop_questions ("stop asking me things like that", for the rest of the
// conversation; no scope, topic, label or candidates), and `candidates` on every stop: null except for a pending
// clarification, where it lists the likeliest notes (ids and the references of their sources, never their text) so a
// confirming answer can say which of them it means.
export type ExplorerMemoryContextStop = {
  ref: string; kind: "not_now" | "non_use" | "non_use_pending" | "stop_questions"; scope: "material" | "topic" | null;
  topicId: string | null; label: string | null;
  candidates: ReadonlyArray<{ id: string; sourceRefs: readonly string[] }> | null;
};
export type ExplorerMemoryContextQuestion = {
  id: string; kind: "clarify_non_use" | "remember_again" | "importance" | "reading";
  stopRef: string | null; noteId: string | null;
};
// Round 8 (Paul's case A): an outstanding request is a stop that names no note and could not be recorded yet. The
// database keeps it with the reply, supplies it here until it is recorded, and tries it again when a later Send is
// prepared. It has no id, no reference (no stop number yet) and no candidates.
export type ExplorerMemoryOutstandingRequest = {
  kind: "not_now" | "non_use" | "non_use_pending" | "stop_questions"; scope: "material" | "topic" | null;
  topicId: string | null; label: string | null;
};
export type ExplorerMemoryContext = {
  version: typeof EXPLORER_MEMORY_CONTEXT_VERSION;
  notes: ReadonlyArray<ExplorerMemoryContextNote>;
  stops: ReadonlyArray<ExplorerMemoryContextStop>;
  outstanding: ReadonlyArray<ExplorerMemoryOutstandingRequest>;
  question: ExplorerMemoryContextQuestion | null;
};
// The one closed rule for an outstanding request, used for the evidence and for the section: "stop asking" has
// nothing but its kind; a "not now" has no scope and exactly one of a Compass topic and a label; a "don't use that"
// has a scope and a label, and a Compass topic only with the topic scope; an unclear one has a label only.
function memoryOutstandingShape(kind: unknown, scope: unknown, topicId: unknown, label: unknown): boolean {
  if (kind === "stop_questions") return scope === null && topicId === null && label === null;
  if (kind === "not_now") return scope === null && (topicId === null) !== (label === null);
  if (kind === "non_use") return (scope === "material" || scope === "topic") && label !== null && (topicId === null || scope === "topic");
  if (kind === "non_use_pending") return scope === null && topicId === null && label !== null;
  return false;
}

// Message times (item 2). `messages` has one entry for each entry of currentSessionMessages, in the same order and
// with the same order number; every time is universal time cut to the second, in the form YYYY-MM-DDTHH:MM:SSZ.
// `setDown` has one entry for each "not now" stop of the memory section, in the same order, named by its reference
// (an empty list when there is no memory section).
export type ExplorerTimeContext = {
  version: typeof EXPLORER_TIME_CONTEXT_VERSION;
  messages: ReadonlyArray<{ order: number; sentAt: string }>;
  immediate: { sentAt: string };
  backAfterThirtyMinutes: boolean;
  setDown: ReadonlyArray<{ stopRef: string; earlierDay: boolean | null }>;
};

export type ExplorerSafeContext = {
  contractVersion: string;
  aiRole: "solmind_virtual_guide";
  actorRoleContext: "explorer";
  globalPolicy: VersionedText;
  roleBehavior: VersionedText;
  crisisBehavior: VersionedText;
  methodologyContext: VersionedText;
  sessionContext: SessionContext;
  approvedContinuity: ReadonlyArray<ApprovedContinuityItem>;
  // Present exactly when contractVersion is one of the two versions that end in "+time-v1".
  compassContext?: ExplorerCompassContext;
  // Present exactly when contractVersion is EXPLORER_MEMORY_TIME_CONTEXT_CONTRACT_VERSION.
  memoryContext?: ExplorerMemoryContext;
  // Present exactly when the Compass section is (item 2).
  timeContext?: ExplorerTimeContext;
  currentSessionMessages: ReadonlyArray<CurrentSessionMessage>;
  immediateExplorerMessage: ImmediateExplorerMessage;
  outputRequirements: OutputRequirements;
};

export type ExplorerSafeContextAssembly = DeepReadonly<{
  context: ExplorerSafeContext;
  serialized: string;
}>;

const TOP_LEVEL_KEYS = [
  "contractVersion",
  "aiRole",
  "actorRoleContext",
  "explorerBinding",
  "globalPolicy",
  "roleBehavior",
  "crisisBehavior",
  "methodologyContext",
  "sessionContext",
  "continuityCandidates",
  "currentSessionMessages",
  "immediateExplorerMessage",
  "outputRequirements",
] as const;

const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const PROHIBITED_TEXT_PATTERN =
  /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200d\u202a-\u202e\u2060\u2066-\u2069\ufeff]/u;
const ISO_TIMESTAMP_PATTERN =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z$/;

function fail(code: ExplorerSafeContextErrorCode): never {
  throw new ExplorerSafeContextValidationError(code);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) {
    return false;
  }
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function parsePlainObject(value: unknown): Record<string, unknown> {
  if (!isPlainObject(value)) {
    fail("explorer_context_invalid_envelope");
  }
  return value;
}

function assertExactKeys(
  value: Record<string, unknown>,
  required: ReadonlyArray<string>,
  optional: ReadonlyArray<string> = [],
): void {
  const allowed = new Set([...required, ...optional]);
  for (const key of Reflect.ownKeys(value)) {
    if (
      typeof key !== "string" ||
      !Object.prototype.propertyIsEnumerable.call(value, key) ||
      !allowed.has(key)
    ) {
      fail("explorer_context_unknown_key");
    }
  }
  for (const key of required) {
    if (!Object.prototype.hasOwnProperty.call(value, key)) {
      fail("explorer_context_missing_required_layer");
    }
  }
}

function parseText(value: unknown, maximum: number): string {
  if (typeof value !== "string") {
    fail("explorer_context_invalid_text");
  }
  const normalized = value.replace(/\r\n?/g, "\n").trim();
  if (normalized.length === 0 || PROHIBITED_TEXT_PATTERN.test(normalized)) {
    fail("explorer_context_invalid_text");
  }
  if (normalized.length > maximum) {
    fail("explorer_context_text_limit_exceeded");
  }
  return normalized;
}

function parseNullableText(value: unknown, maximum: number): string | null {
  return value === null ? null : parseText(value, maximum);
}

function parseUuid(value: unknown): string {
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    fail("explorer_context_invalid_envelope");
  }
  return value;
}

function parseOrder(value: unknown): number {
  if (!Number.isSafeInteger(value) || (value as number) < 0) {
    fail("explorer_context_invalid_order");
  }
  return value as number;
}

function parseBoolean(value: unknown): boolean {
  if (typeof value !== "boolean") {
    fail("explorer_context_invalid_envelope");
  }
  return value;
}

function parseVersionedText(
  value: unknown,
  textMaximum: number,
): VersionedText {
  const object = parsePlainObject(value);
  assertExactKeys(object, ["version", "text"]);
  return {
    version: parseText(
      object.version,
      EXPLORER_SAFE_CONTEXT_LIMITS.versionLabelCharacters,
    ),
    text: parseText(object.text, textMaximum),
  };
}

function parseBinding(value: unknown): ExplorerBinding {
  const object = parsePlainObject(value);
  assertExactKeys(object, ["explorerId", "sessionId", "continuityBindingId"]);
  return {
    explorerId: parseUuid(object.explorerId),
    sessionId: parseUuid(object.sessionId),
    continuityBindingId: parseUuid(object.continuityBindingId),
  };
}

function assertBinding(
  explorerId: string,
  sessionId: string,
  binding: ExplorerBinding,
): void {
  if (
    explorerId !== binding.explorerId ||
    sessionId !== binding.sessionId
  ) {
    fail("explorer_context_invalid_role_alignment");
  }
}

function parseFocusItems(value: unknown): ReadonlyArray<FocusItem> {
  if (!Array.isArray(value)) {
    fail("explorer_context_invalid_envelope");
  }
  if (value.length > EXPLORER_SAFE_CONTEXT_LIMITS.focusItemCount) {
    fail("explorer_context_collection_limit_exceeded");
  }
  const parsed = value.map((candidate) => {
    const object = parsePlainObject(candidate);
    assertExactKeys(object, ["id", "order", "text"]);
    return {
      id: parseUuid(object.id),
      order: parseOrder(object.order),
      text: parseText(
        object.text,
        EXPLORER_SAFE_CONTEXT_LIMITS.focusItemCharacters,
      ),
    };
  });
  return orderUnique(parsed, "id");
}

function parseAppointment(value: unknown): NextAppointment | null {
  if (value === null) {
    return null;
  }
  const object = parsePlainObject(value);
  assertExactKeys(object, [
    "startsAt",
    "timezone",
    "mode",
    "status",
    "location",
    "channel",
  ]);
  const startsAt = parseText(
    object.startsAt,
    EXPLORER_SAFE_CONTEXT_LIMITS.versionLabelCharacters,
  );
  if (!ISO_TIMESTAMP_PATTERN.test(startsAt)) {
    fail("explorer_context_invalid_envelope");
  }
  if (!(["video", "phone", "in_person"] as const).includes(object.mode as never)) {
    fail("explorer_context_invalid_envelope");
  }
  if (!(["scheduled", "confirmed"] as const).includes(object.status as never)) {
    fail("explorer_context_invalid_envelope");
  }
  return {
    startsAt,
    timezone: parseText(
      object.timezone,
      EXPLORER_SAFE_CONTEXT_LIMITS.appointmentTimezoneCharacters,
    ),
    mode: object.mode as NextAppointment["mode"],
    status: object.status as NextAppointment["status"],
    location: parseNullableText(
      object.location,
      EXPLORER_SAFE_CONTEXT_LIMITS.appointmentLocationCharacters,
    ),
    channel: parseNullableText(
      object.channel,
      EXPLORER_SAFE_CONTEXT_LIMITS.appointmentChannelCharacters,
    ),
  };
}

function parseSessionContext(
  value: unknown,
  binding: ExplorerBinding,
): SessionContext {
  const object = parsePlainObject(value);
  assertExactKeys(object, [
    "sessionType",
    "explorerId",
    "sessionId",
    "continuityBindingId",
    "explorerDisplayName",
    "activeFocusItems",
    "nextAppointment",
    "explorerSafeGuardrail",
  ]);
  if (object.sessionType !== "explorer_virtual_guide") {
    fail("explorer_context_invalid_role_alignment");
  }
  const explorerId = parseUuid(object.explorerId);
  const sessionId = parseUuid(object.sessionId);
  assertBinding(explorerId, sessionId, binding);
  if (parseUuid(object.continuityBindingId) !== binding.continuityBindingId) {
    fail("explorer_context_invalid_role_alignment");
  }
  return {
    sessionType: "explorer_virtual_guide",
    explorerId,
    sessionId,
    continuityBindingId: binding.continuityBindingId,
    explorerDisplayName: parseNullableText(
      object.explorerDisplayName,
      EXPLORER_SAFE_CONTEXT_LIMITS.explorerDisplayNameCharacters,
    ),
    activeFocusItems: parseFocusItems(object.activeFocusItems),
    nextAppointment: parseAppointment(object.nextAppointment),
    explorerSafeGuardrail: parseNullableText(
      object.explorerSafeGuardrail,
      EXPLORER_SAFE_CONTEXT_LIMITS.explorerSafeGuardrailCharacters,
    ),
  };
}

function orderUnique<T extends { order: number }>(
  values: ReadonlyArray<T>,
  identityKey: keyof T,
): ReadonlyArray<T> {
  const identities = new Set<unknown>();
  const orders = new Set<number>();
  for (const value of values) {
    if (identities.has(value[identityKey])) {
      fail("explorer_context_duplicate_source");
    }
    if (orders.has(value.order)) {
      fail("explorer_context_invalid_order");
    }
    identities.add(value[identityKey]);
    orders.add(value.order);
  }
  const sorted = [...values].sort((left, right) => left.order - right.order);
  for (let index = 0; index < sorted.length; index += 1) {
    if (sorted[index].order !== index) {
      fail("explorer_context_invalid_order");
    }
  }
  return sorted;
}

function parseContinuityCandidates(
  value: unknown,
  binding: ExplorerBinding,
): ReadonlyArray<ApprovedContinuityItem> {
  if (!Array.isArray(value)) {
    fail("explorer_context_invalid_envelope");
  }
  if (value.length > EXPLORER_SAFE_CONTEXT_LIMITS.continuityItemCount) {
    fail("explorer_context_collection_limit_exceeded");
  }

  const approved: ApprovedContinuityItem[] = [];
  const allIdentities = new Set<string>();
  const onboardingFields = new Map<string, Set<ExplorerOnboardingContinuityField>>();
  const allOrders = new Set<number>();

  for (const candidate of value) {
    const object = parsePlainObject(candidate);
    if (typeof object.kind !== "string") {
      fail("explorer_context_invalid_candidate_kind");
    }
    const commonRequired = [
      "kind",
      "sourceId",
      "order",
      "explorerId",
      "sessionId",
      "continuityBindingId",
      "content",
    ];
    switch (object.kind) {
      case "reflection":
        assertExactKeys(object, [
          ...commonRequired,
          "confirmationStatus",
          "visibility",
        ]);
        break;
      case "summary":
        assertExactKeys(object, [
          ...commonRequired,
          "summaryType",
          "summaryStatus",
          "publicationStatus",
          "relationshipStatus",
          "revisionStatus",
          "sectionType",
          "sectionVisibility",
        ]);
        break;
      case "shared_snapshot":
        assertExactKeys(object, [...commonRequired, "confirmationStatus"]);
        break;
      case "onboarding_answer":
        assertExactKeys(object, [...commonRequired, "field"]);
        break;
      default:
        fail("explorer_context_invalid_candidate_kind");
    }
    const sourceId = parseUuid(object.sourceId);
    const order = parseOrder(object.order);
    const explorerId = parseUuid(object.explorerId);
    const sessionId = parseUuid(object.sessionId);
    assertBinding(explorerId, sessionId, binding);
    if (parseUuid(object.continuityBindingId) !== binding.continuityBindingId) {
      fail("explorer_context_invalid_role_alignment");
    }
    // Intake answers are fields of one real response-set row, not separate
    // source rows. Only this validated family may qualify identity by field.
    // A UUID may still never be reused across source families.
    if (object.kind === "onboarding_answer") {
      if (!EXPLORER_ONBOARDING_CONTINUITY_FIELDS.includes(object.field as ExplorerOnboardingContinuityField)) {
        fail("explorer_context_invalid_candidate_kind");
      }
      const fields = onboardingFields.get(sourceId);
      if ((allIdentities.has(sourceId) && !fields) || fields?.has(object.field as ExplorerOnboardingContinuityField)) {
        fail("explorer_context_duplicate_source");
      }
      const updated = fields ?? new Set<ExplorerOnboardingContinuityField>();
      updated.add(object.field as ExplorerOnboardingContinuityField);
      onboardingFields.set(sourceId, updated);
    } else if (allIdentities.has(sourceId)) {
      fail("explorer_context_duplicate_source");
    }
    if (allOrders.has(order)) {
      fail("explorer_context_invalid_order");
    }
    allIdentities.add(sourceId);
    allOrders.add(order);

    let eligible = true;
    let field: ExplorerOnboardingContinuityField | null = null;
    let textMaximum: number =
      EXPLORER_SAFE_CONTEXT_LIMITS.continuityItemCharacters;

    switch (object.kind) {
      case "reflection": {
        assertExactKeys(object, [
          ...commonRequired,
          "confirmationStatus",
          "visibility",
        ]);
        if (
          !(["proposed", "confirmed", "rejected", "superseded", "archived"] as const).includes(
            object.confirmationStatus as never,
          ) ||
          !(["explorer_and_guide", "paused_from_ai_context"] as const).includes(
            object.visibility as never,
          )
        ) {
          fail("explorer_context_invalid_candidate_kind");
        }
        eligible = isExplorerFacingContextItemAllowed({
          kind: "reflection",
          confirmationStatus:
            object.confirmationStatus as SolMindReflectionConfirmationStatus,
          visibility: object.visibility as SolMindReflectionVisibility,
        });
        break;
      }
      case "summary": {
        assertExactKeys(object, [
          ...commonRequired,
          "summaryType",
          "summaryStatus",
          "publicationStatus",
          "relationshipStatus",
          "revisionStatus",
          "sectionType",
          "sectionVisibility",
        ]);
        if (
          !SOLMIND_SUMMARY_TYPES.includes(object.summaryType as never) ||
          !SOLMIND_SUMMARY_STATUSES.includes(object.summaryStatus as never) ||
          !SOLMIND_SUMMARY_PUBLICATION_STATUSES.includes(
            object.publicationStatus as never,
          ) ||
          !SOLMIND_GUIDE_EXPLORER_RELATIONSHIP_STATUSES.includes(
            object.relationshipStatus as never,
          ) ||
          !SOLMIND_SUMMARY_REVISION_STATUSES.includes(
            object.revisionStatus as never,
          ) ||
          !SOLMIND_SUMMARY_SECTION_TYPES.includes(
            object.sectionType as never,
          ) ||
          !SOLMIND_SUMMARY_SECTION_VISIBILITIES.includes(
            object.sectionVisibility as never,
          )
        ) {
          fail("explorer_context_invalid_candidate_kind");
        }
        eligible = isExplorerFacingContextItemAllowed({
          kind: "summary",
          summaryType: object.summaryType as SolMindSummaryType,
          summaryStatus: object.summaryStatus as SolMindSummaryStatus,
          publicationStatus:
            object.publicationStatus as SolMindSummaryPublicationStatus,
          relationshipStatus:
            object.relationshipStatus as SolMindGuideExplorerRelationshipStatus,
          revisionStatus:
            object.revisionStatus as SolMindSummaryRevisionStatus,
          sectionType: object.sectionType as SolMindSummarySectionType,
          sectionVisibility:
            object.sectionVisibility as SolMindSummarySectionVisibility,
        });
        break;
      }
      case "shared_snapshot":
        assertExactKeys(object, [...commonRequired, "confirmationStatus"]);
        if (object.confirmationStatus !== "confirmed") {
          fail("explorer_context_candidate_not_eligible");
        }
        break;
      case "onboarding_answer":
        assertExactKeys(object, [...commonRequired, "field"]);
        if (
          !EXPLORER_ONBOARDING_CONTINUITY_FIELDS.includes(
            object.field as ExplorerOnboardingContinuityField,
          )
        ) {
          fail("explorer_context_invalid_candidate_kind");
        }
        field = object.field as ExplorerOnboardingContinuityField;
        textMaximum = EXPLORER_SAFE_CONTEXT_LIMITS.onboardingAnswerCharacters;
        break;
      default:
        fail("explorer_context_invalid_candidate_kind");
    }

    if (!eligible) {
      continue;
    }
    const content = parseText(object.content, textMaximum);
    approved.push({
      sourceId,
      order,
      kind: object.kind as ApprovedContinuityItem["kind"],
      field,
      content,
    });
  }

  const orderedAll = [...allOrders].sort((left, right) => left - right);
  for (let index = 0; index < orderedAll.length; index += 1) {
    if (orderedAll[index] !== index) {
      fail("explorer_context_invalid_order");
    }
  }
  return approved.sort((left, right) => left.order - right.order);
}

function parseCurrentSessionMessages(
  value: unknown,
  binding: ExplorerBinding,
): ReadonlyArray<CurrentSessionMessage> {
  if (!Array.isArray(value)) {
    fail("explorer_context_invalid_envelope");
  }
  if (value.length > EXPLORER_SAFE_CONTEXT_LIMITS.currentSessionMessageCount) {
    fail("explorer_context_collection_limit_exceeded");
  }
  const parsed = value.map((candidate) => {
    const object = parsePlainObject(candidate);
    assertExactKeys(object, [
      "messageId",
      "order",
      "explorerId",
      "sessionId",
      "role",
      "content",
    ]);
    const explorerId = parseUuid(object.explorerId);
    const sessionId = parseUuid(object.sessionId);
    assertBinding(explorerId, sessionId, binding);
    if (
      object.role !== "explorer" &&
      object.role !== SOLMIND_AI_ROLES.VIRTUAL_GUIDE
    ) {
      fail("explorer_context_invalid_role_alignment");
    }
    return {
      messageId: parseUuid(object.messageId),
      order: parseOrder(object.order),
      explorerId,
      sessionId,
      role: object.role as CurrentSessionMessage["role"],
      content: parseText(
        object.content,
        EXPLORER_SAFE_CONTEXT_LIMITS.messageCharacters,
      ),
    };
  });
  return orderUnique(parsed, "messageId");
}

function parseImmediateMessage(
  value: unknown,
  binding: ExplorerBinding,
  currentMessages: ReadonlyArray<CurrentSessionMessage>,
): ImmediateExplorerMessage {
  const object = parsePlainObject(value);
  assertExactKeys(object, [
    "messageId",
    "explorerId",
    "sessionId",
    "role",
    "content",
  ]);
  const explorerId = parseUuid(object.explorerId);
  const sessionId = parseUuid(object.sessionId);
  assertBinding(explorerId, sessionId, binding);
  if (object.role !== "explorer") {
    fail("explorer_context_invalid_role_alignment");
  }
  const messageId = parseUuid(object.messageId);
  if (currentMessages.some((message) => message.messageId === messageId)) {
    fail("explorer_context_duplicate_source");
  }
  return {
    messageId,
    explorerId,
    sessionId,
    role: "explorer",
    content: parseText(
      object.content,
      EXPLORER_SAFE_CONTEXT_LIMITS.messageCharacters,
    ),
  };
}

function parseOutputRequirements(value: unknown): OutputRequirements {
  const object = parsePlainObject(value);
  assertExactKeys(object, ["format", "includeCitations", "allowMarkdown"]);
  if (object.format !== "plain_text") {
    fail("explorer_context_invalid_envelope");
  }
  return {
    format: "plain_text",
    includeCitations: parseBoolean(object.includeCitations),
    allowMarkdown: parseBoolean(object.allowMarkdown),
  };
}

function parseNullablePointId(value: unknown, pointIds: ReadonlySet<string>): string | null {
  if (value === null) {
    return null;
  }
  const id = parseUuid(value);
  if (!pointIds.has(id)) {
    fail("explorer_context_invalid_envelope");
  }
  return id;
}

function parseCompassContext(value: unknown, history: ReadonlyArray<CurrentSessionMessage>): ExplorerCompassContext {
  const object = parsePlainObject(value);
  assertExactKeys(object, [
    "version",
    "points",
    "priorityId",
    "attentionId",
    "recentRoute",
    "waypoints",
    "drafts",
    "immediateMessageIsReplyChoice", "mode", "topics", "messageRefs", "capacity",
    "offers", "reachedOfferedWaypointIds",
  ]);
  if (object.version !== EXPLORER_COMPASS_CONTEXT_VERSION || typeof object.immediateMessageIsReplyChoice !== "boolean" ||
      (object.mode !== "automatic" && object.mode !== "legacy_read_only") || object.priorityId !== null) {
    fail("explorer_context_invalid_envelope");
  }
  if (
    !Array.isArray(object.points) ||
    !Array.isArray(object.recentRoute) ||
    !Array.isArray(object.waypoints) ||
    !Array.isArray(object.drafts)
  ) {
    fail("explorer_context_invalid_envelope");
  }
  if (
    object.points.length > (object.mode === "automatic" ? 8 : EXPLORER_SAFE_CONTEXT_LIMITS.compassPointCount) ||
    object.recentRoute.length > EXPLORER_SAFE_CONTEXT_LIMITS.compassRouteEventCount ||
    object.waypoints.length > EXPLORER_SAFE_CONTEXT_LIMITS.compassWaypointCount
  ) {
    fail("explorer_context_collection_limit_exceeded");
  }
  if (object.drafts.length > 1) {
    fail("explorer_context_invalid_envelope");
  }
  const anchors = new Set<string>();
  const points = orderUnique(
    object.points.map((candidate): CompassPoint => {
      const point = parsePlainObject(candidate);
      assertExactKeys(point, ["id", "label", "order", "formation", "anchor", "emphasis"]);
      if (
        point.formation !== (object.mode === "automatic" ? "automatic" : "saved") ||
        (point.formation === "automatic" && (point.anchor === null || point.emphasis !== 1)) ||
        !(point.anchor === null || COMPASS_ANCHORS.includes(point.anchor as never)) ||
        !(point.emphasis === null || point.emphasis === 1 || point.emphasis === 2 || point.emphasis === 3) ||
        (point.anchor !== null && point.emphasis === null)
      ) {
        fail("explorer_context_invalid_envelope");
      }
      if (point.anchor !== null) {
        if (anchors.has(point.anchor as string)) {
          fail("explorer_context_invalid_envelope");
        }
        anchors.add(point.anchor as string);
      }
      return {
        id: parseUuid(point.id),
        label: parseText(point.label, EXPLORER_SAFE_CONTEXT_LIMITS.compassLabelCharacters),
        order: parseOrder(point.order),
        formation: point.formation as CompassPoint["formation"],
        anchor: point.anchor as CompassPoint["anchor"],
        emphasis: point.emphasis as CompassPoint["emphasis"],
      };
    }),
    "id",
  );
  const pointIds = new Set(points.map((point) => point.id));
  const priorityId = null;
  if (points.some((point, index) => point.order !== index || /[\r\n\u2028\u2029]/u.test(point.label))) fail("explorer_context_invalid_envelope");
  const attentionId = parseNullablePointId(object.attentionId, pointIds);
  const routeCount = object.recentRoute.length;
  const recentRoute = object.recentRoute.map((candidate, index): CompassRouteEvent => {
    const event = parsePlainObject(candidate);
    assertExactKeys(event, ["kind", "pointId", "label", "actor", "awaitingReply"]);
    if (!EXPLORER_COMPASS_CONTEXT_ROUTE_KINDS.includes(event.kind as never)) {
      fail("explorer_context_invalid_envelope");
    }
    if (!["explorer", "virtual_guide"].includes(event.actor as string) || typeof event.awaitingReply !== "boolean" ||
          (event.awaitingReply && (event.actor !== "explorer" || index !== routeCount - 1 || event.pointId !== attentionId))) {
      fail("explorer_context_invalid_envelope");
    }
    const pointId = parseNullablePointId(event.pointId, pointIds);
    const point = points.find(point => point.id === pointId);
    const label = parseText(event.label, EXPLORER_SAFE_CONTEXT_LIMITS.compassLabelCharacters);
    if (pointId === null || label !== point?.label) {
      fail("explorer_context_invalid_envelope");
    }
    return {
      kind: event.kind as CompassRouteEvent["kind"],
      pointId,
      label,
      actor: event.actor as "explorer" | "virtual_guide", awaitingReply: event.awaitingReply as boolean,
    };
  });
  const waypointIds = new Set<string>();
  const waypoints = object.waypoints.map((candidate): CompassWaypoint => {
    const waypoint = parsePlainObject(candidate);
    assertExactKeys(waypoint, [
      "id",
      "title",
      "destination",
      "meaning",
      "arrivalSignal",
      "stage",
      "reachedEvidence",
    ]);
    const id = parseUuid(waypoint.id);
    if (waypointIds.has(id) || pointIds.has(id)) {
      fail("explorer_context_duplicate_source");
    }
    waypointIds.add(id);
    if (!(["formed", "reached", "released"] as const).includes(waypoint.stage as never)) {
      fail("explorer_context_invalid_envelope");
    }
    const stage = waypoint.stage as CompassWaypoint["stage"];
    if (stage !== "reached" && waypoint.reachedEvidence !== null) {
      fail("explorer_context_invalid_envelope");
    }
    const maximum = EXPLORER_SAFE_CONTEXT_LIMITS.compassWaypointCharacters;
    return {
      id,
      title: parseText(waypoint.title, maximum),
      destination: parseText(waypoint.destination, maximum),
      meaning: parseText(waypoint.meaning, maximum),
      arrivalSignal: parseText(waypoint.arrivalSignal, maximum),
      stage,
      reachedEvidence: stage === "reached" ? parseText(waypoint.reachedEvidence, maximum) : null,
    };
  });
  const drafts = object.drafts.map((candidate): CompassWaypointDraft => {
    const draft = parsePlainObject(candidate);
    assertExactKeys(draft, ["id", "title", "destination", "whyItMatters", "arrivalSignal", "suggestedInPreviousReply"]);
    if (typeof draft.suggestedInPreviousReply !== "boolean") fail("explorer_context_invalid_envelope");
    const id = parseUuid(draft.id);
    if (pointIds.has(id) || waypointIds.has(id)) fail("explorer_context_duplicate_source");
    const field = (value: unknown) => value === null ? null : parseText(value, EXPLORER_SAFE_CONTEXT_LIMITS.compassWaypointCharacters);
    return { id, title: field(draft.title), destination: field(draft.destination),
      whyItMatters: field(draft.whyItMatters), arrivalSignal: field(draft.arrivalSignal),
      suggestedInPreviousReply: draft.suggestedInPreviousReply };
  });
  if (!Array.isArray(object.offers) || !Array.isArray(object.reachedOfferedWaypointIds) || object.offers.length > 1) {
    fail("explorer_context_invalid_envelope");
  }
  // One waiting offer at most. Its id is its own record: never a point, a Waypoint, a forming Waypoint or a message.
  const draftIds = new Set(drafts.map(draft => draft.id));
  const historyIds = new Set(history.map(message => message.messageId));
  const offers = object.offers.map((candidate): CompassWaypointOffer => {
    const offer = parsePlainObject(candidate);
    const reached = offer.kind === "reached";
    if (!reached && offer.kind !== "change" && offer.kind !== "revisit") fail("explorer_context_invalid_envelope");
    assertExactKeys(offer, ["id", "kind", "waypointId", "stage", "suggestedInPreviousReply",
      ...(reached ? ["evidence"] : ["title", "destination", "whyItMatters", "arrivalSignal"])]);
    // Reached and change start from a Waypoint in progress; revisit from one that is Reached or Released.
    if (typeof offer.suggestedInPreviousReply !== "boolean" ||
        !(["formed", "reached", "released"] as const).includes(offer.stage as never) ||
        (offer.kind === "revisit") === (offer.stage === "formed")) fail("explorer_context_invalid_envelope");
    const id = parseUuid(offer.id);
    if (pointIds.has(id) || waypointIds.has(id) || draftIds.has(id) || historyIds.has(id)) fail("explorer_context_duplicate_source");
    const maximum = EXPLORER_SAFE_CONTEXT_LIMITS.compassWaypointCharacters;
    const shared = { id, kind: offer.kind as CompassWaypointOffer["kind"], waypointId: parseUuid(offer.waypointId),
      stage: offer.stage as CompassWaypointOffer["stage"], suggestedInPreviousReply: offer.suggestedInPreviousReply };
    return reached ? { ...shared, evidence: parseText(offer.evidence, maximum) }
      : { ...shared, title: parseText(offer.title, maximum), destination: parseText(offer.destination, maximum),
        whyItMatters: parseText(offer.whyItMatters, maximum), arrivalSignal: parseText(offer.arrivalSignal, maximum) };
  });
  // Current Waypoints for which Reached was already offered once: distinct, known, in the Waypoints' own order.
  const waypointOrder = [...waypointIds];
  let previousReachedOffered = -1;
  const reachedOfferedWaypointIds = object.reachedOfferedWaypointIds.map((value): string => {
    const position = waypointOrder.indexOf(parseUuid(value));
    if (position <= previousReachedOffered) fail("explorer_context_invalid_envelope");
    previousReachedOffered = position;
    return waypointOrder[position];
  });
  const refs = parsePlainObject(object.messageRefs);
  assertExactKeys(refs, ["history", "immediate"]);
  const expectedRefs = history.filter(message => message.role === "explorer")
    .map(message => ({ ref: "h" + message.order, order: message.order }));
  if (refs.immediate !== "now" || !Array.isArray(refs.history) || refs.history.length !== expectedRefs.length) {
    fail("explorer_context_invalid_envelope");
  }
  const messageRefs = { history: refs.history.map((value, index) => {
    const ref = parsePlainObject(value);
    assertExactKeys(ref, ["ref", "order"]);
    if (ref.ref !== expectedRefs[index].ref || ref.order !== expectedRefs[index].order) fail("explorer_context_invalid_envelope");
    return expectedRefs[index];
  }), immediate: "now" as const };
  const capacity = parsePlainObject(object.capacity);
  assertExactKeys(capacity, ["originalsRemaining", "topicSlotsRemaining", "visibleSlotsRemaining"]);
  for (const [key, limit] of [["originalsRemaining", 24], ["topicSlotsRemaining", 24], ["visibleSlotsRemaining", 8]] as const) {
    if (!Number.isInteger(capacity[key]) || (capacity[key] as number) < 0 || (capacity[key] as number) > limit ||
        (object.mode === "legacy_read_only" && capacity[key] !== 0)) fail("explorer_context_invalid_envelope");
  }
  if (!Array.isArray(object.topics) || object.topics.length > 24 ||
      (object.mode === "legacy_read_only" && object.topics.length !== 0)) fail("explorer_context_invalid_envelope");
  const topicIds = new Set<string>(), topicLabels = new Set<string>(), linkedPoints = new Set<string>();
  const otherIds = new Set([...pointIds, ...waypointIds, ...draftIds, ...offers.map(offer => offer.id), ...historyIds]);
  const topics = object.topics.map(value => {
    const topic = parsePlainObject(value);
    assertExactKeys(topic, ["id", "label", "pointId", "supportCount", "countedRefs"]);
    const id = parseUuid(topic.id), label = parseText(topic.label, EXPLORER_SAFE_CONTEXT_LIMITS.compassLabelCharacters);
    const pointId = parseNullablePointId(topic.pointId, pointIds);
    if (topicIds.has(id) || otherIds.has(id) || topicLabels.has(label) || /[\r\n\u2028\u2029]/u.test(label) ||
        ![1, 2, 3].includes(topic.supportCount as number) || !Array.isArray(topic.countedRefs) ||
        topic.countedRefs.length > (topic.supportCount as number) ||
        (pointId !== null && (linkedPoints.has(pointId) || topic.supportCount !== 3 || points.find(point => point.id === pointId)?.label !== label))) {
      fail("explorer_context_invalid_envelope");
    }
    let previous = -1;
    const countedRefs = topic.countedRefs.map(value => {
      const index = expectedRefs.findIndex(ref => ref.ref === value);
      if (index <= previous) fail("explorer_context_invalid_envelope");
      previous = index;
      return value as string;
    });
    topicIds.add(id); topicLabels.add(label);
    if (pointId !== null) linkedPoints.add(pointId);
    return { id, label, pointId, supportCount: topic.supportCount as 1 | 2 | 3, countedRefs };
  });
  if (object.mode === "automatic" && points.some(point => !linkedPoints.has(point.id))) fail("explorer_context_invalid_envelope");
  return {
    version: EXPLORER_COMPASS_CONTEXT_VERSION,
    mode: object.mode,
    topics, messageRefs,
    capacity: { originalsRemaining: capacity.originalsRemaining as number, topicSlotsRemaining: capacity.topicSlotsRemaining as number,
      visibleSlotsRemaining: capacity.visibleSlotsRemaining as number },
    points,
    priorityId,
    attentionId,
    recentRoute,
    waypoints,
    drafts,
    offers,
    reachedOfferedWaypointIds,
    immediateMessageIsReplyChoice: object.immediateMessageIsReplyChoice,
  };
}

// Memory step 2: what the read gives the application about this conversation's memory, as
// authority_context.memoryEvidence (public.solmind_read_explorer_conversation_v3, migration
// 20261118000000_explorer_memory_saving.sql). null means the memory section must not be supplied (the conversation
// is not enrolled, not usable, restricted or adults-only stopped). The shape is closed and checked strictly; a
// malformed value is refused, never repaired. The read port of the private conversation checks the same shape on
// its own, as it does for the Compass evidence.
export type ExplorerMemoryEvidenceNote = Readonly<{
  id: string; version: number; whoseWords: "explorer_words" | "virtual_guide_reading"; highlight: boolean;
  state: "current" | "retired" | "out_of_date"; notImportant: boolean; sourceMessageIds: readonly string[];
}>;
export type ExplorerMemoryEvidenceStop = Readonly<{
  ref: string; id: string; kind: "not_now" | "non_use" | "non_use_pending" | "stop_questions";
  scope: "material" | "topic" | null; topicId: string | null; label: string | null;
  candidates: readonly Readonly<{ id: string; sourceMessageIds: readonly string[] }>[] | null;
  // Item 2: for a "not now" stop, the Explorer's local date (YYYY-MM-DD) of the latest open set-down of the same
  // topic, worked out by the database from the offset saved with the Send that carried the Explorer's message; null
  // when that is unknown, and null for every other kind. It stays on the server: it is never put into the context.
  setDownLocalDate: string | null;
}>;
export const EXPLORER_MEMORY_STOP_CANDIDATE_LIMIT = 3;
export type ExplorerMemoryEvidence = Readonly<{
  // Round 8: `outstanding`, always present (an empty list when there is none).
  outstanding: readonly Readonly<ExplorerMemoryOutstandingRequest>[];
  notes: readonly ExplorerMemoryEvidenceNote[]; stops: readonly ExplorerMemoryEvidenceStop[];
  question: Readonly<ExplorerMemoryContextQuestion> | null;
}>;
export const EXPLORER_MEMORY_EVIDENCE_FAILURE = "explorer_memory_evidence_invalid";
const MEMORY_EVIDENCE_LABEL_PROHIBITED = /[\u0000-\u001f\u007f-\u009f\u200b-\u200d\u2028-\u202e\u2060\u2066-\u2069\ufeff]/u;
const MEMORY_EVIDENCE_LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u;
// Item 2: a calendar date exactly as YYYY-MM-DD, and a real one.
const MEMORY_EVIDENCE_LOCAL_DATE = /^\d{4}-\d{2}-\d{2}$/;
function memoryEvidenceLocalDate(value: unknown): value is string {
  if (typeof value !== "string" || !MEMORY_EVIDENCE_LOCAL_DATE.test(value)) return false;
  const milliseconds = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(milliseconds) && new Date(milliseconds).toISOString().slice(0, 10) === value;
}
// The parsed, frozen evidence; null stays null. Throws EXPLORER_MEMORY_EVIDENCE_FAILURE on any other value.
export function parseExplorerMemoryEvidence(value: unknown): ExplorerMemoryEvidence | null {
  if (value === null) return null;
  const refuse = (): never => { throw new Error(EXPLORER_MEMORY_EVIDENCE_FAILURE); };
  const closed = (candidate: unknown, names: readonly string[]): Record<string, unknown> => {
    if (!isPlainObject(candidate) || Reflect.ownKeys(candidate).length !== names.length) return refuse();
    const result: Record<string, unknown> = {};
    for (const name of names) {
      const descriptor = Object.getOwnPropertyDescriptor(candidate, name);
      if (!descriptor?.enumerable || !("value" in descriptor)) return refuse();
      result[name] = descriptor.value;
    }
    return result;
  };
  const list = (candidate: unknown, maximum: number): unknown[] => {
    if (!Array.isArray(candidate) || candidate.length > maximum ||
        Reflect.ownKeys(candidate).length !== candidate.length + 1) return refuse();
    return [...candidate];
  };
  const uuid = (candidate: unknown): candidate is string =>
    typeof candidate === "string" && candidate.length === 36 && UUID_PATTERN.test(candidate);
  const limits = EXPLORER_MEMORY_CONTEXT_LIMITS;
  const evidence = closed(value, ["notes", "stops", "question", "outstanding"]);
  const ids = new Set<string>();
  // Round 8: the outstanding requests, in the order they were saved. Closed keys; never more than one "stop asking".
  const outstanding = list(evidence.outstanding, limits.outstanding).map((entry): Readonly<ExplorerMemoryOutstandingRequest> => {
    const request = closed(entry, ["kind", "scope", "topicId", "label"]);
    if (!(request.topicId === null || uuid(request.topicId)) ||
        !(request.label === null || (typeof request.label === "string" && request.label.length > 0 &&
          request.label.length <= limits.labelCharacters && request.label === request.label.trim() &&
          !MEMORY_EVIDENCE_LABEL_PROHIBITED.test(request.label) && !MEMORY_EVIDENCE_LONE_SURROGATE.test(request.label))) ||
        !memoryOutstandingShape(request.kind, request.scope, request.topicId, request.label)) return refuse();
    return Object.freeze({ kind: request.kind as ExplorerMemoryOutstandingRequest["kind"],
      scope: request.scope as ExplorerMemoryOutstandingRequest["scope"], topicId: request.topicId as string | null,
      label: request.label as string | null });
  });
  if (outstanding.filter(request => request.kind === "stop_questions").length > 1) return refuse();
  const notes = list(evidence.notes, limits.notes).map((entry): ExplorerMemoryEvidenceNote => {
    const note = closed(entry, ["id", "version", "whoseWords", "highlight", "state", "notImportant", "sourceMessageIds"]);
    const sources = list(note.sourceMessageIds, limits.noteSourceMessages);
    if (!uuid(note.id) || ids.has(note.id) || typeof note.version !== "number" || !Number.isSafeInteger(note.version) ||
        note.version < 1 || note.version > 2_147_483_647 ||
        (note.whoseWords !== "explorer_words" && note.whoseWords !== "virtual_guide_reading") ||
        typeof note.highlight !== "boolean" ||
        (note.state !== "current" && note.state !== "retired" && note.state !== "out_of_date") ||
        typeof note.notImportant !== "boolean" || sources.length < 1 || !sources.every(uuid) ||
        new Set(sources).size !== sources.length) return refuse();
    ids.add(note.id);
    return Object.freeze({ id: note.id, version: note.version, whoseWords: note.whoseWords, highlight: note.highlight,
      state: note.state, notImportant: note.notImportant, sourceMessageIds: Object.freeze(sources as string[]) });
  });
  let previous = 0;
  const stops = list(evidence.stops, limits.stops).map((entry): ExplorerMemoryEvidenceStop => {
    const stop = closed(entry, ["ref", "id", "kind", "scope", "topicId", "label", "candidates", "setDownLocalDate"]);
    const number = typeof stop.ref === "string" ? Number(MEMORY_STOP_REF_PATTERN.exec(stop.ref)?.[1] ?? 0) : 0;
    // Item 2: a date or null on a "not now" stop, null on every other kind.
    if (stop.kind === "not_now" ? !(stop.setDownLocalDate === null || memoryEvidenceLocalDate(stop.setDownLocalDate))
      : stop.setDownLocalDate !== null) return refuse();
    // Stops come by their fixed number, ascending; a number is never reused.
    if (number <= previous || !uuid(stop.id) || ids.has(stop.id) ||
        (stop.kind !== "not_now" && stop.kind !== "non_use" && stop.kind !== "non_use_pending" && stop.kind !== "stop_questions") ||
        !(stop.scope === null || stop.scope === "material" || stop.scope === "topic") ||
        !(stop.topicId === null || uuid(stop.topicId))) return refuse();
    // A question stop has nothing but its number. Otherwise only a "not now" on a Compass topic has no label; every
    // other stop keeps its whole stored label.
    if (stop.kind === "stop_questions" ? stop.scope !== null || stop.topicId !== null || stop.label !== null
      : stop.label === null ? stop.kind !== "not_now" || stop.topicId === null
      : typeof stop.label !== "string" || stop.label.length === 0 || stop.label.length > limits.labelCharacters ||
        stop.label !== stop.label.trim() || MEMORY_EVIDENCE_LABEL_PROHIBITED.test(stop.label) ||
        MEMORY_EVIDENCE_LONE_SURROGATE.test(stop.label)) return refuse();
    // Candidates: a list (possibly empty) exactly for a pending clarification, null for every other kind.
    let candidates: ExplorerMemoryEvidenceStop["candidates"] = null;
    if (stop.kind === "non_use_pending") {
      const chosen = new Set<string>();
      candidates = Object.freeze(list(stop.candidates, EXPLORER_MEMORY_STOP_CANDIDATE_LIMIT).map(item => {
        const candidate = closed(item, ["id", "sourceMessageIds"]);
        const sources = list(candidate.sourceMessageIds, limits.noteSourceMessages);
        if (!uuid(candidate.id) || chosen.has(candidate.id) || candidate.id === stop.id || sources.length < 1 ||
            !sources.every(uuid) || new Set(sources).size !== sources.length) return refuse();
        chosen.add(candidate.id);
        return Object.freeze({ id: candidate.id, sourceMessageIds: Object.freeze(sources as string[]) });
      }));
    } else if (stop.candidates !== null) return refuse();
    previous = number; ids.add(stop.id);
    return Object.freeze({ ref: stop.ref as string, id: stop.id, kind: stop.kind, scope: stop.scope,
      topicId: stop.topicId as string | null, label: stop.label as string | null, candidates,
      setDownLocalDate: stop.setDownLocalDate as string | null });
  });
  // At most one open question stop in a conversation.
  if (stops.filter(stop => stop.kind === "stop_questions").length > 1) return refuse();
  let question: ExplorerMemoryEvidence["question"] = null;
  if (evidence.question !== null) {
    const asked = closed(evidence.question, ["id", "kind", "stopRef", "noteId"]);
    if (!uuid(asked.id) || ids.has(asked.id) ||
        (asked.kind !== "clarify_non_use" && asked.kind !== "remember_again" && asked.kind !== "importance" && asked.kind !== "reading") ||
        !(asked.stopRef === null || (typeof asked.stopRef === "string" && MEMORY_STOP_REF_PATTERN.test(asked.stopRef))) ||
        !(asked.noteId === null || uuid(asked.noteId))) return refuse();
    question = Object.freeze({ id: asked.id, kind: asked.kind, stopRef: asked.stopRef as string | null,
      noteId: asked.noteId as string | null });
  }
  return Object.freeze({ notes: Object.freeze(notes), stops: Object.freeze(stops), question, outstanding: Object.freeze(outstanding) });
}

// Memory step 2: strict shape of the memory section. It never checks the token allowance (the builder does, with
// the approved counter) and it never sees the stored labels, so it cannot tell a shortened label from a whole one.
const MEMORY_STOP_REF_PATTERN = /^s([1-9][0-9]{0,3})$/;
function parseMemoryContext(value: unknown, history: ReadonlyArray<CurrentSessionMessage>,
  immediateMessageId: string, compassIds: ReadonlySet<string>): ExplorerMemoryContext {
  const object = parsePlainObject(value);
  assertExactKeys(object, ["version", "notes", "stops", "outstanding", "question"]);
  if (object.version !== EXPLORER_MEMORY_CONTEXT_VERSION || !Array.isArray(object.notes) || !Array.isArray(object.stops) ||
      !Array.isArray(object.outstanding)) {
    fail("explorer_context_invalid_envelope");
  }
  if (object.notes.length > EXPLORER_MEMORY_CONTEXT_LIMITS.notes || object.stops.length > EXPLORER_MEMORY_CONTEXT_LIMITS.stops ||
      object.outstanding.length > EXPLORER_MEMORY_CONTEXT_LIMITS.outstanding) {
    fail("explorer_context_collection_limit_exceeded");
  }
  // Round 8: the outstanding requests, the same closed rule as for the evidence; a label may be shortened.
  const outstanding = object.outstanding.map((candidate): ExplorerMemoryOutstandingRequest => {
    const request = parsePlainObject(candidate);
    assertExactKeys(request, ["kind", "scope", "topicId", "label"]);
    const topicId = request.topicId === null ? null : parseUuid(request.topicId);
    const label = parseNullableText(request.label, EXPLORER_MEMORY_CONTEXT_LIMITS.labelCharacters);
    if ((label !== null && /[\r\n\u2028\u2029]/u.test(label)) ||
        !memoryOutstandingShape(request.kind, request.scope, topicId, label)) fail("explorer_context_invalid_envelope");
    return { kind: request.kind as ExplorerMemoryOutstandingRequest["kind"],
      scope: request.scope as ExplorerMemoryOutstandingRequest["scope"], topicId, label };
  });
  if (outstanding.filter(request => request.kind === "stop_questions").length > 1) fail("explorer_context_invalid_envelope");
  const messageIds = new Set([...history.map(message => message.messageId), immediateMessageId]);
  const explorerRefs = history.filter(message => message.role === "explorer").map(message => "h" + message.order);
  const noteIds = new Set<string>();
  const notes = object.notes.map((candidate): ExplorerMemoryContextNote => {
    const note = parsePlainObject(candidate);
    assertExactKeys(note, ["id", "version", "whoseWords", "highlight", "state", "notImportant", "sourceRefs"]);
    const id = parseUuid(note.id);
    // A note id is its own record: never a message, a Compass record or another note.
    if (noteIds.has(id) || messageIds.has(id) || compassIds.has(id)) fail("explorer_context_duplicate_source");
    noteIds.add(id);
    if (!Number.isSafeInteger(note.version) || (note.version as number) < 1 || (note.version as number) > 2_147_483_647 ||
        (note.whoseWords !== "explorer_words" && note.whoseWords !== "virtual_guide_reading") ||
        (note.state !== "current" && note.state !== "retired" && note.state !== "out_of_date") ||
        !Array.isArray(note.sourceRefs) || note.sourceRefs.length > EXPLORER_MEMORY_CONTEXT_LIMITS.noteSourceMessages) {
      fail("explorer_context_invalid_envelope");
    }
    // References of its sources inside the window: known Explorer references, ascending, none twice.
    let previous = -1;
    const sourceRefs = note.sourceRefs.map((ref): string => {
      const index = explorerRefs.indexOf(ref as string);
      if (index <= previous) fail("explorer_context_invalid_envelope");
      previous = index;
      return explorerRefs[index];
    });
    return { id, version: note.version as number, whoseWords: note.whoseWords, highlight: parseBoolean(note.highlight),
      state: note.state, notImportant: parseBoolean(note.notImportant), sourceRefs };
  });
  let previousStop = 0;
  const stops = object.stops.map((candidate): ExplorerMemoryContextStop => {
    const stop = parsePlainObject(candidate);
    assertExactKeys(stop, ["ref", "kind", "scope", "topicId", "label", "candidates"]);
    const number = typeof stop.ref === "string" ? Number(MEMORY_STOP_REF_PATTERN.exec(stop.ref)?.[1] ?? 0) : 0;
    // Stops are listed by their fixed number, ascending; a number is never reused.
    if (number <= previousStop ||
        (stop.kind !== "not_now" && stop.kind !== "non_use" && stop.kind !== "non_use_pending" && stop.kind !== "stop_questions") ||
        !(stop.scope === null || stop.scope === "material" || stop.scope === "topic")) {
      fail("explorer_context_invalid_envelope");
    }
    previousStop = number;
    const topicId = stop.topicId === null ? null : parseUuid(stop.topicId);
    const label = parseNullableText(stop.label, EXPLORER_MEMORY_CONTEXT_LIMITS.labelCharacters);
    // A question stop has nothing but its reference. Otherwise only a "not now" on a supplied Compass topic has no
    // label; every other stop keeps one, never empty.
    if (stop.kind === "stop_questions" ? stop.scope !== null || topicId !== null || label !== null
      : (label === null && (stop.kind !== "not_now" || topicId === null)) ||
        (label !== null && /[\r\n\u2028\u2029]/u.test(label))) fail("explorer_context_invalid_envelope");
    // Candidates: a list exactly for a pending clarification (ids and source references, no text), else null.
    let candidates: ExplorerMemoryContextStop["candidates"] = null;
    if (stop.kind === "non_use_pending") {
      if (!Array.isArray(stop.candidates) || stop.candidates.length > EXPLORER_MEMORY_STOP_CANDIDATE_LIMIT) fail("explorer_context_invalid_envelope");
      const chosen = new Set<string>();
      candidates = (stop.candidates as unknown[]).map(item => {
        const candidate = parsePlainObject(item);
        assertExactKeys(candidate, ["id", "sourceRefs"]);
        const id = parseUuid(candidate.id);
        if (chosen.has(id) || messageIds.has(id) || compassIds.has(id)) fail("explorer_context_duplicate_source");
        chosen.add(id);
        if (!Array.isArray(candidate.sourceRefs) || candidate.sourceRefs.length > EXPLORER_MEMORY_CONTEXT_LIMITS.noteSourceMessages) {
          fail("explorer_context_invalid_envelope");
        }
        let earlier = -1;
        const sourceRefs = (candidate.sourceRefs as unknown[]).map((ref): string => {
          const index = explorerRefs.indexOf(ref as string);
          if (index <= earlier) fail("explorer_context_invalid_envelope");
          earlier = index;
          return explorerRefs[index];
        });
        return { id, sourceRefs };
      });
    } else if (stop.candidates !== null) fail("explorer_context_invalid_envelope");
    return { ref: stop.ref as string, kind: stop.kind, scope: stop.scope, topicId, label, candidates };
  });
  if (stops.filter(stop => stop.kind === "stop_questions").length > 1) fail("explorer_context_invalid_envelope");
  let question: ExplorerMemoryContextQuestion | null = null;
  if (object.question !== null) {
    const asked = parsePlainObject(object.question);
    assertExactKeys(asked, ["id", "kind", "stopRef", "noteId"]);
    const id = parseUuid(asked.id);
    if (noteIds.has(id) || messageIds.has(id) || compassIds.has(id)) fail("explorer_context_duplicate_source");
    if ((asked.kind !== "clarify_non_use" && asked.kind !== "remember_again" && asked.kind !== "importance" && asked.kind !== "reading") ||
        !(asked.stopRef === null || (typeof asked.stopRef === "string" && MEMORY_STOP_REF_PATTERN.test(asked.stopRef)))) {
      fail("explorer_context_invalid_envelope");
    }
    question = { id, kind: asked.kind, stopRef: asked.stopRef as string | null,
      noteId: asked.noteId === null ? null : parseUuid(asked.noteId) };
  }
  return { version: EXPLORER_MEMORY_CONTEXT_VERSION, notes, stops, outstanding, question };
}

// Message times (item 2): strict shape of the time section. Closed keys at every level. The yes or no for the
// thirty-minute return is recomputed here from the section's own two times, so a section whose flag disagrees with
// its times is refused. The earlier-day values cannot be recomputed here (the dates stay in the server's evidence);
// the database recomputes them before a Send is prepared.
const TIME_CONTEXT_INSTANT_PATTERN = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
function timeContextInstant(value: unknown): number | null {
  if (typeof value !== "string" || !TIME_CONTEXT_INSTANT_PATTERN.test(value)) return null;
  const milliseconds = Date.parse(value);
  return Number.isFinite(milliseconds) && new Date(milliseconds).toISOString().slice(0, 19) + "Z" === value
    ? milliseconds : null;
}
// The one rule for the flag, used by the builder and by the parser: true when the immediate message's time is at
// least thirty minutes after the last supplied message's time; false otherwise and false with no earlier message.
export function explorerBackAfterThirtyMinutes(lastSentAt: string | null, immediateSentAt: string): boolean {
  const immediate = timeContextInstant(immediateSentAt);
  if (immediate === null) fail("explorer_context_invalid_envelope");
  if (lastSentAt === null) return false;
  const last = timeContextInstant(lastSentAt);
  if (last === null) fail("explorer_context_invalid_envelope");
  return immediate - last >= EXPLORER_TIME_CONTEXT_RETURN_SECONDS * 1_000;
}
function parseTimeContext(value: unknown, history: ReadonlyArray<CurrentSessionMessage>,
  memoryContext: ExplorerMemoryContext | undefined): ExplorerTimeContext {
  const object = parsePlainObject(value);
  assertExactKeys(object, ["version", "messages", "immediate", "backAfterThirtyMinutes", "setDown"]);
  if (object.version !== EXPLORER_TIME_CONTEXT_VERSION || !Array.isArray(object.messages) || !Array.isArray(object.setDown) ||
      object.messages.length !== history.length) {
    fail("explorer_context_invalid_envelope");
  }
  // One entry for each supplied message, in the same order (the history is in order 0, 1, 2 ...).
  const messages = [...object.messages as unknown[]].map((candidate, index) => {
    const entry = parsePlainObject(candidate);
    assertExactKeys(entry, ["order", "sentAt"]);
    if (entry.order !== history[index].order || timeContextInstant(entry.sentAt) === null) fail("explorer_context_invalid_envelope");
    return { order: history[index].order, sentAt: entry.sentAt as string };
  });
  const immediate = parsePlainObject(object.immediate);
  assertExactKeys(immediate, ["sentAt"]);
  if (timeContextInstant(immediate.sentAt) === null) fail("explorer_context_invalid_envelope");
  const immediateSentAt = immediate.sentAt as string;
  const backAfterThirtyMinutes = parseBoolean(object.backAfterThirtyMinutes);
  if (backAfterThirtyMinutes !== explorerBackAfterThirtyMinutes(
    messages.length === 0 ? null : messages[messages.length - 1].sentAt, immediateSentAt)) fail("explorer_context_invalid_envelope");
  // Exactly the "not now" stops of the memory section, in order; none without a memory section.
  const expected = (memoryContext?.stops ?? []).filter(stop => stop.kind === "not_now").map(stop => stop.ref);
  if (object.setDown.length !== expected.length) fail("explorer_context_invalid_envelope");
  const setDown = [...object.setDown as unknown[]].map((candidate, index) => {
    const entry = parsePlainObject(candidate);
    assertExactKeys(entry, ["stopRef", "earlierDay"]);
    if (entry.stopRef !== expected[index] || !(entry.earlierDay === null || typeof entry.earlierDay === "boolean")) {
      fail("explorer_context_invalid_envelope");
    }
    return { stopRef: expected[index], earlierDay: entry.earlierDay as boolean | null };
  });
  return { version: EXPLORER_TIME_CONTEXT_VERSION, messages, immediate: { sentAt: immediateSentAt },
    backAfterThirtyMinutes, setDown };
}

function deepFreeze<T>(value: T): DeepReadonly<T> {
  if (value !== null && typeof value === "object" && !Object.isFrozen(value)) {
    for (const nested of Object.values(value as Record<string, unknown>)) {
      deepFreeze(nested);
    }
    Object.freeze(value);
  }
  return value as DeepReadonly<T>;
}

export function assembleExplorerSafeContext(
  input: unknown,
): ExplorerSafeContextAssembly {
  const envelope = parsePlainObject(input);
  assertExactKeys(envelope, TOP_LEVEL_KEYS, ["compassContext", "memoryContext", "timeContext"]);

  if (
    envelope.aiRole !== SOLMIND_AI_ROLES.VIRTUAL_GUIDE ||
    envelope.actorRoleContext !== "explorer" ||
    !isAiRoleAllowedInContext(
      envelope.aiRole as string,
      envelope.actorRoleContext as string,
    )
  ) {
    fail("explorer_context_invalid_role_alignment");
  }

  const contractVersion = parseText(
    envelope.contractVersion,
    EXPLORER_SAFE_CONTEXT_LIMITS.versionLabelCharacters,
  );
  const hasCompassContext = Object.prototype.hasOwnProperty.call(envelope, "compassContext");
  // Memory step 2: the memory section exists only under its own contract version, which also requires the Compass
  // section; under every other version the memory section is refused.
  const hasMemoryContext = Object.prototype.hasOwnProperty.call(envelope, "memoryContext");
  // Message times (item 2): the time section exists exactly under the two versions that end in "+time-v1". Both
  // require the Compass section and the time section; the second also requires the memory section. Every other
  // version that begins like a Compass version is refused, the two older ordinary-reply versions included.
  const hasTimeContext = Object.prototype.hasOwnProperty.call(envelope, "timeContext");
  const compassTimeVersion = contractVersion === EXPLORER_COMPASS_TIME_CONTEXT_CONTRACT_VERSION;
  const memoryTimeVersion = contractVersion === EXPLORER_MEMORY_TIME_CONTEXT_CONTRACT_VERSION;
  if (hasMemoryContext !== memoryTimeVersion ||
      hasCompassContext !== (compassTimeVersion || memoryTimeVersion) ||
      hasTimeContext !== (compassTimeVersion || memoryTimeVersion) ||
      (contractVersion.startsWith("wi007-v0.1+onboarding-fields-v2+compass-") &&
        !compassTimeVersion && !memoryTimeVersion)) {
    fail("explorer_context_invalid_envelope");
  }
  const binding = parseBinding(envelope.explorerBinding);
  const globalPolicy = parseVersionedText(
    envelope.globalPolicy,
    EXPLORER_SAFE_CONTEXT_LIMITS.policyTextCharacters,
  );
  const roleBehavior = parseVersionedText(
    envelope.roleBehavior,
    EXPLORER_SAFE_CONTEXT_LIMITS.roleBehaviorTextCharacters,
  );
  const crisisBehavior = parseVersionedText(
    envelope.crisisBehavior,
    EXPLORER_SAFE_CONTEXT_LIMITS.policyTextCharacters,
  );
  const methodologyContext = parseVersionedText(
    envelope.methodologyContext,
    EXPLORER_SAFE_CONTEXT_LIMITS.methodologyTextCharacters,
  );
  const sessionContext = parseSessionContext(envelope.sessionContext, binding);
  const approvedContinuity = parseContinuityCandidates(
    envelope.continuityCandidates,
    binding,
  );
  const currentSessionMessages = parseCurrentSessionMessages(
    envelope.currentSessionMessages,
    binding,
  );
  const compassContext = hasCompassContext ? parseCompassContext(envelope.compassContext, currentSessionMessages) : undefined;
  const immediateExplorerMessage = parseImmediateMessage(
    envelope.immediateExplorerMessage,
    binding,
    currentSessionMessages,
  );
  if (compassContext?.topics.some(topic => topic.id === immediateExplorerMessage.messageId) ||
      compassContext?.offers.some(offer => offer.id === immediateExplorerMessage.messageId)) fail("explorer_context_duplicate_source");
  const memoryContext = hasMemoryContext && compassContext !== undefined
    ? parseMemoryContext(envelope.memoryContext, currentSessionMessages, immediateExplorerMessage.messageId,
      new Set([...compassContext.topics.map(topic => topic.id), ...compassContext.points.map(point => point.id),
        ...compassContext.waypoints.map(waypoint => waypoint.id), ...compassContext.drafts.map(draft => draft.id),
        ...compassContext.offers.map(offer => offer.id)]))
    : undefined;
  const timeContext = hasTimeContext ? parseTimeContext(envelope.timeContext, currentSessionMessages, memoryContext) : undefined;
  const outputRequirements = parseOutputRequirements(envelope.outputRequirements);

  const context: ExplorerSafeContext = {
    contractVersion,
    aiRole: SOLMIND_AI_ROLES.VIRTUAL_GUIDE,
    actorRoleContext: "explorer",
    globalPolicy,
    roleBehavior,
    crisisBehavior,
    methodologyContext,
    sessionContext,
    approvedContinuity,
    // Serialized after approvedContinuity, before the history, only when supplied.
    ...(compassContext === undefined ? {} : { compassContext }),
    // Memory step 2: directly after the Compass section, only when supplied.
    ...(memoryContext === undefined ? {} : { memoryContext }),
    // Message times (item 2): directly after the memory section (or the Compass section), only when supplied.
    ...(timeContext === undefined ? {} : { timeContext }),
    currentSessionMessages,
    immediateExplorerMessage,
    outputRequirements,
  };
  deepFreeze(context);
  const serialized = JSON.stringify(context);
  if (
    new TextEncoder().encode(serialized).byteLength >
    EXPLORER_SAFE_CONTEXT_LIMITS.serializedUtf8Bytes
  ) {
    fail("explorer_context_collection_limit_exceeded");
  }
  return deepFreeze({ context, serialized });
}
