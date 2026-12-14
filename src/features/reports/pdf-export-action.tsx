import { useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { recordDownloadStart } from './download-metrics';
import { downloadReport } from './export';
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
  const [pdf, setPdf] = useState<Blob>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function savePdf() {
    setError('');
    setBusy(true);
    const onStart = () => recordDownloadStart(report.id);
    try {
      if (pdf) {
        downloadMobilePdf(pdf, onStart);
      } else if (window.matchMedia('(min-width: 48rem) and (pointer: fine)').matches) {
        await downloadReport(report, 'pdf', onStart);
      } else {
        const { createReportPdf } = await import('./pdf-export');
        const rendered = await createReportPdf(report);
        if (rendered.size > 3_000_000) {
          setError('PDF слишком большой для скачивания на телефоне.');
          return;
        }
        setPdf(rendered);
      }
    } catch {
      setError('Не удалось скачать PDF. Попробуйте ещё раз.');
    } finally {
      setBusy(false);
    }
  }

  return <>
    <Button type="button" variant="outline" disabled={busy} onClick={savePdf}>
      <Download size={16} aria-hidden="true" />
      {busy ? 'Готовим PDF…' : pdf ? 'Скачать файл PDF' : 'Скачать PDF'}
    </Button>
    {error && <span role="alert">{error}</span>}
  </>;
}
