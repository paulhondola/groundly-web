/** The simplest static host, so that a page works here only if it works anywhere. */
import { readdirSync } from "node:fs";
import { join, relative } from "node:path";

/** Serves a folder under `prefix` on a free loopback port. With `maxAge`, browsers may keep what they
    get for that many seconds, as with GitHub Pages. */
export function serve(folder: string, { prefix = "", maxAge = 0 } = {}) {
  const root = `${prefix}/`;
  const server = Bun.serve({
    hostname: "127.0.0.1",
    port: 0,
    fetch(request) {
      const path = decodeURIComponent(new URL(request.url).pathname);
      const name = path.startsWith(root) ? path.slice(root.length) || "index.html" : undefined;
      // Looked up by name: exact even on a case-blind disk, and nothing outside the folder.
      // Listed for each request, because a test may publish another build meanwhile.
      const files = new Set(
        readdirSync(folder, { recursive: true, withFileTypes: true })
          .filter((entry) => entry.isFile())
          .map((entry) => relative(folder, join(entry.parentPath, entry.name))),
      );
      const found = name !== undefined && files.has(name);
      const file = found ? name : files.has("404.html") ? "404.html" : undefined;
      const headers = new Headers();
      if (maxAge) headers.set("Cache-Control", `max-age=${maxAge}`);
      // Without the charset Bun adds: some hosts send none, so a page has to name its own.
      if (file) headers.set("Content-Type", Bun.file(file).type.replace(/;.*/, ""));
      return new Response(file && Bun.file(join(folder, file)), {
        status: found ? 200 : 404,
        headers,
      });
    },
  });
  return { url: `http://127.0.0.1:${server.port}${root}`, stop: () => server.stop(true) };
}
