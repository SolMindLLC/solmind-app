"use client";

import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  EXPLORER_CONVERSATION_LIMITS,
  readExplorerSendTimeZone,
  waypointHasCapacity,
  type ExplorerConversationCommand,
  type ExplorerConversationError,
  type ExplorerConversationState,
  type ExplorerWaypointOfferKind,
} from "@/lib/solmind/explorerConversationContract";
import { EXPLORER_FAILED_REPLY_BUTTON_NOTE, EXPLORER_MEMORY_REFUSED_BUTTON_NOTE, EXPLORER_MEMORY_REFUSED_RETRY_DRAFT,
  EXPLORER_MEMORY_REFUSED_WARNING_DRAFT, parseExplorerPrivateConversationResponse,
  type ExplorerPrivateConversationResponse, type ExplorerPrivateAssistance } from "@/lib/solmind/explorerPrivateConversationResponse";
import { RELOAD_CHECKING_TEXT } from "@/lib/solmind/explorerConversationConnectedScreen";
import { announceSendAccepted } from "./conversationAppFocus";
import { ExplorerConversationConnectedScreen } from "./ExplorerConversationConnectedScreen";
import type { ExplorerConversationFormationIntent } from "./ExplorerConversationFormation";
import { COMPASS_SUGGESTION_REPLY_LABELS } from "@/lib/solmind/explorerCompassSuggestionReplies";
import { latestReplyChoices } from "@/lib/solmind/explorerReplyChoices";
import { completeWaypointDraft, waypointLimitReached } from "@/lib/solmind/explorerWaypointDraft";
import { latestVirtualGuideReplyId, waypointDraftFollowUpAllowed, waypointOfferAnswerAllowed,
  waypointOfferEarlierSavedLine, waypointOfferFollowUpAllowed, type WaypointAnswerPins } from "@/lib/solmind/explorerWaypointOffer";
import { EXPLORER_TOUR_CHOICE } from "@/lib/solmind/explorerConversationTour";
import { useExplorerEarlyTestNoticeRecheck } from "@/lib/solmind/explorerEarlyTestNoticeRecheck";
import { EXPLORER_SEND_SCREEN_LIMIT_MILLISECONDS } from "@/lib/solmind/explorerSendScreenLimit";

const STATE_PATH = "/explorer/conversation/state";
const COMMAND_PATH = "/explorer/conversation/commands";
// The state read and the commands other than Send. A Send waits longer, past the server's overall Send deadline
// (correction D-12, 2026-11-09).
const RESPONSE_BUDGET_MS = 70_000;
const RESULT_CHARACTER_LIMIT = 1_200_000;
const REQUEST_BYTE_LIMIT = 16_384;

type CommandIntent = ExplorerConversationFormationIntent | Readonly<{ kind: "send"; body: string }> |
  Readonly<{ kind: "end_conversation"; conversationId: string }> |
  Readonly<{ kind: "suggestion_follow_up"; response: "right" | "close" | "not_it"; wording: string }> |
  Readonly<{ kind: "reply_choice"; label: string }>;
// For a button "That's right" on an offer: the kind and the title its box showed at the press (decision 5 of the
// 2026-11-16 21:52:56 sheet), kept with the pending command through every Retry. earlierAnswer rides on the
// automatic follow-up of an answer that was confirmed on a Retry (REV488 finding 1), with that offer's id.
type AnsweredOffer = Readonly<{ kind: ExplorerWaypointOfferKind; title: string }>;
type EarlierAnswer = Readonly<{ offerId: string; kind: ExplorerWaypointOfferKind; title: string }>;
type PendingCommand = Readonly<{ command: ExplorerConversationCommand; body: string; intent: CommandIntent;
  suggestionWording: string | null; pins: WaypointAnswerPins | null; answeredOffer: AnsweredOffer | null;
  earlierAnswer: EarlierAnswer | null }>;

