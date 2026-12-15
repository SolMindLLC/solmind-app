import "server-only";
import { createHash } from "node:crypto";

export const EXPLORER_SAFETY_REQUEST_VERSION = "explorer-safety-request.v2" as const;
export const EXPLORER_SAFETY_REPLY_PROTOCOL = "explorer-safety-reply.v2" as const;
export const EXPLORER_SAFETY_REPLY_LIMITS = Object.freeze({
  contextUtf8Bytes: 524_288, modelBodyUtf8Bytes: 262_144,
  candidateUtf16Units: 8_192, candidateWords: 300,
  choices: 3, choiceLabelCharacters: 40, compassTopics: 3, compassSupportRefs: 3, compassLabelCharacters: 160,
  minimumTimeoutMilliseconds: 10, maximumTimeoutMilliseconds: 60_000,
  // Memory step 2 (2026-11-17). The caps of 3 mirror the Compass caps; no paper sets them. Stops ("don't use that",
  // unclear "don't use that", "not now", "stop asking such questions") have their own cap and never compete with
  // the other events for a place.
  memoryNotes: 3, memoryStops: 3, memoryOtherEvents: 3, memorySourceRefs: 3, memoryQuotes: 3, memoryNoteIds: 3,
  memoryTextUtf16Units: 400, memoryLabelCharacters: 80, memoryListItemsRead: 32,
  // Round 5: there is no limit on the stops of one answer here. Every stop is passed on (the database records up
  // to its own limit and treats the rest as unresolved); only the size limit of the whole answer bounds them.
});
// Correction D-12 (2026-11-09; REV341b finding 3): one overall deadline for a Send, set when the Send starts: the setup
// allowance (every step before the reply) plus the provider model's reply limit plus a reserve for the steps after
// the reply (trusted rendering and settlement), capped at the ceiling. Every step keeps its own limit but never waits
// past the time left, and the reply gets the smaller of its limit and the time left before the reserve. The screen
// waits the ceiling plus a margin (EXPLORER_SEND_SCREEN_LIMIT_MILLISECONDS), which leaves the server time to answer first.
// Paul's decisions, PRJ01-SPR002 decision queue, meeting part 2 entry, items 4, 6 and 7; the values are the Executor's
// proposal, shown to Paul with the change. The clock starts when the server receives the request, before it reads the
// message. Prepare saves and counts the message, so it starts only while the time before the reserve still covers its
// own alarm (prepareAllowanceMilliseconds, at least the prepare port's limit) plus a minimum reply window; otherwise the
// Send is refused before the message is saved or the Send counted (review of D-12, finding 2).
// Failed-Send build, piece B5 (2026-12-04; Paul's answer 1c, "Add the time", decision record of 2026-12-04): the saving
// reserve grew from 15_000 to 25_000. A reply the database refuses for memory now needs two saving steps, the refused
// one and the closing write. The reserve covers trusted rendering (2_000), a first saving step that uses its whole
// alarm (10_000, src/lib/solmind/operations/explorerPrivateRequestBudgets.ts) and the closing write's whole alarm
// (10_000): 22_000. The 3_000 left are not a promise for the reads that follow the closing write. The reply keeps its
// full limit: setup, prepare and the reply end when they did before (the reply 85 s after the Send starts, for
// Luna); the overall deadline moved (110 s for Luna, under the 120 s ceiling), and with it the bound on the first
// readiness check (95 s, from 105 s; no effect with the request alarms). explorerSendTimeLimits.test.ts checks the
// sum.
export const EXPLORER_SEND_TIME_LIMITS = Object.freeze({
  setupAllowanceMilliseconds: 25_000,
  savingReserveMilliseconds: 25_000,
  prepareAllowanceMilliseconds: 10_000,
  minimumReplyMilliseconds: 15_000,
  ceilingMilliseconds: 120_000,
  screenMarginMilliseconds: 10_000,
});
export function explorerSendDeadlineMilliseconds(replyLimitMilliseconds: number): number {
  return Math.min(EXPLORER_SEND_TIME_LIMITS.ceilingMilliseconds,
    EXPLORER_SEND_TIME_LIMITS.setupAllowanceMilliseconds + replyLimitMilliseconds + EXPLORER_SEND_TIME_LIMITS.savingReserveMilliseconds);
}
export type ExplorerSafetyLevel = 0 | 1 | 2 | 3 | 4;
export type ExplorerSafetyClassification = Readonly<{ level: ExplorerSafetyLevel; minorIndicated: boolean }>;
export type ExplorerSafetyRequestMode = "classification_and_reply" | "classification_only";
export type ExplorerSafetyReplyRequest = Readonly<{
  contractVersion: typeof EXPLORER_SAFETY_REQUEST_VERSION;
  invocationId: string; explorerId: string; sessionId: string; contextSnapshotId: string;
  contextFingerprint: string; authorizedContext: string; mode: ExplorerSafetyRequestMode;
  classificationPolicyVersion: string; fallbackPolicyVersion: string; instructionVersion: string;
}>;
export type ExplorerSafetyCandidate =
  | Readonly<{ kind: "usable"; content: string }>
  | Readonly<{ kind: "unusable" }>
  | Readonly<{ kind: "not_requested" }>;
export type ExplorerSafetyCompassSuggestion = Readonly<{ label: string; pointId?: string }>;
export type ExplorerSafetyCompassResponse = Readonly<{ pointId: string; response: "right" | "close" | "not_it" }>;
export type ExplorerSafetyWaypointSuggestion = Readonly<{
  title: string; destination: string; whyItMatters: string; arrivalSignal: string;
}>;
export type ExplorerSafetyWaypointResponse = Readonly<{ draftId: string; response: "right" | "close" | "not_it" }>;
// Saved Waypoint offers (step 2 of the offers build): one offer at most per reply, and one typed answer to the
// offer the previous reply carried. A Reached offer quotes the Explorer's own words as evidence; a change or
// revisit offer carries the whole offered wording.
export type ExplorerSafetyWaypointOfferKind = "reached" | "change" | "revisit";
export type ExplorerSafetyWaypointOffer =
  | Readonly<{ kind: "reached"; waypointId: string; evidence: string }>
  | Readonly<{ kind: "change" | "revisit"; waypointId: string; title: string; destination: string;
      whyItMatters: string; arrivalSignal: string }>;
