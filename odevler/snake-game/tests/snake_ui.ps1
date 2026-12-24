Add-Type -AssemblyName System.Drawing
Add-Type -AssemblyName System.Windows.Forms
Add-Type -ReferencedAssemblies System.Drawing, System.Windows.Forms, System.Drawing.Primitives @"
using System;
using System.Collections.Generic;
using System.Drawing;
using System.Drawing.Imaging;
using System.Runtime.InteropServices;
using System.Text;

public struct RECT { public int Left, Top, Right, Bottom; }
public struct POINT { public int X, Y; }

public static class W {
    public delegate bool EnumProc(IntPtr h, IntPtr l);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int cmd);
    [DllImport("user32.dll")] public static extern bool GetClientRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
    [DllImport("user32.dll")] public static extern bool ClientToScreen(IntPtr h, ref POINT p);
    [DllImport("user32.dll")] public static extern bool EnumWindows(EnumProc cb, IntPtr l);
    [DllImport("user32.dll")] public static extern bool EnumChildWindows(IntPtr h, EnumProc cb, IntPtr l);
    [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
    [DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr extra);
    [DllImport("user32.dll")] public static extern bool AttachThreadInput(uint attach, uint attachTo, bool flag);
    [DllImport("kernel32.dll")] public static extern uint GetCurrentThreadId();
    [DllImport("user32.dll")] public static extern void SwitchToThisWindow(IntPtr h, bool alt);
    [DllImport("user32.dll")] public static extern bool BringWindowToTop(IntPtr h);
    [DllImport("user32.dll")] public static extern IntPtr SetActiveWindow(IntPtr h);
    [DllImport("user32.dll")] public static extern IntPtr SetFocus(IntPtr h);

    public static string Text(IntPtr h) { var sb = new StringBuilder(1024); GetWindowText(h, sb, sb.Capacity); return sb.ToString(); }
    public static string Cls(IntPtr h) { var sb = new StringBuilder(256); GetClassName(h, sb, sb.Capacity); return sb.ToString(); }
    public static uint Pid(IntPtr h) { uint pid; GetWindowThreadProcessId(h, out pid); return pid; }
    public static RECT Client(IntPtr h) { RECT r; GetClientRect(h, out r); return r; }
    public static RECT Rect(IntPtr h) { RECT r; GetWindowRect(h, out r); return r; }
    public static POINT Origin(IntPtr h) { var p = new POINT(); ClientToScreen(h, ref p); return p; }

    public static IntPtr[] TopWindows() {
        var list = new List<IntPtr>();
        EnumWindows((h, l) => { list.Add(h); return true; }, IntPtr.Zero);
        return list.ToArray();
    }
    public static IntPtr[] Children(IntPtr parent) {
        var list = new List<IntPtr>();
        EnumChildWindows(parent, (h, l) => { list.Add(h); return true; }, IntPtr.Zero);
        return list.ToArray();
    }

    public const uint KEYUP = 0x2;
    public static bool Activate(IntPtr hwnd) {
        if (GetForegroundWindow() == hwnd) return true;
        uint dummy;
        IntPtr fg = GetForegroundWindow();
        uint fgThread = GetWindowThreadProcessId(fg, out dummy);
        uint myThread = GetCurrentThreadId();
        bool attached = false;
        if (fgThread != myThread) { attached = AttachThreadInput(myThread, fgThread, true); }
        ShowWindow(hwnd, 9);
        BringWindowToTop(hwnd);
        SetActiveWindow(hwnd);
        SetForegroundWindow(hwnd);
        SwitchToThisWindow(hwnd, true);
        SetFocus(hwnd);
        if (attached) { AttachThreadInput(myThread, fgThread, false); }
        for (int i = 0; i < 20; i++) {
            if (GetForegroundWindow() == hwnd) return true;
            System.Threading.Thread.Sleep(25);
        }
        return GetForegroundWindow() == hwnd;
    }
    public static void Press(IntPtr hwnd, int vk) {
        for (int i = 0; i < 15; i++) { if (Activate(hwnd)) break; }
        System.Threading.Thread.Sleep(40);
        keybd_event((byte)vk, 0, 0, UIntPtr.Zero);
        System.Threading.Thread.Sleep(25);
        keybd_event((byte)vk, 0, KEYUP, UIntPtr.Zero);
        System.Threading.Thread.Sleep(30);
    }
    // Zaman kritik manevralar icin: odak zaten penceredeyken beklemesiz basim (tick basina bir hucre)
    public static bool PressFast(IntPtr hwnd, int vk) {
        bool focused = Focused(hwnd);
        if (!focused) { for (int i = 0; i < 15; i++) { if (Activate(hwnd)) { focused = true; break; } } }
        keybd_event((byte)vk, 0, 0, UIntPtr.Zero);
        keybd_event((byte)vk, 0, KEYUP, UIntPtr.Zero);
        return focused;
    }
    public static bool Focused(IntPtr hwnd) { return GetForegroundWindow() == hwnd; }
}

