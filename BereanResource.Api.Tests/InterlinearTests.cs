using System.Net;
using System.Net.Http.Json;
using BereanResourceApi.Models;
using BereanResourceApi.Services;
using Xunit;

namespace BereanResource.Api.Tests;

public class StepBibleParserTests
{
    private static string Fixture(string name) => Path.Combine(
        SamplesApiFactory.FindRepoRoot(), "BereanResource.Api.Tests", "Fixtures", "Interlinear", name);

    private static List<OriginalWord> Greek() =>
        StepBibleParser.ReadGreek(File.ReadLines(Fixture("TAGNT-fixture.txt"))).ToList();

    private static List<OriginalWord> Hebrew() =>
        StepBibleParser.ReadHebrew(File.ReadLines(Fixture("TAHOT-fixture.txt"))).ToList();

    [Fact]
    public void AllSixtySixBookCodes_Resolve()
    {
        var lines = StepBibleParser.BookCodes.Select(code =>
            $"{code}.1.1#01=NKO\tλόγος (logos)\tword\tG3056=N-NSM\tλόγος=word\tNA28+TR\t");

        Assert.Equal(Enumerable.Range(1, 66), StepBibleParser.ReadGreek(lines).Select(w => w.Book));
    }

    [Theory]
    [InlineData("G0746", "G746")]
    [InlineData("H0430G", "H430")]
    [InlineData("g26", "G26")]
    public void Normalise_DropsPaddingAndSenseLetters(string written, string expected) =>
        Assert.Equal(expected, StepBibleParser.Normalise(written));

    [Fact]
    public void Greek_ReadsAWord()
    {
        var first = Greek().First(w => w is { Book: 43, Chapter: 1, Verse: 1 });

        Assert.Equal("Ἐν", first.Original);
        Assert.Equal("En", first.Transliteration);
        Assert.Equal("G1722", first.Strongs);
        Assert.Equal("PREP", first.Morphology);
        Assert.Equal("ἐν", first.Lemma);
    }

    [Fact]
    public void Greek_UsesTheKjvVerseNumber() =>
        Assert.Contains(Greek(), w => w is { Book: 40, Chapter: 17, Verse: 14 });

    [Fact]
    public void Greek_UsesTheReadingTheKjvFollowed()
    {
        var verse = Greek().Where(w => w is { Book: 44, Chapter: 1, Verse: 8 }).ToList();

        // The modern text reads μου (G3165) here; the KJV's Greek reads μοι (G3427).
        Assert.Contains(verse, w => w is { Original: "μοι", Strongs: "G3427" });
        Assert.DoesNotContain(verse, w => w.Original == "μου");
    }

    [Fact]
    public void Greek_DropsWordsTheKjvDidNotHave_AndReadsATwoWordVariant()
    {
        var verse = Greek().Where(w => w is { Book: 47, Chapter: 3, Verse: 14 }).ToList();

        var only = Assert.Single(verse);   // ἡμέρας (type "no") is gone
        Assert.Equal("ὅ τι", only.Original);
        Assert.Equal(["G3739", "G5100"], only.Numbers.Take(2));
        Assert.Equal("R-ASN + X-NSN", only.Morphology);
    }

    [Fact]
    public void Hebrew_ReadsAWord_WithoutPrefixSeparators()
    {
        var first = Hebrew().First(w => w is { Book: 1, Chapter: 1, Verse: 1 });

        Assert.DoesNotContain('/', first.Original);
        Assert.Equal("H7225", first.Strongs);
        // Hebrew vowel marks can be typed in either order.
        Assert.Equal("רֵאשִׁית".Normalize(), first.Lemma.Normalize());
        Assert.Equal("first", first.LemmaGloss);
    }

    [Fact]
    public void Hebrew_NamesAndTitlesKeepTheirOwnGloss() =>
        Assert.Contains(Hebrew(), w => w is { Strongs: "H430", LemmaGloss: "God" });

    [Fact]
    public void Hebrew_DropsSeptuagintAdditions_AndKeepsPsalmTitlesAsVerseZero()
    {
        var words = Hebrew();

        Assert.Single(words, w => w is { Book: 1, Chapter: 4, Verse: 8 });
        Assert.Equal(2, words.Count(w => w is { Book: 19, Chapter: 3, Verse: 0 }));
        Assert.Contains(words, w => w.Book == 26);   // STEP writes Ezekiel as "Ezk"
    }
}

public class InterlinearAlignerTests
{
    private static OriginalWord Word(int position, string strongs, string morphology = "", params string[] also) =>
        new(1, 1, 1, position, $"w{position}", "", "", "", strongs, [strongs, .. also], morphology, "", "");

