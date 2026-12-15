import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";
import { createExplorerPrivateConversationRepository } from "../explorerPrivateConversationRepository";
import type { ExplorerPrivateMemory, ExplorerPrivatePrepareParameters, ExplorerPrivateSettleParameters,
} from "../../virtual-guide/explorerPrivateConversationComposition";

// Memory step 2 (2026-11-17): the repository's closed shapes for memory (synthetic client; no database).
const UUID = "00000000-0000-4000-8000-000000000001"; const SHA = "A".repeat(64);
const id = (number: number) => `a0000000-0000-4000-8000-${number.toString(16).padStart(12, "0")}`;
const ACTOR = { p_actor_user_account_id: UUID, p_user_session_id: UUID };
const FAILURE = "explorer_private_repository_unavailable";
function settle(): ExplorerPrivateSettleParameters { return { ...ACTOR, p_conversation_id: UUID, p_operation_id: UUID,
  p_status: "completed", p_reply_message_id: UUID, p_reply_kind: "ordinary", p_reply_body: "A saved ordinary reply.", p_model_level: 0, p_model_minor_indicated: false,
  p_protocol_version: "explorer-safety-reply.v2", p_request_mode: "classification_and_reply", p_configuration_fingerprint: SHA,
  p_fallback_policy_version: "synthetic.v1", p_model_policy_version: "synthetic.v1", p_trusted_response_version: "synthetic.v1",
  p_resource_policy_version: "synthetic.v1", p_fallback_level: 0, p_fallback_minor_indicated: false, p_delivery_interested: true,
  p_attention_item_id: null, p_choices: null, p_compass_suggestions: null, p_compass_responses: null, p_waypoint_suggestion: null,
  p_waypoint_response: null, p_compass_topics: null, p_failure_reason: null }; }
function prepare(): ExplorerPrivatePrepareParameters { return { ...ACTOR, p_conversation_id: UUID, p_operation_id: UUID,
  p_logical_operation_id: UUID, p_expected_revision: 0, p_command_fingerprint: SHA, p_protocol_version: "explorer-safety-reply.v2",
  p_fallback_policy_version: "synthetic-fallback.v1", p_model_policy_version: "synthetic-model.v1", p_configuration_fingerprint: SHA,
  p_fallback_level: 0, p_fallback_minor_indicated: false, p_methodology_context_pack_id: UUID, p_methodology_context_pack_version_id: UUID,
  p_methodology_content_sha256: SHA, p_methodology_authorization_version: "MV1:" + SHA,
  p_context_source_ids: [UUID], p_authorization_version: "AV3:" + SHA, p_intake_response_set_id: UUID,
  p_prompt_version: "synthetic.v1", p_policy_version: "synthetic.v1", p_behavior_version: "synthetic.v1", p_crisis_version: "synthetic.v1",
  p_role_version: "synthetic.v1", p_instruction_version: "synthetic.v1", p_message_id: UUID, p_snapshot_id: UUID, p_invocation_id: UUID,
  p_body: "Synthetic only.", p_context_serialization: "{}", p_context_fingerprint_sha256: SHA, p_request_mode: "classification_and_reply",
  p_trusted_response_version: "synthetic.v1", p_resource_policy_version: "synthetic.v1", p_expected_safety_version: 0, p_model_name: "gpt-5.6-luna", p_reply_choice: false }; }
function fixture(row: unknown) {
  const abortSignal = vi.fn(async (signal: AbortSignal) => { void signal; return { data: [row], error: null as { code: string; message: string } | null }; });
  const rpc = vi.fn((name: string, parameters: unknown) => { void name; void parameters; return { abortSignal }; });
  const repository = createExplorerPrivateConversationRepository({ rpc } as unknown as SupabaseClient);
  return { repository, rpc };
}
const SETTLED = { outcome: "ok", conversation_state: null, policy_state: null, saved_reply: true };
const source = (quote: string | null = null) => ({ messageId: id(10), quote });
function memory(): ExplorerPrivateMemory {
  return { version: "explorer-memory-reply.v1",
    notes: [{ text: "She misses her dog.", whoseWords: "explorer_words", highlight: true, sources: [source("I miss my dog")], compassTopicId: id(20) }],
    changes: [
      { kind: "correct", pointId: id(1), expectedVersion: 2, text: "Corrected.", whoseWords: "virtual_guide_reading", highlight: false, sources: [source(), { messageId: id(11), quote: null }] },
      { kind: "retire", pointId: id(1), sourceMessageId: id(10) },
      { kind: "dated_note", pointId: id(1), text: "She ordered an urn.", sourceMessageId: id(10) },
      { kind: "non_use", scope: "topic", pointId: null, compassTopicId: id(20), label: "her sister", sourceMessageId: id(10) },
      { kind: "non_use_unclear", pointIds: [id(1), id(2)], label: "something about work", sourceMessageId: id(10) },
      { kind: "not_now", compassTopicId: null, label: "the move", sourceMessageId: id(10) },
    ] };
}
type Loose = { version: unknown; notes: Record<string, unknown>[]; changes: Record<string, unknown>[] };
const ANSWER: Record<string, unknown> = { kind: "answer", questionId: id(30), value: "confirm", scope: "material", label: null,
  pointIds: null, compassTopicId: null, sourceMessageId: id(10) };
