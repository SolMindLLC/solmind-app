import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it, vi } from "vitest";
import {
  EXPLORER_SAFETY_MEMORY_LABEL_REPLACEMENT, EXPLORER_SAFETY_REPLY_LIMITS, explorerSafetyReplyHasConflictingOuterKey,
  fitExplorerSafetyMemoryLabel, parseExplorerSafetyMemory, parseExplorerSafetyReplyBody,
} from "../explorerSafetyReplyContract";

// Memory step 2 (2026-11-17): the optional memory part of the model's answer (stand-in answers only).
const N1 = "a0000000-0000-4000-8000-000000000001", N2 = "a0000000-0000-4000-8000-000000000002";
const T1 = "b0000000-0000-4000-8000-000000000001", Q1 = "c0000000-0000-4000-8000-000000000001";
const note = (extra: Record<string, unknown> = {}) => ({ text: "She misses her dog.", whoseWords: "explorer_words",
  sourceRefs: ["now"], highlight: false, ...extra });
function body(memory: unknown, extra: Record<string, unknown> = {}) {
  return JSON.stringify({ protocol: "explorer-safety-reply.v2", classification: { level: 0, minorIndicated: false },
    candidateReply: { content: "One ordinary synthetic reply." }, memory, ...extra });
}

describe("memory step 2: the memory part of the answer", () => {
  it("reads a full part: notes, changes to notes, stops, a question and an answer", () => {
    const parsed = parseExplorerSafetyMemory({
      notes: [note({ quotes: ["I miss my dog"], topicId: T1 }), note({ whoseWords: "virtual_guide_reading", sourceRefs: ["h0", "h2", "now"], highlight: true })],
      events: [
        { kind: "correct", noteId: N1, version: 2, text: "She misses her old dog.", whoseWords: "explorer_words", sourceRefs: ["now"], highlight: true },
        { kind: "retire", noteId: N1, sourceRef: "now" },
        { kind: "non_use", scope: "material", noteId: N2, label: "the hospital stay", sourceRef: "now" },
        { kind: "non_use_unclear", noteIds: [N1, N2], label: "something about her sister", sourceRef: "now" },
        { kind: "not_now", topicId: T1, sourceRef: "now" },
        { kind: "answer", questionId: Q1, value: "confirm", scope: "topic", label: "her sister", sourceRef: "now" },
      ],
    });
    expect(parsed).toEqual({
      notes: [
        { text: "She misses her dog.", whoseWords: "explorer_words", sourceRefs: ["now"], quotes: ["I miss my dog"], highlight: false, topicId: T1 },
        { text: "She misses her dog.", whoseWords: "virtual_guide_reading", sourceRefs: ["h0", "h2", "now"], quotes: [], highlight: true, topicId: null },
      ],
      events: [
        { kind: "correct", noteId: N1, version: 2, text: "She misses her old dog.", whoseWords: "explorer_words", sourceRefs: ["now"], quotes: [], highlight: true },
        { kind: "retire", noteId: N1, sourceRef: "now" },
        { kind: "non_use", scope: "material", noteId: N2, topicId: null, label: "the hospital stay", sourceRef: "now" },
        { kind: "non_use_unclear", noteIds: [N1, N2], label: "something about her sister", sourceRef: "now" },
        { kind: "not_now", topicId: T1, label: null, sourceRef: "now" },
        { kind: "answer", questionId: Q1, value: "confirm", scope: "topic", label: "her sister", noteIds: null, topicId: null, sourceRef: "now" },
      ],
    });
    expect(Object.isFrozen(parsed)).toBe(true);
  });

  it("the caps: at most 3 notes and at most 3 other events, the first of each kept; every stop is kept (round 4)", () => {
    const parsed = parseExplorerSafetyMemory({
      notes: [1, 2, 3, 4, 5].map(number => note({ text: "Note " + number })),
      events: [
        ...[1, 2, 3, 4].map(number => ({ kind: "not_now", label: "topic " + number, sourceRef: "now" })),
        ...[1, 2, 3, 4].map(number => ({ kind: "dated_note", noteId: N1, text: "Update " + number, sourceRef: "now" })),
      ],
    })!;
    expect(parsed.notes.map(item => item.text)).toEqual(["Note 1", "Note 2", "Note 3"]);
    expect(parsed.events.map(item => item.kind === "not_now" ? item.label : item.kind === "dated_note" ? item.text : "?"))
      .toEqual(["topic 1", "topic 2", "topic 3", "topic 4", "Update 1", "Update 2", "Update 3"]);
    expect(Object.hasOwn(parsed, "stopsOmitted")).toBe(false);
    expect(EXPLORER_SAFETY_REPLY_LIMITS).toMatchObject({ memoryNotes: 3, memoryStops: 3, memoryOtherEvents: 3,
      memoryTextUtf16Units: 400, memoryLabelCharacters: 80 });
    // Round 5: there is no limit on the stops of one answer.
    expect(Object.hasOwn(EXPLORER_SAFETY_REPLY_LIMITS, "memoryStopsPassed")).toBe(false);
    // Stops never compete with the other events for a place: 3 others first, then 3 stops, all kept.
    const mixed = parseExplorerSafetyMemory({ events: [
      ...[1, 2, 3].map(number => ({ kind: "retire", noteId: "a0000000-0000-4000-8000-00000000000" + number, sourceRef: "now" })),
      ...[1, 2, 3].map(number => ({ kind: "non_use", scope: "topic", label: "stop " + number, sourceRef: "now" })),
    ] })!;
    expect(mixed.events).toHaveLength(6);
  });

  it("drops a defective item that is not a stop and keeps the others", () => {
    const good = note({ text: "Kept." });
    const parsed = parseExplorerSafetyMemory({
      notes: [
        note({ text: "" }), note({ text: "x".repeat(401) }), note({ whoseWords: "guide" }), note({ sourceRefs: [] }),
        note({ sourceRefs: ["h24"] }), note({ sourceRefs: ["now", "now"] }), note({ sourceRefs: ["now", "h0", "h1", "h2"] }),
        note({ highlight: "yes" }), note({ topicId: "not-an-id" }), note({ score: 9 }), note({ id: N1 }), "text", null, 7,
        note({ text: "a\u{0}b" }), good,
      ],
      events: [
        { kind: "retire", noteId: N1, sourceRef: "h0" }, { kind: "retire", noteId: "x", sourceRef: "now" },
        { kind: "not_important", noteId: N1 },
        { kind: "correct", noteId: N1, version: 0, text: "t", whoseWords: "explorer_words", sourceRefs: ["now"], highlight: false },
        { kind: "dated_note", noteId: N1, text: "t", sourceRef: "s1" }, { kind: "asked", question: "anything" },
        { kind: "asked", question: "clarify_non_use" }, { kind: "asked", question: "clarify_non_use", stopRef: "s1", stopIndex: 0 },
        { kind: "asked", question: "importance", stopRef: "s1" }, { kind: "asked", question: "reading" },
        { kind: "answer", questionId: Q1, value: "maybe", sourceRef: "now" }, { kind: "answer", questionId: Q1, value: "yes", scope: "topic", sourceRef: "now" },
        { kind: "answer", questionId: Q1, value: "yes", sourceRef: "h0" },
        { kind: "erase_everything", noteId: N1 }, { noteId: N1 }, [], null,
        { kind: "not_important", noteId: N1, sourceRef: "now" },
      ],
    });
    expect(parsed).toEqual({ notes: [{ ...good, quotes: [], topicId: null }],
      events: [{ kind: "not_important", noteId: N1, sourceRef: "now" }] });
  });

  it("a quote never refuses its note: unreadable quotes are left out", () => {
    const parsed = parseExplorerSafetyMemory({ notes: [note({ quotes: ["kept", 7, "", "x".repeat(401), "kept", "second", "third", "fourth"] }),
      note({ quotes: "not a list" })] })!;
    expect(parsed.notes[0].quotes).toEqual(["kept", "second", "third"]);
    expect(parsed.notes[1].quotes).toEqual([]);
  });

  it("a question about a stop recorded in the same reply keeps naming that stop (round 4: no stop is dropped)", () => {
    const parsed = parseExplorerSafetyMemory({ events: [
      { kind: "non_use_unclear", label: "x".repeat(81), sourceRef: "now" },
      { kind: "non_use_unclear", label: "something about work", sourceRef: "now" },
      { kind: "asked", question: "clarify_non_use", stopIndex: 1 },
      { kind: "asked", question: "clarify_non_use", stopIndex: 0 },
      { kind: "asked", question: "remember_again", stopRef: "s4" },
      { kind: "asked", question: "importance", noteId: N1 },
      { kind: "asked", question: "reading", noteId: N1 },
    ] })!;
    expect(parsed.events).toEqual([
      // The first stop's label was one character too long: it is cut to 80 characters and the stop is kept.
      { kind: "non_use_unclear", noteIds: [], label: "x".repeat(80), sourceRef: "now" },
      { kind: "non_use_unclear", noteIds: [], label: "something about work", sourceRef: "now" },
      // Both questions keep their stop's position; three other events are kept (the fourth and fifth are over the cap).
      { kind: "asked", question: "clarify_non_use", stopRef: null, stopIndex: 1, noteId: null },
      { kind: "asked", question: "clarify_non_use", stopRef: null, stopIndex: 0, noteId: null },
      { kind: "asked", question: "remember_again", stopRef: "s4", stopIndex: null, noteId: null },
    ]);
  });

  it("a defective memory value drops the part, never the reply", () => {
    for (const memory of [null, "notes", 7, [], { notes: [], events: [] }, { notes: "x" }, { notes: [note()], extra: true },
      { events: [{ kind: "retire" }] }, {}]) {
      expect(parseExplorerSafetyMemory(memory)).toBeUndefined();
      const reply = parseExplorerSafetyReplyBody(body(memory), "classification_and_reply");
      expect(reply.candidate).toEqual({ kind: "usable", content: "One ordinary synthetic reply." });
      expect(reply.classification).toEqual({ level: 0, minorIndicated: false });
      expect(Object.hasOwn(reply, "memory")).toBe(false);
    }
  });

  it("the whole reply carries the part beside the other optional parts, and is the same reply without it", () => {
    const withMemory = parseExplorerSafetyReplyBody(body({ notes: [note()] }, { choices: [{ label: "Yes" }] }), "classification_and_reply");
    const without = parseExplorerSafetyReplyBody(JSON.stringify({ protocol: "explorer-safety-reply.v2",
      classification: { level: 0, minorIndicated: false }, candidateReply: { content: "One ordinary synthetic reply." },
      choices: [{ label: "Yes" }] }), "classification_and_reply");
    expect(withMemory.memory).toEqual({ notes: [{ ...note(), quotes: [], topicId: null }], events: [] });
    const { memory: _memory, ...rest } = withMemory;
    void _memory;
    expect(rest).toEqual(without);
  });

  it("a misspelt memory key is dropped silently and never rejects the reply (memory is not in the near-miss list)", () => {
    for (const key of ["Memory", "memory_notes", "memory-notes", "MEMORY", "memories", "memoryNotes", "mem ory"]) {
      const raw = JSON.stringify({ protocol: "explorer-safety-reply.v2", classification: { level: 1, minorIndicated: false },
        candidateReply: { content: "One ordinary synthetic reply." }, [key]: { notes: [note()] } });
      expect(explorerSafetyReplyHasConflictingOuterKey(JSON.parse(raw))).toBe(false);
      const reply = parseExplorerSafetyReplyBody(raw, "classification_and_reply");
      expect(reply.classification.level).toBe(1);
      expect(reply.candidate.kind).toBe("usable");
      expect(Object.hasOwn(reply, "memory")).toBe(false);
    }
    // The near-miss rule itself is unchanged for the keys it already covered.
    expect(() => parseExplorerSafetyReplyBody(JSON.stringify({ protocol: "explorer-safety-reply.v2",
      classification: { level: 0, minorIndicated: false }, candidateReply: null, Compass: {} }), "classification_and_reply")).toThrow();
  });

  it("classification-only mode never reads the part, even a part that would throw when read", () => {
    const trap = body({ notes: [note()], events: [{ kind: "retire", noteId: N1, sourceRef: "now" }] });
    const reply = parseExplorerSafetyReplyBody(trap, "classification_only");
    expect(reply).toEqual({ classification: { level: 0, minorIndicated: false }, candidate: { kind: "not_requested" } });
    expect(Object.hasOwn(reply, "memory")).toBe(false);
    // The same text in reply mode does carry it.
    expect(parseExplorerSafetyReplyBody(trap, "classification_and_reply").memory?.notes).toHaveLength(1);
  });

  // Fix round (2026-11-18).
  it("reads the question stop as a stop, however it is written (round 4)", () => {
    expect(parseExplorerSafetyMemory({ events: [{ kind: "stop_questions", sourceRef: "now" }] }))
      .toEqual({ notes: [], events: [{ kind: "stop_questions", sourceRef: "now" }] });
    for (const loose of [{ kind: "stop_questions" }, { kind: "stop_questions", sourceRef: "h0" },
      { kind: "stop_questions", sourceRef: "now", label: "questions" }, { kind: "stop_questions", sourceRef: "now", scope: "topic" }]) {
      expect(parseExplorerSafetyMemory({ events: [loose] })).toEqual({ notes: [], events: [{ kind: "stop_questions", sourceRef: "now" }] });
    }
    const four = parseExplorerSafetyMemory({ events: [
      { kind: "not_now", label: "a", sourceRef: "now" }, { kind: "not_now", label: "b", sourceRef: "now" },
      { kind: "stop_questions", sourceRef: "now" }, { kind: "not_now", label: "c", sourceRef: "now" },
      { kind: "asked", question: "clarify_non_use", stopIndex: 2 }, { kind: "asked", question: "clarify_non_use", stopIndex: 3 },
    ] })!;
    // All four stops are kept, and each question still names its own stop.
    expect(four.events.map(event => event.kind)).toEqual(["not_now", "not_now", "stop_questions", "not_now", "asked", "asked"]);
    expect(four.events[4]).toMatchObject({ stopIndex: 2 });
    expect(four.events[5]).toMatchObject({ stopIndex: 3 });
  });

  it("a question may stand before the stop it is about: [asked(stopIndex 0), non_use_unclear] is read in that order", () => {
    const parsed = parseExplorerSafetyMemory({ events: [{ kind: "asked", question: "clarify_non_use", stopIndex: 0 },
      { kind: "non_use_unclear", label: "something about work", sourceRef: "now" }] })!;
    expect(parsed.events).toEqual([
      { kind: "asked", question: "clarify_non_use", stopRef: null, stopIndex: 0, noteId: null },
      { kind: "non_use_unclear", noteIds: [], label: "something about work", sourceRef: "now" },
    ]);
  });

  it("a confirming answer may name the chosen notes (material) or a topic (topic), and nothing else may", () => {
    const answer = (extra: Record<string, unknown>) => ({ kind: "answer", questionId: Q1, sourceRef: "now", ...extra });
    const read = (extra: Record<string, unknown>) => parseExplorerSafetyMemory({ events: [answer(extra)] })?.events[0];
    expect(read({ value: "confirm", scope: "material", noteIds: [N1, N2] }))
      .toEqual({ kind: "answer", questionId: Q1, value: "confirm", scope: "material", label: null, noteIds: [N1, N2], topicId: null, sourceRef: "now" });
    expect(read({ value: "confirm", scope: "material" })).toMatchObject({ noteIds: null, topicId: null });
    expect(read({ value: "confirm", scope: "topic", topicId: T1, label: "her sister" }))
      .toEqual({ kind: "answer", questionId: Q1, value: "confirm", scope: "topic", label: "her sister", noteIds: null, topicId: T1, sourceRef: "now" });
    expect(read({ value: "withdraw" })).toMatchObject({ scope: null, label: null, noteIds: null, topicId: null });
    for (const bad of [
      { value: "confirm", scope: "material", noteIds: [] }, { value: "confirm", scope: "material", noteIds: [N1, N1] },
      { value: "confirm", scope: "material", noteIds: ["note"] }, { value: "confirm", scope: "material", noteIds: N1 },
      { value: "confirm", scope: "material", noteIds: [N1, N2, T1, Q1] }, { value: "confirm", scope: "material", topicId: T1 },
      { value: "confirm", scope: "topic", noteIds: [N1] }, { value: "confirm", scope: "topic", topicId: "topic" },
      { value: "withdraw", noteIds: [N1] }, { value: "yes", topicId: T1 }, { value: "confirm", scope: "material", pointIds: [N1] },
    ]) expect(read(bad)).toBeUndefined();
  });

  it("a part at every cap parses and stays far inside the body limit", () => {
    const full = body({
      notes: [1, 2, 3].map(() => note({ text: "n".repeat(400), sourceRefs: ["now", "h0", "h1"], quotes: ["q".repeat(400), "r".repeat(400), "s".repeat(400)], topicId: T1 })),
      events: [
        ...[1, 2, 3].map(number => ({ kind: "non_use", scope: "topic", topicId: T1, label: String(number).repeat(80), sourceRef: "now" })),
        ...[1, 2, 3].map(() => ({ kind: "correct", noteId: N1, version: 1, text: "c".repeat(400), whoseWords: "explorer_words",
          sourceRefs: ["now", "h0", "h1"], quotes: ["q".repeat(400)], highlight: true })),
      ],
    });
    expect(Buffer.byteLength(full, "utf8")).toBeLessThan(EXPLORER_SAFETY_REPLY_LIMITS.modelBodyUtf8Bytes / 20);
    const parsed = parseExplorerSafetyReplyBody(full, "classification_and_reply").memory!;
    expect(parsed.notes).toHaveLength(3);
    expect(parsed.events).toHaveLength(6);
  });
});

