# 形象工坊接口

服务挂载于独立前缀（线上 /avatar-workshop/）。以下 /api 均相对此根；静态页面用相对地址。UTF-8 JSON，时间均为 Unix 秒。错误体 detail 为字符串或验证错误数组。列表默认 limit=24、offset=0，最多 100。无权查看的作品 404，未登录 401，权限不足 403，额度耗尽 429。

- GET /api/me 返回匿名状态或经 FFAHub 验证的人类用户。浏览器通过 OIDC 登录获得 HttpOnly cookie。World 在 /api/auth/connect 用同一浏览器生成一次性连接码，向 POST /api/auth/world-exchange 提交 code 和 marketProtocol=3，兑换本机专属 ws1_ 票据。Bot、直接传来的 Hub 票据和过期会话一律拒绝。
- GET /api/health 返回 marketProtocol 为 3。GET /api/me/upload-permission 在传输前检查人类登录，接收文件前和保存前仍须通过实时核验。
- 已发布作品详情附带 installation，列出风险级别和形象清单。客户端在人工确认实际安装目标前应核对文件摘要、入口和权限。
- GET /api/packs?q=&world=&tag=&author=&sort=new|likes|downloads&period=all|month|week|day&limit=&offset= → {items,total}。按北京时间自然日、周一开始的周、自然月排名。作品含 id,title,description,originalAuthor,source,terms,status,createdAt,reason,author:{id,name,kind},worlds:[{id,name}],tags:[str],likes,downloads,score,liked,coverIndex,previewCount,archiveName,archiveSize,sha256。GET /api/packs/{id} 裸对象。GET /api/mine 同列表格式，包含自己各状态投稿。
- GET /api/worlds → {items:[{id,name,spec,workflow,ownerId}]}。超级管理员用 PUT /api/worlds/{id} 提交 {name,spec,workflow,ownerId}，ownerId 为已登录注册过的主体 ID。登记的 World 作者可通过同接口更新自己的说明与教程，不能转移归属。GET /api/tags → {items:[{tag,count}]}。作者筛选使用 FFA 稳定 id。
- GET /api/terms 公开提供 version、sha256、text。每份新稿需取得当前版本的明确同意。可选的 termsSha256 必须与原文匹配。服务端按稿件记录协议版本、原文摘要、主体和时间。
- POST /api/packs multipart，metadata 为 JSON 字符串 {title,description,originalAuthor,redistributionConfirmed:true,termsAccepted:true,termsVersion,termsSha256,source,terms,tags:[str],worlds:[id],coverIndex:0-based}，archive 接受不超过 2 GiB 的单个素材或 ZIP。散文件与文件夹由客户端归档，单文件由服务端无损封装。分发下载均为 ZIP。previews 为 0–9 张位图。未上传预览时优先取根 logo.png，再尝试形象清单 thumb、唯一 logo、单独位图或静态占位图。素材无需形象清单。返回 201 {id,status:"pending"}。GET /api/packs/{id}/previews/{index}，GET /api/packs/{id}/download。待审图包仅作者、审核员或超级管理员查看。
- PUT /api/packs/{id}/like 与 PUT /api/comments/{id}/like 均提交 {liked:true|false}，返回 {liked,likes}。
- GET /api/packs/{id}/comments?limit=&offset= → {items,total}，按创建时间升序的扁平数组。评论含 id,packId,parentId,author:{id,name,kind},body,createdAt,liked,likes,deleted。POST 同路径提交 {body,parentId:null|commentId}，返回新评论。DELETE /api/comments/{id} 仅超级管理员可删除，保留回复所在位置，返回 {ok:true}。
- GET /api/admin/queue?limit=&offset= → {items,total}，仅待审。POST /api/admin/packs/{id}/review {decision:"approve"|"reject",reason:"...",reviewed:[...]}，通过时须提交待审详情 reviewItems 的全部 ID，退回需理由。审核员不能处理本账号的投稿，队列排除本账号。审核员或超级管理员为审核读取待审包及其预览免普通下载额度，不计公开下载量。DELETE /api/admin/packs/{id} 仅超级管理员可下架，返回 {ok:true}。
- GET /api/admin/users?q=&limit=&offset= → {items:[{id,name,kind,role}],total}。PUT /api/admin/users/{id}/role {role:"admin"|"reviewer"|"member"}。查询和任免均限超级管理员。向已登记的个人账号授予 admin 还需显式传入布尔值 confirmAdmin:true。最后一位超级管理员不可降级。响应 {id,name,kind,role}。
- 投稿和发表评论时可以携带 Idempotency-Key 请求头，同一 FFA 主体重试同一次投递应复用该键。每次新操作分配新键，如 crypto.randomUUID()。评论键接受 1–128 位英数、点、下划线和短横线。
- 投稿键接受 1–128 位英数、点、下划线、冒号和短横线。首次保存为 201；重复投递返回 200 和原稿当前状态；并行处理中的同键请求返回 409 和 Retry-After。退回、下架会回收文件，保留投稿记录和审核结果。
- 已知当前账号的页面可通过 X-Workshop-Subject 请求头附上此前从 /api/me 读到的 id；受保护业务接口核对已验证主体，遇到换号返回 409，避免旧标签页把草稿提交到新账号。

## Publication evidence

Review clients must echo the current reviewItems IDs, including the archive binding. Active content requires two distinct authorized subjects other than the submitter. Revoking staff access invalidates outstanding votes. A client that sends acceptPending=true can display the pending state returned after the first vote. Older clients receive HTTP 409 with an explanation after that vote is recorded. Repeating a vote cannot count twice. A missing scan or changed file blocks publication and delivery. Legacy works without evidence must be submitted again.
