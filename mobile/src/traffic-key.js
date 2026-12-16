// The probe uses a fixed area in São Paulo, independent of device location.
const probe=[{points:[[-23.56,-46.66],[-23.55,-46.65]]}];
const storageKey='bso.tomtom.incidents.v1';

export function trafficKeyStore(preferences,validate){
 let current='';
 return {
  value:()=>current,
  async load(){
   const result=await preferences.get({key:storageKey});
   current=result.value||'';
  },
  async save(input){
   const candidate=input.trim();
   if(!candidate||/\s/.test(candidate))throw Error('Confira a chave e tente novamente.');
   try{await validate(candidate,probe);}
   catch(error){
    const status=error?.status;
    if(status===401||status===403)throw Error('A TomTom recusou o acesso. Confira a chave e a permissão para Traffic Incidents.');
    if(status===429)throw Error('Limite de consultas atingido. Tente mais tarde.');
    throw Error('Não foi possível validar na TomTom. Verifique a conexão e tente novamente.');
   }
   await preferences.set({key:storageKey,value:candidate});
   current=candidate;
  },
  async remove(){
   await preferences.remove({key:storageKey});
   current='';
  }
 };
}

export function bindTrafficKey(options,store,changed){
 const field=options.querySelector('input');
 const save=document.createElement('button'),remove=document.createElement('button'),note=document.createElement('p');
 note.setAttribute('role','status');
 for(const button of [save,remove]){button.type='button';button.className='btn ghost small';}
 save.textContent='Testar e salvar';remove.textContent='Remover chave';
 options.append(save,remove,note);
 const message=()=>store.value()?'TomTom ativada neste aparelho.':'TomTom desativada.';
 async function run(action){
  field.disabled=save.disabled=remove.disabled=true;
  note.textContent=action==='save'?'Verificando acesso à TomTom…':'Aguarde…';
  try{
   if(action==='load')await store.load();
   if(action==='save')await store.save(field.value);
   if(action==='remove')await store.remove();
   field.value='';
   note.textContent=action==='save'?'Chave validada e salva neste aparelho.':message();
   if(action!=='load'||store.value())changed();
  }catch(e){
   note.textContent=(action==='save'&&e.message?.match(/^(Confira|A TomTom|Limite|Não foi possível validar)/)?e.message:'Falha no armazenamento local.')+' '+message();
  }finally{
   field.disabled=save.disabled=remove.disabled=false;
   remove.hidden=!store.value();
   field.placeholder=store.value()?'Substituir chave':'Chave da API TomTom';
  }
 }
 save.onclick=()=>run('save');
 remove.onclick=()=>run('remove');
 run('load');
}
