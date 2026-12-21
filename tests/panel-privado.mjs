// Prueba de los eventos del panel con un DOM y un servicio de chat simulados.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {randomUUID,webcrypto} from 'node:crypto';
const root=new URL('../',import.meta.url);
const html=fs.readFileSync(new URL('privado.html',root),'utf8');
const elements=new Map();
for(const [,id] of html.matchAll(/\bid="([^"]+)"/g)){
  elements.set(id,{value:'',append(){},replaceChildren(){}});
}
const get=id=>elements.get(id), form={}, listeners={}, requests=[];
get('model').value='mimo-v2.6:9b-q4_K_M'; get('ctx').value='65536';
const window={addEventListener:(key,fn)=>listeners[key]=fn};
const document={getElementById:get,createTextNode:String,createElement:()=>({append(){}}),
  querySelector:q=>q==='form'?form:{content:'session'},addEventListener(){}};
let store={version:'',blob:''};
get('vault').close=()=>{};
let slow=false,fail=false;
async function fetch(path,options){
  assert.equal(options.headers['X-Ultron'],'session');
  requests.push({path,options});
  if(path==='/memoria'){
    const d=JSON.parse(options.body);
    if(d.blob)store={version:randomUUID(),blob:d.blob};
    return {ok:true,json:async()=>store};
  }
  if(path==='/cancel')return;
  if(path==='/modelos')return {ok:true,json:async()=>({models:[
    {name:'mimo-v2.6:9b-q4_K_M',contexts:[8192,65536,98304]},
    {name:'prueba:4b',contexts:[8192,16384]}]})};
  if(path==='/cargar')return {ok:true,json:async()=>({loaded:'prueba:4b'})};
  assert.equal(path,'/chat');
  if(slow)return new Promise((_,reject)=>options.signal.addEventListener('abort',()=>reject(Error('abort'))));
  return {ok:!fail,status:fail?404:200,json:async()=>({text:'ok'})};
}
const source=fs.readFileSync(new URL('privado.js',root),'utf8');
const sandbox={document,window,fetch,TextEncoder,TextDecoder,crypto:webcrypto,atob,btoa,confirm:()=>true,
  Option:class{},AbortController,NeuralOrb:{create:()=>({})},OrbParams:class{},requestAnimationFrame(){},
  setInterval(){},clearInterval,clearTimeout,performance};
