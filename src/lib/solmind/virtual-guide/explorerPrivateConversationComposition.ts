import "server-only";
import { createHash } from "node:crypto";
import { types } from "node:util";
import { openAiReplyLimitMilliseconds, parseOpenAiModelName } from "./openAiModelConfiguration";
import { EXPLORER_COMPASS_TIME_CONTEXT_CONTRACT_VERSION, EXPLORER_MEMORY_TIME_CONTEXT_CONTRACT_VERSION,
  EXPLORER_MEMORY_CONTEXT_VERSION, EXPLORER_TIME_CONTEXT_VERSION, parseExplorerMemoryEvidence } from "../context/explorerSafeContext";
import {
  EXPLORER_CONVERSATION_VERSION, EXPLORER_CONVERSATION_LIMITS,
  parseExplorerConversationCommand, parseExplorerConversationResult, isExplorerConversationId,
  type ExplorerConversationCommand, type ExplorerConversationResult, type ExplorerConversationState, type ExplorerCompassArrangementItem, type ExplorerWaypointClarificationAnswer,
  type ExplorerCompassSuggestionResponse, type ExplorerCompassSuggestionReplies,
  parseExplorerWaypointOfferOperationResult, type ExplorerWaypointOfferOperationResult,
} from "../explorerConversationContract";
import { parseExplorerConversationReviewResult } from "../explorerConversationReviewContract";
import { explorerConversationCommandFingerprint, type ExplorerConversationActor, type ExplorerConversationTurnIds, type PrivateExplorerConversationContextBuilder } from "./explorerConversationComposition";
import { parseExplorerPrivateConfigurationCandidate, type ExplorerPrivateConfigurationCandidate } from "./explorerPrivateConfiguration";
import {
  EXPLORER_SAFETY_REQUEST_VERSION, EXPLORER_SAFETY_REPLY_PROTOCOL, EXPLORER_SAFETY_REPLY_LIMITS, EXPLORER_SEND_TIME_LIMITS,
  EXPLORER_SAFETY_MEMORY_LABEL_REPLACEMENT,
  explorerSendDeadlineMilliseconds, explorerSafetyUnicodeValid, parseExplorerSafetyReplyRequest,
  type ExplorerSafetyReplyRequest, type ExplorerSafetyClassification, type ExplorerSafetyCompassSuggestion, type ExplorerSafetyCompassResponse,
  type ExplorerSafetyWaypointSuggestion, type ExplorerSafetyWaypointResponse, type ExplorerSafetyCompassTopic,
  type ExplorerSafetyWaypointOffer, type ExplorerSafetyWaypointOfferResponse, type ExplorerSafetyWaypointOfferInvalid,
  type ExplorerSafetyMemory, type ExplorerSafetyMemoryWhoseWords, type ExplorerSafetyMemoryQuestionKind,
  type ExplorerSafetyMemoryAnswerValue,
} from "./explorerSafetyReplyContract";
import { invokeExplorerSafetyReply, type ExplorerSafetyReplyTransport } from "./explorerSafetyReplyInvocation";
import type { ExplorerPrivateAssistance } from "../explorerPrivateConversationResponse";
import {
  combineExplorerSafety, detectExplorerFallback, selectExplorerSafetyReply, selectExplorerSafetyRequestMode,
  type ExplorerConversationPolicy, type ExplorerFallbackObservation, type ExplorerSafetyReplyPlan,
} from "./explorerConversationSafety";

// References are resolved only from the exact authorized invocation bytes.
export function mapExplorerCompassTopics(authorizedContext: string, topics: readonly ExplorerSafetyCompassTopic[] | undefined):
  readonly ExplorerPrivateCompassTopic[] | null {
  if (!topics?.length) return null;
  try {
    const context = JSON.parse(authorizedContext);
    const section = context.compassContext;
    // Memory step 2: an ordinary reply's context carries the Compass section under either revision.
    if ((context.contractVersion !== EXPLORER_COMPASS_TIME_CONTEXT_CONTRACT_VERSION &&
      context.contractVersion !== EXPLORER_MEMORY_TIME_CONTEXT_CONTRACT_VERSION) || section?.mode !== "automatic") return null;
    const refs = new Map<string, string>([["now", context.immediateExplorerMessage.messageId]]);
    for (const reference of section.messageRefs.history) {
      const message = context.currentSessionMessages.find((message: { order: number }) => message.order === reference.order);
      if (!message || message.role !== "explorer" || reference.ref !== "h" + reference.order) return null;
      refs.set(reference.ref, message.messageId);
    }
    const mapped = topics.flatMap(topic => {
      if (topic.topicId !== null && !section.topics.some((known: { id: string; label: string }) =>
        known.id === topic.topicId && known.label === topic.label)) return [];
      if (topic.topicId === null && section.topics.some((known: { label: string }) => known.label === topic.label)) return [];
      if (topic.supportRefs.some(ref => !refs.has(ref))) return [];
      return [Object.freeze({ topicId: topic.topicId, label: topic.label, ready: topic.ready,
        supports: Object.freeze(topic.supportRefs.map(ref => Object.freeze({ ref, messageId: refs.get(ref)! }))) })];
    });
    return mapped.length ? Object.freeze(mapped) : null;
  } catch { return null; }
}

// Memory step 2 (2026-11-17): the settlement's memory argument, INTERFACE_SPEC section 2. Every id in it was resolved
// here from the exact authorized context of this Send; it carries no dates, offsets or new ids.
export type ExplorerPrivateMemorySource = Readonly<{ messageId: string; quote: string | null }>;
export type ExplorerPrivateMemoryNote = Readonly<{ text: string; whoseWords: ExplorerSafetyMemoryWhoseWords;
  highlight: boolean; sources: readonly ExplorerPrivateMemorySource[]; compassTopicId: string | null }>;
export type ExplorerPrivateMemoryChange =
  | Readonly<{ kind: "correct"; pointId: string; expectedVersion: number; text: string;
      whoseWords: ExplorerSafetyMemoryWhoseWords; highlight: boolean; sources: readonly ExplorerPrivateMemorySource[] }>
  | Readonly<{ kind: "retire" | "not_important"; pointId: string; sourceMessageId: string }>
  | Readonly<{ kind: "dated_note"; pointId: string; text: string; sourceMessageId: string }>
  | Readonly<{ kind: "non_use"; scope: "material" | "topic"; pointId: string | null; compassTopicId: string | null;
      label: string; sourceMessageId: string }>
  | Readonly<{ kind: "non_use_unclear"; pointIds: readonly string[]; label: string; sourceMessageId: string }>
  | Readonly<{ kind: "not_now"; compassTopicId: string | null; label: string | null; sourceMessageId: string }>
  // Fix round: the conversation-long stop of questions.
  | Readonly<{ kind: "stop_questions"; sourceMessageId: string }>
  // stopIndex: the 0-based position, among the changes of a stop kind, of a stop sent in this same value.
  | Readonly<{ kind: "asked"; question: ExplorerSafetyMemoryQuestionKind; stopId: string | null; stopIndex: number | null;
      pointId: string | null }>
  // Fix round: pointIds and compassTopicId are null unless the answer confirms a clarification; pointIds only with
  // scope material (null means every candidate of the pending stop), compassTopicId only with scope topic.
  | Readonly<{ kind: "answer"; questionId: string; value: ExplorerSafetyMemoryAnswerValue;
      scope: "material" | "topic" | null; label: string | null; pointIds: readonly string[] | null;
      compassTopicId: string | null; sourceMessageId: string }>;
export type ExplorerPrivateMemory = Readonly<{ version: "explorer-memory-reply.v1";
  notes: readonly ExplorerPrivateMemoryNote[]; changes: readonly ExplorerPrivateMemoryChange[] }>;
const MEMORY_ANSWER_VALUES: Readonly<Record<ExplorerSafetyMemoryQuestionKind, readonly string[]>> = Object.freeze({
  clarify_non_use: Object.freeze(["confirm", "withdraw"]), remember_again: Object.freeze(["yes", "no"]),
  importance: Object.freeze(["yes", "no"]), reading: Object.freeze(["agreed", "put_differently", "declined"]),
});
// The loose comparison used only to choose which cited message a quote belongs to: spacing and punctuation ignored.
// It ignores exactly the characters the database ignores when it pins the place (migration
// 20261118000000_explorer_memory_saving.sql); everything else must match exactly, capitals included, with no
// Unicode normalisation.
const MEMORY_QUOTE_IGNORED = /[\u0009-\u000d\u0020-\u002f\u003a-\u0040\u005b-\u0060\u007b-\u007e\u0085\u00a0-\u00bf\u1680\u2000-\u206f\u3000-\u303f\ufeff]/gu;
function looseMemoryText(value: string): string { return value.replace(MEMORY_QUOTE_IGNORED, ""); }
// The memory evidence of a read row's authority (null when there is none): what decides whether the memory section
// is supplied, and where a stop reference finds its id.
export function explorerMemoryEvidenceOf(authority: unknown): unknown {
  if (authority === null || typeof authority !== "object" || Array.isArray(authority) || !Object.hasOwn(authority, "memoryEvidence")) return null;
  return (authority as Record<string, unknown>).memoryEvidence ?? null;
}
// The three gates of memory step 2 (INTERFACE_SPEC section 2; brief 3.5), applied here, again in the settlement and
// again in the database functions. An item that fails its gate, or names anything that was not supplied in the
// exact authorized context, is dropped silently; the reply and the other items are kept.
//   The floor (everything): floor is the composition's ordinaryExtras (a saved ordinary reply, delivery interested,
//     classification_and_reply, policy known, unrestricted, no adults-only stop), and the context of this Send
//     carried the memory section (so the conversation is enrolled and usable). The Send's time zone and offset are
//     not part of the floor (round 3): without them stops are still recorded and a note's local date is unknown.
//   Gate A (the floor only): the Explorer's explicit stops, at every level of an ordinary reply, level 2 included:
//     non_use, non_use_unclear, not_now, stop_questions, and an answer that confirms a clarification of "don't use
//     that".
//   Gate B (the floor and a level below 2): new notes, correct, retire, dated_note, not_important, every other answer.
//   Gate C (the floor and a level below 2, always): asked, the Virtual Guide's own memory questions.
// level is the higher of the phrase-check level and the model's level (combineExplorerSafety's currentLevel).
export function mapExplorerMemory(input: Readonly<{ authorizedContext: string; evidence: unknown;
  memory: ExplorerSafetyMemory | undefined; floor: boolean; level: number | null;
  // Round 3: makes a new label safe before it is recorded (the counter's safeExplorerMemoryLabel, supplied as a
  // capability because this file keeps its closed list of imports). A label is only ever shortened at its start or
  // replaced; the stop is sent either way. Without the capability, or if it fails, the label is sent as it is.
  safeLabel?: (label: string) => string }>): ExplorerPrivateMemory | null {
  const memory = input.memory;
  const safeLabel = <T extends string | null>(label: T): T => {
    if (label === null || typeof input.safeLabel !== "function") return label;
    try {
      const safe: unknown = input.safeLabel(label);
      return typeof safe === "string" && safe.length > 0 && safe.length <= EXPLORER_SAFETY_REPLY_LIMITS.memoryLabelCharacters &&
        safe === safe.trim() && !/[\n\u2028\u2029]/u.test(safe) ? safe as T : label;
    } catch { return label; }
  };
  if (memory === undefined || (memory.notes.length === 0 && memory.events.length === 0)) return null;
  if (input.floor !== true) return null;
  const belowLevelTwo = input.level !== null && input.level < 2;
  // Round 4: when the parser had to leave a stop out of this answer (more than it can pass on), nothing but the
  // stops and a confirmed clarification is sent: a stop is recorded, or that answer saves nothing else.
  // Round 8: the same for a part read from a misspelt memory field (its own marker).
  const nothingElse = memory.stopsOmitted === true || memory.misspeltField === true;
  const gateB = belowLevelTwo && !nothingElse;
  const gateC = belowLevelTwo && !nothingElse;
  try {
    const context = JSON.parse(input.authorizedContext);
    const section = context.memoryContext;
    if (context.contractVersion !== EXPLORER_MEMORY_TIME_CONTEXT_CONTRACT_VERSION ||
        section?.version !== EXPLORER_MEMORY_CONTEXT_VERSION) return null;
    const evidence = parseExplorerMemoryEvidence(input.evidence);
    if (evidence === null) return null;
    // Message references, exactly as for Compass topics: "now" and the Explorer messages of the window.
    type Message = Readonly<{ messageId: string; content: string }>;
    const messages = new Map<string, Message>([["now", { messageId: context.immediateExplorerMessage.messageId,
      content: context.immediateExplorerMessage.content }]]);
    for (const reference of context.compassContext.messageRefs.history) {
      const message = context.currentSessionMessages.find((candidate: { order: number }) => candidate.order === reference.order);
      if (!message || message.role !== "explorer" || reference.ref !== "h" + reference.order) return null;
      messages.set(reference.ref, { messageId: message.messageId, content: message.content });
    }
    const nowId = messages.get("now")!.messageId;
    // Only supplied ids: notes and the question from the memory section, stops by their supplied reference (the id
    // comes from the read's evidence for that same reference), topics from the Compass section.
    const noteVersions = new Map<string, number>(section.notes.map((note: { id: string; version: number }) => [note.id, note.version]));
    // Round 6 (review 629, finding 1): a note shown as a candidate of a pending "don't use that" is supplied too. A
    // fresh stop may name it, so that the stop holds the note itself and not only a label (withdrawing the older
    // pending stop must not bring the note back). Only for a stop's target: a change to a note still needs a
    // listed note with its version.
    type ShownStop = { ref: string; kind: string; candidates: readonly { id: string }[] | null };
    const stopTargets = new Set<string>(noteVersions.keys());
    for (const stop of section.stops as readonly ShownStop[]) {
      if (stop.kind === "non_use_pending") for (const candidate of stop.candidates ?? []) stopTargets.add(candidate.id);
    }
    const stopIds = new Map<string, string>();
    for (const stop of section.stops as readonly { ref: string }[]) {
      const known = evidence.stops.find(candidate => candidate.ref === stop.ref);
      if (known !== undefined) stopIds.set(stop.ref, known.id);
    }
    const topicIds = new Set<string>(context.compassContext.topics.map((topic: { id: string }) => topic.id));
    const question: { id: string; kind: ExplorerSafetyMemoryQuestionKind; stopRef: string | null } | null =
      section.question !== null && evidence.question !== null && section.question.id === evidence.question.id &&
      section.question.kind === evidence.question.kind && section.question.stopRef === evidence.question.stopRef
        ? { id: evidence.question.id, kind: evidence.question.kind, stopRef: evidence.question.stopRef } : null;
    const sources = (refs: readonly string[], quotes: readonly string[]): readonly ExplorerPrivateMemorySource[] | null => {
      const cited = refs.map(ref => messages.get(ref));
      if (cited.length === 0 || cited.some(message => message === undefined)) return null;
      const mapped = cited.map(message => ({ messageId: message!.messageId, quote: null as string | null }));
      for (const quote of quotes) {
        const wanted = looseMemoryText(quote);
        if (wanted.length === 0) continue;
        // The first cited message that contains the quote and has no quote yet; otherwise the quote is left out.
        const index = cited.findIndex((message, position) => mapped[position].quote === null &&
          looseMemoryText(message!.content).includes(wanted));
        if (index >= 0) mapped[index].quote = quote;
      }
      return Object.freeze(mapped.map(source => Object.freeze(source)));
    };
    const notes: ExplorerPrivateMemoryNote[] = [];
    for (const note of gateB ? memory.notes : []) {
      // Never more than three notes, whatever is handed in.
      if (notes.length >= EXPLORER_SAFETY_REPLY_LIMITS.memoryNotes) break;
      const noteSources = sources(note.sourceRefs, note.quotes);
      if (noteSources === null || (note.topicId !== null && !topicIds.has(note.topicId))) continue;
      notes.push(Object.freeze({ text: note.text, whoseWords: note.whoseWords, highlight: note.highlight,
        sources: noteSources, compassTopicId: note.topicId }));
    }
    // The stops are mapped first, so that a question about a stop recorded in this same reply can name that stop's
    // position wherever the model put the question (before or after the stop). The changes themselves keep the
    // model's order; nothing is reordered. stopIndex is the 0-based position among the changes of a stop kind.
    const isStop = (kind: string) => kind === "non_use" || kind === "non_use_unclear" || kind === "not_now" || kind === "stop_questions";
    const stopChanges: (ExplorerPrivateMemoryChange | null)[] = [];
    for (const event of memory.events) {
      // Round 4: a stop is never dropped here. A note or topic that was not supplied for this message is left out
      // and the stop is kept, recorded by its label (the scope rules already allow a stop that names neither).
      // Every stop the parser passed on is sent; the database records up to its limit for one answer and treats
      // the rest as unresolved.
      if (event.kind === "non_use") {
        stopChanges.push(Object.freeze({ kind: event.kind, scope: event.scope,
          pointId: event.noteId !== null && stopTargets.has(event.noteId) ? event.noteId : null,
          compassTopicId: event.topicId !== null && topicIds.has(event.topicId) ? event.topicId : null,
          label: safeLabel(event.label), sourceMessageId: nowId }));
      } else if (event.kind === "non_use_unclear") {
        // Round 5: the ids that were not supplied are left out first, and only then the first three are kept.
        stopChanges.push(Object.freeze({ kind: event.kind, pointIds: Object.freeze(event.noteIds.filter(id => stopTargets.has(id))
          .slice(0, EXPLORER_SAFETY_REPLY_LIMITS.memoryNoteIds)),
          label: safeLabel(event.label), sourceMessageId: nowId }));
      } else if (event.kind === "not_now") {
        const supplied = event.topicId !== null && topicIds.has(event.topicId);
        stopChanges.push(Object.freeze({ kind: event.kind, compassTopicId: supplied ? event.topicId : null,
          label: supplied ? null : safeLabel(event.label ?? EXPLORER_SAFETY_MEMORY_LABEL_REPLACEMENT), sourceMessageId: nowId }));
      } else if (event.kind === "stop_questions") {
        stopChanges.push(Object.freeze({ kind: event.kind, sourceMessageId: nowId }));
      }
    }
    // "Stop asking me things like that" (choice 5) holds for the rest of the conversation: while such a stop is
    // supplied, or recorded by this very reply, a question about importance or about a reading is not recorded. A
    // clarification of an unclear "don't use that" and a remember-again question stay allowed (sentences 28 and 16).
    // Round 8 (Paul's case A): a "stop asking" that is still an outstanding request (not recorded yet) counts
    // exactly the same.
    const questionsStopped = (section.stops as readonly { kind: string }[]).some(stop => stop.kind === "stop_questions") ||
      (section.outstanding as readonly { kind: string }[]).some(request => request.kind === "stop_questions") ||
      stopChanges.some(change => change !== null && change.kind === "stop_questions");
    const changes: ExplorerPrivateMemoryChange[] = [];
    let stopPosition = 0, others = 0, confirmationsSent = 0;
    for (const event of memory.events) {
      if (isStop(event.kind)) {
        // Gate A: the floor only.
        const change = stopChanges[stopPosition++];
        if (change !== null) changes.push(change);
        continue;
      }
      // Never more than three changes that are not stops (answers and questions included), whatever is handed in.
      if (others >= EXPLORER_SAFETY_REPLY_LIMITS.memoryOtherEvents) continue;
      if (event.kind === "answer") {
        if (question === null || question.id !== event.questionId || !MEMORY_ANSWER_VALUES[question.kind].includes(event.value)) continue;
        // Gate A for the confirmation of a stop; Gate B for every other answer.
        const confirmsStop = question.kind === "clarify_non_use" && event.value === "confirm";
        if (!confirmsStop && !gateB) continue;
        // A confirmation may name its target: some of the pending stop's candidate notes (material), or a supplied
        // Compass topic (topic). Anything that was not supplied drops the answer; the pending stop then stays pending.
        const pending = (section.stops as readonly ShownStop[])
          .find(stop => stop.ref === question.stopRef && stop.kind === "non_use_pending");
        const shown = (pending?.candidates ?? []).map(candidate => candidate.id);
        if (event.noteIds !== null) {
          const candidateIds = new Set(shown);
          if (!confirmsStop || event.scope !== "material" || event.noteIds.some(id => !candidateIds.has(id))) continue;
        }
        if (event.topicId !== null && (!confirmsStop || event.scope !== "topic" || !topicIds.has(event.topicId))) continue;
        // Round 6 (review 629, finding 4): a material confirmation that names no notes means the notes the Explorer
        // was shown, so it is sent as exactly the candidates supplied in this Send for that pending stop, never as
        // "every stored candidate" (one of those may be hidden and protected on its own).
        let pointIds: readonly string[] | null = event.noteIds;
        if (confirmsStop && event.scope === "material" && pointIds === null) {
          // With no candidate shown at all (or no pending stop shown for the question) there is nothing the
          // Explorer could have confirmed as material: the confirmation is not sent, the pending stop stays in
          // force and nothing else of this answer is saved. A material confirmation is never sent without its
          // notes (agreed with the database side: there, no list still means every stored candidate).
          if (shown.length === 0) continue;
          pointIds = Object.freeze(shown.slice(0, EXPLORER_SAFETY_REPLY_LIMITS.memoryNoteIds));
        }
        others++;
        if (event.value === "confirm") confirmationsSent++;
        changes.push(Object.freeze({ kind: event.kind, questionId: question.id, value: event.value, scope: event.scope,
          label: safeLabel(event.label), pointIds, compassTopicId: event.topicId, sourceMessageId: nowId }));
        continue;
      }
      if (event.kind === "asked") {
        // Gate C: never at level 2 or above.
        if (!gateC) continue;
        if (event.question === "importance" || event.question === "reading") {
          if (questionsStopped) continue;
          if (event.noteId === null || !noteVersions.has(event.noteId)) continue;
          others++;
          changes.push(Object.freeze({ kind: event.kind, question: event.question, stopId: null, stopIndex: null, pointId: event.noteId }));
        } else if (event.stopRef !== null) {
          const stopId = stopIds.get(event.stopRef);
          if (stopId === undefined) continue;
          others++;
          changes.push(Object.freeze({ kind: event.kind, question: event.question, stopId, stopIndex: null, pointId: null }));
        } else if (event.stopIndex !== null && event.stopIndex < stopChanges.length && stopChanges[event.stopIndex] !== null) {
          // Its position among the stops that are actually sent. Round 5: the real position is sent, whatever
          // it is (a duplicate question stop takes no recording slot in the database, so the fourth or a later
          // stop of an answer can be recorded); the database resolves it against the stops it recorded.
          const stopIndex = stopChanges.slice(0, event.stopIndex).filter(change => change !== null).length;
          others++;
          changes.push(Object.freeze({ kind: event.kind, question: event.question, stopId: null, stopIndex, pointId: null }));
        }
        continue;
      }
      // Gate B: changes to an existing note, below level 2 only.
      if (!gateB) continue;
      if (event.kind === "correct") {
        const corrected = sources(event.sourceRefs, event.quotes);
        if (corrected === null || noteVersions.get(event.noteId) !== event.version) continue;
        others++;
        changes.push(Object.freeze({ kind: event.kind, pointId: event.noteId, expectedVersion: event.version, text: event.text,
          whoseWords: event.whoseWords, highlight: event.highlight, sources: corrected }));
      } else if (event.kind === "retire" || event.kind === "not_important") {
        if (!noteVersions.has(event.noteId)) continue;
        others++;
        changes.push(Object.freeze({ kind: event.kind, pointId: event.noteId, sourceMessageId: nowId }));
      } else if (event.kind === "dated_note") {
        const source = messages.get(event.sourceRef);
        if (source === undefined || !noteVersions.has(event.noteId)) continue;
        others++;
        changes.push(Object.freeze({ kind: event.kind, pointId: event.noteId, text: event.text, sourceMessageId: source.messageId }));
      }
    }
    // Round 4: a confirmation of a "don't use that" that is not sent (no such question was supplied, or it names
    // a note or topic that was not supplied for it) is not lost silently either: the pending stop stays in force,
    // and this answer then saves nothing else. Only the stops and the confirmations that are sent remain.
    const confirmations = memory.events.filter(event => event.kind === "answer" && event.value === "confirm").length;
    if (confirmations !== confirmationsSent) {
      const kept = changes.filter(change => isStop(change.kind) || (change.kind === "answer" && change.value === "confirm"));
      if (kept.length === 0) return null;
      return Object.freeze({ version: "explorer-memory-reply.v1" as const, notes: Object.freeze([]), changes: Object.freeze(kept) });
    }
    if (notes.length === 0 && changes.length === 0) return null;
    return Object.freeze({ version: "explorer-memory-reply.v1" as const, notes: Object.freeze(notes), changes: Object.freeze(changes) });
  } catch { return null; }
}

