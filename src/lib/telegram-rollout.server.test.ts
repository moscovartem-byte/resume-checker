// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest';
import { telegramExportStatus } from './telegram-rollout.server';
import server from '../server';

const statusUrl = 'https://example.test/api/telegram/status';

describe('Telegram rollout status', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('is off by default at the public status route', async () => {
    vi.stubEnv('TELEGRAM_EXPORT_ENABLED', undefined);
    vi.stubEnv('TELEGRAM_BOT_TOKEN', 'fixture-token');
    const result = await server.fetch(new Request(statusUrl), {}, {});
    expect(result.status).toBe(200);
    expect(result.headers.get('Cache-Control')).toBe('no-store');
    expect(await result.json()).toEqual({ enabled: false });
  });

  it('returns only the flag, not the token', async () => {
    vi.stubEnv('TELEGRAM_EXPORT_ENABLED', 'true');
    vi.stubEnv('TELEGRAM_BOT_TOKEN', 'fixture-token');
    const result = telegramExportStatus(new Request(statusUrl));
    expect(await result.json()).toEqual({ enabled: true });
  });

  it('does not accept mutations to the status endpoint', () => {
    const result = telegramExportStatus(new Request(statusUrl, { method: 'POST' }));
    expect(result.status).toBe(405);
  });
});
