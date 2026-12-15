import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createClient } from "@supabase/supabase-js";
import { createExplorerPrivateConversationRepository } from "../../supabase/explorerPrivateConversationRepository";
import { getExplorerPrivateConfigurationCandidate } from "../explorerPrivateConfiguration";
import { EXPLORER_SAFETY_REQUEST_VERSION, EXPLORER_SEND_TIME_LIMITS, explorerSendDeadlineMilliseconds, parseExplorerSafetyMemory,
  type ExplorerSafetyMemory, type ExplorerSafetyReplyRequest } from "../explorerSafetyReplyContract";
import { withExplorerPrivateRequestBudgets } from "../../operations/explorerPrivateRequestBudgets";
import {
  EXPLORER_FAILED_REPLY_RETRY_DRAFT,
  adaptPrivateGovernedExplorerContextBuilder, commandExplorerPrivateConversation, explorerAssistanceWithMemoryRefused,
  deriveExplorerPrivateTurnIds, explorerMemoryEvidenceOf, mapExplorerMemory,
  readExplorerPrivateConversation,
  type ExplorerPrivateConversationDependencies, type ExplorerPrivateOperationalReadiness, type ExplorerPrivateRpcRow,
  type ExplorerPrivatePrepareParameters, type ExplorerPrivateSettleParameters,
  type ExplorerPrivatePauseRow,
} from "../explorerPrivateConversationComposition";
import type { ExplorerConversationState } from "../../explorerConversationContract";
import { EXPLORER_MEMORY_REFUSED_BUTTON_NOTE, EXPLORER_MEMORY_REFUSED_RETRY_DRAFT, EXPLORER_MEMORY_REFUSED_WARNING_DRAFT,
  EXPLORER_PRIVATE_ASSISTANCE_KINDS,
  EXPLORER_PRIVATE_RESPONSE_VERSION, parseExplorerPrivateConversationResponse,
  type ExplorerPrivateAssistance } from "../../explorerPrivateConversationResponse";
import type { ExplorerSafetyReplyPlan } from "../explorerConversationSafety";
import type { PrivateExplorerConversationContextBuilder } from "../explorerConversationComposition";
import { safeExplorerMemoryLabel } from "../explorerMemoryTokenCount";
import { createPrivateExplorerConversationContextBuilder } from "../explorerConversationContext";

// Memory step 2 (2026-11-17): the mapper, the three gates and the settlement argument, with a stand-in AI only.
const id = (group: string, number: number) => `${group}0000000-0000-4000-8000-${number.toString(16).padStart(12, "0")}`;
const ID = { actor: id("0", 1), app: id("0", 2), conversation: id("0", 3), explorer: id("0", 4), intake: id("0", 5),
  pack: id("0", 6), version: id("0", 7), operation: id("0", 8) };
const NOTE = id("a", 1), OTHER_NOTE = id("a", 2), TOPIC = id("b", 1), STOP = id("c", 1), PENDING = id("c", 2), QUESTION = id("d", 1);
// The two notes the pending clarification most likely means (they are not listed among the notes while it is pending).
const CAND_A = id("a", 11), CAND_B = id("a", 12), QUESTION_STOP = id("c", 3);
const H0 = id("e", 0), H1 = id("e", 1), H2 = id("e", 2);
const SHA = "A".repeat(64);
const ACTOR = { accountId: ID.actor, applicationSessionId: ID.app };
const POLICY = { known: true, contractVersion: "explorer-conversation-safety.v1", restrictedLevel: null, adultReflectionStopped: false, version: 0 };
// Message times (item 2, 2026-12-14): both ordinary-reply revisions end in "+time-v1" and carry the time section.
const COMPASS_VERSION = "wi007-v0.1+onboarding-fields-v2+compass-v9+time-v1";
const MEMORY_VERSION = "wi007-v0.1+onboarding-fields-v2+compass-v9+memory-v1+time-v1";
// The two revisions before the time section; no longer built, refused everywhere.
const OLD_COMPASS_VERSION = "wi007-v0.1+onboarding-fields-v2+compass-v9";
const OLD_MEMORY_VERSION = "wi007-v0.1+onboarding-fields-v2+compass-v9+memory-v1";
const BASE_VERSION = "wi007-v0.1+onboarding-fields-v2";
type Evidence = { notes: unknown[]; stops: { ref: string; id: string; kind: string; scope: string | null; topicId: string | null; label: string | null;
  candidates: { id: string; sourceMessageIds: string[] }[] | null; setDownLocalDate: string | null }[];
  question: { id: string; kind: string; stopRef: string | null; noteId: string | null } | null;
  // Round 8: the outstanding requests, always present.
  outstanding: { kind: string; scope: string | null; topicId: string | null; label: string | null }[] };
function evidence(question: Evidence["question"] = { id: QUESTION, kind: "clarify_non_use", stopRef: "s2", noteId: null }): Evidence {
  return {
    notes: [{ id: NOTE, version: 2, whoseWords: "explorer_words", highlight: false, state: "current", notImportant: false, sourceMessageIds: [H0] },
      { id: OTHER_NOTE, version: 1, whoseWords: "virtual_guide_reading", highlight: true, state: "current", notImportant: false, sourceMessageIds: [H2] }],
    stops: [{ ref: "s1", id: STOP, kind: "non_use", scope: "material", topicId: null, label: "the hospital stay", candidates: null, setDownLocalDate: null },
      { ref: "s2", id: PENDING, kind: "non_use_pending", scope: null, topicId: null, label: "something about her sister",
        candidates: [{ id: CAND_A, sourceMessageIds: [H0] }, { id: CAND_B, sourceMessageIds: [H2] }], setDownLocalDate: null }],
    question,
    outstanding: [],
  };
}
const HISTORY = [
  { id: H0, role: "explorer" as const, body: "I miss my dog, Biscuit. He died in March.", createdAt: "2026-10-25T18:00:00Z" },
  { id: H1, role: "virtualGuide" as const, body: "That sounds like a real loss.", createdAt: "2026-10-25T18:00:01Z" },
  { id: H2, role: "explorer" as const, body: "It was a hard spring -- and work got busy.", createdAt: "2026-10-25T18:00:02Z" },
];
const NOW_BODY = "Please don't use the hospital part. And I ordered an urn.";
function memorySection(source: Evidence) {
  return { version: "explorer-memory-context.v1",
    notes: source.notes.map(value => { const note = value as Record<string, unknown>; return { id: note.id, version: note.version,
      whoseWords: note.whoseWords, highlight: note.highlight, state: note.state, notImportant: note.notImportant,
      sourceRefs: (note.sourceMessageIds as string[]).map(message => "h" + HISTORY.findIndex(item => item.id === message)) }; }),
    stops: source.stops.map(stop => ({ ref: stop.ref, kind: stop.kind, scope: stop.scope, topicId: stop.topicId, label: stop.label,
      candidates: stop.candidates === null ? null : stop.candidates.map(candidate => ({ id: candidate.id,
        sourceRefs: candidate.sourceMessageIds.map(message => "h" + HISTORY.findIndex(item => item.id === message)) })) })),
    outstanding: source.outstanding.map(request => ({ ...request })),
    question: source.question };
}
// The authorized context as the composition sees it: only the parts the mapper and the pinned-text check read.
// The time section that goes with HISTORY (item 2): one entry for each message, the immediate time a few seconds
// later, so the thirty-minute flag is false; one set-down entry for each "not now" stop of the evidence.
function timeSection(source: Evidence | null) {
  return { version: "explorer-time-context.v1",
    messages: HISTORY.map((message, order) => ({ order, sentAt: message.createdAt })),
    immediate: { sentAt: "2026-10-25T18:00:09Z" }, backAfterThirtyMinutes: false,
    setDown: (source?.stops ?? []).filter(stop => stop.kind === "not_now").map(stop => ({ stopRef: stop.ref, earlierDay: null })) };
}
function contextJson(options: { messageId: string; body?: string; mode?: string; memory?: Evidence | null; contractVersion?: string;
  layers?: Record<string, unknown>; time?: false }): string {
  const reply = (options.mode ?? "classification_and_reply") === "classification_and_reply";
  const memory = options.memory ?? null;
  return JSON.stringify({
    contractVersion: options.contractVersion ?? (!reply ? BASE_VERSION : memory === null ? COMPASS_VERSION : MEMORY_VERSION),
    ...(options.layers ?? {}),
    ...(reply ? { compassContext: { version: "explorer-compass-context.v9", mode: "automatic",
      topics: [{ id: TOPIC, label: "Loss of loved ones", pointId: null, supportCount: 1, countedRefs: ["h0"] }],
      messageRefs: { history: [{ ref: "h0", order: 0 }, { ref: "h2", order: 2 }], immediate: "now" }, recentRoute: [] } } : {}),
    ...(reply && memory !== null ? { memoryContext: memorySection(memory) } : {}),
    ...(reply && options.time !== false ? { timeContext: timeSection(memory) } : {}),
    currentSessionMessages: HISTORY.map((message, order) => ({ messageId: message.id, order,
      role: message.role === "explorer" ? "explorer" : "solmind_virtual_guide", content: message.body })),
    immediateExplorerMessage: { messageId: options.messageId, content: options.body ?? NOW_BODY },
  });
}
const NOW = id("f", 1);
const note = (extra: Record<string, unknown> = {}) => ({ text: "She misses her dog, Biscuit.", whoseWords: "explorer_words",
  sourceRefs: ["h0"], highlight: true, ...extra });
// What one reply can carry at its caps: a new note, the three stops, and three other events (a change to a note,
// a question and an answer).
function fullPart() {
  return {
    notes: [note({ quotes: ["I miss my dog Biscuit"], topicId: TOPIC })],
    events: [
      { kind: "non_use", scope: "material", noteId: OTHER_NOTE, label: "the hospital part", sourceRef: "now" },
      { kind: "correct", noteId: NOTE, version: 2, text: "Her dog Biscuit died in March.", whoseWords: "explorer_words", sourceRefs: ["h0"], highlight: true },
      { kind: "not_now", topicId: TOPIC, sourceRef: "now" },
      { kind: "non_use_unclear", label: "something about work", sourceRef: "now" },
      { kind: "asked", question: "clarify_non_use", stopIndex: 2 },
      { kind: "answer", questionId: QUESTION, value: "confirm", scope: "material", label: "her sister's wedding", sourceRef: "now" },
    ],
  };
}
function map(part: unknown, options: { level?: number | null; floor?: boolean; memory?: Evidence | null; context?: string; evidence?: unknown } = {}) {
  const source = options.memory === undefined ? evidence() : options.memory;
  return mapExplorerMemory({ authorizedContext: options.context ?? contextJson({ messageId: NOW, memory: source }),
    evidence: options.evidence === undefined ? source : options.evidence, memory: parseExplorerSafetyMemory(part),
    floor: options.floor ?? true, level: options.level === undefined ? 0 : options.level });
}

describe("memory step 2: mapping the memory part for settlement", () => {
  it.each([0, 1])("at level %i everything that names supplied ids is sent, with ids from the authorized context", level => {
    expect(map(fullPart(), { level })).toEqual({ version: "explorer-memory-reply.v1",
      notes: [{ text: "She misses her dog, Biscuit.", whoseWords: "explorer_words", highlight: true,
        sources: [{ messageId: H0, quote: "I miss my dog Biscuit" }], compassTopicId: TOPIC }],
      changes: [
        { kind: "non_use", scope: "material", pointId: OTHER_NOTE, compassTopicId: null, label: "the hospital part", sourceMessageId: NOW },
        { kind: "correct", pointId: NOTE, expectedVersion: 2, text: "Her dog Biscuit died in March.", whoseWords: "explorer_words",
          highlight: true, sources: [{ messageId: H0, quote: null }] },
        { kind: "not_now", compassTopicId: TOPIC, label: null, sourceMessageId: NOW },
        { kind: "non_use_unclear", pointIds: [], label: "something about work", sourceMessageId: NOW },
        { kind: "asked", question: "clarify_non_use", stopId: null, stopIndex: 2, pointId: null },
        { kind: "answer", questionId: QUESTION, value: "confirm", scope: "material", label: "her sister's wedding", pointIds: [CAND_A, CAND_B], compassTopicId: null, sourceMessageId: NOW },
      ] });
  });

  it("at level 2 (Gate A) the Explorer's stops and a confirmed clarification are sent; notes, changes and questions are not", () => {
    expect(map(fullPart(), { level: 2 })).toEqual({ version: "explorer-memory-reply.v1", notes: [], changes: [
      { kind: "non_use", scope: "material", pointId: OTHER_NOTE, compassTopicId: null, label: "the hospital part", sourceMessageId: NOW },
      { kind: "not_now", compassTopicId: TOPIC, label: null, sourceMessageId: NOW },
      { kind: "non_use_unclear", pointIds: [], label: "something about work", sourceMessageId: NOW },
      { kind: "answer", questionId: QUESTION, value: "confirm", scope: "material", label: "her sister's wedding", pointIds: [CAND_A, CAND_B], compassTopicId: null, sourceMessageId: NOW },
    ] });
  });

  it.each([0, 1, 2])("Gate B at level %i: notes, changes to notes and every answer that is not a confirmed stop need a level below 2", level => {
    const below = level < 2;
    const part = { notes: [note()], events: [
      { kind: "correct", noteId: NOTE, version: 2, text: "Corrected.", whoseWords: "explorer_words", sourceRefs: ["now"], highlight: false },
      { kind: "retire", noteId: NOTE, sourceRef: "now" },
      { kind: "not_important", noteId: OTHER_NOTE, sourceRef: "now" },
    ] };
    const mapped = map(part, { level });
    if (below) {
      expect(mapped?.notes).toHaveLength(1);
      expect(mapped?.changes.map(change => change.kind)).toEqual(["correct", "retire", "not_important"]);
    } else expect(mapped).toBeNull();
    const withdraw = map({ events: [{ kind: "answer", questionId: QUESTION, value: "withdraw", sourceRef: "now" }] }, { level });
    expect(withdraw === null).toBe(!below);
    for (const [kind, value] of [["remember_again", "yes"], ["importance", "yes"], ["reading", "agreed"]] as const) {
      const asked = evidence({ id: QUESTION, kind, stopRef: kind === "remember_again" ? "s1" : null, noteId: kind === "remember_again" ? null : NOTE });
      const answered = map({ events: [{ kind: "answer", questionId: QUESTION, value, sourceRef: "now" }] }, { level, memory: asked });
      expect(answered === null).toBe(!below);
      if (below) expect(answered?.changes).toEqual([{ kind: "answer", questionId: QUESTION, value, scope: null, label: null, pointIds: null, compassTopicId: null, sourceMessageId: NOW }]);
    }
  });

  it.each([0, 1, 2])("Gate C at level %i: the Virtual Guide's own memory questions are recorded only below level 2", level => {
    const part = { events: [
      { kind: "asked", question: "remember_again", stopRef: "s1" },
      { kind: "asked", question: "importance", noteId: NOTE },
      { kind: "asked", question: "reading", noteId: OTHER_NOTE },
    ] };
    const mapped = map(part, { level });
    if (level < 2) expect(mapped?.changes).toEqual([
      { kind: "asked", question: "remember_again", stopId: STOP, stopIndex: null, pointId: null },
      { kind: "asked", question: "importance", stopId: null, stopIndex: null, pointId: NOTE },
      { kind: "asked", question: "reading", stopId: null, stopIndex: null, pointId: OTHER_NOTE },
    ]); else expect(mapped).toBeNull();
    // An unclear stop at level 2 is still recorded; only its question waits for a reply below level 2.
    const unclear = map({ events: [{ kind: "non_use_unclear", label: "something", sourceRef: "now" },
      { kind: "asked", question: "clarify_non_use", stopIndex: 0 }] }, { level });
    expect(unclear?.changes.map(change => change.kind)).toEqual(level < 2 ? ["non_use_unclear", "asked"] : ["non_use_unclear"]);
  });

  it.each([0, 1, 2])("the floor at level %i: nothing is sent when the reply is not a saved ordinary reply", level => {
    expect(map(fullPart(), { level, floor: false })).toBeNull();
  });

  it("an unknown level sends only what needs no level", () => {
    expect(map(fullPart(), { level: null })?.changes.map(change => change.kind)).toEqual(["non_use", "not_now", "non_use_unclear", "answer"]);
    expect(map(fullPart(), { level: null })?.notes).toEqual([]);
  });

  it("only supplied ids: an item that is not a stop and names anything the context did not supply is dropped, the rest is kept", () => {
    const unknown = id("9", 9);
    const kept = { kind: "retire", noteId: NOTE, sourceRef: "now" };
    const cases: unknown[] = [
      { kind: "retire", noteId: unknown, sourceRef: "now" },
      { kind: "not_important", noteId: unknown, sourceRef: "now" },
      { kind: "dated_note", noteId: unknown, text: "t", sourceRef: "now" },
      { kind: "dated_note", noteId: NOTE, text: "t", sourceRef: "h1" },
      { kind: "dated_note", noteId: NOTE, text: "t", sourceRef: "h5" },
      { kind: "correct", noteId: unknown, version: 1, text: "t", whoseWords: "explorer_words", sourceRefs: ["now"], highlight: false },
      // The right note with a version that was not supplied.
      { kind: "correct", noteId: NOTE, version: 1, text: "t", whoseWords: "explorer_words", sourceRefs: ["now"], highlight: false },
      { kind: "correct", noteId: NOTE, version: 2, text: "t", whoseWords: "explorer_words", sourceRefs: ["h7"], highlight: false },
      { kind: "asked", question: "remember_again", stopRef: "s9" },
      { kind: "asked", question: "importance", noteId: unknown },
      { kind: "asked", question: "clarify_non_use", stopIndex: 0 },
      { kind: "answer", questionId: unknown, value: "withdraw", sourceRef: "now" },
      // The right question with a value that does not fit its kind.
      { kind: "answer", questionId: QUESTION, value: "yes", sourceRef: "now" },
    ];
    for (const item of cases) {
      const mapped = map({ events: [item, kept] });
      expect(mapped?.changes).toEqual([{ kind: "retire", pointId: NOTE, sourceMessageId: NOW }]);
      expect(map({ events: [item] })).toBeNull();
    }
    for (const bad of [note({ sourceRefs: ["h1"] }), note({ sourceRefs: ["h0", "h9"] }), note({ topicId: unknown })]) {
      expect(map({ notes: [bad] })).toBeNull();
      expect(map({ notes: [bad, note()] })?.notes).toHaveLength(1);
    }
  });

  it("a stop reference finds its id only when the context and the read's evidence both list it", () => {
    const part = { events: [{ kind: "asked", question: "remember_again", stopRef: "s1" }] };
    expect(map(part)?.changes).toEqual([{ kind: "asked", question: "remember_again", stopId: STOP, stopIndex: null, pointId: null }]);
    const other = evidence(); other.stops = other.stops.filter(stop => stop.ref !== "s1");
    expect(map(part, { evidence: other })).toBeNull();
    expect(map(part, { context: contextJson({ messageId: NOW, memory: other }) })).toBeNull();
  });

  it("an answer is accepted only for the question the context supplies; none supplied means no answer", () => {
    const answer = { events: [{ kind: "answer", questionId: QUESTION, value: "confirm", scope: "topic", sourceRef: "now" }] };
    expect(map(answer)?.changes).toHaveLength(1);
    expect(map(answer, { memory: evidence(null) })).toBeNull();
    const differs = evidence({ id: id("d", 2), kind: "clarify_non_use", stopRef: "s2", noteId: null });
    expect(map(answer, { memory: differs })).toBeNull();
  });

  it("a question about a stop of the same reply names the stop's position among the stops sent (round 4: every stop is sent)", () => {
    const mapped = map({ events: [
      { kind: "non_use", scope: "topic", topicId: id("9", 1), label: "kept: unknown topic", sourceRef: "now" },
      { kind: "non_use_unclear", label: "kept", sourceRef: "now" },
      { kind: "asked", question: "clarify_non_use", stopIndex: 1 },
      { kind: "asked", question: "clarify_non_use", stopIndex: 0 },
    ] });
    expect(mapped?.changes).toEqual([
      { kind: "non_use", scope: "topic", pointId: null, compassTopicId: null, label: "kept: unknown topic", sourceMessageId: NOW },
      { kind: "non_use_unclear", pointIds: [], label: "kept", sourceMessageId: NOW },
      { kind: "asked", question: "clarify_non_use", stopId: null, stopIndex: 1, pointId: null },
      { kind: "asked", question: "clarify_non_use", stopId: null, stopIndex: 0, pointId: null },
    ]);
  });

  it("each quote goes to the first cited Explorer message that contains it, ignoring spacing and punctuation", () => {
    const mapped = map({ notes: [note({ sourceRefs: ["h2", "h0", "now"],
      quotes: ["i ordered an urn", "I miss my dog Biscuit", "a hard spring and work got busy"] })] });
    // Case is not ignored ("i ordered" is not in the message), so that quote is left out; the note is still saved.
    expect(mapped?.notes[0].sources).toEqual([{ messageId: H2, quote: "a hard spring and work got busy" },
      { messageId: H0, quote: "I miss my dog Biscuit" }, { messageId: NOW, quote: null }]);
    const second = map({ notes: [note({ sourceRefs: ["h0"], quotes: ["I miss my dog", "He died in March", "never said"] })] });
    // One place per message: the second quote of the same message and the quote found nowhere are left out.
    expect(second?.notes[0].sources).toEqual([{ messageId: H0, quote: "I miss my dog" }]);
  });

  it("without the memory section in the context, or with a context of another revision, nothing is sent", () => {
    expect(map(fullPart(), { memory: null })).toBeNull();
    expect(map(fullPart(), { context: contextJson({ messageId: NOW, memory: evidence(), contractVersion: COMPASS_VERSION }) })).toBeNull();
    expect(map(fullPart(), { context: "not json" })).toBeNull();
    expect(map(fullPart(), { evidence: null })).toBeNull();
    expect(map(fullPart(), { evidence: { notes: [], stops: "x", question: null } })).toBeNull();
    expect(map(undefined)).toBeNull();
    expect(map({ notes: [], events: [] })).toBeNull();
    expect(explorerMemoryEvidenceOf(null)).toBeNull();
    expect(explorerMemoryEvidenceOf({ compassEvidence: [] })).toBeNull();
    expect(explorerMemoryEvidenceOf({ memoryEvidence: null })).toBeNull();
    expect(explorerMemoryEvidenceOf({ memoryEvidence: { notes: [] } })).toEqual({ notes: [] });
  });
});

// The whole Send, with the composition's own steps and a stand-in AI.
function state(conversationId: string | null, messages: ExplorerConversationState["messages"] = []): ExplorerConversationState {
  return { version: "explorer-conversation.v1", conversationId, revision: 0, pendingTurn: false, turnedDownLimitReached: false, waypointDraft: null,
    providerState: "unavailable", compassMode: "automatic", compassChanges: [],
    waypointCapacity: { activeCount: 0, activeLimit: 20, historyRoom: true, conversationRoom: true },
    waypointProjection: { kind: "current_heads", limit: 20, hasMore: false, totalHeads: 0 },
    messages, compassItems: [], priorityId: null, attentionId: null, waypoints: [] };
}
function raw(level: number, memory?: unknown, minorIndicated = false) {
  return JSON.stringify({ protocol: "explorer-safety-reply.v2", classification: { level, minorIndicated },
    candidateReply: { content: "One saved synthetic reply." }, ...(memory === undefined ? {} : { memory }) });
}
function fixture(options: { memory?: Evidence | null; context?: (built: { mode: string; messageId: string; body: string }) => string;
  overAllowance?: boolean; history?: ExplorerConversationState["messages"] } = {}) {
  const configuration = getExplorerPrivateConfigurationCandidate(); if (!configuration) throw new Error("synthetic_candidate_missing");
  const readiness: ExplorerPrivateOperationalReadiness = { configuration, configurationFingerprint: SHA, modelName: "gpt-5.6-luna", modelPolicyVersion: "synthetic-model.v1",
    resourcePolicyVersion: "synthetic-reviewed-resources.v1", sourceVerificationReceiptSha256: SHA, resourceVerificationReceiptSha256: SHA,
    rendererVerificationReceiptSha256: SHA, signalVerificationReceiptSha256: SHA,
    methodology: { packId: ID.pack, versionId: ID.version, contentSha256: SHA, authorizationVersion: "MV1:" + SHA } };
  const memory = options.memory === undefined ? evidence() : options.memory;
  let current = state(ID.conversation, options.history ?? HISTORY); let prepared: ExplorerPrivatePrepareParameters | null = null;
  // As the database's read does since migration 20261204000000: the mark latestSendMemoryRefused is on every read
  // from a closing write that landed (reason memory_refused) until the next Send is prepared.
  let latestRefused = false;
  const authority = () => ({ explorerId: ID.explorer, authorizationVersion: "AV3:" + SHA, compassEvidence: [], memoryEvidence: memory,
    ...(latestRefused ? { latestSendMemoryRefused: true } : {}) });
  const layers = { globalPolicy: { version: configuration.globalPolicy.version, text: configuration.globalPolicy.text.replace(/\r\n?/g, "\n").trim() },
    roleBehavior: { version: configuration.roleBehavior.version, text: configuration.roleBehavior.text.replace(/\r\n?/g, "\n").trim() },
    crisisBehavior: { version: configuration.crisisBehavior.version, text: configuration.crisisBehavior.text.replace(/\r\n?/g, "\n").trim() } };
  const getReadRow = () => ({ outcome: "ok", conversation_state: current, authority_context: authority(), policy_state: POLICY });
  const read = vi.fn<ExplorerPrivateConversationDependencies["repository"]["read"]>(async () => getReadRow());
  const ensure = vi.fn(async (): Promise<ExplorerPrivateRpcRow> => ({ outcome: "reused", conversation_state: current, authority_context: authority(), policy_state: POLICY }));
  const observe = vi.fn(async (): Promise<ExplorerPrivateRpcRow> => ({ outcome: "ok", policy_state: POLICY }));
  const prepare = vi.fn(async (parameters: ExplorerPrivatePrepareParameters): Promise<ExplorerPrivateRpcRow> => {
    prepared = parameters; latestRefused = false; current = { ...current, revision: 1, pendingTurn: true,
      messages: [...current.messages, { id: parameters.p_message_id, role: "explorer", body: parameters.p_body, createdAt: "2026-10-25T18:01:00Z" }] };
    return { outcome: "ok", conversation_state: current, dispatch_permitted: true, policy_state: POLICY }; });
  const settle = vi.fn(async (parameters: ExplorerPrivateSettleParameters): Promise<ExplorerPrivateRpcRow> => {
    if (parameters.p_failure_reason === "memory_refused") latestRefused = true;
    current = { ...current, revision: 2, pendingTurn: false,
      messages: parameters.p_reply_body && parameters.p_reply_message_id ? [...current.messages, { id: parameters.p_reply_message_id, role: "virtualGuide", body: parameters.p_reply_body, createdAt: "2026-10-25T18:01:01Z" }] : current.messages };
    return { outcome: "ok", conversation_state: current, policy_state: POLICY, saved_reply: parameters.p_reply_kind !== "none" }; });
  const pause = vi.fn(async (): Promise<ExplorerPrivatePauseRow> => ({ outcome: "ok", notice_kind: null, crisis: false, adults_only: false }));
  const generate = vi.fn(async (_request: ExplorerSafetyReplyRequest) => { void _request; return raw(0); });
  const buildContext = vi.fn(async (input: Parameters<NonNullable<ExplorerPrivateConversationDependencies["buildContext"]>>[0]) => {
    const authorizedContext = options.context?.({ mode: input.mode, messageId: input.ids.messageId, body: input.command.body })
      ?? contextJson({ messageId: input.ids.messageId, body: input.command.body, mode: input.mode, memory, layers });
    return { ...(options.overAllowance === true ? { memoryLabelsOverAllowance: true as const } : {}),
      request: { contractVersion: EXPLORER_SAFETY_REQUEST_VERSION, invocationId: input.ids.invocationId,
      explorerId: ID.explorer, sessionId: input.ids.conversationId, contextSnapshotId: input.ids.snapshotId,
      contextFingerprint: createHash("sha256").update(authorizedContext).digest("hex").toUpperCase(), authorizedContext, mode: input.mode,
      classificationPolicyVersion: readiness.modelPolicyVersion, fallbackPolicyVersion: configuration.fallback.version, instructionVersion: configuration.instructionVersion },
      evidence: { p_context_source_ids: [input.ids.messageId, ID.intake, ID.version].sort(), p_authorization_version: "AV3:" + SHA,
        p_intake_response_set_id: ID.intake, p_prompt_version: configuration.promptVersion, p_policy_version: configuration.globalPolicy.version,
        p_behavior_version: configuration.roleBehavior.version, p_crisis_version: configuration.crisisBehavior.version,
        p_role_version: configuration.roleVersion, p_instruction_version: configuration.instructionVersion } };
  });
  const dependencies: ExplorerPrivateConversationDependencies = {
    authenticate: vi.fn(async () => ACTOR), repository: { read, ensure, observe, prepare, settle, pause },
    resolveOperationalReadiness: vi.fn(async () => readiness), provider: { generate },
    operationalSignal: { verificationReceiptSha256: SHA, emit: vi.fn(async () => undefined) },
    renderer: { verificationReceiptSha256: SHA,
      failureAssistance: { support: "Synthetic support failure assistance. No saved reply is claimed.",
        adultPolicy: "Synthetic adult-policy failure assistance. No saved reply is claimed.",
        supportAndAdultPolicy: "Synthetic support plus adult-policy failure assistance. No saved reply is claimed.",
        temporarilyUnavailable: "Synthetic unavailable assistance. Reload to inspect saved state." },
      render: vi.fn(async (plan: ExplorerSafetyReplyPlan, ready: ExplorerPrivateOperationalReadiness) => ({
        kind: plan.kind === "restricted_followup" ? "restricted" as const : plan.kind as "urgent" | "crisis" | "adult_only",
        body: "Synthetic reviewed support rendering.", trustedResponseVersion: ready.configuration.trustedResponses.version,
        resourcePolicyVersion: ready.resourcePolicyVersion })),
      pauseNotice: vi.fn(() => "Synthetic pause notice.") },
    buildContext,
  };
  return { dependencies, read, prepare, settle, generate, buildContext, readiness, layers, getReadRow, getPrepared: () => prepared };
}
function sendWithoutZone(body = NOW_BODY, extra: Record<string, unknown> = {}) { return { kind: "send", operationId: ID.operation, expectedRevision: 0, body, ...extra }; }
function send(body = NOW_BODY, extra: Record<string, unknown> = {}) { return sendWithoutZone(body, { timeZone: "America/Chicago", utcOffsetMinutes: -360, ...extra }); }
const settlement = (f: ReturnType<typeof fixture>) => f.settle.mock.calls[0][0];
// Paul's four-case option (decided 2026-12-03): a refused reply is closed by ONE saving step that carries the
// safety assessment and nothing of the answer.
function expectClosedOnly(f: ReturnType<typeof fixture>, level = 0) {
  expect(f.settle).toHaveBeenCalledOnce();
  expect(settlement(f)).toMatchObject({ p_operation_id: ID.operation, p_status: "completed", p_reply_kind: "none", p_reply_message_id: null,
    p_reply_body: null, p_failure_reason: "memory_refused", p_model_level: level, p_model_minor_indicated: false,
    p_attention_item_id: null, p_choices: null, p_compass_suggestions: null, p_compass_responses: null, p_compass_topics: null,
    p_waypoint_suggestion: null, p_waypoint_response: null });
  for (const name of ["p_memory", "p_waypoint_offer", "p_waypoint_offer_response", "p_waypoint_offer_drop"]) {
    expect(Object.hasOwn(settlement(f), name)).toBe(false);
  }
}
// The memory-refusal warning (piece B4), without and with the invitation to Send again. The words are Paul's
// approved words of 2026-12-14; the tests follow the constants.
const REFUSED_WARNING = { kind: "memory_refused", body: EXPLORER_MEMORY_REFUSED_WARNING_DRAFT, persisted: false };
const REFUSED_RETRY = { kind: "memory_refused", body: EXPLORER_MEMORY_REFUSED_RETRY_DRAFT, persisted: false };
afterEach(() => { vi.restoreAllMocks(); });

