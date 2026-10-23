import Money from './Money';

type Tone = 'positive' | 'negative' | 'neutral' | 'auto';

interface Stat {
  label: string;
  value: number;
  tone?: Tone;
}

const TONE: Record<Exclude<Tone, 'auto'>, string> = {
  positive: 'text-green-600',
  negative: 'text-red-500',
  neutral: 'text-foreground',
};

function toneClass(tone: Tone = 'neutral', value: number) {
  if (tone === 'auto') return value >= 0 ? TONE.positive : TONE.negative;
  return TONE[tone];
}

interface Props {
  main: Stat & { note?: string };
  others: Stat[];
}

/** One headline figure with its supporting figures underneath. */
export default function SummaryCard({ main, others }: Props) {
  return (
    <div className="glass-card rounded-2xl p-5">
      <p className="text-sm font-semibold text-muted-foreground">{main.label}</p>
      <Money
        value={main.value}
        compact={false}
        className={`block font-display text-3xl font-bold mt-1 ${toneClass(main.tone, main.value)}`}
      />
      {main.note && <p className="text-xs text-muted-foreground mt-1">{main.note}</p>}

      <div className="grid grid-cols-2 gap-4 mt-4 pt-4 border-t border-border/40">
        {others.map((s) => (
          <div key={s.label} className="min-w-0">
            <p className="text-xs font-semibold text-muted-foreground">{s.label}</p>
            <Money value={s.value} className={`font-display text-lg font-bold ${toneClass(s.tone, s.value)}`} />
          </div>
        ))}
      </div>
    </div>
  );
}
