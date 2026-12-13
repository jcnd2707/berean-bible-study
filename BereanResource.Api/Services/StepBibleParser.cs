using System.Text.RegularExpressions;
using BereanResourceApi.Models;

namespace BereanResourceApi.Services;

/// <summary>
/// Reads the STEP Bible "Translators Amalgamated" files: TAGNT (Greek) and TAHOT (Hebrew).
/// They are tab-separated, one row per word, after a long documentation preamble.
///
/// The aim is the text the King James translators worked from, so:
///   • Greek rows are kept when the word is in the Textus Receptus, and the TR reading is used
///     where it differs from the modern one.
///   • Hebrew words that only the Greek Old Testament has (type X) are dropped.
///   • Verse numbers are the KJV's.
/// </summary>
public static partial class StepBibleParser
{
    /// <summary>Raise this when a change here should rebuild the cached database.</summary>
    public const int Version = 4;

    /// <summary>
    /// STEP Bible's book codes in Bible order. Kept here because a few (Ezk, Jol, Nam) differ
    /// from the abbreviations the rest of the app uses.
    /// </summary>
    public static readonly IReadOnlyList<string> BookCodes =
        ("Gen Exo Lev Num Deu Jos Jdg Rut 1Sa 2Sa 1Ki 2Ki 1Ch 2Ch Ezr Neh Est Job Psa Pro Ecc Sng Isa Jer Lam Ezk Dan " +
         "Hos Jol Amo Oba Jon Mic Nam Hab Zep Hag Zec Mal Mat Mrk Luk Jhn Act Rom 1Co 2Co Gal Eph Php Col 1Th 2Th " +
         "1Ti 2Ti Tit Phm Heb Jas 1Pe 2Pe 1Jn 2Jn 3Jn Jud Rev").Split(' ');

    private static readonly Dictionary<string, int> BookNumbers =
        BookCodes.Select((code, i) => (code, i)).ToDictionary(b => b.code, b => b.i + 1, StringComparer.OrdinalIgnoreCase);

    // Book.Chapter.Verse, optional other numberings in brackets, #word=type
    [GeneratedRegex(@"^([1-3]?[A-Za-z]{2,3})\.(\d+)\.(\d+)([^#\t]*)#\d+=([^\t]*)\t")]
    private static partial Regex RowStart();

    [GeneratedRegex(@"\[(\d+)\.(\d+)\]")]
    private static partial Regex KjvNumbering();

    [GeneratedRegex(@"([GH])(\d+)")]
    private static partial Regex StrongsNumber();

    // "μοι (T=moi) to Me - G3427=P-1DS in: TR+Byz"; two words read "… - G3739=R-ASN + G5100=X-NSN in: …"
    [GeneratedRegex(@"^\s*(?<word>\S.*?)\s*\((?:[A-Za-z]=)?(?<translit>[^)]*)\)\s*(?<gloss>.*?)\s+-\s+(?<tags>G\d+\w*=\S+(?:\s+\+\s+G\d+\w*=\S+)*)\s+in:\s*(?<editions>[^;¦]+)")]
    private static partial Regex GreekVariant();

    // "{H7225G=רֵאשִׁית=: beginning»first:1_beginning}"
    [GeneratedRegex(@"\{H\d+\w*=(?<lemma>[^=}]*)=(?<gloss>[^}]*)\}")]
    private static partial Regex HebrewLemma();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Spaces();

    public static IEnumerable<OriginalWord> ReadGreek(IEnumerable<string> lines)
    {
        var position = new PositionCounter();
        // The variant column names no dictionary form, so take it from the word's ordinary rows.
        var lemmas = new Dictionary<string, (string Lemma, string Gloss)>();
        var waiting = new List<OriginalWord>();

        foreach (var line in lines)
        {
            if (ParseRow(line) is not var (book, chapter, verse, type, cells) || cells.Length < 7) continue;

            var numbers = Numbers(cells[3]);
            var strongs = numbers.FirstOrDefault() ?? "";
            var morphology = Morphology(cells[3]);
            var (lemma, lemmaGloss) = SplitLemma(cells[4]);
            if (numbers.Count == 1 && lemma.Length > 0) lemmas.TryAdd(strongs, (lemma, lemmaGloss));

            // Which reading did the KJV follow? An explicit "KJV" wins over the Textus Receptus.
            var variants = cells[6].Split('¦').Select(v => GreekVariant().Match(v)).Where(m => m.Success).ToList();
            var variant = Lists(cells[5], "KJV") ? null
                : variants.FirstOrDefault(v => Lists(v.Groups["editions"].Value, "KJV"))
                  ?? (Lists(cells[5], "TR") ? null : variants.FirstOrDefault(v => Lists(v.Groups["editions"].Value, "TR")));

            // "k" in the type means the word is in the KJV's Greek, even if the edition list omits it.
            if (variant is null && !Lists(cells[5], "KJV") && !Lists(cells[5], "TR")
                && !type.Contains('k', StringComparison.OrdinalIgnoreCase)) continue;

            var open = cells[1].LastIndexOf(" (", StringComparison.Ordinal);
            var original = open < 0 ? cells[1].Trim() : cells[1][..open].Trim();
            original = original.Replace("¶", ""); // paragraph mark
            var translit = open < 0 ? "" : cells[1][(open + 2)..].TrimEnd(' ', ')');
            var gloss = cells[2];

            if (variant is not null)
            {
                original = variant.Groups["word"].Value;
                translit = variant.Groups["translit"].Value;
                gloss = variant.Groups["gloss"].Value;
                numbers = Numbers(variant.Groups["tags"].Value);
                strongs = numbers[0];
                morphology = Morphology(variant.Groups["tags"].Value);
                (lemma, lemmaGloss) = ("", "");
            }

            var accepted = new List<string>(numbers);
            foreach (var i in new[] { 11, 12 })
                if (i < cells.Length) accepted.AddRange(Numbers(cells[i]));

            waiting.Add(new OriginalWord(
                book, chapter, verse, position.Next(book, chapter, verse),
                original, translit, CleanGloss(gloss), CleanGloss(cells.Length > 8 ? cells[8] : ""),
                strongs, accepted.Distinct().ToList(), morphology, lemma, lemmaGloss));
        }

        foreach (var word in waiting)
            yield return word.Lemma.Length == 0 && lemmas.TryGetValue(word.Strongs, out var found)
                ? word with { Lemma = found.Lemma, LemmaGloss = found.Gloss }
                : word;
    }

