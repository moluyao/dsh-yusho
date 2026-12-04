// 鱼Sho 电脑版外壳（Windows）：一个窗口（WebView2 显示 DSH 网页版 + 鱼Sho 界面）、托盘、开机启动、桌面通知。
// 外壳只管“壳”的事：起内核（自带的 node.exe 跑 app/run.mjs）、等它就绪、打开界面、关窗口时留在托盘、退出时把内核一起关掉。
// 界面和外壳之间用 WebView2 的消息通道（window.chrome.webview.postMessage）：
//   界面 → 外壳：{type:'hello'} / {type:'prefs', autostart, tray, traycount} / {type:'notify', title, body, tag} / {type:'unread', n}
//   外壳 → 界面：{type:'shell', version, autostart, tray, traycount} / {type:'notify-click', tag}
// 用 .NET Framework 4.8 自带的 csc 编译（C# 5 语法），见 pack.mjs。
using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Net;
using System.Net.Sockets;
using System.Runtime.InteropServices;
using System.Text;
using System.Text.RegularExpressions;
using System.Threading;
using System.Threading.Tasks;
using System.Web.Script.Serialization;
using System.Windows.Forms;
using Microsoft.Win32;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: System.Reflection.AssemblyTitle("鱼Sho")]
[assembly: System.Reflection.AssemblyProduct("鱼Sho")]
[assembly: System.Reflection.AssemblyVersion(YuSho.Info.Version)]

namespace YuSho {
  static class Info {
    public const string Version = "0.1.20.0";
    public const string Shown = "0.1.20";
    public const string Name = "鱼Sho";
  }

  static class Program {
    [STAThread]
    static void Main(string[] args) {
      if (Array.IndexOf(args, "--uninstall") >= 0) { Uninstaller.Run(Array.IndexOf(args, "--quiet") >= 0); return; }
      bool created;
      var mutex = new Mutex(true, "YuSho.PC.SingleInstance", out created);
      if (!created) {
        // 已经开着一个：叫它把窗口拿出来，自己退出
        try { EventWaitHandle.OpenExisting("YuSho.PC.Show").Set(); } catch { }
        return;
      }
      Application.EnableVisualStyles();
      Application.SetCompatibleTextRenderingDefault(false);
      // 外壳自己出错：记进 %APPDATA%\YuSho\logs\shell.log，别悄悄退掉
      Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
      Application.ThreadException += delegate (object s, ThreadExceptionEventArgs e) { CrashLog(e.Exception); };
      AppDomain.CurrentDomain.UnhandledException += delegate (object s, UnhandledExceptionEventArgs e) { CrashLog(e.ExceptionObject as Exception); };
      Application.Run(new MainForm(Array.IndexOf(args, "--tray") >= 0));
      GC.KeepAlive(mutex);
    }
    public static void CrashLog(Exception e) {
      try { var d = Path.Combine(Paths.Data, "logs"); Directory.CreateDirectory(d); File.AppendAllText(Path.Combine(d, "shell.log"), DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss") + " " + e + "\r\n"); } catch { }
    }
  }

  // 设置（外壳自己的）：关窗口留托盘、开机启动、托盘显示数字
  class Prefs {
    public bool Tray = true, Autostart = true, TrayCount = true;
    static string FileOf(string dir) { return Path.Combine(dir, "shell.json"); }
    public static Prefs Load(string dir) {
      var p = new Prefs();
      try {
        var d = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(File.ReadAllText(FileOf(dir)));
        if (d.ContainsKey("tray")) p.Tray = Convert.ToBoolean(d["tray"]);
        if (d.ContainsKey("autostart")) p.Autostart = Convert.ToBoolean(d["autostart"]);
        if (d.ContainsKey("traycount")) p.TrayCount = Convert.ToBoolean(d["traycount"]);
      } catch { }
      return p;
    }
    public void Save(string dir) {
      try { File.WriteAllText(FileOf(dir), new JavaScriptSerializer().Serialize(new Dictionary<string, object> { { "tray", Tray }, { "autostart", Autostart }, { "traycount", TrayCount } })); } catch { }
    }
  }

  static class Paths {
    public static string Base { get { return AppDomain.CurrentDomain.BaseDirectory; } }
    public static string App { get { return Path.Combine(Base, "app"); } }
    public static string Node { get { return Path.Combine(Base, "runtime", "node.exe"); } }
    public static string Data {
      get {
        var d = Environment.GetEnvironmentVariable("YUSHO_DATA_DIR");
        if (String.IsNullOrEmpty(d)) d = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.ApplicationData), "YuSho");
        Directory.CreateDirectory(d);
        return d;
      }
    }
  }

