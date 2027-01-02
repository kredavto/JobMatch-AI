import http from 'node:http';
import next from 'next';
import {allowed} from './access.mjs';

const origin=process.env.JOBMATCH_ORIGIN;
const url=new URL(origin);
if(url.origin!==origin||url.protocol!=='https:')throw Error('Expected HTTPS origin');
const app=next({dev:false});
await app.prepare();
const handle=app.getRequestHandler();
http.createServer((req,res)=>{
  if(!allowed(req,url))return res.writeHead(401,{'WWW-Authenticate':'Basic realm="Private JobHelp"','Cache-Control':'no-store'}).end();
  delete req.headers.authorization;
  const path=req.url.split('?')[0];
  const asset=['GET','HEAD'].includes(req.method)&&(path==='/'||path.startsWith('/_next/static/'));
  // Keep the stateless letter generator on the same release as the UI.
  const adapt=req.method==='POST'&&path==='/api/mvp/adapt';
  if(!asset&&!adapt)return res.writeHead(404).end();
  return handle(req,res);
}).listen(3210,'0.0.0.0');
