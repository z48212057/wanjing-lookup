# 万境奇旅查阅台

面向实体桌游玩家的非官方离线查阅工具，支持 Windows 与安卓横屏。选书、填编号，再主动查询；切书不自动查同号，不提前揭示另一册的内容。它不做规则裁决，也不需要账号、服务器或联网查阅。

| 版本 | 功能 |
| --- | --- |
| Windows | 故事与地图双栏、键盘/鼠标数字键、故事逐段或全部查看、独立 PDF 阅读窗口 |
| 安卓 | 横屏数字键、开局 000 → 001、回到上次地图、故事分段、双指缩放与拖动 |

## 本库包含什么？

本库收录查阅台的代码、构建脚本和原创演示数据生成器。**不附带原版故事书、卡牌、裁图、封面、正式索引、完整版安装包或签名私钥。** 示例图和 PDF 标有 `OFFLINE DEMO`，仅测试界面与查阅流程，不是桌游原文。

这是独立的社区项目，非官方应用，不代表桌游发行方。原版内容请通过正规渠道获取；如需加载本地资源，见 [素材目录说明](ASSETS.md)。

## 用示例素材构建

构建环境：Windows x64、Node.js 22.12 或更新版本、Python 3 和 Pillow。首次安装工具或依赖需要联网，构建成品的查阅流程不联网。

```powershell
npm ci
python -m pip install -r requirements.txt
npm run demo:assets
```

生成器只写 `tmp/demo`，已存在时会停止，避免覆盖文件。

### Windows

```powershell
npm run build:windows
npm run test:windows
```

运行 `releases/wanjing-lookup-desktop-v1.1.0/WanjingLookup-win32-x64/WanjingLookup.exe`。免安装版请整体移动目录，不要单独拷走 EXE。若要生成安装包，再准备带简体中文语言文件的 Inno Setup 7：

```powershell
$env:WANJING_ISCC = 'C:\path\to\ISCC.exe'
npm run build:installer
```

### 安卓

使用 PowerShell 7、JDK 21、Android SDK Platform 35 和 Build Tools 35.0.0。将 `JAVA_HOME` 指向 JDK 根目录：

```powershell
$env:JAVA_HOME = 'C:\path\to\jdk-21'
.\wanjing-lookup-android\Build-Apk.ps1 -Sdk 'C:\path\to\Android\Sdk' -SigningDirectory 'tmp\signing'
```

APK 在 `releases/wanjing-lookup-android-source-v1.1.3/`。脚本在指定目录生成或复用本地签名；请妥善保管且不要提交它。源码版使用独立的应用标识，不会覆盖其他版本。

另可运行浏览器触屏回归，不需要安卓 SDK：

```powershell
npx playwright install chromium
npm run build:android-web
npm run test:android-web
```

触屏回归检查横屏交互，不能代替手机上对 Android 原生 PDF 阅读器的验证。`tmp/`、`releases/` 和签名目录不应加入版本控制。

## 代码结构

- `apps/client/src/`：共享查询界面、故事分段和阅读组件。
- `wanjing-lookup-desktop/`：Electron 外壳、本地协议、Windows 打包。
- `wanjing-lookup-android/`：安卓外壳、原生 PDF 按页渲染、横屏与双指交互、APK 打包。
- `scripts/demo-assets.py`：从零生成测试文档和图像，不读取任何桌游原版文件。

## 许可

本项目自行编写的源码，以及由这些源码构建、分发在 Windows 和安卓安装包中的自研软件部分，采用 [MIT 许可证](LICENSE)。

许可不涵盖原版桌游的故事书、卡牌、封面、图标、裁图等素材，也不替代第三方依赖自身的许可证。即使安装包包含这些内容，MIT 也不授予复制、修改或分发这些内容的权利。本仓库不上传原版素材或含有原版素材的完整版安装包。
