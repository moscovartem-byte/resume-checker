import { z } from 'zod';

export const MAX_TEXT_LENGTH = 20000;
export const statuses = ['Подтверждено', 'Частично подтверждено', 'Не отражено'] as const;
const requirementSchema = z.object({
  requirement: z.string().min(1).max(1000),
  status: z.enum(statuses),
  quote: z.string().max(3000),
  explanation: z.string().min(1).max(1500),
  advice: z.string().min(1).max(1500),
});
const requirementPartSchema = requirementSchema.pick({
  requirement: true, quote: true, explanation: true,
}).extend({ status: z.enum([statuses[0], statuses[2]]) });

export const reportSchema = z.object({
  title: z.string().min(1).max(160),
  requirements: z.array(requirementSchema.extend({
    parts: z.array(requirementPartSchema).min(2).max(8).optional(),
  })).min(1).max(40),
});
export type Report = z.infer<typeof reportSchema>;
export type Requirement = Report['requirements'][number];
export type RequirementStatus = Requirement['status'];
export type StoredReport = Report & { id: string; createdAt: string; isExample: boolean };

export function validateText(text: string): string | undefined {
  if (!text.trim()) return 'Добавьте текст, чтобы начать проверку.';
  if (text.length > MAX_TEXT_LENGTH) return 'Текст слишком длинный. Максимум — 20 000 символов.';
  return undefined;
}

function validateQuote<T extends Pick<Requirement, 'status' | 'quote' | 'explanation'>>(
  item: T, resume: string, recover: boolean,
): T {
  if (item.status === 'Не отражено') {
    if (item.quote.trim() !== '' && !recover) {
      throw new Error('Для неподтверждённого требования цитата должна быть пустой.');
    }
    return { ...item, quote: '' };
  }

  const quote = item.quote.trim();
  if (quote && resume.includes(quote)) return { ...item, quote };

  // Restore exact whitespace from the source when the model reflows a quote.
  if (quote) {
    const words = quote.split(/\s+/).map(word => word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
    const match = resume.match(new RegExp(words.join('\\s+'), 'u'))?.[0];
    if (match && match.length <= 3000) return { ...item, quote: match };
  }
  if (recover) return { ...item, status: statuses[2], quote: '', explanation: 'Не удалось проверить цитату в тексте резюме.' };
  throw new Error('Цитата не найдена в резюме.');
}

export function validateReport(
  value: unknown,
  resume: string,
  { requirePartsForPartial = false, recoverUnverifiedEvidence = false } = {},
): Report {
  const report = reportSchema.parse(value);
  const evidenceAdvice = 'Уточните этот пункт в резюме, если можете подтвердить его своим опытом.';
  const requirements = report.requirements.map(item => {
    if (!item.parts) {
      if (requirePartsForPartial && item.status === 'Частично подтверждено') {
        if (recoverUnverifiedEvidence) return { ...item, status: statuses[2], quote: '', explanation: 'Модель не указала, какие части требования подтверждаются.', advice: evidenceAdvice };
        throw new Error('У частично подтверждённого требования нужны составляющие.');
      }
      const checked = validateQuote(item, resume, recoverUnverifiedEvidence);
      return checked.status === item.status ? checked : { ...checked, advice: evidenceAdvice };
    }

    const parts = item.parts.map(part => validateQuote(part, resume, recoverUnverifiedEvidence));
    const supported = parts.filter(part => part.status === 'Подтверждено');
    const status = supported.length === parts.length
      ? statuses[0]
      : supported.length > 0 ? statuses[1] : statuses[2];

    const checked = { ...item, parts, status, quote: supported[0]?.quote ?? '' };
    if (recoverUnverifiedEvidence && (status !== item.status || parts.some((part, i) => part.status !== item.parts?.[i]?.status))) {
      return { ...checked, explanation: `Подтверждено по цитатам: ${supported.length} из ${parts.length} составляющих.`, advice: evidenceAdvice };
    }
    return checked;
  });
  return { ...report, requirements };
}

export function getPriorityFixes(requirements: Requirement[]): Requirement[] {
  return requirements.filter(item => item.status !== statuses[0]).slice(0, 3);
}

export type MetricEvent = { attemptId: string; type: 'analysis_started' | 'analysis_saved' | 'analysis_failed'; at: number; isExample: boolean };
export function calculateMetrics(events: MetricEvent[], isExample: boolean) {
  const attempts = new Map<string, MetricEvent[]>();
  for (const event of events.filter(e => e.isExample === isExample)) {
    const list = attempts.get(event.attemptId) ?? [];
    list.push(event);
    attempts.set(event.attemptId, list);
  }
  let total = 0, saved = 0, failed = 0;
  const times: number[] = [];
  for (const list of attempts.values()) {
    const start = list.filter(e => e.type === 'analysis_started').sort((a, b) => a.at - b.at)[0];
    if (!start) continue;
    total++;
    const success = list.filter(e => e.type === 'analysis_saved' && e.at >= start.at).sort((a,b) => a.at-b.at)[0];
    if (success) { saved++; times.push(success.at - start.at); }
    else if (list.some(e => e.type === 'analysis_failed')) failed++;
  }
  times.sort((a,b) => a-b);
  const middle = Math.floor(times.length / 2);
  const medianMs = times.length ? times.length % 2 ? times[middle] ?? 0 : ((times[middle-1] ?? 0) + (times[middle] ?? 0)) / 2 : null;
  return { total, saved, failed, successRate: total ? saved / total * 100 : 0, failureRate: total ? failed / total * 100 : 0, medianMs };
}

export const exampleResume = `Студент 3-го курса, направление «Прикладная информатика».

Учебный проект: анализ продаж интернет-магазина.
Использовал Python и pandas для очистки данных и анализа продаж. Подготовил графики в matplotlib и представил результаты команде.
Использовал SQL: SELECT, JOIN и GROUP BY для работы с учебной базой данных.
Работал в команде из трёх студентов, отвечал за подготовку данных.

Подработка: помощник администратора.
Вёл таблицы в Excel, использовал формулы SUM и IF.

Английский язык — B1.`;
export const exampleVacancy = `Стажёр-аналитик данных

Команда аналитики ищет стажёра для проверки выгрузок, подготовки отчётов по продажам и обсуждения выводов с командой.

Требования:
— Python и pandas для обработки данных.
— SQL: JOIN, GROUP BY и оконные функции.
— Excel: формулы и сводные таблицы.
— Опыт создания дашбордов в Power BI.
— Проверка качества выгрузок: поиск пропусков и дублей.
— Умение работать в команде и представлять результаты.
— Английский язык на уровне B1 или выше.

Учебные проекты считаем опытом.`;