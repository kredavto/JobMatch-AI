import {adaptResume, vacancyTitle} from './adapt';
import {hhVacancyId} from '../lib/hh-vacancy-contract';
import {editResume, type EditedResume} from './resume-editor';
import {responseJson, VacancySchema} from './responses';
import type {Vacancy} from './contracts';

function cleanVacancyLink(value: string) {
  const clean = value.replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u2069\uFEFF]/gu, '')
    .trim().replace(/^вакансия\s*[:：]\s*/iu, '');
  return /^(?:[a-z0-9-]+\.)?hh\.ru\/vacancy\//i.test(clean) ? `https://${clean}` : clean;
}

export function pastedVacancyLink(value: string) {
  const clean = cleanVacancyLink(value);
  // A share sheet can put the job title and employer on separate lines.
  const matches = clean.match(/(?:^|[\s«(:："])https:\/\/(?:[a-z0-9-]+\.)?hh\.ru\/vacancy\/\d{1,15}\/?(?:[?#][^\s»]*)?(?=$|[\s»),."])/giu);
  if (matches && matches.length > 1) return '';
  const link = matches?.[0].replace(/^[\s«(:："]+|[»),.]+$/gu,'') ?? clean;
  return httpsVacancyUrl(link) ? link : '';
}

export function httpsVacancyUrl(value: string) {
  const input = cleanVacancyLink(value);
  try {
    // Regional links and tracking parameters identify the same vacancy.
    if (/^https:\/\/(?:[a-z0-9-]+\.)?hh\.ru\/vacancy\//i.test(input)) {
      return `https://hh.ru/vacancy/${hhVacancyId(input.split(/[?#]/, 1)[0])}`;
    }
    const url = new URL(input);
    return input.length > 12 && input.length <= 2048 && url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
  } catch {
    return '';
  }
}

export function isHHVacancy(url: string) {
  return /(?:^|\.)hh\.ru$/i.test(new URL(url).hostname);
}

export function pastedVacancy(text: string): Vacancy {
  const vacancy = {title: vacancyTitle(text.split(/\r?\n/, 1)[0]), company: '', text, url: '', skills: []};
  // An empty resume makes the engine return its exact vacancy catalog matches as missing.
  return {...vacancy, skills: adaptResume('', vacancy).missingSkills};
}

export function scheduleVacancy(
  url: string,
  callbacks: {loading: () => void; loaded: (value: Vacancy) => void; failed: (status?: number) => void},
) {
  const controller = new AbortController();
  const {signal} = controller;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  const timer = setTimeout(async () => {
    callbacks.loading();
    deadline = setTimeout(() => {
      controller.abort();
      callbacks.failed();
    }, 40_000);
    try {
      const headers: Record<string,string> = {'Content-Type':'application/json'};
      if (isHHVacancy(url)) headers['X-JobMatch-Import']='hh';
      for (let attempt = 0; attempt < 2 && !signal.aborted; attempt++) {
        const response = await fetch('/api/mvp/vacancy', {
          method: 'POST', headers, body: JSON.stringify({url}), signal, cache: 'no-store',
        }).catch(() => null);
        if (signal.aborted) return;
        if (response?.ok) {
          const vacancy = await responseJson(response, VacancySchema);
          if (!signal.aborted) callbacks.loaded(vacancy);
          return;
        }
        const status = response?.status ?? 0;
        if (attempt || ![0, 502, 503, 504].includes(status)) {
          callbacks.failed(status);
          return;
        }
        await new Promise(resolve => setTimeout(resolve, 900));
      }
    } catch {
      if (!signal.aborted) callbacks.failed();
    } finally {
      clearTimeout(deadline);
    }
  }, 600);
  return () => {
    clearTimeout(timer);
    clearTimeout(deadline);
    controller.abort();
  };
}

export function scheduleAdaptation(
  resume: string, vacancy: Vacancy,
  callbacks: {ready: (result: EditedResume) => void; failed: () => void},
) {
  const controller = new AbortController();
  const {signal} = controller;
  const paint = setTimeout(async () => {
    try {
      const result = await editResume(resume, vacancy, signal);
      if (!signal.aborted) callbacks.ready(result);
    } catch {
      if (!signal.aborted) callbacks.failed();
    }
  }, 16);
  return () => {
    clearTimeout(paint);
    controller.abort();
  };
}
