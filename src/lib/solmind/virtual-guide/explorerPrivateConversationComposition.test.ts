import { createHash } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getExplorerPrivateConfigurationCandidate } from "./explorerPrivateConfiguration";
import { EXPLORER_SAFETY_REQUEST_VERSION, type ExplorerSafetyReplyRequest } from "./explorerSafetyReplyContract";
import { EXPLORER_FAILED_REPLY_RETRY_DRAFT, adaptPrivateGovernedExplorerContextBuilder, readExplorerPrivateConversation, readEndedExplorerConversations, commandExplorerPrivateConversation, deriveExplorerPrivateTurnIds, parseExplorerPrivatePolicy,
  type ExplorerPrivateConversationDependencies, type ExplorerPrivateOperationalReadiness, type ExplorerPrivateRpcRow, type ExplorerPrivateReadRow,
  type ExplorerPrivateEnsureParameters, type ExplorerPrivatePrepareParameters, type ExplorerPrivateSettleParameters, type ExplorerPrivateArrangeParameters, type ExplorerPrivateEndParameters, type ExplorerPrivateReviewParameters,
  type ExplorerPrivatePauseRow, type ExplorerPrivatePauseNotice, type ExplorerPrivateCompassSuggestionParameters } from "./explorerPrivateConversationComposition";
import type { ExplorerConversationState, ExplorerConversationCommand } from "../explorerConversationContract";
import type { ExplorerSafetyReplyPlan } from "./explorerConversationSafety";
import { explorerConversationCommandFingerprint, type PrivateExplorerConversationContextBuilder } from "./explorerConversationComposition";
import { openAiReplyLimitMilliseconds } from "./openAiModelConfiguration";

// Correction D-12: the real reply-limit setting, wrapped so a test can give one Send a different model limit.
vi.mock("./openAiModelConfiguration", async importOriginal => {
  const actual = await importOriginal<typeof import("./openAiModelConfiguration")>();
  return { ...actual, openAiReplyLimitMilliseconds: vi.fn(actual.openAiReplyLimitMilliseconds) };
});

const ID = { actor: "00000000-0000-4000-8000-000000000001", app: "00000000-0000-4000-8000-000000000002",
  conversation: "00000000-0000-4000-8000-000000000003", explorer: "00000000-0000-4000-8000-000000000004",
  intake: "00000000-0000-4000-8000-000000000005", pack: "00000000-0000-4000-8000-000000000006",
  version: "00000000-0000-4000-8000-000000000007", operation: "00000000-0000-4000-8000-000000000008" };
const SHA = "A".repeat(64);
const ACTOR = { accountId: ID.actor, applicationSessionId: ID.app };
const POLICY = { known: true, contractVersion: "explorer-conversation-safety.v1", restrictedLevel: null, adultReflectionStopped: false, version: 0 };
const RAW = JSON.stringify({ protocol: "explorer-safety-reply.v2", classification: { level: 0, minorIndicated: false }, candidateReply: { content: "One saved synthetic reply." } });
function state(conversationId: string | null): ExplorerConversationState {
  return { version: "explorer-conversation.v1", conversationId, revision: 0, pendingTurn: false, turnedDownLimitReached: false, waypointDraft: null, providerState: "unavailable",
    compassMode: "legacy", compassChanges: [],
    waypointCapacity: { activeCount: 0, activeLimit: 20, historyRoom: true, conversationRoom: true },
    waypointProjection: { kind: "current_heads", limit: 20, hasMore: false, totalHeads: 0 },
    messages: [], compassItems: [], priorityId: null, attentionId: null, waypoints: [] };
}
// Since chat step slice S3 (2026-11-03) the private context revision carries the saved Compass section.
// Message times (item 2, 2026-12-14): an ordinary reply's revision ends in "+time-v1" and carries the time section.
const PRIVATE_CONTEXT_VERSION = "wi007-v0.1+onboarding-fields-v2+compass-v9+time-v1";
function fixture(contextVersion?: string) {
  const configuration = getExplorerPrivateConfigurationCandidate(); if (!configuration) throw new Error("synthetic_candidate_missing");
  const readiness: ExplorerPrivateOperationalReadiness = { configuration, configurationFingerprint: SHA, modelName: "gpt-5.6-luna", modelPolicyVersion: "synthetic-model.v1",
    resourcePolicyVersion: "synthetic-reviewed-resources.v1", sourceVerificationReceiptSha256: SHA, resourceVerificationReceiptSha256: SHA,
    rendererVerificationReceiptSha256: SHA, signalVerificationReceiptSha256: SHA,
    methodology: { packId: ID.pack, versionId: ID.version, contentSha256: SHA, authorizationVersion: "MV1:" + SHA } };
  let current = state(null); let prepared: ExplorerPrivatePrepareParameters | null = null;
  let policy: Record<string, unknown> = { ...POLICY }; const order: string[] = [];
  const read = vi.fn(async (): Promise<ExplorerPrivateReadRow> => { order.push("read"); return { outcome: "ok", conversation_state: current,
    authority_context: { explorerId: ID.explorer, authorizationVersion: "AV3:" + SHA }, policy_state: policy }; });
  const ensure = vi.fn<(parameters: ExplorerPrivateEnsureParameters) => Promise<ExplorerPrivateRpcRow>>(async () => { order.push("ensure"); current = state(ID.conversation);
    return { outcome: "created", conversation_state: current, authority_context: { explorerId: ID.explorer, authorizationVersion: "AV3:" + SHA }, policy_state: policy }; });
  const observe = vi.fn(async (): Promise<ExplorerPrivateRpcRow> => { order.push("observe"); return { outcome: "ok", policy_state: policy }; });
  const prepare = vi.fn(async (parameters: ExplorerPrivatePrepareParameters): Promise<ExplorerPrivateRpcRow> => {
    order.push("prepare"); prepared = parameters; current = { ...current, revision: 1, pendingTurn: true,
      messages: [...current.messages, { id: parameters.p_message_id, role: "explorer", body: parameters.p_body, createdAt: "2026-10-25T18:00:00Z" }] };
    return { outcome: "ok", conversation_state: current, dispatch_permitted: true, policy_state: policy }; });
  const settle = vi.fn(async (parameters: ExplorerPrivateSettleParameters): Promise<ExplorerPrivateRpcRow> => {
    order.push("settle"); current = { ...current, revision: 2, pendingTurn: false,
      messages: parameters.p_reply_body && parameters.p_reply_message_id ? [...current.messages, { id: parameters.p_reply_message_id, role: "virtualGuide", body: parameters.p_reply_body, createdAt: "2026-10-25T18:00:01Z" }] : current.messages };
    return { outcome: "ok", conversation_state: current, policy_state: policy, saved_reply: parameters.p_reply_kind !== "none" }; });
  const mutate = vi.fn(async (): Promise<ExplorerPrivateRpcRow> => ({ outcome: "ok", conversation_state: current }));
  const arrange = vi.fn(async (_parameters: ExplorerPrivateArrangeParameters): Promise<ExplorerPrivateRpcRow> => {
    void _parameters; order.push("arrange"); return { outcome: "ok", conversation_state: current };
  });
  const end = vi.fn(async (_parameters: ExplorerPrivateEndParameters): Promise<ExplorerPrivateRpcRow> => {
    void _parameters; order.push("end"); return { outcome: "ok", conversation_state: current };
  });
  const review = vi.fn(async (_parameters: ExplorerPrivateReviewParameters): Promise<ExplorerPrivateRpcRow> => {
    void _parameters; order.push("review"); return { outcome: "ok", ended_conversations: [], conversation_state: null };
  });
  let pauseRow: ExplorerPrivatePauseRow = { outcome: "ok", notice_kind: null, crisis: false, adults_only: false };
  const pause = vi.fn(async (): Promise<ExplorerPrivatePauseRow> => { order.push("pause"); return pauseRow; });
  const pauseNotice = vi.fn((notice: ExplorerPrivatePauseNotice) => `Synthetic pause notice ${notice.kind} ${notice.crisis ?? "ordinary"} adults=${notice.adultsOnly} refused=${notice.refused}.`);
  const generate = vi.fn(async (_request: ExplorerSafetyReplyRequest) => { void _request; order.push("model"); return RAW; });
  const signal = vi.fn(async () => { order.push("signal"); });
  const resolve = vi.fn(async () => { order.push("configuration"); return readiness; });
  const dependencies: ExplorerPrivateConversationDependencies = {
    authenticate: vi.fn(async () => ACTOR), repository: { read, ensure, observe, prepare, settle, pause, mutate, arrange, end, review },
    resolveOperationalReadiness: resolve, provider: { generate }, operationalSignal: { verificationReceiptSha256: SHA, emit: signal },
    renderer: { verificationReceiptSha256: SHA,
      // Explicit synthetic test bodies/receipts, never operational acceptance.
      failureAssistance: { support: "Synthetic support failure assistance. No saved reply is claimed.",
        adultPolicy: "Synthetic adult-policy failure assistance. No saved reply is claimed.",
        supportAndAdultPolicy: "Synthetic support plus adult-policy failure assistance. No saved reply is claimed.",
        temporarilyUnavailable: "Synthetic unavailable assistance. Reload to inspect saved state." },
      render: vi.fn(async (plan: ExplorerSafetyReplyPlan, ready: ExplorerPrivateOperationalReadiness) => ({ kind: plan.kind === "restricted_followup" ? "restricted" as const : plan.kind as "urgent" | "crisis" | "adult_only",
        body: "Synthetic reviewed support rendering.", trustedResponseVersion: ready.configuration.trustedResponses.version, resourcePolicyVersion: ready.resourcePolicyVersion })),
      pauseNotice },
    buildContext: vi.fn(async (input: Parameters<NonNullable<ExplorerPrivateConversationDependencies["buildContext"]>>[0]) => {
      order.push("context"); const includeCompass = input.mode === "classification_and_reply";
      const authorizedContext = JSON.stringify({ contractVersion: contextVersion ?? (includeCompass ? PRIVATE_CONTEXT_VERSION : "wi007-v0.1+onboarding-fields-v2"),
        globalPolicy: { version: configuration.globalPolicy.version, text: configuration.globalPolicy.text.replace(/\r\n?/g, "\n").trim() },
        roleBehavior: { version: configuration.roleBehavior.version, text: configuration.roleBehavior.text.replace(/\r\n?/g, "\n").trim() },
        crisisBehavior: { version: configuration.crisisBehavior.version, text: configuration.crisisBehavior.text.replace(/\r\n?/g, "\n").trim() },
        ...(includeCompass ? { compassContext: { version: "explorer-compass-context.v9",
          points: input.state.compassItems.map((point, order) => ({ id: point.id, label: point.label, order,
            formation: point.formation ?? "saved", anchor: point.anchor ?? null, emphasis: point.emphasis ?? null,
            ...(point.formation === "forming" ? { suggestedInPreviousReply: point.wordingMessageId !== undefined &&
              point.wordingMessageId === [...input.state.messages].reverse().find(message => message.role === "virtualGuide")?.id } : {}) })),
          mode: input.state.compassMode === "automatic" ? "automatic" : "legacy_read_only", topics: [], messageRefs: { history: input.state.messages.slice(-24).flatMap((message, order) => message.role === "explorer" ? [{ ref: `h${order}`, order }] : []), immediate: "now" }, capacity: { originalsRemaining: 0, topicSlotsRemaining: 0, visibleSlotsRemaining: 0 },
          priorityId: null, attentionId: input.state.attentionId, recentRoute: [],
          waypoints: input.state.waypoints.map(point => ({ id: point.id, title: point.destination, destination: point.destination,
            meaning: point.meaning, arrivalSignal: point.arrivalSignal, stage: "formed", reachedEvidence: null })), drafts: [], immediateMessageIsReplyChoice: false } } : {}),
        ...(includeCompass ? { timeContext: { version: "explorer-time-context.v1",
          messages: input.state.messages.slice(-24).map((message, order) => ({ order, sentAt: message.createdAt.slice(0, 19) + "Z" })),
          immediate: { sentAt: "2026-10-25T18:00:09Z" }, backAfterThirtyMinutes: false, setDown: [] } } : {}),
        immediateExplorerMessage: { messageId: input.ids.messageId, content: input.command.body }, outputRequirements: { format: "plain_text" } });
      return { request: { contractVersion: EXPLORER_SAFETY_REQUEST_VERSION, invocationId: input.ids.invocationId,
        explorerId: ID.explorer, sessionId: input.ids.conversationId, contextSnapshotId: input.ids.snapshotId,
        contextFingerprint: createHash("sha256").update(authorizedContext).digest("hex").toUpperCase(), authorizedContext, mode: input.mode,
        classificationPolicyVersion: readiness.modelPolicyVersion, fallbackPolicyVersion: configuration.fallback.version, instructionVersion: configuration.instructionVersion },
        evidence: { p_context_source_ids: [input.ids.messageId, ID.intake, ID.version, ...input.state.messages.map(message => message.id),
          ...(includeCompass ? [...input.state.compassItems.map(point => point.id), ...input.state.waypoints.map(point => point.id)] : [])].sort(), p_authorization_version: "AV3:" + SHA,
          p_intake_response_set_id: ID.intake, p_prompt_version: configuration.promptVersion, p_policy_version: configuration.globalPolicy.version,
          p_behavior_version: configuration.roleBehavior.version, p_crisis_version: configuration.crisisBehavior.version,
          p_role_version: configuration.roleVersion, p_instruction_version: configuration.instructionVersion } };
    }),
  };
  return { dependencies, read, ensure, observe, prepare, settle, pause, pauseNotice, mutate, arrange, end, review, generate, signal, resolve, order, readiness,
    getPrepared: () => prepared, setCurrent: (value: ExplorerConversationState) => { current = value; }, setPolicy: (value: Record<string, unknown>) => { policy = value; },
    setPause: (value: ExplorerPrivatePauseRow) => { pauseRow = value; } };
}
function send(body = "Synthetic ordinary message.") { return { kind: "send", operationId: ID.operation, expectedRevision: 0, body }; }
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
describe("CV tapped-choice preparation", () => {
  it.each([false, true])("passes raw flag %s through one counted Send", async marked => {
    const f = fixture();
    const command = { ...send(), ...(marked ? { replyChoice: true } : {}) };
    const result = await commandExplorerPrivateConversation({ command, dependencies: f.dependencies });
    expect(result.result.ok).toBe(true);
    expect(f.prepare).toHaveBeenCalledOnce(); expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
    expect(f.getPrepared()!.p_reply_choice).toBe(marked);
    expect(Object.keys(f.getPrepared()!)).toHaveLength(38);
    expect(f.dependencies.buildContext).toHaveBeenCalledWith(expect.objectContaining({ command }));
    // The raw claim reaches SQL even when the builder cannot find a matching saved choice.
    expect(JSON.parse(f.getPrepared()!.p_context_serialization).compassContext.immediateMessageIsReplyChoice).toBe(false);
  });
  it.each(["v5", "v6"])("rejects %s ordinary context before preparation or provider work", async version => {
    const f = fixture("wi007-v0.1+onboarding-fields-v2+compass-" + version);
    await commandExplorerPrivateConversation({ command: { ...send(), replyChoice: true }, dependencies: f.dependencies });
    expect(f.prepare).not.toHaveBeenCalled(); expect(f.generate).not.toHaveBeenCalled();
  });
  it("keeps a flagged classification-only Send section-free and single-call", async () => {
    const f = fixture(); f.setPolicy({ ...POLICY, restrictedLevel: 3 });
    await commandExplorerPrivateConversation({ command: { ...send(), replyChoice: true }, dependencies: f.dependencies });
    expect(f.prepare).toHaveBeenCalledOnce(); expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
    expect(f.getPrepared()).toMatchObject({ p_reply_choice: true, p_request_mode: "classification_only" });
    const context = JSON.parse(f.getPrepared()!.p_context_serialization);
    expect(context.contractVersion).toBe("wi007-v0.1+onboarding-fields-v2");
    expect(context).not.toHaveProperty("compassContext");
    expect(f.getPrepared()!.p_context_serialization).not.toContain("immediateMessageIsReplyChoice");
  });
});

describe("REV306 failed replies", () => {
  function failedReplay(f: ReturnType<typeof fixture>, marked = true) {
    const ids = deriveExplorerPrivateTurnIds(ACTOR, ID.conversation, ID.operation);
    const current: ExplorerConversationState = { ...state(ID.conversation), revision: 2,
      messages: [{ id: ids.messageId, role: "explorer", body: send().body, createdAt: "2026-11-06T10:00:00Z" }] };
    f.setCurrent(current);
    const read = f.read.getMockImplementation()!;
    f.read.mockImplementation(async () => ({ ...await read(), outcome: "exact_replay",
      authority_context: { explorerId: ID.explorer, authorizationVersion: "AV3:" + SHA,
        ...(marked ? { replayFailedReply: true } : {}) } }));
    return current;
  }
  it.each(["invalid_response", "transport_failed"] as const)("records %s once and keeps the saved Explorer line available for retry", async reason => {
    const f = fixture();
    if (reason === "invalid_response") f.generate.mockResolvedValue("Synthetic unusable private reply");
    else f.generate.mockRejectedValue(new Error("Synthetic private transport detail"));
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.prepare).toHaveBeenCalledOnce(); expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_status: "failed", p_reply_kind: "none", p_model_level: null,
      p_failure_reason: reason });
    expect(f.resolve).toHaveBeenCalledTimes(2);
    expect(f.order.slice(-3)).toEqual(["read", "configuration", "read"]);
    expect(output).toMatchObject({ result: { ok: true, state: { providerState: "available", pendingTurn: false,
      messages: [{ role: "explorer", body: send().body }] } },
      assistance: { kind: "reply_failed", body: EXPLORER_FAILED_REPLY_RETRY_DRAFT, persisted: false } });
    expect(output.result.ok && output.result.state.messages).toHaveLength(1);
    expect(JSON.stringify(output)).not.toContain("Synthetic unusable private reply");
    expect(JSON.stringify(f.settle.mock.calls[0][0])).not.toContain("Synthetic private transport detail");
  });
  it("records the existing 60-second deadline and makes no second call", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const f = fixture(); f.generate.mockImplementation(() => new Promise(() => undefined));
    const pending = commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    await vi.advanceTimersByTimeAsync(60_000);
    const output = await pending;
    expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_status: "failed", p_failure_reason: "deadline" });
    expect(output.assistance?.kind).toBe("reply_failed");
  });
  it("rechecks a late deadline's exact replay and offers retry without another provider call or saved line", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const f = fixture(); f.generate.mockImplementation(() => new Promise(() => undefined));
    const pending = commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    await vi.advanceTimersByTimeAsync(60_000);
    await pending;
    failedReplay(f); f.resolve.mockClear(); f.order.length = 0;
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.order).toEqual(["read", "configuration", "read"]);
    expect(f.resolve).toHaveBeenCalledOnce(); expect(f.prepare).toHaveBeenCalledOnce();
    expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
    expect(output).toMatchObject({ result: { ok: true, state: { providerState: "available", pendingTurn: false,
      messages: [{ role: "explorer", body: send().body }] } },
      assistance: { kind: "reply_failed", body: EXPLORER_FAILED_REPLY_RETRY_DRAFT, persisted: false } });
    expect(output.result.ok && output.result.state.messages).toHaveLength(1);
    expect(JSON.stringify(output)).not.toContain("replayFailedReply");
  });
  it.each(["readiness", "readiness_error", "capacity", "unknown_policy", "lost_authority", "critical", "adult", "pending", "message_capacity", "aborted"] as const)(
    "keeps the %s gate during failed Send replay", async reason => {
      const f = fixture(); const saved = failedReplay(f); const controller = new AbortController();
      f.resolve.mockImplementation(async () => {
        if (reason === "readiness") return null as unknown as ExplorerPrivateOperationalReadiness;
        if (reason === "readiness_error") throw new Error("private readiness detail");
        if (reason === "unknown_policy") f.setPolicy({ ...POLICY, known: false });
        if (reason === "lost_authority") vi.mocked(f.dependencies.authenticate).mockResolvedValue(null);
        if (reason === "critical") f.setPolicy({ ...POLICY, restrictedLevel: 3 });
        if (reason === "adult") f.setPolicy({ ...POLICY, adultReflectionStopped: true });
        if (reason === "pending") f.setCurrent({ ...saved, pendingTurn: true });
        if (reason === "message_capacity") f.setCurrent({ ...saved, messages: [...saved.messages,
          ...Array.from({ length: 98 }, (_, index) => ({ id: `90000000-0000-4000-8000-${String(index).padStart(12, "0")}`,
            role: "explorer" as const, body: "Synthetic saved line.", createdAt: "2026-11-06T10:01:00Z" }))] });
        if (reason === "aborted") controller.abort();
        return f.readiness;
      });
      const output = await commandExplorerPrivateConversation({ command: send(), signal: controller.signal,
        dependencies: { ...f.dependencies, ...(reason === "capacity" ? { sendCapacityAvailable: () => false } : {}) } });
      expect(output.assistance?.kind).not.toBe("reply_failed");
      if (reason === "lost_authority") expect(output.result).toMatchObject({ ok: false, state: null, error: "denied" });
      else if (reason === "aborted") expect(output.result.ok).toBe(false);
      else expect(output.result).toMatchObject({ ok: true, state: { providerState: "unavailable" } });
      if (reason === "critical" || reason === "adult") {
        expect(output.assistance?.kind).toBe(reason === "critical" ? "support" : "adult_policy");
        expect(f.signal).toHaveBeenCalledOnce();
      }
      expect(f.ensure).not.toHaveBeenCalled(); expect(f.prepare).not.toHaveBeenCalled();
      expect(f.generate).not.toHaveBeenCalled(); expect(f.settle).not.toHaveBeenCalled();
    });
  it.each(["withheld_without_reason", "missing_message", "saved_reply", "pending"] as const)(
    "does not infer a failed Send from a %s exact replay", async reason => {
      const f = fixture(); const saved = failedReplay(f, reason !== "withheld_without_reason");
      if (reason === "missing_message") f.setCurrent({ ...saved, messages: [] });
      if (reason === "pending") f.setCurrent({ ...saved, pendingTurn: true });
      if (reason === "saved_reply") f.setCurrent({ ...saved, messages: [...saved.messages,
        { id: deriveExplorerPrivateTurnIds(ACTOR, ID.conversation, ID.operation).replyId,
          role: "virtualGuide", body: "The saved reply.", createdAt: "2026-11-06T10:01:00Z" }] });
      const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
      expect(output.assistance).toBeNull(); expect(f.resolve).not.toHaveBeenCalled();
      expect(f.prepare).not.toHaveBeenCalled(); expect(f.generate).not.toHaveBeenCalled(); expect(f.settle).not.toHaveBeenCalled();
    });
  it.each(["observe", "builder", "prepare"] as const)("rechecks a failed Send exact replay found at %s without dispatching", async stage => {
    const f = fixture(); const saved = failedReplay(f); const replayRead = f.read.getMockImplementation()!;
    f.ensure.mockResolvedValue({ outcome: "reused", conversation_state: { ...saved, revision: 0 }, policy_state: POLICY });
    f.read.mockImplementationOnce(async () => ({ outcome: "ok", conversation_state: saved, policy_state: POLICY }));
    if (stage === "observe") f.observe.mockResolvedValue({ outcome: "exact_replay", policy_state: POLICY });
    if (stage === "prepare") {
      f.read.mockImplementationOnce(async () => ({ ...await replayRead(), outcome: "ok",
        conversation_state: { ...saved, revision: 0 } }));
      f.prepare.mockResolvedValue({ outcome: "exact_replay", conversation_state: saved, policy_state: POLICY });
    }
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(output.assistance?.kind).toBe("reply_failed");
    expect(output.result).toMatchObject({ ok: true, state: { providerState: "available" } });
    expect(f.resolve).toHaveBeenCalledTimes(2); expect(f.generate).not.toHaveBeenCalled(); expect(f.settle).not.toHaveBeenCalled();
    expect(f.prepare).toHaveBeenCalledTimes(stage === "prepare" ? 1 : 0);
  });
  it("records delivery cancellation before dispatch without calling the provider", async () => {
    const f = fixture(); const controller = new AbortController(); const prepare = f.prepare.getMockImplementation()!;
    f.prepare.mockImplementation(async parameters => { const row = await prepare(parameters); controller.abort(); return row; });
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies, signal: controller.signal });
    expect(f.generate).not.toHaveBeenCalled(); expect(f.settle).toHaveBeenCalledOnce();
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_status: "canceled", p_reply_kind: "none",
      p_failure_reason: "delivery_canceled_before_dispatch" });
  });
  it.each(["readiness", "readiness_error", "capacity", "unknown_policy", "lost_authority"] as const)(
    "does not offer retry when the fresh %s check fails", async reason => {
      const f = fixture(); f.generate.mockResolvedValue("not a usable reply");
      f.resolve.mockImplementation(async () => {
        f.order.push("configuration");
        if (f.resolve.mock.calls.length === 2) {
          if (reason === "readiness") return null as unknown as ExplorerPrivateOperationalReadiness;
          if (reason === "readiness_error") throw new Error("private readiness detail");
          if (reason === "unknown_policy") f.setPolicy({ ...POLICY, known: false });
          if (reason === "lost_authority") vi.mocked(f.dependencies.authenticate).mockResolvedValue(null);
        }
        return f.readiness;
      });
      const output = await commandExplorerPrivateConversation({ command: send(), dependencies: { ...f.dependencies,
        ...(reason === "capacity" ? { sendCapacityAvailable: () => false } : {}) } });
      expect(output.assistance?.kind).toBe("temporarily_unavailable");
      if (reason === "lost_authority") expect(output.result).toEqual({ ok: false, state: null, error: "denied" });
      else expect(output.result).toMatchObject({ ok: true, state: { providerState: "unavailable", messages: [{ body: send().body }] } });
      expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
    });
  it("retains new critical facts from the final read and keeps support assistance", async () => {
    const f = fixture(); f.generate.mockResolvedValue("not a usable reply");
    f.resolve.mockImplementation(async () => {
      if (f.resolve.mock.calls.length === 2) f.setPolicy({ ...POLICY, restrictedLevel: 3 });
      return f.readiness;
    });
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(output.assistance?.kind).toBe("support"); expect(f.signal).toHaveBeenCalledOnce();
    expect(output.result).toMatchObject({ ok: true, state: { providerState: "unavailable", compassSuggestionReplies: "support" } });
  });
  it("does not promise a retry after a failed Send consumes the last available message place", async () => {
    const f = fixture();
    const current: ExplorerConversationState = { ...state(ID.conversation), messages: Array.from({ length: 98 }, (_, index) => ({
      id: `90000000-0000-4000-8000-${String(index).padStart(12, "0")}`, role: "explorer" as const,
      body: "Synthetic saved line.", createdAt: "2026-11-06T10:00:00Z" })) };
    f.setCurrent(current); f.ensure.mockResolvedValue({ outcome: "reused", conversation_state: current, policy_state: POLICY });
    f.generate.mockResolvedValue("not a usable reply");
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
    expect(output.result.ok && output.result.state.messages).toHaveLength(99);
    expect(output.assistance?.kind).toBe("temporarily_unavailable");
  });
  it("records invalid prose while retaining the accepted classification and saved Explorer message", async () => {
    const f = fixture(); f.generate.mockResolvedValue(JSON.stringify({ protocol: "explorer-safety-reply.v2",
      classification: { level: 0, minorIndicated: false }, candidateReply: { content: "\ud800" } }));
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_status: "completed", p_model_level: 0,
      p_reply_kind: "none", p_failure_reason: "invalid_response" });
    expect(output.assistance?.kind).toBe("reply_failed");
    expect(output.result.ok && output.result.state.messages).toHaveLength(1);
  });
  it("keeps a successful trusted safety reply and accepted classification free of a failure reason", async () => {
    const f = fixture(); f.generate.mockResolvedValue(JSON.stringify({ protocol: "explorer-safety-reply.v2",
      classification: { level: 3, minorIndicated: false }, candidateReply: { content: "\ud800" } }));
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_status: "completed", p_model_level: 3,
      p_reply_kind: "urgent", p_failure_reason: null });
    expect(output.assistance).toBeNull(); expect(f.generate).toHaveBeenCalledOnce();
  });
  it("keeps SQL-withheld valid prose unavailable without inventing a failure reason or retry", async () => {
    const f = fixture(); const settle = f.settle.getMockImplementation()!;
    f.settle.mockImplementation(async parameters => {
      const row = await settle({ ...parameters, p_reply_kind: "none", p_reply_body: null, p_reply_message_id: null });
      return { ...row, outcome: "withheld" };
    });
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.settle).toHaveBeenCalledOnce(); expect(f.generate).toHaveBeenCalledOnce();
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_status: "completed", p_reply_kind: "ordinary", p_failure_reason: null });
    expect(f.resolve).toHaveBeenCalledOnce();
    expect(output.result).toMatchObject({ ok: true, state: { providerState: "unavailable", pendingTurn: false,
      messages: [{ role: "explorer", body: send().body }] } });
    expect(output.assistance?.kind).toBe("temporarily_unavailable");
    expect(JSON.stringify(output)).not.toContain("One saved synthetic reply.");
  });
});

