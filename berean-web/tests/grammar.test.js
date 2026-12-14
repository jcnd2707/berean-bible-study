// Run with: npm run test:unit (bundles grammar.ts with esbuild, then runs these assertions with node).
const assert = require('node:assert');
const { describeGrammar, partOfSpeech } = require('../.tmp/grammar.bundle.js');

const greek = (code, text) => assert.equal(describeGrammar(code, 'greek'), text, code);
const hebrew = (code, text) => assert.equal(describeGrammar(code, 'hebrew'), text, code);

// Greek words that decline
greek('N-DSF', 'Noun, dative singular feminine');
greek('T-ASM', 'Article, accusative singular masculine');
greek('N-NSM-T', 'Noun, nominative singular masculine (title)');
greek('N-GSF-L', 'Noun, genitive singular feminine (place name)');
greek('A-NSM-C', 'Adjective, nominative singular masculine (comparative)');
greek('A-NUI', 'Adjective (numeral)');
greek('P-1GS', 'Personal pronoun, 1st person, genitive singular');
greek('P-GSM', 'Personal pronoun, genitive singular masculine');
greek('F-3ASM', 'Reflexive pronoun, 3rd person, accusative singular masculine');
greek('S-1PASF', 'Possessive pronoun, 1st person plural possessor, accusative singular feminine');

// Greek verbs
greek('V-IAI-3S', 'Verb, imperfect active indicative, 3rd person singular');
greek('V-2AAI-3P-ATT', 'Verb, second aorist active indicative, 3rd person plural (Attic form)');
greek('V-RPP-ASF', 'Verb, perfect passive participle, accusative singular feminine');
greek('V-PNN', 'Verb, present middle or passive (deponent) infinitive');

// words that don't decline, and two words written as one
greek('CONJ', 'Conjunction');
greek('PRT-N', 'Particle (negative)');
greek('CONJ + D-NSM', 'Conjunction + Demonstrative pronoun, nominative singular masculine');

// Hebrew: prefixes and suffixes are joined with "+"
hebrew('HNcfsa', 'Noun, feminine singular absolute');
hebrew('HR/Ncfsa', 'Preposition + Noun, feminine singular absolute');
hebrew('HRd/Ncmsa', 'Preposition with the article + Noun, masculine singular absolute');
hebrew('HTd/Ncmpa', 'Definite article + Noun, masculine plural absolute');
hebrew('HNpt', 'Proper noun, title');
hebrew('HNpm', "Proper noun, man's name");
hebrew('HVqp3ms', 'Verb, Qal perfect, 3rd person masculine singular');
hebrew('Hc/Vqw3ms', 'Consecutive “and” + Verb, Qal consecutive imperfect, 3rd person masculine singular');
hebrew('HC/Vqu3mp', 'Conjunction + Verb, Qal imperfect with “and”, 3rd person masculine plural');
hebrew('HVqcc/Sp2ms', 'Verb, Qal infinitive construct + Pronoun suffix, 2nd person masculine singular');
hebrew('HVqrmsa', 'Verb, Qal active participle, masculine singular absolute');
hebrew('HTo', 'Object marker');
hebrew('HVqp3ms//Ncmsa', 'Verb, Qal perfect, 3rd person masculine singular + Noun, masculine singular absolute');

// Aramaic
hebrew('AVqv2ms', 'Verb, Peal imperative, 2nd person masculine singular (Aramaic)');
hebrew('ANcbsd/Ta', 'Noun, common gender singular determined + Definite article (Aramaic)');

// an unknown code is shown as written, not guessed at
greek('ZZ-1', 'ZZ-1');
hebrew('HQx', 'Qx');
assert.equal(describeGrammar('', 'greek'), '');

// the part of speech that colours the badge: the word itself, not its prefixes
const pos = (code, language, expected) => assert.equal(partOfSpeech(code, language), expected, code);
pos('N-DSF', 'greek', 'noun');
pos('V-IAI-3S', 'greek', 'verb');
pos('T-ASM', 'greek', 'article');
pos('P-1GS', 'greek', 'pronoun');
pos('D-NSM', 'greek', 'pronoun');
pos('CONJ + D-NSM', 'greek', 'conjunction');
pos('PREP', 'greek', 'preposition');
pos('HR/Ncfsa', 'hebrew', 'noun');
pos('Hc/Vqw3ms', 'hebrew', 'verb');
pos('HC/To', 'hebrew', 'particle');
pos('HTd', 'hebrew', 'article');
pos('HR/Sp3ms', 'hebrew', 'preposition');
pos('ANcbsd/Ta', 'hebrew', 'noun');
pos('', 'greek', null);
pos('ZZ', 'greek', null);

console.log('grammar: all assertions passed');
