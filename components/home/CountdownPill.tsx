'use client';

import React, { useEffect, useState } from 'react';
import { Clock } from 'lucide-react';

export function CountdownPill({ initialSeconds = 31512 }: { initialSeconds?: number }) {
  const [secondsLeft, setSecondsLeft] = useState(initialSeconds);

  useEffect(() => {
    const id = window.setInterval(() => {
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : initialSeconds));
    }, 1000);
    return () => window.clearInterval(id);
  }, [initialSeconds]);

  const hours = String(Math.floor(secondsLeft / 3600)).padStart(2, '0');
  const mins = String(Math.floor((secondsLeft % 3600) / 60)).padStart(2, '0');

  return (
    <span className="inline-flex items-center gap-1.5 rounded-md bg-[#FFEA05] px-2.5 py-1 text-xs font-extrabold text-[#00266B] tabular-nums shadow-xs">
      <Clock className="h-3.5 w-3.5" />
      <span>
        Ends in {hours}h {mins}m
      </span>
    </span>
  );
}
