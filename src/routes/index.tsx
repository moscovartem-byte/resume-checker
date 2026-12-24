import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { ArrowRight, Sparkles, FileText, BriefcaseBusiness, ShieldCheck, LoaderCircle, Check, CircleMinus, ArrowUpRight, BarChart3, ChevronDown, Code2, Database, Megaphone, RotateCcw, Undo2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { AppHeader } from '@/components/app-header';
import { validateText, type StoredReport } from '@/features/reports/model';
import { anonymizeText } from '@/features/reports/anonymize';
import { resumeExamples, type ResumeExample } from '@/features/reports/examples';
import { analyze } from '@/features/reports/service';
import { ReportView } from '@/features/reports/report-view';

function ResizeGrip({ field }: { field: 'resume' | 'vacancy' }) {
  const drag = useRef<{ id: number; y: number; height: number; moved: boolean } | null>(null);
  const lastTap = useRef<number | null>(null);
  const hint = 'Потяните для изменения высоты. Двойной щелчок или двойное касание вернёт исходную высоту.';
  function editor(button: HTMLButtonElement) {
    return button.parentElement!.querySelector('textarea')!;
  }
  return (
    <button
      type="button"
      title={hint}
      aria-label={field === 'resume' ? 'Сбросить высоту поля резюме' : 'Сбросить высоту поля вакансии'}
      aria-controls={field}
      className="absolute bottom-px right-px flex size-7 cursor-ns-resize touch-none select-none items-end justify-end rounded-br-md bg-card p-1 text-muted-foreground hover:text-foreground focus-visible:outline-2"
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return;
        e.preventDefault();
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { id: e.pointerId, y: e.clientY, height: editor(e.currentTarget).offsetHeight, moved: false };
      }}
      onPointerMove={e => {
        const start = drag.current;
        if (!start || start.id !== e.pointerId) return;
        const delta = e.clientY - start.y;
        if (!start.moved && Math.abs(delta) < 4) return;
        start.moved = true;
        lastTap.current = null;
        editor(e.currentTarget).style.height = Math.max(0, start.height + delta) + 'px';
      }}
      onPointerUp={e => {
        const start = drag.current;
        if (!start || start.id !== e.pointerId) return;
        drag.current = null;
        if (start.moved || e.pointerType === 'mouse') return;
        if (lastTap.current !== null && e.timeStamp - lastTap.current < 400) {
          editor(e.currentTarget).style.removeProperty('height');
          lastTap.current = null;
        } else lastTap.current = e.timeStamp;
      }}
      onLostPointerCapture={() => { drag.current = null; }}
      onDoubleClick={e => editor(e.currentTarget).style.removeProperty('height')}
      onClick={e => {
        if (e.detail === 0) editor(e.currentTarget).style.removeProperty('height');
      }}
    >
      <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden="true">
        <path d="M2 12L12 2M7 12L12 7" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    </button>
  );
}

export const Route = createFileRoute('/')({
  head: () => ({ meta: [
    { title: 'Резюме под вакансию — проверка перед откликом' },
    { name: 'description', content: 'Сопоставьте резюме с требованиями вакансии. Для студентов и начинающих специалистов: цитаты, подтверждения и честные рекомендации.' },
    { property: 'og:title', content: 'Резюме под вакансию — проверка перед откликом' },
    { property: 'og:description', content: 'Поймите, что уже подтверждено вашим опытом и что стоит уточнить перед откликом.' },
    { property: 'og:type', content: 'website' }, { name: 'twitter:card', content: 'summary_large_image' },
  ] }), component: Index,
});

const exampleIcons = {
  'data-analyst': BarChart3,
  'digital-marketer': Megaphone,
  'frontend-developer': Code2,
  'data-engineer': Database,
};

type FormTexts = {
  resume: string;
  vacancy: string;
  example: ResumeExample | null;
};

const emptyTexts: FormTexts = { resume: '', vacancy: '', example: null };

