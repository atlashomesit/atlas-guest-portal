import React, { useEffect, useId } from "react";
import { useFocusTrap } from "../../hooks/useFocusTrap";
import "./ui.css";
import { useTranslation } from '@/hooks/useTranslation';

interface ModalProps {
  isOpen: boolean;
  onClose: () => void;
  title?: string;
  children: React.ReactNode;
  actions?: React.ReactNode;
  fullscreen?: boolean;
}

export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  children,
  actions,
  fullscreen = false,
}) => {
  const { t } = useTranslation();
  // TASK-4439: focus trap + focus return (WCAG 2.4.3 / 2.1.2)
  const dialogRef = useFocusTrap<HTMLDivElement>(isOpen);
  const titleId = useId();

  useEffect(() => {
    if (isOpen) {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      const handleEsc = (e: KeyboardEvent) => {
        if (e.key === "Escape") onClose();
      };
      document.addEventListener("keydown", handleEsc);
      return () => {
        document.removeEventListener("keydown", handleEsc);
        document.body.style.overflow = prevOverflow;
      };
    }
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="rb-modal__overlay" onClick={onClose} role="presentation">
      <div
        ref={dialogRef}
        className={`rb-modal ${fullscreen ? "rb-modal--fullscreen" : ""}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby={title ? titleId : undefined}
      >
        {title && (
          <div className="rb-modal__header">
            <h2 id={titleId} className="rb-modal__title">
              {title}
            </h2>
            <button
              type="button"
              className="rb-modal__close"
              onClick={onClose}
              aria-label={t('sweep.closeModal')}
            >
              <svg
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
          </div>
        )}
        <div className="rb-modal__content">{children}</div>
        {actions && <div className="rb-modal__footer">{actions}</div>}
      </div>
    </div>
  );
};

export default Modal;
