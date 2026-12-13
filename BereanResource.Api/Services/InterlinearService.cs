using BereanResourceApi.Mapping;
using BereanResourceApi.Models;
using Microsoft.Data.Sqlite;
using Microsoft.Extensions.Options;

namespace BereanResourceApi.Services;

/// <summary>
/// The interlinear view: the American KJV beside the Greek and Hebrew.
///
/// The original words come from the STEP Bible files in <c>&lt;library&gt;/Interlinear/</c>. They are
/// read once into a small SQLite table next to the notes database, and read again when the files
/// change. The English is matched to them as each chapter is asked for.
/// </summary>
public class InterlinearService(
    BibleService bible,
    IOptions<BereanResourcesConfig> config,
    ILogger<InterlinearService> logger)
{
    public const string TaggedModuleId = "akjvstrong";
    public const string Attribution =
        "Greek and Hebrew data: Tyndale House and STEPBible.org (STEPBible.github.io/STEPBible-Data), CC BY 4.0";

    private readonly string _dbPath = Path.Combine(
        Path.GetDirectoryName(config.Value.NotesDbPath) is { Length: > 0 } dir ? dir : AppContext.BaseDirectory,
        "interlinear.db");

    private readonly string _sourceFolder =
        Path.Combine(config.Value.RootPath, config.Value.SubFolders.Interlinear);

    private readonly object _buildLock = new();

    /// <summary>
    /// A chapter, or one verse of it. Null when there is nothing to show: the data files or the
    /// tagged Bible are missing, or the files do not cover this passage.
    /// </summary>
    /// <exception cref="ArgumentException">Unknown book name.</exception>
    public InterlinearChapter? GetChapter(string book, int chapter, int? verse = null, string language = "en")
    {
        var number = BookMapper.ToNumber(book) ?? throw new ArgumentException($"Unknown book name: '{book}'");
        if (!EnsureBuilt()) return null;

        var originals = ReadWords(number, chapter, verse);
        if (originals.Count == 0) return null;

        var english = bible.GetTaggedChapter(TaggedModuleId, number, chapter);
        if (english is null) return null;

        var verses = originals.Keys.Union(verse is null ? english.Keys : [])
            .Order()
            .Select(v => new InterlinearVerse(v, InterlinearAligner.Align(
                english.GetValueOrDefault(v, ""), originals.GetValueOrDefault(v, []))))
            .ToList();

        return new InterlinearChapter(
            BookMapper.ToName(number, language), number, chapter,
            number < 40 ? "hebrew" : "greek",
            TaggedModuleId, Attribution, verses);
    }

    // ── Reading ───────────────────────────────────────────────────────────────

    private Dictionary<int, List<OriginalWord>> ReadWords(int book, int chapter, int? verse)
    {
        using var conn = Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            SELECT Verse, Position, Original, Transliteration, Gloss, GlossEs, Strongs, Numbers, Morphology, Lemma, LemmaGloss
            FROM Words
            WHERE Book = $b AND Chapter = $c AND ($v IS NULL OR Verse = $v)
            ORDER BY Verse, Position
            """;
        cmd.Parameters.AddWithValue("$b", book);
        cmd.Parameters.AddWithValue("$c", chapter);
        cmd.Parameters.AddWithValue("$v", (object?)verse ?? DBNull.Value);

        var verses = new Dictionary<int, List<OriginalWord>>();
        using var r = cmd.ExecuteReader();
        while (r.Read())
        {
            var v = r.GetInt32(0);
            if (!verses.TryGetValue(v, out var words)) verses[v] = words = [];
            words.Add(new OriginalWord(
                book, chapter, v, r.GetInt32(1), r.GetString(2), r.GetString(3), r.GetString(4), r.GetString(5),
                r.GetString(6), r.GetString(7).Split(' ', StringSplitOptions.RemoveEmptyEntries),
                r.GetString(8), r.GetString(9), r.GetString(10)));
        }
        return verses;
    }

    // ── Building the table ────────────────────────────────────────────────────

    private List<FileInfo> SourceFiles() =>
        !Directory.Exists(_sourceFolder) ? [] : new DirectoryInfo(_sourceFolder)
            .EnumerateFiles("*.txt")
            .Where(f => f.Name.StartsWith("TAGNT", StringComparison.OrdinalIgnoreCase)
                     || f.Name.StartsWith("TAHOT", StringComparison.OrdinalIgnoreCase))
            .OrderBy(f => f.Name, StringComparer.OrdinalIgnoreCase)
            .ToList();

    /// <summary>False when no data files are installed.</summary>
    private bool EnsureBuilt()
    {
        var files = SourceFiles();
        if (files.Count == 0) return false;

        var fingerprint = string.Join("|",
            files.Select(f => $"{f.Name}:{f.Length}:{f.LastWriteTimeUtc.Ticks}")
                 .Prepend($"v{StepBibleParser.Version}"));

        lock (_buildLock)
        {
            using var conn = Open();
            Exec(conn, """
                CREATE TABLE IF NOT EXISTS Words (
                    Book INTEGER NOT NULL, Chapter INTEGER NOT NULL, Verse INTEGER NOT NULL, Position INTEGER NOT NULL,
                    Original TEXT NOT NULL, Transliteration TEXT NOT NULL, Gloss TEXT NOT NULL, GlossEs TEXT NOT NULL,
                    Strongs TEXT NOT NULL, Numbers TEXT NOT NULL, Morphology TEXT NOT NULL,
                    Lemma TEXT NOT NULL, LemmaGloss TEXT NOT NULL,
                    PRIMARY KEY (Book, Chapter, Verse, Position)) WITHOUT ROWID;
                CREATE TABLE IF NOT EXISTS Built (Id INTEGER PRIMARY KEY, Fingerprint TEXT NOT NULL);
                """);

            using (var check = conn.CreateCommand())
            {
                check.CommandText = "SELECT Fingerprint FROM Built WHERE Id = 1";
                if (check.ExecuteScalar() as string == fingerprint) return true;
            }

            logger.LogInformation("Building the interlinear table from {Count} file(s)…", files.Count);
            using var tx = conn.BeginTransaction();
            Exec(conn, "DELETE FROM Words", tx);

            using var insert = conn.CreateCommand();
            insert.Transaction = tx;
            // Ignore rather than fail if the same file was copied in twice under two names.
            insert.CommandText = """
                INSERT OR IGNORE INTO Words
                VALUES ($b,$c,$v,$p,$original,$translit,$gloss,$glossEs,$strongs,$numbers,$morph,$lemma,$lemmaGloss)
                """;
            SqliteParameter Add(string name, SqliteType type) => insert.Parameters.Add(name, type);
            var pB = Add("$b", SqliteType.Integer);
            var pC = Add("$c", SqliteType.Integer);
            var pV = Add("$v", SqliteType.Integer);
            var pP = Add("$p", SqliteType.Integer);
            var pOriginal = Add("$original", SqliteType.Text);
            var pTranslit = Add("$translit", SqliteType.Text);
            var pGloss = Add("$gloss", SqliteType.Text);
            var pGlossEs = Add("$glossEs", SqliteType.Text);
            var pStrongs = Add("$strongs", SqliteType.Text);
            var pNumbers = Add("$numbers", SqliteType.Text);
            var pMorph = Add("$morph", SqliteType.Text);
            var pLemma = Add("$lemma", SqliteType.Text);
            var pLemmaGloss = Add("$lemmaGloss", SqliteType.Text);

            var total = 0;
            foreach (var file in files)
            {
                var lines = File.ReadLines(file.FullName);
                var words = file.Name.StartsWith("TAGNT", StringComparison.OrdinalIgnoreCase)
                    ? StepBibleParser.ReadGreek(lines)
                    : StepBibleParser.ReadHebrew(lines);

                foreach (var w in words)
                {
                    pB.Value = w.Book; pC.Value = w.Chapter; pV.Value = w.Verse; pP.Value = w.Position;
                    pOriginal.Value = w.Original; pTranslit.Value = w.Transliteration;
                    pGloss.Value = w.Gloss; pGlossEs.Value = w.GlossEs;
                    pStrongs.Value = w.Strongs; pNumbers.Value = string.Join(' ', w.Numbers);
                    pMorph.Value = w.Morphology; pLemma.Value = w.Lemma; pLemmaGloss.Value = w.LemmaGloss;
                    total += insert.ExecuteNonQuery();
                }
            }

            using (var done = conn.CreateCommand())
            {
                done.Transaction = tx;
                done.CommandText = "INSERT OR REPLACE INTO Built (Id, Fingerprint) VALUES (1, $f)";
                done.Parameters.AddWithValue("$f", fingerprint);
                done.ExecuteNonQuery();
            }
            tx.Commit();
            logger.LogInformation("Interlinear table built: {Count} words", total);
            return true;
        }
    }

    private SqliteConnection Open()
    {
        var dir = Path.GetDirectoryName(_dbPath);
        if (!string.IsNullOrEmpty(dir)) Directory.CreateDirectory(dir);
        var conn = new SqliteConnection($"Data Source={_dbPath}");
        conn.Open();
        return conn;
    }

    private static void Exec(SqliteConnection conn, string sql, SqliteTransaction? tx = null)
    {
        using var cmd = conn.CreateCommand();
        cmd.Transaction = tx;
        cmd.CommandText = sql;
        cmd.ExecuteNonQuery();
    }
}