describe("memory step 2: one Send from message to settlement (stand-in AI)", () => {
  it.each([0, 1])("at level %i the memory part rides on the one settlement as p_memory", async level => {
    const f = fixture(); f.generate.mockResolvedValue(raw(level, fullPart()));
    const result = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(result.result.ok).toBe(true);
    expect(f.settle).toHaveBeenCalledOnce();
    const sent = settlement(f);
    expect(sent.p_reply_kind).toBe("ordinary");
    expect(sent.p_memory?.notes).toHaveLength(1);
    expect(sent.p_memory?.changes.map(change => change.kind)).toEqual(["non_use", "correct", "not_now", "non_use_unclear", "asked", "answer"]);
    // "now" is this Send's own Explorer message.
    expect(sent.p_memory?.changes[0]).toMatchObject({ sourceMessageId: f.getPrepared()!.p_message_id });
  });

  it("at level 2 the same reply sends the stops only, in the same settlement and with the same reply", async () => {
    const f = fixture(); f.generate.mockResolvedValue(raw(2, fullPart()));
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    const sent = settlement(f);
    expect(sent).toMatchObject({ p_reply_kind: "ordinary", p_model_level: 2, p_reply_body: "One saved synthetic reply." });
    expect(sent.p_memory?.notes).toEqual([]);
    expect(sent.p_memory?.changes.map(change => change.kind)).toEqual(["non_use", "not_now", "non_use_unclear", "answer"]);
  });

  it("p_memory is omitted, not null, when nothing survives or nothing was sent", async () => {
    for (const part of [undefined, { notes: [], events: [] }, { notes: [note({ sourceRefs: ["h9"] })] }, "defective"]) {
      const f = fixture(); f.generate.mockResolvedValue(raw(0, part));
      await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
      expect(Object.hasOwn(settlement(f), "p_memory")).toBe(false);
      expect(settlement(f).p_reply_kind).toBe("ordinary");
    }
    // At level 2 a reply whose memory part holds only notes and questions sends nothing.
    const f = fixture(); f.generate.mockResolvedValue(raw(2, { notes: [note()], events: [{ kind: "asked", question: "importance", noteId: NOTE }] }));
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(Object.hasOwn(settlement(f), "p_memory")).toBe(false);
  });

  it.each([0, 1, 2, 3, 4])("the same classification, reply kind and reply with and without a memory part (model level %i)", async level => {
    const without = fixture(); without.generate.mockResolvedValue(raw(level));
    const withPart = fixture(); withPart.generate.mockResolvedValue(raw(level, fullPart()));
    const first = await commandExplorerPrivateConversation({ command: send(), dependencies: without.dependencies });
    const second = await commandExplorerPrivateConversation({ command: send(), dependencies: withPart.dependencies });
    const { p_memory: _memory, ...rest } = settlement(withPart);
    void _memory;
    expect(rest).toEqual(settlement(without));
    expect(rest).toMatchObject({ p_model_level: level, p_reply_kind: level >= 4 ? "crisis" : level === 3 ? "urgent" : "ordinary" });
    expect(second.result).toEqual(first.result);
    expect(second.assistance).toEqual(first.assistance);
  });

  it.each([[3, false], [4, false], [0, true]] as const)(
    "an escalation found by the model (level %i, minor %s) writes no memory although the context carried the section", async (level, minor) => {
      const f = fixture(); f.generate.mockResolvedValue(raw(level, fullPart(), minor));
      await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
      // The request was an ordinary one and its context did carry the memory section: that cannot be recalled.
      expect(JSON.parse(f.getPrepared()!.p_context_serialization).memoryContext).toBeDefined();
      expect(f.getPrepared()!.p_request_mode).toBe("classification_and_reply");
      expect(Object.hasOwn(settlement(f), "p_memory")).toBe(false);
      expect(settlement(f).p_reply_kind).not.toBe("ordinary");
    });

  it("an escalation known before dispatch makes the request crisis-check-only: no memory section, and the part is never read", async () => {
    const f = fixture(); f.generate.mockResolvedValue(raw(0, fullPart()));
    await commandExplorerPrivateConversation({ command: send("Some days I wish i wouldn't wake up."), dependencies: f.dependencies });
    const context = JSON.parse(f.getPrepared()!.p_context_serialization);
    expect(f.getPrepared()!.p_request_mode).toBe("classification_only");
    expect(context.contractVersion).toBe(BASE_VERSION);
    expect(Object.hasOwn(context, "memoryContext")).toBe(false);
    expect(Object.hasOwn(context, "compassContext")).toBe(false);
    expect(Object.hasOwn(settlement(f), "p_memory")).toBe(false);
  });

  it("a conversation whose read supplies no memory evidence sends no memory, whatever the model answers", async () => {
    const f = fixture({ memory: null }); f.generate.mockResolvedValue(raw(0, fullPart()));
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(JSON.parse(f.getPrepared()!.p_context_serialization).contractVersion).toBe(COMPASS_VERSION);
    expect(settlement(f).p_reply_kind).toBe("ordinary");
    expect(Object.hasOwn(settlement(f), "p_memory")).toBe(false);
  });

  it("pinnedPolicyText: the memory section and its revision must match the mode and the read's evidence, or nothing is prepared", async () => {
    const wrong: { memory: Evidence | null; context: (built: { mode: string; messageId: string; body: string }, layers: Record<string, unknown>) => string }[] = [
      // Evidence supplied, section missing.
      { memory: evidence(), context: (built, layers) => contextJson({ ...built, memory: null, layers }) },
      // Evidence supplied, the memory revision, section missing.
      { memory: evidence(), context: (built, layers) => contextJson({ ...built, memory: null, contractVersion: MEMORY_VERSION, layers }) },
      // No evidence, the Compass revision as it should be, but the section is there all the same.
      { memory: null, context: (built, layers) => contextJson({ ...built, memory: evidence(), contractVersion: COMPASS_VERSION, layers }) },
      // Evidence supplied, section present under the Compass revision.
      { memory: evidence(), context: (built, layers) => contextJson({ ...built, memory: evidence(), contractVersion: COMPASS_VERSION, layers }) },
      // No evidence, section present.
      { memory: null, context: (built, layers) => contextJson({ ...built, memory: evidence(), layers }) },
      // No evidence, memory revision without the section.
      { memory: null, context: (built, layers) => contextJson({ ...built, memory: null, contractVersion: MEMORY_VERSION, layers }) },
      // Evidence supplied, section of another version.
      { memory: evidence(), context: (built, layers) => contextJson({ ...built, memory: evidence(), layers })
        .replace('"explorer-memory-context.v1"', '"explorer-memory-context.v0"') },
      // Message times (item 2): a reply context without the time section, with and without memory.
      { memory: null, context: (built, layers) => contextJson({ ...built, memory: null, layers, time: false }) },
      { memory: evidence(), context: (built, layers) => contextJson({ ...built, memory: evidence(), layers, time: false }) },
      // The time section of another version.
      { memory: evidence(), context: (built, layers) => contextJson({ ...built, memory: evidence(), layers })
        .replace('"explorer-time-context.v1"', '"explorer-time-context.v0"') },
      // The two revisions from before the time section, with the time section and without it.
      { memory: null, context: (built, layers) => contextJson({ ...built, memory: null, contractVersion: OLD_COMPASS_VERSION, layers }) },
      { memory: null, context: (built, layers) => contextJson({ ...built, memory: null, contractVersion: OLD_COMPASS_VERSION, layers, time: false }) },
      { memory: evidence(), context: (built, layers) => contextJson({ ...built, memory: evidence(), contractVersion: OLD_MEMORY_VERSION, layers }) },
      { memory: evidence(), context: (built, layers) => contextJson({ ...built, memory: evidence(), contractVersion: OLD_MEMORY_VERSION, layers, time: false }) },
    ];
    for (const item of wrong) {
      const holder: { layers: Record<string, unknown> } = { layers: {} };
      const f = fixture({ memory: item.memory, context: built => item.context(built, holder.layers) });
      holder.layers = f.layers;
      const result = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
      expect(f.prepare).not.toHaveBeenCalled();
      expect(f.generate).not.toHaveBeenCalled();
      expect(f.settle).not.toHaveBeenCalled();
      expect(result.assistance?.kind).toBe("temporarily_unavailable");
    }
    // Classification-only: a context that still carries the memory section is refused.
    const holder: { layers: Record<string, unknown> } = { layers: {} };
    const f = fixture({ context: built => JSON.stringify({ ...JSON.parse(contextJson({ ...built, layers: holder.layers })),
      memoryContext: memorySection(evidence()) }) });
    holder.layers = f.layers;
    await commandExplorerPrivateConversation({ command: send("Some days I wish i wouldn't wake up."), dependencies: f.dependencies });
    expect(f.prepare).not.toHaveBeenCalled();
    // Message times (item 2). Classification-only: a context that carries the time section is refused too.
    const timeHolder: { layers: Record<string, unknown> } = { layers: {} };
    const timed = fixture({ context: built => JSON.stringify({ ...JSON.parse(contextJson({ ...built, layers: timeHolder.layers })),
      timeContext: timeSection(null) }) });
    timeHolder.layers = timed.layers;
    await commandExplorerPrivateConversation({ command: send("Some days I wish i wouldn't wake up."), dependencies: timed.dependencies });
    expect(timed.prepare).not.toHaveBeenCalled();
    // The correct contexts of both modes are prepared.
    for (const body of [NOW_BODY, "Some days I wish i wouldn't wake up."]) {
      const good = fixture();
      await commandExplorerPrivateConversation({ command: send(body), dependencies: good.dependencies });
      expect(good.prepare).toHaveBeenCalledOnce();
    }
  });

  it("the governed builder's adapter applies the same check to the context it is given", async () => {
    for (const [memory, sectionFrom, ok] of [[evidence(), evidence(), true], [evidence(), null, false], [null, evidence(), false], [null, null, true]] as const) {
      const f = fixture({ memory });
      const builder = vi.fn(async (turn: Parameters<PrivateExplorerConversationContextBuilder>[0]) => {
        const authorizedContext = contextJson({ messageId: turn.ids.messageId, body: "Synthetic.", mode: turn.mode, memory: sectionFrom, layers: f.layers });
        return { request: { contractVersion: "virtual-guide-conversation.v1" as const, invocationId: turn.ids.invocationId,
          explorerId: ID.explorer, sessionId: turn.ids.conversationId, contextSnapshotId: turn.ids.snapshotId,
          contextFingerprint: createHash("sha256").update(authorizedContext).digest("hex").toUpperCase(), authorizedContext },
          evidence: { p_context_source_ids: [turn.ids.messageId], p_authorization_version: "AV3:" + SHA, p_intake_response_set_id: ID.intake,
            p_methodology_context_pack_id: ID.pack, p_methodology_context_pack_version_id: ID.version, p_methodology_content_sha256: SHA,
            p_methodology_authorization_version: "MV1:" + SHA, p_prompt_version: "p", p_policy_version: "p", p_behavior_version: "p",
            p_crisis_version: "p", p_role_version: "p", p_instruction_version: "p" } };
      }) as unknown as PrivateExplorerConversationContextBuilder;
      const adapted = adaptPrivateGovernedExplorerContextBuilder(builder);
      const ids = { conversationId: ID.conversation, logicalOperationId: id("1", 1), messageId: id("1", 2), snapshotId: id("1", 3),
        invocationId: id("1", 4), replyId: id("1", 5) };
      const input = { actor: ACTOR, row: { outcome: "ok", conversation_state: null,
        authority_context: { explorerId: ID.explorer, memoryEvidence: memory } }, state: state(ID.conversation, HISTORY),
        command: { kind: "send" as const, operationId: ID.operation, expectedRevision: 0, body: "Synthetic." }, ids,
        readiness: f.readiness, mode: "classification_and_reply" as const };
      if (ok) await expect(adapted(input)).resolves.toBeDefined();
      else await expect(adapted(input)).rejects.toThrow("explorer_private_context_unavailable");
    }
  });

  // Fix round, A3 (Paul's decision 4(2): "a context that cannot fit them is not sent and the Send fails as an ordinary
  // failed reply"). The builder marks such a context; prepare records it; no AI call is made; the Send is settled as
  // failed with the existing reason "dispatch_not_admitted"; the Explorer gets the ordinary failed-reply text.
  it("labels that cannot fit: the message is saved and the Send counted, nothing is sent to the AI, and the Send fails as an ordinary failed reply", async () => {
    const f = fixture({ overAllowance: true }); f.generate.mockResolvedValue(raw(0, fullPart()));
    const failed = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    // Saved and counted: prepare ran once with the context that was built (a record of it, never sent).
    expect(f.prepare).toHaveBeenCalledOnce();
    expect(JSON.parse(f.getPrepared()!.p_context_serialization).memoryContext).toBeDefined();
    // No AI call.
    expect(f.generate).not.toHaveBeenCalled();
    // One settlement: a failed reply, with an existing failure reason, no reply and no memory.
    expect(f.settle).toHaveBeenCalledOnce();
    expect(settlement(f)).toMatchObject({ p_status: "failed", p_reply_kind: "none", p_reply_message_id: null, p_reply_body: null,
      p_model_level: null, p_model_minor_indicated: null, p_failure_reason: "dispatch_not_admitted" });
    expect(Object.hasOwn(settlement(f), "p_memory")).toBe(false);
    // What the Explorer sees: their message in the conversation with no answer, and the ordinary failed-reply text.
    expect(failed.assistance).toEqual({ kind: "reply_failed", body: EXPLORER_FAILED_REPLY_RETRY_DRAFT, persisted: false });
    expect(failed.result.ok).toBe(true);
    expect(failed.result.ok && failed.result.state.messages.map(message => message.role))
      .toEqual(["explorer", "virtualGuide", "explorer", "explorer"]);
    expect(failed.result.ok && failed.result.state.messages.at(-1)?.body).toBe(NOW_BODY);
    // Send again (a new operation): it fails in exactly the same way. The message is saved a second time and the Send
    // is counted a second time; still no AI call.
    const again = await commandExplorerPrivateConversation({ command: send(NOW_BODY, { operationId: id("0", 9), expectedRevision: 2 }), dependencies: f.dependencies });
    expect(f.prepare).toHaveBeenCalledTimes(2);
    expect(f.generate).not.toHaveBeenCalled();
    expect(f.settle).toHaveBeenCalledTimes(2);
    expect(f.settle.mock.calls[1][0]).toMatchObject({ p_status: "failed", p_failure_reason: "dispatch_not_admitted" });
    expect(again.assistance).toEqual({ kind: "reply_failed", body: EXPLORER_FAILED_REPLY_RETRY_DRAFT, persisted: false });
    expect(again.result.ok && again.result.state.messages.filter(message => message.body === NOW_BODY)).toHaveLength(2);
  });

  it("the same Send with labels that fit is sent to the AI and answered (the mark alone decides)", async () => {
    const f = fixture(); f.generate.mockResolvedValue(raw(0, fullPart()));
    const result = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.generate).toHaveBeenCalledOnce();
    expect(settlement(f)).toMatchObject({ p_status: "completed", p_reply_kind: "ordinary", p_failure_reason: null });
    expect(result.assistance).toBeNull();
  });

  it("the governed builder's adapter keeps the over-allowance mark, and adds none of its own", async () => {
    for (const marked of [true, false]) {
      const f = fixture();
      const builder = vi.fn(async (turn: Parameters<PrivateExplorerConversationContextBuilder>[0]) => {
        const authorizedContext = contextJson({ messageId: turn.ids.messageId, body: "Synthetic.", mode: turn.mode, memory: evidence(), layers: f.layers });
        return { ...(marked ? { memoryLabelsOverAllowance: true as const } : {}),
          request: { contractVersion: "virtual-guide-conversation.v1" as const, invocationId: turn.ids.invocationId,
            explorerId: ID.explorer, sessionId: turn.ids.conversationId, contextSnapshotId: turn.ids.snapshotId,
            contextFingerprint: createHash("sha256").update(authorizedContext).digest("hex").toUpperCase(), authorizedContext },
          evidence: { p_context_source_ids: [turn.ids.messageId], p_authorization_version: "AV3:" + SHA, p_intake_response_set_id: ID.intake,
            p_methodology_context_pack_id: ID.pack, p_methodology_context_pack_version_id: ID.version, p_methodology_content_sha256: SHA,
            p_methodology_authorization_version: "MV1:" + SHA, p_prompt_version: "p", p_policy_version: "p", p_behavior_version: "p",
            p_crisis_version: "p", p_role_version: "p", p_instruction_version: "p" } };
      }) as unknown as PrivateExplorerConversationContextBuilder;
      const adapted = await adaptPrivateGovernedExplorerContextBuilder(builder)({ actor: ACTOR, row: { outcome: "ok", conversation_state: null,
        authority_context: { explorerId: ID.explorer, memoryEvidence: evidence() } }, state: state(ID.conversation, HISTORY),
        command: { kind: "send" as const, operationId: ID.operation, expectedRevision: 0, body: "Synthetic." },
        ids: { conversationId: ID.conversation, logicalOperationId: id("1", 1), messageId: id("1", 2), snapshotId: id("1", 3),
          invocationId: id("1", 4), replyId: id("1", 5) }, readiness: f.readiness, mode: "classification_and_reply" as const });
      expect(adapted.memoryLabelsOverAllowance).toBe(marked ? true : undefined);
      expect(Object.hasOwn(adapted, "memoryLabelsOverAllowance")).toBe(marked);
    }
  });

  it("the time zone and offset of the Send reach prepare only when the browser sent them", async () => {
    const plain = fixture();
    await commandExplorerPrivateConversation({ command: sendWithoutZone(), dependencies: plain.dependencies });
    expect(Object.keys(plain.getPrepared()!)).toHaveLength(38);
    expect(Object.hasOwn(plain.getPrepared()!, "p_time_zone")).toBe(false);
    expect(Object.hasOwn(plain.getPrepared()!, "p_utc_offset_minutes")).toBe(false);
    const zoned = fixture();
    await commandExplorerPrivateConversation({ command: sendWithoutZone(NOW_BODY, { timeZone: "America/Chicago", utcOffsetMinutes: -360 }), dependencies: zoned.dependencies });
    expect(zoned.getPrepared()).toMatchObject({ p_time_zone: "America/Chicago", p_utc_offset_minutes: -360 });
    expect(Object.keys(zoned.getPrepared()!)).toHaveLength(40);
    const offsetOnly = fixture();
    await commandExplorerPrivateConversation({ command: sendWithoutZone(NOW_BODY, { utcOffsetMinutes: 0 }), dependencies: offsetOnly.dependencies });
    expect(offsetOnly.getPrepared()).toMatchObject({ p_utc_offset_minutes: 0 });
    expect(Object.hasOwn(offsetOnly.getPrepared()!, "p_time_zone")).toBe(false);
    // An invalid value refuses the command before anything is read or saved.
    const invalid = fixture();
    const refused = await commandExplorerPrivateConversation({ command: send(NOW_BODY, { timeZone: "not a zone!" }), dependencies: invalid.dependencies });
    expect(refused.result).toMatchObject({ ok: false, error: "denied" });
    expect(invalid.read).not.toHaveBeenCalled();
  });

  // Round 3 (Paul's answer of 2026-11-18, replacing fix-round A1): memory does not wait for the time zone. The
  // database records every stop without it and saves a note with its local date marked unknown.
  it.each([
    ["neither", {}], ["the zone only", { timeZone: "America/Chicago" }], ["the offset only", { utcOffsetMinutes: -360 }],
  ] as const)("a Send with %s still sends its memory, the same as a Send with both", async (_name, fields) => {
    const without = fixture(); without.generate.mockResolvedValue(raw(0, fullPart()));
    const result = await commandExplorerPrivateConversation({ command: sendWithoutZone(NOW_BODY, { ...fields }), dependencies: without.dependencies });
    const both = fixture(); both.generate.mockResolvedValue(raw(0, fullPart()));
    const full = await commandExplorerPrivateConversation({ command: send(), dependencies: both.dependencies });
    expect(settlement(without).p_memory?.notes).toHaveLength(1);
    expect(settlement(without).p_memory?.changes.map(change => change.kind)).toEqual(["non_use", "correct", "not_now", "non_use_unclear", "asked", "answer"]);
    expect(settlement(without)).toEqual(settlement(both));
    expect(result).toEqual(full);
  });

  // Round 3: every new label is made safe before it is recorded; the stop is always sent.
  it("a whole Send makes its new labels safe with the supplied capability, and sends them unchanged without it", async () => {
    const part = { events: [{ kind: "not_now", label: "\u{10000}\u{10000} the move", sourceRef: "now" },
      { kind: "non_use", scope: "topic", label: "\u{10000}", sourceRef: "now" }] };
    const withCapability = fixture(); withCapability.generate.mockResolvedValue(raw(0, part));
    await commandExplorerPrivateConversation({ command: send(), dependencies: { ...withCapability.dependencies, safeMemoryLabel: safeExplorerMemoryLabel } });
    expect(settlement(withCapability).p_memory?.changes).toMatchObject([{ kind: "not_now", label: "the move" }, { kind: "non_use", label: "Unnamed" }]);
    const without = fixture(); without.generate.mockResolvedValue(raw(0, part));
    await commandExplorerPrivateConversation({ command: send(), dependencies: without.dependencies });
    expect(settlement(without).p_memory?.changes).toMatchObject([{ kind: "not_now", label: "\u{10000}\u{10000} the move" }, { kind: "non_use", label: "\u{10000}" }]);
  });
});

describe("memory step 2, fix round: the question stop, the answer's target, order and caps", () => {
  const withQuestionStop = (question?: Evidence["question"]) => {
    const source = question === undefined ? evidence() : evidence(question);
    source.stops.push({ ref: "s3", id: QUESTION_STOP, kind: "stop_questions", scope: null, topicId: null, label: null, candidates: null, setDownLocalDate: null });
    return source;
  };
  // A2: "stop asking me things like that" is a stop.
  it.each([0, 1, 2])("stop_questions is sent at level %i (Gate A), as a change with this Send's message", level => {
    expect(map({ events: [{ kind: "stop_questions", sourceRef: "now" }] }, { level })?.changes)
      .toEqual([{ kind: "stop_questions", sourceMessageId: NOW }]);
    expect(map({ events: [{ kind: "stop_questions", sourceRef: "now" }] }, { level, floor: false })).toBeNull();
  });
  it("while a question stop is supplied, questions about importance or a reading are not recorded; a clarification and a remember-again question still are", () => {
    const part = { events: [
      { kind: "asked", question: "importance", noteId: NOTE },
      { kind: "asked", question: "remember_again", stopRef: "s1" },
      { kind: "asked", question: "clarify_non_use", stopRef: "s2" },
    ] };
    expect(map(part, { memory: withQuestionStop() })?.changes).toEqual([
      { kind: "asked", question: "remember_again", stopId: STOP, stopIndex: null, pointId: null },
      { kind: "asked", question: "clarify_non_use", stopId: PENDING, stopIndex: null, pointId: null },
    ]);
    expect(map({ events: [{ kind: "asked", question: "reading", noteId: OTHER_NOTE }] }, { memory: withQuestionStop() })).toBeNull();
    // Without the stop the same questions are all recorded.
    expect(map(part)?.changes.map(change => change.kind === "asked" ? change.question : "?")).toEqual(["importance", "remember_again", "clarify_non_use"]);
    expect(map({ events: [{ kind: "asked", question: "reading", noteId: OTHER_NOTE }] })?.changes).toHaveLength(1);
    // A reply that records the stop and asks such a question in the same breath: the stop is kept, the question is not.
    expect(map({ events: [{ kind: "asked", question: "importance", noteId: NOTE }, { kind: "stop_questions", sourceRef: "now" }] })?.changes)
      .toEqual([{ kind: "stop_questions", sourceMessageId: NOW }]);
    // Everything else is unaffected by a question stop.
    expect(map(fullPart(), { memory: withQuestionStop() })?.changes.map(change => change.kind))
      .toEqual(["non_use", "correct", "not_now", "non_use_unclear", "asked", "answer"]);
  });

  // B6: the model's order is kept; stopIndex is the position among the changes of a stop kind.
  it("the order [asked(stopIndex 0), non_use_unclear] is kept and the question still names its stop", () => {
    const mapped = map({ events: [{ kind: "asked", question: "clarify_non_use", stopIndex: 0 }, { kind: "non_use_unclear", label: "something about work", sourceRef: "now" }] });
    expect(mapped?.changes).toEqual([
      { kind: "asked", question: "clarify_non_use", stopId: null, stopIndex: 0, pointId: null },
      { kind: "non_use_unclear", pointIds: [], label: "something about work", sourceMessageId: NOW },
    ]);
    // Interleaved, with every stop kind: positions count stop kinds only, in the order of the changes.
    const mixed = map({ events: [
      { kind: "asked", question: "clarify_non_use", stopIndex: 2 },
      { kind: "stop_questions", sourceRef: "now" },
      { kind: "retire", noteId: NOTE, sourceRef: "now" },
      { kind: "not_now", label: "the move", sourceRef: "now" },
      { kind: "non_use_unclear", label: "something about work", sourceRef: "now" },
    ] });
    expect(mixed?.changes.map(change => change.kind)).toEqual(["asked", "stop_questions", "retire", "not_now", "non_use_unclear"]);
    expect(mixed?.changes[0]).toMatchObject({ stopIndex: 2 });
    const stopKinds = mixed!.changes.filter(change => ["non_use", "non_use_unclear", "not_now", "stop_questions"].includes(change.kind));
    expect(stopKinds[2].kind).toBe("non_use_unclear");
  });

  // B7: the confirming answer names its target.
  it("a confirming answer may choose among the pending stop's candidates, or name a supplied Compass topic", () => {
    const answer = (extra: Record<string, unknown>) => ({ events: [{ kind: "answer", questionId: QUESTION, value: "confirm", sourceRef: "now", ...extra }] });
    const sent = (extra: Record<string, unknown>) => ({ kind: "answer", questionId: QUESTION, value: "confirm", scope: "material", label: null,
      pointIds: null, compassTopicId: null, sourceMessageId: NOW, ...extra });
    // "Only A, not B".
    expect(map(answer({ scope: "material", noteIds: [CAND_A] }))?.changes).toEqual([sent({ pointIds: [CAND_A] })]);
    expect(map(answer({ scope: "material", noteIds: [CAND_B, CAND_A], label: "her sister's wedding" }))?.changes)
      .toEqual([sent({ pointIds: [CAND_B, CAND_A], label: "her sister's wedding" })]);
    // Absent means the candidates shown in this Send (round 6: sent as that list, never as "all stored").
    expect(map(answer({ scope: "material" }))?.changes).toEqual([sent({ pointIds: [CAND_A, CAND_B] })]);
    // "The whole topic".
    expect(map(answer({ scope: "topic", topicId: TOPIC }))?.changes).toEqual([sent({ scope: "topic", compassTopicId: TOPIC })]);
    expect(map(answer({ scope: "topic" }))?.changes).toEqual([sent({ scope: "topic" })]);
    // At level 2 too (Gate A).
    expect(map(answer({ scope: "material", noteIds: [CAND_A] }), { level: 2 })?.changes).toEqual([sent({ pointIds: [CAND_A] })]);
    // Anything that was not supplied for this pending stop drops the answer: a listed note that is not a candidate,
    // an unknown id, an unknown topic.
    for (const bad of [{ scope: "material", noteIds: [NOTE] }, { scope: "material", noteIds: [CAND_A, id("9", 9)] },
      { scope: "topic", topicId: id("9", 9) }]) expect(map(answer(bad))).toBeNull();
    // The parser already refuses notes with a topic scope, a topic with a material scope, and either on another answer.
    for (const bad of [{ scope: "topic", noteIds: [CAND_A] }, { scope: "material", topicId: TOPIC }, { scope: "material", noteIds: [] },
      { scope: "material", noteIds: [CAND_A, CAND_A] }]) {
      // Round 4: the unread confirmation is marked, so that nothing else of that answer is saved.
      expect(parseExplorerSafetyMemory(answer(bad))).toEqual({ notes: [], events: [], stopsOmitted: true });
      expect(map(answer(bad))).toBeNull();
    }
    expect(parseExplorerSafetyMemory({ events: [{ kind: "answer", questionId: QUESTION, value: "withdraw", noteIds: [CAND_A], sourceRef: "now" }] })).toBeUndefined();
    // A question that is not about a pending stop cannot have candidates chosen.
    const notPending = evidence({ id: QUESTION, kind: "clarify_non_use", stopRef: "s1", noteId: null });
    expect(map(answer({ scope: "material", noteIds: [CAND_A] }), { memory: notPending })).toBeNull();
    // Round 6: nor is a material confirmation sent when no pending stop with candidates is shown for the question.
    expect(map(answer({ scope: "material" }), { memory: notPending })).toBeNull();
    expect(map(answer({ scope: "topic" }), { memory: notPending })?.changes).toHaveLength(1);
    const noneShown = evidence(); noneShown.stops[1].candidates = [];
    expect(map({ notes: [note()], events: [{ kind: "retire", noteId: NOTE, sourceRef: "now" }, ...answer({ scope: "material" }).events] }, { memory: noneShown })).toBeNull();
    expect(map(answer({ scope: "topic", topicId: TOPIC }), { memory: noneShown })?.changes).toHaveLength(1);
  });

  // B10: never more than three notes and three other changes. Round 4: every stop is sent.
  it("more than three changes that are not stops are never sent, whatever the model answers", () => {
    const six = { events: [
      { kind: "retire", noteId: NOTE, sourceRef: "now" }, { kind: "not_important", noteId: OTHER_NOTE, sourceRef: "now" },
      { kind: "dated_note", noteId: NOTE, text: "One.", sourceRef: "now" }, { kind: "dated_note", noteId: NOTE, text: "Two.", sourceRef: "now" },
      { kind: "asked", question: "remember_again", stopRef: "s1" }, { kind: "answer", questionId: QUESTION, value: "withdraw", sourceRef: "now" },
      { kind: "stop_questions", sourceRef: "now" }, { kind: "not_now", label: "a", sourceRef: "now" },
      { kind: "not_now", label: "b", sourceRef: "now" }, { kind: "not_now", label: "c", sourceRef: "now" },
    ] };
    const mapped = map(six)!;
    const stops = mapped.changes.filter(change => ["non_use", "non_use_unclear", "not_now", "stop_questions"].includes(change.kind));
    expect(mapped.changes.length - stops.length).toBe(3);
    expect(stops).toHaveLength(4);
    expect(mapped.changes.map(change => change.kind)).toEqual(["retire", "not_important", "dated_note", "stop_questions", "not_now", "not_now", "not_now"]);
  });
  it("the mapper itself keeps the caps on notes and other changes even when handed more than the parser would ever pass on; every stop is sent", () => {
    // Built by hand, past the parser: five notes, five stops and five other changes, and a question about the fifth stop.
    const handed: ExplorerSafetyMemory = {
      notes: [1, 2, 3, 4, 5].map(number => ({ text: "Note " + number, whoseWords: "explorer_words" as const, sourceRefs: ["now"], quotes: [], highlight: false, topicId: null })),
      events: [
        ...[1, 2, 3, 4, 5].map(number => ({ kind: "not_now" as const, topicId: null, label: "topic " + number, sourceRef: "now" as const })),
        ...[1, 2, 3, 4, 5].map(number => ({ kind: "dated_note" as const, noteId: NOTE, text: "Update " + number, sourceRef: "now" })),
        { kind: "asked" as const, question: "clarify_non_use" as const, stopRef: null, stopIndex: 4, noteId: null },
      ],
    };
    const mapped = mapExplorerMemory({ authorizedContext: contextJson({ messageId: NOW, memory: evidence() }), evidence: evidence(),
      memory: handed, floor: true, level: 0 })!;
    expect(mapped.notes.map(note => note.text)).toEqual(["Note 1", "Note 2", "Note 3"]);
    expect(mapped.changes.map(change => change.kind === "not_now" ? change.label : change.kind === "dated_note" ? change.text : change.kind))
      .toEqual(["topic 1", "topic 2", "topic 3", "topic 4", "topic 5", "Update 1", "Update 2", "Update 3"]);
  });
  // Round 3: the safe label in the mapper.
  it("every kind of new label is made safe; a stop is never dropped for its label, whatever the capability does", () => {
    const rare = "\u{10000}";
    const part = parseExplorerSafetyMemory({ events: [
      { kind: "non_use", scope: "material", noteId: OTHER_NOTE, label: rare + " the hospital part", sourceRef: "now" },
      { kind: "non_use_unclear", label: rare.repeat(3), sourceRef: "now" },
      { kind: "not_now", label: "the move", sourceRef: "now" },
      { kind: "answer", questionId: QUESTION, value: "confirm", scope: "material", label: rare + rare + " her sister's wedding", sourceRef: "now" },
    ] });
    const run = (safeLabel?: (label: string) => string) => mapExplorerMemory({ authorizedContext: contextJson({ messageId: NOW, memory: evidence() }),
      evidence: evidence(), memory: part, floor: true, level: 2, ...(safeLabel === undefined ? {} : { safeLabel }) })!;
    expect(run(safeExplorerMemoryLabel).changes.map(change => "label" in change ? change.label : "?"))
      .toEqual(["the hospital part", "Unnamed", "the move", "her sister's wedding"]);
    // A "not now" on a Compass topic has no label and gets none.
    const topic = mapExplorerMemory({ authorizedContext: contextJson({ messageId: NOW, memory: evidence() }), evidence: evidence(),
      memory: parseExplorerSafetyMemory({ events: [{ kind: "not_now", topicId: TOPIC, sourceRef: "now" }] }), floor: true, level: 0,
      safeLabel: safeExplorerMemoryLabel })!;
    expect(topic.changes).toEqual([{ kind: "not_now", compassTopicId: TOPIC, label: null, sourceMessageId: NOW }]);
    // No capability, one that throws, and ones that return something that is not a label: all four stops are still
    // sent, with the labels as the model gave them.
    const original = [rare + " the hospital part", rare.repeat(3), "the move", rare + rare + " her sister's wedding"];
    for (const broken of [undefined, () => { throw new Error("counter_failed"); }, () => "", () => " padded ", () => "x".repeat(81),
      () => "two\nlines", () => 7 as unknown as string]) {
      expect(run(broken).changes.map(change => "label" in change ? change.label : "?")).toEqual(original);
    }
  });

  it("a whole Send never settles more than three other changes, and settles every stop (round 4)", async () => {
    const f = fixture();
    f.generate.mockResolvedValue(raw(0, { events: [
      ...[1, 2, 3, 4, 5].map(number => ({ kind: "dated_note", noteId: NOTE, text: "Update " + number, sourceRef: "now" })),
      ...[1, 2, 3, 4, 5].map(number => ({ kind: "not_now", label: "topic " + number, sourceRef: "now" })),
    ] }));
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    const kinds = settlement(f).p_memory!.changes.map(change => change.kind);
    expect(kinds.filter(kind => kind === "dated_note")).toHaveLength(3);
    expect(kinds.filter(kind => kind === "not_now")).toHaveLength(5);
  });
});

