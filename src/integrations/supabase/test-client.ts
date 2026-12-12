import { createClient } from '@supabase/supabase-js';
import { brokeredPreviewStorage } from './previewAuthStorage';
import { getTestBrowserConfig } from './test-project-config';
import type { Database } from './types';

function createTestClient() {
  const { url, key } = getTestBrowserConfig(
    import.meta.env.VITE_SUPABASE_URL,
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  );
  return createClient<Database>(url, key, {
    auth: {
      storage: brokeredPreviewStorage(),
      persistSession: true,
      autoRefreshToken: true,
    },
  });
}

let client: ReturnType<typeof createTestClient> | undefined;
export function getSupabase() {
  return client ??= createTestClient();
}
