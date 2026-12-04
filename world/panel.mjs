export default { panels: { market: { async mount(ctx) {
  let state;
  try { state = await ctx.invoke('marketUrl'); }
  catch { ctx.root.append(ctx.ui.msgline('请在 World 配置中填写并保存工坊市场地址。')); return; }
  const {url,bound} = state;
  const link = document.createElement('a');
  link.href = url;
  link.target = '_blank';
  link.rel = 'noreferrer noopener';
  link.textContent = '打开工坊 · FFA Hub 登录';
  const open = ctx.ui.sheet({title:'形象包市场',description:'使用浏览器中的 FFA Hub 身份浏览、投稿或审核。'});
  open.body.append(link);
  const list = ctx.ui.sheet({title:'已发布作品'});
  const query = ctx.ui.input({type:'search',placeholder:'搜索名称、作者或标签'});
  query.setAttribute('aria-label','搜索作品');
  const submit = document.createElement('button');
  submit.textContent = '搜索';
  const items = document.createElement('div');
  const viewer = document.createElement('small');
  const more = document.createElement('button');
  more.textContent = '加载更多';
  let offset = 0, term = '', revision = 0, listScope='';
  const urls = new Set();
  function releaseImages() { for (const u of urls) URL.revokeObjectURL(u); urls.clear(); }
  ctx.signal.addEventListener('abort',releaseImages,{once:true});
  async function load(reset) {
    if (reset) { revision++;offset=0;term=query.value.trim();items.replaceChildren();viewer.textContent='';releaseImages(); }
    const active = revision;
    more.hidden=true;
    try {
      const scope=await ctx.invoke('scopeId');
      if (!reset && scope!==listScope) return load(true);
      const page = await ctx.invoke('catalog',[term,offset]);
      if (await ctx.invoke('scopeId')!==scope) return;
      if (revision !== active || ctx.signal.aborted) return;
      listScope=scope;
      viewer.textContent='当前 FFA 主体 · '+page.viewerId+(page.outbox ? '　投稿目录 · '+page.outbox : '');
      for (const pack of page.items) {
        const row = document.createElement('article');
        const name = document.createElement('strong');
        name.textContent = pack.title;
        const info = document.createElement('p');
        info.textContent = ['上传者：'+pack.author.name,'原作者：'+(pack.originalAuthor||'未登记'),'简介：'+(pack.description||'未登记'),...pack.worlds.map(w => w.name),...pack.tags].join(' · ');
        const preview = document.createElement('button');
        preview.textContent = '查看封面';
        preview.onclick = async () => {
          preview.disabled=true;
          try {
            const blob=await ctx.invokeBinary('cover',[pack.id]);
            if (await ctx.invoke('scopeId')!==scope) {if (revision===active) await load(true);return;}
            if (revision !== active || ctx.signal.aborted) return;
            const src=URL.createObjectURL(blob);urls.add(src);
            const img=document.createElement('img');img.src=src;img.alt=pack.title;img.width=200;
            preview.replaceWith(img);
          } catch {preview.disabled=false;preview.textContent='重新读取封面';}
        };
        row.append(name,info,preview);items.append(row);
      }
      offset+=page.items.length;
      more.hidden=offset>=page.total;
      if (!page.total) items.textContent='暂无符合条件的已发布作品。';
    } catch {if (revision===active) items.textContent='读取失败，请检查市场连接和已绑定的令牌。';}
  }
  submit.onclick=() => load(true);
  query.onkeydown=e => {if (e.key==='Enter') load(true);};
  more.onclick=() => load(false);
  more.hidden=true;
  list.body.append(viewer,query,submit,items,more);
  const binding = ctx.ui.sheet({title:'模型工具身份',description:'使用浏览器连接码、宿主身份或 Bot 服务令牌绑定当前工坊。'});
  const input = document.createElement('input');
  input.type = 'password'; input.autocomplete = 'off'; input.placeholder = 'FFA 服务令牌';
  input.setAttribute('aria-label','FFA 服务令牌');
  const button = document.createElement('button');
  button.type = 'button'; button.textContent = '验证并绑定';
  const status = ctx.ui.msgline(bound ? '已绑定服务令牌' : '尚未绑定服务令牌');
  const issue=document.createElement('a');
  issue.href=new URL('api/auth/connect',url).href;issue.target='_blank';issue.rel='noreferrer noopener';
  issue.textContent='使用 FFA 登录并取得连接码';
  const code=ctx.ui.input({type:'password',placeholder:'一次性连接码'});
  code.autocomplete='off';code.setAttribute('aria-label','一次性连接码');
  const exchange=document.createElement('button');exchange.textContent='连接此 World';
  exchange.onclick=async () => {
    exchange.disabled=true;
    try {
      const result=await ctx.invoke('exchangeCode',[url,code.value.trim()]);
      status.textContent='工坊身份已连接，有效至 '+new Date(result.expiresAt*1000).toLocaleTimeString()+'。到期后可重新取码。';
      await load(true);
    } catch {status.textContent='连接码无效、已到期或已使用，请重新取码。';}
    finally {code.value='';exchange.disabled=false;}
  };
  binding.body.append(issue,code,exchange);
  if (state.botPairing) {
    const pair=document.createElement('button');pair.textContent='配对 FFA Bot 安装';
    const flowBox=document.createElement('div');
    pair.onclick=async () => {
      pair.disabled=true;
      try {
        const flow=await ctx.invoke('botBegin');
        const verify=document.createElement('a');verify.href=flow.url;verify.target='_blank';verify.rel='noreferrer noopener';
        verify.textContent='在 FFA Hub 选择 Bot 并确认短码 ' + flow.code;
        const complete=document.createElement('button');complete.textContent='完成 Bot 绑定';
        complete.onclick=async () => {
          try {await ctx.invoke('botComplete');status.textContent='已绑定本工坊的主 Bot 安装';flowBox.replaceChildren();await load(true);}
          catch {status.textContent='请确认配对并在 FFA Hub 将此安装设为主运行端。配对过期后可重新发起。';}
        };
        flowBox.replaceChildren(verify,complete);
        status.textContent='安装 ID '+flow.installationId+'。主运行端由 Bot 所有者在 FFA Hub 中选择。';
      } catch {status.textContent='配对暂不可用，请确认 FFA 已开通本工坊并且 Hub 可访问。';}
      finally {pair.disabled=false;}
    };
    binding.body.append(pair,flowBox);
  }
  if (state.hostLogin) {
    const select=document.createElement('button');select.textContent='使用已登录的宿主身份';
    select.onclick=async () => {
      try {await ctx.invoke('hostSelect');status.textContent='正在使用宿主 FFA 身份';await load(true);}
      catch {status.textContent='请先完成宿主登录，并授予本工坊服务权限。';}
    };
    binding.body.append(select);
  }
  if (state.interactive) {
    const start = document.createElement('button');
    start.textContent='使用宿主 FFA 登录';
    start.onclick = async () => {
      try {
        const flow = await ctx.invoke('hostBegin');
        const authorize = document.createElement('a');
        authorize.href=flow.url; authorize.target='_blank'; authorize.rel='noreferrer noopener';
        authorize.textContent='前往 FFA Hub，核对短码 ' + flow.code;
        const complete=document.createElement('button');
        complete.textContent='已确认，连接工坊';
        complete.onclick=async () => {
          try {await ctx.invoke('hostComplete');status.textContent='宿主已获服务授权';await load(true);}
          catch {status.textContent='请在 FFA Hub 确认登录，并检查账号是否有本工坊服务授权。';}
        };
        start.replaceWith(authorize,complete);
      } catch {status.textContent='无法发起宿主登录，请检查 FFA Hub 或使用手工绑定。';}
    };
    binding.body.append(start);
  } else if (state.hostLogin && !bound) status.textContent='尝试复用宿主 FFA 身份；可在管理共同登录的 World 切换账号。';
  button.addEventListener('click',async () => {
    button.disabled = true;
    try {
      await ctx.invoke('bindToken',[url,input.value.trim()]);
      status.textContent = '已绑定服务令牌';
      await load(true);
    } catch { status.textContent = '绑定失败。请检查令牌是否属于该工坊服务，以及网络是否可用。'; }
    finally {input.value='';button.disabled=false;}
  },{signal:ctx.signal});
  binding.body.append(input,button,status);
  ctx.root.append(open.el,list.el,binding.el);
  if (bound || state.hostLogin) await load(true);
  else items.textContent='绑定模型工具身份后，可在此查看市场作品。';
} } } };
