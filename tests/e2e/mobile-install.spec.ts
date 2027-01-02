import {test,expect,devices} from '@playwright/test';

test('Android install request needs an explicit tap; dismissal and appinstalled are honest',async({browser})=>{
 const context=await browser.newContext(devices['Galaxy S9+']);
 const page=await context.newPage();await page.goto('/');
 const action=page.getByRole('button',{name:'Скачать приложение',exact:true});await expect(action).toBeVisible();
 await page.evaluate(()=>{
   const event=new Event('beforeinstallprompt',{cancelable:true});
   Object.assign(event,{prompt:async()=>{document.body.dataset.installRequests=String(Number(document.body.dataset.installRequests||0)+1);},userChoice:Promise.resolve({outcome:'dismissed'})});
   window.dispatchEvent(event);
 });
 expect(await page.locator('body').getAttribute('data-install-requests')).toBeNull();
 await action.click();await expect(page.locator('body')).toHaveAttribute('data-install-requests','1');await expect(page.getByLabel('Установка JobHelp',{exact:true}).getByRole('status')).toContainText('Если системное окно не появилось');
 await action.click();await expect(page.locator('body')).toHaveAttribute('data-install-requests','1');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.evaluate(()=>window.dispatchEvent(new Event('appinstalled')));await expect(page.getByLabel('Установка JobHelp',{exact:true})).toHaveCount(0);
 await context.close();
});

test('Android landscape offers touch upload and keeps the installation button within the viewport',async({browser})=>{
 const context=await browser.newContext(devices['Pixel 7 landscape']);
 try {
  const page=await context.newPage();
  await page.goto('/');
  const install=page.getByRole('button',{name:'Скачать приложение',exact:true});
  await expect(install).toBeInViewport();
  await install.tap();
  await expect(page.getByRole('status').filter({hasText:'Установить приложение'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBe(863);
  const chooser=page.waitForEvent('filechooser');
  await page.getByRole('button',{name:/Выберите файл резюме/}).tap();
  await (await chooser).setFiles({name:'resume.txt',mimeType:'text/plain',buffer:Buffer.from('Разрабатывал отчёты в SQL для отдела продаж.')});
  await expect(page.getByRole('button',{name:'resume.txt',exact:true})).toHaveAttribute('aria-pressed','true');
 } finally {
  await context.close();
 }
});

test('iPhone gets Share instructions, while standalone does not show installation again',async({browser})=>{
 const context=await browser.newContext({userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Version/18.0 Mobile/15E148 Safari/604.1',viewport:{width:320,height:812}});
 const page=await context.newPage();await page.goto('/');await page.getByRole('button',{name:'Скачать приложение',exact:true}).click();await expect(page.getByLabel('Установка JobHelp',{exact:true}).getByRole('status')).toContainText('Поделиться → На экран Домой → Добавить');
 expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)).toBe(true);
 await page.addInitScript(()=>Object.defineProperty(navigator,'standalone',{value:true,configurable:true}));await page.reload();await expect(page.getByLabel('Установка JobHelp',{exact:true})).toHaveCount(0);await context.close();
});

test('public manifest, touch icon and standalone launch are configured',async({page,request})=>{
 const response=await request.get('/manifest.webmanifest');expect(response.ok()).toBe(true);const manifest=await response.json();expect(manifest).toMatchObject({id:'/',scope:'/',start_url:'/',display:'standalone',short_name:'JobHelp'});
 for(const icon of manifest.icons.filter((entry:{type:string})=>entry.type==='image/png')){const image=await request.get(icon.src);expect(image.ok()).toBe(true);const bytes=await image.body();expect(`${bytes.readUInt32BE(16)}x${bytes.readUInt32BE(20)}`).toBe(icon.sizes);}
 await page.goto('/');
 await expect(page.getByRole('link',{name:'JobHelp',exact:true})).toHaveText('JobHelp');
 for(const name of ['application-name','apple-mobile-web-app-title']){
   await expect(page.locator(`meta[name="${name}"]`)).toHaveAttribute('content','JobHelp');
 }
 await expect(page).toHaveTitle('JobHelp — резюме под вашу вакансию');
 await expect(page.locator('meta[name="description"]')).toHaveAttribute('content','Выберите файл резюме и добавьте ссылку на вакансию. Подготовьте адаптированное резюме и сопроводительное письмо для ручного отклика на hh.ru.');
 await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href','/manifest.webmanifest');
 await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href','/apple-touch-icon.png');await expect(page.locator('meta[name="apple-mobile-web-app-capable"]')).toHaveAttribute('content','yes');await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content','#08090b');
 await page.goto('/offline.html');
 await expect(page.locator('.brand')).toHaveText('JobHelp');
});
