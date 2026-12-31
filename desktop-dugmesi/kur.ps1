# Measure Sieve düğmesini Power BI Desktop'ın "Dış Araçlar" sekmesine ekler.
#   Kur:    powershell -ExecutionPolicy Bypass -File kur.ps1
#   Kaldır: powershell -ExecutionPolicy Bypass -File kur.ps1 -Kaldir
# Program dosyaları kullanıcının klasörüne kopyalanır. Yalnız düğmenin kaydı (tek bir .json) yönetici izni ister:
# Power BI Desktop dış araçları bir tek Program Files altındaki klasörden okur.
param([switch]$Kaldir, [string]$Hedef = (Join-Path $env:LOCALAPPDATA 'MeasureSieve'), [string]$Kayit)
$ErrorActionPreference = 'Stop'
$tr = (Get-UICulture).TwoLetterISOLanguageName -eq 'tr'
function Say([string]$a, [string]$b) { if ($tr) { $a } else { $b } }
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
if (-not $Kayit) { $cf = ${env:CommonProgramFiles(x86)}; if (-not $cf) { $cf = $env:CommonProgramFiles }; $Kayit = Join-Path $cf 'Microsoft Shared\Power BI Desktop\External Tools' }
$reg = Join-Path $Kayit 'measure-sieve.pbitool.json'
function Q([string]$s) { "'" + $s.Replace("'", "''") + "'" }
# Komutu önce olduğu gibi dener; izin yoksa Windows'un onay penceresiyle yönetici olarak çalıştırır
function Run-Admin([string]$cmd) {
  try { & ([scriptblock]::Create($cmd)); return } catch [System.UnauthorizedAccessException] { }
  $enc = [Convert]::ToBase64String([System.Text.Encoding]::Unicode.GetBytes('$ErrorActionPreference="Stop"; ' + $cmd))
  $p = Start-Process powershell.exe -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ArgumentList '-NoProfile', '-EncodedCommand', $enc
  if ($p.ExitCode) { throw (Say 'Düğmenin kaydı yazılamadı.' 'The button could not be registered.') }
}
if ($Kaldir) {
  if (Test-Path -LiteralPath $reg) { Run-Admin "Remove-Item -LiteralPath $(Q $reg) -Force" }
  foreach ($f in 'measure-sieve.ps1', 'measure-sieve.html', 'son-acilis.txt') { $p = Join-Path $Hedef $f; if (Test-Path -LiteralPath $p) { Remove-Item -LiteralPath $p -Force } }
  foreach ($d in 'acik', 'pencere', 'webview2') { $a = Join-Path $Hedef $d; if (Test-Path -LiteralPath $a) { Remove-Item -LiteralPath $a -Recurse -Force -ErrorAction SilentlyContinue } }   # yedek klasörü kalır: silinen ölçülerin eski tanımları oradadır
  Write-Host (Say 'Kaldırıldı. Power BI Desktop''ı yeniden başlat.' 'Removed. Restart Power BI Desktop.'); return
}
[void](New-Item -ItemType Directory -Force $Hedef)
foreach ($f in 'measure-sieve.ps1', 'measure-sieve.html') { Copy-Item -LiteralPath (Join-Path $here $f) -Destination $Hedef -Force; Unblock-File -LiteralPath (Join-Path $Hedef $f) }
# Pencerenin kitaplığı (Microsoft WebView2). Açık bir Measure Sieve penceresi dosyayı tutuyorsa eskisi kalır.
$wv = Join-Path $here 'webview2'
if (Test-Path -LiteralPath $wv) { try { Copy-Item -LiteralPath $wv -Destination $Hedef -Recurse -Force; Get-ChildItem -LiteralPath (Join-Path $Hedef 'webview2') -Recurse -File | Unblock-File } catch { Write-Host (Say 'Measure Sieve penceresi açık olduğu için pencere kitaplığı yenilenmedi.' 'The window library was not refreshed because a Measure Sieve window is open.') } }
$icon = 'PHN2ZyB4bWxucz0iaHR0cDovL3d3dy53My5vcmcvMjAwMC9zdmciIHZpZXdCb3g9IjAgMCAzMiAzMiI+PHJlY3Qgd2lkdGg9IjMyIiBoZWlnaHQ9IjMyIiByeD0iNiIgZmlsbD0iIzBCNjQ3OCIvPjxyZWN0IHg9IjYiIHk9IjYiIHdpZHRoPSI4IiBoZWlnaHQ9IjgiIHJ4PSIxLjUiIGZpbGw9IiNmZmYiLz48cmVjdCB4PSIxOCIgeT0iNiIgd2lkdGg9IjgiIGhlaWdodD0iOCIgcng9IjEuNSIgZmlsbD0iI2ZmZiIvPjxyZWN0IHg9IjYiIHk9IjE4IiB3aWR0aD0iOCIgaGVpZ2h0PSI4IiByeD0iMS41IiBmaWxsPSIjZmZmIi8+PHJlY3QgeD0iMTgiIHk9IjE4IiB3aWR0aD0iOCIgaGVpZ2h0PSI4IiByeD0iMS41IiBmaWxsPSIjRjJCMTM0Ii8+PC9zdmc+'
$tool = [ordered]@{
  version = '1.0.0'; name = 'Measure Sieve'; description = (Say 'Kullanılmayan ölçü ve sütunları, model sağlığını ve soyağacını gösterir' 'Shows unused measures and columns, model health and lineage')
  path = (Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe')
  arguments = '-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "' + (Join-Path $Hedef 'measure-sieve.ps1') + '" -Server "%server%" -Database "%database%"'
  iconData = 'image/svg+xml;base64,' + $icon
}
$tmp = Join-Path $Hedef 'measure-sieve.pbitool.json'
[System.IO.File]::WriteAllText($tmp, ($tool | ConvertTo-Json), (New-Object System.Text.UTF8Encoding($false)))
Run-Admin "[void](New-Item -ItemType Directory -Force $(Q $Kayit)); [System.IO.File]::Copy($(Q $tmp), $(Q $reg), `$true)"
Remove-Item -LiteralPath $tmp -Force
Write-Host (Say 'Kuruldu. Power BI Desktop''ı yeniden başlat; düğme Dış Araçlar (External Tools) sekmesinde.' 'Installed. Restart Power BI Desktop; the button is on the External Tools tab.')
