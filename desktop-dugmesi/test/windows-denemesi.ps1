# Gerçek Power BI Desktop ile uçtan uca deneme (CI'da). Kurar, raporu açar, kaydedilen düğme komutunu Desktop'ın yaptığı gibi çalıştırır.
param([string]$Rapor, [string]$Cikti)
$ErrorActionPreference = 'Stop'
[void](New-Item -ItemType Directory -Force $Cikti)
$kok = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)); $paket = Join-Path $kok 'dist\desktop-dugmesi'
$hata = 0; function Kontrol([string]$ad, [bool]$ok, $ayrinti) { if ($ok) { Write-Host "  ok  $ad" } else { Write-Host "HATA  $ad ($ayrinti)"; $script:hata++ } }
function Ekran([string]$ad) {
  try { Add-Type -AssemblyName System.Windows.Forms, System.Drawing; $b = [System.Windows.Forms.SystemInformation]::VirtualScreen; $i = New-Object System.Drawing.Bitmap $b.Width, $b.Height
    $g = [System.Drawing.Graphics]::FromImage($i); $g.CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size); $i.Save((Join-Path $Cikti "$ad.png")) } catch { Write-Host "ekran alınamadı: $($_.Exception.Message)" }
}
# Ekranda ne olduğunu metin olarak yazar (pencere, düğme ve yazı adları)
function Pencereler([string]$ad) {
  try {
    Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes; $A = [System.Windows.Automation.AutomationElement]; Write-Host "--- $ad"
    foreach ($w in $A::RootElement.FindAll('Children', [System.Windows.Automation.Condition]::TrueCondition)) {
      $n = try { (Get-Process -Id $w.Current.ProcessId).ProcessName } catch { '?' }; Write-Host "pencere [$n] '$($w.Current.Name)'"
      if ($n -notmatch 'PBIDesktop|msedge') { continue }
      $say = 0; foreach ($x in $w.FindAll('Descendants', [System.Windows.Automation.Condition]::TrueCondition)) { $t = $x.Current.Name; if ($t -and $say -lt 70) { $say++; Write-Host "    $($x.Current.ControlType.ProgrammaticName -replace 'ControlType\.') · $($t.Substring(0, [Math]::Min(90, $t.Length)))" } }
    }
  } catch { Write-Host "pencere okunamadı: $($_.Exception.Message)" }
}
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $paket 'kur.ps1')
$json = Join-Path ${env:CommonProgramFiles(x86)} 'Microsoft Shared\Power BI Desktop\External Tools\measure-sieve.pbitool.json'
Kontrol 'Kurulum düğmeyi kaydetti' (Test-Path $json) $json
$arac = [System.IO.File]::ReadAllText($json) | ConvertFrom-Json
Kontrol 'Kayıttaki program ve betik var' ((Test-Path $arac.path) -and (Test-Path "$env:LOCALAPPDATA\MeasureSieve\measure-sieve.html")) $arac.path

