// The site may be checked out separately. Keep the public mounting contract
// byte-equivalent after normalising Git's platform line endings.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync, statSync } from "node:fs";
import { resolve, join } from "node:path";

const [mode = "--check", target] = process.argv.slice(2);
if (!["--check", "--sync"].includes(mode) || process.argv.length > 4)
    throw Error("Usage: node tools/game-lod/studio-mounts.mjs [--check|--sync] [site-root]");
const src = resolve(import.meta.dirname, "../../public");
const dest = resolve(target ?? resolve(import.meta.dirname, "../../../site"), "public/assets");
assert.ok(statSync(dest).isDirectory(), "Missing site asset directory");
const read = path => readFileSync(path, "utf8").replaceAll("\r\n", "\n");
for (const name of ["mount-plan.js", "mount-hardware.js"]) {
    const source = read(join(src, name));
    const file = join(dest, name);
    if (mode === "--sync") writeFileSync(file, source);
    assert.ok(read(file) === source, "Mismatched " + name + " in " + dest);
    console.log("OK", name);
}
