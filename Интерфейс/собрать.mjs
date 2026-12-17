import { readFile, writeFile } from "node:fs/promises";

const directory = new URL(".", import.meta.url);
const read = path => readFile(new URL(path, directory), "utf8");
const template = await read("index.html");
const style = await read("../design.css");
const scripts = [];
for (const match of template.matchAll(/<script defer src="([^"]+)"><\/script>/g)) {
  scripts.push(await read(match[1]));
}
const page = template
  .replace('<link rel="stylesheet" href="../design.css">', () => "<style>" + style + "</style>")
  .replace(/<script defer src="[^"]+"><\/script>/g, "")
  .replace("</body>", () => "<script>\n" + scripts.join("\n") + "\n</script></body>");
await writeFile(new URL("../index.html", directory), page);
