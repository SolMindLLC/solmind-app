import { useEffect, useLayoutEffect, useRef, type RefObject } from "react";

import { CONVERSATION_SEND_ACCEPTED_EVENT, isAppFocusMove, type ConversationSendAccepted } from "./conversationAppFocus";

const DIALOGS = "dialog[open], [role=dialog], [role=alertdialog]";
const CONTROLS = [
  "a[href], area[href], button, input, select, textarea, summary, label, iframe, audio[controls], video[controls]",
  "[contenteditable]:not([contenteditable=false]), [tabindex]:not([tabindex='-1'])",
  "[role=button], [role=link], [role=textbox], [role=searchbox], [role=combobox], [role=listbox], [role=option]",
  "[role=checkbox], [role=radio], [role=switch], [role=slider], [role=spinbutton], [role=tab], [role=treeitem]",
  "[role=menuitem], [role=menuitemcheckbox], [role=menuitemradio], [role=gridcell]",
].join(", ");

function hasOpenDialog() {
  return Array.from(document.querySelectorAll(DIALOGS)).some(dialog =>
    !dialog.closest("[hidden], [inert], [aria-hidden=true]") &&
    dialog.getClientRects().length > 0 && getComputedStyle(dialog).visibility === "visible");
}

// A computer with a keyboard: a fine pointer with hover and no touch screen.
// Focusing the box on a phone or tablet would open the on-screen keyboard.
function isKeyboardComputer() {
  return window.matchMedia?.("(hover: hover) and (pointer: fine)").matches === true &&
    !window.matchMedia("(any-pointer: coarse)").matches;
}

function isPageItself(element: Element | null) {
  return element === null || element === document.body || element === document.documentElement;
}

// Where a first typed letter may be taken from: the page background (nothing
// holds focus) or the transcript, which takes Tab focus for reading and
// scrolling. Not the heading, not a control inside the transcript, no dialog.
function isComposeOrigin(target: EventTarget | null, transcript: HTMLElement | null) {
  if (!(target instanceof Element) || target.closest(DIALOGS)) return false;
  if (isPageItself(target)) return true;
  if (transcript === null || !transcript.contains(target)) return false;
  const control = target.closest(CONTROLS);
  return control === null || control === transcript;
}

type ComposerFocusProps = Readonly<{
  composerRef: RefObject<HTMLTextAreaElement | null>;
  transcriptRef: RefObject<HTMLDivElement | null>;
  sendSequence: number;
  busy: boolean;
  replyId: string | null;
  dialogOpen: boolean;
  onDraftChange: (draft: string) => void;
}>;

// One per wait, from the moment the Send is accepted to the frame that moves
// focus. A Waypoint confirmation and its automatic Send are one wait, so they
// share one watch and the person's focus choice holds across both.
type SendWatch = { personMoved: boolean };

