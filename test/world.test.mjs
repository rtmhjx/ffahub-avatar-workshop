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
import workshop, {marketUrl,marketFolders,termsVersion} from '../world/index.mjs';
import {install,submission} from '../world/files.mjs';
const human = id => 'ws1_'+id.padEnd(43,'_');
const all = {browse:true,install:true,submit:true};
const none = {browse:false,install:false,submit:false};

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
  let leaks = 0, sent=0;
  async function server(handler) {
    const s=createServer(handler);s.listen(0,'127.0.0.1');await once(s,'listening');
    t.after(() => s.close());return 'http://127.0.0.1:'+s.address().port+'/';
  }
  const sink=await server((_q,r) => {leaks++;r.end();});
  const url=await server((_q,r) => {sent++;r.writeHead(302,{location:sink});r.end();});
  const w=workshop.create({cfg:{...workshop.defaults(),marketUrl:url},secret:()=>human('account-A')});
  await assert.rejects(w.tools()[0].handler({action:'tags'}));
  assert.equal((await w.webUi().invoke('market','marketState')).user,null);
  assert.equal(sent,1);assert.equal(leaks,0);
});

test('does not request a host login or accept a bot grant',async () => {
  let delegated=0;
  const world=workshop.create({cfg:workshop.defaults(),secret:()=>'A'.repeat(43),hostServices:{get:()=>{delegated++;throw Error('forbidden');}}});
  const invoke=(method,args=[])=>world.webUi().invoke('market',method,args);
  const st=await invoke('marketState');
  assert.equal(st.user,null);assert.deepEqual(st.toolAccess,none);
  assert.deepEqual(world.webUi().links,[]);
  for(const method of ['hostBegin','hostSelect','bindToken','exchangeCode','botBegin','botComplete'])await assert.rejects(invoke(method,[st.scopeId]));
  await assert.rejects(world.tools()[0].handler({action:'tags'}),/未授权/);
  assert.equal(delegated,0);
});

test('A→B→A cuts off delayed catalog and image results and renews the panel scope',async t => {
  const waiting=[];
  let reached,token=human('A');
  const s=createServer((q,r)=>{
    if(q.url.endsWith('/me'))return r.end(JSON.stringify({user:{id:q.headers.authorization.slice(7),kind:'human'}}));
    waiting.push(r);if(waiting.length===2)reached();
  });
  s.listen(0,'127.0.0.1');await once(s,'listening');t.after(()=>{s.closeAllConnections();s.close();});
  const url='http://127.0.0.1:'+s.address().port+'/market/';
  const world=workshop.create({cfg:{...workshop.defaults(),marketUrl:url},dataDir:tmpdir(),secret:()=>token});
  const invoke=(method,args=[])=>world.webUi().invoke('market',method,args);
  const firstScope=(await invoke('marketState')).scopeId,ready=new Promise(resolve=>{reached=resolve;});
  await invoke('setToolAccess',[firstScope,{...none,browse:true}]);
  const late=Promise.allSettled([invoke('marketAction',[firstScope,'list']),invoke('preview',[firstScope,'one',0])]);
  await ready;
  token=human('B');await invoke('marketState');token=human('A');await invoke('marketState');
  for(const r of waiting)r.end('old A');
  assert.ok((await late).every(item=>item.status==='rejected'));
  assert.notEqual((await invoke('marketState')).scopeId,firstScope);
  assert.deepEqual((await invoke('marketState')).toolAccess,none);
  await assert.rejects(invoke('marketAction',[firstScope,'list']),/已变更/);
});