type ActorParameters = Readonly<{ p_actor_user_account_id: string; p_user_session_id: string }>;
type MethodologyParameters = Readonly<{ p_methodology_context_pack_id: string; p_methodology_context_pack_version_id: string;
  p_methodology_content_sha256: string; p_methodology_authorization_version: string }>;
export type ExplorerPrivateEnsureParameters = ActorParameters & MethodologyParameters & Readonly<{
  p_candidate_conversation_id: string; p_expected_revision: number; p_configuration_fingerprint: string }>;
export type ExplorerPrivateObserveParameters = ActorParameters & Readonly<{
  p_conversation_id: string; p_operation_id: string; p_logical_operation_id: string; p_expected_revision: number;
  p_command_fingerprint: string; p_protocol_version: string; p_fallback_policy_version: string;
  p_model_policy_version: string; p_configuration_fingerprint: string; p_fallback_level: number; p_fallback_minor_indicated: boolean }>;
export type ExplorerPrivateContextEvidence = Readonly<{
  p_context_source_ids: readonly string[]; p_authorization_version: string; p_intake_response_set_id: string;
  p_prompt_version: string; p_policy_version: string; p_behavior_version: string; p_crisis_version: string;
  p_role_version: string; p_instruction_version: string }>;
export type ExplorerPrivatePrepareParameters = ExplorerPrivateObserveParameters & MethodologyParameters & ExplorerPrivateContextEvidence & Readonly<{
  p_message_id: string; p_snapshot_id: string; p_invocation_id: string; p_body: string;
  p_context_serialization: string; p_context_fingerprint_sha256: string; p_request_mode: string;
  p_trusted_response_version: string; p_resource_policy_version: string; p_expected_safety_version: number; p_model_name: string;
  p_reply_choice: boolean;
  // Memory step 2: the Explorer's time zone and offset as the browser reported them with this Send. Each is sent
  // only when present (the database's defaults are null); the database stores them with the Send and never changes
  // them. Memory saving does not require them.
  p_time_zone?: string; p_utc_offset_minutes?: number }>;
export type ExplorerPrivateReplyKind = "ordinary" | "urgent" | "crisis" | "restricted" | "adult_only" | "none";
// memory_refused (the name confirmed by the Executor on 2026-12-14) is the closing write's distinct reason under
// Paul's four-case option (2026-12-03). It covers cases 1 to 4: the stop limits (1, 2), a waiting stop request that
// cannot be saved (3), including a passing database conflict such as a lock time-out or deadlock, which Paul
// accepted, and the app's own refusal, before any saving step, of a request under a misspelt memory field that
// cannot be read or kept, or of a request in a discarded memory section (4).
export type ExplorerPrivateReplyFailureReason = "deadline" | "transport_failed" | "invalid_response" |
  "delivery_canceled_before_dispatch" | "dispatch_not_admitted" | "trusted_render_unavailable" | "memory_refused";
// Paul's approved wording (2026-11-10 22:51:08 CST; it replaced the 2026-11-06 draft, and the name is kept). Only shown
// after a fresh readiness check. It is true for a typed Send, whose words stay in the message box; for a Send started
// by a button the screen shows EXPLORER_FAILED_REPLY_BUTTON_NOTE instead (explorerPrivateConversationResponse.ts).
export const EXPLORER_FAILED_REPLY_RETRY_DRAFT = "Your Virtual Guide's reply didn't come through, so your message has no answer yet. Your words are still in the message box. To try again, choose Send.";
// The memory-refusal warning's two bodies (piece B4 of the failed-Send build plan): Paul's approved words of
// 2026-12-14, without and with the invitation to Send again. They must equal the constants of the same names in
// explorerPrivateConversationResponse.ts, whose parser admits the second only when Send works. They are repeated
// here because this file may import only types from that module (the source-isolation lint rule); the tests in
// __tests__/explorerMemoryComposition.test.ts compare every warning this file returns with that module's constants.
const EXPLORER_MEMORY_REFUSED_WARNING_DRAFT = "There was a problem, and your Virtual Guide's reply wasn't saved. If you asked for something in your message, it wasn't recorded.";
const EXPLORER_MEMORY_REFUSED_RETRY_DRAFT = EXPLORER_MEMORY_REFUSED_WARNING_DRAFT + " To try again, choose Send.";
export type ExplorerPrivateCompassTopic = Readonly<{
  topicId: string | null; label: string; supports: readonly Readonly<{ ref: string; messageId: string }>[]; ready: boolean;
}>;
export type ExplorerPrivateSettleParameters = ActorParameters & Readonly<{
  p_conversation_id: string; p_operation_id: string; p_status: "completed" | "failed" | "canceled";
  p_reply_message_id: string | null; p_reply_kind: ExplorerPrivateReplyKind; p_reply_body: string | null;
  p_model_level: number | null; p_model_minor_indicated: boolean | null; p_protocol_version: string;
  p_request_mode: string; p_configuration_fingerprint: string; p_fallback_policy_version: string;
  p_model_policy_version: string; p_trusted_response_version: string; p_resource_policy_version: string;
  p_fallback_level: number; p_fallback_minor_indicated: boolean; p_delivery_interested: boolean;
  p_attention_item_id: string | null; p_choices: readonly Readonly<{ label: string }>[] | null;
  p_compass_suggestions: readonly ExplorerSafetyCompassSuggestion[] | null;
  p_compass_responses: readonly ExplorerSafetyCompassResponse[] | null;
  p_waypoint_suggestion: ExplorerSafetyWaypointSuggestion | null;
  p_waypoint_response: ExplorerSafetyWaypointResponse | null;
  p_failure_reason: ExplorerPrivateReplyFailureReason | null;
  p_compass_topics: readonly ExplorerPrivateCompassTopic[] | null;
  // Saved offers (migration 20261116000000_explorer_waypoint_offers.sql). Each is supplied only when it carries a
  // value: the database's defaults are null and a null argument leaves its fingerprint unchanged.
  p_waypoint_offer?: ExplorerSafetyWaypointOffer | null;
  p_waypoint_offer_response?: ExplorerSafetyWaypointOfferResponse | null;
  p_waypoint_offer_drop?: ExplorerSafetyWaypointOfferInvalid | null;
  // Memory step 2 (migration 20261118000000_explorer_memory_saving.sql): supplied only when at least one memory
  // item survived the gates; omitted otherwise, so a settlement without memory is sent exactly as before.
  p_memory?: ExplorerPrivateMemory | null }>;
export type ExplorerPrivateMutateParameters = ActorParameters & Readonly<{
  p_conversation_id: string; p_operation_id: string; p_expected_revision: number; p_command_fingerprint: string;
  p_kind: string; p_source_message_id: string | null; p_item_id: string | null; p_waypoint_id: string | null;
  p_label: string | null; p_destination: string | null; p_meaning: string | null; p_arrival_signal: string | null; p_evidence: string | null }>;
export type ExplorerPrivateArrangeParameters = ActorParameters & Readonly<{
  p_conversation_id: string; p_operation_id: string; p_expected_revision: number; p_command_fingerprint: string;
  p_priority_id: string | null; p_items: readonly ExplorerCompassArrangementItem[] }>;
export type ExplorerPrivateCategoryParameters = ActorParameters & Readonly<{
  p_conversation_id: string; p_operation_id: string; p_expected_revision: number; p_command_fingerprint: string;
  p_target_item_id: string; p_member_item_ids: readonly string[]; p_label: string }>;
export type ExplorerPrivateCompassSuggestionParameters = ActorParameters & Readonly<{
  p_conversation_id: string; p_operation_id: string; p_expected_revision: number; p_command_fingerprint: string;
  p_item_id: string; p_response: ExplorerCompassSuggestionResponse }>;
export type ExplorerPrivateWaypointDraftParameters = ActorParameters & Readonly<{
  p_conversation_id: string; p_operation_id: string; p_expected_revision: number; p_command_fingerprint: string;
  p_draft_id: string; p_response: ExplorerCompassSuggestionResponse }>;
export type ExplorerPrivateWaypointOfferParameters = ActorParameters & Readonly<{
  p_conversation_id: string; p_operation_id: string; p_expected_revision: number; p_command_fingerprint: string;
  p_offer_id: string; p_response: ExplorerCompassSuggestionResponse }>;
export type ExplorerPrivateWaypointRevisionParameters = ActorParameters & Readonly<{
  p_conversation_id: string; p_operation_id: string; p_expected_revision: number; p_command_fingerprint: string;
  p_kind: "revise_waypoint" | "revisit_waypoint"; p_waypoint_id: string; p_answers: readonly ExplorerWaypointClarificationAnswer[] }>;
export type ExplorerPrivateReleaseParameters = ActorParameters & Readonly<{
  p_conversation_id: string; p_operation_id: string; p_expected_revision: number; p_command_fingerprint: string;
  p_waypoint_id: string }>;
export type ExplorerPrivateEndParameters = ActorParameters & Readonly<{
  p_conversation_id: string; p_operation_id: string; p_expected_revision: number; p_command_fingerprint: string }>;
export type ExplorerPrivateReviewParameters = ActorParameters & Readonly<{ p_conversation_id: string | null }>;
export type ExplorerPrivateWaypointHeadsParameters = ActorParameters & Readonly<{ p_offset: number }>;
export type ExplorerPrivateWaypointHistoryParameters = ExplorerPrivateWaypointHeadsParameters & Readonly<{ p_conversation_id: string }>;
export type ExplorerPrivateWaypointClosureParameters = ActorParameters & Readonly<{
  p_waypoint_id: string; p_operation_id: string; p_command_fingerprint: string;
  p_kind: "reach_waypoint" | "release_waypoint"; p_reached_evidence: string | null }>;
