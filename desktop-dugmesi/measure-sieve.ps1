# Measure Sieve · Power BI Desktop'taki "External Tools / Dış Araçlar" düğmesi bunu çalıştırır.
# Ne yapar: açık modelin TANIMINI (tablo, sütun, ölçü, ilişki; veri satırı değil) Desktop'ın kendi motorundan okur, raporun kayıtlı
# dosyasından sayfaları okur ve sonucu kendi penceresinde gösterir (WebView2; yoksa Edge'in uygulama penceresi). İnternete çıkmaz.
# Modele yalnız kullanıcı pencerede "sil", "uygula" ya da "geri al" deyince yazar: kullanılmayan ölçüyü siler ya da dört sağlık bulgusunu düzeltir (gizleme, toplama, biçim, tek bölmeli formül). Önce modelin tanımını yedekler.
# Windows PowerShell 5.1 ile çalışır (Windows'ta hazır gelir).
param([string]$Server, [string]$Database, [string]$File, [switch]$NoOpen, [string]$OutFile)
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$clock = [System.Diagnostics.Stopwatch]::StartNew(); $steps = @(); $wait = $null
$tr = (Get-UICulture).TwoLetterISOLanguageName -eq 'tr'
function Say([string]$a, [string]$b) { if ($tr) { $a } else { $b } }
function Show-Error([string]$m) {
  if ($NoOpen) { [Console]::Error.WriteLine($m); return }
  Add-Type -AssemblyName System.Windows.Forms
  [void][System.Windows.Forms.MessageBox]::Show($m, 'Measure Sieve', 'OK', 'Warning')
}
# Düğmeye basılır basılmaz görünen küçük pencere: ilk açılış yavaş bilgisayarda onlarca saniye sürebilir, kullanıcı boş ekrana bakmasın.
function Show-Wait {
  if ($NoOpen) { return }
  Add-Type -AssemblyName System.Windows.Forms, System.Drawing
  $f = New-Object System.Windows.Forms.Form -Property @{ Text = 'Measure Sieve'; FormBorderStyle = 'FixedDialog'; ControlBox = $false; StartPosition = 'CenterScreen'; TopMost = $true; ClientSize = (New-Object System.Drawing.Size(380, 84)); BackColor = [System.Drawing.Color]::White }
  $l = New-Object System.Windows.Forms.Label -Property @{ Dock = 'Fill'; TextAlign = 'MiddleCenter'; Font = (New-Object System.Drawing.Font('Segoe UI', 10)) }
  $f.Controls.Add($l); $script:wait = $f
}
function Step([string]$name, [string]$text) {
  $script:steps += ('{0,7} ms  {1}' -f $clock.ElapsedMilliseconds, $name)
  if ($wait -and $text) { $wait.Controls[0].Text = $text; if (-not $wait.Visible) { $wait.Show(); $wait.Activate() }; $wait.Refresh(); [System.Windows.Forms.Application]::DoEvents() }
}
function Json([string]$s) {
  $sb = New-Object System.Text.StringBuilder
  foreach ($ch in $s.ToCharArray()) { if ($ch -eq '"' -or $ch -eq '\' -or $ch -eq '<' -or [int]$ch -lt 32 -or [int]$ch -gt 126) { [void]$sb.Append('\u' + ([int]$ch).ToString('x4')) } else { [void]$sb.Append($ch) } }
  '"' + $sb.ToString() + '"'
}

# ---------- Düğmeye basılan Desktop penceresi ----------
function Get-DesktopProcess {
  $all = @(Get-Process -Name PBIDesktop -ErrorAction SilentlyContinue)
  if ($Server -match ':(\d+)\s*$') {
    try {
      $port = $Matches[1]   # netstat: Get-NetTCPConnection modülünün yüklenmesi saniyeler alıyor. Durum sütunu Windows diline göre değişir, ona bakılmaz
      $line = @(& "$env:SystemRoot\System32\netstat.exe" -ano -p TCP) + @(& "$env:SystemRoot\System32\netstat.exe" -ano -p TCPv6) | Where-Object { $_ -match "^\s*TCP\s+\S+:$port\s+\S+:0\s" } | Select-Object -First 1
      $owner = [int](([string]$line).Trim() -split '\s+')[-1]
      $parent = (Get-CimInstance Win32_Process -Filter "ProcessId=$owner").ParentProcessId
      $hit = @($all | Where-Object { $_.Id -eq $parent }); if ($hit.Count) { return $hit[0] }
    } catch { }
  }
  if ($all.Count -eq 1) { return $all[0] }   # birden çok pencere varsa ve hangisi olduğu bilinmiyorsa tahmin edilmez
  return $null
}
function Test-Title([string]$path, [string]$title) {
  $n = [System.IO.Path]::GetFileNameWithoutExtension($path).Trim()
  if (-not $n -or -not $title) { return $false }
  $t = $title.Trim().TrimStart('*', [char]0x2022, ' ')
  return $t.Equals($n, 'OrdinalIgnoreCase') -or $t.StartsWith($n + ' - ', 'OrdinalIgnoreCase') -or $t.StartsWith($n + ' ' + [char]0x2022, 'OrdinalIgnoreCase') -or $t.StartsWith($n + '*', 'OrdinalIgnoreCase')
}
# Desktop'ın kendi "son dosyalar" listesi (User.zip, UserInterface/Settings.xml, FileHistory). Rapor Desktop'ın içinden açılınca Windows'un listesine düşmez.
# Zip'ten yalnız bu liste okunur; ayar ve kimlik bölümlerine dokunulmaz.
function Read-History([string]$zipPath) {
  Add-Type -AssemblyName System.IO.Compression; $out = @()
  $fs = New-Object System.IO.FileStream($zipPath, 'Open', 'Read', ([System.IO.FileShare]'ReadWrite, Delete'))
  try {
    $zip = New-Object System.IO.Compression.ZipArchive($fs, 'Read')
    foreach ($e in $zip.Entries) {
      if ($e.FullName -ne 'UserInterface/Settings.xml') { continue }
      $rd = New-Object System.IO.StreamReader($e.Open()); try { $x = [xml]$rd.ReadToEnd() } finally { $rd.Dispose() }
      foreach ($n in $x.UISettingsConfig.Entries.Entry) {
        if ($n.Type -ne 'FileHistory' -or $n.Value -notmatch '^s\[') { continue }   # değer: "s" + JSON listesi
        foreach ($h in ($n.Value.Substring(1) | ConvertFrom-Json)) { if ($h.filePath -and $out -notcontains $h.filePath) { $out += [string]$h.filePath } }
      }
    }
  } finally { $fs.Dispose() }
  return $out
}
# Desktop dış araca dosyanın yolunu vermez. Yol üç yerden bulunur: pencereyi açan komut satırı, Windows'un ve Desktop'ın "son dosyalar" listeleri.
# Hepsinde dosya adı pencere başlığıyla aynı olmalıdır; aynı adda iki ayrı dosya varsa seçilmez, kullanıcıya sorulur.
function Find-ReportFile($proc) {
  if (-not $proc) { return $null }
  $title = [string]$proc.MainWindowTitle; $found = @()
  try {
    $cmd = [string](Get-CimInstance Win32_Process -Filter "ProcessId=$($proc.Id)").CommandLine
    foreach ($m in [regex]::Matches($cmd, '"([^"]+\.(?:pbix|pbip))"|(?<=\s)([A-Za-z]:\\[^"]+?\.(?:pbix|pbip))(?=\s|$)', 'IgnoreCase')) { $p = if ($m.Groups[1].Success) { $m.Groups[1].Value } else { $m.Groups[2].Value }; if ((Test-Path -LiteralPath $p) -and (Test-Title $p $title)) { return $p } }
  } catch { }
  try {
    $sh = New-Object -ComObject WScript.Shell
    foreach ($l in (Get-ChildItem (Join-Path $env:APPDATA 'Microsoft\Windows\Recent') -Filter '*.lnk' -ErrorAction SilentlyContinue | Where-Object { $_.Name -match '\.pbi[xp]\.lnk$' -or (Test-Title $_.Name $title) })) {
      $p = [string]$sh.CreateShortcut($l.FullName).TargetPath
      if ($p -match '\.(pbix|pbip)$' -and (Test-Title $p $title) -and (Test-Path -LiteralPath $p) -and ($found -notcontains $p)) { $found += $p }
    }
  } catch { }
  foreach ($z in "$env:USERPROFILE\Microsoft\Power BI Desktop Store App\User.zip", "$env:LOCALAPPDATA\Microsoft\Power BI Desktop\User.zip", "$env:LOCALAPPDATA\Microsoft\Power BI Desktop SSRS\User.zip") {
    try { if (Test-Path -LiteralPath $z) { foreach ($p in (Read-History $z)) { if ((Test-Title $p $title) -and (Test-Path -LiteralPath $p) -and ($found -notcontains $p)) { $found += $p } } } } catch { }
  }
  if ($found.Count -eq 1) { return $found[0] }
  return $null
}
function Ask-File([string]$title) {
  if ($NoOpen) { return $null }
  Add-Type -AssemblyName System.Windows.Forms
  $d = New-Object System.Windows.Forms.OpenFileDialog
  $d.Title = (Say 'Açık raporun dosyasını seç' 'Pick the file of the open report') + $(if ($title) { ": $title" } else { '' })
  $d.Filter = 'Power BI (*.pbix;*.pbip)|*.pbix;*.pbip'
  if ($form) { $f = $form } elseif ($wait) { $f = $wait } else { $f = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false } }
  if ($d.ShowDialog($f) -eq 'OK') { return $d.FileName }
  return $null
}

# ---------- Açık modelin tanımı ----------
function Load-Tom($proc) {
  if ($script:tom) { return $script:tom }
  $dirs = @(); if ($env:MEASURE_SIEVE_TOM) { $dirs += (Split-Path $env:MEASURE_SIEVE_TOM) }
  if ($proc) { try { if ($proc.Path) { $dirs += (Split-Path $proc.Path) } } catch { } }
  foreach ($p in (Get-Process -Name PBIDesktop -ErrorAction SilentlyContinue)) { try { if ($p.Path) { $dirs += (Split-Path $p.Path) } } catch { } }
  $dirs += "$env:ProgramFiles\Microsoft Power BI Desktop\bin"
  $dll = $null
  foreach ($d in $dirs) { foreach ($n in 'Microsoft.PowerBI.Tabular.dll', 'Microsoft.AnalysisServices.Tabular.dll') { $c = Join-Path $d $n; if (-not $dll -and (Test-Path -LiteralPath $c)) { $dll = $c } } }
  if (-not $dll) { throw (Say 'Power BI Desktop ile gelen model kitaplığı bulunamadı.' 'The model library that ships with Power BI Desktop was not found.') }
  $types = [System.Reflection.Assembly]::LoadFrom($dll).GetExportedTypes()
  $serverType = $types | Where-Object { $_.Name -eq 'Server' -and $_.Namespace -like '*Tabular' } | Select-Object -First 1
  $jsonType = $types | Where-Object { $_.Name -eq 'JsonSerializer' -and $_.Namespace -like '*Tabular' } | Select-Object -First 1
  $script:tom = @{ server = $serverType; json = $jsonType; types = $types; dir = (Split-Path $dll) }
  return $script:tom
}
# Açık modele bağlanır ve verilen işi yapar; bağlantı her durumda kapanır
function Use-Model($proc, [scriptblock]$Do) {
  $tom = Load-Tom $proc; $srv = [Activator]::CreateInstance($tom.server)
  $srv.Connect("Data Source=$Server")
  try {
    $db = $null
    foreach ($x in $srv.Databases) { if ($x.Name -eq $Database -or $x.ID -eq $Database) { $db = $x } }
    if (-not $db -and $srv.Databases.Count -eq 1) { $db = $srv.Databases[0] }
    if (-not $db) { throw (Say 'Açık raporda okunacak model yok (rapor hâlâ açılıyor, boş ya da canlı bağlantılı olabilir).' 'The open report has no model to read (it may still be opening, be empty or use a live connection).') }
    & $Do $db
  } finally { $srv.Disconnect() }
}
function Get-Bim($db) {
  $m = $script:tom.json.GetMethods() | Where-Object { $_.Name -eq 'SerializeDatabase' } | Sort-Object { $_.GetParameters().Count } | Select-Object -First 1
  $a = New-Object 'object[]' $m.GetParameters().Count; $a[0] = $db.PSObject.BaseObject
  return [string]$m.Invoke($null, $a)
}
# Zaman damgaları okumadan okumaya değişebilir; tanımın kendisi karşılaştırılır
function Get-Definition([string]$bim) { return [regex]::Replace($bim, '"(modifiedTime|structureModifiedTime|refreshedTime|lastProcessed|lastUpdate|lastSchemaUpdate|createdTimestamp)"\s*:\s*"[^"]*",?', '') -replace ',(?=\s*[}\]])', '' }
# Sütunların bellekte kapladığı yer (sözlük + veri). Okunamazsa boyut sütunu gösterilmez, başka bir şey etkilenmez.
function Get-Sizes($proc) {
  try {
    $dll = $null; foreach ($n in 'Microsoft.PowerBI.AdomdClient.dll', 'Microsoft.AnalysisServices.AdomdClient.dll') { $c = Join-Path (Load-Tom $proc).dir $n; if (-not $dll -and (Test-Path -LiteralPath $c)) { $dll = $c } }
    if (-not $dll) { return '' }
    $ct = [System.Reflection.Assembly]::LoadFrom($dll).GetExportedTypes() | Where-Object { $_.Name -eq 'AdomdConnection' } | Select-Object -First 1
    $cn = [Activator]::CreateInstance($ct, [object[]]@([string]"Data Source=$Server")); $cn.Open()
    try {
      $sum = @{}; $name = @{}
      $cmd = $cn.CreateCommand(); $cmd.CommandText = 'SELECT DIMENSION_NAME, COLUMN_ID, ATTRIBUTE_NAME, DICTIONARY_SIZE FROM $SYSTEM.DISCOVER_STORAGE_TABLE_COLUMNS WHERE COLUMN_TYPE = ''BASIC_DATA'''
      $rd = $cmd.ExecuteReader(); while ($rd.Read()) { $k = "$($rd[0])`t$($rd[1])"; $name[$k] = "$($rd[2])"; $sum[$k] = [double]$rd[3] }; $rd.Close()
      $cmd.CommandText = 'SELECT DIMENSION_NAME, COLUMN_ID, USED_SIZE FROM $SYSTEM.DISCOVER_STORAGE_TABLE_COLUMN_SEGMENTS'
      $rd = $cmd.ExecuteReader(); while ($rd.Read()) { $k = "$($rd[0])`t$($rd[1])"; if ($name.ContainsKey($k)) { $sum[$k] += [double]$rd[2] } }; $rd.Close()
      $list = foreach ($k in $name.Keys) { '[' + (Json ($k -split "`t")[0]) + ',' + (Json $name[$k]) + ',' + ([int64]$sum[$k]) + ']' }
      return '[' + ($list -join ',') + ']'
    } finally { $cn.Close() }
  } catch { $script:sizeError = $_.Exception.Message; return '' }
}

# Motorun kendi sayımları: sütunda farklı değer, tabloda satır, "bir" tarafında karşılığı olmayan anahtar. Veri satırı okunmaz. Okunamazsa ilgili sağlık kuralları susar.
function Get-Stats($proc) {
  try {
    $dll = $null; foreach ($n in 'Microsoft.PowerBI.AdomdClient.dll', 'Microsoft.AnalysisServices.AdomdClient.dll') { $c = Join-Path (Load-Tom $proc).dir $n; if (-not $dll -and (Test-Path -LiteralPath $c)) { $dll = $c } }
    if (-not $dll) { return '' }
    $ct = [System.Reflection.Assembly]::LoadFrom($dll).GetExportedTypes() | Where-Object { $_.Name -eq 'AdomdConnection' } | Select-Object -First 1
    $cn = [Activator]::CreateInstance($ct, [object[]]@([string]"Data Source=$Server")); $cn.Open()
    try {
      $cmd = $cn.CreateCommand(); $tn = @{}; $cc = @{}
      $cmd.CommandText = 'SELECT [ID], [Name] FROM $SYSTEM.TMSCHEMA_TABLES'; $rd = $cmd.ExecuteReader(); while ($rd.Read()) { $tn["$($rd[0])"] = "$($rd[1])" }; $rd.Close()
      $cmd.CommandText = 'SELECT [ID], [TableID], [ExplicitName], [InferredName] FROM $SYSTEM.TMSCHEMA_COLUMNS'; $rd = $cmd.ExecuteReader(); while ($rd.Read()) { $cc["$($rd[0])"] = @("$($rd[1])", $(if ("$($rd[2])") { "$($rd[2])" } else { "$($rd[3])" })) }; $rd.Close()
      $cmd.CommandText = 'SELECT [ColumnID], [Statistics_DistinctStates], [Statistics_RowCount] FROM $SYSTEM.TMSCHEMA_COLUMN_STORAGES'; $rd = $cmd.ExecuteReader()
      $col = while ($rd.Read()) { $k = $cc["$($rd[0])"]; if ($k -and $tn[$k[0]]) { '[' + (Json $tn[$k[0]]) + ',' + (Json $k[1]) + ',' + ([int64]"0$($rd[1])") + ',' + ([int64]"0$($rd[2])") + ']' } }; $rd.Close()
      $cmd.CommandText = 'SELECT [TableID], [Name], [RIViolationCount] FROM $SYSTEM.TMSCHEMA_TABLE_STORAGES'; $rd = $cmd.ExecuteReader()
      $ri = while ($rd.Read()) { if ([int64]"0$($rd[2])" -gt 0 -and "$($rd[1])" -notmatch '^[HRU]\$' -and $tn["$($rd[0])"]) { '[' + (Json $tn["$($rd[0])"]) + ',' + ([int64]"0$($rd[2])") + ']' } }; $rd.Close()
      return '{"sutun":[' + (@($col) -join ',') + '],"anahtar":[' + (@($ri) -join ',') + ']}'
    } finally { $cn.Close() }
  } catch { $script:statError = $_.Exception.Message; return '' }
}

# ---------- Salt okunur DAX sorgusu (adım adım sınama, ölçü sınamaları, görsel süreleri) ----------
# Yalnız EVALUATE, başında en çok o sorguya özgü DEFINE MEASURE. Modele yazan hiçbir komut buradan geçmez.
function Value-Json($v) {
  $inv = [System.Globalization.CultureInfo]::InvariantCulture
  if ($null -eq $v -or $v -is [System.DBNull]) { return 'null' }
  if ($v -is [bool]) { return $v.ToString().ToLowerInvariant() }
  if ($v -is [datetime]) { return '"' + $v.ToString('yyyy-MM-ddTHH:mm:ss', $inv) + '"' }
  if ($v -is [ValueType]) { try { $d = [double]$v; if (-not [double]::IsNaN($d) -and -not [double]::IsInfinity($d)) { return $d.ToString('R', $inv) } } catch { } }
  return (Json ([string]$v))
}
function Invoke-Dax($q) {
  try {
    if ([string]$q.dax -notmatch '^\s*(?:DEFINE\s+MEASURE\b[\s\S]*?\n)?EVALUATE\b') { throw 'EVALUATE' }
    foreach ($x in [string]$q.rol, [string]$q.kullanici) { if ($x -match '[;="'']|[\x00-\x1f]') { throw (Say "Rol ya da kullanıcı adı bu işaretleri taşıyamaz: ; = `" '" "A role or user name cannot contain these characters: ; = `" '") } }
    $dll = $null; foreach ($n in 'Microsoft.PowerBI.AdomdClient.dll', 'Microsoft.AnalysisServices.AdomdClient.dll') { $c = Join-Path (Load-Tom $proc).dir $n; if (-not $dll -and (Test-Path -LiteralPath $c)) { $dll = $c } }
    if (-not $dll) { throw 'AdomdClient' }
    $ct = [System.Reflection.Assembly]::LoadFrom($dll).GetExportedTypes() | Where-Object { $_.Name -eq 'AdomdConnection' } | Select-Object -First 1
    $cs = "Data Source=$Server"; if ($q.rol) { $cs += ";Roles=$($q.rol)" }; if ($q.kullanici) { $cs += ";EffectiveUserName=$($q.kullanici)" }
    $cn = [Activator]::CreateInstance($ct, [object[]]@([string]$cs)); $cn.Open()
    try {
      if ($q.soguk) { try { $k = $cn.CreateCommand(); $k.CommandText = '<Batch xmlns="http://schemas.microsoft.com/analysisservices/2003/engine"><ClearCache><Object><DatabaseID>' + [System.Security.SecurityElement]::Escape($cn.Database) + '</DatabaseID></Object></ClearCache></Batch>'; [void]$k.ExecuteNonQuery() } catch { } }
      $cmd = $cn.CreateCommand(); $cmd.CommandText = [string]$q.dax; $cmd.CommandTimeout = 60; $sw = [System.Diagnostics.Stopwatch]::StartNew(); $rd = $cmd.ExecuteReader()
      $rows = New-Object System.Collections.ArrayList
      while ($rd.Read() -and $rows.Count -lt 1000) { $v = @(for ($i = 0; $i -lt $rd.FieldCount; $i++) { Value-Json $rd.GetValue($i) }); [void]$rows.Add('[' + ($v -join ',') + ']') }
      $ms = $sw.ElapsedMilliseconds; $rd.Close(); return '{"is":"sonuc","no":' + [int]$q.no + ',"ms":' + $ms + ',"satirlar":[' + ($rows -join ',') + ']}'
    } finally { $cn.Close() }
  } catch { return '{"is":"sonuc","no":' + [int]$q.no + ',"hata":' + (Json (Get-Message $_)) + '}' }
}

# ---------- Raporun kayıtlı dosyası ----------
$SKIP = '(^|/)(DataModel|DataMashup|SecurityBindings|\[Content_Types\]\.xml)$|\.(png|jpe?g|gif|svg|bmp|ico|webp|js|css|pbiviz)$'
function Add-Entry($list, [string]$path, [byte[]]$bytes) { [void]$list.Add('{"path":' + (Json $path) + ',"b64":"' + [Convert]::ToBase64String($bytes) + '"}') }
function Read-Pbix($list, [string]$path) {
  Add-Type -AssemblyName System.IO.Compression
  $fs = New-Object System.IO.FileStream($path, 'Open', 'Read', ([System.IO.FileShare]'ReadWrite, Delete'))
  try {
    $zip = New-Object System.IO.Compression.ZipArchive($fs, 'Read')
    foreach ($e in $zip.Entries) {
      if ($e.FullName -match $SKIP -or $e.FullName -match '/$') { continue }
      $s = $e.Open(); $ms = New-Object System.IO.MemoryStream; try { $s.CopyTo($ms) } finally { $s.Dispose() }
      Add-Entry $list $e.FullName $ms.ToArray()
    }
  } finally { $fs.Dispose() }
}
function Read-Folder($list, [string]$dir, [string]$name, [string]$only) {
  $root = (Get-Item -LiteralPath $dir).FullName.TrimEnd('\', '/')
  foreach ($f in (Get-ChildItem -LiteralPath $root -Recurse -File)) {
    $rel = $f.FullName.Substring($root.Length + 1).Replace('\', '/')
    if ($rel -match $SKIP -or $rel -match '^(\.pbi|StaticResources)/' -or ($only -and $rel -notmatch $only)) { continue }
    Add-Entry $list "$name/$rel" ([System.IO.File]::ReadAllBytes($f.FullName))
  }
}
# Aynı modele bağlı öteki PBIP raporları: modelin bulunduğu klasörde ve altında aranır. Bağlantısı başka modele giden (yedek kopya gibi) alınmaz.
function Read-Siblings($list, [string]$md, [string]$rep) {
  $sw = [System.Diagnostics.Stopwatch]::StartNew(); $q = New-Object System.Collections.Queue; $q.Enqueue(@((Split-Path -Parent $md), 0)); $leaf = Split-Path -Leaf $md; $used = @((Split-Path -Leaf $rep)); $me = $rep.TrimEnd('\', '/')
  while ($q.Count) {
    if ($sw.Elapsed.TotalSeconds -gt 4) { $script:yanEksik = $true; return }   # ağ klasörü ya da çok büyük klasör açılışı bekletmesin; yarım kaldığı ekranda yazılır
    $d, $n = $q.Dequeue(); $pb = Join-Path $d 'definition.pbir'
    if (Test-Path -LiteralPath $pb) {
      if ($d.TrimEnd('\', '/') -eq $me) { continue }
      try {
        $by = ([System.IO.File]::ReadAllText($pb, $utf8) | ConvertFrom-Json).datasetReference.byPath.path
        if (-not $by -or [System.IO.Path]::GetFullPath((Join-Path $d $by)).TrimEnd('\', '/') -ne $md.TrimEnd('\', '/')) { continue }
        $ad = Split-Path -Leaf $d; $i = 2; while ($used -contains $ad) { $ad = ((Split-Path -Leaf $d) -replace '\.Report$', '') + " ($i).Report"; $i++ }; $used += $ad
        $tmp = New-Object System.Collections.ArrayList; Read-Folder $tmp $d $ad '(?<!definition\.pbir)(\.json)$'; Add-Entry $tmp "$ad/definition.pbir" ($utf8.GetBytes('{"version":"4.0","datasetReference":{"byPath":{"path":"../' + $leaf + '"}}}'))
        foreach ($e in $tmp) { [void]$list.Add($e) }; $script:yan += ($ad -replace '\.Report$', '')
      } catch { $script:yanEksik = $true }
      continue
    }
    if ($n -ge 5) { continue }
    try { foreach ($c in (Get-ChildItem -LiteralPath $d -Directory -ErrorAction Stop)) { if ($c.Name -notmatch '^(\.|node_modules$)|\.(SemanticModel|Dataset)$' -and -not ($c.Attributes -band [System.IO.FileAttributes]::ReparsePoint)) { $q.Enqueue(@($c.FullName, ($n + 1))) } } } catch { $script:yanEksik = $true }
  }
}
# PBIP: .pbip dosyası rapor klasörünü, raporun definition.pbir dosyası model klasörünü gösterir. Dönüş: model.bim'in konacağı yer.
function Read-Pbip($list, [string]$path) {
  $dir = Split-Path -Parent $path; $j = [System.IO.File]::ReadAllText($path, $utf8) | ConvertFrom-Json
  $rep = $null; foreach ($a in $j.artifacts) { if ($a.report.path) { $rep = [System.IO.Path]::GetFullPath((Join-Path $dir $a.report.path)) } }
  if (-not $rep -or -not (Test-Path -LiteralPath $rep)) { throw 'pbip' }
  Read-Folder $list $rep (Split-Path -Leaf $rep) '(\.json|\.pbir)$'
  $model = (Split-Path -Leaf $rep) -replace '\.Report$', '.SemanticModel'; $pbir = Join-Path $rep 'definition.pbir'
  if (Test-Path -LiteralPath $pbir) {
    $by = ([System.IO.File]::ReadAllText($pbir, $utf8) | ConvertFrom-Json).datasetReference.byPath.path
    if ($by) { $md = [System.IO.Path]::GetFullPath((Join-Path $rep $by)); $model = Split-Path -Leaf $md; if (Test-Path -LiteralPath $md) { Read-Folder $list $md $model '^Copilot/' }; Read-Siblings $list $md $rep }   # doğrulanmış yanıtlar kullanım sayılır
  }
  return "$model/model.bim"
}

# ---------- Ekip ayarları: raporun yanındaki measure-sieve.json ----------
function Get-SettingsPath { if ($File) { Join-Path (Split-Path -Parent $File) 'measure-sieve.json' } else { $null } }
function Read-Settings { $p = Get-SettingsPath; if ($p -and (Test-Path -LiteralPath $p -PathType Leaf)) { [System.IO.File]::ReadAllText($p, $utf8) } else { $null } }
# Ayar dosyasının "bpaFiles" listesindeki hazır kural dosyaları: yalnız raporun klasöründen ve altından okunur
function Get-RuleFiles {
  $out = @(); $p = Get-SettingsPath; $text = Read-Settings; if (-not $text) { return '[]' }
  try { $names = @(($text | ConvertFrom-Json).bpaFiles) } catch { return '[]' }
  foreach ($n in ($names | Where-Object { $_ -is [string] -and $_ } | Select-Object -First 10)) {
    if ([System.IO.Path]::IsPathRooted($n) -or $n -match '(^|[\\/])\.\.([\\/]|$)') { continue }
    $f = Join-Path (Split-Path -Parent $p) $n
    if ((Test-Path -LiteralPath $f -PathType Leaf) -and (Get-Item -LiteralPath $f).Length -lt 20MB) { $out += '{"ad":' + (Json $n) + ',"metin":' + (Json ([System.IO.File]::ReadAllText($f, $utf8))) + '}' }
  }
  return '[' + ($out -join ',') + ']'
}
function JsonOrNull($s) { if ($null -eq $s) { 'null' } else { Json ([string]$s) } }
# Sayfanın okuduğu metin dosyadakiyle aynıysa yazar: iki pencere ya da iki kişi birbirinin kararını silmesin
function Save-Settings([string]$text, $was) {
  $p = Get-SettingsPath; if (-not $p) { return '{"is":"ayar","kod":"dosyaYok","ad":"","metin":null}' }
  $now = Read-Settings
  if (($null -eq $now) -ne ($null -eq $was) -or ($null -ne $now -and [string]$now -cne [string]$was)) { return '{"is":"ayar","kod":"degisti","ad":' + (Json $p) + ',"metin":' + (JsonOrNull $now) + '}' }
  try { [System.IO.File]::WriteAllText($p, $text, $utf8) } catch { return '{"is":"ayar","kod":"hata","hata":' + (Json (Get-Message $_)) + ',"ad":' + (Json $p) + ',"metin":' + (JsonOrNull $now) + '}' }
  return '{"is":"ayar","ad":' + (Json $p) + ',"metin":' + (Json $text) + '}'
}

# ---------- Okuma: model + sayfalar → sayfanın anladığı veri ----------
function Get-Data {
  $proc = Get-DesktopProcess; $script:proc = $proc
  Step 'pencere bulundu' ''
  $script:bim = Use-Model $proc { param($db) Get-Bim $db }
  Step 'model okundu' (Say 'Rapor sayfaları okunuyor…' 'Reading the report pages…')
  $sizes = Get-Sizes $proc
  Step $(if ($sizes) { 'boyutlar okundu' } else { "boyut yok: $sizeError" }) ''
  $stats = Get-Stats $proc
  Step $(if ($stats) { 'sayimlar okundu' } else { "sayim yok: $statError" }) ''
  $title = if ($proc) { [string]$proc.MainWindowTitle } else { '' }
  if ($File -and $found -and $title -and -not (Test-Title $File $title)) { $script:File = $null }   # rapor başka adla kaydedildi ya da başka rapor açıldı
  if (-not $File) { $script:File = Find-ReportFile $proc; $script:found = [bool]$File }
  Step $(if ($File) { 'dosya bulundu' } else { 'dosya bulunamadi, soruluyor' }) ''
  if (-not $File) { $script:File = Ask-File $title }
  $list = New-Object System.Collections.ArrayList; $modelPath = 'DataModelSchema'; $why = ''; $script:yan = @(); $script:yanEksik = $false
  if ($File) {
    try { if ($File -match '\.pbip$') { $modelPath = Read-Pbip $list $File } else { Read-Pbix $list $File } }
    catch { $list.Clear(); $modelPath = 'DataModelSchema'; $why = 'unreadable' }   # rapor okunamadıysa "kullanılmıyor" denmez, yalnız model gösterilir
  } else { $why = 'noFile' }
  Add-Entry $list $modelPath ($utf8.GetBytes($bim))
  $script:name = if ($File) { Split-Path -Leaf $File } else { 'Power BI Desktop' }
  $saved = if ($File -and -not $why) { (Get-Item -LiteralPath $File).LastWriteTime } else { $null }
  if ($saved -and $File -match '\.pbip$') { $d = Split-Path -Parent $File; $saved = (Get-ChildItem -LiteralPath $d -Recurse -File -Filter '*.json' | Sort-Object LastWriteTime -Descending | Select-Object -First 1).LastWriteTime }
  return '{"name":' + (Json $name) + ',"savedAt":' + (Json $(if ($saved) { $saved.ToString('yyyy-MM-ddTHH:mm:ss') } else { '' })) + ',"why":' + (Json $why) + ',"yan":[' + ((@($yan) | ForEach-Object { Json $_ }) -join ',') + '],"yanEksik":' + $(if ($yanEksik) { 'true' } else { 'false' }) + $(if ($sizes) { ',"boyut":' + $sizes }) + $(if ($stats) { ',"sayim":' + $stats }) + ',"ayar":' + (JsonOrNull (Read-Settings)) + ',"kurallar":' + (Get-RuleFiles) + ',"entries":[' + ($list -join ',') + ']}'
}

# ---------- Açık modelden ölçü silme ve geri alma ----------
$undo = New-Object System.Collections.ArrayList   # her silme bir kayıt: silinen ölçülerin kopyaları
function Save-Backup([string]$text) {
  $dir = Join-Path $here 'yedek'; [void](New-Item -ItemType Directory -Force $dir)
  $n = [regex]::Replace([System.IO.Path]::GetFileNameWithoutExtension($name), '[^\w\- ]', '_')
  [System.IO.File]::WriteAllText((Join-Path $dir ((Get-Date).ToString('yyyyMMdd-HHmmss') + " $n.bim")), $text, $utf8)
  Get-ChildItem $dir -Filter '*.bim' | Sort-Object LastWriteTime -Descending | Select-Object -Skip 20 | Remove-Item -Force -ErrorAction SilentlyContinue
}
# Perspektifte ya da çeviride geçen ölçü geri alınırken o bağı yitirirdi: buradan silinmez
function Assert-Removable($model, $tb, $me) {
  foreach ($p in $model.Perspectives) { $pt = $p.PerspectiveTables.Find($tb.Name); if ($pt -and $pt.PerspectiveMeasures.Find($me.Name)) { throw ((Say 'Perspektifte geçen ölçü buradan silinmez: ' 'A measure that is in a perspective is not deleted here: ') + $me.Name) } }
  foreach ($c in $model.Cultures) { foreach ($o in $c.ObjectTranslations) { if ([object]::ReferenceEquals($o.Object, $me)) { throw ((Say 'Çevirisi olan ölçü buradan silinmez: ' 'A measure that has translations is not deleted here: ') + $me.Name) } } }
}
function Remove-Measures($wanted) {
  $before = Get-Definition $bim
  Use-Model $proc { param($db)
    $now = Get-Bim $db
    if ((Get-Definition $now) -cne $before) { throw 'DEGISTI' }
    Save-Backup $now
    $model = $db.Model; $copies = @()
    foreach ($w in $wanted) {
      $tb = $model.Tables.Find([string]$w.tablo); $me = if ($tb) { $tb.Measures.Find([string]$w.ad) }
      if (-not $me) { throw 'DEGISTI' }
      Assert-Removable $model $tb $me
      $copies += [pscustomobject]@{ tablo = $tb.Name; olcu = $me.Clone() }
    }
    try { foreach ($c in $copies) { [void]$model.Tables.Find($c.tablo).Measures.Remove($c.olcu.Name) }; [void]$model.SaveChanges() }
    catch { try { $model.UndoLocalChanges() } catch { }; throw }
    [void]$undo.Add($copies)
  }
}
# ---------- Silmeyi önce deneme ----------
# Silme motorun işlemi (transaction) içinde yapılır ve kesinleşmeden aynı oturumda raporun sorguları çalıştırılır.
# Bir sayı değişirse ya da bir ölçü bozulursa işlem geri alınır: veri taşıyan sütun da eksiksiz kalır. Aynıysa kesinleşir.
function Open-Adomd([string]$session) {
  $dll = $null; foreach ($n in 'Microsoft.PowerBI.AdomdClient.dll', 'Microsoft.AnalysisServices.AdomdClient.dll') { $c = Join-Path (Load-Tom $proc).dir $n; if (-not $dll -and (Test-Path -LiteralPath $c)) { $dll = $c } }
  if (-not $dll) { throw 'AdomdClient' }
  $ct = [System.Reflection.Assembly]::LoadFrom($dll).GetExportedTypes() | Where-Object { $_.Name -eq 'AdomdConnection' } | Select-Object -First 1
  $cn = [Activator]::CreateInstance($ct, [object[]]@([string]"Data Source=$Server;Initial Catalog=$($script:dbAd -replace '[;="]', '')")); if ($session) { $cn.SessionID = $session }; $cn.Open(); return $cn
}
# Sorgunun satırları: @{ hata; satir = [object[]][] }. En çok 501 satır okunur, sorgular zaten sınırlıdır.
function Read-Query($cn, [string]$dax, [int]$sn = 30) {
  if ($dax -notmatch '^\s*EVALUATE\b') { return @{ hata = 'EVALUATE'; satir = @() } }; $kr = [System.Diagnostics.Stopwatch]::StartNew()
  try {
    $cmd = $cn.CreateCommand(); $cmd.CommandText = $dax; $cmd.CommandTimeout = $sn; $rd = $cmd.ExecuteReader(); $rows = New-Object System.Collections.ArrayList
    try { while ($rows.Count -lt 501 -and $rd.Read()) { $v = New-Object 'object[]' $rd.FieldCount; [void]$rd.GetValues($v); [void]$rows.Add($v) } } finally { $rd.Close() }
    return @{ hata = ''; satir = $rows }
  } catch { return @{ hata = (Get-Message $_); satir = @(); sure = $kr.Elapsed.TotalSeconds -ge $sn - 0.5 } }
}
# İki sonuç aynı mı. Ondalık sayıda toplama sırasından doğan son hane farkı sayılmaz. Dönüş: '' ya da "eski → yeni"
function Compare-Rows($a, $b) {
  if ($b.hata -and -not $a.hata) { return $b.hata }; if ($a.hata) { return '' }
  if ($a.satir.Count -ne $b.satir.Count) { return "$($a.satir.Count) $(Say 'satır' 'rows') → $($b.satir.Count)" }
  for ($i = 0; $i -lt $a.satir.Count; $i++) {
    $x = $a.satir[$i]; $y = $b.satir[$i]
    for ($j = 0; $j -lt $x.Count; $j++) {
      $p = $x[$j]; $r = $y[$j]; if ([object]::Equals($p, $r)) { continue }
      if ($p -is [ValueType] -and $r -is [ValueType] -and $p -isnot [datetime] -and $p -isnot [bool]) { try { $d = [double]$p; $e = [double]$r; if (([double]::IsNaN($d) -and [double]::IsNaN($e)) -or [Math]::Abs($d - $e) -le 1e-9 * [Math]::Max(1, [Math]::Abs($d))) { continue } } catch { } }
      return "$p → $r"
    }
  }
  return ''
}
function Remove-Tried($q) {
  $before = Get-Definition $bim; $out = @{ n = 0; gecen = 0; oynak = 0; calismayan = 0; suzgecsiz = 0; eksik = 0; farkli = @(); kesin = $false; yedek = '' }; $clean = { param($x) ([string]$x).Replace("`r`n", "`n").Trim() }
  Use-Model $proc { param($db)
    $now = Get-Bim $db; if ((Get-Definition $now) -cne $before) { throw 'DEGISTI' }
    Save-Backup $now; if ($q.yedek) { $out.yedek = [string](Backup-File) }; $model = $db.Model; $srv = $db.Server; $script:dbAd = $db.Name; $items = @($q.ogeler); $olcu = -not ($items | Where-Object { $_.tur -ne 'olcu' }); $kopya = @()
    foreach ($w in $items) { $tb = $model.Tables.Find([string]$w.tablo); if (-not $tb) { throw 'DEGISTI' }; if ($w.tur -eq 'olcu') { $me = $tb.Measures.Find([string]$w.ad); if (-not $me) { throw 'DEGISTI' }; if ($olcu) { Assert-Removable $model $tb $me; $kopya += [pscustomobject]@{ tablo = $tb.Name; olcu = $me.Clone() } } } elseif ($w.tur -eq 'sutun') { if (-not $tb.Columns.Find([string]$w.ad)) { throw 'DEGISTI' } } elseif ($w.tur -ne 'tablo') { throw 'tur' } }
    foreach ($w in @($q.sorgular)) { $pt = $model.Tables.Find([string]$w.tablo).Partitions.Find([string]$w.bolum); if (-not $pt -or (& $clean $pt.Source.Expression) -cne (& $clean $w.eski)) { throw 'DEGISTI' } }
    $cn = Open-Adomd ''; $ilk = @{}; $sira = @(); $sw = [System.Diagnostics.Stopwatch]::StartNew(); $sinir = if ($q.saniye) { [int]$q.saniye } else { 90 }
    try {
      # Önce kısa süreyle hepsi, sonra kalan zamanda yavaşlar: tek ağır sorgu bütün karşılaştırmayı yemesin
      $bekle = New-Object System.Collections.Queue; foreach ($k in @($q.kontrol)) { $bekle.Enqueue(@($k, 6)) }
      while ($bekle.Count) { if ($sw.Elapsed.TotalSeconds -gt $sinir) { break }; $k, $sn = $bekle.Dequeue(); $dax = [string]$k.dax; $r = Read-Query $cn $dax $sn
        if ($r.sure) { if ($sn -lt 30) { $bekle.Enqueue(@($k, 30)) }; continue }
        # Süzgeçli sorgu çalışmazsa görsel süzgeçsiz karşılaştırılır ve bu söylenir
        if ($r.hata -and $k.duz) { $dax = [string]$k.duz; $r = Read-Query $cn $dax $sn; if (-not $r.hata) { $out.suzgecsiz++ } } elseif (-not $r.hata -and $k.eksik) { $out.eksik++ }
        if ($r.hata) { $out.calismayan++; continue }; $ilk[[string]$k.id] = $r; $sira += [pscustomobject]@{ id = [string]$k.id; label = [string]$k.label; dax = $dax } }
      $broken = Get-Broken $model; $srv.BeginTransaction(); $acik = $true
      try {
        $tablo = $false
        foreach ($w in ($items | Where-Object { $_.tur -eq 'olcu' })) { [void]$model.Tables.Find([string]$w.tablo).Measures.Remove([string]$w.ad) }
        foreach ($w in ($items | Where-Object { $_.tur -eq 'sutun' })) {
          # Kullanılmayan hiyerarşinin düzeyi sütunla birlikte gider; düzeyi kalmayan hiyerarşi de
          $tb = $model.Tables.Find([string]$w.tablo)
          foreach ($hi in @($tb.Hierarchies)) {
            $gider = @($hi.Levels | Where-Object { $_.Column.Name -eq [string]$w.ad }); if (-not $gider.Count) { continue }
            if ($hi.Levels.Count -eq $gider.Count) { [void]$tb.Hierarchies.Remove($hi) } else { foreach ($lv in $gider) { [void]$hi.Levels.Remove($lv) }; $o = 0; foreach ($lv in @($hi.Levels | Sort-Object Ordinal)) { $lv.Ordinal = $o; $o++ } }
          }
          [void]$tb.Columns.Remove([string]$w.ad)
        }
        foreach ($w in ($items | Where-Object { $_.tur -eq 'tablo' })) {
          $ad = [string]$w.ad
          foreach ($rl in @($model.Relationships | Where-Object { $_.FromTable.Name -eq $ad -or $_.ToTable.Name -eq $ad })) { [void]$model.Relationships.Remove($rl); $tablo = $true }
          [void]$model.Tables.Remove($ad)
        }
        foreach ($w in @($q.sorgular)) { $model.Tables.Find([string]$w.tablo).Partitions.Find([string]$w.bolum).Source.Expression = [string]$w.yeni }
        # Yalnız ilişki giderse yeniden hesaplatılır: gereksiz hesap, rastgele sayı üreten tabloları değiştirir ve yanlış alarm verir
        if ($tablo) { $rt = (Load-Tom $proc).types | Where-Object { $_.Name -eq 'RefreshType' -and $_.Namespace -like '*Tabular' } | Select-Object -First 1; $model.RequestRefresh([Enum]::Parse($rt, 'Calculate')) }
        [void]$model.SaveChanges()
        foreach ($k in (Get-Broken $model).Keys) { if (-not $broken[$k]) { $out.farkli += @{ ad = "[$k]"; neden = (Say 'ölçü artık çalışmıyor' 'the measure no longer works') } } }
        if (-not $out.farkli.Count) {
          $ic = Open-Adomd ([string]$srv.SessionID)
          try {
            foreach ($k in $sira) {
              $son = Read-Query $ic ([string]$k.dax); $f = Compare-Rows $ilk[[string]$k.id] $son; $out.n++
              # Kendiliğinden değişen sonuç (rastgele sayı, şimdiki zaman): silinmemiş modelde yeniden sorulur, orada da değiştiyse fark silmeden değildir
              if ($f) { if (Compare-Rows $ilk[[string]$k.id] (Read-Query $cn ([string]$k.dax))) { $out.oynak++ } else { $out.farkli += @{ ad = [string]$k.label; neden = $f } } } else { $out.gecen++ }
            }
          } finally { try { $ic.Close($false) } catch { } }
        }
        if (-not $out.farkli.Count) { $srv.CommitTransaction(); $acik = $false; $out.kesin = $true; $out.kopya = $kopya }
      } finally { if ($acik) { try { $srv.RollbackTransaction() } catch { }; try { $model.UndoLocalChanges() } catch { } } }
    } finally { try { $cn.Close() } catch { } }
  }
  # Yalnız ölçü silindiyse geri alınabilir. Sütunun verisi buradan dönmez: tanımı geri eklenen sütun boş gelir, o yüzden geri alma sunulmaz
  if ($out.kesin) { if (@($out.kopya).Count) { [void]$undo.Add(@($out.kopya)) } else { $undo.Clear() } }
  $out.atlanan = @($q.kontrol).Count - $out.n - $out.calismayan
  return $out
}
# Rapor dosyasının son kaydedilen hâlinin kopyası, dosyanın yanında. PBIP'te proje dosyası, rapor ve model klasörü birlikte. Dönüş: kopyanın yolu
function Backup-File {
  if (-not $File -or -not (Test-Path -LiteralPath $File)) { throw (Say 'Rapor dosyası bulunamadığı için yedek alınamadı; hiçbir şey silinmedi.' 'The report file was not found, so no backup was made; nothing was deleted.') }
  $dir = Split-Path -Parent $File; $ad = [System.IO.Path]::GetFileNameWithoutExtension($File); $ek = (Say 'yedek' 'backup') + ' ' + (Get-Date).ToString('yyyy-MM-dd HHmmss')
  if ($File -notmatch '\.pbip$') {
    $hedef = Join-Path $dir "$ad - $ek$([System.IO.Path]::GetExtension($File))"   # dosya Desktop'ta açık: paylaşımlı okunur
    $g = New-Object System.IO.FileStream($File, 'Open', 'Read', ([System.IO.FileShare]'ReadWrite, Delete')); try { $c = New-Object System.IO.FileStream($hedef, 'CreateNew'); try { $g.CopyTo($c) } finally { $c.Dispose() }; if ((Get-Item -LiteralPath $hedef).Length -ne $g.Length) { throw 'yedek' } } finally { $g.Dispose() }
    return $hedef
  }
  $hedef = Join-Path $dir "$ad - $ek"; [void](New-Item -ItemType Directory $hedef); [System.IO.File]::Copy($File, (Join-Path $hedef (Split-Path -Leaf $File)))
  $rep = $null; foreach ($a in ([System.IO.File]::ReadAllText($File, $utf8) | ConvertFrom-Json).artifacts) { if ($a.report.path) { $rep = [System.IO.Path]::GetFullPath((Join-Path $dir $a.report.path)) } }
  $al = @($rep); $pbir = Join-Path $rep 'definition.pbir'; if (Test-Path -LiteralPath $pbir) { $by = ([System.IO.File]::ReadAllText($pbir, $utf8) | ConvertFrom-Json).datasetReference.byPath.path; if ($by) { $al += [System.IO.Path]::GetFullPath((Join-Path $rep $by)) } }
  foreach ($k in $al) { Copy-Item -LiteralPath $k -Destination (Join-Path $hedef (Split-Path -Leaf $k)) -Recurse -Force -ErrorAction Stop }
  return $hedef
}
function Get-Broken($model) { $b = @{}; foreach ($t in $model.Tables) { foreach ($m in $t.Measures) { if ($m.ErrorMessage) { $b[$m.Name] = $true } } }; return $b }
# Açık modelde değişiklik: yalnız aşağıdaki türler. Eski değerler geri almak için saklanır. Hepsi tek kayıtta yapılır: biri olmazsa hiçbiri olmaz.
function Find-Item($tb, $w) { switch ([string]$w.oge) { 'tablo' { $tb } 'sutun' { $tb.Columns.Find([string]$w.ad) } 'olcu' { $tb.Measures.Find([string]$w.ad) } default { throw 'tur' } } }
function Get-Tag($o) { $a = $o.Annotations.Find('MeasureSieve_Bekliyor'); return @{ gizli = [bool]$o.IsHidden; not = $(if ($a) { [string]$a.Value } else { '' }) } }
function Set-Tag($o, $v) {
  $o.IsHidden = [bool]$v.gizli; $a = $o.Annotations.Find('MeasureSieve_Bekliyor')
  if (-not $v.not) { if ($a) { [void]$o.Annotations.Remove($a) }; return }
  if (-not $a) { $ty = (Load-Tom $proc).types | Where-Object { $_.Name -eq 'Annotation' -and $_.Namespace -like '*Tabular' } | Select-Object -First 1; $a = [Activator]::CreateInstance($ty); $a.Name = 'MeasureSieve_Bekliyor'; $a.Value = $v.not; [void]$o.Annotations.Add($a) } else { $a.Value = $v.not }
}
function Update-Model($wanted) {
  $before = Get-Definition $bim
  Use-Model $proc { param($db)
    $now = Get-Bim $db
    if ((Get-Definition $now) -cne $before) { throw 'DEGISTI' }
    Save-Backup $now
    $model = $db.Model; $old = @(); $clean = { param($x) ([string]$x).Replace("`r`n", "`n").Trim() }
    foreach ($w in $wanted) {
      $tb = $model.Tables.Find([string]$w.tablo); if (-not $tb) { throw 'DEGISTI' }
      $o = if ($w.tur -in 'etiket', 'etiketsil') { Find-Item $tb $w } elseif ($w.tur -in 'gizle', 'toplama') { $tb.Columns.Find([string]$w.ad) } elseif ($w.tur -in 'bicim', 'formul', 'ad', 'sil', 'klasor', 'aciklama', 'gizleolcu') { $tb.Measures.Find([string]$w.ad) } else { throw 'tur' }
      if (-not $o) { throw 'DEGISTI' }
      $was = switch ($w.tur) { 'gizle' { $o.IsHidden } 'toplama' { $o.SummarizeBy } 'bicim' { [string]$o.FormatString } 'formul' { [string]$o.Expression } 'ad' { $o.Name } 'sil' { $o.Name } 'klasor' { [string]$o.DisplayFolder } 'aciklama' { [string]$o.Description } 'gizleolcu' { $o.IsHidden } 'etiket' { Get-Tag $o } 'etiketsil' { Get-Tag $o } }
      if ($w.tur -eq 'formul' -and (& $clean $was) -cne (& $clean $w.eski)) { throw 'DEGISTI' }
      if ($w.tur -eq 'sil') { Assert-Removable $model $tb $o }
      $old += [pscustomobject]@{ tur = [string]$w.tur; tablo = $tb.Name; ad = $o.Name; onceki = $was; oge = [string]$w.oge; yeni = [string]$w.yeni; kopya = $(if ($w.tur -eq 'sil') { $o.Clone() }) }
    }
    $broken = Get-Broken $model
    try {
      foreach ($x in $old) {
        $tb = $model.Tables.Find($x.tablo)
        switch ($x.tur) {
          'gizle' { $tb.Columns.Find($x.ad).IsHidden = $true }
          'toplama' { $c = $tb.Columns.Find($x.ad); $c.SummarizeBy = [Enum]::Parse($c.SummarizeBy.GetType(), 'None') }
          'bicim' { $tb.Measures.Find($x.ad).FormatString = $x.yeni }
          'formul' { $tb.Measures.Find($x.ad).Expression = $x.yeni }
          'klasor' { $tb.Measures.Find($x.ad).DisplayFolder = $x.yeni }
          'aciklama' { $tb.Measures.Find($x.ad).Description = $x.yeni }
          'gizleolcu' { $tb.Measures.Find($x.ad).IsHidden = ($x.yeni -eq 'true') }
          'ad' { $tb.Measures.Find($x.ad).Name = $x.yeni }
          'sil' { [void]$tb.Measures.Remove($x.ad) }
          # Önce gizle, sonra sil: gün ve eski görünürlük modelin kendi notuna yazılır
          'etiket' { Set-Tag (Find-Item $tb $x) @{ gizli = $true; not = "$($x.yeni)|$([int][bool]$x.onceki.gizli)" } }
          'etiketsil' { if (-not $x.onceki.not) { throw 'DEGISTI' }; Set-Tag (Find-Item $tb $x) @{ gizli = $x.onceki.not.EndsWith('|1'); not = '' } }
        }
      }
      [void]$model.SaveChanges()
      # Yazılan formülü motor kabul etmediyse geri dönülür: bozuk ölçü bırakılmaz
      # Ad değişince ya da ölçü silinince başka bir ölçü bozulduysa o da sayılır
      $bad = @(); $written = @($old | Where-Object { $_.tur -eq 'formul' } | ForEach-Object { $_.ad })
      foreach ($k in (Get-Broken $model).Keys) { if (-not $broken[$k] -or $written -contains $k) { $bad += $k } }
      if ($bad.Count) { Set-Old $model $old; [void]$model.SaveChanges(); throw ((Say 'Power BI yeni formülü kabul etmedi: ' 'Power BI did not accept the new formula: ') + ($bad -join ', ')) }
    }
    catch { try { $model.UndoLocalChanges() } catch { }; throw }
    [void]$undo.Add($old)
  }
}
function Set-Old($model, $old) {
  $all = @($old); $back = @($all[($all.Count - 1)..0])   # son yapılan önce geri alınır: silinen döner, ad eskisi olur, sonra formüller
  foreach ($x in $back) {
    $tb = $model.Tables.Find($x.tablo)
    switch ($x.tur) {
      'gizle' { $tb.Columns.Find($x.ad).IsHidden = $x.onceki }
      'toplama' { $tb.Columns.Find($x.ad).SummarizeBy = $x.onceki }
      'bicim' { $tb.Measures.Find($x.ad).FormatString = $x.onceki }
      'formul' { $tb.Measures.Find($x.ad).Expression = $x.onceki }
      'klasor' { $tb.Measures.Find($x.ad).DisplayFolder = $x.onceki }
      'aciklama' { $tb.Measures.Find($x.ad).Description = $x.onceki }
      'gizleolcu' { $tb.Measures.Find($x.ad).IsHidden = $x.onceki }
      'ad' { $tb.Measures.Find($x.yeni).Name = $x.onceki }
      'sil' { [void]$tb.Measures.Add($x.kopya.Clone()) }
      { $_ -in 'etiket', 'etiketsil' } { Set-Tag (Find-Item $tb $x) $x.onceki }
    }
  }
}
function Get-UndoKind($entry) { if (@($entry)[0].tur) { 'duzelt' } else { 'sil' } }
function Restore-Measures {
  $last = $undo[$undo.Count - 1]
  Use-Model $proc { param($db)
    $model = $db.Model
    try { if ((Get-UndoKind $last) -eq 'duzelt') { Set-Old $model $last } else { foreach ($c in $last) { $model.Tables.Find($c.tablo).Measures.Add($c.olcu.Clone()) } }; [void]$model.SaveChanges() }
    catch { try { $model.UndoLocalChanges() } catch { }; throw }
  }
  $undo.RemoveAt($undo.Count - 1)
  return @($last).Count
}
function Get-Message($err) { $e = $err.Exception; while ($e.InnerException) { $e = $e.InnerException }; return [string]$e.Message }
# Sayfadan gelen isteği yapar, sayfaya gidecek yanıtı döndürür
function Invoke-Request([string]$json) {
  $q = $json | ConvertFrom-Json; $extra = ''
  if ($q.is -eq 'sorgu') { if (-not $proc) { $script:proc = Get-DesktopProcess }; return (Invoke-Dax $q) }   # salt okunur; model yeniden okunmaz
  if ($q.is -eq 'ayar') { return (Save-Settings ([string]$q.metin) $q.onceki) }   # model yeniden okunmaz
  try {
    switch ($q.is) {
      'sil' { Remove-Measures @($q.olculer); $extra = ',"silinen":' + @($q.olculer).Count }
      'silDene' {
        $r = Remove-Tried $q; $f = @($r.farkli | Select-Object -First 50 | ForEach-Object { '{"ad":' + (Json ([string]$_.ad)) + ',"neden":' + (Json ([string]$_.neden)) + '}' })
        $extra = ',"deneme":{"kesin":' + $(if ($r.kesin) { 'true' } else { 'false' }) + ',"oge":' + @($q.ogeler).Count + ',"n":' + $r.n + ',"ayni":' + $r.gecen + ',"oynak":' + $r.oynak + ',"calismayan":' + $r.calismayan + ',"suzgecsiz":' + $r.suzgecsiz + ',"eksik":' + $r.eksik + ',"yedek":' + (Json ([string]$r.yedek)) + ',"atlanan":' + $r.atlanan + ',"fark":' + @($r.farkli).Count + ',"farkli":[' + ($f -join ',') + ']}'
      }
      'duzelt' { Update-Model @($q.duzeltmeler); $extra = ',"duzelen":' + @($q.duzeltmeler).Count }
      'geri' { if ($undo.Count) { $k = Get-UndoKind $undo[$undo.Count - 1]; $extra = ',"dondu":' + (Restore-Measures) + ',"donen":' + (Json $k) } }
    }
    $data = Get-Data
    $n = if ($undo.Count) { @($undo[$undo.Count - 1]).Count } else { 0 }
    $kind = if ($undo.Count) { Get-UndoKind $undo[$undo.Count - 1] } else { '' }
    return '{"is":"veri","geri":' + $n + ',"geriTur":' + (Json $kind) + $extra + ',"veri":' + $data + '}'
  } catch {
    $m = Get-Message $_; $code = ''; $data = ''
    if ($m -match 'DEGISTI') { $code = 'degisti'; $data = ',"veri":' + (Get-Data) }
    elseif ($script:tom) { try { Use-Model $proc { param($db) } } catch { $code = 'baglanti' } }
    return '{"is":"hata","kod":' + (Json $code) + ',"metin":' + (Json $m) + $data + '}'
  }
}

# ---------- Kendi penceresi (WebView2) ----------
# Kitaplık paketle gelir (webview2 klasörü, Microsoft imzalı); yoksa Power BI Desktop'ın yanındaki kullanılır.
function Find-WebView {
  $dirs = @((Join-Path $here 'webview2')); foreach ($p in (Get-Process -Name PBIDesktop -ErrorAction SilentlyContinue)) { try { $dirs += (Split-Path $p.Path) } catch { } }
  foreach ($d in $dirs) {
    if (-not ((Test-Path -LiteralPath (Join-Path $d 'Microsoft.Web.WebView2.Core.dll')) -and (Test-Path -LiteralPath (Join-Path $d 'Microsoft.Web.WebView2.WinForms.dll')))) { continue }
    try {
      $core = [System.Reflection.Assembly]::LoadFrom((Join-Path $d 'Microsoft.Web.WebView2.Core.dll')); [void][System.Reflection.Assembly]::LoadFrom((Join-Path $d 'Microsoft.Web.WebView2.WinForms.dll'))
      $arch = if ($env:PROCESSOR_ARCHITECTURE -eq 'ARM64') { 'arm64' } elseif ([IntPtr]::Size -eq 8) { 'x64' } else { 'x86' }
      foreach ($l in (Join-Path $d $arch), (Join-Path $d "runtimes\win-$arch\native"), $d) { if (Test-Path -LiteralPath (Join-Path $l 'WebView2Loader.dll')) { [Microsoft.Web.WebView2.Core.CoreWebView2Environment]::SetLoaderDllFolderPath($l); break } }
      if ([Microsoft.Web.WebView2.Core.CoreWebView2Environment]::GetAvailableBrowserVersionString()) { return $d }
    } catch { }
  }
  return $null
}
function Write-Steps { try { [System.IO.File]::WriteAllLines((Join-Path $here 'son-acilis.txt'), [string[]]$steps) } catch { } }   # yalnız süreler; yavaşlığın nerede olduğunu gösterir
# Ölçekli ekranda (%125, %150) pencere bulanık çizilmesin: süreç, ilk pencere açılmadan ölçekten haberdar edilir.
# Görev çubuğunda PowerShell'in altında değil kendi adı ve simgesiyle dursun: sürece kendi kimliği verilir.
function Set-Identity {
  try {
    $m = [AppDomain]::CurrentDomain.DefineDynamicAssembly((New-Object System.Reflection.AssemblyName 'MsDpi'), 'Run').DefineDynamicModule('m').DefineType('Dpi', 'Public')
    [void]$m.DefinePInvokeMethod('SetProcessDPIAware', 'user32.dll', 'Public, Static, PinvokeImpl', 'Standard', [bool], [Type]::EmptyTypes, 'Winapi', 'Auto').SetImplementationFlags('PreserveSig')
    [void]$m.DefinePInvokeMethod('SetCurrentProcessExplicitAppUserModelID', 'shell32.dll', 'Public, Static, PinvokeImpl', 'Standard', [int], [Type[]]@([string]), 'Winapi', 'Unicode').SetImplementationFlags('PreserveSig')
    [void]$m.DefinePInvokeMethod('AllowSetForegroundWindow', 'user32.dll', 'Public, Static, PinvokeImpl', 'Standard', [bool], [Type[]]@([int]), 'Winapi', 'Auto').SetImplementationFlags('PreserveSig')
    $t = $m.CreateType(); $script:api = $t; [void]$t::SetProcessDPIAware(); [void]$t::SetCurrentProcessExplicitAppUserModelID('ysfdurak.MeasureSieve')
  } catch { }
}
function New-AppIcon {
  $b = New-Object System.Drawing.Bitmap 64, 64; $g = [System.Drawing.Graphics]::FromImage($b)
  $g.Clear([System.Drawing.ColorTranslator]::FromHtml('#0B6478'))
  foreach ($q in @(12, 12, '#FFFFFF'), @(36, 12, '#FFFFFF'), @(12, 36, '#FFFFFF'), @(36, 36, '#F2B134')) { $f = New-Object System.Drawing.SolidBrush ([System.Drawing.ColorTranslator]::FromHtml($q[2])); $g.FillRectangle($f, $q[0], $q[1], 16, 16); $f.Dispose() }
  $g.Dispose(); return [System.Drawing.Icon]::FromHandle($b.GetHicon())
}
function Show-Window {
  [System.Windows.Forms.Application]::EnableVisualStyles()
  $script:form = New-Object System.Windows.Forms.Form -Property @{ Text = 'Measure Sieve'; StartPosition = 'CenterScreen'; ClientSize = (New-Object System.Drawing.Size(1280, 820)); MinimumSize = (New-Object System.Drawing.Size(560, 420)); BackColor = [System.Drawing.Color]::White }
  try { $form.Icon = New-AppIcon } catch { }
  $scale = $form.DeviceDpi / 96; $area = [System.Windows.Forms.Screen]::FromPoint([System.Windows.Forms.Cursor]::Position).WorkingArea
  $form.ClientSize = New-Object System.Drawing.Size ([int][Math]::Min(1280 * $scale, $area.Width * 0.92)), ([int][Math]::Min(820 * $scale, $area.Height * 0.88))
  $script:web = New-Object Microsoft.Web.WebView2.WinForms.WebView2; $web.Dock = 'Fill'
  $web.CreationProperties = New-Object Microsoft.Web.WebView2.WinForms.CoreWebView2CreationProperties -Property @{ UserDataFolder = (Join-Path $here 'pencere'); Language = $(if ($tr) { 'tr-TR' } else { 'en-US' }) }
  if ($env:MEASURE_SIEVE_DENEME_PORT -match '^\d+$') { $web.CreationProperties.AdditionalBrowserArguments = "--remote-debugging-port=$env:MEASURE_SIEVE_DENEME_PORT" }   # yalnız sınamada: test pencereyi uzaktan sürer
  $form.Controls.Add($web)
  $web.add_CoreWebView2InitializationCompleted({ param($o, $e)
    if (-not $e.IsSuccess) { $script:fail = [string]$e.InitializationException.Message; $form.Close(); return }
    $c = $web.CoreWebView2; $c.Settings.AreDevToolsEnabled = $false; $c.Settings.IsStatusBarEnabled = $false; $c.Settings.IsGeneralAutofillEnabled = $false; $c.Settings.IsPasswordAutosaveEnabled = $false
    $c.SetVirtualHostNameToFolderMapping('measure-sieve.example', $here, 'Deny')
    $c.add_NavigationStarting({ param($o2, $n) if ($n.Uri -notlike 'https://measure-sieve.example/*') { $n.Cancel = $true } })
    $c.add_NewWindowRequested({ param($o2, $n) $n.Handled = $true; if ($n.Uri -match '^https://(github\.com/ysfdurak/|([a-z0-9-]+\.)?ysfdurak\.com(/|$))') { Start-Process $n.Uri } })
    $c.add_DocumentTitleChanged({ $form.Text = $web.CoreWebView2.DocumentTitle })
    $c.add_WebMessageReceived({ param($o2, $m)
      $script:pending = $m.WebMessageAsJson; $later.Start() })   # iş, olayın dışında yapılır: sayfa bu sırada "Okunuyor" yazısını çizer
    $c.Navigate('https://measure-sieve.example/measure-sieve.html') })
  $script:later = New-Object System.Windows.Forms.Timer -Property @{ Interval = 30 }
  $later.add_Tick({ $later.Stop(); $j = $script:pending; $script:pending = $null; if (-not $j) { return }
    $web.CoreWebView2.PostWebMessageAsJson((Invoke-Request $j)); Step 'pencerede' ''; Write-Steps })
  # Düğmeye yeniden basılırsa ikinci pencere açılmaz: bu pencere öne gelir ve yenilenir
  $watch = New-Object System.Windows.Forms.Timer -Property @{ Interval = 250 }
  $watch.add_Tick({ if ($script:signal.WaitOne(0)) { if ($form.WindowState -eq 'Minimized') { $form.WindowState = 'Normal' }; $form.TopMost = $true; $form.Activate(); $form.TopMost = $false; if ($web.CoreWebView2) { [void]$web.CoreWebView2.ExecuteScriptAsync("document.getElementById('deskRefresh') && document.getElementById('deskRefresh').click()") } } })
  $watch.Start()
  $form.add_Shown({ $form.TopMost = $true; $form.Activate(); $form.TopMost = $false; Step 'pencere onde' ''; [void]$web.EnsureCoreWebView2Async($null) })
  [System.Windows.Forms.Application]::Run($form)
  $watch.Stop(); $web.Dispose()
}

$signal = $null; $form = $null; $web = $null; $later = $null; $pending = $null; $fail = ''; $tom = $null; $bim = ''; $name = ''; $proc = $null; $sizeError = ''; $statError = ''; $found = $false; $api = $null
try {
  if (-not $Server) { throw (Say 'Bu araç Power BI Desktop''taki Dış Araçlar düğmesinden açılır; açık bir rapor gerekir.' 'Open this tool from the External Tools button in Power BI Desktop with a report open.') }
  if (-not $NoOpen) {
    Add-Type -AssemblyName System.Windows.Forms, System.Drawing
    Set-Identity
    $new = $false; $signal = New-Object System.Threading.EventWaitHandle($false, 'AutoReset', ('Local\MeasureSieve-' + ($Server -replace '\W', '_')), [ref]$new)
    if (-not $new) { if ($api) { [void]$api::AllowSetForegroundWindow(-1) }; [void]$signal.Set(); Start-Sleep -Milliseconds 700; return }   # öne gelme hakkı düğmeye basılan süreçtedir; açık pencereye devredilir
    Step 'basladi' ''
    if (Find-WebView) { Show-Window; if (-not $fail) { return } }   # pencere açılamadıysa aşağıdaki yedek yol kullanılır
    Show-Wait
  }
  Step 'basladi' (Say 'Açık rapor okunuyor…' 'Reading the open report…')
  $data = Get-Data
  $page = [System.IO.File]::ReadAllText((Join-Path $here 'measure-sieve.html'), $utf8)
  $mark = '<!--DESKTOP-DATA-->'; $at = $page.IndexOf($mark); if ($at -lt 0) { throw 'measure-sieve.html' }
  if (-not $OutFile) {
    $dir = Join-Path $here 'acik'; [void](New-Item -ItemType Directory -Force $dir)
    Get-ChildItem $dir -Filter '*.html' | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-1) } | Remove-Item -Force -ErrorAction SilentlyContinue
    $OutFile = Join-Path $dir ((Get-Date).ToString('yyyyMMdd-HHmmss') + '.html')
  }
  $w = New-Object System.IO.StreamWriter($OutFile, $false, $utf8)
  try { $w.Write($page.Substring(0, $at)); $w.Write('<script type="application/json" id="desktopData">'); $w.Write($data); $w.Write('</script>'); $w.Write($page.Substring($at + $mark.Length)) } finally { $w.Dispose() }
  if ($NoOpen) { Write-Output $OutFile; return }
  Step 'sayfa hazir' (Say 'Sonuç açılıyor…' 'Opening the result…')
  # Sekme değil ayrı pencere: Edge'in uygulama kipi (adres çubuğu ve sekme yok). Edge yoksa varsayılan tarayıcı.
  $edge = $null; foreach ($k in 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe', 'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe') { if (-not $edge) { $edge = (Get-ItemProperty $k -ErrorAction SilentlyContinue).'(default)' } }
  $url = ([Uri]$OutFile).AbsoluteUri
  if ($edge -and (Test-Path -LiteralPath $edge)) { Start-Process -FilePath $edge -ArgumentList "--app=$url", '--window-size=1280,900' } else { Start-Process $OutFile }
  # Pencere Desktop'ın arkasında kalmasın: öne alma hakkı şu an önde duran bekleme penceresinde, o kapanmadan kullanılır
  $sh = New-Object -ComObject WScript.Shell; $front = $false; if ($wait) { $wait.Activate() }
  for ($i = 0; $i -lt 40 -and -not $front; $i++) { Start-Sleep -Milliseconds 250; [System.Windows.Forms.Application]::DoEvents(); $front = $sh.AppActivate("Measure Sieve · $name") }
  Step $(if ($front) { 'pencere onde' } else { 'pencere one alinamadi' }) ''
  Write-Steps
} catch { if ($wait) { $wait.Hide() }; $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; Show-Error ((Say 'Rapor açılamadı: ' 'Could not open the report: ') + $e.Message); if ($NoOpen) { exit 1 } }
finally { if ($wait) { $wait.Close() }; if ($signal) { $signal.Dispose() } }
