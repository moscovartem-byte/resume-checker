// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { prepareTelegram, telegramWebhook } from './telegram.server';

const code = 'a'.repeat(64);
const digest = createHash('sha256').update(code).digest('hex');
const pdf = btoa('%PDF-1.4\n%%EOF');
const webhook = (chat = 42, secret = 'test-secret') => telegramWebhook(new Request('https://example.test/api/telegram/webhook', {
  method: 'POST', headers: { 'X-Telegram-Bot-Api-Secret-Token': secret },
  body: JSON.stringify({ message: { chat: { id: chat, type: 'private' }, text: '/start ' + code } }),
}));

describe('Telegram export', () => {
  let row: Record<string, unknown>;
  let documents: FormData[];
  let outcome: 'success' | 'reject' | 'timeout';
  beforeEach(() => {
    vi.stubEnv('SUPABASE_URL', 'https://db.example.test');
    vi.stubEnv('SUPABASE_SERVICE_ROLE_KEY', 'sb_secret_test');
    vi.stubEnv('TELEGRAM_BOT_TOKEN', 'test-token');
    vi.stubEnv('TELEGRAM_EXPORT_ENABLED', 'true');
    vi.stubEnv('TELEGRAM_BOT_USERNAME', 'example_bot');
    vi.stubEnv('TELEGRAM_WEBHOOK_SECRET', 'test-secret');
    row = { token_hash: digest, state: 'pending', chat_id: null, pdf_base64: pdf, expires_at: new Date(Date.now() + 600000).toISOString() };
    documents = [];
    outcome = 'success';
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.pathname.endsWith('/sendMessage')) return Response.json({ ok: true });
      if (url.pathname.endsWith('/sendDocument')) {
        documents.push(init!.body as FormData);
        if (outcome === 'timeout') throw new TypeError('timeout');
        return Response.json(outcome === 'reject' ? { ok: false, error_code: 429 } : { ok: true, result: { message_id: 7 } });
      }
      if (url.pathname.endsWith('/reports')) return Response.json([]);
      if (url.pathname !== '/rest/v1/telegram_exports') throw new Error('Unexpected request');
      const params = url.searchParams;
      const state = String(row['state']);
      const match = params.get('token_hash') === 'eq.' + digest
        && (!params.has('state') || ['eq.' + state, ...(['pending', 'failed'].includes(state) ? ['in.(pending,failed)'] : [])].includes(params.get('state')!));
      if (match && init?.method === 'PATCH') Object.assign(row, JSON.parse(String(init.body)));
      const single = new Headers(init?.headers).get('accept')?.includes('vnd.pgrst.object');
      if (single && !match) return Response.json({ code: 'PGRST116', details: 'The result contains 0 rows' }, {status: 406});
      return Response.json(single ? row : match ? [row] : []);
    }));
  });
  afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

  it('does not contact the database or Telegram when rollout is off, even with a token', async () => {
    vi.stubEnv('TELEGRAM_EXPORT_ENABLED', undefined);
    await expect(prepareTelegram('user', 'report', pdf)).rejects.toThrow('выключен');
    expect((await webhook()).status).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('stays unavailable when enabled but no bot token is configured', async () => {
    vi.stubEnv('TELEGRAM_BOT_TOKEN', undefined);
    expect((await webhook()).status).toBe(404);
    expect(fetch).not.toHaveBeenCalled();
  });

  it('only accepts authenticated Telegram updates', async () => {
    expect((await webhook(42, 'incorrect')).status).toBe(403);
    expect(fetch).not.toHaveBeenCalled();
  });
  it('rejects a report outside the owner session', async () => {
    await expect(prepareTelegram('another-user', 'report', pdf)).rejects.toThrow('Отчёт недоступен');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
  it('delivers one PDF on concurrent and repeated updates', async () => {
    await Promise.all([webhook(), webhook()]);
    await webhook();
    expect(documents).toHaveLength(1);
    expect(await (documents[0]!.get('document') as Blob).text()).toBe(atob(pdf));
    expect(row).toMatchObject({ state: 'sent', chat_id: '42', message_id: 7, pdf_base64: null });
  });
  it('allows the same chat to retry a definite rejection', async () => {
    outcome = 'reject';
    await webhook();
    expect(row).toMatchObject({ state: 'failed', error_code: 'telegram_429' });
    await webhook(84);
    expect(documents).toHaveLength(1);
    outcome = 'success';
    await webhook();
    expect(row['state']).toBe('sent');
  });
  it('suppresses repeat delivery after an ambiguous timeout', async () => {
    outcome = 'timeout';
    await webhook();
    await webhook();
    expect(documents).toHaveLength(1);
    expect(row).toMatchObject({ state: 'unknown', pdf_base64: null });
  });
  it('discards an expired PDF', async () => {
    row['expires_at'] = new Date(0).toISOString();
    await webhook();
    expect(documents).toHaveLength(0);
    expect(row['pdf_base64']).toBeNull();
  });
});
