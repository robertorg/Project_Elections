import { useMemo } from 'react';
import { Clock } from 'lucide-react';
import SeoBlock from '../components/SeoBlock';
import { useElectionData } from '../hooks/useElectionData';
import { ALIAS_NAMES, resolveKey } from '../types/election';
import TimelineChart from '../components/TimelineChart';
import DiffEvolutionChart from '../components/DiffEvolutionChart';

export default function HistorialPage() {
  const { timeline, history, loading } = useElectionData();

  const gapSeries = useMemo(() => {
    if (!timeline) return [];
    return timeline.cuts.map((cut) => {
      const vals = Object.entries(cut.candidates).sort(([, a], [, b]) => b - a);
      return {
        actas_pct: cut.actas_pct,
        diff_1v2:  (vals[0]?.[1] ?? 0) - (vals[1]?.[1] ?? 0),
        diff_2v3:  (vals[1]?.[1] ?? 0) - (vals[2]?.[1] ?? 0),
        diff_3v4:  (vals[2]?.[1] ?? 0) - (vals[3]?.[1] ?? 0),
      };
    });
  }, [timeline]);

  const orderedHistory = useMemo(() => {
    return [...history].sort(
      (a, b) => new Date(b.snapshot_time).getTime() - new Date(a.snapshot_time).getTime(),
    );
  }, [history]);

  function fmtTs(ts: string) {
    return new Date(ts).toLocaleString('es-PE', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  return (
    <div className="space-y-5 pt-4">
      <div>
        <h2 className="text-lg font-bold" style={{ color: 'var(--tx1)' }}>
          Historial y Evolución
        </h2>
        <p className="text-[11px]" style={{ color: 'var(--tx3)' }}>
          {timeline
            ? `${timeline.cuts_count} cortes desde el inicio del conteo`
            : 'Cargando...'}
          {history.length > 0 && ` · ${history.length} snapshots guardados`}
        </p>
      </div>

      {timeline && <TimelineChart timeline={timeline} />}
      {gapSeries.length > 0 && <DiffEvolutionChart diffData={gapSeries} />}

      <div
        className="rounded-[var(--radius)] border overflow-hidden animate-fade-up"
        style={{ background: 'var(--bg-card)', borderColor: 'var(--border)' }}
      >
        <h3
          className="text-[13px] font-semibold px-4 pt-3 pb-2 flex items-center gap-2"
          style={{ color: 'var(--tx2)' }}
        >
          <Clock size={14} style={{ color: 'var(--c-nieto)' }} />
          Snapshots guardados ({orderedHistory.length})
        </h3>
        {loading && orderedHistory.length === 0 ? (
          <div className="p-6 text-center text-[12px]" style={{ color: 'var(--tx3)' }}>
            Cargando historial...
          </div>
        ) : (
          <div className="overflow-x-auto" style={{ maxHeight: 400 }}>
            <table className="w-full text-left">
              <thead>
                <tr style={{ background: 'var(--bg-alt)' }}>
                  {['Fecha', 'Actas %', 'Contab.', '1° Lugar', '2° Lugar', 'Dif.'].map((h) => (
                    <th
                      key={h}
                      className="px-3 py-2 text-[10px] uppercase tracking-wide font-semibold sticky top-0"
                      style={{ color: 'var(--tx3)', background: 'var(--bg-alt)' }}
                    >
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {orderedHistory.map((snap, i) => {
                  const c1   = snap.candidates[0];
                  const c2   = snap.candidates[1];
                  const diff = c1 && c2 ? (c1.percentage - c2.percentage).toFixed(3) : '—';
                  return (
                    <tr
                      key={i}
                      className="border-t transition-colors hover:bg-white/[0.02]"
                      style={{ borderColor: 'var(--border)' }}
                    >
                      <td className="px-3 py-2 font-mono text-[11px]" style={{ color: 'var(--tx2)' }}>
                        {fmtTs(snap.snapshot_time)}
                      </td>
                      <td
                        className="px-3 py-2 font-mono text-[12px] font-semibold"
                        style={{ color: 'var(--c-nieto)' }}
                      >
                        {snap.actas.actas_contabilizadas_pct.toFixed(3)}%
                      </td>
                      <td className="px-3 py-2 font-mono text-[11px]" style={{ color: 'var(--tx2)' }}>
                        {snap.actas.actas_contabilizadas.toLocaleString('es-PE')}
                      </td>
                      <td
                        className="px-3 py-2 text-[11px] font-semibold"
                        style={{ color: 'var(--tx1)' }}
                      >
                        {c1
                          ? `${ALIAS_NAMES[resolveKey(c1)] ?? c1.name.split(' ').pop()} ${c1.percentage.toFixed(3)}%`
                          : '—'}
                      </td>
                      <td className="px-3 py-2 text-[11px]" style={{ color: 'var(--tx2)' }}>
                        {c2
                          ? `${ALIAS_NAMES[resolveKey(c2)] ?? c2.name.split(' ').pop()} ${c2.percentage.toFixed(3)}%`
                          : '—'}
                      </td>
                      <td
                        className="px-3 py-2 font-mono text-[11px] font-semibold"
                        style={{ color: 'var(--c-fuji)' }}
                      >
                        {diff}%
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <SeoBlock>
        <h1>Historial de Resultados Electorales ONPE 2026</h1>
        <p>
          Seguimiento cronológico del conteo de votos en las elecciones presidenciales Perú 2026.
          Consulta la evolución histórica del escrutinio con snapshots periódicos de los datos
          oficiales de la ONPE.
        </p>
        <h2>Datos del historial electoral</h2>
        <ul>
          <li>Evolución del conteo de votos por hora</li>
          <li>Porcentaje de actas procesadas a lo largo del tiempo</li>
          <li>Cambios en el ranking de candidatos</li>
          <li>Registros históricos del escrutinio oficial</li>
        </ul>
      </SeoBlock>
    </div>
  );
}