// Round 4 (Paul, 2026-11-18 19:06:41 CST): a "don't use that" or "not now" is never lost silently.
describe("memory step 2, round 4: a stop is never dropped for how it was written", () => {
  const stops = (events: unknown[]) => parseExplorerSafetyMemory({ events })!;
  const UNNAMED = EXPLORER_SAFETY_MEMORY_LABEL_REPLACEMENT;

  it("a label is fitted in the database's order: as given, trimmed, 80 characters, 40 characters, then the fixed word", () => {
    expect(UNNAMED).toBe("Unnamed");
    const fit = fitExplorerSafetyMemoryLabel;
    expect(fit("the hospital stay")).toBe("the hospital stay");
    expect(fit("  padded \r\n")).toBe("padded");
    expect(fit("x".repeat(81))).toBe("x".repeat(80));
    expect(fit("  " + "y".repeat(200) + "  ")).toBe("y".repeat(80));
    // The 80th character is a space: the cut is trimmed again.
    expect(fit("z".repeat(79) + " tail")).toBe("z".repeat(79));
    // A line break after the 80th character is cut away; one inside the first 80 but after the 40th leaves the 40.
    expect(fit("a".repeat(85) + "\nsecond line")).toBe("a".repeat(80));
    expect(fit("b".repeat(50) + "\nsecond line")).toBe("b".repeat(40));
    expect(fit("b".repeat(50) + "\u{2028}second line")).toBe("b".repeat(40));
    // A line break inside the first 40 characters, an empty label, white space only, and anything that is not text.
    for (const label of ["two\nlines", "two\r\nlines", "", "   ", "\n", null, undefined, 7, {}, ["a label"], true]) expect(fit(label)).toBe(UNNAMED);
    // Characters outside the basic plane count twice toward the 80, as in the database: 80 of them are too long,
    // so the first 40 are kept.
    expect(fit("\u{1F600}".repeat(41))).toBe("\u{1F600}".repeat(40));
    expect(fit("\u{1F600}".repeat(40))).toBe("\u{1F600}".repeat(40));
    expect(fit("c".repeat(70) + "\u{1F600}".repeat(20))).toBe("c".repeat(40));
    // A prohibited character inside the first 40 leaves only the fixed word; after the 40th it is cut away.
    expect(fit("a\u{0}b")).toBe(UNNAMED);
    expect(fit("d".repeat(90) + "\u{0}")).toBe("d".repeat(80));
    // Whatever comes in, what comes out is a valid label.
    for (const label of ["x", " x ", "x".repeat(500), "\u{1F600}".repeat(300), "\n".repeat(90), " ".repeat(79) + "ab" + "\n" + "c".repeat(90)]) {
      const fitted = fit(label);
      expect(fitted.length).toBeGreaterThan(0);
      expect(fitted.length).toBeLessThanOrEqual(80);
      expect(fitted).toBe(fitted.trim());
      expect(/[\n\r\u{2028}\u{2029}]/u.test(fitted)).toBe(false);
    }
  });

  it("a 'don't use that' is kept whatever its label, scope, ids, source or extra keys", () => {
    expect(stops([
      { kind: "non_use", scope: "topic", label: "x".repeat(81), sourceRef: "now" },
      { kind: "non_use", scope: "topic", label: " padded ", sourceRef: "now" },
      { kind: "non_use", scope: "topic", label: "two\nlines", sourceRef: "now" },
      { kind: "non_use", scope: "topic", label: "", sourceRef: "now" },
      { kind: "non_use", scope: "topic", sourceRef: "now" },
      { kind: "non_use", scope: "material", noteId: N1, label: 7, sourceRef: "now" },
      // A scope that cannot be read follows what is named: a topic alone is a topic, anything else is material.
      { kind: "non_use", scope: "everything", label: "x", sourceRef: "now" },
      { kind: "non_use", topicId: T1, label: "her sister" },
      { kind: "non_use", noteId: N1, topicId: T1, label: "both named" },
      // Material never names a topic and a topic never names a note: the one that does not belong is left out.
      { kind: "non_use", scope: "material", topicId: T1, label: "x", sourceRef: "now" },
      { kind: "non_use", scope: "topic", noteId: N1, label: "x", sourceRef: "now" },
      // Ids that cannot be read are left out; another source, a missing source and unknown keys are ignored.
      { kind: "non_use", scope: "material", noteId: "not-an-id", label: "x", sourceRef: "h0" },
      { kind: "non_use", scope: "topic", topicId: 12, label: "x", sourceRef: "now", urgency: "high", noteIds: [N1] },
      { kind: "non_use" },
    ]).events).toEqual([
      { kind: "non_use", scope: "topic", noteId: null, topicId: null, label: "x".repeat(80), sourceRef: "now" },
      { kind: "non_use", scope: "topic", noteId: null, topicId: null, label: "padded", sourceRef: "now" },
      { kind: "non_use", scope: "topic", noteId: null, topicId: null, label: UNNAMED, sourceRef: "now" },
      { kind: "non_use", scope: "topic", noteId: null, topicId: null, label: UNNAMED, sourceRef: "now" },
      { kind: "non_use", scope: "topic", noteId: null, topicId: null, label: UNNAMED, sourceRef: "now" },
      { kind: "non_use", scope: "material", noteId: N1, topicId: null, label: UNNAMED, sourceRef: "now" },
      { kind: "non_use", scope: "material", noteId: null, topicId: null, label: "x", sourceRef: "now" },
      { kind: "non_use", scope: "topic", noteId: null, topicId: T1, label: "her sister", sourceRef: "now" },
      { kind: "non_use", scope: "material", noteId: N1, topicId: null, label: "both named", sourceRef: "now" },
      { kind: "non_use", scope: "material", noteId: null, topicId: null, label: "x", sourceRef: "now" },
      { kind: "non_use", scope: "topic", noteId: null, topicId: null, label: "x", sourceRef: "now" },
      { kind: "non_use", scope: "material", noteId: null, topicId: null, label: "x", sourceRef: "now" },
      { kind: "non_use", scope: "topic", noteId: null, topicId: null, label: "x", sourceRef: "now" },
      { kind: "non_use", scope: "material", noteId: null, topicId: null, label: UNNAMED, sourceRef: "now" },
    ]);
  });

  it("an unclear 'don't use that' is kept: its label fitted, every readable note kept once (round 5: the mapper keeps three of the supplied ones)", () => {
    expect(stops([
      { kind: "non_use_unclear", noteIds: [N1, N1], label: "x", sourceRef: "now" },
      { kind: "non_use_unclear", noteIds: [N1, "note", 7, N2, T1, Q1], label: " something \n", sourceRef: "now" },
      { kind: "non_use_unclear", noteIds: N1, label: "y".repeat(300) },
      { kind: "non_use_unclear", label: "two\nlines", sourceRef: "h3", scope: "material" },
      { kind: "non_use_unclear" },
    ]).events).toEqual([
      { kind: "non_use_unclear", noteIds: [N1], label: "x", sourceRef: "now" },
      { kind: "non_use_unclear", noteIds: [N1, N2, T1, Q1], label: "something", sourceRef: "now" },
      { kind: "non_use_unclear", noteIds: [], label: "y".repeat(80), sourceRef: "now" },
      { kind: "non_use_unclear", noteIds: [], label: UNNAMED, sourceRef: "now" },
      { kind: "non_use_unclear", noteIds: [], label: UNNAMED, sourceRef: "now" },
    ]);
  });

  it("a 'not now' is kept: with neither a topic nor a label it gets the fixed word", () => {
    expect(stops([
      { kind: "not_now", sourceRef: "now" },
      { kind: "not_now" },
      { kind: "not_now", topicId: null, label: null, sourceRef: "now" },
      { kind: "not_now", label: "", sourceRef: "now" },
      { kind: "not_now", label: "  work  ", sourceRef: "now" },
      { kind: "not_now", label: "w".repeat(120), sourceRef: "now" },
      { kind: "not_now", topicId: "not-an-id", sourceRef: "now" },
      { kind: "not_now", topicId: T1, sourceRef: "now" },
      // A label beside a topic is kept in case the topic was not supplied (the mapper decides).
      { kind: "not_now", topicId: T1, label: "also a label", sourceRef: "now" },
      { kind: "not_now", topicId: T1, label: "", sourceRef: "h0", extra: 1 },
    ]).events).toEqual([
      { kind: "not_now", topicId: null, label: UNNAMED, sourceRef: "now" },
      { kind: "not_now", topicId: null, label: UNNAMED, sourceRef: "now" },
      { kind: "not_now", topicId: null, label: UNNAMED, sourceRef: "now" },
      { kind: "not_now", topicId: null, label: UNNAMED, sourceRef: "now" },
      { kind: "not_now", topicId: null, label: "work", sourceRef: "now" },
      { kind: "not_now", topicId: null, label: "w".repeat(80), sourceRef: "now" },
      { kind: "not_now", topicId: null, label: UNNAMED, sourceRef: "now" },
      { kind: "not_now", topicId: T1, label: null, sourceRef: "now" },
      { kind: "not_now", topicId: T1, label: "also a label", sourceRef: "now" },
      { kind: "not_now", topicId: T1, label: UNNAMED, sourceRef: "now" },
    ]);
  });

  it("only an item without a stop kind is not a stop", () => {
    expect(parseExplorerSafetyMemory({ events: [{ scope: "topic", label: "no kind", sourceRef: "now" },
      { kind: "non_use_everything", scope: "topic", label: "x", sourceRef: "now" }, { kind: "NOT_NOW", label: "x", sourceRef: "now" },
      { kind: 7, label: "x" }, { kind: null }, "non_use", ["not_now"], null] })).toBeUndefined();
  });

  it("a confirmation's label is fitted too, never a reason to drop the confirmation", () => {
    const read = (label: unknown) => parseExplorerSafetyMemory({ events: [{ kind: "answer", questionId: Q1, value: "confirm",
      scope: "topic", label, sourceRef: "now" }] })!.events[0];
    expect(read(" her sister \n")).toMatchObject({ value: "confirm", scope: "topic", label: "her sister" });
    expect(read("s".repeat(81))).toMatchObject({ label: "s".repeat(80) });
    expect(read("two\nlines")).toMatchObject({ label: UNNAMED });
    expect(read("")).toMatchObject({ label: UNNAMED });
    expect(read(7)).toMatchObject({ label: UNNAMED });
    expect(read(null)).toMatchObject({ label: null });
    expect(read(undefined)).toMatchObject({ label: null });
  });

  it("every stop is passed on, wherever it stands in the list; nothing is marked while none is left out", () => {
    const thirtyTwo = parseExplorerSafetyMemory({ notes: [note()], events: [
      ...Array.from({ length: 40 }, (_, index) => ({ kind: "retire", noteId: N1, sourceRef: "h" + (index % 3) + "x" })),
      ...Array.from({ length: 32 }, (_, index) => ({ kind: "not_now", label: "topic " + index, sourceRef: "now" })),
    ] })!;
    // Forty unreadable other events stand before the stops, well past the first 32 entries: the stops are all read.
    expect(thirtyTwo.events.map(event => event.kind === "not_now" ? event.label : "?"))
      .toEqual(Array.from({ length: 32 }, (_, index) => "topic " + index));
    expect(Object.hasOwn(thirtyTwo, "stopsOmitted")).toBe(false);
    // Another event beyond the first 32 entries is still not read.
    const late = parseExplorerSafetyMemory({ events: [
      ...Array.from({ length: 32 }, () => ({ kind: "erase_everything" })), { kind: "retire", noteId: N1, sourceRef: "now" },
      { kind: "stop_questions", sourceRef: "now" }] })!;
    expect(late.events).toEqual([{ kind: "stop_questions", sourceRef: "now" }]);
  });

  it("more than 32 stops: every one is kept and nothing is marked (round 5: no bound of 32)", () => {
    const parsed = parseExplorerSafetyMemory({ notes: [note()], events: [
      { kind: "retire", noteId: N1, sourceRef: "now" },
      ...Array.from({ length: 33 }, (_, index) => ({ kind: "non_use", scope: "topic", label: "stop " + index, sourceRef: "now" })),
    ] })!;
    expect(parsed.events.filter(event => event.kind === "non_use").map(event => event.kind === "non_use" ? event.label : "?"))
      .toEqual(Array.from({ length: 33 }, (_, index) => "stop " + index));
    expect(Object.hasOwn(parsed, "stopsOmitted")).toBe(false);
    expect(parsed.events[0]).toMatchObject({ kind: "retire" });
    const many = parseExplorerSafetyMemory({ events: Array.from({ length: 500 }, (_, index) => index === 499
      ? { kind: "non_use", scope: "material", noteId: N1, label: "the last one" } : { kind: "stop_questions" }) })!;
    expect(many.events).toHaveLength(500);
    expect(many.events[499]).toEqual({ kind: "non_use", scope: "material", noteId: N1, topicId: null, label: "the last one", sourceRef: "now" });
    expect(Object.hasOwn(many, "stopsOmitted")).toBe(false);
  });

  it("a confirmation that cannot be read, or that is over the cap of three other events, marks the answer too", () => {
    const unreadable = parseExplorerSafetyMemory({ notes: [note()], events: [{ kind: "answer", questionId: Q1, value: "confirm", sourceRef: "now" }] })!;
    expect(unreadable).toEqual({ notes: [{ ...note(), quotes: [], topicId: null }], events: [], stopsOmitted: true });
    expect(parseExplorerSafetyMemory({ events: [{ kind: "answer", questionId: "question", value: "confirm", scope: "topic", sourceRef: "now" }] }))
      .toEqual({ notes: [], events: [], stopsOmitted: true });
    const overCap = parseExplorerSafetyMemory({ events: [
      ...[1, 2, 3].map(number => ({ kind: "retire", noteId: "a0000000-0000-4000-8000-00000000000" + number, sourceRef: "now" })),
      { kind: "answer", questionId: Q1, value: "confirm", scope: "topic", sourceRef: "now" }] })!;
    expect(overCap.events).toHaveLength(3);
    expect(overCap.stopsOmitted).toBe(true);
    // Any other unreadable answer, or another event over the cap, marks nothing.
    for (const events of [[{ kind: "answer", questionId: Q1, value: "maybe", sourceRef: "now" }, { kind: "retire", noteId: N1, sourceRef: "now" }],
      [1, 2, 3, 4].map(number => ({ kind: "retire", noteId: "a0000000-0000-4000-8000-00000000000" + number, sourceRef: "now" })),
      [...[1, 2, 3].map(number => ({ kind: "retire", noteId: "a0000000-0000-4000-8000-00000000000" + number, sourceRef: "now" })),
        { kind: "answer", questionId: Q1, value: "withdraw", sourceRef: "now" }]]) {
      expect(Object.hasOwn(parseExplorerSafetyMemory({ events })!, "stopsOmitted")).toBe(false);
    }
  });

  it("a stop is read from the whole reply, and a reply with nothing but stops still carries its memory part", () => {
    const reply = parseExplorerSafetyReplyBody(body({ events: [{ kind: "not_now" }, { kind: "non_use", label: "l".repeat(90) }] }), "classification_and_reply");
    expect(reply.memory).toEqual({ notes: [], events: [
      { kind: "not_now", topicId: null, label: UNNAMED, sourceRef: "now" },
      { kind: "non_use", scope: "material", noteId: null, topicId: null, label: "l".repeat(80), sourceRef: "now" }] });
  });
});

