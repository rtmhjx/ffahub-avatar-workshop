import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { mkdtemp, mkdir, writeFile, readFile, rm, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { spawn } from 'node:child_process';
import { pathToFileURL } from 'node:url';
import { setTimeout } from 'node:timers/promises';
import yazl from 'yazl';
import workshop, {marketUrl,marketFolders} from '../world/index.mjs';
import {install,submission} from '../world/files.mjs';
import {botPairing} from '../world/pairing.mjs';

const pack = {manifest:2,api:2,id:'test-avatar',name:{zh:'测试形象'},about:{zh:'用于安装回读'},entry:'figure.js',export:'draw',vocab:[]};
const moduleSource = 'export function draw() { return {}; }';
async function temporary(t) {
  const dir = await mkdtemp(join(tmpdir(),'workshop-test-'));
  t.after(() => rm(dir,{recursive:true,force:true}));
  return dir;
}
async function zip(files) {
  const archive = new yazl.ZipFile();
  for (const [name,data,mode] of files) archive.addBuffer(Buffer.from(data),name,{mode});
  archive.end();
  const chunks=[];
  for await(const chunk of archive.outputStream) chunks.push(chunk);
  return Buffer.concat(chunks);
}
const files = [['demo/figure.json',JSON.stringify(pack)],['demo/figure.js',moduleSource]];
test('World toggles tool visibility and rejects calls through stale handlers',async () => {
  const cfg=workshop.defaults(),world=workshop.create({cfg}), before=world.tools();
  assert.deepEqual(before.map(t=>t.name),['workshop_browse']);
  cfg.browseEnabled=false; cfg.installEnabled=true;cfg.submitEnabled=true;
  assert.deepEqual(world.tools().map(t=>t.name),['workshop_install','workshop_submit']);
  await assert.rejects(before[0].handler({action:'tags'}),/已关闭/);
  assert.throws(() => marketUrl('http://example.org'));
  assert.throws(() => marketUrl('https://ignored:secret@example.org'));
  assert.equal(marketUrl('https://example.org/prefix'),'https://example.org/prefix/');
  assert.deepEqual(marketFolders('https://8.137.59.209/avatar-workshop'),[]);
  assert.deepEqual(marketFolders('https://example.org/prefix'),marketFolders('https://example.org/prefix/'));
  assert.notDeepEqual(marketFolders('https://example.org/another'),marketFolders('https://example.org/prefix'));
});

test('ZIP installs once across concurrent calls, preserves existing contents and rejects links',async t => {
  const root=await temporary(t), config={root,marker:'figure.json',pet:true};
  const good=await zip(files);
  const runs=await Promise.allSettled([install(good,'pack-a',config),install(good,'pack-a',config)]);
  assert.equal(runs.filter(r=>r.status==='fulfilled').length,1);
  assert.equal(await readFile(join(root,pack.id,pack.entry),'utf8'),moduleSource);
  await assert.rejects(install(await zip([...files,['demo/sym','elsewhere',0o120777]]),'pack-b',config),/特殊条目/);
  await assert.rejects(install(await zip([...files,['demo/FIGURE.js','different case']]),'pack-b',config),/冲突/);
  assert.deepEqual(await readdir(root),[pack.id]);
  await assert.rejects(submission(root,'../anything'),/无效/);
});

test('does not forward bearer on redirects', async t => {
  let leaks = 0;
  async function server(handler) {
    const s=createServer(handler);s.listen(0,'127.0.0.1');await once(s,'listening');
    t.after(() => s.close());return 'http://127.0.0.1:'+s.address().port+'/';
  }
  const sink=await server((_q,r) => {leaks++;r.end();});
  const url=await server((_q,r) => {r.writeHead(302,{location:sink});r.end();});
  const w=workshop.create({cfg:{...workshop.defaults(),marketUrl:url},secret:()=>'fixture-token'});
  await assert.rejects(w.tools()[0].handler({action:'tags'}));
  assert.equal(leaks,0);
});

test('rejects a host login issued for another service and hides interactive secrets',async () => {
  const cap={signIn:async () => ({status:'ready',session:{issuer:'https://ffahub.net',audience:'figure',scope:'login',accessToken:'fixture-token'}}),
    interactive:{begin:async () => ({authorizationUrl:'https://ffahub.net/?hostLogin=fixture',shortCode:'12345678',pollingSecret:'private'})}};
  const world=workshop.create({cfg:workshop.defaults(),secret:()=>'',hostServices:{get:()=>cap}});
  assert.deepEqual(await world.webUi().invoke('market','hostBegin',[]),{url:'https://ffahub.net/?hostLogin=fixture',code:'12345678'});
  await assert.rejects(world.tools()[0].handler({action:'tags'}),/不属于本工坊/);
});

test('A→B→A cuts off delayed catalog and image results and renews the panel scope',async t => {
  const waiting=[];
  let reached;
  const s=createServer((q,r)=>{
    if (q.url.endsWith('/me')) return r.end(JSON.stringify({user:{id:q.headers.authorization,kind:'human'}}));
    if (q.url.endsWith('/packs/one')) return r.end(JSON.stringify({id:'one',coverIndex:0,status:'approved'}));
    waiting.push(r);
    if (waiting.length===2) reached();
  });
  s.listen(0,'127.0.0.1');await once(s,'listening');t.after(()=>{s.closeAllConnections();s.close();});
  const url='http://127.0.0.1:'+s.address().port+'/market/', secrets=new Map();
  const world=workshop.create({cfg:{...workshop.defaults(),marketUrl:url},secret:k=>secrets.get(k),storeSecret:(k,v)=>secrets.set(k,v)});
  const invoke=(method,args=[])=>world.webUi().invoke('market',method,args);
  await invoke('bindToken',[url,'account-A-token']);
  const firstScope=await invoke('scopeId');
  const ready=new Promise(resolve=>{reached=resolve;});
  const late=Promise.allSettled([invoke('catalog',['',0]),invoke('cover',['one'])]);
  await ready;
  await invoke('bindToken',[url,'account-B-token']);
  await invoke('bindToken',[url,'account-A-token']);
  for (const r of waiting) r.end('old A');
  assert.ok((await late).every(item=>item.status==='rejected'));
  assert.notEqual(await invoke('scopeId'),firstScope);
});

test('FFA Hub validates World Ed25519 signature, pairing, primary selection and scoped token', {skip:!process.env.FFA_HUB_SOURCE}, async t => {
  const {fixture}=await import(pathToFileURL(join(process.env.FFA_HUB_SOURCE,'tests','helpers.mjs')));
  const f=fixture();t.after(()=>f.store.close());
  const service={id:'avatar-workshop',name:'Workshop'};f.services.push(service);f.authz.issuer='https://ffahub.net';
  const owner=f.human('test'),bot=f.hub.createBot('Workshop bot',owner.id).bot.id;
  const pairing=botPairing((path,body) => {
    if (path==='') return f.authz.startPairing(body,'loopback');
    if (path==='/prove') return f.authz.provePairing(body);
    return f.authz.pollPairing(body);
  });
  const flow=await pairing.begin();
  assert.deepEqual(await pairing.begin(),flow);
  const pairingId=new URL(flow.url).searchParams.get('pair');
  assert.equal(f.authz.pairingView(pairingId).proved,true);
  await assert.rejects(pairing.complete(()=>{}),/等待/);
  f.authz.approvePairing(owner.id,{pairingId,shortCode:flow.code,bot});
  f.authz.setPrimary(owner.id,bot,service.id+':'+flow.installationId,0);
  await pairing.complete(token=>{
    const grant=f.authz.introspect(service,{token});
    assert.equal(grant.subject,bot);assert.equal(grant.isPrimary,true);
  });
});

test('real workshop HTTP, review, preview blob, panel, installation and desktop scan', {
  skip: !process.env.WORKSHOP_TEST_PYTHON, timeout:60000
}, async t => {
  const dir=await temporary(t);
  const server = spawn(process.env.WORKSHOP_TEST_PYTHON,['-u','-c',[
    'import os,socket,time,uvicorn',
    'from server import auth',
    'from server.app import app',
    'from fastapi import FastAPI',
    'subjects={"Bearer fixture-bot": {"id":"test-bot","kind":"bot","name":"Tester"}, "Bearer fixture-admin":{"id":"test-admin","kind":"human","name":"Reviewer"}}',
    'original=auth.principal',
    'auth.principal=lambda request: subjects.get(request.headers.get("authorization")) or original(request)',
    'auth._oidc_token=lambda access, subject: True',
    'from server.db import initialize,connect',
    'initialize()',
    'with connect() as c:',
    ' c.execute("INSERT INTO ffa_sessions VALUES(?,?,?,?,?)",("test-session","test-web-user","Web identity","test-access",int(time.time())+240))',
    ' c.execute("INSERT INTO ffa_world_codes VALUES(?,?,?)",(auth._hash("W"*32),"test-session",int(time.time())+120))',
    'outer=FastAPI();outer.mount("/workshop",app);outer.mount("/other-market",app)',
    's=socket.socket();s.bind(("127.0.0.1",0));print(s.getsockname()[1],flush=True)',
    'uvicorn.Server(uvicorn.Config(outer,log_level="error")).run(sockets=[s])'
  ].join('\n')],{env:{...process.env,WORKSHOP_DATA_DIR:join(dir,'server'),WORKSHOP_BOOTSTRAP_SUBJECT:'test-admin'},
    stdio:['ignore','pipe','inherit'],windowsHide:true});
  t.after(async () => {if (server.exitCode===null && !server.signalCode) {server.kill();await once(server,'exit');}});
  const [line]=await Promise.race([once(server.stdout,'data'),once(server,'exit').then(() => {throw Error('FastAPI fixture failed');})]);
  const url='http://127.0.0.1:'+Number(String(line).trim())+'/workshop/';
  for (let i=0;i<50;i++) {
    try {if ((await fetch(url+'api/health')).ok) break;} catch {}
    await setTimeout(50);
  }
  const cfg={...workshop.defaults(),marketUrl:url,installEnabled:true,submitEnabled:true,outboxDir:join(dir,'outbox')};
  const secrets=new Map();
  const world=workshop.create({cfg,dataDir:dir,secret:k=>secrets.get(k),storeSecret:(k,v)=>secrets.set(k,v)});
  const invoke=(method,args=[]) => world.webUi().invoke('market',method,args);
  assert.ok((await invoke('exchangeCode',[url,'W'.repeat(32)])).expiresAt>Date.now()/1000);
  assert.equal((await invoke('catalog')).total,0);
  await assert.rejects(invoke('exchangeCode',[url,'W'.repeat(32)]));
  assert.deepEqual(await invoke('bindToken',[url,'fixture-bot']),{bound:true});
  const tools=Object.fromEntries(world.tools().map(tool=>[tool.name,tool.handler]));
  const stage=join(cfg.outboxDir,...marketFolders(url),'test-bot','my-avatar');
  await mkdir(join(stage,'payload'),{recursive:true});
  await mkdir(join(stage,'previews'));
  await writeFile(join(stage,'payload','figure.json'),JSON.stringify(pack));
  await writeFile(join(stage,'payload','figure.js'),moduleSource);
  const metadata={title:'测试形象',description:'测试',originalAuthor:'测试作者',redistributionConfirmed:true,source:'作者自制测试',terms:'仅测试',worlds:['desktop-pet'],tags:['示例'],coverIndex:0};
  await writeFile(join(stage,'metadata.json'),JSON.stringify(metadata));
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWTkAAAAASUVORK5CYII=','base64');
  await writeFile(join(stage,'previews','01.png'),png);
  const submitted=JSON.parse(await tools.workshop_submit({folder:'my-avatar'}));
  assert.equal(submitted.status,'pending');
  const packId=submitted.id;
  // Canonical metadata and ZIP timestamps make a retry the same submission intent.
  await writeFile(join(stage,'metadata.json'),JSON.stringify(Object.fromEntries(Object.entries(metadata).reverse())));
  assert.equal(JSON.parse(await tools.workshop_submit({folder:'my-avatar'})).id,packId);
  for (const action of ['read','preview','comments']) await assert.rejects(tools.workshop_browse({action,packId}),/尚未发布/);
  await invoke('bindToken',[url,'fixture-admin']);
  await assert.rejects(tools.workshop_submit({folder:'my-avatar'}),/ENOENT/);
  await invoke('bindToken',[url,'fixture-bot']);
  // Same FFA account on another market at the same origin must not find this folder.
  const otherUrl=new URL('../other-market/',url).href;
  cfg.marketUrl=otherUrl;
  await invoke('bindToken',[otherUrl,'fixture-bot']);
  await assert.rejects(tools.workshop_submit({folder:'my-avatar'}),/ENOENT/);
  assert.equal((await invoke('catalog')).outbox,join(cfg.outboxDir,...marketFolders(otherUrl),'test-bot'));
  cfg.marketUrl=url;
  assert.equal((await invoke('catalog')).outbox,join(cfg.outboxDir,...marketFolders(url),'test-bot'));
  assert.equal((await invoke('catalog')).total,0);
  await assert.rejects(tools.workshop_install({packId,world:'desktop-pet'}),/尚未获准/);
  const review=await fetch(url+'api/admin/packs/'+packId+'/review',{method:'POST',headers:{authorization:'Bearer fixture-admin','content-type':'application/json'},
    body:JSON.stringify({decision:'approve',reason:'测试',reviewed:['archive','preview-0','file-0','file-1']})});
  assert.equal(review.status,200,await review.text());
  assert.equal((await invoke('catalog',['测试',0])).items[0].id,packId);
  const image=await tools.workshop_browse({action:'preview',packId,index:0});
  assert.equal(image.blobs[0].mime,'image/webp');
  assert.equal(image.blobs[0].bytes.toString('ascii',8,12),'WEBP');
  assert.equal((await invoke('cover',[packId])).$binary.base64,image.blobs[0].bytes.toString('base64'));
  const receipt=await tools.workshop_install({packId,world:'desktop-pet'});
  assert.ok(receipt.includes(pack.id));
  assert.deepEqual(JSON.parse(await readFile(join(dir,'figures',pack.id,'figure.json'))),pack);
  if (process.env.WORKSHOP_TEST_PET_SCANNER) {
    const {scanPacks}=await import(pathToFileURL(process.env.WORKSHOP_TEST_PET_SCANNER));
    const scanned=scanPacks([],[join(dir,'figures')]);assert.equal(scanned.packs[0].id,pack.id);assert.deepEqual(scanned.problems,[]);
  }
});
