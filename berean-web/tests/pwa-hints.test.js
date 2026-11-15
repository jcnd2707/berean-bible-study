// Run with: npm run test:unit (bundles pwa-hints.ts with esbuild, then runs these assertions with node).
const assert = require('node:assert');
const {
  THEME_COLOR,
  themeColorFor,
  installPlatform,
  shouldShowInstallHint,
  installHintText,
} = require('../.tmp/pwa-hints.bundle.js');

// Theme colour follows the reader theme on the phone shell, and is fixed on desktop
assert.equal(themeColorFor('phone', 'light'), THEME_COLOR.phoneLight);
assert.equal(themeColorFor('phone', 'dark'), THEME_COLOR.phoneDark);
assert.equal(themeColorFor('desktop', 'light'), THEME_COLOR.desktop);
assert.equal(themeColorFor('desktop', 'dark'), THEME_COLOR.desktop);
console.log('themeColorFor ok');

// Platform sniffing
assert.equal(installPlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8) Chrome/126 Mobile Safari/537.36'), 'android');
assert.equal(installPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) Safari/604.1'), 'ios');
assert.equal(installPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', 5), 'ios'); // iPadOS
assert.equal(installPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15', 0), 'other'); // a Mac
assert.equal(installPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/126'), 'other');
console.log('installPlatform ok');

// The hint: once, on a mobile browser tab only
assert.equal(shouldShowInstallHint({ mobileShell: true, standalone: false, dismissed: false }), true);
assert.equal(shouldShowInstallHint({ mobileShell: true, standalone: true, dismissed: false }), false);
assert.equal(shouldShowInstallHint({ mobileShell: true, standalone: false, dismissed: true }), false);
assert.equal(shouldShowInstallHint({ mobileShell: false, standalone: false, dismissed: false }), false);
console.log('shouldShowInstallHint ok');

// The wording: HTTPS first, then a native prompt, then per-platform steps
assert.match(installHintText(false, 'android', true), /HTTPS/);
assert.match(installHintText(true, 'android', true), /^Install Berean/);
assert.match(installHintText(true, 'ios', false), /Share/);
assert.match(installHintText(true, 'android', false), /Install app/);
assert.match(installHintText(true, 'other', false), /Add to Home Screen/);
console.log('installHintText ok');
