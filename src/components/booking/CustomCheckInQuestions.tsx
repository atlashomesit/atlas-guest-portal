import React from "react";
import { useTranslation } from '@/hooks/useTranslation';

export interface CustomCheckInQuestion {
  id: string;
  label: string;
  type: "text" | "select";
  required?: boolean;
  options?: string[];
}

export interface CustomCheckInQuestionsProps {
  questions?: CustomCheckInQuestion[] | null;
  answers: Record<string, string>;
  onChange: (questionId: string, value: string) => void;
}

export const CustomCheckInQuestions: React.FC<CustomCheckInQuestionsProps> = ({
  questions,
  answers,
  onChange,
}) => {
  const { t } = useTranslation();
  if (!Array.isArray(questions) || questions.length === 0) {
    return null;
  }

  return (
    <section
      className="rounded-2xl border border-neutral-200 bg-white p-4 space-y-3"
      aria-label={t('sweep.additionalPropertyQuestions')}
      data-testid="custom-checkin-questions"
    >
      <h3 className="text-base font-semibold text-neutral-900">{t('sweep.additionalHostQuestions')}</h3>
      <div className="space-y-3">
        {questions.slice(0, 5).map((q) => {
          const val = answers[q.id] ?? "";
          const inputId = `custom-q-${q.id}`;
          return (
            <div key={q.id}>
              <label htmlFor={inputId} className="block text-xs font-medium text-neutral-700 mb-1">
                {q.label}
                {q.required ? <span className="ml-1 text-red-600">*</span> : null}
              </label>
              {q.type === "select" && Array.isArray(q.options) && q.options.length > 0 ? (
                <select
                  id={inputId}
                  value={val}
                  required={Boolean(q.required)}
                  onChange={(e) => onChange(q.id, e.target.value)}
                  className="w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-sm"
                >
                  <option value="">{t('sweep.selectAnOption')}</option>
                  {q.options.map((opt) => (
                    <option key={opt} value={opt}>
                      {opt}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  id={inputId}
                  type="text"
                  value={val}
                  required={Boolean(q.required)}
                  onChange={(e) => onChange(q.id, e.target.value)}
                  placeholder={t('sweep.yourAnswer')}
                  className="w-full rounded-xl border border-neutral-300 px-3 py-2 text-sm"
                />
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
};

export default CustomCheckInQuestions;
