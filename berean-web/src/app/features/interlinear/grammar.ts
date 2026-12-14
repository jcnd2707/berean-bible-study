/**
 * Spells out the grammar codes in the interlinear data: "N-DSF" → "Noun, dative singular feminine".
 *
 * The codes are STEP Bible's (tables TEGMC for Greek, TEHMC for Hebrew and Aramaic). Anything not
 * recognised is left as written rather than guessed at.
 */

const CASES: Record<string, string> = { N: "nominative", G: "genitive", D: "dative", A: "accusative", V: "vocative" };
const GREEK_NUMBERS: Record<string, string> = { S: "singular", P: "plural" };
const GREEK_GENDERS: Record<string, string> = { M: "masculine", F: "feminine", N: "neuter" };
const PERSONS: Record<string, string> = { "1": "1st person", "2": "2nd person", "3": "3rd person" };

const GREEK_PARTS: Record<string, string> = {
  N: "Noun",
  V: "Verb",
  T: "Article",
  A: "Adjective",
  P: "Personal pronoun",
  R: "Relative pronoun",
  D: "Demonstrative pronoun",
  I: "Interrogative pronoun",
  X: "Indefinite pronoun",
  F: "Reflexive pronoun",
  S: "Possessive pronoun",
  C: "Reciprocal pronoun",
  K: "Correlative pronoun",
  Q: "Correlative or interrogative pronoun",
  CONJ: "Conjunction",
  PREP: "Preposition",
  ADV: "Adverb",
  PRT: "Particle",
  COND: "Conditional particle",
  INJ: "Interjection",
};

const TENSES: Record<string, string> = {
  P: "present",
  I: "imperfect",
  F: "future",
  A: "aorist",
  R: "perfect",
  L: "pluperfect",
};
const VOICES: Record<string, string> = {
  A: "active",
  M: "middle",
  P: "passive",
  E: "middle or passive",
  D: "middle (deponent)",
  O: "passive (deponent)",
  N: "middle or passive (deponent)",
};
const MOODS: Record<string, string> = {
  I: "indicative",
  S: "subjunctive",
  O: "optative",
  M: "imperative",
  N: "infinitive",
  P: "participle",
};

/** Endings that add something after the form, e.g. N-NSM-P. */
const GREEK_EXTRAS: Record<string, string> = {
  P: "person's name",
  L: "place name",
  T: "title",
  LG: "from a place",
  PG: "from a people",
  N: "negative",
  ABB: "abbreviated",
  ATT: "Attic form",
  ARAM: "Aramaic word",
  HEB: "Hebrew word",
  S: "superlative",
};

/** [person][possessor number] case number [gender], e.g. NSM, 1GS, 3ASM, 1PASF. */
function greekForm(part: string, form: string): string | null {
  const m = /^([123])?([SP])?([NGDAV])([SP])([MFN])?$/.exec(form);
  if (!m) return null;
  const [, person, possessor, kase, number, gender] = m;
  const words = [CASES[kase], GREEK_NUMBERS[number], gender ? GREEK_GENDERS[gender] : ""];
  const agreement = words.filter(Boolean).join(" ");
  if (!person) return agreement;
  const who =
    part === "S" && possessor ? `${PERSONS[person]} ${GREEK_NUMBERS[possessor]} possessor` : PERSONS[person];
  return `${who}, ${agreement}`;
}

function greekVerb(parts: string[]): string | null {
  const [, shape, ending, ...extras] = parts;
  const m = /^(2)?([PIFARL])([AMPEDON])([ISOMNP])$/.exec(shape ?? "");
  if (!m) return null;
  const [, second, tense, voice, mood] = m;

  let text = `Verb, ${second ? "second " : ""}${TENSES[tense]} ${VOICES[voice]} ${MOODS[mood]}`;
  if (ending) {
    const finite = /^([123])([SP])$/.exec(ending);
    const agreement = finite
      ? `${PERSONS[finite[1]]} ${GREEK_NUMBERS[finite[2]]}`
      : greekForm("V", ending);
    if (!agreement) return null;
    text += `, ${agreement}`;
  }
  const notes = extras.map((x) => GREEK_EXTRAS[x]).filter(Boolean);
  return notes.length ? `${text} (${notes.join(", ")})` : text;
}

