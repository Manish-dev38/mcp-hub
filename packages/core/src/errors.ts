/**
 * Tools never throw raw upstream errors at the model. Every failure becomes a
 * structured result carrying a short reason and an actionable retry hint.
 */

export type ToolErrorKind =
  | 'upstream_blocked'
  | 'quota_exceeded'
  | 'not_found'
  | 'auth_required'
  | 'invalid_input'
  | 'upstream_error';

export interface ToolErrorPayload {
  error: string;
  hint: string;
  kind: ToolErrorKind;
}

export class ToolError extends Error {
  readonly kind: ToolErrorKind;
  readonly hint: string;

  constructor(kind: ToolErrorKind, message: string, hint: string) {
    super(message);
    this.name = 'ToolError';
    this.kind = kind;
    this.hint = hint;
  }
}

export interface TextContent {
  type: 'text';
  text: string;
}

export interface ToolResult {
  [key: string]: unknown;
  content: TextContent[];
  isError?: boolean;
  structuredContent?: unknown;
}

export function ok(data: unknown, summary?: string): ToolResult {
  const text = summary ?? JSON.stringify(data);
  const result: ToolResult = {
    content: [{ type: 'text', text }],
    structuredContent: data,
  };
  return result;
}

export function fail(error: unknown): ToolResult {
  let payload: ToolErrorPayload;
  if (error instanceof ToolError) {
    payload = { error: error.message, hint: error.hint, kind: error.kind };
  } else {
    const message = error instanceof Error ? error.message : String(error);
    payload = {
      error: message,
      hint: 'Retry once. If the problem persists, check the server logs or API quota.',
      kind: 'upstream_error',
    };
  }
  return {
    isError: true,
    content: [{ type: 'text', text: JSON.stringify(payload) }],
  };
}

/** Wrap a tool handler so every thrown error is shaped consistently. */
export async function guard(
  handler: () => Promise<ToolResult>,
): Promise<ToolResult> {
  try {
    return await handler();
  } catch (error) {
    return fail(error);
  }
}
