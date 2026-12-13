import { registerYoutubeTools } from '@mcp-hub/core/tools';
import { createMcpHandler, withMcpAuth } from 'mcp-handler';
import { verifyMcpToken } from '../../../lib/mcp-auth';

const mcpHandler = createMcpHandler((server) => {
  registerYoutubeTools(server);
});

const handler = withMcpAuth(mcpHandler, verifyMcpToken, {
  required: true,
  resourceMetadataPath: '/.well-known/oauth-protected-resource',
});

export { handler as GET, handler as POST };
