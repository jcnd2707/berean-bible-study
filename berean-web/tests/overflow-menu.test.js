// Run with: npm run test:unit (bundles overflow-menu.ts with esbuild, then runs these assertions with node).
const assert = require('node:assert');
const { OVERFLOW_ACTIONS, TOOLBAR_ON_MOBILE, progressSuffix } = require('../.tmp/overflow-menu.bundle.js');

// Every toolbar button is reachable on mobile (MOBILE_READING_FIRST_PLAN.md Phase 5 acceptance)
const ids = OVERFLOW_ACTIONS.map((a) => a.id);
assert.equal(new Set(ids).size, ids.length, 'action ids are unique');
for (const { toolbar, mobile } of TOOLBAR_ON_MOBILE) {
  const known =
    ids.includes(mobile) || mobile.startsWith('setting:') || mobile === 'topbar' || mobile === 'chapter-buttons';
  assert.ok(known, `${toolbar} maps to something that exists (${mobile})`);
}
for (const required of ['search', 'compare', 'progress', 'sessions', 'notes', 'books']) {
  assert.ok(ids.includes(required), `${required} is in the overflow sheet`);
  assert.ok(TOOLBAR_ON_MOBILE.some((t) => t.mobile === required), `${required} replaces a toolbar button`);
}
console.log('toolbar coverage ok');

// Progress label
assert.equal(progressSuffix(0, 0), '');
assert.equal(progressSuffix(1189, 0), ' · 0%');
assert.equal(progressSuffix(1189, 42), ' · 42%');
console.log('progressSuffix ok');
