import {describe, expect, it, vi} from 'vitest';
import {editResume} from '../mvp/resume-editor';

const vacancy = {
  title: 'Инженер данных', company: 'Пример', url: 'https://hh.ru/vacancy/1',
  text: 'SQL и Python для автоматизации отчётности.', skills: ['SQL', 'Python'],
};
const first = 'Сократила время построения SQL-отчётов на 30% вместе с командой.';
const second = 'Увеличила скорость проверок Python на 15% за квартал.';
const source = ['Анна Смирнова', '', '2020–2024 · Компания А', '- ' + first, '- ' + second,
  '- Поддерживала календарь.', '- Проверяла почту.', '- Участвовала в планёрках.',
  '- Архивировала документы.', '- Готовила письма.', '', 'Стрессоустойчивая.'].join('\n');

describe('on-device resume editor', () => {
  it('creates a short sourced opening and shortens a flat list without losing dates or context', async () => {
    const result = await editResume(source, vacancy, new AbortController().signal);
    expect(result.editor).toBe('local');
    expect(result.text.split('\n\n')[1]).toBe('Ключевой результат\n' + first);
    expect(result.text).toContain(second);
    expect(result.text).toContain('2020–2024 · Компания А');
    expect(result.text).not.toMatch(/Готовила письма|Стрессоустойчивая/);
  });

  it('uses the browser model to choose a verified source passage and closes its session', async () => {
    const session = {prompt: vi.fn(async () => '{"index":1,"highlights":[1]}'), destroy: vi.fn()};
    const model = {availability: async () => 'available', create: async () => session};
    const result = await editResume(source, vacancy, new AbortController().signal, model);
    expect(result.editor).toBe('browser-ai');
    expect(result.text.split('\n\n')[1]).toBe('Ключевой результат\n' + second);
    expect(result.text).toContain('- '+second+'\n- '+first);
    expect(session.destroy).toHaveBeenCalledOnce();
  });

  it('falls back when the model tries to choose outside the verified passages', async () => {
    const session = {prompt: async () => '{"index":99,"text":"Увеличила выручку в десять раз"}', destroy: vi.fn()};
    const result = await editResume(source, vacancy, new AbortController().signal, {
      availability: async () => 'available', create: async () => session,
    });
    expect(result.editor).toBe('local');
    expect(result.text).not.toContain('в десять раз');
    expect(session.destroy).toHaveBeenCalledOnce();
  });
});

const banking = {
  ...vacancy, title: 'Директор по работе с ВИП-клиентами',
  skills: ['Поиск и привлечение клиентов', 'Private Banking', 'Развитие продаж'],
  text: 'Привлекать состоятельных клиентов. Формировать инвестиционные портфели.\nМы предлагаем:\nКорпоративные мероприятия, программы ДМС и спортивные клубы.',
};
it('rewrites ordinary prose and selects only the relevant sentence, ignoring perks', async () => {
  const fact = 'Привлекла 20 VIP-клиентов в инвестиционные продукты.';
  const source = 'Анна Смирнова\n2021–2025 Банк\nОрганизовала 80 корпоративных мероприятий. ' + fact +
    '\nОсуществляла управление портфелем. Принимала участие в переговорах.';
  const result = await editResume(source, banking, new AbortController().signal);
  expect(result.coverLetter.split('\n\n')[2]).toBe('Из моего опыта: «' + fact.slice(0,-1) + '».');
  expect(result.text).toContain('• Управляла портфелем');
  expect(result.text).toContain('• Участвовала в переговорах.');
  expect(result.text).toContain('2021–2025 Банк');
  expect(result.text).toContain('Организовала 80 корпоративных мероприятий.');
});
it('omits a lead based only on corporate perks', async () => {
  const result = await editResume('Запустил 10 программ ДМС и спортивные клубы.', banking, new AbortController().signal);
  expect(result.coverLetter).not.toContain('ДМС');
});
it('edits noun lists and removes wordy constructions without a model', async () => {
  const result = await editResume('Ведение переговоров; сопровождение сделок; подбор облигаций.\nОсуществлял проведение презентаций.', banking, new AbortController().signal);
  expect(result.text).toContain('• Ведение переговоров\n• Сопровождение сделок\n• Подбор облигаций.\nПроводил презентации.');
});
