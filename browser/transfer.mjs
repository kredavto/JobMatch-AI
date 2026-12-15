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
  await by(p,'heading','Мои резюме').waitFor({timeout:20000});
  const links=p.locator('a[href*="search/vacancy?"][href*="resume="][href*="from=resumelist"]:visible');
  await links.first().waitFor({timeout:12000});
  onHH(p);
  const rows=[];
  for(const link of await links.all()){
    const target=new URL(await link.getAttribute('href'),profile);
    if(target.pathname!=='/search/vacancy'||target.searchParams.get('from')!=='resumelist')throw Error('cards');
    const id=target.searchParams.get('resume');
    if(!id||!/^\w{12,80}$/.test(id)) continue;
    const card=link.locator('xpath=ancestor::*[count(.//*[self::button or @role="button"])>=2 and count(.//a[contains(@href,"from=resumelist")])=1][1]');
    const name=await card.getByRole('button').first().innerText({timeout:2000});
    const lines=name.split('\n').map(clean).filter(Boolean);
    if(lines.length>=2)rows.push({id,title:lines[1],card});
  }
  if(new Set(rows.map(row=>row.id)).size!==rows.length||rows.length!==await links.count()||!rows.length)throw Error('cards');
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
      const radio=by(p,'radio',title);
      await radio.check({timeout:4000});
      const letter=p.locator('textarea:visible');
      onHH(p);
      await letter.fill(data.letter);
      if(!await radio.isChecked()||await letter.inputValue()!==data.letter)throw Error();
      return {state:'review'};
    }
    throw Error();
  };
}
