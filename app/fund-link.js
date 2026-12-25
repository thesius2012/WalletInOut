// The way to the shared market fund, an app of its own in quy/. Only its link is kept here, nothing of its money.
export const FUND = 'https://quy-di-cho.chi-tieu-hop-thu.workers.dev';
export const fundLink = key => `${FUND}/?quy=${key}`;
export function readInvite(text) {
  const [, rest] = text.split(`${FUND}/?quy=`);
  return rest?.match(/^[0-9a-f]{32}(?!\w)/)?.[0] ?? '';
}