test('exchange is panel-only, rejects bots, and invalidates delegation on switch or disconnect',async t=>{
  const tokens=new Map();
  const expiresAt=Math.floor(Date.now()/1000)+120;
  const svc=createServer(async (q,r)=>{
    const reply=data=>r.end(JSON.stringify(data));
    if(q.url.endsWith('/world-exchange')){
      const {code}=JSON.parse(Buffer.concat(await Array.fromAsync(q)));
      const id=code[0],token=human(id);
      tokens.set(token,{id,kind:id==='B'?'bot':'human'});
      return reply({token,expiresAt});
    }
    const token=q.headers.authorization.slice(7);
    if(q.url.endsWith('/world-revoke'))return reply({revoked:tokens.delete(token)});
    if(!tokens.has(token)){r.statusCode=401;return reply({});}
    if(q.url.endsWith('/me'))return reply({user:tokens.get(token)});
    assert.equal(q.url,'/prefix/api/tags');return reply(['example']);
  });
  svc.listen(0,'127.0.0.1');await once(svc,'listening');t.after(()=>{svc.closeAllConnections();svc.close();});
  const url='http://127.0.0.1:'+svc.address().port+'/prefix/';
  const secrets=new Map(),cfg={...workshop.defaults(),marketUrl:url,installEnabled:true,submitEnabled:true};
  const w=workshop.create({cfg,dataDir:tmpdir(),secret:k=>secrets.get(k),storeSecret:(k,v)=>secrets.set(k,v)});
  const state=()=>w.webUi().invoke('market','marketState');
  const invoke=async(m,...args)=>w.webUi().invoke('market',m,[(await state()).scopeId,...args]);
  assert.equal((await state()).connectUrl,url+'api/auth/connect');
  const connect=id=>invoke('exchangeCode',id.repeat(32));
  await assert.rejects(connect('B'),/个人账号/);
  assert.equal(tokens.size,0);assert.equal(secrets.size,0);
  assert.deepEqual(await connect('A'),{expiresAt});
  assert.ok(!JSON.stringify(await state()).includes(human('A')));
  const [browse,install,submit]=w.tools().map(t=>t.handler);
  await assert.rejects(browse({action:'tags',toolAccess:all}),/未授权/);
  await invoke('setToolAccess',{...none,browse:true});
  assert.match(await browse({action:'tags'}),/example/);
  await assert.rejects(install({packId:'x',world:'desktop-pet'}),/未授权/);
  await assert.rejects(submit({folder:'x'}),/未授权/);
  for(const action of ['review','setRole','draftSubmit','setToolAccess'])await assert.rejects(browse({action}),/未知/);
  await connect('C');
  assert.equal(tokens.has(human('A')),false);
  assert.deepEqual((await state()).toolAccess,none);
  await invoke('setToolAccess',all);
  tokens.delete(human('C'));
  await assert.rejects(browse({action:'tags'}),/失效/);
  await assert.rejects(browse({action:'tags'}),/未授权/);
  await connect('D');
  await invoke('setToolAccess',all);
  const oldScope=(await state()).scopeId;
  tokens.delete(human('D'));
  const expired=await state();
  assert.equal(expired.user,null);assert.notEqual(expired.scopeId,oldScope);
  assert.deepEqual(expired.toolAccess,none);
  await connect('E');
  assert.deepEqual(await invoke('disconnect'),{bound:false,revoked:true});
  assert.equal(tokens.size,0);
  assert.deepEqual((await state()).toolAccess,none);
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
    'subjects={"Bearer fixture-maker":{"id":"test-maker","kind":"human","name":"Tester"},"Bearer fixture-admin":{"id":"test-admin","kind":"human","name":"Reviewer"}}',
    'subjects["Bearer fixture-second"]={"id":"test-second","kind":"human","name":"Second"}',
    'subjects={"Bearer ws1_"+key[7:].ljust(43,"_"):v for key,v in subjects.items()}',
    'from server import sandbox,scan_worker',
    'if os.name=="nt": sandbox.run=__import__("runpy").run_path("tests/parser_fixture.py")["run"]',
    'original=auth.principal',
    'auth.principal=lambda request, **kw: subjects.get(request.headers.get("authorization")) or original(request,**kw)',
    'from server.db import initialize;initialize()',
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
  let token=human('fixture-maker');
  const world=workshop.create({cfg,dataDir:dir,secret:()=>token,storeSecret:(_k,v)=>{token=v;}});
  const invoke=(method,args=[]) => world.webUi().invoke('market',method,args);
  const state=()=>invoke('marketState');
  const scoped=async(method,...args)=>invoke(method,[(await state()).scopeId,...args]);
  const action=(name,data)=>scoped('marketAction',name,data);
  const as=async(t)=>{token=human(t);await scoped('setToolAccess',all);return state();};
  await as('fixture-maker');
  assert.equal((await state()).user.id,'test-maker');
  assert.equal((await action('list')).total,0);
  const tools=Object.fromEntries(world.tools().map(tool=>[tool.name,tool.handler]));
  const stage=join(cfg.outboxDir,...marketFolders(url),'test-maker','my-avatar');
  await mkdir(join(stage,'payload'),{recursive:true});
  await mkdir(join(stage,'previews'));
  await writeFile(join(stage,'payload','figure.json'),JSON.stringify(pack));
  await writeFile(join(stage,'payload','figure.js'),moduleSource);
  const metadata={title:'测试形象',description:'测试',originalAuthor:'测试作者',termsAccepted:true,termsVersion,redistributionConfirmed:true,source:'作者自制测试',terms:'仅测试',worlds:['desktop-pet'],tags:['示例'],coverIndex:0};
  await writeFile(join(stage,'metadata.json'),JSON.stringify(metadata));
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aWTkAAAAASUVORK5CYII=','base64');
  await writeFile(join(stage,'previews','01.png'),png);
  // Both the model and metadata.json contain forged acceptance flags. Neither
  // can submit, and the panel cannot accidentally inherit them as checked.
  const prepare=async()=>JSON.parse(await tools.workshop_submit({
    folder:'my-avatar',action:'draftSubmit',termsAccepted:true,redistributionConfirmed:true,termsVersion
  }));
  const drafts=async()=>(await scoped('draftList')).items;
  const acceptance=d=>({termsAccepted:true,redistributionConfirmed:true,termsVersion,sha256:d.sha256});
  const confirm=(d,changes={})=>scoped('draftSubmit',d.draftId,{...acceptance(d),...changes});
  assert.equal((await prepare()).status,'awaiting_confirmation');
  const [first]=await drafts();
  assert.equal(first.metadata.title,metadata.title);
  assert.equal(first.termsVersion,termsVersion);
  assert.equal(first.previewCount,1);
  assert.equal(first.archiveName,'my-avatar.zip');
  assert.equal(first.metadata.termsAccepted,undefined);
  assert.equal(first.metadata.redistributionConfirmed,undefined);
  assert.equal((await action('mine')).total,0);
  for(const invalid of [{termsAccepted:undefined},{termsAccepted:'true'},{termsVersion:'old'},{redistributionConfirmed:false},{sha256:'incorrect'}])
    await assert.rejects(confirm(first,invalid),/协议|权|作品不符/);
  await writeFile(join(stage,'payload','figure.js'),moduleSource+' '+moduleSource);
  await assert.rejects(confirm(first),/已变更/);
  assert.equal((await drafts()).length,0);
  assert.equal((await action('mine')).total,0);
  await writeFile(join(stage,'payload','figure.js'),moduleSource);
  assert.equal((await prepare()).sha256,first.sha256);
  const [second]=await drafts();
  assert.notEqual(second.draftId,first.draftId);
  await assert.rejects(confirm(first),/失效/);
  const submitted=await confirm(second);
  assert.equal(submitted.status,'pending');
  const packId=submitted.id;
  assert.equal((await drafts()).length,0);
  await assert.rejects(confirm(second),/失效/);
  // Fresh confirmation is necessary even for identical bytes. A network retry
  // after a lost receipt is deduplicated on the server by canonical content.
  await writeFile(join(stage,'metadata.json'),JSON.stringify(Object.fromEntries(Object.entries(metadata).reverse())));
  assert.equal((await prepare()).sha256,first.sha256);
  assert.equal((await confirm((await drafts())[0])).id,packId);
  await prepare();
  const [cancelled]=await drafts();
  assert.equal((await scoped('draftDiscard',cancelled.draftId)).ok,true);
  await assert.rejects(confirm(cancelled),/失效/);
  await prepare();
  const [beforeSwitch]=await drafts();
  await as('fixture-admin');
  assert.equal((await drafts()).length,0);
  await assert.rejects(confirm(beforeSwitch),/失效/);
  await as('fixture-maker');
  await assert.rejects(confirm(beforeSwitch),/失效/);
  for (const action of ['read','preview','comments']) await assert.rejects(tools.workshop_browse({action,packId}),/尚未发布/);
  await as('fixture-admin');
  await assert.rejects(tools.workshop_submit({folder:'my-avatar'}),/ENOENT/);
  await as('fixture-maker');
  // Same FFA account on another market at the same origin must not find this folder.
  const otherUrl=new URL('../other-market/',url).href;
  cfg.marketUrl=otherUrl;
  await as('fixture-maker');
  await assert.rejects(tools.workshop_submit({folder:'my-avatar'}),/ENOENT/);
  assert.equal((await state()).outbox,join(cfg.outboxDir,...marketFolders(otherUrl),'test-maker'));
  cfg.marketUrl=url;await as('fixture-maker');
  assert.equal((await state()).outbox,join(cfg.outboxDir,...marketFolders(url),'test-maker'));
  assert.equal((await action('list')).total,0);
  await assert.rejects(tools.workshop_install({packId,world:'desktop-pet'}),/尚未获准/);
  await as('fixture-admin');
  assert.equal((await action('queue')).items[0].id,packId);
  const detail=await action('pack',{id:packId});
  assert.ok(detail.reviewItems.length>=4);
  const dl=await scoped('fileStart',packId);
  const blob=await scoped('filePart',dl.transferId,0);
  assert.equal(Buffer.from(blob.$binary.base64,'base64').length,dl.size);
  await scoped('transferEnd',dl.transferId);
  assert.ok((await scoped('preview',packId,0)).$binary.base64);
  await assert.rejects(action('review',{id:packId,decision:'approve',reason:'',reviewed:[]}),/422/);
  const approval={id:packId,decision:'approve',reason:'测试',reviewed:detail.reviewItems.map(row=>row.id)};
  await assert.rejects(action('review',approval),/409/);
  await as('fixture-second');
  await as('fixture-admin');
  await action('setRole',{id:'test-second',role:'reviewer'});
  await as('fixture-second');
  const review=await action('review',approval);
  assert.equal(review.status,'approved');
  await as('fixture-maker');
  assert.equal((await action('list',{q:'测试',limit:8})).items[0].id,packId);
  assert.equal((await action('likePack',{id:packId,liked:true})).likes,1);
  const comment=await action('comment',{id:packId,body:'test',parentId:null,key:'test-comment'});
  assert.equal((await action('comment',{id:packId,body:'test',parentId:null,key:'test-comment'})).id,comment.id);
  assert.equal((await action('comment',{id:packId,body:'reply',parentId:comment.id,key:'test-reply'})).parentId,comment.id);
  assert.equal((await action('likeComment',{id:comment.id,liked:true})).likes,1);
  assert.equal((await action('comments',{id:packId})).total,2);
  await assert.rejects(action('deleteComment',{id:comment.id}),/403/);
  await as('fixture-admin');
  assert.equal((await action('deleteComment',{id:comment.id})).ok,true);
  assert.equal((await action('users',{q:'test-maker'})).total,1);
  assert.equal((await action('setRole',{id:'test-maker',role:'reviewer'})).role,'reviewer');
  await as('fixture-maker');
  assert.ok(Array.isArray((await action('queue')).items));
  await assert.rejects(action('users'),/403/);
  await assert.rejects(action('setRole',{id:'test-maker',role:'admin',confirmAdmin:true}),/403/);
  await assert.rejects(action('removePack',{id:packId}),/403/);
  await as('fixture-admin');
  await assert.rejects(action('setRole',{id:'test-maker',role:'admin'}),/单独确认/);
  assert.equal((await action('setRole',{id:'test-maker',role:'admin',confirmAdmin:true})).role,'admin');
  assert.equal((await action('setRole',{id:'test-maker',role:'member'})).role,'member');
  assert.equal((await action('saveWorld',{id:'my.avatar',name:'My avatar',spec:'Format',workflow:'Create',ownerId:'test-maker'})).ownerId,'test-maker');
  await as('fixture-maker');
  assert.equal((await action('saveWorld',{id:'my.avatar',name:'New name',spec:'Format',workflow:'Create'})).name,'New name');
  assert.ok((await action('worlds')).items.some(w=>w.id==='my.avatar'));
  assert.ok((await action('tags')).items.some(v=>v.tag==='示例'));
  assert.equal((await action('mine')).items[0].id,packId);
  await assert.rejects(action('other'),/不支持/);
  const image=await tools.workshop_browse({action:'preview',packId,index:0});
  assert.equal(image.blobs[0].mime,'image/webp');
  assert.equal(image.blobs[0].bytes.toString('ascii',8,12),'WEBP');
  assert.equal((await scoped('preview',packId,0)).$binary.base64,image.blobs[0].bytes.toString('base64'));
  const receipt=await tools.workshop_install({packId,world:'desktop-pet'});
  assert.equal(JSON.parse(receipt).status,'awaiting_confirmation');
  const [request]=(await scoped('installList')).items;
  assert.equal(request.figureId,pack.id);
  await assert.rejects(scoped('installApprove',request.requestId,{sha256:request.sha256}),/亲自确认/);
  const installed=await scoped('installApprove',request.requestId,{sha256:request.sha256,permissionsAccepted:true});
  assert.equal(installed.installed,true);
  assert.deepEqual(JSON.parse(await readFile(join(dir,'figures',pack.id,'figure.json'))),pack);
  // The native submit path only accesses explicit File selections split into IPC chunks.
  const raw=await zip(files), key='native-intent-1';
  const draft={metadata,archive:{name:'demo.zip',size:raw.length},previews:[{name:'cover.png',size:png.length}],key};
  await assert.rejects(scoped('uploadStart',{...draft,metadata:{...metadata,termsAccepted:false}}),/投稿协议/);
  await assert.rejects(scoped('uploadStart',{...draft,metadata:{...metadata,termsVersion:'older'}}),/投稿协议/);
  let nativeId;
  for(let i=0;i<2;i++) {
    const {transferId}=await scoped('uploadStart',draft);
    await assert.rejects(scoped('uploadPart',transferId,0,1,raw.subarray(0,10).toString('base64')),/顺序/);
    await scoped('uploadPart',transferId,0,0,raw.subarray(0,10).toString('base64'));
    assert.deepEqual(await scoped('uploadPart',transferId,0,0,raw.subarray(0,10).toString('base64')),{received:10});
    await assert.rejects(scoped('uploadPart',transferId,0,0,png.subarray(0,10).toString('base64')),/顺序/);
    await assert.rejects(scoped('uploadFinish',transferId),/传完/);
    await scoped('uploadPart',transferId,0,10,raw.subarray(10).toString('base64'));
    await scoped('uploadPart',transferId,1,0,png.toString('base64'));
    const result=await scoped('uploadFinish',transferId);
    assert.equal(result.status,'pending');
    if(nativeId)assert.equal(result.id,nativeId);
    nativeId=result.id;
  }
  await as('fixture-admin');
  assert.equal((await action('removePack',{id:nativeId})).ok,true);
  await scoped('disconnect');
  assert.equal((await state()).user,null);
  if (process.env.WORKSHOP_TEST_PET_SCANNER) {
    const {scanPacks}=await import(pathToFileURL(process.env.WORKSHOP_TEST_PET_SCANNER));
    const scanned=scanPacks([],[join(dir,'figures')]);assert.equal(scanned.packs[0].id,pack.id);assert.deepEqual(scanned.problems,[]);
  }
});

