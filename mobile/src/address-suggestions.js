export function bindSuggestions({input,box,lookup,select,changed=()=>{},status=()=>{},delay=450}){
 let seq=0,timer=null,items=[],active=-1;
 box.classList.add('address-suggestions');box.setAttribute('role','listbox');box.hidden=true;
 input.setAttribute('role','combobox');input.setAttribute('aria-autocomplete','list');input.setAttribute('aria-controls',box.id);input.setAttribute('aria-expanded','false');
 function hide(){box.hidden=true;input.setAttribute('aria-expanded','false');input.removeAttribute('aria-activedescendant');}
 function cancel(){++seq;clearTimeout(timer);items=[];active=-1;box.replaceChildren();hide();}
 function choose(p){cancel();input.value=p.name;select(p);}
 function highlight(i){active=i;[...box.children].forEach((b,j)=>b.setAttribute('aria-selected',String(i===j)));if(i>=0){input.setAttribute('aria-activedescendant',box.children[i].id);box.children[i].scrollIntoView({block:'nearest'});}}
 async function search(manual=false){
  cancel();const q=input.value.trim(),n=seq;
  if(q.length<3){if(manual)status('Digite pelo menos 3 caracteres.');return;}
  status('Buscando…');
  try{const found=await lookup(q,manual);if(n!==seq||input.value.trim()!==q)return;items=found.slice(0,7);status(items.length?'': 'Nenhum endereço encontrado.');
   for(const [i,p] of items.entries()){
    const b=document.createElement('button');b.type='button';b.className='address-option';b.id=box.id+'-'+i;b.setAttribute('role','option');b.setAttribute('aria-selected','false');
    const mark=document.createElement('span');mark.className='suggestion-pin';mark.setAttribute('aria-hidden','true');mark.textContent='⌖';
    const text=document.createElement('span'),title=document.createElement('b');title.textContent=p.title||p.name;text.append(title);
    if(p.subtitle){const small=document.createElement('small');small.textContent=p.subtitle;text.append(small);}
    b.append(mark,text);b.addEventListener('pointerdown',e=>e.preventDefault());b.onclick=()=>choose(p);box.append(b);
   }
   if(items.length){box.hidden=false;input.setAttribute('aria-expanded','true');}
  }catch(e){if(n===seq)status(e.message||'Não foi possível buscar endereços.');}
 }
 input.addEventListener('input',()=>{changed();cancel();status('');if(input.value.trim().length>=3)timer=setTimeout(()=>search(),delay);});
 input.addEventListener('keydown',e=>{
  if(e.key==='Escape'){cancel();return;}
  if(e.key==='Enter'){e.preventDefault();if(!box.hidden&&active>=0)choose(items[active]);else search(true);return;}
  if(!box.hidden&&items.length&&['ArrowDown','ArrowUp'].includes(e.key)){e.preventDefault();highlight(e.key==='ArrowDown'?(active+1)%items.length:(active<=0?items.length-1:active-1));}
 });
 document.addEventListener('pointerdown',e=>{if(e.target!==input&&!box.contains(e.target))cancel();});
 return {search,cancel};
}