  static class Autostart {
    const string Key = @"Software\Microsoft\Windows\CurrentVersion\Run";
    public static void Set(bool on) {
      try {
        using (var k = Registry.CurrentUser.OpenSubKey(Key, true)) {
          if (k == null) return;
          if (on) k.SetValue("YuSho", "\"" + Application.ExecutablePath + "\" --tray");
          else if (k.GetValue("YuSho") != null) k.DeleteValue("YuSho");
        }
      } catch { }
    }
  }

  // 内核和它开的所有子进程放进一个“作业”：外壳退出（哪怕被强关），它们一起结束，不留孤儿进程占着端口
  static class Job {
    [DllImport("kernel32.dll", CharSet = CharSet.Unicode)] static extern IntPtr CreateJobObject(IntPtr a, string name);
    [DllImport("kernel32.dll")] static extern bool SetInformationJobObject(IntPtr job, int cls, IntPtr info, uint len);
    [DllImport("kernel32.dll")] static extern bool AssignProcessToJobObject(IntPtr job, IntPtr proc);
    [StructLayout(LayoutKind.Sequential)] struct BASIC { public long a, b; public uint LimitFlags; public UIntPtr c, d; public uint e; public UIntPtr f; public uint g, h; }
    [StructLayout(LayoutKind.Sequential)] struct IO { public ulong a, b, c, d, e, f; }
    [StructLayout(LayoutKind.Sequential)] struct EXT { public BASIC Basic; public IO Io; public UIntPtr p1, p2, p3, p4; }
    static IntPtr job = IntPtr.Zero;
    public static void Add(Process p) {
      try {
        if (job == IntPtr.Zero) {
          job = CreateJobObject(IntPtr.Zero, null);
          var info = new EXT(); info.Basic.LimitFlags = 0x2000; // JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
          int len = Marshal.SizeOf(typeof(EXT)); IntPtr ptr = Marshal.AllocHGlobal(len);
          Marshal.StructureToPtr(info, ptr, false); SetInformationJobObject(job, 9, ptr, (uint)len); Marshal.FreeHGlobal(ptr);
        }
        AssignProcessToJobObject(job, p.Handle);
      } catch { }
    }
  }

  class MainForm : Form {
    readonly WebView2 web = new WebView2();
    readonly NotifyIcon tray = new NotifyIcon();
    readonly bool startHidden;
    readonly string data = Paths.Data;
    readonly Prefs prefs;
    Process kernel;
    StreamWriter log;
    string secret, uiUrl;
    int kport, wport, tport;
    bool quitting, toldTray, ready;
    string lastNotifyTag;

    [DllImport("user32.dll")] static extern uint GetDpiForSystem();

