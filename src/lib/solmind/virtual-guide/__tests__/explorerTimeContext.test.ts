import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  createExplorerConversationContextBuilder, createPrivateExplorerConversationContextBuilder,
  EXPLORER_CONVERSATION_CONTEXT_SELECTION_VERSION, EXPLORER_PRIVATE_CONVERSATION_CONTEXT_SELECTION_VERSION,
  EXPLORER_PRIVATE_MEMORY_CONVERSATION_CONTEXT_SELECTION_VERSION,
  type ExplorerConversationContextConfiguration,
} from "../explorerConversationContext";
import type { ExplorerConversationDependencies, ExplorerConversationRpcRow } from "../explorerConversationComposition";
import { EXPLORER_CONVERSATION_VERSION, type ExplorerConversationState } from "../../explorerConversationContract";
import { assembleExplorerSafeContext } from "../../context/explorerSafeContext";
import { fitExplorerMemoryLabels } from "../explorerMemoryTokenCount";

// The real assembler, wrapped only so a test can take the exact envelope the builder handed to it.
vi.mock("../../context/explorerSafeContext", async importOriginal => {
  const actual = await importOriginal<typeof import("../../context/explorerSafeContext")>();
  return { ...actual, assembleExplorerSafeContext: vi.fn(actual.assembleExplorerSafeContext) };
});

// Message times (item 2, Paul's answers of 2026-12-14 to his test of 2026-12-02): the time section of an ordinary
// reply's context, built by the real builder and assembler with a fixed clock.
const uuid = (number: number) => `00000000-0000-4000-8000-${number.toString(16).padStart(12, "0")}`;
const ids = Object.freeze({ conversationId: uuid(1), messageId: uuid(2), snapshotId: uuid(3), invocationId: uuid(4), replyId: uuid(5), logicalOperationId: uuid(18) });
const actor = Object.freeze({ accountId: uuid(6), applicationSessionId: uuid(7) });
const TOPIC = uuid(701), OTHER_TOPIC = uuid(702);
const stopId = (number: number) => uuid(8000 + number);
const UNAVAILABLE = "explorer_conversation_context_unavailable";
function configuration(): ExplorerConversationContextConfiguration {
  return { methodologyContextPackVersionId: uuid(8), promptVersion: "conversation-prompt-v1",
    instructionVersion: "conversation-instructions-v1", roleVersion: "explorer-role-v1",
    globalPolicy: { version: "global-policy-v1", text: "Synthetic global policy for this pure test." },
    roleBehavior: { version: "virtual-guide-behavior-v1", text: "Support Explorer reflection and choice." },
    crisisBehavior: { version: "crisis-behavior-v1", text: "Use the approved safety boundary." },
    methodologyContext: { version: "methodology-v1", text: "Use the synthetic approved reflection method." } };
}
// One saved message for each time given; Explorer and SolMind Virtual Guide alternate, the Explorer first.
function state(times: readonly string[], lastRole?: "explorer" | "virtualGuide"): ExplorerConversationState {
  return { version: EXPLORER_CONVERSATION_VERSION, conversationId: ids.conversationId,
    waypointCapacity: { activeCount: 0, activeLimit: 20, historyRoom: true, conversationRoom: true },
    waypointProjection: { kind: "current_heads", limit: 20, hasMore: false, totalHeads: 0 },
    revision: 7, providerState: "available", pendingTurn: false, turnedDownLimitReached: false, waypointDraft: null,
    compassMode: "automatic", compassChanges: [],
    messages: times.map((createdAt, index) => ({ id: uuid(100 + index),
      role: index === times.length - 1 && lastRole !== undefined ? lastRole : index % 2 === 0 ? "explorer" as const : "virtualGuide" as const,
      body: `Saved message ${index}`, createdAt })),
    compassItems: [], priorityId: null, attentionId: null, waypoints: [] };
}
type Stop = { ref: string; id: string; kind: string; scope: string | null; topicId: string | null; label: string | null;
  candidates: { id: string; sourceMessageIds: string[] }[] | null; setDownLocalDate: string | null };
