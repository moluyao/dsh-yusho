// 鱼Sho 电脑版安装程序：这个 exe 后面接着一个 zip（整个 YuSho 目录），最后 16 字节 = zip 的长度（8 字节）+ "YUSHOPAK"。
// 装到 %LOCALAPPDATA%\Programs\YuSho（不用管理员权限），建开始菜单 / 桌面快捷方式，登记到“设置 › 应用”里能卸载。
// 已经装过：先关掉正在跑的鱼Sho，换掉程序文件；你的数据（%APPDATA%\YuSho）不动。
// 界面（12-01 重做）：一张小卡片窗口——不要系统标题栏，圆角 + 阴影；上面鱼Sho 图标和名字，中间装到哪、三个开关，
// 下面细进度条和主按钮。颜色、字号照鱼Sho 电脑版（DSH 的主色 #4D6BFE、按钮 32 高圆角 8、开关 36×20）
using System;
using System.Diagnostics;
using System.Drawing;
using System.Drawing.Drawing2D;
using System.IO;
using System.IO.Compression;
using System.Linq;
using System.Runtime.InteropServices;
using System.Text;
using System.Threading;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: System.Reflection.AssemblyTitle("鱼Sho 安装")]
[assembly: System.Reflection.AssemblyProduct("鱼Sho")]

namespace YuShoSetup {
  static class Program {
    [STAThread]
    static void Main(string[] args) {
      Application.EnableVisualStyles();
      Application.SetCompatibleTextRenderingDefault(false);
      long off, len;
      if (!Payload.Find(out off, out len)) { MessageBox.Show("安装包不完整，重新下载一次试试。", "鱼Sho"); return; }
      // 命令行（自动化测试 / 静默安装用）：/S 不问直接装；/D=目录；/NORUN 装完不打开；/NODESKTOP 不放桌面快捷方式；/NOAUTOSTART 不开机启动
      string dir = null; foreach (var a in args) if (a.StartsWith("/D=")) dir = a.Substring(3);
      Application.Run(new SetupForm(off, len, Array.IndexOf(args, "/S") >= 0, dir, Array.IndexOf(args, "/NORUN") < 0, Array.IndexOf(args, "/NODESKTOP") < 0, Array.IndexOf(args, "/NOAUTOSTART") < 0));
    }
  }

  static class Payload {
    public static string Self { get { return Application.ExecutablePath; } }
    public static bool Find(out long off, out long len) {
      off = len = 0;
      try {
        using (var fs = new FileStream(Self, FileMode.Open, FileAccess.Read, FileShare.Read)) {
          if (fs.Length < 16) return false;
          fs.Seek(-16, SeekOrigin.End); var b = new byte[16]; fs.Read(b, 0, 16);
          if (Encoding.ASCII.GetString(b, 8, 8) != "YUSHOPAK") return false;
          len = BitConverter.ToInt64(b, 0); off = fs.Length - 16 - len; return off > 0;
        }
      } catch { return false; }
    }
  }

  // 只读文件里的一段（zip 那一段），给 ZipArchive 用
  class Slice : Stream {
    readonly Stream s; readonly long off, len; long pos;
    public Slice(Stream s, long off, long len) { this.s = s; this.off = off; this.len = len; }
    public override bool CanRead { get { return true; } }
    public override bool CanSeek { get { return true; } }
    public override bool CanWrite { get { return false; } }
    public override long Length { get { return len; } }
    public override long Position { get { return pos; } set { pos = value; } }
    public override int Read(byte[] buf, int o, int c) { if (pos >= len) return 0; if (pos + c > len) c = (int)(len - pos); s.Seek(off + pos, SeekOrigin.Begin); int n = s.Read(buf, o, c); pos += n; return n; }
    public override long Seek(long o, SeekOrigin w) { pos = w == SeekOrigin.Begin ? o : w == SeekOrigin.Current ? pos + o : len + o; return pos; }
    public override void Flush() { }
    public override void SetLength(long v) { throw new NotSupportedException(); }
    public override void Write(byte[] b, int o, int c) { throw new NotSupportedException(); }
  }

