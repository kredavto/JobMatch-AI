import {randomUUID} from 'node:crypto';
import {stat} from 'node:fs/promises';
// Load the matching removal logic when the cloud session reloads this module.
const {offerRemoval,consumeRemoval,deleteSelected,sameList}=await import('./resume-limit.mjs'+new URL(import.meta.url).search);
const profile='https://hh.ru/applicant/resumes/';
const clean=s=>s.replace(/\s+/gu,' ').trim();
const by=(p,role,name)=>p.getByRole(role,{name,exact:typeof name==='string'});
const onHH=p=>{
  const u=new URL(p.url());
  if(u.protocol!=='https:'||!/(^|\.)hh\.ru$/.test(u.hostname)||/captcha|login|account\/signin/i.test(u.pathname)) throw Error('login');
  return u;
};
async function press(p,locator) {
  onHH(p);
  await locator.click({timeout:4000});
}
async function load(p,url) {
  await p.goto(url,{waitUntil:'domcontentloaded',timeout:25000});
  onHH(p);
}
// Release the previous document and its subframes before loading another
// large HH page. Cookies remain in the authenticated browser context.
async function releaseDocument(p){
  if(p.url()!=='about:blank')await p.goto('about:blank',{waitUntil:'load',timeout:8000});
}
async function cards(p) {
  await releaseDocument(p);
  // The recommendations above the list also contain a resume search link.
  // Wait for the list itself, without waiting for unrelated page resources.
  await p.goto(profile,{waitUntil:'commit',timeout:30000});
  onHH(p);
  const heading=by(p,'heading','Мои резюме');
  const login=p.getByText(/войдите в профиль для поиска работы/i);
  await heading.or(login).first().waitFor({timeout:20000});
  if(await login.isVisible())throw Error('login');
  // Cards without recommendations have no /search/vacancy link.
  const buttons=p.getByRole('button').filter({hasText:/Постоянная работа|Подработка|Стажировка|Проектная работа|Уровень дохода|На месте работодателя|Удалённо/i});
  const links=p.locator('a[href*="search/vacancy?"][href*="resume="][href*="from=resumelist"]:visible');
  await buttons.or(links).first().waitFor({timeout:12000});
  await p.evaluate(()=>window.scrollTo(0,document.body.scrollHeight));
  await p.waitForLoadState('domcontentloaded');
  const rows=[];
  const missing=[];
  for(const button of await buttons.all()){
    const lines=(await button.innerText()).split('\n').map(clean).filter(Boolean);
    if(lines.length<2||!lines.some(line=>/^(Постоянная работа|Подработка|Стажировка|Проектная работа|Уровень дохода|На месте работодателя|Удалённо)/i.test(line)))continue;
    const title=/^(Постоянная работа|Подработка|Стажировка|Проектная работа)$/i.test(lines[0])?lines[1]:lines[0];
    const card=button.locator('xpath=ancestor::*[count(.//*[self::button or @role="button"])>=2][1]');
    const link=card.locator('a[href*="search/vacancy?"][href*="resume="][href*="from=resumelist"]');
    const href=await button.getAttribute('href');
    let id=href?.match(/\/resume\/(\w{12,80})(?:[?#]|$)/)?.[1];
    if(!id&&await link.count()===1){
      id=new URL(await link.getAttribute('href'),profile).searchParams.get('resume');
    }
    if(id&&/^\w{12,80}$/.test(id))rows.push({id,title,card});
    else missing.push({button,title,card});
  }
  for(const {button,title,card} of missing){
    await press(p,button);
    await p.waitForURL(u=>/^\/resume\/\w{12,80}$/.test(u.pathname),{timeout:8000});
    const id=onHH(p).pathname.split('/').pop();
    await by(p,'heading',title).waitFor();
    rows.push({id,title,card});
    await p.goBack({waitUntil:'commit'});
    await by(p,'heading','Мои резюме').waitFor({timeout:15000});
  }
  onHH(p);
  if(new Set(rows.map(row=>row.id)).size!==rows.length||rows.length<await links.count()||!rows.length)throw Error('cards');
  return rows;
}
const publicList=rows=>rows.map(({id,title})=>({id,title}));
const paused=message=>({state:'paused',message});
const same=(a,b)=>a.id===b.id&&a.title===b.title;
const field=p=>p.locator('textarea:visible:not([readonly]):not([disabled]):not([aria-hidden=true]),[contenteditable=true]:visible');
const value=locator=>locator.evaluate(el=>'value' in el?el.value:el.innerText);
async function openAbout(p,id,title,job){
  job.step='заголовок копии';
  await by(p,'heading',title).waitFor({timeout:15000});
  if(onHH(p).pathname!=='/resume/'+id)throw Error('target');
  job.step='раздел «О себе»';
  const heading=visibleText(p,'О себе');
  await heading.first().waitFor({timeout:12000});
  const section=heading.first().locator('xpath=ancestor::*[.//button or .//*[@role="button"] or .//a][1]');
  const edit=section.getByText(/^(Посмотреть вс[её]|Редактировать|Изменить|Добавить)$/i).filter({visible:true});
  const blank=section.getByRole('button',{name:'',exact:true});
  if(onHH(p).pathname!=='/resume/'+id)throw Error('target');
  await press(p,await edit.count()===1?edit:blank);
  job.step='поле ввода';
  await field(p).waitFor({timeout:15000});
  job.step='заголовок редактора';
  await heading.first().waitFor();
  job.step='кнопка сохранения';
  await by(p,'button','Сохранить').waitFor();
  job.step='адрес редактора';
  const path=onHH(p).pathname;
  if(path!=='/resume/'+id&&!path.startsWith('/resume/edit/'))throw Error('editor');
}

const visibleText=(p,text)=>p.getByText(text,{exact:true}).filter({visible:true});
const published=p=>p.getByText(/резюме опубликовано/i).filter({visible:true}).first();
const professionPrompt=p=>p.getByText(/укажу\s+профессию/i).filter({visible:true}).first();
const professionSearch=p=>p.locator('input:visible:not([readonly]):not([disabled])').and(
  p.getByPlaceholder(/Поиск/i).or(by(p,'combobox','Поиск')).or(p.locator('input[type="search"],input:focus')));
async function chooseProfession(p,job){
  const specify=professionPrompt(p);
  const search=professionSearch(p);
  if(job.step!=='search'){
    job.step='profession';
    await specify.waitFor({timeout:25000});
    await p.waitForLoadState('load',{timeout:6000}).catch(()=>{});
    await press(p,specify);
    // On slow connections the first paint precedes the wizard event handlers.
    if(!await search.first().waitFor({timeout:3500}).then(()=>true,()=>false)
       && await specify.isVisible()&&!await visibleText(p,'Профессия').count()){
      await press(p,specify);
    }
    job.step='search';
  }
  await search.first().waitFor({timeout:12000});
  onHH(p);
  const input=await search.count()===1?search:search.and(p.locator(':focus'));
  await input.fill(job.title);
  if(await input.inputValue()!==job.title)throw Error('search');
  job.step='suggestion';
  const choice=visibleText(p,job.title).last();
  await choice.waitFor({timeout:12000});
  await press(p,choice);
  job.step='specialty';
}
function specialtyModal(p){
  const label=visibleText(p,'Уточните специальность');
  return label.locator('xpath=ancestor::*[.//input and .//button][1]').or(p.getByLabel('Уточните специальность',{exact:true})).filter({visible:true}).first();
}
const searchField=modal=>modal.locator('input:not([type]),input[type=text],input[type=search]').filter({visible:true});
async function specialties(p,modal,query){
  await searchField(modal).fill(query);
  const choices=modal.getByRole('checkbox');
  if(query==='филиал'||query==='Руководитель отдела продаж'){
    const expected=query==='филиал'?'Руководитель филиала':query;
    const branch=visibleText(modal,expected);
    if(await branch.waitFor({timeout:5000}).then(()=>true,()=>false)
       && await choices.count()<=1)return [expected];
  }
  await choices.first().waitFor({timeout:4500}).catch(()=>{});
  const names=await choices.evaluateAll(items=>items.map(el=>el.getAttribute('aria-label')||el.labels?.[0]?.innerText||el.closest('label,[role=treeitem]')?.innerText||el.innerText||el.parentElement.innerText));
  const options=names.concat(await modal.getByRole('treeitem').allInnerTexts()).map(clean).filter(Boolean);
  return [...new Set(options)].slice(0,20);
}
async function confirmSpecialty(p,modal,name,title){
  const choice=by(modal,'checkbox',name);
  if(await choice.count()===1&&await choice.isVisible()){
    if(!await choice.isChecked())await choice.check({timeout:2000}).catch(async()=>{
      if(!await choice.isChecked())await press(p,visibleText(modal,name));
    });
    if(!await choice.isChecked())throw Error('choice');
  }else{
    const label=visibleText(modal,name);
    if(await label.count()!==1)throw Error('choice');
    await press(p,label);
    if(await modal.getByRole('checkbox',{checked:true}).count()!==1)throw Error('choice');
  }
  const profession=by(p,'radio',title);
  if(await profession.count()===1&&!await profession.isChecked())throw Error('profession');
  await press(p,by(modal,'button','Сохранить и продолжить'));
  const preferences=p.getByLabel('Что вам важно в работе?',{exact:true}).or(
    visibleText(p,'Что вам важно в работе?').locator('xpath=ancestor::*[.//textarea and .//button][1]')).filter({visible:true}).first();
  if(await preferences.waitFor({timeout:5500}).then(()=>true,()=>false)){
    const next=by(preferences,'button','Сохранить и продолжить');
    if(await next.count()===1)await press(p,next);
    else await press(p,by(preferences,'button','Закрыть'));
  }
  await Promise.any([
    published(p).waitFor({timeout:20000}),
    p.waitForURL(u=>u.pathname.startsWith('/applicant/resumes/success')||/^\/resume\/\w{12,80}$/.test(u.pathname),{timeout:20000})
  ]);
  onHH(p);
}

// Chromium native prompts are invisible over noVNC. Forward only a deletion
// confirmation for a listed resume while the private viewer is actively polling.
function watchConfirm(p,state){
  state.watchingUntil=Date.now()+4500;
  if(state.watchedPage!==p){
    state.watchedPage=p;
    p.on('dialog',dialog=>{
      if(state.deleting)return;
      const dismiss=()=>void dialog.dismiss().catch(()=>{});
      if(state.watchedPage!==p||Date.now()>=state.watchingUntil||state.prompt||
         dialog.type()!=='confirm'||!/удал/iu.test(dialog.message()))return dismiss();
      const url=p.url();
      const row=state.listed.find(r=>new RegExp('^https://(?:[a-z0-9-]+\\.)?hh\\.ru/resume/'+r.id+'$').test(url) && /^[a-f0-9]+$/i.test(r.id));
      if(!row)return dismiss();
      const info={state:'confirm',key:randomUUID(),url,title:row.title,message:dialog.message()};
      const timer=setTimeout(()=>{
        if(state.prompt?.info===info){delete state.prompt;dismiss();}
      },60000);
      timer.unref();
      state.prompt={info,dialog,timer};
    });
  }
  return state.prompt?.info??{state:'idle'};
}

export function createAssistant(p,state={}){
  state.listed??=[];
  const attempts=state.attempts??=new Set();
  return async data=>{
    p.setDefaultTimeout(8000);
    if(state.removal&&state.removal.page!==p)delete state.removal;
    if(process.env.JOBMATCH_ORIGIN && data.action==='watchConfirm')return watchConfirm(p,state);
    if(process.env.JOBMATCH_ORIGIN && data.action==='answerConfirm'){
      const prompt=state.prompt;
      if(!prompt||prompt.info.key!==data.key||p!==state.watchedPage||p.url()!==prompt.info.url)throw Error();
      delete state.prompt;
      clearTimeout(prompt.timer);
      if(data.accept===true)await prompt.dialog.accept();
      else await prompt.dialog.dismiss();
      return {state:'idle'};
    }
    state.watchingUntil=0;
    if(state.prompt)throw Error();
    if(data.action!=='replace')delete state.removal;
    if(data.action==='cancelRemoval')return {state:'cancelled'};
    let job=state.job;
    if(data.action==='list'){
      state.listed=[];
      try {
        state.listed=publicList(await cards(p));
      } catch(error) {
        if(error.message==='login')return paused('Войдите на hh.ru в окне помощника и повторите загрузку.');
        return paused('Помощник не смог прочитать карточки в разделе «Мои резюме». Повторите загрузку, когда список появится на hh.ru.');
      }
      return {state:'list',rows:state.listed};
    }
    if(data.action==='existing'){
      const {title,vacancy,id,about}=data;
      if(!/^https:\/\/hh\.ru\/vacancy\/\d{1,15}$/.test(vacancy))throw Error();
      const matches=state.listed.filter(row=>row.title===title);
      if(matches.length!==1)return paused('Выберите уникальное название резюме.');
      const rows=await cards(p);
      if(rows.filter(row=>row.title===title).length!==1||!rows.some(row=>same(row,matches[0])))
        return paused('Список изменился. Загрузите резюме заново.');
      const url=onHH(p).origin+'/resume/'+matches[0].id;
      await load(p,url);
      if(onHH(p).pathname!=='/resume/'+matches[0].id)throw Error();
      await by(p,'heading',title).waitFor();
      state.job=job={source:{id},copy:matches[0].id,title,about,vacancy,url,stage:'saved'};
      return {state:'saved',url};
    }
    if(data.action==='start'||data.action==='replace'){
      const {id,title,about,vacancy}=data;
      const replacing=data.action==='replace';
      const target=replacing&&process.env.JOBMATCH_ORIGIN&&consumeRemoval(state,data);
      const reset=message=>({state:'reload',message});
      if(replacing&&!target)return reset('Подтверждение устарело или не совпадает с выбором. Загрузите список заново.');
      if(data.consent!==true||typeof title!=='string'||!title.trim()||title.length>150||/[\r\n]/.test(title)
        ||typeof about!=='string'||!about.trim()||about.length>4000||!/^https:\/\/hh\.ru\/vacancy\/\d{1,15}$/.test(vacancy))throw Error();
      let rows=await cards(p);
      if(!sameList(state.listed,rows)||!rows.some(r=>r.id===id)||rows.some(r=>clean(r.title)===clean(title))||attempts.has(title))
        return reset('Название уже занято, попытка уже была или список изменился. Проверьте резюме на hh.ru.');
      if(replacing){
        if(rows.length!==20||!rows.some(row=>same(row,target)))return reset('Список изменился. Удаление отменено.');
        const survivors=publicList(rows.filter(row=>row.id!==target.id));
        state.listed=[];
        delete state.job;
        try{
          await deleteSelected(p,state,target,{load,onHH});
          rows=await cards(p);
          if(!sameList(survivors,rows))throw Error('list changed');
        }catch{
          return reset('Не удалось подтвердить удаление выбранного резюме и сохранность остальных. Проверьте список на hh.ru. Копия не создана.');
        }
        state.listed=survivors;
        data={...data,action:'start'};
      }else if(rows.length>=20){
        if(rows.length===20&&process.env.JOBMATCH_ORIGIN)return offerRemoval(state,rows,data,p);
        return reset('Достигнут лимит аккаунта. Освободите место на hh.ru и обновите список.');
      }
      const source=rows.find(row=>row.id===id);
      const duplicate=by(p,'button','Дублировать');
      try{
        await press(p,source.card.getByRole('button',{name:'',exact:true}));
        await duplicate.waitFor();
      }catch{
        return reset((replacing?'Выбранное резюме удалено. ':'')+'Не удалось открыть дублирование оригинала. Проверьте список на hh.ru.');
      }
      attempts.add(title);
      state.job=job={source:{id,title:source.title},title,about,vacancy,old:publicList(rows),stage:'creating',replacing};
      await press(p,duplicate);
      job.step='profession';
    }
    if(!job || job.title!==data.title || job.vacancy!==data.vacancy || job.source.id!==data.id || job.about!==data.about)throw Error();
    const {title,about}=job;
    const resumeWizard=data.action==='verify'&&job.stage==='creating'&&!job.copy&&
      ((['profession','search'].includes(job.step)&&await professionPrompt(p).isVisible())||await specialtyModal(p).isVisible()||
       (['search','suggestion'].includes(job.step)&&await professionSearch(p).first().isVisible()));
    if(data.action==='start'||resumeWizard){
      if(!resumeWizard||!await specialtyModal(p).isVisible()){
        if(resumeWizard)job.step=await professionSearch(p).first().isVisible()?'search':'profession';
        try {
          await chooseProfession(p,job);
        } catch {
          const label={profession:'выбор профессии',search:'поле поиска',suggestion:'название должности'};
          return paused('Мастер hh.ru — '+label[job.step]+'. Проверьте экран и продолжите проверку той же копии.');
        }
      }
      const modal=specialtyModal(p);
      if(await searchField(modal).waitFor({timeout:6500}).then(()=>true,()=>false)){
        // Only select a single exact category for explicit management roles.
        const retail=/^руководитель .+\(розничные продажи\)$/iu.test(title);
        if(retail||/^(управляющий|директор|руководитель) ((?:дополнительн|региональн)(ого|ым) офис(а|ом)|филиал(а|ом))( банка)?(?: \(мсб\))?(?: \/ руководитель корпоративного бизнеса)?$/iu.test(title)){
          job.choices=await specialties(p,modal,retail?'Руководитель отдела продаж':'филиал');
          if(job.choices.length===1&&job.choices[0]===(retail?'Руководитель отдела продаж':'Руководитель филиала')){
            data={...data,action:'specialize',query:job.choices[0]};
          }else return {state:'specialty',options:job.choices};
        }else return {state:'specialty'};
      }
      if(data.action==='start')return paused('В браузере помощника выберите специальность, подтвердите создание дубликата и откройте его карточку. Затем продолжите здесь.');
    }
    let automatic=false;
    if(job.stage==='creating' && (data.action==='search'||data.action==='specialize')){
      onHH(p);
      const modal=specialtyModal(p);
      if(data.action==='search'){
        if(typeof data.query!=='string'||data.query.trim().length<3||data.query.length>80)throw Error();
        job.choices=await specialties(p,modal,data.query);
        return {state:'specialty',options:job.choices};
      }
      if(!job.choices?.includes(data.query))throw Error();
      job.choices=[];
      await confirmSpecialty(p,modal,data.query,title);
      automatic=true;
    }
    if((automatic||data.action==='verify') && job.stage==='creating'){
      const u=onHH(p);
      let id=u.pathname.match(/^\/resume\/(\w{12,80})$/)?.[1];
      if(!automatic&&(job.copy||u.pathname.startsWith('/applicant/resumes/success')||await published(p).isVisible()))automatic=true;
      if(!automatic && (!id || job.old.some(row=>row.id===id) || !await by(p,'heading',title).isVisible()))
        return paused('Откройте новую карточку с точным названием. Существующие резюме не изменены.');
      // Verify ownership against the signed-in list, never a public resume link.
      const rows=await cards(p);
      if(automatic)id=job.copy||rows.find(r=>r.title===title&&!job.old.some(o=>o.id===r.id))?.id;
      if(!id||!rows.some(r=>same(r,job.source))||rows.filter(r=>!job.old.some(o=>o.id===r.id)).length!==1
        || !rows.some(r=>r.id===id&&r.title===title))throw Error();
      job.url=onHH(p).origin+'/resume/'+id;
      job.copy=id;
      await load(p,job.url);
      try{
        await openAbout(p,id,title,job);
      }catch{
        return paused('Проверка копии остановлена на шаге «'+job.step+'». Повторите проверку копии.');
      }
      const editor=field(p);
      await editor.fill(about);
      await editor.blur();
      if((await value(editor)).trim()!==about.trim())throw Error('input');
      job.stage='checking';
      await press(p,by(p,'button','Сохранить'));
      // A slow mobile save can leave the spinner in place despite a committed change.
      await field(p).waitFor({state:'hidden',timeout:12000}).catch(()=>{});
    }
    if((automatic||data.action==='verify') && job.stage==='checking'){
      await load(p,job.url);
      await openAbout(p,job.copy,title,job);
      if((await value(field(p))).trim()!==about.trim())return paused('Текст не совпал после перезагрузки. Проверьте копию вручную. Повторной записи не будет.');
      const cancel=by(p,'button','Отменить');
      if(await cancel.isVisible())await press(p,cancel);
      else await load(p,job.url);
      job.stage='saved';
      return {state:'saved',url:job.url,replaced:job.replacing};
    }
    if(data.action==='answers'&&job.stage==='saved'&&job.fill&&job.batch===data.batch&&Array.isArray(data.answers)&&data.answers.length<=20){
      const fill=job.fill;
      delete job.fill;
      return fill(data.answers);
    }
    if(data.action==='review'&&job.stage==='saved'&&typeof data.letter==='string'&&data.letter.trim()&&data.letter.length<=6000){
      delete job.fill;
      const id=job.vacancy.split('/').pop();
      await releaseDocument(p);
      await load(p,'https://hh.ru/applicant/vacancy_response?vacancyId='+id);
      const u=onHH(p);
      if(u.pathname!=='/applicant/vacancy_response'||u.searchParams.get('vacancyId')!==id)throw Error();
      // A review-only patch can be deployed without restarting the signed-in browser.
      const moduleUrl=new URL('./review.mjs',import.meta.url);
      moduleUrl.searchParams.set('v',String((await stat(moduleUrl)).mtimeMs));
      const {prepareLetter}=await import(moduleUrl.href);
      return prepareLetter(p,job,data.letter,{by,press,onHH,paused});
    }
    throw Error();
  };
}