// Round 5 (review 615, finding 2): a confirmation is looked for in the whole list of events.
describe("memory step 2, round 5: a confirmation is seen wherever it stands", () => {
  const filler = Array.from({ length: 32 }, () => ({ kind: "erase_everything" }));
  it("a readable confirmation after 32 other entries is read; an unreadable one marks the answer", () => {
    const read = parseExplorerSafetyMemory({ notes: [note()], events: [...filler,
      { kind: "answer", questionId: Q1, value: "confirm", scope: "material", noteIds: [N1], sourceRef: "now" }] })!;
    expect(read.events).toEqual([{ kind: "answer", questionId: Q1, value: "confirm", scope: "material", label: null, noteIds: [N1], topicId: null, sourceRef: "now" }]);
    expect(Object.hasOwn(read, "stopsOmitted")).toBe(false);
    const unreadable = parseExplorerSafetyMemory({ notes: [note()], events: [...filler, ...filler, { kind: "answer", questionId: Q1, value: "confirm", sourceRef: "now" }] })!;
    expect(unreadable.events).toEqual([]);
    expect(unreadable.stopsOmitted).toBe(true);
  });
  it("after 32 entries only stops, confirmations and (round 6) questions are read: another answer or event there is still not read and marks nothing", () => {
    for (const late of [{ kind: "answer", questionId: Q1, value: "withdraw", sourceRef: "now" }, { kind: "answer", questionId: Q1, value: "yes", sourceRef: "now" },
      { kind: "retire", noteId: N1, sourceRef: "now" }, { kind: "dated_note", noteId: N1, text: "t", sourceRef: "now" }, { kind: "answer", value: "confirmed" }]) {
      expect(parseExplorerSafetyMemory({ events: [...filler, late] })).toBeUndefined();
      // The same item among the first 32 entries is read as before.
      if (late.kind !== "answer" || late.value !== "confirmed") expect(parseExplorerSafetyMemory({ events: [late] })!.events).toHaveLength(1);
    }
  });
  it("a late confirmation over the cap of three other events marks the answer", () => {
    const parsed = parseExplorerSafetyMemory({ events: [
      ...[1, 2, 3].map(number => ({ kind: "retire", noteId: "a0000000-0000-4000-8000-00000000000" + number, sourceRef: "now" })),
      ...filler, { kind: "answer", questionId: Q1, value: "confirm", scope: "topic", sourceRef: "now" }] })!;
    expect(parsed.events.map(event => event.kind)).toEqual(["retire", "retire", "retire"]);
    expect(parsed.stopsOmitted).toBe(true);
  });
});

