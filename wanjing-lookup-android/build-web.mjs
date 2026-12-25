import { build } from "vite";
import { spawn } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const [, , portableArg, outputArg, auditFile, option] = process.argv;
if (!portableArg || !outputArg || !auditFile) throw Error("Pass the verified portable directory, new output directory and audit file.");
const portable = path.resolve(portableArg);
const out = path.resolve(outputArg);
const manifest = JSON.parse(await readFile(path.join(portable, "lookup-package.json"), "utf8"));
if (manifest.sample !== false) throw Error("Use a verified full portable package.");
const publicDir = path.join(portable, "resources", "lookup-data");

await build({
  configFile: false, root: here, base: "/", publicDir,
  esbuild: { jsx: "automatic" },
  build: {
    outDir: out, copyPublicDir: false, emptyOutDir: false,
    target: "chrome110",
    rollupOptions: { input: [path.join(here, "storybook.html"), path.join(here, "pdf.html")] }
  }
});

let sample = null;
if (option === "--sample") {
  const source = path.join(publicDir, "assets", "wanjing");
  const images = JSON.parse(await readFile(path.join(source, "story-images.json"), "utf8"));
  const storyPaths = [...images.books, ...images.lookupBooks].flatMap(book =>
    ["15", "789", "85", "138"].flatMap(number => book.entries[number] || []));
  sample = [
    ...["cards.json", "story-images.json", "storybook-catalog.json", "lookup-horizon.webp", "welcome-original-cover.webp",
      "book-icons", "cards/002.png", "cards/007.png", "cards/100.png", "cards/802.png"].map(file => `assets/wanjing/${file}`),
    ...images.pdfs.filter(book => book.exists && book.id !== "rules").map(book => `media/wanjing/${book.file}`),
    ...storyPaths.map(file => `media/wanjing/${file}`)
  ];
}
await new Promise((resolve, reject) => {
  const optimizer = spawn("python", [path.join(here, "optimize-media.py"), publicDir, out, auditFile], {
    stdio: ["pipe", "inherit", "inherit"]
  });
  optimizer.on("error", reject);
  optimizer.on("close", code => code === 0 ? resolve() : reject(Error(`Media optimization failed: ${code}`)));
  optimizer.stdin.on("error", reject);
  optimizer.stdin.end(JSON.stringify(sample).replace(/[^\x00-\x7F]/g, letter =>
    `\\u${letter.charCodeAt(0).toString(16).padStart(4, "0")}`));
});
