using BereanResourceApi.Services;
using Microsoft.AspNetCore.Mvc;

namespace BereanResourceApi.Controllers;

[ApiController]
[Route("api/interlinear")]
public class InterlinearController(InterlinearService interlinear) : ControllerBase
{
    /// <summary>
    /// A chapter word by word: the American KJV beside the Greek or Hebrew.
    /// GET /api/interlinear/Jhn/1
    /// 404 when the interlinear data files are not installed. The first call after they are
    /// added or changed reads them into a table (under a minute).
    /// </summary>
    [HttpGet("{book}/{chapter:int}")]
    public IActionResult GetChapter(string book, int chapter, [FromQuery] string lang = "en") =>
        Find(book, chapter, null, lang);

    /// <summary>One verse, in the same shape as a chapter.</summary>
    [HttpGet("{book}/{chapter:int}/{verse:int}")]
    public IActionResult GetVerse(string book, int chapter, int verse, [FromQuery] string lang = "en") =>
        Find(book, chapter, verse, lang);

    private IActionResult Find(string book, int chapter, int? verse, string lang)
    {
        try
        {
            var result = interlinear.GetChapter(book, chapter, verse, lang);
            return result is null
                ? NotFound(new { error = $"No interlinear data for {book} {chapter}{(verse is null ? "" : $":{verse}")}." })
                : Ok(result);
        }
        catch (FileNotFoundException ex) { return NotFound(new { error = ex.Message }); }
        catch (ArgumentException ex) { return BadRequest(new { error = ex.Message }); }
    }
}
