// Deploy only as the Telegram callback Edge Function after an independent review.
// The hosted site still produces tokens and saves owned PDFs in telegram_exports.
type Env = (key: string) => string | undefined;
declare const Deno: { env: { get: Env }; serve(handler: (request: Request) => Promise<Response>): unknown };
type Row = { state: 'pending' | 'sending' | 'unknown' | 'sent' | 'failed'; chat_id: string | null; expires_at: string };
const response = (body: string, status = 200) =>
  new Response(body, { status, headers: { 'Cache-Control': 'no-store', ...(status === 405 ? { Allow: 'POST' } : {}) } });
const bytes = (s: string) => new TextEncoder().encode(s);
async function digest(s: string) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes(s)));
}
async function authorized(got: string | null, want: string) {
  if (!got || !/^[A-Za-z0-9_-]{1,256}$/.test(got)) return false;
  const [a, b] = await Promise.all([digest(got), digest(want)]);
  let mask = 0;
  for (let i = 0; i < a.length; i++) mask |= a[i] ^ b[i];
  return mask === 0;
}
const tokenHash = async (s: string) => Array.from(await digest(s), b => b.toString(16).padStart(2, '0')).join('');

function settings(env: Env) {
  const ref = env('TELEGRAM_EDGE_PROJECT_REF') ?? '';
  const origin = env('SUPABASE_URL');
  const apiKey = env('SUPABASE_SERVICE_ROLE_KEY');
  const botToken = env('TELEGRAM_BOT_TOKEN')?.trim() ?? '';
  const webhookSecret = env('TELEGRAM_WEBHOOK_SECRET') ?? '';
  if (!/^[a-z0-9]{20}$/.test(ref) || !apiKey || !origin
      || !/^\d{7,15}:[A-Za-z0-9_-]{33,45}$/.test(botToken)
      || !/^[A-Za-z0-9_-]{32,256}$/.test(webhookSecret)) return null;
  const expected = 'https://' + ref + '.supabase.co';
  if (origin !== expected && origin !== expected + '/') return null;
  return { origin: expected, apiKey, botToken, webhookSecret };
}

async function readUpdate(req: Request): Promise<unknown> {
  if (!req.headers.get('content-type')?.toLowerCase().startsWith('application/json') || !req.body) return null;
  const reader = req.body.getReader();
  let total = 0, contents = '';
  const decoder = new TextDecoder('utf-8', { fatal: true });
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      total += chunk.value.length;
      if (total > 65536) { await reader.cancel(); return null; }
      contents += decoder.decode(chunk.value, { stream: true });
    }
    return JSON.parse(contents + decoder.decode());
  } catch { return null; }
  finally { reader.releaseLock(); }
}

type SendResult = { kind: 'sent'; id: number } | { kind: 'rejected'; code: number } | { kind: 'unconfirmed' };

