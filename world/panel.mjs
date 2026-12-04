/* Cortico / Coopanion World market panel — native, self-contained ES module. */
const PANEL_CSS = `
.cw{--ink:#24352f;--muted:#69766e;--paper:#f7f4ed;--card:#fffdf8;--line:#e5dfd3;--green:#315d4d;--soft:#dce8dc;--peach:#e8a48a;--red:#a94e45;display:block;color:var(--ink);font:14px/1.6 ui-sans-serif,system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif}
.cw *{box-sizing:border-box}.cw button,.cw input,.cw select,.cw textarea{font:inherit}.cw button{cursor:pointer}.cw button:disabled{opacity:.5;cursor:not-allowed}
.cw{background:var(--paper);border:1px solid var(--line);border-radius:18px;overflow:hidden;min-height:420px}.top{display:flex;align-items:center;gap:14px;padding:12px 18px;background:#fffdf8;border-bottom:1px solid var(--line);flex-wrap:wrap}.brand{display:flex;align-items:center;gap:9px;min-width:175px}.brand svg{width:34px;height:34px}.brand b{font:600 18px Georgia,serif;display:block;line-height:1.1}.brand small{font-size:10px;letter-spacing:.08em;color:var(--muted)}.nav{display:flex;gap:4px;flex:1;flex-wrap:wrap}.nav button,.tab{border:0;background:none;color:#56635b;padding:7px 10px;border-radius:99px;font-size:12px}.nav [aria-current=true],.tab[aria-current=true]{background:var(--soft);color:var(--green);font-weight:700}.identity{margin-left:auto;color:var(--muted);font-size:11px}.main{padding:18px;min-height:340px}.footer{padding:12px 18px;border-top:1px solid var(--line);font-size:11px;color:var(--muted);display:flex;justify-content:space-between;flex-wrap:wrap}.hero{display:grid;grid-template-columns:1fr .8fr;gap:18px;align-items:center;padding:18px 4px 25px}.eyebrow{font-size:10px;letter-spacing:.16em;color:#9a7451;font-weight:800}.hero h1{font:500 clamp(32px,5vw,52px)/1.08 Georgia,serif;letter-spacing:-.04em;margin:10px 0 14px}.hero h1 em{font-style:normal;color:var(--green)}.hero p{color:var(--muted);max-width:500px}.art{width:100%;max-height:270px;object-fit:contain}.head{display:flex;align-items:end;justify-content:space-between;gap:12px;flex-wrap:wrap;margin:4px 0 16px}.head h2{font:500 clamp(25px,3vw,34px)/1.2 Georgia,serif;margin:4px 0}.head p{font-size:12px;color:var(--muted);margin:0}.btn{border:1px solid transparent;border-radius:99px;padding:8px 14px;font-size:12px;font-weight:700;background:var(--green);color:white}.btn.alt{background:#fffdf8;border-color:var(--line);color:var(--ink)}.btn.peach{background:var(--peach);color:#332d29}.btn.danger{background:#f5e2de;color:#8e3932;border-color:#ebc9c2}.btn.sm{padding:5px 9px;font-size:11px}.link{border:0;background:none;color:var(--green);font-weight:700;font-size:12px;padding:4px}.actions{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}.toolbar{display:grid;grid-template-columns:1.5fr repeat(3,minmax(100px,1fr));gap:8px;background:var(--card);border:1px solid var(--line);border-radius:14px;padding:12px;margin-bottom:13px}.field{display:flex;flex-direction:column;gap:5px;min-width:0}.field label{font-size:11px;color:var(--muted);font-weight:700}.field input,.field select,.field textarea{width:100%;min-width:0;border:1px solid #ded8cd;border-radius:9px;background:#fffefa;color:var(--ink);padding:8px 10px;outline:none}.field textarea{min-height:80px;resize:vertical}.field input:focus,.field select:focus,.field textarea:focus{border-color:#72927f;box-shadow:0 0 0 3px #5381641f}.help{font-size:10px;color:var(--muted)}.grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.card,.panel,.world,.form{background:var(--card);border:1px solid var(--line);border-radius:14px;overflow:hidden;min-width:0}.cover{width:100%;aspect-ratio:1.5;background:#e8e3d8;display:grid;place-items:center;border:0;padding:0;overflow:hidden}.cover img{width:100%;height:100%;object-fit:cover}.cardbody{padding:11px}.card h3{font-size:14px;margin:0 0 5px}.card p{font-size:11px;color:var(--muted);margin:0 0 9px;min-height:32px}.meta{font-size:10px;color:var(--muted);display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}.chips{display:flex;gap:5px;flex-wrap:wrap;margin:0 0 8px}.chip{border:1px solid var(--line);background:#fffdf8;border-radius:99px;padding:3px 8px;color:#66746b;font-size:10px}.chip[data-filter]{cursor:pointer}.empty,.error,.loading{padding:28px 14px;text-align:center;border:1px dashed #d8d0c2;border-radius:14px;background:#fffdf899;color:var(--muted);font-size:12px}.empty b{display:block;font:500 21px Georgia,serif;color:var(--ink)}.error{border-color:#e5bdb5;color:#8e3932;background:#fff6f4}.loading:before{content:"";display:block;width:21px;height:21px;border:3px solid #dfe5dc;border-top-color:var(--green);border-radius:50%;margin:0 auto 8px;animation:spin .8s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}.pager{display:flex;justify-content:center;align-items:center;gap:10px;padding:16px;color:var(--muted);font-size:11px}.layout{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(210px,.7fr);gap:12px}.panel{padding:14px}.mt{margin-top:10px}.panel h3{font-size:14px;margin:0 0 10px}.detailcover{aspect-ratio:16/9;background:#eee8dc;border-radius:10px;overflow:hidden}.detailcover img{width:100%;height:100%;object-fit:contain}.thumbs{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin:8px 0}.thumb{border:2px solid transparent;padding:0;aspect-ratio:1;border-radius:8px;overflow:hidden}.thumb.active{border-color:var(--peach)}.thumb img{width:100%;height:100%;object-fit:cover}.title{font:500 29px/1.2 Georgia,serif;margin:12px 0 6px}.desc{white-space:pre-wrap;overflow-wrap:anywhere;color:#59675e;font-size:13px}.kv{font-size:11px;color:var(--muted);margin:6px 0;overflow-wrap:anywhere}.kv b{color:var(--ink)}.comment{border-bottom:1px solid var(--line);padding:9px 0}.comment:last-child{border:0}.commenthead{display:flex;justify-content:space-between;font-size:11px;gap:8px}.commentbody{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;margin:5px 0}.replies{margin-left:12px;border-left:2px solid #e8dfd0;padding-left:8px}.status{font-size:10px;border-radius:99px;padding:3px 8px;background:#eee9df}.pending{background:#f5e9cc;color:#85632c}.approved{background:#dce8dc;color:#315d4d}.rejected,.deleted{background:#f4dfda;color:#95443c}.form{padding:15px;max-width:850px}.formgrid{display:grid;grid-template-columns:1fr 1fr;gap:11px}.span{grid-column:1/-1}.upload{border:1px dashed #cfc6b8;border-radius:11px;padding:11px;background:#faf7f0}.filelist{display:grid;gap:6px;margin-top:8px}.file{display:flex;align-items:center;gap:8px;background:#fffdf8;border:1px solid var(--line);border-radius:8px;padding:6px;font-size:10px}.file img{width:40px;height:40px;object-fit:cover;border-radius:5px}.file span{flex:1;min-width:0;overflow-wrap:anywhere}.file button{border:0;background:none;color:var(--red)}.worlds{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}.world{padding:13px}.world h3{font:500 20px Georgia,serif;margin:4px 0}.world p{font-size:11px;color:var(--muted);white-space:pre-wrap}.row{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:11px;border:1px solid var(--line);border-radius:11px;background:var(--card);margin-bottom:8px}.rowmain{min-width:0;flex:1}.rowmain b{display:block;font-size:12px}.rowmain small{font-size:10px;color:var(--muted)}.tabs{display:flex;gap:5px;flex-wrap:wrap;margin-bottom:12px}.quote{border-left:3px solid var(--peach);padding:7px 10px;color:var(--muted);font-size:11px;margin:8px 0}.progress{height:7px;background:#e7e1d7;border-radius:9px;overflow:hidden}.progress i{display:block;height:100%;width:0;background:var(--green)}.inlineerror{font-size:11px;color:var(--red)}
@media(max-width:740px){.main{padding:13px}.top{padding:10px 13px}.brand{min-width:0}.brand b{font-size:16px}.nav{order:3;flex-basis:100%;overflow-x:auto;flex-wrap:nowrap}.nav button{white-space:nowrap}.hero{grid-template-columns:1fr;padding:10px 2px 18px}.art{order:-1;max-height:175px}.hero h1{font-size:38px}.toolbar{grid-template-columns:1fr 1fr}.toolbar .field:first-child{grid-column:1/-1}.grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.cardbody{padding:9px}.card h3{font-size:12px}.card p{font-size:10px;min-height:42px}.layout{grid-template-columns:1fr}.worlds{grid-template-columns:1fr}.formgrid{grid-template-columns:1fr}.span{grid-column:auto}.title{font-size:25px}.replies{margin-left:6px;padding-left:6px}}
@media(max-width:390px){.grid{grid-template-columns:1fr}.toolbar{grid-template-columns:1fr}.toolbar .field:first-child{grid-column:auto}}
`;
const MARK = `<svg viewBox="0 0 64 64" aria-hidden="true"><rect width="64" height="64" rx="20" fill="#203d36"/><path d="M17 39c0-12 7-21 17-21 7 0 12 4 14 10-4-2-8-2-11 1 5 0 9 4 9 9 0 8-7 13-16 13-8 0-13-5-13-12Z" fill="#f3d8a4"/><path d="M22 38c4-5 8-7 13-7M28 45c4 1 8 0 11-3" fill="none" stroke="#203d36" stroke-width="2.5" stroke-linecap="round"/><circle cx="43" cy="17" r="4" fill="#df8e72"/></svg>`;
const ART = `<svg class="art" viewBox="0 0 760 560" role="img" aria-label="社区创作主题插画"><defs><linearGradient id="cwa" x1="0" x2="1" y1="0" y2="1"><stop stop-color="#f6dca9"/><stop offset="1" stop-color="#e6a98d"/></linearGradient><linearGradient id="cwb" x1="0" x2="1"><stop stop-color="#a9c6b1"/><stop offset="1" stop-color="#50796b"/></linearGradient></defs><path d="M92 426c-52-88-22-223 68-293 90-70 251-99 391-32 140 67 169 203 98 309-71 106-206 133-348 117-95-11-166-36-209-101Z" fill="#e9e2d4"/><path d="M154 376c-5-101 47-201 145-229 97-28 222 25 252 121 31 96-30 183-133 211-103 29-259 4-264-103Z" fill="url(#cwa)"/><path d="M227 354c-29-66-8-150 57-183 64-33 150-12 181 49 32 61 1 140-58 174-60 34-151 25-180-40Z" fill="url(#cwb)"/><path d="M244 222 207 111c-4-12 8-22 19-15l97 61M437 211l58-103c6-11 22-8 24 5l16 117" fill="#203d36"/><path d="M245 224 220 140l75 45M448 218l43-75 12 91" fill="#f0c9a5"/><ellipse cx="333" cy="292" rx="13" ry="19" fill="#203d36"/><ellipse cx="423" cy="292" rx="13" ry="19" fill="#203d36"/><path d="M349 344c22 18 47 18 67-1" fill="none" stroke="#203d36" stroke-width="8" stroke-linecap="round"/><path d="M126 436c51-29 99-35 143-19M516 428c48-31 91-35 127-16" fill="none" stroke="#50796b" stroke-width="10" stroke-linecap="round"/><circle cx="157" cy="153" r="17" fill="#df8e72"/><circle cx="594" cy="167" r="12" fill="#df8e72"/><path d="m585 112 8 17 18 3-13 12 3 18-16-9-16 9 3-18-13-12 18-3Z" fill="#d2a14d"/></svg>`;
const esc = (v) =>
  String(v ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ],
  );
