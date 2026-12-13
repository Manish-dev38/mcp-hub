import { withAuth } from '@workos-inc/authkit-nextjs';
import { Chat } from './components/Chat';

export default async function Home() {
  const { user } = await withAuth();

  if (!user) {
    return (
      <main className="shell">
        <h1>MCP Hub</h1>
        <p>Private YouTube MCP tools, available in chat.</p>
        <a className="button" href="/sign-in">Sign in with WorkOS</a>
      </main>
    );
  }

  return <Chat email={user.email} />;
}
