import { createFileRoute, Link } from '@tanstack/react-router';
import { History, ArrowRight, ShieldCheck } from 'lucide-react';
import { AppHeader } from '@/components/app-header';
import { Button } from '@/components/ui/button';

export const Route = createFileRoute('/history')({ head: () => ({ meta: [
  { title: 'Мои проверки — Резюме под вакансию' }, { name: 'description', content: 'Ваши сохранённые отчёты о соответствии резюме требованиям вакансий.' },
  { property: 'og:title', content: 'Мои проверки — Резюме под вакансию' }, { property: 'og:description', content: 'Вернитесь к результатам своих проверок.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' },
] }), component: HistoryPage });
function HistoryPage() { return <><AppHeader/><main className="page-shell secondary-page"><span className="eyebrow">ВАШ СЛЕДУЮЩИЙ ШАГ</span><h1>Мои проверки<span className="headline-dot">.</span></h1><p className="page-description">Отчёты, к которым можно вернуться перед откликом.</p><div className="empty-state"><span className="empty-icon"><History size={32}/></span><h2>История пока недоступна</h2><p>Подключение к resume-checker ещё не настроено.<br/>Сохранённые отчёты появятся здесь после подключения.</p><Button asChild size="lg"><Link to="/">К проверке резюме <ArrowRight/></Link></Button></div><div className="history-privacy"><ShieldCheck size={18}/><p>После подключения ваши отчёты будут доступны только в вашей сессии. Полные тексты резюме и вакансии в историю не попадут.</p></div></main></>; }