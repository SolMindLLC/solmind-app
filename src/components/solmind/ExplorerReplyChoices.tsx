import type { ExplorerConversationState } from "@/lib/solmind/explorerConversationContract";
import { EXPLORER_TOUR_CHOICE } from "@/lib/solmind/explorerConversationTour";
import { REPLY_CHOICES_GROUP_LABEL, SOMETHING_ELSE_LABEL, latestReplyChoices } from "@/lib/solmind/explorerReplyChoices";
import { focusByApp } from "./conversationAppFocus";
import { FOCUS_RING, joinClasses } from "./ExplorerConversationScreenNotYetImplemented";
import { CHOICE_CLASS, CHOICE_PLAIN, CHOICE_WRAP } from "./ExplorerConversationScreenTranscript";

// Presentation only, inside the latest saved Virtual Guide message's list item.
// The controller owns Send; Something else is a separate local screen action.
export function ExplorerReplyChoices({ state, messageId, disabled, onChoose, onSomethingElse }: Readonly<{
  state: ExplorerConversationState;
  messageId: string;
  disabled: boolean;
  // The tour's choice also hands over its own button, the place focus returns to when the tour closes.
  onChoose: (label: string, invoker?: HTMLElement) => void;
  onSomethingElse: () => void;
}>) {
  const latest = latestReplyChoices(state);
  if (latest === null || latest.messageId !== messageId) return null;
  return (
    <div aria-label={REPLY_CHOICES_GROUP_LABEL} className="mt-3 grid gap-2 sm:max-w-md" data-reply-choices="" role="group">
      {latest.labels.map((label, index) => (
        <button
          className={joinClasses(CHOICE_CLASS, CHOICE_WRAP, CHOICE_PLAIN, FOCUS_RING, "disabled:cursor-not-allowed disabled:opacity-50")}
          disabled={label === EXPLORER_TOUR_CHOICE ? false : disabled}
          key={`${index}:${label}`}
          onClick={(event) => {
            if (label === EXPLORER_TOUR_CHOICE) {
              event.currentTarget.focus();
              onChoose(label, event.currentTarget);
              return;
            }
            onChoose(label);
            // Keep focus on the saved message when Send removes the row, without moving the page to a tall reply.
            focusByApp(event.currentTarget.closest("li"), { preventScroll: true });
          }}
          type="button"
        >
          <span className="grow basis-0 [overflow-wrap:anywhere]" data-choice-label="">
            {label}
          </span>
        </button>
      ))}
      <button
        className={joinClasses("justify-self-start rounded-md px-2 py-2 text-sm text-stone-300 underline underline-offset-4 hover:text-stone-100 disabled:cursor-not-allowed disabled:opacity-50", FOCUS_RING)}
        disabled={disabled}
        onClick={onSomethingElse}
        type="button"
      >
        {SOMETHING_ELSE_LABEL}
      </button>
    </div>
  );
}
