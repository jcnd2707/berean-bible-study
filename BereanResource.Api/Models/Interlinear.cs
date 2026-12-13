namespace BereanResourceApi.Models;

/// <summary>One chapter of the interlinear view: the American KJV's words beside the Greek or Hebrew.</summary>
public record InterlinearChapter(
    string Book,
    int BookNumber,
    int Chapter,
    /// <summary>"greek" or "hebrew". The few Aramaic passages count as "hebrew"; their grammar codes start with A.</summary>
    string Language,
    /// <summary>The tagged Bible module that supplies the English words and their order.</summary>
    string Translation,
    string Attribution,
    IReadOnlyList<InterlinearVerse> Verses
);

/// <summary>Words are in English reading order. Verse 0 is a Psalm title, which has no English words.</summary>
public record InterlinearVerse(int Verse, IReadOnlyList<InterlinearWord> Words);

public record InterlinearWord(
    /// <summary>The English phrase. Empty when the original word has no English of its own.</summary>
    string English,
    /// <summary>1-based place in the original verse, for rebuilding the original line. Null when no original word was matched.</summary>
    int? Position,
    string Original,
    string Transliteration,
    string Gloss,
    /// <summary>Spanish gloss. Greek only for now.</summary>
    string GlossEs,
    /// <summary>Strong's number as the English module tags it, e.g. "G2258" or "H430". Null for untagged English.</summary>
    string? Strongs,
    string Morphology,
    string Lemma,
    string LemmaGloss
);

/// <summary>One Greek or Hebrew word as read from the STEP Bible files.</summary>
public record OriginalWord(
    int Book,
    int Chapter,
    int Verse,
    int Position,
    string Original,
    string Transliteration,
    string Gloss,
    string GlossEs,
    string Strongs,
    /// <summary>Every Strong's number that may name this word, including <see cref="Strongs"/>.</summary>
    IReadOnlyList<string> Numbers,
    string Morphology,
    string Lemma,
    string LemmaGloss
);
