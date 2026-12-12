import { createHash } from 'node:crypto';

async function register() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  const origin = new URL(process.argv[2]);
  if (!token || origin.protocol !== 'https:' || origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash) {
    throw new Error('Укажите HTTPS-адрес тестового сайта и серверный TELEGRAM_BOT_TOKEN.');
  }
  const webhook = new URL('/api/telegram/webhook', origin).href;
  const secret = process.env.TELEGRAM_WEBHOOK_SECRET || createHash('sha256').update('resume-checker:webhook:' + token).digest('hex');
  const call = async (method, body = {}) => {
    const response = await fetch('https://api.telegram.org/bot' + token + '/' + method, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body), signal: AbortSignal.timeout(15000), redirect: 'error',
    });
    const data = await response.json();
    if (!response.ok || !data.ok) throw new Error('Ошибка Telegram при ' + method);
    return data.result;
  };
  const current = await call('getWebhookInfo');
  if (current.url && current.url !== webhook) throw new Error('У бота уже настроен другой webhook.');
  // Verify that the deployment checks the same secret before configuring delivery.
  const probe = (key) => fetch(webhook, {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Telegram-Bot-Api-Secret-Token': key },
    body: '{}', redirect: 'error', signal: AbortSignal.timeout(10000),
  });
  if ((await probe('')).status !== 403) throw new Error('Проверка защиты webhook не пройдена.');
  const valid = await probe(secret);
  if (!valid.ok || await valid.text() !== 'OK') throw new Error('Проверьте серверный секрет в тестовом окружении.');
  await call('setWebhook', { url: webhook, secret_token: secret, allowed_updates: ['message'] });
  if ((await call('getWebhookInfo')).url !== webhook) throw new Error('Telegram не подтвердил адрес.');
  console.log('Telegram подтвердил webhook тестового сайта.');
}

register().catch(error => {
  console.error(error instanceof Error ? error.message : 'Ошибка регистрации webhook');
  process.exitCode = 1;
});
