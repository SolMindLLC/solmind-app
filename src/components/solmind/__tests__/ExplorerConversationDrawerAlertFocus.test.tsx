import { Children, isValidElement, type ReactElement, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ExplorerConversationConnectedScreen, type ConnectedConversationActions,
  type ConnectedConversationView } from "../ExplorerConversationConnectedScreen";
import { focusByApp, isAppFocusMove } from "../conversationAppFocus";
import { cardState } from "../../../../tests/browser/connectedCardFixture";

// Review 644 (medium, mark coverage): when a change made from the narrow drawer is refused, the drawer closes
// and focus moves to the page's alert. That move is the app's, so it goes through the shared helper that
// marks it; a plain focus() would be counted as the person's own move by the message box focus hook.
// The screen function is run directly. This file keeps its state and refs, and runs each effect as React
// does: after the first commit, then only when one of its dependencies changed (review 899, finding 5).
type Kept = { effect: () => unknown; deps: readonly unknown[] | undefined };
const hooks = vi.hoisted(() => ({ slots: [] as unknown[], refs: [] as { current: unknown }[], cursor: 0, refCursor: 0,
  effectCursor: 0, drawn: [] as { effect: () => unknown; deps: readonly unknown[] | undefined }[],
  committed: [] as (readonly unknown[] | undefined | null)[] }));
vi.mock("../conversationAppFocus", async original => {
  const actual = await original<typeof import("../conversationAppFocus")>();
  // A forwarding spy: the real helper runs, so the focus really arrives and really carries the mark.
  return { ...actual, focusByApp: vi.fn(actual.focusByApp) };
});
vi.mock("react", async original => ({
  ...await original<typeof import("react")>(),
  useState: (initial: unknown) => {
    const index = hooks.cursor++;
    if (!(index in hooks.slots)) hooks.slots[index] = typeof initial === "function" ? initial() : initial;
    return [hooks.slots[index], (next: unknown) => {
      hooks.slots[index] = typeof next === "function" ? next(hooks.slots[index]) : next;
    }];
  },
  useRef: (initial: unknown) => hooks.refs[hooks.refCursor++] ??= { current: initial },
  useEffect: (effect: () => unknown, deps?: readonly unknown[]) => { hooks.drawn[hooks.effectCursor++] = { effect, deps }; },
}));
type Props = { children?: ReactNode; onOpenDrawer?: () => void; errorRef?: { current: unknown } };
function elements(node: ReactNode): ReactElement<Props>[] {
  return Children.toArray(node).flatMap(child => isValidElement<Props>(child)
    ? [child, ...elements(child.props.children)] : []);
}
const page = { activeElement: null as unknown, addEventListener: () => {}, removeEventListener: () => {} };
beforeEach(() => {
  hooks.slots = []; hooks.refs = []; hooks.drawn = []; hooks.committed = [];
  hooks.cursor = hooks.refCursor = hooks.effectCursor = 0;
  page.activeElement = null;
  vi.stubGlobal("fetch", vi.fn());
  vi.stubGlobal("HTMLElement", class Element {});
  vi.stubGlobal("document", page);
  vi.mocked(focusByApp).mockClear();
});
afterEach(() => vi.unstubAllGlobals());

describe("a refusal that closes the narrow drawer", () => {
  function setup() {
    const view: ConnectedConversationView = { state: cardState({ providerState: "available" }), sendSequence: 0, busy: false,
      statusText: "", errorCode: null, lastCheckConfirmed: false, assistance: null, awaitingReply: false, sendingMessage: null,
      sendingFromComposer: false, errorMessage: null, signInRequired: false, uncertain: false, reloadAvailable: true, draft: "",
      draftError: "", endReviewOpen: false, staleEndReview: false, ended: false, endBlocked: false, held: false,
      sendUnavailable: false, atMessageCapacity: false };
    const actions: ConnectedConversationActions = { onReload: vi.fn(), onRetry: vi.fn(), onDraftChange: vi.fn(),
      onSend: vi.fn(), onReviewEnd: vi.fn(), onConfirmEnd: vi.fn(), onKeepOpen: vi.fn(), onCommand: vi.fn(), onReplyChoice: vi.fn() };
    // The page's alert: it records whether the focus that arrives carries the app's mark.
    const marks: boolean[] = [];
    const alert = { focus: vi.fn(() => { marks.push(isAppFocusMove()); page.activeElement = alert; }) };
    const draw = () => {
      hooks.cursor = hooks.refCursor = hooks.effectCursor = 0;
      hooks.drawn = [];
      return ExplorerConversationConnectedScreen({ view, actions, composerRef: { current: null }, headingRef: { current: null } });
    };
    // One commit: draws until the state settles (the screen adjusts some state during render, and React draws
    // again when it does), then runs the effects whose dependencies changed since the last commit.
    const commit = () => {
      let tree = draw();
      for (let before = ""; before !== JSON.stringify(hooks.slots, (_key, value) => typeof value === "function" ? "f" : value);) {
        before = JSON.stringify(hooks.slots, (_key, value) => typeof value === "function" ? "f" : value);
        tree = draw();
      }
      const errorRef = elements(tree).find(element => element.props.errorRef !== undefined)?.props.errorRef;
      if (errorRef) errorRef.current = alert;
      hooks.drawn.forEach((kept: Kept, index) => {
        const last = hooks.committed[index];
        const changed = last === undefined || last === null || kept.deps === undefined ||
          kept.deps.length !== last.length || kept.deps.some((value, at) => !Object.is(value, last[at]));
        hooks.committed[index] = kept.deps ?? null;
        if (changed) kept.effect();
      });
      return tree;
    };
    return { view, alert, marks, commit };
  }
  const refuse = (f: ReturnType<typeof setup>) =>
    Object.assign(f.view as { state: unknown; errorMessage: unknown }, { state: null, errorMessage: "We could not make that change." });

  it("moves focus to the page's alert as the app's marked move, once, and the focus arrives", () => {
    const f = setup();
    // The saved conversation is shown and the narrow drawer is opened.
    elements(f.commit()).find(element => element.props.onOpenDrawer !== undefined)!.props.onOpenDrawer!();
    f.commit();
    expect(f.alert.focus).not.toHaveBeenCalled();
    // A change made from the drawer is refused: no saved state is left, and the page shows its alert.
    refuse(f);
    f.commit();
    expect(f.alert.focus).toHaveBeenCalledOnce();
    expect(f.marks).toEqual([true]);
    expect(page.activeElement).toBe(f.alert);
    const moves = vi.mocked(focusByApp).mock.calls.map((call, index) => ({ target: call[0] as unknown, arrived: vi.mocked(focusByApp).mock.results[index].value as unknown }));
    expect(moves.filter(move => move.target === f.alert)).toEqual([{ target: f.alert, arrived: true }]);
    // A later commit that changes nothing does not move focus again.
    f.commit();
    expect(f.alert.focus).toHaveBeenCalledOnce();
  });

  it("moves nothing while the drawer was closed when the state was lost", () => {
    const f = setup();
    f.commit();
    refuse(f);
    f.commit();
    f.commit();
    expect(f.alert.focus).not.toHaveBeenCalled();
    expect(vi.mocked(focusByApp).mock.calls.some(call => (call[0] as unknown) === f.alert)).toBe(false);
  });
});
