import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { isTelegramExportEnabled } from './telegram-rollout.server';

// Table is created through Lovable from the reviewed draft, not client-accessible.
const db = supabaseAdmin as unknown as { from: (table: string) => any };
const table = () => db.from('telegram_exports');
const hash = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), b => b.toString(16).padStart(2, '0')).join('');
const now = () => new Date().toISOString();
function botToken() {
  const token = process.env['TELEGRAM_BOT_TOKEN'];
  if (!token) throw new Error('Telegram пока не настроен.');
  return token;
}

type PrepareFailure =
  | 'disabled' | 'configuration' | 'report-query' | 'report-unavailable'
  | 'invalid-pdf' | 'export-query' | 'telegram-request' | 'telegram-response'
  | 'export-save';

function rejectPreparation(step: PrepareFailure, message: string): never {
  // Do not log request data, upstream error messages, credentials, or identifiers.
  console.warn('[telegram.prepare]', step);
  throw new Error(message);
}

async function prepareStep<T>(step: PrepareFailure, message: string, run: () => T | PromiseLike<T>): Promise<T> {
  try {
    return await run();
  } catch {
    return rejectPreparation(step, message);
  }
}

async function botUsername(token: string): Promise<string> {
  const configured = process.env['TELEGRAM_BOT_USERNAME'];
  if (configured && /^[A-Za-z0-9_]+$/.test(configured)) return configured;
  const response = await prepareStep('telegram-request', 'Telegram временно недоступен.', () =>
    fetch('https://api.telegram.org/bot' + token + '/getMe', {
      redirect: 'error', signal: AbortSignal.timeout(8000),
    }));
  const bot = await prepareStep('telegram-response', 'Telegram пока не настроен.', () =>
    response.json()) as { ok?: boolean; result?: { username?: string } } | null;
  const username = bot?.result?.username;
  if (!response.ok || !bot?.ok || typeof username !== 'string' || !/^[A-Za-z0-9_]+$/.test(username)) {
    return rejectPreparation('telegram-response', 'Telegram пока не настроен.');
  }
  return username;
}

export async function prepareTelegram(userId: string, reportId: string, pdf: string) {
  if (!isTelegramExportEnabled()) return rejectPreparation('disabled', 'Экспорт в Telegram выключен.');
  const token = await prepareStep('configuration', 'Telegram пока не настроен.', botToken);
  const owned = await prepareStep('report-query', 'Отчёт недоступен.', () =>
    db.from('reports').select('id').eq('id', reportId).eq('user_id', userId).maybeSingle());
  if (owned.error) return rejectPreparation('report-query', 'Отчёт недоступен.');
  if (!owned.data) return rejectPreparation('report-unavailable', 'Отчёт недоступен.');
  if (!pdf.startsWith('JVBERi0') || pdf.length > 4000000) {
    return rejectPreparation('invalid-pdf', 'Некорректный PDF или слишком большой файл.');
  }
  const code = crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '');
  const patch = { token_hash: await hash(code), expires_at: new Date(Date.now() + 600000).toISOString(), pdf_base64: pdf, state: 'pending', error_code: null, updated_at: now() };
  const existing = await prepareStep('export-query', 'Не удалось подготовить отправку.', () =>
    table().select('state,token_hash').eq('report_id', reportId).maybeSingle());
  if (existing.error) return rejectPreparation('export-query', 'Не удалось подготовить отправку.');
  if (existing.data?.state === 'sent') return { state: 'sent' as const };
  if (['sending','unknown'].includes(existing.data?.state)) return { state: 'unknown' as const };
  const username = await botUsername(token);
  const saveError = 'Не удалось подготовить отправку. Повторите попытку.';
  const result = await prepareStep('export-save', saveError, () => existing.data
    ? table().update(patch).eq('report_id', reportId).eq('user_id', userId).eq('token_hash', existing.data.token_hash).in('state', ['pending','failed']).select('report_id').maybeSingle()
    : table().insert({ ...patch, user_id: userId, report_id: reportId }).select('report_id').single());
  if (result.error || !result.data) return rejectPreparation('export-save', saveError);
  return { state: 'pending' as const, url: 'https://t.me/' + username + '?start=' + code };
}

