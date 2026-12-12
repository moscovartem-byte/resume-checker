// Deploy only as the server-to-server "telegram-relay" Edge Function.
type GetSecret = (key: string) => string | undefined;
declare const Deno: { env: { get: GetSecret }; serve(handler: (request: Request) => Promise<Response>): unknown };
const limit = 4_010_000;
const allowedPdf = /^[A-Za-z0-9+/]+={0,2}$/;
const reply = (x: object, status = 200) =>
  Response.json(x, { status, headers: { 'Cache-Control': 'no-store' } });

function authorized(value: string | null, secret: string | undefined) {
  if (!secret || !/^[a-f0-9]{64}$/.test(secret) || !value || value.length !== secret.length) return false;
  let different = 0;
  for (let i = 0; i < secret.length; i++) different |= secret.charCodeAt(i) ^ value.charCodeAt(i);
  return different === 0;
}

async function parseBody(request: Request) {
  if (!request.headers.get('content-type')?.startsWith('application/json') || !request.body) return null;
  const reader = request.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0;
  let body = '';
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > limit) { await reader.cancel(); return null; }
      body += decoder.decode(chunk.value, { stream: true });
    }
    const value: unknown = JSON.parse(body + decoder.decode());
    return value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : null;
  } catch { return null; }
  finally { reader.releaseLock(); }
}

export function relayHandler(env: GetSecret, outbound: typeof fetch = fetch) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') return reply({}, 405);
    if (!authorized(request.headers.get('x-telegram-relay-secret'), env('TELEGRAM_RELAY_SECRET'))) return reply({}, 403);
    const token = env('TELEGRAM_BOT_TOKEN')?.trim() ?? '';
    if (!/^\d{7,15}:[A-Za-z0-9_-]{33,45}$/.test(token)) return reply({ ok: false }, 503);
    const payload = await parseBody(request);
    if (!payload || typeof payload['chat'] !== 'string' || !/^[1-9]\d{0,14}$/.test(payload['chat'])) return reply({}, 400);
    const method = payload['method'];
    const form = new FormData();
    form.set('chat_id', payload['chat']);
    if (method === 'sendDocument') {
      const pdf = payload['pdf'];
      if (typeof pdf !== 'string' || pdf.length > 4_000_000 || !pdf.startsWith('JVBERi0') || !allowedPdf.test(pdf)) return reply({}, 400);
      let bytes: Uint8Array<ArrayBuffer>;
      try { bytes = Uint8Array.from(atob(pdf), c => c.charCodeAt(0)); } catch { return reply({}, 400); }
      form.set('document', new Blob([bytes], { type: 'application/pdf' }), 'resume-checker-report.pdf');
    } else if (method === 'sendMessage') {
      const message = payload['message'];
      if (typeof message !== 'string' || !message.length || message.length > 512) return reply({}, 400);
      form.set('text', message);
    } else return reply({}, 400);
    try {
      const r = await outbound('https://api.telegram.org/bot' + token + '/' + method, {
        method: 'POST', body: form, signal: AbortSignal.timeout(15000), redirect: 'error',
      });
      const data = await r.json();
      const id = data?.result?.message_id;
      if (r.ok && data?.ok === true && Number.isSafeInteger(id) && id > 0) return reply({ ok: true, result: { message_id: id } });
      const code = data?.error_code;
      if (data?.ok === false && Number.isInteger(code) && code >= 400 && code < 500) return reply({ ok: false, error_code: code });
    } catch { /* No external error, URL, credential, or payload is written to logs. */ }
    return reply({ ok: false }, 502);
  };
}

if ((import.meta as ImportMeta & { main?: boolean }).main) Deno.serve(relayHandler((key) => Deno.env.get(key)));