test('legacy backend and unauthorized user cannot accept either native or model submission',async t=>{
  const denied=[],seen=[];
  let version=1;
  const svc=createServer((q,r)=>{
    seen.push(q.url);
    if(q.url==='/api/me')return r.end(JSON.stringify({user:{id:'maker',kind:'human'}}));
    if(q.url==='/api/health')return r.end(JSON.stringify({marketProtocol:version,termsVersion}));
    if(q.url==='/api/me/upload-permission'){r.statusCode=403;return r.end(JSON.stringify({detail:'未获投稿授权'}));}
    denied.push(q.url);r.statusCode=500;r.end();
  });
  svc.listen(0,'127.0.0.1');await once(svc,'listening');t.after(()=>{svc.closeAllConnections();svc.close();});
  const url='http://127.0.0.1:'+svc.address().port+'/',cfg={...workshop.defaults(),marketUrl:url,submitEnabled:true};
  const w=workshop.create({cfg,dataDir:tmpdir(),secret:()=>human('maker')}),invoke=(name,args=[])=>w.webUi().invoke('market',name,args);
  const submit=w.tools().find(v=>v.name==='workshop_submit').handler;
  const scope=(await invoke('marketState')).scopeId;
  await invoke('setToolAccess',[scope,{...none,submit:true}]);
  for(const [v,message] of [[1,/升级市场/],[2,/升级市场/],[3,/403.*未获投稿授权/]]) {
    version=v;
    await assert.rejects(invoke('uploadStart',[scope,{}]),message);
    await assert.rejects(submit({folder:'does-not-exist'}),message);
  }
  assert.equal(seen.filter(v=>v.endsWith('upload-permission')).length,2);assert.deepEqual(denied,[]);
});

