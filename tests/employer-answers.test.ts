import {expect,it} from 'vitest';
import {employerAnswers} from '../mvp/employer-answers';
const source='Проводила переговоры с собственниками бизнеса.\nНе работала с ипотекой.\nПланирую изучить Python.';
const text=(label:string)=>({label,kind:'text',options:[]});
it('quotes the original evidence and leaves unknown fields empty',async()=>{
 const prompts=['Расскажите про опыт переговоров с собственниками бизнеса','Есть ли опыт работы с ипотекой?','Есть ли опыт Python?','Готовы проводить переговоры?','Сколько лет работали с собственниками бизнеса?','Назовите зарплатные ожидания','Какие переговоры проводили с поставщиками?'];
 expect(await employerAnswers(source,prompts.map(text))).toEqual([{index:0,answer:source.split('\n')[0],evidence:source.split('\n')[0]}]);
});
it('allows a supported yes and rejects invented model output',async()=>{
 const q={label:'Есть ли опыт переговоров?',kind:'radio',options:['Нет','Да']};
 expect((await employerAnswers(source,[q]))[0].answer).toBe('Да');
 expect(await employerAnswers(source,[q],{availability:async()=>'available',create:async()=>({prompt:async()=>'{"index":1234}',destroy(){}})})).toEqual([]);
});
