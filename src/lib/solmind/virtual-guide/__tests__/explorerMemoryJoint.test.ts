import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import { createPrivateExplorerConversationContextBuilder, type ExplorerConversationContextConfiguration } from "../explorerConversationContext";
import type { ExplorerConversationDependencies, ExplorerConversationRpcRow } from "../explorerConversationComposition";
import { EXPLORER_CONVERSATION_VERSION, type ExplorerConversationState } from "../../explorerConversationContract";
import { parseExplorerMemoryEvidence, type ExplorerMemoryEvidence } from "../../context/explorerSafeContext";
import { fitExplorerMemoryLabels, safeExplorerMemoryLabel } from "../explorerMemoryTokenCount";
import { mapExplorerMemory } from "../explorerPrivateConversationComposition";
import { parseExplorerSafetyReplyBody } from "../explorerSafetyReplyContract";

// Memory step 2, fix round (item C12): the two sides together, as a lasting test.
//
// The database side's joint test (supabase/tests/explorer_memory_joint_test.sql) builds one conversation with fixed
// ids and hands over three plain JSON files: the read's memoryEvidence, the last 24 messages with the next Send's
// message id, and the supplied Compass topic ids. They are kept here as memoryJoint.evidence.json,
// memoryJoint.window.json and memoryJoint.compassTopics.json. From them this file builds, with the REAL context
// builder and the REAL counter, the memory section (memoryJoint.section.json), and, with the REAL reply parser and
// the REAL mapper, the settlement argument (memoryJoint.pmemory.json, and memoryJoint.pmemory2.json for the kinds the
// caps keep out of the first) from two stand-in model answers (memoryJoint.answer.json, memoryJoint.answer2.json).
// The database test sends the golden section through the real inspector and the golden p_memory through the real
// settlement. This test fails as soon as the builder or the mapper would produce anything else, or as soon as the
// database test no longer carries these exact golden texts.
//
// The golden files are written by build_ts/make_joint_fixtures.py (it runs this file once with
// SOLMIND_MEMORY_JOINT_WRITE=1). The second answer is an alternative answer to the SAME Send, not a later Send.
const FIXTURES = resolve(process.cwd(), "src/lib/solmind/virtual-guide/__tests__/fixtures");
const fixture = (name: string) => join(FIXTURES, "memoryJoint." + name + ".json");
const SQL_TEST = resolve(process.cwd(), "supabase/tests/explorer_memory_joint_test.sql");
// Round 3 (item 7): contextIds is the fourth input, the fixture conversation's own intake response set id,
// methodology pack version id and Compass evidence, so that the builder's list of sources is that conversation's.
const INPUTS_PRESENT = ["evidence", "window", "compassTopics", "contextIds"].every(name => existsSync(fixture(name)));
const WRITE = process.env.SOLMIND_MEMORY_JOINT_WRITE === "1";
const readJson = (name: string): unknown => JSON.parse(readFileSync(fixture(name), "utf8"));
// One line of compact JSON and a line break: the same text the database test carries between its markers.
const golden = (value: unknown) => JSON.stringify(value);
function check(name: string, text: string): void {
  if (WRITE) writeFileSync(fixture(name), text + "\n", "utf8");
  // A checkout may give the fixture files CRLF line endings (the repository converts text files); compare as LF.
  expect(readFileSync(fixture(name), "utf8").replace(/\r\n/g, "\n")).toBe(text + "\n");
}

