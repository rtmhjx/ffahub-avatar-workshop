import { createHash,createHmac,randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { install, MAX_ARCHIVE, profile, slug, submission } from './files.mjs';
import { botPairing } from './pairing.mjs';

const id = 'avatar-workshop';
const label = '形象包工坊';
const defaultMarket = 'https://8.137.59.209/avatar-workshop/';
const hubOrigins = new Set(['https://ffahub.net','https://8.148.13.225:8443']);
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
  if (value === 'use-host-login') return '';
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

function hostLogin(ctx,base) {
  if (base !== marketUrl(process.env.AVATAR_WORKSHOP_URL || defaultMarket)) return undefined;
  return ctx.hostServices?.get('ffa-hub.login');
}

async function hostGrant(capability) {
  const login = await capability.signIn();
  if (login.status !== 'ready') throw Error('宿主 FFA 登录状态为 ' + String(login.status) + '。请在 World 页完成宿主登录及本工坊的服务授权。');
  const s = login.session;
  if (!hubOrigins.has(s?.issuer) || s.audience !== 'avatar-workshop' || s.scope !== 'login' ||
      !s.accessToken || typeof s.accessToken !== 'string') throw Error('宿主提供的 FFA 登录凭据不属于本工坊');
  return s.accessToken;
}

async function client(ctx, signal) {
  const base = marketUrl(ctx.cfg.marketUrl);
  const cap = hostLogin(ctx,base);
  const manual = credential(ctx,base);
  const token = manual || (cap && await hostGrant(cap));
  if (!token) throw Error('请先在 World 面板绑定此市场使用的 FFA 服务令牌');
  async function checkCurrent() {
    signal?.throwIfAborted();
    if (marketUrl(ctx.cfg.marketUrl) !== base || credential(ctx,base) !== manual || (!manual && await hostGrant(cap) !== token)) {
      throw Error('工坊身份或地址已变更，请重新操作');
    }
    signal?.throwIfAborted();
  }
  async function get(path, body, key) {
    await checkCurrent();
    const response = await fetch(new URL('api/' + path,base), {
      method: body ? 'POST' : 'GET', headers:{authorization:'Bearer ' + token,...(key ? {'Idempotency-Key':key} : {})},
      redirect:'error', signal, ...(body ? {body} : {}),
    });
    if (!response.ok) {
      const data = await bounded(response,64 * 1024);
      let detail;
      try { detail=JSON.parse(data).detail; } catch { /* Non-JSON reverse proxy response. */ }
      const retry = response.headers.get('retry-after');
      throw Error('工坊 HTTP ' + response.status + (typeof detail === 'string' ? ' ' + detail : '') + (retry ? '；可在 ' + retry + ' 秒后重试' : ''));
    }
    return response;
  }
  return { base, get, checkCurrent, async json(path,body,key) {
    const result=JSON.parse(await bounded(await get(path,body,key),2 * MiB));
    await checkCurrent();
    return result;
  }};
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
      if (!Number.isInteger(index) || index < 0 || index > 8) throw Error('预览序号应为 0 至 8');
      const response = await api.get('packs/' + pack + '/previews/' + index);
      const mime = response.headers.get('content-type')?.split(';')[0];
      const bytes = await bounded(response,5 * MiB);
      await api.checkCurrent();
      if (mime !== 'image/webp' || bytes.toString('ascii',0,4) !== 'RIFF' || bytes.toString('ascii',8,12) !== 'WEBP') throw Error('预览响应不是 WebP 图片');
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
  submitEnabled:{type:'boolean',title:'允许从投稿目录上传',description:'仅上传指定投稿目录中的成品和预览图。'},
  figuresDir:{type:'string',title:'桌宠形象库路径',description:'默认使用当前部署数据目录中的 figures/。','x-path':{kind:'directory'}},
  installProfiles:{type:'string',title:'其他 World 的安装目录',description:'JSON 对象，按 World ID 填写 directory（本机绝对路径）和 marker（包根标志文件名）。仅适用于每包一个子目录的资料库。'},
  outboxDir:{type:'string',title:'投稿根目录',description:'默认 avatar-workshop/outbox/。自建市场按服务地址分目录，各市场内按 FFA 主体 ID 分目录。面板会显示当前身份的完整投稿目录。','x-path':{kind:'directory'}},
};
export default {
  id,label,defaults,describe,
  create(ctx) {
    const bot = botPairing();
    let scope = new AbortController();
    let generation=0;
    const scopeKey=randomBytes(32);
    function invalidate() {
      scope.abort(new Error('工坊身份已变更，请重新操作'));
      scope = new AbortController();
      generation++;
    }
    function bind(url,value) {
      ctx.storeSecret(tokenName(url),value);
      invalidate();
    }
    function requestClient(signal) {
      return client(ctx,signal ? AbortSignal.any([scope.signal,signal]) : scope.signal);
    }
    return {
      id,
      envPromptVars:() => null,
      async start() {}, async stop() {invalidate();},
      webUi() {
        let base;
        try {base = marketUrl(ctx.cfg.marketUrl);} catch {}
        return {label,panels:[{id:'market',title:'工坊市场'}], links:base ? [{label:'打开形象包市场',href:base}] : [],
          config:[{id,owner:'world:' + id,schema:{type:'object',title:label,properties:Object.fromEntries(
            Object.entries(fields).map(([k,s]) => ['worlds.' + id + '.' + k,s]))}}],
          async invoke(panel,method,args) {
            if (panel !== 'market') throw Error('未知的面板');
            const url = marketUrl(ctx.cfg.marketUrl);
            const capability = hostLogin(ctx,url);
            if (method === 'scopeId') {
              const active=credential(ctx,url) || (capability ? await hostGrant(capability) : '');
              return createHmac('sha256',scopeKey).update(JSON.stringify([url,generation,active])).digest('hex');
            }
            const allowPairing=url === marketUrl(process.env.AVATAR_WORKSHOP_URL || defaultMarket);
            if (method === 'marketUrl') return {url,bound:!!credential(ctx,url),hostLogin:!!capability,interactive:!!capability?.interactive,botPairing:allowPairing};
            if (method === 'botBegin' || method === 'botComplete') {
              if (!allowPairing) throw Error('此市场地址尚未被部署者指定为 FFA 服务目标');
              if (method === 'botBegin') return bot.begin();
              return bot.complete(async token => {
                const r=await fetch(new URL('api/me',url),{headers:{authorization:'Bearer '+token},redirect:'error',signal:AbortSignal.timeout(20000)});
                if (!r.ok || JSON.parse(await bounded(r,64*1024)).user?.kind !== 'bot') throw Error('请在 FFA Hub 将本安装设为该 Bot 的主运行端，然后重试');
                bind(url,token);
              });
            }
            if (method === 'exchangeCode') {
              if (args[0] !== url || !/^[A-Za-z0-9_-]{32}$/.test(args[1])) throw Error('工坊地址已变更或连接码无效');
              const reply = await fetch(new URL('api/auth/world-exchange',url),{
                method:'POST',redirect:'error',headers:{'content-type':'application/json'},body:JSON.stringify({code:args[1]}),signal:AbortSignal.timeout(20000)
              });
              const value = JSON.parse(await bounded(reply,64*1024));
              if (!reply.ok || typeof value.token !== 'string' || !/^[A-Za-z0-9_-]{8,2048}$/.test(value.token) ||
                  !Number.isSafeInteger(value.expiresAt) || value.expiresAt <= Date.now()/1000) throw Error('连接码无效、已到期或已使用');
              bind(url,value.token);
              return {expiresAt:value.expiresAt};
            }
            if (method === 'hostSelect') {
              if (!capability) throw Error('宿主没有提供 FFA 登录能力');
              await hostGrant(capability);
              bind(url,'use-host-login');
              return {ready:true};
            }
            if (method === 'hostBegin') {
              if (!capability?.interactive) throw Error('请在管理共同登录的 World 发起 FFA 登录');
              const flow = await capability.interactive.begin();
              const target = new URL(flow.authorizationUrl);
              if (!hubOrigins.has(target.origin) || target.username || target.password || !/^[A-Z0-9_-]{8}$/.test(flow.shortCode)) throw Error('宿主返回了无效的登录地址或短码');
              return {url:target.href,code:flow.shortCode};
            }
            if (method === 'hostComplete') {
              if (!capability?.interactive) throw Error('请在管理共同登录的 World 完成 FFA 登录');
              const {status} = await capability.interactive.complete();
              if (status !== 'ready') throw Error('宿主等待 FFA 登录确认');
              await hostGrant(capability);
              bind(url,'use-host-login');
              return {ready:true};
            }
            if (method === 'catalog') {
              const q = String(args[0] ?? '').slice(0,120);
              const offset = Math.min(1000000, Math.max(0,Number(args[1]) || 0));
              const api=await requestClient(AbortSignal.timeout(30000));
              const [page,me]=await Promise.all([api.json('packs?' + new URLSearchParams({q,offset,limit:'8'})),api.json('me')]);
              const outbox=ctx.cfg.outboxDir || join(ctx.dataDir,id,'outbox');
              return {...page,viewerId:me.user.id,outbox:join(outbox,...marketFolders(api.base),slug(me.user.id))};
            }
            if (method === 'cover') {
              const api = await requestClient(AbortSignal.timeout(60000));
              const pack = await api.json('packs/' + slug(args[0]));
              if (pack.status !== 'approved') throw Error('该作品尚未发布');
              const image = (await browse(api,{action:'preview',packId:pack.id,index:pack.coverIndex})).blobs[0];
              return {$binary:{mime:image.mime,base64:image.bytes.toString('base64')}};
            }
            if (method === 'bindToken') {
              if (args[0] !== url || typeof args[1] !== 'string' || !/^\S{8,8192}$/.test(args[1])) throw Error('市场地址已变更或令牌无效');
              // Confirm the token is valid for this service before replacing the stored one.
              const probe = await fetch(new URL('api/me',url),{redirect:'error',headers:{authorization:'Bearer ' + args[1]},signal:AbortSignal.timeout(15000)});
              const me = JSON.parse(await bounded(probe,64*1024));
              if (!probe.ok || !me.user?.id) throw Error('此市场未接受该身份');
              bind(url,args[1]);
              return {bound:true};
            }
            throw Error('未知的操作');
          }};
      },
      tools() {
        return describe.tools.filter(tool => ctx.cfg[flag[tool.name]] === true).map(({summary,...spec}) => ({
          ...spec, barrierAfter:true, interruptible:true,
          async handler(args,{signal} = {}) {
            if (ctx.cfg[flag[spec.name]] !== true) throw Error('该工具已关闭');
            const api = await requestClient(signal);
            if (spec.name === 'workshop_browse') return browse(api,args);
            if (spec.name === 'workshop_submit') {
              const me = await api.json('me');
              const root=ctx.cfg.outboxDir || join(ctx.dataDir,id,'outbox');
              const {form,key} = await submission(root,args.folder,signal,me.user.id,marketFolders(api.base));
              await api.checkCurrent();
              return JSON.stringify(await api.json('packs',form,key));
            }
            const packId = slug(args.packId), world = slug(args.world);
            const config = profile(ctx,world);
            const pack = await api.json('packs/' + packId);
            if (pack.status !== 'approved' || !pack.worlds.some(w => w.id === world)) throw Error('作品尚未获准展示，或未声明支持所选 World');
            if (!Number.isSafeInteger(pack.archiveSize) || pack.archiveSize <= 0 || pack.archiveSize > MAX_ARCHIVE || !/^[a-f\d]{64}$/i.test(pack.sha256)) throw Error('作品大小或校验信息不符合要求');
            const archive = await bounded(await api.get('packs/' + packId + '/download'),pack.archiveSize);
            if (archive.length !== pack.archiveSize || createHash('sha256').update(archive).digest('hex') !== pack.sha256.toLowerCase()) throw Error('下载文件校验失败');
            await api.checkCurrent();
            const dest = await install(archive,packId,config,signal,api.checkCurrent);
            return '已安装到 ' + dest + '。重新打开对应 World 的形象列表可选择作品。';
          }
        }));
      }
    };
  }
};