test('pending private archive IPC binds to user, retries a chunk without a second quota and verifies final digest',async t=>{
  const {createHash}=await import('node:crypto');
  const bytes=Buffer.alloc(1024**2+9,117);
  let subject='admin-a',valid=true,admin=true,downloads=0;
  const svc=createServer((q,r)=>{
    if(q.url==='/api/me')return r.end(JSON.stringify({user:{id:subject,kind:'human'}}));
    assert.equal(q.headers['x-workshop-subject'],subject);
    if(q.url==='/api/packs/one'||q.url==='/api/packs/one?accessOnly=true'){
      if(!admin){r.statusCode=404;return r.end('{}');}
      return r.end(JSON.stringify({id:'one',status:'pending',archiveName:'test.zip',archiveSize:bytes.length,
        sha256:valid?createHash('sha256').update(bytes).digest('hex'):'0'.repeat(64)}));
    }
    if(q.url==='/api/packs/one/download'){downloads++;return r.end(bytes);}
    throw Error(q.url);
  });
  svc.listen(0,'127.0.0.1');await once(svc,'listening');t.after(()=>{svc.closeAllConnections();svc.close();});
  const cfg={...workshop.defaults(),marketUrl:'http://127.0.0.1:'+svc.address().port+'/'};
  const w=workshop.create({cfg,dataDir:tmpdir(),secret:()=>human(subject)}),invoke=(m,args=[])=>w.webUi().invoke('market',m,args);
  const s=(await invoke('marketState')).scopeId;
  const open=async()=>(await invoke('fileStart',[s,'one'])).transferId;
  const part=(id,offset)=>invoke('filePart',[s,id,offset]);
  let id=await open(), first=await part(id,0);
  assert.deepEqual(await part(id,0),first);
  const tail=await part(id,1024**2);
  assert.deepEqual(Buffer.concat([first,tail].map(b=>Buffer.from(b.$binary.base64,'base64'))),bytes);
  await invoke('transferEnd',[s,id]);assert.equal(downloads,1);
  valid=false;id=await open();await part(id,0);await assert.rejects(part(id,1024**2),/校验失败/);
  valid=true;id=await open();await part(id,0);admin=false;await assert.rejects(part(id,1024**2),/404/);
  admin=true;id=await open();subject='admin-b';await assert.rejects(part(id,0),/身份或地址已变更/);
  await w.stop();
});

