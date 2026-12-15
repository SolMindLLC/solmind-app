import { createHash } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createPrivateExplorerConversationContextBuilder, EXPLORER_CONTEXT_SOURCE_ID_LIMIT,
  EXPLORER_CONVERSATION_CONTEXT_SELECTION_VERSION, EXPLORER_PRIVATE_CONVERSATION_CONTEXT_SELECTION_VERSION,
  EXPLORER_PRIVATE_MEMORY_CONVERSATION_CONTEXT_SELECTION_VERSION,
  type ExplorerConversationContextConfiguration, type ExplorerMemoryLabelFitter,
} from "../explorerConversationContext";
import type { ExplorerConversationDependencies, ExplorerConversationRpcRow } from "../explorerConversationComposition";
import { EXPLORER_CONVERSATION_VERSION, type ExplorerConversationState } from "../../explorerConversationContract";
import { EXPLORER_CONTEXT_EXCLUSION_MATCHER_VERSION, inspectExplorerContextExclusions } from "../explorerContextExclusionGuard";
import {
  assembleExplorerSafeContext, EXPLORER_MEMORY_TIME_CONTEXT_CONTRACT_VERSION, EXPLORER_MEMORY_CONTEXT_VERSION,
  EXPLORER_MEMORY_EVIDENCE_FAILURE, parseExplorerMemoryEvidence,
} from "../../context/explorerSafeContext";
import { fitExplorerMemoryLabels } from "../explorerMemoryTokenCount";
import { mapExplorerMemory } from "../explorerPrivateConversationComposition";
import { parseExplorerSafetyMemory } from "../explorerSafetyReplyContract";

// The real assembler, wrapped only so a test can take the exact envelope the builder handed to it.
vi.mock("../../context/explorerSafeContext", async importOriginal => {
  const actual = await importOriginal<typeof import("../../context/explorerSafeContext")>();
  return { ...actual, assembleExplorerSafeContext: vi.fn(actual.assembleExplorerSafeContext) };
});

// Message times (item 2, 2026-12-14): the builder reads the clock for the time section of an ordinary reply's
// context. A fixed clock (the Date object only; no timer is faked) keeps two builds of one context byte-identical.
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-10-24T05:10:00.000Z") }); });
afterAll(() => { vi.useRealTimers(); });
// Memory step 2 (2026-11-17): the memory section of the context, built by the real builder and assembler.
const uuid = (number: number) => `00000000-0000-4000-8000-${number.toString(16).padStart(12, "0")}`;
const ids = Object.freeze({ conversationId: uuid(1), messageId: uuid(2), snapshotId: uuid(3), invocationId: uuid(4), replyId: uuid(5), logicalOperationId: uuid(18) });
const actor = Object.freeze({ accountId: uuid(6), applicationSessionId: uuid(7) });
const NOTE = uuid(501), OTHER_NOTE = uuid(502), QUESTION = uuid(601), TOPIC = uuid(701);
// The two notes the pending clarification most likely means.
const CANDIDATE_A = uuid(503), CANDIDATE_B = uuid(504);
const stopId = (number: number) => uuid(8000 + number);
const LABEL_80 = "The argument with my sister about selling our mother's house after the funeral x";
function configuration(): ExplorerConversationContextConfiguration {
  return { methodologyContextPackVersionId: uuid(8), promptVersion: "conversation-prompt-v1",
    instructionVersion: "conversation-instructions-v1", roleVersion: "explorer-role-v1",
    globalPolicy: { version: "global-policy-v1", text: "Synthetic global policy for this pure test." },
    roleBehavior: { version: "virtual-guide-behavior-v1", text: "Support Explorer reflection and choice." },
    crisisBehavior: { version: "crisis-behavior-v1", text: "Use the approved safety boundary." },
    methodologyContext: { version: "methodology-v1", text: "Use the synthetic approved reflection method." } };
}
function state(count = 4): ExplorerConversationState {
  return { version: EXPLORER_CONVERSATION_VERSION, conversationId: ids.conversationId,
    waypointCapacity: { activeCount: 0, activeLimit: 20, historyRoom: true, conversationRoom: true },
    waypointProjection: { kind: "current_heads", limit: 20, hasMore: false, totalHeads: 0 },
    revision: 7, providerState: "available", pendingTurn: false, turnedDownLimitReached: false, waypointDraft: null,
    compassMode: "automatic", compassChanges: [],
    messages: Array.from({ length: count }, (_unused, index) => ({ id: uuid(100 + index),
      role: index % 2 === 0 ? "explorer" as const : "virtualGuide" as const, body: `Saved message ${index}`, createdAt: "2026-10-24T05:00:00.000Z" })),
    compassItems: [], priorityId: null, attentionId: null, waypoints: [] };
}
type Stop = { ref: string; id: string; kind: string; scope: string | null; topicId: string | null; label: string | null;
  candidates: { id: string; sourceMessageIds: string[] }[] | null; setDownLocalDate: string | null };
function evidence(stops?: Stop[]) {
  return {
    notes: [{ id: NOTE, version: 2, whoseWords: "explorer_words", highlight: true, state: "current", notImportant: false, sourceMessageIds: [uuid(102), uuid(100)] },
      { id: OTHER_NOTE, version: 1, whoseWords: "virtual_guide_reading", highlight: false, state: "retired", notImportant: true, sourceMessageIds: [uuid(102)] }],
    stops: stops ?? [{ ref: "s1", id: stopId(1), kind: "not_now", scope: null, topicId: TOPIC, label: null, candidates: null, setDownLocalDate: null },
      { ref: "s2", id: stopId(2), kind: "non_use", scope: "material", topicId: null, label: "the hospital stay", candidates: null, setDownLocalDate: null },
      { ref: "s5", id: stopId(5), kind: "non_use_pending", scope: null, topicId: null, label: "something about her sister",
        candidates: [{ id: CANDIDATE_A, sourceMessageIds: [uuid(102), uuid(100)] }, { id: CANDIDATE_B, sourceMessageIds: [uuid(102)] }],
        setDownLocalDate: null },
      { ref: "s7", id: stopId(7), kind: "stop_questions", scope: null, topicId: null, label: null, candidates: null, setDownLocalDate: null }],
    question: { id: QUESTION, kind: "clarify_non_use", stopRef: "s5", noteId: null } as { id: string; kind: string; stopRef: string | null; noteId: string | null } | null,
    // Round 8: always present; an empty list when there is no outstanding request.
    outstanding: [] as unknown[],
  };
}
const manyStops = (count: number, label: (index: number) => string = () => LABEL_80): Stop[] => Array.from({ length: count }, (_unused, index) =>
  ({ ref: "s" + (index + 1), id: stopId(index + 1), kind: "non_use", scope: "material", topicId: null, label: label(index), candidates: null, setDownLocalDate: null }));
