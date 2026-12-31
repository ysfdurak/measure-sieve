# Pencerenin kitaplığını (Microsoft WebView2) pakete koyar. Yalnız paket hazırlanırken çalışır; kullanıcının bilgisayarında hiçbir şey indirilmez.
param([string]$Hedef, [string]$Surum = '1.0.2903.40')
$ErrorActionPreference = 'Stop'; $gecici = Join-Path ([System.IO.Path]::GetTempPath()) "wv2-$Surum"
[void](New-Item -ItemType Directory -Force $gecici)
Invoke-WebRequest "https://api.nuget.org/v3-flatcontainer/microsoft.web.webview2/$Surum/microsoft.web.webview2.$Surum.nupkg" -OutFile "$gecici\p.zip" -UseBasicParsing
Write-Host "SHA256 $((Get-FileHash "$gecici\p.zip").Hash)"
Expand-Archive "$gecici\p.zip" "$gecici\p" -Force
$k = Join-Path $Hedef 'webview2'; [void](New-Item -ItemType Directory -Force $k)
foreach ($f in 'Core', 'WinForms') { Copy-Item "$gecici\p\lib\net462\Microsoft.Web.WebView2.$f.dll" $k }
foreach ($m in 'x64', 'x86', 'arm64') { [void](New-Item -ItemType Directory -Force "$k\$m"); Copy-Item "$gecici\p\runtimes\win-$m\native\WebView2Loader.dll" "$k\$m" }
Copy-Item "$gecici\p\LICENSE.txt" "$k\LICENSE.txt"
# İndirilen dosya gerçekten Microsoft'un mu: her dll'in imzası denetlenir
foreach ($d in (Get-ChildItem $k -Recurse -Filter '*.dll')) { $i = Get-AuthenticodeSignature $d.FullName; if ($i.Status -ne 'Valid' -or $i.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation') { throw "imza geçersiz: $($d.Name) $($i.Status)" }; Write-Host "  ok  imza $($d.Directory.Name)\$($d.Name)" }
