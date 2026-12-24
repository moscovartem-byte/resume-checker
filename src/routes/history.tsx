import { createFileRoute, Link } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { History, ChevronDown, ArrowRight, ShieldCheck } from 'lucide-react';
import { listReports } from '@/features/reports/service';
import { ReportView } from '@/features/reports/report-view';
import type { StoredReport } from '@/features/reports/model';
import { AppHeader } from '@/components/app-header';
import { Button } from '@/components/ui/button';

export const Route = createFileRoute('/history')({ head: () => ({ meta: [
  { title: 'Мои проверки — Резюме под вакансию' }, { name: 'description', content: 'Ваши сохранённые отчёты о соответствии резюме требованиям вакансий.' },
  { property: 'og:title', content: 'Мои проверки — Резюме под вакансию' }, { property: 'og:description', content: 'Вернитесь к результатам своих проверок.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' },
] }), component: HistoryPage });
function HistoryPage() {
  const [reports, setReports] = useState<StoredReport[] | null>(null);
  const [error, setError] = useState('');
  const [open, setOpen] = useState<string | null>(null);
  useEffect(() => { listReports().then(setReports).catch(e => setError(e instanceof Error ? e.message : 'Ошибка загрузки.')); }, []);
  const selected = reports?.find(r => r.id === open);
  return <><AppHeader/><main className="page-shell secondary-page"><h1>Мои проверки</h1><p className="page-description">Отчёты, к которым можно вернуться перед откликом.</p>
    {error ? <div role="alert" className="service-error"><strong>История недоступна</strong><p>{error}</p></div>
    : reports === null ? <p>Загружаем отчёты…</p>
    : reports.length === 0 ? <div className="empty-state"><span className="empty-icon"><History size={32}/></span><h2>Пока нет проверок</h2><p>Сохранённые отчёты появятся здесь после первой проверки.</p><Button asChild size="lg"><Link to="/">К проверке резюме <ArrowRight/></Link></Button></div>
    : <ul className="history-list">{reports.map(r => <li key={r.id}><Button variant={open === r.id ? 'secondary' : 'outline'} onClick={() => setOpen(open === r.id ? null : r.id)} aria-expanded={open === r.id}>
      <span className="history-title">{r.title}{r.isExample && <small>Учебный пример</small>}</span>
      <time dateTime={r.createdAt}>{new Date(r.createdAt).toLocaleString('ru-RU')}</time>
      <ChevronDown aria-hidden="true" size={17}/>
    </Button></li>)}</ul>}
    {selected && <ReportView key={selected.id} report={selected}/>}
    <div className="history-privacy"><ShieldCheck size={18}/><p>Отчёты доступны только в вашей сессии. Полные тексты резюме и вакансии в историю не попадают.</p></div></main></>;
}
