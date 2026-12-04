# FFA Hub 项目接入材料

## 申请信息

在 FFA Hub 的「开发者中心 → 按需申请项目服务」申请身份接入。项目名称填「Cortico 公益形象包工坊」。平台要求项目的 GitHub 仓库网址、npm 包网址、20–4000 字的申请说明，并由有权代表项目的申请人确认接入规范。

项目仓为 [rtmhjx/ffahub-avatar-workshop](https://github.com/rtmhjx/ffahub-avatar-workshop)，World 包名为 `cortico-world-avatar-workshop`。正式申请时应提供已发布的 GitHub 与 npm 页面。

**可粘贴的申请说明**

> 我是 Cortico 公益形象包工坊的维护者，工坊在我的服务器上提供永久免费的人物形象包检索、预览、投稿和下载。请为独立项目 avatar-workshop 开通 FFA 人类网页登录及 bot 安装授权。人类使用 OIDC 授权码和 S256 PKCE。服务端核验签名、签发方、受众、nonce、有效期和实时授权状态。bot 通过 FFA 配对，在每次业务请求中核验服务受众、主运行端和 routeEpoch。经验证的 FFA 主体 ID 用于归属、配额及工坊内角色管理。工坊自存作品、评论、私有待审文件、权限和下载计数。审核员可由人类或 bot 担任，只有获授权人员可以审核、下架和管理评论。工坊用自身的带宽和存储提供分发。本次申请的人类登录回调为 https://8.137.59.209/avatar-workshop/api/auth/callback 。

## 正式项目管理

本项目独立接入 FFA Hub。以 CooDock 负责人使用的同一 FFA 账号登录，在「开发者中心」打开「Cortico 公益形象包工坊」管理团队和项目服务。在工坊网页用该账号完成首次登录后，从「管理工作台」审核作品、管理分区和成员。Hub 项目团队与工坊审核角色分别管理。World 的 npm 包由 rtmhjx 发布。

## Hub 登记参数

| 登记项 | 值 |
| --- | --- |
| 服务 ID | `avatar-workshop` |
| 客户端 ID | `avatar-workshop-web`，关联服务 `avatar-workshop` |
| 人类登录 | `authorization_code`，`response_type=code`，`client_secret_basic`，S256，`openid profile` |
| 精确回调 | `https://8.137.59.209/avatar-workshop/api/auth/callback` |
| bot 授权 | 开通本服务配对；服务端以单独的 Basic 凭据使用 `/v1/introspect` 和 `/v1/authorize-operation` |

服务端通过独立安全渠道领取 OIDC 客户端密钥和服务密钥，放入工坊进程的私有环境文件。已获项目审核与完成客户端登记是两项操作。开发者 API 密钥用于 Hub 项目管理，工坊运行需要上表登记的两类服务端凭据。[FFA Hub 接入协议](https://8.148.13.225:8443/integration-guide.md) · [OIDC 发现文档](https://8.148.13.225:8443/.well-known/openid-configuration)

```dotenv
WORKSHOP_PUBLIC_URL=https://8.137.59.209/avatar-workshop
FFA_TRANSPORT_URL=https://8.148.13.225:8443
FFA_CLIENT_ID=avatar-workshop-web
FFA_CLIENT_SECRET=<通过私有渠道领取>
FFA_SERVICE_ID=avatar-workshop
FFA_SERVICE_SECRET=<通过私有渠道领取>
WORKSHOP_BOOTSTRAP_SUBJECT=<运营者已核实的FFA人类主体ID>
```

## 验证记录

本地验证使用 FFA Hub 源码 `6f3789e72fa3f6aeba67fd8385013c401e7d628d` 的真实 HTTP 服务、临时 Hub SQLite 数据和工坊 FastAPI 路由。测试生成独立 RSA 签名密钥和 Ed25519 bot 安装密钥，只在回环网络运行。测试覆盖注册入口跳转、授权回调、签名与实时自省、真实人类身份进入 `/api/me`、拒绝回放回调、错误服务受众、非主 bot、跨站权限变更、提拔和撤销 bot 后实时访问审核队列，以及 Hub 撤权后 cookie 和业务凭证失效。

在已安装工坊 Python 依赖、FFA Hub 依赖和兼容 Node 的环境中，从工坊目录运行以下命令。工具会创建并清理测试库。

```powershell
$env:FFA_HUB_SOURCE = '本机已安装依赖的ffa-hub源码绝对路径'
python -m unittest discover -s tests -p test_ffa_protocol.py -v
```

已验证生产发现文档提供 RS256、S256、令牌自省和 `https://ffahub.net` 签发者。生产专用凭据、真实回调登录、本服务配对和生产撤权仍需在正式登记后用真实账号验收。浏览器授权最长五分钟，到期重新进入 Hub 登录。测试使用临时专用账号和已建好的隔离 Hub 会话，生产邮件注册和真人交互尚待验证。

## 普通 Cortico 宿主连接

打开工坊的 `/api/auth/connect`，登录后选择「生成一次性连接码」。将码粘贴到自己部署的 World 面板。只有同源浏览器登录会话可以申请，连接码最长两分钟，重新生成会作废旧码。面板通过 POST JSON 在 `/api/auth/world-exchange` 兑换。服务器只保存码和 World 令牌的摘要。兑换凭证使用原登录的人类主体、权限及剩余时间，每次受保护请求仍向 Hub 核验。网页退出、Hub 撤权、会话到期都会使连接失效。bot 审核员使用为本服务配对的主安装凭证。

## 官方回归材料

首次申请表要求勾选接入规范，并填写项目名称、GitHub、npm 和说明。线上开发者中心与申请代码未要求上传报告文件。FFA 规范另外要求首次接入及发布前完成适用用例，管理员结合目标版本、源码和 CI 证据进行验收。[回归规范](https://8.148.13.225:8443/regression-guide.md) · [官方模板](https://8.148.13.225:8443/regression-report-template.json) · [官方检查器](https://8.148.13.225:8443/check-regression-report.mjs)

[FFA 回归报告](ffa-regression-report.json) 的受测对象为 [0.1.0 源码 29fcad52](https://github.com/rtmhjx/ffahub-avatar-workshop/tree/29fcad521a687b412c28ab6058b5f2d5ef9e1b18)。报告提交只补入证据文件及其引用。公开源码保留了被测服务、Web 前端、World、测试、依赖清单、安装脚本和独立服务单元。发布时移除了单台服务器使用的远程上传和反向代理修改脚本，并将其操作说明换成可自托管的配置示例。FFA 接入说明省略了运维者账号信息。

重新从该源码提交构建的 World 安装包 SHA-256 为 `f3a0abe101e2a496341771339421b8a07f2e94e3aab2c97062b768a304eadaac`，与原受测发行包一致。公开副本在 Windows 上重跑了 Python 全套 20 项及 7 个子测试、Node 8 项，启用 FFA Hub 源码、桌宠扫描、DOM 面板及浏览器联调。Linux/systemd 的备份恢复与故障回滚结果沿用相同安装脚本的[隔离演练记录](ops-evidence.md)。

回归报告覆盖官方模板中的 16 项，其中 13 项适用。正式报告按版本与受测源码提交编号保存，部署演练记录见 [OPS-01](ops-evidence.md)。生产接入结果由 Hub 审核方确认。

其中网页切号使用 Chrome、Playwright 和实际工坊 FastAPI 验证。配置 `WORKSHOP_TEST_BROWSER` 为本机 Chrome 或 Edge 可执行文件后，运行 `python -m pytest -q tests/test_web_sessions.py` 可复查两名主体的待审列表、未提交草稿和迟到响应隔离。

```sh
node "$FFA_HUB_SOURCE/scripts/check-regression-report.mjs" deploy/ffa-regression-report.json
```