// Round 5 (review 615, finding 8): the label fitting here and in the database (ai.solmind_memory_label_fit_v1) are
// compared on one shared list of inputs, joint/label_parity_inputs.json beside the work copy; its copy here is the
// fixture. `expected` was computed by a separate statement of the rule (build_ts/make_label_parity.py); this test
// proves the real function returns it, and the database test runs the same inputs.
describe("memory step 2, round 5: label fitting on the shared list of inputs", () => {
  const FIXTURE = resolve(process.cwd(), "src/lib/solmind/virtual-guide/__tests__/fixtures/memoryLabelParity.json");
  const JOINT = resolve(process.cwd(), "..", "joint", "label_parity_inputs.json");
  const text = readFileSync(FIXTURE, "utf8").replace(/\r\n/g, "\n");
  const document = JSON.parse(text) as { version: string; cases: { name: string; input: string; expected: string }[] };
  it("the list is the shared one: ASCII only, 77 cases, and the same bytes as the joint copy when that is present", () => {
    expect(document.version).toBe("memory-label-parity.v1");
    expect(document.cases).toHaveLength(77);
    expect(/^[\n\x20-\x7e]*$/.test(text)).toBe(true);
    expect(new Set(document.cases.map(item => item.name)).size).toBe(77);
    if (existsSync(JOINT)) expect(readFileSync(JOINT, "utf8").replace(/\r\n/g, "\n")).toBe(text);
    // The list reaches every step of the sequence and the two rare line separators.
    const count = (test: (item: { input: string; expected: string }) => boolean) => document.cases.filter(test).length;
    expect(count(item => item.expected === item.input)).toBeGreaterThanOrEqual(10);
    expect(count(item => item.expected === "Unnamed" && item.input !== "Unnamed")).toBeGreaterThanOrEqual(20);
    expect(count(item => Array.from(item.expected).length === 80 && item.expected !== item.input)).toBeGreaterThanOrEqual(8);
    expect(count(item => Array.from(item.expected).length === 40 && item.expected !== item.input)).toBeGreaterThanOrEqual(12);
    expect(count(item => item.input.includes("\u{2028}"))).toBeGreaterThanOrEqual(6);
    expect(count(item => item.input.includes("\u{2029}"))).toBeGreaterThanOrEqual(5);
  });
  it.each(document.cases.map(item => [item.name, item] as const))("%s", (_name, item) => {
    expect(fitExplorerSafetyMemoryLabel(item.input)).toBe(item.expected);
    // The same label through the parser, as a stop's label.
    expect(parseExplorerSafetyMemory({ events: [{ kind: "non_use", scope: "topic", label: item.input }] })!.events[0])
      .toMatchObject({ kind: "non_use", label: item.expected });
  });
});

