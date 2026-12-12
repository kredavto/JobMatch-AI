import {withVacancyImport} from './vacancy.mjs';
import {assistantHandler} from './handler.mjs';
import {randomBytes} from 'node:crypto';
import {readFileSync} from 'node:fs';
import http from 'node:http';
import https from 'node:https';
import next from 'next';
import {chromium} from 'playwright';
import {createAssistant} from './transfer.mjs';

// Standalone, opt-in server. Never start a browser from a public Next route.
const origin = process.env.JOBMATCH_PRIVATE_ORIGIN || 'http://127.0.0.1:3210';
const remote = origin !== 'http://127.0.0.1:3210';
const url = new URL(origin);
if (url.origin !== origin || (remote && url.protocol !== 'https:')) throw Error('Expected private HTTPS origin');
const token = randomBytes(32).toString('hex');
const app = next({dev:false});
await app.prepare();
const handle = app.getRequestHandler();
const browser = await chromium.launch({headless:false});
const page = await browser.newPage();
await page.goto('https://hh.ru/applicant/resumes/', {waitUntil:'domcontentloaded'});
const transfer = createAssistant(page);
const serve=assistantHandler(origin,token,transfer,withVacancyImport(origin,handle));
const server=remote ? https.createServer({key:readFileSync(process.env.JOBMATCH_TLS_KEY),cert:readFileSync(process.env.JOBMATCH_TLS_CERT)},serve) : http.createServer(serve);
server.listen(Number(url.port||443),remote ? process.env.JOBMATCH_BIND || url.hostname : '127.0.0.1',()=>{
  console.log('Личная ссылка для JobMatch. Не пересылайте её другим людям.\n'+origin+'/#hh-agent='+token);
});
browser.on('disconnected',()=>server.close(()=>process.exit(0)));
