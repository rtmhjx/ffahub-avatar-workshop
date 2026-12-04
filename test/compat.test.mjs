import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdtemp, rm, mkdir, writeFile, readdir, rename } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import yauzl from 'yauzl';
import yazl from 'yazl';
import { install, profile, submission, MAX_ARCHIVE, MAX_DOWNLOAD } from '../world/files.mjs';

// Explicit developer fixture only. Point at trusted Pal-AI-Lab/Coopanion
// 8d3b478fcd37d735608e2a9b12a36ce1762636e2 desktop-pet/src/packs.ts.
// The distributed runtime never loads the host validator or a figure's code.
const scanner = process.env.WORKSHOP_TEST_PET_SCANNER;
const official = scanner ? await import(pathToFileURL(scanner)) : null;

async function temp(t) {
  const path = await mkdtemp(join(tmpdir(),'workshop-compat-'));
  t.after(() => rm(path,{recursive:true,force:true,maxRetries:5}));
  return path;
}
async function zip(entries) {
  const archive = new yazl.ZipFile();
  for (const [name,data] of entries) archive.addBuffer(Buffer.from(data),name);
  archive.end();
  return Buffer.concat(await Array.fromAsync(archive.outputStream));
}
const names = {zh:'示例'};
const basic = {manifest:2,api:2,id:'example',name:names,about:names,entry:'figure.js',export:'body',vocab:[]};
const js = 'throw new Error("Validation must not execute this module")';
const axis = {id:'coat',name:names,options:[{id:'blue',name:names}]};
const word = {id:'jump',kind:'motion',seconds:2,about:names,names:{zh:['跳']}};
const move = {id:'shelf',name:names,about:names};
const part = {id:'leftEar',name:names};
const good = {
  axes:[axis],presets:[{id:'default',pick:{coat:'blue'}}],parts:[part],
  vocab:[word,{kind:'future',id:'future'}],moves:[move],needs:['future'],
  sounds:{hello:{file:'missing.wav',kind:'talk'}},thumb:'missing.png',entry:'./figure.js'
};
const cases = [
  [true,{}],[true,good],[true,{axes:42,presets:null}],
  [false,{id:'coo'}],[false,{id:123}],[false,{manifest:1}],[false,{api:'2'}],
  [false,{about:[]}],[false,{name:{en:' '}}],[false,{entry:'../figure.js'}],
  [false,{export:''}],[false,{model:'/bad'}],[false,{thumb:'../bad'}],
  [false,{axes:[{...axis,options:[]}]}],[false,{axes:[axis],presets:[{id:'x',pick:{}}]}],
  [false,{parts:[part,part]}],[false,{parts:{}}],
  [false,{vocab:[{...word,names:{zh:['a b']}}]}],[false,{vocab:[{...word,seconds:0}]}],
  [false,{vocab:[word,{...word,id:'other'}]}],[false,{vocab:null}],
  [false,{sounds:{hello:{file:'future.ogg',volume:2}}}],[false,{needs:'windows'}],
  [false,{moves:[{...move,id:'cursor'}]}],[false,{moves:[move,move]}],
  [false,{moves:[{...move,params:[{id:'x',about:names,min:0,max:0}]}]}]
];

test('static figure validation, including optional capabilities and vocabulary', async t => {
  const root = await temp(t);
  const config = profile({cfg:{},dataDir:root},'extra-actions');
  for (const [pass,patch] of cases) {
    const text = JSON.stringify({...basic,...patch});
    if (official) {
      await writeFile(join(root,'figure.json'),text);
      const result = official.readManifest(root);
      assert.equal(typeof result === 'object',pass,text);
    }
    const op = install(await zip([['figure.js',js],['figure.json',text]]),'pkg',config);
    if (pass) await rm(await op,{recursive:true});
    else await assert.rejects(op,undefined,text);
    assert.deepEqual(await readdir(config.root),[]);
  }
});

