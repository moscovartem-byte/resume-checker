import { getSupabase } from '@/integrations/supabase/test-client';
import { analyzeResume, getMetrics } from '@/lib/reports.functions';
import { flushDownloadMetrics } from './download-metrics';
import { reportSchema, type StoredReport } from './model';

export class AnalysisError extends Error {}

// Anonymous session: reports belong to this browser's account and are isolated by row-level security.
export async function ensureSession(): Promise<void> {
  const supabase = getSupabase();
  const { data } = await supabase.auth.getSession();
  if (data.session) return;
  const { error } = await supabase.auth.signInAnonymously();
  if (error) throw new AnalysisError(error.code === 'anonymous_provider_disabled'
    ? 'Анонимный вход отключён в resume-checker-test: включите Anonymous sign-ins в настройках авторизации.'
    : 'Не удалось создать сессию. Повторите попытку.');
}

export async function analyze(input: { resume: string; vacancy: string; isExample: boolean; attemptId: string }): Promise<StoredReport> {
  await ensureSession();
  const result = await analyzeResume({ data: input });
  if (!result.ok) throw new AnalysisError(result.error);
  return result.report;
}

export async function listReports(): Promise<StoredReport[]> {
  const supabase = getSupabase();
  const { data: session } = await supabase.auth.getSession();
  if (!session.session) return [];
  const { data, error } = await (supabase as unknown as { from: (t: string) => any }).from('reports')
    .select('id,created_at,is_example,report').order('created_at', { ascending: false }).limit(50);
  if (error) throw new AnalysisError('Не удалось загрузить историю.');
  return (data as Array<{ id: string; created_at: string; is_example: boolean; report: unknown }>).flatMap(row => {
    const parsed = reportSchema.safeParse(row.report);
    return parsed.success ? [{ ...parsed.data, id: row.id, createdAt: row.created_at, isExample: row.is_example }] : [];
  });
}

export async function loadMetrics(isExample: boolean) {
  await ensureSession();
  await flushDownloadMetrics();
  return getMetrics({ data: { isExample } });
}
