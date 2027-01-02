import {eligibleEvidence} from './eligible-evidence';
import {prioritizeEvidence} from './evidence';
import {rewriteProse} from './resume-prose';

const experience = /^(?:(?:профессиональный )?опыт(?: работы)?|трудовая деятельность|work experience)(?:\s*[:—–-].*)?$/iu;
const achievement = /^(?:увеличил|снизил|сократил|ускорил|повысил|привл[её]кл?|сэкономил|добил(?:ся|ась)|внедрил|автоматизировал|запустил|разработал|открыл|создал|оптимизировал|перевыполнил|выполнил|обеспечил|вывел|реализовал|наладил|улучшил|организовал)а?\s/iu;
const metric = /\d[ \d.,]{0,20}(?:%|₽|руб|млн|тыс|раз|клиент|сотрудник|челове|филиал|офис|проект|заказ|дн|день|месяц|недел|час|минут|секунд|балл)|с \d[\d .,]{0,20} до \d/iu;
const stock = /(?:^|[\s,•])(?:коммуникабельн(?:ый|ая|ость)|стрессоустойчив(?:ый|ая|ость)|ответственн(?:ый|ая|ость)|целеустремл[её]нн(?:ый|ая|ость)|быстро обучаюсь|умею работать в команде|ориентирован[а]? на результат|легко обучаюсь)(?=[,.!;\s]|$)/iu;
const duty = /^(?:управлял|руководил|отвечал за|готовил|работал с|составлял|проводил|в[её]л|курировал|контролировал|занимался|занималась|управление|подготовка|организация|ведение|контроль|анализ|участвовал)а?\s/iu;
const listMarker = /^[-–—*•]\s+/u;
const body = (line: string) => line.trim().replace(listMarker,'');
const section = /^(?:о себе|профиль|кратко обо мне|профессиональный профиль|ключевые результаты|краткое описание|summary)(?:$|\s*[:—–-])/iu;
const skills = /^(?:ключевые |профессиональные |технические )?(?:навыки|компетенции|skills)(?:$|[\s:])/iu;

function formatSections(text: string, changes: string[]) {
  const rows = text.split('\n');
  const eligible = eligibleEvidence(text);
  let separated = false, grouped = false;
  const formatted = rows.map((row, i) => {
    const heading = row.match(/^(?:ключевые |профессиональные |технические )?(?:навыки|компетенции|skills)\s*:\s*/iu)?.[0];
    if (heading || (i > 0 && skills.test(body(rows[i-1])))) {
      const entries = row.slice(heading?.length ?? 0).split(/;\s*/u).map(item => item.trim()).filter(Boolean);
      if (entries.length >= 5 && entries.every(item => item.length <= 90)) {
        grouped = true;
        const lines: string[] = [];
        for (let k = 0; k < entries.length; k += 3) lines.push('• ' + entries.slice(k, k + 3).join('; '));
        return (heading ? heading.trim() + '\n' : '') + lines.join('\n');
      }
    }
    // Keep an explicit results block under its original position. Split only
    // at a labelled boundary or a new independent first-person action.
    const match = /(?:^|(?<=[.!?])\s+)(?:основные |ключевые )?достижения\s*:\s*(?=\S)/iu.exec(row);
    if (!match || !eligible.has(row.trim())) return row;
    separated = true;
    const opening = row.slice(0, match.index);
    const rest = row.slice(match.index + match[0].length);
    const lines = rest.split(/[,;]\s+(?=(?:вывел|внедрил|выстроил|организовал|сформировал|увеличил|запустил|открыл|сократил|снизил|повысил|привл[её]кл?)а?\s)/iu);
    return [opening, match[0].trim(), ...lines.map(line => '• ' + line.replace(/^[а-яё]/u, c => c.toUpperCase()))]
      .filter(Boolean).join('\n');
  });
  if (separated) changes.push('Отделили достижения от описания обязанностей.');
  if (grouped) changes.push('Разбили длинный перечень навыков на короткие строки.');
  return formatted.join('\n');
}

