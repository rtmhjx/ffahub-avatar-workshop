import {createHash,randomUUID} from 'node:crypto';
import {mkdtemp,open,rm} from 'node:fs/promises';
import {openAsBlob} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {MAX_ARCHIVE,MAX_DOWNLOAD,slug} from './files.mjs';

const MiB=1024**2, chunkSize=MiB, lifetime=5*60_000;
export const binary=(data,mime)=>({$binary:{mime,base64:data.toString('base64')}});
function file(f,archive,download=false) {
  if (!f || typeof f.name!=='string' || !f.name || f.name.length>(download?370:360) || /[\\/\u0000-\u001f\u007f]/.test(f.name) ||
      !Number.isSafeInteger(f.size) || f.size<1 || f.size>(download?MAX_DOWNLOAD:archive?MAX_ARCHIVE:5*MiB)) throw Error('投稿文件名称或大小不符合要求');
  return {name:f.name,size:f.size,received:0};
}

export function transfers() {
  const active=new Map();
  async function drop(t) {
    if (!t) return;
    active.delete(t.id);clearTimeout(t.timer);
    t.abort.abort(Error('文件传输已经结束'));
    try {await t.reader?.cancel();} catch {}
    if (t.dir) await rm(t.dir,{recursive:true,force:true,maxRetries:4,retryDelay:80});
  }
  function touch(t,ttl=lifetime) {
    clearTimeout(t.timer);
    t.timer=setTimeout(()=>{drop(t).catch(()=>{});},ttl);
    t.timer.unref();
  }
  function start(scope,type) {
    if (active.size>=3) throw Error('请先结束已有文件传输');
    const t={id:randomUUID(),scope,type,abort:new AbortController(),busy:false};
    active.set(t.id,t);touch(t);return t;
  }
  function use(scope,id,type) {
    const t=active.get(id);
    if (!t || t.scope!==scope || (type && t.type!==type)) throw Error('文件传输已结束或身份已变更');
    touch(t);return t;
  }
  async function locked(t,fn) {
    if (t.busy) throw Error('上一分块仍在传输，请稍后重试');
    t.busy=true;
    try {const result=await fn();t.abort.signal.throwIfAborted();return result;} finally {t.busy=false;}
  }
  return {
    clear:()=>Promise.all([...active.values()].map(drop)),
    end:async(scope,id)=>{await drop(use(scope,id));return {ok:true};},
    async fileStart(api,scope,packId) {
      const id=slug(packId),p=await api.json('packs/'+id);
      const spec=file({size:p.archiveSize,name:p.archiveName},true,true);
      if (!/^[a-f0-9]{64}$/i.test(p.sha256)) throw Error('归档校验信息无效');
      const t=start(scope,'download');
      try {
        const res=await api.get('packs/'+id+'/download',undefined,undefined,'GET',t.abort.signal);
        if (!res.body || (res.headers.has('content-length')&&Number(res.headers.get('content-length'))!==spec.size)) {await res.body?.cancel();throw Error('归档大小不符');}
        Object.assign(t,{packId:id,pending:p.status!=='approved',reader:res.body.getReader(),size:spec.size,sha:p.sha256.toLowerCase(),hash:createHash('sha256'),offset:0,carry:Buffer.alloc(0)});
        await api.checkCurrent();t.abort.signal.throwIfAborted();
        return {transferId:t.id,size:spec.size,name:spec.name,sha256:t.sha};
      } catch(e) {await drop(t);throw e;}
    },
    async filePart(api,scope,id,offset) {
      const t=use(scope,id,'download');
      return locked(t,async()=>{
        if(t.pending) {
          try {await api.json('packs/'+t.packId+'?accessOnly=true');} catch(e){await drop(t);throw e;}
        }
        if(t.last && t.lastOffset===offset)return binary(t.last,'application/zip');
        if(!Number.isSafeInteger(offset)||offset!==t.offset||offset>=t.size)throw Error('下载分块位置无效');
        try {
          const count=Math.min(chunkSize,t.size-offset),buf=Buffer.allocUnsafe(count);
          for(let pos=0;pos<count;) {
            if(!t.carry.length) {
              const {value,done}=await t.reader.read();
              if(done)throw Error('归档提前结束');
              t.carry=Buffer.from(value.buffer,value.byteOffset,value.byteLength);
            }
            const n=Math.min(count-pos,t.carry.length);
            t.carry.copy(buf,pos,0,n);t.carry=t.carry.subarray(n);pos+=n;
          }
          t.hash.update(buf);t.offset+=count;
          if(t.offset===t.size && (t.carry.length || !(await t.reader.read()).done || t.hash.digest('hex')!==t.sha)) throw Error('下载归档校验失败');
          await api.checkCurrent();t.last=buf;t.lastOffset=offset;return binary(buf,'application/zip');
        } catch(e){await drop(t);throw e;}
      });
    },
    async uploadStart(api,scope,form) {
      if(!form || !form.metadata || typeof form.metadata!=='object'||Array.isArray(form.metadata)||Buffer.byteLength(JSON.stringify(form.metadata))>65536 ||
          !Array.isArray(form.previews)||form.previews.length>9 || (form.key!==undefined && (typeof form.key!=='string'||!/^[A-Za-z0-9._:-]{1,128}$/.test(form.key)))) throw Error('投稿参数无效');
      const files=[file(form.archive,true),...form.previews.map(f=>file(f,false))];
      const t=start(scope,'upload');
      try {
        t.dir=await mkdtemp(join(tmpdir(),'avatar-workshop-'));
        Object.assign(t,{files,metadata:JSON.stringify(form.metadata),key:form.key||randomUUID()});
        await api.checkCurrent();t.abort.signal.throwIfAborted();return {transferId:t.id};
      } catch(e){await drop(t);throw e;}
    },
    async uploadPart(api,scope,id,index,offset,b64) {
      const t=use(scope,id,'upload');
      return locked(t,async()=>{
        const f=t.files[index];
        if (!Number.isInteger(index)||index<0||!f||!Number.isSafeInteger(offset)||offset<0||typeof b64!=='string'||
            !b64||b64.length>Math.ceil(chunkSize/3)*4||b64.length%4|| !/^[A-Za-z0-9+/]+={0,2}$/.test(b64)) throw Error('上传分块无效或顺序错误');
        const bytes=Buffer.from(b64,'base64');
        if(bytes.length<1||bytes.length>chunkSize||offset+bytes.length>f.size || bytes.toString('base64')!==b64)throw Error('上传分块超出约定大小或编码无效');
        const fingerprint=createHash('sha256').update(bytes).digest('hex');
        if(offset!==f.received){
          if(f.lastOffset===offset && f.lastDigest===fingerprint)return {received:f.received};
          throw Error('上传分块无效或顺序错误');
        }
        const handle=await open(join(t.dir,String(index)),offset?'r+':'wx',0o600);
        try {let n=0;while(n<bytes.length){const {bytesWritten}=await handle.write(bytes,n,bytes.length-n,offset+n);if(!bytesWritten)throw Error('未能写入分块');n+=bytesWritten;}} finally {await handle.close();}
        f.received+=bytes.length;f.lastOffset=offset;f.lastDigest=fingerprint;await api.checkCurrent();return {received:f.received};
      });
    },
    async uploadFinish(api,scope,id) {
      const t=use(scope,id,'upload');
      const reply=await locked(t,async()=>{
        if(t.files.some(f=>f.received!==f.size))throw Error('请先传完所有文件');
        touch(t,6*60*60_000);
        const form=new FormData();form.append('metadata',t.metadata);
        for(const [index,f] of t.files.entries()) {
          form.append(index?'previews':'archive',await openAsBlob(join(t.dir,String(index))),f.name);
        }
        try {return await api.json('packs',form,t.key,'POST',t.abort.signal);} finally {if(active.has(t.id))touch(t);}
      });
      await drop(t);return reply;
    }
  };
}
