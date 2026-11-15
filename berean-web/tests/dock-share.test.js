// Run with: npm run test:unit (bundles dock-share.ts with esbuild, then runs these assertions with node).
const assert = require('node:assert');
const {
  clampShare, parseShare, dragShare, dockShareKey,
  DEFAULT_DOCK_SHARE, DOCK_SHARE_MIN, DOCK_SHARE_MAX,
} = require('../.tmp/dock-share.bundle.js');

// Same keys the old tablet shell wrote, so a remembered share carries over
assert.equal(dockShareKey('landscape'), 'berean_tabletStudyShare_landscape');
assert.equal(dockShareKey('portrait'), 'berean_tabletStudyShare_portrait');
console.log('keys ok');

// Clamping
assert.equal(clampShare(0.5), 0.5);
assert.equal(clampShare(0.05), DOCK_SHARE_MIN);
assert.equal(clampShare(0.95), DOCK_SHARE_MAX);
console.log('clampShare ok');

// Reading back from storage
assert.equal(parseShare('0.35', 'landscape'), 0.35);
assert.equal(parseShare(null, 'landscape'), DEFAULT_DOCK_SHARE.landscape);
assert.equal(parseShare('garbage', 'portrait'), DEFAULT_DOCK_SHARE.portrait);
assert.equal(parseShare('', 'landscape'), DEFAULT_DOCK_SHARE.landscape);
assert.equal(parseShare('7', 'landscape'), DOCK_SHARE_MAX);        // out-of-range values are clamped, not discarded
assert.equal(parseShare('Infinity', 'landscape'), DEFAULT_DOCK_SHARE.landscape);
console.log('parseShare ok');

// Dragging the column's left edge: left grows the column, right shrinks it
const total = 1000;
assert.equal(dragShare(0.4, -100, total), 0.5);
assert.ok(Math.abs(dragShare(0.4, 100, total) - 0.3) < 1e-9);
assert.equal(dragShare(0.4, 0, total), 0.4);
console.log('dragShare direction ok');

// Bounds: the share limits, and 280px minimums on a shell wide enough to honour them
assert.equal(dragShare(0.4, -5000, 2000), DOCK_SHARE_MAX);        // 0.8 of 2000 leaves a 400px reader
assert.equal(dragShare(0.4, 5000, 2000), DOCK_SHARE_MIN);          // 0.2 of 2000 = 400px column
assert.equal(dragShare(0.4, 5000, 1000), 0.28);                    // 280px column beats the 0.2 share limit
assert.equal(dragShare(0.4, -5000, 1000), 0.72);                   // 280px reader beats the 0.8 limit
console.log('dragShare bounds ok');

// A shell too narrow for two 280px sides falls back to the plain share limits
assert.equal(dragShare(0.4, 5000, 500), DOCK_SHARE_MIN);
assert.equal(dragShare(0.4, -5000, 500), DOCK_SHARE_MAX);
assert.equal(dragShare(0.4, 10, 0), 0.4);                          // unmeasured shell: leave it alone
console.log('dragShare narrow ok');