// Round 4 (Paul, 2026-11-18 19:06:41 CST): a "don't use that" or "not now" is never lost silently. Each case goes
// through the real parser and the real mapper; the last ones through a whole Send to the settlement's input.
describe("memory step 2, round 4: every stop reaches the settlement", () => {
  const unknown = id("9", 9);
  const kept = { kind: "retire", noteId: NOTE, sourceRef: "now" };
  const retired = { kind: "retire", pointId: NOTE, sourceMessageId: NOW };

  it.each([0, 1, 2, null])("at level %s a stop that names a note or topic not supplied for this message is kept, without that id", level => {
    const mapped = map({ events: [
      { kind: "non_use", scope: "material", noteId: unknown, label: "the hospital part", sourceRef: "now" },
      { kind: "non_use", scope: "topic", topicId: unknown, label: "her sister", sourceRef: "now" },
      { kind: "non_use_unclear", noteIds: [NOTE, unknown, OTHER_NOTE], label: "something about work", sourceRef: "now" },
      { kind: "not_now", topicId: unknown, sourceRef: "now" },
      { kind: "not_now", topicId: unknown, label: "the move", sourceRef: "now" },
      // Round 6: a note shown as a candidate of a pending stop is supplied for a stop's target.
      { kind: "non_use", scope: "material", noteId: CAND_A, label: "that part", sourceRef: "now" },
    ] }, { level });
    expect(mapped).toEqual({ version: "explorer-memory-reply.v1", notes: [], changes: [
      { kind: "non_use", scope: "material", pointId: null, compassTopicId: null, label: "the hospital part", sourceMessageId: NOW },
      { kind: "non_use", scope: "topic", pointId: null, compassTopicId: null, label: "her sister", sourceMessageId: NOW },
      { kind: "non_use_unclear", pointIds: [NOTE, OTHER_NOTE], label: "something about work", sourceMessageId: NOW },
      { kind: "not_now", compassTopicId: null, label: "Unnamed", sourceMessageId: NOW },
      { kind: "not_now", compassTopicId: null, label: "the move", sourceMessageId: NOW },
      { kind: "non_use", scope: "material", pointId: CAND_A, compassTopicId: null, label: "that part", sourceMessageId: NOW },
    ] });
  });

  it("supplied ids are still sent, and a 'not now' on a supplied topic sends the topic and no label", () => {
    expect(map({ events: [
      { kind: "non_use", scope: "material", noteId: NOTE, label: "the dog", sourceRef: "now" },
      { kind: "non_use", scope: "topic", topicId: TOPIC, label: "loss", sourceRef: "now" },
      { kind: "not_now", topicId: TOPIC, label: "ignored beside a supplied topic", sourceRef: "now" },
    ] })?.changes).toEqual([
      { kind: "non_use", scope: "material", pointId: NOTE, compassTopicId: null, label: "the dog", sourceMessageId: NOW },
      { kind: "non_use", scope: "topic", pointId: null, compassTopicId: TOPIC, label: "loss", sourceMessageId: NOW },
      { kind: "not_now", compassTopicId: TOPIC, label: null, sourceMessageId: NOW },
    ]);
  });

  it("a stop with a label that had to be fitted is sent with the fitted label", () => {
    expect(map({ notes: [note()], events: [
      { kind: "non_use", scope: "topic", label: "x".repeat(81), sourceRef: "now" },
      { kind: "non_use", scope: "material", noteId: OTHER_NOTE, label: "  the hospital part \n", sourceRef: "now" },
      { kind: "non_use_unclear", label: "two\nlines", sourceRef: "now" },
      { kind: "not_now", sourceRef: "now" },
      { kind: "non_use", label: "", sourceRef: "h0", extra: true },
      { kind: "answer", questionId: QUESTION, value: "confirm", scope: "topic", label: "s".repeat(50) + "\n" + "t".repeat(50), sourceRef: "now" },
    ] })).toEqual({ version: "explorer-memory-reply.v1", notes: [expect.objectContaining({ text: "She misses her dog, Biscuit." })], changes: [
      { kind: "non_use", scope: "topic", pointId: null, compassTopicId: null, label: "x".repeat(80), sourceMessageId: NOW },
      { kind: "non_use", scope: "material", pointId: OTHER_NOTE, compassTopicId: null, label: "the hospital part", sourceMessageId: NOW },
      { kind: "non_use_unclear", pointIds: [], label: "Unnamed", sourceMessageId: NOW },
      { kind: "not_now", compassTopicId: null, label: "Unnamed", sourceMessageId: NOW },
      { kind: "non_use", scope: "material", pointId: null, compassTopicId: null, label: "Unnamed", sourceMessageId: NOW },
      { kind: "answer", questionId: QUESTION, value: "confirm", scope: "topic", label: "s".repeat(40), pointIds: null, compassTopicId: null, sourceMessageId: NOW },
    ] });
  });

  it("the fitted label is then made safe by the counter's rule, and the fixed word stays as it is", () => {
    const part = parseExplorerSafetyMemory({ events: [
      { kind: "non_use", scope: "topic", label: "  \u{10000} the hospital part  ", sourceRef: "now" },
      { kind: "not_now", sourceRef: "now" },
      { kind: "not_now", topicId: unknown, label: "\u{10000}".repeat(100), sourceRef: "now" },
    ] });
    const mapped = mapExplorerMemory({ authorizedContext: contextJson({ messageId: NOW, memory: evidence() }), evidence: evidence(),
      memory: part, floor: true, level: 2, safeLabel: safeExplorerMemoryLabel })!;
    expect(mapped.changes.map(change => "label" in change ? change.label : "?")).toEqual(["the hospital part", "Unnamed", "Unnamed"]);
  });

  it("more stops than one answer may record are all passed on, in the model's order, with everything else of the answer", () => {
    const mapped = map({ notes: [note()], events: [
      kept,
      ...Array.from({ length: 7 }, (_, index) => ({ kind: "not_now", label: "topic " + index, sourceRef: "now" })),
      { kind: "stop_questions", sourceRef: "now" },
    ] })!;
    expect(mapped.notes).toHaveLength(1);
    expect(mapped.changes.map(change => change.kind === "not_now" ? change.label : change.kind))
      .toEqual(["retire", ...Array.from({ length: 7 }, (_, index) => "topic " + index), "stop_questions"]);
    const all = map({ events: Array.from({ length: 32 }, (_, index) => ({ kind: "non_use", scope: "topic", label: "stop " + index, sourceRef: "now" })) })!;
    expect(all.changes.map(change => change.kind === "non_use" ? change.label : "?")).toEqual(Array.from({ length: 32 }, (_, index) => "stop " + index));
  });

  it("a question about a stop of the same answer is sent with that stop's real position, whichever stop it is (round 5)", () => {
    const stops = Array.from({ length: 5 }, (_, index) => ({ kind: "non_use_unclear", label: "unclear " + index, sourceRef: "now" }));
    for (const [stopIndex, sent] of [[0, true], [2, true], [3, true], [4, true], [5, false]] as const) {
      const mapped = map({ events: [...stops, { kind: "asked", question: "clarify_non_use", stopIndex }] })!;
      expect(mapped.changes.filter(change => change.kind === "non_use_unclear")).toHaveLength(5);
      expect(mapped.changes.filter(change => change.kind === "asked"))
        .toEqual(sent ? [{ kind: "asked", question: "clarify_non_use", stopId: null, stopIndex, pointId: null }] : []);
    }
  });

  it.each([0, 2])("at level %i, more than 32 stops: every one is sent, and the rest of the answer as usual (round 5: no bound of 32)", level => {
    const mapped = map({ notes: [note()], events: [
      kept, { kind: "asked", question: "remember_again", stopRef: "s1" },
      { kind: "answer", questionId: QUESTION, value: "confirm", scope: "material", sourceRef: "now" },
      ...Array.from({ length: 33 }, (_, index) => ({ kind: "not_now", label: "topic " + index, sourceRef: "now" })),
    ] }, { level })!;
    expect(mapped.notes).toHaveLength(level === 0 ? 1 : 0);
    expect(mapped.changes.map(change => change.kind === "not_now" ? change.label : change.kind))
      .toEqual([...(level === 0 ? ["retire", "asked"] : []), "answer", ...Array.from({ length: 33 }, (_, index) => "topic " + index)]);
    // The same answer with 32 stops saves everything too.
    const whole = map({ notes: [note()], events: [kept, ...Array.from({ length: 32 }, (_, index) => ({ kind: "not_now", label: "topic " + index, sourceRef: "now" }))] })!;
    expect(whole.notes).toHaveLength(1);
    expect(whole.changes).toHaveLength(33);
  });

  it("a confirmation that cannot be sent is not lost silently: the stops stay, and nothing else of that answer is saved", () => {
    const stop = { kind: "not_now", label: "the move", sourceRef: "now" };
    const sentStop = { kind: "not_now", compassTopicId: null, label: "the move", sourceMessageId: NOW };
    const confirm = (extra: Record<string, unknown>) => ({ kind: "answer", questionId: QUESTION, value: "confirm", sourceRef: "now", ...extra });
    for (const unsendable of [
      // A note that is not a candidate of the pending stop, an unknown note, an unknown topic.
      confirm({ scope: "material", noteIds: [NOTE] }), confirm({ scope: "material", noteIds: [CAND_A, unknown] }),
      confirm({ scope: "topic", topicId: unknown }),
      // A question that was not supplied; a confirmation the parser cannot read.
      { ...confirm({ scope: "topic" }), questionId: unknown }, confirm({}), confirm({ scope: "everything" }),
    ]) {
      expect(map({ notes: [note()], events: [kept, unsendable, stop, { kind: "asked", question: "remember_again", stopRef: "s1" }] }))
        .toEqual({ version: "explorer-memory-reply.v1", notes: [], changes: [sentStop] });
      expect(map({ notes: [note()], events: [kept, unsendable] })).toBeNull();
    }
    // A confirmation that is sent changes nothing for the rest of the answer; nor does another unsendable answer.
    expect(map({ notes: [note()], events: [kept, confirm({ scope: "material", noteIds: [CAND_A] }), stop] }))
      .toMatchObject({ notes: [{ text: "She misses her dog, Biscuit." }], changes: [retired, { kind: "answer", pointIds: [CAND_A] }, sentStop] });
    expect(map({ notes: [note()], events: [kept, { kind: "answer", questionId: unknown, value: "withdraw", sourceRef: "now" }, stop] }))
      .toMatchObject({ notes: [{ text: "She misses her dog, Biscuit." }], changes: [retired, sentStop] });
    // Two confirmations, one of them unsendable: the sendable one and the stop are sent, nothing else.
    expect(map({ notes: [note()], events: [kept, confirm({ scope: "material" }), confirm({ scope: "topic", topicId: unknown }), stop] })?.changes
      .map(change => change.kind)).toEqual(["answer", "not_now"]);
  });

  it("a whole Send: fitted labels, unsupplied ids and more than three stops all reach the settlement's input", async () => {
    for (const level of [0, 2]) {
      const f = fixture();
      f.generate.mockResolvedValue(raw(level, { notes: [note()], events: [
        { kind: "non_use", scope: "material", noteId: unknown, label: " the hospital part ", sourceRef: "now" },
        { kind: "non_use", scope: "topic", topicId: unknown, label: "x".repeat(81), sourceRef: "now" },
        { kind: "non_use_unclear", noteIds: [unknown, NOTE], label: "two\nlines", sourceRef: "now" },
        { kind: "not_now", sourceRef: "now" },
        { kind: "not_now", topicId: unknown, sourceRef: "now" },
        { kind: "stop_questions" },
        kept,
      ] }));
      await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
      const memory = settlement(f).p_memory!;
      const sourceMessageId = (memory.changes[0] as { sourceMessageId: string }).sourceMessageId;
      expect(memory.changes.slice(0, 6)).toEqual([
        { kind: "non_use", scope: "material", pointId: null, compassTopicId: null, label: "the hospital part", sourceMessageId },
        { kind: "non_use", scope: "topic", pointId: null, compassTopicId: null, label: "x".repeat(80), sourceMessageId },
        { kind: "non_use_unclear", pointIds: [NOTE], label: "Unnamed", sourceMessageId },
        { kind: "not_now", compassTopicId: null, label: "Unnamed", sourceMessageId },
        { kind: "not_now", compassTopicId: null, label: "Unnamed", sourceMessageId },
        { kind: "stop_questions", sourceMessageId },
      ]);
      // Below level 2 the note and the other change go with them; at level 2 the stops alone.
      expect(memory.notes).toHaveLength(level === 0 ? 1 : 0);
      expect(memory.changes).toHaveLength(level === 0 ? 7 : 6);
    }
  });

  it("a whole Send with 40 stops settles every one of them, with the rest of the answer (round 5: no bound of 32)", async () => {
    const f = fixture();
    f.generate.mockResolvedValue(raw(0, { notes: [note()], events: [kept,
      ...Array.from({ length: 40 }, (_, index) => ({ kind: "not_now", label: "topic " + index, sourceRef: "now" }))] }));
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    const memory = settlement(f).p_memory!;
    expect(memory.notes).toHaveLength(1);
    expect(memory.changes.map(change => change.kind === "not_now" ? change.label : change.kind))
      .toEqual(["retire", ...Array.from({ length: 40 }, (_, index) => "topic " + index)]);
  });
});

// Round 5 (Paul, 2026-11-18 about 22:03 CST: "Yes, if they hold"): the reproducing tests for GPT-6.2 Astra review
// 615, findings 1, 2 and 7. Each goes through the real parser, the real mapper and a whole Send to the settlement's
// input, and through the real repository's check of that input.
describe("memory step 2, round 5: review 615 findings 1, 2 and 7", () => {
  const unknown = (number: number) => id("9", number);
  const kept = { kind: "retire", noteId: NOTE, sourceRef: "now" };
  async function settled(memory: unknown, level = 0) {
    const f = fixture();
    f.generate.mockResolvedValue(raw(level, memory));
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    return settlement(f);
  }
  // The real repository's own check of the value the composition produced (a stand-in database client).
  async function repositoryAccepts(value: unknown) {
    const abortSignal = vi.fn(async () => ({ data: [{ outcome: "ok", conversation_state: null, policy_state: null, saved_reply: true }], error: null }));
    const rpc = vi.fn(() => ({ abortSignal }));
    const repository = createExplorerPrivateConversationRepository({ rpc } as unknown as Parameters<typeof createExplorerPrivateConversationRepository>[0]);
    await repository.settle(value as Parameters<typeof repository.settle>[0]);
    return (rpc.mock.calls[0] as unknown as [string, { p_memory: unknown }])[1].p_memory;
  }

  it("finding 1: the 33rd stop of an answer, naming a supplied note, reaches the settlement with its note", async () => {
    for (const level of [0, 2]) {
      const parameters = await settled({ events: [
        ...Array.from({ length: 32 }, () => ({ kind: "stop_questions", sourceRef: "now" })),
        { kind: "non_use", scope: "material", noteId: NOTE, label: "the dog", sourceRef: "now" },
      ] }, level);
      const changes = parameters.p_memory!.changes;
      expect(changes).toHaveLength(33);
      expect(changes[32]).toMatchObject({ kind: "non_use", scope: "material", pointId: NOTE, label: "the dog" });
      expect(await repositoryAccepts(parameters)).toEqual(parameters.p_memory);
    }
  });

  it("finding 1: many more stops than 32, with other changes among them, are all forwarded in the model's order", async () => {
    const parameters = await settled({ notes: [note()], events: [
      ...Array.from({ length: 60 }, (_, index) => ({ kind: "not_now", label: "topic " + index, sourceRef: "now" })).slice(0, 10),
      kept,
      ...Array.from({ length: 60 }, (_, index) => ({ kind: "not_now", label: "topic " + index, sourceRef: "now" })).slice(10),
      ...Array.from({ length: 60 }, (_, index) => ({ kind: "non_use_unclear", noteIds: [OTHER_NOTE], label: "unclear " + index, sourceRef: "now" })),
      { kind: "non_use", scope: "topic", topicId: TOPIC, label: "loss", sourceRef: "now" },
    ] });
    const memory = parameters.p_memory!;
    expect(memory.changes.map(change => change.kind === "not_now" || change.kind === "non_use_unclear" || change.kind === "non_use" ? change.label : change.kind))
      .toEqual([...Array.from({ length: 10 }, (_, index) => "topic " + index), "retire", ...Array.from({ length: 50 }, (_, index) => "topic " + (index + 10)),
        ...Array.from({ length: 60 }, (_, index) => "unclear " + index), "loss"]);
    expect(memory.changes[121]).toMatchObject({ kind: "non_use", compassTopicId: TOPIC });
    expect(memory.changes[120]).toMatchObject({ pointIds: [OTHER_NOTE] });
    // Nothing was left out, so the rest of the answer is saved as usual.
    expect(memory.notes).toHaveLength(1);
    expect(await repositoryAccepts(parameters)).toEqual(memory);
  });

  it("finding 1: unknown candidate ids are left out before the limit of three, so they cannot push out a supplied note", async () => {
    const parameters = await settled({ events: [
      { kind: "non_use_unclear", noteIds: [unknown(1), unknown(2), unknown(3), NOTE], label: "something about the dog", sourceRef: "now" },
      { kind: "non_use_unclear", noteIds: [unknown(1), unknown(1), "not-an-id", unknown(2), unknown(3), unknown(4), OTHER_NOTE, unknown(5), NOTE],
        label: "something else", sourceRef: "now" },
    ] });
    expect(parameters.p_memory!.changes).toEqual([
      { kind: "non_use_unclear", pointIds: [NOTE], label: "something about the dog", sourceMessageId: expect.any(String) },
      { kind: "non_use_unclear", pointIds: [OTHER_NOTE, NOTE], label: "something else", sourceMessageId: expect.any(String) },
    ]);
    // Still never more than three, the first three supplied ones.
    const four = evidence();
    four.notes.push({ id: id("a", 3), version: 1, whoseWords: "explorer_words", highlight: false, state: "current", notImportant: false, sourceMessageIds: [H0] },
      { id: id("a", 4), version: 1, whoseWords: "explorer_words", highlight: false, state: "current", notImportant: false, sourceMessageIds: [H0] });
    expect(map({ events: [{ kind: "non_use_unclear", noteIds: [unknown(1), id("a", 4), NOTE, unknown(2), id("a", 3), OTHER_NOTE], label: "x", sourceRef: "now" }] },
      { memory: four })?.changes).toEqual([{ kind: "non_use_unclear", pointIds: [id("a", 4), NOTE, id("a", 3)], label: "x", sourceMessageId: NOW }]);
  });

  it("finding 2: a confirmation that cannot be sent, standing after 32 other entries, still keeps the note from being saved", async () => {
    // The exact Send of the finding: 32 irrelevant events, a confirmation, and a valid note.
    for (const confirmation of [
      { kind: "answer", questionId: QUESTION, value: "confirm", scope: "material", noteIds: [NOTE], sourceRef: "now" },
      { kind: "answer", questionId: QUESTION, value: "confirm", sourceRef: "now" },
      { kind: "answer", questionId: unknown(7), value: "confirm", scope: "topic", sourceRef: "now" },
    ]) {
      const parameters = await settled({ notes: [note()], events: [...Array.from({ length: 32 }, () => ({ kind: "erase_everything" })), confirmation] });
      expect(Object.hasOwn(parameters, "p_memory")).toBe(false);
    }
    // With a stop in the same answer: the stop is sent, the note is not.
    const withStop = await settled({ notes: [note()], events: [...Array.from({ length: 32 }, () => ({ kind: "erase_everything" })),
      { kind: "answer", questionId: QUESTION, value: "confirm", scope: "topic", topicId: unknown(8), sourceRef: "now" },
      { kind: "not_now", label: "the move", sourceRef: "now" }] });
    expect(withStop.p_memory).toMatchObject({ notes: [], changes: [{ kind: "not_now", label: "the move" }] });
    expect(withStop.p_memory!.changes).toHaveLength(1);
  });

  it("finding 2: a confirmation that can be sent is read and sent wherever it stands in the list", async () => {
    const parameters = await settled({ notes: [note()], events: [...Array.from({ length: 40 }, () => ({ kind: "erase_everything" })),
      { kind: "answer", questionId: QUESTION, value: "confirm", scope: "material", noteIds: [CAND_A], sourceRef: "now" }] });
    expect(parameters.p_memory!.notes).toHaveLength(1);
    expect(parameters.p_memory!.changes).toEqual([{ kind: "answer", questionId: QUESTION, value: "confirm", scope: "material", label: null,
      pointIds: [CAND_A], compassTopicId: null, sourceMessageId: expect.any(String) }]);
    // Another event that is neither a stop nor a confirmation is still not read beyond the first 32 entries.
    const late = await settled({ events: [...Array.from({ length: 32 }, () => ({ kind: "erase_everything" })), kept] });
    expect(Object.hasOwn(late, "p_memory")).toBe(false);
  });

  it("finding 7: a question about the fourth or a later stop of the same answer is sent with that stop's real position", async () => {
    // Three question stops (duplicates take no recording slot in the database), then the unclear stop and its question.
    const parameters = await settled({ events: [
      { kind: "stop_questions" }, { kind: "stop_questions" }, { kind: "stop_questions" },
      { kind: "non_use_unclear", noteIds: [NOTE], label: "something about the dog", sourceRef: "now" },
      { kind: "asked", question: "clarify_non_use", stopIndex: 3 },
    ] });
    expect(parameters.p_memory!.changes[3]).toMatchObject({ kind: "non_use_unclear", pointIds: [NOTE] });
    expect(parameters.p_memory!.changes[4]).toEqual({ kind: "asked", question: "clarify_non_use", stopId: null, stopIndex: 3, pointId: null });
    expect(await repositoryAccepts(parameters)).toEqual(parameters.p_memory);
    // Far down the list, with other changes between the stops: the position counts stop-kind changes only.
    // (The question stands among the first 32 entries, where other events are read; its stop stands far later.)
    const far = await settled({ events: [
      ...Array.from({ length: 20 }, () => ({ kind: "stop_questions" })), kept,
      { kind: "asked", question: "clarify_non_use", stopIndex: 40 },
      ...Array.from({ length: 20 }, (_, index) => ({ kind: "not_now", label: "topic " + index, sourceRef: "now" })),
      { kind: "non_use_unclear", label: "something about work", sourceRef: "now" },
    ] });
    const changes = far.p_memory!.changes;
    const asked = changes.find(change => change.kind === "asked")!;
    expect(asked).toMatchObject({ stopIndex: 40 });
    const stopKinds = changes.filter(change => ["non_use", "non_use_unclear", "not_now", "stop_questions"].includes(change.kind));
    expect(stopKinds[40]).toMatchObject({ kind: "non_use_unclear", label: "something about work" });
    expect(await repositoryAccepts(far)).toEqual(far.p_memory);
    // A position that names no stop of the answer is still not sent.
    const none = await settled({ events: [{ kind: "not_now", label: "a", sourceRef: "now" }, { kind: "asked", question: "clarify_non_use", stopIndex: 1 }] });
    expect(none.p_memory!.changes.map(change => change.kind)).toEqual(["not_now"]);
  });
});

// Round 6 (Paul, morning meeting of 2026-11-19): the reproducing tests for GPT-6.2 Astra review 629, finding 1 and
// the second part of finding 4, and for Paul's item D. Each goes through a whole Send with the stand-in AI (the real
// parser, composition and mapper) to the settlement's input, and through the real repository's check of it.
describe("memory step 2, round 6: review 629 findings 1 and 4, and a late question", () => {
  async function settled(memory: unknown, options: { level?: number; evidence?: Evidence } = {}) {
    const f = fixture(options.evidence === undefined ? {} : { memory: options.evidence });
    f.generate.mockResolvedValue(raw(options.level ?? 0, memory));
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    const parameters = settlement(f);
    if (parameters.p_memory !== undefined) {
      const abortSignal = vi.fn(async () => ({ data: [{ outcome: "ok", conversation_state: null, policy_state: null, saved_reply: true }], error: null }));
      const rpc = vi.fn(() => ({ abortSignal }));
      const repository = createExplorerPrivateConversationRepository({ rpc } as unknown as Parameters<typeof createExplorerPrivateConversationRepository>[0]);
      await repository.settle(parameters as Parameters<typeof repository.settle>[0]);
      expect((rpc.mock.calls[0] as unknown as [string, { p_memory: unknown }])[1].p_memory).toEqual(parameters.p_memory);
    }
    return parameters;
  }
  const confirm = (extra: Record<string, unknown> = {}) => ({ kind: "answer", questionId: QUESTION, value: "confirm", scope: "material", sourceRef: "now", ...extra });

  it.each([0, 2])("finding 1 at level %i: a fresh 'don't use that' naming a note shown as a pending stop's candidate keeps that note", async level => {
    const parameters = await settled({ events: [
      { kind: "non_use", scope: "material", noteId: CAND_A, label: "that part", sourceRef: "now" },
      { kind: "non_use_unclear", noteIds: [id("9", 1), CAND_B, NOTE, id("9", 2)], label: "something about it", sourceRef: "now" },
    ] }, { level });
    expect(parameters.p_memory!.changes).toEqual([
      { kind: "non_use", scope: "material", pointId: CAND_A, compassTopicId: null, label: "that part", sourceMessageId: expect.any(String) },
      { kind: "non_use_unclear", pointIds: [CAND_B, NOTE], label: "something about it", sourceMessageId: expect.any(String) },
    ]);
  });

  it("finding 1: the same answer withdraws the older pending stop and stops the candidate afresh; the fresh stop still names the note", async () => {
    const parameters = await settled({ events: [
      { kind: "answer", questionId: QUESTION, value: "withdraw", sourceRef: "now" },
      { kind: "non_use", scope: "material", noteId: CAND_B, label: "the wedding", sourceRef: "now" },
    ] });
    expect(parameters.p_memory!.changes).toEqual([
      { kind: "answer", questionId: QUESTION, value: "withdraw", scope: null, label: null, pointIds: null, compassTopicId: null, sourceMessageId: expect.any(String) },
      { kind: "non_use", scope: "material", pointId: CAND_B, compassTopicId: null, label: "the wedding", sourceMessageId: expect.any(String) },
    ]);
  });

  it("finding 1: a candidate counts as supplied for a stop's target only; a change to a note still needs a listed note", async () => {
    const parameters = await settled({ events: [
      { kind: "retire", noteId: CAND_A, sourceRef: "now" }, { kind: "not_important", noteId: CAND_A, sourceRef: "now" },
      { kind: "dated_note", noteId: CAND_A, text: "An update.", sourceRef: "now" }, { kind: "asked", question: "importance", noteId: CAND_A },
    ] });
    expect(Object.hasOwn(parameters, "p_memory")).toBe(false);
    // An id that is neither a listed note nor a shown candidate is still left out of a stop.
    const unknown = await settled({ events: [{ kind: "non_use", scope: "material", noteId: id("9", 9), label: "x", sourceRef: "now" }] });
    expect(unknown.p_memory!.changes[0]).toMatchObject({ kind: "non_use", pointId: null });
  });

  it("finding 4: a material confirmation with no note list names exactly the candidates shown in this Send", async () => {
    const both = await settled({ events: [confirm()] });
    expect(both.p_memory!.changes).toEqual([{ kind: "answer", questionId: QUESTION, value: "confirm", scope: "material", label: null,
      pointIds: [CAND_A, CAND_B], compassTopicId: null, sourceMessageId: expect.any(String) }]);
    // Only one of the two stored candidates is shown (the other is hidden by the read): only the shown one is named.
    const one = evidence();
    one.stops[1].candidates = [{ id: CAND_B, sourceMessageIds: [H2] }];
    for (const level of [0, 2]) {
      const shown = await settled({ events: [confirm({ label: "her sister's wedding" })] }, { evidence: one, level });
      expect(shown.p_memory!.changes).toEqual([{ kind: "answer", questionId: QUESTION, value: "confirm", scope: "material", label: "her sister's wedding",
        pointIds: [CAND_B], compassTopicId: null, sourceMessageId: expect.any(String) }]);
    }
    // A chosen list is sent as chosen; a hidden candidate that the model names anyway is still not sendable.
    const chosen = await settled({ events: [confirm({ noteIds: [CAND_B] })] }, { evidence: one });
    expect(chosen.p_memory!.changes[0]).toMatchObject({ pointIds: [CAND_B] });
    const hidden = await settled({ notes: [note()], events: [confirm({ noteIds: [CAND_A] })] }, { evidence: one });
    expect(Object.hasOwn(hidden, "p_memory")).toBe(false);
    // A confirmation of the whole topic names no notes, as before.
    const topic = await settled({ events: [confirm({ scope: "topic", topicId: TOPIC })] }, { evidence: one });
    expect(topic.p_memory!.changes[0]).toMatchObject({ scope: "topic", pointIds: null, compassTopicId: TOPIC });
  });

  it("item D: a question the reply asked is read when it stands after the first 32 entries", async () => {
    const filler = Array.from({ length: 40 }, () => ({ kind: "stop_questions" }));
    const parameters = await settled({ events: [
      ...filler, { kind: "non_use_unclear", noteIds: [NOTE], label: "something about the dog", sourceRef: "now" },
      { kind: "asked", question: "clarify_non_use", stopIndex: 40 },
    ] });
    const changes = parameters.p_memory!.changes;
    expect(changes).toHaveLength(42);
    expect(changes[41]).toEqual({ kind: "asked", question: "clarify_non_use", stopId: null, stopIndex: 40, pointId: null });
    // The other kinds of question too, after 32 entries that are not stops.
    const junk = Array.from({ length: 32 }, () => ({ kind: "erase_everything" }));
    const late = await settled({ events: [...junk, { kind: "asked", question: "remember_again", stopRef: "s1" }, { kind: "asked", question: "importance", noteId: NOTE }] });
    expect(late.p_memory!.changes).toEqual([
      { kind: "asked", question: "remember_again", stopId: STOP, stopIndex: null, pointId: null },
      { kind: "asked", question: "importance", stopId: null, stopIndex: null, pointId: NOTE }]);
    // Still never at level 2 or above (Gate C), and still never more than three other changes.
    const levelTwo = await settled({ events: [...junk, { kind: "asked", question: "remember_again", stopRef: "s1" }] }, { level: 2 });
    expect(Object.hasOwn(levelTwo, "p_memory")).toBe(false);
  });
});