function authority(memoryEvidence?: unknown) {
  return { accountId: actor.accountId, explorerId: uuid(9), relationshipId: uuid(10), guideId: uuid(11), practiceId: uuid(12),
    organizationId: uuid(13), applicationSessionId: actor.applicationSessionId, applicationSessionExpiresAt: "2100-01-01T00:00:00.000Z",
    relationshipStatus: "active", onboardingStatus: "active", adultAffirmation: true, authorizationVersion: `AV3:${"B".repeat(64)}`,
    onboarding: { responseId: uuid(14), answers: { supportNow: "I want to make room for a calmer morning.",
      usefulOutcome: "I want to find one useful next step.", supportStyle: "Reflection with a gentle pace.",
      guideContext: "I prefer to start with my own words.", communicationPreference: "Brief and clear.",
      doNotEmphasize: "Please do not focus on productivity." } },
    requiredConsentDocumentIds: [uuid(16), uuid(15)], compassEvidence: [],
    ...(memoryEvidence === undefined ? {} : { memoryEvidence }) };
}
type BuildInput = Parameters<NonNullable<ExplorerConversationDependencies["buildContext"]>>[0];
function fixture(options: { memoryEvidence?: unknown; history?: ExplorerConversationState; mode?: "classification_and_reply" | "classification_only";
  fit?: ExplorerMemoryLabelFitter | null } = {}) {
  const history = options.history ?? state();
  const row: ExplorerConversationRpcRow = { outcome: "ok", authority_context: authority(options.memoryEvidence), conversation_state: history };
  const read = vi.fn(async () => structuredClone(row));
  const build = createPrivateExplorerConversationContextBuilder({ repository: { read }, configuration: configuration(),
    ...(options.fit === null ? {} : { fitMemoryLabels: options.fit ?? fitExplorerMemoryLabels }) });
  const input: BuildInput & { mode: "classification_and_reply" | "classification_only" } = { actor, row, state: history,
    command: { kind: "send", operationId: uuid(17), expectedRevision: history.revision, body: "What might a calmer morning look like?" },
    ids, mode: options.mode ?? "classification_and_reply" };
  return { build: () => build(input), read };
}
async function built(options: Parameters<typeof fixture>[0] = {}) {
  const result = await fixture(options).build();
  const context = JSON.parse(result.request.authorizedContext) as Record<string, unknown> & {
    memoryContext?: { version: string; notes: Record<string, unknown>[]; stops: { ref: string; label: string | null }[]; question: unknown } };
  return { result, context, serialized: result.request.authorizedContext,
    sources: result.evidence.p_context_source_ids as readonly string[] };
}
const UNAVAILABLE = "explorer_conversation_context_unavailable";

