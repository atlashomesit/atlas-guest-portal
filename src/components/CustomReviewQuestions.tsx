import { useTranslation } from '@/hooks/useTranslation';
// REV-135: the host's own post-stay questions. Answers are private to the host.
export interface CustomQuestion {
  id: string;
  type: "rating" | "text";
  text: string;
}

export interface CustomAnswer {
  questionId: string;
  rating?: number;
  text?: string;
}

interface Props {
  questions: CustomQuestion[];
  answers: Record<string, CustomAnswer>;
  onChange: (next: Record<string, CustomAnswer>) => void;
}

export default function CustomReviewQuestions({ questions, answers, onChange }: Props) {
  const { t } = useTranslation();
  if (questions.length === 0) return null;
  const set = (answer: CustomAnswer) => onChange({ ...answers, [answer.questionId]: answer });
  return (
    <div className="rounded-2xl border border-border-subtle bg-bg-surface p-5 space-y-4" data-testid="custom-review-questions">
      <p className="text-sm text-text-secondary">{t('sweep.aFewQuestionsFromYourHost')}</p>
      {questions.map((q) => (
        <fieldset key={q.id} className="space-y-2">
          <legend className="text-sm font-medium text-text-primary break-words">{q.text}</legend>
          {q.type === "rating" ? (
            <div className="flex flex-wrap gap-2">
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-label={`${q.text}: ${n} of 5`}
                  aria-pressed={answers[q.id]?.rating === n}
                  onClick={() => set({ questionId: q.id, rating: n })}
                  className={`min-h-[44px] min-w-[44px] rounded-lg border text-sm font-semibold ${answers[q.id]?.rating === n ? "border-brand text-brand" : "border-border-subtle text-text-primary"}`}
                >
                  {n}
                </button>
              ))}
            </div>
          ) : (
            <input
              type="text"
              aria-label={q.text}
              maxLength={500}
              value={answers[q.id]?.text ?? ""}
              onChange={(e) => set({ questionId: q.id, text: e.target.value })}
              className="min-h-[44px] w-full rounded-xl border border-border-subtle bg-bg-surface px-3.5 py-2.5 text-base text-text-primary focus:outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary"
            />
          )}
        </fieldset>
      ))}
    </div>
  );
}
