'use client';

import React, { useState } from 'react';
import { Check, Share2 } from 'lucide-react';
import { useTrackBlogShareMutation } from '@/store/blogApi';

export function PublicBlogShareButton({ slug, title }: { slug: string; title: string }) {
  const [copied, setCopied] = useState(false);
  const [trackShare] = useTrackBlogShareMutation();

  const handleShare = async () => {
    void trackShare(slug);
    const url = typeof window !== 'undefined' ? window.location.href : '';
    try {
      if (navigator.share) {
        await navigator.share({ title, url });
      } else if (navigator.clipboard && url) {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      }
    } catch {
      // user cancelled share dialog
    }
  };

  return (
    <button
      type="button"
      onClick={handleShare}
      className="inline-flex items-center gap-1.5 rounded-xl border border-[#CBD5E1] bg-white px-3.5 py-2 text-xs font-bold text-[#0F172A] hover:border-[#0049C9]"
    >
      {copied ? <Check className="h-3.5 w-3.5 text-[#059669]" /> : <Share2 className="h-3.5 w-3.5" />}
      {copied ? 'Link Copied' : 'Share Article'}
    </button>
  );
}