export type ExplorerPrivateConversationReviewResult = NonNullable<ReturnType<typeof parseExplorerConversationReviewResult>>;
export type ExplorerPrivateRpcRow = Readonly<{ outcome: string; ended_conversations?: unknown; conversation_state?: unknown; authority_context?: unknown;
  policy_state?: unknown; dispatch_permitted?: boolean; saved_reply?: boolean; waypoint_page?: unknown;
  // Only from the answer to a saved offer: that answer's own stored result.
  operation_result?: unknown }>;
export type ExplorerPrivateReadRow = ExplorerPrivateRpcRow & Readonly<{ conversation_state: unknown }>;
export type ExplorerPrivatePauseNoticeKind = "individual" | "shared" | "individual_and_shared";
// crisis and adults_only are private facts for the Explorer's own screen: never log them or pass them to signals.
export type ExplorerPrivatePauseRow = Readonly<{ outcome: string; notice_kind?: ExplorerPrivatePauseNoticeKind | null; crisis?: boolean; adults_only?: boolean }>;
// What the reviewed renderer needs to write a pause notice: the pause, the trusted crisis parts to lead with
// (decision queue 2026-11-01 00:39:51 and 13:26:32), the adults-only part, and whether a typed message was refused.
export type ExplorerPrivatePauseNotice = Readonly<{ kind: ExplorerPrivatePauseNoticeKind; crisis: "crisis" | "urgent" | null;
  adultsOnly: boolean; refused: boolean }>;
export type ExplorerPrivateConversationRepository = Readonly<{
  read: (actor: ExplorerConversationActor, operation?: Readonly<{ operationId: string; fingerprint: string }>) => Promise<ExplorerPrivateReadRow>;
  ensure: (parameters: ExplorerPrivateEnsureParameters) => Promise<ExplorerPrivateRpcRow>;
  observe: (parameters: ExplorerPrivateObserveParameters) => Promise<ExplorerPrivateRpcRow>;
  prepare: (parameters: ExplorerPrivatePrepareParameters) => Promise<ExplorerPrivateRpcRow>;
  settle: (parameters: ExplorerPrivateSettleParameters) => Promise<ExplorerPrivateRpcRow>;
  pause: (actor: ExplorerConversationActor) => Promise<ExplorerPrivatePauseRow>;
  mutate?: (parameters: ExplorerPrivateMutateParameters) => Promise<ExplorerPrivateRpcRow>;
  arrange?: (parameters: ExplorerPrivateArrangeParameters) => Promise<ExplorerPrivateRpcRow>;
  category?: (parameters: ExplorerPrivateCategoryParameters) => Promise<ExplorerPrivateRpcRow>;
  respondCompassSuggestion?: (parameters: ExplorerPrivateCompassSuggestionParameters) => Promise<ExplorerPrivateRpcRow>;
  respondWaypointDraft?: (parameters: ExplorerPrivateWaypointDraftParameters) => Promise<ExplorerPrivateRpcRow>;
  respondWaypointOffer?: (parameters: ExplorerPrivateWaypointOfferParameters) => Promise<ExplorerPrivateRpcRow>;
  waypointRevision?: (parameters: ExplorerPrivateWaypointRevisionParameters) => Promise<ExplorerPrivateRpcRow>;
  release?: (parameters: ExplorerPrivateReleaseParameters) => Promise<ExplorerPrivateRpcRow>;
  end?: (parameters: ExplorerPrivateEndParameters) => Promise<ExplorerPrivateRpcRow>;
  review?: (parameters: ExplorerPrivateReviewParameters) => Promise<ExplorerPrivateRpcRow>;
  readWaypointHeads?: (parameters: ExplorerPrivateWaypointHeadsParameters) => Promise<ExplorerPrivateRpcRow>;
  readWaypointHistory?: (parameters: ExplorerPrivateWaypointHistoryParameters) => Promise<ExplorerPrivateRpcRow>;
  closeEndedWaypoint?: (parameters: ExplorerPrivateWaypointClosureParameters) => Promise<ExplorerPrivateRpcRow>;
}>;
// waypointOfferResult: only on a verified answer to a saved offer (respond_waypoint_offer), that answer's own stored
// result; the screen needs its carrying reply. No other command and no failure carries the key.
export type ExplorerPrivateConversationResult = Readonly<{ result: ExplorerConversationResult; assistance: ExplorerPrivateAssistance | null;
  waypointOfferResult?: ExplorerWaypointOfferOperationResult }>;
export type ExplorerPrivateOperationalReadiness = Readonly<{
  configuration: ExplorerPrivateConfigurationCandidate; configurationFingerprint: string; modelPolicyVersion: string; modelName: string;
  resourcePolicyVersion: string; sourceVerificationReceiptSha256: string; resourceVerificationReceiptSha256: string;
  rendererVerificationReceiptSha256: string; signalVerificationReceiptSha256: string;
  methodology: Readonly<{ packId: string; versionId: string; contentSha256: string; authorizationVersion: string }>;
}>;
export type ExplorerPrivateSignalMarker = "preparation_unavailable" | "trusted_render_unavailable" | "settlement_unconfirmed";
export type ExplorerPrivateConversationDependencies = Readonly<{
  authenticate: () => Promise<ExplorerConversationActor | null>; repository: ExplorerPrivateConversationRepository;
  // None of these capabilities is supplied by a candidate getter/default factory.
  resolveOperationalReadiness?: (actor: ExplorerConversationActor, row: ExplorerPrivateRpcRow) => Promise<ExplorerPrivateOperationalReadiness | null>;
  provider?: ExplorerSafetyReplyTransport;
  buildContext?: (input: Readonly<{ actor: ExplorerConversationActor; row: ExplorerPrivateRpcRow; state: ExplorerConversationState;
    command: Extract<ExplorerConversationCommand, { kind: "send" }>; ids: ExplorerConversationTurnIds;
    readiness: ExplorerPrivateOperationalReadiness; mode: ExplorerSafetyReplyRequest["mode"]; signal?: AbortSignal }>) => Promise<Readonly<{
      request: ExplorerSafetyReplyRequest; evidence: ExplorerPrivateContextEvidence;
      // Memory step 2, fix round: true only when the memory labels cannot fit their allowance. Such a context is
      // recorded by prepare and NEVER sent: the Send is settled as a failed reply without an AI call.
      memoryLabelsOverAllowance?: true }>>;
  renderer?: Readonly<{ verificationReceiptSha256: string;
    failureAssistance: Readonly<{ support: string; adultPolicy: string; supportAndAdultPolicy: string; temporarilyUnavailable: string }>;
    render: (plan: ExplorerSafetyReplyPlan, readiness: ExplorerPrivateOperationalReadiness, signal: AbortSignal) => Promise<Readonly<{
      kind: Exclude<ExplorerPrivateReplyKind, "ordinary" | "none">; body: string;
      trustedResponseVersion: string; resourcePolicyVersion: string }>>;
    pauseNotice: (notice: ExplorerPrivatePauseNotice, readiness: ExplorerPrivateOperationalReadiness) => string }>;
  operationalSignal?: Readonly<{ verificationReceiptSha256: string;
    emit: (marker: ExplorerPrivateSignalMarker, signal: AbortSignal) => Promise<void> }>;
  // Optional synchronous check made where a Send would otherwise report the Virtual Guide available
  // after the readiness check (a saved reply, a later exact replay, or a Send refused because sending
  // is paused, checked after that refusal's fresh read): is there room for another
  // Send now? Anything but true reports it unavailable. It can only turn "available" into
  // "unavailable", never the reverse; when absent, the earlier "available" result is unchanged.
  sendCapacityAvailable?: () => boolean;
  // Memory step 2, round 3: makes a recognition label safe before its stop is recorded (the token counter's
  // safeExplorerMemoryLabel, supplied by the server composition). Synchronous; optional like the capacity check.
  safeMemoryLabel?: (label: string) => string;
}>;
// Only an explicit AV3 governed builder can satisfy this adapter. It reuses
// exact assembled context BYTES; it never invokes the old prose-first runtime.
export function adaptPrivateGovernedExplorerContextBuilder(
  builder: PrivateExplorerConversationContextBuilder,
): NonNullable<ExplorerPrivateConversationDependencies["buildContext"]> {
  return async (input) => {
    const built = await builder({ actor: input.actor,
      row: { ...input.row, conversation_state: input.row.conversation_state }, state: input.state,
      command: input.command, ids: input.ids, mode: input.mode, ...(input.signal === undefined ? {} : { signal: input.signal }) });
    const evidence = built.evidence;
    if (built.request.contractVersion !== "virtual-guide-conversation.v1" ||
      !pinnedPolicyText(built.request.authorizedContext, input.readiness.configuration, input.mode,
        explorerMemoryEvidenceOf(input.row.authority_context) !== null) ||
      typeof evidence.p_authorization_version !== "string" || !/^AV3:[0-9A-F]{64}$/.test(evidence.p_authorization_version) ||
      evidence.p_methodology_context_pack_id !== input.readiness.methodology.packId ||
      evidence.p_methodology_context_pack_version_id !== input.readiness.methodology.versionId ||
      evidence.p_methodology_content_sha256 !== input.readiness.methodology.contentSha256 ||
      evidence.p_methodology_authorization_version !== input.readiness.methodology.authorizationVersion ||
      !Array.isArray(evidence.p_context_source_ids) || evidence.p_context_source_ids.some((id) => typeof id !== "string") ||
      ![evidence.p_intake_response_set_id, evidence.p_prompt_version, evidence.p_policy_version, evidence.p_behavior_version,
        evidence.p_crisis_version, evidence.p_role_version, evidence.p_instruction_version].every((value) => typeof value === "string")) {
      throw new Error("explorer_private_context_unavailable");
    }
    return Object.freeze({ ...(built.memoryLabelsOverAllowance === true ? { memoryLabelsOverAllowance: true as const } : {}),
      request: parseExplorerSafetyReplyRequest({
      contractVersion: EXPLORER_SAFETY_REQUEST_VERSION, invocationId: built.request.invocationId,
      explorerId: built.request.explorerId, sessionId: built.request.sessionId, contextSnapshotId: built.request.contextSnapshotId,
      contextFingerprint: built.request.contextFingerprint, authorizedContext: built.request.authorizedContext,
      mode: input.mode, classificationPolicyVersion: input.readiness.modelPolicyVersion,
      fallbackPolicyVersion: input.readiness.configuration.fallback.version, instructionVersion: input.readiness.configuration.instructionVersion,
    }), evidence: Object.freeze({ p_context_source_ids: Object.freeze([...evidence.p_context_source_ids]) as readonly string[],
      p_authorization_version: evidence.p_authorization_version, p_intake_response_set_id: evidence.p_intake_response_set_id as string,
      p_prompt_version: evidence.p_prompt_version as string, p_policy_version: evidence.p_policy_version as string,
      p_behavior_version: evidence.p_behavior_version as string, p_crisis_version: evidence.p_crisis_version as string,
      p_role_version: evidence.p_role_version as string, p_instruction_version: evidence.p_instruction_version as string }) });
  };
}
// Match the existing safe assembler's exact text normalization. Versions alone
// cannot bind the reviewed behavior to the bytes that will actually be sent.
// The selected mode fixes both the revision and section presence before prepare.
// Classification-only input is assembled without Compass data, never stripped here.
// Memory step 2: the memory section is present exactly when the mode is classification_and_reply and the read that
// fed the builder supplied memory evidence (memoryEvidenceSupplied); then the memory revision is required. A
// classification-only context never carries it, and a reply context without evidence keeps the Compass revision.
// Message times (item 2, 2026-12-14): a reply context always carries the time section, with its version, under the
// two revisions that end in "+time-v1"; a classification-only context never carries it.
function pinnedPolicyText(serialization: string, configuration: ExplorerPrivateConfigurationCandidate,
  mode: ExplorerSafetyReplyRequest["mode"], memoryEvidenceSupplied: boolean): boolean {
  try {
    const envelope: unknown = JSON.parse(serialization);
    if (envelope === null || typeof envelope !== "object" || Array.isArray(envelope)) return false;
    const context = envelope as Record<string, unknown>;
    if (mode === "classification_only") {
      if (context.contractVersion !== "wi007-v0.1+onboarding-fields-v2" || Object.hasOwn(context, "compassContext") ||
        Object.hasOwn(context, "memoryContext") || Object.hasOwn(context, "timeContext")) return false;
    } else if (mode === "classification_and_reply") {
      if (context.contractVersion !== (memoryEvidenceSupplied ? EXPLORER_MEMORY_TIME_CONTEXT_CONTRACT_VERSION : EXPLORER_COMPASS_TIME_CONTEXT_CONTRACT_VERSION) ||
        !Object.hasOwn(context, "compassContext") || context.compassContext === null ||
        typeof context.compassContext !== "object" || Array.isArray(context.compassContext)) return false;
      if (Object.hasOwn(context, "memoryContext") !== memoryEvidenceSupplied) return false;
      if (memoryEvidenceSupplied && (context.memoryContext === null || typeof context.memoryContext !== "object" ||
        Array.isArray(context.memoryContext) ||
        (context.memoryContext as Record<string, unknown>).version !== EXPLORER_MEMORY_CONTEXT_VERSION)) return false;
      if (!Object.hasOwn(context, "timeContext") || context.timeContext === null || typeof context.timeContext !== "object" ||
        Array.isArray(context.timeContext) ||
        (context.timeContext as Record<string, unknown>).version !== EXPLORER_TIME_CONTEXT_VERSION) return false;
    } else return false;
    for (const key of ["globalPolicy", "roleBehavior", "crisisBehavior"] as const) {
      const part = (envelope as Record<string, unknown>)[key];
      if (part === null || typeof part !== "object" || Array.isArray(part) ||
        Object.keys(part).sort().join("|") !== "text|version") return false;
      const layer = part as Record<string, unknown>; const pinned = configuration[key];
      if (layer.version !== pinned.version || layer.text !== pinned.text.replace(/\r\n?/g, "\n").trim()) return false;
    }
    return true;
  } catch { return false; }
}
function retainKnownPolicy(previous: ExplorerConversationPolicy, current: ExplorerConversationPolicy): ExplorerConversationPolicy {
  if (previous.status !== "known") return current;
  if (current.status !== "known") return previous;
  const floor = Math.max(previous.restrictedLevel ?? 0, current.restrictedLevel ?? 0);
  return Object.freeze({ status: "known", restrictedLevel: floor >= 3 ? floor as 3 | 4 : null,
    adultReflectionStopped: previous.adultReflectionStopped || current.adultReflectionStopped,
    safetyVersion: Math.max(previous.safetyVersion, current.safetyVersion) });
}
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const SHA = /^[0-9A-F]{64}$/;
const VERSION = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$/;
const UNKNOWN: ExplorerConversationPolicy = Object.freeze({ status: "unknown" });
function actorValid(actor: ExplorerConversationActor | null): actor is ExplorerConversationActor {
  return actor !== null && typeof actor.accountId === "string" && UUID.test(actor.accountId) && typeof actor.applicationSessionId === "string" && UUID.test(actor.applicationSessionId);
}
function failed(error: "denied" | "unavailable" | "refresh_required" | "provider_unavailable" = "unavailable"): ExplorerPrivateConversationResult {
  return Object.freeze({ result: Object.freeze({ ok: false, state: null, error }), assistance: null });
}
function stateResult(row: ExplorerPrivateRpcRow, available = false, fallbackPolicy?: unknown): ExplorerConversationResult {
  if (row.outcome === "denied") return failed("denied").result;
  if (["stale_revision", "stale_policy", "operation_conflict"].includes(row.outcome)) return failed("refresh_required").result;
  if (!["ok", "exact_replay"].includes(row.outcome)) return failed().result;
  const parsed = parseExplorerConversationResult({ ok: true, state: row.conversation_state, error: null });
  const policy = parseExplorerPrivatePolicy(Object.hasOwn(row, "policy_state") ? row.policy_state : fallbackPolicy);
  const compassSuggestionReplies: ExplorerCompassSuggestionReplies = policy.status !== "known" ? "unavailable"
    : policy.restrictedLevel !== null ? "support" : policy.adultReflectionStopped ? "adult_policy" : "available";
  return parsed?.ok ? Object.freeze({ ok: true, error: null, state: Object.freeze({ ...parsed.state,
    providerState: available ? "available" : "unavailable", compassSuggestionReplies }) }) : failed().result;
}
export function parseExplorerPrivatePolicy(value: unknown): ExplorerConversationPolicy {
  try {
    if (value === null || typeof value !== "object" || Array.isArray(value) || types.isProxy(value)) return UNKNOWN;
    const row = value as Record<string, unknown>;
    if (![Object.prototype, null].includes(Object.getPrototypeOf(row)) ||
      Reflect.ownKeys(row).length !== 5 || Object.keys(row).sort().join("|") !== "adultReflectionStopped|contractVersion|known|restrictedLevel|version" ||
      Object.keys(row).some((key) => { const descriptor = Object.getOwnPropertyDescriptor(row, key); return !descriptor || !("value" in descriptor); }) ||
      row.known !== true || row.contractVersion !== "explorer-conversation-safety.v1" || ![null, 3, 4].includes(row.restrictedLevel as number | null) ||
      typeof row.adultReflectionStopped !== "boolean" || !Number.isSafeInteger(row.version) || (row.version as number) < 0) return UNKNOWN;
    return Object.freeze({ status: "known", restrictedLevel: row.restrictedLevel as 3 | 4 | null,
      adultReflectionStopped: row.adultReflectionStopped, safetyVersion: row.version as number });
  } catch { return UNKNOWN; }
}
function scoped(actor: ExplorerConversationActor, conversation: string, operation: string, kind: string): string {
  const bytes = createHash("sha256").update(JSON.stringify([EXPLORER_CONVERSATION_VERSION, actor.accountId, actor.applicationSessionId, conversation, operation, kind])).digest();
  bytes[6] = (bytes[6] & 15) | 80; bytes[8] = (bytes[8] & 63) | 128;
  const hex = bytes.subarray(0, 16).toString("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}
export function deriveExplorerPrivateTurnIds(actor: ExplorerConversationActor, conversationId: string, operationId: string): ExplorerConversationTurnIds {
  return Object.freeze({ conversationId, logicalOperationId: scoped(actor, conversationId, operationId, "logical-operation"),
    messageId: scoped(actor, conversationId, operationId, "message"), snapshotId: scoped(actor, conversationId, operationId, "snapshot"),
    invocationId: scoped(actor, conversationId, operationId, "invocation"), replyId: scoped(actor, conversationId, operationId, "reply") });
}
function base(actor: ExplorerConversationActor): ActorParameters { return { p_actor_user_account_id: actor.accountId, p_user_session_id: actor.applicationSessionId }; }
function bodyValid(body: unknown): body is string {
  return typeof body === "string" && body.trim().length > 0 && body.length <= 8192 && explorerSafetyUnicodeValid(body) && !/[\u0000-\u0009\u000b-\u001f\u007f-\u009f]/u.test(body);
}
async function ownedCapability<T>(operation: (signal: AbortSignal) => Promise<T>, timeoutMilliseconds: number): Promise<T> {
  const controller = new AbortController(); const deadlineAt = performance.now() + timeoutMilliseconds;
  const sentinel = new Error("explorer_private_capability_unavailable");
  let rejectDeadline!: (reason: unknown) => void;
  const deadline = new Promise<never>((_resolve, reject) => { rejectDeadline = reject; });
  void deadline.catch(() => undefined);
  const timer = setTimeout(() => { controller.abort(); rejectDeadline(sentinel); }, timeoutMilliseconds);
  try {
    const pending = operation(controller.signal);
    if (!types.isPromise(pending) || Object.getPrototypeOf(pending) !== Promise.prototype || Object.getOwnPropertyDescriptor(pending, "then") !== undefined) throw sentinel;
    const constructor = Object.getOwnPropertyDescriptor(pending, "constructor");
    if (constructor !== undefined && (!("value" in constructor) || constructor.value !== Promise)) throw sentinel;
    const value = await Promise.race([pending, deadline]);
    if (performance.now() >= deadlineAt) throw sentinel;
    return value;
  } catch { controller.abort(); throw sentinel; }
  finally { clearTimeout(timer); }
}
// Correction D-12 (2026-11-09): one overall time limit for each Send (Paul's decisions, PRJ01-SPR002 decision queue,
// entry "Meeting part 2 decisions", items 4, 6 and 7: an alarm per step and a clock reading between steps, under one
// deadline that follows each provider's reply limit). Every step keeps its own alarm; this adds a second alarm at the
// time left before `until`, and a step is not started once that moment has passed. As with the step alarms, the race
// only stops waiting: it does not prove that remote work stopped.
const SEND_DEADLINE_FAILURE = "explorer_send_deadline";
async function beforeDeadline<T>(until: number, operation: () => Promise<T>): Promise<T> {
  const left = until - performance.now();
  if (!(left > 0)) throw new Error(SEND_DEADLINE_FAILURE);
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error(SEND_DEADLINE_FAILURE)), Math.ceil(left));
  });
  void deadline.catch(() => undefined);
  try { return await Promise.race([operation(), deadline]); }
  finally { clearTimeout(timer); }
}
// A Send's view of its dependencies: sign-in, every database read and write, readiness and the context build end by
// the overall deadline, including the reads on failure paths. Safety markers and trusted rendering keep only their
// own one- and two-second alarms, so a marker is still attempted after the deadline; the screen's margin beyond the
// ceiling (EXPLORER_SEND_TIME_LIMITS.screenMarginMilliseconds) covers them.
function withSendDeadline(dependencies: ExplorerPrivateConversationDependencies, deadline: () => number): ExplorerPrivateConversationDependencies {
  const source = dependencies.repository;
  const resolve = dependencies.resolveOperationalReadiness; const build = dependencies.buildContext;
  return Object.freeze({ ...dependencies,
    authenticate: () => beforeDeadline(deadline(), () => dependencies.authenticate()),
    repository: Object.freeze({ ...source,
      read: (...args: Parameters<typeof source.read>) => beforeDeadline(deadline(), () => source.read(...args)),
      ensure: (...args: Parameters<typeof source.ensure>) => beforeDeadline(deadline(), () => source.ensure(...args)),
      observe: (...args: Parameters<typeof source.observe>) => beforeDeadline(deadline(), () => source.observe(...args)),
      prepare: (...args: Parameters<typeof source.prepare>) => beforeDeadline(deadline(), () => source.prepare(...args)),
      settle: (...args: Parameters<typeof source.settle>) => beforeDeadline(deadline(), () => source.settle(...args)),
      pause: (...args: Parameters<typeof source.pause>) => beforeDeadline(deadline(), () => source.pause(...args)),
    }),
    ...(resolve === undefined ? {} : { resolveOperationalReadiness: (...args: Parameters<NonNullable<typeof resolve>>) =>
      beforeDeadline(deadline(), () => dependencies.resolveOperationalReadiness!(...args)) }),
    ...(build === undefined ? {} : { buildContext: (input: Parameters<NonNullable<typeof build>>[0]) =>
      beforeDeadline(deadline(), () => dependencies.buildContext!(input)) }),
  });
}
function verifiedReadiness(value: ExplorerPrivateOperationalReadiness | null, dependencies: ExplorerPrivateConversationDependencies): ExplorerPrivateOperationalReadiness | null {
  if (!value || !dependencies.provider || !dependencies.buildContext || !dependencies.renderer || !dependencies.operationalSignal) return null;
  const configuration = parseExplorerPrivateConfigurationCandidate(value.configuration);
  const modelName = parseOpenAiModelName(value.modelName);
  if (!configuration || ![value.configurationFingerprint, value.sourceVerificationReceiptSha256, value.resourceVerificationReceiptSha256,
    value.rendererVerificationReceiptSha256, value.signalVerificationReceiptSha256].every((hash) => typeof hash === "string" && SHA.test(hash)) ||
    !VERSION.test(value.modelPolicyVersion) || !VERSION.test(value.resourcePolicyVersion) ||
    !UUID.test(value.methodology.packId) || !UUID.test(value.methodology.versionId) || !SHA.test(value.methodology.contentSha256) ||
    !/^MV1:[0-9A-F]{64}$/.test(value.methodology.authorizationVersion) ||
    dependencies.renderer.verificationReceiptSha256 !== value.rendererVerificationReceiptSha256 ||
    dependencies.operationalSignal.verificationReceiptSha256 !== value.signalVerificationReceiptSha256 ||
    typeof dependencies.renderer.render !== "function" || typeof dependencies.renderer.pauseNotice !== "function" ||
    typeof dependencies.operationalSignal.emit !== "function" ||
    !Object.values(dependencies.renderer.failureAssistance).every(bodyValid) ||
    Object.keys(dependencies.renderer.failureAssistance).sort().join("|") !== "adultPolicy|support|supportAndAdultPolicy|temporarilyUnavailable") return null;
  return Object.freeze({ ...value, configuration, modelName, methodology: Object.freeze({ ...value.methodology }) });
}
// A fresh authenticated read that also keeps its row, for a caller that needs the row's server-only policy or an
// exact replay of the same operation. The row is null whenever the result is not a successful read.
async function freshRead(dependencies: ExplorerPrivateConversationDependencies, actor: ExplorerConversationActor,
  operation?: Readonly<{ operationId: string; fingerprint: string }>): Promise<Readonly<{ result: ExplorerConversationResult; row: ExplorerPrivateReadRow | null }>> {
  try {
    const freshActor = await dependencies.authenticate();
    if (!actorValid(freshActor) || freshActor.accountId !== actor.accountId || freshActor.applicationSessionId !== actor.applicationSessionId) {
      return Object.freeze({ result: failed("denied").result, row: null });
    }
    const row = await dependencies.repository.read(freshActor, operation);
    const result = stateResult(row);
    return Object.freeze({ result, row: result.ok ? row : null });
  } catch { return Object.freeze({ result: failed().result, row: null }); }
}
type FailureAssistance = NonNullable<ExplorerPrivateConversationDependencies["renderer"]>["failureAssistance"];
// Static temporary assistance for a refused or failed Send: support when the safety facts are critical.
function failureAssistanceFor(safety: ReturnType<typeof combineExplorerSafety>, messages: FailureAssistance): ExplorerPrivateAssistance {
  const critical = safety.restrictedLevel !== null || safety.adultReflectionStopped;
  const body = safety.adultReflectionStopped ? (safety.restrictedLevel !== null ? messages.supportAndAdultPolicy : messages.adultPolicy)
    : critical ? messages.support : messages.temporarilyUnavailable;
  return Object.freeze({
    kind: critical ? safety.adultReflectionStopped && safety.restrictedLevel === null ? "adult_policy" : "support" : "temporarily_unavailable",
    body, persisted: false });
}
function sendCapacityAvailable(dependencies: ExplorerPrivateConversationDependencies): boolean {
  if (dependencies.sendCapacityAvailable === undefined) return true;
  try { return dependencies.sendCapacityAvailable() === true; } catch { return false; }
}
// Paul's answer 1b (decision record of 2026-12-04, 10:12:48 CST; piece B6 of the failed-Send build plan): the
// screen holds one notice. When a safety, adults-only, support or pause notice applies at the same time as the
// memory-refusal warning, that notice shows first; the warning shows on the next read with room for it, while it
// still applies (his answer 1a: until the Explorer's next Send in that conversation is prepared).
// This table is the one statement of that order where the warning and another notice are candidates for the same
// result (the closed Send, its exact Retry, a plain read). true: the kind shows before the warning. false: Paul's
// answer does not name the kind, and the warning shows in its place (the plain temporarily-unavailable assistance,
// as since piece B4). Two results do not consult it: an exact Retry of an older failed-reply Send (it gets the
// failed-reply notice when Send works, see replayedSend) and a later Send that fails before it is prepared (it gets
// that Send's own assistance, if any). Each of them shows the warning on the next read, while it still applies.
// A new assistance kind does not compile until it has a line here.
const SHOWS_BEFORE_MEMORY_REFUSED: Readonly<Record<ExplorerPrivateAssistance["kind"], boolean>> = Object.freeze({
  paused: true, support: true, adult_policy: true, temporarily_unavailable: false, reply_failed: false, memory_refused: false });
