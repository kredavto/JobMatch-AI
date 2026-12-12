import {expect, test} from '@playwright/test';

test.use({serviceWorkers: 'block'});

const firstUrl = 'https://hh.ru/vacancy/12345678';
const failedUrl = 'https://hh.ru/vacancy/87654321';

test('adapts automatically, preserves profile on reset, and recovers from a refused vacancy', async ({page}) => {
  await page.setViewportSize({width: 360, height: 800});
  const requests: string[] = [];
  await page.route('**/api/mvp/vacancy', route => {
    const {url} = route.request().postDataJSON();
    requests.push(url);
    return url === failedUrl ? route.fulfill({status: 403, json: {error: 'Forbidden'}})
      : route.fulfill({json: {
        title: 'Инженер данных', company: 'Пример', url,
        text: 'Работа с SQL, Excel и Kubernetes.', skills: ['SQL', 'Excel', 'Kubernetes'],
      }});
  });
  const result = page.getByRole('heading', {name: 'Готово'});
  const vacancy = page.getByRole('textbox', {name: 'Ссылка на вакансию'});
  await page.goto('/');
  await page.clock.install();
  await vacancy.fill(firstUrl);
  await page.clock.runFor(599);
  expect(requests).toEqual([]);
  await page.clock.runFor(1);
  await expect(page.getByText('Загружено · 3 навыка')).toBeVisible();

  const file = page.locator('input[type=file]');
  await file.setInputFiles({name: 'Инженер.txt', mimeType: 'text/plain', buffer: Buffer.from('Разрабатывал отчёты в SQL для отдела продаж.')});
  await expect(result).toBeVisible();
  expect(requests).toEqual([firstUrl]);
  await page.getByRole('tab', {name: 'Адаптированное резюме'}).press('ArrowRight');
  await expect(page.getByRole('tab', {name: 'Письмо'})).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('button', {name: 'Скопировать письмо'})).toBeVisible();
  const paragraphs = (await page.getByRole('tabpanel', {name: 'Письмо'}).innerText()).split('\n\n');
  expect(paragraphs.slice(0,3)).toEqual([
    'Здравствуйте!',
    'Откликаюсь на вакансию «Инженер данных».',
    'Из моего опыта: «Разрабатывал отчёты в SQL для отдела продаж».',
  ]);
  expect(paragraphs[3].replace(/^Навыки, соответствующие требованиям вакансии: /u, '').slice(0,-1).split(', ').sort())
    .toEqual(['Excel', 'Kubernetes', 'SQL']);
  expect(paragraphs[4]).toBe('Предлагаю созвониться и обсудить мой опыт и задачи позиции на собеседовании. Готов ответить на ваши вопросы и подробно рассказать о моих сильных сторонах, которые помогут мне успешно решить все задачи, поставленные перед данной вакансией. Спасибо за внимание!');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);

  await page.getByRole('button', {name: 'Другая вакансия'}).click();
  await expect(result).toHaveCount(0);
  await expect(vacancy).toHaveValue('');
  await expect(page.getByRole('button', {name: 'Инженер.txt', exact: true})).toHaveAttribute('aria-pressed', 'true');

  await vacancy.fill(failedUrl);
  await page.clock.runFor(600);
  await expect(page.getByText('Не удалось прочитать страницу вакансии.')).toBeVisible();
  await expect(vacancy).toBeEditable();
  await expect(page.getByRole('button', {name: /выберите другой файл/i})).toBeEnabled();

  await file.setInputFiles({name: 'Замена.txt', mimeType: 'text/plain', buffer: Buffer.from('Готовила отчётность в PostgreSQL для руководства.')});
  await expect(page.getByRole('button', {name: 'Замена.txt', exact: true})).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', {name: 'Вставить текст'}).click();
  await page.getByRole('textbox', {name: 'Текст вакансии'}).fill('Инженер данных\nТребуется PostgreSQL и JavaScript.');
  await page.getByRole('button', {name: 'Применить текст'}).click();
  await expect(result).toBeVisible();
  await expect(page.locator('.job-skills')).toHaveText('PostgreSQL');
  expect(requests).toEqual([firstUrl, failedUrl]);

  await page.reload();
  await expect(page.getByRole('button', {name: 'Замена.txt', exact: true})).toHaveAttribute('aria-pressed', 'true');
});
