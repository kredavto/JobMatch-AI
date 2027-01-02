import {useRef,useState} from 'react';
import ResumeLimit,{type RemovalOffer} from './hh-resume-limit';

const cloud=process.env.NEXT_PUBLIC_JOBMATCH_CLOUD==='1';
import {employerAnswers,validSalary,type SalaryBasis} from '../mvp/employer-answers';
import type {EditedResume} from '../mvp/resume-editor';

type Row={id:string;title:string};
export default function HHAssistant({result,vacancy,originalResume=''}:{originalResume?:string;result:EditedResume;vacancy:string}) {
  const desktop=useRef<HTMLDialogElement>(null);
  const [about,setAbout]=useState(()=>result.profile??'');
  const [draftTitle,setDraftTitle]=useState(result.title);
  const [rows,setRows]=useState<Row[]>([]);
  const [id,setId]=useState('');
  const [consent,setConsent]=useState(false);
  const [offer,setOffer]=useState<RemovalOffer>();
  const [busy,setBusy]=useState(false);
  const [report,setReport]=useState<string[]>([]);
  const [message,setMessage]=useState('');
  const [stage,setStage]=useState('list');
  const [url,setUrl]=useState('');
  const [query,setQuery]=useState('');
  const [options,setOptions]=useState<string[]>([]);
  const [review,setReview]=useState(false);
  const [salary,setSalary]=useState('');
  const [basis,setBasis]=useState<SalaryBasis>('unspecified');
  const invalidSalary=!!salary.trim()&&!validSalary(salary);
  const [letter,setLetter]=useState(result.coverLetter);
  const selectedRow=rows.find(row=>row.id===id);
  const matches=rows.filter(row=>row.title===result.title);
  const locked=stage!=='list'&&stage!=='start';
  const [prompt,setPrompt]=useState<{url:string;title:string;message:string;answer:(accept:boolean)=>void}>();
  const viewer=useRef(0);
  async function watchConfirmations(dialog:HTMLDialogElement){
    const send=async(action:string,key?:string,accept?:boolean)=>{
      const response=await fetch('/local-hh',{method:'POST',redirect:'error',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({action,key,accept})});
      if(!response.ok)throw Error();
      return response.json();
    };
    const version=++viewer.current;
    while(dialog.open&&version===viewer.current){
      try{
        const pending=await send('watchConfirm');
        if(!dialog.open||version!==viewer.current)return;
        if(pending.state==='confirm'){
          const accept=await new Promise<boolean>(resolve=>{
            const timer=setTimeout(()=>resolve(false),50000);
            setPrompt({...pending,answer:(value:boolean)=>{clearTimeout(timer);resolve(value);}});
          });
          if(version===viewer.current)setPrompt(undefined);
          await send('answerConfirm',pending.key,accept);
        }
      }catch{return;}
      await new Promise(resolve=>setTimeout(resolve,1500));
    }
  }
  function openDesktop(){
    const dialog=desktop.current;
    const frame=dialog?.querySelector('iframe');
    if(dialog&&frame){
      frame.src='/desktop/vnc.html?autoconnect=true&resize=scale&path=desktop/socket&reconnect=true';
      dialog.showModal();
      if(cloud)void watchConfirmations(dialog);
    }
  }
  async function request(action:string,selection=query,removal?:RemovalOffer['choices'][number]){
    const token=location.hash.match(/^#hh-agent=([a-f0-9]{64})$/)?.[1];
    if(!cloud&&!token){setMessage('Откройте личную ссылку, которую показывает локальный помощник на компьютере. В обычной вкладке доступен ручной перенос.');return;}
    const selectedTitle=action==='useSelected'?selectedRow?.title:
      action==='review'?draftTitle:result.title;
    if(!selectedTitle)return;
    if(action==='useSelected')action='existing';
    setBusy(true);
    setMessage('');
    setReport([]);
    if(action!=='review'){setSalary('');setBasis('unspecified');}
    if(action==='start'||action==='specialize'||action==='replace')setStage('verify');
    try{
      const response=await fetch('/local-hh',{method:'POST',redirect:'error',headers:{...(cloud?{}:{Authorization:'Bearer '+token}),'Content-Type':'application/json'},
        body:JSON.stringify(action==='list'||action==='cancelRemoval'?{action}:{
          action,id,query:selection,title:selectedTitle,about,vacancy,consent,letter:action==='review'?letter:undefined,
          ...(removal&&{removeId:removal.id,removalKey:removal.key,confirmRemoval:true})
        })});
      if(!response.ok)throw Error();
      const data=await response.json();
      if(data.state==='limit'&&cloud){
        setOffer({choices:data.choices,suggested:data.suggested});
        setStage('limit');
      }
      if(data.state==='cancelled'){setOffer(undefined);setConsent(false);setStage('start');}
      if(data.state==='reload'||data.state==='disconnected'){
        setOffer(undefined);
        setRows([]);setId('');setConsent(false);setStage('list');setReview(false);setUrl('');setOptions([]);setQuery('');
        setMessage(data.message||'Сеанс hh.ru завершён.');
      }
      if(data.state==='list'){setRows(data.rows);setStage('start');}
      if(data.state==='specialty'){
        setOptions(data.options??[]);
        setStage('specialty');
        if(data.options?.length===0)setMessage('Совпадений нет. Измените запрос.');
      }
      if(data.state==='paused')setMessage(data.message);
      if(data.state==='saved'){
        setDraftTitle(selectedTitle);
        if(action==='existing'||data.replaced)setReview(true);
        if(data.replaced){setLetter(result.coverLetter);setOffer(undefined);setMessage('Копия сохранена. Проверьте письмо перед заполнением формы. Отклик не отправлен.');}
        setUrl(data.url);setStage('saved');
      }
      if(data.state==='review'){
        const confirmation=data.fills===0?'Сохранённое письмо совпадает с черновиком.':data.fills===1?'Письмо вставлено.':data.fills===2?'Письмо восстановлено после обновления формы.':'';
        setMessage(confirmation+' Проверьте резюме и письмо в браузере помощника. Отклик ещё не отправлен.');
        const questions=data.questions??[];
        if(questions.length){
          const answers=await employerAnswers(originalResume,questions,undefined,salary,basis);
          let filled:number[]=[];
          if(answers.length){
            const reply=await fetch('/local-hh',{method:'POST',redirect:'error',headers:{...(cloud?{}:{Authorization:'Bearer '+token}),'Content-Type':'application/json'},
              body:JSON.stringify({action:'answers',batch:data.batch,id,title:selectedTitle,about,vacancy,answers:answers.map(({index,answer})=>({index,answer}))})});
            if(!reply.ok)throw Error();
            filled=(await reply.json()).filled??[];
          }
          setReport(['Заполнено вопросов — '+filled.length+' из '+questions.length,...questions.map((q:{label:string},i:number)=>{
            const item=answers.find(a=>a.index===i);
            if(!item)return q.label+' — Нужен ваш ответ';
            if(!filled.includes(i))return q.label+' — Вставка не подтверждена. Проверьте поле на hh.ru.';
            return q.label+' — '+item.answer+(item.partial?' Уточните стаж перед отправкой.':'');
          })]);
        }else setReport([result.request?.answer&&letter.includes(result.request.answer)?'Ответ из резюме включён в письмо. Дополнительных полей на этом шаге нет.':data.notice?'hh.ru упоминает вопросы работодателя, но доступных полей на этом шаге нет. Кнопка «Откликнуться» не нажата.':'На этом шаге нет доступных полей вопросов.']);
        if(cloud)openDesktop();
      }
    }catch{
      if(action==='start'||action==='replace'||action==='cancelRemoval'){
        setOffer(undefined);setConsent(false);setId('');setStage('list');
        setMessage('Не удалось проверить результат. Проверьте список резюме на hh.ru перед новой попыткой.');
        return;
      }
      setMessage(action==='review'?'Не удалось подтвердить заполнение формы. Проверьте её в браузере помощника. Отклик не отправлен.':
        'Проверьте вход и открытую страницу hh.ru в браузере помощника. Сохранение не подтверждено.');
    }finally{setBusy(false);}
  }
  return <section className="job-card hh-transfer" aria-label="Помощник hh.ru">
    <h3>Перенос на hh.ru</h3>
    {result.request&&<p>Запрос из описания вакансии — {result.request.question}. Ответ — {result.request.answer||'Нужна проверка'} {result.request.engine&&'· '+result.request.engine}</p>}
    {cloud&&<>
      <p>Войдите на hh.ru в браузере на вашем сервере. Администратор сервера имеет доступ к сеансу. Для ввода на телефоне используйте клавиатуру в боковом меню окна.</p>
      <button className="job-outline" disabled={busy} onClick={()=>openDesktop()}>Открыть hh.ru в JobHelp</button>
      <dialog className="hh-desktop" ref={desktop} aria-label="Облачный браузер hh.ru" onClose={e=>{viewer.current++;prompt?.answer(false);setPrompt(undefined);e.currentTarget.querySelector('iframe')?.removeAttribute('src');}}>
        <button className="job-outline" onClick={()=>desktop.current?.close()}>← Вернуться в JobHelp</button>
        {prompt&&<section role="alertdialog" aria-label="Подтверждение hh.ru" style={{position:'absolute',inset:0,zIndex:2,background:'#101115',padding:24,overflow:'auto',overflowWrap:'anywhere'}}>
          <h3>{prompt.title}</h3><p>{prompt.url}</p><p>{prompt.message}</p>
          <button className="job-outline" onClick={()=>prompt.answer(false)}>Отмена</button>
          <button className="job-outline" onClick={()=>prompt.answer(true)}>Подтвердить удаление этого резюме</button>
        </section>}
        <iframe title="Браузер помощника" />
      </dialog>
      <button className="job-outline" disabled={busy} onClick={()=>{if(window.confirm('Закрыть браузер и завершить сеанс hh.ru на сервере?'))void request('disconnect');}}>Завершить сеанс hh.ru</button>
    </>}
    <p>Дубликат публикуется с видимостью оригинала. Изменятся только название и раздел «О себе» в копии.</p>
    <label>Название<input readOnly value={result.title}/></label>
    <label>О себе<textarea rows={7} maxLength={4000} value={about} disabled={busy||locked} onChange={e=>setAbout(e.target.value)}/></label>
    {!locked&&<button className="job-outline" onClick={async()=>{
      try{await navigator.clipboard.writeText(about);setMessage('Раздел «О себе» скопирован.');}catch{setMessage('Выделите текст и скопируйте вручную.');}
    }} disabled={!about.trim()}>Скопировать «О себе»</button>}
    {stage==='list'&&<>{!cloud&&<p>Для автоматического переноса нужен локальный помощник JobHelp с открытым аккаунтом hh.ru. На телефоне используйте его личную HTTPS-ссылку.</p>}
      <button className="job-outline" disabled={busy} onClick={()=>request('list')}>Загрузить мои резюме</button></>}
    {stage==='start'&&<>
      <p>Загружено резюме — {rows.length}</p>
      {matches.length===1&&<>
        <p>На hh.ru уже есть «{result.title}». Используем сохранённый текст без изменений и повторной публикации.</p>
        <button className="job-copy" disabled={busy} onClick={()=>request('existing')}>Использовать сохранённое резюме</button>
      </>}
      {matches.length>1&&<p>Несколько резюме с таким названием. Для безопасного выбора откройте hh.ru вручную.</p>}
      <label>Исходное резюме<select value={id} disabled={busy} onChange={e=>{setId(e.target.value);setConsent(false);}}>
        <option value="">Выберите оригинал</option>{rows.map(row=><option key={row.id} value={row.id}>{row.title}</option>)}
      </select></label>
      {selectedRow&&selectedRow.title!==result.title&&rows.filter(row=>row.title===selectedRow.title).length===1&&<button className="job-outline" disabled={busy} onClick={()=>request('useSelected')}>Открыть черновик с выбранным резюме</button>}
      <label><input type="checkbox" checked={consent} disabled={matches.length>0||!id||busy} onChange={e=>setConsent(e.target.checked)}/> Проверил текст и разрешаю публикацию копии. Автоматизация ограничена правилами hh.ru и может привести к блокировке.</label>
      <button className="job-copy" disabled={matches.length>0||!id||!consent||!about.trim()||busy} onClick={()=>request('start')}>Создать дубликат на hh.ru</button>
    </>}
    {cloud&&stage==='limit'&&offer&&selectedRow&&<ResumeLimit
      offer={offer} source={selectedRow.title} title={result.title} busy={busy}
      onCancel={()=>request('cancelRemoval')} onConfirm={choice=>request('replace','',choice)}/>}
    {stage==='specialty'&&<>
      <label>Уточните специальность<input value={query} maxLength={80} disabled={busy} placeholder="Например, работа с клиентами" onChange={e=>{setQuery(e.target.value);setOptions([]);}}/></label>
      <button className="job-outline" disabled={busy||query.trim().length<3} onClick={()=>request('search')}>Найти специальность</button>
      {options.length>0&&<p>Выберите специальность для публикации копии и сохранения текста.</p>}
      {options.map(option=><button key={option} className="job-outline" disabled={busy} onClick={()=>request('specialize',option)}>{option}</button>)}
      <button className="job-outline" disabled={busy} onClick={()=>setStage('verify')}>Завершить в браузере помощника</button>
    </>}
    {stage==='verify'&&busy&&offer&&<p>Проверяем список резюме и готовим копию. Дождитесь результата.</p>}
    {stage==='verify'&&<button className="job-copy" disabled={busy} onClick={()=>request('verify')}>Проверить копию и сохранить текст</button>}
    {stage==='saved'&&<>
      <a className="job-outline" href={url} target="_blank" rel="noopener noreferrer">Открыть сохранённое резюме</a>
      {!review?<button className="job-copy" onClick={()=>setReview(true)}>Отправить отклик</button>:<>
        <h3>Проверка отклика</h3><p>Резюме — {draftTitle}</p><p>{result.title}</p>
        <label>Сопроводительное письмо<textarea rows={9} disabled={busy} value={letter} onChange={e=>setLetter(e.target.value)}/></label>
        <label>Зарплатные ожидания в рублях (необязательно)<input value={salary} disabled={busy} maxLength={32} autoComplete="off" placeholder="Например, от 100 000 рублей" onChange={e=>setSalary(e.target.value)}/></label>
        {salary.trim()&&!invalidSalary&&<label>Сумма в месяц
          <select value={basis} disabled={busy} onChange={e=>setBasis(e.target.value as SalaryBasis)}>
            <option value="unspecified">Без уточнения налогов</option>
            <option value="net">На руки</option>
            <option value="gross">До вычета налогов</option>
          </select>
        </label>}
        {invalidSalary?<p role="alert">Введите сумму в рублях, например «от 100 000 рублей».</p>:<p>Только для этой вакансии. Если работодатель уточняет налоги, выберите тот же вариант. Сумма не пересчитывается.</p>}
        <p>Помощник заполнит доступные вопросы фактами из исходного резюме. Проверьте ответы перед отправкой на hh.ru.</p>
        <p>Финальная отправка — вручную на hh.ru.</p>
        {report.map((line,i)=><p key={i}>{line}</p>)}
        <button className="job-copy" disabled={busy||invalidSalary||!letter.trim()} onClick={()=>request('review')}>Заполнить форму на hh.ru</button>
      </>}
    </>}
    <p role="status">{busy?'Проверяем данные…':message}</p>
  </section>;
}
