import {afterEach,beforeEach,expect,it,vi} from 'vitest';
import {adaptResume} from '../mvp/adapt';
import {adaptWithOwnModel} from '../mvp/ai';

const selected='Сократил время подготовки отчётов в SQL на 30%.';
const unselected='Вёл переписку с поставщиками.';
const negated='Не работал с Kubernetes.';
const resume=[selected,unselected,negated].join('\n');
const vacancy={
 title:'Аналитик данных',
 company:'Тестовая компания',
 url:'https://example.com/job',
 text:'Для работы нужны SQL, Kubernetes и Python.',
 skills:['SQL','Kubernetes','Python'],
};
const closing='Предлагаю сделать созвон на 20 минут: покажу, как этот опыт ложится на ваши задачи, и отвечу на вопросы по резюме. И сразу встречный вопрос: какой результат вы ждёте от этой роли в первые недели?';

beforeEach(()=>{
 vi.stubEnv('JOBMATCH_AI_ENABLED','true');
 vi.stubEnv('JOBMATCH_AI_PROVIDER','groq');
 vi.stubEnv('JOBMATCH_AI_GROQ_APPROVED','true');
 vi.stubEnv('GROQ_API_KEY','synthetic-test-key');
});
afterEach(()=>{
 vi.unstubAllEnvs();
 vi.unstubAllGlobals();
});

function select(indices:number[]){
 const fetch=vi.fn(async()=>Response.json({
  choices:[{finish_reason:'stop',message:{content:JSON.stringify({indices})}}],
 }));
 vi.stubGlobal('fetch',fetch);
 return fetch;
}

it('shares the closing and matched-skills paragraphs across automatic and AI modes',async()=>{
 const fetch=select([0,0,2]);
 const automatic=adaptResume(resume,vacancy);
 const ai=await adaptWithOwnModel(resume,vacancy,new AbortController().signal);

 expect(automatic.mode).toBe('automatic');
 expect(ai.mode).toBe('ai');
 expect(fetch).toHaveBeenCalledOnce();
 const automaticParagraphs=automatic.coverLetter.split('\n\n');
 const aiParagraphs=ai.coverLetter.split('\n\n');
 expect(automaticParagraphs.at(-1)).toBe(closing);
 expect(aiParagraphs.at(-1)).toBe(automaticParagraphs.at(-1));
 const skillsParagraph=automaticParagraphs.find(paragraph=>paragraph.startsWith('Совпадает с требованиями вакансии:'));
 expect(skillsParagraph).toBe('Совпадает с требованиями вакансии: SQL.');
 expect(aiParagraphs).toContain(skillsParagraph);

 for(const {coverLetter} of [automatic,ai]){
  expect(coverLetter.endsWith('?')).toBe(true);
  expect(coverLetter.length).toBeLessThan(900);
  expect(coverLetter.split(selected)).toHaveLength(2);
  expect(coverLetter).not.toContain(unselected);
  expect(coverLetter).not.toMatch(/Kubernetes|Python|Тестовая компания/);
 }
});

it('uses the three-paragraph fallback when the provider selects no evidence',async()=>{
 select([]);
 const ai=await adaptWithOwnModel(resume,vacancy,new AbortController().signal);

 expect(ai.mode).toBe('ai');
 expect(ai.coverLetter.split('\n\n')).toEqual([
  'Здравствуйте!',
  'Откликаюсь на вакансию «Аналитик данных».',
  'Один вопрос, который всё решает: какой результат на этой позиции важнее всего в первые недели?',
 ]);
});
