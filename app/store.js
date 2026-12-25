// Keeps the book in the phone's storage. A change counts only once it is written.
import { emptyState } from './core.js';

export const KEY = 'chitieu:v1';

export function createStore(storage) {
  let damaged = false;
  function read() {
    const raw = storage.getItem(KEY);
    if (raw === null) return emptyState();
    try {
      const saved = JSON.parse(raw);
      if (!Array.isArray(saved.expenses) || !Array.isArray(saved.categories)) throw new Error('wrong shape');
      return { ...emptyState(), ...saved };
    } catch {
      const names = Array.from({ length: storage.length ?? 0 }, (_, i) => storage.key(i));
      if (!names.some(k => k.startsWith('chitieu:hong:') && storage.getItem(k) === raw)) storage.setItem('chitieu:hong:' + Date.now(), raw);      // set aside once, so the next write loses nothing
      damaged = true;
      return emptyState();
    }
  }
  let state = read();
  return {
    get: () => state,
    get damaged() { return damaged; },
    reload() { state = read(); },
    update(change) {
      const next = change(damaged ? state : read());           // read again: another tab may have written
      storage.setItem(KEY, JSON.stringify(next));
      damaged = false;
      state = next;
    },
  };
}
