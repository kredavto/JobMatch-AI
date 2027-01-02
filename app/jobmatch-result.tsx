import HHAssistant from './hh-assistant';
import {useEffect, useRef, useState, useSyncExternalStore} from 'react';
import {JobIcon} from './jobmatch-icons';
import {HH_RESUMES} from './hh-guided-handoff';
import {copyResultText} from '../mvp/copy-text';
import {httpsVacancyUrl, isHHVacancy} from '../mvp/link-file-flow';
import type {EditedResume} from '../mvp/resume-editor';
import type {Vacancy} from '../mvp/contracts';

const mobileQuery = '(max-width: 700px)';
function subscribeMobile(listener: () => void) {
  const media = matchMedia(mobileQuery);
  media.addEventListener('change', listener);
  return () => media.removeEventListener('change', listener);
}
const isMobile = () => matchMedia(mobileQuery).matches;
const desktop = () => false;

type Tab = 'resume' | 'letter';

export function ResultPanel({result, originalResume, vacancy, onReset}: {
  result: EditedResume; originalResume?: string; vacancy: Vacancy; onReset: () => void;
}) {
  const [tab, setTab] = useState<Tab>('resume');
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState<Tab | null>(null);
  const [feedback, setFeedback] = useState('');
  const [exporting, setExporting] = useState(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const copyRequest = useRef({generation: 0});
  const exportRequest = useRef<AbortController | null>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const mobile = useSyncExternalStore(subscribeMobile, isMobile, desktop);
  const limit = mobile ? 3 : 5;
  const resumeTab = tab === 'resume';
  const text = resumeTab ? result.text : result.coverLetter;
  const destination = httpsVacancyUrl(vacancy.url);
  const destinationIsHH = destination !== '' && isHHVacancy(destination);
  const copyLetterAndOpen = !resumeTab && /^https:\/\/hh\.ru\/vacancy\/\d{1,15}$/u.test(destination);

  useEffect(() => {
    heading.current?.focus();
    const request = copyRequest.current;
    return () => {
      request.generation++;
      if (copyTimer.current !== null) clearTimeout(copyTimer.current);
      exportRequest.current?.abort();
    };
  }, []);

  function selectTab(value: Tab) {
    copyRequest.current.generation++;
    setTab(value);
    setFeedback('');
    setCopied(null);
  }

  async function copy() {
    const attempt = ++copyRequest.current.generation;
    const outcome = await copyResultText(text, navigator.clipboard?.writeText?.bind(navigator.clipboard));
    if (attempt !== copyRequest.current.generation) return;
    if (outcome !== 'copied') {
      setFeedback('Выделите текст в карточке и скопируйте его вручную.');
      return;
    }
    setFeedback('');
    setCopied(tab);
    if (copyTimer.current !== null) clearTimeout(copyTimer.current);
    copyTimer.current = setTimeout(() => setCopied(null), 2000);
  }

  async function download(format: 'docx' | 'pdf') {
    if (exportRequest.current) return;
    const controller = new AbortController();
    exportRequest.current = controller;
    setExporting(true);
    setFeedback('');
    const timeout = setTimeout(() => controller.abort('timeout'), 30_000);
    try {
      const expected = format === 'pdf' ? 'application/pdf'
        : 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
      const response = await fetch('/api/mvp/export', {
        method: 'POST', headers: {'Content-Type': 'application/json'}, signal: controller.signal,
        body: JSON.stringify({format, title: result.title, text: result.text}),
      });
      if (!response.ok || response.headers.get('content-type')?.split(';')[0] !== expected) throw Error();
      const blob = await response.blob();
      if (controller.signal.aborted) return;
      const link = document.createElement('a');
      link.href = URL.createObjectURL(blob);
      link.download = `jobmatch-resume.${format}`;
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 1000);
    } catch {
      if (!controller.signal.aborted || controller.signal.reason === 'timeout') {
        setFeedback(`Не удалось скачать ${format.toUpperCase()}. Повторите попытку.`);
      }
    } finally {
      clearTimeout(timeout);
      exportRequest.current = null;
      if (!controller.signal.aborted || controller.signal.reason === 'timeout') setExporting(false);
    }
  }

  return <>
    <div className="job-result-heading">
      <span className="job-success"><JobIcon name="check"/></span>
      <div>
        <h1 ref={heading} tabIndex={-1}>Готово</h1>
        <p>{vacancy.title}{vacancy.company && ` · ${vacancy.company}`}</p>
      </div>
      <button type="button" className="job-reset" onClick={onReset}>Другая вакансия</button>
    </div>
    <details className="job-description">
      <summary>Текст вакансии</summary>
      <div>{vacancy.text}</div>
    </details>
    <div ref={tabs} className="job-tabs" role="tablist" aria-label="Результат"
      onKeyDown={event => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        const next = resumeTab ? 'letter' : 'resume';
        selectTab(next);
        tabs.current?.querySelector<HTMLButtonElement>(`#job-tab-${next}`)?.focus();
      }}>
      <button type="button" id="job-tab-resume" role="tab" aria-selected={resumeTab}
        aria-controls="job-panel-resume" tabIndex={resumeTab ? 0 : -1} onClick={() => selectTab('resume')}>
        Адаптированное резюме
      </button>
      <button type="button" id="job-tab-letter" role="tab" aria-selected={!resumeTab}
        aria-controls="job-panel-letter" tabIndex={!resumeTab ? 0 : -1} onClick={() => selectTab('letter')}>Письмо</button>
    </div>
    <div className="job-result-card">
      <div id="job-panel-resume" role="tabpanel" aria-labelledby="job-tab-resume" hidden={!resumeTab} tabIndex={0}>
        {result.matchedSkills.length > 0 && <div className="job-skills" aria-label="Совпавшие навыки">
          {result.matchedSkills.slice(0, expanded ? undefined : limit).map(skill => <span key={skill}>{skill}</span>)}
          {!expanded && result.matchedSkills.length > limit && <button type="button" onClick={() => setExpanded(true)}>
            + показать ещё {result.matchedSkills.length - limit}
          </button>}
        </div>}
        {result.editor && <p className="job-editor-label">{result.editor === 'browser-ai' ? 'Адаптировано ИИ на устройстве' : 'Адаптировано на устройстве'}</p>}
        <p className="job-document">{result.text}</p>
        {originalResume && <details className="job-original-resume">
          <summary>Посмотреть исходное резюме</summary>
          <p className="job-document">{originalResume}</p>
        </details>}
      </div>
      <div id="job-panel-letter" role="tabpanel" aria-labelledby="job-tab-letter" hidden={resumeTab} tabIndex={0}>
        <p className="job-document">{result.coverLetter}</p>
      </div>
      <div className="job-actions">
        <button type="button" className="job-copy" onClick={() => void copy()}>
          <JobIcon name="copy"/><span aria-live="polite">{copied === tab ? 'Скопировано' : resumeTab ? 'Скопировать резюме' : 'Скопировать письмо'}</span>
        </button>
        {resumeTab && <div className="job-exports" aria-busy={exporting}>
          <button type="button" className="job-outline" disabled={exporting} onClick={() => void download('docx')}><JobIcon name="download"/>DOCX</button>
          <button type="button" className="job-outline" disabled={exporting} onClick={() => void download('pdf')}>PDF</button>
        </div>}
        {destination && <a className="job-outline job-open-vacancy" href={destination} target="_blank" rel="noopener noreferrer"
          onClick={copyLetterAndOpen ? () => void copy() : undefined}>
          {copyLetterAndOpen ? 'Скопировать письмо и открыть вакансию' : destinationIsHH ? 'Открыть hh.ru' : 'Открыть вакансию'}
          <JobIcon name="arrow"/>
        </a>}
      </div>
      {feedback && <p className="job-action-feedback" role="status">{feedback}</p>}
    </div>
    {resumeTab && <section className="job-hh-save" aria-label="Сохранение на hh.ru">
      <a className="job-outline" href={HH_RESUMES} target="_blank" rel="noopener noreferrer">
        Мои резюме на hh.ru<JobIcon name="arrow"/>
      </a>
      <p>Скопируйте адаптированное резюме, откройте список на hh.ru и создайте отдельное резюме или дубликат. Перенесите нужные формулировки и сохраните изменения на hh.ru.</p>
    </section>}
    {destinationIsHH && <div hidden={!resumeTab}><HHAssistant key={destination} originalResume={originalResume} result={result} vacancy={destination}/></div>}
    {copyLetterAndOpen && <p className="job-result-note">В форме отклика на hh.ru выберите сохранённое резюме и вставьте письмо.</p>}
    <p className="job-result-note">Проверьте факты и цифры перед отправкой: JobMatch расставляет акценты, но не придумывает опыт.</p>
  </>;
}
