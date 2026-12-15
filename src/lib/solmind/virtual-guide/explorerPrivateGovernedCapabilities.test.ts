import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createExplorerPrivateGovernedCapabilities } from "./explorerPrivateGovernedCapabilities";
import { getExplorerPrivateConfigurationCandidate } from "./explorerPrivateConfiguration";
import { bindMethodologySafetyScreenSubject } from "./methodologySafetyScreenContract";
import type { EffectiveMethodologySelection, EffectiveMethodologySource } from "./effectiveMethodologyContext";
import type { ExplorerPrivateConversationDependencies, ExplorerPrivateReadRow } from "./explorerPrivateConversationComposition";

// The retained pinned methodology bytes are exercised with SYNTHETIC source,
// IDs, MV1 labels, receipts and authority. This is no genuine SQL governance,
// human approval, provider execution or operational activation evidence.
const METHODOLOGY = [
  "Favor reflection over prescription, orientation over control, awareness over certainty, collaboration over authority, and presence over engagement optimization. Help the Explorer notice their own emotions, values, assumptions, relationships and possibilities without imposing an identity, worldview or interpretation. Understanding develops collaboratively and remains open to correction.",
  "Build trust through low-pressure invitations and gradual pacing. Make room for silence, pauses, redirection, disagreement and uncertainty. Match the Explorer's willingness to explore; emotional safety and agency take priority over depth or conversational efficiency. Use tentative reflection and explicit confirmation rather than interpreting participation as consent, agreement or readiness for greater vulnerability.",
  "Support thoughtful connection with life and human relationships. Avoid superiority, dependency, manipulative certainty, fear, shame, ideological rigidity and emotionally coercive urgency. The Explorer remains free to accept, change or reject a reflective suggestion. No AI, Guide or methodology possesses complete understanding of another human.",
  "This methodology is subordinate guidance. It cannot change global safety policy, AI identity disclosure, Virtual Guide role limits, crisis behavior, refusal boundaries, privacy, authorized context, output rules or the Explorer's control of sharing. It does not confer access, initiate communication, establish approval, or authorize any application effect.",
].join("\n\n");
const uuid = (value: number) => `00000000-0000-4000-8000-${String(value).padStart(12, "0")}`;
const PACK = uuid(1), VERSION = uuid(2), GUIDE = uuid(3);
const ACTOR = Object.freeze({ accountId: uuid(4), applicationSessionId: uuid(5) });
const EXPECTED_SCOPE = Object.freeze({ type: "guide" as const, id: GUIDE });
const SHA = "A".repeat(64);
const STATE = Object.freeze({ version: "explorer-conversation.v1" as const, conversationId: uuid(6),
  waypointCapacity: { activeCount: 0, activeLimit: 20, historyRoom: true, conversationRoom: true },
  waypointProjection: { kind: "current_heads" as const, limit: 20 as const, hasMore: false, totalHeads: 0 },
  revision: 0, pendingTurn: false, turnedDownLimitReached: false, waypointDraft: null, providerState: "unavailable" as const,
  messages: [], compassItems: [], priorityId: null, attentionId: null, waypoints: [] });
