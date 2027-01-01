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
const field=p=>p.getByRole('textbox');
async function openAbout(p,id,title){
  const u=onHH(p);
  if(u.pathname!=='/resume/'+id || !await by(p,'heading',title).isVisible())throw Error('target');
  const section=by(p,'heading','О себе').locator('xpath=ancestor::*[.//button][1]');
  await press(p,section.getByRole('button',{name:'',exact:true}));
  await by(p,'heading','О себе').waitFor({timeout:6000});
  await field(p).waitFor({timeout:6000});
  onHH(p);
}

// The vacancy heading can be identical to the resume title. Only inspect
// the visible selection between the resume label and the letter controls.
async function selectedResume(p,title){
  return p.evaluate(expected=>{
    const normalize=s=>s.normalize('NFKC').replace(/[\u200b-\u200d\ufeff]/g,'').replace(/\s+/g,' ').trim();
    const text=normalize(document.body.innerText);
    const label='Резюме для отклика';
    const start=text.indexOf(label);
    if(start<0||start!==text.lastIndexOf(label))return false;
    const selection=text.slice(start+label.length).split(/Сопроводительное письмо|Добавить|Откликнуться/iu)[0];
    return normalize(selection)===normalize(expected);
  },title);
}

async function prepareLetter(p,title,text){
  const radio=by(p,'radio',title);
  const picker=p.getByText('Резюме для отклика',{exact:true}).filter({visible:true});
  const letter=p.locator('textarea:visible');
  // A nested span and its parent button are the same action, not two controls.
  const add=p.getByText('Добавить',{exact:true}).filter({visible:true});
  await letter.or(add).or(radio).first().waitFor({timeout:12000});
  const mobile=await picker.count()>0;
  const chosen=()=>mobile?selectedResume(p,title):radio.isChecked();
  const mismatch=paused('Не удалось подтвердить выбранное резюме. Письмо не вставлено.');
  if(!mobile){
    await radio.check({timeout:4000});
  }else if(!await chosen()){
    const control=picker.locator('xpath=ancestor::*[.//button or .//*[@role="button"]][1]').getByRole('button');
    if(await control.count()!==1||await control.evaluate(el=>el.matches('button[type=submit]')||/откликнуться|отправить|добавить/i.test(el.innerText)))return mismatch;
    await press(p,control);
    const sheet=p.locator('[role="dialog"]:visible, [aria-modal="true"]:visible, dialog[open]').filter({hasText:'Резюме для отклика'});
    const option=by(p,'option',title);
    const label=sheet.getByText(title,{exact:true});
    await radio.or(option).or(label).first().waitFor({timeout:5000});
    if(await radio.count()===1){
      if(!await radio.isChecked())await radio.check({timeout:4000});
    }else if(await option.count()===1)await press(p,option);
    else await press(p,label);
    // Some mobile sheets stay open even when the current radio is checked.
    await sheet.waitFor({state:'hidden',timeout:800}).catch(()=>{});
    if(await sheet.count()===1){
      const close=sheet.getByRole('button',{name:/^Закрыть/i});
      if(await close.count()===1)await press(p,close);
      else await p.keyboard.press('Escape');
      await sheet.waitFor({state:'hidden',timeout:3000});
    }
  }
  if(!await chosen())return mismatch;
  if(!await letter.count()){
    if(await add.count()!==1||await add.evaluate(el=>!!el.closest('button[type=submit],input[type=submit]')))return paused('Откройте поле сопроводительного письма на hh.ru.');
    await press(p,add);
  }
  await letter.waitFor({timeout:6000});
  onHH(p);
  if(!await chosen())return mismatch;
  await letter.fill(text);
  await letter.blur();
  if(!await chosen()||await letter.inputValue()!==text)throw Error('letter');
  return {state:'review'};
}