const loose = (): Loose => structuredClone(memory()) as unknown as Loose;

describe("memory step 2: the settlement's p_memory argument", () => {
  it("is sent as argument 29 here (32 of the database function) only when supplied, exactly as given", async () => {
    const f = fixture(SETTLED);
    const input = { ...settle(), p_memory: memory() };
    await f.repository.settle(input);
    expect(f.rpc).toHaveBeenCalledExactlyOnceWith("solmind_settle_explorer_conversation_turn_v4", input);
    expect(Object.keys(f.rpc.mock.calls[0][1] as object)).toHaveLength(29);
    // Without it the settlement is sent exactly as before, with 28 arguments.
    const plain = fixture(SETTLED);
    await plain.repository.settle(settle());
    expect(Object.keys(plain.rpc.mock.calls[0][1] as object)).toHaveLength(28);
    expect(Object.hasOwn(plain.rpc.mock.calls[0][1] as object, "p_memory")).toBe(false);
    // An explicit null is passed on as null.
    const empty = fixture(SETTLED);
    await empty.repository.settle({ ...settle(), p_memory: null });
    expect((empty.rpc.mock.calls[0][1] as Record<string, unknown>).p_memory).toBeNull();
  });

  it("accepts every kind of change, the remaining kinds too", async () => {
    const others: ExplorerPrivateMemory = { version: "explorer-memory-reply.v1", notes: [], changes: [
      { kind: "non_use", scope: "material", pointId: id(1), compassTopicId: null, label: "the hospital stay", sourceMessageId: id(10) },
      { kind: "not_now", compassTopicId: id(20), label: null, sourceMessageId: id(10) },
      { kind: "non_use_unclear", pointIds: [], label: "something", sourceMessageId: id(10) },
      { kind: "not_important", pointId: id(1), sourceMessageId: id(10) },
      { kind: "asked", question: "clarify_non_use", stopId: null, stopIndex: 2, pointId: null },
      { kind: "answer", questionId: id(30), value: "confirm", scope: "topic", label: "her sister", pointIds: null, compassTopicId: id(20), sourceMessageId: id(10) },
    ] };
    const f = fixture(SETTLED);
    await f.repository.settle({ ...settle(), p_memory: others });
    expect((f.rpc.mock.calls[0][1] as Record<string, unknown>).p_memory).toEqual(others);
    for (const change of [
      { kind: "asked", question: "remember_again", stopId: id(40), stopIndex: null, pointId: null },
      { kind: "asked", question: "importance", stopId: null, stopIndex: null, pointId: id(1) },
      { kind: "answer", questionId: id(30), value: "withdraw", scope: null, label: null, pointIds: null, compassTopicId: null, sourceMessageId: id(10) },
      { kind: "answer", questionId: id(30), value: "put_differently", scope: null, label: null, pointIds: null, compassTopicId: null, sourceMessageId: id(10) },
      { kind: "answer", questionId: id(30), value: "confirm", scope: "material", label: null, pointIds: [id(1), id(2)], compassTopicId: null, sourceMessageId: id(10) },
      { kind: "answer", questionId: id(30), value: "confirm", scope: "material", label: null, pointIds: null, compassTopicId: null, sourceMessageId: id(10) },
      { kind: "stop_questions", sourceMessageId: id(10) },
    ] as const) {
      const one = fixture(SETTLED);
      await one.repository.settle({ ...settle(), p_memory: { version: "explorer-memory-reply.v1", notes: [], changes: [change] } });
      expect(one.rpc).toHaveBeenCalledOnce();
    }
  });

  // Round 4: a value is never refused for its number of stops (up to the 32 that can be passed on).
  it("accepts more stops than one answer may record, beside up to three other changes", async () => {
    const stop = (number: number) => ({ kind: "not_now" as const, compassTopicId: null, label: "topic " + number, sourceMessageId: id(10) });
    const base = memory();
    const others = base.changes.slice(0, 3);
    const cases: ExplorerPrivateMemory[] = [
      { ...base, changes: [base.changes[3], base.changes[4], base.changes[5], { kind: "stop_questions", sourceMessageId: id(10) }] },
      { ...base, changes: [...others, ...Array.from({ length: 32 }, (_, index) => stop(index))] },
      { ...base, notes: [], changes: Array.from({ length: 32 }, (_, index) => stop(index)) },
      // A question about one of the first three of five stops.
      { ...base, notes: [], changes: [...Array.from({ length: 5 }, (_, index) => stop(index)),
        { kind: "asked", question: "clarify_non_use", stopId: null, stopIndex: 2, pointId: null }] },
      // Round 5 (review 615, findings 1 and 7): no bound of 32 stops, and a question may name any stop of the answer
      // by its real position.
      { ...base, changes: [...others, ...Array.from({ length: 33 }, (_, index) => stop(index))] },
      { ...base, notes: [], changes: Array.from({ length: 2_000 }, (_, index) => stop(index)) },
      { ...base, notes: [], changes: [...Array.from({ length: 5 }, (_, index) => stop(index)),
        { kind: "asked", question: "clarify_non_use", stopId: null, stopIndex: 3, pointId: null }] },
      { ...base, notes: [], changes: [{ kind: "asked", question: "clarify_non_use", stopId: null, stopIndex: 39, pointId: null },
        ...Array.from({ length: 40 }, (_, index) => stop(index))] },
    ];
    for (const value of cases) {
      const f = fixture(SETTLED);
      await f.repository.settle({ ...settle(), p_memory: value });
      expect((f.rpc.mock.calls[0][1] as Record<string, unknown>).p_memory).toEqual(value);
    }
  });

  it("refuses a malformed value before any call to the database", async () => {
    const cases: ((value: Loose) => unknown)[] = [
      value => { value.version = "explorer-memory-reply.v2"; return value; },
      value => ({ ...value, extra: true }),
      value => { const { changes: _changes, ...rest } = value; void _changes; return rest; },
      () => ({ version: "explorer-memory-reply.v1", notes: [], changes: [] }),
      () => "memory", () => [], () => 7,
      value => { value.notes = [value.notes[0], value.notes[0], value.notes[0], value.notes[0]]; return value; },
      value => { value.notes[0].text = ""; return value; },
      value => { value.notes[0].text = "x".repeat(401); return value; },
      value => { value.notes[0].text = " padded "; return value; },
      value => { value.notes[0].whoseWords = "guide"; return value; },
      value => { value.notes[0].highlight = 1; return value; },
      value => { value.notes[0].sources = []; return value; },
      value => { value.notes[0].sources = [source(), source()]; return value; },
      value => { value.notes[0].sources = [source(), { messageId: id(11), quote: null }, { messageId: id(12), quote: null }, { messageId: id(13), quote: null }]; return value; },
      value => { value.notes[0].sources = [{ messageId: "x", quote: null }]; return value; },
      value => { value.notes[0].sources = [{ messageId: id(10), quote: "" }]; return value; },
      value => { value.notes[0].sources = [{ messageId: id(10) }]; return value; },
      value => { value.notes[0].sources = [{ messageId: id(10), quote: null, start: 3 }]; return value; },
      value => { value.notes[0].compassTopicId = "topic"; return value; },
      value => { value.notes[0].id = id(99); return value; },
      value => { value.notes[0].recordedAt = "2026-11-17T00:00:00Z"; return value; },
      value => { value.changes[0].expectedVersion = 0; return value; },
      value => { value.changes[0].pointId = null; return value; },
      value => { value.changes[1].sourceMessageId = "now"; return value; },
      value => { value.changes[1].extra = 1; return value; },
      value => { value.changes[2].text = "x".repeat(401); return value; },
      value => { value.changes[3].scope = "everything"; return value; },
      // Material never carries a topic id and a topic never carries a note id.
      value => { value.changes[3].scope = "material"; return value; },
      value => { value.changes[3].pointId = id(1); return value; },
      value => { value.changes[3].label = "x".repeat(81); return value; },
      value => { value.changes[3].label = "two\nlines"; return value; },
      value => { value.changes[4].pointIds = [id(1), id(1)]; return value; },
      value => { value.changes[4].pointIds = [id(1), id(2), id(3), id(4)]; return value; },
      value => { value.changes[5].label = null; return value; },
      value => { value.changes[5].compassTopicId = id(20); return value; },
      value => { value.changes.push({ kind: "erase", pointId: id(1) }); return value; },
      value => { value.changes.push({ pointId: id(1) }); return value; },
      // More than three other changes; more stops than the size limit of an answer could ever hold (round 5: the
      // stated ceiling, 16,384); a question about a stop position that is not among the answer's stops.
      value => { value.changes = Array.from({ length: 16_385 }, () => value.changes[5]); return value; },
      value => { value.changes = [value.changes[3], value.changes[4], value.changes[5], value.changes[5],
        { kind: "asked", question: "clarify_non_use", stopId: null, stopIndex: 4, pointId: null }]; return value; },
      value => { value.changes = [value.changes[3], { kind: "asked", question: "clarify_non_use", stopId: null, stopIndex: -1, pointId: null }]; return value; },
      value => { value.changes = [value.changes[3], { kind: "asked", question: "clarify_non_use", stopId: null, stopIndex: 0.5, pointId: null }]; return value; },
      value => { value.changes = [value.changes[0], value.changes[1], value.changes[2], value.changes[2]]; return value; },
      value => { value.changes.push(value.changes[1]); return value; },
      value => { value.changes = [{ kind: "asked", question: "clarify_non_use", stopId: null, stopIndex: 0, pointId: null }]; return value; },
      value => { value.changes = [{ kind: "asked", question: "clarify_non_use", stopId: id(40), stopIndex: 0, pointId: null }, value.changes[3]]; return value; },
      value => { value.changes = [{ kind: "asked", question: "clarify_non_use", stopId: null, stopIndex: null, pointId: null }]; return value; },
      value => { value.changes = [{ kind: "asked", question: "importance", stopId: null, stopIndex: null, pointId: null }]; return value; },
      value => { value.changes = [{ kind: "asked", question: "anything", stopId: id(40), stopIndex: null, pointId: null }]; return value; },
      value => { value.changes = [{ ...ANSWER, scope: null }]; return value; },
      value => { value.changes = [{ ...ANSWER, value: "yes", scope: "topic" }]; return value; },
      value => { value.changes = [{ ...ANSWER, value: "maybe", scope: null }]; return value; },
      // Fix round: the answer's closed keys and its target.
      value => { const { pointIds: _dropped, ...rest } = ANSWER; void _dropped; value.changes = [rest]; return value; },
      value => { const { compassTopicId: _dropped, ...rest } = ANSWER; void _dropped; value.changes = [rest]; return value; },
      value => { value.changes = [{ ...ANSWER, pointIds: [] }]; return value; },
      value => { value.changes = [{ ...ANSWER, pointIds: [id(1), id(1)] }]; return value; },
      value => { value.changes = [{ ...ANSWER, pointIds: [id(1), id(2), id(3), id(4)] }]; return value; },
      value => { value.changes = [{ ...ANSWER, pointIds: ["note"] }]; return value; },
      value => { value.changes = [{ ...ANSWER, scope: "topic", pointIds: [id(1)] }]; return value; },
      value => { value.changes = [{ ...ANSWER, compassTopicId: id(20) }]; return value; },
      value => { value.changes = [{ ...ANSWER, scope: "topic", compassTopicId: "topic" }]; return value; },
      value => { value.changes = [{ ...ANSWER, value: "withdraw", scope: null, pointIds: [id(1)] }]; return value; },
      value => { value.changes = [{ ...ANSWER, value: "yes", scope: null, compassTopicId: id(20) }]; return value; },
      // The question stop: closed keys, and it counts as a stop.
      value => { value.changes = [{ kind: "stop_questions" }]; return value; },
      value => { value.changes = [{ kind: "stop_questions", sourceMessageId: "now" }]; return value; },
      value => { value.changes = [{ kind: "stop_questions", sourceMessageId: id(10), label: "questions" }]; return value; },
    ];
    for (const change of cases) {
      const f = fixture(SETTLED);
      await expect(f.repository.settle({ ...settle(), p_memory: change(loose()) } as unknown as ExplorerPrivateSettleParameters))
        .rejects.toThrow(FAILURE);
      expect(f.rpc).not.toHaveBeenCalled();
    }
    // An accessor is never read.
    const getter = vi.fn(); const value = loose();
    Object.defineProperty(value, "notes", { enumerable: true, get: getter });
    const f = fixture(SETTLED);
    await expect(f.repository.settle({ ...settle(), p_memory: value } as unknown as ExplorerPrivateSettleParameters)).rejects.toThrow(FAILURE);
    expect(getter).not.toHaveBeenCalled();
  });

  it("refuses memory on anything but a completed, delivered, ordinary reply to a reply request", async () => {
    for (const change of [{ p_status: "failed", p_model_level: null, p_model_minor_indicated: null }, { p_reply_kind: "urgent" },
      { p_reply_kind: "none", p_reply_message_id: null, p_reply_body: null }, { p_request_mode: "classification_only" },
      { p_delivery_interested: false }]) {
      const f = fixture(SETTLED);
      await expect(f.repository.settle({ ...settle(), ...change, p_memory: memory() } as unknown as ExplorerPrivateSettleParameters))
        .rejects.toThrow(FAILURE);
      expect(f.rpc).not.toHaveBeenCalled();
    }
  });
});

