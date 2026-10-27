'use client';

import { useRouter, useSearchParams } from 'next/navigation';

/** Dropdown that narrows a trade list to one client/farmer via a query param, keeping the other params. */
export default function PartyFilter({
  basePath,
  param,
  allLabel,
  options,
}: {
  basePath: string;
  param: string;
  allLabel: string;
  options: { id: string; label: string }[];
}) {
  const router = useRouter();
  const params = useSearchParams();
  const value = params.get(param) ?? '';

  function change(id: string) {
    const q = new URLSearchParams(params.toString());
    if (id) q.set(param, id);
    else q.delete(param);
    const s = q.toString();
    router.push(s ? `${basePath}?${s}` : basePath);
  }

  return (
    <select
      aria-label={allLabel}
      value={value}
      onChange={(e) => change(e.target.value)}
      className={`h-9 min-w-0 flex-1 rounded-full sm:w-60 sm:flex-none border px-4 text-sm font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-primary/30 ${
        value ? 'border-primary/60 bg-primary/10 text-foreground' : 'border-border/50 bg-transparent text-muted-foreground'
      }`}
    >
      <option value="">{allLabel}</option>
      {options.map((o) => (
        <option key={o.id} value={o.id}>{o.label}</option>
      ))}
    </select>
  );
}
