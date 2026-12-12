import { createMiddleware } from '@tanstack/react-start';
import { getSupabase } from '@/integrations/supabase/test-client';

// Sends the browser session's bearer token to requireSupabaseAuth server functions.
export const attachSupabaseAuth = createMiddleware({ type: 'function' }).client(async ({ next }) => {
  const { data } = await getSupabase().auth.getSession();
  const token = data.session?.access_token;
  return next(token ? { headers: { Authorization: `Bearer ${token}` } } : undefined);
});
