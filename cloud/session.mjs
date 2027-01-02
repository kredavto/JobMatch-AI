import {stat} from 'node:fs/promises';

export async function createSession(context){
  let page,crashed=false;
  const state={};
  const closePopup=popup=>void popup.close().catch(()=>{});
  async function replace(){
    delete state.removal;
    const old=page;
    context.off('page',closePopup);
    try{page=await context.newPage();}
    finally{context.on('page',closePopup);}
    crashed=false;
    const current=page;
    current.once('crash',()=>{if(page===current)crashed=true;});
    if(old)await old.close().catch(()=>{});
  }
  await replace();
  await page.goto('https://hh.ru/applicant/resumes/',{waitUntil:'commit'}).catch(()=>{});
  const failed=()=>crashed||page.isClosed();
  return async data=>{
    const url=new URL('../browser/transfer.mjs',import.meta.url);
    url.searchParams.set('v',String((await stat(url)).mtimeMs));
    const {createAssistant}=await import(url.href);
    const review=data.action==='review'&&state.job?.stage==='saved';
    if(failed()){
      await replace();
      if(!['list','review','existing'].includes(data.action)){
        await page.goto('https://hh.ru/applicant/resumes/',{waitUntil:'commit'}).catch(()=>{});
        if(data.action==='replace')return {state:'reload',message:'Вкладка восстановлена. Перед удалением заново выберите резюме.'};
        return {state:'paused',message:'Вкладка восстановлена. Проверьте копию на hh.ru. Запись автоматически не повторялась.'};
      }
    }
    const run=()=>createAssistant(page,state)(data);
    // Only the unsent draft may be retried. Never replay a publication or save.
    try{
      const result=await run();
      if(!review||!failed())return result;
    }catch(error){
      if(!review||!failed())throw error;
    }
    await replace();
    const result=await run();
    if(failed())throw Error('review tab unavailable');
    return result;
  };
}
