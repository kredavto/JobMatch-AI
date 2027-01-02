import {randomUUID} from 'node:crypto';

const months='января февраля марта апреля мая июня июля августа сентября октября ноября декабря'.split(' ');
export function creationDate(value){
  const text=value.trim().toLowerCase().replace(/\s+/gu,' ');
  const iso=/^(\d{4})-(\d{2})-(\d{2})(?:t\d\d:\d\d(?::\d\d(?:\.\d+)?)?(?:z|[+-]\d\d:\d\d)?)?$/.exec(text);
  const local=/^(\d{1,2})[. ]([а-я]+|\d{1,2})[. ](\d{4})(?: г\.?)?$/u.exec(text);
  if(!iso&&!local)return;
  const [year,month,day]=iso?iso.slice(1).map(Number):
    [Number(local[3]),Number(local[2])||months.indexOf(local[2])+1,Number(local[1])];
  const d=new Date(Date.UTC(year,month-1,day));
  if(year<1990||d.getTime()>Date.now()+86400000||d.getUTCMonth()!==month-1||d.getUTCDate()!==day)return;
  return d.toISOString().slice(0,10);
}

// Only use explicit creation metadata for this card. An update, publication
// or position in the list does not establish when the resume was created.
async function cardDate(card){
  const labels=await card.evaluate(el=>{
    const candidates=[el.getAttribute('data-created-at'),el.getAttribute('data-resume-created-at')];
    for(const node of el.querySelectorAll('[data-resume-created-at],[itemprop="dateCreated"],[data-qa="resume-created-at"],[data-qa="resume-created"],time[data-created-at],time[aria-label^="Создано"]')){
      candidates.push(node.getAttribute('data-resume-created-at')||node.getAttribute('data-created-at')||
        node.getAttribute('datetime')||node.getAttribute('content')||node.innerText);
    }
    for(const line of el.innerText.split('\n')){
      const match=/^(?:резюме\s+)?(?:создан[оа]?|дата создания(?: резюме)?)\s*:?\s*(\d{1,2}(?:\.\d{1,2}\.|\s+[а-я]+\s+)\d{4}|\d{4}-\d\d-\d\d)(?=\s|,|$)/iu.exec(line.trim());
      if(match)candidates.push(match[1]);
    }
    return candidates.filter(Boolean);
  });
  const dates=new Set(labels.map(creationDate).filter(Boolean));
  if(dates.size===1)return [...dates][0];
}

export function sameList(before,after){
  return before.length===after.length&&before.every(row=>after.some(item=>item.id===row.id&&item.title===row.title));
}

// A successful delete can precede a fresh listing. Only repeat the read.
// A different change, an expired login or a second failure stops publication.
export async function verifyRemoval(read,before,survivors){
  let rows;
  try{
    rows=await read();
  }catch(error){
    if(error.message==='login')throw error;
  }
  if(!rows||sameList(before,rows))rows=await read();
  if(!sameList(survivors,rows))throw Error('list changed');
  return rows;
}

export async function offerRemoval(state,rows,{id,title,about,vacancy},page){
  const choices=[];
  for(const row of rows){
    if(row.id===id)continue;
    const created=await cardDate(row.card);
    choices.push({id:row.id,title:row.title,created,key:randomUUID()});
  }
  const dated=choices.every(item=>item.created);
  if(dated)choices.sort((a,b)=>a.created.localeCompare(b.created));
  const suggested=dated&&choices[0].created!==choices[1].created?choices[0].id:null;
  state.removal={id,title,about,vacancy,choices,page,expires:Date.now()+300000};
  return {state:'limit',choices,suggested};
}

// A confirmation is single-use, even when navigation or publication fails.
export function consumeRemoval(state,data){
  const offer=state.removal;
  delete state.removal;
  if(!offer||Date.now()>=offer.expires||data.confirmRemoval!==true||data.consent!==true||
    !['id','title','about','vacancy'].every(key=>offer[key]===data[key]))return;
  return offer.choices.find(row=>row.id!==data.id&&row.id===data.removeId&&row.key===data.removalKey);
}

