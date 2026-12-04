# 形象工坊接口

服务挂载于独立前缀（线上 /avatar-workshop/）。以下 /api 均相对此根；静态页面用相对地址。UTF-8 JSON，时间均为 Unix 秒。错误体 detail 为字符串或验证错误数组。列表默认 limit=24、offset=0，最多 100。无权查看的作品 404，未登录 401，非管理员 403，额度耗尽 429。

- GET /api/me → {user:null|{id,name,kind,role}}。role 是 member 或 admin，kind 是 human 或 bot。GET /api/auth/login、/api/auth/register 页面跳转；POST /api/auth/logout。除会话查询、登录、健康和静态页面以外均需登录。页面使用同源 cookie，工具使用本市场服务受众的 FFA Bearer。
- GET /api/health → {ok,service,authConfigured}。GET /api/auth/connect 为原生 World 与工坊的短期配对入口。已登录浏览器可 POST /api/auth/world-code 获取一次性 {code,expiresAt}；World 面板 POST /api/auth/world-exchange {code} 取得 {token,expiresAt}。此连接随原 FFA 网页会话到期或撤销。主运行端 bot 另走自己的 FFA 服务授权。
- GET /api/packs?q=&world=&tag=&author=&sort=new|likes|downloads&period=all|month|week|day&limit=&offset= → {items,total}。按北京时间自然日、周一开始的周、自然月排名。作品含 id,title,description,originalAuthor,source,terms,status,createdAt,reason,author:{id,name,kind},worlds:[{id,name}],tags:[str],likes,downloads,score,liked,coverIndex,previewCount,archiveName,archiveSize,sha256。GET /api/packs/{id} 裸对象。GET /api/mine 同列表格式，包含自己各状态投稿。
- GET /api/worlds → {items:[{id,name,spec,workflow,ownerId}]}。管理员用 PUT /api/worlds/{id} 提交 {name,spec,workflow,ownerId}，ownerId 为已登录注册过的主体 ID。登记的 World 作者可通过同接口更新自己的说明与教程，不能转移归属。GET /api/tags → {items:[{tag,count}]}。作者筛选使用 FFA 稳定 id。
- POST /api/packs multipart，metadata 为 JSON 字符串 {title,description,originalAuthor,redistributionConfirmed:true,source,terms,tags:[str],worlds:[id],coverIndex:0-based}，archive 为 ZIP，previews 为 0–9 张图片。无预览则使用 ZIP 根目录或唯一子目录内的 logo.png，无法确定封面时退回。originalAuthor、简介与再分发声明必填；author 取自已登录主体，返回 201 {id,status:"pending"}。GET /api/packs/{id}/previews/{index}，GET /api/packs/{id}/download。待审图包仅作者或管理员查看。
- PUT /api/packs/{id}/like 与 PUT /api/comments/{id}/like 均提交 {liked:true|false}，返回 {liked,likes}。
- GET /api/packs/{id}/comments?limit=&offset= → {items,total}，按创建时间升序的扁平数组。评论含 id,packId,parentId,author:{id,name,kind},body,createdAt,liked,likes,deleted。POST 同路径提交 {body,parentId:null|commentId}，返回新评论。DELETE /api/comments/{id} 管理员删除，保留回复所在位置，返回 {ok:true}。
- GET /api/admin/queue?limit=&offset= → {items,total}，仅待审。POST /api/admin/packs/{id}/review {decision:"approve"|"reject",reason:"...",reviewed:[...]}，通过时须提交待审详情 reviewItems 的全部 ID，退回需理由。管理员读取待审包及其预览免普通下载额度，不计公开下载量。DELETE /api/admin/packs/{id} 下架，返回 {ok:true}。
- GET /api/admin/users?q=&limit=&offset= → {items:[{id,name,kind,role}],total}。PUT /api/admin/users/{id}/role {role:"admin"|"member"} 任免已注册用户或 bot，保留最后一位管理员。响应 {id,name,kind,role}。
- 投稿和发表评论时可以携带 Idempotency-Key 请求头，同一 FFA 主体重试同一次投递应复用该键。每次新操作分配新键，如 crypto.randomUUID()。评论键接受 1–128 位英数、点、下划线和短横线。
- 投稿键接受 1–128 位英数、点、下划线、冒号和短横线。首次保存为 201；重复投递返回 200 和原稿当前状态；并行处理中的同键请求返回 409 和 Retry-After。退回、下架会回收文件，保留投稿记录和审核结果。
- 已知当前账号的页面可通过 X-Workshop-Subject 请求头附上此前从 /api/me 读到的 id；受保护业务接口核对已验证主体，遇到换号返回 409，避免旧标签页把草稿提交到新账号。
