import { useState, useMemo, useEffect } from 'react';
import SeoBlock from '../components/SeoBlock';
import { RefreshCw, FileText, Clock, ChevronDown, ChevronUp, TrendingUp, Flame, Zap, AlertTriangle, Database, Radio, Timer, Share2, CheckCircle2 } from 'lucide-react';
import CandidateCard, { type TrendDelta } from '../components/CandidateCard';
import TimelineChart from '../components/TimelineChart';
import { useElectionData } from '../hooks/useElectionData';

export default function Dashboard() {
  const { current, timeline, history, status, loading, error, refresh } = useElectionData();
  const [viewAll, setViewAll]         = useState(false);
  const [toastVisible, setToastVisible] = useState(false);
  const [toastText, setToastText]     = useState('');
  const [, setUserIdle]               = useState(false);

  const actasData     = current?.actas;
  const candidates    = current?.candidates ?? [];
  const topFive       = candidates.slice(0, 5);
  const visibleCands  = viewAll ? candidates : topFive;

  const candTrends = useMemo(() => {
    const map: Record<string, TrendDelta> = {};
    if (!current || history.length === 0) return map;
    const currentTime = new Date(current.snapshot_time).getTime();
    const prev = [...history]
      .filter(s => new Date(s.snapshot_time).getTime() < currentTime)
      .sort((a, b) => new Date(b.snapshot_time).getTime() - new Date(a.snapshot_time).getTime())[0];
    if (!prev) return map;
    for (const c of current.candidates) {
      const prevC = prev.candidates.find(p => p.candidate_id === c.candidate_id);
      if (prevC) {
        map[c.candidate_id] = {
          pctChange:   c.percentage - prevC.percentage,
          votesChange: (c.votes ?? 0) - (prevC.votes ?? 0),
        };
      }
    }
    return map;
  }, [current, history]);

  const lastTs    = current?.snapshot_time ?? status?.elections?.presidential?.last_snapshot_time;
  const formattedTs = lastTs
    ? new Date(lastTs).toLocaleString('es-PE', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit', second: '2-digit',
      })
    : null;

  const pollerInfo = status?.scheduler;
  const lastPoll   = pollerInfo?.last_check_time
    ? new Date(pollerInfo.last_check_time).toLocaleString('es-PE', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : null;
  const lastChange = pollerInfo?.last_change_detected
    ? new Date(pollerInfo.last_change_detected).toLocaleString('es-PE', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : null;
  const isStale = !!(formattedTs && lastPoll && formattedTs !== lastPoll);

  const [nextIn, setNextIn] = useState<string | null>(null);
  useEffect(() => {
    if (!pollerInfo?.next_check_time) { setNextIn(null); return; }
    const tick = () => {
      const diff = Math.max(0, Math.floor((new Date(pollerInfo.next_check_time!).getTime() - Date.now()) / 1000));
      if (diff <= 0) { setNextIn('Ahora…'); return; }
      const m = Math.floor(diff / 60);
      const s = diff % 60;
      setNextIn(m > 0 ? `${m}m ${s.toString().padStart(2, '0')}s` : `${s}s`);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [pollerInfo?.next_check_time]);

  useEffect(() => {
    if (toastVisible) {
      const timer = setTimeout(() => setToastVisible(false), 2500);
      return () => clearTimeout(timer);
    }
  }, [toastVisible]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const reset = () => {
      setUserIdle(false);
      clearTimeout(timer);
      timer = setTimeout(() => setUserIdle(true), 4000);
    };
    window.addEventListener('mousemove', reset);
    reset();
    return () => {
      window.removeEventListener('mousemove', reset);
      clearTimeout(timer);
    };
  }, []);

  const gradientAcctas = () =>
    'linear-gradient(90deg, #FFD700 0%, #FFB300 50%, #FF6F00 100%)';

  const gradientTitle = () =>
    'linear-gradient(90deg, #00ddff 0%, #00ff9d 100%)';

  const currentUrl = window.location.href;

  const copyLink = () => {
    navigator.clipboard.writeText(currentUrl).then(() => {
      setToastText('Enlace copiado al portapapeles');
      setToastVisible(true);
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4 flex-wrap pt-5 pb-3 border-b" style={{ borderColor: 'var(--border)', position: 'relative', overflow: 'visible' }}>
        <div className="min-w-[140px]">
          <h1
            className="text-lg font-bold tracking-tight"
            style={{
              background: gradientTitle(),
              WebkitBackgroundClip: 'text',
              WebkitTextFillColor: 'transparent',
              backgroundClip: 'text',
              color: 'transparent',
            }}
          >
            Peru Electoral Data Analytics Platform
          </h1>
        </div>

        <div className="text-center flex-1">
          <div className="text-[10px] font-semibold uppercase tracking-[1.5px]" style={{ color: 'var(--tx3)' }}>
            Actas Contabilizadas
          </div>
          {loading && !actasData ? (
            <div className="flex flex-col items-center gap-2 mt-2">
              <div className="skeleton w-44 h-2 rounded" />
              <span className="text-xs" style={{ color: 'var(--tx3)' }}>Cargando datos...</span>
            </div>
          ) : (
            <div
              className="font-mono text-7xl font-bold leading-none tracking-tighter"
              style={{
                background: gradientAcctas(),
                WebkitBackgroundClip: 'text',
                WebkitTextFillColor: 'transparent',
                backgroundClip: 'text',
                color: 'transparent',
              }}
            >
              {actasData?.actas_contabilizadas_pct.toFixed(3)}
              <span className="text-4xl tracking-normal ml-1">%</span>
            </div>
          )}
          <div className="flex items-center justify-center gap-1.5 text-[11px] mt-1" style={{ color: 'var(--tx3)' }}>
            <span className="live-dot" />
            {formattedTs ? `ONPE: ${formattedTs}` : 'Sin datos aún'}
          </div>
        </div>

        <div className="flex items-center gap-2 text-right">
          <button
            onClick={refresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded-md border transition-all
              disabled:opacity-50 disabled:cursor-not-allowed
              hover:bg-[rgba(34,197,94,0.15)] hover:border-green-600"
            style={{
              background: 'rgba(34,197,94,0.1)',
              borderColor: '#22c55e',
              color: '#22c55e',
            }}
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            Actualizar
          </button>

          <button
            onClick={copyLink}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-[11px] font-medium rounded-md border transition-all
              hover:opacity-80"
            style={{
              background: 'var(--bg-alt)',
              borderColor: 'var(--border)',
              color: 'var(--tx2)',
            }}
          >
            <Share2 size={14} />
            Compartir
          </button>
        </div>
      </div>

      {error && (
        <div className="text-sm text-center py-2 rounded-md" style={{ background: 'var(--c-sanch-bg)', color: 'var(--c-sanch)' }}>
          Error: {error}
        </div>
      )}

      {actasData && (
        <div
          className="flex items-center gap-2 flex-wrap px-3.5 py-2.5 rounded-lg border animate-fade-up"
          style={{ background: 'var(--bg-card)', borderColor: 'var(--border)' }}
        >
          <div
            className="flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[11px] font-semibold"
            style={{ background: 'var(--c-sanch-bg)', color: 'var(--c-sanch)' }}
          >
            <AlertTriangle size={13} />
            Pendientes: <span className="font-mono">{actasData.actas_pendientes.toLocaleString('es-PE')}</span>
          </div>
          <div
            className="flex items-center gap-2 px-2.5 py-1.5 rounded-md text-[11px] font-semibold"
            style={{ background: 'var(--c-fuji-bg)', color: 'var(--c-fuji)' }}
          >
            <FileText size={13} />
            JEE: <span className="font-mono">{actasData.actas_enviadas_jee.toLocaleString('es-PE')}</span>
            <span className="font-mono">
              ({((actasData.actas_enviadas_jee / actasData.actas_total) * 100).toFixed(1)}%)
            </span>
          </div>

          <div className="flex-1" />

          <div className="flex items-center gap-3 text-[10px]" style={{ color: 'var(--tx3)' }}>
            {isStale && (
              <div className="flex items-center gap-1 px-2 py-1 rounded-md" style={{ background: 'rgba(74,144,217,0.1)', color: 'var(--c-rla)' }}>
                <Database size={10} />
                Cached
              </div>
            )}
            {pollerInfo?.is_running && (
              <div className="flex items-center gap-1 px-2 py-1 rounded-md" style={{ background: 'rgba(46,205,167,0.1)', color: 'var(--c-nieto)' }}>
                <Radio size={10} />
                Active
              </div>
            )}
            {lastPoll && (
              <span className="flex items-center gap-1">
                <Clock size={10} style={{ color: 'var(--clock)', opacity: 0.6 }} />
                Último Fetch: {lastPoll}
              </span>
            )}
            {nextIn && (
              <span className="flex items-center gap-1 font-mono">
                <Timer size={10} style={{ color: 'var(--clock)', opacity: 0.6 }} />
                Próximo Fetch: {nextIn}
              </span>
            )}
            {lastChange && (
              <span className="flex items-center gap-1">
                <Zap size={10} style={{ color: 'var(--lightning)', opacity: 0.7 }} />
                Última Actualización De Cache: {lastChange}
              </span>
            )}
          </div>
        </div>
      )}

      <div>
        <div className="flex gap-2 flex-wrap">
          {loading && topFive.length === 0
            ? Array.from({ length: 5 }).map((_, i) => (
                <div
                  key={i}
                  className="flex-1 min-w-[180px] rounded-[var(--radius)] p-3 border"
                  style={{ background: 'var(--bg-card)', borderColor: 'var(--border)' }}
                >
                  <div className="skeleton w-16 h-3 mb-2 rounded" />
                  <div className="skeleton w-20 h-5 mb-1 rounded" />
                  <div className="skeleton w-24 h-3 rounded" />
                </div>
              ))
            : visibleCands.map((c, i) => (
                <CandidateCard
                  key={c.candidate_id}
                  candidate={c}
                  rank={i + 1}
                  trend={candTrends[c.candidate_id]}
                  diffVsPrev={i < 5 ? (i === 0
                    ? { votes: 0, label: '1°' }
                    : {
                        votes: (visibleCands[i].votes ?? 0) - (visibleCands[i-1].votes ?? 0),
                        label: `${i}°`,
                      }
                  ) : null}
                  staggerIdx={i + 1}
                />
              ))}
        </div>
        {candidates.length > 5 && (
          <button
            onClick={() => setViewAll(!viewAll)}
            className="mt-2 w-full flex items-center justify-center gap-1.5 py-2 text-[11px] font-medium rounded-md border transition-all hover:opacity-80"
            style={{ background: 'var(--bg-alt)', borderColor: 'var(--border)', color: 'var(--tx2)' }}
          >
            {viewAll ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
            {viewAll ? 'Mostrar solo Top 5' : `Mostrar todos (${candidates.length} candidatos)`}
          </button>
        )}
      </div>

      {actasData && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 animate-fade-up">
          {[
            { label: 'Actas Total',    value: actasData.actas_total.toLocaleString('es-PE'),             icon: FileText,  iconColor: 'var(--tx3)' },
            { label: 'Contabilizadas', value: actasData.actas_contabilizadas.toLocaleString('es-PE'),    icon: Zap,       iconColor: 'var(--c-nieto)' },
            { label: 'Votos Emitidos', value: actasData.total_votes_cast?.toLocaleString('es-PE') ?? '—', icon: Flame,    iconColor: 'var(--c-rla)' },
            { label: 'Votos Válidos',  value: actasData.total_valid_votes?.toLocaleString('es-PE') ?? '—', icon: TrendingUp, iconColor: 'var(--c-fuji)' },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <div
                key={item.label}
                className="rounded-[var(--radius)] px-3 py-2.5 border transition-all hover:scale-[1.02]"
                style={{ background: 'var(--bg-card)', borderColor: 'var(--border)' }}
              >
                <div className="flex items-center gap-1.5">
                  <Icon size={11} style={{ color: item.iconColor, opacity: 0.7 }} />
                  <div className="text-[10px] uppercase tracking-wide font-medium" style={{ color: 'var(--tx3)' }}>
                    {item.label}
                  </div>
                </div>
                <div className="font-mono text-sm font-medium mt-1" style={{ color: 'var(--tx1)' }}>
                  {item.value}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {timeline && <TimelineChart timeline={timeline} />}

      {toastVisible && (
        <div className="fixed bottom-4 left-4 right-4 z-50 animate-fade-up">
          <div
            className="flex items-center gap-3 px-4 py-3 rounded-lg border shadow-lg"
            style={{
              background: 'var(--bg-card)',
              borderColor: 'var(--c-nieto)',
              boxShadow: `0 4px 12px rgba(230,180,26,0.2)`,
            }}
          >
            <CheckCircle2 size={20} style={{ color: 'var(--c-nieto)' }} />
            <span className="text-sm font-medium" style={{ color: 'var(--tx1)' }}>
              {toastText}
            </span>
          </div>
        </div>
      )}
      <SeoBlock>
        <h1>Resultados ONPE 2026 en tiempo real</h1>
        <p>
          Esta plataforma permite visualizar el conteo de votos de las elecciones Perú 2026
          en tiempo real utilizando datos oficiales de la ONPE. Incluye mapa electoral,
          análisis por candidatos y predicciones basadas en tendencias actuales.
        </p>
        <h2>¿Qué puedes encontrar aquí?</h2>
        <ul>
          <li>Conteo actualizado de votos</li>
          <li>Mapa interactivo del Perú</li>
          <li>Predicciones electorales</li>
          <li>Historial de resultados</li>
        </ul>
      </SeoBlock>
    </div>
  );
}
