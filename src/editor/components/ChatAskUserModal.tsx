import { Check, HelpCircle, PenLine, Sparkles, X } from "lucide-react";
import { useState } from "react";
import { cn } from "@/lib/utils";

export interface AskUserOption {
  label: string;
  description?: string;
  recommended?: boolean;
}

export interface AskUserQuestion {
  id: string;
  question: string;
  options: AskUserOption[];
  allowCustom?: boolean;
}

export interface AskUserSpec {
  title: string;
  context?: string;
  questions: AskUserQuestion[];
}

export interface AskUserAnswer {
  id: string;
  question: string;
  choice: string;
  isCustom: boolean;
}

export interface ChatAskUserModalProps {
  spec: AskUserSpec;
  onSubmit: (result: {
    answers: AskUserAnswer[];
    usedDefaults: boolean;
    cancelled: boolean;
  }) => void;
}

const CUSTOM_SENTINEL = "__custom__";

function buildInitialSelections(questions: AskUserQuestion[]): Record<string, string> {
  const map: Record<string, string> = {};
  for (const q of questions) {
    const rec = q.options.find((o) => o.recommended) || q.options[0];
    map[q.id] = rec ? rec.label : "";
  }
  return map;
}

export function ChatAskUserModal({ spec, onSubmit }: ChatAskUserModalProps) {
  const questions = Array.isArray(spec?.questions) ? spec.questions : [];
  const [selectedById, setSelectedById] = useState<Record<string, string>>(() =>
    buildInitialSelections(questions)
  );
  const [customById, setCustomById] = useState<Record<string, string>>({});

  const hasEmptyCustom = questions.some(
    (q) =>
      selectedById[q.id] === CUSTOM_SENTINEL &&
      !String(customById[q.id] || "").trim()
  );

  const handleUseRecommendations = () => {
    const answers: AskUserAnswer[] = questions.map((q) => {
      const rec = q.options.find((o) => o.recommended) || q.options[0];
      return {
        id: q.id,
        question: q.question,
        choice: rec?.label || "",
        isCustom: false,
      };
    });
    onSubmit({ answers, usedDefaults: true, cancelled: false });
  };

  const handleApply = () => {
    if (hasEmptyCustom) return;
    const answers: AskUserAnswer[] = questions.map((q) => {
      const sel = selectedById[q.id];
      if (sel === CUSTOM_SENTINEL) {
        return {
          id: q.id,
          question: q.question,
          choice: String(customById[q.id] || "").trim(),
          isCustom: true,
        };
      }
      const fallback = q.options.find((o) => o.recommended) || q.options[0];
      return {
        id: q.id,
        question: q.question,
        choice: sel || fallback?.label || "",
        isCustom: false,
      };
    });
    onSubmit({ answers, usedDefaults: false, cancelled: false });
  };

  return (
    <div
      aria-labelledby="wfAskUserHeading"
      className="wf-kokonut-root flex max-h-[82vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white text-zinc-900 shadow-[0_24px_64px_rgb(0_0_0/0.36)] ring-1 ring-black/10 dark:bg-zinc-950 dark:text-zinc-100 dark:ring-white/10"
      data-ask-user-card="true"
      role="group"
    >
      {/* Header */}
      <div className="flex items-start justify-between gap-3 border-black/[0.06] border-b px-5 py-4 dark:border-white/[0.08]">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700 ring-1 ring-black/[0.06] dark:bg-zinc-900 dark:text-zinc-200 dark:ring-white/10">
            <HelpCircle aria-hidden="true" className="size-4" />
          </span>
          <div className="min-w-0">
            <h2
              className="font-semibold text-[15px] text-zinc-900 leading-snug dark:text-zinc-100"
              id="wfAskUserHeading"
            >
              {spec.title || "Quick decisions before I build"}
            </h2>
            {spec.context ? (
              <p className="mt-1 text-xs text-zinc-500 leading-relaxed dark:text-zinc-400">
                {spec.context}
              </p>
            ) : null}
          </div>
        </div>
        <button
          aria-label="Use AI recommendations and close"
          className="flex size-7 shrink-0 items-center justify-center rounded-lg text-zinc-400 transition-colors hover:bg-black/5 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-500 dark:hover:bg-white/10 dark:hover:text-zinc-100"
          onClick={handleUseRecommendations}
          type="button"
        >
          <X aria-hidden="true" className="size-4" />
        </button>
      </div>

      {/* Questions list */}
      <div className="flex flex-col gap-5 overflow-y-auto px-5 py-4">
        {questions.map((q, qIdx) => {
          const current = selectedById[q.id];
          const isCustomActive = current === CUSTOM_SENTINEL;
          const allowCustom = q.allowCustom !== false;

          return (
            <fieldset
              className="flex flex-col gap-2 border-0 p-0"
              data-ask-question-id={q.id}
              key={q.id}
            >
              <legend className="mb-1.5 font-medium text-[13.5px] text-zinc-900 leading-snug dark:text-zinc-100">
                {questions.length > 1 ? (
                  <span className="mr-1.5 font-mono text-xs text-zinc-400 dark:text-zinc-500">
                    {qIdx + 1}.
                  </span>
                ) : null}
                {q.question}
              </legend>

              <div className="flex flex-col gap-2" role="radiogroup">
                {q.options.map((opt) => {
                  const active = current === opt.label;
                  return (
                    <button
                      aria-checked={active}
                      className={cn(
                        "group flex w-full items-start gap-3 rounded-lg px-3.5 py-2.5 text-left transition-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/60",
                        active
                          ? "bg-zinc-900/[0.04] ring-1 ring-zinc-900/30 dark:bg-white/[0.07] dark:ring-white/30"
                          : "bg-black/[0.015] ring-1 ring-black/[0.06] hover:bg-black/[0.035] dark:bg-white/[0.02] dark:ring-white/[0.08] dark:hover:bg-white/[0.045]"
                      )}
                      key={opt.label}
                      onClick={() =>
                        setSelectedById((prev) => ({
                          ...prev,
                          [q.id]: opt.label,
                        }))
                      }
                      role="radio"
                      type="button"
                    >
                      <span
                        className={cn(
                          "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded-full transition-colors",
                          active
                            ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                            : "ring-1 ring-black/20 dark:ring-white/25"
                        )}
                      >
                        {active ? (
                          <Check aria-hidden="true" className="size-2.5 stroke-[3]" />
                        ) : null}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="font-medium text-[13px] text-zinc-900 dark:text-zinc-100">
                            {opt.label}
                          </span>
                          {opt.recommended ? (
                            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 font-medium text-[10.5px] text-emerald-700 dark:bg-emerald-400/15 dark:text-emerald-300">
                              <Sparkles aria-hidden="true" className="size-2.5" />
                              Recommended
                            </span>
                          ) : null}
                        </span>
                        {opt.description ? (
                          <span className="mt-0.5 block text-xs text-zinc-500 leading-relaxed dark:text-zinc-400">
                            {opt.description}
                          </span>
                        ) : null}
                      </span>
                    </button>
                  );
                })}

                {allowCustom ? (
                  <div
                    className={cn(
                      "rounded-lg transition-all",
                      isCustomActive
                        ? "bg-zinc-900/[0.04] ring-1 ring-zinc-900/30 dark:bg-white/[0.07] dark:ring-white/30"
                        : "bg-black/[0.015] ring-1 ring-black/[0.06] hover:bg-black/[0.035] dark:bg-white/[0.02] dark:ring-white/[0.08] dark:hover:bg-white/[0.045]"
                    )}
                  >
                    <button
                      aria-checked={isCustomActive}
                      className="flex w-full items-center gap-3 px-3.5 py-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/60"
                      onClick={() =>
                        setSelectedById((prev) => ({
                          ...prev,
                          [q.id]: CUSTOM_SENTINEL,
                        }))
                      }
                      role="radio"
                      type="button"
                    >
                      <span
                        className={cn(
                          "flex size-4 shrink-0 items-center justify-center rounded-full transition-colors",
                          isCustomActive
                            ? "bg-zinc-900 text-white dark:bg-zinc-100 dark:text-zinc-950"
                            : "ring-1 ring-black/20 dark:ring-white/25"
                        )}
                      >
                        {isCustomActive ? (
                          <Check aria-hidden="true" className="size-2.5 stroke-[3]" />
                        ) : null}
                      </span>
                      <span className="flex items-center gap-1.5 font-medium text-[13px] text-zinc-700 dark:text-zinc-300">
                        <PenLine aria-hidden="true" className="size-3.5 text-zinc-400" />
                        Custom preference
                      </span>
                    </button>
                    {isCustomActive ? (
                      <div className="px-3.5 pb-3 pl-10">
                        <input
                          aria-label={`Custom answer for: ${q.question}`}
                          autoFocus
                          className="w-full rounded-lg bg-white px-3 py-2 text-[13px] text-zinc-900 placeholder:text-zinc-400 ring-1 ring-black/15 focus:outline-none focus:ring-2 focus:ring-zinc-900/40 dark:bg-zinc-900 dark:text-zinc-100 dark:placeholder:text-zinc-500 dark:ring-white/15 dark:focus:ring-white/40"
                          onChange={(e) =>
                            setCustomById((prev) => ({
                              ...prev,
                              [q.id]: e.target.value,
                            }))
                          }
                          onKeyDown={(e) => {
                            if (e.key === "Enter" && !hasEmptyCustom) {
                              e.preventDefault();
                              handleApply();
                            }
                          }}
                          placeholder="Describe exactly how you want this to work…"
                          type="text"
                          value={customById[q.id] || ""}
                        />
                      </div>
                    ) : null}
                  </div>
                ) : null}
              </div>
            </fieldset>
          );
        })}
      </div>

      {/* Footer */}
      <div className="flex items-center justify-between gap-3 border-black/[0.06] border-t px-5 py-3.5 dark:border-white/[0.08]">
        <button
          className="inline-flex h-8 items-center rounded-lg px-3 font-medium text-xs text-zinc-500 transition-colors hover:bg-black/5 hover:text-zinc-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50 dark:text-zinc-400 dark:hover:bg-white/10 dark:hover:text-zinc-100"
          onClick={handleUseRecommendations}
          type="button"
        >
          Use recommendations
        </button>
        <button
          className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-zinc-900 px-4 font-medium text-white text-xs transition-colors hover:bg-zinc-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-zinc-400/50 disabled:cursor-not-allowed disabled:opacity-45 dark:bg-zinc-100 dark:text-zinc-950 dark:hover:bg-zinc-200"
          disabled={hasEmptyCustom}
          onClick={handleApply}
          type="button"
        >
          Apply &amp; continue
        </button>
      </div>
    </div>
  );
}
