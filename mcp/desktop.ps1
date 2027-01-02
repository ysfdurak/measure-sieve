# Measure Sieve · Power BI Desktop sorgu köprüsü (yalnızca okur)
# Açık Power BI Desktop'ın yerel Analysis Services motoruna bağlanır ve DAX sorgularını çalıştırır.
# Girdi (-InFile, UTF-8 JSON):  { "port": 51234, "queries": [ { "id": "v1", "dax": "EVALUATE ..." } ] }
# Çıktı (-OutFile, UTF-8 JSON): { "ok": true, "results": [ { "id": "v1", "columns": [...], "rows": [[...]], "error": null } ] }
# Veri, Türkçe karakterler bozulmasın diye konsol yerine UTF-8 geçici dosyalarla taşınır (Windows PowerShell 5.1 konsolu UTF-8 değildir).
# Yalnızca EVALUATE sorguları çalıştırılır (başında yalnız o sorguya özgü DEFINE MEASURE olabilir); modeli değiştiren hiçbir komut gönderilmez.
param([Parameter(Mandatory = $true)][string]$InFile, [Parameter(Mandatory = $true)][string]$OutFile)
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$inv = [System.Globalization.CultureInfo]::InvariantCulture

function J([object]$v) {
  if ($null -eq $v -or $v -is [System.DBNull]) { return 'null' }
  if ($v -is [bool]) { if ($v) { return 'true' } else { return 'false' } }
  if ($v -is [datetime]) { return '"' + $v.ToString('yyyy-MM-ddTHH:mm:ss.fff', $inv) + '"' }
  if ($v -is [byte] -or $v -is [int16] -or $v -is [int32] -or $v -is [int64] -or $v -is [decimal] -or $v -is [double] -or $v -is [single]) {
    $d = [double]$v
    if ([double]::IsNaN($d) -or [double]::IsInfinity($d)) { return '"' + $d.ToString($inv) + '"' }
    return $d.ToString('R', $inv)
  }
  $s = [string]$v
  $sb = New-Object System.Text.StringBuilder
  [void]$sb.Append('"')
  foreach ($ch in $s.ToCharArray()) {
    switch ($ch) {
      '"' { [void]$sb.Append('\"') } '\' { [void]$sb.Append('\\') }
      "`n" { [void]$sb.Append('\n') } "`r" { [void]$sb.Append('\r') } "`t" { [void]$sb.Append('\t') }
      default { if ([int]$ch -lt 32) { [void]$sb.Append('\u' + ([int]$ch).ToString('x4')) } else { [void]$sb.Append($ch) } }
    }
  }
  [void]$sb.Append('"')
  return $sb.ToString()
}

