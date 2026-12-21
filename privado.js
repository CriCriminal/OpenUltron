import {NeuralOrb} from './neuralOrb.js';
import {OrbParams} from './orbStates.js';
import {drawSphere,makeMesh,fire} from './neuralSphere.js';
const el=id=>document.getElementById(id), msg=el('msg'), chat=el('chat');
let phase='idle', history=[], recorder, tracks, timer, epoch=0, request, speak=false;
let since=0, last=0, volume=0, analyser, audio;
const canvas=document.querySelector('canvas'), orb=NeuralOrb.create(canvas), params=new OrbParams();
const g=orb?null:canvas.getContext('2d'), mesh=orb?null:makeMesh();
const states={idle:'idle',listening:'listen',thinking:'normal',speaking:'speak'};
function state(next,label){
  el('engine').disabled=el('sendMode').disabled=next!=='idle';
  el('memBtn').disabled=el('reload').disabled=next!=='idle';
  el('model').disabled=next!=='idle'||!catalog.length;
  el('load').disabled=el('ctx').disabled=next!=='idle'||!el('model').value;
  phase=next; since=performance.now(); el('panel').className='jv jv-'+next;
  el('status').textContent=label;
  el('mic').textContent=next==='idle'?'Hablar':next==='listening'?'Terminar':'Detener';
  el('device').textContent=next==='listening'?'Activo':'Apagado';
  if(mesh) fire(mesh,8,6);
}
const bins=new Uint8Array(128);
function draw(t){
  const w=Math.round(canvas.clientWidth*Math.min(devicePixelRatio,2));
  if(!w)return requestAnimationFrame(draw);
  if(canvas.width!==w)canvas.width=canvas.height=w;
  const dt=Math.min(.1,(t-last)/1000);last=t;
  if(analyser)analyser.getByteFrequencyData(bins);
  const level=analyser?Math.max(...bins)/255:phase==='speaking'?.35+.2*Math.sin(t/100):0;
  volume+=(level-volume)*.25;
  if(orb)orb.render({t:t/1000,dt,params:params.step(states[phase],dt),stateAge:(t-since)/1000,
    amp:phase==='speaking'?volume:0,listen:phase==='listening'?volume:0,sinceWake:99,sinceDone:99,accent:'#ff433d'});
  else {g.clearRect(0,0,w,w);drawSphere(g,mesh,w/2,w*.26,t,volume,'#ff433d');}
  requestAnimationFrame(draw);
}
requestAnimationFrame(draw);
function clock(){el('clock').textContent=new Date().toLocaleTimeString('es-CO');}
clock();setInterval(clock,1000);
function line(role,text){
  const p=document.createElement('p'), b=document.createElement('b');
  b.textContent=role==='user'?'Tú':role==='assistant'?'Ultrón':'Sistema';
  p.className='jv-line jv-'+(role==='assistant'?'ultron':role);
  const node=document.createTextNode(text);
  p.append(b,node);chat.append(p);chat.scrollTop=chat.scrollHeight;
  return node;
}
const session=document.querySelector('meta[name=session]').content;
const headers=id=>({'X-Ultron':session,'X-Request-ID':id});
async function readStream(res,onDelta){
  const reader=res.body.getReader(),decoder=new TextDecoder();
  let pending='';
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)throw Error('incomplete');
      pending+=decoder.decode(value,{stream:true});
      const lines=pending.split('\n');pending=lines.pop();
      for(const row of lines){
        const event=JSON.parse(row);
        if(event.error)throw Error('incomplete');
        if(typeof event.text==='string')return event;
        if(typeof event.delta==='string')onDelta(event.delta);
      }
    }
  }finally{reader.releaseLock();}
}
async function local(path,body,onDelta){
  const job={id:crypto.randomUUID(),controller:new AbortController(),path};
  request=job;
  try{
    const res=await fetch(path,{method:'POST',body,signal:job.controller.signal,redirect:'error',
      credentials:'omit',cache:'no-store',headers:{...headers(job.id),Accept:onDelta?'application/x-ndjson':'application/json'}});
    if(res.ok&&onDelta&&res.headers?.get('content-type')?.startsWith('application/x-ndjson'))
      return await readStream(res,onDelta);
    if(!res.ok)throw new Error(String(res.status));
    return await res.json();
  }finally{if(request===job)request=null;}
}
function release(){
  clearTimeout(timer);tracks?.getTracks().forEach(t=>t.stop());tracks=null;
  analyser=null;audio?.close();audio=null;
}
function cancel(){
  ++epoch;
  if(request){
    if(request.path!=='/voz')fetch('/cancel',{method:'POST',headers:headers(request.id),
      credentials:'omit',redirect:'error',keepalive:true}).catch(()=>{});
    request.controller.abort();
  }
  if(recorder?.state==='recording')recorder.stop();release();
  window.speechSynthesis?.cancel();state('idle','En espera');
}
let catalog=[];
function selection(){
  const spec=catalog.find(item=>item.name===el('model').value);
  const ctx=el('ctx'), preferred=Number(ctx.value)||65536;
  ctx.replaceChildren();
  if(spec){
    for(const n of spec.contexts)ctx.append(new Option((n/1024)+'K',String(n)));
    ctx.value=String(spec.contexts.filter(n=>n<=preferred).pop()||spec.contexts[0]);
    const size=spec.bytes?(spec.bytes/1e9).toFixed(1)+' GB en disco':'';
    el('modelInfo').textContent=[spec.name,spec.quant,size].filter(Boolean).join(' · ');
    el('model').title=spec.name;
  }else{
    el('modelInfo').textContent='Elige un modelo de chat de Ollama.';
  }
  state('idle',spec?'En espera':'Elige un modelo');
}
async function refreshModels(){
  if(phase!=='idle')return;
  const id=++epoch, previous=el('model').value;
  state('thinking','Buscando modelos');
  try{
    const {models}=await local('/modelos','{}');
    if(id!==epoch)return;
    catalog=models;
    const select=el('model');
    select.replaceChildren();
    const absent=previous&&!models.some(m=>m.name===previous);
    if(!models.length||absent)select.append(new Option(models.length?'Elige un modelo':'Sin modelos',''));
    for(const item of models){
      select.append(new Option(item.name,item.name));
    }
    select.value=absent?'':previous||models[0]?.name||'';
    selection();
    if(!models.length)line('system','Instala un modelo de chat GGUF en Ollama y pulsa ↻ para actualizar.');
    else if(absent)line('system','El modelo anterior ya no está disponible. Elige otro para continuar.');
  }catch{
    if(id!==epoch)return;
    catalog=[];
    el('model').replaceChildren(new Option('Ollama sin conexión',''));
    selection();
    state('idle','Revisa Ollama');
    line('system','Inicia Ollama en tu equipo y pulsa ↻ para volver a buscar.');
  }
}
el('reload').onclick=refreshModels;
el('model').onchange=selection;
el('ctx').onchange=()=>state('idle','En espera');
el('load').onclick=async()=>{
  if(phase!=='idle'||!el('model').value)return;
  const id=++epoch;
  state('thinking','Cargando modelo');
  try{
    const {loaded}=await local('/cargar',JSON.stringify({model:el('model').value,ctx:Number(el('ctx').value)}));
    if(id!==epoch)return;
    if(loaded!==el('model').value)throw Error();
    state('idle','Modelo cargado');
  }catch{
    if(id!==epoch)return;
    state('idle','Carga fallida');
    line('system','No se pudo cargar el modelo. Actualiza la lista o prueba con menos contexto.');
  }
};
const voice=()=>window.speechSynthesis?.getVoices().filter(v=>v.localService && /^es[-_]/i.test(v.lang))
  .sort((a,b)=>Number(b.lang==='es-CO')-Number(a.lang==='es-CO'))[0];
