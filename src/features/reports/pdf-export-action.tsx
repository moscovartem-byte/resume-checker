import { useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { recordDownloadStart } from './download-metrics';
import { downloadReport, shareReportFile } from './export';
import type { StoredReport } from './model';

// A native navigation lets the browser handle Content-Disposition as a download.
function downloadMobilePdf(pdf: Blob, onStart: () => void) {
  const form = document.createElement('form');
  form.method = 'post';
  form.action = '/api/reports/download-pdf';
  form.enctype = 'multipart/form-data';
  form.hidden = true;
  form.addEventListener('formdata', (event) => {
    event.formData.set('pdf', pdf, 'resume-checker-report.pdf');
  }, { once: true });

  document.body.append(form);
  try {
    onStart();
    form.submit();
  } finally {
    window.setTimeout(() => form.remove(), 30_000);
  }
}

export function PdfExport({ report }: { report: StoredReport }) {
  const [pdf, setPdf] = useState<File>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function savePdf() {
    setError('');
    setBusy(true);
    const onStart = () => recordDownloadStart(report.id);
    try {
      if (window.matchMedia('(min-width: 48rem) and (pointer: fine)').matches) {
        await downloadReport(report, 'pdf', onStart);
      } else {
        const { createReportPdf } = await import('./pdf-export');
        const rendered = await createReportPdf(report);
        setPdf(new File([rendered], 'resume-checker-report.pdf', { type: 'application/pdf' }));
      }
    } catch {
      setError('Не удалось скачать PDF. Попробуйте ещё раз.');
    } finally {
      setBusy(false);
    }
  }

  function downloadFile(file: File) {
    setError('');
    if (file.size > 3_000_000) {
      setError('PDF слишком большой для скачивания на телефоне.');
      return;
    }
    downloadMobilePdf(file, () => recordDownloadStart(report.id));
  }

  async function shareFile(file: File) {
    setError('');
    setBusy(true);
    try {
      const result = await shareReportFile(file);
      if (result === 'shared') recordDownloadStart(report.id);
      if (result === 'unavailable') {
        setError('Этот браузер не может поделиться файлом. Скачайте PDF и прикрепите его в нужном приложении.');
      }
    } finally {
      setBusy(false);
    }
  }

  if (pdf) return <>
    <DropdownMenu defaultOpen modal={false}>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="outline" disabled={busy}>
          <Download size={16} aria-hidden="true" /> Действия с PDF
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem onSelect={() => downloadFile(pdf)}>Скачать файл PDF</DropdownMenuItem>
        <DropdownMenuItem onSelect={() => void shareFile(pdf)}>Поделиться файлом PDF</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
    {error && <span role="alert">{error}</span>}
  </>;

  return <>
    <Button type="button" variant="outline" disabled={busy} onClick={savePdf}>
      <Download size={16} aria-hidden="true" />
      {busy ? 'Готовим PDF…' : 'Скачать PDF'}
    </Button>
    {error && <span role="alert">{error}</span>}
  </>;
}
