import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {mkdtemp, readFile, readdir, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';

const root=fileURLToPath(new URL('../',import.meta.url));
const manifest=JSON.parse(await readFile(join(root,'package.json'),'utf8'));
const artifact=join(root,'dist',manifest.name+'-'+manifest.version+'.tgz');
const scratch=await mkdtemp(join(tmpdir(),'workshop-offline-install-'));
try {
  execFileSync(process.execPath,[process.env.npm_execpath,'install','--prefix',scratch,'--offline','--ignore-scripts','--no-audit','--no-fund',artifact],{stdio:'inherit',windowsHide:true});
  const installed=join(scratch,'node_modules',manifest.name);
  const pkg=JSON.parse(await readFile(join(installed,'package.json'),'utf8'));
  assert.equal(pkg.version,manifest.version);
  assert.deepEqual(pkg.cortico,manifest.cortico);
  for(const file of ['describe.json',...(await readdir(join(root,'world'))).map(name=>'world/'+name)]) {
    assert.deepEqual(await readFile(join(installed,file)),await readFile(join(root,file)),file);
  }
  const {default:world}=await import(pathToFileURL(join(installed,pkg.main)));
  const {default:panel}=await import(pathToFileURL(join(installed,pkg.cortico.webUiClient)));
  assert.equal(world.id,'avatar-workshop');
  assert.equal(typeof panel.panels.market.mount,'function');
  assert.equal(world.defaults().installEnabled,false);
  assert.equal(world.defaults().submitEnabled,false);
  console.log(pkg.name+'@'+pkg.version+' offline install OK');
  console.log('SHA-256 '+createHash('sha256').update(await readFile(artifact)).digest('hex'));
} finally {
  await rm(scratch,{recursive:true,force:true});
}