vm.runInNewContext(source.replace(/^import .*;$/gm,''),sandbox);
await new Promise(resolve=>setImmediate(resolve));
assert.equal(get('model').value,'mimo-v2.6:9b-q4_K_M');
assert.equal(get('voice').textContent,'ULTRON ACTIVO');
vm.runInContext('speak=false;voiceLabel()',sandbox);
function ask(){get('msg').value='hola';return form.onsubmit({preventDefault(){}});}
for(let i=0;i<7;i++)await ask();
const sent=JSON.parse(requests.at(-1).options.body);
assert.equal(sent.messages.length,13);assert.equal(sent.ctx,65536);
slow=true;
const pending=ask();listeners.keydown({key:'Escape'});await pending;
assert.equal(requests.at(-1).path,'/cancel');
assert.equal(requests.at(-1).options.headers['X-Request-ID'],requests.at(-2).options.headers['X-Request-ID']);
slow=false;fail=true;await ask();assert.equal(get('msg').value,'hola');
get('clear').onclick();fail=false;await ask();
assert.equal(JSON.parse(requests.at(-1).options.body).messages.length,1);
get('model').value='prueba:4b';get('model').onchange();
assert.equal(get('ctx').value,'16384');
await get('load').onclick();
assert.equal(get('status').textContent,'Modelo cargado');
assert.deepEqual(JSON.parse(requests.at(-1).options.body),{model:'prueba:4b',ctx:16384});
await get('reload').onclick();await ask();
assert.equal(JSON.parse(requests.at(-1).options.body).model,'prueba:4b');
console.log('Panel OK: historial, contexto, cancelación, fallo local y borrado.');
async function unlock(pass='prueba sintética larga'){
  get('pass').value=get('repeat').value=pass;
  await get('unlock').onclick();
}
await unlock();await get('saveChat').onclick();
assert.ok(store.blob.length>64);assert.ok(!store.blob.includes('hola'));
get('clear').onclick();await unlock('contraseña distinta');
assert.equal(get('unlocked').hidden,true);
await unlock();assert.equal(get('unlocked').hidden,false);
get('saved').value='0';get('resume').onclick();
assert.equal(vm.runInContext('history.length',sandbox),4);
assert.equal(vm.runInContext("rank([{turns:[{content:'café'}]}],'cafe')[0].text",sandbox),'café');
vm.runInContext("attached=rank(copies,'hola')[0].text",sandbox);
await ask();assert.equal(JSON.parse(requests.at(-1).options.body).reference,'hola');
await ask();assert.equal(JSON.parse(requests.at(-1).options.body).reference,'');
await get('forget').onclick();get('lock').onclick();await unlock();
assert.equal(vm.runInContext('copies.length',sandbox),0);
console.log('Memoria OK: cifrado, apertura, recuperación, referencia única y borrado.');
const packets=new TextEncoder().encode('{"delta":"Sí"}\n{"text":"Sí"}\n');
let received='';
sandbox.res=new Response(new ReadableStream({start(c){
  for(const byte of packets)c.enqueue(Uint8Array.of(byte));
  c.close();
}}));
sandbox.collect=s=>{received+=s;};
assert.equal((await vm.runInContext('readStream(res,collect)',sandbox)).text,'Sí');
assert.equal(received,'Sí');
sandbox.res=new Response('{"delta":"partial"}\n');
await assert.rejects(vm.runInContext('readStream(res,collect)',sandbox),/incomplete/);
let submitted=0;
let clock=0,level=0;
class MicContext{
  state='running';
  createAnalyser(){return {getFloatTimeDomainData(buffer){buffer.fill(level);}};}
  createMediaStreamSource(){return {connect(){}};}
  close(){}
}
function tick(ms,value){clock+=ms;level=value;sandbox.tick();}
form.requestSubmit=()=>submitted++;
get('msg').focus=()=>{};
get('engine').value='hex';get('sendMode').value='direct';
Object.assign(sandbox,{
  Blob,DataView,setTimeout,performance:{now:()=>clock},
  setInterval(fn){sandbox.tick=fn;return 7;},clearInterval(){sandbox.tick=null;},
  navigator:{mediaDevices:{getUserMedia:async()=>({getTracks:()=>[],getAudioTracks:()=>[{readyState:"live",label:"P40i"}]})}},
  AudioContext:MicContext,
  MediaRecorder:class{
    start(){this.state='recording';this.onstart();this.ondataavailable({data:new Blob(['wav'])});}
    stop(){this.state='inactive';sandbox.done=this.onstop();}
  },
  OfflineAudioContext:class{async decodeAudioData(){return {getChannelData:()=>new Float32Array([0,-1,1])};}},
  fetch:async(path,opts)=>{
    assert.equal(path,'/voz');assert.equal(opts.body.type,'audio/wav');
    const data=new DataView(await opts.body.arrayBuffer());
    assert.equal(data.getUint32(24,true),16000);assert.equal(data.byteLength,50);
    return {ok:true,json:async()=>({text:'voz local'})};
  }
});
async function record(text){
  get('msg').value=text;get('msg').maxLength=8000;
  await get('mic').onclick();tick(40,.02);await get('mic').onclick();await sandbox.done;
}
await record('');assert.equal(submitted,1);
await record('borrador');assert.equal(submitted,1);assert.equal(get('msg').value,'borrador voz local');
get('sendMode').value='review';await record('');assert.equal(submitted,1);
console.log('Voz y flujo OK: WAV, envío directo, borrador, revisión y cortes UTF-8.');
get('sendMode').value='direct';get('msg').value='';
await get('mic').onclick();tick(200,0);
assert.doesNotMatch(get('status').textContent,/Escuchando/);
tick(40,.02);tick(40,.02);tick(40,.02);
assert.match(get('status').textContent,/Escuchando/);
assert.equal(get('device').textContent,'P40i');tick(800,0);tick(40,.02);tick(999,0);
assert.equal(submitted,1);tick(1,0);await sandbox.done;
assert.equal(submitted,2);
get('msg').value='';await get('mic').onclick();tick(12000,0);
assert.equal(submitted,2);assert.equal(sandbox.tick,null);assert.equal(get('msg').value,'');
await get('mic').onclick();tick(40,.02);vm.runInContext('cancel()',sandbox);
assert.equal(sandbox.tick,null);assert.equal(submitted,2);
console.log('Inicio de captura, pausa, reanudación, silencio y cancelación OK.');
const originalFetch=sandbox.fetch;
sandbox.fetch=async(path,opts)=>{
  assert.equal(path,'/pausa');assert.equal(opts.body,'600');return {ok:true};
};
get('delay').value='600';get('delay').onchange();await vm.runInContext('preference',sandbox);
assert.equal(get('delayLabel').textContent,'0,6 s');
sandbox.fetch=originalFetch;
await get('mic').onclick();tick(40,.02);tick(40,.02);tick(40,.02);
tick(599,0);assert.equal(submitted,2);tick(1,0);await sandbox.done;assert.equal(submitted,3);
const phrases=[],sources=[];
get('rate').value='1';get('level').value='100';
sandbox.AudioContext=class{
  state='running';currentTime=0;
  createGain(){return {gain:{},connect(){}};}
  createBuffer(ch,len,hz){
    assert.equal(hz,24000);
    return {copyToChannel(){},duration:len/hz};
  }
  createBufferSource(){
    const node={start(t){this.at=t;},stop(){this.stopped=true;},connect(){}};
    sources.push(node);return node;
  }
};
sandbox.fetch=async(path,opts)=>{
  assert.equal(path,'/tts');phrases.push(JSON.parse(opts.body));
  return {ok:true,arrayBuffer:async()=>new Float32Array(24000).buffer};
};
vm.runInContext("const sampleReader=reader(epoch);sampleReader.feed('Hola. Segunda ')",sandbox);
await new Promise(resolve=>setImmediate(resolve));
assert.deepEqual(phrases,[{text:'Hola.',speed:1}]);
const finished=vm.runInContext("sampleReader.finish('frase.')",sandbox);
await new Promise(resolve=>setImmediate(resolve));
assert.equal(phrases[1].text,'Segunda frase.');
assert.equal(sources[1].at,1);
listeners.keydown({key:'Escape'});await finished;
assert.ok(sources.every(s=>s.stopped));
console.log('Alex OK: lectura progresiva, velocidad, orden y parada.');
assert.equal(vm.runInContext("command('Ultrón, abre la calculadora.')",sandbox),'calculadora');
assert.equal(vm.runInContext("command('abre paint y borra mis archivos')",sandbox),null);
assert.equal(vm.runInContext("command('no abras la calculadora')",sandbox),null);
assert.equal(vm.runInContext("command('sube el volumen')",sandbox),'sube el volumen');
const calls=[];
const key='a'.repeat(64);
sandbox.fetch=async path=>path==='/modo-piloto'?{ok:true,json:async()=>({key})}:{ok:true,json:async()=>({apps:[]})};
get('pilot').checked=true;get('pilot').onchange();await vm.runInContext('appScan',sandbox);
sandbox.fetch=async(path,opts)=>{
  assert.equal(path,'/piloto');
  assert.equal(opts.headers['X-Piloto'],key);
  const data=JSON.parse(opts.body);calls.push(data);
  return {ok:true,json:async()=>({...data,result:155,verified:true,executed:'Abrir Calculadora'})};
};
sandbox.confirm=()=>{assert.fail('No debe solicitar aprobación');};
get('pilot').checked=true;
for(const text of ['Abre la calculadora','Ahora el calculador y suma a cincuenta y cinco más cien',
  'Abre la calculadora y suma 55 + 100.', 'En la calculadora multiplica doce por cuatro']){
  get('msg').value=text;await form.onsubmit({preventDefault(){}});
}
assert.deepEqual(calls,[{action:'calculadora'},{expression:'55+100',open:true},
  {expression:'55+100',open:true},{expression:'12*4',open:false}]);