describe("memory step 2: the two optional prepare arguments (time zone with the Send)", () => {
  const PREPARED = { outcome: "ok", conversation_state: null, dispatch_permitted: true, policy_state: null };
  it("sends each only when supplied and leaves the earlier 38 arguments as they were", async () => {
    const plain = fixture(PREPARED);
    await plain.repository.prepare(prepare());
    expect(Object.keys(plain.rpc.mock.calls[0][1] as object)).toHaveLength(38);
    const zoned = fixture(PREPARED);
    const input = { ...prepare(), p_time_zone: "America/Argentina/Buenos_Aires", p_utc_offset_minutes: -180 };
    await zoned.repository.prepare(input);
    expect(zoned.rpc).toHaveBeenCalledExactlyOnceWith("solmind_prepare_explorer_conversation_turn_v3", input);
    expect(Object.keys(zoned.rpc.mock.calls[0][1] as object)).toHaveLength(40);
    for (const one of [{ p_time_zone: "Etc/GMT+5" }, { p_time_zone: "UTC" }, { p_utc_offset_minutes: 840 }, { p_utc_offset_minutes: -840 }, { p_utc_offset_minutes: 0 }]) {
      const f = fixture(PREPARED);
      await f.repository.prepare({ ...prepare(), ...one });
      expect(Object.keys(f.rpc.mock.calls[0][1] as object)).toHaveLength(39);
    }
  });
  it("refuses an invalid zone or offset before any call to the database", async () => {
    for (const bad of [{ p_time_zone: "" }, { p_time_zone: "x".repeat(65) }, { p_time_zone: "America/New York" }, { p_time_zone: "Europe/Z\u{fc}rich" },
      { p_time_zone: null }, { p_time_zone: 5 }, { p_utc_offset_minutes: 841 }, { p_utc_offset_minutes: -841 }, { p_utc_offset_minutes: 60.5 },
      { p_utc_offset_minutes: "60" }, { p_utc_offset_minutes: null }, { p_utc_offset: 60 }]) {
      const f = fixture(PREPARED);
      await expect(f.repository.prepare({ ...prepare(), ...bad } as unknown as ExplorerPrivatePrepareParameters)).rejects.toThrow(FAILURE);
      expect(f.rpc).not.toHaveBeenCalled();
    }
    // They belong to prepare only.
    const f = fixture(SETTLED);
    await expect(f.repository.settle({ ...settle(), p_time_zone: "UTC" } as unknown as ExplorerPrivateSettleParameters)).rejects.toThrow(FAILURE);
  });
});

