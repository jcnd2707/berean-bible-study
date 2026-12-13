using System.Text.Json;

namespace Berean.Agent.Api.Services;

public partial class StudySessionService
{
    private static readonly HttpClient StatusHttp = new() { Timeout = TimeSpan.FromSeconds(3) };

    /// <summary>
    /// The things Ask depends on, for the app's Status screen. Read-only and cheap: it never
    /// starts loading the library, and it reports no paths or addresses.
    /// </summary>
    public async Task<DependencyStatus> GetDependencyStatusAsync(CancellationToken ct = default)
    {
        var reachable = false;
        var installed = false;
        try
        {
            var tags = await StatusHttp.GetStringAsync($"{_ollamaEndpoint.TrimEnd('/')}/api/tags", ct);
            reachable = true;
            installed = HasOllamaModel(tags, _embeddingModel);
        }
        catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException)
        {
            _log.LogWarning("Status: Ollama check failed: {Message}", ex.Message);
        }

        Task<Berean.Core.Retrieval.BibleKnowledge>? load;
        lock (_knowledgeGate) load = _knowledge;

        var index = load switch
        {
            null => new IndexStatus("notLoaded", 0, 0),
            { IsCompletedSuccessfully: true } =>
                new IndexStatus("ready", load.Result.IndexedChunks, load.Result.PendingModules.Count),
            { IsCompleted: true } => new IndexStatus("failed", 0, 0),
            _ => new IndexStatus("loading", 0, 0),
        };

        return new DependencyStatus(new OllamaStatus(reachable, _embeddingModel, installed), index);
    }

    /// <summary>Whether Ollama's <c>/api/tags</c> answer lists the model, under any tag.</summary>
    public static bool HasOllamaModel(string tagsJson, string model)
    {
        using var doc = JsonDocument.Parse(tagsJson);
        if (!doc.RootElement.TryGetProperty("models", out var models)) return false;

        return models.EnumerateArray()
            .Select(m => m.TryGetProperty("name", out var n) ? n.GetString() ?? "" : "")
            .Any(name => name.Equals(model, StringComparison.OrdinalIgnoreCase)
                         || name.StartsWith(model + ":", StringComparison.OrdinalIgnoreCase));
    }
}

public record OllamaStatus(bool Reachable, string EmbeddingModel, bool ModelInstalled);

/// <param name="State"><c>notLoaded</c> (until the first question), <c>loading</c>, <c>ready</c> or <c>failed</c>.</param>
public record IndexStatus(string State, int Chunks, int PendingModules);

public record DependencyStatus(OllamaStatus Ollama, IndexStatus Index);
