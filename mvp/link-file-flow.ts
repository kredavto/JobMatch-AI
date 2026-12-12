import {adaptResume, vacancyTitle} from './adapt';
import {responseJson, VacancySchema} from './responses';
import type {Vacancy} from './contracts';

export function httpsVacancyUrl(value: string) {
  try {
    const url = new URL(value.trim());
    return value.trim().length > 12 && url.protocol === 'https:' && !url.username && !url.password ? url.href : '';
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
  callbacks: {loading: () => void; loaded: (value: Vacancy) => void; failed: () => void},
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
      const response = await fetch('/api/mvp/vacancy', {
        method: 'POST', headers: {'Content-Type': 'application/json'}, body: JSON.stringify({url}), signal,
      });
      const vacancy = await responseJson(response, VacancySchema);
      if (!signal.aborted) callbacks.loaded(vacancy);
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
  callbacks: {ready: (result: ReturnType<typeof adaptResume>) => void; failed: () => void},
) {
  // Yield a paint with the loading panel before invoking the synchronous local engine.
  let timer: ReturnType<typeof setTimeout>;
  const paint = setTimeout(() => {
    timer = setTimeout(() => {
      try {
        callbacks.ready(adaptResume(resume, vacancy));
      } catch {
        callbacks.failed();
      }
    }, 0);
  }, 16);
  return () => {
    clearTimeout(paint);
    clearTimeout(timer);
  };
}
