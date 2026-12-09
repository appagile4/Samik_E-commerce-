import React from 'react';
import { AlertTriangle, RefreshCw } from 'lucide-react';
import { formatUserFriendlyErrorMessage } from '@/lib/api-client';
import { Button } from './Button';

export function ErrorState({
  title = 'Unable to load data',
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  const friendlyMessage = formatUserFriendlyErrorMessage(message);

  return (
    <div
      role="alert"
      className="flex flex-col items-start justify-between gap-4 rounded-lg border border-[#fecaca] bg-[#fef2f2] p-5 sm:flex-row sm:items-center"
    >
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-[#b91c1c]" />
        <div>
          <h4 className="text-sm font-semibold text-[#7f1d1d]">{title}</h4>
          <p className="mt-0.5 text-sm text-[#991b1b]">{friendlyMessage}</p>
        </div>
      </div>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry} className="shrink-0">
          <RefreshCw className="h-3.5 w-3.5" />
          Retry
        </Button>
      )}
    </div>
  );
}