export function useConversationComposerFocus({
  composerRef, transcriptRef, sendSequence, busy, replyId, dialogOpen, onDraftChange,
}: ComposerFocusProps) {
  const watchRef = useRef<SendWatch | null>(null);
  // The watch that was open in the commit that showed its wait as over.
  const endedWatchRef = useRef<SendWatch | null>(null);
  const previousSendSequence = useRef(sendSequence);
  const previousReplyId = useRef(replyId);

  // The listeners stay for the life of the screen, so nothing between the
  // accepted Send and the final frame is missed. They only write to the watch
  // of the Send that is open at that moment. They are installed in the commit
  // that first draws the message box (a layout effect, not a later passive
  // one), so a reply choice activated in the first frame of a saved
  // conversation is heard too (review 653, the first-appearance gap).
  useLayoutEffect(() => {
    const personMoved = () => {
      if (watchRef.current !== null) watchRef.current.personMoved = true;
    };
    const isElsewhere = (element: Element | null): element is Element =>
      !isPageItself(element) && element !== composerRef.current;
    // When the window or tab is left and returned to, the browser sends
    // focusin again for the element that already held focus. That is not a move.
    // Only that immediate restoration is exempt: a frame after the window is
    // back the memory is dropped, so a later deliberate move to the same
    // element (a screen reader, with no restoration event before it) counts
    // as the person's (review 644, medium; review 893, finding 3).
    let heldWhenWindowLeft: Element | null | undefined;
    let returnFrame = 0;
    const rememberWindowLeft = (event: Event) => {
      if (event.target !== window) return;
      window.cancelAnimationFrame(returnFrame);
      heldWhenWindowLeft = document.activeElement;
    };
    const rememberWindowBack = (event: Event) => {
      if (event.target !== window || heldWhenWindowLeft === undefined) return;
      window.cancelAnimationFrame(returnFrame);
      returnFrame = window.requestAnimationFrame(() => { heldWhenWindowLeft = undefined; });
    };
    // Every focus move the app did not mark is taken as the person's: a
    // press, a key, or a screen reader that moves focus with no key event.
    const rememberFocus = (event: FocusEvent) => {
      const target = event.target;
      const returnedTo = heldWhenWindowLeft;
      heldWhenWindowLeft = undefined;
      if (!(target instanceof Element) || !isElsewhere(target)) return;
      if (target === returnedTo || isAppFocusMove()) return;
      personMoved();
    };
    // A press on the element that already holds focus moves nothing, and is
    // still the person choosing that element.
    const rememberPress = (event: Event) => {
      // A press after the window was left is the person's own act: the focus move it causes is not the
      // browser's restoration, also when it lands on the element that held focus before (review 899, finding 1).
      heldWhenWindowLeft = undefined;
      const target = event.target;
      const active = document.activeElement;
      if (target instanceof Element && isElsewhere(active) && active.contains(target)) personMoved();
    };
    // The watch opens in the same turn the Send is accepted, so a move made
    // before React shows the screen as busy belongs to this Send. The automatic
    // follow-up Send keeps the watch its Waypoint or offer answer opened.
    const openWatch = (event: Event) => {
      const continued = (event as CustomEvent<ConversationSendAccepted>).detail?.continued === true;
      if (!continued || watchRef.current === null) watchRef.current = { personMoved: false };
    };
    document.addEventListener(CONVERSATION_SEND_ACCEPTED_EVENT, openWatch);
    window.addEventListener("blur", rememberWindowLeft);
    window.addEventListener("focus", rememberWindowBack);
    document.addEventListener("focusin", rememberFocus, true);
    document.addEventListener("pointerdown", rememberPress, true);
    return () => {
      window.cancelAnimationFrame(returnFrame);
      document.removeEventListener(CONVERSATION_SEND_ACCEPTED_EVENT, openWatch);
      window.removeEventListener("blur", rememberWindowLeft);
      window.removeEventListener("focus", rememberWindowBack);
      document.removeEventListener("focusin", rememberFocus, true);
      document.removeEventListener("pointerdown", rememberPress, true);
    };
  }, [composerRef]);

  // The screen's own dialogs (the end review, the tour, the drawer, an offer
  // box) as of the latest commit. The final frame reads this, because the
  // effect that would cancel that frame can run after it (review 644, medium).
  const dialogOpenRef = useRef(dialogOpen);
  useLayoutEffect(() => {
    dialogOpenRef.current = dialogOpen;
  }, [dialogOpen]);

  // Busy: only for a wait this hook did not hear being accepted (the message
  // box was drawn while the screen was already busy, or a Reload); it never
  // replaces a watch. Not busy: the watch open in this commit is the ended
  // wait's own, noted here, in the commit, because the effect below can run
  // about a frame later.
  useLayoutEffect(() => {
    if (!busy) endedWatchRef.current = watchRef.current;
    else if (watchRef.current === null) watchRef.current = { personMoved: false };
  }, [busy]);

  useEffect(() => {
    if (busy) return;
    const newSend = previousSendSequence.current !== sendSequence;
    const newReply = replyId !== null && previousReplyId.current !== replyId;
    previousSendSequence.current = sendSequence;
    previousReplyId.current = replyId;
    const watch = watchRef.current;
    // Only the ended wait's watch is read and closed here. A Send accepted since
    // that commit (a Retry pressed within a frame of a failed Send) has opened
    // its own watch, which this late effect must neither use nor clear (review
    // 653, the Retry gap).
    if (watch === null || watch !== endedWatchRef.current) return;
    if (!newSend || !newReply || dialogOpen || watch.personMoved) {
      watchRef.current = null;
      return;
    }
    // Only this Send's own watch is read and closed here: a later Send has
    // opened another one, which this frame must neither use nor clear.
    const focusAfterReply = () => {
      if (watchRef.current !== watch) return;
      watchRef.current = null;
      const field = composerRef.current;
      // Focus the app placed (the row of a tapped choice, the strip's title)
      // or the page itself gives way; the person's own move does not.
      if (!watch.personMoved && field && !field.disabled && field !== document.activeElement &&
          isKeyboardComputer() && !dialogOpenRef.current && !hasOpenDialog()) {
        field.focus({ preventScroll: true });
      }
    };
    // Give the committed live log a paint before moving focus. Honor any
    // change of focus or newly opened dialog up to the frame that moves it.
    let frame = window.requestAnimationFrame(() => {
      frame = window.requestAnimationFrame(focusAfterReply);
    });
    return () => window.cancelAnimationFrame(frame);
  }, [busy, replyId, dialogOpen, composerRef, sendSequence]);

  useEffect(() => {
    if (dialogOpen) return;
    const typeInComposer = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.ctrlKey || event.altKey || event.metaKey || event.isComposing ||
          event.keyCode === 229 || !/^\p{L}$/u.test(event.key)) return;
      // Only a fresh press starts typing from the page. After it the focus is in the message box and the
      // browser itself types the repeats there, so a repeat that still arrives here began while the box
      // could not take it (switched off for a Send, or behind a dialog) and must not type over kept words.
      if (event.repeat) return;
      const field = composerRef.current;
      // Switched off while a Send awaits its reply: the kept words must not be typed over.
      if (!field || field.disabled || !isComposeOrigin(event.target, transcriptRef.current) ||
          !isKeyboardComputer() || hasOpenDialog()) return;
      const { selectionStart, selectionEnd } = field;
      if (field.value.length - (selectionEnd - selectionStart) + event.key.length > field.maxLength) return;
      event.preventDefault();
      field.focus();
      field.setRangeText(event.key, selectionStart, selectionEnd, "end");
      onDraftChange(field.value);
    };
    document.addEventListener("keydown", typeInComposer);
    return () => document.removeEventListener("keydown", typeInComposer);
  }, [composerRef, transcriptRef, dialogOpen, onDraftChange]);
}