export function improveResume(source: string) {
  const changes: string[] = [];
  const original = source.replace(/\r\n?/g, '\n').trim();
  // Word's legacy Symbol and Courier list markers survive some TXT exports.
  // Only treat a latin "o" as a sub-bullet in a Word list, never in names,
  // addresses or arbitrary mixed-script text.
  const wordList = /^\s*\uf0b7/mu.test(original);
  const cleaned = original.split('\n').map(row => row.trimEnd()
    .replace(/^[\t ]*[\uf0b7▪●◦•]$/u, '')
    .replace(/^\uf0b7(?=(?:Навыки|Знание языков|Обо мне|Образование|Высшее|Ключевые навыки)$)/u, '')
    .replace(/^o(?=Банк$|[А-ЯЁ][а-яё]+\s+[—–-]\s+(?:Родной|[ABC][12](?:\s|$)))/u, wordList ? '• ' : 'o')
    .replace(/^([\t ]*)[\uf0b7▪●◦][ \t]*/u, '$1• ')
    .replace(/\uf0b7[ \t]*/gu, '\n• ')).join('\n').replace(/\n{3,}/g, '\n\n');
  if (cleaned !== original) changes.push('Выровняли маркеры и интервалы между абзацами.');
  const formatted = formatSections(cleaned, changes);
  const editable = eligibleEvidence(formatted);
  const concise = rewriteProse(formatted).split('\n').map(line => !editable.has(line.trim()) ? line : line
    .replace(/^(\s*(?:• |- )?)Осуществлял(а?) контроль за /iu, '$1Следил$2 за ')
    .replace(/^(\s*(?:• |- )?)Осуществлял(а?) подготовку отч[её]тов(?=\s|[.,;]|$)/iu, '$1Готовил$2 отчёты')
  ).join('\n');
  if (concise !== formatted) changes.push('Упростили формулировки и оформление текста.');

  // Use only whole eligible lines. A date, a phone number or a revenue target
  // on its own is not an achievement. Never infer a cause or an amount.
  const results = [...eligibleEvidence(concise)].filter(line => {
    const phrase = body(line);
    return phrase.length >= 16 && phrase.length <= 240 && achievement.test(phrase)
      && !/(?:цель|в планах|по плану предстояло|гипотетически|возможно|ожидается|предстоит)\s/iu.test(phrase);
  });
  const measured = results.filter(line => metric.test(line));
  // Some exports put the company and date range in bullets too. Do not
  // reorder such a list, even if it has no blank lines between roles.
  const roleBoundary = /^\s*[-*•]\s+(?:(?:ООО|АО|ПАО|ИП)\s|.*(?:19|20)\d\d\s*[-–—])/imu;
  const ranked = roleBoundary.test(concise) ? {text:concise, reorderedGroups:0} : prioritizeEvidence(concise, measured);
  if (ranked.reorderedGroups) changes.push('Подняли результаты с цифрами в начало списка у того же работодателя.');
  const rows = ranked.text.split('\n');
  const start = rows.findIndex(line => experience.test(line.trim()));
  const inHistory = new Set(rows.slice(start + 1).map(body));
  const highlights = [...new Set(measured.map(body))].filter(text => inHistory.has(text)).slice(0, 2);
  if (start > 0 && highlights.length && !rows.some(row => section.test(body(row)))
      && ranked.text.length >= 600 && !highlights.some(text => rows.slice(0,start).join('\n').includes(text))) {
    rows.splice(start, 0, 'Ключевые результаты', ...highlights.map(text => '• ' + text), '');
    changes.push('Вынесли результаты с цифрами в начало. В опыте работы сохранили их контекст.');
  }
  const text = rows.join('\n').trim();
  if (text.length < 20 || text.length > 100000) return {text: original, changes: []};
  return {text, changes};
}

export type Tip = {title: string; advice: string; line?: string};

