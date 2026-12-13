/**
 * Turns an interlinear transliteration ("ēgapēsen", "bereShit") into a spelling an English voice
 * can read, syllable by syllable. Same approach as the dictionary's pronunciation button: an
 * English voice is on every device, and Greek or Hebrew voices mostly aren't.
 */

const VOWEL_PAIRS = ["ai", "ei", "oi", "ui", "au", "eu", "ou"];
const CONSONANT_PAIRS = ["ch", "kh", "sh", "th", "ph", "ps", "ts", "tz"];
const VOWELS = new Set(["a", "e", "i", "o", "u", "ē", "ō", ...VOWEL_PAIRS]);

// [at the end of a syllable, before a consonant in the same syllable]
const VOWEL_SOUNDS: Record<string, [string, string]> = {
  a: ["ah", "ah"],
  e: ["eh", "e"],
  ē: ["ay", "ay"],
  i: ["ee", "ee"],
  o: ["oh", "o"],
  ō: ["oh", "oh"],
  u: ["oo", "oo"],
  ai: ["eye", "eye"],
  ei: ["ay", "ay"],
  oi: ["oy", "oy"],
  ui: ["wee", "wee"],
  au: ["ow", "ow"],
  eu: ["ehoo", "ehoo"],
  ou: ["oo", "oo"],
};

function letters(run: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < run.length; ) {
    const pair = run.slice(i, i + 2);
    if (VOWEL_PAIRS.includes(pair) || CONSONANT_PAIRS.includes(pair)) {
      out.push(pair);
      i += 2;
    } else {
      // Greek γγ and γκ are said "ng" and "nk".
      out.push(pair === "gg" || pair === "gk" ? "n" : run[i]);
      i += 1;
    }
  }
  return out;
}

/** One unbroken run of letters → its syllables. A consonant goes with the vowel after it. */
function syllables(units: string[]): string[][] {
  const out: string[][] = [];
  let current: string[] = [];
  let hasVowel = false;
  units.forEach((unit, i) => {
    if (VOWELS.has(unit)) {
      if (hasVowel) {
        out.push(current);
        current = [];
      }
      hasVowel = true;
    } else if (hasVowel) {
      const next = units[i + 1];
      // Split before this consonant if a vowel follows it, after it if another consonant does.
      if (next && VOWELS.has(next)) {
        out.push(current);
        current = [];
        hasVowel = false;
      }
    }
    current.push(unit);
  });
  if (current.length) out.push(current);
  return out;
}

function say(syllable: string[]): string {
  return syllable
    .map((unit, i) => {
      const sound = VOWEL_SOUNDS[unit];
      if (sound) return sound[i === syllable.length - 1 ? 0 : 1];
      if (unit === "ch") return "kh";
      if (unit === "ph") return "f";
      return unit;
    })
    .join("");
}

export function translitToSpeech(transliteration: string): string {
  return (
    transliteration
      .normalize("NFC")
      .toLowerCase()
      // A reduced "a" (ă) is read as "a"; a middle dot only marks a syllable break.
      .replace(/ă/g, "a")
      .replace(/·/g, "")
      // Apostrophes and hyphens keep the sounds on either side apart.
      .split(/[\s'’᾽\-]+/)
      .map((run) => run.replace(/[^a-zēō]/g, ""))
      .filter(Boolean)
      .flatMap((run) => syllables(letters(run)).map(say))
      .join(" ")
  );
}
