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
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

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
  function mockPreparation(failure?: 'table' | 'network' | 'invalid-response' | 'save') {
    vi.stubEnv('TELEGRAM_BOT_USERNAME', undefined);
    const sensitiveUpstreamDetails = 'private-upstream-body-not-for-logs';
    let saved: Record<string, unknown> | undefined;
    vi.stubGlobal('fetch', vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : input);
      if (url.pathname === '/rest/v1/reports') {
        expect(url.searchParams.get('id')).toBe('eq.report');
        expect(url.searchParams.get('user_id')).toBe('eq.user');
        return Response.json([{ id: 'report' }]);
      }
      if (url.hostname === 'api.telegram.org' && url.pathname.endsWith('/getMe')) {
        if (failure === 'network') throw new TypeError(sensitiveUpstreamDetails);
        if (failure === 'invalid-response') return new Response(sensitiveUpstreamDetails, { status: 502 });
        return Response.json({ ok: true, result: { username: 'test_example_bot' } });
      }
      if (url.pathname !== '/rest/v1/telegram_exports') throw new Error('unexpected request');
      if (init?.method !== 'POST') {
        if (failure === 'table') return Response.json({ message: sensitiveUpstreamDetails }, { status: 500 });
        return Response.json([]);
      }
      if (failure === 'save') return Response.json({ message: sensitiveUpstreamDetails }, { status: 500 });
      saved = JSON.parse(String(init.body));
      return Response.json({ report_id: 'report' }, { status: 201 });
    }));
    return () => saved;
  }

  it('creates a personal deep link and stores only the one-time code hash', async () => {
    const saved = mockPreparation();
    const result = await prepareTelegram('user', 'report', pdf);
    expect(result.state).toBe('pending');
    if (result.state !== 'pending') throw new Error('expected a one-time link');
    expect(result.url).toMatch(/^https:\/\/t\.me\/test_example_bot\?start=[a-f0-9]{64}$/);
    const oneTimeCode = new URL(result.url).searchParams.get('start')!;
    expect(saved()).toMatchObject({
      report_id: 'report', user_id: 'user', state: 'pending', pdf_base64: pdf,
      token_hash: createHash('sha256').update(oneTimeCode).digest('hex'),
    });
    expect(JSON.stringify(saved())).not.toContain(oneTimeCode);
  });

  it.each([
    ['table', 'export-query'],
    ['network', 'telegram-request'],
    ['invalid-response', 'telegram-response'],
    ['save', 'export-save'],
  ] as const)('logs only a safe step for %s failures', async (failure, step) => {
    mockPreparation(failure);
    const log = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await expect(prepareTelegram('user', 'report', pdf)).rejects.toThrow();
    expect(log.mock.calls).toEqual([['[telegram.prepare]', step]]);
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
