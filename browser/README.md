# Локальный помощник JobMatch для hh.ru

Экспериментальный режим. Перед использованием проверьте [условия hh.ru](https://hh.ru/account/agreement), в частности пункты 4.1.3 и 8.8. Автоматизированное чтение ограничено, есть риск блокировки. Используйте на реальном сайте только при наличии разрешения площадки. Автоматическая отправка отклика отсутствует.

## Запуск на компьютере

Из корня проекта после установки зависимостей выполните

```sh
npx playwright install chromium
npm run build
npm run hh-agent
```

Войдите на hh.ru в отдельном окне Chromium. Откройте личную ссылку из терминала в браузере. Она даёт управление помощником в пределах текущего запуска. Не передавайте её другим людям. Чтобы прекратить доступ, завершите процесс и закройте отдельное окно. Сессия обычного Chrome не импортируется.

1. Вставьте ссылку на вакансию. Для ссылки hh.ru помощник передаёт публичному сервису JobMatch только адрес вакансии без параметров через отдельный временный браузер. Резюме и данные входа не передаются. При недоступности сервиса оставьте ссылку в поле и нажмите «Вставить текст». Начните описание с точного названия должности. Загрузите файл резюме.
2. Проверьте раздел «О себе». Это редактируемая выборка из резюме. Нажмите «Загрузить мои резюме», выберите оригинал и подтвердите публикацию дубликата. При сохранении копии hh.ru может сразу опубликовать её с видимостью оригинала.
3. Если нужно, найдите специальность и нажмите на подходящий вариант. Если мастер hh.ru отличается, завершите его в окне помощника, откройте новую карточку и нажмите «Проверить копию и сохранить текст». При сбое сначала проверьте список вручную. Не запускайте повторное дублирование.
4. После сверки текста «Отправить отклик» открывает предварительную форму. Исправьте письмо и выберите «Заполнить форму на hh.ru». Проверьте вакансию, резюме и письмо в окне помощника. Если форма отличается, перенесите письмо вручную. Финальную отправку выполняете вы.

## Доступ с телефона

Компьютер должен оставаться включённым. Укажите JOBMATCH_PRIVATE_ORIGIN (например https://jobmatch.home.example:3210), JOBMATCH_BIND (частный IP компьютера), JOBMATCH_TLS_KEY и JOBMATCH_TLS_CERT (пути к ключу и цепочке сертификатов). Имя должно разрешаться на телефоне, сертификат должен быть доверенным на устройстве. Запустите npm run hh-agent и откройте личную ссылку на телефоне в Safari или Chrome. Используйте только доверенную частную сеть. Не публикуйте этот сервер в интернете. Обычная ссылка Vercel не подключена к помощнику.

## Проверка без реального аккаунта

После сборки выполните npx playwright install chromium webkit, затем node browser/check-transfer.mjs --wizard и node browser/check-transfer.mjs. Используется настоящий локальный HTTP-обработчик. Вакансия и страницы hh.ru подменены тестовыми данными. Два мобильных профиля проверяют интерфейс, а не физические устройства, локальную сеть или сертификаты. После изменения интерфейса hh.ru потребуется повторная проверка селекторов.

# Изолированный прототип отклика

The original hh-workflow.ts is a transport-independent workflow contract, not an operational hh.ru connector. It is not imported by the application, has no real hh selectors, and does not connect to any user account. The Playwright fixture uses `page.setContent` with invented IDs and no network.

The intended session boundary is a browser already signed in by its owner. JobMatch must not collect passwords, copy cookie stores, persist authentication state, or bypass CAPTCHA/security pages. A future local extension or browser host would require the user's explicit installation/access approval and a separately reviewed implementation; no such component is installed or granted access here.

Before any real integration, account/site rules and supported actions must be resolved. hh.ru's [agreement](https://hh.ru/account/agreement) restricts credential sharing, software imitating an applicant, and automatic collection. A user's acceptance of that risk is not approval from hh.ru. No concealment, anti-detection, CAPTCHA-solving, or alternate access routes are implemented.

## Shared-profile risk

hh's [unified applicant profile](https://hh.ru/blog/obnovlyaem-profil-soiskatelya) can propagate experience changes to linked resumes. The prototype stops before writes unless the adapter has established that the requested field is resume-local. It supports a target-title change only, not shared experience, education or skills. Do not interpret the fixture's `fieldsAreResumeLocal=true` as live verification.

## State handling

- Read authenticated state, challenge state, exact vacancy and resume IDs before writes.
- Stop for manual sign-in, CAPTCHA, unknown target or shared-profile scope.
- Inspect existing applications before submission.
- Inspect persisted state after save and submit, not the current form input. Lost/ambiguous results are never automatically replayed.
- Keep the same `BrowserJournal` for retries of a task. Resetting it after a timeout invalidates duplicate protection. A real host would need a durable task journal without credentials before any unattended use.

Seven fixture browser checks cover the happy path/deduplication, CAPTCHA, shared-profile block, lost response with confirmed success, unresolved submit with no replay, a changed form input without a confirmed save, and missing explicit consent. They do not certify live hh access, selectors, account behavior, or application delivery.

## Explicit risk consent

`app/hh-automation-consent.tsx` is prepared but intentionally not mounted while live automation is unavailable. It uses a readable warning, an unchecked checkbox and an enable button disabled until acceptance. Consent is versioned and passed explicitly to the workflow. It acknowledges blocking risk; it does not grant hh permission, guarantee safety or remove service obligations. A future live host must bind this grant to the real activation and preserve it appropriately; the in-memory fixture object is not an audited production consent system. No registration is added.

## Ограничение мобильной PWA

Вход на hh.ru в соседней вкладке не даёт JobMatch доступа к её DOM, cookies или списку резюме: действует same-origin policy. Установка ярлыка не меняет эту границу. Публичный callback после обычного входа или session bridge без API в проверенной документации HH не найден. Нельзя считать закрытие вкладки или кнопку «Я вошёл» подтверждением входа.

Реальный вариант без API — отдельное локальное расширение настольного браузера с разрешением `activeTab` и явным нажатием пользователя на странице «Мои резюме». Оно может передать точному origin JobMatch только видимые названия, ID и ссылки, без cookies/паролей, скрытых запросов и действий в аккаунте. Такой компонент пока не создан и актуальный DOM страницы не проверен. Обычный мобильный Chrome его не устанавливает; Safari iOS требует отдельного компонента. Это отдельный продуктовый выбор, а не завершённая интеграция PWA. Мобильная альтернатива без него — импорт скачанного пользователем файла.

Источники: [same-origin policy](https://developer.mozilla.org/en-US/docs/Web/Security/Defenses/Same-origin_policy), [HH Developers](https://dev.hh.ru/), [activeTab](https://developer.chrome.com/docs/extensions/develop/concepts/activeTab), [Safari extensions](https://developer.apple.com/documentation/SafariServices/safari-web-extensions).