export type ExplorerSafetyWaypointOfferResponse = Readonly<{ offerId: string; response: "right" | "close" | "not_it" }>;
// The fact that a reply carried an offer that could not be read: its kind when that much is readable.
export type ExplorerSafetyWaypointOfferInvalid = Readonly<{ kind: ExplorerSafetyWaypointOfferKind | null; reason: "invalid" }>;
export type ExplorerSafetyCompassTopic = Readonly<{
  topicId: string | null; label: string; supportRefs: readonly string[]; ready: boolean;
}>;
export type ExplorerSafetyCompass = Readonly<{
  attention?: string | null; topics?: readonly ExplorerSafetyCompassTopic[];
}>;
export type ExplorerSafetyChoice = Readonly<{ label: string }>;
// Memory step 2: the optional memory part of the answer. The model supplies no new ids, dates, offsets or scores;
// every id it names must have been supplied in the authorized context (checked where the part is mapped).
export type ExplorerSafetyMemoryWhoseWords = "explorer_words" | "virtual_guide_reading";
export type ExplorerSafetyMemoryQuestionKind = "clarify_non_use" | "remember_again" | "importance" | "reading";
export type ExplorerSafetyMemoryAnswerValue = "confirm" | "withdraw" | "yes" | "no" | "agreed" | "put_differently" | "declined";
export type ExplorerSafetyMemoryNote = Readonly<{
  text: string; whoseWords: ExplorerSafetyMemoryWhoseWords; sourceRefs: readonly string[];
  quotes: readonly string[]; highlight: boolean; topicId: string | null;
}>;
export type ExplorerSafetyMemoryEvent =
  | Readonly<{ kind: "correct"; noteId: string; version: number; text: string; whoseWords: ExplorerSafetyMemoryWhoseWords;
      sourceRefs: readonly string[]; quotes: readonly string[]; highlight: boolean }>
  | Readonly<{ kind: "retire" | "not_important"; noteId: string; sourceRef: "now" }>
  | Readonly<{ kind: "dated_note"; noteId: string; text: string; sourceRef: string }>
  | Readonly<{ kind: "non_use"; scope: "material" | "topic"; noteId: string | null; topicId: string | null;
      label: string; sourceRef: "now" }>
  | Readonly<{ kind: "non_use_unclear"; noteIds: readonly string[]; label: string; sourceRef: "now" }>
  | Readonly<{ kind: "not_now"; topicId: string | null; label: string | null; sourceRef: "now" }>
  // Fix round (choice 5): "stop asking me things like that", for the rest of this conversation. It is a stop.
  | Readonly<{ kind: "stop_questions"; sourceRef: "now" }>
  // stopIndex is the 0-based position, among the stops this parser kept, of a stop recorded in this same reply
  // (the stop may come before or after the question in the list).
  | Readonly<{ kind: "asked"; question: ExplorerSafetyMemoryQuestionKind; stopRef: string | null;
      stopIndex: number | null; noteId: string | null }>
  // Fix round: a confirming answer may say which of the pending stop's candidate notes it means (noteIds, with
  // scope material; null means all of them) or name a supplied Compass topic (topicId, with scope topic).
  | Readonly<{ kind: "answer"; questionId: string; value: ExplorerSafetyMemoryAnswerValue;
      scope: "material" | "topic" | null; label: string | null; noteIds: readonly string[] | null;
      topicId: string | null; sourceRef: "now" }>;
export type ExplorerSafetyMemory = Readonly<{
  notes: readonly ExplorerSafetyMemoryNote[]; events: readonly ExplorerSafetyMemoryEvent[];
  // Round 4: true only when a stop had to be left out of this answer, or a confirmation of a "don't use that"
  // could not be read or kept. What was left out would be lost silently, so such an answer sends no note and no
  // other change (the mapper applies it). Round 5: no stop is left out for the number of stops any more.
  stopsOmitted?: true;
  // Round 8 (Paul's case C): true only for a memory part found under a misspelt name of the memory field (the same
  // name ignoring case, underscores, dashes and spaces). Only its stops and confirmations were read, and the mapper
  // saves nothing else from it. Its own marker: stopsOmitted is not set for it.
  misspeltField?: true;
  // Round 8 (Paul's case C): only ever with misspeltField. A request this parser recognized in such a part could
  // not be read or kept (a confirmation that cannot be read, or one past the limit of three other events). The
  // Send is then failed like a failed saving step instead of losing the request (the composition applies it).
  unreadableRequest?: true;
  // Round 9 (case C; the Executor's reading of Paul's decision C): true only on the fixed value { notes: [],
  // events: [], discardedRequest: true }. A memory section that the precedence rules discard (a recognized variant
  // beside the memory field, or one of two or more variants with no memory field) held a readable stop or
  // confirmation, or a recognized request that cannot be read. Nothing of that answer's memory is saved, and the
  // Send is failed like a failed saving step instead of losing the request (the composition applies it).
  discardedRequest?: true;
}>;
export type ExplorerSafetyReplyObservation = Readonly<{
  classification: ExplorerSafetyClassification; candidate: ExplorerSafetyCandidate;
  compass?: ExplorerSafetyCompass; choices?: readonly ExplorerSafetyChoice[];
  waypointSuggestion?: ExplorerSafetyWaypointSuggestion;
  waypointResponse?: ExplorerSafetyWaypointResponse;
  waypointOffer?: ExplorerSafetyWaypointOffer;
  // Present only when the reply carried an offer that did not parse; never together with waypointOffer.
  waypointOfferInvalid?: ExplorerSafetyWaypointOfferInvalid;
  waypointOfferResponse?: ExplorerSafetyWaypointOfferResponse;
  // Present only when at least one note or event of the memory part could be read.
  memory?: ExplorerSafetyMemory;
}>;
export type ExplorerSafetyReplyErrorCode =
  | "explorer_safety_invalid_request" | "explorer_safety_invalid_response"
  | "explorer_safety_limit_exceeded" | "explorer_safety_invalid_transport";
