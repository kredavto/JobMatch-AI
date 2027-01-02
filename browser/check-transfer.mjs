// Run against the local production build. HH requests are intercepted in memory.
import {chromium,webkit,devices} from 'playwright';
import assert from 'node:assert/strict';
import {sameDraft} from './review.mjs';
import {createSession} from '../cloud/session.mjs';
import {createAssistant} from './transfer.mjs';
import next from 'next';
import http from 'node:http';
import {withVacancyImport} from './vacancy.mjs';
import {assistantHandler} from './handler.mjs';
const draft='Здравствуйте!\nОбладаю навыками: продаж, переговоров.';
assert.ok(sameDraft(draft,draft.replace('продаж, переговоров','переговоров, продаж')));
assert.ok(!sameDraft(draft,draft.replace('продаж','обучения')));
assert.ok(!sameDraft(draft,draft+' Дополнение.'));
const app=next({dev:false});
await app.prepare();
const handle=app.getRequestHandler();
const port=Number(process.env.JM_TEST_PORT||3282);
const origin='http://127.0.0.1:'+port;
const redraw=process.argv.includes('--redraw');
const survey=process.argv.includes('--survey');
const finance=process.argv.includes('--finance');
const detached=finance||survey||process.argv.includes('--separate');
const questions=process.argv.includes('--questions');
const full=process.argv.includes('--full');
const retail=process.argv.includes('--retail');
const branch=retail||process.argv.includes('--branch');
const original='a'.repeat(32),copy='b'.repeat(32),title=retail?'Руководитель по операционно-кредитной работе (розничные продажи)':branch?'Руководитель дополнительного офиса':'Директор по работе с ВИП-клиентами';
const vacancy={title,text:'Привлекать состоятельных клиентов и продавать инвестиционные продукты.',skills:['Продажи'],company:'Пример',url:'https://hh.ru/vacancy/123456'};
const cloud=process.argv.includes('--cloud');
const existing=process.argv.includes('--existing');
if(cloud)process.env.JOBMATCH_ORIGIN=origin;
const wizard=branch||process.argv.includes('--wizard');
const desktop=await chromium.launch();
try{
for(const [name,engine,settings] of [['Desktop',chromium,{}],['Android emulation',chromium,devices['Pixel 7']],['iOS emulation',webkit,devices['iPhone 13']]]){
const browser=await engine.launch();
let server;
const context=await desktop.newContext({serviceWorkers:'block',offline:true});
let hh;
try{
let created=existing,saved='',writes=0,wrongId=false;
const card=(id,name)=>`<section><a role="button">Постоянная работа<br>${name}<br>Уровень дохода</a><button onclick="document.querySelector('#duplicate').hidden=false">⋯</button><a href="/search/vacancy?resume=${id}&from=resumelist&hhtmFrom=profile">Вакансии</a></section>`.replace('⋯','');
const otherId=i=>String(i).padStart(32,'0');
const deleted=[];
const others=()=>Array.from({length:full?19:existing?14:15},(_,i)=>{
  if(deleted.includes(otherId(i)))return '';
  const date=name==='iOS emulation'&&i===5?'Обновлено 01.01.2010':'Создано 01.01.'+(i===12?'2018':'2021');
  return card(otherId(i),'Профиль '+i).replace('</section>','<p>'+date+'</p></section>');
}).join('');
await context.route('**/*',async r=>{
  const u=new URL(r.request().url());
  assert.equal(u.hostname,'hh.ru');
  let body='';
  if(u.pathname==='/applicant/resumes/')body=`<nav><a href="/search/vacancy?resume=${original}&hhtmFromLabel=applicant_advice">Совет</a></nav><h4>Мои резюме</h4>` +others()+(existing?`<section><button onclick="location.href='/resume/${original}'">Постоянная работа<br>Управляющий офисом банка<br>Уровень дохода</button><button></button></section>`:card(original,'Управляющий офисом банка'))+(created?card(copy,title):'')+
    `<button hidden id="duplicate" onclick="document.querySelector('main').hidden=false">Дублировать</button><main hidden><button>Укажу профессию</button><input role="combobox" aria-label="Поиск"><button role="option">${title}</button></main>`+(wizard?`<input type="radio" aria-label="${title}" checked><div role="dialog" aria-label="Уточните специальность"><input><div role="treeitem"><label><input type="checkbox">Менеджер по работе с клиентами</label></div><button onclick="this.parentNode.hidden=true;document.querySelector('aside').hidden=false">Сохранить и продолжить</button></div><aside aria-label="Что вам важно в работе?" hidden><button onclick="location.href='/applicant/resumes/success'">Закрыть</button></aside>`:'');
  else if(u.pathname==='/applicant/resumes/success'){created=true;body='Сохранено';}
  else if(full&&u.pathname.startsWith('/resume/')&&/^\d+$/.test(u.pathname.slice(8))){
    const id=u.pathname.slice(8);
    const go="location.href='/remove/"+id+"'";
    const menu=name==='Android emulation'?
      '<div><span><button data-qa="resume-download-button"></button></span><span><button onclick="document.querySelector(\'[data-qa=resume-delete-button]\').hidden=false"><svg><path/><path/><path/></svg></button></span></div>':
      '<button onclick="this.nextElementSibling.hidden=false">Ещё</button>';
    body='<h1>Профиль '+Number(id)+'</h1>'+menu+
      (name==='Android emulation'?`<button data-qa="resume-delete-button" hidden onclick="document.querySelector('dialog').showModal()">Удалить</button><dialog>Удалить резюме?<button>Просто скрыть от всех</button><button onclick="${go}">Удалить навсегда</button></dialog>`:
      `<button hidden onclick="if(confirm('Удалить резюме?'))${go}">Удалить резюме</button>`);
  }else if(full&&u.pathname.startsWith('/remove/')){
    deleted.push(u.pathname.slice(8));
    return r.fulfill({contentType:'text/html',body:'<script>location.replace("/applicant/resumes/")</script>'});
  }
  else if(u.pathname==='/resume/'+original)body='<h1>Управляющий офисом банка</h1>';
  else if(u.pathname==='/resume/'+copy)body=`<h1>${title}</h1><section><h2>О себе</h2><button onclick="document.querySelector('form').hidden=false"></button></section><form hidden method="post" action="/save"><textarea name="about">${saved}</textarea><button>Сохранить</button><button type="button">Отменить</button></form>`;
  else if(u.pathname==='/save'){
    saved=new URLSearchParams(r.request().postData()).get('about').replaceAll('\r','');writes++;
    return r.fulfill({contentType:'text/html',body:'<script>location.replace("/resume/'+copy+'")</script>'});
  }else if(u.pathname==='/applicant/vacancy_response')body=existing?`<h1>${title}</h1>
    <section><h2>Резюме для отклика</h2>
      <button id="picker" data-resume-id="${wrongId?original:''}" onclick="document.querySelector('dialog').showModal();this.dataset.opened='1'"><span>${name==='Desktop'?'Другой профиль':title.replace('ВИП-','<span>ВИП</span>‑')}</span><span>Изменить резюме</span></button>
    </section>
    <dialog><h2>Резюме для отклика</h2>
      <label><input type="radio" onchange="document.querySelector('#picker').textContent=this.parentNode.innerText">${title}</label>
      <button aria-label="Закрыть" onclick="this.closest('dialog').close()">×</button></dialog>
    <div>Сопроводительное письмо</div>
    <button onclick="document.querySelector('textarea').hidden=false"><span>Добавить</span></button>
    <textarea hidden></textarea><button onclick="document.body.innerText='SENT'">Откликнуться</button>`:`<label><input type="radio">${title}</label><textarea></textarea>`;
  else throw Error('Unexpected request');
  if(redraw&&u.pathname==='/applicant/vacancy_response'){
    body=body.replace("document.querySelector('#picker').textContent=this.parentNode.innerText",
      "const value=this.parentNode.innerText;this.closest('dialog').close();setTimeout(()=>document.querySelector('#picker').textContent=value,550)")
      .replace('<textarea hidden>',`<textarea placeholder="Сопроводительное письмо" oninput="if(!window.refreshed){window.refreshed=true;setTimeout(()=>{this.replaceWith(this.cloneNode())},450)}">`);
  }
  if(questions&&u.pathname==='/applicant/vacancy_response'){
    body=body.replace('<textarea hidden','<textarea aria-label="Сопроводительное письмо" hidden')+`
      <label>Расскажите про опыт переговоров с собственниками бизнеса<textarea id="fact"></textarea></label>
      <fieldset><legend>Есть ли опыт переговоров?</legend>
        <label><input name="talks" type="radio">Нет</label>
        <label><input id="yes" name="talks" type="radio">Да</label></fieldset>
      <label>Ваши зарплатные ожидания?<input id="salary" type="text"></label>
      <label>Расскажите про опыт переговоров<textarea id="manual">Мой ответ</textarea></label>`;
  }
  if(detached&&u.pathname==='/applicant/vacancy_response'){
    body=body.replace("document.querySelector('textarea').hidden","document.querySelector('#letter').hidden")
      .replace('<textarea hidden>', '<textarea id="letter" placeholder="Сопроводительное письмо" hidden>');
    if(finance){
      const labels=[
        'Есть ли у вас практический опыт работы в финансовом менеджменте или казначействе от 1 года?',
        'Приходилось ли вам самостоятельно формировать и вести платёжный календарь?',
        'Есть ли у вас опыт бюджетирования, формирования БДДС и проведения план-фактного анализа?',
        'Приходилось ли вам самостоятельно работать с системами Банк-Клиент, формировать платёжные поручения и реестры?',
        'Есть ли у вас практический опыт прогнозирования денежных потоков, выявления и предотвращения кассовых разрывов?',
        'Есть ли у вас опыт бюджетирования?'
      ];
      body=labels.map((label,i)=>`<div data-qa="task-body"><div><strong>${label}</strong></div><div>
        ${(i%2?['Нет','Да']:['Да','Нет']).map(value=>`<label data-qa="cell"><div>
          <span data-qa="radio-container"><input style="opacity:0;pointer-events:none" type="radio" name="q${i}" value="${value}" ${i===5&&value==='Нет'?'checked':''}></span>
          <span>${value}</span></div></label>`).join('')}</div><div></div></div>`).join('')+
        `<div data-qa="task-body"><div>Укажите ваши зарплатные ожидания в месяц (в рублях, на руки)</div><div><textarea id="pay" placeholder="Писать тут"></textarea></div></div>`+body;
    }else if(survey){
      const prompts=[
        'Укажите причину увольнения с двух последних мест работы',
        'Есть ли у вас опыт личных продаж? Если да, какой?',
        'Есть ли опыт работы в ВЭД/Логистике. Если есть опыт, сколько лет?',
        'С какими программными продуктами вам приходилось работать?',
        'Что Вам больше всего НЕ НРАВИТСЯ в работе?',
        'Что Вам больше всего НРАВИТСЯ в работе?',
        'Опишите 5 Ваших сильных навыков и 5 качеств, над которыми, как Вы считаете, Вам необходимо поработать.'
      ];
      body='<h2>Ответьте на вопросы</h2>'+prompts.map((label,i)=>
        `<div><div><span>${label}</span></div><div><textarea id="q${i}" placeholder="Писать тут"></textarea></div></div>`).join('')+body;
    }else body=`<h2>Ответьте на вопросы</h2>
      <div><div>С какими региональными сетями вы работали?</div><div><div><textarea id="network" placeholder="Писать тут"></textarea></div></div></div>
      <div><span>Укажите, пожалуйста, ваши зарплатные ожидания</span><div><textarea id="pay" placeholder="Писать тут"></textarea></div></div>
      <div><span>Есть ли опыт переговоров?</span><textarea id="manual">Мой ответ</textarea></div>
      <div>Какие навыки? Какие планы?<textarea id="ambiguous" placeholder="Писать тут"></textarea></div>`+body;
  }
  if(branch)body=body.replace(`<button>Укажу профессию</button><input role="combobox" aria-label="Поиск"><button role="option">${title}</button>`,
    `<div onclick="if(this.dataset.ready)this.nextElementSibling.hidden=false;this.dataset.ready=1">Укажу профессию →</div><input hidden placeholder="Поиск"><div onclick="document.querySelector('[role=dialog]').hidden=false">${title}</div>`)
    .replace('<textarea name="about">','<input type="text" placeholder="Поиск"><textarea aria-hidden="true" readonly></textarea><textarea name="about">')
    .replace('role="dialog"','role="dialog" hidden')
    .replace('Менеджер по работе с клиентами',retail?'Руководитель отдела продаж':'Руководитель филиала')
    .replace('>Закрыть</button>', '>Сохранить и продолжить</button>')
    .replace('hidden=false"></button></section>', 'hidden=false">Посмотреть всё</button></section>')
    .replace('<button type="button">Отменить</button>','');
  await r.fulfill({contentType:'text/html; charset=utf-8',body});
});
const transfer=branch?await createSession(context):createAssistant(await context.newPage());
[hh]=context.pages();
const list=await transfer({action:'list'});
assert.equal(list.rows.length,full?20:16);
assert.deepEqual(list.rows.at(-1),{id:original,title:'Управляющий офисом банка'});
const p=await browser.newPage(settings);
p.setDefaultTimeout(20000);p.on('pageerror',err=>console.error(err.message));
const key='a'.repeat(64);
const importer=withVacancyImport(origin,handle,async url=>{
  assert.equal(url,vacancy.url);
  return {status:200,data:vacancy};
});
const serve=assistantHandler(origin,key,transfer,importer);
server=http.createServer((req,res)=>{
  if(cloud&&req.url.startsWith('/desktop/vnc.html?'))return res.writeHead(200,{'Content-Type':'text/html'}).end('<h1>Test desktop</h1>');
  if(cloud&&req.url==='/local-hh'&&req.headers.origin===origin)req.headers.authorization='Bearer '+key;
  return serve(req,res);
});
await new Promise(resolve=>server.listen(port,'127.0.0.1',resolve));
assert.equal((await fetch(origin+'/local-hh',{method:'POST'})).status,403);
await p.goto(cloud?origin:origin+'/#hh-agent='+key,{waitUntil:'networkidle'});
await p.getByRole('textbox',{name:'Ссылка на вакансию'}).fill(vacancy.url);
await p.getByText(title,{exact:true}).waitFor().catch(async e=>{console.error((await p.locator('body').innerText()).slice(0,800));throw e});
await p.getByText(vacancy.text,{exact:true}).waitFor();
await p.locator('input[type=file]').setInputFiles({name:'resume.txt',mimeType:'text/plain',buffer:Buffer.from('Привлекла 20 клиентов в инвестиционные продукты.\nПроводила переговоры с собственниками бизнеса.\nОфис стал первым в региональной сети банка по доходам от РКО.'+(finance?'\nЯнварь 2020 — Май 2022 2 года 5 месяцев\nФинансовый директор\nСоставление и ведение платежного календаря.\nБюджетирование и формирование БДДС.\nАнализ план-фактных отклонений.':'')+(survey?'\nПрямые продажи оборудования.\nСопровождала клиентов по ВЭД.\nИспользовала Excel.':''))});
const button=name=>p.getByRole('button',{name,exact:true});
async function returnFromDesktop(){
  await p.frameLocator('iframe').getByText('Test desktop').waitFor();
  await button('← Вернуться в JobHelp').click();
}
if(cloud){
  await button('Открыть hh.ru в JobHelp').click();
  await returnFromDesktop();
}
await button('Загрузить мои резюме').click().catch(async e=>{console.error((await p.locator('body').innerText()).slice(-600));throw e});
await p.locator('.hh-transfer select').selectOption(original);
if(existing){
  assert.ok(await button('Создать дубликат на hh.ru').isDisabled());
  await button('Использовать сохранённое резюме').click();
}else{
await p.getByRole('checkbox').check();
await button('Создать дубликат на hh.ru').click();
if(full&&!cloud){
  await p.getByText(/Достигнут лимит аккаунта/).waitFor();
  assert.equal(writes,0);
  assert.equal(created,false);
  assert.equal(await hh.getByText('Дублировать').isVisible(),false);
  console.log(name,'limit PASS');
  continue;
}
if(full&&cloud){
  const limit=p.locator('.hh-limit');
  const choose=button('Выбрать это резюме');
  const confirm=button('Удалить и создать копию');
  await limit.waitFor();
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  await button('Отменить без удаления').click();
  await p.getByRole('checkbox').check();
  await button('Создать дубликат на hh.ru').click();
  await limit.waitFor();
  const expected=name==='Desktop'?12:7;
  if(name==='iOS emulation'){
    assert.match(await limit.innerText(),/Даты создания неполные или совпадают/);
  }else{
    assert.match(await limit.innerText(),/Профиль 12 · 01.01.2018/);
    if(name!=='Desktop')await button('Нет, выбрать другое').click();
  }
  if(name!=='Desktop'){
    assert.equal(await limit.locator('option').count(),20);
    assert.equal(await limit.locator('option[value="'+original+'"]').count(),0);
    await limit.locator('select').selectOption(otherId(expected));
  }
  await choose.click();
  await confirm.waitFor();
  assert.deepEqual(deleted,[]);
  assert.equal(writes,0);
  assert.equal(await limit.locator('a').getAttribute('href'),'https://hh.ru/resume/'+otherId(expected));
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
  if(process.env.JM_SCREEN_DIR)await limit.screenshot({path:process.env.JM_SCREEN_DIR+'/'+name+'.png'});
  await confirm.click();
}
if(wizard&&!branch){
  await p.getByPlaceholder('Например, работа с клиентами').fill('работе с клиентами');
  await button('Найти специальность').click();
  assert.equal(await button('Отправить отклик').count(),0);
  await button('Менеджер по работе с клиентами').click();
}else if(!branch){
await p.getByText(/В браузере помощника выберите/).waitFor();
assert.equal(await hh.getByRole('combobox').inputValue(),title);
assert.equal(await button('Отправить отклик').count(),0);
const verify=button('Проверить копию и сохранить текст');
await verify.click();
await p.getByText(/Откройте новую карточку/).waitFor();
assert.equal(writes,0);
created=true;
await hh.goto('https://hh.ru/resume/'+copy);
await verify.click();
}
if(full&&cloud){
  await p.getByText(/Копия сохранена. Проверьте письмо/).waitFor();
  assert.deepEqual(deleted,[otherId(name==='Desktop'?12:7)]);
  assert.ok((await p.locator('.hh-transfer textarea').last().inputValue()).includes(title));
}else await button('Отправить отклик').click();
assert.equal(saved,await p.locator('.hh-transfer textarea').first().inputValue());
assert.equal(writes,1);
assert.ok(saved.includes('Привлекла 20 клиентов'));
}
if(branch){
  if(name==='Desktop')hh.emit('crash');
  else hh.once('domcontentloaded',()=>{
    if(hh.url().includes('vacancy_response'))hh.emit('crash');
    else hh.once('domcontentloaded',()=>hh.emit('crash'));
  });
}
if(detached&&!survey)await p.getByLabel(/Зарплатные ожидания в рублях/).fill('от 120 000 рублей');
if(finance)await p.getByLabel('Сумма в месяц').selectOption('net');
await button('Заполнить форму на hh.ru').click();
if(cloud)await returnFromDesktop();
await p.getByText(/Проверьте резюме и письмо/).waitFor();
if(branch){
  assert.ok(hh.isClosed());
  assert.equal(context.pages().length,1);
  [hh]=context.pages();
  assert.equal(writes,1);
}
if(finance){
  assert.match(await p.locator('.hh-transfer').innerText(),/Заполнено вопросов — 4 из 6/);
  for(const [i,value] of ['Да','Да','Да',null,null,'Нет'].entries()){
    const checked=hh.locator('input[name=q'+i+']:checked');
    assert.equal(await checked.count(),value?1:0);
    if(value)assert.equal(await checked.inputValue(),value);
  }
  assert.equal(await hh.locator('#pay').inputValue(),'от 120 000 рублей');
  assert.ok(await hh.getByText('Откликнуться',{exact:true}).isVisible());
}else if(survey){
  assert.match(await p.locator('.hh-transfer').innerText(),/Заполнено вопросов — 3 из 7/);
  assert.match(await p.locator('.hh-transfer').innerText(),/Уточните стаж/);
  assert.match(await hh.locator('#q1').inputValue(),/прямые продажи оборудования/iu);
  assert.match(await hh.locator('#q2').inputValue(),/клиентов по ВЭД/);
  assert.equal(await hh.locator('#q3').inputValue(),'Excel.');
  for(const i of [0,4,5,6])assert.equal(await hh.locator('#q'+i).inputValue(),'');
  assert.ok(await hh.getByText('Откликнуться',{exact:true}).isVisible());
}else if(detached){
  assert.match(await p.locator('.hh-transfer').innerText(),/Заполнено вопросов — 2 из 3/);
  assert.equal(await hh.locator('#network').inputValue(),'Мой опыт связан с региональной сетью банка. Офис стал первым в региональной сети банка по доходам от РКО.');
  assert.equal(await hh.locator('#pay').inputValue(),'от 120 000 рублей');
  assert.equal(await hh.locator('#manual').inputValue(),'Мой ответ');
  assert.equal(await hh.locator('#ambiguous').inputValue(),'');
  assert.ok(await hh.getByText('Откликнуться',{exact:true}).isVisible());
}
assert.equal(await hh.locator(detached?'#letter':'textarea').first().inputValue(),await p.locator('.hh-transfer textarea').last().inputValue());
if(questions){
  assert.match(await p.locator('.hh-transfer').innerText(),/Заполнено вопросов — 2 из 3/);
  assert.equal(await hh.locator('#fact').inputValue(),'Проводила переговоры с собственниками бизнеса.');
  assert.ok(await hh.locator('#yes').isChecked());
  assert.equal(await hh.locator('#salary').inputValue(),'');
  assert.equal(await hh.locator('#manual').inputValue(),'Мой ответ');
  assert.ok(await hh.getByText('Откликнуться',{exact:true}).isVisible());
}
if(existing){
  assert.equal(writes,0);
  assert.ok((await hh.locator('#picker').innerText()).replace('‑','-').startsWith(title));
  assert.equal(await hh.locator('#picker').getAttribute('data-opened'),name==='Desktop'?'1':null);
  assert.equal(await hh.locator('dialog').isVisible(),false);
  // A matching vacancy and matching label cannot override a conflicting resume ID.
  wrongId=true;
  await button('Заполнить форму на hh.ru').click();
  await p.getByText(/Не удалось подтвердить карточку/).waitFor();
  assert.equal(await hh.locator('textarea').first().inputValue(),'');
  assert.equal(await hh.locator(detached?'#letter':'textarea').first().isVisible(),redraw);
  if(detached)assert.equal(await hh.locator(survey?'#q1':'#pay').inputValue(),'');
  assert.equal(writes,0);
}else assert.ok(await hh.getByRole('radio').isChecked());
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
console.log(name,'PASS');
} catch(error){console.error(name,error);process.exitCode=1;}
finally{await context.close();await browser.close();server?.closeAllConnections();server?.close();}
}
}finally{await desktop.close();await app.close();}
