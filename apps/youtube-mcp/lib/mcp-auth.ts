import type { AuthInfo } from '@modelcontextprotocol/server';
import { createRemoteJWKSet, jwtVerify } from 'jose';

/**
 * WorkOS AuthKit issues the tokens; this server only verifies them.
 * MCP clients (ChatGPT/OpenCode) get `aud` = MCP_URL via the RFC 8707
 * `resource` parameter. The website's WorkOS session token has `aud` =
 * WORKOS_CLIENT_ID, which is accepted only for that same WorkOS tenant.
 */
function settings() {
  const authkitDomain = process.env.AUTHKIT_DOMAIN;
  const mcpUrl = process.env.MCP_URL;
  const clientId = process.env.WORKOS_CLIENT_ID;
  if (!authkitDomain || !clientId) {
    throw new Error('AUTHKIT_DOMAIN and WORKOS_CLIENT_ID must be set to verify MCP tokens');
  }
  return { authkitDomain, mcpUrl, clientId };
}

let jwks: ReturnType<typeof createRemoteJWKSet> | undefined;

function getJwks(domain: string) {
  if (!jwks) jwks = createRemoteJWKSet(new URL(`${domain}/oauth2/jwks`));
  return jwks;
}

export async function verifyMcpToken(
  _request: Request,
  bearerToken?: string,
): Promise<AuthInfo | undefined> {
  if (!bearerToken) return undefined;
  const { authkitDomain, mcpUrl, clientId } = settings();
  const audiences = [mcpUrl, clientId].filter((value): value is string => Boolean(value));

  try {
    const { payload } = await jwtVerify(bearerToken, getJwks(authkitDomain), {
      issuer: authkitDomain,
      audience: audiences,
    });
    const scopes = typeof payload.scope === 'string' ? payload.scope.split(' ') : [];
    return {
      token: bearerToken,
      clientId: String(payload.client_id ?? payload.sub ?? 'unknown'),
      scopes,
      extra: {
        userId: payload.sub,
        orgId: payload.org_id,
      },
    };
  } catch {
    // mcp-handler turns `undefined` into a 401 with the resource-metadata challenge.
    return undefined;
  }
}
