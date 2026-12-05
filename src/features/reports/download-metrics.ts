import { trackReportAction } from '@/lib/reports.functions';

const storagePrefix = 'resume-checker:pending-download:';
const pending = new Set<string>();
const requests = new Map<string, Promise<void>>();

function sendDownload(reportId: string): Promise<void> {
  const existing = requests.get(reportId);
  if (existing) return existing;

  const request = trackReportAction({
    data: { reportId, action: 'report_downloaded' },
    fetch: (url, init) => fetch(url, { ...init, keepalive: true }),
  }).then(() => {
    // A false result means this report is no longer accessible to this session.
    pending.delete(reportId);
    try {
      localStorage.removeItem(storagePrefix + reportId);
    } catch {
      // The in-memory queue also works when storage is blocked.
    }
  }).catch(() => {
    // Keep pending downloads for the next attempt.
  }).finally(() => {
    requests.delete(reportId);
  });

  requests.set(reportId, request);
  return request;
}

export function recordDownloadStart(reportId: string): void {
  pending.add(reportId);
  try {
    localStorage.setItem(storagePrefix + reportId, '1');
  } catch {
    // Continue sending when storage is blocked.
  }
  void sendDownload(reportId);
}

export async function flushDownloadMetrics(): Promise<void> {
  try {
    for (let index = 0; index < localStorage.length; index++) {
      const key = localStorage.key(index);
      if (key?.startsWith(storagePrefix)) pending.add(key.slice(storagePrefix.length));
    }
  } catch {
    // Continue with the in-memory queue when storage is blocked.
  }
  await Promise.all(Array.from(pending, sendDownload));
}
