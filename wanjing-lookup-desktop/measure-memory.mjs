import { createRequire } from "node:module";
import path from "node:path";
import { setTimeout } from "node:timers/promises";

const require = createRequire(import.meta.url);
const { _electron } = require(process.env.WANJING_PLAYWRIGHT_MODULE || "playwright");
const executablePath = path.resolve(process.argv[2]);
const app = await _electron.launch({ executablePath, cwd: path.dirname(executablePath) });

async function measure(label) {
  const samples = [];
  for (let i = 0; i < 7; i++) {
    await setTimeout(350);
    samples.push(await app.evaluate(({ app, BrowserWindow }) => {
      const processes = app.getAppMetrics();
      return {
        windows: BrowserWindow.getAllWindows().length,
        workingSetKiB: processes.reduce((sum, item) => sum + (item.memory?.workingSetSize ?? 0), 0)
      };
    }));
  }
  samples.sort((a, b) => a.workingSetKiB - b.workingSetKiB);
  console.log(JSON.stringify({ label, ...samples[3] }));
}

try {
  const page = await app.firstWindow();
  const button = name => page.getByRole("button", { name, exact: true });
  await button("跳过开局，直接查询").click();
  await page.getByRole("navigation", { name: "选择故事书" }).waitFor();
  await measure("lookup");
  for (const book of ["秘密之书", "万境之书", "离开故事书"]) {
    await page.bringToFront();
    await button(book).click();
    const link = page.getByRole("link", { name: "原版 PDF", exact: true });
    const expectedPath = new URL(await link.getAttribute("href"), page.url()).pathname;
    await link.click();
    const deadline = Date.now() + 20000;
    const currentReader = () => app.windows().find(window =>
      new URL(window.url()).pathname === "/pdf.html" &&
      new URL(window.url()).searchParams.get("file") === expectedPath);
    while (!currentReader() && Date.now() < deadline) await setTimeout(150);
    const pdf = currentReader();
    if (!pdf) throw new Error(`Missing PDF reader for ${book}`);
    await pdf.getByRole("img", { name: "原版 PDF 第 1 页", exact: true }).waitFor();
    await measure(book);
  }
} finally {
  await app.close();
}
