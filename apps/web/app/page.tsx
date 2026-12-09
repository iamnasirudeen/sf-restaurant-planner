'use client';

import { useEffect, useRef, useState } from 'react';
import type { PlanRequestInput, Recommendation, TraceSpan } from '@planner/shared';
import { fetchMeta, Meta, startPlan, watchRun } from './api';
import { PlanForm } from './components/PlanForm';
import { Results } from './components/Results';
import { Trace } from './components/Trace';

export default function Home() {
  const [meta, setMeta] = useState<Meta | null>(null);
  const [metaError, setMetaError] = useState<string | null>(null);
  const [spans, setSpans] = useState<Map<string, TraceSpan>>(new Map());
  const [result, setResult] = useState<Recommendation | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const stop = useRef<(() => void) | null>(null);

  useEffect(() => {
    fetchMeta().then(setMeta).catch((e: Error) => setMetaError(e.message));
    return () => stop.current?.();
  }, []);

  const run = async (request: PlanRequestInput) => {
    stop.current?.();
    setSpans(new Map());
    setResult(null);
    setError(null);
    setBusy(true);
    try {
      const runId = await startPlan(request);
      stop.current = watchRun(runId, {
        span: (s) => setSpans((prev) => new Map(prev).set(s.id, s)),
        result: (r) => {
          setResult(r);
          setBusy(false);
        },
        error: (m) => {
          setError(m);
          setBusy(false);
        },
      });
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };

  return (
    <main className="shell">
      <header className="top">
        <div>
          <h1>Where should we eat?</h1>
          <p>Plans a group meal in San Francisco, and shows every step the agent took to get there.</p>
        </div>
      </header>

      <div className="layout">
        <div>
          <section className="panel">
            <h2>Your group</h2>
            {metaError && <p className="error">Can&apos;t reach the planner: {metaError}</p>}
            {!meta && !metaError && <p className="empty">Loading options…</p>}
            {meta && <PlanForm meta={meta} busy={busy} onSubmit={run} />}
          </section>

          {(busy || result || error) && (
            <section className="panel" aria-live="polite">
              <h2>Recommendation</h2>
              {error && <p className="error">{error}</p>}
              {busy && !result && !error && <p className="empty">Working on it. Follow along in the trace.</p>}
              {result && <Results result={result} />}
            </section>
          )}
        </div>

        <section className="panel" style={{ position: 'sticky', top: 16 }}>
          <h2>How the agent got there</h2>
          <Trace spans={[...spans.values()]} />
        </section>
      </div>
    </main>
  );
}
