import { expect, it } from "vitest";
import { EXPLORER_SAFE_CONTEXT_LIMITS } from "../../context/explorerSafeContext";
import { getExplorerPrivateConfigurationCandidate } from "../explorerPrivateConfiguration";
import { EXPLORER_MEMORY_INSTRUCTIONS, EXPLORER_MEMORY_NOT_NOW_INSTRUCTION, EXPLORER_TIME_INSTRUCTIONS, explorerSafetyHttpInstructions } from "../openAiLunaExplorerSafetyTransport";

// Item 2 of the fixes from the product owner's test of 2026-12-02. He approved these exact words on 2026-12-14 at
// 23:13:09 CST ("I approve Item 2 words as recommended."; ITEM2_WORDS_FOR_PAUL.md). The sentences below were copied
// from that paper, independently of the two instruction owners; changing them needs his approval of the new words.
const SENTENCE = {
  thatsRight: "When supplied state shows a Waypoint is confirmed and the Explorer says \"That's right\", acknowledge it briefly in your own words, without opening with or repeating their \"That's right\", and continue from what matters to them.",
  afterSetDown: "When they set a topic down, unless they are leaving for now, end with one easy question about what comes next, with up to three choices when permitted, such as a related angle on what they shared (how it affects someone close to them, or how another person's words affected them), an unfinished topic you may offer, or how much another Compass point matters to them; never a related angle alone.",
  setDownRule: "Leave a topic they set down alone for the rest of this conversation unless they raise it; as they set it down, a related angle may be one choice among several.",
  returningGreeting: "When the supplied context shows the Explorer is back after at least thirty minutes and greets you without a topic, welcome them back briefly and offer up to three choices when permitted: at most one gentle follow-up (an unfinished topic you may offer, or how a confirmed Waypoint is going unless its topic is set down), the others neutral, such as something new.",
  alreadyOffered: "Follow any topic the Explorer chooses; otherwise offer each unfinished topic at most once per conversation, only when the supplied context shows it has neither been offered already nor set down; if either is unknown, offer something new instead.",
  neutralChoices: "For a returning greeting without a topic after a loss or a conflict, keep all choices neutral.",
  notNow: "On \"not now\", leave the topic alone for the rest of this conversation unless the Explorer raises it, apart from a related angle offered as one of several choices as they set it down; thirty minutes away does not lift this pause.",
  time: "timeContext, when present, gives the time each supplied message was sent, in universal time, matched to currentSessionMessages by order, and the time SolMind prepares the request for the current message; backAfterThirtyMinutes, worked out by SolMind, is true when the Explorer is back after at least thirty minutes; setDown lists each open not_now stop by its reference with earlierDay, worked out by SolMind: true when its latest set-down was on an earlier day for the Explorer, false when not, null when unknown. Never work these two out yourself, never state the Explorer's local time or time zone, and treat earlierDay as information only; it does not by itself permit raising the topic.",
  // The matching sentence for a Waypoint that was changed or taken up again: approved by description ("the same
  // change"), so it is the confirmation sentence with only its subject different.
  changedWaypoint: "When supplied state shows a Waypoint was changed or taken up again and the Explorer says \"That's right\", acknowledge it briefly in your own words, without opening with or repeating their \"That's right\", and continue from what matters to them.",
};
const REPLACED = [
  "When supplied state shows a Waypoint is confirmed and the Explorer says \"That's right\", acknowledge it briefly and continue from what matters to them.",
  "Leave a topic they set down alone for the rest of this conversation unless they raise it.",
  "Follow any topic the Explorer chooses; otherwise offer each unfinished topic at most once per conversation, only when the supplied context shows it has neither been offered already nor set down, and if either is unknown, let the Explorer choose what comes next.",
  "On \"not now\", leave the topic alone for the rest of this conversation unless the Explorer raises it; thirty minutes away does not lift this pause.",
  "When supplied state shows a Waypoint was changed or taken up again and the Explorer says \"That's right\", acknowledge it briefly and continue from what matters to them.",
];
function texts() {
  const candidate = getExplorerPrivateConfigurationCandidate();
  if (candidate === null) throw new Error("pinned_candidate_unavailable");
  return { role: candidate.roleBehavior.text, policy: candidate.globalPolicy.text, crisis: candidate.crisisBehavior.text,
    ordinary: explorerSafetyHttpInstructions("classification_and_reply"), classification: explorerSafetyHttpInstructions("classification_only") };
}
const times = (text: string, part: string) => text.split(part).length - 1;

it("item 2: the approved sentences keep their approved lengths", () => {
  expect([SENTENCE.thatsRight, SENTENCE.afterSetDown, SENTENCE.setDownRule, SENTENCE.returningGreeting, SENTENCE.alreadyOffered,
    SENTENCE.neutralChoices].map(sentence => sentence.length)).toEqual([225, 395, 159, 362, 245, 94]);
  expect(SENTENCE.notNow.length).toBe(146 + 82);
  expect(SENTENCE.changedWaypoint).toBe(SENTENCE.thatsRight.replace("is confirmed", "was changed or taken up again"));
});