describe("memory step 2: the memory section of the context", () => {
  it("is present in reply mode when the read supplies memory evidence, directly after the Compass section", async () => {
    const { context, serialized, sources } = await built({ memoryEvidence: evidence() });
    // Message times (item 2, 2026-12-14): the revision ends in "+time-v1" and the time section follows the memory section.
    expect(EXPLORER_PRIVATE_MEMORY_CONVERSATION_CONTEXT_SELECTION_VERSION).toBe("wi007-v0.1+onboarding-fields-v2+compass-v9+memory-v1+time-v1");
    expect(EXPLORER_MEMORY_TIME_CONTEXT_CONTRACT_VERSION).toBe(EXPLORER_PRIVATE_MEMORY_CONVERSATION_CONTEXT_SELECTION_VERSION);
    expect(context.contractVersion).toBe(EXPLORER_MEMORY_TIME_CONTEXT_CONTRACT_VERSION);
    expect(Object.keys(context)).toEqual(["contractVersion", "aiRole", "actorRoleContext", "globalPolicy", "roleBehavior", "crisisBehavior",
      "methodologyContext", "sessionContext", "approvedContinuity", "compassContext", "memoryContext", "timeContext",
      "currentSessionMessages", "immediateExplorerMessage", "outputRequirements"]);
    expect(context.memoryContext).toEqual({ version: "explorer-memory-context.v1",
      notes: [
        // No note text; references of its sources inside the window, ascending, in the Compass section's numbering.
        { id: NOTE, version: 2, whoseWords: "explorer_words", highlight: true, state: "current", notImportant: false, sourceRefs: ["h0", "h2"] },
        { id: OTHER_NOTE, version: 1, whoseWords: "virtual_guide_reading", highlight: false, state: "retired", notImportant: true, sourceRefs: ["h2"] },
      ],
      stops: [{ ref: "s1", kind: "not_now", scope: null, topicId: TOPIC, label: null, candidates: null },
        { ref: "s2", kind: "non_use", scope: "material", topicId: null, label: "the hospital stay", candidates: null },
        // A pending clarification lists its candidates: ids and source references, never note text.
        { ref: "s5", kind: "non_use_pending", scope: null, topicId: null, label: "something about her sister",
          candidates: [{ id: CANDIDATE_A, sourceRefs: ["h0", "h2"] }, { id: CANDIDATE_B, sourceRefs: ["h2"] }] },
        // The question stop has nothing but its reference.
        { ref: "s7", kind: "stop_questions", scope: null, topicId: null, label: null, candidates: null }],
      outstanding: [],
      question: { id: QUESTION, kind: "clarify_non_use", stopRef: "s5", noteId: null } });
    expect(EXPLORER_MEMORY_CONTEXT_VERSION).toBe("explorer-memory-context.v1");
    expect(serialized).toContain(',"memoryContext":{"version":"explorer-memory-context.v1",');
    expect(serialized.indexOf('"compassContext"')).toBeLessThan(serialized.indexOf('"memoryContext"'));
    expect(serialized.indexOf('"memoryContext"')).toBeLessThan(serialized.indexOf('"timeContext"'));
    expect(serialized.indexOf('"timeContext"')).toBeLessThan(serialized.indexOf('"currentSessionMessages"'));
    // The memory section keeps its exact version-1 shape: no date and no time in it.
    expect(JSON.stringify(context.memoryContext)).not.toContain("setDownLocalDate");
    // The stop ids are sources but are not in the section; the references are.
    expect(serialized).not.toContain(stopId(2));
    // Note ids, stop ids and the question id join the listed sources.
    for (const source of [NOTE, OTHER_NOTE, stopId(1), stopId(2), stopId(5), stopId(7), QUESTION, CANDIDATE_A, CANDIDATE_B]) expect(sources).toContain(source);
    expect([...sources]).toEqual([...sources].sort());
  });

  it("a note's source message outside the last 24 messages is still a listed source, without a reference", async () => {
    const history = state(30);
    const memory = evidence();
    memory.notes[0].sourceMessageIds = [uuid(100), uuid(128)];
    const { context, sources } = await built({ memoryEvidence: memory, history });
    // Message 0 is outside the window; message 28 is the window's 22nd entry.
    expect(context.memoryContext!.notes[0].sourceRefs).toEqual(["h22"]);
    expect(sources).toContain(uuid(100));
  });

  it("is absent in classification-only mode, with its sources, and the context is the same as without evidence", async () => {
    const withEvidence = await built({ memoryEvidence: evidence(), mode: "classification_only" });
    expect(withEvidence.context.contractVersion).toBe(EXPLORER_CONVERSATION_CONTEXT_SELECTION_VERSION);
    expect(Object.hasOwn(withEvidence.context, "memoryContext")).toBe(false);
    expect(Object.hasOwn(withEvidence.context, "compassContext")).toBe(false);
    for (const source of [NOTE, OTHER_NOTE, stopId(1), stopId(2), stopId(5), stopId(7), QUESTION, CANDIDATE_A, CANDIDATE_B]) expect(withEvidence.sources).not.toContain(source);
    const without = await built({ mode: "classification_only" });
    expect(withEvidence.serialized).toBe(without.serialized);
    // Even a set of labels that could not be counted does not matter there: nothing memory-related is built.
    await expect(built({ memoryEvidence: evidence(), mode: "classification_only", fit: null })).resolves.toBeDefined();
  });

  it("is absent when the read supplies null evidence or none: the context keeps its earlier bytes and revision", async () => {
    const none = await built({ memoryEvidence: null });
    const absent = await built();
    expect(none.context.contractVersion).toBe(EXPLORER_PRIVATE_CONVERSATION_CONTEXT_SELECTION_VERSION);
    expect(Object.hasOwn(none.context, "memoryContext")).toBe(false);
    expect(none.serialized).toBe(absent.serialized);
    expect(none.sources).toEqual(absent.sources);
    await expect(built({ memoryEvidence: null, fit: null })).resolves.toBeDefined();
  });

  it("an enrolled conversation with no notes and no stops yet still carries the (empty) section", async () => {
    const { context } = await built({ memoryEvidence: { notes: [], stops: [], question: null, outstanding: [] } });
    expect(context.contractVersion).toBe(EXPLORER_MEMORY_TIME_CONTEXT_CONTRACT_VERSION);
    expect(context.memoryContext).toEqual({ version: "explorer-memory-context.v1", notes: [], stops: [], outstanding: [], question: null });
  });

  it("labels are supplied whole while they fit and shortened to equal shares when they do not; no stop is dropped", async () => {
    const whole = await built({ memoryEvidence: evidence(manyStops(58)) });
    expect(whole.context.memoryContext!.stops.map(stop => stop.label)).toEqual(Array.from({ length: 58 }, () => LABEL_80));
    const stops = manyStops(60, index => index === 7 ? "A short one" : LABEL_80);
    const shortened = await built({ memoryEvidence: evidence(stops) });
    const supplied = shortened.context.memoryContext!.stops;
    expect(supplied.map(stop => stop.ref)).toEqual(stops.map(stop => stop.ref));
    supplied.forEach((stop, index) => {
      expect(stop.label).not.toBeNull();
      expect(stop.label!.length).toBeGreaterThan(0);
      expect(stops[index].label!.startsWith(stop.label!)).toBe(true);
    });
    expect(supplied[7].label).toBe("A short one");
    expect(supplied[0].label).toBe("The argument with my sister about selling our mother's house after the funeral");
    // Every stop id is still a listed source.
    for (const stop of stops) expect(shortened.sources).toContain(stop.id);
  });

  // Fix round, A3. Round 1 built nothing here; that made the Send end with the "unavailable" notice. Now the context
  // is built so that the message can be saved and the Send counted, and it is marked so that it is never sent.
  it("labels that cannot fit even shortened: the context is still built, every stop with its label's first character, and marked as over the allowance", async () => {
    const worst = "\u{10000}".repeat(40);
    const fits = await built({ memoryEvidence: evidence(manyStops(125, () => worst)) });
    expect(Object.hasOwn(fits.result, "memoryLabelsOverAllowance")).toBe(false);
    const over = await built({ memoryEvidence: evidence(manyStops(126, () => worst)) });
    expect(over.result.memoryLabelsOverAllowance).toBe(true);
    const supplied = over.context.memoryContext!.stops;
    expect(supplied).toHaveLength(126);
    expect(supplied.map(stop => stop.ref)).toEqual(Array.from({ length: 126 }, (_unused, index) => "s" + (index + 1)));
    expect(supplied.every(stop => stop.label === "\u{10000}")).toBe(true);
    // One such label among ordinary ones: every stop is there, none dropped, each label a beginning of its own.
    const mixed = manyStops(150, index => index === 3 ? worst : LABEL_80);
    const one = await built({ memoryEvidence: { notes: [], question: null, stops: mixed, outstanding: [] } });
    expect(one.result.memoryLabelsOverAllowance).toBe(true);
    one.context.memoryContext!.stops.forEach((stop, index) => expect(mixed[index].label!.startsWith(stop.label!) && stop.label!.length > 0).toBe(true));
    // A counter that says so is believed whatever labels it returns, and anything but a plain false marks the context.
    for (const mark of [true, "yes", 1, null]) {
      const marked = await built({ memoryEvidence: evidence(), fit: stops => ({ labels: stops.map(stop => stop.label), overAllowance: mark as boolean }) });
      expect(marked.result.memoryLabelsOverAllowance).toBe(true);
    }
    const plain = await built({ memoryEvidence: evidence(), fit: stops => ({ labels: stops.map(stop => stop.label), overAllowance: false }) });
    expect(Object.hasOwn(plain.result, "memoryLabelsOverAllowance")).toBe(false);
    // Classification-only requests and conversations without evidence are never marked.
    expect(Object.hasOwn((await built({ memoryEvidence: evidence(manyStops(126, () => worst)), mode: "classification_only" })).result, "memoryLabelsOverAllowance")).toBe(false);
  });

  // Fix round, A2: the question stop is supplied for the whole conversation, however long ago it was recorded.
  it("a question stop recorded long before the last 24 messages is still supplied, and still keeps such questions from being recorded", async () => {
    const history = state(60);
    const memory = { notes: [{ id: NOTE, version: 1, whoseWords: "explorer_words", highlight: false, state: "current", notImportant: false,
      // The note rests on message 56, inside the window; the stop was recorded at message 2, far outside it.
      sourceMessageIds: [uuid(156)] }],
      stops: [{ ref: "s1", id: stopId(1), kind: "stop_questions", scope: null, topicId: null, label: null, candidates: null, setDownLocalDate: null }], question: null, outstanding: [] };
    const { context, serialized, sources } = await built({ memoryEvidence: memory, history });
    expect(context.memoryContext!.stops).toEqual([{ ref: "s1", kind: "stop_questions", scope: null, topicId: null, label: null, candidates: null }]);
    expect(sources).toContain(stopId(1));
    expect(sources).not.toContain(uuid(102));
    // The real mapper, on the real context: a question about importance is dropped; a new note is still mapped.
    const part = parseExplorerSafetyMemory({ notes: [{ text: "A new note.", whoseWords: "explorer_words", sourceRefs: ["now"], highlight: false }],
      events: [{ kind: "asked", question: "importance", noteId: NOTE }, { kind: "asked", question: "reading", noteId: NOTE }] });
    const mapped = mapExplorerMemory({ authorizedContext: serialized, evidence: memory, memory: part, floor: true, level: 0 });
    expect(mapped?.notes).toHaveLength(1);
    expect(mapped?.changes).toEqual([]);
    // Without the stop the same question is recorded.
    const open = { ...memory, stops: [] };
    const without = await built({ memoryEvidence: open, history });
    expect(mapExplorerMemory({ authorizedContext: without.serialized, evidence: open, memory: part, floor: true, level: 0 })?.changes)
      .toEqual([{ kind: "asked", question: "importance", stopId: null, stopIndex: null, pointId: NOTE },
        { kind: "asked", question: "reading", stopId: null, stopIndex: null, pointId: NOTE }]);
  });

  it("without the counter no memory section is built, and a counter's answer is checked before it is used", async () => {
    await expect(built({ memoryEvidence: evidence(), fit: null })).rejects.toThrow(UNAVAILABLE);
    const wrong: ExplorerMemoryLabelFitter[] = [
      stops => ({ labels: stops.slice(1).map(stop => stop.label) }),
      stops => ({ labels: [...stops.map(stop => stop.label), "extra"] }),
      stops => ({ labels: stops.map(stop => stop.label === null ? null : "") }),
      stops => ({ labels: stops.map(stop => stop.label === null ? null : "another label") }),
      stops => ({ labels: stops.map(stop => stop.label === null ? null : stop.label.slice(1)) }),
      stops => ({ labels: stops.map(stop => stop.label === null ? null : stop.label.slice(0, 4)) }),
      stops => ({ labels: stops.map(() => null) }),
      stops => ({ labels: stops.map(stop => stop.label ?? "a label where none is stored") }),
      () => ({ labels: "none" as unknown as (string | null)[] }),
      () => { throw new Error("explorer_memory_labels_cannot_fit"); },
    ];
    for (const fit of wrong) await expect(built({ memoryEvidence: evidence(), fit })).rejects.toThrow(UNAVAILABLE);
    // "the " keeps a trailing space; a clean beginning is accepted.
    const clean: ExplorerMemoryLabelFitter = stops => ({ labels: stops.map(stop => stop.label === null ? null : stop.label.slice(0, 3)) });
    const { context } = await built({ memoryEvidence: evidence(), fit: clean });
    expect(context.memoryContext!.stops.map(stop => stop.label)).toEqual([null, "the", "som", null]);
  });

  // The bound on a Send's listed sources is 600 on both sides since memory step 2 (it was 169, which 143 stops beside
  // a full window of 24 messages would already have exceeded). Every listed note, every open stop, the asked
  // question and every message a note rests on is a source.
  it("the sources bound of a Send: 150 stops beside a full window are listed; beyond 600 sources nothing is built", async () => {
    expect(EXPLORER_CONTEXT_SOURCE_ID_LIMIT).toBe(600);
    const most = await built({ memoryEvidence: { notes: [], question: null, stops: manyStops(150, () => "the dog"), outstanding: [] }, history: state(24) });
    // The onboarding answers, the methodology pack, 24 messages, the new message and 150 stops.
    expect(most.sources).toHaveLength(2 + 24 + 1 + 150);
    expect(most.context.memoryContext!.stops).toHaveLength(150);
    // 256 stops without labels and many notes, each resting on one of 100 messages.
    const history = state(100);
    const stops: Stop[] = Array.from({ length: 256 }, (_unused, index) =>
      ({ ref: "s" + (index + 1), id: stopId(index + 1), kind: "not_now", scope: null, topicId: TOPIC, label: null, candidates: null, setDownLocalDate: null }));
    const notes = (count: number) => Array.from({ length: count }, (_unused, index) => ({ id: uuid(20_000 + index), version: 1,
      whoseWords: "explorer_words", highlight: false, state: "current", notImportant: false, sourceMessageIds: [uuid(100 + index % 100)] }));
    // 2 + 100 messages + the new message + 256 stops + 241 notes = 600.
    const full = await built({ memoryEvidence: { notes: notes(241), stops, question: null, outstanding: [] }, history });
    expect(full.sources).toHaveLength(600);
    await expect(built({ memoryEvidence: { notes: notes(242), stops, question: null, outstanding: [] }, history })).rejects.toThrow(UNAVAILABLE);
  });

  it("refuses malformed evidence and a note that rests on a message of another conversation", async () => {
    const elsewhere = evidence(); elsewhere.notes[0].sourceMessageIds = [uuid(999)];
    await expect(built({ memoryEvidence: elsewhere })).rejects.toThrow(UNAVAILABLE);
    // The same for a candidate of a pending clarification: nothing from another conversation is accepted.
    const candidateElsewhere = evidence(); candidateElsewhere.stops[2].candidates![0].sourceMessageIds = [uuid(999)];
    await expect(built({ memoryEvidence: candidateElsewhere })).rejects.toThrow(UNAVAILABLE);
    const bad: unknown[] = [undefined, "evidence", [], {}, { ...evidence(), extra: 1 }, { ...evidence(), notes: "x" },
      { ...evidence(), stops: [{ ref: "s1", id: stopId(1), kind: "non_use", scope: null, topicId: null, label: null }] },
      { ...evidence(), stops: [{ ref: "s2", id: stopId(1), kind: "non_use", scope: null, topicId: null, label: "b" },
        { ref: "s1", id: stopId(2), kind: "non_use", scope: null, topicId: null, label: "a" }] },
      { ...evidence(), question: { id: QUESTION, kind: "offer", stopRef: null, noteId: null } }];
    for (const value of bad.slice(1)) {
      await expect(built({ memoryEvidence: value })).rejects.toThrow(UNAVAILABLE);
      expect(() => parseExplorerMemoryEvidence(value)).toThrow(EXPLORER_MEMORY_EVIDENCE_FAILURE);
    }
    expect(() => parseExplorerMemoryEvidence(undefined)).toThrow(EXPLORER_MEMORY_EVIDENCE_FAILURE);
    expect(parseExplorerMemoryEvidence(null)).toBeNull();
    expect(parseExplorerMemoryEvidence(evidence())).toEqual(evidence());
  });

  it("message times: a stop's set-down date is a real date or null on a not-now stop, and null on every other kind", async () => {
    // stops: [0] "not now" on a topic, [1] "don't use that", [2] pending clarification, [3] the question stop.
    const dated = evidence(); dated.stops[0].setDownLocalDate = "2026-12-01";
    expect(parseExplorerMemoryEvidence(dated)).toEqual(dated);
    expect(Object.isFrozen(parseExplorerMemoryEvidence(dated)!.stops[0])).toBe(true);
    const leap = evidence(); leap.stops[0].setDownLocalDate = "2028-02-29";
    expect(parseExplorerMemoryEvidence(leap)!.stops[0].setDownLocalDate).toBe("2028-02-29");
    await expect(built({ memoryEvidence: dated })).resolves.toBeDefined();
    const refused: ((stops: Record<string, unknown>[]) => void)[] = [
      stops => { delete stops[0].setDownLocalDate; },
      stops => { stops[0].setDownLocalDate = undefined; },
      stops => { stops[0].setDownLocalDate = ""; },
      stops => { stops[0].setDownLocalDate = "2026-12-1"; },
      stops => { stops[0].setDownLocalDate = "2026-12-01T00:00:00Z"; },
      stops => { stops[0].setDownLocalDate = " 2026-12-01"; },
      stops => { stops[0].setDownLocalDate = "2026-13-01"; },
      stops => { stops[0].setDownLocalDate = "2026-02-30"; },
      stops => { stops[0].setDownLocalDate = "2027-02-29"; },
      stops => { stops[0].setDownLocalDate = "2026-00-10"; },
      stops => { stops[0].setDownLocalDate = "12/01/2026"; },
      stops => { stops[0].setDownLocalDate = 20261201; },
      stops => { stops[0].setDownLocalDate = true; },
      stops => { stops[0].setDownLocalDate = { date: "2026-12-01" }; },
      // Only a "not now" stop may carry a date.
      stops => { stops[1].setDownLocalDate = "2026-12-01"; },
      stops => { stops[2].setDownLocalDate = "2026-12-01"; },
      stops => { stops[3].setDownLocalDate = "2026-12-01"; },
      stops => { delete stops[1].setDownLocalDate; },
      // No other date or time key on a stop.
      stops => { stops[0].setDownAt = "2026-12-01T10:00:00Z"; },
      stops => { stops[0].utcOffsetMinutes = -360; },
    ];
    for (const change of refused) {
      const value = evidence(); change(value.stops as unknown as Record<string, unknown>[]);
      expect(() => parseExplorerMemoryEvidence(value)).toThrow(EXPLORER_MEMORY_EVIDENCE_FAILURE);
      await expect(built({ memoryEvidence: value })).rejects.toThrow(UNAVAILABLE);
    }
  });
});

