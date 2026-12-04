# FFA OPS-01 验证记录

2026-12-04（北京时间），工坊 0.1.0。在 Ubuntu 24.04 / Python 3.12 主机上以单独的临时 systemd 服务、随机回环端口、独立环境文件和持久目录运行 deploy/ops_drill.py。服务管理、启动、健康检查和自动恢复均调用 deploy/install.sh，演练通过副本替换路径、unit 名和端口。未访问生产业务库、密钥或媒体。首版、升级版、故障版依次使用隔离版本名 0.1.0-before、0.1.0-upgraded、0.1.0-failing。

1. 首版启动后用真实媒体服务写入作品 before、预览、ZIP、点赞和评论。停止临时服务，备份数据库与私有媒体，将备份恢复至另一个独立目录。
2. 部署变更了 systemd 单元的升级版，健康检查通过。在同一测试数据根新增作品 after 以及对应媒体与反馈。
3. 部署带无效 Uvicorn 参数的故障版。安装脚本在健康检查失败后自动恢复前一版本及其 systemd 单元，测试验证 unit 内容逐字节一致，回环健康检查返回 200。
4. 分别查询恢复副本和回滚后的在线库。副本仅含 before，在线库同时保有 before 和 after。两者均通过 SQLite 完整性和外键检查，每个归档实读 SHA-256 与库中登记值相符，WebP 文件存在，点赞及评论条数一致。
5. 临时 unit、应用根和 state 目录已清理。生产工坊与原入口服务保持 active。另以 tar -tzf 检查 npm World 发布包，内容为 World 源码、声明、说明及捆绑的运行依赖。列表中无业务数据库、私有媒体或服务环境文件。

实际演练输出如下。

```json
{"afterFailedUpgrade":["after","before"],"codeRestored":true,"feedbackAndLikesPreserved":true,"fixture":"separate loopback systemd unit and SQLite/media root","healthAfterRollback":200,"mediaHashesMatch":true,"restoredBackup":["before"],"unitConfigRestored":true}
```

复测时将仓库源码放到具有 Python 3.12、systemd 与 root 权限的独立 Linux 测试环境，在已有工坊依赖虚拟环境中执行 python deploy/ops_drill.py。虚拟环境需有部署脚本生成的 .ready 文件。该演练只覆盖代码及服务单元回退和当前兼容数据库，不含未来不可逆的数据库迁移。已执行的 install.sh SHA-256 为 88b84a90ff2912baef20a31b035298d94a795f408641f4f8ab13c751a2d8460c。
