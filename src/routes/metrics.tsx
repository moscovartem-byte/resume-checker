import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState } from 'react';
import { loadMetrics } from '@/features/reports/service';
import { BarChart3 } from 'lucide-react';
import { AppHeader } from '@/components/app-header';
import { Button } from '@/components/ui/button';

export const Route = createFileRoute('/metrics')({ head: () => ({ meta: [
  { title: 'Метрики проверок — Резюме под вакансию' }, { name: 'description', content: 'Попытки, успешные сохранения, ошибки и медианное время анализа по уникальным ID.' },
  { property: 'og:title', content: 'Метрики проверок — Резюме под вакансию' }, { property: 'og:description', content: 'Прозрачные формулы метрик. Учебные проверки отдельно от обычных.' }, { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' },
] }), component: MetricsPage });
const percentageFormat = new Intl.NumberFormat('ru-RU', { style: 'percent', maximumFractionDigits: 1 });

function engagementValue(count: number | undefined, total: number | undefined) {
  return count !== undefined && total ? `${percentageFormat.format(count / total)} (${count} из ${total})` : '—';
}

const durationFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });

function MetricsPage() {
  const [example, setExample] = useState(false);
  const [m, setM] = useState<Awaited<ReturnType<typeof loadMetrics>> | undefined>(undefined);

  useEffect(() => {
    let active = true;
    setM(undefined);
    loadMetrics(example)
      .then(result => { if (active) setM(result); })
      .catch(() => { if (active) setM(null); });
    return () => { active = false; };
  }, [example]);

  const values = m ? [
    String(m.attempts),
    `${m.saved} (${m.successRate.toFixed(0)}%)`,
    `${m.failed} (${m.failureRate.toFixed(0)}%)`,
    m.medianMs == null ? '—' : `${durationFormat.format(m.medianMs / 1000)} с`,
  ] : ['—', '—', '—', '—'];
  const unfinished = m ? m.attempts - m.saved - m.failed : 0;

  return <><AppHeader /><main className="page-shell secondary-page">
    <h1>Метрики<span className="headline-dot">.</span></h1>
    <div className="metrics-heading">
      <p className="page-description">Статистика ваших проверок за всё время. Учебные и обычные попытки считаются отдельно.</p>
      <div className="segmented" role="group" aria-label="Тип проверок">
        <Button variant={example ? 'ghost' : 'secondary'} onClick={() => setExample(false)} aria-pressed={!example}>Обычные</Button>
        <Button variant={example ? 'secondary' : 'ghost'} onClick={() => setExample(true)} aria-pressed={example}>Учебные</Button>
      </div>
    </div>
    <div className="metrics-grid">
      {['Начато попыток', 'Сохранено отчётов', 'Ошибки без отчёта', 'Медианное время до отчёта'].map((title, i) =>
        <div className="metric" key={title}><span>{title}</span><strong>{values[i]}</strong></div>)}
    </div>
    {unfinished > 0 && <p className="metrics-note">Без итогового события: {unfinished}. Эти попытки входят в общее число.</p>}
    {m === null && <div className="empty-state metrics-empty">
      <span className="empty-icon"><BarChart3 size={30} /></span>
      <h2>Метрики пока недоступны</h2><p>Не удалось загрузить статистику. Попробуйте обновить страницу.</p>
    </div>}
    <section className="engagement-metrics" aria-labelledby="engagement-heading">
      <h2 id="engagement-heading">Действия с отчётом</h2>
      <div className="metrics-grid engagement-grid">
        <div className="metric"><span>Отчёты, из которых скопировали правки</span><strong>{engagementValue(m?.engagement?.applied, m?.engagement?.reports)}</strong></div>
        <div className="metric"><span>Отчёты, которые экспортировали</span><strong>{engagementValue(m?.engagement?.downloaded, m?.engagement?.reports)}</strong></div>
        <div className="metric"><span>Нажали «Сохранить в Telegram»</span><strong>{engagementValue(m?.engagement?.telegramClicked, m?.engagement?.reports)}</strong></div>
      </div>
      {m && (m.engagement
        ? <p className="metrics-note">Всего сохранённых отчётов: {m.engagement.reports}.</p>
        : <p className="metrics-note">Статистика действий с отчётом пока недоступна.</p>)}
    </section>
    <section className="formulas">
      <h2>Как считаем</h2>
      <dl>
        <div><dt>Начато попыток</dt><dd>Число проверок, которые сервер зарегистрировал. Повтор после ошибки с теми же текстами через кнопку «Повторить попытку» учитывается под тем же номером.</dd></div>
        <div><dt>Сохранено отчётов</dt><dd>Попытки, по которым сохранился отчёт. Доля считается от всех начатых попыток. В «Моих проверках» видны только отчёты вашей сессии.</dd></div>
        <div><dt>Ошибки без отчёта</dt><dd>Попытки, по которым записана ошибка и пока нет сохранённого отчёта. Доля считается от всех начатых попыток. Если повтор удался, попытка учитывается как успешная.</dd></div>
        <div><dt>Медианное время до отчёта</dt><dd>Середина ряда длительностей успешных попыток. Отсчёт идёт от первого запуска до сохранения, включая ожидание между неудачным запуском и успешным повтором.</dd></div>
        <div><dt>Отчёты, из которых скопировали правки</dt><dd>Доля сохранённых отчётов, из которых хотя бы раз скопировали правки через кнопку «Скопировать правки».</dd></div>
        <div><dt>Отчёты, которые экспортировали</dt><dd>Доля сохранённых отчётов, для которых запустили скачивание TXT или PDF либо на телефоне передали TXT через меню «Поделиться» или скопировали полный текст через кнопку. Каждый отчёт учитывается один раз. Печать через браузер в эту долю не входит.</dd></div>
        <div><dt>Нажали «Сохранить в Telegram»</dt><dd>Доля всех сохранённых отчётов, для которых хотя бы раз нажали кнопку, даже если затем отменили отправку. Повторы учитываются один раз. В знаменатель входят и старые отчёты. Доставка PDF проверяется отдельно.</dd></div>
      </dl>
      <p>Статистика включает старые запуски. События не содержат названия модели, поэтому разбивки по провайдерам пока нет.</p>
    </section>
  </main></>;
}