function greekCode(code: string): string | null {
  const parts = code.split("-");
  const [part, ...rest] = parts;
  const name = GREEK_PARTS[part];
  if (!name) return null;
  if (part === "V") return greekVerb(parts);

  let form = "";
  const notes: string[] = [];
  for (const [i, piece] of rest.entries()) {
    const agreement = i === 0 ? greekForm(part, piece) : null;
    if (agreement) form = agreement;
    else if (piece === "NUI") notes.push("numeral");
    else if (piece === "LI") notes.push("letter");
    else if (piece === "I") notes.push("interrogative");
    else if (piece === "C" && (part === "A" || part === "ADV")) notes.push("comparative");
    else if (GREEK_EXTRAS[piece]) notes.push(GREEK_EXTRAS[piece]);
    // Other endings (a title on an adverb, an odd mark on a noun) add nothing worth showing.
    else if (i === 0 && piece.length > 2) return null;
  }

  const text = form ? `${name}, ${form}` : name;
  return notes.length ? `${text} (${notes.join(", ")})` : text;
}

const HEBREW_GENDERS: Record<string, string> = { m: "masculine", f: "feminine", b: "common gender", c: "common gender" };
const HEBREW_NUMBERS: Record<string, string> = { s: "singular", p: "plural", d: "dual" };
const STATES: Record<string, string> = { a: "absolute", c: "construct", d: "determined" };

const HEBREW_STEMS: Record<string, string> = {
  q: "Qal",
  N: "Niphal",
  p: "Piel",
  P: "Pual",
  h: "Hiphil",
  H: "Hophal",
  t: "Hithpael",
  v: "Hishtaphel",
  D: "Nithpael",
  c: "Tiphil",
  u: "Hothpaal",
};
const ARAMAIC_STEMS: Record<string, string> = {
  q: "Peal",
  Q: "Peil",
  p: "Pael",
  h: "Haphel",
  a: "Aphel",
  e: "Shaphel",
  H: "Hophal",
  M: "Hitpaal",
  P: "Hitpeel",
  i: "Hitpeel",
  u: "Hitpael",
  v: "Ishtaphel",
};
const CONJUGATIONS: Record<string, string> = {
  p: "perfect",
  q: "consecutive perfect",
  i: "imperfect",
  w: "consecutive imperfect",
  u: "imperfect with “and”",
  v: "imperative",
  j: "jussive",
  r: "active participle",
  s: "passive participle",
  c: "infinitive",
  a: "infinitive",
};
const PARTICLES: Record<string, string> = {
  d: "Definite article",
  o: "Object marker",
  r: "Relative particle",
  c: "Conditional particle",
  n: "Negative particle",
  j: "Interjection",
  i: "Interrogative particle",
  m: "Demonstrative particle",
};
const PRONOUNS: Record<string, string> = {
  p: "Personal pronoun",
  d: "Demonstrative pronoun",
  f: "Indefinite pronoun",
  i: "Interrogative pronoun",
  r: "Relative pronoun",
};

/** Person, gender, number: "3ms" → "3rd person masculine singular". */
function hebrewPerson(text: string): string {
  const m = /^([123])([mfbc])([spd])$/.exec(text);
  return m ? `${PERSONS[m[1]]} ${HEBREW_GENDERS[m[2]]} ${HEBREW_NUMBERS[m[3]]}` : "";
}

/** Gender, number, state: "fsa" → "feminine singular absolute". */
function hebrewNominal(text: string): string {
  return [HEBREW_GENDERS[text[0]], HEBREW_NUMBERS[text[1]], STATES[text[2]]].filter(Boolean).join(" ");
}

const joined = (name: string, detail: string) => (detail ? `${name}, ${detail}` : name);

