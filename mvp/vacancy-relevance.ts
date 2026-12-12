import type {Vacancy} from './contracts';

const generalWords = /^(?:работ|опыт|команд|задач|результат|ответствен|развити|работодател|компани|сотрудник|ваканси|должност|навык|проект|обязанност|требовани|кандидат|предлага|услови|профессионал|клиент|успешн|возможност|работать|участи|желани|знани|умени|обеспеч|выполнен|сопровож|управлен|подготов|использ|взаимодейств|занимать|поддерж|создава|составля|запуск|отвеча|провод|документ|обучен|уровен|сфера|оплат|заработ|answer|work|team|experience|position|responsib|candidate|result|project|requirement|role|skill|develop)/u;

function terms(text: string) {
  const words = text.normalize('NFKC').toLowerCase().replaceAll('ё', 'е').match(/[\p{L}\p{N}]+/gu) ?? [];
  return new Set(words.filter(word => (word.length >= 4 || /^(?:sql|crm|vip|b2b|b2c|seo|smm|api|git|php|aws|dwh|etl)$/u.test(word)) && !/^\d+$/u.test(word) && !generalWords.test(word))
    .map(word => /^[а-я]+$/u.test(word) && word.length >= 7 ? word.slice(0, 6) : word));
}

export function vacancyRelevance(vacancy: Vacancy) {
  const primary = terms([vacancy.title, ...vacancy.skills].join(' '));
  const description = terms(vacancy.text);
  return (line: string) => {
    let strong = 0;
    let contextual = 0;
    for (const word of terms(line)) {
      if (primary.has(word)) strong++;
      else if (description.has(word)) contextual++;
    }
    return strong ? strong * 3 + Math.min(contextual, 2) : contextual >= 2 ? Math.min(contextual, 2) : 0;
  };
}
