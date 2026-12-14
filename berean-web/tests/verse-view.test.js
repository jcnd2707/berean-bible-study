// Run with: npm run test:unit (bundles verse-view.ts with esbuild, then runs these assertions with node).
const assert = require('node:assert');
const { englishLine, originalLine, lookupText } = require('../.tmp/verse-view.bundle.js');

const word = (english, position, original) => ({ english, position, original });

// English reads in the order given; the original goes back to its own order
const words = [word('In', 1, 'a'), word('God', 3, 'c'), word('', 4, 'd'), word('created', 2, 'b'), word('indeed', null, '')];
assert.equal(englishLine(words), 'In God created indeed');
assert.equal(originalLine(words), 'a b c d');

// no space after a maqaf
assert.equal(originalLine([word('x', 1, 'עַל־'), word('y', 2, 'פְּנֵי')]), 'עַל־פְּנֵי');

// punctuation is dropped for the dictionary; a word with no English falls back to its gloss
assert.equal(lookupText({ english: 'God.', gloss: 'God', original: 'x' }), 'God');
assert.equal(lookupText({ english: '', gloss: 'the', original: 'x' }), 'the');

console.log('verse-view: all assertions passed');
