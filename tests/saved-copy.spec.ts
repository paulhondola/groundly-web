/** After the first visit, the pages open from the copy the browser keeps. */
import { cpSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { Page } from "@playwright/test";

import { ARRIVED, apart, first, follow, last, recordDots } from "./arrival.ts";
import { WEBSITE, test as base, expect } from "./fixtures.ts";
import { STORY, untilDrawn } from "./scenes.ts";
import { serve } from "./serve.ts";

declare global {
  interface Window {
    asked: number;
  }
}

const LEFT_OUT = ["share.png", "llms.txt", "sitemap.xml", "swarm.html", "swarm"];
const PAGES = ["index.html", "research.html", "engineering.html"];

/** Waits until the worker answers for the page, and returns the names of its copies. */
const inCharge = (page: Page) =>
  page.evaluate(async () => {
    for (const start = Date.now(); !navigator.serviceWorker.controller;) {
      if (Date.now() - start > 10_000) throw new Error("no worker took charge");
      await new Promise((next) => setTimeout(next, 20));
    }
    // Past the page's own look for a new build, which could find the one a test publishes next.
    await (await navigator.serviceWorker.ready).update();
    return caches.keys();
  });

const openAnotherCache = (page: Page) =>
  page.evaluate(async () => {
    await caches.open("another-site");
  });

const copiesBecome = (page: Page, names: string[]) =>
  expect
    .poll(async () => (await page.evaluate(() => caches.keys())).toSorted(), { timeout: 10_000 })
    .toEqual(names.toSorted());

/** Waits until the worker of this build is in charge, not only downloading. */
const takenOver = (page: Page, name: string) =>
  expect
    .poll(
      () =>
        page.evaluate(async () => {
          // The copies first: a copy that is there while no worker is on its way in is a finished one.
          const copies = await caches.keys();
          const { active, installing, waiting } =
            (await navigator.serviceWorker.getRegistration())!;
          return active?.state === "activated" && !installing && !waiting ? copies : [];
        }),
      { timeout: 10_000 },
    )
    .toContain(`groundly-web-${name}`);

/** A copy of the site, its address, and a way to publish a build of it called name. */
class Published {
  readonly folder = join(mkdtempSync(join(tmpdir(), "groundly-web-")), "site");
  readonly host;
  #name: string;
  #files = "immutable";

  constructor() {
    cpSync(join(WEBSITE, "build"), this.folder, { recursive: true });
    this.#name = this.version;
    this.host = serve(this.folder, { maxAge: 600 });
  }

  get home() {
    return this.host.url;
  }

  get version(): string {
    return JSON.parse(this.read("_app/version.json")).version;
  }

  read(file: string) {
    return readFileSync(join(this.folder, file), "utf8");
  }

  write(file: string, text: string) {
    writeFileSync(join(this.folder, file), text);
  }

  /** Every hashed file gets another address, and the old addresses are gone. */
  publish(name: string) {
    renameSync(join(this.folder, "_app", this.#files), join(this.folder, "_app", name));
    for (const file of [...PAGES, "service-worker.js"]) {
      const text = this.read(file);
      expect(text).toContain(this.#name);
      this.write(
        file,
        text.replaceAll(this.#name, name).replaceAll(`_app/${this.#files}/`, `_app/${name}/`),
      );
    }
    this.#name = this.#files = name;
  }
}

const test = base.extend<{ visitor: Page; published: Published }>({
  visitor: async ({ openPage }, use) => use(await openPage({ serviceWorkers: "allow" })),
  published: async ({}, use) => {
    const published = new Published();
    await use(published);
    await published.host.stop();
    rmSync(join(published.folder, ".."), { recursive: true });
  },
});

for (const [folder, prefix] of [
  ["build", ""],
  ["build-sub", "/groundly-web"],
])
  test(`every page opens without a server: ${folder}`, async ({ visitor }) => {
    const host = serve(join(WEBSITE, folder), { prefix });
    const home = host.url;
    await visitor.goto(home);
    const [copy, ...others] = await inCharge(visitor);
    expect(others).toEqual([]);
    const saved = await visitor.evaluate(async (copy) => {
      const files = await (await caches.open(copy)).keys();
      return files.map(({ url }) => url.split("/").at(-1)!);
    }, copy);
    expect(saved.length).toBeGreaterThan(PAGES.length);
    expect(saved.filter((name) => LEFT_OUT.includes(name))).toEqual([]);
    await host.stop();
    for (const [address, title] of [
      ["", "Groundly"],
      ["index.html", "Groundly"],
      ["index.html?a=1#start", "Groundly"],
      ["?a=1", "Groundly"],
      ["research.html", "Groundly research"],
      ["engineering.html", "Groundly engineering"],
    ]) {
      await visitor.goto(home + address);
      await expect(visitor).toHaveTitle(title);
      await untilDrawn(visitor, visitor.locator(STORY).first());
    }
  });

test("an unknown address is still not found", async ({ visitor, site, problems }) => {
  await visitor.goto(site);
  await inCharge(visitor);
  const answer = await visitor.goto(site + "nothing.html");
  expect(answer!.status()).toBe(404);
  await expect(visitor.locator("h1")).toHaveText("Page not found");
  problems.length = 0; // the 404 is expected
});

test("the dots still carry over", async ({ visitor, site }) => {
  await recordDots(visitor);
  await visitor.goto(site + "index.html");
  await inCharge(visitor);
  await first(visitor);
  await visitor.waitForTimeout(ARRIVED);
  expect(apart(await follow(visitor, "Research"), await last(visitor))).toBeLessThan(1);
});

test("a new build replaces the copy", async ({ visitor, published }) => {
  await visitor.goto(published.home);
  let before = await inCharge(visitor);
  expect(before).toHaveLength(1);
  await openAnotherCache(visitor);
  for (const name of ["second", "third"]) {
    published.publish(name);
    await visitor.goto(published.home); // may still be the old one, and fetches the new one
    await takenOver(visitor, name);
    // The copy before stays for the pages that are still loading. Older ones go.
    await copiesBecome(visitor, ["another-site", `groundly-web-${name}`, ...before]);
    await visitor.goto(published.home);
    expect(await visitor.content()).toContain(`_app/${name}/`);
    before = [`groundly-web-${name}`];
  }
});

// The new copy can take over between an old page and the files it asks for.
test("a page still loading gets the files of its build", async ({ visitor, published }) => {
  await visitor.goto(published.home);
  await inCharge(visitor);
  const styles = await visitor.evaluate(
    () => document.querySelector<HTMLLinkElement>("link[rel=stylesheet]")!.href,
  );
  published.publish("second");
  await visitor.goto(published.home);
  await visitor.waitForFunction(() => navigator.serviceWorker.controller);
  expect(await visitor.content(), "the old page was expected").not.toContain("_app/second/");
  await takenOver(visitor, "second");
  // Past the browser's own cache, which would hide a missing file for ten minutes.
  const status = await visitor.evaluate(
    async (file) => (await fetch(file, { cache: "no-store" })).status,
    styles,
  );
  expect(status).toBe(200);
});

/** Publishes a build that spoil then damages, and expects the copy before to stay alone. */
async function refused(visitor: Page, published: Published, spoil: () => void) {
  await visitor.goto(published.home);
  const old = await inCharge(visitor);
  expect(old).toHaveLength(1);
  spoil();
  const state = await visitor.evaluate(async () => {
    const site = (await navigator.serviceWorker.getRegistration())!;
    const found = new Promise<ServiceWorker>((done) =>
      site.addEventListener("updatefound", () => done(site.installing!), { once: true }),
    );
    await site.update();
    const worker = await found;
    while (!["activated", "redundant"].includes(worker.state))
      await new Promise((next) => setTimeout(next, 20));
    return worker.state;
  });
  expect(state).toBe("redundant");
  await copiesBecome(visitor, old);
}

// As when a publish is caught half-way. Only the version tells the page from a new one.
test("a page from another build changes nothing", async ({ visitor, published }) => {
  await refused(visitor, published, () => {
    const worker = published.read("service-worker.js");
    published.write("service-worker.js", worker.replaceAll(published.version, "second"));
  });
});

test("a failed download changes nothing", async ({ visitor, published, problems }) => {
  await refused(visitor, published, () => {
    published.publish("second");
    renameSync(join(published.folder, "mark.svg"), join(published.folder, "gone.svg"));
  });
  problems.length = 0; // the 404 is expected
});

// The browser asks by itself too, but not while the moving dots keep a slow machine busy.
test("an open page asks for the new build", async ({ visitor, site }) => {
  await visitor.addInitScript(() => {
    const { update } = ServiceWorkerRegistration.prototype;
    window.asked = 0;
    ServiceWorkerRegistration.prototype.update = function () {
      window.asked += 1;
      return update.call(this);
    };
  });
  await visitor.goto(site);
  await inCharge(visitor);
  await visitor.goto(site + "research.html");
  await visitor.waitForFunction(() => window.asked === 1);
});

test("broken storage leaves the network", async ({ visitor, published }) => {
  const broken = `
self.addEventListener("activate", () => {
  CacheStorage.prototype.open = CacheStorage.prototype.match = async () => {
    throw new Error("broken");
  };
});`;
  published.write("service-worker.js", published.read("service-worker.js") + broken);
  await visitor.goto(published.home);
  await inCharge(visitor);
  await visitor.goto(published.home + "research.html");
  await expect(visitor).toHaveTitle("Groundly research");
});

test("the copy can be retired", async ({ visitor, published }) => {
  await visitor.goto(published.home);
  await inCharge(visitor);
  await openAnotherCache(visitor);
  // As built: its one import only gives self a type.
  const retire = readFileSync(join(WEBSITE, "src/service-worker/retire.ts"), "utf8");
  published.write("service-worker.js", retire.replace(/^import .*/gm, ""));
  await visitor.goto(published.home);
  await copiesBecome(visitor, ["another-site"]);
  await expect
    .poll(
      () => visitor.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length),
      { timeout: 10_000 },
    )
    .toBe(0);
});
