import { authkitProxy } from '@workos-inc/authkit-nextjs';

/** Session refresh for the chat UI. MCP endpoints use bearer tokens instead. */
export default authkitProxy();

export const config = {
  matcher: ['/', '/api/chat/:path*'],
};
