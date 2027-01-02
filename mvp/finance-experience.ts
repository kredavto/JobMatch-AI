// For compound yes/no questions, require evidence of every requested activity.
// A related title, a skill list or a statement about colleagues is insufficient.
type Skill = keyof typeof evidencePatterns;
const evidencePatterns = {
  calendarCreate: /(?:составление|формирование|составлял[аи]?|формировал[аи]?) (?:и (?:ведение|вел[аи]?) )?платежн(?:ого|ый) календар/iu,
  calendarMaintain: /(?:ведение|вел[аи]?) платежн(?:ого|ый) календар/iu,
  budget: /бюджетирование|формировани[ея] бюджетов|формировал[аи]? бюджеты/iu,
  cashBudget: /(?:формировани[ея]|составлени[ея]|формировал[аи]?|составлял[аи]?)[^.;]{0,40}бддс/iu,
  variance: /(?:анализ(?:ировал[аи]?)? план[ -]фактн|план[ -]фактн\p{L}* анализ)/iu,
  clientBank: /работ(?:а|ал[аи]?) (?:в|с) (?:систем\p{L}* )?банк[ -]клиент/iu,
  orders: /(?:формировани[ея]|составлени[ея]|формировал[аи]?|составлял[аи]?) платежн\p{L}* поручени/iu,
  registers: /(?:формировани[ея]|составлени[ея]|формировал[аи]?|составлял[аи]?) (?:платежн\p{L}* поручени\p{L}* и )?реестр/iu,
  forecast: /прогнозирова(?:ние|л[аи]?) денежн\p{L}* поток/iu,
  identify: /выяв(?:ление|лял[аи]?) (?:и предотвращ\p{L}* )?кассов\p{L}* разрыв/iu,
  prevent: /предотвращ(?:ение|ал[аи]?) кассов\p{L}* разрыв/iu,
};

const activities: [RegExp, Skill[]][] = [
  [/^(?:формировать|составлять) и вести платежный календарь$/u,['calendarCreate','calendarMaintain']],
  [/^ведения платежного календаря$/u,['calendarMaintain']],
  [/^бюджетирования$/u,['budget']],
  [/^(?:формирования|составления) бддс$/u,['cashBudget']],
  [/^(?:проведения )?план[ -]фактного анализа$/u,['variance']],
  [/^работать с системами банк[ -]клиент$/u,['clientBank']],
  [/^формировать платежные поручения и реестры$/u,['orders','registers']],
  [/^прогнозирования денежных потоков$/u,['forecast']],
  [/^выявления и предотвращения кассовых разрывов$/u,['identify','prevent']],
];

const norm=(s:string)=>s.toLowerCase().replaceAll('ё','е').replace(/[‐‑–—]/gu,'-').replace(/\s+/gu,' ').trim();
const indirect=/обучени|обучал|курс(?:ы|ах|ов)|стажиров|под руководством|помогал|участие в|знаком с|теоретич|подчиненн|команд[аы]|сотрудник|коллег|контроль за (?:составлением|ведением)/u;

// Match only tenure explicitly attached to a dated hh.ru employment entry.
// Keep the original line order. Never use total career length or a neighbouring job.
const month='(?:январь|февраль|март|апрель|май|июнь|июль|август|сентябрь|октябрь|ноябрь|декабрь)';
const period=new RegExp('^'+month+' [12]\\d{3} *- *(?:'+month+' [12]\\d{3}|настоящее время)(?: (\\d{1,2}) (?:год|года|лет))?(?: \\d+ месяц(?:а|ев)?)?$','u');
function tenure(source:string,facts:string[],domain:string,years:number){
  const valid=new Set(facts.map(norm));
  const lines=source.split(/\r?\n/u).map(norm).filter(Boolean);
  for(let i=0;i<lines.length;i++){
    const date=period.exec(lines[i]);
    if(!date||!date[1]||Number(date[1])<years)continue;
    const role=lines[i+1];
    if(!valid.has(role))continue;
    const finance=/^(?:финансовый директор|директор по финансам|финансовый менеджер)$/u.test(role);
    const treasury=/^(?:руководитель казначейства|начальник казначейства|казначей)$/u.test(role);
    if((domain.includes('финансовом')&&finance)||(domain.includes('казначействе')&&treasury))return lines.slice(i,i+2).join('\n');
  }
}

export function financeExperience(label:string,source:string,facts:string[]){
  const prompt=norm(label).replace(/\?$/u,'');
  const duration=prompt.match(/^(?:есть ли (?:у вас )?|имеете ли вы )(?:практический )?опыт (?:работы )?в (финансовом менеджменте(?: или казначействе)?|казначействе) от ([1-9]\d?) (?:года|лет)$/u);
  if(duration)return tenure(source,facts,duration[1],Number(duration[2]))??null;
  const question=prompt.match(/^(?:есть ли (?:у вас )?(?:практический )?опыт|имеете ли вы опыт|приходилось ли вам(?: самостоятельно)?) (.+)$/u);
  if(!question)return;
  // Only process a fully understood list. Do not ignore an unknown qualifier.
  const parts=question[1].split(/,\s*| и (?=(?:формирования|составления|проведения|план[ -]фактного) )/u);
  const required=parts.map(part=>activities.find(([pattern])=>pattern.test(part))?.[1]);
  if(required.some(r=>!r))return;
  const evidence=new Set<string>();
  for(const key of required.flat()){
    if(!key)return null;
    const fact=facts.find(f=>!indirect.test(norm(f))&&evidencePatterns[key].test(norm(f)));
    if(!fact)return null;
    evidence.add(fact);
  }
  return [...evidence].join('\n');
}
