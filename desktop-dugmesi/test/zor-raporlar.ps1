# Ağır ve karmaşık gerçek raporlar (Microsoft'un açık örnekleri) sırayla gerçek Power BI Desktop'ta açılır, düğmenin betiği çalıştırılır,
# sonuç dosyadan okunanla karşılaştırılır. Dosyalar depoya konmaz, her koşuda belirli sürümden indirilir.
param([string]$Klasor = 'C:\zor')
$ErrorActionPreference = 'Continue'; [void](New-Item -ItemType Directory -Force $Klasor)
$kok = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)); $paket = Join-Path $kok 'dist\desktop-dugmesi'; $hata = 0
$pds = 'https://github.com/microsoft/powerbi-desktop-samples/raw/6f90467ca56e9e9eee26d9413496ac3caafcc98e/'; $fs = 'https://github.com/microsoft/fabric-samples/raw/0fa6e469fb2192a1d5b78e641efccc2070361a7c/'; $ft = 'https://github.com/microsoft/fabric-toolbox/raw/8a96c3119fdcb8b2becba7ea486153e09d9c4b23/'
$raporlar = @(
  ($ft + 'monitoring/fabric-cost-analysis/media/FCA-Demo.pbix'), ($fs + 'docs-samples/iq/plan/Enterprise Dataset.pbix'), ($pds + 'Sample Reports/COVID Bakeoff.pbix'),
  ($pds + '2026 Power BI Samples Revamp/Artificial Intelligence Sample.pbix'), ($pds + 'Sample Reports/Life expectancy v202009.pbix'), ($pds + 'Sample Reports/Sales & Returns Sample v201912.pbix'),
  ($pds + 'Power BI Visuals report/Power BI Visuals.pbix'), ($pds + 'Monthly Desktop Blog Samples/2019/2019SU04 Blog Demo - April.pbix'))
foreach ($k in 'HKLM:\SOFTWARE\Microsoft\Microsoft Power BI Desktop', 'HKLM:\SOFTWARE\Policies\Microsoft\Microsoft Power BI Desktop', 'HKCU:\SOFTWARE\Microsoft\Microsoft Power BI Desktop') { [void](New-Item -Force $k); Set-ItemProperty $k ShowLeadGenDialog 0 -Type DWord }
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing; $A = [System.Windows.Automation.AutomationElement]
function Ekran([string]$ad) { try { $b = [System.Windows.Forms.SystemInformation]::VirtualScreen; $i = New-Object System.Drawing.Bitmap $b.Width, $b.Height; ([System.Drawing.Graphics]::FromImage($i)).CopyFromScreen($b.Location, [System.Drawing.Point]::Empty, $b.Size); $i.Save((Join-Path $Klasor "$ad.png")) } catch { } }
# Rapor açılmazsa Desktop'ın ekranında ne yazdığı günlüğe düşer
function Yazilar { try { $n = 0; foreach ($w in $A::RootElement.FindAll('Children', [System.Windows.Automation.Condition]::TrueCondition)) { if ((Get-Process -Id $w.Current.ProcessId -ErrorAction SilentlyContinue).ProcessName -ne 'PBIDesktop') { continue }; Write-Host "  pencere '$($w.Current.Name)'"; foreach ($x in $w.FindAll('Descendants', [System.Windows.Automation.Condition]::TrueCondition)) { $t = $x.Current.Name; if ($t -and $n -lt 60) { $n++; Write-Host "    $($x.Current.ControlType.ProgrammaticName -replace 'ControlType\.') · $($t.Substring(0, [Math]::Min(140, $t.Length)))" } } } } catch { Write-Host "  okunamadı: $($_.Exception.Message)" } }
$no = 0
foreach ($u in $raporlar) {
  $no++; $ad = Split-Path -Leaf $u; $yol = Join-Path $Klasor $ad; $kisa = [System.IO.Path]::GetFileNameWithoutExtension($ad)
  Invoke-WebRequest ($u -replace ' ', '%20' -replace '&', '%26') -OutFile $yol -UseBasicParsing
  $t = Get-Date; Start-Process "$env:ProgramFiles\Microsoft Power BI Desktop\bin\PBIDesktop.exe" -ArgumentList "`"$yol`""
  $port = $null; $baslik = ''
  while (((Get-Date) - $t).TotalSeconds -lt 100) {   # neden: 65 MB'lık model soğuk açılışta bir dakikayı bulabiliyor
    Start-Sleep 3; $p = Get-Process PBIDesktop -ErrorAction SilentlyContinue | Select-Object -First 1; $baslik = [string]$p.MainWindowTitle
    try { $c = New-Object System.Windows.Automation.PropertyCondition($A::NameProperty, 'Enter your email address'); foreach ($w in $A::RootElement.FindAll('Descendants', $c)) { $q = $null; if ($w.TryGetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern, [ref]$q)) { $q.Close() } } } catch { }
    if ($baslik.TrimStart('*', ' ').StartsWith($kisa)) { $m = Get-Process msmdsrv -ErrorAction SilentlyContinue | Select-Object -First 1; if ($m) { $port = (Get-NetTCPConnection -State Listen -OwningProcess $m.Id -ErrorAction SilentlyContinue | Select-Object -First 1).LocalPort }; if ($port) { break } }
  }
  $acilis = [int]((Get-Date) - $t).TotalSeconds; Start-Sleep 4; $sayfa = Join-Path $Klasor "$no.html"
  Write-Host "=== $no. $ad · $([math]::Round((Get-Item $yol).Length/1MB,1)) MB · açılış $acilis sn · başlık '$baslik' · port $port"; Ekran "$no"
  if (-not $port) { Write-Host 'HATA  Desktop raporu açmadı'; $hata++; Yazilar } else {
    $s = Measure-Command { & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $paket 'measure-sieve.ps1') -Server "localhost:$port" -Database 'x' -NoOpen -OutFile $sayfa 2>&1 | Out-String | Write-Host }
    if (Test-Path $sayfa) { Write-Host "betik $([math]::Round($s.TotalSeconds,1)) sn · sayfa $([int]((Get-Item $sayfa).Length/1KB)) KB"; & node (Join-Path $kok 'desktop-dugmesi\test\karsilastir.mjs') $sayfa $yol; if ($LASTEXITCODE) { $hata++ }; & node (Join-Path $kok 'desktop-dugmesi\test\adimlar.mjs') $port $yol; if ($LASTEXITCODE) { $hata++ }; & node (Join-Path $kok 'desktop-dugmesi\test\sil-plan.mjs') $sayfa "$Klasor\$no-sil.json"; & powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $kok 'desktop-dugmesi\test\agir-sil.ps1') -Port $port -Istek "$Klasor\$no-sil.json"; if ($LASTEXITCODE) { $hata++ } } else { Write-Host 'HATA  sayfa üretilmedi'; $hata++ }
  }
  Get-Process PBIDesktop, msmdsrv -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep 3; Remove-Item $yol -Force -ErrorAction SilentlyContinue
}
if ($hata) { Write-Host "$hata raporda sorun var"; exit 1 } else { Write-Host 'Bütün raporlar geçti.' }
