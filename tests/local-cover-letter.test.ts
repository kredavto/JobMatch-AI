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
  expect(result.coverLetter.split('\n\n')[3]).toMatch(/^Навыки, соответствующие требованиям вакансии: /u);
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
