import { metadataCorsOptionsRequestHandler, protectedResourceHandler } from 'mcp-handler';

/** Env is validated per request so the app can build without secrets present. */
function createHandler() {
  const resourceUrl = process.env.MCP_URL;
  const authServerUrl = process.env.AUTHKIT_DOMAIN;
  if (!resourceUrl || !authServerUrl) {
    throw new Error('MCP_URL and AUTHKIT_DOMAIN must be set for protected resource metadata');
  }
  return protectedResourceHandler({ authServerUrls: [authServerUrl], resourceUrl });
}

const corsHandler = metadataCorsOptionsRequestHandler();

export function GET(request: Request) {
  return createHandler()(request);
}

export function OPTIONS() {
  return corsHandler();
}
