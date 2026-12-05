import { useId, useState } from 'react';
import { ArrowUpRight, Check, ChevronDown, Copy, Download, Quote } from 'lucide-react';
import { trackReportAction } from '@/lib/reports.functions';
import { downloadReport } from './export';
import { Button } from '@/components/ui/button';
import { getPriorityFixes, statuses, type Requirement, type RequirementStatus, type StoredReport } from './model';

function StatusLabel({ status }: { status: RequirementStatus }) {
  return <span className={`status-label status-${statuses.indexOf(status)}`}>{status}</span>;
}

function Evidence({ quote, explanation }: { quote: string; explanation: string }) {
  return <>
    {quote && <blockquote>
      <Quote size={16} aria-hidden="true" />
      <div><span>Из вашего резюме</span><p>«{quote}»</p></div>
    </blockquote>}
    <p className="explanation">{explanation}</p>
  </>;
}

function RequirementCard({ item, filtered }: { item: Requirement; filtered: boolean }) {
  const [expanded, setExpanded] = useState(false);
  const detailsId = useId();
  return <article className="requirement" data-filtered={filtered}>
    <div className="requirement-top">
      <h3>{item.requirement}</h3>
      <StatusLabel status={item.status} />
    </div>
    <div className="advice"><ArrowUpRight size={18} aria-hidden="true" /><p>{item.advice}</p></div>
    <button
      type="button"
      className="evidence-toggle"
      aria-expanded={expanded}
      aria-controls={detailsId}
      aria-label={`${expanded ? 'Скрыть' : 'Показать'} обоснование: ${item.requirement}`}
      onClick={() => setExpanded(!expanded)}
    >
      {expanded ? 'Скрыть обоснование' : 'Показать обоснование'}
      <ChevronDown size={16} aria-hidden="true" />
    </button>
    <div className="requirement-details" id={detailsId} data-collapsed={!expanded}>
      {item.parts ? <>
        <p className="explanation">{item.explanation}</p>
        <ul className="requirement-parts">
          {item.parts.map((part, index) => <li key={`${index}-${part.requirement}`}>
            <div className="requirement-top"><strong>{part.requirement}</strong><StatusLabel status={part.status} /></div>
            <Evidence quote={part.quote} explanation={part.explanation} />
          </li>)}
        </ul>
      </> : <Evidence quote={item.quote} explanation={item.explanation} />}
    </div>
  </article>;
}

export function ReportView({ report }: { report: StoredReport }) {
  const [filter, setFilter] = useState<RequirementStatus | null>(null);
  const [copyFeedback, setCopyFeedback] = useState('');
  const headingId = useId();
  const fixes = getPriorityFixes(report.requirements);
  const counts = statuses.map(status => report.requirements.filter(item => item.status === status).length);
  const visibleCount = filter ? counts[statuses.indexOf(filter)] : report.requirements.length;

  async function copyFixes() {
    const items = fixes.length > 0 ? fixes : report.requirements;
    const text = items.map((item, index) => `${index + 1}. ${item.requirement}\n${item.advice}`).join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopyFeedback('Правки скопированы.');
    } catch {
      setCopyFeedback('Не удалось скопировать. Выделите и скопируйте текст правок вручную.');
      return;
    }
    void trackReportAction({ data: { reportId: report.id, action: 'advice_copied' } }).catch(() => {});
  }

  const [exportError, setExportError] = useState('');

  function exportReport(format: 'txt' | 'pdf') {
    try {
      downloadReport(report, format);
      setExportError('');
    } catch {
      setExportError('Не удалось скачать отчёт. Попробуйте ещё раз.');
      return;
    }
    void trackReportAction({ data: { reportId: report.id, action: 'report_downloaded' } }).catch(() => {});
  }

  return <section className="report-section" aria-labelledby={headingId}>
    <div className="section-heading">
      <h2 id={headingId}>{report.title}</h2>
      <span className="saved-note"><Check size={16} aria-hidden="true" /> Отчёт сохранён</span>
    </div>
    {fixes.length > 0 && <section className="report-priorities">
      <h3>Что сделать перед откликом</h3>
      <ol>{fixes.map((item, index) => <li key={`${index}-${item.requirement}`}>
        <strong>{item.requirement}</strong>
        <p>{item.advice}</p>
      </li>)}</ol>
    </section>}
    <div className="report-actions">
      <Button type="button" variant="outline" onClick={copyFixes}>
        <Copy size={16} aria-hidden="true" /> Скопировать правки
      </Button>
      <span className="report-action-feedback" role="status">{copyFeedback}</span>
    </div>
    <h3 className="requirements-heading">Требования вакансии</h3>
    <div className="status-summary" role="group" aria-label="Фильтр по статусу">
      {statuses.map((status, index) => <button
        type="button"
        className={`status-total status-${index}`}
        key={status}
        aria-pressed={filter === status}
        disabled={counts[index] === 0}
        onClick={() => setFilter(filter === status ? null : status)}
      >
        <strong>{counts[index]}</strong><span>{status}</span>
      </button>)}
    </div>
    {filter && <div className="report-filter-state">
      <p role="status">Показано {visibleCount} из {report.requirements.length}</p>
      <Button type="button" variant="ghost" onClick={() => setFilter(null)}>Показать все</Button>
    </div>}
    <div className="requirements">
      {report.requirements.map((item, index) => <RequirementCard
        key={`${index}-${item.requirement}`}
        item={item}
        filtered={filter !== null && item.status !== filter}
      />)}
    </div>
    <div className="report-actions report-export-actions">
      <Button type="button" variant="outline" onClick={() => exportReport('txt')}>
        <Download size={16} aria-hidden="true" /> Скачать TXT
      </Button>
      <Button type="button" variant="outline" onClick={() => exportReport('pdf')}>
        <Download size={16} aria-hidden="true" /> Скачать PDF
      </Button>
      <Button type="button" variant="outline" className="print-report" onClick={() => window.print()}>Печатать отчёт</Button>
      <span className="report-action-feedback">Печать доступна только в версии для компьютера</span>
      {exportError && <span role="alert">{exportError}</span>}
    </div>
  </section>;
}
