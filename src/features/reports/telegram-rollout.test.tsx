import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { StoredReport } from './model';
import { ReportView } from './report-view';

vi.mock('@/lib/reports.functions', () => ({
  trackReportAction: vi.fn(),
  prepareTelegramExport: vi.fn(),
}));

const report: StoredReport = {
  id: '18a0fdbe-315d-452c-aa9c-603a95a65736',
  title: 'Учебный отчёт',
  createdAt: '2026-12-12T00:00:00Z',
  isExample: true,
  requirements: [{
    requirement: 'SQL',
    status: 'Не отражено',
    quote: '',
    explanation: 'В примере навык не указан.',
    advice: 'Уточнить опыт.',
  }],
};
const queryKey = ['telegram-export-availability'];

function renderReport() {
  const client = new QueryClient({ defaultOptions: { queries: { gcTime: 0 } } });
  render(<QueryClientProvider client={client}><ReportView report={report} /></QueryClientProvider>);
  return client;
}

function checkOrdinaryExports() {
  for (const name of ['Скачать PDF', 'Печатать отчёт']) {
    expect(screen.getByRole('button', { name })).toBeVisible();
  }
  expect(screen.queryByRole('button', { name: 'Скачать TXT' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Сохранить текст отчёта' })).not.toBeInTheDocument();
}

describe('Report export rollout', () => {
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it('leaves normal exports visible and hides Telegram if switched off', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ enabled: false })));
    const client = renderReport();
    await waitFor(() => expect(client.getQueryData(queryKey)).toBe(false));
    expect(screen.queryByRole('button', { name: 'Сохранить в Telegram' })).not.toBeInTheDocument();
    checkOrdinaryExports();
  });

  it('leaves normal exports visible if the status endpoint fails', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('network unreachable'); }));
    const client = renderReport();
    await waitFor(() => expect(client.getQueryState(queryKey)?.status).toBe('error'));
    expect(screen.queryByRole('button', { name: 'Сохранить в Telegram' })).not.toBeInTheDocument();
    checkOrdinaryExports();
  });

  it('adds Telegram without replacing the other export controls', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => Response.json({ enabled: true })));
    renderReport();
    expect(await screen.findByRole('button', { name: 'Сохранить в Telegram' })).toBeVisible();
    checkOrdinaryExports();
  });
});