function prepareCommand(intent: CommandIntent, expectedRevision: number, suggestionWording: string | null = null,
  pins: WaypointAnswerPins | null = null, answeredOffer: AnsweredOffer | null = null,
  earlierAnswer: EarlierAnswer | null = null): PendingCommand | null {
  const wireIntent = intent.kind === "suggestion_follow_up"
    ? { kind: "send" as const, body: `${COMPASS_SUGGESTION_REPLY_LABELS[intent.response]}: "${intent.wording}"` }
    : intent.kind === "reply_choice" ? { kind: "send" as const, body: intent.label, replyChoice: true as const } : intent;
  // Memory step 2: every Send carries the browser's time zone and offset when it can tell them (no screen text).
  const command: ExplorerConversationCommand = Object.freeze({
    ...wireIntent, ...(wireIntent.kind === "send" ? readExplorerSendTimeZone() : {}),
    operationId: crypto.randomUUID(), expectedRevision,
  });
  const body = JSON.stringify(command);
  return new TextEncoder().encode(body).byteLength > REQUEST_BYTE_LIMIT ? null
    : Object.freeze({ command, body, intent, suggestionWording, pins, answeredOffer, earlierAnswer });
}

/** Decode before rendering; a malformed or non-success HTTP success is uncertain. */
async function readResult(response: Response): Promise<ExplorerPrivateConversationResponse | null> {
  if (response.redirected || !/^application\/json(?:\s*;|$)/i.test(response.headers.get("content-type") ?? "")) return null;
  const text = await response.text();
  if (text.length > RESULT_CHARACTER_LIMIT) return null;
  let result: ExplorerPrivateConversationResponse | null;
  try { result = parseExplorerPrivateConversationResponse(JSON.parse(text) as unknown); }
  catch { return null; }
  if (result?.result.ok && !response.ok) return null;
  return result;
}

function errorCopy(error: ExplorerConversationError): string {
  switch (error) {
    case "denied": return "This conversation is not available in your current session. Sign in again to continue.";
    case "refresh_required": return "Your conversation has changed. Reload the saved conversation before making another change.";
    case "provider_unavailable": return "The SolMind Virtual Guide is unavailable. No new message or reply has been confirmed saved.";
    case "unavailable": return "The conversation could not be loaded. Please try again.";
  }
}

/** Authenticated feature routes own all authority and persistence. Replies appear only after the server returns them.
 * While a Send is awaited, its words appear as being sent, never as saved. */