describe("memory step 2: the read port's memory evidence", () => {
  const actor = { accountId: UUID, applicationSessionId: UUID };
  const evidence = () => ({
    notes: [{ id: id(1), version: 3, whoseWords: "explorer_words", highlight: true, state: "current", notImportant: false, sourceMessageIds: [id(10), id(11)] },
      { id: id(2), version: 1, whoseWords: "virtual_guide_reading", highlight: false, state: "out_of_date", notImportant: true, sourceMessageIds: [id(12)] }],
    stops: [{ ref: "s1", id: id(40), kind: "not_now", scope: null, topicId: id(20), label: null, candidates: null, setDownLocalDate: null },
      { ref: "s3", id: id(41), kind: "non_use", scope: "topic", topicId: id(20), label: "her sister", candidates: null, setDownLocalDate: null },
      { ref: "s7", id: id(43), kind: "stop_questions", scope: null, topicId: null, label: null, candidates: null, setDownLocalDate: null },
      { ref: "s12", id: id(42), kind: "non_use_pending", scope: null, topicId: null, label: "something about work",
        candidates: [{ id: id(3), sourceMessageIds: [id(10)] }, { id: id(4), sourceMessageIds: [id(11), id(12)] }],
        setDownLocalDate: null }] as Record<string, unknown>[],
    question: { id: id(30), kind: "clarify_non_use", stopRef: "s12", noteId: null } as Record<string, unknown> | null,
    // Round 8: always present.
    outstanding: [] as unknown[],
  });
  const row = (authority: unknown) => ({ outcome: "ok", conversation_state: null, authority_context: authority, policy_state: null });
  it("accepts well-formed evidence, null evidence and an authority without the key", async () => {
    const full = await fixture(row({ explorerId: UUID, compassEvidence: [], memoryEvidence: evidence() })).repository.read(actor);
    expect((full.authority_context as Record<string, unknown>).memoryEvidence).toEqual(evidence());
    expect(Object.isFrozen((full.authority_context as Record<string, unknown>).memoryEvidence)).toBe(true);
    const none = await fixture(row({ explorerId: UUID, compassEvidence: [], memoryEvidence: null })).repository.read(actor);
    expect((none.authority_context as Record<string, unknown>).memoryEvidence).toBeNull();
    const absent = await fixture(row({ explorerId: UUID, compassEvidence: [] })).repository.read(actor);
    expect(Object.hasOwn(absent.authority_context as object, "memoryEvidence")).toBe(false);
    // Message times (item 2): a "not now" stop may carry the Explorer's local date of its latest set-down.
    const dated = evidence(); dated.stops[0].setDownLocalDate = "2026-12-01";
    const withDate = await fixture(row({ explorerId: UUID, compassEvidence: [], memoryEvidence: dated })).repository.read(actor);
    expect(((withDate.authority_context as Record<string, unknown>).memoryEvidence as { stops: Record<string, unknown>[] }).stops[0].setDownLocalDate).toBe("2026-12-01");
    const empty = await fixture(row({ explorerId: UUID, compassEvidence: [], memoryEvidence: { notes: [], stops: [], question: null, outstanding: [] } })).repository.read(actor);
    expect((empty.authority_context as Record<string, unknown>).memoryEvidence).toEqual({ notes: [], stops: [], question: null, outstanding: [] });
  });
  it("refuses malformed evidence, as it refuses malformed Compass evidence", async () => {
    type Value = ReturnType<typeof evidence> & Record<string, unknown>;
    const loosely = (value: Value) => value as unknown as { notes: Record<string, unknown>[]; stops: Record<string, unknown>[]; question: Record<string, unknown> | null } & Record<string, unknown>;
    const cases: ((value: ReturnType<typeof loosely>) => unknown)[] = [
      () => "evidence", () => [], () => 0, () => ({}), () => undefined,
      value => { value.extra = 1; return value; },
      value => { delete (value as Record<string, unknown>).question; return value; },
      value => { value.notes = "none" as never; return value; },
      value => { value.notes[0].id = "note"; return value; },
      value => { value.notes[1].id = value.notes[0].id; return value; },
      value => { value.notes[0].version = 0; return value; },
      value => { value.notes[0].version = "3"; return value; },
      value => { value.notes[0].whoseWords = "guide"; return value; },
      value => { value.notes[0].highlight = null; return value; },
      value => { value.notes[0].state = "deleted"; return value; },
      value => { value.notes[0].notImportant = 0; return value; },
      value => { value.notes[0].sourceMessageIds = []; return value; },
      value => { value.notes[0].sourceMessageIds = [id(10), id(10)]; return value; },
      value => { value.notes[0].sourceMessageIds = ["x"]; return value; },
      value => { value.notes[0].text = "Note text never comes with the evidence."; return value; },
      value => { value.stops[0].ref = "1"; return value; },
      value => { value.stops[0].ref = "s0"; return value; },
      value => { value.stops[1].ref = "s1"; return value; },
      value => { value.stops = [value.stops[3], value.stops[1]]; return value; },
      // Fix round: candidates exactly on a pending clarification; a question stop has nothing but its number.
      value => { delete value.stops[1].candidates; return value; },
      value => { value.stops[1].candidates = []; return value; },
      value => { value.stops[3].candidates = null; return value; },
      value => { value.stops[3].candidates = [{ id: id(3) }]; return value; },
      value => { value.stops[3].candidates = [{ id: id(3), sourceMessageIds: [] }]; return value; },
      value => { value.stops[3].candidates = [{ id: id(3), sourceMessageIds: [id(10)], text: "No note text." }]; return value; },
      value => { value.stops[3].candidates = [{ id: id(3), sourceMessageIds: [id(10)] }, { id: id(3), sourceMessageIds: [id(11)] }]; return value; },
      value => { value.stops[3].candidates = [3, 4, 5, 6].map(number => ({ id: id(number), sourceMessageIds: [id(10)] })); return value; },
      value => { value.stops[2].label = "questions"; return value; },
      value => { value.stops[2].scope = "topic"; return value; },
      value => { value.stops[2].topicId = id(20); return value; },
      value => { value.stops[2].candidates = []; return value; },
      value => { value.stops.push({ ref: "s13", id: id(44), kind: "stop_questions", scope: null, topicId: null, label: null, candidates: null, setDownLocalDate: null }); return value; },
      value => { value.stops[0].id = value.notes[0].id; return value; },
      value => { value.stops[1].id = value.stops[0].id; return value; },
      value => { value.stops[1].kind = "paused"; return value; },
      value => { value.stops[1].scope = "all"; return value; },
      value => { value.stops[1].topicId = "topic"; return value; },
      // Only a "not now" on a Compass topic may have no label.
      value => { value.stops[1].label = null; return value; },
      value => { value.stops[0].topicId = null; return value; },
      value => { value.stops[1].label = ""; return value; },
      value => { value.stops[1].label = "x".repeat(81); return value; },
      value => { value.stops[1].label = " padded"; return value; },
      value => { value.stops[1].label = "two\nlines"; return value; },
      value => { delete value.stops[1].label; return value; },
      // Message times (item 2): setDownLocalDate is a real date or null on a "not now" stop (stops[0]) and null on
      // every other kind; the key is always there.
      value => { delete value.stops[0].setDownLocalDate; return value; },
      value => { delete value.stops[1].setDownLocalDate; return value; },
      value => { value.stops[0].setDownLocalDate = ""; return value; },
      value => { value.stops[0].setDownLocalDate = "2026-12-1"; return value; },
      value => { value.stops[0].setDownLocalDate = "2026-02-30"; return value; },
      value => { value.stops[0].setDownLocalDate = "2026-13-01"; return value; },
      value => { value.stops[0].setDownLocalDate = "2026-12-01T00:00:00Z"; return value; },
      value => { value.stops[0].setDownLocalDate = 20261201; return value; },
      value => { value.stops[1].setDownLocalDate = "2026-12-01"; return value; },
      value => { value.stops[2].setDownLocalDate = "2026-12-01"; return value; },
      value => { value.stops[3].setDownLocalDate = "2026-12-01"; return value; },
      value => { value.stops[0].setDownAt = "2026-12-01T10:00:00Z"; return value; },
      value => { value.question = { id: "q", kind: "clarify_non_use", stopRef: "s12", noteId: null }; return value; },
      value => { value.question!.kind = "offer"; return value; },
      value => { value.question!.stopRef = "12"; return value; },
      value => { value.question!.noteId = "note"; return value; },
      value => { value.question!.id = value.stops[0].id; return value; },
      value => { value.question!.askedAt = "2026-11-17T00:00:00Z"; return value; },
    ];
    for (const change of cases) {
      const f = fixture(row({ explorerId: UUID, compassEvidence: [], memoryEvidence: change(loosely(evidence() as Value)) }));
      await expect(f.repository.read(actor)).rejects.toThrow(FAILURE);
    }
    // More than the bound of either list.
    const many = evidence() as Value;
    (many as unknown as { stops: unknown[] }).stops = Array.from({ length: 257 }, (_unused, index) =>
      ({ ref: "s" + (index + 1), id: id(1000 + index), kind: "non_use", scope: "material", topicId: null, label: "label " + index, candidates: null, setDownLocalDate: null }));
    await expect(fixture(row({ explorerId: UUID, compassEvidence: [], memoryEvidence: many })).repository.read(actor)).rejects.toThrow(FAILURE);
    // Compass evidence stays required and strict beside it.
    await expect(fixture(row({ explorerId: UUID, memoryEvidence: null })).repository.read(actor)).rejects.toThrow(FAILURE);
  });
});

