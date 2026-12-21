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
  setInterval(){},clearTimeout,performance};
vm.runInNewContext(source.replace(/^import .*;$/gm,''),sandbox);
await new Promise(resolve=>setImmediate(resolve));
assert.equal(get('model').value,'mimo-v2.6:9b-q4_K_M');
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
