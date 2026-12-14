import { createServerFn } from '@tanstack/react-start';
import { z } from 'zod';
import { requireSupabaseAuth } from '@/integrations/supabase/auth-middleware';
import { MAX_TEXT_LENGTH } from '@/features/reports/model';

export const analyzeResume = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ resume: z.string().trim().min(1).max(MAX_TEXT_LENGTH), vacancy: z.string().trim().min(1).max(MAX_TEXT_LENGTH), isExample: z.boolean(), attemptId: z.uuid() }).parse(d))
  .handler(async ({ data, context }) => {
    const { runAnalysis } = await import('./reports.server');
    return runAnalysis(context.userId, data);
  });

export const getMetrics = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ isExample: z.boolean() }).parse(d))
  .handler(async ({ data, context }) => {
    const { readMetrics, readReportEngagement } = await import('./reports.server');
    const [analysis, engagement] = await Promise.all([
      readMetrics(context.userId, data.isExample),
      readReportEngagement(context.userId, data.isExample).catch(() => null),
    ]);
    return analysis ? { ...analysis, engagement } : null;
  });

export const trackReportAction = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({
    reportId: z.uuid(),
    action: z.enum(['advice_copied', 'report_downloaded', 'report_telegram_clicked']),
  }).parse(data))
  .handler(async ({ data, context }) => {
    const { recordReportAction } = await import('./reports.server');
    return recordReportAction(context.userId, data.reportId, data.action);
  });

export const prepareTelegramExport = createServerFn({ method: 'POST' })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({
    reportId: z.uuid(),
    pdf: z.string().min(8).max(4000000).regex(/^[A-Za-z0-9+/]+={0,2}$/),
  }).parse(data))
  .handler(async ({ data, context }) => {
    const { prepareTelegram } = await import('./telegram.server');
    return prepareTelegram(context.userId, data.reportId, data.pdf);
  });
