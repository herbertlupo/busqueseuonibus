export function bindSuggestions({input,box,lookup,select,changed=()=>{},status=()=>{},delay=300,recent=()=>[],local=async()=>[],manualSearch=null}){
 let seq=0,timer=null,items=[],active=-1;
 box.classList.add('address-suggestions');box.setAttribute('role','listbox');box.hidden=true;
 input.setAttribute('role','combobox');input.setAttribute('aria-autocomplete','list');input.setAttribute('aria-controls',box.id);input.setAttribute('aria-expanded','false');
 function hide(){box.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');}
 function cancel(){++seq;clearTimeout(timer);items=[];active=-1;box.replaceChildren();hide();}
 function choose(p){cancel();input.value=p.name;select(p);}
 function highlight(i){active=i;[...box.children].forEach((b,j)=>b.setAttribute('aria-selected',String(i===j)));if(i>=0){input.setAttribute('aria-activedescendant',box.children[i].id);box.children[i].scrollIntoView({block:'nearest'});}}
 function render(found){
  items=found.slice(0,7);active=-1;box.replaceChildren();input.removeAttribute('aria-activedescendant');
  for(const [i,p] of items.entries()){
   const b=document.createElement('button');b.type='button';b.className='address-option';b.id=box.id+'-'+i;b.setAttribute('role','option');b.setAttribute('aria-selected','false');
   const mark=document.createElement('span');mark.className='suggestion-pin';mark.setAttribute('aria-hidden','true');mark.textContent=p.recent?'↶':'⌖';
   const text=document.createElement('span'),title=document.createElement('b');title.textContent=p.title||p.name;text.append(title);
   if(p.subtitle||p.recent){const small=document.createElement('small');small.textContent=p.subtitle||'Recente';text.append(small);}
   b.append(mark,text);b.addEventListener('pointerdown',e=>e.preventDefault());b.onclick=()=>choose(p);box.append(b);
  }
  if(items.length){box.hidden=false;input.setAttribute('aria-expanded','true');}else hide();
 }
 async function search(manual=false){
  cancel();const q=input.value.trim(),n=seq,current=()=>n===seq&&input.value.trim()===q;
  if(q.length<3){render(recent(q));if(manual&&!items.length)status('Digite pelo menos 3 caracteres.');return;}
  const initial=recent(q);if(initial.length)render(initial);status(initial.length?'':'Buscando…');
  let localRows=[],remoteDone=false;
  const fallback=Promise.resolve().then(()=>local(q)).then(found=>{localRows=found;if(current()&&!remoteDone&&!initial.length&&found.length){render(found);status('');}return found;}).catch(()=>[]);
  try{
   const found=await lookup(q,manual);remoteDone=true;
   if(!current())return;
   if(found.length){render(found);status('');return;}
   await fallback;if(!current())return;render(initial.length?initial:localRows);status(items.length?'':'Nenhum endereço encontrado.');
  }catch(e){remoteDone=true;await fallback;if(current()){render(initial.length?initial:localRows);status(items.length?'':e.message||'Não foi possível buscar endereços.');}}
 }
 input.addEventListener('focus',()=>{if(!input.value.trim())render(recent(''));});
 input.addEventListener('input',()=>{changed();cancel();status('');const q=input.value.trim();render(recent(q));if(q.length>=3)timer=setTimeout(()=>search(),delay);});
 input.addEventListener('keydown',e=>{
  if(e.key==='Escape'){cancel();return;}
  if(e.key==='Enter'){e.preventDefault();if(!box.hidden&&active>=0)choose(items[active]);else if(manualSearch)manualSearch();else search(true);return;}
  if(!box.hidden&&items.length&&['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();highlight(e.key==='ArrowDown'?(active+1)%items.length:(active<=0?items.length-1:active-1));}
 });
 document.addEventListener('pointerdown',e=>{if(e.target!==input&&!box.contains(e.target))cancel();});
 return {search,cancel};
}
