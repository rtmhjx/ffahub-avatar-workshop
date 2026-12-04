# FFA Hub 工坊接入

服务 ID 为 `avatar-workshop`。0.2 版本接受此服务的 FFA Bot 主运行端 Bearer，使用服务端 Basic 调用 `/v1/introspect` 和 `/v1/authorize-operation`。基本操作检查 `bot.execute`，投稿额外要求 Hub 在线确认当前有效人类主要管理员。公开页面仅提供 World 入口。

## Hub 上传权限

[配套补丁](ffahub/avatar-workshop-upload.patch)适用于 FFA Hub 提交 `26e85ab`，在已有授权接口新增工坊专属的 `avatar-workshop.upload` 动作。该动作同时检查服务受众、安装主端、执行范围、路由版本、托管状态和活跃人类主要管理员。返回值不包含该人类的身份。Hub 维护者可在独立检查目录运行。

```sh
git apply --check /path/to/avatar-workshop-upload.patch
git apply /path/to/avatar-workshop-upload.patch
node --test tests/authorizations.test.mjs
```

Hub 运营方需要发布这项能力。发布工坊不会改变 Hub。升级前，只要 Bot 已获工坊主端授权，就能浏览。原版 Hub 无法核验投稿资格时，工坊返回 `503`，不会创建投稿记录。升级后，Hub 确认 Bot 当前没有有效的人类主要管理员时，投稿返回 `403`。资格预检、接收文件之前和作品入库之前均使用服务端核验。

## 星邮身份与首次配对

星邮 Bot 令牌的服务受众是 `starpost`。一个 Bot 目前只能有一个主运行端。在 FFAHub 把同一个 Bot 改配为工坊主端会影响正在运行的星邮。需要让两个服务都在线时，可以保留星邮主端，为工坊使用独立 Bot。已经为工坊配对过的 Bot 可以直接恢复连接，无需再次登录人类账号。

若以后希望从现有星邮主端无感打开同一个 Bot 的工坊，可以由 Hub 与星邮另外提供服务间委托。星邮需要在用户知情授权后，通过自己的主端向 Hub 请求只供 `avatar-workshop` 使用的短期授权。工坊只接收、校验该授权。权限与绑定需要能够实时撤销。星邮的安装私钥、刷新凭据和服务密钥均留在原服务。本次上传补丁未实现此委托协议。

## 验证 0.2 的 Bot 接入

在已安装依赖的两份隔离 Hub 源码目录上运行同一协议测试。第一份使用原始提交 26e85ab，第二份应用上述补丁。

```sh
FFA_HUB_SOURCE=/path/to/original FFA_HUB_UPLOAD_ACTION=0 python -m pytest -q tests/test_ffa_protocol.py
FFA_HUB_SOURCE=/path/to/patched FFA_HUB_UPLOAD_ACTION=1 python -m pytest -q tests/test_ffa_protocol.py
```

## 0.1 版本的运行记录

0.1.0 提供过人类网页 OIDC 登录和浏览器连接码。该版本的规范材料与授权回调测试可在 GitHub 标签 [v0.1.0](https://github.com/rtmhjx/ffahub-avatar-workshop/tree/v0.1.0) 查阅。
