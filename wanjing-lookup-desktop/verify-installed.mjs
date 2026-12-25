import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { readdir, stat } from "node:fs/promises";
import path from "node:path";

const [source, installed] = process.argv.slice(2);
assert.ok(source && installed, "Pass the portable and installed directories.");
async function hash(filename) {
  const digest = createHash("sha256");
  for await (const chunk of createReadStream(filename)) digest.update(chunk);
  return digest.digest("hex");
}
let count = 0;
let bytes = 0;
async function check(folder = "") {
  for (const entry of await readdir(path.join(source, folder), { withFileTypes: true })) {
    const relative = path.join(folder, entry.name);
    if (entry.isDirectory()) await check(relative);
    else {
      assert.ok(entry.isFile(), relative);
      const original = path.join(source, relative);
      const copy = path.join(installed, relative);
      const { size } = await stat(original);
      assert.equal((await stat(copy)).size, size, relative);
      assert.equal(await hash(copy), await hash(original), relative);
      count++;
      bytes += size;
    }
  }
}
await check();
console.log(`Installed files match the portable release: ${count} files, ${bytes} bytes.`);