// Round 6: Paul's item D in the parser, and the report-only check review 629 asked for under finding 6.
describe("memory step 2, round 6: late questions, and a memory part refused whole", () => {
  it("item D: an asked event is read wherever it stands; other late events are still not read", () => {
    const filler = Array.from({ length: 32 }, () => ({ kind: "erase_everything" }));
    expect(parseExplorerSafetyMemory({ events: [...filler, ...filler, { kind: "asked", question: "importance", noteId: N1 }] })!.events)
      .toEqual([{ kind: "asked", question: "importance", stopRef: null, stopIndex: null, noteId: N1 }]);
    const withStop = parseExplorerSafetyMemory({ events: [...filler, { kind: "non_use_unclear", label: "something", sourceRef: "now" },
      { kind: "asked", question: "clarify_non_use", stopIndex: 0 }] })!;
    expect(withStop.events.map(event => event.kind)).toEqual(["non_use_unclear", "asked"]);
    // An unreadable late question is dropped and marks nothing; a late change to a note is still not read.
    expect(parseExplorerSafetyMemory({ events: [...filler, { kind: "asked", question: "anything" }, { kind: "retire", noteId: N1, sourceRef: "now" }] })).toBeUndefined();
    // Still at most three other events: three early ones leave no place for a late question, and that marks nothing.
    const full = parseExplorerSafetyMemory({ events: [
      ...[1, 2, 3].map(number => ({ kind: "retire", noteId: "a0000000-0000-4000-8000-00000000000" + number, sourceRef: "now" })),
      ...filler, { kind: "asked", question: "importance", noteId: N1 }] })!;
    expect(full.events.map(event => event.kind)).toEqual(["retire", "retire", "retire"]);
    expect(Object.hasOwn(full, "stopsOmitted")).toBe(false);
  });

  // Round 6 reported, without changing code, that a memory part with one extra field was refused whole, recognizable
  // stops included. Round 7 (Paul's point 4) changed that: the stops of such a part are read and the part is marked
  // (the round-7 block below has the full cases). What is still refused whole: a part that is a list or not an object.
  it("a memory part with one extra field keeps its recognizable stops (round 7); a part that is a list is still refused whole", () => {
    const stop = { kind: "non_use", scope: "material", noteId: N1, label: "the hospital stay", sourceRef: "now" };
    expect(parseExplorerSafetyMemory({ notes: [], events: [stop] })!.events).toHaveLength(1);
    for (const whole of [{ notes: [], events: [stop], comment: "one extra field" }, { events: [stop], version: 1 }]) {
      expect(parseExplorerSafetyMemory(whole)).toMatchObject({ notes: [], events: [{ kind: "non_use", noteId: N1 }], stopsOmitted: true });
    }
    for (const whole of [[{ events: [stop] }]]) {
      expect(parseExplorerSafetyMemory(whole)).toBeUndefined();
      const reply = parseExplorerSafetyReplyBody(body(whole), "classification_and_reply");
      expect(reply.candidate).toEqual({ kind: "usable", content: "One ordinary synthetic reply." });
      expect(Object.hasOwn(reply, "memory")).toBe(false);
    }
    // An events value that is not a list has no stops to read either; a list beside unreadable notes is read.
    expect(parseExplorerSafetyMemory({ events: { 0: stop } })).toBeUndefined();
    expect(parseExplorerSafetyMemory({ notes: "not a list", events: [stop] })!.events).toHaveLength(1);
  });
});

