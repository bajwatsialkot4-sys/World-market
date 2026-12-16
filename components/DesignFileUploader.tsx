import React, { useRef, useState } from 'react';
import { Upload, X, FileText, Link2, AlertCircle, Loader2 } from 'lucide-react';
import {
  formatFileSize,
  MAX_ATTACHMENTS,
  prepareAttachmentFile,
  PreparedAttachment
} from '../services/fileUploadService';

interface DesignFileUploaderProps {
  label: string;
  helperText?: string;
  files: PreparedAttachment[];
  onFilesChange: (files: PreparedAttachment[]) => void;
  referenceUrl: string;
  onReferenceUrlChange: (url: string) => void;
  disabled?: boolean;
}

const DesignFileUploader: React.FC<DesignFileUploaderProps> = ({
  label,
  helperText,
  files,
  onFilesChange,
  referenceUrl,
  onReferenceUrlChange,
  disabled = false
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const handleSelectedFiles = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0 || disabled) return;
    setUploadError(null);

    const remainingSlots = MAX_ATTACHMENTS - files.length;
    if (remainingSlots <= 0) {
      setUploadError(`You can upload up to ${MAX_ATTACHMENTS} files per request.`);
      return;
    }

    const incoming = Array.from(fileList);
    if (incoming.length > remainingSlots) {
      setUploadError(`Only ${remainingSlots} more file${remainingSlots === 1 ? '' : 's'} can be added (maximum ${MAX_ATTACHMENTS}).`);
    }

    const toProcess = incoming.slice(0, remainingSlots);
    setIsProcessing(true);
    const errors: string[] = [];
    const prepared: PreparedAttachment[] = [];

    for (const file of toProcess) {
      try {
        const result = await prepareAttachmentFile(file);
        prepared.push(result);
      } catch (err: any) {
        errors.push(err?.message || `Could not process "${file.name}".`);
      }
    }

    if (prepared.length > 0) {
      onFilesChange([...files, ...prepared]);
    }
    if (errors.length > 0) {
      setUploadError(errors.join(' '));
    }

    setIsProcessing(false);
    if (inputRef.current) {
      inputRef.current.value = '';
    }
  };

  const handleRemove = (id: string) => {
    onFilesChange(files.filter((f) => f.id !== id));
    setUploadError(null);
  };

  return (
    <div className="space-y-4">
      <div>
        <label className="block text-[10px] font-black uppercase text-gray-500 tracking-widest mb-1.5 ml-1">
          {label}
        </label>
        <div
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            handleSelectedFiles(e.dataTransfer.files);
          }}
          onClick={() => {
            if (!disabled && !isProcessing && files.length < MAX_ATTACHMENTS) {
              inputRef.current?.click();
            }
          }}
          className={`border-2 border-dashed rounded-2xl p-6 text-center transition-all ${
            disabled || files.length >= MAX_ATTACHMENTS
              ? 'bg-gray-100 border-gray-200 cursor-not-allowed opacity-70'
              : isDragging
                ? 'bg-blue-50 border-blue-600 cursor-copy'
                : 'bg-gray-50 border-gray-300 hover:border-blue-600 hover:bg-blue-50/30 cursor-pointer'
          }`}
        >
          <input
            ref={inputRef}
            type="file"
            multiple
            accept=".png,.jpg,.jpeg,.webp,.pdf,image/png,image/jpeg,image/webp,application/pdf"
            onChange={(e) => handleSelectedFiles(e.target.files)}
            disabled={disabled || isProcessing || files.length >= MAX_ATTACHMENTS}
            className="hidden"
          />

          <div className="flex flex-col items-center gap-2">
            <div className="w-12 h-12 rounded-2xl bg-white border border-gray-200 flex items-center justify-center text-blue-600 shadow-sm">
              {isProcessing ? <Loader2 size={22} className="animate-spin" /> : <Upload size={22} />}
            </div>
            <p className="text-xs font-black uppercase tracking-wider text-gray-800">
              {isProcessing
                ? 'Preparing design file...'
                : files.length >= MAX_ATTACHMENTS
                  ? `Maximum ${MAX_ATTACHMENTS} files attached`
                  : 'Click to upload or drag & drop files'}
            </p>
            <p className="text-[11px] font-medium text-gray-500 max-w-md">
              {helperText || 'PNG, JPG, WEBP up to 5 MB (auto-optimized) or PDF up to 500 KB. Up to 3 files. Only authorized W-LORD MARKET staff can view uploaded files.'}
            </p>
          </div>
        </div>

        {uploadError && (
          <div className="mt-2.5 p-3 bg-red-50 border border-red-200 rounded-xl text-red-700 text-xs font-bold flex items-start gap-2">
            <AlertCircle size={15} className="shrink-0 mt-0.5" />
            <span>{uploadError}</span>
          </div>
        )}
      </div>

      {files.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {files.map((file) => {
            const isPdf = file.mimeType === 'application/pdf';
            return (
              <div
                key={file.id}
                className="relative bg-white border border-gray-200 rounded-xl p-2.5 flex items-center gap-3 shadow-sm"
              >
                <div className="w-12 h-12 rounded-lg bg-gray-100 overflow-hidden flex items-center justify-center shrink-0 border border-gray-100">
                  {isPdf ? (
                    <FileText size={22} className="text-red-500" />
                  ) : (
                    <img
                      src={file.dataUrl}
                      alt={file.name}
                      className="w-full h-full object-cover"
                    />
                  )}
                </div>
                <div className="min-w-0 flex-1 pr-5">
                  <p className="text-xs font-bold text-gray-900 truncate" title={file.name}>
                    {file.name}
                  </p>
                  <p className="text-[10px] font-bold uppercase text-gray-400">
                    {isPdf ? 'PDF' : file.mimeType.replace('image/', '').toUpperCase()} • {formatFileSize(file.size)}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleRemove(file.id);
                  }}
                  disabled={disabled}
                  aria-label={`Remove ${file.name}`}
                  className="absolute top-2 right-2 w-6 h-6 rounded-full bg-gray-100 hover:bg-red-600 hover:text-white text-gray-500 flex items-center justify-center transition-colors disabled:opacity-50"
                >
                  <X size={13} />
                </button>
              </div>
            );
          })}
        </div>
      )}

      <div>
        <label className="block text-[10px] font-black uppercase text-gray-400 tracking-widest mb-1.5 ml-1">
          External Design File Link (Optional — Google Drive / Dropbox / Figma for large AI, EPS, PSD, or PDF files)
        </label>
        <div className="relative">
          <Link2 size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400 pointer-events-none" />
          <input
            type="url"
            placeholder="https://drive.google.com/file/..."
            value={referenceUrl}
            onChange={(e) => onReferenceUrlChange(e.target.value)}
            disabled={disabled}
            maxLength={500}
            className="w-full bg-gray-50 border border-gray-200 pl-11 pr-4 py-3.5 rounded-xl focus:ring-4 focus:ring-blue-500/10 focus:border-blue-600 outline-none text-sm font-medium text-gray-900"
          />
        </div>
      </div>
    </div>
  );
};

export default DesignFileUploader;
