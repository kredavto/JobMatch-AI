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

// Skill order is randomized on each adaptation. Keep the saved draft verbatim
// when that single list is the only difference.
export function sameDraft(a,b){
  const canonical=s=>s.replace(/^Обладаю навыками: ([^\n]+)\.$/m,(_,list)=>
    'Обладаю навыками: '+list.split(', ').sort().join(', ')+'.');
  return canonical(a)===canonical(b);
}

// The picker may close before the new resume and its draft have rendered.
async function waitForSelection(chosen){
  const deadline=Date.now()+5000;
  let consecutive=0;
  do{
    consecutive=await chosen().catch(()=>false)?consecutive+1:0;
    if(consecutive===3)return true;
    await new Promise(resolve=>setTimeout(resolve,150));
  }while(Date.now()<deadline);
  return false;
}

export async function prepareLetter(p,job,text,{by,press,onHH,paused}){
  const {title,copy}=job;
  const radio=by(p,'radio',title);
  const picker=p.getByText('Резюме для отклика',{exact:true}).filter({visible:true});
  let letter=letterBox(p);
  const add=p.getByText('Добавить',{exact:true}).filter({visible:true});
  await letter.or(add).or(radio).first().waitFor({timeout:12000});
  const mobile=await picker.count()>0 && await pickerButton(picker).count()===1;
  const chosen=()=>mobile?selectedResume(picker,title,copy):radio.isChecked({timeout:800});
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
    try{
      if(await radio.count()===1){
        if(!await radio.isChecked())await radio.check({timeout:4000});
      }else if(await option.count()===1)await press(p,option);
      else await press(p,label);
    }catch(error){
      // A detached radio after a successful selection is common on mobile.
      if(!await waitForSelection(chosen))throw error;
    }
    await sheet.waitFor({state:'hidden',timeout:800}).catch(()=>{});
    if(await sheet.count()===1){
      const close=sheet.getByRole('button',{name:/^Закрыть/i});
      if(await close.count()===1)await press(p,close);
      else await p.keyboard.press('Escape');
      await sheet.waitFor({state:'hidden',timeout:3000});
    }
    await picker.waitFor({timeout:4000});
  }
  if(!await waitForSelection(chosen))return mismatch;
  if(!await findLetter(p)){
    if(await add.count()!==1||await add.evaluate(el=>!!el.closest('button[type=submit],input[type=submit]')))return paused('Откройте поле сопроводительного письма на hh.ru.');
    await press(p,add);
  }
  await letter.first().waitFor({timeout:6000});
  letter=await findLetter(p);
  if(!letter)return paused('Не удалось однозначно определить поле письма. Ответы не изменены.');
  const url=onHH(p);
  if(url.pathname!=='/applicant/vacancy_response'||url.searchParams.get('vacancyId')!==job.vacancy.split('/').pop()||!await chosen())return mismatch;
  await p.waitForLoadState('load',{timeout:5000}).catch(()=>{});
  const validTarget=async()=>p.url()===url.href&&await chosen();
  const conflict=paused('В форме уже есть другое письмо. Текст сохранён без изменений.');
  // Re-acquire after hydration. Only a previously empty draft may be filled
  // again, and only if the page replaced or cleared it without any other text.
  let fills=0;
  let verified=false;
  for(let attempt=0;attempt<2;attempt++){
    if(!await validTarget())return mismatch;
    letter=await findLetter(p);
    if(!letter)return paused('Поле письма изменилось. Проверьте форму на hh.ru.');
    const current=await letter.inputValue();
    if(current&&!sameDraft(current,text))return conflict;
    if(current)text=current;
    else{
      if(attempt&&!fills)break;
      fills++;
      const node=await letter.elementHandle();
      if(!await validTarget()||await node.inputValue())return conflict;
      try{
        await node.fill(text,{timeout:4000});
        await node.evaluate(el=>el.blur());
      }catch(error){
        if(await node.evaluate(el=>el.isConnected).catch(()=>false))throw error;
      }
    }
    await new Promise(resolve=>setTimeout(resolve,3000));
    if(!await validTarget())return mismatch;
    letter=await findLetter(p);
    if(!letter)break;
    const value=await letter.inputValue();
    if(value===text){verified=true;break;}
    if(value)return conflict;
  }
  if(!verified)return paused('hh.ru очистил поле письма. Проверьте черновик. Отклик не отправлен.');
  const valid=async()=>await validTarget()&&await letter.inputValue()===text;
  const {questions,notice,fill}=await inspectQuestions(p,letter,valid);
  job.fill=fill;
  job.batch=crypto.randomUUID();
  return {state:'review',questions,notice,batch:job.batch,fills};
}

