import { createWriteStream, openAsBlob, constants } from 'node:fs';
import { createHash } from 'node:crypto';
import { lstat, mkdir, mkdtemp, open, readdir, rename, rm, realpath } from 'node:fs/promises';
import { join, dirname, isAbsolute, relative, sep } from 'node:path';
import { tmpdir } from 'node:os';
import { crc32 } from 'node:zlib';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import yauzl from 'yauzl';
import yazl from 'yazl';

const MiB = 1024 ** 2;
export const MAX_ARCHIVE = 2048 * MiB;
export const MAX_DOWNLOAD = MAX_ARCHIVE + 2048; // single-file ZIP envelope
const MAX_UNPACKED = 4096 * MiB;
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

async function fileInfo(root, parts, limit) {
  const path = join(root, ...parts);
  const info = await lstat(path);
  if (!info.isFile() || info.nlink > 1 || info.size > limit) throw Error('文件类型或大小不符合要求');
  const rel = relative(root, await realpath(path));
  if (rel !== parts.join(sep) || isAbsolute(rel)) throw Error('投稿区不接受链接');
  return info;
}

// Check the descriptor as well as the name. ZIP input is opened lazily, possibly
// long after walking the directory. Bound even a file that grows while reading.
async function* chunks(root, parts, info, signal) {
  signal?.throwIfAborted();
  const fd = await open(join(root,...parts), constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0) | (constants.O_NONBLOCK ?? 0));
  function unchanged(now) {
    if (!now.isFile() || now.nlink !== 1 || now.dev !== info.dev || now.ino !== info.ino ||
        now.size !== info.size || now.mtimeMs !== info.mtimeMs) throw Error('打包时文件发生变化，请重试');
  }
  try {
    unchanged(await fd.stat());
    unchanged(await fileInfo(root,parts,info.size));
    if (info.size) {
      for await (const bytes of fd.createReadStream({end:info.size-1, autoClose:false})) {
        signal?.throwIfAborted();
        yield bytes;
      }
    }
    unchanged(await fd.stat());
  } finally { await fd.close(); }
}

async function childFile(root, parts, limit) {
  const info = await fileInfo(root,parts,limit);
  return Buffer.concat(await Array.fromAsync(chunks(root,parts,info)));
}

async function prepareZip(payload, output, signal) {
  let total = 0, count = 0;
  const files = [];
  async function walk(dir, prefix) {
    const entries=await readdir(dir, { withFileTypes: true });
    entries.sort((a,b) => a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    const seen = new Set();
    for (const item of entries) {
      signal?.throwIfAborted();
      const parts = [...prefix, item.name];
      safePath(parts.join('/'));
      if (++count > MAX_ENTRIES) throw Error('产物条目过多');
      if (item.isSymbolicLink() || item.name.startsWith('.')) throw Error('产物中包含链接或隐藏文件');
      const key = item.name.normalize('NFC').toUpperCase();
      if (seen.has(key)) throw Error('产物文件名冲突');
      seen.add(key);
      if (item.isDirectory()) await walk(await directory(dir, item.name), parts);
      else {
        const info = await fileInfo(payload, parts, MAX_UNPACKED - total);
        total += info.size;
        files.push({parts,info});
      }
    }
  }
  await walk(payload, []);
  if (!total) throw Error('产物目录为空');
  const zip = new yazl.ZipFile();
  let input;
  zip.on('error', error => zip.outputStream.destroy(error));
  const written = output(zip.outputStream);
  try {
    for (const {parts,info} of files) {
      zip.addReadStreamLazy(parts.join('/'), {
        mode:0o100644,mtime:new Date(2000,0,1),forceDosTimestamp:true,size:info.size
      }, ready => {
        if (zip.outputStream.destroyed) return ready(Error('打包已停止'));
        input = Readable.from(chunks(payload,parts,info,signal), {objectMode:false});
        input.on('error', error => zip.emit('error',error));
        ready(null,input);
      });
    }
    zip.end();
    await written;
  } finally {
    input?.destroy();
    zip.outputStream.destroy();
    await written.catch(()=>{});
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
  const scratch = await mkdtemp(join(tmpdir(),'avatar-workshop-'));
  const path = join(scratch,'archive.zip');
  const cleanup = () => rm(scratch,{recursive:true,force:true,maxRetries:5});
  try {
    const sha = createHash('sha256');
    let size = 0;
    const output = source => pipeline(source, async function* (stream) {
      for await (const bytes of stream) {
        size += bytes.length;
        if (size > MAX_ARCHIVE) throw Error('压缩包超过 2 GiB');
        sha.update(bytes);
        yield bytes;
      }
    }, createWriteStream(path,{mode:0o600,flags:'wx'}),{signal});
    if (names.includes('archive.zip')) {
      const parts = ['archive.zip'];
      const info = await fileInfo(stage,parts,MAX_ARCHIVE);
      await output(chunks(stage,parts,info,signal));
    } else {
      await prepareZip(await directory(stage,'payload'),output,signal);
    }
    if (!size) throw Error('提交文件为空');
    signal?.throwIfAborted();
    const sha256 = sha.digest('hex');
    record(Buffer.from('sha256:' + sha256));
    form.set('metadata', canonical);
    form.set('archive', await openAsBlob(path,{type:'application/zip'}), folder + '.zip');
    return {form,key:digest.digest('hex'),sha256,cleanup};
  } catch (error) {
    await cleanup();
    throw error;
  }
}

async function extract(archive, dir, marker, signal) {
  const fromPath = typeof archive === 'string';
  const size = fromPath ? (await lstat(archive)).size : archive.byteLength;
  if (size > MAX_DOWNLOAD) throw Error('压缩包超过下载限额');
  const zip = await (fromPath ? yauzl.openPromise : yauzl.fromBufferPromise)(archive, {strictFileNames:true});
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
        let crc = 0;
        stream.on('data', bytes => { crc = crc32(bytes,crc); });
        await pipeline(stream, createWriteStream(dest, {flags:'wx',mode:0o600}), {signal});
        if (crc !== entry.crc32) throw Error('ZIP 文件校验失败');
        if (parts.at(-1) === marker && parts.length <= 4) found.push(dirname(dest));
      }
    }
  } finally { zip.close(); }
  // Coopanion stops the search when the current directory has a manifest.
  const roots = new Set(found);
  const candidates = found.filter(path => {
    while (path !== dir) {
      path = dirname(path);
      if (roots.has(path)) return false;
    }
    return true;
  });
  if (candidates.length !== 1) throw Error('安装需要一个带有 ' + marker + ' 的形象包，最多三层外目录');
  return candidates[0];
}

