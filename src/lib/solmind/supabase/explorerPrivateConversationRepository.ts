import "server-only";
import { types } from "node:util";
import type { SupabaseClient } from "@supabase/supabase-js";
import { EXPLORER_COMPASS_ANCHORS, EXPLORER_CONVERSATION_LIMITS, parseExplorerConversationWaypointDraft, parseExplorerWaypointClarificationAnswers, parseExplorerWaypointCapacity,
  parseExplorerConversationWaypointOffer, parseExplorerConversationWaypointOfferDrop, parseExplorerWaypointOfferOperationResult,
  type ExplorerWaypointOfferOperationResult } from "../explorerConversationContract";
import type { ExplorerPrivateConversationRepository, ExplorerPrivatePauseRow, ExplorerPrivateRpcRow } from "../virtual-guide/explorerPrivateConversationComposition";
import { parseExplorerWaypointPage } from "../explorerWaypointPortfolioContract";

const ACTOR = ["p_actor_user_account_id", "p_user_session_id"] as const;
const METHODOLOGY = ["p_methodology_context_pack_id", "p_methodology_context_pack_version_id", "p_methodology_content_sha256", "p_methodology_authorization_version"] as const;
const OBSERVATION = ["p_conversation_id", "p_operation_id", "p_logical_operation_id", "p_expected_revision", "p_command_fingerprint",
  "p_protocol_version", "p_fallback_policy_version", "p_model_policy_version", "p_configuration_fingerprint", "p_fallback_level", "p_fallback_minor_indicated"] as const;
