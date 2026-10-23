'use client';

import { useState } from 'react';

const full = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });
const short = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  notation: 'compact',
  maximumFractionDigits: 2,
});

interface Props {
  value: number;
  /** Always prefix + or −, e.g. for income/expense rows. */
  sign?: boolean;
  /** Shorten lakh/crore amounts on phones (tap shows the exact figure). */
  compact?: boolean;
  className?: string;
}

export default function Money({ value, sign = false, compact = true, className = '' }: Props) {
  const [exact, setExact] = useState(false);
  const abs = Math.abs(value);
  const prefix = value < 0 ? '−' : sign ? '+' : '';
  const fullText = prefix + full.format(abs);
  const cls = `whitespace-nowrap tabular-nums ${className}`;

  if (!compact || abs < 100000) return <span className={cls}>{fullText}</span>;

  return (
    <button type="button" onClick={() => setExact((v) => !v)} title={fullText} className={cls}>
      <span className={exact ? 'hidden' : 'sm:hidden'}>{prefix + short.format(abs)}</span>
      <span className={exact ? '' : 'hidden sm:inline'}>{fullText}</span>
    </button>
  );
}
