#!/usr/bin/env python3
# strfry 写入策略插件（shoal）：
#   1. 白名单公钥签名的事件 → 接受
#   2. 发给白名单公钥的加密私聊（kind 1059，看 p 标签）→ 接受（gift wrap 由一次性密钥签名）
#   3. Marmot 群消息（kind 445，由一次性密钥签名）→ 只接受“已登记的群”（看 h 标签）
#      群登记：白名单公钥发布 kind 30078（NIP-78），d 标签为 "shoal-group:<nostr_group_id hex>"
#      插件看到这类事件就把群号记入 GROUPS_FILE，之后该群的 445 消息放行。
#   4. 发给“领过鱼Sho号”的公钥的加密私聊（kind 1059）→ 接受（号码服务 yusho-id 维护 REGISTERED_FILE）
#      领了号的手机就能收消息，不用再把它加进白名单；他们自己签名的其他事件不因此放行（下面第 5 条除外）。
#   5. 领过号的人自己的公开资料（kind 0，昵称）→ 接受，限 2000 字节
#   7–9. 领过号的人：兴趣圈的公开名片（kind 30078，d 以 yusho-circle: 开头）、公开动态（kind 1，t=yusho）、删自己的公开动态（kind 5）
#   6. 领过号的人发的“配对邀请”（kind 30078，d 标签以 shoal-pair: 开头）→ 接受：电脑上的鱼Sho 连接器靠它让手机扫码连上。
#      限 2000 字节，必须带 expiration，且 10 分钟内就过期（邀请只是临时的，不能拿来长期存东西）
import json, os, sys, time

ALLOW_FILE = os.environ.get("SHOAL_ALLOW_FILE", "/etc/strfry/allowed_pubkeys.txt")
REGISTERED_FILE = os.environ.get("SHOAL_REGISTERED_FILE", "/var/lib/yusho-id/pubkeys.txt")
GROUPS_FILE = os.environ.get("SHOAL_GROUPS_FILE", "/var/lib/strfry/allowed_groups.txt")
# 审核服务（yusho-mod）批准过的公开动态、公开名片的事件 id。这个文件存在就说明审核开着：7、8 两条只放行批准过的
APPROVED_FILE = os.environ.get("SHOAL_APPROVED_FILE", "/var/lib/yusho-mod/approved.txt")
_appr = {"mtime": None, "ids": set()}


def moderated(eid):
    try:
        m = os.path.getmtime(APPROVED_FILE)
    except OSError:
        return True  # 审核服务还没开：照旧
    if m != _appr["mtime"]:
        with open(APPROVED_FILE) as f:
            _appr["ids"] = {l.strip() for l in f if l.strip()}
        _appr["mtime"] = m
    return eid in _appr["ids"]
REG_PREFIX = "shoal-group:"
_cache = {"mtime": None, "keys": set()}
_reg = {"mtime": None, "keys": set()}
_groups = set()


def registered():
    try:
        m = os.path.getmtime(REGISTERED_FILE)
        if m != _reg["mtime"]:
            with open(REGISTERED_FILE) as f:
                _reg["keys"] = {l.strip() for l in f if l.strip()}
            _reg["mtime"] = m
    except OSError:
        pass  # 号码服务没装或暂时读不到：保持上一次的结果
    return _reg["keys"]


def allowed():
    try:
        m = os.path.getmtime(ALLOW_FILE)
        if m != _cache["mtime"]:
            with open(ALLOW_FILE) as f:
                _cache["keys"] = {l.split("#")[0].strip() for l in f if l.split("#")[0].strip()}
            _cache["mtime"] = m
    except OSError:
        _cache["keys"] = set()
    return _cache["keys"]


def load_groups():
    try:
        with open(GROUPS_FILE) as f:
            _groups.update(l.split("#")[0].strip() for l in f if l.split("#")[0].strip())
    except OSError:
        pass


def register_group(gid, by):
    if gid in _groups:
        return
    _groups.add(gid)
    try:
        with open(GROUPS_FILE, "a") as f:
            f.write(f"{gid}  # by {by[:12]}\n")
    except OSError:
        pass


def tag_values(ev, name):
    return [t[1] for t in ev.get("tags", []) if len(t) > 1 and t[0] == name]


load_groups()
for line in sys.stdin:
    req = {}
    try:
        req = json.loads(line)
        ev = req["event"]
        keys = allowed()
        ok = False
        if ev["pubkey"] in keys:
            ok = True
            if ev["kind"] == 30078:
                for d in tag_values(ev, "d"):
                    if d.startswith(REG_PREFIX):
                        register_group(d[len(REG_PREFIX):].lower(), ev["pubkey"])
        elif ev["kind"] == 1059:
            ok = any(p in keys or p in registered() for p in tag_values(ev, "p"))
        elif ev["kind"] == 0 and ev["pubkey"] in registered():
            # 5. 领过号的人发自己的公开资料（昵称），别人按号码查到他时能看到；限大小
            ok = len(ev.get("content", "")) <= 2000
        elif ev["kind"] == 30078 and ev["pubkey"] in registered():
            ds = tag_values(ev, "d")
            if any(d.startswith("yusho-circle:") for d in ds):
                # 7. 兴趣圈的公开名片（名字、简介、分类、人数），别人才搜得到；审核开着时要审过
                ok = len(ev.get("content", "")) <= 2000 and moderated(ev["id"])
            else:
                exp = [int(x) for x in tag_values(ev, "expiration") if x.isdigit()]
                ok = (any(d.startswith("shoal-pair:") for d in ds)
                      and len(ev.get("content", "")) <= 2000
                      and len(exp) == 1 and exp[0] <= int(time.time()) + 600)
        elif ev["kind"] == 1 and ev["pubkey"] in registered() and "yusho" in tag_values(ev, "t"):
            # 8. 领过号的人发的公开动态（只有文字），限 4000 字节
            ok = len(ev.get("content", "")) <= 4000 and moderated(ev["id"])  # 审核开着时要审过
        elif ev["kind"] == 5 and ev["pubkey"] in registered():
            # 9. 领过号的人删自己的公开动态（删除请求，中继只删他自己发的）
            ok = len(ev.get("content", "")) <= 500
        elif ev["kind"] == 445:
            ok = any(h.lower() in _groups for h in tag_values(ev, "h"))
        out = {"id": ev["id"], "action": "accept" if ok else "reject", "msg": "" if ok else "blocked: not on allowlist"}
    except Exception as e:  # 插件出错时保守拒绝
        out = {"id": req.get("event", {}).get("id", ""), "action": "reject", "msg": f"error: {e}"}
    print(json.dumps(out), flush=True)