// Settlement's three offer arguments have null defaults in the database and enter its fingerprint only when not
// null, so a settlement without them is sent exactly as before (28 arguments).
// Memory step 2 (2026-11-17): p_memory is the fourth such argument (argument 32 of settle_v4), sent only when at
// least one memory item survived the application's gates.
const SETTLE_OPTIONAL: readonly string[] = Object.freeze(["p_waypoint_offer", "p_waypoint_offer_response", "p_waypoint_offer_drop", "p_memory"]);
// The Explorer's time zone and offset, recorded with the Send; each is sent only when the browser supplied it.
const PREPARE_OPTIONAL: readonly string[] = Object.freeze(["p_time_zone", "p_utc_offset_minutes"]);
const OFFER_KINDS: readonly unknown[] = Object.freeze(["reached", "change", "revisit"]);
const PORTS = Object.freeze({
  read: Object.freeze({ name: "solmind_read_explorer_conversation_v3", parameters: [...ACTOR, "p_conversation_id", "p_operation_id", "p_command_fingerprint"],
    columns: ["outcome", "conversation_state", "authority_context", "policy_state"] }),
  ensure: Object.freeze({ name: "solmind_ensure_explorer_conversation_v3", parameters: [...ACTOR, ...METHODOLOGY, "p_candidate_conversation_id", "p_expected_revision", "p_configuration_fingerprint"],
    columns: ["outcome", "conversation_state", "authority_context", "policy_state"] }),
  observe: Object.freeze({ name: "solmind_observe_explorer_conversation_fallback_v3", parameters: [...ACTOR, ...OBSERVATION], columns: ["outcome", "policy_state"] }),
  prepare: Object.freeze({ name: "solmind_prepare_explorer_conversation_turn_v3", parameters: [...ACTOR, ...OBSERVATION, ...METHODOLOGY,
    "p_context_source_ids", "p_authorization_version", "p_intake_response_set_id", "p_prompt_version", "p_policy_version", "p_behavior_version", "p_crisis_version", "p_role_version", "p_instruction_version",
    "p_message_id", "p_snapshot_id", "p_invocation_id", "p_body", "p_context_serialization", "p_context_fingerprint_sha256", "p_request_mode", "p_trusted_response_version", "p_resource_policy_version", "p_expected_safety_version", "p_model_name", "p_reply_choice"],
    columns: ["outcome", "conversation_state", "dispatch_permitted", "policy_state"] }),
  settle: Object.freeze({ name: "solmind_settle_explorer_conversation_turn_v4", parameters: [...ACTOR, "p_conversation_id", "p_operation_id", "p_status", "p_reply_message_id", "p_reply_kind", "p_reply_body",
    "p_model_level", "p_model_minor_indicated", "p_protocol_version", "p_request_mode", "p_configuration_fingerprint", "p_fallback_policy_version", "p_model_policy_version", "p_trusted_response_version", "p_resource_policy_version",
    "p_fallback_level", "p_fallback_minor_indicated", "p_delivery_interested", "p_attention_item_id", "p_choices", "p_compass_suggestions", "p_compass_responses", "p_waypoint_suggestion", "p_waypoint_response", "p_failure_reason", "p_compass_topics"], columns: ["outcome", "conversation_state", "policy_state", "saved_reply"] }),
  mutate: Object.freeze({ name: "solmind_mutate_explorer_conversation_v3", parameters: [...ACTOR, "p_conversation_id", "p_operation_id", "p_expected_revision", "p_command_fingerprint", "p_kind", "p_source_message_id", "p_item_id", "p_waypoint_id", "p_label", "p_destination", "p_meaning", "p_arrival_signal", "p_evidence"],
    columns: ["outcome", "conversation_state"] }),
  arrange: Object.freeze({ name: "solmind_confirm_explorer_compass_arrangement_v1", parameters: [...ACTOR,
    "p_conversation_id", "p_operation_id", "p_expected_revision", "p_command_fingerprint", "p_priority_id", "p_items"],
    columns: ["outcome", "conversation_state"] }),
  category: Object.freeze({ name: "solmind_confirm_explorer_compass_category_v1", parameters: [...ACTOR,
    "p_conversation_id", "p_operation_id", "p_expected_revision", "p_command_fingerprint", "p_target_item_id", "p_member_item_ids", "p_label"],
    columns: ["outcome", "conversation_state"] }),
  respondCompassSuggestion: Object.freeze({ name: "solmind_respond_explorer_compass_suggestion_v1", parameters: [...ACTOR,
    "p_conversation_id", "p_operation_id", "p_expected_revision", "p_command_fingerprint", "p_item_id", "p_response"],
    columns: ["outcome", "conversation_state"] }),
  respondWaypointDraft: Object.freeze({ name: "solmind_respond_explorer_waypoint_draft_v1", parameters: [...ACTOR,
    "p_conversation_id", "p_operation_id", "p_expected_revision", "p_command_fingerprint", "p_draft_id", "p_response"],
    columns: ["outcome", "conversation_state"] }),
  // The button answer to a saved offer; it also returns that answer's own stored result.
  respondWaypointOffer: Object.freeze({ name: "solmind_respond_explorer_waypoint_offer_v1", parameters: [...ACTOR,
    "p_conversation_id", "p_operation_id", "p_expected_revision", "p_command_fingerprint", "p_offer_id", "p_response"],
    columns: ["outcome", "conversation_state", "operation_result"] }),
  waypointRevision: Object.freeze({ name: "solmind_confirm_explorer_waypoint_revision_v1", parameters: [...ACTOR,
    "p_conversation_id", "p_operation_id", "p_expected_revision", "p_command_fingerprint", "p_kind", "p_waypoint_id", "p_answers"],
    columns: ["outcome", "conversation_state"] }),
  release: Object.freeze({ name: "solmind_release_explorer_waypoint_v1", parameters: [...ACTOR,
    "p_conversation_id", "p_operation_id", "p_expected_revision", "p_command_fingerprint", "p_waypoint_id"],
    columns: ["outcome", "conversation_state"] }),
  end: Object.freeze({ name: "solmind_end_explorer_conversation_v1", parameters: [...ACTOR,
    "p_conversation_id", "p_operation_id", "p_expected_revision", "p_command_fingerprint"], columns: ["outcome", "conversation_state"] }),
  review: Object.freeze({ name: "solmind_read_ended_explorer_conversations_v1", parameters: [...ACTOR, "p_conversation_id"],
    columns: ["outcome", "ended_conversations", "conversation_state"] }),
  readWaypointHeads: Object.freeze({ name: "solmind_read_explorer_waypoint_heads_v1", parameters: [...ACTOR, "p_offset"],
    columns: ["outcome", "waypoint_page"] }),
  readWaypointHistory: Object.freeze({ name: "solmind_read_explorer_waypoint_history_v1", parameters: [...ACTOR, "p_conversation_id", "p_offset"],
    columns: ["outcome", "waypoint_page"] }),
  closeEndedWaypoint: Object.freeze({ name: "solmind_close_ended_explorer_waypoint_v1", parameters: [...ACTOR,
    "p_waypoint_id", "p_operation_id", "p_command_fingerprint", "p_kind", "p_reached_evidence"], columns: ["outcome", "waypoint_page"] }),
  // The hard-stop pause for the signed-in Explorer's screen; writes nothing.
  pause: Object.freeze({ name: "solmind_read_explorer_ai_use_pause_v1", parameters: [...ACTOR],
    columns: ["outcome", "notice_kind", "crisis", "adults_only"] }),
});
const NOTICE_KINDS: readonly unknown[] = Object.freeze([null, "individual", "shared", "individual_and_shared"]);
const FAILURE = "explorer_private_repository_unavailable";
const OUTCOMES: Readonly<Record<keyof typeof PORTS, readonly string[]>> = Object.freeze({
  read: ["ok", "exact_replay"], ensure: ["created", "reused", "held", "stale_revision"],
  observe: ["ok", "exact_replay", "stale_revision", "paused"],
  prepare: ["ok", "exact_replay", "stale_revision", "stale_policy", "blocked", "unavailable", "paused"],
  settle: ["ok", "withheld", "exact_replay"], mutate: ["ok", "exact_replay", "stale_revision", "operation_conflict", "unavailable"],
  arrange: ["ok", "exact_replay", "stale_revision", "operation_conflict", "unavailable"],
  category: ["ok", "exact_replay", "stale_revision", "operation_conflict", "unavailable"],
  respondCompassSuggestion: ["ok", "exact_replay", "stale_revision", "operation_conflict", "unavailable"],
  respondWaypointDraft: ["ok", "exact_replay", "stale_revision", "operation_conflict", "unavailable"],
  respondWaypointOffer: ["ok", "exact_replay", "stale_revision", "operation_conflict", "unavailable"],
  waypointRevision: ["ok", "exact_replay", "stale_revision", "operation_conflict", "unavailable"],
  release: ["ok", "exact_replay", "stale_revision", "operation_conflict", "unavailable"],
  end: ["ok", "exact_replay", "already_ended", "stale_revision", "unavailable"], review: ["ok"], pause: ["ok"],
  readWaypointHeads: ["ok"], readWaypointHistory: ["ok"], closeEndedWaypoint: ["ok", "exact_replay", "operation_conflict", "unavailable"],
});
function object(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !types.isProxy(value) && !Array.isArray(value) &&
    (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null);
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
function closedData(value: unknown, names: readonly string[]): Record<string, unknown> {
  if (!object(value) || Reflect.ownKeys(value).length !== names.length) throw new Error(FAILURE);
  const result: Record<string, unknown> = {};
  for (const name of names) {
    const descriptor = Object.getOwnPropertyDescriptor(value, name);
    if (!descriptor?.enumerable || !("value" in descriptor)) throw new Error(FAILURE);
    result[name] = descriptor.value;
  }
  return result;
}
function dataArray(value: unknown, maximum: number): unknown[] {
  if (types.isProxy(value) || !Array.isArray(value) || value.length > maximum ||
      Reflect.ownKeys(value).length !== value.length + 1) throw new Error(FAILURE);
  const result: unknown[] = [];
  for (let index = 0; index < value.length; index++) {
    const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
    if (!descriptor?.enumerable || !("value" in descriptor)) throw new Error(FAILURE);
    result.push(descriptor.value);
  }
  return result;
}
function uuid(value: unknown): value is string { return typeof value === "string" && value.length === 36 && UUID.test(value); }
function compassLabel(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 160 && value === value.trim() &&
    !/[\u0000-\u001f\u007f-\u009f\u200b-\u200d\u2028-\u202e\u2060\u2066-\u2069\ufeff]/u.test(value) &&
    !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value);
}
function compassEvidence(value: unknown) {
  const ids = new Set<string>(), labels = new Set<string>(), points = new Set<string>();
  return Object.freeze(dataArray(value, 24).map(entry => {
    const topic = closedData(entry, ["id", "label", "pointId", "supportingMessageIds"]);
    const supports = dataArray(topic.supportingMessageIds, 3);
    if (!uuid(topic.id) || ids.has(topic.id) || !compassLabel(topic.label) || labels.has(topic.label) ||
        !(topic.pointId === null || uuid(topic.pointId)) || (topic.pointId !== null && points.has(topic.pointId)) ||
        supports.length === 0 || !supports.every(uuid) || new Set(supports).size !== supports.length ||
        (topic.pointId !== null && supports.length !== 3)) throw new Error(FAILURE);
    ids.add(topic.id); labels.add(topic.label);
    if (topic.pointId !== null) points.add(topic.pointId);
    return Object.freeze({ id: topic.id, label: topic.label, pointId: topic.pointId,
      supportingMessageIds: Object.freeze(supports as string[]) });
  }));
}
// Memory step 2 (2026-11-17): the read's memory evidence, authority_context.memoryEvidence, checked strictly here as
// the Compass evidence is (INTERFACE_SPEC section 3). null means the memory section must not be supplied. The
// context builder checks the same shape again (parseExplorerMemoryEvidence in context/explorerSafeContext.ts); this
// file keeps its own copy because its approved imports do not include that module.
const MEMORY_STOP_REFERENCE = /^s([1-9][0-9]{0,3})$/;
// Message times (item 2, 2026-12-14): each stop also carries setDownLocalDate, the Explorer's local date of the
// latest open set-down of a "not now" stop's topic (YYYY-MM-DD, a real date) or null when unknown; always null on
// every other kind. The same rule as in context/explorerSafeContext.ts.
function memoryLocalDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const milliseconds = Date.parse(value + "T00:00:00Z");
  return Number.isFinite(milliseconds) && new Date(milliseconds).toISOString().slice(0, 10) === value;
}
function memoryEvidence(value: unknown) {
  if (value === null) return null;
  const evidence = closedData(value, ["notes", "stops", "question", "outstanding"]);
  const ids = new Set<string>();
  // Round 8 (Paul's case A): the outstanding requests (stops that name no note and are not recorded yet), always
  // present. Closed keys, no id, no reference; at most 166 (the database's ceiling on open stops) and at most one
  // "stop asking". The same rule as in context/explorerSafeContext.ts.
  const outstanding = dataArray(evidence.outstanding, 166).map(entry => {
    const request = closedData(entry, ["kind", "scope", "topicId", "label"]);
    const { kind, scope, topicId, label } = request;
    if (!(topicId === null || uuid(topicId)) ||
        !(label === null || (typeof label === "string" && label.length <= 80 && compassLabel(label))) ||
        !(kind === "stop_questions" ? scope === null && topicId === null && label === null
          : kind === "not_now" ? scope === null && (topicId === null) !== (label === null)
          : kind === "non_use" ? (scope === "material" || scope === "topic") && label !== null && (topicId === null || scope === "topic")
          : kind === "non_use_pending" && scope === null && topicId === null && label !== null)) throw new Error(FAILURE);
    return Object.freeze({ kind, scope, topicId, label });
  });
  if (outstanding.filter(request => request.kind === "stop_questions").length > 1) throw new Error(FAILURE);
  const notes = dataArray(evidence.notes, 256).map(entry => {
    const note = closedData(entry, ["id", "version", "whoseWords", "highlight", "state", "notImportant", "sourceMessageIds"]);
    const sources = dataArray(note.sourceMessageIds, 16);
    if (!uuid(note.id) || ids.has(note.id) || typeof note.version !== "number" || !Number.isSafeInteger(note.version) ||
        note.version < 1 || note.version > 2_147_483_647 ||
        (note.whoseWords !== "explorer_words" && note.whoseWords !== "virtual_guide_reading") ||
        typeof note.highlight !== "boolean" ||
        (note.state !== "current" && note.state !== "retired" && note.state !== "out_of_date") ||
        typeof note.notImportant !== "boolean" || sources.length < 1 || !sources.every(uuid) ||
        new Set(sources).size !== sources.length) throw new Error(FAILURE);
    ids.add(note.id);
    return Object.freeze({ id: note.id, version: note.version, whoseWords: note.whoseWords, highlight: note.highlight,
      state: note.state, notImportant: note.notImportant, sourceMessageIds: Object.freeze(sources as string[]) });
  });
  let previous = 0;
  const stops = dataArray(evidence.stops, 256).map(entry => {
    const stop = closedData(entry, ["ref", "id", "kind", "scope", "topicId", "label", "candidates", "setDownLocalDate"]);
    const number = typeof stop.ref === "string" ? Number(MEMORY_STOP_REFERENCE.exec(stop.ref)?.[1] ?? 0) : 0;
    if (stop.kind === "not_now" ? !(stop.setDownLocalDate === null || memoryLocalDate(stop.setDownLocalDate))
      : stop.setDownLocalDate !== null) throw new Error(FAILURE);
    // Stops come by their fixed number, ascending; a number is never reused. Fix round: a fourth kind, the
    // conversation-long stop of questions.
    if (number <= previous || !uuid(stop.id) || ids.has(stop.id) ||
        (stop.kind !== "not_now" && stop.kind !== "non_use" && stop.kind !== "non_use_pending" && stop.kind !== "stop_questions") ||
        !(stop.scope === null || stop.scope === "material" || stop.scope === "topic") ||
        !(stop.topicId === null || uuid(stop.topicId))) throw new Error(FAILURE);
    // A question stop has nothing but its number. Otherwise only a "not now" on a Compass topic has no label; every
    // other stop keeps its whole stored label.
    if (stop.kind === "stop_questions" ? stop.scope !== null || stop.topicId !== null || stop.label !== null
      : stop.label === null ? stop.kind !== "not_now" || stop.topicId === null
      : !(typeof stop.label === "string" && stop.label.length <= 80 && compassLabel(stop.label))) throw new Error(FAILURE);
    // Candidates (fix round): a list of at most three exactly for a pending clarification, null for every other kind.
    let candidates: readonly Readonly<{ id: string; sourceMessageIds: readonly string[] }>[] | null = null;
    if (stop.kind === "non_use_pending") {
      const chosen = new Set<string>();
      candidates = Object.freeze(dataArray(stop.candidates, 3).map(item => {
        const candidate = closedData(item, ["id", "sourceMessageIds"]);
        const sources = dataArray(candidate.sourceMessageIds, 16);
        if (!uuid(candidate.id) || chosen.has(candidate.id) || candidate.id === stop.id || sources.length < 1 ||
            !sources.every(uuid) || new Set(sources).size !== sources.length) throw new Error(FAILURE);
        chosen.add(candidate.id);
        return Object.freeze({ id: candidate.id, sourceMessageIds: Object.freeze(sources as string[]) });
      }));
    } else if (stop.candidates !== null) throw new Error(FAILURE);
    previous = number; ids.add(stop.id);
    return Object.freeze({ ref: stop.ref as string, id: stop.id, kind: stop.kind, scope: stop.scope,
      topicId: stop.topicId, label: stop.label, candidates, setDownLocalDate: stop.setDownLocalDate });
  });
  if (stops.filter(stop => stop.kind === "stop_questions").length > 1) throw new Error(FAILURE);
  let question = null;
  if (evidence.question !== null) {
    const asked = closedData(evidence.question, ["id", "kind", "stopRef", "noteId"]);
    if (!uuid(asked.id) || ids.has(asked.id) ||
        (asked.kind !== "clarify_non_use" && asked.kind !== "remember_again" && asked.kind !== "importance" && asked.kind !== "reading") ||
        !(asked.stopRef === null || (typeof asked.stopRef === "string" && MEMORY_STOP_REFERENCE.test(asked.stopRef))) ||
        !(asked.noteId === null || uuid(asked.noteId))) throw new Error(FAILURE);
    question = Object.freeze({ id: asked.id, kind: asked.kind, stopRef: asked.stopRef, noteId: asked.noteId });
  }
  return Object.freeze({ notes: Object.freeze(notes), stops: Object.freeze(stops), question, outstanding: Object.freeze(outstanding) });
}
function mappedTopics(value: unknown) {
  const identities = new Set<string>();
  return Object.freeze(dataArray(value, 3).map(entry => {
    const topic = closedData(entry, ["topicId", "label", "supports", "ready"]);
    if (!(topic.topicId === null || uuid(topic.topicId)) || !compassLabel(topic.label) ||
        typeof topic.ready !== "boolean") throw new Error(FAILURE);
    const identity = topic.topicId ?? "new:" + topic.label;
    if (identities.has(identity)) throw new Error(FAILURE);
    identities.add(identity);
    const refs = new Set<string>(), messages = new Set<string>();
    const supports = dataArray(topic.supports, 3).map(value => {
      const support = closedData(value, ["ref", "messageId"]);
      if (typeof support.ref !== "string" || !/^(now|h(?:[0-9]|1[0-9]|2[0-3]))$/.test(support.ref) ||
          refs.has(support.ref) || !uuid(support.messageId) || messages.has(support.messageId)) throw new Error(FAILURE);
      refs.add(support.ref); messages.add(support.messageId);
      return Object.freeze({ ref: support.ref, messageId: support.messageId });
    });
    if (topic.topicId === null && supports.length === 0) throw new Error(FAILURE);
    return Object.freeze({ topicId: topic.topicId, label: topic.label, ready: topic.ready, supports: Object.freeze(supports) });
  }));
}
// Memory step 2: the closed shape of the settlement's memory argument (INTERFACE_SPEC section 2). Ids were resolved
// by the application from the authorized context; this boundary only refuses a value that is not exactly that shape.
function memoryText(value: unknown, maximum: number, singleLine: boolean): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= maximum && value === value.trim() &&
    !/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u200b-\u200d\u202a-\u202e\u2060\u2066-\u2069\ufeff]/u.test(value) &&
    !(singleLine && /[\n\u2028\u2029]/u.test(value)) &&
    !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(value);
}
function memorySources(value: unknown) {
  const messages = new Set<string>();
  const sources = dataArray(value, 3).map(entry => {
    const source = closedData(entry, ["messageId", "quote"]);
    if (!uuid(source.messageId) || messages.has(source.messageId) ||
        !(source.quote === null || memoryText(source.quote, 400, false))) throw new Error(FAILURE);
    messages.add(source.messageId);
    return Object.freeze({ messageId: source.messageId, quote: source.quote as string | null });
  });
  if (sources.length === 0) throw new Error(FAILURE);
  return Object.freeze(sources);
}
const MEMORY_WORDS: readonly unknown[] = Object.freeze(["explorer_words", "virtual_guide_reading"]);
const MEMORY_SCOPES: readonly unknown[] = Object.freeze(["material", "topic"]);
const MEMORY_QUESTIONS: readonly unknown[] = Object.freeze(["clarify_non_use", "remember_again", "importance", "reading"]);
const MEMORY_ANSWERS: readonly unknown[] = Object.freeze(["confirm", "withdraw", "yes", "no", "agreed", "put_differently", "declined"]);
const MEMORY_STOPS: readonly unknown[] = Object.freeze(["non_use", "non_use_unclear", "not_now", "stop_questions"]);
const MEMORY_STOPS_CEILING = 16_384;
function mappedMemory(value: unknown) {
  const memory = closedData(value, ["version", "notes", "changes"]);
  if (memory.version !== "explorer-memory-reply.v1") throw new Error(FAILURE);
  const notes = dataArray(memory.notes, 3).map(entry => {
    const note = closedData(entry, ["text", "whoseWords", "highlight", "sources", "compassTopicId"]);
    if (!memoryText(note.text, 400, false) || !MEMORY_WORDS.includes(note.whoseWords) || typeof note.highlight !== "boolean" ||
        !(note.compassTopicId === null || uuid(note.compassTopicId))) throw new Error(FAILURE);
    return Object.freeze({ text: note.text, whoseWords: note.whoseWords, highlight: note.highlight,
      sources: memorySources(note.sources), compassTopicId: note.compassTopicId });
  });
  // Round 4: every stop the model returned is passed on, so a value is never refused for its number of stops; the
  // database records up to three and treats the rest as unresolved. Other changes: still at most three.
  // Round 5: no limit of 32. The ceiling below is only a stated bound for the list: the size limit of the model's
  // whole answer (262,144 bytes) allows about 10,400 of the shortest stop, so the mapper can never reach it.
  const entries = dataArray(memory.changes, MEMORY_STOPS_CEILING + 3);
  const stopCount = entries.filter(entry => object(entry) && MEMORY_STOPS.includes(Object.getOwnPropertyDescriptor(entry, "kind")?.value)).length;
  if (stopCount > MEMORY_STOPS_CEILING || entries.length - stopCount > 3 || (notes.length === 0 && entries.length === 0)) throw new Error(FAILURE);
  const changes = entries.map(entry => {
    if (!object(entry)) throw new Error(FAILURE);
    const kind: unknown = Object.getOwnPropertyDescriptor(entry, "kind")?.value;
    if (kind === "correct") {
      const change = closedData(entry, ["kind", "pointId", "expectedVersion", "text", "whoseWords", "highlight", "sources"]);
      if (!uuid(change.pointId) || typeof change.expectedVersion !== "number" || !Number.isSafeInteger(change.expectedVersion) ||
          change.expectedVersion < 1 || change.expectedVersion > 2_147_483_647 || !memoryText(change.text, 400, false) ||
          !MEMORY_WORDS.includes(change.whoseWords) || typeof change.highlight !== "boolean") throw new Error(FAILURE);
      return Object.freeze({ kind, pointId: change.pointId, expectedVersion: change.expectedVersion, text: change.text,
        whoseWords: change.whoseWords, highlight: change.highlight, sources: memorySources(change.sources) });
    }
    if (kind === "retire" || kind === "not_important") {
      const change = closedData(entry, ["kind", "pointId", "sourceMessageId"]);
      if (!uuid(change.pointId) || !uuid(change.sourceMessageId)) throw new Error(FAILURE);
      return Object.freeze({ kind, pointId: change.pointId, sourceMessageId: change.sourceMessageId });
    }
    if (kind === "dated_note") {
      const change = closedData(entry, ["kind", "pointId", "text", "sourceMessageId"]);
      if (!uuid(change.pointId) || !memoryText(change.text, 400, false) || !uuid(change.sourceMessageId)) throw new Error(FAILURE);
      return Object.freeze({ kind, pointId: change.pointId, text: change.text, sourceMessageId: change.sourceMessageId });
    }
    if (kind === "non_use") {
      const change = closedData(entry, ["kind", "scope", "pointId", "compassTopicId", "label", "sourceMessageId"]);
      // Material carries no topic id and a topic carries no note id (the database's rule).
      if (!MEMORY_SCOPES.includes(change.scope) || !(change.pointId === null || uuid(change.pointId)) ||
          !(change.compassTopicId === null || uuid(change.compassTopicId)) ||
          (change.scope === "material" ? change.compassTopicId !== null : change.pointId !== null) ||
          !memoryText(change.label, 80, true) ||
          !uuid(change.sourceMessageId)) throw new Error(FAILURE);
      return Object.freeze({ kind, scope: change.scope, pointId: change.pointId, compassTopicId: change.compassTopicId,
        label: change.label, sourceMessageId: change.sourceMessageId });
    }
    if (kind === "non_use_unclear") {
      const change = closedData(entry, ["kind", "pointIds", "label", "sourceMessageId"]);
      const pointIds = dataArray(change.pointIds, 3);
      if (!pointIds.every(uuid) || new Set(pointIds).size !== pointIds.length || !memoryText(change.label, 80, true) ||
          !uuid(change.sourceMessageId)) throw new Error(FAILURE);
      return Object.freeze({ kind, pointIds: Object.freeze(pointIds as string[]), label: change.label,
        sourceMessageId: change.sourceMessageId });
    }
    if (kind === "not_now") {
      const change = closedData(entry, ["kind", "compassTopicId", "label", "sourceMessageId"]);
      // A supplied Compass topic adds no text; any other topic carries its recognition label.
      if ((change.compassTopicId === null ? !memoryText(change.label, 80, true)
        : !uuid(change.compassTopicId) || change.label !== null) || !uuid(change.sourceMessageId)) throw new Error(FAILURE);
      return Object.freeze({ kind, compassTopicId: change.compassTopicId, label: change.label,
        sourceMessageId: change.sourceMessageId });
    }
    if (kind === "stop_questions") {
      // Fix round: "stop asking me things like that", for the rest of the conversation.
      const change = closedData(entry, ["kind", "sourceMessageId"]);
      if (!uuid(change.sourceMessageId)) throw new Error(FAILURE);
      return Object.freeze({ kind, sourceMessageId: change.sourceMessageId });
    }
    if (kind === "asked") {
      // stopIndex: the 0-based position among this value's changes of a stop kind, wherever the stop stands.
      const change = closedData(entry, ["kind", "question", "stopId", "stopIndex", "pointId"]);
      const aboutStop = change.question === "clarify_non_use" || change.question === "remember_again";
      if (!MEMORY_QUESTIONS.includes(change.question) || !(change.stopId === null || uuid(change.stopId)) ||
          !(change.stopIndex === null || (typeof change.stopIndex === "number" && Number.isSafeInteger(change.stopIndex) &&
            change.stopIndex >= 0 && change.stopIndex < stopCount)) ||
          !(change.pointId === null || uuid(change.pointId)) ||
          (aboutStop ? change.pointId !== null || (change.stopId === null) === (change.stopIndex === null)
            : change.pointId === null || change.stopId !== null || change.stopIndex !== null)) throw new Error(FAILURE);
      return Object.freeze({ kind, question: change.question, stopId: change.stopId, stopIndex: change.stopIndex,
        pointId: change.pointId });
    }
    if (kind === "answer") {
      // Fix round: a confirming answer names its target. pointIds (material only; null means every candidate of the
      // pending stop) and compassTopicId (topic only) are null on every other answer.
      const change = closedData(entry, ["kind", "questionId", "value", "scope", "label", "pointIds", "compassTopicId", "sourceMessageId"]);
      if (!uuid(change.questionId) || !MEMORY_ANSWERS.includes(change.value) || !uuid(change.sourceMessageId) ||
          (change.value === "confirm" ? !MEMORY_SCOPES.includes(change.scope) || !(change.label === null || memoryText(change.label, 80, true))
            : change.scope !== null || change.label !== null || change.pointIds !== null || change.compassTopicId !== null)) throw new Error(FAILURE);
      let pointIds: readonly string[] | null = null;
      if (change.pointIds !== null) {
        const chosen = dataArray(change.pointIds, 3);
        if (change.scope !== "material" || chosen.length < 1 || !chosen.every(uuid) || new Set(chosen).size !== chosen.length) throw new Error(FAILURE);
        pointIds = Object.freeze(chosen as string[]);
      }
      if (change.compassTopicId !== null && (change.scope !== "topic" || !uuid(change.compassTopicId))) throw new Error(FAILURE);
      return Object.freeze({ kind, questionId: change.questionId, value: change.value, scope: change.scope,
        label: change.label, pointIds, compassTopicId: change.compassTopicId, sourceMessageId: change.sourceMessageId });
    }
    throw new Error(FAILURE);
  });
  return Object.freeze({ version: "explorer-memory-reply.v1" as const, notes: Object.freeze(notes), changes: Object.freeze(changes) });
}
// Every database state row carries the three offer keys and, inside a forming Waypoint, its typed-answer eligibility
// (migration 20261116000000_explorer_waypoint_offers.sql), as it carries compassMode and turnedDownLimitReached. The
// contract parser stays lenient for in-memory fixtures; this boundary is not.
function offerStateComplete(state: object): boolean {
  const value = (name: string): unknown => Object.getOwnPropertyDescriptor(state, name)?.value;
  const draft = parseExplorerConversationWaypointDraft(value("waypointDraft"));
  return draft !== undefined && (draft === null || typeof draft.typedAnswerEligible === "boolean") &&
    Object.hasOwn(state, "waypointOffer") && parseExplorerConversationWaypointOffer(value("waypointOffer")) !== undefined &&
    Object.hasOwn(state, "waypointOfferDrop") && parseExplorerConversationWaypointOfferDrop(value("waypointOfferDrop")) !== undefined &&
    Array.isArray(value("reachedOfferedWaypointIds"));
}
function parameters(input: object, expected: readonly string[], optional: readonly string[] = []): Readonly<Record<string, unknown>> {
  if (!object(input)) throw new Error(FAILURE);
  const supplied = optional.filter(key => Object.hasOwn(input, key));
  if (Reflect.ownKeys(input).length !== expected.length + supplied.length) throw new Error(FAILURE);
  const copied: Record<string, unknown> = {};
  for (const key of [...expected, ...supplied]) {
    const property = Object.getOwnPropertyDescriptor(input, key);
    if (!property?.enumerable || !("value" in property)) throw new Error(FAILURE);
    const value: unknown = property.value;
    if (key === "p_compass_topics" && value !== null) { copied[key] = mappedTopics(value); continue; }
    // Memory step 2: the dedicated closed shape check. Without it the object would reach the generic branch below,
    // which refuses every object, and each settlement that carries memory would throw.
    if (key === "p_memory" && value !== null) { copied[key] = mappedMemory(value); continue; }
    if (key === "p_time_zone" && !(typeof value === "string" && value.length >= 1 && value.length <= 64 &&
      /^[A-Za-z0-9_+\-/]+$/.test(value))) throw new Error(FAILURE);
    if (key === "p_utc_offset_minutes" && !(typeof value === "number" && Number.isSafeInteger(value) &&
      value >= -840 && value <= 840)) throw new Error(FAILURE);
    if (key === "p_failure_reason" && value !== null && !["deadline", "transport_failed", "invalid_response",
      "delivery_canceled_before_dispatch", "dispatch_not_admitted", "trusted_render_unavailable", "memory_refused"].includes(value as string)) throw new Error(FAILURE);
    if (key === "p_reply_choice" && typeof value !== "boolean") throw new Error(FAILURE);
    if (key === "p_offset" && !(typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 2147483627)) throw new Error(FAILURE);
    if (key === "p_waypoint_response" && value !== null) {
      if (!object(value) || Reflect.ownKeys(value).length !== 2) throw new Error(FAILURE);
      const draft = Object.getOwnPropertyDescriptor(value, "draftId");
      const response = Object.getOwnPropertyDescriptor(value, "response");
      if (!draft?.enumerable || !("value" in draft) || typeof draft.value !== "string" || draft.value.length !== 36 ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(draft.value) ||
          !response?.enumerable || !("value" in response) || !["right", "close", "not_it"].includes(response.value)) throw new Error(FAILURE);
      copied[key] = Object.freeze({ draftId: draft.value, response: response.value }); continue;
    }
    if (key === "p_offer_id" && !uuid(value)) throw new Error(FAILURE);
    if (key === "p_waypoint_offer_response" && value !== null) {
      if (!object(value) || Reflect.ownKeys(value).length !== 2) throw new Error(FAILURE);
      const offer = Object.getOwnPropertyDescriptor(value, "offerId");
      const response = Object.getOwnPropertyDescriptor(value, "response");
      if (!offer?.enumerable || !("value" in offer) || !uuid(offer.value) ||
          !response?.enumerable || !("value" in response) || !["right", "close", "not_it"].includes(response.value)) throw new Error(FAILURE);
      copied[key] = Object.freeze({ offerId: offer.value, response: response.value }); continue;
    }
    if (key === "p_waypoint_offer_drop" && value !== null) {
      // The application can report only that an offer could not be read; every other refusal is the database's.
      if (!object(value) || Reflect.ownKeys(value).length !== 2) throw new Error(FAILURE);
      const kind = Object.getOwnPropertyDescriptor(value, "kind");
      const reason = Object.getOwnPropertyDescriptor(value, "reason");
      if (!kind?.enumerable || !("value" in kind) || !(kind.value === null || OFFER_KINDS.includes(kind.value)) ||
          !reason?.enumerable || !("value" in reason) || reason.value !== "invalid") throw new Error(FAILURE);
      copied[key] = Object.freeze({ kind: kind.value, reason: "invalid" }); continue;
    }
    if (key === "p_waypoint_offer" && value !== null) {
      if (!object(value)) throw new Error(FAILURE);
      const kind = Object.getOwnPropertyDescriptor(value, "kind");
      if (!kind?.enumerable || !("value" in kind) || !OFFER_KINDS.includes(kind.value)) throw new Error(FAILURE);
      const names = kind.value === "reached" ? ["waypointId", "evidence"]
        : ["waypointId", "title", "destination", "whyItMatters", "arrivalSignal"];
      if (Reflect.ownKeys(value).length !== names.length + 1) throw new Error(FAILURE);
      const offer: Record<string, string> = { kind: kind.value };
      for (const name of names) {
        const field = Object.getOwnPropertyDescriptor(value, name);
        if (!field?.enumerable || !("value" in field) || typeof field.value !== "string") throw new Error(FAILURE);
        if (name === "waypointId" ? !uuid(field.value) : (!field.value.trim() || field.value !== field.value.trim() ||
            field.value.length > 1_000 ||
            /[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200d\u202a-\u202e\u2060\u2066-\u2069\ufeff]/u.test(field.value) ||
            /[\uD800-\uDFFF]/u.test(field.value))) throw new Error(FAILURE);
        offer[name] = field.value;
      }
      copied[key] = Object.freeze(offer); continue;
    }
    if (key === "p_waypoint_suggestion" && value !== null) {
      if (!object(value) || Reflect.ownKeys(value).length !== 4) throw new Error(FAILURE);
      const suggestion: Record<string, string> = {};
      for (const name of ["title", "destination", "whyItMatters", "arrivalSignal"]) {
        const field = Object.getOwnPropertyDescriptor(value, name);
        if (!field?.enumerable || !("value" in field) || typeof field.value !== "string" || !field.value.trim() ||
            field.value !== field.value.trim() || field.value.length > 1_000 ||
            /[\u0000-\u0009\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200d\u202a-\u202e\u2060\u2066-\u2069\ufeff]/u.test(field.value) ||
            /[\uD800-\uDFFF]/u.test(field.value)) throw new Error(FAILURE);
        suggestion[name] = field.value;
      }
      copied[key] = Object.freeze(suggestion); continue;
    }
    if (key === "p_response" && !["right", "close", "not_it"].includes(value as string)) throw new Error(FAILURE);
    if ((key === "p_items" || key === "p_member_item_ids" || key === "p_answers") && !Array.isArray(value)) throw new Error(FAILURE);
    if (key === "p_compass_responses" && value !== null) {
      if (!Array.isArray(value) || types.isProxy(value) || Object.getPrototypeOf(value) !== Array.prototype ||
          value.length < 1 || value.length > 3 || Reflect.ownKeys(value).length !== value.length + 1) throw new Error(FAILURE);
      const responses: Readonly<{ pointId: string; response: string }>[] = [];
      const seen = new Set<string>();
      for (let index = 0; index < value.length; index++) {
        const entry = Object.getOwnPropertyDescriptor(value, String(index));
        if (!entry?.enumerable || !("value" in entry) || !object(entry.value) || Reflect.ownKeys(entry.value).length !== 2) throw new Error(FAILURE);
        const point = Object.getOwnPropertyDescriptor(entry.value, "pointId");
        const response = Object.getOwnPropertyDescriptor(entry.value, "response");
        if (!point?.enumerable || !("value" in point) || typeof point.value !== "string" || point.value.length !== 36 ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(point.value) || seen.has(point.value) ||
            !response?.enumerable || !("value" in response) || !["right", "close", "not_it"].includes(response.value)) throw new Error(FAILURE);
        seen.add(point.value);
        responses.push(Object.freeze({ pointId: point.value, response: response.value }));
      }
      copied[key] = Object.freeze(responses); continue;
    }
    if (key === "p_compass_suggestions" && value !== null) {
      if (!Array.isArray(value) || types.isProxy(value) || Object.getPrototypeOf(value) !== Array.prototype ||
          value.length < 1 || value.length > 3 || Reflect.ownKeys(value).length !== value.length + 1) throw new Error(FAILURE);
      const suggestions: Readonly<{ label: string; pointId?: string }>[] = [];
      for (let index = 0; index < value.length; index++) {
        const entry = Object.getOwnPropertyDescriptor(value, String(index));
        if (!entry?.enumerable || !("value" in entry) || !object(entry.value)) throw new Error(FAILURE);
        const item = entry.value;
        const hasPoint = Object.hasOwn(item, "pointId");
        if (Reflect.ownKeys(item).length !== (hasPoint ? 2 : 1)) throw new Error(FAILURE);
        const labelField = Object.getOwnPropertyDescriptor(item, "label");
        if (!labelField?.enumerable || !("value" in labelField) || typeof labelField.value !== "string") throw new Error(FAILURE);
        const label = labelField.value;
        if (!label.trim() || label !== label.trim() || label.length > 160 ||
            /[\u0000-\u001f\u007f-\u009f\u200b-\u200d\u2028-\u202e\u2060\u2066-\u2069\ufeff]/u.test(label) ||
            /[\uD800-\uDFFF]/u.test(label)) throw new Error(FAILURE);
        let pointId: string | undefined;
        if (hasPoint) {
          const field = Object.getOwnPropertyDescriptor(item, "pointId");
          if (!field?.enumerable || !("value" in field) || typeof field.value !== "string" || field.value.length !== 36 ||
              !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(field.value)) throw new Error(FAILURE);
          pointId = field.value;
        }
        suggestions.push(Object.freeze({ label, ...(pointId === undefined ? {} : { pointId }) }));
      }
      copied[key] = Object.freeze(suggestions); continue;
    }
    if (key === "p_choices" && value !== null) {
      if (!Array.isArray(value) || types.isProxy(value) || Object.getPrototypeOf(value) !== Array.prototype ||
          value.length < 1 || value.length > 3 || Reflect.ownKeys(value).length !== value.length + 1) throw new Error(FAILURE);
      const choices: Readonly<{ label: string }>[] = [];
      for (let index = 0; index < value.length; index++) {
        const entry = Object.getOwnPropertyDescriptor(value, String(index));
        if (!entry?.enumerable || !("value" in entry) || !object(entry.value) || Reflect.ownKeys(entry.value).length !== 1) throw new Error(FAILURE);
        const field = Object.getOwnPropertyDescriptor(entry.value, "label");
        if (!field?.enumerable || !("value" in field) || typeof field.value !== "string") throw new Error(FAILURE);
        const label = field.value;
        if (!label || label !== label.trim() || [...label].length > 40 ||
            /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/u.test(label) ||
            /[\uD800-\uDFFF]/u.test(label)) throw new Error(FAILURE);
        choices.push(Object.freeze({ label }));
      }
      copied[key] = Object.freeze(choices); continue;
    }
    if (Array.isArray(value)) {
      if (key === "p_answers") {
        if (types.isProxy(value) || Object.getPrototypeOf(value) !== Array.prototype || value.length > 3 ||
            Reflect.ownKeys(value).length !== value.length + 1) throw new Error(FAILURE);
        const safe: Record<string, unknown>[] = [];
        for (let index = 0; index < value.length; index++) {
          const entry = Object.getOwnPropertyDescriptor(value, String(index));
          if (!entry?.enumerable || !("value" in entry) || !object(entry.value) || Reflect.ownKeys(entry.value).length !== 2) throw new Error(FAILURE);
          const copied: Record<string, unknown> = {};
          for (const name of ["component", "answer"]) {
            const field = Object.getOwnPropertyDescriptor(entry.value, name);
            if (!field?.enumerable || !("value" in field)) throw new Error(FAILURE);
            copied[name] = field.value;
          }
          safe.push(copied);
        }
        const answers = parseExplorerWaypointClarificationAnswers(safe);
        if (answers === null) throw new Error(FAILURE);
        copied[key] = answers; continue;
      }
      if (key === "p_items") {
        if (types.isProxy(value) || Object.getPrototypeOf(value) !== Array.prototype ||
            value.length > EXPLORER_CONVERSATION_LIMITS.compassItems || Reflect.ownKeys(value).length !== value.length + 1) throw new Error(FAILURE);
        const items: Record<string, unknown>[] = [];
        for (let index = 0; index < value.length; index += 1) {
          const descriptor = Object.getOwnPropertyDescriptor(value, String(index));
          if (!descriptor?.enumerable || !("value" in descriptor) || !object(descriptor.value) ||
              Reflect.ownKeys(descriptor.value).length !== 3) throw new Error(FAILURE);
          const item: Record<string, unknown> = {};
          for (const name of ["compassItemId", "anchor", "emphasis"]) {
            const field = Object.getOwnPropertyDescriptor(descriptor.value, name);
            if (!field?.enumerable || !("value" in field)) throw new Error(FAILURE);
            item[name] = field.value;
          }
          if (typeof item.compassItemId !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(item.compassItemId) ||
              !(item.anchor === null || EXPLORER_COMPASS_ANCHORS.includes(item.anchor as typeof EXPLORER_COMPASS_ANCHORS[number])) ||
              (item.emphasis !== 1 && item.emphasis !== 2 && item.emphasis !== 3)) throw new Error(FAILURE);
          items.push(Object.freeze(item));
        }
        copied[key] = Object.freeze(items);
        continue;
      }
      if ((key !== "p_context_source_ids" && key !== "p_member_item_ids") || types.isProxy(value) || Object.getPrototypeOf(value) !== Array.prototype ||
        // Memory step 2: a Send may list up to 600 sources (the database's bound; it was 256 here).
        value.length < 1 || value.length > (key === "p_member_item_ids" ? EXPLORER_CONVERSATION_LIMITS.compassItems : 600) ||
        Reflect.ownKeys(value).length !== value.length + 1) throw new Error(FAILURE);
      const identifiers: string[] = [];
      for (let index = 0; index < value.length; index += 1) {
        const entry = Object.getOwnPropertyDescriptor(value, String(index));
        if (!entry?.enumerable || !("value" in entry) || typeof entry.value !== "string" ||
          !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(entry.value)) throw new Error(FAILURE);
        identifiers.push(entry.value);
      }
      if (key === "p_member_item_ids" && new Set(identifiers).size !== identifiers.length) throw new Error(FAILURE);
      copied[key] = Object.freeze(identifiers);
    } else {
      if (value !== null && typeof value !== "string" && typeof value !== "boolean" &&
        !(typeof value === "number" && Number.isSafeInteger(value))) throw new Error(FAILURE);
      if (typeof value === "string" && Buffer.byteLength(value, "utf8") > 524288) throw new Error(FAILURE);
      copied[key] = value;
    }
  }
  return Object.freeze(copied);
}