    private static IEnumerable<(string, int?)> Shape(IEnumerable<InterlinearWord> words) =>
        words.Select(w => (w.English, w.Position));

    [Fact]
    public void KeepsEnglishOrder_AndPunctuationWithTheWordBeforeIt()
    {
        var words = InterlinearAligner.Align(
            "God<WH430> created<WH1254>, then<WH1>.",
            [Word(1, "H1254"), Word(2, "H430"), Word(3, "H1")]);

        Assert.Equal([("God", 2), ("created,", 1), ("then.", 3)], Shape(words));
    }

    [Fact]
    public void PhraseWithTwoTags_AndAnUntranslatedMarker()
    {
        var words = InterlinearAligner.Align(
            "<WG1161x>In<WG1722> those<WG1565><WG3588> days<WG2250><xWG2250>",
            [Word(1, "G1722"), Word(2, "G1161"), Word(3, "G3588"), Word(4, "G2250"), Word(5, "G1565")]);

        Assert.Equal([("", 2), ("In", 1), ("those", 5), ("", 3), ("days", 4)], Shape(words));
    }

    [Fact]
    public void OneTagCanStandForTwoWords()
    {
        var words = InterlinearAligner.Align("in no wise<WG3364>", [Word(1, "G3756"), Word(2, "G3361")]);

        Assert.Equal([("in no wise", 1), ("", 2)], Shape(words));
        Assert.Equal("G3364", words[0].Strongs);
    }

    [Fact]
    public void WordWithNoEnglish_SitsBesideItsNeighbour_AnArticleBeforeTheNextOne()
    {
        var words = InterlinearAligner.Align(
            "with<WG4314> God<WG2316>",
            [Word(1, "G4314"), Word(2, "G3588", "T-ASM"), Word(3, "G2316")]);

        Assert.Equal([("with", 1), ("", 2), ("God", 3)], Shape(words));
    }

    [Fact]
    public void UnmatchedAndUntaggedEnglish_IsStillShown()
    {
        var words = InterlinearAligner.Align("Then<WG999> it was so", [Word(1, "G1")]);

        Assert.Equal(["Then", "it was so", ""], words.Select(w => w.English));
        Assert.Equal("G999", words[0].Strongs);
        Assert.Null(words[0].Position);
        Assert.Null(words[1].Strongs);
    }
}

public class InterlinearApiTests
{
    private static SamplesApiFactory WithData() => new()
    {
        InterlinearFolder = Path.Combine(
            SamplesApiFactory.FindRepoRoot(), "BereanResource.Api.Tests", "Fixtures", "Interlinear"),
    };

    [Fact]
    public async Task John_1_1_ReadsInKjvOrder()
    {
        using var factory = WithData();
        var chapter = await factory.CreateClient()
            .GetFromJsonAsync<InterlinearChapter>("/api/interlinear/Jhn/1/1", SamplesApiFactory.Json);

        Assert.Equal("greek", chapter!.Language);
        Assert.Contains("STEPBible.org", chapter.Attribution);
        var words = Assert.Single(chapter.Verses).Words;
        Assert.Equal(17, words.Count);
        Assert.Equal("In", words[0].English);
        Assert.Equal(("God.", "θεὸς"), (words[^1].English, words[^1].Original));
        Assert.Equal(Enumerable.Range(1, 17), words.Select(w => w.Position!.Value).Order());
    }

    [Fact]
    public async Task Genesis_1_1_PutsGodBeforeCreated()
    {
        using var factory = WithData();
        var json = await factory.CreateClient().GetStringAsync("/api/interlinear/Gen/1/1");

        Assert.Contains("\"lemmaGloss\"", json);   // camelCase, as the web client expects
        var chapter = System.Text.Json.JsonSerializer.Deserialize<InterlinearChapter>(json, SamplesApiFactory.Json)!;
        var english = chapter.Verses[0].Words.Select(w => w.English).ToList();
        Assert.True(english.IndexOf("God") < english.IndexOf("created"));
    }

    [Theory]
    [InlineData("/api/interlinear/Jhn/3", HttpStatusCode.NotFound)]      // not in the data files
    [InlineData("/api/interlinear/Nope/1", HttpStatusCode.BadRequest)]
    public async Task PassagesWithoutData_AreRefused(string url, HttpStatusCode expected)
    {
        using var factory = WithData();
        Assert.Equal(expected, (await factory.CreateClient().GetAsync(url)).StatusCode);
    }

    [Fact]
    public async Task WithoutDataFiles_Returns404()
    {
        using var factory = new SamplesApiFactory();
        var response = await factory.CreateClient().GetAsync("/api/interlinear/Jhn/1");

        Assert.Equal(HttpStatusCode.NotFound, response.StatusCode);
    }
}