export function resumeTips(text: string): Tip[] {
  const tips: Tip[] = [];
  const rows = text.split('\n').map(line => line.trim()).filter(Boolean);
  if (!rows.length) return [];
  const eligible = eligibleEvidence(text);
  const facts = rows.filter(row => eligible.has(row));
  const history = rows.findIndex(line => experience.test(line));
  const first = rows.slice(0, history < 0 ? 8 : Math.min(history, 8)).join('\n');
  if (!/(?:желаемая должность|должность|профессия|позиция)\s*:?\s*\S|(?:директор|руководител|менеджер|разработчик|инженер|специалист|консультант|дизайнер|аналитик|юрист|бухгалтер|экономист|контролл?[её]р|казначей|начальник|врач|маркетолог|продавец|администратор|водитель|редактор|программист|координатор|мастер|developer|engineer|manager|designer)/iu.test(first)) {
    tips.push({title:'Уточните должность', advice:'Проверьте, указана ли в начале одна конкретная роль. Можно добавить специализацию, например «Аналитик кредитных рисков».'});
  }
  if (!/\S@[^\s@]{1,253}\.\S|(?:\+?\d[() \t-]*){10,15}|(?:t\.me\/|telegram\s*:|@[a-z\d_]{5,})/iu.test(text)) {
    tips.push({title:'Проверьте контакты', advice:'Добавьте рабочий способ связи в начало резюме, чтобы рекрутер мог сразу с вами связаться.'});
  }
  const task = facts.find(row => duty.test(body(row)) && !metric.test(row));
  const unmeasured = facts.find(row => achievement.test(body(row)) && !metric.test(row));
  if (task || unmeasured || !facts.some(row => achievement.test(body(row)))) {
    const line = unmeasured ?? task;
    const question = /продаж|клиент|переговор/iu.test(line ?? '') ? 'Сколько клиентов удалось привлечь или удержать? За какой срок?'
      : /финанс|бюджет|плат[её]ж|расход|затрат/iu.test(line ?? '') ? 'Как изменились расходы, точность прогноза или сроки платежей?'
      : /команд|персонал|сотрудник/iu.test(line ?? '') ? 'Сколько человек было в команде и чего она добилась под вашим руководством?'
      : 'Что изменилось благодаря вашей работе? Укажите срок, масштаб или пользу для клиента.';
    tips.push({title:line ? 'Покажите эффект работы' : 'Добавьте пример результата', line,
      advice:question + ' Если точных чисел нет, опишите конкретное изменение словами.'});
  }
  const greeting = rows.find(row => /^(?:здравствуйте|добрый день|доброе утро|уважаемый работодатель)(?:[,!.\s]|$)/iu.test(body(row)));
  if (greeting) tips.push({title:'Сразу представьте свой опыт', line:greeting, advice:'Оставьте приветствие для письма. Начните резюме со специализации и одного примера, который показывает вашу пользу для компании.'});
  const cliche = facts.find(row => stock.test(row) && !/ответственность за/iu.test(row));
  if (cliche) tips.push({title:'Замените общее качество примером', line:cliche, advice:'Вспомните ситуацию, когда это качество помогло решить задачу. Опишите ваше действие и результат.'});
  const dense = facts.find(row => row.length > 320);
  if (dense) tips.push({title:'Разделите длинный абзац', line:dense, advice:'Оставьте одну задачу или результат в каждом пункте. Начните с самого важного.'});
  if (!rows.some(row => skills.test(body(row)))) {
    tips.push({title:'Соберите навыки в отдельный раздел', advice:'Перечислите инструменты и методы, с которыми работали. Для ключевых навыков приведите пример в опыте.'});
  }
  const dates = rows.filter(row => /(?:19|20)\d\d\s*[-–—]\s*(?:\D{0,12}(?:19|20)\d\d|настоящее время|по н[.\s]в)/iu.test(row));
  const year = (row: string) => Number(row.match(/(?:19|20)\d\d/u)?.[0]);
  const later = dates.find((row,i) => i > 0 && year(row) > year(dates[i-1]));
  if (later) tips.push({title:'Проверьте порядок дат', line:later, advice:'Начните с последнего места работы. Переносите даты вместе с компанией, должностью и достижениями.'});
  return tips;
}
