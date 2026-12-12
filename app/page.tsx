'use client';

import {useEffect, useRef, useState} from 'react';
import {JobMatchFooter, JobMatchHeader} from './jobmatch-shell';
import InstallPrompt from './install-prompt';
import {JobIcon} from './jobmatch-icons';
import {ResultPanel} from './jobmatch-result';
import {httpsVacancyUrl, pastedVacancy, pastedVacancyLink, scheduleAdaptation, scheduleVacancy} from '../mvp/link-file-flow';
import {parseResumeFile, RESUME_FILE_ACCEPT} from '../mvp/browser-resume-import';
import {PROFILE_STORAGE_KEY, ProfileSchema, readProfiles, saveProfile, writeProfiles, type LocalProfile} from '../mvp/local-profiles';
import type {Vacancy} from '../mvp/contracts';
import type {EditedResume} from '../mvp/resume-editor';

const LAST_PROFILE = 'jobmatch.last-resume.v1';
type ActiveVacancy = {key: string; data: Vacancy};
const plurals = new Intl.PluralRules('ru');

function saveLastProfile(profile: LocalProfile) {
  localStorage.setItem(LAST_PROFILE, JSON.stringify(profile));
}

export default function Home() {
  const [url, setUrl] = useState('');
  const [vacancy, setVacancy] = useState<ActiveVacancy | null>(null);
  const [failureCode, setFailureCode] = useState<number>();
  const [vacancyRetry, setVacancyRetry] = useState(0);
  const [vacancyStatus, setVacancyStatus] = useState<'idle' | 'loading' | 'error'>('idle');
  const [showText, setShowText] = useState(false);
  const [vacancyText, setVacancyText] = useState('');
  const [profiles, setProfiles] = useState<LocalProfile[]>([]);
  const [resume, setResume] = useState<LocalProfile | null>(null);
  const [resumeStatus, setResumeStatus] = useState('');
  const [resumeError, setResumeError] = useState('');
  const [dragging, setDragging] = useState(false);
  const [result, setResult] = useState<EditedResume | null>(null);
  const [adaptError, setAdaptError] = useState(false);
  const [retry, setRetry] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const vacancyInput = useRef<HTMLInputElement>(null);
  const activeFile = useRef<AbortController | null>(null);
  const cancelVacancy = useRef<(() => void) | null>(null);
  const activePair = useRef('');
  const cancelAdaptation = useRef<(() => void) | null>(null);
  const canonicalUrl = httpsVacancyUrl(url);

  useEffect(() => {
    let mounted = true;
    queueMicrotask(() => {
      if (!mounted) return;
      try {
        const stored = readProfiles(localStorage.getItem(PROFILE_STORAGE_KEY));
        setProfiles(stored);
        const last = ProfileSchema.safeParse(JSON.parse(localStorage.getItem(LAST_PROFILE) ?? 'null'));
        if (last.success) setResume(stored.find(item => item.id === last.data.id) ?? last.data);
      } catch {
        setResumeError('Не удалось прочитать сохранённые профили.');
      }
    });
    return () => {
      mounted = false;
      activeFile.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!canonicalUrl) return;
    const cancel = scheduleVacancy(canonicalUrl, {
      loading: () => setVacancyStatus('loading'),
      loaded: data => {
        setVacancy({key: canonicalUrl, data});
        setVacancyStatus('idle');
      },
      failed: status => { setFailureCode(status); setVacancyStatus('error'); },
    });
    cancelVacancy.current = cancel;
    return cancel;
  }, [canonicalUrl, vacancyRetry]);

  useEffect(() => {
    if (!resume || !vacancy || resumeStatus) return;
    const key = JSON.stringify([resume.id, vacancy.key, retry]);
    if (activePair.current === key) return;
    activePair.current = key;
    const cancel = scheduleAdaptation(resume.text, vacancy.data, {
      ready: setResult, failed: () => setAdaptError(true),
    });
    cancelAdaptation.current = cancel;
    return () => {
      cancel();
      if (activePair.current === key) activePair.current = '';
    };
  }, [resume, vacancy, retry, resumeStatus]);

  function clearResult() {
    cancelAdaptation.current?.();
    setResult(null);
    setAdaptError(false);
  }

  function updateUrl(value: string) {
    setUrl(value);
    if (httpsVacancyUrl(value) === canonicalUrl) return;
    cancelVacancy.current?.();
    setVacancy(null);
    setVacancyStatus('idle');
    clearResult();
  }

  function applyText() {
    const text = vacancyText.trim();
    if (text.length < 20) return;
    const key = 'text:' + text;
    if (vacancy?.key === key) {
      setShowText(false);
      return;
    }
    cancelVacancy.current?.();
    setVacancyStatus('idle');
    clearResult();
    const data = pastedVacancy(text);
    setVacancy({key, data: {...data, url: canonicalUrl}});
    setShowText(false);
  }

  function anotherVacancy() {
    cancelVacancy.current?.();
    clearResult();
    setUrl('');
    setVacancy(null);
    setVacancyStatus('idle');
    setVacancyText('');
    setShowText(false);
    requestAnimationFrame(() => vacancyInput.current?.focus());
  }

  function chooseProfile(profile: LocalProfile) {
    activeFile.current?.abort();
    activeFile.current = null;
    setResumeStatus('');
    setResumeError('');
    if (resume?.id !== profile.id || adaptError) {
      clearResult();
      setResume(profile);
      if (adaptError && resume?.id === profile.id) setRetry(attempt => attempt + 1);
    }
    try {
      saveLastProfile(profile);
    } catch {
      setResumeError('Не удалось запомнить профиль в браузере.');
    }
  }

  async function importFile(file: File) {
    activeFile.current?.abort();
    const controller = new AbortController();
    activeFile.current = controller;
    setResumeStatus('Читаем резюме…');
    setResumeError('');
    clearResult();
    try {
      const {text, filename} = await parseResumeFile(file, controller.signal, () => {
        if (!controller.signal.aborted) setResumeStatus('Распознаём скан…');
      });
      if (controller.signal.aborted) return;
      const profile = {id: crypto.randomUUID(), name: filename.trim().slice(0, 100), sourceFilename: filename, text};
      setResume(profile);
      try {
        saveLastProfile(profile);
        const raw = localStorage.getItem(PROFILE_STORAGE_KEY);
        const stored = readProfiles(raw);
        if (stored.length < 5) {
          const updated = saveProfile(stored, profile);
          writeProfiles(localStorage, raw, updated);
          setProfiles(updated);
        }
      } catch {
        setResumeError('Резюме прочитано. Не удалось сохранить его в профилях.');
      }
    } catch (error) {
      if (!controller.signal.aborted) {
        setResume(null);
        setResumeError(error instanceof Error ? error.message : 'Не удалось прочитать файл.');
      }
    } finally {
      if (activeFile.current === controller) {
        activeFile.current = null;
        setResumeStatus('');
      }
    }
  }

  useEffect(() => {
    function paste(event: ClipboardEvent) {
      const file = event.clipboardData?.files[0];
      if (!file || result) return;
      event.preventDefault();
      void importFile(file.type === 'image/png' && !/\.png$/i.test(file.name)
        ? new File([file], 'Резюме.png', {type: file.type}) : file);
    }
    window.addEventListener('paste', paste);
    return () => window.removeEventListener('paste', paste);
  });

  const count = vacancy?.data.skills.length ?? 0;
  const skillWord = {one: 'навык', few: 'навыка', many: 'навыков', other: 'навыков'}[plurals.select(count) as 'one' | 'few' | 'many' | 'other'];
  const adapting = !!(resume && vacancy && !resumeStatus && !adaptError && !result);

  return <div className="job-shell">
    <JobMatchHeader compact={!!result}/>
    <main id="main-content" className={result ? 'job-main job-main-result' : 'job-main'}>
      {result && vacancy ? <ResultPanel result={result} originalResume={resume?.text} vacancy={vacancy.data} onReset={anotherVacancy}/> : <>
        <section className="job-intro">
          <div className="job-eyebrow">Адаптация под вакансию</div>
          <h1>Резюме под вакансию — <span>за два клика</span></h1>
          <p>Вставьте ссылку на вакансию hh.ru и загрузите резюме. Дальше всё произойдёт само.</p>
          <InstallPrompt home/>
        </section>

        <section className={`job-card ${vacancyStatus === 'loading' ? 'job-loading' : ''}`} aria-labelledby="job-vacancy">
          <h2 id="job-vacancy"><b aria-hidden="true">1</b>Вакансия</h2>
          <div className="job-url">
            <JobIcon name="link"/>
            <input ref={vacancyInput} aria-label="Ссылка на вакансию" type="text" inputMode="url" autoCapitalize="none" spellCheck={false} autoComplete="off"
              aria-describedby="job-vacancy-status" placeholder="https://hh.ru/vacancy/12345678"
              onPaste={event => {
                const clipboard = event.clipboardData;
                const link = [clipboard.getData('text/plain'), ...clipboard.getData('text/uri-list').split(/\r?\n/)]
                  .map(pastedVacancyLink).find(Boolean);
                if (link) {
                  event.preventDefault();
                  updateUrl(link);
                  if (httpsVacancyUrl(link) === canonicalUrl && (vacancyStatus === 'error' || vacancy?.key.startsWith('text:'))) {
                    setVacancy(null);
                    clearResult();
                    setVacancyRetry(attempt => attempt + 1);
                  }
                  setShowText(false);
                }
              }}
              value={url} onChange={event => updateUrl(pastedVacancyLink(event.target.value) || event.target.value)}/>
          </div>
          <div className="job-hint" id="job-vacancy-status" role="status" aria-live="polite">
            {vacancyStatus === 'error' ? (
              failureCode === 410 ? 'Вакансия в архиве. Выберите актуальную вакансию.'
              : failureCode === 404 ? 'Вакансия не найдена. Проверьте ссылку.'
              : failureCode === 429 ? 'Слишком много запросов. Повторите через несколько минут.'
              : failureCode === 0 ? 'Нет связи с сервером. Проверьте подключение и повторите загрузку.'
              : 'Не удалось прочитать страницу вакансии.')
              : vacancyStatus === 'loading' ? 'Загружаем вакансию…'
                : vacancy ? <div className="job-vacancy-loaded">
                  <b aria-hidden="true">{Array.from(vacancy.data.company || vacancy.data.title)[0]?.toLocaleUpperCase('ru')}</b>
                  <span><strong>{vacancy.data.title}</strong>{vacancy.data.company && <> · {vacancy.data.company}</>}
                    <small>Загружено{count > 0 && ` · ${count} ${skillWord}`}</small></span>
                </div> : url && !canonicalUrl ? 'Вставьте прямую ссылку вида https://hh.ru/vacancy/12345678' : 'Ссылка загрузится автоматически.'}
          </div>
          {vacancy && vacancy.key === canonicalUrl && <details open className="job-description">
            <summary>Текст вакансии</summary>
            <div>{vacancy.data.text}</div>
          </details>}
          <div className="job-fallback">
            {vacancyStatus === 'error'
              ? <><button type="button" className="job-text-button" onClick={() => setVacancyRetry(attempt => attempt + 1)}>Повторить загрузку</button>{' · '}</>
              : 'Нет ссылки? '}
            <button type="button" className="job-text-button" aria-expanded={showText} aria-controls="job-vacancy-text"
              onClick={() => setShowText(value => !value)}>Вставить текст</button>
          </div>
          <div id="job-vacancy-text" className="job-text-editor" hidden={!showText}>
            <textarea aria-label="Текст вакансии" maxLength={30000} value={vacancyText}
              onChange={event => setVacancyText(event.target.value)}/>
            <button type="button" className="job-outline" disabled={vacancyText.trim().length < 20} onClick={applyText}>Применить текст</button>
          </div>
        </section>

        <section className="job-card" aria-labelledby="job-resume">
          <h2 id="job-resume"><b aria-hidden="true">2</b>Резюме</h2>
          <input type="file" ref={input} hidden accept={RESUME_FILE_ACCEPT} onChange={event => {
            const file = event.currentTarget.files?.[0];
            event.currentTarget.value = '';
            if (file) void importFile(file);
          }}/>
          <button type="button" className={`job-drop ${dragging ? 'job-dragging' : ''}`} onClick={() => input.current?.click()}
            onDragOver={event => {event.preventDefault(); setDragging(true);}} onDragLeave={() => setDragging(false)}
            onDrop={event => {
              event.preventDefault();
              setDragging(false);
              const file = event.dataTransfer.files[0];
              if (file) void importFile(file);
            }}>
            <span className="job-upload-icon"><JobIcon name={resume && !resumeStatus ? 'check' : 'upload'}/></span>
            <strong aria-live="polite">{resumeStatus || (resume ? resume.sourceFilename || resume.name : <>
              <span className="job-drop-touch">Выберите файл резюме</span>
              <span className="job-drop-pointer">Перетащите резюме</span>
            </>)}</strong>
            <span>{resume && !resumeStatus ? 'Резюме загружено · выберите другой файл' : 'Word, PDF, PNG или TXT · до 10 МБ'}</span>
          </button>
          {profiles.length > 0 && <div className="job-profiles" aria-label="Сохранённые резюме">{profiles.map(profile =>
            <button type="button" key={profile.id} aria-pressed={profile.id === resume?.id}
              onClick={() => chooseProfile(profile)}>{profile.sourceFilename || profile.name}</button>)}</div>}
          <p className="job-hint">Резюме с hh.ru{' '}
            <a href="https://hh.ru/applicant/resumes" target="_blank" rel="noopener noreferrer">скачать файлом</a>{' '}
            — и перетащить сюда. Файл обрабатывается в браузере.</p>
          {resume && <p className="job-hint" role="status">Последнее выбранное резюме запоминается в этом браузере.</p>}
          {resumeError && <p className="job-error" role="alert">{resumeError}</p>}
        </section>
        {adapting && <div className="job-card job-skeleton" role="status">Собираем…<i/><i/></div>}
        {adaptError && <div className="job-error" role="alert">Не удалось адаптировать резюме.{' '}
          <button type="button" className="job-text-button" onClick={() => {setAdaptError(false); setRetry(value => value + 1);}}>Повторить</button>
        </div>}
      </>}
    </main>
    <JobMatchFooter/>
  </div>;
}