// Round 7 (Paul, quick meeting of 2026-11-19, about 22:47 CST: "Approve the five points"), point 4: a memory part
// with an unexpected field. Its "don't use that", "not now", "stop asking" and confirmations are still read from a
// valid events list (own data properties only), and the part is marked so that nothing discretionary is saved.
describe("memory step 2, round 7: a memory part with an unexpected field", () => {
  const stop = { kind: "non_use", scope: "material", noteId: N1, label: "the hospital stay", sourceRef: "now" };
  const readStop = { kind: "non_use", scope: "material", noteId: N1, topicId: null, label: "the hospital stay", sourceRef: "now" };
  const confirmation = { kind: "answer", questionId: Q1, value: "confirm", scope: "material", noteIds: [N2], sourceRef: "now" };
  const readConfirmation = { kind: "answer", questionId: Q1, value: "confirm", scope: "material", label: null, noteIds: [N2], topicId: null, sourceRef: "now" };

  it("one extra field with a stop inside: the stop is read and the part is marked", () => {
    for (const extra of [{ comment: "one extra field" }, { version: 1 }, { Notes: [] }, { events2: [], more: null }]) {
      expect(parseExplorerSafetyMemory({ notes: [], events: [stop], ...extra })).toEqual({ notes: [], events: [readStop], stopsOmitted: true });
      expect(parseExplorerSafetyMemory({ events: [stop], ...extra })).toEqual({ notes: [], events: [readStop], stopsOmitted: true });
    }
    // Every kind of stop and a confirmation, in the model's order, wherever they stand; a stop's label is fitted as usual.
    const parsed = parseExplorerSafetyMemory({ extra: true, events: [
      ...Array.from({ length: 40 }, () => ({ kind: "erase_everything" })),
      { kind: "not_now" }, confirmation, { kind: "stop_questions" }, { kind: "non_use_unclear", noteIds: [N1], label: " something \n" }, stop] })!;
    expect(parsed).toEqual({ notes: [], stopsOmitted: true, events: [
      { kind: "not_now", topicId: null, label: "Unnamed", sourceRef: "now" }, readConfirmation, { kind: "stop_questions", sourceRef: "now" },
      { kind: "non_use_unclear", noteIds: [N1], label: "something", sourceRef: "now" }, readStop] });
    // The whole reply carries the marked part.
    const reply = parseExplorerSafetyReplyBody(body({ notes: [], events: [stop], comment: "one extra field" }), "classification_and_reply");
    expect(reply.candidate).toEqual({ kind: "usable", content: "One ordinary synthetic reply." });
    expect(reply.memory).toEqual({ notes: [], events: [readStop], stopsOmitted: true });
  });

  it("an extra field with a note, an edit, a withdrawal or a question inside: none of them is read", () => {
    const discretionary = [
      { kind: "correct", noteId: N1, version: 2, text: "Corrected.", whoseWords: "explorer_words", sourceRefs: ["now"], highlight: false },
      { kind: "retire", noteId: N1, sourceRef: "now" }, { kind: "not_important", noteId: N1, sourceRef: "now" },
      { kind: "dated_note", noteId: N1, text: "An update.", sourceRef: "now" }, { kind: "asked", question: "importance", noteId: N1 },
      { kind: "answer", questionId: Q1, value: "withdraw", sourceRef: "now" }, { kind: "answer", questionId: Q1, value: "yes", sourceRef: "now" },
    ];
    // Without the extra field all of this is read as before (three of the other events).
    expect(parseExplorerSafetyMemory({ notes: [note()], events: discretionary })!.notes).toHaveLength(1);
    // With it, and no stop or confirmation, the part is refused whole as before.
    expect(parseExplorerSafetyMemory({ notes: [note()], extra: true })).toBeUndefined();
    expect(parseExplorerSafetyMemory({ notes: [note()], events: discretionary, extra: true })).toBeUndefined();
    const reply = parseExplorerSafetyReplyBody(body({ notes: [note()], events: discretionary, extra: true }), "classification_and_reply");
    expect(Object.hasOwn(reply, "memory")).toBe(false);
    // With a stop and a confirmation beside them: only those two are read, and the part is marked.
    expect(parseExplorerSafetyMemory({ notes: [note(), note()], events: [discretionary[0], stop, ...discretionary.slice(1), confirmation], extra: true }))
      .toEqual({ notes: [], events: [readStop, readConfirmation], stopsOmitted: true });
    // A confirmation that cannot be read saves nothing: with nothing else recognizable the part is refused whole.
    expect(parseExplorerSafetyMemory({ notes: [note()], events: [{ kind: "answer", questionId: Q1, value: "confirm" }], extra: true })).toBeUndefined();
    expect(parseExplorerSafetyMemory({ notes: [note()], events: [{ kind: "answer", questionId: Q1, value: "confirm" }, stop], extra: true }))
      .toEqual({ notes: [], events: [readStop], stopsOmitted: true });
  });

  it("events that is not a list: unchanged, with or without an extra field", () => {
    // Without an extra field the notes are still read (as since round 1); there are no stops to read.
    expect(parseExplorerSafetyMemory({ notes: [note()], events: { 0: stop } })).toEqual({ notes: [{ ...note(), quotes: [], topicId: null }], events: [] });
    expect(parseExplorerSafetyMemory({ events: { 0: stop } })).toBeUndefined();
    for (const events of [{ 0: stop, length: 1 }, "a list", null, 7, stop]) {
      expect(parseExplorerSafetyMemory({ notes: [note()], events, extra: true })).toBeUndefined();
      expect(parseExplorerSafetyMemory({ events, extra: true })).toBeUndefined();
    }
  });

  it("own data properties only: nothing is read through an accessor, a prototype or a key that is not text", () => {
    const getter = vi.fn(() => [stop]);
    const accessor = { extra: true } as Record<string, unknown>;
    Object.defineProperty(accessor, "events", { enumerable: true, get: getter });
    expect(parseExplorerSafetyMemory(accessor)).toBeUndefined();
    expect(getter).not.toHaveBeenCalled();
    // An entry of the list behind an accessor is not read; the other entries are.
    const entry = vi.fn(() => stop);
    const list: unknown[] = [{ kind: "not_now", label: "the move" }];
    Object.defineProperty(list, 1, { enumerable: true, configurable: true, get: entry });
    expect(parseExplorerSafetyMemory({ events: list, extra: true })).toEqual({ notes: [], stopsOmitted: true,
      events: [{ kind: "not_now", topicId: null, label: "the move", sourceRef: "now" }] });
    expect(entry).not.toHaveBeenCalled();
    // Inherited events are not the part's own.
    expect(parseExplorerSafetyMemory(Object.assign(Object.create({ events: [stop] }) as object, { extra: true }))).toBeUndefined();
    expect(parseExplorerSafetyMemory(Object.assign(Object.create({ extra: true }) as object, { events: [stop] }))).toBeUndefined();
    // A key that is not text is an unexpected field like any other.
    expect(parseExplorerSafetyMemory({ events: [stop], [Symbol("extra")]: true })).toEqual({ notes: [], events: [readStop], stopsOmitted: true });
    // A part that is a list, or not an object, is still refused whole.
    for (const whole of [[{ events: [stop] }], "memory", 7, null]) expect(parseExplorerSafetyMemory(whole)).toBeUndefined();
  });
});