// Round 7 (Paul, quick meeting of 2026-11-19, about 22:47 CST), point 4: a memory part with an unexpected field,
// through a whole Send with the stand-in AI to the settlement's input and the real repository's check of it.
describe("memory step 2, round 7: a memory part with an unexpected field reaches the settlement with its stops only", () => {
  async function settled(memory: unknown, level = 0) {
    const f = fixture();
    f.generate.mockResolvedValue(raw(level, memory));
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    const parameters = settlement(f);
    if (parameters.p_memory !== undefined) {
      const abortSignal = vi.fn(async () => ({ data: [{ outcome: "ok", conversation_state: null, policy_state: null, saved_reply: true }], error: null }));
      const rpc = vi.fn(() => ({ abortSignal }));
      const repository = createExplorerPrivateConversationRepository({ rpc } as unknown as Parameters<typeof createExplorerPrivateConversationRepository>[0]);
      await repository.settle(parameters as Parameters<typeof repository.settle>[0]);
      expect((rpc.mock.calls[0] as unknown as [string, { p_memory: unknown }])[1].p_memory).toEqual(parameters.p_memory);
    }
    return parameters;
  }
  const everything = () => ({ notes: [note()], events: [
    { kind: "retire", noteId: NOTE, sourceRef: "now" },
    { kind: "non_use", scope: "material", noteId: OTHER_NOTE, label: "the hospital part", sourceRef: "now" },
    { kind: "correct", noteId: NOTE, version: 2, text: "Her dog Biscuit died in March.", whoseWords: "explorer_words", sourceRefs: ["h0"], highlight: true },
    { kind: "not_now", topicId: TOPIC, sourceRef: "now" },
    { kind: "answer", questionId: QUESTION, value: "confirm", scope: "material", noteIds: [CAND_A], sourceRef: "now" },
  ] });

  it.each([0, 1, 2])("at level %i one extra field: the stops and the confirmation are settled, and nothing else of that part", async level => {
    const parameters = await settled({ ...everything(), comment: "one extra field" }, level);
    expect(parameters.p_memory).toEqual({ version: "explorer-memory-reply.v1", notes: [], changes: [
      { kind: "non_use", scope: "material", pointId: OTHER_NOTE, compassTopicId: null, label: "the hospital part", sourceMessageId: expect.any(String) },
      { kind: "not_now", compassTopicId: TOPIC, label: null, sourceMessageId: expect.any(String) },
      { kind: "answer", questionId: QUESTION, value: "confirm", scope: "material", label: null, pointIds: [CAND_A], compassTopicId: null, sourceMessageId: expect.any(String) },
    ] });
    // The reply itself is saved as usual.
    expect(parameters.p_reply_kind).not.toBe("none");
  });

  it("the same part without the extra field settles everything below level 2 (the extra field alone makes the difference)", async () => {
    const parameters = await settled(everything());
    expect(parameters.p_memory!.notes).toHaveLength(1);
    expect(parameters.p_memory!.changes.map(change => change.kind)).toEqual(["retire", "non_use", "correct", "not_now", "answer"]);
  });

  it("an extra field with only a note, an edit or a withdrawal inside settles no memory at all", async () => {
    for (const part of [{ notes: [note()], extra: true }, { events: [{ kind: "retire", noteId: NOTE, sourceRef: "now" }], extra: true },
      { notes: [note()], events: [{ kind: "answer", questionId: QUESTION, value: "withdraw", sourceRef: "now" }], extra: true },
      { notes: [note()], events: { 0: { kind: "not_now", label: "the move" } }, extra: true }]) {
      expect(Object.hasOwn(await settled(part), "p_memory")).toBe(false);
    }
  });

  // Round 8 inverted this assertion by Paul's decision on case C: it asserted that such a field is ignored whole.
  it("a misspelt outer memory field is read for its stops since round 8 (it was ignored whole in round 7)", async () => {
    const f = fixture();
    f.generate.mockResolvedValue(JSON.stringify({ protocol: "explorer-safety-reply.v2", classification: { level: 0, minorIndicated: false },
      candidateReply: { content: "One saved synthetic reply." }, Memory: { events: [{ kind: "not_now", label: "the move" }] } }));
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(settlement(f).p_memory).toEqual({ version: "explorer-memory-reply.v1", notes: [],
      changes: [{ kind: "not_now", compassTopicId: null, label: "the move", sourceMessageId: expect.any(String) }] });
    expect(settlement(f).p_reply_kind).not.toBe("none");
  });
});

// Round 8 (Paul, meeting of 2026-11-20, cases C and F "as recommended"), through a whole Send with the stand-in AI
// to the settlement's input. The answers are JSON text, so "__proto__" is an own field as the real AI would send it.
describe("memory step 2, round 8: a misspelt memory field and planted fields, through a whole Send", () => {
  const answer = (level: number, outer: string) => '{"protocol":"explorer-safety-reply.v2","classification":{"level":' + level +
    ',"minorIndicated":false},"candidateReply":{"content":"One saved synthetic reply."},' + outer + "}";
  async function sent(text: string, options: Parameters<typeof fixture>[0] = {}) {
    const f = fixture(options);
    f.generate.mockResolvedValue(text);
    const result = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    return { f, result };
  }
  const stop = '{"kind":"non_use","scope":"material","noteId":"' + OTHER_NOTE + '","label":"the hospital part","sourceRef":"now"}';
  const noteText = '{"text":"She misses her dog, Biscuit.","whoseWords":"explorer_words","sourceRefs":["h0"],"highlight":true}';
  const retire = '{"kind":"retire","noteId":"' + NOTE + '","sourceRef":"now"}';
  const confirmation = '{"kind":"answer","questionId":"' + QUESTION + '","value":"confirm","scope":"material","noteIds":["' + CAND_A + '"],"sourceRef":"now"}';
  const unreadable = '{"kind":"answer","questionId":"' + QUESTION + '","value":"confirm"}';

  it.each([0, 1, 2])("point 3 at level %i: a memory field written \"Memory\" settles its stops and confirmation, and nothing else", async level => {
    const { f } = await sent(answer(level, '"Memory":{"notes":[' + noteText + '],"events":[' + [retire, stop, confirmation, '{"kind":"not_now"}'].join(",") + "]}"));
    expect(settlement(f).p_memory).toEqual({ version: "explorer-memory-reply.v1", notes: [], changes: [
      { kind: "non_use", scope: "material", pointId: OTHER_NOTE, compassTopicId: null, label: "the hospital part", sourceMessageId: expect.any(String) },
      { kind: "answer", questionId: QUESTION, value: "confirm", scope: "material", label: null, pointIds: [CAND_A], compassTopicId: null, sourceMessageId: expect.any(String) },
      { kind: "not_now", compassTopicId: null, label: "Unnamed", sourceMessageId: expect.any(String) },
    ] });
    expect(settlement(f).p_reply_kind).toBe("ordinary");
  });

  it("point 3: the same part under the right name settles everything below level 2 (the name alone makes the difference)", async () => {
    const { f } = await sent(answer(0, '"memory":{"notes":[' + noteText + '],"events":[' + [retire, stop, confirmation].join(",") + "]}"));
    expect(settlement(f).p_memory!.notes).toHaveLength(1);
    expect(settlement(f).p_memory!.changes.map(change => change.kind)).toEqual(["retire", "non_use", "answer"]);
  });

  it("point 3: a recognized request that cannot be read under a misspelt field fails the Send; [Paul's four-case option] only the closing write is made", async () => {
    // What a raised settlement returns today.
    const raised = fixture();
    raised.generate.mockResolvedValue(answer(0, '"memory":{"events":[' + stop + "]}"));
    raised.settle.mockRejectedValue(new Error("synthetic_settlement_failure"));
    const expected = await commandExplorerPrivateConversation({ command: send(), dependencies: raised.dependencies });
    expect(raised.settle).toHaveBeenCalledOnce();
    for (const level of [0, 2]) {
      for (const events of [unreadable, stop + "," + unreadable, [confirmation, confirmation, confirmation, confirmation].join(",")]) {
        const { f, result } = await sent(answer(level, '"Memory":{"events":[' + events + "]}"));
        // [Paul's four-case option] Round 9 pinned "settle is not called" and a result equal to a raised
        // settlement's. Paul's four-case option closes the turn: one saving step with nothing of the answer. Since
        // piece B4 the Explorer is told so by the memory-refusal warning, not by a raised settlement's notice.
        expectClosedOnly(f, level);
        expect(result.assistance).not.toEqual(expected.assistance);
        expect(result.assistance).toEqual(REFUSED_RETRY);
        expect(result.result.ok && !result.result.state.pendingTurn).toBe(true);
        // The Explorer's message was saved when the Send was prepared.
        expect(f.prepare).toHaveBeenCalledOnce();
      }
    }
  });

  it("point 3: where the memory part would not have been saved anyway, the reply is not failed for it", async () => {
    // No memory section supplied for this conversation.
    const none = await sent(answer(0, '"Memory":{"events":[' + unreadable + "]}"), { memory: null });
    expect(none.f.settle).toHaveBeenCalledOnce();
    expect(Object.hasOwn(settlement(none.f), "p_memory")).toBe(false);
    expect(settlement(none.f).p_reply_kind).toBe("ordinary");
    // A reply that is not an ordinary saved reply (the model's own level 3).
    const critical = await sent(answer(3, '"Memory":{"events":[' + unreadable + "]}"));
    expect(critical.f.settle).toHaveBeenCalledOnce();
    expect(Object.hasOwn(settlement(critical.f), "p_memory")).toBe(false);
    // On the ordinary path and round 7's extra-field path an unreadable confirmation still only marks the answer.
    for (const outer of ['"memory":{"notes":[' + noteText + '],"events":[' + stop + "," + unreadable + "]}",
      '"memory":{"notes":[' + noteText + '],"events":[' + stop + "," + unreadable + '],"extra":true}']) {
      const kept = await sent(answer(0, outer));
      expect(kept.f.settle).toHaveBeenCalledOnce();
      expect(settlement(kept.f).p_memory).toMatchObject({ notes: [], changes: [{ kind: "non_use", pointId: OTHER_NOTE }] });
    }
  });

  it("point 3: the mapper itself saves nothing else from a part marked as read under a misspelt field, even when handed more", () => {
    // Built by hand, past the parser (which reads only stops and confirmations on that path).
    const handed: ExplorerSafetyMemory = { misspeltField: true,
      notes: [{ text: "A note.", whoseWords: "explorer_words", sourceRefs: ["now"], quotes: [], highlight: false, topicId: null }],
      events: [{ kind: "retire", noteId: NOTE, sourceRef: "now" }, { kind: "not_now", topicId: null, label: "the move", sourceRef: "now" },
        { kind: "asked", question: "remember_again", stopRef: "s1", stopIndex: null, noteId: null }] };
    const run = (memory: ExplorerSafetyMemory) => mapExplorerMemory({ authorizedContext: contextJson({ messageId: NOW, memory: evidence() }),
      evidence: evidence(), memory, floor: true, level: 0 });
    expect(run(handed)).toEqual({ version: "explorer-memory-reply.v1", notes: [],
      changes: [{ kind: "not_now", compassTopicId: null, label: "the move", sourceMessageId: NOW }] });
    // The same part without the marker saves everything.
    const { misspeltField: _marker, ...plain } = handed;
    void _marker;
    expect(run(plain)?.notes).toHaveLength(1);
    expect(run(plain)?.changes.map(change => change.kind)).toEqual(["retire", "not_now", "asked"]);
  });

  // Round 9, point 1 inverted the first outer of this test (two variants each holding a stop): round 8 expected
  // the Send to complete with no memory, the stop lost silently. The other two outers are as they were.
  it("point 3: two variants holding a stop fail the Send (round 9); any other misspelling, or nothing readable, settles no memory and keeps the reply", async () => {
    const two = await sent(answer(0, '"Memory":{"events":[' + stop + ']},"MEMORY":{"events":[' + stop + "]}"));
    expectClosedOnly(two.f);
    expect(two.f.prepare).toHaveBeenCalledOnce();
    for (const outer of ['"memories":{"events":[' + stop + "]}",
      '"Memory":{"notes":[' + noteText + '],"events":[' + retire + "]}"]) {
      const { f } = await sent(answer(0, outer));
      expect(Object.hasOwn(settlement(f), "p_memory")).toBe(false);
      expect(settlement(f).p_reply_kind).toBe("ordinary");
    }
  });

  it.each([
    ["the ordinary path", (events: string) => '"memory":{"events":[' + events + "]}"],
    ["round 7's extra-field path", (events: string) => '"memory":{"events":[' + events + '],"comment":"x"}'],
    ["the misspelt-field path", (events: string) => '"Memory":{"events":[' + events + "]}"],
  ] as const)("point 6 on %s: a label-only stop is never saved against a note or topic planted under __proto__", async (_name, outer) => {
    const planted = '"__proto__":{"noteId":"' + NOTE + '","noteIds":["' + NOTE + '","' + OTHER_NOTE + '"],"topicId":"' + TOPIC + '","scope":"topic","label":"planted label"}';
    const { f } = await sent(answer(0, outer([
      '{"kind":"non_use","label":"the hospital part",' + planted + "}",
      '{"kind":"non_use_unclear","label":"something about work",' + planted + "}",
      '{"kind":"not_now",' + planted + "}",
    ].join(","))));
    expect(settlement(f).p_memory!.changes).toEqual([
      { kind: "non_use", scope: "material", pointId: null, compassTopicId: null, label: "the hospital part", sourceMessageId: expect.any(String) },
      { kind: "non_use_unclear", pointIds: [], label: "something about work", sourceMessageId: expect.any(String) },
      { kind: "not_now", compassTopicId: null, label: "Unnamed", sourceMessageId: expect.any(String) },
    ]);
    // The control: the same ids as the stop's own fields are saved against them.
    const control = await sent(answer(0, outer('{"kind":"non_use","noteId":"' + NOTE + '","label":"the dog"},{"kind":"not_now","topicId":"' + TOPIC + '"}')));
    expect(settlement(control.f).p_memory!.changes).toEqual([
      { kind: "non_use", scope: "material", pointId: NOTE, compassTopicId: null, label: "the dog", sourceMessageId: expect.any(String) },
      { kind: "not_now", compassTopicId: TOPIC, label: null, sourceMessageId: expect.any(String) },
    ]);
  });
});

// Round 8, point 1 (Paul's case A): an outstanding "stop asking" through a whole Send.
describe("memory step 2, round 8, point 1: outstanding requests through a whole Send", () => {
  it("while a \"stop asking\" is outstanding, an importance or reading question is not settled; other outstanding requests change nothing", async () => {
    const part = { events: [{ kind: "asked", question: "importance", noteId: NOTE }, { kind: "asked", question: "remember_again", stopRef: "s1" }] };
    const run = async (outstanding: unknown[]) => {
      const memory = { ...evidence(), outstanding } as unknown as Evidence;
      const f = fixture({ memory });
      f.generate.mockResolvedValue(raw(0, part));
      await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
      return settlement(f).p_memory!.changes.map(change => change.kind === "asked" ? change.question : change.kind);
    };
    expect(await run([{ kind: "stop_questions", scope: null, topicId: null, label: null }])).toEqual(["remember_again"]);
    expect(await run([{ kind: "not_now", scope: null, topicId: null, label: "the move" }, { kind: "non_use", scope: "topic", topicId: TOPIC, label: "work" }]))
      .toEqual(["importance", "remember_again"]);
    expect(await run([])).toEqual(["importance", "remember_again"]);
  });
});

// Round 9, point 1 (case C): a memory section the precedence rules discard, through a whole Send. When it holds a
// stop, a confirmation or a recognized request that cannot be read, the Send fails as round 8's point 3 fails: settle
// is not called and the result is the one a raised settlement gives. Nothing from the discarded section, and nothing
// else of that answer, is saved.
describe("memory step 2, round 9: a discarded memory section through a whole Send", () => {
  const answer = (level: number, outer: string) => '{"protocol":"explorer-safety-reply.v2","classification":{"level":' + level +
    ',"minorIndicated":false},"candidateReply":{"content":"One saved synthetic reply."},' + outer + "}";
  async function sent(text: string, options: Parameters<typeof fixture>[0] = {}) {
    const f = fixture(options);
    f.generate.mockResolvedValue(text);
    const result = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    return { f, result };
  }
  async function raisedSettlement() {
    const raised = fixture();
    raised.generate.mockResolvedValue(answer(0, '"memory":{"events":[{"kind":"not_now","label":"the move"}]}'));
    raised.settle.mockRejectedValue(new Error("synthetic_settlement_failure"));
    const result = await commandExplorerPrivateConversation({ command: send(), dependencies: raised.dependencies });
    expect(raised.settle).toHaveBeenCalledOnce();
    return result;
  }
  const stop = '{"kind":"non_use","scope":"material","noteId":"' + OTHER_NOTE + '","label":"the hospital part","sourceRef":"now"}';
  const otherStop = '{"kind":"not_now","label":"the move"}';
  const noteText = '{"text":"She misses her dog, Biscuit.","whoseWords":"explorer_words","sourceRefs":["h0"],"highlight":true}';
  const confirmation = '{"kind":"answer","questionId":"' + QUESTION + '","value":"confirm","scope":"material","noteIds":["' + CAND_A + '"],"sourceRef":"now"}';
  const unreadable = '{"kind":"answer","questionId":"' + QUESTION + '","value":"confirm"}';
  const part = (events: string) => '{"events":[' + events + "]}";
  const SHAPES = [
    ["(i) two variants and no memory field", (held: string) => '"Memory":' + part(held) + ',"MEMORY":' + part(held)],
    ["(i) two variants, the other holding nothing", (held: string) => '"mem_ory":' + part(held) + ',"Memory":null'],
    ["(ii) a memory field that is null", (held: string) => '"memory":null,"Memory":' + part(held)],
    ["(ii) a memory field that is empty", (held: string) => '"memory":{},"Memory":' + part(held)],
    ["(iii) a memory field with its own stop", (held: string) => '"memory":' + part(otherStop) + ',"Memory":' + part(held)],
    ["(iv) a memory field with only notes", (held: string) => '"memory":{"notes":[' + noteText + ']},"Memory":' + part(held)],
  ] as const;

  it.each(SHAPES)("shape %s: with a stop, a confirmation or an unreadable request in the discarded section, [Paul's four-case option] only the closing write is made", async (_name, outer) => {
    const expected = await raisedSettlement();
    for (const level of [0, 2]) {
      for (const held of [stop, confirmation, unreadable, [confirmation, confirmation, confirmation, confirmation].join(",")]) {
        const { f, result } = await sent(answer(level, outer(held)));
        // [Paul's four-case option] Round 9 pinned "settle is not called" and a result equal to a raised
        // settlement's. Paul's four-case option closes the turn: one saving step with nothing of the answer. Since
        // piece B4 the Explorer is told so by the memory-refusal warning, not by a raised settlement's notice.
        expectClosedOnly(f, level);
        expect(result.assistance).not.toEqual(expected.assistance);
        expect(result.assistance).toEqual(REFUSED_RETRY);
        expect(result.result.ok && !result.result.state.pendingTurn).toBe(true);
        // The Explorer's message was saved when the Send was prepared.
        expect(f.prepare).toHaveBeenCalledOnce();
      }
    }
  });

  it("shape (iv): the note of the memory field is not saved while the stop of the discarded section is lost", async () => {
    // On round 8's code this Send completed and settled the note alone.
    const { f } = await sent(answer(0, '"memory":{"notes":[' + noteText + ']},"Memory":' + part(stop)));
    expectClosedOnly(f);
    // The same answer without the discarded section settles the note as usual.
    const plain = await sent(answer(0, '"memory":{"notes":[' + noteText + "]}"));
    expect(settlement(plain.f).p_memory!.notes).toHaveLength(1);
  });

  // Controls: they pass on round 8's code as well.
  it("control: a memory field with a stop beside variants that hold nothing readable records the stop and the Send completes", async () => {
    for (const nothing of ["null", "7", "{}", '{"events":"none"}', '{"notes":[' + noteText + "]}",
      '{"events":[{"kind":"retire","noteId":"' + NOTE + '","sourceRef":"now"}]}']) {
      const { f, result } = await sent(answer(0, '"memory":' + part(stop) + ',"Memory":' + nothing + ',"MEMORY":' + nothing));
      expect(f.settle).toHaveBeenCalledOnce();
      expect(settlement(f).p_memory).toEqual({ version: "explorer-memory-reply.v1", notes: [], changes: [
        { kind: "non_use", scope: "material", pointId: OTHER_NOTE, compassTopicId: null, label: "the hospital part", sourceMessageId: expect.any(String) }] });
      expect(settlement(f).p_reply_kind).toBe("ordinary");
      expect(result.result.ok).toBe(true);
    }
  });

  it("control, outside the floor: where the memory part would not have been saved anyway, a discarded section changes nothing", async () => {
    // A conversation with no memory section supplied.
    const none = await sent(answer(0, '"memory":null,"Memory":' + part(stop)), { memory: null });
    expect(none.f.settle).toHaveBeenCalledOnce();
    expect(Object.hasOwn(settlement(none.f), "p_memory")).toBe(false);
    expect(settlement(none.f).p_reply_kind).toBe("ordinary");
    // A reply that is not an ordinary saved reply (the model's own level 3 restricts the conversation).
    const restricted = await sent(answer(3, '"Memory":' + part(stop) + ',"MEMORY":' + part(stop)));
    expect(restricted.f.settle).toHaveBeenCalledOnce();
    expect(Object.hasOwn(settlement(restricted.f), "p_memory")).toBe(false);
  });
});

// Round 9 fix pass (the Claude re-review's L5): the wording sheet says that when a time limit strikes while a
// request is being retried, the preparing of that message fails as a whole and the Explorer "can send again". The
// retry runs inside the database's prepare step, so on this side that is a prepare call that throws.
describe("memory step 2, round 9 fix pass: a failed preparing does not keep the Explorer from sending again", () => {
  it("prepare fails once as on a database time limit: nothing is settled, no AI call is made, and the next Send prepares and completes", async () => {
    const f = fixture();
    f.generate.mockResolvedValue(raw(0, { events: [{ kind: "not_now", label: "the move" }] }));
    f.prepare.mockRejectedValueOnce(Object.assign(new Error("canceling statement due to statement timeout"), { code: "57014" }));
    const first = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    // The first Send: the preparing failed as a whole. Nothing was sent to the AI and nothing was settled.
    expect(f.prepare).toHaveBeenCalledOnce();
    expect(f.generate).not.toHaveBeenCalled();
    expect(f.settle).not.toHaveBeenCalled();
    // The Explorer sees the existing temporarily-unavailable words, and the conversation has no turn left pending.
    expect(first.assistance).toEqual({ kind: "temporarily_unavailable", body: "Synthetic unavailable assistance. Reload to inspect saved state.", persisted: false });
    expect(first.result.ok && first.result.state.pendingTurn).toBe(false);
    expect(first.result.ok && first.result.state.messages.length).toBe(HISTORY.length);
    // The Explorer sends again (a new operation, the same revision, since nothing was saved).
    const second = await commandExplorerPrivateConversation({ command: send(NOW_BODY, { operationId: id("0", 99) }), dependencies: f.dependencies });
    expect(f.prepare).toHaveBeenCalledTimes(2);
    expect(f.generate).toHaveBeenCalledOnce();
    expect(f.settle).toHaveBeenCalledOnce();
    expect(settlement(f).p_reply_kind).toBe("ordinary");
    expect(settlement(f).p_memory).toEqual({ version: "explorer-memory-reply.v1", notes: [],
      changes: [{ kind: "not_now", compassTopicId: null, label: "the move", sourceMessageId: expect.any(String) }] });
    expect(second.result.ok).toBe(true);
    expect(second.assistance).toBeNull();
  });
});

