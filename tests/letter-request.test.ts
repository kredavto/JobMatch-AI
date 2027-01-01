import {expect,it,vi} from 'vitest';
import {letterRequest} from '../mvp/letter-request';

const prompt='В сопроводительном письме напишите про свой опыт продаж РКО.';
const source='Организовал привлечение клиентов на РКО, ВЭД и кредитование.\nОбязанности: привлечение клиентов юр. лиц и ИП на РКО, организация работы офиса.';
const signal=new AbortController().signal;
it('selects only supported experience from a letter request',async()=>{
  const rank=vi.fn(async()=>1);
  const result=await letterRequest(source,prompt,signal,rank);
  expect(rank).toHaveBeenCalledOnce();
  expect(result?.answer).toBe('В мои обязанности входило привлечение юридических лиц и ИП на РКО.');
  expect(result?.engine).toContain('MiniLM');
});
it('does not answer unsupported requests, guesses or unrelated questions',async()=>{
  expect(await letterRequest(source,'Опыт продаж РКО.',signal)).toBeUndefined();
  const rank=vi.fn(async()=>0);
  expect((await letterRequest('Не организовал привлечение клиентов на РКО.',prompt,signal,rank))?.answer).toBe('');
  expect((await letterRequest(source,prompt.replace('РКО','страхования'),signal,rank))?.answer).toBe('');
  expect(rank).not.toHaveBeenCalled();
  expect((await letterRequest(source,prompt,signal,async()=>100))?.answer).toBe('');
});
