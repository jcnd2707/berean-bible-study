// Run with: npm run test:unit (bundles translit-speech.ts with esbuild, then runs these assertions with node).
const assert = require('node:assert');
const { translitToSpeech } = require('../.tmp/translit-speech.bundle.js');

const says = (from, to) => assert.equal(translitToSpeech(from), to, from);

// Greek
says('logos', 'loh gos');
says('archē', 'ahr khay');
says('En', 'en');
says('ēn', 'ayn');
says('ēgapēsen', 'ay gah pay sen');
says('theon', 'theh on');
says('angelos', 'ahn geh los');
says("hi'ereis", 'hee eh rays');
says('all᾽', 'ahll');

// Hebrew: capitals mark stress and are only lower-cased; apostrophes keep sounds apart
says('bereShit', 'beh reh sheet');
says("'EloHim", 'eh loh heem');
says("baRa'", 'bah rah');
says("vayo'mer", 'vah yoh mer');
says("'al-", 'ahl');
says('hashaMayim', 'hah shah mah yeem');
says('hă-', 'hah');
says('ve·ya·si·ru', 'veh yah see roo');

says('', '');

console.log('translit-speech: all assertions passed');
