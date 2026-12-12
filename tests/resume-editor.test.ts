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
