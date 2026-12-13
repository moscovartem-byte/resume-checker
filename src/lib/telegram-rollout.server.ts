import { relaySettings } from './telegram-relay.server';

export function isTelegramExportEnabled(): boolean {
  return process.env['TELEGRAM_EXPORT_ENABLED'] === 'true'
    && Boolean(process.env['TELEGRAM_BOT_TOKEN']?.trim())
    && /^[A-Za-z0-9_]{5,32}$/.test(process.env['TELEGRAM_BOT_USERNAME'] ?? '')
    && relaySettings() !== null;
}

export function telegramExportStatus(request: Request): Response {
  if (request.method !== 'GET') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'GET' } });
  }
  return Response.json({ enabled: isTelegramExportEnabled() }, {
    headers: { 'Cache-Control': 'no-store' },
  });
}
