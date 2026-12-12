import {afterEach,beforeEach,describe,expect,it,vi} from 'vitest';
import {adaptWithOwnModel,aiCapability,GROQ_MODEL} from '../mvp/ai';
vi.mock('@vercel/oidc',()=>({getVercelOidcTokenSync:vi.fn(()=>{throw new Error('Must not obtain Gateway credentials');})}));
const source='Разрабатывал REST API на Python и FastAPI.\nПисал pytest-тесты для REST API.\nНе работал с Kubernetes в проектах.\nСейчас изучаю Docker; практического опыта пока нет.';
const vacancy={title:'Python-разработчик',company:'Синтетический тест',url:'https://example.com/job',text:'Нужен Python, FastAPI и pytest.',skills:[]};
const run=(resume=source,signal=new AbortController().signal)=>adaptWithOwnModel(resume,vacancy,signal);
const reply=(content='{"indices":[0,1]}',finish_reason='stop')=>Response.json({choices:[{finish_reason,message:{content}}]});
beforeEach(()=>{
 vi.stubEnv('JOBMATCH_AI_ENABLED','true');vi.stubEnv('JOBMATCH_AI_PROVIDER','groq');vi.stubEnv('JOBMATCH_AI_GROQ_APPROVED','true');vi.stubEnv('GROQ_API_KEY','synthetic-not-a-real-key');vi.stubEnv('JOBMATCH_AI_SELF_HOSTED','false');
 vi.stubGlobal('fetch',vi.fn(async()=>reply()));
});
afterEach(()=>{vi.unstubAllEnvs();vi.unstubAllGlobals();vi.restoreAllMocks();vi.useRealTimers();});
describe('Groq adapter: mocked transport only, no live readiness claim',()=>{
 it('uses the normalized vacancy heading in both the AI result and its body',async()=>{
  const role={...vacancy,title:'  Вакансия: «Python-разработчик»  '};
  const result=await adaptWithOwnModel(source,role,new AbortController().signal);
  expect(result.title).toBe('Python-разработчик');
  expect(result.text.split('\n')[0]).toBe(result.title);
  expect(result.coverLetter).toContain('«Python-разработчик»');
  expect(result.mode).toBe('ai');
  expect(result).toEqual(expect.objectContaining({adaptationNote:expect.any(String),matchedSkills:expect.any(Array),missingSkills:expect.any(Array)}));
 });

 it('reports recipient and unverified state, never a secret',async()=>{const body=JSON.stringify(await aiCapability());expect(body).toContain('configured_unverified');expect(body).toContain('Groq, не в API OpenAI');expect(body).not.toContain('synthetic-not-a-real-key');expect(fetch).not.toHaveBeenCalled();});
 it('keeps disabled AI automatic without network',async()=>{vi.stubEnv('JOBMATCH_AI_ENABLED','false');expect((await aiCapability()).state).toBe('not_configured');expect((await run()).mode).toBe('automatic');expect(fetch).not.toHaveBeenCalled();});
 it('requires the Groq approval gate even with other provider approvals',async()=>{vi.stubEnv('JOBMATCH_AI_GROQ_APPROVED','false');vi.stubEnv('JOBMATCH_AI_GATEWAY_APPROVED','true');expect((await aiCapability()).state).toBe('needs_approval');await expect(run()).rejects.toMatchObject({status:503});expect(fetch).not.toHaveBeenCalled();});
 it.each(['','   ','bad\nkey','bad key','x'.repeat(4097)])('fails closed for missing or invalid key %j',async key=>{vi.stubEnv('GROQ_API_KEY',key);vi.stubEnv('AI_GATEWAY_API_KEY','synthetic-other-provider');expect((await aiCapability()).state).toBe('credentials_missing');await expect(run()).rejects.toMatchObject({status:503});expect(fetch).not.toHaveBeenCalled();});
 it('pins one bounded request with strict schema and no fallbacks, tools or endpoint overrides',async()=>{
  vi.stubEnv('JOBMATCH_AI_ENDPOINT','https://example.com/api/chat');vi.stubEnv('JOBMATCH_AI_MODEL','other-model');
  const result=await run();expect(result.mode).toBe('ai');expect(result.text).toContain(source);expect(result.coverLetter).toContain(source.split('\n')[0]);expect(fetch).toHaveBeenCalledOnce();
  const [url,init]=vi.mocked(fetch).mock.calls[0];expect(url).toBe('https://api.groq.com/openai/v1/chat/completions');expect(init).toMatchObject({method:'POST',redirect:'error',cache:'no-store',headers:{Authorization:'Bearer synthetic-not-a-real-key'}});expect(init?.signal).toBeInstanceOf(AbortSignal);
  const body=JSON.parse(init?.body as string);expect(body).toMatchObject({model:GROQ_MODEL,temperature:0,stream:false,max_completion_tokens:1024,reasoning_effort:'low',response_format:{type:'json_schema',json_schema:{strict:true,schema:{additionalProperties:false,required:['indices']}}}});expect(body).not.toHaveProperty('tools');expect(body).not.toHaveProperty('providerOptions');expect(body).not.toHaveProperty('max_tokens');
 });
 it.each([400,401,402,403,429,500,503])('sanitizes HTTP %i without retry or local fallback',async status=>{vi.stubGlobal('fetch',vi.fn(async()=>Response.json({error:'private-upstream-detail'},{status})));const pending=run();await expect(pending).rejects.toMatchObject({status:status===429?429:503});await expect(pending).rejects.not.toThrow('private-upstream-detail');expect(fetch).toHaveBeenCalledOnce();});
 it.each(['not json','null','[]','{}','{"indices":[-1]}','{"indices":[4]}','{"indices":[0.5]}','{"indices":["0"]}','{"indices":[0,0,0,0,0,0]}','{"indices":[0],"invented":"AWS"}'])('rejects malformed selection %s',async content=>{vi.stubGlobal('fetch',vi.fn(async()=>reply(content)));await expect(run()).rejects.toMatchObject({status:502});expect(fetch).toHaveBeenCalledOnce();});
 it.each(['length','tool_calls','content_filter',''])('rejects incomplete finish %s even with valid JSON',async finish=>{vi.stubGlobal('fetch',vi.fn(async()=>reply('{"indices":[0]}',finish)));await expect(run()).rejects.toMatchObject({status:502});expect(fetch).toHaveBeenCalledOnce();});
 it.each([{}, {choices:[]}, {choices:[{finish_reason:'stop',message:{content:null}}]}, {choices:[{finish_reason:'stop',message:{content:'{"indices":[]}' }},{finish_reason:'stop',message:{content:'{"indices":[]}'}}]}])('rejects malformed envelope',async envelope=>{vi.stubGlobal('fetch',vi.fn(async()=>Response.json(envelope)));await expect(run()).rejects.toMatchObject({status:502});});
 it('accepts empty evidence and deduplicates exact original indices, filtering negatives',async()=>{vi.stubGlobal('fetch',vi.fn(async()=>reply('{"indices":[]}')));const empty=await run();expect(empty.mode).toBe('ai');expect(empty.text).toBe(vacancy.title+'\n\n'+source);vi.stubGlobal('fetch',vi.fn(async()=>reply('{"indices":[0,0,2,3]}')));const result=await run();expect(result.coverLetter.split(source.split('\n')[0])).toHaveLength(2);expect(result.coverLetter).not.toContain('Kubernetes');expect(result.coverLetter).not.toContain('Docker');});
 it('bounds upstream bytes including undeclared body size',async()=>{vi.stubGlobal('fetch',vi.fn(async()=>new Response(' '.repeat(32769))));await expect(run()).rejects.toThrow();expect(fetch).toHaveBeenCalledOnce();});
 it('does not disclose network errors or retry',async()=>{vi.stubGlobal('fetch',vi.fn(async()=>{throw new Error('private-credential');}));await expect(run()).rejects.toMatchObject({status:502});expect(fetch).toHaveBeenCalledOnce();});
 it('rejects an already cancelled request before sending',async()=>{const c=new AbortController();c.abort();await expect(run(source,c.signal)).rejects.toMatchObject({status:504});expect(fetch).not.toHaveBeenCalled();});
 it('enforces its 25-second deadline without retry',async()=>{vi.useFakeTimers();const timeout=new AbortController();vi.spyOn(AbortSignal,'timeout').mockImplementation(ms=>{setTimeout(()=>timeout.abort(),ms);return timeout.signal;});vi.stubGlobal('fetch',vi.fn((_url,init)=>new Promise((_resolve,reject)=>{init?.signal?.addEventListener('abort',()=>reject(new Error('aborted')));})));const pending=expect(run()).rejects.toMatchObject({status:504});await vi.advanceTimersByTimeAsync(25000);await pending;expect(fetch).toHaveBeenCalledOnce();});
 it.each(['short','x'.repeat(40001),Array.from({length:201},()=> 'Synthetic source experience.').join('\n')])('rejects invalid input size before networking',async resume=>{await expect(run(resume)).rejects.toMatchObject({status:400});expect(fetch).not.toHaveBeenCalled();},15_000);
});
describe('provider routing compatibility and fail-closed behavior',()=>{
 it.each(['typo','openai',' GROQ ','self-hosted'])('does not fall through to Ollama on unknown provider %s',async provider=>{vi.stubEnv('JOBMATCH_AI_PROVIDER',provider);vi.stubEnv('JOBMATCH_AI_SELF_HOSTED','true');expect((await aiCapability()).state).toBe('credentials_missing');await expect(run()).rejects.toMatchObject({status:503});expect(fetch).not.toHaveBeenCalled();});
 it.each(['','ollama'])('preserves legacy/explicit Ollama %j',async provider=>{vi.stubEnv('JOBMATCH_AI_PROVIDER',provider);vi.stubEnv('JOBMATCH_AI_SELF_HOSTED','true');vi.stubEnv('JOBMATCH_AI_ENDPOINT','https://example.com/api/chat');vi.stubEnv('JOBMATCH_AI_MODEL','reviewed-model');vi.stubEnv('JOBMATCH_AI_TOKEN','synthetic-local-token');vi.stubGlobal('fetch',vi.fn(async()=>Response.json({done:true,message:{content:'{"indices":[0]}'}})));expect((await aiCapability()).state).toBe('configured_unverified');expect((await run()).mode).toBe('ai');expect(vi.mocked(fetch).mock.calls[0][0]).toBe('https://example.com/api/chat');});
 it('rejects invalid Ollama configuration without any network',async()=>{vi.stubEnv('JOBMATCH_AI_PROVIDER','ollama');vi.stubEnv('JOBMATCH_AI_SELF_HOSTED','true');vi.stubEnv('JOBMATCH_AI_ENDPOINT','https://example.com/wrong');expect((await aiCapability()).state).toBe('credentials_missing');await expect(run()).rejects.toThrow();expect(fetch).not.toHaveBeenCalled();});
});
