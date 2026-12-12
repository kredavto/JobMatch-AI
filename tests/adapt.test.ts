import {describe,expect,it} from 'vitest';
import {adaptResume,vacancyTitle,cleanQuote} from '../mvp/adapt';

const vacancy={title:'Senior Frontend Developer (React/TypeScript)',company:'Сбер',url:'https://hh.ru/vacancy/1',text:'React, TypeScript, Next.js, дизайн-система, наставничество, Jest.',skills:['React','TypeScript','Next.js','Redux','Jest','Docker']};
const resume=[
 'Иван Соколов',
 'Frontend-разработчик',
 '',
 'Опыт работы',
 '2021 — 2024, Яндекс — старший frontend-разработчик',
 'Разрабатывал интерфейсы личного кабинета на React и TypeScript.',
 'Собрал дизайн-систему, ускорил сборку на 40%.',
 'Наставник для трёх junior-разработчиков.',
 'Верстал и поддерживал страницы каталога, работал с SSR и Next.js.',
 '',
 'Навыки: React, TypeScript, Next.js, JavaScript, Redux, Jest, Webpack, Git',
].join('\n');

describe('the adapted heading is the vacancy name itself',()=>{
 it('reproduces the title character for character and puts it on line one',()=>{
  const result=adaptResume(resume,vacancy);
  expect(result.title).toBe(vacancy.title);
  expect(result.text.split('\n')[0]).toBe(vacancy.title);
  expect(result.text.startsWith(vacancy.title+'\n\n')).toBe(true);
 });
 it('does not reuse the candidate self-title as the heading',()=>{
  const result=adaptResume(resume,vacancy);
  expect(result.text.split('\n')[0]).not.toBe('Frontend-разработчик');
  expect(result.text.slice(vacancy.title.length+2)).toContain('Frontend-разработчик');
  expect(result.text).toContain('Иван Соколов');
 });
 it('normalizes only invisible differences, never paraphrases',()=>{
  expect(vacancyTitle('  Вакансия:  «Ведущий  аналитик»  ')).toBe('Ведущий аналитик');
  expect(vacancyTitle('Senior\u00a0Engineer\u200b')).toBe('Senior Engineer');
  expect(vacancyTitle('https://hh.ru/vacancy/1')).toBe('Вакансия');
  expect(vacancyTitle('Разработчик C++')).toBe('Разработчик C++');
  const result=adaptResume(resume,{...vacancy,title:'  Senior   Frontend Developer (React/TypeScript) '});
  expect(result.title).toBe(vacancy.title);
  expect(result.text.split('\n')[0]).toBe(result.title);
 });
});

describe('cover letter structure',()=>{
 const paragraphs=adaptResume(resume,{...vacancy,title:'Директор по работе с ВИП-клиентами'}).coverLetter.split('\n\n');
 it('introduces the exact vacancy, then gives the strongest result and matching skills',()=>{
  expect(paragraphs).toEqual([
   'Здравствуйте!',
   'Откликаюсь на вакансию «Директор по работе с ВИП-клиентами».',
   'Из моего опыта: «Собрал дизайн-систему, ускорил сборку на 40%».',
   'Навыки, соответствующие требованиям вакансии: React, TypeScript, Next.js, Redux, Jest.',
   'Предлагаю обсудить мой опыт и задачи позиции на собеседовании. Спасибо за внимание!',
  ]);
 });
 it('drops list markers and preserves the candidate’s grammatical forms',()=>{
  const result=adaptResume('- Собрала дизайн-систему, ускорила сборку на 40%.',vacancy);
  expect(result.coverLetter).toContain('«Собрала дизайн-систему, ускорила сборку на 40%».');
  expect(cleanQuote('- Собрала дизайн-систему.')).toBe('Собрала дизайн-систему.');
 });
 it('considers achievements beyond the first five lines that match a listed skill',()=>{
  const source=Array.from({length:6},(_,i)=>`Разрабатывал интерфейсы на React для проекта №${i+1}.`);
  source.push('Привлёк 20 новых клиентов и увеличил объём продаж на 30%.');
  expect(adaptResume(source.join('\n'),vacancy).coverLetter.split('\n\n')[2]).toContain('30%');
 });
 it('omits unsupported skills and keeps an unrelated measurable result verbatim',()=>{
  const letter=adaptResume('Выстроил процесс онбординга, сократил время выхода на 30%.\nИзучаю Docker.',
   {...vacancy,title:'Аналитик данных',text:'Требуется Docker.',skills:['Docker']}).coverLetter;
  expect(letter).toContain('30%');
  expect(letter).not.toMatch(/Docker|Навыки, соответствующие/);
 });
});
