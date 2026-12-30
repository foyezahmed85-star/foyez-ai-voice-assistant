const { app, BrowserWindow, ipcMain, safeStorage, shell, desktopCapturer, screen, clipboard, dialog } = require('electron');
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const nativeInput = require('./input-native');
// Diagnostics log so typing failures are visible, never silent.
function diag(msg){ try{ const f=path.join(app.getPath('userData'),'diagnostics.log'); fs.appendFileSync(f,new Date().toISOString()+' '+msg+'\n'); }catch{} console.log('[diag]',msg); }

const keyFile = () => path.join(app.getPath('userData'), 'gemini-key.bin');

let mainWin=null;
function createWindow() {
  const win = mainWin = new BrowserWindow({
    width: 980, height: 760, minWidth: 720, minHeight: 560,
    backgroundColor: '#05070d', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false }
  });
  win.loadFile('index.html'); win.maximize();
}


// Always put a shortcut on the Desktop + Start Menu (first run and every run check)
function ensureShortcuts(){
  if (process.platform !== 'win32') return;
  const exe = process.execPath.replace(/'/g,"''");
  const script = `
$ws = New-Object -ComObject WScript.Shell
foreach ($dir in @([Environment]::GetFolderPath('Desktop'), (Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'))) {
  $lnk = Join-Path $dir 'Foyez AI Voice Assistant.lnk'
  $s = $ws.CreateShortcut($lnk)
  $s.TargetPath = '${exe}'
  $s.WorkingDirectory = Split-Path '${exe}'
  $s.Description = 'Foyez AI Voice Assistant - created by Foyez Ahmed'
  $s.Save()
}`;
  execFile('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-Command',script],{windowsHide:true},()=>{});
}

app.whenReady().then(()=>{ ensureShortcuts(); createWindow(); ensureInputHelper(); diag('startup input status: '+nativeInput.status()); });
ipcMain.handle('input:status', () => nativeInput.status() + ' | helper: ' + helperLog);
app.on('window-all-closed', () => app.quit());

ipcMain.handle('key:get', () => {
  try {
    const data = fs.readFileSync(keyFile());
    return safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(data) : data.toString('utf8');
  } catch { return ''; }
});
ipcMain.handle('key:set', (_e, key) => {
  const data = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(key) : Buffer.from(key, 'utf8');
  fs.writeFileSync(keyFile(), data);
  return true;
});

// Allowlist only. No delete/send/buy/install actions in this prototype.
const APPS = {
  notepad: ['notepad.exe', []],
  calculator: ['calc.exe', []],
  paint: ['mspaint.exe', []],
  explorer: ['explorer.exe', []],
  chrome: ['cmd.exe', ['/c', 'start', '', 'chrome']],
  youtube: null,
  google: null
};
ipcMain.handle('app:open', async (_e, name) => {
  const key = String(name || '').toLowerCase();
  if (key === 'youtube') { await shell.openExternal('https://www.youtube.com'); return 'YouTube opened'; }
  if (key === 'google') { await shell.openExternal('https://www.google.com'); return 'Google opened'; }
  const target = APPS[key];
  if (!target) return 'That app is not on the allowed list yet';
  return await new Promise(resolve => {
    execFile(target[0], target[1], { windowsHide: true }, err => resolve(err ? 'Could not open it: ' + err.message : key + ' opened'));
  });
});


// --- Computer control (prototype 0.2) ---
function runPowerShell(script, timeoutMs) {
  return new Promise(resolve => {
    execFile('powershell.exe', ['-NoProfile','-ExecutionPolicy','Bypass','-Command',script],
      { windowsHide:true, timeout:timeoutMs||15000 }, (err, stdout) => {
        const out = String(stdout||'').trim();
        if (err) return resolve('Error: '+err.message+(out?' | '+out:''));
        resolve(out || 'OK');
      });
  });
}
// Real Unicode keystroke typing via user32 SendInput (KEYEVENTF_UNICODE).
// Types exact text incl. Bangla into the focused field; no clipboard, no Ctrl+V.
const PS_TYPE = `
Add-Type @"
using System; using System.Runtime.InteropServices; using System.Text;
public class TypeCtl {
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")] public static extern void mouse_event(uint f,uint x,uint y,uint d,IntPtr e);
 [DllImport("user32.dll")] public static extern uint SendInput(uint n, INPUT[] inputs, int size);
 [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll", CharSet=CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
 [StructLayout(LayoutKind.Sequential)] public struct INPUTK { public uint type; public KEYBDINPUT ki; public uint pad1; public uint pad2; }
 [StructLayout(LayoutKind.Sequential)] public struct MOUSEINPUT { public int dx; public int dy; public uint mouseData; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
 [StructLayout(LayoutKind.Sequential)] public struct INPUTM { public uint type; public MOUSEINPUT mi; }
 [StructLayout(LayoutKind.Sequential)] public struct POINT { public int x; public int y; }
 [DllImport("user32.dll")] public static extern bool GetCursorPos(out POINT p);
 [DllImport("user32.dll")] public static extern int GetSystemMetrics(int n);
 [DllImport("user32.dll")] public static extern uint SendInput(uint n, INPUTM[] inputs, int size);
 [StructLayout(LayoutKind.Sequential)] public struct KEYBDINPUT { public ushort wVk; public ushort wScan; public uint dwFlags; public uint time; public IntPtr dwExtraInfo; }
 public static void UnicodeChar(char c){
   INPUTK[] inp = new INPUTK[2];
   inp[0].type=1; inp[0].ki.wVk=0; inp[0].ki.wScan=c; inp[0].ki.dwFlags=0x0004;
   inp[1].type=1; inp[1].ki.wVk=0; inp[1].ki.wScan=c; inp[1].ki.dwFlags=0x0004|0x0002;
   SendInput(2, inp, Marshal.SizeOf(typeof(INPUTK)));
 }
 public static void Vk(ushort vk){
   INPUTK[] inp = new INPUTK[2];
   inp[0].type=1; inp[0].ki.wVk=vk; inp[0].ki.dwFlags=0;
   inp[1].type=1; inp[1].ki.wVk=vk; inp[1].ki.dwFlags=0x0002;
   SendInput(2, inp, Marshal.SizeOf(typeof(INPUTK)));
 }
 public static void MouseAbs(int x,int y,uint flags){
   int vx=GetSystemMetrics(76), vy=GetSystemMetrics(77), vw=GetSystemMetrics(78), vh=GetSystemMetrics(79);
   INPUTM[] inp=new INPUTM[1]; inp[0].type=0;
   inp[0].mi.dx=(int)Math.Round((x-vx)*65535.0/Math.Max(1,vw-1));
   inp[0].mi.dy=(int)Math.Round((y-vy)*65535.0/Math.Max(1,vh-1));
   inp[0].mi.dwFlags=flags|0x8000|0x4000;
   SendInput(1,inp,Marshal.SizeOf(typeof(INPUTM)));
 }
 public static string ClickAt(int x,int y,bool dbl){
   MouseAbs(x,y,0x0001);
   System.Threading.Thread.Sleep(120);
   int tries=dbl?2:1;
   for(int i=0;i<tries;i++){ MouseAbs(x,y,0x0002); System.Threading.Thread.Sleep(70); MouseAbs(x,y,0x0004); System.Threading.Thread.Sleep(110); }
   POINT p; GetCursorPos(out p);
   return "Clicked at "+x+","+y+" cursor now "+p.x+","+p.y+" window: "+ForegroundTitle();
 }
 public static string ForegroundTitle(){
   StringBuilder sb = new StringBuilder(256);
   GetWindowText(GetForegroundWindow(), sb, 256);
   return sb.ToString();
 }
}
"@;`;
const PS_MOUSE = `
Add-Type -AssemblyName System.Windows.Forms; $pos=[System.Windows.Forms.Cursor]::Position; $sx=$pos.X; $sy=$pos.Y; Add-Type @"
using System; using System.Runtime.InteropServices;
public class MouseCtl {
 [DllImport("user32.dll")] public static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")] public static extern void mouse_event(uint f,uint x,uint y,uint d,IntPtr e);
}
"@;
function MoveSlow($tx,$ty){ for($i=1;$i -le 14;$i++){ $cx=[int]($sx+($tx-$sx)*$i/14); $cy=[int]($sy+($ty-$sy)*$i/14); [MouseCtl]::SetCursorPos($cx,$cy); Start-Sleep -Milliseconds 40 } };`;
let restoreTimer=null; let lastActionAt=0;
function stepAside(){
  lastActionAt=Date.now();
  if(mainWin && !mainWin.isDestroyed() && !mainWin.isMinimized()) mainWin.minimize();
  clearTimeout(restoreTimer);
  const tryRestore=()=>{
    if(!mainWin || mainWin.isDestroyed()) return;
    if(Date.now()-lastActionAt < 45000){ restoreTimer=setTimeout(tryRestore,15000); return; }
    // Restore WITHOUT taking focus: showInactive un-minimizes without activating,
    // so the browser/search box keeps keyboard focus.
    if(mainWin.isMinimized()) mainWin.showInactive();
  };
  restoreTimer=setTimeout(tryRestore,45000);
}
ipcMain.handle('window:show', async () => {
  if(mainWin && !mainWin.isDestroyed()){ clearTimeout(restoreTimer); if(mainWin.isMinimized()) mainWin.restore(); mainWin.focus(); }
  return true;
});
ipcMain.handle('screen:capture', async () => { stepAside(); await new Promise(r=>setTimeout(r,700));
  const display = screen.getPrimaryDisplay();
  const sources = await desktopCapturer.getSources({ types:['screen'], thumbnailSize:{ width:1920, height:Math.round(1920*display.size.height/display.size.width) } });
  const img = sources[0].thumbnail;
  const sz=img.getSize(); return { jpegBase64: img.toJPEG(82).toString('base64'), width: display.size.width, height: display.size.height, imageWidth:sz.width, imageHeight:sz.height, scaleFactor:display.scaleFactor };
});

// Glowing AI cursor: a bright orb with a light trail flies to the click point, then bursts
function showClickRipple(tx, ty){
  try{
    const from = screen.getCursorScreenPoint();
    const d = screen.getPrimaryDisplay().bounds;
    const win = new BrowserWindow({ x:d.x, y:d.y, width:d.width, height:d.height, transparent:true, frame:false,
      alwaysOnTop:true, skipTaskbar:true, focusable:false, resizable:false,
      webPreferences:{ contextIsolation:true, nodeIntegration:false } });
    win.setIgnoreMouseEvents(true); try{win.setContentProtection(true);}catch{}
    const html = `<!doctype html><body style="margin:0;overflow:hidden;background:transparent">
    <canvas id="c"></canvas><script>
    const c=document.getElementById('c'); c.width=innerWidth; c.height=innerHeight;
    const x=c.getContext('2d');
    const sx=${'${from.x - d.x}'}, sy=${'${from.y - d.y}'}, tx=${'${tx - d.x}'}, ty=${'${ty - d.y}'};
    const t0=performance.now(), DUR=1900; const trail=[]; const sparks=Array.from({length:26},(_,i)=>({a:i/26*6.283,r:14+((i*37)%46),sp:.6+((i*13)%10)/14}));
    function frame(now){ const p=Math.min(1,(now-t0)/DUR); const e=1-Math.pow(1-p,3);
      const cx=sx+(tx-sx)*e, cy=sy+(ty-sy)*e - Math.sin(p*Math.PI)*40;
      trail.push([cx,cy]); if(trail.length>70) trail.shift();
      x.clearRect(0,0,c.width,c.height);
      x.strokeStyle='rgba(232,121,249,.85)'; x.lineWidth=4; x.setLineDash([8,8]); x.beginPath(); x.arc(tx,ty,30+Math.sin(now/130)*7,0,7); x.stroke(); x.setLineDash([]); x.beginPath(); x.moveTo(tx-46,ty); x.lineTo(tx+46,ty); x.moveTo(tx,ty-46); x.lineTo(tx,ty+46); x.strokeStyle='rgba(103,232,249,.5)'; x.lineWidth=2; x.stroke();
      // glowing ribbon trail (own design v5.6)
      if(trail.length>2){ x.lineCap='round'; x.lineJoin='round';
        [[16,'rgba(56,189,248,.16)'],[9,'rgba(103,232,249,.30)'],[4,'rgba(232,121,249,.55)'],[1.8,'rgba(255,255,255,.9)']].forEach(([w,col])=>{
          x.strokeStyle=col; x.lineWidth=w; x.beginPath();
          trail.forEach(([px,py],i)=>{ i?x.lineTo(px,py):x.moveTo(px,py); }); x.stroke(); }); }
      trail.forEach(([px,py],i)=>{ const r=3+i*0.55, a=i/trail.length*0.75;
        const g=x.createRadialGradient(px,py,0,px,py,r*3);
        g.addColorStop(0,'rgba(103,232,249,'+a+')'); g.addColorStop(1,'rgba(232,121,249,0)');
        x.fillStyle=g; x.beginPath(); x.arc(px,py,r*3,0,7); x.fill(); });
      const g=x.createRadialGradient(cx,cy,0,cx,cy,92);
      g.addColorStop(0,'rgba(255,255,255,1)'); g.addColorStop(.25,'rgba(103,232,249,.95)');
      g.addColorStop(.6,'rgba(56,189,248,.45)'); g.addColorStop(1,'rgba(232,121,249,0)');
      x.fillStyle=g; x.beginPath(); x.arc(cx,cy,92,0,7); x.fill();
      sparks.forEach(sp=>{ const rr=sp.r+Math.sin(now/140*sp.sp+sp.a)*7; const px=cx+Math.cos(sp.a+now/900)*rr, py=cy+Math.sin(sp.a+now/900)*rr*.72; x.fillStyle='rgba(165,243,252,.85)'; x.shadowColor='#67e8f9'; x.shadowBlur=12; x.beginPath(); x.arc(px,py,2.4,0,7); x.fill(); }); x.shadowBlur=0;
      x.save(); x.translate(cx-28,cy+41); x.rotate(.6);
      x.scale(1.65,1.65); x.beginPath(); x.moveTo(0,-30); x.lineTo(20,22); x.lineTo(6,14); x.lineTo(12,34); x.lineTo(2,38); x.lineTo(-4,16); x.lineTo(-16,26); x.closePath(); const ag=x.createLinearGradient(0,-30,0,38); ag.addColorStop(0,'#ffffff'); ag.addColorStop(.55,'#a5f3fc'); ag.addColorStop(1,'#e879f9'); x.fillStyle=ag; x.shadowColor='#67e8f9'; x.shadowBlur=42; x.fill(); x.strokeStyle='#ffffff'; x.lineWidth=2.2; x.stroke(); x.restore(); x.shadowBlur=0;
      x.strokeStyle='rgba(165,243,252,.9)'; x.lineWidth=2;
      x.beginPath(); x.arc(cx,cy,13+Math.sin(now/90)*2.5,0,7); x.stroke();
      if(p>=1){ const q=Math.min(1,(now-t0-DUR)/900);
        [0,0.25,0.5].forEach(off=>{ const r2=Math.max(0,(q-off))*230; if(r2>0){
          x.strokeStyle='rgba(103,232,249,'+(1-q)+')'; x.lineWidth=5;
          x.beginPath(); x.arc(tx,ty,r2,0,7); x.stroke(); }});
        // click starburst flare
        x.save(); x.translate(tx,ty); x.rotate(q*1.4); x.strokeStyle='rgba(255,255,255,'+(1-q)+')'; x.shadowColor='#e879f9'; x.shadowBlur=24;
        for(let i=0;i<12;i++){ x.rotate(Math.PI/6); x.lineWidth=3.5*(1-q)+1; x.beginPath(); x.moveTo(18+q*30,0); x.lineTo(52+q*120,0); x.stroke(); } x.restore(); x.shadowBlur=0;
        if(q<1) setTimeout(()=>frame(performance.now()),16); return; }
      setTimeout(()=>frame(performance.now()),16); }
    frame(performance.now());
    </scr`+`ipt></body>`;
    win.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(html));
    setTimeout(()=>{ if(!win.isDestroyed()) win.close(); }, 3400);
  }catch(e){}
}


