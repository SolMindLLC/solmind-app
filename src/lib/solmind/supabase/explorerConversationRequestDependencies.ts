import "server-only";
import { composeRequestAuthContext } from "../auth/composeRequestAuthContext";
import { noopCookieSetAll } from "../auth/requestCookieAccessor";
import { readRawRequestCookies } from "../auth/readRawRequestCookies";
import { createSupabaseRequestAuthPrincipalSource } from "./requestAuthClient";
import { createServiceRoleClient } from "./serviceRoleClient";
import { createServiceRoleRpcExecutor } from "./serviceRoleRpcExecutor";
import { createSupabaseAuthQueryClient } from "./supabaseAuthQueryClient";
import { createSupabaseAuthSource } from "./serverAuthSourceAdapter";
import { createExplorerConversationRepository } from "./explorerConversationRepository";
import { createExplorerPrivateConversationRepository } from "./explorerPrivateConversationRepository";
import type { ExplorerConversationDependencies } from "../virtual-guide/explorerConversationComposition";
import type { ExplorerPrivateConversationDependencies } from "../virtual-guide/explorerPrivateConversationComposition";
import { withExplorerPrivateRequestBudgets } from "../operations/explorerPrivateRequestBudgets";
import { EXPLORER_PRIVATE_LOCAL_CALL_LEDGER_ROOT, loadExplorerPrivateLocalRun } from "../operations/explorerPrivateLocalRunProfile";
import { withExplorerPrivateLocalDispatch } from "../operations/explorerPrivateLocalDispatch";
import { createExplorerPrivateReviewedRenderer } from "../operations/explorerPrivateReviewedRenderer";
import { createExplorerPrivateFileSignal } from "../operations/explorerPrivateOperationalSignal";
import { getExplorerPrivateConfigurationCandidate } from "../virtual-guide/explorerPrivateConfiguration";
import { createExplorerPrivateGovernedCapabilities } from "../virtual-guide/explorerPrivateGovernedCapabilities";
import { fitExplorerMemoryLabels, safeExplorerMemoryLabel } from "../virtual-guide/explorerMemoryTokenCount";
import { createOpenAiLunaExplorerSafetyTransport } from "../virtual-guide/openAiLunaExplorerSafetyTransport";
import { createEffectiveMethodologySource } from "./effectiveMethodologySource";
import { join } from "node:path";
import { readOpenAiModelName } from "../virtual-guide/openAiModelConfiguration";
import { checkExplorerEarlyTestNoticeAccess, isExplorerEarlyTestNoticeEnabled } from "../auth/explorerEarlyTestNoticeAccess";
import { createExplorerEarlyTestNoticeRepository } from "./explorerEarlyTestNoticeRepository";
import { withExplorerConversationDebugLog } from "../debug/explorerConversationDebugLog"; // SOLMIND-DEBUG: remove before release

// Compatibility name for the shared raw framing boundary. Owned occurrences
// and exact values still reach the unchanged request-auth validation.
export const readExplorerConversationCookies = readRawRequestCookies;

function createRequestAuthentication(rawCookieHeader: string | null) {
  const snapshot = readExplorerConversationCookies(rawCookieHeader);
  if (snapshot === null) throw new Error("explorer_conversation_request_unavailable");
  const cookies = { getAll: () => snapshot.map(({ name, value }) => ({ name, value })), setAll: noopCookieSetAll };
  const principalSource = createSupabaseRequestAuthPrincipalSource({ cookies });
  const client = createServiceRoleClient();
  const authSource = createSupabaseAuthSource(createSupabaseAuthQueryClient({
    client: createServiceRoleRpcExecutor(client), now: () => new Date(),
  }));
  return Object.freeze({
    client,
    authenticate: async () => {
      const access = await composeRequestAuthContext({ principalSource, authSource }, {
        selectors: { requestedRoute: "/explorer/home" },
      });
      if (!access.allowed) return null;
      const expiresAt = Date.parse(access.context.session.expiresAt);
      if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return null;
      const actor = Object.freeze({ accountId: access.context.identity.userAccountId,
        applicationSessionId: access.context.session.userSessionId });
      if (isExplorerEarlyTestNoticeEnabled()) {
        const notice = await checkExplorerEarlyTestNoticeAccess(createExplorerEarlyTestNoticeRepository(client), actor);
        if (notice.status !== "allowed" || expiresAt <= Date.now()) return null;
      }
      return actor;
    },
  });
}

// Retain the predecessor interface for its explicitly scoped historical proof.
export function createExplorerConversationRequestDependencies(rawCookieHeader: string | null): ExplorerConversationDependencies {
  const { authenticate, client } = createRequestAuthentication(rawCookieHeader);
  return Object.freeze({ authenticate, repository: createExplorerConversationRepository(client) });
}

// The send-capacity check belongs to the local daily test allowance only, so the explicit factory
// below neither accepts nor passes it.
export type ExplorerPrivateRequestCapabilities = Omit<ExplorerPrivateConversationDependencies, "authenticate" | "repository" | "sendCapacityAvailable">;
export function createExplorerPrivateConversationRequestDependencies(
  rawCookieHeader: string | null,
  capabilities?: ExplorerPrivateRequestCapabilities,
): ExplorerPrivateConversationDependencies {
  const { authenticate, client } = createRequestAuthentication(rawCookieHeader);
  const base = { authenticate, repository: createExplorerPrivateConversationRepository(client) };
  // Only explicit server injection can supply operational ports. No environment,
  // credential lookup, candidate-ready flag, synthetic default or activation.
  if (capabilities === undefined) return withExplorerPrivateRequestBudgets(base);
  return withExplorerPrivateRequestBudgets({ ...base,
    resolveOperationalReadiness: capabilities.resolveOperationalReadiness,
    provider: capabilities.provider, buildContext: capabilities.buildContext,
    renderer: capabilities.renderer, operationalSignal: capabilities.operationalSignal });
}

