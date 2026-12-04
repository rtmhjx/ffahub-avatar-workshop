# 工坊的人类登录

FFAHub 只验证身份。归档、预览、审核记录、权限、配额和本地会话存放在工坊服务器。公网入口仅转发 HTTPS。为工坊独立登记 avatar-workshop 服务和 avatar-workshop-web OIDC 客户端，回调精确到站点前缀下的 /api/auth/callback。服务凭据和客户端凭据只存服务端。

## 当前 Hub

授权码登录使用 S256 PKCE、state 和 nonce。工坊验证 ID Token，业务操作逐次在线校验访问令牌。普通登录最多五分钟。用户可以主动打开续期页，点击「开启自动续期」，让浏览器窗口每两分钟向 Hub 请求重新验证同一账号。浏览器暂停、关闭、账号切换、令牌失效或撤权可能中断操作。一个续期窗口最长十二小时。请先开启续期，再在 /api/auth/connect 生成连接码，两分钟内在 World 中使用。工坊不读取星邮的账号或设备授权。

World 只持有绑定网页会话的工坊票据。断开本机连接撤销本票据，网页退出撤销该会话及其全部连接。用户分别授权浏览、准备安装和准备投稿。工具不能自动完成安装、确认协议、审核或任免。

## 可选的长期会话

[工坊登录补丁](ffahub/human-login.patch) 基于 [Hub 26e85ab](https://github.com/insomnic-Evan/ffa-hub/tree/26e85ab3df57a977879b6e17d4d6c611235348f0)。仅由 Hub 维护者在验收后应用。保留原有 secret 和回调，给服务配置 workshopLoginSession=true。客户端须属于该服务并使用 client_secret_basic。服务确认支持后，才在工坊服务器上开启 FFA_WORKSHOP_LOGIN_SESSION=1。默认关闭。

此模式只能将本客户端的个人 OIDC 登录换为本服务的 login 授权，最长十二小时。每次受保护操作通过 account.login 实时验证，依赖原始授权、账号和服务状态。Hub 关闭开关立即拒绝专用授权。卸载补丁前先撤销所有仍有效的工坊长会话。旧版 Bot 投稿补丁与本版本无关。

## 回归

在纯净及打补丁的 Hub 源码分别安装依赖。设置 FFA_HUB_SOURCE 指向对应目录，运行 python -m pytest tests/test_ffa_protocol.py。仅在打补丁的测试中设置 FFA_WORKSHOP_LOGIN_SESSION=1。浏览器联调需要 WORKSHOP_TEST_BROWSER 指向本机 Chrome 或 Edge。测试专用账号不进入生产。
