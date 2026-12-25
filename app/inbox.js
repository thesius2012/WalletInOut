// Talks to the inbox that the iPhone shortcut fills. See inbox/ for the other side.
export const INBOX = 'https://chi-tieu-hop-thu.chi-tieu-hop-thu.workers.dev';                                 // address of the service; empty: the feature is off

const hex = bytes => [...bytes].map(b => b.toString(16).padStart(2, '0')).join('');
export const newKey = () => hex(crypto.getRandomValues(new Uint8Array(32)));
export async function sendAddress(key) {
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(key));
  return `${INBOX}/in/${hex(new Uint8Array(hash).slice(0, 16))}`;
}
async function call(key, method, path = '/box', body) {
  const res = await fetch(INBOX + path, { method, headers: { authorization: 'Bearer ' + key, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body && JSON.stringify(body), signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error('inbox ' + res.status);
  return res.json();
}
export const openBox = key => call(key, 'PUT');
export const closeBox = key => call(key, 'DELETE');
export const waitingItems = async key => (await call(key, 'GET')).items;
export const markDone = (key, ids) => call(key, 'POST', '/box/done', { ids });