// ===== v4.2 bulletproof input: precompiled helper exe + layered fallbacks =====
// Groq consulted (free): native helper SendInput first-class, clipboard+Ctrl+V
// most reliable in Chrome, SendKeys last. Old code recompiled C# via Add-Type
// on EVERY call (slow, AMSI/AV-prone) and combo keys referenced a struct that
// did not exist (TypeCtl+INPUT) so they always failed.
const HELPER_SRC = `
using System; using System.Runtime.InteropServices; using System.Text; using System.Threading;
public class FoyezInput {
 [DllImport("user32.dll")] static extern uint SendInput(uint n, INPUT[] i, int size);
 [DllImport("user32.dll")] static extern bool SetCursorPos(int x,int y);
 [DllImport("user32.dll")] static extern bool GetCursorPos(out POINT p);
 [DllImport("user32.dll")] static extern IntPtr GetForegroundWindow();
 [DllImport("user32.dll",CharSet=CharSet.Unicode)] static extern int GetWindowText(IntPtr h,StringBuilder s,int n);
 [DllImport("user32.dll")] static extern int GetSystemMetrics(int n);
 [StructLayout(LayoutKind.Sequential)] struct POINT{public int x;public int y;}
 [StructLayout(LayoutKind.Sequential)] struct MOUSEINPUT{public int dx;public int dy;public uint mouseData;public uint dwFlags;public uint time;public IntPtr dwExtraInfo;}
 [StructLayout(LayoutKind.Sequential)] struct KEYBDINPUT{public ushort wVk;public ushort wScan;public uint dwFlags;public uint time;public IntPtr dwExtraInfo;}
 [StructLayout(LayoutKind.Explicit)] struct INPUT{ [FieldOffset(0)] public uint type; [FieldOffset(8)] public MOUSEINPUT mi; [FieldOffset(8)] public KEYBDINPUT ki; }
 static void Send(INPUT[] inp){ uint sent=SendInput((uint)inp.Length,inp,Marshal.SizeOf(typeof(INPUT))); if(sent!=inp.Length) Console.WriteLine("WARN SendInput sent "+sent+"/"+inp.Length); }
 static void Key(ushort vk,bool up){ INPUT[] i=new INPUT[1]; i[0].type=1; i[0].ki.wVk=vk; i[0].ki.dwFlags=up?2u:0u; Send(i); }
 static void Unicode(char c){ INPUT[] i=new INPUT[2];
   i[0].type=1; i[0].ki.wScan=c; i[0].ki.dwFlags=0x0004;
   i[1].type=1; i[1].ki.wScan=c; i[1].ki.dwFlags=0x0004|0x0002; Send(i); }
 static void Combo(ushort mod,ushort key){ Key(mod,false); Thread.Sleep(40); Key(key,false); Thread.Sleep(40); Key(key,true); Thread.Sleep(30); Key(mod,true); }
 static string Title(){ StringBuilder sb=new StringBuilder(512); GetWindowText(GetForegroundWindow(),sb,512); return sb.ToString(); }
 static void MouseAbs(int x,int y,uint flags){ int vx=GetSystemMetrics(76),vy=GetSystemMetrics(77),vw=GetSystemMetrics(78),vh=GetSystemMetrics(79);
   INPUT[] i=new INPUT[1]; i[0].type=0;
   i[0].mi.dx=(int)Math.Round((x-vx)*65535.0/Math.Max(1,vw-1));
   i[0].mi.dy=(int)Math.Round((y-vy)*65535.0/Math.Max(1,vh-1));
   i[0].mi.dwFlags=flags|0x8000|0x4000; Send(i); }
 static int Main(string[] args){
   if(args.Length==0) return 2;
   string cmd=args[0];
   if(cmd=="title"){ Console.WriteLine(Title()); return 0; }
   if(cmd=="click"){ int x=int.Parse(args[1]),y=int.Parse(args[2]); bool dbl=args.Length>3&&args[3]=="1";
     POINT p0; GetCursorPos(out p0);
     for(int s=1;s<=44;s++){ double t=s/44.0; double e=t<.5?2*t*t:1-Math.Pow(-2*t+2,2)/2; SetCursorPos((int)(p0.x+(x-p0.x)*e), (int)(p0.y+(y-p0.y)*e)); Thread.Sleep(38); }
     Thread.Sleep(160);
     for(int t=0;t<(dbl?2:1);t++){ MouseAbs(x,y,0x0002); Thread.Sleep(70); MouseAbs(x,y,0x0004); Thread.Sleep(130); }
     POINT p; GetCursorPos(out p);
     Console.WriteLine("Clicked at "+x+","+y+" cursor now "+p.x+","+p.y+" window: "+Title()); return 0; }
   if(cmd=="scroll"){ int amt=int.Parse(args[1]); INPUT[] i=new INPUT[1]; i[0].type=0; i[0].mi.mouseData=unchecked((uint)amt); i[0].mi.dwFlags=0x0800; Send(i); Console.WriteLine("Scrolled"); return 0; }
   if(cmd=="key"){ ushort vk=ushort.Parse(args[1]); Key(vk,false); Thread.Sleep(45); Key(vk,true); Console.WriteLine("Key sent to: "+Title()); return 0; }
   if(cmd=="combo"){ Combo(ushort.Parse(args[1]),ushort.Parse(args[2])); Console.WriteLine("Combo sent to: "+Title()); return 0; }
   if(cmd=="paste"){ Combo(0x11,0x56); Thread.Sleep(120); Console.WriteLine("Pasted into: "+Title()); return 0; }
   if(cmd=="copyall"){ Combo(0x11,0x41); Thread.Sleep(150); Combo(0x11,0x43); Thread.Sleep(200); Console.WriteLine("Copied from: "+Title()); return 0; }
   if(cmd=="unicode"){ string text=Encoding.UTF8.GetString(Convert.FromBase64String(args[1]));
     foreach(char c in text){ if(c=='\n'||c=='\r'){Key(0x0D,false);Thread.Sleep(40);Key(0x0D,true);} else if(c=='\t'){Key(0x09,false);Thread.Sleep(40);Key(0x09,true);} else Unicode(c); Thread.Sleep(14); }
     Console.WriteLine("Typed(unicode) into: "+Title()); return 0; }
   return 2;
 }
}`;
let helperExe=null, helperReady=false, helperLog='not started';
function ensureInputHelper(){
  if(process.platform!=='win32'){ helperLog='not Windows'; return; }
  try{
    const dir=path.join(app.getPath('userData'),'input-helper');
    fs.mkdirSync(dir,{recursive:true});
    const exe=path.join(dir,'foyez-input.exe'), src=path.join(dir,'FoyezInput.cs'), ver=path.join(dir,'version.txt');
    helperExe=exe;
    if(fs.existsSync(exe) && fs.existsSync(ver) && fs.readFileSync(ver,'utf8')==='4.2.0'){ helperReady=true; helperLog='helper ready (cached)'; return; }
    fs.writeFileSync(src,HELPER_SRC);
    const cscCandidates=[
      'C:\\Windows\\Microsoft.NET\\Framework64\\v4.0.30319\\csc.exe',
      'C:\\Windows\\Microsoft.NET\\Framework\\v4.0.30319\\csc.exe'];
    const csc=cscCandidates.find(c=>fs.existsSync(c));
    if(!csc){ helperLog='csc.exe not found - PowerShell fallback will be used'; return; }
    execFile(csc,['/nologo','/optimize','/out:'+exe,src],{windowsHide:true,timeout:60000},(err,so,se)=>{
      if(err){ helperLog='helper compile failed: '+(se||err.message); }
      else { helperReady=true; helperLog='helper compiled OK'; try{fs.writeFileSync(ver,'4.2.0');}catch{} }
    });
  }catch(e){ helperLog='helper setup error: '+e.message; }
}
function runHelper(args,timeoutMs){
  return new Promise(resolve=>{
    if(!helperReady||!helperExe) return resolve({ok:false,out:'helper not ready ('+helperLog+')'});
    execFile(helperExe,args,{windowsHide:true,timeout:timeoutMs||20000},(err,stdout)=>{
      const out=String(stdout||'').trim();
      resolve(err?{ok:false,out:(out||err.message)}:{ok:true,out:out||'OK'});
    });
  });
}
const sleepMs=ms=>new Promise(r=>setTimeout(r,ms));

// v5.5 glowing typing arrow: own arrow stays visible at the text box and
// flares/pulses while typing. Window is focusable:false + ignore-mouse so it
// never steals keyboard focus from the target box (NOACTIVATE equivalent).
function showTypingArrow(physX, physY){
  try{
    const dip = screen.screenToDipPoint ? screen.screenToDipPoint({x:physX,y:physY}) : {x:physX,y:physY};
    const W=250,H=250;
    const win=new BrowserWindow({x:Math.round(dip.x-W/2),y:Math.round(dip.y-H/2),width:W,height:H,
      transparent:true,frame:false,alwaysOnTop:true,skipTaskbar:true,focusable:false,resizable:false,
      webPreferences:{contextIsolation:true,nodeIntegration:false}});
    win.setIgnoreMouseEvents(true); try{win.setContentProtection(true);}catch{}
    try{ win.setAlwaysOnTop(true,'screen-saver'); }catch{}
    const html=`<!doctype html><body style="margin:0;overflow:hidden;background:transparent">
    <canvas id="c" width="250" height="250"></canvas><script>
    const x=document.getElementById('c').getContext('2d'); let flare=1;
    window.pulse=()=>{flare=1;};
    function frame(now){ flare=Math.max(.25,flare-.045);
      x.clearRect(0,0,250,250); const cx=125,cy=125;
      const pulse=.55+.45*Math.sin(now/160);
      const R=34+22*pulse+26*flare;
      const g=x.createRadialGradient(cx,cy,0,cx,cy,R*1.9);
      g.addColorStop(0,'rgba(255,255,255,'+(.75*flare+.2)+')');
      g.addColorStop(.3,'rgba(103,232,249,'+(.55*pulse+.25*flare)+')');
      g.addColorStop(.65,'rgba(56,189,248,.28)'); g.addColorStop(1,'rgba(232,121,249,0)');
      x.fillStyle=g; x.beginPath(); x.arc(cx,cy,R*1.9,0,7); x.fill();
      x.strokeStyle='rgba(165,243,252,'+(.55+.45*flare)+')'; x.lineWidth=2.5;
      x.beginPath(); x.arc(cx,cy,R,0,7); x.stroke();
      x.strokeStyle='rgba(232,121,249,'+(.35+.4*pulse)+')';
      x.beginPath(); x.arc(cx,cy,R*.68,0,7); x.stroke();
      x.save(); x.translate(cx-31,cy+45); x.rotate(.6); const sc=1.55+.28*flare; x.scale(sc,sc);
      x.beginPath(); x.moveTo(0,-30); x.lineTo(20,22); x.lineTo(6,14); x.lineTo(12,34); x.lineTo(2,38); x.lineTo(-4,16); x.lineTo(-16,26); x.closePath();
      x.fillStyle='rgba(255,255,255,.97)'; x.shadowColor='#67e8f9'; x.shadowBlur=26+30*flare; x.fill();
      x.strokeStyle='#e879f9'; x.lineWidth=3; x.stroke(); x.restore();
      setTimeout(()=>frame(performance.now()),16); }
    frame(performance.now());
    </scr`+`ipt></body>`;
    win.loadURL('data:text/html;charset=utf-8,'+encodeURIComponent(html));
    setTimeout(()=>{try{if(!win.isDestroyed())win.close();}catch{}},15000);
    let lastPulse=0;
    return {
      pulse(){ const n=Date.now(); if(n-lastPulse<70) return; lastPulse=n;
        if(!win.isDestroyed()) win.webContents.executeJavaScript('window.pulse&&window.pulse()').catch(()=>{}); },
      close(){ setTimeout(()=>{ try{ if(!win.isDestroyed()) win.close(); }catch{} },450); }
    };
  }catch(e){ return {pulse(){},close(){}}; }
}
// Serialize computer actions so click/type/key never interleave (AI advice).
let computerQueue=Promise.resolve();
function enqueueComputer(fn){ const run=()=>fn(); const p=computerQueue.then(run,run); computerQueue=p.catch(()=>{}); return p; }

