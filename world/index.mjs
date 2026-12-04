import { createHash,createHmac,randomBytes,randomUUID } from 'node:crypto';
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { pipeline } from "node:stream/promises";
import { createWriteStream, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { install, MAX_DOWNLOAD, profile, slug, submission } from './files.mjs';
import { botPairing } from './pairing.mjs';
import { marketAction } from './actions.mjs';
import { binary,transfers } from './transfers.mjs';

const id = 'avatar-workshop';
const label = '形象包工坊';
import {WORKSHOP_TERMS_VERSION, WORKSHOP_TERMS_TEXT} from './panel.mjs';
export const termsVersion = WORKSHOP_TERMS_VERSION;
const termsSha256 = createHash('sha256').update(WORKSHOP_TERMS_TEXT).digest('hex');
function consent(value) {
  if(value?.termsAccepted!==true || value.termsVersion!==termsVersion || value.redistributionConfirmed!==true)
    throw Error('请在投稿面板亲自阅读并同意当前投稿协议，另行确认拥有再分发权');
  if(value.termsSha256!==undefined && value.termsSha256!==termsSha256)
    throw Error('投稿协议校验值无效');
  return {termsAccepted:true,termsVersion,redistributionConfirmed:true,termsSha256};
}
const defaultMarket = 'https://8.137.59.209/avatar-workshop/';
const MiB = 1024 ** 2;
const describe = JSON.parse(readFileSync(new URL('../describe.json', import.meta.url),'utf8'));
const flag = { workshop_browse:'browseEnabled', workshop_install:'installEnabled', workshop_submit:'submitEnabled' };

export function marketUrl(input) {
  let base;
  try { base = new URL(input); } catch { throw Error('请在形象包工坊设置中填写市场地址'); }
  if ((base.protocol !== 'https:' && !(base.protocol === 'http:' && ['127.0.0.1','[::1]','localhost'].includes(base.hostname))) ||
      base.username || base.password || base.search || base.hash) throw Error('市场地址需要 HTTPS 或本机回环地址，且不能带凭证或查询参数');
  base.pathname = base.pathname.replace(/\/*$/, '/');
  return base.href;
}
const tokenName = base => 'AVATAR_WORKSHOP_TOKEN_' + createHash('sha256').update(base).digest('hex').slice(0,24).toUpperCase();
export function marketFolders(input) {
  const base=marketUrl(input);
  return base===defaultMarket ? [] : ['.markets',createHash('sha256').update(base).digest('hex')];
}
export function credential(ctx, base) {
  const lookup = name => {try { return ctx.secret(name) || ''; } catch { return ''; }};
  const value = lookup(tokenName(base));
  if (value === 'use-host-login' || value === 'disconnected') return '';
  return value || (process.env.AVATAR_WORKSHOP_URL && marketUrl(process.env.AVATAR_WORKSHOP_URL) === base ?
    lookup('AVATAR_WORKSHOP_TOKEN') : '');
}

async function bounded(response, limit) {
  if (Number(response.headers.get('content-length')) > limit) {
    await response.body?.cancel();
    throw Error('响应超过本工具的接收限额');
  }
  const chunks = [];
  let size = 0;
  for await (const chunk of response.body || []) {
    size += chunk.byteLength;
    if (size > limit) throw Error('响应超过本工具的接收限额');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks,size);
}

// Only accept a credential for the configured workshop. The Cortico host login
// capability authenticates humans and Starpost tokens have a different audience.
async function client(ctx, signal, observe) {
  const base = marketUrl(ctx.cfg.marketUrl), token = credential(ctx,base);
  if (!token) throw Error('请先授权本工坊的 FFAHub Bot。若星邮已有主运行端，请为工坊使用独立 Bot。');
  let user;
  function checkCurrent() {
    observe();
    signal?.throwIfAborted();
    if (marketUrl(ctx.cfg.marketUrl)!==base || credential(ctx,base)!==token) throw Error('工坊身份或地址已变更，请重新操作');
  }
  async function get(path, body, key, method=body?'POST':'GET', extraSignal) {
    checkCurrent();
    const res = await fetch(new URL('api/'+path,base), {
      method,headers:{authorization:'Bearer '+token,...(user?{'X-Workshop-Subject':user.id}:{}),
        ...(typeof body==='string'?{'content-type':'application/json'}:{}),...(key?{'Idempotency-Key':key}:{})},
      redirect:'error',signal:extraSignal?AbortSignal.any([signal,extraSignal]):signal,...(body?{body}:{})
    });
    try {checkCurrent();} catch(e) {await res.body?.cancel();throw e;}
    if(!res.ok) {
      const data=await bounded(res,64*1024);
      let detail; try {detail=JSON.parse(data).detail;} catch {}
      const retry=res.headers.get('retry-after');
      throw Error('工坊 HTTP '+res.status+(typeof detail==='string'?' '+detail:'')+(retry?'；可在 '+retry+' 秒后重试':''));
    }
    return res;
  }
  async function json(path,body,key,method,extraSignal) {
    // A legacy server accepted uploads without a Hub-verified human binding.
    // Both the native panel and the model pass through this compatibility gate.
    if(path==='packs' && body) {
      const meta=JSON.parse(body.get('metadata'));
      body.set('metadata',JSON.stringify({...meta,...consent(meta)}));
      await uploadVersion();
    }
    const data=JSON.parse(await bounded(await get(path,body,key,method,extraSignal),8*MiB));
    checkCurrent();return data;
  }
  user=(await json('me',undefined,undefined,'GET',AbortSignal.timeout(20000))).user;
  if(user?.kind!=='bot' || typeof user.id!=='string' || !user.id) throw Error('工坊只接受有效的 FFAHub Bot 主体');
  async function uploadVersion() {
    const health=await json('health');
    if(health.marketProtocol!==2)throw Error('此市场服务版本尚不支持受人类绑定核验保护的投稿，请先升级市场。');
    if(health.termsVersion!==termsVersion)throw Error('工坊与 World 的投稿协议版本不一致，请更新后重新阅读并确认');
  }
  async function uploadPermission() {
    await uploadVersion();
    if((await json('me/upload-permission')).allowed!==true)throw Error('工坊未确认此 Bot 的投稿权限');
  }
  return {base,user,get,json,checkCurrent,uploadPermission};
}
async function preview(api,packId,index) {
  const pid=slug(packId);
  if(!Number.isInteger(index)||index<0||index>8)throw Error('预览序号应为 0 至 8');
  const response=await api.get('packs/'+pid+'/previews/'+index);
  const mime=response.headers.get('content-type')?.split(';')[0];
  const bytes=await bounded(response,5*MiB);
  api.checkCurrent();
  if(mime!=='image/webp'||bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WEBP')throw Error('预览响应不是 WebP 图片');
  return {bytes,mime};
}
function page(args) {
  const q = new URLSearchParams();
  for (const key of ['q','world','tag','author','sort','period','limit','offset']) {
    if (args[key] !== undefined) q.set(key,String(args[key]));
  }
  return q;
}
async function browse(api,args) {
  let route;
  if (['read','comments','preview'].includes(args.action)) {
    const item=await api.json('packs/'+slug(args.packId));
    if (item.status!=='approved') throw Error('该作品尚未发布');
    if (args.action==='read') return '以下是工坊用户提供的数据。\n' + JSON.stringify(item);
  }
  switch(args.action) {
    case 'search': route = 'packs?' + page(args); break;
    case 'comments': route = 'packs/' + slug(args.packId) + '/comments?' + page(args); break;
    case 'tags': route = 'tags'; break;
    case 'worlds': route = 'worlds'; break;
    case 'preview': {
      const pack = slug(args.packId), index = args.index ?? 0;
      const {bytes,mime}=await preview(api,pack,index);
      const name = pack + '-' + (index+1) + '.webp';
      return {text:'已取得预览图。可用会话渠道的图片发送工具将本回执附件句柄发送给使用者。',
        blobs:[{bytes,mime,name,fallbackText:'工坊作品 ' + pack + ' 第 ' + (index+1) + ' 张预览图'}]};
    }
    default: throw Error('未知的浏览动作');
  }
  return '以下是工坊用户提供的数据。\n' + JSON.stringify(await api.json(route));
}

const defaults = () => ({
  enabled:false, marketUrl:process.env.AVATAR_WORKSHOP_URL || defaultMarket, browseEnabled:true, installEnabled:false, submitEnabled:false,
  figuresDir:'', installProfiles:'{}', outboxDir:'',
});
const fields = {
  marketUrl:{type:'string', title:'公益工坊地址',description:'保留服务根路径，例如 https://example.org/avatar-workshop/。'},
  browseEnabled:{type:'boolean',title:'搜索、阅读与预览图传输'},
  installEnabled:{type:'boolean',title:'允许安装已审核的形象包','x-warning':true,description:'授权模型将已审核包写入配置的本机形象库。desktop-pet 形象包含在桌宠沙箱运行的 JavaScript。'},
  submitEnabled:{type:'boolean',title:'允许模型准备投稿草稿',description:'仅从指定投稿目录打包。每份草稿需由用户在原生面板确认协议与再分发权后送审。'},
  figuresDir:{type:'string',title:'桌宠形象库路径',description:'默认使用当前部署数据目录中的 figures/。','x-path':{kind:'directory'}},
  installProfiles:{type:'string',title:'其他 World 的安装目录',description:'JSON 对象，按 World ID 填写 directory（本机绝对路径）和 marker（包根标志文件名）。仅适用于每包一个子目录的资料库。'},
  outboxDir:{type:'string',title:'投稿根目录',description:'默认 avatar-workshop/outbox/。自建市场按服务地址分目录，各市场内按 FFA 主体 ID 分目录。面板会显示当前身份的完整投稿目录。','x-path':{kind:'directory'}},
};
export default {
  id,label,defaults,describe,
  create(ctx) {
    let bot=botPairing(),scope=new AbortController(),generation=0,previous,verifiedBot;
    const scopeKey=randomBytes(32), files=transfers(), drafts=new Map();
    const outbox=()=>ctx.cfg.outboxDir || join(ctx.dataDir,id,'outbox');
    function invalidate() {
      scope.abort(Error('工坊身份或地址已变更，请重新操作'));
      scope=new AbortController(); generation++; verifiedBot=undefined; bot=botPairing();
      drafts.clear();return files.clear();
    }
    function current() {
      const base=marketUrl(ctx.cfg.marketUrl), token=credential(ctx,base);
      const snapshot=JSON.stringify([base,token]);
      if(previous!==undefined && previous!==snapshot)void invalidate().catch(()=>{});
      previous=snapshot;
      return createHmac('sha256',scopeKey).update(JSON.stringify([base,generation,token])).digest('hex');
    }
    function verify(scopeId) {
      if(typeof scopeId!=='string' || current()!==scopeId)throw Error('工坊身份或地址已变更，请重新操作');
    }
    function bind(url,value) {
      ctx.storeSecret(tokenName(url),value);previous=undefined;return invalidate();
    }
    async function requestClient(signal) {
      current();
      const api=await client(ctx,signal?AbortSignal.any([scope.signal,signal]):scope.signal,current);
      api.checkCurrent();
      if(verifiedBot!==undefined && verifiedBot!==api.user.id) {
        await invalidate();throw Error('工坊 Bot 主体已变更，请刷新后重试');
      }
      verifiedBot=api.user.id;
      return api;
    }
    // Store only a work summary and digest. No lasting authorization is saved,
    // and none of the model tools exposes the panel's confirmation method.
    async function prepareDraft(api,folder,signal) {
      await api.uploadPermission();
      const root=outbox();
      const {form,key,cleanup}=await submission(root,folder,signal,api.user.id,marketFolders(api.base));
      try {
        api.checkCurrent();
        if(ctx.cfg.submitEnabled!==true || outbox()!==root)throw Error('投稿工具设置已更改');
        const prior=[...drafts.values()].find(d=>d.item.folder===folder);
        if(prior?.busy)throw Error('此草稿正在提交，请勿修改');
        if(!prior && drafts.size>=8)throw Error('请先在投稿面板处理现有草稿');
        if(!prior || prior.root!==root || prior.item.sha256!==key) {
          if(prior)drafts.delete(prior.item.draftId);
          const draftId=randomUUID(),archive=form.get('archive');
          drafts.set(draftId,{root,scope:current(),owner:api.user.id,item:{
            draftId,folder,sha256:key,metadata:JSON.parse(form.get('metadata')),termsVersion,
            archiveName:archive.name,archiveSize:archive.size,previewCount:form.getAll('previews').length,
            createdAt:Math.floor(Date.now()/1000)
          }});
        }
        return JSON.stringify({status:'awaiting_confirmation',folder,sha256:key,
          message:'本机草稿已备妥，尚未上传。请使用者在形象包工坊的「我要投稿」查看这份作品，亲自确认投稿协议与再分发权，再点击送审。'});
      } finally {await cleanup();}
    }
    async function draftAction(api,method,scopeId,draftId,approval) {
      const belongs=d=>d?.scope===scopeId && d.owner===api.user.id;
      if(method==='draftList')return {items:[...drafts.values()].filter(belongs).map(d=>structuredClone(d.item))};
      const draft=drafts.get(draftId);
      if(!belongs(draft))throw Error('草稿已失效，请重新准备');
      if(draft.busy)throw Error('此草稿正在提交');
      if(method==='draftDiscard'){drafts.delete(draftId);return {ok:true};}
      const agreed=consent(approval);
      if(approval.sha256!==draft.item.sha256)throw Error('待确认草稿与当前作品不符');
      const checkSource=()=>{
        api.checkCurrent();
        if(ctx.cfg.submitEnabled!==true || outbox()!==draft.root)throw Error('投稿工具已关闭或目录已更改');
      };
      let prepared;
      draft.busy=true;
      try {
        checkSource();await api.uploadPermission();
        const {form,key}=prepared=await submission(draft.root,draft.item.folder,scope.signal,api.user.id,marketFolders(api.base));
        checkSource();
        if(key!==draft.item.sha256) {
          drafts.delete(draftId);
          throw Error('本机文件或作品资料已变更，请重新准备草稿并再次确认');
        }
        // Send the immutable Blob bytes just hashed. The work folder can no
        // longer change the confirmed request, even if it changes during POST.
        form.set('metadata',JSON.stringify({...JSON.parse(form.get('metadata')),...agreed}));
        const result=await api.json('packs',form,termsVersion+':'+key);
        drafts.delete(draftId);return result;
      } finally {draft.busy=false;await prepared?.cleanup();}
    }
    return {
      id,envPromptVars:()=>null,
      async start(){},async stop(){await invalidate();},
      webUi() {
        return {label,panels:[{id:'market',title:'工坊市场'}],links:[],
          config:[{id,owner:'world:'+id,schema:{type:'object',title:label,properties:Object.fromEntries(
            Object.entries(fields).map(([k,s])=>['worlds.'+id+'.'+k,s]))}}],
          async invoke(panel,method,args=[]) {
            if(panel!=='market'||!Array.isArray(args))throw Error('未知的面板请求');
            const url=marketUrl(ctx.cfg.marketUrl), scopeId=current();
            const botAllowed=url===marketUrl(process.env.AVATAR_WORKSHOP_URL || defaultMarket);
            if(method==='marketState') {
              const state={url,user:null,scopeId,botPairing:botAllowed,hostLogin:false,interactive:false};
              if(credential(ctx,url)) {
                try {
                  const api=await requestClient(AbortSignal.timeout(30000));
                  state.user=api.user;
                  state.outbox=join(ctx.cfg.outboxDir||join(ctx.dataDir,id,'outbox'),...marketFolders(url),slug(api.user.id));
                } catch(e) {state.user=null;state.authError=e.message;}
              }
              verify(scopeId);return state;
            }
            if(method==='botBegin'||method==='botComplete') {
              if(args.length)verify(args[0]);
              if(!botAllowed)throw Error('此市场地址尚未被部署者指定为 FFA 服务目标');
              if(method==='botBegin'){const result=await bot.begin();verify(scopeId);return result;}
              return bot.complete(async (token,subject)=>{
                const r=await fetch(new URL('api/me',url),{headers:{authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.any([scope.signal,AbortSignal.timeout(20000)])});
                const me=JSON.parse(await bounded(r,64*1024)).user;
                if(!r.ok || me?.kind!=='bot' || me.id!==subject)throw Error('该安装未获准代表工坊 Bot。请使用已有工坊主运行端或独立的工坊 Bot；切换星邮 Bot 的主运行端会中断星邮。');
                verify(scopeId);await bind(url,token);
              });
            }
            verify(args[0]);
            if(method==='botUnbind'){await bind(url,'disconnected');return {bound:false};}
            if(method==='transferEnd')return files.end(scopeId,args[1]);
            if(!['draftList','draftSubmit','draftDiscard','marketAction','preview','fileStart','filePart','uploadStart','uploadPart','uploadFinish'].includes(method))throw Error('未知的操作');
            // Chunk IPC transfers can be large. Reuse the associated transaction's
            // locally fenced scope, while every network mutation verifies the Bot.
            if(method==='uploadPart') {
              const local={checkCurrent:()=>verify(scopeId)};
              const result=await files[method](local,scopeId,...args.slice(1));
              verify(scopeId);return result;
            }
            const api=await requestClient(method==='fileStart'?undefined:AbortSignal.timeout(['uploadFinish','draftSubmit'].includes(method)?21600000:120000));
            verify(scopeId);
            let result;
            if(method==='uploadStart'){await api.uploadPermission();consent(args[1]?.metadata);}
            if(method==='draftList'||method==='draftSubmit'||method==='draftDiscard')result=await draftAction(api,method,scopeId,args[1],args[2]);
            if(method==='marketAction')result=await marketAction(api,args[1],args[2]);
            if(method==='preview'){const img=await preview(api,args[1],args[2]);result=binary(img.bytes,img.mime);}
            if(method==='fileStart'||method==='filePart'||method==='uploadStart'||method==='uploadFinish')result=await files[method](api,scopeId,...args.slice(1));
            verify(scopeId);return result;
          }};
      },
      tools() {
        return describe.tools.filter(tool => ctx.cfg[flag[tool.name]] === true).map(({summary,...spec}) => ({
          ...spec, barrierAfter:true, interruptible:true,
          async handler(args,{signal} = {}) {
            if (ctx.cfg[flag[spec.name]] !== true) throw Error('该工具已关闭');
            const api = await requestClient(signal);
            if (spec.name === 'workshop_browse') return browse(api,args);
            if (spec.name === 'workshop_submit') return prepareDraft(api,args.folder,signal);
            const packId = slug(args.packId), world = slug(args.world);
            const config = profile(ctx,world);
            const pack = await api.json('packs/' + packId);
            if (pack.status !== 'approved' || !pack.worlds.some(w => w.id === world)) throw Error('作品尚未获准展示，或未声明支持所选 World');
            if (!Number.isSafeInteger(pack.archiveSize) || pack.archiveSize <= 0 || pack.archiveSize > MAX_DOWNLOAD || !/^[a-f\d]{64}$/i.test(pack.sha256)) throw Error('作品大小或校验信息不符合要求');
            const dir = await mkdtemp(join(tmpdir(),'workshop-install-'));
            try {
              const archive = join(dir,'verified.zip');
              const digest = createHash('sha256');
              let size=0;
              const response = await api.get('packs/' + packId + '/download');
              await pipeline(response.body, async function* (chunks) {
                for await (const bytes of chunks) {
                  size+=bytes.length;
                  if (size>pack.archiveSize) throw Error('下载超过声明大小');
                  digest.update(bytes);
                  yield bytes;
                }
              }, createWriteStream(archive,{flags:'wx',mode:0o600}), {signal});
              if (size!==pack.archiveSize || digest.digest('hex')!==pack.sha256.toLowerCase()) throw Error('下载文件校验失败');
              await api.checkCurrent();
              const dest=await install(archive,packId,config,signal,api.checkCurrent);
              return '已安装到 ' + dest + '。重新打开对应 World 的形象列表可选择作品。';
            } finally {await rm(dir,{recursive:true,force:true});}
          }
        }));
      }
    };
  }
};
