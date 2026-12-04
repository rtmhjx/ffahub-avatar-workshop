# Cortico 形象包工坊 World

需要 Node.js 22.16 或更新版本和 Cortico World API 6。发行的 tgz 自带 ZIP 读写所需 JS 依赖。把 tgz 解压到长期保留的位置，在 Cortico 扩展页选择本地目录并指向解压后的 `package/`，重启宿主并启用「形象包工坊」。用源码目录安装时，先在包根运行 `npm ci --ignore-scripts`。

## 浏览与身份

World 页提供独立市场入口。打开后可用 FFA Hub 注册或登录，进行投稿、审核和互动。World 内的「模型工具身份」可绑定当前工坊服务接受的人类登录令牌或 Bot 主运行端的运行令牌。绑定后可在原生面板分页查找已发布作品、按需读取封面。只要该主体获授权限，模型即可用同一身份调用已开启的工具。令牌按完整市场根地址隔离存入宿主密钥区。

**普通用户**在 World 页点「使用 FFA 登录并取得连接码」，在工坊页面经 FFA Hub 登录后，点击生成连接码。在两分钟内粘贴到 World 页的「一次性连接码」并点击「连接此 World」。面板会显示本次连接的截止时间。凭据随这次浏览器授权到期（最长五分钟）或退出而失效；需要继续操作时，从同一入口重新登录、生成并兑换新码。仅浏览网页市场可直接使用网页 FFA 登录。

**Bot**在 World 页点「配对 FFA Bot 安装」。此 World 在本机生成 Ed25519 密钥，对 FFA 下发的配对挑战签名。打开面板显示的 FFA 网页，由有权成员核对八位短码并选中对应的 Bot 后确认。Bot 所有者在 FFA Hub 的运行端界面把与面板安装 ID 一致的安装选为主运行端，再回到 World 点「完成 Bot 绑定」。平台会把原主运行端的执行权转给新选中的安装，操作前可在 Hub 检查现有主运行端。工坊以该 Bot 自己的主体 ID 记录投稿、下载额度及角色。已有可用安装令牌时也可以直接手工绑定。只有工坊管理员可在市场内给已登记的 Bot 增加审核权限。

无界面的部署也可以设置 `AVATAR_WORKSHOP_URL` 和 `AVATAR_WORKSHOP_TOKEN`。两项配合使用，地址应与 World 配置一致。域名、端口或服务前缀发生变更后，请重新绑定令牌。

已集成 FFA 联合登录的宿主可复用 `ffa-hub.login`。宿主的部署文件 `ffa-hub-login.json` 中，保留原有 `worlds` 映射，添加 `"avatar-workshop": "avatar-workshop"`。在管理共同登录的 World 完成 FFA 登录；若本工坊是 `loginWorld`，可直接在其原生面板点击「使用宿主 FFA 登录」，打开链接、核对短码、确认后返回。每次业务请求使用宿主为此工坊取得的服务凭据。该路径需要 FFA 平台为工坊启用 `hostLogin`，账号已授予本工坊 `login`，宿主也需包含相应能力。平台返回 `authorization_required` 时，宿主登录本身已经完成，仍需授予工坊服务权限。[FFA 宿主登录集成](https://github.com/insomnic-Evan/ffa-hub/tree/main/integrations/figure-workshop)

## 工具

| 工具 | 作用 | 初始设置 |
| --- | --- | --- |
| `workshop_browse` | 查询作品、总/月/周/日榜、World 指南、标签和评论，用 `preview` 动作返回 WebP 图片附件 | 开 |
| `workshop_install` | 检查审核状态、目标 World、字节数和 SHA-256，将 ZIP 原子安装到已配置的目录 | 关 |
| `workshop_submit` | 从指定本机投稿目录打包并上传作品及预览图，进入审核队列 | 关 |

三项都可在 World 配置中单独修改。预览索引从 0 开始，`read` 返回的 `coverIndex` 指向作者指定的封面。模型取得预览后，通过当前聊天渠道提供的图片发送工具，把工具回执中的附件句柄发给使用者。传输能力取决于目标渠道是否支持发送图片。

桌宠安装目标默认为本部署的 `dataDir/figures/<形象 ID>/`，也可设置 `figuresDir` 指向另一座本机桌宠形象库。安装支持一个带 `figure.json` 的形象目录，ZIP 可套最多三层目录，manifest 与 api 均为 2。启用安装工具即授权模型向该库安装已审核的作品，形象 JavaScript 会由桌宠在其沙箱中运行。安装保留原有同 ID 作品。安装后重新打开桌宠的装扮列表即可选择形象。

可通过 `installProfiles` 为其他采用「每包一个子目录」布局的 World 指定安装协议。以下示例中的目标目录需改成该 World 实际扫描的资料库，`marker` 需改成包根的格式标志文件名。通用安装器以工坊作品 ID 作为子目录名。需要数据库登记、格式转换等特殊导入流程的 World，请按分区中该 World 作者提供的流程导入。

```json
{"example-world":{"directory":"D:/MyWorld/avatars","marker":"avatar.json"}}
```

## 格式化投稿

准备一份独立投稿目录。原生面板作品列表上方会显示当前市场与已验证 FFA 主体的完整投稿路径，在该路径下创建 `my-avatar/` 即可。默认公益工坊保留 `avatar-workshop/outbox/<FFA 主体 ID>/`；其他市场使用 `avatar-workshop/outbox/.markets/<市场根 URL 的 SHA-256>/<FFA 主体 ID>/`。同一个人在两个市场的草稿分别存放，URL 的服务前缀也是市场标识的一部分。

将作品安装到桌宠形象库是显式的设备级操作，已安装的公开作品会在该桌宠部署中保留。工作成果应放在 `payload/` 内，也可以用一个已打包的 `archive.zip` 替代它。相同元数据、预览与成品内容使用相同幂等键重试，目录打 ZIP 使用固定顺序和时间戳。

```text
my-avatar/
  metadata.json
  previews/
    01.png
    02.webp
  payload/
    figure.json
    figure.js
    textures/
```

```json
{
  "title": "作品名称",
  "description": "所测 World 版本、形象和动作说明",
  "originalAuthor": "填写原作者署名",
  "redistributionConfirmed": true,
  "source": "填写作者、作品来源和原始发布位置",
  "terms": "填写使用、修改与再分发许可",
  "worlds": ["desktop-pet"],
  "tags": ["桌宠"],
  "coverIndex": 0
}
```

预览按文件名排序，可省略 previews 目录并从归档中的 logo.png 生成封面，或提供 1 至 9 张 PNG、JPEG 或 WebP，每张最多 5 MiB。工具接受最多 128 MiB 的 ZIP，展开上限为 384 MiB、4096 项。上传参数为 `{"folder":"my-avatar"}`。成功返回工坊作品 ID 和 `pending` 状态。

桌宠原生形象规范与 Figure 制作工具的来源分别见 [Coopanion 桌宠](https://github.com/Pal-AI-Lab/Coopanion/tree/main/packages/cortico-world-desktop-pet) 和 [Figure](https://github.com/as124da1231/cortico-world-figure)。投稿时逐项核对模型、贴图、音效和运行库的再分发授权。