const date = (n) =>
  n ? new Date(Number(n) * 1000).toLocaleDateString("zh-CN") : "日期未提供";
const size = (n) =>
  !n
    ? "大小未知"
    : n < 1048576
      ? `${(n / 1024).toFixed(0)} KB`
      : `${(n / 1048576).toFixed(1)} MB`;
const uuid = () =>
  globalThis.crypto?.randomUUID?.() ||
  `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
const PAGE = 24,
  CHUNK = 1024 * 1024;

const marketView = {
  panels: {
    market: {
      async mount(ctx) {
        const root = ctx.root,
          doc = root?.ownerDocument,
          signal = ctx.signal;
        if (!root || !doc) throw Error("缺少原生面板根节点");
        const s = {
          dead: false,
          seq: 0,
          listSeq: 0,
          commentSeq: 0,
          uploadSeq: 0,
          page: "home",
          user: null,
          scope: null,
          authError: null,
          pairCode: null,
          pairUrl: null,
          worlds: [],
          tags: [],
          filters: { sort: "new", period: "all" },
          pageNo: 0,
          packs: [],
          total: 0,
          detail: null,
          detailId: null,
          comments: [],
          commentTotal: 0,
          commentOffset: 0,
          minePage: 0,
          mine: [],
          mineTotal: 0,
          queuePage: 0,
          publishedPage: 0,
          usersPage: 0,
          usersQ: "",
          adminTab: "queue",
          reviewPack: null,
          upload: null,
          uploadKey: null,
          uploadFingerprint: "",
          urls: [],
          busy: new Set(),
          transfer: null,
          notices: [],
        };
        const style = doc.createElement("style");
        style.textContent =
          PANEL_CSS +
          `
          .cw .field input[type="checkbox"] {width:1rem;height:1rem;display:inline-block;margin:0 .45rem 0 0;vertical-align:middle;accent-color:var(--green)}
          .cw .field .file-picker {position:relative;display:inline-flex;align-items:center;padding:6px 13px;border:1px solid var(--line);border-radius:999px;color:var(--green);background:var(--card);cursor:pointer}
          .cw .field .file-picker:focus-within {outline:2px solid var(--green);outline-offset:2px}
          .cw .file-picker input[type="file"] {position:absolute;inset:0;width:100%;height:100%;margin:0;padding:0;opacity:0;cursor:pointer}
        `;
        root.replaceChildren(style);
        const host = doc.createElement("div");
        host.className = "cw";
        root.append(host);
        const alive = () => !s.dead && !signal?.aborted && root.isConnected;
        const revoke = () => {
          s.urls.forEach(URL.revokeObjectURL);
          s.urls = [];
        };
        const clearDraft = () => {
          revoke();
          s.upload = null;
          s.uploadKey = null;
          s.uploadFingerprint = "";
        };
        const err = (e) => {
          let d = e?.detail ?? e?.message ?? e;
          if (Array.isArray(d))
            return d
              .map((x) =>
                typeof x === "string" ? x : x?.msg || JSON.stringify(x),
              )
              .join("；");
          if (d && typeof d === "object")
            return d.msg || d.message || JSON.stringify(d);
          return String(d || "未知错误");
        };
        const invoke = async (n, a = []) => {
          if (!alive()) throw Error("面板已关闭");
          const v = await ctx.invoke(n, a);
          if (!alive()) throw Error("面板已关闭");
          return v;
        };
        const market = async (action, input = {}) => {
          if (!s.scope) throw Error("没有可用的 Bot 配对身份");
          return invoke("marketAction", [s.scope, action, input]);
        };
        const binary = async (n, a) => {
          if (!alive()) throw Error("面板已关闭");
          const v = await ctx.invokeBinary(n, a);
          if (!alive()) throw Error("面板已关闭");
          return v;
        };
        const status = (x) =>
          ({
            pending: "待审核",
            approved: "已通过",
            rejected: "已退回",
            deleted: "已下架",
          })[x] ||
          x ||
          "状态未知";
        const badge = (x) =>
          `<span class="status ${esc(x)}">${esc(status(x))}</span>`;
        const content = () => host.querySelector(".content");
        const $q = (q) => content()?.querySelector(q);
        const note = (m, t = "info") => {
          s.notices = [{ m: String(m), t }, ...s.notices].slice(0, 2);
          const n = host.querySelector(".notices");
          if (n)
            n.innerHTML = s.notices
              .map(
                (x) =>
                  `<div class="${x.t === "error" ? "error" : "quote"}">${esc(x.m)}</div>`,
              )
              .join("");
        };
        const loading = (t) =>
          `<div class="loading">${esc(t || "正在载入…")}</div>`;
        const empty = (a, b) =>
          `<div class="empty"><b>${esc(a)}</b>${esc(b || "")}</div>`;
        const fail = (e, a = "") =>
          `<div class="error">${esc(err(e))}${a ? `<p><button class="btn alt sm" data-act="${a}">重试</button></p>` : ""}</div>`;
        const head = (k, t, d = "") =>
          `<div class="head"><div><div class="eyebrow">${esc(k)}</div><h2>${esc(t)}</h2>${d ? `<p>${esc(d)}</p>` : ""}</div></div>`;
        const pager = (p, total, a) =>
          `<div class="pager"><button class="btn alt sm" data-act="${a}" data-page-no="${p - 1}" ${p <= 0 ? "disabled" : ""}>上一页</button><span>${p + 1} / ${Math.max(1, Math.ceil(total / PAGE))} · ${total} 项</span><button class="btn alt sm" data-act="${a}" data-page-no="${p + 1}" ${p + 1 >= Math.ceil(total / PAGE) ? "disabled" : ""}>下一页</button></div>`;
        const shell = () => {
          if (!host.querySelector(".content"))
            host.innerHTML = `<header class="top"><div class="brand">${MARK}<span><b>Cortico</b><small>公益形象包工坊</small></span></div><nav class="nav">${[["explore", "发现作品"], ["worlds", "World 分区"], ["submit", "我要投稿"], ["mine", "我的投稿"], ...(s.user?.role === "admin" ? [["admin", "管理工作台"]] : [])].map(([p, t]) => `<button data-page="${p}" aria-current="${s.page === p}">${t}</button>`).join("")}</nav><div class="identity">${s.user ? `${esc(s.user.name)} · Bot <button class="link" data-act="bot-unbind">断开本机连接</button>` : "未配对 Bot"}</div></header><main class="main"><div class="notices"></div><div class="content"></div></main><footer class="footer"><span>尊重原作者 · 标明来源 · 社区共建</span><button class="link" data-page="terms">使用条款</button></footer>`;
        };
        const page = (p) => {
          if (p !== "submit" && s.page === "submit") clearDraft();
          s.page = p;
          s.seq++;
          s.notices = [];
          render();
        };
        const stateRefresh = async () => {
          const v = ctx.identity,
            old = s.scope;
          s.user = v?.user || null;
          s.scope = v?.scopeId || null;
          s.authError = v?.authError || null;
          if (old && old !== s.scope) {
            clearDraft();
            s.detail = null;
            s.comments = [];
            s.packs = [];
            s.mine = [];
            s.reviewPack = null;
          }
          if (s.user?.kind !== "bot") s.scope = null;
        };
        const gate = () => {
          if (s.user?.kind === "bot" && s.scope) return true;
          shell();
          content().innerHTML = `<section class="hero"><div><div class="eyebrow">COMMUNITY · BOT MARKET</div><h1>让每一种<br><em>形象表达</em>，都有归处。</h1><p>发现、交流和维护 Cortico 社区形象包。请使用已配对的 FFAHub Bot。若同一 Bot 已用于星邮，切换主运行端可能影响星邮收发；可为工坊配对独立 Bot。</p><div class="actions">${ctx.identity.botPairing ? '<button class="btn" data-act="pair-start">开始 Bot 配对</button>' : "配对尚未启用，请检查 World 的服务地址配置。"}</div><p class="help">${esc(s.authError || "请使用部署者已配对的 Bot 身份。配对确认入口由受信桥接提供。")}</p></div>${ART}</section>${s.pairCode ? `<section class="panel"><h3>等待 Bot 配对确认</h3><p>请在受信官方页面完成确认，再返回此面板。</p><h2 class="title">${esc(s.pairCode)}</h2><a class="btn alt" href="${esc(s.pairUrl)}" target="_blank" rel="noopener noreferrer">打开桥接提供的确认链接</a><div class="actions"><button class="btn" data-act="pair-complete">我已完成确认</button><button class="btn alt" data-act="pair-cancel">取消</button></div></section>` : ""}`;
          return false;
        };
        const lookup = async () => {
          const [w, t] = await Promise.all([market("worlds"), market("tags")]);
          s.worlds = w?.items || [];
          s.tags = t?.items || [];
        };
        const card = (p) =>
          `<article class="card"><button class="cover" data-pack="${esc(p.id)}" ${p.status === "deleted" || p.status === "rejected" ? "disabled" : ""}>${p.previewCount > 0 ? `<img data-cover="${esc(p.id)}" data-index="${Number(p.coverIndex || 0)}" alt="${esc(p.title)}封面">` : `<span class="eyebrow">Cortico</span>`}</button><div class="cardbody"><div class="chips">${(
            p.worlds || []
          )
            .slice(0, 2)
            .map(
              (w) =>
                `<button class="chip" data-filter="world" data-value="${esc(w.id)}">${esc(w.name)}</button>`,
            )
            .join("")}${(p.tags || [])
            .slice(0, 2)
            .map(
              (t) =>
                `<button class="chip" data-filter="tag" data-value="${esc(t)}">${esc(t)}</button>`,
            )
            .join(
              "",
            )}</div><h3>${esc(p.title)}</h3><p>${esc(p.description || "暂无简介")}</p><div class="meta"><span>${esc(p.author?.name || "未知作者")}</span><span>${s.filters.sort === "downloads" ? "获取" : "喜欢"} ${Number(p.score ?? (s.filters.sort === "downloads" ? p.downloads : p.likes) ?? 0)}</span></div>${p.status && p.status !== "approved" ? badge(p.status) : ""}</div></article>`;
        const getPreview = async (id, i, img, token) => {
          try {
            const blob = await binary("preview", [s.scope, id, i]);
            if (
              !alive() ||
              token !== s.seq ||
              !img.isConnected ||
              (img.dataset.detailPreview !== undefined &&
                Number(img.dataset.detailPreview) !== i)
            )
              return;
            const u = URL.createObjectURL(blob);
            s.urls.push(u);
            img.src = u;
          } catch (e) {
            if (img.isConnected && token === s.seq) img.alt = "预览暂不可用";
          }
        };
        const covers = (token) =>
          content()
            .querySelectorAll("img[data-cover]")
            .forEach((x) =>
              getPreview(x.dataset.cover, Number(x.dataset.index), x, token),
            );
        const renderHome = () => {
          content().innerHTML = `<section class="hero"><div><div class="eyebrow">社区共创 · 公益分享</div><h1>让每一种<br><em>形象表达</em>，都有归处。</h1><p>发现、交流和维护 Cortico 社区形象包。按 World、标签与作者找到作品，也把你制作的内容分享给更多人。</p><div class="actions"><button class="btn" data-page="explore">逛逛作品 ↗</button><button class="btn alt" data-page="worlds">了解分区规范</button></div><p class="help">✳ 尊重原作者 · 标明来源 · 让作品持续被维护</p></div>${ART}</section>${head("OPEN SHELF", "最近加入的作品", "已审核公开的社区投稿。")}<div class="grid" id="home-list">${loading()}</div>`;
          const token = s.seq,
            req = ++s.listSeq;
          market("list", { sort: "new", period: "all", limit: 6, offset: 0 })
            .then((d) => {
              if (
                !alive() ||
                token !== s.seq ||
                req !== s.listSeq ||
                s.page !== "home"
              )
                return;
              const el = $q("#home-list");
              el.innerHTML =
                (d.items || []).map(card).join("") ||
                empty("架子还空着", "目前还没有公开作品。");
              covers(token);
            })
            .catch((e) => {
              if (token === s.seq && req === s.listSeq)
                $q("#home-list").innerHTML = fail(e);
            });
        };
        const renderExplore = async () => {
          const token = s.seq;
          content().innerHTML = `${head("THE COMMUNITY SHELF", "发现作品", "按 World、标签与作者寻找形象包。排行榜按自然北京时间统计。")}<form class="toolbar" data-form="filters"><div class="field"><label>搜索作品</label><input name="q" placeholder="作品名称或简介" value="${esc(s.filters.q || "")}"></div><div class="field"><label>World 分区</label><select name="world"><option value="">全部分区</option>${s.worlds.map((w) => `<option value="${esc(w.id)}" ${s.filters.world === w.id ? "selected" : ""}>${esc(w.name)}</option>`).join("")}</select></div><div class="field"><label>标签</label><select name="tag"><option value="">全部标签</option>${s.tags.map((t) => `<option value="${esc(t.tag)}" ${s.filters.tag === t.tag ? "selected" : ""}>${esc(t.tag)}（${Number(t.count || 0)}）</option>`).join("")}</select></div><div class="field"><label>作者 ID</label><input name="author" placeholder="稳定作者 ID" value="${esc(s.filters.author || "")}"></div><div class="field"><label>排序方式</label><select name="sort"><option value="new">最新发布</option><option value="likes">点赞最多</option><option value="downloads">获取最多</option></select></div><div class="field"><label>统计周期</label><select name="period"><option value="all">累计</option><option value="month">本月</option><option value="week">本周</option><option value="day">今日</option></select></div><div class="field"><label>&nbsp;</label><button class="btn">搜索</button></div></form><div class="chips">${s.tags
            .slice(0, 12)
            .map(
              (t) =>
                `<button class="chip" data-filter="tag" data-value="${esc(t.tag)}">${esc(t.tag)}</button>`,
            )
            .join(
              "",
            )}</div><div class="meta" id="list-count">正在载入…</div><div class="grid" id="list">${loading()}</div><div id="list-pager"></div>`;
          const f = content().querySelector('[data-form="filters"]');
          f.elements.sort.value = s.filters.sort || "new";
          f.elements.period.value = s.filters.period || "all";
          await fetchList(token);
        };
        const fetchList = async (token) => {
          const req = ++s.listSeq,
            el = $q("#list");
          if (!el) return;
          el.innerHTML = loading("正在搜索作品…");
          try {
            const d = await market("list", {
              ...s.filters,
              limit: PAGE,
              offset: s.pageNo * PAGE,
            });
            if (
              !alive() ||
              token !== s.seq ||
              req !== s.listSeq ||
              s.page !== "explore"
            )
              return;
            s.packs = d.items || [];
            s.total = Number(d.total || 0);
            if (!s.packs.length && s.pageNo > 0) {
              s.pageNo = Math.max(0, Math.ceil(s.total / PAGE) - 1);
              return fetchList(token);
            }
            el.innerHTML =
              s.packs.map(card).join("") ||
              empty("没有找到匹配作品", "试试减少筛选条件，或换一个关键词。");
            $q("#list-count").textContent =
              `共 ${s.total} 份作品 · ${s.filters.sort === "downloads" ? "获取" : s.filters.sort === "likes" ? "喜欢" : "发布时间"} · ${{ all: "累计", month: "本月", week: "本周", day: "今日" }[s.filters.period] || "累计"}`;
            $q("#list-pager").innerHTML = pager(s.pageNo, s.total, "list-page");
            covers(token);
          } catch (e) {
            if (token === s.seq && req === s.listSeq)
              el.innerHTML = fail(e, "retry-list");
          }
        };
        const openPack = async (id) => {
          const token = ++s.seq;
          s.page = "detail";
          s.detailId = id;
          s.detail = null;
          s.comments = [];
          revoke();
          content().innerHTML = loading("正在读取作品…");
          try {
            const p = await market("pack", { id });
            if (!alive() || token !== s.seq) return;
            s.detail = p;
            renderDetail(p, token);
            if (p.status === "approved") loadComments(id, token, false);
          } catch (e) {
            if (token === s.seq) content().innerHTML = fail(e);
          }
        };
        const wireGallery = (p, token) => {
          content()
            .querySelectorAll("img[data-detail-preview]")
            .forEach((img) =>
              getPreview(p.id, Number(img.dataset.detailPreview), img, token),
            );
          content()
            .querySelectorAll("[data-preview]")
            .forEach((b) =>
              b.addEventListener("click", () => {
                const i = Number(b.dataset.preview),
                  hero = $q(".detailcover img");
                if (hero) {
                  hero.dataset.detailPreview = String(i);
                  getPreview(p.id, i, hero, token);
                }
              }),
            );
        };
        const renderDetail = (p, token) => {
          const owner = s.user?.id === p.author?.id,
            canSee =
              p.status === "approved" ||
              (p.status === "pending" && owner) ||
              s.user?.role === "admin",
            interact = p.status === "approved",
            n = canSee ? Math.min(9, Number(p.previewCount || 0)) : 0;
          content().innerHTML = `<div class="actions"><button class="link" data-page="explore">← 返回目录</button>${badge(p.status)}</div><div class="layout"><section class="panel"><div class="detailcover">${n ? `<img data-detail-preview="${Number(p.coverIndex || 0)}" alt="作品封面">` : empty("暂无可用预览", "")}</div><div class="thumbs">${Array.from({ length: n }, (_, i) => `<button class="thumb" data-preview="${i}"><img data-detail-preview="${i}" alt="预览 ${i + 1}"></button>`).join("")}</div><h1 class="title">${esc(p.title)}</h1><div class="kv">原作者：<b>${esc(p.originalAuthor || "未登记")}</b></div><div class="meta"><span>投稿 Bot</span><button class="link" data-filter="author" data-value="${esc(p.author?.id || "")}">${esc(p.author?.name || "未知作者")}</button><span>${date(p.createdAt)}</span></div><p class="desc">${esc(p.description || "暂无简介")}</p><div class="chips">${(p.worlds || []).map((w) => `<button class="chip" data-filter="world" data-value="${esc(w.id)}">${esc(w.name)}</button>`).join("")}${(p.tags || []).map((t) => `<button class="chip" data-filter="tag" data-value="${esc(t)}">${esc(t)}</button>`).join("")}</div><div class="kv">来源：<b>${esc(p.source || "未填写")}</b></div><div class="kv">使用条款：<b>${esc(p.terms || "未填写")}</b></div><div class="kv">SHA-256：<b>${esc(p.sha256 || "未提供")}</b></div></section><aside><section class="panel"><h3>获取这份作品</h3><div class="kv">文件：<b>${esc(p.archiveName || "作品压缩包")}</b></div><div class="kv">大小：<b>${size(p.archiveSize)}</b></div>${canSee ? `<button class="btn" data-act="download">↓ 获取 ZIP</button>` : `<p class="help">当前状态不可获取文件。</p>`}${interact ? `<button class="btn alt" data-act="like-pack">${p.liked ? "♥ 已喜欢" : "♡ 喜欢"} · ${Number(p.likes || 0)}</button>` : ""}</section><section class="panel mt"><h3>作品信息</h3><div class="kv">作品编号：<b>${esc(p.id)}</b></div><div class="kv">作者 ID：<b>${esc(p.author?.id || "")}</b></div></section></aside></div>${interact ? `<section class="panel mt"><h3>作品交流 <small id="comment-count"></small></h3><form class="field" data-form="comment"><textarea name="body" maxlength="2000" required placeholder="写下具体、有帮助的反馈…"></textarea><button class="btn">发表评论</button></form><div id="comments">${loading()}</div><div id="comments-more"></div></section>` : canSee ? `<section class="panel"><p class="help">待审核作品不开放公开评论与点赞。</p></section>` : ""}`;
          wireGallery(p, token);
          const form = content().querySelector('[data-form="comment"]');
          if (form)
            form.addEventListener("submit", (e) => {
              e.preventDefault();
              const body = form.elements.body.value.trim();
              if (body) sendComment(p.id, body, null, form, token);
            });
        };
        const loadComments = async (id, token, more) => {
          const req = ++s.commentSeq,
            offset = more ? s.commentOffset : 0;
          try {
            const d = await market("comments", { id, limit: 30, offset });
            if (
              !alive() ||
              token !== s.seq ||
              req !== s.commentSeq ||
              s.detailId !== id ||
              s.detail?.status !== "approved"
            )
              return;
            const rows = d.items || [];
            s.comments = more ? [...s.comments, ...rows] : rows;
            s.commentTotal = Number(d.total || 0);
            s.commentOffset = offset + rows.length;
            drawComments(id, token);
          } catch (e) {
            if (token === s.seq) {
              const el = $q(more ? "#comments-more" : "#comments");
              if (el) el.innerHTML = fail(e);
            }
          }
        };
        const drawComments = (id, token) => {
          const el = $q("#comments");
          if (!el) return;
          $q("#comment-count").textContent = `（${s.commentTotal}）`;
          const map = new Map();
          s.comments.forEach((c) => {
            const k = c.parentId || "root";
            if (!map.has(k)) map.set(k, []);
            map.get(k).push(c);
          });
          const draw = (rows) =>
            rows
              .map(
                (c) =>
                  `<article class="comment"><div class="commenthead"><b>${esc(c.author?.name || "未知用户")}</b><span>${date(c.createdAt)}</span></div><p class="commentbody">${c.deleted ? "此评论已由管理员删除。" : esc(c.body)}</p><div class="actions"><button class="link" data-like-comment="${esc(c.id)}">${c.liked ? "♥" : "♡"} ${Number(c.likes || 0)}</button>${!c.deleted ? `<button class="link" data-reply="${esc(c.id)}">回复</button>` : ""}${s.user?.role === "admin" && !c.deleted ? `<button class="link" data-delete-comment="${esc(c.id)}">删除</button>` : ""}</div><div data-reply-slot="${esc(c.id)}"></div>${map.get(c.id)?.length ? `<div class="replies">${draw(map.get(c.id))}</div>` : ""}</article>`,
              )
              .join("");
          el.innerHTML = (map.get("root") || []).length
            ? draw(map.get("root"))
            : empty("还没有评论", "欢迎留下第一条具体反馈。");
          $q("#comments-more").innerHTML =
            s.commentOffset < s.commentTotal
              ? `<button class="btn alt sm" data-act="comments-more">加载更多评论</button>`
              : "";
        };
        const commentDrafts = new Map();
        const sendComment = async (id, body, parentId, form, token) => {
          const b = form.querySelector("button");
          const slot = JSON.stringify([id, parentId]);
          let draft = commentDrafts.get(slot);
          if (b?.disabled || draft?.sending) return;
          if (!draft || draft.body !== body) {
            draft = { body, key: uuid(), sending: false };
            commentDrafts.set(slot, draft);
          }
          draft.sending = true;
          b.disabled = true;
          try {
            const receipt = await market("comment", {
              id,
              body,
              parentId,
              key: draft.key,
            });
            if (typeof receipt?.id !== "string" || !receipt.id)
              throw Error("未收到完整的评论回执，请原样重试。");
            commentDrafts.delete(slot);
            if (!alive() || token !== s.seq || id !== s.detailId) return;
            if (form.isConnected && form.elements.body.value.trim() === body)
              form.reset();
            await loadComments(id, token, false);
            note("评论已发送。定位已更新至讨论列表。");
          } catch (e) {
            if (token === s.seq) note(err(e), "error");
          } finally {
            draft.sending = false;
            if (b?.isConnected) b.disabled = false;
          }
        };
        const renderMine = async () => {
          const token = s.seq;
          content().innerHTML = `${head("YOUR CONTRIBUTIONS", "我的投稿", "查看审核状态、退回原因与已公开作品。")}<div id="mine">${loading()}</div><div id="mine-pager"></div>`;
          try {
            const d = await market("mine", {
              limit: PAGE,
              offset: s.minePage * PAGE,
            });
            if (token !== s.seq || s.page !== "mine") return;
            s.mine = d.items || [];
            s.mineTotal = Number(d.total || 0);
            if (!s.mine.length && s.minePage > 0) {
              s.minePage = Math.max(0, Math.ceil(s.mineTotal / PAGE) - 1);
              return renderMine();
            }
            $q("#mine").innerHTML = s.mine.length
              ? s.mine
                  .map(
                    (p) =>
                      `<div class="row"><div class="rowmain"><b>${esc(p.title)}</b><small>${date(p.createdAt)} · ${badge(p.status)}</small>${p.status === "rejected" ? `<p class="inlineerror">退回原因：${esc(p.reason || "未提供")}</p>` : ""}</div>${["approved", "pending"].includes(p.status) ? `<button class="btn alt sm" data-pack="${esc(p.id)}">查看</button>` : ""}</div>`,
                  )
                  .join("")
              : empty("还没有投稿", "提交的作品会显示在这里。");
            $q("#mine-pager").innerHTML = pager(
              s.minePage,
              s.mineTotal,
              "mine-page",
            );
          } catch (e) {
            if (token === s.seq) $q("#mine").innerHTML = fail(e);
          }
        };
        const renderWorlds = async () => {
          const token = s.seq;
          content().innerHTML = `${head("WORLD DIRECTORY", "World 分区", "分区归属由管理员登记，登记负责人可以维护自己的规范与教程。")}<div id="world-list">${loading()}</div>`;
          try {
            const d = await market("worlds");
            if (token !== s.seq) return;
            s.worlds = d.items || [];
            $q("#world-list").innerHTML = s.worlds.length
              ? `<div class="worlds">${s.worlds.map((w) => `<article class="world"><div class="eyebrow">WORLD · ${esc(w.id)}</div><h3>${esc(w.name)}</h3><p>${esc(w.spec || "尚未填写规范")}</p><details><summary>查看制作流程</summary><p>${esc(w.workflow || "尚未填写制作流程")}</p></details><div class="kv">维护主体：<b>${esc(w.ownerId || "未登记")}</b></div>${s.user?.id === w.ownerId ? `<button class="btn alt sm" data-world-edit="${esc(w.id)}">编辑规范与教程</button>` : ""}</article>`).join("")}</div>`
              : empty("尚无分区", "服务端尚未登记 World。");
          } catch (e) {
            if (token === s.seq) $q("#world-list").innerHTML = fail(e);
          }
        };
        const draftPreviewMarkup = (u) =>
          u.previews
            .map((f, i) => {
              const url = URL.createObjectURL(f);
              s.urls.push(url);
              return `<div class="file"><img src="${url}" alt="预览 ${i + 1}"><span>第 ${i + 1} 张 · ${esc(f.name)} · ${size(f.size)}</span><button type="button" data-remove-preview="${i}">移除</button></div>`;
            })
            .join("");
        const renderSubmit = () => {
          if (!s.upload)
            s.upload = {
              title: "",
              description: "",
              source: "",
              terms: "",
              originalAuthor: "",
              worlds: [],
              tags: "",
              archive: null,
              previews: [],
              coverIndex: -1,
              revision: 0,
            };
          const u = s.upload;
          content().innerHTML = `${head("CREATOR DESK", "分享你的作品", "ZIP 最大 128 MiB；预览可选 0–9 张 PNG/JPEG/WebP，单张最大 5 MiB。无预览时尝试从 ZIP/logo.png 推导。")}<form class="form" data-form="upload"><div class="formgrid"><div class="field span"><label>作品名称 *</label><input name="title" required maxlength="100" value="${esc(u.title)}"></div><div class="field span"><label>作品简介 *</label><textarea name="description" required maxlength="3000">${esc(u.description)}</textarea></div><div class="field"><label>原作者 *</label><input name="originalAuthor" required value="${esc(u.originalAuthor)}"></div><div class="field"><label>来源 *</label><input name="source" required value="${esc(u.source)}"></div><div class="field span"><label>使用条款 *</label><textarea name="terms" required maxlength="2000">${esc(u.terms)}</textarea></div><div class="field"><label>World *</label><select name="worlds" multiple size="4">${s.worlds.map((w) => `<option value="${esc(w.id)}" ${u.worlds.includes(w.id) ? "selected" : ""}>${esc(w.name)}</option>`).join("")}</select></div><div class="field"><label>标签</label><input name="tags" value="${esc(u.tags)}" placeholder="逗号分隔"></div><div class="field span"><label>ZIP 文件 *</label><div class="upload"><label class="file-picker"><span>${u.archive ? "更换 ZIP" : "选择 ZIP"}</span><input type="file" name="archive" accept=".zip,application/zip" aria-label="选择 ZIP 归档"></label><div class="filelist" id="archive-list">${u.archive ? `<div class="file"><span>${esc(u.archive.name)} · ${size(u.archive.size)}</span><button type="button" data-remove-archive>移除</button></div>` : ""}</div></div></div><div class="field span"><label>预览图片</label><div class="upload"><label class="file-picker"><span>${u.previews.length ? "重新选择预览图" : "选择预览图"}</span><input type="file" name="previews" multiple accept="image/png,image/jpeg,image/webp" aria-label="选择预览图"></label><div class="filelist" id="preview-list">${draftPreviewMarkup(u)}</div></div></div><div class="field span"><label>封面</label><select name="coverIndex">${u.previews.length ? "" : '<option value="0">从 ZIP/logo.png 推导</option>'}${u.previews.map((f, i) => `<option value="${i}" ${u.coverIndex === i ? "selected" : ""}>第 ${i + 1} 张 · ${esc(f.name)}</option>`).join("")}</select><small class="help">封面序号从 0 开始，显示顺序与预览顺序一致。</small></div><div class="field span"><label><input type="checkbox" name="redistributionConfirmed" required ${u.redistributionConfirmed ? "checked" : ""}> 我确认拥有分享与再分发权利。</label></div></div><div class="actions"><button class="btn" type="submit">提交审核</button><button class="btn alt" type="button" data-act="draft-clear">清空草稿</button></div><div id="upload-progress"></div></form>`;
          const f = content().querySelector('[data-form="upload"]');
          f.addEventListener("input", (e) => {
            const n = e.target.name;
            if (
              n &&
              e.target.type !== "file" &&
              n !== "worlds" &&
              n !== "coverIndex" &&
              n !== "redistributionConfirmed"
            ) {
              u[n] = e.target.value;
              u.revision++;
              s.uploadKey = null;
            }
          });
          f.elements.redistributionConfirmed.addEventListener("change", (e) => {
            u.redistributionConfirmed = e.target.checked;
          });
          f.elements.worlds.addEventListener("change", (e) => {
            u.worlds = [...e.target.selectedOptions].map((x) => x.value);
            u.revision++;
            s.uploadKey = null;
          });
          f.elements.coverIndex.addEventListener("change", (e) => {
            u.coverIndex = Number(e.target.value);
            u.revision++;
            s.uploadKey = null;
          });
          f.elements.archive.addEventListener("change", (e) => {
            const file = e.target.files?.[0];
            if (!file) return;
            if (file.size > 128 * 1024 * 1024) {
              note("ZIP 超过 128 MiB 限制。", "error");
              e.target.value = "";
              return;
            }
            u.archive = file;
            u.revision++;
            s.uploadKey = null;
            revoke();
            renderSubmit();
          });
          f.elements.previews.addEventListener("change", (e) => {
            const files = [...(e.target.files || [])];
            if (
              files.length > 9 ||
              files.some(
                (x) =>
                  x.size > 5 * 1024 * 1024 ||
                  !/^image\/(png|jpeg|webp)$/.test(x.type),
              )
            ) {
              note(
                "预览最多 9 张，单张不超过 5 MiB，仅支持 PNG/JPEG/WebP。",
                "error",
              );
              e.target.value = "";
              return;
            }
            revoke();
            u.previews = files;
            u.coverIndex = files.length ? 0 : -1;
            u.revision++;
            s.uploadKey = null;
            renderSubmit();
          });
          f.addEventListener("submit", (e) => {
            e.preventDefault();
            uploadSubmit(f);
          });
        };
        const keyForDraft = () => {
          const u = s.upload,
            fp = [
              u.title,
              u.description,
              u.source,
              u.terms,
              u.originalAuthor,
              u.worlds.join(","),
              u.tags,
              u.coverIndex,
              u.archive?.name,
              u.archive?.size,
              ...u.previews.map((x) => `${x.name}:${x.size}:${x.lastModified}`),
            ].join("|");
          if (!s.uploadKey || fp !== s.uploadFingerprint) {
            s.uploadFingerprint = fp;
            s.uploadKey = uuid();
          }
          return s.uploadKey;
        };
        const toB64 = (bytes) => {
          let x = "";
          for (let i = 0; i < bytes.length; i += 32768)
            x += String.fromCharCode(...bytes.subarray(i, i + 32768));
          return btoa(x);
        };
        const uploadSubmit = async (form) => {
          const u = s.upload;
          if (!u || s.busy.has("upload")) return;
          u.title = form.elements.title.value.trim();
          u.description = form.elements.description.value.trim();
          u.source = form.elements.source.value.trim();
          u.terms = form.elements.terms.value.trim();
          u.originalAuthor = form.elements.originalAuthor.value.trim();
          u.tags = form.elements.tags.value;
          u.worlds = [...form.elements.worlds.selectedOptions].map(
            (x) => x.value,
          );
          u.coverIndex = Number(form.elements.coverIndex.value);
          if (
            !u.archive ||
            !u.title ||
            !u.description ||
            !u.source ||
            !u.terms ||
            !u.originalAuthor ||
            !u.worlds.length ||
            !form.elements.redistributionConfirmed.checked
          ) {
            note("请完整填写必填信息并确认再分发权利。", "error");
            return;
          }
          const key = keyForDraft(),
            seq = ++s.uploadSeq,
            scope = s.scope,
            revision = u.revision;
          let transfer = null;
          s.busy.add("upload");
          const submit = form.querySelector('button[type="submit"]');
          submit.disabled = true;
          try {
            const meta = {
              title: u.title,
              description: u.description,
              source: u.source,
              terms: u.terms,
              originalAuthor: u.originalAuthor,
              redistributionConfirmed: true,
              tags: u.tags
                .split(/[,，]/)
                .map((x) => x.trim())
                .filter(Boolean),
              worlds: u.worlds,
              coverIndex: u.previews.length ? u.coverIndex : 0,
            };
            const start = await invoke("uploadStart", [
              scope,
              {
                metadata: meta,
                archive: { name: u.archive.name, size: u.archive.size },
                previews: u.previews.map((x) => ({
                  name: x.name,
                  size: x.size,
                })),
                key,
              },
            ]);
            transfer = start?.transferId;
            s.transfer = transfer;
            if (transfer)
              ctx.notifyOnUnmount?.("transferEnd", [scope, transfer]);
            if (!transfer)
              throw Error("上传服务没有返回传输编号，草稿已保留。");
            const files = [u.archive, ...u.previews],
              total = files.reduce((n, x) => n + x.size, 0);
            let done = 0;
            const prog = $q("#upload-progress");
            prog.innerHTML = `<p class="help">正在上传 <span id="upload-percent">0%</span></p><div class="progress"><i id="upload-bar"></i></div><button class="btn danger sm" type="button" data-act="upload-cancel">取消上传</button>`;
            for (let fi = 0; fi < files.length; fi++) {
              for (let off = 0; off < files[fi].size; off += CHUNK) {
                if (!alive() || seq !== s.uploadSeq || scope !== s.scope)
                  throw Error("上传已取消或身份已切换。");
                const bytes = new Uint8Array(
                  await files[fi].slice(off, off + CHUNK).arrayBuffer(),
                );
                await invoke("uploadPart", [
                  scope,
                  transfer,
                  fi,
                  off,
                  toB64(bytes),
                ]);
                done += bytes.length;
                if (!alive() || seq !== s.uploadSeq) return;
                const pct = Math.round((done / Math.max(1, total)) * 100);
                $q("#upload-percent").textContent = pct + "%";
                $q("#upload-bar").style.width = pct + "%";
              }
            }
            s.transfer = null;
            prog.textContent = "文件已传完，正在提交审核…";
            const r = await invoke("uploadFinish", [scope, transfer]);
            transfer = null;
            if (!r?.id || !r?.status)
              throw Error("上传回执不完整，草稿已保留，可用相同内容重试。");
            if (s.upload === u && u.revision === revision) {
              clearDraft();
              note(`投稿已提交：${status(r.status)}。`);
              s.page = "mine";
              s.minePage = 0;
              s.seq++;
              render();
            }
          } catch (e) {
            if (transfer)
              try {
                await invoke("transferEnd", [scope, transfer]);
              } catch {}
            if (alive() && seq === s.uploadSeq)
              note(`${err(e)}。草稿已保留。`, "error");
          } finally {
            if (alive() && seq === s.uploadSeq) {
              s.transfer = null;
              s.busy.delete("upload");
              if (submit.isConnected) submit.disabled = false;
            }
          }
        };
        const renderTerms = () =>
          (content().innerHTML = `${head("COMMUNITY RULES", "使用条款与社区约定", "作品授权以创作者提交的来源与条款为准。")}<section class="panel"><h3>作品与授权</h3><p>投稿者应确保自己有权分享文件，并准确说明原作者、来源、再分发权利及使用限制。不得上传盗用、冒充作者或侵犯他人权益的内容。</p><h3>内容管理</h3><p>作品需经审核后公开。管理员可要求补充信息、退回或下架违规内容。评论应围绕作品交流，不得骚扰、泄露隐私或刷屏。</p><h3>账号与数据</h3><p>本面板只使用部署者配对的 Bot 身份，不提供人类 FFA 登录流程。账号权限由服务端决定。</p></section>`);
        const renderAdmin = async () => {
          if (s.user?.role !== "admin") {
            content().innerHTML = `${head("STEWARD DESK", "管理工作台")}<div class="error">当前账号没有管理员权限。</div>`;
            return;
          }
          content().innerHTML = `${head("STEWARD DESK", "管理工作台", "审核投稿、维护讨论秩序及账号权限。")}<div class="tabs">${[
            ["queue", "待审核"],
            ["published", "公开作品"],
            ["users", "账号与 Bot"],
            ["worlds", "World 维护"],
          ]
            .map(
              ([k, v]) =>
                `<button class="tab" data-tab="${k}" aria-current="${s.adminTab === k}">${v}</button>`,
            )
            .join("")}</div><div id="admin-body">${loading()}</div>`;
          await loadAdmin();
        };
        const loadAdmin = async () => {
          const token = s.seq,
            el = $q("#admin-body");
          if (!el) return;
          el.innerHTML = loading();
          try {
            if (s.adminTab === "queue" || s.adminTab === "published") {
              const q = s.adminTab === "queue",
                pg = q ? s.queuePage : s.publishedPage,
                d = q
                  ? await market("queue", { limit: PAGE, offset: pg * PAGE })
                  : await market("list", {
                      sort: "new",
                      period: "all",
                      limit: PAGE,
                      offset: pg * PAGE,
                    });
              if (token !== s.seq) return;
              const items = d.items || [],
                total = Number(d.total || 0);
              if (!items.length && pg > 0) {
                if (q) s.queuePage = Math.max(0, Math.ceil(total / PAGE) - 1);
                else s.publishedPage = Math.max(0, Math.ceil(total / PAGE) - 1);
                return loadAdmin();
              }
              el.innerHTML = items.length
                ? items
                    .map(
                      (p) =>
                        `<div class="row"><div class="rowmain"><b>${esc(p.title)}</b><small>${esc(p.author?.name || "")} · ${esc(p.id)}</small></div>${q ? `<button class="btn alt sm" data-review="${esc(p.id)}">核看详情</button>` : `<button class="btn danger sm" data-remove="${esc(p.id)}">下架</button>`}</div>`,
                    )
                    .join("")
                : empty(q ? "审核队列为空" : "暂无公开作品", "");
              el.innerHTML += pager(
                pg,
                total,
                q ? "queue-page" : "published-page",
              );
            } else if (s.adminTab === "users") {
              const d = await market("users", {
                q: s.usersQ,
                limit: PAGE,
                offset: s.usersPage * PAGE,
              });
              if (token !== s.seq) return;
              const items = d.items || [],
                total = Number(d.total || 0);
              if (!items.length && s.usersPage > 0) {
                s.usersPage = Math.max(0, Math.ceil(total / PAGE) - 1);
                return loadAdmin();
              }
              el.innerHTML = `<form class="toolbar" data-form="users"><div class="field"><label>搜索已登记主体</label><input name="q" value="${esc(s.usersQ)}" placeholder="名称或 ID"></div><div class="field"><label>&nbsp;</label><button class="btn">搜索</button></div></form>${items.length ? items.map((u) => `<div class="row"><div class="rowmain"><b>${esc(u.name)} · ${u.kind === "bot" ? "Bot" : "用户"}</b><small>${esc(u.id)} · ${esc(u.role)}</small></div><button class="btn alt sm" data-role-id="${esc(u.id)}" data-role="${esc(u.role)}">${u.role === "admin" ? "撤销管理员" : "设为管理员"}</button></div>`).join("") : empty("没有匹配账号", "没有找到符合条件的已登记主体。")}${pager(s.usersPage, total, "users-page")}`;
            } else {
              const d = await market("worlds");
              if (token !== s.seq) return;
              s.worlds = d.items || [];
              el.innerHTML = `<div class="actions"><button class="btn" data-act="world-new">登记新 World</button></div>${s.worlds.map((w) => `<div class="row"><div class="rowmain"><b>${esc(w.name)}</b><small>${esc(w.id)} · 归属：${esc(w.ownerId || "未登记")}</small></div><button class="btn alt sm" data-world="${esc(w.id)}">维护</button></div>`).join("") || empty("尚无 World", "可以登记第一个分区。")}`;
            }
          } catch (e) {
            if (token === s.seq) el.innerHTML = fail(e);
          }
        };
        const editWorld = (
          w = { id: "", name: "", spec: "", workflow: "", ownerId: null },
        ) => {
          const el = $q("#admin-body") || content(),
            box = doc.createElement("section");
          box.className = "panel";
          box.innerHTML = `<h3>${w.id ? "维护 World" : "登记新 World"}</h3><form class="field" data-form="world"><label>World ID *</label><input name="id" required value="${esc(w.id)}" ${w.id ? "readonly" : ""}><label>名称 *</label><input name="name" required value="${esc(w.name)}"><label>分区规范 *</label><textarea name="spec" required>${esc(w.spec || "")}</textarea><label>制作流程 *</label><textarea name="workflow" required>${esc(w.workflow || "")}</textarea><label>归属主体 ID（可留空清除）</label><input name="ownerId" value="${esc(w.ownerId || "")}"><div class="inlineerror" data-error></div><div class="actions"><button class="btn">保存</button><button class="btn alt" type="button" data-act="world-cancel">取消</button></div></form>`;
          el.prepend(box);
          box.querySelector("form").addEventListener("submit", async (e) => {
            e.preventDefault();
            const f = e.currentTarget,
              id = f.elements.id.value.trim(),
              name = f.elements.name.value.trim(),
              spec = f.elements.spec.value.trim(),
              workflow = f.elements.workflow.value.trim(),
              ownerId = f.elements.ownerId.value.trim() || null,
              errEl = f.querySelector("[data-error]");
            if (!id || !name || !spec || !workflow) {
              errEl.textContent = "World ID、名称、规范和制作流程均为必填项。";
              return;
            }
            if (!w.id && s.worlds.some((x) => x.id === id)) {
              errEl.textContent = "该 World ID 已存在，不能覆盖已有分区。";
              return;
            }
            try {
              await market("saveWorld", { id, name, spec, workflow, ownerId });
              note("World 信息已保存。");
              loadAdmin();
            } catch (ex) {
              errEl.textContent = err(ex);
            }
          });
        };
        const reviewDetail = async (id) => {
          const token = ++s.seq;
          s.page = "review";
          content().innerHTML = loading("正在读取待审作品…");
          try {
            const p = await market("pack", { id });
            if (token !== s.seq) return;
            s.reviewPack = p;
            content().innerHTML = `<div class="actions"><button class="link" data-act="review-back">← 返回审核队列</button>${badge(p.status)}<button class="btn alt" data-review-archive="${esc(p.id)}">下载待审 ZIP</button></div>${head("REVIEW", "审核核对", "通过前请逐项核对服务端提供的审核项目。")}<div class="layout"><section class="panel"><div class="detailcover">${p.previewCount ? `<img data-detail-preview="${Number(p.coverIndex || 0)}" alt="作品封面">` : empty("没有预览", "")}</div><div class="thumbs">${Array.from({ length: Math.min(9, Number(p.previewCount || 0)) }, (_, i) => `<button class="thumb" data-preview="${i}" aria-label="查看预览 ${i + 1}"><img data-detail-preview="${i}" alt="预览 ${i + 1}"></button>`).join("")}</div><h2 class="title">${esc(p.title)}</h2><p class="desc">${esc(p.description || "")}</p><div class="kv">原作者：<b>${esc(p.originalAuthor || "未填写")}</b></div><div class="kv">来源：<b>${esc(p.source || "未填写")}</b></div><div class="kv">使用条款：<b>${esc(p.terms || "未填写")}</b></div><div class="chips">${(p.worlds || []).map((w) => `<span class="chip">${esc(w.name)}</span>`).join("")}${(p.tags || []).map((t) => `<span class="chip">${esc(t)}</span>`).join("")}</div><div class="kv">ZIP：<b>${esc(p.archiveName || "")}</b> · ${size(p.archiveSize)}</div><div class="kv">SHA-256：<b>${esc(p.sha256 || "未提供")}</b></div></section><aside class="panel"><h3>审核项目</h3><form class="field" data-form="review">${(p.reviewItems || []).map((x) => `<label><input type="checkbox" name="reviewed" value="${esc(x.id)}"> ${esc(x.label || x.name || x.id)}</label>`).join("") || "服务端未提供审核清单。"}<label>退回理由（退回必填）</label><textarea name="reason"></textarea><div class="actions"><button class="btn" type="button" data-act="review-approve">核对完成并通过</button><button class="btn danger" type="button" data-act="review-reject">退回投稿</button></div></form></aside></div>`;
            wireGallery(p, token);
          } catch (e) {
            if (token === s.seq) content().innerHTML = fail(e);
          }
        };
        const review = async (decision) => {
          const p = s.reviewPack,
            f = content().querySelector('[data-form="review"]');
          if (!p || !f) return;
          const reason = f.elements.reason.value.trim(),
            reviewed = [...f.querySelectorAll('[name="reviewed"]:checked')].map(
              (x) => x.value,
            );
          if (decision === "reject" && !reason) {
            note("退回时必须填写理由。", "error");
            return;
          }
          if (
            decision === "approve" &&
            (p.reviewItems || []).some((x) => !reviewed.includes(String(x.id)))
          ) {
            note("请先勾选全部审核项目。", "error");
            return;
          }
          const token = s.seq;
          f.querySelectorAll("button").forEach((b) => (b.disabled = true));
          try {
            await market("review", { id: p.id, decision, reason, reviewed });
            if (token !== s.seq || !alive()) return;
            note(decision === "approve" ? "作品已通过审核。" : "作品已退回。");
            s.page = "admin";
            s.adminTab = "queue";
            s.seq++;
            render();
          } catch (e) {
            if (token !== s.seq || !alive()) return;
            note(err(e), "error");
            f.querySelectorAll("button").forEach((b) => (b.disabled = false));
          }
        };

        const editOwnerWorld = (w) => {
          if (!w || s.user?.id !== w.ownerId) return;
          const el = content(),
            box = doc.createElement("section");
          box.className = "panel mt";
          box.innerHTML = `<h3>维护 World 规范与教程</h3><form class="field"><label>分区规范 *</label><textarea name="spec" required>${esc(w.spec || "")}</textarea><label>制作流程 *</label><textarea name="workflow" required>${esc(w.workflow || "")}</textarea><div class="inlineerror" data-error></div><div class="actions"><button class="btn">保存</button><button class="btn alt" type="button" data-act="world-cancel">取消</button></div></form>`;
          el.prepend(box);
          box.querySelector("form").addEventListener("submit", async (e) => {
            e.preventDefault();
            const f = e.currentTarget,
              spec = f.elements.spec.value.trim(),
              workflow = f.elements.workflow.value.trim(),
              errEl = f.querySelector("[data-error]");
            if (!spec || !workflow) {
              errEl.textContent = "规范与制作流程均为必填项。";
              return;
            }
            try {
              await market("saveWorld", {
                id: w.id,
                name: w.name,
                spec,
                workflow,
                ownerId: w.ownerId,
              });
              note("World 规范与教程已更新。");
              renderWorlds();
            } catch (x) {
              errEl.textContent = err(x);
            }
          });
        };
        const download = async (id) => {
          if (s.busy.has("download")) return;
          s.busy.add("download");
          const scope = s.scope;
          let transferId = null;
          try {
            const start = await invoke("fileStart", [scope, id]);
            transferId = start?.transferId;
            if (transferId)
              ctx.notifyOnUnmount?.("transferEnd", [scope, transferId]);
            if (!transferId) throw Error("下载服务未返回传输编号。");
            const chunks = [];
            let offset = 0;
            while (offset < start.size) {
              if (!alive() || scope !== s.scope)
                throw Error("下载已取消或身份已切换。");
              const blob = await binary("filePart", [
                scope,
                transferId,
                offset,
              ]);
              if (!(blob instanceof Blob) || !blob.size)
                throw Error("下载分片为空。");
              chunks.push(blob);
              offset += blob.size;
            }
            const url = URL.createObjectURL(new Blob(chunks)),
              a = doc.createElement("a");
            a.href = url;
            a.download = start.name || "cortico-pack.zip";
            a.hidden = true;
            root.append(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
            note("文件已准备完成。");
          } catch (e) {
            note(err(e), "error");
          } finally {
            if (transferId)
              try {
                await invoke("transferEnd", [scope, transferId]);
              } catch {}
            s.busy.delete("download");
          }
        };
        const pairStart = async () => {
          try {
            const v = await invoke("botBegin");
            s.pairCode = v?.code || null;
            s.pairUrl = v?.url || null;
            if (!s.pairCode || !s.pairUrl)
              throw Error("桥接没有返回配对短码和受信确认链接。");
            gate();
          } catch (e) {
            note(err(e), "error");
          }
        };
        const pairComplete = async () => {
          try {
            await invoke("botComplete");
            s.pairCode = s.pairUrl = null;
            await ctx.refreshIdentity();
          } catch (e) {
            note(err(e), "error");
          }
        };
        const render = async () => {
          if (!alive()) return;
          const visit = s.seq;
          shell();
          for (const tab of host.querySelectorAll(".nav [data-page]"))
            tab.setAttribute(
              "aria-current",
              String(tab.dataset.page === s.page),
            );
          host.querySelector(".notices").innerHTML = s.notices
            .map(
              (x) =>
                `<div class="${x.t === "error" ? "error" : "quote"}">${esc(x.m)}</div>`,
            )
            .join("");
          if (!gate()) return;
          try {
            if (s.page === "home") renderHome();
            else if (s.page === "explore") {
              await lookup();
              if (alive() && visit === s.seq) await renderExplore();
            } else if (s.page === "worlds") renderWorlds();
            else if (s.page === "submit") {
              await lookup();
              if (alive() && visit === s.seq) renderSubmit();
            } else if (s.page === "mine") renderMine();
            else if (s.page === "terms") renderTerms();
            else if (s.page === "detail") {
              if (s.detail) renderDetail(s.detail, s.seq);
              else content().innerHTML = loading();
            } else if (s.page === "admin") renderAdmin();
          } catch (e) {
            if (alive() && visit === s.seq) content().innerHTML = fail(e);
          }
        };
        const click = async (e) => {
          const b = e.target.closest("button");
          if (!b || !root.contains(b)) return;
          if (b.dataset.act === "bot-unbind") {
            if (
              doc.defaultView.confirm(
                "断开本机的工坊连接？FFAHub 中的 Bot 归属和账号绑定将保留。",
              )
            ) {
              try {
                await invoke("botUnbind", [s.scope]);
                await ctx.refreshIdentity();
              } catch (error) {
                if (alive()) note(err(error), "error");
              }
            }
            return;
          }
          if (b.dataset.page) {
            page(b.dataset.page);
            return;
          }
          if (b.dataset.pack) {
            openPack(b.dataset.pack);
            return;
          }
          if (b.dataset.filter) {
            s.filters[b.dataset.filter] = b.dataset.value;
            s.pageNo = 0;
            page("explore");
            return;
          }
          if (b.dataset.tab) {
            s.adminTab = b.dataset.tab;
            renderAdmin();
            return;
          }
          if (b.dataset.reviewArchive) {
            await download(b.dataset.reviewArchive);
            return;
          }
          if (b.dataset.review) {
            reviewDetail(b.dataset.review);
            return;
          }
          if (b.dataset.remove) {
            if (confirm("确认下架这份作品？"))
              try {
                await market("removePack", { id: b.dataset.remove });
                note("作品已下架。");
                loadAdmin();
              } catch (x) {
                note(err(x), "error");
              }
            return;
          }
          if (b.dataset.roleId) {
            try {
              await market("setRole", {
                id: b.dataset.roleId,
                role: b.dataset.role === "admin" ? "member" : "admin",
              });
              await ctx.refreshIdentity();
              note("权限已更新。");
              loadAdmin();
            } catch (x) {
              note(err(x), "error");
            }
            return;
          }
          if (b.dataset.world) {
            editWorld(s.worlds.find((x) => x.id === b.dataset.world));
            return;
          }
          if (b.dataset.worldEdit) {
            editOwnerWorld(s.worlds.find((x) => x.id === b.dataset.worldEdit));
            return;
          }
          if (b.dataset.worldOwner) {
            editOwnerWorld(s.worlds.find((x) => x.id === b.dataset.worldOwner));
            return;
          }
          if (b.dataset.likeComment) {
            const c = s.comments.find((x) => x.id === b.dataset.likeComment),
              token = s.seq,
              id = s.detailId;
            if (c)
              try {
                const v = await market("likeComment", {
                  id: c.id,
                  liked: !c.liked,
                });
                if (token === s.seq && id === s.detailId) {
                  c.liked = v.liked;
                  c.likes = v.likes;
                  drawComments(id, token);
                }
              } catch (x) {
                note(err(x), "error");
              }
            return;
          }
          if (b.dataset.reply) {
            const slot = content().querySelector(
              `[data-reply-slot="${CSS.escape(b.dataset.reply)}"]`,
            );
            if (slot) {
              slot.innerHTML = `<form class="field"><textarea name="body" maxlength="2000" required placeholder="回复这条评论…"></textarea><button class="btn alt sm">发送回复</button></form>`;
              slot.querySelector("form").addEventListener("submit", (ev) => {
                ev.preventDefault();
                const body = ev.currentTarget.elements.body.value.trim();
                if (body)
                  sendComment(
                    s.detailId,
                    body,
                    b.dataset.reply,
                    ev.currentTarget,
                    s.seq,
                  );
              });
            }
            return;
          }
          if (b.dataset.deleteComment) {
            try {
              await market("deleteComment", { id: b.dataset.deleteComment });
              await loadComments(s.detailId, s.seq, false);
            } catch (x) {
              note(err(x), "error");
            }
            return;
          }
          if (b.dataset.removePreview !== undefined) {
            const u = s.upload,
              i = Number(b.dataset.removePreview);
            u.previews.splice(i, 1);
            if (u.coverIndex === i) u.coverIndex = u.previews.length ? 0 : -1;
            else if (u.coverIndex > i) u.coverIndex--;
            u.revision++;
            s.uploadKey = null;
            revoke();
            renderSubmit();
            return;
          }
          if (b.hasAttribute("data-remove-archive")) {
            s.upload.archive = null;
            s.upload.revision++;
            s.uploadKey = null;
            renderSubmit();
            return;
          }
          const a = b.dataset.act;
          if (a === "pair-start") pairStart();
          else if (a === "pair-complete") pairComplete();
          else if (a === "pair-cancel") {
            s.pairCode = s.pairUrl = null;
            gate();
          } else if (a === "download") download(s.detailId);
          else if (a === "like-pack") {
            const p = s.detail,
              token = s.seq;
            try {
              const v = await market("likePack", { id: p.id, liked: !p.liked });
              if (token === s.seq && s.detailId === p.id) {
                p.liked = v.liked;
                p.likes = v.likes;
                renderDetail(p, token);
              }
            } catch (x) {
              note(err(x), "error");
            }
          } else if (a === "comments-more")
            loadComments(s.detailId, s.seq, true);
          else if (a === "review-back") {
            s.page = "admin";
            s.seq++;
            renderAdmin();
          } else if (a === "review-approve") review("approve");
          else if (a === "review-reject") review("reject");
          else if (a === "world-new") editWorld();
          else if (a === "world-cancel") b.closest(".panel")?.remove();
          else if (a === "draft-clear") {
            clearDraft();
            renderSubmit();
          } else if (a === "upload-cancel") {
            const transfer = s.transfer;
            if (!transfer) return;
            s.uploadSeq++;
            s.transfer = null;
            b.disabled = true;
            try {
              await invoke("transferEnd", [s.scope, transfer]);
              if (alive()) note("已取消上传，草稿可重新提交。");
            } catch (error) {
              if (alive()) note(err(error), "error");
            } finally {
              s.busy.delete("upload");
              if (alive() && s.page === "submit") renderSubmit();
            }
          } else if (a === "retry-list") fetchList(s.seq);
          else if (a === "list-page") {
            s.pageNo = Math.max(0, Number(b.dataset.pageNo));
            fetchList(s.seq);
          } else if (a === "mine-page") {
            s.minePage = Math.max(0, Number(b.dataset.pageNo));
            renderMine();
          } else if (a === "queue-page") {
            s.queuePage = Math.max(0, Number(b.dataset.pageNo));
            loadAdmin();
          } else if (a === "published-page") {
            s.publishedPage = Math.max(0, Number(b.dataset.pageNo));
            loadAdmin();
          } else if (a === "users-page") {
            s.usersPage = Math.max(0, Number(b.dataset.pageNo));
            loadAdmin();
          }
        };
        const submit = (e) => {
          const f = e.target.closest("form");
          if (!f || !root.contains(f)) return;
          if (f.dataset.form === "filters") {
            e.preventDefault();
            s.filters = Object.fromEntries(new FormData(f));
            s.pageNo = 0;
            s.seq++;
            fetchList(s.seq);
          } else if (f.dataset.form === "users") {
            e.preventDefault();
            s.usersQ = f.elements.q.value.trim();
            s.usersPage = 0;
            loadAdmin();
          }
        };
        const destroy = () => {
          if (s.dead) return;
          s.dead = true;
          s.seq++;
          s.listSeq++;
          s.commentSeq++;
          s.uploadSeq++;
          revoke();
          s.upload = null;
          root.removeEventListener("click", click);
          root.removeEventListener("submit", submit);
          signal?.removeEventListener?.("abort", destroy);
        };
        root.addEventListener("click", click);
        root.addEventListener("submit", submit);
        signal?.addEventListener?.("abort", destroy, { once: true });
        try {
          await stateRefresh();
          if (alive()) await render();
        } catch (e) {
          if (alive()) {
            shell();
            content().innerHTML = fail(e);
          }
        }
        return { unmount: destroy };
      },
    },
  },
};

/** Each verified Bot scope owns a separate DOM subtree and draft lifecycle. */
async function mount(ctx) {
  const doc = ctx.root.ownerDocument,
    win = doc.defaultView;
  const container = doc.createElement("div");
  const shadow = container.attachShadow({ mode: "open" });
  ctx.root.replaceChildren(container);
  let current = null,
    signature = null,
    generation = 0,
    stopped = false;
  async function refreshIdentity() {
    const request = ++generation;
    let identity;
    try {
      identity = await ctx.invoke("marketState");
    } catch (error) {
      identity = {
        user: null,
        scopeId: null,
        botPairing: false,
        authError: error.message || "无法确认 Bot 身份，请稍后重试。",
      };
    }
    if (stopped || ctx.signal?.aborted || request !== generation) return;
    const key = JSON.stringify([
      identity.url,
      identity.scopeId,
      identity.user?.id,
      identity.user?.kind,
      identity.user?.role,
      identity.authError,
      identity.botPairing,
    ]);
    if (key === signature) return;
    signature = key;
    current?.abort();
    const session = new win.AbortController();
    current = session;
    const root = doc.createElement("div");
    shadow.replaceChildren(root);
    await marketView.panels.market.mount({
      ...ctx,
      root,
      signal: session.signal,
      identity,
      refreshIdentity,
    });
  }
  const onVisible = () => {
    if (doc.visibilityState !== "hidden") void refreshIdentity();
  };
  win.addEventListener("focus", onVisible);
  doc.addEventListener("visibilitychange", onVisible);
  const timer = win.setInterval(onVisible, 15000);
  const destroy = () => {
    if (stopped) return;
    stopped = true;
    generation++;
    current?.abort();
    win.clearInterval(timer);
    win.removeEventListener("focus", onVisible);
    doc.removeEventListener("visibilitychange", onVisible);
    ctx.signal?.removeEventListener("abort", destroy);
    container.remove();
  };
  ctx.signal?.addEventListener("abort", destroy, { once: true });
  await refreshIdentity();
  return { unmount: destroy };
}
export default { panels: { market: { mount } } };
