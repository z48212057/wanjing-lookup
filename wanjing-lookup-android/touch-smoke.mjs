import assert from "node:assert/strict";
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { createCanvas } from "@napi-rs/canvas";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

const root = path.resolve(process.argv[2]);
const output = process.argv[3] ? path.resolve(process.argv[3]) : undefined;
const require = createRequire(import.meta.url);
const { chromium } = require(process.env.WANJING_PLAYWRIGHT_MODULE || "playwright");
const types = {
  ".html": "text/html", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css",
  ".json": "application/json", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg",
  ".pdf": "application/pdf", ".svg": "image/svg+xml", ".webp": "image/webp"
};
const pdfRoot = path.join(root, "media", "wanjing", "1故事书PDF");
const pages = new Map();
// Desktop test adapter for the same local endpoints served by Android PdfRenderer on a phone.
async function localPdf(requestUrl, response) {
  const key = requestUrl.searchParams.get("file") || "";
  assert.match(key, /^\/media\/wanjing\/1故事书PDF\/[^/\\]+\.pdf$/i);
  const file = path.join(pdfRoot, key.split("/").at(-1));
  const pageNumber = Number(requestUrl.searchParams.get("page"));
  const edge = Number(requestUrl.searchParams.get("edge"));
  const info = requestUrl.pathname === "/pdf-local/info.json";
  const renderPage = async () => {
    const data = new Uint8Array(await readFile(file));
    const task = getDocument({ data, isEvalSupported: false });
    try {
      const pdf = await task.promise;
      if (info) return Buffer.from(JSON.stringify({ pageCount: pdf.numPages }));
      assert.ok(Number.isInteger(pageNumber) && pageNumber >= 1 && pageNumber <= pdf.numPages);
      assert.ok(Number.isInteger(edge) && edge >= 400 && edge <= 2200);
      const page = await pdf.getPage(pageNumber);
      const original = page.getViewport({ scale: 1 });
      const viewport = page.getViewport({ scale: edge / Math.max(original.width, original.height) });
      const canvas = createCanvas(Math.ceil(viewport.width), Math.ceil(viewport.height));
      await page.render({ canvasContext: canvas.getContext("2d"), viewport }).promise;
      return canvas.toBuffer("image/webp");
    } finally { await task.destroy(); }
  };
  const cacheKey = JSON.stringify([file, info, pageNumber, edge]);
  if (!pages.has(cacheKey)) pages.set(cacheKey, renderPage());
  const content = await pages.get(cacheKey);
  response.writeHead(200, { "Content-Type": info ? "application/json" : "image/webp" }).end(content);
}
const server = createServer(async (request, response) => {
  try {
    const url = new URL(request.url, "http://localhost");
    if (url.pathname.startsWith("/pdf-local/")) return await localPdf(url, response);
    const key = decodeURIComponent(url.pathname);
    let file = path.resolve(root, `.${key === "/" ? "/storybook.html" : key}`);
    if (!file.startsWith(root + path.sep)) throw Error("Unlisted file");
    if (/^\/(?:assets\/wanjing\/cards\/|media\/wanjing\/).+\.(png|jpe?g)$/i.test(key)) {
      if ((await stat(`${file}.webp`).catch(error => {
        if (error.code !== "ENOENT") throw error;
        return null;
      }))?.isFile()) file += ".webp";
    }
    const { size } = await stat(file);
    const type = types[path.extname(file).toLowerCase()];
    const range = /^bytes=(\d+)-(\d+)$/.exec(request.headers.range || "");
    const start = range ? Number(range[1]) : 0;
    const end = range ? Math.min(Number(range[2]), size - 1) : size - 1;
    response.writeHead(range ? 206 : 200, {
      "Content-Type": type, "Content-Length": end - start + 1, "Accept-Ranges": "bytes",
      ...(range ? { "Content-Range": `bytes ${start}-${end}/${size}` } : {})
    });
    createReadStream(file, { start, end }).pipe(response);
  } catch (error) {
    if (request.url.startsWith("/pdf-local/")) console.error(error);
    response.writeHead(404).end();
  }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const address = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ channel: process.env.WANJING_BROWSER || undefined, headless: true });
