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
  const operation = payload.method === 'sendDocument' ? 'document' : 'message';
  const config = relaySettings();
  if (!config) {
    console.warn('[telegram.relay]', operation, 'config_missing');
    return { ok: false };
  }

  const signal = AbortSignal.timeout(20000);
  let response: Response;
  try {
    response = await fetch(config.url, {
      method: 'POST', redirect: 'error', signal,
      headers: { 'Content-Type': 'application/json', 'X-Telegram-Relay-Secret': config.secret },
      body: JSON.stringify(payload),
    });
  } catch {
    // Never log thrown errors, credentials, request data, or response bodies.
    console.warn('[telegram.relay]', operation, signal.aborted ? 'timeout' : 'no_http_response');
    return { ok: false };
  }

  if (!response.ok) {
    console.warn('[telegram.relay]', operation, 'http_error', response.status);
    return { ok: false };
  }

  let data: RelayResult | null;
  try {
    data = await response.json() as RelayResult | null;
  } catch {
    console.warn('[telegram.relay]', operation, signal.aborted ? 'response_timeout' : 'invalid_json', response.status);
    return { ok: false };
  }

  const id = data?.result?.message_id;
  if (data?.ok === true && typeof id === 'number' && id > 0 && Number.isSafeInteger(id)) {
    console.info('[telegram.relay]', operation, 'accepted', response.status);
    return { ok: true, result: { message_id: id } };
  }
  const code = data?.error_code;
  if (data?.ok === false && typeof code === 'number' && Number.isInteger(code) && code >= 400 && code < 500) {
    console.warn('[telegram.relay]', operation, 'telegram_rejected', code);
    return { ok: false, error_code: code };
  }
  console.warn('[telegram.relay]', operation, 'unconfirmed_response', response.status);
  return { ok: false };
}
