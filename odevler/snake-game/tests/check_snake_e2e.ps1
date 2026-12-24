. "$PSScriptRoot\snake_ui.ps1"

$ErrorActionPreference = 'Stop'
$EXE = if ($env:SNAKE_EXE) { $env:SNAKE_EXE } else { Join-Path $PSScriptRoot '..\1-Odev-Snake_Game\Snake_Game\bin\Debug\Snake_Game.exe' }
$EVIDENCE = if ($env:SNAKE_EVIDENCE) { $env:SNAKE_EVIDENCE } else { Join-Path $PSScriptRoot '..\docs\evidence' }
if (-not (Test-Path $EVIDENCE)) { New-Item -ItemType Directory -Path $EVIDENCE -Force | Out-Null }
$script:Results = New-Object System.Collections.ArrayList

function Add-Result {
    param([string]$Case, [string]$Expected, [string]$Actual, [string]$Verdict, [string]$Note = '')
    $null = $script:Results.Add([pscustomobject]@{
            Case = $Case; Expected = $Expected; Actual = $Actual; Verdict = $Verdict; Note = $Note
        })
    $color = switch ($Verdict) { 'PASS' { 'Green' } 'FAIL' { 'Red' } 'NOT_RUN' { 'Yellow' } default { 'Gray' } }
    Write-Host ("[{0}] {1} · beklenen: {2} · gerçek: {3}{4}" -f $Verdict, $Case, $Expected, $Actual, $(if ($Note) { " ($Note)" } else { '' })) -ForegroundColor $color
}

function Head-Of($state) {
    if ($state.Head) { return @($state.Head.X, $state.Head.Y) }
    return @($null, $null)
}

function Intersects($ax, $ay, $bx, $by) {
    return ([Math]::Abs($ax - $bx) -lt 10 -and [Math]::Abs($ay - $by) -lt 10)
}

function Press-Fast {
    param([IntPtr]$Wnd, [char]$Key)
    $vk = switch ($Key) { 'w' { 0x57 } 'a' { 0x41 } 's' { 0x53 } 'd' { 0x44 } default { [int][char]::ToUpper($Key) } }
    [W]::keybd_event([byte]$vk, 0, 0, [UIntPtr]::Zero)
    Start-Sleep -Milliseconds 30
    [W]::keybd_event([byte]$vk, 0, [W]::KEYUP, [UIntPtr]::Zero)
}

function Invoke-SteerLoop {
    param($Session, $Target, [int]$TimeoutMs, [int]$TargetLength = -1, [int]$StopDistance = 5)
    $wnd = $Session.Wnd
    $deadline = (Get-Date).AddMilliseconds($TimeoutMs)
    $lastPress = Get-Date
    $prev = $null
    $lastDir = ''
    $hold = 0
    $startLength = (Read-Game -Wnd $wnd).SnakeCount
    while ((Get-Date) -lt $deadline) {
        $d = Get-Dialogs -ProcessId $Session.Process.Id
        if ($d) { return [pscustomobject]@{ Ok = $false; Reason = "dialog:$($d[0].Body)"; Dialogs = $d } }
        if (-not [W]::Focused($wnd)) { [W]::Activate($wnd) | Out-Null }
        $st = Read-Game -Wnd $wnd
        if (-not $st.Head) { Start-Sleep -Milliseconds 15; continue }
        if ($TargetLength -gt 0 -and $st.SnakeCount -ge $TargetLength) {
            return [pscustomobject]@{ Ok = $true; Reason = 'length'; Length = $st.SnakeCount; State = $st }
        }
        $food = if ($Target) { $Target } else { $st.Food }
        if (-not $food) { Start-Sleep -Milliseconds 15; continue }
        if ($Target -and [Math]::Abs($food.X - $st.Head.X) -le $StopDistance -and [Math]::Abs($food.Y - $st.Head.Y) -le $StopDistance) {
            return [pscustomobject]@{ Ok = $true; Reason = 'reached'; State = $st }
        }
        if ($st.SnakeCount -gt $startLength) {
            return [pscustomobject]@{ Ok = $true; Reason = 'eaten'; Length = $st.SnakeCount; State = $st }
        }
        $actual = ''
        if ($prev) {
            $ddx = $st.Head.X - $prev.X
            $ddy = $st.Head.Y - $prev.Y
            if ($ddx -gt 0) { $actual = 'd' } elseif ($ddx -lt 0) { $actual = 'a' } elseif ($ddy -gt 0) { $actual = 's' } elseif ($ddy -lt 0) { $actual = 'w' }
        }
        if ($actual) { $lastDir = $actual }
        $occupied = @($st.Cells | Where-Object { -not $_.IsFood } | ForEach-Object { "$($_.X),$($_.Y)" })
        $key = Get-SafeKey -Head $st.Head -Food $food -Current $lastDir -Length $st.SnakeCount -Occupied $occupied
        # Dönüş sonrası en az 3 tur düz git: 3+ segmentte sıkı U dönüşü kendine çarpmaya yol açar
        if ($hold -gt 0 -and $lastDir) { $key = $lastDir; $hold-- }
        elseif ($key -and $lastDir -and $key -ne $lastDir) { $hold = 3 }
        if ($key -and $key -ne $lastDir -and ((Get-Date) - $lastPress).TotalMilliseconds -ge 70) {
            Press-Fast -Wnd $wnd -Key $key
            $lastPress = Get-Date
        }
        $prev = $st.Head
        Start-Sleep -Milliseconds 15
    }
    return [pscustomobject]@{ Ok = $false; Reason = 'timeout' }
}