try {
  for (const [width, height] of [[740, 360], [873, 393], [1024, 600]]) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true });
    const input = await page.context().newCDPSession(page);
    const map = await page.request.get(`${address}/assets/wanjing/cards/002.png`);
    assert.equal(map.headers()["content-type"], "image/webp");
    assert.equal((await map.body()).toString("ascii", 8, 12), "WEBP");
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const requested = [];
    page.on("request", request => requested.push(new URL(request.url())));
    const button = name => page.getByRole("button", { name, exact: true });
    const image = name => page.getByRole("img", { name, exact: true });
    const visible = locator => locator.waitFor({ state: "visible", timeout: 20000 });
    const tap = name => button(name).tap();
    const touch = (type, ...touchPoints) => input.send("Input.dispatchTouchEvent", { type, touchPoints });
    const displayedZoom = () => button("恢复适应屏幕").textContent().then(text => parseInt(text, 10));
    const waitZoom = (min, max) => page.waitForFunction(([low, high]) => {
      const percent = parseInt(document.querySelector('button[aria-label="恢复适应屏幕"]')?.textContent, 10);
      return percent >= low && percent <= high;
    }, [min, max]);
    async function pinchAt(x, y, from, to, min, max) {
      const pair = (radius) => [{ x: x - radius, y, id: 1 }, { x: x + radius, y, id: 2 }];
      await touch("touchStart", ...pair(from));
      try {
        for (let step = 1; step <= 5; step++) {
          await touch("touchMove", ...pair(from + step * (to - from) / 5));
        }
        await waitZoom(min, max);
      } finally { await touch("touchEnd"); }
    }
    const screenshot = async name => {
      if (output && width === 873) await page.screenshot({ path: path.join(output, `${name}.png`), animations: "disabled" });
    };
    const keypad = async digits => {
      const field = page.getByRole("textbox").filter({ visible: true });
      assert.equal(await field.getAttribute("readonly"), "");
      const keys = page.getByRole("group", { name: /数字键盘/ });
      if (await field.inputValue()) await keys.getByRole("button", { name: "清空", exact: true }).tap();
      for (const digit of digits) {
        await keys.getByRole("button", { name: digit, exact: true }).tap();
      }
      await keys.getByRole("button", { name: "查找", exact: true }).tap();
    };
    const fits = async () => {
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert.equal(await page.getByRole("group", { name: /数字键盘/ }).count(), 1);
      const keypadBox = await page.getByRole("group", { name: /数字键盘/ }).boundingBox();
      assert.ok(keypadBox && keypadBox.y + keypadBox.height <= height + 6, `Keypad below fold at ${width}×${height}`);
    };
    await page.goto(`${address}/storybook.html`, { waitUntil: "networkidle" });
    assert.ok(await image("《万境奇旅》桌游封面").evaluate(async img => {
      await img.decode();
      return img.naturalWidth >= 1200;
    }));
    await screenshot("android-welcome");
    const verifySize = async (target, surface, shouldFit) => {
      const imageBounds = await target.boundingBox();
      const box = await surface.boundingBox();
      assert.ok(imageBounds && box);
      if (shouldFit) {
        assert.ok(imageBounds.x >= box.x - 1 && imageBounds.y >= box.y - 1);
        assert.ok(imageBounds.x + imageBounds.width <= box.x + box.width + 1);
        assert.ok(imageBounds.y + imageBounds.height <= box.y + box.height + 1);
      }
      return imageBounds;
    };
    if (width === 873) {
      await tap("开始新旅程");
      const launch = image("万境之书开局 000");
      await visible(launch);
      assert.match(await launch.getAttribute("src"), /page=50&edge=2200/);
      const opening = page.getByRole("dialog", { name: "000 · 飞船准备" });
      const readingArea = opening.getByLabel("图片区域，放大后可滑动");
      const launchFit = await verifySize(launch, readingArea, true);
      const footer = await button("完成 000，前往 001").boundingBox();
      assert.ok(footer && footer.y + footer.height <= height, "Opening actions stay in the viewport");
      await screenshot("android-intro");
      await tap("按宽度阅读");
      assert.ok((await verifySize(launch, readingArea, false)).width > launchFit.width);
      await tap("恢复适应屏幕");
      const bounds = await readingArea.boundingBox();
      await pinchAt(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2, 45, 75, 164, 170);
      await tap("恢复适应屏幕");
      await page.getByRole("link", { name: "在 PDF 中打开第 50 页" }).tap();
      await visible(image("原版 PDF 第 50 页"));
      await tap("上一页");
      await visible(image("原版 PDF 第 49 页"));
      await page.goBack();
      // An Android reader is layered over the desk; the HTTP test uses page navigation.
      if (!await button("完成 000，前往 001").isVisible()) {
        await visible(button("开始新旅程"));
        await tap("开始新旅程");
      }
      await tap("完成 000，前往 001");
      const escape = image("秘密之书开局 001");
      await visible(escape);
      assert.match(await escape.getAttribute("src"), /page=16&edge=2200/);
      await screenshot("android-intro-001");
      await tap("完成 001，选择起点");
      const starts = page.getByRole("group", { name: "起点地图牌" });
      assert.equal(await starts.getByRole("button").count(), 6);
      assert.equal(await starts.getByRole("img").count(), 0);
      await screenshot("android-start-card-picker");
      await tap("返回 001");
      await visible(escape);
      await tap("完成 001，选择起点");
      await tap("007 压制");
      await visible(image("万境奇旅地图牌 007"));
      await tap("故事书");
      await visible(button("回地图 007"));
    } else if (width === 740) {
      await tap("开始新旅程");
      await visible(page.getByRole("dialog", { name: "000 · 飞船准备" }));
      await tap("跳过开局，直接查询");
    } else {
      await tap("跳过开局，直接查询");
    }
    await visible(button("离开故事书"));
    await fits();
    await keypad("789");
    const stories = page.locator(".lookup-story-images img");
    await visible(stories.first());
    assert.equal(await stories.count(), 1);
    assert.equal(await button("上一段").isEnabled(), false);
    const first = await stories.first().getAttribute("src");
    const beforeNext = [...requested];
    await screenshot("android-story");
    await tap("下一段");
    const second = await stories.first().getAttribute("src");
    assert.notEqual(first, second);
    assert.ok(!beforeNext.some(url => url.href === new URL(second, address).href), "An unrevealed segment must not be fetched");
    assert.equal(await stories.count(), 1);
    assert.equal(await button("下一段").isEnabled(), false);
    await tap("查看全部");
    assert.equal(await stories.count(), 2);
    assert.deepEqual(await stories.evaluateAll(imgs => imgs.map(img => img.getAttribute("src"))), [first, second]);
    await tap("逐段查看");
    assert.equal(await stories.first().getAttribute("src"), second, "Returning to single view keeps the selected segment");
    await tap("上一段");
    assert.equal(await stories.first().getAttribute("src"), first);
    await tap("秘密之书");
    assert.equal(await stories.count(), 0);
    assert.equal(await page.getByRole("textbox", { name: "秘密之书编号" }).inputValue(), "");
    await keypad("085");
    await image("秘密之书编号 85").evaluate(img => img.decode());
    await image("秘密之书编号 85").tap();
    const zoom = page.getByRole("dialog", { name: "放大查看原版图片" });
    await zoom.getByRole("button", { name: "放大图片" }).tap();
    assert.equal(await zoom.getByRole("button", { name: "恢复适应屏幕" }).textContent(), "125%");
    const storyZoomArea = await zoom.getByLabel("图片区域，放大后可滑动").boundingBox();
    await pinchAt(storyZoomArea.x + storyZoomArea.width / 2, storyZoomArea.y + storyZoomArea.height / 2, 45, 85, 232, 240);
    await pinchAt(storyZoomArea.x + storyZoomArea.width / 2, storyZoomArea.y + storyZoomArea.height / 2, 85, 30, 81, 86);
    await screenshot("android-zoom");
    await zoom.getByRole("button", { name: "关闭" }).tap();
    await tap("地图牌");
    await fits();
    await keypad("100");
    const mapCard = image("万境奇旅地图牌 100");
    await mapCard.evaluate(img => img.decode());
    await screenshot("android-map");
    await mapCard.tap();
    const surface = zoom.getByLabel("图片区域，放大后可滑动");
    const zoomedCard = zoom.getByRole("img");
    await visible(zoomedCard);
    const fitted = await verifySize(zoomedCard, surface, true);
    await screenshot("android-card-fit");
    const area = await surface.boundingBox();
    const center = { x: Math.round(area.x + area.width * .55), y: Math.round(area.y + area.height * .44) };
    const pinX = (center.x - fitted.x) / fitted.width;
    const pinY = (center.y - fitted.y) / fitted.height;
    await pinchAt(center.x, center.y, 45, 135, 297, 303);
    const pinchedCard = await verifySize(zoomedCard, surface, false);
    assert.ok(Math.abs(pinchedCard.x + pinchedCard.width * pinX - center.x) < 3, "Pinch must keep the point under the fingers");
    assert.ok(Math.abs(pinchedCard.y + pinchedCard.height * pinY - center.y) < 3);
    const beforeDrag = await surface.evaluate(element => [element.scrollLeft, element.scrollTop]);
    await touch("touchStart", { ...center, id: 1 });
    try {
      await touch("touchMove", { x: center.x + 25, y: center.y + 32, id: 1 });
      await touch("touchMove", { x: center.x + 55, y: center.y + 62, id: 1 });
      await page.waitForFunction(([x, y]) => {
        const el = document.querySelector(".lookup-touch-zoom-surface");
        return el.scrollLeft < x - 35 && el.scrollTop < y - 35;
      }, beforeDrag);
      assert.ok((await displayedZoom()) >= 297, "One finger should pan without changing zoom");
    } finally { await touch("touchEnd"); }
    await pinchAt(center.x, center.y, 150, 20, 50, 50);
    await tap("恢复适应屏幕");
    await tap("缩小图片");
    assert.ok((await verifySize(zoomedCard, surface, true)).height < fitted.height);
    await tap("恢复适应屏幕");
    assert.ok(Math.abs((await verifySize(zoomedCard, surface, true)).height - fitted.height) < 2);
    for (let count = 0; count < 7; count++) await tap("放大图片");
    assert.ok((await verifySize(zoomedCard, surface, false)).height > fitted.height);
    const scroll = await surface.evaluate(element => {
      element.scrollTo(element.scrollWidth, element.scrollHeight);
      return { x: element.scrollLeft, y: element.scrollTop };
    });
    assert.ok(scroll.x > 0 && scroll.y > 0, "Both axes should scroll after zoom");
    const tools = zoom.getByRole("group", { name: "图片查看工具" });
    const buttonTargets = await tools.getByRole("button").evaluateAll(buttons => buttons.every(button => {
      const box = button.getBoundingClientRect();
      return document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2) === button;
    }));
    assert.ok(buttonTargets, "The enlarged card must not intercept any toolbar button");
    await screenshot("android-card-zoom");
    await tap("缩小图片");
    await tap("关闭");
    assert.equal(await zoom.count(), 0);
    await keypad("9999");
    await visible(page.getByRole("heading", { name: "没有这个地图牌编号" }));
    await tap("故事书");
    await image("秘密之书编号 85").evaluate(img => img.decode());
    await tap("回地图 100");
    await visible(mapCard);
    assert.equal(await page.getByRole("textbox", { name: "地图牌编号" }).inputValue(), "100");
    if (width === 873) {
      await tap("故事书");
      await image("秘密之书编号 85").evaluate(img => img.decode());
      await tap("万境之书");
      assert.equal(await stories.count(), 0);
      assert.equal(await page.getByRole("textbox", { name: "万境之书页码" }).inputValue(), "");
      await page.getByRole("link", { name: "原版 PDF", exact: true }).tap();
      await visible(image("原版 PDF 第 1 页"));
      await tap("下一页");
      await visible(image("原版 PDF 第 2 页"));
      await screenshot("android-reader");
    }
    assert.ok(!requested.some(url => url.origin !== address || /\.pdf$/i.test(url.pathname) || /pdf\.worker/.test(url.pathname)),
      "The Android UI must read only the local image endpoints without a WebView PDF worker");
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`Touch checks passed at ${width}×${height}.`);
  }
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
