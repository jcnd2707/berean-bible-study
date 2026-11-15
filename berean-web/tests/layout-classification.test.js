// Run with: npm run test:unit (bundles layout-classification.ts with esbuild, then runs these assertions with node).
const assert = require('node:assert');
const { classifyLayout, pickShell, dockSheet } = require('../.tmp/layout-classification.bundle.js');

// Measured devices (MOBILE_PLAN.md §1)
assert.equal(classifyLayout(411, 789), 'phone');   // phone portrait
assert.equal(classifyLayout(789, 411), 'phone');   // phone landscape — same short side
assert.equal(classifyLayout(533, 752), 'tablet');  // tablet portrait
assert.equal(classifyLayout(752, 533), 'tablet');  // tablet landscape — same short side
console.log('measured devices ok');

// Boundaries
assert.equal(classifyLayout(479, 900), 'phone');
assert.equal(classifyLayout(480, 900), 'tablet');
assert.equal(classifyLayout(1199, 900), 'tablet');
assert.equal(classifyLayout(1200, 900), 'desktop');
console.log('boundaries ok');

// Desktop wins on width regardless of a short window
assert.equal(classifyLayout(1400, 300), 'desktop');
// A square-ish small window is tablet, not phone, once above the short-side cut
assert.equal(classifyLayout(700, 700), 'tablet');
console.log('edge cases ok');

// Shell picking (MOBILE_READING_FIRST_PLAN.md Phases 1 and 4): one mobile shell for every non-desktop viewport
assert.equal(pickShell('desktop'), 'desktop');
assert.equal(pickShell('phone'), 'phone');
assert.equal(pickShell('tablet'), 'phone');
console.log('pickShell ok');

// Docked study column (Phase 4): landscape tablet with the opt-in, nothing else
assert.equal(dockSheet('tablet', 'landscape', true), true);
assert.equal(dockSheet('tablet', 'landscape', false), false);  // opt-in only
assert.equal(dockSheet('tablet', 'portrait', true), false);    // rotating collapses it to a bottom sheet
assert.equal(dockSheet('phone', 'landscape', true), false);    // pref never affects phone
assert.equal(dockSheet('desktop', 'landscape', true), false);  // nor desktop
console.log('dockSheet ok');
