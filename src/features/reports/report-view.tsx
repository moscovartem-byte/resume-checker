import { Check, CircleMinus, CircleCheck, ArrowUpRight, Quote } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { statuses, type StoredReport } from './model';

export function ReportView({ report }: { report: StoredReport }) {
  return <section className="report-section" aria-label="Отчёт проверки">
    <div className="section-heading"><div><span className="eyebrow">РЕЗУЛЬТАТ ПРОВЕРКИ</span><h2>{report.title}</h2></div><span className="saved-note"><Check size={16} /> Отчёт сохранён</span></div>
    <div className="status-summary">{statuses.map((status, index) => <div className={`status-total status-${index}`} key={status}><strong>{report.requirements.filter(r => r.status === status).length}</strong><span>{status}</span></div>)}</div>
    <div className="requirements">{report.requirements.map((item, index) => <article className="requirement" key={`${index}-${item.requirement}`}>
      <div className="requirement-top"><span className="requirement-number">{String(index + 1).padStart(2, '0')}</span><h3>{item.requirement}</h3><span className={`status-label status-${statuses.indexOf(item.status)}`}>{item.status === 'Подтверждено' ? <CircleCheck size={15}/> : <CircleMinus size={15}/>} {item.status}</span></div>
      {item.quote && <blockquote><Quote size={16}/><div><span>ИЗ ВАШЕГО РЕЗЮМЕ</span><p>«{item.quote}»</p></div></blockquote>}
      <p className="explanation">{item.explanation}</p><div className="advice"><ArrowUpRight size={17}/><p>{item.advice}</p></div>
    </article>)}</div>
    <Button variant="outline" onClick={() => window.print()}>Печатать отчёт</Button>
  </section>;
}