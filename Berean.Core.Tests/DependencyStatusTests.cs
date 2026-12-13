using Berean.Agent.Api.Services;
using Xunit;

namespace Berean.Core.Tests;

public class DependencyStatusTests
{
    private const string Tags = """{"models":[{"name":"mxbai-embed-large:latest"},{"name":"llama3.1:8b"}]}""";

    [Theory]
    [InlineData("mxbai-embed-large", true)]
    [InlineData("llama3.1:8b", true)]
    [InlineData("mxbai-embed", false)]
    [InlineData("qwen2.5", false)]
    public void Finds_a_model_under_any_tag(string model, bool expected) =>
        Assert.Equal(expected, StudySessionService.HasOllamaModel(Tags, model));

    [Fact]
    public void An_answer_without_models_has_none() =>
        Assert.False(StudySessionService.HasOllamaModel("{}", "mxbai-embed-large"));
}