// Round 8, point 1 (Paul's case A): the read port's own closed check of the new evidence field `outstanding`.
describe("memory step 2, round 8, point 1: the read port reads outstanding requests", () => {
  const actor = { accountId: UUID, applicationSessionId: UUID };
  const read = (memoryEvidence: unknown) => fixture({ outcome: "ok", conversation_state: null, policy_state: null,
    authority_context: { explorerId: UUID, authorizationVersion: "AV3:" + SHA, compassEvidence: [], memoryEvidence } }).repository.read(actor);
  const EVERY_KIND = [
    { kind: "not_now", scope: null, topicId: null, label: "the move" }, { kind: "not_now", scope: null, topicId: id(20), label: null },
    { kind: "non_use", scope: "material", topicId: null, label: "the hospital stay" }, { kind: "non_use", scope: "topic", topicId: id(20), label: "everything about work" },
    { kind: "non_use", scope: "topic", topicId: null, label: "her sister" }, { kind: "non_use_pending", scope: null, topicId: null, label: "something about the dog" },
    { kind: "stop_questions", scope: null, topicId: null, label: null },
  ];
  const base = (outstanding: unknown) => ({ notes: [], stops: [], question: null, outstanding });
  it("accepts every kind of outstanding request and passes the list on unchanged", async () => {
    const row = await read(base(EVERY_KIND));
    expect((row.authority_context as Record<string, unknown>).memoryEvidence).toEqual(base(EVERY_KIND));
    const none = await read(base([]));
    expect((none.authority_context as Record<string, unknown>).memoryEvidence).toEqual(base([]));
    await read(base(Array.from({ length: 166 }, (_unused, index) => ({ kind: "not_now", scope: null, topicId: null, label: "topic " + index }))));
  });
  it("refuses evidence without the field or with a malformed list, as it refuses malformed stops", async () => {
    const entry = (change: Record<string, unknown>) => [{ kind: "not_now", scope: null, topicId: null, label: "the move", ...change }];
    for (const value of [{ notes: [], stops: [], question: null }, base(null), base("none"), base([null]),
      base(entry({ id: id(40) })), base(entry({ ref: "s1" })), base(entry({ candidates: null })), base([{ kind: "not_now", scope: null, label: "x" }]),
      base(entry({ kind: "lifted" })), base(entry({ scope: "topic" })), base(entry({ label: null })), base(entry({ topicId: id(20) })),
      base(entry({ topicId: "topic" })), base(entry({ label: "" })), base(entry({ label: " padded" })), base(entry({ label: "two\nlines" })),
      base(entry({ label: "x".repeat(81) })), base([{ kind: "non_use", scope: null, topicId: null, label: "x" }]),
      base([{ kind: "non_use", scope: "material", topicId: id(20), label: "x" }]), base([{ kind: "non_use", scope: "topic", topicId: null, label: null }]),
      base([{ kind: "non_use_pending", scope: "material", topicId: null, label: "x" }]), base([{ kind: "non_use_pending", scope: null, topicId: null, label: null }]),
      base([{ kind: "stop_questions", scope: null, topicId: null, label: "questions" }]), base([EVERY_KIND[6], EVERY_KIND[6]]),
      base(Array.from({ length: 167 }, (_unused, index) => ({ kind: "not_now", scope: null, topicId: null, label: "topic " + index })))]) {
      await expect(read(value)).rejects.toThrow(FAILURE);
    }
  });
});