const notNow = (number: number, date: string | null, topicId: string | null = TOPIC): Stop =>
  ({ ref: "s" + number, id: stopId(number), kind: "not_now", scope: null, topicId, label: topicId === null ? "the move" : null,
    candidates: null, setDownLocalDate: date });
const evidence = (stops: Stop[]) => ({ notes: [], stops, question: null, outstanding: [] });
function authority(memoryEvidence?: unknown, contract: "AV2" | "AV3" = "AV3") {
  return { accountId: actor.accountId, explorerId: uuid(9), relationshipId: uuid(10), guideId: uuid(11), practiceId: uuid(12),
    organizationId: uuid(13), applicationSessionId: actor.applicationSessionId, applicationSessionExpiresAt: "2100-01-01T00:00:00.000Z",
    relationshipStatus: "active", onboardingStatus: "active", adultAffirmation: true, authorizationVersion: `${contract}:${"B".repeat(64)}`,
    onboarding: { responseId: uuid(14), answers: { supportNow: "I want to make room for a calmer morning.",
      usefulOutcome: "I want to find one useful next step.", supportStyle: "Reflection with a gentle pace.",
      guideContext: "I prefer to start with my own words.", communicationPreference: "Brief and clear.",
      doNotEmphasize: "Please do not focus on productivity." } },
    requiredConsentDocumentIds: [uuid(16), uuid(15)], ...(contract === "AV3" ? { compassEvidence: [] } : {}),
    ...(memoryEvidence === undefined ? {} : { memoryEvidence }) };
}
type BuildInput = Parameters<NonNullable<ExplorerConversationDependencies["buildContext"]>>[0];
type Options = { times?: readonly string[]; lastRole?: "explorer" | "virtualGuide"; now?: string | (() => number); memoryEvidence?: unknown;
  mode?: "classification_and_reply" | "classification_only"; offset?: number; timeZone?: string; history?: ExplorerConversationState };
const DEFAULT_TIMES = ["2026-12-02T21:20:00.000Z", "2026-12-02T21:26:54.000Z"];
const DEFAULT_NOW = "2026-12-02T21:40:00.000Z";
type Time = { version: string; messages: { order: number; sentAt: string }[]; immediate: { sentAt: string };
  backAfterThirtyMinutes: boolean; setDown: { stopRef: string; earlierDay: boolean | null }[] };
async function built(options: Options = {}) {
  const history = options.history ?? state(options.times ?? DEFAULT_TIMES, options.lastRole);
  const row: ExplorerConversationRpcRow = { outcome: "ok", authority_context: authority(options.memoryEvidence), conversation_state: history };
  const now = typeof options.now === "function" ? options.now : () => Date.parse(typeof options.now === "string" ? options.now : DEFAULT_NOW);
  const build = createPrivateExplorerConversationContextBuilder({ repository: { read: vi.fn(async () => structuredClone(row)) },
    configuration: configuration(), fitMemoryLabels: fitExplorerMemoryLabels, now });
  const input: BuildInput & { mode: "classification_and_reply" | "classification_only" } = { actor, row, state: history,
    command: { kind: "send", operationId: uuid(17), expectedRevision: history.revision, body: "Hello",
      ...(options.timeZone === undefined ? {} : { timeZone: options.timeZone }),
      ...(options.offset === undefined ? {} : { utcOffsetMinutes: options.offset }) },
    ids, mode: options.mode ?? "classification_and_reply" };
  const result = await build(input);
  const context = JSON.parse(result.request.authorizedContext) as Record<string, unknown> & { timeContext?: Time };
  return { result, context, serialized: result.request.authorizedContext, time: context.timeContext as Time };
}