export async function telegramWebhook(request: Request): Promise<Response> {
  if (!isTelegramExportEnabled()) return new Response('Not found', { status: 404 });
  if (request.method !== 'POST') return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST' } });
  const token = botToken();
  const secret = process.env['TELEGRAM_WEBHOOK_SECRET'] || await hash('resume-checker:webhook:' + token);
  if (request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== secret) return new Response('Forbidden', { status: 403 });
  const update = await request.json() as { message?: { text?: string; chat?: { id: number; type: string } } };
  const msg = update.message;
  const code = /^\/start ([a-f0-9]{64})$/.exec(msg?.text ?? '')?.[1];
  if (!msg?.chat || msg.chat.type !== 'private' || !Number.isSafeInteger(msg.chat.id)) return new Response('OK');
  const chat = String(msg.chat.id);
  const api = async (method: string, body: FormData) => {
    const response = await fetch('https://api.telegram.org/bot' + token + '/' + method, { method: 'POST', body, signal: AbortSignal.timeout(20000), redirect: 'error' });
    return await response.json() as { ok: boolean; result?: { message_id: number }; error_code?: number };
  };
  const reply = async (text: string) => {
    const form = new FormData(); form.set('chat_id', chat); form.set('text', text);
    await api('sendMessage', form).catch(() => undefined);
    return new Response('OK');
  };
  if (!code) return (msg.text === '/start' || msg.text === '/help')
    ? reply('Откройте сохранённый отчёт в Resume Checker и нажмите «Сохранить в Telegram».')
    : new Response('OK');
  const tokenHash = await hash(code);
  const found = await table().select('state,chat_id,expires_at').eq('token_hash', tokenHash).maybeSingle();
  if (found.error) return new Response('Retry', { status: 503 });
  const row = found.data;
  if (!row || (row.chat_id && row.chat_id !== chat)) return reply('Ссылка недействительна. Откройте отчёт на сайте.');
  if (row.state === 'sent') return reply('Отчёт уже отправлен.');
  if (row.state === 'sending' || row.state === 'unknown') return reply('Отправка уже начата. Проверьте чат; повторная отправка отключена во избежание дублей.');
  if (row.expires_at <= now()) {
    await table().update({ pdf_base64: null }).eq('token_hash', tokenHash).in('state', ['pending','failed']);
    return reply('Ссылка истекла. Создайте новую на сайте.');
  }
  const claim = await table().update({ state: 'sending', chat_id: chat, updated_at: now() }).eq('token_hash', tokenHash).or('chat_id.is.null,chat_id.eq.' + chat).in('state', ['pending','failed']).gt('expires_at', now()).select('pdf_base64').maybeSingle();
  if (claim.error) return new Response('Retry', { status: 503 });
  if (!claim.data) return reply('Отправка уже обрабатывается.');
  const finish = async (patch: Record<string, unknown>) => {
    const result = await table().update({ ...patch, updated_at: now() }).eq('token_hash', tokenHash).eq('state', 'sending');
    if (result.error) throw new Error('delivery status unavailable');
  };
  try {
    const form = new FormData();
    form.set('chat_id', chat);
    const bytes = Uint8Array.from(atob(claim.data.pdf_base64), c => c.charCodeAt(0));
    form.set('document', new Blob([bytes], { type: 'application/pdf' }), 'resume-checker-report.pdf');
    const result = await api('sendDocument', form);
    if (!result.ok || !result.result?.message_id) {
      if (result.error_code && result.error_code >= 400 && result.error_code < 500) {
        await finish({ state: 'failed', error_code: 'telegram_' + result.error_code });
        return reply('Telegram отклонил файл. Откройте ссылку ещё раз, чтобы повторить.');
      }
      await finish({ state: 'unknown', pdf_base64: null, error_code: 'uncertain_delivery' });
      return reply('Не удалось подтвердить доставку. Проверьте чат.');
    }
    await finish({ state: 'sent', message_id: result.result.message_id, pdf_base64: null, error_code: null });
    return new Response('OK');
  } catch {
    await finish({ state: 'unknown', pdf_base64: null, error_code: 'uncertain_delivery' }).catch(() => undefined);
    return reply('Не удалось подтвердить доставку. Проверьте чат. Автоматический повтор отключён.');
  }
}
