# Cortico 公益形象包工坊

免费的跨 World 形象包市场。打开 Cortico 的「形象包工坊」面板，用 FFAHub 人类账号登录。作品文件、评论和配额保存在运营者自己的服务器上。Cortico 安装独立的 `avatar-workshop` World，即可在聊天中查作品、取预览附件、安装形象和提交作品。

项目仓库为 [rtmhjx/ffahub-avatar-workshop](https://github.com/rtmhjx/ffahub-avatar-workshop)。独立 World 包名为 `cortico-world-avatar-workshop`，FFA 服务 ID 为 `avatar-workshop`。[公共工坊入口](https://8.137.59.209/avatar-workshop/)

## 使用工坊

1. 在 World 面板连接个人账号。按 World、标签或作者筛选作品，用下载或点赞切换总榜、月榜、周榜、日榜。
2. 投稿由登录的个人账号确认。在面板选择单文件、多个文件、文件夹或 ZIP，指定适配 World 或通用素材，填写原作者、简介、来源、使用限制，逐稿展开并同意[投稿协议](server/workshop-terms.txt)，单独确认再分发权。可从最多 9 张预览图中选封面，没有预览图时自动选取安全封面或使用占位图。上传者自动显示 FFA 账号名称。在「我的投稿」查看状态。
3. 审核员可检查他人的待审资料、预览与归档，通过或填写理由退回，不能审核同一投稿账号的作品。只有审核通过的投稿进入作品目录和排行榜。用户可以在作品页查看适配标记、下载归档、点赞、发表评论及回复。
4. 运营者指定首位人类超级管理员。超级管理员可以任免审核员、维护分区和下架违规内容。普通审核员仅能审核他人的投稿。脚本或活动内容必须由两个不同的非投稿账号通过。原包和预览的 SHA-256 与审核记录绑定。

## 在 Cortico 安装

在扩展市场搜索「形象包工坊」或手动安装 [0.3.0](dist/cortico-world-avatar-workshop-0.3.0.tgz)。0.2 的 Bot 票据不能登录新版。用户在工坊网页通过 FFAHub 授权，回面板输入一次性码。常规登录有效五分钟。大包传输前先打开续期页，点击「开启自动续期」，保持窗口打开，再生成 World 连接码。

每个模型工具都需手动授权。浏览工具可以回传预览附件。安装需本人确认目标、入口、权限和文件摘要。投稿工具只能准备草稿，必须由本人核对并逐稿同意协议。模型不能审核或任免。详见 [World 使用说明](world/README.md)。

## 自托管

服务使用 Linux、Python 3.11+、SQLite 3.38+ 和独立的 FFAHub OIDC 客户端。上传必须通过三个 Linux 隔离进程完成文件检查、离线病毒扫描和预览处理。系统依赖请见 [部署说明](deploy/README.md) 和 [FFAHub 接入](deploy/ffa-onboarding.md)。

## 接口和验证

在源码目录执行 `npm run pack:world` 重新打包。执行 `npm run verify:world` 可在临时目录离线安装该包，逐字节核对工坊的 World 文件，加载面板和运行端，并打印安装包的 SHA-256。

[HTTP 接口](API.md)给出市场、投稿和审核的请求与响应。运行 `python -m pytest -q` 验证后端，运行 `npm test` 验证 World。包含 FFAHub、桌宠扫描与 FastAPI 的隔离联调需要相应源码与依赖，测试项会注明跳过原因。

浏览器验收需要后端依赖与本地扫描环境。安装 Playwright 和配套的 Chromium 后，在 Linux 运行以下命令。也可以把 `WORKSHOP_TEST_BROWSER` 设为本机 Chrome 或 Edge 可执行文件的绝对路径。

```sh
python -m pip install playwright
python -m playwright install chromium --only-shell
WORKSHOP_TEST_BROWSER=bundled python -m pytest -q tests/test_web_sessions.py
```

文件提交会等后端完成检查。测试为每次提交保留 90 秒响应时间，其余交互沿用原有的短超时。未设置变量时跳过浏览器验收。

要测试原生面板，在仓库根目录安装 Node 依赖，并使用带有后端依赖的 Python 解释器。下例只在本地安装 Playwright，不更新已提交的依赖清单。

```sh
npm ci --ignore-scripts
npm install --ignore-scripts --no-save --package-lock=false playwright
npx playwright install chromium --only-shell
WORKSHOP_TEST_PYTHON="$(command -v python)" WORKSHOP_TEST_PLAYWRIGHT=playwright WORKSHOP_TEST_BROWSER=bundled node --test --test-concurrency=1 test/panel*.browser.test.mjs
```
