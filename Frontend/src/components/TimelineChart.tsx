import { useMemo } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
} from 'recharts';
import { type Timeline, ALIAS_NAMES, colorByKey } from '../types/election';

interface Props {
  timeline: Timeline;
}

const TIP_STYLE: React.CSSProperties = {
  background: '#1C1E23',
  border: '1px solid rgba(255,255,255,0.1)',
  borderRadius: 8,
  padding: '10px 14px',
  fontFamily: 'DM Mono, monospace',
  fontSize: 11,
  boxShadow: '0 8px 24px rgba(0,0,0,0.4)',
};

function ChartTooltip({
  active,
  payload,
  label,
  candKeys,
}: {
  active?: boolean;
  payload?: { dataKey: string; value: number }[];
  label?: number;
  candKeys: string[];
}) {
  if (!active || !payload?.length) return null;

  const sorted = [...candKeys].sort((a, b) => {
    const av = payload.find((p) => p.dataKey === a)?.value ?? 0;
    const bv = payload.find((p) => p.dataKey === b)?.value ?? 0;
    return bv - av;
  });

  return (
    <div style={TIP_STYLE}>
      <div style={{ color: '#8A8F98', marginBottom: 6, fontSize: 10 }}>
        {Number(label).toFixed(2)}% actas
      </div>
      {sorted.map((key) => {
        const entry = payload.find((p) => p.dataKey === key);
        return (
          <div
            key={key}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              gap: 20,
              color: colorByKey(key),
              marginBottom: 2,
            }}
          >
            <span>{ALIAS_NAMES[key] ?? key}</span>
            <span style={{ fontWeight: 600 }}>{(entry?.value ?? 0).toFixed(3)}%</span>
          </div>
        );
      })}
    </div>
  );
}

export default function TimelineChart({ timeline }: Props) {
  const candKeys = useMemo(
    () => Object.keys(timeline.cuts[0]?.candidates ?? {}),
    [timeline],
  );

  const { data, domainMin, domainMax } = useMemo(() => {
    const chartPoints = timeline.cuts.map((cut) => {
      const point: Record<string, number> = { actas_pct: cut.actas_pct };
      for (const key of candKeys) {
        point[key] = cut.candidates[key] ?? 0;
      }
      return point;
    });
    const dedup = new Map<number, Record<string, number>>();
    for (const d of [...chartPoints].sort((a, b) => a.actas_pct - b.actas_pct)) {
      dedup.set(d.actas_pct, d);
    }
    const finalPoints = [...dedup.values()];
    let minVal = Infinity;
    let maxVal = -Infinity;
    for (const point of finalPoints) {
      for (const key of candKeys) {
        const v = point[key] ?? 0;
        if (v > 0 && v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
      }
    }
    return {
      data:      finalPoints,
      domainMin: minVal === Infinity   ? 0      : Math.floor((minVal - 1.0) * 10) / 10,
      domainMax: maxVal === -Infinity  ? 'auto' : Math.ceil((maxVal + 2.5) * 10) / 10,
    };
  }, [timeline, candKeys]);

  return (
    <div
      className="rounded-[var(--radius)] p-4 border animate-fade-up"
      style={{ background: 'var(--bg-card)', borderColor: 'var(--border)' }}
    >
      <h3 className="text-[13px] font-semibold mb-4" style={{ color: 'var(--tx2)' }}>
        Evolución del conteo — % por candidato
      </h3>

      <ResponsiveContainer width="100%" height={280}>
        <LineChart data={data} margin={{ top: 4, right: 12, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
          <XAxis
            dataKey="actas_pct"
            tickFormatter={(v) => `${Number(v).toFixed(0)}%`}
            tick={{ fill: '#8A8F98', fontSize: 10, fontFamily: 'DM Mono, monospace' }}
            stroke="rgba(255,255,255,0.08)"
            tickLine={false}
            axisLine={{ stroke: 'rgba(255,255,255,0.08)' }}
          />
          <YAxis
            domain={[domainMin, domainMax]}
            tickFormatter={(v) => `${Number(v).toFixed(1)}%`}
            tick={{ fill: '#8A8F98', fontSize: 10, fontFamily: 'DM Mono, monospace' }}
            stroke="rgba(255,255,255,0.08)"
            tickLine={false}
            axisLine={false}
            width={44}
          />
          <Tooltip
            content={(props) => (
              <ChartTooltip
                active={props.active}
                payload={props.payload as unknown as { dataKey: string; value: number }[]}
                label={props.label as number}
                candKeys={candKeys}
              />
            )}
            cursor={{ stroke: 'rgba(255,255,255,0.1)', strokeWidth: 1 }}
          />
          {candKeys.map((key) => (
            <Line
              key={key}
              type="monotone"
              dataKey={key}
              stroke={colorByKey(key)}
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 4, strokeWidth: 0, fill: colorByKey(key) }}
              isAnimationActive={false}
            />
          ))}
        </LineChart>
      </ResponsiveContainer>

      <div className="flex flex-wrap gap-3 mt-3">
        {candKeys.map((key) => (
          <div
            key={key}
            className="flex items-center gap-1.5 text-[10px]"
            style={{ color: 'var(--tx2)' }}
          >
            <div className="w-3 h-[2px] rounded-full" style={{ background: colorByKey(key) }} />
            {ALIAS_NAMES[key] ?? key}
          </div>
        ))}
      </div>
    </div>
  );
}
