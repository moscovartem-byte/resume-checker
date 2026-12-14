import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { prepareTelegramExport } from '@/lib/reports.functions';
import { recordTelegramClick } from './download-metrics';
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
  const availability = useQuery({
    queryKey: ['telegram-export-availability'],
    queryFn: async ({ signal }) => {
      const response = await fetch('/api/telegram/status', { signal, cache: 'no-store' });
      if (!response.ok) return false;
      const result = await response.json() as { enabled?: unknown };
      return result.enabled === true;
    },
    staleTime: 30_000,
    retry: false,
  });
  if (!availability.isSuccess || availability.data !== true) return null;
  return <TelegramExportAction report={report} />;
}

function TelegramExportAction({ report }: { report: StoredReport }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [link, setLink] = useState('');

  async function prepare() {
    if (!link) recordTelegramClick(report.id);
    if (!window.confirm('Передать PDF этого отчёта в личный чат с Telegram-ботом? Ссылка действует 10 минут. Храните её у себя.')) return;
    setBusy(true);
    setMessage('');
    setLink('');
    let step: 'pdf' | 'request' = 'pdf';
    try {
      const blob = createReportPdf(report);
      if (blob.size > 3_000_000) {
        setMessage('PDF превышает 3 МБ. Используйте другой способ сохранения.');
        return;
      }
      const pdf = await readPdf(blob);
      step = 'request';
      const result = await prepareTelegramExport({ data: { reportId: report.id, pdf } });
      if (result.state === 'pending') {
        setLink(result.url);
        setMessage('Откройте бота и нажмите «Старт», чтобы получить PDF.');
      } else {
        setMessage(result.state === 'sent' ? 'PDF уже отправлен в Telegram.' : 'Отправка уже начата. Проверьте личный чат с ботом.');
      }
    } catch {
      console.warn('[telegram.export]', step);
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
