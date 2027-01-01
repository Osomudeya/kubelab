/** Which lessons are done. Kept in this browser only. */
const KEY = 'kubelab_completed';

export function loadCompleted(validIds) {
  try { return new Set(JSON.parse(localStorage.getItem(KEY) || '[]').filter((id) => validIds.includes(id))); } catch { return new Set(); }
}

export function saveCompleted(set) {
  try { localStorage.setItem(KEY, JSON.stringify([...set])); } catch {}
}

/** What the learner did in each lesson: { [lesson]: { stopped, back } }. Playing a lesson again replaces its numbers. */
const TOTALS = 'kubelab_totals';
const readTotals = () => { try { return JSON.parse(localStorage.getItem(TOTALS)) ?? {}; } catch { return {}; } };

export function saveTotals(id, { stopped, back }) {
  try { localStorage.setItem(TOTALS, JSON.stringify({ ...readTotals(), [id]: { stopped, back } })); } catch {}
}
export const loadTotals = () => Object.values(readTotals()).reduce((sum, t) => ({ stopped: sum.stopped + t.stopped, back: sum.back + t.back }), { stopped: 0, back: 0 });