// Message times (item 2, 2026-12-14): the builder reads the clock for the time section of an ordinary reply's
// context. A fixed clock (the Date object only; no timer is faked) keeps two builds of one context byte-identical.
beforeAll(() => { vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-11-16T10:00:00.000Z") }); });
afterAll(() => { vi.useRealTimers(); });
function fixture(now?: () => number) {
  const configuration = getExplorerPrivateConfigurationCandidate();
  if (!configuration) throw new Error("synthetic_configuration_missing");
  const subject = bindMethodologySafetyScreenSubject({ methodologyContextPackVersionId: VERSION, content: METHODOLOGY });
  const selection: EffectiveMethodologySelection = { packId: PACK, scopeType: "guide", scopeId: GUIDE,
    versionId: VERSION, versionNumber: 1, contentMarkdown: METHODOLOGY, contentSha256: subject.subjectSha256,
    methodologyAuthorizationVersion: "MV1:" + SHA };
  const source = { read: vi.fn<EffectiveMethodologySource["read"]>(async () => selection) };
  const authority = { compassEvidence: [], accountId: ACTOR.accountId, applicationSessionId: ACTOR.applicationSessionId,
    explorerId: uuid(7), relationshipId: uuid(8), guideId: GUIDE, practiceId: uuid(9), organizationId: uuid(10),
    applicationSessionExpiresAt: "2100-01-01T00:00:00.000Z", relationshipStatus: "active", onboardingStatus: "active",
    adultAffirmation: true, authorizationVersion: "AV3:" + SHA,
    onboarding: { responseId: uuid(11), answers: {
      supportNow: "Synthetic wish for a quieter morning.", usefulOutcome: "Synthetic reflective next step.",
      supportStyle: "Synthetic gentle pacing.", guideContext: "Synthetic preference to start with my words.",
      communicationPreference: "Synthetic brief replies.", doNotEmphasize: "Synthetic avoidance of productivity framing.",
    } }, requiredConsentDocumentIds: [uuid(12)] };
  const row: ExplorerPrivateReadRow = { outcome: "ok", conversation_state: STATE, authority_context: authority };
  const read = vi.fn(async () => row);
  const write = vi.fn(async () => { throw new Error("unexpected_synthetic_mutation"); });
  const repository = { read, ensure: write, observe: write, prepare: write, settle: write, pause: write, mutate: write };
  const provider = { generate: vi.fn(async () => "Synthetic never-requested model response.") };
  const renderer: NonNullable<ExplorerPrivateConversationDependencies["renderer"]> = {
    verificationReceiptSha256: "B".repeat(64), failureAssistance: { support: "Synthetic support.", adultPolicy: "Synthetic adult boundary.",
      supportAndAdultPolicy: "Synthetic support and boundary.", temporarilyUnavailable: "Synthetic unavailable." },
    render: vi.fn(async () => ({ kind: "urgent" as const, body: "Synthetic trusted rendering.",
      trustedResponseVersion: configuration.trustedResponses.version, resourcePolicyVersion: "synthetic-resources.v1" })),
    pauseNotice: vi.fn(() => "Synthetic pause notice."),
  };
  const operationalSignal = { verificationReceiptSha256: "C".repeat(64), emit: vi.fn(async () => undefined) };
  const input = { repository, methodologySource: source, packId: PACK, expectedScope: EXPECTED_SCOPE, configuration,
    acceptanceReceiptSha256: "D".repeat(64), sourceVerificationReceiptSha256: "E".repeat(64),
    resourceVerificationReceiptSha256: "F".repeat(64), modelPolicyVersion: "synthetic-model.v1", modelName: "gpt-5.6-luna",
    resourcePolicyVersion: "synthetic-resources.v1", provider, renderer, operationalSignal,
    ...(now === undefined ? {} : { now }) };
  const capabilities = createExplorerPrivateGovernedCapabilities(input);
  return { input, capabilities, configuration, selection, source, authority, row, read, write, provider, renderer, operationalSignal };
}

describe("explicit private governed capability composition with synthetic provenance", () => {
  // Message times (item 2): the clock supplied to the factory reaches the governed builder through the actual
  // wiring, and the time section it produces passes the adapter's pinned-text check.
  it("message times: passes the supplied clock through to the time section of an ordinary reply", async () => {
    const f = fixture(() => Date.parse("2026-11-04T09:40:00.500Z"));
    const readiness = await f.capabilities.resolveOperationalReadiness(ACTOR, f.row);
    if (!readiness) throw new Error("synthetic_readiness_missing");
    const history = { ...STATE, messages: [
      { id: uuid(50), role: "explorer" as const, body: "Synthetic saved message.", createdAt: "2026-11-04T09:00:00.123456+00:00" },
      { id: uuid(53), role: "virtualGuide" as const, body: "Synthetic saved reply.", createdAt: "2026-11-04T09:10:00.000Z" }] };
    const ids = { conversationId: STATE.conversationId, logicalOperationId: uuid(40), messageId: uuid(41),
      snapshotId: uuid(42), invocationId: uuid(43), replyId: uuid(44) };
    const command = { kind: "send" as const, operationId: uuid(45), expectedRevision: 0, body: "Hello", utcOffsetMinutes: -360 };
    const ordinary = await f.capabilities.buildContext({ actor: ACTOR, row: f.row, state: history, command, ids, readiness,
      mode: "classification_and_reply", signal: new AbortController().signal });
    expect((JSON.parse(ordinary.request.authorizedContext) as { timeContext: unknown }).timeContext).toEqual({
      version: "explorer-time-context.v1",
      messages: [{ order: 0, sentAt: "2026-11-04T09:00:00Z" }, { order: 1, sentAt: "2026-11-04T09:10:00Z" }],
      immediate: { sentAt: "2026-11-04T09:40:00Z" }, backAfterThirtyMinutes: true, setDown: [] });
    expect(ordinary.request.authorizedContext).not.toContain("-360");
    const reduced = await f.capabilities.buildContext({ actor: ACTOR, row: f.row, state: history, command, ids, readiness,
      mode: "classification_only", signal: new AbortController().signal });
    expect(reduced.request.authorizedContext).not.toContain("timeContext");
    expect(reduced.request.authorizedContext).not.toContain("sentAt");
  });
  it("creates only five explicit ports and resolves actual selected identities rather than inventing a pack/version", async () => {
    const f = fixture();
    expect(f.source.read).not.toHaveBeenCalled();
    expect(Object.keys(f.capabilities).sort()).toEqual(["buildContext", "operationalSignal", "provider", "renderer", "resolveOperationalReadiness"]);
    expect(Object.isFrozen(f.capabilities)).toBe(true);
    const ready = await f.capabilities.resolveOperationalReadiness(ACTOR, f.row);
    expect(f.selection.contentSha256).toBe(f.configuration.methodologySubjectSha256);
    expect(ready?.methodology).toEqual({ packId: PACK, versionId: VERSION,
      contentSha256: f.selection.contentSha256, authorizationVersion: f.selection.methodologyAuthorizationVersion });
    expect(ready?.configurationFingerprint).toMatch(/^[0-9A-F]{64}$/);
    expect(f.source.read).toHaveBeenCalledExactlyOnceWith({ actor: ACTOR, packId: PACK, expectedScope: EXPECTED_SCOPE });
    expect(f.capabilities.provider.generate).toBe(f.provider.generate); expect(f.capabilities.renderer.render).toBe(f.renderer.render);
    expect(f.capabilities.renderer.pauseNotice).toBe(f.renderer.pauseNotice);
    expect(Object.keys(f.capabilities.renderer).sort()).toEqual(["failureAssistance", "pauseNotice", "render", "verificationReceiptSha256"]);
    expect(f.capabilities.operationalSignal.emit).toBe(f.operationalSignal.emit);
    expect(f.read).not.toHaveBeenCalled(); expect(f.write).not.toHaveBeenCalled(); expect(f.provider.generate).not.toHaveBeenCalled();
  });

  it("requeries on each readiness request and binds the newly selected version and MV1", async () => {
    const f = fixture(); const first = await f.capabilities.resolveOperationalReadiness(ACTOR, f.row);
    const changed = { ...f.selection, versionId: uuid(20), versionNumber: 2, methodologyAuthorizationVersion: "MV1:" + "1".repeat(64) };
    f.source.read.mockResolvedValueOnce(changed);
    const second = await f.capabilities.resolveOperationalReadiness(ACTOR, f.row);
    expect(first?.methodology.versionId).toBe(VERSION); expect(second?.methodology.versionId).toBe(changed.versionId);
    expect(second?.methodology.authorizationVersion).toBe(changed.methodologyAuthorizationVersion);
    expect(f.source.read).toHaveBeenCalledTimes(2);
    expect(Object.isFrozen(second)).toBe(true); expect(Object.isFrozen(second?.methodology)).toBe(true);
    expect(f.provider.generate).not.toHaveBeenCalled(); expect(f.write).not.toHaveBeenCalled();
  });

  it("pins supplied receipt values and port functions despite later caller mutation", async () => {
    const f = fixture(); const first = await f.capabilities.resolveOperationalReadiness(ACTOR, f.row);
    const originalGenerate = f.provider.generate; const originalEmit = f.operationalSignal.emit;
    f.operationalSignal.verificationReceiptSha256 = "7".repeat(64);
    f.operationalSignal.emit = vi.fn(async () => undefined);
    f.provider.generate = vi.fn(async () => "Changed synthetic provider.");
    const second = await f.capabilities.resolveOperationalReadiness(ACTOR, f.row);
    expect(second?.configurationFingerprint).toBe(first?.configurationFingerprint);
    expect(second?.signalVerificationReceiptSha256).toBe("C".repeat(64));
    expect(f.capabilities.operationalSignal.verificationReceiptSha256).toBe("C".repeat(64));
    expect(f.capabilities.operationalSignal.emit).toBe(originalEmit);
    expect(f.capabilities.provider.generate).toBe(originalGenerate);
  });

  it.each(["different-content", "wrong-scope", "source-failure"] as const)("holds readiness on %s without provider or mutation", async condition => {
    const f = fixture();
    if (condition === "different-content") {
      const content = "Different explicitly synthetic methodology bytes.";
      const bound = bindMethodologySafetyScreenSubject({ methodologyContextPackVersionId: VERSION, content });
      f.source.read.mockResolvedValueOnce({ ...f.selection, contentMarkdown: content, contentSha256: bound.subjectSha256 });
    } else if (condition === "wrong-scope") f.source.read.mockResolvedValueOnce({ ...f.selection, scopeId: uuid(30) });
    else f.source.read.mockRejectedValueOnce(new Error("synthetic_private_source_detail"));
    expect(await f.capabilities.resolveOperationalReadiness(ACTOR, f.row)).toBeNull();
    expect(f.source.read).toHaveBeenCalledOnce(); expect(f.provider.generate).not.toHaveBeenCalled(); expect(f.write).not.toHaveBeenCalled();
  });

  it("uses the actual AV3 governed builder and preserves selected methodology/context evidence", async () => {
    const f = fixture(); const readiness = await f.capabilities.resolveOperationalReadiness(ACTOR, f.row);
    if (!readiness) throw new Error("synthetic_readiness_missing");
    const ids = { conversationId: STATE.conversationId, logicalOperationId: uuid(40), messageId: uuid(41),
      snapshotId: uuid(42), invocationId: uuid(43), replyId: uuid(44) };
    const context = await f.capabilities.buildContext({ actor: ACTOR, row: f.row, state: STATE,
      command: { kind: "send", operationId: uuid(45), expectedRevision: 0, body: "One synthetic reflective question." },
      ids, readiness, mode: "classification_and_reply", signal: new AbortController().signal });
    expect(context.request.contractVersion).toBe("explorer-safety-request.v2");
    expect(context.request.invocationId).toBe(ids.invocationId); expect(context.request.explorerId).toBe(f.authority.explorerId);
    expect((JSON.parse(context.request.authorizedContext) as { methodologyContext: { text: string } }).methodologyContext.text).toBe(METHODOLOGY);
    expect(context.evidence.p_authorization_version).toBe("AV3:" + SHA);
    expect(context.evidence.p_context_source_ids).toContain(VERSION);
    expect(f.source.read).toHaveBeenCalledTimes(3); expect(f.read).toHaveBeenCalledOnce();
    expect(f.provider.generate).not.toHaveBeenCalled(); expect(f.write).not.toHaveBeenCalled();
    expect(f.renderer.render).not.toHaveBeenCalled(); expect(f.operationalSignal.emit).not.toHaveBeenCalled();
  });

  // REV249 (2026-11-04): the shipped wiring (actual governed builder plus the actual adapter and its pinned policy
  // text) in classification_only, with a populated saved Compass and Waypoint, so a drift between the adapter's pinned
  // base version and the builder's constant cannot pass unnoticed.
  it("sends crisis-check contexts through the actual wiring without the saved Compass and Waypoint section", async () => {
    const f = fixture(); const readiness = await f.capabilities.resolveOperationalReadiness(ACTOR, f.row);
    if (!readiness) throw new Error("synthetic_readiness_missing");
    const source = uuid(50); const point = uuid(51); const waypoint = uuid(52);
    const populated = { ...STATE,
      waypointCapacity: { activeCount: 1, activeLimit: 20, historyRoom: true, conversationRoom: true },
      waypointProjection: { kind: "current_heads" as const, limit: 20 as const, hasMore: false, totalHeads: 1 },
      messages: [{ id: source, role: "explorer" as const, body: "Synthetic saved message.", createdAt: "2026-11-04T09:00:00.000Z" }],
      compassItems: [{ id: point, sourceMessageId: source, label: "Synthetic point", anchor: null, emphasis: null, mergedIntoItemId: null }],
      priorityId: null, attentionId: point,
      waypoints: [{ id: waypoint, isCurrent: true, createdAt: "2026-11-04T09:00:00.000Z", sourceMessageId: source, title: "Synthetic destination", destination: "Synthetic destination", meaning: "Synthetic meaning",
        arrivalSignal: "Synthetic arrival", status: "chosen" as const, reachedEvidence: null, reachedAt: null }] };
    const ids = { conversationId: STATE.conversationId, logicalOperationId: uuid(40), messageId: uuid(41),
      snapshotId: uuid(42), invocationId: uuid(43), replyId: uuid(44) };
    const command = { kind: "send" as const, operationId: uuid(45), expectedRevision: 0, body: "One synthetic reflective question." };
    const reduced = await f.capabilities.buildContext({ actor: ACTOR, row: f.row, state: populated, command, ids, readiness,
      mode: "classification_only", signal: new AbortController().signal });
    const parsed = JSON.parse(reduced.request.authorizedContext) as { contractVersion: string };
    expect(parsed.contractVersion).toBe("wi007-v0.1+onboarding-fields-v2");
    expect(Object.hasOwn(parsed, "compassContext")).toBe(false);
    expect(reduced.request.authorizedContext).not.toContain(point);
    expect(reduced.request.authorizedContext).not.toContain(waypoint);
    expect(reduced.request.authorizedContext).not.toContain("Synthetic point");
    expect(reduced.evidence.p_context_source_ids).not.toContain(point);
    expect(reduced.evidence.p_context_source_ids).not.toContain(waypoint);
    const ordinary = await f.capabilities.buildContext({ actor: ACTOR, row: f.row, state: populated, command, ids, readiness,
      mode: "classification_and_reply", signal: new AbortController().signal });
    const full = JSON.parse(ordinary.request.authorizedContext) as { contractVersion: string };
    expect(full.contractVersion).toBe("wi007-v0.1+onboarding-fields-v2+compass-v9+time-v1");
    expect(Object.hasOwn(full, "compassContext")).toBe(true);
    // Message times (item 2): an ordinary reply carries the time section; the crisis-check context above does not.
    expect(Object.hasOwn(full, "timeContext")).toBe(true);
    expect(Object.hasOwn(parsed, "timeContext")).toBe(false);
    expect(ordinary.evidence.p_context_source_ids).toContain(point);
    expect(f.provider.generate).not.toHaveBeenCalled(); expect(f.write).not.toHaveBeenCalled();
  });

  it("rejects predecessor AV2 authority through the actual builder rather than widening its contract", async () => {
    const f = fixture(); const readiness = await f.capabilities.resolveOperationalReadiness(ACTOR, f.row);
    if (!readiness) throw new Error("synthetic_readiness_missing");
    await expect(f.capabilities.buildContext({ actor: ACTOR,
      row: { ...f.row, authority_context: { ...f.authority, authorizationVersion: "AV2:" + SHA } }, state: STATE,
      command: { kind: "send", operationId: uuid(45), expectedRevision: 0, body: "Synthetic held question." },
      ids: { conversationId: STATE.conversationId, logicalOperationId: uuid(40), messageId: uuid(41), snapshotId: uuid(42), invocationId: uuid(43), replyId: uuid(44) },
      readiness, mode: "classification_and_reply" })).rejects.toThrow();
    expect(f.source.read).toHaveBeenCalledOnce(); expect(f.read).not.toHaveBeenCalled();
    expect(f.provider.generate).not.toHaveBeenCalled(); expect(f.write).not.toHaveBeenCalled();
  });

  it("requires a shaped acceptance binding and changes its fingerprint when that binding changes", async () => {
    const f = fixture();
    expect(() => createExplorerPrivateGovernedCapabilities({ ...f.input, acceptanceReceiptSha256: "not-an-acceptance-receipt" }))
      .toThrow("explorer_private_governed_capabilities_unavailable");
    const other = createExplorerPrivateGovernedCapabilities({ ...f.input, acceptanceReceiptSha256: "9".repeat(64) });
    const first = await f.capabilities.resolveOperationalReadiness(ACTOR, f.row);
    const second = await other.resolveOperationalReadiness(ACTOR, f.row);
    expect(first?.configurationFingerprint).not.toBe(second?.configurationFingerprint);
    const selected = createExplorerPrivateGovernedCapabilities({ ...f.input, modelName: "synthetic-compatible-model" });
    const third = await selected.resolveOperationalReadiness(ACTOR, f.row);
    expect(third?.configurationFingerprint).toMatch(/^[A-F0-9]{64}$/);
    expect(third?.configurationFingerprint).not.toBe(first?.configurationFingerprint);
    // A changed synthetic label is a changed binding, never proof of real acceptance.
    expect(f.provider.generate).not.toHaveBeenCalled(); expect(f.write).not.toHaveBeenCalled();
  });
});

// Offers build step 2: the complete context, with the real candidate texts and a waiting offer, through the shipped
// wiring (the actual governed builder, the actual assembler and the adapter's pinned-text check) in both modes.
describe("offers build step 2: admission of the complete context with the real candidate texts", () => {
  it("admits the context in classification_and_reply and in classification_only", async () => {
    const f = fixture(); const readiness = await f.capabilities.resolveOperationalReadiness(ACTOR, f.row);
    if (!readiness) throw new Error("synthetic_readiness_missing");
    const source = uuid(50); const reply = uuid(53); const waypoint = uuid(52); const offer = uuid(54);
    const populated = { ...STATE,
      waypointCapacity: { activeCount: 1, activeLimit: 20, historyRoom: true, conversationRoom: true },
      waypointProjection: { kind: "current_heads" as const, limit: 20 as const, hasMore: false, totalHeads: 1 },
      messages: [{ id: source, role: "explorer" as const, body: "Synthetic saved message.", createdAt: "2026-11-16T09:00:00.000Z" },
        { id: reply, role: "virtualGuide" as const, body: "Synthetic saved reply.", createdAt: "2026-11-16T09:00:01.000Z" }],
      waypoints: [{ id: waypoint, isCurrent: true, createdAt: "2026-11-16T09:00:00.000Z", sourceMessageId: source, title: "Synthetic title",
        destination: "Synthetic destination", meaning: "Synthetic meaning", arrivalSignal: "Synthetic arrival", status: "chosen" as const,
        reachedEvidence: null, reachedAt: null }],
      waypointOffer: { id: offer, kind: "change" as const, status: "proposed" as const, waypointId: waypoint,
        targetBefore: { title: "Synthetic title", destination: "Synthetic destination", whyItMatters: "Synthetic meaning",
          arrivalSignal: "Synthetic arrival", stage: "formed" as const },
        suggestionMessageId: reply, resultWaypointId: null, targetCurrent: true, typedAnswerEligible: true, typedAnswerRefusal: null,
        title: "Synthetic offered title", destination: "Synthetic offered destination", whyItMatters: "Synthetic meaning",
        arrivalSignal: "Synthetic arrival" },
      waypointOfferDrop: null, reachedOfferedWaypointIds: [] };
    const ids = { conversationId: STATE.conversationId, logicalOperationId: uuid(40), messageId: uuid(41),
      snapshotId: uuid(42), invocationId: uuid(43), replyId: uuid(44) };
    const command = { kind: "send" as const, operationId: uuid(45), expectedRevision: 0, body: "One synthetic reflective question." };
    const normal = (text: string) => text.replace(/\r\n?/g, "\n").trim();
    for (const mode of ["classification_and_reply", "classification_only"] as const) {
      const built = await f.capabilities.buildContext({ actor: ACTOR, row: f.row, state: populated, command, ids, readiness,
        mode, signal: new AbortController().signal });
      expect(built.request.mode).toBe(mode);
      type Layer = { version: string; text: string };
      const context = JSON.parse(built.request.authorizedContext) as { contractVersion: string; globalPolicy: Layer;
        roleBehavior: Layer; crisisBehavior: Layer; methodologyContext: Layer;
        compassContext?: { version: string; offers: unknown[]; reachedOfferedWaypointIds: unknown[] } };
      // The exact pinned candidate texts, not stand-in text, each within its own limit.
      for (const key of ["globalPolicy", "roleBehavior", "crisisBehavior"] as const) {
        expect(context[key]).toEqual({ version: f.configuration[key].version, text: normal(f.configuration[key].text) });
      }
      expect(context.roleBehavior.text.length).toBeLessThanOrEqual(27000);
      expect(context.globalPolicy.text.length).toBeLessThanOrEqual(20000);
      expect(context.crisisBehavior.text.length).toBeLessThanOrEqual(20000);
      expect(context.methodologyContext.text).toBe(METHODOLOGY);
      if (mode === "classification_and_reply") {
        expect(context.contractVersion).toBe("wi007-v0.1+onboarding-fields-v2+compass-v9+time-v1");
        expect(context.compassContext?.version).toBe("explorer-compass-context.v9");
        expect(context.compassContext?.offers).toEqual([{ id: offer, kind: "change", waypointId: waypoint, stage: "formed",
          suggestedInPreviousReply: true, title: "Synthetic offered title", destination: "Synthetic offered destination",
          whyItMatters: "Synthetic meaning", arrivalSignal: "Synthetic arrival" }]);
        expect(context.compassContext?.reachedOfferedWaypointIds).toEqual([]);
        expect(built.evidence.p_context_source_ids).toContain(offer);
      } else {
        expect(context.contractVersion).toBe("wi007-v0.1+onboarding-fields-v2");
        expect(Object.hasOwn(context, "compassContext")).toBe(false);
        expect(built.request.authorizedContext).not.toContain(offer);
        expect(built.request.authorizedContext).not.toContain("Synthetic offered title");
        expect(built.evidence.p_context_source_ids).not.toContain(offer);
      }
    }
    expect(f.provider.generate).not.toHaveBeenCalled(); expect(f.write).not.toHaveBeenCalled();
  });
});