// Layered typing: 1 clipboard paste, 2 unicode keystrokes, 3 SendKeys (ASCII).
// Same text retried within 90s automatically uses the NEXT method, so the
// model's screenshot-verify retry is a real second method, not a repeat.
let lastType={text:'',at:0,attempt:0};
async function typeLayered(text,clickXY,pressEnter){
  const steps=[];
  if(clickXY){
    if(nativeInput.available()){ try{ await nativeInput.glideClick(clickXY.x,clickXY.y,false); steps.push('Clicked box at '+clickXY.x+','+clickXY.y+' (koffi)'); diag('type click ok '+clickXY.x+','+clickXY.y); }catch(e){ steps.push('koffi click failed: '+e.message); diag('type click FAIL '+e.message); } }
    const c=nativeInput.available()?{ok:true,out:''}:await runHelper(['click',String(clickXY.x),String(clickXY.y),'0']);
    if(c.ok && c.out) steps.push(c.out);
    else { steps.push('helper click failed, PowerShell click'); steps.push(await runPowerShell(PS_MOUSE+`MoveSlow ${clickXY.x} ${clickXY.y}; Start-Sleep -Milliseconds 200; `+PS_TYPE+`Write-Output ([TypeCtl]::ClickAt(${clickXY.x},${clickXY.y},$false))`)); }
    // Timely focus gate (Groq/OpenRouter): poll foreground/cursor, settle, verify.
    if(nativeInput.available()){
      let title='', pos=null, waited=0;
      while(waited<1000){
        await sleepMs(100); waited+=100;
        title=nativeInput.foregroundTitle(); pos=nativeInput.cursorPos();
        const cursorOk=!pos||(Math.abs(pos.x-clickXY.x)<=8&&Math.abs(pos.y-clickXY.y)<=8);
        if(cursorOk && !/Foyez AI Voice Assistant/i.test(title) && waited>=300) break;
      }
      if(pos && (Math.abs(pos.x-clickXY.x)>8||Math.abs(pos.y-clickXY.y)>8)){
        steps.push('Cursor off target ('+pos.x+','+pos.y+' vs '+clickXY.x+','+clickXY.y+'), clicking centre again');
        try{ await nativeInput.glideClick(clickXY.x,clickXY.y,false); }catch{}
        await sleepMs(350); pos=nativeInput.cursorPos(); title=nativeInput.foregroundTitle();
      }
      if(pos) steps.push('Cursor verified at '+pos.x+','+pos.y+' (target '+clickXY.x+','+clickXY.y+')');
      if(/Foyez AI Voice Assistant/i.test(title)){ steps.push('WARNING: assistant window was in front, stepping aside and clicking box again');
        stepAside(); await sleepMs(700);
        try{ await nativeInput.glideClick(clickXY.x,clickXY.y,false); }catch{}
        await sleepMs(500); title=nativeInput.foregroundTitle(); }
      await sleepMs(120); // focus-settle pause before first keystroke
      steps.push('Box clicked and focused, now typing into: '+(title||'(unknown window)'));
      try{ await nativeInput.combo(0x11,0x41); await sleepMs(120); nativeInput.keyTap(0x2E); await sleepMs(150); steps.push('Cleared old text in box (Ctrl+A, Delete)'); }catch{}
    } else await sleepMs(500);
  }
  const titleR=nativeInput.available()?{ok:true,out:nativeInput.foregroundTitle()}:await runHelper(['title']);
  steps.push('Foreground window: '+(titleR.ok?titleR.out:'(unknown - '+titleR.out+')'));
  const now=Date.now();
  const attempt=(lastType.text===text && now-lastType.at<90000)?Math.min(3,lastType.attempt+1):1;
  lastType={text,at:now,attempt};
  const method=['','clipboard paste (Ctrl+V)','unicode keystrokes','SendKeys'][attempt];
  steps.push('Typing method '+attempt+'/3: '+method);
  const fgBefore=nativeInput.available()?nativeInput.foregroundTitle():'';
  const typingArrow=clickXY?showTypingArrow(clickXY.x,clickXY.y):{pulse(){},close(){}};
  typingArrow.pulse();
  const arrowTicker=setInterval(()=>typingArrow.pulse(),180);
  if(attempt===1){
    let oldClip=''; try{ oldClip=clipboard.readText(); }catch{}
    clipboard.writeText(text);
    await sleepMs(120);
    let r=nativeInput.available()?await nativeInput.combo(0x11,0x56).then(()=>({ok:true,out:'Pasted (koffi Ctrl+V) into: '+nativeInput.foregroundTitle()})).catch(e=>({ok:false,out:e.message})):await runHelper(['paste']);
    if(!r.ok){ steps.push('helper paste failed ('+r.out+'), PowerShell Ctrl+V');
      r={out:await runPowerShell(PS_KEYBD+'[KeyBd]::keybd_event(0x11,0,0,[IntPtr]::Zero); Start-Sleep -Milliseconds 60; [KeyBd]::keybd_event(0x56,0,0,[IntPtr]::Zero); Start-Sleep -Milliseconds 60; [KeyBd]::keybd_event(0x56,0,2,[IntPtr]::Zero); [KeyBd]::keybd_event(0x11,0,2,[IntPtr]::Zero); Write-Output "Pasted via PowerShell"')}; }
    steps.push(r.out);
    await sleepMs(350);
    try{ if(oldClip) setTimeout(()=>{try{clipboard.writeText(oldClip);}catch{}},600); }catch{}
  } else if(attempt===2){
    const b64=Buffer.from(text,'utf8').toString('base64');
    let r=nativeInput.available()?await nativeInput.typeUnicode(text,()=>typingArrow.pulse()).then(()=>({ok:true,out:'Typed(unicode koffi) into: '+nativeInput.foregroundTitle()})).catch(e=>({ok:false,out:e.message})):await runHelper(['unicode',b64],20000+text.length*50);
    if(!r.ok){ steps.push('helper unicode failed ('+r.out+'), PowerShell unicode');
      r={out:await runPowerShell(PS_TYPE+`
$text = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String('${b64}'))
foreach ($ch in $text.ToCharArray()) {
  if ($ch -eq "\`n" -or $ch -eq "\`r") { [TypeCtl]::Vk(0x0D) }
  elseif ($ch -eq "\`t") { [TypeCtl]::Vk(0x09) }
  else { [TypeCtl]::UnicodeChar($ch) }
  Start-Sleep -Milliseconds 14
}
Write-Output ('Typed(unicode PS) into: ' + [TypeCtl]::ForegroundTitle())`,20000+text.length*50)}; }
    steps.push(r.out);
  } else {
    const esc=text.replace(/([+^%~(){}[\]])/g,'{$1}').replace(/'/g,"''");
    steps.push(await runPowerShell(`$ws=New-Object -ComObject WScript.Shell; $ws.SendKeys('${esc}'); Write-Output 'Sent via SendKeys'`));
  }
  clearInterval(arrowTicker); typingArrow.pulse(); typingArrow.close();
  if(nativeInput.available()&&fgBefore){ const fgAfter=nativeInput.foregroundTitle();
    steps.push(fgAfter===fgBefore?'Foreground stayed on target window while typing':'WARNING foreground changed while typing: '+fgBefore+' -> '+fgAfter+' (verify with see_screen, undo+retry if wrong place)'); }
  if(pressEnter){ await sleepMs(300);
    let r=nativeInput.available()?(()=>{try{nativeInput.keyTap(13);return{ok:true,out:'Enter (koffi)'}}catch(e){return{ok:false,out:e.message}}})():await runHelper(['key','13']);
    if(!r.ok) r={out:await runPowerShell(PS_KEYBD+'[KeyBd]::keybd_event(0x0D,0,0,[IntPtr]::Zero); [KeyBd]::keybd_event(0x0D,0,2,[IntPtr]::Zero); Write-Output "Enter pressed"')};
    steps.push('Enter: '+r.out);
  }
  steps.push('Now call see_screen to VERIFY the text/search appeared. If the box is still EMPTY, call type_text again with the same text and centre - it will automatically use the next method ('+(attempt<3?attempt+1:'none left, tell Foyez honestly typing failed')+').');
  return steps.join(' | ');
}
const PS_KEYBD=`
Add-Type @"
using System; using System.Runtime.InteropServices;
public class KeyBd { [DllImport("user32.dll")] public static extern void keybd_event(byte v, byte s, uint f, IntPtr e); }
"@;`;

ipcMain.handle('computer:action', (_e, action) => enqueueComputer(async () => { stepAside(); await new Promise(r=>setTimeout(r,500));
  if (action && (action.type==='click'||action.type==='double_click'||action.type==='type')) { const d=screen.getPrimaryDisplay().bounds; const cur=screen.getCursorScreenPoint(); showClickRipple(typeof action.x==='number'?d.x+action.x*d.width:cur.x, typeof action.y==='number'?d.y+action.y*d.height:cur.y); }
  const disp = screen.getPrimaryDisplay(); const d = { width: Math.round(disp.size.width*disp.scaleFactor), height: Math.round(disp.size.height*disp.scaleFactor) };
  if (action.type === 'click' || action.type === 'double_click') {
    const x = Math.round(Math.max(0,Math.min(1,action.x)) * d.width);
    const y = Math.round(Math.max(0,Math.min(1,action.y)) * d.height);
    if(nativeInput.available()){ try{ await nativeInput.glideClick(x,y,action.type==='double_click');
      await sleepMs(150); let pos=nativeInput.cursorPos();
      if(pos&&(Math.abs(pos.x-x)>8||Math.abs(pos.y-y)>8)){ diag('click off target '+pos.x+','+pos.y+' vs '+x+','+y+', retrying centre');
        await nativeInput.glideClick(x,y,action.type==='double_click'); await sleepMs(150); pos=nativeInput.cursorPos(); }
      diag('click ok '+x+','+y);
      return 'Clicked at '+x+','+y+' (koffi) cursor '+(pos?pos.x+','+pos.y:'unknown')+' window: '+nativeInput.foregroundTitle()+'. Now call see_screen to VERIFY.'; }catch(e){ diag('click FAIL '+e.message); } }
    const r = await runHelper(['click',String(x),String(y),action.type==='double_click'?'1':'0']);
    if (r.ok) return r.out;
    const dbl = action.type === 'double_click' ? '$true' : '$false';
    return 'Helper click failed ('+r.out+'), PowerShell: ' + await runPowerShell(PS_MOUSE + `MoveSlow ${x} ${y}; Start-Sleep -Milliseconds 200; ` + PS_TYPE + `Write-Output ([TypeCtl]::ClickAt(${x},${y},${dbl}))`);
  }
  if (action.type === 'scroll') {
    const amt = Math.max(-1200, Math.min(1200, Math.round(action.amount || -600)));
    if(nativeInput.available()){ try{ nativeInput.scroll(amt); await sleepMs(350); return 'Scrolled '+(amt<0?'down':'up')+' (koffi) in: '+nativeInput.foregroundTitle()+'. Now call see_screen to VERIFY new content before clicking.'; }catch(e){ diag('scroll FAIL '+e.message); } }
    const rs = await runHelper(['scroll',String(amt)]);
    if (rs.ok) return rs.out;
    return runPowerShell(PS_MOUSE + `[MouseCtl]::mouse_event(0x0800,0,0,${amt},[IntPtr]::Zero);`);
  }
  if (action.type === 'type') {
    const text = String(action.text || '').slice(0, 1000);
    if (!text) return 'Nothing to type';
    let clickXY=null;
    if (typeof action.x === 'number' && typeof action.y === 'number')
      clickXY={ x:Math.round(Math.max(0,Math.min(1,action.x))*d.width), y:Math.round(Math.max(0,Math.min(1,action.y))*d.height) };
    return await typeLayered(text, clickXY, !!action.press_enter);
  }
  if (action.type === 'minimize' || action.type === 'restore_window') {
    // Win+Down minimises foreground window; Win+Up restores/maximises. Verify after.
    const before=nativeInput.available()?nativeInput.foregroundTitle():'';
    if(nativeInput.available()){ try{ await nativeInput.combo(0x5B, action.type==='minimize'?0x28:0x26); await sleepMs(450);
      return (action.type==='minimize'?'Minimised':'Restored')+' window "'+before+'". Foreground now: '+nativeInput.foregroundTitle()+'. Now call see_screen to VERIFY the chain step worked before the next step.'; }catch(e){ diag('minimize FAIL '+e.message); } }
    const r=await runHelper(['combo','91',action.type==='minimize'?'40':'38']);
    return (r.ok?'Window '+(action.type==='minimize'?'minimised':'restored')+' (helper). ':'Minimise failed: '+r.out+' ')+'Now call see_screen to VERIFY.';
  }
  if (action.type === 'key') {
    const vk = { enter:0x0D, tab:0x09, escape:0x1B, space:0x20, backspace:0x08, up:0x26, down:0x28, left:0x25, right:0x27 };
    const combo = { 'ctrl+s':[0x11,0x53], 'ctrl+c':[0x11,0x43], 'ctrl+v':[0x11,0x56], 'ctrl+a':[0x11,0x41], 'ctrl+z':[0x11,0x5A], 'alt+tab':[0x12,0x09] };
    const name = String(action.key||'').toLowerCase();
    if (vk[name]) { if(nativeInput.available()){ try{ nativeInput.keyTap(vk[name]); return 'Key sent (koffi) to: '+nativeInput.foregroundTitle(); }catch(e){ diag('key FAIL '+e.message); } } const r=await runHelper(['key',String(vk[name])]); if(r.ok) return r.out;
      return runPowerShell(PS_KEYBD + `[KeyBd]::keybd_event(${vk[name]},0,0,[IntPtr]::Zero); [KeyBd]::keybd_event(${vk[name]},0,2,[IntPtr]::Zero); Write-Output 'Key sent'`); }
    if (combo[name]) { const [mod, key] = combo[name];
      if(nativeInput.available()){ try{ await nativeInput.combo(mod,key); return 'Combo sent (koffi)'; }catch(e){ diag('combo FAIL '+e.message); } } const r=await runHelper(['combo',String(mod),String(key)]); if(r.ok) return r.out;
      return runPowerShell(PS_KEYBD + `[KeyBd]::keybd_event(${mod},0,0,[IntPtr]::Zero); Start-Sleep -Milliseconds 60; [KeyBd]::keybd_event(${key},0,0,[IntPtr]::Zero); Start-Sleep -Milliseconds 60; [KeyBd]::keybd_event(${key},0,2,[IntPtr]::Zero); [KeyBd]::keybd_event(${mod},0,2,[IntPtr]::Zero); Write-Output 'Key sent'`); }
    return 'That key is not on the allowed list';
  }
  return 'Unknown action';
}));



// Settings self-test: open Notepad, type a test line, read it back via
// Ctrl+A/Ctrl+C + clipboard. Honest pass/fail per method.
ipcMain.handle('typing:selftest', async () => {
  if (process.platform !== 'win32') return { ok:false, msg:'Typing test only works on Windows' };
  ensureInputHelper();
  const line = 'Foyez AI Voice Assistant typing test ' + new Date().toLocaleTimeString();
  const steps = ['Input: ' + nativeInput.status(), 'Helper: ' + helperLog]; diag('selftest start: '+nativeInput.status());
  stepAside();
  await new Promise(resolve => execFile('notepad.exe', [], { windowsHide:false }, () => resolve()));
  await sleepMs(2200);
  const t = await runHelper(['title']);
  steps.push('Foreground: ' + (t.ok ? t.out : '(unknown)'));
  if (t.ok && !/notepad/i.test(t.out)) steps.push('WARNING: Notepad may not be in front - click Notepad then test again');
  lastType = { text:'', at:0, attempt:0 };
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await typeLayered(line + ' (method ' + attempt + ')', null, true);
    steps.push(res.split(' | ').slice(0,3).join(' | '));
    await sleepMs(500);
    let r = nativeInput.available()?await nativeInput.combo(0x11,0x41).then(()=>sleepMs(150)).then(()=>nativeInput.combo(0x11,0x43)).then(()=>sleepMs(200)).then(()=>({ok:true})).catch(e=>({ok:false,out:e.message})):await runHelper(['copyall']);
    if (!r.ok) { await runPowerShell(PS_KEYBD + '[KeyBd]::keybd_event(0x11,0,0,[IntPtr]::Zero); [KeyBd]::keybd_event(0x41,0,0,[IntPtr]::Zero); [KeyBd]::keybd_event(0x41,0,2,[IntPtr]::Zero); Start-Sleep -Milliseconds 150; [KeyBd]::keybd_event(0x43,0,0,[IntPtr]::Zero); [KeyBd]::keybd_event(0x43,0,2,[IntPtr]::Zero); [KeyBd]::keybd_event(0x11,0,2,[IntPtr]::Zero);'); await sleepMs(400); }
    let clip = ''; try { clip = clipboard.readText(); } catch {}
    if (clip.includes('Foyez AI Voice Assistant typing test')) {
      if (mainWin && !mainWin.isDestroyed()) { clearTimeout(restoreTimer); mainWin.restore(); mainWin.focus(); }
      return { ok:true, method:attempt, msg:'Typing WORKS (method ' + attempt + ': ' + (attempt===1?'clipboard paste':'unicode keystrokes') + ') — test line found in Notepad. ' + steps.join(' · ') };
    }
    steps.push('Method ' + attempt + ' read-back: not found');
    if(nativeInput.available()){ try{nativeInput.keyTap(35);}catch{} } else await runHelper(['key','35']);
    await sleepMs(300);
  }
  if (mainWin && !mainWin.isDestroyed()) { clearTimeout(restoreTimer); mainWin.restore(); mainWin.focus(); }
  return { ok:false, msg:'Typing FAILED both methods. ' + steps.join(' · ') + ' — check: Notepad in front? Antivirus blocking? Tell Muse this exact message.' };
});