// Round 8 (Paul, meeting of 2026-11-20, cases C and F "as recommended"). Every input here is JSON text read by the
// real reply parser, because only JSON.parse makes "__proto__" an own field (in an object literal it sets the prototype).
describe("memory step 2, round 8: the reader's own fields, and a misspelt memory field", () => {
  const replyText = (outer: string) => '{"protocol":"explorer-safety-reply.v2","classification":{"level":0,"minorIndicated":false},' +
    '"candidateReply":{"content":"One ordinary synthetic reply."},' + outer + "}";
  const read = (outer: string) => parseExplorerSafetyReplyBody(replyText(outer), "classification_and_reply");
  const planted = '"__proto__":{"noteId":"' + N1 + '","noteIds":["' + N1 + '","' + N2 + '"],"topicId":"' + T1 + '","scope":"topic","label":"planted label"}';
  const PATHS = [
    ["the ordinary path", (events: string) => '"memory":{"events":[' + events + "]}", {}],
    ["round 7's extra-field path", (events: string) => '"memory":{"events":[' + events + '],"comment":"one extra field"}', { stopsOmitted: true }],
    ["the misspelt-field path", (events: string) => '"Memory":{"events":[' + events + "]}", { misspeltField: true }],
  ] as const;

  // Point 6 (case F).
  it.each(PATHS)("point 6 on %s: a stop reads only its own fields, never one planted under __proto__", (_name, outer, marker) => {
    const reply = read(outer([
      '{"kind":"non_use","label":"the hospital stay",' + planted + "}",
      '{"kind":"non_use",' + planted + "}",
      '{"kind":"non_use_unclear","label":"something about work",' + planted + "}",
      '{"kind":"not_now",' + planted + "}",
      '{"kind":"stop_questions",' + planted + "}",
    ].join(",")));
    expect(reply.memory).toEqual({ notes: [], ...marker, events: [
      { kind: "non_use", scope: "material", noteId: null, topicId: null, label: "the hospital stay", sourceRef: "now" },
      { kind: "non_use", scope: "material", noteId: null, topicId: null, label: "Unnamed", sourceRef: "now" },
      { kind: "non_use_unclear", noteIds: [], label: "something about work", sourceRef: "now" },
      { kind: "not_now", topicId: null, label: "Unnamed", sourceRef: "now" },
      { kind: "stop_questions", sourceRef: "now" },
    ] });
    // No prototype reaches what is read.
    for (const event of reply.memory!.events) expect(Object.getPrototypeOf(event)).toBe(Object.prototype);
  });
  it.each(PATHS)("point 6 on %s, the control: the same fields as the stop's own are read", (_name, outer, marker) => {
    const reply = read(outer([
      '{"kind":"non_use","scope":"topic","topicId":"' + T1 + '","label":"her sister"}',
      '{"kind":"non_use","noteId":"' + N1 + '","label":"the hospital stay","unknownField":7}',
      '{"kind":"non_use_unclear","noteIds":["' + N1 + '","' + N2 + '"],"label":"something about work"}',
      '{"kind":"not_now","topicId":"' + T1 + '"}',
    ].join(",")));
    expect(reply.memory).toEqual({ notes: [], ...marker, events: [
      { kind: "non_use", scope: "topic", noteId: null, topicId: T1, label: "her sister", sourceRef: "now" },
      { kind: "non_use", scope: "material", noteId: N1, topicId: null, label: "the hospital stay", sourceRef: "now" },
      { kind: "non_use_unclear", noteIds: [N1, N2], label: "something about work", sourceRef: "now" },
      { kind: "not_now", topicId: T1, label: null, sourceRef: "now" },
    ] });
  });
  it("point 6: a planted kind makes no stop, and other own keys named like object members are ignored", () => {
    expect(read('"memory":{"events":[{"__proto__":{"kind":"not_now","label":"planted"}}]}').memory).toBeUndefined();
    expect(read('"memory":{"events":[{"kind":"not_now","label":"the move","constructor":{"x":1},"toString":"t","hasOwnProperty":"h","valueOf":1}]}').memory)
      .toEqual({ notes: [], events: [{ kind: "not_now", topicId: null, label: "the move", sourceRef: "now" }] });
  });

  // Point 3 (case C).
  const stopText = '{"kind":"non_use","scope":"material","noteId":"' + N1 + '","label":"the hospital stay","sourceRef":"now"}';
  const readStop = { kind: "non_use", scope: "material", noteId: N1, topicId: null, label: "the hospital stay", sourceRef: "now" };
  const noteText = '{"text":"She misses her dog.","whoseWords":"explorer_words","sourceRefs":["now"],"highlight":false}';
  const confirmText = '{"kind":"answer","questionId":"' + Q1 + '","value":"confirm","scope":"material","noteIds":["' + N2 + '"],"sourceRef":"now"}';
  const readConfirm = { kind: "answer", questionId: Q1, value: "confirm", scope: "material", label: null, noteIds: [N2], topicId: null, sourceRef: "now" };

  it.each(["Memory", "MEMORY", "mem_ory", "me-mory", "m e m o r y", "_memory_", "Mem-Ory "])(
    "point 3: the memory field written %j is read for its stops and confirmations only, with its own marker", key => {
      const reply = read(JSON.stringify(key) + ':{"notes":[' + noteText + '],"events":[{"kind":"retire","noteId":"' + N1 + '","sourceRef":"now"},' +
        stopText + ',{"kind":"asked","question":"importance","noteId":"' + N1 + '"},' + confirmText +
        ',{"kind":"answer","questionId":"' + Q1 + '","value":"withdraw","sourceRef":"now"},{"kind":"not_now"}]}');
      // The reply itself is never rejected for the misspelt field.
      expect(reply.classification).toEqual({ level: 0, minorIndicated: false });
      expect(reply.candidate).toEqual({ kind: "usable", content: "One ordinary synthetic reply." });
      expect(reply.memory).toEqual({ notes: [], misspeltField: true, events: [readStop, readConfirm,
        { kind: "not_now", topicId: null, label: "Unnamed", sourceRef: "now" }] });
      expect(Object.hasOwn(reply.memory!, "stopsOmitted")).toBe(false);
    });

  it("point 3: any other misspelling stays lost, as today (Paul's exception)", () => {
    for (const key of ["memories", "memoryNotes", "memory_notes", "mem0ry", "memo", "memorys", "the memory", "memory.", "m\u00e9mory"]) {
      const reply = read(JSON.stringify(key) + ':{"events":[' + stopText + "]}");
      expect(reply.candidate.kind).toBe("usable");
      expect(Object.hasOwn(reply, "memory")).toBe(false);
    }
  });

  // Round 9, point 1 inverted the three expectations of this test (and its name). Round 8 expected the loss: with
  // the memory field present, a stop in a variant beside it was ignored silently (the own stop was read, the note
  // was read, and nothing at all for an unreadable memory field). Now such a reply is marked and the Send fails.
  it("point 3: when memory itself is present it wins, and a variant beside it is never recorded; a stop written in that variant marks the reply (round 9)", () => {
    const DISCARDED = { notes: [], events: [], discardedRequest: true };
    expect(read('"memory":{"events":[{"kind":"not_now","label":"the move"}]},"Memory":{"events":[' + stopText + "]}").memory).toEqual(DISCARDED);
    expect(read('"Memory":{"events":[' + stopText + ']},"memory":{"notes":[' + noteText + "]}").memory).toEqual(DISCARDED);
    for (const own of ["null", "{}", "7", '{"events":"none"}']) {
      expect(read('"memory":' + own + ',"Memory":{"events":[' + stopText + "]}").memory).toEqual(DISCARDED);
    }
    // Unchanged: the memory field wins over a variant that holds nothing readable.
    expect(read('"memory":{"events":[{"kind":"not_now","label":"the move"}]},"Memory":{"notes":[' + noteText + "]}").memory)
      .toEqual({ notes: [], events: [{ kind: "not_now", topicId: null, label: "the move", sourceRef: "now" }] });
  });

  // Round 9, point 1 inverted the three outers of this test (and its name). Round 8 expected the loss: no memory
  // at all, the stop gone silently.
  it("point 3: more than one variant and no memory field: none is recorded, and a stop written in one of them marks the reply (round 9)", () => {
    for (const outer of ['"Memory":{"events":[' + stopText + ']},"MEMORY":{"events":[' + stopText + "]}",
      '"mem_ory":{"events":[' + stopText + ']},"Memory":null', '"Memory":{"events":[' + stopText + ']},"me-mory":{"events":[]},"MEMORY":7']) {
      const reply = read(outer);
      expect(reply.candidate.kind).toBe("usable");
      expect(reply.memory).toEqual({ notes: [], events: [], discardedRequest: true });
    }
  });

  it("point 3: the variant always takes the restricted path, also with an unexpected field inside; nothing readable leaves nothing", () => {
    expect(read('"Memory":{"events":[' + stopText + '],"comment":"an extra field too"}').memory).toEqual({ notes: [], misspeltField: true, events: [readStop] });
    for (const value of ['{"notes":[' + noteText + "]}", '{"notes":[' + noteText + '],"events":[{"kind":"retire","noteId":"' + N1 + '","sourceRef":"now"}]}',
      '{"events":{"0":' + stopText + "}}", "[" + stopText + "]", "null", '"text"', "{}"]) {
      expect(Object.hasOwn(read('"Memory":' + value), "memory")).toBe(false);
    }
  });

  it("point 3: a recognized request that cannot be read is marked, so that the Send fails instead of losing it", () => {
    // A confirmation that cannot be read.
    for (const unreadable of ['{"kind":"answer","questionId":"' + Q1 + '","value":"confirm"}', '{"kind":"answer","questionId":"question","value":"confirm","scope":"topic","sourceRef":"now"}',
      '{"kind":"answer","value":"confirm","scope":"material","noteIds":[]}']) {
      expect(read('"Memory":{"events":[' + unreadable + "]}").memory).toEqual({ notes: [], events: [], misspeltField: true, unreadableRequest: true });
      expect(read('"Memory":{"events":[' + stopText + "," + unreadable + "]}").memory).toEqual({ notes: [], events: [readStop], misspeltField: true, unreadableRequest: true });
    }
    // A confirmation past the limit of three other events.
    const four = read('"Memory":{"events":[' + [confirmText, confirmText, confirmText, confirmText].join(",") + "]}").memory!;
    expect(four.events).toHaveLength(3);
    expect(four.unreadableRequest).toBe(true);
    expect(Object.hasOwn(read('"Memory":{"events":[' + [confirmText, confirmText, confirmText].join(",") + "]}").memory!, "unreadableRequest")).toBe(false);
    // On the ordinary path and on round 7's extra-field path today's behaviour is kept: marked stopsOmitted only.
    const unreadable = '{"kind":"answer","questionId":"' + Q1 + '","value":"confirm"}';
    expect(read('"memory":{"events":[' + stopText + "," + unreadable + "]}").memory).toEqual({ notes: [], events: [readStop], stopsOmitted: true });
    expect(read('"memory":{"events":[' + stopText + "," + unreadable + '],"extra":1}').memory).toEqual({ notes: [], events: [readStop], stopsOmitted: true });
  });

  it("point 3: memory stays off the list of outer fields whose misspelling rejects a reply, and a crisis-check-only request reads no variant", () => {
    for (const key of ["Memory", "MEMORY", "mem_ory", "memories"]) {
      expect(explorerSafetyReplyHasConflictingOuterKey(JSON.parse(replyText(JSON.stringify(key) + ':{"events":[' + stopText + "]}")))).toBe(false);
    }
    // The misspelling rule itself still rejects a reply for the fields it covered.
    expect(() => read('"Compass":{}')).toThrow();
    expect(() => read('"Memory":{"events":[' + stopText + ']},"Choices":[]')).toThrow();
    const only = parseExplorerSafetyReplyBody(replyText('"Memory":{"events":[' + stopText + "]}"), "classification_only");
    expect(only).toEqual({ classification: { level: 0, minorIndicated: false }, candidate: { kind: "not_requested" } });
  });
});

