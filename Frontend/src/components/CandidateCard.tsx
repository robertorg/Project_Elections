import { Minus, Trophy, Medal, Award, User, ArrowUpRight, ArrowDownRight, Crown } from 'lucide-react';
import { type Candidate, resolveKey, resolveColor, ALIAS_NAMES, CAND_COLORS, partyPhotoUrl, partyVisual } from '../types/election';

export interface TrendDelta {
  pctChange: number;
  votesChange: number;
}

interface CardProps {
  candidate: Candidate;
  rank: number;
  trend?: TrendDelta;
  diffVsPrev?: { votes: number; label: string } | null;
  staggerIdx?: number;
}

const RANK_ICONS = [Trophy, Medal, Award];

export default function CandidateCard({ candidate, rank, trend, diffVsPrev, staggerIdx = 0 }: CardProps) {
  const candKey    = resolveKey(candidate);
  const accentColor = resolveColor(candidate);
  const accentBg   = CAND_COLORS[candKey]?.bg ?? undefined;
  const abbrevName = ALIAS_NAMES[candKey] ?? candidate.name.split(' ').slice(-1)[0];
  const isFirst    = rank === 1;

  const PositionIcon = RANK_ICONS[rank - 1] ?? User;

  const visual   = partyVisual(candidate.party);
  const photoUrl = partyPhotoUrl(candidate.party);
  const color    = accentBg ? accentColor : (visual?.primary ?? '#666');
  const bg       = accentBg ?? (visual ? `${visual.primary}22` : 'rgba(255,255,255,0.05)');
  const border   = accentBg ? accentColor : (visual?.primary ?? 'var(--border)');

  const rising  = trend && trend.pctChange > 0;
  const falling = trend && trend.pctChange < 0;
  const flat    = trend && trend.pctChange === 0;

  function marginColor(votes: number): string {
    if (votes <= 5000) return 'var(--c-nieto)';
    if (votes <= 10000) return 'var(--c-fuji)';
    return 'var(--c-sanch)';
  }
  function marginBg(votes: number): string {
    if (votes <= 5000) return 'rgba(46,205,167,0.12)';
    if (votes <= 10000) return 'rgba(232,148,58,0.12)';
    return 'rgba(224,72,72,0.1)';
  }

  return (
    <div
      className={`flex-1 min-w-[180px] rounded-[var(--radius)] p-3.5 border animate-fade-up stagger-${Math.min(staggerIdx, 5)} transition-all duration-300 hover:scale-[1.02] hover:z-10`}
      style={{
        background: 'var(--bg-card)',
        borderColor: isFirst ? border : 'var(--border)',
        boxShadow: isFirst ? `0 0 16px 2px ${border}33` : undefined,
        ['--glow-color' as string]: isFirst ? `${border}22` : 'transparent',
      }}
    >
      <div className="flex items-center gap-2.5 mb-2">
        {photoUrl ? (
          <img
            src={photoUrl}
            alt={candidate.party}
            className="w-8 h-8 rounded-md object-cover flex-shrink-0"
            style={{ outline: `2px solid ${border}`, outlineOffset: '1px' }}
          />
        ) : (
          <div
            className="w-8 h-8 rounded-md flex items-center justify-center flex-shrink-0"
            style={{ background: bg }}
          >
            <PositionIcon size={15} style={{ color }} />
          </div>
        )}
        <div className="flex-1 min-w-0">
          <div className="text-[9px] truncate" style={{ color }}>
            {rank}° · {candidate.party.length > 22 ? candidate.party.slice(0, 22) + '…' : candidate.party}
          </div>
          <div className="text-[11px] uppercase tracking-wider font-bold truncate" style={{ color }}>
            {abbrevName}
          </div>
        </div>
      </div>

      <div className="flex items-baseline gap-1.5 mb-1">
        <span className="font-mono text-xl font-bold animate-count-up" style={{ color }}>
          {candidate.percentage.toFixed(3)}%
        </span>
      </div>

      {candidate.votes != null && (
        <div className="text-[11px] font-mono mb-1.5" style={{ color: 'var(--tx2)' }}>
          {candidate.votes.toLocaleString('es-PE')} votos
        </div>
      )}

      {diffVsPrev && (
        diffVsPrev.label === '1°' && diffVsPrev.votes === 0 ? (
          <div
            className="flex items-center gap-1.5 px-2 py-1 rounded-md text-[10px] font-bold mb-1.5"
            style={{
              background: 'rgba(255,215,0,0.12)',
              color: '#FFD700',
              borderLeft: '2px solid #FFD700',
            }}
          >
            <Crown size={12} />
            Primero
          </div>
        ) : (
          <div
            className="flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-mono font-bold mb-1.5"
            style={{
              background: marginBg(Math.abs(diffVsPrev.votes)),
              color: marginColor(Math.abs(diffVsPrev.votes)),
              borderLeft: `2px solid ${marginColor(Math.abs(diffVsPrev.votes))}`,
            }}
          >
            {diffVsPrev.votes < 0 ? '' : '+'}{diffVsPrev.votes.toLocaleString('es-PE')} vs {diffVsPrev.label}
          </div>
        )
      )}

      {trend && (
        <div className="flex flex-col gap-1 mt-1 animate-count-up">
          <div className="flex items-center gap-1.5">
            {rising  && <ArrowUpRight   size={12} style={{ color: 'var(--c-nieto)' }} />}
            {falling && <ArrowDownRight size={12} style={{ color: 'var(--c-sanch)' }} />}
            {flat    && <Minus          size={12} style={{ color: 'var(--tx3)' }} />}
            <span
              className="text-[10px] font-mono font-bold"
              style={{
                color: rising ? 'var(--c-nieto)' : falling ? 'var(--c-sanch)' : 'var(--tx3)',
              }}
            >
              {trend.pctChange > 0 ? '+' : ''}{trend.pctChange.toFixed(3)}%
            </span>
          </div>
          {trend.votesChange !== 0 && (
            <div
              className="flex items-center gap-1 px-2 py-1 rounded-md text-[10px] font-mono font-bold"
              style={{
                background: trend.votesChange > 0 ? 'rgba(46,205,167,0.12)' : 'rgba(224,72,72,0.1)',
                color: trend.votesChange > 0 ? 'var(--c-nieto)' : 'var(--c-sanch)',
                borderLeft: `2px solid ${trend.votesChange > 0 ? 'var(--c-nieto)' : 'var(--c-sanch)'}`,
              }}
            >
              {trend.votesChange > 0 ? '+' : ''}{trend.votesChange.toLocaleString('es-PE')} votos
            </div>
          )}
        </div>
      )}
    </div>
  );
}