get('msg').value='Abre la calculadora y suma 2 más 3 y abre paint';
await form.onsubmit({preventDefault(){}});
assert.equal(calls.length,4);
console.log('Piloto OK: ejecución directa, dictado y rechazo de órdenes ambiguas.');
const events=[];
get('sendMode').value='direct';
sandbox.AudioContext=MicContext;
sandbox.fetch=async(path,opts)=>{
  events.push(path);
  if(path==='/aplicaciones')return {ok:true,json:async()=>({apps:['Foxmail','Prueba Nueva']})};
  if(path==='/voz')return {ok:true,json:async()=>({text:opts.headers['X-Ultron-ASR']==='parakeet'?'Abre Fox Mail.':'Abre Poy'})};
  assert.equal(path,'/piloto');
  assert.deepEqual(JSON.parse(opts.body),{installed:'Foxmail'});
  return {ok:true,json:async()=>({executed:'Abrir Foxmail'})};
};
get('scanApps').onclick();await vm.runInContext('appScan',sandbox);
assert.equal(vm.runInContext("findApp('Abre Poy')",sandbox),null);
assert.equal(vm.runInContext("findApp('Abre prueba-nueva').installed",sandbox),'Prueba Nueva');
await record('');assert.equal(get('msg').value,'Abre Fox Mail.');
await form.onsubmit({preventDefault(){}});
get('msg').value='Abre Poy';await form.onsubmit({preventDefault(){}});
assert.deepEqual(events,['/aplicaciones','/voz','/voz','/piloto']);
for(const text of ['Listo, abre Foxmail y muéstrame los últimos correo.', 'Ultrón, abre Fox Mail y muestra la bandeja de entrada']){
  sandbox.fetch=async(path,opts)=>{
    events.push(path);
    assert.deepEqual(JSON.parse(opts.body),{installed:'Foxmail',inbox:true});
    return {ok:true,json:async()=>({inbox:true})};
  };
  get('msg').value=text;await form.onsubmit({preventDefault(){}});
}
assert.deepEqual(events.slice(4),['/piloto','/piloto']);
assert.equal(vm.runInContext("pickCommand('no abras Foxmail')",sandbox),null);
assert.equal(vm.runInContext("pickCommand('abre Foxmail y borra todo')",sandbox),null);
console.log('Catálogo local y segunda transcripción OK.');
const spoken=[],preferences=[];
sandbox.fetch=async(path,opts)=>{
  if(path==='/silencio'){preferences.push(opts.body);return {ok:true};}
  if(path==='/piloto')return {ok:true,json:async()=>({executed:'Abrir Foxmail'})};
  if(path==='/chat')return {ok:true,json:async()=>({text:'Hola, Cris.'})};
  assert.equal(path,'/tts');spoken.push(JSON.parse(opts.body).text);
  return {ok:true,arrayBuffer:async()=>new Float32Array(24000).buffer};
};
get('voice').onclick();
await vm.runInContext('preference',sandbox);
get('msg').value='Abre Fox Mail';
const openingApp=form.onsubmit({preventDefault(){}});
await new Promise(resolve=>setImmediate(resolve));
assert.equal(spoken[0],'Abriendo Foxmail.');
sources.at(-1).onended();await openingApp;
const chatVoice=ask();
await new Promise(resolve=>setImmediate(resolve));
assert.equal(spoken[1],'Hola, Cris.');
sources.at(-1).onended();await chatVoice;
get('voice').onclick();
await vm.runInContext('preference',sandbox);
assert.deepEqual(preferences,['false','true']);
await ask();assert.equal(spoken.length,2);
console.log('Voz inicial, lectura del Piloto y del chat y silencio OK.');
