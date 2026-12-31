# Measure Sieve · Power BI Desktop'taki "External Tools / Dış Araçlar" düğmesi bunu çalıştırır.
# Ne yapar: açık modelin TANIMINI (tablo, sütun, ölçü, ilişki; veri satırı değil) Desktop'ın kendi motorundan okur, raporun kayıtlı
# dosyasından sayfaları okur, ikisini tek bir HTML dosyasına koyup ayrı bir pencerede açar. Modele yazmaz, internete çıkmaz.
# Windows PowerShell 5.1 ile çalışır (Windows'ta hazır gelir).
param([string]$Server, [string]$Database, [string]$File, [switch]$NoOpen, [string]$OutFile)
$ErrorActionPreference = 'Stop'
$utf8 = New-Object System.Text.UTF8Encoding($false)
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$tr = (Get-UICulture).TwoLetterISOLanguageName -eq 'tr'
function Say([string]$a, [string]$b) { if ($tr) { $a } else { $b } }
function Show-Error([string]$m) {
  if ($NoOpen) { [Console]::Error.WriteLine($m); return }
  Add-Type -AssemblyName System.Windows.Forms
  [void][System.Windows.Forms.MessageBox]::Show($m, 'Measure Sieve', 'OK', 'Warning')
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
      $owner = @(Get-NetTCPConnection -State Listen -LocalPort ([int]$Matches[1]) -ErrorAction Stop)[0].OwningProcess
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
# Desktop dış araca dosyanın yolunu vermez. Yol iki yerden bulunur: pencereyi açan komut satırı ve Windows'un "son dosyalar" listesi.
# İkisinde de dosya adı pencere başlığıyla aynı olmalıdır; aynı adda iki ayrı dosya varsa seçilmez, kullanıcıya sorulur.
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
  if ($found.Count -eq 1) { return $found[0] }
  return $null
}
function Ask-File([string]$title) {
  if ($NoOpen) { return $null }
  Add-Type -AssemblyName System.Windows.Forms
  $d = New-Object System.Windows.Forms.OpenFileDialog
  $d.Title = (Say 'Açık raporun dosyasını seç' 'Pick the file of the open report') + $(if ($title) { ": $title" } else { '' })
  $d.Filter = 'Power BI (*.pbix;*.pbip)|*.pbix;*.pbip'
  $f = New-Object System.Windows.Forms.Form -Property @{ TopMost = $true; ShowInTaskbar = $false }
  if ($d.ShowDialog($f) -eq 'OK') { return $d.FileName }
  return $null
}

