import {eligibleEvidence} from './eligible-evidence';

export const openingVerbs = /(?<=[.!?])\s+(?=(?:В[её]л|Вела|Проводил|Привл[её]кл?|Принимал|Увеличил|Сократил|Внедрил|Разработал|Запустил|Повысил|Снизил|Автоматизировал|Сформировал|Занимал(?:ся|ась)|Осуществлял|Отвечал|Работал|Управлял|Организовал|Консультировал)[аи]?\s)/u;

function tighten(sentence: string) {
  return sentence
    .replace(/^Осуществлял(а?) проведение (презентаций|переговоров|встреч|мероприятий|тренингов|семинаров)(?=[.,;]|$)/iu,
      (_, ending, noun: string) => 'Проводил' + ending + ' ' + ({
        презентаций: 'презентации', переговоров: 'переговоры', встреч: 'встречи',
        мероприятий: 'мероприятия', тренингов: 'тренинги', семинаров: 'семинары',
      } as Record<string, string>)[noun.toLowerCase()])
    .replace(/^Осуществлял(а?)\s+работу с /iu, 'Работал$1 с ')
    .replace(/^Осуществлял(а?)\s+управление /iu, 'Управлял$1 ')
    .replace(/^Принимал(а?) участие в /iu, 'Участвовал$1 в ')
    .replace(/^В мои (?:должностные |основные )?обязанности входил[ои]?\s*:?\s+/iu, 'Зона ответственности — ')
    .replace(/^В рамках (?:своей )?(?:профессиональной |трудовой )?деятельности (я )?/iu, '')
    .replace(/^В процессе работы (?:я )?/iu, '')
    .replace(/^На постоянной основе /iu, 'Регулярно ')
    .replace(/^Я (?=[а-яё])/u, '')
    .replace(/^[а-яё]/u, c => c.toUpperCase());
}

export function rewriteProse(body: string) {
  const eligible = eligibleEvidence(body);
  return body.split(/\r?\n/u).map(row => {
    if (!eligible.has(row.trim())) return row;
    const prefix = row.match(/^\s*(?:[-*•–—]\s+)?/u)?.[0] ?? '';
    const text = row.slice(prefix.length);
    if (/^(?:Должностные обязанности|Основные обязанности|Функциональные обязанности)\s*:?$/iu.test(text)) return 'Задачи';
    if (/^Резюме обновлено \d+ /iu.test(text)) return '';
    // HH exports often use noun phrases separated by semicolons.
    const tasks = text.split(/;\s+(?=(?:ведение|управление|работа с|проведение|разработка|организация|анализ|подготовка|привлечение|сопровождение|контроль|подбор|формирование)\s)/iu);
    if (tasks.length > 1) return tasks.map(task => '• ' + tighten(task)).join('\n');
    const parts = text.split(openingVerbs);
    if (parts.length === 1 && !/^(?:Я |В процессе работы |На постоянной основе |В рамках |В мои |Осуществлял|Занимал|Принимал)/iu.test(text)) return row;
    return parts.map(part => (parts.length > 1 ? '• ' : prefix) + tighten(part)).join('\n');
  }).join('\n');
}
