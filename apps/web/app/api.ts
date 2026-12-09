import type { PlanRequestInput, Recommendation, RunEvent, TraceSpan } from '@planner/shared';

export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

export interface Meta {
  neighborhoods: { name: string; tier: string; restaurants: number }[];
  cuisines: string[];
  dietary: string[];
  allergens: string[];
  styles: string[];
  budgets: string[];
}

export async function fetchMeta(): Promise<Meta> {
  const res = await fetch(`${API_URL}/api/meta`);
  if (!res.ok) throw new Error(`Couldn't load options (HTTP ${res.status})`);
  return res.json();
}

export async function startPlan(request: PlanRequestInput): Promise<string> {
  const res = await fetch(`${API_URL}/api/plans`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(request),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const issues = (body.issues as { path: string; message: string }[] | undefined)?.map((i) => `${i.path}: ${i.message}`).join('; ');
    throw new Error(issues || body.message || `HTTP ${res.status}`);
  }
  return body.runId as string;
}

/** Streams a run's spans and result. Returns a function that stops listening. */
export function watchRun(
  runId: string,
  on: { span: (s: TraceSpan) => void; result: (r: Recommendation) => void; error: (message: string) => void },
): () => void {
  const source = new EventSource(`${API_URL}/api/plans/${runId}/stream`);
  let finished = false;
  source.onmessage = (msg) => {
    const event = JSON.parse(msg.data) as RunEvent;
    if (event.type === 'span') on.span(event.span);
    else if (event.type === 'result') {
      finished = true;
      on.result(event.result);
      source.close();
    } else {
      finished = true;
      on.error(event.message);
      source.close();
    }
  };
  source.onerror = () => {
    // The server closes the stream after the result; only report a drop mid-run.
    if (!finished) on.error('Lost the connection to the planner.');
    source.close();
  };
  return () => source.close();
}
