import "server-only";
// Memory step 2 (Paul's decisions of 2026-11-17, Decision_Record_2026-11-17.md: the counter at 18:23:18 CST and
// design question 2). The only import of the token counter in the application: gpt-tokenizer exactly 4.1.0, its
// o200k_base encoding with the ranks bundled in the package, so nothing is loaded over the network.
// PROVIDER AGREEMENT IS UNVERIFIED: no count here was compared with the AI provider's own count. The golden counts in
// the tests were produced by this same library and prove only that the library still counts the same way.
import { countTokens } from "gpt-tokenizer/encoding/o200k_base";

// The plan's allowance for memory text given to one reply (1,000 tokens, labels included). Step 2 supplies only the
// recognition labels of the open stops; step 3's memory points take what the labels leave.
export const EXPLORER_MEMORY_TOKEN_ALLOWANCE = 1_000;
export const EXPLORER_MEMORY_LABEL_COUNT_FAILURE = "explorer_memory_labels_cannot_fit";
// Text such as <|endoftext|> inside a label is counted as ordinary text and never refused.
const COUNT_OPTIONS = Object.freeze({ disallowedSpecial: new Set<string>() });

export type ExplorerMemoryLabelStop = Readonly<{ ref: string; label: string | null }>;
export type ExplorerMemoryLabelFit = Readonly<{
  // One entry per stop, in the given order: the whole label, a beginning of it, or null where the stop has no label.
  labels: readonly (string | null)[];
  shortened: boolean;
  // Tokens of the assembled label text as returned (above the allowance only when overAllowance is true).
  tokens: number;
  // Tokens allowed to one line when the labels were shortened to fit; null when every label is supplied whole or
  // when nothing fits.
  share: number | null;
  // True when the labels cannot fit the allowance even shortened. The labels returned are then each label's first
  // character, so that a context can still be built and recorded; that context must NEVER be sent to the AI.
  overAllowance: boolean;
}>;

export function countExplorerMemoryTokens(text: string): number {
  if (typeof text !== "string") throw new Error(EXPLORER_MEMORY_LABEL_COUNT_FAILURE);
  return countTokens(text, COUNT_OPTIONS);
}
// The counted text: one line per stop, "<ref> <label>" (the reference alone where there is no label), joined by a
// line break. The references are counted with the labels (the more cautious reading of "labels included").
export function assembleExplorerMemoryLabelText(stops: readonly ExplorerMemoryLabelStop[],
  labels: readonly (string | null)[] = stops.map(stop => stop.label)): string {
  return stops.map((stop, index) => labels[index] === null ? stop.ref : stop.ref + " " + labels[index]).join("\n");
}
// The longest beginning of the label, by Unicode code point and without trailing white space, whose line together
// with its line break fits the share; null when not even the first character fits. A longer beginning can need fewer
// tokens than a shorter one, so every length is tried from the longest down.
function longestBeginning(ref: string, label: string, share: number): string | null {
  const points = Array.from(label);
  for (let length = points.length; length >= 1; length--) {
    const beginning = points.slice(0, length).join("").trimEnd();
    if (beginning.length === 0) return null;
    if (countExplorerMemoryTokens(ref + " " + beginning + "\n") <= share) return beginning;
  }
  return null;
}
// Every stop is always listed. When the whole labels fit the allowance they are supplied whole. Otherwise every
// line gets the same share, floor(allowance / number of stops) tokens, and each label is cut to its longest
// beginning that fits; the assembled text is then counted again. Token counts do not add up exactly across line
// breaks, so if that final count is still above the allowance the share is lowered by one token and the labels are
// cut again. A stop is never dropped and a label is never emptied.
// When no share fits (fix round, Paul's decision 4(2): "a context that cannot fit them is not sent and the Send
// fails as an ordinary failed reply"): the result says overAllowance and carries every label cut to its first
// character. The builder still builds that context so the Explorer's message can be saved and the Send counted; the
// composition then makes no AI call and settles the Send as a failed reply.
function fitAtShare(stops: readonly ExplorerMemoryLabelStop[], share: number): (string | null)[] | null {
  const labels: (string | null)[] = [];
  for (const stop of stops) {
    if (stop.label === null) {
      // A stop without a label still takes its place; its reference alone must fit its share.
      if (countExplorerMemoryTokens(stop.ref + "\n") > share) return null;
      labels.push(null);
      continue;
    }
    const beginning = longestBeginning(stop.ref, stop.label, share);
    // Never an empty label and never a missing stop: this share does not fit.
    if (beginning === null) return null;
    labels.push(beginning);
  }
  return labels.length === stops.length ? labels : null;
}
export function fitExplorerMemoryLabels(stops: readonly ExplorerMemoryLabelStop[],
  allowance: number = EXPLORER_MEMORY_TOKEN_ALLOWANCE): ExplorerMemoryLabelFit {
  if (!Number.isSafeInteger(allowance) || allowance < 1) throw new Error(EXPLORER_MEMORY_LABEL_COUNT_FAILURE);
  for (const stop of stops) {
    if (typeof stop.ref !== "string" || stop.ref.length === 0 ||
        !(stop.label === null || (typeof stop.label === "string" && stop.label.trim().length > 0))) {
      throw new Error(EXPLORER_MEMORY_LABEL_COUNT_FAILURE);
    }
  }
  const whole = stops.map(stop => stop.label);
  const wholeTokens = stops.length === 0 ? 0 : countExplorerMemoryTokens(assembleExplorerMemoryLabelText(stops, whole));
  if (wholeTokens <= allowance) {
    return Object.freeze({ labels: Object.freeze(whole), shortened: false, tokens: wholeTokens, share: null, overAllowance: false });
  }
  for (let share = Math.floor(allowance / stops.length); share >= 1; share--) {
    const labels = fitAtShare(stops, share);
    if (labels === null) continue;
    const tokens = countExplorerMemoryTokens(assembleExplorerMemoryLabelText(stops, labels));
    if (tokens <= allowance) {
      return Object.freeze({ labels: Object.freeze(labels), shortened: true, tokens, share, overAllowance: false });
    }
  }
  // Nothing fits. Every stop keeps its place with the shortest non-empty beginning of its label (its first
  // character; a stored label never begins with white space).
  const shortest = stops.map(stop => stop.label === null ? null : Array.from(stop.label.trim())[0]);
  return Object.freeze({ labels: Object.freeze(shortest), shortened: true,
    tokens: countExplorerMemoryTokens(assembleExplorerMemoryLabelText(stops, shortest)), share: null, overAllowance: true });
}