export function telegramEdgeWebhook(env: Env, outbound: typeof fetch = fetch, clock = () => new Date()) {
  return async (request: Request): Promise<Response> => {
    if (request.method !== 'POST') return response('Method not allowed', 405);
    if (env('TELEGRAM_EDGE_ENABLED') !== 'true') return response('Not found', 404);
    const cfg = settings(env);
    if (!cfg) return response('Unavailable', 503);
    if (!await authorized(request.headers.get('X-Telegram-Bot-Api-Secret-Token'), cfg.webhookSecret)) return response('Forbidden', 403);
    const update = await readUpdate(request) as { message?: { text?: unknown; chat?: { id?: unknown; type?: unknown } } } | null;
    const msg = update?.message;
    const id = msg?.chat?.id;
    if (!msg || msg.chat?.type !== 'private' || typeof id !== 'number' || id < 1
        || !Number.isSafeInteger(id) || typeof msg.text !== 'string') return response('OK');
    const chat = String(id);
    const code = /^\/start ([a-f0-9]{64})$/.exec(msg.text)?.[1];

    async function telegram(method: 'sendMessage' | 'sendDocument', field: string): Promise<SendResult> {
      const form = new FormData();
      form.set('chat_id', chat);
      try {
        if (method === 'sendMessage') form.set('text', field);
        else {
          if (typeof field !== 'string' || field.length > 4000000 || !field.startsWith('JVBERi0')
              || !/^[A-Za-z0-9+/]+={0,2}$/.test(field)) return { kind: 'unconfirmed' };
          const data = Uint8Array.from(atob(field), c => c.charCodeAt(0));
          form.set('document', new Blob([data], { type: 'application/pdf' }), 'resume-checker-report.pdf');
        }
        const remote = await outbound('https://api.telegram.org/bot' + cfg!.botToken + '/' + method, {
          method: 'POST', body: form, redirect: 'error', signal: AbortSignal.timeout(15000),
        });
        const json = await remote.json();
        const mid = json?.result?.message_id;
        const error = json?.error_code;
        if (remote.ok && json?.ok === true && Number.isSafeInteger(mid) && mid > 0) return { kind: 'sent', id: mid };
        if (json?.ok === false && Number.isInteger(error) && error >= 400 && error < 500) return { kind: 'rejected', code: error };
      } catch { /* Errors can contain credentials: never retain raw details. */ }
      return { kind: 'unconfirmed' };
    }

    const tell = async (text: string) => { await telegram('sendMessage', text); return response('OK'); };
    if (!code) return (msg.text === '/start' || msg.text === '/help')
      ? tell('Откройте сохранённый отчёт в Resume Checker и нажмите «Сохранить в Telegram».')
      : response('OK');

    const token = await tokenHash(code);
    async function table<T>(filter: Record<string, string>, patch?: Record<string, unknown>): Promise<T[]> {
      const endpoint = new URL('/rest/v1/telegram_exports', cfg!.origin);
      endpoint.search = new URLSearchParams({ token_hash: 'eq.' + token, ...filter }).toString();
      const headers = new Headers({ apikey: cfg!.apiKey, Authorization: 'Bearer ' + cfg!.apiKey });
      if (patch) {
        headers.set('Content-Type', 'application/json');
        headers.set('Prefer', 'return=representation');
      }
      const remote = await outbound(endpoint, {
        method: patch ? 'PATCH' : 'GET', headers, body: patch ? JSON.stringify(patch) : undefined,
        redirect: 'error', signal: AbortSignal.timeout(5000),
      });
      if (!remote.ok) throw new Error('database request failed');
      const rows = await remote.json();
      if (!Array.isArray(rows) || rows.length > 1) throw new Error('invalid database result');
      return rows as T[];
    }
    let row: Row | undefined;
    let pdf: string | undefined;
    try {
      [row] = await table<Row>({ select: 'state,chat_id,expires_at' });
      if (!row || (row.chat_id && row.chat_id !== chat)) return tell('Ссылка недействительна. Откройте отчёт на сайте.');
      if (row.state === 'sent') return tell('Отчёт уже отправлен.');
      if (row.state === 'sending' || row.state === 'unknown') {
        return tell('Отправка уже начата. Проверьте чат; повторная отправка отключена во избежание дублей.');
      }
      const now = clock().toISOString();
      if (!(Date.parse(row.expires_at) > Date.parse(now))) {
        await table({ select: 'state', state: 'in.(pending,failed)' }, { pdf_base64: null });
        return tell('Ссылка истекла. Создайте новую на сайте.');
      }
      const [claim] = await table<{ pdf_base64: string }>({
        select: 'pdf_base64', state: 'in.(pending,failed)', expires_at: 'gt.' + now,
        or: '(chat_id.is.null,chat_id.eq.' + chat + ')',
      }, { state: 'sending', chat_id: chat, updated_at: now });
      if (!claim) return tell('Отправка уже обрабатывается.');
      pdf = claim.pdf_base64;
    } catch {
      console.warn('[telegram.edge]', 'claim_unavailable');
      return response('Retry', 503);
    }

    // Never tell Telegram to repeat the update after an outbound delivery attempt.
    // If recording fails, a still-claimed operation cannot send a second document.
    const delivery = await telegram('sendDocument', pdf ?? '');
    const outcome = delivery.kind === 'sent'
      ? { state: 'sent', message_id: delivery.id, pdf_base64: null, error_code: null }
      : delivery.kind === 'rejected'
        ? { state: 'failed', error_code: 'telegram_' + delivery.code }
        : { state: 'unknown', pdf_base64: null, error_code: 'uncertain_delivery' };
    try {
      const written = await table({ select: 'state', state: 'eq.sending', chat_id: 'eq.' + chat },
        { ...outcome, updated_at: clock().toISOString() });
      if (written.length !== 1) throw new Error('unconfirmed database write');
    } catch {
      console.warn('[telegram.edge]', 'outcome_write_unconfirmed');
      return response('OK');
    }
    if (delivery.kind === 'sent') return response('OK');
    if (delivery.kind === 'rejected') return tell('Telegram отклонил файл. Откройте ссылку ещё раз, чтобы повторить.');
    return tell('Не удалось подтвердить доставку. Проверьте чат; автоматического повтора не будет.');
  };
}

if ((import.meta as ImportMeta & { main?: boolean }).main) Deno.serve(telegramEdgeWebhook(key => Deno.env.get(key)));
