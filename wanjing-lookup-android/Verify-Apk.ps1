param(
  [Parameter(Mandatory)][string]$Apk,
  [Parameter(Mandatory)][string]$Portable,
  [string]$MediaAudit
)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.IO.Compression.FileSystem
$apkFile = (Resolve-Path -LiteralPath $Apk).Path
$source = (Resolve-Path -LiteralPath (Join-Path $Portable 'resources\lookup-data')).Path
$manifest = Get-Content -LiteralPath (Join-Path $Portable 'lookup-package.json') -Raw | ConvertFrom-Json
if ($manifest.sample -ne $false) { throw 'Only verify against a full portable package.' }
$audit = if ($MediaAudit) { Get-Content -LiteralPath $MediaAudit -Raw -Encoding UTF8 | ConvertFrom-Json -AsHashtable }
$zip = [IO.Compression.ZipFile]::OpenRead($apkFile)
try {
  foreach ($required in @('AndroidManifest.xml','classes.dex','assets/storybook.html','assets/pdf.html')) {
    if (!$zip.GetEntry($required)) { throw "Missing APK entry: $required" }
  }
  [long]$count = 0
  [long]$sourceBytes = 0
  [long]$bytes = 0
  $optimized = 0
  $pdfs = 0
  foreach ($file in Get-ChildItem -LiteralPath $source -Recurse -File) {
    $relative = [IO.Path]::GetRelativePath($source,$file.FullName).Replace('\','/')
    $variant = if ($audit) { $audit.optimized[$relative] }
    $expectedHash = (Get-FileHash -LiteralPath $file.FullName).Hash
    if ($variant) {
      if ($variant.name -cne "$relative.webp" -or $variant.sourceSha256 -ne $expectedHash -or
        $relative -notmatch '^(assets/wanjing/cards/|media/wanjing/).+\.(png|jpg|jpeg)$' -or
        $zip.GetEntry("assets/$relative")) { throw "Invalid optimized representation: $relative" }
      $entry = $zip.GetEntry("assets/$($variant.name)")
      if (!$entry -or $entry.Length -ge $file.Length) { throw "Missing or oversized variant: $relative" }
      $expectedHash = $variant.sha256
      $optimized++
    } else {
      $entry = $zip.GetEntry("assets/$relative")
      if (!$entry -or $entry.Length -ne $file.Length) { throw "Missing or wrong size: $relative" }
      if ($relative -match '\.pdf$') {
        if ($entry.CompressedLength -ne $entry.Length) { throw "PDF must support direct random access: $relative" }
        $pdfs++
      }
    }
    $stream = $entry.Open()
    try {
      if ((Get-FileHash -InputStream $stream).Hash -ne $expectedHash) {
        throw "Media digest mismatch: $relative"
      }
    } finally { $stream.Dispose() }
    $count++
    $sourceBytes += $file.Length
    $bytes += $entry.Length
  }
  if ($count -ne $manifest.assetFiles -or $sourceBytes -ne $manifest.assetBytes -or $pdfs -ne $manifest.pdfs -or
    ($audit -and ($count -ne $audit.files -or $sourceBytes -ne $audit.sourceBytes -or
    $bytes -ne $audit.bundledBytes -or $optimized -ne $audit.optimized.Count))) {
    throw "Asset manifest mismatch: $count files, $sourceBytes source bytes, $bytes bundled bytes, $pdfs PDFs"
  }
  "Verified $count bundled asset files ($bytes bytes, $optimized optimized images), including $pdfs PDFs."
} finally { $zip.Dispose() }
