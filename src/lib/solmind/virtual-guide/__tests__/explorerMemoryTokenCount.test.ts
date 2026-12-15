import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_OPENAI_MODEL } from "../openAiModelConfiguration";
import { EXPLORER_MEMORY_OUTSTANDING_COUNTING_REFERENCE } from "../explorerConversationContext";
import { EXPLORER_CONVERSATION_LIMITS } from "../../explorerConversationContract";
import { EXPLORER_SAFETY_REPLY_LIMITS, fitExplorerSafetyMemoryLabel } from "../explorerSafetyReplyContract";
import {
  EXPLORER_MEMORY_LABEL_COUNT_FAILURE, EXPLORER_MEMORY_LABEL_REPLACEMENT, EXPLORER_MEMORY_SAFE_FIRST_LINE_TOKENS,
  EXPLORER_MEMORY_TOKEN_ALLOWANCE, assembleExplorerMemoryLabelText, countExplorerMemoryTokens, fitExplorerMemoryLabels,
  safeExplorerMemoryLabel,
} from "../explorerMemoryTokenCount";

// Memory step 2 (2026-11-17): the approved offline token counter, gpt-tokenizer exactly 4.1.0, o200k_base.
// PROVIDER AGREEMENT IS UNVERIFIED. Every expected count below was produced by this same library (on 2026-11-17),
// not by the AI provider and not by the provider's own tokenizer. The counts prove only that the library still
// counts these texts the same way; whether the provider counts them the same way has not been checked, because
// that needs either a download or a live call, and both need their own approval.
const PACKAGE_ROOT = dirname(createRequire(import.meta.url).resolve("gpt-tokenizer/package.json"));
const LABEL_80 = "The argument with my sister about selling our mother's house after the funeral x";
const stops = (count: number, label: (index: number) => string | null) =>
  Array.from({ length: count }, (_unused, index) => ({ ref: "s" + (index + 1), label: label(index) }));
afterEach(() => { vi.unstubAllGlobals(); });

