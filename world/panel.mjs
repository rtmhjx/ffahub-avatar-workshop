/* Cortico / Coopanion World market panel — native, self-contained ES module. */
export const WORKSHOP_TERMS_VERSION = "2026-12-05.1";
export const WORKSHOP_TERMS_TEXT =
  "公益形象包工坊投稿协议与风险提示\n\n请特别阅读授权范围、侵权赔偿和平台责任。请有权决定发布本件作品的人亲自核对资料和文件，逐件勾选同意。如使用 Bot，请由实际决定投稿的人或其有权代表的组织承担上传者义务。Bot 的绑定或工具自动打包不能代替本人确认。依法需要监护人同意的，请先取得同意。\n\n一、免费与非营利\n工坊为用户提供文件存储、审核、展示与下载服务，按非营利原则运营。发布及下载免费，平台不收取佣金。作品的权利仍归各权利人所有。免费、公益、公开可见、注明出处或通过审核，均不能代替必要的授权。\n\n二、逐件填写与核对\n上传者应如实标明原作者、来源、适配 World 和使用许可。写清是否允许商用、修改、二次分发，以及署名方式、其他限制和第三方素材的单独条款。转载或改编须注明授权依据，保留可核验的证明。核对模型、贴图、预览图、字体、音乐、代码、人物肖像、声音及商标。依法标识生成合成内容。禁止提交侵权、违法、恶意程序、账号密钥或未经允许的个人信息。权利不清、材料互相冲突或无权公开下载的作品请勿投稿。\n\n三、有限授权\n上传者确认有权向工坊授予非独占、免费的许可，仅为本服务存储和备份、审核、制作预览、展示、通过网络提供下载，并按作品许可供用户使用。上传者可请求停止分发。工坊可依法保留必要的审核和争议证据。下载者须遵守作品及第三方许可，超出许可范围的使用须另获授权。\n\n四、上传者责任\n上传者对自己提交的文件、权利声明、许可范围和发布行为负责。因其违法、侵权、虚假声明或违约造成损害，应依法停止侵害、配合处理，并承担可归责于其行为的赔偿及合理维权费用。依法应承担的行政、刑事责任由有权机关认定。平台或其他人对自身行为依法承担相应责任。\n\n五、审核范围与风险\n审核不能保证权属、兼容性或代码安全。安装前请核对来源、权限和目标 World，备份重要数据。平台可依法拒绝发布、暂停下载或下架。平台仍须履行依法应尽的通知处理和侵权防范义务。本协议不排除人身损害责任、故意或重大过失造成财产损失的责任，以及其他依法不得免除的责任。\n\n六、侵权通知与申诉\n权利人或其代理人可发邮件至 rtmhjx@gmail.com，注明作品编号或链接、争议内容、真实身份和联系方式，并附权属及侵权初步证据。上传者申诉、下架请求或条款咨询也可使用此邮箱。请勿在公开页面上传身份证件、住址或未公开的授权材料。平台将依法及时采取必要措施并转送通知。上传者可提交附真实身份和初步证据的不侵权声明，平台依法转送并处理恢复事宜。错误通知造成损害的，通知人依法承担责任。\n\n七、同意记录\n工坊为核验授权及处理争议，保存本次投稿账号、作品编号、同意时间、协议版本及原文校验值。公开署名以作品页为准。对条款有疑问，可在提交前请求运营者说明。更新后的协议适用于此后确认的投稿。\n";

