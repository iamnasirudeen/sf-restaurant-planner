'use client';

import { useState } from 'react';
import type { PlanRequestInput } from '@planner/shared';
import type { Meta } from '../api';

const DIETARY_LABELS: Record<string, string> = {
  vegetarian: 'Vegetarian', vegan: 'Vegan', pescatarian: 'Pescatarian', gluten_free: 'Gluten-free',
  dairy_free: 'Dairy-free', halal: 'Halal', kosher: 'Kosher',
};
const ALLERGEN_LABELS: Record<string, string> = {
  peanut: 'Peanut', tree_nut: 'Tree nut', shellfish: 'Shellfish', fish: 'Fish', dairy: 'Dairy',
  egg: 'Egg', soy: 'Soy', wheat: 'Wheat', sesame: 'Sesame',
};
const STYLE_LABELS: Record<string, string> = {
  casual: 'Casual', upscale: 'Upscale', lively: 'Lively', quiet: 'Quiet', outdoor_seating: 'Outdoor seating', family_friendly: 'Family-friendly',
};
const BUDGET_LABELS: Record<string, string> = { $: 'Under $20', $$: '$20–40', $$$: '$40–80', $$$$: '$80+' };

const label = (map: Record<string, string>, v: string) => map[v] ?? v.replace(/_/g, ' ');

function nextFriday(): string {
  const d = new Date();
  d.setDate(d.getDate() + (((5 - d.getDay() + 7) % 7) || 7));
  return d.toISOString().slice(0, 10);
}

interface Allergy {
  allergen: string;
  severity: 'intolerance' | 'severe';
  count: number;
}

export function PlanForm({ meta, busy, onSubmit }: { meta: Meta; busy: boolean; onSubmit: (r: PlanRequestInput) => void }) {
  const [neighborhood, setNeighborhood] = useState('');
  const [groupSize, setGroupSize] = useState(4);
  const [cuisines, setCuisines] = useState<string[]>([]);
  const [dietary, setDietary] = useState<Record<string, number>>({});
  const [allergies, setAllergies] = useState<Allergy[]>([]);
  const [budget, setBudget] = useState('$$');
  const [styles, setStyles] = useState<string[]>([]);
  const [date, setDate] = useState(nextFriday);
  const [time, setTime] = useState('19:00');
  const [notes, setNotes] = useState('');

  const toggle = (list: string[], set: (v: string[]) => void, v: string) =>
    set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const deep = meta.neighborhoods.filter((n) => n.tier === 'DEEP');
  const basic = meta.neighborhoods.filter((n) => n.tier !== 'DEEP');

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    onSubmit({
      neighborhood: neighborhood || null,
      groupSize,
      cuisines,
      dietary: Object.entries(dietary).filter(([, n]) => n > 0).map(([need, count]) => ({ need: need as never, count })),
      allergies: allergies.map((a) => ({ allergen: a.allergen as never, severity: a.severity, count: a.count })),
      budget: budget as never,
      styles: styles as never[],
      date,
      time,
      notes: notes.trim() || undefined,
    });
  };

  return (
    <form onSubmit={submit}>
      <div className="grid2">
        <div className="field">
          <label htmlFor="nh">Where</label>
          <select id="nh" value={neighborhood} onChange={(e) => setNeighborhood(e.target.value)}>
            <option value="">Anywhere in San Francisco</option>
            <optgroup label="Detailed coverage (menus, dietary info)">
              {deep.map((n) => <option key={n.name} value={n.name}>{n.name} ({n.restaurants})</option>)}
            </optgroup>
            <optgroup label="Basic coverage (checked live on the web)">
              {basic.map((n) => <option key={n.name} value={n.name}>{n.name} ({n.restaurants})</option>)}
            </optgroup>
          </select>
        </div>
        <div className="field">
          <label htmlFor="gs">How many people</label>
          <input id="gs" type="number" min={1} max={30} value={groupSize} onChange={(e) => setGroupSize(Math.max(1, Math.min(30, Number(e.target.value) || 1)))} />
        </div>
        <div className="field">
          <label htmlFor="date">Date</label>
          <input id="date" type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
        </div>
        <div className="field">
          <label htmlFor="time">Time</label>
          <input id="time" type="time" value={time} onChange={(e) => setTime(e.target.value)} required />
        </div>
      </div>

      <div className="field">
        <span className="label">Budget per person <span className="hint">(before tax and tip)</span></span>
        <div className="chips">
          {meta.budgets.map((b) => (
            <button type="button" key={b} className="chip" aria-pressed={budget === b} onClick={() => setBudget(b)}>
              {b} · {BUDGET_LABELS[b]}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span className="label">Cuisines <span className="hint">(optional)</span></span>
        <div className="chips">
          {meta.cuisines.slice(0, 24).map((c) => (
            <button type="button" key={c} className="chip" aria-pressed={cuisines.includes(c)} onClick={() => toggle(cuisines, setCuisines, c)}>
              {c.replace(/_/g, ' ')}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <span className="label">Dietary needs <span className="hint">(how many people)</span></span>
        <div className="counts">
          {meta.dietary.map((d) => (
            <label className="count" key={d}>
              {label(DIETARY_LABELS, d)}
              <input type="number" min={0} max={groupSize} value={dietary[d] ?? 0} onChange={(e) => setDietary({ ...dietary, [d]: Math.max(0, Math.min(groupSize, Number(e.target.value) || 0)) })} />
            </label>
          ))}
        </div>
      </div>

      <div className="field">
        <span className="label">Allergies</span>
        {allergies.map((a, i) => (
          <div className="row" key={i}>
            <select value={a.allergen} onChange={(e) => setAllergies(allergies.map((x, j) => (j === i ? { ...x, allergen: e.target.value } : x)))}>
              {meta.allergens.map((al) => <option key={al} value={al}>{label(ALLERGEN_LABELS, al)}</option>)}
            </select>
            <select value={a.severity} onChange={(e) => setAllergies(allergies.map((x, j) => (j === i ? { ...x, severity: e.target.value as Allergy['severity'] } : x)))}>
              <option value="severe">Severe</option>
              <option value="intolerance">Intolerance</option>
            </select>
            <input type="number" min={1} max={groupSize} value={a.count} aria-label="people" style={{ width: 62 }} onChange={(e) => setAllergies(allergies.map((x, j) => (j === i ? { ...x, count: Math.max(1, Number(e.target.value) || 1) } : x)))} />
            <button type="button" className="linkbtn" onClick={() => setAllergies(allergies.filter((_, j) => j !== i))}>Remove</button>
          </div>
        ))}
        <div>
          <button type="button" className="linkbtn" onClick={() => setAllergies([...allergies, { allergen: meta.allergens[0], severity: 'severe', count: 1 }])}>
            + Add an allergy
          </button>
        </div>
      </div>

      <div className="field">
        <span className="label">Style <span className="hint">(optional)</span></span>
        <div className="chips">
          {meta.styles.map((s) => (
            <button type="button" key={s} className="chip" aria-pressed={styles.includes(s)} onClick={() => toggle(styles, setStyles, s)}>
              {label(STYLE_LABELS, s)}
            </button>
          ))}
        </div>
      </div>

      <div className="field">
        <label htmlFor="notes">Anything else <span className="hint">(optional)</span></label>
        <textarea id="notes" maxLength={500} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. a birthday, somewhere we can talk" />
      </div>

      <button className="primary" type="submit" disabled={busy}>
        {busy ? 'Planning…' : 'Find a place'}
      </button>
    </form>
  );
}
