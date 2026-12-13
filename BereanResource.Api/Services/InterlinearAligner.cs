using System.Text.RegularExpressions;
using BereanResourceApi.Models;

namespace BereanResourceApi.Services;

/// <summary>
/// Joins the tagged English of one verse to its Greek or Hebrew words by Strong's number.
///
/// The English is MySword markup: each tag trails the phrase it belongs to
/// (<c>In&lt;WG1722&gt; the beginning&lt;WG746&gt;</c>), and <c>&lt;WG1161x&gt;</c> marks an original word
/// that the translation left out. The result is in English reading order.
/// </summary>
public static partial class InterlinearAligner
{
    [GeneratedRegex(@"<xW[GH]\d+>")]
    private static partial Regex ClosingMarker();

    [GeneratedRegex(@"<W([GH])(\d+)(x?)>")]
    private static partial Regex Tag();

    [GeneratedRegex(@"<[^>]*>")]
    private static partial Regex OtherMarkup();

    [GeneratedRegex(@"^[\s,.;:!?)\]]+")]
    private static partial Regex LeadingPunctuation();

    /// <summary>
    /// Strong's numbers the English module uses where STEP Bible uses another, or two words.
    /// Each entry lists alternatives, tried in order.
    /// </summary>
    private static readonly Dictionary<string, string[][]> Aliases = new()
    {
        ["G846"] = [["G1438"]],
        ["G1492"] = [["G6063"], ["G3708"]],
        ["G1508"] = [["G1487", "G3361"]],
        ["G1526"] = [["G1510"]],
        ["G1536"] = [["G1487", "G5100"]],
        ["G2046"] = [["G4483"]],
        ["G2117"] = [["G2112"]],
        ["G2419"] = [["G2414"]],
        ["G2504"] = [["G2532", "G1473"]],
        ["G3187"] = [["G3173"]],
        ["G3363"] = [["G2443", "G3361"]],
        ["G3364"] = [["G3756", "G3361"], ["G3756"], ["G3361"]],
        ["G3387"] = [["G3361", "G5100"]],
        ["G3440"] = [["G3441"]],
        ["G3700"] = [["G3708"]],
        ["G3748"] = [["G3739", "G5100"], ["G3739"]],
        ["G4119"] = [["G4183"]],
        ["G4386"] = [["G4387"]],
        ["G4483"] = [["G2046"]],
        ["G630"] = [["G620"]],
        ["G5100"] = [["G5101"]],
        ["G5130"] = [["G3778"]],
        ["H2425"] = [["H2421"]],
        ["H3001"] = [["H954"]],
        ["H3068"] = [["H3069"]],
        ["H3169"] = [["H2396"]],
        ["H3240"] = [["H5117"]],
        ["H4714"] = [["H4713"]],
        ["H7125"] = [["H7122"]],
        ["H7433"] = [["H7418", "H1568"]],
    };

    private sealed class Phrase
    {
        public string English = "";
        public readonly List<Slot> Slots = [];
    }

    /// <summary>One tag, and the original words it was matched to.</summary>
    private sealed class Slot(string number)
    {
        public readonly string Number = number;
        public readonly List<OriginalWord> Words = [];
    }

    private sealed record Card(InterlinearWord Word, OriginalWord? Original);

    public static List<InterlinearWord> Align(string taggedText, IReadOnlyList<OriginalWord> originals)
    {
        var phrases = Split(taggedText);
        Match(phrases.SelectMany(p => p.Slots).ToList(), originals);

        var cards = new List<Card>();
        foreach (var phrase in phrases)
        {
            var english = phrase.English;
            var added = false;
            foreach (var slot in phrase.Slots)
            {
                if (slot.Words.Count == 0) continue;
                for (var i = 0; i < slot.Words.Count; i++)
                {
                    var word = slot.Words[i];
                    cards.Add(ToCard(added ? "" : english, i == 0 ? slot.Number : word.Strongs, word));
                    added = true;
                }
            }
            // Nothing matched: still show the English, with its number.
            if (!added && english.Length > 0)
                cards.Add(new Card(
                    new InterlinearWord(english, null, "", "", "", "", phrase.Slots.FirstOrDefault()?.Number, "", "", ""),
                    null));
        }

        AddUntranslated(cards, originals);
        return cards.Select(c => c.Word).ToList();
    }

    private static Card ToCard(string english, string strongs, OriginalWord w) => new(
        new InterlinearWord(english, w.Position, w.Original, w.Transliteration, w.Gloss, w.GlossEs,
            strongs, w.Morphology, w.Lemma, w.LemmaGloss),
        w);

