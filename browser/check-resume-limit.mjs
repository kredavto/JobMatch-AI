import assert from 'node:assert/strict';
import {creationDate,offerRemoval,consumeRemoval,sameList,verifyRemoval} from './resume-limit.mjs';
import {createAssistant} from './transfer.mjs';

assert.equal(creationDate('1 марта 2022'), '2022-03-01');
assert.equal(creationDate('29.02.2024'), '2024-02-29');
assert.equal(creationDate('2020-01-03T11:15:23+03:00'),'2020-01-03');
for(const invalid of ['Обновлено 01.01.2015','29.02.2023','31.13.2021','01.01.3000','вчера'])assert.equal(creationDate(invalid),undefined);

const state={};
const run=createAssistant({setDefaultTimeout(){}},state);
const rows=Array.from({length:20},(_,i)=>({
  id:String(i),title:'Роль '+i,card:{evaluate:async()=>[i===0?'2010-01-01':i===9?'2014-12-01':'2020-02-02']}
}));
const draft={id:'0',title:'Новая должность',about:'Подтверждённый опыт',vacancy:'https://hh.ru/vacancy/123',consent:true};
const propose=()=>offerRemoval(state,rows,draft);
const approve=offer=>({action:'replace',...draft,removeId:'9',removalKey:offer.choices.find(r=>r.id==='9').key,confirmRemoval:true});
const offer=await propose();
assert.equal(offer.suggested,'9');
assert.equal(offer.choices.length,19);
assert(!offer.choices.some(item=>item.id===draft.id));
const confirmed=approve(offer);
assert.equal(consumeRemoval(state,confirmed).id,'9');
assert.equal(consumeRemoval(state,confirmed),undefined);
for(const change of [{id:'4'},{removeId:'0'},{removeId:'12'},{title:'Другое'},{about:'Другой опыт'},
  {vacancy:'https://hh.ru/vacancy/77'},{consent:false},{confirmRemoval:false},{removalKey:'invalid'}]){
  const request=approve(await propose());
  assert.equal(consumeRemoval(state,{...request,...change}),undefined);
  assert.equal(consumeRemoval(state,request),undefined);
}
const expired=approve(await propose());
state.removal.expires=0;
assert.equal(consumeRemoval(state,expired),undefined);
const cancelled=approve(await propose());
await run({action:'cancelRemoval'});
assert.equal(consumeRemoval(state,cancelled),undefined);
assert(sameList(rows,[...rows].reverse()));
assert(!sameList(rows,rows.slice(1)));
assert(!sameList(rows,rows.map((r,i)=>i===8?{...r,title:'Изменено'}:r)));
assert(!sameList(rows.slice(1),rows.slice(0,-1)));
const survivors=rows.slice(1);
for(const first of [rows,Error('timeout')]){
  let reads=0;
  const result=await verifyRemoval(async()=>{
    if(++reads===2)return survivors;
    if(first instanceof Error)throw first;
    return first;
  },rows,survivors);
  assert.equal(result,survivors);
  assert.equal(reads,2);
}
let reads=0;
await assert.rejects(verifyRemoval(async()=>{reads++;return rows.slice(0,-1);},rows,survivors));
assert.equal(reads,1);
await assert.rejects(verifyRemoval(async()=>{throw Error('timeout');},rows,survivors));
rows[5].card.evaluate=async()=>['2014-12-01'];
assert.equal((await propose()).suggested,null);
rows[5].card.evaluate=async()=>[];
assert.equal((await propose()).suggested,null);
console.log('Resume dates, source exclusion, stale list, cancellation, consent binding and replay PASS');

// No network access or real account. Simulate a changing list, an unrelated
// confirmation, and a deletion that hh.ru failed to persist.
const {chromium}=await import('playwright');
const browser=await chromium.launch();
try{
  const page=await browser.newPage({offline:true,serviceWorkers:'block'});
  const ids=rows.map(row=>row.id.padStart(32,'0'));
  let changed=false,unrelated=false,wrongLink=false,openings=0,accepted=0;
  const source=ids[0],victim=ids[9];
  await page.route('**/*',route=>{
    const url=new URL(route.request().url());
    assert.equal(url.origin,'https://hh.ru');
    if(url.pathname==='/applicant/resumes/'){
      const cards=ids.map((id,i)=>`<section><a role="button" href="/resume/${id}">Постоянная работа<br>${changed&&i===3?'Другое':'Профиль '+i}</a><button onclick="throw Error('unexpected duplicate')"></button></section>`);
      return route.fulfill({contentType:'text/html; charset=utf-8',body:'<h1>Мои резюме</h1>'+cards.join('')});
    }
    assert.equal(url.pathname,'/resume/'+victim);
    openings++;
    if(wrongLink)return route.fulfill({contentType:'text/html; charset=utf-8',body:
      `<h1>Профиль 9</h1><a href="/resume/${source}/delete#confirm" onclick="console.log('accepted');return false">Удалить резюме</a>`});
    return route.fulfill({contentType:'text/html; charset=utf-8',body:`<h1>Профиль 9</h1>
      <button onclick="if(confirm('${unrelated?'Отправить резюме?':'Удалить резюме?'}')) console.log('accepted');location.replace('/applicant/resumes/')">Удалить резюме</button>`});
  });
  page.on('console',message=>{if(message.text()==='accepted')accepted++;});
  const actions=createAssistant(page);
  const start={...draft,id:source,action:'start'};
  await actions({action:'list'});
  delete process.env.JOBMATCH_ORIGIN;
  assert.equal((await actions(start)).state,'reload');
  process.env.JOBMATCH_ORIGIN='https://localhost';
  async function prepare(){
    assert.equal((await actions({action:'list'})).rows.length,20);
    const proposal=await actions(start);
    assert.equal(proposal.state,'limit');
    return {...start,action:'replace',removeId:victim,removalKey:proposal.choices.find(row=>row.id===victim).key,confirmRemoval:true};
  }
  const stale=await prepare();
  changed=true;
  assert.equal((await actions(stale)).state,'reload');
  assert.equal(openings,0);
  changed=false;
  wrongLink=true;
  assert.equal((await actions(await prepare())).state,'reload');
  assert.equal(accepted,0);
  wrongLink=false;
  unrelated=true;
  assert.equal((await actions(await prepare())).state,'reload');
  assert.equal(accepted,0);
  unrelated=false;
  const failed=await prepare();
  assert.equal((await actions(failed)).state,'reload');
  assert.equal((await actions(failed)).state,'reload');
  assert.equal(openings,3);
  assert.equal(accepted,1);
  console.log('Cloud-only mode, list drift, unrelated prompt, failed removal and retry PASS');
}finally{await browser.close();}
