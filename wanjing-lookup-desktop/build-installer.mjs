import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const repo = path.dirname(here);
const { version } = JSON.parse(await readFile(path.join(here, "package.json"), "utf8"));
const release = path.join(repo, "releases", `wanjing-lookup-desktop-v${version}`);
const source = path.join(release, "WanjingLookup-win32-x64");
const manifest = JSON.parse(await readFile(path.join(source, "lookup-package.json"), "utf8"));
if (manifest.version !== version || manifest.sample !== false) throw Error("Only a full matching portable release can be installed.");
const compiler = process.env.WANJING_ISCC || "ISCC.exe";
const icon = path.join(source, "resources", "lookup-data", "assets", "wanjing", "wanjing-shortcut.ico");
await stat(path.join(source, "WanjingLookup.exe"));
await stat(path.join(source, "resources", "app.asar"));
await stat(icon);
const output = path.join(release, "installer");
await mkdir(output, { recursive: true });
const installer = path.join(output, `WanjingLookup-Setup-${version}-x64.exe`);
if (await stat(installer).catch(error => {
  if (error.code !== "ENOENT") throw error;
})) throw Error(`Installer already exists: ${installer}`);
await new Promise((resolve, reject) => {
  const process = spawn(compiler, ["/Qp", `/O${output}`, `/DSourceRoot=${source}`,
    `/DAppVersion=${version}`, `/DIconFile=${icon}`, path.join(here, "installer.iss")], { stdio: "inherit" });
  process.on("error", reject);
  process.on("exit", code => code === 0 ? resolve() : reject(Error(`Installer compilation failed (${code}).`)));
});
const hash = createHash("sha256");
for await (const chunk of createReadStream(installer)) hash.update(chunk);
console.log(`${installer}\n${(await stat(installer)).size} bytes\nSHA256 ${hash.digest("hex")}`);
