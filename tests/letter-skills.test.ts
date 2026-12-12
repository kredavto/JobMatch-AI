import {describe, expect, it} from 'vitest';
import {coverLetterSkills} from '../mvp/letter-skills';

describe('Russian cover letter skill phrases', () => {
  it('uses the genitive of the main nouns and keeps dependent phrases intact', () => {
    expect(coverLetterSkills([
      'Проведение презентаций', 'Управление отношениями с клиентами',
      'Поиск и привлечение клиентов', 'Деловая коммуникация', 'Телефонные переговоры',
    ])).toEqual([
      'проведения презентаций', 'управления отношениями с клиентами',
      'поиска и привлечения клиентов', 'деловой коммуникации', 'ведения телефонных переговоров',
    ]);
  });

  it('excludes industries and products while retaining the related activity', () => {
    expect(coverLetterSkills([
      'Private Banking', 'PRIVATE-BANKING', 'Wealth Management', 'Инвестиционная деятельность',
      'Ценные бумаги', 'Анализ ценных бумаг', 'Excel',
    ])).toEqual(['анализа ценных бумаг', 'работы с Excel']);
  });
});