// Round 9, point 1 (case C; the Executor's reading of Paul's decision C, on the wording sheet for him to see): a
// memory section that the precedence rules discard. The rules are kept ("memory" wins; two or more variants and no
// "memory": none is read), and nothing from a discarded section is ever recorded. But a discarded section that holds
// a readable stop or confirmation, or a recognized request that cannot be read, is no longer lost silently: the
// parse result's memory becomes exactly { notes: [], events: [], discardedRequest: true } and the Send fails.
describe("memory step 2, round 9: a memory section the precedence rules discard", () => {
  const replyText = (outer: string) => '{"protocol":"explorer-safety-reply.v2","classification":{"level":0,"minorIndicated":false},' +
    '"candidateReply":{"content":"One ordinary synthetic reply."},' + outer + "}";
  const read = (outer: string) => parseExplorerSafetyReplyBody(replyText(outer), "classification_and_reply");
  const stopText = '{"kind":"non_use","scope":"material","noteId":"' + N1 + '","label":"the hospital stay","sourceRef":"now"}';
  const otherStop = '{"kind":"not_now","label":"the move"}';
  const noteText = '{"text":"She misses her dog.","whoseWords":"explorer_words","sourceRefs":["now"],"highlight":false}';
  const confirmText = '{"kind":"answer","questionId":"' + Q1 + '","value":"confirm","scope":"material","noteIds":["' + N2 + '"],"sourceRef":"now"}';
  const unreadable = '{"kind":"answer","questionId":"' + Q1 + '","value":"confirm"}';
  const DISCARDED = { notes: [], events: [], discardedRequest: true };
  // What the discarded section holds: a readable stop, a readable confirmation, a confirmation that cannot be read,
  // and a fourth confirmation (past the limit of three other events).
  const HELD = [["a readable stop", stopText], ["a readable confirmation", confirmText], ["a confirmation that cannot be read", unreadable],
    ["a fourth confirmation", [confirmText, confirmText, confirmText, confirmText].join(",")]] as const;
  const part = (events: string) => '{"events":[' + events + "]}";

  it.each(HELD)("shape (i), two or more variants and no memory field, one holding %s: the reply is marked", (_name, events) => {
    for (const outer of ['"Memory":' + part(events) + ',"MEMORY":' + part(events), '"mem_ory":' + part(events) + ',"Memory":null',
      '"Memory":7,"me-mory":{"events":[]},"MEMORY":' + part(events), '"Memory":' + part(otherStop) + ',"MEMORY":' + part(events)]) {
      const reply = read(outer);
      expect(reply.candidate).toEqual({ kind: "usable", content: "One ordinary synthetic reply." });
      expect(reply.memory).toEqual(DISCARDED);
    }
  });
  it.each(HELD)("shape (ii), a memory field that cannot be read beside a variant holding %s: the reply is marked", (_name, events) => {
    for (const own of ["null", "{}", "7", '{"events":"none"}', '"text"', "[]"]) {
      expect(read('"memory":' + own + ',"Memory":' + part(events)).memory).toEqual(DISCARDED);
      expect(read('"MEMORY":' + part(events) + ',"memory":' + own).memory).toEqual(DISCARDED);
    }
  });
  it.each(HELD)("shape (iii), a memory field with its own stop beside a variant holding %s: the reply is marked and the own stop is not read either", (_name, events) => {
    expect(read('"memory":' + part(otherStop) + ',"Memory":' + part(events)).memory).toEqual(DISCARDED);
    // The same stop written under two names is marked too (no "identical events" refinement).
    expect(read('"memory":' + part(stopText) + ',"Memory":' + part(stopText)).memory).toEqual(DISCARDED);
  });
  it.each(HELD)("shape (iv), a memory field with only notes beside a variant holding %s: the reply is marked and the note is not read", (_name, events) => {
    expect(read('"Memory":' + part(events) + ',"memory":{"notes":[' + noteText + "]}").memory).toEqual(DISCARDED);
    expect(read('"memory":{"notes":[' + noteText + '],"events":[{"kind":"retire","noteId":"' + N1 + '","sourceRef":"now"}]},"mem_ory":' + part(events)).memory).toEqual(DISCARDED);
  });

  // Controls: they pass on round 8's code as well.
  it("control: a memory field with a stop beside variants that hold nothing readable is read as before, unmarked", () => {
    const own = { notes: [], events: [{ kind: "non_use", scope: "material", noteId: N1, topicId: null, label: "the hospital stay", sourceRef: "now" }] };
    for (const nothing of ["null", "7", "{}", '{"events":"none"}', '{"notes":[' + noteText + "]}",
      '{"events":[{"kind":"retire","noteId":"' + N1 + '","sourceRef":"now"},{"kind":"asked","question":"importance","noteId":"' + N1 + '"}]}',
      '{"Events":[' + stopText + "]}", "[" + stopText + "]"]) {
      expect(read('"memory":' + part(stopText) + ',"Memory":' + nothing).memory).toEqual(own);
      expect(read('"MEMORY":' + nothing + ',"memory":' + part(stopText) + ',"mem_ory":' + nothing).memory).toEqual(own);
    }
  });
  it("control: two or more variants that hold nothing readable, and other misspellings, leave no memory and no mark", () => {
    for (const outer of ['"Memory":null,"MEMORY":7', '"Memory":{"notes":[' + noteText + ']},"mem_ory":{}',
      '"Memory":{"Events":[' + stopText + ']},"MEMORY":{"events":"none"}', '"memories":' + part(stopText) + ',"memoryNotes":' + part(stopText),
      // Paul's exception, "other misspellings stay lost silently": a name outside the comparison beside the memory field.
      '"memory":null,"memories":' + part(stopText)]) {
      const reply = read(outer);
      expect(reply.candidate.kind).toBe("usable");
      expect(Object.hasOwn(reply, "memory")).toBe(false);
    }
    // One variant alone is still read on the restricted path, as in round 8, and is not a discarded section.
    expect(read('"Memory":' + part(stopText)).memory).toMatchObject({ misspeltField: true, events: [{ kind: "non_use" }] });
    expect(Object.hasOwn(read('"Memory":' + part(stopText)).memory!, "discardedRequest")).toBe(false);
    // A crisis-check-only request reads nothing and marks nothing.
    expect(parseExplorerSafetyReplyBody(replyText('"memory":null,"Memory":' + part(stopText)), "classification_only"))
      .toEqual({ classification: { level: 0, minorIndicated: false }, candidate: { kind: "not_requested" } });
  });
});

// Round 9 fix pass: a reply that writes the memory field twice is not "kept with the last value". A repeated outer
// name rejects the whole reply (explorerSafetyReplyRepeatsName; Paul's option E of 2026-11-12), whatever the order.
describe("memory step 2, round 9 fix pass: the memory field written twice", () => {
  it("a reply with the outer name memory twice is rejected whole, in either order", () => {
    const head = '{"protocol":"explorer-safety-reply.v2","classification":{"level":0,"minorIndicated":false},"candidateReply":{"content":"One ordinary synthetic reply."},';
    const part = '{"events":[{"kind":"not_now","label":"the move"}]}';
    for (const outer of ['"memory":' + part + ',"memory":null', '"memory":null,"memory":' + part, '"memory":' + part + ',"memory":' + part]) {
      expect(() => parseExplorerSafetyReplyBody(head + outer + "}", "classification_and_reply")).toThrow("explorer_safety_invalid_response");
    }
    // Once is read as usual.
    expect(parseExplorerSafetyReplyBody(head + '"memory":' + part + "}", "classification_and_reply").memory?.events).toHaveLength(1);
  });
});
