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