export function profile(ctx, target) {
  if (target === 'assets') throw Error('通用素材只支持手动下载');
  if (target === 'desktop-pet' || target === 'extra-actions') return {root:ctx.cfg.figuresDir || join(ctx.dataDir, 'figures'), marker:'figure.json', pet:true};
  const profiles = JSON.parse(ctx.cfg.installProfiles || '{}');
  const entry = Object.hasOwn(profiles, slug(target)) && profiles[target];
  if (!entry || !isAbsolute(entry.directory) || safePath(entry.marker).length !== 1) throw Error('此 World 尚未配置本机目录和格式标志文件');
  return {root:entry.directory,marker:entry.marker,pet:false};
}

// Independent static implementation of the acceptance rules in Pal-AI-Lab/Coopanion
// 8d3b478fcd37d735608e2a9b12a36ce1762636e2, desktop-pet/src/{packs,pack-import}.ts.
// Leave optional capabilities unknown to that version in the original file.
// Never import a pack module or host code to validate a downloaded figure.
function parseFigure(bytes) {
  const text = bytes[0] === 0xff && bytes[1] === 0xfe
    ? bytes.toString('utf16le',2) : bytes.toString('utf8').replace(/^\uFEFF/,'');
  return JSON.parse(text);
}

function requirePet(valid, field) {
  if (!valid) throw Error('桌宠清单字段不兼容：' + field);
}

const matches = (id, re) => typeof id === 'string' && re.test(id);
const petId = id => matches(id,/^[a-z0-9][a-z0-9-]{0,31}$/);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const localized = value => object(value) && Object.entries(value).some(([k,s]) =>
  k !== '__proto__' && typeof s === 'string' && s.trim());
const list = values => Array.isArray(values) ? values : [];

function petPath(value, field) {
  requirePet(typeof value === 'string' && value && !/^[\\/]/.test(value),field);
  return safePath(value.split(/[\\/]/).filter(p=>p && p!=='.').join('/'));
}

function validateAppearance(figure) {
  const axes = list(figure.axes).map(axis => {
    requirePet(petId(axis?.id) && localized(axis.name) && list(axis.options).length,'axes');
    const options = new Set();
    for (const o of axis.options) {
      requirePet(matches(o?.id,/^[a-z0-9]{1,24}$/) && localized(o.name),'axes.options');
      if (o.thumb !== undefined) petPath(o.thumb,'axes.options.thumb');
      options.add(o.id);
    }
    return {id:axis.id,options};
  });
  for (const preset of list(figure.presets)) {
    requirePet(petId(preset?.id) && preset.pick && typeof preset.pick === 'object','presets');
    requirePet(axes.every(a=>a.options.has(preset.pick[a.id])),'presets.pick');
  }
  requirePet(figure.parts === undefined || Array.isArray(figure.parts),'parts');
  const parts = new Set();
  for (const part of list(figure.parts)) {
    requirePet(matches(part?.id,/^[a-z][a-zA-Z0-9_-]{0,31}$/) &&
      localized(part.name) && !parts.has(part.id),'parts');
    parts.add(part.id);
  }
}

