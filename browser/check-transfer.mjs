// Run against the local production build. HH requests are intercepted in memory.
import {chromium,webkit,devices} from 'playwright';
import assert from 'node:assert/strict';
import {createAssistant} from './transfer.mjs';
import next from 'next';
import http from 'node:http';
import {withVacancyImport} from './vacancy.mjs';
import {assistantHandler} from './handler.mjs';
const app=next({dev:false});
await app.prepare();
const handle=app.getRequestHandler();
const origin='http://127.0.0.1:3282';
const original='a'.repeat(32),copy='b'.repeat(32),title='Директор по работе с ВИП-клиентами';
const vacancy={title,text:'Привлекать состоятельных клиентов и продавать инвестиционные продукты.',skills:['Продажи'],company:'Пример',url:'https://hh.ru/vacancy/123456'};
const wizard=process.argv.includes('--wizard');
const desktop=await chromium.launch();
try{
for(const [name,engine,settings] of [['Desktop',chromium,{}],['Android emulation',chromium,devices['Pixel 7']],['iOS emulation',webkit,devices['iPhone 13']]]){
const browser=await engine.launch();
let server;
const hh=await desktop.newPage({serviceWorkers:'block'});
try{
let created=false,saved='',writes=0;
const card=(id,name)=>`<section><button>Постоянная работа<br>${name}<br>Уровень дохода</button><button onclick="document.querySelector('#duplicate').hidden=false">⋯</button><a href="/search/vacancy?resume=${id}">Вакансии</a></section>`.replace('⋯','');
await hh.context().route('**/*',async r=>{
  const u=new URL(r.request().url());
  assert.equal(u.hostname,'hh.ru');
  let body='';
  if(u.pathname==='/applicant/resumes/')body='<h2>Мои резюме</h2>'+card(original,'Управляющий офисом банка')+(created?card(copy,title):'')+
    `<button hidden id="duplicate" onclick="document.querySelector('main').hidden=false">Дублировать</button><main hidden><button>Укажу профессию</button><input role="combobox" aria-label="Поиск"><button role="option">${title}</button></main>`+(wizard?`<input type="radio" aria-label="${title}" checked><div role="dialog" aria-label="Уточните специальность"><input><div role="treeitem"><label><input type="checkbox">Менеджер по работе с клиентами</label></div><button onclick="this.parentNode.hidden=true;document.querySelector('aside').hidden=false">Сохранить и продолжить</button></div><aside aria-label="Что вам важно в работе?" hidden><button onclick="location.href='/applicant/resumes/success'">Закрыть</button></aside>`:'');
  else if(u.pathname==='/applicant/resumes/success'){created=true;body='Сохранено';}
  else if(u.pathname==='/resume/'+copy)body=`<h1>${title}</h1><section><h2>О себе</h2><button onclick="document.querySelector('form').hidden=false"></button></section><form hidden method="post" action="/save"><textarea name="about">${saved}</textarea><button>Сохранить</button><button type="button">Отменить</button></form>`;
  else if(u.pathname==='/save'){
    saved=new URLSearchParams(r.request().postData()).get('about').replaceAll('\r','');writes++;
    return r.fulfill({contentType:'text/html',body:'<script>location.replace("/resume/'+copy+'")</script>'});
  }else if(u.pathname==='/applicant/vacancy_response')body=`<label><input type="radio">${title}</label><textarea></textarea>`;
  else throw Error('Unexpected request');
  await r.fulfill({contentType:'text/html; charset=utf-8',body});
});
const transfer=createAssistant(hh);
const p=await browser.newPage(settings);
p.setDefaultTimeout(12000);p.on('pageerror',err=>console.error(err.message));
const key='a'.repeat(64);
const importer=withVacancyImport(origin,handle,async url=>{
  assert.equal(url,vacancy.url);
  return {status:200,data:vacancy};
});
server=http.createServer(assistantHandler(origin,key,transfer,importer));
await new Promise(resolve=>server.listen(3282,'127.0.0.1',resolve));
assert.equal((await fetch(origin+'/local-hh',{method:'POST'})).status,403);
await p.goto(origin+'/#hh-agent='+key,{waitUntil:'networkidle'});
await p.getByRole('textbox',{name:'Ссылка на вакансию'}).fill(vacancy.url);
await p.getByText(title,{exact:true}).waitFor().catch(async e=>{console.error((await p.locator('body').innerText()).slice(0,800));throw e});
await p.getByText('Текст вакансии',{exact:true}).click();
await p.getByText(vacancy.text,{exact:true}).waitFor();
await p.locator('input[type=file]').setInputFiles({name:'resume.txt',mimeType:'text/plain',buffer:Buffer.from('Привлекла 20 клиентов в инвестиционные продукты.\nПроводила переговоры с собственниками бизнеса.')});
const button=name=>p.getByRole('button',{name,exact:true});
await button('Загрузить мои резюме').click().catch(async e=>{console.error((await p.locator('body').innerText()).slice(-600));throw e});
await p.locator('.hh-transfer select').selectOption(original);
await p.getByRole('checkbox').check();
await button('Создать дубликат на hh.ru').click();
if(wizard){
  await p.getByPlaceholder('Например, работа с клиентами').fill('работе с клиентами');
  await button('Найти специальность').click();
  assert.equal(await button('Отправить отклик').count(),0);
  await button('Менеджер по работе с клиентами').click();
}else{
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
await button('Отправить отклик').click();
assert.equal(saved,await p.locator('.hh-transfer textarea').first().inputValue());
assert.equal(writes,1);
assert.ok(saved.includes('\n\n'));
await button('Заполнить форму на hh.ru').click();
await p.getByText(/Проверьте резюме и письмо/).waitFor();
assert.equal(await hh.locator('textarea').inputValue(),await p.locator('.hh-transfer textarea').last().inputValue());
assert.ok(await hh.getByRole('radio').isChecked());
assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
console.log(name,'PASS');
} catch(error){console.error(name,error);process.exitCode=1;}
finally{await hh.close();await browser.close();server?.closeAllConnections();server?.close();}
}
}finally{await desktop.close();await app.close();}
