'use client';

import { useChat } from '@ai-sdk/react';
import { DefaultChatTransport } from 'ai';
import { useState } from 'react';

export function Chat({ email }: { email: string }) {
  const [input, setInput] = useState('');
  const { messages, sendMessage, status, error } = useChat({
    transport: new DefaultChatTransport({ api: '/api/chat' }),
  });

  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    if (!input.trim()) return;
    void sendMessage({ text: input });
    setInput('');
  };

  return (
    <main className="shell chat">
      <header>
        <h1>MCP Hub</h1>
        <span className="muted">{email}</span>
      </header>

      <div className="messages" aria-live="polite">
        {messages.length === 0 ? (
          <p className="muted">Ask about a video, transcript, channel, or your subscriptions.</p>
        ) : (
          messages.map((message) => (
            <article key={message.id} className={message.role}>
              <strong>{message.role === 'user' ? 'You' : 'Assistant'}</strong>
              {message.parts.map((part, index) =>
                part.type === 'text' ? <p key={index}>{part.text}</p> : null,
              )}
            </article>
          ))
        )}
        {error ? <p className="error">{error.message}</p> : null}
        {status === 'submitted' || status === 'streaming' ? <p className="muted">Working…</p> : null}
      </div>

      <form onSubmit={submit}>
        <input
          value={input}
          onChange={(event) => setInput(event.target.value)}
          placeholder="Find the chapter where X is explained in video Y…"
          disabled={status !== 'ready'}
        />
        <button type="submit" disabled={status !== 'ready' || !input.trim()}>Send</button>
      </form>
    </main>
  );
}