  // ── 颜色和画圆角
  static class Ui {
    public static readonly Color Text1 = Color.FromArgb(15, 17, 21), Text2 = Color.FromArgb(92, 96, 102), Text3 = Color.FromArgb(129, 133, 140);
    public static readonly Color Brand = Color.FromArgb(77, 107, 254), BrandHover = Color.FromArgb(61, 91, 238), Fill = Color.FromArgb(245, 246, 247), FillHover = Color.FromArgb(236, 238, 241), Line = Color.FromArgb(230, 232, 235), Bad = Color.FromArgb(220, 38, 38), Ok = Color.FromArgb(34, 197, 94);
    public static Font F(float pt, FontStyle st) { return new Font("Microsoft YaHei UI", pt, st); }
    public static GraphicsPath Round(RectangleF r, float rad) {
      var p = new GraphicsPath(); float d = rad * 2;
      if (rad <= 0) { p.AddRectangle(r); return p; }
      p.AddArc(r.X, r.Y, d, d, 180, 90); p.AddArc(r.Right - d, r.Y, d, d, 270, 90); p.AddArc(r.Right - d, r.Bottom - d, d, d, 0, 90); p.AddArc(r.X, r.Bottom - d, d, d, 90, 90); p.CloseFigure(); return p;
    }
    // 屏幕缩放：WinForms 不配 app.config 时 DeviceDpi 总是 96（字会跟着系统放大，位置大小不会），所以直接问系统
    [DllImport("user32.dll")] static extern uint GetDpiForSystem();
    public static readonly float K = GetK();
    static float GetK() { try { return GetDpiForSystem() / 96f; } catch { return 1f; } }
    public static float S(Control c) { return K; }
  }

