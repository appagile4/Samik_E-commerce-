'use client';

import React, { useState } from 'react';
import { ImageIcon, Loader2, UploadCloud, X } from 'lucide-react';
import { apiRequest, ApiClientError } from '@/lib/api-client';

interface SignedMediaResponse {
  cloudName: string;
  apiKey: string;
  timestamp: number;
  signature: string;
  folder: string;
  type: 'upload' | 'authenticated';
  maxFileSizeBytes: number;
}

export function ImageUploadField({
  label,
  value,
  onChange,
  subFolder,
  previewShape = 'square',
  hint = 'JPG, PNG, or WebP (max 10 MB)',
  disabled = false,
}: {
  label: string;
  value: string;
  onChange: (url: string) => void;
  subFolder: string;
  previewShape?: 'square' | 'banner';
  hint?: string;
  disabled?: boolean;
}) {
  const [uploading, setUploading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [uploadedName, setUploadedName] = useState<string | null>(null);

  const handleFileSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setErrorMsg(null);
    const allowedMimes = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowedMimes.includes(file.type)) {
      setErrorMsg('Please select a JPG, PNG, or WebP image file.');
      return;
    }
    if (file.size <= 0 || file.size > 10 * 1024 * 1024) {
      setErrorMsg('Image size must be between 1 byte and 10 MB.');
      return;
    }

    setUploading(true);
    try {
      const signParams = await apiRequest<SignedMediaResponse>('/media/signed-upload', {
        method: 'POST',
        body: JSON.stringify({
          subFolder,
          visibility: 'PUBLIC',
          mimeType: file.type,
          sizeBytes: file.size,
        }),
      });

      const formData = new FormData();
      formData.append('file', file);
      formData.append('api_key', signParams.apiKey);
      formData.append('timestamp', String(signParams.timestamp));
      formData.append('signature', signParams.signature);
      formData.append('folder', signParams.folder);
      formData.append('type', signParams.type || 'upload');

      const cloudRes = await fetch(
        `https://api.cloudinary.com/v1_1/${signParams.cloudName}/image/upload`,
        {
          method: 'POST',
          body: formData,
        },
      );
      if (!cloudRes.ok) {
        throw new Error('Cloud image upload failed. Please try again.');
      }
      const data = (await cloudRes.json()) as { secure_url?: string; url?: string };
      const uploadedUrl = data.secure_url || data.url || '';
      if (!uploadedUrl) {
        throw new Error('Image uploaded but no image URL returned.');
      }

      setUploadedName(file.name);
      onChange(uploadedUrl);
    } catch (err) {
      setErrorMsg(err instanceof ApiClientError ? err.message : (err as Error).message);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="space-y-1.5">
      <label className="block text-xs font-semibold uppercase tracking-wide text-[var(--ink-secondary)]">
        {label}
      </label>

      <div className="flex flex-wrap items-center gap-3 rounded-lg border border-[var(--border-hairline)] bg-[#F8FAFC] p-3">
        <div
          className={`relative flex shrink-0 items-center justify-center overflow-hidden rounded-md border border-[#E2E8F0] bg-white ${
            previewShape === 'banner' ? 'h-16 w-28' : 'h-16 w-16'
          }`}
        >
          {value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt={label} className="h-full w-full object-cover" />
          ) : (
            <ImageIcon className="h-6 w-6 text-[#94A3B8]" />
          )}
        </div>

        <div className="flex min-w-0 flex-1 flex-col gap-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <label
              className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-md bg-[#0049C9] px-3 text-xs font-semibold text-white transition-colors hover:bg-[#00389E] ${
                disabled || uploading ? 'pointer-events-none opacity-60' : ''
              }`}
            >
              {uploading ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <UploadCloud className="h-3.5 w-3.5" />
              )}
              <span>{uploading ? 'Uploading...' : value ? 'Change Image' : 'Upload Image'}</span>
              <input
                type="file"
                accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                className="hidden"
                disabled={disabled || uploading}
                onChange={(e) => void handleFileSelected(e)}
              />
            </label>

            {value && !disabled && (
              <button
                type="button"
                onClick={() => {
                  setUploadedName(null);
                  onChange('');
                }}
                className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--border-hairline)] bg-white px-2.5 text-xs font-semibold text-[#b91c1c] hover:bg-red-50 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                Remove
              </button>
            )}
          </div>

          <p className="truncate text-[11px] text-[var(--ink-muted)]">
            {value ? uploadedName || 'Image uploaded' : hint}
          </p>
        </div>
      </div>

      {errorMsg && <p className="text-xs font-medium text-[#b91c1c]">{errorMsg}</p>}
    </div>
  );
}
