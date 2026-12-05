const aiService = require('../src/services/aiService');

describe('aiService (S3P-52)', () => {
  const originalEnv = process.env;
  const originalFetch = global.fetch;

  beforeEach(() => {
    process.env = { ...originalEnv };
    delete process.env.AI_MODE;
    delete process.env.AI_MOCK_MODE;
    delete process.env.AI_API_URL;
    delete process.env.AI_API_KEY;
    delete process.env.AI_MODEL;
    delete process.env.AI_TIMEOUT_MS;
    global.fetch = jest.fn();
  });

  afterEach(() => {
    process.env = originalEnv;
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  describe('isMockMode', () => {
    test('returns true when AI_MODE=mock', () => {
      process.env.NODE_ENV = 'production';
      process.env.AI_MODE = 'mock';
      expect(aiService.isMockMode()).toBe(true);
    });

    test('returns true when AI_MOCK_MODE=true', () => {
      process.env.NODE_ENV = 'production';
      process.env.AI_MOCK_MODE = 'true';
      expect(aiService.isMockMode()).toBe(true);
    });

    test('returns true when NODE_ENV=test unless AI_MODE=live', () => {
      process.env.NODE_ENV = 'test';
      expect(aiService.isMockMode()).toBe(true);

      process.env.AI_MODE = 'live';
      expect(aiService.isMockMode()).toBe(false);
    });

    test('returns false in production with AI_MODE=live', () => {
      process.env.NODE_ENV = 'production';
      process.env.AI_MODE = 'live';
      expect(aiService.isMockMode()).toBe(false);
    });
  });

  describe('mock mode generateText', () => {
    test('returns deterministic, distinct outputs for parent and specialist without calling fetch', async () => {
      process.env.AI_MODE = 'mock';
      const baseParams = {
        systemPrompt: 'sys',
        userPrompt: 'usr',
        week: '2026-10-26',
        childName: 'Deniz Demir',
        counts: { events: 5, tasks: 6, completedTasks: 3, entries: 3 },
      };

      const parent1 = await aiService.generateText({ ...baseParams, role: 'parent' });
      const parent2 = await aiService.generateText({ ...baseParams, role: 'parent' });
      const specialist = await aiService.generateText({ ...baseParams, role: 'specialist' });

      expect(parent1).toBe(parent2);
      expect(parent1).not.toBe(specialist);
      expect(parent1).toContain('Parent weekly update for Deniz Demir');
      expect(specialist).toContain('Specialist weekly summary for Deniz Demir');

      for (const out of [parent1, specialist]) {
        expect(out.toLowerCase()).toContain('decisions');
        expect(out.toLowerCase()).toContain('diagnoses');
        expect(out.toLowerCase()).toContain('treatment');
      }

      expect(global.fetch).not.toHaveBeenCalled();
    });

    test('handles omitted optional childName and counts gracefully without undefined or NaN', async () => {
      process.env.AI_MODE = 'mock';

      const parentOut = await aiService.generateText({
        systemPrompt: 'sys',
        userPrompt: 'usr',
        role: 'parent',
        week: '2026-10-26',
      });
      const specialistOut = await aiService.generateText({
        systemPrompt: 'sys',
        userPrompt: 'usr',
        role: 'specialist',
        week: '2026-10-26',
      });

      for (const out of [parentOut, specialistOut]) {
        expect(out).toContain('your child');
        expect(out).toContain('0');
        expect(out).not.toContain('undefined');
        expect(out).not.toContain('NaN');
      }
      expect(global.fetch).not.toHaveBeenCalled();
    });
  });

  describe('live mode generateText', () => {
    beforeEach(() => {
      process.env.NODE_ENV = 'production';
      process.env.AI_MODE = 'live';
    });

    test('throws descriptive error when AI_API_URL or AI_API_KEY is missing', async () => {
      await expect(
        aiService.generateText({ systemPrompt: 's', userPrompt: 'u' })
      ).rejects.toThrow('AI_API_URL and AI_API_KEY are required');

      process.env.AI_API_URL = 'https://ai.example.test/v1/generate';
      await expect(
        aiService.generateText({ systemPrompt: 's', userPrompt: 'u' })
      ).rejects.toThrow('AI_API_URL and AI_API_KEY are required');
    });

    test('throws on non-2xx HTTP status (500 and 503)', async () => {
      process.env.AI_API_URL = 'https://ai.example.test/v1/generate';
      process.env.AI_API_KEY = 'secret-key';

      global.fetch.mockResolvedValueOnce({ ok: false, status: 500 });
      await expect(
        aiService.generateText({ systemPrompt: 's', userPrompt: 'u' })
      ).rejects.toThrow('AI provider returned status 500');

      global.fetch.mockResolvedValueOnce({ ok: false, status: 503 });
      await expect(
        aiService.generateText({ systemPrompt: 's', userPrompt: 'u' })
      ).rejects.toThrow('AI provider returned status 503');
    });

    test('throws on malformed JSON payload', async () => {
      process.env.AI_API_URL = 'https://ai.example.test/v1/generate';
      process.env.AI_API_KEY = 'secret-key';
      global.fetch.mockResolvedValue({
        ok: true,
        json: async () => {
          throw new SyntaxError('Unexpected token');
        },
      });

      await expect(
        aiService.generateText({ systemPrompt: 's', userPrompt: 'u' })
      ).rejects.toThrow('AI provider returned malformed JSON');
    });

    test('throws on empty or missing response text', async () => {
      process.env.AI_API_URL = 'https://ai.example.test/v1/generate';
      process.env.AI_API_KEY = 'secret-key';

      for (const payload of [{ text: '   ' }, { text: '' }, {}]) {
        global.fetch.mockResolvedValueOnce({
          ok: true,
          json: async () => payload,
        });

        await expect(
          aiService.generateText({ systemPrompt: 's', userPrompt: 'u' })
        ).rejects.toThrow('AI provider returned an empty response');
      }
    });

    test('throws on network failure and AbortError timeout', async () => {
      process.env.AI_API_URL = 'https://ai.example.test/v1/generate';
      process.env.AI_API_KEY = 'secret-key';
      process.env.AI_TIMEOUT_MS = '25';

      global.fetch.mockRejectedValueOnce(new Error('ECONNREFUSED'));
      await expect(
        aiService.generateText({ systemPrompt: 's', userPrompt: 'u' })
      ).rejects.toThrow('ECONNREFUSED');

      global.fetch.mockImplementationOnce(
        (_url, { signal }) =>
          new Promise((_, reject) => {
            signal.addEventListener('abort', () => {
              const err = new Error('The operation was aborted');
              err.name = 'AbortError';
              reject(err);
            });
          })
      );

      await expect(
        aiService.generateText({ systemPrompt: 's', userPrompt: 'u' })
      ).rejects.toThrow('AI provider request timed out after 25ms');
    });

    test('returns trimmed summary text on valid response and forwards AI_MODEL when set', async () => {
      process.env.AI_API_URL = 'https://ai.example.test/v1/generate';
      process.env.AI_API_KEY = 'secret-key';
      process.env.AI_MODEL = 'gpt-4o-mini';

      global.fetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ text: '  Weekly progress summary.  ' }),
      });

      const out1 = await aiService.generateText({ systemPrompt: 'sys', userPrompt: 'usr' });
      expect(out1).toBe('Weekly progress summary.');
      expect(global.fetch).toHaveBeenCalledWith(
        'https://ai.example.test/v1/generate',
        expect.objectContaining({
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: 'Bearer secret-key',
          },
          body: JSON.stringify({
            systemPrompt: 'sys',
            userPrompt: 'usr',
            model: 'gpt-4o-mini',
          }),
          signal: expect.any(AbortSignal),
        })
      );

      global.fetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [{ message: { content: '  Choice content summary.  ' } }],
        }),
      });

      const out2 = await aiService.generateText({ systemPrompt: 'sys', userPrompt: 'usr' });
      expect(out2).toBe('Choice content summary.');
    });

    test('parses trimmed text from data.summary and data.content and omits model when AI_MODEL is unset', async () => {
      process.env.AI_API_URL = 'https://ai.example.test/v1/generate';
      process.env.AI_API_KEY = 'secret-key';

      global.fetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ summary: '  Summary field output.  ' }),
      });
      const outSummary = await aiService.generateText({ systemPrompt: 'sys', userPrompt: 'usr' });
      expect(outSummary).toBe('Summary field output.');
      expect(JSON.parse(global.fetch.mock.calls[0][1].body)).toEqual({
        systemPrompt: 'sys',
        userPrompt: 'usr',
      });

      global.fetch.mockResolvedValueOnce({
        ok: true,
        json: async () => ({ content: '  Content field output.  ' }),
      });
      const outContent = await aiService.generateText({ systemPrompt: 'sys', userPrompt: 'usr' });
      expect(outContent).toBe('Content field output.');
    });
  });
});
