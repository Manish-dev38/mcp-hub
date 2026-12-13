import { createMCPClient } from '@ai-sdk/mcp';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { withAuth } from '@workos-inc/authkit-nextjs';
import { convertToModelMessages, stepCountIs, streamText, type UIMessage } from 'ai';

export const maxDuration = 60;

export async function POST(request: Request) {
  const { user, accessToken } = await withAuth();
  if (!user || !accessToken) {
    return Response.json({ error: 'Sign in to use the chat.' }, { status: 401 });
  }

  const { messages } = (await request.json()) as { messages: UIMessage[] };
  const mcpUrl = process.env.MCP_URL;
  const baseURL = process.env.OPENAI_COMPAT_BASE_URL;
  const apiKey = process.env.OPENAI_COMPAT_API_KEY;
  if (!mcpUrl || !baseURL || !apiKey) {
    return Response.json(
      { error: 'MCP_URL, OPENAI_COMPAT_BASE_URL and OPENAI_COMPAT_API_KEY must be configured.' },
      { status: 500 },
    );
  }

  const mcpClient = await createMCPClient({
    transport: {
      type: 'http',
      url: mcpUrl,
      headers: { Authorization: `Bearer ${accessToken}` },
      redirect: 'error',
    },
  });

  try {
    const provider = createOpenAICompatible({
      name: 'openai-compatible',
      baseURL,
      apiKey,
    });

    const result = streamText({
      model: provider(process.env.CHAT_MODEL ?? 'mistral-medium-free'),
      instructions: [
        'You are the owner\'s private YouTube research assistant.',
        'Use the available MCP tools to look up videos, transcripts, channels and comments.',
        'Always cite video ids and timestamps when quoting a transcript.',
      ].join(' '),
      messages: await convertToModelMessages(messages),
      tools: await mcpClient.tools(),
      stopWhen: stepCountIs(5),
      onEnd: async () => {
        await mcpClient.close();
      },
    });

    return result.toUIMessageStreamResponse();
  } catch (error) {
    await mcpClient.close();
    throw error;
  }
}
