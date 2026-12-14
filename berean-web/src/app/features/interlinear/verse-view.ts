/** Builds the two lines shown above the word rows. */

export interface InterlinearWord {
  english: string;
  position: number | null;
  original: string;
  transliteration: string;
  gloss: string;
  glossEs: string;
  strongs: string | null;
  morphology: string;
  lemma: string;
  lemmaGloss: string;
}

/** What to hand the dictionary along with a Strong's number. */
export function lookupText(word: InterlinearWord): string {
  return word.english.replace(/[^a-zA-Z' -]/g, "").trim() || word.gloss || word.original;
}

export function englishLine(words: readonly InterlinearWord[]): string {
  return words
    .map((w) => w.english)
    .filter(Boolean)
    .join(" ");
}

/** The words back in the order the Greek or Hebrew has them. */
export function originalLine(words: readonly InterlinearWord[]): string {
  return (
    words
      .filter((w) => w.position !== null && w.original)
      .sort((a, b) => a.position! - b.position!)
      .map((w) => w.original)
      .join(" ")
      // A Hebrew maqaf (־) already joins a word to the next one.
      .replace(/־ /g, "־")
  );
}
