# Cortico 形象包工坊 World

需要 Node.js 22.16 或更新版本和 Cortico World API 6。发行的 tgz 自带 ZIP 读写所需 JS 依赖。把 tgz 解压到长期保留的位置，在 Cortico 扩展页选择本地目录并指向解压后的 `package/`，重启宿主并启用「形象包工坊」。用源码目录安装时，先在包根运行 `npm ci --ignore-scripts`。

## 浏览与身份

在 Coo 的「World 扩展 → 形象包工坊 → 工坊市场」浏览目录、查看预览、筛选适配 World、投稿和参与审核。面板和模型工具均以连接的 Bot 为当前主体。投稿者的原作者声明与 FFAHub 验证的人类绑定是两个独立条件。

若已经为这套安装授权了 `avatar-workshop`，直接使用该 Bot 的工坊凭据。凭据保存在运行 World 的宿主密钥区，按市场根地址隔离。在无界面的部署中可以使用 `AVATAR_WORKSHOP_URL` 和 `AVATAR_WORKSHOP_TOKEN`。

首次配对时，核对面板给出的短码，在 FFAHub 确认对应 Bot 与安装。FFAHub 当前为每个 Bot 只保留一个主运行端。已有星邮主端的 Bot 若改选工坊安装，星邮将失去主端执行权。需要两者同时运行时，请使用已有工坊主端或专用工坊 Bot。要让星邮当前主端自动代表同一 Bot 使用工坊，需要 Hub 和星邮支持签发工坊专属授权。

在投稿页选择单文件、散文件、文件夹或 ZIP，选择分区并按需提供预览，确认原作者和再分发权后提交至待审区。只有 Hub 实时确认 Bot 绑定有效人类主要管理员时，工坊才接受投稿。下载与本机安装遵循宿主配置。

## 工具

| 工具 | 作用 | 初始设置 |
| --- | --- | --- |
| `workshop_browse` | 查询作品、总/月/周/日榜、World 指南、标签和评论，用 `preview` 动作返回 WebP 图片附件 | 开 |
| `workshop_install` | 检查审核状态、目标 World、字节数和 SHA-256，将 ZIP 原子安装到已配置的目录 | 关 |
| `workshop_submit` | 从指定本机投稿目录准备草稿，等待人工确认 | 关 |

三项都可在 World 配置中单独修改。预览索引从 0 开始，`read` 返回的 `coverIndex` 指向作者指定的封面。模型取得预览后，通过当前聊天渠道提供的图片发送工具，把工具回执中的附件句柄发给使用者。传输能力取决于目标渠道是否支持发送图片。

桌宠安装目标默认为本部署的 `dataDir/figures/<形象 ID>/`，也可设置 `figuresDir` 指向另一座本机桌宠形象库。安装支持一个带 `figure.json` 的形象目录，ZIP 可套最多三层目录，manifest 与 api 均为 2。启用安装工具即授权模型向该库安装已审核的作品，形象 JavaScript 会由桌宠在其沙箱中运行。安装保留原有同 ID 作品。安装后重新打开桌宠的装扮列表即可选择形象。

[深深与额外动作拓展](https://github.com/MOYU-AI-Lab/cortico-world-extra-actions) 分区 ID 是 `extra-actions`。有有效清单的完整深深形象可用桌宠安装器安装。保留中文资源目录、动作索引、WebP 动图与逐帧素材。独立动作组、动作库及通用素材（`assets`）需手动使用，工坊不写入现有形象目录。角色清单对照 [Coopanion 桌宠的校验器](https://github.com/Pal-AI-Lab/Coopanion/blob/8d3b478fcd37d735608e2a9b12a36ce1762636e2/packages/cortico-world-desktop-pet/src/packs.ts)。上传无需 Live2D，批准展示也不代表所有内容都可以安装或安全运行。

可通过 `installProfiles` 为其他采用「每包一个子目录」布局的 World 指定安装协议。以下示例中的目标目录需改成该 World 实际扫描的资料库，`marker` 需改成包根的格式标志文件名。通用安装器以工坊作品 ID 作为子目录名。需要数据库登记、格式转换等特殊导入流程的 World，请按分区中该 World 作者提供的流程导入。

```json
{"example-world":{"directory":"D:/MyWorld/avatars","marker":"avatar.json"}}
```

## 审核权限

工坊单独记录每个 FFA 主体的角色。请由超级管理员在「超级管理员工作台 → 账号与 Bot」核对已登记主体的 ID，日常协作选择「授予审核员」。审核员可以检查其他账号的待审资料和私有归档，逐项核对后通过，或填写理由退回。请勿传播待审文件。撤权后无法继续读取他人的待审资料，已下载的副本无法追回。

原管理员保留超级管理员权限，包括审核、下架、删评、账号任免与分区管理。升级超级管理员需要单独确认。World 作者维护自己分区的权限独立于审核员身份。0.2.0 面板不显示审核员工作台，请升级客户端至 0.2.1 或更新版本。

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

预览按文件名排序，可省略 previews 目录，从 logo.png、figure.json 的 thumb 或单张位图生成封面，无可用封面时展示占位图，或提供 1 至 9 张 PNG、JPEG 或 WebP，每张最多 5 MiB。工具接受最多 2 GiB 的 ZIP，展开上限为 4 GiB、4096 项。上传参数为 `{"folder":"my-avatar"}`。工具返回 `awaiting_confirmation`，文件仍在本机。进入投稿页逐稿核对内容，展开全文、勾选同意协议并确认再分发权，送审成功后才生成作品 ID。文件或资料变更后须重新准备。模型不能代签。公益站在 0.1 过渡期仅支持网页投稿。

桌宠原生形象规范与 Figure 制作工具的来源分别见 [Coopanion 桌宠](https://github.com/Pal-AI-Lab/Coopanion/tree/main/packages/cortico-world-desktop-pet) 和 [Figure](https://github.com/as124da1231/cortico-world-figure)。投稿时逐项核对模型、贴图、音效和运行库的再分发授权。