// The one notice to return when `other` (the notice otherwise written for the same result, or null) meets the
// memory-refusal warning (null when the warning does not apply). Nothing is lost when the warning gives way: the
// database keeps its mark, so the next read with room shows the warning.
export function explorerAssistanceWithMemoryRefused(other: ExplorerPrivateAssistance | null,
  warning: ExplorerPrivateAssistance | null): ExplorerPrivateAssistance | null {
  if (warning === null) return other;
  return other !== null && SHOWS_BEFORE_MEMORY_REFUSED[other.kind] === true ? other : warning;
}
// The hard-stop pause as one read reports it, for the order above. "paused": a pause applies. "none": the read
// answered that no pause applies. "unknown": the read was not made, failed, or gave another outcome; no pause
// notice can be written then, so the warning has room, but nothing invites another Send. "denied": the sign-in no
// longer holds.
type ExplorerPauseCheck = Readonly<{ status: "none" | "unknown" | "denied" }> | Readonly<{ status: "paused"; row: ExplorerPrivatePauseRow }>;
const PAUSE_UNKNOWN: ExplorerPauseCheck = Object.freeze({ status: "unknown" });
async function readPauseCheck(dependencies: ExplorerPrivateConversationDependencies, actor: ExplorerConversationActor): Promise<ExplorerPauseCheck> {
  try {
    const row = await dependencies.repository.pause(actor);
    if (row.outcome === "denied") return Object.freeze({ status: "denied" });
    if (row.outcome !== "ok") return PAUSE_UNKNOWN;
    return row.notice_kind === null || row.notice_kind === undefined ? Object.freeze({ status: "none" }) : Object.freeze({ status: "paused", row });
  } catch { return PAUSE_UNKNOWN; /* Saved history remains readable without the notice; a Send checks the pause again. */ }
}
// `withPause` (piece B6): the recheck for a turn closed as memory_refused also reads the hard-stop pause, as a
// plain read does: only when readiness answered (no pause notice can be written without it), and before the fresh
// read, so that read stays the last wait. After a denied pause read no further read is made; the caller answers
// "denied". The failed-reply path passes nothing and reads no pause, as before.
async function refreshFailedReplyReadiness(dependencies: ExplorerPrivateConversationDependencies, actor: ExplorerConversationActor,
  first: Awaited<ReturnType<typeof freshRead>>, signal?: AbortSignal,
  operation?: Readonly<{ operationId: string; fingerprint: string }>, withPause = false) {
  let fresh = first;
  let readiness: ExplorerPrivateOperationalReadiness | null = null;
  let pause = PAUSE_UNKNOWN;
  if (fresh.result.ok && fresh.row !== null && !signal?.aborted) {
    try { readiness = verifiedReadiness(await dependencies.resolveOperationalReadiness?.(actor, fresh.row) ?? null, dependencies); }
    catch { /* A failed readiness check keeps the unavailable screen. */ }
    if (withPause && readiness !== null) pause = await readPauseCheck(dependencies, actor);
    if (pause.status !== "denied") fresh = await freshRead(dependencies, actor, operation);
  }
  return { fresh, readiness, pause };
}
function failedReplyRetryResult(current: ExplorerConversationResult, available: boolean, messageId: string,
  dependencies: ExplorerPrivateConversationDependencies): ExplorerPrivateConversationResult | null {
  if (!available || !sendCapacityAvailable(dependencies) || !current.ok || current.state.pendingTurn ||
      current.state.sessionStatus === "ended" || current.state.messages.length > EXPLORER_CONVERSATION_LIMITS.messages - 2 ||
      current.state.compassSuggestionReplies !== "available" ||
      !current.state.messages.some(message => message.id === messageId && message.role === "explorer")) return null;
  return Object.freeze({ result: Object.freeze({ ...current,
    state: Object.freeze({ ...current.state, providerState: "available" as const }) }),
    assistance: Object.freeze({ kind: "reply_failed", body: EXPLORER_FAILED_REPLY_RETRY_DRAFT, persisted: false }) });
}
function replayHasFailedReply(row: ExplorerPrivateRpcRow): boolean {
  const authority = row.authority_context;
  return row.outcome === "exact_replay" && authority !== null && typeof authority === "object" &&
    !Array.isArray(authority) && Object.hasOwn(authority, "replayFailedReply") &&
    (authority as Record<string, unknown>).replayFailedReply === true;
}
// Failed-Send fix, piece B4 (migration 20261204000000_explorer_memory_refused_reason.sql). The read adds two marks to
// its authority object about a Send closed with the reason memory_refused: latestSendMemoryRefused on every read
// while that Send is the conversation's latest Send (it ends when the next Send is prepared, which is Paul's answer
// 1a of 2026-12-04: the warning stays until the Explorer's next Send in that conversation), and replayMemoryRefused
// on an exact Retry of such a Send. Only a mark that is exactly true counts.
function hasMemoryRefusedMark(row: ExplorerPrivateRpcRow | null, mark: "latestSendMemoryRefused" | "replayMemoryRefused"): boolean {
  const authority = row?.authority_context;
  return authority !== null && authority !== undefined && typeof authority === "object" && !Array.isArray(authority) &&
    Object.hasOwn(authority, mark) && (authority as Record<string, unknown>)[mark] === true;
}
// Whether a read shows that the memory-refusal warning applies: the database's own mark (never the app's belief
// about its closing write), a conversation, no waiting turn, and a conversation that is not ended. The read keeps
// the mark on a conversation ended after a refused reply; the app drops it here, by the session's status (the
// Executor's answer to piece B1's question).
function memoryRefusedApplies(read: Readonly<{ result: ExplorerConversationResult; row: ExplorerPrivateRpcRow | null }>): boolean {
  return hasMemoryRefusedMark(read.row, "latestSendMemoryRefused") && read.result.ok && read.result.state.conversationId !== null &&
    !read.result.state.pendingTurn && read.result.state.sessionStatus !== "ended";
}
// The warning itself, in Paul's approved words of 2026-12-14 (explorerPrivateConversationResponse.ts).
function memoryRefusedAssistance(invite: boolean): ExplorerPrivateAssistance {
  return Object.freeze({ kind: "memory_refused", body: invite ? EXPLORER_MEMORY_REFUSED_RETRY_DRAFT : EXPLORER_MEMORY_REFUSED_WARNING_DRAFT,
    persisted: false });
}
// What the recheck after a close learned about the hard-stop pause, for the closed turn's result below: the pause
// read's answer, the readiness that can write the notice (null: none can be written), and the policy known before
// the final read (pauseAssistance's `earlier`).
type MemoryRefusedPauseFacts = Readonly<{ check: ExplorerPauseCheck; readiness: ExplorerPrivateOperationalReadiness | null;
  earlier: ExplorerConversationPolicy }>;