    public static IEnumerable<OriginalWord> ReadHebrew(IEnumerable<string> lines)
    {
        var position = new PositionCounter();

        foreach (var line in lines)
        {
            if (ParseRow(line) is not var (book, chapter, verse, type, cells) || cells.Length < 6) continue;
            if (type.StartsWith('X')) continue;

            var original = CleanHebrew(cells[1]);
            if (original.Length == 0) continue;

            // H9000 and up are STEP's own codes for prefixes, suffixes and punctuation.
            var numbers = new List<string>();
            foreach (var i in new[] { 4, 8, 9 })
                if (i < cells.Length) numbers.AddRange(Numbers(cells[i]).Where(n => int.Parse(n[1..]) < 9000));

            // The braces mark the main word among its prefixes and suffixes.
            var brace = cells[4].IndexOf('{');
            var root = brace < 0 ? null : Numbers(cells[4][brace..]).FirstOrDefault();
            var strongs = root ?? numbers.FirstOrDefault() ?? "";

            var lemma = cells.Length > 11 ? HebrewLemma().Match(cells[11]) : Match.Empty;

            yield return new OriginalWord(
                book, chapter, verse, position.Next(book, chapter, verse),
                original,
                cells[2].Replace("/", "").Replace(".", "").Trim(),
                CleanGloss(cells[3].Replace("/", " ")), "",
                strongs, numbers.Distinct().ToList(), cells[5].Trim(),
                lemma.Success ? lemma.Groups["lemma"].Value : "",
                lemma.Success ? CleanLemmaGloss(lemma.Groups["gloss"].Value) : "");
        }
    }

    /// <summary>"H0430G" → "H430": zero padding and STEP's sense letter removed.</summary>
    public static string Normalise(string number)
    {
        var m = StrongsNumber().Match(number.ToUpperInvariant());
        return m.Success ? $"{m.Groups[1].Value}{int.Parse(m.Groups[2].Value)}" : "";
    }

    private static bool Lists(string editions, string edition) =>
        editions.Split('+', StringSplitOptions.TrimEntries).Contains(edition);

    // "G2532=CONJ + G1565=D-NSM" → "CONJ + D-NSM"
    private static string Morphology(string tags) => string.Join(" + ",
        tags.Split('+', StringSplitOptions.TrimEntries).Select(t => t[(t.IndexOf('=') + 1)..]));

    private static List<string> Numbers(string cell) =>
        StrongsNumber().Matches(cell).Select(m => Normalise(m.Value)).ToList();

    private static (int Book, int Chapter, int Verse, string Type, string[] Cells)? ParseRow(string line)
    {
        var m = RowStart().Match(line);
        if (!m.Success || !BookNumbers.TryGetValue(m.Groups[1].Value, out var book)) return null;

        var kjv = KjvNumbering().Match(m.Groups[4].Value);
        var chapter = int.Parse((kjv.Success ? kjv.Groups[1] : m.Groups[2]).Value);
        var verse = int.Parse((kjv.Success ? kjv.Groups[2] : m.Groups[3]).Value);
        return (book, chapter, verse, m.Groups[5].Value, line.Split('\t'));
    }

    private static (string Lemma, string Gloss) SplitLemma(string cell)
    {
        var parts = cell.Split(" + ").Select(p => p.Split('=', 2)).ToList();
        return (string.Join(" + ", parts.Select(p => p[0].Trim())),
                string.Join(" + ", parts.Where(p => p.Length > 1).Select(p => p[1].Trim())));
    }

    private static string CleanGloss(string gloss) =>
        Spaces().Replace(gloss.Replace("<", "").Replace(">", "").Replace("[", "").Replace("]", ""), " ").Trim();

    // "/" separates a word from its prefixes; "\" sets off punctuation and paragraph marks.
    private static string CleanHebrew(string cell) =>
        string.Concat(cell.Replace("/", "").Split('\\').Where(p => p.Trim() is not ("" or "פ" or "ס"))).Trim();

    // STEP writes a word's senses as ": animal»soul:5_animal", where the word in general is "soul",
    // and names and titles as "God»LORD@Gen.1.1", where the word itself is "God".
    private static string CleanLemmaGloss(string gloss)
    {
        var arrow = gloss.IndexOf('»');
        if (arrow >= 0)
            gloss = gloss.Contains('@') ? gloss[..arrow] : gloss[(arrow + 1)..].Split(':')[0];
        return CleanGloss(gloss.Split('@')[0].TrimStart(':').Replace('_', ' '));
    }

    private sealed class PositionCounter
    {
        private readonly Dictionary<(int, int, int), int> _counts = [];

        public int Next(int book, int chapter, int verse) =>
            _counts[(book, chapter, verse)] = _counts.GetValueOrDefault((book, chapter, verse)) + 1;
    }
}