const deleteLabel=/^Удалить(?: резюме)?$/iu;
const buttons=(root,name)=>root.getByRole('button',{name}).or(root.getByRole('menuitem',{name})).or(root.getByRole('link',{name}));

// Only work on the selected resume's own detail page. Never use an ordinal
// in the list or a title alone as the identity of a destructive action.
export async function deleteSelected(page,state,target,{load,onHH}){
  const path='/resume/'+target.id;
  const origin=onHH(page).origin;
  await load(page,origin+path);
  const heading=page.getByRole('heading',{name:target.title,exact:true});
  await heading.waitFor({timeout:10000});
  const correctPage=()=>page.url()===origin+path;
  if(!correctPage())throw Error('wrong resume');
  let remove=buttons(page,/^Удалить резюме$/iu);
  if(!await remove.isVisible()){
    const menu=buttons(page,/^(?:Ещё|Еще|Действия|Другие действия|Действия с резюме|Меню резюме)$/iu)
      .or(page.locator('button[data-qa="resume-actions"],button[data-qa="resume-more-actions"]'));
    if(await buttons(page,deleteLabel).count())throw Error('ambiguous delete control');
    if(await menu.count()){
      await menu.click({timeout:4000});
      remove=buttons(page,deleteLabel);
    }else{
      // On narrow hh.ru pages the unlabelled three-dot button and download
      // share a toolbar. Keyboard activation also works under the cookie notice.
      const toolbar=page.locator('button[data-qa="resume-download-button"]:visible')
        .locator('xpath=ancestor::div[count(.//button)=2][1]');
      const more=toolbar.locator('button:not([data-qa]):has(svg):visible')
        .and(page.getByRole('button',{name:'',exact:true}));
      if(!correctPage()||await more.locator('svg path').count()!==3)throw Error('unknown menu');
      await more.press('Enter',{timeout:4000});
      remove=page.locator('button[data-qa="resume-delete-button"]').and(page.getByRole('button',{name:deleteLabel}));
    }
  }
  await remove.waitFor({timeout:4000});
  if(!correctPage()||!await heading.isVisible())throw Error('wrong resume');
  const checkAction=async control=>{
    const href=await control.getAttribute('href');
    if(href){
      const link=new URL(href,page.url());
      if(link.origin!==origin||link.search||
         ![path,path+'/delete',path+'/delete/'].includes(link.pathname))throw Error('unverified link');
    }
    if(!correctPage())throw Error('wrong resume');
  };
  await checkAction(remove);
  let accepted=false;
  const deletion=/удалить (?:это |данное |ваше )?резюме|удаление резюме|резюме будет удалено/iu;
  const confirm=async dialog=>{
    if(!accepted&&dialog.type()==='confirm'&&correctPage()&&deletion.test(dialog.message())){
      accepted=true;
      await dialog.accept();
    }else await dialog.dismiss();
  };
  const handle=dialog=>void confirm(dialog).catch(()=>{});
  state.deleting=true;
  page.on('dialog',handle);
  try{
    await remove.click({timeout:5000});
    const modal=page.locator('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]')
      .filter({visible:true,hasText:deletion});
    if(!accepted&&correctPage()&&await modal.waitFor({timeout:3000}).then(()=>true,()=>false)){
      if(!correctPage()||accepted)throw Error('wrong resume');
      const confirmation=buttons(modal,deleteLabel).or(modal.getByRole('button',{name:'Удалить навсегда',exact:true}));
      await checkAction(confirmation);
      await confirmation.click({timeout:4000});
    }
    // Allow hh.ru to finish the write; the caller checks all survivors anew.
    await page.waitForURL(u=>u.pathname==='/applicant/resumes/',{timeout:5000}).catch(()=>{});
  }finally{
    page.off('dialog',handle);
    delete state.deleting;
  }
}
