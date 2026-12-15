import http from 'node:http';
import {randomBytes,timingSafeEqual} from 'node:crypto';
import {readFileSync} from 'node:fs';
import next from 'next';
import {chromium} from 'playwright';
import {assistantHandler} from '../browser/handler.mjs';
import {createAssistant} from '../browser/transfer.mjs';
import {withVacancyImport} from '../browser/vacancy.mjs';

const origin=process.env.JOBMATCH_ORIGIN;
const url=new URL(origin);
if(url.origin!==origin||url.protocol!=='https:')throw Error('Expected HTTPS origin');
const secret=readFileSync('/run/secrets/access','utf8').trim();
if(!/^[a-zA-Z0-9_-]{32,100}$/.test(secret))throw Error('Expected a unique random access code');
const auth=Buffer.from('Basic '+Buffer.from('jobmatch:'+secret).toString('base64'));
function allowed(req){
  const provided=Buffer.from(req.headers.authorization||'');
  return req.headers.host===url.host && provided.length===auth.length && timingSafeEqual(auth,provided);
}
const app=next({dev:false});
await app.prepare();
const browser=await chromium.launch({executablePath:process.env.JOBMATCH_CHROMIUM,headless:false,args:['--kiosk','--window-position=0,0','--window-size=480,860','--disable-session-crashed-bubble']});
browser.on('disconnected',()=>process.exit(1));
let transfer,context;
async function reset(){
  if(context)await context.close();
  context=await browser.newContext({viewport:null,acceptDownloads:false,serviceWorkers:'block',locale:'ru-RU'});
  const page=await context.newPage();
  context.on('page',popup=>void popup.close().catch(()=>{}));
  await context.route('**/*',route=>{
    const dest=new URL(route.request().url());
    const hosts=route.request().isNavigationRequest() && route.request().frame()===page.mainFrame()
      ? /(^|\.)hh\.ru$/ : /(^|\.)(hh\.ru|hhcdn\.ru|hhcdn\.net|hhtm\.ru)$/;
    return dest.protocol==='https:'&&hosts.test(dest.hostname)&&!dest.port ? route.continue() : route.abort();
  });
  transfer=createAssistant(page);
  await page.goto('https://hh.ru/applicant/resumes/',{waitUntil:'commit'}).catch(()=>{});
}
await reset();
const token=randomBytes(32).toString('hex');
const handle=assistantHandler(origin,token,async data=>{
  if(data.action==='disconnect'){tickets.clear();await reset();return {state:'disconnected'};}
  return transfer(data);
},withVacancyImport(origin,app.getRequestHandler()));
// WebKit can omit HTTP Basic credentials on a WebSocket handshake.
// Issue a short-lived, same-host cookie only after successful HTTP authentication.
const tickets=new Map();
function grantDesktop(res){
  const now=Date.now();
  for(const [key,expiry] of tickets)if(expiry<=now)tickets.delete(key);
  if(tickets.size>=32)tickets.delete(tickets.keys().next().value);
  const ticket=randomBytes(32).toString('hex');
  tickets.set(ticket,now+300000);
  res.setHeader('Set-Cookie','__Host-jmd='+ticket+'; Path=/; Max-Age=300; HttpOnly; Secure; SameSite=Strict');
}
function desktopAllowed(req){
  const key=req.headers.cookie?.match(/(?:^|; *)__Host-jmd=([0-9a-f]{64})(?:;|$)/)?.[1];
  return req.headers.host===url.host && (tickets.get(key)??0)>Date.now();
}
const server=http.createServer((req,res)=>{
  if(!allowed(req))return res.writeHead(401,{'WWW-Authenticate':'Basic realm="Private JobMatch"','Cache-Control':'no-store'}).end();
  delete req.headers.authorization;
  if(req.url.startsWith('/desktop/')){
    res.setHeader('Content-Security-Policy',"frame-ancestors 'self'");
    res.setHeader('Cache-Control','no-store');
    if(req.method!=='GET')return res.writeHead(405).end();
    const path=req.url.slice('/desktop'.length);
    if(path==='/package.json')return res.writeHead(200,{'Content-Type':'application/json'}).end('{}');
    if(path.startsWith('/vnc.html?'))grantDesktop(res);
    if(!/^\/(vnc\.html|app\/|core\/|vendor\/)/.test(path)||path.includes('..')||path.includes('%'))return res.writeHead(404).end();
    const proxy=http.get({hostname:'127.0.0.1',port:6080,path},r=>{
      res.writeHead(r.statusCode,{'Content-Type':r.headers['content-type']||'application/octet-stream'});
      r.pipe(res);
    });
    proxy.on('error',()=>res.writeHead(502).end());
    return;
  }
  if(req.url==='/local-hh')req.headers.authorization='Bearer '+token;
  return handle(req,res);
});
server.on('upgrade',(req,socket,head)=>{
  if(!desktopAllowed(req)||req.headers.origin!==origin||req.url!=='/desktop/socket'||req.headers.upgrade!=='websocket')return socket.destroy();
  const headers={host:'127.0.0.1:6080',connection:'Upgrade',upgrade:'websocket'};
  for(const key of ['sec-websocket-key','sec-websocket-version','sec-websocket-protocol']){
    if(req.headers[key])headers[key]=req.headers[key];
  }
  const proxy=http.request({hostname:'127.0.0.1',port:6080,path:'/',headers});
  proxy.on('upgrade',(r,up,extra)=>{
    socket.write('HTTP/1.1 101 Switching Protocols\r\n'+Object.entries(r.headers).map(([k,v])=>k+': '+v).join('\r\n')+'\r\n\r\n');
    if(extra.length)socket.write(extra);
    if(head.length)up.write(head);
    socket.on('error',()=>up.destroy()).on('close',()=>up.destroy());
    up.on('error',()=>socket.destroy()).on('close',()=>socket.destroy());
    socket.pipe(up).pipe(socket);
  });
  proxy.on('response',r=>{r.resume();socket.destroy();});
  proxy.on('error',()=>socket.destroy());
  proxy.end();
});
server.listen(3210,'0.0.0.0');
