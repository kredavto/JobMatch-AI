import {describe,expect,it,vi} from 'vitest';
import {adaptResume} from '../mvp/adapt';
const vacancy={title:'Аналитик данных',company:'Вымышленная компания',url:'https://example.com/job',text:'Нужен специалист со знанием SQL, Excel и Kubernetes.',skills:['SQL','Excel','Kubernetes']};
describe('local fact-grounded cover letter',()=>{
 it('leads with relevant exact concrete evidence and does not invent company motivation',()=>{
  const lead='Команда подготовила 17 отчётов в SQL и Excel за 3 недели.';
  const resume=['Делал выгрузки в SQL.',lead,'Не настраивал Kubernetes в production.'].join('\n');
  const result=adaptResume(resume,vacancy);
  expect(result.coverLetter.split('\n\n')[2]).toBe(`Из моего опыта: «${lead.slice(0,-1)}».`);
  expect(result.coverLetter).toContain('Откликаюсь на вакансию «Аналитик данных»');
  expect(result.coverLetter.split('\n\n')[3]).toMatch(/^Обладаю навыками: /u);
  expect(result.coverLetter.split(lead.slice(0,-1))).toHaveLength(2);
  expect(result.coverLetter).not.toMatch(/Не настраивал|подготовил 17|Вымышленная компания/);
  expect(result.text).toContain('Не настраивал Kubernetes в production.');
  expect(result.missingSkills).toContain('Kubernetes');
 });
 it('does not crop a source line or silently drop a qualifier to force a short hook',()=>{
  const lead='Команда в учебном проекте подготовила 17 отчётов SQL за 3 недели. '+('Подробности проекта приведены в резюме. '.repeat(5).trim());
  expect(lead.length).toBeGreaterThan(240);
  const result=adaptResume(lead,vacancy);
  expect(result.coverLetter).toContain(`«${lead.slice(0,-1)}».`);
 });
 it('lists vacancy requirements without inventing an experience paragraph',()=>{
  const resume='Изучаю SQL.\nС Excel не работал.\nЕсть опыт составления смет.';
  const result=adaptResume(resume,vacancy);
  expect(result.matchedSkills).toEqual([]);
  expect(result.coverLetter.split('\n\n')).toHaveLength(4);
  expect(result.coverLetter).not.toMatch(/Изучаю|не работал|Вымышленная компания|уверен|мечтаю|идеально/);
 });
 it('does not leak unrelated resume passages when vacancy has no skill context or make requests',()=>{
  const fetch=vi.fn();vi.stubGlobal('fetch',fetch);
  try{
   const result=adaptResume('Выпускал отчёты в SQL.\nТелефон: +7 900 000 00 00',{...vacancy,company:'',text:'Описание вакансии отсутствует.',skills:[]});
   expect(result.coverLetter).toContain('на вакансию «Аналитик данных»');
   expect(result.coverLetter).not.toMatch(/SQL|Телефон|900/);
   expect(fetch).not.toHaveBeenCalled();
  }finally{vi.unstubAllGlobals();}
 });
});

it('uses a labelled achievement inside long banking experience instead of unrelated ERP training',async()=>{
 const {editResume}=await import('../mvp/resume-editor');
 const outcome='Офис вышел на окупаемость и стал лидером среди 12 офисов по привлечению клиентов.';
 const source=['Проведение обучения пользователей программам 1С:ERP и управлению финансовыми процессами.',
  'Гражданство: Россия','Привлечение премиальных клиентов. '+'Организация встреч с инвесторами. '.repeat(16)+'Достижения: '+outcome].join('\n');
 const result=await editResume(source,{...vacancy,title:'Директор по работе с ВИП-клиентами',skills:['Привлечение клиентов'],text:'Проведение обучения, финансовые процессы и привлечение клиентов.'},new AbortController().signal);
 expect(result.coverLetter).toContain(outcome.slice(0,-1));
 expect(result.profile).toContain(outcome);
 expect(result.profile+result.coverLetter).not.toMatch(/Гражданство|1С:ERP/);
});

describe('rank the quoted fact against the job itself',()=>{
 const treasury={
  ...vacancy,title:'Финансовый контроллер (казначей)',
  skills:['Казначейство','Планирование','Бюджетирование','Формирование бюджета','Кредитные договоры'],
  text:'Вести платёжный календарь, планировать бюджеты и движение денежных средств.\nТы получишь:\nУютный офис и активный отдых.',
 };
 const budget='Финансовое планирование и бюджетирование (формирование бюджетов подразделений).';
 const office='Вывел офис на окупаемость за 5 месяцев, запустил кредитование.';
 const longRole='Руководил казначейством и бюджетированием. '+'Встречался с партнёрами. '.repeat(22)+'Достижения: '+office;
 const lead=(source:string)=>adaptResume(source,treasury).coverLetter.split('\n\n')[2];
 it('prefers a concrete duty to an unrelated number in a long role description',()=>{
  expect(lead(longRole+'\n- '+budget)).toContain(budget.slice(0,-1));
  expect(lead(budget+'\n'+office)).toContain(budget.slice(0,-1));
 });
 it('does not borrow relevance from nearby duties, benefits or part of a compound skill',()=>{
  expect(adaptResume(longRole,treasury).coverLetter).not.toContain('окупаемость');
  expect(adaptResume(office,treasury).coverLetter).not.toContain('окупаемость');
 });
 it('recognizes a verbal noun with an object but never promotes a denied fact',()=>{
  const calendar='Составление и ведение платёжного календаря.';
  expect(lead('Не отвечал за бюджетирование.\n'+calendar)).toContain(calendar.slice(0,-1));
 });
 it('keeps measured results when the subject matches the role',()=>{
  const win='Автоматизировал финансовое планирование и бюджетирование, сократил сроки на 20%.';
  expect(lead(budget+'\n'+win)).toContain(win.slice(0,-1));
  const sales={...treasury,title:'Управляющий офисом',text:'Задача — кредитование.',skills:['Кредитование']};
  expect(adaptResume(longRole,sales).coverLetter).toContain(office.slice(0,-1));
 });
});
