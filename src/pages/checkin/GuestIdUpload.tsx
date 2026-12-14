import React, { useState, useRef } from 'react';
import { prepareIdFile } from '../../utils/idUploadImage';
import { checkStaticImageQuality } from '../../components/idscan/imageQualityCheck';
import { useTranslation } from '@/hooks/useTranslation';

export interface GuestIdUploadProps {
  label?: string;
  guestName?: string;
  onFileSelect?: (file: File | null) => void;
  onError?: (error: string) => void;
  className?: string;
}

/**
 * TASK-1039907: Government ID scan upload component with preview thumbnail,
 * image quality checks (blur/glare/resolution), and validation for file size (< 5MB) and mime types.
 */
export const GuestIdUpload: React.FC<GuestIdUploadProps> = ({
  label = 'Government ID Upload',
  guestName,
  onFileSelect,
  onError,
  className = '',
}) => {
  const { t } = useTranslation();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [qualityWarnings, setQualityWarnings] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const picked = e.target.files?.[0];
    if (!picked) return;

    const prepared = await prepareIdFile(picked);
    if (!prepared.ok) {
      setValidationError(prepared.error);
      setQualityWarnings([]);
      onError?.(prepared.error);
      return;
    }
    const file = prepared.file;

    setValidationError(null);
    setQualityWarnings([]);
    setSelectedFile(file);
    onFileSelect?.(file);

    // If image, create thumbnail preview and run static quality check
    if (file.type.startsWith('image/') || /\.(jpe?g|png|webp|heic|heif)$/i.test(file.name)) {
      const reader = new FileReader();
      reader.onload = (evt) => {
        setPreviewUrl(evt.target?.result as string);
      };
      reader.readAsDataURL(file);

      const quality = await checkStaticImageQuality(file);
      if (!quality.ok && quality.warnings.length > 0) {
        setQualityWarnings(quality.warnings);
      }
    } else {
      setPreviewUrl(null);
    }
  };

  const handleRemove = () => {
    setSelectedFile(null);
    setPreviewUrl(null);
    setValidationError(null);
    setQualityWarnings([]);
    onFileSelect?.(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div
      className={`rounded-xl border border-neutral-200 bg-white p-4 space-y-3 ${className}`}
      data-testid="guest-id-upload-container"
    >
      <div className="flex items-center justify-between">
        <div>
          <h4 className="text-sm font-semibold text-neutral-900" data-testid="guest-id-upload-label">
            {label} {guestName ? `(${guestName})` : ''}
          </h4>
          <p className="text-xs text-neutral-500">
            {t('sweep.governmentIssuedIdAadhaarPassportDriving')}
          </p>
        </div>
      </div>

      {previewUrl ? (
        <div className="rounded-lg border border-neutral-200 p-3 bg-neutral-50 text-center space-y-2" data-testid="id-preview-box">
          <img
            src={previewUrl}
            alt={t('sweep.governmentIdPreview')}
            data-testid="id-preview-thumbnail"
            className="max-h-40 mx-auto rounded-lg object-contain shadow-2xs border border-neutral-200"
          />
          <p className="text-xs font-medium text-neutral-700 truncate max-w-xs mx-auto" data-testid="id-preview-filename">
            {selectedFile?.name} ({(selectedFile ? selectedFile.size / 1024 : 0).toFixed(0)} KB)
          </p>
          <div className="flex justify-center gap-2">
            <button
              type="button"
              onClick={handleRemove}
              className="px-3 py-1.5 rounded-lg border border-neutral-300 text-xs font-medium text-neutral-700 bg-white hover:bg-neutral-100 transition-colors"
              data-testid="id-remove-button"
            >
              {t('sweep.removeReplace')}
            </button>
          </div>
        </div>
      ) : selectedFile ? (
        <div className="rounded-lg border border-neutral-200 p-3 bg-neutral-50 flex items-center justify-between" data-testid="id-pdf-box">
          <div className="flex items-center gap-2">
            <span className="text-lg">📄</span>
            <span className="text-xs font-medium text-neutral-700 truncate max-w-xs">{selectedFile.name}</span>
          </div>
          <button
            type="button"
            onClick={handleRemove}
            className="px-2.5 py-1 rounded border border-neutral-300 text-xs text-neutral-700 bg-white hover:bg-neutral-100"
            data-testid="id-remove-button"
          >
            {t('payLink.remove')}
          </button>
        </div>
      ) : (
        <div>
          <label className="flex flex-col items-center justify-center p-5 border-2 border-dashed border-neutral-300 hover:border-indigo-500 rounded-xl cursor-pointer bg-neutral-50/60 hover:bg-indigo-50/30 transition-colors">
            <span className="text-2xl mb-1">📷</span>
            <span className="text-xs font-semibold text-neutral-800">
              {t('sweep.selectOrTakePhotoOfGovernment')}
            </span>
            <span className="text-[11px] text-neutral-500 mt-0.5">
              {t('sweep.jpgPngOrWebpUnderMb')}
            </span>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif,application/pdf"
              onChange={handleFileChange}
              className="hidden"
              data-testid="guest-id-file-input"
            />
          </label>
        </div>
      )}

      {qualityWarnings.length > 0 && (
        <div
          className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800 space-y-1"
          role="status"
          data-testid="id-quality-warnings"
        >
          {qualityWarnings.map((w, i) => (
            <p key={i}>⚠ {w}</p>
          ))}
        </div>
      )}

      {validationError && (
        <p className="text-xs text-red-600 font-medium" role="alert" data-testid="id-upload-error">
          {validationError}
        </p>
      )}
    </div>
  );
};

export default GuestIdUpload;
