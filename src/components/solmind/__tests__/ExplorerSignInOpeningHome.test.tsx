import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ExplorerSignIn, createExplorerSignInViewBinding } from "../ExplorerSignIn";
import { EXPLORER_CODE_REFUSAL, EXPLORER_LOGIN_UNCERTAINTY, explorerStatusText } from "@/lib/solmind/explorerLoginJourney";
import { ENTER_CODE_COPY, EXPLORER_EMAIL_COPY } from "@/lib/solmind/signInPreview";

// The unit suite has no DOM, and a static render reads only the server
// snapshot. This file alone replaces useSyncExternalStore so the real view can
// be drawn from snapshots that a real binding and controller published.
// It also records the readers the view hands to the hook (OH7).
type Readers = { subscribe: (listener: () => void) => () => void; read: () => unknown; readServer?: () => unknown };
const store = vi.hoisted(() => ({ snapshot: null as unknown, readers: null as unknown }));
vi.mock("react", async importOriginal => {
  const actual = await importOriginal<typeof import("react")>();
  const useSyncExternalStore: typeof actual.useSyncExternalStore = (subscribe, read, readServer) => {
    store.readers = { subscribe, read, readServer };
    return store.snapshot === null ? actual.useSyncExternalStore(subscribe, read, readServer) : store.snapshot as ReturnType<typeof read>;
  };
  return { ...actual, useSyncExternalStore };
});

const EMAIL = "opening-home-fixture@example.invalid";
const CODE = "004209";
const FLOW = "10000000-0000-0000-0000-000000000001";
const HOME = "/explorer/home";
const OPENING = "Opening your Explorer home...";
const json = (value: unknown) => new Response(JSON.stringify(value), { headers: { "Content-Type": "application/json" } });
const cleanup: Array<() => void> = [];

function setup() {
  const calls: Array<(reply: Response) => void> = [];
  const navigations: string[] = [];
  const published: unknown[] = [];
  // How many snapshots had been published when each navigation began.
  const publishedAtNavigation: number[] = [];
  const binding = createExplorerSignInViewBinding({
    createFlowId: () => FLOW,
    responseBudgetMilliseconds: 5000,
    fetcher: () => new Promise<Response>(resolve => { calls.push(resolve); }),
    onNavigate: path => { publishedAtNavigation.push(published.length); navigations.push(path); },
    onDepart: () => undefined,
  });
  cleanup.push(binding.subscribe(() => { published.push(binding.read()); }));
  return { binding, calls, navigations, published, publishedAtNavigation };
}
async function reachCodeScreen(f: ReturnType<typeof setup>) {
  f.binding.setIdentifier(EMAIL);
  const sent = f.binding.send();
  f.calls[0](json({ acknowledgment: "verification_code_requested", flowId: FLOW }));
  await sent;
  f.binding.setCode(CODE);
}
/** Draws the real Explorer view from one published snapshot, with the real status wording. */
function draw(snapshot: unknown): string {
  store.snapshot = snapshot;
  try {
    return renderToStaticMarkup(createElement(ExplorerSignIn, {
      fetcher: () => { throw new Error("network prohibited"); },
      responseBudgetMilliseconds: 5000,
      onNavigate: () => undefined,
      onDepart: () => undefined,
      renderStatus: status => createElement("p", { role: "status" }, explorerStatusText(status)),
    }));
  } finally {
    store.snapshot = null;
  }
}
const codeInput = (html: string) => /<input[^>]*id="sign-in-code"[^>]*>/.exec(html)?.[0] ?? "";
const emailInput = (html: string) => /<input[^>]*id="a2email"[^>]*>/.exec(html)?.[0] ?? "";
const verifyButton = (html: string) => new RegExp(`<button[^>]*type="submit"[^>]*>${ENTER_CODE_COPY.verifyLabel}`).exec(html)?.[0] ?? "";
/** After a refusal the Explorer must be able to try again: Verify present and not switched off. */
function expectVerifyUsable(html: string) {
  expect(ENTER_CODE_COPY.verifyLabel).toBe("Verify and sign in");
  expect(verifyButton(html)).not.toBe("");
  expect(verifyButton(html)).not.toContain("disabled");
}
function expectCodeScreen(html: string) {
  expect(codeInput(html)).not.toBe("");
  expect(html).toContain(ENTER_CODE_COPY.heading);
  expect(html).toContain(ENTER_CODE_COPY.verifyLabel);
  expect(emailInput(html)).toBe("");
  expect(html).not.toContain(EXPLORER_EMAIL_COPY.heading);
  expect(html).not.toContain(EXPLORER_EMAIL_COPY.submitLabel);
}
function expectEmailScreen(html: string) {
  expect(emailInput(html)).not.toBe("");
  expect(html).toContain(EXPLORER_EMAIL_COPY.heading);
  expect(html).toContain(EXPLORER_EMAIL_COPY.submitLabel);
  expect(codeInput(html)).toBe("");
}

beforeEach(() => { vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "performance"] }); });
afterEach(() => {
  for (const close of cleanup.splice(0)) close();
  store.snapshot = null;
  const timers = vi.getTimerCount();
  vi.useRealTimers();
  expect(timers).toBe(0);
});