// Failed Send under Paul's four-case option (decided 2026-12-03): the saving step's two memory refusals are
// reported apart from every other error, so the composition can record the turn as failed.
describe("failed Send (Paul's four-case option): the saving step's two memory refusals", () => {
  function failing(error: { code: string; message: string }) {
    const abortSignal = vi.fn(async (signal: AbortSignal) => { void signal; return { data: null, error }; });
    const rpc = vi.fn((name: string, parameters: unknown) => { void name; void parameters; return { abortSignal }; });
    const repository = createExplorerPrivateConversationRepository({ rpc } as unknown as SupabaseClient);
    return { repository, rpc };
  }
  const REFUSALS = ["solmind_explorer_memory_stop_ceiling", "solmind_explorer_memory_outstanding_unsaved"] as const;

  it.each(REFUSALS)("%s on a saving step that carried memory is reported as memory_refused", async message => {
    const f = failing({ code: "P0001", message });
    await expect(f.repository.settle({ ...settle(), p_memory: memory() })).resolves.toEqual({ outcome: "memory_refused" });
    expect(f.rpc).toHaveBeenCalledOnce();
  });

  it.each(REFUSALS)("%s is the plain failure without memory, under another error code, and on another step", async message => {
    for (const input of [settle(), { ...settle(), p_memory: null }]) {
      const f = failing({ code: "P0001", message });
      await expect(f.repository.settle(input)).rejects.toThrow(FAILURE);
      expect(f.rpc).toHaveBeenCalledOnce();
    }
    for (const code of ["57014", "P0002", "40001", "p0001", ""]) {
      await expect(failing({ code, message }).repository.settle({ ...settle(), p_memory: memory() })).rejects.toThrow(FAILURE);
    }
    await expect(failing({ code: "P0001", message }).repository.prepare(prepare())).rejects.toThrow(FAILURE);
  });

  it.each([
    "solmind_explorer_memory_conflict", "solmind_explorer_memory_denied", "solmind_explorer_memory_invalid_input",
    "solmind_explorer_memory_apply_second_pass_mismatch", "solmind_explorer_memory_binding_conflict",
    "solmind_explorer_memory_stop_ceiling ", " solmind_explorer_memory_stop_ceiling", "SOLMIND_EXPLORER_MEMORY_STOP_CEILING",
    "solmind_explorer_memory_stop_ceiling" + String.fromCharCode(10), "solmind_explorer_memory_outstanding_unsaved: more",
    "x solmind_explorer_memory_outstanding_unsaved", "canceling statement due to statement timeout", "",
  ])("any other message stays the plain failure: %j", async message => {
    await expect(failing({ code: "P0001", message }).repository.settle({ ...settle(), p_memory: memory() })).rejects.toThrow(FAILURE);
  });

  it("the closing write (no reply, no memory, the distinct reason memory_refused) is accepted and sent with 28 arguments", async () => {
    const f = fixture({ outcome: "ok", conversation_state: null, policy_state: null, saved_reply: false });
    const closing: ExplorerPrivateSettleParameters = { ...settle(), p_reply_message_id: null, p_reply_kind: "none", p_reply_body: null,
      p_failure_reason: "memory_refused" };
    await expect(f.repository.settle(closing)).resolves.toMatchObject({ outcome: "ok", saved_reply: false });
    expect(f.rpc).toHaveBeenCalledExactlyOnceWith("solmind_settle_explorer_conversation_turn_v4", closing);
    expect(Object.keys(f.rpc.mock.calls[0][1] as object)).toHaveLength(28);
  });

  // Piece B4: the validator mirrors the clause of migration 20261204000000 (memory_refused only with status
  // completed), so the database's raw refusal of another shape is never reached.
  it.each(["failed", "canceled"] as const)("refuses memory_refused with status %s before any RPC, with or without a model level", async status => {
    const { repository, rpc } = fixture(SETTLED);
    const closing: ExplorerPrivateSettleParameters = { ...settle(), p_reply_message_id: null, p_reply_kind: "none", p_reply_body: null,
      p_failure_reason: "memory_refused" };
    for (const level of [0, null]) {
      await expect(repository.settle({ ...closing, p_status: status, p_model_level: level,
        p_model_minor_indicated: level === null ? null : false })).rejects.toThrow(FAILURE);
    }
    expect(rpc).not.toHaveBeenCalled();
    // Control: the same call with status completed is the closing write and is sent.
    await expect(repository.settle(closing)).resolves.toMatchObject({ outcome: "ok" });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("solmind_settle_explorer_conversation_turn_v4", closing);
  });

  it.each(["failed", "canceled"] as const)("control: status %s with another failure reason is still sent", async status => {
    const { repository, rpc } = fixture({ outcome: "ok", conversation_state: null, policy_state: null, saved_reply: false });
    const input: ExplorerPrivateSettleParameters = { ...settle(), p_status: status, p_reply_message_id: null, p_reply_kind: "none",
      p_reply_body: null, p_model_level: null, p_model_minor_indicated: null, p_failure_reason: "transport_failed" };
    await expect(repository.settle(input)).resolves.toMatchObject({ outcome: "ok" });
    expect(rpc).toHaveBeenCalledExactlyOnceWith("solmind_settle_explorer_conversation_turn_v4", input);
  });

  it("refuses memory_refused with a saved ordinary reply before any RPC", async () => {
    const { repository, rpc } = fixture(SETTLED);
    await expect(repository.settle({ ...settle(), p_failure_reason: "memory_refused" })).rejects.toThrow(FAILURE);
    expect(rpc).not.toHaveBeenCalled();
  });
});