describe("memory step 2: the token counter (provider agreement unverified)", () => {
  it("is the approved library at exactly version 4.1.0, pinned without a range in package.json", () => {
    const installed = JSON.parse(readFileSync(join(PACKAGE_ROOT, "package.json"), "utf8")) as { version: string; license: string };
    expect(installed.version).toBe("4.1.0");
    const app = JSON.parse(readFileSync(resolve(process.cwd(), "package.json"), "utf8")) as { dependencies: Record<string, string> };
    expect(app.dependencies["gpt-tokenizer"]).toBe("4.1.0");
  });

  it.each([
    ["", 0],
    ["hello world", 2],
    ["s1 " + LABEL_80, 16],
    ["Don't use that: the 2019 hospital stay (ward 4B), please!", 18],
    ["caf\u{e9} na\u{ef}ve fa\u{e7}ade", 5],
    ["\u{6bcd}\u{89aa}\u{306e}\u{5bb6}\u{3092}\u{58f2}\u{308b}\u{3053}\u{3068}", 8],
    ["grief \u{1F622} and the dog \u{1F415}", 10],
    ["a\u{85}b", 4],
    ["\u{feff}start", 2],
    // A special-token string inside a label is ordinary text: counted, never refused.
    ["<|endoftext|>", 7],
    ["s1 a\ns2 b", 7],
  ] as const)("golden count from the library itself, not from the provider: %j is %i tokens", (text, tokens) => {
    expect(countExplorerMemoryTokens(text)).toBe(tokens);
  });

  it("counts the assembled text: one line per stop, the reference alone where there is no label", () => {
    const list = [{ ref: "s1", label: "the dog" }, { ref: "s2", label: null }, { ref: "s7", label: "my sister" }];
    expect(assembleExplorerMemoryLabelText(list)).toBe("s1 the dog\ns2\ns7 my sister");
    const fit = fitExplorerMemoryLabels(list);
    expect(fit).toEqual({ labels: ["the dog", null, "my sister"], shortened: false,
      tokens: countExplorerMemoryTokens("s1 the dog\ns2\ns7 my sister"), share: null, overAllowance: false });
    expect(fitExplorerMemoryLabels([])).toEqual({ labels: [], shortened: false, tokens: 0, share: null, overAllowance: false });
    expect(EXPLORER_MEMORY_TOKEN_ALLOWANCE).toBe(1_000);
  });

  // REPLACED IN ROUND 3 (Paul's answer of 2026-11-18; this replacement test goes to him for approval). The test he
  // first approved ("the configured model still maps to o200k_base per the library's own model table") could not
  // pass: the library's table lists no model for o200k_base and does not list gpt-5.6-luna. This test checks instead
  // (1) that for the configured model the library falls back to its default encoding and that this default is
  // o200k_base, and (2) that a fixed sample counts to an exact golden number with the application's counter.
  // AGREEMENT WITH THE AI PROVIDER'S OWN COUNT IS UNVERIFIED: the golden number was produced by this same library.
  it("the configured model falls back to the library's default encoding, o200k_base, and a fixed sample counts to its golden number", async () => {
    expect(DEFAULT_OPENAI_MODEL).toBe("gpt-5.6-luna");
    const mapping = await import("gpt-tokenizer/mapping") as { DEFAULT_ENCODING: string; modelToEncodingMap: Record<string, string> };
    // Round 4: the configured model is really absent from the library's own table of models (so the default is
    // what applies, not an entry that happens to say the same). The table itself is the real one: it lists the
    // models that use another encoding, and none of its names is the configured model.
    expect(Object.hasOwn(mapping.modelToEncodingMap, DEFAULT_OPENAI_MODEL)).toBe(false);
    expect(mapping.modelToEncodingMap[DEFAULT_OPENAI_MODEL]).toBeUndefined();
    expect(Object.keys(mapping.modelToEncodingMap).length).toBeGreaterThan(50);
    expect(mapping.modelToEncodingMap["gpt-4"]).toBe("cl100k_base");
    // The library's rule: a model that is not listed uses the default encoding.
    const encoding = mapping.modelToEncodingMap[DEFAULT_OPENAI_MODEL] ?? mapping.DEFAULT_ENCODING;
    expect(mapping.DEFAULT_ENCODING).toBe("o200k_base");
    expect(encoding).toBe("o200k_base");
    // The fixed sample: two label lines as the application assembles them.
    expect(countExplorerMemoryTokens("s1 The garden is quiet today.\ns2 Unnamed")).toBe(12);
  });

  it("the application imports the library in one module only, and only its o200k_base encoding", () => {
    const source = readFileSync(resolve(process.cwd(), "src/lib/solmind/virtual-guide/explorerMemoryTokenCount.ts"), "utf8");
    const imports = [...source.matchAll(/^import .*? from "([^"]+)";$|^import "([^"]+)";$/gm)].map(match => match[1] ?? match[2]);
    expect(imports).toEqual(["server-only", "gpt-tokenizer/encoding/o200k_base"]);
    expect(source).not.toMatch(/\brequire\s*\(|\bimport\s*\(/);
  });

  it("loads nothing over the network: every file behind the encoding is inside the package and makes no network call", () => {
    // Follow the static imports of the encoding module, in both builds the package ships.
    for (const build of ["esm", "cjs"]) {
      const pending = [join(PACKAGE_ROOT, build, "encoding", "o200k_base.js")];
      const seen = new Set<string>();
      while (pending.length > 0) {
        const file = pending.pop()!;
        if (seen.has(file)) continue;
        seen.add(file);
        expect(file.startsWith(PACKAGE_ROOT)).toBe(true);
        const source = readFileSync(file, "utf8");
        // Comments may name web addresses; what must not exist is a call that could reach the network or load code
        // or data from outside the package.
        // The ranks file is the vocabulary itself, so any word can occur inside its data: for it only the statements
        // that could load something are looked for. Every other file is also searched for network calls.
        const data = file.includes(join(build, "bpeRanks"));
        if (!data) {
          expect(source).not.toMatch(/\bfetch\s*\(|XMLHttpRequest|WebSocket|EventSource|sendBeacon|\bimport\s*\(|importScripts/);
          expect(source).not.toMatch(/node:(?:https?|net|tls|dgram|dns|child_process|fs)|["'](?:https?|net|tls|dgram|dns|child_process|fs)["']/);
        }
        const specifiers = [...source.matchAll(/^\s*(?:import|export)\s[^;\n]*?\bfrom\s*"([^"]+)"|^\s*import\s*"([^"]+)"|\brequire\(\s*["']([^"']+)["']\s*\)/gm)]
          .map(match => match[1] ?? match[2] ?? match[3]);
        for (const specifier of specifiers) {
          expect(specifier.startsWith("./") || specifier.startsWith("../")).toBe(true);
          pending.push(resolve(dirname(file), specifier));
        }
      }
      // The ranks are bundled: the encoding's own data file is among the files followed.
      expect([...seen].some(file => file.endsWith(join("bpeRanks", "o200k_base.js")))).toBe(true);
      expect(seen.size).toBeGreaterThan(5);
    }
  });

  it("still counts and fits when every network entry point of the runtime throws", () => {
    const refuse = () => { throw new Error("network_used"); };
    vi.stubGlobal("fetch", refuse);
    vi.stubGlobal("XMLHttpRequest", refuse);
    vi.stubGlobal("WebSocket", refuse);
    expect(countExplorerMemoryTokens("s1 " + LABEL_80)).toBe(16);
    expect(fitExplorerMemoryLabels(stops(59, () => LABEL_80)).shortened).toBe(true);
  });
});

describe("memory step 2: recognition labels inside the 1,000-token allowance", () => {
  it("measured: 58 stops with an 80-character English label fit whole; the 59th makes every label take an equal share", () => {
    expect(LABEL_80).toHaveLength(80);
    // Just under full length.
    const under = fitExplorerMemoryLabels(stops(58, () => LABEL_80));
    expect(under).toMatchObject({ shortened: false, tokens: 985, share: null });
    expect(under.labels.every(label => label === LABEL_80)).toBe(true);
    // Just over: the whole labels would need 1,002 tokens.
    expect(countExplorerMemoryTokens(assembleExplorerMemoryLabelText(stops(59, () => LABEL_80)))).toBe(1_002);
    const over = fitExplorerMemoryLabels(stops(59, () => LABEL_80));
    expect(over).toMatchObject({ shortened: true, share: 16, tokens: 943 });
    expect(over.labels).toHaveLength(59);
    for (const label of over.labels) {
      expect(label).toBe("The argument with my sister about selling our mother's house after the funeral");
      expect(LABEL_80.startsWith(label!)).toBe(true);
    }
    expect(over.tokens).toBeLessThanOrEqual(EXPLORER_MEMORY_TOKEN_ALLOWANCE);
  });

  it("150 stops (the most a conversation of about 50 Explorer messages can record): every stop listed, 6 tokens a line", () => {
    const list = stops(150, index => index % 10 === 0 ? null : LABEL_80);
    const fit = fitExplorerMemoryLabels(list);
    expect(fit.shortened).toBe(true);
    expect(fit.share).toBe(6);
    expect(fit.labels).toHaveLength(150);
    expect(fit.tokens).toBeLessThanOrEqual(EXPLORER_MEMORY_TOKEN_ALLOWANCE);
    expect(countExplorerMemoryTokens(assembleExplorerMemoryLabelText(list, fit.labels))).toBe(fit.tokens);
    fit.labels.forEach((label, index) => {
      if (list[index].label === null) expect(label).toBeNull();
      else {
        // Never dropped, never emptied, always a beginning of the stored label.
        expect(label).toBe("The argument with");
        expect(list[index].label!.startsWith(label!)).toBe(true);
      }
    });
    const whole = fitExplorerMemoryLabels(stops(150, () => LABEL_80));
    expect(whole).toMatchObject({ shortened: true, share: 6, tokens: 899 });
  });

  it("stops that begin with the same words and differ only beyond the cut get the same shortened label", () => {
    // What a shortened label can still tell apart: nothing beyond the cut. The two stops below stay two entries
    // with their own references, but their labels read the same once shortened (Paul accepted this edge case for
    // the first test, 2026-11-17, design question 2).
    const list = stops(150, index => index === 0 ? "The argument with my sister about the house"
      : index === 1 ? "The argument with my brother about the will" : LABEL_80);
    const fit = fitExplorerMemoryLabels(list);
    expect(fit.labels[0]).toBe("The argument with");
    expect(fit.labels[1]).toBe("The argument with");
    expect(list[0].label).not.toBe(list[1].label);
    // With few stops the same two labels are supplied whole and stay distinct.
    const few = fitExplorerMemoryLabels(list.slice(0, 2));
    expect(few.labels).toEqual([list[0].label, list[1].label]);
  });

  it("the allowance check itself: a smaller allowance shortens, a larger one does not", () => {
    const list = stops(10, () => LABEL_80);
    const whole = countExplorerMemoryTokens(assembleExplorerMemoryLabelText(list));
    expect(fitExplorerMemoryLabels(list, whole).shortened).toBe(false);
    const tight = fitExplorerMemoryLabels(list, whole - 1);
    expect(tight.shortened).toBe(true);
    expect(tight.tokens).toBeLessThanOrEqual(whole - 1);
    expect(tight.labels.every((label, index) => label !== null && label.length > 0 && list[index].label!.startsWith(label))).toBe(true);
  });

  it("a set that cannot fit even shortened is marked over the allowance: every stop keeps its place with its label's first character", () => {
    // 4 tokens allowed in all for 2 stops: 2 tokens a line cannot hold a reference and one character.
    const over = fitExplorerMemoryLabels(stops(2, index => index === 0 ? LABEL_80 : "my sister"), 4);
    expect(over).toMatchObject({ labels: ["T", "m"], shortened: true, share: null, overAllowance: true });
    expect(over.tokens).toBeGreaterThan(4);
    expect(over.tokens).toBe(countExplorerMemoryTokens("s1 T\ns2 m"));
    // A stop without a label keeps its place too.
    expect(fitExplorerMemoryLabels([{ ref: "s1", label: LABEL_80 }, { ref: "s2", label: null }, { ref: "s3", label: "x y" }], 4))
      .toMatchObject({ labels: ["T", null, "x"], overAllowance: true });
    // The same stops with room are not marked.
    expect(fitExplorerMemoryLabels(stops(2, () => LABEL_80), 12)).toMatchObject({ overAllowance: false, shortened: true });
    expect(fitExplorerMemoryLabels(stops(1, () => LABEL_80), 4)).toMatchObject({ labels: ["The"], overAllowance: false });
    // Input that cannot be counted at all still throws.
    for (const bad of [0, -1, 1.5, Number.NaN]) {
      expect(() => fitExplorerMemoryLabels(stops(1, () => "a"), bad)).toThrow(EXPLORER_MEMORY_LABEL_COUNT_FAILURE);
    }
    expect(() => fitExplorerMemoryLabels([{ ref: "s1", label: "   " }])).toThrow(EXPLORER_MEMORY_LABEL_COUNT_FAILURE);
    expect(() => fitExplorerMemoryLabels([{ ref: "", label: "a" }])).toThrow(EXPLORER_MEMORY_LABEL_COUNT_FAILURE);
  });

  // The brief assumed "one character never needs more than the smallest share" (6 tokens at 150 stops). MEASURED,
  // not assumed: a single character alone needs at most 4 tokens, but its line (reference, space, the character and
  // the line break) needs up to 8. So 150 stops fit only when no label begins with one of those rare characters.
  it("measured over every Unicode character: one character needs at most 4 tokens, its line at most 8", () => {
    let single = 0, line = 0, lineAt = 0;
    for (let point = 0x20; point <= 0x10ffff; point++) {
      if (point >= 0xd800 && point <= 0xdfff) continue;
      const character = String.fromCodePoint(point);
      const alone = countExplorerMemoryTokens(character);
      if (alone > single) single = alone;
      // Only characters that cost more than 2 tokens alone can make the longest line.
      if (alone > 2) {
        const tokens = countExplorerMemoryTokens("s150 " + character + "\n");
        if (tokens > line) { line = tokens; lineAt = point; }
      }
    }
    expect(single).toBe(4);
    expect(line).toBe(8);
    expect(lineAt).toBe(0x10000);
    for (const ref of ["s9", "s99", "s150"]) expect(countExplorerMemoryTokens(ref + " \u{10000}\n")).toBe(8);
    // Ordinary writing is well inside the smallest share of 6: Latin, accented Latin, Chinese or Japanese, an emoji.
    for (const first of ["a", "\u{e9}", "\u{6bcd}", "\u{1F622}"]) {
      expect(countExplorerMemoryTokens("s150 " + first + "\n")).toBeLessThanOrEqual(5);
    }
  }, 180_000);

  it("a question stop has no label: its line is its reference alone, and it keeps its place when labels are shortened", () => {
    const list = [{ ref: "s1", label: "the dog" }, { ref: "s2", label: null }];
    expect(assembleExplorerMemoryLabelText(list)).toBe("s1 the dog\ns2");
    const many = stops(150, index => index === 40 ? null : LABEL_80);
    const fit = fitExplorerMemoryLabels(many);
    expect(fit.overAllowance).toBe(false);
    expect(fit.labels[40]).toBeNull();
    expect(assembleExplorerMemoryLabelText(many, fit.labels).split("\n")[40]).toBe("s41");
  });

  it("the worst case, measured: such labels still fit for 125 stops and cannot fit from 126 stops on", () => {
    const worst = "\u{10000}".repeat(40);
    expect(worst).toHaveLength(80);
    const fits = fitExplorerMemoryLabels(stops(125, () => worst));
    expect(fits).toMatchObject({ shortened: true, share: 8, tokens: 999 });
    expect(fits.labels.every(label => label === "\u{10000}")).toBe(true);
    expect(fits.overAllowance).toBe(false);
    for (const count of [126, 150]) {
      const over = fitExplorerMemoryLabels(stops(count, () => worst));
      expect(over.overAllowance).toBe(true);
      expect(over.labels).toHaveLength(count);
      expect(over.labels.every(label => label === "\u{10000}")).toBe(true);
      expect(over.tokens).toBeGreaterThan(EXPLORER_MEMORY_TOKEN_ALLOWANCE);
    }
    // One such label among 150 ordinary ones is enough: the set is over the allowance, and no stop is quietly dropped.
    const one = fitExplorerMemoryLabels(stops(150, index => index === 77 ? worst : LABEL_80));
    expect(one.overAllowance).toBe(true);
    expect(one.labels).toHaveLength(150);
    expect(one.labels[77]).toBe("\u{10000}");
    expect(one.labels[0]).toBe("T");
    // 150 stops in Chinese or Japanese, or beginning with an emoji, fit.
    expect(fitExplorerMemoryLabels(stops(150, () => "\u{6bcd}\u{89aa}\u{306e}\u{5bb6}\u{3092}\u{58f2}\u{308b}\u{3053}\u{3068}".repeat(8))))
      .toMatchObject({ shortened: true, share: 6, tokens: 899 });
    expect(fitExplorerMemoryLabels(stops(150, () => "\u{1F622}".repeat(40)))).toMatchObject({ shortened: true, share: 6, tokens: 749 });
  });

  // Round 3: every label is made safe when its stop is recorded, so the whole set can always be shortened to fit.
  it("a safe label begins with a character whose line fits the smallest share; ordinary writing is never changed", () => {
    expect(EXPLORER_MEMORY_LABEL_REPLACEMENT).toBe("Unnamed");
    expect(EXPLORER_MEMORY_SAFE_FIRST_LINE_TOKENS).toBe(6);
    for (const ordinary of [LABEL_80, "the dog", "caf\u{e9} on the corner", "\u{6bcd}\u{89aa}\u{306e}\u{5bb6}", "\u{1F622} the day it rained", "2019, the hospital",
      "Unnamed"]) expect(safeExplorerMemoryLabel(ordinary)).toBe(ordinary);
    // Leading rare characters are removed, with the white space after them; the rest of the label is kept.
    expect(safeExplorerMemoryLabel("\u{10000}\u{10001} the old house")).toBe("the old house");
    expect(safeExplorerMemoryLabel("\u{10000}abc")).toBe("abc");
    expect(safeExplorerMemoryLabel("  the dog  ")).toBe("the dog");
    // Nothing left: the fixed replacement, never an empty label.
    for (const nothing of ["\u{10000}".repeat(40), "\u{10000} \u{10001}", "", "   "]) expect(safeExplorerMemoryLabel(nothing)).toBe("Unnamed");
    expect(safeExplorerMemoryLabel(7 as unknown as string)).toBe("Unnamed");
    // The property itself, for every reference width, on safe labels of every kind above.
    for (const label of [LABEL_80, "\u{6bcd}\u{89aa}", "\u{1F622} x", safeExplorerMemoryLabel("\u{10000}abc"), "Unnamed"]) {
      const first = Array.from(label)[0];
      for (const ref of ["s9", "s99", "s150", "s999"]) expect(countExplorerMemoryTokens(ref + " " + first + "\n")).toBeLessThanOrEqual(6);
    }
  });

  it("with safe labels the worst case always fits: 150 stops that were recorded with rare characters are all listed, none over the allowance", () => {
    const worst = "\u{10000}".repeat(40);
    // Unsafe as typed: over the allowance (round 2's backstop).
    expect(fitExplorerMemoryLabels(stops(150, () => worst)).overAllowance).toBe(true);
    // Made safe at recording: every one becomes the replacement label and the set fits.
    const replaced = fitExplorerMemoryLabels(stops(150, () => safeExplorerMemoryLabel(worst)));
    expect(replaced).toMatchObject({ overAllowance: false, shortened: false });
    expect(replaced.tokens).toBeLessThanOrEqual(EXPLORER_MEMORY_TOKEN_ALLOWANCE);
    // Rare characters in front of ordinary words, mixed with ordinary labels and labels in other scripts.
    const mixed = stops(150, index => safeExplorerMemoryLabel(index % 3 === 0 ? worst.slice(0, 8) + " " + LABEL_80.slice(0, 60)
      : index % 3 === 1 ? "\u{6bcd}\u{89aa}\u{306e}\u{5bb6}\u{3092}\u{58f2}\u{308b}\u{3053}\u{3068}".repeat(8) : "\u{1F622}".repeat(40)));
    const fit = fitExplorerMemoryLabels(mixed);
    expect(fit.overAllowance).toBe(false);
    expect(fit.labels).toHaveLength(150);
    expect(fit.tokens).toBeLessThanOrEqual(EXPLORER_MEMORY_TOKEN_ALLOWANCE);
    fit.labels.forEach((label, index) => expect(label !== null && label.length > 0 && mixed[index].label!.startsWith(label)).toBe(true));
  });

  it("measured over every Unicode character: a first character that passes the safe-label rule keeps its line within 6 tokens, so 150 such lines are at most 900", () => {
    let kept = 0, removed = 0;
    for (let point = 0x21; point <= 0x10ffff; point++) {
      if (point >= 0xd800 && point <= 0xdfff) continue;
      const character = String.fromCodePoint(point);
      if (character.trim().length === 0) continue;
      const safe = safeExplorerMemoryLabel(character + "x");
      if (safe === character + "x") {
        kept++;
        if (countExplorerMemoryTokens(character) > 2) expect(countExplorerMemoryTokens("s999 " + character + "\n")).toBeLessThanOrEqual(6);
      } else { removed++; expect(safe).toBe("x"); }
    }
    // Measured: 68,206 characters pass as a first character; the others (mostly unassigned or rare) are removed.
    expect(kept).toBe(68_206);
    expect(removed).toBeGreaterThan(0);
    // Ordinary writing passes whole: every character of these scripts is kept as a first character (Latin, Greek,
    // Cyrillic, Hebrew, Arabic, Devanagari, Thai, Japanese, Chinese, Korean, emoji).
    for (const [from, to] of [[0x21, 0x7e], [0xa1, 0x24f], [0x370, 0x3ff], [0x400, 0x4ff], [0x5d0, 0x5ea], [0x620, 0x64a], [0x904, 0x939],
      [0xe01, 0xe3a], [0x3041, 0x3096], [0x30a1, 0x30fa], [0x4e00, 0x9fff], [0xac00, 0xd7a3], [0x1f300, 0x1faff]]) {
      for (let point = from; point <= to; point++) {
        const character = String.fromCodePoint(point);
        if (character.trim().length === 0) continue;
        expect(safeExplorerMemoryLabel(character + "x")).toBe(character + "x");
      }
    }
  }, 240_000);

  it("never cuts inside a character and never leaves trailing white space", () => {
    const list = stops(150, () => "ab \u{1F622}\u{1F622} cd ef gh ij kl mn op qr st uv wx yz and more words to fill the label up");
    const fit = fitExplorerMemoryLabels(list);
    for (const label of fit.labels) {
      expect(label).not.toBeNull();
      expect(label).toBe(label!.trimEnd());
      expect(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/u.test(label!)).toBe(false);
      expect(list[0].label!.startsWith(label!)).toBe(true);
    }
  });
});

// Round 4 (Paul, 2026-11-18 19:06:41 CST; the count kept as built, one "<ref> <label>" line per stop).
describe("memory step 2, round 4: all labels fit at the most stops one conversation can reach", () => {
  // Round 8 (Paul's case E, 2026-11-20) moved these tests from 150 stops with references up to s200 to the ceiling
  // the database now enforces: at most 166 open stops (recorded stops and outstanding requests together) and stop
  // numbers up to 999. Before round 7 the number followed from other limits (50 answers, three recorded stops
  // each); since round 7 nothing but this ceiling bounds it. An outstanding request has no reference; it is counted
  // as a line with the reference s999 (the builder's stand-in), so the worst list is 166 lines numbered up to s999.
  const MOST = 166;
  const HIGHEST = 999;
  const highest = (label: (index: number) => string | null) =>
    Array.from({ length: MOST }, (_unused, index) => ({ ref: "s" + (HIGHEST - MOST + 1 + index), label: label(index) }));
  // A label as it is recorded: fitted by the reply parser, then made safe by the counter's rule.
  const recorded = (label: unknown) => safeExplorerMemoryLabel(fitExplorerSafetyMemoryLabel(label));
  const counted = (list: readonly { ref: string; label: string | null }[]) => {
    const fit = fitExplorerMemoryLabels(list);
    expect(fit.overAllowance).toBe(false);
    expect(fit.labels).toHaveLength(list.length);
    expect(fit.tokens).toBeLessThanOrEqual(EXPLORER_MEMORY_TOKEN_ALLOWANCE);
    // Counted as built: the very text of the lines, counted again.
    expect(countExplorerMemoryTokens(assembleExplorerMemoryLabelText(list, fit.labels))).toBe(fit.tokens);
    // Every stop keeps its line, and every label a beginning of itself (never emptied).
    fit.labels.forEach((label, index) => {
      if (list[index].label === null) expect(label).toBeNull();
      else expect(label !== null && label.length > 0 && list[index].label!.startsWith(label)).toBe(true);
    });
    return fit;
  };

  it("the number is 166 open stops, with references up to s999 (three digits): 166 lines of at most 6 tokens are 996", () => {
    expect(EXPLORER_CONVERSATION_LIMITS.messages).toBe(100);
    expect(EXPLORER_SAFETY_REPLY_LIMITS.memoryStops).toBe(3);
    expect(MOST * EXPLORER_MEMORY_SAFE_FIRST_LINE_TOKENS).toBe(996);
    expect((MOST + 1) * EXPLORER_MEMORY_SAFE_FIRST_LINE_TOKENS).toBeGreaterThan(EXPLORER_MEMORY_TOKEN_ALLOWANCE);
    expect(highest(() => null)[0].ref).toBe("s834");
    expect(highest(() => null)[165].ref).toBe("s999");
    expect(EXPLORER_MEMORY_OUTSTANDING_COUNTING_REFERENCE).toBe("s999");
  });

  it("166 outstanding requests, every one counted under the stand-in reference s999, fit like 166 stops", () => {
    for (const label of [recorded(LABEL_80), recorded(""), recorded("\u{6bcd}\u{89aa}\u{306e}\u{5bb6}".repeat(20)), recorded("\u{1F622}".repeat(40))]) {
      const fit = counted(Array.from({ length: MOST }, () => ({ ref: EXPLORER_MEMORY_OUTSTANDING_COUNTING_REFERENCE, label })));
      expect(fit.tokens).toBeLessThanOrEqual(MOST * EXPLORER_MEMORY_SAFE_FIRST_LINE_TOKENS);
    }
    // Stops and outstanding requests mixed, 166 together.
    counted([...highest(() => recorded(LABEL_80)).slice(0, 100), ...Array.from({ length: 66 }, () => ({ ref: "s999", label: recorded("\u{6bcd}\u{89aa}\u{306e}\u{5bb6}") }))]);
  });

  it("166 stops whose labels are references only (no label at all) fit, and 150 still take 449 tokens", () => {
    expect(counted(stops(150, () => null))).toMatchObject({ tokens: 449, shortened: false });
    const high = counted(highest(() => null));
    expect(high.shortened).toBe(false);
    expect(high.tokens).toBeLessThanOrEqual(MOST * 3);
    // Even the most stops the read itself accepts (256) fit as references only.
    expect(countExplorerMemoryTokens(assembleExplorerMemoryLabelText(stops(256, () => null), stops(256, () => null).map(() => null))))
      .toBeLessThanOrEqual(EXPLORER_MEMORY_TOKEN_ALLOWANCE);
  });

  it("166 stops with every kind of recorded label fit, with the highest references: long, short, other scripts, emoji, the fixed word", () => {
    const kinds: readonly unknown[] = [
      LABEL_80, "x".repeat(500), "  padded \r\n", "two\nlines", "", null, 7,
      "\u{6bcd}\u{89aa}\u{306e}\u{5bb6}\u{3092}\u{58f2}\u{308b}\u{3053}\u{3068}".repeat(30), "\u{1F622}".repeat(300),
      "\u{10000}".repeat(90), "\u{10000}\u{10000} her sister's wedding", "\u{d55c}\u{ad6d}\u{c5b4}".repeat(40),
      "\u{0627}\u{0644}\u{0639}\u{0631}\u{0628}\u{064a}\u{0629} ".repeat(20), "W".repeat(79) + " tail",
    ];
    for (const kind of kinds) {
      const label = recorded(kind);
      // What is recorded is always a valid label.
      expect(label.length > 0 && label.length <= 80 && label === label.trim() && !/[\n\r]/.test(label)).toBe(true);
      counted(highest(() => label));
      counted(stops(MOST, () => label));
    }
    // All kinds mixed, with stops that have no label among them.
    const mixed = counted(highest(index => index % 15 === 14 ? null : recorded(kinds[index % kinds.length])));
    expect(mixed.shortened).toBe(true);
    // The fixed word on every stop is not even shortened.
    expect(counted(highest(() => recorded("")))).toMatchObject({ shortened: false });
    expect(recorded("")).toBe(EXPLORER_MEMORY_LABEL_REPLACEMENT);
  });

  it("at the smallest share every recorded label still fits: 166 lines of the first-character rule's 6 tokens are 996", () => {
    expect(EXPLORER_MEMORY_SAFE_FIRST_LINE_TOKENS * MOST).toBeLessThanOrEqual(EXPLORER_MEMORY_TOKEN_ALLOWANCE);
    // The costliest first characters the safe-label rule lets through, on every one of the 166 stops.
    for (const first of ["\u{6bcd}", "\u{1F622}", "\u{d55c}", "\u{0639}", "W", "\u{00e9}"]) {
      const label = recorded(first.repeat(first.length === 2 ? 40 : 80));
      expect(label.startsWith(first)).toBe(true);
      const fit = counted(highest(() => label));
      expect(fit.tokens).toBeLessThanOrEqual(EXPLORER_MEMORY_SAFE_FIRST_LINE_TOKENS * MOST);
    }
  });
});

// Round 7 (2026-11-19), measured for the report, no rule changed: since the database records every stop that names
// no note (its point 3), a conversation can have more open stops than the 150 the label fitting was proven for. These
// are the counter's own limits, counted as built. Past them the set is marked over the allowance: the message is
// saved, no AI call is made and the Send ends as the ordinary failed reply.
describe("memory step 2, round 7: how many open stops the 1,000-token allowance can list (measured)", () => {
  const from = (first: number, count: number, label: string | null) =>
    Array.from({ length: count }, (_unused, index) => ({ ref: "s" + (first + index), label }));
  it.each([
    ["labelled stops, references up to three digits", 1, "Unnamed", 250],
    ["labelled stops, an 80-character English label", 1, LABEL_80, 250],
    ["labels that begin with a Japanese character", 1, "\u{6bcd}\u{89aa}\u{306e}\u{5bb6}\u{3092}\u{58f2}\u{308b}", 200],
    ["labelled stops, references of four digits", 1000, LABEL_80, 200],
    ["stops with no label, references up to three digits", 1, null, 333],
    ["stops with no label, references of four digits", 1000, null, 250],
  ] as const)("%s: %s", (_name, first, label, most) => {
    const fits = fitExplorerMemoryLabels(from(first, most, label));
    expect(fits.overAllowance).toBe(false);
    expect(fits.tokens).toBeLessThanOrEqual(EXPLORER_MEMORY_TOKEN_ALLOWANCE);
    expect(fits.labels).toHaveLength(most);
    expect(fitExplorerMemoryLabels(from(first, most + 1, label)).overAllowance).toBe(true);
  });
});
