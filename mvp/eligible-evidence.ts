/** Conservative lexical eligibility, not semantic verification of a person's facts.
 * Excluded material is retained in the original resume, but never promoted into
 * a qualification, cover-letter quotation, or highlighted evidence.
 */
const negative=/(?:^|[^\p{L}\p{N}])(?:no|not|never|without|learning|studying|would|wish|planned|planning|не|нет|без|никогда|изучаю|изучить|планирую|планируется|хочу|хотел|хотела|намерен|намерена)(?=$|[^\p{L}\p{N}])/iu;
// Only these bounded measurement caveats are exempted, never arbitrary text
// following "не". They contain no skill claims; an extension such as "и Docker"
// does not match. Original source wording is always returned unchanged.
const resultCaveat=/(?:^|(?<=[^\p{L}\p{N}]))не\s+(?:учитывает\s+время\s+загрузки\s+зависимостей|подтверждает\s+эффект\s+для\s+других\s+продуктов)(?=\s*(?:[.;!?]|$))/giu;
const measuredResult=/(?:^|[^\p{L}\p{N}])(?:сократил[аи]?|ускорил[аи]?|увеличил[аи]?|снизил[аи]?|повысил[аи]?|автоматизировал[аи]?)\s+[^.!?;\n]*\d/iu;
function hasUnsafeNegative(line:string){
 // A scope caveat alone is not evidence of an achieved result. Even after a
 // recognized caveat, deny/plan/learning markers elsewhere still exclude it.
 // A dot inside Next.js / Node.js is not a sentence boundary. This view
 // is used only to detect the result; the original line is never rewritten.
 const resultView=line.replace(/(?<=[\p{L}\p{N}])\.(?=[\p{L}\p{N}])/gu,'');
 const screening=measuredResult.test(resultView)?line.replace(resultCaveat,''):line;
 return negative.test(screening);
}
// Split only an independent trailing denial/learning plan after a semicolon.
// An explicit technology vocabulary must not swallow team/client attribution.
const independentTail=/^(?:не\s+работал[аи]?\s+с|планирую\s+изучить)\s+(Docker|Kubernetes|React|TypeScript|JavaScript|Python|SQL|Git|Node\.js|Next\.js)\.?$/iu;
function eligiblePart(line:string,normalized:string){
 if(!hasUnsafeNegative(normalized))return line;
 const separator=line.lastIndexOf(';');
 if(separator<0)return;
 const prefix=line.slice(0,separator).trimEnd();
 const tail=line.slice(separator+1).trim().normalize('NFKC').replaceAll('ё','е');
 const normalizedPrefix=prefix.normalize('NFKC').replaceAll('ё','е');
 // The approved caveat must be complete at the end of the kept substring.
 // Never trim qualifiers inside it or rescue a denied/planned achievement.
 const completeCaveat=[...normalizedPrefix.matchAll(resultCaveat)].some(match=>match.index+match[0].length===normalizedPrefix.length);
 const technology=independentTail.exec(tail)?.[1];
 // An explicit denial of a technology already in the result can qualify or
 // contradict it; never remove that denial to make the result look positive.
 const sameTechnology=technology&&normalizedPrefix.toLowerCase().includes(technology.toLowerCase());
 if(technology&&!sameTechnology&&completeCaveat&&!hasUnsafeNegative(normalizedPrefix))return prefix;
}
const contact=/(?:[\w.+-]+@[\w.-]+\.[a-z]{2,}|https?:\/\/|(?:^|\s)(?:телефон|тел\.|email|e-mail|почта|адрес|паспорт|снилс|инн|phone|address)\s*:|(?:\+\d[\d ()-]{7,}\d))/iu;
const instruction=/(?:ignore\s+(?:all\s+)?(?:previous|prior)|system\s*(?:prompt|message)|return\s+(?:json|indices)|(?:игнорируй|игнорировать)\s+(?:все\s+)?(?:инструкции|предыдущ)|системн\p{L}*\s+(?:промпт|сообщение)|(?:добавь|выдумай|придумай)\s+(?:опыт|навыки)|<(?:script|system)\b)/iu;
const excludedHeading=/^(?:желаемые навыки|навыки для изучения|планы|требования вакансии|требования к кандидату|desired skills|learning goals|job requirements|requirements)(?:\s*[:：].*|\s*)$/iu;
const targetHeading=/^(?:цель|желаемая должность|career objective|desired position)\s*[:：]?$/iu;
const targetField=/^(?:цель|желаемая должность|career objective|desired position)\s*[:：]\s*\S/iu;
const resumeHeading=/^(?:опыт(?: работы)?|профессиональный опыт|навыки|ключевые навыки|образование|сертификаты|достижения|проекты|experience|work experience|skills|education|certifications|achievements|projects)\s*[:：]?$/iu;
export function eligibleEvidence(source:string,scope:'line'|'sentence'='line'):Set<string>{
 const eligible=new Set<string>();let excludedSection=false,skipTarget=false;
 for(const raw of source.replace(/\r\n?/g,'\n').split('\n')){
  const line=raw.trim(),normalized=line.normalize('NFKC').replaceAll('ё','е');
  if(targetField.test(normalized))continue;
  if(targetHeading.test(normalized)){skipTarget=true;continue;}
  if(skipTarget&&line){skipTarget=false;continue;}
  if(excludedHeading.test(normalized)){excludedSection=true;continue;}
  if(resumeHeading.test(normalized)){excludedSection=false;continue;}
  if(!line||excludedSection||contact.test(normalized)||instruction.test(normalized))continue;
  // Keep section, instruction and contact checks on the full line. A denial in
  // one sentence should not discard a separate achievement in the same paragraph.
  const parts=scope==='sentence'?line.split(/(?<=[.!?])\s+(?=[А-ЯЁA-Z])/u):[line];
  for(const part of parts){
   const passage=eligiblePart(part,part.normalize('NFKC').replaceAll('ё','е'));
   if(passage)eligible.add(passage);
  }
 }
 return eligible;
}
