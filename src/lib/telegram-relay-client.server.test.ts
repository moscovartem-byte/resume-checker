// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { sendViaTelegramRelay } from './telegram-relay.server';

const privateMarker = 'private-test-marker';
const document = { method: 'sendDocument', chat: '123456', pdf: privateMarker } as const;

describe('Telegram relay client diagnostics', () => {
  beforeEach(() => {
    vi.stubEnv('TELEGRAM_RELAY_SECRET', 'a'.repeat(64));
    vi.stubEnv('SUPABASE_URL', 'https://abcdefghijklmnopqrst.supabase.co');
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('distinguishes no HTTP response without logging the thrown error or resending', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fetchMock = vi.fn().mockRejectedValue(new Error(privateMarker));
    vi.stubGlobal('fetch', fetchMock);
    expect(await sendViaTelegramRelay(document)).toEqual({ ok: false });
    expect(warn.mock.calls).toEqual([['[telegram.relay]', 'document', 'no_http_response']]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('distinguishes a deadline from other network failures', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(AbortSignal, 'timeout').mockReturnValue(AbortSignal.abort(new Error(privateMarker)));
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error(privateMarker)));
    expect(await sendViaTelegramRelay(document)).toEqual({ ok: false });
    expect(warn.mock.calls).toEqual([['[telegram.relay]', 'document', 'timeout']]);
  });

  it('logs only the HTTP status, not the upstream body', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(privateMarker, { status: 502 })));
    expect(await sendViaTelegramRelay(document)).toEqual({ ok: false });
    expect(warn.mock.calls).toEqual([['[telegram.relay]', 'document', 'http_error', 502]]);
  });

  it('distinguishes a response with invalid JSON from an HTTP error', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(privateMarker)));
    expect(await sendViaTelegramRelay(document)).toEqual({ ok: false });
    expect(warn.mock.calls).toEqual([['[telegram.relay]', 'document', 'invalid_json', 200]]);
  });

  it('records a confirmed response without exposing chat or message identifiers', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      ok: true, result: { message_id: 123456, chat: document.chat, text: privateMarker },
    })));
    expect(await sendViaTelegramRelay(document)).toEqual({ ok: true, result: { message_id: 123456 } });
    expect(info.mock.calls).toEqual([['[telegram.relay]', 'document', 'accepted', 200]]);
  });

  it('preserves a definite Telegram rejection without exposing the description', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({
      ok: false, error_code: 429, description: privateMarker,
    })));
    expect(await sendViaTelegramRelay(document)).toEqual({ ok: false, error_code: 429 });
    expect(warn.mock.calls).toEqual([['[telegram.relay]', 'document', 'telegram_rejected', 429]]);
  });

  it('does not call Supabase without configuration', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.stubEnv('TELEGRAM_RELAY_SECRET', '');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    expect(await sendViaTelegramRelay(document)).toEqual({ ok: false });
    expect(warn.mock.calls).toEqual([['[telegram.relay]', 'document', 'config_missing']]);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