describe("memory step 2: the assembler's strict check of the memory section", () => {
  async function envelope(): Promise<Record<string, unknown> & { memoryContext: { notes: Record<string, unknown>[]; stops: Record<string, unknown>[]; question: Record<string, unknown> | null } & Record<string, unknown> }> {
    const spy = vi.mocked(assembleExplorerSafeContext);
    spy.mockClear();
    await built({ memoryEvidence: evidence() });
    return structuredClone(spy.mock.calls.at(-1)![0]) as never;
  }
  it("accepts the builder's envelope and keeps the section's place and bytes", async () => {
    const input = await envelope();
    const result = assembleExplorerSafeContext(input);
    expect(result.context.memoryContext?.stops).toHaveLength(4);
    expect(Object.isFrozen(result.context.memoryContext?.stops[0])).toBe(true);
    expect(result.serialized).toContain(`"memoryContext":${JSON.stringify(result.context.memoryContext)},"timeContext":${
      JSON.stringify(result.context.timeContext)},"currentSessionMessages":`);
  });
  it("ties the section to its own contract version, both ways, and to the Compass section", async () => {
    const compassOnly = await envelope(); compassOnly.contractVersion = "wi007-v0.1+onboarding-fields-v2+compass-v9+time-v1";
    expect(() => assembleExplorerSafeContext(compassOnly)).toThrow();
    // Message times (item 2): the two revisions from before the time section are refused, with or without it.
    for (const old of ["wi007-v0.1+onboarding-fields-v2+compass-v9", "wi007-v0.1+onboarding-fields-v2+compass-v9+memory-v1"]) {
      const older = await envelope(); older.contractVersion = old;
      expect(() => assembleExplorerSafeContext(older)).toThrow();
      delete (older as Record<string, unknown>).timeContext;
      expect(() => assembleExplorerSafeContext(older)).toThrow();
    }
    const noTime = await envelope(); delete (noTime as Record<string, unknown>).timeContext;
    expect(() => assembleExplorerSafeContext(noTime)).toThrow();
    const missing = await envelope(); delete (missing as Record<string, unknown>).memoryContext;
    expect(() => assembleExplorerSafeContext(missing)).toThrow();
    const noCompass = await envelope(); delete noCompass.compassContext;
    expect(() => assembleExplorerSafeContext(noCompass)).toThrow();
    const base = await envelope(); base.contractVersion = "wi007-v0.1+onboarding-fields-v2"; delete base.compassContext;
    expect(() => assembleExplorerSafeContext(base)).toThrow();
    const other = await envelope(); other.contractVersion = "wi007-v0.1+onboarding-fields-v2+compass-v9+memory-v2";
    expect(() => assembleExplorerSafeContext(other)).toThrow();
  });
  it("refuses a section that is not exactly the closed shape", async () => {
    type Section = Awaited<ReturnType<typeof envelope>>["memoryContext"];
    const cases: ((section: Section) => void)[] = [
      section => { section.version = "explorer-memory-context.v0"; },
      section => { section.extra = 1; },
      section => { delete (section as Record<string, unknown>).question; },
      section => { section.notes = "none" as never; },
      section => { section.notes[0].text = "Note text is never supplied."; },
      section => { section.notes[1].id = section.notes[0].id; },
      section => { section.notes[0].id = uuid(100); },
      section => { section.notes[0].id = ids.messageId; },
      section => { section.notes[0].version = 0; },
      section => { section.notes[0].whoseWords = "guide"; },
      section => { section.notes[0].state = "deleted"; },
      section => { section.notes[0].highlight = "yes"; },
      section => { section.notes[0].notImportant = null; },
      section => { section.notes[0].sourceRefs = ["h1"]; },
      section => { section.notes[0].sourceRefs = ["h2", "h0"]; },
      section => { section.notes[0].sourceRefs = ["h0", "h0"]; },
      section => { section.notes[0].sourceRefs = ["now"]; },
      section => { section.stops[0].ref = "s0"; },
      section => { section.stops[1].ref = "s1"; },
      section => { section.stops.reverse(); },
      section => { section.stops[1].kind = "paused"; },
      section => { section.stops[1].scope = "all"; },
      section => { section.stops[1].topicId = "topic"; },
      section => { section.stops[1].id = stopId(2); },
      section => { section.stops[1].label = null; },
      section => { section.stops[0].topicId = null; },
      section => { section.stops[1].label = ""; },
      section => { section.stops[1].label = "x".repeat(81); },
      section => { section.stops[1].label = "two\nlines"; },
      // Fix round: candidates exactly on a pending clarification; a question stop has nothing but its reference.
      section => { delete (section.stops[1] as Record<string, unknown>).candidates; },
      section => { section.stops[1].candidates = []; },
      section => { section.stops[2].candidates = null; },
      section => { section.stops[2].candidates = [{ id: CANDIDATE_A }]; },
      section => { section.stops[2].candidates = [{ id: CANDIDATE_A, sourceRefs: ["h1"] }]; },
      section => { section.stops[2].candidates = [{ id: CANDIDATE_A, sourceRefs: ["h2", "h0"] }]; },
      section => { section.stops[2].candidates = [{ id: CANDIDATE_A, sourceRefs: [], text: "No note text." }]; },
      section => { section.stops[2].candidates = [{ id: CANDIDATE_A, sourceRefs: [] }, { id: CANDIDATE_A, sourceRefs: [] }]; },
      section => { section.stops[2].candidates = [1, 2, 3, 4].map(number => ({ id: uuid(900 + number), sourceRefs: [] })); },
      section => { section.stops[2].candidates = [{ id: uuid(100), sourceRefs: [] }]; },
      section => { section.stops[3].label = "questions"; },
      section => { section.stops[3].scope = "topic"; },
      section => { section.stops[3].topicId = TOPIC; },
      section => { section.stops[3].candidates = []; },
      section => { section.stops.push({ ref: "s9", kind: "stop_questions", scope: null, topicId: null, label: null, candidates: null }); },
      section => { section.question!.kind = "offer"; },
      section => { section.question!.stopRef = "five"; },
      section => { section.question!.id = section.notes[0].id; },
      section => { section.question!.noteId = "note"; },
      section => { section.question!.askedAt = "2026-11-17"; },
    ];
    for (const change of cases) {
      const input = await envelope();
      change(input.memoryContext);
      expect(() => assembleExplorerSafeContext(input)).toThrow();
    }
  });
});

