import { useState, useEffect, useCallback, useRef } from 'react';
import { FileText, FolderOpen, ChevronRight, Download, RefreshCw, AlertTriangle, CheckCircle2, Clock, Loader2, XCircle, PauseCircle } from 'lucide-react';
import { API_BASE } from '../types/election';

/* ── Types ──────────────────────────────────────────────────────────────── */

interface DownloadProgress {
  completed_districts: number;
  total_districts:     number;
  total_downloaded:    number;
  total_errors:        number;
  total_skipped:       number;
  current_location:    string | null;
  eta_seconds:         number | null;
  eta_human?:          string | null;
}

interface RunRecord {
  pct_trigger:      number;
  started_at:       string;
  completed_at:     string;
  total_downloaded: number;
  result:           string;
}

interface DownloadStatus {
  status:           string;
  triggered_at_pct: number | null;
  session_date:     string | null;
  started_at:       string | null;
  completed_at:     string | null;
  last_updated:     string | null;
  error?:           string;
  progress:         DownloadProgress;
  history:          RunRecord[];
}

interface FileItem {
  name:     string;
  type:     'dir' | 'file';
  size:     number | null;
  rel_path: string;
}

interface DirListing {
  path:  string;
  items: FileItem[];
}

/* ── Helpers ────────────────────────────────────────────────────────────── */

const STATE_STYLES: Record<string, { label: string; color: string; bg: string; icon: React.FC<{ size?: number; className?: string }> }> = {
  idle:        { label: 'Inactivo',    color: 'var(--tx3)',  bg: 'var(--bg-alt)',  icon: Clock },
  downloading: { label: 'Descargando', color: '#3b82f6',     bg: '#3b82f620',      icon: Loader2 },
  completed:   { label: 'Completado',  color: '#22c55e',     bg: '#22c55e20',      icon: CheckCircle2 },
  interrupted: { label: 'Interrumpido',color: '#f97316',     bg: '#f9731620',      icon: PauseCircle },
  error:       { label: 'Error',       color: '#ef4444',     bg: '#ef444420',      icon: XCircle },
};

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString('es-PE', { timeZone: 'America/Lima' });
  } catch {
    return iso;
  }
}