public static class Shot {
    [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr hdc, uint flags);

    public static Bitmap Capture(IntPtr hwnd) {
        RECT client;
        W.GetClientRect(hwnd, out client);
        var bmp = new Bitmap(Math.Max(1, client.Right - client.Left), Math.Max(1, client.Bottom - client.Top), PixelFormat.Format32bppArgb);
        using (var g = Graphics.FromImage(bmp)) {
            var hdc = g.GetHdc();
            try { PrintWindow(hwnd, hdc, 3); } finally { g.ReleaseHdc(hdc); }
        }
        return bmp;
    }
    public static int Pixel(Bitmap bmp, int x, int y) {
        if (x < 0 || y < 0 || x >= bmp.Width || y >= bmp.Height) return -1;
        var c = bmp.GetPixel(x, y);
        return (c.R << 16) | (c.G << 8) | c.B;
    }
    public static int[] FindColor(Bitmap bmp, int r, int g, int b, int tolerance) {
        int minX = int.MaxValue, minY = int.MaxValue, maxX = -1, maxY = -1, count = 0;
        for (int y = 0; y < bmp.Height; y++)
            for (int x = 0; x < bmp.Width; x++) {
                int px = Pixel(bmp, x, y);
                if (px < 0) continue;
                if (Math.Abs(((px >> 16) & 0xFF) - r) <= tolerance && Math.Abs(((px >> 8) & 0xFF) - g) <= tolerance && Math.Abs((px & 0xFF) - b) <= tolerance) {
                    count++;
                    if (x < minX) minX = x; if (y < minY) minY = y;
                    if (x > maxX) maxX = x; if (y > maxY) maxY = y;
                }
            }
        if (count == 0) return null;
        return new[] { minX, minY, maxX, maxY, count };
    }
}
"@

$SNAKE_CELLS = 10
$FIELD = @{ Left = 12; Top = 16; Right = 632; Bottom = 446 }

function Start-Snake {
    param([string]$ExePath)
    Get-Process -Name 'Snake_Game' -ErrorAction SilentlyContinue | Stop-Process -Force
    Start-Sleep -Milliseconds 250
    $proc = Start-Process -FilePath $ExePath -PassThru
    $wnd = Get-MainWindow -ProcessId $proc.Id
    if ($wnd -eq [IntPtr]::Zero) { throw 'Ana pencere bulunamadı' }
    return [pscustomobject]@{ Process = $proc; Wnd = $wnd }
}

function Stop-Snake {
    param($Session)
    if ($Session -and $Session.Process -and -not $Session.Process.HasExited) {
        $Session.Process.Kill()
        $Session.Process.WaitForExit(3000) | Out-Null
    }
}

function Get-MainWindow {
    param([int]$ProcessId, [string]$Title = 'Snake Game')
    for ($i = 0; $i -lt 80; $i++) {
        foreach ($h in [W]::TopWindows()) {
            if ([W]::Pid($h) -ne $ProcessId) { continue }
            if ([W]::Text($h) -eq $Title) { return $h }
        }
        Start-Sleep -Milliseconds 100
    }
    return [IntPtr]::Zero
}