describe("memory step 2: the exclusion guard and the new root key", () => {
  const binding = { explorerId: uuid(9), sessionId: ids.conversationId, relationshipId: uuid(10) };
  const manifest = (entries: { entityId: string; text: string }[]) => ({ contractVersion: EXPLORER_CONTEXT_EXCLUSION_MATCHER_VERSION,
    explorerId: binding.explorerId, relationshipId: binding.relationshipId,
    entries: entries.map(entry => ({ entityType: "private_note" as const, entityId: entry.entityId,
      normalizedContentSha256: createHash("sha256").update(entry.text).digest("hex").toUpperCase() })) });
  const inspect = (serializedContext: string, includedSourceIds: readonly string[], entries: { entityId: string; text: string }[] = []) =>
    inspectExplorerContextExclusions({ serializedContext, includedSourceIds, expectedBinding: binding, manifest: manifest(entries) });
  it("accepts a context with the memory section and inspects its labels and its source ids like any other", async () => {
    const { serialized, sources } = await built({ memoryEvidence: evidence() });
    expect(inspect(serialized, sources, [{ entityId: uuid(901), text: "unrelated private text" }])).toEqual({ status: "clear" });
    expect(inspect(serialized, sources, [{ entityId: uuid(901), text: "the hospital stay" }]))
      .toMatchObject({ status: "blocked", reason: "excluded_content" });
    expect(inspect(serialized, sources, [{ entityId: stopId(2), text: "unrelated private text" }]))
      .toMatchObject({ status: "blocked", reason: "excluded_identifier" });
    expect(inspect(serialized, sources, [{ entityId: NOTE, text: "unrelated private text" }]))
      .toMatchObject({ status: "blocked", reason: "excluded_identifier" });
  });
  it("refuses the memory root key under another revision, without the Compass section, and any unknown root key", async () => {
    const { serialized, sources } = await built({ memoryEvidence: evidence() });
    const rewrite = (change: (context: Record<string, unknown>) => void) => { const context = JSON.parse(serialized) as Record<string, unknown>; change(context); return JSON.stringify(context); };
    expect(() => inspect(rewrite(context => { context.contractVersion = "wi007-v0.1+onboarding-fields-v2+compass-v9+time-v1"; }), sources)).toThrow();
    expect(() => inspect(rewrite(context => { context.contractVersion = "wi007-v0.1+onboarding-fields-v2+compass-v9+memory-v1"; }), sources)).toThrow();
    expect(() => inspect(rewrite(context => { delete context.timeContext; }), sources)).toThrow();
    expect(() => inspect(rewrite(context => { delete context.compassContext; }), sources)).toThrow();
    expect(() => inspect(rewrite(context => { context.memoryNotes = {}; }), sources)).toThrow();
    // The memory revision without its section is refused by the assembler; the guard at least requires the pair.
    const compass = await built({ memoryEvidence: null });
    expect(inspect(compass.serialized, compass.sources)).toEqual({ status: "clear" });
    expect(() => inspect(rewrite.call(null, () => undefined).replace('"memoryContext"', '"memoryContext2"'), sources)).toThrow();
  });
});