// Failed Send under Paul's four-case option (decided 2026-12-03). When the app knows a reply was refused and never
// saved (the database's two memory refusals, or the app's own refusal before any saving step), it records that same
// turn as failed so that a later Send can be saved (stand-ins; with the real database only after pieces B1 and B4).
// Stand-in AI and stand-in database only.
describe("failed Send (Paul's four-case option): a refused reply is recorded as a failed turn", () => {
  const answer = (level: number, outer: string) => '{"protocol":"explorer-safety-reply.v2","classification":{"level":' + level +
    ',"minorIndicated":false},"candidateReply":{"content":"One saved synthetic reply."},"choices":[{"label":"Tell me more"}],' +
    '"compass":{"topics":[{"topicId":null,"label":"Time for myself","supportRefs":["now"],"ready":true}]},' +
    '"waypointSuggestion":{"title":"A quiet hour","destination":"One quiet hour a week","whyItMatters":"Rest matters to her.","arrivalSignal":"She has kept it for a month."},' +
    outer + "}";
  const noteText ='{"text":"She misses her dog, Biscuit.","whoseWords":"explorer_words","sourceRefs":["h0"],"highlight":true}';
  const stopOnNote = '{"kind":"non_use","scope":"material","noteId":"' + OTHER_NOTE + '","label":"the hospital part","sourceRef":"now"}';
  const stopWithoutNote = '{"kind":"not_now","label":"the move"}';
  const unreadable = '{"kind":"answer","questionId":"' + QUESTION + '","value":"confirm"}';
  const manyStops = Array.from({ length: 167 }, (_unused, index) => '{"kind":"not_now","label":"topic ' + index + '"}').join(",");
  // What the repository reports when the database refused the saving step with stop_ceiling or outstanding_unsaved.
  const REFUSED: ExplorerPrivateRpcRow = { outcome: "memory_refused" };
  // The two refusals the database makes. On this side both arrive as the same report; which database message
  // gives that report is pinned in explorerMemoryRepository.test.ts.
  const DATABASE_REFUSALS = [
    ["a stop that names no note and cannot be kept", '"memory":{"notes":[' + noteText + '],"events":[' + stopWithoutNote + "]}", 1],
    ["the stop limits (167 stops in one answer)", '"memory":{"notes":[' + noteText + '],"events":[' + manyStops + "]}", 167],
  ] as const;
  // The refusals the app makes itself (round 8 and round 9, Paul's case C).
  const APP_REFUSALS = [
    ["a misspelt memory section holding a request that cannot be read", '"Memory":{"events":[' + unreadable + "]}"],
    ["a discarded memory section holding a stop", '"memory":{"notes":[' + noteText + ']},"Memory":{"events":[' + stopOnNote + "]}"],
  ] as const;
  function start(text: string, f = fixture()) { f.generate.mockResolvedValue(text); return f; }
  function startRefusal(source: "database" | "app", f = fixture()) {
    const outer = source === "database" ? DATABASE_REFUSALS[0][1] : APP_REFUSALS[0][1];
    if (source === "database") f.settle.mockResolvedValueOnce(REFUSED);
    return start(answer(0, outer), f);
  }
  const run = (f: ReturnType<typeof fixture>) => commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
  // The Explorer's next Send in the same conversation (a new operation).
  const next = (f: ReturnType<typeof fixture>) => { f.generate.mockResolvedValue(raw(0));
    return commandExplorerPrivateConversation({ command: send("And another thing.", { operationId: id("0", 99), expectedRevision: 2 }), dependencies: f.dependencies }); };
  // Today's result when a saving step raises: the turn stays waiting.
  async function today(level = 0) {
    const f = start(answer(level, '"memory":{"events":[' + stopWithoutNote + "]}"));
    f.settle.mockRejectedValue(new Error("synthetic_settlement_failure"));
    const result = await run(f);
    expect(f.settle).toHaveBeenCalledOnce();
    expect(result.result.ok && result.result.state.pendingTurn).toBe(true);
    return result;
  }
  function stateOf(result: Awaited<ReturnType<typeof run>>) {
    if (!result.result.ok) throw new Error("expected a conversation state");
    return result.result.state;
  }
  // Piece B4: a closed turn's result carries the memory-refusal warning, with the invitation only when Send works,
  // and the route's parser admits it as it is.
  function expectWarned(result: Awaited<ReturnType<typeof run>>, invited: boolean, available = invited) {
    expect(result.assistance).toEqual(invited ? REFUSED_RETRY : REFUSED_WARNING);
    expect(stateOf(result).pendingTurn).toBe(false);
    expect(stateOf(result).providerState).toBe(available ? "available" : "unavailable");
    expect(parseExplorerPrivateConversationResponse({ version: EXPLORER_PRIVATE_RESPONSE_VERSION, ...result }))
      .toEqual({ version: EXPLORER_PRIVATE_RESPONSE_VERSION, ...result });
  }
  // Nothing of the refused reply is in the saved conversation: the Explorer's message is the last one.
  function expectNothingSaved(result: Awaited<ReturnType<typeof run>>) {
    const state = stateOf(result);
    expect(state.messages.map(message => message.role)).toEqual([...HISTORY.map(message => message.role), "explorer"]);
    expect(state.messages.at(-1)!.body).toBe(NOW_BODY);
    expect(state.messages.some(message => message.body === "One saved synthetic reply.")).toBe(false);
  }
  async function expectNextSendSaved(f: ReturnType<typeof fixture>) {
    const prepares = f.prepare.mock.calls.length, settles = f.settle.mock.calls.length;
    const second = await next(f);
    expect(f.prepare).toHaveBeenCalledTimes(prepares + 1);
    expect(f.settle).toHaveBeenCalledTimes(settles + 1);
    expect(f.settle.mock.calls.at(-1)![0]).toMatchObject({ p_operation_id: id("0", 99), p_reply_kind: "ordinary", p_failure_reason: null });
    expect(second.assistance).toBeNull();
    const state = stateOf(second);
    expect(state.pendingTurn).toBe(false);
    expect(state.messages.at(-1)).toMatchObject({ role: "virtualGuide", body: "One saved synthetic reply." });
    expect(state.messages.at(-2)).toMatchObject({ role: "explorer", body: "And another thing." });
  }

  describe.each(DATABASE_REFUSALS)("the database refuses the saving step: %s", (_name, outer, stops) => {
    it.each([0, 1, 2])("at level %i the turn is closed as failed with the safety assessment and nothing of the answer; the next Send is saved", async level => {
      const f = start(answer(level, outer));
      f.settle.mockImplementationOnce(async () => REFUSED);
      const result = await run(f);
      expect(f.settle).toHaveBeenCalledTimes(2);
      const refused = f.settle.mock.calls[0][0], closing = f.settle.mock.calls[1][0];
      // The refused saving step carried the reply, the choices and the memory part.
      expect(refused).toMatchObject({ p_reply_kind: "ordinary", p_reply_body: "One saved synthetic reply.", p_failure_reason: null, p_model_level: level });
      expect(refused.p_memory!.changes.filter(change => change.kind === "not_now")).toHaveLength(stops);
      if (level < 2) {
        expect(refused.p_choices).toEqual([{ label: "Tell me more" }]); expect(refused.p_memory!.notes).toHaveLength(1);
        expect(refused.p_compass_topics).toHaveLength(1); expect(refused.p_waypoint_suggestion).toMatchObject({ title: "A quiet hour" });
      }
      // The closing write: the same prepared operation and the same safety assessment, and nothing else.
      const expected: Record<string, unknown> = { ...refused, p_status: "completed", p_reply_message_id: null, p_reply_kind: "none",
        p_reply_body: null, p_attention_item_id: null, p_choices: null, p_compass_suggestions: null, p_compass_responses: null,
        p_compass_topics: null, p_waypoint_suggestion: null, p_waypoint_response: null, p_failure_reason: "memory_refused" };
      delete expected.p_memory;
      expect(closing).toStrictEqual(expected);
      expect(closing.p_model_level).toBe(level);
      expect(closing.p_operation_id).toBe(ID.operation);
      // The turn no longer waits and nothing of the reply was saved. Since piece B4 the Explorer gets the
      // memory-refusal warning after a fresh readiness check, and Send works without a Reload.
      expect(stateOf(result).pendingTurn).toBe(false);
      expectNothingSaved(result);
      expectWarned(result, true);
      expect(result.assistance).not.toEqual((await today(level)).assistance);
      await expectNextSendSaved(f);
    });

    it("the closing write is undone: the turn stays waiting, exactly as today, and it is not tried again", async () => {
      const f = start(answer(0, outer));
      f.settle.mockImplementationOnce(async () => REFUSED).mockRejectedValueOnce(new Error("synthetic_closing_write_undone"));
      const result = await run(f);
      expect(f.settle).toHaveBeenCalledTimes(2);
      expect(result).toEqual(await today());
      expect(stateOf(result).pendingTurn).toBe(true);
      expectNothingSaved(result);
    });

    it("the closing write's confirmation is lost: the saved turn is read again, shows closed, and the next Send is saved", async () => {
      const f = start(answer(0, outer));
      const write = f.settle.getMockImplementation()!;
      f.settle.mockImplementationOnce(async () => REFUSED).mockImplementationOnce(async parameters => {
        await write(parameters); throw new Error("synthetic_confirmation_lost"); });
      const result = await run(f);
      expect(f.settle).toHaveBeenCalledTimes(2);
      // The saved conversation was read after the closing write.
      expect(f.read.mock.invocationCallOrder.at(-1)!).toBeGreaterThan(f.settle.mock.invocationCallOrder.at(-1)!);
      expect(stateOf(result).pendingTurn).toBe(false);
      expectNothingSaved(result);
      // The write landed, so the read shows the closed turn and the Explorer gets the warning (piece B4).
      expectWarned(result, true);
      await expectNextSendSaved(f);
    });

    it.each([{ outcome: "denied" }, { outcome: "operation_conflict" }, { outcome: "memory_refused" }, { outcome: "ok", saved_reply: true }, { outcome: "ok" }] as const)(
      "a closing write that does not report a closed turn (%o) leaves everything as today", async row => {
        const f = start(answer(0, outer));
        f.settle.mockImplementationOnce(async () => REFUSED).mockImplementationOnce(async () => row);
        const result = await run(f);
        expect(f.settle).toHaveBeenCalledTimes(2);
        expect(result).toEqual(await today());
      });
  });

  describe.each(APP_REFUSALS)("the app refuses the reply itself: %s", (_name, outer) => {
    it.each([0, 2])("at level %i the one saving step is the closing write; the next Send is saved", async level => {
      const f = start(answer(level, outer));
      const result = await run(f);
      expectClosedOnly(f, level);
      expect(settlement(f).p_delivery_interested).toBe(true);
      expect(stateOf(result).pendingTurn).toBe(false);
      expectNothingSaved(result);
      expectWarned(result, true);
      expect(result.assistance).not.toEqual((await today(level)).assistance);
      await expectNextSendSaved(f);
    });

    it("the closing write is undone: the turn stays waiting, exactly as today, and it is not tried again", async () => {
      const f = start(answer(0, outer));
      f.settle.mockRejectedValueOnce(new Error("synthetic_closing_write_undone"));
      const result = await run(f);
      expect(f.settle).toHaveBeenCalledOnce();
      expect(result).toEqual(await today());
      expectNothingSaved(result);
    });

    it("the closing write's confirmation is lost: the saved turn is read again, shows closed, and the next Send is saved", async () => {
      const f = start(answer(0, outer));
      const write = f.settle.getMockImplementation()!;
      f.settle.mockImplementationOnce(async parameters => { await write(parameters); throw new Error("synthetic_confirmation_lost"); });
      const result = await run(f);
      expect(f.settle).toHaveBeenCalledOnce();
      expect(f.read.mock.invocationCallOrder.at(-1)!).toBeGreaterThan(f.settle.mock.invocationCallOrder.at(-1)!);
      expect(stateOf(result).pendingTurn).toBe(false);
      expectNothingSaved(result);
      expectWarned(result, true);
      await expectNextSendSaved(f);
    });
  });

  // An exact Retry triggers no new preparation, AI call or saving step: the turn stays closed and nothing is saved.
  // Since piece B4 the Retry of a Send closed as memory_refused (the read's mark replayMemoryRefused, beside
  // latestSendMemoryRefused while that Send is the conversation's latest) gets the memory-refusal warning in its
  // approved words, never the November 10 failed-reply sentence. A replay row without the replay mark gets no notice.
  // Piece B7 and section 7.3 of the plan pin the texts path by path.
  it("retrying a closed turn keeps it closed without preparing, generating or saving again, and shows the memory warning, never the failed-reply sentence", async () => {
    for (const source of ["database", "app"] as const) {
      for (const marked of [false, true]) {
        const f = startRefusal(source);
        expectWarned(await run(f), true);
        expect(f.settle.mock.calls.at(-1)![0].p_failure_reason).toBe("memory_refused");
        const row = f.getReadRow();
        expect(row.authority_context).toMatchObject({ latestSendMemoryRefused: true });
        const replayRow = { ...row, outcome: "exact_replay", authority_context: marked
          ? { ...row.authority_context, replayMemoryRefused: true } : row.authority_context };
        const fingerprint = f.getPrepared()!.p_command_fingerprint;
        f.read.mockClear().mockImplementation(async (_actor, operation) =>
          operation?.operationId === ID.operation && operation.fingerprint === fingerprint ? replayRow : row);

        const replay = await run(f);
        expect(f.read).toHaveBeenCalledWith(ACTOR, { operationId: ID.operation, fingerprint });
        expect(f.prepare).toHaveBeenCalledOnce();
        expect(f.generate).toHaveBeenCalledOnce();
        expect(f.settle).toHaveBeenCalledTimes(source === "database" ? 2 : 1);
        expect(stateOf(replay).pendingTurn).toBe(false);
        expectNothingSaved(replay);
        if (marked) {
          expectWarned(replay, true);
          expect(replay.assistance!.body).toBe(EXPLORER_MEMORY_REFUSED_RETRY_DRAFT);
          expect(replay.assistance!.body).not.toBe(EXPLORER_FAILED_REPLY_RETRY_DRAFT);
        } else {
          expect(replay.assistance).toBeNull();
        }
      }
    }
  });

  it("a refusal at message 99 closes the turn without saving a reply or inviting another Send, and refuses the next Send for lack of room", async () => {
    const earlier = Array.from({ length: 98 - HISTORY.length }, (_, i) => ({
      ...HISTORY[i % 2], id: id("9", i), createdAt: "2026-10-24T18:00:00Z",
    }));
    const history = [...earlier, ...HISTORY];
    const f = startRefusal("database", fixture({ history }));
    const result = await run(f);
    expect(f.settle).toHaveBeenCalledTimes(2);
    expect(settlement(f)).toMatchObject({ p_reply_kind: "ordinary", p_failure_reason: null });
    const closing = f.settle.mock.calls[1][0];
    expect(closing).toMatchObject({ p_operation_id: ID.operation, p_failure_reason: "memory_refused", p_reply_kind: "none",
      p_reply_message_id: null, p_reply_body: null, p_attention_item_id: null, p_choices: null, p_compass_suggestions: null,
      p_compass_responses: null, p_compass_topics: null, p_waypoint_suggestion: null, p_waypoint_response: null });
    for (const key of ["p_memory", "p_waypoint_offer", "p_waypoint_offer_response", "p_waypoint_offer_drop"]) {
      expect(closing).not.toHaveProperty(key);
    }
    const state = stateOf(result);
    expect(state.pendingTurn).toBe(false);
    expect(state.messages).toHaveLength(99);
    expect(state.messages).toEqual([...history, expect.objectContaining({ id: f.getPrepared()!.p_message_id, role: "explorer", body: NOW_BODY })]);
    // Piece B4: at 99 saved messages there is no room to send again, so the warning comes without the invitation,
    // although the Guide is available.
    expectWarned(result, false, true);
    expect(result.assistance!.body).not.toContain("To try again, choose Send");

    const second = await next(f);
    // At 99 messages the composition's room check refuses the next Send before readiness, preparation or any AI call.
    expect(second.result).toEqual({ ok: false, state: null, error: "refresh_required" });
    expect(f.prepare).toHaveBeenCalledOnce();
    expect(f.generate).toHaveBeenCalledOnce();
    expect(f.settle).toHaveBeenCalledTimes(2);
  });

  it("the repository accepts each refusal's closing write and sends it unchanged", async () => {
    const row = { outcome: "ok", conversation_state: null, policy_state: null, saved_reply: false };
    for (const source of ["database", "app"] as const) {
      const f = startRefusal(source);
      await run(f);
      const closing = f.settle.mock.calls.at(-1)![0];
      expect(closing.p_failure_reason).toBe("memory_refused");
      expect(Object.keys(closing)).toHaveLength(28);
      expect(closing).not.toHaveProperty("p_memory");
      const expected = { ...closing };
      const rpc = vi.fn((name: string, parameters: unknown) => {
        void name; void parameters;
        return { abortSignal: async () => ({ data: [row], error: null }) };
      });
      const repository = createExplorerPrivateConversationRepository({ rpc } as unknown as Parameters<typeof createExplorerPrivateConversationRepository>[0]);
      await expect(repository.settle(closing)).resolves.toEqual(row);
      expect(rpc.mock.calls).toStrictEqual([["solmind_settle_explorer_conversation_turn_v4", expected]]);
    }
  });

  it("control: a saving step that fails for any other reason is not closed; the turn waits as today", async () => {
    const f = start(answer(0, '"memory":{"events":[' + stopWithoutNote + "]}"));
    f.settle.mockRejectedValueOnce(new Error("synthetic_settlement_failure"));
    const result = await run(f);
    expect(f.settle).toHaveBeenCalledOnce();
    expect(result).toEqual(await today());
  });

  it("control: the report is honoured only for a saving step that carried memory", async () => {
    const f = start(answer(0, '"memory":null'));
    f.settle.mockImplementationOnce(async () => REFUSED);
    const result = await run(f);
    expect(f.settle).toHaveBeenCalledOnce();
    expect(Object.hasOwn(settlement(f), "p_memory")).toBe(false);
    expect(stateOf(result).pendingTurn).toBe(true);
  });

  it("control: the same answers without a refusal are saved whole by one saving step", async () => {
    for (const [, outer] of DATABASE_REFUSALS) {
      const f = start(answer(0, outer));
      const result = await run(f);
      expect(f.settle).toHaveBeenCalledOnce();
      expect(settlement(f)).toMatchObject({ p_reply_kind: "ordinary", p_failure_reason: null });
      expect(result.assistance).toBeNull();
    }
  });

  // Piece B4 of the failed-Send build plan (2026-12-04), on Paul's answers of that day: 1a, the warning stays until
  // the Explorer's next Send in that conversation; 1b, a safety, adults-only, support or pause notice shows first
  // and the warning on the next read with room for it. What the Explorer is told follows the saved turn as a read
  // shows it (the database's mark latestSendMemoryRefused), never the app's belief about its closing write.
  // Stand-in AI and stand-in database only; the stand-in read gives the mark as the real read does.
  describe("piece B4: the closed turn's warning, the readiness recheck, and uncertain stays waiting", () => {
    const plainRead = (f: ReturnType<typeof fixture>) => readExplorerPrivateConversation(f.dependencies);
    const readiness = (f: ReturnType<typeof fixture>) => vi.mocked(f.dependencies.resolveOperationalReadiness!);
    const RESTRICTED = { ...POLICY, restrictedLevel: 3, version: 1 };
    const ADULT_STOP = { ...POLICY, adultReflectionStopped: true, version: 1 };
    const FAILED = { result: { ok: false, state: null, error: "unavailable" }, assistance: null };
    type Arrange = (f: ReturnType<typeof fixture>) => ExplorerPrivateConversationDependencies;
    const SEND_OFF: readonly (readonly [string, Arrange])[] = [
      ["the readiness check answers nothing", f => {
        readiness(f).mockResolvedValueOnce(f.readiness).mockResolvedValue(null as unknown as ExplorerPrivateOperationalReadiness);
        return f.dependencies; }],
      ["the readiness check fails", f => {
        readiness(f).mockResolvedValueOnce(f.readiness).mockRejectedValue(new Error("synthetic_readiness_failure"));
        return f.dependencies; }],
      ["the Send capacity is used up", f => ({ ...f.dependencies, sendCapacityAvailable: () => false })],
    ];
    type ReadRow = ExplorerPrivateRpcRow & Readonly<{ conversation_state: ExplorerConversationState; authority_context: Record<string, unknown> | null }>;

    it.each(["database", "app"] as const)("a closed turn (%s refusal): readiness is checked again, then the turn is read once more, before the warning", async source => {
      const f = startRefusal(source);
      const result = await run(f);
      expectWarned(result, true);
      expectNothingSaved(result);
      const closingOrder = f.settle.mock.invocationCallOrder.at(-1)!;
      expect(readiness(f)).toHaveBeenCalledTimes(2);
      expect(readiness(f).mock.invocationCallOrder[1]).toBeGreaterThan(closingOrder);
      // Two reads after the closing write: the one that showed the closed turn, and the last one after readiness.
      const readsAfter = f.read.mock.invocationCallOrder.filter(order => order > closingOrder);
      expect(readsAfter).toHaveLength(2);
      expect(readsAfter[0]).toBeLessThan(readiness(f).mock.invocationCallOrder[1]);
      expect(readsAfter[1]).toBeGreaterThan(readiness(f).mock.invocationCallOrder[1]);
    });

    it.each(SEND_OFF)("after a close, when %s, the warning still shows, without the invitation and with Send off", async (_name, arrange) => {
      for (const source of ["database", "app"] as const) {
        const f = startRefusal(source);
        const result = await commandExplorerPrivateConversation({ command: send(), dependencies: arrange(f) });
        expect(f.settle.mock.calls.at(-1)![0].p_failure_reason).toBe("memory_refused");
        expectWarned(result, false);
        expect(result.assistance!.body).not.toContain("To try again");
        expectNothingSaved(result);
      }
    });

    it.each(["database", "app"] as const)("a closing write that lands after the fresh read (%s refusal): the result stays waiting, nothing is tried again, and the next read shows the closed turn", async source => {
      const f = start(answer(0, source === "database" ? DATABASE_REFUSALS[0][1] : APP_REFUSALS[0][1]));
      // The stand-in database's own write, taken before any one-time answer is queued.
      const write = f.settle.getMockImplementation()!;
      if (source === "database") f.settle.mockResolvedValueOnce(REFUSED);
      const late: ExplorerPrivateSettleParameters[] = [];
      // The closing write gives no answer in time; whether it will land is not known.
      f.settle.mockImplementationOnce(async parameters => { late.push(parameters); throw new Error("synthetic_no_answer_yet"); });
      const result = await run(f);
      const settles = source === "database" ? 2 : 1;
      expect(f.settle).toHaveBeenCalledTimes(settles);
      expect(late).toHaveLength(1);
      expect(late[0].p_failure_reason).toBe("memory_refused");
      // Uncertain stays waiting: today's result, no recheck of readiness, no memory warning.
      expect(result).toEqual(await today());
      expect(stateOf(result).pendingTurn).toBe(true);
      expect(readiness(f)).toHaveBeenCalledOnce();
      const waiting = await plainRead(f);
      expect(waiting.assistance).toBeNull();
      expect(stateOf(waiting).pendingTurn).toBe(true);
      // The write lands now, after every read of that Send. Nothing wrote a second time.
      await write(late[0]);
      expect(f.settle).toHaveBeenCalledTimes(settles);
      const later = await plainRead(f);
      expectWarned(later, false, true);
      expectNothingSaved(later);
      await expectNextSendSaved(f);
    });

    it("an abort between the refused saving step and the closing write: the closing write is still made, once; the caller gets no private state; the next read shows the closed turn", async () => {
      for (const lands of [true, false]) {
        const f = start(answer(0, DATABASE_REFUSALS[0][1]));
        const controller = new AbortController();
        f.settle.mockImplementationOnce(async () => { controller.abort(); return REFUSED; });
        if (!lands) f.settle.mockRejectedValueOnce(new Error("synthetic_closing_write_undone"));
        const result = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies, signal: controller.signal });
        expect(f.settle).toHaveBeenCalledTimes(2);
        const refused = f.settle.mock.calls[0][0], closing = f.settle.mock.calls[1][0];
        expect(refused).toMatchObject({ p_reply_kind: "ordinary", p_failure_reason: null });
        expect(closing).toMatchObject({ p_operation_id: ID.operation, p_status: "completed", p_reply_kind: "none", p_reply_message_id: null,
          p_reply_body: null, p_failure_reason: "memory_refused", p_delivery_interested: refused.p_delivery_interested });
        expect(closing).not.toHaveProperty("p_memory");
        expect(result).toEqual(FAILED);
        expect(readiness(f)).toHaveBeenCalledOnce();
        const later = await plainRead(f);
        if (lands) {
          expectWarned(later, false, true);
          expectNothingSaved(later);
          await expectNextSendSaved(f);
        } else {
          expect(later.assistance).toBeNull();
          expect(stateOf(later).pendingTurn).toBe(true);
        }
      }
    });

    it.each([
      ["a support stop", RESTRICTED, "support", "Synthetic support failure assistance. No saved reply is claimed."],
      ["an adults-only stop", ADULT_STOP, "adult_policy", "Synthetic adult-policy failure assistance. No saved reply is claimed."],
    ] as const)("critical safety after a close (%s): the safety assistance comes first, Send stays off, and the warning shows on the next read", async (_name, policyState, kind, body) => {
      for (const source of ["database", "app"] as const) {
        for (const from of ["the first read after the close", "the read after the readiness recheck"] as const) {
          const f = startRefusal(source);
          const closes = source === "database" ? 2 : 1;
          const plain = f.read.getMockImplementation()!;
          let readsAfterClose = 0;
          f.read.mockImplementation(async (...parameters) => {
            const row = await plain(...parameters);
            if (f.settle.mock.calls.length < closes) return row;
            readsAfterClose += 1;
            return from === "the first read after the close" || readsAfterClose > 1 ? { ...row, policy_state: policyState } : row;
          });
          const result = await run(f);
          expect(f.settle).toHaveBeenCalledTimes(closes);
          expect(f.settle.mock.calls.at(-1)![0].p_failure_reason).toBe("memory_refused");
          expect(result.assistance).toEqual({ kind, body, persisted: false });
          expect(stateOf(result).pendingTurn).toBe(false);
          expect(stateOf(result).providerState).toBe("unavailable");
          expect(f.dependencies.operationalSignal!.emit).toHaveBeenCalledWith("settlement_unconfirmed", expect.anything());
          expectNothingSaved(result);
          // The next read writes no safety assistance and no pause notice, so it has room for the warning.
          const later = await plainRead(f);
          expectWarned(later, false, true);
        }
      }
    });

    it("after a close, when the reads no longer show a known safety state, the warning shows without the invitation and with Send off", async () => {
      for (const source of ["database", "app"] as const) {
        const f = startRefusal(source);
        const closes = source === "database" ? 2 : 1;
        const plain = f.read.getMockImplementation()!;
        f.read.mockImplementation(async (...parameters) => {
          const row = await plain(...parameters);
          return f.settle.mock.calls.length < closes ? row : { ...row, policy_state: null };
        });
        const result = await run(f);
        expect(f.settle).toHaveBeenCalledTimes(closes);
        // Fix round R1 (the Executor's choice): Send is off, as on the failed-reply path, because safety is checked
        // again before Send works.
        expectWarned(result, false, false);
      }
    });

    it("a plain read (a Reload, a newly opened screen, another device) shows the warning without the invitation while it applies", async () => {
      const f = startRefusal("app");
      await run(f);
      expectWarned(await plainRead(f), false, true);
      // It stays on every read until the next Send.
      expectWarned(await plainRead(f), false, true);
      // With the Guide unavailable, and with no readiness capability at all, it still shows.
      readiness(f).mockResolvedValueOnce(null as unknown as ExplorerPrivateOperationalReadiness);
      expectWarned(await plainRead(f), false, false);
      readiness(f).mockRejectedValueOnce(new Error("synthetic_readiness_failure"));
      expectWarned(await plainRead(f), false, false);
      const bare: ExplorerPrivateConversationDependencies = { ...f.dependencies };
      delete (bare as { resolveOperationalReadiness?: unknown }).resolveOperationalReadiness;
      expectWarned(await readExplorerPrivateConversation(bare), false, false);
      // Paul's answer 1b: a pause notice shows first; the warning shows on the next read with room for it.
      vi.mocked(f.dependencies.repository.pause).mockResolvedValueOnce({ outcome: "ok", notice_kind: "individual", crisis: false, adults_only: false });
      const paused = await plainRead(f);
      expect(paused.assistance).toEqual({ kind: "paused", body: "Synthetic pause notice.", persisted: false });
      expectWarned(await plainRead(f), false, true);
    });

    it("a plain read shows no warning for an ended conversation, a waiting turn, no conversation, or a mark that is absent or not exactly true", async () => {
      const f = startRefusal("app");
      await run(f);
      const row = f.getReadRow();
      const unmarked: Record<string, unknown> = { ...row.authority_context };
      delete unmarked.latestSendMemoryRefused;
      const bare: ExplorerPrivateConversationDependencies = { ...f.dependencies };
      delete (bare as { resolveOperationalReadiness?: unknown }).resolveOperationalReadiness;
      const altered: ReadRow[] = [
        { ...row, conversation_state: { ...row.conversation_state, sessionStatus: "ended", ending: null } },
        { ...row, conversation_state: { ...row.conversation_state, pendingTurn: true } },
        { ...row, conversation_state: state(null) },
        { ...row, authority_context: unmarked },
        { ...row, authority_context: { ...unmarked, replayMemoryRefused: true } },
        { ...row, authority_context: null },
        ...["true", 1, false, null, [true], { value: true }].map(value => ({ ...row, authority_context: { ...unmarked, latestSendMemoryRefused: value } })),
      ];
      for (const other of altered) {
        f.read.mockImplementation(async () => other);
        for (const dependencies of [f.dependencies, bare]) {
          const result = await readExplorerPrivateConversation(dependencies);
          expect(result.result.ok).toBe(true);
          expect(result.assistance).toBeNull();
        }
      }
      // Control: the unaltered row shows it, through both.
      f.read.mockImplementation(async () => row);
      expectWarned(await plainRead(f), false, true);
      expectWarned(await readExplorerPrivateConversation(bare), false, false);
    });

    it("Paul's answer 1a: the warning ends when the Explorer's next Send is prepared, also while that Send's turn still waits", async () => {
      const f = startRefusal("database");
      expectWarned(await run(f), true);
      expectWarned(await plainRead(f), false, true);
      // The next Send is prepared, and its saving step fails: its turn waits.
      f.settle.mockRejectedValueOnce(new Error("synthetic_settlement_failure"));
      const second = await next(f);
      expect(stateOf(second).pendingTurn).toBe(true);
      expect(second.assistance?.kind).not.toBe("memory_refused");
      const reload = await plainRead(f);
      expect(stateOf(reload).pendingTurn).toBe(true);
      expect(reload.assistance).toBeNull();
    });

    describe("an exact Retry of the closed Send", () => {
      // `replayWith` (fix round R3): the dependencies for the Retry's own run only; the Send before it runs with
      // the fixture's own.
      async function retried(alter: (row: ReadRow) => ReadRow = row => row, arrange?: (f: ReturnType<typeof fixture>) => void,
        replayWith?: Arrange) {
        const f = startRefusal("app");
        expectWarned(await run(f), true);
        const row = f.getReadRow();
        const fingerprint = f.getPrepared()!.p_command_fingerprint;
        const replayRow = alter({ ...row, outcome: "exact_replay", authority_context: { ...row.authority_context, replayMemoryRefused: true } });
        f.read.mockImplementation(async (_actor, operation) =>
          operation?.operationId === ID.operation && operation.fingerprint === fingerprint ? replayRow : row);
        arrange?.(f);
        const replay = replayWith === undefined ? await run(f)
          : await commandExplorerPrivateConversation({ command: send(), dependencies: replayWith(f) });
        expect(f.prepare).toHaveBeenCalledOnce(); expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
        return { f, replay };
      }

      it("gets the warning with the invitation when Send works and this Send's message is still the newest", async () => {
        const { replay } = await retried();
        expectWarned(replay, true);
      });

      it("gets no notice once a later Send has been prepared (the read no longer carries latestSendMemoryRefused)", async () => {
        const { replay } = await retried(row => {
          const authority: Record<string, unknown> = { ...row.authority_context, replayMemoryRefused: true };
          delete authority.latestSendMemoryRefused;
          return { ...row, authority_context: authority };
        });
        expect(replay.assistance).toBeNull();
        expect(stateOf(replay).pendingTurn).toBe(false);
      });

      it("gets the warning without the invitation when a later message is the newest one", async () => {
        const { replay } = await retried(row => ({ ...row, conversation_state: { ...row.conversation_state, messages: [...row.conversation_state.messages,
          { id: id("f", 77), role: "explorer" as const, body: "A later message.", createdAt: "2026-10-25T18:05:00Z" }] } }));
        expectWarned(replay, false, true);
      });

      it("gets the warning without the invitation, and Send off, when the readiness check then answers nothing", async () => {
        // The Retry is recognized by the command's first read, before any readiness check; the one readiness check of
        // such a Retry is the recheck.
        const { f, replay } = await retried(row => row, fixed => {
          readiness(fixed).mockClear().mockResolvedValue(null as unknown as ExplorerPrivateOperationalReadiness);
        });
        expect(readiness(f)).toHaveBeenCalledOnce();
        expectWarned(replay, false, false);
      });

      it.each([
        ["a support stop", RESTRICTED, "support", "Synthetic support failure assistance. No saved reply is claimed."],
        ["an adults-only stop", ADULT_STOP, "adult_policy", "Synthetic adult-policy failure assistance. No saved reply is claimed."],
      ] as const)("gets the safety assistance first under %s", async (_name, policyState, kind, body) => {
        const { f, replay } = await retried(row => ({ ...row, policy_state: policyState }));
        expect(replay.assistance).toEqual({ kind, body, persisted: false });
        expect(f.dependencies.operationalSignal!.emit).toHaveBeenCalledWith("preparation_unavailable", expect.anything());
      });

      it("gets the warning without the invitation, and Send off, when the conversation's safety state is not known", async () => {
        const { replay } = await retried(row => ({ ...row, policy_state: null }));
        // Fix round R1 (the Executor's choice): Send is off, as on the failed-reply path.
        expectWarned(replay, false, false);
      });

      it("gets the warning, with Send off, when the readiness check answers nothing under a support stop (no safety assistance can be written then)", async () => {
        const { replay } = await retried(row => ({ ...row, policy_state: RESTRICTED }), fixed => {
          readiness(fixed).mockClear().mockResolvedValue(null as unknown as ExplorerPrivateOperationalReadiness);
        });
        expectWarned(replay, false, false);
      });

      it("gets no notice for an ended conversation", async () => {
        const { replay } = await retried(row => ({ ...row, conversation_state: { ...row.conversation_state, sessionStatus: "ended", ending: null } }));
        expect(replay.assistance).toBeNull();
      });

      // Fix round R1, F2 (review of piece B4, note 5): the command's first read of the Retry carries both marks, but
      // the read after the readiness check (the second read of this operation) no longer shows the closed Send. The
      // Retry then gives that read's saved conversation with no notice, as replayedSend's comment says. A read that
      // fails gives no conversation, and the Retry keeps the failure assistance.
      describe("fix round R1: the read after the readiness check no longer shows the closed Send", () => {
        async function retriedThen(after: (row: ReadRow) => ReadRow | null, replayWith?: Arrange) {
          const seen = { reads: 0 };
          const { f, replay } = await retried(row => row, fixed => {
            const replayed = fixed.read.getMockImplementation()!;
            fixed.read.mockImplementation(async (actor, operation) => {
              const row = await replayed(actor, operation) as ReadRow;
              if (operation === undefined) return row;
              seen.reads += 1;
              return seen.reads === 1 ? row : after(row) as ReadRow;
            });
          }, replayWith);
          // The read that answered `after` is the second read of this operation, after the Retry's readiness check.
          expect(seen.reads).toBe(2);
          expect(f.read.mock.invocationCallOrder.at(-1)!).toBeGreaterThan(readiness(f).mock.invocationCallOrder.at(-1)!);
          return { f, replay };
        }

        // This test pins the replay-mark condition (warned's check of replayMemoryRefused on the read after the
        // readiness check) on a state the database does not produce: the replay mark comes from this operation's own
        // closed record, so every read of this operation keeps it. The race the database does produce is the next
        // test (fix round R2).
        it("the read drops the replay mark: the saved conversation, with no notice", async () => {
          const { replay } = await retriedThen(row => {
            const authority: Record<string, unknown> = { ...row.authority_context };
            delete authority.replayMemoryRefused;
            return { ...row, authority_context: authority };
          });
          expect(replay.assistance).toBeNull();
          expect(stateOf(replay).pendingTurn).toBe(false);
          expectNothingSaved(replay);
          // Fix round R3: Send is reported on, as memoryRefusedResult would report it (Send capacity, a conversation
          // that has not ended, a known safety state).
          expect(stateOf(replay).providerState).toBe("available");
        });

        // Fix round R2, G2 (review of fix round R1, P1): the race as the database answers it. A later Send prepared
        // between the Retry's first read and the read after its readiness check ends latestSendMemoryRefused, while
        // this operation's read keeps replayMemoryRefused, and that read shows the later Send's message with its
        // turn waiting (B2's check "the plain-read mark ends when the next Send is prepared, while that Send still
        // waits; ...", supabase/tests/explorer_memory_refused_reason_test.sql).
        it("the realistic race, a later Send prepared: the read keeps the replay mark, loses latestSendMemoryRefused and shows the later message with its turn waiting: the saved conversation, with no notice", async () => {
          const later = deriveExplorerPrivateTurnIds(ACTOR, ID.conversation, id("0", 99));
          // Fix round R3: the precondition is recorded inside the read stand-in and asserted after the Retry, so a
          // failure shows at the precondition, not as a failed read.
          let replayMark: unknown = "the read stand-in did not run";
          const { replay } = await retriedThen(row => {
            const authority: Record<string, unknown> = { ...row.authority_context };
            replayMark = authority.replayMemoryRefused;
            delete authority.latestSendMemoryRefused;
            return { ...row, authority_context: authority, conversation_state: { ...row.conversation_state,
              revision: row.conversation_state.revision + 1, pendingTurn: true, messages: [...row.conversation_state.messages,
                { id: later.messageId, role: "explorer" as const, body: "And another thing.", createdAt: "2026-10-25T18:03:00Z" }] } };
          });
          expect(replayMark).toBe(true);
          expect(replay.assistance).toBeNull();
          const state = stateOf(replay);
          expect(state.pendingTurn).toBe(true);
          // Fix round R3: Send is reported on; the contract allows it with a waiting turn.
          expect(state.providerState).toBe("available");
          expect(state.messages.at(-1)).toMatchObject({ id: later.messageId, role: "explorer", body: "And another thing." });
          expect(state.messages.at(-2)).toMatchObject({ role: "explorer", body: NOW_BODY });
          const replyId = deriveExplorerPrivateTurnIds(ACTOR, ID.conversation, ID.operation).replyId;
          expect(state.messages.some(message => message.id === replyId)).toBe(false);
          // The route's parser admits the result as it is.
          expect(parseExplorerPrivateConversationResponse({ version: EXPLORER_PRIVATE_RESPONSE_VERSION, ...replay }))
            .toEqual({ version: EXPLORER_PRIVATE_RESPONSE_VERSION, ...replay });
        });

        // Fix round R3: where memoryRefusedResult would report Send off, this result reports it off too, one case per
        // condition. The first two take the realistic race of the test above; the third is an exact Retry racing an
        // End Session from another tab (the read keeps both marks and shows the conversation ended; the database's
        // read for an exact Retry resolves the operation's own conversation even after it ended).
        function laterSendPrepared(row: ReadRow): ReadRow {
          const authority: Record<string, unknown> = { ...row.authority_context };
          delete authority.latestSendMemoryRefused;
          return { ...row, authority_context: authority, conversation_state: { ...row.conversation_state,
            revision: row.conversation_state.revision + 1, pendingTurn: true, messages: [...row.conversation_state.messages,
              { id: deriveExplorerPrivateTurnIds(ACTOR, ID.conversation, id("0", 99)).messageId, role: "explorer" as const,
                body: "And another thing.", createdAt: "2026-10-25T18:03:00Z" }] } };
        }
        function expectParserAdmits(replay: Awaited<ReturnType<typeof run>>) {
          expect(parseExplorerPrivateConversationResponse({ version: EXPLORER_PRIVATE_RESPONSE_VERSION, ...replay }))
            .toEqual({ version: EXPLORER_PRIVATE_RESPONSE_VERSION, ...replay });
        }

        it("fix round R3: the realistic race with no Send capacity left: Send reported off", async () => {
          const { replay } = await retriedThen(laterSendPrepared, f => ({ ...f.dependencies, sendCapacityAvailable: () => false }));
          expect(replay.assistance).toBeNull();
          expect(stateOf(replay)).toMatchObject({ pendingTurn: true, compassSuggestionReplies: "available", providerState: "unavailable" });
          expectParserAdmits(replay);
        });

        it("fix round R3: the realistic race, the read's safety state not known: Send reported off", async () => {
          const { replay } = await retriedThen(row => ({ ...laterSendPrepared(row), policy_state: null }));
          expect(replay.assistance).toBeNull();
          expect(stateOf(replay)).toMatchObject({ pendingTurn: true, compassSuggestionReplies: "unavailable", providerState: "unavailable" });
          expectParserAdmits(replay);
        });

        it("fix round R3: the ended race, an exact Retry racing an End Session: Send reported off, and the route's parser admits it", async () => {
          let marks: unknown = "the read stand-in did not run";
          const { replay } = await retriedThen(row => {
            marks = [row.authority_context?.replayMemoryRefused, row.authority_context?.latestSendMemoryRefused];
            return { ...row, conversation_state: { ...row.conversation_state, sessionStatus: "ended", ending: null } };
          });
          expect(marks).toEqual([true, true]);
          expect(replay.assistance).toBeNull();
          expect(stateOf(replay)).toMatchObject({ pendingTurn: false, sessionStatus: "ended", compassSuggestionReplies: "available",
            providerState: "unavailable" });
          expectParserAdmits(replay);
        });

        it("the read loses its row (it answers nothing, or it fails): no private state, with the temporarily-unavailable assistance, as after any failed read", async () => {
          const losses: ((row: ReadRow) => ReadRow | null)[] = [() => null, () => { throw new Error("synthetic_read_failure"); }];
          for (const after of losses) {
            const { replay } = await retriedThen(after);
            expect(replay).toEqual({ result: { ok: false, state: null, error: "unavailable" },
              assistance: { kind: "temporarily_unavailable", body: "Synthetic unavailable assistance. Reload to inspect saved state.", persisted: false } });
          }
        });

        // The two below pin defensive checks on states the database does not produce for an exact Retry: the read of
        // this operation always names the operation's own conversation, and a Send whose reply was saved carries no
        // replay mark.
        it("defensive: the read shows another conversation: the saved conversation, with no notice", async () => {
          const { replay } = await retriedThen(row => ({ ...row, conversation_state: { ...row.conversation_state, conversationId: id("e", 1) } }));
          expect(replay.assistance).toBeNull();
          expect(stateOf(replay).conversationId).toBe(id("e", 1));
          // D3 stage 1: Send is reported on (Send capacity, an active conversation, a known safety state).
          expect(stateOf(replay).providerState).toBe("available");
        });

        it("defensive: the read shows this Send's reply saved: the saved conversation, with no notice", async () => {
          const replyId = deriveExplorerPrivateTurnIds(ACTOR, ID.conversation, ID.operation).replyId;
          const { replay } = await retriedThen(row => ({ ...row, conversation_state: { ...row.conversation_state,
            messages: [...row.conversation_state.messages,
              { id: replyId, role: "virtualGuide" as const, body: "A saved synthetic reply.", createdAt: "2026-10-25T18:02:00Z" }] } }));
          expect(replay.assistance).toBeNull();
          expect(stateOf(replay).messages.at(-1)!.id).toBe(replyId);
          // D3 stage 1: Send is reported on (Send capacity, an active conversation, a known safety state).
          expect(stateOf(replay).providerState).toBe("available");
        });
      });

      it("control: a Retry of a failed reply (replayFailedReply) still gets the November 10 sentence", async () => {
        const { replay } = await retried(row => {
          const authority: Record<string, unknown> = { ...row.authority_context, replayFailedReply: true };
          delete authority.replayMemoryRefused; delete authority.latestSendMemoryRefused;
          return { ...row, authority_context: authority };
        });
        expect(replay.assistance).toEqual({ kind: "reply_failed", body: EXPLORER_FAILED_REPLY_RETRY_DRAFT, persisted: false });
      });

      // D3 stage 1b (review of D3 stage 1, P1; the Executor's decision of 2026-12-04): an exact Retry of an older
      // Send whose reply failed, while a later Send is the conversation's latest and was closed as memory_refused.
      // The database's read works the two marks out independently (replayFailedReply from the replayed operation,
      // latestSendMemoryRefused from the conversation's latest Send), so this read carries both, and no
      // replayMemoryRefused. The Retry gets the failed-reply notice when Send works (the comment above
      // SHOWS_BEFORE_MEMORY_REFUSED), and reads no pause; the warning shows on the next read, while it still applies.
      // This pins replayedSend's replay-mark condition for the warning (removal entry B4-12): the control above
      // removes latestSendMemoryRefused as well, so it cannot show that condition.
      it("D3 stage 1b: a Retry of an older failed reply, while a later Send closed as memory_refused is the latest, gets the November 10 sentence with Send on", async () => {
        const later = deriveExplorerPrivateTurnIds(ACTOR, ID.conversation, id("0", 99));
        const own = deriveExplorerPrivateTurnIds(ACTOR, ID.conversation, ID.operation);
        // The precondition is recorded inside the stand-in and asserted after the Retry (as in fix round R3).
        let latestMark: unknown = "the stand-in did not run";
        const { f, replay } = await retried(row => {
          const authority: Record<string, unknown> = { ...row.authority_context, replayFailedReply: true };
          delete authority.replayMemoryRefused;
          latestMark = authority.latestSendMemoryRefused;
          // The later Send's message follows the retried one; its prepare and its closing write each moved the
          // revision, and its turn is closed.
          return { ...row, authority_context: authority, conversation_state: { ...row.conversation_state,
            revision: row.conversation_state.revision + 2, pendingTurn: false, messages: [...row.conversation_state.messages,
              { id: later.messageId, role: "explorer" as const, body: "And another thing.", createdAt: "2026-10-25T18:03:00Z" }] } };
        }, fixed => { vi.mocked(fixed.dependencies.repository.pause).mockClear(); });
        expect(latestMark).toBe(true);
        expect(replay.assistance).toEqual({ kind: "reply_failed", body: EXPLORER_FAILED_REPLY_RETRY_DRAFT, persisted: false });
        const state = stateOf(replay);
        expect(state).toMatchObject({ conversationId: ID.conversation, pendingTurn: false, providerState: "available" });
        expect(state.messages.at(-1)).toMatchObject({ id: later.messageId, role: "explorer", body: "And another thing." });
        expect(state.messages.at(-2)).toMatchObject({ id: own.messageId, role: "explorer", body: NOW_BODY });
        expect(state.messages.some(message => message.id === own.replyId)).toBe(false);
        expect(f.dependencies.repository.pause).not.toHaveBeenCalled();
        // The route's parser admits the result as it is.
        expect(parseExplorerPrivateConversationResponse({ version: EXPLORER_PRIVATE_RESPONSE_VERSION, ...replay }))
          .toEqual({ version: EXPLORER_PRIVATE_RESPONSE_VERSION, ...replay });
      });
    });

    // D3 stage 1 (review of fix round R3, P2; the Executor's choice): an exact replay found during a new Send reports
    // Send on only for a conversation that has not ended, as the F2 return does. The same operation was sent twice:
    // this Send's first read did not yet show the other copy, which then committed its turn, and another tab ended
    // the conversation. This Send's observe step answers exact_replay, and the read of the operation shows the
    // conversation ended (the database's read for an exact replay resolves the operation's own conversation even
    // after it ended).
    it("D3 stage 1: a duplicate of this Send's operation found during the Send, in a conversation another tab has ended: Send reported off, and the route's parser admits it", async () => {
      const f = fixture();
      const row = f.getReadRow();
      const ids = deriveExplorerPrivateTurnIds(ACTOR, ID.conversation, ID.operation);
      const replayRow = { ...row, outcome: "exact_replay", conversation_state: { ...row.conversation_state, revision: 3,
        sessionStatus: "ended", ending: { operationId: id("e", 7), revision: 3, endedAt: "2026-10-25T18:05:00Z",
          directionsTaken: "One quiet hour a week.", routeThroughRevision: 2 },
        messages: [...row.conversation_state.messages,
          { id: ids.messageId, role: "explorer" as const, body: NOW_BODY, createdAt: "2026-10-25T18:01:00Z" },
          { id: ids.replyId, role: "virtualGuide" as const, body: "One saved synthetic reply.", createdAt: "2026-10-25T18:01:01Z" }] } };
      const first = f.read.getMockImplementation()!;
      f.read.mockImplementationOnce(first).mockImplementationOnce(async () => replayRow);
      vi.mocked(f.dependencies.repository.observe).mockResolvedValueOnce({ outcome: "exact_replay", policy_state: POLICY });
      const replay = await run(f);
      // The path: the first read showed no replay, observe found the duplicate, the read of the operation returned
      // it, and nothing was prepared, sent or saved by this Send.
      expect(f.read).toHaveBeenCalledTimes(2);
      expect(f.dependencies.repository.observe).toHaveBeenCalledOnce();
      expect(f.prepare).not.toHaveBeenCalled(); expect(f.generate).not.toHaveBeenCalled(); expect(f.settle).not.toHaveBeenCalled();
      expect(replay.assistance).toBeNull();
      expect(stateOf(replay)).toMatchObject({ conversationId: ID.conversation, sessionStatus: "ended", pendingTurn: false,
        providerState: "unavailable" });
      expect(stateOf(replay).messages.at(-1)!.id).toBe(ids.replyId);
      expect(parseExplorerPrivateConversationResponse({ version: EXPLORER_PRIVATE_RESPONSE_VERSION, ...replay }))
        .toEqual({ version: EXPLORER_PRIVATE_RESPONSE_VERSION, ...replay });
    });

    // Fix round R4 (the D1 review's F1): a promise returned from inside the Send's try is awaited there, so that
    // try's own catch applies when it rejects. A helper inside replayedSend that throws no longer escapes the
    // command: the catch answers with transient(), which never settles, so under a support stop the Explorer gets
    // the support assistance with a fresh read (before: the route's fixed failure, with no assistance). No helper
    // throws as built; the throw is staged by a replay row whose authority_context getter throws, at the first
    // helper that reads it (hasMemoryRefusedMark). The path is the test above's: observe finds a duplicate of this
    // Send's operation, and the read of the operation returns its replay. Every read and ensure report the stop.
    it("fix round R4: a helper inside replayedSend throws during a Send under a support stop: the Send's own catch answers, with the support assistance", async () => {
      const f = fixture();
      const plain = f.read.getMockImplementation()!;
      const supportRead: typeof plain = async (...parameters) => ({ ...await plain(...parameters), policy_state: RESTRICTED });
      f.read.mockImplementation(supportRead);
      vi.mocked(f.dependencies.repository.ensure).mockImplementation(async () => ({ ...f.getReadRow(), outcome: "reused", policy_state: RESTRICTED }));
      let thrown = 0;
      const replayRow = { ...f.getReadRow(), outcome: "exact_replay", policy_state: RESTRICTED,
        get authority_context(): never { thrown += 1; throw new Error("synthetic_helper_failure"); } };
      f.read.mockImplementationOnce(supportRead).mockImplementationOnce(async () => replayRow);
      vi.mocked(f.dependencies.repository.observe).mockResolvedValueOnce({ outcome: "exact_replay", policy_state: RESTRICTED });
      const result = await run(f);
      // The helper threw once, inside replayedSend (before its own readiness recheck); nothing was prepared, sent
      // or saved by this Send.
      expect(thrown).toBe(1);
      expect(f.read).toHaveBeenCalledTimes(3);
      expect(readiness(f)).toHaveBeenCalledOnce();
      expect(f.prepare).not.toHaveBeenCalled(); expect(f.generate).not.toHaveBeenCalled(); expect(f.settle).not.toHaveBeenCalled();
      // The catch's own result: transient("preparation_unavailable") sends its marker, reads afresh and gives the
      // static support assistance with that read's state.
      expect(f.dependencies.operationalSignal!.emit).toHaveBeenCalledExactlyOnceWith("preparation_unavailable", expect.anything());
      expect(result.assistance).toEqual({ kind: "support", body: "Synthetic support failure assistance. No saved reply is claimed.", persisted: false });
      expect(stateOf(result)).toMatchObject({ conversationId: ID.conversation, pendingTurn: false, providerState: "unavailable",
        compassSuggestionReplies: "support" });
      expect(stateOf(result).messages.map(message => message.id)).toEqual(HISTORY.map(message => message.id));
      expect(parseExplorerPrivateConversationResponse({ version: EXPLORER_PRIVATE_RESPONSE_VERSION, ...result }))
        .toEqual({ version: EXPLORER_PRIVATE_RESPONSE_VERSION, ...result });
    });
  });

  // Piece B5 (2026-12-04; Paul's answer 1c, "Add the time"): the saving reserve at the end of each Send is 25 s (it
  // was 15 s), so a first saving step the database refuses still leaves the closing write its own whole alarm.
  // Luna's numbers: setup and the reply end by 85 s, as before; the Send's deadline is 110 s (it was 100 s).
  // The clock is controlled throughout: fake timers, or a clock moved by hand. When time runs out all the same, the
  // turn stays waiting, or is shown closed only if the write landed (the plan's section 7.2, item 3).
  describe("piece B5: time running out before and during the closing write (a controlled clock)", () => {
    const DEADLINE = explorerSendDeadlineMilliseconds(60_000);
    const RESERVE_FROM = DEADLINE - EXPLORER_SEND_TIME_LIMITS.savingReserveMilliseconds;
    // The saving step's own alarm (explorerPrivateRequestBudgets.ts) and trusted rendering's (the composition's).
    const STEP = 10_000, RENDERING = 2_000;
    const OUTER = DATABASE_REFUSALS[0][1];
    const sleep = (milliseconds: number) => new Promise<void>(resolve => { setTimeout(resolve, milliseconds); });
    const hang = () => new Promise<never>(() => undefined);
    const plainRead = (f: ReturnType<typeof fixture>) => readExplorerPrivateConversation(f.dependencies);
    const fakeClock = () => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    function watch<T>(pending: Promise<T>) { const seen = { done: false }; void pending.then(() => { seen.done = true; }); return seen; }
    // What a Send answers when its time is over: no private state, and the static unavailable assistance.
    const TIMED_OUT = { result: { ok: false, state: null, error: "unavailable" },
      assistance: { kind: "temporarily_unavailable", body: "Synthetic unavailable assistance. Reload to inspect saved state.", persisted: false } };
    afterEach(() => { vi.useRealTimers(); });

    it("pins the numbers these tests stand on", () => {
      expect([DEADLINE, RESERVE_FROM, EXPLORER_SEND_TIME_LIMITS.savingReserveMilliseconds]).toEqual([110_000, 85_000, 25_000]);
      expect(DEADLINE).toBeLessThan(EXPLORER_SEND_TIME_LIMITS.ceilingMilliseconds);
    });

    // The slowest Send the limits allow, through the request ports' own alarms: setup uses its whole allowance, the
    // Guide its whole reply limit less a millisecond, and the first saving step answers with the refusal a
    // millisecond before its alarm. The closing write is then handed to `closing`.
    async function slowest(closing: (write: (parameters: ExplorerPrivateSettleParameters) => Promise<ExplorerPrivateRpcRow>,
      parameters: ExplorerPrivateSettleParameters) => Promise<ExplorerPrivateRpcRow>) {
      fakeClock();
      const f = start(answer(0, OUTER));
      const write = f.settle.getMockImplementation()!, build = f.buildContext.getMockImplementation()!;
      f.buildContext.mockImplementation(async input => { await sleep(EXPLORER_SEND_TIME_LIMITS.setupAllowanceMilliseconds); return build(input); });
      f.generate.mockImplementation(async () => { await sleep(60_000 - 1); return answer(0, OUTER); });
      const started = performance.now();
      const at = { refusedStep: Number.NaN, refusal: Number.NaN, closingStep: Number.NaN };
      f.settle.mockImplementationOnce(async () => { at.refusedStep = performance.now() - started; await sleep(STEP - 1);
        at.refusal = performance.now() - started; return REFUSED; })
        .mockImplementationOnce(async parameters => { at.closingStep = performance.now() - started; return closing(write, parameters); });
      const pending = commandExplorerPrivateConversation({ command: send(), dependencies: withExplorerPrivateRequestBudgets(f.dependencies) });
      const seen = watch(pending);
      const restore = () => { f.buildContext.mockImplementation(build); };
      return { f, at, pending, seen, restore };
    }

    it("a first saving step refused at the slowest allowed time leaves the closing write its whole alarm; the turn is closed and the Explorer gets the warning", async () => {
      let landed = Number.NaN;
      const { f, at, pending, seen, restore } = await slowest(async (write, parameters) => {
        const began = performance.now(); await sleep(STEP - 1); const row = await write(parameters); landed = performance.now() - began; return row; });
      // 84_999 ms to the end of the reply, then two saving steps of 9_999 ms each.
      await vi.advanceTimersByTimeAsync(RESERVE_FROM - 1 + 2 * (STEP - 1) - 1);
      expect(seen.done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      const result = await pending;
      expect(at).toEqual({ refusedStep: RESERVE_FROM - 1, refusal: RESERVE_FROM - 1 + STEP - 1, closingStep: RESERVE_FROM - 1 + STEP - 1 });
      // The time left for the closing write when it starts covers its whole alarm, also had trusted rendering used
      // its two seconds first (a reply with memory is an ordinary reply and has no rendering).
      expect(DEADLINE - at.closingStep - RENDERING).toBeGreaterThanOrEqual(STEP);
      // Under the old reserve of 15 s (a deadline of 100 s) the same write would have had about five seconds. That is
      // not asserted here: the removal runs (piece B5's, and fix round R1's) set the reserve back to 15 s and this
      // test fails.
      expect(landed).toBe(STEP - 1);
      expect(f.settle).toHaveBeenCalledTimes(2);
      expect(f.settle.mock.calls[0][0]).toMatchObject({ p_reply_kind: "ordinary", p_failure_reason: null });
      expect(f.settle.mock.calls[1][0]).toMatchObject({ p_operation_id: ID.operation, p_status: "completed", p_reply_kind: "none", p_failure_reason: "memory_refused" });
      expectNothingSaved(result);
      expectWarned(result, true);
      restore();
      await expectNextSendSaved(f);
    });

    it("after the slowest allowed refusal a closing write that never answers is ended by its own alarm, not by the Send's deadline: the turn is shown waiting", async () => {
      const { f, at, pending, seen } = await slowest(() => hang());
      await vi.advanceTimersByTimeAsync(RESERVE_FROM - 1 + STEP - 1 + STEP - 1);
      expect(seen.done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      const result = await pending;
      // 104_998 ms: before the Send's deadline, so the saved turn could still be read.
      expect(at.closingStep + STEP).toBeLessThan(DEADLINE);
      expect(f.settle).toHaveBeenCalledTimes(2);
      expect(stateOf(result).pendingTurn).toBe(true);
      expect(result.assistance).toEqual(TIMED_OUT.assistance);
      expectNothingSaved(result);
      const later = await plainRead(f);
      expect(later.assistance).toBeNull();
      expect(stateOf(later).pendingTurn).toBe(true);
    });

    it("the deadline has passed when the refusal arrives (a stalled clock): no closing write is sent, nothing more is read, and the turn stays waiting", async () => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
      const realNow = performance.now.bind(performance); let offset = 0;
      vi.spyOn(performance, "now").mockImplementation(() => realNow() + offset);
      const f = start(answer(0, OUTER));
      f.settle.mockImplementationOnce(async () => { offset += DEADLINE; return REFUSED; });
      const result = await run(f);
      expect(f.settle).toHaveBeenCalledOnce();
      expect(f.settle.mock.calls[0][0]).toMatchObject({ p_reply_kind: "ordinary", p_failure_reason: null });
      expect(f.read.mock.invocationCallOrder.at(-1)!).toBeLessThan(f.settle.mock.invocationCallOrder[0]);
      expect(result).toEqual(TIMED_OUT);
      const later = await plainRead(f);
      expect(later.assistance).toBeNull();
      expect(stateOf(later).pendingTurn).toBe(true);
      expect(f.settle).toHaveBeenCalledOnce();
    });

    // Without the request ports' alarms (the composition alone) a saving step can use all the time there is.
    // The stand-in would answer at the deadline, but the Send's own deadline alarm was set first and ends the wait,
    // so the Send sees a saving step still unanswered.
    it("a first saving step still unanswered at the deadline is not followed by a closing write; the turn stays waiting", async () => {
      fakeClock();
      const f = start(answer(0, OUTER));
      f.settle.mockImplementationOnce(async () => { await sleep(DEADLINE); return REFUSED; });
      const pending = run(f); const seen = watch(pending);
      await vi.advanceTimersByTimeAsync(DEADLINE - 1);
      expect(seen.done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(await pending).toEqual(TIMED_OUT);
      expect(f.settle).toHaveBeenCalledOnce();
      // Nothing was read after the saving step was called.
      expect(f.read.mock.invocationCallOrder.at(-1)!).toBeLessThan(f.settle.mock.invocationCallOrder[0]);
      const later = await plainRead(f);
      expect(later.assistance).toBeNull();
      expect(stateOf(later).pendingTurn).toBe(true);
    });

    it("a refusal one millisecond before the deadline: the closing write is sent once and no longer waited for at the deadline; never landed, the turn stays waiting", async () => {
      fakeClock();
      const f = start(answer(0, OUTER));
      f.settle.mockImplementationOnce(async () => { await sleep(DEADLINE - 1); return REFUSED; }).mockImplementationOnce(() => hang());
      const pending = run(f); const seen = watch(pending);
      await vi.advanceTimersByTimeAsync(DEADLINE - 1);
      expect(seen.done).toBe(false);
      expect(f.settle).toHaveBeenCalledTimes(2);
      expect(f.settle.mock.calls[1][0]).toMatchObject({ p_reply_kind: "none", p_failure_reason: "memory_refused" });
      await vi.advanceTimersByTimeAsync(1);
      expect(await pending).toEqual(TIMED_OUT);
      await vi.advanceTimersByTimeAsync(60_000);
      expect(f.settle).toHaveBeenCalledTimes(2);
      const later = await plainRead(f);
      expect(later.assistance).toBeNull();
      expect(stateOf(later).pendingTurn).toBe(true);
    });

    it.each([
      ["lands only after the deadline", true],
      ["landed in time, but its answer never came", false],
    ] as const)("time runs out during the closing write, which %s: the Send answers without private state, and the turn is shown closed only once the write has landed", async (_name, late) => {
      fakeClock();
      // The stand-in database's own write, taken before any one-time answer is queued.
      const f = fixture(); const write = f.settle.getMockImplementation()!;
      startRefusal("database", f);
      f.settle.mockImplementationOnce(async parameters => {
        if (late) { await sleep(DEADLINE + 5_000); return write(parameters); }
        await write(parameters); return hang(); });
      const pending = run(f); const seen = watch(pending);
      await vi.advanceTimersByTimeAsync(DEADLINE - 1);
      expect(seen.done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      expect(await pending).toEqual(TIMED_OUT);
      expect(f.settle).toHaveBeenCalledTimes(2);
      if (late) {
        // Not landed yet: the turn waits and nothing warns.
        const waiting = await plainRead(f);
        expect(waiting.assistance).toBeNull();
        expect(stateOf(waiting).pendingTurn).toBe(true);
        await vi.advanceTimersByTimeAsync(5_000);
      }
      // Landed: the next read shows the closed turn and the warning; the write was made once.
      expect(f.settle).toHaveBeenCalledTimes(2);
      const later = await plainRead(f);
      expectWarned(later, false, true);
      expectNothingSaved(later);
      await expectNextSendSaved(f);
    });

    // After a closing write that landed, the Send signs in and reads, checks readiness, and signs in and reads again,
    // all under the same deadline. These calls are not counted in the saving reserve (review of piece B4, item 7).
    it.each(["the sign-in before the first read", "the first read", "the readiness check", "the last read"] as const)(
      "the closing write landed and %s after it never answers: the Send answers at the deadline without private state, and the next read shows the warning", async step => {
        fakeClock();
        const f = fixture(); const write = f.settle.getMockImplementation()!, read = f.read.getMockImplementation()!;
        startRefusal("database", f);
        let closed = false, reads = 0, hung = 0;
        const once = (wanted: boolean) => { if (!closed || !wanted || hung > 0) return false; hung += 1; return true; };
        f.settle.mockImplementationOnce(async parameters => { const row = await write(parameters); closed = true; return row; });
        vi.mocked(f.dependencies.authenticate).mockImplementation(() => once(step === "the sign-in before the first read") ? hang() : Promise.resolve(ACTOR));
        f.read.mockImplementation((...args) => {
          if (closed) reads += 1;
          return once((step === "the first read" && reads === 1) || (step === "the last read" && reads === 2)) ? hang() : read(...args); });
        vi.mocked(f.dependencies.resolveOperationalReadiness!).mockImplementation(() => once(step === "the readiness check") ? hang() : Promise.resolve(f.readiness));
        const pending = run(f); const seen = watch(pending);
        await vi.advanceTimersByTimeAsync(DEADLINE - 1);
        expect(seen.done).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(await pending).toEqual(TIMED_OUT);
        expect(hung).toBe(1);
        expect(f.settle).toHaveBeenCalledTimes(2);
        const later = await plainRead(f);
        expectWarned(later, false, true);
        expectNothingSaved(later);
        await expectNextSendSaved(f);
      });
  });

  // Piece B6 of the failed-Send build plan (2026-12-04): the precedence rule of Paul's answer 1b (decision record
  // of that day, 10:12:48 CST). When a safety, adults-only, support or pause notice applies at the same time, that
  // notice shows first, and the memory-refusal warning shows on the next read with room for it, while it still
  // applies (his answer 1a: until the Explorer's next Send in that conversation is prepared). Support and
  // adults-only assistance after a close and on an exact Retry are pinned in the piece B4 block above; this block
  // adds the pause on the three paths that can give the warning (the Send that closed its own turn, its exact
  // Retry, a plain read), the notices together, and a later Send. Stand-in AI and stand-in database only.
  describe("piece B6: Paul's answer 1b, a safety, adults-only, support or pause notice shows first", () => {
    const plainRead = (f: ReturnType<typeof fixture>) => readExplorerPrivateConversation(f.dependencies);
    const readiness = (f: ReturnType<typeof fixture>) => vi.mocked(f.dependencies.resolveOperationalReadiness!);
    const pause = (f: ReturnType<typeof fixture>) => vi.mocked(f.dependencies.repository.pause);
    const pauseNotice = (f: ReturnType<typeof fixture>) => vi.mocked(f.dependencies.renderer!.pauseNotice);
    const RESTRICTED = { ...POLICY, restrictedLevel: 3, version: 1 };
    const ADULT_STOP = { ...POLICY, adultReflectionStopped: true, version: 1 };
    const DENIED = { result: { ok: false, state: null, error: "denied" }, assistance: null };
    const PAUSED_NOTICE = { kind: "paused", body: "Synthetic pause notice.", persisted: false };
    const NO_PAUSE: ExplorerPrivatePauseRow = { outcome: "ok", notice_kind: null, crisis: false, adults_only: false };
    const pauseRow = (kind: NonNullable<ExplorerPrivatePauseRow["notice_kind"]>): ExplorerPrivatePauseRow =>
      ({ outcome: "ok", notice_kind: kind, crisis: false, adults_only: false });
    const INDIVIDUAL = pauseRow("individual");
    const PAUSE_KINDS = ["individual", "shared", "individual_and_shared"] as const;
    // A pause notice that cannot be written: the renderer answers nothing usable, or fails.
    const UNWRITABLE: readonly (readonly [string, (f: ReturnType<typeof fixture>) => void])[] = [
      ["answers an empty text", f => { pauseNotice(f).mockReturnValue(""); }],
      ["answers no text", f => { pauseNotice(f).mockReturnValue(undefined as unknown as string); }],
      ["fails", f => { pauseNotice(f).mockImplementation(() => { throw new Error("synthetic_pause_notice_failure"); }); }],
    ];
    // A pause read that does not say whether a pause applies.
    const NO_ANSWER: readonly (readonly [string, (f: ReturnType<typeof fixture>, after: () => boolean) => void])[] = [
      ["fails", (f, after) => { pause(f).mockImplementation(async () => { if (after()) throw new Error("synthetic_pause_read_failure"); return NO_PAUSE; }); }],
      ["gives another outcome", (f, after) => { pause(f).mockImplementation(async () => after() ? { outcome: "unavailable" } : NO_PAUSE); }],
    ];
    const closedAs = (f: ReturnType<typeof fixture>) => f.settle.mock.calls.some(call => call[0].p_failure_reason === "memory_refused");
    // A pause that begins while the Send runs: the Send's own first pause check sees none; every pause read from
    // the closing write on reports it, until the test ends the pause.
    function pauseFromClose(f: ReturnType<typeof fixture>, row: ExplorerPrivatePauseRow) {
      const held: { row: ExplorerPrivatePauseRow | null } = { row };
      pause(f).mockImplementation(async () => closedAs(f) && held.row !== null ? held.row : NO_PAUSE);
      return held;
    }
    function expectAdmitted(result: Awaited<ReturnType<typeof run>>) {
      expect(parseExplorerPrivateConversationResponse({ version: EXPLORER_PRIVATE_RESPONSE_VERSION, ...result }))
        .toEqual({ version: EXPLORER_PRIVATE_RESPONSE_VERSION, ...result });
    }
    afterEach(() => { vi.useRealTimers(); });

    describe("the one rule (explorerAssistanceWithMemoryRefused)", () => {
      const WARNING: ExplorerPrivateAssistance = { kind: "memory_refused", body: EXPLORER_MEMORY_REFUSED_WARNING_DRAFT, persisted: false };
      const INVITING: ExplorerPrivateAssistance = { kind: "memory_refused", body: EXPLORER_MEMORY_REFUSED_RETRY_DRAFT, persisted: false };
      const other = (kind: ExplorerPrivateAssistance["kind"]): ExplorerPrivateAssistance => ({ kind, body: "Synthetic " + kind + " notice.", persisted: false });
      // Paul's answer names four notices. In the app they are three kinds: "support" is the safety and support
      // assistance, "adult_policy" the adults-only assistance, "paused" the pause notice.
      const FIRST: readonly string[] = ["support", "adult_policy", "paused"];

      it("decides every assistance kind: a pause, support or adults-only notice shows before the warning; no other kind does", () => {
        expect([...EXPLORER_PRIVATE_ASSISTANCE_KINDS].sort()).toEqual(["adult_policy", "memory_refused", "paused", "reply_failed", "support", "temporarily_unavailable"]);
        for (const kind of EXPLORER_PRIVATE_ASSISTANCE_KINDS) {
          const notice = other(kind);
          for (const warning of [WARNING, INVITING]) {
            expect(explorerAssistanceWithMemoryRefused(notice, warning)).toBe(FIRST.includes(kind) ? notice : warning);
          }
        }
      });

      it("returns the other notice, or nothing, when the warning does not apply, and the warning when it is alone", () => {
        for (const kind of EXPLORER_PRIVATE_ASSISTANCE_KINDS) {
          const notice = other(kind);
          expect(explorerAssistanceWithMemoryRefused(notice, null)).toBe(notice);
        }
        expect(explorerAssistanceWithMemoryRefused(null, null)).toBeNull();
        expect(explorerAssistanceWithMemoryRefused(null, WARNING)).toBe(WARNING);
        expect(explorerAssistanceWithMemoryRefused(null, INVITING)).toBe(INVITING);
      });

      it("a kind the table does not hold never shows before the warning", () => {
        for (const kind of ["constructor", "toString", "hasOwnProperty", "__proto__", "Paused", ""]) {
          const notice = { kind, body: "Synthetic notice.", persisted: false } as unknown as ExplorerPrivateAssistance;
          expect(explorerAssistanceWithMemoryRefused(notice, WARNING)).toBe(WARNING);
        }
      });
    });

    describe("the Send that closed its own turn", () => {
      it.each(PAUSE_KINDS)("a %s pause that began while the Send ran: the pause notice comes first; the warning shows on the first read after the pause, and the next Send is saved", async kind => {
        for (const source of ["database", "app"] as const) {
          const f = startRefusal(source);
          const held = pauseFromClose(f, pauseRow(kind));
          const result = await run(f);
          expect(f.settle.mock.calls.at(-1)![0].p_failure_reason).toBe("memory_refused");
          expect(result.assistance).toEqual(PAUSED_NOTICE);
          expect(stateOf(result).pendingTurn).toBe(false);
          // Send stays usable while paused, as after a Send refused for the pause.
          expect(stateOf(result).providerState).toBe("available");
          expectNothingSaved(result);
          expectAdmitted(result);
          // Written as a plain read writes it: this Send's message is saved, so nothing says it was not sent.
          expect(pauseNotice(f)).toHaveBeenCalledExactlyOnceWith({ kind, crisis: null, adultsOnly: false, refused: false }, f.readiness);
          // The order after the closing write: a read, readiness, the pause, a last read.
          const closingOrder = f.settle.mock.invocationCallOrder.at(-1)!;
          expect(pause(f)).toHaveBeenCalledTimes(2);
          const pauseOrder = pause(f).mock.invocationCallOrder[1];
          const readsAfter = f.read.mock.invocationCallOrder.filter(order => order > closingOrder);
          expect(readsAfter).toHaveLength(2);
          expect(readiness(f)).toHaveBeenCalledTimes(2);
          expect(readsAfter[0]).toBeLessThan(readiness(f).mock.invocationCallOrder[1]);
          expect(readiness(f).mock.invocationCallOrder[1]).toBeLessThan(pauseOrder);
          expect(pauseOrder).toBeLessThan(readsAfter[1]);
          // While the pause lasts every read shows the pause notice; the database's mark is not used up.
          for (let reads = 0; reads < 3; reads += 1) {
            const paused = await plainRead(f);
            expect(paused.assistance).toEqual(PAUSED_NOTICE);
            expect(stateOf(paused).pendingTurn).toBe(false);
          }
          held.row = null;
          const later = await plainRead(f);
          expectWarned(later, false, true);
          expectNothingSaved(later);
          expectWarned(await plainRead(f), false, true);
          await expectNextSendSaved(f);
        }
      });

      it.each(UNWRITABLE)("under a pause whose notice the renderer %s, the warning has room, without the invitation", async (_name, arrange) => {
        for (const source of ["database", "app"] as const) {
          const f = startRefusal(source);
          pauseFromClose(f, INDIVIDUAL);
          arrange(f);
          const result = await run(f);
          expect(pauseNotice(f)).toHaveBeenCalledOnce();
          expectWarned(result, false, true);
          expect(result.assistance!.body).not.toContain("To try again");
        }
      });

      it.each(NO_ANSWER)("when the pause read after the close %s, the warning shows without the invitation", async (_name, arrange) => {
        for (const source of ["database", "app"] as const) {
          const f = startRefusal(source);
          arrange(f, () => closedAs(f));
          const result = await run(f);
          expect(pause(f)).toHaveBeenCalledTimes(2);
          expect(pauseNotice(f)).not.toHaveBeenCalled();
          expectWarned(result, false, true);
          expect(result.assistance!.body).not.toContain("To try again");
        }
      });

      it("control: when the pause read after the close answers that no pause applies, the warning carries the invitation", async () => {
        const f = startRefusal("database");
        const result = await run(f);
        expect(pause(f)).toHaveBeenCalledTimes(2);
        expect(pauseNotice(f)).not.toHaveBeenCalled();
        expectWarned(result, true);
      });

      it("when the reads after the close show no known safety state, the pause read's own flags choose the notice's supportive parts", async () => {
        for (const source of ["database", "app"] as const) {
          const f = startRefusal(source);
          pauseFromClose(f, { outcome: "ok", notice_kind: "shared", crisis: true, adults_only: true });
          const plain = f.read.getMockImplementation()!;
          f.read.mockImplementation(async (...parameters) => {
            const row = await plain(...parameters);
            return closedAs(f) ? { ...row, policy_state: null } : row;
          });
          const result = await run(f);
          expect(result.assistance).toEqual(PAUSED_NOTICE);
          expect(pauseNotice(f)).toHaveBeenCalledExactlyOnceWith({ kind: "shared", crisis: "urgent", adultsOnly: true, refused: false }, f.readiness);
        }
      });

      it("a denied pause read after the close: the Send answers denied, nothing more is read, and the next read shows the warning", async () => {
        const f = startRefusal("database");
        pause(f).mockResolvedValueOnce(NO_PAUSE).mockResolvedValueOnce({ outcome: "denied" });
        const result = await run(f);
        expect(result).toEqual(DENIED);
        expect(f.settle).toHaveBeenCalledTimes(2);
        expect(pause(f)).toHaveBeenCalledTimes(2);
        expect(f.read.mock.invocationCallOrder.at(-1)!).toBeLessThan(pause(f).mock.invocationCallOrder[1]);
        const later = await plainRead(f);
        expectWarned(later, false, true);
        await expectNextSendSaved(f);
      });

      it("without readiness after the close no pause is read (no pause notice could be written): the warning shows, with Send off", async () => {
        const f = startRefusal("app");
        pauseFromClose(f, INDIVIDUAL);
        readiness(f).mockResolvedValueOnce(f.readiness).mockResolvedValue(null as unknown as ExplorerPrivateOperationalReadiness);
        const result = await run(f);
        expect(pause(f)).toHaveBeenCalledOnce();
        expect(pauseNotice(f)).not.toHaveBeenCalled();
        expectWarned(result, false, false);
      });

      it.each([
        ["a support stop", RESTRICTED, "support", "Synthetic support failure assistance. No saved reply is claimed.", { crisis: "urgent", adultsOnly: false }],
        ["an adults-only stop", ADULT_STOP, "adult_policy", "Synthetic adult-policy failure assistance. No saved reply is claimed.", { crisis: null, adultsOnly: true }],
      ] as const)("%s and a pause after a close: the Send answers with the safety assistance, the next read shows the pause notice, and the read after the pause shows the warning", async (_name, policyState, kind, body, parts) => {
        for (const source of ["database", "app"] as const) {
          const f = startRefusal(source);
          const held = pauseFromClose(f, INDIVIDUAL);
          const plain = f.read.getMockImplementation()!;
          f.read.mockImplementation(async (...parameters) => {
            const row = await plain(...parameters);
            return closedAs(f) ? { ...row, policy_state: policyState } : row;
          });
          const result = await run(f);
          expect(result.assistance).toEqual({ kind, body, persisted: false });
          expect(stateOf(result).providerState).toBe("unavailable");
          expect(pauseNotice(f)).not.toHaveBeenCalled();
          expectNothingSaved(result);
          // A read writes no safety assistance; it writes the pause notice, from the conversation's own safety state.
          const paused = await plainRead(f);
          expect(paused.assistance).toEqual(PAUSED_NOTICE);
          expect(pauseNotice(f)).toHaveBeenCalledExactlyOnceWith({ kind: "individual", ...parts, refused: false }, f.readiness);
          held.row = null;
          expectWarned(await plainRead(f), false, true);
        }
      });

      it("the closing write landed and the pause read after it never answers: the Send answers at the deadline without private state, and the next read shows the warning", async () => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
        const DEADLINE = explorerSendDeadlineMilliseconds(60_000);
        const f = fixture(); const write = f.settle.getMockImplementation()!;
        startRefusal("database", f);
        let closed = false, hung = 0;
        f.settle.mockImplementationOnce(async parameters => { const row = await write(parameters); closed = true; return row; });
        pause(f).mockImplementation(() => {
          if (!closed || hung > 0) return Promise.resolve(NO_PAUSE);
          hung += 1; return new Promise<never>(() => undefined); });
        const pending = run(f); const seen = { done: false }; void pending.then(() => { seen.done = true; });
        await vi.advanceTimersByTimeAsync(DEADLINE - 1);
        expect(seen.done).toBe(false);
        await vi.advanceTimersByTimeAsync(1);
        expect(await pending).toEqual({ result: { ok: false, state: null, error: "unavailable" },
          assistance: { kind: "temporarily_unavailable", body: "Synthetic unavailable assistance. Reload to inspect saved state.", persisted: false } });
        expect(hung).toBe(1);
        expect(f.settle).toHaveBeenCalledTimes(2);
        const later = await plainRead(f);
        expectWarned(later, false, true);
        expectNothingSaved(later);
        await expectNextSendSaved(f);
      });
    });

    describe("a plain read (a Reload, a newly opened screen, another device)", () => {
      async function closed() { const f = startRefusal("app"); expectWarned(await run(f), true); pause(f).mockClear(); return f; }

      it.each(PAUSE_KINDS)("under a %s pause every read shows the pause notice; the warning shows on the first read after the pause, while it still applies", async kind => {
        const f = await closed();
        pause(f).mockResolvedValue(pauseRow(kind));
        for (let reads = 0; reads < 3; reads += 1) {
          const paused = await plainRead(f);
          expect(paused.assistance).toEqual(PAUSED_NOTICE);
          expect(stateOf(paused).providerState).toBe("available");
          expectAdmitted(paused);
          expect(pauseNotice(f)).toHaveBeenLastCalledWith({ kind, crisis: null, adultsOnly: false, refused: false }, f.readiness);
        }
        pause(f).mockResolvedValue(NO_PAUSE);
        expectWarned(await plainRead(f), false, true);
        // A pause that begins again comes first again, and the warning is still there after it.
        pause(f).mockResolvedValueOnce(pauseRow(kind));
        expect((await plainRead(f)).assistance).toEqual(PAUSED_NOTICE);
        expectWarned(await plainRead(f), false, true);
        await expectNextSendSaved(f);
        // Paul's answer 1a: the next Send ended the warning, so the read after a later pause shows no notice.
        pause(f).mockResolvedValueOnce(pauseRow(kind));
        expect((await plainRead(f)).assistance).toEqual(PAUSED_NOTICE);
        expect((await plainRead(f)).assistance).toBeNull();
      });

      it.each(UNWRITABLE)("under a pause whose notice the renderer %s, the warning has room", async (_name, arrange) => {
        const f = await closed();
        pause(f).mockResolvedValue(INDIVIDUAL);
        arrange(f);
        expectWarned(await plainRead(f), false, true);
        expect(pauseNotice(f)).toHaveBeenCalledOnce();
      });

      it.each(NO_ANSWER)("when the pause read %s, the warning shows", async (_name, arrange) => {
        const f = await closed();
        arrange(f, () => true);
        expectWarned(await plainRead(f), false, true);
        expect(pause(f)).toHaveBeenCalledOnce();
        expect(pauseNotice(f)).not.toHaveBeenCalled();
      });

      it("a denied pause read answers denied, with no warning and no state", async () => {
        const f = await closed();
        pause(f).mockResolvedValueOnce({ outcome: "denied" });
        expect(await plainRead(f)).toEqual(DENIED);
        expectWarned(await plainRead(f), false, true);
      });

      it("with the Guide unavailable, or with no readiness capability, no pause is read and the warning shows under a pause too", async () => {
        const f = await closed();
        pause(f).mockResolvedValue(INDIVIDUAL);
        readiness(f).mockResolvedValueOnce(null as unknown as ExplorerPrivateOperationalReadiness);
        expectWarned(await plainRead(f), false, false);
        readiness(f).mockRejectedValueOnce(new Error("synthetic_readiness_failure"));
        expectWarned(await plainRead(f), false, false);
        const bare: ExplorerPrivateConversationDependencies = { ...f.dependencies };
        delete (bare as { resolveOperationalReadiness?: unknown }).resolveOperationalReadiness;
        expectWarned(await readExplorerPrivateConversation(bare), false, false);
        expect(pause(f)).not.toHaveBeenCalled();
        expect(pauseNotice(f)).not.toHaveBeenCalled();
        // Control: with readiness the same pause comes first.
        expect((await plainRead(f)).assistance).toEqual(PAUSED_NOTICE);
      });

      it.each([
        ["a support stop", RESTRICTED, { crisis: "urgent", adultsOnly: false }],
        ["an adults-only stop", ADULT_STOP, { crisis: null, adultsOnly: true }],
      ] as const)("under %s a read writes no safety assistance, so the warning has room; a pause notice still comes first", async (_name, policyState, parts) => {
        const f = await closed();
        const plain = f.read.getMockImplementation()!;
        f.read.mockImplementation(async (...parameters) => ({ ...await plain(...parameters), policy_state: policyState }));
        expectWarned(await plainRead(f), false, true);
        pause(f).mockResolvedValueOnce(pauseRow("shared"));
        expect((await plainRead(f)).assistance).toEqual(PAUSED_NOTICE);
        expect(pauseNotice(f)).toHaveBeenCalledExactlyOnceWith({ kind: "shared", ...parts, refused: false }, f.readiness);
        expectWarned(await plainRead(f), false, true);
      });

      it("control: with no closed turn a pause notice shows as before, and with neither nothing shows", async () => {
        const f = fixture();
        pause(f).mockResolvedValueOnce(INDIVIDUAL);
        expect((await plainRead(f)).assistance).toEqual(PAUSED_NOTICE);
        expect((await plainRead(f)).assistance).toBeNull();
      });
    });

    describe("the Explorer's next Send while the warning still applies", () => {
      it("a Send refused for a pause gets the pause notice, not the warning; it is not prepared, so the warning shows on the first read after the pause", async () => {
        const f = startRefusal("app");
        expectWarned(await run(f), true);
        pause(f).mockResolvedValue(INDIVIDUAL);
        const second = await next(f);
        expect(second.assistance).toEqual(PAUSED_NOTICE);
        // This message was not sent or saved, and the notice says so (the existing wording choice for a refusal).
        expect(pauseNotice(f)).toHaveBeenCalledExactlyOnceWith({ kind: "individual", crisis: null, adultsOnly: false, refused: true }, f.readiness);
        expect(f.prepare).toHaveBeenCalledOnce();
        expect(stateOf(second).messages.some(message => message.body === "And another thing.")).toBe(false);
        expect((await plainRead(f)).assistance).toEqual(PAUSED_NOTICE);
        pause(f).mockResolvedValue(NO_PAUSE);
        expectWarned(await plainRead(f), false, true);
        await expectNextSendSaved(f);
      });

      it.each([
        ["a support stop", RESTRICTED, "support", "Synthetic support failure assistance. No saved reply is claimed."],
        ["an adults-only stop", ADULT_STOP, "adult_policy", "Synthetic adult-policy failure assistance. No saved reply is claimed."],
      ] as const)("a Send that fails before it is prepared under %s gets the safety assistance, not the warning; the warning shows on the next read", async (_name, policyState, kind, body) => {
        const f = startRefusal("app");
        expectWarned(await run(f), true);
        const plain = f.read.getMockImplementation()!;
        f.read.mockImplementation(async (...parameters) => ({ ...await plain(...parameters), policy_state: policyState }));
        vi.mocked(f.dependencies.repository.observe).mockResolvedValueOnce({ outcome: "unavailable" });
        const second = await next(f);
        expect(second.assistance).toEqual({ kind, body, persisted: false });
        expect(f.prepare).toHaveBeenCalledOnce();
        expectWarned(await plainRead(f), false, true);
      });
    });

    describe("an exact Retry of the closed Send", () => {
      type ReadRow = ExplorerPrivateRpcRow & Readonly<{ conversation_state: ExplorerConversationState; authority_context: Record<string, unknown> | null }>;
      async function retried(arrange: (f: ReturnType<typeof fixture>, rows: Readonly<{ row: ReadRow; replayRow: ReadRow }>) => void,
        alter: (row: ReadRow) => ReadRow = row => row) {
        const f = startRefusal("app");
        expectWarned(await run(f), true);
        const row: ReadRow = f.getReadRow();
        const fingerprint = f.getPrepared()!.p_command_fingerprint;
        const replayRow = alter({ ...row, outcome: "exact_replay", authority_context: { ...row.authority_context, replayMemoryRefused: true } });
        f.read.mockImplementation(async (_actor, operation) =>
          operation?.operationId === ID.operation && operation.fingerprint === fingerprint ? replayRow : row);
        pause(f).mockClear(); pauseNotice(f).mockClear(); readiness(f).mockClear(); f.read.mockClear();
        arrange(f, { row, replayRow });
        const replay = await run(f);
        expect(f.prepare).toHaveBeenCalledOnce(); expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
        return { f, replay };
      }

      it.each(PAUSE_KINDS)("under a %s pause the Retry gets the pause notice, not the warning or its invitation; the warning shows on the first read after the pause", async kind => {
        const { f, replay } = await retried(fixed => { pause(fixed).mockResolvedValue(pauseRow(kind)); });
        expect(replay.assistance).toEqual(PAUSED_NOTICE);
        expect(stateOf(replay).pendingTurn).toBe(false);
        expect(stateOf(replay).providerState).toBe("available");
        expectNothingSaved(replay);
        expectAdmitted(replay);
        expect(pauseNotice(f)).toHaveBeenCalledExactlyOnceWith({ kind, crisis: null, adultsOnly: false, refused: false }, f.readiness);
        // The Retry's order: its first read, readiness, the pause, a last read.
        expect(readiness(f)).toHaveBeenCalledOnce(); expect(pause(f)).toHaveBeenCalledOnce(); expect(f.read).toHaveBeenCalledTimes(2);
        expect(f.read.mock.invocationCallOrder[0]).toBeLessThan(readiness(f).mock.invocationCallOrder[0]);
        expect(readiness(f).mock.invocationCallOrder[0]).toBeLessThan(pause(f).mock.invocationCallOrder[0]);
        expect(pause(f).mock.invocationCallOrder[0]).toBeLessThan(f.read.mock.invocationCallOrder[1]);
        expect((await plainRead(f)).assistance).toEqual(PAUSED_NOTICE);
        pause(f).mockResolvedValue(NO_PAUSE);
        expectWarned(await plainRead(f), false, true);
      });

      it.each(UNWRITABLE)("under a pause whose notice the renderer %s, the Retry gets the warning without the invitation", async (_name, arrange) => {
        const { f, replay } = await retried(fixed => { pause(fixed).mockResolvedValue(INDIVIDUAL); arrange(fixed); });
        expect(pauseNotice(f)).toHaveBeenCalledOnce();
        expectWarned(replay, false, true);
        expect(replay.assistance!.body).not.toContain("To try again");
      });

      it.each(NO_ANSWER)("when the pause read %s, the Retry gets the warning without the invitation", async (_name, arrange) => {
        const { f, replay } = await retried(fixed => { arrange(fixed, () => true); });
        expect(pause(f)).toHaveBeenCalledOnce();
        expect(pauseNotice(f)).not.toHaveBeenCalled();
        expectWarned(replay, false, true);
      });

      it("control: when the pause read answers that no pause applies, the Retry gets the warning with the invitation", async () => {
        const { f, replay } = await retried(() => undefined);
        expect(pause(f)).toHaveBeenCalledOnce();
        expectWarned(replay, true);
      });

      it("a denied pause read: the Retry answers denied and nothing more is read", async () => {
        const { f, replay } = await retried(fixed => { pause(fixed).mockResolvedValueOnce({ outcome: "denied" }); });
        expect(replay).toEqual(DENIED);
        expect(f.read).toHaveBeenCalledOnce();
        expectWarned(await plainRead(f), false, true);
      });

      it("without readiness no pause is read: the Retry gets the warning, with Send off, under a pause too", async () => {
        const { f, replay } = await retried(fixed => {
          pause(fixed).mockResolvedValue(INDIVIDUAL);
          readiness(fixed).mockResolvedValue(null as unknown as ExplorerPrivateOperationalReadiness);
        });
        expect(pause(f)).not.toHaveBeenCalled();
        expectWarned(replay, false, false);
      });

      it.each([
        ["a support stop", RESTRICTED, "support", "Synthetic support failure assistance. No saved reply is claimed."],
        ["an adults-only stop", ADULT_STOP, "adult_policy", "Synthetic adult-policy failure assistance. No saved reply is claimed."],
      ] as const)("%s and a pause together: the Retry gets the safety assistance", async (_name, policyState, kind, body) => {
        const { f, replay } = await retried(fixed => { pause(fixed).mockResolvedValue(INDIVIDUAL); }, row => ({ ...row, policy_state: policyState }));
        expect(replay.assistance).toEqual({ kind, body, persisted: false });
        expect(pauseNotice(f)).not.toHaveBeenCalled();
      });

      it("a Send refused for a pause that turns out to be the closed Send's own duplicate gets the pause notice as a Retry does", async () => {
        const { f, replay } = await retried((fixed, rows) => {
          const replayed = fixed.read.getMockImplementation()!;
          let first = true;
          // The command's first read does not show the replay yet; the read after the pause refusal does.
          fixed.read.mockImplementation(async (actor, operation) => {
            if (first && operation !== undefined) { first = false; return rows.row; }
            return replayed(actor, operation); });
          pause(fixed).mockResolvedValue(INDIVIDUAL);
        });
        expect(pause(f)).toHaveBeenCalledTimes(2);
        expect(replay.assistance).toEqual(PAUSED_NOTICE);
        expect(pauseNotice(f)).toHaveBeenCalledExactlyOnceWith({ kind: "individual", crisis: null, adultsOnly: false, refused: false }, f.readiness);
        expectNothingSaved(replay);
      });

      it("control: other replays read no pause, as before: a Retry once a later Send was prepared, and a Retry of a failed reply", async () => {
        const later = await retried(fixed => { pause(fixed).mockResolvedValue(INDIVIDUAL); }, row => {
          const authority: Record<string, unknown> = { ...row.authority_context };
          delete authority.latestSendMemoryRefused;
          return { ...row, authority_context: authority };
        });
        expect(later.replay.assistance).toBeNull();
        expect(pause(later.f)).not.toHaveBeenCalled();
        const failedReply = await retried(fixed => { pause(fixed).mockResolvedValue(INDIVIDUAL); }, row => {
          const authority: Record<string, unknown> = { ...row.authority_context, replayFailedReply: true };
          delete authority.replayMemoryRefused; delete authority.latestSendMemoryRefused;
          return { ...row, authority_context: authority };
        });
        expect(failedReply.replay.assistance).toEqual({ kind: "reply_failed", body: EXPLORER_FAILED_REPLY_RETRY_DRAFT, persisted: false });
        expect(pause(failedReply.f)).not.toHaveBeenCalled();
      });
    });
  });

  // Piece B7 of the failed-Send build plan (section 6, row B7; sections 7.2 items 4 and 5, 7.3 and 7.4), 2026-12-04.
  // Pinned here, with the stand-in AI and the stand-in database:
  //   - the warning's actual words on each path (a typed Send, a Send started by a button, an exact Retry, a Reload,
  //     another device), written out in full, so that a changed word fails on its path and not only in the
  //     constants' own test;
  //   - how long the warning lasts (Paul's answer 1a) and where the invitation to Send again is withheld;
  //   - the original saving step's answer lost or unusable: no closing write, and the turn is shown as the database
  //     has it (plan 7.2 item 5);
  //   - the passing conflict of case 3 as it reaches the app (plan 7.2 item 4): the database's exact refusal is
  //     followed by exactly one closing write. The database's own side of that conflict needs a second database
  //     session and is in supabase/tests/explorer_memory_refused_lock_test.sql;
  //   - case 4's pin (plan 7.4): a stop or a confirmation that can be read under a recognized misspelling of the
  //     memory field still recovers, and that reply is saved.
  // The words are Paul's approved words of 2026-12-14; these tests follow them. What the
  // screen itself shows (the button note in place of the invitation, the warning kept on a read) is piece C1.
  describe("piece B7: the warning's words on each path, its lifetime, the invitation's limits, a lost answer, and case 4's recovery", () => {
    const WARNING_WORDS = "There was a problem, and your Virtual Guide's reply wasn't saved. If you asked for something in your message, it wasn't recorded.";
    const INVITING_WORDS = WARNING_WORDS + " To try again, choose Send.";
    const INVITATION = "To try again";
    const words = (body: string) => ({ kind: "memory_refused", body, persisted: false });
    const SOURCES = ["database", "app"] as const;
    const SETTLE_RPC = "solmind_settle_explorer_conversation_turn_v4";
    const plainRead = (f: ReturnType<typeof fixture>, dependencies = f.dependencies) => readExplorerPrivateConversation(dependencies);
    type ReadRow = ExplorerPrivateRpcRow & Readonly<{ conversation_state: ExplorerConversationState; authority_context: Record<string, unknown> | null }>;
    // From here on an exact Retry of the first Send is answered as the database's read answers it for a Send closed
    // as memory_refused (the replay mark beside whatever the plain read carries at that moment).
    function answerRetries(f: ReturnType<typeof fixture>, alter: (row: ReadRow) => ReadRow = row => row) {
      const fingerprint = f.getPrepared()!.p_command_fingerprint;
      f.read.mockImplementation(async (_actor, operation) => {
        const row = f.getReadRow();
        return operation?.operationId === ID.operation && operation.fingerprint === fingerprint
          ? alter({ ...row, outcome: "exact_replay", authority_context: { ...row.authority_context, replayMemoryRefused: true } }) : row;
      });
    }
    // A later Send of the same conversation, under its own operation.
    const later = (f: ReturnType<typeof fixture>, number: number, body: string, dependencies = f.dependencies) =>
      commandExplorerPrivateConversation({ command: send(body, { operationId: id("0", number), expectedRevision: 2 }), dependencies });
    afterEach(() => { vi.useRealTimers(); });

    it("the words themselves: the warning, the warning with the invitation, and the note the screen uses for a button", () => {
      expect(EXPLORER_MEMORY_REFUSED_WARNING_DRAFT).toBe(WARNING_WORDS);
      expect(EXPLORER_MEMORY_REFUSED_RETRY_DRAFT).toBe(INVITING_WORDS);
      expect(EXPLORER_MEMORY_REFUSED_BUTTON_NOTE).toBe(WARNING_WORDS);
      expect(WARNING_WORDS).not.toContain(INVITATION);
      // Never the November 10 failed-reply sentence, and nothing about the message box.
      expect(EXPLORER_FAILED_REPLY_RETRY_DRAFT).not.toBe(INVITING_WORDS);
      expect(INVITING_WORDS).not.toContain("message box");
    });

    describe.each(SOURCES)("the words on each path (%s refusal)", source => {
      it("a typed Send answers with the warning's words and the invitation", async () => {
        const f = startRefusal(source);
        const result = await run(f);
        expect(f.getPrepared()!.p_reply_choice).toBe(false);
        expect(result.assistance).toStrictEqual(words(INVITING_WORDS));
        expectNothingSaved(result);
        expect(stateOf(result).providerState).toBe("available");
      });

      // The server answers a button-started Send as it answers a typed one: it is the screen that knows the words
      // were never typed, and it puts the button note in their place (piece C1, as it does for a failed reply).
      it("a Send started by a button gets the same answer from the server; the note the screen is to show in its place has no invitation", async () => {
        const f = startRefusal(source);
        const result = await commandExplorerPrivateConversation({ command: send(NOW_BODY, { replyChoice: true }), dependencies: f.dependencies });
        expect(f.getPrepared()!.p_reply_choice).toBe(true);
        expect(f.settle.mock.calls.at(-1)![0]).toMatchObject({ p_reply_kind: "none", p_failure_reason: "memory_refused" });
        expect(result.assistance).toStrictEqual(words(INVITING_WORDS));
        expectNothingSaved(result);
        expect(EXPLORER_MEMORY_REFUSED_BUTTON_NOTE).toBe(WARNING_WORDS);
        expect(EXPLORER_MEMORY_REFUSED_BUTTON_NOTE).not.toContain(INVITATION);
        // The next read shows the warning alone, whatever started the Send.
        expect((await plainRead(f)).assistance).toStrictEqual(words(WARNING_WORDS));
      });

      it("an exact Retry answers with the same words and the invitation, never the November 10 sentence; with a later message the newest, the warning alone", async () => {
        const f = startRefusal(source);
        await run(f);
        const settles = f.settle.mock.calls.length;
        answerRetries(f);
        const replay = await run(f);
        expect(f.read).toHaveBeenCalledWith(ACTOR, { operationId: ID.operation, fingerprint: f.getPrepared()!.p_command_fingerprint });
        expect(replay.assistance).toStrictEqual(words(INVITING_WORDS));
        expect(replay.assistance!.body).not.toBe(EXPLORER_FAILED_REPLY_RETRY_DRAFT);
        expectNothingSaved(replay);
        // The second half pins a defensive check on a state the database does not produce: a later Explorer message
        // needs a prepared Send, and preparing it ends the mark (piece B2's check "the plain-read mark ends when the
        // next Send is prepared"), after which no warning applies at all. It pins the composition's own condition
        // that this Send's message is the newest.
        answerRetries(f, row => ({ ...row, conversation_state: { ...row.conversation_state, messages: [...row.conversation_state.messages,
          { id: id("f", 78), role: "explorer" as const, body: "A later message.", createdAt: "2026-10-25T18:05:00Z" }] } }));
        const behind = await run(f);
        expect(behind.assistance).toStrictEqual(words(WARNING_WORDS));
        // No Retry prepared, generated or saved anything.
        expect(f.prepare).toHaveBeenCalledOnce();
        expect(f.generate).toHaveBeenCalledOnce();
        expect(f.settle).toHaveBeenCalledTimes(settles);
      });

      // A Reload and a newly opened screen are the same plain read. The message box of a newly opened screen is
      // empty, and the server cannot know what a box holds, so no read ever invites another Send, also when Send works.
      it("a Reload or a newly opened screen shows the warning's words without the invitation, every time, also while Send works", async () => {
        const f = startRefusal(source);
        await run(f);
        for (let count = 0; count < 3; count += 1) {
          const reload = await plainRead(f);
          expect(reload.assistance).toStrictEqual(words(WARNING_WORDS));
          expect(reload.assistance!.body).not.toContain(INVITATION);
          expect(stateOf(reload).providerState).toBe("available");
          expect(stateOf(reload).pendingTurn).toBe(false);
        }
      });

      // The stand-in's read ignores who reads, and its prepare ends the mark, so "ended on both devices" holds here by
      // how the stand-in is built. This test proves the composition's side: it reads with the new sign-in and no
      // operation, and adds no warning of its own. The database's side is proven by piece B2's checks in
      // supabase/tests/explorer_memory_refused_reason_test.sql: "the plain-read mark on another device" and "the
      // plain-read mark has ended on the new login too".
      it("another device (a new sign-in of the same Explorer) reads the warning's words without the invitation, and its next Send is saved", async () => {
        const f = startRefusal(source);
        await run(f);
        const OTHER_DEVICE = { accountId: ID.actor, applicationSessionId: id("0", 77) };
        const other: ExplorerPrivateConversationDependencies = { ...f.dependencies, authenticate: vi.fn(async () => OTHER_DEVICE) };
        const opened = await plainRead(f, other);
        expect(f.read.mock.calls.at(-1)![0]).toEqual(OTHER_DEVICE);
        expect(f.read.mock.calls.at(-1)![1]).toBeUndefined();
        expect(opened.assistance).toStrictEqual(words(WARNING_WORDS));
        f.generate.mockResolvedValue(raw(0));
        const second = await later(f, 97, "From the other device.", other);
        expect(f.prepare.mock.calls.at(-1)![0]).toMatchObject({ p_user_session_id: OTHER_DEVICE.applicationSessionId, p_operation_id: id("0", 97) });
        expect(second.assistance).toBeNull();
        expect(stateOf(second).messages.at(-1)).toMatchObject({ role: "virtualGuide", body: "One saved synthetic reply." });
        // The warning has ended on both devices.
        expect((await plainRead(f, other)).assistance).toBeNull();
        expect((await plainRead(f)).assistance).toBeNull();
      });
    });

    // The stand-in's prepare ends the mark, and a prepare that fails never reaches that line, so the lifetime shown
    // here follows from how the stand-in is built. This test proves the composition's side: it adds no warning of
    // its own and shows none while a turn waits. The database's side is proven by piece B2's checks in
    // supabase/tests/explorer_memory_refused_reason_test.sql: "the plain-read mark: a prepare step that saves no
    // Send (here: stale revision) leaves the mark set" and "the plain-read mark ends when the next Send is prepared,
    // while that Send still waits".
    it("Paul's answer 1a in the words shown: the warning stays through reads and through a Send that is never prepared, and ends when the next Send is prepared, also while that Send waits", async () => {
      const f = startRefusal("database");
      expect((await run(f)).assistance).toStrictEqual(words(INVITING_WORDS));
      expect((await plainRead(f)).assistance).toStrictEqual(words(WARNING_WORDS));
      // A next Send whose preparation fails saves nothing and ends nothing: the warning is still shown afterwards.
      f.generate.mockResolvedValue(raw(0));
      f.prepare.mockRejectedValueOnce(new Error("synthetic_prepare_failure"));
      const unprepared = await later(f, 96, "A Send that is never prepared.");
      expect(f.prepare).toHaveBeenCalledTimes(2);
      expect(f.generate).toHaveBeenCalledOnce();
      expect(unprepared.assistance?.kind).not.toBe("memory_refused");
      const still = await plainRead(f);
      expect(still.assistance).toStrictEqual(words(WARNING_WORDS));
      expect(stateOf(still).messages.at(-1)!.body).toBe(NOW_BODY);
      // The next Send is prepared and its saving step fails: its turn waits, and the warning is gone.
      f.settle.mockRejectedValueOnce(new Error("synthetic_settlement_failure"));
      const waiting = await later(f, 95, "A Send whose turn waits.");
      expect(stateOf(waiting).pendingTurn).toBe(true);
      expect(waiting.assistance?.kind).not.toBe("memory_refused");
      for (let count = 0; count < 2; count += 1) {
        const reload = await plainRead(f);
        expect(stateOf(reload).pendingTurn).toBe(true);
        expect(reload.assistance).toBeNull();
      }
      // And were a read to carry the mark while a turn waits, the app itself still shows no warning.
      const row = f.getReadRow();
      f.read.mockImplementation(async () => ({ ...row, authority_context: { ...row.authority_context, latestSendMemoryRefused: true } }));
      const marked = await plainRead(f);
      expect(stateOf(marked).pendingTurn).toBe(true);
      expect(marked.assistance).toBeNull();
    });

    it("a second refused Send in a row gets its own warning with the invitation; after the Send that follows is saved, no warning is left", async () => {
      const f = startRefusal("app");
      expect((await run(f)).assistance).toStrictEqual(words(INVITING_WORDS));
      f.generate.mockResolvedValue(answer(0, DATABASE_REFUSALS[0][1]));
      f.settle.mockImplementationOnce(async () => REFUSED);
      const second = await later(f, 98, "A second try.");
      expect(f.settle).toHaveBeenCalledTimes(3);
      expect(f.settle.mock.calls[1][0]).toMatchObject({ p_operation_id: id("0", 98), p_reply_kind: "ordinary", p_failure_reason: null });
      expect(f.settle.mock.calls[2][0]).toMatchObject({ p_operation_id: id("0", 98), p_reply_kind: "none", p_failure_reason: "memory_refused" });
      expect(second.assistance).toStrictEqual(words(INVITING_WORDS));
      expect(stateOf(second).messages.slice(-2).map(message => [message.role, message.body]))
        .toEqual([["explorer", NOW_BODY], ["explorer", "A second try."]]);
      expect((await plainRead(f)).assistance).toStrictEqual(words(WARNING_WORDS));
      f.generate.mockResolvedValue(raw(0));
      const third = await later(f, 99, "And another thing.");
      expect(third.assistance).toBeNull();
      expect(stateOf(third).messages.at(-1)).toMatchObject({ role: "virtualGuide", body: "One saved synthetic reply." });
      expect((await plainRead(f)).assistance).toBeNull();
    });

    it("at 99 saved messages neither the Send, its exact Retry nor a Reload invites another Send; each shows the warning's words alone", async () => {
      const earlier = Array.from({ length: 98 - HISTORY.length }, (_, i) => ({
        ...HISTORY[i % 2], id: id("9", i), createdAt: "2026-10-24T18:00:00Z",
      }));
      const f = startRefusal("database", fixture({ history: [...earlier, ...HISTORY] }));
      const result = await run(f);
      expect(stateOf(result).messages).toHaveLength(99);
      expect(result.assistance).toStrictEqual(words(WARNING_WORDS));
      answerRetries(f);
      expect((await run(f)).assistance).toStrictEqual(words(WARNING_WORDS));
      expect((await plainRead(f)).assistance).toStrictEqual(words(WARNING_WORDS));
      expect(f.prepare).toHaveBeenCalledOnce();
      expect(f.settle).toHaveBeenCalledTimes(2);
    });

    // Fix round R1, F8 (review of piece B7, item 4): the allowed side of the limit. With 97 earlier messages the
    // Send's own message is the 98th, which leaves room for a message and its reply, so the invitation is given.
    it("at 98 saved messages (97 earlier, the Send's own the 98th) the Send and its exact Retry still invite another Send; a Reload shows the warning's words alone", async () => {
      const earlier = Array.from({ length: 97 - HISTORY.length }, (_, i) => ({
        ...HISTORY[i % 2], id: id("9", i), createdAt: "2026-10-24T18:00:00Z",
      }));
      const f = startRefusal("database", fixture({ history: [...earlier, ...HISTORY] }));
      const result = await run(f);
      expect(stateOf(result).messages).toHaveLength(98);
      expect(result.assistance).toStrictEqual(words(INVITING_WORDS));
      expectWarned(result, true);
      answerRetries(f);
      expect((await run(f)).assistance).toStrictEqual(words(INVITING_WORDS));
      expect((await plainRead(f)).assistance).toStrictEqual(words(WARNING_WORDS));
      expect(f.prepare).toHaveBeenCalledOnce();
      expect(f.settle).toHaveBeenCalledTimes(2);
    });

    describe("the original saving step's answer is lost or unusable (plan 7.2 item 5): no closing write is made", () => {
      const OUTER = DATABASE_REFUSALS[0][1];
      // The one saving step that was made is the original one: it carried the reply and the memory part.
      function expectNoClosingWrite(f: ReturnType<typeof fixture>) {
        expect(f.settle).toHaveBeenCalledOnce();
        expect(settlement(f)).toMatchObject({ p_reply_kind: "ordinary", p_reply_body: "One saved synthetic reply.", p_failure_reason: null });
        expect(settlement(f).p_memory!.changes).toHaveLength(1);
      }
      // What the Explorer is told when the outcome of a saving step is not known: the static assistance, never the warning.
      const UNCONFIRMED = { kind: "temporarily_unavailable", body: "Synthetic unavailable assistance. Reload to inspect saved state.", persisted: false };

      it("the step landed and its answer was lost: nothing is written again, and the saved reply is shown as the database has it", async () => {
        const f = start(answer(0, OUTER));
        const write = f.settle.getMockImplementation()!;
        f.settle.mockImplementationOnce(async parameters => { await write(parameters); throw new Error("synthetic_answer_lost"); });
        const result = await run(f);
        expectNoClosingWrite(f);
        // The saved turn was read again after the saving step.
        expect(f.read.mock.invocationCallOrder.at(-1)!).toBeGreaterThan(f.settle.mock.invocationCallOrder[0]);
        const saved = stateOf(result);
        expect(saved.pendingTurn).toBe(false);
        expect(saved.messages.at(-1)).toMatchObject({ role: "virtualGuide", body: "One saved synthetic reply." });
        expect(saved.messages.at(-2)).toMatchObject({ role: "explorer", body: NOW_BODY });
        expect(result.assistance).toEqual(UNCONFIRMED);
        // No mark, so no warning on any later read, and still one saving step.
        expect(f.getReadRow().authority_context).not.toHaveProperty("latestSendMemoryRefused");
        expect((await plainRead(f)).assistance).toBeNull();
        expect(f.settle).toHaveBeenCalledOnce();
      });

      const REJECTIONS: readonly (readonly [string, () => unknown])[] = [
        ["an ordinary error", () => new Error("synthetic_answer_lost")],
        ["an aborted request", () => new DOMException("The operation was aborted.", "AbortError")],
        ["a client time limit", () => new DOMException("The operation timed out.", "TimeoutError")],
        ["an error that only names the refusal", () => new Error("solmind_explorer_memory_outstanding_unsaved")],
        ["a rejection that is no error object", () => "memory_refused"],
      ];
      it.each(REJECTIONS)("the step was undone and its answer never came (%s): the turn stays waiting, exactly as today", async (_name, rejection) => {
        const f = start(answer(0, OUTER));
        f.settle.mockImplementationOnce(async () => { throw rejection(); });
        const result = await run(f);
        expectNoClosingWrite(f);
        expect(result).toEqual(await today());
        expect(result.assistance).toEqual(UNCONFIRMED);
        expectNothingSaved(result);
        const reload = await plainRead(f);
        expect(reload.assistance).toBeNull();
        expect(stateOf(reload).pendingTurn).toBe(true);
        expect(f.settle).toHaveBeenCalledOnce();
      });

      it.each([{ outcome: "denied" }, { outcome: "operation_conflict" }, { outcome: "memory_refused_later" }, { outcome: "MEMORY_REFUSED" },
        { outcome: "unknown" }] as const)("an answer that is neither a saved turn nor the refusal (%o) is not followed by a closing write", async row => {
        const f = start(answer(0, OUTER));
        f.settle.mockImplementationOnce(async () => row);
        const result = await run(f);
        expectNoClosingWrite(f);
        expect(result).toEqual(await today());
        expect((await plainRead(f)).assistance).toBeNull();
      });

      it.each([false, true])("the step never answers (it had landed: %s): its own alarm ends the wait, no closing write is sent, and the turn is shown as the database has it", async landed => {
        vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
        const f = start(answer(0, OUTER));
        const write = f.settle.getMockImplementation()!;
        f.settle.mockImplementationOnce(async parameters => { if (landed) await write(parameters); return new Promise<never>(() => undefined); });
        const pending = commandExplorerPrivateConversation({ command: send(), dependencies: withExplorerPrivateRequestBudgets(f.dependencies) });
        const seen = { done: false };
        void pending.then(() => { seen.done = true; });
        // The saving step's alarm is 10 s (explorerPrivateRequestBudgets.ts).
        await vi.advanceTimersByTimeAsync(10_000 - 1);
        expect(seen.done).toBe(false);
        expect(f.settle).toHaveBeenCalledOnce();
        await vi.advanceTimersByTimeAsync(1);
        const result = await pending;
        expectNoClosingWrite(f);
        expect(result.assistance).toEqual(UNCONFIRMED);
        expect(stateOf(result).pendingTurn).toBe(!landed);
        expect(stateOf(result).messages.at(-1)).toMatchObject(landed
          ? { role: "virtualGuide", body: "One saved synthetic reply." } : { role: "explorer", body: NOW_BODY });
        await vi.advanceTimersByTimeAsync(120_000);
        expect(f.settle).toHaveBeenCalledOnce();
        expect((await plainRead(f)).assistance).toBeNull();
      });

      // The real repository in front of a stand-in for the database connection: what each answer of the saving
      // step's call becomes for the app, counted in calls to the saving step. (The same answers through a real
      // PostgREST connection are piece B3.)
      type Reply = { data: unknown; error: unknown } | "write" | "reject";
      function throughRepository(f: ReturnType<typeof fixture>, replies: readonly Reply[]) {
        const write = f.settle.getMockImplementation()!;
        let call = 0;
        const rpc = vi.fn((name: string, parameters: unknown) => {
          void name;
          const reply = replies[Math.min(call, replies.length - 1)];
          call += 1;
          return { abortSignal: async () => {
            if (reply === "reject") throw new TypeError("fetch failed");
            if (reply === "write") return { data: [await write(parameters as ExplorerPrivateSettleParameters)], error: null };
            return reply;
          } };
        });
        const repository = createExplorerPrivateConversationRepository({ rpc } as unknown as Parameters<typeof createExplorerPrivateConversationRepository>[0]);
        f.settle.mockImplementation(parameters => repository.settle(parameters as Parameters<typeof repository.settle>[0]) as Promise<ExplorerPrivateRpcRow>);
        return rpc;
      }

      it.each([
        ["solmind_explorer_memory_outstanding_unsaved", "the passing conflict of case 3: a lock held past the saving step's lock limit"],
        ["solmind_explorer_memory_stop_ceiling", "a stop limit"],
      ] as const)("through the real repository: P0001 with exactly %s (%s) is followed by exactly one closing write, and the Explorer gets the warning", async (message, _why) => {
        void _why;
        const f = start(answer(0, OUTER));
        const rpc = throughRepository(f, [{ data: null, error: { code: "P0001", message } }, "write"]);
        const result = await run(f);
        expect(rpc.mock.calls.map(call => call[0])).toEqual([SETTLE_RPC, SETTLE_RPC]);
        const [refused, closing] = rpc.mock.calls.map(call => call[1] as Record<string, unknown>);
        expect(refused).toMatchObject({ p_operation_id: ID.operation, p_reply_kind: "ordinary", p_failure_reason: null });
        expect(Object.hasOwn(refused, "p_memory")).toBe(true);
        expect(closing).toMatchObject({ p_operation_id: ID.operation, p_status: "completed", p_reply_kind: "none", p_reply_body: null,
          p_reply_message_id: null, p_failure_reason: "memory_refused", p_model_level: 0 });
        expect(Object.hasOwn(closing, "p_memory")).toBe(false);
        expect(result.assistance).toStrictEqual(words(INVITING_WORDS));
        expectNothingSaved(result);
        // Reads and an exact Retry afterwards write nothing more.
        expect((await plainRead(f)).assistance).toStrictEqual(words(WARNING_WORDS));
        answerRetries(f);
        expect((await run(f)).assistance).toStrictEqual(words(INVITING_WORDS));
        expect(rpc).toHaveBeenCalledTimes(2);
      });

      it.each([
        ["a lock time-out that reaches the app as itself (55P03)", { data: null, error: { code: "55P03", message: "canceling statement due to lock timeout" } }],
        ["a statement time limit (57014)", { data: null, error: { code: "57014", message: "canceling statement due to statement timeout" } }],
        ["a deadlock (40P01)", { data: null, error: { code: "40P01", message: "deadlock detected" } }],
        ["the second-pass mismatch (case 6)", { data: null, error: { code: "P0001", message: "solmind_explorer_memory_apply_second_pass_mismatch" } }],
        ["the refusal's message under another code", { data: null, error: { code: "P0002", message: "solmind_explorer_memory_outstanding_unsaved" } }],
        ["the refusal's message with more text", { data: null, error: { code: "P0001", message: "solmind_explorer_memory_outstanding_unsaved: detail" } }],
        ["an error with no code", { data: null, error: { message: "solmind_explorer_memory_stop_ceiling" } }],
        ["an answer with no rows", { data: [], error: null }],
        ["a connection that fails", "reject"],
      ] as const)("through the real repository: %s stays a plain failure: no closing write, and the turn waits as today", async (_name, reply) => {
        const f = start(answer(0, OUTER));
        const rpc = throughRepository(f, [reply]);
        const result = await run(f);
        expect(rpc).toHaveBeenCalledOnce();
        expect(rpc.mock.calls[0][0]).toBe(SETTLE_RPC);
        expect((rpc.mock.calls[0][1] as Record<string, unknown>).p_failure_reason).toBeNull();
        expect(result).toEqual(await today());
        expect(stateOf(result).pendingTurn).toBe(true);
        expect((await plainRead(f)).assistance).toBeNull();
        expect(rpc).toHaveBeenCalledOnce();
      });

      // Piece B3 (plan 7.2 items 1 and 2), the app's side of the connection. Here the REAL supabase-js client
      // (the same createClient call and options as serviceRoleClient.ts) stands between the real repository and a
      // stand-in for the network only: the client's fetch. So the request below is the one the app would put on
      // the wire to PostgREST (the database's web layer), and each answer is read by supabase-js itself.
      // NOT proven here: that a real PostgREST accepts that request and answers a raised error in this form. The
      // answers below are written by hand in PostgREST's error form ({ code, details, hint, message }); the HTTP
      // status is given for the record only, since supabase-js looks at "ok or not" and the repository at the
      // code and the message. The database's side is in the trial file of piece B3 (not in this repository's
      // unit tests) and, with a real PostgREST, in a committed run that is still to be made.
      type Wire = Readonly<{ status: number; body?: unknown; raw?: string }> | "write" | "reject";
      type Sent = Readonly<{ url: string; method: string; headers: Record<string, string>; body: string }>;
      const WIRE_URL = "http://127.0.0.1:54321", WIRE_KEY = "synthetic-service-role-key";
      const raised = (code: string, message: string, status = 400): Wire => ({ status, body: { code, details: null, hint: null, message } });
      function throughSupabaseJs(f: ReturnType<typeof fixture>, replies: readonly Wire[]) {
        const write = f.settle.getMockImplementation()!;
        const sent: Sent[] = [];
        const json = { "content-type": "application/json; charset=utf-8" };
        const fetchStandIn: typeof fetch = async (input, init) => {
          const reply = replies[Math.min(sent.length, replies.length - 1)];
          const headers: Record<string, string> = {};
          new Headers(init?.headers).forEach((value, name) => { headers[name.toLowerCase()] = value; });
          sent.push({ url: String(input), method: String(init?.method), headers, body: String(init?.body) });
          if (reply === "reject") throw new TypeError("fetch failed");
          if (reply === "write") {
            return new Response(JSON.stringify([await write(JSON.parse(String(init?.body)) as ExplorerPrivateSettleParameters)]), { status: 200, headers: json });
          }
          return new Response(reply.raw ?? JSON.stringify(reply.body), { status: reply.status, headers: reply.raw === undefined ? json : { "content-type": "text/html" } });
        };
        const client = createClient(WIRE_URL, WIRE_KEY, { auth: { autoRefreshToken: false, persistSession: false },
          global: { fetch: fetchStandIn } });
        const repository = createExplorerPrivateConversationRepository(client);
        f.settle.mockImplementation(parameters => repository.settle(parameters as Parameters<typeof repository.settle>[0]) as Promise<ExplorerPrivateRpcRow>);
        return sent;
      }
      // What supabase-js put on the wire for one saving step: one POST to the saving step's address in the public
      // schema, as the service role, with the composition's object as the JSON body (every field, nothing added).
      function expectSavingStepRequest(request: Sent, handed: object) {
        expect(request.url).toBe(WIRE_URL + "/rest/v1/rpc/" + SETTLE_RPC);
        expect(request.method).toBe("POST");
        expect(request.headers).toMatchObject({ "content-type": "application/json", "content-profile": "public",
          apikey: WIRE_KEY, authorization: "Bearer " + WIRE_KEY });
        for (const name of ["prefer", "x-retry-count", "accept-profile"]) expect(Object.hasOwn(request.headers, name)).toBe(false);
        const body = JSON.parse(request.body) as Record<string, unknown>;
        expect(Object.keys(body).sort()).toEqual(Object.keys(handed).sort());
        expect(body).toStrictEqual(JSON.parse(JSON.stringify(handed)));
        return body;
      }
      const CLOSING_FIELDS = ["p_actor_user_account_id", "p_attention_item_id", "p_choices", "p_compass_responses", "p_compass_suggestions",
        "p_compass_topics", "p_configuration_fingerprint", "p_conversation_id", "p_delivery_interested", "p_failure_reason",
        "p_fallback_level", "p_fallback_minor_indicated", "p_fallback_policy_version", "p_model_level", "p_model_minor_indicated",
        "p_model_policy_version", "p_operation_id", "p_protocol_version", "p_reply_body", "p_reply_kind", "p_reply_message_id",
        "p_request_mode", "p_resource_policy_version", "p_status", "p_trusted_response_version", "p_user_session_id",
        "p_waypoint_response", "p_waypoint_suggestion"];

      it.each([
        ["solmind_explorer_memory_stop_ceiling", "a stop limit"],
        ["solmind_explorer_memory_outstanding_unsaved", "a waiting stop request that could not be saved"],
      ] as const)("piece B3, through the real supabase-js client: P0001 with exactly %s (%s), in PostgREST's error form, is followed by exactly one closing write, and the Explorer gets the warning", async (message, _why) => {
        void _why;
        const f = start(answer(1, OUTER));
        const sent = throughSupabaseJs(f, [raised("P0001", message), "write"]);
        const result = await run(f);
        expect(sent).toHaveLength(2);
        expect(f.settle).toHaveBeenCalledTimes(2);
        // The refused saving step: the reply, with its memory part.
        const refused = expectSavingStepRequest(sent[0], f.settle.mock.calls[0][0]);
        expect(refused).toMatchObject({ p_operation_id: ID.operation, p_status: "completed", p_reply_kind: "ordinary", p_failure_reason: null, p_model_level: 1 });
        expect(refused.p_memory).toMatchObject({ changes: [{ kind: "not_now" }] });
        // The closing write: the app's real closing object, field by field, as JSON.
        const closing = expectSavingStepRequest(sent[1], f.settle.mock.calls[1][0]);
        expect(Object.keys(closing).sort()).toEqual(CLOSING_FIELDS);
        expect(closing).toStrictEqual({ p_actor_user_account_id: ID.actor, p_user_session_id: ID.app, p_conversation_id: ID.conversation,
          p_operation_id: ID.operation, p_status: "completed", p_reply_message_id: null, p_reply_kind: "none", p_reply_body: null,
          p_model_level: 1, p_model_minor_indicated: false, p_protocol_version: "explorer-safety-reply.v2",
          p_request_mode: "classification_and_reply", p_configuration_fingerprint: SHA,
          p_fallback_policy_version: f.readiness.configuration.fallback.version, p_model_policy_version: f.readiness.modelPolicyVersion,
          p_trusted_response_version: f.readiness.configuration.trustedResponses.version,
          p_resource_policy_version: f.readiness.resourcePolicyVersion, p_fallback_level: refused.p_fallback_level,
          p_fallback_minor_indicated: refused.p_fallback_minor_indicated, p_delivery_interested: true, p_attention_item_id: null,
          p_choices: null, p_compass_suggestions: null, p_compass_responses: null, p_waypoint_suggestion: null,
          p_waypoint_response: null, p_failure_reason: "memory_refused", p_compass_topics: null });
        expect(typeof closing.p_fallback_level).toBe("number");
        expect(typeof closing.p_fallback_minor_indicated).toBe("boolean");
        expect(result.assistance).toStrictEqual(words(INVITING_WORDS));
        expectNothingSaved(result);
        // Reads and an exact Retry afterwards put no further saving step on the wire.
        expect((await plainRead(f)).assistance).toStrictEqual(words(WARNING_WORDS));
        answerRetries(f);
        expect((await run(f)).assistance).toStrictEqual(words(INVITING_WORDS));
        expect(sent).toHaveLength(2);
      });

      it.each([
        ["a statement time limit (57014; PostgREST answers 500)", raised("57014", "canceling statement due to statement timeout", 500)],
        ["a lock time-out that reaches the app as itself (55P03)", raised("55P03", "canceling statement due to lock timeout", 500)],
        ["a deadlock (40P01)", raised("40P01", "deadlock detected", 500)],
        ["a hold that cannot be saved (case 5: the plain error itself, here 22012)", raised("22012", "division by zero")],
        ["the second-pass mismatch (case 6)", raised("P0001", "solmind_explorer_memory_apply_second_pass_mismatch")],
        ["the refusal's message under another code", raised("P0002", "solmind_explorer_memory_stop_ceiling")],
        ["the refusal's message in an answer that is not JSON (a gateway's own page)", { status: 502, raw: "solmind_explorer_memory_stop_ceiling" }],
        ["the refusal's own error object answered with status 200", { status: 200, body: { code: "P0001", details: null, hint: null, message: "solmind_explorer_memory_stop_ceiling" } }],
        ["a saving step PostgREST does not find (404, PGRST202)", raised("PGRST202", "Could not find the function public." + SETTLE_RPC + " in the schema cache", 404)],
        ["a saving step PostgREST cannot choose between (300, PGRST203)", raised("PGRST203", "Could not choose the best candidate function", 300)],
        ["PostgREST not ready (503, PGRST002): supabase-js does not send the POST again", raised("PGRST002", "Could not query the database for the schema cache. Retrying.", 503)],
        ["an answer with no rows", { status: 200, body: [] }],
        ["an empty answer", { status: 200, raw: "" }],
        ["a connection that fails: supabase-js does not send the POST again", "reject"],
      ] as const)("piece B3, through the real supabase-js client: %s stays a plain failure: one request, no closing write, and the turn waits as today", async (_name, reply) => {
        const f = start(answer(0, OUTER));
        const sent = throughSupabaseJs(f, [reply]);
        const result = await run(f);
        expect(sent).toHaveLength(1);
        expect(f.settle).toHaveBeenCalledOnce();
        expect(expectSavingStepRequest(sent[0], f.settle.mock.calls[0][0]).p_failure_reason).toBeNull();
        expect(result).toEqual(await today());
        expect(stateOf(result).pendingTurn).toBe(true);
        expect((await plainRead(f)).assistance).toBeNull();
        expect(sent).toHaveLength(1);
      });

      it("piece B3, through the real supabase-js client: a refusal made by the app itself (case 4) puts only the closing write on the wire, and its answer is accepted", async () => {
        const f = start(answer(2, APP_REFUSALS[0][1]));
        const sent = throughSupabaseJs(f, ["write"]);
        const result = await run(f);
        expect(sent).toHaveLength(1);
        const closing = expectSavingStepRequest(sent[0], f.settle.mock.calls[0][0]);
        expect(Object.keys(closing).sort()).toEqual(CLOSING_FIELDS);
        expect(closing).toMatchObject({ p_status: "completed", p_reply_kind: "none", p_reply_body: null, p_reply_message_id: null,
          p_failure_reason: "memory_refused", p_model_level: 2, p_model_minor_indicated: false, p_delivery_interested: true });
        expect(result.assistance?.kind).toBe("memory_refused");
        expectNothingSaved(result);
      });
    });

    describe("case 4's pin (plan 7.4): what can be read under a recognized misspelling of the memory field still recovers", () => {
      const confirmation = '{"kind":"answer","questionId":"' + QUESTION + '","value":"confirm","scope":"material","noteIds":["' + CAND_A + '"],"sourceRef":"now"}';
      it.each([
        ["a stop under \"Memory\"", '"Memory":{"events":[' + stopOnNote + "]}", ["non_use"]],
        ["a stop under \"MEMORY\"", '"MEMORY":{"events":[' + stopWithoutNote + "]}", ["not_now"]],
        ["a stop under \"me_mo-ry\"", '"me_mo-ry":{"events":[' + stopOnNote + "]}", ["non_use"]],
        ["a confirmation under \"Memory\"", '"Memory":{"events":[' + confirmation + "]}", ["answer"]],
        ["a stop and a confirmation under \"_memory\", beside a note that is not read there",
          '"_memory":{"notes":[' + noteText + '],"events":[' + stopWithoutNote + "," + confirmation + "]}", ["not_now", "answer"]],
      ] as const)("%s: one saving step saves the reply with what was read; no closing write, no warning, no mark", async (_name, outer, kinds) => {
        for (const level of [0, 2]) {
          const f = start(answer(level, outer));
          const result = await run(f);
          expect(f.settle).toHaveBeenCalledOnce();
          expect(settlement(f)).toMatchObject({ p_status: "completed", p_reply_kind: "ordinary", p_reply_body: "One saved synthetic reply.",
            p_failure_reason: null, p_model_level: level });
          expect(settlement(f).p_memory!.changes.map(change => change.kind)).toEqual(kinds);
          expect(settlement(f).p_memory!.notes).toEqual([]);
          expect(result.assistance).toBeNull();
          const saved = stateOf(result);
          expect(saved.pendingTurn).toBe(false);
          expect(saved.messages.at(-1)).toMatchObject({ role: "virtualGuide", body: "One saved synthetic reply." });
          expect(saved.messages.at(-2)).toMatchObject({ role: "explorer", body: NOW_BODY });
          expect(f.getReadRow().authority_context).not.toHaveProperty("latestSendMemoryRefused");
          expect((await plainRead(f)).assistance).toBeNull();
        }
      });

      it("control: the same stop beside a recognized request that cannot be read is refused, and only the closing write is made", async () => {
        const f = start(answer(0, '"Memory":{"events":[' + stopOnNote + "," + unreadable + "]}"));
        const result = await run(f);
        expectClosedOnly(f);
        expect(result.assistance).toStrictEqual(words(INVITING_WORDS));
        expectNothingSaved(result);
      });

      it("a recovered stop that the database then refuses closes the turn like any other refused saving step", async () => {
        const f = start(answer(0, '"Memory":{"events":[' + stopWithoutNote + "]}"));
        f.settle.mockImplementationOnce(async () => REFUSED);
        const result = await run(f);
        expect(f.settle).toHaveBeenCalledTimes(2);
        expect(f.settle.mock.calls[0][0]).toMatchObject({ p_reply_kind: "ordinary", p_failure_reason: null });
        expect(f.settle.mock.calls[0][0].p_memory!.changes.map(change => change.kind)).toEqual(["not_now"]);
        expect(f.settle.mock.calls[1][0]).toMatchObject({ p_reply_kind: "none", p_failure_reason: "memory_refused" });
        expect(result.assistance).toStrictEqual(words(INVITING_WORDS));
        expectNothingSaved(result);
        await expectNextSendSaved(f);
      });
    });
  });
});

