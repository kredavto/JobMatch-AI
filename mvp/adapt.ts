import {eligibleEvidence} from './eligible-evidence';
import {prioritizeEvidence,evidenceNote} from './evidence';
import type {Vacancy} from './contracts';
const normalize=(text:string)=>text.normalize('NFKC').toLowerCase().replaceAll('ё','е').replace(/\s+/g,' ').trim();
const catalog=['Excel','SQL','Python','JavaScript','TypeScript','React','Node.js','Java','C++','C#','Figma','Photoshop','Power BI','Tableau','SAP','1С','Битрикс24','amoCRM','CRM','B2B','B2C','SEO','SMM','Google Analytics','Яндекс Метрика','Git','Docker','Kubernetes','PostgreSQL','Agile','Scrum','Kanban','Jira'];
function contains(text:string,phrase:string){
 const source=normalize(text),needle=normalize(phrase);let offset=source.indexOf(needle);
 while(offset>=0){const before=source[offset-1],after=source[offset+needle.length];if((!before||!/[\p{L}\p{N}]/u.test(before))&&(!after||!/[\p{L}\p{N}]/u.test(after)))return true;offset=source.indexOf(needle,offset+1);}return false;
}
/** A rewrite may not change membership of any known or vacancy-listed skill. */
export function preservesKnownSkills(original:string,replacement:string,vacancy:Vacancy):boolean{
 return [...catalog,...vacancy.skills].filter(skill=>normalize(skill)).every(skill=>contains(original,skill)===contains(replacement,skill));
}

/** The heading is the application target: exactly the vacancy name, normalized
 * only for invisible differences (zero-width chars, stray whitespace, a pasted
 * "Вакансия:" label or wrapping quotes). It never claims past employment. */
export function vacancyTitle(raw:string){
 const stripped=raw
  .replace(/[\u200b-\u200d\u2060\ufeff]/g,'')
  .replace(/[ \t\u00a0]+/g,' ')
  .replace(/\s*\n\s*/g,' ')
  .trim()
  .replace(/^(?:вакансия|должность|job title|position|title|role)\s*[:—–-]\s*/i,'')
  .replace(/^[«"\u201c\u201e](.+(?<![\s]))[»"\u201d\u201c]$/u,'$1')
  .trim();
 const title=(stripped||raw.replace(/\s+/g,' ').trim()).slice(0,300);
 if(!title||/^https?:\/\//i.test(title)||!/\p{L}/u.test(title))return 'Вакансия';
 return title;
}

/** A leading list marker is formatting, not a fact: drop it before quoting. */
const listMarker=/^(?:[-*•–—]|\d{1,2}[.)])\s+/u;
export function cleanQuote(line:string){
 return line.replace(/^[ \t]+/u,'').replace(listMarker,'').trim();
}

/** A keyword inventory is not a hook: "Навыки: React, TypeScript, …" tells an
 * employer nothing they cannot see in the resume. */
const inventory=/^(?:навыки|ключевые навыки|skills|стек|технологии|инструменты)\s*:/iu;
const figure=/\d|₽|\bмлн\b|\bтыс\b/iu;
const impact=/сократ|ускор|увелич|сниз|вырос|внедр|запуст|эконом|обуч|поднял|перевёл|перевел|собрал|автоматиз|оптимиз|заменил|повысил|наставн|ментор|обучил|вырастил|руководил|лидировал/iu;
/** A dated employer header is a placeholder, not a claim: "2021 — 2024, Яндекс". */
const header=/^\s*(?:\d{4}\b|[а-я]{3,8}\.?\s*\d{4}\b)/iu;
/** Result first, duty second, inventory never. */
const score=(line:string,hits:number)=>(inventory.test(line)?-100:0)+(figure.test(line)?5:0)+(impact.test(line)?3:0)+hits;

/** Employer-facing letter built only from exact resume evidence. No invented
 * achievements, no claimed motivation, no skill the resume does not show. */
