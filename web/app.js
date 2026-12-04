/* Cortico Avatar Workshop — vanilla JS, same-origin API, strict-CSP compatible. */
(() => {
  "use strict";
  const API="api/", PAGE_SIZE=24;
  const state={me:null,meChecked:false,meError:null,route:"",routeSeq:0,page:0,total:0,filters:{},worlds:[],tags:[],lookupsReady:false,lookupError:null,detail:null,comments:[],commentTotal:0,commentOffset:0,commentLimit:30,uploadFiles:[],uploadUrls:[],coverIndex:0,packRequestSeq:0,commentRequestSeq:0,commentActionSeq:0,adminActionSeq:0,uploadSelectionSeq:0,adminTab:"queue",adminPages:{queue:0,users:0,published:0},adminTotals:{},minePage:0,mineTotal:0};
  const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
  const app=$("#app-view"), notice=$("#notice");
  const idempotency=new WeakMap();
  const esc=v=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const endpoint=p=>API+p.replace(/^\/+/,"");
  const qs=o=>new URLSearchParams(Object.entries(o).filter(([,v])=>v!==""&&v!==null&&v!==undefined)).toString();
  const fmtDate=n=>n?new Date(Number(n)*1000).toLocaleDateString("zh-CN",{year:"numeric",month:"2-digit",day:"2-digit"}):"日期未提供";
  const fmtSize=n=>!n?"大小未知":n<1048576?`${(n/1024).toFixed(0)} KB`:`${(n/1048576).toFixed(1)} MB`;
  const initials=s=>Array.from(String(s||"？"))[0];
  function idempotencyKey(form, fingerprint){let entry=idempotency.get(form);if(!entry||entry.fingerprint!==fingerprint){entry={fingerprint,key:crypto.randomUUID()};idempotency.set(form,entry);}return entry.key;}
  function rotateIdempotency(form){if(form)idempotency.delete(form);}
  function bindIdempotencyEdits(form){if(!form||form.dataset.idempotencyBound)return;form.dataset.idempotencyBound="1";const changed=()=>rotateIdempotency(form);form.addEventListener("input",changed);form.addEventListener("change",changed);}
  function detailText(value){if(Array.isArray(value))return value.map(x=>typeof x==="string"?x:(x?.msg||x?.message||JSON.stringify(x))).join("； ");if(value&&typeof value==="object")return value.msg||value.message||JSON.stringify(value);return value==null?"":String(value);}
  // A document belongs to one account. Never replay its operations after a switch.
  const session = new AbortController();
  const writes = new Set();
  let checking = null, checkAgain = false;
  const sessionNoticeKey = "avatar-workshop:session-notice";
  const sessionMessages = {
    switched: "工坊账号或权限已变更。请确认当前账号后重新操作。",
    expired: "登录状态已失效，请重新登录。",
    logout: "已退出登录。"
  };
  function discardSession(reason) {
    if (session.signal.aborted) return;
    session.abort();
    state.routeSeq++;
    state.meChecked = false;
    clearUpload();
    state.me = state.detail = null;
    state.comments = state.worlds = state.tags = [];
    state.filters = {};
    state.userQuery = "";
    clearNotice();
    app.replaceChildren();
    $("#message-dialog").close();
    $("#dialog-body").replaceChildren();
    $("#account-area").replaceChildren();
    document.body.replaceChildren(document.createTextNode(sessionMessages[reason]));
    document.body.inert = true;
    try { sessionStorage.setItem(sessionNoticeKey, reason); } catch {}
    if (reason === "logout") history.replaceState(null, "", "#/");
    else if (state.route === "admin-review") history.replaceState(null, "", "#/admin");
    location.reload();
  }
  function showSessionNotice() {
    try {
      const reason = sessionStorage.getItem(sessionNoticeKey);
      sessionStorage.removeItem(sessionNoticeKey);
      if (Object.hasOwn(sessionMessages, reason)) noticeMsg(sessionMessages[reason]);
    } catch {}
  }
  async function api(path, opts = {}) {
    const signal = session.signal;
    // A stale success or error must not reach view handlers while navigating.
    const discarded = () => new Promise(() => {});
    if (signal.aborted) return discarded();
    const resource = path.replace(/^\/+/, "").split("?")[0];
    const business = !["me", "health", "terms"].includes(resource) && !resource.startsWith("auth/");
    const write = !["GET", "HEAD"].includes((opts.method || "GET").toUpperCase());
    const h = new Headers(opts.headers || {});
    if (business && state.me) h.set("X-Workshop-Subject", state.me.id);
    if (opts.body && !(opts.body instanceof FormData) && !h.has("Content-Type")) h.set("Content-Type", "application/json");
    if (write && writes.has(resource)) throw new Error("上一次操作仍在处理中，请稍候。");
    if (write) writes.add(resource);
    try {
      if (write && checking) await checking;
      if (signal.aborted) return discarded();
      let r, body = null;
      try {
        r = await fetch(endpoint(path), {...opts, headers:h, signal, cache:"no-store", credentials:"same-origin"});
        if (r.status !== 204) {
          const ct = r.headers.get("content-type") || "";
          body = ct.includes("json") ? await r.json() : await r.text();
        }
      } catch {
        if (signal.aborted) return discarded();
        throw new Error("无法连接服务或读取响应，请检查网络后重试。");
      }
      if (signal.aborted) return discarded();
      if (!r.ok) {
        const d = body && typeof body === "object" ? body.detail : body;
        const msg = detailText(d) || ({401:"登录状态已失效，请重新登录。",403:"当前账号没有执行此操作的权限。",404:"内容不存在或当前不可见。",422:"提交内容未通过校验。",429:"操作过于频繁，请稍后再试。"}[r.status] || `请求失败（${r.status}）。`);
        if (business && state.me && (r.status === 401 || (r.status === 409 && msg.includes("工坊账号已经切换")))) {
          discardSession(r.status === 401 ? "expired" : "switched");
          return discarded();
        }
        if (business && r.status === 403) refreshSession();
        throw Object.assign(new Error(msg), {status:r.status});
      }
      if (h.has("Idempotency-Key") && (typeof body?.id !== "string" || !body.id)) {
        throw new Error("没有收到完整的提交回执，请保留当前内容并原样重试。");
      }
      return body;
    } finally {
      if (write) writes.delete(resource);
    }
  }
  function refreshSession() {
    if (!state.meChecked || session.signal.aborted) return;
    // If another tab finished signing in during a check, sample again.
    checkAgain = true;
    if (!checking) checking = (async () => {
      while (checkAgain && !session.signal.aborted) {
        checkAgain = false;
        try {
          const d = await api("me");
          if (!d || !("user" in d)) throw new Error("账号状态响应格式不正确。");
          const old = state.me, current = d.user;
          if (old?.id !== current?.id || old?.kind !== current?.kind || old?.role !== current?.role) {
            discardSession(current ? "switched" : "expired");
            return;
          }
          if (old?.name !== current?.name) {
            state.me = current;
            renderAccount();
          }
        } catch (err) {
          if (state.me && [401, 403].includes(err.status)) discardSession("expired");
          else if (state.me) noticeMsg("暂时无法确认账号，请检查网络后重试。", "error");
        }
      }
    })().finally(() => { checking = null; });
    return checking;
  }
  const superAdmin = () => state.me?.role === "admin";
  const canReview = () => superAdmin() || state.me?.role === "reviewer";
  const roleName = role => role === "admin" ? "超级管理员" : role === "reviewer" ? "审核员" : "普通成员";
  const deskName = () => superAdmin() ? "管理工作台" : "审核工作台";
  // An open review page must also lose privileged content when permissions
  // are revoked elsewhere, even if this tab never loses focus.
  window.setInterval(() => {
    if (canReview() && !checking && document.visibilityState === "visible") refreshSession();
  }, 30000);
  window.addEventListener("focus", refreshSession);
  window.addEventListener("pageshow", refreshSession);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refreshSession();
  });
  function noticeMsg(msg,kind="info"){notice.textContent=msg;notice.className=`notice ${kind}`;notice.hidden=false;window.scrollTo({top:0,behavior:"smooth"});}
  function clearNotice(){notice.hidden=true;notice.textContent="";notice.className="notice";}
  function dialog(title,content){$("#dialog-title").textContent=title;const b=$("#dialog-body");b.replaceChildren();if(typeof content==="string")b.textContent=content;else b.append(content);$("#message-dialog").showModal();}
  function empty(title,desc,action=""){return `<div class="empty-state"><img src="assets/empty-shelf.svg" alt=""><h3>${esc(title)}</h3><p>${esc(desc)}</p>${action}</div>`;}
  function head(k,t,d=""){return `<div class="page-head"><div class="eyebrow">${esc(k)}</div><h1>${esc(t)}</h1>${d?`<p>${esc(d)}</p>`:""}</div>`;}
  function loading(){app.innerHTML='<section class="loading-shell"><span class="spinner"></span><p>正在载入…</p></section>';}
  function status(s){const m={pending:["待审核","status-pending"],approved:["已通过","status-approved"],rejected:["已退回","status-rejected"],deleted:["已下架","status-rejected"]};const x=m[s]||[s||"状态未知","status"];return `<span class="status ${x[1]}">${x[0]}</span>`;}
  function safePackMedia(p){return p.status!=="deleted"&&p.status!=="rejected";}
  function scoreLabel(p){const metric=state.filters.sort||"new",period=state.filters.period||"all";if(metric==="new")return `<span class="stat">♡ ${Number(p.likes||0)}</span><span class="stat">↓ ${Number(p.downloads||0)}</span>`;const name=metric==="likes"?"点赞":"下载";return `<span class="stat">${name} ${Number((p.score ?? (metric==="likes"?p.likes:p.downloads)) || 0)}</span><span class="stat">${periodName(period)}榜</span>`;}
  function periodName(p){return ({all:"累计",month:"本月",week:"本周",day:"今日"})[p]||"累计";}
  function card(p,opts={}){const visible=safePackMedia(p),img=visible&&Number(p.previewCount)>0?`<img loading="lazy" src="${esc(endpoint(`packs/${encodeURIComponent(p.id)}/previews/${Number(p.coverIndex||0)}`))}" alt="${esc(p.title)}封面">`:`<span class="cover-fallback">${visible?"Cortico":"已下架"}</span>`;const href=visible?`#/pack/${encodeURIComponent(p.id)}`:"#";return `<article class="pack-card"><a href="${href}" ${visible?"":"aria-disabled=\"true\""}><div class="pack-cover">${img}</div><div class="pack-card-body"><div class="meta-tags">${(p.worlds||[]).slice(0,2).map(w=>`<span class="chip">${esc(w.name)}</span>`).join("")}${(p.tags||[]).slice(0,2).map(t=>`<span class="chip">${esc(t)}</span>`).join("")}</div><h3>${esc(p.title)}</h3><p>${esc(p.description||"暂无简介")}</p><div class="meta-line"><span class="card-author"><span class="avatar-dot">${esc(initials(p.author?.name))}</span>${esc(p.author?.name||"未知作者")}</span><span class="stats">${opts.ranking?scoreLabel(p):`<span class="stat">♡ ${Number(p.likes||0)}</span><span class="stat">↓ ${Number(p.downloads||0)}</span>`}</span></div></div></a></article>`;}
  function pagination(id,page,total,onPage){const pages=Math.ceil(total/PAGE_SIZE);const el=$(id);if(!el)return;el.innerHTML=pages>1?`<button class="button button-light button-small" data-pg="-1" ${page<=0?"disabled":""}>上一页</button><span>第 ${page+1} / ${pages} 页 · 共 ${total} 条</span><button class="button button-light button-small" data-pg="1" ${page+1>=pages?"disabled":""}>下一页</button>`:"";$$("[data-pg]",el).forEach(b=>b.addEventListener("click",()=>onPage(page+Number(b.dataset.pg))));}
  function renderAccount(){const box=$("#account-area");if(state.me){box.innerHTML=`<span class="quiet">${esc(state.me.name)}${canReview()?" · "+roleName(state.me.role):""}</span><a class="button button-light button-small" href="${endpoint("auth/keepalive")}" target="_blank" rel="noopener noreferrer">保持登录</a><button class="button button-light button-small" id="logout-button">退出</button>`;$("#logout-button").addEventListener("click",logout);}else{box.innerHTML=`<a class="button button-light button-small" href="${endpoint("auth/login")}" data-auth-action="login">登录</a><a class="button button-dark button-small" href="${endpoint("auth/register")}" data-auth-action="register">注册</a>`;$$('[data-auth-action]',box).forEach(a=>a.addEventListener("click",authClick));}$$('.auth-link').forEach(a=>a.hidden=!state.me);$$('.admin-link').forEach(a=>{a.hidden=!canReview();a.textContent=deskName();});}
  async function authClick(e){e.preventDefault();const action=e.currentTarget.dataset.authAction;try{const h=await api("health");if(h?.authConfigured===false){dialog("登录暂未开放","工坊正在接入 FFAHub，暂未开放登录");return;}if(h?.authConfigured===true){location.assign(endpoint(`auth/${action}`));return;}noticeMsg("暂时无法确认登录服务状态，请稍后重试。","error");}catch(_){noticeMsg("暂时无法连接工坊服务，请稍后重试。","error");}}
  async function logout(){try{await api("auth/logout",{method:"POST"});discardSession("logout");}catch(e){handleError(e);}}
  function handleError(e){if(e.status===401){noticeMsg("登录状态已失效，请重新登录后继续。","error");const a=document.createElement("a");a.className="button button-dark button-small";a.href=endpoint("auth/login");a.dataset.authAction="login";a.textContent="重新登录";a.addEventListener("click",authClick);notice.append(" ",a);return;}noticeMsg(e.message||"发生未知错误。","error");}
  function requireAuth(){if(!state.me){app.innerHTML=empty("请先登录","此页面需要 FFAHub 账号。登录后即可继续。",`<a class="button button-dark" href="${endpoint("auth/login")}" data-auth-action="login">登录</a>`);$$('[data-auth-action]',app).forEach(a=>a.addEventListener("click",authClick));return false;}return true;}
  async function loadMe(){try{const d=await api("me");if(!d||!("user" in d))throw new Error("账号状态响应格式不正确。");state.me=d.user;state.meError=null;}catch(e){state.me=null;state.meError=e; if(e.status!==401)noticeMsg(`无法确认账号状态：${e.message}`,"error");}state.meChecked=true;renderAccount();}
  async function loadLookups(){try{const [w,t]=await Promise.all([api("worlds"),api("tags")]);if(!w||!Array.isArray(w.items)||!t||!Array.isArray(t.items))throw new Error("分区或标签数据格式不正确。");state.worlds=w.items;state.tags=t.items;state.lookupError=null;state.lookupsReady=true;}catch(e){state.lookupError=e;state.lookupsReady=false;}}
  function activeNav(r){$$('.nav a').forEach(a=>a.classList.toggle("active",a.dataset.nav===r));}
  async function route(){const seq=++state.routeSeq;clearNotice();const hash=location.hash.slice(1)||"/",parts=hash.split("/").filter(Boolean),r=parts[0]||"home";if(state.route==="submit"&&r!=="submit")clearUpload();state.route=r;activeNav(r);$("#main-nav").classList.remove("open");$("#menu-toggle").setAttribute("aria-expanded","false");
    if(["submit","mine","admin","admin-review"].includes(r)&&!state.me){app.innerHTML="";requireAuth();return;}
    if(["explore","worlds","pack"].includes(r)&&!state.me){app.innerHTML="";requireAuth();return;}
    try{if(r==="home")await home();else if(r==="terms")await terms();else if(r==="explore")await explore();else if(r==="worlds")await worlds();else if(r==="pack"&&parts[1])await pack(decodeURIComponent(parts[1]));else if(r==="admin-review"&&parts[1]&&canReview())await reviewDetail(decodeURIComponent(parts[1]));else if(r==="admin-review")app.innerHTML=empty("权限不足","仅审核员和超级管理员可以核对投稿。");else if(r==="submit")await submitPage();else if(r==="mine")await mine();else if(r==="admin"){if(!canReview()){app.innerHTML=empty("权限不足","当前账号没有审核权限。");return;}await admin();}else await home();}catch(e){if(seq===state.routeSeq){if(e.status===401){requireAuth();return;}handleError(e);app.innerHTML=empty("页面暂时无法打开",e.message);}}}
  function still(seq){return seq===state.routeSeq;}
  async function home(){app.innerHTML=`<section class="hero"><div><div class="eyebrow">社区共创 · 公益分享</div><h1>让每一种<br><em>形象表达</em>，都有归处。</h1><p class="hero-copy">这里收集由社区创作者制作、整理和维护的 Cortico 形象包。找到合适的 World，看看大家如何创作，也把你做的作品分享给更多人。</p><div class="hero-actions"><a class="button button-dark" href="#/explore">逛逛作品 ↗</a><a class="button button-light" href="#/worlds">了解分区与规范</a></div><p class="hero-note"><span>✳</span>尊重原作者 · 标明来源 · 让作品持续被维护</p></div><img class="hero-art" src="assets/hero-art.svg" alt="原创插画：猫耳角色与社区创作元素"></section><section class="feature-strip"><div class="feature"><div class="feature-mark">⌕</div><div><b>按需发现</b><p>通过 World、标签和作者，找到适合的形象包。</p></div></div><div class="feature"><div class="feature-mark">♡</div><div><b>交流而非堆砌</b><p>预览、评论与反馈，让作品信息更完整。</p></div></div><div class="feature"><div class="feature-mark">↗</div><div><b>原作者维护</b><p>投稿注明来源和条款，分区说明由维护者更新。</p></div></div></section><section class="section"><div class="section-head"><div><div class="eyebrow">OPEN SHELF</div><h2>最近加入的作品</h2><p>展示已审核公开的社区投稿。</p></div><a class="text-button" href="#/explore">查看全部 →</a></div><div id="home-packs" class="pack-grid"></div></section>`;const target=$("#home-packs");if(!state.me){target.innerHTML=empty("登录后浏览作品目录","作品搜索、详情与下载需要 FFAHub 账号。",`<a class="button button-light" href="#/terms">先阅读使用条款</a>`);return;}try{const d=await api(`packs?${qs({sort:"new",period:"all",limit:6,offset:0})}`);if(target)target.innerHTML=(d.items||[]).map(p=>card(p)).join("")||empty("架子还空着","目前还没有公开作品。");}catch(e){if(target)target.innerHTML=empty("暂时无法读取作品",e.message);}}
  // Never enable a receipt for text that cannot be matched to the service's digest.
  async function agreement() {
    const doc = await api("terms");
    if (typeof doc?.version !== "string" || !doc.version || typeof doc.text !== "string" ||
        !doc.text.trim() || !/^[a-f0-9]{64}$/.test(doc.sha256)) {
      throw new Error("未取得完整的投稿协议，请刷新后重试。");
    }
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(doc.text));
    const hash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2,"0")).join("");
    if (hash !== doc.sha256) throw new Error("投稿协议校验失败，请刷新后重试。");
    return doc;
  }
  const contactLink = '<a href="mailto:rtmhjx@gmail.com">rtmhjx@gmail.com</a>';
  async function terms() {
    const seq = state.routeSeq;
    loading();
    const doc = await agreement();
    if (!still(seq)) return;
    app.innerHTML = `<section class="page-wrap terms-content">
      ${head("COMMUNITY RULES","投稿协议与社区约定","本工坊免费开放。每件作品的使用范围以作品页列出的许可为准。")}
      <p>协议版本 ${esc(doc.version)} · 侵权通知、下架请求与申诉请联系 ${contactLink}</p>
      <div class="agreement-text">${esc(doc.text)}</div>
      <h2>社区与账号</h2><p>请围绕作品交流，尊重他人。超级管理员删除评论时保留回复位置。登录由 FFAHub 负责，网页使用 HttpOnly Cookie。</p>
    </section>`;
  }
  const confirmations = new WeakMap();
  function agreementFields(doc) {
    return `<fieldset class="agreement-box span-2">
      <legend>本件作品的投稿确认</legend>
      <p><strong>上传者对授权和发布行为负责。侵权或虚假声明造成损害，应依法承担相应赔偿责任。</strong>
      工坊仍须依法处理侵权通知并履行侵权防范义务。投诉与申诉请联系 ${contactLink}。</p>
      <details><summary>展开阅读工坊投稿协议全文 · ${esc(doc.version)}</summary>
      <div class="agreement-text" tabindex="0">${esc(doc.text)}</div></details>
      <p class="helper">完成本件作品的资料和文件后，请展开全文，再分别勾选以下两项。修改投稿内容后需重新确认。</p>
      <label><input type="checkbox" name="redistributionConfirmed" required disabled autocomplete="off">我已核对本件作品和全部素材，拥有相应再分发权，并如实填写原作者、来源和使用许可。</label>
      <label><input type="checkbox" name="termsAccepted" required disabled autocomplete="off">我已阅读并同意本件投稿适用的工坊投稿协议，知悉授权、侵权赔偿与平台责任条款。</label>
    </fieldset>`;
  }
  function bindConfirmation(form,doc) {
    const details = form.querySelector(".agreement-box details");
    const boxes = [form.elements.redistributionConfirmed, form.elements.termsAccepted];
    const button = form.querySelector('[type="submit"]');
    const reset = () => {
      confirmations.delete(form);
      for (const box of boxes) {box.disabled=true; box.checked=false;}
      details.open=false;
      button.disabled=true;
    };
    reset();
    details.addEventListener("toggle", () => {
      if (!details.open || confirmations.has(form)) return;
      confirmations.set(form,doc);
      for (const box of boxes) box.disabled=false;
    });
    form.addEventListener("input", e => {
      if (boxes.includes(e.target)) button.disabled=!confirmations.has(form) || boxes.some(b=>!b.checked);
      else reset();
    });
    form.addEventListener("click", e => { if (e.target.closest("[data-cover],[data-clear-previews]")) reset(); });
  }
  async function explore(){loading();const routeSeq=state.routeSeq;await loadLookups();if(!still(routeSeq))return;if(state.lookupError){app.innerHTML=empty("筛选数据暂不可用",state.lookupError.message,`<button class="button button-light" id="retry-lookups">重试</button>`);$("#retry-lookups").onclick=explore;return;}const f=state.filters;app.innerHTML=`<div class="page-wrap">${head("THE COMMUNITY SHELF","发现作品","按 World、标签与作者寻找形象包。排行周期按自然北京时间统计。")}<form id="search-form" class="toolbar"><div class="field"><label>搜索作品</label><input name="q" value="${esc(f.q||"")}" placeholder="作品名称或简介"></div><div class="field"><label>World 分区</label><select name="world"><option value="">全部分区</option>${state.worlds.map(w=>`<option value="${esc(w.id)}" ${f.world===w.id?"selected":""}>${esc(w.name)}</option>`).join("")}</select></div><div class="field"><label>标签</label><select name="tag"><option value="">全部标签</option>${state.tags.map(t=>`<option value="${esc(t.tag)}" ${f.tag===t.tag?"selected":""}>${esc(t.tag)}（${Number(t.count||0)}）</option>`).join("")}</select></div><div class="field"><label>作者 ID</label><input name="author" value="${esc(f.author||"")}" placeholder="稳定作者 ID"></div><div class="field"><label>排序方式</label><select name="sort"><option value="new">最新发布</option><option value="likes">点赞最多</option><option value="downloads">下载最多</option></select></div><div class="field"><label>统计周期</label><select name="period"><option value="all">累计</option><option value="month">本月</option><option value="week">本周</option><option value="day">今日</option></select></div><div class="field"><label>&nbsp;</label><button class="button button-dark">搜索作品</button></div></form><div class="filter-row"><span class="muted tiny">热门标签：</span>${state.tags.slice(0,12).map(t=>`<button class="chip" type="button" data-tag="${esc(t.tag)}">${esc(t.tag)}</button>`).join("")}</div><div class="section-head"><div><h2>作品目录</h2><p id="result-count">正在载入…</p></div></div><div id="pack-results" class="pack-grid"></div><div id="pagination" class="pagination"></div></div>`;$("#search-form").elements.namedItem("sort").value=f.sort||"new";$("#search-form").elements.namedItem("period").value=f.period||"all";$("#search-form").addEventListener("submit",e=>{e.preventDefault();state.filters=Object.fromEntries(new FormData(e.currentTarget));state.page=0;fetchPacks();});$$('[data-tag]').forEach(b=>b.onclick=()=>{$('[name=tag]').value=b.dataset.tag;$("#search-form").requestSubmit();});fetchPacks();}
  async function fetchPacks(){const target=$("#pack-results");if(!target)return;const requestSeq=++state.packRequestSeq;target.innerHTML='<div class="loading-shell"><span class="spinner"></span></div>';const seq=state.routeSeq;try{const d=await api(`packs?${qs({...state.filters,sort:state.filters.sort||"new",period:state.filters.period||"all",limit:PAGE_SIZE,offset:state.page*PAGE_SIZE})}`);if(!still(seq)||requestSeq!==state.packRequestSeq||!$("#pack-results"))return;state.total=Number(d.total||0);target.innerHTML=(d.items||[]).map(p=>card(p,{ranking:true})).join("")||empty("没有找到匹配作品","试试减少筛选条件，或换一个关键词。");$("#result-count").textContent=`共 ${state.total} 份公开作品`;pagination("#pagination",state.page,state.total,p=>{state.page=p;fetchPacks();});}catch(e){if(still(seq)&&requestSeq===state.packRequestSeq&&$("#pack-results"))target.innerHTML=empty("作品目录暂时不可用",e.message,`<button class="button button-light" id="retry-packs">重试</button>`);$("#retry-packs")?.addEventListener("click",fetchPacks);}}
  async function worlds(){loading();const routeSeq=state.routeSeq;await loadLookups();if(!still(routeSeq))return;if(state.lookupError){app.innerHTML=empty("分区信息暂不可用",state.lookupError.message);return;}renderWorldCards();}
  function renderWorldCards(){app.innerHTML=`<div class="page-wrap">${head("WORLD DIRECTORY","World 分区","每个分区有自己的内容边界、制作规范和维护责任。登记作者可维护说明与教程，归属由超级管理员管理。")}<div class="world-grid">${state.worlds.length?state.worlds.map(w=>`<article class="world-card"><div class="world-meta">WORLD · ${esc(w.id)}</div><h3>${esc(w.name)}</h3><p>${esc(w.spec||"该分区尚未填写规范。")}</p><details><summary>查看制作流程</summary><p>${esc(w.workflow||"该分区尚未填写制作流程。")}</p></details><div class="kv">维护主体：<b>${esc(w.ownerId||"未登记")}</b></div>${state.me?.id===w.ownerId?`<button class="button button-light button-small" data-edit-world="${esc(w.id)}">编辑说明与教程</button>`:""}</article>`).join(""):empty("尚无分区","服务端暂未登记任何 World。")}</div></div>`;$$('[data-edit-world]').forEach(b=>b.onclick=()=>editWorld(b.dataset.editWorld));}
  async function editWorld(id){const w=state.worlds.find(x=>x.id===id);if(!w)return;const f=document.createElement("form");f.className="field";f.innerHTML=`<label>分区名称</label><input name="name" value="${esc(w.name)}" ${state.me?.role==="admin"?"":"readonly"} required><label>分区规范 *</label><textarea name="spec" required>${esc(w.spec||"")}</textarea><label>制作流程 *</label><textarea name="workflow" required>${esc(w.workflow||"")}</textarea><button class="button button-dark">保存说明</button>`;dialog("编辑 World 说明",f);f.onsubmit=async e=>{e.preventDefault();const d=new FormData(f);try{await api(`worlds/${encodeURIComponent(id)}`,{method:"PUT",body:JSON.stringify({name:d.get("name"),spec:d.get("spec"),workflow:d.get("workflow"),ownerId:w.ownerId})});$("#message-dialog").close();noticeMsg("分区说明已更新。","success");await worlds();}catch(err){handleError(err);}};}
  function filterLink(kind,value,label){const f={q:"",world:"",tag:"",author:"",sort:"new",period:"all"};f[kind]=value;return `<a class="chip" href="#/explore" data-filter-kind="${kind}" data-filter-value="${esc(value)}">${esc(label)}</a>`;}
  async function pack(id){loading();const seq=state.routeSeq;try{const p=await api(`packs/${encodeURIComponent(id)}`);if(!still(seq))return;state.detail=p;const own=p.author?.id===state.me?.id&&p.status==="pending";if(p.status!=="approved"&&!own){app.innerHTML=empty("作品暂不可见","这份作品当前不是公开审核通过状态。");return;}state.commentOffset=0;state.comments=[];state.commentTotal=0;app.innerHTML=detailHTML(p,{own});if(p.status==="approved")bindDetail(p);else bindPreviewOnly(p);if(p.status==="approved")loadComments(id,true);}catch(e){if(still(seq))app.innerHTML=empty("作品无法打开",e.message,`<a class="button button-light" href="#/mine">返回我的投稿</a>`);}}
  function bindPreviewOnly(p){$$('[data-preview]').forEach(b=>b.onclick=()=>{$("#detail-preview").src=endpoint(`packs/${encodeURIComponent(p.id)}/previews/${b.dataset.preview}`);$$('[data-preview]').forEach(x=>x.classList.toggle("selected",x===b));});}
  function detailHTML(p,opts={}){const n=(p.status==="approved"||opts.own)?Math.max(0,Math.min(9,Number(p.previewCount||0))):0;return `<div class="page-wrap"><div class="crumb"><a href="#/explore">作品目录</a> / ${esc(p.title)}</div><div class="detail-layout"><div><section class="detail-main"><div class="detail-cover"><img id="detail-preview" src="${n?esc(endpoint(`packs/${encodeURIComponent(p.id)}/previews/${Number(p.coverIndex||0)}`)):"assets/empty-shelf.svg"}" alt="${esc(p.title)}预览"></div><div class="preview-grid">${Array.from({length:n},(_,i)=>`<button class="preview-thumb ${i===Number(p.coverIndex||0)?"selected":""}" data-preview="${i}" aria-label="查看第 ${i+1} 张预览"><img loading="lazy" src="${esc(endpoint(`packs/${encodeURIComponent(p.id)}/previews/${i}`))}" alt="预览 ${i+1}"></button>`).join("")}</div><h1 class="detail-title">${esc(p.title)}</h1><div class="card-author"><span class="avatar-dot">${esc(initials(p.author?.name))}</span>${filterLink("author",p.author?.id||"",p.author?.name||"未知作者")}</div><div class="detail-stats"><span>♡ <span id="detail-likes">${Number(p.likes||0)}</span> 次喜欢</span><span>↓ ${Number(p.downloads||0)} 次获取</span><span>发布于 ${fmtDate(p.createdAt)}</span></div><p class="detail-description">${esc(p.description||"暂无作品简介")}</p><div class="meta-tags">${(p.worlds||[]).map(w=>filterLink("world",w.id,w.name)).join("")}${(p.tags||[]).map(t=>filterLink("tag",t,t)).join("")}</div><div class="kv">原作者：<b>${esc(p.originalAuthor||"未登记")}</b></div><div class="kv">来源：<b>${esc(p.source||"未填写")}</b></div><div class="kv">使用条款：<b>${esc(p.terms||"未填写")}</b></div></section><section class="panel detail-comments" ${p.status!=="approved"?"hidden":""}><h3>作品交流 <span class="quiet tiny" id="comment-count"></span></h3><form id="comment-form" class="field"><textarea name="body" placeholder="写下具体、有帮助的反馈…" maxlength="2000" required></textarea><button class="button button-dark" type="submit">发表评论</button></form><div id="comments-list"><p class="quiet tiny">正在载入评论…</p></div><div id="comments-more" class="pagination"></div></section></div><aside><section class="panel"><h3>获取这份作品</h3><p class="kv">文件：<b>${esc(p.archiveName||"作品压缩包")}</b></p><p class="kv">大小：<b>${fmtSize(p.archiveSize)}</b></p><p class="kv sha-value">SHA-256：<b>${esc(p.sha256||"未提供")}</b></p>${p.status==="approved"||opts.own?`<a class="button button-dark" href="${esc(endpoint(`packs/${encodeURIComponent(p.id)}/download`))}">↓ 获取 ZIP</a>`:""}${p.status==="approved"?`<button class="button button-light" id="like-pack" type="button">${p.liked?"♥ 已喜欢":"♡ 喜欢这份作品"} · ${Number(p.likes||0)}</button>`:`<p class="kv">${status(p.status)} ${p.status==="rejected"?`退回理由：${esc(p.reason||"未提供")}`:""}</p>`}</section><section class="panel"><h3>作品信息</h3><p class="kv">作品编号：<b>${esc(p.id)}</b></p><p class="kv">投稿者：<b>${esc(p.author?.name||"未知")}</b></p><p class="kv">World：<b>${(p.worlds||[]).map(w=>esc(w.name)).join("、")||"未归类"}</b></p></section></aside></div></div>`;}
  function bindDetail(p){
    $$('[data-preview]').forEach(b=>b.onclick=()=>{$("#detail-preview").src=endpoint(`packs/${encodeURIComponent(p.id)}/previews/${b.dataset.preview}`);$$('[data-preview]').forEach(x=>x.classList.toggle("selected",x===b));});
    $$('[data-filter-kind]').forEach(a=>a.onclick=()=>{state.filters={q:"",world:"",tag:"",author:"",sort:"new",period:"all",[a.dataset.filterKind]:a.dataset.filterValue};state.page=0;});
    $("#like-pack").onclick=async()=>{if(!state.me){noticeMsg("请先登录后再点赞。","info");return;}const detailId=p.id;try{const d=await api(`packs/${encodeURIComponent(detailId)}/like`,{method:"PUT",body:JSON.stringify({liked:!p.liked})});if(state.detail?.id!==detailId)return;const likeDelta=(d.liked?1:0)-(p.liked?1:0);p.liked=d.liked;p.likes=d.likes;$("#like-pack").textContent=`${p.liked?"♥ 已喜欢":"♡ 喜欢这份作品"} · ${p.likes}`;$("#detail-likes").textContent=p.likes;syncPackStats(detailId,d.likes,likeDelta);}catch(e){if(state.detail?.id===detailId)handleError(e);}};
    bindIdempotencyEdits($("#comment-form"));$("#comment-form").onsubmit=async e=>{e.preventDefault();if(!state.me){noticeMsg("请先登录后再评论。","info");return;}const form=e.currentTarget,body=new FormData(form).get("body").trim();if(!body||body.length>2000)return;const submit=form.querySelector("[type=submit]");if(submit.disabled)return;submit.disabled=true;const key=idempotencyKey(form,body+"\u0000null"),detailId=p.id;try{const comment=await api(`packs/${encodeURIComponent(detailId)}/comments`,{method:"POST",headers:{"Idempotency-Key":key},body:JSON.stringify({body,parentId:null})});if(form.isConnected){form.reset();rotateIdempotency(form);}showPostedComment(detailId,comment);}catch(err){if(state.detail?.id===detailId)handleError(err);}finally{if(submit.isConnected)submit.disabled=false;}};
  }
  function syncPackStats(id,likes,delta=0){const metric=state.filters.sort||"new",rankScore=Number(state.detail?.score??likes)+delta;$$('.pack-card').forEach(el=>{const a=el.querySelector(`a[href="#/pack/${CSS.escape(id)}"]`);if(!a)return;const stats=a.querySelector(".stats");if(!stats)return;const first=stats.querySelector(".stat");if(first){if(metric==="likes")first.textContent=`点赞 ${Math.max(0,rankScore)}`;else if(first.textContent.includes("♡"))first.textContent=`♡ ${likes}`;}});if(state.detail?.id===id){state.detail.likes=likes;if(metric==="likes")state.detail.score=Math.max(0,rankScore);}}
  function commentTree(items){const map=new Map(),roots=[];items.forEach(c=>map.set(c.id,{...c,children:[]}));items.forEach(c=>{const node=map.get(c.id),parent=map.get(c.parentId);if(c.parentId&&parent)parent.children.push(node);else roots.push(node);});const draw=(nodes,depth=0)=>nodes.map(c=>`<article class="comment ${depth?`comment-reply depth-${Math.min(depth,3)}`:""}"><div class="comment-head"><b>${esc(c.author?.name||"未知用户")}</b><span class="quiet">${fmtDate(c.createdAt)}</span></div><p class="comment-body">${c.deleted?"此评论已由管理员删除。":esc(c.body)}</p>${!c.deleted?`<div class="meta-line"><span><button class="text-button" data-comment-like="${esc(c.id)}">${c.liked?"♥":"♡"} ${Number(c.likes||0)}</button><button class="text-button" data-reply="${esc(c.id)}">回复</button>${state.me?.role==="admin"?`<button class="text-button" data-delete-comment="${esc(c.id)}">删除</button>`:""}</span></div>`:""}<div class="reply-slot" id="reply-${esc(c.id)}"></div>${draw(c.children,depth+1)}</article>`).join("");return draw(roots);}
  function renderComments(id, target) {
    target.innerHTML=commentTree(state.comments)||empty("还没有评论","欢迎留下第一条具体反馈。");$("#comment-count").textContent=`（${state.commentTotal}）`;$("#comments-more").innerHTML=state.comments.length<state.commentTotal?`<button class="button button-light button-small" id="load-more-comments">加载更多评论</button>`:"";$("#load-more-comments")?.addEventListener("click",async()=>{const oldOffset=state.commentOffset;state.commentOffset+=state.commentLimit;try{await loadComments(id);}catch(_){state.commentOffset=oldOffset;}});$$('[data-comment-like]').forEach(b=>b.onclick=()=>commentLike(b.dataset.commentLike));$$('[data-reply]').forEach(b=>b.onclick=()=>replyForm(id,b.dataset.reply));$$('[data-delete-comment]').forEach(b=>b.onclick=()=>deleteComment(b.dataset.deleteComment,id));
  }
  function showPostedComment(packId, comment) {
    const list = $("#comments-list");
    if (!list || state.detail?.id !== packId) return;
    if (!state.comments.some(existing => existing.id === comment.id)) {
      state.comments.push(comment);
      state.commentTotal++;
    }
    renderComments(packId, list);
    const posted = document.getElementById("reply-" + comment.id)?.closest("article");
    if (posted) {
      posted.tabIndex = -1;
      posted.focus({preventScroll:true});
      posted.scrollIntoView({block:"nearest"});
    }
  }
  async function loadComments(id,reset=false){if(!state.detail||state.detail.status!=="approved")return;if(reset){state.commentOffset=0;state.comments=[];}const target=$("#comments-list"),seq=++state.commentRequestSeq,requestedOffset=state.commentOffset;try{const d=await api(`packs/${encodeURIComponent(id)}/comments?limit=${state.commentLimit}&offset=${state.commentOffset}`);if(seq!==state.commentRequestSeq||!$("#comments-list")||state.detail?.id!==id)return;state.comments=[...new Map([...state.comments,...(d.items||[])].map(c=>[c.id,c])).values()].sort((a,b)=>a.createdAt-b.createdAt);state.commentTotal=Number(d.total||0);renderComments(id,target);}catch(e){if(seq===state.commentRequestSeq&&target){if(requestedOffset===0)target.textContent=`评论暂时无法读取：${e.message}`;else{$("#comments-more").innerHTML=`<span class="quiet tiny">加载失败：${esc(e.message)}</span> <button class="button button-light button-small" id="retry-more-comments">重试加载</button>`;$("#retry-more-comments")?.addEventListener("click",()=>loadComments(id));}}throw e;}}
  async function commentLike(id){const packId=state.detail?.id,actionSeq=++state.commentActionSeq;if(!state.me){noticeMsg("请先登录后再点赞。","info");return;}const c=state.comments.find(x=>x.id===id);try{const d=await api(`comments/${encodeURIComponent(id)}/like`,{method:"PUT",body:JSON.stringify({liked:!c?.liked})});if(actionSeq!==state.commentActionSeq||state.detail?.id!==packId)return;if(c){c.liked=d.liked;c.likes=d.likes;}await loadComments(packId,true); }catch(e){if(still(state.routeSeq)&&state.detail?.id===packId)handleError(e);}}
  function replyForm(packId,parentId){if(!state.me){noticeMsg("请先登录后再回复。","info");return;}const slot=$(`#reply-${CSS.escape(parentId)}`);if(!slot)return;slot.innerHTML=`<form class="field reply-form"><textarea name="body" placeholder="回复这条评论…" required maxlength="2000"></textarea><button class="button button-light button-small">发送回复</button></form>`;bindIdempotencyEdits(slot.querySelector("form"));slot.querySelector("form").onsubmit=async e=>{e.preventDefault();const form=e.currentTarget,body=new FormData(form).get("body").trim();if(!body||body.length>2000)return;const btn=form.querySelector("button");if(btn.disabled)return;btn.disabled=true;const key=idempotencyKey(form,body+"\u0000"+parentId);try{const comment=await api(`packs/${encodeURIComponent(packId)}/comments`,{method:"POST",headers:{"Idempotency-Key":key},body:JSON.stringify({body,parentId})});if(form.isConnected){form.reset();rotateIdempotency(form);}showPostedComment(packId,comment);}catch(err){if(state.detail?.id===packId)handleError(err);}finally{if(btn.isConnected)btn.disabled=false;}};}
  async function deleteComment(id,packId){const seq=state.routeSeq;if(!confirm("确定删除这条评论吗？已有回复会保留。"))return;try{await api(`comments/${encodeURIComponent(id)}`,{method:"DELETE"});if(!still(seq)||state.detail?.id!==packId)return;await loadComments(packId,true);}catch(e){if(still(seq)&&state.detail?.id===packId)handleError(e);}}
  function clearUpload(){state.uploadUrls.forEach(u=>URL.revokeObjectURL(u));state.uploadUrls=[];state.uploadFiles=[];state.coverIndex=0;}
  function renderUploadPreviews(){const list=$("#preview-upload-list");if(!list)return;list.innerHTML=state.uploadFiles.map((f,i)=>`<button type="button" class="preview-upload-item" data-cover="${i}" title="设为封面"><img src="${state.uploadUrls[i]}" alt="预览图 ${i+1}">${i===state.coverIndex?'<span class="cover-choice">封面</span>':""}<span class="preview-number">${i+1}</span></button>`).join("");$$('[data-cover]',list).forEach(b=>b.onclick=()=>{state.coverIndex=Number(b.dataset.cover);rotateIdempotency($("#submit-form"));renderUploadPreviews();});}
  const preparedFiles = new WeakMap();
  function bindFileSelection(form) {
    for(const picker of form.querySelectorAll(".file-actions input")) {
      picker.addEventListener("change", async () => {
        const files = Array.from(picker.files || []);
        if (!files.length || form.inert) return;
        const seq = state.routeSeq;
        const list = form.querySelector("#archive-list");
        preparedFiles.delete(form);
        rotateIdempotency(form);
        list.textContent = "正在整理文件…";
        form.inert = true;
        try {
          const archive = await prepareWorkshopFiles(files);
          if (!still(seq) || !form.isConnected) return;
          preparedFiles.set(form, archive);
          list.innerHTML = `已选 ${files.length} 个文件 · ${fmtSize(archive.size)}
            <ul class="selected-files" tabindex="0">${files.map(x=>`<li>${esc(x.webkitRelativePath||x.name)}</li>`).join("")}</ul>`;
        } catch(error) {
          if(still(seq) && form.isConnected) list.textContent = error.message;
        } finally {
          picker.value = "";
          form.inert = false;
        }
      });
    }
    form.querySelector("[data-clear-previews]").onclick=()=>{
      clearUpload();
      form.querySelector("#preview-files").value="";
      rotateIdempotency(form);
      renderUploadPreviews();
    };
  }
  async function submitPage(){clearUpload();const routeSeq=state.routeSeq;loading();const [doc]=await Promise.all([agreement(),loadLookups()]);if(!still(routeSeq))return;if(state.lookupError){app.innerHTML=empty("投稿表单暂不可用",state.lookupError.message);return;}app.innerHTML=`<div class="page-wrap">${head("CREATOR DESK","分享你的作品","可上传单个文件、ZIP、多个文件或文件夹。单包最大 2 GiB，展开后最大 4 GiB。重新选择会替换当前文件。大包上传前请在右上角打开「保持登录」，点击「开启自动续期」并维持该窗口，避免传输或检查期间授权过期。")}<form id="submit-form" class="form-card"><div class="form-grid"><div class="field span-2"><label>作品名称 *</label><input name="title" maxlength="100" required></div><div class="field span-2"><label>作品简介 *</label><textarea name="description" maxlength="3000" required></textarea></div><div class="field"><label for="original-author">原作者 *</label><input id="original-author" name="originalAuthor" maxlength="200" required></div><div class="field"><label for="pack-source">来源与授权依据 *</label><input id="pack-source" name="source" maxlength="2000" required></div><div class="field span-2"><label for="pack-license">本件作品的使用许可 *</label><textarea id="pack-license" name="terms" maxlength="4000" placeholder="请说明商用、修改、二次分发、署名要求与第三方素材限制" required></textarea></div><div class="field"><label>所属 World *</label><select name="worlds" multiple required size="4">${state.worlds.map(w=>`<option value="${esc(w.id)}">${esc(w.name)}</option>`).join("")}</select><small>可按住 Ctrl / Command 选择多个分区。</small></div><div class="field"><label>标签</label><input name="tags" maxlength="300" placeholder="用逗号分隔"></div><small class="span-2 helper">普通桌宠不要求 Live2D。可直接导入的完整形象请选择桌宠。需要深深额外动作拓展的请选择对应分区。深深完整版可整包送审。安装或导入前请核对作者说明，保留资源相对路径。图片、文档等请选择通用素材，无需清单，不自动安装。</small>
        <div class="field span-2"><label>作品文件 *</label><div class="upload-box">
          <div class="file-actions"><label class="file-picker"><span>单文件或 ZIP</span><input type="file" name="archive" aria-label="选择单文件或 ZIP"></label>
              <label class="file-picker"><span>多个文件</span><input type="file" multiple data-files aria-label="选择多个文件"></label>
              <label class="file-picker"><span>文件夹</span><input type="file" multiple webkitdirectory data-folder aria-label="选择文件夹"></label></div>
          <div id="archive-list" aria-live="polite"></div>
        </div></div>
        <div class="field span-2"><label>预览图片（可选）</label><div class="upload-box">
          <input type="file" id="preview-files" accept="image/png,image/jpeg,image/webp" multiple>
          <button type="button" class="button button-light button-small" data-clear-previews>清空预览</button>
          <p class="helper">预览可选 0–9 张 PNG、JPEG 或 WebP，每张最大 5 MiB。未选图时按顺序尝试根目录 logo.png、三层内唯一 figure.json 的 thumb、包内唯一 logo.png 或唯一位图。没有合适图片时使用默认封面。点击缩略图设为封面，重新选图会替换当前预览。</p><div id="preview-upload-list" class="preview-upload-list"></div></div></div>${agreementFields(doc)}</div><div class="hero-actions"><button class="button button-dark" type="submit">提交审核</button><a class="button button-light" href="#/worlds">先查看分区规范</a></div><p id="submit-status" class="helper" aria-live="polite"></p></form></div>`;$("#preview-files").onchange=e=>{clearUpload();state.uploadSelectionSeq++;rotateIdempotency($("#submit-form"));state.uploadFiles=[...e.target.files].slice(0,9);state.uploadUrls=state.uploadFiles.map(f=>URL.createObjectURL(f));state.coverIndex=0;renderUploadPreviews();if(e.target.files.length>9)noticeMsg("最多使用 9 张预览图，已保留前 9 张。","info");};bindIdempotencyEdits($("#submit-form"));bindConfirmation($("#submit-form"),doc);bindFileSelection($("#submit-form"));$("#submit-form").onsubmit=submitPack;}
  async function submitPack(e){e.preventDefault();const form=e.currentTarget,fd=new FormData(form),archive=preparedFiles.get(form);if(form.inert || !archive){noticeMsg("请选择作品文件并等待整理完成。","error");return;}const worlds=[...form.elements.worlds.selectedOptions].map(o=>o.value);if(!worlds.length)return;const doc=confirmations.get(form);
    const termsAccepted=fd.get("termsAccepted")==="on", redistributionConfirmed=fd.get("redistributionConfirmed")==="on";
    if (!doc || !termsAccepted || !redistributionConfirmed) { noticeMsg("请先阅读投稿协议并确认两项声明。","error"); return; }
    const metadata={originalAuthor:fd.get("originalAuthor"),termsAccepted,redistributionConfirmed,termsVersion:doc.version,termsSha256:doc.sha256,title:fd.get("title"),description:fd.get("description"),source:fd.get("source"),terms:fd.get("terms"),tags:String(fd.get("tags")||"").split(/[,，]/).map(x=>x.trim()).filter(Boolean),worlds,coverIndex:state.coverIndex};const body=new FormData();body.append("metadata",JSON.stringify(metadata));body.append("archive",archive);state.uploadFiles.forEach(f=>body.append("previews",f));const button=form.querySelector('[type=submit]');if(button.disabled)return;button.disabled=true;const seq=state.routeSeq;const controls=[...form.elements].filter(x=>x!==button);controls.forEach(x=>x.disabled=true);const fingerprint=[fd.get("title"),fd.get("description"),fd.get("source"),fd.get("terms"),JSON.stringify(metadata),archive.name,archive.size,archive.lastModified,...state.uploadFiles.map(f=>`${f.name}:${f.size}:${f.lastModified}`)].join("\u0001");const key=idempotencyKey(form,fingerprint);$("#submit-status").textContent="正在上传，请不要关闭页面…";try{const d=await api("packs",{method:"POST",headers:{"Idempotency-Key":key},body});if(still(seq)&&form.isConnected){clearUpload();form.reset();rotateIdempotency(form);noticeMsg(`投稿已提交，编号 ${d.id}，当前状态：待审核。`,"success");location.hash="#/mine";}}catch(err){if(still(seq)&&form.isConnected){handleError(err);const statusEl=$("#submit-status");if(statusEl)statusEl.textContent=err.message;}}finally{if(form.isConnected&&still(seq))controls.forEach(x=>x.disabled=false);if(button.isConnected)button.disabled=false;}}
  async function mine(){loading();const seq=state.routeSeq;try{const d=await api(`mine?limit=${PAGE_SIZE}&offset=${state.minePage*PAGE_SIZE}`);if(!still(seq))return;state.mineTotal=Number(d.total||0);if(state.minePage>0&&state.minePage*PAGE_SIZE>=state.mineTotal){state.minePage=Math.max(0,Math.ceil(state.mineTotal/PAGE_SIZE)-1);return mine();}const items=d.items||[];app.innerHTML=`<div class="page-wrap">${head("YOUR CONTRIBUTIONS","我的投稿","查看每份投稿的审核状态、退回理由及公开情况。")}<div class="admin-row"><div class="admin-row-main"><b>继续分享作品</b><small>请确保来源、条款和预览信息完整。</small></div><a class="button button-dark" href="#/submit">新建投稿</a></div>${items.length?`<div class="pack-grid">${items.map(p=>`<div class="mine-card">${p.status==="approved"?card(p):`<article class="pack-card">${p.status==="pending"?`<a href="#/pack/${encodeURIComponent(p.id)}">`:""}<div class="pack-cover">${p.status==="pending"&&Number(p.previewCount)>0?`<img loading="lazy" src="${esc(endpoint(`packs/${encodeURIComponent(p.id)}/previews/${Number(p.coverIndex||0)}`))}" alt="${esc(p.title)}预览">`:`<span class="cover-fallback">${p.status==="deleted"?"已下架":p.status==="rejected"?"已退回":"待审核"}</span>`}</div><div class="pack-card-body"><h3>${esc(p.title)}</h3><p>${esc(p.description||"")}</p><div class="meta-line">${esc(p.author?.name||"")} · ${fmtDate(p.createdAt)}</div></div>${p.status==="pending"?"</a>":""}</article>`}<div class="kv">${status(p.status)} ${p.status==="rejected"?`<span>退回理由：${esc(p.reason||"未提供")}</span>`:""}</div></div>`).join("")}</div>`:empty("还没有投稿","你提交的作品会出现在这里。",`<a class="button button-dark" href="#/submit">提交第一份作品</a>`)}<div id="mine-pagination" class="pagination"></div></div>`;pagination("#mine-pagination",state.minePage,state.mineTotal,p=>{state.minePage=p;mine();});}catch(e){if(still(seq))app.innerHTML=empty("投稿记录暂时无法读取",e.message,`<button class="button button-light" id="retry-mine">重试</button>`);$("#retry-mine")?.addEventListener("click",mine);}}
  async function admin() {
    const tabs = [["queue","待审核"]];
    if (superAdmin()) tabs.push(["users","个人账号"],["worlds","World 管理"],["published","公开作品"]);
    else state.adminTab = "queue";
    const description = superAdmin()
      ? "超级管理员可审核投稿、任免审核员和超级管理员、管理分区、下架作品和删除评论。"
      : "审核员可核对、通过或退回其他人的待审投稿。自己的投稿由其他人审核。";
    app.innerHTML = `<div class="page-wrap">${head("STEWARD DESK",deskName(),description)}<div class="admin-tabs">${tabs.map(([id,name]) => `<button class="chip" data-admin-tab="${id}">${name}</button>`).join("")}</div><div id="admin-content"></div></div>`;
    $$('[data-admin-tab]').forEach(b => b.onclick = () => {state.adminTab=b.dataset.adminTab;loadAdminTab();});
    await loadAdminTab();
  }
  function roleRow(user) {
    const options = [];
    if (user.role !== "reviewer") options.push(["reviewer",user.role === "admin" ? "降为审核员" : "任命审核员"]);
    if (user.role !== "member") options.push(["member","撤销"+roleName(user.role)+"权限"]);
    if (user.role !== "admin") options.push(["admin","提升为超级管理员"]);
    const actions = options.map(([role, label]) => `<button type="button" class="button ${role==="reviewer"?"button-light":"button-danger"} button-small" data-role="${esc(user.id)}" data-current="${esc(user.role)}" data-next-role="${role}">${label}</button>`).join("");
    return `<div class="admin-row"><div class="admin-row-main"><b>${esc(user.name)} · 个人账号</b><small>ID：${esc(user.id)} · 权限：${roleName(user.role)}</small></div><div class="row-actions">${actions}</div></div>`;
  }
  async function loadAdminTab(){if(!canReview()||(!superAdmin()&&state.adminTab!=="queue"))return;const target=$("#admin-content");if(!target)return;target.innerHTML='<div class="loading-shell"><span class="spinner"></span></div>';const tab=state.adminTab,page=state.adminPages[tab]||0,seq=state.routeSeq;$$("[data-admin-tab]").forEach(b=>b.classList.toggle("active",b.dataset.adminTab===tab));try{if(tab==="queue"){const d=await api(`admin/queue?limit=${PAGE_SIZE}&offset=${page*PAGE_SIZE}`);if(!still(seq)||state.adminTab!==tab)return;state.adminTotals.queue=Number(d.total||0);if(page>0&&page*PAGE_SIZE>=state.adminTotals.queue){state.adminPages.queue=Math.max(0,Math.ceil(state.adminTotals.queue/PAGE_SIZE)-1);return loadAdminTab();}target.innerHTML=(d.items||[]).map(p=>`<div class="admin-row"><div class="admin-row-main"><b>${esc(p.title)}</b><small>${esc(p.author?.name||"")} · ${fmtDate(p.createdAt)} · ${esc(p.id)}</small><p class="tiny muted">${esc(p.description||"")}</p></div><div class="row-actions"><a class="button button-light button-small" href="#/admin-review/${encodeURIComponent(p.id)}">核对详情</a></div></div>`).join("")||empty("审核队列为空","目前没有待审核投稿。");}else if(tab==="users"){const q=state.userQuery||"";const d=await api(`admin/users?${qs({q,limit:PAGE_SIZE,offset:page*PAGE_SIZE})}`);if(!still(seq)||state.adminTab!==tab)return;state.adminTotals.users=Number(d.total||0);if(page>0&&page*PAGE_SIZE>=state.adminTotals.users){state.adminPages.users=Math.max(0,Math.ceil(state.adminTotals.users/PAGE_SIZE)-1);return loadAdminTab();}target.innerHTML=`<form id="admin-user-search" class="toolbar"><div class="field"><label>搜索已登记的个人账号</label><input name="q" value="${esc(q)}" placeholder="名称或主体 ID"></div><div class="field"><label>&nbsp;</label><button class="button button-dark">搜索</button></div></form>`+((d.items||[]).length?(d.items||[]).map(roleRow).join(""):empty("没有匹配账号","没有找到符合条件的已登记主体。"));$$('[data-role]').forEach(b=>b.onclick=()=>changeRole(b.dataset.role,b.dataset.current,b.dataset.nextRole));$("#admin-user-search").onsubmit=e=>{e.preventDefault();state.userQuery=new FormData(e.currentTarget).get("q");state.adminPages.users=0;loadAdminTab();};}else if(tab==="published"){const d=await api(`packs?sort=new&period=all&limit=${PAGE_SIZE}&offset=${page*PAGE_SIZE}`);if(!still(seq)||state.adminTab!==tab)return;state.adminTotals.published=Number(d.total||0);if(page>0&&page*PAGE_SIZE>=state.adminTotals.published){state.adminPages.published=Math.max(0,Math.ceil(state.adminTotals.published/PAGE_SIZE)-1);return loadAdminTab();}target.innerHTML=(d.items||[]).map(p=>`<div class="admin-row"><div class="admin-row-main"><b>${esc(p.title)}</b><small>${esc(p.author?.name||"")} · ${esc(p.id)} · ${Number(p.downloads||0)} 次获取</small></div><button class="button button-danger button-small" data-unpublish="${esc(p.id)}">下架作品</button></div>`).join("")||empty("暂无公开作品","目前没有可管理的作品。");$$('[data-unpublish]').forEach(b=>b.onclick=()=>unpublish(b.dataset.unpublish));}else{const d=await api("worlds");if(!still(seq)||state.adminTab!==tab)return;state.worlds=d.items||[];target.innerHTML=`<div class="admin-row"><div class="admin-row-main"><b>登记新 World</b><small>使用唯一 ID；ownerId 可留空。</small></div><button class="button button-dark button-small" id="new-world">新建 World</button></div>`+(d.items||[]).map(w=>`<div class="admin-row"><div class="admin-row-main"><b>${esc(w.name)}</b><small>ID：${esc(w.id)} · 归属：${esc(w.ownerId||"无")}</small></div><button class="button button-light button-small" data-world-edit="${esc(w.id)}">维护</button></div>`).join("");$("#new-world").onclick=()=>worldForm(null);$$('[data-world-edit]').forEach(b=>b.onclick=()=>worldForm(state.worlds.find(w=>w.id===b.dataset.worldEdit)));}if(tab!=="worlds"){target.insertAdjacentHTML("beforeend",'<div id="admin-pagination" class="pagination"></div>');pagination("#admin-pagination",page,state.adminTotals[tab]||0,p=>{state.adminPages[tab]=p;loadAdminTab();});}else target.insertAdjacentHTML("beforeend",'<div id="admin-pagination" class="pagination"></div>');}catch(e){if(still(seq)&&state.adminTab===tab)target.innerHTML=empty("管理数据读取失败",e.message);}}
  function reviewGroups(items) {
    const files=items.filter(x=>/^file-[0-9]+$/.test(x.id));
    const group=files.length>20;
    return items.filter(x=>!group || !/^file-[0-9]+$/.test(x.id))
      .map(x=>`<label><input type="checkbox" name="reviewed" value="${esc(x.id)}"> ${esc(x.label||x.name||x.id)}</label>`).join("")+
      (group?`<ul class="selected-files" tabindex="0" aria-label="待审核文件清单">${files.map(x=>`<li>${esc(x.label)}</li>`).join("")}</ul>
        <label><input type="checkbox" name="reviewedFiles"> 我已逐一核对上方 ${files.length} 个文件</label>`:"");
  }
  function selectedChecks(box,items) {
    const ids=new Set([...box.querySelectorAll('[name=reviewed]:checked')].map(x=>x.value));
    const allFiles=box.querySelector('[name=reviewedFiles]')?.checked;
    return items.filter(x=>ids.has(String(x.id)) || (allFiles && /^file-[0-9]+$/.test(x.id))).map(x=>x.id);
  }

  async function reviewDetail(id){loading();const seq=state.routeSeq;try{const p=await api(`packs/${encodeURIComponent(id)}`);if(!still(seq))return;if(!superAdmin()&&p.author?.id===state.me?.id)throw new Error("审核员不能审核自己的投稿，请交由其他审核人员处理。");if(p.status!=="pending")throw new Error("该投稿已不在待审核状态。");app.innerHTML=`<div class="page-wrap"><div class="crumb"><a href="#/admin">${deskName()}</a> / 审核核对</div>${head("REVIEW SUBMISSION",p.title,"核对预览、来源、使用条款与 ZIP 信息后再作审核决定。")}<div class="detail-layout"><div class="detail-main"><div class="detail-cover"><img src="${Number(p.previewCount)>0?esc(endpoint(`packs/${encodeURIComponent(id)}/previews/${Number(p.coverIndex||0)}`)):"assets/empty-shelf.svg"}" alt="投稿封面"></div><div class="preview-grid">${Array.from({length:Math.min(9,Number(p.previewCount||0))},(_,i)=>`<button class="preview-thumb" data-review-preview="${i}"><img src="${esc(endpoint(`packs/${encodeURIComponent(id)}/previews/${i}`))}" alt="预览 ${i+1}"></button>`).join("")}</div><p class="detail-description">${esc(p.description||"")}</p><p class="kv">原作者：<b>${esc(p.originalAuthor||"未登记")}</b></p><p class="kv">来源：<b>${esc(p.source||"未填写")}</b></p><p class="kv">使用条款：<b>${esc(p.terms||"未填写")}</b></p><p class="kv">投稿者：<b>${esc(p.author?.name||"")}（${esc(p.author?.id||"")}）</b></p><p class="kv">World：<b>${(p.worlds||[]).map(w=>esc(w.name)).join("、")||"未归类"}</b></p><p class="kv">标签：<b>${(p.tags||[]).map(esc).join("、")||"无"}</b></p></div><aside><section class="panel"><h3>ZIP 文件核对</h3><p class="kv">文件名：<b>${esc(p.archiveName||"未知")}</b></p><p class="kv">大小：<b>${fmtSize(p.archiveSize)}</b></p><p class="kv sha-value">SHA-256：<b>${esc(p.sha256||"未提供")}</b></p><a class="button button-light" href="${esc(endpoint(`packs/${encodeURIComponent(id)}/download`))}">下载 ZIP 核对</a></section><section class="panel"><h3>审核操作</h3><div class="review-checks">${reviewGroups(p.reviewItems || [])}</div><button class="button button-dark" id="approve-review">通过并公开</button><button class="button button-light" id="reject-review">退回并说明理由</button></section></aside></div></div>`;$$('[data-review-preview]').forEach(b=>b.onclick=()=>{$(".detail-cover img").src=endpoint(`packs/${encodeURIComponent(id)}/previews/${b.dataset.reviewPreview}`);});const checks=$(".review-checks"), approve=$("#approve-review"), items=p.reviewItems||[];
      const progress=p.reviewProgress||{};
      if(progress.required===2) approve.textContent=progress.ownActive?"投稿者不能复核":progress.alreadyVoted?"等待另一人复核":progress.votes?"复核通过并公开":"登记首审，等待复核";
      const sync=()=>{approve.disabled=!items.length||progress.alreadyVoted||progress.ownActive||selectedChecks(checks,items).length!==items.length;};
      checks.onchange=sync;
      sync();
      approve.onclick=()=>{const reviewed=selectedChecks(checks,items);if(reviewed.length===items.length)review(id,"approve",reviewed);};$("#reject-review").onclick=()=>review(id,"reject");}catch(e){if(!still(seq))return;app.innerHTML=empty("无法载入审核详情",e.message,`<a class="button button-light" href="#/admin">返回审核队列</a>`);}}
  async function review(id,decision,reviewed){const seq=state.routeSeq;let reason="";if(decision==="reject"){reason=prompt("请填写退回理由（必填）：")||"";if(!reason.trim()){noticeMsg("退回必须填写理由。","error");return;}}else if(!confirm("确认已核对文件、权限和授权？达到所需审核人数后才会公开。"))return;try{const outcome=await api(`admin/packs/${encodeURIComponent(id)}/review`,{method:"POST",body:JSON.stringify({decision,reason,reviewed,acceptPending:true})});if(!still(seq))return;noticeMsg(outcome.status==="pending"?outcome.message:decision==="approve"?"作品已通过审核。":"投稿已退回。","success");location.hash="#/admin";}catch(e){if(still(seq))handleError(e);}}
  async function unpublish(id){const seq=state.routeSeq;if(!confirm("确认下架这份公开作品？"))return;try{await api(`admin/packs/${encodeURIComponent(id)}`,{method:"DELETE"});if(!still(seq))return;noticeMsg("作品已下架。","success");loadAdminTab();}catch(e){if(still(seq))handleError(e);}}
  async function changeRole(id, current, role) {
    const seq=state.routeSeq;
    if (!superAdmin() || !["member","reviewer","admin"].includes(role) || current===role) return;
    if (!confirm(`将 ${id} 从${roleName(current)}改为${roleName(role)}？`)) return;
    if (role==="admin" && !confirm(`超级管理员可以任免其他超级管理员和审核员、管理分区、下架作品和删除评论。再次确认将这些权限授予 ${id}？`)) return;
    const payload = role==="admin" ? {role,confirmAdmin:true} : {role};
    try {
      await api(`admin/users/${encodeURIComponent(id)}/role`,{method:"PUT",body:JSON.stringify(payload)});
      if (!still(seq)) return;
      await refreshSession();
      if (!still(seq)) return;
      noticeMsg("账号权限已更新。","success");
      await loadAdminTab();
    } catch(e) {if(still(seq))handleError(e);}
  }
  function worldForm(w){const f=document.createElement("form");f.className="field";f.innerHTML=`<label>World ID *</label><input name="id" value="${esc(w?.id||"")}" ${w?"readonly":""} required><label>名称 *</label><input name="name" value="${esc(w?.name||"")}" required><label>规范 *</label><textarea name="spec" required>${esc(w?.spec||"")}</textarea><label>制作流程 / 教程 *</label><textarea name="workflow" required>${esc(w?.workflow||"")}</textarea><label>归属主体 ID（留空表示无归属）</label><input name="ownerId" value="${esc(w?.ownerId||"")}"><p class="form-error" aria-live="polite"></p><button class="button button-dark">保存 World</button>`;dialog(w?"维护 World":"新建 World",f);f.onsubmit=async e=>{e.preventDefault();const d=new FormData(f),id=String(d.get("id")||"").trim(),spec=String(d.get("spec")||"").trim(),workflow=String(d.get("workflow")||"").trim(),err=f.querySelector(".form-error");err.textContent="";if(!id||!String(d.get("name")||"").trim()||!spec||!workflow){err.textContent="World ID、名称、规范和制作流程均为必填项。";return;}try{if(!w){const existing=await api("worlds");if((existing.items||[]).some(x=>x.id===id)){err.textContent="该 World ID 已存在，请更换 ID。";return;}}await api(`worlds/${encodeURIComponent(id)}`,{method:"PUT",body:JSON.stringify({name:d.get("name"),spec,workflow,ownerId:String(d.get("ownerId")||"").trim()||null})});if(!f.isConnected)return;$("#message-dialog").close();noticeMsg("World 信息已保存。","success");loadAdminTab();}catch(error){if(f.isConnected)err.textContent=error.message;}};}
  $("#menu-toggle").onclick=()=>{const n=$("#main-nav"),open=n.classList.toggle("open");$("#menu-toggle").setAttribute("aria-expanded",String(open));};$$('[data-close-dialog]').forEach(b=>b.onclick=()=>$("#message-dialog").close());
  window.addEventListener("hashchange",()=>{if(state.meChecked)route();});
  (async()=>{await loadMe();renderAccount();if(state.meError&&state.meError.status!==401){app.innerHTML=empty("账号状态暂时无法确认",state.meError.message,"<a class=\"button button-light\" href=\"#/terms\">查看使用条款</a>");return;}await route();if(!session.signal.aborted)showSessionNotice();})();
})();
