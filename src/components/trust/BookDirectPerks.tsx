import React from 'react';
import { ShieldCheck, MessageSquareCheck, Percent } from 'lucide-react';
import { useTranslation } from '@/hooks/useTranslation';

interface BookDirectPerksProps {
  className?: string;
}

const BookDirectPerks: React.FC<BookDirectPerksProps> = React.memo(({ className = '' }) => {
  const { t } = useTranslation();
  return (
    <div
      className={`rounded-xl border border-emerald-200/90 bg-emerald-50/70 p-3.5 text-emerald-950 shadow-sm ${className}`}
      data-testid="book-direct-perks"
    >
      <div className="flex items-center gap-2 mb-2 font-semibold text-xs tracking-wider uppercase text-emerald-800">
        <span className="flex h-2 w-2 rounded-full bg-emerald-600" aria-hidden="true" />
        {t('sweep.bookDirectPerks')}
      </div>
      <div className="grid gap-2 text-xs">
        <div className="flex items-start gap-2.5">
          <Percent className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" aria-hidden="true" />
          <div>
            <span className="font-semibold text-emerald-900">{t('sweep.zeroOtaGuestServiceFee')}</span>
          </div>
        </div>
        <div className="flex items-start gap-2.5">
          <MessageSquareCheck className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" aria-hidden="true" />
          <div>
            <span className="font-semibold text-emerald-900">{t('sweep.directHostCommunication')}</span>
            <span className="text-emerald-700 ml-1.5 font-medium">{t('sweep.priorityCheckInAssistance')}</span>
          </div>
        </div>
        <div className="flex items-start gap-2.5">
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-700 mt-0.5" aria-hidden="true" />
          <div>
            <span className="font-semibold text-emerald-900">{t('sweep.verifiedReservationGuarantee')}</span>
          </div>
        </div>
      </div>
    </div>
  );
});

export default BookDirectPerks;
