import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { recordReportAction } from './reports.server';

// Table is created through Lovable from the reviewed draft, not client-accessible.
const db = supabaseAdmin as unknown as { from: (table: string) => any };
const table = () => db.from('telegram_exports');
const hash = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))), b => b.toString(16).padStart(2, '0')).join('');
const now = () => new Date().toISOString();
const config = () => {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const username = process.env.TELEGRAM_BOT_USERNAME;
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET;
  if (!token || !username || !/^[A-Za-z0-9_]+$/.test(username) || !secret) throw new Error('Telegram пока не настроен.');
  return { token, username, secret };
};

export async function prepareTelegram(userId: string, reportId: string, pdf: string) {
  const { username } = config();
  const owned = await db.from('reports').select('id').eq('id', reportId).eq('user_id', userId).maybeSingle();
  if (owned.error || !owned.data) throw new Error('Отчёт недоступен.');
  if (!pdf.startsWith('JVBERi0') || pdf.length > 4000000) throw new Error('Некорректный PDF или слишком большой файл.');
  const code = crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', '');
  const patch = { token_hash: await hash(code), expires_at: new Date(Date.now() + 600000).toISOString(), pdf_base64: pdf, state: 'pending', error_code: null, updated_at: now() };
  const existing = await table().select('state,token_hash').eq('report_id', reportId).maybeSingle();
  if (existing.error) throw new Error('Не удалось подготовить отправку.');
  if (existing.data?.state === 'sent') return { state: 'sent' as const };
  if (['sending','unknown'].includes(existing.data?.state)) return { state: 'unknown' as const };
  const result = existing.data
    ? await table().update(patch).eq('report_id', reportId).eq('user_id', userId).eq('token_hash', existing.data.token_hash).in('state', ['pending','failed']).select('report_id').maybeSingle()
    : await table().insert({ ...patch, user_id: userId, report_id: reportId }).select('report_id').single();
  if (result.error || !result.data) throw new Error('Не удалось подготовить отправку. Повторите попытку.');
  return { state: 'pending' as const, url: 'https://t.me/' + username + '?start=' + code };
}

export async function telegramWebhook(request: Request): Promise<Response> {
  const { token, secret } = config();
  if (request.method !== 'POST' || request.headers.get('X-Telegram-Bot-Api-Secret-Token') !== secret) return new Response('Forbidden', { status: 403 });
  const update = await request.json() as { message?: { text?: string; chat?: { id: number; type: string } } };
  const msg = update.message;
  const code = /^\/start ([a-f0-9]{64})$/.exec(msg?.text ?? '')?.[1];
  if (!msg?.chat || msg.chat.type !== 'private' || !code) return new Response('OK');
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
  const tokenHash = await hash(code);
  const found = await table().select('*').eq('token_hash', tokenHash).maybeSingle();
  if (found.error) return new Response('Retry', { status: 503 });
  const row = found.data;
  if (!row || (row.chat_id && row.chat_id !== chat)) return reply('Ссылка недействительна. Откройте отчёт на сайте.');
  if (row.state === 'sent') return reply('Отчёт уже отправлен.');
  if (row.state === 'sending' || row.state === 'unknown') return reply('Отправка уже начата. Проверьте чат; повторная отправка отключена во избежание дублей.');
  if (row.expires_at <= now()) {
    await table().update({ pdf_base64: null }).eq('token_hash', tokenHash).in('state', ['pending','failed']);
    return reply('Ссылка истекла. Создайте новую на сайте.');
  }
  const claim = await table().update({ state: 'sending', chat_id: chat, updated_at: now() }).eq('token_hash', tokenHash).in('state', ['pending','failed']).gt('expires_at', now()).select('report_id,pdf_base64,user_id').maybeSingle();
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
      await finish({ state: result.error_code && result.error_code < 500 ? 'failed' : 'unknown', error_code: 'telegram_rejected' });
      return reply('Не удалось подтвердить отправку. При явном отказе повторите команду.');
    }
    await finish({ state: 'sent', message_id: result.result.message_id, pdf_base64: null, error_code: null });
    await recordReportAction(claim.data.user_id, claim.data.report_id, 'report_downloaded').catch(() => undefined);
    return new Response('OK');
  } catch {
    await finish({ state: 'unknown', error_code: 'uncertain_delivery' }).catch(() => undefined);
    return reply('Не удалось подтвердить доставку. Проверьте чат. Автоматический повтор отключён.');
  }
}
