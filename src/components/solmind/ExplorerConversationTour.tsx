import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from "react";
import {
  EXPLORER_TOUR_BACK, EXPLORER_TOUR_CLOSE_REASON, EXPLORER_TOUR_INTRO, EXPLORER_TOUR_NEXT,
  EXPLORER_TOUR_STEPS, EXPLORER_TOUR_STEPS_LABEL, EXPLORER_TOUR_TITLE,
} from "@/lib/solmind/explorerConversationTour";
import { FOCUS_RING, PRIMARY_BUTTON, SECONDARY_BUTTON, joinClasses } from "./ExplorerConversationScreenNotYetImplemented";

// Keep Tab and Shift+Tab inside the tour: the native modal makes the page inert,
// but Chromium does not wrap focus from the last control back to the first.
function keepFocusInTour(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.key !== "Tab") return;
  const controls = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not([disabled])"));
  if (controls.length === 0) return;
  const first = controls[0];
  const last = controls[controls.length - 1];
  const active = document.activeElement;
  if (event.shiftKey && (active === first || !controls.includes(active as HTMLButtonElement))) {
    event.preventDefault();
    last.focus();
  } else if (!event.shiftKey && active === last) {
    event.preventDefault();
    first.focus();
  }
}

// Where the focus goes when the tour closes: back to the control that opened it when that control is still on
// screen, is not about to leave it and really took the focus; otherwise to the stable place "returnTo" holds
// at that moment (the conversation title), so the focus never falls to the page (review 896, finding 8).
function returnFocus(opener: HTMLElement | null, leaving: RefObject<boolean>,
  returnTo: RefObject<HTMLElement | null> | undefined) {
  if (opener?.isConnected && !leaving.current) {
    opener.focus();
    if (typeof document === "undefined" || document.activeElement === opener) return;
  }
  returnTo?.current?.focus();
}

// Local presentation only.
// "openerLeaving": the opener is still on screen but will be removed shortly (the welcome's button while the
// first Send awaits its reply), so focus must not return to it.
export function ExplorerConversationTour({ opener, openerLeaving = false, returnTo, onClose }: Readonly<{
  opener: HTMLElement | null;
  openerLeaving?: boolean;
  returnTo?: RefObject<HTMLElement | null>;
  onClose: () => void;
}>) {
  const [step, setStep] = useState({ index: 0, announce: false });
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const topicHeadingRef = useRef<HTMLHeadingElement>(null);
  // The latest answer, read when the tour closes.
  const leavingRef = useRef(openerLeaving);
  useEffect(() => {
    const dialog = dialogRef.current;
    dialog?.showModal();
    headingRef.current?.focus();
    return () => {
      dialog?.close();
      returnFocus(opener, leavingRef, returnTo);
    };
  }, [opener, returnTo]);
  useEffect(() => {
    if (step.announce) {
      topicHeadingRef.current?.focus({ preventScroll: true });
      topicHeadingRef.current?.scrollIntoView({ block: "start" });
    }
  }, [step]);
  useEffect(() => {
    leavingRef.current = openerLeaving;
  }, [openerLeaving]);
  const current = EXPLORER_TOUR_STEPS[step.index];
  const showStep = (index: number) => {
    if (index !== step.index) setStep({ index, announce: true });
  };
  return (
    <dialog
      aria-labelledby="conversation-tour-title"
      className="m-auto max-h-[90dvh] w-[min(36rem,calc(100%-2rem))] overflow-y-auto rounded-3xl border border-amber-200/25 bg-[#15110d] p-5 text-stone-100 shadow-2xl backdrop:bg-black/70 sm:p-7"
      onCancel={event => { event.preventDefault(); onClose(); }}
      onKeyDown={keepFocusInTour}
      ref={dialogRef}
    >
      <h2 aria-describedby="conversation-tour-step" className={joinClasses("rounded-md font-serif text-2xl", FOCUS_RING)}
        id="conversation-tour-title" ref={headingRef} tabIndex={-1}>{EXPLORER_TOUR_TITLE}</h2>
      <p className="mt-3 text-sm leading-6 text-stone-300">{EXPLORER_TOUR_INTRO}</p>
      <div className="mt-5 grid gap-3" id="conversation-tour-step">
        <h3 className="font-serif text-xl" key={step.index} ref={topicHeadingRef} tabIndex={-1}>{current.title}</h3>
        <ul className="list-disc space-y-3 pl-5">
          {current.paragraphs.map(text => <li className="text-sm leading-6 [overflow-wrap:anywhere]" key={text}>{text}</li>)}
        </ul>
      </div>
      <p aria-atomic="true" aria-live="polite" className="sr-only" role="status">
        {step.announce ? current.paragraphs.join(" ") : ""}
      </p>
      <nav aria-label={EXPLORER_TOUR_STEPS_LABEL} className="mt-5 flex flex-wrap gap-2">
        {EXPLORER_TOUR_STEPS.map((topic, index) => (
          <button aria-current={index === step.index ? "step" : undefined} className={SECONDARY_BUTTON}
            key={topic.title} onClick={() => showStep(index)} type="button">{topic.title}</button>
        ))}
      </nav>
      <p className="mt-5 text-sm leading-6 text-stone-300">{EXPLORER_TOUR_CLOSE_REASON}</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {step.index < EXPLORER_TOUR_STEPS.length - 1
          ? <button className={PRIMARY_BUTTON} onClick={() => showStep(step.index + 1)} type="button">{EXPLORER_TOUR_NEXT}</button>
          : null}
        <button className={SECONDARY_BUTTON} onClick={onClose} type="button">{EXPLORER_TOUR_BACK}</button>
      </div>
    </dialog>
  );
}
