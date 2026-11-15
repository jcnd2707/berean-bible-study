// Run with: npm run test:unit (bundles chrome-scroll.ts with esbuild, then runs these assertions with node).
const assert = require('node:assert');
const { nextChromeScroll, INITIAL_CHROME_SCROLL } = require('../.tmp/chrome-scroll.bundle.js');

const MAX = 5000;
const run = (tops, start = INITIAL_CHROME_SCROLL) =>
  tops.reduce((s, t) => nextChromeScroll(s, t, MAX), start);

// Near the top the bar is always shown
assert.equal(run([0, 10, 20]).hidden, false);
console.log('near top ok');

// A sustained scroll down hides it; a small one doesn't
assert.equal(run([30, 45]).hidden, false);        // 45px from the top: not far enough
assert.equal(run([30, 60]).hidden, true);         // 60px
assert.equal(run([30, 60, 100, 140]).hidden, true);
console.log('hide on scroll down ok');

// A short scroll up brings it back
const hidden = run([30, 60, 100, 140, 200]);
assert.equal(hidden.hidden, true);
assert.equal(nextChromeScroll(hidden, 190, MAX).hidden, true);   // 10px up: not yet
assert.equal(nextChromeScroll(nextChromeScroll(hidden, 190, MAX), 170, MAX).hidden, false); // 30px up
console.log('show on scroll up ok');

// Direction is measured from the last reversal: a wobble doesn't flip it
assert.equal(run([30, 40, 35, 45, 40, 50]).hidden, false);   // small back-and-forth stays visible
const wobble = run([100, 160, 200, 195, 205, 200, 210]);
assert.equal(wobble.hidden, true);                          // ...and stays hidden
console.log('wobble ok');

// Returning to the top always reveals, even from hidden
assert.equal(run([30, 60, 100, 140, 200, 10]).hidden, false);
console.log('return to top ok');

// Bottom overscroll (iOS rubber-band) never changes the bar
const atBottom = nextChromeScroll(hidden, MAX, MAX);
assert.equal(atBottom.hidden, true);
assert.equal(nextChromeScroll(atBottom, MAX - 1, MAX).hidden, true);
console.log('bottom ok');

// Unchanged position is a no-op
assert.deepEqual(nextChromeScroll(hidden, hidden.lastTop, MAX), hidden);
console.log('no-op ok');
