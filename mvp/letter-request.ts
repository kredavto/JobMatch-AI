import {eligibleEvidence} from './eligible-evidence';
import {matches,blocked} from './employer-answers';
import {rankEvidence} from './minilm';

// Some employers put the question in the description rather than a separate field.
export async function letterRequest(source:string,description:string,signal:AbortSignal,rank=rankEvidence){
  const instruction=description.replace(/\s+/gu,' ').match(/в сопроводительном письме (?:напишите|расскажите|укажите) (?:про |о |об )?(?:свой |своём |ваш )?(опыт(?:е)? [^.!?]{2,130})(?=[.!?]|$)/iu);
  if(!instruction)return;
  const question=instruction[1].replace(/^опыте /iu,'опыт ');
  const evidence=[...eligibleEvidence(source)].filter(line=>!/(?:^|\s)не\s|никогда|планирую|хочу |готов |@|https?:/iu.test(line)).flatMap(line=>
    line.split(/[;\n]|,\s+(?=организовал|сформировал|выстроил|организация|сопровождение|контроль|развитие|привлечение|открытие)/iu)
    .map(s=>s.replace(/^.*обязанност[^:]*:\s*/iu,'').replace(/^[-•\s]+/u,'').trim())
  ).filter(s=>s.length>15&&s.length<200&&/привлечени|продавал|организовал|руководил|выполнил|внедрил|увеличил/iu.test(s));
  const target=question.replace(/^опыт продаж(?:и)? /iu,'опыт ');
  // For sales of a product, require both the named product and commercial activity.
  const sales=target!==question;
  const facts=[...new Set(evidence.filter(f=>!blocked.test(f)&&!/[?@]|\d{7,}/u.test(f)&&
    (!sales||/привлечени|продавал|продаж/iu.test(f))&&matches(target,f)))].slice(0,8);
  if(!facts.length||blocked.test(question)||/сколько|стаж|\d/iu.test(question))return {question,answer:''};
  const index=await rank(question,facts,signal);
  signal.throwIfAborted();
  const engine=index===undefined?'Поиск по тексту':'MiniLM · фактов для сравнения '+facts.length;
  const selected=index===undefined?facts.find(f=>matches(question,f)):facts[index];
  if(!selected)return {question,answer:'',engine};
  const fact=selected.replace(/клиентов юр/giu,'юр').replace(/юр\.\s*лиц/giu,'юридических лиц').replace(/[.,;]+$/,'');
  const answer=/^привлечение/iu.test(fact)?'В мои обязанности входило '+fact:fact[0].toUpperCase()+fact.slice(1);
  return {question,answer:answer+'.',engine};
}
