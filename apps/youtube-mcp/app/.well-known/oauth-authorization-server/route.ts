/** Proxy AuthKit's AS metadata for clients that discover it from our origin. */
export async function GET() {
  const domain = process.env.AUTHKIT_DOMAIN;
  if (!domain) return Response.json({ error: 'AUTHKIT_DOMAIN is not configured' }, { status: 500 });

  const upstream = await fetch(`${domain}/.well-known/oauth-authorization-server`);
  return new Response(await upstream.text(), {
    status: upstream.status,
    headers: { 'content-type': 'application/json' },
  });
}

export function OPTIONS() {
  return new Response(null, {
    status: 204,
    headers: {
      'access-control-allow-origin': '*',
      'access-control-allow-methods': 'GET, OPTIONS',
      'access-control-allow-headers': '*',
    },
  });
}
