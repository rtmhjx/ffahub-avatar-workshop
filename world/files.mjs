import { createWriteStream } from 'node:fs';
import { createHash } from 'node:crypto';
import { lstat, mkdir, mkdtemp, readFile, readdir, rename, rm, realpath } from 'node:fs/promises';
import { join, dirname, isAbsolute, relative, sep } from 'node:path';
import { pipeline } from 'node:stream/promises';
import yauzl from 'yauzl';
import yazl from 'yazl';

const MiB = 1024 ** 2;
export const MAX_ARCHIVE = 128 * MiB;
const MAX_UNPACKED = 384 * MiB;
const MAX_ENTRIES = 4096;
const blockedDevice = /^(?:con|prn|aux|nul|clock\$|conin\$|conout\$|(?:com|lpt)[1-9¹²³]) *(?:\.|$)/i;

function safePath(name) {
  if (typeof name !== 'string' || name.length > 500) throw Error('无效的包内文件名');
  const parts = name.split('/');
  if (parts.length > 32 || parts.some(part => !part || part === '.' || part === '..' ||
      /[\\<>:"|?*\x00-\x1f]/.test(part) || /[ .]$/.test(part) || blockedDevice.test(part))) {
    throw Error('包内路径不兼容');
  }
  return parts;
}

export function slug(value) {
  if (typeof value !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(value) || blockedDevice.test(value)) {
    throw Error('无效的 ID 或投稿目录名');
  }
  return value;
}

async function childFile(root, parts, limit) {
  const path = join(root, ...parts);
  const actual = await realpath(path);
  const rel = relative(root, actual);
  if (rel !== parts.join(sep) || rel.startsWith('..' + sep) || isAbsolute(rel)) throw Error('投稿区不接受链接');
  const info = await lstat(path);
  if (!info.isFile() || info.nlink > 1 || info.size > limit) throw Error('文件类型或大小不符合要求');
  const bytes = await readFile(path);
  if (bytes.length > limit) throw Error('文件过大');
  return bytes;
}

async function prepareZip(payload, signal) {
  const zip = new yazl.ZipFile();
  const chunks = [];
  let total = 0, count = 0, packed = 0;
  const done = (async () => {
    for await (const chunk of zip.outputStream) {
      packed += chunk.length;
      if (packed > MAX_ARCHIVE) throw Error('压缩包超过 128 MiB');
      chunks.push(chunk);
    }
  })();
  done.catch(() => {});
  async function walk(dir, prefix) {
    const entries=await readdir(dir, { withFileTypes: true });
    entries.sort((a,b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    for (const item of entries) {
      signal?.throwIfAborted();
      const name = [...prefix, item.name];
      safePath(name.join('/'));
      if (++count > MAX_ENTRIES) throw Error('产物条目过多');
      if (item.isSymbolicLink() || item.name.startsWith('.')) throw Error('产物中包含链接或隐藏文件');
      if (item.isDirectory()) await walk(join(dir, item.name), name);
      else {
        const bytes = await childFile(payload, name, MAX_UNPACKED - total);
        total += bytes.length;
        zip.addBuffer(bytes, name.join('/'), { mode:0o100644,mtime:new Date(2000,0,1),forceDosTimestamp:true });
      }
    }
  }
  try {
    await walk(payload, []);
    if (!total) throw Error('产物目录为空');
    zip.end();
    await done;
    return Buffer.concat(chunks, packed);
  } finally {
    zip.outputStream.destroy();
  }
}

async function directory(root, child) {
  const path = join(root, child);
  if (!(await lstat(path)).isDirectory() || relative(root, await realpath(path)) !== child) throw Error('投稿目录无效或含链接');
  return path;
}

// Only descriptive data may come from the work directory. A file (or tool
// argument) cannot attest to acceptance or redistribution on a user's behalf.
function draftMetadata(raw) {
  if(!raw || typeof raw!=='object' || Array.isArray(raw))throw Error('metadata.json 应为对象');
  const m={};
  for(const [key,max] of Object.entries({title:120,description:4000,originalAuthor:200,source:2000,terms:4000})) {
    const value=raw[key]??'';
    if(typeof value!=='string'||(key!=='source'&&!value.trim())||[...value].length>max)throw Error('请检查投稿字段 '+key);
    m[key]=value;
  }
  for(const [key,count,max] of [['worlds',16,160],['tags',20,48]]) {
    const values=raw[key]??[];
    if(!Array.isArray(values)||values.length>count||(key==='worlds'&&!values.length)||
       values.some(v=>typeof v!=='string'||!v.trim()||[...v].length>max))throw Error('请检查投稿字段 '+key);
    m[key]=values;
  }
  m.coverIndex=raw.coverIndex??0;
  return m;
}

export async function submission(outbox, folder, signal, owner, marketDirs=[]) {
  let root=await realpath(outbox);
  for (const segment of marketDirs) root=await directory(root,segment);
  const scoped=owner ? await directory(root,slug(owner)) : root;
  const stage = await directory(scoped, slug(folder));
  const metadata = draftMetadata(JSON.parse(await childFile(stage, ['metadata.json'], 64 * 1024)));
  const form = new FormData();
  const digest = createHash('sha256');
  const record = bytes => digest.update(String(bytes.length) + ':').update(bytes);
  const canonical = JSON.stringify(metadata,Object.keys(metadata).sort());
  record(Buffer.from(canonical));
  const names = await readdir(stage);
  const previews = names.includes('previews') ? await directory(stage, 'previews') : null;
  const images = previews ? (await readdir(previews)).sort() : [];
  if (images.length > 9) throw Error('预览图最多 9 张');
  if(!Number.isInteger(metadata.coverIndex)||metadata.coverIndex<0||metadata.coverIndex>=Math.max(1,images.length))throw Error('无效的封面序号');
  record(Buffer.from(JSON.stringify([folder,images])));
  for (const name of images) {
    const ext = name.toLowerCase().split('.').at(-1);
    if (!['png','jpeg','jpg','webp'].includes(ext)) throw Error('预览图格式应为 PNG、JPEG 或 WebP');
    const bytes = await childFile(previews, safePath(name), 5 * MiB);
    record(bytes);
    form.append('previews', new Blob([bytes], {type: 'image/' + (ext === 'jpg' ? 'jpeg' : ext)}), name);
  }
  if (names.includes('archive.zip') === names.includes('payload')) throw Error('投稿目录需在 archive.zip 与 payload/ 中选一个');
  const archive = names.includes('archive.zip') ? await childFile(stage, ['archive.zip'], MAX_ARCHIVE) :
    await prepareZip(await directory(stage, 'payload'), signal);
  record(archive);
  form.set('metadata', canonical);
  form.set('archive', new Blob([archive], {type:'application/zip'}), slug(folder) + '.zip');
  return {form,key:digest.digest('hex')};
}

async function extract(archive, dir, marker, signal) {
  const zip = await yauzl.fromBufferPromise(archive, {strictFileNames:true});
  const found = [];
  const keys = new Map();
  let count = 0, total = 0;
  try {
    for await (const entry of zip.eachEntry()) {
      signal?.throwIfAborted();
      const name = entry.fileName.replace(/\/$/, '');
      const parts = safePath(name);
      const folder = entry.fileName.endsWith('/');
      const kind = (entry.externalFileAttributes >>> 16) & 0o170000;
      if (entry.isEncrypted() || ![0,8].includes(entry.compressionMethod) ||
          (kind && kind !== (folder ? 0o040000 : 0o100000)) || (entry.externalFileAttributes & 0x400)) throw Error('ZIP 含特殊条目');
      total += entry.uncompressedSize;
      if (++count > MAX_ENTRIES || total > MAX_UNPACKED || (folder && entry.uncompressedSize)) throw Error('ZIP 超过展开限额');
      for (let i = 1; i <= parts.length; i++) {
        const spelling = parts.slice(0,i).join('/');
        const key = spelling.normalize('NFC').toUpperCase();
        const prior = keys.get(key);
        const isDir = i < parts.length || folder;
        if (prior && (prior.spelling !== spelling || prior.isDir !== isDir || (i === parts.length && prior.explicit))) {
          throw Error('ZIP 中文件名冲突');
        }
        keys.set(key, {spelling, isDir, explicit: prior?.explicit || i === parts.length});
      }
      const dest = join(dir, ...parts);
      if (folder) await mkdir(dest, { recursive:true });
      else {
        await mkdir(dirname(dest), {recursive:true});
        const stream = await zip.openReadStreamPromise(entry);
        await pipeline(stream, createWriteStream(dest, {flags:'wx',mode:0o600}), {signal});
        if (parts.at(-1) === marker && parts.length <= 4) found.push(dirname(dest));
      }
    }
  } finally { zip.close(); }
  if (found.length !== 1) throw Error('安装需要一个带有 ' + marker + ' 的形象包，最多三层外目录');
  return found[0];
}

export function profile(ctx, target) {
  if (target === 'desktop-pet') return {root:ctx.cfg.figuresDir || join(ctx.dataDir, 'figures'), marker:'figure.json', pet:true};
  const profiles = JSON.parse(ctx.cfg.installProfiles || '{}');
  const entry = Object.hasOwn(profiles, slug(target)) && profiles[target];
  if (!entry || !isAbsolute(entry.directory) || safePath(entry.marker).length !== 1) throw Error('此 World 尚未配置本机目录和格式标志文件');
  return {root:entry.directory,marker:entry.marker,pet:false};
}

async function checkPet(src) {
  const figure = JSON.parse(await childFile(src, ['figure.json'], 2 * MiB));
  if (figure.manifest !== 2 || figure.api !== 2 || !/^[a-z0-9][a-z0-9-]{0,31}$/.test(figure.id) ||
      ['coo','whale','kitten','little-gemini'].includes(figure.id) || !figure.export || typeof figure.export !== 'string' ||
      !Array.isArray(figure.vocab)) {
    throw Error('桌宠形象清单的版本、ID 或入口不兼容');
  }
  for (const key of ['name','about']) {
    if (!figure[key] || typeof figure[key] !== 'object' || Array.isArray(figure[key]) ||
        !Object.values(figure[key]).some(v => typeof v === 'string' && v.trim())) throw Error('桌宠清单缺少 ' + key);
  }
  for (const item of [figure.entry, ...[figure.thumb,figure.model].filter(x => x !== undefined)]) {
    if (!(await lstat(join(src,...safePath(item)))).isFile()) throw Error('缺少清单引用的文件');
  }
  return slug(figure.id);
}

export async function install(archive, packId, config, signal, checkCurrent) {
  await mkdir(config.root, {recursive:true});
  const root = await realpath(config.root);
  const stage = await mkdtemp(join(root, '.avatar-workshop-'));
  try {
    const payload = join(stage,'payload');
    await mkdir(payload);
    const source = await extract(archive, payload, config.marker, signal);
    const id = config.pet ? await checkPet(source) : slug(packId);
    const destination = join(root, id);
    const exists = await lstat(destination).then(() => true, error => { if(error.code === 'ENOENT') return false; throw error; });
    if (exists) throw Error('已有同名作品，保留原目录');
    if (config.pet) {
      for (const child of await readdir(root,{withFileTypes:true})) {
        if (!child.isDirectory() || child.name.startsWith('.')) continue;
        const manifest = await childFile(root,[child.name,'figure.json'],2*MiB).catch(() => null);
        let current;
        if (manifest) { try { current = JSON.parse(manifest); } catch { continue; } }
        if (current?.id === id) throw Error('库中已有相同形象 ID，保留原目录');
      }
    }
    signal?.throwIfAborted();
    await checkCurrent?.();
    // A racing workshop installation always publishes a nonempty directory. Both POSIX
    // and Windows reject a subsequent directory rename over that committed package.
    await rename(source,destination);
    return destination;
  } finally { await rm(stage,{recursive:true,force:true}); }
}