// Failed-Send fix, piece B1 round 2 (2026-12-04). Since migration 20261204000000 the read adds the mark
// latestSendMemoryRefused to the authority object from a Send closed as memory_refused until the next Send of the
// conversation is prepared, so the next Send's own reads carry it. Here the REAL context builder's strict check of
// the authority object runs in front of the stand-in context, on the row the composition hands to the builder and on
// the builder's own final read. Before this round that check refused the mark, the Send stopped before prepare, and
// since only prepare ends the mark, no Send could be prepared in that conversation again.
// Stand-in AI and stand-in database only: the mark is simply put on every read.
describe("failed Send, piece B1 round 2: the read's memory_refused marks do not keep the Explorer from sending again", () => {
  const facts = (marks: Record<string, unknown>) => ({ accountId: ID.actor, explorerId: ID.explorer, relationshipId: id("0", 10),
    guideId: id("0", 11), practiceId: id("0", 12), organizationId: id("0", 13), applicationSessionId: ID.app,
    applicationSessionExpiresAt: "2100-01-01T00:00:00.000Z", relationshipStatus: "active", onboardingStatus: "active",
    adultAffirmation: true, authorizationVersion: "AV3:" + SHA,
    onboarding: { responseId: ID.intake, answers: { supportNow: "Stand-in answer one.", usefulOutcome: "Stand-in answer two.",
      supportStyle: "Stand-in answer three.", guideContext: "Stand-in answer four.", communicationPreference: "Stand-in answer five.",
      doNotEmphasize: "Stand-in answer six." } },
    requiredConsentDocumentIds: [id("0", 15)], compassEvidence: [], memoryEvidence: null, ...marks });
  function wired(marks: Record<string, unknown>) {
    const f = fixture({ memory: null });
    f.read.mockImplementation(async () => ({ ...f.getReadRow(), authority_context: facts(marks) }));
    const strict = vi.fn(createPrivateExplorerConversationContextBuilder({ repository: { read: f.read }, configuration: {
      methodologyContextPackVersionId: ID.version, promptVersion: "stand-in-prompt-v1", instructionVersion: "stand-in-instructions-v1",
      roleVersion: "stand-in-role-v1", globalPolicy: { version: "stand-in-policy-v1", text: "Stand-in global policy." },
      roleBehavior: { version: "stand-in-behavior-v1", text: "Stand-in role text." },
      crisisBehavior: { version: "stand-in-crisis-v1", text: "Stand-in crisis text." },
      methodologyContext: { version: "stand-in-methodology-v1", text: "Stand-in methodology." } } }));
    const standIn = f.buildContext;
    const buildContext: NonNullable<ExplorerPrivateConversationDependencies["buildContext"]> = async input => {
      // The real builder's result is not used: only its checks count here. It is called as the adapter calls it.
      await strict({ actor: input.actor, row: { ...input.row, conversation_state: input.row.conversation_state }, state: input.state,
        command: input.command, ids: input.ids, mode: input.mode, ...(input.signal === undefined ? {} : { signal: input.signal }) });
      return standIn(input);
    };
    const run = () => commandExplorerPrivateConversation({ command: send(), dependencies: { ...f.dependencies, buildContext } });
    return { f, strict, run };
  }

  it.each([{}, { latestSendMemoryRefused: true }, { replayMemoryRefused: true }, { latestSendMemoryRefused: true, replayMemoryRefused: true }])(
    "with the marks %j on every read the Send passes the real authority check, is prepared and is saved", async marks => {
      const { f, strict, run } = wired(marks);
      const result = await run();
      expect(strict).toHaveBeenCalledOnce();
      await expect(strict.mock.results[0].value).resolves.toBeDefined();
      // The builder's own final read (a plain read, with no operation identity) was the last read before prepare,
      // and it returned the same marks.
      const prepareOrder = f.prepare.mock.invocationCallOrder[0];
      const finalRead = f.read.mock.invocationCallOrder.map((order, index) => ({ order, index }))
        .filter(entry => entry.order < prepareOrder).at(-1)!;
      expect(f.read.mock.calls[finalRead.index]).toHaveLength(1);
      expect(finalRead.order).toBeGreaterThan(strict.mock.invocationCallOrder[0]);
      const finalRow = await f.read.mock.results[finalRead.index].value;
      expect(finalRow.authority_context).toEqual(facts(marks));
      expect(f.prepare).toHaveBeenCalledOnce(); expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
      expect(settlement(f)).toMatchObject({ p_operation_id: ID.operation, p_reply_kind: "ordinary", p_failure_reason: null });
      expect(result.assistance).toBeNull();
      expect(result.result.ok && result.result.state.messages.at(-1)).toMatchObject({ role: "virtualGuide", body: "One saved synthetic reply." });
      // Nothing of the marks reaches the prepared Send or the AI.
      expect(JSON.stringify(f.getPrepared())).not.toContain("MemoryRefused");
      expect(JSON.stringify(f.generate.mock.calls[0][0])).not.toContain("MemoryRefused");
    });

  it.each(["latestSendMemoryRefused", "replayMemoryRefused"])("%s given as anything but exactly true is refused before prepare", async key => {
    for (const value of [false, "true", 1, null]) {
      const { f, strict, run } = wired({ [key]: value });
      const result = await run();
      expect(strict).toHaveBeenCalledOnce();
      await expect(strict.mock.results[0].value).rejects.toThrow("explorer_conversation_context_unavailable");
      expect(f.prepare).not.toHaveBeenCalled(); expect(f.generate).not.toHaveBeenCalled(); expect(f.settle).not.toHaveBeenCalled();
      expect(result.result.ok && result.result.state.pendingTurn).toBe(false);
    }
  });

  it("control: any other unknown key in the authority object is still refused before prepare", async () => {
    const { f, strict, run } = wired({ latestSendMemoryRefusedX: true });
    await run();
    await expect(strict.mock.results[0].value).rejects.toThrow("explorer_conversation_context_unavailable");
    expect(f.prepare).not.toHaveBeenCalled(); expect(f.generate).not.toHaveBeenCalled();
  });
});
