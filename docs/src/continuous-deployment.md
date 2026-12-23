# 合并后自动更新机器人

适用于已有单实例 `afanime` 的 Linux amd64 主机。GitHub Actions 运行器需能通过 SSH 访问主机，主机需能拉取 Docker Hub 镜像。只用 Docker 发布、不想自动更新的用户无需配置。

## 1. 准备服务器

用平常运行 Compose 的账号操作。需要 Bash、`flock`、`jq`、Docker Compose v2（支持 `up --wait --wait-timeout`）。下文以 `/opt/afanime` 为例，换成**当前**项目的绝对路径。若依赖 `-p`、`-f` 或自定义环境文件，先确保非交互 SSH 在该目录直接执行 `docker compose` 也能定位同一项目。

```bash
cd /opt/afanime
docker compose ps afanime
docker compose version
command -v jq flock
docker image tag "$(docker inspect -f '{{.Image}}' "$(docker compose ps -q afanime)")" afanime-local:current
```

确认只有一个正在运行的机器人。最后一条给现有镜像加本地别名，不停机。只在首次接入时修改原 Compose 文件中 `services.afanime` 的以下字段，保留其他配置，不要覆盖原文件：

```yaml
services:
  afanime:
    image: afanime-local:current
    pull_policy: never
    stop_grace_period: 90s
```

让镜像提供健康检查，不另设 `healthcheck` 或覆盖启动命令。保留原有环境变量、网络和数据库卷，确认 `REAL_SEARCH_URI` 已配置。私聊反馈写在 `FEEDBACK_DIR`（默认 `/data/feedback`），把该目录挂到宿主机，例如 `./data/feedback:/data/feedback`，否则重建容器会丢掉这些文件。停用其他对该服务自动换镜像的工具。无需手动 `up`，首次部署会重建机器人。

从本仓库复制 `deploy/afanime-deploy` 到服务器（保留 LF 换行），审阅后安装：

```bash
sudo install -o root -g root -m 0755 afanime-deploy /usr/local/sbin/afanime-deploy
```

## 2. 只授权部署命令

在可信的本地终端生成一对**专用**密钥，不要覆盖已有密钥。自动化密钥不设口令：

```bash
ssh-keygen -t ed25519 -N '' -f ./afanime-deploy-key -C afanime-actions
```

把 `.pub` 文件的整行内容前面加上以下前缀和一个空格，追加为服务器部署账号 `~/.ssh/authorized_keys` 中的**一行**。不要再添加不带限制的副本。该账号需能运行 Docker；不要把日常登录密钥或 root 私钥交给 Actions。

```text
restrict,command="/usr/local/sbin/afanime-deploy /opt/afanime"
```

在服务器控制台读取 SSH **主机公钥**，第一列改为连接时的实际域名或 IP；非默认端口用 `[域名或IP]:端口`。不要从未经核对的网络扫描结果建立信任。

```bash
awk '{print "bot.example.com", $1, $2}' /etc/ssh/ssh_host_ed25519_key.pub
```

## 3. 在 GitHub 启用

保留仓库 Actions Secrets `DOCKERHUB_USERNAME` 和 `DOCKERHUB_TOKEN`。在 **Settings → Environments** 创建 `production`，只允许 `main` 分支部署，配置以下 Environment Secrets：

| 名称 | 值 |
| --- | --- |
| `DEPLOY_HOST` | 主机名或 IP，不含端口 |
| `DEPLOY_PORT` | 可选，默认 `22` |
| `DEPLOY_USER` | 上述部署账号 |
| `DEPLOY_SSH_KEY` | 专用私钥全文，保留首尾行与换行 |
| `DEPLOY_KNOWN_HOSTS` | 上一步核对过的主机公钥整行，含主机名 |

最后在 **Settings → Secrets and variables → Actions → Variables** 设置**仓库变量** `DEPLOY_ENABLED=true`。机器人令牌和 MongoDB 地址只留在服务器。保护 `main` 和工作流的写权限：获准部署的应用能使用生产环境变量。

合并后在 **Actions → Docker Publish → Run workflow** 选择 `main` 可手动触发一次。检查 Actions 中的 `Ready` 摘要、服务器 `docker compose ps afanime` 的 `healthy` 和 Telegram `/about` 回复。首次切换请避开批量推送，旧版没有优雅停机。

## 更新、暂停与回退

PR 只测试并构建；纯文档变更不构建。主线连续更新会取消尚在构建的旧候选，已开始的生产切换串行完成。按摘要拉取时旧容器仍运行，随后仅替换机器人。新版本等待数据库读取、定时器初始化和第一次成功的 Telegram 轮询；空闲时首次轮询可能要等约 30 秒。健康检查用于启动验收，不代表此后每次外部请求都成功。

启动检查失败会尝试用本地 `afanime-local:previous` 恢复，工作流仍标失败。`latest` 仅在发布成功后更新；主线自动版本标签复用本次镜像，手动运行不递增版本。回退不撤销数据库写入或已经发出的消息。停止时最多等待 90 秒，超时仍可能打断批任务；未完成的内存对话可能需要重开。

需要暂停时将 `DEPLOY_ENABLED` 改为 `false`。这只关闭后续 SSH 部署，不影响推镜像。等待在途发布结束，确认上版镜像存在，再按需手动回退：

```bash
cd /opt/afanime
docker image tag afanime-local:previous afanime-local:current
docker compose up -d --no-deps --no-build --pull never --force-recreate --timeout 90 --wait --wait-timeout 90 afanime
```

不要清理回退镜像。修复后重新启用并在 `main` 手动运行。无需 `docker compose down`，也不要重新执行数据库初始化。
