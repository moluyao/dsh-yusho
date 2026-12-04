"""给安卓 arm64 的 node-datachannel 原生库加上对 libnode.so 的依赖（原地改，不挪任何段）

为什么要加：安卓的链接器只从库自己声明的依赖里找符号；napi_* 在 libnode.so 里，
不声明 NEEDED libnode.so，dlopen 会找不到这些符号。

为什么不用 patchelf：patchelf 会把 .dynstr 挪进新加的 LOAD 段，12-03 那次挪出来的段
p_offset 和 p_vaddr 没按页对齐（0x9fc130 对 0xa10000），手机上 dlopen 读到的字符串表是错位的，
打洞直连整个用不了（正式版 0.4.9 实机报 "Cannot load native addon"）。

做法：按路径加载用不到 SONAME，把 DT_SONAME 这一项改成 DT_NEEDED，
再把它指向的字符串 "node_datachannel.node" 原地改写成 "libnode.so"（剩下的补 0）。
文件大小、段、节的位置一个字节都不动。

用法：python ndc-add-libnode.py 原始.node 输出.node
"""
import struct, sys

DT_NULL, DT_NEEDED, DT_STRTAB, DT_SONAME, DT_RPATH, DT_RUNPATH = 0, 1, 5, 14, 15, 29
SHT_DYNSYM, SHT_DYNAMIC = 11, 6
SHT_GNU_verdef, SHT_GNU_verneed = 0x6ffffffd, 0x6ffffffe
NEW = b'libnode.so'

src, dst = sys.argv[1], sys.argv[2]
b = bytearray(open(src, 'rb').read())
assert b[:4] == b'\x7fELF' and b[4] == 2 and b[5] == 1, '只处理 64 位小端 ELF'
e_shoff, = struct.unpack_from('<Q', b, 0x28)
e_shentsize, e_shnum, e_shstrndx = struct.unpack_from('<HHH', b, 0x3a)

secs = []
for i in range(e_shnum):
    name, typ, flags, addr, off, size, link, info, align, entsize = struct.unpack_from('<IIQQQQIIQQ', b, e_shoff + i * e_shentsize)
    secs.append(dict(type=typ, addr=addr, off=off, size=size, link=link, info=info, entsize=entsize))

dyn = next(s for s in secs if s['type'] == SHT_DYNAMIC)
dynstr = secs[dyn['link']]
entries = [(dyn['off'] + k, *struct.unpack_from('<qQ', b, dyn['off'] + k)) for k in range(0, dyn['size'], 16)]
tags = {t for _, t, _ in entries}
needed = [v for _, t, v in entries if t == DT_NEEDED]

def s_at(o):
    p = dynstr['off'] + o
    return bytes(b[p:b.index(0, p)])

assert b'libnode.so' not in [s_at(v) for v in needed], '已经有 NEEDED libnode.so 了'
son = [(pos, v) for pos, t, v in entries if t == DT_SONAME]
assert len(son) == 1, '没有 DT_SONAME，没法原地改'
pos, off = son[0]
old = s_at(off)
assert len(old) >= len(NEW), f'SONAME "{old}" 太短'

# 别的地方有没有用到这段字符串里面（共享后缀）：动态段的字符串项、动态符号名、版本信息
lo, hi = off, off + len(old) + 1
refs = [v for _, t, v in entries if t in (DT_NEEDED, DT_RPATH, DT_RUNPATH)]
for s in secs:
    if s['type'] == SHT_DYNSYM and secs[s['link']] is dynstr:
        refs += [struct.unpack_from('<I', b, s['off'] + k)[0] for k in range(0, s['size'], s['entsize'] or 24)]
    if s['type'] == SHT_GNU_verneed and secs[s['link']] is dynstr:
        p = s['off']
        for _ in range(s['info']):
            vn_version, vn_cnt, vn_file, vn_aux, vn_next = struct.unpack_from('<HHIII', b, p); refs.append(vn_file); a = p + vn_aux
            for _ in range(vn_cnt):
                _, _, _, vna_name, vna_next = struct.unpack_from('<IHHII', b, a); refs.append(vna_name); a += vna_next
            p += vn_next
    if s['type'] == SHT_GNU_verdef and secs[s['link']] is dynstr:
        p = s['off']
        for _ in range(s['info']):
            _, _, _, vd_cnt, _, vd_aux, vd_next = struct.unpack_from('<HHHHIII', b, p); a = p + vd_aux
            for _ in range(vd_cnt):
                vda_name, vda_next = struct.unpack_from('<II', b, a); refs.append(vda_name); a += vda_next
            p += vd_next
clash = [r for r in refs if lo <= r < hi]
assert not clash, f'这段字符串还被别处用着：{clash[:5]}'

p = dynstr['off'] + off
b[p:p + len(old)] = NEW + b'\0' * (len(old) - len(NEW))
struct.pack_into('<q', b, pos, DT_NEEDED)
open(dst, 'wb').write(b)
print(f'好了：SONAME "{old.decode()}" → NEEDED "{NEW.decode()}"（偏移 {off:#x}），大小不变 {len(b)} 字节')
