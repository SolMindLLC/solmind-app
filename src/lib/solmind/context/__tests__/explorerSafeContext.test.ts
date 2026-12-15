import { readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import {
  EXPLORER_CONTEXT_EXCLUSION_MATCHER_VERSION,
  inspectExplorerContextExclusions,
} from "../../virtual-guide/explorerContextExclusionGuard";

import { SOLMIND_EXPLORER_STRUCTURED_FORM_FIELDS } from "../../onboarding";
import {
  SOLMIND_GUIDE_EXPLORER_RELATIONSHIP_STATUSES,
  SOLMIND_SUMMARY_PUBLICATION_STATUSES,
  SOLMIND_SUMMARY_REVISION_STATUSES,
  SOLMIND_SUMMARY_SECTION_TYPES,
  SOLMIND_SUMMARY_SECTION_VISIBILITIES,
  SOLMIND_SUMMARY_STATUSES,
  SOLMIND_SUMMARY_TYPES,
} from "../explorerContext";
import {
  EXPLORER_COMPASS_CONTEXT_CONTRACT_VERSION,
  EXPLORER_COMPASS_CONTEXT_VERSION,
  EXPLORER_COMPASS_TIME_CONTEXT_CONTRACT_VERSION,
  EXPLORER_MEMORY_CONTEXT_CONTRACT_VERSION,
  EXPLORER_MEMORY_TIME_CONTEXT_CONTRACT_VERSION,
  EXPLORER_TIME_CONTEXT_RETURN_SECONDS,
  EXPLORER_TIME_CONTEXT_VERSION,
  EXPLORER_ONBOARDING_CONTINUITY_FIELDS,
  EXPLORER_SAFE_CONTEXT_ERROR_CODES,
  EXPLORER_SAFE_CONTEXT_LIMITS,
  ExplorerSafeContextValidationError,
  assembleExplorerSafeContext,
  explorerBackAfterThirtyMinutes,
} from "../explorerSafeContext";

const IDS = {
  explorer: "11111111-1111-4111-8111-111111111111",
  session: "22222222-2222-4222-8222-222222222222",
  binding: "33333333-3333-4333-8333-333333333333",
  focus: "44444444-4444-4444-8444-444444444444",
  reflection: "55555555-5555-4555-8555-555555555555",
  summary: "66666666-6666-4666-8666-666666666666",
  snapshot: "77777777-7777-4777-8777-777777777777",
  onboarding: "88888888-8888-4888-8888-888888888888",
  history: "99999999-9999-4999-8999-999999999999",
  immediate: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
} as const;

function validInput(): Record<string, unknown> {
  return {
    contractVersion: "wi007-v0.1",
    aiRole: "solmind_virtual_guide",
    actorRoleContext: "explorer",
    explorerBinding: {
      explorerId: IDS.explorer,
      sessionId: IDS.session,
      continuityBindingId: IDS.binding,
    },
    globalPolicy: { version: "global-v1", text: "Global policy" },
    roleBehavior: { version: "role-v1", text: "Virtual Guide behavior" },
    crisisBehavior: { version: "crisis-v1", text: "Crisis behavior" },
    methodologyContext: {
      version: "methodology-v1",
      text: "Approved methodology",
    },
    sessionContext: {
      sessionType: "explorer_virtual_guide",
      explorerId: IDS.explorer,
      sessionId: IDS.session,
      continuityBindingId: IDS.binding,
      explorerDisplayName: "Morgan Lee",
      activeFocusItems: [
        { id: IDS.focus, order: 0, text: "Prepare for the next conversation" },
      ],
      nextAppointment: {
        startsAt: "2026-08-07T15:30:00.000Z",
        timezone: "America/Chicago",
        mode: "video",
        status: "confirmed",
        location: null,
        channel: "Secure video",
      },
      explorerSafeGuardrail: "Use a calm pace and ask before reframing.",
    },
    continuityCandidates: [
      {
        kind: "reflection",
        sourceId: IDS.reflection,
        order: 0,
        explorerId: IDS.explorer,
        sessionId: IDS.session,
        continuityBindingId: IDS.binding,
        confirmationStatus: "confirmed",
        visibility: "explorer_and_guide",
        content: "I want to preserve my own wording.",
      },
      {
        kind: "summary",
        sourceId: IDS.summary,
        order: 1,
        explorerId: IDS.explorer,
        sessionId: IDS.session,
        continuityBindingId: IDS.binding,
        summaryType: "explorer_facing_summary",
        summaryStatus: "published",
        publicationStatus: "published",
        relationshipStatus: "active",
        revisionStatus: "published_to_explorer",
        sectionType: "explorer_facing",
        sectionVisibility: "published_to_explorer",
        content: "Published Explorer-visible continuity.",
      },
      {
        kind: "shared_snapshot",
        sourceId: IDS.snapshot,
        order: 2,
        explorerId: IDS.explorer,
        sessionId: IDS.session,
        continuityBindingId: IDS.binding,
        confirmationStatus: "confirmed",
        content: "Exact selected Shared Snapshot content.",
      },
      {
        kind: "onboarding_answer",
        sourceId: IDS.onboarding,
        order: 3,
        explorerId: IDS.explorer,
        sessionId: IDS.session,
        continuityBindingId: IDS.binding,
        field: "supportNow",
        content: "Keeping priorities clear.",
      },
    ],
    currentSessionMessages: [
      {
        messageId: IDS.history,
        order: 0,
        explorerId: IDS.explorer,
        sessionId: IDS.session,
        role: "solmind_virtual_guide",
        content: "What feels most important today?",
      },
    ],
    immediateExplorerMessage: {
      messageId: IDS.immediate,
      explorerId: IDS.explorer,
      sessionId: IDS.session,
      role: "explorer",
      content: "I want to start with my next conversation.",
    },
    outputRequirements: {
      format: "plain_text",
      includeCitations: false,
      allowMarkdown: false,
    },
  };
}

function expectCode(input: unknown, code: string): void {
  try {
    assembleExplorerSafeContext(input);
    throw new Error("expected validation failure");
  } catch (error) {
    expect(error).toBeInstanceOf(ExplorerSafeContextValidationError);
    expect((error as ExplorerSafeContextValidationError).code).toBe(code);
    expect((error as Error).message).toBe(code);
    expect(JSON.stringify(error)).not.toContain("Morgan");
  }
}

function setNested(
  input: Record<string, unknown>,
  path: ReadonlyArray<string>,
  value: unknown,
): void {
  let cursor = input;
  for (const key of path.slice(0, -1)) {
    cursor = cursor[key] as Record<string, unknown>;
  }
  cursor[path[path.length - 1]] = value;
}

function extractConstraintValues(
  source: string,
  constraintName: string,
  nextConstraintName: string,
): ReadonlyArray<string> {
  const addedMarker = `add constraint ${constraintName}`;
  const nextAddedMarker = `add constraint ${nextConstraintName}`;
  const start = source.includes(addedMarker)
    ? source.indexOf(addedMarker)
    : source.indexOf(`constraint ${constraintName}`);
  const end = source.includes(nextAddedMarker, start + 1)
    ? source.indexOf(nextAddedMarker, start + 1)
    : source.indexOf(`constraint ${nextConstraintName}`, start + 1);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(end).toBeGreaterThan(start);
  return [...source.slice(start, end).matchAll(/'([^']+)'/g)].map(
    (match) => match[1],
  );
}