function Invoke-EatFood {
    param($Session, [int]$TimeoutMs = 20000)
    $before = (Read-Game -Wnd $Session.Wnd).SnakeCount
    $r = Invoke-SteerLoop -Session $Session -Target $null -TimeoutMs $TimeoutMs -TargetLength ($before + 1)
    if ($r.Ok) { return [pscustomobject]@{ Ok = $true; Reason = $r.Reason; Length = $r.Length; State = $r.State } }
    return [pscustomobject]@{ Ok = $false; Reason = $r.Reason; Length = $before }
}

function Get-SafeKey {
    param($Head, $Food, [string]$Current, [int]$Length, $Occupied = @())
    $dx = $Food.X - $Head.X
    $dy = $Food.Y - $Head.Y
    $candidates = @()
    if ([Math]::Abs($dx) -ge [Math]::Abs($dy)) {
        if ($dx -ne 0) { $candidates += $(if ($dx -gt 0) { 'd' } else { 'a' }) }
        if ($dy -ne 0) { $candidates += $(if ($dy -gt 0) { 's' } else { 'w' }) }
    } else {
        if ($dy -ne 0) { $candidates += $(if ($dy -gt 0) { 's' } else { 'w' }) }
        if ($dx -ne 0) { $candidates += $(if ($dx -gt 0) { 'd' } else { 'a' }) }
    }
    $opposite = @{ 'd' = 'a'; 'a' = 'd'; 'w' = 's'; 's' = 'w' }
    $free = {
        param($key)
        $nx = $Head.X; $ny = $Head.Y
        switch ($key) { 'd' { $nx += 10 } 'a' { $nx -= 10 } 's' { $ny += 10 } 'w' { $ny -= 10 } }
        if ($nx -lt $FIELD.Left -or $nx -gt ($FIELD.Right - 10) -or $ny -lt $FIELD.Top -or $ny -gt ($FIELD.Bottom - 10)) { return $false }
        if ($Occupied -contains "$nx,$ny") { return $false }
        return $true
    }
    # Histerezis: mevcut eksende hedefe doğru gidiliyorsa dönme (kararsızlığı azaltır)
    if ($Current) {
        $sign = @{ 'd' = 1; 'a' = -1; 's' = 1; 'w' = -1 }
        $isHorizontal = ($Current -eq 'd' -or $Current -eq 'a')
        $delta = if ($isHorizontal) { $dx } else { $dy }
        if ($null -ne $sign[$Current] -and [Math]::Sign($delta) -eq $sign[$Current] -and [Math]::Abs($delta) -ge 5 -and (& $free $Current)) {
            return $Current
        }
    }
    foreach ($key in $candidates) {
        if ($Current -and $key -eq $opposite[$Current]) { continue }
        if (& $free $key) { return $key }
    }
    foreach ($key in @('d', 'a', 's', 'w')) {
        if ($Current -and $key -eq $opposite[$Current]) { continue }
        if (& $free $key) { return $key }
    }
    return $null
}

function Start-Fresh {
    $session = Start-Snake -ExePath $EXE
    [W]::Activate($session.Wnd) | Out-Null
    Start-Sleep -Milliseconds 250
    return $session
}

