import {timingSafeEqual} from 'node:crypto';
import {readFileSync} from 'node:fs';
const secret=readFileSync('/run/secrets/access','utf8').trim();
if(!/^[a-zA-Z0-9_-]{32,100}$/.test(secret))throw Error('Expected a unique random access code');
const auth=Buffer.from('Basic '+Buffer.from('jobmatch:'+secret).toString('base64'));
export function allowed(req,url){
  const provided=Buffer.from(req.headers.authorization||'');
  return req.headers.host===url.host && provided.length===auth.length && timingSafeEqual(auth,provided);
}
