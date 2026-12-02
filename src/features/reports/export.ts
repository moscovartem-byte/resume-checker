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

export function downloadReportText(report: Report): void {
  const url = URL.createObjectURL(new Blob([formatReportText(report)], { type: 'text/plain;charset=utf-8' }));
  // Some previews and mobile browsers can ignore the download attribute.
  // Keep any fallback navigation inside the hidden frame.
  const frame = document.createElement('iframe');
  frame.name = `report-download-${crypto.randomUUID()}`;
  frame.title = 'Скачивание отчёта';
  frame.hidden = true;
  frame.setAttribute('sandbox', 'allow-downloads');

  const link = document.createElement('a');
  link.href = url;
  link.download = 'resume-checker-report.txt';
  link.target = frame.name;
  link.hidden = true;
  link.addEventListener('click', event => event.stopPropagation(), { once: true });

  document.body.append(frame, link);
  try {
    link.click();
  } finally {
    link.remove();
    window.setTimeout(() => {
      frame.remove();
      URL.revokeObjectURL(url);
    }, 30_000);
  }
}
