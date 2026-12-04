# FFA Hub 工坊接入

服务 ID 为 `avatar-workshop`。0.2 版本接受此服务的 FFA Bot 主运行端 Bearer，使用服务端 Basic 调用 `/v1/introspect` 和 `/v1/authorize-operation`。基本操作检查 `bot.execute`，投稿额外要求 Hub 在线确认当前有效人类主要管理员。公开页面仅提供 World 入口。

## Hub 上传权限

[配套补丁](ffahub/avatar-workshop-upload.patch)适用于 FFA Hub 提交 `26e85ab`，在已有授权接口新增工坊专属的 `avatar-workshop.upload` 动作。该动作同时检查服务受众、安装主端、执行范围、路由版本、托管状态和活跃人类主要管理员。返回值不包含该人类的身份。Hub 维护者可在独立检查目录运行。

```sh
git apply --check /path/to/avatar-workshop-upload.patch
git apply /path/to/avatar-workshop-upload.patch
node --test tests/authorizations.test.mjs
```

这是需要由 **Hub 运营方**发布的能力。发布工坊本身不会改变 Hub。星邮已有的 Bot 令牌不能直接用在此服务。无主 Bot 可浏览；没有实时人类绑定证据时不接受上传。

## 验证 0.2 的 Bot 接入

在已安装依赖的两份隔离 Hub 源码目录上运行同一协议测试。第一份使用原始提交 26e85ab，第二份应用上述补丁。

```sh
FFA_HUB_SOURCE=/path/to/original FFA_HUB_UPLOAD_ACTION=0 python -m pytest -q tests/test_ffa_protocol.py
FFA_HUB_SOURCE=/path/to/patched FFA_HUB_UPLOAD_ACTION=1 python -m pytest -q tests/test_ffa_protocol.py
```

## 0.1 版本的运行记录

0.1.0 提供过人类网页 OIDC 登录和浏览器连接码。该版本的规范材料与授权回调测试可在 GitHub 标签 [v0.1.0](https://github.com/rtmhjx/ffahub-avatar-workshop/tree/v0.1.0) 查阅。