    public MainForm(bool hidden) {
      startHidden = hidden;
      prefs = Prefs.Load(data);
      Text = Info.Name;
      try { Icon = Icon.ExtractAssociatedIcon(Application.ExecutablePath); } catch { }
      // 按屏幕缩放算大小（高分屏上 1440 x 900 的“逻辑像素”），不超过工作区的 88%
      float sc = 1f; try { sc = GetDpiForSystem() / 96f; } catch { } // .NET Framework 的 DeviceDpi 不带配置时总是 96
      var wa = Screen.FromPoint(Cursor.Position).WorkingArea;
      // 第一次打开：占屏幕工作区的 92%（电脑版是三栏的，太小了挤）；以后按上次关掉时的大小和位置
      MinimumSize = new Size(Math.Min((int)(1100 * sc), wa.Width), Math.Min((int)(700 * sc), wa.Height));
      Size = new Size((int)(wa.Width * 0.92), (int)(wa.Height * 0.92));
      StartPosition = FormStartPosition.CenterScreen;
      BackColor = Color.FromArgb(247, 249, 254);
      RestoreBounds0();
      web.Dock = DockStyle.Fill;
      web.DefaultBackgroundColor = Color.FromArgb(247, 249, 254);
      Controls.Add(web);

      tray.Icon = Icon;
      tray.Text = Info.Name;
      tray.Visible = true;
      var menu = new ContextMenuStrip();
      menu.Items.Add("打开鱼Sho", null, delegate { ShowMain(); });
      var auto = new ToolStripMenuItem("开机自动运行") { Checked = prefs.Autostart };
      auto.Click += delegate { prefs.Autostart = !prefs.Autostart; auto.Checked = prefs.Autostart; Autostart.Set(prefs.Autostart); prefs.Save(data); PostShell(); };
      menu.Items.Add(auto);
      menu.Items.Add(new ToolStripSeparator());
      menu.Items.Add("退出鱼Sho", null, delegate { Quit(); });
      menu.Opening += delegate { auto.Checked = prefs.Autostart; };
      tray.ContextMenuStrip = menu;
      tray.MouseClick += delegate (object s, MouseEventArgs e) { if (e.Button == MouseButtons.Left) ShowMain(); };
      tray.BalloonTipClicked += delegate { ShowMain(); if (lastNotifyTag != null) Post("{\"type\":\"notify-click\",\"tag\":" + Json(lastNotifyTag) + "}"); };

      Autostart.Set(prefs.Autostart); // 跟着设置走（装完第一次开、或者别处改过注册表）

      // 第二次双击图标：已经开着的这个把窗口拿出来
      var show = new EventWaitHandle(false, EventResetMode.AutoReset, "YuSho.PC.Show");
      var t = new Thread(delegate () { while (true) { show.WaitOne(); try { BeginInvoke(new Action(ShowMain)); } catch { return; } } });
      t.IsBackground = true; t.Start();

      if (startHidden) { WindowState = FormWindowState.Minimized; ShowInTaskbar = false; }
    }

    protected override void SetVisibleCore(bool value) {
      // 开机自启（--tray）：窗口先不出来，只在托盘里，内核照常起来接单
      if (startHidden && !IsHandleCreated) { CreateHandle(); value = false; }
      base.SetVisibleCore(value);
    }

    protected override async void OnLoad(EventArgs e) {
      base.OnLoad(e);
      await Boot();
    }

    protected override void OnHandleCreated(EventArgs e) {
      base.OnHandleCreated(e);
      if (startHidden) { var _ = Boot(); }
    }

    bool booted;
    async Task Boot() {
      if (booted) return; booted = true;
      try {
        var env = await CoreWebView2Environment.CreateAsync(null, Path.Combine(data, "webview"), null);
        await web.EnsureCoreWebView2Async(env);
      } catch (WebView2RuntimeNotFoundException) {
        MessageBox.Show("这台电脑上没有 Microsoft Edge WebView2 运行库，鱼Sho 要用它显示界面。\n\n点“确定”打开下载页，装好后再打开鱼Sho。", Info.Name, MessageBoxButtons.OK, MessageBoxIcon.Information);
        try { Process.Start("https://go.microsoft.com/fwlink/p/?LinkId=2124703"); } catch { }
        Quit(); return;
      } catch (Exception ex) {
        MessageBox.Show("界面没打开：" + ex.Message, Info.Name, MessageBoxButtons.OK, MessageBoxIcon.Error); Quit(); return;
      }
      var cw = web.CoreWebView2;
      cw.Settings.IsStatusBarEnabled = false;
      cw.Settings.AreDevToolsEnabled = Environment.GetEnvironmentVariable("YUSHO_DEVTOOLS") == "1";
      cw.Settings.IsZoomControlEnabled = true;
      cw.WebMessageReceived += OnMessage;
      cw.DocumentTitleChanged += delegate { };
      // 新窗口（链接、工作台“新窗口打开”）：用系统默认浏览器开，不在壳里再开一个
      cw.NewWindowRequested += delegate (object s, CoreWebView2NewWindowRequestedEventArgs a) { a.Handled = true; OpenExternal(a.Uri); };
      cw.NavigationStarting += delegate (object s, CoreWebView2NavigationStartingEventArgs a) {
        // 只在自己的界面里跳；外面的网址交给默认浏览器
        if (uiUrl == null) return;
        Uri u; if (!Uri.TryCreate(a.Uri, UriKind.Absolute, out u)) return;
        if ((u.Scheme == "http" || u.Scheme == "https") && !(u.Host == "127.0.0.1" || u.Host == "localhost")) { a.Cancel = true; OpenExternal(a.Uri); }
      };
      cw.ProcessFailed += delegate (object s, CoreWebView2ProcessFailedEventArgs a) { if (a.ProcessFailedKind == CoreWebView2ProcessFailedKind.BrowserProcessExited || a.ProcessFailedKind == CoreWebView2ProcessFailedKind.RenderProcessExited) { try { if (uiUrl != null) cw.Navigate(uiUrl); } catch { } } };
      cw.NavigateToString(Splash("正在启动…", null));
      StartKernel();
    }