function hebrewSegment(segment: string, aramaic: boolean): string | null {
  const kind = segment[1] ?? "";
  const rest = segment.slice(2);
  switch (segment[0]) {
    case "C":
      return "Conjunction";
    case "c":
      return "Consecutive “and”";
    case "D":
      return "Adverb";
    case "R":
      return kind === "d" ? "Preposition with the article" : "Preposition";
    case "T":
      // Aramaic marks a definite noun with a suffixed article, "Ta".
      return aramaic && kind === "a" ? "Definite article" : (PARTICLES[kind] ?? null);
    case "N": {
      if (kind === "p") {
        const what = { m: "man's name", f: "woman's name", l: "place name", t: "title" }[rest];
        return joined("Proper noun", what ?? "");
      }
      const name = { c: "Noun", g: "Noun of a people", t: "Title" }[kind];
      return name ? joined(name, hebrewNominal(rest)) : null;
    }
    case "A": {
      const name = { a: "Adjective", c: "Number", o: "Ordinal number", g: "Adjective of a people" }[kind];
      return name ? joined(name, hebrewNominal(rest)) : null;
    }
    case "P": {
      const name = PRONOUNS[kind];
      return name ? joined(name, hebrewPerson(rest)) : null;
    }
    case "S": {
      if (kind === "p") return joined("Pronoun suffix", hebrewPerson(rest));
      return { d: "Directional ending", h: "Added he (ה)", n: "Added nun (ן)" }[kind] ?? null;
    }
    case "V": {
      const stem = (aramaic ? ARAMAIC_STEMS : HEBREW_STEMS)[kind];
      const form = segment[2] ?? "";
      const conjugation = CONJUGATIONS[form];
      if (!stem || !conjugation) return null;
      const tail = segment.slice(3);
      let detail: string;
      if (form === "c" || form === "a") detail = form === "c" ? "construct" : "absolute";
      else if (form === "r" || form === "s") detail = hebrewNominal(tail);
      else detail = hebrewPerson(tail);
      // For infinitives the form letter already says which kind; a longer ending describes it further.
      if (form === "c" || form === "a") return `Verb, ${stem} ${conjugation} ${detail}`;
      return joined(`Verb, ${stem} ${conjugation}`, detail);
    }
    default:
      return null;
  }
}

/** `code` as the API sends it. Parts of one written word are joined with " + ". */
export function describeGrammar(code: string, language: "greek" | "hebrew"): string {
  if (!code) return "";

  if (language === "greek")
    return code
      .split(" + ")
      .map((c) => greekCode(c) ?? c)
      .join(" + ");

  // The first letter gives the language for the whole word: H(ebrew) or A(ramaic).
  const aramaic = code[0] === "A";
  const text = code
    .slice(1)
    .split("/")
    .filter(Boolean)
    .map((s) => hebrewSegment(s, aramaic) ?? s)
    .join(" + ");
  return aramaic ? `${text} (Aramaic)` : text;
}

export type PartOfSpeech =
  | "noun"
  | "verb"
  | "adjective"
  | "pronoun"
  | "article"
  | "preposition"
  | "conjunction"
  | "adverb"
  | "particle";

const GREEK_KINDS: Record<string, PartOfSpeech> = {
  N: "noun",
  V: "verb",
  A: "adjective",
  T: "article",
  PREP: "preposition",
  CONJ: "conjunction",
  ADV: "adverb",
  PRT: "particle",
  COND: "particle",
  INJ: "particle",
};

const HEBREW_KINDS: Record<string, PartOfSpeech> = {
  N: "noun",
  V: "verb",
  A: "adjective",
  P: "pronoun",
  R: "preposition",
  C: "conjunction",
  c: "conjunction",
  D: "adverb",
  T: "particle",
};

/** What a word mainly is, for colouring its grammar code. Null when the code isn't recognised. */
export function partOfSpeech(code: string, language: "greek" | "hebrew"): PartOfSpeech | null {
  if (!code) return null;

  if (language === "greek") {
    const head = code.split(" + ")[0].split("-")[0];
    if (GREEK_KINDS[head]) return GREEK_KINDS[head];
    return GREEK_PARTS[head]?.endsWith("pronoun") ? "pronoun" : null;
  }

  // Prefixes such as "and" or "the" are not what the word is, unless there is nothing else.
  const segments = code.slice(1).split("/").filter(Boolean);
  const main = segments.find((s) => "NVAP".includes(s[0])) ?? segments.filter((s) => s[0] !== "S").at(-1);
  if (!main) return null;
  if (main.startsWith("Td")) return "article";
  return HEBREW_KINDS[main[0]] ?? null;
}
