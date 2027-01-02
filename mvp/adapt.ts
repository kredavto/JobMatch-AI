import {openingVerbs} from './resume-prose';
import {eligibleEvidence} from './eligible-evidence';
import {prioritizeEvidence,evidenceNote} from './evidence';
import type {Vacancy} from './contracts';
import {requirements,vacancyRelevance} from './vacancy-relevance';
import {coverLetterSkills} from './letter-skills';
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
const figure=/(?:^|\s)\d+(?![\p{L}\d])|₽/iu;
const achievement=/[.!?]\s+достижения?\s*:\s*/iu;
function passages(raw:string){
 const line=cleanQuote(raw);
 if(line.length<=500)return line.split(openingVerbs);
 // Only a labelled achievement within an already eligible paragraph.
 const marker=achievement.exec(line);
 if(!marker)return [];
 const section=line.slice(marker.index+marker[0].length);
 const first=section.match(/^.+?[.!?](?=\s+[А-ЯЁA-Z]|$)/u)?.[0];
 return first?[first]:[];
}
const impact=/окупаемост|вывел|лидирующ|сократ|ускор|увелич|сниз|вырос|внедр|запуст|эконом|обуч|поднял|перевёл|перевел|собрал|автоматиз|оптимиз|заменил|повысил|наставн|ментор|обучил|вырастил|руководил|лидировал|подготов|достиг|привл[её]к|привлек|создал/iu;
/** A dated employer header is a placeholder, not a claim: "2021 — 2024, Яндекс". */
const header=/^\s*(?:\d{4}\b|[а-я]{3,8}\.?\s*\d{4}\b)/iu;
// CV bullets often describe a concrete task with a verbal noun and its object.
const responsibility=/(?:^|[\s(])(?:ведение|составление|формирование|проведение|организация|разработка|руководство|управление|внедрение|прогнозирование|планирование|анализ|контроль)\s+\p{L}{3,}/iu;

function experienceParagraph(line:string){
 const expressive=/[!?…]$|\.{2,}$/u.test(line);
 return expressive ? `Из моего опыта: «${line}»` : `Из моего опыта: «${line.replace(/\.$/u,'')}».`;
}

/** Rank complete source passages and keep team attribution and qualifiers intact. */
export function rankResumeFacts(evidence:readonly string[],matchedSkills:readonly string[],vacancy:Vacancy){
 const relevance=vacancyRelevance(vacancy);
 // Rank the quotation itself, never the surrounding job description.
 return evidence.flatMap(passages)
  .filter(line=>line.length>=12&&line.length<=500&&!inventory.test(line)&&!header.test(line))
  .map(line=>{
   const hits=matchedSkills.filter(skill=>contains(line,skill)).length;
   const fit=Math.max(Math.min(hits,4)*3,relevance(line));
   if(/(?:^|\s)1[сc](?=[:\s.,]|$)/iu.test(line)&&!/(?:^|\s)1[сc](?=[:\s.,]|$)/iu.test([vacancy.title,...vacancy.skills,requirements(vacancy.text)].join(' ')))return {line,fit:0,impact:false,measured:false};
   const action=/^в[её]л[аи]?\s|(?:^|\s)[а-яё]{3,}(?:л[аи]?|ю|ем|ит|ет|ут|ют)(?=\s|[,.])/iu.test(line);
   if (!action && !responsibility.test(line) && !impact.test(line) && !figure.test(line)) return {line,fit:0,impact:false,measured:false};
   return {line,fit,impact:impact.test(line),measured:figure.test(line)};
  })
  .filter(candidate=>candidate.fit>0)
  // A measured outcome can bridge at most one title or skill term.
  .sort((a,b)=>(b.fit + (b.impact && b.measured ? 3 : 0)) - (a.fit + (a.impact && a.measured ? 3 : 0))
   ||Number(b.impact)-Number(a.impact));
}

function buildLocalCoverLetter(title:string,lead:string|undefined,vacancySkills:readonly string[]){
 const opening=['Здравствуйте!',`Откликаюсь на вакансию «${title}».`];
 const closing='Предлагаю созвониться и обсудить мой опыт и задачи позиции на собеседовании. Готов ответить на ваши вопросы и подробно рассказать о моих сильных сторонах, которые помогут мне успешно решить все задачи, поставленные перед данной вакансией. Спасибо за внимание!';
 const skills=coverLetterSkills(vacancySkills);
 for(let index=skills.length-1;index>0;index--){
  const other=Math.floor(Math.random()*(index+1));
  [skills[index],skills[other]]=[skills[other],skills[index]];
 }
 return [
  ...opening,lead?experienceParagraph(lead):'',
  skills.length?`Обладаю навыками: ${skills.join(', ')}.`:'',
  closing
 ].filter(Boolean).join('\n\n');
}

export function adaptResume(resume:string,vacancy:Vacancy){
 const lines=[...eligibleEvidence(resume)];
 const candidates=[...new Map([...vacancy.skills,...catalog.filter(skill=>contains(requirements(vacancy.text),skill))].map(skill=>[normalize(skill),skill.trim()])).values()];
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
 const coverLetter=buildLocalCoverLetter(title,rankResumeFacts(lines,matchedSkills,vacancy)[0]?.line,vacancy.skills);
 return {adaptationNote:evidenceNote(body.reorderedGroups),title,text:sections.join('\n\n'),coverLetter,mode:'automatic' as const,matchedSkills,missingSkills};
}
