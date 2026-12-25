#ifndef SourceRoot
  #error SourceRoot must point to the verified portable application.
#endif
#ifndef AppVersion
  #error AppVersion must match the portable application.
#endif
#define AppName "万境奇旅查阅台（源码版）"
#define AppExe "WanjingLookup.exe"

[Setup]
AppId=WanjingLookup.OpenSource
AppName={#AppName}
AppVersion={#AppVersion}
VersionInfoVersion={#AppVersion}
VersionInfoDescription={#AppName}离线安装包
DefaultDirName={localappdata}\Programs\WanjingLookupSource
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
DisableDirPage=no
PrivilegesRequired=lowest
ArchitecturesAllowed=x64os
ArchitecturesInstallIn64BitMode=x64os
MinVersion=10.0.17763
WizardStyle=modern
DisableWelcomePage=no
CloseApplications=no
RestartApplications=no
UninstallDisplayIcon={app}\{#AppExe}
SetupIconFile={#IconFile}
OutputBaseFilename=WanjingLookup-Setup-{#AppVersion}-x64
Compression=lzma2/fast
SolidCompression=yes

[Languages]
Name: "zhcn"; MessagesFile: "compiler:Languages\ChineseSimplified.isl"

[Files]
Source: "{#SourceRoot}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{userdesktop}\{#AppName}"; Filename: "{app}\{#AppExe}"; WorkingDir: "{app}"
Name: "{userprograms}\{#AppName}"; Filename: "{app}\{#AppExe}"; WorkingDir: "{app}"

[Run]
Filename: "{app}\{#AppExe}"; Description: "打开万境奇旅查阅台"; Flags: nowait postinstall skipifsilent
