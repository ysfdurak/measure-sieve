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

Start-Process "$env:ProgramFiles\Microsoft Power BI Desktop\bin\PBIDesktop.exe" -ArgumentList "`"$Rapor`""
$port = $null; $bas = Get-Date
while (-not $port -and ((Get-Date) - $bas).TotalSeconds -lt 300) {
  Start-Sleep 5
  $m = @(Get-Process msmdsrv -ErrorAction SilentlyContinue)
  if ($m.Count) { $port = (Get-NetTCPConnection -State Listen -OwningProcess $m[0].Id -ErrorAction SilentlyContinue | Select-Object -First 1).LocalPort }
}
Kontrol 'Power BI Desktop açıldı, motoru çalışıyor' ([bool]$port) 'port yok'
$baslik = ''; for ($i = 0; $i -lt 36; $i++) { $baslik = [string](Get-Process PBIDesktop | Select-Object -First 1).MainWindowTitle; if ($baslik -like 'Store Sales*') { break }; Start-Sleep 5 }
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
# Düğmeye basmak: Desktop kayıttaki programı bu iki değeri yerleştirerek başlatır
$arg = $arac.arguments.Replace('%server%', "localhost:$port").Replace('%database%', 'model')
$once = @(Get-Process msedge -ErrorAction SilentlyContinue).Count
Start-Process -FilePath $arac.path -ArgumentList $arg
$pencere = $null; for ($i = 0; $i -lt 20 -and -not $pencere; $i++) { Start-Sleep 3; $pencere = Get-Process msedge -ErrorAction SilentlyContinue | Where-Object { $_.MainWindowTitle -like 'Measure Sieve*' } | Select-Object -First 1 }
Kontrol 'Düğme ayrı bir pencere açtı' ([bool]$pencere) "msedge önce $once"
Start-Sleep 5; Pencereler 'Measure Sieve'; Ekran '2-measure-sieve'
Get-Process msedge, PBIDesktop -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $paket 'kur.ps1') -Kaldir
Kontrol 'Kaldırma düğmeyi ve dosyaları sildi' (-not (Test-Path $json) -and -not (Test-Path $ps1)) ''
if ($hata) { Write-Host "$hata hata"; exit 1 } else { Write-Host 'Hepsi geçti.' }
