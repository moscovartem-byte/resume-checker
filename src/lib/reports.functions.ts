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
  .handler(async ({ data }) => {
    const { readMetrics } = await import('./reports.server');
    return readMetrics(data.isExample);
  });