export function createAssistant(p){
  let listed=[],job;
  const attempts=new Set();
  return async data=>{
    p.setDefaultTimeout(5500);
    if(data.action==='list'){
      listed=[];
      try {
        listed=publicList(await cards(p));
      } catch(error) {
        if(error.message==='login')return paused('Войдите на hh.ru в окне помощника и повторите загрузку.');
        return paused('Помощник не смог прочитать карточки в разделе «Мои резюме». Повторите загрузку, когда список появится на hh.ru.');
      }
      return {state:'list',rows:listed};
    }
    if(data.action==='existing'){
      const {title,vacancy,id,about}=data;
      if(!/^https:\/\/hh\.ru\/vacancy\/\d{1,15}$/.test(vacancy))throw Error();
      const matches=listed.filter(row=>row.title===title);
      if(matches.length!==1)return paused('Выберите уникальное название резюме.');
      const rows=await cards(p);
      if(rows.filter(row=>row.title===title).length!==1||!rows.some(row=>same(row,matches[0])))
        return paused('Список изменился. Загрузите резюме заново.');
      const url=onHH(p).origin+'/resume/'+matches[0].id;
      await load(p,url);
      if(onHH(p).pathname!=='/resume/'+matches[0].id)throw Error();
      await by(p,'heading',title).waitFor();
      job={source:{id},copy:matches[0].id,title,about,vacancy,url,stage:'saved'};
      return {state:'saved',url};
    }
    if(data.action==='start'){
      const {id,title,about,vacancy}=data;
      if(data.consent!==true||typeof title!=='string'||!title.trim()||title.length>150||/[\r\n]/.test(title)
        ||typeof about!=='string'||!about.trim()||about.length>4000||!/^https:\/\/hh\.ru\/vacancy\/\d{1,15}$/.test(vacancy))throw Error();
      const rows=await cards(p);
      const source=rows.find(row=>row.id===id&&listed.some(l=>same(row,l)));
      if(!source || rows.some(r=>clean(r.title)===clean(title)) || attempts.has(title))
        return paused('Название уже занято, попытка уже была или список изменился. Проверьте резюме на hh.ru.');
      await press(p,source.card.getByRole('button',{name:'',exact:true}));
      const duplicate=by(p,'button','Дублировать');
      await duplicate.waitFor();
      attempts.add(title);
      job={source:{id,title:source.title},title,about,vacancy,old:publicList(rows),stage:'creating'};
      await press(p,duplicate);
      try {
        await press(p,by(p,'button','Укажу профессию'));
        const search=by(p,'combobox','Поиск');
        onHH(p);
        await search.fill(title);
        await press(p,by(p,'option',title));
      } catch {
        return paused('Проверьте мастер дублирования в браузере помощника. Завершите создание копии с указанным названием и откройте её.');
      }
      const modal=p.getByLabel('Уточните специальность');
      if(await modal.getByRole('textbox').isVisible()) return {state:'specialty'};
      return paused('В браузере помощника выберите специальность, подтвердите создание дубликата и откройте его карточку. Затем продолжите здесь.');
    }
    if(!job || job.title!==data.title || job.vacancy!==data.vacancy || job.source.id!==data.id || job.about!==data.about)throw Error();
    const {title,about}=job;
    let automatic=false;
    if(job.stage==='creating' && (data.action==='search'||data.action==='specialize')){
      onHH(p);
      const modal=p.getByLabel('Уточните специальность');
      if(data.action==='search'){
        if(typeof data.query!=='string'||data.query.trim().length<3||data.query.length>80)throw Error();
        await modal.getByRole('textbox').fill(data.query);
        const choices=modal.getByRole('checkbox');
        await choices.first().waitFor({timeout:3500}).catch(()=>{});
        job.choices=(await modal.getByRole('treeitem').allInnerTexts()).map(clean).filter(Boolean).slice(0,20);
        return {state:'specialty',options:job.choices};
      }
      if(!job.choices?.includes(data.query))throw Error();
      const choice=by(modal,'checkbox',data.query);
      await choice.check();
      if(!await choice.isChecked()||!await by(p,'radio',title).isChecked())throw Error();
      job.choices=[];
      await press(p,by(modal,'button','Сохранить и продолжить'));
      const preferences=p.getByLabel('Что вам важно в работе?');
      const close=by(preferences,'button','Закрыть');
      if(await close.waitFor({timeout:4500}).then(()=>true,()=>false))await press(p,close);
      await p.waitForURL(u=>u.pathname.startsWith('/applicant/resumes/success')||u.pathname.startsWith('/resume/'),{timeout:12000});
      automatic=true;
    }
    if((automatic||data.action==='verify') && job.stage==='creating'){
      const u=onHH(p);
      let id=u.pathname.match(/^\/resume\/(\w{12,80})$/)?.[1];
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
      job.stage='checking';
      await press(p,by(p,'button','Сохранить'));
      await by(p,'heading',title).waitFor({timeout:10000});
    }
    if((automatic||data.action==='verify') && job.stage==='checking'){
      await load(p,job.url);
      await openAbout(p,job.copy,title);
      if((await field(p).inputValue()).trim()!==about.trim())return paused('Текст не совпал после перезагрузки. Проверьте копию вручную. Повторной записи не будет.');
      await press(p,by(p,'button','Отменить'));
      job.stage='saved';
      return {state:'saved',url:job.url};
    }
    if(data.action==='review'&&job.stage==='saved'&&typeof data.letter==='string'&&data.letter.trim()&&data.letter.length<=6000){
      const id=job.vacancy.split('/').pop();
      await load(p,'https://hh.ru/applicant/vacancy_response?vacancyId='+id);
      const u=onHH(p);
      if(u.pathname!=='/applicant/vacancy_response'||u.searchParams.get('vacancyId')!==id)throw Error();
      return prepareLetter(p,title,data.letter);
    }
    throw Error();
  };
}
