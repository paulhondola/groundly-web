import { expect, test } from "bun:test";

import * as results from "./results.ts";

const read = (file: string) => Bun.file(`${import.meta.dir}/${file}`).text();
const components = await Promise.all(
  [...new Bun.Glob("**/*.svelte").scanSync(import.meta.dir)].map(read),
);
const page = await read("../../routes/research/+page.svelte");
const inShort = await read("sections/InShort.svelte");

// The page shows the same words either way, so this looks at where they are written.
test("sentences about the measurements are written beside their data, not in the markup", () => {
  const markup = [page, ...components].join(" ").replace(/\s+/g, " ");
  const data = Object.values(results).filter((value) => typeof value === "string");
  for (const clause of [
    "two of them invented text",
    "Query 3 moved",
    "took 241 s",
    "come from one scanned course",
    "between the second and third rows",
    "one course on one 16 GB M1 Pro",
    "median of three runs",
    "in the top eight most often",
  ]) {
    expect(markup).not.toContain(clause);
    expect(data.filter((value) => value.includes(clause))).toHaveLength(1);
  }
});

test("the short answer takes every number from the data", () => {
  const short = /<section[^>]*id="short".*?<\/section>/s.exec(inShort)![0];
  const written = short.replace(/<[^>]*>|\{[^}]*\}/g, "");
  expect(written).toContain("was a tie");
  expect(written).not.toMatch(/\d/);
});