  // 圆角按钮：主按钮（蓝底白字）/ 次按钮（灰底黑字）/ 文字按钮（只有字）
  class RButton : Control {
    public string Kind = "pri"; bool hover, down;
    public RButton() { SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw | ControlStyles.SupportsTransparentBackColor, true); Cursor = Cursors.Hand; Font = Ui.F(9.75f, FontStyle.Regular); BackColor = Color.Transparent; TabStop = true; }
    protected override void OnMouseEnter(EventArgs e) { hover = true; Invalidate(); base.OnMouseEnter(e); }
    protected override void OnMouseLeave(EventArgs e) { hover = false; down = false; Invalidate(); base.OnMouseLeave(e); }
    protected override void OnMouseDown(MouseEventArgs e) { down = true; Invalidate(); base.OnMouseDown(e); }
    protected override void OnMouseUp(MouseEventArgs e) { down = false; Invalidate(); base.OnMouseUp(e); }
    protected override void OnEnabledChanged(EventArgs e) { Cursor = Enabled ? Cursors.Hand : Cursors.Default; Invalidate(); base.OnEnabledChanged(e); }
    protected override void OnKeyDown(KeyEventArgs e) { if (e.KeyCode == Keys.Enter || e.KeyCode == Keys.Space) OnClick(EventArgs.Empty); base.OnKeyDown(e); }
    protected override void OnGotFocus(EventArgs e) { Invalidate(); base.OnGotFocus(e); }
    protected override void OnLostFocus(EventArgs e) { Invalidate(); base.OnLostFocus(e); }
    protected override void OnPaint(PaintEventArgs e) {
      var g = e.Graphics; g.SmoothingMode = SmoothingMode.AntiAlias; g.TextRenderingHint = System.Drawing.Text.TextRenderingHint.ClearTypeGridFit;
      var r = new RectangleF(0.5f, 0.5f, Width - 1, Height - 1); float rad = 8 * Ui.S(this);
      Color bg = Color.Transparent, fg = Ui.Text1;
      if (Kind == "pri") { bg = !Enabled ? Color.FromArgb(166, 181, 255) : hover || down ? Ui.BrandHover : Ui.Brand; fg = Color.White; }
      else if (Kind == "sec") { bg = hover || down ? Ui.FillHover : Ui.Fill; fg = Enabled ? Ui.Text1 : Ui.Text3; }
      else { bg = hover ? Ui.Fill : Color.Transparent; fg = Enabled ? (Kind == "link" ? Ui.Brand : Ui.Text2) : Ui.Text3; }
      if (bg.A > 0) using (var p = Ui.Round(r, rad)) using (var b = new SolidBrush(bg)) g.FillPath(b, p);
      if (Focused && ShowFocusCues) using (var p = Ui.Round(new RectangleF(1.5f, 1.5f, Width - 3, Height - 3), rad)) using (var pen = new Pen(Color.FromArgb(120, Ui.Brand), 2 * Ui.S(this))) g.DrawPath(pen, p);
      TextRenderer.DrawText(g, Text, Font, ClientRectangle, fg, TextFormatFlags.HorizontalCenter | TextFormatFlags.VerticalCenter | TextFormatFlags.SingleLine);
    }
  }

  // 开关（36×20，开着是主色）+ 左边一行字
  class Toggle : Control {
    bool on; public string Sub = "";
    public bool Checked { get { return on; } set { on = value; Invalidate(); } }
    public Toggle() { SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw | ControlStyles.SupportsTransparentBackColor, true); Cursor = Cursors.Hand; Font = Ui.F(9.75f, FontStyle.Regular); BackColor = Color.Transparent; TabStop = true; }
    protected override void OnClick(EventArgs e) { if (Enabled) { on = !on; Invalidate(); } base.OnClick(e); }
    protected override void OnKeyDown(KeyEventArgs e) { if (e.KeyCode == Keys.Space) OnClick(EventArgs.Empty); base.OnKeyDown(e); }
    protected override void OnGotFocus(EventArgs e) { Invalidate(); base.OnGotFocus(e); }
    protected override void OnLostFocus(EventArgs e) { Invalidate(); base.OnLostFocus(e); }
    protected override void OnEnabledChanged(EventArgs e) { Invalidate(); base.OnEnabledChanged(e); }
    protected override void OnPaint(PaintEventArgs e) {
      var g = e.Graphics; g.SmoothingMode = SmoothingMode.AntiAlias; float s = Ui.S(this);
      float w = 36 * s, h = 20 * s, x = Width - w - 1, y = (Height - h) / 2;
      var track = new RectangleF(x, y, w, h);
      Color tc = on ? (Enabled ? Ui.Brand : Color.FromArgb(166, 181, 255)) : Color.FromArgb(Enabled ? 214 : 232, Enabled ? 216 : 234, Enabled ? 220 : 237);
      using (var p = Ui.Round(track, h / 2)) using (var b = new SolidBrush(tc)) g.FillPath(b, p);
      float k = h - 4 * s, kx = on ? x + w - k - 2 * s : x + 2 * s;
      using (var b = new SolidBrush(Color.White)) g.FillEllipse(b, kx, y + 2 * s, k, k);
      if (Focused && ShowFocusCues) using (var p = Ui.Round(new RectangleF(x - 2 * s, y - 2 * s, w + 4 * s, h + 4 * s), h / 2 + 2 * s)) using (var pen = new Pen(Color.FromArgb(120, Ui.Brand), 1.5f * s)) g.DrawPath(pen, p);
      var tr = new Rectangle(0, 0, (int)(x - 12 * s), Height);
      if (Sub == "") TextRenderer.DrawText(g, Text, Font, tr, Enabled ? Ui.Text1 : Ui.Text3, TextFormatFlags.VerticalCenter | TextFormatFlags.EndEllipsis | TextFormatFlags.SingleLine);
      else {
        using (var sf = Ui.F(8.25f, FontStyle.Regular)) {
          var h1 = TextRenderer.MeasureText(Text, Font).Height; var h2 = TextRenderer.MeasureText(Sub, sf).Height; int top = (Height - h1 - h2) / 2;
          TextRenderer.DrawText(g, Text, Font, new Rectangle(0, top, tr.Width, h1), Enabled ? Ui.Text1 : Ui.Text3, TextFormatFlags.EndEllipsis | TextFormatFlags.SingleLine);
          TextRenderer.DrawText(g, Sub, sf, new Rectangle(0, top + h1, tr.Width, h2), Ui.Text3, TextFormatFlags.EndEllipsis | TextFormatFlags.SingleLine);
        }
      }
    }
  }

  // 细进度条（4 高、圆角）
  class Bar : Control {
    int v; public int Value { get { return v; } set { v = Math.Max(0, Math.Min(100, value)); Invalidate(); } }
    public Bar() { SetStyle(ControlStyles.AllPaintingInWmPaint | ControlStyles.OptimizedDoubleBuffer | ControlStyles.UserPaint | ControlStyles.ResizeRedraw | ControlStyles.SupportsTransparentBackColor, true); BackColor = Color.Transparent; }
    protected override void OnPaint(PaintEventArgs e) {
      var g = e.Graphics; g.SmoothingMode = SmoothingMode.AntiAlias; float h = Height - 1;
      using (var p = Ui.Round(new RectangleF(0, 0, Width - 1, h), h / 2)) using (var b = new SolidBrush(Ui.Fill)) g.FillPath(b, p);
      float w = Math.Max(h, (Width - 1) * v / 100f);
      if (v > 0) using (var p = Ui.Round(new RectangleF(0, 0, w, h), h / 2)) using (var b = new SolidBrush(Ui.Brand)) g.FillPath(b, p);
    }
  }

  class SetupForm : Form {
    readonly long off, len; readonly bool silent;
    string target;
    readonly Label pathText = new Label(), status = new Label(), title = new Label(), sub = new Label(), place = new Label(), doneT = new Label(), doneS = new Label();
    readonly Toggle desk = new Toggle(), auto = new Toggle(), run = new Toggle();
    readonly RButton go = new RButton(), browse = new RButton { Kind = "link" }, cancel = new RButton { Kind = "text" }, close = new RButton { Kind = "text" };
    readonly Bar bar = new Bar();
    readonly Panel pathBox = new Panel();
    readonly PictureBox pic = new PictureBox();
    string version = ""; bool update;

    [DllImport("dwmapi.dll")] static extern int DwmSetWindowAttribute(IntPtr h, int attr, ref int v, int size);
    [DllImport("user32.dll")] static extern bool ReleaseCapture();
    [DllImport("user32.dll")] static extern IntPtr SendMessage(IntPtr h, int m, IntPtr w, IntPtr l);
    // 没有系统标题栏，但要阴影（Win10 用类样式的阴影；Win11 下面再要圆角）
    protected override CreateParams CreateParams { get { var cp = base.CreateParams; cp.ClassStyle |= 0x20000; return cp; } }
    protected override void OnHandleCreated(EventArgs e) { base.OnHandleCreated(e); try { int round = 2; DwmSetWindowAttribute(Handle, 33, ref round, 4); } catch { } }
    void Drag(object s, MouseEventArgs e) { if (e.Button == MouseButtons.Left) { ReleaseCapture(); SendMessage(Handle, 0xA1, (IntPtr)2, IntPtr.Zero); } }

    public SetupForm(long off, long len, bool silent, string dirArg, bool runArg, bool deskArg, bool autoArg) {
      this.off = off; this.len = len; this.silent = silent;
      try { using (var z = Open()) { var e = z.GetEntry("version.txt"); if (e != null) using (var r = new StreamReader(e.Open())) version = r.ReadToEnd().Trim(); } } catch { }
      Text = "安装鱼Sho"; FormBorderStyle = FormBorderStyle.None; StartPosition = FormStartPosition.CenterScreen; ShowInTaskbar = true;
      AutoScaleMode = AutoScaleMode.None; Font = Ui.F(9.75f, FontStyle.Regular); BackColor = Color.White; DoubleBuffered = true;
      ClientSize = new Size(440, 372); KeyPreview = true;
      try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }

      target = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "Programs", "YuSho");
      var old = Registry.CurrentUser.OpenSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\YuSho");
      if (old != null) { update = true; var loc = old.GetValue("InstallLocation") as string; if (!String.IsNullOrEmpty(loc)) target = loc; old.Close(); }
      if (dirArg != null) target = dirArg;

      // 右上角关闭
      close.Text = "✕"; close.Font = Ui.F(10f, FontStyle.Regular); close.Location = new Point(400, 8); close.Size = new Size(32, 32); close.TabStop = false;
      close.Click += delegate { if (!busy || doneShown) Close(); };
      // 头：鱼Sho 图标、名字、一句话
      pic.Location = new Point(28, 32); pic.Size = new Size(48, 48); pic.SizeMode = PictureBoxSizeMode.Zoom; pic.BackColor = Color.Transparent;
      try { var s = typeof(SetupForm).Assembly.GetManifestResourceStream("setup-icon.png"); if (s != null) pic.Image = Image.FromStream(s); else pic.Image = Icon.ExtractAssociatedIcon(Application.ExecutablePath).ToBitmap(); } catch { }
      title.Text = update ? "更新鱼Sho" : "安装鱼Sho"; title.Font = Ui.F(13.5f, FontStyle.Bold); title.ForeColor = Ui.Text1; title.AutoSize = true; title.Location = new Point(88, 32); title.BackColor = Color.Transparent;
      sub.Text = "电脑版" + (version != "" ? " " + version : "") + (update ? " · 你的聊天、身份和设置都保留" : " · 和手机同一个鱼Sho号"); sub.Font = Ui.F(9f, FontStyle.Regular); sub.ForeColor = Ui.Text3; sub.AutoSize = true; sub.Location = new Point(89, 60); sub.BackColor = Color.Transparent;
      // 装到哪：灰底一行，路径 + “更改”
      place.Text = "装到"; place.Font = Ui.F(9f, FontStyle.Regular); place.ForeColor = Ui.Text3; place.AutoSize = true; place.Location = new Point(28, 106); place.BackColor = Color.Transparent;
      pathBox.Location = new Point(28, 128); pathBox.Size = new Size(384, 36); pathBox.BackColor = Color.White;
      pathBox.Paint += delegate (object s, PaintEventArgs e) { var g = e.Graphics; g.SmoothingMode = SmoothingMode.AntiAlias; using (var p = Ui.Round(new RectangleF(0, 0, pathBox.Width - 1, pathBox.Height - 1), 8 * Ui.S(pathBox))) using (var b = new SolidBrush(Ui.Fill)) g.FillPath(b, p); };
      pathText.AutoSize = false; pathText.Location = new Point(12, 0); pathText.Size = new Size(300, 36); pathText.TextAlign = ContentAlignment.MiddleLeft; pathText.AutoEllipsis = true; pathText.ForeColor = Ui.Text1; pathText.BackColor = Ui.Fill; pathText.Text = target;
      browse.Text = "更改"; browse.Location = new Point(316, 4); browse.Size = new Size(60, 28); browse.BackColor = Ui.Fill;
      browse.Click += delegate { using (var f = new FolderBrowserDialog { Description = "鱼Sho 装在哪个文件夹" }) if (f.ShowDialog(this) == DialogResult.OK) { target = Path.Combine(f.SelectedPath, "YuSho"); pathText.Text = target; } };
      pathBox.Controls.Add(pathText); pathBox.Controls.Add(browse);
      // 三个开关
      desk.Text = "桌面上放一个快捷方式"; desk.Location = new Point(28, 178); desk.Size = new Size(384, 32);
      auto.Text = "开机自动运行"; auto.Sub = "电脑开着，手机派来的活就能接"; auto.Location = new Point(28, 214); auto.Size = new Size(384, 40);
      run.Text = "装好后打开鱼Sho"; run.Location = new Point(28, 258); run.Size = new Size(384, 32);
      desk.Checked = deskArg; auto.Checked = autoArg; run.Checked = runArg;
      // 下面：进度（装的时候才出现）、状态、按钮
      bar.Location = new Point(28, 312); bar.Size = new Size(200, 5); bar.Visible = false;
      status.AutoSize = false; status.Location = new Point(28, 322); status.Size = new Size(230, 22); status.Font = Ui.F(8.25f, FontStyle.Regular); status.ForeColor = Ui.Text3; status.BackColor = Color.Transparent; status.AutoEllipsis = true;
      go.Text = update ? "更新" : "安装"; go.Location = new Point(324, 312); go.Size = new Size(88, 32);
      cancel.Text = "取消"; cancel.Location = new Point(256, 312); cancel.Size = new Size(64, 32);
      go.Click += delegate { if (doneShown) { Close(); return; } Start(); };
      cancel.Click += delegate { if (!busy) Close(); };
      // 装好了：中间换成一个对勾和一句话
      doneT.Text = "装好了"; doneT.Font = Ui.F(13.5f, FontStyle.Bold); doneT.ForeColor = Ui.Text1; doneT.AutoSize = true; doneT.Location = new Point(28, 120); doneT.Visible = false; doneT.BackColor = Color.Transparent;
      doneS.AutoSize = false; doneS.Location = new Point(28, 152); doneS.Size = new Size(384, 60); doneS.ForeColor = Ui.Text2; doneS.Visible = false; doneS.BackColor = Color.Transparent;

      Controls.AddRange(new Control[] { close, pic, title, sub, place, pathBox, desk, auto, run, bar, status, cancel, go, doneT, doneS });
      AcceptButton = null;
      foreach (Control c in new Control[] { this, pic, title, sub, place }) c.MouseDown += Drag;
      KeyDown += delegate (object s, KeyEventArgs e) { if (e.KeyCode == Keys.Escape && !busy) Close(); else if (e.KeyCode == Keys.Enter && !(ActiveControl is RButton) && !(ActiveControl is Toggle)) { if (doneShown) Close(); else Start(); } };
      // 按屏幕缩放把位置、大小一起放大（字号是“磅”，系统已经放大了）
      if (Ui.K != 1f) Scale(new SizeF(Ui.K, Ui.K));
      Shown += delegate { go.Focus(); };
      if (silent) Shown += delegate { Start(); };
    }
    // 窗口外框一圈很淡的线（Win10 没有系统圆角时也有边）
    protected override void OnPaint(PaintEventArgs e) { base.OnPaint(e); using (var pen = new Pen(Ui.Line)) e.Graphics.DrawRectangle(pen, 0, 0, ClientSize.Width - 1, ClientSize.Height - 1); }

    ZipArchive Open() { var fs = new FileStream(Payload.Self, FileMode.Open, FileAccess.Read, FileShare.Read); return new ZipArchive(new Slice(fs, off, len), ZipArchiveMode.Read, false); }

    bool busy, doneShown;
    void Lock(bool on) { foreach (Control c in new Control[] { browse, desk, auto, run, go, cancel }) c.Enabled = !on; }
    void Start() {
      if (busy) return; busy = true; Lock(true);
      bar.Visible = true; status.ForeColor = Ui.Text3; go.Text = update ? "正在更新…" : "正在安装…";
      var t0 = target.Trim(); bool d = desk.Checked, a = auto.Checked, r = run.Checked;
      var t = new Thread(delegate () {
        try { Install(t0, d, a); BeginInvoke(new Action(delegate { Done(t0, r, d); })); }
        catch (Exception ex) { BeginInvoke(new Action(delegate { busy = false; Lock(false); bar.Visible = false; go.Text = "再试一次"; status.Text = "没装成：" + ex.Message; status.ForeColor = Ui.Bad; })); }
      });
      t.IsBackground = true; t.Start();
    }

    void Say(string s, int p) { try { BeginInvoke(new Action(delegate { status.Text = s; if (p >= 0) bar.Value = Math.Min(100, p); })); } catch { } }

    void Install(string target, bool desktop, bool autostart) {
      // 1) 正在跑的鱼Sho（装在这个目录里的）先关掉
      Say("正在关掉正在运行的鱼Sho…", 0);
      var exe = Path.GetFullPath(Path.Combine(target, "YuSho.exe"));
      foreach (var p in Process.GetProcessesByName("YuSho")) { try { if (String.Equals(p.MainModule.FileName, exe, StringComparison.OrdinalIgnoreCase)) { p.Kill(); p.WaitForExit(8000); } } catch { } }
      foreach (var p in Process.GetProcessesByName("node")) { try { if (p.MainModule.FileName.StartsWith(Path.GetFullPath(target), StringComparison.OrdinalIgnoreCase)) { p.Kill(); p.WaitForExit(5000); } } catch { } }
      // 2) 旧的程序文件换掉（只删我们自己的几样，不碰别的）
      Say("正在清理旧版本…", 2);
      Directory.CreateDirectory(target);
      foreach (var sub in new[] { "app", "runtime" }) { var p = Path.Combine(target, sub); if (Directory.Exists(p)) RetryDelete(p); }
      // 3) 解开
      using (var z = Open()) {
        int total = z.Entries.Count, i = 0;
        var root = Path.GetFullPath(target).TrimEnd('\\') + "\\";
        foreach (var e in z.Entries) {
          i++;
          var dest = Path.GetFullPath(Path.Combine(target, e.FullName.Replace('/', '\\')));
          if (!dest.StartsWith(root, StringComparison.OrdinalIgnoreCase)) continue; // 不往安装目录外面写
          if (e.FullName.EndsWith("/")) { Directory.CreateDirectory(dest); continue; }
          Directory.CreateDirectory(Path.GetDirectoryName(dest));
          using (var src = e.Open()) using (var outp = new FileStream(dest, FileMode.Create, FileAccess.Write)) src.CopyTo(outp);
          if (i % 200 == 0 || i == total) Say("正在解开文件 " + (100L * i / total) + "%", 4 + (int)(90L * i / total));
        }
      }
      // 4) 快捷方式、开机启动、卸载登记
      Say("正在建快捷方式…", 96);
      Shortcut(Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "鱼Sho.lnk"), exe);
      var deskLnk = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "鱼Sho.lnk");
      if (desktop) Shortcut(deskLnk, exe); else if (File.Exists(deskLnk)) File.Delete(deskLnk);
      var data = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "YuSho");
      Directory.CreateDirectory(data);
      // 外壳的设置文件里写上“开机自动运行”的选择（别的设置保留）
      var sj = Path.Combine(data, "shell.json"); string js = "{}"; try { js = File.ReadAllText(sj); } catch { }
      js = System.Text.RegularExpressions.Regex.Replace(js, "\"autostart\"\\s*:\\s*(true|false)\\s*,?", "").Trim().TrimEnd('}').TrimEnd(',', ' ');
      js = (js == "{" || js == "" ? "{" : js + ",") + "\"autostart\":" + (autostart ? "true" : "false") + "}";
      File.WriteAllText(sj, js);
      using (var k = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Run")) { if (autostart) k.SetValue("YuSho", "\"" + exe + "\" --tray"); else if (k.GetValue("YuSho") != null) k.DeleteValue("YuSho"); }
      long kb = 0; try { kb = new DirectoryInfo(target).EnumerateFiles("*", SearchOption.AllDirectories).Sum(f => f.Length) / 1024; } catch { }
      using (var k = Registry.CurrentUser.CreateSubKey(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\YuSho")) {
        k.SetValue("DisplayName", "鱼Sho"); k.SetValue("DisplayVersion", version); k.SetValue("Publisher", "鱼Sho");
        k.SetValue("DisplayIcon", exe); k.SetValue("InstallLocation", target);
        k.SetValue("UninstallString", "\"" + exe + "\" --uninstall"); k.SetValue("QuietUninstallString", "\"" + exe + "\" --uninstall --quiet");
        k.SetValue("NoModify", 1, RegistryValueKind.DWord); k.SetValue("NoRepair", 1, RegistryValueKind.DWord);
        k.SetValue("EstimatedSize", (int)Math.Min(int.MaxValue, kb), RegistryValueKind.DWord);
        k.SetValue("URLInfoAbout", "https://yusho.chat");
      }
      Say("装好了", 100);
    }

    static void RetryDelete(string p) {
      for (int i = 0; i < 5; i++) { try { Directory.Delete(p, true); return; } catch { Thread.Sleep(800); } }
      Directory.Delete(p, true);
    }

    static void Shortcut(string lnk, string exe) {
      var t = Type.GetTypeFromProgID("WScript.Shell"); dynamic sh = Activator.CreateInstance(t);
      dynamic s = sh.CreateShortcut(lnk);
      s.TargetPath = exe; s.WorkingDirectory = Path.GetDirectoryName(exe); s.IconLocation = exe + ",0"; s.Description = "鱼Sho";
      s.Save();
    }

    // 装好了：中间换成“装好了 + 去哪找”，按钮变“完成”
    void Done(string target, bool launch, bool desktop) {
      if (launch) { try { Process.Start(new ProcessStartInfo(Path.Combine(target, "YuSho.exe")) { WorkingDirectory = target }); } catch { } }
      if (silent) { Close(); return; }
      doneShown = true; busy = false;
      foreach (Control c in new Control[] { place, pathBox, desk, auto, run, bar, cancel }) c.Visible = false;
      doneT.Visible = true; doneS.Visible = true;
      doneS.Text = (launch ? "鱼Sho 正在打开。" : "") + "以后从开始菜单" + (desktop ? "或桌面" : "") + "的“鱼Sho”打开。\n用手机扫码登录后，好友、群和手机派来的活就都在这台电脑上了。";
      status.Text = ""; go.Enabled = true; go.Text = "完成"; go.Focus();
    }
  }
}