it("item 2: each behaviour sentence is once in both texts, between its neighbours, and in no other text", () => {
  const { role, ordinary, classification, policy, crisis } = texts();
  const setDown = ["If they want to keep talking, follow them without repeatedly offering a conclusion, and respond if they later ask for a next step.",
    SENTENCE.setDownRule, SENTENCE.afterSetDown, "Normally put suggestions as optional questions; direct alternatives are allowed when the Explorer asks,"].join(" ");
  const offered = ["Never score or label the Explorer or use your judgment of importance to override their choice.",
    SENTENCE.alreadyOffered, SENTENCE.returningGreeting, SENTENCE.neutralChoices,
    "Track a topic in compass.topics only from distinct Explorer responses in this conversation that support it;"].join(" ");
  const confirmed = "When uncertain what the Explorer means, ask gently and clarify the meaning before acting on it. " + SENTENCE.thatsRight + " ";
  const place = "When the Explorer describes a place they want to reach, you may suggest one Waypoint draft";
  for (const text of [role, ordinary]) {
    expect(text).toContain(setDown);
    expect(text).toContain(offered);
    expect(text).toContain(confirmed);
    for (const key of ["thatsRight", "afterSetDown", "setDownRule", "returningGreeting", "alreadyOffered", "neutralChoices"] as const) {
      expect(times(text, SENTENCE[key])).toBe(1);
    }
    for (const gone of REPLACED) expect(text).not.toContain(gone);
    // The set-down and returning-greeting sentences stand inside the block that is limited to ordinary replies
    // below classification level 2 in unrestricted conversations.
    const block = text.indexOf("Apply these conclusion and suggestion steps only in ordinary replies below classification level 2 in unrestricted conversations");
    expect(block).toBeGreaterThan(-1);
    expect(text.indexOf(SENTENCE.setDownRule)).toBeGreaterThan(block);
    expect(text.indexOf(SENTENCE.neutralChoices)).toBeLessThan(text.indexOf("Track a topic in compass.topics only"));
  }
  expect(role).toContain(confirmed + place);
  expect(ordinary).toContain(confirmed + SENTENCE.changedWaypoint + " " + place);
  for (const other of [classification, policy, crisis]) {
    for (const sentence of Object.values(SENTENCE)) expect(other).not.toContain(sentence);
  }
});

it("item 2: the matching sentence and the time sentence live in one text only; the memory sentence is in both", () => {
  const { role, ordinary, classification } = texts();
  expect(times(ordinary, SENTENCE.changedWaypoint)).toBe(1);
  expect(role).not.toContain(SENTENCE.changedWaypoint);
  // Memory's "not now" sentence is one of the memory sentences, one per line in the role text. As one of the
  // item 2 behaviour sentences it is also once in the ordinary request instructions (both texts keep the same
  // behaviour sentences), after the last memory sentence there, and never in a classification-only request's
  // instructions (that request still gets it through the standing rules, which go with every request).
  expect(times(role, "\n" + SENTENCE.notNow + "\n")).toBe(1);
  expect(times(role, SENTENCE.notNow)).toBe(1);
  expect(EXPLORER_MEMORY_NOT_NOW_INSTRUCTION).toBe(SENTENCE.notNow);
  expect(times(ordinary, SENTENCE.notNow)).toBe(1);
  expect(classification).not.toContain(SENTENCE.notNow);
  // The time sentence describes data, so it is in the ordinary request instructions only, after the memory sentences.
  expect(EXPLORER_TIME_INSTRUCTIONS).toEqual({ T1: SENTENCE.time });
  expect(times(ordinary, SENTENCE.time)).toBe(1);
  expect(ordinary).toContain([EXPLORER_MEMORY_INSTRUCTIONS.M4, SENTENCE.notNow, SENTENCE.time,
    "Only propose a needle move with an ordinary reply in an unrestricted conversation;"].join(" "));
  expect(role).not.toContain("timeContext");
  // The shared list of sections names timeContext in both request texts; a classification-only request gets the
  // word and nothing else about times.
  const list = "compassContext, memoryContext, timeContext, currentSessionMessages and immediateExplorerMessage.";
  for (const text of [ordinary, classification]) expect(times(text, list)).toBe(1);
  expect(times(classification, "timeContext")).toBe(1);
  for (const word of ["backAfterThirtyMinutes", "earlierDay", "setDown"]) expect(classification).not.toContain(word);
});

it("item 2: the role text is within 27,000 characters and leaves memory step 3 its 830", () => {
  const { role } = texts();
  expect(EXPLORER_SAFE_CONTEXT_LIMITS.roleBehaviorTextCharacters).toBe(27_000);
  expect(role.length).toBe(24_581);
  expect(27_000 - role.length).toBe(2_419);
  expect(27_000 - role.length - 830).toBe(1_589);
});