    static void OpenExternal(string url) {
      try { if (url != null && (url.StartsWith("http://") || url.StartsWith("https://"))) Process.Start(url); } catch { }
    }

    // ── 内核 ──
    static int FreePort(int prefer) {
      try { var l = new TcpListener(IPAddress.Loopback, prefer); l.Start(); l.Stop(); return prefer; } catch { }
      var x = new TcpListener(IPAddress.Loopback, 0); x.Start(); int p = ((IPEndPoint)x.LocalEndpoint).Port; x.Stop(); return p;
    }

    void StartKernel() {
      ready = false; uiUrl = null;
      if (!File.Exists(Paths.Node) || !File.Exists(Path.Combine(Paths.App, "run.mjs"))) { ShowError("鱼Sho 的文件不全（找不到内核）。重新安装一次试试。"); return; }
      kport = FreePort(8777); wport = FreePort(8791); tport = FreePort(8778);
      var rnd = new byte[24]; new System.Security.Cryptography.RNGCryptoServiceProvider().GetBytes(rnd);
      secret = Convert.ToBase64String(rnd).Replace('+', '-').Replace('/', '_').TrimEnd('=');
      var logs = Path.Combine(data, "logs"); Directory.CreateDirectory(logs);
      var lp = Path.Combine(logs, "kernel.log");
      try { if (File.Exists(lp) && new FileInfo(lp).Length > 5 * 1024 * 1024) { File.Copy(lp, lp + ".old", true); File.Delete(lp); } } catch { }
      try { log = new StreamWriter(new FileStream(lp, FileMode.Append, FileAccess.Write, FileShare.ReadWrite), new UTF8Encoding(false)); log.AutoFlush = true; } catch { log = null; }
      Log("── 鱼Sho " + Info.Shown + " 启动 " + DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss"));
      var psi = new ProcessStartInfo(Paths.Node, "\"" + Path.Combine(Paths.App, "run.mjs") + "\"");
      psi.UseShellExecute = false; psi.CreateNoWindow = true; psi.WorkingDirectory = Paths.App;
      psi.RedirectStandardOutput = true; psi.RedirectStandardError = true;
      psi.StandardOutputEncoding = Encoding.UTF8; psi.StandardErrorEncoding = Encoding.UTF8;
      var env = psi.EnvironmentVariables;
      env["YUSHO_RELEASE"] = "1";
      env["YUSHO_SHELL"] = "1";
      env["YUSHO_PC_ROOT"] = Paths.App;
      env["SHOAL_APP_DIR"] = Path.Combine(data, "data");
      env["SHOAL_DSH_HOME"] = Path.Combine(data, "dsh-home");
      env["YUSHO_PC_DOCS"] = Environment.GetFolderPath(Environment.SpecialFolder.MyDocuments);
      env["SHOAL_PORT"] = kport.ToString(); env["SHOAL_WEB_PORT"] = wport.ToString(); env["SHOAL_TOOLS_PORT"] = tport.ToString();
      env["SHOAL_LOCAL_SECRET"] = secret;
      env["SHOAL_APP_VERSION"] = Info.Shown;
      env["SHOAL_APP_CHANNEL"] = "release";
      env["NODE_ENV"] = "production";
      try {
        kernel = Process.Start(psi);
        Job.Add(kernel);
        kernel.OutputDataReceived += delegate (object s, DataReceivedEventArgs a) { if (a.Data != null) Log(a.Data); };
        kernel.ErrorDataReceived += delegate (object s, DataReceivedEventArgs a) { if (a.Data != null) Log(a.Data); };
        kernel.BeginOutputReadLine(); kernel.BeginErrorReadLine();
        kernel.EnableRaisingEvents = true;
        var mine = kernel;
        kernel.Exited += delegate { if (!quitting && mine == kernel) BeginInvoke(new Action(delegate { OnKernelExit(mine.ExitCode); })); };
      } catch (Exception ex) { ShowError("内核没起来：" + ex.Message); return; }
      var th = new Thread(WaitReady); th.IsBackground = true; th.Start();
    }

    void Log(string s) { var l = log; if (l == null) return; try { lock (l) l.WriteLine(s); } catch { } }

    void WaitReady() {
      var until = DateTime.Now.AddMinutes(4);
      var mine = kernel;
      while (DateTime.Now < until && !quitting && mine == kernel && !mine.HasExited) {
        try {
          var rq = (HttpWebRequest)WebRequest.Create("http://127.0.0.1:" + kport + "/api/ui-url");
          rq.Headers["x-shoal-secret"] = secret; rq.Timeout = 3000; rq.Proxy = null;
          using (var rs = rq.GetResponse()) using (var rd = new StreamReader(rs.GetResponseStream())) {
            var m = Regex.Match(rd.ReadToEnd(), "\"url\"\\s*:\\s*\"([^\"]+)\"");
            if (m.Success && m.Groups[1].Value.Contains("token=")) {
              var url = m.Groups[1].Value;
              BeginInvoke(new Action(delegate { uiUrl = url; ready = true; web.CoreWebView2.Navigate(url); }));
              return;
            }
          }
        } catch { }
        Thread.Sleep(700);
      }
      if (!quitting && mine == kernel && !mine.HasExited) BeginInvoke(new Action(delegate { ShowError("等了 4 分钟内核还没就绪。"); }));
    }

    int restarts;
    void OnKernelExit(int code) {
      Log("── 内核退出，代码 " + code);
      // 刚启动就退了、或者跑着跑着崩了：自动再起一次；连着出问题就停下来让用户看
      if (restarts < 2) { restarts++; if (web.CoreWebView2 != null) web.CoreWebView2.NavigateToString(Splash("正在重新启动…", null)); StartKernel(); return; }
      ShowError("内核停了（代码 " + code + "）。");
    }

    void ShowError(string why) {
      string tail = "";
      try {
        var lp = Path.Combine(data, "logs", "kernel.log");
        using (var fs = new FileStream(lp, FileMode.Open, FileAccess.Read, FileShare.ReadWrite)) { long n = Math.Min(fs.Length, 6000); fs.Seek(-n, SeekOrigin.End); var b = new byte[n]; fs.Read(b, 0, (int)n); tail = Encoding.UTF8.GetString(b); }
      } catch { }
      if (web.CoreWebView2 != null) web.CoreWebView2.NavigateToString(Splash(why, tail));
      if (!Visible) ShowMain();
    }

    // 启动页 / 出错页：Sho 酱 + 一句话（出错时带日志最后几行和“重新启动”“打开日志文件夹”）
    string Splash(string msg, string logTail) {
      string img = "";
      try { var p = Path.Combine(Paths.Base, "splash.webp"); if (File.Exists(p)) img = "data:image/webp;base64," + Convert.ToBase64String(File.ReadAllBytes(p)); } catch { }
      var sb = new StringBuilder();
      sb.Append("<!doctype html><html lang=zh-CN><meta charset=utf-8><style>");
      sb.Append("html,body{margin:0;height:100%;font-family:'Microsoft YaHei UI','Segoe UI',system-ui,sans-serif;background:#F7F9FE;color:#1B1F2E}");
      sb.Append("@media (prefers-color-scheme:dark){html,body{background:#151517;color:#E6E8EE}pre{background:#1E1F23!important;color:#C9CDD6!important}}");
      sb.Append(".c{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;padding:24px;box-sizing:border-box}");
      sb.Append("img{width:120px;height:120px;border-radius:28px}b{font-size:22px;font-weight:650}p{margin:0;font-size:14px;color:#6B7183}");
      sb.Append(".dots i{display:inline-block;width:7px;height:7px;margin:0 3px;border-radius:50%;background:#3A58EE;animation:k 1.2s infinite ease-in-out}.dots i:nth-child(2){animation-delay:.15s}.dots i:nth-child(3){animation-delay:.3s}@keyframes k{0%,80%,100%{opacity:.25}40%{opacity:1}}");
      sb.Append("pre{max-width:760px;max-height:38vh;overflow:auto;background:#fff;border:1px solid #E6E8EE;border-radius:10px;padding:10px 12px;font-size:12px;white-space:pre-wrap;color:#4B5168;text-align:left}");
      sb.Append("button{height:34px;padding:0 16px;border-radius:8px;border:0;background:#3A58EE;color:#fff;font:inherit;font-size:14px;cursor:pointer;margin:0 4px}button.g{background:#E9ECF5;color:#1B1F2E}");
      sb.Append("</style><div class=c>");
      if (img != "") sb.Append("<img src='" + img + "' alt=''>");
      sb.Append("<b>鱼Sho</b><p>" + WebUtility.HtmlEncode(msg) + "</p>");
      if (logTail == null) sb.Append("<div class=dots><i></i><i></i><i></i></div>");
      else {
        sb.Append("<pre>" + WebUtility.HtmlEncode(logTail) + "</pre><div>");
        sb.Append("<button onclick=\"chrome.webview.postMessage({type:'restart'})\">重新启动</button>");
        sb.Append("<button class=g onclick=\"chrome.webview.postMessage({type:'logs'})\">打开日志文件夹</button></div>");
      }
      sb.Append("</div></html>");
      return sb.ToString();
    }

    // ── 界面发来的消息 ──
    void OnMessage(object s, CoreWebView2WebMessageReceivedEventArgs a) {
      Dictionary<string, object> m;
      try { m = new JavaScriptSerializer().Deserialize<Dictionary<string, object>>(a.WebMessageAsJson); } catch { return; }
      if (m == null || !m.ContainsKey("type")) return;
      var type = Convert.ToString(m["type"]);
      if (type == "hello") { PostShell(); return; }
      if (type == "prefs") {
        if (m.ContainsKey("tray")) prefs.Tray = Convert.ToBoolean(m["tray"]);
        if (m.ContainsKey("traycount")) prefs.TrayCount = Convert.ToBoolean(m["traycount"]);
        if (m.ContainsKey("autostart")) { prefs.Autostart = Convert.ToBoolean(m["autostart"]); Autostart.Set(prefs.Autostart); }
        prefs.Save(data); PostShell(); return;
      }
      if (type == "notify") {
        // 窗口正在前面看着就不弹（界面里已经有）
        if (Visible && WindowState != FormWindowState.Minimized && ContainsFocus) return;
        lastNotifyTag = m.ContainsKey("tag") ? Convert.ToString(m["tag"]) : null;
        var title = m.ContainsKey("title") ? Convert.ToString(m["title"]) : Info.Name;
        var body = m.ContainsKey("body") ? Convert.ToString(m["body"]) : "";
        tray.ShowBalloonTip(6000, Cut(title, 60), Cut(String.IsNullOrEmpty(body) ? " " : body, 200), ToolTipIcon.None);
        Flash();
        return;
      }
      if (type == "unread") {
        int n = 0; try { n = Convert.ToInt32(m["n"]); } catch { }
        tray.Text = Cut(n > 0 && prefs.TrayCount ? Info.Name + " · " + n + " 件等你" : Info.Name, 63);
        return;
      }
      if (type == "restart") { restarts = 0; if (kernel != null && !kernel.HasExited) { try { kernel.Kill(); } catch { } } web.CoreWebView2.NavigateToString(Splash("正在重新启动…", null)); StartKernel(); return; }
      if (type == "logs") { try { Process.Start("explorer.exe", "\"" + Path.Combine(data, "logs") + "\""); } catch { } return; }
      // 更新（12-03）：内核在数据目录 data\update\ 里下好、核对过 SHA-256 的安装包。只认那个目录里 yusho-pc-<版本>.exe 这个名字（别的路径一律不跑）。
      // 静默装到现在这个目录（安装包会先关掉这里的 YuSho 和内核），装完它自己再打开新版
      if (type == "update-install") {
        var p = m.ContainsKey("path") ? Convert.ToString(m["path"]) : "";
        var dir = Path.GetFullPath(Path.Combine(data, "data", "update")) + Path.DirectorySeparatorChar;
        string full; try { full = Path.GetFullPath(p); } catch { return; }
        if (!full.StartsWith(dir, StringComparison.OrdinalIgnoreCase) || !System.Text.RegularExpressions.Regex.IsMatch(Path.GetFileName(full), @"^yusho-pc-\d+\.\d+\.\d+\.exe$") || !File.Exists(full)) { Log("更新：安装包路径不对，没装：" + p); return; }
        try {
          Log("更新：运行 " + Path.GetFileName(full));
          Process.Start(new ProcessStartInfo(full, "/S \"/D=" + Paths.Base.TrimEnd('\\') + "\"") { UseShellExecute = true, WorkingDirectory = Path.GetDirectoryName(full) }); // 路径里可能有空格（Program Files）：整个 /D= 加引号
          Quit();
        } catch (Exception e) { Log("更新：安装包没运行起来：" + e.Message); }
        return;
      }
      if (type == "quit") { Quit(); return; }
      // 我的手机（12-03）：把文件发给手机。网页拿不到文件的真实路径，所以拖进来的文件由界面用 postMessageWithAdditionalObjects 交给这里取路径；
      // “选文件”用系统的选文件框。只回路径（只要文件，文件夹不要），真正发不发由内核决定
      if (type == "files-drop") {
        var got = new List<string>(); int dirs = 0;
        if (a.AdditionalObjects != null) foreach (var o in a.AdditionalObjects) { var f = o as CoreWebView2File; if (f == null) continue; if (File.Exists(f.Path)) got.Add(f.Path); else if (Directory.Exists(f.Path)) dirs++; }
        PostFiles(m.ContainsKey("to") ? Convert.ToString(m["to"]) : "", got, dirs); return;
      }
      if (type == "pick-files") {
        using (var d = new OpenFileDialog { Multiselect = true, Title = "选要发给手机的文件", CheckFileExists = true }) { if (d.ShowDialog(this) == DialogResult.OK) PostFiles(m.ContainsKey("to") ? Convert.ToString(m["to"]) : "", new List<string>(d.FileNames), 0); }
        return;
      }
      // 在资源管理器里显示（选中这个文件）；只开资源管理器，不运行文件
      if (type == "reveal") {
        var p = m.ContainsKey("path") ? Convert.ToString(m["path"]) : "";
        try {
          var full = Path.GetFullPath(p);
          if (File.Exists(full)) Process.Start("explorer.exe", "/select,\"" + full + "\"");
          else if (Directory.Exists(full)) Process.Start("explorer.exe", "\"" + full + "\"");
        } catch { }
        return;
      }
    }

    void PostFiles(string to, List<string> paths, int dirs) {
      Post("{\"type\":\"files\",\"to\":" + Json(to) + ",\"dirs\":" + dirs + ",\"paths\":" + new JavaScriptSerializer().Serialize(paths) + "}");
    }

    static string Cut(string s, int n) { return s.Length > n ? s.Substring(0, n - 1) + "…" : s; }
    static string Json(string s) { return new JavaScriptSerializer().Serialize(s); }

    void Post(string json) { try { if (web.CoreWebView2 != null && ready) web.CoreWebView2.PostWebMessageAsJson(json); } catch { } }
    void PostShell() {
      Post("{\"type\":\"shell\",\"version\":" + Json(Info.Shown) + ",\"autostart\":" + (prefs.Autostart ? "true" : "false") + ",\"tray\":" + (prefs.Tray ? "true" : "false") + ",\"traycount\":" + (prefs.TrayCount ? "true" : "false") + "}");
    }

    [DllImport("user32.dll")] static extern bool FlashWindowEx(ref FLASHWINFO f);
    [StructLayout(LayoutKind.Sequential)] struct FLASHWINFO { public uint cbSize; public IntPtr hwnd; public uint dwFlags; public uint uCount; public uint dwTimeout; }
    void Flash() {
      if (!Visible || ContainsFocus) return;
      var f = new FLASHWINFO(); f.cbSize = (uint)Marshal.SizeOf(f); f.hwnd = Handle; f.dwFlags = 3 | 12; f.uCount = 3; f.dwTimeout = 0; // 任务栏按钮闪到用户点开为止
      FlashWindowEx(ref f);
    }

    // ── 窗口 ──
    void ShowMain() {
      if (!Visible) { ShowInTaskbar = true; Show(); }
      if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
      Activate(); BringToFront();
    }

    protected override void OnFormClosing(FormClosingEventArgs e) {
      if (!quitting && prefs.Tray && (e.CloseReason == CloseReason.UserClosing || e.CloseReason == CloseReason.None)) { // 点 X、任务栏右键“关闭窗口”：留在托盘；关机、任务管理器结束：真的退出
        e.Cancel = true; SaveBounds(); Hide();
        if (!toldTray) { toldTray = true; tray.ShowBalloonTip(4000, Info.Name, "鱼Sho 还在后台：手机派来的活照样在这台电脑上做。右键托盘图标可以退出。", ToolTipIcon.None); }
        return;
      }
      quitting = true; SaveBounds();
      base.OnFormClosing(e);
    }

    protected override void OnFormClosed(FormClosedEventArgs e) {
      tray.Visible = false; tray.Dispose();
      StopKernel();
      base.OnFormClosed(e);
    }

    void Quit() { quitting = true; SaveBounds(); tray.Visible = false; StopKernel(); Application.Exit(); }

    void StopKernel() {
      var k = kernel; kernel = null;
      try { if (k != null && !k.HasExited) { k.Kill(); k.WaitForExit(3000); } } catch { }
      // 子进程在“作业”里，外壳一退就一起结束
    }

    string BoundsFile { get { return Path.Combine(data, "window.txt"); } }
    void SaveBounds() {
      try { var b = WindowState == FormWindowState.Normal ? Bounds : RestoreBounds; File.WriteAllText(BoundsFile, b.X + "," + b.Y + "," + b.Width + "," + b.Height + "," + (WindowState == FormWindowState.Maximized ? 1 : 0)); } catch { }
    }
    void RestoreBounds0() {
      try {
        var p = File.ReadAllText(BoundsFile).Split(',');
        var r = new Rectangle(int.Parse(p[0]), int.Parse(p[1]), int.Parse(p[2]), int.Parse(p[3]));
        foreach (var sc in Screen.AllScreens) if (sc.WorkingArea.IntersectsWith(r)) { StartPosition = FormStartPosition.Manual; Bounds = r; break; }
        if (p.Length > 4 && p[4] == "1") WindowState = FormWindowState.Maximized;
      } catch { }
    }
  }