// Round 3 (Paul's answer of 2026-11-18): every label is made safe when its stop is recorded, so that the whole set of
// open labels can always be shortened to fit and a conversation can no longer get stuck over its labels.
// The rule: the line of a label cut to its first character ("<reference> <character>" and its line break) must cost
// at most EXPLORER_MEMORY_SAFE_FIRST_LINE_TOKENS tokens for references of one to three digits. A conversation holds
// at most about 150 stops (about 50 Explorer messages, 3 stops a reply), so the smallest share is 6 tokens a line,
// and 150 lines of at most 6 tokens are at most 900 of the 1,000. Measured: every Latin, Greek, Cyrillic, Hebrew,
// Arabic, Devanagari, Thai, Japanese, Chinese and Korean character and every emoji tried costs 6 or less; a limit
// of 5 would have removed a third of the Chinese and Korean ones. Leading characters that cost more are removed (with any white space after them); if nothing
// is left, the fixed replacement label is used. The stop itself is never refused or dropped for its label.
// Paul approved the replacement label, supplied to the AI as a label, on 2026-12-14
// (WORDING_FOR_PAUL_DRAFT.md). The database uses the same word when it has to replace a label.
export const EXPLORER_MEMORY_LABEL_REPLACEMENT = "Unnamed";
export const EXPLORER_MEMORY_SAFE_FIRST_LINE_TOKENS = 6;
const SAFE_LABEL_REFERENCES = Object.freeze(["s9", "s99", "s999"]);
function firstLineFits(character: string): boolean {
  return SAFE_LABEL_REFERENCES.every(ref =>
    countExplorerMemoryTokens(ref + " " + character + "\n") <= EXPLORER_MEMORY_SAFE_FIRST_LINE_TOKENS);
}
export function safeExplorerMemoryLabel(label: string): string {
  if (typeof label !== "string") return EXPLORER_MEMORY_LABEL_REPLACEMENT;
  let points = Array.from(label.trim());
  while (points.length > 0 && !firstLineFits(points[0])) points = Array.from(points.slice(1).join("").trimStart());
  return points.length === 0 ? EXPLORER_MEMORY_LABEL_REPLACEMENT : points.join("");
}
