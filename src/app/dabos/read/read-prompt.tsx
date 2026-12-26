'use client';

import { useImperativeHandle, useState, forwardRef, type FormEvent, type Ref } from 'react';

const INPUT_CLASS =
  'min-w-0 flex-1 rounded-md border border-[#2c3235] bg-[#1f2328] px-3 py-2 text-sm text-[#d8d9da] placeholder:text-[#8e8e8e] focus:outline-none focus:ring-1 focus:ring-[#73bf69]';
const BTN_CLASS =
  'shrink-0 rounded-md border border-[#2c3235] bg-[#1f2328] px-4 py-2 text-sm font-medium text-[#d8d9da] hover:bg-[#2c3235]';

export const READ_PROMPT_INPUT_ID = 'make-prompt';

export type ReadPromptHandle = {
  focusInput: () => void;
};

export const ReadPrompt = forwardRef(function ReadPrompt(
  { summaryAnswer, compact = false }: { summaryAnswer: string; compact?: boolean },
  ref: Ref<ReadPromptHandle>
) {
  const [answer, setAnswer] = useState<string | null>(null);

  useImperativeHandle(ref, () => ({
    focusInput() {
      const el = document.getElementById(READ_PROMPT_INPUT_ID);
      if (el instanceof HTMLInputElement) {
        el.focus();
        el.select();
      }
    },
  }));

  function onSubmit(e: FormEvent) {
    e.preventDefault();
    setAnswer(summaryAnswer);
  }

  return (
    <section className={compact ? 'mb-6 space-y-2' : 'mb-10 space-y-3'} aria-label="Make">
      <form
        onSubmit={onSubmit}
        className="flex flex-col gap-2 sm:flex-row sm:items-center"
      >
        <label htmlFor={READ_PROMPT_INPUT_ID} className="sr-only">
          Ask the org
        </label>
        <input
          id={READ_PROMPT_INPUT_ID}
          name="prompt"
          type="text"
          defaultValue="How is the org doing?"
          className={INPUT_CLASS}
        />
        <button type="submit" className={BTN_CLASS}>
          Ask
        </button>
      </form>
      {answer ? (
        <p className="max-w-3xl text-sm leading-relaxed text-[#d8d9da]" role="status">
          {answer}
        </p>
      ) : null}
    </section>
  );
});