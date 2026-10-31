using Berean.Core.Llm;
using Xunit;

namespace Berean.Core.Tests;

public class LlmConfigTests
{
    [Fact]
    public void BackupGroqModels_AreOffered_BesideAnotherProvider_WithoutBlanksOrDuplicates()
    {
        var config = new LlmConfig
        {
            Provider = LlmProvider.ClaudeCode,
            GroqModels = ["openai/gpt-oss-120b", " ", "OPENAI/GPT-OSS-120B"],
        };

        Assert.Equal(["openai/gpt-oss-120b"], config.BackupGroqModels);
    }

    [Fact]
    public void BackupGroqModels_AreEmpty_WhenGroqIsAlreadyThePrimaryProvider()
    {
        var config = new LlmConfig { Provider = LlmProvider.Groq, GroqModels = ["openai/gpt-oss-120b"] };

        Assert.Empty(config.BackupGroqModels);
    }

    [Theory]
    [InlineData(LlmProvider.Groq, "GROQ_API_KEY")]
    [InlineData(LlmProvider.OpenAI, "OPENAI_API_KEY")]
    [InlineData(LlmProvider.Anthropic, "ANTHROPIC_API_KEY")]
    public void ApiKeyEnvVarFor_UsesEachProvidersUsualVariable(LlmProvider provider, string expected)
    {
        Assert.Equal(expected, new LlmConfig { Provider = LlmProvider.ClaudeCode }.ApiKeyEnvVarFor(provider));
    }

    [Fact]
    public void ApiKeyEnvVar_RenamesTheKeyOfThePrimaryProviderOnly()
    {
        var config = new LlmConfig { Provider = LlmProvider.Anthropic, ApiKeyEnvVar = "MY_CLAUDE_KEY" };

        Assert.Equal("MY_CLAUDE_KEY", config.ApiKeyEnvVarFor(LlmProvider.Anthropic));
        Assert.Equal("GROQ_API_KEY", config.ApiKeyEnvVarFor(LlmProvider.Groq));
    }
}