    private static List<Phrase> Split(string taggedText)
    {
        var text = ClosingMarker().Replace(taggedText, "");
        var phrases = new List<Phrase>();
        Phrase? last = null;   // the last phrase that has English
        var pending = "";
        var from = 0;

        foreach (Match tag in Tag().Matches(text))
        {
            pending += OtherMarkup().Replace(text[from..tag.Index], "");
            from = tag.Index + tag.Length;
            var slot = new Slot($"{tag.Groups[1].Value}{int.Parse(tag.Groups[2].Value)}");

            if (tag.Groups[3].Value == "x")
            {
                var untranslated = new Phrase();
                untranslated.Slots.Add(slot);
                phrases.Add(untranslated);
            }
            else if (string.IsNullOrWhiteSpace(pending) && last is not null)
                last.Slots.Add(slot);
            else
            {
                last = AddPhrase(phrases, last, pending);
                last.Slots.Add(slot);
                pending = "";
            }
        }

        pending += OtherMarkup().Replace(text[from..], "");
        if (!string.IsNullOrWhiteSpace(pending))
        {
            // Closing punctuation belongs to the last phrase; anything else is untagged English.
            if (last is not null && !pending.Any(char.IsLetterOrDigit)) last.English += pending.Trim();
            else AddPhrase(phrases, last, pending);
        }

        return phrases;
    }

    private static Phrase AddPhrase(List<Phrase> phrases, Phrase? previous, string text)
    {
        // ", and" → the comma stays with the word before it.
        if (previous is not null && LeadingPunctuation().Match(text) is { Success: true } lead)
        {
            previous.English += lead.Value.Trim();
            text = text[lead.Length..];
        }
        var phrase = new Phrase { English = text.Trim() };
        phrases.Add(phrase);
        return phrase;
    }

    private static void Match(List<Slot> slots, IReadOnlyList<OriginalWord> originals)
    {
        var free = originals.ToList();

        List<OriginalWord> Candidates(string number)
        {
            var all = free.Where(w => w.Numbers.Contains(number)).ToList();
            var primary = all.Where(w => w.Strongs == number).ToList();
            return primary.Count > 0 ? primary : all;
        }

        void Take(Slot slot, OriginalWord word)
        {
            slot.Words.Add(word);
            free.Remove(word);
        }

        // Where in the original verse a tag probably falls, judging by its matched neighbours.
        double Expected(int index)
        {
            for (var i = index - 1; i >= 0; i--)
                if (slots[i].Words.Count > 0) return slots[i].Words[^1].Position + (index - i);
            for (var i = index + 1; i < slots.Count; i++)
                if (slots[i].Words.Count > 0) return slots[i].Words[0].Position - (i - index);
            return 1 + (double)index / slots.Count * originals.Count;
        }

        OriginalWord? Nearest(IReadOnlyList<OriginalWord> candidates, int index)
        {
            var expected = Expected(index);
            return candidates.OrderBy(w => Math.Abs(w.Position - expected)).ThenBy(w => w.Position).FirstOrDefault();
        }

        // 1. Numbers that occur as often in both: pair them in order. These anchor the rest.
        foreach (var group in slots.GroupBy(s => s.Number))
        {
            var candidates = Candidates(group.Key);
            if (candidates.Count != group.Count()) continue;
            foreach (var (slot, word) in group.Zip(candidates)) Take(slot, word);
        }

        // 2. The rest: whichever candidate sits closest to the neighbours.
        for (var i = 0; i < slots.Count; i++)
            if (slots[i].Words.Count == 0 && Nearest(Candidates(slots[i].Number), i) is { } word)
                Take(slots[i], word);

        // 3. Numbers the two sources disagree about.
        for (var i = 0; i < slots.Count; i++)
        {
            if (slots[i].Words.Count > 0 || !Aliases.TryGetValue(slots[i].Number, out var alternatives)) continue;
            foreach (var sequence in alternatives)
            {
                // One word may answer to both numbers, so it must not be picked twice.
                var found = new List<OriginalWord>();
                foreach (var n in sequence)
                    if (Nearest(Candidates(n).Except(found).ToList(), i) is { } word) found.Add(word);
                if (found.Count < sequence.Length) continue;
                foreach (var word in found.OrderBy(w => w.Position)) Take(slots[i], word);
                break;
            }
        }
    }

    /// <summary>Places each original word that has no English beside its neighbour in the original.</summary>
    private static void AddUntranslated(List<Card> cards, IReadOnlyList<OriginalWord> originals)
    {
        var used = cards.Where(c => c.Original is not null).Select(c => c.Original!.Position).ToHashSet();

        foreach (var word in originals.Where(w => !used.Contains(w.Position)).OrderBy(w => w.Position))
        {
            var card = ToCard("", word.Strongs, word);
            var before = cards.FindIndex(c => c.Original?.Position == word.Position - 1);
            // A Greek article goes with the word it introduces, not the one before it.
            var after = cards.FindIndex(c => c.Original?.Position == word.Position + 1);
            var isArticle = word.Morphology.StartsWith("T-", StringComparison.Ordinal);

            if (after >= 0 && (isArticle || before < 0)) cards.Insert(after, card);
            else if (before >= 0) cards.Insert(before + 1, card);
            else
            {
                var next = cards.FindIndex(c => c.Original?.Position > word.Position);
                cards.Insert(next < 0 ? cards.Count : next, card);
            }
        }
    }
}
