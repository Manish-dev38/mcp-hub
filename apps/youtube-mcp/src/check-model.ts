/**
 * Capability check for the OpenAI-compatible endpoint. For each configured
 * model, ask for a tool call and report whether the endpoint can drive MCP.
 * Run: pnpm --filter @mcp-hub/youtube-mcp model:check
 */
export {};

async function main() {
  const baseURL = (process.env.OPENAI_COMPAT_BASE_URL ?? '').replace(/\/$/, '');
  const apiKey = process.env.OPENAI_COMPAT_API_KEY;
  const models = (process.env.CHAT_MODELS ?? 'lfm3-1.7b,muse-ember-1.1-free,mistral-medium-free')
    .split(',')
    .map((model) => model.trim())
    .filter(Boolean);

  if (!baseURL || !apiKey) {
    console.error('Set OPENAI_COMPAT_BASE_URL and OPENAI_COMPAT_API_KEY first.');
    process.exit(1);
  }

  for (const model of models) {
    try {
      const response = await fetch(`${baseURL}/chat/completions`, {
        method: 'POST',
        headers: {
          authorization: `Bearer ${apiKey}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          model,
          messages: [{ role: 'user', content: 'What is the weather in Paris?' }],
          tools: [
            {
              type: 'function',
              function: {
                name: 'get_weather',
                description: 'Get the current weather for a city',
                parameters: {
                  type: 'object',
                  properties: { city: { type: 'string' } },
                  required: ['city'],
                },
              },
            },
          ],
          tool_choice: 'auto',
          max_tokens: 128,
        }),
        signal: AbortSignal.timeout(30000),
      });
      const body = (await response.json()) as {
        choices?: Array<{ message?: { tool_calls?: unknown[] } }>;
        error?: { message?: string };
      };
      const toolCalls = body.choices?.[0]?.message?.tool_calls ?? [];
      console.log(
        `${model}: ${response.ok ? (toolCalls.length ? 'TOOL-CALL OK' : 'NO TOOL CALL') : `ERROR ${body.error?.message ?? response.status}`}`,
      );
    } catch (error) {
      console.log(`${model}: ERROR ${error instanceof Error ? error.message : String(error)}`);
    }
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});