  // 卸载（开始菜单 / 设置 › 应用 里点“卸载”）：关掉正在跑的鱼Sho，删开始菜单和桌面的快捷方式、开机启动、卸载登记，再删安装目录。
  // 你的数据（%APPDATA%\YuSho：聊天记录、身份、DSH 的任务）默认留着，问一下要不要一起删
  static class Uninstaller {
    public static void Run(bool quiet) {
      if (!quiet && MessageBox.Show("要卸载鱼Sho 吗？", Info.Name, MessageBoxButtons.YesNo, MessageBoxIcon.Question) != DialogResult.Yes) return;
      bool wipe = !quiet && MessageBox.Show("把这台电脑上的鱼Sho 数据也删掉吗？\n\n（身份、聊天记录、DSH 的任务记录。手机上的不受影响；以后再装要重新扫码登录。）\n\n选“否”会留着，以后再装接着用。", Info.Name, MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2) == DialogResult.Yes;
      foreach (var p in Process.GetProcessesByName(Path.GetFileNameWithoutExtension(Application.ExecutablePath))) { if (p.Id != Process.GetCurrentProcess().Id) { try { p.Kill(); p.WaitForExit(5000); } catch { } } }
      Autostart.Set(false);
      Shortcuts.Remove();
      try { Registry.CurrentUser.DeleteSubKeyTree(@"Software\Microsoft\Windows\CurrentVersion\Uninstall\YuSho", false); } catch { }
      var dir = Paths.Base.TrimEnd('\\');
      var cmd = "/c timeout /t 2 /nobreak >nul & rmdir /s /q \"" + dir + "\"" + (wipe ? " & rmdir /s /q \"" + Paths.Data + "\"" : "");
      try { var psi = new ProcessStartInfo("cmd.exe", cmd); psi.CreateNoWindow = true; psi.UseShellExecute = false; psi.WorkingDirectory = Path.GetTempPath(); Process.Start(psi); } catch { }
      if (!quiet) MessageBox.Show("鱼Sho 已经卸载了。", Info.Name);
    }
  }

  static class Shortcuts {
    public static string StartMenu { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.Programs), "鱼Sho.lnk"); } }
    public static string Desktop { get { return Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.DesktopDirectory), "鱼Sho.lnk"); } }
    public static void Remove() { foreach (var f in new[] { StartMenu, Desktop }) { try { if (File.Exists(f)) File.Delete(f); } catch { } } }
  }
}
