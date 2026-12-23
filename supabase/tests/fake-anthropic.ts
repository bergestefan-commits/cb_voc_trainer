// Minimaler Ersatz für @anthropic-ai/sdk, nur für supabase/tests/vokabeln-set.test.ts (kein Netz).
export const calls: { system: string; user: string; model?: string; output_config?: unknown }[] = [];
export const reply: { text: string | null; stop: string; error: null | { status: number; message: string }; usage?: Record<string, number>; model?: string } = { text: "{}", stop: "end_turn", error: null };
export default class Anthropic {
  static APIError = class APIError extends Error { status: number; constructor(status: number, message: string) { super(message); this.status = status; } };
  beta = { messages: { create: (a: { system: string; model?: string; output_config?: unknown; messages: { content: string }[] }) => {
    calls.push({ system: a.system, user: a.messages[0].content, model: a.model, output_config: a.output_config });
    if (reply.error) return Promise.reject(new Anthropic.APIError(reply.error.status, reply.error.message));
    return Promise.resolve({ stop_reason: reply.stop, usage: reply.usage, model: reply.model, content: reply.text === null ? [] : [{ type: "text", text: reply.text }] });
  } } };
}
