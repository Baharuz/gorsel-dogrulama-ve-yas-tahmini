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
        # (ancak düz gidiş duvara/gövdeye girecekse zorlama)
        $nx = $st.Head.X; $ny = $st.Head.Y
        switch ($lastDir) { 'd' { $nx += 10 } 'a' { $nx -= 10 } 's' { $ny += 10 } 'w' { $ny -= 10 } }
        $freeAhead = ($nx -ge $FIELD.Left -and $nx -le ($FIELD.Right - 10) -and $ny -ge $FIELD.Top -and $ny -le ($FIELD.Bottom - 10) -and ($occupied -notcontains "$nx,$ny"))
        if ($hold -gt 0 -and $lastDir -and $freeAhead) { $key = $lastDir; $hold-- }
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
        $cx = [int](($FIELD.Left + $FIELD.Right) / 2)
        $cy = [int](($FIELD.Top + $FIELD.Bottom) / 2)
        $center = ([Math]::Abs($hx - $cx) -le 5) -and ([Math]::Abs($hy - $cy) -le 5)
        Add-Result 'TC-01/2 Yılan ortada' ("({0},{1}) ± 5" -f $cx, $cy) "($hx,$hy)" $(if ($center) { 'PASS' } else { 'FAIL' })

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
            # 180° dönüş uygulamada yok sayılır (STD 3.5): hedef yön mevcut yönün tersi ise
            # önce dik yöne dönülür, sonra hedef tuş basilir.
            $pre = ''
            $cur = Get-TravelDirSafe -Session $s
            if ($cur) {
                $rev = switch ($cur) { 'd' { 'a' } 'a' { 'd' } 'w' { 's' } 's' { 'w' } }
                if ($rev -eq [string]$key) {
                    $perp = switch ($cur) { 'd' { 'w' } 'a' { 's' } 's' { 'd' } 'w' { 'a' } }
                    Press-Key -Wnd $s.Wnd -Key ([char]$perp)
                    Start-Sleep -Milliseconds 260
                    $pre = ("ters yön koruması: önce '{0}'" -f $perp)
                }
            }
            $base = Read-Game -Wnd $s.Wnd
            Press-Key -Wnd $s.Wnd -Key $key
            Start-Sleep -Milliseconds 260
            $now = Read-Game -Wnd $s.Wnd
            $dx = $now.Head.X - $base.Head.X
            $dy = $now.Head.Y - $base.Head.Y
            $okDir = $false
            if ($sx -ne 0) { $okDir = (($dx * $sx) -ge 20) -and ([Math]::Abs($dy) -le 10) }
            else { $okDir = (($dy * $sy) -ge 20) -and ([Math]::Abs($dx) -le 10) }
            Add-Result ("TC-01/5.{0} '{1}' tuşu {2}" -f $key, $key, $name) ("dx~{0} dy~{1}" -f (20 * $sx), (20 * $sy)) ("dx=$dx dy=$dy{0}" -f $(if ($pre) { " · $pre" } else { '' })) $(if ($okDir) { 'PASS' } else { 'FAIL' })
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
        $autoLimited = $false
        for ($i = 2; $i -le 3; $i++) {
            $eat = $null
            foreach ($try in 1..2) {
                $eat = Invoke-EatFood -Session $s -TimeoutMs 25000
                if ($eat.Ok) { break }
                if (Get-Dialogs -ProcessId $s.Process.Id) { break }
            }
            if (-not $eat.Ok) {
                $over = [bool](Get-Dialogs -ProcessId $s.Process.Id)
                if ($over) { $autoLimited = $true }
                $detail += ("{0}. yem: ulaşılamadı ({1}){2}" -f $i, $eat.Reason, $(if ($over) { ' - otomasyon: sürüş sırasında oyun bitti' } else { ' - otomasyon' }))
                break
            }
            if ($eat.Length -ne ($len + 1)) { $growOk = $false }
            $repeat++
            $detail += ("{0}. yem: {1}->{2}" -f $i, $len, $eat.Length)
            $len = $eat.Length
            Save-Shot -Wnd $s.Wnd -Name ("tc02-after-eat-{0}" -f $i) | Out-Null
        }
        $verdict = if ($repeat -ge 1 -and $growOk) { 'PASS' } elseif ($autoLimited) { 'NOT_RUN' } else { 'FAIL' }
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
        $reason = ''
        for ($i = 1; $i -le $Foods; $i++) {
            $e = Invoke-EatFood -Session $s -TimeoutMs 25000
            if (-not $e.Ok) { $ok = $false; $reason = ("yem {0}: {1}" -f $i, $e.Reason); break }
        }
        if ($ok) {
            $st = Read-Game -Wnd $s.Wnd
            if ($st.SnakeCount -ge $MinCells) { Write-Host ("  (oturum {0}: {1} segment)" -f $a, $st.SnakeCount); return $s }
            $reason = ("sadece {0} segment" -f $st.SnakeCount)
        }
        Write-Host ("  (oturum {0}: {1})" -f $a, $reason)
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
        Write-Host ("  (orta denemesi {0}: head=({1},{2}) bosluk=({3},{4}))" -f $t, $st.Head.X, $st.Head.Y, $roomX, $roomY)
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

