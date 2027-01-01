import type {Vacancy} from './contracts';
import {requirements, vacancyRelevance} from './vacancy-relevance';
import {rewriteProse} from './resume-prose';

type Fact = {line:string; impact:boolean; measured:boolean; fit:number};

// Semantic matches affect selection only. The vacancy never supplies a claim.
const topics = [
  /привл(?:ек|еч)|поиск.{0,18}клиент|клиентск.{0,6} баз/iu,
  /корпоративн|юридическ|юр\. лиц|предпринимател|мсб|b2b|рко/iu,
  /продаж|продава|реализаци.{0,8}продукт/iu,
  /управл.{0,24}(?:офис|персонал|команд)|руковод|подчинени|сформировал.{0,8}команд/iu,
  /подбор|обуч|наставнич|адаптаци.{0,10}сотрудник/iu,
  /переговор|делов.{0,8}связ|партн[её]р/iu,
  /премиальн|состоятельн|вип|vip/iu,
  /операционно-кассов|кассов.{0,10}обслужив/iu,
  /кредит|ипотек/iu, /инвестиц/iu, /вэд|внешнеэконом/iu,
  /автоматиз|оптимиз/iu, /аналитик|анализ/iu, /отч[её]тност/iu,
];
const sentence = (line:string) => {
  const text = rewriteProse(line)
    .replace(/^(сформировала? команду специалистов), способных обеспечить выполнение задач любой сложности[.]?$/iu,'$1')
    .replace(/^(организовала?) активное привлечение /iu,'$1 привлечение ')
    .replace(/^(вывел[аи]?) (офис|отделение) на полную окупаемость за (\d+ (?:месяц(?:а|ев)?|недел[июь]|год(?:а)?|лет))\.?$/iu,
      (_,verb,office,time)=>`За ${time} ${verb.toLowerCase()} ${office} на полную окупаемость`)
    .replace(/^• /u,'').replace(/\n• /gu,' ').trim()
    .replace(/^[а-яё]/u, c=>c.toUpperCase()).replace(/[;,]$/u,'');
  return /[.!?…]$/u.test(text) ? text : text+'.';
};

// Only split independent first-person actions. Keep attribution, conditions,
// comparisons and caveats together, even when the passage contains numbers.
function actions(line:string) {
  if(!/^(?:вывел[аи]?|увеличил[аи]?|сократил[аи]?|запустил[аи]?|внедрил[аи]?|создал[аи]?|организовал[аи]?) /iu.test(line)
    || /(?:\b\d+%?\s+из\s+|при условии|однако|кроме|только|совместно|командой|не |если |вместе |благодаря |по оценке)/iu.test(line))return [line];
  return line.split(/,\s+(?=(?:организовал|сформировал|выстроил|внедрил|запустил|создал|увеличил|сократил|привл[её]к)а?\s)/iu);
}

export function vacancyProfile(facts:readonly Fact[], vacancy:Vacancy, hook?:string){
  const focus = [vacancy.title,...vacancy.skills,requirements(vacancy.text)].join(' ');
  const relevant = topics.filter(pattern=>pattern.test(focus));
  const relevance = vacancyRelevance(vacancy);
  const candidates = facts.slice(0,60).flatMap(fact=>actions(fact.line).map((part,index)=>{
    const text=sentence(part);
    const matches=relevant.filter(pattern=>pattern.test(part));
    const direct=relevance(part);
    const measured=fact.measured && /\d/u.test(part);
    const firstPerson=/^[а-яё]+(?:л[аи]?|ю|ем|[её]к)\s/iu.test(part);
    const opening=index===0&&fact.line===hook&&measured&&fact.impact;
    const score=direct+matches.length*3+(measured&&fact.impact?6:0)+(firstPerson?4:0);
    return {text,score,matches,measured,direct,index,opening,firstPerson};
  })).filter(c=>c.text.length<=390 && (c.direct||c.matches.length||c.index===0&&c.measured));
  const used=new Set<RegExp>();
  const chosen:string[]=[];
  while(chosen.length<3 && candidates.length){
    const score=(c:typeof candidates[number])=>c.score+c.matches.filter(m=>!used.has(m)).length*3;
    candidates.sort((a,b)=>(chosen.length?0:Number(b.opening)-Number(a.opening))||score(b)-score(a));
    const best=candidates.shift()!;
    if(chosen.includes(best.text)||chosen.join(' ').length+best.text.length>575)continue;
    if(chosen.length && !best.firstPerson && !best.measured && best.matches.length<2)continue;
    if(chosen.length && !best.direct && !best.matches.some(m=>!used.has(m)))continue;
    chosen.push(best.text);
    best.matches.forEach(m=>used.add(m));
  }
  if(!chosen.length){
    const fallback=facts.find(f=>f.line.length<=450);
    return fallback?sentence(fallback.line):'';
  }
  return [chosen[0],chosen.slice(1).join(' ')].filter(Boolean).join('\n\n');
}