const KEY_SITES = {
  gemini: 'https://aistudio.google.com/apikey',
  groq: 'https://console.groq.com/keys',
  openrouter: 'https://openrouter.ai/keys',
  cerebras: 'https://cloud.cerebras.ai/platform/api-keys',
  mistral: 'https://console.mistral.ai/api-keys',
  huggingface: 'https://huggingface.co/settings/tokens',
  nvidia: 'https://build.nvidia.com/',
  cohere: 'https://dashboard.cohere.com/api-keys',
  sambanova: 'https://cloud.sambanova.ai/apis',
  zai: 'https://z.ai/manage-apikey/apikey-list',
  ollama: 'https://ollama.com/download',
  gmail:'https://mail.google.com/', calendar:'https://calendar.google.com/', whatsapp:'https://web.whatsapp.com/', telegram:'https://web.telegram.org/', drive:'https://drive.google.com/', youtube:'https://www.youtube.com/', facebook:'https://www.facebook.com/',
  // AI Tools panel (free-tier websites, open in browser)
  geminichat:'https://gemini.google.com/', chatgpt:'https://chatgpt.com/', claude:'https://claude.ai/',
  deepseek:'https://chat.deepseek.com/', perplexity:'https://www.perplexity.ai/', poe:'https://poe.com/',
  copilot:'https://copilot.microsoft.com/', mistralchat:'https://chat.mistral.ai/', hfchat:'https://huggingface.co/chat/',
  groqchat:'https://console.groq.com/', openrouterchat:'https://openrouter.ai/chat',
  leonardo:'https://app.leonardo.ai/', kling:'https://klingai.com/', pixverse:'https://app.pixverse.ai/',
  hailuo:'https://hailuoai.video/', runway:'https://app.runwayml.com/', pika:'https://pika.art/',
  luma:'https://lumalabs.ai/dream-machine', vidnoz:'https://www.vidnoz.com/', viggle:'https://viggle.ai/',
  dreamina:'https://dreamina.capcut.com/', flow:'https://labs.google/fx/tools/flow',
  gamma:'https://gamma.app/', canva:'https://www.canva.com/', elevenlabs:'https://elevenlabs.io/',
  removebg:'https://www.remove.bg/', photopea:'https://www.photopea.com/', opusclip:'https://www.opus.pro/',
  napkin:'https://www.napkin.ai/', replit:'https://replit.com/', bolt:'https://bolt.new/', lovable:'https://lovable.dev/'
};
ipcMain.handle('site:open', async (_e, name) => {
  const url = KEY_SITES[String(name||'').toLowerCase()];
  if (!url) return 'Unknown site';
  await shell.openExternal(url);
  return 'Opened';
});


// --- Local facilities (0.4) ---
const http = require('http');
ipcMain.handle('ollama:chat', async (_e, { model, prompt }) => {
  return await new Promise(resolve => {
    const body = JSON.stringify({ model: model || 'qwen2.5:3b', stream:false, messages:[{role:'user',content:String(prompt||'').slice(0,4000)}] });
    const req = http.request({ host:'127.0.0.1', port:11434, path:'/api/chat', method:'POST', headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(body)}, timeout:120000 }, res => {
      let data=''; res.on('data',c=>data+=c); res.on('end',()=>{
        try { resolve(JSON.parse(data).message?.content || 'Local model uttor dey ni'); }
        catch { resolve('Local model-er uttor bojha gelo na'); }
      });
    });
    req.on('error', () => resolve('__NO_OLLAMA__'));
    req.on('timeout', () => { req.destroy(); resolve('Local model beshi somoy nichhe'); });
    req.end(body);
  });
});
ipcMain.handle('system:action', async (_e, action) => {
  const vk = { volume_up:0xAF, volume_down:0xAE, mute:0xAD, play_pause:0xB3, next_track:0xB0, prev_track:0xB1 };
  if (vk[action]) {
    return runPowerShell(`Add-Type @"
using System; using System.Runtime.InteropServices;
public class KeyCtl { [DllImport("user32.dll")] public static extern void keybd_event(byte v, byte s, uint f, IntPtr e); }
"@; [KeyCtl]::keybd_event(${vk[action]},0,0,[IntPtr]::Zero); [KeyCtl]::keybd_event(${vk[action]},0,2,[IntPtr]::Zero);`);
  }
  if (action === 'screenshot_save') {
    const sources = await desktopCapturer.getSources({ types:['screen'], thumbnailSize:{width:1920,height:1200} });
    const dir = path.join(app.getPath('pictures'), 'FoyezAI');
    fs.mkdirSync(dir, { recursive:true });
    const file = path.join(dir, 'screenshot-' + Date.now() + '.png');
    fs.writeFileSync(file, sources[0].thumbnail.toPNG());
    return 'Screenshot saved: ' + file;
  }
  if (action === 'brightness_up' || action === 'brightness_down') {
    const delta = action === 'brightness_up' ? 20 : -20;
    return runPowerShell(`$m = Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightness; $cur = $m.CurrentBrightness; $new = [Math]::Max(0,[Math]::Min(100,$cur + (${delta}))); (Get-CimInstance -Namespace root/WMI -ClassName WmiMonitorBrightnessMethods).WmiSetBrightness(1,$new); Write-Output $new`);
  }
  const SETTINGS_PAGES={open_settings:'ms-settings:',open_bluetooth:'ms-settings:bluetooth',open_display:'ms-settings:display',open_sound:'ms-settings:sound',open_wifi:'ms-settings:network-wifi',open_apps:'ms-settings:appsfeatures',open_personalization:'ms-settings:personalization',open_accounts:'ms-settings:yourinfo',open_update:'ms-settings:windowsupdate',open_battery:'ms-settings:batterysaver'};
  if (SETTINGS_PAGES[action]) { stepAside(); await shell.openExternal(SETTINGS_PAGES[action]); return 'Opened '+action.replace('open_','')+' settings'; }
  if (action === 'open_pictures') { await shell.openPath(app.getPath('pictures')); return 'Pictures folder opened'; }
  if (action === 'open_documents') { await shell.openPath(app.getPath('documents')); return 'Documents folder opened'; }
  if (action === 'open_downloads') { await shell.openPath(app.getPath('downloads')); return 'Downloads folder opened'; }
  return 'Unknown system action';
});
ipcMain.handle('note:save', async (_e, text) => {
  const dir = path.join(app.getPath('documents'), 'FoyezAI');
  fs.mkdirSync(dir, { recursive:true });
  const file = path.join(dir, 'notes.txt');
  fs.appendFileSync(file, new Date().toLocaleString() + ' - ' + String(text||'').slice(0,2000) + '\n');
  return 'Note saved in Documents/FoyezAI/notes.txt';
});


// --- Multi-AI connections + profile (0.6) ---
const https = require('https');
const AI_PROVIDERS = {
  groq:{url:'https://api.groq.com/openai/v1/chat/completions',model:'llama-3.3-70b-versatile'},
  openrouter:{url:'https://openrouter.ai/api/v1/chat/completions',model:'meta-llama/llama-3.3-70b-instruct:free'},
  cerebras:{url:'https://api.cerebras.ai/v1/chat/completions',model:'llama-3.3-70b'},
  mistral:{url:'https://api.mistral.ai/v1/chat/completions',model:'mistral-small-latest'},
  sambanova:{url:'https://api.sambanova.ai/v1/chat/completions',model:'Meta-Llama-3.3-70B-Instruct'},
  nvidia:{url:'https://integrate.api.nvidia.com/v1/chat/completions',model:'meta/llama-3.3-70b-instruct'}
};
function aiKeyFile(name){ return path.join(app.getPath('userData'), 'ai-'+name+'.bin'); }
ipcMain.handle('ai:savekey', async (_e,{name,key})=>{
  if(name==='gemini'){ const d=safeStorage.isEncryptionAvailable()?safeStorage.encryptString(String(key)):Buffer.from(String(key)); fs.writeFileSync(keyFile(),d); return 'Gemini connected'; }
  if(!AI_PROVIDERS[name]) return 'Unknown AI';
  const data = safeStorage.isEncryptionAvailable()? safeStorage.encryptString(String(key)) : Buffer.from(String(key));
  fs.writeFileSync(aiKeyFile(name), data); return name+' connected';
});
ipcMain.handle('ai:status', async ()=>{
  const out={gemini:fs.existsSync(keyFile())}; for(const n of Object.keys(AI_PROVIDERS)) out[n]=fs.existsSync(aiKeyFile(n)); return out;
});
function readAiKey(name){ const raw=fs.readFileSync(aiKeyFile(name)); return safeStorage.isEncryptionAvailable()? safeStorage.decryptString(raw): raw.toString(); }
ipcMain.handle('ai:ask', async (_e,{name,prompt})=>{
  const prov=AI_PROVIDERS[name]; if(!prov||!fs.existsSync(aiKeyFile(name))) return '__NOT_CONNECTED__';
  const body=JSON.stringify({model:prov.model,messages:[{role:'user',content:String(prompt).slice(0,4000)}]});
  return await new Promise(resolve=>{
    const u=new URL(prov.url);
    const req=https.request({hostname:u.hostname,path:u.pathname,method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+readAiKey(name),'Content-Length':Buffer.byteLength(body)},timeout:60000},res=>{
      let d='';res.on('data',c=>d+=c);res.on('end',()=>{try{resolve(JSON.parse(d).choices[0].message.content)}catch{resolve('__ERROR__')}});
    });
    req.on('error',()=>resolve('__ERROR__')); req.on('timeout',()=>{req.destroy();resolve('__ERROR__')}); req.end(body);
  });
});

