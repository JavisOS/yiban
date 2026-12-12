import { copyFile, cp, mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";

const target = process.argv[2];
const root = new URL("../", import.meta.url);
const read = (file) => readFile(new URL(file, root), "utf8");
await mkdir(target, { recursive: true });

for (const name of ["app.js", "index.html", "settings.js", "Desktop.js", "Models.js", "Sidebar.js", "Theme.js"]) {
  await copyFile(new URL("macos/UI/" + name, root), join(target, name));
}
await cp(new URL("public/vendor/", root), join(target, "vendor"), { recursive: true });
await copyFile(new URL("public/markdown.js", root), join(target, "markdown.js"));
await copyFile(new URL("macos/Icon.svg", root), join(target, "favicon.svg"));

// WKWebView loads local classic scripts. Reuse the provider adapters with the native HTTPS bridge.
const providers = await Promise.all(["server/relay.mjs", "server/translate.mjs"].map(read));
await writeFile(join(target, "Providers.js"), providers.join("\n").replace(/^export (?=(?:async )?function )/gm, ""));

const base = await read("public/styles.css");
const theme = await read("macos/UI/Theme.css");
const sidebar = await read("macos/UI/Sidebar.css");
const burst = Buffer.from(await read("macos/UI/burst.svg")).toString("base64");
const themedBase = base
  .replaceAll("#68728e", "var(--muted)")
  .replaceAll("#c7ccde", "var(--line-strong)")
  .replaceAll("#eed8dd", "var(--line)")
  .replaceAll("#fae4e9", "var(--danger-soft)")
  .replaceAll("#e7b7c2", "var(--danger)");
const themed = theme.replaceAll("burst.svg", "data:image/svg+xml;base64," + burst);
await writeFile(join(target, "styles.css"), [themedBase, themed, sidebar].join("\n"));
