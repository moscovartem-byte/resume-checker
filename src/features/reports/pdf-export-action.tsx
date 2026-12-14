import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { recordDownloadStart } from './download-metrics';
import { downloadReport, shareReportFile } from './export';
import type { StoredReport } from './model';

function PreparedPdf({ file, reportId }: { file: File; reportId: string }) {
  const [link, setLink] = useState('');
  const [sharing, setSharing] = useState(false);
  const [shareUnavailable, setShareUnavailable] = useState(false);
  const canShare = !shareUnavailable && !!navigator.share && navigator.canShare?.({ files: [file] });

  useEffect(() => {
    const url = URL.createObjectURL(file);
    setLink(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function saveFile() {
    setSharing(true);
    try {
      const result = await shareReportFile(file);
      if (result === 'shared') recordDownloadStart(reportId);
      if (result === 'unavailable') setShareUnavailable(true);
    } finally {
      setSharing(false);
    }
  }

  return <div className="flex flex-wrap items-center gap-2">
    {canShare && <Button type="button" variant="outline" disabled={sharing} onClick={saveFile}>
      Сохранить или отправить PDF
    </Button>}
    {link && <Button asChild variant="outline">
      <a href={link} download={file.name} target="_blank" rel="noopener"
        onClick={() => recordDownloadStart(reportId)}>
        <Download size={16} aria-hidden="true" /> Скачать файл PDF
      </a>
    </Button>}
  </div>;
}

export function PdfExport({ report }: { report: StoredReport }) {
  const [file, setFile] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function prepare() {
    setBusy(true);
    setError('');
    try {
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

  if (file) return <PreparedPdf file={file} reportId={report.id} />;

  return <>
    <Button type="button" variant="outline" disabled={busy} onClick={prepare}>
      <Download size={16} aria-hidden="true" /> {busy ? 'Готовим PDF…' : 'Скачать PDF'}
    </Button>
    {error && <span role="alert">{error}</span>}
  </>;
}