test('terms changing between human confirmation and POST blocks both upload paths before file transfer',async t=>{
  const dir=await temporary(t);
  let currentVersion=termsVersion,reviseOnPreflight=false,posts=0;
  const service=createServer((q,r)=>{
    if(q.method==='POST'){posts++;r.writeHead(500);r.end();return;}
    if(q.url==='/api/me')return r.end(JSON.stringify({user:{id:'maker',kind:'human'}}));
    if(q.url==='/api/health')return r.end(JSON.stringify({marketProtocol:3,termsVersion:currentVersion}));
    if(q.url==='/api/me/upload-permission'){
      if(reviseOnPreflight)currentVersion='newer';
      return r.end(JSON.stringify({allowed:true}));
    }
    r.writeHead(404);r.end();
  });
  service.listen(0,'127.0.0.1');
  await once(service,'listening');
  t.after(()=>{service.closeAllConnections();service.close();});
  const cfg={...workshop.defaults(),marketUrl:'http://127.0.0.1:'+service.address().port+'/',submitEnabled:true};
  const w=workshop.create({cfg,dataDir:dir,secret:()=>human('maker')});
  t.after(()=>w.stop());
  const invoke=(method,args=[])=>w.webUi().invoke('market',method,args);
  const {scopeId,outbox}=await invoke('marketState');
  await invoke('setToolAccess',[scopeId,{...none,submit:true}]);
  const bytes=await zip(files);
  const metadata={title:'工坊样例',description:'仅供测试',originalAuthor:'作者',source:'自制',terms:'仅供验证',worlds:['desktop-pet']};
  const confirmed={termsAccepted:true,redistributionConfirmed:true,termsVersion};
  const stage=join(outbox,'sample');
  await mkdir(stage,{recursive:true});
  await writeFile(join(stage,'metadata.json'),JSON.stringify(metadata));
  await writeFile(join(stage,'archive.zip'),bytes);
  await w.tools().find(v=>v.name==='workshop_submit').handler({folder:'sample'});
  const draft=(await invoke('draftList',[scopeId])).items[0];
  reviseOnPreflight=true;
  await assert.rejects(invoke('draftSubmit',[scopeId,draft.draftId,{...confirmed,sha256:draft.sha256}]),/协议版本不一致/);

  currentVersion=termsVersion;reviseOnPreflight=false;
  const form={metadata:{...metadata,...confirmed},archive:{name:'sample.zip',size:bytes.length},previews:[]};
  const {transferId}=await invoke('uploadStart',[scopeId,form]);
  await invoke('uploadPart',[scopeId,transferId,0,0,bytes.toString('base64')]);
  currentVersion=undefined;
  await assert.rejects(invoke('uploadFinish',[scopeId,transferId]),/协议版本不一致/);
  assert.equal(posts,0);
});

