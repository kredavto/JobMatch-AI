import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';
import {httpsVacancyUrl, pastedVacancy, pastedVacancyLink, scheduleAdaptation, scheduleVacancy} from '../mvp/link-file-flow';

const vacancy = {
  title: 'Инженер данных', company: 'Пример', url: 'https://hh.ru/vacancy/12345678',
  text: 'Работа с SQL, Excel и Kubernetes.', skills: ['SQL', 'Excel', 'Kubernetes'],
};

function vacancyCallbacks() {
  return {loading: vi.fn(), loaded: vi.fn(), failed: vi.fn()};
}

describe('ссылка → файл → готово', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('проверяет HTTPS и загружает вакансию ровно один раз после 600 мс', async () => {
    const fetch = vi.fn(async () => Response.json(vacancy));
    vi.stubGlobal('fetch', fetch);
    const callbacks = vacancyCallbacks();
    expect(httpsVacancyUrl('http://hh.ru/vacancy/12345678')).toBe('');
    expect(httpsVacancyUrl(' ' + vacancy.url + ' ')).toBe(vacancy.url);
    scheduleVacancy(vacancy.url, callbacks);
    await vi.advanceTimersByTimeAsync(599);
    expect(fetch).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(callbacks.loading).toHaveBeenCalledOnce();
    expect(callbacks.loaded).toHaveBeenCalledWith(vacancy);
    await vi.advanceTimersByTimeAsync(40_000);
    expect(fetch).toHaveBeenCalledOnce();
  });

  it('нормализует региональные ссылки, параметры отслеживания и знаки из буфера обмена', () => {
    expect(httpsVacancyUrl('\u200bspb.hh.ru/vacancy/139528182?hhtmFrom=vacancy_search_list\u200f'))
      .toBe('https://hh.ru/vacancy/139528182');
    expect(httpsVacancyUrl('https://m.hh.ru/vacancy/139528182/#vacancy')).toBe('https://hh.ru/vacancy/139528182');
  });

  it('убирает подпись мобильного приложения и сохраняет исходный HTTPS-адрес в поле', () => {
    const regional = 'https://spb.hh.ru/vacancy/139528182?hhtmFrom=vacancy_search_list';
    expect(pastedVacancyLink('Вакансия:\n' + regional)).toBe(regional);
    expect(httpsVacancyUrl('ВАКАНСИЯ: ' + regional)).toBe('https://hh.ru/vacancy/139528182');
    expect(pastedVacancyLink('Вакансия: http://spb.hh.ru/vacancy/139528182')).toBe('');
  });

  it('extracts one HH link from shared text without following other domains', () => {
    const link='https://spb.hh.ru/vacancy/139528182?hhtmFrom=share';
    expect(pastedVacancyLink('Директор по работе с клиентами\n'+link+'\nБКС')).toBe(link);
    expect(pastedVacancyLink('Вакансия: '+link+' '+link)).toBe('');
    expect(pastedVacancyLink('Вакансия банка https://hh.ru.evil.test/vacancy/123')).toBe('');
  });

  it('отменяет предыдущий запрос и игнорирует запоздалый ответ', async () => {
    let resolve!: (response: Response) => void;
    const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(() => new Promise<Response>(done => {resolve = done;}));
    vi.stubGlobal('fetch', fetch);
    const callbacks = vacancyCallbacks();
    const cancel = scheduleVacancy(vacancy.url, callbacks);
    await vi.advanceTimersByTimeAsync(600);
    const signal = fetch.mock.calls[0][1].signal;
    cancel();
    expect(signal?.aborted).toBe(true);
    resolve(Response.json(vacancy));
    await vi.runAllTimersAsync();
    expect(callbacks.loaded).not.toHaveBeenCalled();
    expect(callbacks.failed).not.toHaveBeenCalled();
  });

  it('возвращает ошибку для 403 без автоматического повтора', async () => {
    const fetch = vi.fn(async () => new Response(null, {status: 403}));
    vi.stubGlobal('fetch', fetch);
    const callbacks = vacancyCallbacks();
    scheduleVacancy(vacancy.url, callbacks);
    await vi.runAllTimersAsync();
    expect(fetch).toHaveBeenCalledOnce();
    expect(callbacks.failed).toHaveBeenCalledOnce();
  });

  it('извлекает только навыки из текста вакансии на границах слов', () => {
    expect(pastedVacancy('Инженер данных\nЗнания PostgreSQL, JavaScript и Power BI.'))
      .toMatchObject({title: 'Инженер данных', skills: ['JavaScript', 'Power BI', 'PostgreSQL']});
    expect(pastedVacancy('Руководитель проекта\nВедение команды и отчётности.').skills).toEqual([]);
  });

  it('запускает адаптацию локально и отменяет расчёт при замене резюме', async () => {
    const network = vi.fn();
    vi.stubGlobal('fetch', network);
    const callbacks = {ready: vi.fn(), failed: vi.fn()};
    const cancel = scheduleAdaptation('Разрабатывал отчёты в Excel для отдела продаж.', vacancy, callbacks);
    cancel();
    scheduleAdaptation('Подготовил отчёты SQL для отдела продаж.', vacancy, callbacks);
    await vi.runAllTimersAsync();
    expect(callbacks.ready).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({matchedSkills: ['SQL']}));
    expect(callbacks.failed).not.toHaveBeenCalled();
    expect(network).not.toHaveBeenCalled();
  });
});