function Get-Dialogs {
    param([int]$ProcessId)
    $list = @()
    foreach ($h in [W]::TopWindows()) {
        if ([W]::Pid($h) -ne $ProcessId) { continue }
        if ([W]::Cls($h) -ne '#32770') { continue }
        $texts = @()
        foreach ($child in [W]::Children($h)) {
            $t = [W]::Text($child)
            if ($t) { $texts += $t }
        }
        $list += [pscustomobject]@{
            Handle = $h
            Title  = [W]::Text($h)
            Text   = ($texts -join ' | ')
            Buttons = @($texts | Where-Object { $_ -match '^(OK|Tamam|Yes|No)$' })
            Body   = (@($texts | Where-Object { $_ -notmatch '^(OK|Tamam|Yes|No)$' }) -join ' | ')
        }
    }
    return $list
}

function Read-Game {
    param([IntPtr]$Wnd)
    $bmp = [Shot]::Capture($Wnd)
    try {
        $o = [W]::Origin($Wnd)
        $cells = @()
        foreach ($child in [W]::Children($Wnd)) {
            $r = [W]::Rect($child)
            if (($r.Right - $r.Left) -ne 10 -or ($r.Bottom - $r.Top) -ne 10) { continue }
            $x = $r.Left - $o.X
            $y = $r.Top - $o.Y
            $px = [Shot]::Pixel($bmp, ($x + 5), ($y + 5))
            $red = $false
            if ($px -ge 0) {
                $rr = ($px -shr 16) -band 0xFF; $gg = ($px -shr 8) -band 0xFF; $bb = $px -band 0xFF
                $red = ($rr -gt 170 -and $gg -lt 90 -and $bb -lt 90)
            }
            $cells += [pscustomobject]@{ X = $x; Y = $y; Color = ('#{0:X6}' -f $px); IsFood = $red }
        }
        $food = $cells | Where-Object { $_.IsFood } | Select-Object -First 1
        $snake = @($cells | Where-Object { -not $_.IsFood })
        return [pscustomobject]@{
            Head       = ($snake | Select-Object -Last 1)
            Food       = $food
            SnakeCount = $snake.Count
            Cells      = $cells
            AnyRed     = [bool]$food
        }
    } finally { $bmp.Dispose() }
}

function Press-Key {
    param([IntPtr]$Wnd, [char]$Key)
    $vk = switch ($Key) {
        'w' { 0x57 } 'a' { 0x41 } 's' { 0x53 } 'd' { 0x44 }
        default { [int][char]::ToUpper($Key) }
    }
    [W]::Press($Wnd, $vk)
}

function Press-KeyFast {
    param([IntPtr]$Wnd, [char]$Key)
    $vk = switch ($Key) {
        'w' { 0x57 } 'a' { 0x41 } 's' { 0x53 } 'd' { 0x44 }
        default { [int][char]::ToUpper($Key) }
    }
    [void][W]::PressFast($Wnd, $vk)
}

function Wait-Dialog {
    param([int]$ProcessId, [int]$TimeoutMs = 3000)
    $deadline = (Get-Date).AddMilliseconds($TimeoutMs)
    while ((Get-Date) -lt $deadline) {
        $dialogs = Get-Dialogs -ProcessId $ProcessId
        if ($dialogs) { return $dialogs[0] }
        Start-Sleep -Milliseconds 40
    }
    return $null
}

function Close-Dialog {
    param($Dialog, [int]$ProcessId)
    [W]::ShowWindow($Dialog.Handle, 9) | Out-Null
    [W]::SetForegroundWindow($Dialog.Handle) | Out-Null
    Start-Sleep -Milliseconds 120
    [W]::keybd_event(0x0D, 0, 0, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 60
    [W]::keybd_event(0x0D, 0, [W]::KEYUP, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 250
    return -not (Get-Dialogs -ProcessId $ProcessId)
}

function Save-Shot {
    param([IntPtr]$Wnd, [string]$Name)
    $dir = if ($script:EVIDENCE) { $script:EVIDENCE } elseif ($env:SNAKE_EVIDENCE) { $env:SNAKE_EVIDENCE } else { Join-Path $env:TEMP 'snake-evidence' }
    if (-not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $path = Join-Path $dir "$Name.png"
    $bmp = [Shot]::Capture($Wnd)
    try { $bmp.Save($path, [System.Drawing.Imaging.ImageFormat]::Png) } finally { $bmp.Dispose() }
    return $path
}
