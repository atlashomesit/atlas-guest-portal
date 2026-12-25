import React from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '@/hooks/useTranslation';

/**
 * GCP-027: what a party bigger than the room can do next. "Another room" is offered only where one exists, "message the host" only
 * where the host has a number to message. Nothing here lets anyone book above the room's limit.
 */
export interface PartyTooBigNoteProps {
  maxGuests: number;
  /** The several-rooms panel, when this stay can use it. */
  onAddRoom?: () => void;
  /** Otherwise, another room of the same property. */
  otherRoomHref?: string | null;
  messageHref?: string | null;
}

const actionClass = 'inline-flex min-h-[44px] items-center text-[11px] font-semibold underline underline-offset-2';

export const PartyTooBigNote: React.FC<PartyTooBigNoteProps> = ({ maxGuests, onAddRoom, otherRoomHref, messageHref }) => {
  const { t } = useTranslation();
  const another = Boolean(onAddRoom || otherRoomHref);
  const key = another
    ? messageHref ? 'guestCounts.moreThanAddRoomOrMessage' : 'guestCounts.moreThanAddRoom'
    : messageHref ? 'guestCounts.moreThanMessage' : 'guestCounts.takesUpTo';
  return (
    <div data-testid="party-too-big" style={{ fontSize: '11px', color: 'var(--text-muted, #6b5a55)', marginTop: 4 }}>
      <p>{t(key, { count: maxGuests })}</p>
      {(another || messageHref) && (
        <div className="flex flex-wrap gap-4">
          {onAddRoom ? (
            <button type="button" className={actionClass} onClick={onAddRoom} data-testid="party-too-big-add-room">
              {t('guestCounts.bookAnotherRoom')}
            </button>
          ) : otherRoomHref ? (
            <Link className={actionClass} to={otherRoomHref} data-testid="party-too-big-add-room">
              {t('guestCounts.bookAnotherRoom')}
            </Link>
          ) : null}
          {messageHref && (
            <a className={actionClass} href={messageHref} target="_blank" rel="noreferrer" data-testid="party-too-big-message">
              {t('guestCounts.messageTheHost')}
            </a>
          )}
        </div>
      )}
    </div>
  );
};