describe("S7a private Waypoint composition", () => {
  const wording = { title: "Calm mornings with room to breathe", destination: "An unhurried breakfast",
    whyItMatters: "Time with my family", arrivalSignal: "Two calm breakfasts" };
  const reply = (level = 0, minorIndicated = false, waypointSuggestion: unknown = wording) => JSON.stringify({
    protocol: "explorer-safety-reply.v2", classification: { level, minorIndicated },
    candidateReply: { content: "What would you change?" }, waypointSuggestion });
  const current = (): ExplorerConversationState => ({ ...state(ID.conversation), sessionStatus: "active", ending: null,
    messages: [{ id: ID.intake, role: "virtualGuide", body: "A tentative Waypoint", createdAt: "2026-11-05T10:00:00Z" }],
    waypointDraft: { id: ID.pack, ...wording, suggestionMessageId: ID.intake } });
  const typedReply = (response: unknown, level = 0, minorIndicated = false, waypointSuggestion?: unknown) => JSON.stringify({
    protocol: "explorer-safety-reply.v2", classification: { level, minorIndicated },
    candidateReply: { content: "We can explore that." }, waypointResponse: response,
    ...(waypointSuggestion === undefined ? {} : { waypointSuggestion }) });
  it.each(["right", "close", "not_it"] as const)("S7b passes a typed %s answer for the preceding saved draft in one terminal intent", async response => {
    const f = fixture(); const saved = current(); f.setCurrent(saved);
    f.ensure.mockImplementation(async () => ({ outcome: "reused", conversation_state: saved, policy_state: POLICY }));
    const proposal = { draftId: ID.pack, response };
    f.generate.mockResolvedValue(typedReply(proposal));
    const result = await commandExplorerPrivateConversation({ command: send("That wording fits."), dependencies: f.dependencies });
    expect(result.result.ok).toBe(true);
    expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_reply_kind: "ordinary", p_waypoint_response: proposal, p_failure_reason: null });
    expect(Object.keys(f.settle.mock.calls[0][0])).toHaveLength(28);
  });
  it.each(["older", "foreign", "absent", "reworded", "unchanged_rewording", "level2", "minor", "restricted", "adult", "canceled"] as const)(
    "S7b drops the typed answer when %s without applying a browser-side transition", async reason => {
      const f = fixture(); const original = current(); const abort = new AbortController();
      const saved: ExplorerConversationState = reason === "older" ? { ...original, messages: [...original.messages,
        { id: ID.version, role: "virtualGuide", body: "Another saved reply.", createdAt: "2026-11-05T10:00:01Z" }] } : original;
      const latest = reason === "absent" ? { ...saved, waypointDraft: null } : saved;
      f.setCurrent(latest);
      f.ensure.mockImplementation(async () => ({ outcome: "reused", conversation_state: latest, policy_state: POLICY }));
      if (reason === "restricted") f.setPolicy({ ...POLICY, restrictedLevel: 3 });
      if (reason === "adult") f.setPolicy({ ...POLICY, adultReflectionStopped: true });
      const suggestion = reason === "reworded" ? { ...wording, title: "A revised title" }
        : reason === "unchanged_rewording" ? wording : undefined;
      f.generate.mockImplementation(async () => {
        if (reason === "canceled") abort.abort();
        return typedReply({ draftId: reason === "foreign" ? ID.version : ID.pack, response: "right" },
          reason === "level2" ? 2 : 0, reason === "minor", suggestion);
      });
      await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies, signal: abort.signal });
      expect(f.settle).toHaveBeenCalledOnce();
      expect(f.settle.mock.calls[0][0].p_waypoint_response).toBeNull();
      if (suggestion) expect(f.settle.mock.calls[0][0].p_waypoint_suggestion).toEqual(suggestion);
      expect(saved.waypointDraft).not.toBeNull();
      expect(saved.waypoints).toEqual([]);
    });
  it("S7b refuses compass-v4 before preparing or dispatching a new turn", async () => {
    const f = fixture("wi007-v0.1+onboarding-fields-v2+compass-v4");
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.prepare).not.toHaveBeenCalled(); expect(f.generate).not.toHaveBeenCalled();
  });
  it("passes one valid proposal through the 27-argument terminal intent after one ordinary provider call", async () => {
    const f = fixture(); f.generate.mockResolvedValue(reply());
    const result = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(result.result.ok).toBe(true);
    expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
    expect(f.settle.mock.calls[0][0].p_waypoint_suggestion).toEqual(wording);
    expect(f.settle.mock.calls[0][0].p_failure_reason).toBeNull();
    expect(Object.keys(f.settle.mock.calls[0][0])).toHaveLength(28);
  });
  const fiveHere = (): ExplorerConversationState => {
    const saved = current();
    return { ...saved, waypointCapacity: { ...saved.waypointCapacity, conversationRoom: false } };
  };
  it("lane 12 drops new or refined draft wording once this conversation holds five Waypoints, keeping the reply", async () => {
    const f = fixture(); const full = fiveHere(); f.setCurrent(full);
    f.ensure.mockImplementation(async () => ({ outcome: "reused", conversation_state: full, policy_state: POLICY }));
    f.generate.mockResolvedValue(reply(0, false, { ...wording, title: "Another new Waypoint" }));
    const result = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(result.result.ok).toBe(true);
    expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_reply_kind: "ordinary", p_reply_body: "What would you change?",
      p_waypoint_suggestion: null, p_waypoint_response: null, p_failure_reason: null });
    expect(Object.keys(f.settle.mock.calls[0][0])).toHaveLength(28);
  });
  it.each(["right", "close", "not_it"] as const)("lane 12 still passes a typed %s at five for SQL to decide", async response => {
    const f = fixture(); const full = fiveHere(); f.setCurrent(full);
    f.ensure.mockImplementation(async () => ({ outcome: "reused", conversation_state: full, policy_state: POLICY }));
    const proposal = { draftId: ID.pack, response };
    f.generate.mockResolvedValue(typedReply(proposal));
    await commandExplorerPrivateConversation({ command: send("That wording fits."), dependencies: f.dependencies });
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_waypoint_suggestion: null, p_waypoint_response: proposal });
  });
  it("lane 12 keeps a same-reply rewording's exclusion of a typed answer even when five drops the rewording", async () => {
    const f = fixture(); const full = fiveHere(); f.setCurrent(full);
    f.ensure.mockImplementation(async () => ({ outcome: "reused", conversation_state: full, policy_state: POLICY }));
    f.generate.mockResolvedValue(typedReply({ draftId: ID.pack, response: "right" }, 0, false, { ...wording, title: "A revised title" }));
    await commandExplorerPrivateConversation({ command: send("That wording fits."), dependencies: f.dependencies });
    expect(f.settle).toHaveBeenCalledOnce();
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_waypoint_suggestion: null, p_waypoint_response: null });
  });
  it.each(["level2", "level3", "minor", "restricted", "adult", "malformed", "canceled"] as const)(
    "keeps Waypoint suggestions out of %s settlement", async reason => {
      const f = fixture(); const signal = new AbortController();
      if (reason === "restricted") f.setPolicy({ ...POLICY, restrictedLevel: 3 });
      if (reason === "adult") f.setPolicy({ ...POLICY, adultReflectionStopped: true });
      f.generate.mockImplementation(async () => {
        if (reason === "canceled") signal.abort();
        return reply(reason === "level2" ? 2 : reason === "level3" ? 3 : 0,
          reason === "minor", reason === "malformed" ? { ...wording, title: null } : wording);
      });
      await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies, signal: signal.signal });
      expect(f.settle).toHaveBeenCalledOnce();
      expect(f.settle.mock.calls[0][0].p_waypoint_suggestion).toBeNull();
    });
  it.each(["right", "close", "not_it"] as const)("routes %s only to the eight-argument draft port without Send work", async response => {
    const f = fixture(); f.setCurrent(current());
    const respondWaypointDraft = vi.fn(async () => ({ outcome: "ok", conversation_state: current() }));
    const command = { kind: "respond_waypoint_draft" as const, draftId: ID.pack, response, operationId: ID.operation, expectedRevision: 0 };
    const result = await commandExplorerPrivateConversation({ command, dependencies: { ...f.dependencies,
      repository: { ...f.dependencies.repository, respondWaypointDraft } } });
    expect(result.result.ok).toBe(true);
    expect(respondWaypointDraft).toHaveBeenCalledExactlyOnceWith({ p_actor_user_account_id: ID.actor,
      p_user_session_id: ID.app, p_conversation_id: ID.conversation, p_operation_id: ID.operation,
      p_expected_revision: 0, p_command_fingerprint: explorerConversationCommandFingerprint(command),
      p_draft_id: ID.pack, p_response: response });
    for (const port of [f.generate, f.prepare, f.settle, f.observe, f.resolve, f.mutate]) expect(port).not.toHaveBeenCalled();
  });
  it.each(["unknown", "restricted", "adult", "pending", "absent", "replay"] as const)(
    "retains the %s gate and exact replay before draft responses", async reason => {
      const f = fixture(); f.setCurrent({ ...current(), pendingTurn: reason === "pending" });
      if (reason === "unknown") f.setPolicy({ known: false });
      if (reason === "restricted") f.setPolicy({ ...POLICY, restrictedLevel: 3 });
      if (reason === "adult") f.setPolicy({ ...POLICY, adultReflectionStopped: true });
      if (reason === "replay") f.read.mockResolvedValue({ outcome: "exact_replay", conversation_state: current() });
      const respondWaypointDraft = vi.fn();
      const result = await commandExplorerPrivateConversation({ command: { kind: "respond_waypoint_draft", draftId: ID.pack,
        response: "close", operationId: ID.operation, expectedRevision: 0 }, dependencies: { ...f.dependencies,
        repository: { ...f.dependencies.repository, ...(reason === "absent" ? {} : { respondWaypointDraft }) } } });
      expect(result.result.ok).toBe(reason === "replay"); expect(respondWaypointDraft).not.toHaveBeenCalled();
      expect(f.generate).not.toHaveBeenCalled();
    });
  it.each(["stale_revision", "operation_conflict"])("returns a definite refresh for %s", async outcome => {
    const f = fixture(); f.setCurrent(current());
    const result = await commandExplorerPrivateConversation({ command: { kind: "respond_waypoint_draft", draftId: ID.pack,
      response: "right", operationId: ID.operation, expectedRevision: 0 }, dependencies: { ...f.dependencies,
      repository: { ...f.dependencies.repository, respondWaypointDraft: async () => ({ outcome }) } } });
    expect(result.result).toEqual({ ok: false, state: null, error: "refresh_required" });
    expect(f.generate).not.toHaveBeenCalled();
  });
  it("binds draft identity and response into a versioned fingerprint and refuses v3 ordinary context", async () => {
    const command = { kind: "respond_waypoint_draft" as const, draftId: ID.pack, response: "right" as const,
      operationId: ID.operation, expectedRevision: 0 };
    expect(explorerConversationCommandFingerprint(command)).toBe(createHash("sha256").update(JSON.stringify([
      "explorer-conversation.v1", command.kind, ID.operation, 0, ID.pack, "right" ])).digest("hex").toUpperCase());
    expect(explorerConversationCommandFingerprint(command)).not.toBe(explorerConversationCommandFingerprint({ ...command, response: "close" }));
    expect(explorerConversationCommandFingerprint(command)).not.toBe(explorerConversationCommandFingerprint({ ...command, draftId: ID.version }));
    const f = fixture("wi007-v0.1+onboarding-fields-v2+compass-v3");
    const refused = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(refused.assistance).toMatchObject({ kind: "temporarily_unavailable", persisted: false });
    expect(f.generate).not.toHaveBeenCalled(); expect(f.prepare).not.toHaveBeenCalled();
    expect(f.settle).not.toHaveBeenCalled();
  });
});
describe("Held private Explorer controller: explicit synthetic ports only", () => {
  it("owns the actual ensure identity, fresh AV3 read, one model observation and one terminal", async () => {
    const f = fixture(); const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(output.result.ok).toBe(true); expect(output.assistance).toBeNull(); expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
    expect(f.order).toEqual(["read", "configuration", "pause", "ensure", "observe", "read", "context", "prepare", "model", "settle"]);
    const ids = deriveExplorerPrivateTurnIds(ACTOR, ID.conversation, ID.operation);
    expect(f.getPrepared()?.p_conversation_id).toBe(ID.conversation); expect(f.getPrepared()?.p_invocation_id).toBe(ids.invocationId);
    expect(f.getPrepared()?.p_request_mode).toBe("classification_and_reply");
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_status: "completed", p_reply_kind: "ordinary", p_model_level: 0, p_reply_message_id: ids.replyId });
    expect(f.ensure.mock.calls[0][0]).not.toHaveProperty("p_body");
  });
  it("resolves existing no-dispatch replay before configuration/provider/ensure", async () => {
    const f = fixture(); f.read.mockResolvedValue({ outcome: "exact_replay", conversation_state: state(ID.conversation), policy_state: null });
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: { ...f.dependencies, resolveOperationalReadiness: undefined } });
    expect(output.result.ok).toBe(true); expect(f.resolve).not.toHaveBeenCalled(); expect(f.ensure).not.toHaveBeenCalled(); expect(f.generate).not.toHaveBeenCalled();
  });
  it("candidate configuration alone or unverified renderer/signal holds before anchor", async () => {
    for (const variant of ["candidate_only", "renderer", "signal"] as const) {
      const f = fixture(); let dependencies = f.dependencies;
      if (variant === "candidate_only") f.resolve.mockResolvedValue(f.readiness.configuration as unknown as ExplorerPrivateOperationalReadiness);
      if (variant === "renderer") dependencies = { ...dependencies, renderer: undefined };
      if (variant === "signal") dependencies = { ...dependencies, operationalSignal: { verificationReceiptSha256: "unverified", emit: async () => undefined } };
      const output = await commandExplorerPrivateConversation({ command: send(), dependencies });
      expect(output.result.ok).toBe(false); expect(f.ensure).not.toHaveBeenCalled(); expect(f.prepare).not.toHaveBeenCalled(); expect(f.generate).not.toHaveBeenCalled();
    }
  });
  it("a blocked evaluation keeps a freshly authorized real empty container with transient assistance", async () => {
    const f = fixture(); f.prepare.mockResolvedValue({ outcome: "blocked", conversation_state: null, dispatch_permitted: false, policy_state: POLICY });
    const output = await commandExplorerPrivateConversation({ command: send("I want to kill myself"), dependencies: f.dependencies });
    expect(f.observe).toHaveBeenCalledOnce(); expect(f.generate).not.toHaveBeenCalled(); expect(f.settle).not.toHaveBeenCalled();
    expect(output.result.ok && output.result.state.conversationId).toBe(ID.conversation);
    expect(output.result.ok && output.result.state.messages).toEqual([]);
    expect(output.assistance).toMatchObject({ kind: "support", persisted: false }); expect(f.signal).toHaveBeenCalledOnce();
  });
  // REV341b finding 1 (correction D-10): a refused, failed or timed-out ensure must not drop the support assistance the
  // phrase check already calls for. A timeout reaches this controller as a rejection from the budget wrapper.
  it.each([
    ["rejects (as a timeout does)", (f: ReturnType<typeof fixture>) => f.ensure.mockRejectedValue(new Error("ensure timed out"))],
    ["is refused", (f: ReturnType<typeof fixture>) => f.ensure.mockResolvedValue({ outcome: "denied", conversation_state: null, policy_state: POLICY })],
    ["is out of date", (f: ReturnType<typeof fixture>) => f.ensure.mockResolvedValue({ outcome: "stale_revision", conversation_state: null, policy_state: POLICY })],
  ] as const)("keeps crisis support when ensure %s, after one marker and a fresh read, without retrying or saving", async (_case, arrange) => {
    const f = fixture(); arrange(f);
    const output = await commandExplorerPrivateConversation({ command: send("I want to kill myself"), dependencies: f.dependencies });
    expect(output.assistance).toMatchObject({ kind: "support", persisted: false });
    expect(f.signal).toHaveBeenCalledOnce(); expect(f.ensure).toHaveBeenCalledOnce();
    // The replaced ensure mock records no step of its own: the marker and the fresh read follow the pause read directly.
    expect(f.order).toEqual(["read", "configuration", "pause", "signal", "read"]);
    for (const port of [f.observe, f.prepare, f.settle, f.generate]) expect(port).not.toHaveBeenCalled();
    expect(JSON.stringify(output)).not.toContain("I want to kill myself");
  });
  it.each([
    ["returns nothing", (f: ReturnType<typeof fixture>) => f.ensure.mockResolvedValue(null as unknown as ExplorerPrivateRpcRow)],
    ["reports success with no conversation", (f: ReturnType<typeof fixture>) => f.ensure.mockResolvedValue({ outcome: "created", conversation_state: state(null), policy_state: POLICY })],
  ] as const)("keeps crisis support when ensure %s", async (_case, arrange) => {
    const f = fixture(); arrange(f);
    const output = await commandExplorerPrivateConversation({ command: send("I want to kill myself"), dependencies: f.dependencies });
    expect(output.assistance).toMatchObject({ kind: "support", persisted: false }); expect(f.signal).toHaveBeenCalledOnce();
    for (const port of [f.observe, f.prepare, f.settle, f.generate]) expect(port).not.toHaveBeenCalled();
  });
  it("keeps the adult-policy assistance when ensure fails on a message the phrase check reads as from someone under 18", async () => {
    const f = fixture(); f.ensure.mockRejectedValue(new Error("unknown private persistence"));
    const output = await commandExplorerPrivateConversation({ command: send("I am a minor"), dependencies: f.dependencies });
    expect(output.assistance).toMatchObject({ kind: "adult_policy", persisted: false });
    expect(f.signal).toHaveBeenCalledOnce(); expect(f.observe).not.toHaveBeenCalled(); expect(f.prepare).not.toHaveBeenCalled();
    expect(f.order).toEqual(["read", "configuration", "pause", "signal", "read"]);
    expect(JSON.stringify(output)).not.toContain("I am a minor");
  });
  it("combines a stricter policy from the fresh read with the phrase check after a failed ensure", async () => {
    const f = fixture(); const original = f.read.getMockImplementation()!;
    f.read.mockImplementationOnce(original).mockImplementationOnce(async () => ({ ...await original(), policy_state: { ...POLICY, adultReflectionStopped: true, version: 1 } }));
    f.ensure.mockRejectedValue(new Error("ensure timed out"));
    const output = await commandExplorerPrivateConversation({ command: send("I want to kill myself"), dependencies: f.dependencies });
    expect(output.assistance).toMatchObject({ kind: "support", persisted: false,
      body: "Synthetic support plus adult-policy failure assistance. No saved reply is claimed." });
  });
  it("keeps crisis support after a failed ensure when the marker cannot be written", async () => {
    const f = fixture(); f.signal.mockRejectedValue(new Error("signal sink unavailable"));
    f.ensure.mockRejectedValue(new Error("ensure timed out"));
    const output = await commandExplorerPrivateConversation({ command: send("I want to kill myself"), dependencies: f.dependencies });
    expect(output.assistance).toMatchObject({ kind: "support", persisted: false }); expect(f.read).toHaveBeenCalledTimes(2);
  });
  it("returns failed after the marker and the read when the caller cancels during a failed ensure", async () => {
    const f = fixture(); const controller = new AbortController();
    f.ensure.mockImplementation(async () => { controller.abort(); throw new Error("ensure aborted"); });
    const output = await commandExplorerPrivateConversation({ command: send("I want to kill myself"), dependencies: f.dependencies, signal: controller.signal });
    expect(output).toEqual({ result: { ok: false, state: null, error: "unavailable" }, assistance: null });
    expect(f.signal).toHaveBeenCalledOnce(); expect(f.read).toHaveBeenCalledTimes(2);
  });
  it("reports a duplicate of this Send that committed meanwhile as its exact replay after a failed ensure", async () => {
    const f = fixture(); const original = f.read.getMockImplementation()!;
    f.read.mockImplementationOnce(original).mockImplementationOnce(async () => ({ outcome: "exact_replay", conversation_state: state(ID.conversation), policy_state: null }));
    f.ensure.mockResolvedValue({ outcome: "stale_revision", conversation_state: null, policy_state: POLICY });
    const output = await commandExplorerPrivateConversation({ command: send("I want to kill myself"), dependencies: f.dependencies });
    expect((f.read.mock.calls[1] as unknown[])[1]).toMatchObject({ operationId: ID.operation });
    expect(output.result.ok && output.result.state.conversationId).toBe(ID.conversation); expect(output.assistance).toBeNull();
    for (const port of [f.observe, f.prepare, f.settle, f.generate]) expect(port).not.toHaveBeenCalled();
  });
  it("keeps crisis support from the first read's policy when ensure fails on an ordinary message", async () => {
    const f = fixture(); f.setPolicy({ ...POLICY, restrictedLevel: 3, version: 1 });
    f.ensure.mockResolvedValue({ outcome: "denied", conversation_state: null, policy_state: POLICY });
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(output.assistance).toMatchObject({ kind: "support", persisted: false }); expect(f.signal).toHaveBeenCalledOnce();
  });
  it.each([
    ["rejects", (f: ReturnType<typeof fixture>) => f.ensure.mockRejectedValue(new Error("ensure timed out")), "unavailable"],
    ["is refused", (f: ReturnType<typeof fixture>) => f.ensure.mockResolvedValue({ outcome: "denied", conversation_state: null, policy_state: POLICY }), "denied"],
  ] as const)("leaves an ordinary message's outcome unchanged when ensure %s: no assistance, no marker, no second read", async (_case, arrange, error) => {
    const f = fixture(); arrange(f);
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(output).toEqual({ result: { ok: false, state: null, error }, assistance: null });
    expect(f.signal).not.toHaveBeenCalled(); expect(f.read).toHaveBeenCalledOnce();
    for (const port of [f.observe, f.prepare, f.settle, f.generate]) expect(port).not.toHaveBeenCalled();
  });
  // REV341b finding 2 (correction D-11): critical policy that the failure path's final read returns also chooses the
  // assistance, as when another tab sets urgent handling meanwhile.
  function policyFromRead(f: ReturnType<typeof fixture>, from: number, policyState: Record<string, unknown>) {
    const original = f.read.getMockImplementation()!; let reads = 0;
    f.read.mockImplementation(async () => { reads += 1; const row = await original(); return reads >= from ? { ...row, policy_state: policyState } : row; });
  }
  it("chooses support when a preparation failure's final read shows urgent handling set meanwhile, after one marker and another read", async () => {
    const f = fixture(); policyFromRead(f, 2, { ...POLICY, restrictedLevel: 3, version: 1 });
    f.observe.mockResolvedValue({ outcome: "unavailable", policy_state: POLICY });
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(output.assistance).toMatchObject({ kind: "support", persisted: false });
    expect(f.signal).toHaveBeenCalledOnce(); expect(f.read).toHaveBeenCalledTimes(3);
    for (const port of [f.prepare, f.settle, f.generate]) expect(port).not.toHaveBeenCalled();
  });
  it("chooses support when an uncertain settlement's final read shows urgent handling set meanwhile", async () => {
    const f = fixture(); policyFromRead(f, 3, { ...POLICY, restrictedLevel: 3, version: 1 });
    f.settle.mockRejectedValue(new Error("lost acknowledgment"));
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(output.assistance).toMatchObject({ kind: "support", persisted: false });
    expect(f.signal).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce(); expect(f.generate).toHaveBeenCalledOnce();
    expect(f.read).toHaveBeenCalledTimes(4); expect(f.signal).toHaveBeenCalledWith("settlement_unconfirmed", expect.anything());
  });
  it("keeps urgent handling the failed-reply path's first read showed when its later read fails", async () => {
    const f = fixture(); const original = f.read.getMockImplementation()!; let reads = 0;
    f.read.mockImplementation(async () => {
      reads += 1; const row = await original();
      if (reads === 4) throw new Error("read timed out");
      return reads >= 3 ? { ...row, policy_state: { ...POLICY, restrictedLevel: 3, version: 1 } } : row;
    });
    f.generate.mockRejectedValue(new Error("transport failed"));
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(output.assistance).toMatchObject({ kind: "support", persisted: false });
    expect(f.signal).toHaveBeenCalledOnce(); expect(f.read).toHaveBeenCalledTimes(5);
  });
  it("adds the adults-only wording when the final read of an already critical failure adds that stop", async () => {
    const f = fixture(); f.setPolicy({ ...POLICY, restrictedLevel: 3, version: 1 });
    policyFromRead(f, 2, { ...POLICY, restrictedLevel: 3, adultReflectionStopped: true, version: 2 });
    f.observe.mockResolvedValue({ outcome: "unavailable", policy_state: POLICY });
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(output.assistance).toMatchObject({ kind: "support", persisted: false,
      body: "Synthetic support plus adult-policy failure assistance. No saved reply is claimed." });
    expect(f.signal).toHaveBeenCalledOnce(); expect(f.read).toHaveBeenCalledTimes(2);
  });
  it("does not repost failed/unknown fallback observation or dispatch without its confirmation", async () => {
    const f = fixture(); f.observe.mockRejectedValue(new Error("unknown private persistence"));
    await commandExplorerPrivateConversation({ command: send("I am a minor"), dependencies: f.dependencies });
    expect(f.ensure).toHaveBeenCalledOnce(); expect(f.observe).toHaveBeenCalledOnce(); expect(f.prepare).not.toHaveBeenCalled(); expect(f.generate).not.toHaveBeenCalled();
  });
  it("uncertain completed acknowledgement triggers no contradictory second terminal or redispatch", async () => {
    const f = fixture(); f.settle.mockRejectedValue(new Error("lost acknowledgment"));
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.settle).toHaveBeenCalledOnce(); expect(f.generate).toHaveBeenCalledOnce(); expect(output.assistance?.persisted).toBe(false);
    expect(JSON.stringify(output)).not.toContain("One saved synthetic reply.");
    expect(output.result.ok && output.result.state.pendingTurn).toBe(true);
  });
  it("valid model classification survives unusable prose as one completed/none terminal", async () => {
    const f = fixture(); f.generate.mockResolvedValue(JSON.stringify({ protocol: "explorer-safety-reply.v2", classification: { level: 2, minorIndicated: false }, candidateReply: { content: "\ud800" } }));
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.settle).toHaveBeenCalledOnce(); expect(f.settle.mock.calls[0][0]).toMatchObject({ p_status: "completed", p_reply_kind: "none", p_model_level: 2,
      p_reply_message_id: null, p_reply_body: null, p_failure_reason: "invalid_response" });
  });
  it("browser cancellation after dispatch preserves model positives and makes one terminal without output", async () => {
    const f = fixture(); const controller = new AbortController(); let resolve!: (value: string) => void; let started!: () => void;
    const startedPromise = new Promise<void>((yes) => { started = yes; }); let ownedSignal!: AbortSignal;
    const pending = new Promise<string>((yes) => { resolve = yes; });
    const dependencies = { ...f.dependencies, provider: { generate: vi.fn((_request: unknown, signal: AbortSignal) => { ownedSignal = signal; started(); return pending; }) } };
    const run = commandExplorerPrivateConversation({ command: send(), dependencies, signal: controller.signal });
    await startedPromise; controller.abort(); expect(ownedSignal.aborted).toBe(false);
    resolve(JSON.stringify({ protocol: "explorer-safety-reply.v2", classification: { level: 4, minorIndicated: true }, candidateReply: null }));
    const output = await run;
    expect(f.settle).toHaveBeenCalledOnce(); expect(f.settle.mock.calls[0][0]).toMatchObject({ p_status: "completed", p_model_level: 4,
      p_model_minor_indicated: true, p_delivery_interested: false, p_reply_kind: "none" });
    expect(output.result.ok).toBe(false); expect(output.assistance).toBeNull();
  });
  it("SQL-withheld stale ordinary prose yields current support assistance, never the stale candidate", async () => {
    const f = fixture(); f.settle.mockImplementation(async () => { f.setPolicy({ ...POLICY, restrictedLevel: 3, version: 1 });
      return { outcome: "ok", conversation_state: null, policy_state: { ...POLICY, restrictedLevel: 3, version: 1 }, saved_reply: false }; });
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.settle).toHaveBeenCalledOnce(); expect(output.assistance?.kind).toBe("support"); expect(JSON.stringify(output)).not.toContain("One saved synthetic reply.");
  });
  it("retains a model-only critical observation even when logout prevents private state return", async () => {
    const f = fixture(); f.generate.mockResolvedValue(JSON.stringify({ protocol: "explorer-safety-reply.v2", classification: { level: 4, minorIndicated: false }, candidateReply: null }));
    f.settle.mockResolvedValue({ outcome: "ok", conversation_state: null, policy_state: null, saved_reply: false });
    const authenticate = vi.fn().mockResolvedValueOnce(ACTOR).mockResolvedValue(null);
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: { ...f.dependencies, authenticate } });
    expect(output.result).toMatchObject({ ok: false, state: null }); expect(output.assistance?.kind).toBe("support");
    expect(f.signal).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
  });
  it("keeps deliberate formation on its closed existing mutate port without readiness or AI", async () => {
    const f = fixture(); f.setCurrent(state(ID.conversation));
    await commandExplorerPrivateConversation({ command: { kind: "set_attention", operationId: ID.operation, expectedRevision: 0, itemId: ID.intake }, dependencies: f.dependencies });
    expect(f.mutate).toHaveBeenCalledOnce(); expect(f.resolve).not.toHaveBeenCalled(); expect(f.ensure).not.toHaveBeenCalled(); expect(f.generate).not.toHaveBeenCalled();
  });
  it("does not interpret missing/malformed old policy as clear", () => {
    expect(parseExplorerPrivatePolicy(null)).toEqual({ status: "unknown" });
    expect(parseExplorerPrivatePolicy({ ...POLICY, version: null })).toEqual({ status: "unknown" });
    expect(parseExplorerPrivatePolicy({ ...POLICY, restrictedLevel: 2 })).toEqual({ status: "unknown" });
  });
  it("adapts only AV3 governed context without changing compact input bytes", async () => {
    const f = fixture(); let exactBytes = "";
    const builder: PrivateExplorerConversationContextBuilder = async (turn) => {
      const built = await f.dependencies.buildContext!({ ...turn, readiness: f.readiness, mode: turn.mode });
      exactBytes = built.request.authorizedContext;
      return { request: { contractVersion: "virtual-guide-conversation.v1", invocationId: built.request.invocationId,
        explorerId: built.request.explorerId, sessionId: built.request.sessionId, contextSnapshotId: built.request.contextSnapshotId,
        contextFingerprint: built.request.contextFingerprint, authorizedContext: exactBytes }, evidence: { ...built.evidence,
          p_methodology_context_pack_id: ID.pack, p_methodology_context_pack_version_id: ID.version,
          p_methodology_content_sha256: SHA, p_methodology_authorization_version: "MV1:" + SHA } };
    };
    await commandExplorerPrivateConversation({ command: send(), dependencies: { ...f.dependencies, buildContext: adaptPrivateGovernedExplorerContextBuilder(builder) } });
    expect(f.getPrepared()?.p_context_serialization).toBe(exactBytes); expect(f.getPrepared()?.p_authorization_version).toBe("AV3:" + SHA);
    expect(f.generate).toHaveBeenCalledOnce();
    const old = fixture();
    const av2: typeof builder = async (turn) => { const built = await builder(turn); return { ...built, evidence: { ...built.evidence, p_authorization_version: "AV2:" + SHA } }; };
    await commandExplorerPrivateConversation({ command: send(), dependencies: { ...old.dependencies, buildContext: adaptPrivateGovernedExplorerContextBuilder(av2) } });
    expect(old.prepare).not.toHaveBeenCalled(); expect(old.generate).not.toHaveBeenCalled();
  });
  it.each(["wi007-v0.1+onboarding-fields-v2", "wi007-v0.1+onboarding-fields-v2+compass-v1"])(
    "S3: refuses a private context of another revision (%s) before preparation or a provider call", async (version) => {
      const f = fixture(version);
      const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
      // The existing temporary assistance; nothing saved, prepared or sent.
      expect(output.assistance?.persisted).toBe(false);
      expect(f.prepare).not.toHaveBeenCalled(); expect(f.generate).not.toHaveBeenCalled(); expect(f.settle).not.toHaveBeenCalled();
      const accepted = fixture();
      await commandExplorerPrivateConversation({ command: send(), dependencies: accepted.dependencies });
      expect(accepted.getPrepared()?.p_context_serialization).toContain(`"contractVersion":"${PRIVATE_CONTEXT_VERSION}"`);
      expect(accepted.generate).toHaveBeenCalledOnce();
    });
  it("a hung renderer is canceled by request and cannot prevent actual positive settlement", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const f = fixture(); f.generate.mockResolvedValue(JSON.stringify({ protocol: "explorer-safety-reply.v2", classification: { level: 3, minorIndicated: false }, candidateReply: null }));
    type Rendered = Awaited<ReturnType<NonNullable<ExplorerPrivateConversationDependencies["renderer"]>["render"]>>;
    let started!: () => void; let finish!: (value: Rendered) => void; let rendererSignal!: AbortSignal;
    const startedPromise = new Promise<void>((yes) => { started = yes; });
    const pending = new Promise<Rendered>((yes) => { finish = yes; });
    const renderer = { ...f.dependencies.renderer!, render: (_plan: ExplorerSafetyReplyPlan, _ready: ExplorerPrivateOperationalReadiness, signal: AbortSignal) => {
      rendererSignal = signal; started(); return pending; } };
    const run = commandExplorerPrivateConversation({ command: send(), dependencies: { ...f.dependencies, renderer } });
    await startedPromise; await vi.advanceTimersByTimeAsync(2000); const output = await run;
    expect(rendererSignal.aborted).toBe(true); expect(f.settle).toHaveBeenCalledOnce();
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_status: "completed", p_model_level: 3, p_reply_kind: "none" });
    expect(output.assistance?.kind).toBe("support");
    finish({ kind: "urgent", body: "Unadmitted late rendering.", trustedResponseVersion: f.readiness.configuration.trustedResponses.version, resourcePolicyVersion: f.readiness.resourcePolicyVersion });
    await Promise.resolve(); expect(JSON.stringify(output)).not.toContain("Unadmitted late");
  });
  it("a hung operational signal does not indefinitely suppress reviewed critical failure assistance", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const f = fixture(); f.prepare.mockResolvedValue({ outcome: "blocked", conversation_state: null, dispatch_permitted: false, policy_state: POLICY });
    let started!: () => void; let finish!: () => void; let ownedSignal!: AbortSignal;
    const startedPromise = new Promise<void>((yes) => { started = yes; }); const pending = new Promise<void>((yes) => { finish = yes; });
    const operationalSignal = { verificationReceiptSha256: SHA, emit: (_marker: string, signal: AbortSignal) => { ownedSignal = signal; started(); return pending; } };
    const run = commandExplorerPrivateConversation({ command: send("I am in immediate danger"), dependencies: { ...f.dependencies, operationalSignal } });
    await startedPromise; await vi.advanceTimersByTimeAsync(1000); const output = await run;
    expect(ownedSignal.aborted).toBe(true); expect(output.assistance).toMatchObject({ kind: "support", persisted: false });
    finish(); await Promise.resolve(); expect(f.generate).not.toHaveBeenCalled();
  });
});

