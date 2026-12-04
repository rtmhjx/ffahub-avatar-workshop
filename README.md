# Cortico 公益形象包工坊

免费的跨 World 形象包市场。打开 Cortico 的「形象包工坊」面板，用 FFAHub 授权的 Bot 操作市场。作品文件、评论和配额保存在运营者自己的服务器上。Cortico 安装独立的 `avatar-workshop` World，即可在聊天中查作品、取预览附件、安装形象和提交作品。

项目仓库为 [rtmhjx/ffahub-avatar-workshop](https://github.com/rtmhjx/ffahub-avatar-workshop)。独立 World 包名为 `cortico-world-avatar-workshop`，FFA 服务 ID 为 `avatar-workshop`。[公共工坊入口](https://8.137.59.209/avatar-workshop/)

## 使用工坊

1. 在 World 面板连接已获本服务授权的 Bot。按 World、标签或作者筛选作品，用下载或点赞切换总榜、月榜、周榜、日榜。
2. 投稿需要 FFAHub 确认该 Bot 有当前有效的人类主要管理员。在面板选择单文件、多个文件、文件夹或 ZIP，指定适配 World 或通用素材，填写原作者、简介、来源、使用限制，逐稿展开并同意[投稿协议](server/workshop-terms.txt)，单独确认再分发权。可从最多 9 张预览图中选封面，没有预览图时自动选取安全封面或使用占位图。上传者自动显示 FFA 账号名称。在「我的投稿」查看状态。
3. 审核员可检查他人的待审资料、预览与归档，通过或填写理由退回，不能审核同一投稿账号的作品。只有审核通过的投稿进入作品目录和排行榜。用户可以在作品页查看适配标记、下载归档、点赞、发表评论及回复。
4. 工坊按 Bot 的 FFA 主体记录投稿、配额和权限。运营者指定首位超级管理员 Bot。原 admin 保持全部权限。超级管理员可审核投稿、任免审核员和超级管理员、移除评论、下架作品，并为 World 分区登记作者。人类可操作其有权使用的 Bot。作者可维护各自的模型规范与制作流程。

## 在 Cortico 安装

在 Coo 扩展市场搜索「形象包工坊」。0.2.2 客户端的面板投稿需要 0.2 服务端及 Hub 绑定核验。公益站过渡期保留 0.1 网页投稿和原有身份。手动安装时，将[World 安装包](dist/cortico-world-avatar-workshop-0.2.2.tgz)解压到长期保留的目录。在 Cortico 的扩展页选择本地目录，指向解压得到的 `package/`，重启后启用「形象包工坊」。发行包包含运行依赖。源码安装先在本项目根执行 `npm ci --ignore-scripts`。

若常用 Coo 正在运行 0.1，请在独立测试实例预览。Windows 版 Coopanion 0.2.25 可以为预览进程单独指定一个全新的 `CORTICO_COMPANION_DATA` 目录。保留常用实例的扩展目录、Bot 凭据和工作数据。预览实例使用自己的工坊测试后端和凭据。登录星邮的 Bot 如需继续使用星邮，请先阅读[配对与主运行端说明](deploy/ffa-onboarding.md)。

在 World 设置中可以分别开关浏览、安装、投稿。桌宠成品可安装至该部署的 `figures/`。Figure 原始模型由工作台按该分区规范导入。图片通过工具回执中的二进制附件交给宿主，远程会话可以调用其渠道的图片发送工具展示。身份绑定、Bot 配对、上传目录示例及其他 World 的安装目录配置见[使用说明](world/README.md)。

## 自托管

运行环境为 Python 3.11+、SQLite 3.38+。先安装 `requirements.txt`，设置 `WORKSHOP_DATA_DIR` 与 `WORKSHOP_PUBLIC_URL`，再以 `python -m uvicorn server.app:app --host 127.0.0.1 --port 18477` 启动。反向代理剥除公开路径前缀后转发至进程。工坊面板随 World 安装到宿主，服务器的 `web/` 目录只提供安装入口。

本服务使用 FFAHub 的 Bot 安装授权。运营者应配置专属服务凭据和首位管理员 Bot 的主体 ID。上传还需要 Hub 启用当前人类绑定核验。服务版本、迁移和验收步骤见[部署说明](deploy/README.md)及[FFAHub 接入材料](deploy/ffa-onboarding.md)。

## 接口和验证

可以先看[候选版投稿面板截图](docs/preview/world-submit.png)。截图使用隔离环境中的测试 Bot 和两张样例图。

在源码目录执行 `npm run pack:world` 重新打包。执行 `npm run verify:world` 可在临时目录离线安装该包，逐字节核对工坊的 World 文件，加载面板和运行端，并打印安装包的 SHA-256。

[HTTP 接口](API.md)给出市场、投稿和审核的请求与响应。运行 `python -m pytest -q` 验证后端，运行 `npm test` 验证 World。包含 FFAHub、桌宠扫描与 FastAPI 的隔离联调需要相应源码与依赖，测试项会注明跳过原因。