# ---------- Açık modelin tanımı ----------
function Get-LiveModel($proc) {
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
  $srv = [Activator]::CreateInstance($serverType)
  $srv.Connect("Data Source=$Server")
  try {
    $db = $null
    foreach ($x in $srv.Databases) { if ($x.Name -eq $Database -or $x.ID -eq $Database) { $db = $x } }
    if (-not $db -and $srv.Databases.Count -eq 1) { $db = $srv.Databases[0] }
    if (-not $db) { throw (Say 'Açık raporda okunacak model yok (rapor hâlâ açılıyor, boş ya da canlı bağlantılı olabilir).' 'The open report has no model to read (it may still be opening, be empty or use a live connection).') }
    $m = $jsonType.GetMethods() | Where-Object { $_.Name -eq 'SerializeDatabase' } | Sort-Object { $_.GetParameters().Count } | Select-Object -First 1
    $a = New-Object 'object[]' $m.GetParameters().Count; $a[0] = $db.PSObject.BaseObject
    return [string]$m.Invoke($null, $a)
  } finally { $srv.Disconnect() }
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
# PBIP: .pbip dosyası rapor klasörünü, raporun definition.pbir dosyası model klasörünü gösterir. Dönüş: model.bim'in konacağı yer.
function Read-Pbip($list, [string]$path) {
  $dir = Split-Path -Parent $path; $j = [System.IO.File]::ReadAllText($path, $utf8) | ConvertFrom-Json
  $rep = $null; foreach ($a in $j.artifacts) { if ($a.report.path) { $rep = [System.IO.Path]::GetFullPath((Join-Path $dir $a.report.path)) } }
  if (-not $rep -or -not (Test-Path -LiteralPath $rep)) { throw 'pbip' }
  Read-Folder $list $rep (Split-Path -Leaf $rep) '(\.json|\.pbir)$'
  $model = (Split-Path -Leaf $rep) -replace '\.Report$', '.SemanticModel'; $pbir = Join-Path $rep 'definition.pbir'
  if (Test-Path -LiteralPath $pbir) {
    $by = ([System.IO.File]::ReadAllText($pbir, $utf8) | ConvertFrom-Json).datasetReference.byPath.path
    if ($by) { $md = [System.IO.Path]::GetFullPath((Join-Path $rep $by)); $model = Split-Path -Leaf $md; if (Test-Path -LiteralPath $md) { Read-Folder $list $md $model '^Copilot/' } }   # doğrulanmış yanıtlar kullanım sayılır
  }
  return "$model/model.bim"
}

try {
  if (-not $Server) { throw (Say 'Bu araç Power BI Desktop''taki Dış Araçlar düğmesinden açılır; açık bir rapor gerekir.' 'Open this tool from the External Tools button in Power BI Desktop with a report open.') }
  $proc = Get-DesktopProcess
  $bim = Get-LiveModel $proc
  $title = if ($proc) { [string]$proc.MainWindowTitle } else { '' }
  if (-not $File) { $File = Find-ReportFile $proc }
  if (-not $File) { $File = Ask-File $title }
  $list = New-Object System.Collections.ArrayList; $modelPath = 'DataModelSchema'; $why = ''
  if ($File) {
    try { if ($File -match '\.pbip$') { $modelPath = Read-Pbip $list $File } else { Read-Pbix $list $File } }
    catch { $list.Clear(); $modelPath = 'DataModelSchema'; $why = 'unreadable' }   # rapor okunamadıysa "kullanılmıyor" denmez, yalnız model gösterilir
  } else { $why = 'noFile' }
  Add-Entry $list $modelPath ($utf8.GetBytes($bim))
  $name = if ($File) { Split-Path -Leaf $File } else { 'Power BI Desktop' }
  $saved = if ($File -and -not $why) { (Get-Item -LiteralPath $File).LastWriteTime } else { $null }
  if ($saved -and $File -match '\.pbip$') { $d = Split-Path -Parent $File; $saved = (Get-ChildItem -LiteralPath $d -Recurse -File -Filter '*.json' | Sort-Object LastWriteTime -Descending | Select-Object -First 1).LastWriteTime }
  $data = '{"name":' + (Json $name) + ',"savedAt":' + (Json $(if ($saved) { $saved.ToString('yyyy-MM-ddTHH:mm:ss') } else { '' })) + ',"why":' + (Json $why) + ',"entries":[' + ($list -join ',') + ']}'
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
  # Sekme değil ayrı pencere: Edge'in uygulama kipi (adres çubuğu ve sekme yok). Edge yoksa varsayılan tarayıcı.
  $edge = $null; foreach ($k in 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe', 'HKCU:\SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\msedge.exe') { if (-not $edge) { $edge = (Get-ItemProperty $k -ErrorAction SilentlyContinue).'(default)' } }
  $url = ([Uri]$OutFile).AbsoluteUri
  if ($edge -and (Test-Path -LiteralPath $edge)) { Start-Process -FilePath $edge -ArgumentList "--app=$url", '--window-size=1280,900' } else { Start-Process $OutFile }
} catch { $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; Show-Error ((Say 'Rapor açılamadı: ' 'Could not open the report: ') + $e.Message); if ($NoOpen) { exit 1 } }
