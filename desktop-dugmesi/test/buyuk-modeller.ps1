# Gerçek ve karmaşık modeller milyonlarca satırla: GitHub'daki açık modellerin tanımı belirli sürümden alınır, sentetik satırlarla doldurulup
# Power BI Desktop'ın kendi motoruna konur; her ölçünün adım, hücre, rol ve süre sorguları bunun üzerinde çalışır. Hiçbir dosya depoya konmaz.
param([string]$Rapor, [string]$Klasor = 'C:\buyuk', [int]$Satir = 5000000, [int]$Saniye = 900, [string]$Yalniz)
$ErrorActionPreference = 'Stop'; $hata = 0; [void](New-Item -ItemType Directory -Force $Klasor)
$kok = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)); $test = Join-Path $kok 'desktop-dugmesi\test'; $utf8 = New-Object System.Text.UTF8Encoding($false)
$modeller = @(
  @{ ad = 'satis'; depo = 'microsoft/BCApps'; surum = 'facc257a49c9242c5cf47f5ba02181de3bb07b22'; yol = 'src/Apps/W1/PowerBIReports/Power BI Files/Sales app' },
  @{ ad = 'kurum'; depo = 'Mbean21/MDM'; surum = '0719f681539452fc4fbb15b698d56fe9281135be'; yol = '.' },
  @{ ad = 'bakim'; depo = 'CareTogether/CareTogether-PowerBI'; surum = 'e44c3515aa1fef5f72c93fdbd44c8cd1a5a6f7e5'; yol = '.' },
  @{ ad = 'mali'; depo = 'alawoed/bi-portfolio'; surum = '9af0a929269f7a7495528cdc04a52e781f24fa21'; yol = 'financialreporting/Reports' },
  @{ ad = 'perakende'; depo = 'aafam-niw/PrototipoPBI'; surum = '49ac36f3b79273b7711cc0bad05d2e7777287ab3'; yol = 'Models' })