function validateVocabulary(words) {
  requirePet(Array.isArray(words),'vocab');
  const taken = new Set();
  function add(name) {
    requirePet(typeof name === 'string' && name.length && name.length <= 32 &&
      !/[,，、\s【】<>＜＞]/.test(name) && !taken.has(name),'vocab.names');
    taken.add(name);
  }
  for (const word of words) {
    requirePet(petId(word?.id),'vocab.id');
    if (!['motion','expression'].includes(word.kind)) continue;
    requirePet(localized(word.about) && Number.isFinite(word.seconds) && word.seconds > 0,'vocab.about/seconds');
    add(word.id);
    for (const aliases of Object.values(word.names ?? {})) {
      requirePet(Array.isArray(aliases),'vocab.names');
      for (const alias of aliases) add(alias);
    }
  }
}

function validateBehavior(figure) {
  requirePet(figure.sounds === undefined || object(figure.sounds),'sounds');
  for (const [name,sound] of Object.entries(figure.sounds ?? {})) {
    requirePet(matches(name,/^[a-z][a-zA-Z0-9-]{0,31}$/),'sounds');
    petPath(sound?.file,'sounds.file');
    const v = sound.volume;
    requirePet(v === undefined || (Number.isFinite(v) && v >= 0 && v <= 1),'sounds.volume');
  }
  requirePet(figure.needs === undefined || Array.isArray(figure.needs),'needs');
  requirePet(figure.moves === undefined || (Array.isArray(figure.moves) && figure.moves.length <= 8),'moves');
  const targets = new Set(['left','center','right','cursor']);
  for (const move of list(figure.moves)) {
    requirePet(petId(move?.id) && !targets.has(move.id) && !Number.isFinite(Number(move.id)) &&
      localized(move.name) && localized(move.about),'moves');
    targets.add(move.id);
    const params = move.params ?? [];
    requirePet(Array.isArray(params) && params.length <= 2,'moves.params');
    const taken = new Set();
    for (const p of params) {
      requirePet(matches(p?.id,/^[a-z][a-zA-Z0-9]{0,23}$/) && !taken.has(p.id) && localized(p.about) &&
        Number.isFinite(p.min) && Number.isFinite(p.max) && p.min < p.max,'moves.params');
      taken.add(p.id);
    }
  }
}

async function checkPet(src, approved) {
  const f = parseFigure(await childFile(src,['figure.json'],2*MiB));
  requirePet(f?.manifest === 2 && f.api === 2,'manifest/api');
  requirePet(petId(f.id) && !['coo','whale','kitten'].includes(f.id),'id');
  requirePet(localized(f.name) && localized(f.about),'name/about');
  requirePet(typeof f.export === 'string' && f.export.length,'export');
  const entry = petPath(f.entry,'entry');
  for (const field of ['model','thumb']) if (f[field] !== undefined) petPath(f[field],field);
  validateAppearance(f);
  validateVocabulary(f.vocab);
  validateBehavior(f);
  if (approved && (approved.figureId!==f.id || approved.entry!==f.entry ||
      JSON.stringify(approved.needs)!==JSON.stringify(f.needs??[])))
    throw Error('本机清单与已确认的形象、脚本入口或权限不一致');
  // A standalone action asset may share an ID with a complete figure.
  // Only install a standalone figure with its entry present, never merge files.
  const main = await lstat(join(src,...entry)).catch(() => null);
  if (!main?.isFile() || !main.size) throw Error('缺少桌宠入口文件，素材请手动下载');
  return slug(f.id);
}

export async function install(archive, packId, config, signal, checkCurrent, approved) {
  await mkdir(config.root, {recursive:true});
  const root = await realpath(config.root);
  const stage = await mkdtemp(join(root, '.avatar-workshop-'));
  try {
    const payload = join(stage,'payload');
    await mkdir(payload);
    const source = await extract(archive, payload, config.marker, signal);
    const id = config.pet ? await checkPet(source,approved) : slug(packId);
    const destination = join(root, id);
    const exists = await lstat(destination).then(() => true, error => { if(error.code === 'ENOENT') return false; throw error; });
    if (exists) throw Error('已有同名作品，保留原目录');
    if (config.pet) {
      for (const child of await readdir(root,{withFileTypes:true})) {
        if (!child.isDirectory() || child.name.startsWith('.')) continue;
        const manifest = await childFile(root,[child.name,'figure.json'],2*MiB).catch(() => null);
        let current;
        if (manifest) { try { current = parseFigure(manifest); } catch { continue; } }
        if (current?.id === id) throw Error('库中已有相同形象 ID，保留原目录');
      }
    }
    signal?.throwIfAborted();
    await checkCurrent?.();
    signal?.throwIfAborted();
    // A racing workshop installation always publishes a nonempty directory. Both POSIX
    // and Windows reject a subsequent directory rename over that committed package.
    await rename(source,destination);
    return destination;
  } finally { await rm(stage,{recursive:true,force:true}); }
}