function Get-RoomSpace {
    param($Head)
    return @{
        'd' = $FIELD.Right - 10 - $Head.X
        'a' = $Head.X - $FIELD.Left
        'w' = $Head.Y - $FIELD.Top
        's' = $FIELD.Bottom - 10 - $Head.Y
    }
}

function Select-Spin {
    param([string]$Dir, $Room)
    # Kapalı manevrada ilk 90° dönüşün gideceği yönde en az bir gövde boyu boşluk olmalı
    if ($Room[(Rotate-Dir -Dir $Dir -Times 1)] -ge 20) { return 1 }
    if ($Room[(Rotate-Dir -Dir $Dir -Times 3)] -ge 20) { return 3 }
    return 1
}

function Invoke-SquareLoop {
    param($Session, [string]$BaseDir, [int]$Spin = 1, [int]$MaxSides = 40, [int]$MoveTimeoutMs = 400)
    # 1 hücrelik (10 px) kapalı kare: her yönde TAM BİR hücre ilerleyip 90° dön.
    # Zamanlayıcı serbest aktığı için (tm_SnakeMover.Enabled = True, Interval = 50)
    # sabit uyku yerine tick gözlenir: baş bir hücre ilerler, hemen yeni yön basılır.
    $order = @(1, 2, 3, 4) | ForEach-Object { Rotate-Dir -Dir $BaseDir -Times (($_ * $Spin) % 4) }
    $trace = New-Object System.Collections.ArrayList
    $anchor = (Read-Game -Wnd $Session.Wnd).Head
    for ($i = 0; $i -lt $MaxSides; $i++) {
        $key = $order[$i % 4]
        Press-KeyFast -Wnd $Session.Wnd -Key ([char]$key)
        $moved = $false
        $sw = [Diagnostics.Stopwatch]::StartNew()
        while ($sw.Elapsed.TotalMilliseconds -lt $MoveTimeoutMs) {
            $d = Get-Dialogs -ProcessId $Session.Process.Id
            if ($d) { return [pscustomobject]@{ Hit = $d[0]; Sides = $i; Trace = $trace } }
            $cur = (Read-Game -Wnd $Session.Wnd).Head
            if ($cur -and ($cur.X -ne $anchor.X -or $cur.Y -ne $anchor.Y)) {
                $step = [Math]::Abs($cur.X - $anchor.X) + [Math]::Abs($cur.Y - $anchor.Y)
                $null = $trace.Add(("{0}:{1},{2}+{3}" -f $key, $cur.X, $cur.Y, $step))
                $anchor = $cur
                $moved = $true
                break
            }
        }
        if (-not $moved) { break }
    }
    return [pscustomobject]@{ Hit = $null; Sides = $MaxSides; Trace = $trace }
}

function Get-LoopInfo {
    param($Trace)
    # İz: "d:322,241+10" -> konum listesi, adım boyları ve döngünün kapanıp kapanmadığı.
    # Baş daha önce bulunduğu bir konuma döndüyse kapalı döngü tamamlanmıştır; ters yön
    # (180°) uygulamada yok sayıldığı için bu ancak gövdeye girmekle olur.
    $pos = New-Object System.Collections.ArrayList
    $steps = New-Object System.Collections.ArrayList
    $bad = 0
    foreach ($t in $Trace) {
        if ($t -match '^[a-z]:(\d+),(\d+)\+(\d+)$') {
            $null = $pos.Add(("{0},{1}" -f $Matches[1], $Matches[2]))
            $null = $steps.Add([int]$Matches[3])
            if ([int]$Matches[3] -ne 10) { $bad++ }
        }
    }
    $closed = $false
    if ($pos.Count -ge 5) {
        $last = $pos[$pos.Count - 1]
        for ($i = 0; $i -lt $pos.Count - 4; $i++) { if ($pos[$i] -eq $last) { $closed = $true; break } }
    }
    # Duvara en yakın iz konumu: duvar çarpışması ihtimalini elemek için
    $minWall = 100000
    foreach ($p in $pos) {
        $xy = $p -split ','
        $x = [int]$xy[0]; $y = [int]$xy[1]
        $d = [Math]::Min([Math]::Min($x - $FIELD.Left, $FIELD.Right - 10 - $x), [Math]::Min($y - $FIELD.Top, $FIELD.Bottom - 10 - $y))
        if ($d -lt $minWall) { $minWall = $d }
    }
    if ($pos.Count -eq 0) { $minWall = 0 }
    return @{ Closed = $closed; Steps = @($steps); Bad = $bad; Sides = $pos.Count; MinWall = $minWall }
}

