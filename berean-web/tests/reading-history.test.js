// Run with: npm run test:unit (bundles reading-history.ts with esbuild, then runs these assertions with node).
const assert = require('node:assert');
const {
  HISTORY_LIMIT,
  recordJump,
  backFrom,
  placeVerse,
  parseHistory,
} = require('../.tmp/reading-history.bundle.js');

const place = (book, chapter, verse = null, topVerse = null) => ({ book, chapter, verse, topVerse });

// reading John 2, a look at Matthew, then back
{
  const history = recordJump([], place('Jhn', 2, null, 14), { book: 'Mat', chapter: 5 });
  // flipping chapters in Matthew records nothing, so wherever you ended up, back is John 2
  const back = backFrom(history, { book: 'Mat', chapter: 7 });
  assert.deepEqual(back.place, place('Jhn', 2, null, 14));
  assert.deepEqual(back.rest, []);
}

// a move within the chapter is not a jump
{
  const history = recordJump([], place('Jhn', 2, 3), { book: 'Jhn', chapter: 2 });
  assert.deepEqual(history, []);
}

// several jumps unwind newest first
{
  let history = recordJump([], place('Jhn', 2), { book: 'Mat', chapter: 1 });
  history = recordJump(history, place('Mat', 1), { book: 'Rom', chapter: 8 });
  const first = backFrom(history, { book: 'Rom', chapter: 8 });
  assert.equal(first.place.book, 'Mat');
  const second = backFrom(first.rest, first.place);
  assert.equal(second.place.book, 'Jhn');
  assert.equal(backFrom(second.rest, second.place), null);
}

// back never "goes" to the chapter you're already in (you walked there by hand)
{
  const history = [place('Gen', 1), place('Jhn', 2)];
  assert.equal(backFrom(history, { book: 'Jhn', chapter: 2 }).place.book, 'Gen');
  assert.equal(backFrom([place('Jhn', 2)], { book: 'Jhn', chapter: 2 }), null);
}

// leaving the same chapter twice in a row keeps one entry, the newer one
{
  const history = recordJump([place('Jhn', 2, 1)], place('Jhn', 2, 9), { book: 'Mat', chapter: 1 });
  assert.deepEqual(history, [place('Jhn', 2, 9)]);
}

// capped, dropping the oldest
{
  let history = [];
  for (let ch = 1; ch <= HISTORY_LIMIT + 5; ch++) {
    history = recordJump(history, place('Psa', ch), { book: 'Jhn', chapter: 1 });
  }
  assert.equal(history.length, HISTORY_LIMIT);
  assert.equal(history[0].chapter, 6);
}

// which verse a place shows
{
  assert.equal(placeVerse(place('Jhn', 2, 3, 14)), 3);
  assert.equal(placeVerse(place('Jhn', 2, null, 14)), 14);
  assert.equal(placeVerse(place('Jhn', 2, null, 1)), null);
  assert.equal(placeVerse(place('Jhn', 2)), null);
}

// bad or old stored data is ignored
{
  assert.deepEqual(parseHistory(null), []);
  assert.deepEqual(parseHistory('not json'), []);
  assert.deepEqual(parseHistory('{"book":"Jhn"}'), []);
  assert.deepEqual(parseHistory(JSON.stringify([null, { book: 'Jhn' }, { book: 'Jhn', chapter: 2 }])), [
    place('Jhn', 2),
  ]);
}

console.log('reading-history: all assertions passed');
