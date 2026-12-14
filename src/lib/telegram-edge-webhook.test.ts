// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { telegramEdgeWebhook } from '../../ops/supabase/telegram-webhook';
const ref = 'earqlvkjbnybsrvclsfj';
const secret = 'd'.repeat(64);
const code = 'e'.repeat(64);
const pdf = btoa('%PDF-1.4\n%%EOF');
const now = () => new Date('2026-12-14T14:00:00Z');
const request = (key = secret, chat = 123, type = 'private') =>
  new Request('https://test.example/functions/v1/telegram-webhook', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': key },
    body: JSON.stringify({ message: { chat: { id: chat, type }, text: '/start ' + code } }),
  });
function fixture(overrides: Record<string, string> = {}) {
  const variables: Record<string, string> = { TELEGRAM_EDGE_ENABLED: 'true', TELEGRAM_EDGE_PROJECT_REF: ref,
    SUPABASE_URL: 'https://' + ref + '.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'fake-admin',
    TELEGRAM_BOT_TOKEN: '123456789:' + 'z'.repeat(35), TELEGRAM_WEBHOOK_SECRET: secret, ...overrides };
  const row = { state: 'pending', chat_id: null as string | null, expires_at: '2026-12-14T14:10:00Z',
    pdf_base64: pdf as string | null, message_id: null as number | null, error_code: null as string | null };
  const docs: Blob[] = [], messages: string[] = [];
  let mode = 'sent';
  const outbound = vi.fn(async (url: URL | string, init?: RequestInit) => {
    const u = new URL(String(url));
    if (u.hostname === 'api.telegram.org') {
      const form = init?.body as FormData;
      if (u.pathname.endsWith('/sendMessage')) {
        messages.push(String(form.get('text')));
        return Response.json({ ok: true, result: { message_id: 64 } });
      }
      docs.push(form.get('document') as Blob);
      if (mode === 'reject') return Response.json({ ok: false, error_code: 400 }, { status: 400 });
      if (mode === 'timeout') throw new Error('sensitive simulated error');
      return Response.json({ ok: true, result: { message_id: 77 } });
    }
    expect(u.hostname).toBe(ref + '.supabase.co');
    expect(u.pathname).toBe('/rest/v1/telegram_exports');
    expect(u.searchParams.get('token_hash')).toMatch(/^eq\.[a-f0-9]{64}$/);
    if (init?.method === 'GET') return Response.json([{ state: row.state, chat_id: row.chat_id, expires_at: row.expires_at }]);
    const patch = JSON.parse(String(init?.body));
    if (patch.state === 'sending') {
      expect(u.searchParams.get('or')).toBe('(chat_id.is.null,chat_id.eq.123)');
      expect(u.searchParams.get('state')).toBe('in.(pending,failed)');
      if (!['pending', 'failed'].includes(row.state)) return Response.json([]);
    } else if (u.searchParams.get('state') === 'eq.sending') {
      expect(u.searchParams.get('chat_id')).toBe('eq.123');
      if (mode === 'db_error') return new Response(null, { status: 503 });
    }
    Object.assign(row, patch);
    return Response.json([u.searchParams.get('select') === 'pdf_base64' ? { pdf_base64: row.pdf_base64 } : { state: row.state }]);
  });
  return { hook: telegramEdgeWebhook(key => variables[key], outbound as typeof fetch, now), outbound, row, docs, messages,
    setMode: (m: string) => { mode = m; } };
}
describe('Telegram callback in Supabase', () => {
  it('rejects a disabled function, mismatched project, and invalid header before network calls', async () => {
    const off = fixture({ TELEGRAM_EDGE_ENABLED: 'false' });
    const wrong = fixture({ SUPABASE_URL: 'https://wmhhlypifydppcahrueu.supabase.co' });
    const f = fixture();
    expect((await off.hook(request())).status).toBe(404);
    expect((await wrong.hook(request())).status).toBe(503);
    expect((await f.hook(request('wrong'))).status).toBe(403);
    for (const x of [off, wrong, f]) expect(x.outbound).not.toHaveBeenCalled();
  });
  it('sends one document despite concurrent and later repeats', async () => {
    const f = fixture();
    await Promise.all([f.hook(request()), f.hook(request())]);
    expect(await f.docs[0].text()).toBe(atob(pdf));
    await f.hook(request());
    expect(f.docs).toHaveLength(1);
    expect(f.messages).toContain('Отчёт уже отправлен.');
    expect(f.row).toMatchObject({ state: 'sent', message_id: 77, pdf_base64: null });
  });
  it('ignores a group and never sends a file bound to another chat', async () => {
    const f = fixture();
    await f.hook(request(secret, 123, 'group'));
    expect(f.outbound).not.toHaveBeenCalled();
    f.row.chat_id = '555';
    await f.hook(request());
    expect(f.docs).toHaveLength(0);
  });
  it('clears an expired file without sending it', async () => {
    const f = fixture();
    f.row.expires_at = '2026-12-14T13:59:00Z';
    await f.hook(request());
    expect(f.docs).toHaveLength(0);
    expect(f.row.pdf_base64).toBeNull();
  });
  it.each(['timeout', 'db_error'])('does not send twice on %s', async mode => {
    const f = fixture();
    f.setMode(mode);
    expect((await f.hook(request())).status).toBe(200);
    await f.hook(request());
    expect(f.docs).toHaveLength(1);
    expect(f.row.state).toBe(mode === 'timeout' ? 'unknown' : 'sending');
  });
  it('records an explicit Telegram rejection without classifying the report as sent', async () => {
    const f = fixture();
    f.setMode('reject');
    await f.hook(request());
    expect(f.row).toMatchObject({ state: 'failed', pdf_base64: pdf, error_code: 'telegram_400' });
  });
});