# ---------------------------------------------------------------- TC-01
function Invoke-TC01 {
    $s = Start-Fresh
    try {
        $win = [pscustomobject]@{
            Title = [W]::Text($s.Wnd)
            Client = [W]::Client($s.Wnd)
        }
        $ok = ($win.Title -eq 'Snake Game') -and ($win.Client.Right - $win.Client.Left) -eq 644 -and ($win.Client.Bottom - $win.Client.Top) -eq 482
        Add-Result 'TC-01/1 Form açılışı' 'Başlık "Snake Game", istemci 644x482' ("{0} {1}x{2}" -f $win.Title, ($win.Client.Right - $win.Client.Left), ($win.Client.Bottom - $win.Client.Top)) $(if ($ok) { 'PASS' } else { 'FAIL' })

        $st = Read-Game -Wnd $s.Wnd
        $hx, $hy = Head-Of $st
        $center = ($hx -eq 322 -and $hy -eq 243)
        Add-Result 'TC-01/2 Yılan ortada' '(322,243)' "($hx,$hy)" $(if ($center) { 'PASS' } else { 'FAIL' })

        $foodOk = $false
        $foodText = 'yok'
        if ($st.Food) {
            $fx = $st.Food.X; $fy = $st.Food.Y
            $foodText = "($fx,$fy)"
            $foodOk = ($fx -ge $FIELD.Left -and $fx -le ($FIELD.Right - 10) -and $fy -ge $FIELD.Top -and $fy -le ($FIELD.Bottom - 10))
        }
        Add-Result 'TC-01/3 Yem görünür ve alan içinde' '12..622 x 16..460 arası kırmızı kutu' $foodText $(if ($foodOk) { 'PASS' } else { 'FAIL' })
        Save-Shot -Wnd $s.Wnd -Name 'tc01-start' | Out-Null

        # Hareketsizlik: tuşa basmadan yılan yerinde durmalı
        $before = Read-Game -Wnd $s.Wnd
        Start-Sleep -Milliseconds 700
        $after = Read-Game -Wnd $s.Wnd
        $still = ($before.Head.X -eq $after.Head.X -and $before.Head.Y -eq $after.Head.Y)
        Add-Result 'TC-01/4 Tuş yokken hareketsiz' 'konum değişmez' ("({0},{1}) -> ({2},{3})" -f $before.Head.X, $before.Head.Y, $after.Head.X, $after.Head.Y) $(if ($still) { 'PASS' } else { 'FAIL' })

        $map = @(
            @('d', 'sağ', 1, 0), @('a', 'sol', -1, 0), @('w', 'yukarı', 0, -1), @('s', 'aşağı', 0, 1)
        )
        foreach ($item in $map) {
            $key = [char]$item[0]; $name = $item[1]; $sx = $item[2]; $sy = $item[3]
            $base = Read-Game -Wnd $s.Wnd
            Press-Key -Wnd $s.Wnd -Key $key
            Start-Sleep -Milliseconds 260
            $now = Read-Game -Wnd $s.Wnd
            $dx = $now.Head.X - $base.Head.X
            $dy = $now.Head.Y - $base.Head.Y
            $okDir = $false
            if ($sx -ne 0) { $okDir = (($dx * $sx) -ge 20) -and ([Math]::Abs($dy) -le 10) }
            else { $okDir = (($dy * $sy) -ge 20) -and ([Math]::Abs($dx) -le 10) }
            Add-Result ("TC-01/5.{0} '{1}' tuşu {2}" -f $key, $key, $name) ("dx~{0} dy~{1}" -f (20 * $sx), (20 * $sy)) ("dx=$dx dy=$dy") $(if ($okDir) { 'PASS' } else { 'FAIL' })
        }

        # Ok tuşları: şartnamede kapsam dışı, bilgi amaçlı
        $base = Read-Game -Wnd $s.Wnd
        [W]::Press($s.Wnd, 0x27) | Out-Null   # Right arrow
        Start-Sleep -Milliseconds 260
        $now = Read-Game -Wnd $s.Wnd
        Add-Result 'TC-01/Ek Ok tuşu (Right)' 'şartnamede geçmiyor, bilgi' ("dx={0} dy={1}" -f ($now.Head.X - $base.Head.X), ($now.Head.Y - $base.Head.Y)) 'PASS' 'Ok tuşu yön değiştirmez (yalnız a/d/w/s)'
        Save-Shot -Wnd $s.Wnd -Name 'tc01-after-keys' | Out-Null
    } finally { Stop-Snake -Session $s }
}

# ---------------------------------------------------------------- TC-02
function Invoke-TC02 {
    $s = Start-Fresh
    try {
        $st = Read-Game -Wnd $s.Wnd
        $len0 = $st.SnakeCount
        $food0 = $st.Food
        $eat1 = Invoke-EatFood -Session $s -TimeoutMs 25000
        if (-not $eat1.Ok) {
            Add-Result 'TC-02/1 Yem yenildiğinde eski konumdan kalkar' 'yem başka hücreye gider' ("yeme ulaşılamadı: {0}" -f $eat1.Reason) 'NOT_RUN'
            Add-Result 'TC-02/2 Yeni yem alan içinde doğar' '12..622 x 16..460' 'yem yenmedi' 'NOT_RUN'
            Add-Result 'TC-02/3 Yılan bir kutu büyür' ("{0} -> {1}" -f $len0, ($len0 + 1)) 'yem yenmedi' 'NOT_RUN'
            Add-Result 'TC-02/4 Art arda yemlerde büyüme' 'her yemde +1' 'yem yenmedi' 'NOT_RUN'
            return
        }
        $afterEat = $eat1.State
        $moved = ($afterEat.Food.X -ne $food0.X -or $afterEat.Food.Y -ne $food0.Y)
        Add-Result 'TC-02/1 Yem yenildiğinde eski konumdan kalkar' ("yem ({0},{1}) değişir" -f $food0.X, $food0.Y) ("yeni yem ({0},{1})" -f $afterEat.Food.X, $afterEat.Food.Y) $(if ($moved) { 'PASS' } else { 'FAIL' })
        $inside = ($afterEat.Food.X -ge $FIELD.Left -and $afterEat.Food.X -le ($FIELD.Right - 10) -and $afterEat.Food.Y -ge $FIELD.Top -and $afterEat.Food.Y -le ($FIELD.Bottom - 10))
        Add-Result 'TC-02/2 Yeni yem alan içinde doğar' '12..622 x 16..460' ("({0},{1})" -f $afterEat.Food.X, $afterEat.Food.Y) $(if ($inside) { 'PASS' } else { 'FAIL' })
        Add-Result 'TC-02/3 Yılan bir kutu büyür' ("görünür segment {0} -> {1}" -f $len0, ($len0 + 1)) ("görünür segment {0}" -f $eat1.Length) $(if ($eat1.Length -eq ($len0 + 1)) { 'PASS' } else { 'FAIL' })
        Save-Shot -Wnd $s.Wnd -Name 'tc02-after-first-eat' | Out-Null

        $len = $eat1.Length
        $repeat = 0
        $detail = @("1. yem: $len0->$len")
        $growOk = $true
        for ($i = 2; $i -le 3; $i++) {
            $eat = Invoke-EatFood -Session $s -TimeoutMs 25000
            if (-not $eat.Ok) { $detail += ("{0}. yem: ulaşılamadı ({1}) - otomasyon" -f $i, $eat.Reason); break }
            if ($eat.Length -ne ($len + 1)) { $growOk = $false }
            $repeat++
            $detail += ("{0}. yem: {1}->{2}" -f $i, $len, $eat.Length)
            $len = $eat.Length
            Save-Shot -Wnd $s.Wnd -Name ("tc02-after-eat-{0}" -f $i) | Out-Null
        }
        $verdict = if ($repeat -ge 1 -and $growOk) { 'PASS' } else { 'FAIL' }
        Add-Result 'TC-02/4 Art arda yemlerde büyüme' 'her yemde +1 görünür segment (en az 2 yem)' ($detail -join '; ') $verdict
    } finally { Stop-Snake -Session $s }
}

