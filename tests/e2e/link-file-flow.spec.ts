import {expect, test} from '@playwright/test';

test.use({serviceWorkers: 'block'});

const firstUrl = 'https://hh.ru/vacancy/12345678';
const failedUrl = 'https://hh.ru/vacancy/87654321';

test('adapts automatically, preserves profile on reset, and recovers from a refused vacancy', async ({page}) => {
  await page.setViewportSize({width: 360, height: 800});
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'clipboard', {value: {
      writeText: async (value: string) => {document.body.dataset.copiedLetter = value;},
    }});
  });
  await page.context().route(firstUrl, route => route.fulfill({body:'HH vacancy fixture'}));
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
  await vacancy.fill(firstUrl);
  await expect(page.getByText('Загружено · 3 навыка')).toBeVisible();

  const file = page.locator('input[type=file]');
  await file.setInputFiles({name: 'Инженер.txt', mimeType: 'text/plain', buffer: Buffer.from('Разрабатывал отчёты в SQL для отдела продаж.')});
  await expect(result).toBeVisible();
  await expect(page.getByRole('link',{name:'Мои резюме на hh.ru'})).toHaveAttribute('href','https://hh.ru/applicant/resumes/');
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
  expect(paragraphs[3].replace(/^Обладаю навыками: /u, '').slice(0,-1).split(', ').sort())
    .toEqual(['работы с Excel', 'работы с Kubernetes', 'работы с SQL']);
  expect(paragraphs[4]).toBe('Предлагаю созвониться и обсудить мой опыт и задачи позиции на собеседовании. Готов ответить на ваши вопросы и подробно рассказать о моих сильных сторонах, которые помогут мне успешно решить все задачи, поставленные перед данной вакансией. Спасибо за внимание!');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  const newTab = page.context().waitForEvent('page');
  await page.getByRole('link',{name:'Скопировать письмо и открыть вакансию'}).click();
  const destination = await newTab;
  await destination.waitForURL(firstUrl);
  await expect(page.locator('body')).toHaveAttribute('data-copied-letter', paragraphs.join('\n\n'));
  await destination.close();

  await page.getByRole('button', {name: 'Другая вакансия'}).click();
  await expect(result).toHaveCount(0);
  await expect(vacancy).toHaveValue('');
  await expect(page.getByRole('button', {name: 'Инженер.txt', exact: true})).toHaveAttribute('aria-pressed', 'true');

  await vacancy.fill(failedUrl);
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

test('desktop clipboard opens an HH regional search link and retries the same vacancy after a failure', async ({page}) => {
  await page.setViewportSize({width: 1440, height: 900});
  const requests: string[] = [];
  await page.route('**/api/mvp/vacancy', route => {
    const {url} = route.request().postDataJSON();
    requests.push(url);
    return requests.length === 1 ? route.fulfill({status: 403, json: {error: 'Временно недоступно'}})
      : route.fulfill({json: {
        title: 'Директор по работе с ВИП-клиентами', company: 'БКС', url,
        text: 'Персональное финансовое планирование и инвестиционные продукты.', skills: ['Инвестиционная деятельность'],
      }});
  });
  await page.goto('/');
  const input = page.getByRole('textbox', {name: 'Ссылка на вакансию'});
  await input.evaluate(element => {
    const data = new DataTransfer();
    data.setData('text/plain', 'Директор по работе с ВИП-клиентами');
    data.setData('text/uri-list', '# Linked vacancy\r\nhttps://spb.hh.ru/vacancy/139528182?hhtmFrom=vacancy_search_list');
    element.dispatchEvent(new ClipboardEvent('paste', {clipboardData: data, bubbles: true, cancelable: true}));
  });
  await expect(page.getByText('Не удалось прочитать страницу вакансии.')).toBeVisible();
  await page.getByRole('button', {name: 'Повторить загрузку'}).click();
  await expect(page.getByText('Директор по работе с ВИП-клиентами', {exact: true})).toBeVisible();
  expect(requests).toEqual(['https://hh.ru/vacancy/139528182', 'https://hh.ru/vacancy/139528182']);
});

