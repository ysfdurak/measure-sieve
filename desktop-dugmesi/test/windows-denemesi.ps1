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
# Desktop'ın kendi son dosyalar listesi: rapor Desktop'ın içinden açılınca yolun bulunduğu tek yer (31 Aralık 2026, gerçek bilgisayarda görüldü)
$z = "$env:LOCALAPPDATA\Microsoft\Power BI Desktop\User.zip"
$ast = [System.Management.Automation.Language.Parser]::ParseFile($ps1, [ref]$null, [ref]$null)
. ([scriptblock]::Create(($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] -and $n.Name -eq 'Read-History' }, $false))[0].Extent.Text))
$gecmis = @(); if (Test-Path $z) { $gecmis = @(Read-History $z) }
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
function Pencere-Bul { foreach ($w in [System.Windows.Automation.AutomationElement]::RootElement.FindAll('Children', [System.Windows.Automation.Condition]::TrueCondition)) { if ($w.Current.Name -like 'Measure Sieve*') { $w } } }
$pencere = $null; for ($i = 0; $i -lt 25 -and -not $pencere; $i++) { Start-Sleep 2; $pencere = @(Pencere-Bul)[0] }
Kontrol 'Düğme kendi penceresini açtı' ([bool]$pencere) ''
for ($i = 0; $i -lt 20 -and -not (@(Pencere-Bul)[0].Current.Name -like '*Store Sales*'); $i++) { Start-Sleep 2 }
$sahip = if ($pencere) { (Get-Process -Id $pencere.Current.ProcessId).ProcessName }; Kontrol 'Pencere tarayıcı değil' ($sahip -eq 'powershell') $sahip
Kontrol 'Pencerenin adında rapor var' (@(Pencere-Bul)[0].Current.Name -like '*Store Sales*') (@(Pencere-Bul)[0].Current.Name)
Start-Sleep 2; Ekran '2-measure-sieve'
$gunluk = "$env:LOCALAPPDATA\MeasureSieve\son-acilis.txt"; $satir = if (Test-Path $gunluk) { [System.IO.File]::ReadAllText($gunluk) } else { '' }; Write-Host $satir
Kontrol 'Pencere öne geldi, rapor pencerede okundu' ($satir -match 'pencere onde' -and $satir -match 'pencerede') $satir
# Aynı rapor için ikinci basış yeni pencere açmaz
$ikinci = Start-Process powershell -PassThru -WindowStyle Hidden -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$ps1`"", '-Server', "localhost:$port", '-Database', 'model'
[void]$ikinci.WaitForExit(20000); Kontrol 'İkinci basış ikinci pencere açmadı' ($ikinci.HasExited -and @(Pencere-Bul).Count -eq 1) "$($ikinci.HasExited) $(@(Pencere-Bul).Count)"
$sp = $null; $w = @(Pencere-Bul)[0]; if ($w) { $sp = $w.Current.ProcessId; $w.GetCurrentPattern([System.Windows.Automation.WindowPattern]::Pattern).Close() }
for ($i = 0; $i -lt 10 -and $sp -and (Get-Process -Id $sp -ErrorAction SilentlyContinue); $i++) { Start-Sleep 1 }
Kontrol 'Pencere kapatılınca süreç de biter' ($sp -and -not (Get-Process -Id $sp -ErrorAction SilentlyContinue)) $sp
foreach ($w in @(Pencere-Bul)) { Stop-Process -Id $w.Current.ProcessId -Force }; Start-Sleep 2
# Öldürülen pencerenin tarayıcı süreçleri kalırsa yeni pencere farklı ayarla açılamaz
Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Where-Object { $_.CommandLine -match 'MeasureSieve' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }; Start-Sleep 3

# Silme, geri alma ve "model bu arada değişti": pencere uzaktan sürülür, sonuç açık modelden ayrıca okunur
$NoOpen = $true; $tr = $true; $tom = $null; $wait = $null; $Server = "localhost:$port"; $Database = 'model'; $utf8 = New-Object System.Text.UTF8Encoding($false)
foreach ($f in $ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $false)) { . ([scriptblock]::Create($f.Extent.Text)) }
$dp = Get-Process PBIDesktop | Select-Object -First 1
function Model { Get-Definition (Use-Model $dp { param($db) Get-Bim $db }) }
$ilk = Model; Write-Host "model tanımı $($ilk.Length) harf"; Kontrol 'İki okuma arasında tanım aynı kalıyor' ((Model) -ceq $ilk) ''
$env:MEASURE_SIEVE_DENEME_PORT = '9333'
$surec = Start-Process powershell -PassThru -WindowStyle Hidden -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$ps1`"", '-Server', $Server, '-Database', 'model'
Start-Sleep 1; $env:MEASURE_SIEVE_DENEME_PORT = $null; $sur = Join-Path $kok 'desktop-dugmesi\test\pencere.mjs'
& node $sur ac $Cikti; if ($LASTEXITCODE) { Ekran '3-baglanilamadi'; Get-CimInstance Win32_Process -Filter "Name='msedgewebview2.exe'" | Where-Object { $_.CommandLine -match 'MeasureSieve' -and $_.CommandLine -notmatch '--type=' } | ForEach-Object { Write-Host "    komut: $($_.CommandLine)" }; try { Write-Host (Invoke-WebRequest 'http://127.0.0.1:9333/json' -UseBasicParsing).Content } catch { Write-Host "    9333: $($_.Exception.Message)" }; if (Test-Path $gunluk) { Write-Host ([System.IO.File]::ReadAllText($gunluk)) } }; if ($LASTEXITCODE) { $hata++ }
& node $sur sina $Cikti; if ($LASTEXITCODE) { $hata++ }; Kontrol 'Sınama ve süre ölçümü modeli değiştirmedi' ((Model) -ceq $ilk) ''
& node $sur sil $Cikti; if ($LASTEXITCODE) { $hata++ }
$ara = Model; $giden = @((Get-Content (Join-Path $Cikti 'silinen.json') -Raw -Encoding UTF8 | ConvertFrom-Json).giden)
Kontrol 'Ölçüler açık modelden gerçekten silindi' ($ara.Length -lt $ilk.Length -and $giden.Count -gt 0) "$($ara.Length) $($giden.Count)"
Kontrol 'Silmeden önce yedek alındı' (@(Get-ChildItem "$env:LOCALAPPDATA\MeasureSieve\yedek" -Filter '*.bim').Count -ge 1) ''
Ekran '3-silindikten-sonra'
& node $sur geri $Cikti; if ($LASTEXITCODE) { $hata++ }
function Sirali([string]$t) { $a = [string[]]@($t -split "[\r\n]+" | ForEach-Object { $_.Trim().TrimEnd(',') }); [Array]::Sort($a, [StringComparer]::Ordinal); $a -join "`n" }
$son = Model; $ayni = (Sirali $son) -ceq (Sirali $ilk); Kontrol 'Geri alınca model tanımı ilk hâliyle aynı' $ayni 'fark var'
if (-not $ayni) { Compare-Object ((Sirali $ilk) -split "`n") ((Sirali $son) -split "`n") | Select-Object -First 30 | ForEach-Object { Write-Host "    $($_.SideIndicator) $($_.InputObject)" } }
# Sağlık bulgularını açık modelde düzeltme: model gerçekten değişmeli, geri alınca ilk hâline dönmeli
& node $sur duzelt $Cikti; if ($LASTEXITCODE) { $hata++ }
$duz = Model; $fark = @(Compare-Object ((Sirali $ilk) -split "`n") ((Sirali $duz) -split "`n")); Kontrol 'Düzeltme açık modelde göründü' ($fark.Count -gt 0) $fark.Count; $fark | Select-Object -First 12 | ForEach-Object { Write-Host "    $($_.SideIndicator) $($_.InputObject)" }
& node $sur duzeltgeri $Cikti; if ($LASTEXITCODE) { $hata++ }
$son2 = Model; $ayni2 = (Sirali $son2) -ceq (Sirali $ilk); Kontrol 'Düzeltme geri alınınca model tanımı ilk hâliyle aynı' $ayni2 'fark var'
if (-not $ayni2) { Compare-Object ((Sirali $ilk) -split "`n") ((Sirali $son2) -split "`n") | Select-Object -First 30 | ForEach-Object { Write-Host "    $($_.SideIndicator) $($_.InputObject)" } }
# Düzenle sekmesi: ad, toplu özellik ve (varsa) birleştirme. Açık modelde hiçbir ölçü bozulmamalı, geri alınca tanım ilk hâline dönmeli
function Bozuk { @(Use-Model $dp { param($db) (Get-Broken $db.Model).Keys }).Count }
$bozuk0 = Bozuk
& node $sur duzenle $Cikti; if ($LASTEXITCODE) { $hata++ }
$duz = Model; $fark = @(Compare-Object ((Sirali $ilk) -split "`n") ((Sirali $duz) -split "`n")); Kontrol 'Düzenleme açık modelde göründü, yeni bozulan ölçü yok' ($fark.Count -gt 0 -and (Bozuk) -eq $bozuk0) "$($fark.Count) $(Bozuk)/$bozuk0"; $fark | Select-Object -First 24 | ForEach-Object { Write-Host "    $($_.SideIndicator) $($_.InputObject)" }
& node $sur duzeltgeri $Cikti; if ($LASTEXITCODE) { $hata++ }
$son3 = Model; $ayni3 = (Sirali $son3) -ceq (Sirali $ilk); Kontrol 'Düzenleme geri alınınca model tanımı ilk hâliyle aynı' $ayni3 'fark var'
if (-not $ayni3) { Compare-Object ((Sirali $ilk) -split "`n") ((Sirali $son3) -split "`n") | Select-Object -First 30 | ForEach-Object { Write-Host "    $($_.SideIndicator) $($_.InputObject)" } }
# Store Sales'te düzeltilecek formül ve biçim yok: iki tür doğrudan işlevle, açık modelde denenir. Motorun kabul etmediği formül modelde kalmamalı
$proc = $dp; $here = "$env:LOCALAPPDATA\MeasureSieve"; $name = 'deneme'; $undo = New-Object System.Collections.ArrayList; $bim = Use-Model $dp { param($db) Get-Bim $db }
$olcu = Use-Model $dp { param($db) foreach ($t in $db.Model.Tables) { foreach ($m in $t.Measures) { if (-not $m.ErrorMessage) { return [pscustomobject]@{ tablo = $t.Name; ad = $m.Name; ifade = [string]$m.Expression } } } } }; $olcu = @($olcu)[0]
$is = [pscustomobject]@{ tur = 'formul'; tablo = $olcu.tablo; ad = $olcu.ad; eski = $olcu.ifade; yeni = 'DIVIDE(1, 2)' }
Update-Model @($is); $v = Use-Model $dp { param($db) [string]$db.Model.Tables.Find($olcu.tablo).Measures.Find($olcu.ad).Expression }; Kontrol 'Formül açık modelde değişti' ($v -eq 'DIVIDE(1, 2)') $v
[void](Restore-Measures); Kontrol 'Formül geri alındı' ((Sirali (Model)) -ceq (Sirali $ilk)) 'fark var'
$bim = Use-Model $dp { param($db) Get-Bim $db }; $is.yeni = 'DIVIDE([Boyle Bir Olcu Yok], 2)'; $neden = ''; try { Update-Model @($is) } catch { $neden = Get-Message $_ }
Kontrol 'Power BI''ın kabul etmediği formül uygulanmadı, nedeni yazdı' ($neden -match [regex]::Escape($olcu.ad) -and (Sirali (Model)) -ceq (Sirali $ilk)) $neden
$bim = Use-Model $dp { param($db) Get-Bim $db }; $is.eski = 'baska bir formul'; $neden = ''; try { Update-Model @($is) } catch { $neden = Get-Message $_ }; Kontrol 'Formül bu arada değişmişse dokunulmadı' ($neden -match 'DEGISTI') $neden
# Önce gizle sonra sil: ölçü, sütun ve tablo gizlenir, tarihi modelin notunda durur; kaldırınca da geri alınca da eski görünürlük döner
$bim = Use-Model $dp { param($db) Get-Bim $db }; $ek = @(Use-Model $dp { param($db) $t = $db.Model.Tables | Where-Object { $_.Columns.Count -gt 2 } | Select-Object -First 1; $k = @($t.Columns | Where-Object { [string]$_.Type -ne 'RowNumber' })[0]; [pscustomobject]@{ tablo = $t.Name; sutun = $k.Name } })[-1]
function Et([string]$tur, [string]$oge, [string]$tb, [string]$ad) { [pscustomobject]@{ tur = $tur; oge = $oge; tablo = $tb; ad = $ad; yeni = '2027-01-02' } }
function Hal { Use-Model $dp { param($db) foreach ($o in $db.Model.Tables.Find($olcu.tablo).Measures.Find($olcu.ad), $db.Model.Tables.Find($ek.tablo).Columns.Find($ek.sutun), $db.Model.Tables.Find($ek.tablo)) { $g = Get-Tag $o; "$($g.gizli)/$($g.not)" } } }
$h0 = (Hal) -join ' '; $uc = @((Et 'etiket' 'olcu' $olcu.tablo $olcu.ad), (Et 'etiket' 'sutun' $ek.tablo $ek.sutun), (Et 'etiket' 'tablo' $ek.tablo $ek.tablo)); Update-Model $uc; $h1 = (Hal) -join ' '
Kontrol 'Ölçü, sütun ve tablo gizlendi, tarih modele yazıldı' (@([regex]::Matches($h1, 'True/2027-01-02\|[01]')).Count -eq 3) "$h0 → $h1"
$bim = Use-Model $dp { param($db) Get-Bim $db }; Update-Model @($uc | ForEach-Object { Et 'etiketsil' $_.oge $_.tablo $_.ad }); Kontrol 'Etiket kaldırılınca model ilk hâliyle aynı' ((Sirali (Model)) -ceq (Sirali $ilk)) ((Hal) -join ' ')
[void](Restore-Measures); Kontrol 'Geri alınca etiket döndü' (((Hal) -join ' ') -ceq $h1) ((Hal) -join ' '); [void](Restore-Measures); Kontrol 'İlk etiketleme de geri alındı' ((Sirali (Model)) -ceq (Sirali $ilk)) ((Hal) -join ' ')
# Birleştirme ve ad değiştirme: üç deneme ölçüsü eklenir, iş bitince silinir
$tip = $null; $ekle = { param($db) $script:tip = $tom.types | Where-Object { $_.Name -eq 'Measure' -and $_.Namespace -like '*Tabular' } | Select-Object -First 1; foreach ($c in @(@('Kopya A', '1 + 1'), @('Kopya B', '1 + 1'), @('Kullanan', '[Kopya B] * 2'))) { $y = [Activator]::CreateInstance($tip); $y.Name = $c[0]; $y.Expression = $c[1]; $db.Model.Tables[0].Measures.Add($y) }; [void]$db.Model.SaveChanges(); $db.Model.Tables[0].Name }
$tn = @(Use-Model $dp $ekle)[-1]; $ucolcu = Model
function Is([string]$tur, [string]$ad, [string]$eski, [string]$yeni) { [pscustomobject]@{ tur = $tur; tablo = $tn; ad = $ad; eski = $eski; yeni = $yeni } }
$bim = Use-Model $dp { param($db) Get-Bim $db }; $neden = ''; try { Update-Model @((Is 'formul' 'Kullanan' '[Kopya B] * 2' '[Kopya A] * 2'), (Is 'sil' 'Kopya B' 'Kopya B' 'Kopya A')) } catch { $neden = Get-Message $_ }
$d = Use-Model $dp { param($db) $o = $db.Model.Tables.Find($tn).Measures; "$([string]$o.Find('Kullanan').Expression)|$([bool]$o.Find('Kopya B'))|$($o.Find('Kullanan').ErrorMessage)" }; Kontrol 'Birleştirme: kopya silindi, kullanan ölçü kalana bağlandı' ($d -eq '[Kopya A] * 2|False|') "$d $neden"
[void](Restore-Measures); Kontrol 'Birleştirme geri alındı' ((Sirali (Model)) -ceq (Sirali $ucolcu)) 'fark var'
$bim = Use-Model $dp { param($db) Get-Bim $db }; $neden = ''; try { Update-Model @((Is 'sil' 'Kopya B' 'Kopya B' '')) } catch { $neden = Get-Message $_ }
Kontrol 'Başka ölçüyü bozan silme uygulanmadı, bozulan yazdı' ($neden -match 'Kullanan' -and (Sirali (Model)) -ceq (Sirali $ucolcu)) $neden
$bim = Use-Model $dp { param($db) Get-Bim $db }; $neden = ''; try { Update-Model @((Is 'formul' 'Kullanan' '[Kopya B] * 2' '[Yeni ]]Ad] * 2'), (Is 'ad' 'Kopya B' 'Kopya B' 'Yeni ]Ad')) } catch { $neden = Get-Message $_ }
$d = Use-Model $dp { param($db) $o = $db.Model.Tables.Find($tn).Measures; "$([string]$o.Find('Kullanan').Expression)|$([bool]$o.Find('Yeni ]Ad'))|$($o.Find('Kullanan').ErrorMessage)" }; Kontrol 'Ad değişti, kullanan formül çalışıyor' ($d -eq '[Yeni ]]Ad] * 2|True|') "$d $neden"
[void](Restore-Measures); Kontrol 'Ad değişikliği geri alındı' ((Sirali (Model)) -ceq (Sirali $ucolcu)) 'fark var'
Use-Model $dp { param($db) foreach ($a in 'Kopya A', 'Kopya B', 'Kullanan') { [void]$db.Model.Tables.Find($tn).Measures.Remove($a) }; [void]$db.Model.SaveChanges() }
Use-Model $dp { param($db) $yeni = [Activator]::CreateInstance(($tom.types | Where-Object { $_.Name -eq 'Measure' -and $_.Namespace -like '*Tabular' } | Select-Object -First 1)); $yeni.Name = 'Deneme Olcusu'; $yeni.Expression = '1'; $db.Model.Tables[0].Measures.Add($yeni); [void]$db.Model.SaveChanges() }
& node $sur degisti $Cikti; if ($LASTEXITCODE) { $hata++ }
# Silmeyi önce deneme: sayı ya da sorgu bozulursa işlem geri alınır, veri de eksiksiz kalır
$bim = Use-Model $dp { param($db) Get-Bim $db }; $once = Model; $script:dbAd = ''
$hedefT = Use-Model $dp { param($db) ($db.Model.Relationships | Select-Object -First 1).ToTable.Name }; $hedefT = @($hedefT)[-1]
function Say-Satir([string]$dax) { $script:dbAd = @(Use-Model $dp { param($db) $db.Name })[-1]; $c = Open-Adomd ''; try { $r = Read-Query $c $dax; if ($r.hata) { "hata: $($r.hata)" } else { ($r.satir | ForEach-Object { $_ -join '|' }) -join ';' } } finally { $c.Close() } }
$dolu = Say-Satir "EVALUATE ROW(""n"", COUNTROWS('$hedefT'))"
$istek = [pscustomobject]@{ ogeler = @([pscustomobject]@{ tur = 'tablo'; tablo = $hedefT; ad = $hedefT }); sorgular = @(); kontrol = @([pscustomobject]@{ id = 'a'; label = 'deneme sorgusu'; dax = "EVALUATE ROW(""n"", COUNTROWS('$hedefT'))" }) }
$r = Remove-Tried $istek; Write-Host "    $hedefT ($dolu satır): $($r.farkli | ForEach-Object { "$($_.ad): $($_.neden)" } | Select-Object -First 3)"
Kontrol 'Sayıyı bozan silme kesinleşmedi, nedeni yazdı' (-not $r.kesin -and @($r.farkli).Count -gt 0) $r.kesin
Kontrol 'Vazgeçilen silmeden sonra model ve veri aynı' ((Sirali (Model)) -ceq (Sirali $once) -and (Say-Satir "EVALUATE ROW(""n"", COUNTROWS('$hedefT'))") -eq $dolu) "$dolu"
& node $sur silveri $Cikti; if ($LASTEXITCODE) { $hata++ }
$sv = Get-Content (Join-Path $Cikti 'silveri.json') -Raw -Encoding UTF8 | ConvertFrom-Json; $m = (Use-Model $dp { param($db) Get-Bim $db }) | ConvertFrom-Json
$kalan = @($sv.items | Where-Object { $w = $_; $t = $m.model.tables | Where-Object { $_.name -eq $w.tablo }; if ($w.tur -eq 'tablo') { $t } elseif ($w.tur -eq 'sutun') { $t.columns | Where-Object { $_.name -eq $w.ad } } else { $t.measures | Where-Object { $_.name -eq $w.ad } } })
Kontrol "Açık modelden $(@($sv.items).Count) öğe gerçekten silindi" ($kalan.Count -eq 0 -and @($sv.items).Count -gt 0) $kalan.Count
foreach ($w in @($sv.queries)) { $p = ($m.model.tables | Where-Object { $_.name -eq $w.tablo }).partitions | Select-Object -First 1; Kontrol "$($w.tablo): sorguya sütun çıkarma adımı yazıldı, veri duruyor" ((@($p.source.expression) -join "`n") -match 'Table\.RemoveColumns' -and (Say-Satir "EVALUATE ROW(""n"", COUNTROWS('$($w.tablo)'))") -match '^\d+$') '' }
Kontrol 'Silmeden önce rapor dosyasının kopyası alındı, aslıyla aynı' ($sv.yedek -and (Get-FileHash -LiteralPath $sv.yedek).Hash -eq (Get-FileHash -LiteralPath $Rapor).Hash) $sv.yedek
Kontrol 'Silmeden sonra yeni bozulan ölçü yok' ((Bozuk) -le $bozuk0) "$(Bozuk)/$bozuk0"
Stop-Process -Id $surec.Id -Force -ErrorAction SilentlyContinue; Start-Sleep 2
Get-Process msedge, PBIDesktop -ErrorAction SilentlyContinue | Stop-Process -Force -ErrorAction SilentlyContinue
& powershell -NoProfile -ExecutionPolicy Bypass -File (Join-Path $paket 'kur.ps1') -Kaldir
Kontrol 'Kaldırma düğmeyi ve dosyaları sildi' (-not (Test-Path $json) -and -not (Test-Path $ps1)) ''
if ($hata) { Write-Host "$hata hata"; exit 1 } else { Write-Host 'Hepsi geçti.' }
