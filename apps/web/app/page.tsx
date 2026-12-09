'use client';

import { useEffect, useState } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';

type Health = { status: string; db: string; cache: string; commit: string | null; time: string };

export default function Home() {
  const [health, setHealth] = useState<Health | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`${API_URL}/api/health`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(setHealth)
      .catch((e: Error) => setError(e.message));
  }, []);

  return (
    <main style={{ maxWidth: 640, margin: '64px auto', padding: '0 24px' }}>
      <h1 style={{ fontSize: 28, marginBottom: 8 }}>SF Restaurant Planner</h1>
      <p style={{ color: '#555', marginTop: 0 }}>Hello-world build. The planner form comes next.</p>
      <section style={{ marginTop: 32, padding: 16, border: '1px solid #ddd', borderRadius: 8 }}>
        <h2 style={{ fontSize: 16, marginTop: 0 }}>API status</h2>
        <p style={{ fontSize: 14, color: '#555' }}>{API_URL}</p>
        {error && <p style={{ color: '#b00020' }}>Can't reach the API: {error}</p>}
        {!error && !health && <p>Checking…</p>}
        {health && (
          <ul style={{ lineHeight: 1.8, paddingLeft: 20 }}>
            <li>API: {health.status}</li>
            <li>Database: {health.db}</li>
            <li>Cache: {health.cache}</li>
            <li>Commit: {health.commit ?? 'local'}</li>
          </ul>
        )}
      </section>
    </main>
  );
}