function formatSize(bytes: number | null): string {
  if (bytes === null) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function calcPct(a: number, b: number): number {
  return b === 0 ? 0 : Math.min(100, (a / b) * 100);
}

/* ── Main component ─────────────────────────────────────────────────────── */

export default function ActasPage() {
  const [dlStatus, setDlStatus]       = useState<DownloadStatus | null>(null);
  const [fetchErr, setFetchErr]       = useState<string | null>(null);
  const [listing, setListing]         = useState<DirListing | null>(null);
  const [dirPath, setDirPath]         = useState<string>('');
  const [dirLoading, setDirLoading]   = useState(false);
  const pollRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadStatus = useCallback(async () => {
    try {
      const res = await fetch(`${API_BASE}/actas/status`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: DownloadStatus = await res.json();
      setDlStatus(data);
      setFetchErr(null);
    } catch (e) {
      setFetchErr(e instanceof Error ? e.message : 'Error de red');
    }
  }, []);

  useEffect(() => {
    loadStatus();
  }, [loadStatus]);

  useEffect(() => {
    if (pollRef.current) clearInterval(pollRef.current);
    const delay = dlStatus?.status === 'downloading' ? 3000 : 15000;
    pollRef.current = setInterval(loadStatus, delay);
    return () => {
      if (pollRef.current) clearInterval(pollRef.current);
    };
  }, [dlStatus?.status, loadStatus]);

  const openDir = useCallback(async (path = '') => {
    setDirLoading(true);
    try {
      const url = path ? `${API_BASE}/actas/browse/${path}` : `${API_BASE}/actas/browse`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data: DirListing = await res.json();
      setListing(data);
      setDirPath(path);
    } catch (e) {
      console.error('Browse error', e);
    } finally {
      setDirLoading(false);
    }
  }, []);

  const stateCfg  = STATE_STYLES[dlStatus?.status ?? 'idle'] ?? STATE_STYLES.idle;
  const progress  = dlStatus?.progress;
  const distProgress = progress ? calcPct(progress.completed_districts, progress.total_districts) : 0;

  const pathParts = dirPath ? dirPath.split('/') : [];

  const isRoot = dirPath === '';
  const displayItems = isRoot
    ? (listing?.items ?? []).filter(item => item.type === 'dir')
    : (listing?.items ?? []);

  const histPcts = dlStatus
    ? [...dlStatus.history]
        .sort((a, b) => a.started_at.localeCompare(b.started_at))
        .map(h => h.pct_trigger)
    : [];
  const trigPcts = [...histPcts];
  if (
    dlStatus?.triggered_at_pct != null &&
    trigPcts[trigPcts.length - 1] !== dlStatus.triggered_at_pct
  ) {
    trigPcts.push(dlStatus.triggered_at_pct);
  }

  const getFolderName = (idx: number): { name: string; newest: boolean } => {
    const newest = idx === displayItems.length - 1;
    if (newest) return { name: 'Actas: latest', newest: true };
    const folderLabel = trigPcts[idx];
    return { name: `Actas: ${folderLabel != null ? folderLabel + '%' : '?'}`, newest: false };
  };

  return (
    <div className="mt-6 space-y-5">

      {/* ── Header ── */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2" style={{ color: 'var(--tx1)' }}>
          <FileText size={18} style={{ color: 'var(--c-rla)' }} />
          <span className="text-[15px] font-bold">Actas Electorales</span>
        </div>
        <button
          onClick={loadStatus}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded text-[11px] font-medium transition-opacity hover:opacity-70"
          style={{ background: 'var(--bg-alt)', color: 'var(--tx2)', border: '1px solid var(--border)' }}
        >
          <RefreshCw size={11} />
          Actualizar
        </button>
      </div>

      {/* ── Connection error ── */}
      {fetchErr && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-lg text-[12px]" style={{ background: '#ef444420', color: '#ef4444' }}>
          <AlertTriangle size={14} />
          No se pudo conectar con el backend: {fetchErr}
        </div>
      )}

      {/* ── Status card ── */}
      {dlStatus && (
        <div className="rounded-xl p-5 space-y-4" style={{ background: 'var(--bg-card)', border: '1px solid var(--border)' }}>

          {/* Status badge + trigger */}
          <div className="flex flex-wrap items-center gap-3">
            <div
              className="flex items-center gap-2 px-3 py-1.5 rounded-full text-[12px] font-semibold"
              style={{ background: stateCfg.bg, color: stateCfg.color }}
            >
              <stateCfg.icon
                size={13}
                className={dlStatus.status === 'downloading' ? 'animate-spin' : undefined}
              />
              {stateCfg.label}
            </div>
            {dlStatus.triggered_at_pct !== null && (
              <span className="text-[11px]" style={{ color: 'var(--tx3)' }}>
                Disparado con {dlStatus.triggered_at_pct}% de actas
              </span>
            )}
            {dlStatus.session_date && (
              <span className="text-[11px]" style={{ color: 'var(--tx3)' }}>
                Sesión: {dlStatus.session_date}
              </span>
            )}
          </div>

          {/* Error message */}
          {dlStatus.error && (
            <div className="flex items-start gap-2 px-3 py-2 rounded text-[11px]" style={{ background: '#ef444415', color: '#ef4444' }}>
              <AlertTriangle size={12} className="mt-0.5 shrink-0" />
              {dlStatus.error}
            </div>
          )}

          {/* Progress bar */}
          {progress && (
            <div className="space-y-2">
              <div className="flex justify-between text-[11px]" style={{ color: 'var(--tx3)' }}>
                <span>Distritos: {progress.completed_districts.toLocaleString()} / {progress.total_districts.toLocaleString()}</span>
                <span>{distProgress.toFixed(1)}%</span>
              </div>
              <div className="w-full h-2 rounded-full overflow-hidden" style={{ background: 'var(--bg-alt)' }}>
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{ width: `${distProgress}%`, background: stateCfg.color }}
                />
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px]" style={{ color: 'var(--tx3)' }}>
                <span>Descargados: <b style={{ color: 'var(--tx2)' }}>{progress.total_downloaded.toLocaleString()}</b></span>
                {progress.total_errors > 0 && (
                  <span style={{ color: '#ef4444' }}>Errores: <b>{progress.total_errors}</b></span>
                )}
                {progress.total_skipped > 0 && (
                  <span>Omitidos: <b style={{ color: 'var(--tx2)' }}>{progress.total_skipped}</b></span>
                )}
              </div>
            </div>
          )}

          {/* ETA + current location */}
          {dlStatus.status === 'downloading' && progress && (
            <div className="flex flex-wrap gap-x-5 gap-y-1 text-[11px]" style={{ color: 'var(--tx3)' }}>
              {progress.eta_human && (
                <span className="flex items-center gap-1">
                  <Clock size={11} />
                  ETA: <b style={{ color: 'var(--tx2)' }}>{progress.eta_human}</b>
                </span>
              )}
              {progress.current_location && (
                <span>Ubicación actual: <b style={{ color: 'var(--tx2)' }}>{progress.current_location}</b></span>
              )}
            </div>
          )}

          {/* Timestamps */}
          <div className="flex flex-wrap gap-x-5 gap-y-1 text-[11px]" style={{ color: 'var(--tx3)' }}>
            {dlStatus.started_at && <span>Inicio: {formatDate(dlStatus.started_at)}</span>}
            {dlStatus.completed_at && <span>Fin: {formatDate(dlStatus.completed_at)}</span>}
            {dlStatus.last_updated && <span>Actualizado: {formatDate(dlStatus.last_updated)}</span>}
          </div>

          {/* File browser button */}
          <button
            onClick={() => openDir('')}
            className="flex items-center gap-2 px-4 py-2 rounded-lg text-[12px] font-medium transition-opacity hover:opacity-80"
            style={{ background: 'var(--bg-alt)', color: 'var(--tx2)', border: '1px solid var(--border)' }}
          >
            <FolderOpen size={13} />
            Ver Archivos de Actas
          </button>
        </div>
      )}

      {/* ── File Browser ── */}
      {(listing || dirLoading) && (
        <div className="rounded-xl p-5 space-y-3" style={{ background: 'var(--bg-card)', border: '1px solid var(--border)' }}>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1 text-[12px] flex-wrap" style={{ color: 'var(--tx3)' }}>
              <button
                onClick={() => openDir('')}
                className="hover:opacity-70 font-semibold"
                style={{ color: 'var(--c-rla)' }}
              >
                Actas_Data
              </button>
              {pathParts.map((part, i) => (
                <span key={i} className="flex items-center gap-1">
                  <ChevronRight size={11} />
                  <button
                    onClick={() => openDir(pathParts.slice(0, i + 1).join('/'))}
                    className="hover:opacity-70"
                    style={{ color: i === pathParts.length - 1 ? 'var(--tx2)' : 'var(--c-rla)' }}
                  >
                    {part}
                  </button>
                </span>
              ))}
            </div>
            <button
              onClick={() => { setListing(null); setDirPath(''); }}
              className="text-[11px] hover:opacity-70 transition-opacity"
              style={{ color: 'var(--tx3)' }}
            >
              Cerrar
            </button>
          </div>

          {dirLoading ? (
            <div className="flex items-center gap-2 text-[12px] py-4 justify-center" style={{ color: 'var(--tx3)' }}>
              <Loader2 size={14} className="animate-spin" />
              Cargando…
            </div>
          ) : displayItems.length === 0 ? (
            <p className="text-[12px] py-4 text-center" style={{ color: 'var(--tx3)' }}>Carpeta vacía</p>
          ) : (
            <div className="divide-y" style={{ borderColor: 'var(--border)' }}>
              {displayItems.map((item, idx) => {
                const folderMeta = isRoot ? getFolderName(idx) : null;
                const folderName = folderMeta ? folderMeta.name : item.name;
                const newest = folderMeta?.newest ?? false;
                return (
                  <div key={item.rel_path} className="flex items-center justify-between py-2">
                    <button
                      onClick={() => item.type === 'dir' ? openDir(item.rel_path) : undefined}
                      className={`flex items-center gap-2 text-[12px] text-left ${item.type === 'dir' ? 'hover:opacity-70 cursor-pointer' : 'cursor-default'}`}
                      style={{ color: item.type === 'dir' ? 'var(--c-rla)' : 'var(--tx2)' }}
                    >
                      {item.type === 'dir'
                        ? <FolderOpen size={13} />
                        : <FileText size={13} style={{ color: 'var(--tx3)' }} />
                      }
                      {isRoot ? (
                        <span>
                          Actas:{' '}
                          <span style={{ color: newest ? '#22c55e' : 'var(--tx2)' }}>
                            {folderName.replace('Actas: ', '')}
                          </span>
                        </span>
                      ) : folderName}
                    </button>
                    <div className="flex items-center gap-3">
                      {item.size !== null && (
                        <span className="text-[10px]" style={{ color: 'var(--tx3)' }}>{formatSize(item.size)}</span>
                      )}
                      {item.type === 'file' && (
                        <a
                          href={`${API_BASE}/actas/file/${item.rel_path}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="flex items-center gap-1 text-[10px] px-2 py-1 rounded hover:opacity-80 transition-opacity"
                          style={{ background: 'var(--bg-alt)', color: 'var(--tx3)', border: '1px solid var(--border)' }}
                        >
                          <Download size={10} />
                          Abrir
                        </a>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ── History ── */}
      {dlStatus && dlStatus.history.length > 0 && (
        <div className="rounded-xl p-5 space-y-3" style={{ background: 'var(--bg-card)', border: '1px solid var(--border)' }}>
          <h3 className="text-[13px] font-semibold" style={{ color: 'var(--tx1)' }}>Historial de descargas</h3>
          <div className="overflow-x-auto">
            <table className="w-full text-[11px]">
              <thead>
                <tr style={{ color: 'var(--tx3)', borderBottom: '1px solid var(--border)' }}>
                  <th className="text-left pb-2 pr-4 font-medium">% Actas</th>
                  <th className="text-left pb-2 pr-4 font-medium">Inicio</th>
                  <th className="text-left pb-2 pr-4 font-medium">Fin</th>
                  <th className="text-right pb-2 pr-4 font-medium">Descargados</th>
                  <th className="text-left pb-2 font-medium">Resultado</th>
                </tr>
              </thead>
              <tbody>
                {[...dlStatus.history].reverse().map((h, i) => {
                  const resCfg = STATE_STYLES[h.result] ?? STATE_STYLES.idle;
                  return (
                    <tr key={i} style={{ borderBottom: '1px solid var(--border)' }}>
                      <td className="py-2 pr-4" style={{ color: 'var(--tx2)' }}>{h.pct_trigger}%</td>
                      <td className="py-2 pr-4" style={{ color: 'var(--tx3)' }}>{formatDate(h.started_at)}</td>
                      <td className="py-2 pr-4" style={{ color: 'var(--tx3)' }}>{formatDate(h.completed_at)}</td>
                      <td className="py-2 pr-4 text-right" style={{ color: 'var(--tx2)' }}>{h.total_downloaded.toLocaleString()}</td>
                      <td className="py-2">
                        <span
                          className="px-2 py-0.5 rounded-full text-[10px] font-medium"
                          style={{ background: resCfg.bg, color: resCfg.color }}
                        >
                          {resCfg.label}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* ── Reserved: anomaly detection graph ── */}
      <div
        className="rounded-xl p-6 flex flex-col items-center justify-center gap-2 min-h-[200px]"
        style={{ background: 'var(--bg-card)', border: '1px dashed var(--border)' }}
      >
        <FileText size={28} style={{ color: 'var(--tx3)', opacity: 0.4 }} />
        <p className="text-[12px] font-medium" style={{ color: 'var(--tx3)' }}>
          Gráfico de detección de anomalías
        </p>
        <p className="text-[11px]" style={{ color: 'var(--tx3)', opacity: 0.6 }}>
          Próximamente — análisis estadístico de irregularidades en actas
        </p>
      </div>

    </div>
  );
}
