# 工坊部署与回滚

服务适用于具有 systemd 的 Linux 服务器。已验证的服务环境为 Ubuntu 24.04 和 Python 3.12。工坊监听本机 127.0.0.1:18477，反向代理负责 HTTPS 及挂载前缀。安装需要 Python、venv、pip、curl、flock、ss 和 systemd。

## 发布

候选版先在独立服务器或虚拟机验收。确认 Hub 已支持工坊投稿核验，并已备份 0.1 的数据后，才安排生产切换。每次部署需要使用唯一版本名。下面是独立验收服务器的示例命令，以 root 在源码根目录运行。

```bash
bash deploy/install.sh 0.2.0-rc.1-staging
```

脚本依据 Python 解释器和 `requirements.txt` 创建独立虚拟环境，并保存实际安装的依赖版本。每个版本位于 `/opt/avatar-workshop/releases/`，通过导入检查后切换 `current` 并重启 `avatar-workshop.service`。回环健康检查失败时，自动恢复前一版本及服务单元。SQLite 与私有媒体存储于 `/var/lib/avatar-workshop/`。配置与数据跨版本保留。

编辑 `/etc/avatar-workshop/config.env`，将 `WORKSHOP_PUBLIC_URL` 设为自己的 HTTPS 站点及挂载前缀。默认值是运营者的公共工坊地址。使用 Caddy 时，可把以下示例加入自己的 HTTPS 站点块。修改既有配置前先备份，并用该实例支持的 Caddy 校验与重载命令使配置生效。

```caddyfile
redir /avatar-workshop /avatar-workshop/ 308
handle_path /avatar-workshop/* {
    reverse_proxy 127.0.0.1:18477
}
```

## 环境与 FFA 认证

配置与凭据文件分别是 `/etc/avatar-workshop/config.env` 和 `/etc/avatar-workshop/credentials.env`，由 root 以 0600 权限维护。设置 `WORKSHOP_PUBLIC_URL`、`FFA_SERVICE_ID=avatar-workshop` 和 `FFA_SERVICE_SECRET`。设置 `WORKSHOP_BOOTSTRAP_BOT_SUBJECT` 为运营者已经核实、并拥有工坊主端的 Bot。浏览、上传和管理均要使用 Bot 凭据。初始人类管理员的旧主体不应复制到 Bot 设置中。

从 0.1 升级时先备份数据库。首次启动新版会移除旧网页会话、连接码和关联的短期票据；作品、署名以及审核历史保留。先验证受权 Bot 可访问目录和管理台，再验证绑定和未绑定 Bot 的投稿。旧 Hub 可以验证主端身份，但缺少上传授权动作时，所有投稿将暂时关闭。Hub 维护者的补丁和检验步骤见[FFAHub 接入](ffa-onboarding.md)。生产切换应同时安排服务器和 World 升级。

可在 config.env 设置下列媒体上限。MiB 和 KiB 均为二进制单位。

| 变量 | 默认值 | 用途 |
| --- | ---: | --- |
| WORKSHOP_ARCHIVE_MIB | 2048 | 单个原文件或 ZIP |
| WORKSHOP_UNPACKED_MIB | 4096 | 归档解压后的文件总计 |
| WORKSHOP_UPLOAD_SLOTS | 1 | 全站并发投稿，每个身份最多一个 |
| WORKSHOP_UPLOADS_PER_DAY | 10 | 单个身份在过去 24 小时的投稿次数 |
| WORKSHOP_STORAGE_MIB | 16384 | 库存媒体总量，含进行中投稿的预留空间 |
| WORKSHOP_DISK_RESERVE_MIB | 512 | 上传时须保留的可用空间 |
| WORKSHOP_DOWNLOADS_PER_DAY | 8 | 每个身份的每日归档请求次数，审核员核验他人待审稿免配额 |
| WORKSHOP_USER_DAILY_MIB | 4096 | 每个身份每日媒体流量，预览和归档累计 |
| WORKSHOP_SITE_DAILY_MIB | 16384 | 全站每日媒体流量 |
| WORKSHOP_STREAM_SLOTS | 16 | 全站同时进行的媒体读取 |
| WORKSHOP_EGRESS_KIB_S | 512 | 全部媒体响应共用的发送速率。设为 0 取消工坊限速 |

