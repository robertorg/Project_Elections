import { useEffect, useRef, useState, useMemo, useCallback } from 'react';
import { Globe } from 'lucide-react';
import { geoMercator, geoPath, geoCentroid } from 'd3-geo';
import type { GeoPermissibleObjects } from 'd3-geo';
import type { RegionSnapshot, Candidate } from '../types/election';
import { resolveColor } from '../types/election';

interface ElectionMapProps {
  regions: Record<string, RegionSnapshot>;
  abroad?: RegionSnapshot | null;
  onRegionClick?: (ubigeo: string, data: RegionSnapshot) => void;
}

interface GeoFeature {
  type: string;
  properties: { NOMBDEP: string; FIRST_IDDP: string; [k: string]: unknown };
  geometry: GeoPermissibleObjects;
}

interface GeoJson {
  type: 'FeatureCollection';
  features: GeoFeature[];
}

const DEPT_UBIGEO: Record<string, string> = {
  'AMAZONAS': '010000', 'ANCASH': '020000', 'APURIMAC': '030000',
  'AREQUIPA': '040000', 'AYACUCHO': '050000', 'CAJAMARCA': '060000',
  'CUSCO': '070000', 'HUANCAVELICA': '080000', 'HUANUCO': '090000',
  'ICA': '100000', 'JUNIN': '110000', 'LA LIBERTAD': '120000',
  'LAMBAYEQUE': '130000', 'LIMA': '140000', 'LORETO': '150000',
  'MADRE DE DIOS': '160000', 'MOQUEGUA': '170000', 'PASCO': '180000',
  'PIURA': '190000', 'PUNO': '200000', 'SAN MARTIN': '210000',
  'TACNA': '220000', 'TUMBES': '230000', 'CALLAO': '240000',
  'UCAYALI': '250000',
};

const OFFSET_DEPTS: Record<string, { dx: number; dy: number }> = {
  'CALLAO':   { dx: -55, dy: 15 },
  'TUMBES':   { dx: 20, dy: -18 },
  'MOQUEGUA': { dx: 30, dy: 10 },
};

function leadingCandidate(snapshot: RegionSnapshot): Candidate | null {
  if (!snapshot.candidates?.length) return null;
  return snapshot.candidates.reduce((best, c) =>
    c.percentage > best.percentage ? c : best, snapshot.candidates[0]);
}

const MAP_STYLE_ID = 'election-map-styles';
function injectMapStyles() {
  if (document.getElementById(MAP_STYLE_ID)) return;
  const style = document.createElement('style');
  style.id = MAP_STYLE_ID;
  style.textContent = `
    @keyframes mapFall {
      0%   { opacity: 0; transform: translateY(-40px) scaleY(.7) }
      65%  { opacity: 1; transform: translateY(7px)   scaleY(1.07) }
      100% { opacity: .85; transform: translateY(0)   scaleY(1) }
    }
    @keyframes fadeUp {
      from { opacity:0; transform: translateY(4px) }
      to   { opacity:1; transform: translateY(0) }
    }
    .dept-path {
      stroke: #0f1117; stroke-width: .5;
      cursor: pointer; transition: opacity .15s, stroke .15s;
      opacity: 0;
      transform-box: fill-box;
      transform-origin: center;
      animation: mapFall .65s cubic-bezier(.34,1.4,.64,1) forwards;
    }
    .dept-path:hover { opacity: .85; stroke: #fff; stroke-width: 1.5 }
    .dept-label { opacity: 0; animation: fadeUp .4s ease forwards }
    .ext-globe  { opacity: 0; animation: fadeUp .6s ease 2s forwards; cursor: pointer }
  `;
  document.head.appendChild(style);
}

const MAP_W = 500;
const MAP_H = 667;