el('voice').onclick=()=>{
  speak=!speak;
  if(speak&&!voice()){speak=false;line('system','Instala una voz local en español en Windows.');}
  if(!speak&&phase==='speaking')cancel();
  el('voice').textContent=speak?'Voz local activa':'Voz apagada';
};
window.speechSynthesis?.getVoices();
document.querySelector('form').onsubmit=async e=>{
  e.preventDefault();const text=msg.value.trim();if(!text||phase!=='idle')return;
  if(!el('model').value){line('system','Elige un modelo local antes de enviar.');return;}
  const id=++epoch;msg.value='';line('user',text);state('thinking','Procesando en el equipo');
  const reference=attached;detach();
  let live;
  const turns=[...history,{role:'user',content:text}];
  try{
    const reply=await local('/chat',JSON.stringify({messages:turns,reference,model:el('model').value,ctx:Number(el('ctx').value)}),chunk=>{
      if(id!==epoch)return;
      if(!live){live=line('assistant','');el('status').textContent='Respondiendo';}
      const follow=chat.scrollHeight-chat.scrollTop-chat.clientHeight<50;
      live.appendData(chunk);
      if(follow)chat.scrollTop=chat.scrollHeight;
    });
    const result=reply.text.trim();
    if(id!==epoch)return;
    if(!result)throw Error();
    if(reply.cut){
      turns.splice(0,reply.cut,...reply.prefix);
      el('memory').textContent='Resumen local';
      line('system','Se resumió el contexto anterior. El resumen puede omitir detalles.');
    }
    history=[...turns,{role:'assistant',content:result}];
    if(live)live.data=result;else line('assistant',result);
    const v=speak&&voice();
    if(v){
      const u=new SpeechSynthesisUtterance(result);u.voice=v;u.lang=v.lang;
      u.onend=u.onerror=()=>{if(id===epoch)state('idle','En espera');};
      state('speaking','Hablando');speechSynthesis.speak(u);return;
    }
  }catch(err){
    if(live)live.appendData(' [Respuesta interrumpida]');
    if(id!==epoch)return;
    if(!msg.value)msg.value=text;
    const reasons={'404':'El modelo elegido no está instalado localmente. Revisa ollama list.',
      '429':'Hay otra consulta en curso. Vuelve a intentarlo.',
      '400':'Revisa el tamaño del contexto o borra el chat antes de reducirlo.'};
    line('system',reasons[err.message]||'No se obtuvo respuesta local. Revisa Ollama. No se usó la nube.');
  }
  state('idle','En espera');
};
async function wav(blob){
  const context=new OfflineAudioContext(1,1,16000);
  const decoded=await context.decodeAudioData(await blob.arrayBuffer());
  const samples=decoded.getChannelData(0).subarray(0,480000);
  const bytes=new ArrayBuffer(44+samples.length*2),view=new DataView(bytes);
  const tag=(pos,text)=>[...text].forEach((c,i)=>view.setUint8(pos+i,c.charCodeAt(0)));
  tag(0,'RIFF');tag(8,'WAVEfmt ');tag(36,'data');
  for(const [pos,n] of [[4,bytes.byteLength-8],[16,16],[24,16000],[28,32000],[40,samples.length*2]])
    view.setUint32(pos,n,true);
  for(const [pos,n] of [[20,1],[22,1],[32,2],[34,16]])view.setUint16(pos,n,true);
  samples.forEach((v,i)=>view.setInt16(44+i*2,Math.max(-1,Math.min(1,v))*32767,true));
  return new Blob([bytes],{type:'audio/wav'});
}
async function toggle(){
  if(phase==='listening'){recorder.userFinished=true;recorder.stop();release();state('thinking','Transcribiendo');return;}
  if(phase!=='idle'){cancel();return;}
  const useHex=el('engine').value==='hex';
  const direct=el('sendMode').value==='direct'&&!msg.value&&!attached;
  const id=++epoch;state('thinking','Solicitando micrófono');
  try{
    const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
    if(id!==epoch){stream.getTracks().forEach(t=>t.stop());return;}
    tracks=stream;audio=new AudioContext();analyser=audio.createAnalyser();analyser.fftSize=256;
    audio.createMediaStreamSource(stream).connect(analyser);
    const chunks=[];recorder=new MediaRecorder(stream);
    recorder.ondataavailable=e=>chunks.push(e.data);
    recorder.onstop=async()=>{
      if(id!==epoch)return;
      release();state('thinking','Transcribiendo');
      try{
        const blob=new Blob(chunks);
        const data=useHex?await wav(blob):blob;
        if(id!==epoch)return;
        const {text}=await local('/voz',data);
        if(id!==epoch)return;
        const send=direct&&recorder.userFinished&&!msg.value&&text.trim()&&text.length<=msg.maxLength;
        msg.value=(msg.value+' '+text).trim().slice(0,msg.maxLength);msg.focus();
        state('idle',text?'Revisa y envía':'No detecté voz');
        if(send)document.querySelector('form').requestSubmit();
      }catch{if(id===epoch)state('idle',useHex?'Revisa Hex y Nemotron':'Revisa Whisper local');}
    };
    recorder.start();state('listening',direct?'Escuchando · pulsa para enviar · 30 s':'Escuchando · máximo 30 s');
    timer=setTimeout(()=>{if(phase==='listening'){recorder.stop();release();state('thinking','Transcribiendo');}},30000);
  }catch{if(id===epoch){release();state('idle','Micrófono no disponible');}}
}
el('core').onclick=el('mic').onclick=toggle;
el('clear').onclick=()=>{cancel();lockMemory();history=[];el('memory').textContent='Sin resumir';msg.value='';chat.replaceChildren();};
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!el('vault').open)cancel();});
el('quit').onclick=async()=>{
  if(!confirm('¿Cerrar Ultrón para todas las pestañas? Guarda antes lo que quieras conservar.'))return;
  cancel();
  try{
    const res=await fetch('/salir',{method:'POST',headers:headers(crypto.randomUUID()),
      credentials:'omit',redirect:'error',cache:'no-store',body:''});
    if(!res.ok)throw Error();
    el('clear').click();
    document.body.textContent='Ultrón está cerrado. Puedes cerrar esta pestaña.';
  }catch{line('system','No se confirmó el cierre del servidor local.');}
};
window.addEventListener('pagehide',()=>el('clear').click());
document.addEventListener('visibilitychange',()=>{if(document.hidden&&tracks)cancel();});

