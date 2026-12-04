# 鱼Sho 服务器版

完整的 **DeepSeek Harness（DSH）网页版**，加上鱼Sho 的会话、圈子、Sho 酱、工作台和接单，装在服务器上，用浏览器打开。
装法、启动参数都和 DSH 官方网页版一样（`dsh web` → `yusho`）。

## 要什么

- Node.js **24.11 或更新**（`node -v` 看一下；没有就装官方的 LTS，或者用 nvm：`nvm install 24`）
- Linux（x64 / arm64）、macOS 或 Windows 都行。DSH 用到的本机模块装的时候按系统自动装对应的。

## 装

```sh
npm i -g @yusho/server --allow-scripts=@deepseek-ai/dsh-subprocess-local,koffi,node-pty,protobufjs
```

`--allow-scripts` 是给 npm 11 的：它默认不跑依赖的安装脚本，而 DSH 跑命令、开终端要用的这几个本机模块得在安装时编好。npm 10 及更早不用加。

## 跑起来

```sh
yusho
```

起来后会打印一个带一次性口令的地址，用浏览器打开；然后用手机鱼Sho 扫页面上的码登录，就和手机是同一个号：手机能把活派给这台服务器，要批的事两边都能批。

再要地址：`yusho url`。停：Ctrl+C（或者停 systemd 服务）。

| 参数 | 说明 |
|---|---|
| `--port 8080` | 网页端口（默认 8791） |
| `--data <目录>` | 数据放哪（默认 `~/.yusho`：身份、聊天记录、DSH 的任务、工作区、日志） |
| `--name <名字>` | 手机里看到的这台机器叫什么（默认主机名） |
| `--host <本机地址>` | 不只听 127.0.0.1（DSH 不接受 `0.0.0.0` 这种通配地址，要写具体的网卡地址；不开 TLS 时别直接暴露到公网） |
| `--public-url <https://…/>` | 放在反向代理后面时，浏览器用的公开地址 |
| `--trusted-host <域名>` | 浏览器用来访问的域名（可以写多次） |
| `--tls-cert <文件> --tls-key <文件>` | 自己提供 HTTPS（完整证书链 + 不带口令的私钥） |

这几个网页参数原样交给 DSH，规则和 DSH 文档《在反向代理之后发布 Web UI》一样。

## 放到公网（推荐：反向代理负责 HTTPS）

鱼Sho 还是只听本机，前面放 Caddy / Nginx：

```sh
yusho --public-url https://yusho.example.com/ --trusted-host yusho.example.com
```

Caddy（自动申请证书）：

```
yusho.example.com {
    reverse_proxy 127.0.0.1:8791
}
```

Nginx（要转发 WebSocket，保留浏览器看到的 Host）：

```nginx
server {
    listen 443 ssl;
    server_name yusho.example.com;
    # ssl_certificate / ssl_certificate_key ...
    location / {
        proxy_pass http://127.0.0.1:8791;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 1h;
    }
}
```

挂在子路径（比如 `https://example.com/yusho/`）时，代理要把前缀去掉再转给鱼Sho，cookie 的 Path 改成前缀——细节见 DSH 文档。

## 开机自动跑（systemd，用户服务）

`~/.config/systemd/user/yusho.service`：

```ini
[Unit]
Description=鱼Sho 服务器版
After=network-online.target

[Service]
ExecStart=/usr/bin/env yusho --public-url https://yusho.example.com/ --trusted-host yusho.example.com
Restart=on-failure
Environment=PATH=%h/.nvm/versions/node/v24.11.0/bin:/usr/local/bin:/usr/bin:/bin

[Install]
WantedBy=default.target
```

```sh
systemctl --user daemon-reload
systemctl --user enable --now yusho
loginctl enable-linger "$USER"     # 没登录时也跑
journalctl --user -u yusho -f      # 看日志（登录地址也在里面）
```

`Environment=PATH` 写成你 `which node` 所在的目录。

## Docker

```dockerfile
FROM node:24-bookworm-slim
RUN npm i -g @yusho/server --allow-scripts=@deepseek-ai/dsh-subprocess-local,koffi,node-pty,protobufjs
VOLUME /root/.yusho
EXPOSE 8791
# DSH 不接受 0.0.0.0：用容器自己的地址
CMD ["sh", "-c", "yusho --host \"$(hostname -i | awk '{print $1}')\" --public-url \"$PUBLIC_URL\" --trusted-host \"$PUBLIC_HOST\""]
```

```sh
docker run -d --name yusho -p 127.0.0.1:8791:8791 -v yusho-data:/root/.yusho \
  -e PUBLIC_URL=https://yusho.example.com/ -e PUBLIC_HOST=yusho.example.com yusho
docker logs yusho | grep token   # 登录地址
```

## 更新、卸载

```sh
npm i -g @yusho/server@latest   # 更新，然后重启服务
npm rm -g @yusho/server        # 卸载；数据在 ~/.yusho，要删自己删
```

## 和电脑版（EXE）的区别

同一套程序：EXE 外面多了一层 Windows 窗口、托盘、开机启动和系统通知；服务器版没有窗口，用浏览器打开，后台一直跑。插件、技能、MCP 的装法和改法两边一样，都是 DSH 自己的插件页。

## 安全

- 登录地址里带口令，只发给你自己。
- 鱼Sho 的内核接口只听本机（127.0.0.1），带随机口令；网页那一层的访问规则是 DSH 的。
- 不要不开 HTTPS 就直接把端口暴露到公网。
