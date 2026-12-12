export function assistantHandler(origin,token,transfer,handle){
const url=new URL(origin);
let busy = false;
return async function serve(req,res) {
  if(req.headers.host !== url.host) return res.writeHead(403).end();
  if(req.url !== '/local-hh') return handle(req,res);
  res.setHeader('Cache-Control','no-store');
  if(req.method !== 'POST' || req.headers.origin !== origin || req.headers.authorization !== 'Bearer '+token
    || req.headers['content-type'] !== 'application/json') return res.writeHead(403).end();
  if(busy) return res.writeHead(409).end();
  busy=true;
  try {
    let body='';
    req.setEncoding('utf8');
    for await(const part of req){body+=part;if(body.length>14000)throw Error();}
    const result=await transfer(JSON.parse(body));
    res.setHeader('Content-Type','application/json');
    res.end(JSON.stringify(result));
  } catch {
    res.writeHead(422).end();
  } finally {busy=false;}
}
}
