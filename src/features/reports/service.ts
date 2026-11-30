import type { StoredReport } from './model';

// No fallback/demo analysis: both real and example requests must use the same configured service.
export class SetupRequiredError extends Error {
  constructor() { super('Сервис анализа ещё не подключён. Подключите resume-checker и обеспечьте доступ к серверным настройкам GigaChat. Ваш текст остался в полях — попробуйте снова после настройки.'); }
}
export async function analyze(_input: { resume: string; vacancy: string; isExample: boolean; attemptId: string }): Promise<StoredReport> {
  // Deliberately fail closed until the external backend is connected and the reviewed SQL is applied.
  await new Promise(resolve => setTimeout(resolve, 650));
  throw new SetupRequiredError();
}
export async function listReports(): Promise<StoredReport[]> { throw new SetupRequiredError(); }