import {
  DataSet, RegExpMatcher, englishDataset, englishRecommendedTransformers, pattern,
} from 'obscenity';

// Keeps rider-posted text (local events) free of profanity, slurs and
// insults. The word list is the obscenity library's English set (69 words:
// profanity, sexual terms, racial and other slurs), which also catches
// disguised spellings like "sh1t", "f*ck" or "fuuuck". We add everyday
// insults it leaves out, and let through real names that contain a listed
// word (Dick's Sporting Goods). Whole-word patterns (|...|) for the insults,
// so "Moroni" or "Idiotville" aren't blocked by accident.
const INSULTS = ['idiot', 'idiots', 'moron', 'morons', 'imbecile', 'imbeciles', 'scumbag', 'scumbags', 'dumbass', 'dumbasses', 'loser', 'losers', 'trash people', 'white trash'];

const dataset = new DataSet()
  .addAll(englishDataset)
  .removePhrasesIf((phrase) => phrase.metadata?.originalWord === 'dick')
  .addPhrase((p) => p.setMetadata({ originalWord: 'dick' })
    .addPattern(pattern`|dck|`)
    .addPattern(pattern`dick`)
    .addWhitelistedTerm("dick's")
    .addWhitelistedTerm('dicks sporting')
    .addWhitelistedTerm('dickens')
    .addWhitelistedTerm('dickson')
    .addWhitelistedTerm('dickey')
    .addWhitelistedTerm('dickinson')
    .addWhitelistedTerm('benedick'));
for (const word of INSULTS) dataset.addPhrase((p) => p.setMetadata({ originalWord: word }).addPattern(pattern`|${word}|`));

const matcher = new RegExpMatcher({ ...dataset.build(), ...englishRecommendedTransformers });

export const CLEAN_MESSAGE = 'Please keep it friendly: no profanity, slurs or insults.';
export const isClean = (value) => typeof value !== 'string' || !matcher.hasMatch(value);