export function ExplorerConversation() {
  const notifyExplorerEarlyTestNoticeRecheck = useExplorerEarlyTestNoticeRecheck();
  const [state, setState] = useState<ExplorerConversationState | null>(null);
  const [busy, setBusy] = useState(true);
  const [sendingMessage, setSendingMessage] = useState<string | null>(null);
  const [sendingFromComposer, setSendingFromComposer] = useState(false);
  const awaitingReply = sendingMessage !== null;
  const [error, setError] = useState<ExplorerConversationError | null>(null);
  const [uncertain, setUncertain] = useState(false);
  const [draft, setDraft] = useState("");
  const [draftError, setDraftError] = useState("");
  // The earlier answer's status line after a Retry (offers build); the two "up to date" sentences are replaced by
  // the strip's light (compact header, 2026-11-16).
  const [notice, setNotice] = useState("");
  const [assistance, setAssistance] = useState<ExplorerPrivateAssistance | null>(null);
  const [endReview, setEndReview] = useState<Readonly<{ conversationId: string; revision: number }> | null>(null);
  const [sendSequence, setSendSequence] = useState(0);
  // Display only: the saved offer whose button answer is in flight, for its box's "Saving..." line.
  const [savingOfferId, setSavingOfferId] = useState<string | null>(null);
  // "Last check confirmed": starts false and is written only inside the accepted-response guards of load and
  // dispatch below. Nothing else writes it: not the start of a read or a change, not leaving the page, not Retry.
  const [lastCheckConfirmed, setLastCheckConfirmed] = useState(false);
  // Display only: the request in flight is a read (screen open or Reload), not a change; it picks the busy sentence.
  const [reading, setReading] = useState(true);
  const stateRef = useRef<ExplorerConversationState | null>(null);
  // The notice on screen, also kept here so that a command can tell whether the memory-refusal warning shows
  // (failed-Send build, piece C1). Every change of the notice goes through showAssistance below.
  const assistanceRef = useRef<ExplorerPrivateAssistance | null>(null);
  const busyRef = useRef(true);
  const pendingRef = useRef<PendingCommand | null>(null);
  const mountedRef = useRef(false);
  const generationRef = useRef(0);
  const activeRef = useRef<AbortController | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);

  const replaceState = useCallback((next: ExplorerConversationState | null) => {
    stateRef.current = next;
    setState(next);
  }, []);
  const showAssistance = useCallback((next: ExplorerPrivateAssistance | null) => {
    assistanceRef.current = next;
    setAssistance(next);
  }, []);

  const load = useCallback(async (initial = false) => {
    if (!initial && (busyRef.current || pendingRef.current !== null)) return;
    const generation = ++generationRef.current;
    const controller = new AbortController();
    activeRef.current?.abort();
    activeRef.current = controller;
    busyRef.current = true;
    setReading(true);
    setSendingMessage(null);
    setSendingFromComposer(false);
    showAssistance(null);
    if (!initial) { setBusy(true); setNotice(""); }
    const timer = setTimeout(() => controller.abort(), RESPONSE_BUDGET_MS);
    try {
      const response = await fetch(STATE_PATH, {
        method: "GET", credentials: "same-origin", cache: "no-store", redirect: "error",
        headers: { Accept: "application/json" }, signal: controller.signal,
      });
      const output = await readResult(response);
      const result = output?.result;
      if (!mountedRef.current || generation !== generationRef.current) return;
      if (result && !result.ok && (result.error === "denied" || result.error === "unavailable")) {
        notifyExplorerEarlyTestNoticeRecheck();
      }
      if (result?.ok) {
        replaceState(result.state);
        setError(null);
        setUncertain(false);
        // A screen-open read or a Reload shows only the hard-stop pause notice or the memory-refusal warning
        // (piece C1 of the failed-Send build). The server decides which one a read carries (Paul's answer 1b:
        // a pause first); the screen adds no order of its own.
        const read = output?.assistance ?? null;
        showAssistance(read !== null && (read.kind === "paused" || read.kind === "memory_refused") ? read : null);
        setLastCheckConfirmed(true);
      } else {
        replaceState(null);
        setError(result?.error ?? "unavailable");
        setLastCheckConfirmed(false);
        if (result?.error === "denied") setDraft("");
      }
    } catch {
      if (!mountedRef.current || generation !== generationRef.current) return;
      replaceState(null);
      setError("unavailable");
      setLastCheckConfirmed(false);
    } finally {
      clearTimeout(timer);
      if (mountedRef.current && generation === generationRef.current) {
        activeRef.current = null;
        busyRef.current = false;
        setBusy(false);
      }
    }
  }, [notifyExplorerEarlyTestNoticeRecheck, replaceState, showAssistance]);

  useEffect(() => {
    mountedRef.current = true;
    headingRef.current?.focus();
    const initialLoad = setTimeout(() => { void load(true); }, 0);
    return () => {
      clearTimeout(initialLoad);
      mountedRef.current = false;
      generationRef.current += 1;
      activeRef.current?.abort();
    };
  }, [load]);

  useEffect(() => {
    const leave = () => {
      generationRef.current += 1;
      activeRef.current?.abort();
      busyRef.current = true;
      setSendingMessage(null);
      setSendingFromComposer(false);
      replaceState(null);
      setDraft("");
      showAssistance(null);
      setBusy(true);
    };
    const restore = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pagehide", leave);
    window.addEventListener("pageshow", restore);
    return () => {
      window.removeEventListener("pagehide", leave);
      window.removeEventListener("pageshow", restore);
    };
  }, [replaceState, showAssistance]);

  // Every pending command dispatched at least once, to tell its exact Retry from the first send (decision 5).
  const dispatchedRef = useRef(new WeakSet<PendingCommand>());
  const dispatch = useCallback(async function dispatchPending(pending: PendingCommand, continued = false) {
    if (busyRef.current || pendingRef.current !== pending) return;
    // Accepted: the message box focus hook watches the person's focus moves from this moment, not from the
    // later commit that shows the screen as busy.
    announceSendAccepted(continued);
    // A second dispatch of the same pending command is its exact Retry (decision 5 of 2026-11-16 21:52:56).
    const retried = dispatchedRef.current.has(pending);
    dispatchedRef.current.add(pending);
    // Display signal only: clear local reply prompts for every ordinary Send,
    // including a Waypoint follow-up or an exact uncertain retry.
    if (pending.command.kind === "send") setSendSequence(sequence => sequence + 1);
    busyRef.current = true;
    setBusy(true);
    setReading(false);
    setSendingMessage(pending.command.kind === "send" ? pending.command.body : null);
    setSendingFromComposer(pending.intent.kind === "send");
    setSavingOfferId(pending.command.kind === "respond_waypoint_offer" ? pending.command.offerId : null);
    setUncertain(false);
    setNotice("");
    // Paul's answer 1a (decision record of 2026-12-04; piece C1 of the failed-Send build): the memory-refusal
    // warning stays until the Explorer's next Send in that conversation. A command that is not a Send leaves it on
    // screen, the same notice object, so it is not announced again; the command's answer decides below. A Send
    // clears it here, as every command cleared every notice before.
    const keptWarning = pending.command.kind !== "send" && assistanceRef.current?.kind === "memory_refused"
      ? assistanceRef.current : null;
    showAssistance(keptWarning);
    const generation = ++generationRef.current;
    const controller = new AbortController();
    activeRef.current = controller;
    const timer = setTimeout(() => controller.abort(),
      pending.command.kind === "send" ? EXPLORER_SEND_SCREEN_LIMIT_MILLISECONDS : RESPONSE_BUDGET_MS);
    let followUp: PendingCommand | null = null;
    try {
      const response = await fetch(COMMAND_PATH, {
        method: "POST", credentials: "same-origin", cache: "no-store", redirect: "error",
        headers: { Accept: "application/json", "Content-Type": "application/json" },
        body: pending.body, signal: controller.signal,
      });
      const output = await readResult(response);
      const result = output?.result ?? null;
      if (!mountedRef.current || generation !== generationRef.current || pendingRef.current !== pending) return;
      if (result && !result.ok && (result.error === "denied" || result.error === "unavailable")) {
        notifyExplorerEarlyTestNoticeRecheck();
      }
      // The server's failed-reply sentence says the typed words are still in the message box. A Send started by a
      // button (a reply choice or a suggestion answer) typed nothing, so it keeps the earlier sentence (2026-11-10).
      // The memory-refusal warning's invitation ("To try again, choose Send.") assumes the same, so for such a Send
      // the screen shows the warning without it (piece C1). This answer's notice, or none, replaces a kept warning.
      const served = output?.assistance ?? null;
      showAssistance(served !== null && served.kind === "reply_failed" && pending.intent.kind !== "send"
        ? Object.freeze({ ...served, body: EXPLORER_FAILED_REPLY_BUTTON_NOTE })
        : served !== null && served.kind === "memory_refused" && served.body === EXPLORER_MEMORY_REFUSED_RETRY_DRAFT &&
          pending.intent.kind !== "send" ? Object.freeze({ ...served, body: EXPLORER_MEMORY_REFUSED_BUTTON_NOTE }) : served);
      if (result === null || (!result.ok && result.error === "unavailable")) {
        setLastCheckConfirmed(false);
        setUncertain(true);
        return;
      }
      if (result.ok) {
        const previous = stateRef.current;
        if (result.state.revision < pending.command.expectedRevision ||
            (previous !== null && previous.conversationId !== null && previous.conversationId !== result.state.conversationId)) {
          setLastCheckConfirmed(false);
          setUncertain(true);
          return;
        }
        if (pending.command.kind === "end_conversation") {
          // A confirmed owned ended projection is sufficient, including an
          // already-ended result from another tab. Unknown outcomes stay pending.
          if (result.state.conversationId !== pending.command.conversationId || result.state.sessionStatus !== "ended") {
            setLastCheckConfirmed(false);
            setUncertain(true);
            return;
          }
          replaceState(result.state);
          setError(null);
          // The page is leaving: no light is claimed.
          setLastCheckConfirmed(false);
          setDraft("");
          setEndReview(null);
          pendingRef.current = null;
          window.location.assign("/explorer/home");
          return;
        }
        // Piece C1 (Paul's answer 1a): a kept warning stays when this confirmed answer carries no notice of its own
        // and the conversation, the same one (checked above), has not ended and no turn waits in it (a waiting turn
        // means a later Send was prepared, which ends the warning; fix round R2). It stays as the plain warning, the
        // words a Reload shows, because the screen can no longer tell that the words in the box are the refused
        // Send's. When it already is the plain warning the same object stays, so it is not announced again.
        if (keptWarning !== null && served === null && result.state.sessionStatus !== "ended" && !result.state.pendingTurn) {
          showAssistance(keptWarning.body === EXPLORER_MEMORY_REFUSED_WARNING_DRAFT ? keptWarning
            : Object.freeze({ ...keptWarning, body: EXPLORER_MEMORY_REFUSED_WARNING_DRAFT }));
        }
        // A result for any command but Send never checks the Virtual Guide (it
        // always says "unavailable"), and the server checks readiness again on
        // every Send, so after such a command the screen keeps the Virtual
        // Guide state it last had (chat step slice S2, fix round 2, 2026-11-03).
        // A Send refused as unavailable sets that state (fix round 3, below).
        replaceState(pending.command.kind === "send" || previous === null ? result.state
          : Object.freeze({ ...result.state, providerState: previous.providerState }));
        setError(null);
        // Confirmed: the light may turn green only when the answer carried no support notice.
        setLastCheckConfirmed(output?.assistance === null);
        // Decision 5 of the 21:52:56 sheet, as approved: after a Retry that confirms an earlier button "That's right"
        // was saved, the status line says so whenever that offer's own confirmed box is not shown (a newer offer took
        // its place), naming the Waypoint by the title its box showed. A typed answer is not covered. When the Retry
        // shows the box but its automatic follow-up's reply replaces it, the follow-up carries the line (REV488).
        const offerResult = output?.waypointOfferResult ?? null;
        const confirmedOnRetry = retried && pending.answeredOffer !== null && pending.command.kind === "respond_waypoint_offer" &&
          offerResult !== null && offerResult.offerId === pending.command.offerId && offerResult.outcome === "confirmed" &&
          !offerResult.typed;
        const earlier: EarlierAnswer | null = confirmedOnRetry && pending.answeredOffer !== null && offerResult !== null
          ? Object.freeze({ offerId: offerResult.offerId, ...pending.answeredOffer }) : pending.earlierAnswer;
        if (earlier !== null && !(result.state.waypointOffer?.id === earlier.offerId && result.state.waypointOffer.status === "confirmed")) {
          setNotice(waypointOfferEarlierSavedLine(earlier.kind, earlier.title));
        }
        // A button's ordinary Send has its own intent. It never consumes the
        // Explorer's composer draft, including after an exact uncertain retry.
        if (pending.intent.kind === "send" && output?.assistance === null) setDraft("");
        // The automatic follow-up after a button answer (to a forming Waypoint, or to a change or revisit offer;
        // never to a Reached offer) is bound to the presentation that was answered. It is skipped without a notice
        // when the returned state shows the conversation advanced after the press (REV473 to REV473d): the saved
        // answer and its Saved line stand either way. The pins were taken at the press and survive every Retry.
        const answered = pending.command;
        const followUpResponse = pending.suggestionWording === null || pending.pins === null ? null
          : answered.kind === "respond_waypoint_draft"
            ? (waypointDraftFollowUpAllowed({ state: result.state, expectedRevision: answered.expectedRevision,
              draftId: answered.draftId, response: answered.response, pins: pending.pins }) ? answered.response : null)
            : answered.kind === "respond_waypoint_offer"
              ? (waypointOfferFollowUpAllowed({ state: result.state, expectedRevision: answered.expectedRevision,
                offerId: answered.offerId, response: answered.response, pins: pending.pins,
                result: output?.waypointOfferResult ?? null }) ? answered.response : null)
              : null;
        if (followUpResponse !== null && pending.suggestionWording !== null) {
          const current = stateRef.current;
          if (current !== null && !current.pendingTurn && current.sessionStatus !== "ended" &&
              current.providerState === "available" && current.compassSuggestionReplies === "available" &&
              current.messages.length <= EXPLORER_CONVERSATION_LIMITS.messages - 2) {
            try {
              followUp = prepareCommand({ kind: "suggestion_follow_up", response: followUpResponse,
                wording: pending.suggestionWording }, current.revision, null, null, null, confirmedOnRetry ? earlier : null);
              if (followUp === null) setDraftError("This change is too long to send. Please shorten the text.");
            } catch {
              setDraftError("This change could not be prepared. Please reload and try again.");
            }
          }
        }
      } else {
        setError(result.error);
        setLastCheckConfirmed(false);
        if (result.error === "denied" || result.error === "refresh_required") replaceState(null);
        if (result.error === "denied") setDraft("");
        // A Send refused because the Virtual Guide is unavailable records that
        // as the Virtual Guide state the screen keeps, so a later confirmed
        // command does not enable Send again; a reload reads it afresh (chat
        // step slice S2, fix round 3, 2026-11-03).
        const kept = stateRef.current;
        if (pending.command.kind === "send" && result.error === "provider_unavailable" && kept !== null) {
          replaceState(Object.freeze({ ...kept, providerState: "unavailable" }));
        }
      }
      pendingRef.current = followUp;
    } catch {
      if (mountedRef.current && generation === generationRef.current && pendingRef.current === pending) {
        // An uncertain answer clears a kept warning (piece C1); the next read shows it again while it applies.
        if (keptWarning !== null) showAssistance(null);
        setLastCheckConfirmed(false);
        setUncertain(true);
      }
    } finally {
      clearTimeout(timer);
      if (mountedRef.current && generation === generationRef.current) {
        activeRef.current = null;
        busyRef.current = false;
        setBusy(false);
        setSendingMessage(null);
        setSendingFromComposer(false);
        setSavingOfferId(null);
        // This is the next, separately counted ordinary Send only after a
        // confirmed response command. Uncertain outcomes keep their exact bytes.
        if (followUp !== null) void dispatchPending(followUp, true);
      }
    }
  }, [notifyExplorerEarlyTestNoticeRecheck, replaceState, showAssistance]);

  const command = useCallback((intent: CommandIntent) => {
    // The fixed tour is local presentation, never an ordinary Send.
    if (intent.kind === "reply_choice" && intent.label === EXPLORER_TOUR_CHOICE) return;
    const current = stateRef.current;
    if (busyRef.current || pendingRef.current !== null || current === null || current.pendingTurn || current.sessionStatus === "ended") return;
    if (intent.kind === "end_conversation" && (current.conversationId === null || intent.conversationId !== current.conversationId)) return;
    if (intent.kind === "send" && current.providerState !== "available") return;
    if ((intent.kind === "confirm_waypoint" || intent.kind === "revisit_waypoint" || intent.kind === "revise_waypoint") &&
        !waypointHasCapacity(current, intent.kind === "confirm_waypoint" ? "new"
          : intent.kind === "revisit_waypoint" ? "revisit" : "revision")) return;
    // A reply choice sends exactly the latest saved choice as an ordinary Send,
    // with its own intent so the Explorer's typed draft is kept across retries.
    if (intent.kind === "reply_choice" && (endReview !== null || current.providerState !== "available" ||
        current.compassSuggestionReplies !== "available" ||
        current.messages.length > EXPLORER_CONVERSATION_LIMITS.messages - 2 ||
        !(latestReplyChoices(current)?.labels.includes(intent.label) ?? false))) return;
    // Historical command shapes remain parseable, but the screen starts no fresh Compass formation.
    if (intent.kind === "respond_compass_suggestion" || intent.kind === "add_compass" ||
        intent.kind === "confirm_priority" || intent.kind === "confirm_compass_arrangement" ||
        intent.kind === "confirm_compass_category") return;
    const waypointDraft = intent.kind === "respond_waypoint_draft" && current.waypointDraft?.id === intent.draftId
      ? current.waypointDraft : null;
    if (intent.kind === "respond_waypoint_draft" &&
        (current.compassSuggestionReplies !== "available" || waypointDraft === null ||
         (intent.response === "right" && (waypointLimitReached(current) || !completeWaypointDraft(waypointDraft))) ||
         (intent.response !== "right" && (waypointDraft.title === null || current.providerState !== "available" ||
          current.messages.length > EXPLORER_CONVERSATION_LIMITS.messages - 2)))) return;
    // A button answer to a saved offer: only for the waiting offer in the saved state, under its own gate.
    const waypointOffer = intent.kind === "respond_waypoint_offer" && current.waypointOffer?.id === intent.offerId
      ? current.waypointOffer : null;
    if (intent.kind === "respond_waypoint_offer" &&
        (waypointOffer === null || !waypointOfferAnswerAllowed(current, intent.offerId, intent.response))) return;
    // Pinned with the pending command at the button press and kept through every Retry (REV473c): the latest
    // Virtual Guide reply now, and the reply carrying the presentation being answered.
    const carryingReplyId = waypointDraft?.suggestionMessageId ?? waypointOffer?.suggestionMessageId ?? null;
    const pins = carryingReplyId === null ? null
      : Object.freeze({ latestGuideReplyId: latestVirtualGuideReplyId(current), carryingReplyId });
    // A Reached offer sends no message in the Explorer's name, so it carries no wording for one.
    const followUpWording = waypointDraft !== null ? waypointDraft.title
      : waypointOffer !== null && waypointOffer.kind !== "reached" ? waypointOffer.title : null;
    try {
      // Keep the displayed wording pinned to this reply's revision, even when
      // rejection removes the point or the exact response needs a later retry.
      const answeredOffer = waypointOffer !== null && intent.kind === "respond_waypoint_offer" && intent.response === "right"
        ? Object.freeze({ kind: waypointOffer.kind, title: waypointOffer.targetBefore.title }) : null;
      const pending = prepareCommand(intent, current.revision, followUpWording, pins, answeredOffer);
      if (pending === null) {
        setDraftError("This change is too long to send. Please shorten the text.");
        return;
      }
      pendingRef.current = pending;
      setDraftError("");
      void dispatch(pending);
    } catch {
      setDraftError("This change could not be prepared. Please reload and try again.");
    }
  }, [dispatch, endReview]);

  function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const body = draft.trim();
    if (body.length === 0 || body.length > EXPLORER_CONVERSATION_LIMITS.messageCharacters) {
      setDraftError(`Write a message of 1 to ${EXPLORER_CONVERSATION_LIMITS.messageCharacters.toLocaleString("en-US")} characters.`);
      composerRef.current?.focus();
      return;
    }
    command({ kind: "send", body });
  }

  function reviewEnd() {
    const current = stateRef.current;
    if (busyRef.current || pendingRef.current !== null || current === null || current.conversationId === null ||
        current.pendingTurn || current.sessionStatus === "ended") return;
    setEndReview({ conversationId: current.conversationId, revision: current.revision });
    setDraftError("");
  }
  function confirmEnd() {
    const current = stateRef.current;
    if (endReview === null || current === null || endReview.conversationId !== current.conversationId ||
        endReview.revision !== current.revision) {
      setDraftError("Your saved conversation changed. Close this review and review End Session again.");
      return;
    }
    command({ kind: "end_conversation", conversationId: endReview.conversationId });
  }

  const ended = state?.sessionStatus === "ended";
  const endBlocked = busy || uncertain || state?.pendingTurn === true;
  const staleEndReview = endReview !== null && (state === null || endReview.conversationId !== state.conversationId || endReview.revision !== state.revision);
  const held = endBlocked || endReview !== null || ended;
  const sendUnavailable = state?.providerState !== "available" || error === "provider_unavailable";
  const atMessageCapacity = state !== null && state.messages.length > EXPLORER_CONVERSATION_LIMITS.messages - 2;
  return (
    <ExplorerConversationConnectedScreen
      actions={{
        onReload: () => { void load(); },
        onRetry: () => { const pending = pendingRef.current; if (pending !== null) void dispatch(pending); },
        onDraftChange: (value: string) => { setDraft(value); setDraftError(""); },
        onSend: send,
        onReviewEnd: reviewEnd,
        onConfirmEnd: confirmEnd,
        onKeepOpen: () => { setEndReview(null); setDraftError(""); },
        onCommand: command,
        onReplyChoice: (label: string) => command({ kind: "reply_choice", label }),
      }}
      composerRef={composerRef}
      headingRef={headingRef}
      view={{
        state,
        busy,
        awaitingReply,
        sendingMessage,
        sendingFromComposer,
        sendSequence,
        savingOfferId: busy ? savingOfferId : null,
        // The busy sentence while a request runs; otherwise the earlier answer's line, or nothing.
        statusText: awaitingReply ? "" : busy
          ? (state === null ? "Loading your saved conversation..." : reading ? RELOAD_CHECKING_TEXT : "Checking your change...")
          : notice,
        errorCode: error,
        lastCheckConfirmed,
        assistance,
        errorMessage: error !== null && !uncertain ? errorCopy(error) : null,
        signInRequired: error === "denied",
        uncertain,
        reloadAvailable: !uncertain && error !== "denied",
        draft,
        draftError,
        endReviewOpen: endReview !== null,
        staleEndReview,
        ended,
        endBlocked,
        held,
        sendUnavailable,
        atMessageCapacity,
      }}
    />
  );
}