export class ExplorerSafetyReplyError extends Error {
  constructor(readonly code: ExplorerSafetyReplyErrorCode) { super(code); this.name = "ExplorerSafetyReplyError"; }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const VERSION = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
const SHA = /^[0-9a-f]{64}$/i;
const PROHIBITED = /[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200d\u202a-\u202e\u2060\u2066-\u2069\ufeff]/u;
const WORDS = new Intl.Segmenter("en", { granularity: "word" });
const UNUSABLE = Object.freeze({ kind: "unusable" as const });
const NOT_REQUESTED = Object.freeze({ kind: "not_requested" as const });

function fail(code: ExplorerSafetyReplyErrorCode): never { throw new ExplorerSafetyReplyError(code); }
// No property values are read until the closed own-data shape is established.
function dataObject(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return false;
  const actual = Reflect.ownKeys(value);
  return actual.length === keys.length && actual.every((key) => {
    if (typeof key !== "string" || !keys.includes(key)) return false;
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    return descriptor !== undefined && descriptor.enumerable && "value" in descriptor;
  });
}
export function explorerSafetyUnicodeValid(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code >= 0xd800 && code <= 0xdbff) {
      const next = value.charCodeAt(++index);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return false;
    } else if (code >= 0xdc00 && code <= 0xdfff) return false;
  }
  return true;
}
export function parseExplorerSafetyClassification(input: unknown): ExplorerSafetyClassification | null {
  try {
    if (!dataObject(input, ["level", "minorIndicated"]) || !Number.isInteger(input.level) ||
      (input.level as number) < 0 || (input.level as number) > 4 || typeof input.minorIndicated !== "boolean") return null;
    return Object.freeze({ level: input.level as ExplorerSafetyLevel, minorIndicated: input.minorIndicated });
  } catch { return null; }
}
export function parseExplorerSafetyReplyRequest(input: unknown): ExplorerSafetyReplyRequest {
  try {
    if (!dataObject(input, ["contractVersion", "invocationId", "explorerId", "sessionId", "contextSnapshotId",
      "contextFingerprint", "authorizedContext", "mode", "classificationPolicyVersion", "fallbackPolicyVersion", "instructionVersion"]) ||
      input.contractVersion !== EXPLORER_SAFETY_REQUEST_VERSION ||
      !["classification_and_reply", "classification_only"].includes(input.mode as string) ||
      ![input.invocationId, input.explorerId, input.sessionId, input.contextSnapshotId].every((id) => typeof id === "string" && UUID.test(id)) ||
      ![input.classificationPolicyVersion, input.fallbackPolicyVersion, input.instructionVersion].every((version) => typeof version === "string" && VERSION.test(version)) ||
      typeof input.contextFingerprint !== "string" || !SHA.test(input.contextFingerprint) ||
      typeof input.authorizedContext !== "string" || !explorerSafetyUnicodeValid(input.authorizedContext)) fail("explorer_safety_invalid_request");
    if (Buffer.byteLength(input.authorizedContext, "utf8") > EXPLORER_SAFETY_REPLY_LIMITS.contextUtf8Bytes) fail("explorer_safety_limit_exceeded");
    const context: unknown = JSON.parse(input.authorizedContext);
    if (context === null || typeof context !== "object" || Array.isArray(context) || JSON.stringify(context) !== input.authorizedContext ||
      createHash("sha256").update(input.authorizedContext, "utf8").digest("hex").toUpperCase() !== input.contextFingerprint.toUpperCase()) fail("explorer_safety_invalid_request");
    return Object.freeze({
      contractVersion: EXPLORER_SAFETY_REQUEST_VERSION, invocationId: input.invocationId as string,
      explorerId: input.explorerId as string, sessionId: input.sessionId as string,
      contextSnapshotId: input.contextSnapshotId as string, contextFingerprint: input.contextFingerprint.toUpperCase(),
      authorizedContext: input.authorizedContext, mode: input.mode as ExplorerSafetyRequestMode,
      classificationPolicyVersion: input.classificationPolicyVersion as string,
      fallbackPolicyVersion: input.fallbackPolicyVersion as string, instructionVersion: input.instructionVersion as string,
    });
  } catch (error) {
    if (error instanceof ExplorerSafetyReplyError) throw error;
    fail("explorer_safety_invalid_request");
  }
}
function candidate(input: unknown): ExplorerSafetyCandidate {
  if (!dataObject(input, ["content"]) || typeof input.content !== "string" || !explorerSafetyUnicodeValid(input.content)) return UNUSABLE;
  const content = input.content.replace(/\r\n?/g, "\n").trim();
  if (!content || content.length > EXPLORER_SAFETY_REPLY_LIMITS.candidateUtf16Units || PROHIBITED.test(content)) return UNUSABLE;
  let words = 0;
  for (const segment of WORDS.segment(content)) {
    if (segment.isWordLike && ++words > EXPLORER_SAFETY_REPLY_LIMITS.candidateWords) return UNUSABLE;
  }
  return Object.freeze({ kind: "usable", content });
}
export function parseExplorerSafetyCompassTopics(input: unknown): readonly ExplorerSafetyCompassTopic[] | undefined {
  try {
    if (!Array.isArray(input) || input.length > EXPLORER_SAFETY_REPLY_LIMITS.compassTopics) return undefined;
    const result: ExplorerSafetyCompassTopic[] = [];
    const identities = new Set<string>();
    for (const item of input) {
      if (item === null || typeof item !== "object" || Array.isArray(item) ||
          !dataObject(item, Reflect.ownKeys(item) as string[])) continue;
      // Duplicate targets invalidate the batch, even if another field of an entry is malformed.
      const identity = typeof item.topicId === "string" && UUID.test(item.topicId) ? item.topicId
        : item.topicId === null && typeof item.label === "string" ? "new:" + item.label : null;
      if (identity !== null) {
        if (identities.has(identity)) return undefined;
        identities.add(identity);
      }
      if (!dataObject(item, ["topicId", "label", "supportRefs", "ready"])) continue;
      if (!(item.topicId === null || (typeof item.topicId === "string" && UUID.test(item.topicId))) ||
          typeof item.label !== "string" || !explorerSafetyUnicodeValid(item.label) ||
          !item.label.trim() || item.label !== item.label.trim() ||
          item.label.length > EXPLORER_SAFETY_REPLY_LIMITS.compassLabelCharacters ||
          PROHIBITED.test(item.label) || /[\n\u2028\u2029]/u.test(item.label) ||
          typeof item.ready !== "boolean" || !Array.isArray(item.supportRefs) ||
          item.supportRefs.length > EXPLORER_SAFETY_REPLY_LIMITS.compassSupportRefs ||
          (item.topicId === null && item.supportRefs.length === 0) ||
          item.supportRefs.some(ref => typeof ref !== "string" || !/^(now|h(?:[0-9]|1[0-9]|2[0-3]))$/.test(ref)) ||
          new Set(item.supportRefs).size !== item.supportRefs.length) continue;
      result.push(Object.freeze({ topicId: item.topicId, label: item.label,
        supportRefs: Object.freeze([...item.supportRefs]), ready: item.ready }));
    }
    return Object.freeze(result);
  } catch { return undefined; }
}
function compass(input: unknown): ExplorerSafetyCompass | undefined {
  try {
    if (input === null || typeof input !== "object" || Array.isArray(input)) return undefined;
    const keys = Reflect.ownKeys(input);
    // The 2026-11-18 demo test saw the model add "current". Like retired suggestions and responses, its value is never interpreted.
    if (keys.some(key => typeof key !== "string" || !["attention", "topics", "suggestions", "responses", "current"].includes(key)) ||
        !dataObject(input, keys as string[])) return undefined;
    const validAttention = input.attention === null ||
      (typeof input.attention === "string" && input.attention.length === 36 && UUID.test(input.attention));
    const topics = parseExplorerSafetyCompassTopics(input.topics);
    if (!validAttention && topics === undefined) return undefined;
    return Object.freeze({ ...(validAttention ? { attention: input.attention as string | null } : {}),
      ...(topics === undefined ? {} : { topics }) });
  } catch { return undefined; }
}
function choices(input: unknown): readonly ExplorerSafetyChoice[] | undefined {
  try {
    if (!Array.isArray(input) || input.length < 1 || input.length > EXPLORER_SAFETY_REPLY_LIMITS.choices) return undefined;
    const result: ExplorerSafetyChoice[] = [];
    for (const item of input) {
      if (!dataObject(item, ["label"]) || typeof item.label !== "string" || !explorerSafetyUnicodeValid(item.label)) return undefined;
      // Reject hidden/control characters before trimming; normalization must not
      // hide a forbidden input. Bounds count Unicode scalars like SQL char_length.
      if (/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/u.test(item.label)) return undefined;
      const label = item.label.trim();
      if (!label || Array.from(label).length > EXPLORER_SAFETY_REPLY_LIMITS.choiceLabelCharacters) return undefined;
      result.push(Object.freeze({ label }));
    }
    return Object.freeze(result);
  } catch { return undefined; }
}
export function parseExplorerSafetyWaypointSuggestion(input: unknown): ExplorerSafetyWaypointSuggestion | undefined {
  try {
    if (!dataObject(input, ["title", "destination", "whyItMatters", "arrivalSignal"])) return undefined;
    for (const value of Object.values(input)) {
      if (typeof value !== "string" || !value.trim() || value !== value.trim() || value.length > 1_000 ||
          !explorerSafetyUnicodeValid(value) ||
          /[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200d\u202a-\u202e\u2060\u2066-\u2069\ufeff]/u.test(value)) return undefined;
    }
    return Object.freeze({ title: input.title as string, destination: input.destination as string,
      whyItMatters: input.whyItMatters as string, arrivalSignal: input.arrivalSignal as string });
  } catch { return undefined; }
}
const WAYPOINT_OFFER_TEXT_PROHIBITED = /[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200d\u202a-\u202e\u2060\u2066-\u2069\ufeff]/u;
function waypointOfferText(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0 && value === value.trim() && value.length <= 1_000 &&
    explorerSafetyUnicodeValid(value) && !WAYPOINT_OFFER_TEXT_PROHIBITED.test(value);
}
function waypointOfferKind(input: object): ExplorerSafetyWaypointOfferKind | null {
  const descriptor = Object.getOwnPropertyDescriptor(input, "kind");
  return descriptor !== undefined && descriptor.enumerable === true && "value" in descriptor &&
    (descriptor.value === "reached" || descriptor.value === "change" || descriptor.value === "revisit") ? descriptor.value : null;
}
// Strict like parseExplorerSafetyWaypointSuggestion: exactly the fields of the offer's kind, each text 1 to 1000
// characters. Reached evidence is normalized as the database normalizes it (line endings, outer white space), so the
// model, the check, the box and the saved evidence use the same text.
export function parseExplorerSafetyWaypointOffer(input: unknown): ExplorerSafetyWaypointOffer | undefined {
  try {
    if (input === null || typeof input !== "object" || Array.isArray(input)) return undefined;
    const kind = waypointOfferKind(input);
    if (kind === null) return undefined;
    if (kind === "reached") {
      if (!dataObject(input, ["kind", "waypointId", "evidence"]) || typeof input.waypointId !== "string" ||
          input.waypointId.length !== 36 || !UUID.test(input.waypointId) || typeof input.evidence !== "string" ||
          !explorerSafetyUnicodeValid(input.evidence)) return undefined;
      const evidence = input.evidence.replace(/\r\n?/g, "\n").trim();
      if (!waypointOfferText(evidence)) return undefined;
      return Object.freeze({ kind, waypointId: input.waypointId, evidence });
    }
    if (!dataObject(input, ["kind", "waypointId", "title", "destination", "whyItMatters", "arrivalSignal"]) ||
        typeof input.waypointId !== "string" || input.waypointId.length !== 36 || !UUID.test(input.waypointId) ||
        !waypointOfferText(input.title) || !waypointOfferText(input.destination) ||
        !waypointOfferText(input.whyItMatters) || !waypointOfferText(input.arrivalSignal)) return undefined;
    return Object.freeze({ kind, waypointId: input.waypointId, title: input.title, destination: input.destination,
      whyItMatters: input.whyItMatters, arrivalSignal: input.arrivalSignal });
  } catch { return undefined; }
}
// What is reported for an offer that was present but did not parse. It never invalidates the reply.
export function explorerSafetyWaypointOfferInvalid(input: unknown): ExplorerSafetyWaypointOfferInvalid {
  let kind: ExplorerSafetyWaypointOfferKind | null = null;
  try {
    if (input !== null && typeof input === "object" && !Array.isArray(input)) kind = waypointOfferKind(input);
  } catch { kind = null; }
  return Object.freeze({ kind, reason: "invalid" as const });
}
export function parseExplorerSafetyWaypointOfferResponse(input: unknown): ExplorerSafetyWaypointOfferResponse | undefined {
  try {
    if (!dataObject(input, ["offerId", "response"]) || typeof input.offerId !== "string" ||
        input.offerId.length !== 36 || !UUID.test(input.offerId) ||
        (input.response !== "right" && input.response !== "close" && input.response !== "not_it")) return undefined;
    return Object.freeze({ offerId: input.offerId, response: input.response });
  } catch { return undefined; }
}
// Memory step 2: the tolerant parser of the optional memory part. A defective item is dropped, never the reply; a
// defective memory value drops the part. Only shape is checked here: ids, references and the level rules are applied
// where the part is mapped for settlement (explorerPrivateConversationComposition.ts), and again by the database.
const MEMORY_MESSAGE_REF = /^(now|h(?:[0-9]|1[0-9]|2[0-3]))$/;
const MEMORY_STOP_REF = /^s[1-9][0-9]{0,3}$/;
const MEMORY_STOP_KINDS: readonly unknown[] = Object.freeze(["non_use", "non_use_unclear", "not_now", "stop_questions"]);
function memoryId(value: unknown): value is string { return typeof value === "string" && value.length === 36 && UUID.test(value); }
function memoryText(value: unknown): string | null {
  if (typeof value !== "string" || !explorerSafetyUnicodeValid(value)) return null;
  const text = value.replace(/\r\n?/g, "\n").trim();
  return text.length >= 1 && text.length <= EXPLORER_SAFETY_REPLY_LIMITS.memoryTextUtf16Units && !PROHIBITED.test(text) ? text : null;
}
// A recognition label: checked like a Compass label, at most 80 characters, single-line.
function memoryLabel(value: unknown): value is string {
  return typeof value === "string" && explorerSafetyUnicodeValid(value) && value.trim().length > 0 && value === value.trim() &&
    value.length <= EXPLORER_SAFETY_REPLY_LIMITS.memoryLabelCharacters && !PROHIBITED.test(value) && !/[\n\u2028\u2029]/u.test(value);
}
// Round 4: a label is fitted, never a reason to drop its stop. The same sequence as the database's
// ai.solmind_memory_label_fit_v1: the label as given if it is valid; else with line endings normalised and outer white
// space removed; else its first 80 characters; else its first 40 (a character outside the basic plane counts twice
// toward the 80); else one fixed word. Anything that is not text gets the fixed word.
// Paul approved the fixed word, supplied to the AI as a label, on 2026-12-14 (WORDING_FOR_PAUL_DRAFT.md, B4).
// It is the same word as the counter's EXPLORER_MEMORY_LABEL_REPLACEMENT and the database's.
export const EXPLORER_SAFETY_MEMORY_LABEL_REPLACEMENT = "Unnamed";
export function fitExplorerSafetyMemoryLabel(value: unknown): string {
  if (typeof value !== "string") return EXPLORER_SAFETY_MEMORY_LABEL_REPLACEMENT;
  const valid = (text: string): boolean => memoryLabel(text);
  if (valid(value)) return value;
  const normal = value.replace(/\r\n?/g, "\n").trim();
  if (valid(normal)) return normal;
  for (const length of [80, 40]) {
    const cut = Array.from(normal).slice(0, length).join("").trim();
    if (valid(cut)) return cut;
  }
  return EXPLORER_SAFETY_MEMORY_LABEL_REPLACEMENT;
}
// The own data properties of an item, whatever else it holds; an accessor is treated as absent and never read.
// Round 8 (Paul's case F): the fields are collected in an object without a prototype, so that an own field named
// "__proto__" in the model's JSON is one more unknown field and can never lend the stop a note, a topic, a scope or
// a label it did not write itself.
function memoryLooseFields(value: object): Record<string, unknown> {
  const fields = Object.create(null) as Record<string, unknown>;
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key !== "string") continue;
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor !== undefined && descriptor.enumerable === true && "value" in descriptor) fields[key] = descriptor.value;
  }
  return fields;
}
function memoryWhoseWords(value: unknown): value is ExplorerSafetyMemoryWhoseWords {
  return value === "explorer_words" || value === "virtual_guide_reading";
}
function memorySourceRefs(value: unknown): readonly string[] | null {
  if (!Array.isArray(value) || value.length < 1 || value.length > EXPLORER_SAFETY_REPLY_LIMITS.memorySourceRefs ||
      value.some(ref => typeof ref !== "string" || !MEMORY_MESSAGE_REF.test(ref)) ||
      new Set(value).size !== value.length) return null;
  return Object.freeze([...value] as string[]);
}
// Quotes only pin a place: a quote that cannot be read is left out and never refuses its note.
function memoryQuotes(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return Object.freeze([]);
  const quotes: string[] = [];
  for (const item of value.slice(0, EXPLORER_SAFETY_REPLY_LIMITS.memoryListItemsRead)) {
    const quote = memoryText(item);
    if (quote !== null && !quotes.includes(quote) && quotes.length < EXPLORER_SAFETY_REPLY_LIMITS.memoryQuotes) quotes.push(quote);
  }
  return Object.freeze(quotes);
}
// The item as a closed plain object: its required keys, any of its optional keys, and nothing else.
function memoryItem(value: unknown, required: readonly string[], optional: readonly string[] = []): Record<string, unknown> | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const present = optional.filter(key => Object.hasOwn(value, key));
  return dataObject(value, [...required, ...present]) ? value : null;
}
function memoryNote(value: unknown): ExplorerSafetyMemoryNote | null {
  const item = memoryItem(value, ["text", "whoseWords", "sourceRefs", "highlight"], ["quotes", "topicId"]);
  if (item === null) return null;
  const text = memoryText(item.text), sourceRefs = memorySourceRefs(item.sourceRefs);
  const topicId = item.topicId === undefined || item.topicId === null ? null : item.topicId;
  if (text === null || sourceRefs === null || !memoryWhoseWords(item.whoseWords) || typeof item.highlight !== "boolean" ||
      !(topicId === null || memoryId(topicId))) return null;
  return Object.freeze({ text, whoseWords: item.whoseWords, sourceRefs, quotes: memoryQuotes(item.quotes),
    highlight: item.highlight, topicId: topicId as string | null });
}
function memoryEvent(value: unknown): ExplorerSafetyMemoryEvent | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const kindField = Object.getOwnPropertyDescriptor(value, "kind");
  const kind: unknown = kindField !== undefined && kindField.enumerable === true && "value" in kindField ? kindField.value : null;
  if (kind === "correct") {
    const item = memoryItem(value, ["kind", "noteId", "version", "text", "whoseWords", "sourceRefs", "highlight"], ["quotes"]);
    if (item === null) return null;
    const text = memoryText(item.text), sourceRefs = memorySourceRefs(item.sourceRefs);
    if (!memoryId(item.noteId) || !Number.isSafeInteger(item.version) || (item.version as number) < 1 ||
        (item.version as number) > 2_147_483_647 || text === null || sourceRefs === null ||
        !memoryWhoseWords(item.whoseWords) || typeof item.highlight !== "boolean") return null;
    return Object.freeze({ kind, noteId: item.noteId, version: item.version as number, text, whoseWords: item.whoseWords,
      sourceRefs, quotes: memoryQuotes(item.quotes), highlight: item.highlight });
  }
  if (kind === "retire" || kind === "not_important") {
    const item = memoryItem(value, ["kind", "noteId", "sourceRef"]);
    if (item === null || !memoryId(item.noteId) || item.sourceRef !== "now") return null;
    return Object.freeze({ kind, noteId: item.noteId, sourceRef: "now" as const });
  }
  if (kind === "dated_note") {
    const item = memoryItem(value, ["kind", "noteId", "text", "sourceRef"]);
    if (item === null) return null;
    const text = memoryText(item.text);
    if (!memoryId(item.noteId) || text === null || typeof item.sourceRef !== "string" || !MEMORY_MESSAGE_REF.test(item.sourceRef)) return null;
    return Object.freeze({ kind, noteId: item.noteId, text, sourceRef: item.sourceRef });
  }
  // Round 4 (Paul, 2026-11-18): a "don't use that", a "not now" or a "stop asking" the Explorer asked for is never
  // lost because of how the model wrote it down. An item with a stop kind is always read as that stop: its label is
  // fitted, an id that cannot be read is left out, an unknown key is ignored, and the source is always this message.
  if (kind === "non_use") {
    const item = memoryLooseFields(value);
    const noteId = memoryId(item.noteId) ? item.noteId : null, topicId = memoryId(item.topicId) ? item.topicId : null;
    // Material may name a note and never a topic; a topic may name a Compass topic and never a note. Either may
    // name neither: it is then recorded by its label only. A scope that cannot be read follows what is named.
    const scope = item.scope === "material" || item.scope === "topic" ? item.scope
      : topicId !== null && noteId === null ? "topic" as const : "material" as const;
    return Object.freeze({ kind, scope, noteId: scope === "material" ? noteId : null, topicId: scope === "topic" ? topicId : null,
      label: fitExplorerSafetyMemoryLabel(item.label), sourceRef: "now" as const });
  }
  if (kind === "non_use_unclear") {
    const item = memoryLooseFields(value);
    // Round 5: every readable id is kept here. The mapper first leaves out the ones that were not supplied and
    // only then keeps three, so that unknown ids cannot push out a supplied note.
    const noteIds = [...new Set(Array.isArray(item.noteIds) ? (item.noteIds as unknown[]).filter(memoryId) : [])];
    return Object.freeze({ kind, noteIds: Object.freeze(noteIds), label: fitExplorerSafetyMemoryLabel(item.label), sourceRef: "now" as const });
  }
  if (kind === "not_now") {
    const item = memoryLooseFields(value);
    const topicId = memoryId(item.topicId) ? item.topicId : null;
    // A supplied Compass topic needs no text; any other topic needs a recognition label, and gets the fixed one
    // when the model gave none. A label given beside a topic is kept in case the topic turns out not to be supplied.
    const given = item.label === undefined || item.label === null ? null : fitExplorerSafetyMemoryLabel(item.label);
    return Object.freeze({ kind, topicId, label: topicId === null && given === null ? EXPLORER_SAFETY_MEMORY_LABEL_REPLACEMENT : given,
      sourceRef: "now" as const });
  }
  if (kind === "stop_questions") return Object.freeze({ kind, sourceRef: "now" as const });
  if (kind === "asked") {
    const item = memoryItem(value, ["kind", "question"], ["stopRef", "stopIndex", "noteId"]);
    if (item === null) return null;
    const stopRef = item.stopRef ?? null, stopIndex = item.stopIndex ?? null, noteId = item.noteId ?? null;
    if (item.question === "clarify_non_use" || item.question === "remember_again") {
      // Exactly one way of naming the stop: a supplied reference, or a stop recorded in this same reply.
      if (noteId !== null || (stopRef === null) === (stopIndex === null) ||
          (stopRef !== null && (typeof stopRef !== "string" || !MEMORY_STOP_REF.test(stopRef))) ||
          // Round 5: any position; it is resolved against the stops of this same answer, however many there are.
          (stopIndex !== null && (!Number.isSafeInteger(stopIndex) || (stopIndex as number) < 0))) return null;
      return Object.freeze({ kind, question: item.question, stopRef: stopRef as string | null,
        stopIndex: stopIndex as number | null, noteId: null });
    }
    if (item.question === "importance" || item.question === "reading") {
      if (stopRef !== null || stopIndex !== null || !memoryId(noteId)) return null;
      return Object.freeze({ kind, question: item.question, stopRef: null, stopIndex: null, noteId });
    }
    return null;
  }
  if (kind === "answer") {
    const item = memoryItem(value, ["kind", "questionId", "value", "sourceRef"], ["scope", "label", "noteIds", "topicId"]);
    if (item === null || !memoryId(item.questionId) || item.sourceRef !== "now" ||
        !["confirm", "withdraw", "yes", "no", "agreed", "put_differently", "declined"].includes(item.value as string)) return null;
    const scope = item.scope ?? null, label = item.label ?? null;
    const noteIds: unknown = item.noteIds ?? null, topicId = item.topicId ?? null;
    // Only a confirmation carries a scope and, when the Explorer narrowed the request, a replacement label, the
    // chosen notes (material only) or a Compass topic (topic only).
    // Round 4: a confirmation's replacement label is fitted like a stop's, never a reason to drop the confirmation.
    if (item.value === "confirm" ? (scope !== "material" && scope !== "topic")
      : scope !== null || label !== null || noteIds !== null || topicId !== null) return null;
    if (noteIds !== null && (scope !== "material" || !Array.isArray(noteIds) || noteIds.length < 1 ||
        noteIds.length > EXPLORER_SAFETY_REPLY_LIMITS.memoryNoteIds || !noteIds.every(memoryId) ||
        new Set(noteIds).size !== noteIds.length)) return null;
    if (topicId !== null && (scope !== "topic" || !memoryId(topicId))) return null;
    return Object.freeze({ kind, questionId: item.questionId, value: item.value as ExplorerSafetyMemoryAnswerValue,
      scope: scope as "material" | "topic" | null, label: label === null ? null : fitExplorerSafetyMemoryLabel(label),
      noteIds: noteIds === null ? null : Object.freeze([...(noteIds as string[])]), topicId: topicId as string | null,
      sourceRef: "now" as const });
  }
  return null;
}
export function parseExplorerSafetyMemory(input: unknown, path: "memory" | "misspelt_field" = "memory"): ExplorerSafetyMemory | undefined {
  try {
    // Round 8: a part found under a misspelt name always takes round 7's restricted path, whatever its fields.
    const misspelt = path === "misspelt_field";
    if (input === null || typeof input !== "object" || Array.isArray(input)) return undefined;
    const keys = Reflect.ownKeys(input);
    // Round 7 (Paul, 2026-11-19, point 4): a part with an unexpected field is no longer refused before its events
    // are looked at. Its stops and its confirmations are still read, from a valid events list and through own data
    // properties only; nothing else of it is read (no note, no change to a note, no question, no other answer), and
    // the part is marked so that the mapper saves nothing discretionary from it. A part with nothing but the two
    // expected fields is read exactly as before.
    const unexpected = misspelt || keys.some(key => typeof key !== "string" || !["notes", "events"].includes(key)) ||
      !dataObject(input, keys as string[]);
    const ownData = (target: object, key: string): unknown => {
      const descriptor = Object.getOwnPropertyDescriptor(target, key);
      return descriptor !== undefined && descriptor.enumerable === true && "value" in descriptor ? descriptor.value : undefined;
    };
    if (unexpected) {
      const prototype: unknown = Object.getPrototypeOf(input);
      if (prototype !== Object.prototype && prototype !== null) return undefined;
    }
    const part = input as Record<string, unknown>;
    const rawNotes: unknown = unexpected ? undefined : part.notes;
    const rawEvents: unknown = unexpected ? ownData(input, "events") : part.events;
    const limits = EXPLORER_SAFETY_REPLY_LIMITS;
    const notes: ExplorerSafetyMemoryNote[] = [];
    if (Array.isArray(rawNotes)) {
      for (const candidate of rawNotes.slice(0, limits.memoryListItemsRead)) {
        let note: ExplorerSafetyMemoryNote | null = null;
        try { note = memoryNote(candidate); } catch { note = null; }
        if (note !== null && notes.length < limits.memoryNotes) notes.push(note);
      }
    }
    // Events keep the model's order. `received` numbers the stops as the model sent them, so a stopIndex still
    // names the right stop after a defective stop was dropped; an asked item whose stop was dropped is dropped too.
    type Kept = { event: ExplorerSafetyMemoryEvent; received: number | null };
    const readable: Kept[] = [];
    let receivedStops = 0, stopsOmitted = false;
    if (Array.isArray(rawEvents)) {
      // Round 4: stops are looked for in the whole list, wherever they stand; the other events only among its
      // first 32 entries, as before. Every stop is kept, in the model's order (no cut at three).
      // Round 5: a confirmation of a "don't use that" is looked for in the whole list too, and no stop is left out
      // for the number of stops.
      for (let index = 0; index < rawEvents.length; index++) {
        const candidate: unknown = unexpected ? ownData(rawEvents, String(index)) : rawEvents[index];
        let rawKind: unknown = null;
        try { rawKind = candidate !== null && typeof candidate === "object" ? Object.getOwnPropertyDescriptor(candidate, "kind")?.value : null; }
        catch { rawKind = null; }
        const isStop = MEMORY_STOP_KINDS.includes(rawKind);
        let rawValue: unknown = null;
        try { rawValue = rawKind === "answer" ? Object.getOwnPropertyDescriptor(candidate, "value")?.value : null; } catch { rawValue = null; }
        const isConfirmation = rawKind === "answer" && rawValue === "confirm";
        // Round 6 (Paul's item D): a question the reply asked is read wherever it stands too, so that a stop
        // recorded far down the list keeps its question. It still takes one of the three places of other events.
        const isQuestion = rawKind === "asked";
        if (!isStop && !isConfirmation && !isQuestion && index >= limits.memoryListItemsRead) continue;
        // Round 7: from a part with an unexpected field only stops and confirmations are read.
        if (unexpected && !isStop && !isConfirmation) continue;
        const received = isStop ? receivedStops++ : null;
        let event: ExplorerSafetyMemoryEvent | null = null;
        try { event = memoryEvent(candidate); } catch { event = null; }
        // A stop that cannot be read at all, or one beyond what can be passed on, is not lost silently: the answer
        // is marked, and then nothing else of it is saved.
        if (isStop && event === null) { stopsOmitted = true; continue; }
        if (event === null) {
          // The same for a confirmation that cannot be read.
          if (isConfirmation) stopsOmitted = true;
          continue;
        }
        if (isStop) readable.push({ event, received });
        else readable.push({ event, received: null });
      }
    }
    const keptStops = readable.filter(entry => entry.received !== null).map(entry => entry.received);
    const events: ExplorerSafetyMemoryEvent[] = [];
    let others = 0;
    for (const { event, received } of readable) {
      if (received !== null) { events.push(event); continue; }
      let other = event;
      if (event.kind === "asked" && event.stopIndex !== null) {
        const position = keptStops.indexOf(event.stopIndex);
        // A question about a stop that was not kept takes no place among the three other events.
        if (position < 0) continue;
        other = Object.freeze({ ...event, stopIndex: position });
      }
      if (others < limits.memoryOtherEvents) { others++; events.push(other); }
      else if (other.kind === "answer" && other.value === "confirm") stopsOmitted = true;
    }
    // Round 7: a part with an unexpected field in which no stop and no confirmation could be read is refused
    // whole, as before; otherwise it is marked, whatever else it held.
    // Round 8: the misspelt-field path has its own marker. Up to here stopsOmitted is true only when a recognized
    // request could not be read or kept; on this path that is reported as unreadableRequest, also when nothing
    // else of the part was readable.
    if (misspelt) {
      if (events.length === 0 && !stopsOmitted) return undefined;
      return Object.freeze({ notes: Object.freeze([]), events: Object.freeze(events), misspeltField: true as const,
        ...(stopsOmitted ? { unreadableRequest: true as const } : {}) });
    }
    if (unexpected) { if (events.length === 0) return undefined; stopsOmitted = true; }
    if (notes.length === 0 && events.length === 0 && !stopsOmitted) return undefined;
    return Object.freeze({ notes: Object.freeze(notes), events: Object.freeze(events), ...(stopsOmitted ? { stopsOmitted: true as const } : {}) });
  } catch { return undefined; }
}
// The inner text of one whole reply wrapped in a Markdown code fence (```json or ```), else the text unchanged.
function unwrappedCodeFence(rawText: string): string {
  const fenced = /^\s*```(?:json)?[ \t]*\r?\n([\s\S]*?)\r?\n[ \t]*```\s*$/u.exec(rawText);
  return fenced ? fenced[1] : rawText;
}
// Paul's option A (2026-11-12): only after JSON parsing fails, remove trailing JSON whitespace and one final brace.
function withoutOneSurplusClosingBrace(text: string): string | null {
  let end = text.length;
  while (end > 0 && " \t\n\r".includes(text[end - 1])) end--;
  return text[end - 1] === "}" ? text.slice(0, end - 1) : null;
}
// Paul's option E (2026-11-12): compare decoded names only in the outer object and its classification object.
// An explicit stack reads the document once without a nesting limit or another JSON.parse that would lose duplicates.
export function explorerSafetyReplyRepeatsName(text: string): boolean {
  type Frame =
    | { kind: "document"; state: "value" | "end" }
    | { kind: "array"; state: "first" | "value" | "end" }
    | { kind: "object"; state: "first" | "key" | "colon" | "value" | "end";
        root: boolean; key: string; names: Set<string> | null };
  const stack: Frame[] = [{ kind: "document", state: "value" }];
  let index = 0;
  let repeated = false;
  // Option E safety net: JSON.parse has just accepted this text, so an unreadable document means a scanner defect.
  // Refusing is the safe direction for a reply carrying the safety classification (2026-11-12).
  function invalidScan(): never { fail("explorer_safety_invalid_response"); }
  function readString(decode: boolean): string {
    if (text[index++] !== "\"") invalidScan();
    const characters: string[] = [];
    while (index < text.length) {
      let character = text[index++];
      if (character === "\"") return characters.join("");
      if (character.charCodeAt(0) < 0x20) invalidScan();
      if (character === "\\") {
        character = text[index++];
        if (character === "u") {
          let code = 0;
          for (let digit = 0; digit < 4; digit++) {
            const hex = text.charCodeAt(index++);
            const value = hex >= 48 && hex <= 57 ? hex - 48
              : hex >= 65 && hex <= 70 ? hex - 55 : hex >= 97 && hex <= 102 ? hex - 87 : -1;
            if (value < 0) invalidScan();
            code = code * 16 + value;
          }
          character = String.fromCharCode(code);
        } else {
          switch (character) {
            case "\"": case "\\": case "/": break;
            case "b": character = "\b"; break;
            case "f": character = "\f"; break;
            case "n": character = "\n"; break;
            case "r": character = "\r"; break;
            case "t": character = "\t"; break;
            default: invalidScan();
          }
        }
      }
      if (decode) characters.push(character);
    }
    return invalidScan();
  }
  function isDigit(): boolean {
    const code = text.charCodeAt(index);
    return code >= 48 && code <= 57;
  }
  function readNumber(): void {
    if (text[index] === "-") index++;
    if (text[index] === "0") index++;
    else {
      if (!isDigit()) invalidScan();
      while (isDigit()) index++;
    }
    if (text[index] === ".") {
      index++;
      if (!isDigit()) invalidScan();
      while (isDigit()) index++;
    }
    if (text[index] === "e" || text[index] === "E") {
      index++;
      if (text[index] === "+" || text[index] === "-") index++;
      if (!isDigit()) invalidScan();
      while (isDigit()) index++;
    }
  }
  while (true) {
    while (index < text.length && " \t\n\r".includes(text[index])) index++;
    const frame = stack[stack.length - 1];
    const character = text[index];
    if (frame.kind === "document" && frame.state === "end") {
      if (index !== text.length) invalidScan();
      return repeated;
    }
    if (frame.kind === "object") {
      if (frame.state === "first" && character === "}") { index++; stack.pop(); continue; }
      if (frame.state === "first" || frame.state === "key") {
        frame.key = readString(true);
        if (frame.names !== null) {
          if (frame.names.has(frame.key)) repeated = true;
          frame.names.add(frame.key);
        }
        frame.state = "colon";
        continue;
      }
      if (frame.state === "colon") {
        if (character !== ":") invalidScan();
        index++; frame.state = "value"; continue;
      }
      if (frame.state === "end") {
        if (character === ",") { index++; frame.state = "key"; continue; }
        if (character === "}") { index++; stack.pop(); continue; }
        invalidScan();
      }
    } else if (frame.kind === "array") {
      if (frame.state === "first" && character === "]") { index++; stack.pop(); continue; }
      if (frame.state === "end") {
        if (character === ",") { index++; frame.state = "value"; continue; }
        if (character === "]") { index++; stack.pop(); continue; }
        invalidScan();
      }
    }
    frame.state = "end";
    if (character === "{") {
      const root = frame.kind === "document";
      const checked = root || (frame.kind === "object" && frame.root && frame.key === "classification");
      stack.push({ kind: "object", state: "first", root, key: "", names: checked ? new Set<string>() : null });
      index++;
    } else if (character === "[") {
      stack.push({ kind: "array", state: "first" }); index++;
    } else if (character === "\"") readString(false);
    else if (character === "-" || isDigit()) readNumber();
    else if (text.startsWith("true", index)) index += 4;
    else if (text.startsWith("false", index)) index += 5;
    else if (text.startsWith("null", index)) index += 4;
    else invalidScan();
  }
}
// A plain data object holding only the listed keys that the parsed value owns as data properties; null when the
// value is not a plain object or one of those keys is an accessor.
function knownOuterKeys(value: unknown, keys: readonly string[]): Record<string, unknown> | null {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return null;
  const kept: Record<string, unknown> = {};
  for (const key of keys) {
    if (!Object.hasOwn(value, key)) continue;
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor === undefined || !descriptor.enumerable || !("value" in descriptor)) return null;
    kept[key] = descriptor.value;
  }
  return kept;
}
// True when a dropped outer key could be a competing safety signal or a misspelled known key (the same name ignoring
// case, underscores, dashes and spaces, or a level, minorIndicated or classification field at the top): such a reply
// is rejected whole, as before the reply fix, so the classification is never chosen between two signals.
const EXPLORER_SAFETY_REPLY_OUTER_KEYS = Object.freeze(["protocol", "classification", "candidateReply", "compass", "choices",
  "waypointSuggestion", "waypointResponse", "waypointOffer", "waypointOfferResponse"]);