const uuid = (number: number) => `0a000000-0000-4000-8000-${number.toString(16).padStart(12, "0")}`;
const actor = Object.freeze({ accountId: uuid(6), applicationSessionId: uuid(7) });
type WindowMessage = { id: string; role: string; body?: string };
// nextMessageBody: the text of the next Send (the message the stand-in answers reply to), when handed over.
type WindowFile = { messages: WindowMessage[]; nextMessageId: string; nextMessageBody: string };
function readWindow(): WindowFile {
  const raw = readJson("window") as Record<string, unknown> | unknown[];
  const record = Array.isArray(raw) ? {} : raw;
  const messages = (Array.isArray(raw) ? raw : record.messages ?? record.window) as WindowMessage[];
  const next = record.nextMessageId ?? record.nextSendMessageId ?? record.next_message_id ?? record.next;
  if (!Array.isArray(messages) || typeof next !== "string") throw new Error("memoryJoint.window.json needs { messages: [{id, role}], nextMessageId }");
  const body = record.nextMessageBody;
  return { messages, nextMessageId: next, nextMessageBody: typeof body === "string" && body.length > 0 ? body : "The joint test's next message." };
}
function readTopics(): string[] {
  const raw = readJson("compassTopics") as Record<string, unknown> | unknown[];
  const list = (Array.isArray(raw) ? raw : raw.topicIds ?? raw.topics ?? raw.compassTopicIds) as unknown[];
  return list.map(entry => typeof entry === "string" ? entry : (entry as { id: string }).id);
}
type CompassEvidence = { id: string; label: string; pointId: string | null; supportingMessageIds: string[] }[];
type ContextIds = { intakeResponseSetId: string; methodologyContextPackVersionId: string; compassEvidence: CompassEvidence };
function readContextIds(): ContextIds {
  const raw = readJson("contextIds") as ContextIds;
  if (typeof raw.intakeResponseSetId !== "string" || typeof raw.methodologyContextPackVersionId !== "string" ||
      !Array.isArray(raw.compassEvidence)) throw new Error("memoryJoint.contextIds.json needs intakeResponseSetId, methodologyContextPackVersionId and compassEvidence");
  return raw;
}
function configuration(packVersionId: string): ExplorerConversationContextConfiguration {
  return { methodologyContextPackVersionId: packVersionId, promptVersion: "joint-prompt-v1", instructionVersion: "joint-instructions-v1",
    roleVersion: "joint-role-v1", globalPolicy: { version: "joint-policy-v1", text: "Synthetic global policy for the joint test." },
    roleBehavior: { version: "joint-behavior-v1", text: "Synthetic role text for the joint test." },
    crisisBehavior: { version: "joint-crisis-v1", text: "Synthetic crisis text for the joint test." },
    methodologyContext: { version: "joint-methodology-v1", text: "Synthetic methodology for the joint test." } };
}
// The real builder on the handed-over conversation. Messages that the evidence names as sources and that are older
// than the window are added before it, as the conversation's earlier Explorer messages.
async function build(evidence: ExplorerMemoryEvidence, window: WindowFile, topics: readonly string[]) {
  const contextIds = readContextIds();
  // The handed-over Compass evidence is the read's own; it must name exactly the supplied Compass topics.
  expect(contextIds.compassEvidence.map(topic => topic.id)).toEqual([...topics]);
  const inWindow = new Set(window.messages.map(message => message.id));
  const cited = [...evidence.notes, ...evidence.stops.flatMap(stop => stop.candidates ?? []),
    ...contextIds.compassEvidence.map(topic => ({ sourceMessageIds: topic.supportingMessageIds }))].flatMap(item => item.sourceMessageIds);
  const older = [...new Set(cited)].filter(id => !inWindow.has(id)).sort();
  const messages: ExplorerConversationState["messages"] = [
    ...older.map((id, index) => ({ id, role: "explorer" as const, body: `Earlier message ${index}`, createdAt: "2026-11-18T05:00:00.000Z" })),
    ...window.messages.map((message, index) => ({ id: message.id,
      role: message.role === "explorer" ? "explorer" as const : "virtualGuide" as const,
      body: typeof message.body === "string" && message.body.length > 0 ? message.body : `Saved message ${index}`,
      createdAt: "2026-11-18T06:00:00.000Z" })),
  ];
  const state: ExplorerConversationState = { version: EXPLORER_CONVERSATION_VERSION, conversationId: uuid(1),
    waypointCapacity: { activeCount: 0, activeLimit: 20, historyRoom: true, conversationRoom: true },
    waypointProjection: { kind: "current_heads", limit: 20, hasMore: false, totalHeads: 0 },
    revision: 7, providerState: "available", pendingTurn: false, turnedDownLimitReached: false, waypointDraft: null,
    compassMode: "automatic", compassChanges: [], messages, compassItems: [], priorityId: null, attentionId: null, waypoints: [] };
  const authority = { accountId: actor.accountId, explorerId: uuid(9), relationshipId: uuid(10), guideId: uuid(11), practiceId: uuid(12),
    organizationId: uuid(13), applicationSessionId: actor.applicationSessionId, applicationSessionExpiresAt: "2100-01-01T00:00:00.000Z",
    relationshipStatus: "active", onboardingStatus: "active", adultAffirmation: true, authorizationVersion: `AV3:${"B".repeat(64)}`,
    onboarding: { responseId: contextIds.intakeResponseSetId, answers: { supportNow: "Joint test answer one.", usefulOutcome: "Joint test answer two.",
      supportStyle: "Joint test answer three.", guideContext: "Joint test answer four.", communicationPreference: "Joint test answer five.",
      doNotEmphasize: "Joint test answer six." } },
    requiredConsentDocumentIds: [uuid(16), uuid(15)],
    compassEvidence: contextIds.compassEvidence,
    memoryEvidence: evidence };
  const row: ExplorerConversationRpcRow = { outcome: "ok", authority_context: authority, conversation_state: state };
  const builder = createPrivateExplorerConversationContextBuilder({ repository: { read: vi.fn(async () => structuredClone(row)) },
    configuration: configuration(contextIds.methodologyContextPackVersionId), fitMemoryLabels: fitExplorerMemoryLabels });
  const input: Parameters<NonNullable<ExplorerConversationDependencies["buildContext"]>>[0] & { mode: "classification_and_reply" } = {
    actor, row, state, command: { kind: "send", operationId: uuid(17), expectedRevision: state.revision, body: window.nextMessageBody },
    ids: { conversationId: uuid(1), messageId: window.nextMessageId, snapshotId: uuid(3), invocationId: uuid(4), replyId: uuid(5), logicalOperationId: uuid(18) },
    mode: "classification_and_reply" };
  const result = await builder(input);
  const context = JSON.parse(result.request.authorizedContext) as {
    memoryContext: { stops: { ref: string; kind: string; label: string | null; candidates: { id: string }[] | null }[] };
    compassContext: { topics: { id: string }[]; messageRefs: { history: { ref: string; order: number }[] } };
    currentSessionMessages: { order: number; content: string }[] };
  return { result, context, serialized: result.request.authorizedContext,
    sourceIds: result.evidence.p_context_source_ids as readonly string[] };
}
// Two stand-in model answers that together use every kind of memory item once, inside the caps of three stops and
// three other changes. The first begins with a question about a stop that comes AFTER it in the list.
function answers(evidence: ExplorerMemoryEvidence, context: Awaited<ReturnType<typeof build>>["context"]) {
  const current = evidence.notes.filter(note => note.state === "current");
  const pick = (index: number) => current.length === 0 ? undefined : current[index % current.length];
  const topic = context.compassContext.topics[0]?.id;
  const lastRef = context.compassContext.messageRefs.history.at(-1);
  const quoted = lastRef === undefined ? undefined : context.currentSessionMessages.find(message => message.order === lastRef.order)?.content;
  const pending = evidence.stops.find(stop => stop.kind === "non_use_pending" && stop.candidates !== null && stop.candidates.length > 0);
  const question = evidence.question;
  const confirms = question !== null && question.kind === "clarify_non_use" && pending !== undefined && question.stopRef === pending.ref;
  const first = {
    notes: [{ text: "Joint test: a new note with a pinned quote.", whoseWords: "explorer_words", sourceRefs: lastRef === undefined ? ["now"] : [lastRef.ref],
      ...(quoted === undefined ? {} : { quotes: [quoted] }), highlight: true, ...(topic === undefined ? {} : { topicId: topic }) }],
    events: [
      { kind: "asked", question: "clarify_non_use", stopIndex: 0 },
      { kind: "non_use_unclear", label: "Joint test: something unclear", sourceRef: "now" },
      ...(confirms ? [{ kind: "answer", questionId: question.id, value: "confirm", scope: "material",
        noteIds: [pending.candidates![0].id], label: "Joint test: only the first", sourceRef: "now" }] : []),
      { kind: "non_use", scope: "material", ...(pick(1) === undefined || current.length < 2 ? {} : { noteId: pick(1)!.id }),
        label: "Joint test: that material", sourceRef: "now" },
      topic === undefined ? { kind: "not_now", label: "Joint test: not now", sourceRef: "now" } : { kind: "not_now", topicId: topic, sourceRef: "now" },
      ...(pick(0) === undefined ? [] : [{ kind: "correct", noteId: pick(0)!.id, version: pick(0)!.version, text: "Joint test: the corrected note.",
        whoseWords: pick(0)!.whoseWords, sourceRefs: ["now"], highlight: false }]),
    ],
  };
  const second = {
    events: [
      { kind: "stop_questions", sourceRef: "now" },
      ...(pick(2) === undefined ? [] : [{ kind: "retire", noteId: pick(2)!.id, sourceRef: "now" }]),
      ...(pick(3) === undefined ? [] : [{ kind: "dated_note", noteId: pick(3)!.id, text: "Joint test: a dated update.", sourceRef: "now" }]),
      ...(pick(4) === undefined ? [] : [{ kind: "not_important", noteId: pick(4)!.id, sourceRef: "now" }]),
    ],
  };
  return { first, second };
}
function mapped(memory: unknown, serialized: string, evidence: ExplorerMemoryEvidence) {
  const reply = parseExplorerSafetyReplyBody(JSON.stringify({ protocol: "explorer-safety-reply.v2",
    classification: { level: 0, minorIndicated: false }, candidateReply: { content: "A stand-in ordinary reply." }, memory }),
    "classification_and_reply");
  return mapExplorerMemory({ authorizedContext: serialized, evidence, memory: reply.memory, floor: true, level: 0,
    safeLabel: safeExplorerMemoryLabel });
}