const PANEL_CSS = `
.selected-files{margin:6px 0;padding:2px 2px 2px 24px;overflow:auto;max-height:200px;font-size:12px;overflow-wrap:anywhere}
.file-actions{display:flex;flex-wrap:wrap;gap:8px}

.cw .cw-terms,.cw .cw-terms-page{background:var(--cw-soft);border:1px solid var(--cw-line);border-radius:var(--cw-r);padding:12px}
.cw .cw-terms summary{cursor:pointer;color:var(--cw-ink);font-weight:650}
.cw .cw-terms article,.cw .cw-terms-page article{white-space:pre-wrap;overflow-wrap:anywhere;color:var(--cw-ink);font-size:14px;line-height:1.8;margin-top:10px}
.cw .cw-agree-row{display:flex;align-items:flex-start;gap:10px;padding:12px 2px;color:var(--cw-ink);cursor:pointer}
.cw .cw-agree-row input{flex:none;width:17px;height:17px;accent-color:var(--cw-accent)}
.cw .cw-agree-row small{display:block;color:var(--cw-muted);font-size:12px}
.cw-terms article{max-height:22rem;overflow:auto}
.terms-risk{border-left:3px solid var(--cw-accent);padding-left:10px;margin:12px 0 0}
.cw-prepared{margin-bottom:14px;max-width:850px}
.cw-prepared header{display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap}
.cw-prepared-item{border-top:1px solid var(--cw-line);padding:9px 0}
.cw-prepared-item summary{font-weight:600}
.cw-prepared-item .kv{white-space:pre-wrap}

.cw{
  --cw-ink:var(--ink,CanvasText);
  --cw-muted:var(--ink-soft,color-mix(in srgb, CanvasText 72%, Canvas));
  --cw-sheet:var(--sheet,Canvas);
  --cw-soft:var(--sheet-2,color-mix(in srgb,CanvasText 5%, Canvas));
  --cw-line:var(--line,color-mix(in srgb, CanvasText 12%, Canvas));
  --cw-border:var(--line-2,color-mix(in srgb, CanvasText 25%, Canvas));
  --cw-accent:var(--accent,Highlight);
  --cw-on:var(--on-accent,HighlightText);
  --cw-tint:color-mix(in srgb,var(--cw-accent) 14%,var(--cw-sheet));
  --cw-link:color-mix(in srgb,var(--cw-accent) 50%,var(--cw-ink));
  --cw-red:color-mix(in srgb,var(--danger,var(--cw-ink)) 80%,var(--cw-ink));
  --cw-r:var(--radius-md,10px);
  --cw-sm:var(--radius-sm,6px);
  --cw-lg:var(--radius-lg,14px);
  container:workshop / inline-size;
  min-width:0;
  color:var(--cw-ink);
  font:14px/1.5 var(--sans,system-ui,sans-serif);
  overflow-wrap:anywhere;
}
*,*::before,*::after{box-sizing:border-box}
button,input,select,textarea{font:inherit;color:inherit;max-width:100%;min-width:0}
button,summary{cursor:pointer}
button:disabled{opacity:.5;cursor:not-allowed}
:focus-visible{outline:2px solid var(--cw-accent);outline-offset:2px}
button:enabled:hover{border-color:var(--cw-accent)}
.link:hover{text-decoration:underline}
.footer,.head p,.eyebrow{font-size:12px;color:var(--cw-muted)}
.footer{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;border-top:1px solid var(--cw-line);padding:12px 0;margin-top:16px}
.head{margin:0 0 14px}
.head h2{font-size:18px;margin:4px 0}
.head .eyebrow{display:none}
.head p{margin:0}
.panel,.world,.form{min-width:0;background:var(--cw-sheet);border:1px solid var(--cw-line);border-radius:var(--cw-lg)}
.panel+.panel{margin-top:12px}
.btn{border:1px solid transparent;border-radius:var(--cw-r);padding:8px 14px;font-size:12px;font-weight:700;background:var(--cw-accent);color:var(--cw-on)}
.btn.alt{background:var(--cw-sheet);border-color:var(--cw-line);color:var(--cw-ink)}
.btn.danger{background:var(--cw-soft);color:var(--cw-red);border-color:var(--cw-border)}
.btn.sm{padding:5px 9px;font-size:12px}
.link{border:0;background:none;color:var(--cw-link);font-weight:600;font-size:12px;padding:4px}
.actions{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}
.field{display:flex;flex-direction:column;gap:5px;min-width:0}
.field label{font-size:12px;color:var(--cw-muted);font-weight:700}
.field input,.field select,.field textarea{width:100%;min-width:0;border:1px solid var(--cw-border);border-radius:var(--cw-r);background:var(--cw-sheet);color:var(--cw-ink);padding:8px 10px;outline:none}
.field textarea{min-height:80px;resize:vertical}
.field input:focus,.field select:focus,.field textarea:focus{border-color:var(--cw-accent);box-shadow:0 0 0 3px var(--cw-tint)}
.help{font-size:12px;color:var(--cw-muted)}
.meta{font-size:12px;color:var(--cw-muted);display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap}
.chips{display:flex;gap:5px;flex-wrap:wrap;margin:0 0 8px}
.chip{border:1px solid var(--cw-line);background:var(--cw-sheet);border-radius:var(--cw-r);padding:3px 8px;color:var(--cw-muted);font-size:12px}
.chip[data-filter]{cursor:pointer}
.empty,.error,.loading{padding:28px 14px;text-align:center;border:1px dashed var(--cw-border);border-radius:var(--cw-r);background:var(--cw-sheet);color:var(--cw-muted);font-size:12px}
.empty b{display:block;font-size:16px;font-weight:600;color:var(--cw-ink)}
.error{border-color:var(--cw-border);color:var(--cw-red);background:var(--cw-sheet)}
.loading:before{content:"";display:block;width:21px;height:21px;border:3px solid var(--cw-border);border-top-color:var(--cw-accent);border-radius:50%;margin:0 auto 8px;animation:spin .8s linear infinite}@keyframes spin{to{transform:rotate(360deg)}}
.pager{display:flex;justify-content:center;align-items:center;gap:10px;padding:16px;color:var(--cw-muted);font-size:12px}
.layout{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(210px,.7fr);gap:12px}
.panel{padding:14px}
.mt{margin-top:10px}
.panel h3{font-size:14px;margin:0 0 10px}
.detailcover{aspect-ratio:16/9;background:var(--cw-soft);border-radius:10px;overflow:hidden}
.detailcover img{width:100%;height:100%;object-fit:contain}
.thumbs{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px;margin:8px 0}
.thumb{border:2px solid transparent;padding:0;aspect-ratio:1;border-radius:8px;overflow:hidden}
.thumb.active{border-color:var(--cw-accent)}
.thumb img{width:100%;height:100%;object-fit:cover}
.title{font-size:20px;font-weight:600;margin:12px 0 6px}
.desc{white-space:pre-wrap;overflow-wrap:anywhere;color:var(--cw-ink);font-size:13px}
.kv{font-size:12px;color:var(--cw-muted);margin:6px 0;overflow-wrap:anywhere}
.kv b{color:var(--cw-ink)}
.comment{border-bottom:1px solid var(--cw-line);padding:9px 0}
.comment:last-child{border:0}
.commenthead{display:flex;justify-content:space-between;font-size:12px;gap:8px}
.commentbody{white-space:pre-wrap;overflow-wrap:anywhere;font-size:12px;margin:5px 0}
.replies{margin-left:12px;border-left:2px solid var(--cw-border);padding-left:8px}
.status{font-size:12px;border-radius:var(--cw-r);padding:3px 8px;background:var(--cw-soft)}
.pending{background:var(--cw-soft);color:var(--warn,var(--cw-ink))}
.approved{background:var(--cw-soft);color:var(--cw-accent)}
.rejected,.deleted{background:var(--cw-soft);color:var(--cw-red)}
.form{padding:15px;max-width:850px}
.formgrid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:11px}
.span{grid-column:1/-1}
.upload{border:1px dashed var(--cw-border);border-radius:var(--cw-r);padding:11px;background:var(--cw-soft)}
.filelist{display:grid;gap:6px;margin-top:8px}
.file{display:flex;align-items:center;gap:8px;background:var(--cw-sheet);border:1px solid var(--cw-line);border-radius:8px;padding:6px;font-size:12px}
.file img{width:40px;height:40px;object-fit:cover;border-radius:5px}
.file span{flex:1;min-width:0;overflow-wrap:anywhere}
.file button{border:0;background:none;color:var(--cw-red)}
.worlds{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:9px}
.world{padding:13px}
.world h3{font-size:16px;font-weight:600;margin:4px 0}
.world p{font-size:12px;color:var(--cw-muted);white-space:pre-wrap}
.row{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:11px;border:1px solid var(--cw-line);border-radius:var(--cw-r);background:var(--cw-sheet);margin-bottom:8px}
.rowmain{min-width:0;flex:1}
.rowmain b{display:block;font-size:12px}
.rowmain small{font-size:12px;color:var(--cw-muted)}
.tabs{display:flex;gap:5px;flex-wrap:wrap;margin-bottom:12px}
.quote{border-left:3px solid var(--cw-accent);padding:7px 10px;color:var(--cw-muted);font-size:12px;margin:8px 0}
.progress{height:7px;background:var(--cw-soft);border-radius:var(--cw-r);overflow:hidden}
.progress i{display:block;height:100%;width:0;background:var(--cw-accent)}
.inlineerror{font-size:12px;color:var(--cw-red)}

.cw .field input[type="checkbox"] {width:1rem;height:1rem;display:inline-block;margin:0 .45rem 0 0;vertical-align:middle;accent-color:var(--cw-accent)}
.cw .field .file-picker {position:relative;display:inline-flex;align-items:center;padding:6px 13px;border:1px solid var(--cw-line);border-radius:var(--cw-r);color:var(--cw-accent);background:var(--cw-sheet);cursor:pointer}
.cw .field .file-picker:focus-within {outline:2px solid var(--cw-accent);outline-offset:2px}
.cw .file-picker input[type="file"] {position:absolute;inset:0;width:100%;height:100%;margin:0;padding:0;opacity:0;cursor:pointer}
.thumb{background:var(--cw-soft)}
.row{flex-wrap:wrap}
.rowmain{flex-basis:180px}
.world summary{color:var(--cw-link)}
.approved,.pending{color:var(--cw-ink);background:var(--cw-tint)}
@container workshop (max-width:680px){
  .layout,.worlds,.formgrid{grid-template-columns:minmax(0,1fr)}
  .replies{margin-left:6px;padding-left:6px}
}
@media(prefers-reduced-motion:reduce){.loading::before{animation:none}}

/* 继承宿主主题，不覆盖宿主变量 */
.market {
  color: var(--cw-ink);
  min-width: 0;
}

.toolbar {
  display: grid;
  gap: 9px;
  padding: 10px 0 12px;
  border: 0;
  border-bottom: 1px solid var(--cw-line);
  border-radius: 0;
  background: transparent;
}

.search {
  display: flex;
  gap: 7px;
  min-width: 0;
}

.search input,
.filter-row select {
  min-width: 0;
  color: var(--cw-ink);
  background: var(--cw-sheet);
  border: 1px solid var(--cw-line);
  border-radius: var(--cw-sm);
  padding: 8px 10px;
  font: inherit;
}

.search input {
  flex: 1;
}

.filter-row {
  display: flex;
  gap: 7px;
  flex-wrap: wrap;
}

.hot-tags {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}

.market-heading {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 11px 0;
  font-weight: 700;
  font-size: 13px;
}

.grid {
  display: grid;
  grid-template-columns:
    repeat(auto-fill, minmax(min(100%, 210px), 1fr));
  gap: 12px;
}

.card {
  min-width: 0;
  background: var(--cw-sheet);
  border: 1px solid var(--cw-line);
  border-radius: var(--cw-r);
  overflow: hidden;
}

.cover {
  display: block;
  width: 100%;
  aspect-ratio: 16 / 10;
  padding: 0;
  overflow: hidden;
  border: 0;
  border-radius: 0;
  background: var(--cw-soft);
}

.cover img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  transition: transform .2s ease;
}

.card:hover .cover img {
  transform: scale(1.035);
}

.cover-empty {
  display: grid;
  height: 100%;
  place-items: center;
  color: var(--cw-muted);
  font-size: 11px;
}

.cardbody {
  padding: 9px 10px;
}

.card-title {
  margin: 0;
  color: var(--cw-ink);
  font-size: 13px;
  font-weight: 650;
  line-height: 1.45;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
}

.card-sub {
  display: flex;
  justify-content: space-between;
  gap: 7px;
  margin-top: 5px;
  color: var(--cw-muted);
  font-size: 12px;
}

.card-sub span {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}

.card .meta {
  margin-top: 7px;
  color: var(--cw-muted);
  font-size: 12px;
}

.top,.nav,.identity{display:flex;gap:4px;align-items:center;flex-wrap:wrap}
.top{justify-content:space-between;padding-bottom:8px;border-bottom:1px solid var(--cw-line)}
.identity{font-size:12px;color:var(--cw-muted);min-width:0;margin-left:auto}
.identity span{max-width:min(125px,40cqw);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nav button,.tab{background:transparent;border:0;padding:6px 10px;border-radius:var(--cw-sm);color:var(--cw-muted);font-size:13px}
.nav button:hover,.tab:hover,.chip:hover{background:var(--cw-soft)}
.nav [aria-current=true],.tab[aria-current=true],.chip[aria-pressed=true]{background:var(--cw-tint);color:var(--cw-ink);font-weight:600}
.main{padding-top:10px}
.market .toolbar{padding-top:0;font-size:13px}
.toolbar{grid-template-columns:minmax(0,1fr)}
.search .btn{border-radius:var(--cw-sm);padding:6px 16px;white-space:nowrap}
.filter-row select{flex:1 1 106px;max-width:100%;padding:6px;cursor:pointer}
.filter-row [name=period]{flex:0 1 86px}
.filter-row [name=world]{flex-grow:2}
.author-filter{grid-column:1/-1;justify-self:start}
.hot-tags{min-width:0;align-items:center;flex-wrap:nowrap;overflow:auto;scrollbar-width:thin;padding:2px}
.hot-tags>*{flex:none;white-space:nowrap}
.chip{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.hot-tags small,.chip small,#list-count{font-size:12px;color:var(--cw-muted);font-weight:400}
.market-heading{gap:6px;flex-wrap:wrap}
.grid>:is(.empty,.error,.loading){grid-column:1/-1}
.card{display:flex;flex-direction:column}
.card:hover,.card:focus-within{border-color:var(--cw-accent)}
.pack-link{display:block;width:100%;border:none;padding:0;background:none;text-align:left}
.pack-link:focus-visible{outline-offset:-3px}
.cover{position:relative}
.cover img{position:absolute;inset:0}
.rank{position:absolute;left:6px;top:6px;border-radius:var(--cw-sm);padding:2px 7px;background:var(--cw-sheet);color:var(--cw-ink);font-weight:600;font-size:12px}
.card-title{margin:9px 10px 0}
.cardbody{display:flex;flex-direction:column;flex:1;padding-top:0}
.card .chips{margin:6px 0 0}
.card .chip{padding:1px 6px;flex:none}
.card .meta{justify-content:start;align-items:center;margin:auto 0 0;padding-top:7px;gap:12px}
.card .score{color:var(--cw-link);font-weight:600}
.card-sub .link{font-weight:400;color:inherit;text-overflow:ellipsis;overflow:hidden;white-space:nowrap;padding:0}
@container workshop (min-width:770px){
  .toolbar{grid-template-columns:minmax(295px,1fr) minmax(440px,1.35fr)}
  .hot-tags{grid-column:1/-1}
}
@container workshop (max-width:450px){
  .nav button{padding:5px 6px}
  .identity{margin-left:4px}
  .filter-row{display:grid;grid-template-columns:repeat(2,minmax(0,1fr))}
  .filter-row [name=tag]{grid-column:1;grid-row:2}
}
@media(prefers-reduced-motion:reduce){.cover img{transition:none}.card:hover .cover img{transform:none}}

`;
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
          page: "explore",
          user: null,
          scope: null,
          authError: null,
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
        style.textContent = PANEL_CSS;
        root.replaceChildren(style);
        const host = doc.createElement("div");
        host.className = "cw";
        root.append(host);
        const alive = () => !s.dead && !signal?.aborted && root.isConnected;
        const revoke = () => {
          s.observer?.disconnect();
          s.observer = null;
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
        const isAdmin = () => s.user?.role === "admin";
        const canReview = () => isAdmin() || s.user?.role === "reviewer";
        const reviewable = (p) =>
          p?.status === "pending" &&
          (isAdmin() ||
            (canReview() && p.author?.id && p.author.id !== s.user.id));
        const deskTitle = () => (isAdmin() ? "超级管理员工作台" : "审核工作台");
        const market = async (action, input = {}) => {
          if (!s.user || !s.scope) throw Error("请先连接个人账号");
          try {
            return await invoke("marketAction", [s.scope, action, input]);
          } catch (error) {
            // A rejected privileged request may indicate a role change. Clear
            // the old view now instead of waiting for the next identity poll.
            if (
              alive() &&
              canReview() &&
              (s.page === "review" ||
                s.page === "admin" ||
                action === "deleteComment")
            )
              await ctx.refreshIdentity();
            throw error;
          }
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
            host.innerHTML = `<header class="top"><nav class="nav" aria-label="形象包工坊">${[["explore", "发现作品"], ["worlds", "制作教程"], ["submit", "我要投稿"], ["mine", "我的投稿"], ...(s.user ? [["installs", "安装确认"]] : []), ...(canReview() ? [["admin", deskTitle()]] : [])].map(([p, t]) => `<button data-page="${p}" aria-current="${s.page === p}">${t}</button>`).join("")}</nav><div class="identity">${s.user ? `<span title="${esc(s.user.id)}">${esc(s.user.name)}</span><button class="link" data-act="tools" aria-expanded="false">模型权限</button><button class="link" data-act="disconnect">断开本机连接</button>` : "未连接账号"}</div></header><main class="main"><section class="panel" data-delegation hidden></section><div class="notices"></div><div class="content"></div></main><footer class="footer"><span>公益形象包工坊 · 免费分享</span><button class="link" data-page="terms">使用条款</button></footer>`;
        };
        const page = (p) => {
          if (p !== "submit" && s.page === "submit") clearDraft();
          if (p !== "submit") revoke();
          s.page = p;
          s.seq++;
          s.notices = [];
          render();
        };
        const toolKinds = [
          [
            "browse",
            "搜索与预览",
            "允许模型搜索、读取工坊作品，并向当前会话返回预览图。",
          ],
          [
            "install",
            "下载与安装",
            "允许模型准备安装请求。每次写入 World 目录前，仍须本人核对脚本与权限。",
          ],
          [
            "submit",
            "准备投稿",
            "允许模型读取当前账号投稿目录中的文件并准备草稿。每次送审仍须本人核对并同意协议。",
          ],
        ];
        const accessKey = (value) =>
          JSON.stringify(
            toolKinds.map(([name]) => [
              value.enabledTools?.[name] === true,
              value.toolAccess?.[name] === true,
            ]),
          );
        let accessState = "",
          lastAccess = {};
        const refreshAccess = (value) => {
          if (
            !alive() ||
            !s.user ||
            s.scope !== value.scopeId ||
            value.user?.id !== s.user.id
          )
            return;
          const area = host.querySelector("[data-delegation]");
          const next = accessKey(value);
          if (!area || next === accessState) return;
          accessState = next;
          const selected = (name) =>
            value.enabledTools?.[name] === true &&
            value.toolAccess?.[name] === true;
          const count = toolKinds.filter(([name]) => selected(name)).length;
          host.querySelector("[data-act=tools]").textContent =
            `模型权限 · ${count}/3`;
          area.innerHTML = `<h3>允许模型使用哪些工具？</h3>
            <p class="help">当前个人账号：${esc(s.user.name)}（${esc(s.user.id)}）。默认全部关闭，保存后生效。手动操作工坊不需要授权模型。
               ${value.expiresAt ? "本次连接有效至 " + esc(new Date(value.expiresAt * 1000).toLocaleString()) + "。" : ""}</p>
            <form data-form="delegation">
              ${toolKinds
                .map(
                  ([name, title, description]) => `<label class="cw-agree-row">
                <input type="checkbox" name="${name}" ${selected(name) ? "checked" : ""} ${value.enabledTools?.[name] === true ? "" : "disabled"}>
                <span><b>${title}</b>${value.enabledTools?.[name] === true ? "" : " · 需先在 World 配置开启"}<small>${description}</small></span>
              </label>`,
                )
                .join("")}
              <div class="actions"><button type="submit" class="btn" disabled>保存模型权限</button>
                <button type="button" class="btn alt" data-revoke-tools ${count ? "" : "disabled"}>撤销全部模型权限</button>
              </div>
            </form>`;
          if (
            lastAccess.install &&
            !selected("install") &&
            s.page === "installs"
          )
            void renderInstalls();
          if (
            lastAccess.submit &&
            !selected("submit") &&
            s.page === "submit" &&
            $q(".cw-prepared")
          )
            void loadPrepared($q(".cw-prepared"));
          lastAccess = {
            install: selected("install"),
            submit: selected("submit"),
          };
          const form = area.querySelector("form"),
            save = form.querySelector("[type=submit]");
          form.onchange = () => {
            save.disabled = toolKinds.every(
              ([name]) => form.elements[name].checked === selected(name),
            );
          };
          const apply = async (revoke) => {
            if (form.inert || !form.isConnected || !alive()) return;
            const choices = Object.fromEntries(
              toolKinds.map(([name]) => [
                name,
                !revoke &&
                  !form.elements[name].disabled &&
                  form.elements[name].checked,
              ]),
            );
            form.inert = true;
            try {
              if (!revoke) {
                const latest = await invoke("marketState");
                if (
                  latest.scopeId !== s.scope ||
                  latest.user?.id !== s.user.id ||
                  accessKey(latest) !== next ||
                  !form.isConnected
                )
                  throw Error("账号或工具设置已变更，请重新核对。");
              }
              await invoke("setToolAccess", [s.scope, choices]);
              note(
                revoke ? "已撤销全部模型权限。" : "已更新当前账号的模型权限。",
              );
            } catch (error) {
              if (alive()) note(err(error), "error");
            } finally {
              form.inert = false;
              if (alive()) {
                accessState = "";
                await ctx.refreshIdentity();
              }
            }
          };
          form.onsubmit = (e) => {
            e.preventDefault();
            void apply(false);
          };
          form.querySelector("[data-revoke-tools]").onclick = () => apply(true);
        };
        const stateRefresh = async () => {
          const v = ctx.identity;
          s.scope = v.scopeId || null;
          s.user = s.scope && v.user?.kind === "human" ? v.user : null;
          s.authError =
            v.authError ||
            (v.user && !s.user ? "仅支持 FFAHub 个人账号。请重新授权。" : "");
        };
        const gate = () => {
          if (s.user && s.scope) return true;
          let link;
          try {
            const url = new URL(ctx.identity.connectUrl);
            const expected = new URL("api/auth/connect", ctx.identity.url);
            const local = ["localhost", "127.0.0.1", "[::1]"].includes(
              url.hostname,
            );
            if (
              s.scope &&
              url.href === expected.href &&
              !url.username &&
              !url.password &&
              (url.protocol === "https:" || (local && url.protocol === "http:"))
            )
              link = url;
          } catch {}
          content().innerHTML = `<section class="panel">
            <h3>使用 FFAHub 个人账号连接工坊</h3>
            ${ctx.disconnectWarning ? '<p class="error">已断开本机连接，但未确认服务器凭据已撤销。请检查网络并在工坊撤销授权。</p>' : ""}
            ${s.authError ? `<p class="error">${esc(s.authError)}</p>` : ""}
            ${
              link
                ? `<p>在工坊授权页登录个人账号，核对账号和工坊地址。</p>
              <p><strong>上传、下载或浏览预计超过 5 分钟？</strong> 请先在授权页点「打开续期页」，在新窗口点「开启自动续期」。看到「已开启续期」后，保持该窗口打开，再返回授权页生成连接码。已有的短期连接不会延长。</p>
              <p>点击「生成一次性连接码」后，请在 2 分钟内回到这里粘贴并连接。勿将连接码发送给模型或其他人。</p>
              <div class="actions"><a class="btn alt" href="${esc(link.href)}" target="_blank" rel="noopener noreferrer">打开工坊授权页 ↗</a></div>
              <p class="help">工坊地址 ${esc(ctx.identity.url)}</p>
              <form data-form="exchange" class="field">
                <label>一次性连接码<input type="password" autocomplete="off" spellcheck="false" name="code" required maxlength="64" placeholder="粘贴授权页生成的连接码"></label>
                <div class="actions"><button type="submit" class="btn">连接个人账号</button></div>
              </form>
              <p class="help">连接后即可亲自操作工坊。模型的搜索、安装、准备投稿权限默认关闭，可分别授权。</p>`
                : "<p>无法确认授权页地址，请检查 World 的工坊地址和版本。</p>"
            }
            <button class="link" data-act="refresh-identity">重新检查连接</button>
            ${s.authError && s.scope ? '<button class="link" data-act="disconnect">断开本机连接</button>' : ""}
          </section>`;
          const form = $q("[data-form=exchange]");
          if (form)
            form.onsubmit = async (e) => {
              e.preventDefault();
              if (form.inert || !form.isConnected) return;
              const code = form.elements.code.value.trim();
              form.elements.code.value = "";
              if (!/^[A-Za-z0-9_-]{32}$/.test(code))
                return note("请粘贴完整的 32 位一次性连接码。", "error");
              form.inert = true;
              try {
                await invoke("exchangeCode", [s.scope, code]);
                await ctx.refreshIdentity();
              } catch (error) {
                if (alive()) note(err(error).replaceAll(code, "…"), "error");
              } finally {
                form.inert = false;
              }
            };
          return false;
        };
        const lookup = async () => {
          const [w, t] = await Promise.all([market("worlds"), market("tags")]);
          s.worlds = w?.items || [];
          s.tags = t?.items || [];
        };
        const periodName = () =>
          ({ all: "累计", month: "本月", week: "本周", day: "今日" })[
            s.filters.period
          ];
        const metric = () => (s.filters.sort === "downloads" ? "下载" : "点赞");
        const card = (p, index) => {
          const ranked = s.filters.sort !== "new";
          return `<article class="card">
            <button class="pack-link" data-pack="${esc(p.id)}" aria-label="${esc(p.title)}" ${["deleted", "rejected"].includes(p.status) ? "disabled" : ""}>
              <span class="cover">
                ${p.previewCount > 0 ? `<img data-cover="${esc(p.id)}" data-index="${Number(p.coverIndex || 0)}" alt="">` : '<span class="cover-empty">暂无封面</span>'}
                ${ranked ? `<span class="rank">#${s.pageNo * PAGE + index + 1}</span>` : ""}
              </span>
              <span class="card-title" title="${esc(p.title)}">${esc(p.title)}</span>
            </button>
            <div class="cardbody">
              <div class="card-sub">
                <button class="link" title="查看该账号的投稿" data-filter="author" data-name="${esc(p.author?.name || "")}" data-value="${esc(p.author?.id || "")}">投稿 · ${esc(p.author?.name || "未知账号")}</button>
              </div>
              <div class="chips">${(p.worlds || []).map((w) => `<button class="chip" data-filter="world" data-value="${esc(w.id)}" title="${esc(w.name)}">${esc(w.name)}</button>`).join("")}
</div>
              <div class="meta">
                ${ranked ? `<span class="score">${periodName()}${metric()} ${Number(p.score || 0)}</span>` : `<span>下载 ${Number(p.downloads || 0)}</span><span>点赞 ${Number(p.likes || 0)}</span>`}
              </div>
            </div>
          </article>`;
        };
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
        const covers = (token) => {
          const images = content().querySelectorAll("img[data-cover]");
          const load = (img) =>
            getPreview(
              img.dataset.cover,
              Number(img.dataset.index),
              img,
              token,
            );
          const Observer = doc.defaultView?.IntersectionObserver;
          if (!Observer) return images.forEach(load);
          // Preview requests go through the authenticated bridge. Native img
          // loading=lazy alone cannot postpone those transfers.
          s.observer?.disconnect();
          s.observer = new Observer(
            (entries, observer) => {
              if (observer !== s.observer || token !== s.seq || !alive())
                return;
              for (const { target, isIntersecting } of entries) {
                if (!isIntersecting) continue;
                observer.unobserve(target);
                load(target);
              }
            },
            { rootMargin: "120px 0px" },
          );
          images.forEach((img) => s.observer.observe(img));
        };
        const renderExplore = async () => {
          const token = s.seq;
          content().innerHTML = `<section class="market">
            <form class="toolbar" data-form="filters" role="search">
              <div class="search">
                <input type="search" name="q" aria-label="搜索作品" placeholder="搜索形象包、标签或作者" value="${esc(s.filters.q || "")}">
                <button class="btn" type="submit">搜索</button>
                <button class="link" type="button" data-act="reset-list">重置</button>
              </div>
              <div class="filter-row">
                <select name="world" aria-label="World 分区">
                  <option value="">全部 World</option>
                  ${s.worlds.map((w) => `<option value="${esc(w.id)}">${esc(w.name)}</option>`).join("")}
                </select>
                <select name="sort" aria-label="排行依据">
                  <option value="new">最新发布</option><option value="downloads">下载排行</option><option value="likes">点赞排行</option>
                </select>
                <select name="period" aria-label="统计周期">
                  <option value="all">总榜</option><option value="month">本月</option><option value="week">本周</option><option value="day">今日</option>
                </select>
                <select name="tag" aria-label="标签">
                  <option value="">全部标签</option>
                  ${s.filters.tag && !s.tags.some((t) => t.tag === s.filters.tag) ? `<option value="${esc(s.filters.tag)}">${esc(s.filters.tag)}</option>` : ""}
                  ${s.tags.map((t) => `<option value="${esc(t.tag)}">${esc(t.tag)}（${Number(t.count || 0)}）</option>`).join("")}
                </select>
                <input type="hidden" name="author" value="${esc(s.filters.author || "")}">
              </div>
              ${
                s.tags.length
                  ? `<div class="hot-tags"><small title="按全站公开作品数排序">热门标签</small>
                ${s.tags
                  .slice(0, 14)
                  .map(
                    (t) =>
                      `<button type="button" class="chip" data-hot-tag="${esc(t.tag)}" aria-pressed="${s.filters.tag === t.tag}">#${esc(t.tag)} <small>${Number(t.count || 0)}</small></button>`,
                  )
                  .join("")}
              </div>`
                  : ""
              }
              ${s.filters.author ? `<button type="button" class="chip author-filter" data-act="clear-author" title="移除投稿账号 筛选 · ${esc(s.filters.author)}">投稿账号 · ${esc(s.authorName || s.filters.author)} ×</button>` : ""}
            </form>
            <div class="market-heading"><span id="list-title">社区作品</span><span id="list-count" aria-live="polite"></span></div>
            <div class="grid" id="list"></div>
            <div id="list-pager"></div>
          </section>`;
          const f = $q('[data-form="filters"]');
          for (const key of ["sort", "period", "world", "tag"])
            f.elements[key].value = s.filters[key] || "";
          f.addEventListener("compositionstart", () => {
            f.dataset.composing = "yes";
          });
          f.addEventListener("compositionend", () => {
            delete f.dataset.composing;
          });
          f.addEventListener("keydown", (e) => {
            if (
              e.key === "Enter" &&
              (f.dataset.composing || e.isComposing || e.keyCode === 229)
            )
              e.preventDefault();
          });
          f.addEventListener("change", (e) => {
            if (e.target.tagName === "SELECT") f.requestSubmit();
          });
          f.addEventListener("click", (e) => {
            const chip = e.target.closest("[data-hot-tag]");
            if (!chip) return;
            const name = chip.dataset.hotTag;
            f.elements.tag.value = s.filters.tag === name ? "" : name;
            f.requestSubmit();
          });
          await fetchList(token);
        };
        const fetchList = async (token) => {
          const req = ++s.listSeq,
            el = $q("#list");
          if (!el) return;
          revoke();
          const recent = s.filters.sort === "new";
          $q("[name=period]").disabled = recent;
          $q("#list-title").textContent = recent
            ? "最新作品"
            : metric() + "排行 · " + periodName();
          content()
            .querySelectorAll("[data-hot-tag]")
            .forEach((chip) =>
              chip.setAttribute(
                "aria-pressed",
                String(s.filters.tag === chip.dataset.hotTag),
              ),
            );
          $q("#list-count").textContent = "正在载入…";
          $q("#list-pager").innerHTML = "";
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
              `共 ${s.total} 份作品${recent || s.filters.period === "all" ? "" : " · 按北京时间统计"}`;
            $q("#list-pager").innerHTML = pager(s.pageNo, s.total, "list-page");
            covers(token);
          } catch (e) {
            if (token === s.seq && req === s.listSeq) {
              $q("#list-count").textContent = "未能载入作品";
              el.innerHTML = fail(e, "retry-list");
            }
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
              (p.status === "pending" && (owner || canReview())),
            interact = p.status === "approved",
            n = canSee ? Math.min(9, Number(p.previewCount || 0)) : 0;
          content().innerHTML = `<div class="actions"><button class="link" data-page="explore">← 返回目录</button>${badge(p.status)}</div><div class="layout"><section class="panel"><div class="detailcover">${n ? `<img data-detail-preview="${Number(p.coverIndex || 0)}" alt="作品封面">` : empty("暂无可用预览", "")}</div><div class="thumbs">${Array.from({ length: n }, (_, i) => `<button class="thumb" data-preview="${i}"><img data-detail-preview="${i}" alt="预览 ${i + 1}"></button>`).join("")}</div><h1 class="title">${esc(p.title)}</h1><div class="kv">原作者：<b>${esc(p.originalAuthor || "未登记")}</b></div><div class="meta"><span>投稿账号</span><button class="link" data-filter="author" data-name="${esc(p.author?.name || "")}" data-value="${esc(p.author?.id || "")}">${esc(p.author?.name || "未知作者")}</button><span>${date(p.createdAt)}</span></div><p class="desc">${esc(p.description || "暂无简介")}</p><div class="chips">${(p.worlds || []).map((w) => `<button class="chip" data-filter="world" data-value="${esc(w.id)}">${esc(w.name)}</button>`).join("")}${(p.tags || []).map((t) => `<button class="chip" data-filter="tag" data-value="${esc(t)}">${esc(t)}</button>`).join("")}</div><div class="kv">来源：<b>${esc(p.source || "未填写")}</b></div><div class="kv">使用条款：<b>${esc(p.terms || "未填写")}</b></div><div class="kv">SHA-256：<b>${esc(p.sha256 || "未提供")}</b></div></section><aside><section class="panel"><h3>获取这份作品</h3><div class="kv">文件：<b>${esc(p.archiveName || "作品压缩包")}</b></div><div class="kv">大小：<b>${size(p.archiveSize)}</b></div>${canSee ? `<button class="btn" data-act="download">↓ 获取 ZIP</button>` : `<p class="help">当前状态不可获取文件。</p>`}${interact ? `<button class="btn alt" data-act="like-pack">${p.liked ? "♥ 已喜欢" : "♡ 喜欢"} · ${Number(p.likes || 0)}</button>` : ""}</section><section class="panel mt"><h3>作品信息</h3><div class="kv">作品编号：<b>${esc(p.id)}</b></div><div class="kv">投稿账号 ID：<b>${esc(p.author?.id || "")}</b></div></section></aside></div>${interact ? `<section class="panel mt"><h3>作品交流 <small id="comment-count"></small></h3><form class="field" data-form="comment"><textarea name="body" maxlength="2000" required placeholder="写下具体、有帮助的反馈…"></textarea><button class="btn">发表评论</button></form><div id="comments">${loading()}</div><div id="comments-more"></div></section>` : canSee ? `<section class="panel"><p class="help">待审核作品不开放公开评论与点赞。</p></section>` : ""}`;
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
                  `<article class="comment"><div class="commenthead"><b>${esc(c.author?.name || "未知用户")}</b><span>${date(c.createdAt)}</span></div><p class="commentbody">${c.deleted ? "此评论已由超级管理员删除。" : esc(c.body)}</p><div class="actions"><button class="link" data-like-comment="${esc(c.id)}">${c.liked ? "♥" : "♡"} ${Number(c.likes || 0)}</button>${!c.deleted ? `<button class="link" data-reply="${esc(c.id)}">回复</button>` : ""}${isAdmin() && !c.deleted ? `<button class="link" data-delete-comment="${esc(c.id)}">删除</button>` : ""}</div><div data-reply-slot="${esc(c.id)}"></div>${map.get(c.id)?.length ? `<div class="replies">${draw(map.get(c.id))}</div>` : ""}</article>`,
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
          content().innerHTML = `${head("WORLD DIRECTORY", "World 规范与制作教程", "分区归属由超级管理员登记，登记负责人可以维护自己的规范与教程。")}<div id="world-list">${loading()}</div>`;
          try {
            const d = await market("worlds");
            if (token !== s.seq) return;
            s.worlds = d.items || [];
            $q("#world-list").innerHTML = s.worlds.length
              ? `<div class="worlds">${s.worlds.map((w) => `<article class="world"><div class="eyebrow">WORLD · ${esc(w.id)}</div><h3>${esc(w.name)}</h3><p>${esc(w.spec || "尚未填写规范")}</p><details><summary>查看制作流程</summary><p>${esc(w.workflow || "尚未填写制作流程")}</p></details><button type="button" class="chip" data-filter="world" data-value="${esc(w.id)}">浏览分区作品</button><div class="kv">维护主体：<b>${esc(w.ownerId || "未登记")}</b></div>${s.user?.id === w.ownerId ? `<button class="btn alt sm" data-world-edit="${esc(w.id)}">编辑规范与教程</button>` : ""}</article>`).join("")}</div>`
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
        const termsBody = () =>
          `<article data-terms-content tabindex="0" aria-label="工坊投稿协议全文">${esc(WORKSHOP_TERMS_TEXT || "协议暂不可用，请更新工坊。")}</article>`;
        const consentMarkup = (
          draft,
        ) => `<section class="span cw-workshop-agreement">
          <label class="cw-agree-row"><input type="checkbox" name="redistributionConfirmed" required ${draft.redistributionConfirmed ? "checked" : ""}>
            <span>我已核对本件作品的文件、来源及许可，确认拥有再分发权，可授权工坊提供下载。</span></label>
          <details class="cw-terms" data-terms>
            <summary>阅读完整投稿协议与风险提示 · ${WORKSHOP_TERMS_VERSION}</summary>
            ${termsBody()}
          </details>
          <p class="terms-risk"><strong>免费分享和通过审核不能代替授权。上传者须对自己的投稿负责，依法承担侵权赔偿等责任。请特别阅读授权范围、上传者责任和平台责任。</strong></p>
          <label class="cw-agree-row">
            <input type="checkbox" name="termsAccepted" required disabled ${draft.termsAccepted ? "checked" : ""}>
            <span>我已阅读并同意本版《公益形象包工坊投稿协议与风险提示》。
              <small>请先展开全文，再由有权决定投稿的人亲自勾选。修改投稿内容后需重新确认。</small></span>
          </label>
        </section>`;
        const consentGiven = (form, draft) =>
          Boolean(
            WORKSHOP_TERMS_TEXT.trim() &&
              draft.termsOpened &&
              draft.termsAccepted &&
              draft.redistributionConfirmed &&
              form.elements.termsAccepted.checked &&
              form.elements.redistributionConfirmed.checked,
          );
        const setTransferBusy = (form, draft, busy) => {
          // Lock the reviewed files, wording, and consent for the whole transfer.
          // The cancel button is mounted separately after uploadStart.
          form.dataset.busy = String(busy);
          for (const field of form.elements) field.disabled = busy;
          form.elements.termsAccepted.disabled =
            busy || !draft.termsOpened || !WORKSHOP_TERMS_TEXT.trim();
          form.querySelector("button[type=submit]").disabled =
            busy || !consentGiven(form, draft);
        };
        const bindConsent = (form, draft) => {
          const details = form.querySelector("[data-terms]");
          const sync = () =>
            setTransferBusy(form, draft, form.dataset.busy === "true");
          details.addEventListener("toggle", () => {
            if (!details.open || draft.termsOpened) return;
            draft.termsOpened = true;
            sync();
          });
          for (const key of ["termsAccepted", "redistributionConfirmed"]) {
            form.elements[key].addEventListener("change", (e) => {
              draft[key] = e.target.checked;
              sync();
            });
          }
          if (form.dataset.form === "upload") {
            const changed = () => {
              form.elements.termsAccepted.checked = draft.termsAccepted = false;
              form.elements.redistributionConfirmed.checked =
                draft.redistributionConfirmed = false;
              sync();
            };
            form.addEventListener("input", (e) => {
              if (
                e.target.type !== "checkbox" &&
                (draft.termsAccepted || draft.redistributionConfirmed)
              )
                changed();
            });
            form.addEventListener("click", (e) => {
              if (
                e.target.closest("[data-remove-preview],[data-remove-archive]")
              )
                changed();
            });
          }
          sync();
        };
        const loadPrepared = async (box) => {
          const list = box.querySelector("[data-prepared-list]");
          const refresh = box.querySelector("[data-act=prepared-refresh]");
          if (refresh.disabled) return;
          refresh.disabled = true;
          list.textContent = "正在读取待确认草稿…";
          try {
            const { items } = await invoke("draftList", [s.scope]);
            if (!box.isConnected || !alive()) return;
            list.textContent = items.length ? "" : "目前没有待人工确认的草稿。";
            for (const d of items) {
              const m = d.metadata,
                item = doc.createElement("details");
              const fields = {
                原作者: m.originalAuthor,
                简介: m.description,
                来源: m.source,
                作品使用许可与限制: m.terms,
                World: (m.worlds || [])
                  .map((id) => s.worlds.find((w) => w.id === id)?.name || id)
                  .join("、"),
                标签: (m.tags || []).join("、") || "无",
                投稿子目录: d.folder,
                文件: d.archiveName + " · " + size(d.archiveSize),
                预览: d.previewCount
                  ? `${d.previewCount} 张，封面为第 ${Number(m.coverIndex || 0) + 1} 张`
                  : "自动提取或使用默认封面",
                "整份投稿 SHA-256": d.sha256,
              };
              item.className = "cw-prepared-item";
              // Never copy agreement flags from model-provided metadata.
              const draft = {};
              const current = d.termsVersion === WORKSHOP_TERMS_VERSION;
              item.innerHTML = `<summary>核对草稿 · ${esc(m.title)}</summary>
                ${Object.entries(fields)
                  .map(
                    ([k, v]) =>
                      `<div class="kv">${k}：<b>${esc(v || "未填写")}</b></div>`,
                  )
                  .join("")}
                <p>请在本地核对该子目录的文件。内容如有更改，请让模型重新准备草稿。</p>
                <form data-form="prepared">
                  ${current ? consentMarkup(draft) : '<div class="error">协议版本已变更，请更新工坊并重新准备草稿。</div>'}
                  <div class="actions">
                    <button type="submit" class="btn" disabled>提交这份草稿审核</button>
                    <button type="button" class="btn alt" data-act="prepared-delete">移除待确认草稿</button>
                  </div>
                  <div role="status"></div>
                </form>`;
              const form = item.querySelector("form");
              if (current) bindConsent(form, draft);
              const run = async (discard) => {
                if (!alive() || !form.isConnected || s.busy.has("upload"))
                  return;
                if (discard) {
                  if (
                    !doc.defaultView.confirm(
                      `移除「${m.title}」的待确认记录？本地原始文件会保留。`,
                    )
                  )
                    return;
                } else if (!current || !consentGiven(form, draft)) return;
                const statusBox = form.querySelector("[role=status]");
                const manual = $q("[data-form=upload]");
                s.busy.add("upload");
                box.inert = manual.inert = true;
                statusBox.textContent = discard
                  ? "正在移除…"
                  : "正在校验文件并提交…";
                try {
                  const args = [s.scope, d.draftId];
                  if (!discard)
                    args.push({
                      termsAccepted: true,
                      termsVersion: WORKSHOP_TERMS_VERSION,
                      redistributionConfirmed: true,
                      sha256: d.sha256,
                    });
                  const r = await invoke(
                    discard ? "draftDiscard" : "draftSubmit",
                    args,
                  );
                  if (discard ? !r?.ok : !r?.id || !r?.status)
                    throw Error("回执不完整，请刷新草稿并核对我的投稿。");
                  note(
                    discard
                      ? "已移除待确认记录，本地原始文件已保留。"
                      : `投稿已提交：${status(r.status)}。`,
                  );
                  item.remove();
                  if (!list.children.length)
                    list.textContent = "目前没有待人工确认的草稿。";
                } catch (error) {
                  if (alive()) statusBox.innerHTML = fail(error);
                } finally {
                  box.inert = manual.inert = false;
                  s.busy.delete("upload");
                }
              };
              form.addEventListener("submit", (e) => {
                e.preventDefault();
                void run(false);
              });
              form
                .querySelector("[data-act=prepared-delete]")
                .addEventListener("click", () => run(true));
              list.append(item);
            }
          } catch (e) {
            if (alive() && box.isConnected) list.innerHTML = fail(e);
          } finally {
            refresh.disabled = false;
          }
        };
        const renderSubmit = () => {
          if (!s.upload)
            s.upload = {
              title: "",
              description: "",
              source: "",
              terms: "",
              redistributionConfirmed: false,
              termsAccepted: false,
              termsOpened: false,
              originalAuthor: "",
              worlds: [],
              tags: "",
              archive: null,
              previews: [],
              coverIndex: -1,
              revision: 0,
            };
          const u = s.upload;
          content().innerHTML = `${head("CREATOR DESK", "分享你的作品", "可上传单个文件、ZIP、多个文件或文件夹。单包最大 2 GiB，展开后最大 4 GiB。重新选择会替换当前文件。请用个人账号逐件核对文件、来源和许可。模型只能准备草稿。")}<section class="panel cw-prepared">
              <header><strong>模型准备的投稿草稿</strong><button type="button" class="link" data-act="prepared-refresh">刷新草稿</button></header>
              <div data-prepared-list></div>
            </section><form class="form" data-form="upload"><div class="formgrid"><div class="field span"><label>作品名称 *</label><input name="title" required maxlength="100" value="${esc(u.title)}"></div><div class="field span"><label>作品简介 *</label><textarea name="description" required maxlength="3000">${esc(u.description)}</textarea></div><div class="field"><label>原作者 *</label><input name="originalAuthor" required value="${esc(u.originalAuthor)}"></div><div class="field"><label>来源 *</label><input name="source" required value="${esc(u.source)}"></div><div class="field span"><label>作品使用许可与限制 *</label><textarea name="terms" required maxlength="2000">${esc(u.terms)}</textarea></div><div class="field"><label>World *</label><select name="worlds" multiple size="4">${s.worlds.map((w) => `<option value="${esc(w.id)}" ${u.worlds.includes(w.id) ? "selected" : ""}>${esc(w.name)}</option>`).join("")}</select></div><div class="field"><label>标签</label><input name="tags" value="${esc(u.tags)}" placeholder="逗号分隔"></div><small class="help span">普通桌宠不要求 Live2D。可直接导入的完整形象请选择桌宠。需要深深额外动作拓展的请选择对应分区。深深完整版可整包送审。安装或导入前请核对作者说明，保留资源相对路径。图片、文档等请选择通用素材，无需清单，不自动安装。</small><div class="field span"><label>作品文件 *</label><div class="upload"><div class="file-actions"><label class="file-picker"><span>单文件或 ZIP</span><input type="file" name="archive" aria-label="选择单文件或 ZIP"></label>
              <label class="file-picker"><span>多个文件</span><input type="file" multiple data-files aria-label="选择多个文件"></label>
              <label class="file-picker"><span>文件夹</span><input type="file" multiple webkitdirectory data-folder aria-label="选择文件夹"></label></div>
             <div class="filelist" id="archive-list" aria-live="polite">${
               u.archive
                 ? `<div class="file"><span>${esc(u.archive.name)} · ${size(u.archive.size)} · 已选 ${u.filePaths.length} 个文件</span><button type="button" data-remove-archive>移除</button></div>
               <ul class="selected-files" tabindex="0">${u.filePaths.map((path) => `<li>${esc(path)}</li>`).join("")}</ul>`
                 : ""
             }</div></div></div><div class="field span"><label>预览图片（可选）</label><small class="help">预览可选 0–9 张 PNG、JPEG 或 WebP，每张最大 5 MiB。未选图时按顺序尝试根目录 logo.png、三层内唯一 figure.json 的 thumb、包内唯一 logo.png 或唯一位图。没有合适图片时使用默认封面。</small><div class="upload"><label class="file-picker"><span>${u.previews.length ? "重新选择预览图" : "选择预览图"}</span><input type="file" name="previews" multiple accept="image/png,image/jpeg,image/webp" aria-label="选择预览图"></label><div class="filelist" id="preview-list">${draftPreviewMarkup(u)}</div></div></div><div class="field span"><label>封面</label><select name="coverIndex">${u.previews.length ? "" : '<option value="0">自动提取或使用默认封面</option>'}${u.previews.map((f, i) => `<option value="${i}" ${u.coverIndex === i ? "selected" : ""}>第 ${i + 1} 张 · ${esc(f.name)}</option>`).join("")}</select><small class="help">可从上传的预览图中任选一张作为封面。</small></div>${consentMarkup(u)}</div><div class="actions"><button class="btn" type="submit" disabled>提交审核</button><button class="btn alt" type="button" data-act="draft-clear">清空草稿</button></div><div id="upload-progress"></div></form>`;
          const f = content().querySelector('[data-form="upload"]');
          f.addEventListener("input", (e) => {
            const n = e.target.name;
            if (
              n &&
              e.target.type !== "file" &&
              n !== "worlds" &&
              n !== "coverIndex" &&
              e.target.type !== "checkbox"
            ) {
              u[n] = e.target.value;
              u.revision++;
              s.uploadKey = null;
            }
          });
          bindConsent(f, u);
          const prepared = $q(".cw-prepared");
          prepared
            .querySelector("[data-act=prepared-refresh]")
            .addEventListener("click", () => loadPrepared(prepared));
          void loadPrepared(prepared);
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
          for (const picker of f.querySelectorAll(".file-actions input")) {
            picker.addEventListener("change", async () => {
              const files = Array.from(picker.files || []);
              if (!files.length || f.inert || s.busy.has("upload")) return;
              u.archive = null;
              u.filePaths = [];
              u.revision++;
              s.uploadKey = null;
              f.inert = true;
              f.querySelector("#archive-list").textContent = "正在整理文件…";
              try {
                const file = await prepareWorkshopFiles(files);
                if (!alive() || !f.isConnected || s.upload !== u) return;
                u.archive = file;
                u.filePaths = files.map((x) => x.webkitRelativePath || x.name);
              } catch (error) {
                if (alive() && f.isConnected) note(err(error), "error");
              } finally {
                if (alive() && f.isConnected && s.upload === u) {
                  revoke();
                  renderSubmit();
                }
              }
            });
          }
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
              WORKSHOP_TERMS_VERSION,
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
          if (!u || !form.isConnected || s.busy.has("upload")) return;
          if (!consentGiven(form, u)) {
            note(
              "请先阅读并同意当前工坊协议，另行确认作品的再分发权利。",
              "error",
            );
            return;
          }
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
          setTransferBusy(form, u, true);
          try {
            const meta = {
              title: u.title,
              description: u.description,
              source: u.source,
              terms: u.terms,
              originalAuthor: u.originalAuthor,
              redistributionConfirmed: true,
              termsAccepted: true,
              termsVersion: WORKSHOP_TERMS_VERSION,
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
            if (!form.isConnected || s.upload !== u || !consentGiven(form, u))
              throw Error("当前投稿已变更，请重新确认。");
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
              if (form.isConnected) setTransferBusy(form, u, false);
            }
          }
        };
        const renderInstalls = async () => {
          const listVersion = s.seq;
          content().innerHTML = `${head("", "安装确认", "模型只能准备请求。请核对每件作品的来源、安装位置和权限，再决定是否安装。")}
            <button class="link" data-page="installs">刷新安装请求</button><div data-install-list>${loading()}</div>`;
          const list = $q("[data-install-list]");
          try {
            const { items } = await invoke("installList", [s.scope]);
            if (!alive() || listVersion !== s.seq || !list.isConnected) return;
            list.textContent = items.length ? "" : "当前没有待确认的安装请求。";
            for (const item of items) {
              const panel = doc.createElement("section");
              panel.className = "panel mt";
              const valid =
                /^[a-f0-9]{64}$/i.test(item.sha256) &&
                item.directory &&
                item.packId &&
                item.world &&
                item.requestId &&
                Array.isArray(item.needs);
              const fields = {
                作品编号: item.packId,
                目标分区: item.world,
                安装目录: item.directory,
                大小: size(item.archiveSize),
                "SHA-256": item.sha256,
                形象编号: item.figureId,
                运行入口: item.entry,
                申请权限: Array.isArray(item.needs)
                  ? item.needs.join("、") || "未声明"
                  : "信息不完整",
              };
              panel.innerHTML = `<h3>${esc(item.title)}</h3>
                <button type="button" class="link" data-pack="${esc(item.packId)}">查看作品与来源</button>
                ${Object.entries(fields)
                  .map(
                    ([k, v]) =>
                      `<div class="kv">${k}：<b>${esc(v || "未声明")}</b></div>`,
                  )
                  .join("")}
                <form data-form="install">
                  <p class="terms-risk">作品可能含可运行的脚本。扫描和审核不能保证安全，请确认来源可信，备份重要文件。</p>
                  <label class="cw-agree-row"><input type="checkbox" name="permissionsAccepted" required ${valid ? "" : "disabled"}>我已核对本件作品、目标目录和脚本风险，同意所列权限。</label>
                  <div class="actions"><button class="btn" type="submit" disabled>确认安装这件作品</button>
                    <button class="btn alt" type="button" data-discard-install>放弃本次安装</button></div>
                  <p role="status">${valid ? "" : "请求不完整，请重新准备安装。"}</p>
                </form>`;
              const form = panel.querySelector("form"),
                status = form.querySelector("[role=status]");
              const check = form.elements.permissionsAccepted,
                button = form.querySelector("[type=submit]");
              check.onchange = () => {
                button.disabled = !valid || !check.checked;
              };
              const act = async (accept) => {
                if (
                  !alive() ||
                  !form.isConnected ||
                  form.inert ||
                  (accept && (!valid || !check.checked))
                )
                  return;
                form.inert = true;
                check.checked = false;
                button.disabled = true;
                try {
                  status.textContent = accept
                    ? "正在下载并核对安装文件…"
                    : "正在取消请求…";
                  const response = await invoke(
                    accept ? "installApprove" : "installDiscard",
                    accept
                      ? [
                          s.scope,
                          item.requestId,
                          { sha256: item.sha256, permissionsAccepted: true },
                        ]
                      : [s.scope, item.requestId],
                  );
                  if (accept && !response?.installed)
                    throw Error("安装结果未确认，请检查目标目录。");
                  note(
                    accept
                      ? `已安装「${item.title}」至 ${response.directory}`
                      : "已放弃本次安装。",
                  );
                  panel.remove();
                  if (!list.children.length)
                    list.textContent = "当前没有待确认的安装请求。";
                } catch (error) {
                  if (alive()) status.innerHTML = fail(error);
                } finally {
                  form.inert = false;
                }
              };
              form.onsubmit = (e) => {
                e.preventDefault();
                void act(true);
              };
              form.querySelector("[data-discard-install]").onclick = () =>
                act(false);
              list.append(panel);
            }
          } catch (error) {
            if (alive() && list.isConnected) list.innerHTML = fail(error);
          }
        };
        const renderTerms = () => {
          content().innerHTML = `${head("", "工坊使用与投稿协议", "版本 " + WORKSHOP_TERMS_VERSION)}<section class="panel cw-terms-page">${termsBody()}</section>`;
        };
        const roleName = (role) =>
          ({ member: "普通成员", reviewer: "审核员", admin: "超级管理员" })[
            role
          ] || "未知角色";
        const roleRow = (u) => {
          const button = (target, label) =>
            `<button class="btn ${target === "admin" ? "danger" : "alt"} sm" data-role-id="${esc(u.id)}" data-role-name="${esc(u.name)}" data-role="${esc(u.role)}" data-target-role="${target}">${label}</button>`;
          let controls = "";
          if (u.kind === "human") {
            if (u.role === "admin")
              controls =
                button("reviewer", "降为审核员") +
                button("member", "撤销全部管理权限");
            else if (["member", "reviewer"].includes(u.role)) {
              controls =
                u.role === "member"
                  ? button("reviewer", "授予审核员")
                  : button("member", "撤销审核员");
              controls += `<details><summary>高级权限</summary>${button("admin", "提升为超级管理员")}</details>`;
            }
          }
          return `<div class="row"><div class="rowmain"><b>${esc(u.name)} · ${u.kind === "human" ? "个人账号" : "历史账号"}</b><small>${esc(u.id)} · ${roleName(u.role)}</small></div>${controls}</div>`;
        };
        const renderAdmin = async () => {
          if (!canReview()) {
            content().innerHTML =
              '<div class="error">当前账号 没有审核权限。</div>';
            return;
          }
          if (!isAdmin()) s.adminTab = "queue";
          const tabs = [["queue", "待审核"]];
          if (isAdmin())
            tabs.push(
              ["published", "公开作品"],
              ["users", "账号权限"],
              ["worlds", "World 维护"],
            );
          content().innerHTML = `${head("", deskTitle(), isAdmin() ? "审核投稿，维护公开作品、讨论、账号权限与 World。" : "审核员可核对、通过或退回他人的待审投稿。自己的作品须由其他人审核。")}<div class="tabs">${tabs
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
          if (!el || !canReview() || (!isAdmin() && s.adminTab !== "queue"))
            return;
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
                        `<div class="row"><div class="rowmain"><b>${esc(p.title)}</b><small>${esc(p.author?.name || "")} · ${esc(p.id)}</small></div>${q ? `<button class="btn alt sm" data-review="${esc(p.id)}" ${reviewable(p) ? "" : "disabled"}>${reviewable(p) ? "核看详情" : p.author?.id === s.user.id ? "不可自审" : "暂不可审核"}</button>` : `<button class="btn danger sm" data-remove="${esc(p.id)}">下架</button>`}</div>`,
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
              el.innerHTML = `<form class="toolbar" data-form="users"><div class="field"><label>搜索已登记主体</label><input name="q" value="${esc(s.usersQ)}" placeholder="名称或 ID"></div><div class="field"><label>&nbsp;</label><button class="btn">搜索</button></div></form><p class="help">一般审核工作请授予审核员。超级管理员还可删评、下架、维护分区和任免其他账号。</p>${items.length ? items.map(roleRow).join("") : empty("没有匹配账号", "没有找到符合条件的已登记主体。")}${pager(s.usersPage, total, "users-page")}`;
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
        // Older markets do not accept or return review item IDs.
        const reviewChecks = (p) =>
          p.reviewItems?.length
            ? p.reviewItems
            : [
                { id: "gallery", label: "已核对每张预览图与封面" },
                { id: "archive", label: "已核对 ZIP 文件、内容和目标 World" },
                { id: "rights", label: "已核对署名、来源、再分发许可与限制" },
              ];
        function reviewGroups(items) {
          const files = items.filter((x) => /^file-[0-9]+$/.test(x.id));
          const group = files.length > 20;
          return (
            items
              .filter((x) => !group || !/^file-[0-9]+$/.test(x.id))
              .map(
                (x) =>
                  `<label><input type="checkbox" name="reviewed" value="${esc(x.id)}"> ${esc(x.label || x.name || x.id)}</label>`,
              )
              .join("") +
            (group
              ? `<ul class="selected-files" tabindex="0" aria-label="待审核文件清单">${files.map((x) => `<li>${esc(x.label)}</li>`).join("")}</ul>
        <label><input type="checkbox" name="reviewedFiles"> 我已逐一核对上方 ${files.length} 个文件</label>`
              : "")
          );
        }
        function selectedChecks(box, items) {
          const ids = new Set(
            [...box.querySelectorAll("[name=reviewed]:checked")].map(
              (x) => x.value,
            ),
          );
          const allFiles = box.querySelector("[name=reviewedFiles]")?.checked;
          return items
            .filter(
              (x) =>
                ids.has(String(x.id)) ||
                (allFiles && /^file-[0-9]+$/.test(x.id)),
            )
            .map((x) => x.id);
        }
        const voteBlocked = (p) =>
          p.reviewProgress?.ownActive || p.reviewProgress?.alreadyVoted;
        const reviewStatus = (p) => {
          const progress = p.reviewProgress;
          if (!progress || progress.required !== 2) return "";
          const hint = progress.ownActive
            ? "本账号是投稿者，不可参与通过审核。"
            : progress.alreadyVoted
              ? "本账号已确认，等待另一人复核。"
              : "须由两名非投稿者独立复核。";
          return `<p class="terms-risk" role="status">含脚本或活动内容 · 已确认 ${Number(progress.votes)}/2。${hint}</p>`;
        };
        const reviewDetail = async (id) => {
          if (!canReview()) return;
          const token = ++s.seq;
          s.page = "review";
          revoke();
          s.reviewPack = null;
          content().innerHTML = loading("正在读取待审作品…");
          try {
            const p = await market("pack", { id });
            if (token !== s.seq) return;
            if (!reviewable(p)) {
              content().innerHTML = `<button class="link" data-act="review-back">← 返回审核队列</button>${empty("无法审核这份投稿", p.author?.id === s.user.id ? "审核员不能处理自己的投稿。" : "请刷新队列，检查作品状态或审核权限。")}`;
              return;
            }
            s.reviewPack = p;
            content().innerHTML = `<div class="actions"><button class="link" data-act="review-back">← 返回审核队列</button>${badge(p.status)}<button class="btn alt" data-review-archive="${esc(p.id)}">下载待审 ZIP</button></div>${head("REVIEW", "审核核对", p.reviewItems?.length ? "通过前请逐项核对服务端提供的审核项目。" : "旧版工坊未提供逐项清单。请人工核对下列项目，权利不清或材料不足时退回。")}<div class="layout"><section class="panel"><div class="detailcover">${p.previewCount ? `<img data-detail-preview="${Number(p.coverIndex || 0)}" alt="作品封面">` : empty("没有预览", "")}</div><div class="thumbs">${Array.from({ length: Math.min(9, Number(p.previewCount || 0)) }, (_, i) => `<button class="thumb" data-preview="${i}" aria-label="查看预览 ${i + 1}"><img data-detail-preview="${i}" alt="预览 ${i + 1}"></button>`).join("")}</div><h2 class="title">${esc(p.title)}</h2><div class="kv">投稿主体：<b>${esc(p.author?.name || "")} · ${esc(p.author?.id || "")}</b></div><p class="desc">${esc(p.description || "")}</p><div class="kv">原作者：<b>${esc(p.originalAuthor || "未填写")}</b></div><div class="kv">来源：<b>${esc(p.source || "未填写")}</b></div><div class="kv">使用条款：<b>${esc(p.terms || "未填写")}</b></div><div class="chips">${(p.worlds || []).map((w) => `<span class="chip">${esc(w.name)}</span>`).join("")}${(p.tags || []).map((t) => `<span class="chip">${esc(t)}</span>`).join("")}</div><div class="kv">ZIP：<b>${esc(p.archiveName || "")}</b> · ${size(p.archiveSize)}</div><div class="kv">SHA-256：<b>${esc(p.sha256 || "未提供")}</b></div></section><aside class="panel"><h3>审核项目</h3>${reviewStatus(p)}<form class="field" data-form="review">${reviewGroups(reviewChecks(p))}<label>退回理由（退回必填）</label><textarea name="reason"></textarea><div class="actions"><button class="btn" type="button" data-act="review-approve" ${voteBlocked(p) ? "disabled" : ""}>${p.reviewProgress?.required === 2 ? "登记我的复核意见" : "核对完成并通过"}</button><button class="btn danger" type="button" data-act="review-reject">退回投稿</button></div></form></aside></div>`;
            wireGallery(p, token);
          } catch (e) {
            if (token === s.seq) content().innerHTML = fail(e);
          }
        };
        const review = async (decision) => {
          const p = s.reviewPack,
            f = content().querySelector('[data-form="review"]');
          if (
            !reviewable(p) ||
            !f ||
            s.page !== "review" ||
            (decision === "approve" && voteBlocked(p))
          )
            return;
          const reason = f.elements.reason.value.trim(),
            reviewed = selectedChecks(f, reviewChecks(p));
          if (decision === "reject" && !reason) {
            note("退回时必须填写理由。", "error");
            return;
          }
          if (
            decision === "approve" &&
            reviewChecks(p).length !== reviewed.length
          ) {
            note("请先勾选全部审核项目。", "error");
            return;
          }
          const token = s.seq;
          f.querySelectorAll("button").forEach((b) => (b.disabled = true));
          try {
            const response = await market("review", {
              id: p.id,
              decision,
              reason,
              ...(p.reviewItems?.length
                ? { reviewed, acceptPending: true }
                : {}),
            });
            if (token !== s.seq || !alive()) return;
            if (response?.status === "pending") {
              note(response.message || "已登记首审，仍需另一名非投稿者复核。");
              await reviewDetail(p.id);
              return;
            }
            note(decision === "approve" ? "作品已通过审核。" : "作品已退回。");
            revoke();
            s.reviewPack = null;
            s.page = "admin";
            s.adminTab = "queue";
            s.seq++;
            render();
          } catch (e) {
            if (token !== s.seq || !alive()) return;
            note(err(e), "error");
            f.querySelectorAll("button").forEach((b) => {
              b.disabled =
                b.dataset.act === "review-approve" && !!voteBlocked(p);
            });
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
          const scope = s.scope,
            win = doc.defaultView;
          const pack = s.page === "review" ? s.reviewPack : s.detail;
          const progress = doc.createElement("p");
          progress.className = "help";
          progress.setAttribute("role", "status");
          let transferId, writer;
          try {
            // Ask while the click still grants user activation, before the
            // server reserves bandwidth. Cancelling consumes no quota.
            if (
              pack?.archiveSize >= 64 * 1024 * 1024 &&
              win.showSaveFilePicker
            ) {
              let handle;
              try {
                handle = await win.showSaveFilePicker({
                  suggestedName: pack.archiveName || "cortico-pack.zip",
                  types: [
                    {
                      description: "ZIP",
                      accept: { "application/zip": [".zip"] },
                    },
                  ],
                });
              } catch (e) {
                if (e.name === "AbortError") return;
                if (!["SecurityError", "NotSupportedError"].includes(e.name))
                  throw e;
              }
              if (handle) writer = await handle.createWritable();
            }
            if (!alive()) return;
            progress.textContent = "正在准备下载…";
            host.querySelector(".main").prepend(progress);
            const start = await invoke("fileStart", [scope, id]);
            transferId = start?.transferId;
            if (!transferId) throw Error("下载服务未返回传输编号。");
            ctx.notifyOnUnmount?.("transferEnd", [scope, transferId]);
            if (
              !Number.isSafeInteger(start.size) ||
              start.size < 1 ||
              start.size > 2 * 1024 ** 3
            )
              throw Error("下载大小无效或超出 2 GiB 限制。");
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
              if (
                !(blob instanceof Blob) ||
                !blob.size ||
                offset + blob.size > start.size
              )
                throw Error("下载分片大小无效。");
              if (writer) await writer.write(blob);
              else chunks.push(blob);
              offset += blob.size;
              progress.textContent = `正在下载 ${size(offset)} / ${size(start.size)}`;
            }
            if (!alive() || scope !== s.scope)
              throw Error("下载已取消或身份已切换。");
            if (writer) {
              await writer.close();
              writer = null;
            } else {
              // Compose Blob parts without copying the archive into a JS buffer.
              const url = URL.createObjectURL(
                new Blob(chunks, { type: "application/zip" }),
              );
              const a = doc.createElement("a");
              a.href = url;
              a.download = start.name || "cortico-pack.zip";
              a.hidden = true;
              root.append(a);
              a.click();
              a.remove();
              win.setTimeout(() => URL.revokeObjectURL(url), 1000);
            }
            if (alive()) note("文件已准备完成。");
          } catch (e) {
            if (alive()) note(err(e), "error");
          } finally {
            if (writer)
              try {
                await writer.abort();
              } catch {}
            if (transferId)
              try {
                await invoke("transferEnd", [scope, transferId]);
              } catch {}
            progress.remove();
            s.busy.delete("download");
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
          if (s.page === "terms") return renderTerms();
          if (!gate()) return;
          try {
            if (s.page === "explore") {
              await lookup();
              if (alive() && visit === s.seq) await renderExplore();
            } else if (s.page === "worlds") renderWorlds();
            else if (s.page === "installs") renderInstalls();
            else if (s.page === "submit") {
              await lookup();
              if (alive() && visit === s.seq) renderSubmit();
            } else if (s.page === "mine") renderMine();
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
          if (b.dataset.act === "refresh-identity") {
            await ctx.refreshIdentity();
            return;
          }
          if (b.dataset.act === "tools") {
            const area = host.querySelector("[data-delegation]");
            area.hidden = !area.hidden;
            b.setAttribute("aria-expanded", String(!area.hidden));
            if (!area.hidden) await ctx.refreshIdentity();
            return;
          }
          if (b.dataset.act === "disconnect") {
            if (
              doc.defaultView.confirm(
                "断开本机的工坊连接并撤销本机模型授权？未送审的草稿会清除。",
              )
            ) {
              try {
                const result = await ctx.invoke("disconnect", [s.scope]);
                await ctx.refreshIdentity(result?.revoked !== true);
              } catch (error) {
                if (alive()) note(err(error), "error");
              }
            }
            return;
          }
          if (b.dataset.page) {
            if (s.busy.has("upload")) {
              note("请先等待投稿结束，或取消上传。");
              return;
            }
            page(b.dataset.page);
            return;
          }
          if (b.dataset.pack) {
            openPack(b.dataset.pack);
            return;
          }
          if (b.dataset.filter) {
            if (b.dataset.filter === "author") s.authorName = b.dataset.name;
            // A creator, tag or World link opens all matching packs, even
            // when the visitor arrived through an unrelated search.
            s.filters = {
              sort: "new",
              period: "all",
              [b.dataset.filter]: b.dataset.value,
            };
            s.pageNo = 0;
            page("explore");
            return;
          }
          if (b.dataset.tab) {
            if (!canReview() || (!isAdmin() && b.dataset.tab !== "queue"))
              return;
            s.adminTab = b.dataset.tab;
            renderAdmin();
            return;
          }
          if (b.dataset.reviewArchive) {
            if (
              !reviewable(s.reviewPack) ||
              b.dataset.reviewArchive !== s.reviewPack.id
            )
              return;
            await download(b.dataset.reviewArchive);
            return;
          }
          if (b.dataset.review) {
            reviewDetail(b.dataset.review);
            return;
          }
          if (b.dataset.remove) {
            if (!isAdmin()) return;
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
            const { roleId: id, roleName: name, targetRole: role } = b.dataset;
            if (!isAdmin() || !["admin", "reviewer", "member"].includes(role))
              return;
            const target = `${name}（${id}）`;
            if (
              !doc.defaultView.confirm(
                `确认将 ${target} 的角色从${roleName(b.dataset.role)}改为${roleName(role)}？`,
              )
            )
              return;
            if (
              role === "admin" &&
              !doc.defaultView.confirm(
                `再次确认授予 ${target} 超级管理员权限？该账号将能任免其他账号、下架作品、删除评论并管理 World。普通审核只需审核员权限。`,
              )
            )
              return;
            b.disabled = true;
            try {
              await market("setRole", {
                id,
                role,
                ...(role === "admin" ? { confirmAdmin: true } : {}),
              });
              await ctx.refreshIdentity();
              if (!alive()) return;
              note("权限已更新。");
              loadAdmin();
            } catch (x) {
              if (alive()) note(err(x), "error");
            } finally {
              b.disabled = false;
            }
            return;
          }
          if (b.dataset.world) {
            if (!isAdmin()) return;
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
            if (!isAdmin()) return;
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
          if (a === "download") download(s.detailId);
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
            s.reviewPack = null;
            page("admin");
          } else if (a === "review-approve") review("approve");
          else if (a === "review-reject") review("reject");
          else if (a === "world-new" && isAdmin()) editWorld();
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
          } else if (a === "clear-author") {
            const form = b.form;
            form.elements.author.value = "";
            b.remove();
            form.requestSubmit();
          } else if (a === "reset-list") {
            s.filters = { sort: "new", period: "all" };
            s.pageNo = 0;
            page("explore");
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
            if (f.dataset.composing) return;
            s.filters = {
              period: f.elements.period.value,
              ...Object.fromEntries(new FormData(f)),
            };
            if (s.filters.sort === "new")
              f.elements.period.value = s.filters.period = "all";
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
          if (alive()) {
            shell();
            ctx.setAccessRenderer(refreshAccess);
            refreshAccess(ctx.identity);
            await render();
          }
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

/** Each verified account scope owns a separate DOM subtree and draft lifecycle. */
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
  let updateAccess,
    disconnectWarning = false;
  async function refreshIdentity(warn) {
    if (typeof warn === "boolean") disconnectWarning = warn;
    const request = ++generation;
    let identity;
    try {
      identity = await ctx.invoke("marketState");
    } catch (error) {
      identity = {
        user: null,
        scopeId: null,
        connectUrl: "",
        authError: error.message || "无法确认个人账号，请稍后重试。",
      };
    }
    if (stopped || ctx.signal?.aborted || request !== generation) return;
    if (identity.user) disconnectWarning = false;
    const key = JSON.stringify([
      identity.url,
      identity.scopeId,
      identity.user?.id,
      identity.user?.kind,
      identity.user?.role,
      identity.authError,
      identity.connectUrl,
      disconnectWarning,
    ]);
    if (key === signature) {
      updateAccess?.(identity);
      return;
    }
    updateAccess = undefined;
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
      disconnectWarning,
      setAccessRenderer(fn) {
        if (!session.signal.aborted) updateAccess = fn;
      },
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

// Shared by the standalone upload page and Cortico's self-contained panel.
// ZIP32, stored, UTF-8. Read only the user-selected files and never run their code.
async function prepareWorkshopFiles(selected) {
  const files = Array.from(selected);
  const max = 2 * 1024 ** 3;
  if (!files.length || files.length > 4096) throw Error('请选择 1–4096 个文件');
  const names = new Map(), utf8 = new TextEncoder();
  let contents = 0, estimated = 22, directorySize = 0;
  const entries = files.map(file => {
    const path = file.webkitRelativePath || file.name;
    const segments = path.split('/');
    if (path.length > 500 || segments.length > 32 || segments.at(-1) !== file.name)
      throw Error('文件路径过长或无效');
    for (let i = 0; i < segments.length; i++) {
      const p = segments[i];
      if (!p || /[\\\x00-\x1f\x7f<>:"|?*]|[ .]$/.test(p) ||
          /^(?:con|prn|aux|nul|conin\$|conout\$|clock\$|(?:com|lpt)[1-9¹²³])$/i.test(p.split('.')[0].trimEnd()) ||
          /^(?:\.git|\.env(?:\..*)?|\.ssh|\.npmrc|id_rsa|id_ed25519)$/i.test(p))
        throw Error('请移除无效路径、账号配置或私密文件：' + path);
      const spelling = segments.slice(0,i+1).join('/');
      const key = spelling.normalize('NFC').toUpperCase(), leaf = i === segments.length - 1;
      const prior = names.get(key);
      if (prior && (prior.leaf || leaf || spelling !== prior.spelling))
        throw Error('文件路径冲突：' + path);
      names.set(key,{leaf,spelling});
    }
    const name = utf8.encode(path);
    contents += file.size;
    directorySize += 46 + name.length;
    estimated += 76 + name.length * 2 + file.size;
    return {file,name};
  });
  if (!contents) throw Error('文件内容为空');
  if (files.length === 1 && !files[0].webkitRelativePath) {
    if(contents > max) throw Error('单份投稿不能超过 2 GiB');
    return files[0];
  }
  if (estimated > max || directorySize > 2 * 1024 * 1024)
    throw Error('文件夹打包超限。请先压缩为不超过 2 GiB 的 ZIP 或拆为独立作品');
  const table = Uint32Array.from({length:256}, (_,i) => {
    for (let bit=0;bit<8;bit++) i = i & 1 ? (i>>>1)^0xedb88320 : i>>>1;
    return i;
  });
  const local = [], central = [];
  let offset = 0;
  function record(size, signature) {
    const data = new DataView(new ArrayBuffer(size));
    data.setUint32(0,signature,true);
    return data;
  }
  for (const {file,name} of entries) {
    let crc = -1;
    for (let pos=0;pos<file.size;pos+=1024*1024) {
      const bytes = new Uint8Array(await file.slice(pos,pos+1024*1024).arrayBuffer());
      for (const byte of bytes) crc = (crc>>>8) ^ table[(crc^byte)&255];
    }
    const a = record(30,0x04034b50), b = record(46,0x02014b50);
    b.setUint16(4,20,true);
    b.setUint32(42,offset,true);
    for (const [r,i] of [[a,4],[b,6]]) {
      r.setUint16(i,20,true);
      r.setUint16(i+2,0x800,true);
      r.setUint16(i+8,33,true);
      r.setUint32(i+10,~crc,true);
      r.setUint32(i+14,file.size,true);
      r.setUint32(i+18,file.size,true);
      r.setUint16(i+22,name.length,true);
    }
    local.push(a.buffer,name,file);
    central.push(b.buffer,name);
    offset += 30 + name.length + file.size;
  }
  const end = record(22,0x06054b50);
  end.setUint16(8,files.length,true); end.setUint16(10,files.length,true);
  end.setUint32(12,directorySize,true); end.setUint32(16,offset,true);
  return new File([...local,...central,end.buffer],'workshop-files.zip',{type:'application/zip'});
}