function Index() {
  const [resume, setResume] = useState('');
  const [vacancy, setVacancy] = useState('');
  const [example, setExample] = useState<ResumeExample | null>(null);
  const [examplesOpen, setExamplesOpen] = useState(false);
  const [previousTexts, setPreviousTexts] = useState<FormTexts | null>(null);
  const hasTexts = resume.length > 0 || vacancy.length > 0;
  const [privacy, setPrivacy] = useState(false);
  const [privacyFeedback, setPrivacyFeedback] = useState('');
  const [errors, setErrors] = useState<{ resume?: string; vacancy?: string; privacy?: string }>({});
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const attempt = useRef<string | null>(null);
  const [failure, setFailure] = useState('');
  const [report, setReport] = useState<StoredReport | null>(null);
  const [formCollapsed, setFormCollapsed] = useState(false);
  const reportRef = useRef<HTMLDivElement>(null);
  const resumeRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (report) reportRef.current?.focus();
  }, [report]);

  function editTexts() {
    setFormCollapsed(false);
    requestAnimationFrame(() => resumeRef.current?.focus());
  }

  function rememberTexts() {
    if (hasTexts) setPreviousTexts({ resume, vacancy, example });
  }

  function applyTexts(next: FormTexts) {
    setResume(next.resume);
    setVacancy(next.vacancy);
    setExample(next.example);
    setFormCollapsed(false);
    setExamplesOpen(false);
    setErrors({});
    setFailure('');
    setReport(null);
    setPrivacy(false);
    setPrivacyFeedback('');
    attempt.current = null;
  }

  function loadExample(next: ResumeExample) {
    if (example?.id === next.id) {
      setExamplesOpen(false);
      return;
    }
    rememberTexts();
    applyTexts({ resume: next.resume, vacancy: next.vacancy, example: next });
  }

  function resetTexts() {
    rememberTexts();
    applyTexts(emptyTexts);
    requestAnimationFrame(() => resumeRef.current?.focus());
  }

  function restoreTexts() {
    if (!previousTexts) return;
    applyTexts(previousTexts);
    setPreviousTexts(null);
    requestAnimationFrame(() => resumeRef.current?.focus());
  }
  function anonymizeFields() {
    const cleanResume = anonymizeText(resume);
    const cleanVacancy = anonymizeText(vacancy);
    const changed = cleanResume !== resume || cleanVacancy !== vacancy;
    if (changed) {
      setResume(cleanResume);
      setVacancy(cleanVacancy);
      setPrivacy(false);
      setErrors({});
      attempt.current = null;
    }
    setPrivacyFeedback(changed
      ? 'Распознанные данные скрыты. Проверьте оба текста вручную.'
      : 'Автопроверка ничего не нашла. Проверьте оба текста вручную.');
  }

  function changeText(field: 'resume' | 'vacancy', value: string) {
    const setText = field === 'resume' ? setResume : setVacancy;
    setText(value);
    setErrors(current => current[field] ? { ...current, [field]: validateText(value) } : current);
    setExample(null);
    setPrivacy(false);
    setPrivacyFeedback('');
    attempt.current = null;
  }

  async function submit() {
    if (lock.current) return;
    const resumeError = validateText(resume), vacancyError = validateText(vacancy);
    const next = { ...(resumeError ? { resume: resumeError } : {}), ...(vacancyError ? { vacancy: vacancyError } : {}), ...(!privacy ? { privacy: 'Подтвердите, что удалили личные данные.' } : anonymizeText(resume) !== resume || anonymizeText(vacancy) !== vacancy ? { privacy: 'В текстах обнаружены личные данные. Нажмите «Обезличить тексты» и проверьте результат.' } : {}) };
    setErrors(next);
    if (Object.keys(next).length) return;
    lock.current = true; setBusy(true); setFailure(''); setReport(null);
    attempt.current ??= crypto.randomUUID();
    try {
      setReport(await analyze({ resume, vacancy, isExample: example !== null, attemptId: attempt.current }));
      setFormCollapsed(true);
      attempt.current = null;
    }
    catch (e) { setFailure(`${e instanceof Error && e.message ? e.message : 'Не удалось выполнить анализ.'} Тексты сохранены в полях.`); }
    finally { lock.current = false; setBusy(false); }
  }
  return <><AppHeader/><main className="page-shell">
    <section className="intro"><div className="intro-copy"><span className="eyebrow"><span className="small-dot"/> ПЕРЕД СЛЕДУЮЩИМ ОТКЛИКОМ</span><h1>Резюме<br/><span>под вакансию</span></h1><p>Узнайте, что подтверждено вашим опытом и что стоит уточнить перед откликом.</p><div className="audience"><span>Студентам</span><span className="audience-divider"/><span>Начинающим специалистам</span></div></div>
      <div className="match-art" aria-hidden="true"><div className="art-orbit"/><div className="paper paper-resume"><span className="paper-kicker">ВАШ ОПЫТ</span><FileText size={28}/><strong>Резюме</strong><div className="paper-line long"/><div className="paper-line"/><div className="paper-match"><Check size={13}/><span>Учебный проект</span></div><div className="paper-match"><Check size={13}/><span>Практика и навыки</span></div><div className="paper-line short"/></div><div className="paper paper-job"><span className="paper-kicker">ВАШ СЛЕДУЮЩИЙ ШАГ</span><BriefcaseBusiness size={26}/><strong>Вакансия</strong><div className="paper-line long"/><div className="paper-line"/><div className="paper-match"><Check size={13}/><span>Требования</span></div><div className="paper-match muted-match"><CircleMinus size={13}/><span>Что уточнить</span></div></div><span className="art-connector"><ArrowUpRight size={25}/></span><span className="art-note"><span className="small-dot"/> Только реальный опыт</span></div>
    </section>
    <section className="workspace" aria-label="Проверка резюме"><div className="workspace-heading"><div className="step-heading"><h2>{formCollapsed ? 'Резюме и вакансия' : 'Добавьте тексты'}</h2></div>
      <div className="form-actions" role="group" aria-label="Действия с текстами">
      {formCollapsed
        ? <Button type="button" variant="outline" className="edit-texts-button" onClick={editTexts} aria-controls="resume-form" aria-expanded={false}>Изменить тексты</Button>
        : <Popover open={examplesOpen} onOpenChange={setExamplesOpen}>
          <PopoverTrigger asChild>
            <Button type="button" variant="outline" disabled={busy} className="example-button">
              <Sparkles size={16} aria-hidden="true" /> Учебные примеры <ChevronDown size={15} aria-hidden="true" />
            </Button>
          </PopoverTrigger>
          <PopoverContent align="end" sideOffset={8} collisionPadding={12} className="example-picker" aria-labelledby="example-picker-title">
            <h3 id="example-picker-title">Выберите профессию</h3>
            <ul className="example-options">
              {resumeExamples.map(option => {
                const Icon = exampleIcons[option.id];
                return <li key={option.id}>
                  <button
                    type="button"
                    className="example-option"
                    aria-pressed={example?.id === option.id}
                    onClick={() => loadExample(option)}
                  >
                    <span className="example-option-icon"><Icon size={19} aria-hidden="true" /></span>
                    <span className="example-option-copy">
                      <strong>{option.title}</strong>
                      <span>{option.skills}</span>
                    </span>
                    <ArrowRight className="example-option-arrow" size={15} aria-hidden="true" />
                  </button>
                </li>;
              })}
            </ul>
          </PopoverContent>
        </Popover>}
        {!formCollapsed && <Button type="button" variant="outline" disabled={busy || !hasTexts} onClick={anonymizeFields} aria-controls="resume-form">
          <ShieldCheck size={16} aria-hidden="true" /> Обезличить тексты
        </Button>}
        <Button type="button" variant="ghost" onClick={resetTexts} disabled={busy || !hasTexts}>
          <RotateCcw size={16} aria-hidden="true" /> Сбросить
        </Button>
        <Button type="button" variant="ghost" onClick={restoreTexts} disabled={busy || previousTexts === null}>
          <Undo2 size={16} aria-hidden="true" /> Восстановить
        </Button>
      </div></div>
      <form id="resume-form" hidden={formCollapsed} onSubmit={e => { e.preventDefault(); void submit(); }} noValidate>
        <div role="status" className={privacyFeedback ? "report-action-feedback mb-3" : undefined}>{privacyFeedback}</div>
        <div className="editor-grid"><div className="editor"><label htmlFor="resume"><FileText size={18}/><span>Текст резюме</span><span className="editor-tag">ВАШ ОПЫТ</span></label><div className="relative"><textarea style={{ resize: 'none', display: 'block', paddingBottom: 28 }} ref={resumeRef} id="resume" placeholder={'Вставьте резюме без имени и контактов.\n\nДобавьте образование, учебные проекты, практику, стажировки, подработку и навыки.'} value={resume} disabled={busy} onPaste={rememberTexts} aria-invalid={Boolean(errors.resume)} aria-describedby={errors.resume ? 'resume-error' : undefined} onChange={e => changeText('resume', e.target.value)}/><ResizeGrip field="resume"/></div><div className="editor-footer"><span>Учебные проекты тоже считаются опытом</span><span>{resume.length.toLocaleString('ru-RU')} / 20 000</span></div>{errors.resume && <p className="field-error" id="resume-error">{errors.resume}</p>}</div>
        <div className="editor"><label htmlFor="vacancy"><BriefcaseBusiness size={18}/><span>Текст вакансии</span><span className="editor-tag">ТРЕБОВАНИЯ</span></label><div className="relative"><textarea style={{ resize: 'none', display: 'block', paddingBottom: 28 }} id="vacancy" placeholder={'Вставьте описание интересующей вакансии.\n\nОсобенно важны требования к кандидату, задачи и ожидаемые навыки.'} value={vacancy} disabled={busy} onPaste={rememberTexts} aria-invalid={Boolean(errors.vacancy)} aria-describedby={errors.vacancy ? 'vacancy-error' : undefined} onChange={e => changeText('vacancy', e.target.value)}/><ResizeGrip field="vacancy"/></div><div className="editor-footer"><span>Полный текст или только требования</span><span>{vacancy.length.toLocaleString('ru-RU')} / 20 000</span></div>{errors.vacancy && <p className="field-error" id="vacancy-error">{errors.vacancy}</p>}</div></div>
        <div className="privacy-note"><ShieldCheck size={20}/><div><strong>Пусть личное останется личным</strong><p>Проверьте, что в обоих текстах удалены имена, контакты и другие личные данные. Полные тексты не сохраняются в истории.</p><label className="privacy-confirm"><input type="checkbox" checked={privacy} disabled={busy} onChange={e => setPrivacy(e.target.checked)}/> Я удалил(а) личные данные из обоих текстов</label>{errors.privacy && <p className="field-error">{errors.privacy}</p>}</div></div>
        <div className="submit-row"><Button type="submit" size="lg" disabled={busy} className="check-button">{busy ? <><LoaderCircle className="spinner"/> Анализируем резюме…</> : <>Проверить резюме <ArrowRight size={18}/></>}</Button><span role="status" className="example-label">{example ? `Учебный пример · ${example.title}` : ''}</span></div>
        {failure && <div role="alert" className="service-error"><strong>Не удалось выполнить проверку</strong><p>{failure}</p><Button type="button" variant="outline" onClick={() => void submit()} disabled={busy}>Повторить попытку</Button></div>}
      </form>
    </section>
    {report ? <div className="report-anchor" ref={reportRef} tabIndex={-1}><ReportView key={report.id} report={report}/></div> : <section className="report-legend"><span className="eyebrow">ТРИ СТАТУСА. НИКАКИХ ДОГАДОК.</span><div className="legend-grid"><div><span className="legend-symbol status-0"><Check size={19}/></span><h3>Подтверждено</h3><p>Требование подкреплено<br/> конкретной цитатой из резюме.</p></div><div><span className="legend-symbol status-1"><CircleMinus size={19}/></span><h3>Частично подтверждено</h3><p>Опыт есть, но часть требования<br/> нуждается в уточнении.</p></div><div><span className="legend-symbol status-2"><CircleMinus size={19}/></span><h3>Не отражено</h3><p>В тексте нет подтверждения.<br/> Это не значит, что у вас нет навыка.</p></div></div></section>}
    <footer className="app-footer"><span>Резюме под вакансию</span><span>Честный взгляд на ваш следующий шаг <ArrowUpRight size={14}/></span></footer>
  </main></>;
}