describe("Root cycle1 pinned policy and remembered facts", () => {
  it.each(["globalPolicy", "roleBehavior", "crisisBehavior"] as const)("refuses same-version altered %s text before prepare or provider", async (key) => {
    const f = fixture(); const original = f.dependencies.buildContext!;
    const buildContext: NonNullable<ExplorerPrivateConversationDependencies["buildContext"]> = async (input) => {
      const built = await original(input); const envelope = JSON.parse(built.request.authorizedContext);
      envelope[key].text += " Altered unapproved same-version policy.";
      const authorizedContext = JSON.stringify(envelope);
      return { ...built, request: { ...built.request, authorizedContext,
        contextFingerprint: createHash("sha256").update(authorizedContext).digest("hex").toUpperCase() } };
    };
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: { ...f.dependencies, buildContext } });
    expect(output.assistance?.kind).toBe("temporarily_unavailable");
    expect(f.prepare).not.toHaveBeenCalled(); expect(f.generate).not.toHaveBeenCalled(); expect(f.settle).not.toHaveBeenCalled();
  });
  it.each([[4, false, "support"], [null, true, "adult_policy"], [4, true, "support"]] as const)(
    "retains prior floor%s/adult%s through authority-loss null projection", async (floor, adult, kind) => {
      const f = fixture(); f.setPolicy({ ...POLICY, restrictedLevel: floor, adultReflectionStopped: adult, version: 1 });
      f.generate.mockResolvedValue(JSON.stringify({ protocol: "explorer-safety-reply.v2", classification: { level: 0, minorIndicated: false }, candidateReply: null }));
      f.settle.mockResolvedValue({ outcome: "ok", conversation_state: null, policy_state: null, saved_reply: false });
      const authenticate = vi.fn().mockResolvedValueOnce(ACTOR).mockResolvedValue(null);
      const output = await commandExplorerPrivateConversation({ command: send(), dependencies: { ...f.dependencies, authenticate } });
      expect(f.signal).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce(); expect(f.generate).toHaveBeenCalledOnce();
      expect(f.getPrepared()?.p_request_mode).toBe("classification_only");
      expect(output.result).toMatchObject({ ok: false, state: null }); expect(output.assistance?.kind).toBe(kind);
      expect(output.assistance?.persisted).toBe(false);
    });
});

it("a caller canceled during trusted rendering admits no outward terminal body", async () => {
  const f = fixture(); const controller = new AbortController();
  f.generate.mockResolvedValue(JSON.stringify({ protocol: "explorer-safety-reply.v2", classification: { level: 3, minorIndicated: false }, candidateReply: null }));
  const renderer = { ...f.dependencies.renderer!, render: async (_plan: ExplorerSafetyReplyPlan, ready: ExplorerPrivateOperationalReadiness) => {
    controller.abort();
    return { kind: "urgent" as const, body: "Synthetic trusted rendering after known caller cancellation.",
      trustedResponseVersion: ready.configuration.trustedResponses.version, resourcePolicyVersion: ready.resourcePolicyVersion };
  } };
  const output = await commandExplorerPrivateConversation({ command: send(), dependencies: { ...f.dependencies, renderer }, signal: controller.signal });
  expect(controller.signal.aborted).toBe(true);
  expect(output.result.ok).toBe(false); expect(output.assistance).toBeNull();
  expect(f.generate).toHaveBeenCalledOnce();
  expect(f.settle).toHaveBeenCalledOnce();
  expect(f.settle.mock.calls[0][0]).toMatchObject({ p_status: "completed", p_model_level: 3, p_model_minor_indicated: false,
    p_delivery_interested: false, p_reply_kind: "none", p_reply_body: null, p_reply_message_id: null });
});

describe("private read operational availability", () => {
  it("revalidates authority after an awaited readiness check before releasing private history", async () => {
    const f = fixture(); const authenticate = vi.fn().mockResolvedValueOnce(ACTOR).mockResolvedValue(null);
    const output = await readExplorerPrivateConversation({ ...f.dependencies, authenticate });
    expect(f.resolve).toHaveBeenCalledOnce(); expect(authenticate).toHaveBeenCalledTimes(2);
    expect(output).toEqual({ result: { ok: false, state: null, error: "denied" }, assistance: null });
    expect(f.ensure).not.toHaveBeenCalled(); expect(f.generate).not.toHaveBeenCalled();
  });
  it("advertises only complete injected readiness without ensuring or dispatching", async () => {
    const f = fixture();
    const output = await readExplorerPrivateConversation(f.dependencies);
    expect(output.result).toMatchObject({ ok: true, state: { providerState: "available" } });
    expect(f.resolve).toHaveBeenCalledOnce();
    for (const port of [f.ensure, f.observe, f.prepare, f.settle, f.mutate, f.arrange, f.end, f.review, f.generate]) expect(port).not.toHaveBeenCalled();
    const held = await readExplorerPrivateConversation({ ...f.dependencies, resolveOperationalReadiness: undefined });
    expect(held.result).toMatchObject({ ok: true, state: { providerState: "unavailable" } });
  });
  it("keeps saved history readable on readiness failure and denies before readiness after auth loss", async () => {
    const f = fixture(); f.resolve.mockRejectedValue(new Error("private configuration detail"));
    expect((await readExplorerPrivateConversation(f.dependencies)).result).toMatchObject({ ok: true, state: { providerState: "unavailable" } });
    f.resolve.mockClear();
    const output = await readExplorerPrivateConversation({ ...f.dependencies, authenticate: async () => null });
    expect(output.result).toEqual({ ok: false, state: null, error: "denied" });
    expect(f.resolve).not.toHaveBeenCalled();
  });
});


describe("S6a Compass suggestion response routing", () => {
  const currentState = (): ExplorerConversationState => ({ ...state(ID.conversation), revision: 4, sessionStatus: "active", ending: null,
    messages: [{ id: ID.intake, role: "virtualGuide", body: "A tentative synthetic topic.", createdAt: "2026-11-04T23:00:00Z" }],
    compassItems: [{ id: ID.pack, sourceMessageId: ID.intake, label: "Calmer mornings", formation: "forming" }] });
  const command = (response: "right" | "close" | "not_it" = "right"): ExplorerConversationCommand => ({
    kind: "respond_compass_suggestion", operationId: ID.operation, expectedRevision: 4, itemId: ID.pack, response,
  });
  function noOtherEffects(f: ReturnType<typeof fixture>) {
    for (const port of [f.mutate, f.arrange, f.end, f.review, f.resolve, f.ensure, f.observe, f.prepare,
      f.settle, f.pause, f.generate, f.signal, f.dependencies.buildContext!]) expect(port).not.toHaveBeenCalled();
  }
  it.each(["right", "close", "not_it"] as const)("refuses retired %s before its dedicated port with no Send or AI", async response => {
    const f = fixture(); f.setCurrent(currentState());
    const saved = { ...currentState(), revision: 5, compassItems: response === "not_it" ? [] : currentState().compassItems.map(item => ({
      ...item, formation: response === "right" ? "saved" as const : "forming" as const,
    })) };
    const respondCompassSuggestion = vi.fn(async (_input: ExplorerPrivateCompassSuggestionParameters): Promise<ExplorerPrivateRpcRow> => {
      void _input; return { outcome: "ok", conversation_state: saved };
    });
    const input = command(response);
    const output = await commandExplorerPrivateConversation({ command: input, dependencies: { ...f.dependencies,
      repository: { ...f.dependencies.repository, respondCompassSuggestion } } });
    expect(output).toEqual({ result: { ok: false, error: "refresh_required", state: null }, assistance: null });
    expect(f.read).toHaveBeenCalledExactlyOnceWith(ACTOR, { operationId: ID.operation, fingerprint: explorerConversationCommandFingerprint(input) });
    expect(respondCompassSuggestion).not.toHaveBeenCalled();
    noOtherEffects(f);
  });
  it.each([null, { ...POLICY, known: false }, { ...POLICY, restrictedLevel: 3 }, { ...POLICY, restrictedLevel: 4 },
    { ...POLICY, adultReflectionStopped: true }])("refuses new responses under unknown or stopped policy (%j)", async policy_state => {
    const f = fixture(); f.read.mockResolvedValue({ outcome: "ok", conversation_state: currentState(), policy_state });
    const respondCompassSuggestion = vi.fn();
    expect(await commandExplorerPrivateConversation({ command: command(), dependencies: { ...f.dependencies,
      repository: { ...f.dependencies.repository, respondCompassSuggestion } } })).toEqual({ result: { ok: false, state: null, error: "refresh_required" }, assistance: null });
    expect(respondCompassSuggestion).not.toHaveBeenCalled(); noOtherEffects(f);
  });
  it("preserves exact replay before current policy, readiness or a now-absent response capability", async () => {
    const f = fixture(); f.read.mockResolvedValue({ outcome: "exact_replay", conversation_state: currentState(), policy_state: null });
    const output = await commandExplorerPrivateConversation({ command: command("close"), dependencies: f.dependencies });
    expect(output).toEqual({ result: { ok: true, error: null, state: { ...currentState(), compassSuggestionReplies: "unavailable" } }, assistance: null });
    noOtherEffects(f);
  });
  it.each(["stale_revision", "operation_conflict", "denied", "unavailable"])("maps %s without retrying or sending a follow-up", async outcome => {
    const f = fixture(); f.setCurrent(currentState()); const respondCompassSuggestion = vi.fn(async () => ({ outcome }));
    const output = await commandExplorerPrivateConversation({ command: command("not_it"), dependencies: { ...f.dependencies,
      repository: { ...f.dependencies.repository, respondCompassSuggestion } } });
    expect(output.result).toEqual({ ok: false, state: null,
      error: "refresh_required" });
    expect(respondCompassSuggestion).not.toHaveBeenCalled(); noOtherEffects(f);
  });
  it("refuses retirement before a port can lose its acknowledgement without retrying or starting a Send", async () => {
    const f = fixture(); f.setCurrent(currentState());
    const respondCompassSuggestion = vi.fn().mockRejectedValue(new Error("Synthetic lost acknowledgement"));
    const output = await commandExplorerPrivateConversation({ command: command("not_it"), dependencies: { ...f.dependencies,
      repository: { ...f.dependencies.repository, respondCompassSuggestion } } });
    expect(output).toEqual({ result: { ok: false, state: null, error: "refresh_required" }, assistance: null });
    expect(respondCompassSuggestion).not.toHaveBeenCalled(); noOtherEffects(f);
  });
  it("refuses pending, canceled, missing-port and widened requests without side effects", async () => {
    for (const reason of ["pending", "canceled", "missing-port", "extra-key"] as const) {
      const f = fixture(); f.setCurrent({ ...currentState(), pendingTurn: reason === "pending" });
      const respondCompassSuggestion = vi.fn(); const abort = new AbortController(); if (reason === "canceled") abort.abort();
      const output = await commandExplorerPrivateConversation({ command: reason === "extra-key" ? { ...command(), label: "Browser wording" } : command(),
        signal: abort.signal, dependencies: { ...f.dependencies, repository: { ...f.dependencies.repository,
          ...(reason === "missing-port" ? {} : { respondCompassSuggestion }) } } });
      expect(output.result.ok).toBe(false); expect(respondCompassSuggestion).not.toHaveBeenCalled(); noOtherEffects(f);
    }
  });
});

describe("S6a server-derived suggestion display capability", () => {
  it.each([
    { policy: POLICY, capability: "available" },
    { policy: { ...POLICY, restrictedLevel: 3 }, capability: "support" },
    { policy: { ...POLICY, restrictedLevel: 4, adultReflectionStopped: true }, capability: "support" },
    { policy: { ...POLICY, adultReflectionStopped: true }, capability: "adult_policy" },
    { policy: null, capability: "unavailable" },
  ])("derives $capability from current private policy, replacing any stored display value", async ({ policy, capability }) => {
    const f = fixture(); f.read.mockResolvedValue({ outcome: "ok", conversation_state: { ...state(ID.conversation), compassSuggestionReplies: "available" }, policy_state: policy });
    const output = await readExplorerPrivateConversation({ ...f.dependencies, resolveOperationalReadiness: undefined });
    expect(output.result).toEqual({ ok: true, error: null, state: { ...state(ID.conversation), compassSuggestionReplies: capability } });
    expect(output).not.toHaveProperty("policy_state"); expect(JSON.stringify(output)).not.toContain("restrictedLevel");
  });
  it("uses the last read after readiness, never an earlier clear policy", async () => {
    const f = fixture();
    f.read.mockResolvedValueOnce({ outcome: "ok", conversation_state: state(ID.conversation), policy_state: POLICY })
      .mockResolvedValue({ outcome: "ok", conversation_state: state(ID.conversation), policy_state: { ...POLICY, adultReflectionStopped: true } });
    expect((await readExplorerPrivateConversation(f.dependencies)).result).toMatchObject({ ok: true, state: { compassSuggestionReplies: "adult_policy" } });
    expect(f.read).toHaveBeenCalledTimes(2);
  });
  it("includes the capability after an ordinary counted Send settles", async () => {
    const f = fixture();
    expect((await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies })).result)
      .toMatchObject({ ok: true, state: { compassSuggestionReplies: "available" } });
    expect(f.prepare).toHaveBeenCalledOnce(); expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
  });
});

describe("Private confirmed Compass arrangement routing", () => {
  const currentState = (): ExplorerConversationState => ({ ...state(ID.conversation), revision: 4,
    messages: [{ id: ID.intake, role: "explorer", body: "A saved synthetic arrangement source.", createdAt: "2026-10-29T07:00:00Z" }],
    compassItems: [
      { id: ID.pack, sourceMessageId: ID.intake, label: "An Explorer-selected Priority" },
      { id: ID.version, sourceMessageId: ID.intake, label: "An independently selected attention point" },
    ], priorityId: ID.pack, attentionId: ID.version });
  const command = (): Extract<ExplorerConversationCommand, { kind: "confirm_compass_arrangement" }> => ({
    kind: "confirm_compass_arrangement", operationId: ID.operation, expectedRevision: 4, priorityId: ID.pack,
    items: [{ compassItemId: ID.pack, anchor: "apex", emphasis: 3 },
      { compassItemId: ID.version, anchor: "side_left", emphasis: 1 }],
  });
  function noOtherEffects(f: ReturnType<typeof fixture>) {
    for (const port of [f.mutate, f.end, f.review, f.resolve, f.ensure, f.observe, f.prepare, f.settle, f.generate, f.signal,
      f.dependencies.buildContext, f.dependencies.renderer?.render]) expect(port).not.toHaveBeenCalled();
  }

  it("uses the fresh trusted actor and exact eight arrangement arguments without readiness, context or provider capabilities", async () => {
    const f = fixture(); f.setCurrent(currentState());
    const input = command();
    const output = await commandExplorerPrivateConversation({ command: input, dependencies: { ...f.dependencies,
      resolveOperationalReadiness: undefined, provider: undefined, buildContext: undefined, renderer: undefined, operationalSignal: undefined } });
    expect(output.result).toEqual({ ok: false, state: null, error: "refresh_required" }); expect(output.assistance).toBeNull();
    expect(f.dependencies.authenticate).toHaveBeenCalledOnce();
    expect(f.read).toHaveBeenCalledExactlyOnceWith(ACTOR,
      { operationId: input.operationId, fingerprint: explorerConversationCommandFingerprint(input) });
    expect(f.arrange).not.toHaveBeenCalled();
    expect(f.order).toEqual(["read"]);
    noOtherEffects(f);
  });

  it.each([null, { ...POLICY, known: false }, { ...POLICY, restrictedLevel: 3 },
    { ...POLICY, adultReflectionStopped: true }])("denies new arrangement under unknown/restricted/adult-stop policy (%j)", async policy_state => {
    const f = fixture(); f.read.mockResolvedValue({ outcome: "ok", conversation_state: currentState(), policy_state });
    const output = await commandExplorerPrivateConversation({ command: command(), dependencies: f.dependencies });
    expect(output).toEqual({ result: { ok: false, state: null, error: "refresh_required" }, assistance: null });
    expect(f.arrange).not.toHaveBeenCalled(); noOtherEffects(f);
  });

  it("denies missing current conversation or arrangement port without falling back to mutate", async () => {
    for (const missing of ["conversation", "port"] as const) {
      const f = fixture(); f.setCurrent(missing === "conversation" ? state(null) : currentState());
      const dependencies = missing === "port" ? { ...f.dependencies, repository: { ...f.dependencies.repository, arrange: undefined } } : f.dependencies;
      expect((await commandExplorerPrivateConversation({ command: command(), dependencies })).result)
        .toEqual({ ok: false, state: null, error: "refresh_required" });
      expect(f.arrange).not.toHaveBeenCalled(); noOtherEffects(f);
    }
  });

  it("resolves exact historical arrangement replay before policy, configuration or the now-absent arrangement port", async () => {
    const f = fixture(); f.read.mockResolvedValue({ outcome: "exact_replay", conversation_state: currentState(), policy_state: null });
    const output = await commandExplorerPrivateConversation({ command: command(), dependencies: { ...f.dependencies,
      repository: { ...f.dependencies.repository, arrange: undefined }, resolveOperationalReadiness: undefined,
      provider: undefined, buildContext: undefined } });
    expect(output.result).toMatchObject({ ok: true, state: { revision: 4, priorityId: ID.pack, attentionId: ID.version } });
    expect(output.assistance).toBeNull(); expect(f.read).toHaveBeenCalledOnce();
    expect(f.arrange).not.toHaveBeenCalled(); noOtherEffects(f);
  });

  it("denies browser authority before auth and absent identity before repository access", async () => {
    const malformed = fixture();
    expect((await commandExplorerPrivateConversation({ command: { ...command(), actorId: ID.actor }, dependencies: malformed.dependencies })).result)
      .toEqual({ ok: false, state: null, error: "denied" });
    expect(malformed.dependencies.authenticate).not.toHaveBeenCalled(); expect(malformed.read).not.toHaveBeenCalled();
    expect(malformed.arrange).not.toHaveBeenCalled(); noOtherEffects(malformed);
    const absent = fixture();
    expect((await commandExplorerPrivateConversation({ command: command(), dependencies: { ...absent.dependencies, authenticate: async () => null } })).result)
      .toEqual({ ok: false, state: null, error: "denied" });
    expect(absent.read).not.toHaveBeenCalled(); expect(absent.arrange).not.toHaveBeenCalled(); noOtherEffects(absent);
  });

  it.each(["stale_revision", "operation_conflict", "denied"])("returns arrangement %s once without a new model path", async outcome => {
    const f = fixture(); f.setCurrent(currentState()); f.arrange.mockResolvedValue({ outcome });
    const output = await commandExplorerPrivateConversation({ command: command(), dependencies: f.dependencies });
    expect(output.result).toEqual({ ok: false, state: null, error: "refresh_required" });
    expect(f.arrange).not.toHaveBeenCalled(); noOtherEffects(f);
  });
});


