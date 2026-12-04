import React, { useRef, useState } from 'react';
import { FileText, Image as ImageIcon, UploadCloud, X } from 'lucide-react';
import { uploadApi } from '../services/endpoints';
import { extractErrorMessage } from '../services/api';

export const FileUploadField = ({
  label = 'Attachment (Image or PDF, max 10MB)',
  value,
  onChange,
  accept = 'image/jpeg,image/png,image/webp,image/gif,application/pdf',
  purpose = 'general',
}) => {
  const inputRef = useRef(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  async function handleFileSelect(e) {
    const file = e.target.files?.[0];
    if (!file) return;

    setError('');
    setUploading(true);
    try {
      const { data } = await uploadApi.uploadFile(file, purpose);
      onChange({
        url: data.url,
        publicId: data.publicId,
        attachmentType: data.attachmentType,
        originalName: data.originalName,
      });
    } catch (err) {
      setError(extractErrorMessage(err));
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-semibold text-[#191919]">{label}</label>

      {value ? (
        <div className="flex items-center justify-between gap-3 p-3 rounded-lg border border-[#E8E8E8] bg-[#F4F5F7]">
          <div className="flex items-center gap-3 min-w-0">
            {value.attachmentType === 'image' ? (
              <img
                src={value.url}
                alt={value.originalName}
                referrerPolicy="no-referrer"
                className="w-11 h-11 rounded-md object-cover border border-[#E8E8E8] shrink-0"
              />
            ) : (
              <div className="w-11 h-11 rounded-md bg-[#299D91]/10 text-[#299D91] flex items-center justify-center shrink-0">
                <FileText className="w-5 h-5" />
              </div>
            )}
            <div className="min-w-0">
              <p className="text-xs font-semibold text-[#191919] truncate">{value.originalName}</p>
              <p className="text-[11px] text-[#878787]">
                {value.attachmentType === 'pdf' ? 'PDF Document' : 'Image Asset'} · Uploaded
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onChange(null)}
            className="p-1.5 rounded-md text-[#878787] hover:text-[#191919] hover:bg-white cursor-pointer"
            aria-label="Remove attachment"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          disabled={uploading}
          className="w-full border border-dashed border-[#D0D5DD] hover:border-[#299D91] rounded-lg px-4 py-5 flex flex-col items-center justify-center gap-1.5 bg-white hover:bg-[#299D91]/[0.02] transition-colors cursor-pointer disabled:opacity-60"
        >
          <div className="w-9 h-9 rounded-lg bg-[#F4F5F7] text-[#525256] flex items-center justify-center">
            {uploading ? (
              <div className="w-4 h-4 border-2 border-[#299D91] border-t-transparent rounded-full animate-spin" />
            ) : (
              <UploadCloud className="w-4 h-4" />
            )}
          </div>
          <span className="text-xs font-semibold text-[#191919]">
            {uploading ? 'Uploading to media storage...' : 'Click to upload photo or PDF'}
          </span>
          <span className="text-[11px] text-[#878787] inline-flex items-center gap-1.5">
            <ImageIcon className="w-3 h-3" /> JPG, PNG, WebP, or PDF up to 10MB
          </span>
        </button>
      )}

      <input
        ref={inputRef}
        type="file"
        accept={accept}
        onChange={handleFileSelect}
        className="hidden"
      />

      {error && <p className="text-xs text-[#DC2626] font-medium">{error}</p>}
    </div>
  );
};