describe("Explorer sign-in: the code screen stays while the home opens (2026-12-02 demo finding 4)", () => {
  it("OH1 after a correct code the code screen stays, switched off, with the approved opening status and no email form", async () => {
    const f = setup(); await reachCodeScreen(f);
    const verified = f.binding.verify();
    f.calls[1](json({ outcome: "signed_in", destination: HOME }));
    await verified;
    const snapshot = f.binding.read();
    expect(snapshot.flow.stage).toBe("complete");
    expect(f.navigations).toEqual([HOME]);
    const html = draw(snapshot);
    expectCodeScreen(html);
    expect(html).toContain(OPENING);
    expect(codeInput(html)).toContain('disabled=""');
    expect(codeInput(html)).toContain('value=""');
    expect(html).not.toContain(EMAIL);
    expect(html).not.toContain(CODE);
    expect(verifyButton(html)).toContain('disabled=""');
    const resendButton = new RegExp(`<button[^>]*>${ENTER_CODE_COPY.resendLabel}`).exec(html)?.[0] ?? "";
    expect(resendButton).toContain('disabled=""');
  });
  it("OH2 no snapshot published from Verify to the home navigation draws the email form", async () => {
    const f = setup(); await reachCodeScreen(f);
    const from = f.published.length;
    const verified = f.binding.verify();
    f.calls[1](json({ outcome: "signed_in", destination: HOME }));
    await verified;
    expect(f.navigations).toEqual([HOME]);
    // The slice ends where the navigation began, so the opening status must
    // already have been published before the home was asked for.
    expect(f.publishedAtNavigation.length).toBe(1);
    const between = f.published.slice(from, f.publishedAtNavigation[0]);
    expect(between.length).toBeGreaterThanOrEqual(2);
    const drawn = between.map(draw);
    for (const html of drawn) expectCodeScreen(html);
    expect(drawn[0]).toContain("Checking your code...");
    expect(drawn.at(-1)).toContain(OPENING);
  });
  it("OH3 a refused code keeps the usable code screen with the refusal wording, as before", async () => {
    const f = setup(); await reachCodeScreen(f);
    const verified = f.binding.verify();
    f.calls[1](json({ outcome: "code_not_accepted" }));
    await verified;
    const html = draw(f.binding.read());
    expectCodeScreen(html);
    expect(html).toContain(EXPLORER_CODE_REFUSAL);
    expect(html).not.toContain(OPENING);
    expect(codeInput(html)).not.toContain("disabled");
    expect(codeInput(html)).toContain(`value="${CODE}"`);
    expectVerifyUsable(html);
    expect(f.navigations).toEqual([]);
  });
  it("OH4 an unconfirmed verification keeps the code screen with the try-again wording and never the opening status", async () => {
    const f = setup(); await reachCodeScreen(f);
    const verified = f.binding.verify();
    f.calls[1](json({ unexpected: true }));
    await verified;
    const snapshot = f.binding.read();
    expect(snapshot.flow.stage).toBe("code");
    const html = draw(snapshot);
    expectCodeScreen(html);
    expect(EXPLORER_LOGIN_UNCERTAINTY).toBe("We couldn't confirm sign-in. Please try signing in again.");
    expect(html).toContain(EXPLORER_LOGIN_UNCERTAINTY.replace("'", "&#x27;"));
    expect(html).not.toContain(OPENING);
    expect(html).not.toContain("Checking your code...");
    expect(codeInput(html)).not.toContain("disabled");
    expectVerifyUsable(html);
    expect(f.navigations).toEqual([]);
  });
  it("OH5 the email screen still shows before a code is requested, after a refused email and after Use a different email", async () => {
    const f = setup();
    expectEmailScreen(draw(f.binding.read()));
    // A well-formed address the server refuses; the form itself would let it through.
    f.binding.setIdentifier("refused-fixture@example.invalid");
    const sent = f.binding.send();
    f.calls[0](json({ outcome: "invalid_email" }));
    await sent;
    const refused = draw(f.binding.read());
    expectEmailScreen(refused);
    expect(refused).toContain("Enter a valid email address.");
    expect(emailInput(refused)).not.toContain("disabled");
    f.binding.setIdentifier(EMAIL);
    const resent = f.binding.send();
    f.calls[1](json({ acknowledgment: "verification_code_requested", flowId: FLOW }));
    await resent;
    expectCodeScreen(draw(f.binding.read()));
    f.binding.reset();
    expect(f.binding.read().flow.stage).toBe("email");
    expectEmailScreen(draw(f.binding.read()));
  });
  it("OH6 without a supplied snapshot the static render is still the dormant email screen", () => {
    const html = draw(null);
    expectEmailScreen(html);
    expect(html).toContain("Preparing sign-in...");
    expect(emailInput(html)).toContain('disabled=""');
  });
  it("OH7 the view hands the hook its live reader, not the dormant server reader, as the client reader", () => {
    // No DOM library is installed, so nothing is mounted here. The readers the
    // real view passed to the hook are captured and used as React would use them.
    store.readers = null;
    draw(null);
    const readers = store.readers as Readers | null;
    expect(readers).not.toBeNull();
    const { subscribe, read, readServer } = readers!;
    expect(readServer).toBeDefined();
    expect(read).not.toBe(readServer);
    expect((read() as { ready: boolean }).ready).toBe(false);
    cleanup.push(subscribe(() => undefined));
    const live = read() as { ready: boolean; flow: { stage: string } };
    expect(live.ready).toBe(true);
    expect(live.flow.stage).toBe("email");
    expect((readServer!() as { ready: boolean }).ready).toBe(false);
    const html = draw(live);
    expectEmailScreen(html);
    expect(emailInput(html)).not.toContain("disabled");
  });
});
