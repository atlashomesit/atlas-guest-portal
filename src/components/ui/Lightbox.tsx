import React, { useState, useEffect, useCallback } from 'react';
import { X, ChevronLeft, ChevronRight } from 'lucide-react';
import { createPortal } from 'react-dom';
import { useFocusTrap } from '../../hooks/useFocusTrap';
import { useTranslation } from '@/hooks/useTranslation';

interface LightboxProps {
  images: string[];
  initialIndex?: number;
  onClose: () => void;
}

export default function Lightbox({ images, initialIndex = 0, onClose }: LightboxProps) {
  const { t } = useTranslation();
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [touchStart, setTouchStart] = useState<number | null>(null);
  const [touchEnd, setTouchEnd] = useState<number | null>(null);

  const goToPrevious = useCallback(() => {
    setCurrentIndex((prev) => (prev === 0 ? images.length - 1 : prev - 1));
  }, [images.length]);

  const goToNext = useCallback(() => {
    setCurrentIndex((prev) => (prev === images.length - 1 ? 0 : prev + 1));
  }, [images.length]);

  // Keyboard navigation
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') goToPrevious();
      if (e.key === 'ArrowRight') goToNext();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose, goToPrevious, goToNext]);

  // Prevent background scrolling
  useEffect(() => {
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = 'unset';
    };
  }, []);

  // Swipe handling
  const minSwipeDistance = 50;
  const onTouchStart = (e: React.TouchEvent) => {
    setTouchEnd(null);
    setTouchStart(e.targetTouches[0].clientX);
  };
  const onTouchMove = (e: React.TouchEvent) => {
    setTouchEnd(e.targetTouches[0].clientX);
  };
  const onTouchEnd = () => {
    if (!touchStart || !touchEnd) return;
    const distance = touchStart - touchEnd;
    const isLeftSwipe = distance > minSwipeDistance;
    const isRightSwipe = distance < -minSwipeDistance;

    if (isLeftSwipe) goToNext();
    if (isRightSwipe) goToPrevious();
  };

  const dialogRef = useFocusTrap<HTMLDivElement>(!!images && images.length > 0);

  if (!images || images.length === 0) return null;

  return createPortal(
    <div
      ref={dialogRef}
      className="fixed inset-0 z-[9999] bg-black/95 flex items-center justify-center overscroll-none"
      role="dialog"
      aria-modal="true"
      aria-label={t('sweep.imageLightbox')}
    >
      {/* Phones: opaque, so nothing of the page or site header shows through. */}
      <div className="absolute inset-0 -z-10 bg-black sm:hidden" aria-hidden />

      {/* Header */}
      <div className="absolute top-0 left-0 right-0 p-4 flex items-center justify-between text-white z-10 bg-gradient-to-b from-black/50 to-transparent">
        <div className="text-sm font-medium">
          {currentIndex + 1} of {images.length}
        </div>
        <button
          onClick={onClose}
          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center p-2 hover:bg-white/10 rounded-full transition"
          aria-label={t('sweep.closeLightbox')}
        >
          <X className="w-6 h-6" />
        </button>
      </div>

      {/* Navigation Prev */}
      {images.length > 1 && (
        <button
          onClick={goToPrevious}
          className="absolute left-4 top-1/2 -translate-y-1/2 p-2 sm:p-3 bg-black/20 hover:bg-black/40 text-white rounded-full transition hidden sm:block z-10"
          aria-label={t('sweep.previousPhoto')}
        >
          <ChevronLeft className="w-8 h-8" />
        </button>
      )}

      {/* Main Image Container */}
      <div
        className="w-full h-full flex items-center justify-center p-4 sm:p-12 select-none"
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
      >
        <img
          src={images[currentIndex]}
          alt={t('sweep.photo2', { value1: currentIndex + 1 })}
          className="max-w-full max-h-full object-contain pointer-events-none"
          draggable={false}
        />
      </div>

      {/* Navigation Next */}
      {images.length > 1 && (
        <button
          onClick={goToNext}
          className="absolute right-4 top-1/2 -translate-y-1/2 p-2 sm:p-3 bg-black/20 hover:bg-black/40 text-white rounded-full transition hidden sm:block z-10"
          aria-label={t('sweep.nextPhoto')}
        >
          <ChevronRight className="w-8 h-8" />
        </button>
      )}
    </div>,
    document.body
  );
}
