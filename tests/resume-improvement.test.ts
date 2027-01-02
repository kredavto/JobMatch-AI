import {describe, expect, it} from 'vitest';
import {improveResume, resumeTips} from '../mvp/resume-improvement';

const sample = [
  'Анна Орлова', 'Финансовый контроллер', 'anna@example.org', '', 'Опыт работы',
  '2022 — 2025, Банк',
  '• Осуществляла подготовку отчётов для правления.',
  '• Сократила расходы на 12% за 6 месяцев.', '',
  '2019 — 2022, Завод', 'Принимала участие в планировании бюджета.',
  'Навыки: Excel, SQL'
].join('\n');

describe('Самостоятельное улучшение резюме', () => {
  it('кратко формулирует задачу и поднимает результат только у того же работодателя', () => {
    const long = sample + '\n' + 'Образование и дополнительная подготовка. '.repeat(11);
    const {text, changes} = improveResume(long);
    expect(changes).toHaveLength(3);
    expect(text).toContain('Ключевые результаты\n• Сократила расходы на 12% за 6 месяцев.\n\nОпыт работы');
    expect(text).toContain('2022 — 2025, Банк\n• Сократила расходы на 12% за 6 месяцев.\n• Готовила отчёты для правления.');
    expect(text).toContain('2019 — 2022, Завод\nУчаствовала в планировании бюджета.');
    expect(text).toContain('anna@example.org');
    expect(improveResume(text).text).toBe(text);
    expect(resumeTips(text).map(t => t.title)).not.toContain('Проверьте контакты');
  });

  it('не дублирует результаты короткого резюме и не заменяет авторское вступление', () => {
    expect(improveResume(sample).text.match(/12%/gu)).toHaveLength(1);
    const long = sample + '\nО себе\n' + 'Создаю продукты для банков. '.repeat(20);
    expect(improveResume(long).text.match(/12%/gu)).toHaveLength(1);
  });

  it('разбирает заголовки внутри абзацев и длинный перечень навыков', () => {
    const source = 'Руководитель офиса\nПродажи. Достижения: вывел филиал на окупаемость за 9 месяцев, сформировал команду.\nНавыки: SQL; Excel; CRM; управление; переговоры';
    const {text} = improveResume(source);
    expect(text).toContain('Продажи.\nДостижения:\n• Вывел филиал на окупаемость за 9 месяцев\n• Сформировал команду.');
    expect(text).toContain('Навыки:\n• SQL; Excel; CRM\n• управление; переговоры');
    expect(improveResume(text).text).toBe(text);
  });

  it('не превращает отрицания, планы и требования вакансии в достижения', () => {
    const source = sample.replace('Сократила расходы на 12% за 6 месяцев.',
      'Не сократила расходы на 12%.\nПланирую увеличить выручку на 25%.\nТребования вакансии\nУвеличил прибыль на 48%.');
    const {text} = improveResume(source);
    expect(text).not.toContain('Ключевые результаты');
    expect(text).toContain('Не сократила расходы на 12%');
    expect(text).toContain('Планирую увеличить');
  });

  it('оставляет квалификаторы и границы вложенных списков', () => {
    const source = 'Опыт работы\n• Отвечал за проекты.\n  • Увеличил выручку на 30%.\n  • Работал с партнёрами.';
    expect(improveResume(source).text).toBe(source);
    const plan = 'Планирую освоить SQL.\nНе работал с клиентами.';
    expect(improveResume(plan).text).toBe(plan);
  });

  it('исправляет служебные маркеры и не придумывает показатели', () => {
    const source = 'Руководитель отдела\n\uf0b7Осуществлял контроль за расходами.\nВедение отчётности; анализ бюджета.';
    const {text} = improveResume(source);
    expect(text).toContain('• Следил за расходами.');
    expect(text).toContain('• Ведение отчётности\n• Анализ бюджета.');
    expect(text).not.toMatch(/\d/u);
  });

  it('даёт подсказки с конкретным фрагментом и пересчитывает их после правки', () => {
    const text = 'Сергей Петров\nКоммуникабельный.\nКонтроль затрат компании.';
    const tips = resumeTips(text);
    expect(tips.find(t => t.line === 'Контроль затрат компании.')?.advice).toContain('расходы');
    expect(tips.some(t => t.line === 'Коммуникабельный.')).toBe(true);
    expect(tips.map(t => t.title)).toContain('Проверьте контакты');
    const updated = resumeTips('Сергей Петров\nАналитик\n+7 (900) 000-00-00\nСократил расходы на 12%.\nНавыки: Excel');
    expect(updated).toEqual([]);
  });

  it('предлагает проверить хронологию, не переставляет рабочие места', () => {
    const text = '2018 — 2020, Фабрика\n2020 — 2025, Магазин';
    expect(resumeTips(text).some(t => t.line === '2020 — 2025, Магазин')).toBe(true);
    expect(improveResume(text).text).toBe(text);
  });
});

it('не переносит достижения через даты и работодателей внутри одного списка', () => {
  const text = '• 2019 — 2022, Банк\n• Контроль бюджета\n• 2022 — 2025, Завод\n• Снизил расходы на 15%.';
  expect(improveResume(text).text).toBe(text);
});

it('не делит условное достижение на самостоятельные заявления', () => {
  const text = 'Достижения: не могу утверждать, что внедрил CRM, увеличил продажи на 20% или снизил издержки.';
  expect(improveResume(text).text).toBe(text);
});

it('очищает пустые маркеры Word и сохраняет уровни языков и латинские названия', () => {
  const text = 'Аналитик\r\n\uf0b7\r\noБанк\r\n\uf0b7Знание языков\r\noРусский — Родной\r\noАнглийский — B2 — Средне-продвинутый\r\n\uf0b7Навыки\r\noAuth, oКомпания, o@example.org';
  const improved = improveResume(text).text;
  expect(improved).not.toMatch(/^\s*•\s*$/mu);
  expect(improved).toContain('• Банк\nЗнание языков\n• Русский — Родной\n• Английский — B2 — Средне-продвинутый');
  expect(improved).toContain('Навыки\noAuth, oКомпания, o@example.org');
  expect(improveResume('oБанк\nНазвание организации').text).toBe('oБанк\nНазвание организации');
  expect(improveResume(improved).text).toBe(improved);
});
