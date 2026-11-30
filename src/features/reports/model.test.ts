import { describe, expect, it } from 'vitest';
import { calculateMetrics, exampleResume, validateReport, validateText, type MetricEvent } from './model';

const fixture = { title: 'Стажёр-аналитик', requirements: [
  { requirement: 'Python и pandas', status: 'Подтверждено', quote: 'Использовал Python и pandas для очистки данных и анализа продаж.', explanation: 'В учебном проекте описана работа с данными.', advice: 'Уточните задачи проекта, если можете подтвердить их.' },
  { requirement: 'SQL и оконные функции', status: 'Частично подтверждено', quote: 'Использовал SQL: SELECT, JOIN и GROUP BY для работы с учебной базой данных.', explanation: 'Оконные функции не упоминаются.', advice: 'Уточните работу с оконными функциями только если такой опыт есть.' },
  { requirement: 'Power BI', status: 'Не отражено', quote: '', explanation: 'Power BI не упоминается.', advice: 'Добавьте проект с Power BI только если он действительно был.' },
] };
describe('Input validation', () => {
  it('rejects empty and whitespace input', () => { expect(validateText('')).toBeDefined(); expect(validateText(' \n ')).toBeDefined(); });
  it('accepts the 20,000 character boundary and rejects 20,001 without changing text', () => {
    const text = 'a'.repeat(20001);
    expect(validateText('a'.repeat(20000))).toBeUndefined(); expect(validateText(text)).toBeDefined(); expect(text.length).toBe(20001);
  });
});
describe('Structured report and exact quotes', () => {
  it('accepts all three statuses with exact quotes including educational project experience', () => {
    expect(validateReport(fixture, exampleResume).requirements.map(r => r.status)).toEqual(['Подтверждено', 'Частично подтверждено', 'Не отражено']);
  });
  it('rejects a fabricated quote', () => {
    expect(() => validateReport({ ...fixture, requirements: [{ ...fixture.requirements[0], quote: 'Использовал оконные функции SQL.' }] }, exampleResume)).toThrow();
  });
  it('requires no quote for Не отражено', () => {
    expect(() => validateReport({ ...fixture, requirements: [{ ...fixture.requirements[2], quote: 'Английский язык — B1.' }] }, exampleResume)).toThrow();
  });
  it('rejects a confirmed requirement without evidence', () => {
    expect(() => validateReport({ ...fixture, requirements: [{ ...fixture.requirements[0], quote: '' }] }, exampleResume)).toThrow();
  });
  it('rejects invalid model JSON structure', () => { expect(() => validateReport({ text: 'hello' }, exampleResume)).toThrow(); });
});
describe('Unique-attempt metrics', () => {
  const events: MetricEvent[] = [
    { attemptId: '1', type: 'analysis_started', at: 0, isExample: false },
    { attemptId: '1', type: 'analysis_saved', at: 1000, isExample: false },
    { attemptId: '2', type: 'analysis_started', at: 0, isExample: false },
    { attemptId: '2', type: 'analysis_saved', at: 3000, isExample: false },
    { attemptId: '3', type: 'analysis_started', at: 0, isExample: false },
    { attemptId: '3', type: 'analysis_failed', at: 4000, isExample: false },
  ];
  it('two successes from three are 66.7% even when every event is duplicated', () => {
    const result = calculateMetrics([...events, ...events], false);
    expect(result.total).toBe(3); expect(result.saved).toBe(2); expect(result.successRate.toFixed(1)).toBe('66.7'); expect(result.failureRate.toFixed(1)).toBe('33.3');
  });
  it('uses median time between start and successful save', () => { expect(calculateMetrics(events, false).medianMs).toBe(2000); });
  it('keeps educational attempts separate', () => {
    const example: MetricEvent = { attemptId: 'demo', type: 'analysis_started', at: 0, isExample: true };
    expect(calculateMetrics([...events, example], false).total).toBe(3); expect(calculateMetrics([...events, example], true).total).toBe(1);
  });
  it('a retried attempt that eventually saves is successful, not also failed', () => {
    const result = calculateMetrics([...events, { attemptId: '3', type: 'analysis_saved', at: 5000, isExample: false }], false);
    expect(result.saved).toBe(3); expect(result.failed).toBe(0);
  });
  it('returns empty metrics when no attempts exist', () => { expect(calculateMetrics([], false)).toEqual({ total: 0, saved: 0, failed: 0, successRate: 0, failureRate: 0, medianMs: null }); });
});