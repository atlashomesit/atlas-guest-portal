import { NavLink } from "react-router-dom";
import { ReactNode } from "react";
import { useTranslation } from '@/hooks/useTranslation';
import { translate } from '@/i18n/i18n';

const tabs = [
  { get label() { return translate('footer.policies'); }, to: "/policies" },
  { label: "FAQs", to: "/faq" },
  { get label() { return translate('footer.terms'); }, to: "/terms" },
  { get label() { return translate('footer.privacy'); }, to: "/privacy" },
];

interface LegalLayoutProps {
  current: "policies" | "faq" | "terms" | "privacy";
  title: string;
  description: string;
  lastUpdated?: string;
  children: ReactNode;
  className?: string;
}

const LegalLayout = ({ current, title, description, lastUpdated, children, className = "" }: LegalLayoutProps) => {
  const { t } = useTranslation();
  return (
    <div className={`bg-bg-muted min-h-screen py-6 sm:py-12 md:py-16 pb-28 sm:pb-20 px-4 md:px-8 lg:px-12 ${className}`}>
      <div className="legal-layout-content max-w-6xl mx-auto space-y-10">
        <header className="legal-layout-header bg-bg-surface shadow-level1 rounded-2xl p-5 sm:p-6 md:p-8 border border-border-subtle space-y-4">
          <div className="flex flex-col md:flex-row md:items-start md:justify-between gap-4">
            <div className="space-y-2 min-w-0">
              <h1 className="text-3xl md:text-4xl font-bold text-text-primary break-words">{title}</h1>
              <p className="text-lg text-text-muted max-w-3xl">{description}</p>
              {lastUpdated && <p className="text-sm text-text-muted">{lastUpdated}</p>}
            </div>
            <div className="w-full md:w-auto md:shrink-0 self-stretch md:self-start min-w-0">
              <nav className="grid grid-cols-2 sm:inline-flex items-center gap-1 rounded-2xl sm:rounded-full bg-bg-muted p-1.5 w-full sm:w-auto max-w-full max-sm:grid-cols-4 max-sm:gap-0.5 max-sm:p-1" aria-label={t('sweep.legalTabs')}>
                {tabs.map((tab) => (
                  <NavLink
                    key={tab.to}
                    to={tab.to}
                    className={({ isActive }) =>
                      `inline-flex min-h-[44px] items-center justify-center px-3 sm:px-4 py-2 text-sm font-semibold rounded-xl sm:rounded-full text-center transition max-sm:min-w-0 max-sm:px-0 max-sm:whitespace-nowrap ${
                        isActive || current.toLowerCase() === tab.label.toLowerCase()
                          ? "bg-bg-surface text-primary-dark shadow-level1"
                          : "text-text-muted hover:text-primary-dark"
                      }`
                    }
                  >
                    {tab.label}
                  </NavLink>
                ))}
              </nav>
            </div>
          </div>
        </header>

        {children}
      </div>
    </div>
  );
};

export default LegalLayout;
