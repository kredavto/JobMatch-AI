import {useEffect,useRef,useState} from 'react';

type Choice={id:string;title:string;key:string;created?:string};
export type RemovalOffer={choices:Choice[];suggested:string|null};

function describe(row:Choice){
  const date=row.created?.split('-').reverse().join('.');
  return row.title+(date?' · '+date:'')+' · '+row.id.slice(0,5)+'…'+row.id.slice(-5);
}

export default function ResumeLimit({offer,source,title,busy,onCancel,onConfirm}:{
  offer:RemovalOffer;source:string;title:string;busy:boolean;
  onCancel:()=>void;onConfirm:(choice:Choice)=>void;
}){
  const heading=useRef<HTMLHeadingElement>(null);
  const [suggesting,setSuggesting]=useState(!!offer.suggested);
  const [selection,setSelection]=useState('');
  const selected=offer.choices.find(row=>row.id===(suggesting?offer.suggested:selection));
  const [confirming,setConfirming]=useState(false);
  useEffect(()=>{heading.current?.focus();},[confirming,suggesting]);
  const chooseAnother=()=>{setSelection('');setSuggesting(false);setConfirming(false);};
  return <section className="hh-limit" aria-labelledby="hh-limit-title">
    <h3 id="hh-limit-title" ref={heading} tabIndex={-1}>{confirming?'Подтвердите удаление':'На hh.ru уже 20 резюме'}</h3>
    {!confirming&&<>
      <p>Чтобы создать «{title}», нужно освободить одно место. Оригинал «{source}» останется в аккаунте.</p>
      {suggesting?<p>Предлагаем удалить самое давнее резюме по дате создания среди остальных.</p>:<>
        {!offer.suggested&&<p>Даты создания неполные или совпадают. Выберите резюме для удаления.</p>}
        <label>Какое резюме удалить?
          <select value={selection} onChange={e=>setSelection(e.target.value)} disabled={busy}>
            <option value="">Выберите резюме</option>
            {offer.choices.map(row=><option key={row.id} value={row.id}>{describe(row)}</option>)}
          </select>
        </label>
      </>}
    </>}
    {selected&&<>
      <strong>{describe(selected)}</strong>
      <a href={'https://hh.ru/resume/'+selected.id} target="_blank" rel="noopener noreferrer">Проверить резюме на hh.ru</a>
      {confirming?<p>Удаление может быть необратимым. После удаления помощник создаст копию «{source}» под названием «{title}» и подготовит письмо. Если hh.ru прервёт создание копии, вернуть удалённое резюме автоматически не получится.</p>:
        <button type="button" className="job-outline" disabled={busy} onClick={()=>setConfirming(true)}>Выбрать это резюме</button>}
      {(suggesting||confirming)&&<button type="button" className="job-outline" disabled={busy} onClick={chooseAnother}>Нет, выбрать другое</button>}
    </>}
    <button type="button" className="job-outline" disabled={busy} onClick={onCancel}>Отменить без удаления</button>
    {confirming&&selected&&<button type="button" className="job-copy" disabled={busy} onClick={()=>onConfirm(selected)}>Удалить и создать копию</button>}
  </section>;
}
