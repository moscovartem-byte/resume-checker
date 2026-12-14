import type { Report } from './model';

export function formatReportText(report: Report): string {
  const requirements = report.requirements.map((item, index) => [
    `${index + 1}. ${item.requirement} — ${item.status}`,
    item.quote && `Из резюме: «${item.quote}»`,
    item.explanation,
    `Рекомендация: ${item.advice}`,
    ...(item.parts ?? []).flatMap(part => [
      `  • ${part.requirement} — ${part.status}`,
      part.quote && `    Из резюме: «${part.quote}»`,
      `    ${part.explanation}`,
    ]),
  ].filter(Boolean).join('\n'));

  return [report.title, ...requirements].join('\n\n') + '\n';
}

export async function shareReportText(text: string): Promise<'shared' | 'cancelled' | 'unavailable'> {
  const file = new File([text], 'resume-checker-report.txt', { type: 'text/plain' });
  return shareReportFile(file);
}

export async function shareReportFile(file: File): Promise<'shared' | 'cancelled' | 'unavailable'> {
  if (!navigator.share || !navigator.canShare) return 'unavailable';

  try {
    const payload = { files: [file] };
    if (!navigator.canShare(payload)) return 'unavailable';

    await navigator.share(payload);
    return 'shared';
  } catch (error) {
    return error instanceof DOMException && error.name === 'AbortError' ? 'cancelled' : 'unavailable';
  }
}

export async function downloadReport(report: Report, format: 'txt' | 'pdf', onStart: () => void): Promise<void> {
  const file = format === 'pdf' ? await (await import('./pdf-export')).createReportPdf(report) : new Blob([formatReportText(report)], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(file);
  // Some previews and mobile browsers can ignore the download attribute.
  // Keep any fallback navigation inside the hidden frame.
  const frame = document.createElement('iframe');
  frame.name = `report-download-${crypto.randomUUID()}`;
  frame.title = 'Скачивание отчёта';
  frame.hidden = true;
  frame.setAttribute('sandbox', 'allow-downloads');

  const link = document.createElement('a');
  link.href = url;
  link.download = `resume-checker-report.${format}`;
  link.target = frame.name;
  link.hidden = true;
  link.addEventListener('click', event => event.stopPropagation(), { once: true });

  document.body.append(frame, link);
  try {
    // Persist the action before the browser opens its preview or share sheet.
    onStart();
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => {
      frame.remove();
      URL.revokeObjectURL(url);
    }, 30_000);
  }
}