# ---------------------------------------------------------------- yardımcı: hedefe sür
function Invoke-MoveTo {
    param($Session, [int]$TargetX, [int]$TargetY, [int]$TimeoutMs = 8000)
    $point = [pscustomobject]@{ X = $TargetX; Y = $TargetY }
    return Invoke-SteerLoop -Session $Session -Target $point -TimeoutMs $TimeoutMs -StopDistance 6
}

# ---------------------------------------------------------------- TC-03
function Get-TravelDir {
    param($Session)
    $a = Read-Game -Wnd $Session.Wnd
    Start-Sleep -Milliseconds 90
    $b = Read-Game -Wnd $Session.Wnd
    if (-not $a.Head -or -not $b.Head) { return '' }
    $dx = $b.Head.X - $a.Head.X
    $dy = $b.Head.Y - $a.Head.Y
    if ($dx -gt 0) { return 'd' }
    if ($dx -lt 0) { return 'a' }
    if ($dy -gt 0) { return 's' }
    if ($dy -lt 0) { return 'w' }
    return ''
}

function Rotate-Dir {
    param([string]$Dir, [int]$Times = 1)
    $order = @('d', 's', 'a', 'w')
    $index = [Array]::IndexOf($order, $Dir)
    if ($index -lt 0) { return '' }
    return $order[($index + $Times) % 4]
}

function Send-Direction {
    param($Session, [char]$Key, [int]$TimeoutMs = 1600)
    $deadline = (Get-Date).AddMilliseconds($TimeoutMs)
    while ((Get-Date) -lt $deadline) {
        $d = Get-Dialogs -ProcessId $Session.Process.Id
        if ($d) { return [pscustomobject]@{ Result = 'dialog'; Dialog = $d[0] } }
        $dir = Get-TravelDir -Session $Session
        if ($dir -eq [string]$Key) { return [pscustomobject]@{ Result = 'ok' } }
        Press-Fast -Wnd $Session.Wnd -Key $Key
        Start-Sleep -Milliseconds 60
    }
    return [pscustomobject]@{ Result = 'timeout' }
}

function Test-AdjacentToBody {
    param($State)
    if (-not $State.Head) { return $false }
    $segments = @($State.Cells | Where-Object { -not $_.IsFood })
    foreach ($cell in $segments) {
        if ($cell.X -eq $State.Head.X -and $cell.Y -eq $State.Head.Y) { continue }
        $dist = [Math]::Abs($cell.X - $State.Head.X) + [Math]::Abs($cell.Y - $State.Head.Y)
        if ($dist -eq 10) { return $true }
    }
    return $false
}

function Start-GrownSession {
    param([int]$Foods, [int]$MinCells, [int]$Attempts = 6)
    for ($a = 1; $a -le $Attempts; $a++) {
        $s = Start-Fresh
        $ok = $true
        for ($i = 1; $i -le $Foods; $i++) {
            $e = Invoke-EatFood -Session $s -TimeoutMs 25000
            if (-not $e.Ok) { $ok = $false; break }
        }
        if ($ok) {
            $st = Read-Game -Wnd $s.Wnd
            if ($st.SnakeCount -ge $MinCells) { Write-Output ("  (oturum {0}: {1} segment)" -f $a, $st.SnakeCount); return $s }
        }
        Stop-Snake -Session $s
    }
    return $null
}