test('mobile HH share text pastes a clean regional HTTPS address and imports the vacancy', async ({page}) => {
  await page.setViewportSize({width: 390, height: 844});
  const regional = 'https://spb.hh.ru/vacancy/139528182?hhtmFrom=vacancy_search_list';
  await page.route('**/api/mvp/vacancy', route => {
    expect(route.request().postDataJSON().url).toBe('https://hh.ru/vacancy/139528182');
    return route.fulfill({json: {
      title: 'Директор по работе с ВИП-клиентами', company: 'БКС', url: regional,
      text: 'Персональное финансовое планирование и инвестиционные продукты.', skills: [],
    }});
  });
  await page.goto('/');
  const input = page.getByRole('textbox',{name:'Ссылка на вакансию'});
  await input.evaluate((element,url) => {
    const data = new DataTransfer();
    data.setData('text/plain','Вакансия: '+url);
    element.dispatchEvent(new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true}));
  },regional);
  await expect(input).toHaveValue(regional);
  await expect(page.getByText('Директор по работе с ВИП-клиентами',{exact:true})).toBeVisible();
});

test('keyboard share without paste event shows description after a temporary outage', async ({page}) => {
  await page.setViewportSize({width: 360, height: 800});
  let attempts = 0;
  const text = 'Сопровождение клиентов и проведение презентаций.';
  await page.route('**/api/mvp/vacancy', route => {
    expect(route.request().postDataJSON().url).toBe(firstUrl);
    return ++attempts === 1 ? route.fulfill({status: 502})
      : route.fulfill({json: {title: 'Менеджер', company: '', text, url: firstUrl, skills: []}});
  });
  await page.goto('/');
  const input = page.getByRole('textbox', {name: 'Ссылка на вакансию'});
  await input.fill('Менеджер:Вакансия: ' + firstUrl + '?from=share Компания');
  await expect(page.getByText(text)).toBeVisible();
  expect(attempts).toBe(2);
});

test('improves a pasted resume locally, keeps the original and uses only the approved edit', async ({page}) => {
  await page.setViewportSize({width: 360, height: 800});
  const outgoing: string[] = [];
  page.on('request', request => { if (request.method() === 'POST') outgoing.push(request.url()); });
  await page.goto('/', {waitUntil:'networkidle'});
  const button = (name:string) => page.getByRole('button', {name, exact:true});
  await button('Улучшить резюме').click();
  await expect(page.getByLabel('Ссылка на вакансию')).toHaveCount(0);
  await button('Вставить текст резюме').click();
  const source = 'Ирина Волкова\nАналитик\nКоммуникабельная.\nПринимала участие в планировании бюджета.';
  await page.getByLabel('Исходный текст резюме').fill(source);
  await button('Проверить текст').click();
  const editor = page.getByLabel('Текст улучшенного резюме');
  await expect(editor).toHaveValue(/Участвовала в планировании/u);
  await page.getByText('Замените общее качество примером').click();
  await button('К фрагменту').click();
  await expect(editor).toBeFocused();
  await page.keyboard.insertText('Внедрила систему учёта затрат.');
  await expect(page.getByText('Замените общее качество примером')).toHaveCount(0);
  await button('Оригинал').click();
  await expect(page.locator('.improve-original')).toHaveText(source);
  await button('Черновик').click();
  const approved = await editor.inputValue();
  expect(approved).toContain('Внедрила систему учёта затрат.');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
  expect(outgoing).toEqual([]);
  await button('Использовать для вакансии').click();
  await button('Вставить текст').click();
  await page.getByLabel('Текст вакансии').fill('Финансовый аналитик\nПланирование бюджета компании, контроль затрат.');
  await button('Применить текст').click();
  await page.getByText('Посмотреть исходное резюме').click();
  await expect(page.locator('.job-original-resume p')).toHaveText(approved);
});