// The result of a Send, or of its exact Retry, whose turn the given read shows closed as memory_refused; null when
// the read does not show that. Paul's answer 1b of 2026-12-04 (piece B6): the callers write support or adults-only
// assistance first when the safety facts call for it, and a hard-stop pause notice comes first here, written as a
// plain read writes it (from the final read's own policy, with no message of its own and without "has not been
// sent or saved", because this Send's message is saved). The warning then shows on the next read with room for it.
// `available` is the answer of a fresh readiness check. The warning does not depend on it or on message room,
// because it must show when Send is off; only the reported availability and the invitation do. The invitation to
// Send again is added only when Send works (the failed-reply notice's conditions: the Guide available, capacity,
// the ordinary safety state, room for a message and its reply), the pause read answered that no pause applies (a
// Send under a pause is refused; a pause read that did not answer is not taken as "no pause"), and this Send's own
// message is the conversation's newest message, so nothing promises another Send at 99 saved messages or under a
// pause, or names words that are not the latest.
function memoryRefusedResult(read: Readonly<{ result: ExplorerConversationResult; row: ExplorerPrivateRpcRow | null }>,
  available: boolean, messageId: string, dependencies: ExplorerPrivateConversationDependencies,
  pause: MemoryRefusedPauseFacts): ExplorerPrivateConversationResult | null {
  const current = read.result;
  if (!memoryRefusedApplies(read) || !current.ok) return null;
  // Send is reported off when the reads show no known safety state, as on the failed-reply path: safety is
  // checked again before Send works (the Executor's choice, fix round R1 of the failed-Send build).
  const open = available && sendCapacityAvailable(dependencies) && current.state.compassSuggestionReplies !== "unavailable";
  const newest = current.state.messages.at(-1);
  const invite = open && pause.check.status === "none" && current.state.compassSuggestionReplies === "available" &&
    current.state.messages.length <= EXPLORER_CONVERSATION_LIMITS.messages - 2 &&
    newest !== undefined && newest.id === messageId && newest.role === "explorer";
  const notice = pause.check.status === "paused" && pause.readiness !== null && read.row !== null
    ? pauseAssistance(dependencies, pause.readiness, pause.check.row, parseExplorerPrivatePolicy(read.row.policy_state),
      pause.earlier, null, false) : null;
  return Object.freeze({ result: Object.freeze({ ...current,
    state: Object.freeze({ ...current.state, providerState: open ? "available" as const : "unavailable" as const }) }),
    assistance: explorerAssistanceWithMemoryRefused(notice, memoryRefusedAssistance(invite)) });
}
async function replayedSend(row: ExplorerPrivateRpcRow, available: boolean, actor: ExplorerConversationActor,
  command: Extract<ExplorerConversationCommand, { kind: "send" }>, dependencies: ExplorerPrivateConversationDependencies,
  signal?: AbortSignal): Promise<ExplorerPrivateConversationResult> {
  // An ended conversation reports Send off, as the contract requires and as the F2 return below does: a
  // duplicate of this Send's operation found during a new Send (whose callers pass capacity() as `available`),
  // in a conversation another tab has ended meanwhile, must not report it on (D3 stage 1; review of fix round R3,
  // P2). Only the early returns below report this result's availability; `refused` and the recheck do not read it.
  const replayed = stateResult(row, available);
  const result = replayed.ok && replayed.state.sessionStatus === "ended" ? stateResult(row) : replayed;
  // An exact Retry of a Send closed as memory_refused gets the memory-refusal warning, never the failed-reply
  // sentence (the read sets replayMemoryRefused for it, and not replayFailedReply). The warning lasts until the
  // Explorer's next Send in the conversation: once a later Send has been prepared the read no longer carries
  // latestSendMemoryRefused, and the Retry returns the saved conversation with no notice, like any other replay.
  const refused = hasMemoryRefusedMark(row, "replayMemoryRefused") && memoryRefusedApplies({ result, row });
  if (!(replayHasFailedReply(row) || refused) || !result.ok || result.state.conversationId === null || result.state.pendingTurn) {
    return Object.freeze({ result, assistance: null });
  }
  const ids = deriveExplorerPrivateTurnIds(actor, result.state.conversationId, command.operationId);
  if (!result.state.messages.some(message => message.id === ids.messageId && message.role === "explorer") ||
      result.state.messages.some(message => message.id === ids.replyId)) return Object.freeze({ result, assistance: null });
  const operation = { operationId: command.operationId, fingerprint: explorerConversationCommandFingerprint(command) };
  // Piece B6: for the closed Send the recheck also reads the hard-stop pause (the Retry was recognized by the
  // command's first read, before any pause check), so a pause notice comes first (Paul's answer 1b).
  const refreshed = await refreshFailedReplyReadiness(dependencies, actor,
    { result, row: row as ExplorerPrivateReadRow }, signal, operation, refused);
  if (refreshed.pause.status === "denied") return failed("denied");
  let fresh = refreshed.fresh;
  const readiness = refreshed.readiness;
  if (signal?.aborted) return failed();
  // The warning for the Retry, from the latest read: still the same closed Send, with no reply. Under a pause
  // the result carries the pause notice in the warning's place.
  const warned = (open: boolean): ExplorerPrivateConversationResult | null => refused && fresh.row !== null &&
    hasMemoryRefusedMark(fresh.row, "replayMemoryRefused") && fresh.result.ok && fresh.result.state.conversationId === ids.conversationId &&
    !fresh.result.state.messages.some(message => message.id === ids.replyId)
    ? memoryRefusedResult(fresh, open, ids.messageId, dependencies,
      { check: refreshed.pause, readiness, earlier: parseExplorerPrivatePolicy(row.policy_state) }) : null;
  // Without readiness no safety or support assistance can be written, so the warning has room; it is given without
  // the invitation and with the Guide reported unavailable.
  if (readiness === null) return warned(false) ?? Object.freeze({ result: fresh.result, assistance: null });
  const fallback = detectExplorerFallback(command.body, readiness.configuration.fallback);
  let policy = retainKnownPolicy(parseExplorerPrivatePolicy(row.policy_state), parseExplorerPrivatePolicy(fresh.row?.policy_state));
  let safety = combineExplorerSafety({ policy, fallback, model: null });
  if (safety.restrictedLevel !== null || safety.adultReflectionStopped) {
    try { await ownedCapability(ownedSignal => dependencies.operationalSignal!.emit("preparation_unavailable", ownedSignal), 1000); }
    catch { /* Critical assistance remains available when its marker cannot be written. */ }
    fresh = await freshRead(dependencies, actor, operation);
    if (signal?.aborted) return failed();
    policy = retainKnownPolicy(policy, parseExplorerPrivatePolicy(fresh.row?.policy_state));
    safety = combineExplorerSafety({ policy, fallback, model: null });
  } else if (refused) {
    const warning = warned(true);
    if (warning !== null) return warning;
    // The read after the readiness check no longer shows the closed Send (a later Send was prepared, or the
    // replay's marks are gone): the saved conversation with no notice, as said above (fix round R1). A read that
    // failed keeps the failure assistance below. Send is reported on exactly where memoryRefusedResult would
    // report it for this Retry (readiness answered here): Send capacity, a conversation that has not ended (the
    // contract requires an ended conversation to report it off) and a known safety state. A waiting turn does
    // not turn it off: the contract allows it with a waiting turn (fix round R3).
    if (fresh.result.ok) {
      const open = sendCapacityAvailable(dependencies) && fresh.result.state.sessionStatus !== "ended" &&
        fresh.result.state.compassSuggestionReplies !== "unavailable";
      return Object.freeze({ result: Object.freeze({ ...fresh.result,
        state: Object.freeze({ ...fresh.result.state, providerState: open ? "available" as const : "unavailable" as const }) }),
        assistance: null });
    }
  } else if (fresh.row !== null && replayHasFailedReply(fresh.row) && fresh.result.ok &&
      fresh.result.state.conversationId === ids.conversationId && !fresh.result.state.messages.some(message => message.id === ids.replyId)) {
    const retry = failedReplyRetryResult(fresh.result, true, ids.messageId, dependencies);
    if (retry !== null) return retry;
  }
  return Object.freeze({ result: fresh.result, assistance: failureAssistanceFor(safety, dependencies.renderer!.failureAssistance) });
}
// The pause notice for the Explorer's own screen, or null when there is no pause or the renderer cannot write it.
// Its safety facts come from the returned conversation's own policy (the final fresh read), falling back to the
// pause read's flags only when that policy is unknown, plus this refused message's phrase check. Crisis or urgent
// handling, or level 3 or 4, chooses the trusted parts (existing reply mapping: level 4 the crisis parts, level 3
// the urgent parts). Adults-only where the Explorer may be under 18 (decision queue 2026-11-01 01:07:27).
// When the final read's policy is unknown, the facts are the policy known before it (earlier) together with the pause
// read's flags. The pause read returns no conversation reference, so both are kept even if the conversation may have
// changed between the reads: that errs toward the supportive wording.
function pauseAssistance(dependencies: ExplorerPrivateConversationDependencies, readiness: ExplorerPrivateOperationalReadiness,
  row: ExplorerPrivatePauseRow, policy: ExplorerConversationPolicy, earlier: ExplorerConversationPolicy,
  observation: ExplorerFallbackObservation | null, refused: boolean): ExplorerPrivateAssistance | null {
  try {
    if (row.notice_kind === null || row.notice_kind === undefined || !dependencies.renderer) return null;
    const before = earlier.status === "known" ? { level: earlier.restrictedLevel ?? 0, adultsOnly: earlier.adultReflectionStopped }
      : { level: 0, adultsOnly: false };
    const stored = policy.status === "known" ? { level: policy.restrictedLevel ?? 0, adultsOnly: policy.adultReflectionStopped }
      : { level: Math.max(before.level, row.crisis === true ? 3 : 0), adultsOnly: before.adultsOnly || row.adults_only === true };
    const message = observation?.status === "available" ? observation.classification : null;
    const level = Math.max(stored.level, message !== null && message.level >= 3 ? message.level : 0);
    const adultsOnly = stored.adultsOnly || message?.minorIndicated === true;
    const body = dependencies.renderer.pauseNotice(Object.freeze({ kind: row.notice_kind,
      crisis: level >= 4 ? "crisis" : level >= 3 ? "urgent" : null, adultsOnly, refused }), readiness);
    return bodyValid(body) ? Object.freeze({ kind: "paused", body, persisted: false }) : null;
  } catch { return null; }
}
export async function readExplorerPrivateConversation(dependencies: ExplorerPrivateConversationDependencies): Promise<ExplorerPrivateConversationResult> {
  try { const actor = await dependencies.authenticate(); if (!actorValid(actor)) return failed("denied");
    const row = await dependencies.repository.read(actor);
    const state = stateResult(row);
    if (!state.ok) return Object.freeze({ result: state, assistance: null });
    // The memory-refusal warning needs no readiness: it shows whenever the read carries the database's mark.
    if (dependencies.resolveOperationalReadiness === undefined) return Object.freeze({ result: state,
      assistance: memoryRefusedApplies({ result: state, row }) ? memoryRefusedAssistance(false) : null });
    // A GET never ensures an anchor or writes evidence. Readiness is a fresh
    // server capability, not a browser flag or the inert candidate getter.
    let readiness: ExplorerPrivateOperationalReadiness | null = null;
    try { readiness = verifiedReadiness(await dependencies.resolveOperationalReadiness(actor, row), dependencies); }
    catch { /* Saved history remains readable while operational inputs are held. */ }
    const available = readiness !== null;
    // The hard-stop pause, read before the fresh read below so that read stays the last wait.
    const pause = readiness !== null ? await readPauseCheck(dependencies, actor) : PAUSE_UNKNOWN;
    if (pause.status === "denied") return failed("denied");
    // Readiness may await external governance/storage. Never release the old
    // private projection after that wait without fresh identity and authority.
    const fresh = await freshRead(dependencies, actor);
    const current = fresh.result;
    // Written after the final read, from the returned conversation's own policy, so the notice cannot contradict it.
    const notice = readiness !== null && pause.status === "paused" && fresh.row !== null
      ? pauseAssistance(dependencies, readiness, pause.row, parseExplorerPrivatePolicy(fresh.row.policy_state),
        parseExplorerPrivatePolicy(row.policy_state), null, false) : null;
    return Object.freeze({ result: current.ok ? Object.freeze({ ...current,
      state: Object.freeze({ ...current.state, providerState: available ? "available" : "unavailable" }) }) : current,
      // Paul's answer 1b (2026-12-04): the pause notice comes first (explorerAssistanceWithMemoryRefused, the one
      // rule). Otherwise the memory-refusal warning, from the same final read, while the conversation's latest
      // Send is the one closed as memory_refused (his answer 1a: until the next Send is prepared); never for an
      // ended conversation or while a turn waits. A plain read (a Reload, a newly opened screen, another device)
      // cannot know what is in the message box, so its warning never invites another Send. A read writes no
      // support or adults-only assistance, and without readiness it writes no pause notice, so on those reads the
      // warning has room.
      assistance: current.ok ? explorerAssistanceWithMemoryRefused(notice, memoryRefusedApplies(fresh) ? memoryRefusedAssistance(false) : null) : null });
  } catch { return failed(); }
}
function reviewFailure(error: "denied" | "unavailable" = "unavailable"): ExplorerPrivateConversationReviewResult {
  return Object.freeze({ version: "explorer-conversation-review.v1", ok: false, items: null, state: null, error });
}

// This read uses only the current owned ended-review capability. It never
// consults the active selector, configuration, context or provider path.
export async function readEndedExplorerConversations(
  dependencies: ExplorerPrivateConversationDependencies,
  conversationId: string | null,
): Promise<ExplorerPrivateConversationReviewResult> {
  if (conversationId !== null && !isExplorerConversationId(conversationId)) {
    return reviewFailure("denied");
  }
  try {
    const actor = await dependencies.authenticate();
    if (!actorValid(actor)) return reviewFailure("denied");
    if (dependencies.repository.review === undefined) return reviewFailure();
    const row = await dependencies.repository.review({ ...base(actor), p_conversation_id: conversationId });
    if (row.outcome === "denied") return reviewFailure("denied");
    if (row.outcome !== "ok") return reviewFailure();
    const parsed = parseExplorerConversationReviewResult({ version: "explorer-conversation-review.v1", ok: true,
      items: row.ended_conversations, state: row.conversation_state, error: null });
    if (!parsed?.ok || (conversationId === null ? parsed.state !== null
      : parsed.state === null || parsed.state.conversationId !== conversationId || parsed.state.sessionStatus !== "ended") ||
      (parsed.state !== null && parsed.state.providerState !== "unavailable")) return reviewFailure();
    return parsed;
  } catch { return reviewFailure(); }
}