// Round 8, point 1 (Paul's case A, meeting of 2026-11-20): outstanding requests. A stop that names no note and
// could not be recorded is kept by the database and supplied in the evidence under `outstanding` (no id, no
// reference, no candidates), until it is recorded. Every closed shape on this side reads the new field.
describe("memory step 2, round 8, point 1: outstanding requests in the evidence and the memory section", () => {
  type Outstanding = { kind: string; scope: string | null; topicId: string | null; label: string | null };
  const EVERY_KIND: Outstanding[] = [
    { kind: "not_now", scope: null, topicId: null, label: "the move" },
    { kind: "not_now", scope: null, topicId: TOPIC, label: null },
    { kind: "non_use", scope: "material", topicId: null, label: "the hospital stay" },
    { kind: "non_use", scope: "topic", topicId: null, label: "her sister" },
    { kind: "non_use", scope: "topic", topicId: TOPIC, label: "everything about work" },
    { kind: "non_use_pending", scope: null, topicId: null, label: "something about the dog" },
    { kind: "stop_questions", scope: null, topicId: null, label: null },
  ];
  const withOutstanding = (outstanding: unknown, stops?: Stop[]) => ({ ...evidence(stops), outstanding });
  type Section = { stops: { ref: string; label: string | null }[]; outstanding: Outstanding[] } & Record<string, unknown>;
  const section = (context: Record<string, unknown>) => context.memoryContext as unknown as Section;

  it("the section lists them after the stops, as data without id or reference, and they add no source identity", async () => {
    const { context, serialized, sources } = await built({ memoryEvidence: withOutstanding(EVERY_KIND) });
    expect(Object.keys(section(context))).toEqual(["version", "notes", "stops", "outstanding", "question"]);
    expect(section(context).outstanding).toEqual(EVERY_KIND);
    for (const entry of section(context).outstanding) expect(Object.keys(entry)).toEqual(["kind", "scope", "topicId", "label"]);
    expect(serialized).toContain('"outstanding":[{"kind":"not_now","scope":null,"topicId":null,"label":"the move"},');
    // The same conversation without outstanding requests supplies exactly the same identities.
    const without = await built({ memoryEvidence: withOutstanding([]) });
    expect(section(without.context).outstanding).toEqual([]);
    expect(sources).toEqual(without.sources);
    // The section is always the closed shape: the key is present when there is none.
    expect(without.serialized).toContain('"outstanding":[],"question":');
    expect(parseExplorerMemoryEvidence(withOutstanding(EVERY_KIND))).toEqual(withOutstanding(EVERY_KIND));
  });

  it("evidence without the new field, or with a malformed one, is refused everywhere", async () => {
    const entry = (change: Record<string, unknown>) => [{ kind: "not_now", scope: null, topicId: null, label: "the move", ...change }];
    const without = evidence() as Record<string, unknown>; delete without.outstanding;
    const bad: unknown[] = [
      without, withOutstanding(null), withOutstanding("none"), withOutstanding({ 0: EVERY_KIND[0] }),
      withOutstanding([null]), withOutstanding(["not_now"]),
      // Closed keys: no id, no reference, no candidates, nothing else.
      withOutstanding(entry({ id: uuid(9001) })), withOutstanding(entry({ ref: "s9" })), withOutstanding(entry({ candidates: null })),
      withOutstanding([{ kind: "not_now", scope: null, topicId: null }]), withOutstanding([{ kind: "not_now", label: "the move" }]),
      withOutstanding(entry({ kind: "lifted" })), withOutstanding(entry({ kind: "non_use_unclear" })),
      // A "not now": no scope, and exactly one of a Compass topic and a label.
      withOutstanding(entry({ scope: "topic" })), withOutstanding(entry({ label: null })), withOutstanding(entry({ topicId: TOPIC })),
      withOutstanding(entry({ topicId: "topic" })),
      // A label is a valid label: text, 1 to 80, trimmed, one line.
      withOutstanding(entry({ label: "" })), withOutstanding(entry({ label: " padded" })), withOutstanding(entry({ label: "two\nlines" })),
      withOutstanding(entry({ label: "x".repeat(81) })), withOutstanding(entry({ label: 7 })),
      // A "don't use that": a scope and a label; a Compass topic only with the topic scope.
      withOutstanding([{ kind: "non_use", scope: null, topicId: null, label: "x" }]), withOutstanding([{ kind: "non_use", scope: "material", topicId: TOPIC, label: "x" }]),
      withOutstanding([{ kind: "non_use", scope: "topic", topicId: TOPIC, label: null }]), withOutstanding([{ kind: "non_use", scope: "all", topicId: null, label: "x" }]),
      // An unclear one: a label and nothing else.
      withOutstanding([{ kind: "non_use_pending", scope: "material", topicId: null, label: "x" }]), withOutstanding([{ kind: "non_use_pending", scope: null, topicId: TOPIC, label: "x" }]),
      withOutstanding([{ kind: "non_use_pending", scope: null, topicId: null, label: null }]),
      // "Stop asking": nothing but its kind, and at most one outstanding.
      withOutstanding([{ kind: "stop_questions", scope: null, topicId: null, label: "questions" }]), withOutstanding([{ kind: "stop_questions", scope: "topic", topicId: null, label: null }]),
      withOutstanding([EVERY_KIND[6], EVERY_KIND[6]]),
      // Never more than the ceiling of 166.
      withOutstanding(Array.from({ length: 167 }, (_unused, index) => ({ kind: "not_now", scope: null, topicId: null, label: "topic " + index }))),
    ];
    for (const value of bad) {
      expect(() => parseExplorerMemoryEvidence(value)).toThrow(EXPLORER_MEMORY_EVIDENCE_FAILURE);
      await expect(built({ memoryEvidence: value })).rejects.toThrow(UNAVAILABLE);
    }
    // One "stop asking" recorded and one outstanding are accepted by this check (round 8). Since round 9 the
    // database no longer produces that state (a repeat while the first is outstanding changes nothing); the check
    // was not tightened, because nothing asks for it. 166 entries are accepted too.
    expect(parseExplorerMemoryEvidence(withOutstanding([EVERY_KIND[6]]))!.outstanding).toHaveLength(1);
    expect(parseExplorerMemoryEvidence(withOutstanding(Array.from({ length: 166 }, (_unused, index) =>
      ({ kind: "not_now", scope: null, topicId: null, label: "topic " + index })), []))!.outstanding).toHaveLength(166);
  });

  it("the assembler refuses a section whose outstanding list is not exactly the closed shape", async () => {
    const spy = vi.mocked(assembleExplorerSafeContext);
    spy.mockClear();
    await built({ memoryEvidence: withOutstanding(EVERY_KIND) });
    const handed = structuredClone(spy.mock.calls.at(-1)![0]);
    const envelope = () => structuredClone(handed) as unknown as Record<string, unknown> & { memoryContext: Section };
    expect(assembleExplorerSafeContext(envelope() as never).context.memoryContext).toMatchObject({ outstanding: EVERY_KIND });
    const cases: ((part: Section) => void)[] = [
      part => { delete (part as Record<string, unknown>).outstanding; },
      part => { part.outstanding = "none" as never; },
      part => { (part.outstanding[0] as Record<string, unknown>).ref = "s9"; },
      part => { (part.outstanding[0] as Record<string, unknown>).id = uuid(9001); },
      part => { delete (part.outstanding[0] as Record<string, unknown>).scope; },
      part => { part.outstanding[0].kind = "lifted"; },
      part => { part.outstanding[0].label = null; },
      part => { part.outstanding[0].label = ""; },
      part => { part.outstanding[0].label = "two\nlines"; },
      part => { part.outstanding[0].label = "x".repeat(81); },
      part => { part.outstanding[0].scope = "topic"; },
      part => { part.outstanding[1].label = "a label too"; },
      part => { part.outstanding[1].topicId = "topic"; },
      part => { part.outstanding[2].scope = null; },
      part => { part.outstanding[2].topicId = TOPIC; },
      part => { part.outstanding[5].scope = "material"; },
      part => { part.outstanding[6].label = "questions"; },
      part => { part.outstanding.push({ ...part.outstanding[6] }); },
      part => { part.outstanding = Array.from({ length: 167 }, (_unused, index) => ({ kind: "not_now", scope: null, topicId: null, label: "topic " + index })); },
    ];
    for (const change of cases) {
      const input = envelope();
      change(input.memoryContext);
      expect(() => assembleExplorerSafeContext(input as never)).toThrow();
    }
  });

  it("outstanding labels share the 1,000-token allowance with the stops: each counted as one line with the reference s999", async () => {
    const calls: { ref: string; label: string | null }[][] = [];
    const counting: ExplorerMemoryLabelFitter = list => { calls.push(list.map(item => ({ ...item }))); return fitExplorerMemoryLabels(list); };
    const few = await built({ memoryEvidence: withOutstanding(EVERY_KIND), fit: counting });
    // One call, the stops first and then the outstanding requests, each of those under the stand-in reference s999.
    expect(calls).toHaveLength(1);
    expect(calls[0].map(item => item.ref)).toEqual(["s1", "s2", "s5", "s7", ...EVERY_KIND.map(() => "s999")]);
    expect(calls[0].slice(4).map(item => item.label)).toEqual(EVERY_KIND.map(item => item.label));
    expect(few.serialized).not.toContain("s999");
    // 100 stops and 66 outstanding requests with 80-character labels: 166 open stops, the ceiling. Nothing is dropped,
    // every label is a non-empty beginning of the stored one, and the set is not over the allowance.
    const long = Array.from({ length: 66 }, (_unused, index) => index % 2 === 0
      ? { kind: "not_now", scope: null, topicId: null, label: LABEL_80 } : { kind: "non_use", scope: "topic", topicId: null, label: LABEL_80 });
    const full = await built({ memoryEvidence: withOutstanding(long, manyStops(100).map((stop, index) => ({ ...stop, ref: "s" + (900 + index) }))) });
    const part = section(full.context);
    expect(part.stops).toHaveLength(100);
    expect(part.outstanding).toHaveLength(66);
    expect((full.result as unknown as Record<string, unknown>).memoryLabelsOverAllowance).toBeUndefined();
    const labels = [...part.stops, ...part.outstanding].map(item => item.label!);
    expect(new Set(labels).size).toBe(1);
    expect(labels[0].length).toBeGreaterThan(0);
    expect(labels[0].length).toBeLessThan(80);
    expect(LABEL_80.startsWith(labels[0])).toBe(true);
    expect(countAsBuilt(part)).toBeLessThanOrEqual(1000);
    // The same 66 requests alone are supplied whole.
    const alone = await built({ memoryEvidence: withOutstanding(long.slice(0, 20), []) });
    expect(section(alone.context).outstanding.every(item => item.label === LABEL_80)).toBe(true);
  });
  // The allowance as it is counted: one line for each stop and each outstanding request.
  function countAsBuilt(part: Section): number {
    const lines = [...part.stops.map(stop => ({ ref: stop.ref, label: stop.label })), ...part.outstanding.map(item => ({ ref: "s999", label: item.label }))];
    return fitExplorerMemoryLabels(lines).tokens;
  }

  it("a counter's answer is checked for the outstanding labels too", async () => {
    const memory = withOutstanding([EVERY_KIND[0], EVERY_KIND[1]], []);
    const answers: ((labels: (string | null)[]) => (string | null)[])[] = [
      labels => labels.slice(0, 1), labels => [...labels, null], () => ["the move", "a label"], () => [null, null], () => ["", null],
      () => ["another", null], () => ["the ", null]];
    for (const answer of answers) {
      await expect(built({ memoryEvidence: memory, fit: list => ({ labels: answer(list.map(item => item.label)) }) })).rejects.toThrow(UNAVAILABLE);
    }
    const shortened = await built({ memoryEvidence: memory, fit: () => ({ labels: ["the", null] }) });
    expect(section(shortened.context).outstanding).toEqual([{ ...EVERY_KIND[0], label: "the" }, EVERY_KIND[1]]);
    // Over the allowance: the mark is passed on as for stops.
    const over = await built({ memoryEvidence: memory, fit: () => ({ labels: ["t", null], overAllowance: true }) });
    expect((over.result as unknown as Record<string, unknown>).memoryLabelsOverAllowance).toBe(true);
  });

  it("an outstanding \"stop asking\" counts as a question stop: importance and reading questions are not recorded, a clarification still is", async () => {
    const part = parseExplorerSafetyMemory({ notes: [{ text: "A new note.", whoseWords: "explorer_words", sourceRefs: ["now"], highlight: false }],
      events: [{ kind: "asked", question: "importance", noteId: NOTE }, { kind: "asked", question: "reading", noteId: NOTE },
        { kind: "asked", question: "remember_again", stopRef: "s2" }] });
    const open = evidence().stops.filter(stop => stop.kind !== "stop_questions");
    const stopped = withOutstanding([EVERY_KIND[0], EVERY_KIND[6]], open);
    const withStop = await built({ memoryEvidence: stopped });
    const mapped = mapExplorerMemory({ authorizedContext: withStop.serialized, evidence: stopped, memory: part, floor: true, level: 0 });
    expect(mapped?.notes).toHaveLength(1);
    expect(mapped?.changes).toEqual([{ kind: "asked", question: "remember_again", stopId: stopId(2), stopIndex: null, pointId: null }]);
    // The same conversation with another outstanding request, but no "stop asking": the questions are recorded.
    const free = withOutstanding([EVERY_KIND[0]], open);
    const without = await built({ memoryEvidence: free });
    expect(mapExplorerMemory({ authorizedContext: without.serialized, evidence: free, memory: part, floor: true, level: 0 })?.changes.map(change => change.kind === "asked" ? change.question : "?"))
      .toEqual(["importance", "reading", "remember_again"]);
  });
});