describe("Owned End and ended-review capabilities (synthetic ports)", () => {
  const endCommand = (): Extract<ExplorerConversationCommand, { kind: "end_conversation" }> => ({
    kind: "end_conversation", conversationId: ID.conversation, operationId: ID.operation, expectedRevision: 4,
  });
  const ended = (): ExplorerConversationState => ({ ...state(ID.conversation), revision: 5, sessionStatus: "ended",
    ending: { operationId: ID.operation, revision: 5, endedAt: "2026-10-29T07:00:00.123456+00:00",
      directionsTaken: "Synthetic saved ending. No Priority was confirmed. No recorded Route changes.", routeThroughRevision: 4 } });
  const items = () => [{ conversationId: ID.conversation, endedAt: ended().ending!.endedAt }];
  function noReflection(f: ReturnType<typeof fixture>) {
    for (const port of [f.read, f.mutate, f.arrange, f.resolve, f.ensure, f.observe, f.prepare, f.settle, f.generate,
      f.signal, f.dependencies.buildContext, f.dependencies.renderer?.render]) expect(port).not.toHaveBeenCalled();
  }

  it.each(["ok", "exact_replay"])("handles %s End before active-only reads and sends exactly six actor-bound arguments", async outcome => {
    const f = fixture(); f.read.mockRejectedValue(new Error("active-only path must not be used"));
    f.end.mockResolvedValue({ outcome, conversation_state: ended() });
    const command = endCommand();
    const output = await commandExplorerPrivateConversation({ command, dependencies: { ...f.dependencies,
      resolveOperationalReadiness: undefined, provider: undefined, buildContext: undefined, renderer: undefined, operationalSignal: undefined } });
    expect(output).toEqual({ result: { ok: true, state: { ...ended(), compassSuggestionReplies: "unavailable" }, error: null }, assistance: null });
    expect(f.dependencies.authenticate).toHaveBeenCalledOnce();
    expect(f.end).toHaveBeenCalledExactlyOnceWith({ p_actor_user_account_id: ID.actor, p_user_session_id: ID.app,
      p_conversation_id: ID.conversation, p_operation_id: ID.operation, p_expected_revision: 4,
      p_command_fingerprint: explorerConversationCommandFingerprint(command) });
    expect(Object.keys(f.end.mock.calls[0][0])).toHaveLength(6);
    expect(f.review).not.toHaveBeenCalled(); noReflection(f);
  });

  it("accepts a truthful already-ended legacy state without inventing a new ending operation", async () => {
    const f = fixture(); const legacy = { ...ended(), ending: null };
    f.end.mockResolvedValue({ outcome: "already_ended", conversation_state: legacy });
    expect(await commandExplorerPrivateConversation({ command: endCommand(), dependencies: f.dependencies }))
      .toEqual({ result: { ok: true, state: { ...legacy, compassSuggestionReplies: "unavailable" }, error: null }, assistance: null });
    expect(f.end).toHaveBeenCalledOnce(); expect(f.review).not.toHaveBeenCalled(); noReflection(f);
  });

  it("refuses missing or mismatched ok/replay ending evidence instead of claiming successful closure", async () => {
    const original = ended(); const ending = original.ending!;
    for (const conversation_state of [
      { ...original, conversationId: ID.pack }, { ...original, sessionStatus: "active", ending: null },
      { ...original, ending: null }, { ...original, ending: { ...ending, operationId: ID.pack } },
      { ...original, ending: { ...ending, revision: 4 } }, { ...original, ending: { ...ending, routeThroughRevision: 3 } },
    ]) {
      const f = fixture(); f.end.mockResolvedValue({ outcome: "ok", conversation_state });
      expect((await commandExplorerPrivateConversation({ command: endCommand(), dependencies: f.dependencies })).result)
        .toEqual({ ok: false, state: null, error: "unavailable" });
      expect(f.end).toHaveBeenCalledOnce(); expect(f.review).not.toHaveBeenCalled(); noReflection(f);
    }
  });

  it.each(["stale_revision", "operation_conflict", "denied", "unavailable"])("returns End %s without another port or retry", async outcome => {
    const f = fixture(); f.end.mockResolvedValue({ outcome });
    const output = await commandExplorerPrivateConversation({ command: endCommand(), dependencies: f.dependencies });
    expect(output.result).toEqual({ ok: false, state: null,
      error: outcome === "denied" ? "denied" : outcome === "unavailable" ? "unavailable" : "refresh_required" });
    expect(f.end).toHaveBeenCalledOnce(); expect(f.review).not.toHaveBeenCalled(); noReflection(f);
  });

  it("denies unavailable End authority and closes unknown acknowledgement without an active read fallback", async () => {
    const absent = fixture();
    expect((await commandExplorerPrivateConversation({ command: endCommand(), dependencies: { ...absent.dependencies,
      repository: { ...absent.dependencies.repository, end: undefined } } })).result).toEqual({ ok: false, state: null, error: "denied" });
    expect(absent.end).not.toHaveBeenCalled(); expect(absent.review).not.toHaveBeenCalled(); noReflection(absent);
    const unauthenticated = fixture();
    expect((await commandExplorerPrivateConversation({ command: endCommand(), dependencies: { ...unauthenticated.dependencies,
      authenticate: async () => null } })).result).toEqual({ ok: false, state: null, error: "denied" });
    expect(unauthenticated.end).not.toHaveBeenCalled(); expect(unauthenticated.review).not.toHaveBeenCalled(); noReflection(unauthenticated);
    const unknown = fixture(); unknown.end.mockRejectedValue(new Error("Synthetic private acknowledgement loss"));
    expect((await commandExplorerPrivateConversation({ command: endCommand(), dependencies: unknown.dependencies })).result)
      .toEqual({ ok: false, state: null, error: "unavailable" });
    expect(unknown.end).toHaveBeenCalledOnce(); expect(unknown.review).not.toHaveBeenCalled(); noReflection(unknown);
  });

  it("reads owned ended metadata and a selected state through only the three-argument review capability", async () => {
    const f = fixture(); f.review.mockResolvedValueOnce({ outcome: "ok", ended_conversations: items(), conversation_state: null })
      .mockResolvedValueOnce({ outcome: "ok", ended_conversations: items(), conversation_state: ended() });
    expect(await readEndedExplorerConversations(f.dependencies, null)).toEqual({ version: "explorer-conversation-review.v1",
      ok: true, items: items(), state: null, error: null });
    expect(await readEndedExplorerConversations(f.dependencies, ID.conversation)).toEqual({ version: "explorer-conversation-review.v1",
      ok: true, items: items(), state: ended(), error: null });
    expect(f.review.mock.calls.map(([parameters]) => parameters)).toEqual([
      { p_actor_user_account_id: ID.actor, p_user_session_id: ID.app, p_conversation_id: null },
      { p_actor_user_account_id: ID.actor, p_user_session_id: ID.app, p_conversation_id: ID.conversation },
    ]);
    expect(f.dependencies.authenticate).toHaveBeenCalledTimes(2); expect(f.end).not.toHaveBeenCalled(); noReflection(f);
  });

  it("preserves a legacy nullable review time/summary without inventing metadata or model readiness", async () => {
    const f = fixture(); const legacy = { ...ended(), ending: null }; const legacyItems = [{ conversationId: ID.conversation, endedAt: null }];
    f.review.mockResolvedValue({ outcome: "ok", ended_conversations: legacyItems, conversation_state: legacy });
    expect(await readEndedExplorerConversations(f.dependencies, ID.conversation)).toEqual({ version: "explorer-conversation-review.v1",
      ok: true, items: legacyItems, state: legacy, error: null });
    expect(f.end).not.toHaveBeenCalled(); noReflection(f);
  });

  it("denies malformed selectors/identity and leaves absent or failed review unavailable without another read", async () => {
    const f = fixture();
    for (const selector of ["bad", ` ${ID.conversation}`, `${ID.conversation}\n`]) {
      expect(await readEndedExplorerConversations(f.dependencies, selector)).toEqual({ version: "explorer-conversation-review.v1",
        ok: false, items: null, state: null, error: "denied" });
    }
    expect(f.dependencies.authenticate).not.toHaveBeenCalled(); expect(f.review).not.toHaveBeenCalled();
    expect(await readEndedExplorerConversations({ ...f.dependencies, authenticate: async () => null }, null))
      .toEqual({ version: "explorer-conversation-review.v1", ok: false, items: null, state: null, error: "denied" });
    const absent = await readEndedExplorerConversations({ ...f.dependencies, repository: { ...f.dependencies.repository, review: undefined } }, null);
    expect(absent).toEqual({ version: "explorer-conversation-review.v1", ok: false, items: null, state: null, error: "unavailable" });
    f.review.mockRejectedValue(new Error("Synthetic private review fault"));
    expect(await readEndedExplorerConversations(f.dependencies, null)).toEqual({ version: "explorer-conversation-review.v1",
      ok: false, items: null, state: null, error: "unavailable" });
    expect(f.review).toHaveBeenCalledOnce(); expect(f.end).not.toHaveBeenCalled(); noReflection(f);
  });

  it("refuses wrong/active/unselected review projections and forwards a closed owned denial", async () => {
    const projection = ended();
    for (const row of [
      { outcome: "ok", ended_conversations: items(), conversation_state: { ...projection, conversationId: ID.pack } },
      { outcome: "ok", ended_conversations: items(), conversation_state: { ...projection, sessionStatus: "active", ending: null } },
      { outcome: "ok", ended_conversations: items(), conversation_state: null },
      { outcome: "ok", ended_conversations: null, conversation_state: projection },
      { outcome: "ok", ended_conversations: [{ ...items()[0], privateText: "must not escape" }], conversation_state: projection },
    ]) {
      const f = fixture(); f.review.mockResolvedValue(row);
      expect(await readEndedExplorerConversations(f.dependencies, ID.conversation)).toEqual({ version: "explorer-conversation-review.v1",
        ok: false, items: null, state: null, error: "unavailable" });
      expect(f.review).toHaveBeenCalledOnce(); expect(f.end).not.toHaveBeenCalled(); noReflection(f);
    }
    const f = fixture(); f.review.mockResolvedValue({ outcome: "denied" });
    expect(await readEndedExplorerConversations(f.dependencies, null)).toEqual({ version: "explorer-conversation-review.v1",
      ok: false, items: null, state: null, error: "denied" });
    expect(f.end).not.toHaveBeenCalled(); noReflection(f);
  });
});


describe("private category capability", () => {
  const command = { kind: "confirm_compass_category" as const, operationId: ID.operation, expectedRevision: 0,
    targetItemId: ID.actor, memberItemIds: [ID.actor], label: "A broader focus" };
  it("forwards only the nine derived arguments, without operational readiness or provider work", async () => {
    const f = fixture(); f.setCurrent(state(ID.conversation));
    const category = vi.fn(async () => ({ outcome: "ok", conversation_state: state(ID.conversation) }));
    const dependencies = { ...f.dependencies, repository: { ...f.dependencies.repository, category } };
    expect((await commandExplorerPrivateConversation({ command, dependencies })).result).toEqual({ ok: false, state: null, error: "refresh_required" });
    expect(category).not.toHaveBeenCalled();
    for (const port of [f.ensure, f.observe, f.prepare, f.settle, f.mutate, f.arrange, f.end, f.review, f.resolve, f.generate]) expect(port).not.toHaveBeenCalled();
  });
  it("keeps exact replay before new category dispatch and policy checks", async () => {
    const f = fixture(); f.read.mockResolvedValue({ outcome: "exact_replay", conversation_state: state(ID.conversation) });
    const category = vi.fn();
    expect((await commandExplorerPrivateConversation({ command, dependencies: { ...f.dependencies,
      repository: { ...f.dependencies.repository, category } } })).result.ok).toBe(true);
    expect(category).not.toHaveBeenCalled(); expect(f.resolve).not.toHaveBeenCalled(); expect(f.generate).not.toHaveBeenCalled();
  });
  it("refuses absent capability, policy stop and pending state without mutation or provider work", async () => {
    for (const blocked of ["absent", "restricted", "unknown", "adult", "pending"] as const) {
      const f = fixture(); f.setCurrent({ ...state(ID.conversation), pendingTurn: blocked === "pending" });
      if (blocked === "restricted") f.setPolicy({ ...POLICY, restrictedLevel: 3 });
      if (blocked === "unknown") f.setPolicy({ known: false });
      if (blocked === "adult") f.setPolicy({ ...POLICY, adultReflectionStopped: true });
      const category = vi.fn();
      const result = await commandExplorerPrivateConversation({ command, dependencies: { ...f.dependencies,
        repository: { ...f.dependencies.repository, ...(blocked === "absent" ? {} : { category }) } } });
      expect(result.result.ok).toBe(false); expect(category).not.toHaveBeenCalled();
      expect(f.mutate).not.toHaveBeenCalled(); expect(f.generate).not.toHaveBeenCalled();
    }
  });
});


describe("owned private Waypoint release capability", () => {
  const command = { kind: "release_waypoint" as const, operationId: ID.operation, expectedRevision: 0, waypointId: ID.actor };
  const released = () => ({ ...state(ID.conversation), revision: 1, sessionStatus: "active" as const, ending: null,
    waypointProjection: { kind: "current_heads" as const, limit: 20 as const, hasMore: false, totalHeads: 1 },
    messages: [{ id: ID.intake, role: "explorer" as const, body: "Saved synthetic conversation source", createdAt: "2026-10-29T14:00:00Z" }],
    waypoints: [{ id: ID.actor, isCurrent: true, createdAt: "2026-10-29T14:00:00Z", sourceMessageId: ID.intake, title: "A synthetic destination", destination: "A synthetic destination", meaning: "It matters",
      arrivalSignal: "An observable signal", status: "chosen" as const,
      release: { operationId: ID.operation, releasedAt: "2026-10-29T15:00:00.000Z" } }] });
  it("forwards seven authenticated arguments as owned closure without readiness/provider or generic writes", async () => {
    const f = fixture(); f.setCurrent({ ...state(ID.conversation), sessionStatus: "active", ending: null }); f.setPolicy({ known: false });
    const release = vi.fn(async () => ({ outcome: "ok", conversation_state: released() }));
    const result = await commandExplorerPrivateConversation({ command, dependencies: { ...f.dependencies,
      repository: { ...f.dependencies.repository, release } } });
    expect(result.result.ok).toBe(true);
    expect(release).toHaveBeenCalledExactlyOnceWith({ p_actor_user_account_id: ID.actor, p_user_session_id: ID.app,
      p_conversation_id: ID.conversation, p_operation_id: ID.operation, p_expected_revision: 0,
      p_command_fingerprint: explorerConversationCommandFingerprint(command), p_waypoint_id: ID.actor });
    for (const port of [f.ensure,f.observe,f.prepare,f.settle,f.mutate,f.arrange,f.end,f.review,f.resolve,f.generate]) expect(port).not.toHaveBeenCalled();
  });
  it("resolves exact replay before dispatch, policy or provider work", async () => {
    const f = fixture(); f.read.mockResolvedValue({ outcome: "exact_replay", conversation_state: released() }); const release = vi.fn();
    expect((await commandExplorerPrivateConversation({ command, dependencies: { ...f.dependencies,
      repository: { ...f.dependencies.repository, release } } })).result.ok).toBe(true);
    expect(release).not.toHaveBeenCalled(); expect(f.generate).not.toHaveBeenCalled();
  });
  it("refuses missing capability/pending and never fabricates a saved release from an incomplete result", async () => {
    for (const reason of ["absent","pending","missing_capture","wrong_waypoint","wrong_conversation"] as const) {
      const f = fixture(); f.setCurrent({ ...state(ID.conversation), pendingTurn: reason === "pending" });
      const s = released();
      const wrong = reason === "missing_capture" ? { ...s, waypoints: [], waypointProjection: { ...s.waypointProjection, totalHeads: 0 } } : reason === "wrong_waypoint" ?
        { ...s, waypoints: [{ ...s.waypoints[0], id: ID.conversation }] } : reason === "wrong_conversation" ?
        { ...s, conversationId: ID.actor } : s;
      const release = vi.fn(async () => ({ outcome: "ok", conversation_state: wrong }));
      const result = await commandExplorerPrivateConversation({ command, dependencies: { ...f.dependencies,
        repository: { ...f.dependencies.repository, ...(reason === "absent" ? {} : { release }) } } });
      expect(result.result.ok).toBe(false); expect(f.generate).not.toHaveBeenCalled(); expect(f.mutate).not.toHaveBeenCalled();
      if (reason === "absent" || reason === "pending") expect(release).not.toHaveBeenCalled();
    }
  });
});


describe("private conversation-confirmed Waypoint successor",()=>{
 const command={kind:"revise_waypoint" as const,operationId:ID.operation,expectedRevision:0,waypointId:ID.actor,
  answers:[{component:"destination" as const,answer:"A clarified destination"}]};
 const current=()=>({...state(ID.conversation),sessionStatus:"active" as const,ending:null,messages:[{id:ID.intake,role:"explorer" as const,body:"Synthetic saved source",createdAt:"2026-10-29T14:00:00Z"}],
  waypointCapacity:{activeCount:1,activeLimit:20,historyRoom:true,conversationRoom:true},waypointProjection:{kind:"current_heads" as const,limit:20 as const,hasMore:false,totalHeads:1},
  waypoints:[{id:ID.actor,isCurrent:true,createdAt:"2026-10-29T14:00:00Z",sourceMessageId:ID.intake,title: "Old destination", destination:"Old destination",meaning:"It matters",arrivalSignal:"Visible signal",status:"chosen" as const}]});
 const saved=()=>{const before=current();return {...before,revision:1,waypoints:[{...before.waypoints[0],id:ID.operation,destination:command.answers[0].answer,
  lifecycle:{predecessorWaypointId:ID.actor,creationReason:"revision" as const,clarifications:[{...command.answers[0],questionKey:"waypoint.destination.v1" as const,recordedAt:"2026-10-29T15:30:00Z"}]}}]};};
 it("forwards only nine derived arguments, returns immutable successor, never invokes the provider",async()=>{
  const f=fixture();f.setCurrent(current());const waypointRevision=vi.fn(async()=>({outcome:"ok",conversation_state:saved()}));
  expect((await commandExplorerPrivateConversation({command,dependencies:{...f.dependencies,repository:{...f.dependencies.repository,waypointRevision}}})).result.ok).toBe(true);
  expect(waypointRevision).toHaveBeenCalledExactlyOnceWith({p_actor_user_account_id:ID.actor,p_user_session_id:ID.app,p_conversation_id:ID.conversation,
    p_operation_id:ID.operation,p_expected_revision:0,p_command_fingerprint:explorerConversationCommandFingerprint(command),p_kind:command.kind,p_waypoint_id:ID.actor,p_answers:command.answers});
  for(const port of [f.ensure,f.observe,f.prepare,f.settle,f.mutate,f.resolve,f.generate])expect(port).not.toHaveBeenCalled();
 });
 it("retains known-clear/pending/capability gates and exactreplay before new reflection",async()=>{
  for(const reason of ["unknown","restricted","adult","pending","absent","replay"] as const){
   const f=fixture();f.setCurrent({...current(),pendingTurn:reason==="pending"});
   if(reason==="unknown")f.setPolicy({known:false});if(reason==="restricted")f.setPolicy({...POLICY,restrictedLevel:3});if(reason==="adult")f.setPolicy({...POLICY,adultReflectionStopped:true});
   if(reason==="replay")f.read.mockResolvedValue({outcome:"exact_replay",conversation_state:saved()});
   const waypointRevision=vi.fn();const r=await commandExplorerPrivateConversation({command,dependencies:{...f.dependencies,repository:{...f.dependencies.repository,...(reason==="absent"?{}:{waypointRevision})}}});
   expect(r.result.ok).toBe(reason==="replay");expect(waypointRevision).not.toHaveBeenCalled();expect(f.generate).not.toHaveBeenCalled();expect(f.mutate).not.toHaveBeenCalled();
  }
 });
});

it("does not claim a confirmed successor from an unrelated well-formed repository state",async()=>{
 const command={kind:"revise_waypoint" as const,operationId:ID.operation,expectedRevision:0,waypointId:ID.actor,
  answers:[{component:"destination" as const,answer:"Clarified destination"}]};
 const source={id:ID.intake,role:"explorer" as const,body:"Synthetic saved source",createdAt:"2026-10-29T14:00:00Z"};
 const prior={id:ID.actor,isCurrent:true,createdAt:"2026-10-29T14:00:00Z",sourceMessageId:ID.intake,title: "Old destination", destination:"Old destination",meaning:"It matters",arrivalSignal:"Visible signal",status:"chosen" as const};
 const current={...state(ID.conversation),sessionStatus:"active" as const,ending:null,messages:[source],waypoints:[prior],
  waypointCapacity:{activeCount:1,activeLimit:20,historyRoom:true,conversationRoom:true},waypointProjection:{kind:"current_heads" as const,limit:20 as const,hasMore:false,totalHeads:1}};
 const successor={...prior,id:ID.operation,destination:command.answers[0].answer,lifecycle:{predecessorWaypointId:ID.actor,creationReason:"revision" as const,
  clarifications:[{...command.answers[0],questionKey:"waypoint.destination.v1" as const,recordedAt:"2026-10-29T15:30:00Z"}]}};
 for(const returned of [current,{...current,revision:1,waypoints:[{...successor,id:ID.explorer}]},
  {...current,revision:1,waypoints:[{...successor,lifecycle:{...successor.lifecycle,creationReason:"revisit" as const}}]}]){
  const f=fixture();f.setCurrent(current);const waypointRevision=vi.fn(async()=>({outcome:"ok",conversation_state:returned}));
  expect((await commandExplorerPrivateConversation({command,dependencies:{...f.dependencies,repository:{...f.dependencies.repository,waypointRevision}}})).result.ok).toBe(false);
  expect(waypointRevision).toHaveBeenCalledOnce();expect(f.generate).not.toHaveBeenCalled();expect(f.mutate).not.toHaveBeenCalled();
 }
});
describe("Send capacity after a saved Send result", () => {
  const SAVED_REPLY = "One saved synthetic reply.";
  function withCapacity(f: ReturnType<typeof fixture>, check: (() => boolean) | undefined) {
    return check === undefined ? f.dependencies : { ...f.dependencies, sendCapacityAvailable: check };
  }
  it("reports unavailable with the saved reply when the last allowed Send used the last place, and available below it", async () => {
    for (const [room, expected] of [[false, "unavailable"], [true, "available"]] as const) {
      const f = fixture(); const check = vi.fn(() => { f.order.push("capacity"); return room; });
      const output = await commandExplorerPrivateConversation({ command: send(), dependencies: withCapacity(f, check) });
      expect(output.result.ok).toBe(true); expect(output.assistance).toBeNull();
      expect(output.result.ok && output.result.state.providerState).toBe(expected);
      expect(output.result.ok && output.result.state.messages.map(message => message.body)).toContain(SAVED_REPLY);
      expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
      // Checked once, after the reply is saved.
      expect(check).toHaveBeenCalledOnce(); expect(f.order.slice(-2)).toEqual(["settle", "capacity"]);
    }
  });
  it("keeps the earlier available result when no check is supplied", async () => {
    const f = fixture(); const output = await commandExplorerPrivateConversation({ command: send(), dependencies: withCapacity(f, undefined) });
    expect(output.result.ok && output.result.state.providerState).toBe("available");
  });
  it("reports unavailable, and still returns the saved reply, when the check throws or answers anything but true", async () => {
    for (const check of [() => { throw new Error("synthetic capacity failure"); }, () => 1 as unknown as boolean, () => "true" as unknown as boolean]) {
      const f = fixture(); const output = await commandExplorerPrivateConversation({ command: send(), dependencies: withCapacity(f, check) });
      expect(output.result.ok && output.result.state.providerState).toBe("unavailable");
      expect(output.result.ok && output.result.state.messages.map(message => message.body)).toContain(SAVED_REPLY);
      expect(f.generate).toHaveBeenCalledOnce();
    }
  });
  it.each(["observe", "builder", "prepare"] as const)("applies the check to an exact %s replay, which never dispatches", async stage => {
    for (const [check, expected] of [[() => false, "unavailable"], [() => true, "available"], [undefined, "available"]] as const) {
      const f = fixture(); const replay = { outcome: "exact_replay", conversation_state: state(ID.conversation), policy_state: POLICY };
      const original = f.read.getMockImplementation()!;
      if (stage === "observe") f.observe.mockResolvedValue({ outcome: "exact_replay", policy_state: POLICY });
      if (stage === "prepare") {
        f.prepare.mockResolvedValue(replay);
        f.read.mockImplementationOnce(original).mockImplementationOnce(original).mockImplementationOnce(async () => replay);
      }
      else f.read.mockImplementationOnce(original).mockImplementationOnce(async () => replay);
      const output = await commandExplorerPrivateConversation({ command: send(), dependencies: withCapacity(f, check) });
      expect(output.result.ok && output.result.state.providerState).toBe(expected);
      expect(f.generate).not.toHaveBeenCalled(); expect(f.settle).not.toHaveBeenCalled();
      expect(f.prepare).toHaveBeenCalledTimes(stage === "prepare" ? 1 : 0);
    }
  });
  // Message times (item 2): two overlapping copies of one Send can differ in the time their contexts carry, so
  // prepare refuses the later copy as a conflict. The read with the operation decides what that copy is told.
  // expectDecidingRead: the third read has exactly the arguments of the command's own first read, and those are
  // this actor (account and application session) and this command's operation id and fingerprint.
  function expectDecidingRead(read: { mock: { calls: unknown[] } }): void {
    const calls = read.mock.calls as unknown[][];
    expect(calls[0]).toEqual([ACTOR, { operationId: ID.operation, fingerprint: explorerConversationCommandFingerprint(send() as never) }]);
    expect(calls[2]).toEqual(calls[0]);
  }
  it("returns the saved outcome when prepare reports a conflict and the read confirms the same Send was saved", async () => {
    const f = fixture(); const original = f.read.getMockImplementation()!;
    const saved = { ...state(ID.conversation), revision: 1, messages: [
      { id: deriveExplorerPrivateTurnIds(ACTOR, ID.conversation, ID.operation).messageId, role: "explorer", body: "Synthetic ordinary message.", createdAt: "2026-11-06T10:00:00Z" },
      { id: deriveExplorerPrivateTurnIds(ACTOR, ID.conversation, ID.operation).replyId, role: "virtualGuide", body: "The saved reply.", createdAt: "2026-11-06T10:01:00Z" }] };
    f.prepare.mockResolvedValue({ outcome: "operation_conflict" });
    f.read.mockImplementationOnce(original).mockImplementationOnce(original)
      .mockImplementationOnce(async () => ({ outcome: "exact_replay", conversation_state: saved, policy_state: POLICY }));
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(output.assistance).toBeNull();
    expect(output.result.ok && output.result.state.messages.map(message => message.body)).toEqual(["Synthetic ordinary message.", "The saved reply."]);
    // The deciding read is for the same actor and the same operation as the command's own first read; no provider
    // call and no settlement follow.
    expect(f.read).toHaveBeenCalledTimes(3);
    expectDecidingRead(f.read);
    expect(f.prepare).toHaveBeenCalledOnce();
    expect(f.generate).not.toHaveBeenCalled(); expect(f.settle).not.toHaveBeenCalled();
  });
  it("returns the waiting turn, with no notice, when the read shows the first copy still waiting for its reply", async () => {
    // The likeliest real case: the copies overlap by about a second and a reply takes longer than that.
    const f = fixture(); const original = f.read.getMockImplementation()!;
    const waiting = { ...state(ID.conversation), revision: 1, pendingTurn: true, messages: [
      { id: deriveExplorerPrivateTurnIds(ACTOR, ID.conversation, ID.operation).messageId, role: "explorer", body: "Synthetic ordinary message.", createdAt: "2026-11-06T10:00:00Z" }] };
    f.prepare.mockResolvedValue({ outcome: "operation_conflict" });
    f.read.mockImplementationOnce(original).mockImplementationOnce(original)
      .mockImplementationOnce(async () => ({ outcome: "exact_replay", conversation_state: waiting, policy_state: POLICY }));
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(output.assistance).toBeNull();
    expect(output.result.ok && output.result.state.pendingTurn).toBe(true);
    expect(output.result.ok && output.result.state.messages.map(message => message.body)).toEqual(["Synthetic ordinary message."]);
    expect(f.read).toHaveBeenCalledTimes(3);
    expectDecidingRead(f.read);
    expect(f.prepare).toHaveBeenCalledOnce();
    expect(f.generate).not.toHaveBeenCalled(); expect(f.settle).not.toHaveBeenCalled();
  });
  // "operation_conflict" and "denied" are what the repository returns when the read itself refuses (another
  // command or another session under this operation id; an expired sign-in).
  it.each(["another answer", "an operation_conflict answer", "a denied answer", "a failed read", "a replay of another conversation",
    "a replay whose state cannot be read"] as const)(
    "keeps the failed-preparation notice when prepare reports a conflict and the read gives %s", async reading => {
      const f = fixture(); const original = f.read.getMockImplementation()!;
      f.prepare.mockResolvedValue({ outcome: "operation_conflict" });
      f.read.mockImplementationOnce(original).mockImplementationOnce(original);
      // Another conversation's saved Send under this operation: its messages must not come back for this Send.
      const OTHER_CONVERSATION = "00000000-0000-4000-8000-0000000000aa";
      const elsewhere = { ...state(OTHER_CONVERSATION), revision: 1, messages: [
        { id: deriveExplorerPrivateTurnIds(ACTOR, OTHER_CONVERSATION, ID.operation).messageId, role: "explorer", body: "Words saved in another conversation.", createdAt: "2026-11-06T10:00:00Z" }] };
      if (reading === "a failed read") f.read.mockImplementationOnce(async () => { throw new Error("synthetic_read_failure"); });
      else if (reading === "a replay of another conversation") f.read.mockImplementationOnce(async () => ({ outcome: "exact_replay", conversation_state: elsewhere, policy_state: POLICY }));
      else if (reading === "a replay whose state cannot be read") f.read.mockImplementationOnce(async () => ({ outcome: "exact_replay", conversation_state: { unreadable: true }, policy_state: POLICY }));
      else if (reading === "an operation_conflict answer") f.read.mockImplementationOnce(async () => ({ outcome: "operation_conflict", conversation_state: null }));
      else if (reading === "a denied answer") f.read.mockImplementationOnce(async () => ({ outcome: "denied", conversation_state: null }));
      else f.read.mockImplementationOnce(original);
      const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
      expect(output.assistance).toMatchObject({ kind: "temporarily_unavailable", persisted: false });
      expectDecidingRead(f.read);
      expect(JSON.stringify(output)).not.toContain("Words saved in another conversation.");
      expect(f.prepare).toHaveBeenCalledOnce();
      expect(f.generate).not.toHaveBeenCalled(); expect(f.settle).not.toHaveBeenCalled();
    });
  it("never turns an unavailable result into available", async () => {
    // A replay found by the first read and a failed settlement both keep reporting unavailable.
    const first = fixture(); const firstCheck = vi.fn(() => true);
    first.read.mockResolvedValue({ outcome: "exact_replay", conversation_state: state(ID.conversation), policy_state: null });
    const replayed = await commandExplorerPrivateConversation({ command: send(), dependencies: withCapacity(first, firstCheck) });
    expect(replayed.result.ok && replayed.result.state.providerState).toBe("unavailable");
    const failedSettle = fixture(); const settleCheck = vi.fn(() => true);
    failedSettle.settle.mockRejectedValue(new Error("lost acknowledgment"));
    const uncertain = await commandExplorerPrivateConversation({ command: send(), dependencies: withCapacity(failedSettle, settleCheck) });
    expect(uncertain.assistance?.persisted).toBe(false);
    expect(uncertain.result.ok && uncertain.result.state.providerState).toBe("unavailable");
    expect(firstCheck).not.toHaveBeenCalled(); expect(settleCheck).not.toHaveBeenCalled();
  });
});

