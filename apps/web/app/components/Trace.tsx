'use client';

import { useMemo, useState } from 'react';
import type { TraceSpan } from '@planner/shared';

/** The agent's trace: every step, model call and tool call, as a tree, updating live. */

const KIND: Record<string, string> = { step: 'S', llm: 'M', tool: 'T' };

function fmtMs(ms: number | null) {
  if (ms === null) return '';
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)}s` : `${ms}ms`;
}

function json(v: unknown) {
  if (v === undefined) return '';
  const s = typeof v === 'string' ? v : JSON.stringify(v, null, 2);
  return s.length > 6000 ? `${s.slice(0, 6000)}\n… (${s.length - 6000} more characters)` : s;
}

function SpanNode({ span, children }: { span: TraceSpan; children: Map<string, TraceSpan[]> }) {
  const [open, setOpen] = useState(false);
  const kids = children.get(span.id) ?? [];
  const model = span.modelServed ?? (span.kind === 'llm' ? span.modelRequested?.split(' → ')[0] : null);
  return (
    <div className={`span ${span.status}`}>
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="kind" title={span.kind}>{KIND[span.kind]}</span>
        <span>
          <span className="name">{span.name}</span>
          {model && <span className="model">{model}</span>}
          {span.fallbackReason && <span className="fallback">↳ {span.fallbackReason}</span>}
          {span.error && !span.fallbackReason && <span className="fallback">↳ {span.error}</span>}
        </span>
        <span className="meta">
          {span.status === 'skipped' ? 'skipped' : fmtMs(span.latencyMs)}
          {span.costUsd ? ` · $${span.costUsd.toFixed(4)}` : ''}
        </span>
      </button>
      {open && (
        <div className="detail">
          {span.kind === 'llm' && (
            <div className="hint">
              asked for {span.modelRequested ?? '?'} · served by {span.modelServed ?? '—'} · tokens {span.tokensIn ?? 0} in / {span.tokensOut ?? 0} out
            </div>
          )}
          {span.input !== undefined && (
            <>
              <div className="hint">input</div>
              <pre>{json(span.input)}</pre>
            </>
          )}
          {span.output !== undefined && (
            <>
              <div className="hint">output</div>
              <pre>{json(span.output)}</pre>
            </>
          )}
        </div>
      )}
      {kids.length > 0 && (
        <div className="children">
          {kids.map((k) => (
            <SpanNode key={k.id} span={k} children={children} />
          ))}
        </div>
      )}
    </div>
  );
}

export function Trace({ spans }: { spans: TraceSpan[] }) {
  const { roots, children, totals } = useMemo(() => {
    const sorted = [...spans].sort((a, b) => a.startedAt.localeCompare(b.startedAt));
    const children = new Map<string, TraceSpan[]>();
    const roots: TraceSpan[] = [];
    for (const s of sorted) {
      if (s.parentId) children.set(s.parentId, [...(children.get(s.parentId) ?? []), s]);
      else roots.push(s);
    }
    const llm = sorted.filter((s) => s.kind === 'llm');
    const tools = sorted.filter((s) => s.kind === 'tool' && s.name !== 'search_kb');
    const totals = {
      time: roots[0]?.latencyMs ?? null,
      cost: llm.reduce((n, s) => n + (s.costUsd ?? 0), 0),
      modelCalls: llm.length,
      webCalls: tools.length,
      fallbacks: sorted.filter((s) => s.fallbackReason).length,
    };
    return { roots, children, totals };
  }, [spans]);

  if (!spans.length) return <p className="empty">Run a plan to see each step, model call and tool call here.</p>;

  return (
    <div>
      <div className="trace-head">
        <span>time <b>{fmtMs(totals.time) || '…'}</b></span>
        <span>model calls <b>{totals.modelCalls}</b></span>
        <span>web calls <b>{totals.webCalls}</b></span>
        <span>cost <b>${totals.cost.toFixed(4)}</b></span>
        {totals.fallbacks > 0 && <span>fallbacks <b>{totals.fallbacks}</b></span>}
      </div>
      {roots.map((r) => (
        <SpanNode key={r.id} span={r} children={children} />
      ))}
      <p className="hint" style={{ marginTop: 10 }}>S step · M model call · T tool call. Click any line for its input and output.</p>
    </div>
  );
}