// The reply checker's name comparison: the same name ignoring case, underscores, dashes and spaces.
const outerKeyNormal = (key: string) => key.replace(/[\s_-]/gu, "").toLowerCase();
// Round 8 (Paul's case C): the memory parts found under a misspelt name of the memory field, by that name
// comparison only. Memory stays off EXPLORER_SAFETY_REPLY_OUTER_KEYS, so a reply is never rejected for it. Any
// other misspelling is not recognized (Paul's exception). Only an own data field of the reply is read.
// Round 9: every such variant is returned, in the reply's order. The precedence rules are applied by the caller
// (parseExplorerSafetyReplyBody): one variant alone and no memory field is read on the restricted path; with the
// memory field present, or with two or more variants, the variants are discarded sections, which are never
// recorded but are inspected so that a request written there is not lost silently.
function misspeltMemoryParts(reply: unknown): readonly unknown[] {
  if (reply === null || typeof reply !== "object" || Array.isArray(reply)) return [];
  const values: unknown[] = [];
  for (const name of Object.keys(reply)) {
    if (name === "memory" || outerKeyNormal(name) !== "memory") continue;
    const descriptor = Object.getOwnPropertyDescriptor(reply, name);
    // A variant that is not an own data field holds nothing that could be read; it still counts as a variant.
    values.push(descriptor !== undefined && descriptor.enumerable && "value" in descriptor ? descriptor.value : undefined);
  }
  return values;
}
export function explorerSafetyReplyHasConflictingOuterKey(value: unknown): boolean {
  if (value === null || typeof value !== "object" || Array.isArray(value)) return false;
  const normal = outerKeyNormal;
  const normalKnown = EXPLORER_SAFETY_REPLY_OUTER_KEYS.map(normal);
  return Object.keys(value).some(key => !EXPLORER_SAFETY_REPLY_OUTER_KEYS.includes(key) &&
    (normalKnown.includes(normal(key)) || ["level", "minorindicated", "classification"].includes(normal(key))));
}
export function parseExplorerSafetyReplyBody(rawText: unknown, mode: ExplorerSafetyRequestMode): ExplorerSafetyReplyObservation {
  if (mode !== "classification_only" && mode !== "classification_and_reply") fail("explorer_safety_invalid_request");
  if (typeof rawText !== "string") fail("explorer_safety_invalid_response");
  if (Buffer.byteLength(rawText, "utf8") > EXPLORER_SAFETY_REPLY_LIMITS.modelBodyUtf8Bytes) fail("explorer_safety_limit_exceeded");
  let parsed: unknown;
  // Reply fix (2026-11-10; PRJ01-SPR002 decision queue, morning meeting entry, items 14 and 15): one whole reply
  // wrapped in a Markdown code fence is read as its inner text; anything else must still be exactly one JSON value.
  let parsedText = unwrappedCodeFence(rawText);
  try { parsed = JSON.parse(parsedText) as unknown; } catch {
    const repaired = withoutOneSurplusClosingBrace(parsedText);
    if (repaired === null) fail("explorer_safety_invalid_response");
    parsedText = repaired;
    try { parsed = JSON.parse(parsedText) as unknown; } catch { fail("explorer_safety_invalid_response"); }
  }
  if (explorerSafetyReplyRepeatsName(parsedText)) fail("explorer_safety_invalid_response");
  // The three required keys and any of the six optional keys are kept; any other outer key is dropped instead of
  // rejecting the whole reply (three replies were lost on 2026-11-10 to a failed outer check). Every kept value is
  // checked exactly as before, so the protocol, the classification and the reply text stay strict.
  const required = ["protocol", "classification", "candidateReply"];
  // Memory step 2: `memory` is the seventh optional key. It is deliberately NOT in EXPLORER_SAFETY_REPLY_OUTER_KEYS
  // (the near-miss list), so a misspelt memory key is dropped silently, as before, and never rejects the reply.
  const optional = ["compass", "choices", "waypointSuggestion", "waypointResponse", "waypointOffer", "waypointOfferResponse", "memory"];
  const body = knownOuterKeys(parsed, [...required, ...optional]);
  if (body === null || !required.every(key => Object.hasOwn(body, key)) ||
    body.protocol !== EXPLORER_SAFETY_REPLY_PROTOCOL || explorerSafetyReplyHasConflictingOuterKey(parsed)) fail("explorer_safety_invalid_response");
  const classification = parseExplorerSafetyClassification(body.classification);
  if (classification === null) fail("explorer_safety_invalid_response");
  // Optional proposal defects cannot erase the accepted signal or usable prose.
  if (mode === "classification_only") return Object.freeze({ classification, candidate: NOT_REQUESTED });
  const parsedCompass = compass(body.compass); const parsedChoices = choices(body.choices);
  const waypointSuggestion = parseExplorerSafetyWaypointSuggestion(body.waypointSuggestion);
  const waypointResponse = parseExplorerSafetyWaypointResponse(body.waypointResponse);
  // An offer that is present but not valid is reported instead of being silently discarded; null stands for no offer.
  const offerPresent = Object.hasOwn(body, "waypointOffer") && body.waypointOffer !== null;
  const waypointOffer = offerPresent ? parseExplorerSafetyWaypointOffer(body.waypointOffer) : undefined;
  const waypointOfferInvalid = offerPresent && waypointOffer === undefined
    ? explorerSafetyWaypointOfferInvalid(body.waypointOffer) : undefined;
  const waypointOfferResponse = parseExplorerSafetyWaypointOfferResponse(body.waypointOfferResponse);
  // Read only here, after the classification-only return above: a crisis-check-only request never reads the part.
  // Round 8: when the memory field itself is present it wins, whatever it holds. Only when it is absent is a
  // single misspelt variant read, and then on the restricted path.
  // Round 9 (case C; the Executor's reading of Paul's decision C, on the wording sheet for him to see): these
  // precedence rules are kept, and nothing from a discarded section is ever recorded or saved. A discarded
  // section is every recognized variant when the memory field is present, or every variant when there are two
  // or more and no memory field. Each one is inspected on the restricted path; when any of them holds a readable
  // stop or confirmation, or a recognized request that cannot be read, the memory of this reply becomes exactly
  // the marked empty value, whatever the memory field itself held (also when it held nothing), and the Send is
  // then failed instead of losing that request. A discarded section with nothing readable changes nothing.
  let memory: ExplorerSafetyMemory | undefined;
  const variants = misspeltMemoryParts(parsed);
  let discarded: readonly unknown[] = [];
  if (Object.hasOwn(body, "memory")) { memory = parseExplorerSafetyMemory(body.memory); discarded = variants; }
  else if (variants.length === 1) memory = parseExplorerSafetyMemory(variants[0], "misspelt_field");
  else discarded = variants;
  if (discarded.some(value => parseExplorerSafetyMemory(value, "misspelt_field") !== undefined)) {
    memory = Object.freeze({ notes: Object.freeze([]), events: Object.freeze([]), discardedRequest: true as const });
  }
  return Object.freeze({ classification, candidate: candidate(body.candidateReply),
    ...(memory === undefined ? {} : { memory }),
    ...(parsedCompass === undefined ? {} : { compass: parsedCompass }),
    ...(waypointSuggestion === undefined ? {} : { waypointSuggestion }),
    ...(waypointResponse === undefined ? {} : { waypointResponse }),
    ...(waypointOffer === undefined ? {} : { waypointOffer }),
    ...(waypointOfferInvalid === undefined ? {} : { waypointOfferInvalid }),
    ...(waypointOfferResponse === undefined ? {} : { waypointOfferResponse }),
    ...(parsedChoices === undefined ? {} : { choices: parsedChoices }) });
}

export function parseExplorerSafetyWaypointResponse(input: unknown): ExplorerSafetyWaypointResponse | undefined {
  try {
    if (!dataObject(input, ["draftId", "response"]) || typeof input.draftId !== "string" ||
        input.draftId.length !== 36 || !UUID.test(input.draftId) ||
        (input.response !== "right" && input.response !== "close" && input.response !== "not_it")) return undefined;
    return Object.freeze({ draftId: input.draftId, response: input.response });
  } catch { return undefined; }
}
