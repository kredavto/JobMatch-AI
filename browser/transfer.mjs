import {stat} from 'node:fs/promises';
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
async function cards(p) {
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
const field=p=>p.locator('textarea:visible,[contenteditable="true"]:visible').or(p.getByRole('textbox')).filter({visible:true});
const value=locator=>locator.evaluate(el=>'value' in el?el.value:el.innerText);
async function openAbout(p,id,title){
  await by(p,'heading',title).waitFor({timeout:15000});
  if(onHH(p).pathname!=='/resume/'+id)throw Error('target');
  const heading=p.getByText('О себе',{exact:true}).filter({visible:true});
  await heading.waitFor({timeout:12000});
  const section=heading.locator('xpath=ancestor::*[.//button or .//*[@role="button"] or .//a][1]');
  const edit=section.getByText(/^(Посмотреть вс[её]|Редактировать|Изменить|Добавить)$/i).filter({visible:true});
  const blank=section.getByRole('button',{name:'',exact:true});
  if(onHH(p).pathname!=='/resume/'+id)throw Error('target');
  await press(p,await edit.count()===1?edit:blank);
  await field(p).waitFor({timeout:12000});
  await heading.waitFor();
  const path=onHH(p).pathname;
  if(path!=='/resume/'+id&&!path.startsWith('/resume/edit/'))throw Error('editor');
}

const visibleText=(p,text)=>p.getByText(text,{exact:true}).filter({visible:true});
async function chooseProfession(p,title){
  const specify=visibleText(p,'Укажу профессию');
  await specify.waitFor({timeout:15000});
  await press(p,specify);
  const search=p.getByPlaceholder(/Поиск/i).or(by(p,'combobox','Поиск')).or(p.locator('input[type="search"]')).filter({visible:true});
  await search.waitFor({timeout:8000});
  onHH(p);
  await search.fill(title);
  const choice=visibleText(p,title);
  await choice.waitFor({timeout:10000});
  await press(p,choice);
}
function specialtyModal(p){
  const label=visibleText(p,'Уточните специальность');
  return label.locator('xpath=ancestor::*[.//input and .//button][1]').or(p.getByLabel('Уточните специальность',{exact:true})).filter({visible:true}).first();
}
const searchField=modal=>modal.locator('input:not([type]),input[type=text],input[type=search]').filter({visible:true});
async function specialties(p,modal,query){
  await searchField(modal).fill(query);
  const choices=modal.getByRole('checkbox');
  await choices.first().waitFor({timeout:4500}).catch(()=>{});
  const names=await choices.evaluateAll(items=>items.map(el=>el.getAttribute('aria-label')||el.labels?.[0]?.innerText||el.closest('label,[role=treeitem]')?.innerText||el.innerText||el.parentElement.innerText));
  const options=names.concat(await modal.getByRole('treeitem').allInnerTexts()).map(clean).filter(Boolean);
  return [...new Set(options)].slice(0,20);
}
async function confirmSpecialty(p,modal,name,title){
  const choice=by(modal,'checkbox',name);
  if(await choice.count()===1){
    if(!await choice.isChecked())await choice.check();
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
  await p.waitForURL(u=>u.pathname.startsWith('/applicant/resumes/success')||u.pathname.startsWith('/resume/'),{timeout:18000});
  onHH(p);
}

export function createAssistant(p,state={}){
  state.listed??=[];
  const attempts=state.attempts??=new Set();
  return async data=>{
    p.setDefaultTimeout(8000);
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
    if(data.action==='start'){
      const {id,title,about,vacancy}=data;
      if(data.consent!==true||typeof title!=='string'||!title.trim()||title.length>150||/[\r\n]/.test(title)
        ||typeof about!=='string'||!about.trim()||about.length>4000||!/^https:\/\/hh\.ru\/vacancy\/\d{1,15}$/.test(vacancy))throw Error();
      const rows=await cards(p);
      const source=rows.find(row=>row.id===id&&state.listed.some(l=>same(row,l)));
      if(!source || rows.some(r=>clean(r.title)===clean(title)) || attempts.has(title))
        return paused('Название уже занято, попытка уже была или список изменился. Проверьте резюме на hh.ru.');
      await press(p,source.card.getByRole('button',{name:'',exact:true}));
      const duplicate=by(p,'button','Дублировать');
      await duplicate.waitFor();
      attempts.add(title);
      state.job=job={source:{id,title:source.title},title,about,vacancy,old:publicList(rows),stage:'creating'};
      await press(p,duplicate);
      try {
        await chooseProfession(p,title);
      } catch {
        return paused('Проверьте мастер дублирования в браузере помощника. Завершите создание копии с указанным названием и откройте её.');
      }
      const modal=specialtyModal(p);
      if(await searchField(modal).waitFor({timeout:4500}).then(()=>true,()=>false)){
        // Only preselect the unambiguous branch-management category. Other roles stay interactive.
        if(/^(управляющий|директор|руководитель) (дополнительн(ого|ым) офис(а|ом)|филиал(а|ом))( банка)?$/iu.test(title)){
          job.choices=await specialties(p,modal,'филиал');
          if(job.choices.length===1&&job.choices[0]==='Руководитель филиала'){
            data={...data,action:'specialize',query:job.choices[0]};
          }else return {state:'specialty',options:job.choices};
        }else return {state:'specialty'};
      }
      if(data.action==='start')return paused('В браузере помощника выберите специальность, подтвердите создание дубликата и откройте его карточку. Затем продолжите здесь.');
    }
    if(!job || job.title!==data.title || job.vacancy!==data.vacancy || job.source.id!==data.id || job.about!==data.about)throw Error();
    const {title,about}=job;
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
      if(!automatic&&u.pathname.startsWith('/applicant/resumes/success'))automatic=true;
      if(!automatic && (!id || job.old.some(row=>row.id===id) || !await by(p,'heading',title).isVisible()))
        return paused('Откройте новую карточку с точным названием. Существующие резюме не изменены.');
      // Verify ownership against the signed-in list, never a public resume link.
      const rows=await cards(p);
      if(automatic)id=rows.find(r=>r.title===title&&!job.old.some(o=>o.id===r.id))?.id;
      if(!id||!rows.some(r=>same(r,job.source))||rows.filter(r=>!job.old.some(o=>o.id===r.id)).length!==1
        || !rows.some(r=>r.id===id&&r.title===title))throw Error();
      job.url=onHH(p).origin+'/resume/'+id;
      job.copy=id;
      await load(p,job.url);
      await openAbout(p,id,title);
      await field(p).fill(about);
      if((await value(field(p))).trim()!==about.trim())throw Error('input');
      job.stage='checking';
      await press(p,by(p,'button','Сохранить'));
      // A slow mobile save can leave the spinner in place despite a committed change.
      await field(p).waitFor({state:'hidden',timeout:12000}).catch(()=>{});
    }
    if((automatic||data.action==='verify') && job.stage==='checking'){
      await load(p,job.url);
      await openAbout(p,job.copy,title);
      if((await value(field(p))).trim()!==about.trim())return paused('Текст не совпал после перезагрузки. Проверьте копию вручную. Повторной записи не будет.');
      const cancel=by(p,'button','Отменить');
      if(await cancel.isVisible())await press(p,cancel);
      else await load(p,job.url);
      job.stage='saved';
      return {state:'saved',url:job.url};
    }
    if(data.action==='review'&&job.stage==='saved'&&typeof data.letter==='string'&&data.letter.trim()&&data.letter.length<=6000){
      const id=job.vacancy.split('/').pop();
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
