import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { registerYoutubeTools } from '@mcp-hub/core/tools';

/** Local entry point: transcripts work from a residential IP here. */
serveStdio(() => {
  const server = new McpServer({ name: 'youtube-mcp-local', version: '0.1.0' });
  registerYoutubeTools(server);
  return server;
});