// v5.0: quota fallback — try connected free providers in order, friendly errors
function askProvider(name,prompt){
  const prov=AI_PROVIDERS[name];
  if(!prov||!fs.existsSync(aiKeyFile(name))) return Promise.resolve(null);
  const body=JSON.stringify({model:prov.model,messages:[
    {role:'system',content:'You are Foyez AI Voice Assistant, created by Foyez Ahmed (Bangladeshi, lives in Germany). Reply short and warm in the language of the question (Bangla/Hindi/English).'},
    {role:'user',content:String(prompt).slice(0,4000)}]});
  return new Promise(resolve=>{
    const u=new URL(prov.url);
    const req=https.request({hostname:u.hostname,path:u.pathname,method:'POST',
      headers:{'Content-Type':'application/json','Authorization':'Bearer '+readAiKey(name),'Content-Length':Buffer.byteLength(body)},timeout:45000},
      res=>{ let d='';res.on('data',c=>d+=c);res.on('end',()=>{
        if(res.statusCode===429) return resolve({quota:true});
        try{ const t=JSON.parse(d).choices[0].message.content; resolve(t?{text:t}:null); }catch{ resolve(null); }
      }); });
    req.on('error',()=>resolve(null)); req.on('timeout',()=>{req.destroy();resolve(null);}); req.end(body);
  });
}

