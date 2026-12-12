import {describe,expect,it} from 'vitest';
import {adaptResume} from '../mvp/adapt';

const vacancy={title:'React-разработчик',company:'',url:'https://example.com/job',text:'React',skills:['React']};

describe('cover letter selection boundaries',()=>{
 it('does not reinstate a skills inventory when it is the only matching line',()=>{
  const result=adaptResume('- Навыки: React, TypeScript.',vacancy);
  expect(result.coverLetter).not.toContain('«Навыки:');
  expect(result.coverLetter).toContain('Навыки, соответствующие требованиям вакансии: React.');
  expect(result.matchedSkills).toEqual(['React']);
 });
 it('does not quote a dated employer header containing a matching skill',()=>{
  const header='2021 — 2024, Компания — React-разработчик';
  const fact='Разрабатывал интерфейсы на React.';
  const result=adaptResume(header+'\n'+fact,vacancy);
  expect(result.coverLetter).not.toContain(header);
  expect(result.coverLetter.split('\n\n')[2]).toBe('Из моего опыта: «'+fact.slice(0,-1)+'».');
  expect(result.text).toContain(header);
 });
 it('keeps whole quotations and the agreed closing while fitting below 900 characters',()=>{
  const facts=[1,2,3].map(n=>'Сократил время сборки React на '+n+'0%: '+('с учётом работы команды и ограничений проекта, ').repeat(3)+'результат подтверждён.');
  const result=adaptResume(facts.join('\n'),{...vacancy,title:'React-разработчик '+ 'направления '.repeat(20)});
  expect(result.coverLetter.length).toBeLessThan(900);
  expect(result.coverLetter.split('\n\n')[1]).toBe('Откликаюсь на вакансию «'+result.title+'».');
  expect(result.coverLetter).toContain('Предлагаю обсудить мой опыт и задачи позиции на собеседовании.');
  expect(result.coverLetter).toContain('«'+facts[0].slice(0,-1)+'».');
  for(const fact of facts){
   if(result.coverLetter.includes(fact.slice(0,40)))expect(result.coverLetter).toContain('«'+fact.slice(0,-1)+'».');
  }
 });
 it('uses the agreed fallback if even a single whole quotation cannot fit',()=>{
  const fact='Разрабатывал React: '+('с учётом ограничений проекта, ').repeat(15)+'в команде.';
  const result=adaptResume(fact,{...vacancy,title:'Р'.repeat(300)});
  expect(result.coverLetter.length).toBeLessThan(900);
  expect(result.coverLetter).toContain('Навыки, соответствующие требованиям вакансии: React.');
  expect(result.coverLetter).not.toContain('«Разрабатывал');
  expect(result.text).toContain(fact);
 });
});
