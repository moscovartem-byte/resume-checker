// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { relayHandler } from '../../ops/supabase/telegram-relay';

const secret = 'a'.repeat(64);
const token = '123456789:' + 'b'.repeat(35);
const pdf = btoa('%PDF-1.4\n%%EOF');
const post = (body: object, key = secret) => new Request('https://edge.example/functions/v1/telegram-relay', {
  method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Telegram-Relay-Secret': key },
  body: JSON.stringify(body),
});
const env = (key: string) => key === 'TELEGRAM_RELAY_SECRET' ? secret : token;

describe('Telegram relay Edge Function', () => {
  it('rejects unauthorized calls and invalid document payloads before contacting Telegram', async () => {
    const outbound = vi.fn();
    const relay = relayHandler(env, outbound);
    expect((await relay(post({ method: 'sendDocument', chat: '123', pdf }, 'wrong'))).status).toBe(403);
    expect((await relay(post({ method: 'sendPhoto', chat: '123', pdf }))).status).toBe(400);
    expect((await relay(post({ method: 'sendDocument', chat: '-123', pdf }))).status).toBe(400);
    expect((await relay(post({ method: 'sendDocument', chat: '123', pdf: 'not-pdf' }))).status).toBe(400);
    expect(outbound).not.toHaveBeenCalled();
  });

  it('sends multipart PDF and exposes only the Telegram message identifier', async () => {
    const outbound = vi.fn(async (_url: string, init?: RequestInit) => {
      const body = init?.body as FormData;
      expect(body.get('chat_id')).toBe('123');
      expect(await (body.get('document') as Blob).text()).toBe(atob(pdf));
      return Response.json({ ok: true, result: { message_id: 42, text: 'not forwarded' } });
    });
    const res = await relayHandler(env, outbound as typeof fetch)(post({ method: 'sendDocument', chat: '123', pdf }));
    expect(await res.json()).toEqual({ ok: true, result: { message_id: 42 } });
    expect(outbound).toHaveBeenCalledTimes(1);
  });

  it('cannot convert a network error into a definite rejection or expose its text', async () => {
    const outbound = vi.fn(async () => { throw new Error('never forwarded'); });
    const res = await relayHandler(env, outbound)(post({ method: 'sendMessage', chat: '123', message: 'hello' }));
    expect(res.status).toBe(502);
    expect(await res.json()).toEqual({ ok: false });
  });
});
