// Prueba de los eventos del panel con un DOM y un servicio de chat simulados.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {randomUUID} from 'node:crypto';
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
let slow=false,fail=false;
async function fetch(path,options){
  assert.equal(options.headers['X-Ultron'],'session');
  requests.push({path,options});
  if(path==='/cancel')return;
  assert.equal(path,'/chat');
  if(slow)return new Promise((_,reject)=>options.signal.addEventListener('abort',()=>reject(Error('abort'))));
  return {ok:!fail,status:fail?404:200,json:async()=>({text:'ok'})};
}
const source=fs.readFileSync(new URL('privado.js',root),'utf8');
vm.runInNewContext(source.replace(/^import .*;$/gm,''),{document,window,fetch,crypto:{randomUUID},
  AbortController,NeuralOrb:{create:()=>({})},OrbParams:class{},requestAnimationFrame(){},
  setInterval(){},clearTimeout,performance});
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
console.log('Panel OK: historial, contexto, cancelación, fallo local y borrado.');
