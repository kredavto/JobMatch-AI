/** Only text fragments already eligible for this request enter the local worker. */
export async function rankEvidence(label:string,facts:string[],signal:AbortSignal){
  if(signal.aborted||typeof Worker==='undefined'||
    (process.env.NEXT_PUBLIC_JOBMATCH_CLOUD!=='1'&&process.env.NEXT_PUBLIC_JOBMATCH_MINILM!=='1'))return;
  let worker:Worker|undefined;
  try{
    worker=new Worker('/_next/static/jm-minilm-v1/model-worker.js',{type:'module'});
    const active=worker;
    return await new Promise<number|undefined>(resolve=>{
      function stop(){finish(undefined);}
      function finish(index?:number){
        clearTimeout(timer);
        signal.removeEventListener('abort',stop);
        resolve(index);
      }
      const timer=setTimeout(stop,75000);
      signal.addEventListener('abort',stop,{once:true});
      active.onerror=stop;
      active.onmessageerror=stop;
      active.onmessage=({data})=>finish(Number.isInteger(data?.index)&&data.index>=0&&data.index<facts.length?data.index:undefined);
      active.postMessage({label,facts});
    });
  }catch{return;}
  finally{worker?.terminate();}
}
