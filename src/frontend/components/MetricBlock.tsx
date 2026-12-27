interface MetricBlockProps {
  label: string;
  value: string;
  sublabel?: string;
  tone?: 'default' | 'bid' | 'ask' | 'accent';
}

export function MetricBlock({ label, value, sublabel, tone = 'default' }: MetricBlockProps) {
  const toneClass =
    tone === 'bid'
      ? 'text-[#22c55e]'
      : tone === 'ask'
        ? 'text-[#ef4444]'
        : tone === 'accent'
          ? 'text-[#38bdf8]'
          : 'text-slate-100';

  return (
    <div className="bg-[#0e1420] border border-[#1e293b] rounded-lg px-4 py-3.5 min-w-0">
      <div className="text-xs font-medium text-slate-400 truncate">{label}</div>
      <div className={`mt-1.5 text-2xl font-semibold font-mono tabular-nums tracking-tight ${toneClass} truncate`}>
        {value}
      </div>
      {sublabel ? (
        <div className="mt-1 text-xs text-slate-500 font-mono tabular-nums truncate">{sublabel}</div>
      ) : null}
    </div>
  );
}
