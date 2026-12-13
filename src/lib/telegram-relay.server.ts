export function relaySettings() {
  const secret = process.env['TELEGRAM_RELAY_SECRET'];
  const origin = process.env['SUPABASE_URL'];
  if (!secret || !/^[a-f0-9]{64}$/.test(secret) || !origin) return null;
  try {
    const url = new URL(origin);
    if (url.protocol !== 'https:' || !/^[a-z0-9]{20}\.supabase\.co$/.test(url.hostname)
      || url.port || url.username || url.password || url.search || url.hash || url.pathname !== '/') return null;
    return { secret, url: new URL('/functions/v1/telegram-relay', url).href };
  } catch { return null; }
}

type RelayResult = { ok: boolean; result?: { message_id: number }; error_code?: number };
type RelayPayload = { method: 'sendDocument'; chat: string; pdf: string } | { method: 'sendMessage'; chat: string; message: string };

export async function sendViaTelegramRelay(payload: RelayPayload): Promise<RelayResult> {
  const config = relaySettings();
  if (!config) return { ok: false };
  try {
    const result = await fetch(config.url, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20000),
      headers: { 'Content-Type': 'application/json', 'X-Telegram-Relay-Secret': config.secret },
      body: JSON.stringify(payload),
    });
    if (!result.ok) return { ok: false };
    const data = await result.json() as RelayResult;
    const id = data?.result?.message_id;
    if (data?.ok === true && typeof id === 'number' && id > 0 && Number.isSafeInteger(id)) return { ok: true, result: { message_id: id } };
    const code = data?.error_code;
    if (data?.ok === false && typeof code === 'number' && Number.isInteger(code) && code >= 400 && code < 500) return { ok: false, error_code: code };
  } catch { /* An uncertain failure must never trigger automatic repeat delivery. */ }
  return { ok: false };
}
