import {expect,it} from 'vitest';
import {editResume} from '../mvp/resume-editor';

const source='Увеличил продажи на 25%, организовал обучение сотрудников, выстроил отношения с партнёрами.\nАвтоматизировал отчётность на SQL и сократил время расчёта на 40%.\nНе работал с Python.\nТелефон: +7 900 000 00 00';
const profile=async(text:string,resume=source)=>(await editResume(resume,{title:text,text,skills:[],company:'',url:''},new AbortController().signal)).profile;
it('changes the profile with the role and never imports unsupported requirements',async()=>{
 const sales=await profile('Продажи и обучение сотрудников');
 const analytics=await profile('Автоматизация отчётности SQL Python');
 expect(sales).toContain('Увеличил продажи на 25%.\n\nОрганизовал обучение сотрудников.');
 expect(analytics).toContain('40%');
 expect(analytics).not.toMatch(/25%|Python|900/);
 expect(sales).not.toContain('SQL');
});
it('does not turn a team result into an individual achievement',async()=>{
 const text='Вместе с командой увеличил продажи на 15%, внедрил CRM.';
 expect(await profile('Продажи CRM',text)).toBe(text);
 expect(await profile('Продажи CRM','Не продавал CRM.')).toBe('');
});
it('builds a concise profile from a long achievement without adding vacancy claims',async()=>{
 const line='вывел офис на полную окупаемость за 3 месяца, организовал активное привлечение клиентов на РКО, сформировал команду специалистов, способных обеспечить выполнение задач любой сложности, выстроил партнёрские отношения с клиентами.';
 const text=await profile('Руководитель офиса. Привлечение клиентов на РКО и кредитование',line);
 expect(text).toMatch(/^За 3 месяца вывел офис на полную окупаемость\.\n\nОрганизовал привлечение клиентов на РКО\./);
 expect(text).not.toMatch(/любой сложности|кредитование/);
});
it('prefers a measured outcome over incidental management terms',async()=>{
 const line='вывел офис на полную окупаемость за 3 месяца, организовал активное привлечение клиентов на РКО, ВЭД и кредитование, сформировал команду специалистов, способных обеспечить выполнение задач любой сложности, выстроил партнёрские взаимоотношения с ключевыми клиентами.';
 const text=await profile('Руководитель дополнительного офиса. Управление командой, привлечение клиентов на РКО и кредитование, деловые связи, руководство отделом.',line+'\nУспешный запуск, руководство и организация работы сотрудников тендерного отдела для участия в госзакупках.');
 expect(text).toMatch(/^За 3 месяца/);
 expect(text).toContain('привлечение клиентов');
 expect(text).not.toContain('тендерного');
});
