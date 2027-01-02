import {useEffect, useMemo, useRef, useState, type Ref} from 'react';
import {copyResultText} from '../mvp/copy-text';
import {downloadResume} from '../mvp/download-resume';
import {improveResume, resumeTips} from '../mvp/resume-improvement';
import {JobIcon} from './jobhelp-icons';

export function ResumeEditor({source, edits, onChange, onUse, heading}: {
  heading: Ref<HTMLHeadingElement>;
  source: string;
  edits?: string;
  onChange: (value: string) => void;
  onUse: (value: string) => void;
}) {
  const initial = useMemo(() => improveResume(source), [source]);
  const draft = edits ?? initial.text;
  const tips = useMemo(() => resumeTips(draft), [draft]);
  const [original, setOriginal] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const editor = useRef<HTMLTextAreaElement>(null);
  const request = useRef<AbortController | null>(null);
  const valid = draft.trim().length >= 20 && draft.length <= 100000;
  useEffect(() => () => request.current?.abort(), []);

  function select(line: string) {
    setOriginal(false);
    requestAnimationFrame(() => {
      const field = editor.current;
      if (!field) return;
      const offset = field.value.indexOf(line);
      if (offset < 0) return;
      field.focus();
      field.setSelectionRange(offset, offset + line.length);
      field.scrollIntoView({block:'center'});
    });
  }

  async function output(format: 'copy' | 'docx' | 'pdf') {
    if (busy || !valid || original) return;
    setFeedback('');
    setBusy(true);
    const controller = new AbortController();
    request.current = controller;
    const timeout = setTimeout(() => controller.abort('timeout'), 30000);
    try {
      if (format === 'copy') {
        const outcome = await copyResultText(draft.trim(), navigator.clipboard?.writeText?.bind(navigator.clipboard));
        if (outcome !== 'copied') {
          editor.current?.select();
          setFeedback('Скопируйте выделенный текст вручную.');
        } else setFeedback('Текст скопирован.');
      } else {
        await downloadResume(format, 'Резюме', draft.trim(), controller.signal);
      }
    } catch {
      setFeedback('Не удалось скачать файл. Скопируйте текст или повторите попытку.');
    } finally {
      clearTimeout(timeout);
      setBusy(false);
    }
  }

  return <section className="job-card improve-editor" aria-label="Редактор резюме">
    <h2 ref={heading} tabIndex={-1}><b aria-hidden="true">2</b>Проверка текста</h2>
    <div role="status" className="improve-changes">
      {initial.changes.length ? <>
        <strong>Что изменилось в черновике</strong>
        <ul>{initial.changes.map(change => <li key={change}>{change}</li>)}</ul>
      </> : <p>Оставили исходные формулировки. Проверьте текст и внесите правки в редакторе.</p>}
    </div>
    <div className="job-tabs" role="group" aria-label="Сравнить версии">
      <button type="button" aria-pressed={!original} onClick={() => setOriginal(false)}>Черновик</button>
      <button type="button" aria-pressed={original} onClick={() => setOriginal(true)}>Оригинал</button>
    </div>
    {original ? <div className="improve-original" tabIndex={0}>{source}</div> :
      <textarea ref={editor} value={draft} aria-label="Текст улучшенного резюме" rows={14}
        maxLength={100000} readOnly={busy} onChange={event => {onChange(event.target.value); setFeedback('');}}/>}
    <div className="improve-meta">
      <span>{(original ? source : draft).length.toLocaleString('ru-RU')} знаков</span>
      {!original && edits !== undefined && edits !== initial.text && <button className="job-text-button" disabled={busy}
        onClick={() => {onChange(initial.text); setFeedback('');}}>Отменить мои правки</button>}
    </div>
    {!original && <>
      {!valid && <p className="job-error" role="alert">Оставьте от 20 до 100 000 знаков.</p>}
      <div className="job-actions">
        <button className="job-copy" disabled={!valid || busy} onClick={() => output('copy')}><JobIcon name="copy"/>Скопировать резюме</button>
        <div className="job-exports">{(['docx','pdf'] as const).map(format =>
          <button key={format} className="job-outline" disabled={!valid || busy} onClick={() => output(format)}>
            <JobIcon name="download"/>{format.toUpperCase()}
          </button>)}</div>
      </div>
      {feedback && <p role="status">{feedback}</p>}
      <p className="improve-note">Текст редактируется в браузере. Для скачивания DOCX или PDF черновик передаётся на сервер JobHelp.</p>
    </>}
    {tips.length > 0 && <div className="improve-tips">
      <h3>Что ещё уточнить в черновике</h3>
      {tips.map(({title, line, advice}) => <details key={title}>
        <summary>{title}</summary>
        {line && <blockquote>{line.length > 180 ? line.slice(0,177)+'…' : line}</blockquote>}
        <p>{advice}</p>
        {line && <button className="job-text-button" onClick={() => select(line)}>К фрагменту</button>}
      </details>)}
    </div>}
    {!original && <>
      <button className="job-outline improve-use" disabled={!valid || busy} onClick={() => onUse(draft.trim())}>
        Использовать для вакансии <JobIcon name="arrow"/>
      </button>
      <p className="improve-note">Черновик доступен до обновления страницы. Оригинал останется без изменений. Проверьте даты, суммы и формулировки.</p>
    </>}
  </section>;
}

export function ResumeSources() {
  return <details className="improve-sources">
    <summary>На чём основаны рекомендации</summary>
    <p>Редактор применяет правила к тексту в браузере. Если сведений не хватает, вы увидите подсказку.</p>
    <ul>
      <li><a href="https://hh.ru/article/32717" target="_blank" rel="noopener noreferrer">hh.ru</a> — действия, результаты и примеры вместо общих качеств.</li>
      <li><a href="https://www.michaelpage.co.uk/advice/career-advice/cover-letter-and-cv-advice/what-employers-and-recruiters-look-cv" target="_blank" rel="noopener noreferrer">Michael Page</a> — короткие списки и опыт от нового к старому.</li>
      <li><a href="https://www.roberthalf.com/us/en/insights/landing-job/the-dos-and-donts-of-resume-writing" target="_blank" rel="noopener noreferrer">Robert Half</a> — краткое вступление и отдельный раздел навыков.</li>
    </ul>
  </details>;
}
