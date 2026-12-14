import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { recordDownloadStart } from './download-metrics';
import { downloadReport, shareReportFile } from './export';
import type { StoredReport } from './model';

export function PdfExport({ report }: { report: StoredReport }) {
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const [link, setLink] = useState('');
  const [shareUnavailable, setShareUnavailable] = useState(false);
  const canShare = file && !shareUnavailable && !!navigator.share
    && navigator.canShare?.({ files: [file] });

  useEffect(() => {
    if (!file || canShare) return;
    const url = URL.createObjectURL(file);
    setLink(url);
    return () => URL.revokeObjectURL(url);
  }, [file, canShare]);

  async function savePdf() {
    setBusy(true);
    try {
      if (file) {
        const result = await shareReportFile(file);
        if (result === 'shared') recordDownloadStart(report.id);
        if (result === 'unavailable') setShareUnavailable(true);
        return;
      }
      setError('');
      if (window.matchMedia('(min-width: 48rem)').matches) {
        await downloadReport(report, 'pdf', () => recordDownloadStart(report.id));
        return;
      }
      const { createReportPdf } = await import('./pdf-export');
      const pdf = await createReportPdf(report);
      setFile(new File([pdf], 'resume-checker-report.pdf', { type: 'application/pdf' }));
    } catch {
      setError('Не удалось подготовить PDF. Попробуйте ещё раз.');
    } finally {
      setBusy(false);
    }
  }

  if (file && link && !canShare) {
    return <Button asChild variant="outline">
      <a href={link} download={file.name} target="_blank" rel="noopener"
        onClick={() => recordDownloadStart(report.id)}>
        <Download size={16} aria-hidden="true" /> Скачать файл PDF
      </a>
    </Button>;
  }

  const label = file && canShare
    ? 'Сохранить или отправить PDF'
    : busy || file ? 'Готовим PDF…' : 'Скачать PDF';

  return <>
    <Button type="button" variant="outline" disabled={busy || (!!file && !canShare)} onClick={savePdf}>
      <Download size={16} aria-hidden="true" /> {label}
    </Button>
    {error && <span role="alert">{error}</span>}
  </>;
}
