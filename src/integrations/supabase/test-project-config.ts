// semyon-work is an isolated test branch. Do not copy this pin to main.
export const TEST_SUPABASE_URL = 'https://earqlvkjbnybsrvclsfj.supabase.co';

export function isTestSupabaseUrl(value: string | undefined): boolean {
  const url = value?.trim().replace(/\/$/, '');
  return url === TEST_SUPABASE_URL;
}

export function getTestBrowserConfig(url: string | undefined, publishableKey: string | undefined) {
  const key = publishableKey?.trim();
  if (!isTestSupabaseUrl(url) || !key || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) {
    throw new Error('Ветка semyon-work требует URL и публичный ключ проекта resume-checker-test.');
  }
  return { url: TEST_SUPABASE_URL, key };
}
