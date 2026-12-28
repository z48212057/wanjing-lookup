# 万境奇旅查阅台

面向实体桌游玩家的非官方离线查阅工具，支持 Windows 与安卓横屏。选书、填编号，再主动查询；切书不自动查同号，不提前揭示另一册的内容。它不做规则裁决，也不需要账号、服务器或联网查阅。

> [查看《万境奇旅查阅台》的最新进度（夸克网盘）](https://pan.quark.cn/s/69e1f4510bd5) · 提取码：`JarJ`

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

## 许可与素材边界

本仓库中由项目作者编写的源码、文档和原创演示数据生成器，自当前提交起采用 [PolyForm Noncommercial License 1.0.0](LICENSE)。允许非商业目的下的个人学习、研究、测试、兴趣项目，以及按该许可证规定的非商业组织用途进行使用、修改和再分发；再分发时必须附带许可证和所需版权声明。商业目的使用、修改或再分发不在授权范围内，须另行取得许可。该许可不是 OSI 意义上的“开源许可证”，因此本项目准确说是“源码公开、非商业许可”。

此许可只覆盖本仓库作者有权许可的项目内容，不覆盖桌游原版故事书、卡牌、封面、图标、裁图、商标或其他第三方素材，也不替代第三方依赖各自的许可。完整安装包不在本仓库提供；如自行将本地资源放入构建包，必须自行确认对这些资源拥有相应使用和分发权利。

**历史许可说明：** 仓库曾在提交 `b000a5ae497bec688a1a80f6bccfbe7c809331a3` 发布 MIT 许可证。当前改动不追溯撤销此前已按 MIT 获得的许可；仅对本提交及后续明确采用 PolyForm Noncommercial 1.0.0 的版本生效。请不要把历史 MIT 版本和当前非商业许可版本混为一谈。