foreach ($k in 'HKLM:\SOFTWARE\Microsoft\Microsoft Power BI Desktop', 'HKLM:\SOFTWARE\Policies\Microsoft\Microsoft Power BI Desktop', 'HKCU:\SOFTWARE\Microsoft\Microsoft Power BI Desktop') { [void](New-Item -Force $k); Set-ItemProperty $k ShowLeadGenDialog 0 -Type DWord }
$bin = "$env:ProgramFiles\Microsoft Power BI Desktop\bin"
Start-Process "$bin\PBIDesktop.exe" -ArgumentList "`"$Rapor`""
$port = $null; for ($i = 0; $i -lt 60 -and -not $port; $i++) { Start-Sleep 5; $m = Get-Process msmdsrv -ErrorAction SilentlyContinue | Select-Object -First 1; if ($m) { $port = (Get-NetTCPConnection -State Listen -OwningProcess $m.Id -ErrorAction SilentlyContinue | Select-Object -First 1).LocalPort } }
if (-not $port) { Write-Host 'HATA  Desktop açılmadı'; exit 1 }; Start-Sleep 20; Write-Host "Desktop motoru: port $port"
$tipler = @(); foreach ($d in (Get-ChildItem $bin -Filter '*Tabular*.dll')) { try { $tipler += [System.Reflection.Assembly]::LoadFrom($d.FullName).GetExportedTypes() } catch { Write-Host "  $($d.Name): $($_.Exception.Message)" } }
function Tip([string]$ad) { $tipler | Where-Object { $_.Name -eq $ad -and $_.Namespace -like '*Tabular*' } | Select-Object -First 1 }
$Tmdl = Tip 'TmdlSerializer'; $tipler = $Tmdl.Assembly.GetExportedTypes()   # iki kitaplıkta aynı adlı tür var: hepsi aynı kitaplıktan alınır
$Server = Tip 'Server'; $Json = Tip 'JsonSerializer'; Write-Host "TOM: $($Server.Assembly.GetName().Version) · TMDL: $([bool]$Tmdl)"
foreach ($x in ($modeller | Where-Object { -not $Yalniz -or $_.ad -eq $Yalniz })) {
  Write-Host "=== $($x.ad) · $($x.depo)"; $d = Join-Path $Klasor $x.ad; [void](New-Item -ItemType Directory -Force $d); $ad = "zor_$($x.ad)"; $srv = $null
  try {
    Push-Location $d; $ErrorActionPreference = 'Continue'
    & git init -q 2>&1 | Out-Null; & git config core.longpaths true; & git remote add origin "https://github.com/$($x.depo)" 2>&1 | Out-Null
    if ($x.yol -ne '.') { & git sparse-checkout set --no-cone "/$($x.yol)/**" 2>&1 | Out-Null }
    & git fetch -q --depth 1 --filter=blob:none origin $x.surum 2>&1 | Out-Null; & git checkout -q FETCH_HEAD 2>&1 | Out-Null; $ErrorActionPreference = 'Stop'; Pop-Location
    $kaynak = if ($x.yol -eq '.') { $d } else { Join-Path $d ($x.yol -replace '/', '\') }
    $tanim = Get-ChildItem $kaynak -Recurse -Directory -Filter 'definition' | Where-Object { $_.Parent.Name -like '*.SemanticModel' } | Select-Object -First 1
    if (-not $tanim) { throw 'model klasörü bulunamadı' }
    $proje = $tanim.Parent.Parent.FullName
    $db = $Tmdl::DeserializeDatabaseFromFolder($tanim.FullName); [System.IO.File]::WriteAllText("$Klasor\$ad.bim", $Json::SerializeDatabase($db, $null), $utf8)
    & node (Join-Path $test 'buyuk-model.mjs') "$Klasor\$ad.bim" "$Klasor\$ad-dolu.bim" $Satir $ad; if ($LASTEXITCODE) { throw 'dönüştürülemedi' }
    $srv = [Activator]::CreateInstance($Server); $srv.Connect("Data Source=localhost:$port")
    foreach ($e in @($srv.Databases | Where-Object { $_.Name -like 'zor_*' })) { $e.Drop() }
    $t = Get-Date; $r = $srv.Execute('{"create":{"database":' + [System.IO.File]::ReadAllText("$Klasor\$ad-dolu.bim", $utf8) + '}}')
    foreach ($q in $r) { foreach ($w in @($q.Messages) | Select-Object -First 4) { Write-Host "  motor: $(([string]$w.Description).Substring(0, [Math]::Min(300, ([string]$w.Description).Length)))" } }
    $srv.Disconnect(); $srv.Connect("Data Source=localhost:$port"); if (-not ($srv.Databases | Where-Object { $_.Name -eq $ad })) { throw "model kurulamadı: $($r | ForEach-Object { $_ | ConvertTo-Json -Depth 4 -Compress })" }
    Write-Host "  model kuruldu: $([int]((Get-Date) - $t).TotalSeconds) sn"; $t = Get-Date
    $r = $srv.Execute('{"refresh":{"type":"full","objects":[{"database":"' + $ad + '"}]}}'); $say = 0
    foreach ($q in $r) { foreach ($w in $q.Messages) { if ($say++ -lt 8) { Write-Host "  veri: $(([string]$w.Description).Substring(0, [Math]::Min(300, ([string]$w.Description).Length)))" } } }
    Write-Host "  veri üretildi: $([int]((Get-Date) - $t).TotalSeconds) sn · motor belleği $([int]((Get-Process msmdsrv | Measure-Object WorkingSet64 -Maximum).Maximum/1MB)) MB"
    & node (Join-Path $test 'adimlar.mjs') $port $proje $ad $Saniye; if ($LASTEXITCODE) { $hata++ }
  } catch { $hata++; $e = $_.Exception; while ($e.InnerException) { $e = $e.InnerException }; Write-Host "HATA  $($x.ad): $($e.Message)"; Write-Host $_.ScriptStackTrace }
  finally { if ($srv) { try { $srv.Disconnect() } catch { } } }
}
Get-Process PBIDesktop, msmdsrv -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
if ($hata) { Write-Host "$hata modelde sorun var"; exit 1 } else { Write-Host 'Bütün büyük modeller geçti.' }
