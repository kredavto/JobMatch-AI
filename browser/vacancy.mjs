import {chromium} from 'playwright';

const production='https://jobmatch-ai-phi.vercel.app';

// Use the deployed JobMatch importer in a fresh context. No applicant session,
// clipboard contents, tracking parameters or local helper tokens leave the Mac.
export async function cloudVacancy(url, signal) {
  if(!/^https:\/\/hh\.ru\/vacancy\/\d{1,15}$/.test(url)) throw Error('Invalid vacancy');
  signal.throwIfAborted();
  const browser=await chromium.launch({executablePath:process.env.JOBMATCH_CHROMIUM,timeout:6000});
  const stop=()=>void browser.close().catch(()=>{});
  signal.addEventListener('abort',stop,{once:true});
  try {
    signal.throwIfAborted();
    const page=await browser.newPage({serviceWorkers:'block'});
    await page.route('**/*',route=>{
      const req=route.request();
      const allowed=req.url()===production+'/'&&req.method()==='GET' ||
        req.url()===production+'/api/mvp/vacancy'&&req.method()==='POST';
      return allowed ? route.continue() : route.abort();
    });
    const home=await page.goto(production+'/',{waitUntil:'domcontentloaded',timeout:8500});
    if(!home?.ok()||page.url()!==production+'/')throw Error('Importer unavailable');
    const result=await page.evaluate(async link=>{
      const response=await fetch('/api/mvp/vacancy',{method:'POST',redirect:'error',credentials:'omit',
        headers:{'Content-Type':'application/json'},body:JSON.stringify({url:link}),signal:AbortSignal.timeout(19000)});
      return {status:response.status,data:await response.json()};
    },url);
    if(result.status===200 && result.data?.url!==url)throw Error('Wrong vacancy');
    return result;
  } finally {
    signal.removeEventListener('abort',stop);
    await browser.close();
  }
}

export function withVacancyImport(origin,handle,read=cloudVacancy) {
  let active=0;
  return async (req,res)=>{
    if(req.url!=='/api/mvp/vacancy'||req.method!=='POST'||req.headers['x-jobmatch-import']!=='hh')return handle(req,res);
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Content-Type','application/json; charset=utf-8');
    if(req.headers.origin!==origin||req.headers['content-type']!=='application/json')return res.writeHead(403).end('{}');
    let body='';
    try{
      req.setEncoding('utf8');
      for await (const part of req){body+=part;if(body.length>4096)throw Error();}
      const {url}=JSON.parse(body);
      if(typeof url!=='string')throw Error();
      if(!/^https:\/\/hh\.ru\/vacancy\/\d{1,15}$/.test(url)){
        return res.writeHead(400).end('{}');
      }
      if(active>=3)return res.writeHead(429).end('{}');
      active++;
      const controller=new AbortController();
      res.once('close',()=>controller.abort());
      try{
        const {status,data}=await read(url,controller.signal);
        res.writeHead(status).end(JSON.stringify(data));
      }catch{if(!res.destroyed)res.writeHead(502).end('{}');}
      finally{active--;}
    }catch{if(!res.headersSent)res.writeHead(400).end('{}');}
  };
}