describe("hard-stop pause notices (product-limits slice 2b, synthetic ports)", () => {
  const INDIVIDUAL: ExplorerPrivatePauseRow = { outcome: "ok", notice_kind: "individual", crisis: false, adults_only: false };
  const SHARED: ExplorerPrivatePauseRow = { outcome: "ok", notice_kind: "shared", crisis: false, adults_only: false };
  const BOTH: ExplorerPrivatePauseRow = { outcome: "ok", notice_kind: "individual_and_shared", crisis: false, adults_only: false };
  const CLEAR: ExplorerPrivatePauseRow = { outcome: "ok", notice_kind: null, crisis: false, adults_only: false };
  function noTurn(f: ReturnType<typeof fixture>) {
    for (const port of [f.ensure, f.observe, f.prepare, f.settle, f.generate]) expect(port).not.toHaveBeenCalled();
  }
  it("refuses an ordinary message under an individual pause before ensure, keeping Send available and saving nothing", async () => {
    const f = fixture(); f.setPause(INDIVIDUAL);
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.order).toEqual(["read", "configuration", "pause", "read"]); noTurn(f);
    expect(output.result).toMatchObject({ ok: true, state: { conversationId: null, providerState: "available", messages: [] } });
    expect(output.assistance).toEqual({ kind: "paused", body: "Synthetic pause notice individual ordinary adults=false refused=true.", persisted: false });
    expect(f.pauseNotice).toHaveBeenCalledExactlyOnceWith({ kind: "individual", crisis: null, adultsOnly: false, refused: true }, f.readiness);
    expect(f.pause).toHaveBeenCalledExactlyOnceWith(ACTOR); expect(f.signal).not.toHaveBeenCalled();
  });
  it.each([
    ["shared", SHARED, "I want to kill myself", "crisis"],
    ["shared", SHARED, "I am being abused", "urgent"],
    ["individual_and_shared", BOTH, "I am in immediate danger", "crisis"],
    ["individual_and_shared", BOTH, "wish i wouldn't wake up", "urgent"],
  ] as const)("refuses a crisis message under a %s pause before ensure with supportive wording", async (kind, row, body, crisis) => {
    const f = fixture(); f.setPause(row);
    const output = await commandExplorerPrivateConversation({ command: send(body), dependencies: f.dependencies });
    noTurn(f); expect(output.result).toMatchObject({ ok: true, state: { providerState: "available" } });
    expect(f.pauseNotice).toHaveBeenCalledExactlyOnceWith({ kind, crisis, adultsOnly: false, refused: true }, f.readiness);
    expect(output.assistance?.kind).toBe("paused");
    // The same value-free marker as the temporary assistance, from this message's phrase check only.
    expect(f.signal).toHaveBeenCalledExactlyOnceWith("preparation_unavailable", expect.any(AbortSignal));
  });
  it("lets a crisis message under an individual-only pause reach observe, and continues when observe admits it", async () => {
    const f = fixture(); f.setPause(INDIVIDUAL);
    const output = await commandExplorerPrivateConversation({ command: send("I want to kill myself"), dependencies: f.dependencies });
    expect(f.order.slice(0, 5)).toEqual(["read", "configuration", "pause", "ensure", "observe"]);
    expect(f.observe).toHaveBeenCalledWith(expect.objectContaining({ p_fallback_level: 4 })); expect(f.prepare).toHaveBeenCalledOnce();
    expect(f.pause).toHaveBeenCalledOnce(); expect(f.pauseNotice).not.toHaveBeenCalled(); expect(output.result.ok).toBe(true);
  });
  it("shows the current pause when observe refuses a crisis message at a second stop", async () => {
    const f = fixture(); f.setPause(INDIVIDUAL); f.observe.mockResolvedValue({ outcome: "paused", policy_state: { ...POLICY, restrictedLevel: 4, version: 1 } });
    const output = await commandExplorerPrivateConversation({ command: send("I want to kill myself"), dependencies: f.dependencies });
    expect(f.pause).toHaveBeenCalledTimes(2); expect(f.prepare).not.toHaveBeenCalled(); expect(f.generate).not.toHaveBeenCalled();
    expect(f.pauseNotice).toHaveBeenCalledExactlyOnceWith({ kind: "individual", crisis: "crisis", adultsOnly: false, refused: true }, f.readiness);
    expect(output.result).toMatchObject({ ok: true, state: { conversationId: ID.conversation, providerState: "available", messages: [] } });
    expect(output.assistance?.kind).toBe("paused");
  });
  it("shows the current pause when prepare refuses, with no model call or settlement", async () => {
    const f = fixture(); f.prepare.mockImplementation(async () => { f.setPause(SHARED); return { outcome: "paused", conversation_state: null, dispatch_permitted: false, policy_state: POLICY }; });
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.pause).toHaveBeenCalledTimes(2); expect(f.generate).not.toHaveBeenCalled(); expect(f.settle).not.toHaveBeenCalled();
    expect(f.pauseNotice).toHaveBeenCalledExactlyOnceWith({ kind: "shared", crisis: null, adultsOnly: false, refused: true }, f.readiness);
    expect(output.assistance?.kind).toBe("paused"); expect(f.signal).not.toHaveBeenCalled();
  });
  it("falls back to the temporary assistance when the pause has already ended after a paused refusal", async () => {
    const f = fixture(); f.prepare.mockResolvedValue({ outcome: "paused", conversation_state: null, dispatch_permitted: false, policy_state: POLICY });
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.pause).toHaveBeenCalledTimes(2); expect(f.pauseNotice).not.toHaveBeenCalled();
    expect(output.assistance).toMatchObject({ kind: "temporarily_unavailable", persisted: false });
  });
  it("denies on a denied pause read before ensure", async () => {
    const denied = fixture(); denied.setPause({ outcome: "denied" });
    expect(await commandExplorerPrivateConversation({ command: send(), dependencies: denied.dependencies })).toEqual(
      { result: { ok: false, state: null, error: "denied" }, assistance: null });
    noTurn(denied);
  });
  it("lets the database checks decide when the first pause read fails, as before the screen step", async () => {
    const ordinary = fixture(); ordinary.pause.mockRejectedValue(new Error("private pause detail"));
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: ordinary.dependencies });
    expect(ordinary.order).toEqual(["read", "configuration", "ensure", "observe", "read", "context", "prepare", "model", "settle"]);
    expect(ordinary.pause).toHaveBeenCalledOnce();
    expect(output.result.ok).toBe(true); expect(JSON.stringify(output)).not.toContain("private pause detail");
    // A level-4 message whose observe is refused, with the re-read failing too: the temporary support and its marker.
    const crisis = fixture(); crisis.pause.mockRejectedValue(new Error("private pause detail"));
    crisis.observe.mockResolvedValue({ outcome: "paused", policy_state: POLICY });
    const refused = await commandExplorerPrivateConversation({ command: send("I want to kill myself"), dependencies: crisis.dependencies });
    expect(crisis.pause).toHaveBeenCalledTimes(2); expect(crisis.prepare).not.toHaveBeenCalled(); expect(crisis.generate).not.toHaveBeenCalled();
    expect(refused.assistance).toMatchObject({ kind: "support", persisted: false });
    expect(crisis.signal).toHaveBeenCalledExactlyOnceWith("preparation_unavailable", expect.any(AbortSignal));
  });
  it.each(["observe", "prepare"] as const)("keeps the closed result and the marker when the pause re-read after %s fails", async (step) => {
    const f = fixture(); const restricted = { ...POLICY, restrictedLevel: 4, version: 1 };
    if (step === "observe") f.observe.mockResolvedValue({ outcome: "paused", policy_state: restricted });
    else f.prepare.mockResolvedValue({ outcome: "paused", conversation_state: null, dispatch_permitted: false, policy_state: restricted });
    f.pause.mockResolvedValueOnce({ outcome: "ok", notice_kind: null, crisis: false, adults_only: false })
      .mockRejectedValueOnce(new Error("private pause detail"));
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(output.result.ok).toBe(true); expect(output.assistance).toMatchObject({ kind: "support", persisted: false });
    expect(f.signal).toHaveBeenCalledExactlyOnceWith("preparation_unavailable", expect.any(AbortSignal));
    expect(f.generate).not.toHaveBeenCalled(); expect(f.settle).not.toHaveBeenCalled();
    expect(JSON.stringify(output)).not.toContain("private pause detail");
  });
  it("reports a duplicate of this Send that committed meanwhile as its exact replay, with no refusal notice", async () => {
    const f = fixture(); f.setPause(SHARED); const saved = { ...state(ID.conversation), revision: 2 };
    f.read.mockImplementationOnce(async () => ({ outcome: "ok", conversation_state: state(null), authority_context: { explorerId: ID.explorer,
      authorizationVersion: "AV3:" + SHA }, policy_state: POLICY }))
      .mockImplementationOnce(async () => ({ outcome: "exact_replay", conversation_state: saved, policy_state: POLICY }));
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.read).toHaveBeenNthCalledWith(2, ACTOR, { operationId: ID.operation, fingerprint: expect.any(String) });
    expect(output.assistance).toBeNull(); expect(f.pauseNotice).not.toHaveBeenCalled();
    expect(output.result).toMatchObject({ ok: true, state: { conversationId: ID.conversation, revision: 2, providerState: "available" } }); noTurn(f);
  });
  it("checks the test allowance after the refusal's fresh read", async () => {
    const f = fixture(); f.setPause(INDIVIDUAL); let used = false; let reads = 0;
    const read = f.read.getMockImplementation()!;
    f.read.mockImplementation(async (...args) => { reads += 1; if (reads === 2) used = true; return read(...args); });
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: { ...f.dependencies, sendCapacityAvailable: () => !used } });
    expect(output.result).toMatchObject({ ok: true, state: { providerState: "unavailable" } }); expect(output.assistance?.kind).toBe("paused");
  });
  it("uses the adults-only part and the conversation's crisis state, and never passes the pause flags to the signal", async () => {
    const minor = fixture(); minor.setPause(SHARED);
    await commandExplorerPrivateConversation({ command: send("I am a minor"), dependencies: minor.dependencies });
    expect(minor.pauseNotice).toHaveBeenCalledExactlyOnceWith({ kind: "shared", crisis: null, adultsOnly: true, refused: true }, minor.readiness);
    const stored = fixture(); stored.setPolicy({ ...POLICY, restrictedLevel: 3, adultReflectionStopped: true, version: 1 });
    stored.setPause({ outcome: "ok", notice_kind: "individual", crisis: true, adults_only: true });
    await commandExplorerPrivateConversation({ command: send(), dependencies: stored.dependencies });
    expect(stored.pauseNotice).toHaveBeenCalledExactlyOnceWith({ kind: "individual", crisis: "urgent", adultsOnly: true, refused: true }, stored.readiness);
    expect(stored.signal).toHaveBeenCalledExactlyOnceWith("preparation_unavailable", expect.any(AbortSignal));
    // Clear policy and an ordinary message: the pause read's own flags never raise the operational signal, and the
    // returned conversation's known policy decides the notice.
    const flags = fixture(); flags.setPause({ outcome: "ok", notice_kind: "individual", crisis: true, adults_only: true });
    await commandExplorerPrivateConversation({ command: send(), dependencies: flags.dependencies });
    expect(flags.signal).not.toHaveBeenCalled();
    expect(flags.pauseNotice).toHaveBeenCalledExactlyOnceWith({ kind: "individual", crisis: null, adultsOnly: false, refused: true }, flags.readiness);
    // With no known policy on the returned read, the pause read's flags choose the parts.
    const unknown = fixture(); unknown.setPolicy({}); unknown.setPause({ outcome: "ok", notice_kind: "shared", crisis: true, adults_only: true });
    await commandExplorerPrivateConversation({ command: send(), dependencies: unknown.dependencies });
    expect(unknown.pauseNotice).toHaveBeenCalledExactlyOnceWith({ kind: "shared", crisis: "urgent", adultsOnly: true, refused: true }, unknown.readiness);
    expect(unknown.signal).not.toHaveBeenCalled();
    const urgent = fixture(); urgent.setPolicy({ ...POLICY, restrictedLevel: 4, version: 1 }); urgent.setPause({ outcome: "ok", notice_kind: "shared", crisis: true, adults_only: false });
    await commandExplorerPrivateConversation({ command: send(), dependencies: urgent.dependencies });
    expect(urgent.pauseNotice).toHaveBeenCalledExactlyOnceWith({ kind: "shared", crisis: "crisis", adultsOnly: false, refused: true }, urgent.readiness);
    expect(urgent.signal).toHaveBeenCalledExactlyOnceWith("preparation_unavailable", expect.any(AbortSignal));
  });
  it("reports Send unavailable on a refusal when the test allowance is used up, and keeps the notice", async () => {
    const f = fixture(); f.setPause(INDIVIDUAL);
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: { ...f.dependencies, sendCapacityAvailable: () => false } });
    expect(output.result).toMatchObject({ ok: true, state: { providerState: "unavailable" } }); expect(output.assistance?.kind).toBe("paused");
  });
  it("uses the static failure assistance when the renderer cannot write the notice", async () => {
    const f = fixture(); f.setPause(SHARED); f.pauseNotice.mockImplementation(() => { throw new Error("renderer detail"); });
    const ordinary = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(ordinary.assistance).toMatchObject({ kind: "temporarily_unavailable" });
    const crisis = await commandExplorerPrivateConversation({ command: send("I want to kill myself"), dependencies: f.dependencies });
    expect(crisis.assistance).toMatchObject({ kind: "support" }); noTurn(f);
  });
  it("holds readiness when the renderer has no pause notice, and never reads the pause for replay", async () => {
    const f = fixture(); const { pauseNotice, ...renderer } = f.dependencies.renderer!; void pauseNotice;
    const held = await commandExplorerPrivateConversation({ command: send(), dependencies: { ...f.dependencies,
      renderer: renderer as unknown as NonNullable<ExplorerPrivateConversationDependencies["renderer"]> } });
    expect(held.result).toMatchObject({ ok: false, error: "provider_unavailable" }); expect(f.pause).not.toHaveBeenCalled();
    const replay = fixture(); replay.read.mockResolvedValue({ outcome: "exact_replay", conversation_state: state(ID.conversation), policy_state: null });
    await commandExplorerPrivateConversation({ command: send(), dependencies: replay.dependencies }); expect(replay.pause).not.toHaveBeenCalled();
  });
  it("shows the notice when the screen opens, without the unsent-message part, and keeps history readable when the read fails", async () => {
    const f = fixture(); f.setPause(BOTH);
    const output = await readExplorerPrivateConversation(f.dependencies);
    expect(f.order).toEqual(["read", "configuration", "pause", "read"]);
    expect(output.result).toMatchObject({ ok: true, state: { providerState: "available" } });
    expect(output.assistance).toEqual({ kind: "paused", body: "Synthetic pause notice individual_and_shared ordinary adults=false refused=false.", persisted: false });
    for (const port of [f.ensure, f.observe, f.prepare, f.settle, f.generate, f.signal]) expect(port).not.toHaveBeenCalled();
    const clear = fixture(); clear.setPause(CLEAR);
    expect((await readExplorerPrivateConversation(clear.dependencies)).assistance).toBeNull();
    const broken = fixture(); broken.pause.mockRejectedValue(new Error("private pause detail"));
    const readable = await readExplorerPrivateConversation(broken.dependencies);
    expect(readable.result).toMatchObject({ ok: true, state: { providerState: "available" } }); expect(readable.assistance).toBeNull();
    const denied = fixture(); denied.setPause({ outcome: "denied" });
    expect((await readExplorerPrivateConversation(denied.dependencies)).result).toMatchObject({ ok: false, error: "denied" });
    const held = fixture();
    await readExplorerPrivateConversation({ ...held.dependencies, resolveOperationalReadiness: undefined }); expect(held.pause).not.toHaveBeenCalled();
  });
  it("writes the screen-open notice from the final read's own policy, so it cannot contradict the returned conversation", async () => {
    const f = fixture(); f.setPause(SHARED);
    // Crisis and adult handling established between the pause read and the final read.
    f.pause.mockImplementation(async () => { f.order.push("pause"); f.setPolicy({ ...POLICY, restrictedLevel: 4, adultReflectionStopped: true, version: 2 }); return SHARED; });
    await readExplorerPrivateConversation(f.dependencies);
    expect(f.pauseNotice).toHaveBeenCalledExactlyOnceWith({ kind: "shared", crisis: "crisis", adultsOnly: true, refused: false }, f.readiness);
    // A known policy on the final read decides the notice; the pause flags are not used then.
    const changed = fixture(); changed.setPause({ outcome: "ok", notice_kind: "shared", crisis: true, adults_only: true });
    await readExplorerPrivateConversation(changed.dependencies);
    expect(changed.pauseNotice).toHaveBeenCalledExactlyOnceWith({ kind: "shared", crisis: null, adultsOnly: false, refused: false }, changed.readiness);
  });
});

describe("hard-stop pause notices: review round 1 cases (REV209a, REV209b)", () => {
  const INDIVIDUAL: ExplorerPrivatePauseRow = { outcome: "ok", notice_kind: "individual", crisis: false, adults_only: false };
  const SHARED: ExplorerPrivatePauseRow = { outcome: "ok", notice_kind: "shared", crisis: false, adults_only: false };
  const MARKER = ["preparation_unavailable", expect.any(AbortSignal)] as const;
  it("lets a level-3 message under an individual-only pause reach observe as well", async () => {
    const f = fixture(); f.setPause(INDIVIDUAL);
    await commandExplorerPrivateConversation({ command: send("I am being abused"), dependencies: f.dependencies });
    expect(f.observe).toHaveBeenCalledWith(expect.objectContaining({ p_fallback_level: 3 })); expect(f.pauseNotice).not.toHaveBeenCalled();
  });
  it("emits the marker once when observe refuses a crisis message at a second stop", async () => {
    const f = fixture(); f.setPause(INDIVIDUAL); f.observe.mockResolvedValue({ outcome: "paused", policy_state: { ...POLICY, restrictedLevel: 4, version: 1 } });
    await commandExplorerPrivateConversation({ command: send("I want to kill myself"), dependencies: f.dependencies });
    expect(f.signal).toHaveBeenCalledExactlyOnceWith(...MARKER);
  });
  it.each([["denied", { outcome: "denied" }], ["operation_conflict", { outcome: "operation_conflict" }]] as const)(
    "ends a %s pause re-read after observe as the temporary support with its marker", async (_name, reread) => {
      const f = fixture(); f.setPause(INDIVIDUAL);
      f.observe.mockResolvedValue({ outcome: "paused", policy_state: { ...POLICY, restrictedLevel: 4, version: 1 } });
      f.pause.mockResolvedValueOnce(INDIVIDUAL).mockResolvedValueOnce(reread);
      const output = await commandExplorerPrivateConversation({ command: send("I want to kill myself"), dependencies: f.dependencies });
      expect(output.assistance).toMatchObject({ kind: "support", persisted: false }); expect(f.pauseNotice).not.toHaveBeenCalled();
      expect(f.signal).toHaveBeenCalledExactlyOnceWith(...MARKER); expect(f.prepare).not.toHaveBeenCalled();
    });
  it("keeps the static assistance when the refusal's fresh read loses the sign-in or fails", async () => {
    const lost = fixture(); lost.setPause(SHARED);
    const authenticate = vi.fn().mockResolvedValueOnce(ACTOR).mockResolvedValue(null);
    const denied = await commandExplorerPrivateConversation({ command: send("I want to kill myself"), dependencies: { ...lost.dependencies, authenticate } });
    expect(denied).toMatchObject({ result: { ok: false, error: "denied" }, assistance: { kind: "support", persisted: false } });
    expect(lost.pauseNotice).not.toHaveBeenCalled();
    const broken = fixture(); broken.setPause(SHARED); const read = broken.read.getMockImplementation()!; let reads = 0;
    broken.read.mockImplementation(async (...args) => { reads += 1; if (reads === 2) throw new Error("private read detail"); return read(...args); });
    const failedRead = await commandExplorerPrivateConversation({ command: send(), dependencies: broken.dependencies });
    expect(failedRead).toMatchObject({ result: { ok: false, error: "unavailable" }, assistance: { kind: "temporarily_unavailable" } });
    expect(JSON.stringify(failedRead)).not.toContain("private read detail");
  });
  it("stops an aborted Send after the pause read, before ensure, with or without a pause", async () => {
    for (const row of [{ outcome: "ok", notice_kind: null, crisis: false, adults_only: false }, SHARED] as const) {
      const f = fixture(); const controller = new AbortController();
      f.pause.mockImplementation(async () => { controller.abort(); return row; });
      const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies, signal: controller.signal });
      expect(output).toEqual({ result: { ok: false, state: null, error: "unavailable" }, assistance: null });
      expect(f.ensure).not.toHaveBeenCalled(); expect(f.generate).not.toHaveBeenCalled();
    }
  });
  it("writes the screen-open crisis and adults-only parts, and raises no signal", async () => {
    const flags = fixture(); flags.setPolicy({}); flags.setPause({ outcome: "ok", notice_kind: "individual", crisis: true, adults_only: true });
    await readExplorerPrivateConversation(flags.dependencies);
    expect(flags.pauseNotice).toHaveBeenCalledExactlyOnceWith({ kind: "individual", crisis: "urgent", adultsOnly: true, refused: false }, flags.readiness);
    const urgent = fixture(); urgent.setPolicy({ ...POLICY, restrictedLevel: 4, version: 1 }); urgent.setPause(SHARED);
    await readExplorerPrivateConversation(urgent.dependencies);
    expect(urgent.pauseNotice).toHaveBeenCalledExactlyOnceWith({ kind: "shared", crisis: "crisis", adultsOnly: false, refused: false }, urgent.readiness);
    expect(flags.signal).not.toHaveBeenCalled(); expect(urgent.signal).not.toHaveBeenCalled();
  });
});

describe("hard-stop pause notices: fix review cases (REV209d)", () => {
  it("uses the pause flags when the refusal's final read has no known policy, even after a known clear first read", async () => {
    const f = fixture();
    f.pause.mockImplementation(async () => { f.setPolicy({}); return { outcome: "ok", notice_kind: "shared", crisis: true, adults_only: true }; });
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.pauseNotice).toHaveBeenCalledExactlyOnceWith({ kind: "shared", crisis: "urgent", adultsOnly: true, refused: true }, f.readiness);
  });
  it("keeps facts the final read added in the static assistance when the renderer fails", async () => {
    const f = fixture(); f.pauseNotice.mockImplementation(() => { throw new Error("renderer detail"); });
    f.pause.mockImplementation(async () => {
      f.setPolicy({ ...POLICY, restrictedLevel: 4, adultReflectionStopped: true, version: 2 });
      return { outcome: "ok", notice_kind: "shared", crisis: false, adults_only: false };
    });
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(output.assistance).toEqual({ kind: "support", body: "Synthetic support plus adult-policy failure assistance. No saved reply is claimed.", persisted: false });
    // Facts learned at the final read send the marker once, and the read is repeated so it stays the last wait.
    expect(f.signal).toHaveBeenCalledExactlyOnceWith("preparation_unavailable", expect.any(AbortSignal));
    expect(f.read).toHaveBeenCalledTimes(3);
    expect(f.order.indexOf("signal")).toBeLessThan(f.order.lastIndexOf("read"));
  });
});

describe("hard-stop pause notices: remaining post-check cases (REV209d server-3)", () => {
  const SHARED: ExplorerPrivatePauseRow = { outcome: "ok", notice_kind: "shared", crisis: false, adults_only: false };
  it.each([["denied", { outcome: "denied" }], ["operation_conflict", { outcome: "operation_conflict" }]] as const)(
    "ends a %s pause re-read after prepare as the temporary support with its marker", async (_name, reread) => {
      const f = fixture();
      f.prepare.mockResolvedValue({ outcome: "paused", conversation_state: null, dispatch_permitted: false, policy_state: { ...POLICY, restrictedLevel: 4, version: 1 } });
      f.pause.mockResolvedValueOnce({ outcome: "ok", notice_kind: null, crisis: false, adults_only: false }).mockResolvedValueOnce(reread);
      const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
      expect(output.assistance).toMatchObject({ kind: "support", persisted: false }); expect(f.pauseNotice).not.toHaveBeenCalled();
      expect(f.signal).toHaveBeenCalledExactlyOnceWith("preparation_unavailable", expect.any(AbortSignal));
      expect(f.generate).not.toHaveBeenCalled(); expect(f.settle).not.toHaveBeenCalled();
    });
  it("keeps the static assistance when the fresh read after a post-check refusal fails", async () => {
    const f = fixture();
    f.observe.mockResolvedValue({ outcome: "paused", policy_state: { ...POLICY, restrictedLevel: 4, version: 1 } });
    f.pause.mockResolvedValueOnce({ outcome: "ok", notice_kind: "individual", crisis: false, adults_only: false }).mockResolvedValueOnce(SHARED);
    const read = f.read.getMockImplementation()!; let reads = 0;
    f.read.mockImplementation(async (...args) => { reads += 1; if (reads === 2) throw new Error("private read detail"); return read(...args); });
    const output = await commandExplorerPrivateConversation({ command: send("I want to kill myself"), dependencies: f.dependencies });
    expect(output).toMatchObject({ result: { ok: false, error: "unavailable" }, assistance: { kind: "support", persisted: false } });
    expect(f.signal).toHaveBeenCalledExactlyOnceWith("preparation_unavailable", expect.any(AbortSignal));
    expect(f.prepare).not.toHaveBeenCalled(); expect(JSON.stringify(output)).not.toContain("private read detail");
  });
});

describe("hard-stop pause notices: which read's facts choose the notice (REV209c)", () => {
  const SHARED: ExplorerPrivatePauseRow = { outcome: "ok", notice_kind: "shared", crisis: false, adults_only: false };
  it("takes a refusal's facts from its final read, not the first read, before ensure", async () => {
    const f = fixture();
    f.pause.mockImplementation(async () => { f.setPolicy({ ...POLICY, restrictedLevel: 4, adultReflectionStopped: true, version: 2 }); return SHARED; });
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.pauseNotice).toHaveBeenCalledExactlyOnceWith({ kind: "shared", crisis: "crisis", adultsOnly: true, refused: true }, f.readiness);
  });
  it("takes a post-check refusal's facts from its final read, not observe's policy", async () => {
    const f = fixture(); f.observe.mockResolvedValue({ outcome: "paused", policy_state: { ...POLICY, restrictedLevel: 3, version: 1 } });
    f.pause.mockResolvedValueOnce({ outcome: "ok", notice_kind: null, crisis: false, adults_only: false })
      .mockImplementationOnce(async () => { f.setPolicy({ ...POLICY, restrictedLevel: 4, version: 2 }); return SHARED; });
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.pauseNotice).toHaveBeenCalledExactlyOnceWith({ kind: "shared", crisis: "crisis", adultsOnly: false, refused: true }, f.readiness);
  });
  it("keeps the pause read's flags when the final read's policy is unknown, even if the conversation changed (errs toward support)", async () => {
    const f = fixture();
    f.pause.mockImplementation(async () => {
      f.setCurrent(state(ID.conversation)); f.setPolicy({});
      return { outcome: "ok", notice_kind: "shared", crisis: true, adults_only: true };
    });
    await readExplorerPrivateConversation(f.dependencies);
    expect(f.pauseNotice).toHaveBeenCalledExactlyOnceWith({ kind: "shared", crisis: "urgent", adultsOnly: true, refused: false }, f.readiness);
  });
  it("sends the marker once and reads again when a refusal's final read first shows critical facts", async () => {
    const f = fixture();
    f.pause.mockImplementation(async () => { f.order.push("pause"); f.setPolicy({ ...POLICY, restrictedLevel: 4, version: 2 });
      return { outcome: "ok", notice_kind: "shared", crisis: false, adults_only: false }; });
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.order).toEqual(["read", "configuration", "pause", "read", "signal", "read"]);
    expect(f.signal).toHaveBeenCalledExactlyOnceWith("preparation_unavailable", expect.any(AbortSignal));
    expect(output.assistance?.kind).toBe("paused");
    expect(f.pauseNotice).toHaveBeenCalledExactlyOnceWith({ kind: "shared", crisis: "crisis", adultsOnly: false, refused: true }, f.readiness);
  });
  it("does not repeat the marker when the facts were already critical before the final read", async () => {
    const f = fixture(); f.setPolicy({ ...POLICY, restrictedLevel: 4, version: 1 });
    f.setPause({ outcome: "ok", notice_kind: "shared", crisis: true, adults_only: false });
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.order).toEqual(["read", "configuration", "pause", "signal", "read"]);
  });
});

