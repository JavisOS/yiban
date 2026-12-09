import { copyFile, mkdir, readFile, writeFile } from "node:fs/promises";

const root = new URL("../", import.meta.url);
const fromRoot = (path) => new URL(path, root);
const publicFiles = new Map([
  ["index.html", "text/html; charset=utf-8"],
  ["styles.css", "text/css; charset=utf-8"],
  ["app.js", "text/javascript; charset=utf-8"],
  ["markdown.js", "text/javascript; charset=utf-8"],
  ["vendor/markdown-it-15.0.3.min.js", "text/javascript; charset=utf-8"],
  ["vendor/markdown-it.LICENSE.txt", "text/plain; charset=utf-8"],
  ["settings.js", "text/javascript; charset=utf-8"],
  ["credential-storage.js", "text/javascript; charset=utf-8"],
  ["translation.js", "text/javascript; charset=utf-8"],
  ["favicon.svg", "image/svg+xml"]
]);
const assets = await Promise.all([...publicFiles].map(async ([name, type]) => {
  const contents = await readFile(fromRoot("public/" + name), "utf8");
  return ["/" + name, [type, contents]];
}));
await mkdir(fromRoot("dist/server/"), { recursive: true });
await Promise.all([
  writeFile(fromRoot("dist/server/assets.mjs"), "export const assets = new Map(" + JSON.stringify(assets) + ");\n"),
  copyFile(fromRoot("server/index.mjs"), fromRoot("dist/server/index.js")),
  copyFile(fromRoot("server/translate.mjs"), fromRoot("dist/server/translate.mjs")),
  copyFile(fromRoot("server/relay.mjs"), fromRoot("dist/server/relay.mjs"))
]);
