import React, { useState, useRef, useEffect, useCallback } from 'react';
import type { KeyboardEvent, ComponentProps, JSX } from 'react';
import SeoBlock from '../components/SeoBlock';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  MessageSquare, Send, Bot, User,
  AlertTriangle, Loader2, Zap, CheckCircle2, Radio, Trash2,
} from 'lucide-react';
import { API_BASE } from '../types/election';

/* ── Types ──────────────────────────────────────────────────────────────── */

type ModelStatus = 'idle' | 'loading_model' | 'model_loaded' | 'inference' | 'streaming' | 'done' | 'error';

interface Message {
  role: 'user' | 'assistant';
  content: string;
}

/* ── localStorage ───────────────────────────────────────────────────────── */

const CHAT_STORE_KEY = 'onpe-chat-history';

function loadHistory(): Message[] | null {
  try {
    const raw = localStorage.getItem(CHAT_STORE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Message[];
    const cleaned = parsed.filter(m => !(m.role === 'assistant' && !m.content.trim()));
    return cleaned.length > 0 ? cleaned : null;
  } catch {
    return null;
  }
}

function persistHistory(messages: Message[]): void {
  try {
    localStorage.setItem(CHAT_STORE_KEY, JSON.stringify(messages));
  } catch {}
}

function clearHistory(): void {
  try {
    localStorage.removeItem(CHAT_STORE_KEY);
  } catch {}
}

/* ── Status badge ───────────────────────────────────────────────────────── */

const BADGE_CFG: Record<ModelStatus, { label: string; color: string; icon: JSX.Element }> = {
  idle:          { label: 'Listo',            color: '#45e5f3', icon: <MessageSquare size={11} /> },
  loading_model: { label: 'Cargando Modelo…', color: '#E6B41A',    icon: <Loader2 size={11} className="animate-spin" /> },
  model_loaded:  { label: 'Modelo Listo',     color: '#22c55e',    icon: <CheckCircle2 size={11} /> },
  inference:     { label: 'Generando…',       color: '#4A90D9',    icon: <Zap size={11} /> },
  streaming:     { label: 'Stremeando',       color: '#4A90D9',    icon: <Radio size={11} /> },
  done:          { label: 'Completado',       color: '#22c55e',    icon: <CheckCircle2 size={11} /> },
  error:         { label: 'Error',            color: '#E04848',    icon: <AlertTriangle size={11} /> },
};

function StatusBadge({ status }: { status: ModelStatus }) {
  const cfg = BADGE_CFG[status];
  return (
    <span
      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-semibold transition-all"
      style={{ background: cfg.color + '22', color: cfg.color }}
    >
      {cfg.icon}
      {cfg.label}
    </span>
  );
}

/* ── Markdown components ────────────────────────────────────────────────── */

type AnyProps = ComponentProps<'div'> & Record<string, unknown>;

const MD_COMPS = {
  p: ({ children }: AnyProps) => (
    <p className="mb-1.5 last:mb-0 leading-relaxed">{children}</p>
  ),
  strong: ({ children }: AnyProps) => (
    <strong style={{ fontWeight: 700, color: 'inherit' }}>{children}</strong>
  ),
  em: ({ children }: AnyProps) => (
    <em style={{ fontStyle: 'italic', color: 'inherit' }}>{children}</em>
  ),
  h1: ({ children }: AnyProps) => (
    <h1 className="text-[15px] font-bold mt-2 mb-1.5" style={{ color: 'var(--tx1)' }}>{children}</h1>
  ),
  h2: ({ children }: AnyProps) => (
    <h2 className="text-[13px] font-bold mt-2 mb-1" style={{ color: 'var(--tx1)' }}>{children}</h2>
  ),
  h3: ({ children }: AnyProps) => (
    <h3 className="text-[12px] font-semibold mt-1.5 mb-1" style={{ color: 'var(--tx1)' }}>{children}</h3>
  ),
  ul: ({ children }: AnyProps) => (
    <ul className="list-disc pl-4 space-y-0.5 mb-1.5">{children}</ul>
  ),
  ol: ({ children }: AnyProps) => (
    <ol className="list-decimal pl-4 space-y-0.5 mb-1.5">{children}</ol>
  ),
  li: ({ children }: AnyProps) => (
    <li className="text-[13px] leading-relaxed">{children}</li>
  ),
  blockquote: ({ children }: AnyProps) => (
    <blockquote
      className="pl-3 my-1.5 border-l-2 italic text-[12px]"
      style={{ borderColor: '#4A90D9', color: 'var(--tx2)' }}
    >
      {children}
    </blockquote>
  ),
  hr: () => (
    <hr className="my-2" style={{ borderColor: 'var(--border)' }} />
  ),
  pre: ({ children }: AnyProps) => (
    <pre
      className="rounded-lg p-3 my-1.5 overflow-x-auto text-[11px] leading-relaxed"
      style={{ background: 'var(--bg-alt)', color: 'var(--tx1)', fontFamily: 'ui-monospace, monospace' }}
    >
      {children}
    </pre>
  ),
  code: ({ children, className }: AnyProps) => {
    const isBlock = typeof className === 'string' && className.startsWith('language-');
    if (isBlock) {
      return <code style={{ fontFamily: 'ui-monospace, monospace' }}>{children}</code>;
    }
    return (
      <code
        className="px-1.5 py-0.5 rounded text-[11px]"
        style={{
          background: 'rgba(74,144,217,0.12)',
          color: '#E8943A',
          fontFamily: 'ui-monospace, monospace',
        }}
      >
        {children}
      </code>
    );
  },
  table: ({ children }: AnyProps) => (
    <div
      className="overflow-x-auto my-2 rounded-lg"
      style={{ border: '1px solid var(--border)' }}
    >
      <table className="w-full text-[11px] border-collapse">{children}</table>
    </div>
  ),
  thead: ({ children }: AnyProps) => (
    <thead style={{ background: 'var(--bg-alt)' }}>{children}</thead>
  ),
  tbody: ({ children }: AnyProps) => <tbody>{children}</tbody>,
  tr: ({ children }: AnyProps) => (
    <tr className="border-t" style={{ borderColor: 'var(--border)' }}>{children}</tr>
  ),
  th: ({ children }: AnyProps) => (
    <th
      className="text-left px-3 py-2 font-semibold"
      style={{ color: 'var(--tx2)' }}
    >
      {children}
    </th>
  ),
  td: ({ children }: AnyProps) => (
    <td className="px-3 py-1.5" style={{ color: 'var(--tx1)' }}>{children}</td>
  ),
};

/* ── Message bubble ─────────────────────────────────────────────────────── */

function MessageBubble({ message }: { message: Message }) {
  const isUser = message.role === 'user';

  return (
    <div className={`flex gap-2.5 ${isUser ? 'flex-row-reverse' : 'flex-row'} animate-fade-up`}>
      <div
        className="w-7 h-7 rounded-full flex items-center justify-center flex-shrink-0 mt-0.5"
        style={{
          background: isUser ? 'rgba(74,144,217,0.2)' : 'rgba(230,180,26,0.15)',
          color: isUser ? '#4A90D9' : '#E6B41A',
        }}
      >
        {isUser ? <User size={14} /> : <Bot size={14} />}
      </div>

      <div
        className="max-w-[82%] md:max-w-[72%] lg:max-w-[62%] px-3.5 py-2.5 text-[13px]"
        style={
          isUser
            ? {
                background: 'rgba(74,144,217,0.15)',
                color: 'var(--tx1)',
                borderRadius: '18px 4px 18px 18px',
              }
            : {
                background: 'var(--bg-card)',
                border: '1px solid var(--border)',
                color: 'var(--tx1)',
                borderRadius: '4px 18px 18px 18px',
              }
        }
      >
        {message.content === '' ? (
          <span className="inline-flex gap-1 items-center py-1" style={{ color: 'var(--tx3)' }}>
            <span className="w-1.5 h-1.5 rounded-full bg-current animate-bounce" style={{ animationDelay: '0ms' }} />
            <span className="w-1.5 h-1.5 rounded-full bg-current animate-bounce" style={{ animationDelay: '150ms' }} />
            <span className="w-1.5 h-1.5 rounded-full bg-current animate-bounce" style={{ animationDelay: '300ms' }} />
          </span>
        ) : isUser ? (
          <span style={{ whiteSpace: 'pre-wrap' }}>{message.content}</span>
        ) : (
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            components={MD_COMPS as never}
          >
            {message.content}
          </ReactMarkdown>
        )}
      </div>
    </div>
  );
}

/* ── Main component ─────────────────────────────────────────────────────── */

const WELCOME_MSGS: Message[] = [
  {
    role: 'assistant',
    content:
      '¡Hola! Soy Bit, tu asistente electoral con acceso a datos en tiempo real del ONPE.\n\n' +
      'Puedes preguntarme sobre **resultados**, **predicciones**, **tendencias por región** o cualquier cosa sobre las elecciones 2026.\n\n' +
      'También puedo hacer tablas comparativas y análisis detallados.',
  },
];

export default function ChatPage() {
  const [messages, setMessages] = useState<Message[]>(() => loadHistory() ?? WELCOME_MSGS);
  const [inputText, setInputText]   = useState('');
  const [chatStatus, setChatStatus] = useState<ModelStatus>('idle');
  const [chatError, setChatError]   = useState<string | null>(null);
  const endRef      = useRef<HTMLDivElement>(null);
  const inputRef    = useRef<HTMLTextAreaElement>(null);
  const ctrlRef     = useRef<AbortController | null>(null);
  const isStreaming = chatStatus !== 'idle' && chatStatus !== 'done' && chatStatus !== 'error';

  useEffect(() => {
    const abort = () => ctrlRef.current?.abort();
    window.addEventListener('beforeunload', abort);
    return () => {
      abort();
      window.removeEventListener('beforeunload', abort);
    };
  }, []);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  useEffect(() => {
    const ta = inputRef.current;
    if (!ta) return;
    ta.style.height = 'auto';
    ta.style.height = `${Math.min(ta.scrollHeight, 140)}px`;
  }, [inputText]);

  useEffect(() => {
    if (!isStreaming) persistHistory(messages);
  }, [messages, isStreaming]);

  const resetChat = useCallback(() => {
    ctrlRef.current?.abort();
    setMessages(WELCOME_MSGS);
    setChatStatus('idle');
    setChatError(null);
    clearHistory();
  }, []);

  const submitMessage = useCallback(async () => {
    const text = inputText.trim();
    if (!text || isStreaming) return;

    const userMsg: Message = { role: 'user', content: text };
    const thread = [...messages, userMsg];
    setMessages(thread);
    setInputText('');
    setChatError(null);
    setChatStatus('loading_model');

    ctrlRef.current?.abort();
    ctrlRef.current = new AbortController();

    try {
      const response = await fetch(`${API_BASE}/LLM`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: thread }),
        signal: ctrlRef.current.signal,
      });

      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      if (!response.body) throw new Error('No response body');

      setMessages(prev => [...prev, { role: 'assistant', content: '' }]);

      const reader  = response.body.getReader();
      const decoder = new TextDecoder();
      let buf = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buf += decoder.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop() ?? '';

        for (const line of lines) {
          if (!line.startsWith('data: ')) continue;
          let evt: Record<string, string>;
          try { evt = JSON.parse(line.slice(6)); } catch { continue; }

          if (evt.type === 'status') {
            setChatStatus(evt.status as ModelStatus);
          } else if (evt.type === 'token') {
            setChatStatus('streaming');
            setMessages(prev => {
              const updated = [...prev];
              const last = updated[updated.length - 1];
              updated[updated.length - 1] = { ...last, content: last.content + evt.content };
              return updated;
            });
          } else if (evt.type === 'done') {
            setChatStatus('idle');
          } else if (evt.type === 'error') {
            setChatError(evt.message);
            setChatStatus('error');
          }
        }
      }

      setChatStatus('idle');
    } catch (err) {
      if ((err as Error).name === 'AbortError') return;
      const msg = err instanceof Error ? err.message : 'Error desconocido';
      setChatError(msg);
      setChatStatus('error');
      setMessages(prev => {
        const last = prev[prev.length - 1];
        if (last?.role === 'assistant' && !last.content) return prev.slice(0, -1);
        return prev;
      });
    }
  }, [inputText, messages, isStreaming]);

  const onKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      submitMessage();
    }
  };

  return (
    <div className="flex flex-col" style={{ height: 'calc(100dvh - 110px)', minHeight: '420px', overscrollBehavior: 'none' }}>

      {/* Header */}
      <div
        className="flex items-center justify-between gap-4 flex-wrap pt-5 pb-3 border-b flex-shrink-0"
        style={{ borderColor: 'var(--border)' }}
      >
        <div className="min-w-[140px]">
          <h1 className="text-lg font-bold tracking-tight flex items-center gap-2" style={{ color: 'var(--tx1)' }}>
            Asistente Electoral
          </h1>
          <p className="text-[11px] mt-0.5" style={{ color: 'var(--tx3)' }}>
            Bit AI | Todos los mensajes se guardan localmente como cookies en tu navegador
          </p>
        </div>

        <div className="flex items-center gap-2">
          <StatusBadge status={chatStatus} />
          <button
            onClick={resetChat}
            title="Limpiar chat"
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-[11px] font-medium border transition-all hover:opacity-80"
            style={{
              background: 'rgba(224,72,72,0.08)',
              borderColor: 'rgba(224,72,72,0.3)',
              color: '#E04848',
            }}
          >
            <Trash2 size={12} />
            Limpiar Chat
          </button>
        </div>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-y-auto py-4 space-y-4 pr-1" style={{ WebkitOverflowScrolling: 'touch' } as React.CSSProperties}>
        {messages.map((msg, i) => (
          <MessageBubble key={i} message={msg} />
        ))}

        {chatError && (
          <div
            className="text-[12px] px-3 py-2 rounded-lg flex items-start gap-2"
            style={{ background: 'rgba(224,72,72,0.1)', color: '#E04848' }}
          >
            <AlertTriangle size={14} className="flex-shrink-0 mt-0.5" />
            {chatError}
          </div>
        )}

        <div ref={endRef} />
      </div>

      {/* Input */}
      <div className="flex-shrink-0 border-t pt-3" style={{ borderColor: 'var(--border)', paddingBottom: 'max(0.25rem, env(safe-area-inset-bottom, 0.25rem))' }}>
        <div
          className="flex gap-2 items-center rounded-xl border px-3 py-2 transition-colors"
          style={{
            background: 'var(--bg-card)',
            borderColor: isStreaming ? 'var(--border)' : '#4A90D9',
          }}
        >
          <textarea
            ref={inputRef}
            value={inputText}
            onChange={e => setInputText(e.target.value)}
            onKeyDown={onKeyDown}
            onFocus={() => {
              if (window.innerWidth >= 768) return;
              document.documentElement.style.overflow = 'hidden';
              document.body.style.overflow = 'hidden';
              setTimeout(() => window.scrollTo(0, 0), 50);
            }}
            onBlur={() => {
              if (window.innerWidth >= 768) return;
              document.documentElement.style.overflow = '';
              document.body.style.overflow = '';
            }}
            disabled={isStreaming}
            placeholder={isStreaming ? 'Esperando respuesta…' : 'Escribe tu pregunta… (Enter para enviar, Shift+Enter nueva línea)'}
            rows={1}
            className="flex-1 resize-none bg-transparent text-base md:text-[13px] outline-none"
            style={{
              color: 'var(--tx1)',
              caretColor: '#4A90D9',
              opacity: isStreaming ? 0.5 : 1,
            }}
          />
          <button
            onClick={submitMessage}
            disabled={!inputText.trim() || isStreaming}
            className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0 transition-all disabled:opacity-30 disabled:cursor-not-allowed hover:opacity-80"
            style={{ background: '#4A90D9', color: '#fff' }}
          >
            {isStreaming ? <Loader2 size={15} className="animate-spin" /> : <Send size={15} />}
          </button>
        </div>
        <p className="text-[10px] mt-1.5 text-center" style={{ color: 'var(--tx0)' }}>
          Bit AI Puede Cometer Errores · Verifica datos críticos con fuentes oficiales de la ONPE
        </p>
      </div>
      <SeoBlock>
        <h1>Chat Electoral IA Perú 2026 — Bit AI</h1>
        <p>
          Consulta a Bit AI tus preguntas sobre los resultados de las elecciones presidenciales
          Perú 2026. Análisis inteligente del conteo de votos ONPE, candidatos y tendencias
          electorales mediante inteligencia artificial.
        </p>
        <h2>¿Qué puedes preguntar al asistente electoral?</h2>
        <ul>
          <li>¿Quién va ganando las elecciones Perú 2026?</li>
          <li>Análisis de resultados por departamento</li>
          <li>Comparación entre candidatos presidenciales</li>
          <li>Predicciones basadas en actas contabilizadas</li>
        </ul>
      </SeoBlock>
    </div>
  );
}
