import { useId, useState } from 'react';
import { ArrowUpRight, Check, ChevronDown, Copy, Download, Quote } from 'lucide-react';
import { trackReportAction } from '@/lib/reports.functions';
import { formatReportText } from './export';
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
  const [copyFeedback, setCopyFeedback] = useState<{ reportId: string; text: string }>();
  const [adviceAction, setAdviceAction] = useState<{ reportId: string; status: 'pending' | 'saved' | 'error' }>();
  const actionStatus = adviceAction?.reportId === report.id ? adviceAction.status : undefined;
  const adviceApplied = report.adviceApplied || actionStatus === 'saved';
  const headingId = useId();
  const fixes = getPriorityFixes(report.requirements);
  const counts = statuses.map(status => report.requirements.filter(item => item.status === status).length);
  const visibleCount = filter ? counts[statuses.indexOf(filter)] : report.requirements.length;

  async function copyFixes() {
    const items = fixes.length > 0 ? fixes : report.requirements;
    const text = items.map((item, index) => `${index + 1}. ${item.requirement}\n${item.advice}`).join('\n\n');
    try {
      await navigator.clipboard.writeText(text);
      setCopyFeedback({ reportId: report.id, text: 'Правки скопированы.' });
    } catch {
      setCopyFeedback({ reportId: report.id, text: 'Не удалось скопировать. Выделите и скопируйте текст правок вручную.' });
    }
  }

  async function markAdviceApplied() {
    setAdviceAction({ reportId: report.id, status: 'pending' });
    const saved = await trackReportAction({ data: { reportId: report.id, action: 'advice_applied' } }).catch(() => false);
    setAdviceAction({ reportId: report.id, status: saved ? 'saved' : 'error' });
  }

  function downloadReport() {
    const file = new Blob([formatReportText(report)], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(file);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'resume-checker-report.txt';
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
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
      <Button type="button" variant="outline" disabled={adviceApplied || actionStatus === 'pending'} onClick={markAdviceApplied}>
        {adviceApplied ? 'Совет применён' : 'Применил совет'}
      </Button>
      <span className="report-action-feedback" role="status">
        {actionStatus === 'error' ? 'Не удалось сохранить отметку. Повторите попытку.' : copyFeedback?.reportId === report.id ? copyFeedback.text : ''}
      </span>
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
      <Button type="button" variant="outline" onClick={downloadReport}>
        <Download size={16} aria-hidden="true" /> Скачать отчёт (.txt)
      </Button>
      <Button type="button" variant="outline" className="print-report" onClick={() => window.print()}>Печатать отчёт</Button>
    </div>
  </section>;
}