test('materials stay manual, incomplete figures and existing identities cannot be installed', async t => {
  const dataDir = await temp(t);
  const ctx = {cfg:{installProfiles:JSON.stringify({assets:{directory:dataDir,marker:'logo.png'}})},dataDir};
  assert.throws(()=>profile(ctx,'assets'),/手动/);
  const cfg = profile(ctx,'extra-actions');
  assert.deepEqual(cfg,profile(ctx,'desktop-pet'));
  const manifest = JSON.stringify(basic);
  const single = [['figure.json',manifest],['figure.js',js]];
  for (const entries of [
    [['actions/walk/anim.webp','asset']],
    [['figure.json',manifest]],
    [['figure.json',JSON.stringify({...basic,id:'kitten'})],['figure.js',js]],
    single.map(([path,data])=>['a/b/c/d/'+path,data]),
    [...single.map(([path,data])=>['one/'+path,data]),['two/figure.json',manifest]]
  ]) await assert.rejects(install(await zip(entries),'pkg',cfg));
  const wrapped = await zip([['a/b/c/figure.json',Buffer.from('\uFEFF'+manifest,'utf16le')],['a/b/c/figure.js',js]]);
  const path = await install(wrapped,'pkg',cfg);
  if (official) assert.equal(official.readManifest(path).id,basic.id);
  await rename(path,join(cfg.root,'renamed'));
  await assert.rejects(install(await zip(single),'pkg',cfg),/相同形象 ID/);
});

test('a plain payload needs no logo or marker, draft is repeatable and bytes cannot change after confirmation', async t => {
  const root = await temp(t);
  const stage = join(root,'one');
  const payload = join(stage,'payload');
  await mkdir(payload,{recursive:true});
  await writeFile(join(stage,'metadata.json'),JSON.stringify({
    worlds:['assets'],title:'A',description:'A',terms:'A',originalAuthor:'A'
  }));
  await writeFile(join(payload,'plain.txt'),'original');
  const one = await submission(root,'one');
  t.after(one.cleanup);
  const two = await submission(root,'one');
  t.after(two.cleanup);
  await writeFile(join(payload,'plain.txt'),'changed');
  assert.equal(one.key,two.key);
  assert.equal(one.sha256,two.sha256);
  assert.equal(await digest(one.form.get('archive').stream()),one.sha256);
  assert.equal(MAX_ARCHIVE,2**31);
  assert.equal(MAX_DOWNLOAD,2**31+2048);
  const stop = new AbortController();
  stop.abort();
  await assert.rejects(submission(root,'one',stop.signal));
});

async function digest(stream) {
  const hash = createHash('sha256');
  for await (const chunk of stream) hash.update(chunk);
  return hash.digest('hex');
}

// Data-only ZIPs supplied separately. The originals and their contents are never
// distributed with this repository or imported into the user's figure library.
const shenshen = process.env.WORKSHOP_TEST_SHENSHEN_DIR;
test('official extra-actions 0.3.37 figure and library have the same identity', {skip:!shenshen || !official}, async t => {
  const dataDir = await temp(t);
  const cfg = profile({cfg:{},dataDir},'extra-actions');
  const path = await install(join(shenshen,'figure.zip'),'one',cfg);
  const scan = official.scanPacks([],[cfg.root]);
  assert.equal(scan.packs[0]?.id,'shenshen-actions');
  assert.equal((await readdir(join(path,'actions','core'))).length,4);
  await assert.rejects(install(join(shenshen,'library.zip'),'two',cfg),/已有同名/);
});

const full = process.env.WORKSHOP_TEST_SHENSHEN_FULL;
test('Shenshen 3.0.1 full ZIP, streamed installation and every file hash', {skip:!full || !official}, async t => {
  const cfg = profile({cfg:{},dataDir:await temp(t)},'desktop-pet');
  const path = await install(full,'one',cfg);
  const scan = official.scanPacks([],[cfg.root]);
  assert.equal(scan.packs[0]?.id,'shenshen-maid-single');
  const source = await yauzl.openPromise(full);
  let files = 0;
  try {
    for await (const entry of source.eachEntry()) {
      if (entry.fileName.endsWith('/')) continue;
      const [, ...parts] = entry.fileName.split('/');
      const original = await digest(await source.openReadStreamPromise(entry));
      assert.equal(await digest(createReadStream(join(path,...parts))),original,entry.fileName);
      files++;
    }
  } finally { source.close(); }
  assert.equal(files,116);
});
