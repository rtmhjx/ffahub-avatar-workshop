import assert from 'node:assert/strict';
import test from 'node:test';
import {createRequire} from 'node:module';
import {setImmediate} from 'node:timers/promises';
import panel from '../world/panel.mjs';

test('mounted Cortico panel drops a delayed list and preview across A→B→A', {
  skip:!process.env.WORKSHOP_TEST_JSDOM, timeout:10000
},async t => {
  const {JSDOM}=createRequire(import.meta.url)(process.env.WORKSHOP_TEST_JSDOM);
  const dom=new JSDOM('<!doctype html><body></body>');
  globalThis.document=dom.window.document;
  t.after(()=>{dom.window.close();delete globalThis.document;});
  let version=1,owner='A',hold=false,gotList,sendList,sendPreview;
  const root=document.body,signal=new dom.window.AbortController().signal;
  const mockPack=(title)=>({id:'one',title,author:{name:'作者'},worlds:[],tags:[]});
  const ctx={root,signal,ui:{
    sheet:()=>{const el=document.createElement('section');return {el,body:el};},
    msgline:text=>{const p=document.createElement('p');p.textContent=text;return p;},
    input:()=>document.createElement('input'),
  },async invoke(method,args){
    if (method==='marketUrl') return {url:'https://market.example/',bound:true};
    if (method==='scopeId') return String(version);
    if (method==='bindToken') {version++;owner=args[1];return {bound:true};}
    if (hold) {hold=false;gotList();return new Promise(r=>{sendList=r;});}
    return {items:[mockPack('作品 '+owner)],total:1,viewerId:owner};
  },invokeBinary:()=>new Promise(r=>{sendPreview=r;})};
  await panel.panels.market.mount(ctx);
  const button=label=>Array.from(root.querySelectorAll('button')).find(b=>b.textContent===label);
  const tick = async predicate => {
    for(let i=0; i<50 && !predicate();i++) await setImmediate();
    assert.ok(predicate());
  };
  const pendingPreview=button('查看封面').onclick();
  hold=true;
  const started=new Promise(r=>{gotList=r;});
  const pendingList=button('搜索').onclick();
  await started;
  for(const next of ['B','A']){
    root.querySelector('input[aria-label="FFA 服务令牌"]').value=next;
    button('验证并绑定').click();
    await tick(()=>root.textContent.includes('作品 '+next));
  }
  sendPreview(new Blob(['old']));
  sendList({items:[mockPack('迟到的旧结果')],total:1,viewerId:'A-old'});
  await Promise.all([pendingPreview,pendingList]);
  assert.match(root.textContent,/作品 A/);
  assert.doesNotMatch(root.textContent,/迟到的旧结果|A-old/);
  assert.equal(root.querySelectorAll('img').length,0);
});