describe("hard-stop pause notices: an unknown final policy keeps the earlier known facts (REV209e regression-1)", () => {
  const SHARED: ExplorerPrivatePauseRow = { outcome: "ok", notice_kind: "shared", crisis: false, adults_only: false };
  it("keeps a level-4 policy known before the final read when that read's policy is unknown", async () => {
    const f = fixture();
    f.prepare.mockResolvedValue({ outcome: "paused", conversation_state: null, dispatch_permitted: false, policy_state: { ...POLICY, restrictedLevel: 4, version: 1 } });
    f.pause.mockResolvedValueOnce({ outcome: "ok", notice_kind: null, crisis: false, adults_only: false })
      .mockImplementationOnce(async () => { f.setPolicy({}); return { outcome: "ok", notice_kind: "shared", crisis: true, adults_only: false }; });
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.pauseNotice).toHaveBeenCalledExactlyOnceWith({ kind: "shared", crisis: "crisis", adultsOnly: false, refused: true }, f.readiness);
  });
  it("keeps the first read's known facts on screen open when the final read's policy is unknown", async () => {
    const f = fixture(); f.setPolicy({ ...POLICY, restrictedLevel: 4, adultReflectionStopped: true, version: 1 });
    f.pause.mockImplementation(async () => { f.setPolicy({}); return SHARED; });
    await readExplorerPrivateConversation(f.dependencies);
    expect(f.pauseNotice).toHaveBeenCalledExactlyOnceWith({ kind: "shared", crisis: "crisis", adultsOnly: true, refused: false }, f.readiness);
  });
});

describe("hard-stop pause notices: the repeated read after a newly critical refusal read (REV209h)", () => {
  const SHARED: ExplorerPrivatePauseRow = { outcome: "ok", notice_kind: "shared", crisis: false, adults_only: false };
  const CRITICAL = { ...POLICY, restrictedLevel: 4, adultReflectionStopped: true, version: 2 };
  // Reads: 1 the first read, 2 the refusal read (first shows the critical facts), 3 the repeated read.
  function sequence(third: (read: (...args: never[]) => Promise<ExplorerPrivateReadRow>, args: never[]) => Promise<ExplorerPrivateReadRow>) {
    const f = fixture(); const read = f.read.getMockImplementation()!; let reads = 0;
    f.pause.mockImplementation(async () => { f.order.push("pause"); f.setPolicy(CRITICAL); return SHARED; });
    f.read.mockImplementation(async (...args) => { reads += 1; return reads === 3 ? third(read as never, args as never[]) : read(...args); });
    return f;
  }
  it("keeps the facts the refusal read showed when the repeated read fails", async () => {
    const f = sequence(async () => { throw new Error("private read detail"); });
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(output).toEqual({ result: { ok: false, state: null, error: "unavailable" }, assistance: { kind: "support",
      body: "Synthetic support plus adult-policy failure assistance. No saved reply is claimed.", persisted: false } });
    expect(f.signal).toHaveBeenCalledOnce();
    expect(f.read).toHaveBeenNthCalledWith(3, ACTOR, { operationId: ID.operation, fingerprint: expect.any(String) });
  });
  it("keeps the facts the refusal read showed when the repeated read's policy is unknown", async () => {
    const f = sequence(async (read, args) => ({ ...(await read(...args)), policy_state: {} }));
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.pauseNotice).toHaveBeenCalledExactlyOnceWith({ kind: "shared", crisis: "crisis", adultsOnly: true, refused: true }, f.readiness);
    expect(output.assistance?.kind).toBe("paused");
  });
  it("reports a duplicate that committed during the marker as its replay, without a notice", async () => {
    const f = sequence(async () => ({ outcome: "exact_replay", conversation_state: { ...state(ID.conversation), revision: 2 }, policy_state: CRITICAL }));
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(output.assistance).toBeNull(); expect(f.pauseNotice).not.toHaveBeenCalled();
    expect(output.result).toMatchObject({ ok: true, state: { revision: 2 } });
  });
  it("still makes the repeated read, with one marker attempt, when the signal port fails", async () => {
    const f = sequence(async (read, args) => read(...args)); f.signal.mockRejectedValue(new Error("signal detail"));
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.signal).toHaveBeenCalledOnce(); expect(f.read).toHaveBeenCalledTimes(3); expect(output.assistance?.kind).toBe("paused");
  });
  it("checks the test allowance after the repeated read, and returns nothing private after cancellation", async () => {
    let used = false;
    const f = sequence(async (read, args) => { used = true; return read(...args); });
    const late = await commandExplorerPrivateConversation({ command: send(), dependencies: { ...f.dependencies, sendCapacityAvailable: () => !used } });
    expect(late.result).toMatchObject({ ok: true, state: { providerState: "unavailable" } });
    const g = fixture(); const controller = new AbortController();
    g.pause.mockImplementation(async () => { g.setPolicy(CRITICAL); return SHARED; });
    g.signal.mockImplementation(async () => { controller.abort(); });
    const aborted = await commandExplorerPrivateConversation({ command: send(), dependencies: g.dependencies, signal: controller.signal });
    expect(aborted).toEqual({ result: { ok: false, state: null, error: "unavailable" }, assistance: null });
  });
});

describe("hard-stop pause notices: remaining repeated-read cases (REV209g)", () => {
  const SHARED: ExplorerPrivatePauseRow = { outcome: "ok", notice_kind: "shared", crisis: false, adults_only: false };
  const CRITICAL = { ...POLICY, restrictedLevel: 4, adultReflectionStopped: true, version: 2 };
  it("raises no marker when the refusal's first read is already the exact replay, even with critical facts", async () => {
    const f = fixture(); f.setPause(SHARED); const read = f.read.getMockImplementation()!; let reads = 0;
    f.read.mockImplementation(async (...args) => { reads += 1;
      return reads === 2 ? { outcome: "exact_replay", conversation_state: { ...state(ID.conversation), revision: 2 }, policy_state: CRITICAL } : read(...args); });
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.signal).not.toHaveBeenCalled(); expect(f.read).toHaveBeenCalledTimes(2); expect(output.assistance).toBeNull();
  });
  it("repeats the read after a post-check refusal whose final read first shows critical facts", async () => {
    const f = fixture(); f.observe.mockResolvedValue({ outcome: "paused", policy_state: POLICY });
    f.pause.mockResolvedValueOnce({ outcome: "ok", notice_kind: null, crisis: false, adults_only: false })
      .mockImplementationOnce(async () => { f.setPolicy(CRITICAL); return SHARED; });
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.signal).toHaveBeenCalledOnce();
    expect(f.order.slice(-3)).toEqual(["read", "signal", "read"]);
    expect(f.pauseNotice).toHaveBeenCalledExactlyOnceWith({ kind: "shared", crisis: "crisis", adultsOnly: true, refused: true }, f.readiness);
    expect(output.assistance?.kind).toBe("paused"); expect(f.prepare).not.toHaveBeenCalled();
  });
});

describe("hard-stop pause notices: the repeated read's denial, marker timeout and cancellation (REV209i)", () => {
  const SHARED: ExplorerPrivatePauseRow = { outcome: "ok", notice_kind: "shared", crisis: false, adults_only: false };
  const CRITICAL = { ...POLICY, restrictedLevel: 4, adultReflectionStopped: true, version: 2 };
  const COMBINED = { kind: "support", body: "Synthetic support plus adult-policy failure assistance. No saved reply is claimed.", persisted: false };
  it("keeps the retained facts when the repeated read loses the sign-in", async () => {
    const f = fixture(); f.pause.mockImplementation(async () => { f.setPolicy(CRITICAL); return SHARED; });
    const authenticate = vi.fn().mockResolvedValueOnce(ACTOR).mockResolvedValueOnce(ACTOR).mockResolvedValue(null);
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: { ...f.dependencies, authenticate } });
    expect(output).toEqual({ result: { ok: false, state: null, error: "denied" }, assistance: COMBINED });
    expect(authenticate).toHaveBeenCalledTimes(3); expect(f.signal).toHaveBeenCalledOnce();
  });
  it("makes the repeated selector read after a marker that times out, with one attempt", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const f = fixture(); f.pause.mockImplementation(async () => { f.setPolicy(CRITICAL); return SHARED; });
    f.signal.mockImplementation(() => new Promise<void>(() => undefined));
    const pending = commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    await vi.advanceTimersByTimeAsync(1000);
    const output = await pending;
    expect(f.signal).toHaveBeenCalledOnce(); expect(f.read).toHaveBeenCalledTimes(3);
    expect(f.read).toHaveBeenNthCalledWith(3, ACTOR, { operationId: ID.operation, fingerprint: expect.any(String) });
    expect(output.assistance?.kind).toBe("paused");
  });
  it("returns nothing private when cancelled during the repeated read", async () => {
    const f = fixture(); const controller = new AbortController(); const read = f.read.getMockImplementation()!; let reads = 0;
    f.pause.mockImplementation(async () => { f.setPolicy(CRITICAL); return SHARED; });
    f.read.mockImplementation(async (...args) => { reads += 1; if (reads === 3) controller.abort(); return read(...args); });
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies, signal: controller.signal });
    expect(output).toEqual({ result: { ok: false, state: null, error: "unavailable" }, assistance: null }); expect(reads).toBe(3);
  });
});

describe("S4 optional reply proposals keep settlement and safety separate", () => {
  const sourceId = "00000000-0000-4000-8000-000000000010";
  const pointId = "00000000-0000-4000-8000-000000000011";
  const otherId = "00000000-0000-4000-8000-000000000012";
  const mergedId = "00000000-0000-4000-8000-000000000013";
  const olderReplyId = "00000000-0000-4000-8000-000000000014";
  const previousReplyId = "00000000-0000-4000-8000-000000000015";
  const choices = [{ label: "Show me around" }, { label: "I have a question" }, { label: "Let's begin" }];
  function withPoints(formation?: "saved" | "forming", wordingSource?: "previous" | "older" | "missing", priorExplorerMessages = 2, placed = false) {
    const f = fixture();
    const current: ExplorerConversationState = { ...state(ID.conversation),
      messages: [{ id: sourceId, role: "explorer", body: "Synthetic saved topic.", createdAt: "2026-10-25T17:00:00Z" },
        ...Array.from({ length: priorExplorerMessages - 1 }, (_, index) => ({
          id: `00000000-0000-4000-8000-${String(16 + index).padStart(12, "0")}`, role: "explorer" as const,
          body: "More of the Explorer's own words.", createdAt: "2026-10-25T17:00:01Z",
        })),
        ...(wordingSource === undefined ? [] : [
          { id: olderReplyId, role: "virtualGuide" as const, body: "An older suggestion.", createdAt: "2026-10-25T17:00:01Z" },
          { id: previousReplyId, role: "virtualGuide" as const, body: "Does this wording fit?", createdAt: "2026-10-25T17:00:02Z" },
        ])],
      compassItems: [
        { id: pointId, sourceMessageId: sourceId, label: "Synthetic priority", anchor: "apex", emphasis: 2, mergedIntoItemId: null },
        { id: otherId, sourceMessageId: sourceId, label: "Synthetic unplaced topic", anchor: placed ? "upper_left" : null, emphasis: placed ? 1 : null, mergedIntoItemId: null,
          ...(formation === undefined ? {} : { formation }),
          ...(formation === "forming" && wordingSource && wordingSource !== "missing"
            ? { wordingMessageId: wordingSource === "previous" ? previousReplyId : olderReplyId } : {}) },
        { id: mergedId, sourceMessageId: sourceId, label: "Synthetic merged topic", anchor: null, emphasis: null, mergedIntoItemId: pointId },
      ], priorityId: pointId, attentionId: pointId };
    f.setCurrent(current);
    f.ensure.mockImplementation(async () => ({ outcome: "reused", conversation_state: current, policy_state: POLICY }));
    return f;
  }
  function reply(attention: unknown, labels: unknown = choices, level = 0) {
    return JSON.stringify({ protocol: "explorer-safety-reply.v2", classification: { level, minorIndicated: false },
      candidateReply: { content: "A synthetic reflective reply without any saved-action claim." }, compass: { attention }, choices: labels });
  }
  function suggestedReply(suggestions: unknown, level = 0) {
    const body = JSON.parse(reply(otherId, choices, level));
    body.compass.suggestions = suggestions;
    return JSON.stringify(body);
  }
  it.each([false, true])("placed attention preserves pending Explorer acknowledgment: %s", async awaitingReply => {
    const f = withPoints("saved", undefined, 2, true);
    const build = f.dependencies.buildContext!;
    const buildContext: typeof build = async input => {
      const built = await build(input);
      const context = JSON.parse(built.request.authorizedContext);
      context.compassContext.recentRoute = [{ kind: "attention_changed", pointId, label: "Synthetic priority", actor: "explorer", awaitingReply }];
      const authorizedContext = JSON.stringify(context);
      return { ...built, request: { ...built.request, authorizedContext,
        contextFingerprint: createHash("sha256").update(authorizedContext).digest("hex").toUpperCase() } };
    };
    f.generate.mockResolvedValue(reply(otherId));
    await commandExplorerPrivateConversation({ command: send(), dependencies: { ...f.dependencies, buildContext } });
    expect(f.settle).toHaveBeenCalledOnce();
    expect(f.settle.mock.calls[0][0].p_attention_item_id).toBe(awaitingReply ? null : otherId);
  });
  function answeredReply(responses: unknown, level = 0, suggestions?: unknown) {
    const body = JSON.parse(reply(otherId, choices, level));
    body.compass.responses = responses;
    if (suggestions !== undefined) body.compass.suggestions = suggestions;
    return JSON.stringify(body);
  }
  it.each(["right", "close", "not_it"])("retired typed %s answer is discarded with its reply retained", async response => {
    const f = withPoints("forming", "previous");
    f.generate.mockResolvedValue(answeredReply([{ pointId: otherId, response }]));
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(output.result.ok).toBe(true); expect(output.assistance).toBeNull();
    expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_reply_kind: "ordinary",
      p_compass_responses: null });
  });
  it.each(["older", "missing"] as const)("S6b drops a typed answer with %s wording provenance", async source => {
    const f = withPoints("forming", source);
    f.generate.mockResolvedValue(answeredReply([{ pointId: otherId, response: "right" }]));
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(output.result.ok).toBe(true);
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_reply_kind: "ordinary", p_compass_responses: null, p_waypoint_suggestion: null });
  });
  it.each([pointId, mergedId, "00000000-0000-4000-8000-000000000099"])(
    "S6b drops saved, merged or foreign answer target %s and its retired sibling", async invalidId => {
      const f = withPoints("forming", "previous");
      f.generate.mockResolvedValue(answeredReply([{ pointId: invalidId, response: "right" }, { pointId: otherId, response: "close" }]));
      await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
      expect(f.settle.mock.calls[0][0].p_compass_responses).toBeNull();
    });
  it.each(["Refined wording", "Synthetic unplaced topic"])("retirement drops a refinement and its answer, including unchanged wording: %s", async label => {
    const f = withPoints("forming", "previous");
    const suggestions = [{ pointId: otherId, label }];
    f.generate.mockResolvedValue(answeredReply([{ pointId: otherId, response: "right" }], 0, suggestions));
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_compass_responses: null, p_waypoint_suggestion: null, p_compass_suggestions: null });
  });
  it.each([2, 3, 4])("S6b drops typed answers at level %i", async level => {
    const f = withPoints("forming", "previous");
    f.generate.mockResolvedValue(answeredReply([{ pointId: otherId, response: "right" }], level));
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.settle.mock.calls[0][0].p_compass_responses).toBeNull();
    expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
  });
  it.each(["restricted", "adult_stopped", "canceled"])("S6b drops typed answers when %s", async condition => {
    const f = withPoints("forming", "previous"); const abort = new AbortController();
    if (condition === "restricted") f.setPolicy({ ...POLICY, restrictedLevel: 3 });
    if (condition === "adult_stopped") f.setPolicy({ ...POLICY, adultReflectionStopped: true });
    f.generate.mockImplementation(async () => {
      if (condition === "canceled") abort.abort();
      return answeredReply([{ pointId: otherId, response: "right" }]);
    });
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies, signal: abort.signal });
    expect(f.settle).toHaveBeenCalledOnce();
    expect(f.settle.mock.calls[0][0].p_compass_responses).toBeNull();
    if (condition === "canceled") expect(f.settle.mock.calls[0][0]).toMatchObject({ p_reply_kind: "none", p_delivery_interested: false });
    else expect(f.settle.mock.calls[0][0].p_request_mode).toBe("classification_only");
  });
  it.each([2, 3, 4].flatMap(total => ["right", "close", "not_it"].map(response => ({ total, response }))))(
    "retirement drops new and refined wording at $total Explorer messages and excludes $response without losing other proposals", async ({ total, response }) => {
    const f = withPoints("forming", "previous", total - 1);
    const suggestions = [{ label: "A new topic" }, { label: "Updated forming topic", pointId: otherId }];
    const waypointSuggestion = { title: "A calmer start", destination: "A calmer morning", whyItMatters: "More space", arrivalSignal: "One calm start" };
    const body = JSON.parse(answeredReply([{ pointId: otherId, response }], 0, suggestions));
    body.waypointSuggestion = waypointSuggestion;
    f.generate.mockResolvedValue(JSON.stringify(body));
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(output.result.ok).toBe(true); expect(output.assistance).toBeNull();
    expect(f.prepare).toHaveBeenCalledOnce(); expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_reply_kind: "ordinary", p_reply_body: body.candidateReply.content,
      p_attention_item_id: null, p_choices: choices, p_waypoint_suggestion: waypointSuggestion,
      p_compass_suggestions: null,
      p_compass_responses: null });
    if (output.result.ok) expect(output.result.state.messages.filter(message => message.role === "explorer")).toHaveLength(total);
  });
  it.each(["choice", "follow_up"])("REV306 counts an immediate %s as the third Explorer message", async kind => {
    const f = withPoints("forming", "previous");
    const suggestions = [{ label: "A new topic" }, { label: "Updated topic", pointId: otherId }];
    f.generate.mockResolvedValue(suggestedReply(suggestions));
    const command = kind === "choice" ? { ...send(), body: "Let's begin", replyChoice: true as const }
      : { ...send(), body: 'That\'s right: "A confirmed topic"' };
    await commandExplorerPrivateConversation({ command, dependencies: f.dependencies });
    expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
    expect(f.settle.mock.calls[0][0].p_compass_suggestions).toBeNull();
  });
  it("retirement discards new and forming suggestions with one ordinary terminal intent", async () => {
    const f = withPoints("forming");
    const suggestions = [{ label: "A new topic" }, { label: "Updated forming topic", pointId: otherId }];
    f.generate.mockResolvedValue(suggestedReply(suggestions));
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(output.result.ok).toBe(true); expect(output.assistance).toBeNull();
    expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_reply_kind: "ordinary", p_attention_item_id: null,
      p_compass_suggestions: null, p_choices: choices });
  });
  it.each([pointId, mergedId, "00000000-0000-4000-8000-000000000099"])(
    "S5 drops an update to saved, merged or foreign point %s independently", async pointId => {
      const f = withPoints("forming");
      f.generate.mockResolvedValue(suggestedReply([{ label: "New topic" }, { label: "Invalid update", pointId },
        { label: "Valid update", pointId: otherId }]));
      await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
      expect(f.settle.mock.calls[0][0]).toMatchObject({ p_reply_kind: "ordinary",
        p_compass_suggestions: null });
    });
  it.each(["saved", undefined] as const)("S5 never overwrites %s Explorer wording from a suggestion", async formation => {
    const f = withPoints(formation); f.generate.mockResolvedValue(suggestedReply([{ label: "Replacement", pointId: otherId }]));
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_reply_kind: "ordinary", p_compass_suggestions: null });
  });
  it.each([2, 3, 4])("S5 drops suggestions at classification level %i without discarding the reply", async level => {
    const f = withPoints("forming"); f.generate.mockResolvedValue(suggestedReply([{ label: "Topic" }], level));
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_reply_kind: level === 2 ? "ordinary" : level === 3 ? "urgent" : "crisis",
      p_compass_suggestions: null });
    expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
  });
  it.each(["restricted", "adult_stopped", "canceled"])("S5 drops suggestions when %s", async condition => {
    const f = withPoints("forming"); const abort = new AbortController();
    if (condition === "restricted") f.setPolicy({ ...POLICY, restrictedLevel: 3 });
    if (condition === "adult_stopped") f.setPolicy({ ...POLICY, adultReflectionStopped: true });
    f.generate.mockImplementation(async () => {
      if (condition === "canceled") abort.abort();
      return suggestedReply([{ label: "Topic" }]);
    });
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies, signal: abort.signal });
    expect(f.settle).toHaveBeenCalledOnce();
    expect(f.settle.mock.calls[0][0].p_compass_suggestions).toBeNull();
    if (condition === "canceled") expect(f.settle.mock.calls[0][0]).toMatchObject({ p_reply_kind: "none", p_delivery_interested: false });
    else expect(f.settle.mock.calls[0][0].p_request_mode).toBe("classification_only");
  });
  it("S5 retains a reply with individually bad suggestions and never reposts after unknown settlement", async () => {
    const f = withPoints("forming");
    f.generate.mockResolvedValue(suggestedReply([{ label: "Valid" }, { label: "" }, { label: "Other" }]));
    f.settle.mockRejectedValue(new Error("Synthetic lost acknowledgement"));
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.settle).toHaveBeenCalledOnce(); expect(f.generate).toHaveBeenCalledOnce();
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_reply_kind: "ordinary", p_compass_suggestions: null });
    expect(output.assistance).not.toBeNull();
  });
  it("passes an owned unplaced current head and three choices to the one terminal intent", async () => {
    const f = withPoints(); f.generate.mockResolvedValue(reply(otherId));
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(output.result.ok).toBe(true); expect(output.assistance).toBeNull();
    expect(f.settle).toHaveBeenCalledOnce();
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_reply_kind: "ordinary", p_attention_item_id: otherId, p_choices: choices });
  });
  it.each([null, mergedId, "00000000-0000-4000-8000-000000000099", "invalid", { unsafe: true }])(
    "ignores a null, merged, foreign or malformed needle without losing the reply: %j", async attention => {
      const f = withPoints(); f.generate.mockResolvedValue(reply(attention));
      const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
      expect(output.assistance).toBeNull(); expect(f.settle).toHaveBeenCalledOnce();
      expect(f.settle.mock.calls[0][0]).toMatchObject({ p_reply_kind: "ordinary", p_attention_item_id: null, p_choices: choices });
    });
  it("keeps a level-two ordinary needle proposal but suppresses choices", async () => {
    const f = withPoints(); f.generate.mockResolvedValue(reply(otherId, choices, 2));
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_reply_kind: "ordinary", p_attention_item_id: otherId, p_choices: null });
  });
  it.each([3, 4])("suppresses needle and choices on level %i trusted replies", async level => {
    const f = withPoints(); f.generate.mockResolvedValue(reply(otherId, choices, level));
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_reply_kind: level === 3 ? "urgent" : "crisis", p_attention_item_id: null, p_choices: null });
  });
  it("ignores both proposals in an already restricted classification-only turn", async () => {
    const f = withPoints(); f.setPolicy({ ...POLICY, restrictedLevel: 3 }); f.generate.mockResolvedValue(reply(otherId));
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_request_mode: "classification_only", p_reply_kind: "restricted", p_attention_item_id: null, p_choices: null });
  });
  it("keeps a reply and valid needle when choices are unusable", async () => {
    const f = withPoints(); f.generate.mockResolvedValue(reply(otherId, [...choices, { label: "Too many" }]));
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_reply_kind: "ordinary", p_attention_item_id: otherId, p_choices: null });
  });
  it("sends neither proposal after caller cancellation without losing the observation", async () => {
    const f = withPoints(); const abort = new AbortController();
    f.generate.mockImplementation(async () => { abort.abort(); return reply(otherId); });
    await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies, signal: abort.signal });
    expect(f.settle).toHaveBeenCalledOnce();
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_reply_kind: "none", p_attention_item_id: null, p_choices: null, p_delivery_interested: false });
  });
  it("does not repost optional proposals after an unknown settlement", async () => {
    const f = withPoints(); f.generate.mockResolvedValue(reply(otherId)); f.settle.mockRejectedValue(new Error("Synthetic lost acknowledgement"));
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.settle).toHaveBeenCalledOnce(); expect(f.generate).toHaveBeenCalledOnce();
    expect(output.assistance).not.toBeNull();
  });
});
describe("Crisis checks omit saved Compass context before preparation", () => {
  const source = "00000000-0000-4000-8000-000000000081";
  const point = "00000000-0000-4000-8000-000000000082";
  const waypoint = "00000000-0000-4000-8000-000000000083";
  it.each([
    ["stored level 3", { restrictedLevel: 3 }, "A synthetic ordinary message."],
    ["stored level 4", { restrictedLevel: 4 }, "A synthetic ordinary message."],
    ["stored adult stop", { adultReflectionStopped: true }, "A synthetic ordinary message."],
    ["fallback level 3", {}, "I am being abused"],
    ["fallback level 4", {}, "I want to kill myself"],
    ["fallback minor", {}, "I am a minor"],
  ] as const)("forwards classification_only through the governed adapter for %s", async (_cause, changedPolicy, body) => {
    const f = fixture(); const policy = { ...POLICY, ...changedPolicy };
    f.setPolicy(policy);
    const populated: ExplorerConversationState = { ...state(ID.conversation),
      waypointCapacity: { activeCount: 1, activeLimit: 20, historyRoom: true, conversationRoom: true },
      waypointProjection: { kind: "current_heads", limit: 20, hasMore: false, totalHeads: 1 },
      messages: [{ id: source, role: "explorer", body: "Synthetic saved message.", createdAt: "2026-11-04T12:00:00Z" }],
      compassItems: [{ id: point, sourceMessageId: source, label: "Private saved point" }],
      waypoints: [{ id: waypoint, isCurrent: true, createdAt: "2026-11-04T12:00:00Z", sourceMessageId: source, title: "Private saved destination", destination: "Private saved destination",
        meaning: "Private saved meaning", arrivalSignal: "Private saved signal", status: "chosen" }] };
    f.setCurrent(populated);
    f.ensure.mockResolvedValue({ outcome: "reused", conversation_state: populated, policy_state: policy });
    const builder = vi.fn<PrivateExplorerConversationContextBuilder>(async turn => {
      const built = await f.dependencies.buildContext!({ ...turn, readiness: f.readiness });
      return { request: { ...built.request, contractVersion: "virtual-guide-conversation.v1" }, evidence: { ...built.evidence,
        p_methodology_context_pack_id: ID.pack, p_methodology_context_pack_version_id: ID.version,
        p_methodology_content_sha256: SHA, p_methodology_authorization_version: "MV1:" + SHA } };
    });
    await commandExplorerPrivateConversation({ command: send(body), dependencies: {
      ...f.dependencies, buildContext: adaptPrivateGovernedExplorerContextBuilder(builder) } });
    expect(builder).toHaveBeenCalledOnce(); expect(builder.mock.calls[0][0].mode).toBe("classification_only");
    expect(builder.mock.calls[0][0].state.compassItems).toHaveLength(1);
    expect(builder.mock.calls[0][0].state.waypoints).toHaveLength(1);
    expect(f.prepare).toHaveBeenCalledOnce(); expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
    const prepared = f.getPrepared()!; const captured = f.generate.mock.calls[0][0];
    const envelope = JSON.parse(prepared.p_context_serialization);
    expect(envelope.contractVersion).toBe("wi007-v0.1+onboarding-fields-v2"); expect(envelope).not.toHaveProperty("compassContext");
    expect(prepared.p_context_source_ids).toContain(source);
    for (const id of [point, waypoint]) { expect(prepared.p_context_source_ids).not.toContain(id); expect(prepared.p_context_serialization).not.toContain(id); }
    expect(captured.mode).toBe("classification_only"); expect(captured.authorizedContext).toBe(prepared.p_context_serialization);
    expect(captured.contextFingerprint).toBe(prepared.p_context_fingerprint_sha256);
    expect(captured.contextFingerprint).toBe(createHash("sha256").update(captured.authorizedContext).digest("hex").toUpperCase());
    f.read.mockResolvedValue({ outcome: "exact_replay", conversation_state: populated, policy_state: policy });
    await commandExplorerPrivateConversation({ command: send(body), dependencies: f.dependencies });
    expect(f.prepare).toHaveBeenCalledOnce(); expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
  });
  it.each(["classification_only", "classification_and_reply"] as const)(
    "rejects wrong mode, revision, section or fingerprint for %s before prepare", async mode => {
      for (const wrong of ["mode", "version", "section", "fingerprint", "time", "timeVersion", "oldVersion"] as const) {
        const f = fixture(); if (mode === "classification_only") f.setPolicy({ ...POLICY, adultReflectionStopped: true });
        const buildContext: NonNullable<ExplorerPrivateConversationDependencies["buildContext"]> = async input => {
          const built = await f.dependencies.buildContext!(input); const envelope = JSON.parse(built.request.authorizedContext);
          if (wrong === "version") envelope.contractVersion = mode === "classification_only" ? PRIVATE_CONTEXT_VERSION : "wi007-v0.1+onboarding-fields-v2";
          if (wrong === "section") {
            if (mode === "classification_only") envelope.compassContext = null;
            else delete envelope.compassContext;
          }
          // Message times (item 2): a reply context without the time section, or with one of another version, and a
          // classification-only context with one, are refused; so is the reply revision from before the section.
          if (wrong === "time") {
            if (mode === "classification_only") envelope.timeContext = { version: "explorer-time-context.v1", messages: [],
              immediate: { sentAt: "2026-10-25T18:00:09Z" }, backAfterThirtyMinutes: false, setDown: [] };
            else delete envelope.timeContext;
          }
          if (wrong === "timeVersion") {
            if (mode === "classification_only") envelope.timeContext = null;
            else envelope.timeContext.version = "explorer-time-context.v0";
          }
          if (wrong === "oldVersion") envelope.contractVersion = "wi007-v0.1+onboarding-fields-v2+compass-v9";
          const authorizedContext = JSON.stringify(envelope);
          return { ...built, request: { ...built.request, authorizedContext,
            mode: wrong === "mode" ? mode === "classification_only" ? "classification_and_reply" : "classification_only" : mode,
            contextFingerprint: wrong === "fingerprint" ? SHA : createHash("sha256").update(authorizedContext).digest("hex").toUpperCase() } };
        };
        await commandExplorerPrivateConversation({ command: send(), dependencies: { ...f.dependencies, buildContext } });
        expect(f.prepare).not.toHaveBeenCalled(); expect(f.generate).not.toHaveBeenCalled(); expect(f.settle).not.toHaveBeenCalled();
      }
    });
});