function letterBox(p){
  return p.locator('textarea:visible');
}

async function findLetter(p){
  const boxes=letterBox(p);
  const marked=p.getByRole('textbox',{name:/сопроводительное письмо|письмо работодателю/i})
    .or(p.locator('textarea[data-qa*="letter"],textarea[name*="letter" i],textarea[placeholder*="письмо" i]')).and(boxes);
  if(await marked.count()===1)return marked;
  if(await boxes.count()!==1||await p.getByText('Добавить',{exact:true}).filter({visible:true}).count())return null;
  const question=await boxes.evaluate(el=>el.closest('fieldset,[role="group"],[data-qa*="question"]')||
    /[?]|ответ|вопрос|писать тут/i.test([el.placeholder,el.name,el.getAttribute('aria-label'),el.labels?.[0]?.innerText].join(' '))?true:false);
  return question?null:boxes;
}

async function inspectQuestions(p,letter,valid){
  const fields=[];
  const controls=p.locator('textarea:visible,input[type=text]:visible,input:not([type]):visible,input[type=number]:visible,select:visible,input[type=radio]:visible');
  const letterNode=await letter.elementHandle();
  for(const control of (await controls.elementHandles()).slice(0,100)){
    if(fields.length>=20)break;
    const read=()=>control.evaluate((el,box)=>{
      if(el===box||el.disabled||el.readOnly)return null;
      const task=el.closest('[data-qa="task-body"]');
      const group=task||el.closest('fieldset,[role="radiogroup"],[role="group"],[data-qa*="question"]');
      const heading=group?.querySelector('legend,[role="heading"],h2,h3,h4,[data-qa*="question-title"]');
      const radio=el.type==='radio';
      const associated=(el.getAttribute('aria-labelledby')||'').split(/\s+/)
        .map(id=>document.getElementById(id)?.innerText).filter(Boolean).join(' ');
      const generic=/^(?:писать тут|ваш ответ|ответ|введите ответ|напишите ответ)[.… ]*$/iu;
      const specific=value=>value?.trim()&&!generic.test(value.trim());
      let label=(radio?heading?.innerText||group?.getAttribute('aria-label'):
        [el.labels?.[0]?.innerText,associated,el.getAttribute('aria-label')].find(specific))?.trim();
      // hh.ru wraps each mobile answer in a separate cell. The question is
      // a sibling of the option list, not a legend or a label of the input.
      if(radio&&task){
        const parts=[];
        for(const child of task.children){
          if(child.contains(el))break;
          if(child.getClientRects().length&&!child.matches('[aria-hidden=true]'))parts.push(child.innerText);
        }
        label=parts.join(' ').replace(/\s+/gu,' ').trim()||label;
        if(task.querySelector('textarea,select,input:not([type=radio],[type=hidden])'))return null;
      }
      // hh mobile renders a separate title above a nested blank text area.
      // Look only inside a single-answer block and never cross another input.
      if(!label&&!radio){
        const prompt=/[?]|расскажите|укажите|опишите|перечислите|назовите|приведите|напишите/iu;
        const controls='textarea,input:not([type=hidden]),select,[contenteditable=true],[role=textbox]';
        let child=el;
        for(let depth=0;depth<9&&child.parentElement;depth++){
          const block=child.parentElement;
          if(block.matches('body,form,main')||block.querySelectorAll(controls).length!==1)break;
          const parts=[];
          for(let node=block.firstChild;node&&node!==child;node=node.nextSibling){
            if(node.nodeType===Node.TEXT_NODE)parts.push(node.textContent);
            else if(node instanceof HTMLElement&&node.getClientRects().length&&!node.matches('button,[aria-hidden=true]'))parts.push(node.innerText);
          }
          const text=parts.join(' ').replace(/\s+/g,' ').trim();
          if(text&&prompt.test(text)){
            // One field can have a question and a follow-up. Keep both
            // so the answer policy can check the entire prompt.
            if(text.length>500)return null;
            label=text;
            break;
          }
          child=block;
        }
        if(!label)label=[heading?.innerText,el.placeholder].find(specific)?.trim();
      }
      if(!label||label.length>500||/сопроводительное письмо|резюме для отклика|поиск/i.test(label))return null;
      if(!group&&!/[?]|расскажите|укажите|опишите|перечислите|назовите|приведите|напишите/iu.test(label))return null;
      if(radio){
        if(!group)return null;
        const choices=[...group.querySelectorAll('input[type=radio]')];
        if(choices[0]!==el||choices.some(c=>c.checked||c.disabled||!c.name||c.name!==el.name||!c.getClientRects().length))return null;
        if([...document.getElementsByName(el.name)].some(c=>c.type==='radio'&&c.form===el.form&&!group.contains(c)))return null;
        return {kind:'radio',label,options:choices.map(c=>c.labels?.[0]?.innerText.trim()||'')};
      }
      if(el.value.trim())return null;
      if(el.tagName==='SELECT')return {kind:'select',label,options:[...el.options].filter(o=>o.value&&!o.disabled).map(o=>o.label)};
      return {kind:el.type==='number'?'number':'text',label,options:[]};
    },letterNode);
    const q=await read();
    if(q)fields.push({control,q,read});
  }
  const questions=fields.map(f=>f.q);
  const notice=await p.getByText(/необходимо ответить|вопросы работодателя|ответьте на вопросы/i).count()>0;
  // Retain the exact controls in this document. Never replay answers on navigation.
  async function fill(answers){
    const filled=[];
    const verified=[];
    for(const {index,answer} of answers){
      if(!Number.isInteger(index)||!fields[index]||typeof answer!=='string'||!answer.trim()||answer.length>420)continue;
      if(!await valid())throw Error('draft changed');
      const {control,q,read}=fields[index];
      if(JSON.stringify(await read())!==JSON.stringify(q))continue;
      if(!await control.isVisible()||!await control.isEnabled())continue;
      if(q.kind==='radio'){
        if(answer!=='Да'||q.options.join('|')!=='Да|Нет'&&q.options.join('|')!=='Нет|Да')continue;
        const group=await control.evaluateHandle(el=>el.closest('[data-qa="task-body"]')||el.closest('fieldset,[role="radiogroup"],[role="group"],[data-qa*="question"]'));
        const choices=await group.$$('input[type=radio]');
        const choice=choices[q.options.indexOf(answer)];
        if(!choice||await group.$('input:checked')||!await choice.evaluate(el=>el.labels?.[0]?.innerText.trim()==='Да'))continue;
        // A styled radio can be transparent and covered by the indicator.
        // Use only its own associated label, never a nearby button.
        const cell=await choice.evaluateHandle(el=>el.closest('label'));
        if(cell.asElement()){
          if(!await cell.evaluate((l,c)=>l.control===c&&l.innerText.trim()==='Да'&&!l.querySelector('button,a,[role=button]'),choice))continue;
          await cell.asElement().click({timeout:2000});
        }else await choice.check({timeout:2000});
        verified.push({control:choice,index,radio:true});
      }else if(!await control.inputValue()){
        if(q.kind==='select'&&answer==='Да'&&q.options.includes(answer))await control.selectOption({label:answer},{timeout:2000});
        else if(q.kind==='text')await control.fill(answer,{timeout:2000});
        else continue;
        await control.evaluate(el=>el.blur());
        verified.push({control,answer,index});
      }
    }
    if(verified.length)await new Promise(resolve=>setTimeout(resolve,500));
    for(const {control,answer,index,radio} of verified){
      if(radio?await control.evaluate(el=>el.isConnected&&el.checked&&el.labels?.[0]?.innerText.trim()==='Да'):
        await control.evaluate((el,a)=>el.isConnected&&(el.tagName==='SELECT'?el.selectedOptions[0]?.label===a:el.value===a),answer))filled.push(index);
    }
    if(!await valid())throw Error('draft changed');
    return {state:'answers',filled};
  }
  return {questions,notice,fill};
}
