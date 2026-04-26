import { useState, useRef } from 'react';
import { X, Download } from 'lucide-react';
import SeoBlock from '../components/SeoBlock';
import ElectionMap from '../components/ElectionMap';
import { useElectionData } from '../hooks/useElectionData';
import {
  type RegionSnapshot,
  type Candidate,
  resolveColor,
  resolveKey,
  ALIAS_NAMES,
  CAND_COLORS,
  partyPhotoUrl,
} from '../types/election';

interface RegionModal {
  ubigeo: string;
  data: RegionSnapshot;
}

export default function MapPage() {
  const { regions, abroad, current, loading } = useElectionData();
  const [regionModal, setRegionModal] = useState<RegionModal | null>(null);
  const [isExporting, setIsExporting]  = useState(false);
  const mapRef = useRef<HTMLDivElement>(null);

  const actasInfo = current?.actas;

  async function exportMap() {
    if (isExporting) return;
    setIsExporting(true);
    try {
      const svgEl = mapRef.current?.querySelector('svg');
      if (!svgEl) return;

      const MAP_W = 500, MAP_H = 667;
      const PADDING = 28;
      const TOTAL_W = MAP_W + PADDING * 2;
      const topFive = current?.candidates?.slice(0, 5) ?? [];
      const HEADER_H = 90;
      const CAND_H = topFive.length > 0 ? 20 + topFive.length * 26 + 14 : 0;
      const FOOTER_H = 70;
      const TOTAL_H = PADDING + HEADER_H + MAP_H + CAND_H + FOOTER_H;

      const scale = 2;
      const canvas = document.createElement('canvas');
      canvas.width = TOTAL_W * scale;
      canvas.height = TOTAL_H * scale;
      const ctx = canvas.getContext('2d')!;
      ctx.scale(scale, scale);

      ctx.fillStyle = '#0d0f16';
      ctx.fillRect(0, 0, TOTAL_W, TOTAL_H);

      const svgClone = svgEl.cloneNode(true) as SVGElement;
      svgClone.setAttribute('width', String(MAP_W));
      svgClone.setAttribute('height', String(MAP_H));
      svgClone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      svgClone.querySelectorAll('.dept-path').forEach(el => {
        const e = el as SVGElement;
        e.style.cssText = '';
        e.setAttribute('stroke', '#0f1117');
        e.setAttribute('stroke-width', '0.5');
        e.setAttribute('opacity', '0.85');
      });
      svgClone.querySelectorAll('.dept-label').forEach(el => {
        const e = el as SVGElement;
        e.style.cssText = '';
        e.setAttribute('opacity', '1');
      });

      const svgBlob = new Blob([new XMLSerializer().serializeToString(svgClone)], {
        type: 'image/svg+xml;charset=utf-8',
      });
      const svgUrl = URL.createObjectURL(svgBlob);
      const mapImg = new Image();
      mapImg.src = svgUrl;
      await new Promise<void>((resolve, reject) => {
        mapImg.onload = () => resolve();
        mapImg.onerror = reject;
        setTimeout(reject, 10000);
      });

      let y = PADDING;

      ctx.fillStyle = '#f0f2f8';
      ctx.font = 'bold 20px system-ui, -apple-system, sans-serif';
      ctx.fillText('Mapa Electoral Perú 2026', PADDING, y + 22);
      y += 30;

      ctx.fillStyle = '#6b7080';
      ctx.font = '11px system-ui, -apple-system, sans-serif';
      ctx.fillText(
        `Resultados parciales ONPE · ${actasInfo?.actas_contabilizadas_pct.toFixed(2) ?? '—'}% de actas contabilizadas`,
        PADDING, y + 14,
      );
      y += 22;

      let lx = PADDING;
      for (const [key, name] of Object.entries(ALIAS_NAMES)) {
        const color = CAND_COLORS[key]?.color ?? '#888';
        ctx.fillStyle = color;
        ctx.fillRect(lx, y + 3, 9, 9);
        ctx.fillStyle = '#9ca0b0';
        ctx.font = '10.5px system-ui, -apple-system, sans-serif';
        ctx.fillText(name, lx + 13, y + 12);
        lx += ctx.measureText(name).width + 28;
      }
      y += 20;

      ctx.drawImage(mapImg, PADDING, y, MAP_W, MAP_H);
      URL.revokeObjectURL(svgUrl);
      y += MAP_H + 16;

      if (topFive.length > 0) {
        ctx.fillStyle = '#4a4f64';
        ctx.font = '9px system-ui, -apple-system, sans-serif';
        ctx.fillText('RESULTADOS NACIONALES', PADDING, y + 10);
        y += 18;

        const maxBar = Math.max(...topFive.map(c => c.percentage), 1);
        for (const c of topFive) {
          const color   = resolveColor(c);
          const key     = resolveKey(c);
          const name    = ALIAS_NAMES[key] ?? c.name ?? c.party;
          const barFill = (c.percentage / maxBar) * (MAP_W - 70);

          ctx.fillStyle = '#1a1d26';
          ctx.fillRect(PADDING, y, MAP_W, 22);
          ctx.fillStyle = color + '55';
          ctx.fillRect(PADDING, y, barFill, 22);
          ctx.fillStyle = color;
          ctx.fillRect(PADDING, y, 3, 22);

          ctx.fillStyle = '#d0d4e0';
          ctx.font = '11px system-ui, -apple-system, sans-serif';
          ctx.fillText(name, PADDING + 10, y + 15);

          ctx.fillStyle = color;
          ctx.font = 'bold 11px monospace';
          const pctStr = `${c.percentage.toFixed(2)}%`;
          ctx.fillText(pctStr, PADDING + MAP_W - ctx.measureText(pctStr).width - 6, y + 15);
          y += 26;
        }
        y += 8;
      }

      ctx.strokeStyle = '#252836';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(PADDING, y);
      ctx.lineTo(TOTAL_W - PADDING, y);
      ctx.stroke();
      y += 12;

      ctx.fillStyle = '#4a4f64';
      ctx.font = '10px system-ui, -apple-system, sans-serif';
      ctx.fillText(`Extraído de: ${window.location.href}`, PADDING, y + 12);
      y += 22;

      ctx.fillStyle = '#353848';
      ctx.font = '9.5px system-ui, -apple-system, sans-serif';
      ctx.fillText(
        'Peru Electoral Data Analytics Platform  ·  © 2026',
        PADDING, y + 12,
      );

      await new Promise<void>(resolve => {
        canvas.toBlob(blob => {
          if (!blob) { resolve(); return; }
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = 'mapa-electoral-peru-2026.png';
          document.body.appendChild(a);
          a.click();
          document.body.removeChild(a);
          URL.revokeObjectURL(url);
          resolve();
        }, 'image/png');
      });
    } catch (err) {
      console.error('Export failed:', err);
    } finally {
      setIsExporting(false);
    }
  }

  function getRegionLabel(data: RegionSnapshot): string {
    const parts = data.scope?.split(':') ?? [];
    return parts[2] ?? parts[1] ?? 'Región';
  }

  return (
    <div className="space-y-4 pt-4">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <div>
          <h2 className="text-lg font-bold" style={{ color: 'var(--tx1)' }}>
            Mapa Electoral
          </h2>
          <p className="text-[11px]" style={{ color: 'var(--tx3)' }}>
            Ganador por region ({actasInfo?.actas_contabilizadas_pct.toFixed(2) ?? '...'}%)
          </p>
        </div>
        <button
          onClick={exportMap}
          disabled={isExporting || loading}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-[11px] font-semibold transition-all hover:opacity-80 disabled:opacity-40"
          style={{ background: 'var(--bg-alt)', borderColor: 'var(--border)', color: 'var(--tx2)' }}
        >
          <Download size={13} />
          {isExporting ? 'Exportando...' : 'Exportar mapa'}
        </button>
      </div>

      {/* Legend */}
      <div className="flex flex-wrap gap-3 animate-fade-up">
        {Object.entries(ALIAS_NAMES).map(([key, name]) => (
          <div key={key} className="flex items-center gap-1.5 text-[11px]" style={{ color: 'var(--tx2)' }}>
            <div className="w-2 h-2 rounded-sm" style={{ background: CAND_COLORS[key]?.color }} />
            {name}
          </div>
        ))}
      </div>

      {/* Votos Info */}
      {actasInfo && (
        <div className="grid grid-cols-2 gap-3 animate-fade-up">
          <div
            className="rounded-[var(--radius)] p-4 border text-center"
            style={{ background: 'var(--bg-card)', borderColor: 'var(--border)' }}
          >
            <div className="text-[11px] font-semibold mb-1" style={{ color: 'var(--tx3)' }}>
              Votos Contabilizados
            </div>
            <div className="text-lg font-mono font-bold" style={{ color: 'var(--tx1)' }}>
              {(actasInfo.total_valid_votes ?? 0).toLocaleString('es-PE')}
            </div>
          </div>
          <div
            className="rounded-[var(--radius)] p-4 border text-center"
            style={{ background: 'var(--bg-card)', borderColor: 'var(--border)' }}
          >
            <div className="text-[11px] font-semibold mb-1" style={{ color: 'var(--tx3)' }}>
              Votos por Contabilizar (est.)
            </div>
            <div className="text-lg font-mono font-bold" style={{ color: 'var(--c-fuji)' }}>
              {actasInfo.actas_contabilizadas_pct > 0 && (actasInfo.total_valid_votes ?? 0) > 0
                ? Math.round((actasInfo.total_valid_votes ?? 0) / (actasInfo.actas_contabilizadas_pct / 100) - (actasInfo.total_valid_votes ?? 0)).toLocaleString('es-PE')
                : '...'}
            </div>
          </div>
        </div>
      )}

      {/* Map + Region List */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3 lg:items-start">
        <div
          ref={mapRef}
          className="rounded-[var(--radius)] p-4 border animate-fade-up lg:col-span-1"
          style={{ background: 'var(--bg-card)', borderColor: 'var(--border)', aspectRatio: '500 / 699' }}
        >
          {loading && Object.keys(regions).length === 0 ? (
            <div className="flex items-center justify-center h-80" style={{ color: 'var(--tx3)' }}>
              Cargando mapa...
            </div>
          ) : (
            <ElectionMap
              regions={regions}
              abroad={abroad}
              onRegionClick={(ubigeo, data) => setRegionModal({ ubigeo, data })}
            />
          )}
        </div>

        <div
          className="rounded-[var(--radius)] p-4 border animate-fade-up flex flex-col overflow-hidden"
          style={{ background: 'var(--bg-card)', borderColor: 'var(--border)', aspectRatio: '500 / 699' }}
        >
          <h3 className="text-[13px] font-semibold mb-3 flex-shrink-0" style={{ color: 'var(--tx2)' }}>
            Resultados por departamento
          </h3>
          <div className="space-y-1.5 overflow-y-auto flex-1">
            {Object.entries(regions)
              .sort(([, a], [, b]) => getRegionLabel(a).localeCompare(getRegionLabel(b)))
              .map(([ubigeo, data]) => {
                const regionLeader = data.candidates?.[0];
                const leaderColor  = regionLeader ? resolveColor(regionLeader) : 'var(--tx3)';
                const leaderKey    = regionLeader ? resolveKey(regionLeader) : '';
                const actasPct     = data.actas?.actas_contabilizadas_pct ?? 0;

                return (
                  <button
                    key={ubigeo}
                    onClick={() => setRegionModal({ ubigeo, data })}
                    className="w-full flex items-center gap-3 px-3 py-2 rounded-md border text-left transition-all hover:opacity-80"
                    style={{ background: 'var(--bg-alt)', borderColor: 'var(--border)' }}
                  >
                    {regionLeader && partyPhotoUrl(regionLeader.party) ? (
                      <img
                        src={partyPhotoUrl(regionLeader.party)!}
                        alt={regionLeader.party}
                        className="w-7 h-7 rounded-md object-cover flex-shrink-0"
                        style={{ outline: `1px solid ${leaderColor}`, outlineOffset: '1px' }}
                      />
                    ) : (
                      <div className="w-2.5 h-2.5 rounded-sm flex-shrink-0" style={{ background: leaderColor }} />
                    )}
                    <div className="flex-1 min-w-0">
                      <div className="text-[12px] font-semibold truncate" style={{ color: 'var(--tx1)' }}>
                        {getRegionLabel(data)}
                      </div>
                      <div className="text-[10px] font-mono" style={{ color: 'var(--tx3)' }}>
                        {actasPct.toFixed(1)}% actas · Líder: {ALIAS_NAMES[leaderKey] ?? regionLeader?.name?.split(' ').pop() ?? '—'}
                      </div>
                    </div>
                    <div className="font-mono text-[12px] font-semibold" style={{ color: leaderColor }}>
                      {regionLeader?.percentage.toFixed(2) ?? '—'}%
                    </div>
                  </button>
                );
              })}
          </div>
        </div>
      </div>

      {/* Region Modal */}
      {regionModal && (() => {
        const modalData  = regionModal.data;
        const modalActas = modalData.actas;
        const castVotes  = modalActas?.total_votes_cast ?? 0;
        const actasPct   = modalActas?.actas_contabilizadas_pct ?? 0;
        const pendingVotes = actasPct > 0 && castVotes > 0
          ? Math.round(castVotes / (actasPct / 100) - castVotes)
          : null;
        const topFive = modalData.candidates?.slice(0, 5) ?? [];
        const maxBar  = topFive.length ? Math.max(...topFive.map(c => c.percentage)) : 1;

        return (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-5"
            style={{ background: 'rgba(0,0,0,0.7)', backdropFilter: 'blur(4px)' }}
            onClick={() => setRegionModal(null)}
          >
            <div
              className="relative w-full max-w-sm max-h-[80vh] overflow-y-auto rounded-xl border"
              style={{ background: 'var(--bg-card)', borderColor: 'var(--border)' }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="px-5 pt-5 pb-3">
                <button
                  onClick={() => setRegionModal(null)}
                  className="absolute top-3 right-3.5 p-1 rounded hover:bg-white/5 transition"
                  style={{ color: 'var(--tx3)' }}
                >
                  <X size={16} />
                </button>

                <h3 className="text-[15px] font-bold tracking-tight" style={{ color: 'var(--tx1)' }}>
                  {getRegionLabel(modalData)}
                </h3>
                <p className="text-[10px] mt-0.5" style={{ color: 'var(--tx3)' }}>
                  ONPE parcial · {actasPct.toFixed(1)}% actas
                </p>

                <div className="mt-3 h-[5px] rounded-full overflow-hidden" style={{ background: 'var(--bg)' }}>
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${Math.min(actasPct, 100)}%`,
                      background: 'linear-gradient(90deg, var(--c-rla), var(--c-nieto))',
                    }}
                  />
                </div>
              </div>

              <div
                className="mx-5 mb-4 grid grid-cols-3 gap-2 rounded-lg px-3 py-2.5 text-center"
                style={{ background: 'var(--bg-alt)', border: '1px solid var(--border)' }}
              >
                <div>
                  <div className="font-mono text-[13px] font-bold" style={{ color: 'var(--c-nieto)' }}>
                    {castVotes.toLocaleString('es-PE')}
                  </div>
                  <div className="text-[8px] mt-0.5" style={{ color: 'var(--tx3)' }}>contabilizados</div>
                </div>
                <div>
                  <div className="font-mono text-[13px] font-bold" style={{ color: 'var(--c-sanch)' }}>
                    {pendingVotes != null ? `~${pendingVotes.toLocaleString('es-PE')}` : '—'}
                  </div>
                  <div className="text-[8px] mt-0.5" style={{ color: 'var(--tx3)' }}>pendientes (est.)</div>
                </div>
                <div>
                  <div className="font-mono text-[13px] font-bold" style={{ color: 'var(--c-fuji)' }}>
                    {(modalActas?.actas_enviadas_jee ?? 0).toLocaleString('es-PE')}
                  </div>
                  <div className="text-[8px] mt-0.5" style={{ color: 'var(--tx3)' }}>en JEE</div>
                </div>
              </div>

              <div className="px-5 mb-3 text-[10px] font-mono" style={{ color: 'var(--tx3)' }}>
                {(modalActas?.actas_contabilizadas ?? 0).toLocaleString('es-PE')} de {(modalActas?.actas_total ?? 0).toLocaleString('es-PE')} actas procesadas
              </div>

              <div className="px-5 pb-5 space-y-1">
                {topFive.map((c: Candidate, ci: number) => {
                  const color = resolveColor(c);
                  const key   = resolveKey(c);
                  const barW  = maxBar > 0 ? (c.percentage / maxBar) * 100 : 0;

                  return (
                    <div
                      key={c.candidate_id}
                      className="relative flex items-center gap-3 rounded-md px-3 py-2"
                      style={{ background: ci === 0 ? color + '12' : 'transparent' }}
                    >
                      <span className="font-mono text-[10px] w-3 text-center flex-shrink-0" style={{ color: 'var(--tx3)' }}>
                        {ci + 1}
                      </span>
                      <div className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: color }} />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-baseline justify-between mb-0.5">
                          <span className="text-[12px] font-semibold truncate" style={{ color: 'var(--tx1)' }}>
                            {ALIAS_NAMES[key] || c.name || c.party}
                          </span>
                          <span className="font-mono text-[12px] font-bold ml-2 flex-shrink-0" style={{ color }}>
                            {c.percentage.toFixed(1)}%
                          </span>
                        </div>
                        <div className="h-[4px] rounded-full overflow-hidden" style={{ background: 'var(--bg)' }}>
                          <div
                            className="h-full rounded-full transition-all duration-700"
                            style={{ width: `${barW}%`, background: color }}
                          />
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })()}
      <SeoBlock>
        <h1>Mapa Electoral Perú 2026</h1>
        <p>
          Visualiza en un mapa interactivo los resultados de las elecciones presidenciales Perú 2026
          por departamento y región. Consulta qué candidato lidera en cada zona del país según los
          datos oficiales de la ONPE.
        </p>
        <h2>Datos disponibles en el mapa electoral</h2>
        <ul>
          <li>Resultados por departamento</li>
          <li>Porcentaje de votos por región</li>
          <li>Actas contabilizadas por zona</li>
          <li>Candidato líder por área geográfica</li>
        </ul>
      </SeoBlock>
    </div>
  );
}
