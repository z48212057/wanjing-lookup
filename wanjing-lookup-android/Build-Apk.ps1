param(
  [Parameter(Mandatory)][string]$Sdk,
  [Parameter(Mandatory)][string]$SigningDirectory,
  [string]$Portable,
  [switch]$Sample
)
$ErrorActionPreference = 'Stop'
$repo = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
if (!$Portable) { $Portable = Join-Path $repo 'tmp\demo' }
$portable = (Resolve-Path -LiteralPath $Portable).Path
[xml]$manifest = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'AndroidManifest.xml') -Raw -Encoding UTF8
$version = $manifest.DocumentElement.GetAttribute('versionName','http://schemas.android.com/apk/res/android')
if ($version -notmatch '^\d+\.\d+\.\d+$') { throw 'Invalid Android versionName.' }
$apkName = "WanjingLookup-Android-$version.apk"
$sdkRoot = (Resolve-Path -LiteralPath $Sdk).Path
$bt = Join-Path $sdkRoot 'android-15'
if (!(Test-Path -LiteralPath (Join-Path $bt 'aapt2.exe'))) {
  $bt = Join-Path $sdkRoot 'build-tools\35.0.0'
}
$tools = (Resolve-Path -LiteralPath $bt).Path
$platform = Join-Path $sdkRoot 'android-35\android.jar'
if (!(Test-Path -LiteralPath $platform)) {
  $platform = Join-Path $sdkRoot 'platforms\android-35\android.jar'
}
$jdk = $env:JAVA_HOME
if (!$jdk -or !(Test-Path -LiteralPath (Join-Path $jdk 'bin\jar.exe'))) {
  throw 'Set JAVA_HOME to the JDK 21 directory.'
}
$jdkBin = Join-Path (Resolve-Path -LiteralPath $jdk).Path 'bin'
$env:JAVA_HOME = Split-Path -LiteralPath $jdkBin
$signing = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($SigningDirectory)
$key = Join-Path $signing 'wanjing-local.p12'
$password = Join-Path $signing 'keystore-password.txt'
$alias = 'wanjing-lookup'
if ($Sample) {
  $scratchParent = Join-Path $repo 'tmp'
  $output = $null
} else {
  $scratchParent = Join-Path $repo 'tmp'
  $output = Join-Path $repo "releases\wanjing-lookup-android-source-v$version"
  if (Test-Path -LiteralPath (Join-Path $output $apkName)) { throw 'The APK already exists.' }
}
$stage = Join-Path $scratchParent ('wanjing-apk-' + [Guid]::NewGuid().ToString('N'))
$null = New-Item -ItemType Directory -Path $stage

function Run-Tool([string]$Program, [string[]]$ToolArgs) {
  & $Program @ToolArgs
  if ($LASTEXITCODE -ne 0) { throw "Build tool exited with ${LASTEXITCODE}: $Program" }
}
if (!(Test-Path -LiteralPath $key) -and !(Test-Path -LiteralPath $password)) {
  $null = New-Item -ItemType Directory -Force -Path $signing
  $randomPassword = [Convert]::ToHexString([Security.Cryptography.RandomNumberGenerator]::GetBytes(24))
  [IO.File]::WriteAllText($password, $randomPassword)
  $randomPassword = $null
  Run-Tool (Join-Path $jdkBin 'keytool.exe') @('-genkeypair','-alias',$alias,'-keystore',$key,'-storetype','PKCS12',
    '-keyalg','RSA','-keysize','3072','-validity','10000','-dname','CN=Wanjing Lookup Local','-storepass:file',$password)
}
if (!(Test-Path -LiteralPath $key) -or !(Test-Path -LiteralPath $password)) { throw 'Signing key or password is missing.' }

$assetBundle = Join-Path $stage 'bundle'
$web = Join-Path $assetBundle 'assets'
$audit = Join-Path $stage 'media-audit.json'
$webArgs = @((Join-Path $PSScriptRoot 'build-web.mjs'),$portable,$web,$audit)
if ($Sample) { $webArgs += '--sample' }
Run-Tool 'node.exe' $webArgs
$classes = Join-Path $stage 'classes'
$res = Join-Path $stage 'res'
$drawable = Join-Path $res 'drawable'
$null = New-Item -ItemType Directory -Path $classes,$res,$drawable
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'lookup_icon.xml') -Destination $drawable
Copy-Item -LiteralPath (Join-Path $PSScriptRoot 'AndroidManifest.xml') -Destination $stage
Copy-Item -LiteralPath $platform -Destination (Join-Path $stage 'platform.jar')
Push-Location -LiteralPath $stage
try {
  Run-Tool (Join-Path $tools 'aapt2.exe') @('compile','--dir','res','-o','resources.zip')
  Run-Tool (Join-Path $jdkBin 'javac.exe') @('--release','8','-encoding','UTF-8','-cp',$platform,'-d','classes',
    (Join-Path $PSScriptRoot 'MainActivity.java'),(Join-Path $PSScriptRoot 'LocalPdfPages.java'))
  $classFiles = @(Get-ChildItem -LiteralPath $classes -Recurse -File -Filter '*.class' | ForEach-Object { $_.FullName })
  Run-Tool (Join-Path $tools 'd8.bat') (@('--release','--min-api','26','--lib',$platform,'--output','.') + $classFiles)
  Run-Tool (Join-Path $tools 'aapt2.exe') @('link','-I','platform.jar','--manifest','AndroidManifest.xml',
    '-o','unsigned.apk','resources.zip')
  # The Windows aapt2 asset scanner cannot preserve the Chinese source filenames.
  Run-Tool (Join-Path $jdkBin 'jar.exe') @('uf0M','unsigned.apk','classes.dex','-C','bundle','assets')
  Run-Tool (Join-Path $tools 'zipalign.exe') @('-P','16','-f','4','unsigned.apk','aligned.apk')
  if ($Sample) { $output = $stage }
  else { $null = New-Item -ItemType Directory -Path $output -Force }
  $apk = Join-Path $output $(if ($Sample) { 'WanjingLookup-sample.apk' } else { $apkName })
  Run-Tool (Join-Path $tools 'apksigner.bat') @('sign','--ks',$key,'--ks-key-alias',$alias,'--ks-pass',"file:$password",
    '--v1-signing-enabled','false','--v2-signing-enabled','true','--v3-signing-enabled','true',
    '--v4-signing-enabled','false','--out',$apk,'aligned.apk')
  Run-Tool (Join-Path $tools 'apksigner.bat') @('verify','--verbose','--print-certs',$apk)
  Run-Tool (Join-Path $tools 'zipalign.exe') @('-c','-P','16','4',$apk)
  Run-Tool (Join-Path $tools 'aapt2.exe') @('dump','badging',$apk)
  if (!$Sample) { & (Join-Path $PSScriptRoot 'Verify-Apk.ps1') -Apk $apk -Portable $portable -MediaAudit $audit }
  "Web stage: $web"
  Get-Item -LiteralPath $apk | Select-Object FullName,Length | Format-List
  Get-FileHash -LiteralPath $apk | Format-List
} finally {
  Pop-Location
}
