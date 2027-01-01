import {stat} from 'node:fs/promises';

export async function createSession(context){
  let page,crashed=false;
  const state={};
  const closePopup=popup=>void popup.close().catch(()=>{});
  async function replace(){
    const old=page;
    context.off('page',closePopup);
    try{page=await context.newPage();}
    finally{context.on('page',closePopup);}
    crashed=false;
    const current=page;
    current.once('crash',()=>{if(page===current)crashed=true;});
    if(old)await old.close().catch(()=>{});
    await page.goto('https://hh.ru/applicant/resumes/',{waitUntil:'commit'}).catch(()=>{});
  }
  await replace();
  return async data=>{
    if(crashed||page.isClosed()){
      await replace();
      if(!['list','review','existing'].includes(data.action))
        return {state:'paused',message:'Вкладка восстановлена. Проверьте копию на hh.ru. Запись автоматически не повторялась.'};
    }
    const url=new URL('../browser/transfer.mjs',import.meta.url);
    url.searchParams.set('v',String((await stat(url)).mtimeMs));
    const {createAssistant}=await import(url.href);
    return createAssistant(page,state)(data);
  };
}
