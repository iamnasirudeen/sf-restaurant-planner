'use client';

import type { Evidence, Recommendation } from '@planner/shared';

const STATUS_LABEL: Record<string, string> = { verified: 'Verified', likely: 'Likely', unverified: "Couldn't check", violated: 'Not met' };

function host(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'source';
  }
}

export function Results({ result }: { result: Recommendation }) {
  const evidence = new Map<string, Evidence>(result.evidence.map((e) => [e.id, e]));

  return (
    <div>
      <p className="summary">{result.summary}</p>
      {result.relaxationSuggestion && <p className="caveat">{result.relaxationSuggestion}</p>}

      {result.picks.map((p, i) => (
        <article className="pick" key={`${p.name}-${i}`}>
          <h3>
            {i + 1}. {p.name}
          </h3>
          <p className="where">
            {[p.neighborhood, p.address].filter(Boolean).join(' · ')}
            {p.phone && (
              <>
                {' · '}
                <a href={`tel:${p.phone}`}>{p.phone}</a>
              </>
            )}
            {p.website && (
              <>
                {' · '}
                <a href={p.website} target="_blank" rel="noreferrer">
                  website
                </a>
              </>
            )}
          </p>
          <p className="why">{p.whyItFits}</p>

          <ul className="checks">
            {p.checks.map((c) => (
              <li key={c.constraint}>
                <span className={`badge ${c.status}`}>{STATUS_LABEL[c.status]}</span>
                <span>
                  {c.constraint}
                  {c.note && <span className="note"> — {c.note}</span>}
                  {c.evidenceIds
                    .map((id) => evidence.get(id))
                    .filter((e): e is Evidence => !!e)
                    .map((e) => (
                      <a key={e.id} className="src" href={e.sourceUrl} target="_blank" rel="noreferrer" title={e.quote ?? e.claim}>
                        [{e.sourceType === 'web' ? 'web' : 'KB'}: {host(e.sourceUrl)}]
                      </a>
                    ))}
                </span>
              </li>
            ))}
          </ul>

          {p.couldNotVerify.length > 0 && (
            <div className="gaps">
              <strong>Couldn&apos;t verify</strong>
              <ul>
                {p.couldNotVerify.map((g) => <li key={g}>{g}</li>)}
              </ul>
              {p.callAhead && <div style={{ marginTop: 6 }}>{p.callAhead}</div>}
            </div>
          )}
        </article>
      ))}

      {result.caveats.map((c) => (
        <p className="caveat" key={c}>
          {c}
        </p>
      ))}

      {result.noGoodMatch && result.evidence.length > 0 && (
        <div className="gaps">
          <strong>Sources for the alternatives above</strong>
          <ul>
            {result.evidence.map((e) => (
              <li key={e.id}>
                {e.restaurantName}: {e.claim}{' '}
                <a className="src" href={e.sourceUrl} target="_blank" rel="noreferrer" title={e.quote ?? e.claim}>
                  [{e.sourceType === 'web' ? 'web' : 'KB'}: {host(e.sourceUrl)}]
                </a>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
