# 自备素材

这里的「素材目录」是接口约定，不是下载地址。不要在提交、工单或发布包里附带无权公开的内容。若只是试用或开发，运行 `npm run demo:assets` 即可，不需要找原版文件。

生成脚本产出的 `tmp/demo` 是最小可运行示例。每个平台构建时从本地传入一个相同结构的目录；打包后素材在应用内离线读取。构建脚本不会替你从 PDF 抽取故事，也不会猜缺号。

```text
素材目录/
  lookup-package.json
  resources/lookup-data/
    assets/wanjing/
      cards.json
      story-images.json
      storybook-catalog.json
      cards/002.png
      book-icons/…
      lookup-horizon.webp
      welcome-original-cover.webp
      wanjing-shortcut.ico
    media/wanjing/
      1故事书PDF/…
      …（索引指向的故事图片）
```

- `cards.json` 将编号映射到类别，例如 `{"2":"location"}`。地图牌图片用三位编号命名。
- `story-images.json` 的 `mediaBase` 为 `/media/wanjing`。`books` 中每册的 `entries` 是「编号 → 相对图片路径数组」，数组按分段阅读顺序排列；`lookupBooks` 用同一格式给补充书添加裁图。`pdfs` 记录 `id`、`name`、`file`、`exists`。可选的 `secretPageByNumber` 用「编号 → PDF 的实际页码」作为秘密之书的页码定位；不确定时省略。
- `storybook-catalog.json` 记录书目和各编号的分支数量，不需要放入正文。生成示例可查看完整 JSON 结构和必需图标名。
- `lookup-package.json` 中 `sample` 设为 `false` 表示所声明的这一套素材目录完整；`assetFiles`、`assetBytes` 和 `pdfs` 分别为 `lookup-data` 的文件数量、字节数和 PDF 文件数。建议用未转码的源素材作为输入，由各平台构建器生成各自格式。

Windows 设置 `$env:WANJING_LOOKUP_SOURCE` 为该目录后运行 `npm run build:windows`。安卓给 `Build-Apk.ps1` 增加 `-Portable <该目录>`。不要传入包含上一轮输出的目录，也不要把成品发到公共仓库，除非其中每项素材都允许这样分享。
