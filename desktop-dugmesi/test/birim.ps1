# measure-sieve.ps1 içindeki işlevler tek tek: pencere başlığı eşleşmesi, PBIX ve PBIP okuma. Windows PowerShell 5.1 ve PowerShell 7'de koşar.
param([string]$Pbix, [string]$Pbip, [string]$Cikti)
$ErrorActionPreference = 'Stop'; $hata = 0
$betik = Join-Path (Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)) 'measure-sieve.ps1'
$ast = [System.Management.Automation.Language.Parser]::ParseFile($betik, [ref]$null, [ref]$null)
$utf8 = New-Object System.Text.UTF8Encoding($false); $tr = $true; $NoOpen = $true
foreach ($f in $ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $false)) { . ([scriptblock]::Create($f.Extent.Text)) }
. ([scriptblock]::Create(($ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.AssignmentStatementAst] -and $n.Left.Extent.Text -eq '$SKIP' }, $true))[0].Extent.Text))
function K([string]$ad, [bool]$ok) { if ($ok) { Write-Host "  ok  $ad" } else { Write-Host "HATA  $ad"; $script:hata++ } }
$s = [string][char]0x15F; $i = [string][char]0x131   # ş, ı
foreach ($x in @(@("C:/r/Sat$i$s.pbix", "Sat$i$s", $true), @("C:/r/Sat$i$s.pbix", "Sat$i$s - Power BI Desktop", $true), @('C:/r/Sales.pbix', '*Sales', $true), @('C:/r/Sales.pbix', 'Sales 2026', $false), @('C:/r/Sales.pbix', 'Untitled - Power BI Desktop', $false), @('C:/r/Sales.pbix', '', $false), @('C:/r/a [1].pbip', 'a [1]', $true))) { K "Başlık '$($x[1])' ↔ $($x[0])" ((Test-Title $x[0] $x[1]) -eq $x[2]) }
K 'JSON kaçışı' ((Json ('a"b\c</script>' + $s) | ConvertFrom-Json) -eq ('a"b\c</script>' + $s) -and (Json '<') -notmatch '<')
# Desktop'ın son dosyalar listesi: gerçek dosyanın biçimiyle (31 Aralık 2026, Desktop 2.161)
Add-Type -AssemblyName System.IO.Compression
$zy = Join-Path $Cikti 'User-deneme.zip'; $yol = "C:\r\Sat$i$s & x.pbip"
$ham = '[' + (@{ filePath = $yol; pinned = $false } | ConvertTo-Json -Compress) + ',{"filePath":"\\\\srv\\a b\\k.pbix"}]'
$xml = '<?xml version="1.0" encoding="utf-8"?><UISettingsConfig><Entries><Entry Type="Baska" Value="s{&quot;filePath&quot;:&quot;C:\\no.pbix&quot;}" /><Entry Type="FileHistory" Value="s' + [System.Security.SecurityElement]::Escape($ham) + '" /></Entries></UISettingsConfig>'
$zf = New-Object System.IO.FileStream($zy, 'Create'); $za = New-Object System.IO.Compression.ZipArchive($zf, 'Create'); $zw = New-Object System.IO.StreamWriter($za.CreateEntry('UserInterface/Settings.xml').Open(), $utf8); $zw.Write($xml); $zw.Dispose(); $za.Dispose(); $zf.Dispose()
K "Desktop'ın son dosyalar listesi okundu" ((@(Read-History $zy) -join '|') -eq "$yol|\\srv\a b\k.pbix")
# Ekip ayarları: yoksa oluşturur, arada değişmişse yazmaz
$adir = Join-Path $Cikti "ayar-$s"; if (Test-Path -LiteralPath $adir) { Remove-Item -LiteralPath $adir -Recurse -Force }; New-Item -ItemType Directory -Force $adir | Out-Null
$File = Join-Path $adir 'Rapor.pbix'; $ap = Join-Path $adir 'measure-sieve.json'; $m1 = '{"accepted":[{"item":"' + $s + '"}]}'
K 'Ayar dosyası yokken boş okunur' ($null -eq (Read-Settings) -and (JsonOrNull (Read-Settings)) -eq 'null')
$y = (Invoke-Request (@{ is = 'ayar'; metin = $m1; onceki = $null } | ConvertTo-Json -Compress)) | ConvertFrom-Json
K 'Ayar dosyası oluşturuldu, Türkçe harf korundu' (-not $y.kod -and $y.metin -ceq $m1 -and [System.IO.File]::ReadAllText($ap, $utf8) -ceq $m1)
$y = (Invoke-Request (@{ is = 'ayar'; metin = '{}'; onceki = '{"eski":1}' } | ConvertTo-Json -Compress)) | ConvertFrom-Json
K 'Arada değişen ayar dosyasının üzerine yazılmadı' ($y.kod -eq 'degisti' -and $y.metin -ceq $m1 -and [System.IO.File]::ReadAllText($ap, $utf8) -ceq $m1)
$y = (Invoke-Request (@{ is = 'ayar'; metin = '{}'; onceki = $m1 } | ConvertTo-Json -Compress)) | ConvertFrom-Json
K 'Aynı sürüm okunmuşsa yazıldı' (-not $y.kod -and [System.IO.File]::ReadAllText($ap, $utf8) -ceq '{}')
[System.IO.File]::WriteAllText($ap, '{"bpaFiles":["Kurallar.json","..\\gizli.json","yok.json"]}', $utf8); [System.IO.File]::WriteAllText((Join-Path $adir 'Kurallar.json'), '[{"ID":"Ş"}]', $utf8); [System.IO.File]::WriteAllText((Join-Path (Split-Path -Parent $adir) 'gizli.json'), '[]', $utf8)
$kf = @((Get-RuleFiles) | ConvertFrom-Json | ForEach-Object { $_ }); K 'Hazır kural dosyası raporun klasöründen okunur, üst klasöre çıkılmaz' ($kf.Count -eq 1 -and $kf[0].ad -eq 'Kurallar.json' -and $kf[0].metin -ceq '[{"ID":"Ş"}]')
$File = $null; K 'Raporun dosyası bilinmiyorsa yazılmaz' (((Invoke-Request '{"is":"ayar","metin":"{}","onceki":null}') | ConvertFrom-Json).kod -eq 'dosyaYok')
# Aynı modele bağlı öteki raporlar: yan klasördeki ve alt klasördeki bulunur; başka modele bağlı olan (yedek kopya) alınmaz
$yd = Join-Path $Cikti "yan-$s"; if (Test-Path -LiteralPath $yd) { Remove-Item -LiteralPath $yd -Recurse -Force }
foreach ($x in @(@('A.Report', '../M.SemanticModel'), @('B.Report', '../M.SemanticModel'), @("alt/B.Report", '../../M.SemanticModel'), @('yedek/A.Report', '../M.SemanticModel'), @('C.Report', '../N.SemanticModel'))) { $p = Join-Path $yd $x[0]; New-Item -ItemType Directory -Force $p | Out-Null; [System.IO.File]::WriteAllText((Join-Path $p 'definition.pbir'), '{"datasetReference":{"byPath":{"path":"' + $x[1] + '"}}}', $utf8); [System.IO.File]::WriteAllText((Join-Path $p 'report.json'), '{}', $utf8) }
New-Item -ItemType Directory -Force (Join-Path $yd 'M.SemanticModel') | Out-Null; [System.IO.File]::WriteAllText((Join-Path $yd 'A.pbip'), '{"artifacts":[{"report":{"path":"A.Report"}}]}', $utf8)
$yan = @(); $yanEksik = $false; $l = New-Object System.Collections.ArrayList; [void](Read-Pbip $l (Join-Path $yd 'A.pbip'))
K "Aynı modelin öteki raporları bulundu: $($yan -join ', ')" ($yan.Count -eq 2 -and $yan -contains 'B' -and $yan -contains 'B (2)' -and -not $yanEksik -and @($l | Where-Object { $_ -match '"path":"B \(2\)\.Report/report\.json"' }).Count -eq 1)
$File = Join-Path $yd 'A.pbip'; $kp = Backup-File; K "PBIP yedeği rapor ve modeli birlikte alır" ((Test-Path -LiteralPath (Join-Path $kp 'A.Report/report.json')) -and (Test-Path -LiteralPath (Join-Path $kp 'M.SemanticModel')) -and (Test-Path -LiteralPath (Join-Path $kp 'A.pbip'))); $File = $null
function Yaz($list, [string]$ad) { $p = Join-Path $Cikti $ad; [System.IO.File]::WriteAllText($p, '{"name":"' + $ad + '","entries":[' + ($list -join ',') + ']}', $utf8) }
if ($Pbix) {   # dosya Desktop'ta açıkken de okunur: başka bir tutamaç açıkken dene
  $tut = New-Object System.IO.FileStream($Pbix, 'Open', 'Read', ([System.IO.FileShare]'ReadWrite'))
  try { $l = New-Object System.Collections.ArrayList; Read-Pbix $l $Pbix; K 'PBIX: sayfalar okundu, veri bölümü alınmadı' ($l.Count -gt 1 -and -not ($l | Where-Object { $_ -match '"path":"(?:[^"]*/)?DataModel"' })) } finally { $tut.Dispose() }
}
if ($Pbip) {
  $l = New-Object System.Collections.ArrayList; $yer = Read-Pbip $l $Pbip; K "PBIP: rapor okundu, model yeri $yer" ($l.Count -gt 0 -and $yer -match '/model\.bim$')
  $bim = Get-ChildItem -LiteralPath (Split-Path -Parent $Pbip) -Recurse -Filter 'model.bim' | Select-Object -First 1
  if ($bim) { Add-Entry $l $yer ([System.IO.File]::ReadAllBytes($bim.FullName)); Yaz $l 'pbip.json' }
}
if ($hata) { exit 1 }
