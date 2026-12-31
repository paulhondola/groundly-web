/** The colour names in the theme, and the components' CSS files. */
import { expect, test } from "bun:test";

const read = (file: string) => Bun.file(`${import.meta.dir}/${file}`).text();
const named = (text: string, pattern: RegExp) =>
  [...text.matchAll(pattern)].map(([, name]) => name);

// CSS and canvas both ignore a name that doesn't exist, without a warning. Tailwind classes such as
// text-mute aren't checked.
test("every colour name in use is in the theme", async () => {
  const files = [...new Bun.Glob("**/*.{svelte,ts,css}").scanSync(import.meta.dir)];
  const text = (await Promise.all(files.map(read))).join("\n");
  // Only the theme itself: the light class sets some of its names again.
  const theme = (await read("app.css")).split("@theme static {")[1].split("\n}")[0];
  const known = new Set(named(theme, /--color-([\w-]+):/g));
  const used = new Set([
    ...named(text, /var\(--color-([\w-]+)/g),
    ...named(text, /\bcolour\("([\w-]+)"\)/g),
  ]);
  for (const name of ["ink", "bg", "bright"]) expect(used).toContain(name);
  expect([...used].filter((name) => !known.has(name))).toEqual([]);
});

// A misspelt or missing style tag drops the file without a warning.
test("every CSS file is loaded by its component", async () => {
  const files = [...new Bun.Glob("lib/**/*.css").scanSync(import.meta.dir)];
  expect(files.length).toBeGreaterThan(20);
  for (const file of files) {
    const tag = `<style src="./${file.split("/").at(-1)}"></style>`;
    expect(await read(file.replace(/\.css$/, ".svelte"))).toContain(tag);
  }
});
