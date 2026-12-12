import { describe, expect, it, vi } from 'vitest';
import { getTestBrowserConfig, TEST_SUPABASE_URL } from './test-project-config';

describe('isolated Supabase configuration', () => {
  const publicKey = 'sb_publishable_fixture';

  it('pins the browser client to the test project', () => {
    expect(getTestBrowserConfig(TEST_SUPABASE_URL, publicKey)).toEqual({
      url: TEST_SUPABASE_URL,
      key: publicKey,
    });
  });

  it.each([
    [undefined, publicKey],
    ['https://production.example.supabase.co', publicKey],
    [TEST_SUPABASE_URL, undefined],
    [TEST_SUPABASE_URL, 'sb_secret_fixture'],
  ])('rejects unsafe or incomplete browser configuration', (url, key) => {
    expect(() => getTestBrowserConfig(url, key)).toThrow('resume-checker-test');
  });

  it('does not contact upstream services on a misconfigured server', async () => {
    const { default: server } = await import('../../server');
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    vi.stubEnv('SUPABASE_URL', 'https://production.example.supabase.co');
    try {
      const response = await server.fetch(new Request('https://app.example/api/telegram/webhook'), {}, {});
      expect(response.status).toBe(503);
      expect(fetch).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });
});