describe("message times: the time section built for an ordinary reply", () => {
  it("is present in every ordinary reply's context, after the Compass section, under the revision that ends in +time-v1", async () => {
    const { context, serialized, time } = await built();
    expect(EXPLORER_PRIVATE_CONVERSATION_CONTEXT_SELECTION_VERSION).toBe("wi007-v0.1+onboarding-fields-v2+compass-v9+time-v1");
    expect(context.contractVersion).toBe(EXPLORER_PRIVATE_CONVERSATION_CONTEXT_SELECTION_VERSION);
    expect(Object.keys(context)).toEqual(["contractVersion", "aiRole", "actorRoleContext", "globalPolicy", "roleBehavior", "crisisBehavior",
      "methodologyContext", "sessionContext", "approvedContinuity", "compassContext", "timeContext", "currentSessionMessages",
      "immediateExplorerMessage", "outputRequirements"]);
    expect(JSON.stringify(time)).toBe('{"version":"explorer-time-context.v1","messages":[{"order":0,"sentAt":"2026-12-02T21:20:00Z"},' +
      '{"order":1,"sentAt":"2026-12-02T21:26:54Z"}],"immediate":{"sentAt":"2026-12-02T21:40:00Z"},"backAfterThirtyMinutes":false,"setDown":[]}');
    expect(serialized).toContain('},"timeContext":{"version":"explorer-time-context.v1",');
    expect(serialized).toContain('"setDown":[]},"currentSessionMessages":[');
    // The messages themselves are unchanged: no time on a message.
    expect(Object.keys((context.currentSessionMessages as Record<string, unknown>[])[0])).toEqual(["messageId", "order", "explorerId", "sessionId", "role", "content"]);
    expect(Object.keys(context.immediateExplorerMessage as Record<string, unknown>)).toEqual(["messageId", "explorerId", "sessionId", "role", "content"]);
  });
  it("with memory evidence it follows the memory section, under the memory revision that ends in +time-v1", async () => {
    const { context, serialized } = await built({ memoryEvidence: evidence([]) });
    expect(EXPLORER_PRIVATE_MEMORY_CONVERSATION_CONTEXT_SELECTION_VERSION).toBe("wi007-v0.1+onboarding-fields-v2+compass-v9+memory-v1+time-v1");
    expect(context.contractVersion).toBe(EXPLORER_PRIVATE_MEMORY_CONVERSATION_CONTEXT_SELECTION_VERSION);
    expect(serialized.indexOf('"memoryContext"')).toBeLessThan(serialized.indexOf('"timeContext"'));
    expect(serialized.indexOf('"timeContext"')).toBeLessThan(serialized.indexOf('"currentSessionMessages"'));
  });
  it("cuts every time to the second, never rounds, and reads both saved forms", async () => {
    const { time } = await built({ times: ["2026-12-02T21:20:00.999999Z", "2026-12-02T21:26:54.5+00:00", "2026-12-02T21:26:59+00:00", "2026-12-02T21:27:00Z"],
      now: "2026-12-02T21:40:00.999Z" });
    expect(time.messages).toEqual([{ order: 0, sentAt: "2026-12-02T21:20:00Z" }, { order: 1, sentAt: "2026-12-02T21:26:54Z" },
      { order: 2, sentAt: "2026-12-02T21:26:59Z" }, { order: 3, sentAt: "2026-12-02T21:27:00Z" }]);
    expect(time.immediate).toEqual({ sentAt: "2026-12-02T21:40:00Z" });
    // A saved time written with another offset (a database session that is not in universal time) is the same moment.
    const shifted = await built({ times: ["2026-12-02T15:26:54.999999-06:00", "2026-12-03T06:11:54.2+08:45"], now: "2026-12-02T22:26:54.000Z" });
    expect(shifted.time.messages).toEqual([{ order: 0, sentAt: "2026-12-02T21:26:54Z" }, { order: 1, sentAt: "2026-12-02T21:26:54Z" }]);
    expect(shifted.time.backAfterThirtyMinutes).toBe(true);
    // A saved time that cannot be read builds nothing.
    await expect(built({ times: ["yesterday"] })).rejects.toThrow(UNAVAILABLE);
  });
  it("lists one time for each of the last 24 messages, numbered as the messages are", async () => {
    const times = Array.from({ length: 30 }, (_unused, index) => `2026-12-02T20:${String(index).padStart(2, "0")}:00.000Z`);
    const { context, time } = await built({ times });
    const messages = context.currentSessionMessages as { order: number }[];
    expect(messages).toHaveLength(24);
    expect(time.messages.map(entry => entry.order)).toEqual(messages.map(message => message.order));
    expect(time.messages[0]).toEqual({ order: 0, sentAt: "2026-12-02T20:06:00Z" });
    expect(time.messages[23]).toEqual({ order: 23, sentAt: "2026-12-02T20:29:00Z" });
  });
  it("thirty minutes: 29 minutes 59 seconds is no, 30 minutes is yes, and no earlier message is no", async () => {
    expect((await built({ now: "2026-12-02T21:56:53.000Z" })).time.backAfterThirtyMinutes).toBe(false);
    expect((await built({ now: "2026-12-02T21:56:53.999Z" })).time.backAfterThirtyMinutes).toBe(false);
    expect((await built({ now: "2026-12-02T21:56:54.000Z" })).time.backAfterThirtyMinutes).toBe(true);
    expect((await built({ now: "2026-12-03T09:00:00.000Z" })).time.backAfterThirtyMinutes).toBe(true);
    // The saved time is cut to the second first, so 21:26:54.9 counts as 21:26:54.
    expect((await built({ times: ["2026-12-02T21:26:54.900000Z"], now: "2026-12-02T21:56:54.000Z" })).time.backAfterThirtyMinutes).toBe(true);
    const first = await built({ times: [], now: "2026-12-03T09:00:00.000Z" });
    expect(first.time).toEqual({ version: "explorer-time-context.v1", messages: [], immediate: { sentAt: "2026-12-03T09:00:00Z" },
      backAfterThirtyMinutes: false, setDown: [] });
    // A clock behind the last saved message (two clocks that differ) is simply "no".
    expect((await built({ now: "2026-12-02T21:26:50.000Z" })).time.backAfterThirtyMinutes).toBe(false);
  });
  it("counts from the last saved message even when it is the Explorer's own (a Send whose reply failed)", async () => {
    const failed = await built({ times: ["2026-12-02T21:00:00.000Z", "2026-12-02T21:01:00.000Z", "2026-12-02T21:26:54.000Z"],
      lastRole: "explorer", now: "2026-12-02T21:56:54.000Z" });
    expect((failed.context.currentSessionMessages as { role: string }[])[2].role).toBe("explorer");
    expect(failed.time.backAfterThirtyMinutes).toBe(true);
    const sooner = await built({ times: ["2026-12-02T21:00:00.000Z", "2026-12-02T21:01:00.000Z", "2026-12-02T21:26:54.000Z"],
      lastRole: "explorer", now: "2026-12-02T21:56:53.000Z" });
    expect(sooner.time.backAfterThirtyMinutes).toBe(false);
  });
  it("earlier day: true, false and unknown, from the evidence's date and this Send's offset", async () => {
    // 21:40 universal time on December 2 is 15:40 on December 2 at -360 minutes.
    const stops = [notNow(1, "2026-12-01"), notNow(2, "2026-12-02", OTHER_TOPIC), notNow(4, null, null)];
    const known = await built({ memoryEvidence: evidence(stops), offset: -360, timeZone: "America/Chicago" });
    expect(known.time.setDown).toEqual([{ stopRef: "s1", earlierDay: true }, { stopRef: "s2", earlierDay: false }, { stopRef: "s4", earlierDay: null }]);
    // No offset with this Send: every answer is unknown, whatever the dates are. A time zone name alone is not used.
    const noOffset = await built({ memoryEvidence: evidence(stops), timeZone: "America/Chicago" });
    expect(noOffset.time.setDown).toEqual([{ stopRef: "s1", earlierDay: null }, { stopRef: "s2", earlierDay: null }, { stopRef: "s4", earlierDay: null }]);
    // A set-down dated after today (an Explorer who travelled west) is not an earlier day.
    const later = await built({ memoryEvidence: evidence([notNow(1, "2026-12-03")]), offset: -360 });
    expect(later.time.setDown).toEqual([{ stopRef: "s1", earlierDay: false }]);
    // An offset of zero is an offset.
    const zero = await built({ memoryEvidence: evidence([notNow(1, "2026-12-01"), notNow(2, "2026-12-02", OTHER_TOPIC)]), offset: 0 });
    expect(zero.time.setDown).toEqual([{ stopRef: "s1", earlierDay: true }, { stopRef: "s2", earlierDay: false }]);
  });
  it("earlier day around midnight at the widest offsets, +840 and -840 minutes", async () => {
    const stops = [notNow(1, "2026-12-02"), notNow(2, "2026-12-03", OTHER_TOPIC)];
    // 09:59 universal time on December 2 is 23:59 on December 2 at +840; one minute later it is December 3 there.
    expect((await built({ memoryEvidence: evidence(stops), offset: 840, times: [], now: "2026-12-02T09:59:59.000Z" })).time.setDown)
      .toEqual([{ stopRef: "s1", earlierDay: false }, { stopRef: "s2", earlierDay: false }]);
    expect((await built({ memoryEvidence: evidence(stops), offset: 840, times: [], now: "2026-12-02T10:00:00.000Z" })).time.setDown)
      .toEqual([{ stopRef: "s1", earlierDay: true }, { stopRef: "s2", earlierDay: false }]);
    // 13:59 universal time on December 3 is 23:59 on December 2 at -840; one minute later it is December 3 there.
    expect((await built({ memoryEvidence: evidence(stops), offset: -840, times: [], now: "2026-12-03T13:59:59.000Z" })).time.setDown)
      .toEqual([{ stopRef: "s1", earlierDay: false }, { stopRef: "s2", earlierDay: false }]);
    expect((await built({ memoryEvidence: evidence(stops), offset: -840, times: [], now: "2026-12-03T14:00:00.000Z" })).time.setDown)
      .toEqual([{ stopRef: "s1", earlierDay: true }, { stopRef: "s2", earlierDay: false }]);
    // Across a year end.
    expect((await built({ memoryEvidence: evidence([notNow(1, "2026-12-31")]), offset: 60, times: [], now: "2026-12-31T23:00:00.000Z" })).time.setDown)
      .toEqual([{ stopRef: "s1", earlierDay: true }]);
  });
  it("lists exactly the open not-now stops, in order; other kinds of stop get no entry", async () => {
    const stops: Stop[] = [notNow(1, "2026-12-01"),
      { ref: "s2", id: stopId(2), kind: "non_use", scope: "material", topicId: null, label: "the hospital stay", candidates: null, setDownLocalDate: null },
      // Two open marks on one topic: the database gives both the date of the newest one, so both get one answer.
      notNow(3, "2026-12-01"),
      { ref: "s5", id: stopId(5), kind: "stop_questions", scope: null, topicId: null, label: null, candidates: null, setDownLocalDate: null },
      // A mark that has only a label stands alone.
      notNow(6, "2026-12-02", null)];
    const { context, time } = await built({ memoryEvidence: evidence(stops), offset: -360 });
    expect(time.setDown).toEqual([{ stopRef: "s1", earlierDay: true }, { stopRef: "s3", earlierDay: true }, { stopRef: "s6", earlierDay: false }]);
    // The memory section is exactly version 1: the date is not in it.
    const memory = context.memoryContext as { version: string; stops: Record<string, unknown>[]; outstanding: unknown[] };
    expect(memory.version).toBe("explorer-memory-context.v1");
    expect(memory.stops.map(stop => Object.keys(stop))).toEqual(stops.map(() => ["ref", "kind", "scope", "topicId", "label", "candidates"]));
  });
  it("an outstanding set-down request (kept, not recorded yet) gets no entry", async () => {
    const memory = { notes: [], stops: [notNow(1, "2026-12-01")], question: null,
      outstanding: [{ kind: "not_now", scope: null, topicId: OTHER_TOPIC, label: null }] };
    const { time } = await built({ memoryEvidence: memory, offset: -360 });
    expect(time.setDown).toEqual([{ stopRef: "s1", earlierDay: true }]);
  });
  it("sends no time zone name, no offset and no local date or time", async () => {
    const { serialized, result } = await built({ memoryEvidence: evidence([notNow(1, "2026-11-30"), notNow(2, "2026-12-01", OTHER_TOPIC)]),
      offset: -345, timeZone: "America/Chicago", times: ["2026-12-02T21:20:00.000Z"], now: "2026-12-02T21:40:00.000Z" });
    for (const absent of ["America", "Chicago", "-345", "345", "2026-11-30", "2026-12-01", "setDownLocalDate", "utcOffset", "timeZone", "localDate",
      // 15:55 is the local time of 21:40 universal time at -345 minutes.
      "15:55", "T15:", "+00:00", ".000Z"]) {
      expect(serialized).not.toContain(absent);
    }
    // Every time in the context is in the one universal form.
    const instants = serialized.match(/\d{4}-\d{2}-\d{2}T[^"]*/g) ?? [];
    expect(instants).toEqual(["2026-12-02T21:20:00Z", "2026-12-02T21:40:00Z"]);
    // Nothing about time joins the listed sources.
    expect(result.evidence.p_context_source_ids).toEqual([...(result.evidence.p_context_source_ids as string[])].sort());
    expect(result.evidence.p_context_source_ids).toHaveLength(2 + 1 + 1 + 2);
  });
  it("the assembler accepts what the builder hands it and refuses a set-down list that does not match the memory section", async () => {
    const spy = vi.mocked(assembleExplorerSafeContext);
    spy.mockClear();
    await built({ memoryEvidence: evidence([notNow(1, "2026-12-01"),
      { ref: "s2", id: stopId(2), kind: "non_use", scope: "material", topicId: null, label: "the hospital stay", candidates: null, setDownLocalDate: null },
      notNow(3, "2026-12-02", OTHER_TOPIC)]), offset: -360 });
    type Envelope = Record<string, unknown> & { timeContext: Time };
    // Taken once: the calls below go through the same wrapped assembler.
    const handed = structuredClone(spy.mock.calls.at(-1)![0]);
    const envelope = () => structuredClone(handed) as unknown as Envelope;
    expect(assembleExplorerSafeContext(envelope()).context.timeContext?.setDown).toEqual([{ stopRef: "s1", earlierDay: true }, { stopRef: "s3", earlierDay: false }]);
    const refused: ((time: Time) => void)[] = [
      time => { time.setDown = []; },
      time => { time.setDown.pop(); },
      time => { time.setDown.reverse(); },
      time => { time.setDown.push({ stopRef: "s2", earlierDay: null }); },
      time => { time.setDown[1].stopRef = "s2"; },
      time => { time.setDown[0].stopRef = "s01"; },
      time => { (time.setDown[0] as Record<string, unknown>).earlierDay = "true"; },
      time => { (time.setDown[0] as Record<string, unknown>).earlierDay = 1; },
      time => { delete (time.setDown[0] as Record<string, unknown>).earlierDay; },
      time => { (time.setDown[0] as Record<string, unknown>).setDownLocalDate = "2026-12-01"; },
      time => { (time.setDown[0] as Record<string, unknown>).topicId = TOPIC; },
      time => { (time.setDown as unknown[])[0] = "s1"; },
    ];
    for (const change of refused) {
      const input = envelope(); change(input.timeContext);
      expect(() => assembleExplorerSafeContext(input)).toThrow();
    }
    // The answers themselves are the server's: true, false and null are each accepted in the shape check.
    for (const value of [true, false, null]) {
      const input = envelope(); input.timeContext.setDown[0].earlierDay = value;
      expect(assembleExplorerSafeContext(input).context.timeContext?.setDown[0].earlierDay).toBe(value);
    }
  });
  it("a classification-only turn carries no times and does not depend on the clock, the offset or the evidence", async () => {
    const options = { mode: "classification_only" as const };
    const one = await built({ ...options, now: "2026-12-02T21:40:00.000Z" });
    const two = await built({ ...options, now: "2027-03-05T04:00:00.000Z", offset: 840, timeZone: "Pacific/Kiritimati",
      memoryEvidence: evidence([notNow(1, "2026-12-01")]) });
    expect(one.context.contractVersion).toBe(EXPLORER_CONVERSATION_CONTEXT_SELECTION_VERSION);
    for (const absent of ["timeContext", "compassContext", "memoryContext", "sentAt", "backAfterThirtyMinutes", "setDown", "2026-12-02T", "Kiritimati"]) {
      expect(one.serialized).not.toContain(absent); expect(two.serialized).not.toContain(absent);
    }
    expect(two.serialized).toBe(one.serialized);
    expect(two.result.request.contextFingerprint).toBe(one.result.request.contextFingerprint);
    // The clock is not even read for it.
    const now = vi.fn(() => Date.parse(DEFAULT_NOW));
    await built({ ...options, now });
    expect(now).not.toHaveBeenCalled();
    await built({ now });
    expect(now).toHaveBeenCalledOnce();
  });
  it("the older AV2 builder carries no times and does not depend on the clock or the offset", async () => {
    const history = state(DEFAULT_TIMES);
    const row: ExplorerConversationRpcRow = { outcome: "ok", authority_context: authority(undefined, "AV2"), conversation_state: history };
    const build = (now: () => number, offset?: number) => createExplorerConversationContextBuilder({
      repository: { read: vi.fn(async () => structuredClone(row)) }, configuration: configuration(), now })({ actor, row, state: history,
      command: { kind: "send", operationId: uuid(17), expectedRevision: history.revision, body: "Hello",
        ...(offset === undefined ? {} : { utcOffsetMinutes: offset }) }, ids });
    const clock = vi.fn(() => Date.parse(DEFAULT_NOW));
    const one = await build(clock);
    const two = await build(() => Date.parse("2027-03-05T04:00:00.000Z"), 840);
    expect(clock).not.toHaveBeenCalled();
    expect(two.request.authorizedContext).toBe(one.request.authorizedContext);
    expect(JSON.parse(one.request.authorizedContext).contractVersion).toBe(EXPLORER_CONVERSATION_CONTEXT_SELECTION_VERSION);
    for (const absent of ["timeContext", "sentAt", "backAfterThirtyMinutes", "setDown"]) expect(one.request.authorizedContext).not.toContain(absent);
  });
  it("builds nothing when the clock cannot be read as a time", async () => {
    for (const now of [() => Number.NaN, () => Number.POSITIVE_INFINITY, () => "2026-12-02T21:40:00Z" as unknown as number,
      () => 8_640_000_000_000_001, () => { throw new Error("synthetic_clock_failure"); }]) {
      await expect(built({ now })).rejects.toThrow();
    }
    await expect(built({ now: () => Number.NaN })).rejects.toThrow(UNAVAILABLE);
    // A year past 9999 has no YYYY-MM-DDTHH:MM:SSZ form: refused, never sent in another form.
    await expect(built({ now: () => Date.UTC(10000, 0, 1) })).rejects.toThrow();
  });
  it("uses the server's clock when no clock is supplied", async () => {
    const history = state(DEFAULT_TIMES);
    const row: ExplorerConversationRpcRow = { outcome: "ok", authority_context: authority(), conversation_state: history };
    const before = Math.floor(Date.now() / 1000) * 1000;
    const result = await createPrivateExplorerConversationContextBuilder({ repository: { read: vi.fn(async () => structuredClone(row)) },
      configuration: configuration() })({ actor, row, state: history,
      command: { kind: "send", operationId: uuid(17), expectedRevision: history.revision, body: "Hello" }, ids, mode: "classification_and_reply" });
    const sentAt = Date.parse((JSON.parse(result.request.authorizedContext) as { timeContext: Time }).timeContext.immediate.sentAt);
    expect(sentAt).toBeGreaterThanOrEqual(before);
    expect(sentAt).toBeLessThanOrEqual(Date.now());
  });
});

// The joint fixture (review of 2026-12-14, finding 3): one set of fixed inputs, read here and by the database test
// supabase/tests/explorer_message_times_test.sql. timeJoint.input.json holds the saved times of four messages as the
// database writes them, the server clock, the offset of the Send and the memory evidence's stops. The REAL builder
// makes the time section from them; it is kept as timeJoint.golden.json (written when this file runs with
// SOLMIND_TIME_JOINT_WRITE=1). The database test gives the same inputs to ai.solmind_time_context_v1 and requires
// its answer to equal the golden section, compared as the inspector compares (as JSON values: the database's own
// text form of JSON orders keys and spaces differently, so the texts cannot be compared).
describe("message times: the joint golden fixture, the real builder on the inputs the database test uses", () => {
  const FIXTURES = resolve(process.cwd(), "src/lib/solmind/virtual-guide/__tests__/fixtures");
  // A checkout may give these files CRLF line endings (the repository converts text files); they are compared as LF.
  const read = (name: string) => readFileSync(join(FIXTURES, "timeJoint." + name + ".json"), "utf8").replace(/\r\n/g, "\n");
  type Input = { messageTimes: string[]; clock: string; utcOffsetMinutes: number; stops: Stop[] };
  it("the real builder still produces the golden time section", async () => {
    const input = JSON.parse(read("input")) as Input;
    const { time, serialized } = await built({ times: input.messageTimes, now: input.clock, offset: input.utcOffsetMinutes,
      memoryEvidence: evidence(input.stops) });
    const text = JSON.stringify(time) + "\n";
    if (process.env.SOLMIND_TIME_JOINT_WRITE === "1") writeFileSync(join(FIXTURES, "timeJoint.golden.json"), text, "utf8");
    expect(read("golden")).toBe(text);
    // The section goes into the context in exactly these bytes.
    expect(serialized).toContain('"timeContext":' + text.trimEnd() + ',"currentSessionMessages":');
    // What the fixture is meant to exercise: the thirty-minute edge after cutting, and each earlier-day answer.
    // The offset is +360 minutes, so the Explorer's local date (2026-12-03) is not the universal date (2026-12-02):
    // a side that ignored the offset, reversed its sign or read it in seconds would give s3 false.
    expect(input.utcOffsetMinutes).toBe(360);
    expect(time.backAfterThirtyMinutes).toBe(true);
    expect(time.messages.map(entry => entry.sentAt)).toEqual(["2026-12-02T21:20:00Z", "2026-12-02T21:20:07Z", "2026-12-02T21:26:50Z", "2026-12-02T21:26:54Z"]);
    expect(time.immediate.sentAt).toBe("2026-12-02T21:56:54Z");
    expect(time.setDown).toEqual([{ stopRef: "s1", earlierDay: true }, { stopRef: "s3", earlierDay: true },
      { stopRef: "s4", earlierDay: null }, { stopRef: "s5", earlierDay: false }]);
  });
  it("the database test carries the inputs and the golden section byte for byte", () => {
    const sql = readFileSync(resolve(process.cwd(), "supabase/tests/explorer_message_times_test.sql"), "utf8").replace(/\r\n/g, "\n");
    const between = (name: string): string | null => {
      const begin = sql.indexOf("-- TIME_JOINT_" + name + "_BEGIN"), end = sql.indexOf("-- TIME_JOINT_" + name + "_END");
      return begin < 0 || end < begin ? null : sql.slice(sql.indexOf("\n", begin) + 1, end);
    };
    expect(between("INPUT")).not.toBeNull();
    expect(between("INPUT")).toContain(read("input").trimEnd());
    expect(between("GOLDEN")).not.toBeNull();
    expect(between("GOLDEN")).toContain(read("golden").trimEnd());
  });
});
