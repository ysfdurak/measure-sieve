# Görselde kullanılan ölçünün adı değişen kopya gerçek Power BI Desktop'ta açılır: görsellerde "alan bulunamadı" uyarısı çıkmamalı.
# Aynı sınama, raporu eski adla bırakılan kırık kopyada uyarıyı görmeli; görmezse sınamanın kendisi işe yaramıyordur.
param([string]$Klasor = 'C:\ad', [string]$Depo = 'FowmyM/pbip-pull-request-demo', [string]$Surum = 'eb74a4a80d4c1eb1c64fedcdcdc63d08e47ae3e1')
$ErrorActionPreference = 'Continue'; $hata = 0; $test = Split-Path -Parent $MyInvocation.MyCommand.Path; [void](New-Item -ItemType Directory -Force $Klasor)
function K([string]$ad, [bool]$ok, $ek) { if ($ok) { Write-Host "  ok  $ad" } else { Write-Host "HATA  $ad ($ek)"; $script:hata++ } }
foreach ($k in 'HKLM:\SOFTWARE\Microsoft\Microsoft Power BI Desktop', 'HKLM:\SOFTWARE\Policies\Microsoft\Microsoft Power BI Desktop', 'HKCU:\SOFTWARE\Microsoft\Microsoft Power BI Desktop') { [void](New-Item -Force $k); Set-ItemProperty $k ShowLeadGenDialog 0 -Type DWord }
Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes, System.Windows.Forms, System.Drawing; $A = [System.Windows.Automation.AutomationElement]; $HER = [System.Windows.Automation.Condition]::TrueCondition
& git clone -q --filter=blob:none "https://github.com/$Depo" "$Klasor\asil" 2>&1 | Out-Null; & git -C "$Klasor\asil" checkout -q $Surum 2>&1 | Out-Null
& node (Join-Path $test 'ad-kopya.mjs') "$Klasor\asil" "$Klasor\yeni" "$Klasor\kirik"; if ($LASTEXITCODE) { exit 1 }
# Adı verilen düğmelere basar; kalıbı olmayan düğmede odak verip Enter'a basar. Dönüş: kaç düğmeye basıldı
function Bas([int]$surec, [string]$ad) {
  $n = 0
  foreach ($w in $A::RootElement.FindAll('Children', (New-Object System.Windows.Automation.PropertyCondition($A::ProcessIdProperty, $surec)))) { foreach ($x in $w.FindAll('Descendants', (New-Object System.Windows.Automation.PropertyCondition($A::NameProperty, $ad)))) {
    if ($x.Current.ControlType.ProgrammaticName -eq 'ControlType.Text') { continue }; $o = $null
    try { if ($x.TryGetCurrentPattern([System.Windows.Automation.InvokePattern]::Pattern, [ref]$o)) { $o.Invoke() } elseif ($x.TryGetCurrentPattern([System.Windows.Automation.SelectionItemPattern]::Pattern, [ref]$o)) { $o.Select() } else { $x.SetFocus(); [System.Windows.Forms.SendKeys]::SendWait('{ENTER}') }; $n++; Start-Sleep 2 } catch { Write-Host "    $ad ($($x.Current.ControlType.ProgrammaticName)): $($_.Exception.Message)" } } }
  return $n
}
function Ac-Bak([string]$ad) {
  Get-Process PBIDesktop, msmdsrv -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue; Start-Sleep 5
  $p = (Get-ChildItem "$Klasor\$ad" -Recurse -Filter '*.pbip' | Select-Object -First 1).FullName; Start-Process "$env:ProgramFiles\Microsoft Power BI Desktop\bin\PBIDesktop.exe" -ArgumentList "`"$p`""
  $kok = [System.IO.Path]::GetFileNameWithoutExtension($p); $yazi = @(); $yenilendi = 0
  for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep 5; $pr = Get-Process PBIDesktop -ErrorAction SilentlyContinue | Select-Object -First 1; if (-not $pr) { continue }
    $yazi = @(); foreach ($w in $A::RootElement.FindAll('Children', (New-Object System.Windows.Automation.PropertyCondition($A::ProcessIdProperty, $pr.Id)))) { foreach ($x in $w.FindAll('Descendants', $HER)) {
      $t = [string]$x.Current.Name; if ($t -eq 'Enter your email address') { $o = $null; if ($x.TryGetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern, [ref]$o)) { $o.Close() } }; if ($t) { $yazi += $t } } }
    # Rapor açılınca veri yüklenir; görsel ancak o zaman çizilir ya da uyarı verir
    if ($pr.MainWindowTitle -like "*$kok*" -and $i -ge 9 -and -not $yenilendi) { [void](Bas $pr.Id 'Report view'); Start-Sleep 3; $n = Bas $pr.Id 'Refresh now'; if (-not $n) { $n = Bas $pr.Id 'Refresh' }; if ($n) { $yenilendi = $i; Write-Host "    veri yenileniyor ($n düğme)" } }
    if ($yenilendi -and $i -eq $yenilendi + 6) { [void](Bas $pr.Id 'Report view') }
    if ($yenilendi -and $i -ge $yenilendi + 10) { break }
  }
  $s = [System.Windows.Forms.SystemInformation]::VirtualScreen; $b = New-Object System.Drawing.Bitmap $s.Width, $s.Height; [System.Drawing.Graphics]::FromImage($b).CopyFromScreen($s.Location, [System.Drawing.Point]::Empty, $s.Size); $b.Save("$Klasor\$ad.png")
  $uy = @($yazi | Where-Object { $_ -match "wrong with one or more fields|Fix this|can't be found|Can't display|couldn't (?:open|load)|Unable to open|could not be" } | Select-Object -Unique)
  Write-Host "--- $ad · '$((Get-Process PBIDesktop -ErrorAction SilentlyContinue | Select-Object -First 1).MainWindowTitle)' · $($yazi.Count) yazı · uyarı $($uy.Count)"; $uy | Select-Object -First 6 | ForEach-Object { Write-Host "    $($_.Substring(0, [Math]::Min(160, $_.Length)))" }
  if (-not $uy.Count) { $yazi | Where-Object { $_.Length -gt 3 } | Select-Object -Unique -Last 120 | ForEach-Object { Write-Host "      · $($_.Substring(0, [Math]::Min(90, $_.Length)))" } }
  return $uy.Count
}
$a0 = @(Ac-Bak 'asil')[-1]; $a1 = @(Ac-Bak 'yeni')[-1]; $a2 = @(Ac-Bak 'kirik')[-1]
K 'Kırık kopyada Power BI uyarıyor (sınama görebiliyor)' ($a2 -gt $a0) "$a0 / $a2"; K 'Adı değişen kopyada yeni uyarı yok' ($a1 -le $a0) "$a0 / $a1"
Get-Process PBIDesktop, msmdsrv -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
if ($hata) { exit 1 }
