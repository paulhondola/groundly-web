/** What search engines, link previews and AI agents read: the same pages at the same addresses. */
import { Glob } from "bun";
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Page } from "@playwright/test";

import { HOSTS, WEBSITE, expect, test as base } from "./fixtures.ts";

const SITE = "https://groundly.study/";
const PAGES: Record<string, string> = {
  "index.html": SITE,
  "research.html": SITE + "research.html",
  "engineering.html": SITE + "engineering.html",
};
// On main, as raw text, so an agent gets the document and not GitHub's page around it.
const RAW = "https://raw.githubusercontent.com/paulhondola/groundly/main/";
const DOCUMENTS = [
  "docs/superpowers/specs/2026-12-09-v2-architecture-design.md",
  "docs/v2/architecture-map.md",
];

/** Reads text as a browser does, without opening it: the page only lends its parser. */
const test = base.extend<{ reader: Page }>({
  reader: async ({ page }, use) => use(page),
});

async function get(address: string) {
  const response = await fetch(address);
  expect(response.status, address).toBe(200);
  return response;
}

const text = async (address: string) => (await get(address)).text();
const bytes = async (address: string) => Buffer.from(await (await get(address)).arrayBuffer());

/** The addresses or texts of every head tag with this name. */
const tags = (reader: Page, html: string, name: string) =>
  reader.evaluate(
    ([html, name]) => {
      const { head } = new DOMParser().parseFromString(html, "text/html");
      return ["link[rel", "meta[property", "meta[name"].flatMap((kind) =>
        [...head.querySelectorAll(`${kind}="${name}"]`)].map((tag) =>
          tag.getAttribute(tag.tagName === "LINK" ? "href" : "content")!,
        ),
      );
    },
    [html, name],
  );

/** Width, height and colour type, from the header. */
function png(data: Buffer) {
  expect(data.subarray(0, 8).toString("latin1")).toBe("\x89PNG\r\n\x1a\n");
  expect(data.subarray(12, 16).toString("latin1")).toBe("IHDR");
  return [data.readUInt32BE(16), data.readUInt32BE(20), data[25]];
}

const sitemap = async (reader: Page, home: string) =>
  reader.evaluate(
    (xml) => {
      const parsed = new DOMParser().parseFromString(xml, "application/xml");
      if (parsed.querySelector("parsererror")) throw new Error("the sitemap is not XML");
      const schema = "http://www.sitemaps.org/schemas/sitemap/0.9";
      return [...parsed.getElementsByTagNameNS(schema, "loc")].map((loc) => loc.textContent!);
    },
    await text(home + "sitemap.xml"),
  );

for (const folder of ["build", "build-sub"])
  test(`every page search may show has one address: ${folder}`, async ({ reader }) => {
    const found: Record<string, string> = {};
    for (const name of new Glob("**/*.html").scanSync(join(WEBSITE, folder))) {
      const html = readFileSync(join(WEBSITE, folder, name), "utf8");
      const canonical = await tags(reader, html, "canonical");
      const shared = await tags(reader, html, "og:url");
      if (name === "404.html" || (await tags(reader, html, "robots")).join() === "noindex") {
        expect([...canonical, ...shared], name).toEqual([]);
        continue;
      }
      expect(canonical, name).toHaveLength(1);
      expect(shared).toEqual(canonical);
      found[name] = canonical[0];
    }
    expect(found).toEqual(PAGES);
  });

// Each build, at the root and in a sub-folder. Both name the published address.
for (const host of HOSTS)
  test.describe(host, () => {
    test("the sitemap lists the same addresses", async ({ reader, site, subsite }) => {
      const listed = await sitemap(reader, { site, subsite }[host]);
      expect(listed.toSorted()).toEqual(Object.values(PAGES).toSorted());
    });

    for (const name of Object.keys(PAGES)) {
      test(`a shared link shows a picture of the size it says: ${name}`, async ({
        reader,
        site,
        subsite,
      }) => {
        const home = { site, subsite }[host];
        const html = await text(home + name);
        const images = await tags(reader, html, "og:image");
        expect(images).toHaveLength(1);
        expect(images[0].startsWith(SITE)).toBe(true);
        const data = await bytes(home + images[0].slice(SITE.length));
        const said = [
          ...(await tags(reader, html, "og:image:width")),
          ...(await tags(reader, html, "og:image:height")),
        ];
        expect(said).toEqual(["1200", "630"]);
        expect(png(data).slice(0, 2)).toEqual([1200, 630]);
        expect(data.length).toBeLessThan(300_000);
        expect((await tags(reader, html, "og:image:alt"))[0]).toBeTruthy();
        expect(await tags(reader, html, "twitter:card")).toEqual(["summary_large_image"]);
      });

      test(`a home screen icon is opaque and 180 wide: ${name}`, async ({
        reader,
        site,
        subsite,
      }) => {
        const address = { site, subsite }[host] + name;
        const icons = await tags(reader, await text(address), "apple-touch-icon");
        expect(icons).toHaveLength(1);
        // Colour type 2 has no transparency, which iOS would fill with black.
        expect(png(await bytes(new URL(icons[0], address).href))).toEqual([180, 180, 2]);
      });
    }

    test("llms.txt names every page and the documents", async ({ reader, site, subsite }) => {
      const home = { site, subsite }[host];
      for (const name of Object.keys(PAGES))
        expect(await tags(reader, await text(home + name), "describedby")).toEqual([
          SITE + "llms.txt",
        ]);
      const links = [...(await text(home + "llms.txt")).matchAll(/\]\(([^)]*)\)/g)].map(
        ([, link]) => link,
      );
      expect(links.filter((link) => link.startsWith(SITE))).toEqual(await sitemap(reader, home));
      const documents = links.filter((link) => link.startsWith(RAW));
      expect(documents.map((link) => link.slice(RAW.length))).toEqual(DOCUMENTS);
    });

    test("llms.txt has the commands of the page", async ({ reader, site, subsite }) => {
      const home = { site, subsite }[host];
      const listed = /```sh\n(.*?)```/s.exec(await text(home + "llms.txt"))![1];
      const shown = await reader.evaluate(
        (html) => {
          const page = new DOMParser().parseFromString(html, "text/html");
          return [...page.querySelectorAll("ol#cmds code")].map((code) => code.textContent!);
        },
        await text(home),
      );
      // The course and its folder are the reader's own, so the two may show different ones.
      const same = (lines: string[]) =>
        lines.map((line) => line.replace(/^(groundly index) .*/, "$1"));
      expect(shown.length).toBeGreaterThan(0);
      expect(same(listed.trimEnd().split("\n"))).toEqual(same(shown));
    });
  });
