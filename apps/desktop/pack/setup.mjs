// 把打好的 YuSho 目录做成一个安装 exe：Setup.cs 编译出的小程序 + zip（整个目录）+ 8 字节长度 + "YUSHOPAK"
//   node setup.mjs <YuSho 目录> <版本>
import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
const here = path.dirname(fileURLToPath(import.meta.url))
const [dir, version] = process.argv.slice(2)
const BUILD = path.dirname(dir), zip = path.join(BUILD, 'payload.zip'), stub = path.join(BUILD, 'setup-stub.exe')
const out = path.join(BUILD, `鱼Sho-电脑版-${version}-安装.exe`)
const win = (p) => p.replace(/\//g, '\\')
const t0 = Date.now(), step = (s) => console.log(`[setup ${((Date.now() - t0) / 1000).toFixed(0)}s] ${s}`)
step('压缩')
execFileSync('python', ['-c', `
import os, zipfile, sys
src, dst = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(dst, 'w', zipfile.ZIP_DEFLATED, compresslevel=6, allowZip64=True) as z:
    for r, ds, fs in os.walk(src):
        for f in fs:
            p = os.path.join(r, f); z.write(p, os.path.relpath(p, src).replace(os.sep, '/'))
`, dir, zip], { stdio: 'inherit' })
step('编译安装程序')
execFileSync('C:/Windows/Microsoft.NET/Framework64/v4.0.30319/csc.exe', ['-nologo', '-target:winexe', '-platform:x64', '-optimize+', '-codepage:65001', `-out:${win(stub)}`,
  `-win32icon:${win(path.join(dir, 'icon.ico'))}`, `-win32manifest:${win(path.join(here, 'app.manifest'))}`,
  `-resource:${win(path.join(here, 'setup-icon.png'))},setup-icon.png`, // 安装窗口上的鱼Sho 图标（design/ip/鱼Sho-图标-1024.png 缩到 128）
  '-r:System.IO.Compression.dll', '-r:System.Windows.Forms.dll', '-r:System.Drawing.dll', '-r:Microsoft.CSharp.dll', '-r:System.Core.dll', win(path.join(here, 'Setup.cs'))], { stdio: 'inherit' })
step('拼起来')
const zs = fs.statSync(zip).size, tail = Buffer.alloc(16); tail.writeBigInt64LE(BigInt(zs), 0); tail.write('YUSHOPAK', 8, 'ascii')
fs.copyFileSync(stub, out)
const fd = fs.openSync(out, 'a'); const rs = fs.openSync(zip, 'r'); const buf = Buffer.alloc(8 << 20); let n
while ((n = fs.readSync(rs, buf, 0, buf.length, null)) > 0) fs.writeSync(fd, buf, 0, n)
fs.writeSync(fd, tail); fs.closeSync(fd); fs.closeSync(rs)
fs.rmSync(zip); fs.rmSync(stub)
step(`好了：${out}（${(fs.statSync(out).size / 1048576).toFixed(0)} MB）`)
