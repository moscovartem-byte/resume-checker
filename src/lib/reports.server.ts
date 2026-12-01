import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { GigaChatError } from '@/features/reports/gigachat.server';
import { validateReport, type StoredReport } from '@/features/reports/model';

const gigaChatErrors = [
  'configuration', 'input', 'tls', 'network', 'authorization', 'provider', 'invalid_response',
] as const;

async function analyzeWithGigaChat(resume: string, vacancy: string) {
  const { data, error } = await supabaseAdmin.functions.invoke('analyze-resume', {
    body: { resume, vacancy },
    signal: AbortSignal.timeout(140_000),
  });
  if (error) {
    const response = error.context;
    const body = response instanceof Response ? await response.json().catch(() => null) : null;
    const code = gigaChatErrors.find((candidate) => candidate === body?.error);
    throw new GigaChatError(code ?? 'provider');
  }

  try {
    return validateReport(data, resume);
  } catch {
    throw new GigaChatError('invalid_response');
  }
}

type Admin = { from: (t: string) => any; rpc: (f: string, a: Record<string, unknown>) => any };
const db = supabaseAdmin as unknown as Admin;

export type AnalyzeResult = { ok: true; report: StoredReport } | { ok: false; error: string; code: string };

export async function runAnalysis(userId: string, input: { resume: string; vacancy: string; isExample: boolean; attemptId: string }): Promise<AnalyzeResult> {
  const { attemptId, isExample } = input;
  const started = await db.from('events').insert({ attempt_id: attemptId, user_id: userId, is_example: isExample, event_type: 'analysis_started' });
  if (started.error && started.error.code !== '23505') return { ok: false, code: 'events', error: 'Не удалось начать попытку.' };
  const owner = await db.from('events').select('user_id,is_example').eq('attempt_id', attemptId).eq('event_type', 'analysis_started').single();
  if (owner.error || owner.data.user_id !== userId || owner.data.is_example !== isExample) return { ok: false, code: 'attempt', error: 'Попытка принадлежит другой сессии.' };
  try {
    const report = await analyzeWithGigaChat(input.resume, input.vacancy);
    const saved = await db.rpc('save_analysis_report', { p_attempt_id: attemptId, p_user_id: userId, p_is_example: isExample, p_title: report.title, p_report: report });
    if (saved.error) throw new Error('save');
    const row = await db.from('reports').select('created_at').eq('id', saved.data).single();
    return { ok: true, report: { ...report, id: saved.data as string, createdAt: row.data?.created_at ?? new Date().toISOString(), isExample } };
  } catch (error) {
    await db.from('events').insert({ attempt_id: attemptId, user_id: userId, is_example: isExample, event_type: 'analysis_failed' });
    const code = error instanceof GigaChatError ? error.code : 'save';
    console.error('[analysis] failed', code);
    return { ok: false, code, error: error instanceof GigaChatError ? error.message : 'Не удалось сохранить отчёт.' };
  }
}

export async function readMetrics(isExample: boolean) {
  const { data, error } = await db.rpc('analysis_metrics', { p_is_example: isExample });
  if (error) return null;
  const r = (data as Array<Record<string, number | null>>)[0];
  return r ? { attempts: Number(r['attempts']), saved: Number(r['saved']), failed: Number(r['failed']), successRate: Number(r['success_rate']), failureRate: Number(r['failure_rate']), medianMs: r['median_ms'] == null ? null : Number(r['median_ms']) } : null;
}