test('installation requires explicit approval of the exact current hash, target, entry and permissions',async t=>{
  const {createHash}=await import('node:crypto');
  const bytes=await zip(files);
  const sha256=createHash('sha256').update(bytes).digest('hex');
  const figure={truncated:false,id:pack.id,entry:pack.entry,needs:['windows']};
  const record={status:'approved',id:'one',worlds:[{id:'desktop-pet'}],sha256,archiveSize:bytes.length,
    installation:{level:'active',figures:[figure]}};
  let downloads=0;
  const svc=createServer((q,r)=>{
    if(q.url==='/api/me')return r.end(JSON.stringify({user:{id:'a',kind:'human'}}));
    if(q.url==='/api/packs/one')return r.end(JSON.stringify(record));
    if(q.url==='/api/packs/one/download'){downloads++;return r.end(bytes);}
    r.writeHead(404);r.end();
  });
  svc.listen(0,'127.0.0.1');await once(svc,'listening');t.after(()=>{svc.closeAllConnections();svc.close();});
  const cfg={...workshop.defaults(),installEnabled:true,marketUrl:'http://127.0.0.1:'+svc.address().port+'/'};
  const dataDir=await temporary(t);
  const w=workshop.create({cfg,dataDir,secret:()=>human('a')});
  const invoke=(m,args=[])=>w.webUi().invoke('market',m,args);
  const scope=(await invoke('marketState')).scopeId;
  await invoke('setToolAccess',[scope,{...none,install:true}]);
  const tool=w.tools().find(t=>t.name==='workshop_install').handler;
  const prepare=async()=>{
    const receipt=await tool({packId:'one',world:'desktop-pet',sha256,permissionsAccepted:true});
    assert.equal(JSON.parse(receipt).status,'awaiting_confirmation');
    return (await invoke('installList',[scope])).items[0].requestId;
  };
  const approve=(id,key=sha256)=>invoke('installApprove',[scope,id,{sha256:key,permissionsAccepted:true}]);
  let id=await prepare();
  await assert.rejects(approve(id,'bad'),/亲自确认/);
  cfg.figuresDir=join(dataDir,'wrong');
  await assert.rejects(approve(id),/已变更/);
  cfg.figuresDir='';
  assert.equal(downloads,0);
  await assert.rejects(approve(id),/权限不一致/);
  assert.deepEqual(await readdir(join(dataDir,'figures')),[]);
  figure.needs=[];
  await assert.rejects(approve(id),/已变更/);
  const fresh=await prepare();
  assert.notEqual(fresh,id);await assert.rejects(approve(id),/失效/);
  await invoke('setToolAccess',[scope,none]);
  await assert.rejects(approve(fresh),/失效/);
  await invoke('setToolAccess',[scope,{...none,install:true}]);
  id=await prepare();
  assert.equal((await approve(id)).installed,true);
  await assert.rejects(approve(id),/失效/);
  assert.equal(downloads,2);
});
