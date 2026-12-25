import { constants } from "node:fs";
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFile, mkdir, mkdtemp, readFile, readdir, realpath, stat, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "vite";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.dirname(here);
const parse = async filename => JSON.parse(await readFile(filename, "utf8"));
const pkg = await parse(path.join(here, "package.json"));
const outputRoot = path.resolve(repo, process.argv.slice(2).find(arg => !arg.startsWith("--")) ??
  `releases/wanjing-lookup-desktop-v${pkg.version}`);
const sample = process.argv.includes("--sample");
const raw = process.argv.includes("--raw");
const snapshot = path.resolve(process.env.WANJING_LOOKUP_SOURCE ||
  path.join(repo, "tmp", "demo"));
const sourceData = path.join(snapshot, "resources", "lookup-data");
if ((await parse(path.join(snapshot, "lookup-package.json"))).sample !== false) {
  throw Error("Use a complete asset snapshot as the optimization source.");
}
const publicAssets = path.join(sourceData, "assets", "wanjing");
const mediaRoot = path.join(sourceData, "media", "wanjing");
const require = createRequire(import.meta.url);
const { packager } = await import(pathToFileURL(require.resolve("@electron/packager")).href);
const electronVersion = require("electron/package.json").version;
const zipName = `electron-v${electronVersion}-win32-x64.zip`;
let cachedZip = process.env.WANJING_ELECTRON_ZIP_DIR;
if (!cachedZip && process.env.LOCALAPPDATA) {
  const cache = path.join(process.env.LOCALAPPDATA, "electron", "Cache");
  for (const item of await readdir(cache).catch(() => [])) {
    if (await stat(path.join(cache, item, zipName)).catch(() => undefined)) {
      cachedZip = path.join(cache, item);
      break;
    }
  }
}

const storyIndex = await parse(path.join(publicAssets, "story-images.json"));
const cardIndex = await parse(path.join(publicAssets, "cards.json"));
const crops = [...new Set([...storyIndex.books, ...(storyIndex.lookupBooks ?? [])]
  .flatMap(book => Object.values(book.entries).flat()))];
const pdfs = [...new Set([...storyIndex.books.map(book => book.pdf),
  ...storyIndex.pdfs.filter(book => book.exists && book.id !== "rules").map(book => book.file)])].filter(Boolean);
const maps = Object.entries(cardIndex).filter(([, type]) => type === "location")
  .map(([id]) => `cards/${id.padStart(3, "0")}.png`);
const fixed = ["cards.json", "story-images.json", "storybook-catalog.json", "lookup-horizon.webp",
  "welcome-original-cover.webp", "wanjing-shortcut.ico",
  ...(await readdir(path.join(publicAssets, "book-icons"))).filter(name => /\.(png|svg)$/.test(name))
    .map(name => `book-icons/${name}`)];

function safePath(root, relative) {
  const parts = relative.split("/");
  if (parts.some(part => !part || part === "." || part === ".." ||
      /[\\:\x00-\x1f]/.test(part) || /[. ]$/.test(part))) throw Error(`Invalid asset path: ${relative}`);
  return path.join(root, ...parts);
}

async function filesFor(source, dest, paths) {
  const root = await realpath(source);
  const files = [];
  for (const relative of paths) {
    const filename = await realpath(safePath(root, relative));
    const info = await stat(filename);
    if (!filename.startsWith(root + path.sep) || !info.isFile() || !info.size) {
      throw Error(`Invalid asset: ${relative}`);
    }
    files.push({ filename, to: `${dest}/${relative}`, size: info.size });
  }
  return files;
}

const sampleCrops = new Set([
  ...(storyIndex.books.find(book => book.id === "depart")?.entries["789"] ?? []),
  ...(storyIndex.lookupBooks?.find(book => book.id === "secrets")?.entries["85"] ?? [])
]);
const files = [
  ...await filesFor(publicAssets, "assets/wanjing", [...fixed, ...maps.filter(name => !sample || /00[27]\.png$/.test(name))]),
  ...await filesFor(mediaRoot, "media/wanjing", [...pdfs, ...crops.filter(name => !sample || sampleCrops.has(name))])
];