export function composeCoverLetter(title:string,relevant:readonly string[],matchedSkills:readonly string[],evidence:readonly string[]=[]){
 const role=vacancyTitle(title);
 const target=`на вакансию «${role}»`;
 const quote=(line:string)=>{
  const clean=cleanQuote(line);
  return `«${clean}${/[.!?\u2026]$/u.test(clean)?'':'.'}»`;
 };
 const fallback=[
  'Здравствуйте!',
  `Откликаюсь ${target}.`,
  'Один вопрос, который всё решает: какой результат на этой позиции важнее всего в первые недели?'
 ].join('\n\n');
 // Compare and rank the wording itself: a leading "-" must not hide a keyword list.
 const bare=(line:string)=>cleanQuote(line);
 const clean=relevant.map(bare);
 const anchors=clean.map((line,index)=>({line,index,hits:matchedSkills.filter(skill=>contains(line,skill)).length}));
 // A result the vacancy does not name by a keyword still beats a duty line:
 // "ускорил сборку на 40%" and "наставник для трёх джунов" say more than
 // "разрабатывал интерфейсы". Never quote a dated employer header.
 const supportive=evidence
  .map(line=>bare(line.trim()))
  .filter(line=>line.length>=12&&line.length<=300&&!inventory.test(line)&&!header.test(line)&&impact.test(line)&&!clean.includes(line));
 const candidates=[...anchors,...supportive.map((line,index)=>({line,index:1000+index,hits:0}))].filter(({line})=>!inventory.test(line)&&!header.test(line));
 const pool=candidates;
 // Prefer a concise, explicitly relevant quotation over a generic introduction.
 // Overlong passages remain intact; do not crop away team attribution or qualifiers.
 const concise=pool.filter(({line})=>line.length<=240);
 const closing='Предлагаю сделать созвон на 20 минут: покажу, как этот опыт ложится на ваши задачи, и отвечу на вопросы по резюме. И сразу встречный вопрос: какой результат вы ждёте от этой роли в первые недели?';
 const compose=(lead:string,rest:readonly string[],skills:string)=>[
  'Здравствуйте!',
  quote(lead),
  `Откликаюсь ${target}.`,
  rest.length?`Ещё из моего опыта:\n${rest.map(line=>`• ${quote(line)}`).join('\n')}`:'',
  skills?`Совпадает с требованиями вакансии: ${skills}.`:'',
  closing
 ].filter(Boolean).join('\n\n');
 const [lead]=(concise.length?concise:pool)
  .sort((a,b)=>score(b.line,b.hits)-score(a.line,a.hits)||a.index-b.index)
  .filter(({line})=>compose(line,[],'').length<900);
 if(!lead)return fallback;
 const seen=new Set([lead.line]);
 const rest=pool
  .filter(({line})=>!seen.has(line))
  .sort((a,b)=>score(b.line,b.hits)-score(a.line,a.hits)||a.index-b.index)
  .filter(({line})=>{if(seen.has(line))return false;seen.add(line);return true;})
  .slice(0,2)
  .map(({line})=>line);
 // Remove optional blocks whole: never truncate a quotation or its qualifiers.
 let skills=matchedSkills.slice(0,5).join(', ');
 while(compose(lead.line,rest,skills).length>=900){
  if(rest.length){rest.pop();continue;}
  skills='';
 }
 return compose(lead.line,rest,skills);
}

export function adaptResume(resume:string,vacancy:Vacancy){
 const lines=[...eligibleEvidence(resume)];
 const candidates=[...new Map([...vacancy.skills,...catalog.filter(skill=>contains(vacancy.text,skill))].map(skill=>[normalize(skill),skill.trim()])).values()];
 const matchedSkills=candidates.filter(skill=>lines.some(line=>contains(line,skill)));
 const missingSkills=candidates.filter(skill=>!matchedSkills.includes(skill));
 const relevant=lines.map(line=>line.trim()).filter(line=>line.length>=12&&line.length<=500&&matchedSkills.some(skill=>contains(line,skill)));
 const unique=[...new Set(relevant)].slice(0,5);
 // The only new qualification statements are exact positive quotations from the source.
 // The job title is an application target, never a claim about past employment.
 // Keep source context and ordering intact, without quoting its lines twice.
 // Selected evidence belongs in the cover letter, not a duplicate resume block.
 const body=prioritizeEvidence(resume.trim(),unique);
 // The heading after adaptation is the vacancy name itself — never the
 // candidate's previous self-title and never a paraphrase of it.
 const title=vacancyTitle(vacancy.title);
 const sections=[title,body.text].filter(Boolean);
 const coverLetter=composeCoverLetter(title,unique,matchedSkills,lines);
 return {adaptationNote:evidenceNote(body.reorderedGroups),title,text:sections.join('\n\n'),coverLetter,mode:'automatic' as const,matchedSkills,missingSkills};
}