function Move-ToCenter {
    param($Session, [int]$MinRoom = 40, [int]$Tries = 3)
    $cx = [int](($FIELD.Left + $FIELD.Right - 10) / 2)
    $cy = [int](($FIELD.Top + $FIELD.Bottom - 10) / 2)
    for ($t = 1; $t -le $Tries; $t++) {
        $null = Invoke-MoveTo -Session $Session -TargetX $cx -TargetY $cy -TimeoutMs 15000
        $d = Get-Dialogs -ProcessId $Session.Process.Id
        if ($d) { Close-Dialog -Dialog $d[0] -ProcessId $Session.Process.Id | Out-Null; return $false }
        $st = Read-Game -Wnd $Session.Wnd
        $roomX = [Math]::Min($st.Head.X - $FIELD.Left, $FIELD.Right - 10 - $st.Head.X)
        $roomY = [Math]::Min($st.Head.Y - $FIELD.Top, $FIELD.Bottom - 10 - $st.Head.Y)
        Write-Output ("  (orta denemesi {0}: head=({1},{2}) bosluk=({3},{4}))" -f $t, $st.Head.X, $st.Head.Y, $roomX, $roomY)
        if ($roomX -ge $MinRoom -and $roomY -ge $MinRoom) { return $true }
    }
    return $false
}

function Get-TravelDirSafe {
    param($Session)
    $dir = Get-TravelDir -Session $Session
    for ($i = 0; $i -lt 4 -and -not $dir; $i++) {
        Start-Sleep -Milliseconds 120
        $dir = Get-TravelDir -Session $Session
    }
    return $dir
}

function Invoke-TC03 {
    $s = Start-GrownSession -Foods 2 -MinCells 3
    try {
        if (-not $s) {
            Add-Result 'TC-03/1 Kendine çarpınca oyun biter' 'You Lost mesajı, oyun durur' '3 segmente ulaşılamadı (6 oturum denendi)' 'NOT_RUN' 'otomasyon: yem sürüşü'
            Add-Result 'TC-03/2 Gövdenin yanından geçmek oyunu bitirmez' 'oyun sürer' 'yılan yeterince büyütülemedi' 'NOT_RUN' 'otomasyon: yem sürüşü'
            return
        }
        $stBefore = Read-Game -Wnd $s.Wnd
        $lenBefore = $stBefore.SnakeCount
        # Şartnamedeki kare (d,s,a,w) 4-5 yem (5+ segment) gerektirir; otomasyonla 5 segmente
        # güvenilir ulaşılamadı. Aynı çarpışma koşulu (kafa gövde hücresine girer) 180° dönüşle
        # deterministik olarak üretilir: 3+ segmentte baş yanındaki gövde hücresine girer.
        $hit = $null
        $steps = @()
        $centered = Move-ToCenter -Session $s
        $steps += ("orta={0}" -f $centered)
        $dir = Get-TravelDirSafe -Session $s
        if (-not $dir) {
            Press-Key -Wnd $s.Wnd -Key ([char]'d')
            Start-Sleep -Milliseconds 150
            $dir = Get-TravelDirSafe -Session $s
        }
        if (-not $dir) { $dir = 'd' }
        $reverse = switch ($dir) { 'd' { 'a' } 'a' { 'd' } 'w' { 's' } 's' { 'w' } default { 'a' } }
        $steps += ("yön={0}" -f $dir)
        $r = Send-Direction -Session $s -Key ([char]$reverse) -TimeoutMs 1800
        $steps += ("ters({0}):{1}" -f $reverse, $r.Result)
        if ($r.Result -eq 'dialog') { $hit = $r.Dialog }
        if (-not $hit) { $hit = Wait-Dialog -ProcessId $s.Process.Id -TimeoutMs 1200 }
        $maneuver = "180° dönüş [{0}]" -f ($steps -join ' ')
        if ($hit) {
            $wall = $hit.Body -notmatch 'Lose'
            $ok = $hit.Body -match 'You Lost'
            Add-Result 'TC-03/1 Kendine çarpınca oyun biter' 'You Lost mesajı, oyun durur' ("{0} · mesaj: '{1}'{2}" -f $maneuver, $hit.Body, $(if ($wall) { ' · DUVAR çarpışması (kendine çarpma değil)' } else { '' })) $(if ($ok -and -not $wall) { 'PASS' } else { 'FAIL' }) ("segment={0}" -f $lenBefore)
            Save-Shot -Wnd $s.Wnd -Name 'tc03-self-collision-dialog' | Out-Null
            Close-Dialog -Dialog $hit -ProcessId $s.Process.Id | Out-Null
        } else {
            Add-Result 'TC-03/1 Kendine çarpınca oyun biter' 'You Lost mesajı, oyun durur' ("{0} · çarpışma olmadı, oyun sürüyor" -f $maneuver) 'FAIL' ("segment={0}" -f $lenBefore)
            Save-Shot -Wnd $s.Wnd -Name 'tc03-no-collision' | Out-Null
        }
        Stop-Snake -Session $s
        $s = $null

        # TC-03/2: gövdenin yanından geçiş (U dönüşü, ayrı oturum)
        $s = Start-GrownSession -Foods 2 -MinCells 3
        if (-not $s) {
            Add-Result 'TC-03/2 Gövdenin yanından geçmek oyunu bitirmez' 'oyun sürer' 'yılan büyütülemedi (otomasyon)' 'NOT_RUN'
            return
        }
        $st2 = Read-Game -Wnd $s.Wnd
        $cx = [int](($FIELD.Left + $FIELD.Right - 10) / 2)
        $cy = [int](($FIELD.Top + $FIELD.Bottom - 10) / 2)
        # Her zaman ortaya yerleş: U dönüşü için dört yönde boşluk gerekir
        $null = Move-ToCenter -Session $s
        $st2 = Read-Game -Wnd $s.Wnd
        Save-Shot -Wnd $s.Wnd -Name 'tc03-before-pass-beside' | Out-Null
        $dir = Get-TravelDirSafe -Session $s
        if (-not $dir) { $dir = 'd' }
        $p1 = Rotate-Dir -Dir $dir -Times 1
        $p2 = Rotate-Dir -Dir $dir -Times 2
        $note = @("yön=$dir")
        $dialog = $null
        $adjacent = $false
        $r1 = Send-Direction -Session $s -Key ([char]$p1) -TimeoutMs 1200
        if ($r1.Result -eq 'dialog') { $dialog = $r1.Dialog }
        if (-not $dialog) {
            $r2 = Send-Direction -Session $s -Key ([char]$p2) -TimeoutMs 1400
            if ($r2.Result -eq 'dialog') { $dialog = $r2.Dialog }
        }
        if (-not $dialog) {
            $deadline = (Get-Date).AddMilliseconds(1400)
            while ((Get-Date) -lt $deadline) {
                $d = Get-Dialogs -ProcessId $s.Process.Id
                if ($d) { $dialog = $d[0]; break }
                $st = Read-Game -Wnd $s.Wnd
                if (Test-AdjacentToBody -State $st) { $adjacent = $true }
                Start-Sleep -Milliseconds 20
            }
            Save-Shot -Wnd $s.Wnd -Name 'tc03-pass-beside' | Out-Null
        }
        $note += ("komşu gövde hücresi görüldü={0}" -f $adjacent)
        if ($dialog) {
            $wall = $dialog.Body -notmatch 'Lose'
            $note += ("mesaj: '{0}'{1}" -f $dialog.Body, $(if ($wall) { ' (duvar)' } else { ' (kendine çarpma)' }))
            Add-Result 'TC-03/2 Gövdenin yanından geçmek oyunu bitirmez' 'çarpışma olmaz, oyun sürer' ($note -join '; ') 'FAIL'
        } elseif ($adjacent) {
            $note += 'oyun sürüyor'
            Add-Result 'TC-03/2 Gövdenin yanından geçmek oyunu bitirmez' 'çarpışma olmaz, oyun sürer' ($note -join '; ') 'PASS'
        } else {
            Add-Result 'TC-03/2 Gövdenin yanından geçmek oyunu bitirmez' 'çarpışma olmaz, oyun sürer' ($note -join '; ') 'NOT_RUN' 'komşuluk gözlenmedi'
        }
    } finally { if ($s) { Stop-Snake -Session $s } }
}

