import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { loadMetrics } from '@/features/reports/service';
import { BarChart3, ArrowUpRight } from 'lucide-react';
import { AppHeader } from '@/components/app-header';
import { Button } from '@/components/ui/button';

export const Route = createFileRoute('/metrics')({ head: () => ({ meta: [
  { title: 'Метрики проверок — Резюме под вакансию' }, { name: 'description', content: 'Попытки, успешные сохранения, ошибки и медианное время анализа по уникальным ID.' },
  { property: 'og:title', content: 'Метрики проверок — Резюме под вакансию' }, { property: 'og:description', content: 'Прозрачные формулы метрик. Учебные проверки отдельно от обычных.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' },
] }), component: MetricsPage });
function MetricsPage() {
  const [example, setExample] = useState(false);
  const [m, setM] = useState<Awaited<ReturnType<typeof loadMetrics>> | undefined>(undefined);
  useEffect(() => { setM(undefined); loadMetrics(example).then(setM).catch(() => setM(null)); }, [example]);
  const values = m ? [String(m.attempts), `${m.saved} (${m.successRate.toFixed(0)}%)`, `${m.failed} (${m.failureRate.toFixed(0)}%)`, m.medianMs == null ? '—' : `${(m.medianMs / 1000).toFixed(1)} с`] : ['—','—','—','—'];
  return <><AppHeader/><main className="page-shell secondary-page"><span className="eyebrow">ПРОЗРАЧНОСТЬ В ЦИФРАХ</span><h1>Метрики<span className="headline-dot">.</span></h1><div className="metrics-heading"><p className="page-description">Каждая попытка учитывается один раз.</p><div className="segmented" aria-label="Тип проверок"><Button variant={example ? 'ghost' : 'secondary'} onClick={() => setExample(false)} aria-pressed={!example}>Обычные</Button><Button variant={example ? 'secondary' : 'ghost'} onClick={() => setExample(true)} aria-pressed={example}>Учебные</Button></div></div>
  <div className="metrics-grid">{['Количество попыток', 'Успешные проверки', 'Завершились ошибкой', 'Медианное время'].map((title, i) => <div className="metric" key={title}><span>{title}</span><strong>{values[i]}</strong><ArrowUpRight size={17}/></div>)}</div>
  {m === null && <div className="empty-state metrics-empty"><span className="empty-icon"><BarChart3 size={30}/></span><h2>Данные пока недоступны</h2><p>Не удалось загрузить агрегаты.<br/>Это не нулевые показатели — соединение ещё не настроено.</p></div>}
  <section className="formulas"><h2>Как считаем</h2><dl><div><dt>Попытки</dt><dd>Количество уникальных ID с событием analysis_started.</dd></div><div><dt>Доля успешных</dt><dd>Уникальные ID с analysis_saved ÷ количество попыток × 100%.</dd></div><div><dt>Доля ошибок</dt><dd>Уникальные ID с analysis_failed без analysis_saved ÷ количество попыток × 100%.</dd></div><div><dt>Медианное время</dt><dd>Медиана разницы между первым analysis_saved и первым analysis_started для успешно сохранённых попыток.</dd></div></dl><p>Повторные события не увеличивают количество попыток. Учебные запуски считаются отдельно. Незавершённая попытка не является ни успехом, ни ошибкой.</p></section></main></>;
}