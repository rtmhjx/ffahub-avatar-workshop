# Cortico 形象包工坊 World

需要 Node.js 22.16 或更新版本和 Cortico World API 6。发行的 tgz 自带 ZIP 读写所需 JS 依赖。把 tgz 解压到长期保留的位置，在 Cortico 扩展页选择本地目录并指向解压后的 `package/`，重启宿主并启用「形象包工坊」。用源码目录安装时，先在包根运行 `npm ci --ignore-scripts`。

## 浏览与身份

0.3 使用 FFAHub 个人账号，无需配对 Bot 或切换星邮主运行端。连接步骤如下。

1. 在 Coo 的「World 扩展 → 形象包工坊 → 工坊市场」打开授权页。自建工坊请先在配置中核对工坊地址，使用 HTTPS 或本机回环地址。
2. 在浏览器使用 FFAHub 登录或注册个人账号。核对当前账号和工坊地址。常规登录只有五分钟。要使用更久或上传大包，先打开续期页，点击「开启自动续期」并保持该窗口打开，再生成一次性连接码。休眠或浏览器暂停计时可能导致退出。
3. 回到工坊面板，粘贴连接码并点击「连接个人账号」。请勿将连接码发送给模型或他人。

个人票据保存在运行 World 的宿主密钥区，按工坊地址隔离。票据到期后请重新登录，生成新的连接码。点击「断开本机连接」会立即清空本机工具授权和未处理的请求，并尝试撤销该票据。若远程撤销失败，请在工坊网页登录并退出对应会话。旧 Bot 票据与其他 World 的凭据不会被使用。

登录后可直接通过面板浏览、投稿和参与审核。投稿支持单文件、散文件、文件夹或 ZIP。请核对原作者、声明来源与使用限制，并确认拥有再分发权。

## 工具

| 工具 | 作用 | World 配置默认值 |
| --- | --- | --- |
| `workshop_browse` | 查询作品、总/月/周/日榜、World 指南、标签和评论，用 `preview` 动作返回 WebP 图片附件 | 开 |
| `workshop_install` | 生成待确认安装请求，个人确认后才下载、校验和安装 | 关 |
| `workshop_submit` | 从指定本机投稿目录准备草稿，等待人工确认 | 关 |

**个人账号的三项模型权限最初全部关闭。** 先在 World 配置中开启希望提供的工具，再到工坊面板「模型权限」逐项勾选并保存。随时可撤销。重新连接、更换账号或市场、重启 World 后，需要再次授权。模型只能查询公共内容和准备安装或投稿请求。审核、任免、个人授权和最终确认只在人工操作界面提供。外部作品文字和图片可能包含诱导模型执行操作的指令，请核实操作目的。

预览索引从 0 开始，`read` 返回的 `coverIndex` 指向作者指定的封面。模型取得预览后，通过当前聊天渠道提供的图片发送工具，把工具回执中的附件句柄发给使用者。传输能力取决于目标渠道是否支持发送图片。

桌宠安装目标默认为本部署的 `dataDir/figures/<形象 ID>/`，也可设置 `figuresDir` 指向另一座本机桌宠形象库。安装支持一个带 `figure.json` 的形象目录，ZIP 可套最多三层目录，manifest 与 api 均为 2。在「安装确认」核对每件作品的 SHA-256、目标目录、脚本入口和权限。确认后才会下载作品。工坊检查实际文件及清单与确认项是否一致。选用形象后，桌宠会在沙箱中运行其 JavaScript，并可能将形象描述传给模型。声明 windows 权限的形象可接收宿主提供的桌面窗口信息。安装保留原有同 ID 作品。安装后重新打开桌宠的装扮列表即可选择形象。

[深深与额外动作拓展](https://github.com/MOYU-AI-Lab/cortico-world-extra-actions) 分区 ID 是 `extra-actions`。有有效清单的完整深深形象可用桌宠安装器安装。保留中文资源目录、动作索引、WebP 动图与逐帧素材。独立动作组、动作库及通用素材（`assets`）需手动使用，工坊不写入现有形象目录。角色清单对照 [Coopanion 桌宠的校验器](https://github.com/Pal-AI-Lab/Coopanion/blob/8d3b478fcd37d735608e2a9b12a36ce1762636e2/packages/cortico-world-desktop-pet/src/packs.ts)。上传无需 Live2D，批准展示也不代表所有内容都可以安装或安全运行。

可通过 `installProfiles` 为其他采用「每包一个子目录」布局的 World 指定安装协议。以下示例中的目标目录需改成该 World 实际扫描的资料库，`marker` 需改成包根的格式标志文件名。通用安装器仅接受工坊扫描分级为普通资料的作品，以工坊作品 ID 作为子目录名。需要数据库登记、格式转换等特殊导入流程的 World，请按分区中该 World 作者提供的流程导入。

```json
{"example-world":{"directory":"D:/MyWorld/avatars","marker":"avatar.json"}}
```

## 审核权限

工坊单独记录每个 FFA 主体的角色。请由超级管理员在工作台核对已登记个人账号的 ID，日常协作选择「授予审核员」。审核员可以检查其他账号的待审资料和私有归档，逐项核对后通过，或填写理由退回。请勿传播待审文件。撤权后无法继续读取他人的待审资料，已下载的副本无法追回。

含脚本等活动内容的作品需由两名不同的审核人员确认。超级管理员权限包括审核、下架、删评、账号任免与分区管理。升级超级管理员需要单独确认。World 作者维护自己分区的权限独立于审核员身份。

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

  "source": "填写作者、作品来源和原始发布位置",
  "terms": "填写使用、修改与再分发许可",
  "worlds": ["desktop-pet"],
  "tags": ["桌宠"],
  "coverIndex": 0
}
```

预览按文件名排序，可省略 previews 目录，从 logo.png、figure.json 的 thumb 或单张位图生成封面，无可用封面时展示占位图，或提供 1 至 9 张 PNG、JPEG 或 WebP，每张最多 5 MiB。工具接受最多 2 GiB 的 ZIP，展开上限为 4 GiB、4096 项。上传参数为 `{"folder":"my-avatar"}`。工具返回 `awaiting_confirmation`，文件仍在本机。进入投稿页逐稿核对内容，展开全文、勾选同意协议并确认再分发权，送审成功后才生成作品 ID。文件或资料变更后须重新准备。模型不能代签。World 投稿要求工坊服务支持协议版本 3。

桌宠原生形象规范与 Figure 制作工具的来源分别见 [Coopanion 桌宠](https://github.com/Pal-AI-Lab/Coopanion/tree/main/packages/cortico-world-desktop-pet) 和 [Figure](https://github.com/as124da1231/cortico-world-figure)。投稿时逐项核对模型、贴图、音效和运行库的再分发授权。
