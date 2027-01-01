// Only the selection control is authoritative. The vacancy above the control
// often has the same title, and the page may contain screen-reader hints.
function pickerButton(heading){
  return heading.locator('xpath=ancestor::*[.//button or .//*[@role="button"]][1]')
    .getByRole('button').filter({visible:true});
}

async function selectedResume(heading,title,id){
  const button=pickerButton(heading);
  if(await button.count()!==1)return false;
  return button.evaluate((el,{title,id})=>{
    const norm=s=>s.normalize('NFKC').replace(/[\u00ad\u200b-\u200f\u2060\ufeff]/g,'')
      .replace(/[‐‑–—]/g,'-').replace(/\s*-\s*/g,'-').replace(/\s+/g,' ').trim().toLowerCase();
    const ref=el.getAttribute('data-resume-id')||el.querySelector('[data-resume-id]')?.getAttribute('data-resume-id')
      ||el.querySelector('a[href*="/resume/"]')?.getAttribute('href')?.match(/\/resume\/(\w+)/)?.[1];
    if(ref)return ref===id;
    const target=norm(title);
    if(!target)return false;
    return [el,...el.querySelectorAll('span,div,strong,p,b')].some(node=>{
      const rect=node.getBoundingClientRect();
      if(rect.width<=1||rect.height<=1||getComputedStyle(node).visibility==='hidden')return false;
      return norm(node.innerText)===target || norm(node.getAttribute('aria-label')||'')===target;
    });
  },{title,id});
}

export async function prepareLetter(p,job,text,{by,press,onHH,paused}){
  const {title,copy}=job;
  const radio=by(p,'radio',title);
  const picker=p.getByText('Резюме для отклика',{exact:true}).filter({visible:true});
  const letter=p.locator('textarea:visible');
  const add=p.getByText('Добавить',{exact:true}).filter({visible:true});
  await letter.or(add).or(radio).first().waitFor({timeout:12000});
  const mobile=await picker.count()>0 && await pickerButton(picker).count()===1;
  const chosen=()=>mobile?selectedResume(picker,title,copy):radio.isChecked();
  const mismatch=paused('Не удалось подтвердить карточку выбранного резюме. Письмо не вставлено.');
  if(!mobile){
    if(await radio.count()!==1)return mismatch;
    await radio.check({timeout:4000});
  }else if(!await chosen()){
    const control=pickerButton(picker);
    if(await control.evaluate(el=>el.matches('button[type=submit]')||/откликнуться|отправить|добавить/i.test(el.innerText)))return mismatch;
    await press(p,control);
    const sheet=p.locator('[role="dialog"]:visible, [aria-modal="true"]:visible, dialog[open]').filter({hasText:'Резюме для отклика'});
    const option=by(p,'option',title);
    const label=sheet.getByText(title,{exact:true});
    await radio.or(option).or(label).first().waitFor({timeout:5000});
    if(await radio.count()===1){
      if(!await radio.isChecked())await radio.check({timeout:4000});
    }else if(await option.count()===1)await press(p,option);
    else await press(p,label);
    await sheet.waitFor({state:'hidden',timeout:800}).catch(()=>{});
    if(await sheet.count()===1){
      const close=sheet.getByRole('button',{name:/^Закрыть/i});
      if(await close.count()===1)await press(p,close);
      else await p.keyboard.press('Escape');
      await sheet.waitFor({state:'hidden',timeout:3000});
    }
    await picker.waitFor({timeout:4000});
  }
  if(!await chosen())return mismatch;
  if(!await letter.count()){
    if(await add.count()!==1||await add.evaluate(el=>!!el.closest('button[type=submit],input[type=submit]')))return paused('Откройте поле сопроводительного письма на hh.ru.');
    await press(p,add);
  }
  await letter.waitFor({timeout:6000});
  const url=onHH(p);
  if(url.pathname!=='/applicant/vacancy_response'||url.searchParams.get('vacancyId')!==job.vacancy.split('/').pop()||!await chosen())return mismatch;
  const current=await letter.inputValue();
  if(current&&current!==text)return paused('В форме уже есть другое письмо. Текст сохранён без изменений.');
  if(!current)await letter.fill(text);
  await letter.blur();
  // A renderer can die just after blur, while the page is still hydrating.
  // Wait through that interval, then re-read both controls and the target URL.
  await p.waitForLoadState('load',{timeout:5000}).catch(()=>{});
  await new Promise(resolve=>setTimeout(resolve,3000));
  const final=onHH(p);
  if(final.pathname!==url.pathname||final.searchParams.get('vacancyId')!==url.searchParams.get('vacancyId')||
    !await chosen()||await letter.inputValue()!==text)throw Error('letter');
  return {state:'review'};
}