下载流量限额在 UTC 00:00 重置。传输开始时预留全文件大小，中断仍使用当日预算。已审归档完整传输才计入作品下载榜。部署的 PrivateTmp 临时区和数据根位于有充足空间的主机磁盘，临时拆分挂载时应同时给两个文件系统预留投稿空间。

## 检查、备份与回滚

在 shell 中将 `WORKSHOP_PUBLIC_URL` 设置为当前实例的完整 HTTPS 根地址，末尾省略斜线。

```bash
systemctl is-active avatar-workshop.service
curl -fsS "$WORKSHOP_PUBLIC_URL/api/health"
curl -sS -o /dev/null -w '%{http_code}\n' "$WORKSHOP_PUBLIC_URL/api/packs"
```

匿名目录请求应为 401。可用 sudo journalctl -u avatar-workshop.service 查看服务错误。备份时短暂停止独立工坊服务，保存 /var/lib/avatar-workshop/（含 SQLite 文件、WAL 和媒体）、两个环境文件，以及当前发布版本；将含令牌及密钥的备份放在受限存储中，再启动工坊服务。

回滚已有的应用更新时，在服务器以 root 执行以下命令。应用和入口可以各自回退。如果未来版本包含数据库结构迁移，应选用该版本配套的数据恢复流程。

```bash
base=/opt/avatar-workshop
from=$(readlink -f "$base/current")
old=$(cat "$from/previous-release")
test -n "$old" && test -d "$old" && test "$(dirname "$old")" = "$base/releases" || exit 1
ln -s "$old" "$base/.rollback-$$"
mv -Tf "$base/.rollback-$$" "$base/current"
if test -f "$from/previous.unit"; then install -m 0644 "$from/previous.unit" /etc/systemd/system/avatar-workshop.service; fi
systemctl daemon-reload
systemctl restart avatar-workshop.service
curl --retry 8 --retry-connrefused -fsS http://127.0.0.1:18477/api/health
```

下线工坊时，在反向代理中移除该工坊的前缀路由，校验配置并重载，然后停止服务。保留数据库、私有媒体和受限配置，便于恢复。

```bash
systemctl disable --now avatar-workshop.service
```

## Required upload isolation

Uploads require Linux Landlock ABI 3+, libseccomp.so.2 and an offline ClamAV 1.5 library. Build deploy/av.c as /opt/avatar-workshop/av/av.so with -shared -fPIC -lclamav and a trusted library search path. Install the vendor trust anchors in /opt/avatar-workshop/av/etc/clamav/certs. A separate unprivileged Freshclam job must maintain official signed main.cvd and daily.cvd in /var/lib/workshop-av-db with ScriptedUpdates and Bytecode disabled. Allow the app only read access to the engine and signatures. An expired daily build (seven days), failed self-test or unavailable isolation blocks new submissions.

Keep upload concurrency at one. Run the application under systemd with private temporary storage, no capabilities, a 3 GiB memory limit and no executable mounts for the state and temporary directories. Use a private TLS listener, a pinned upstream certificate and a loopback-only reverse tunnel for a separate ingress host. Keep SQLite, media and OIDC credentials on the application host. Run python -m deploy.security_drill from a disposable Linux service before switching traffic. The standalone install.sh does not provision these prerequisites or the tunnel.

Each submission starts three restricted processes in sequence. Archive validation, raw antivirus matching and preview decoding have separate address spaces. They share the host kernel. Matching uses 32 MiB windows with 64 KiB overlap on expanded entries and supplied previews. It does not implement recursive antivirus unpacking or whole-file matching on large files. Review scripts statically. Do not run untrusted code in the reviewer or server environment.