refreshModels();

// Solo se conserva el contexto que la persona elige guardar.
const box=el('vault'), utf=new TextEncoder();
let key=null,salt,version='',copies=[],attached='',busy=false,generation=0;
function detach(){attached='';el('detach').hidden=true;}
el('detach').onclick=detach;
function notify(text){el('notice').textContent=text;}
function lockMemory(){
  generation++;key=salt=null;copies=[];version='';detach();
  el('pass').value=el('repeat').value=el('query').value='';
  el('matches').replaceChildren();el('saved').replaceChildren();
  el('locked').hidden=false;el('unlocked').hidden=true;
  notify('Memoria bloqueada · guardado manual');
}
el('lock').onclick=lockMemory;
box.onclose=()=>{el('pass').value=el('repeat').value='';};
box.oncancel=e=>{if(busy)e.preventDefault();};
el('dismiss').onclick=()=>box.close();
el('memBtn').onclick=()=>{
  if(phase!=='idle')return;
  el('query').value=msg.value.slice(0,200);
  if(key)renderCopies();else notify('Guardado manual · sin sincronización');
  box.showModal();
};
function runMemory(job){
  return async()=>{
    if(busy)return;
    busy=true;el('dismiss').disabled=true;
    try{await job(generation);}
    catch{notify('No se pudo abrir o guardar. Revisa la frase y la conexión local.');}
    finally{busy=false;el('dismiss').disabled=false;}
  };
}
function base64(bytes){
  let s='';
  for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(s);
}
el('unlock').onclick=runMemory(async stamp=>{
  const pass=el('pass').value,repeat=el('repeat').value;
  el('pass').value=el('repeat').value='';
  if(pass.length<12)return notify('Usa al menos 12 caracteres.');
  const data=await local('/memoria','{}');
  if(!data.blob&&pass!==repeat)return notify('Para crear la memoria, repite la misma frase.');
  const raw=Uint8Array.from(atob(data.blob),c=>c.charCodeAt(0));
  const seed=data.blob?raw.slice(0,16):crypto.getRandomValues(new Uint8Array(16));
  const material=await crypto.subtle.importKey('raw',utf.encode(pass),'PBKDF2',false,['deriveKey']);
  const secret=await crypto.subtle.deriveKey({name:'PBKDF2',salt:seed,iterations:600000,hash:'SHA-256'},
    material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const items=data.blob?JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt(
    {name:'AES-GCM',iv:raw.slice(16,28)},secret,raw.slice(28)))):[];
  if(stamp!==generation)return;
  key=secret;salt=seed;version=data.version;copies=items;
  el('locked').hidden=true;el('unlocked').hidden=false;
  renderCopies();
});
async function writeCopies(items,stamp){
  const bytes=utf.encode(JSON.stringify(items));
  if(bytes.length>1300000)return notify('Memoria llena. Elimina una copia antes de guardar.');
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,bytes);
  const raw=new Uint8Array(28+encrypted.byteLength);
  raw.set(salt);raw.set(iv,16);raw.set(new Uint8Array(encrypted),28);
  if(stamp!==generation)return;
  const result=await local('/memoria',JSON.stringify({version,blob:base64(raw)}));
  if(stamp!==generation)return;
  if(result.conflict){lockMemory();return notify('Otra pestaña cambió la memoria. Vuelve a abrirla.');}
  version=result.version;copies=items;detach();renderCopies();
}
el('saveChat').onclick=runMemory(async stamp=>{
  if(!key||!history.length)return;
  if(!confirm('¿Guardar una copia cifrada del contexto actual en este equipo?'))return;
  await writeCopies([{date:Date.now(),turns:history.slice()},...copies],stamp);
});
el('forget').onclick=runMemory(async stamp=>{
  const i=Number(el('saved').value);
  if(!copies[i]||!confirm('¿Eliminar la copia seleccionada? El chat abierto se conserva.'))return;
  await writeCopies(copies.filter((_,n)=>n!==i),stamp);
});
el('resume').onclick=()=>{
  const item=copies[Number(el('saved').value)];
  if(busy||!item||((history.length||msg.value)&&!confirm('¿Reemplazar el chat y borrador actuales?')))return;
  detach();history=item.turns.slice();chat.replaceChildren();msg.value='';
  for(const turn of history)line(turn.role,turn.content);
  el('memory').textContent='Copia local';box.close();
};
function title(item,i){return '#'+(i+1)+' · '+new Date(item.date).toLocaleString('es-CO');}
function renderCopies(){
  const select=el('saved');select.replaceChildren();
  copies.forEach((item,i)=>select.append(new Option(title(item,i)+' · '+item.turns[0].content.slice(0,45),String(i))));
  el('forget').disabled=el('resume').disabled=!copies.length;
  el('saveChat').disabled=!history.length;
  notify('Memoria abierta · '+copies.length+' copias · Bloquear descarta el adjunto');
  search();
}
function words(text){
  return text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').match(/[a-z0-9]{2,}/g)||[];
}
// Recuperación léxica con frecuencia inversa por fragmento. Sin otro modelo.
function rank(items,query){
  const terms=[...new Set(words(query))].filter(w=>!['el','la','de','en','los','las','que','un','una','para','del','por'].includes(w));
  if(!terms.length)return [];
  const chunks=[],df=new Map();
  items.forEach((item,i)=>item.turns.forEach(turn=>{
    for(const text of turn.content.match(/[\s\S]{1,600}/gu)||[]){
      const tokens=new Set(words(text)), hits=terms.filter(t=>tokens.has(t));
      hits.forEach(t=>df.set(t,(df.get(t)||0)+1));
      chunks.push({i,text,hits,role:turn.role});
    }
  }));
  for(const c of chunks)c.score=c.hits.reduce((s,t)=>s+Math.log(1+chunks.length/df.get(t)),0);
  return chunks.filter(c=>c.score).sort((a,b)=>b.score-a.score).slice(0,3);
}
function search(){
  const out=el('matches');out.replaceChildren();
  const results=rank(copies,el('query').value);
  if(!results.length&&el('query').value.trim())out.textContent='Sin coincidencias.';
  for(const c of results){
    const p=document.createElement('p'),button=document.createElement('button');
    p.textContent=title(copies[c.i],c.i)+' · '+(c.role==='user'?'Tú':'Ultrón')+'\n'+c.text;
    button.textContent='Adjuntar a la próxima consulta';
    button.onclick=()=>{
      if(busy)return;
      attached=c.text;el('detach').hidden=false;box.close();msg.focus();
    };
    out.append(p,button);
  }
}
el('query').oninput=search;
