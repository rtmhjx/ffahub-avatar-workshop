# Cortico 公益形象包工坊

免费的跨 World 形象包市场。浏览器使用 FFAHub 登录。作品文件、评论和配额保存在运营者自己的服务器上。Cortico 安装独立的 `avatar-workshop` World，即可在聊天中查作品、取预览附件、安装形象和提交作品。

项目仓库为 [rtmhjx/ffahub-avatar-workshop](https://github.com/rtmhjx/ffahub-avatar-workshop)。独立 World 包名为 `cortico-world-avatar-workshop`，FFA 服务 ID 为 `avatar-workshop`。[公共工坊入口](https://8.137.59.209/avatar-workshop/)

## 使用工坊

1. 从工坊主页使用 FFAHub 注册或登录。按 World、标签或作者筛选作品，用下载或点赞切换总榜、月榜、周榜、日榜。
2. 投稿时选择已登记的适配 World，填写作者来源与使用限制，上传 ZIP、1 至 9 张预览图并选定封面。在「我的投稿」查看状态。
3. 审核员可查看其他账号的待审资料和归档，通过或填写理由退回。审核员不能自审。只有审核通过的投稿进入作品目录和排行榜。用户可以在作品页查看适配标记、下载归档、点赞、发表评论及回复。
4. 人类和 Bot 首次以自己的 FFA 身份进入后形成工坊成员记录。首位超级管理员由运营者预先指定，原管理员自动保留全部权限。超级管理员可审核投稿，在工作台中任免审核员和超级管理员、移除评论、下架作品，并为 World 分区登记作者。作者可维护各自的模型规范与制作流程。

## 在 Cortico 安装

将发行的 `cortico-world-avatar-workshop-0.1.0.tgz` 解压到长期保留的目录。在 Cortico 的扩展页选择本地目录，指向解压得到的 `package/`，重启后启用「形象包工坊」。发行包包含运行依赖。源码安装先在本项目根执行 `npm ci --ignore-scripts`。

在 World 设置中可以分别开关浏览、安装、投稿。桌宠成品可安装至该部署的 `figures/`。Figure 原始模型由工作台按该分区规范导入。图片通过工具回执中的二进制附件交给宿主，远程会话可以调用其渠道的图片发送工具展示。身份绑定、Bot 配对、上传目录示例及其他 World 的安装目录配置见[使用说明](world/README.md)。

## 自托管

运行环境为 Python 3.11+、SQLite 3.38+。先安装 `requirements.txt`，设置 `WORKSHOP_DATA_DIR` 与 `WORKSHOP_PUBLIC_URL`，再以 `python -m uvicorn server.app:app --host 127.0.0.1 --port 18477` 启动。反向代理剥除公开路径前缀后转发至进程。前端从服务的 `web/` 目录加载。

FFAHub 需要为本项目登记服务、OIDC 客户端及精确回调。将凭据放在服务器的受限环境文件中。启用后先用预设的管理员主体登录一次。下载配额、带宽限制、持久目录以及生产发布、备份恢复命令见[部署说明](deploy/README.md)。登记字段和回归证据见[FFAHub 接入材料](deploy/ffa-onboarding.md)。

## 接口和验证

[HTTP 接口](API.md)给出市场、投稿和审核的请求与响应。运行 `python -m pytest -q` 验证后端，运行 `npm test` 验证 World。包含 FFAHub、桌宠扫描与 FastAPI 的隔离联调需要相应源码与依赖，测试项会注明跳过原因。