# İlk açılıştaki e-posta penceresi raporun açılmasını bekletir; Microsoft'un kapatma ayarı
foreach ($k in 'HKLM:\SOFTWARE\Microsoft\Microsoft Power BI Desktop', 'HKLM:\SOFTWARE\Policies\Microsoft\Microsoft Power BI Desktop', 'HKCU:\SOFTWARE\Microsoft\Microsoft Power BI Desktop') { [void](New-Item -Force $k); Set-ItemProperty $k ShowLeadGenDialog 0 -Type DWord }
function Kapat-Soru {
  try {
    Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes; $T = [System.Windows.Automation.TreeScope]; $A = [System.Windows.Automation.AutomationElement]
    $c = New-Object System.Windows.Automation.PropertyCondition($A::NameProperty, 'Enter your email address')
    foreach ($w in $A::RootElement.FindAll('Descendants', $c)) { $p = $null; if ($w.TryGetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern, [ref]$p)) { $p.Close(); Write-Host 'e-posta penceresi kapatıldı' } }
  } catch { }
}
function Bul([string]$ad, [string]$tur) {
  $A = [System.Windows.Automation.AutomationElement]; $pr = @(Get-Process PBIDesktop)[0].Id
  $w = $A::RootElement.FindFirst('Children', (New-Object System.Windows.Automation.PropertyCondition($A::ProcessIdProperty, $pr))); if (-not $w) { return $null }
  foreach ($x in $w.FindAll('Descendants', (New-Object System.Windows.Automation.PropertyCondition($A::NameProperty, $ad)))) { if ($x.Current.ControlType.ProgrammaticName -eq "ControlType.$tur") { return $x } }
}
Start-Process "$env:ProgramFiles\Microsoft Power BI Desktop\bin\PBIDesktop.exe" -ArgumentList "`"$Rapor`""
$port = $null; $bas = Get-Date
while (-not $port -and ((Get-Date) - $bas).TotalSeconds -lt 300) {
  Start-Sleep 5
  $m = @(Get-Process msmdsrv -ErrorAction SilentlyContinue)
  if ($m.Count) { $port = (Get-NetTCPConnection -State Listen -OwningProcess $m[0].Id -ErrorAction SilentlyContinue | Select-Object -First 1).LocalPort }
}
Kontrol 'Power BI Desktop açıldı, motoru çalışıyor' ([bool]$port) 'port yok'
$baslik = ''; for ($i = 0; $i -lt 36; $i++) { $baslik = [string](Get-Process PBIDesktop | Select-Object -First 1).MainWindowTitle; if ($baslik -like 'Store Sales*') { break }; Kapat-Soru; Start-Sleep 5 }
Write-Host "Pencere başlığı: '$baslik' · port $port · $([int]((Get-Date) - $bas).TotalSeconds) sn"
Pencereler 'Desktop'; Ekran '1-desktop'
$ErrorActionPreference = 'Continue'   # alt sürecin hata çıktısı denemeyi yarıda kesmesin
$ps1 = "$env:LOCALAPPDATA\MeasureSieve\measure-sieve.ps1"; $sayfa = Join-Path $Cikti 'sayfa.html'
$sure = Measure-Command { & powershell -NoProfile -ExecutionPolicy Bypass -File $ps1 -Server "localhost:$port" -Database 'model' -NoOpen -OutFile $sayfa 2>&1 | Out-String | Write-Host }
Kontrol 'Sayfa üretildi' (Test-Path $sayfa) ''
if (Test-Path $sayfa) {
  $m = [regex]::Match([System.IO.File]::ReadAllText($sayfa), '<script type="application/json" id="desktopData">(.*?)</script>', 'Singleline'); $d = $m.Groups[1].Value | ConvertFrom-Json
  Kontrol 'Dosyayı sormadan buldu' ($d.name -eq 'Store Sales.pbix' -and -not $d.why) "$($d.name) $($d.why)"
  $sch = $d.entries | Where-Object { $_.path -eq 'DataModelSchema' }; $model = [System.Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($sch.b64)) | ConvertFrom-Json
  Kontrol 'Açık modelin tabloları geldi' ($model.model.tables.Count -gt 3) $model.model.tables.Count
  Write-Host "Tablo $($model.model.tables.Count) · parça $($d.entries.Count) · sayfa $([int]((Get-Item $sayfa).Length/1KB)) KB · süre $([math]::Round($sure.TotalSeconds,1)) sn"
}

function Ara-Izler([string]$ad) {
  Write-Host "=== IZ $ad"
  $u8 = [System.Text.Encoding]::UTF8; $u16 = [System.Text.Encoding]::Unicode
  Get-ChildItem $env:LOCALAPPDATA\Microsoft, $env:APPDATA\Microsoft, $env:USERPROFILE\Microsoft -Recurse -File -Force -ErrorAction SilentlyContinue | Where-Object { $_.Length -lt 60MB -and $_.FullName -notmatch 'AnalysisServicesWorkspaces' } | ForEach-Object {
    try { $fs = New-Object System.IO.FileStream($_.FullName, 'Open', 'Read', ([System.IO.FileShare]'ReadWrite, Delete')); $ms = New-Object System.IO.MemoryStream; $fs.CopyTo($ms); $fs.Dispose(); $b = $ms.ToArray(); $l = [System.Text.Encoding]::GetEncoding(28591).GetString($b)
      foreach ($k in @(@('u8', 'Store Sales.pbix'), @('u16', $([string]::Join([char]0, 'Store Sales.pbix'.ToCharArray()))))) { $i = $l.IndexOf($k[1]); if ($i -ge 0) { $p = [Math]::Max(0, $i - 90); $c = ($l.Substring($p, [Math]::Min(170, $l.Length - $p)) -replace '[^\x20-\x7e]', '.'); Write-Host "IZ $($k[0]) $($_.FullName) @$i $c" } }
      if ($_.Extension -eq '.zip') { Add-Type -AssemblyName System.IO.Compression; $ms.Position = 0; $z = New-Object System.IO.Compression.ZipArchive($ms, 'Read'); foreach ($e in $z.Entries) { Write-Host "IZ zip $($_.Name) $($e.FullName) $($e.Length)"; if ($e.Length -lt 200000 -and $e.FullName -notmatch 'Cred') { $t = (New-Object System.IO.StreamReader($e.Open())).ReadToEnd(); if ($t -match 'Store Sales') { Write-Host "IZ icerik $($t.Substring(0,[Math]::Min(1500,$t.Length)))" } } } }
    } catch { }
  }
  & reg query HKCU /s /f "Store Sales" 2>$null | ForEach-Object { Write-Host "IZ reg $_" }
}
Ara-Izler 'acikken'
# Desktop'ın kendi son dosyalar listesi: rapor Desktop'ın içinden açılınca yolun bulunduğu tek yer (31 Aralık 2026, gerçek bilgisayarda görüldü)
$z = "$env:LOCALAPPDATA\Microsoft\Power BI Desktop\User.zip"
$ast = [System.Management.Automation.Language.Parser]::ParseFile($ps1, [ref]$null, [ref]$null)
. ([scriptblock]::Create(($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Read-History' }, $false))[0].Extent.Text))
$gecmis = @(); if (Test-Path $z) {
  Add-Type -AssemblyName System.IO.Compression; $fs = New-Object System.IO.FileStream($z, 'Open', 'Read', ([System.IO.FileShare]'ReadWrite, Delete'))
  $zip = New-Object System.IO.Compression.ZipArchive($fs, 'Read'); foreach ($e in $zip.Entries) { Write-Host "  User.zip: $($e.FullName) $($e.Length)"; if ($e.FullName -match 'History') { $r = New-Object System.IO.StreamReader($e.Open()); $t = $r.ReadToEnd(); Write-Host $t.Substring(0, [Math]::Min(900, $t.Length)) } }; $fs.Dispose()
  $gecmis = @(Read-History $z)
}
Kontrol "Desktop'ın kendi listesinden yol okundu" ($gecmis -contains $Rapor) "$(Test-Path $z) $($gecmis -join ';')"
# Düğmeye gerçekten basılır: Dış Araçlar sekmesi açılır, Measure Sieve düğmesi tıklanır
$once = @(Get-Process msedge -ErrorAction SilentlyContinue).Count; $basildi = $false
try {
  Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes
  $sekme = Bul 'External tools' 'TabItem'; $p = $null
  if ($sekme.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$p)) { $p.Select() } elseif ($sekme.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$p)) { $p.Invoke() }
  Start-Sleep 4; $d = Bul 'Measure Sieve' 'Button'; Pencereler 'Dış araçlar'
  if ($d) { $d.GetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern).Invoke(); $basildi = $true }
} catch { Write-Host "düğme: $($_.Exception.Message)" }
Kontrol 'Dış Araçlar sekmesindeki düğmeye basıldı' $basildi 'düğme bulunamadı'
$pencere = $null; for ($i = 0; $i -lt 20 -and -not $pencere; $i++) { Start-Sleep 3; $pencere = Get-Process msedge -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -like 'Measure Sieve*' } | Select-Object -First 1 }
Kontrol 'Düğme ayrı bir pencere açtı' ([bool]$pencere) "msedge önce $once"
Start-Sleep 5; Pencereler 'Measure Sieve'; Ekran '2-measure-sieve'
$gunluk = "$env:LOCALAPPDATA\MeasureSieve\son-acilis.txt"; $satir = if (Test-Path $gunluk) { [System.IO.File]::ReadAllText($gunluk) } else { '' }; Write-Host $satir
Kontrol 'Pencere öne geldi, Desktop arkasında kalmadı' ($satir -match 'pencere onde') $satir
$q = Get-Process PBIDesktop -ErrorAction SilentlyContinue | Select-Object -First 1; if ($q) { [void]$q.CloseMainWindow(); [void]$q.WaitForExit(40000) }; Ara-Izler 'kapaninca'
Get-Process msedge, PBIDesktop -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $paket 'kur.ps1') -Kaldir
Kontrol 'Kaldırma düğmeyi ve dosyaları sildi' (-not (Test-Path $json) -and -not (Test-Path $ps1)) ''
if ($hata) { Write-Host "$hata hata"; exit 1 } else { Write-Host 'Hepsi geçti.' }
