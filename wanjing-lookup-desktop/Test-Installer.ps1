param(
  [Parameter(Mandatory)][string]$Installer,
  [Parameter(Mandatory)][string]$Portable,
  [Parameter(Mandatory)][string]$TestFolder
)
$ErrorActionPreference = 'Stop'
$installerPath = (Resolve-Path -LiteralPath $Installer).Path
$portablePath = (Resolve-Path -LiteralPath $Portable).Path
$testPath = $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath($TestFolder)
$scratchRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..\tmp')).Path
if ((Split-Path -LiteralPath $testPath) -ne $scratchRoot) { throw 'Use a new test folder directly under project tmp.' }
$desktopLink = Join-Path ([Environment]::GetFolderPath('DesktopDirectory')) '万境奇旅查阅台（源码版）.lnk'
$menuLink = Join-Path ([Environment]::GetFolderPath('Programs')) '万境奇旅查阅台（源码版）.lnk'
$registryKey = 'HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\WanjingLookup.OpenSource_is1'
foreach ($target in @($testPath, $desktopLink, $menuLink, $registryKey)) {
  if (Test-Path -LiteralPath $target) { throw "Test target already exists: $target" }
}
if (Get-Process -Name 'WanjingLookup' -ErrorAction SilentlyContinue) { throw 'Close the portable or installed application before testing.' }
$appExe = Join-Path $testPath 'WanjingLookup.exe'
$uninstaller = Join-Path $testPath 'unins000.exe'
$log = "$testPath.install.log"
function Get-TestProcesses {
  Get-Process -Name 'WanjingLookup' -ErrorAction SilentlyContinue | Where-Object Path -EQ $appExe
}
function Stop-TestProcesses {
  foreach ($process in @(Get-TestProcesses)) {
    if ($process.HasExited) { continue }
    if ($process.CloseMainWindow() -and $process.WaitForExit(3000)) { continue }
    Stop-Process -InputObject $process -ErrorAction SilentlyContinue
    $null = $process.WaitForExit(5000)
  }
}
try {
  $setupArgs = @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', "/DIR=`"$testPath`"", "/LOG=`"$log`"")
  $setup = Start-Process -FilePath $installerPath -ArgumentList $setupArgs -PassThru -Wait -WindowStyle Hidden
  if ($setup.ExitCode -ne 0) { throw "Installer exited with $($setup.ExitCode). See $log." }
  $shell = New-Object -ComObject WScript.Shell
  foreach ($link in @($desktopLink, $menuLink)) {
    if (!(Test-Path -LiteralPath $link)) { throw "Missing shortcut: $link" }
    if ($shell.CreateShortcut($link).TargetPath -ne $appExe) { throw "Wrong shortcut target: $link" }
  }
  if (!(Test-Path -LiteralPath $registryKey)) { throw 'Missing Windows uninstall registration.' }
  'Desktop and Start menu shortcuts point to the installed application.'
  Start-Process -FilePath $desktopLink -WindowStyle Hidden
  $opened = $null
  $until = [DateTime]::UtcNow.AddSeconds(20)
  do {
    $opened = Get-TestProcesses | Select-Object -First 1
    if (!$opened) { Start-Sleep -Milliseconds 250 }
  } while (!$opened -and [DateTime]::UtcNow -lt $until)
  if (!$opened) { throw 'The desktop shortcut did not start the installed executable.' }
  Stop-TestProcesses
  'The desktop shortcut started the installed executable.'
  & node (Join-Path $PSScriptRoot 'verify-installed.mjs') $portablePath $testPath
  if ($LASTEXITCODE -ne 0) { throw 'Installed file integrity check failed.' }
  & node (Join-Path $PSScriptRoot 'smoke.mjs') $appExe
  if ($LASTEXITCODE -ne 0) { throw 'Installed application smoke test failed.' }
} finally {
  Stop-TestProcesses
  if (Test-Path -LiteralPath $uninstaller) {
    $uninstallArgs = @('/VERYSILENT', '/SUPPRESSMSGBOXES', '/NORESTART', "/LOG=`"$testPath.uninstall.log`"")
    $removeTest = Start-Process -FilePath $uninstaller -ArgumentList $uninstallArgs -PassThru -Wait -WindowStyle Hidden
    if ($removeTest.ExitCode -ne 0) { throw "Test uninstaller exited with $($removeTest.ExitCode)." }
    foreach ($target in @($appExe, $desktopLink, $menuLink, $registryKey)) {
      if (Test-Path -LiteralPath $target) { throw "Unexpected leftover after test uninstall: $target" }
    }
    'Test installation and its shortcuts removed by the Windows uninstaller.'
  }
}