await mkdir(path.dirname(outputRoot), { recursive: true });
await mkdir(outputRoot);
const buildRoot = path.join(here, "dist");
await mkdir(buildRoot, { recursive: true });
const stage = await mkdtemp(path.join(buildRoot, "app-"));
for (const name of ["package.json", "main.cjs"]) await copyFile(path.join(here, name), path.join(stage, name));
await build({
  configFile: false, root: here, base: "/", publicDir: sourceData,
  esbuild: { jsx: "automatic" },
  build: {
    outDir: path.join(stage, "web"), copyPublicDir: false,
    rollupOptions: { input: [path.join(here, "storybook.html"), path.join(here, "pdf.html")] }
  }
});
const [out] = await packager({
  dir: stage, out: outputRoot, name: "WanjingLookup", executableName: "WanjingLookup",
  platform: "win32", arch: "x64", electronVersion, electronZipDir: cachedZip,
  icon: path.join(publicAssets, "wanjing-shortcut.ico"),
  asar: true, overwrite: false, prune: false,
  appCopyright: "Wanjing Lookup — local companion"
});
const destination = path.join(out, "resources", "lookup-data");
const sourceBytes = files.reduce((sum, file) => sum + file.size, 0);
let assetBytes = sourceBytes;
if (raw) {
  const folders = new Set(files.map(({ to }) => path.dirname(safePath(destination, to))));
  for (const folder of folders) await mkdir(folder, { recursive: true });
  for (const { filename, to, size } of files) {
    const target = safePath(destination, to);
    await copyFile(filename, target, constants.COPYFILE_EXCL);
    if ((await stat(target)).size !== size) throw Error(`Incomplete copy: ${to}`);
  }
} else {
  const auditFile = path.join(outputRoot, "media-audit.json");
  await new Promise((resolve, reject) => {
    const child = spawn(process.env.WANJING_PYTHON || "python", [
      path.join(repo, "wanjing-lookup-android", "optimize-media.py"),
      sourceData, destination, auditFile, "--logical-names"
    ], { stdio: ["pipe", "inherit", "inherit"] });
    child.on("error", reject);
    child.stdin.on("error", reject);
    child.on("exit", code => code === 0 ? resolve() : reject(Error(`Media staging failed (${code})`)));
    child.stdin.end(JSON.stringify(files.map(file => file.to))
      .replace(/[^\x00-\x7f]/g, char => `\\u${char.charCodeAt(0).toString(16).padStart(4, "0")}`));
  });
  const audit = await parse(auditFile);
  if (audit.files !== files.length || audit.sourceBytes !== sourceBytes) throw Error("Media audit source mismatch");
  const sha256 = data => createHash("sha256").update(data).digest("hex");
  assetBytes = 0;
  let optimizedCount = 0;
  for (const { filename, to } of files) {
    const packed = await readFile(safePath(destination, to));
    const original = await readFile(filename);
    const entry = audit.optimized[to];
    if (entry) {
      optimizedCount++;
      if (entry.name !== to || to.endsWith(".pdf") || entry.sha256 !== sha256(packed) ||
          entry.sourceSha256 !== sha256(original)) throw Error(`Optimized file mismatch: ${to}`);
    } else if (!packed.equals(original)) throw Error(`Unmodified file mismatch: ${to}`);
    assetBytes += packed.length;
  }
  if (assetBytes !== audit.bundledBytes || optimizedCount !== Object.keys(audit.optimized).length) {
    throw Error("Media audit output mismatch");
  }
  console.log(`Verified ${files.length} bundled assets, including ${pdfs.length} byte-for-byte original PDFs.`);
}
await writeFile(path.join(out, "lookup-package.json"), JSON.stringify({
  version: pkg.version, sample, maps: sample ? 2 : maps.length,
  storyImages: sample ? sampleCrops.size : crops.length, pdfs: pdfs.length,
  assetFiles: files.length, assetBytes, sourceBytes
}, null, 2));
console.log(path.join(out, "WanjingLookup.exe"));
