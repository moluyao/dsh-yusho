#!/usr/bin/env bash
# 在服务器上编译安装 strfry 中继，并配置白名单写入策略与 systemd 服务。
# 用法：bash setup-relay.sh <允许的公钥hex，多个用空格分隔>
set -euo pipefail
ALLOW_KEYS=("$@")
PORT=7777

if [ -f /etc/os-release ]; then . /etc/os-release; fi
echo "== 系统：${PRETTY_NAME:-unknown}"
command -v apt-get >/dev/null || { echo "目前脚本只支持 Debian/Ubuntu"; exit 1; }

echo "== 安装编译依赖"
export DEBIAN_FRONTEND=noninteractive
apt-get update -qq
apt-get install -y -qq git g++ make pkg-config libtool autoconf automake \
  libssl-dev zlib1g-dev liblmdb-dev libflatbuffers-dev libsecp256k1-dev libzstd-dev python3 >/dev/null

echo "== 获取并编译 strfry"
mkdir -p /opt && cd /opt
[ -d strfry ] || git clone --depth 1 https://github.com/hoytech/strfry.git
cd strfry
git submodule update --init
make setup-golpe
make -j"$(nproc)"

echo "== 配置"
id strfry >/dev/null 2>&1 || useradd --system --home /var/lib/strfry --shell /usr/sbin/nologin strfry
mkdir -p /etc/strfry /var/lib/strfry/db
install -m 755 /tmp/shoal/write-policy.py /etc/strfry/write-policy.py
printf '%s\n' "# 允许写入的公钥（hex），每行一个" "${ALLOW_KEYS[@]}" > /etc/strfry/allowed_pubkeys.txt
cp strfry.conf /etc/strfry/strfry.conf
sed -i \
  -e 's#^db = .*#db = "/var/lib/strfry/db/"#' \
  -e 's#bind = "127.0.0.1"#bind = "0.0.0.0"#' \
  -e "s#port = 7777#port = ${PORT}#" \
  -e 's#plugin = ""#plugin = "/etc/strfry/write-policy.py"#' \
  -e 's#name = "strfry default"#name = "shoal relay"#'   -e "s#serviceUrl = \"\"#serviceUrl = \"${SERVICE_URL:-ws://$(curl -s ifconfig.me):${PORT}}\"#" \
  /etc/strfry/strfry.conf
# 设置 nofiles 为 0，避免在部分系统上提升文件描述符上限失败
sed -i 's#^\(\s*nofiles = \).*#\10#' /etc/strfry/strfry.conf
chown -R strfry:strfry /var/lib/strfry
install -m 755 strfry /usr/local/bin/strfry

cat > /etc/systemd/system/strfry.service <<UNIT
[Unit]
Description=strfry nostr relay (shoal)
After=network-online.target

[Service]
User=strfry
ExecStart=/usr/local/bin/strfry --config=/etc/strfry/strfry.conf relay
Restart=on-failure
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable --now strfry
sleep 2
systemctl --no-pager status strfry | head -5
grep -nE '^\s*(db|bind|port|plugin|nofiles) =' /etc/strfry/strfry.conf
echo "== 完成：ws://<服务器IP>:${PORT}"
