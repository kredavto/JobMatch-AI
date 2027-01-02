import type {Vacancy} from './contracts';

const generalWords = /^(?:директор|менеджер|специалист|старший|ведущ|главный|работ|опыт|команд|задач|результат|ответствен|развити|работодател|компани|сотрудник|ваканси|должност|навык|проект|обязанност|требовани|кандидат|предлага|услови|профессионал|клиент|успешн|возможност|работать|участи|желани|знани|умени|обеспеч|выполнен|сопровож|управлен|подготов|использ|взаимодейств|занимать|поддерж|создава|составля|запуск|отвеча|провод|документ|обучен|уровен|сфера|оплат|заработ|answer|work|team|experience|position|responsib|candidate|result|project|requirement|role|skill|develop)/u;

function terms(text: string) {
  const words = text.normalize('NFKC').toLowerCase().replaceAll('ё', 'е').match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.map(word => {
    if (/^(?:вип|vip)$/u.test(word)) return 'vip';
    if (/^привл(?:ек|еч)/u.test(word)) return 'привлечение';
    if (/^продаж|^прода[лт]/u.test(word)) return 'продажи';
    return word;
  }).filter(word => (word.length >= 4 || /^(?:sql|crm|vip|b2b|b2c|seo|smm|api|git|php|aws|dwh|etl)$/u.test(word)) && !/^\d+$/u.test(word) && !generalWords.test(word))
    .map(word => /^[а-я]+$/u.test(word) && word.length >= 7 ? word.slice(0, 6) : word);
}

export function requirements(text: string) {
  let include = true;
  return text.split(/\r?\n/u).filter(row => {
    if (/^\s*(?:мы предлагаем|что (?:мы )?предлагаем|(?:ты |вы )?получ(?:ишь|ите)|условия|бонусы|о компании|benefits|we offer)(?:\s|:|$)/iu.test(row)) include = false;
    if (/^\s*(?:обязанности|задачи|требования|наши ожидания|чем предстоит|что предстоит|responsibilities|requirements)(?:\s|:|$)/iu.test(row)) include = true;
    return include;
  }).join('\n');
}

export function vacancyRelevance(vacancy: Vacancy) {
  const primary = new Set(terms(vacancy.title));
  const skills = vacancy.skills.map(terms).filter(words => words.length)
    .map(words => ({words, phrase: ' ' + words.join(' ') + ' '}));
  const description = new Set(terms(requirements(vacancy.text)));
  return (line: string) => {
    const words = terms(line);
    const phrase = ' ' + words.join(' ') + ' ';
    // A shared stem alone (e.g. кредитование vs кредитные договоры)
    // cannot stand in for the whole skill. Count each term only once.
    const matched = new Set<string>();
    for (const skill of skills) {
      if (phrase.includes(skill.phrase)) {
        for (const word of skill.words) matched.add(word);
      }
    }
    let strong = 0;
    let contextual = 0;
    for (const word of new Set(words)) {
      if (primary.has(word) || matched.has(word)) strong++;
      else if (description.has(word)) contextual++;
    }
    if (!strong && contextual < 2) return 0;
    // Cap vocabulary overlap so a long list cannot crowd out a focused outcome.
    return Math.min(strong, 4) * 3 + 2 * Math.min(contextual, 2);
  };
}
