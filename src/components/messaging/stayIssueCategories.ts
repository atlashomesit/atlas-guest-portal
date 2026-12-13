import { translate } from '@/i18n/i18n';
export const STAY_ISSUE_CATEGORIES = [
  { value: 'maintenance', get label() { return translate('sweep.maintenance'); } },
  { value: 'cleanliness', get label() { return translate('reviews.cleanliness'); } },
  { value: 'access', get label() { return translate('sweep.access'); } },
  { value: 'noise', get label() { return translate('sweep.noise'); } },
  { value: 'other', get label() { return translate('selfCheckIn.visaOther'); } },
] as const;

export type StayIssueCategory = typeof STAY_ISSUE_CATEGORIES[number]['value'];

export function parseStayIssueCategory(value?: string | null): StayIssueCategory | '' {
  return STAY_ISSUE_CATEGORIES.find((category) => category.value === value)?.value ?? '';
}

export function stayIssuePrefix(value: StayIssueCategory | ''): string {
  const category = STAY_ISSUE_CATEGORIES.find((item) => item.value === value);
  return category ? `[${category.label}] ` : '';
}
