import { z } from 'zod';

export const MAX_TEXT_LENGTH = 20000;
export const statuses = ['Подтверждено', 'Частично подтверждено', 'Не отражено'] as const;
export const reportSchema = z.object({
  title: z.string().min(1).max(160),
  requirements: z.array(z.object({
    requirement: z.string().min(1).max(1000),
    status: z.enum(statuses),
    quote: z.string().max(3000),
    explanation: z.string().min(1).max(1500),
    advice: z.string().min(1).max(1500),
  })).min(1).max(40),
});
export type Report = z.infer<typeof reportSchema>;
export type StoredReport = Report & { id: string; createdAt: string; isExample: boolean };

export function validateText(text: string): string | undefined {
  if (!text.trim()) return 'Добавьте текст, чтобы начать проверку.';
  if (text.length > MAX_TEXT_LENGTH) return 'Текст слишком длинный. Максимум — 20 000 символов.';
  return undefined;
}

export function validateReport(value: unknown, resume: string): Report {
  const report = reportSchema.parse(value);
  for (const item of report.requirements) {
    if (item.status === 'Не отражено' && item.quote !== '') throw new Error('Для неподтверждённого требования цитата должна быть пустой.');
    if (item.status !== 'Не отражено' && (!item.quote.trim() || !resume.includes(item.quote))) throw new Error('Цитата не найдена в резюме.');
  }
  return report;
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

Ищем студента или начинающего специалиста в команду аналитики.

Требования:
— Python и pandas для обработки данных.
— SQL: JOIN, GROUP BY и оконные функции.
— Excel: формулы и сводные таблицы.
— Опыт создания дашбордов в Power BI.
— Умение работать в команде и представлять результаты.
— Английский язык на уровне B1 или выше.

Учебные проекты считаем опытом.`;