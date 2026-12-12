import { useState } from 'react';
import { Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { prepareTelegramExport } from '@/lib/reports.functions';
import { formatReportText } from './export';
import type { StoredReport } from './model';
import { createReportPdf } from './pdf-export';

function readPdf(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]!);
    reader.onerror = () => reject(new Error('Ошибка чтения PDF'));
    reader.readAsDataURL(blob);
  });
}

export function TelegramExport({ report }: { report: StoredReport }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [link, setLink] = useState('');

  async function prepare() {
    if (!window.confirm('Передать PDF этого отчёта в личный чат с Telegram-ботом? Ссылка действует 10 минут. Храните её у себя.')) return;
    setBusy(true);
    setMessage('');
    setLink('');
    try {
      const blob = createReportPdf(formatReportText(report));
      if (blob.size > 3_000_000) {
        setMessage('PDF превышает 3 МБ. Используйте другой способ сохранения.');
        return;
      }
      const result = await prepareTelegramExport({ data: { reportId: report.id, pdf: await readPdf(blob) } });
      if (result.state === 'pending') {
        setLink(result.url);
        setMessage('Откройте бота и нажмите «Старт», чтобы получить PDF.');
      } else {
        setMessage(result.state === 'sent' ? 'PDF уже отправлен в Telegram.' : 'Отправка уже начата. Проверьте личный чат с ботом.');
      }
    } catch {
      setMessage('Не удалось подготовить отправку. Попробуйте ещё раз или сохраните отчёт другим способом.');
    } finally {
      setBusy(false);
    }
  }

  return <div className="w-full space-y-2 print:hidden">
    <Button type="button" onClick={prepare} disabled={busy}>
      <Send size={16} aria-hidden="true" />
      {busy ? 'Готовим PDF…' : link ? 'Обновить ссылку' : 'Сохранить в Telegram'}
    </Button>
    <p className="report-action-feedback" role="status">{message}</p>
    {link && <a className="underline" href={link} target="_blank" rel="noopener noreferrer">Открыть Telegram</a>}
  </div>;
}
