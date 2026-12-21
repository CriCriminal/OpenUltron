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
  el('reload').disabled=next!=='idle';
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
  p.append(b,document.createTextNode(text));chat.append(p);chat.scrollTop=chat.scrollHeight;
}
const session=document.querySelector('meta[name=session]').content;
const headers=id=>({'X-Ultron':session,'X-Request-ID':id});
async function local(path,body){
  const job={id:crypto.randomUUID(),controller:new AbortController(),path};
  request=job;
  try{
    const res=await fetch(path,{method:'POST',body,signal:job.controller.signal,redirect:'error',
      credentials:'omit',cache:'no-store',headers:headers(job.id)});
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
  const turns=[...history,{role:'user',content:text}];
  try{
    const reply=await local('/chat',JSON.stringify({messages:turns,model:el('model').value,ctx:Number(el('ctx').value)}));
    const result=reply.text.trim();
    if(id!==epoch)return;
    if(!result)throw Error();
    if(reply.cut){
      turns.splice(0,reply.cut,...reply.prefix);
      el('memory').textContent='Resumen local';
      line('system','Se resumió el contexto anterior. El resumen puede omitir detalles.');
    }
    history=[...turns,{role:'assistant',content:result}];line('assistant',result);
    const v=speak&&voice();
    if(v){
      const u=new SpeechSynthesisUtterance(result);u.voice=v;u.lang=v.lang;
      u.onend=u.onerror=()=>{if(id===epoch)state('idle','En espera');};
      state('speaking','Hablando');speechSynthesis.speak(u);return;
    }
  }catch(err){
    if(id!==epoch)return;
    if(!msg.value)msg.value=text;
    const reasons={'404':'El modelo elegido no está instalado localmente. Revisa ollama list.',
      '429':'Hay otra consulta en curso. Vuelve a intentarlo.',
      '400':'Revisa el tamaño del contexto o borra el chat antes de reducirlo.'};
    line('system',reasons[err.message]||'No se obtuvo respuesta local. Revisa Ollama. No se usó la nube.');
  }
  state('idle','En espera');
};
async function toggle(){
  if(phase==='listening'){recorder.stop();release();state('thinking','Transcribiendo');return;}
  if(phase!=='idle'){cancel();return;}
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
        const {text}=await local('/voz',new Blob(chunks));
        if(id!==epoch)return;
        msg.value=(msg.value+' '+text).trim().slice(0,msg.maxLength);msg.focus();
        state('idle',text?'Revisa y envía':'No detecté voz');
      }catch{if(id===epoch)state('idle','Revisa Whisper local');}
    };
    recorder.start();state('listening','Escuchando · máximo 30 s');
    timer=setTimeout(()=>{if(phase==='listening')toggle();},30000);
  }catch{if(id===epoch){release();state('idle','Micrófono no disponible');}}
}
el('core').onclick=el('mic').onclick=toggle;
el('clear').onclick=()=>{cancel();history=[];el('memory').textContent='Sin resumir';msg.value='';chat.replaceChildren();};
window.addEventListener('keydown',e=>{if(e.key==='Escape')cancel();});
window.addEventListener('pagehide',()=>el('clear').click());
document.addEventListener('visibilitychange',()=>{if(document.hidden&&tracks)cancel();});

refreshModels();