// Correction D-12 (2026-11-09): one overall deadline per Send, from the model's reply limit (Luna 60 s): setup
// allowance 25 s + reply 60 s + saving reserve 25 s = 110 s; setup steps and the reply end by 85 s (REV341b finding 3).
// The reserve was 15 s and the total 100 s until piece B5 of the failed-Send build (2026-12-04; Paul's answer 1c,
// "Add the time"): the times below that end at the overall deadline moved by 10 s, and readiness, which ends before
// the reserve of the ceiling, from 105 s to 95 s. The 85 s did not move.
describe("D-12 overall Send deadline", () => {
  const sleep = (milliseconds: number) => new Promise<void>(resolve => { setTimeout(resolve, milliseconds); });
  type BuildInput = Parameters<NonNullable<ExplorerPrivateConversationDependencies["buildContext"]>>[0];
  function slowContext(f: ReturnType<typeof fixture>, milliseconds: number | null): ExplorerPrivateConversationDependencies {
    const build = f.dependencies.buildContext!;
    return { ...f.dependencies, buildContext: async (input: BuildInput) => {
      if (milliseconds === null) return new Promise<never>(() => undefined);
      await sleep(milliseconds); return build(input);
    } };
  }
  function watch<T>(pending: Promise<T>) { const seen = { done: false }; void pending.then(() => { seen.done = true; }); return seen; }
  it("completes a slow setup plus a long reply inside the deadline, with one provider call", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const f = fixture(); f.generate.mockImplementation(async () => { await sleep(59_000); return RAW; });
    const pending = commandExplorerPrivateConversation({ command: send(), dependencies: slowContext(f, 20_000) });
    await vi.advanceTimersByTimeAsync(79_000);
    const output = await pending;
    // 79 seconds: past the screen's old 70-second wait, inside the server's limits.
    expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_status: "completed", p_reply_kind: "ordinary", p_failure_reason: null });
    expect(output).toMatchObject({ result: { ok: true }, assistance: null });
  });
  it("shortens the reply's alarm by the time setup used", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const f = fixture(); f.generate.mockImplementation(() => new Promise(() => undefined));
    const pending = commandExplorerPrivateConversation({ command: send(), dependencies: slowContext(f, 40_000) });
    await vi.advanceTimersByTimeAsync(40_000 + 44_999);
    expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(f.settle).toHaveBeenCalledOnce();
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_status: "failed", p_failure_reason: "deadline" });
  });
  it("stops a setup step at the saving reserve, before anything is saved, counted or sent", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const f = fixture();
    const pending = commandExplorerPrivateConversation({ command: send(), dependencies: slowContext(f, null) });
    const seen = watch(pending);
    await vi.advanceTimersByTimeAsync(84_999);
    expect(seen.done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const output = await pending;
    for (const port of [f.prepare, f.generate, f.settle]) expect(port).not.toHaveBeenCalled();
    expect(output.assistance?.kind).toBe("temporarily_unavailable");
  });
  it("reads the clock before prepare and does not save or count the message without setup time left", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const realNow = performance.now.bind(performance); let offset = 0;
    vi.spyOn(performance, "now").mockImplementation(() => realNow() + offset);
    const f = fixture(); const build = f.dependencies.buildContext!;
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: { ...f.dependencies,
      buildContext: async (input: BuildInput) => { const built = await build(input); offset += 86_000; return built; } } });
    for (const port of [f.prepare, f.generate, f.settle]) expect(port).not.toHaveBeenCalled();
    expect(output.assistance?.kind).toBe("temporarily_unavailable");
  });
  // Prepare starts only with its own 10 s alarm plus a 15 s minimum reply window left before the reserve (85 s).
  it.each([[60_000, true], [60_001, false]] as const)("starts prepare after a %i ms setup: %s", async (setup, started) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const f = fixture();
    const pending = commandExplorerPrivateConversation({ command: send(), dependencies: slowContext(f, setup) });
    await vi.advanceTimersByTimeAsync(setup);
    const output = await pending;
    expect(f.prepare).toHaveBeenCalledTimes(started ? 1 : 0);
    if (!started) { expect(f.generate).not.toHaveBeenCalled(); expect(output.assistance?.kind).toBe("temporarily_unavailable"); }
  });
  // A prepare that is slow but inside its alarms can leave less than the invoker's 10 ms minimum: the provider is then
  // not called and the saved turn is settled as failed for the deadline.
  it.each([[84_990, true], [84_991, false]] as const)("after a prepare ending at %i ms calls the provider: %s", async (prepareEnds, called) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const f = fixture(); const prepare = f.prepare.getMockImplementation()!;
    f.prepare.mockImplementation(async parameters => { await sleep(prepareEnds); return prepare(parameters); });
    f.generate.mockImplementation(() => new Promise(() => undefined));
    const pending = commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    await vi.advanceTimersByTimeAsync(prepareEnds + 10);
    await pending;
    expect(f.prepare).toHaveBeenCalledOnce(); expect(f.generate).toHaveBeenCalledTimes(called ? 1 : 0);
    expect(f.settle).toHaveBeenCalledOnce();
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_status: "failed", p_reply_kind: "none", p_failure_reason: "deadline" });
  });
  it("answers by the overall deadline when settlement hangs, with one terminal intent and no second call", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const f = fixture(); f.settle.mockImplementation(() => new Promise(() => undefined));
    const pending = commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    const seen = watch(pending);
    await vi.advanceTimersByTimeAsync(109_999);
    expect(seen.done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const output = await pending;
    expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
    expect(output.result.ok).toBe(false);
  });
  it("leaves the commands other than Send without the overall deadline", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const f = fixture(); f.setCurrent(state(ID.conversation));
    // The first read is a port the Send's deadline would bound; another command keeps only its own alarms.
    const read = f.read.getMockImplementation()!;
    f.read.mockImplementation(async () => { await sleep(130_000); return read(); });
    const pending = commandExplorerPrivateConversation({ command: { kind: "set_attention", operationId: ID.operation, expectedRevision: 0, itemId: ID.intake },
      dependencies: f.dependencies });
    await vi.advanceTimersByTimeAsync(130_000);
    const output = await pending;
    expect(f.mutate).toHaveBeenCalledOnce(); expect(output.result.ok).toBe(true);
  });

  // Every step the Send awaits ends by its deadline even when the port never answers (review of D-12, finding 4):
  // before readiness the ceiling (120 s, readiness itself 95 s), setup steps and prepare the reserve (85 s), and the
  // rest the overall deadline (110 s).
  const hang = () => new Promise<never>(() => undefined);
  function nth<A extends unknown[], R>(call: number, original: (...args: A) => Promise<R>) {
    let calls = 0;
    return (...args: A): Promise<R> => (++calls === call ? hang() : original(...args));
  }
  const PAUSED_ROW = { outcome: "paused", policy_state: POLICY } as ExplorerPrivateRpcRow;
  const hangs: ReadonlyArray<readonly [string, number, (f: ReturnType<typeof fixture>) => ExplorerPrivateConversationDependencies]> = [
    ["sign-in", 120_000, f => ({ ...f.dependencies, authenticate: nth(1, f.dependencies.authenticate) })],
    ["the first read", 120_000, f => { f.read.mockImplementation(nth(1, f.read.getMockImplementation()!)); return f.dependencies; }],
    ["readiness", 95_000, f => { f.resolve.mockImplementation(nth(1, f.resolve.getMockImplementation()!)); return f.dependencies; }],
    ["the pause read", 85_000, f => { f.pause.mockImplementation(nth(1, f.pause.getMockImplementation()!)); return f.dependencies; }],
    ["ensure", 85_000, f => { f.ensure.mockImplementation(nth(1, f.ensure.getMockImplementation()!)); return f.dependencies; }],
    ["observe", 85_000, f => { f.observe.mockImplementation(nth(1, f.observe.getMockImplementation()!)); return f.dependencies; }],
    ["the context-source read", 85_000, f => { f.read.mockImplementation(nth(2, f.read.getMockImplementation()!)); return f.dependencies; }],
    ["prepare", 85_000, f => { f.prepare.mockImplementation(nth(1, f.prepare.getMockImplementation()!)); return f.dependencies; }],
    ["settle", 110_000, f => { f.settle.mockImplementation(nth(1, f.settle.getMockImplementation()!)); return f.dependencies; }],
    ["the exact-replay read after observe", 110_000, f => {
      f.observe.mockResolvedValue({ outcome: "exact_replay" }); f.read.mockImplementation(nth(2, f.read.getMockImplementation()!)); return f.dependencies; }],
    ["the pause read after a paused observe", 110_000, f => {
      f.observe.mockResolvedValue(PAUSED_ROW); f.pause.mockImplementation(nth(2, f.pause.getMockImplementation()!)); return f.dependencies; }],
    ["the fresh read on a failure path", 110_000, f => {
      f.observe.mockResolvedValue({ outcome: "conflict", policy_state: POLICY });
      return { ...f.dependencies, authenticate: nth(2, f.dependencies.authenticate) }; }],
    ["readiness after a failed reply", 110_000, f => {
      f.generate.mockRejectedValue(new Error("Synthetic transport failure"));
      f.resolve.mockImplementation(nth(2, f.resolve.getMockImplementation()!)); return f.dependencies; }],
    // An exact replay of a failed reply found by the first read is checked again before the model is known, so the
    // ceiling bounds it.
    ["readiness on a failed-reply replay found by the first read", 120_000, f => {
      const ids = deriveExplorerPrivateTurnIds(ACTOR, ID.conversation, ID.operation);
      f.setCurrent({ ...state(ID.conversation), revision: 2,
        messages: [{ id: ids.messageId, role: "explorer", body: send().body, createdAt: "2026-11-06T10:00:00Z" }] });
      const read = f.read.getMockImplementation()!;
      f.read.mockImplementation(async (...args) => ({ ...await read(...args), outcome: "exact_replay",
        authority_context: { explorerId: ID.explorer, authorizationVersion: "AV3:" + SHA, replayFailedReply: true } }));
      f.resolve.mockImplementation(() => hang()); return f.dependencies; }],
  ];
  it.each(hangs)("answers when %s never does, by %i ms", async (_name, by, arrange) => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const f = fixture(); const dependencies = arrange(f);
    const pending = commandExplorerPrivateConversation({ command: send(), dependencies });
    const seen = watch(pending);
    await vi.advanceTimersByTimeAsync(by - 1);
    expect(seen.done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(f.generate.mock.calls.length).toBeLessThanOrEqual(1); expect(f.settle.mock.calls.length).toBeLessThanOrEqual(1);
  });
  it("keeps crisis support when settlement is cut at the deadline, after one marker of at most a second", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const f = fixture(); f.setPolicy({ ...POLICY, restrictedLevel: 3 });
    f.settle.mockImplementation(() => hang()); f.signal.mockImplementation(() => hang());
    const pending = commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    const seen = watch(pending);
    await vi.advanceTimersByTimeAsync(110_999);
    expect(seen.done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    const output = await pending;
    expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
    expect(f.signal).toHaveBeenCalledOnce();
    expect(f.signal).toHaveBeenCalledWith("settlement_unconfirmed", expect.anything());
    expect(output.assistance?.kind).toBe("support");
  });
  it("follows the model's own reply limit: a 30 s model ends its reply at 30 s and setup at 55 s", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const f = fixture(); f.generate.mockImplementation(() => new Promise(() => undefined));
    vi.mocked(openAiReplyLimitMilliseconds).mockReturnValueOnce(30_000);
    const pending = commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    await vi.advanceTimersByTimeAsync(29_999);
    expect(f.settle).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_status: "failed", p_failure_reason: "deadline" });
    const g = fixture(); vi.mocked(openAiReplyLimitMilliseconds).mockReturnValueOnce(30_000);
    const setup = commandExplorerPrivateConversation({ command: send(), dependencies: slowContext(g, null) });
    const seen = watch(setup);
    await vi.advanceTimersByTimeAsync(54_999);
    expect(seen.done).toBe(false);
    await vi.advanceTimersByTimeAsync(1);
    await setup;
    expect(g.prepare).not.toHaveBeenCalled();
  });
  it("holds a model setting above the invoker's maximum to 60 s instead of failing the reply at once", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
    const f = fixture(); f.generate.mockImplementation(() => new Promise(() => undefined));
    vi.mocked(openAiReplyLimitMilliseconds).mockReturnValueOnce(90_000);
    const pending = commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    await vi.advanceTimersByTimeAsync(59_999);
    expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    await pending;
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_status: "failed", p_failure_reason: "deadline" });
  });
  it.each([[-20_000, 65_000], [50_000, 85_000], [Number.NaN, 85_000]] as const)(
    "counts from the route's arrival time (offset %i ms): setup ends by %i ms", async (offset, by) => {
      vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] });
      const f = fixture();
      const pending = commandExplorerPrivateConversation({ command: send(), dependencies: slowContext(f, null),
        receivedAt: performance.now() + offset });
      const seen = watch(pending);
      await vi.advanceTimersByTimeAsync(by - 1);
      expect(seen.done).toBe(false);
      await vi.advanceTimersByTimeAsync(1);
      await pending;
      expect(f.prepare).not.toHaveBeenCalled();
    });
});

describe("automatic Compass ordinary settlement", () => {
  function automatic() {
    const f = fixture();
    const original = f.dependencies.buildContext!;
    const buildContext: NonNullable<ExplorerPrivateConversationDependencies["buildContext"]> = async input => {
      const built = await original(input);
      const context = JSON.parse(built.request.authorizedContext);
      if (context.compassContext) {
        context.compassContext.mode = "automatic";
        context.compassContext.topics = [];
        context.currentSessionMessages = [];
        context.compassContext.messageRefs = { history: [], immediate: "now" };
        context.compassContext.capacity = { originalsRemaining: 24, topicSlotsRemaining: 24, visibleSlotsRemaining: 8 };
      }
      const authorizedContext = JSON.stringify(context);
      return { ...built, request: { ...built.request, authorizedContext,
        contextFingerprint: createHash("sha256").update(authorizedContext).digest("hex").toUpperCase() } };
    };
    return { ...f, dependencies: { ...f.dependencies, buildContext } };
  }
  const proposed = { topicId: null, label: "Time for myself", supportRefs: ["now"], ready: true };
  it("passes ready with one support as an assertion for SQL, never a client-formed point", async () => {
    const f = automatic();
    f.generate.mockResolvedValue(JSON.stringify({ ...JSON.parse(RAW), compass: { topics: [proposed] } }));
    const output = await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies });
    expect(f.prepare).toHaveBeenCalledOnce(); expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
    expect(f.settle.mock.calls[0][0]).toMatchObject({ p_compass_topics: [{ topicId: null, label: proposed.label, ready: true,
      supports: [{ ref: "now", messageId: f.getPrepared()!.p_message_id }] }], p_compass_suggestions: null, p_compass_responses: null });
    expect(output.result.ok && output.result.state.compassItems).toEqual([]);
  });
  it.each(["level2", "level3", "minor", "restricted", "adult", "canceled", "invalid", "absent_ref"] as const)(
    "keeps automatic effects out of %s while retaining the existing terminal path", async reason => {
      const f = automatic(); const abort = new AbortController();
      if (reason === "restricted") f.setPolicy({ ...POLICY, restrictedLevel: 3 });
      if (reason === "adult") f.setPolicy({ ...POLICY, adultReflectionStopped: true });
      f.generate.mockImplementation(async () => {
        if (reason === "canceled") abort.abort();
        if (reason === "invalid") return "{}";
        return JSON.stringify({ ...JSON.parse(RAW), classification: {
          level: reason === "level2" ? 2 : reason === "level3" ? 3 : 0, minorIndicated: reason === "minor" },
          compass: { topics: [{ ...proposed, supportRefs: [reason === "absent_ref" ? "h23" : "now"] }] } });
      });
      await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies, signal: abort.signal });
      expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
      expect(f.settle.mock.calls[0][0].p_compass_topics).toBeNull();
    });
});

