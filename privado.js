import {NeuralOrb} from './neuralOrb.js';
import {OrbParams} from './orbStates.js';
import {drawSphere,makeMesh,fire} from './neuralSphere.js';
const el=id=>document.getElementById(id), msg=el('msg'), chat=el('chat');
let phase='idle', history=[], recorder, tracks, timer, meter, epoch=0, request;
let speak=el('voice').dataset?.muted!=='yes';
let since=0, last=0, volume=0, analyser, audio;
const canvas=document.querySelector('canvas'), orb=NeuralOrb.create(canvas), params=new OrbParams();
const g=orb?null:canvas.getContext('2d'), mesh=orb?null:makeMesh();
const states={idle:'idle',listening:'listen',thinking:'normal',speaking:'speak'};
function state(next,label){
  el('attach').disabled=el('pilot').disabled=el('action').disabled=el('sound').disabled=next!=='idle';
  el('engine').disabled=el('sendMode').disabled=next!=='idle';
  el('memBtn').disabled=el('reload').disabled=next!=='idle';
  el('model').disabled=next!=='idle'||!catalog.length;
  el('load').disabled=el('ctx').disabled=next!=='idle'||!el('model').value;
  phase=next; since=performance.now(); el('panel').className='jv jv-'+next;
  el('status').textContent=label;
  el('mic').textContent=next==='idle'?'Hablar':next==='listening'?'Terminar':'Detener';
  const device=el('device');
  device.textContent=next==='listening'?(tracks?.getAudioTracks()[0]?.label||'Activo'):'Apagado';
  device.title=next==='listening'?device.textContent:'';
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
async function local(path,body,onDelta,extra={}){
  const job={id:crypto.randomUUID(),controller:new AbortController(),path};
  request=job;
  try{
    const res=await fetch(path,{method:'POST',body,signal:job.controller.signal,redirect:'error',
      credentials:'omit',cache:'no-store',headers:{...headers(job.id),...extra,Accept:onDelta?'application/x-ndjson':'application/json'}});
    if(res.ok&&onDelta&&res.headers?.get('content-type')?.startsWith('application/x-ndjson'))
      return await readStream(res,onDelta);
    if(!res.ok)throw new Error(String(res.status));
    return await res.json();
  }finally{if(request===job)request=null;}
}
function release(){
  clearInterval(meter);clearTimeout(timer);tracks?.getTracks().forEach(t=>t.stop());tracks=null;
  analyser=null;audio?.close();audio=null;
}
function cancel(){
  stopReading();++epoch;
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
let playback=null,output,gain;
const windowsVoice=()=>el('reader').value==='windows';
const speed=()=>Number(el('rate').value)||1;
function setVolume(){
  if(gain)gain.gain.value=Number(el('level').value)/100;
  el('amount').textContent=el('level').value+' %';
}
el('level').oninput=setVolume;
el('rate').oninput=()=>{el('pace').textContent=speed().toFixed(2)+'×';};
function prepareAudio(){
  if(!output||output.state==='closed'){
    output=new AudioContext();
    gain=output.createGain();gain.connect(output.destination);setVolume();
  }
  if(output.state!=='running')output.resume().catch(()=>{});
}
function primeVoice(){
  if(!speak||windowsVoice())return;
  try{prepareAudio();}
  catch{line('system','No se pudo iniciar el audio del navegador. El chat seguirá disponible.');}
}
function voiceLabel(){
  const button=el('voice');
  button.textContent=speak?'ULTRON ACTIVO':'Voz apagada';
  button.title=speak?'Silenciar respuestas':'Activar respuestas habladas';
  button.setAttribute?.('aria-pressed',String(speak));
}
voiceLabel();
let preference=Promise.resolve();
const delay=el('delay');
function delayText(){
  return String((Number(delay.value)||1000)/1000).replace('.',',')+' s';
}
delay.oninput=()=>{el('delayLabel').textContent=delayText();};
delay.oninput();
delay.onchange=()=>{delay.oninput();saveVoiceSetting('/pausa',Number(delay.value));};
function rememberMute(){saveVoiceSetting('/silencio',!speak);}
function saveVoiceSetting(path,value){
  const body=JSON.stringify(value);
  preference=preference.then(async()=>{
    const res=await fetch(path,{method:'POST',headers:headers(crypto.randomUUID()),
      credentials:'omit',redirect:'error',cache:'no-store',keepalive:true,body});
    if(!res.ok)throw Error();
  }).catch(()=>line('system','No pude guardar la preferencia de voz para el próximo inicio.'));
}
async function sayNotice(text,id){
  if(!speak||id!==epoch)return false;
  if(windowsVoice())return readWindows(text,id);
  state('speaking','Preparando la voz de Ultrón');
  try{await reader(id).finish(text);}
  catch{line('system','Revisa el audio del navegador en Ajustar voz.');}
  return false;
}
async function notice(message){
  line('system',message);
  if(!speak)return;
  const id=++epoch;
  const reading=await sayNotice(message,id);
  if(id===epoch&&!reading)state('idle','En espera');
}
function stopReading(){
  const part=playback;
  playback=null;
  if(part){
    part.controller.abort();
    for(const source of part.sources)source.stop();
    part.sources.clear();
    part.complete();
  }
}
function reader(id){
  prepareAudio();
  const part={controller:new AbortController(),sources:new Set(),when:0,buffer:'',queue:Promise.resolve()};
  playback=part;
  const ended=new Promise(resolve=>{part.complete=resolve;});
  const active=()=>id===epoch&&playback===part;
  function enqueue(sentence){
    const text=sentence.replace(/[*_`#~]+/g,'').trim();
    if(!text)return;
    part.queue=part.queue.then(async()=>{
      if(!active())return;
      const res=await fetch('/tts',{method:'POST',headers:headers(crypto.randomUUID()),
        credentials:'omit',redirect:'error',cache:'no-store',signal:part.controller.signal,
        body:JSON.stringify({text,speed:speed()})});
      if(!res.ok)throw Error('tts');
      const data=new Float32Array(await res.arrayBuffer());
      if(!active())return;
      if(!data.length)throw Error('tts');
      if(output.state!=='running')throw Error('blocked');
      if(!gain.gain.value)throw Error('muted');
      const buffer=output.createBuffer(1,data.length,24000);
      buffer.copyToChannel(data,0);
      const source=output.createBufferSource();
      source.buffer=buffer;source.connect(gain);
      part.sources.add(source);
      source.onended=()=>{
        part.sources.delete(source);
        if(part.finished&&!part.sources.size)part.complete();
      };
      const start=Math.max(output.currentTime,part.when);
      source.start(start);part.when=start+buffer.duration;
      voiceLabel();state('speaking','Ultrón · hablando');
    }).catch(err=>{
      if(!active())return;
      stopReading();
      voiceLabel();
      state('thinking','Voz no disponible');
      const reason={blocked:'El navegador suspendió el audio. Pulsa Ajustar voz y Probar voz.',
        muted:'El volumen está en cero. Súbelo en Ajustar voz.',
        tts:'No se recibió audio de voz. Revisa KokoroVoz y el modelo FP32.'};
      line('system',reason[err.message]||'No se pudo reproducir la voz. Prueba de nuevo en Ajustar voz.');
    });
  }
  function feed(chunk,final=false){
    if(!active())return;
    part.buffer+=chunk;
    while(part.buffer){
      const match=/[.!?…](?=\s)|\n/.exec(part.buffer);
      let end=match?match.index+1:final?part.buffer.length:0;
      if(part.buffer.length>260&&(!end||end>260)){
        const gap=part.buffer.lastIndexOf(' ',260);
        end=gap>60?gap+1:260;
      }
      if(!end)break;
      enqueue(part.buffer.slice(0,end));part.buffer=part.buffer.slice(end);
    }
  }
  return {feed,async finish(last){
    feed(last,true);
    await part.queue;
    part.finished=true;
    if(part.sources.size)await ended;
    if(active())playback=null;
  }};
}
el('sound').onclick=()=>el('soundBox').showModal();
el('closeSound').onclick=()=>el('soundBox').close();
el('reader').onchange=()=>{
  stopReading();voiceLabel();
  window.speechSynthesis?.cancel();
};
el('testVoice').onclick=async()=>{
  if(phase!=='idle')return;
  el('soundBox').close();
  const id=++epoch;
  const sample='Buenos días, Cris. Soy Ultrón, tu asistente personal. ¿Por dónde quieres que empecemos hoy?';
  if(windowsVoice()){readWindows(sample,id);return;}
  state('speaking','Preparando la voz de Ultrón');
  try{await reader(id).finish(sample);}
  finally{if(id===epoch)state('idle','En espera');}
};
function readWindows(text,id){
  const v=voice();
  if(!v){line('system','No hay voz local de Windows en español.');return false;}
  const u=new SpeechSynthesisUtterance(text);u.voice=v;u.lang=v.lang;
  u.rate=speed();u.volume=Number(el('level').value)/100;
  u.onend=u.onerror=()=>{if(id===epoch)state('idle','En espera');};
  state('speaking','Hablando');speechSynthesis.speak(u);return true;
}
el('voice').onclick=()=>{
  speak=!speak;
  if(speak&&windowsVoice()&&!voice()){
    speak=false;line('system','No hay voz local de Windows en español.');
  }
  primeVoice();
  if(!speak){
    stopReading();
    if(phase==='speaking'){
      if(request?.path==='/chat')state('thinking','Respondiendo');
      else if(windowsVoice())cancel();
    }
  }
  voiceLabel();rememberMute();
};
window.speechSynthesis?.getVoices();
let attachment=null;
const apps=['calculadora','bloc de notas','paint','explorador de archivos','administrador de tareas'];
const media=['sube el volumen','baja el volumen','silencio','reproducir o pausar'];
const numbers=new Map();
const units='cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte veintiuno veintidos veintitres veinticuatro veinticinco veintiseis veintisiete veintiocho veintinueve'.split(' ');
for(let n=0;n<1000;n++){
  const small=n%100;
  const hundreds=['','ciento','doscientos','trescientos','cuatrocientos','quinientos','seiscientos','setecientos','ochocientos','novecientos'][Math.floor(n/100)];
  const tens=['','','','treinta','cuarenta','cincuenta','sesenta','setenta','ochenta','noventa'][Math.floor(small/10)];
  const tail=small<30?units[small]:tens+(small%10?' y '+units[small%10]:'');
  numbers.set(n===100?'cien':[hundreds,small||!n?tail:''].filter(Boolean).join(' '),n);
}
function operand(s){
  return /^\d{1,6}$/.test(s)?Number(s):numbers.get(s);
}
function arithmetic(raw){
  const words=raw.replace(/^(?:haz la suma de|suma|sumar|calcula|calcular|cuanto es|multiplica|divide|resta) (?:a |de )?/,'')
    .replace(/\s*([+*/×÷−-])\s*/g,' $1 ').trim();
  const ops={'mas':'+','+':'+','menos':'-','-':'-','−':'-','por':'*','*':'*','x':'*','×':'*',
    'dividido entre':'/','dividido por':'/','entre':'/','/':'/','÷':'/'};
  if(/^(?:suma|sumar|haz la suma de) /.test(raw))ops.y='+';
  const choices=[];
  for(const [word,op] of Object.entries(ops)){
    const separator=' '+word+' ';
    for(let i=words.indexOf(separator);i>=0;i=words.indexOf(separator,i+1)){
      const a=operand(words.slice(0,i)),b=operand(words.slice(i+separator.length));
      if(a===undefined||b===undefined)continue;
      if(op==='/'&&(!b||a%b))continue;
      const verb=raw.split(' ')[0];
      const required={suma:'+',sumar:'+',resta:'-',divide:'/',multiplica:'*'}[verb];
      if(required&&required!==op)continue;
      choices.push(String(a)+op+b);
    }
  }
  return choices.length===1?choices[0]:null;
}
function requestWords(text){
  return text.trim().replace(/^(?:(?:[¡¿]?(?:listo|ok|vale|bien|hola|oye|ultr[oó]n|por favor))[,!. ]+){1,4}/i,'');
}
function command(text){
  text=requestWords(text);
  const cleaned=text.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').trim()
    .replace(/\s+/g,' ').replace(/^[¿¡]?ultron[, ]+/,'').replace(/^por favor[, ]+/,'')
    .replace(/[, ]+por favor[.!?]?$/,'').replace(/[.!?]+$/,'');
  if(media.includes(cleaned))return cleaned;
  const calc=/^(abre|abrir|inicia|ahora|usa|en) (?:(?:la|el) )?calculadora?(?:(?:[,;.]? (?:y |para )?|,)(.+))?$/.exec(cleaned);
  if(calc){
    if(!calc[2])return 'calculadora';
    const expression=arithmetic(calc[2].trim());
    return expression?{expression,open:!['usa','en'].includes(calc[1])}:{unclear:true};
  }
  if(/^(suma|sumar|calcula|multiplica|divide|resta) /.test(cleaned)){
    const expression=arithmetic(cleaned);
    if(expression)return {expression,open:true};
  }
  const match=/^(?:abre|abrir|inicia) (?:(?:la|el) )?(.+)$/.exec(cleaned);
  return match&&apps.includes(match[1])?match[1]:null;
}
async function pilot(action){
  if(phase!=='idle'||!el('pilot').checked)return;
  if(action.unclear){
    return notice('No reconocí una operación única con dos enteros. Prueba «Abre la calculadora y suma 55 más 100».');
  }
  primeVoice();
  const id=++epoch;let windowsReading=false;
  state('thinking','Piloto · ejecutando en Windows');
  try{
    const data=typeof action==='string'?{action}:action;
    const result=await local('/piloto',JSON.stringify(data),null,{'X-Piloto':pilotKey});
    if(id!==epoch)return;
    if(data.inbox){
      const status=result.inbox?'Seleccioné la bandeja de entrada de Foxmail. Se conserva el orden de tus correos.':
        'Pedí a Windows abrir Foxmail. No pude confirmar una bandeja de entrada única. Selecciona Recibidos en Foxmail.';
      line('system',status);
      windowsReading=await sayNotice(status,id);
    }else if(result.expression){
      const answer=result.expression+' = '+result.result;
      line('system',result.verified?'Verificado en Calculadora · '+answer:
        'Resultado local · '+answer+'. No pude verificar la pantalla. Deja una sola Calculadora abierta en modo Estándar.');
      windowsReading=await sayNotice('El resultado es '+result.result+'.',id);
    }else{
      line('system','Solicitud enviada a Windows · '+result.executed);
      windowsReading=await sayNotice(result.executed.replace(/^Abrir /,'Abriendo ')+'.',id);
    }
  }catch{
    if(id===epoch){
      const message='No se confirmó la acción. Revisa Windows antes de repetirla.';
      line('system',message);windowsReading=await sayNotice(message,id);
    }
  }finally{if(id===epoch&&!windowsReading)state('idle','En espera');}
}
let installedApps=[],appScan=Promise.resolve();
function normalizeName(s){
  return s.toLowerCase().normalize('NFD').replace(/\p{M}/gu,'').replace(/[ ._-]+/g,'');
}
function opening(text){
  return requestWords(text).toLowerCase()
    .replace(/^por favor[, ]+/,'').replace(/[, ]+por favor[.!]?$/,'').replace(/[.!?]+$/,'')
    .match(/^(?:abre|abrir|inicia|ejecuta|[aá]breme)\s+(?:(?:la|el)\s+)?(.{1,120})$/)?.[1];
}
function findApp(text){
  const target=opening(text);
  if(!target)return null;
  const mail=/^(fox\s*mail)[, ]+(?:y |para )(?:mu[eé]strame|mostrarme|mostrar|ens[eé]ñame|ver|muestra|abre) (?:los |mis |la |el )?(?:(?:[uú]ltimos?|recientes?) )?(?:correos?(?: electr[oó]nicos?)?|mensajes?|bandeja de entrada|recibidos)(?: recientes?)?$/.exec(target);
  const key=normalizeName(mail?mail[1]:target);
  if(!key)return null;
  const matches=installedApps.filter(name=>normalizeName(name)===key);
  if(matches.length!==1)return null;
  if(mail)return /^fox *mail$/i.test(matches[0])?{installed:matches[0],inbox:true}:null;
  return {installed:matches[0]};
}
function pickCommand(text){return command(text)||findApp(text);}
async function loadApps(){
  const select=el('action');
  installedApps=[];
  const enabled=el('pilot').checked;
  select.hidden=el('scanApps').hidden=!enabled;
  if(!enabled)return;
  select.replaceChildren(new Option('Buscando aplicaciones…',''));
  el('scanApps').disabled=true;
  try{
    const res=await fetch('/aplicaciones',{method:'POST',headers:{...headers(crypto.randomUUID()),'X-Piloto':pilotKey},
      credentials:'omit',redirect:'error',cache:'no-store',body:'{}'});
    if(!res.ok)throw Error();
    const data=await res.json();
    if(el('pilot').checked)installedApps=data.apps;
  }catch{
    line('system','No pude consultar Inicio. Siguen disponibles los controles básicos.');
  }finally{
    el('scanApps').disabled=false;
    select.replaceChildren(new Option('Elegir acción…',''));
    for(const name of [...apps,...media])select.append(new Option(name,name));
    installedApps.forEach((name,i)=>select.append(new Option(name,'app:'+i)));
  }
}
let pilotKey='',pilotVersion=0;
const pilotSwitch=el('pilot');
pilotSwitch.checked=false;
async function switchPilot(enabled,key=''){
  const res=await fetch('/modo-piloto',{method:'POST',body:JSON.stringify(enabled),
    headers:{...headers(crypto.randomUUID()),'X-Piloto':key},keepalive:true,
    credentials:'omit',redirect:'error',cache:'no-store'});
  if(!res.ok)throw Error();
  if(enabled){
    const value=(await res.json()).key;
    if(!/^[a-f0-9]{64}$/.test(value))throw Error();
    return value;
  }
}
pilotSwitch.onchange=()=>{
  const version=++pilotVersion,old=pilotKey,enabled=pilotSwitch.checked;
  pilotKey='';
  installedApps=[];
  el('action').hidden=el('scanApps').hidden=true;
  appScan=(async()=>{
    try{
      if(old)await switchPilot(false,old);
      if(!enabled||version!==pilotVersion)return;
      const key=await switchPilot(true);
      if(version!==pilotVersion)return await switchPilot(false,key);
      pilotKey=key;
      await loadApps();
    }catch{
      if(version===pilotVersion){
        pilotSwitch.checked=false;
        line('system','No se confirmó el cambio de Piloto. Reinicia Ultrón.');
      }
    }
  })();
};
el('scanApps').onclick=()=>{appScan=appScan.then(loadApps);};
el('action').onchange=()=>{
  const name=el('action').value;el('action').value='';
  if(name)pilot(name.startsWith('app:')?{installed:installedApps[Number(name.slice(4))]}:name);
};
function dropAttachment(){
  attachment=null;el('attach').textContent='+';
  el('preview').removeAttribute?.('src');el('excerpt').textContent='';
  el('filename').textContent='';el('file').value='';
}
function showAttachment(){
  el('preview').hidden=!attachment?.image;
  el('excerpt').hidden=!attachment?.text;
  el('removeFile').hidden=!attachment;
  el('keepFile').textContent=attachment?'Usar en la siguiente consulta':'Cerrar';
  if(!el('files').open)el('files').showModal();
}
function prepareImage(source,width,height){
  if(!catalog.find(m=>m.name===el('model').value)?.vision)throw Error('Elige un modelo con visión.');
  const c=document.createElement('canvas');
  let scale=Math.min(1,1920/Math.max(width,height)),url;
  do{
    c.width=Math.max(1,Math.round(width*scale));c.height=Math.max(1,Math.round(height*scale));
    const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);
    ctx.drawImage(source,0,0,c.width,c.height);
    url=c.toDataURL('image/jpeg',.9);scale*=.8;
  }while(url.length>1399900);
  attachment={image:url.split(',')[1]};el('preview').src=url;
}
el('attach').onclick=showAttachment;
el('removeFile').onclick=()=>{dropAttachment();showAttachment();};
el('files').oncancel=()=>dropAttachment();
el('keepFile').onclick=()=>{
  el('attach').textContent=attachment?'Adjunto':'+';
  el('files').close();msg.focus();
};
el('file').onchange=async()=>{
  const file=el('file').files[0];if(!file)return;
  dropAttachment();
  try{
    if(/^image\/(jpeg|png|webp)$/.test(file.type)){
      if(file.size>12000000)throw Error('La imagen supera 12 MB.');
      const bitmap=await createImageBitmap(file);
      try{prepareImage(bitmap,bitmap.width,bitmap.height);}finally{bitmap.close();}
    }else{
      if(!/\.(txt|md|json|csv)$/i.test(file.name)||file.size>48000)throw Error('Elige texto UTF-8 de hasta 48 KB.');
      const text=new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
      if(!text.trim())throw Error('Archivo vacío.');
      attachment={text};el('excerpt').textContent=text;
    }
    el('filename').textContent=file.name;
  }catch(err){el('filename').textContent=err.message;}
  if(!el('files').open){dropAttachment();return;}
  showAttachment();
};
el('screen').onclick=async()=>{
  dropAttachment();let stream;
  try{
    stream=await navigator.mediaDevices.getDisplayMedia({video:true,audio:false});
    if(!el('files').open)return;
    const video=document.createElement('video');video.muted=true;video.srcObject=stream;
    await Promise.race([video.play(),new Promise((_,reject)=>setTimeout(reject,5000))]);
    prepareImage(video,video.videoWidth,video.videoHeight);
    el('filename').textContent='Captura única · revisa los datos privados';
  }catch{el('filename').textContent='Captura cancelada o no disponible. Revisa el modelo y los permisos.';}
  finally{stream?.getTracks().forEach(track=>track.stop());}
  if(!el('files').open){dropAttachment();return;}
  showAttachment();
};
document.querySelector('form').onsubmit=async e=>{
  e.preventDefault();const text=msg.value.trim();if(!text||phase!=='idle')return;
  primeVoice();
  const canAct=!attachment&&!attached;
  if(canAct&&opening(text)&&el('pilot').checked){
    const stamp=epoch;
    await appScan;
    if(stamp!==epoch||msg.value.trim()!==text||phase!=='idle')return;
  }
  const action=el('pilot').checked&&canAct&&pickCommand(text);
  if(!action&&canAct&&opening(text)){
    line('user',text);
    msg.value='';
    return notice(el('pilot').checked?
      'No identifiqué «'+opening(text)+'». Repite el nombre o selecciona la aplicación en Piloto.':
      'Activa Piloto en Privacidad para abrir aplicaciones.');
  }
  if(action){msg.value='';line('user',text);return pilot(action);}
  if(!el('model').value){line('system','Elige un modelo local antes de enviar.');return;}
  const id=++epoch;msg.value='';line('user',text);state('thinking','Procesando en el equipo');
  const reference=attached;detach();
  const fileData=attachment;dropAttachment();
  let live,spoken;
  const turns=[...history,{role:'user',content:text}];
  try{
    if(speak&&!windowsVoice()){
      try{spoken=reader(id);}catch{line('system','Audio no disponible. Continúo por texto.');}
    }
    const reply=await local('/chat',JSON.stringify({messages:turns,reference,attachment:fileData,model:el('model').value,ctx:Number(el('ctx').value)}),chunk=>{
      if(id!==epoch)return;
      if(!live){live=line('assistant','');el('status').textContent='Respondiendo';}
      const follow=chat.scrollHeight-chat.scrollTop-chat.clientHeight<50;
      live.appendData(chunk);spoken?.feed(chunk);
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
    if(spoken){
      await spoken.finish(live?'':result);
      if(id!==epoch)return;
    }else if(speak&&windowsVoice()&&readWindows(result,id))return;
  }catch(err){
    if(live)live.appendData(' [Respuesta interrumpida]');
    if(id!==epoch)return;
    stopReading();
    if(!msg.value)msg.value=text;
    const reasons={'404':'El modelo elegido no está instalado localmente. Revisa ollama list.',
      '429':'Hay otra consulta en curso. Vuelve a intentarlo.',
      '400':'Comprueba la visión del modelo y el tamaño del adjunto o contexto.'};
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
  primeVoice();
  if(phase==='listening'){recorder.userFinished=true;recorder.stop();release();state('thinking','Transcribiendo');return;}
  if(phase!=='idle'){cancel();return;}
  const useHex=el('engine').value==='hex';
  const direct=el('sendMode').value==='direct'&&!msg.value&&!attached&&!attachment;
  const id=++epoch;state('thinking','Preparando micrófono');
  el('device').textContent='Preparando';
  try{
    audio=new AudioContext();
    if(audio.state==='suspended')await audio.resume();
    if(id!==epoch)return;
    const stream=await navigator.mediaDevices.getUserMedia({audio:true,video:false});
    if(id!==epoch){stream.getTracks().forEach(t=>t.stop());return;}
    tracks=stream;analyser=audio.createAnalyser();analyser.fftSize=2048;
    audio.createMediaStreamSource(stream).connect(analyser);
    const chunks=[],track=stream.getAudioTracks()[0],samples=new Float32Array(analyser.fftSize);
    const capture=recorder=new MediaRecorder(stream);
    function discard(label){
      if(id!==epoch)return;
      cancel();state('idle',label);
    }
    capture.onerror=()=>discard('Error al grabar el audio');
    track.onended=()=>discard('Se desconectó el micrófono');
    recorder.ondataavailable=e=>chunks.push(e.data);
    recorder.onstop=async()=>{
      if(id!==epoch)return;
      release();state('thinking','Transcribiendo');
      try{
        const blob=new Blob(chunks);
        const data=useHex?await wav(blob):blob;
        if(id!==epoch)return;
        let {text}=await local('/voz',data);
        if(id!==epoch)return;
        if(useHex&&direct&&el('pilot').checked&&opening(text)){
          await appScan;
          if(id!==epoch)return;
          if(!pickCommand(text)){
            el('status').textContent='Revisando el nombre con Parakeet';
            try{
              const retry=await local('/voz',data,null,{'X-Ultron-ASR':'parakeet'});
              const next=pickCommand(retry.text);
              if(opening(retry.text)&&(apps.includes(next)||next?.installed))text=retry.text;
            }catch{/* Se conserva la primera transcripción si el modelo no está disponible. */}
          }
        }
        if(id!==epoch)return;
        const send=direct&&capture.userFinished&&!msg.value&&text.trim()&&text.length<=msg.maxLength;
        msg.value=(msg.value+' '+text).trim().slice(0,msg.maxLength);msg.focus();
        state('idle',text?'Revisa y envía':'No detecté voz');
        if(send)document.querySelector('form').requestSubmit();
      }catch{if(id===epoch)state('idle',useHex?'Revisa Hex y Nemotron':'Revisa Whisper local');}
    };
    let started=false,frames=0,lastVoice=null;
    capture.onstart=()=>{started=true;};
    capture.start(100);
    const begin=performance.now();
    meter=setInterval(()=>{
      if(id!==epoch)return;
      const now=performance.now();
      if(lastVoice===null&&now-begin>=12000)return discard('No detecté voz. Inténtalo de nuevo.');
      if(!started||track.muted||track.readyState!=='live'||audio.state!=='running'){
        if(phase==='listening')discard('Se interrumpió el micrófono');
        return;
      }
      analyser.getFloatTimeDomainData(samples);
      let power=0;
      for(const v of samples)power+=v*v;
      const rms=Math.sqrt(power/samples.length);
      if(phase!=='listening'){
        if(!power){
          el('status').textContent='Micrófono abierto · habla para comprobar la señal';
          return;
        }
        state('listening','Escuchando · '+(direct?'envío':'revisión')+' tras '+delayText()+' de silencio');
      }
      if(rms>=0.006){
        if(++frames>=3||lastVoice!==null)lastVoice=now;
      }else{
        frames=0;
        if(lastVoice!==null&&now-lastVoice>=(Number(delay.value)||1000)){
          capture.userFinished=true;
          finish();
        }
      }
    },40);
    function finish(){
      if(id!==epoch||capture.state!=='recording')return;
      capture.stop();release();state('thinking','Transcribiendo');
    }
    timer=setTimeout(()=>{if(id===epoch)finish();},30000);
  }catch{if(id===epoch){release();state('idle','Micrófono no disponible');}}
}
el('core').onclick=el('mic').onclick=toggle;
el('clear').onclick=()=>{cancel();dropAttachment();lockMemory();history=[];el('memory').textContent='Sin resumir';msg.value='';chat.replaceChildren();};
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
window.addEventListener('pagehide',()=>{
  pilotSwitch.checked=false;pilotSwitch.onchange();el('clear').click();
});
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
  detach();dropAttachment();history=item.turns.slice();chat.replaceChildren();msg.value='';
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