# Rol ve kullanıcı bağlantı metnine girer: ayraç taşıyan değer reddedilir, başka bağlantı ayarı eklenemez
function Get-Identity([string]$role, [string]$user, [string]$db) {
  foreach ($x in $role, $user, $db) { if ($x -match '[;="'']|[\x00-\x1f]') { throw "Rol ya da kullanıcı adı bu işaretleri taşıyamaz: ; = `" '" } }
  $(if ($db) { ";Initial Catalog=$db" }) + $(if ($role) { ";Roles=$role" }) + $(if ($user) { ";EffectiveUserName=$user" })
}
function Clear-Cache($conn) {
  $c = $conn.CreateCommand(); $c.CommandText = '<Batch xmlns="http://schemas.microsoft.com/analysisservices/2003/engine"><ClearCache><Object><DatabaseID>' + [System.Security.SecurityElement]::Escape($conn.Database) + '</DatabaseID></Object></ClearCache></Batch>'; [void]$c.ExecuteNonQuery()
}

function Find-Adomd {
  $c = @()
  if ($env:MEASURE_SIEVE_ADOMD) { $c += $env:MEASURE_SIEVE_ADOMD }
  # Çalışan Power BI Desktop'ın kendi klasörü (Microsoft Store sürümünde WindowsApps listelenemeyebilir, ama yol okunabilir)
  foreach ($p in (Get-Process -Name PBIDesktop -ErrorAction SilentlyContinue)) {
    try { if ($p.Path) { $c += (Join-Path (Split-Path $p.Path) 'Microsoft.PowerBI.AdomdClient.dll') } } catch { }
  }
  $c += "$env:ProgramFiles\Microsoft Power BI Desktop\bin\Microsoft.PowerBI.AdomdClient.dll"
  $c += (Get-ChildItem "$env:ProgramFiles\WindowsApps\Microsoft.MicrosoftPowerBIDesktop_*\bin\Microsoft.PowerBI.AdomdClient.dll" -ErrorAction SilentlyContinue | Sort-Object FullName -Descending | ForEach-Object FullName)
  $c += (Get-ChildItem "$env:ProgramFiles\Microsoft SQL Server Management Studio*\Common7\IDE\Microsoft.AnalysisServices.AdomdClient.dll" -ErrorAction SilentlyContinue | ForEach-Object FullName)
  foreach ($p in $c) { if ($p -and (Test-Path $p)) { return $p } }
  return $null
}

$req = [System.IO.File]::ReadAllText($InFile, $utf8) | ConvertFrom-Json
$out = New-Object System.Text.StringBuilder
try {
  if ($env:MEASURE_SIEVE_MOCK) {
    # Test modu: motor yerine sorgu metninden türetilmiş sabit sonuçlar döner
    $conn = $null
  } else {
    $dll = Find-Adomd
    if (-not $dll) { throw 'ADOMD istemcisi bulunamadı. Power BI Desktop kurulu olmalı ya da MEASURE_SIEVE_ADOMD ortam değişkeni DLL yolunu göstermeli.' }
    # Sınıf adını DLL'in içinden bul: sürümler arasında ad alanı farklı olabilir
    $asm = [System.Reflection.Assembly]::LoadFrom($dll)
    $type = $null
    try { $type = $asm.GetExportedTypes() | Where-Object { $_.Name -eq 'AdomdConnection' } | Select-Object -First 1 } catch { }
    if (-not $type) { throw "AdomdConnection sınıfı bulunamadı: $dll" }
    $conn = [Activator]::CreateInstance($type, @("Data Source=localhost:$($req.port)" + (Get-Identity $req.role $req.user $req.db)))
    $conn.Open()
  }
  [void]$out.Append('{"ok":true,"results":[')
  $first = $true
  foreach ($q in $req.queries) {
    if (-not $first) { [void]$out.Append(',') }; $first = $false
    [void]$out.Append('{"id":' + (J $q.id) + ',')
    if ($q.dax -notmatch '^\s*(?:DEFINE\s+MEASURE\b[\s\S]*?\n)?EVALUATE\b') { [void]$out.Append('"columns":[],"rows":[],"error":"only EVALUATE"}'); continue }
    try {
      if ($env:MEASURE_SIEVE_MOCK) {
        $h = 0; foreach ($ch in $q.dax.ToCharArray()) { $h = ($h * 31 + [int]$ch) % 1000003 }
        if ($env:MEASURE_SIEVE_MOCK -eq 'shift' -and $q.dax -match 'SHIFTME') { $h = $h + 1 }
        [void]$out.Append('"columns":["[x]","[v]"],"rows":[[' + (J $q.dax) + ',' + (J ([double]$h)) + '],[' + (J 'b') + ',null]],"ms":' + ($h % 900) + ',"error":null}')
        continue
      }
      $cmd = $conn.CreateCommand(); $cmd.CommandText = $q.dax; $cmd.CommandTimeout = $(if ($req.limit) { [int]$req.limit } else { 120 })
      if ($req.cold) { try { Clear-Cache $conn } catch { } }
      $sw = [System.Diagnostics.Stopwatch]::StartNew(); $r = $cmd.ExecuteReader()
      # Satır okurken de hata çıkabilir: sonuç önce ayrı yazılır, yarım kalırsa çıktıya hiç girmez (2 Ocak 2027: bozuk bir ölçü bütün ölçümü okunmaz yapıyordu)
      $one = New-Object System.Text.StringBuilder
      $cols = @(); for ($i = 0; $i -lt $r.FieldCount; $i++) { $cols += (J $r.GetName($i)) }
      [void]$one.Append('"columns":[' + ($cols -join ',') + '],"rows":[')
      $rf = $true; $n = 0
      while ($r.Read() -and $n -lt 5000) {
        if (-not $rf) { [void]$one.Append(',') }; $rf = $false; $n++
        $vals = @(); for ($i = 0; $i -lt $r.FieldCount; $i++) { $vals += (J $r.GetValue($i)) }
        [void]$one.Append('[' + ($vals -join ',') + ']')
      }
      $r.Close()
      [void]$one.Append('],"ms":' + $sw.ElapsedMilliseconds + ',"error":null}')
      [void]$out.Append($one.ToString())
    } catch {
      $why = $_.Exception.Message; if ($r) { try { $r.Close() } catch { }; $r = $null }   # açık kalan okuyucu sonraki sorguyu engeller
      [void]$out.Append('"columns":[],"rows":[],"error":' + (J $why) + '}')
    }
  }
  [void]$out.Append(']}')
  if ($conn) { $conn.Close() }
  [System.IO.File]::WriteAllText($OutFile, $out.ToString(), $utf8)
} catch {
  [System.IO.File]::WriteAllText($OutFile, '{"ok":false,"error":' + (J $_.Exception.Message) + '}', $utf8)
}