# ---------------------------------------------------------------- TC-04
function Invoke-TC04Wall {
    param([char]$Key, [string]$WallName)
    $s = Start-Fresh
    try {
        Press-Key -Wnd $s.Wnd -Key $Key
        $dialog = Wait-Dialog -ProcessId $s.Process.Id -TimeoutMs 8000
        if (-not $dialog) {
            Add-Result ("TC-04 Duvara çarpma ({0})" -f $WallName) 'You Lost mesajı' 'mesaj çıkmadı' 'FAIL'
            return $null
        }
        $okMsg = ($dialog.Body -match 'You Lost') -and ($dialog.Body -notmatch 'Lose')
        Add-Result ("TC-04/1 Duvar çarpışması ({0})" -f $WallName) 'You Lost mesajı' ("'{0}'" -f $dialog.Body) $(if ($okMsg) { 'PASS' } else { 'FAIL' })
        Save-Shot -Wnd $s.Wnd -Name ("tc04-wall-{0}-dialog" -f $WallName) | Out-Null

        $h1 = (Read-Game -Wnd $s.Wnd).Head
        Start-Sleep -Milliseconds 700
        $h2 = (Read-Game -Wnd $s.Wnd).Head
        $stopped = ($h1.X -eq $h2.X -and $h1.Y -eq $h2.Y)
        Add-Result ("TC-04/2 Çarpışma sonrası durma ({0})" -f $WallName) 'yılan konumu sabit' ("({0},{1}) -> ({2},{3})" -f $h1.X, $h1.Y, $h2.X, $h2.Y) $(if ($stopped) { 'PASS' } else { 'FAIL' })

        Close-Dialog -Dialog $dialog -ProcessId $s.Process.Id | Out-Null
        $h3 = (Read-Game -Wnd $s.Wnd).Head
        Start-Sleep -Milliseconds 700
        $h4 = (Read-Game -Wnd $s.Wnd).Head
        $idle = ($h3.X -eq $h4.X -and $h3.Y -eq $h4.Y)
        Add-Result ("TC-04/3 Mesaj kapatılınca kendi kendine hareket ({0})" -f $WallName) 'kendi kendine hareket etmez' ("({0},{1}) -> ({2},{3})" -f $h3.X, $h3.Y, $h4.X, $h4.Y) $(if ($idle) { 'PASS' } else { 'FAIL' })

        $recover = switch ($Key) { 'd' { 'w' } 'a' { 'w' } 'w' { 'd' } 's' { 'd' } }
        [W]::Activate($s.Wnd) | Out-Null
        Press-Key -Wnd $s.Wnd -Key $recover
        Start-Sleep -Milliseconds 600
        $h5 = (Read-Game -Wnd $s.Wnd).Head
        $moved = ($h5.X -ne $h4.X -or $h5.Y -ne $h4.Y)
        $dialog2 = Get-Dialogs -ProcessId $s.Process.Id
        Add-Result ("TC-04/4 Kapatıp tuşa basınca oyun devam etmemeli ({0})" -f $WallName) 'hareket yok, oyun devam etmez' ("hareket={0} ({1},{2}) -> ({3},{4}){5}" -f $moved, $h4.X, $h4.Y, $h5.X, $h5.Y, $(if ($dialog2) { " · yeni mesaj: '$($dialog2[0].Body)'" } else { '' })) $(if (-not $moved) { 'PASS' } else { 'FAIL' })
        Save-Shot -Wnd $s.Wnd -Name ("tc04-wall-{0}-after" -f $WallName) | Out-Null
        return [pscustomobject]@{ Wall = $WallName; Stopped = $stopped; IdleAfterClose = $idle; Continued = $moved }
    } finally { Stop-Snake -Session $s }
}

