import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { stat } from "node:fs/promises";

const require = createRequire(import.meta.url);
const { _electron } = require(process.env.WANJING_PLAYWRIGHT_MODULE || "playwright");
const exe = path.resolve(process.argv[2]);
await stat(exe);
const app = await _electron.launch({ executablePath: exe, cwd: path.dirname(exe) });
const errors = [];
const outbound = [];
const observe = page => {
  page.on("pageerror", error => errors.push(error.message));
  page.on("request", request => {
    if (/^(https?|wss?):/.test(request.url())) outbound.push(request.url());
  });
};
try {
  const page = await app.firstWindow();
  observe(page);
  const button = name => page.getByRole("button", { name, exact: true });
  const visible = locator => locator.waitFor({ state: "visible", timeout: 20000 });
  const image = name => page.getByRole("img", { name, exact: true });
  const panel = name => page.getByRole("group", { name, exact: true });
  const keypad = async (label, name, digits) => {
    const input = page.getByRole("textbox", { name: label, exact: true });
    const form = page.locator("form.lookup-query").filter({ has: input });
    await form.getByRole("button", { name: "数字键", exact: true }).click();
    if (await input.inputValue()) await panel(name).getByRole("button", { name: "清空", exact: true }).click();
    for (const key of [...digits, "查找"]) await panel(name).getByRole("button", { name: key, exact: true }).click();
  };
  await page.waitForLoadState("networkidle");
  assert.equal(page.url(), "wanjing://lookup/storybook.html");
  assert.ok(await image("《万境奇旅》桌游封面").evaluate(async element => {
    await element.decode();
    return element.naturalWidth >= 1200;
  }));
  const horizon = await page.evaluate(async () => {
    const response = await fetch("/assets/wanjing/lookup-horizon.webp");
    return [response.status, response.headers.get("content-type")];
  });
  assert.deepEqual(horizon, [200, "image/webp"]);
  if (process.env.WANJING_LOOKUP_SCREENSHOT) {
    await page.screenshot({ path: process.env.WANJING_LOOKUP_SCREENSHOT, animations: "disabled" });
  }
  const readerWorks = locator => locator.evaluate(element => {
    const context = element.getContext("2d");
    return element.width >= 1200 &&
      context.getImageData(0, Math.floor(element.height / 2), element.width, 1).data.some((value, i) => i % 4 !== 3 && value !== 255);
  });
  await button("开始新旅程").click();
  await visible(image("万境之书开局 000"));
  assert.ok(await readerWorks(image("万境之书开局 000")));
  await button("完成 000，前往 001").click();
  await visible(image("秘密之书开局 001"));
  assert.ok(await readerWorks(image("秘密之书开局 001")));
  await page.getByLabel("把我的逃生舱带入查阅台（可选）").selectOption("7");
  await button("完成 001，进入查阅台").click();
  await visible(image("万境奇旅地图牌 007"));
  await keypad("地图牌编号", "地图牌数字键盘", "002");
  await image("万境奇旅地图牌 002").evaluate(img => img.decode());
  const mapType = await image("万境奇旅地图牌 002").evaluate(async img => {
    const response = await fetch(img.src, { method: "HEAD" });
    return response.headers.get("content-type");
  });
  assert.equal(mapType, "image/webp");

  assert.equal(await page.getByRole("navigation", { name: "选择故事书" }).getByRole("button").count(), 9);
  await keypad("故事书编号", "故事书数字键盘", "789");
  const story = page.locator(".lookup-story-viewer .lookup-story-images img");
  const sections = page.getByRole("navigation", { name: "故事分段" });
  await visible(story.first());
  assert.equal(await story.count(), 1);
  assert.equal(await sections.getByRole("status").textContent(), "第 1 / 2 段");
  const first = await story.getAttribute("src");
  await story.evaluate(img => img.decode());
  await button("下一段").click();
  assert.equal(await story.count(), 1);
  assert.equal(await sections.getByRole("status").textContent(), "第 2 / 2 段");
  assert.notEqual(await story.getAttribute("src"), first);
  await story.evaluate(img => img.decode());
  await button("查看全部").click();
  assert.equal(await story.count(), 2);
  for (const item of await story.all()) {
    await item.scrollIntoViewIfNeeded();
    await item.evaluate(img => img.decode());
  }
  await button("秘密之书").click();
  assert.equal(await story.count(), 0);
  assert.equal(await page.getByRole("textbox", { name: "秘密之书编号" }).inputValue(), "");
  await keypad("秘密之书编号", "故事书数字键盘", "085");
  await image("秘密之书编号 85").evaluate(img => img.decode());
  await image("秘密之书编号 85").click();
  await page.getByRole("dialog").getByRole("button", { name: "关闭", exact: true }).click();

  const popup = app.waitForEvent("window");
  await page.getByRole("link", { name: "原版 PDF", exact: true }).click();
  const pdf = await popup;
  observe(pdf);
  const pdfImage = pageNumber => pdf.getByRole("img", { name: `原版 PDF 第 ${pageNumber} 页`, exact: true });
  await visible(pdfImage(1));
  assert.ok(await readerWorks(pdfImage(1)));
  const partial = await pdf.evaluate(async () => {
    const file = new URLSearchParams(location.search).get("file");
    const response = await fetch(file, { headers: { Range: "bytes=0-31" } });
    return [response.status, response.headers.get("content-range"), (await response.arrayBuffer()).byteLength];
  });
  assert.equal(partial[0], 206);
  assert.match(partial[1], /^bytes 0-31\/\d+$/);
  assert.equal(partial[2], 32);
  await pdf.getByRole("button", { name: "下一页" }).click();
  await visible(pdfImage(2));
  assert.ok(await readerWorks(pdfImage(2)));
  await page.bringToFront();
  await button("万境之书").click();
  const nextLink = page.getByRole("link", { name: "原版 PDF", exact: true });
  const nextFile = new URL(await nextLink.getAttribute("href"), page.url()).pathname;
  await nextLink.click();
  await pdf.waitForURL(url => url.searchParams.get("file") === nextFile);
  await visible(pdfImage(1));
  assert.ok(await readerWorks(pdfImage(1)));
  assert.equal(app.windows().length, 2);
  await pdf.close();
  await page.getByRole("link", { name: "返回万境奇旅首页" }).click();
  await button("跳过开局，直接查询").click();
  await visible(page.getByRole("heading", { name: "故事书", exact: true }));
  assert.deepEqual(errors, []);
  assert.deepEqual(outbound, []);
  console.log("Desktop smoke passed: offline origin, assets and WebP MIME, startup 000/001, single/all story branches, spoiler-safe switch, keypad/maps, zoom, byte ranges, and reused PDF reader.");
} catch (error) {
  for (const window of app.windows()) {
    console.error(window.url(), await window.locator("body").innerText({ timeout: 1500 }).catch(() => ""));
  }
  console.error("Renderer errors:", errors);
  throw error;
} finally {
  await app.close();
}
