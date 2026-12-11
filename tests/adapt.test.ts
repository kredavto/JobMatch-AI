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

describe('the letter opens with a result, not a self-introduction',()=>{
 const letter=adaptResume(resume,vacancy).coverLetter;
 it('starts with a greeting and a quoted measurable achievement',()=>{
  expect(letter.split('\n')[0]).toBe('Здравствуйте!');
  expect(letter.split('\n')[2]).toMatch(/^«.+»$/u);
  expect(letter.split('\n')[2]).toContain('40%');
 });
 it('never opens with the keyword inventory',()=>{
  expect(letter).not.toContain('«Навыки');
  const hook=letter.split('\n')[2];
  expect(hook).not.toMatch(/React|TypeScript|Redux|Jest/u);
 });
 it('drops the list marker before quoting',()=>{
  const bullet=adaptResume(resume.replace('Собрал дизайн-систему','- Собрал дизайн-систему'),vacancy).coverLetter;
  expect(bullet).not.toContain('«- ');
  expect(cleanQuote('- Собрал дизайн-систему.')).toBe('Собрал дизайн-систему.');
 });
});

describe('the supporting facts reinforce the hook',()=>{
 const letter=adaptResume(resume,vacancy).coverLetter;
 it('quotes each fact once and never repeats the hook',()=>{
  expect(letter.split('40%')).toHaveLength(2);
  expect(letter.split('дизайн-систему')).toHaveLength(2);
 });
 it('prefers an achievement over a plain duty in the follow-up list',()=>{
  const list=letter.split('Ещё из моего опыта:\n')[1].split('\n\n')[0].split('\n');
  expect(list[0]).toContain('Наставник');
  expect(list.length).toBeLessThanOrEqual(2);
 });
 it('names the vacancy, the overlapping skills and one concrete next step',()=>{
  expect(letter).toContain(`на вакансию «${vacancy.title}»`);
  expect(letter).toContain('Совпадает с требованиями вакансии: React, TypeScript, Next.js, Redux, Jest.');
  expect(letter).toContain('Предлагаю сделать созвон на 20 минут:');
  expect(letter).not.toContain('Давайте');
  expect(letter).toContain('20 минут');
  expect(letter.trim().endsWith('?')).toBe(true);
 });
 it('never claims a skill the resume does not show and never flatters the company',()=>{
  expect(letter).not.toContain('Docker');
  expect(letter).not.toContain('Сбер');
  expect(letter).not.toMatch(/уверен|мечтаю|идеальн|быстро обучаюсь|команда профессионалов/u);
 });
 it('does not narrate its own strategy to the recruiter',()=>{
  expect(letter).not.toContain('десятки');
  expect(letter).not.toContain('общих слов о мотивации');
  expect(letter.split('\n\n')[2]).toBe(`Откликаюсь на вакансию «${vacancy.title}».`);
 });
 it('stays readable: under 900 characters and six blocks',()=>{
  expect(letter.length).toBeLessThan(900);
  expect(letter.split('\n\n').filter(Boolean).length).toBeLessThanOrEqual(6);
 });
});

describe('honest fallback when nothing in the resume matches',()=>{
 it('asks one precise question instead of padding',()=>{
  const busywork=adaptResume('Изучаю SQL.\nЕсть опыт составления смет.\nТелефон: +7 900 000 00 00.',{...vacancy,title:'Аналитик данных',text:'Требуется Docker.',skills:['Docker']}).coverLetter;
  expect(busywork).toContain('на вакансию «Аналитик данных»');
  expect(busywork).not.toMatch(/Docker|уверен|мечтаю|идеальн/u);
  expect(busywork.trim().endsWith('?')).toBe(true);
 });
 it('keeps a measurable result when skills do not overlap',()=>{
  const adjacent=adaptResume('Выстроил процесс онбординга, сократил время выхода на 30%.',{...vacancy,skills:['Docker'],text:'Docker'}).coverLetter;
  expect(adjacent).toContain('30%');
 });
});