describe.skipIf(!INPUTS_PRESENT)("memory step 2: the joint golden fixtures (the real builder and the real mapper)", () => {
  it("the handed-over evidence is valid and holds what the joint test needs", () => {
    const evidence = parseExplorerMemoryEvidence(readJson("evidence"))!;
    const kinds = new Set(evidence.stops.map(stop => stop.kind));
    for (const kind of ["not_now", "non_use", "non_use_pending", "stop_questions"]) expect(kinds.has(kind as never)).toBe(true);
    expect(evidence.stops.length).toBeGreaterThanOrEqual(62);
    expect(evidence.stops.some(stop => stop.kind === "non_use_pending" && (stop.candidates?.length ?? 0) >= 2)).toBe(true);
    expect(evidence.question?.kind).toBe("clarify_non_use");
    expect(readWindow().messages.length).toBeLessThanOrEqual(24);
  });

  it("the real builder still produces the golden memory section, with shortened labels and every stop", async () => {
    const evidence = parseExplorerMemoryEvidence(readJson("evidence"))!;
    const { result, context } = await build(evidence, readWindow(), readTopics());
    // Labels had to be shortened, the set still fits, and no stop is missing.
    expect(Object.hasOwn(result, "memoryLabelsOverAllowance")).toBe(false);
    expect(context.memoryContext.stops.map(stop => stop.ref)).toEqual(evidence.stops.map(stop => stop.ref));
    expect(context.memoryContext.stops.some((stop, index) => stop.label !== null && stop.label !== evidence.stops[index].label)).toBe(true);
    context.memoryContext.stops.forEach((stop, index) => {
      const stored = evidence.stops[index].label;
      if (stored === null) expect(stop.label).toBeNull();
      else expect(stop.label !== null && stop.label.length > 0 && stored.startsWith(stop.label)).toBe(true);
    });
    check("section", golden(context.memoryContext));
  });

  // Round 3 (item 7): the database test passes this exact list to prepare instead of rebuilding it.
  it("the real builder still produces the golden list of source identities for the joint Send", async () => {
    const evidence = parseExplorerMemoryEvidence(readJson("evidence"))!;
    const window = readWindow(), contextIds = readContextIds();
    const { sourceIds } = await build(evidence, window, readTopics());
    expect([...sourceIds]).toEqual([...new Set(sourceIds)].sort());
    // Everything the Send's context rests on is listed: the new message, the window, the intake answers, the
    // methodology pack version, every note, stop, candidate and the question, every message a note or a candidate
    // rests on, every Compass topic and its supporting messages.
    for (const id of [window.nextMessageId, ...window.messages.map(message => message.id), contextIds.intakeResponseSetId,
      contextIds.methodologyContextPackVersionId, ...evidence.notes.flatMap(note => [note.id, ...note.sourceMessageIds]),
      ...evidence.stops.flatMap(stop => [stop.id, ...(stop.candidates ?? []).flatMap(candidate => [candidate.id, ...candidate.sourceMessageIds])]),
      ...(evidence.question === null ? [] : [evidence.question.id]),
      ...contextIds.compassEvidence.flatMap(topic => [topic.id, ...topic.supportingMessageIds])]) expect(sourceIds).toContain(id);
    check("sourceIds", golden(sourceIds));
  });

  it("the real parser and mapper still produce the golden settlement arguments from the stand-in answers", async () => {
    const evidence = parseExplorerMemoryEvidence(readJson("evidence"))!;
    const { context, serialized } = await build(evidence, readWindow(), readTopics());
    const { first, second } = answers(evidence, context);
    check("answer", golden(first));
    check("answer2", golden(second));
    const one = mapped(readJson("answer"), serialized, evidence);
    const two = mapped(readJson("answer2"), serialized, evidence);
    expect(one).not.toBeNull();
    expect(two).not.toBeNull();
    // The order the model gave is kept: the question stands before the stop it is about.
    expect(one!.changes.slice(0, 2).map(change => change.kind)).toEqual(["asked", "non_use_unclear"]);
    expect(one!.changes[0]).toMatchObject({ kind: "asked", question: "clarify_non_use", stopIndex: 0 });
    // Nothing the stand-in answers asked for was dropped by the mapper.
    expect(one!.notes).toHaveLength(first.notes.length);
    expect(one!.changes.map(change => change.kind)).toEqual(first.events.map(event => event.kind));
    expect(two!.changes.map(change => change.kind)).toEqual(second.events.map(event => event.kind));
    const kinds = new Set([...one!.changes, ...two!.changes].map(change => change.kind));
    for (const kind of ["asked", "non_use_unclear", "answer", "non_use", "not_now", "correct", "stop_questions", "retire", "dated_note", "not_important"]) {
      expect(kinds.has(kind as never)).toBe(true);
    }
    expect(one!.changes.find(change => change.kind === "answer")).toMatchObject({ value: "confirm", scope: "material" });
    expect((one!.changes.find(change => change.kind === "answer") as { pointIds: string[] | null }).pointIds).toHaveLength(1);
    check("pmemory", golden(one));
    check("pmemory2", golden(two));
  });

  // The database test carries the golden section and settlement argument between marker comments. These two checks
  // are not skipped: until the database side has embedded the golden texts (step 3 of the hand-over) they FAIL, on
  // purpose. Only the second settlement argument is optional (the database side may leave it out).
  const sql = existsSync(SQL_TEST) ? readFileSync(SQL_TEST, "utf8").replace(/\r\n/g, "\n") : "";
  const between = (name: string): string | null => {
    const begin = sql.indexOf("-- JOINT_" + name + "_BEGIN"), end = sql.indexOf("-- JOINT_" + name + "_END");
    return begin < 0 || end < begin ? null : sql.slice(sql.indexOf("\n", begin) + 1, end);
  };
  it("the database joint test carries the golden section byte for byte", () => {
    expect(between("SECTION")).not.toBeNull();
    expect(between("SECTION")).toContain(readFileSync(fixture("section"), "utf8").trimEnd());
  });
  it("the database joint test carries the golden list of source identities byte for byte", () => {
    expect(between("SOURCE_IDS")).not.toBeNull();
    expect(between("SOURCE_IDS")).toContain(readFileSync(fixture("sourceIds"), "utf8").trimEnd());
  });
  it("the database joint test carries the golden settlement argument byte for byte", () => {
    expect(between("PMEMORY")).not.toBeNull();
    expect(between("PMEMORY")).toContain(readFileSync(fixture("pmemory"), "utf8").trimEnd());
  });
  it.skipIf(between("PMEMORY2") === null || between("PMEMORY2")!.trim().length === 0)(
    "the database joint test carries the second golden settlement argument byte for byte", () => {
      expect(between("PMEMORY2")).toContain(readFileSync(fixture("pmemory2"), "utf8").trimEnd());
    });
});

describe.skipIf(INPUTS_PRESENT)("memory step 2: the joint golden fixtures are not handed over yet", () => {
  it("waits for memoryJoint.evidence.json, memoryJoint.window.json, memoryJoint.compassTopics.json and memoryJoint.contextIds.json", () => {
    expect(INPUTS_PRESENT).toBe(false);
  });
});