export default function ElectionMap({ regions, abroad, onRegionClick }: ElectionMapProps) {
  const svgRef    = useRef<SVGSVGElement>(null);
  const [geoData, setGeoData] = useState<GeoJson | null>(null);
  const [hint, setHint]       = useState<{ x: number; y: number; content: string } | null>(null);

  useEffect(() => { injectMapStyles(); }, []);

  useEffect(() => {
    fetch('/peru-departamentos.geojson')
      .then((r) => r.json())
      .then((d: GeoJson) => setGeoData(d))
      .catch(() => {});
  }, []);

  const { proj, pathFn } = useMemo(() => {
    if (!geoData) return { proj: null, pathFn: null };
    const margin = MAP_W * 0.04;
    const p = geoMercator().fitExtent(
      [[margin, margin], [MAP_W - margin, MAP_H - margin]],
      geoData as GeoPermissibleObjects
    );
    return { proj: p, pathFn: geoPath(p) };
  }, [geoData]);

  const onHover = useCallback((e: React.MouseEvent, name: string) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (rect) {
      setHint({
        x: e.clientX - rect.left,
        y: e.clientY - rect.top - 30,
        content: name,
      });
    }
  }, []);

  function regionFill(ubigeo: string): string {
    const regionData = regions[ubigeo];
    if (!regionData) return '#2a2d38';
    const leader = leadingCandidate(regionData);
    return leader ? resolveColor(leader) : '#2a2d38';
  }

  if (!geoData || !pathFn || !proj) {
    return (
      <div className="flex items-center justify-center h-80" style={{ color: 'var(--tx3)' }}>
        <svg className="animate-spin mr-2" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
          <path d="M21 2v6h-6" /><path d="M3 12a9 9 0 0 1 15-6.7L21 8" />
        </svg>
        Cargando mapa...
      </div>
    );
  }

  const geoFeatures = geoData.features.map((f, i) => {
    const name   = f.properties.NOMBDEP;
    const ubigeo = DEPT_UBIGEO[name] ?? '';
    const d      = pathFn(f.geometry as GeoPermissibleObjects) ?? '';
    const centroid  = geoCentroid(f as GeoPermissibleObjects);
    const projected = proj(centroid as [number, number]);
    const cx    = projected?.[0] ?? 0;
    const cy    = projected?.[1] ?? 0;
    const delay = Math.round((cx / MAP_W * 0.35 + cy / MAP_H * 0.65) * 900);
    return { name, ubigeo, d, cx, cy, i, delay };
  });

  const overseas       = abroad;
  const overseasLeader = overseas ? leadingCandidate(overseas) : null;
  const overseasColor  = overseasLeader ? resolveColor(overseasLeader) : 'var(--tx3)';

  return (
    <div className="relative w-full" style={{ aspectRatio: `${MAP_W}/${MAP_H}` }}>
      <svg ref={svgRef} viewBox={`0 0 ${MAP_W} ${MAP_H}`} className="w-full h-full" preserveAspectRatio="xMidYMid meet">
        {geoFeatures.map(({ name, ubigeo, d, i, delay }) => (
          <path
            key={ubigeo || `f-${i}`}
            d={d}
            fill={regionFill(ubigeo)}
            className="dept-path"
            style={{ animationDelay: `${delay}ms` }}
            onMouseMove={(e) => onHover(e, name)}
            onMouseLeave={() => setHint(null)}
            onClick={() => {
              const regionData = regions[ubigeo];
              if (regionData && onRegionClick) onRegionClick(ubigeo, regionData);
            }}
          />
        ))}

        <g className="dept-labels">
          {geoFeatures.map(({ name, ubigeo, cx, cy, delay }) => {
            const regionData = regions[ubigeo];
            const pct = regionData?.actas?.actas_contabilizadas_pct;
            if (pct == null) return null;

            const pctText  = Math.round(pct) + '%';
            const offset   = OFFSET_DEPTS[name];
            const lblDelay = `${delay + 200}ms`;
            const fontSize = 8.5;

            if (offset) {
              const tx = cx + offset.dx;
              const ty = cy + offset.dy;
              return (
                <g key={`lbl-${ubigeo}`} className="dept-label" style={{ animationDelay: lblDelay }}>
                  <line
                    x1={cx} y1={cy} x2={tx} y2={ty}
                    stroke="rgba(255,255,255,.4)" strokeWidth={0.7}
                  />
                  <circle cx={cx} cy={cy} r={2} fill="rgba(255,255,255,.5)" />
                  <text
                    x={tx} y={ty + 3}
                    textAnchor={offset.dx < 0 ? 'end' : 'start'}
                    fontSize={fontSize} fontFamily='"DM Mono", monospace'
                    fontWeight={600} fill="#fff"
                    paintOrder="stroke" stroke="#0f1117" strokeWidth={2.5}
                    pointerEvents="none"
                  >
                    {pctText}
                  </text>
                </g>
              );
            }

            return (
              <text
                key={`lbl-${ubigeo}`}
                className="dept-label"
                style={{ animationDelay: lblDelay }}
                x={cx} y={cy + 3}
                textAnchor="middle"
                fontSize={fontSize} fontFamily='"DM Mono", monospace'
                fontWeight={600} fill="#fff"
                paintOrder="stroke" stroke="rgba(15,17,23,.7)" strokeWidth={2.5}
                pointerEvents="none"
              >
                {pctText}
              </text>
            );
          })}
        </g>
      </svg>

      {overseas && (
        <button
          onClick={() => onRegionClick?.('abroad', { ...overseas, scope: 'region:abroad:Extranjero' })}
          className="absolute z-10 transition-all hover:opacity-90 active:scale-95 flex flex-col items-center gap-1"
          style={{ left: '14%', top: '54%', transform: 'translate(-50%, -50%)' }}
          title="Extranjero"
        >
          <Globe
            size={40}
            style={{ color: overseasColor, filter: 'drop-shadow(0 1px 3px rgba(0,0,0,0.4))' }}
          />
          <div className="text-center">
            <div className="text-[10px] font-semibold" style={{ color: overseasColor }}>
              Extranjero
            </div>
            <div className="font-mono text-[9px]" style={{ color: overseasColor }}>
              {overseas.actas?.actas_contabilizadas_pct.toFixed(1)}%
            </div>
          </div>
        </button>
      )}

      {hint && (
        <div
          className="absolute pointer-events-none px-2 py-1 rounded text-[11px] font-semibold"
          style={{
            left: hint.x,
            top: hint.y,
            background: 'var(--bg-card)',
            border: '1px solid var(--border)',
            color: 'var(--tx1)',
            transform: 'translateX(-50%)',
          }}
        >
          {hint.content}
        </div>
      )}
    </div>
  );
}