describe("PRJ01_R-WS09-WI021-S03A Explorer-safe context kernel", () => {
  it("CTX-024 assembles the exact identity prefix and nine layers in order", () => {
    const result = assembleExplorerSafeContext(validInput());
    expect(Object.keys(result.context)).toEqual([
      "contractVersion",
      "aiRole",
      "actorRoleContext",
      "globalPolicy",
      "roleBehavior",
      "crisisBehavior",
      "methodologyContext",
      "sessionContext",
      "approvedContinuity",
      "currentSessionMessages",
      "immediateExplorerMessage",
      "outputRequirements",
    ]);
    expect(result.context.approvedContinuity.map((item) => item.kind)).toEqual([
      "reflection",
      "summary",
      "shared_snapshot",
      "onboarding_answer",
    ]);
    expect(JSON.parse(result.serialized)).toEqual(result.context);
  });

  it("CTX-024 accepts a minimal context without optional session values", () => {
    const input = validInput();
    input.continuityCandidates = [];
    input.currentSessionMessages = [];
    input.sessionContext = {
      ...(input.sessionContext as Record<string, unknown>),
      explorerDisplayName: null,
      activeFocusItems: [],
      nextAppointment: null,
      explorerSafeGuardrail: null,
    };
    const result = assembleExplorerSafeContext(input);
    expect(result.context.approvedContinuity).toEqual([]);
    expect(result.context.currentSessionMessages).toEqual([]);
  });

  it("CTX-025 rejects non-plain and malformed envelopes", () => {
    for (const value of [null, [], "value", 1, new Date()]) {
      expectCode(value, "explorer_context_invalid_envelope");
    }
  });

  it("CTX-025 rejects unknown keys at the top level and every nested family", () => {
    const mutations: Array<(input: Record<string, unknown>) => void> = [
      (input) => {
        input.unreviewed = true;
      },
      (input) => {
        (input.globalPolicy as Record<string, unknown>).unreviewed = true;
      },
      (input) => {
        (input.explorerBinding as Record<string, unknown>).unreviewed = true;
      },
      (input) => {
        (input.sessionContext as Record<string, unknown>).unreviewed = true;
      },
      (input) => {
        ((input.continuityCandidates as unknown[])[0] as Record<string, unknown>)[
          "unreviewed"
        ] = true;
      },
      (input) => {
        ((input.currentSessionMessages as unknown[])[0] as Record<string, unknown>)[
          "unreviewed"
        ] = true;
      },
      (input) => {
        (input.outputRequirements as Record<string, unknown>).unreviewed = true;
      },
    ];
    for (const mutate of mutations) {
      const input = validInput();
      mutate(input);
      expectCode(input, "explorer_context_unknown_key");
    }
  });

  it("CTX-025 uses a stable first error and returns no partial result", () => {
    const input = validInput();
    delete input.globalPolicy;
    input.unreviewed = "SM_CANARY_PRIVATE_DRAFT_4J8N2X";
    for (let run = 0; run < 5; run += 1) {
      expectCode(input, "explorer_context_unknown_key");
    }
  });

  it("CTX-028 permits only Virtual Guide plus Explorer", () => {
    const wrongAiRole = validInput();
    wrongAiRole.aiRole = "solmind_guide_assistant";
    expectCode(wrongAiRole, "explorer_context_invalid_role_alignment");

    const wrongActor = validInput();
    wrongActor.actorRoleContext = "guide";
    expectCode(wrongActor, "explorer_context_invalid_role_alignment");
  });

  it("CTX-028 fails other-Explorer and other-session bindings before content", () => {
    const otherExplorer = validInput();
    ((otherExplorer.continuityCandidates as unknown[])[0] as Record<string, unknown>)[
      "explorerId"
    ] = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    ((otherExplorer.continuityCandidates as unknown[])[0] as Record<string, unknown>)[
      "content"
    ] = "SM_CANARY_OTHER_EXPLORER_7C5N9V";
    expectCode(otherExplorer, "explorer_context_invalid_role_alignment");

    const otherSession = validInput();
    ((otherSession.currentSessionMessages as unknown[])[0] as Record<string, unknown>)[
      "sessionId"
    ] = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
    expectCode(otherSession, "explorer_context_invalid_role_alignment");

    const otherContinuityBinding = validInput();
    ((otherContinuityBinding.continuityCandidates as unknown[])[0] as Record<
      string,
      unknown
    >).continuityBindingId = "dddddddd-dddd-4ddd-8ddd-dddddddddddd";
    expectCode(
      otherContinuityBinding,
      "explorer_context_invalid_role_alignment",
    );
  });

  it("omits canonically ineligible Reflection and Summary candidates", () => {
    const input = validInput();
    const candidates = input.continuityCandidates as Array<Record<string, unknown>>;
    candidates[0].visibility = "paused_from_ai_context";
    candidates[0].content = "SM_CANARY_PRIVATE_WAYPOINT_5V9C3R";
    candidates[1].publicationStatus = "unpublished";
    candidates[1].content = "SM_CANARY_PRIVATE_DRAFT_4J8N2X";
    const result = assembleExplorerSafeContext(input);
    expect(result.context.approvedContinuity.map((item) => item.kind)).toEqual([
      "shared_snapshot",
      "onboarding_answer",
    ]);
    expect(result.serialized).not.toContain("SM_CANARY_PRIVATE_WAYPOINT_5V9C3R");
    expect(result.serialized).not.toContain("SM_CANARY_PRIVATE_DRAFT_4J8N2X");
  });

  it("omits a Summary when any known publication-projection fact is ineligible", () => {
    const mutations: ReadonlyArray<{
      field: string;
      value: string;
    }> = [
      { field: "summaryStatus", value: "approved" },
      { field: "publicationStatus", value: "superseded" },
      { field: "relationshipStatus", value: "ended" },
      { field: "revisionStatus", value: "guide_approved" },
      { field: "sectionType", value: "guide_only" },
      { field: "sectionVisibility", value: "explorer_publishable" },
    ];

    for (const { field, value } of mutations) {
      const input = validInput();
      const summary = (input.continuityCandidates as Array<
        Record<string, unknown>
      >)[1];
      summary[field] = value;
      summary.content = `SM_CANARY_INELIGIBLE_SUMMARY_${field}`;
      const result = assembleExplorerSafeContext(input);
      expect(result.context.approvedContinuity.map((item) => item.kind)).toEqual([
        "reflection",
        "shared_snapshot",
        "onboarding_answer",
      ]);
      expect(result.serialized).not.toContain(summary.content as string);
    }
  });

  it("pins Summary vocabulary and Explorer projection facts to the banked migrations", () => {
    const migrationDirectory = fileURLToPath(
      new URL("../../../../../supabase/migrations/", import.meta.url),
    );
    const migrationFiles = readdirSync(migrationDirectory)
      .filter((fileName) => fileName.endsWith(".sql"))
      .sort();
    const summaryMigration = readFileSync(
      fileURLToPath(
        new URL(
          "../../../../../supabase/migrations/20260812000000_summary_shared_snapshot_realignment.sql",
          import.meta.url,
        ),
      ),
      "utf8",
    );
    const relationshipMigration = readFileSync(
      fileURLToPath(
        new URL(
          "../../../../../supabase/migrations/20260613003000_core_organization_practice_profile_schema.sql",
          import.meta.url,
        ),
      ),
      "utf8",
    );

    expect(
      extractConstraintValues(
        summaryMigration,
        "summary_type_check",
        "summary_status_check",
      ),
    ).toEqual(SOLMIND_SUMMARY_TYPES);
    expect(
      extractConstraintValues(
        summaryMigration,
        "summary_status_check",
        "summary_created_by_actor_type_check",
      ),
    ).toEqual(SOLMIND_SUMMARY_STATUSES);
    expect(
      extractConstraintValues(
        summaryMigration,
        "summary_revision_status_check",
        "summary_revision_created_by_actor_type_check",
      ),
    ).toEqual(SOLMIND_SUMMARY_REVISION_STATUSES);
    expect(
      extractConstraintValues(
        summaryMigration,
        "summary_section_type_check",
        "summary_section_visibility_check",
      ),
    ).toEqual(SOLMIND_SUMMARY_SECTION_TYPES);
    expect(
      extractConstraintValues(
        summaryMigration,
        "summary_section_visibility_check",
        "summary_section_type_visibility_pair_check",
      ),
    ).toEqual(SOLMIND_SUMMARY_SECTION_VISIBILITIES);
    expect(
      extractConstraintValues(
        summaryMigration,
        "summary_publication_status_check",
        "summary_publication_end_fields_check",
      ),
    ).toEqual(SOLMIND_SUMMARY_PUBLICATION_STATUSES);
    expect(
      extractConstraintValues(
        relationshipMigration,
        "guide_explorer_relationship_status_check",
        "guide_explorer_relationship_retention_class_check",
      ),
    ).toEqual(SOLMIND_GUIDE_EXPLORER_RELATIONSHIP_STATUSES);

    expect(summaryMigration).toMatch(
      /where publication\.publication_status = 'published'\s+and revision\.revision_status = 'published_to_explorer'\s+and section\.section_type = 'explorer_facing'\s+and section\.visibility = 'published_to_explorer'\s+and relationship\.relationship_status in \('active', 'paused'\)/,
    );

    const currentOwnerChecks = [
      {
        owner: "20260613003000_core_organization_practice_profile_schema.sql",
        tokens: ["guide_explorer_relationship_status_check"],
      },
      {
        owner: "20260812000000_summary_shared_snapshot_realignment.sql",
        tokens: [
          "summary_type_check",
          "summary_status_check",
          "summary_revision_status_check",
          "summary_section_type_check",
          "summary_section_visibility_check",
          "summary_publication_status_check",
          "vw_explorer_published_summary_timeline",
        ],
      },
    ] as const;

    for (const { owner, tokens } of currentOwnerChecks) {
      const laterOwners = migrationFiles
        .filter((fileName) => fileName > owner)
        .filter((fileName) => {
          const source = readFileSync(
            fileURLToPath(
              new URL(
                `../../../../../supabase/migrations/${fileName}`,
                import.meta.url,
              ),
            ),
            "utf8",
          );
          return tokens.some((token) => source.includes(token));
        });
      expect(laterOwners).toEqual([]);
    }
  });

  it("rejects unknown and unconfirmed continuity kinds", () => {
    const unknown = validInput();
    ((unknown.continuityCandidates as unknown[])[0] as Record<string, unknown>)[
      "kind"
    ] = "guide_private_note";
    expectCode(unknown, "explorer_context_invalid_candidate_kind");

    const unconfirmed = validInput();
    ((unconfirmed.continuityCandidates as unknown[])[2] as Record<string, unknown>)[
      "confirmationStatus"
    ] = "proposed";
    expectCode(unconfirmed, "explorer_context_candidate_not_eligible");

    const unknownSummaryType = validInput();
    ((unknownSummaryType.continuityCandidates as unknown[])[1] as Record<
      string,
      unknown
    >).summaryType = "unreviewed_summary_type";
    expectCode(
      unknownSummaryType,
      "explorer_context_invalid_candidate_kind",
    );

    const unknownPublicationStatus = validInput();
    ((unknownPublicationStatus.continuityCandidates as unknown[])[1] as Record<
      string,
      unknown
    >).publicationStatus = "published_to_anyone";
    expectCode(
      unknownPublicationStatus,
      "explorer_context_invalid_candidate_kind",
    );

    const removedContainerVisibility = validInput();
    const staleSummary = (
      removedContainerVisibility.continuityCandidates as Array<
        Record<string, unknown>
      >
    )[1];
    staleSummary.visibility = "explorer_visible_after_approval";
    expectCode(removedContainerVisibility, "explorer_context_unknown_key");
  });

  it("accepts exactly the six banked onboarding fields in source order", () => {
    const bankedFields = SOLMIND_EXPLORER_STRUCTURED_FORM_FIELDS.map(
      ({ key }) => key,
    );
    expect(EXPLORER_ONBOARDING_CONTINUITY_FIELDS).toEqual(bankedFields);

    for (const field of bankedFields) {
      const input = validInput();
      const candidates = input.continuityCandidates as Array<
        Record<string, unknown>
      >;
      candidates[3].field = field;
      const result = assembleExplorerSafeContext(input);
      const onboardingAnswer = result.context.approvedContinuity.find(
        (item) => item.kind === "onboarding_answer",
      );
      expect(onboardingAnswer).toMatchObject({
        kind: "onboarding_answer",
        field,
      });
    }
  });

  it("rejects every stale onboarding field and returns no partial result", () => {
    const staleFields = [
      "current_challenges",
      "desired_changes",
      "what_has_helped",
      "what_has_not_helped",
      "preferences",
      "anything_else",
      "unknown_field",
    ] as const;

    for (const field of staleFields) {
      const input = validInput();
      const candidates = input.continuityCandidates as Array<
        Record<string, unknown>
      >;
      candidates[3].field = field;
      expectCode(input, "explorer_context_invalid_candidate_kind");
    }
  });

  it("preserves six distinct approved fields of one real intake source", () => {
    const input = validInput();
    const base = (input.continuityCandidates as Array<Record<string, unknown>>)[3];
    input.continuityCandidates = EXPLORER_ONBOARDING_CONTINUITY_FIELDS.map((field, order) => ({
      ...base, order, field, content: `Submitted ${field}`,
    }));
    const result = assembleExplorerSafeContext(input);
    expect(result.context.approvedContinuity).toEqual(EXPLORER_ONBOARDING_CONTINUITY_FIELDS.map((field, order) => ({
      kind: "onboarding_answer", sourceId: IDS.onboarding, order, field, content: `Submitted ${field}`,
    })));
    expect(JSON.parse(result.serialized).approvedContinuity).toEqual(result.context.approvedContinuity);
  });

  it("rejects duplicate intake fields even when their order or content differs", () => {
    const input = validInput();
    const base = (input.continuityCandidates as Array<Record<string, unknown>>)[3];
    input.continuityCandidates = [{ ...base, order: 0 }, { ...base, order: 1, content: "Different text" }];
    expectCode(input, "explorer_context_duplicate_source");
  });

  it("rejects intake UUID reuse across every other source family in either order", () => {
    for (let family = 0; family < 3; family += 1) {
      for (const onboardingFirst of [false, true]) {
        const input = validInput();
        const candidates = input.continuityCandidates as Array<Record<string, unknown>>;
        const other = { ...candidates[family], sourceId: IDS.onboarding };
        const intake = { ...candidates[3] };
        input.continuityCandidates = (onboardingFirst ? [intake, other] : [other, intake]).map((item, order) => ({ ...item, order }));
        expectCode(input, "explorer_context_duplicate_source");
      }
    }
  });

  it("does not collapse the same approved field from two distinct real sources", () => {
    const input = validInput();
    const base = (input.continuityCandidates as Array<Record<string, unknown>>)[3];
    input.continuityCandidates = [{ ...base, order: 0 }, { ...base, sourceId: IDS.snapshot, order: 1 }];
    expect(assembleExplorerSafeContext(input).context.approvedContinuity.map(item => item.sourceId))
      .toEqual([IDS.onboarding, IDS.snapshot]);
  });

  it("retains field validation, binding, ordering and text limits for shared intake identity", () => {
    for (const [change, code] of [
      [{ field: "unknown_field" }, "explorer_context_invalid_candidate_kind"],
      [{ explorerId: IDS.snapshot }, "explorer_context_invalid_role_alignment"],
      [{ sessionId: IDS.snapshot }, "explorer_context_invalid_role_alignment"],
      [{ continuityBindingId: IDS.snapshot }, "explorer_context_invalid_role_alignment"],
      [{ order: 0 }, "explorer_context_invalid_order"],
      [{ order: 2 }, "explorer_context_invalid_order"],
      [{ content: "x".repeat(EXPLORER_SAFE_CONTEXT_LIMITS.onboardingAnswerCharacters + 1) }, "explorer_context_text_limit_exceeded"],
    ] as const) {
      const input = validInput();
      const base = (input.continuityCandidates as Array<Record<string, unknown>>)[3];
      input.continuityCandidates = [{ ...base, order: 0 }, Object.assign({}, base, { field: "supportStyle", order: 1 }, change)];
      expectCode(input, code);
    }
  });

  it("rejects duplicate identity, duplicate order, and missing order", () => {
    const duplicateIdentity = validInput();
    const candidates = duplicateIdentity.continuityCandidates as Array<Record<string, unknown>>;
    candidates[1].sourceId = candidates[0].sourceId;
    expectCode(duplicateIdentity, "explorer_context_duplicate_source");

    const duplicateOrder = validInput();
    (duplicateOrder.continuityCandidates as Array<Record<string, unknown>>)[1].order = 0;
    expectCode(duplicateOrder, "explorer_context_invalid_order");

    const missingOrder = validInput();
    (missingOrder.continuityCandidates as Array<Record<string, unknown>>)[3].order = 4;
    expectCode(missingOrder, "explorer_context_invalid_order");
  });

  it("CTX-026 keeps prohibited sentinel families absent from object and bytes", () => {
    const canaries = [
      "SM_CANARY_RAW_EXPLORER_7H4Q9M",
      "SM_CANARY_GUIDE_NOTE_8K2W6P",
      "SM_CANARY_PRIVATE_WAYPOINT_5V9C3R",
      "SM_CANARY_PRIVATE_DRAFT_4J8N2X",
      "SM_CANARY_EXCLUDED_SHARE_6P3T9B",
      "SM_CANARY_SAFETY_RECORD_2M7F5K",
      "SM_CANARY_ADMIN_AUDIT_9R4D6L",
      "SM_CANARY_PROVIDER_SECRET_3X8G2Q",
      "SM_CANARY_OTHER_EXPLORER_7C5N9V",
    ];
    for (const canary of canaries) {
      const input = validInput();
      const candidate = (input.continuityCandidates as Array<Record<string, unknown>>)[0];
      candidate.kind = "prohibited_family";
      candidate.content = canary;
      try {
        assembleExplorerSafeContext(input);
        throw new Error("expected validation failure");
      } catch (error) {
        const evidence = JSON.stringify(error);
        expect(evidence).not.toContain(canary);
        expect(new TextDecoder().decode(new TextEncoder().encode(evidence))).not.toContain(
          canary,
        );
      }
    }
  });

  it("normalizes line endings and outer whitespace without Unicode normalization", () => {
    const crlf = validInput();
    (crlf.immediateExplorerMessage as Record<string, unknown>).content =
      "  cafe\u0301\r\nsecond\rline  ";
    const result = assembleExplorerSafeContext(crlf);
    expect(result.context.immediateExplorerMessage.content).toBe(
      "cafe\u0301\nsecond\nline",
    );
    expect(result.context.immediateExplorerMessage.content).not.toBe(
      "caf\u00e9\nsecond\nline",
    );
  });

  it.each(["guide_only", "sensitive_observation", "trigger_observation", "safety_review"])(
    "excludes an actual ineligible Summary section (%s) from object and bytes",
    (sectionType) => {
      const input = validInput();
      const summary = (input.continuityCandidates as Array<Record<string, unknown>>)[1];
      const canary = `EXCLUDED_SECTION_${sectionType}_D7B9`;
      summary.sectionType = sectionType;
      summary.content = canary;
      const output = assembleExplorerSafeContext(input);
      expect(output.context.approvedContinuity).toHaveLength(3);
      expect(JSON.stringify(output.context)).not.toContain(canary);
      expect(new TextDecoder().decode(new TextEncoder().encode(output.serialized))).not.toContain(canary);
    },
  );

  it("detects private content after it contaminates an otherwise eligible S03A field", () => {
    const canary = "PRIVATE_NOTE_CANARY_9A2B\nsecond line";
    const manifest = {
      contractVersion: EXPLORER_CONTEXT_EXCLUSION_MATCHER_VERSION,
      explorerId: IDS.explorer, relationshipId: IDS.binding,
      entries: [{ entityType: "private_note", entityId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
        normalizedContentSha256: createHash("sha256").update(canary).digest("hex").toUpperCase() }],
    };
    const expectedBinding = { explorerId: IDS.explorer, sessionId: IDS.session, relationshipId: IDS.binding };
    const clear = assembleExplorerSafeContext(validInput());
    expect(clear.serialized).not.toContain(canary);
    expect(inspectExplorerContextExclusions({ serializedContext: clear.serialized,
      includedSourceIds: [IDS.onboarding], expectedBinding, manifest })).toEqual({ status: "clear" });
    const contaminated = validInput();
    (contaminated.immediateExplorerMessage as Record<string, unknown>).content = `  ${canary.replace(/\n/g, "\r\n")}  `;
    const assembled = assembleExplorerSafeContext(contaminated);
    expect(assembled.context.immediateExplorerMessage.content).toBe(canary);
    expect(inspectExplorerContextExclusions({ serializedContext: assembled.serialized,
      includedSourceIds: [IDS.onboarding], expectedBinding, manifest })).toEqual({ status: "blocked",
      reason: "excluded_content", entityType: "private_note", entityId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb" });
  });

  it("rejects prohibited control, bidi, and invisible characters", () => {
    for (const prohibited of ["\u0000", "\u0009", "\u200b", "\u202e", "\u2066", "\ufeff"]) {
      const input = validInput();
      (input.immediateExplorerMessage as Record<string, unknown>).content =
        `before${prohibited}after`;
      expectCode(input, "explorer_context_invalid_text");
    }
  });

  it("enforces representative max-1, max, and max+1 text boundaries", () => {
    const cases: Array<{
      path: ReadonlyArray<string>;
      maximum: number;
    }> = [
      { path: ["contractVersion"], maximum: EXPLORER_SAFE_CONTEXT_LIMITS.versionLabelCharacters },
      { path: ["globalPolicy", "text"], maximum: EXPLORER_SAFE_CONTEXT_LIMITS.policyTextCharacters },
      { path: ["roleBehavior", "text"], maximum: EXPLORER_SAFE_CONTEXT_LIMITS.roleBehaviorTextCharacters },
      { path: ["methodologyContext", "text"], maximum: EXPLORER_SAFE_CONTEXT_LIMITS.methodologyTextCharacters },
      { path: ["sessionContext", "explorerDisplayName"], maximum: EXPLORER_SAFE_CONTEXT_LIMITS.explorerDisplayNameCharacters },
      { path: ["sessionContext", "explorerSafeGuardrail"], maximum: EXPLORER_SAFE_CONTEXT_LIMITS.explorerSafeGuardrailCharacters },
      { path: ["immediateExplorerMessage", "content"], maximum: EXPLORER_SAFE_CONTEXT_LIMITS.messageCharacters },
    ];
    for (const { path, maximum } of cases) {
      for (const length of [maximum - 1, maximum]) {
        const input = validInput();
        setNested(input, path, "x".repeat(length));
        expect(() => assembleExplorerSafeContext(input)).not.toThrow();
      }
      const over = validInput();
      setNested(over, path, "x".repeat(maximum + 1));
      expectCode(over, "explorer_context_text_limit_exceeded");
    }
  });

  it("enforces focus, continuity, and message collection ceilings", () => {
    const focusOver = validInput();
    (focusOver.sessionContext as Record<string, unknown>).activeFocusItems =
      Array.from(
        { length: EXPLORER_SAFE_CONTEXT_LIMITS.focusItemCount + 1 },
        (_, index) => ({
          id: `${index.toString(16).padStart(8, "0")}-1111-4111-8111-111111111111`,
          order: index,
          text: "focus",
        }),
      );
    expectCode(focusOver, "explorer_context_collection_limit_exceeded");

    const continuityOver = validInput();
    continuityOver.continuityCandidates = Array.from(
      { length: EXPLORER_SAFE_CONTEXT_LIMITS.continuityItemCount + 1 },
      () => (continuityOver.continuityCandidates as unknown[])[0],
    );
    expectCode(continuityOver, "explorer_context_collection_limit_exceeded");

    const messagesOver = validInput();
    messagesOver.currentSessionMessages = Array.from(
      { length: EXPLORER_SAFE_CONTEXT_LIMITS.currentSessionMessageCount + 1 },
      () => (messagesOver.currentSessionMessages as unknown[])[0],
    );
    expectCode(messagesOver, "explorer_context_collection_limit_exceeded");
  });

  it("CTX-027 is deterministic across caller key and array permutations", () => {
    const first = validInput();
    const second = validInput();
    second.continuityCandidates = [
      ...(second.continuityCandidates as unknown[]),
    ].reverse();
    const a = assembleExplorerSafeContext(first);
    const b = assembleExplorerSafeContext(second);
    expect(b.serialized).toBe(a.serialized);
    for (let run = 0; run < 25; run += 1) {
      expect(assembleExplorerSafeContext(validInput()).serialized).toBe(a.serialized);
    }
  });

  it("CTX-027 deeply freezes output and severs caller references", () => {
    const input = validInput();
    const result = assembleExplorerSafeContext(input);
    const before = result.serialized;
    ((input.sessionContext as Record<string, unknown>).activeFocusItems as Array<Record<string, unknown>>)[0].text =
      "caller mutation";
    ((input.continuityCandidates as Array<Record<string, unknown>>)[0]).content =
      "caller mutation";
    expect(result.serialized).toBe(before);
    expect(result.context.sessionContext.activeFocusItems[0].text).not.toBe(
      "caller mutation",
    );
    expect(Object.isFrozen(result)).toBe(true);
    expect(Object.isFrozen(result.context)).toBe(true);
    expect(Object.isFrozen(result.context.sessionContext.activeFocusItems)).toBe(true);
    expect(Object.isFrozen(result.context.approvedContinuity[0])).toBe(true);
  });

  it("rejects an immediate-message replay from current history", () => {
    const input = validInput();
    (input.immediateExplorerMessage as Record<string, unknown>).messageId = IDS.history;
    expectCode(input, "explorer_context_duplicate_source");
  });

  it("keeps the exported error surface closed and value-free", () => {
    expect(EXPLORER_SAFE_CONTEXT_ERROR_CODES).toEqual([
      "explorer_context_invalid_envelope",
      "explorer_context_unknown_key",
      "explorer_context_invalid_role_alignment",
      "explorer_context_missing_required_layer",
      "explorer_context_invalid_text",
      "explorer_context_text_limit_exceeded",
      "explorer_context_collection_limit_exceeded",
      "explorer_context_invalid_candidate_kind",
      "explorer_context_candidate_not_eligible",
      "explorer_context_invalid_order",
      "explorer_context_duplicate_source",
    ]);
    const input = validInput();
    input.contractVersion = "";
    expectCode(input, "explorer_context_invalid_text");
  });

  it("CTX-029 preserves server-only direct-import dependency hygiene", () => {
    const source = readFileSync(
      fileURLToPath(new URL("../explorerSafeContext.ts", import.meta.url)),
      "utf8",
    );
    const barrel = readFileSync(
      fileURLToPath(new URL("../index.ts", import.meta.url)),
      "utf8",
    );
    expect(source.startsWith('import "server-only";')).toBe(true);
    expect(source).not.toMatch(
      /(?:react|next\/|supabase|provider|repository|fetch\(|cookies\(|headers\(|process\.env|localStorage|sessionStorage)/i,
    );
    expect(source).not.toContain("JSON.stringify(input)");
    expect(source).not.toMatch(/console\.(?:log|warn|error)/);
    expect(barrel).not.toContain("explorerSafeContext");
  });
});

// Chat step slice S3 (2026-11-03): the saved Compass and Waypoint section.
const COMPASS_IDS = {
  priority: "c0000000-0000-4000-8000-000000000001",
  unplaced: "c0000000-0000-4000-8000-000000000002",
  other: "c0000000-0000-4000-8000-000000000003",
  formed: "d0000000-0000-4000-8000-000000000001",
  reached: "d0000000-0000-4000-8000-000000000002",
} as const;
function compassSection(): Record<string, unknown> {
  return {
    version: EXPLORER_COMPASS_CONTEXT_VERSION, mode: "legacy_read_only",
    topics: [], messageRefs: { history: [], immediate: "now" },
    capacity: { originalsRemaining: 0, topicSlotsRemaining: 0, visibleSlotsRemaining: 0 },
    points: [
      { id: COMPASS_IDS.priority, label: " Money worries ", order: 0, formation: "saved", anchor: "apex", emphasis: 3 },
      { id: COMPASS_IDS.unplaced, label: "Sleep", order: 1, formation: "saved", anchor: null, emphasis: null },
      { id: COMPASS_IDS.other, label: "Family", order: 2, formation: "saved", anchor: null, emphasis: 1 },
    ],
    priorityId: null,
    attentionId: COMPASS_IDS.unplaced,
    recentRoute: [
      { kind: "attention_changed", pointId: COMPASS_IDS.other, label: " Family ", actor: "explorer", awaitingReply: false },
      { kind: "attention_changed", pointId: COMPASS_IDS.unplaced, label: "Sleep", actor: "explorer", awaitingReply: false },
    ],
    waypoints: [
      { id: COMPASS_IDS.formed, title: "Find a calmer morning", destination: "Find a calmer morning",
        meaning: "Mornings set\r\nmy whole day", arrivalSignal: "Two calm mornings a week", stage: "formed", reachedEvidence: null },
      { id: COMPASS_IDS.reached, title: "Walk after dinner", destination: "Walk after dinner",
        meaning: "It clears my head", arrivalSignal: "Three walks in a week", stage: "reached", reachedEvidence: " Four walks " },
    ],
    drafts: [], offers: [], reachedOfferedWaypointIds: [], immediateMessageIsReplyChoice: false,
  };
}
// Message times (item 2): an ordinary reply's context always carries the time section beside the Compass section.
// validInput() has one earlier message (order 0), so the section has one entry.
function timeSection(): Record<string, unknown> {
  return { version: "explorer-time-context.v1", messages: [{ order: 0, sentAt: "2026-12-02T21:26:54Z" }],
    immediate: { sentAt: "2026-12-02T21:40:00Z" }, backAfterThirtyMinutes: false, setDown: [] };
}
function compassInput(): Record<string, unknown> {
  return { ...validInput(), contractVersion: EXPLORER_COMPASS_TIME_CONTEXT_CONTRACT_VERSION, compassContext: compassSection(),
    timeContext: timeSection() };
}
function withTime(change: (section: Record<string, unknown>) => void): Record<string, unknown> {
  const input = compassInput();
  change(input.timeContext as Record<string, unknown>);
  return input;
}
function withCompass(change: (section: Record<string, unknown>) => void): Record<string, unknown> {
  const input = compassInput();
  change(input.compassContext as Record<string, unknown>);
  return input;
}
function at(section: Record<string, unknown>, key: string, index: number): Record<string, unknown> {
  return (section[key] as Record<string, unknown>[])[index];
}

describe("Chat step slice S3 saved Compass and Waypoint section", () => {
  it("S7a carries one private draft with normalized nullable text and freezes it", () => {
    const draft = { id: "e0000000-0000-4000-8000-000000000001", title: "  A calmer morning  ",
      destination: "One\r\nTwo", whyItMatters: null, arrivalSignal: "A visible arrival", suggestedInPreviousReply: false };
    const context = assembleExplorerSafeContext(withCompass(section => { section.drafts = [draft]; })).context;
    expect(context.compassContext?.drafts).toEqual([{ ...draft, title: "A calmer morning", destination: "One\nTwo" }]);
    expect(Object.isFrozen(context.compassContext?.drafts[0])).toBe(true);
  });
  it("S7a refuses a second draft, source collisions and hidden confirmation metadata", () => {
    const draft = { id: "e0000000-0000-4000-8000-000000000001", title: null, destination: null, whyItMatters: null, arrivalSignal: null, suggestedInPreviousReply: false };
    expectCode(withCompass(section => { section.drafts = [draft, { ...draft, id: "e0000000-0000-4000-8000-000000000002" }]; }),
      "explorer_context_invalid_envelope");
    expectCode(withCompass(section => { section.drafts = [{ ...draft, id: COMPASS_IDS.priority }]; }), "explorer_context_duplicate_source");
    expectCode(withCompass(section => { section.drafts = [{ ...draft, suggestionMessageId: "hidden" }]; }), "explorer_context_unknown_key");
    expectCode(withCompass(section => { section.drafts = [{ ...draft, title: "x".repeat(1001) }]; }), "explorer_context_text_limit_exceeded");
  });
  it("S4 preserves the paired attention actor and next-reply eligibility without changing historical bytes", () => {
    const input = withCompass(section => {
      Object.assign(at(section, "recentRoute", 0), { actor: "virtual_guide", awaitingReply: false });
      Object.assign(at(section, "recentRoute", 1), { actor: "explorer", awaitingReply: true });
    });
    const route = assembleExplorerSafeContext(input).context.compassContext?.recentRoute;
    expect(route).toEqual([
      { kind: "attention_changed", pointId: COMPASS_IDS.other, label: "Family", actor: "virtual_guide", awaitingReply: false },
      { kind: "attention_changed", pointId: COMPASS_IDS.unplaced, label: "Sleep", actor: "explorer", awaitingReply: true },
    ]);
    expect(Object.isFrozen(route?.[1])).toBe(true);
    expect(assembleExplorerSafeContext(compassInput()).context.compassContext?.recentRoute[0].actor).toBe("explorer");
  });

  it.each([
    { actor: "explorer" }, { awaitingReply: false }, { actor: "admin", awaitingReply: false },
    { actor: "explorer", awaitingReply: "true" }, { actor: "virtual_guide", awaitingReply: true },
  ])("S4 refuses incomplete or contradictory attention provenance (%j)", extra => {
    expectCode(withCompass(section => { delete at(section, "recentRoute", 1).actor; delete at(section, "recentRoute", 1).awaitingReply; Object.assign(at(section, "recentRoute", 1), extra); }), Object.keys(extra).length === 1 ? "explorer_context_missing_required_layer" : "explorer_context_invalid_envelope");
  });

  it("S4 refuses acknowledging an older move when the recent Route contains a newer one", () => {
    expectCode(withCompass(section => {
      Object.assign(at(section, "recentRoute", 0), { actor: "explorer", awaitingReply: true });
    }), "explorer_context_invalid_envelope");
  });

  it("S3-01 serializes the section after approvedContinuity with exact key order and normalized text", () => {
    const result = assembleExplorerSafeContext(compassInput());
    expect(Object.keys(result.context)).toEqual([
      "contractVersion", "aiRole", "actorRoleContext", "globalPolicy", "roleBehavior", "crisisBehavior",
      "methodologyContext", "sessionContext", "approvedContinuity", "compassContext", "timeContext",
      "currentSessionMessages", "immediateExplorerMessage", "outputRequirements",
    ]);
    const section = JSON.stringify(result.context.compassContext);
    expect(section).toBe(
      '{"version":"explorer-compass-context.v9","mode":"legacy_read_only","topics":[],"messageRefs":{"history":[],"immediate":"now"},"capacity":{"originalsRemaining":0,"topicSlotsRemaining":0,"visibleSlotsRemaining":0},"points":[' +
      '{"id":"c0000000-0000-4000-8000-000000000001","label":"Money worries","order":0,"formation":"saved","anchor":"apex","emphasis":3},' +
      '{"id":"c0000000-0000-4000-8000-000000000002","label":"Sleep","order":1,"formation":"saved","anchor":null,"emphasis":null},' +
      '{"id":"c0000000-0000-4000-8000-000000000003","label":"Family","order":2,"formation":"saved","anchor":null,"emphasis":1}],' +
      '"priorityId":null,"attentionId":"c0000000-0000-4000-8000-000000000002",' +
      '"recentRoute":[{"kind":"attention_changed","pointId":"c0000000-0000-4000-8000-000000000003","label":"Family","actor":"explorer","awaitingReply":false},' +
      '{"kind":"attention_changed","pointId":"c0000000-0000-4000-8000-000000000002","label":"Sleep","actor":"explorer","awaitingReply":false}],' +
      '"waypoints":[{"id":"d0000000-0000-4000-8000-000000000001","title":"Find a calmer morning","destination":"Find a calmer morning",' +
      '"meaning":"Mornings set\\nmy whole day","arrivalSignal":"Two calm mornings a week","stage":"formed","reachedEvidence":null},' +
      '{"id":"d0000000-0000-4000-8000-000000000002","title":"Walk after dinner","destination":"Walk after dinner",' +
      '"meaning":"It clears my head","arrivalSignal":"Three walks in a week","stage":"reached","reachedEvidence":"Four walks"}],' +
      '"drafts":[],"offers":[],"reachedOfferedWaypointIds":[],"immediateMessageIsReplyChoice":false}',
    );
    expect(result.serialized).toContain(`"approvedContinuity":${JSON.stringify(result.context.approvedContinuity)},"compassContext":${section},"timeContext":${JSON.stringify(timeSection())},"currentSessionMessages":`);
    expect(Object.isFrozen(result.context.compassContext?.points[0])).toBe(true);
  });

  it("S3-02 keeps the earlier envelope byte-for-byte when no section is supplied", () => {
    const result = assembleExplorerSafeContext(validInput());
    expect(Object.hasOwn(result.context, "compassContext")).toBe(false);
    expect(result.serialized).not.toContain("compassContext");
  });

  it("S3-03 ties the section to its contract version both ways", () => {
    const missing = compassInput();
    delete missing.compassContext;
    expectCode(missing, "explorer_context_invalid_envelope");
    expectCode({ ...validInput(), compassContext: compassSection() }, "explorer_context_invalid_envelope");
    expectCode({ ...compassInput(), contractVersion: "wi007-v0.1+onboarding-fields-v2" }, "explorer_context_invalid_envelope");
  });

  it("S3-04 accepts an empty saved Compass and a needle on an unplaced point", () => {
    const empty = withCompass(section => { section.points = []; section.priorityId = null; section.attentionId = null;
      section.recentRoute = []; section.waypoints = []; });
    expect(assembleExplorerSafeContext(empty).context.compassContext).toEqual({ version: EXPLORER_COMPASS_CONTEXT_VERSION, mode: "legacy_read_only",
      topics: [], messageRefs: { history: [], immediate: "now" },
      capacity: { originalsRemaining: 0, topicSlotsRemaining: 0, visibleSlotsRemaining: 0 },
      points: [], priorityId: null, attentionId: null, recentRoute: [], waypoints: [], drafts: [], offers: [],
      reachedOfferedWaypointIds: [], immediateMessageIsReplyChoice: false });
    const unplaced = assembleExplorerSafeContext(compassInput()).context.compassContext;
    expect(unplaced?.attentionId).toBe(COMPASS_IDS.unplaced);
    expect(unplaced?.points.find(point => point.id === unplaced.attentionId)?.anchor).toBeNull();
  });

  it.each([
    ["an extra section key", (s: Record<string, unknown>) => { s.extra = []; }, "explorer_context_unknown_key"],
    ["a missing section key", (s: Record<string, unknown>) => { delete s.drafts; }, "explorer_context_missing_required_layer"],
    ["another section version", (s: Record<string, unknown>) => { s.version = "explorer-compass-context.v3"; }, "explorer_context_invalid_envelope"],
    ["a malformed draft", (s: Record<string, unknown>) => { s.drafts = [{ label: "Draft" }]; }, "explorer_context_unknown_key"],
    ["an arranged forming point", (s: Record<string, unknown>) => { at(s, "points", 1).formation = "forming"; 
      at(s, "points", 1).anchor = "upper_left"; at(s, "points", 1).emphasis = 1; s.recentRoute = []; }, "explorer_context_invalid_envelope"],
    ["an unknown anchor", (s: Record<string, unknown>) => { at(s, "points", 1).anchor = "center"; at(s, "points", 1).emphasis = 1; }, "explorer_context_invalid_envelope"],
    ["an anchor without emphasis", (s: Record<string, unknown>) => { at(s, "points", 1).anchor = "lower_center"; }, "explorer_context_invalid_envelope"],
    ["a duplicate anchor", (s: Record<string, unknown>) => { at(s, "points", 2).anchor = "apex"; }, "explorer_context_invalid_envelope"],
    ["an emphasis score outside 1 to 3", (s: Record<string, unknown>) => { at(s, "points", 0).emphasis = 4; }, "explorer_context_invalid_envelope"],
    ["a duplicate point", (s: Record<string, unknown>) => { at(s, "points", 1).id = COMPASS_IDS.priority; }, "explorer_context_duplicate_source"],
    ["a gap in point order", (s: Record<string, unknown>) => { at(s, "points", 2).order = 3; }, "explorer_context_invalid_order"],
    ["a Priority that is not a current point", (s: Record<string, unknown>) => { s.priorityId = COMPASS_IDS.formed; }, "explorer_context_invalid_envelope"],
    ["a needle that is not a current point", (s: Record<string, unknown>) => { s.attentionId = COMPASS_IDS.reached; }, "explorer_context_invalid_envelope"],
    // Round 2 (2026-11-03): the recent Route gives needle moves only; Priority changes are refused.
    ["a Priority confirmation in the recent Route", (s: Record<string, unknown>) => { at(s, "recentRoute", 0).kind = "priority_confirmed"; }, "explorer_context_invalid_envelope"],
    ["a Priority reorientation in the recent Route", (s: Record<string, unknown>) => { at(s, "recentRoute", 0).kind = "priority_reoriented"; }, "explorer_context_invalid_envelope"],
    ["a category Route event", (s: Record<string, unknown>) => { at(s, "recentRoute", 0).kind = "category_confirmed"; }, "explorer_context_invalid_envelope"],
    ["an arrangement Route event", (s: Record<string, unknown>) => { at(s, "recentRoute", 0).kind = "arrangement_confirmed"; }, "explorer_context_invalid_envelope"],
    ["a Route event on another point", (s: Record<string, unknown>) => { at(s, "recentRoute", 1).pointId = COMPASS_IDS.formed; }, "explorer_context_invalid_envelope"],
    ["a Route event before-label key", (s: Record<string, unknown>) => { at(s, "recentRoute", 1).beforeLabel = "Old wording"; }, "explorer_context_unknown_key"],
    ["more than five Route events", (s: Record<string, unknown>) => { s.recentRoute = Array.from({ length: 6 }, () => ({ kind: "attention_changed", pointId: COMPASS_IDS.unplaced, label: "Sleep" })); }, "explorer_context_collection_limit_exceeded"],
    ["an unknown Waypoint stage", (s: Record<string, unknown>) => { at(s, "waypoints", 0).stage = "chosen"; }, "explorer_context_invalid_envelope"],
    ["evidence on a formed Waypoint", (s: Record<string, unknown>) => { at(s, "waypoints", 0).reachedEvidence = "Evidence"; }, "explorer_context_invalid_envelope"],
    ["a reached Waypoint without evidence", (s: Record<string, unknown>) => { at(s, "waypoints", 1).reachedEvidence = null; }, "explorer_context_invalid_text"],
    ["a Waypoint id reused by a point", (s: Record<string, unknown>) => { at(s, "waypoints", 0).id = COMPASS_IDS.other; }, "explorer_context_duplicate_source"],
    ["an empty Waypoint title", (s: Record<string, unknown>) => { at(s, "waypoints", 0).title = "  "; }, "explorer_context_invalid_text"],
    ["a point label over 160 characters", (s: Record<string, unknown>) => { at(s, "points", 1).label = "x".repeat(161); }, "explorer_context_text_limit_exceeded"],
    ["Waypoint text over 1000 characters", (s: Record<string, unknown>) => { at(s, "waypoints", 0).meaning = "x".repeat(1001); }, "explorer_context_text_limit_exceeded"],
    ["more than 24 points", (s: Record<string, unknown>) => { s.points = Array.from({ length: 25 }, (_, order) => ({ id: `e0000000-0000-4000-8000-${String(order).padStart(12, "0")}`, label: `Point ${order}`, order, formation: "saved", anchor: null, emphasis: null })); s.priorityId = null; s.attentionId = null; s.recentRoute = []; }, "explorer_context_collection_limit_exceeded"],
    ["more than 20 Waypoints", (s: Record<string, unknown>) => { s.waypoints = Array.from({ length: 21 }, (_, index) => ({ id: `f0000000-0000-4000-8000-${String(index).padStart(12, "0")}`, title: "T", destination: "T", meaning: "M", arrivalSignal: "A", stage: "formed", reachedEvidence: null })); }, "explorer_context_collection_limit_exceeded"],
    // Kept strict and pinned (reported for the demo): a zero-width joiner, as in some emoji
    // sequences, is refused here like in every other context text.
    ["a zero-width joiner in a label", (s: Record<string, unknown>) => { at(s, "points", 1).label = "Sle\u200dep"; }, "explorer_context_invalid_text"],
    ["a tab in Waypoint text", (s: Record<string, unknown>) => { at(s, "waypoints", 0).meaning = "Mornings\tset"; }, "explorer_context_invalid_text"],
  ])("S3-05 refuses %s", (_name, change, code) => {
    expectCode(withCompass(change), code);
  });
});

describe("CV ordinary context choice marker", () => {
  it.each([false, true])("requires and preserves the boolean marker %s", immediateMessageIsReplyChoice => {
    const result = assembleExplorerSafeContext(withCompass(section => { section.immediateMessageIsReplyChoice = immediateMessageIsReplyChoice; }));
    expect(result.context.compassContext!.immediateMessageIsReplyChoice).toBe(immediateMessageIsReplyChoice);
    expect(Object.isFrozen(result.context.compassContext)).toBe(true);
  });
  it.each([undefined, null, "true", 1, {}, []])("rejects a missing or non-boolean marker %j", marker => {
    expectCode(withCompass(section => {
      section.immediateMessageIsReplyChoice = marker;
      if (marker === undefined) delete section.immediateMessageIsReplyChoice;
    }), marker === undefined ? "explorer_context_missing_required_layer" : "explorer_context_invalid_envelope");
  });
  it.each(["v5", "v6"])("rejects the retired %s section and marker outside the ordinary section", version => {
    expectCode(withCompass(section => { section.version = "explorer-compass-context." + version; }), "explorer_context_invalid_envelope");
    expectCode({ ...validInput(), immediateMessageIsReplyChoice: true }, "explorer_context_unknown_key");
  });
});

describe("S5 forming Compass context", () => {
  it.each([false, true])("S7b requires and preserves the draft preceding-reply signal %s", suggestedInPreviousReply => {
    const result = assembleExplorerSafeContext(withCompass(section => {
      section.drafts = [{ id: "f5120000-0000-4000-8000-000000000901", title: "A calmer morning",
        destination: null, whyItMatters: null, arrivalSignal: null, suggestedInPreviousReply }];
    }));
    expect(result.context.compassContext!.drafts[0].suggestedInPreviousReply).toBe(suggestedInPreviousReply);
    expect(Object.isFrozen(result.context.compassContext!.drafts[0])).toBe(true);
  });
  it.each([undefined, null, "true", 1, {}, []])("S7b refuses a missing or non-boolean draft signal %j", signal => {
    const input = withCompass(section => {
      section.drafts = [{ id: "f5120000-0000-4000-8000-000000000901", title: "A calmer morning",
        destination: null, whyItMatters: null, arrivalSignal: null, suggestedInPreviousReply: signal }];
      if (signal === undefined) delete at(section, "drafts", 0).suggestedInPreviousReply;
    });
    expectCode(input, signal === undefined ? "explorer_context_missing_required_layer" : "explorer_context_invalid_envelope");
  });
  it("Lane 7 refuses the previous section version under compass-v7", () => {
    expectCode(withCompass(section => { section.version = "explorer-compass-context.v5"; }), "explorer_context_invalid_envelope");
  });
  it("S7b refuses the previous section version under compass-v7", () => {
    expectCode(withCompass(section => { section.version = "explorer-compass-context.v4"; }), "explorer_context_invalid_envelope");
  });
  it.each([undefined, null, false, true, "true", 1, {}, []])("v8 refuses forming point metadata %j", signal => {
    expectCode(withCompass(section => {
      Object.assign(at(section, "points", 1), { formation: "forming" });
      if (signal !== undefined) at(section, "points", 1).suggestedInPreviousReply = signal;
      section.recentRoute = [];
    }), signal === undefined ? "explorer_context_invalid_envelope" : "explorer_context_unknown_key");
  });
  it.each([false, true])("v8 refuses preceding-reply metadata on saved points %s", signal => {
    expectCode(withCompass(section => { at(section, "points", 0).suggestedInPreviousReply = signal; }), "explorer_context_unknown_key");
  });

  it.each(["compass-v1", "compass-v2", "compass-v3", "compass-v4", "compass-v5", "compass-v6", "compass-v7", "compass-v8", "compass-v10"])("Lane 7 refuses the retired or unknown %s with or without a section", revision => {
    const input: Record<string, unknown> = { ...compassInput(), contractVersion: "wi007-v0.1+onboarding-fields-v2+" + revision };
    expectCode(input, "explorer_context_invalid_envelope");
    delete input.compassContext;
    expectCode(input, "explorer_context_invalid_envelope");
  });

  it("S6b refuses the previous section version under the new root revision", () => {
    expectCode(withCompass(section => { section.version = "explorer-compass-context.v2"; }),
      "explorer_context_invalid_envelope");
  });

  it("v8 refuses legacy forming targets and their transient acknowledgments", () => {
    expectCode(withCompass(section => {
      at(section, "points", 1).formation = "forming"; section.recentRoute = [];
    }), "explorer_context_invalid_envelope");
  });
  it.each(["already answered", "Virtual Guide move", "earlier wording", "another attention", "older move"])(
    "refuses a forming acknowledgment with %s", invalid => {
      expectCode(withCompass(section => {
        at(section, "points", 1).formation = "forming";
        Object.assign(at(section, "recentRoute", 1), { actor: "explorer", awaitingReply: true });
        if (invalid === "already answered") at(section, "recentRoute", 1).awaitingReply = false;
        if (invalid === "Virtual Guide move") Object.assign(at(section, "recentRoute", 1), { actor: "virtual_guide", awaitingReply: false });
        if (invalid === "earlier wording") at(section, "recentRoute", 1).label = "Earlier rest";
        if (invalid === "another attention") section.attentionId = COMPASS_IDS.other;
        if (invalid === "older move") (section.recentRoute as unknown[]).push({ kind: "attention_changed",
          pointId: COMPASS_IDS.other, label: "Family", actor: "explorer", awaitingReply: false });
      }), "explorer_context_invalid_envelope");
    },
  );
  it("refuses a forming Priority before the Explorer confirms the wording", () => {
    expectCode(withCompass(section => {
      at(section, "points", 1).formation = "forming"; at(section, "points", 1).suggestedInPreviousReply = false; section.priorityId = COMPASS_IDS.unplaced; section.recentRoute = [];
    }), "explorer_context_invalid_envelope");
  });
  it.each(["proposed", "confirmed", "rejected", null, undefined])("refuses storage or unknown formation status %s", formation => {
    expectCode(withCompass(section => { at(section, "points", 1).formation = formation; }), "explorer_context_invalid_envelope");
  });
});
describe("automatic Compass policy boundaries", () => {
  it.each(["globalPolicy", "crisisBehavior"])("accepts 20000 and refuses 20001 characters for %s", field => {
    const input = validInput();
    input[field] = { version: "test.v1", text: "x".repeat(20000) };
    expect(assembleExplorerSafeContext(input).serialized).toContain("x".repeat(20000));
    input[field] = { version: "test.v1", text: "x".repeat(20001) };
    expectCode(input, "explorer_context_text_limit_exceeded");
  });
});
describe("offers build step 2: the role text's own limit", () => {
  it("accepts 27000 and refuses 27001 characters for roleBehavior, by the constant and by the figure", () => {
    expect(EXPLORER_SAFE_CONTEXT_LIMITS.roleBehaviorTextCharacters).toBe(27000);
    expect(EXPLORER_SAFE_CONTEXT_LIMITS.policyTextCharacters).toBe(20000);
    expect(EXPLORER_SAFE_CONTEXT_LIMITS.methodologyTextCharacters).toBe(24000);
    const input = validInput();
    input.roleBehavior = { version: "test.v1", text: "x".repeat(27000) };
    expect(assembleExplorerSafeContext(input).serialized).toContain("x".repeat(27000));
    input.roleBehavior = { version: "test.v1", text: "x".repeat(27001) };
    expectCode(input, "explorer_context_text_limit_exceeded");
  });
  it("keeps the role figure out of the policy and crisis texts in the ordinary (section) envelope too", () => {
    for (const field of ["globalPolicy", "crisisBehavior"]) {
      const input = compassInput();
      input[field] = { version: "test.v1", text: "x".repeat(20001) };
      expectCode(input, "explorer_context_text_limit_exceeded");
    }
    const role = compassInput();
    role.roleBehavior = { version: "test.v1", text: "x".repeat(27000) };
    expect(() => assembleExplorerSafeContext(role)).not.toThrow();
  });
});
describe("offers build step 2: saved offers in the v9 section", () => {
  const OFFER = "e1000000-0000-4000-8000-000000000001";
  const change = () => ({ id: OFFER, kind: "change", waypointId: COMPASS_IDS.formed, stage: "formed",
    suggestedInPreviousReply: true, title: "  A synthetic title ", destination: "One\r\nTwo",
    whyItMatters: "Synthetic meaning", arrivalSignal: "Synthetic signal" });
  const reached = () => ({ id: OFFER, kind: "reached", waypointId: COMPASS_IDS.formed, stage: "formed",
    suggestedInPreviousReply: false, evidence: " Synthetic arrival. " });
  const revisit = () => ({ ...change(), kind: "revisit", waypointId: COMPASS_IDS.reached, stage: "reached" });
  it("pins both version names", () => {
    expect(EXPLORER_COMPASS_CONTEXT_VERSION).toBe("explorer-compass-context.v9");
    expect(EXPLORER_COMPASS_CONTEXT_CONTRACT_VERSION).toBe("wi007-v0.1+onboarding-fields-v2+compass-v9");
  });
  it("carries one waiting offer of each kind with normalized text, in the fixed key order, frozen", () => {
    const changed = assembleExplorerSafeContext(withCompass(section => { section.offers = [change()]; })).context.compassContext!;
    expect(JSON.stringify(changed.offers)).toBe('[{"id":"' + OFFER + '","kind":"change","waypointId":"' + COMPASS_IDS.formed +
      '","stage":"formed","suggestedInPreviousReply":true,"title":"A synthetic title","destination":"One\\nTwo",' +
      '"whyItMatters":"Synthetic meaning","arrivalSignal":"Synthetic signal"}]');
    expect(Object.isFrozen(changed.offers[0])).toBe(true);
    const marked = assembleExplorerSafeContext(withCompass(section => { section.offers = [reached()];
      section.reachedOfferedWaypointIds = [COMPASS_IDS.formed]; })).context.compassContext!;
    expect(JSON.stringify(marked.offers)).toBe('[{"id":"' + OFFER + '","kind":"reached","waypointId":"' + COMPASS_IDS.formed +
      '","stage":"formed","suggestedInPreviousReply":false,"evidence":"Synthetic arrival."}]');
    expect(marked.reachedOfferedWaypointIds).toEqual([COMPASS_IDS.formed]);
    const again = assembleExplorerSafeContext(withCompass(section => { section.offers = [revisit()]; })).context.compassContext!;
    expect(again.offers[0]).toMatchObject({ kind: "revisit", stage: "reached" });
    for (const stage of ["reached", "released"]) {
      expect(() => assembleExplorerSafeContext(withCompass(section => { section.offers = [{ ...revisit(), stage }]; }))).not.toThrow();
    }
    expect(Object.keys(changed)).toEqual(["version", "mode", "topics", "messageRefs", "capacity", "points", "priorityId",
      "attentionId", "recentRoute", "waypoints", "drafts", "offers", "reachedOfferedWaypointIds", "immediateMessageIsReplyChoice"]);
  });
  it("requires both entries and refuses a second offer", () => {
    expectCode(withCompass(section => { delete section.offers; }), "explorer_context_missing_required_layer");
    expectCode(withCompass(section => { delete section.reachedOfferedWaypointIds; }), "explorer_context_missing_required_layer");
    expectCode(withCompass(section => { section.offers = null; }), "explorer_context_invalid_envelope");
    expectCode(withCompass(section => { section.reachedOfferedWaypointIds = {}; }), "explorer_context_invalid_envelope");
    expectCode(withCompass(section => { section.offers = [change(), { ...change(), id: "e1000000-0000-4000-8000-000000000002" }]; }),
      "explorer_context_invalid_envelope");
  });
  it("refuses an offer id that is also a point, a Waypoint, a forming Waypoint, a history message, the immediate message or a topic", () => {
    const draft = { id: "e0000000-0000-4000-8000-000000000001", title: null, destination: null, whyItMatters: null,
      arrivalSignal: null, suggestedInPreviousReply: false };
    for (const id of [COMPASS_IDS.priority, COMPASS_IDS.formed, draft.id, IDS.history, IDS.immediate]) {
      expectCode(withCompass(section => { section.drafts = [draft]; section.offers = [{ ...change(), id }]; }),
        "explorer_context_duplicate_source");
    }
    expectCode(withCompass(section => { section.mode = "automatic"; section.points = []; section.attentionId = null;
      section.recentRoute = []; section.capacity = { originalsRemaining: 24, topicSlotsRemaining: 23, visibleSlotsRemaining: 8 };
      section.topics = [{ id: OFFER, label: "Synthetic topic", pointId: null, supportCount: 1, countedRefs: [] }];
      section.offers = [change()]; }), "explorer_context_invalid_envelope");
  });
  it.each([
    ["an unknown kind", { kind: "release" }, "explorer_context_invalid_envelope"],
    ["a missing kind", { kind: undefined }, "explorer_context_invalid_envelope"],
    ["a hidden status", { status: "proposed" }, "explorer_context_unknown_key"],
    ["a carrying reply id", { suggestionMessageId: IDS.history }, "explorer_context_unknown_key"],
    ["evidence on a change", { evidence: "Synthetic words" }, "explorer_context_unknown_key"],
    ["a non-boolean signal", { suggestedInPreviousReply: "true" }, "explorer_context_invalid_envelope"],
    ["an unknown stage", { stage: "chosen" }, "explorer_context_invalid_envelope"],
    ["a change of a Reached Waypoint", { stage: "reached" }, "explorer_context_invalid_envelope"],
    ["a malformed target id", { waypointId: "not-an-id" }, "explorer_context_invalid_envelope"],
    ["a malformed id", { id: "not-an-id" }, "explorer_context_invalid_envelope"],
    ["a blank title", { title: "   " }, "explorer_context_invalid_text"],
    ["an oversized part", { arrivalSignal: "x".repeat(1001) }, "explorer_context_text_limit_exceeded"],
    ["a null part", { destination: null }, "explorer_context_invalid_text"],
  ] as const)("refuses %s", (_name, change_, code) => {
    expectCode(withCompass(section => { section.offers = [{ ...change(), ...change_ }]; }), code);
  });
  it("refuses a missing part, a Reached offer with wording, a revisit of a Waypoint in progress and oversized evidence", () => {
    expectCode(withCompass(section => { const offer: Record<string, unknown> = change(); delete offer.title; section.offers = [offer]; }),
      "explorer_context_missing_required_layer");
    expectCode(withCompass(section => { section.offers = [{ ...reached(), title: "Synthetic" }]; }), "explorer_context_unknown_key");
    expectCode(withCompass(section => { section.offers = [{ ...reached(), stage: "released" }]; }), "explorer_context_invalid_envelope");
    expectCode(withCompass(section => { section.offers = [{ ...revisit(), stage: "formed" }]; }), "explorer_context_invalid_envelope");
    expectCode(withCompass(section => { section.offers = [{ ...reached(), evidence: "x".repeat(1001) }]; }), "explorer_context_text_limit_exceeded");
    expect(() => assembleExplorerSafeContext(withCompass(section => { section.offers = [{ ...reached(), evidence: "x".repeat(1000) }]; }))).not.toThrow();
  });
  it("accepts only known, distinct Waypoint ids in the Waypoints' own order for the Reached-offered list", () => {
    const both = assembleExplorerSafeContext(withCompass(section => {
      section.reachedOfferedWaypointIds = [COMPASS_IDS.formed, COMPASS_IDS.reached]; })).context.compassContext!;
    expect(both.reachedOfferedWaypointIds).toEqual([COMPASS_IDS.formed, COMPASS_IDS.reached]);
    for (const ids of [[COMPASS_IDS.reached, COMPASS_IDS.formed], [COMPASS_IDS.formed, COMPASS_IDS.formed],
      [COMPASS_IDS.priority], [OFFER], ["not-an-id"], [null]]) {
      expectCode(withCompass(section => { section.reachedOfferedWaypointIds = ids; }), "explorer_context_invalid_envelope");
    }
  });
  it("keeps the classification-only envelope free of offers", () => {
    const result = assembleExplorerSafeContext({ ...validInput(), contractVersion: "wi007-v0.1+onboarding-fields-v2" });
    expect(result.serialized).not.toContain("offers");
    expect(result.serialized).not.toContain("reachedOfferedWaypointIds");
  });
});

// Message times (item 2, Paul's answers of 2026-12-14 to his test of 2026-12-02).
describe("message times: the time section of an ordinary reply's context", () => {
  it("pins the section version, the two contract versions and the thirty-minute figure", () => {
    expect(EXPLORER_TIME_CONTEXT_VERSION).toBe("explorer-time-context.v1");
    expect(EXPLORER_COMPASS_TIME_CONTEXT_CONTRACT_VERSION).toBe("wi007-v0.1+onboarding-fields-v2+compass-v9+time-v1");
    expect(EXPLORER_MEMORY_TIME_CONTEXT_CONTRACT_VERSION).toBe("wi007-v0.1+onboarding-fields-v2+compass-v9+memory-v1+time-v1");
    expect(EXPLORER_MEMORY_TIME_CONTEXT_CONTRACT_VERSION.length).toBeLessThanOrEqual(EXPLORER_SAFE_CONTEXT_LIMITS.versionLabelCharacters);
    expect(EXPLORER_TIME_CONTEXT_RETURN_SECONDS).toBe(1800);
  });
  it("serializes the section directly after the Compass section, in the fixed key order, frozen", () => {
    const shuffled = compassInput();
    shuffled.timeContext = { setDown: [], backAfterThirtyMinutes: false, immediate: { sentAt: "2026-12-02T21:40:00Z" },
      messages: [{ sentAt: "2026-12-02T21:26:54Z", order: 0 }], version: "explorer-time-context.v1" };
    const result = assembleExplorerSafeContext(shuffled);
    expect(JSON.stringify(result.context.timeContext)).toBe(
      '{"version":"explorer-time-context.v1","messages":[{"order":0,"sentAt":"2026-12-02T21:26:54Z"}],' +
      '"immediate":{"sentAt":"2026-12-02T21:40:00Z"},"backAfterThirtyMinutes":false,"setDown":[]}');
    expect(result.serialized).toContain('"immediateMessageIsReplyChoice":false},"timeContext":{"version":"explorer-time-context.v1"');
    expect(result.serialized).toContain('"setDown":[]},"currentSessionMessages":[');
    expect(Object.isFrozen(result.context.timeContext)).toBe(true);
    expect(Object.isFrozen(result.context.timeContext?.messages[0])).toBe(true);
  });
  it("requires the section under the two new versions and refuses it under every other", () => {
    const missing = compassInput(); delete missing.timeContext;
    expectCode(missing, "explorer_context_invalid_envelope");
    // The base version (classification-only requests, AV2) never carries it.
    expectCode({ ...validInput(), contractVersion: "wi007-v0.1+onboarding-fields-v2", timeContext: timeSection() }, "explorer_context_invalid_envelope");
    expectCode({ ...validInput(), timeContext: timeSection() }, "explorer_context_invalid_envelope");
    // Without the Compass section the new version is refused too.
    const noCompass = compassInput(); delete noCompass.compassContext;
    expectCode(noCompass, "explorer_context_invalid_envelope");
    // The memory version with times needs the memory section.
    expectCode({ ...compassInput(), contractVersion: EXPLORER_MEMORY_TIME_CONTEXT_CONTRACT_VERSION }, "explorer_context_invalid_envelope");
  });
  it.each([EXPLORER_COMPASS_CONTEXT_CONTRACT_VERSION, EXPLORER_MEMORY_CONTEXT_CONTRACT_VERSION,
    "wi007-v0.1+onboarding-fields-v2+compass-v9+time-v2", "wi007-v0.1+onboarding-fields-v2+compass-v9+memory-v1+time-v2",
    "wi007-v0.1+onboarding-fields-v2+compass-v9+time-v1+memory-v1"])("refuses the older or unknown ordinary-reply version %s", version => {
    expect(EXPLORER_COMPASS_CONTEXT_CONTRACT_VERSION).toBe("wi007-v0.1+onboarding-fields-v2+compass-v9");
    expect(EXPLORER_MEMORY_CONTEXT_CONTRACT_VERSION).toBe("wi007-v0.1+onboarding-fields-v2+compass-v9+memory-v1");
    const withSection: Record<string, unknown> = { ...compassInput(), contractVersion: version };
    expectCode(withSection, "explorer_context_invalid_envelope");
    delete withSection.timeContext;
    expectCode(withSection, "explorer_context_invalid_envelope");
    delete withSection.compassContext;
    expectCode(withSection, "explorer_context_invalid_envelope");
  });
  it.each<[string, (section: Record<string, unknown>) => void, string]>([
    ["an extra key", section => { section.timeZone = "America/Chicago"; }, "explorer_context_unknown_key"],
    ["an offset key", section => { section.utcOffsetMinutes = -360; }, "explorer_context_unknown_key"],
    ["a missing version", section => { delete section.version; }, "explorer_context_missing_required_layer"],
    ["a missing messages list", section => { delete section.messages; }, "explorer_context_missing_required_layer"],
    ["a missing immediate time", section => { delete section.immediate; }, "explorer_context_missing_required_layer"],
    ["a missing flag", section => { delete section.backAfterThirtyMinutes; }, "explorer_context_missing_required_layer"],
    ["a missing set-down list", section => { delete section.setDown; }, "explorer_context_missing_required_layer"],
    ["another version", section => { section.version = "explorer-time-context.v2"; }, "explorer_context_invalid_envelope"],
    ["an extra key on a message entry", section => { (section.messages as Record<string, unknown>[])[0].localTime = "15:26"; }, "explorer_context_unknown_key"],
    ["a message entry without its time", section => { delete (section.messages as Record<string, unknown>[])[0].sentAt; }, "explorer_context_missing_required_layer"],
    ["an extra key on the immediate time", section => { (section.immediate as Record<string, unknown>).order = 1; }, "explorer_context_unknown_key"],
    ["an immediate entry without its time", section => { section.immediate = {}; }, "explorer_context_missing_required_layer"],
    ["an immediate time that is not an object", section => { section.immediate = "2026-12-02T21:40:00Z"; }, "explorer_context_invalid_envelope"],
    ["messages that are not a list", section => { section.messages = {}; }, "explorer_context_invalid_envelope"],
    ["a set-down list that is not a list", section => { section.setDown = null; }, "explorer_context_invalid_envelope"],
  ])("refuses %s", (_name, change, code) => {
    expectCode(withTime(change), code);
  });
  it("refuses a wrong count or order of message entries", () => {
    expectCode(withTime(section => { section.messages = []; }), "explorer_context_invalid_envelope");
    expectCode(withTime(section => { section.messages = [{ order: 0, sentAt: "2026-12-02T21:26:54Z" }, { order: 1, sentAt: "2026-12-02T21:27:00Z" }]; }),
      "explorer_context_invalid_envelope");
    expectCode(withTime(section => { section.messages = [{ order: 1, sentAt: "2026-12-02T21:26:54Z" }]; }), "explorer_context_invalid_envelope");
    expectCode(withTime(section => { section.messages = [{ order: "0", sentAt: "2026-12-02T21:26:54Z" }]; }), "explorer_context_invalid_envelope");
    // Two earlier messages: the entries must follow the messages' order, not the order they were supplied in.
    const two = compassInput();
    const first = (two.currentSessionMessages as Record<string, unknown>[])[0];
    two.currentSessionMessages = [first, { ...first, messageId: "99999999-9999-4999-8999-99999999999a", order: 1, content: "Second." }];
    two.timeContext = { ...timeSection(), messages: [{ order: 0, sentAt: "2026-12-02T21:26:54Z" }, { order: 1, sentAt: "2026-12-02T21:27:10Z" }] };
    expect(assembleExplorerSafeContext(two).context.timeContext?.messages).toHaveLength(2);
    two.timeContext = { ...timeSection(), messages: [{ order: 1, sentAt: "2026-12-02T21:27:10Z" }, { order: 0, sentAt: "2026-12-02T21:26:54Z" }] };
    expectCode(two, "explorer_context_invalid_envelope");
  });
  it.each(["2026-12-02T21:26:54.000Z", "2026-12-02T21:26:54+00:00", "2026-12-02 21:26:54Z", "2026-12-02T21:26Z", "2026-12-02T21:26:54",
    "2026-13-02T21:26:54Z", "2026-02-30T21:26:54Z", "2026-12-02T24:00:00Z", "2026-12-02T21:60:00Z", "2026-12-02T21:26:60Z",
    "", " 2026-12-02T21:26:54Z", 1764710814, null])("refuses the malformed or impossible time %j", value => {
    expectCode(withTime(section => { (section.messages as Record<string, unknown>[])[0].sentAt = value; }), "explorer_context_invalid_envelope");
    expectCode(withTime(section => { (section.immediate as Record<string, unknown>).sentAt = value; }), "explorer_context_invalid_envelope");
  });
  it("refuses a thirty-minute flag that disagrees with the section's own times", () => {
    // 29 minutes 59 seconds: no. 30 minutes exactly: yes.
    const before = withTime(section => { section.immediate = { sentAt: "2026-12-02T21:56:53Z" }; });
    expect(assembleExplorerSafeContext(before).context.timeContext?.backAfterThirtyMinutes).toBe(false);
    expectCode(withTime(section => { section.immediate = { sentAt: "2026-12-02T21:56:53Z" }; section.backAfterThirtyMinutes = true; }),
      "explorer_context_invalid_envelope");
    expectCode(withTime(section => { section.immediate = { sentAt: "2026-12-02T21:56:54Z" }; }), "explorer_context_invalid_envelope");
    const after = withTime(section => { section.immediate = { sentAt: "2026-12-02T21:56:54Z" }; section.backAfterThirtyMinutes = true; });
    expect(assembleExplorerSafeContext(after).context.timeContext?.backAfterThirtyMinutes).toBe(true);
    expectCode(withTime(section => { section.backAfterThirtyMinutes = "false"; }), "explorer_context_invalid_envelope");
    expectCode(withTime(section => { section.backAfterThirtyMinutes = null; }), "explorer_context_invalid_envelope");
    // No earlier message: always no.
    const none = compassInput(); none.currentSessionMessages = [];
    none.timeContext = { ...timeSection(), messages: [] };
    expect(assembleExplorerSafeContext(none).context.timeContext?.backAfterThirtyMinutes).toBe(false);
    none.timeContext = { ...timeSection(), messages: [], backAfterThirtyMinutes: true };
    expectCode(none, "explorer_context_invalid_envelope");
  });
  it("works the flag out across midnight, a month end and a year end", () => {
    expect(explorerBackAfterThirtyMinutes("2026-12-02T23:45:00Z", "2026-12-03T00:14:59Z")).toBe(false);
    expect(explorerBackAfterThirtyMinutes("2026-12-02T23:45:00Z", "2026-12-03T00:15:00Z")).toBe(true);
    expect(explorerBackAfterThirtyMinutes("2027-02-28T23:50:00Z", "2027-03-01T00:20:00Z")).toBe(true);
    expect(explorerBackAfterThirtyMinutes("2026-12-31T23:59:59Z", "2027-01-01T00:29:58Z")).toBe(false);
    expect(explorerBackAfterThirtyMinutes(null, "2027-01-01T00:29:58Z")).toBe(false);
    // An immediate time before the last message (clocks that differ) is simply "no".
    expect(explorerBackAfterThirtyMinutes("2026-12-02T21:26:54Z", "2026-12-02T21:26:50Z")).toBe(false);
    expect(() => explorerBackAfterThirtyMinutes("2026-12-02T21:26:54Z", "soon")).toThrow(ExplorerSafeContextValidationError);
    expect(() => explorerBackAfterThirtyMinutes("yesterday", "2026-12-02T21:26:54Z")).toThrow(ExplorerSafeContextValidationError);
  });
  it("refuses any set-down entry when there is no memory section", () => {
    expectCode(withTime(section => { section.setDown = [{ stopRef: "s1", earlierDay: null }]; }), "explorer_context_invalid_envelope");
  });
});