// v5.1: Gemini text model auto-discovery + multi-model fallback (own implementation).
// Discovers usable flash models for the user's key, tries next on 404/429/500/503.
let geminiTextModels = null;
function httpsJson(method, url, headers, bodyObj){
  return new Promise(resolve=>{
    const u=new URL(url);
    const body=bodyObj?JSON.stringify(bodyObj):null;
    const req=https.request({hostname:u.hostname,path:u.pathname+u.search,method,
      headers:{'Content-Type':'application/json',...(headers||{}),...(body?{'Content-Length':Buffer.byteLength(body)}:{})},timeout:45000},
      res=>{ let d='';res.on('data',c=>{if(d.length<500000)d+=c;});res.on('end',()=>{
        let j={}; try{j=d?JSON.parse(d):{};}catch{}
        resolve({status:res.statusCode,json:j});
      }); });
    req.on('error',()=>resolve({status:0,json:{}}));
    req.on('timeout',()=>{req.destroy();resolve({status:0,json:{}});});
    req.end(body||undefined);
  });
}
function readGeminiKey(){
  const raw=fs.readFileSync(keyFile());
  return safeStorage.isEncryptionAvailable()?safeStorage.decryptString(raw):raw.toString();
}
async function discoverGeminiTextModels(key){
  if(geminiTextModels) return geminiTextModels;
  const r=await httpsJson('GET','https://generativelanguage.googleapis.com/v1beta/models?pageSize=1000',{'x-goog-api-key':key});
  if(r.status<200||r.status>=300) return [];
  const found=(r.json.models||[])
    .filter(m=>Array.isArray(m.supportedGenerationMethods)&&m.supportedGenerationMethods.includes('generateContent'))
    .map(m=>String(m.name||'').replace(/^models\//,''))
    .filter(n=>/^gemini-[\d.]+-flash(-lite)?$/.test(n))
    .sort((a,b)=>{
      const lite=(a.includes('lite')?1:0)-(b.includes('lite')?1:0);
      if(lite) return lite;
      const ver=n=>parseFloat((n.match(/^gemini-([\d.]+)-/)||[])[1]||'0');
      return ver(b)-ver(a);
    });
  geminiTextModels=found;
  return found;
}
async function askGeminiText(prompt){
  if(!fs.existsSync(keyFile())) return null;
  let key; try{ key=readGeminiKey(); }catch{ return null; }
  if(!key) return null;
  const models=(await discoverGeminiTextModels(key)).slice(0,4);
  if(!models.length) return null;
  let sawQuota=false;
  for(const model of models){
    const r=await httpsJson('POST',
      'https://generativelanguage.googleapis.com/v1beta/models/'+encodeURIComponent(model)+':generateContent',
      {'x-goog-api-key':key},
      {systemInstruction:{parts:[{text:'You are Foyez AI Voice Assistant, created by Foyez Ahmed (Bangladeshi, lives in Germany). Reply short and warm in the language of the question (Bangla/Hindi/English).'}]},
       contents:[{role:'user',parts:[{text:String(prompt).slice(0,4000)}]}]});
    if(r.status>=200&&r.status<300){
      const parts=r.json?.candidates?.[0]?.content?.parts||[];
      const text=parts.map(p=>p.text||'').join('').trim();
      if(text) return {text,model};
      continue;
    }
    if(r.status===429) sawQuota=true;
    if([404,429,500,503].includes(r.status)){ geminiTextModels=null; continue; }
    return sawQuota?{quota:true}:null;
  }
  return sawQuota?{quota:true}:null;
}

ipcMain.handle('ai:askfallback', async (_e,{prompt})=>{
  let sawQuota=false, sawAny=false;
  // v5.1: Gemini text first (auto-discovered flash models, fallback across models),
  // then the other free providers below.
  try{
    const g=await askGeminiText(prompt);
    if(g&&g.text) return {ok:true,provider:'gemini ('+g.model+')',text:g.text};
    if(g&&g.quota){ sawQuota=true; sawAny=true; }
  }catch{}
  for(const name of ['groq','cerebras','openrouter','mistral','sambanova','nvidia']){
    if(!fs.existsSync(aiKeyFile(name))) continue;
    sawAny=true;
    const r=await askProvider(name,prompt);
    if(r&&r.text) return {ok:true,provider:name,text:r.text};
    if(r&&r.quota) sawQuota=true;
  }
  return {ok:false,msg: !sawAny
    ? 'No backup AI connected yet. Open Plugins and connect a free Groq/Cerebras/OpenRouter key — then this works even when Gemini free limit finishes.'
    : sawQuota ? 'All connected free AIs have finished their free limit for now. Please wait a little and try again — your keys are fine.'
    : 'Backup AIs did not answer. Check internet, then test each key in Plugins.'};
});
ipcMain.handle('profile:save', async (_e,profile)=>{
  fs.writeFileSync(path.join(app.getPath('userData'),'profile.json'), JSON.stringify(profile||{}));
  return 'Profile saved';
});
ipcMain.handle('profile:load', async ()=>{
  try{ return JSON.parse(fs.readFileSync(path.join(app.getPath('userData'),'profile.json'),'utf8')); }catch{ return null; }
});
ipcMain.handle('facebook:open', async (_e,url)=>{
  const u=String(url||'').trim();
  await shell.openExternal(/^https:\/\/(www\.|m\.)?facebook\.com\//.test(u)? u : 'https://www.facebook.com/');
  return 'Facebook opened';
});

// --- v4: provider test/disconnect (incl. Gemini), persistent memory, cloud sync ---
function providerKeyExists(name){ return name==='gemini' ? fs.existsSync(keyFile()) : fs.existsSync(aiKeyFile(name)); }
ipcMain.handle('ai:disconnect', async (_e,name)=>{
  try{ fs.unlinkSync(name==='gemini'?keyFile():aiKeyFile(name)); }catch{}
  return 'Disconnected';
});
ipcMain.handle('ai:test', async (_e,name)=>{
  if(!providerKeyExists(name)) return {ok:false,msg:'Not connected — add a key first'};
  const https2=require('https');
  let url, headers={};
  if(name==='gemini'){
    const raw=fs.readFileSync(keyFile());
    const key=safeStorage.isEncryptionAvailable()?safeStorage.decryptString(raw):raw.toString();
    url='https://generativelanguage.googleapis.com/v1beta/models?key='+encodeURIComponent(key);
  } else {
    const prov=AI_PROVIDERS[name]; if(!prov) return {ok:false,msg:'Unknown provider'};
    url=prov.url.replace('/chat/completions','/models');
    headers={Authorization:'Bearer '+readAiKey(name)};
  }
  return await new Promise(resolve=>{
    const req=https2.get(url,{headers,timeout:20000},res=>{
      res.resume(); res.on('end',()=>{
        if(res.statusCode>=200&&res.statusCode<300) return resolve({ok:true,msg:'Connected — key is valid (test uses the cheap models list, no quota used)'});
        if(res.statusCode===429) return resolve({ok:false,msg:'Key is VALID, but free limit is finished for now (quota). Wait for reset or use another free AI below — no need to make a new key.'});
        if(res.statusCode===400||res.statusCode===401||res.statusCode===403) return resolve({ok:false,msg:'Key looks INVALID (HTTP '+res.statusCode+'). Copy the full key again from the provider website.'});
        resolve({ok:false,msg:'Test failed (HTTP '+res.statusCode+') — check internet and try again'});
      });
    });
    req.on('error',e=>resolve({ok:false,msg:'Test failed — no internet? '+e.message}));
    req.on('timeout',()=>{req.destroy();resolve({ok:false,msg:'Test timed out'});});
  });
});
const memoryFile=()=>path.join(app.getPath('userData'),'memory.json');
function readMemory(){ try{ return JSON.parse(fs.readFileSync(memoryFile(),'utf8')); }catch{ return {conversations:[]}; } }
ipcMain.handle('memory:load', async ()=>readMemory());
ipcMain.handle('memory:save', async (_e,m)=>{
  const clean={conversations:Array.isArray(m?.conversations)?m.conversations.slice(-200):[]};
  fs.writeFileSync(memoryFile(),JSON.stringify(clean)); return true;
});
ipcMain.handle('memory:clear', async ()=>{ try{fs.unlinkSync(memoryFile());}catch{} return true; });
const cloudFile=()=>path.join(app.getPath('userData'),'cloud-memory.bin');
ipcMain.handle('cloud:saveconfig', async (_e,c)=>{
  const data=safeStorage.isEncryptionAvailable()?safeStorage.encryptString(JSON.stringify(c||{})):Buffer.from(JSON.stringify(c||{}));
  fs.writeFileSync(cloudFile(),data); return true;
});
ipcMain.handle('cloud:loadconfig', async ()=>{
  try{ const raw=fs.readFileSync(cloudFile());
    const cfg=JSON.parse(safeStorage.isEncryptionAvailable()?safeStorage.decryptString(raw):raw.toString());
    return {url:cfg.url||'', hasKey:!!cfg.key}; }catch{ return {url:'',hasKey:false}; }
});
ipcMain.handle('cloud:sync', async ()=>{
  let cfg; try{ const raw=fs.readFileSync(cloudFile());
    cfg=JSON.parse(safeStorage.isEncryptionAvailable()?safeStorage.decryptString(raw):raw.toString());
  }catch{ return {ok:false,msg:'Cloud not set up yet'}; }
  if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(cfg.url||'')||!cfg.key)
    return {ok:false,msg:'Enter a valid Supabase project URL and anon key first'};
  const https2=require('https');
  const body=JSON.stringify({payload:readMemory()});
  const u=new URL(cfg.url.replace(/\/$/,'')+'/rest/v1/foyez_memory');
  return await new Promise(resolve=>{
    const req=https2.request({hostname:u.hostname,path:u.pathname,method:'POST',
      headers:{'Content-Type':'application/json','apikey':cfg.key,'Authorization':'Bearer '+cfg.key,'Prefer':'return=minimal','Content-Length':Buffer.byteLength(body)},timeout:30000},
      res=>{ let d='';res.on('data',c=>d+=c);res.on('end',()=>resolve(res.statusCode>=200&&res.statusCode<300
        ? {ok:true,msg:'Synced to your cloud memory'}
        : {ok:false,msg:'Sync failed (HTTP '+res.statusCode+') — check the foyez_memory table and anon insert policy'})); });
    req.on('error',e=>resolve({ok:false,msg:'Sync failed — '+e.message}));
    req.on('timeout',()=>{req.destroy();resolve({ok:false,msg:'Sync timed out'});});
    req.end(body);
  });
});

// --- v4.1: Windows notifications + real email connect (IMAP app password) ---
const { Notification } = require('electron');
ipcMain.handle('notify', async (_e, { title, body }) => {
  try {
    if (Notification.isSupported()) new Notification({ title: String(title||'Foyez AI Voice Assistant').slice(0,80), body: String(body||'').slice(0,240) }).show();
    return 'Notification shown';
  } catch (e) { return 'Notification failed: ' + e.message; }
});
const emailFile = () => path.join(app.getPath('userData'), 'email-config.bin');
const EMAIL_HOSTS = { gmail:'imap.gmail.com', outlook:'outlook.office365.com', yahoo:'imap.mail.yahoo.com' };
ipcMain.handle('email:save', async (_e, cfg) => {
  const clean = { provider: EMAIL_HOSTS[cfg?.provider] ? cfg.provider : 'gmail',
    address: String(cfg?.address||'').trim().slice(0,200), password: String(cfg?.password||'') };
  const data = safeStorage.isEncryptionAvailable() ? safeStorage.encryptString(JSON.stringify(clean)) : Buffer.from(JSON.stringify(clean));
  fs.writeFileSync(emailFile(), data);
  try{ startEmailWatch(); }catch{}
  return 'Email saved on this laptop';
});
ipcMain.handle('email:status', async () => {
  try { const raw = fs.readFileSync(emailFile());
    const cfg = JSON.parse(safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString());
    return { connected: !!(cfg.address && cfg.password), address: cfg.address||'', provider: cfg.provider||'gmail' };
  } catch { return { connected:false, address:'', provider:'gmail' }; }
});
ipcMain.handle('email:disconnect', async () => { try{ fs.unlinkSync(emailFile()); }catch{} clearInterval(emailTimer); return 'Email disconnected'; });
ipcMain.handle('email:check', async () => {
  let cfg;
  try { const raw = fs.readFileSync(emailFile());
    cfg = JSON.parse(safeStorage.isEncryptionAvailable() ? safeStorage.decryptString(raw) : raw.toString());
  } catch { return { ok:false, msg:'Email not connected yet — add your email and app password first' }; }
  if (!cfg.address || !cfg.password) return { ok:false, msg:'Email not connected yet' };
  const tls = require('tls');
  const host = EMAIL_HOSTS[cfg.provider] || 'imap.gmail.com';
  const esc = v => String(v).replace(/\\/g,'\\\\').replace(/"/g,'\\"');
  return await new Promise(resolve => {
    let buf = '', stage = 0, done = false;
    const finish = r => { if (!done) { done = true; try{ sock.end(); }catch{} resolve(r); } };
    const sock = tls.connect(993, host, { servername: host }, () => {});
    sock.setTimeout(20000, () => finish({ ok:false, msg:'Email check timed out — check internet' }));
    sock.on('error', e => finish({ ok:false, msg:'Email check failed: ' + e.message }));
    sock.on('data', chunk => {
      buf += chunk.toString('utf8');
      if (stage === 0 && buf.includes('* OK')) { stage = 1; buf=''; sock.write(`a LOGIN "${esc(cfg.address)}" "${esc(cfg.password)}"\r\n`); }
      else if (stage === 1 && /^a (OK|NO|BAD)/m.test(buf)) {
        if (!/^a OK/m.test(buf)) return finish({ ok:false, msg:'Login refused — for Gmail use an App Password (not your normal password), with 2-Step Verification on' });
        stage = 2; buf=''; sock.write('b SELECT INBOX\r\n');
      }
      else if (stage === 2 && /^b (OK|NO|BAD)/m.test(buf)) {
        const m = buf.match(/\* (\d+) EXISTS/);
        sock.write('c LOGOUT\r\n');
        finish({ ok:true, msg:'Email connected' + (m ? ' — ' + m[1] + ' messages in inbox' : ''), count: m ? Number(m[1]) : null });
      }
    });
  });
});

// --- v4.1.1: website, custom plugins, free connectors, email watch ---
ipcMain.handle('website:open', async () => {
  const file = path.join(__dirname, 'website.html');
  if (!fs.existsSync(file)) return 'Website file missing';
  const err = await shell.openPath(file);
  return err ? 'Could not open website: ' + err : 'Website opened';
});
const pluginsFile = () => path.join(app.getPath('userData'), 'custom-plugins.bin');
function readPlugins(){ try{ const raw=fs.readFileSync(pluginsFile());
  return JSON.parse(safeStorage.isEncryptionAvailable()?safeStorage.decryptString(raw):raw.toString()); }catch{ return []; } }
function writePlugins(list){ const data=safeStorage.isEncryptionAvailable()?safeStorage.encryptString(JSON.stringify(list)):Buffer.from(JSON.stringify(list));
  fs.writeFileSync(pluginsFile(),data); }
ipcMain.handle('plugin:list', async () => readPlugins().map(p=>({id:p.id,name:p.name,url:p.url,hasKey:!!p.key})));
ipcMain.handle('plugin:add', async (_e,p) => {
  const name=String(p?.name||'').trim().slice(0,60), url=String(p?.url||'').trim().slice(0,300), key=String(p?.key||'');
  if(!name || !/^https:\/\//i.test(url)) return {ok:false,msg:'Enter a name and an https:// API URL'};
  const list=readPlugins(); const id='plug-'+Date.now();
  list.push({id,name,url:url.replace(/\/$/,''),key}); writePlugins(list);
  return {ok:true,msg:'Custom plugin added: '+name,id};
});
ipcMain.handle('plugin:delete', async (_e,id) => { writePlugins(readPlugins().filter(p=>p.id!==id)); return 'Plugin removed'; });
function httpsGetJson(url, headers){
  return new Promise(resolve=>{
    const req=https.get(url,{headers:{'User-Agent':'FoyezAIVoiceAssistant/4.1.1',...(headers||{})},timeout:20000},res=>{
      let d='';res.on('data',c=>{if(d.length<200000)d+=c;});res.on('end',()=>resolve({status:res.statusCode,body:d}));
    });
    req.on('error',e=>resolve({status:0,body:e.message}));
    req.on('timeout',()=>{req.destroy();resolve({status:0,body:'timed out'});});
  });
}
ipcMain.handle('plugin:test', async (_e,id) => {
  const p=readPlugins().find(x=>x.id===id); if(!p) return {ok:false,msg:'Plugin not found'};
  const headers=p.key?{Authorization:'Bearer '+p.key}:{};
  let r=await httpsGetJson(p.url+'/models',headers);
  if(r.status===404) r=await httpsGetJson(p.url,headers);
  return (r.status>=200&&r.status<300) ? {ok:true,msg:'Connected — test passed'} :
    {ok:false,msg:'Test failed (HTTP '+r.status+') — check URL/key'};
});
ipcMain.handle('free:test', async (_e,name) => {
  if(name==='weather'){
    const r=await httpsGetJson('https://api.open-meteo.com/v1/forecast?latitude=51.61&longitude=7.19&current=temperature_2m,weather_code');
    try{ const j=JSON.parse(r.body); if(j.current) return {ok:true,msg:'Weather connected — Recklinghausen '+j.current.temperature_2m+'°C now'}; }catch{}
    return {ok:false,msg:'Weather test failed — check internet'};
  }
  if(name==='search'){
    const r=await httpsGetJson('https://api.duckduckgo.com/?q=Foyez+AI+Voice+Assistant&format=json&no_html=1');
    return (r.status>=200&&r.status<300) ? {ok:true,msg:'Web search connected — test passed'} : {ok:false,msg:'Web search test failed — check internet'};
  }
  return {ok:false,msg:'Unknown free connector'};
});

// Email watch: poll IMAP every 2 min; announce only genuinely new mail (UIDNEXT tracking, persisted).
const emailWatchFile = () => path.join(app.getPath('userData'), 'email-watch.json');
function readEmailCfg(){ try{ const raw=fs.readFileSync(emailFile());
  return JSON.parse(safeStorage.isEncryptionAvailable()?safeStorage.decryptString(raw):raw.toString()); }catch{ return null; } }
function imapInbox(cfg){
  const tls=require('tls'); const host=EMAIL_HOSTS[cfg.provider]||'imap.gmail.com';
  const esc=v=>String(v).replace(/\\/g,'\\\\').replace(/"/g,'\\"');
  return new Promise(resolve=>{
    let buf='',stage=0,done=false,count=null,uidNext=null,headers='';
    const finish=r=>{ if(!done){done=true;try{sock.end();}catch{}resolve(r);} };
    const sock=tls.connect(993,host,{servername:host},()=>{});
    sock.setTimeout(25000,()=>finish({ok:false,msg:'timed out'}));
    sock.on('error',e=>finish({ok:false,msg:e.message}));
    sock.on('data',chunk=>{ buf+=chunk.toString('utf8');
      if(stage===0&&buf.includes('* OK')){stage=1;buf='';sock.write(`a LOGIN "${esc(cfg.address)}" "${esc(cfg.password)}"\r\n`);}
      else if(stage===1&&/^a (OK|NO|BAD)/m.test(buf)){
        if(!/^a OK/m.test(buf)) return finish({ok:false,msg:'login refused'});
        stage=2;buf='';sock.write('b SELECT INBOX\r\n');}
      else if(stage===2&&/^b (OK|NO|BAD)/m.test(buf)){
        const m=buf.match(/\* (\d+) EXISTS/); count=m?Number(m[1]):null;
        const u=buf.match(/UIDNEXT (\d+)/i); uidNext=u?Number(u[1]):null;
        if(uidNext&&uidNext>1){stage=3;buf='';sock.write(`c UID FETCH ${uidNext-1} (BODY.PEEK[HEADER.FIELDS (FROM SUBJECT)])\r\n`);}
        else{sock.write('d LOGOUT\r\n');finish({ok:true,count,uidNext,from:'',subject:''});}}
      else if(stage===3&&/^c (OK|NO|BAD)/m.test(buf)){
        headers=buf; sock.write('d LOGOUT\r\n');
        const from=(headers.match(/^From:\s*(.+)$/im)||[])[1]||'';
        const subject=(headers.match(/^Subject:\s*(.+)$/im)||[])[1]||'';
        finish({ok:true,count,uidNext,from:from.trim().slice(0,120),subject:subject.trim().slice(0,160)});}
    });
  });
}
let emailTimer=null;
async function emailWatchTick(){
  const cfg=readEmailCfg(); if(!cfg||!cfg.address||!cfg.password) return;
  const r=await imapInbox(cfg); if(!r.ok||!r.uidNext) return;
  let seen={}; try{ seen=JSON.parse(fs.readFileSync(emailWatchFile(),'utf8')); }catch{}
  const isNew = seen.uidNext && r.uidNext>seen.uidNext;
  fs.writeFileSync(emailWatchFile(),JSON.stringify({uidNext:r.uidNext,count:r.count,checkedAt:new Date().toISOString()}));
  if(isNew && mainWin && !mainWin.isDestroyed())
    mainWin.webContents.send('email:new',{from:r.from,subject:r.subject,count:r.count});
}
function startEmailWatch(){ clearInterval(emailTimer); emailWatchTick(); emailTimer=setInterval(emailWatchTick,120000); }
app.whenReady().then(()=>setTimeout(startEmailWatch,4000));

// ===== v5.2 File Help: pick a text/PDF file, extract text locally =====
function extractPdfText(buf){
  const zlib=require('zlib'); let out='';
  const s=buf.toString('latin1');
  const re=/stream\r?\n([\s\S]*?)\r?\nendstream/g; let m;
  while((m=re.exec(s))&&out.length<60000){
    let data=Buffer.from(m[1],'latin1');
    try{ data=zlib.inflateSync(data); }catch{ try{ data=zlib.inflateRawSync(data); }catch{} }
    const t=data.toString('latin1');
    const tj=/\(((?:\\.|[^\\()])*)\)\s*Tj/g; let x;
    while((x=tj.exec(t))) out+=x[1].replace(/\\([()\\])/g,'$1').replace(/\\n/g,' ')+' ';
    const arr=/\[((?:\([^)]*\)|-?[\d.]+\s*)+)\]\s*TJ/g;
    while((x=arr.exec(t))){ const parts=x[1].match(/\(((?:\\.|[^\\()])*)\)/g)||[]; out+=parts.map(p=>p.slice(1,-1).replace(/\\([()\\])/g,'$1')).join('')+' '; }
    if(t.includes('BT')) out+='\n';
  }
  return out.replace(/[ \t]+/g,' ').trim();
}
ipcMain.handle('file:pick', async () => {
  try{
    const r=await dialog.showOpenDialog(mainWin,{title:'Choose a file to read',properties:['openFile'],
      filters:[{name:'Documents',extensions:['txt','md','csv','json','log','pdf']}]});
    if(r.canceled||!r.filePaths.length) return {ok:false,msg:'No file chosen.'};
    const fp=r.filePaths[0], name=path.basename(fp), ext=path.extname(fp).toLowerCase();
    const st=fs.statSync(fp);
    if(st.size>15*1024*1024) return {ok:false,msg:'File is too big (over 15 MB). Please choose a smaller file.'};
    let text='';
    if(ext==='.pdf'){ text=extractPdfText(fs.readFileSync(fp)); if(text.length<20) return {ok:false,msg:'Could not read text from this PDF (it may be a scanned photo PDF).'}; }
    else text=fs.readFileSync(fp,'utf8');
    text=text.slice(0,30000);
    diag('file:pick '+name+' chars='+text.length);
    return {ok:true,name,text,chars:text.length};
  }catch(e){ return {ok:false,msg:'Could not read that file: '+e.message}; }
});

// v5.2 click-precision test: intended vs actual cursor position + display mapping
ipcMain.handle('click:test', async () => {
  const disp=screen.getPrimaryDisplay();
  const phys={width:Math.round(disp.size.width*disp.scaleFactor),height:Math.round(disp.size.height*disp.scaleFactor)};
  const lines=['Display '+disp.size.width+'x'+disp.size.height+' DIP, scale '+disp.scaleFactor+', physical '+phys.width+'x'+phys.height+', screenshot 1600 wide'];
  if(process.platform!=='win32'||!nativeInput.available()) return {ok:false,msg:lines.join(' · ')+' — click test only works on Windows with koffi ready.'};
  stepAside(); await sleepMs(600);
  for(const [fx,fy,label] of [[0.5,0.5,'centre'],[0.25,0.25,'top-left quarter'],[0.75,0.75,'bottom-right quarter']]){
    const tx=Math.round(fx*phys.width), ty=Math.round(fy*phys.height);
    showClickRipple(disp.bounds.x+fx*disp.bounds.width, disp.bounds.y+fy*disp.bounds.height);
    try{ await nativeInput.glideClick(tx,ty,false); }catch(e){ lines.push(label+': glide failed '+e.message); continue; }
    await sleepMs(250);
    const pos=nativeInput.cursorPos();
    lines.push(label+': intended '+tx+','+ty+' actual '+(pos?pos.x+','+pos.y:'?')+(pos&&Math.abs(pos.x-tx)<=3&&Math.abs(pos.y-ty)<=3?' ✓ exact':' ⚠ off by '+(pos?Math.abs(pos.x-tx)+','+Math.abs(pos.y-ty):'?')));
  }
  diag('click test: '+lines.join(' | '));
  if(mainWin&&!mainWin.isDestroyed()){ clearTimeout(restoreTimer); mainWin.restore(); mainWin.focus(); }
  return {ok:true,msg:lines.join(' · ')};
});

// ===== v5.3 weather/news/music/reminders/telegram/update =====
async function fetchJson(url){ const r=await fetch(url,{signal:AbortSignal.timeout(20000)}); if(!r.ok) throw new Error('HTTP '+r.status); return r.json(); }
ipcMain.handle('weather:get', async (_e,city)=>{
  try{ city=String(city||'Recklinghausen').trim()||'Recklinghausen';
    const g=await fetchJson('https://geocoding-api.open-meteo.com/v1/search?name='+encodeURIComponent(city)+'&count=1');
    const place=g.results&&g.results[0]; if(!place) return {ok:false,msg:'City not found: '+city};
    const w=await fetchJson('https://api.open-meteo.com/v1/forecast?latitude='+place.latitude+'&longitude='+place.longitude+'&current=temperature_2m,relative_humidity_2m,weather_code,wind_speed_10m&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto');
    const codes={0:'clear sky',1:'mostly clear',2:'partly cloudy',3:'cloudy',45:'fog',51:'light drizzle',61:'rain',63:'rain',65:'heavy rain',71:'snow',80:'rain showers',95:'thunderstorm'};
    const c=w.current,d=w.daily;
    return {ok:true,msg:place.name+': '+Math.round(c.temperature_2m)+'°C, '+(codes[c.weather_code]||'weather code '+c.weather_code)+', humidity '+c.relative_humidity_2m+'%, wind '+Math.round(c.wind_speed_10m)+' km/h. Today max '+Math.round(d.temperature_2m_max[0])+'°C, min '+Math.round(d.temperature_2m_min[0])+'°C, rain chance '+(d.precipitation_probability_max[0]??'-')+'%.'};
  }catch(e){ return {ok:false,msg:'Weather failed: '+e.message}; }
});
ipcMain.handle('news:get', async ()=>{
  try{ let xml='';
    for(const feed of ['https://feeds.bbci.co.uk/news/world/rss.xml','https://rss.dw.com/rdf/rss-en-world','https://www.tagesschau.de/xml/rss2']){
      try{ const r=await fetch(feed,{signal:AbortSignal.timeout(15000)}); if(r.ok){ xml=await r.text(); if(xml.includes('<item>')) break; } }catch{} }
    const items=[...xml.matchAll(/<item>[\s\S]*?<title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/title>/g)].slice(0,6).map(m=>m[1].trim());
    if(!items.length) return {ok:false,msg:'No headlines found right now.'};
    return {ok:true,msg:'Top headlines: '+items.map((t,i)=>(i+1)+'. '+t).join('  '),items};
  }catch(e){ return {ok:false,msg:'News failed: '+e.message}; }
});
ipcMain.handle('music:open', async (_e,o)=>{
  const q=encodeURIComponent(String(o&&o.query||'').trim()||'popular songs');
  const url=(o&&o.source==='spotify')?('https://open.spotify.com/search/'+q):('https://www.youtube.com/results?search_query='+q);
  await shell.openExternal(url); return 'Opened music search: '+decodeURIComponent(q);
});
// Reminders persisted
const remFile=()=>path.join(app.getPath('userData'),'reminders.json');
const readRem=()=>{ try{return JSON.parse(fs.readFileSync(remFile(),'utf8'))}catch{return[]} };
const writeRem=r=>{ try{fs.writeFileSync(remFile(),JSON.stringify(r))}catch{} };
ipcMain.handle('rem:add', async (_e,r)=>{
  const mins=Math.max(1,Math.min(10080,Number(r&&r.minutes)||10));
  const item={id:Date.now(),text:String(r&&r.text||'Reminder').slice(0,200),at:Date.now()+mins*60000};
  const all=readRem(); all.push(item); writeRem(all);
  return {ok:true,msg:'Reminder set: "'+item.text+'" in '+mins+' minutes ('+new Date(item.at).toLocaleTimeString()+')',item};
});
ipcMain.handle('rem:list', async ()=>readRem().filter(r=>r.at>Date.now()).sort((a,b)=>a.at-b.at));
ipcMain.handle('rem:cancel', async (_e,id)=>{ writeRem(readRem().filter(r=>r.id!==id)); return {ok:true,msg:'Reminder cancelled'}; });
setInterval(()=>{ const now=Date.now(); const all=readRem(); const due=all.filter(r=>r.at<=now);
  if(due.length){ writeRem(all.filter(r=>r.at>now));
    for(const r of due){ try{ const {Notification}=require('electron'); if(Notification.isSupported()) new Notification({title:'⏰ Reminder',body:r.text}).show(); }catch{}
      if(mainWin&&!mainWin.isDestroyed()) mainWin.webContents.send('rem:fire',r); } }
},20000);
// Telegram bot: announcements + phone remote commands
const tgFile=()=>path.join(app.getPath('userData'),'telegram.bin');
function readTg(){ try{ const raw=fs.readFileSync(tgFile()); return JSON.parse(safeStorage.isEncryptionAvailable()?safeStorage.decryptString(raw):raw.toString()); }catch{ return null; } }
function writeTg(v){ try{ const s=JSON.stringify(v); fs.writeFileSync(tgFile(),safeStorage.isEncryptionAvailable()?safeStorage.encryptString(s):Buffer.from(s)); }catch{} }
let tgTimer=null,tgOffset=0;
async function tgApi(token,method,body){ const r=await fetch('https://api.telegram.org/bot'+token+'/'+method,{method:body?'POST':'GET',headers:{'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(30000)}); return r.json(); }
async function tgPoll(){ const cfg=readTg(); if(!cfg||!cfg.token) return;
  try{ const j=await tgApi(cfg.token,'getUpdates?timeout=0&offset='+tgOffset);
    for(const u of (j.result||[])){ tgOffset=u.update_id+1; const m=u.message; if(!m||!m.text) continue;
      if(!cfg.chatId){ cfg.chatId=m.chat.id; writeTg(cfg);
        await tgApi(cfg.token,'sendMessage',{chat_id:m.chat.id,text:'✅ Paired with Foyez AI Voice Assistant. Send me commands like: open youtube / weather / remind me in 10 minutes to drink tea'}); }
      if(m.chat.id!==cfg.chatId) continue;
      if(mainWin&&!mainWin.isDestroyed()) mainWin.webContents.send('tg:message',{text:m.text,from:(m.from&&m.from.first_name)||'Telegram'});
    } }catch(e){ diag('telegram poll fail '+e.message); }
}
function startTg(){ clearInterval(tgTimer); tgPoll(); tgTimer=setInterval(tgPoll,8000); }
ipcMain.handle('tg:save', async (_e,token)=>{ token=String(token||'').trim();
  if(!token) return {ok:false,msg:'Paste your bot token first.'};
  try{ const me=await tgApi(token,'getMe'); if(!me.ok) return {ok:false,msg:'Telegram refused this token. Check @BotFather token.'};
    writeTg({token,chatId:null,bot:me.result.username}); startTg();
    return {ok:true,msg:'Connected to @'+me.result.username+'. Now open Telegram and send /start to your bot to pair your phone.'};
  }catch(e){ return {ok:false,msg:'Telegram connect failed: '+e.message}; }
});
ipcMain.handle('tg:status', async ()=>{ const c=readTg(); return c?{ok:true,msg:'Connected to @'+(c.bot||'bot')+(c.chatId?' · phone paired ✓':' · send /start to your bot to pair')}:{ok:false,msg:'Telegram not connected'}; });
ipcMain.handle('tg:off', async ()=>{ try{fs.unlinkSync(tgFile());}catch{} clearInterval(tgTimer); return {ok:true,msg:'Telegram disconnected'}; });
app.whenReady().then(()=>setTimeout(startTg,5000));
// v5.6 send design/file to client — ONLY called after Foyez confirms in renderer.
ipcMain.handle('tg:sendphoto', async (_e,o)=>{
  const cfg=readTg(); const file=String(o&&o.file||''); const caption=String(o&&o.caption||'').slice(0,900);
  if(!cfg||!cfg.token) return {ok:false,msg:'Telegram is not connected. Connect it in Connection panel first.'};
  if(!cfg.chatId) return {ok:false,msg:'Telegram phone not paired yet. Send /start to your bot first.'};
  if(!file||!fs.existsSync(file)) return {ok:false,msg:'Design file not found: '+file};
  try{
    const fd=new FormData();
    fd.append('chat_id',String(cfg.chatId)); if(caption) fd.append('caption',caption);
    fd.append('photo',new Blob([fs.readFileSync(file)],{type:'image/jpeg'}),path.basename(file));
    const r=await fetch('https://api.telegram.org/bot'+cfg.token+'/sendPhoto',{method:'POST',body:fd,signal:AbortSignal.timeout(60000)});
    const j=await r.json();
    return j.ok?{ok:true,msg:'Design sent to your paired Telegram chat.'}:{ok:false,msg:'Telegram refused: '+JSON.stringify(j).slice(0,200)};
  }catch(e){ return {ok:false,msg:'Telegram send failed: '+e.message}; }
});
ipcMain.handle('design:openfolder', async (_e,file)=>{
  try{ const dir=path.dirname(String(file||'')); if(dir&&fs.existsSync(dir)){ await shell.openPath(dir); return {ok:true,msg:'Opened folder: '+dir}; } }catch(e){ return {ok:false,msg:e.message}; }
  return {ok:false,msg:'Folder not found'};
});
// Auto-update check (notify only, never silent install)
ipcMain.handle('upd:check', async (_e,url)=>{
  url=String(url||'').trim();
  if(!url) return {ok:false,msg:'No update URL set yet. When the app is published on GitHub, paste the Releases API URL here (https://api.github.com/repos/OWNER/REPO/releases/latest).'};
  try{ const j=await fetchJson(url); const latest=String(j.tag_name||j.name||'').replace(/^v/i,'');
    const cur=app.getVersion();
    const newer=latest&&latest.localeCompare(cur,undefined,{numeric:true})>0;
    const asset=(j.assets||[]).find(a=>/\.zip$/i.test(a.name||''));
    return {ok:true,msg:newer?('🎉 New version '+latest+' is available (you have '+cur+').'):('You have the latest version ('+cur+').'),latest,url:j.html_url||url,assetUrl:newer&&asset?asset.browser_download_url:''};
  }catch(e){ return {ok:false,msg:'Update check failed: '+e.message}; }
});

// ===== v5.4 prayer / currency / system / screenshot / clipboard =====
ipcMain.handle('prayer:get', async (_e,city)=>{
  city=String(city||'Recklinghausen').trim()||'Recklinghausen';
  try{
    let j;
    try{ j=await fetchJson('https://api.aladhan.com/v1/timingsByCity?city='+encodeURIComponent(city)+'&country=Germany&method=3'); }
    catch{ j=await fetchJson('https://api.aladhan.com/v1/timings?latitude=51.614&longitude=7.197&method=3'); city='Recklinghausen'; }
    const t=j.data.timings, names=['Fajr','Sunrise','Dhuhr','Asr','Maghrib','Isha'];
    const now=new Date(), mins=now.getHours()*60+now.getMinutes();
    let next='';
    for(const n of names){ const [h,m]=String(t[n]).split(':').map(Number); if(h*60+m>mins){ next=' Next prayer: '+n+' at '+t[n]+'.'; break; } }
    if(!next) next=' Next prayer: Fajr tomorrow at '+t.Fajr+'.';
    return {ok:true,msg:'Prayer times in '+city+': '+names.map(n=>n+' '+t[n]).join(', ')+'.'+next,timings:t};
  }catch(e){ return {ok:false,msg:'Prayer times failed (internet?): '+e.message}; }
});
ipcMain.handle('currency:get', async (_e,o)=>{
  const amount=Number(o&&o.amount)||0, from=String(o&&o.from||'EUR'), to=String(o&&o.to||'BDT');
  const FALLBACK={EUR:1,USD:1.08,INR:90,BDT:130};
  try{
    const j=await fetchJson('https://open.er-api.com/v6/latest/EUR');
    const rates=j.rates||FALLBACK;
    const val=amount*(rates[to]/rates[from]);
    return {ok:true,msg:amount+' '+from+' = '+val.toFixed(2)+' '+to+' (live free rate, '+String(j.time_last_update_utc||'').slice(0,16)+')'};
  }catch(e){
    const val=amount*(FALLBACK[to]/FALLBACK[from]);
    return {ok:true,msg:amount+' '+from+' ≈ '+val.toFixed(2)+' '+to+' (offline approximate rate — internet rate failed)'};
  }
});
ipcMain.handle('sysinfo:get', async ()=>{
  const os=require('os');
  const gb=b=>(b/1073741824).toFixed(1)+' GB';
  let disk='disk unknown';
  try{ const st=fs.statfsSync(os.homedir()); disk='free disk '+gb(st.bavail*st.bsize)+' of '+gb(st.blocks*st.bsize); }catch{}
  let battery='battery unknown (desktop?)';
  if(process.platform==='win32'){
    const out=await runPowerShell("Get-CimInstance Win32_Battery | ForEach-Object { \"$($_.EstimatedChargeRemaining)% $($_.BatteryStatus)\" }").catch(()=> '');
    const m=String(out).match(/(\d+)%\s*(\d+)?/);
    if(m) battery='battery '+m[1]+'%'+(m[2]==='2'?' (charging)':'');
  }
  const up=Math.floor(os.uptime()/3600), um=Math.floor(os.uptime()%3600/60);
  return {ok:true,msg:'System: '+battery+', RAM free '+gb(os.freemem())+' of '+gb(os.totalmem())+', CPU '+os.cpus().length+' cores ('+(os.cpus()[0]?.model||'').trim()+'), '+disk+', uptime '+up+'h '+um+'m.'};
});
ipcMain.handle('shot:saveopen', async (_e,opts)=>{
  try{
    const sources=await desktopCapturer.getSources({types:['screen'],thumbnailSize:{width:1920,height:1200}});
    const dir=path.join(app.getPath('pictures'),'FoyezAI'); fs.mkdirSync(dir,{recursive:true});
    const file=path.join(dir,'screenshot-'+Date.now()+'.png');
    fs.writeFileSync(file,sources[0].thumbnail.toPNG());
    if(opts&&opts.clipboard){ try{ clipboard.writeImage(sources[0].thumbnail); }catch{} }
    await shell.openPath(dir);
    return {ok:true,msg:'Screenshot saved in Pictures/FoyezAI and folder opened: '+file};
  }catch(e){ return {ok:false,msg:'Screenshot failed: '+e.message}; }
});
ipcMain.handle('clip:read', async ()=>{ const t=clipboard.readText()||''; return {ok:true,msg:t?('Clipboard: '+t.slice(0,500)):'Clipboard is empty.',text:t}; });
ipcMain.handle('clip:clear', async ()=>{ clipboard.clear(); return {ok:true,msg:'Clipboard cleared.'}; });
ipcMain.handle('login:get', async ()=>{ try{ const s=app.getLoginItemSettings({path:process.execPath}); return {ok:true,openAtLogin:!!s.openAtLogin}; }catch(e){ return {ok:false,openAtLogin:false,msg:e.message}; } });
ipcMain.handle('login:set', async (_e,on)=>{ try{ app.setLoginItemSettings({openAtLogin:!!on,path:process.execPath,args:[]}); const s=app.getLoginItemSettings({path:process.execPath}); return {ok:true,openAtLogin:!!s.openAtLogin,msg:s.openAtLogin?'Will start with Windows.':'Start with Windows is OFF.'}; }catch(e){ return {ok:false,msg:'Could not change: '+e.message}; } });

ipcMain.handle('rec:save', async (_e,buf)=>{
  try{
    const dir=path.join(app.getPath('videos'),'FoyezAI'); fs.mkdirSync(dir,{recursive:true});
    const file=path.join(dir,'recording-'+Date.now()+'.webm');
    fs.writeFileSync(file,Buffer.from(buf));
    await shell.openPath(dir);
    return {ok:true,msg:'Recording saved in Videos/FoyezAI and folder opened: '+file};
  }catch(e){ return {ok:false,msg:'Recording save failed: '+e.message}; }
});
ipcMain.handle('screen:source', async ()=>{
  const sources=await desktopCapturer.getSources({types:['screen']});
  return sources[0]?sources[0].id:null;
});

// ===== v5.4 voice notes / QR save / image maker =====
const vnDir=()=>path.join(app.getPath('userData'),'voicenotes');
ipcMain.handle('vn:save', async (_e,buf)=>{
  try{ fs.mkdirSync(vnDir(),{recursive:true});
    const name='voice-note-'+Date.now()+'.webm';
    fs.writeFileSync(path.join(vnDir(),name),Buffer.from(buf));
    return {ok:true,msg:'Voice note saved: '+name,name};
  }catch(e){ return {ok:false,msg:'Voice note save failed: '+e.message}; }
});
ipcMain.handle('vn:list', async ()=>{
  try{ return fs.readdirSync(vnDir()).filter(f=>f.endsWith('.webm')).sort().reverse()
    .map(name=>({name,at:fs.statSync(path.join(vnDir(),name)).mtimeMs})); }catch{ return []; }
});
ipcMain.handle('vn:read', async (_e,name)=>{
  name=path.basename(String(name||''));
  try{ return {ok:true,data:fs.readFileSync(path.join(vnDir(),name))}; }
  catch(e){ return {ok:false,msg:e.message}; }
});
ipcMain.handle('vn:delete', async (_e,name)=>{
  name=path.basename(String(name||''));
  try{ fs.unlinkSync(path.join(vnDir(),name)); return {ok:true,msg:'Voice note deleted'}; }
  catch(e){ return {ok:false,msg:e.message}; }
});
ipcMain.handle('png:save', async (_e,o)=>{
  try{ const dir=path.join(app.getPath('pictures'),'FoyezAI'); fs.mkdirSync(dir,{recursive:true});
    const file=path.join(dir,String(o&&o.name||'image-'+Date.now()+'.png').replace(/[^\w.-]/g,'_'));
    fs.writeFileSync(file,Buffer.from(String(o.dataUrl||'').split(',')[1]||'','base64'));
    await shell.openPath(dir);
    return {ok:true,msg:'Image saved in Pictures/FoyezAI: '+file};
  }catch(e){ return {ok:false,msg:'Image save failed: '+e.message}; }
});
ipcMain.handle('image:make', async (_e,prompt)=>{
  prompt=String(prompt||'').trim().slice(0,500);
  if(!prompt) return {ok:false,msg:'Write what image you want first.'};
  try{
    const url='https://image.pollinations.ai/prompt/'+encodeURIComponent(prompt)+'?width=1024&height=1024&nologo=true';
    const r=await fetch(url,{signal:AbortSignal.timeout(90000)});
    if(!r.ok) throw new Error('HTTP '+r.status);
    const buf=Buffer.from(await r.arrayBuffer());
    const dir=path.join(app.getPath('pictures'),'FoyezAI'); fs.mkdirSync(dir,{recursive:true});
    const file=path.join(dir,'foyez-design-'+Date.now()+'.jpg');
    fs.writeFileSync(file,buf);
    return {ok:true,file,msg:'Design/image made with free Pollinations service and saved: '+file+'. Show it to Foyez and ASK if he wants it sent to a client (Telegram/email). NEVER send without his clear yes.',
      dataUrl:'data:image/jpeg;base64,'+buf.toString('base64')};
  }catch(e){ return {ok:false,msg:'Image making failed (free service busy?): '+e.message}; }
});

// ===== v5.4 file finder + direct video download (own/legal only) =====
ipcMain.handle('file:find', async (_e,query)=>{
  query=String(query||'').trim().toLowerCase();
  if(query.length<2) return {ok:false,msg:'Write at least 2 letters of the file name.',items:[]};
  const roots=['documents','downloads','pictures','videos','desktop'].map(k=>{try{return app.getPath(k)}catch{return null}}).filter(Boolean);
  const items=[]; const seen=new Set();
  function walk(dir,depth){
    if(depth>3||items.length>=40) return;
    let entries; try{ entries=fs.readdirSync(dir,{withFileTypes:true}); }catch{ return; }
    for(const en of entries){
      if(items.length>=40) return;
      const full=path.join(dir,en.name);
      if(en.name.toLowerCase().includes(query)&&!seen.has(full)){ seen.add(full); items.push({name:en.name,path:full,isDir:en.isDirectory()}); }
      if(en.isDirectory()&&!en.name.startsWith('.')&&en.name!=='node_modules') walk(full,depth+1);
    }
  }
  for(const r of roots) walk(r,0);
  return {ok:true,msg:items.length?('Found '+items.length+' file(s). Click Open location — nothing is deleted.'):'No file found with that name in Documents/Downloads/Pictures/Videos/Desktop.',items};
});
ipcMain.handle('file:openlocation', async (_e,p)=>{
  p=String(p||'');
  try{ shell.showItemInFolder(p); return {ok:true,msg:'Opened location: '+p}; }
  catch(e){ return {ok:false,msg:e.message}; }
});
ipcMain.handle('video:download', async (_e,url)=>{
  url=String(url||'').trim();
  if(!/^https?:\/\/[^\s]+\.(mp4|webm|mov)(\?[^\s]*)?$/i.test(url))
    return {ok:false,msg:'Only direct video file links ending .mp4/.webm/.mov that you own or have rights to. YouTube/social ripping is not supported.'};
  try{
    const r=await fetch(url,{signal:AbortSignal.timeout(180000)});
    if(!r.ok) throw new Error('HTTP '+r.status);
    const buf=Buffer.from(await r.arrayBuffer());
    if(buf.length>500*1024*1024) return {ok:false,msg:'File too large (over 500 MB).'};
    const dir=path.join(app.getPath('videos'),'FoyezAI'); fs.mkdirSync(dir,{recursive:true});
    const name=path.basename(new URL(url).pathname).replace(/[^\w.-]/g,'_')||('video-'+Date.now()+'.mp4');
    const file=path.join(dir,name); fs.writeFileSync(file,buf);
    await shell.openPath(dir);
    return {ok:true,msg:'Video saved in Videos/FoyezAI: '+file};
  }catch(e){ return {ok:false,msg:'Download failed: '+e.message}; }
});
ipcMain.handle('train:open', async (_e,o)=>{
  const from=encodeURIComponent(String(o&&o.from||'Recklinghausen Hbf'));
  const to=encodeURIComponent(String(o&&o.to||''));
  const url='https://www.bahn.de/buchung/fahrplan/suche#sts=true&so='+from+(to?'&zo='+to:'');
  await shell.openExternal(url);
  return {ok:true,msg:'Opened DB train search in browser: '+decodeURIComponent(from)+(to?' → '+decodeURIComponent(to):'')+'. Check times there — this opens the official DB website, it is not a direct connection.'};
});
ipcMain.handle('companion:open', async () => {
  const file = path.join(__dirname, 'companion.html');
  if (!fs.existsSync(file)) return 'Companion file missing';
  const err = await shell.openPath(file);
  return err ? 'Could not open companion: ' + err : 'Phone companion opened';
});

// ===== v5.4 self-update: download zip, backup, replace, relaunch (userData untouched) =====
ipcMain.handle('upd:download', async (e,url)=>{
  url=String(url||'').trim();
  if(!/^https:\/\//i.test(url)) return {ok:false,msg:'No download URL. Check for update first with a GitHub Releases URL.'};
  try{
    const r=await fetch(url,{signal:AbortSignal.timeout(600000)});
    if(!r.ok) throw new Error('HTTP '+r.status);
    const total=Number(r.headers.get('content-length')||0);
    const chunks=[]; let got=0;
    for await (const chunk of r.body){ chunks.push(chunk); got+=chunk.length;
      if(mainWin&&!mainWin.isDestroyed()) mainWin.webContents.send('upd:progress',{got,total}); }
    const buf=Buffer.concat(chunks);
    if(total&&buf.length!==total) return {ok:false,msg:'Download incomplete ('+buf.length+' of '+total+' bytes). Nothing changed.'};
    if(buf.length<10*1024*1024) return {ok:false,msg:'Download too small ('+buf.length+' bytes) — not a real app zip. Nothing changed.'};
    const updDir=path.join(app.getPath('userData'),'update');
    fs.mkdirSync(updDir,{recursive:true});
    const zipPath=path.join(updDir,'update.zip'); fs.writeFileSync(zipPath,buf);
    const extractDir=path.join(updDir,'extract');
    fs.rmSync(extractDir,{recursive:true,force:true}); fs.mkdirSync(extractDir,{recursive:true});
    await new Promise((resolve,reject)=>{
      execFile('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-Command',
        "Expand-Archive -LiteralPath '"+zipPath.replace(/'/g,"''")+"' -DestinationPath '"+extractDir.replace(/'/g,"''")+"' -Force"],
        {windowsHide:true,timeout:180000},err=>err?reject(err):resolve());
    });
    // Find exe inside extract (zip may have a top folder)
    let srcDir=extractDir;
    const findExe=d=>{ for(const en of fs.readdirSync(d,{withFileTypes:true})){
      if(en.isFile()&&/\.exe$/i.test(en.name)) return d;
      if(en.isDirectory()){ const f=findExe(path.join(d,en.name)); if(f)return f; } } return null; };
    srcDir=findExe(extractDir);
    if(!srcDir) return {ok:false,msg:'Downloaded zip has no .exe inside. Nothing changed.'};
    const appDir=path.dirname(process.execPath);
    const exeName=path.basename(process.execPath);
    const backupDir=path.join(updDir,'backup-'+app.getVersion());
    const bat=path.join(updDir,'updater.bat');
    fs.writeFileSync(bat,[
      '@echo off','timeout /t 3 /nobreak >nul',
      'mkdir "'+backupDir+'" 2>nul',
      'xcopy "'+appDir+'\\*" "'+backupDir+'\\" /E /I /Y /Q >nul',
      'xcopy "'+srcDir+'\\*" "'+appDir+'\\" /E /I /Y /Q',
      'start "" "'+path.join(appDir,exeName)+'"',''].join('\r\n'));
    return {ok:true,msg:'Update downloaded and checked ('+Math.round(buf.length/1048576)+' MB). Press "Install update & restart" — old version backup is kept, your keys/memory (user data) are not touched.',bat};
  }catch(err){ return {ok:false,msg:'Update download failed: '+err.message}; }
});
ipcMain.handle('upd:install', async (_e,bat)=>{
  bat=String(bat||'');
  if(!bat.endsWith('updater.bat')||!fs.existsSync(bat)) return {ok:false,msg:'No downloaded update ready. Download first.'};
  const {spawn}=require('child_process');
  spawn('cmd.exe',['/c',bat],{detached:true,windowsHide:false,stdio:'ignore'}).unref();
  setTimeout(()=>app.quit(),800);
  return {ok:true,msg:'Installing update and restarting…'};
});