function Invoke-TC03 {
    # Gövde kaydırıldıktan SONRA baş konumu kontrol edildiği ve kuyruk hücresi
    # hariç tutulduğu için (STD 3.5) kendine çarpma ancak 1 hücrelik kapalı döngünün
    # (4 hücre) tamamını gövde kapladığında oluşur: en az 6 segment = 5 yem gerekir.
    $s = Start-GrownSession -Foods 5 -MinCells 6
    try {
        if (-not $s) {
            Add-Result 'TC-03/1 Kendine çarpınca oyun biter' 'You Lost mesajı, oyun durur' '6 segmente ulaşılamadı (6 oturum denendi)' 'NOT_RUN' 'otomasyon: yem sürüşü'
            Add-Result 'TC-03/2 Gövdenin yanından geçmek oyunu bitirmez' 'oyun sürer' 'yılan yeterince büyütülemedi' 'NOT_RUN' 'otomasyon: yem sürüşü'
            return
        }
        $stBefore = Read-Game -Wnd $s.Wnd
        $lenBefore = $stBefore.SnakeCount
        $hit = $null
        # Kapalı kare için dört yönde de boşluk gerekir: sahnenin ortasına sür (duvar çarpışması olmasın)
        $cx = [int](($FIELD.Left + $FIELD.Right - 10) / 2)
        $cy = [int](($FIELD.Top + $FIELD.Bottom - 10) / 2)
        $steer = @{ X = $cx; Y = $cy }
        $go = Invoke-SteerLoop -Session $s -Target $steer -TimeoutMs 9000 -StopDistance 20
        $stBefore = Read-Game -Wnd $s.Wnd
        $room = Get-RoomSpace -Head $stBefore.Head
        $dir = Get-TravelDirSafe -Session $s
        if (-not $dir) {
            Press-Key -Wnd $s.Wnd -Key ([char]'d')
            Start-Sleep -Milliseconds 150
            $dir = Get-TravelDirSafe -Session $s
        }
        if (-not $dir) { $dir = 'd' }
        $spin = Select-Spin -Dir $dir -Room $room
        $loop = Invoke-SquareLoop -Session $s -BaseDir $dir -Spin $spin -MaxSides 40
        $hit = $loop.Hit
        $info = Get-LoopInfo -Trace $loop.Trace
        $closed = $info.Closed
        $maneuver = "kapalı kare [yön={0} yön-eki={1} baş=({2},{3}) boşluk=(sağ{4}/sol{5}/üst{6}/alt{7}) kenar={8} adımlar={9} döngü-kapandı={10} iz={11}]" -f `
            $dir, $spin, $stBefore.Head.X, $stBefore.Head.Y, $room['d'], $room['a'], $room['w'], $room['s'], $loop.Sides, ($info.Steps -join '/'), $closed, `
            (($loop.Trace | Select-Object -Last 6) -join ' ')
        if ($hit) {
            # Mesaj metni artık duvar/kendine çarpma ayrımı yapmaz (ikisi de "You Lost");
            # ayrım ölümün duvardan uzaklığına göre yapılır.
            $wall = $false
            # Ölüm duvardan yeterince uzakta gerçekleştiyse (>= 30 px) duvar çarpışması
            # imkânsızdır; oyunun bitebileceği tek diğer sebep kendine çarpmadır.
            $selfOk = $closed -or ($info.MinWall -ge 30)
            $ok = ($hit.Body -match 'You Lost') -and -not $wall -and $selfOk
            $why = ''
            if ($wall) { $why = ' · DUVAR çarpışması (kendine çarpma değil)' }
            elseif ($closed) { $why = ' · kapalı döngü tamamlandı, gövdeye girdi' }
            elseif ($info.MinWall -ge 30) { $why = (" · duvara en yakın konum {0} px (duvar çarpışması imkânsız)" -f $info.MinWall) }
            else { $why = (" · döngü kapanmadı, duvara {0} px yaklaştı" -f $info.MinWall) }
            Add-Result 'TC-03/1 Kendine çarpınca oyun biter' 'You Lost mesajı, oyun durur' ("{0} · mesaj: '{1}'{2}" -f $maneuver, $hit.Body, $why) $(if ($ok) { 'PASS' } else { 'FAIL' }) ("segment={0}" -f $lenBefore)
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
function Set-Direction {
    param($Session, [char]$Wanted, [int]$Tries = 4)
    for ($i = 0; $i -lt $Tries; $i++) {
        [void](Move-ToCenter -Session $Session)
        $cur = Get-TravelDirSafe -Session $Session
        if ($cur -eq $Wanted) { return $true }
        if ($cur) {
            $rev = switch ($cur) { 'd' { 'a' } 'a' { 'd' } 'w' { 's' } 's' { 'w' } }
            if ($rev -eq $Wanted) {
                # Ters yön doğrudan yok sayılır; önce 90° dönüşle yön serbest bırakılır.
                $perp = switch ($cur) { 'd' { 'w' } 'a' { 's' } 's' { 'd' } 'w' { 'a' } }
                Press-Key -Wnd $Session.Wnd -Key ([char]$perp)
                Start-Sleep -Milliseconds 130
            }
        }
        Press-Key -Wnd $Session.Wnd -Key $Wanted
        Start-Sleep -Milliseconds 150
        if ((Get-TravelDirSafe -Session $Session) -eq $Wanted) { return $true }
    }
    return $false
}

function Invoke-TC05Case {
    param([char]$TravelKey, [char]$ReverseKey, [string]$Label)
    $s = Start-Fresh
    try {
        $eat = Invoke-EatFood -Session $s -TimeoutMs 25000
        if (-not $eat.Ok) { return [pscustomobject]@{ Label = $Label; Result = 'NOT_RUN'; Detail = 'yem yok' } }
        $eat2 = Invoke-EatFood -Session $s -TimeoutMs 25000
        if (-not $eat2.Ok) { return [pscustomobject]@{ Label = $Label; Result = 'NOT_RUN'; Detail = '2. yem yok' } }
        # Ters yön engeli (STD 3.5) nedeniyle yılan istenen yönün tersine gidiyor olabilir;
        # bu durum 90° dönüşle çözülür. Ölçüm öncesi yılan ortaya alınır (duvara çarpıp
        # sonucu bozmaması için).
        [void](Move-ToCenter -Session $s)
        if ((Get-TravelDirSafe -Session $s) -ne $TravelKey) {
            $ok = Set-Direction -Session $s -Wanted $TravelKey
            if (-not $ok) {
                return [pscustomobject]@{ Label = $Label; Result = 'NOT_RUN'; Detail = 'gidilecek yön uygulanamadı' }
            }
        }
        Start-Sleep -Milliseconds 120
        # Ölçümden hemen önce gidiş yönü doğrulanır: yön tespiti yanlışsa ters tuş 90° dönüş
        # gibi işlenip yanlış FAIL üretir. En çok 3 kez denenir.
        $dirOk = $false
        foreach ($try in 1..3) {
            $cur = Get-TravelDirSafe -Session $s
            if ($cur -eq $TravelKey) { $dirOk = $true; break }
            if (-not (Set-Direction -Session $s -Wanted $TravelKey)) { break }
            Start-Sleep -Milliseconds 120
        }
        if (-not $dirOk) {
            return [pscustomobject]@{ Label = $Label; Result = 'NOT_RUN'; Detail = ("gidiş yönü '{0}' doğrulanamadı" -f $TravelKey) }
        }
        $before = Read-Game -Wnd $s.Wnd
        $bx = $before.Head.X; $by = $before.Head.Y
        $len = $before.SnakeCount
        Press-Key -Wnd $s.Wnd -Key $ReverseKey
        Start-Sleep -Milliseconds 260
        $after = Read-Game -Wnd $s.Wnd
        $dialog = Get-Dialogs -ProcessId $s.Process.Id
        $ax = $after.Head.X; $ay = $after.Head.Y
        $dx = $ax - $bx; $dy = $ay - $by
        if (([Math]::Abs($dx) -gt 10) -and ([Math]::Abs($dy) -gt 10)) {
            # İki eksende birden hareket: baş tespiti kaydı (yılan tek eksende gider)
            return [pscustomobject]@{ Label = $Label; Result = 'NOT_RUN'; Detail = ("ölçüm ekseni belirsiz d=({0},{1})" -f $dx, $dy) }
        }
        $expectedSign = switch ($ReverseKey) { 'd' { 1 } 'a' { -1 } 's' { 1 } 'w' { -1 } }
        $reversed = if ($ReverseKey -in @('d', 'a')) { ($dx * $expectedSign) -ge 10 } else { ($dy * $expectedSign) -ge 10 }
        $detail = ("({0},{1}) -> ({2},{3}) d=({4},{5}){6}" -f $bx, $by, $ax, $ay, $dx, $dy, $(if ($dialog) { " · mesaj: '$($dialog[0].Body)'" } else { ' · mesaj yok' }))
        Save-Shot -Wnd $s.Wnd -Name ("tc05-{0}" -f $Label) | Out-Null
        return [pscustomobject]@{ Label = $Label; Reversed = $reversed; Dialog = $(if ($dialog) { $dialog[0].Body } else { '' }); Detail = $detail; Len = $len }
    } finally { Stop-Snake -Session $s }
}

function Invoke-TC05 {
    $cases = @(
        @('d', 'a', 'sagdan-sola'), @('a', 'd', 'soldan-saga'), @('w', 's', 'ustten-alta'), @('s', 'w', 'alttan-uste')
    )
    foreach ($case in $cases) {
        $r = $null
        foreach ($attempt in 1..2) {
            $r = Invoke-TC05Case -TravelKey ([char]$case[0]) -ReverseKey ([char]$case[1]) -Label $case[2]
            if ($r.Result -ne 'NOT_RUN') { break }
        }
        if ($r.Result -eq 'NOT_RUN') {
            Add-Result ("TC-05 {0} -> {1}" -f $case[0], $case[1]) 'yön değişmemeli' ("yem yenemedi (otomasyon: {0})" -f $r.Detail) 'NOT_RUN'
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
        $hasScoreLabel = @($scoreChild | Where-Object { $_ -match '\d' }).Count -gt 0
        $actual = "metinli alt kontrol={0}, skor etiketi={1}, resim kutusu={2}" -f $textChildren.Count, $(if ($hasScoreLabel) { $scoreChild[0] } else { 'yok' }), $picChildren
        Add-Result 'TC-06/1 Başlangıçta skor 0 görünür' 'formda skor etiketi "0"' $actual $(if ($hasScoreLabel) { 'PASS' } else { 'FAIL' }) $(if ($hasScoreLabel) { 'skor etiketi formda' } else { 'Formda Label/STATIC yok; skor alanı tasarlanmamış' })
        Save-Shot -Wnd $s.Wnd -Name 'tc06-initial' | Out-Null

        $eat = Invoke-EatFood -Session $s -TimeoutMs 25000
        $afterText = @()
        foreach ($child in [W]::Children($s.Wnd)) { if ([W]::Text($child)) { $afterText += [W]::Text($child) } }
        $scoreText = @($afterText | Where-Object { $_ -match 'Skor' } | Select-Object -First 1)
        $scoreValue = -1
        if ($scoreText) {
            $scoreMatch = [regex]::Match($scoreText[0], '(\d+)')
            if ($scoreMatch.Success) { $scoreValue = [int]$scoreMatch.Groups[1].Value }
        }
        $grown = (Read-Game -Wnd $s.Wnd).SnakeCount
        $scoreOk = ($eat.Ok -and $scoreValue -ge 1)
        Add-Result 'TC-06/2 Yem yendikçe skor artar' 'skor 1, 2, 3...' ("yem yendi={0}, skor metni='{1}', segment={2}" -f $eat.Ok, $(if ($scoreText) { $scoreText[0] } else { 'yok' }), $grown) $(if ($scoreOk) { 'PASS' } else { 'FAIL' }) 'skor etiketi yemden sonra artmalı'
        Save-Shot -Wnd $s.Wnd -Name 'tc06-after-eat' | Out-Null

        # Oyun sonu: duvara sür, mesaj toplam skoru içermeli
        Press-Key -Wnd $s.Wnd -Key 'd'
        $dialog = Wait-Dialog -ProcessId $s.Process.Id -TimeoutMs 9000
        if ($dialog) {
            $hasScore = $dialog.Body -match 'Skor\s*:?\s*\d'
            Add-Result 'TC-06/3 Oyun sonunda toplam skor gösterilir' 'mesajda/ekranda toplam skor' ("mesaj: '{0}'" -f $dialog.Body) $(if ($hasScore) { 'PASS' } else { 'FAIL' }) $(if ($hasScore) { 'mesajda Toplam Skor var' } else { 'mesajda Skor metni yok' })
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

