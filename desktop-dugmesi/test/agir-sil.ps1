# Açık ağır raporda silmeyi dener: önce bilerek yanlış bir silme (kesinleşmemeli, model ve veri aynı kalmalı), sonra bütün adaylar.
param([string]$Port, [string]$Istek)
$ErrorActionPreference = 'Stop'; $hata = 0; $File = ''; function K([string]$ad, [bool]$ok, $ek) { if ($ok) { Write-Host "  ok  $ad" } else { Write-Host "HATA  $ad ($ek)"; $script:hata++ } }
$betik = Join-Path (Split-Path -Parent (Split-Path -Parent $MyInvocation.MyCommand.Path)) 'measure-sieve.ps1'; $ast = [System.Management.Automation.Language.Parser]::ParseFile($betik, [ref]$null, [ref]$null)
$NoOpen = $true; $tr = $true; $tom = $null; $wait = $null; $Server = "localhost:$Port"; $Database = 'x'; $utf8 = New-Object System.Text.UTF8Encoding($false); $here = Join-Path $env:TEMP 'agir-sil'; $name = 'agir'; $undo = New-Object System.Collections.ArrayList
foreach ($f in $ast.FindAll({ param($n) $n -is [System.Management.Automation.Language.FunctionDefinitionAst] }, $false)) { . ([scriptblock]::Create($f.Extent.Text)) }
$proc = Get-Process PBIDesktop | Select-Object -First 1; $q = [System.IO.File]::ReadAllText($Istek, $utf8) | ConvertFrom-Json
function Tanim { $script:bim = Use-Model $proc { param($db) $script:dbAd = $db.Name; Get-Bim $db }; Get-Definition $bim }
function Satirlar { $c = Open-Adomd ''; try { $c.Database | Out-Null; $r = Read-Query $c 'EVALUATE SELECTCOLUMNS(INFO.STORAGETABLES(), "a", [Name], "b", [RowsCount]) ORDER BY [a]'; if ($r.hata) { "okunamadı: $($r.hata)" } else { ($r.satir | ForEach-Object { $_ -join '=' }) -join ';' } } finally { $c.Close() } }
function Ozet($r) { "sorgu $($r.n), aynı $($r.gecen), kendiliğinden değişen $($r.oynak), önceden çalışmayan $($r.calismayan), süzgeçsiz kalan $($r.suzgecsiz), süzgeci eksik $($r.eksik), süre yetmeyen $($r.atlanan), fark $(@($r.farkli).Count)" }
try {
  $ilk = Tanim; $s0 = Satirlar
  if ($q.ters) { $r = Remove-Tried $q.ters; Write-Host "  ters deneme ($($q.ters.ogeler[0].tablo)[$($q.ters.ogeler[0].ad)]): $(Ozet $r) · $(@($r.farkli)[0].neden)"; K 'Kullanılan sütunun silinmesi kesinleşmedi' (-not $r.kesin -and @($r.farkli).Count -gt 0) $r.kesin; K 'Vazgeçince tanım ve satır sayıları aynı' ((Tanim) -ceq $ilk -and (Satirlar) -ceq $s0) '' }
  # Her görselin süzgeçli sorgusu motorda tek tek: çalışmayanın nedeni yazılır
  $c = Open-Adomd ''; try { $suz = @($q.asil.kontrol | Where-Object { $_.duz }); $bozuk = 0; $fark = 0; foreach ($k in $suz) { $a = Read-Query $c ([string]$k.dax); $b = Read-Query $c ([string]$k.duz); if ($a.hata -and -not $b.hata) { $bozuk++; if ($bozuk -le 6) { Write-Host "    süzgeçli sorgu çalışmadı, $($k.label): $($a.hata)"; Write-Host "      $($k.dax)" } } elseif (-not $a.hata -and -not $b.hata -and (Compare-Rows $b $a)) { $fark++ } }; if ($suz.Count) { Write-Host "  süzgeçli $($suz.Count) sorgunun $bozuk tanesi çalışmadı, $fark tanesinde sonuç süzgeçsizden farklı" } } finally { $c.Close() }
  if (@($q.asil.ogeler).Count) {
    [void](Tanim); $sw = [System.Diagnostics.Stopwatch]::StartNew(); $r = Remove-Tried $q.asil; Write-Host "  $(@($q.asil.ogeler).Count) öğe, $([math]::Round($sw.Elapsed.TotalSeconds, 1)) sn: $(Ozet $r)"; @($r.farkli) | Select-Object -First 8 | ForEach-Object { Write-Host "    $($_.ad): $($_.neden)" }
    K 'Adayların silinmesi hiçbir sayıyı değiştirmedi' $r.kesin 'kesinleşmedi'
    K 'Sorguların çoğu süreye sığdı' ($r.atlanan -le $r.n) "$($r.atlanan) sorguya süre yetmedi"
  }
} catch { Write-Host "HATA  $(Get-Message $_)"; Write-Host $_.ScriptStackTrace; $hata++ }
if ($hata) { exit 1 }
