import { execFileSync } from 'node:child_process';
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Give the standalone extension its own root README. The source project's README
// also covers the Python service, its deployment files, and frontend development.
const root=fileURLToPath(new URL('../',import.meta.url));
const stage=await mkdtemp(join(tmpdir(),'avatar-workshop-release-'));
const dist=join(root,'dist');
try {
  await mkdir(dist,{recursive:true});
  const manifest=JSON.parse(await readFile(join(root,'package.json'),'utf8'));
  delete manifest.scripts;
  await writeFile(join(stage,'package.json'),JSON.stringify(manifest,null,2)+'\n');
  await cp(join(root,'world'),join(stage,'world'),{recursive:true});
  await cp(join(root,'world','README.md'),join(stage,'README.md'));
  await cp(join(root,'describe.json'),join(stage,'describe.json'));
  const lock=JSON.parse(await readFile(join(root,'package-lock.json'),'utf8'));
  for (const [location,info] of Object.entries(lock.packages)) {
    if (!location || info.dev) continue;
    await cp(join(root,location),join(stage,location),{recursive:true});
  }
  execFileSync(process.execPath,[process.env.npm_execpath,'pack','--ignore-scripts','--pack-destination',dist],{
    cwd:stage,stdio:'inherit',windowsHide:true
  });
} finally {
  await rm(stage,{recursive:true,force:true});
}
