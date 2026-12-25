// The button in the expense app that opens the shared market fund.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FUND, fundLink, readInvite } from '../app/fund-link.js';
import { emptyState, makeBackup } from '../app/core.js';
import { keyFrom } from '../quy/app/fund.js';

const KEY = 'a1'.repeat(16);
test('both apps read the same invitations', () => {
  for (const t of [fundLink(KEY), `Vào Quỹ đi chợ chung nè:\n${fundLink(KEY)} `, `${fundLink(KEY)}#di-cho`]) { assert.equal(readInvite(t), KEY, t); assert.equal(keyFrom(t), KEY, t); }
  for (const t of ['', 'abc', FUND, `${FUND}/?quy=abc`, `${fundLink(KEY)}ff`]) { assert.equal(readInvite(t), '', t); assert.equal(keyFrom(t), '', t); }
});
test('the link of another service is not taken for an invitation', () => {
  for (const t of [`https://example.com/?quy=${KEY}`, `${FUND}.example.com/?quy=${KEY}`]) assert.equal(readInvite(t), '', t);
});
test('a new book has no fund, and a backup does not give the link away', () => {
  assert.equal(emptyState().fundKey, ''); assert.doesNotMatch(makeBackup({ ...emptyState(), fundKey: KEY }), /fundKey|a1a1/);
});
