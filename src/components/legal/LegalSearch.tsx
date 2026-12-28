import { useTranslation } from '@/hooks/useTranslation';
interface LegalSearchProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

const LegalSearch = ({ value, onChange, placeholder }: LegalSearchProps) => {
  const { t } = useTranslation();
  return (
    <div className="space-y-2 w-full md:flex-1 md:min-w-[240px]">
      <label className="block text-sm font-semibold text-text-primary" htmlFor="legal-search">
        {t('searchPage.search')}
      </label>
      <input
        id="legal-search"
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder || t('sweep.searchPoliciesOrFaqs')}
        className="w-full min-h-[44px] rounded-xl border border-border-subtle bg-bg-surface px-4 py-3 text-base shadow-level1 focus:border-cta-primary focus:outline-none text-text-primary"
      />
    </div>
  );
};

export default LegalSearch;
