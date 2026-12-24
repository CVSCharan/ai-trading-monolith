import { describe, expect, it } from 'bun:test';
import { resolveLlmConfig } from './news-service';

describe('news-service OpenAI-compatible LLM config', () => {
  it('uses OpenAI defaults when OPENAI_BASE_URL and OPENAI_MODEL are omitted', () => {
    const cfg = resolveLlmConfig({ OPENAI_API_KEY: 'sk-test-123' });
    expect(cfg.apiKey).toBe('sk-test-123');
    expect(cfg.endpointUrl).toBe('https://api.openai.com/v1/chat/completions');
    expect(cfg.model).toBe('gpt-4o-mini');
  });

  it('ignores placeholder keys', () => {
    const cfg = resolveLlmConfig({ OPENAI_API_KEY: 'your-openai-key' });
    expect(cfg.apiKey).toBeNull();
  });

  it('supports custom OpenAI-compatible base URLs with or without trailing slash or /chat/completions', () => {
    const cfg1 = resolveLlmConfig({
      OPENAI_API_KEY: 'el-key',
      OPENAI_BASE_URL: 'https://api.experientiallabs.ai/v1/',
      OPENAI_MODEL: 'deepseek-v4.1-flash',
    });
    expect(cfg1.endpointUrl).toBe('https://api.experientiallabs.ai/v1/chat/completions');
    expect(cfg1.model).toBe('deepseek-v4.1-flash');

    const cfg2 = resolveLlmConfig({
      OPENAI_API_KEY: 'el-key',
      OPENAI_BASE_URL: 'https://openrouter.ai/api/v1/chat/completions',
      OPENAI_MODEL: 'google/gemini-2.5-flash',
    });
    expect(cfg2.endpointUrl).toBe('https://openrouter.ai/api/v1/chat/completions');
  });
});