/**
 * The actual local HTTP composition. Absent/invalid/expired pinned run data
 * leaves the ordinary auth+repository path held. No import/startup activation,
 * browser-selected profile, synthetic methodology or approval is supplied.
 */
export function createExplorerPrivateLocalRequestDependencies(
  rawCookieHeader: string | null,
  environment: Readonly<Record<string, string | undefined>> = process.env,
): ExplorerPrivateConversationDependencies {
  const { authenticate, client } = createRequestAuthentication(rawCookieHeader);
  const repository = createExplorerPrivateConversationRepository(client);
  const base = withExplorerPrivateRequestBudgets({ authenticate, repository });
  const run = loadExplorerPrivateLocalRun(environment, EXPLORER_PRIVATE_LOCAL_CALL_LEDGER_ROOT);
  if (!run) return base;
  try {
    const { profile } = run;
    const configuration = getExplorerPrivateConfigurationCandidate();
    if (!configuration || configuration.methodologySubjectSha256 !== profile.methodologyContentSha256) return base;
    const methodologySource = createEffectiveMethodologySource(client);
    const renderer = createExplorerPrivateReviewedRenderer({ verificationReceiptSha256: profile.receipts.renderer.sha256,
      resourcePolicyVersion: profile.resourcePolicyVersion, adultResources: run.adultResources,
      ageAppropriateResources: run.ageAppropriateResources, failureAssistance: run.failureAssistance });
    const operationalSignal = createExplorerPrivateFileSignal({ filePath: join(run.directory, "explorer-private-signals.jsonl"),
      verificationReceiptSha256: profile.receipts.signal.sha256 });
    const credentialReady = () => {
      if (readOpenAiModelName(environment) !== run.modelName) return false;
      const key = environment.OPENAI_API_KEY;
      return typeof key === "string" && key.length >= 1 && key.length <= 4096 &&
        !/[\s\u0000-\u001f\u007f-\u009f]/u.test(key);
    };
    const generate: NonNullable<ExplorerPrivateConversationDependencies["provider"]>["generate"] = async (request, signal) => {
      // Called only through the authority preflight and a reserved daily-ledger place.
      // This exact credential source needs a later explicit provider grant.
      const apiKey = environment.OPENAI_API_KEY;
      if (!apiKey) throw new Error("explorer_private_local_dispatch_unavailable");
      return createOpenAiLunaExplorerSafetyTransport({ apiKey, fetchImpl: fetch, modelName: run.modelName }).generate(request, signal);
    };
    const governed = createExplorerPrivateGovernedCapabilities({ repository: base.repository, methodologySource,
      packId: profile.packId, expectedScope: { type: "guide", id: profile.guideId }, configuration,
      acceptanceReceiptSha256: profile.receipts.policy.sha256, sourceVerificationReceiptSha256: profile.receipts.source.sha256,
      resourceVerificationReceiptSha256: profile.receipts.resources.sha256, modelPolicyVersion: profile.modelPolicyVersion,
      resourcePolicyVersion: profile.resourcePolicyVersion, modelName: run.modelName, renderer, operationalSignal, provider: { generate },
      // Memory step 2: the approved offline token counter for memory's recognition labels.
      fitMemoryLabels: fitExplorerMemoryLabels });
    const bound = withExplorerPrivateLocalDispatch({ run, authenticate: base.authenticate, repository: base.repository,
      methodologySource, buildContext: governed.buildContext, credentialReady, generate });
    // SOLMIND-DEBUG: withExplorerConversationDebugLog returns the same object unless the demo is started with debug
    // logging on (src/lib/solmind/debug/explorerConversationDebugLog.ts); remove the wrapper before release.
    return withExplorerConversationDebugLog(withExplorerPrivateRequestBudgets({ authenticate, repository, // SOLMIND-DEBUG: wrapper call (before release: "return withExplorerPrivateRequestBudgets({ authenticate, repository,")
      ...governed, ...bound,
      // After a Send, the same profile-expiry and daily-count check as readiness, so the reply
      // to the last allowed Send already reports the Virtual Guide unavailable.
      sendCapacityAvailable: run.available,
      // Memory step 2, round 3: every new recognition label is made safe with the token counter before it is recorded.
      safeMemoryLabel: safeExplorerMemoryLabel,
      resolveOperationalReadiness: async (actor, row) => {
        if (!run.available() || actor.accountId !== profile.actorAccountId) return null;
        const ready = await governed.resolveOperationalReadiness(actor, row);
        return run.available() && ready?.methodology.versionId === profile.methodologyVersionId &&
          ready.methodology.authorizationVersion === profile.methodologyAuthorizationVersion ? ready : null;
      } })); // SOLMIND-DEBUG: the wrapper call's closing parenthesis (before release: "} });")
  } catch { return base; }
}