// Exact ports include bounded owner-private history and post-End closure.
// There is no generic select/RPC/credential capability and no route is added here.
export function createExplorerPrivateConversationRepository(client: SupabaseClient): ExplorerPrivateConversationRepository {
  async function call(port: keyof typeof PORTS, input: object): Promise<ExplorerPrivateRpcRow> {
    try {
      const spec = PORTS[port]; const copied = parameters(input, spec.parameters,
        port === "settle" ? SETTLE_OPTIONAL : port === "prepare" ? PREPARE_OPTIONAL : []);
      // Memory rides only on a completed, saved, ordinary reply to a classification_and_reply request.
      if (port === "settle" && (copied.p_memory ?? null) !== null && (copied.p_status !== "completed" ||
          copied.p_reply_kind !== "ordinary" || copied.p_request_mode !== "classification_and_reply" ||
          copied.p_delivery_interested !== true)) throw new Error(FAILURE);
      // One decision table upstream (the composition): at most one typed answer, no new offer beside a typed answer,
      // and at most one of a forming Waypoint suggestion, an offer and a dropped-offer fact.
      if (port === "settle") {
        const offer = copied.p_waypoint_offer ?? null, answer = copied.p_waypoint_offer_response ?? null;
        const drop = copied.p_waypoint_offer_drop ?? null;
        if ((offer !== null && (drop !== null || copied.p_waypoint_suggestion !== null)) ||
            (drop !== null && copied.p_waypoint_suggestion !== null) ||
            ((offer !== null || drop !== null) && (answer !== null || copied.p_waypoint_response !== null)) ||
            (answer !== null && (copied.p_waypoint_response !== null || copied.p_waypoint_suggestion !== null))) throw new Error(FAILURE);
      }
      if (port === "settle" && copied.p_failure_reason !== null &&
          (copied.p_reply_kind !== "none" || (copied.p_model_level !== null &&
            copied.p_failure_reason !== "invalid_response" && copied.p_failure_reason !== "trusted_render_unavailable" &&
            copied.p_failure_reason !== "memory_refused"))) throw new Error(FAILURE);
      // The closing write's reason is accepted only in the shape the database accepts it (the input check of the
      // saving step in migration 20261204000000_explorer_memory_refused_reason.sql: "memory_refused" only with
      // status completed), so any other shape is refused here, before any call to the database.
      if (port === "settle" && copied.p_failure_reason === "memory_refused" && copied.p_status !== "completed") throw new Error(FAILURE);
      if (port === "closeEndedWaypoint" &&
          (!(copied.p_kind === "reach_waypoint" || copied.p_kind === "release_waypoint") ||
           (copied.p_kind === "release_waypoint" ? copied.p_reached_evidence !== null :
             typeof copied.p_reached_evidence !== "string" || !copied.p_reached_evidence.trim() ||
             copied.p_reached_evidence.length > EXPLORER_CONVERSATION_LIMITS.waypointCharacters))) throw new Error(FAILURE);
      // A client timeout is only an abort REQUEST. Unknown acknowledgement does
      // not establish rollback/remote stop or authorize an automatic repost.
      const { data, error } = await client.rpc(spec.name, copied).abortSignal(AbortSignal.timeout(10_000));
      if (error?.code === "P0001") {
        if (/^solmind_(?:explorer_conversation|explorer_private|methodology)_(?:denied|invalid_input)$/.test(error.message)) return Object.freeze({ outcome: "denied" });
        if (/^solmind_(?:explorer_conversation|explorer_private|methodology)_(?:operation_conflict|evidence_conflict)$/.test(error.message)) return Object.freeze({ outcome: "operation_conflict" });
        // stop_ceiling enforces memory's stop limits. Apart from that limit and statement cancellation, any
        // failure to save a waiting stop raises outstanding_unsaved. Paul accepted closing the turn even for a
        // lock timeout or deadlock.
        // The database raised, so that saving step saved nothing. Reported only for a saving step that carried
        // memory; every other error stays the plain failure below.
        if (port === "settle" && Object.hasOwn(copied, "p_memory") && copied.p_memory !== null &&
            /^solmind_explorer_memory_(?:stop_ceiling|outstanding_unsaved)$/.test(error.message)) return Object.freeze({ outcome: "memory_refused" });
      }
      if (error || !Array.isArray(data) || data.length !== 1 || !object(data[0])) throw new Error(FAILURE);
      const row = data[0];
      let authority = row.authority_context;
      if (port === "read" && authority != null) {
        if (!object(authority)) throw new Error(FAILURE);
        const evidence = Object.getOwnPropertyDescriptor(authority, "compassEvidence");
        if (!evidence?.enumerable || !("value" in evidence)) throw new Error(FAILURE);
        const copiedAuthority: Record<string, unknown> = {};
        for (const key of Reflect.ownKeys(authority)) {
          if (typeof key !== "string") throw new Error(FAILURE);
          const property = Object.getOwnPropertyDescriptor(authority, key);
          if (!property?.enumerable || !("value" in property)) throw new Error(FAILURE);
          copiedAuthority[key] = property.value;
        }
        // Memory step 2: memoryEvidence beside compassEvidence (present whenever a conversation exists). null is
        // accepted and means no memory section; a malformed value is refused like malformed Compass evidence.
        let memory: Record<string, unknown> = {};
        if (Object.hasOwn(copiedAuthority, "memoryEvidence")) {
          memory = { memoryEvidence: memoryEvidence(copiedAuthority.memoryEvidence) };
        }
        authority = Object.freeze({ ...copiedAuthority, compassEvidence: compassEvidence(evidence.value), ...memory });
      }
      if (row.conversation_state != null && (!object(row.conversation_state) ||
          !["legacy", "automatic"].includes(Object.getOwnPropertyDescriptor(row.conversation_state, "compassMode")?.value) ||
          !Array.isArray(Object.getOwnPropertyDescriptor(row.conversation_state, "compassChanges")?.value) ||
          typeof Object.getOwnPropertyDescriptor(row.conversation_state, "turnedDownLimitReached")?.value !== "boolean" ||
          parseExplorerWaypointCapacity(Object.getOwnPropertyDescriptor(row.conversation_state, "waypointCapacity")?.value) === null ||
          !offerStateComplete(row.conversation_state))) throw new Error(FAILURE);
      if (Object.keys(row).length !== spec.columns.length || !spec.columns.every((column) => Object.hasOwn(row, column)) ||
        typeof row.outcome !== "string" || !OUTCOMES[port].includes(row.outcome) ||
        (Object.hasOwn(row, "dispatch_permitted") && typeof row.dispatch_permitted !== "boolean") ||
        (Object.hasOwn(row, "saved_reply") && typeof row.saved_reply !== "boolean") ||
        // A pause row names a closed kind, and its two flags are booleans that can be true only with a pause.
        (port === "pause" && (!NOTICE_KINDS.includes(row.notice_kind) || typeof row.crisis !== "boolean" ||
          typeof row.adults_only !== "boolean" || (row.notice_kind === null && (row.crisis || row.adults_only))))) throw new Error(FAILURE);
      let operationResult: ExplorerWaypointOfferOperationResult | null = null;
      if (Object.hasOwn(row, "operation_result")) {
        // The answer's own stored result, present exactly when the command was applied or replayed, and for this
        // offer and this answer.
        if (row.outcome === "ok" || row.outcome === "exact_replay") {
          const stored = parseExplorerWaypointOfferOperationResult(row.operation_result);
          if (stored === null || stored.offerId !== copied.p_offer_id || stored.response !== copied.p_response) throw new Error(FAILURE);
          operationResult = stored;
        } else if (row.operation_result !== null) throw new Error(FAILURE);
      }
      if (Object.hasOwn(row, "waypoint_page")) {
        if (row.waypoint_page === null) {
          if (row.outcome === "ok" || row.outcome === "exact_replay") throw new Error(FAILURE);
        } else {
          const page = parseExplorerWaypointPage(row.waypoint_page);
          const kind = port === "readWaypointHeads" ? "current_heads" : port === "readWaypointHistory" ? "history" : "closure";
          if (!page || page.kind !== kind || (port === "readWaypointHistory" &&
              page.items.some(item => item.conversationId !== copied.p_conversation_id)) ||
              (port === "closeEndedWaypoint" && page.items[0].id !== copied.p_waypoint_id) ||
              (page.hasMore && page.nextOffset !== (copied.p_offset as number) + page.limit)) throw new Error(FAILURE);
          if (port === "closeEndedWaypoint") {
            const closed = page.items[0];
            if (copied.p_kind === "reach_waypoint"
              ? closed.status !== "reached" || closed.reachedEvidence !== copied.p_reached_evidence
              : closed.status !== "chosen" || closed.release?.operationId !== copied.p_operation_id) throw new Error(FAILURE);
          }
          return Object.freeze({ ...row, waypoint_page: page }) as ExplorerPrivateRpcRow;
        }
      }
      return Object.freeze({ ...row, ...(Object.hasOwn(row, "operation_result") ? { operation_result: operationResult } : {}),
        ...(Object.hasOwn(row, "authority_context") ? { authority_context: authority } : {}), ...(row.conversation_state == null ? {} : {
        conversation_state: Object.freeze({ ...row.conversation_state as object,
          waypointCapacity: parseExplorerWaypointCapacity((row.conversation_state as Record<string, unknown>).waypointCapacity) }),
      }) }) as ExplorerPrivateRpcRow;
    } catch { throw new Error(FAILURE); }
  }
  return Object.freeze({
    read: async (actor, operation) => {
      const row = await call("read", { p_actor_user_account_id: actor.accountId, p_user_session_id: actor.applicationSessionId,
        p_conversation_id: null, p_operation_id: operation?.operationId ?? null, p_command_fingerprint: operation?.fingerprint ?? null });
      return Object.freeze({ ...row, conversation_state: row.conversation_state ?? null });
    },
    ensure: (input) => call("ensure", input), observe: (input) => call("observe", input), prepare: (input) => call("prepare", input),
    settle: (input) => call("settle", input), mutate: (input) => call("mutate", input),
    respondCompassSuggestion: (input) => call("respondCompassSuggestion", input),
    respondWaypointDraft: (input) => call("respondWaypointDraft", input),
    respondWaypointOffer: (input) => call("respondWaypointOffer", input),
    readWaypointHeads: (input) => call("readWaypointHeads", input),
    readWaypointHistory: (input) => call("readWaypointHistory", input),
    closeEndedWaypoint: (input) => call("closeEndedWaypoint", input),
    arrange: (input) => call("arrange", input), category: (input) => call("category", input), release: (input) => call("release", input), waypointRevision: (input) => call("waypointRevision", input), end: (input) => call("end", input), review: (input) => call("review", input),
    pause: async (actor) => await call("pause", { p_actor_user_account_id: actor.accountId, p_user_session_id: actor.applicationSessionId }) as ExplorerPrivatePauseRow,
  });
}