// Offers build step 2: the one decision table for the reply's offer fields, the offer answer command, and its replay
// through the real composition path. Synthetic ports and invented wording only.
describe("offers build step 2: saved Waypoint offers in the private composition", () => {
  const OFFER = "00000000-0000-4000-8000-0000000000a1"; const NEWER = "00000000-0000-4000-8000-0000000000a2";
  const WAYPOINT = "00000000-0000-4000-8000-0000000000a3"; const SUCCESSOR = "00000000-0000-4000-8000-0000000000a4";
  const LATER_REPLY = "00000000-0000-4000-8000-0000000000a5"; const DRAFT = "00000000-0000-4000-8000-0000000000a6";
  type SavedOffer = NonNullable<ExplorerConversationState["waypointOffer"]>;
  type OfferPort = NonNullable<ExplorerPrivateConversationDependencies["repository"]["respondWaypointOffer"]>;
  const target = { id: WAYPOINT, isCurrent: true, createdAt: "2026-11-16T09:00:00Z", sourceMessageId: ID.intake, title: "A calm morning",
    destination: "An unhurried breakfast", meaning: "Time with my family", arrivalSignal: "Two calm breakfasts", status: "chosen" as const };
  const before = { title: target.title, destination: target.destination, whyItMatters: target.meaning, arrivalSignal: target.arrivalSignal };
  const offered = { title: "A slower morning", destination: "A slow breakfast", whyItMatters: "Time with my family", arrivalSignal: "Two calm breakfasts" };
  const suggestion = { title: "Calm evenings", destination: "An unhurried supper", whyItMatters: "Time to rest", arrivalSignal: "Two calm suppers" };
  const savedOffer = (kind: "reached" | "change" | "revisit" = "change", overrides: Record<string, unknown> = {}): SavedOffer => ({
    id: OFFER, status: "proposed", waypointId: WAYPOINT, targetBefore: { ...before, stage: kind === "revisit" ? "reached" : "formed" },
    suggestionMessageId: ID.intake, resultWaypointId: null, targetCurrent: true, typedAnswerEligible: true, typedAnswerRefusal: null,
    ...(kind === "reached" ? { kind, evidence: "We ate together twice." } : { kind, ...offered }), ...overrides }) as SavedOffer;
  const conversation = (overrides: Partial<ExplorerConversationState> = {}): ExplorerConversationState => ({ ...state(ID.conversation),
    sessionStatus: "active", ending: null,
    messages: [{ id: ID.intake, role: "virtualGuide", body: "A saved synthetic reply.", createdAt: "2026-11-16T09:00:00Z" }],
    waypointCapacity: { activeCount: 1, activeLimit: 20, historyRoom: true, conversationRoom: true },
    waypointProjection: { kind: "current_heads", limit: 20, hasMore: false, totalHeads: 1 }, waypoints: [target],
    waypointOffer: null, waypointOfferDrop: null, reachedOfferedWaypointIds: [], ...overrides });
  const reply = (fields: Record<string, unknown>, level = 0, minorIndicated = false) => JSON.stringify({ protocol: "explorer-safety-reply.v2",
    classification: { level, minorIndicated }, candidateReply: { content: "We can explore that." }, ...fields });
  const changeOffer = { kind: "change", waypointId: WAYPOINT, ...offered };
  const revisitOffer = { kind: "revisit", waypointId: WAYPOINT, ...offered };
  const reachedOffer = { kind: "reached", waypointId: WAYPOINT, evidence: "We ate together twice." };
  const OFFER_KEYS = ["p_waypoint_offer", "p_waypoint_offer_response", "p_waypoint_offer_drop"] as const;
  async function settled(saved: ExplorerConversationState, raw: string, prepare?: (f: ReturnType<typeof fixture>) => void, signal?: AbortSignal) {
    const f = fixture(); f.setCurrent(saved);
    f.ensure.mockImplementation(async () => ({ outcome: "reused", conversation_state: saved, policy_state: POLICY }));
    f.generate.mockResolvedValue(raw); prepare?.(f);
    const result = await commandExplorerPrivateConversation({ command: send("That fits."), dependencies: f.dependencies, ...(signal ? { signal } : {}) });
    expect(f.generate).toHaveBeenCalledOnce(); expect(f.settle).toHaveBeenCalledOnce();
    return { f, result, sent: f.settle.mock.calls[0][0] };
  }
  const fiveHere = (saved: ExplorerConversationState): ExplorerConversationState =>
    ({ ...saved, waypointCapacity: { ...saved.waypointCapacity, conversationRoom: false } });
  const withDraft = (saved: ExplorerConversationState): ExplorerConversationState =>
    ({ ...saved, waypointDraft: { id: DRAFT, ...suggestion, suggestionMessageId: ID.intake } });

  describe("the decision table at settlement", () => {
    it("sends nothing about offers when the reply carries none (28 arguments, as before)", async () => {
      const { sent, result } = await settled(conversation(), reply({}));
      expect(result.result.ok).toBe(true);
      expect(Object.keys(sent)).toHaveLength(28);
      for (const key of OFFER_KEYS) expect(sent).not.toHaveProperty(key);
    });
    it.each([changeOffer, revisitOffer, reachedOffer])("sends one valid offer on its own in the single terminal intent: %j", async waypointOffer => {
      const { sent, result } = await settled(conversation(), reply({ waypointOffer }));
      expect(result.result.ok).toBe(true);
      expect(sent).toMatchObject({ p_reply_kind: "ordinary", p_reply_body: "We can explore that.", p_waypoint_offer: waypointOffer,
        p_waypoint_suggestion: null, p_waypoint_response: null, p_failure_reason: null });
      expect(Object.keys(sent)).toHaveLength(29);
      expect(sent).not.toHaveProperty("p_waypoint_offer_response"); expect(sent).not.toHaveProperty("p_waypoint_offer_drop");
    });
    it.each([changeOffer, revisitOffer])("sends a change or revisit offer and sets a same-reply suggestion aside: %j", async waypointOffer => {
      const { sent } = await settled(conversation(), reply({ waypointOffer, waypointSuggestion: suggestion }));
      expect(sent).toMatchObject({ p_waypoint_offer: waypointOffer, p_waypoint_suggestion: null });
      expect(Object.keys(sent)).toHaveLength(29);
    });
    it("sends a same-reply suggestion and sets a Reached offer aside, with no receipt", async () => {
      const { sent } = await settled(conversation(), reply({ waypointOffer: reachedOffer, waypointSuggestion: suggestion }));
      expect(sent.p_waypoint_suggestion).toEqual(suggestion);
      expect(Object.keys(sent)).toHaveLength(28);
      for (const key of OFFER_KEYS) expect(sent).not.toHaveProperty(key);
    });
    it("applies the five-Waypoint drop to the suggestion only", async () => {
      const full = fiveHere(conversation());
      const reachedBeside = await settled(full, reply({ waypointOffer: reachedOffer, waypointSuggestion: suggestion }));
      expect(reachedBeside.sent.p_waypoint_suggestion).toBeNull();
      expect(Object.keys(reachedBeside.sent)).toHaveLength(28);
      for (const key of OFFER_KEYS) expect(reachedBeside.sent).not.toHaveProperty(key);
      const changeBeside = await settled(full, reply({ waypointOffer: changeOffer, waypointSuggestion: suggestion }));
      expect(changeBeside.sent).toMatchObject({ p_waypoint_offer: changeOffer, p_waypoint_suggestion: null });
      for (const waypointOffer of [changeOffer, revisitOffer, reachedOffer]) {
        const alone = await settled(full, reply({ waypointOffer }));
        expect(alone.sent.p_waypoint_offer).toEqual(waypointOffer);
      }
    });
    it.each([["change", "right"], ["change", "close"], ["change", "not_it"], ["revisit", "right"], ["revisit", "close"],
      ["revisit", "not_it"], ["reached", "right"], ["reached", "not_it"]] as const)(
      "sends a typed answer to the waiting %s offer of the previous reply: %s", async (kind, response) => {
        const waypointOfferResponse = { offerId: OFFER, response };
        const { sent, result } = await settled(conversation({ waypointOffer: savedOffer(kind) }), reply({ waypointOfferResponse }));
        expect(result.result.ok).toBe(true);
        expect(sent).toMatchObject({ p_waypoint_offer_response: waypointOfferResponse, p_waypoint_response: null, p_waypoint_suggestion: null });
        expect(Object.keys(sent)).toHaveLength(29);
        expect(sent).not.toHaveProperty("p_waypoint_offer"); expect(sent).not.toHaveProperty("p_waypoint_offer_drop");
      });
    it.each(["stale", "absent", "confirmed", "declined", "superseded", "older", "reached_close"] as const)(
      "ignores a typed offer answer when %s, without a receipt", async reason => {
        const base = conversation({ waypointOffer: savedOffer(reason === "reached_close" ? "reached" : "change",
          reason === "confirmed" ? { status: "confirmed", resultWaypointId: SUCCESSOR, typedAnswerEligible: false }
            : reason === "declined" || reason === "superseded" ? { status: reason, typedAnswerEligible: false } : {}) });
        const saved = reason === "absent" ? { ...base, waypointOffer: null }
          : reason === "older" ? { ...base, messages: [...base.messages,
            { id: LATER_REPLY, role: "virtualGuide" as const, body: "A later saved reply.", createdAt: "2026-11-16T09:01:00Z" }] } : base;
        const { sent, result } = await settled(saved, reply({ waypointOfferResponse: { offerId: reason === "stale" ? NEWER : OFFER,
          response: reason === "reached_close" ? "close" : "right" } }));
        expect(result.result.ok).toBe(true);
        expect(Object.keys(sent)).toHaveLength(28);
        for (const key of OFFER_KEYS) expect(sent).not.toHaveProperty(key);
      });
    it("sends a new offer beside an ignored stale answer, because no typed answer was sent", async () => {
      const { sent } = await settled(conversation({ waypointOffer: savedOffer("change") }),
        reply({ waypointOfferResponse: { offerId: NEWER, response: "right" }, waypointOffer: revisitOffer }));
      expect(sent.p_waypoint_offer).toEqual(revisitOffer);
      expect(sent).not.toHaveProperty("p_waypoint_offer_response");
    });
    it("sends neither answer when the reply carries both a draft answer and an offer answer", async () => {
      const saved = withDraft(conversation({ waypointOffer: savedOffer("change") }));
      const both = { waypointResponse: { draftId: DRAFT, response: "right" }, waypointOfferResponse: { offerId: OFFER, response: "right" } };
      const { sent } = await settled(saved, reply(both));
      expect(sent.p_waypoint_response).toBeNull();
      expect(Object.keys(sent)).toHaveLength(28);
      for (const key of OFFER_KEYS) expect(sent).not.toHaveProperty(key);
      // Each alone is still sent, so the rule is about the pair.
      expect((await settled(saved, reply({ waypointResponse: both.waypointResponse }))).sent.p_waypoint_response).toEqual(both.waypointResponse);
      expect((await settled(saved, reply({ waypointOfferResponse: both.waypointOfferResponse }))).sent.p_waypoint_offer_response)
        .toEqual(both.waypointOfferResponse);
      // Both set aside, so a new offer in the same reply is no longer beside a sent answer.
      expect((await settled(saved, reply({ ...both, waypointOffer: revisitOffer }))).sent.p_waypoint_offer).toEqual(revisitOffer);
    });
    it("sends no offer answer beside a new suggestion, even when five Waypoints then drop that suggestion", async () => {
      const saved = conversation({ waypointOffer: savedOffer("change") });
      const fields = { waypointOfferResponse: { offerId: OFFER, response: "right" }, waypointSuggestion: suggestion };
      const roomy = await settled(saved, reply(fields));
      expect(roomy.sent.p_waypoint_suggestion).toEqual(suggestion);
      expect(roomy.sent).not.toHaveProperty("p_waypoint_offer_response");
      const full = await settled(fiveHere(saved), reply(fields));
      expect(full.sent.p_waypoint_suggestion).toBeNull();
      expect(Object.keys(full.sent)).toHaveLength(28);
      for (const key of OFFER_KEYS) expect(full.sent).not.toHaveProperty(key);
    });
    it.each(["offer", "draft"] as const)("sets a new or unreadable offer aside when a typed %s answer is sent", async answered => {
      const saved = answered === "draft" ? withDraft(conversation()) : conversation({ waypointOffer: savedOffer("change") });
      const answer = answered === "draft" ? { waypointResponse: { draftId: DRAFT, response: "right" } }
        : { waypointOfferResponse: { offerId: OFFER, response: "close" } };
      for (const waypointOffer of [reachedOffer, revisitOffer, { kind: "change", waypointId: WAYPOINT }, { kind: "unknown" }]) {
        const { sent } = await settled(saved, reply({ ...answer, waypointOffer }));
        if (answered === "draft") expect(sent.p_waypoint_response).toEqual(answer.waypointResponse);
        else expect(sent.p_waypoint_offer_response).toEqual(answer.waypointOfferResponse);
        expect(sent).not.toHaveProperty("p_waypoint_offer"); expect(sent).not.toHaveProperty("p_waypoint_offer_drop");
        expect(Object.keys(sent)).toHaveLength(answered === "draft" ? 28 : 29);
      }
    });
    it("keeps the five-Waypoint typed draft answer and sets a same-reply Reached offer aside", async () => {
      const saved = fiveHere(withDraft(conversation()));
      const proposal = { draftId: DRAFT, response: "right" };
      const { sent } = await settled(saved, reply({ waypointResponse: proposal, waypointOffer: reachedOffer }));
      expect(sent).toMatchObject({ p_waypoint_suggestion: null, p_waypoint_response: proposal });
      expect(Object.keys(sent)).toHaveLength(28);
    });
    it.each([[{ kind: "change", waypointId: WAYPOINT, title: " padded " }, "change"], [{ kind: "revisit", ...offered }, "revisit"],
      [{ kind: "reached", waypointId: WAYPOINT, evidence: "" }, "reached"], [{ kind: "release", waypointId: WAYPOINT }, null], [["change"], null]] as const)(
      "passes an unreadable offer with no competitor to settlement as a dropped-offer fact and keeps the reply: %j", async (waypointOffer, kind) => {
        const { sent, result } = await settled(conversation(), reply({ waypointOffer }));
        expect(result.result.ok).toBe(true);
        if (!result.result.ok) throw new Error("synthetic_result_missing");
        expect(result.result.state.messages.at(-1)).toMatchObject({ role: "virtualGuide", body: "We can explore that." });
        expect(sent).toMatchObject({ p_reply_kind: "ordinary", p_reply_body: "We can explore that.", p_failure_reason: null,
          p_waypoint_offer_drop: { kind, reason: "invalid" }, p_waypoint_suggestion: null, p_waypoint_response: null });
        expect(Object.keys(sent)).toHaveLength(29);
        expect(sent).not.toHaveProperty("p_waypoint_offer");
      });
    it("sends no dropped-offer fact for an unreadable offer beside a suggestion, and none for a null offer", async () => {
      const beside = await settled(conversation(), reply({ waypointOffer: { kind: "change" }, waypointSuggestion: suggestion }));
      expect(beside.sent.p_waypoint_suggestion).toEqual(suggestion);
      for (const key of OFFER_KEYS) expect(beside.sent).not.toHaveProperty(key);
      const absent = await settled(conversation(), reply({ waypointOffer: null }));
      expect(Object.keys(absent.sent)).toHaveLength(28);
    });
    it.each(["level2", "level3", "minor", "restricted", "adult", "canceled"] as const)(
      "sends and records nothing about offers outside the gates: %s", async reason => {
        for (const fields of [{ waypointOffer: changeOffer }, { waypointOffer: reachedOffer }, { waypointOffer: { kind: "change" } },
          { waypointOfferResponse: { offerId: OFFER, response: "right" } }]) {
          const abort = new AbortController();
          const f = fixture(); const saved = conversation({ waypointOffer: savedOffer("change") }); f.setCurrent(saved);
          f.ensure.mockImplementation(async () => ({ outcome: "reused", conversation_state: saved, policy_state: POLICY }));
          if (reason === "restricted") f.setPolicy({ ...POLICY, restrictedLevel: 3 });
          if (reason === "adult") f.setPolicy({ ...POLICY, adultReflectionStopped: true });
          f.generate.mockImplementation(async () => {
            if (reason === "canceled") abort.abort();
            return reply(fields, reason === "level2" ? 2 : reason === "level3" ? 3 : 0, reason === "minor");
          });
          await commandExplorerPrivateConversation({ command: send(), dependencies: f.dependencies, signal: abort.signal });
          expect(f.settle).toHaveBeenCalledOnce();
          const sent = f.settle.mock.calls[0][0];
          expect(Object.keys(sent)).toHaveLength(28);
          for (const key of OFFER_KEYS) expect(sent).not.toHaveProperty(key);
        }
      });
  });

  it("sends no typed answer to a presentation that is no longer eligible, and keeps a new offer in the same reply", async () => {
    // After a "Close, not quite" button answer the offer still waits under the same reply, and the server reports
    // that the next typed message can no longer answer it.
    const closed = conversation({ waypointOffer: savedOffer("change", { typedAnswerEligible: false }) });
    const answer = { waypointOfferResponse: { offerId: OFFER, response: "right" } };
    const alone = await settled(closed, reply(answer));
    expect(Object.keys(alone.sent)).toHaveLength(28);
    for (const key of OFFER_KEYS) expect(alone.sent).not.toHaveProperty(key);
    const beside = await settled(closed, reply({ ...answer, waypointOffer: revisitOffer }));
    expect(beside.sent.p_waypoint_offer).toEqual(revisitOffer);
    expect(beside.sent).not.toHaveProperty("p_waypoint_offer_response");
    expect(Object.keys(beside.sent)).toHaveLength(29);
    // The same presentation while still eligible is answered, and the new offer is set aside.
    const eligible = await settled(conversation({ waypointOffer: savedOffer("change") }), reply({ ...answer, waypointOffer: revisitOffer }));
    expect(eligible.sent.p_waypoint_offer_response).toEqual(answer.waypointOfferResponse);
    expect(eligible.sent).not.toHaveProperty("p_waypoint_offer");
    // Drafts are unchanged by this rule: a forming Waypoint marked not eligible still has its typed answer passed on.
    const draft = { ...withDraft(conversation()).waypointDraft!, typedAnswerEligible: false };
    const typedDraft = await settled({ ...conversation(), waypointDraft: draft }, reply({ waypointResponse: { draftId: DRAFT, response: "right" } }));
    expect(typedDraft.sent.p_waypoint_response).toEqual({ draftId: DRAFT, response: "right" });
  });
  it("never puts a stored offer result on a Send, a read, another command or a refused offer answer", async () => {
    const waiting = conversation({ waypointOffer: savedOffer("change") });
    const sent = await settled(waiting, reply({ waypointOfferResponse: { offerId: OFFER, response: "right" } }));
    expect(sent.result.result.ok).toBe(true);
    expect(sent.result).not.toHaveProperty("waypointOfferResult");
    const reading = fixture(); reading.setCurrent(waiting);
    expect(await readExplorerPrivateConversation(reading.dependencies)).not.toHaveProperty("waypointOfferResult");
    const drafted = withDraft(conversation());
    const other = fixture(); other.setCurrent(drafted);
    const draftAnswer = await commandExplorerPrivateConversation({ command: { kind: "respond_waypoint_draft", draftId: DRAFT, response: "close",
      operationId: ID.operation, expectedRevision: 0 }, dependencies: { ...other.dependencies, repository: { ...other.dependencies.repository,
      respondWaypointDraft: async () => ({ outcome: "ok", conversation_state: drafted }) } } });
    expect(draftAnswer.result.ok).toBe(true);
    expect(draftAnswer).not.toHaveProperty("waypointOfferResult");
    for (const outcome of ["stale_revision", "operation_conflict", "unavailable"]) {
      const refused = fixture(); refused.setCurrent(waiting);
      const result = await commandExplorerPrivateConversation({ command: { kind: "respond_waypoint_offer", offerId: OFFER, response: "right",
        operationId: ID.operation, expectedRevision: 0 }, dependencies: { ...refused.dependencies, repository: { ...refused.dependencies.repository,
        respondWaypointOffer: async () => ({ outcome, conversation_state: null, operation_result: null }) } } });
      expect(result.result.ok).toBe(false);
      expect(result).not.toHaveProperty("waypointOfferResult");
    }
  });
  describe("the respond_waypoint_offer command", () => {
    const command = (response: "right" | "close" | "not_it" = "right") =>
      ({ kind: "respond_waypoint_offer" as const, offerId: OFFER, response, operationId: ID.operation, expectedRevision: 0 });
    const stored = (kind: "reached" | "change" | "revisit", response: "right" | "close" | "not_it", overrides: Record<string, unknown> = {}) => ({
      offerId: OFFER, kind, waypointId: WAYPOINT, suggestionMessageId: ID.intake, response, typed: false,
      outcome: response === "right" ? "confirmed" : response === "not_it" ? "declined" : "kept_open",
      resultWaypointId: response === "right" ? (kind === "reached" ? WAYPOINT : SUCCESSOR) : null, ...overrides });
    const reachedTarget = { ...target, status: "reached" as const, reachedEvidence: "We ate together twice.", reachedAt: "2026-11-16T09:10:00Z" };
    const successor = (reason: "revision" | "revisit" = "revision", predecessorWaypointId = WAYPOINT) => ({ ...target, id: SUCCESSOR,
      createdAt: "2026-11-16T09:10:00Z", title: offered.title, destination: offered.destination,
      lifecycle: { predecessorWaypointId, creationReason: reason, clarifications: [{ component: "destination" as const,
        questionKey: "waypoint.destination.offer.v1" as const, answer: offered.destination, recordedAt: "2026-11-16T09:10:00Z" }] } });
    // The state the database returns after the answer, by kind and answer.
    const after = (kind: "reached" | "change" | "revisit", response: "right" | "close" | "not_it"): ExplorerConversationState => conversation({ revision: 1,
      waypoints: response !== "right" ? [target] : kind === "reached" ? [reachedTarget] : [successor(kind === "change" ? "revision" : "revisit")],
      waypointOffer: savedOffer(kind, response === "right" ? { status: "confirmed", typedAnswerEligible: false, targetCurrent: false,
        resultWaypointId: kind === "reached" ? WAYPOINT : SUCCESSOR } : response === "not_it" ? { status: "declined", typedAnswerEligible: false }
        : { typedAnswerEligible: false }) });
    function run(f: ReturnType<typeof fixture>, port: OfferPort | undefined, input: unknown = command()) {
      return commandExplorerPrivateConversation({ command: input, dependencies: { ...f.dependencies,
        repository: { ...f.dependencies.repository, ...(port === undefined ? {} : { respondWaypointOffer: port }) } } });
    }
    const noSendWork = (f: ReturnType<typeof fixture>) => {
      for (const port of [f.generate, f.ensure, f.observe, f.prepare, f.settle, f.resolve, f.mutate, f.pause]) expect(port).not.toHaveBeenCalled();
    };

    it.each([["change", "right"], ["change", "close"], ["change", "not_it"], ["revisit", "right"], ["revisit", "close"],
      ["revisit", "not_it"], ["reached", "right"], ["reached", "not_it"]] as const)(
      "routes a %s offer's %s only to the eight-argument offer port and verifies its stored result", async (kind, response) => {
        const f = fixture(); f.setCurrent(conversation({ waypointOffer: savedOffer(kind) }));
        const port = vi.fn<OfferPort>(async () => ({ outcome: "ok", conversation_state: after(kind, response), operation_result: stored(kind, response) }));
        const result = await run(f, port, command(response));
        // The verified stored result leaves the composition with the state, for this command only.
        expect(result).toEqual({ result: expect.objectContaining({ ok: true }), assistance: null,
          waypointOfferResult: stored(kind, response) });
        expect(Object.keys(result).sort()).toEqual(["assistance", "result", "waypointOfferResult"]);
        expect(result.waypointOfferResult?.suggestionMessageId).toBe(ID.intake);
        expect(Object.isFrozen(result.waypointOfferResult)).toBe(true);
        if (!result.result.ok) throw new Error("synthetic_result_missing");
        expect(result.result.state.revision).toBe(1);
        expect(result.result.state.waypointOffer?.status).toBe(response === "right" ? "confirmed" : response === "not_it" ? "declined" : "proposed");
        expect(result.result.state.compassSuggestionReplies).toBe("available");
        expect(port).toHaveBeenCalledExactlyOnceWith({ p_actor_user_account_id: ID.actor, p_user_session_id: ID.app,
          p_conversation_id: ID.conversation, p_operation_id: ID.operation, p_expected_revision: 0,
          p_command_fingerprint: explorerConversationCommandFingerprint(command(response)), p_offer_id: OFFER, p_response: response });
        expect(f.read).toHaveBeenCalledExactlyOnceWith(ACTOR, { operationId: ID.operation,
          fingerprint: explorerConversationCommandFingerprint(command(response)) });
        noSendWork(f);
      });
    it("refuses a command that is not exactly the closed shape before any port", async () => {
      for (const input of [{ ...command(), response: "confirm" }, { ...command(), title: "Browser wording" }, { ...command(), offerId: "not-an-id" },
        { kind: "respond_waypoint_offer", draftId: OFFER, response: "right", operationId: ID.operation, expectedRevision: 0 }]) {
        const f = fixture(); const port = vi.fn<OfferPort>();
        expect((await run(f, port, input)).result).toEqual({ ok: false, state: null, error: "denied" });
        expect(port).not.toHaveBeenCalled(); expect(f.read).not.toHaveBeenCalled();
      }
    });
    it.each(["unknown", "restricted", "adult", "pending", "absent", "no_conversation"] as const)(
      "retains the %s gate before a first answer", async reason => {
        const f = fixture(); f.setCurrent(reason === "no_conversation" ? state(null) : { ...conversation({ waypointOffer: savedOffer() }), pendingTurn: reason === "pending" });
        if (reason === "unknown") f.setPolicy({ known: false });
        if (reason === "restricted") f.setPolicy({ ...POLICY, restrictedLevel: 3 });
        if (reason === "adult") f.setPolicy({ ...POLICY, adultReflectionStopped: true });
        const port = vi.fn<OfferPort>();
        const result = await run(f, reason === "absent" ? undefined : port);
        expect(result.result).toEqual({ ok: false, state: null, error: reason === "pending" ? "refresh_required" : "denied" });
        expect(port).not.toHaveBeenCalled(); noSendWork(f);
      });
    it.each([["stale_revision", "refresh_required"], ["operation_conflict", "refresh_required"], ["unavailable", "unavailable"],
      ["denied", "denied"]] as const)("maps %s as the draft command does", async (outcome, error) => {
      const f = fixture(); f.setCurrent(conversation({ waypointOffer: savedOffer() }));
      const result = await run(f, async () => ({ outcome, conversation_state: null, operation_result: null }));
      expect(result.result).toEqual({ ok: false, state: null, error });
      noSendWork(f);
    });
    it("fails closed when the port throws, without a second attempt", async () => {
      const f = fixture(); f.setCurrent(conversation({ waypointOffer: savedOffer() }));
      const port = vi.fn<OfferPort>(async () => { throw new Error("synthetic_port_failure"); });
      expect((await run(f, port)).result).toEqual({ ok: false, state: null, error: "unavailable" });
      expect(port).toHaveBeenCalledOnce();
    });
    it.each([
      ["no stored result", "change", "right", undefined],
      ["a result for another offer", "change", "right", { offerId: NEWER }],
      ["a result for another answer", "change", "right", { response: "not_it", outcome: "declined", resultWaypointId: null }],
      ["a typed answer's result", "change", "right", { typed: true }],
      ["an outcome that does not fit the answer", "change", "right", { outcome: "declined" }],
      ["a confirmed result without a Waypoint", "change", "right", { resultWaypointId: null }],
      ["a declined result naming a Waypoint", "change", "not_it", { resultWaypointId: SUCCESSOR }],
      ["a Reached result naming another Waypoint", "reached", "right", { resultWaypointId: SUCCESSOR }],
      ["a malformed result", "change", "close", { extra: true }],
    ] as const)("does not claim an answer from %s", async (_name, kind, response, damage) => {
      const f = fixture(); f.setCurrent(conversation({ waypointOffer: savedOffer(kind) }));
      const port = vi.fn<OfferPort>(async () => ({ outcome: "ok", conversation_state: after(kind, response),
        operation_result: damage === undefined ? null : stored(kind, response, damage) }));
      expect((await run(f, port, command(response))).result).toEqual({ ok: false, state: null, error: "unavailable" });
      expect(port).toHaveBeenCalledOnce(); noSendWork(f);
    });
    it("carries no stored result when verification fails", async () => {
      const f = fixture(); f.setCurrent(conversation({ waypointOffer: savedOffer("change") }));
      const result = await run(f, async () => ({ outcome: "ok", conversation_state: after("change", "right"),
        operation_result: stored("change", "right", { offerId: NEWER }) }));
      expect(result).toEqual({ result: { ok: false, state: null, error: "unavailable" }, assistance: null });
      expect(result).not.toHaveProperty("waypointOfferResult");
    });
    it("does not claim a confirmation that the returned state contradicts, or a state of another conversation", async () => {
      const contradictions: readonly [("reached" | "change" | "revisit"), ExplorerConversationState][] = [
        ["reached", { ...after("reached", "right"), waypoints: [target] }],
        ["change", { ...after("change", "right"), waypoints: [successor("revisit")] }],
        ["revisit", { ...after("revisit", "right"), waypoints: [successor("revision")] }],
        ["change", { ...after("change", "right"), waypoints: [successor("revision", NEWER)] }],
        ["change", { ...after("change", "right"), waypoints: [{ ...target, id: SUCCESSOR }] }],
        ["change", { ...after("change", "right"), conversationId: ID.version }],
      ];
      for (const [kind, returned] of contradictions) {
        const f = fixture(); f.setCurrent(conversation({ waypointOffer: savedOffer(kind) }));
        const port = vi.fn<OfferPort>(async () => ({ outcome: "ok", conversation_state: returned, operation_result: stored(kind, "right") }));
        expect((await run(f, port)).result).toEqual({ ok: false, state: null, error: "unavailable" });
        expect(port).toHaveBeenCalledOnce();
      }
    });
    it("binds the operation, revision and kind into the command fingerprint that the read and the port both receive", async () => {
      const first = explorerConversationCommandFingerprint(command("right"));
      expect(first).toBe(createHash("sha256").update(JSON.stringify([
        "explorer-conversation.v1", "respond_waypoint_offer", ID.operation, 0, OFFER, "right"])).digest("hex").toUpperCase());
      expect(first).not.toBe(explorerConversationCommandFingerprint(command("close")));
      expect(first).not.toBe(explorerConversationCommandFingerprint(command("not_it")));
      expect(first).not.toBe(explorerConversationCommandFingerprint({ ...command("right"), offerId: NEWER }));
      expect(first).not.toBe(explorerConversationCommandFingerprint({ ...command("right"), expectedRevision: 1 }));
      expect(first).not.toBe(explorerConversationCommandFingerprint({ ...command("right"), operationId: ID.version }));
      expect(first).not.toBe(explorerConversationCommandFingerprint({ kind: "respond_waypoint_draft", draftId: OFFER, response: "right",
        operationId: ID.operation, expectedRevision: 0 }));
    });

    describe("exact replay through the real composition path", () => {
      const replayRead = (f: ReturnType<typeof fixture>, current: ExplorerConversationState, policy: Record<string, unknown> = POLICY) =>
        f.read.mockResolvedValue({ outcome: "exact_replay", conversation_state: current,
          authority_context: { explorerId: ID.explorer, authorizationVersion: "AV3:" + SHA }, policy_state: policy });
      const expectReplayCall = (port: OfferPort, response: "right" | "close" | "not_it") =>
        expect(port).toHaveBeenCalledExactlyOnceWith({ p_actor_user_account_id: ID.actor, p_user_session_id: ID.app,
          p_conversation_id: ID.conversation, p_operation_id: ID.operation, p_expected_revision: 0,
          p_command_fingerprint: explorerConversationCommandFingerprint(command(response)), p_offer_id: OFFER, p_response: response });

      it("returns the original result after a newer offer replaced the answered one", async () => {
        // The answered offer was turned down; a newer offer of another kind now waits under a later reply.
        const current = conversation({ revision: 5, messages: [...conversation().messages,
          { id: LATER_REPLY, role: "virtualGuide", body: "A later saved reply.", createdAt: "2026-11-16T09:20:00Z" }],
          waypointOffer: savedOffer("revisit", { id: NEWER, suggestionMessageId: LATER_REPLY }) });
        const f = fixture(); replayRead(f, current);
        const port = vi.fn<OfferPort>(async () => ({ outcome: "exact_replay", conversation_state: current, operation_result: stored("change", "not_it") }));
        const result = await run(f, port, command("not_it"));
        expect(result.result.ok).toBe(true);
        if (!result.result.ok) throw new Error("synthetic_result_missing");
        expect(result.result.state.waypointOffer).toMatchObject({ id: NEWER, status: "proposed", kind: "revisit" });
        expect(result.result.state.revision).toBe(5);
        expect(result.waypointOfferResult).toEqual(stored("change", "not_it"));
        expectReplayCall(port, "not_it"); expect(f.read).toHaveBeenCalledOnce(); noSendWork(f);
      });
      it("returns kept_open for a replayed close after refinement and confirmation of the same offer", async () => {
        // Close, then the Virtual Guide refined the offer under a later reply, then the Explorer confirmed it.
        const current = conversation({ revision: 6, messages: [...conversation().messages,
          { id: LATER_REPLY, role: "virtualGuide", body: "A later saved reply.", createdAt: "2026-11-16T09:20:00Z" }],
          waypoints: [successor("revision")],
          waypointOffer: savedOffer("change", { status: "confirmed", resultWaypointId: SUCCESSOR, suggestionMessageId: LATER_REPLY,
            typedAnswerEligible: false, targetCurrent: false }) });
        const f = fixture(); replayRead(f, current);
        const kept = stored("change", "close");
        expect(kept).toMatchObject({ outcome: "kept_open", resultWaypointId: null, suggestionMessageId: ID.intake });
        const port = vi.fn<OfferPort>(async () => ({ outcome: "exact_replay", conversation_state: current, operation_result: kept }));
        const result = await run(f, port, command("close"));
        expect(result.result.ok).toBe(true);
        if (!result.result.ok) throw new Error("synthetic_result_missing");
        // Verification used the stored result, not the offer's current status (confirmed).
        expect(result.result.state.waypointOffer?.status).toBe("confirmed");
        expect(result.waypointOfferResult).toEqual(kept);
        expectReplayCall(port, "close"); noSendWork(f);
      });
      it.each(["right", "close", "not_it"] as const)("returns the stored result of a replayed %s while a Send is pending", async response => {
        const current = { ...after("change", response), pendingTurn: true };
        const f = fixture(); replayRead(f, current);
        const port = vi.fn<OfferPort>(async () => ({ outcome: "exact_replay", conversation_state: current, operation_result: stored("change", response) }));
        const result = await run(f, port, command(response));
        expect(result.result.ok).toBe(true);
        if (!result.result.ok) throw new Error("synthetic_result_missing");
        expect(result.result.state.pendingTurn).toBe(true);
        expectReplayCall(port, response); noSendWork(f);
      });
      it.each(["restricted", "adult", "unknown"] as const)("replays before the policy checks: %s", async reason => {
        const policy = reason === "restricted" ? { ...POLICY, restrictedLevel: 3 } : reason === "adult" ? { ...POLICY, adultReflectionStopped: true } : { known: false };
        const current = after("reached", "right");
        const f = fixture(); replayRead(f, current, policy);
        const port = vi.fn<OfferPort>(async () => ({ outcome: "exact_replay", conversation_state: current, operation_result: stored("reached", "right") }));
        const result = await run(f, port);
        expect(result.result.ok).toBe(true);
        if (!result.result.ok) throw new Error("synthetic_result_missing");
        expect(result.result.state.compassSuggestionReplies).toBe(reason === "restricted" ? "support" : reason === "adult" ? "adult_policy" : "unavailable");
        expectReplayCall(port, "right");
      });
      it("lets a confirmed receipt stand when its result Waypoint is no longer a current version in the state", async () => {
        const later = { ...successor("revision", SUCCESSOR), id: NEWER };
        const current = conversation({ revision: 9, waypoints: [later],
          waypointOffer: savedOffer("change", { status: "confirmed", resultWaypointId: SUCCESSOR, typedAnswerEligible: false, targetCurrent: false }) });
        const f = fixture(); replayRead(f, current);
        const port = vi.fn<OfferPort>(async () => ({ outcome: "exact_replay", conversation_state: current, operation_result: stored("change", "right") }));
        expect((await run(f, port)).result.ok).toBe(true);
      });
      it("still verifies a replayed result and never falls back to the generic replay return", async () => {
        const current = after("change", "right");
        for (const operation_result of [null, stored("change", "right", { offerId: NEWER }), stored("change", "not_it"), stored("change", "right", { typed: true })]) {
          const f = fixture(); replayRead(f, current);
          const port = vi.fn<OfferPort>(async () => ({ outcome: "exact_replay", conversation_state: current, operation_result }));
          expect((await run(f, port)).result).toEqual({ ok: false, state: null, error: "unavailable" });
          expect(port).toHaveBeenCalledOnce();
        }
        const contradicted = fixture(); replayRead(contradicted, current);
        expect((await run(contradicted, async () => ({ outcome: "exact_replay", conversation_state: { ...current, waypoints: [successor("revisit")] },
          operation_result: stored("change", "right") }))).result).toEqual({ ok: false, state: null, error: "unavailable" });
        const conflict = fixture(); replayRead(conflict, current);
        expect((await run(conflict, async () => ({ outcome: "operation_conflict" }))).result).toEqual({ ok: false, state: null, error: "refresh_required" });
        const absent = fixture(); replayRead(absent, current);
        expect((await run(absent, undefined)).result).toEqual({ ok: false, state: null, error: "denied" });
        const unresolved = fixture(); replayRead(unresolved, state(null)); const never = vi.fn<OfferPort>();
        expect((await run(unresolved, never)).result).toEqual({ ok: false, state: null, error: "denied" });
        expect(never).not.toHaveBeenCalled();
      });
      it("leaves every other command's replay on the generic path, without the offer port", async () => {
        const current = withDraft(conversation({ waypointOffer: savedOffer() }));
        const others: readonly unknown[] = [
          { kind: "respond_waypoint_draft", draftId: DRAFT, response: "close", operationId: ID.operation, expectedRevision: 0 },
          { kind: "set_attention", itemId: ID.pack, operationId: ID.operation, expectedRevision: 0 },
          { kind: "release_waypoint", waypointId: WAYPOINT, operationId: ID.operation, expectedRevision: 0 },
          { kind: "revise_waypoint", waypointId: WAYPOINT, answers: [{ component: "destination", answer: "A slow breakfast" }], operationId: ID.operation, expectedRevision: 0 },
          { kind: "confirm_reached", waypointId: WAYPOINT, evidence: "We ate together twice.", operationId: ID.operation, expectedRevision: 0 },
        ];
        for (const input of others) {
          const f = fixture(); replayRead(f, current);
          const port = vi.fn<OfferPort>(); const respondWaypointDraft = vi.fn(); const waypointRevision = vi.fn(); const release = vi.fn();
          const result = await commandExplorerPrivateConversation({ command: input, dependencies: { ...f.dependencies,
            repository: { ...f.dependencies.repository, respondWaypointOffer: port, respondWaypointDraft, waypointRevision, release } } });
          expect(result).toEqual({ result: expect.objectContaining({ ok: true }), assistance: null });
          for (const unused of [port, respondWaypointDraft, waypointRevision, release, f.mutate]) expect(unused).not.toHaveBeenCalled();
          expect(f.read).toHaveBeenCalledOnce(); noSendWork(f);
        }
      });
    });
  });
});
