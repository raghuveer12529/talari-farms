'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { ChevronDown } from 'lucide-react';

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

  // Same pill look as the status filters and the Home "Farm" picker.
  return (
    <label className="relative block min-w-0 flex-1 sm:w-60 sm:flex-none">
      <span className="sr-only">{allLabel}</span>
      <select
        value={value}
        onChange={(e) => change(e.target.value)}
        className={`h-9 w-full appearance-none truncate rounded-full border pl-4 pr-9 text-sm font-semibold transition-colors outline-none focus-visible:ring-2 focus-visible:ring-primary/30 ${
          value ? 'border-primary/60 bg-primary/10 text-foreground' : 'border-border/50 bg-muted text-foreground'
        }`}
      >
        <option value="">{allLabel}</option>
        {options.map((o) => (
          <option key={o.id} value={o.id}>{o.label}</option>
        ))}
      </select>
      <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
    </label>
  );
}