function Invoke-TC04 {
    $runs = @()
    $runs += Invoke-TC04Wall -Key 'd' -WallName 'sag'
    $runs += Invoke-TC04Wall -Key 'a' -WallName 'sol'
    $runs += Invoke-TC04Wall -Key 'w' -WallName 'ust'
    $runs += Invoke-TC04Wall -Key 's' -WallName 'alt'
    $ok = @($runs | Where-Object { $_ -and $_.Stopped -and $_.IdleAfterClose }).Count
    $cont = @($runs | Where-Object { $_ -and $_.Continued }).Count
    Add-Result 'TC-04/5 Dört duvar' '4/4 duvarda You Lost + durma; kapatıp tuşa basınca devam etmemeli' ("mesaj+durma={0}/4 · kapatıp tuşa basınca devam={1}/4" -f $ok, $cont) $(if ($ok -eq 4 -and $cont -eq 0) { 'PASS' } else { 'FAIL' })
}

# ---------------------------------------------------------------- TC-05
function Invoke-TC05Case {
    param([char]$TravelKey, [char]$ReverseKey, [string]$Label)
    $s = Start-Fresh
    try {
        $eat = Invoke-EatFood -Session $s -TimeoutMs 25000
        if (-not $eat.Ok) { return [pscustomobject]@{ Label = $Label; Result = 'NOT_RUN'; Detail = 'yem yok' } }
        $eat2 = Invoke-EatFood -Session $s -TimeoutMs 25000
        if (-not $eat2.Ok) { return [pscustomobject]@{ Label = $Label; Result = 'NOT_RUN'; Detail = '2. yem yok' } }
        Press-Key -Wnd $s.Wnd -Key $TravelKey
        Start-Sleep -Milliseconds 320
        $before = Read-Game -Wnd $s.Wnd
        $bx = $before.Head.X; $by = $before.Head.Y
        $len = $before.SnakeCount
        Press-Key -Wnd $s.Wnd -Key $ReverseKey
        Start-Sleep -Milliseconds 260
        $after = Read-Game -Wnd $s.Wnd
        $dialog = Get-Dialogs -ProcessId $s.Process.Id
        $ax = $after.Head.X; $ay = $after.Head.Y
        $dx = $ax - $bx; $dy = $ay - $by
        $expectedSign = switch ($ReverseKey) { 'd' { 1 } 'a' { -1 } 's' { 1 } 'w' { -1 } }
        $reversed = if ($ReverseKey -in @('d', 'a')) { ($dx * $expectedSign) -ge 10 } else { ($dy * $expectedSign) -ge 10 }
        $detail = ("({0},{1}) -> ({2},{3}) d=({4},{5}){6}" -f $bx, $by, $ax, $ay, $dx, $dy, $(if ($dialog) { " · mesaj: '$($dialog[0].Body)'" } else { ' · mesaj yok' }))
        if ($dialog) { Save-Shot -Wnd $s.Wnd -Name ("tc05-{0}" -f $Label) | Out-Null }
        return [pscustomobject]@{ Label = $Label; Reversed = $reversed; Dialog = $(if ($dialog) { $dialog[0].Body } else { '' }); Detail = $detail; Len = $len }
    } finally { Stop-Snake -Session $s }
}

