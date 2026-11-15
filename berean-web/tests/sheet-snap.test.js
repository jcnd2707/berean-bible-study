// Run with: npm run test:unit (bundles sheet-snap.ts with esbuild, then runs these assertions with node).
const assert = require('node:assert');
const {
  sheetHeights,
  clampSheetHeight,
  nearestLevel,
  releaseVelocity,
  resolveRelease,
  stepDown,
  stepOnTap,
  defaultLevelForTab,
} = require('../.tmp/sheet-snap.bundle.js');

// Heights: a 700px container with a 56px top bar
const H = sheetHeights(700, 56);
assert.deepEqual(H, { peek: 150, half: 350, full: 644 });
console.log('heights ok');

// Peek never gets too small, and the levels stay ordered on a short landscape screen
const short = sheetHeights(300, 56);
assert.equal(short.full, 244);
assert.ok(short.peek <= short.half && short.half <= short.full);
assert.equal(sheetHeights(900, 56).peek, 180);   // 20% once that clears the minimum
assert.equal(sheetHeights(0, 56).full, 0);       // nothing measured yet: no negative heights
console.log('short screens ok');

// Dragging is clamped to the container
assert.equal(clampSheetHeight(-30, H), 0);
assert.equal(clampSheetHeight(9999, H), H.full);
assert.equal(clampSheetHeight(200, H), 200);
console.log('clamp ok');

// Nearest level
assert.equal(nearestLevel(100, H), 'peek');
assert.equal(nearestLevel(230, H), 'peek');   // closer to 150 than 350
assert.equal(nearestLevel(260, H), 'half');
assert.equal(nearestLevel(520, H), 'full');   // closer to 644 than 350
assert.equal(nearestLevel(400, H), 'half');
console.log('nearest ok');

// Velocity: only the last ~100ms count, positive while growing
assert.equal(releaseVelocity([]), 0);
assert.equal(releaseVelocity([{ t: 0, height: 300 }]), 0);
assert.equal(releaseVelocity([{ t: 0, height: 300 }, { t: 50, height: 350 }]), 1);
assert.equal(releaseVelocity([{ t: 0, height: 300 }, { t: 50, height: 250 }]), -1);
// a long, slow drag followed by a stop is not a flick
assert.equal(
  releaseVelocity([{ t: 0, height: 100 }, { t: 400, height: 300 }, { t: 450, height: 300 }, { t: 500, height: 300 }]),
  0,
);
// the same timestamp twice can't divide by zero
assert.equal(releaseVelocity([{ t: 10, height: 100 }, { t: 10, height: 200 }]), 0);
console.log('velocity ok');

// Slow release snaps to the nearest level
assert.equal(resolveRelease(380, 0, 'half', H), 'half');
assert.equal(resolveRelease(560, 0.1, 'half', H), 'full');
assert.equal(resolveRelease(200, -0.1, 'half', H), 'peek');
// ...and closes when let go well below peek
assert.equal(resolveRelease(60, 0, 'peek', H), 'closed');
assert.equal(resolveRelease(90, 0, 'peek', H), 'peek');   // 90 >= 0.6 * 150
console.log('slow release ok');

// A flick jumps a level from where the drag started, even if the finger barely moved
assert.equal(resolveRelease(360, 0.8, 'half', H), 'full');
assert.equal(resolveRelease(150, 0.8, 'peek', H), 'half');
assert.equal(resolveRelease(640, 0.8, 'full', H), 'full');     // already at the top
assert.equal(resolveRelease(340, -0.8, 'half', H), 'peek');
assert.equal(resolveRelease(630, -0.8, 'full', H), 'half');
assert.equal(resolveRelease(140, -0.8, 'peek', H), 'closed');  // flick down from peek dismisses
// a flick that the finger already carried past the next level goes as far as the finger did
assert.equal(resolveRelease(600, 0.8, 'peek', H), 'full');
assert.equal(resolveRelease(150, -0.8, 'full', H), 'peek');
console.log('flick ok');

// Back / Escape steps down one level
assert.equal(stepDown('full'), 'half');
assert.equal(stepDown('half'), 'closed');
assert.equal(stepDown('peek'), 'closed');
console.log('step down ok');

// Tapping the handle steps up, and wraps back from full
assert.equal(stepOnTap('peek'), 'half');
assert.equal(stepOnTap('half'), 'full');
assert.equal(stepOnTap('full'), 'half');
console.log('tap ok');

// Opening levels per tool
assert.equal(defaultLevelForTab('ask'), 'full');
for (const tab of ['commentary', 'notes', 'xrefs', 'dictionary']) assert.equal(defaultLevelForTab(tab), 'half');
console.log('default levels ok');
