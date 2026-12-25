// A new version is fetched in the background and shown as soon as nothing can get lost. Both apps use this file.
export function justUpdated() {
  try { const yes = !!sessionStorage.getItem('updated'); sessionStorage.removeItem('updated'); return yes; } catch { return false; }      // only the message is lost
}
export function keepFresh(idle) {
  const sw = navigator.serviceWorker;
  if (!sw) return;
  let running = !!sw.controller, waiting = 0;            // no controller yet: this is the first install, not an update
  sw.addEventListener('controllerchange', () => {
    if (!running) { running = true; return; }
    waiting ||= setInterval(() => {
      if (document.hidden || document.activeElement?.matches('input, select') || !idle()) return;
      clearInterval(waiting);
      try { sessionStorage.setItem('updated', '1'); } catch { /* only the message is lost */ }
      location.reload();
    }, 1000);
  });
  // An iPhone keeps the app open for days, so it also looks each time the app comes back.
  sw.register('sw.js').then(reg => document.addEventListener('visibilitychange', () => { if (!document.hidden) reg.update().catch(() => {}); })).catch(() => {});
}