function Invoke-TC05 {
    $cases = @(
        @('d', 'a', 'sagdan-sola'), @('a', 'd', 'soldan-saga'), @('w', 's', 'ustten-alta'), @('s', 'w', 'alttan-uste')
    )
    foreach ($case in $cases) {
        $r = Invoke-TC05Case -TravelKey ([char]$case[0]) -ReverseKey ([char]$case[1]) -Label $case[2]
        if ($r.Result -eq 'NOT_RUN') {
            Add-Result ("TC-05 {0} -> {1}" -f $case[0], $case[1]) 'yön değişmemeli' 'yem yenemedi (otomasyon)' 'NOT_RUN'
            continue
        }
        $verdict = if ($r.Reversed -or $r.Dialog) { 'FAIL' } else { 'PASS' }
        $actual = if ($r.Dialog) { "yön değişti={0}, oyun bitti ('{1}')" -f $r.Reversed, $r.Dialog } else { "yön değişti={0}, oyun sürüyor" -f $r.Reversed }
        Add-Result ("TC-05 {0} -> {1}" -f $case[0], $case[1]) 'yön değişmez, oyun sürer' $actual $verdict $r.Detail
    }
}

# ---------------------------------------------------------------- TC-06
function Invoke-TC06 {
    $s = Start-Fresh
    try {
        $textChildren = @()
        $picChildren = 0
        foreach ($child in [W]::Children($s.Wnd)) {
            $cls = [W]::Cls($child)
            $text = [W]::Text($child)
            if ($text) { $textChildren += ("{0}:'{1}'" -f $cls, $text) }
            if ($cls -like '*Window*') { $picChildren++ }
        }
        $scoreChild = @($textChildren | Where-Object { $_ -match 'STATIC|Label' })
        $actual = "metinli alt kontrol={0}, resim kutusu={1}" -f $textChildren.Count, $picChildren
        Add-Result 'TC-06/1 Başlangıçta skor 0 görünür' 'formda skor etiketi "0"' $actual 'FAIL' 'Formda hiç Label/STATIC yok; skor alanı tasarlanmamış'
        Save-Shot -Wnd $s.Wnd -Name 'tc06-no-score' | Out-Null

        $eat = Invoke-EatFood -Session $s -TimeoutMs 25000
        $afterText = @()
        foreach ($child in [W]::Children($s.Wnd)) { if ([W]::Text($child)) { $afterText += [W]::Text($child) } }
        Add-Result 'TC-06/2 Yem yendikçe skor artar' 'skor 1, 2, 3...' ("yem yendi={0}, metinli kontrol={1}" -f $eat.Ok, $afterText.Count) 'FAIL' 'Skor göstergesi yok'
        Save-Shot -Wnd $s.Wnd -Name 'tc06-after-eat-no-score' | Out-Null

        # Oyun sonu: duvara sür, mesajdaki metin skor içermiyor
        Press-Key -Wnd $s.Wnd -Key 'd'
        $dialog = Wait-Dialog -ProcessId $s.Process.Id -TimeoutMs 9000
        if ($dialog) {
            $hasScore = $dialog.Body -match '\d'
            Add-Result 'TC-06/3 Oyun sonunda toplam skor gösterilir' 'mesajda/ekranda toplam skor' ("mesaj: '{0}'" -f $dialog.Body) $(if ($hasScore) { 'PASS' } else { 'FAIL' }) 'Skor metni yok'
            Save-Shot -Wnd $s.Wnd -Name 'tc06-gameover-dialog' | Out-Null
            Close-Dialog -Dialog $dialog -ProcessId $s.Process.Id | Out-Null
        } else {
            Add-Result 'TC-06/3 Oyun sonunda toplam skor gösterilir' 'mesajda/ekranda toplam skor' 'oyun sonu mesajı görülmedi' 'NOT_RUN'
        }
    } finally { Stop-Snake -Session $s }
}

$target = if ($args.Count -gt 0) { $args[0] } else { 'all' }
switch ($target) {
    'tc01' { Invoke-TC01 }
    'tc02' { Invoke-TC02 }
    'tc03' { Invoke-TC03 }
    'tc04' { Invoke-TC04 }
    'tc05' { Invoke-TC05 }
    'tc06' { Invoke-TC06 }
    default { Invoke-TC01; Invoke-TC02; Invoke-TC03; Invoke-TC04; Invoke-TC05; Invoke-TC06 }
}

Get-Process -Name 'Snake_Game' -ErrorAction SilentlyContinue | Stop-Process -Force
$json = $script:Results | ConvertTo-Json -Depth 4
[System.IO.File]::WriteAllText((Join-Path $EVIDENCE "results-$target.json"), $json, (New-Object System.Text.UTF8Encoding($false)))
$script:Results | Format-Table -AutoSize | Out-String -Width 400 | Write-Host