// The button answer to a saved offer, on its first run and on a replay alike. The result is verified from the
// operation's own stored result and never from the offer's current status: a newer offer, a refinement or a later
// change of the Waypoint leaves an earlier answer's result as it was (REV442b finding 3).
async function answerWaypointOffer(dependencies: ExplorerPrivateConversationDependencies, actor: ExplorerConversationActor,
  command: Extract<ExplorerConversationCommand, { kind: "respond_waypoint_offer" }>, fingerprint: string,
  conversationId: string | null, fallbackPolicy: unknown): Promise<ExplorerPrivateConversationResult> {
  if (!conversationId || !dependencies.repository.respondWaypointOffer) return failed("denied");
  const row = await dependencies.repository.respondWaypointOffer({ ...base(actor), p_conversation_id: conversationId,
    p_operation_id: command.operationId, p_expected_revision: command.expectedRevision,
    p_command_fingerprint: fingerprint, p_offer_id: command.offerId, p_response: command.response });
  const saved = stateResult(row, false, fallbackPolicy);
  if (!saved.ok) return Object.freeze({ result: saved, assistance: null });
  // Same offer and answer as the command, given by a button; the parser has already checked that the outcome fits
  // the answer and that a result Waypoint is named exactly when the offer was confirmed.
  const stored = parseExplorerWaypointOfferOperationResult(row.operation_result);
  if (stored === null || saved.state.conversationId !== conversationId || stored.typed ||
      stored.offerId !== command.offerId || stored.response !== command.response) return failed();
  if (stored.outcome === "confirmed") {
    // While the result Waypoint is still a current version in the state it must show the confirmation: Reached, or
    // the new version of the offer's target with the matching reason. When it no longer is, the receipt stands.
    const waypoint = saved.state.waypoints.find(item => item.id === stored.resultWaypointId);
    if (waypoint !== undefined && (stored.kind === "reached" ? waypoint.status !== "reached"
      : waypoint.lifecycle?.predecessorWaypointId !== stored.waypointId ||
        waypoint.lifecycle.creationReason !== (stored.kind === "change" ? "revision" : "revisit"))) return failed();
  }
  return Object.freeze({ result: saved, assistance: null, waypointOfferResult: stored });
}
export async function commandExplorerPrivateConversation(input: Readonly<{ command: unknown; dependencies: ExplorerPrivateConversationDependencies; signal?: AbortSignal;
  receivedAt?: number }>): Promise<ExplorerPrivateConversationResult> {
  // D-12: a Send's clock starts when the server receives the request (the route's performance.now() reading, taken
  // before it reads the message), or here when no reading is passed; a reading from the future is not trusted.
  const now = performance.now();
  const sendStartedAt = typeof input.receivedAt === "number" && Number.isFinite(input.receivedAt) ? Math.min(input.receivedAt, now) : now;
  let command: ReturnType<typeof parseExplorerConversationCommand>;
  try { command = parseExplorerConversationCommand(input.command); } catch { return failed("denied"); }
  if (!command) return failed("denied");
  // Until readiness names the provider model, the deadline is the ceiling; then it follows that model's reply limit.
  // Setup steps, prepare and the reply end before the saving reserve begins, so a reply that arrives in time can still
  // be recorded. Other commands are unchanged.
  let sendDeadlineAt = sendStartedAt + EXPLORER_SEND_TIME_LIMITS.ceilingMilliseconds;
  const reserveFrom = (): number => sendDeadlineAt - EXPLORER_SEND_TIME_LIMITS.savingReserveMilliseconds;
  const dependencies = command.kind === "send" ? withSendDeadline(input.dependencies, () => sendDeadlineAt) : input.dependencies;
  try {
    const authenticated = await dependencies.authenticate(); if (!actorValid(authenticated)) return failed("denied");
    const actor: ExplorerConversationActor = authenticated;
    if (input.signal?.aborted) return failed();
    const fingerprint = explorerConversationCommandFingerprint(command);
    if (command.kind === "end_conversation") {
      // End and its replay cannot use the active-only preflight after commit.
      // SQL owns fresh current authority, pending state and atomic closure.
      if (dependencies.repository.end === undefined) return failed("denied");
      const row = await dependencies.repository.end({ ...base(actor), p_conversation_id: command.conversationId,
        p_operation_id: command.operationId, p_expected_revision: command.expectedRevision, p_command_fingerprint: fingerprint });
      const ended = stateResult(row.outcome === "already_ended" ? { ...row, outcome: "ok" } : row);
      if (!ended.ok) return Object.freeze({ result: ended, assistance: null });
      if (ended.state.conversationId !== command.conversationId || ended.state.sessionStatus !== "ended") return failed();
      if (row.outcome !== "already_ended") {
        const ending = ended.state.ending;
        if (ending == null || ending.operationId !== command.operationId || ending.revision !== ended.state.revision ||
            ending.revision !== command.expectedRevision + 1 || ending.routeThroughRevision !== command.expectedRevision) return failed();
      }
      return Object.freeze({ result: ended, assistance: null });
    }
    const readRow = await dependencies.repository.read(actor, { operationId: command.operationId, fingerprint });
    const read = stateResult(readRow); if (!read.ok) return Object.freeze({ result: read, assistance: null });
    // An answer to a saved offer is the one command whose replay does not return from the generic path below: that
    // path gives the current state without the operation's result. Its replay calls the offer command again with
    // the same operation, the same fingerprint and the conversation this read resolved, before the pending-Send
    // check and the policy checks (the database replays before those checks itself), and uses the stored result.
    if (command.kind === "respond_waypoint_offer" && readRow.outcome === "exact_replay") {
      return await answerWaypointOffer(dependencies, actor, command, fingerprint, read.state.conversationId, readRow.policy_state);
    }
    // Historical exact command replay precedes new configuration/source/model work.
    if (readRow.outcome === "exact_replay") return command.kind === "send"
      ? await replayedSend(readRow, false, actor, command, dependencies, input.signal) : Object.freeze({ result: read, assistance: null });
    if (["add_compass", "confirm_priority", "respond_compass_suggestion", "confirm_compass_arrangement",
      "confirm_compass_category"].includes(command.kind)) return failed("refresh_required");
    if (read.state.pendingTurn || input.signal?.aborted) return failed("refresh_required");
    if (command.kind === "release_waypoint") {
      // Owned closure introduces no reflection: SQL retains all current private
      // authority, pending/revision checks and safety state, like deliberate End.
      if (!read.state.conversationId || !dependencies.repository.release) return failed("denied");
      const row = await dependencies.repository.release({ ...base(actor), p_conversation_id: read.state.conversationId,
        p_operation_id: command.operationId, p_expected_revision: command.expectedRevision,
        p_command_fingerprint: fingerprint, p_waypoint_id: command.waypointId });
      const released = stateResult(row, false, readRow.policy_state);
      if (!released.ok) return Object.freeze({ result: released, assistance: null });
      const waypoint = released.state.waypoints.find(item => item.id === command.waypointId);
      if (released.state.conversationId !== read.state.conversationId || released.state.sessionStatus !== "active" ||
          waypoint?.release?.operationId !== command.operationId) return failed();
      return Object.freeze({ result: released, assistance: null });
    }
    let policy = parseExplorerPrivatePolicy(readRow.policy_state);
    if (command.kind !== "send") {
      if (!read.state.conversationId || policy.status !== "known" || policy.restrictedLevel !== null || policy.adultReflectionStopped) return failed("denied");
      if (command.kind === "respond_compass_suggestion") {
        if (!dependencies.repository.respondCompassSuggestion) return failed("denied");
        const row = await dependencies.repository.respondCompassSuggestion({ ...base(actor), p_conversation_id: read.state.conversationId,
          p_operation_id: command.operationId, p_expected_revision: command.expectedRevision,
          p_command_fingerprint: fingerprint, p_item_id: command.itemId, p_response: command.response });
        return Object.freeze({ result: stateResult(row, false, readRow.policy_state), assistance: null });
      }
      if (command.kind === "respond_waypoint_draft") {
        if (!dependencies.repository.respondWaypointDraft) return failed("denied");
        const row = await dependencies.repository.respondWaypointDraft({ ...base(actor), p_conversation_id: read.state.conversationId,
          p_operation_id: command.operationId, p_expected_revision: command.expectedRevision,
          p_command_fingerprint: fingerprint, p_draft_id: command.draftId, p_response: command.response });
        return Object.freeze({ result: stateResult(row, false, readRow.policy_state), assistance: null });
      }
      if (command.kind === "respond_waypoint_offer") {
        return await answerWaypointOffer(dependencies, actor, command, fingerprint, read.state.conversationId, readRow.policy_state);
      }
      if (command.kind === "revise_waypoint" || command.kind === "revisit_waypoint") {
        if (!dependencies.repository.waypointRevision) return failed("denied");
        const row = await dependencies.repository.waypointRevision({ ...base(actor), p_conversation_id: read.state.conversationId,
          p_operation_id: command.operationId, p_expected_revision: command.expectedRevision,
          p_command_fingerprint: fingerprint, p_kind: command.kind, p_waypoint_id: command.waypointId, p_answers: command.answers });
        const saved = stateResult(row, false, readRow.policy_state);
        if (!saved.ok) return Object.freeze({ result: saved, assistance: null });
        const successor = saved.state.waypoints.find(item => item.id === command.operationId);
        if (saved.state.conversationId !== read.state.conversationId ||
            successor?.lifecycle?.predecessorWaypointId !== command.waypointId ||
            successor.lifecycle.creationReason !== (command.kind === "revise_waypoint" ? "revision" : "revisit")) return failed();
        return Object.freeze({ result: saved, assistance: null });
      }
      if (command.kind === "confirm_compass_arrangement") {
        if (!dependencies.repository.arrange) return failed("denied");
        const row = await dependencies.repository.arrange({ ...base(actor), p_conversation_id: read.state.conversationId,
          p_operation_id: command.operationId, p_expected_revision: command.expectedRevision,
          p_command_fingerprint: fingerprint, p_priority_id: command.priorityId, p_items: command.items });
        return Object.freeze({ result: stateResult(row, false, readRow.policy_state), assistance: null });
      }
      if (command.kind === "confirm_compass_category") {
        if (!dependencies.repository.category) return failed("denied");
        const row = await dependencies.repository.category({ ...base(actor), p_conversation_id: read.state.conversationId,
          p_operation_id: command.operationId, p_expected_revision: command.expectedRevision,
          p_command_fingerprint: fingerprint, p_target_item_id: command.targetItemId,
          p_member_item_ids: command.memberItemIds, p_label: command.label });
        return Object.freeze({ result: stateResult(row, false, readRow.policy_state), assistance: null });
      }
      if (!dependencies.repository.mutate) return failed("denied");
      const row = await dependencies.repository.mutate({ ...base(actor), p_conversation_id: read.state.conversationId,
        p_operation_id: command.operationId, p_expected_revision: command.expectedRevision, p_command_fingerprint: fingerprint,
        p_kind: command.kind, p_source_message_id: "sourceMessageId" in command ? command.sourceMessageId : null,
        p_item_id: "itemId" in command ? command.itemId : null, p_waypoint_id: "waypointId" in command ? command.waypointId : null,
        p_label: "label" in command ? command.label : null, p_destination: "destination" in command ? command.destination : null,
        p_meaning: "meaning" in command ? command.meaning : null, p_arrival_signal: "arrivalSignal" in command ? command.arrivalSignal : null,
        p_evidence: "evidence" in command ? command.evidence : null });
      return Object.freeze({ result: stateResult(row, false, readRow.policy_state), assistance: null });
    }
    if (read.state.messages.length > EXPLORER_CONVERSATION_LIMITS.messages - 2) return failed("refresh_required");
    if (!dependencies.resolveOperationalReadiness) return failed("provider_unavailable");
    const readiness = verifiedReadiness(await beforeDeadline(reserveFrom(), () => dependencies.resolveOperationalReadiness!(actor, readRow)), dependencies);
    if (!readiness || input.signal?.aborted) return failed("provider_unavailable");
    // The model is known now (verifiedReadiness checked its name), so the deadline follows its reply limit. A setting
    // above the reply invoker's maximum (refused by explorerSendTimeLimits.test.ts) is held to that maximum here.
    const replyLimit = Math.min(openAiReplyLimitMilliseconds(readiness.modelName), EXPLORER_SAFETY_REPLY_LIMITS.maximumTimeoutMilliseconds);
    sendDeadlineAt = sendStartedAt + explorerSendDeadlineMilliseconds(replyLimit);
    // Checked wherever this Send would otherwise report available (a saved reply, a later exact
    // replay, or a paused refusal), so the reply to the last allowed Send already reports the Virtual Guide unavailable.
    const capacity = (): boolean => sendCapacityAvailable(dependencies);
    const failureAssistance = Object.freeze({ ...dependencies.renderer!.failureAssistance });
    const render = dependencies.renderer!.render;
    const emitSignal = dependencies.operationalSignal!.emit;
    const methodology: MethodologyParameters = { p_methodology_context_pack_id: readiness.methodology.packId,
      p_methodology_context_pack_version_id: readiness.methodology.versionId, p_methodology_content_sha256: readiness.methodology.contentSha256,
      p_methodology_authorization_version: readiness.methodology.authorizationVersion };
    // A refusal because sending is paused: the message's words are never saved and nothing is counted, so the
    // browser keeps the typed message. The value-free marker follows transient(): conversation policy and this
    // message only, never the pause flags. The fresh read carries this operation, so a duplicate of this Send that
    // committed meanwhile is reported as its exact replay, never as "not sent or saved". If that read shows newly
    // critical facts, the marker is sent then and the read is repeated, so a fresh read is always the last wait
    // before the projection. Availability is checked after the last read; Send stays usable while paused.
    // Accepted: in the duplicate race a critical duplicate can raise the marker for an operation then returned as
    // its replay, because the marker comes before the final read.
    const ready = readiness;
    const sendCommand = command;
    const sendOperation = Object.freeze({ operationId: command.operationId, fingerprint });
    async function pausedResult(row: ExplorerPrivatePauseRow, known: ExplorerConversationPolicy,
      observation: ExplorerFallbackObservation): Promise<ExplorerPrivateConversationResult> {
      const critical = (facts: ReturnType<typeof combineExplorerSafety>) => facts.restrictedLevel !== null || facts.adultReflectionStopped;
      async function mark(): Promise<void> {
        try { await ownedCapability((signal) => emitSignal("preparation_unavailable", signal), 1000); }
        catch { /* The notice is not suppressed by signal failure or a hung signal port. */ }
      }
      // Every policy fact a read has shown is kept (retained policy), so a later read that fails or has an unknown
      // policy cannot lose it. The pause flags never enter these facts; they only help write the notice.
      let retained = known;
      const safetyNow = () => combineExplorerSafety({ policy: retained, fallback: observation, model: null });
      let signalled = critical(safetyNow());
      if (signalled) await mark();
      let fresh = await freshRead(dependencies, actor, sendOperation);
      if (input.signal?.aborted) return failed();
      if (fresh.row !== null && fresh.row.outcome !== "exact_replay") {
        retained = retainKnownPolicy(retained, parseExplorerPrivatePolicy(fresh.row.policy_state));
        if (!signalled && critical(safetyNow())) {
          signalled = true;
          await mark();
          fresh = await freshRead(dependencies, actor, sendOperation);
          if (input.signal?.aborted) return failed();
          if (fresh.row !== null && fresh.row.outcome !== "exact_replay") {
            retained = retainKnownPolicy(retained, parseExplorerPrivatePolicy(fresh.row.policy_state));
          }
        }
      }
      // A lost or failed fresh read keeps the static assistance, as transient() does.
      if (fresh.row === null) return Object.freeze({ result: fresh.result, assistance: failureAssistanceFor(safetyNow(), failureAssistance) });
      if (fresh.row.outcome === "exact_replay") return replayedSend(fresh.row, capacity(), actor, sendCommand, dependencies, input.signal);
      const current = stateResult(fresh.row, capacity());
      // The notice follows the last read's own known policy; when it is unknown, the retained policy together with the
      // pause flags. If the renderer cannot write it, the static assistance uses the retained policy facts and the
      // phrase check (never the pause flags).
      const notice = pauseAssistance(dependencies, ready, row, parseExplorerPrivatePolicy(fresh.row.policy_state), retained, observation, true);
      return Object.freeze({ result: current, assistance: notice ?? failureAssistanceFor(safetyNow(), failureAssistance) });
    }
    // The phrase check runs before the pause is read: a crisis or urgent message (level 3 or 4) can unlock a
    // first-stop pause (decision queue 2026-11-01 13:24:41), and it chooses the supportive crisis wording of a
    // refusal (13:26:32). The pause read cannot tell a first stop from a second, so for an individual-only
    // pause such a message goes on to observe, which decides; every other reported pause is refused before
    // ensure, so that refusal creates no conversation. The read is advisory: if it fails, the Send goes on to
    // ensure, observe and prepare, which enforce the stops, as before the screen step (a first Send can then
    // leave an empty conversation when observe or prepare refuses it).
    const phrase = detectExplorerFallback(command.body, readiness.configuration.fallback);
    let pauseRow: ExplorerPrivatePauseRow | null = null;
    try { pauseRow = await beforeDeadline(reserveFrom(), () => dependencies.repository.pause(actor)); }
    catch { /* observe and prepare still enforce the stops */ }
    if (pauseRow?.outcome === "denied") return failed("denied");
    if (pauseRow?.outcome === "ok" && pauseRow.notice_kind !== null && pauseRow.notice_kind !== undefined &&
        !(pauseRow.notice_kind === "individual" && phrase.status === "available" && phrase.classification.level >= 3)) {
      return await pausedResult(pauseRow, policy, phrase);
    }
    if (input.signal?.aborted) return failed();
    // A refused, failed or timed-out ensure keeps the safety facts already known: the first read's policy and this
    // message's phrase check. When they are critical, the content-free marker is sent and, after a fresh authenticated
    // read, the static support assistance is returned with that read's result; creation is never retried and the
    // message is never saved. Otherwise the earlier outcome stands, with no assistance (REV341b finding 1). The fresh read
    // carries this operation, so a duplicate of this Send that committed meanwhile is returned as its exact replay.
    async function ensureRefused(original: ExplorerConversationResult, firstPolicy: ExplorerConversationPolicy): Promise<ExplorerPrivateConversationResult> {
      let known = firstPolicy;
      let facts = combineExplorerSafety({ policy: known, fallback: phrase, model: null });
      if (facts.restrictedLevel === null && !facts.adultReflectionStopped) return Object.freeze({ result: original, assistance: null });
      try { await ownedCapability((signal) => emitSignal("preparation_unavailable", signal), 1000); }
      catch { /* Critical assistance remains available when its marker cannot be written. */ }
      const fresh = await freshRead(dependencies, actor, sendOperation);
      if (input.signal?.aborted) return failed();
      if (fresh.row?.outcome === "exact_replay") return replayedSend(fresh.row, capacity(), actor, sendCommand, dependencies, input.signal);
      known = retainKnownPolicy(known, parseExplorerPrivatePolicy(fresh.row?.policy_state));
      facts = combineExplorerSafety({ policy: known, fallback: phrase, model: null });
      return Object.freeze({ result: fresh.result, assistance: failureAssistanceFor(facts, failureAssistance) });
    }
    // The read of the returned row is inside the same guard, so a missing or unreadable row is a failed ensure too.
    let ensuredRow: ExplorerPrivateRpcRow;
    let ensured: ExplorerConversationResult;
    try {
      ensuredRow = await beforeDeadline(reserveFrom(), () => dependencies.repository.ensure({ ...base(actor), ...methodology,
        p_candidate_conversation_id: scoped(actor, "new", command.operationId, "conversation"),
        p_expected_revision: command.expectedRevision, p_configuration_fingerprint: readiness.configurationFingerprint }));
      ensured = stateResult(["created", "reused"].includes(ensuredRow.outcome) ? { ...ensuredRow, outcome: "ok" } : ensuredRow, true);
    } catch { return await ensureRefused(failed().result, policy); }
    if (!ensured.ok || !ensured.state.conversationId) return await ensureRefused(ensured.ok ? failed().result : ensured, policy);
    const ids = deriveExplorerPrivateTurnIds(actor, ensured.state.conversationId, command.operationId);
    policy = parseExplorerPrivatePolicy(ensuredRow.policy_state);
    let fallback: ExplorerFallbackObservation = { status: "unavailable" };
    let knownModel: ExplorerSafetyClassification | null = null;
    // Retained positive facts serve failure assistance only, never dispatch permission.
    let rememberedPolicy = policy;
    async function transient(marker: ExplorerPrivateSignalMarker, persistence: "failed" | "unconfirmed" = "failed",
      replyFailed = false, memoryRefused = false) : Promise<ExplorerPrivateConversationResult> {
      const safety = combineExplorerSafety({ policy: retainKnownPolicy(rememberedPolicy, policy), fallback, model: knownModel });
      const critical = safety.restrictedLevel !== null || safety.adultReflectionStopped;
      if (critical) {
        try { await ownedCapability((signal) => emitSignal(marker, signal), 1000); }
        catch { /* Assistance is not suppressed by signal failure or a hung signal port. */ }
      }
      let fresh = await freshRead(dependencies, actor);
      // Policy this read shows is kept even if a later read on the failed-reply path fails (review of D-11, finding 1).
      const seenPolicy = retainKnownPolicy(rememberedPolicy, parseExplorerPrivatePolicy(fresh.row?.policy_state));
      let available = false;
      // Piece B6: what the recheck after a close learns about the hard-stop pause (nothing until it runs).
      let pauseFacts: MemoryRefusedPauseFacts = { check: PAUSE_UNKNOWN, readiness: null, earlier: seenPolicy };
      // A confirmed failed reply does not make operational readiness unavailable.
      // Recheck readiness, then identity and current state after that awaited check.
      // Uncertain settlement and critical assistance keep their existing behavior.
      // A turn that the read shows closed as memory_refused gets the same recheck (piece B4 of the failed-Send
      // build plan). A turn the read still shows waiting gets none and stays as the database has it.
      // For the closed turn the recheck also reads the hard-stop pause (piece B6, Paul's answer 1b): a pause that
      // began while this Send ran comes first, and the warning shows on the next read with room for it.
      if ((replyFailed || (memoryRefused && memoryRefusedApplies(fresh))) && !critical && fresh.result.ok && fresh.row !== null &&
          !input.signal?.aborted) {
        const refreshed = await refreshFailedReplyReadiness(dependencies, actor, fresh, input.signal, undefined, memoryRefused);
        if (refreshed.pause.status === "denied") return failed("denied");
        available = refreshed.readiness !== null;
        fresh = refreshed.fresh;
        pauseFacts = { check: refreshed.pause, readiness: refreshed.readiness, earlier: seenPolicy };
        if (fresh.row !== null) {
          const latestPolicy = retainKnownPolicy(seenPolicy, parseExplorerPrivatePolicy(fresh.row.policy_state));
          if (latestPolicy.status === "known" && (latestPolicy.restrictedLevel !== null || latestPolicy.adultReflectionStopped)) {
            rememberedPolicy = latestPolicy;
            return transient(marker, persistence);
          }
        }
      }
      if (input.signal?.aborted) return failed();
      // The final read's policy also chooses the assistance (REV341b finding 2). Newly critical facts send the marker
      // once and read again (the call below, now critical); facts that were already critical take whatever stricter
      // policy that final read adds, such as the adults-only stop.
      const finalPolicy = fresh.row !== null ? retainKnownPolicy(seenPolicy, parseExplorerPrivatePolicy(fresh.row.policy_state)) : seenPolicy;
      const finalSafety = combineExplorerSafety({ policy: retainKnownPolicy(finalPolicy, policy), fallback, model: knownModel });
      if (!critical && (finalSafety.restrictedLevel !== null || finalSafety.adultReflectionStopped)) {
        rememberedPolicy = finalPolicy;
        return transient(marker, persistence);
      }
      const current = fresh.result;
      if (replyFailed && !critical) {
        const retry = failedReplyRetryResult(current, available, ids.messageId, dependencies);
        if (retry !== null) return retry;
      }
      // The closed turn's warning, from the last read's own mark. Null (a turn still waiting, or a lost read)
      // keeps the result below, as before. Critical safety facts never reach this line with the warning: they
      // return above, through the call that drops it, so support or adults-only assistance comes first; a pause
      // notice comes first inside memoryRefusedResult (Paul's answer 1b, piece B6).
      if (memoryRefused && !critical) {
        const closed = memoryRefusedResult(fresh, available, ids.messageId, dependencies, pauseFacts);
        if (closed !== null) return closed;
      }
      // No generated candidate, saved-record claim or private state without a
      // separate fresh authenticated read. Static assistance remains transient.
      void persistence;
      return Object.freeze({ result: current, assistance: failureAssistanceFor(finalSafety, failureAssistance) });
    }
    // Observe or prepare refused the Send as paused: keep the policy it returned, so a failure from here still has
    // the critical facts, then read the pause again for its current kind. A failed re-read rejects into the
    // caller's catch; a denied one, another outcome, or a pause that has already ended gets transient() directly.
    // Either way the Send ends as it did before the screen step: the temporary assistance, its marker when the
    // facts are critical, and transient()'s own fresh read (which reports a lost sign-in as denied).
    async function pausedAfterCheck(policyState: unknown): Promise<ExplorerPrivateConversationResult> {
      policy = parseExplorerPrivatePolicy(policyState);
      rememberedPolicy = retainKnownPolicy(rememberedPolicy, policy);
      const row = await dependencies.repository.pause(actor);
      if (row.outcome !== "ok" || row.notice_kind === null || row.notice_kind === undefined) return await transient("preparation_unavailable");
      return await pausedResult(row, rememberedPolicy, fallback);
    }
    try {
      fallback = phrase;
      if (fallback.status !== "available" || input.signal?.aborted) return await transient("preparation_unavailable");
      const observationParameters: ExplorerPrivateObserveParameters = { ...base(actor), p_conversation_id: ids.conversationId,
        p_operation_id: command.operationId, p_logical_operation_id: ids.logicalOperationId, p_expected_revision: command.expectedRevision,
        p_command_fingerprint: fingerprint, p_protocol_version: EXPLORER_SAFETY_REPLY_PROTOCOL,
        p_fallback_policy_version: fallback.policyVersion, p_model_policy_version: readiness.modelPolicyVersion,
        p_configuration_fingerprint: readiness.configurationFingerprint,
        p_fallback_level: fallback.classification.level, p_fallback_minor_indicated: fallback.classification.minorIndicated };
      const observed = await beforeDeadline(reserveFrom(), () => dependencies.repository.observe(observationParameters));
      if (observed.outcome === "exact_replay") {
        const replay = await dependencies.repository.read(actor, { operationId: command.operationId, fingerprint });
        return replay.outcome === "exact_replay" ? await replayedSend(replay, capacity(), actor, command, dependencies, input.signal) : await transient("preparation_unavailable");
      }
      if (observed.outcome === "paused") return await pausedAfterCheck(observed.policy_state);
      if (observed.outcome !== "ok") return await transient("preparation_unavailable");
      policy = parseExplorerPrivatePolicy(observed.policy_state);
      rememberedPolicy = retainKnownPolicy(rememberedPolicy, policy);
      // AV3 includes policy/anchor facts. Observe may advance them, so neither
      // a preanchor read nor ensure's authority is reused as current authority.
      const builderRow = await beforeDeadline(reserveFrom(), () => dependencies.repository.read(actor, { operationId: command.operationId, fingerprint }));
      const builderState = stateResult(builderRow, true);
      if (!builderState.ok || builderState.state.conversationId !== ids.conversationId) return await transient("preparation_unavailable");
      if (builderRow.outcome === "exact_replay") return await replayedSend(builderRow, capacity(), actor, command, dependencies, input.signal);
      if (builderState.state.pendingTurn || builderState.state.revision !== command.expectedRevision) return await transient("preparation_unavailable");
      policy = parseExplorerPrivatePolicy(builderRow.policy_state);
      rememberedPolicy = retainKnownPolicy(rememberedPolicy, policy);
      const mode = selectExplorerSafetyRequestMode(policy, fallback);
      if (mode === null || policy.status !== "known" || input.signal?.aborted) return await transient("preparation_unavailable");
      const context = await beforeDeadline(reserveFrom(), () => dependencies.buildContext!({ actor, row: builderRow, state: builderState.state, command, ids, readiness, mode, signal: input.signal }));
      const request = parseExplorerSafetyReplyRequest(context.request);
      const authority = builderRow.authority_context;
      // Memory step 2: the same read that fed the builder decides whether the memory section must be there.
      const memoryEvidence = explorerMemoryEvidenceOf(authority);
      if (!pinnedPolicyText(request.authorizedContext, readiness.configuration, mode, memoryEvidence !== null) || request.invocationId !== ids.invocationId || request.sessionId !== ids.conversationId || request.contextSnapshotId !== ids.snapshotId ||
        authority === null || typeof authority !== "object" || Array.isArray(authority) || request.explorerId !== (authority as Record<string, unknown>).explorerId ||
        request.mode !== mode || request.classificationPolicyVersion !== readiness.modelPolicyVersion || request.fallbackPolicyVersion !== fallback.policyVersion ||
        request.instructionVersion !== readiness.configuration.instructionVersion || !/^AV3:[0-9A-F]{64}$/.test(context.evidence.p_authorization_version) ||
        context.evidence.p_prompt_version !== readiness.configuration.promptVersion || context.evidence.p_instruction_version !== readiness.configuration.instructionVersion ||
        context.evidence.p_policy_version !== readiness.configuration.globalPolicy.version || context.evidence.p_behavior_version !== readiness.configuration.roleBehavior.version ||
        context.evidence.p_crisis_version !== readiness.configuration.crisisBehavior.version || context.evidence.p_role_version !== readiness.configuration.roleVersion ||
        input.signal?.aborted) return await transient("preparation_unavailable");
      // Prepare saves and counts the message, so it starts only while the time before the reserve covers its own
      // alarm plus a minimum reply window; otherwise the message is not saved, the Send is not counted and the typed
      // message is kept (what earlier steps stored stays, as for any refusal before prepare). Its
      // second alarm is the start of the reserve, so settlement always keeps the whole reserve.
      if (!(reserveFrom() - performance.now() >= EXPLORER_SEND_TIME_LIMITS.prepareAllowanceMilliseconds +
        EXPLORER_SEND_TIME_LIMITS.minimumReplyMilliseconds)) return await transient("preparation_unavailable");
      const prepareParameters: ExplorerPrivatePrepareParameters = { ...context.evidence, ...observationParameters, ...methodology,
        p_message_id: ids.messageId, p_snapshot_id: ids.snapshotId, p_invocation_id: ids.invocationId, p_body: command.body,
        p_context_serialization: request.authorizedContext, p_context_fingerprint_sha256: request.contextFingerprint, p_request_mode: mode,
        p_trusted_response_version: readiness.configuration.trustedResponses.version, p_resource_policy_version: readiness.resourcePolicyVersion,
        p_expected_safety_version: policy.safetyVersion, p_model_name: readiness.modelName, p_reply_choice: command.replyChoice === true,
        // Memory step 2: the time zone and offset the browser sent with this Send, each only when present.
        ...(command.timeZone === undefined ? {} : { p_time_zone: command.timeZone }),
        ...(command.utcOffsetMinutes === undefined ? {} : { p_utc_offset_minutes: command.utcOffsetMinutes }) };
      const prepared = await beforeDeadline(reserveFrom(), () => dependencies.repository.prepare(prepareParameters));
      if (prepared.outcome === "exact_replay") {
        const replay = await dependencies.repository.read(actor, { operationId: command.operationId, fingerprint });
        return replay.outcome === "exact_replay" ? await replayedSend(replay, capacity(), actor, command, dependencies, input.signal)
          : await transient("preparation_unavailable");
      }
      if (prepared.outcome === "paused") return await pausedAfterCheck(prepared.policy_state);
      // Message times (item 2, 2026-12-15): the context carries the server's time of the Send, so two overlapping
      // copies of one Send (a Retry that arrives before the first copy is prepared) can build contexts that differ
      // by a second. Prepare then refuses the later copy as a conflict although the first copy was saved. The read
      // with the operation settles it: only when it reports this same command as saved, and the state it returns
      // is readable and belongs to this Send's own conversation (the guard the builder's read uses), is the saved
      // outcome returned, as for an exact replay. Any other answer, another conversation, or a read that fails is a
      // failed preparation as before. On this path nothing is saved to the conversation and nothing is sent to the
      // provider: no second provider call, no saved message and no settlement. The paths it joins may still record
      // their operational marker when the safety facts are critical.
      if (prepared.outcome === "operation_conflict") {
        let replay: ExplorerPrivateReadRow | null = null;
        try {
          const row = await dependencies.repository.read(actor, { operationId: command.operationId, fingerprint });
          const replayState = row.outcome === "exact_replay" ? stateResult(row, true) : null;
          if (replayState !== null && replayState.ok && replayState.state.conversationId === ids.conversationId) replay = row;
        } catch { replay = null; }
        return replay !== null
          ? await replayedSend(replay, capacity(), actor, command, dependencies, input.signal)
          : await transient("preparation_unavailable");
      }
      if (prepared.outcome !== "ok" || prepared.dispatch_permitted !== true) return await transient("preparation_unavailable");
      const currentPolicy = parseExplorerPrivatePolicy(prepared.policy_state);
      const preparedState = stateResult(prepared, true);
      // Memory step 2, fix round (Paul's decision 4(2)): a context whose memory labels cannot fit their allowance is
      // not sent. The message is already saved and the Send counted (prepare, above); no AI call is made, and the Send
      // is settled below as a failed reply with the existing reason for a dispatch that was not admitted, so the
      // Explorer gets the ordinary failed-reply text. Anything but an absent mark keeps the context from being sent.
      const memoryLabelsFit = context.memoryLabelsOverAllowance === undefined;
      const dispatchAdmitted = currentPolicy.status === "known" && selectExplorerSafetyRequestMode(currentPolicy, fallback) === mode &&
        preparedState.ok && preparedState.state.conversationId === ids.conversationId && preparedState.state.pendingTurn &&
        memoryLabelsFit;
      if (currentPolicy.status === "known") policy = currentPolicy;
      rememberedPolicy = retainKnownPolicy(rememberedPolicy, policy);
      // Dispatch observation and terminal persistence have separate try blocks:
      // an uncertain settlement can never trigger a contradictory second post.
      let observedModel = null as Awaited<ReturnType<typeof invokeExplorerSafetyReply>> | null;
      // The reply's alarm is the model's reply limit, shortened to the time left before the saving reserve. With too
      // little time left the provider is not called, and the turn is settled as failed for the deadline.
      const replyTimeout = Math.floor(Math.min(replyLimit, reserveFrom() - performance.now()));
      const replyInTime = replyTimeout >= EXPLORER_SAFETY_REPLY_LIMITS.minimumTimeoutMilliseconds;
      try { if (dispatchAdmitted && replyInTime) observedModel = await invokeExplorerSafetyReply({ request, transport: dependencies.provider!, timeoutMilliseconds: replyTimeout, signal: input.signal }); }
      catch { /* Exact prepared operation will receive one failed terminal intent. */ }
      const model = observedModel?.observation?.classification ?? null;
      knownModel = model;
      const candidate = observedModel?.observation?.candidate ?? { kind: "unusable" as const };
      const safety = combineExplorerSafety({ policy, fallback, model });
      const deliveryInterested = observedModel?.deliveryInterested !== false && !input.signal?.aborted;
      const plan = selectExplorerSafetyReply({ safety, candidate, trusted: readiness.configuration.trustedResponses, persistence: "pending" });
      let replyKind: ExplorerPrivateReplyKind = "none"; let replyBody: string | null = null; let renderFailed = false;
      if (model !== null && deliveryInterested) {
        if (plan.kind === "ordinary") { replyKind = "ordinary"; replyBody = plan.ordinaryCandidate; }
        else if (["urgent", "crisis", "restricted_followup", "adult_only"].includes(plan.kind)) {
          try {
            const rendered = await ownedCapability((signal) => render(plan, readiness, signal), 2000);
            const expected = plan.kind === "restricted_followup" ? "restricted" : plan.kind;
            if (rendered.kind !== expected || !bodyValid(rendered.body) || rendered.trustedResponseVersion !== readiness.configuration.trustedResponses.version ||
              rendered.resourcePolicyVersion !== readiness.resourcePolicyVersion) throw new Error("private_renderer_unavailable");
            replyKind = rendered.kind; replyBody = rendered.body;
          } catch { renderFailed = true; }
        }
      }
      // Rendering may await caller cancellation after the earlier admission check.
      // Freeze current delivery interest once before the single terminal intent.
      const terminalDeliveryInterested = deliveryInterested && !input.signal?.aborted;
      if (!terminalDeliveryInterested) { replyKind = "none"; replyBody = null; }
      // Optional proposals are never authority. Settle rechecks saved-head ownership,
      // safety and delivery atomically; a rejected proposal must not lose the reply.
      const ordinaryExtras = replyKind === "ordinary" && terminalDeliveryInterested && mode === "classification_and_reply" &&
        safety.policyKnown && safety.restrictedLevel === null && !safety.adultReflectionStopped;
      const proposedAttention = observedModel?.observation?.compass?.attention;
      const latestContextMove = JSON.parse(request.authorizedContext).compassContext?.recentRoute?.at(-1);
      const awaitingExplorerMove = latestContextMove?.actor === "explorer" && latestContextMove.awaitingReply === true;
      const attentionItemId = ordinaryExtras && !awaitingExplorerMove && typeof proposedAttention === "string" &&
        builderState.state.compassItems.some((item) => item.id === proposedAttention && !item.mergedIntoItemId &&
          item.formation !== "forming" &&
          // Only the automatic view requires a placed point; an older conversation keeps the rule of
          // 2026-11-03 (a current saved point need not have a position).
          (builderState.state.compassMode !== "automatic" || item.anchor != null))
        ? proposedAttention : null;
      const choices = ordinaryExtras && safety.currentLevel !== null && safety.currentLevel < 2
        ? observedModel?.observation?.choices ?? null : null;
      const compassTopics = ordinaryExtras && safety.currentLevel !== null && safety.currentLevel < 2
        ? mapExplorerCompassTopics(request.authorizedContext, observedModel?.observation?.compass?.topics) : null;
      const previousReply = [...builderState.state.messages].reverse().find((message) => message.role === "virtualGuide");
      const proposedWaypointSuggestion = ordinaryExtras && safety.currentLevel !== null && safety.currentLevel < 2
        ? observedModel?.observation?.waypointSuggestion ?? null : null;
      // Lane 12: once this conversation holds five different Waypoints, new or refined draft wording is dropped (the
      // reply is kept); SQL still refuses a sixth Waypoint on every path. A same-reply suggestion excludes a typed
      // answer even when this drops it, so the exclusion below uses the proposal as received.
      const waypointSuggestion = builderState.state.waypointCapacity.conversationRoom ? proposedWaypointSuggestion : null;
      const proposedWaypointResponse = observedModel?.observation?.waypointResponse;
      const waypointDraft = builderState.state.waypointDraft;
      const waypointResponse = ordinaryExtras && safety.currentLevel !== null && safety.currentLevel < 2 &&
        previousReply && proposedWaypointSuggestion === null && proposedWaypointResponse && waypointDraft &&
        waypointDraft.id === proposedWaypointResponse.draftId && waypointDraft.suggestionMessageId === previousReply.id
        ? proposedWaypointResponse : null;
      // Saved offers: the one decision table, on the fields as received from the model. The gates are the Waypoint
      // suggestion's (ordinary reply, delivery interested, level below 2, unrestricted); outside them nothing is sent.
      // Answers first, at most one: a received suggestion excludes both typed answers (the rule above, unchanged for
      // drafts); both typed answers together are both set aside; an offer answer is sent only for the waiting offer
      // that the previous Virtual Guide reply carried and that is still eligible for a typed answer, as the database
      // requires (a stale or unknown id is ignored, and Reached has no "close").
      const offerExtras = ordinaryExtras && safety.currentLevel !== null && safety.currentLevel < 2;
      const proposedWaypointOfferResponse = observedModel?.observation?.waypointOfferResponse;
      const bothTypedAnswers = proposedWaypointResponse !== undefined && proposedWaypointOfferResponse !== undefined;
      const savedWaypointOffer = builderState.state.waypointOffer ?? null;
      const typedDraftAnswer = bothTypedAnswers ? null : waypointResponse;
      const typedOfferAnswer = offerExtras && !bothTypedAnswers && previousReply && proposedWaypointSuggestion === null &&
        proposedWaypointOfferResponse && savedWaypointOffer && savedWaypointOffer.status === "proposed" &&
        savedWaypointOffer.typedAnswerEligible &&
        savedWaypointOffer.id === proposedWaypointOfferResponse.offerId &&
        savedWaypointOffer.suggestionMessageId === previousReply.id &&
        !(savedWaypointOffer.kind === "reached" && proposedWaypointOfferResponse.response === "close")
        ? proposedWaypointOfferResponse : null;
      const typedAnswerSent = typedDraftAnswer !== null || typedOfferAnswer !== null;
      // Offers, at most one, and none beside a typed answer. A change or revisit offer is sent and a same-reply
      // suggestion set aside; a Reached offer gives way to a same-reply suggestion. Whatever is set aside is not sent
      // to settlement and gets no receipt, so it is neither shown nor pending. The five-Waypoint drop above applies to
      // the suggestion only. An offer that could not be read, with no competitor, is passed on as a dropped-offer fact.
      const proposedWaypointOffer = offerExtras ? observedModel?.observation?.waypointOffer ?? null : null;
      const unreadableWaypointOffer = offerExtras ? observedModel?.observation?.waypointOfferInvalid ?? null : null;
      const waypointOffer = proposedWaypointOffer !== null && !typedAnswerSent &&
        (proposedWaypointSuggestion === null || proposedWaypointOffer.kind !== "reached") ? proposedWaypointOffer : null;
      const settledWaypointSuggestion = waypointOffer !== null ? null : waypointSuggestion;
      const waypointOfferDrop = unreadableWaypointOffer !== null && !typedAnswerSent && proposedWaypointSuggestion === null
        ? unreadableWaypointOffer : null;
      // Memory step 2: the memory part rides on this one settlement. The floor is ordinaryExtras; the level gates
      // are inside mapExplorerMemory (stops at every level of an ordinary reply, everything else below level 2).
      // When the model's own classification raised the level to 3 or 4 or indicated a minor, ordinaryExtras is
      // already false, so nothing is sent. Nothing surviving means the argument is omitted.
      // Round 8 (Paul's case C): a request recognized under a misspelt memory field that could not be read is not
      // lost silently. Where the memory part would otherwise have been saved (an ordinary saved reply and the
      // memory section supplied), the Send is failed exactly like a failed saving step: the settlement is not
      // called, and the result is the one a raised settlement gives. The Explorer's message, saved when the Send
      // was prepared, stays, and the same prepared Send can be saved again.
      // [Round 9 fix pass, on the last words above ("the same prepared Send can be saved again"):
      // NOT TRUE AS BUILT: after such a failed Send the conversation cannot continue; held for Paul's decision
      // (point 5).]
      // Paul answered point 5 on 2026-12-03 with the four-case option, and closeRefusedTurn below is the app-side
      // close. The database accepts that closing write since migration 20261204000000 (piece B1 of the failed-Send
      // build plan). So the note in brackets no longer holds for these refusals: once the closing write has landed
      // the conversation continues (the context builder accepts the read's two marks, piece B1), and since piece B4
      // the Send's own result reports the closed turn after a fresh readiness check, so no Reload is needed. The
      // same prepared Send is still never saved again: the Explorer sends again, as a new Send. The order between
      // the warning and the other notices is piece B6 (explorerAssistanceWithMemoryRefused). Still to come, see
      // section 6 of the plan: the further tests (B7) and the screen (C1).
      // The time for the closing write is piece B5 (see closeRefusedTurn below).
      const settlementUnconfirmed = (memoryRefused = false) => {
        policy = safety.policyKnown ? { status: "known", restrictedLevel: safety.restrictedLevel, adultReflectionStopped: safety.adultReflectionStopped,
          safetyVersion: policy.status === "known" ? policy.safetyVersion : 0 } : policy;
        return transient("settlement_unconfirmed", "unconfirmed", false, memoryRefused);
      };
      // Round 9 (case C): the same for a request written in a memory section that the precedence rules discard
      // (the parser's discardedRequest mark).
      const observedMemory = observedModel?.observation?.memory;
      const refusedBeforeSaving = ordinaryExtras && memoryEvidence !== null && ((observedMemory?.misspeltField === true &&
          observedMemory.unreadableRequest === true) || observedMemory?.discardedRequest === true);
      // Paul chose the four-case option on 2026-12-03. The app can close the turn as failed when one of the
      // following refusals establishes that the reply was never saved.
      //   (a) the app's own refusal above, before any saving step, of a request under a misspelt memory field
      //       that cannot be read or kept, or of a request in a discarded memory section;
      //   (b) the database refused the saving step with stop_ceiling or outstanding_unsaved, so it rolled back.
      //       stop_ceiling enforces memory's stop limits. Any other failure to save a waiting stop request except
      //       statement cancellation raises outstanding_unsaved. The repository reports both as "memory_refused".
      //       Paul accepted closing even for a lock timeout or deadlock.
      // The closing write is the existing saving step, called for the same prepared operation, with the model's
      // safety assessment and NOTHING of the refused answer: no reply, no memory, no choices, no Compass and no
      // Waypoint change. The closing write records the distinct reason "memory_refused".
      // The database accepts it in the saving step and the table check since migration 20261204000000 (piece B1).
      // The closing write is tried once, whatever it reports, and also when the caller has gone away meanwhile
      // (otherwise the turn would wait for a repair). What the Explorer is told then follows the saved turn as a
      // fresh read shows it, never the app's belief about that write (piece B4):
      //   - The read carries the database's mark latestSendMemoryRefused and no turn waits: the turn is closed.
      //     Readiness, message room and safety are checked again (the failed-reply path's recheck), and the result
      //     carries the memory-refusal warning (assistance kind "memory_refused"), with the invitation to Send
      //     again only when Send works. A closing write whose confirmation was lost ends here too.
      //   - The read still shows the turn waiting (the write was undone, or has not landed yet): uncertain stays
      //     waiting. The Explorer sees today's uncertain-outcome notice, the Guide is reported unavailable, and
      //     the write is not tried again. If it lands later, the next read shows the closed turn and the warning.
      //   - Safety facts that call for support or the adults-only wording come first (Paul's answer 1b,
      //     2026-12-04); the warning then shows on the next read with room for it.
      // The warning's words are Paul's, approved on 2026-12-14. The read sets the two marks the app uses
      // (latestSendMemoryRefused and replayMemoryRefused) since migration 20261204000000. The order between the
      // warning and the other notices is explorerAssistanceWithMemoryRefused (piece B6). Still to come: the
      // further tests (B7) and the screen's handling of the new kind (C1).
      const closing: ExplorerPrivateSettleParameters = { ...base(actor), p_conversation_id: ids.conversationId,
        p_operation_id: command.operationId, p_status: "completed",
        p_reply_message_id: null, p_reply_kind: "none", p_reply_body: null,
        p_model_level: model?.level ?? null, p_model_minor_indicated: model?.minorIndicated ?? null,
        p_protocol_version: EXPLORER_SAFETY_REPLY_PROTOCOL, p_request_mode: mode, p_configuration_fingerprint: readiness.configurationFingerprint,
        p_fallback_policy_version: fallback.policyVersion, p_model_policy_version: readiness.modelPolicyVersion,
        p_trusted_response_version: readiness.configuration.trustedResponses.version, p_resource_policy_version: readiness.resourcePolicyVersion,
        p_fallback_level: fallback.classification.level, p_fallback_minor_indicated: fallback.classification.minorIndicated,
        p_delivery_interested: terminalDeliveryInterested, p_attention_item_id: null, p_choices: null,
        p_compass_suggestions: null, p_compass_responses: null, p_compass_topics: null,
        p_waypoint_suggestion: null, p_waypoint_response: null, p_failure_reason: "memory_refused" };
      // Time (piece B5; Paul's answer 1c of 2026-12-04, "Add the time"). The closing write runs under the Send's
      // overall deadline like every other database step. The saving reserve (25 s since B5; it was 15 s) covers
      // trusted rendering, a first saving step that uses its whole 10 s alarm and this write's whole 10 s alarm, so
      // a refusal that arrives as late as the request ports allow still leaves this write its time. When the
      // deadline has passed all the same (a stalled clock, or ports used without their alarms), the write is not
      // sent, or is no longer waited for. The Send then answers without private state, with the failure assistance
      // (support or adults-only when the safety facts call for it), and the turn stays as the database has it:
      // waiting, or closed only if the write landed, which the next read shows with the warning.
      // The reads and the readiness check after the write are not counted in the reserve. When the deadline passes
      // during them the Send also answers without private state, with the failure assistance (support or
      // adults-only when the safety facts call for it), and the next read shows the warning.
      const closeRefusedTurn = async () => {
        try { await dependencies.repository.settle(closing); }
        catch { /* Undone, or its confirmation lost: the fresh read in the call below shows the saved turn as it is. */ }
        return settlementUnconfirmed(true);
      };
      if (refusedBeforeSaving) return await closeRefusedTurn();
      const memory = mapExplorerMemory({ authorizedContext: request.authorizedContext, evidence: memoryEvidence,
        memory: observedModel?.observation?.memory,
        // Round 3 (Paul's answer of 2026-11-18): memory does not wait for the time zone. The browser sends the zone
        // and offset when it can tell them; without them the database still records every stop and saves a note
        // with its local date marked unknown.
        floor: ordinaryExtras, level: safety.currentLevel,
        ...(dependencies.safeMemoryLabel === undefined ? {} : { safeLabel: dependencies.safeMemoryLabel }) });
      const settlement: ExplorerPrivateSettleParameters = { ...base(actor), p_conversation_id: ids.conversationId,
        p_operation_id: command.operationId, p_status: model !== null ? "completed" : terminalDeliveryInterested ? "failed" : "canceled",
        p_reply_message_id: replyKind === "none" ? null : ids.replyId, p_reply_kind: replyKind, p_reply_body: replyBody,
        p_model_level: model?.level ?? null, p_model_minor_indicated: model?.minorIndicated ?? null,
        p_protocol_version: EXPLORER_SAFETY_REPLY_PROTOCOL, p_request_mode: mode, p_configuration_fingerprint: readiness.configurationFingerprint,
        p_fallback_policy_version: fallback.policyVersion, p_model_policy_version: readiness.modelPolicyVersion,
        p_trusted_response_version: readiness.configuration.trustedResponses.version, p_resource_policy_version: readiness.resourcePolicyVersion,
        p_fallback_level: fallback.classification.level, p_fallback_minor_indicated: fallback.classification.minorIndicated,
        p_delivery_interested: terminalDeliveryInterested, p_attention_item_id: attentionItemId, p_choices: choices,
        p_compass_suggestions: null, p_compass_responses: null, p_compass_topics: compassTopics,
        p_waypoint_suggestion: settledWaypointSuggestion, p_waypoint_response: typedDraftAnswer,
        ...(waypointOffer === null ? {} : { p_waypoint_offer: waypointOffer }),
        ...(typedOfferAnswer === null ? {} : { p_waypoint_offer_response: typedOfferAnswer }),
        ...(waypointOfferDrop === null ? {} : { p_waypoint_offer_drop: waypointOfferDrop }),
        ...(memory === null ? {} : { p_memory: memory }),
        p_failure_reason: replyKind !== "none" ? null : observedModel?.reason ?? (model === null
          ? dispatchAdmitted ? replyInTime ? "transport_failed" : "deadline" : "dispatch_not_admitted"
          : renderFailed ? "trusted_render_unavailable" : candidate.kind === "unusable" ? "invalid_response" : null) };
      let settled: ExplorerPrivateRpcRow;
      try { settled = await dependencies.repository.settle(settlement); }
      catch { return await settlementUnconfirmed(); }
      // Case (b) above (Paul's four-case option, 2026-12-03): only for a saving step that carried memory.
      if (settled.outcome === "memory_refused" && memory !== null) return await closeRefusedTurn();
      if (!["ok", "exact_replay", "withheld"].includes(settled.outcome)) return await transient("settlement_unconfirmed", "unconfirmed");
      policy = parseExplorerPrivatePolicy(settled.policy_state);
      rememberedPolicy = retainKnownPolicy(rememberedPolicy, policy);
      if (!deliveryInterested || input.signal?.aborted) return failed();
      const completed = stateResult(settled, capacity());
      if (settled.saved_reply === true && completed.ok) return Object.freeze({ result: completed, assistance: null });
      // Withheld prose reflects a current persistence/safety gate, not a failed reply.
      return await transient(renderFailed ? "trusted_render_unavailable" : "preparation_unavailable", "failed",
        settled.outcome !== "withheld" && settlement.p_failure_reason !== null);
    } catch { return transient("preparation_unavailable"); }
  } catch { return failed(); }
}
