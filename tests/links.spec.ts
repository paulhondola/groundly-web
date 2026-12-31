/** Every link between the three pages, at the root and under a sub-folder. */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Page } from "@playwright/test";

import { HOSTS, WEBSITE, test as base, expect, fontsReady, scrollPage } from "./fixtures.ts";

declare global {
  interface Window {
    fading?: (string | null)[];
    seen: number[];
  }
}

const PAGES: Record<string, string> = {
  "index.html": "Pick up where",
  "research.html": "Swap a stage",
  "engineering.html": "Every request",
};

for (const host of HOSTS)
  base(`every link inside the site works: ${host}`, async ({ page, site, subsite }) => {
    const home = { site, subsite }[host];
    for (const start of Object.keys(PAGES)) {
      await page.goto(home + start);
      const links = new Set(
        await page
          .locator("a[href]")
          .evaluateAll((all) => all.map((a) => (a as HTMLAnchorElement).href)),
      );
      const inside = [...links].filter((link) => link.startsWith(home)).toSorted();
      const elsewhere = [...links].filter((link) => !link.startsWith(home));
      expect(elsewhere.filter((link) => link.includes("127.0.0.1"))).toEqual([]);
      const reached = inside.map((link) => link.split("#")[0]);
      for (const name of Object.keys(PAGES))
        if (name !== start) expect(reached).toContain(home + name);
      for (const link of inside) {
        const [name, target] = link.slice(home.length).split("#");
        await page.goto(home + name);
        expect(Object.keys(PAGES)).toContain(name);
        await expect(page.locator("h1")).toContainText(PAGES[name]);
        if (target) await expect(page.locator(`#${target}`)).toHaveCount(1);
      }
    }
  });

for (const bar of ["header", "footer"])
  base(`the top bar and the footer change pages: ${bar}`, async ({ page, site }) => {
    await page.goto(site + "index.html");
    for (const [name, address] of [
      ["Research", "research.html"],
      ["Engineering", "engineering.html"],
      ["Study", "index.html"],
    ]) {
      await page.locator(bar).getByRole("link", { name, exact: true }).click();
      await expect(page.locator("h1")).toContainText(PAGES[address]);
    }
  });

for (const reducedMotion of ["no-preference", "reduce"] as const)
  base(`changing pages fades around the top bar: ${reducedMotion}`, async ({ openPage, site }) => {
    const page = await openPage({ reducedMotion });
    await page.addInitScript(() =>
      addEventListener("pagereveal", async (event) => {
        await (event as PageRevealEvent).viewTransition?.ready;
        window.fading = document
          .getAnimations()
          .map((each) => (each.effect as KeyframeEffect).pseudoElement);
      }),
    );
    await page.goto(site + "index.html");
    await page.locator("header").getByRole("link", { name: "Research" }).click();
    await expect(page.locator("h1")).toContainText(PAGES["research.html"]);
    await page.waitForFunction(() => window.fading);
    const fading = await page.evaluate(() => window.fading!);
    for (const part of ["::view-transition-new(root)", "::view-transition-new(top-bar)"])
      expect(fading.includes(part)).toBe(reducedMotion === "no-preference");
  });

for (const [name, lands] of [
  ["Try a question", "index.html#practice"],
  ["Install Groundly", "index.html#start"],
  ["Set it up for your own course", "index.html#start"],
  ["See the results", "research.html#results"],
  ["Follow a request", "engineering.html#board"],
])
  base(`the main buttons answer the mouse: ${name}`, async ({ page, site }) => {
    const [address, target] = lands.split("#");
    await page.goto(site + address);
    await page.getByRole("link", { name }).click();
    await expect(page).toHaveURL(site + lands);
    await expect(page.locator(`#${target}`).locator("h2").first()).toBeInViewport();
  });

for (const name of Object.keys(PAGES))
  base(`the top bar leads to the commands: ${name}`, async ({ page, site }) => {
    await page.goto(site + name);
    await page.locator("header").getByRole("link", { name: "Install", exact: true }).click();
    await expect(page).toHaveURL(`${site}${name}#start`);
    await expect(page.locator("#cmds")).toBeInViewport();
  });

for (const width of [320, 390, 480, 481, 600, 601, 680, 681, 768, 800, 801, 900, 1000, 1440])
  base(`the top bar fits: ${width}`, async ({ openPage, site }) => {
    const page = await openPage({ viewport: { width, height: 800 } });
    await page.goto(site + "index.html");
    await fontsReady(page);
    const links = page.locator("header a");
    const boxes = await links.evaluateAll((all) =>
      all
        .map((a) => a.getBoundingClientRect())
        .filter((box) => box.width)
        .map(({ left, right, height }) => ({ left, right, height })),
    );
    const [logo, github] = [boxes[0], boxes.at(-1)!];
    expect(logo.left).toBeGreaterThanOrEqual(0);
    expect(github.right).toBeLessThanOrEqual(width);
    for (const [i, box] of boxes.entries()) {
      if (i) expect(boxes[i - 1].right).toBeLessThanOrEqual(box.left);
      expect(box.height, "a link is small").toBeGreaterThanOrEqual(44);
      expect(box.height, "a link wraps").toBeLessThanOrEqual(64);
    }
    const squeezed = await links.evaluateAll(
      (all) => all.filter((a) => a.scrollWidth > a.clientWidth + 1).length,
    );
    expect(squeezed).toBe(0);
    await expect(page.locator("header .install")).toBeVisible({ visible: width > 800 });
    for (const { left, right } of [logo, github]) expect(right - left).toBeGreaterThanOrEqual(44);
    expect(await page.locator("header").evaluate((bar) => (bar as HTMLElement).offsetHeight)).toBe(
      65,
    );
  });

base("the footer links suit a thumb", async ({ openPage, site }) => {
  const page = await openPage({ viewport: { width: 390, height: 844 } });
  await page.goto(site + "index.html");
  const links = await page.locator("footer a").all();
  expect(links.length).toBeGreaterThan(0);
  for (const link of links) expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
});

for (const address of ["nothing", "no/such/page.html"])
  for (const host of HOSTS)
    base(
      `a wrong address leads to the study page: ${host} ${address}`,
      async ({ page, problems, site, subsite }) => {
        const response = await page.goto({ site, subsite }[host] + address);
        expect(response!.status()).toBe(404);
        await expect(page).toHaveTitle("Groundly: page not found");
        await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
        problems.length = 0; // the browser logs the 404
        await page.getByRole("link", { name: "Go to the study page" }).click();
        await expect(page.locator("h1")).toContainText(PAGES["index.html"]);
      },
    );

base("a page that fails to load says so and reloads", async ({ page, site, problems }) => {
  // The page's own script: nodes 0 and 1 are the layout and the error page.
  const own = /\/nodes\/(?![01]\.)\d+\.[^/]*\.js$/;
  await page.route(own, (route) => route.abort());
  await page.goto(site + "research.html");
  await expect(
    page.getByRole("heading", { name: "This page didn’t finish loading" }),
  ).toBeVisible();
  await expect(page).toHaveTitle("Groundly: page didn’t load");
  await expect(page.getByText("Page not found")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Go to the study page" })).toBeVisible();
  problems.length = 0; // the browser logs the failed script
  await page.unroute(own);
  await page.getByRole("button", { name: "Reload the page" }).click();
  await expect(page.locator("h1")).toContainText(PAGES["research.html"]);
});

base("every page links to the source at the same commit", () => {
  const html = Object.keys(PAGES).map((name) => readFileSync(join(WEBSITE, "build", name), "utf8"));
  const commits = [
    ...html.join("").matchAll(/github\.com\/paulhondola\/groundly\/blob\/([^/]+)\//g),
  ].map(([, commit]) => commit);
  expect(commits.length).toBeGreaterThan(10);
  expect(new Set(commits).size).toBe(1);
  expect(commits[0]).toMatch(/^[0-9a-f]{40}$/);
});

/** One visitor on the Study page, and the script requests that can be held back. */
class Visit {
  #held = Promise.withResolvers<void>();

  constructor(
    readonly page: Page,
    readonly home: string,
  ) {
    this.#held.resolve();
  }

  hold() {
    this.#held = Promise.withResolvers<void>();
  }

  async start({ address = "index.html", at = 0, held = true } = {}) {
    await this.page.addInitScript(() => {
      // Every scrollY the page has, frame by frame.
      window.seen = [];
      (function frame() {
        if (document.documentElement) window.seen.push(scrollY);
        requestAnimationFrame(frame);
      })();
    });
    if (held)
      // A route turns the browser's cache off.
      await this.page.route("**/*.js", async (route) => {
        await this.#held.promise;
        await route.continue();
      });
    await this.page.goto(this.home + address);
    await fontsReady(this.page);
    await this.settled();
    if (at) await scrollPage(this.page, at);
    // A frame or two, so the place is recorded.
    await this.page.waitForTimeout(100);
  }

  settled() {
    return expect(this.page.locator("html.settled")).toHaveCount(1);
  }

  y() {
    return this.page.evaluate(() => scrollY);
  }

  follow(selector: string) {
    // Playwright's own click scrolls the page first.
    return this.page
      .locator(selector)
      .first()
      .evaluate((link) => (link as HTMLElement).click());
  }

  async research() {
    await this.follow("header a[href='research.html']");
    await this.page.waitForURL(this.home + "research.html");
  }

  /** Waits until the page stands elsewhere than before and stays there for 200 ms. */
  async glided(before: number) {
    await this.page.waitForFunction((before) => scrollY !== before, before);
    for (let last = NaN; ;) {
      const now = await this.y();
      if (now === last) return now;
      last = now;
      await this.page.waitForTimeout(200);
    }
  }

  /** Lets the held scripts go, a while after the last step. */
  async release() {
    await this.page.waitForTimeout(600);
    this.#held.resolve();
    await this.page.waitForLoadState("load");
    await this.page.waitForTimeout(400);
  }

  /** Reload, or Research and Back, with the scripts held back. */
  async again(how: How) {
    if (how === "Back") await this.research();
    this.hold();
    const waitUntil = "commit";
    if (how === "Back") {
      await this.page.goBack({ waitUntil });
      await this.page.waitForURL(this.home + "index.html", { waitUntil });
    } else await this.page.reload({ waitUntil });
  }
}

type How = "Reload" | "Back";
const WAYS: How[] = ["Reload", "Back"];

const test = base.extend<{ visit: Visit }>({
  visit: async ({ page, site }, use) => use(new Visit(page, site)),
});

const stands = (page: Page, at: number) => page.waitForFunction((at) => scrollY === at, at);

for (const how of WAYS) {
  test(`${how} keeps the place`, async ({ page, visit }) => {
    await visit.start({ at: 3000 });
    expect(await visit.y()).toBe(3000);
    await visit.again(how);
    await stands(page, 3000);
    await visit.release();
    expect(await visit.y()).toBe(3000);
    // Without a cache Chromium can show another place, above 3000, until the fonts are there.
    const seen = await page.evaluate(() => window.seen);
    expect(seen.filter((y) => 0 < y && y < 3000)).toEqual([]);
  });

  test(`${how} leaves a visitor who scrolls alone`, async ({ page, visit }) => {
    await visit.start({ at: 3000 });
    await visit.again(how);
    await stands(page, 3000);
    await page.mouse.move(700, 450);
    await page.mouse.wheel(0, 500);
    await stands(page, 3500);
    await visit.release();
    expect(await visit.y()).toBe(3500);
  });

  test(`${how} at an address with a section keeps the place`, async ({ page, site, visit }) => {
    await visit.start({ address: "index.html#practice", held: false });
    const stopped = await visit.glided(0);
    await scrollPage(page, 4000);
    await page.waitForTimeout(100);
    await page.evaluate(() => {
      window.seen.length = 0;
    });
    if (how === "Back") {
      await visit.research();
      await page.goBack();
      await page.waitForURL(site + "index.html#practice");
    } else await page.reload();
    await visit.settled();
    await page.waitForTimeout(600);
    expect(await visit.y()).toBe(4000);
    expect(await page.evaluate(() => window.seen)).not.toContain(stopped);
  });
}

test("Reload leaves a visitor at the top alone", async ({ page, visit }) => {
  await visit.start({ at: 3000 });
  await visit.again("Reload");
  await stands(page, 3000);
  await page.mouse.move(700, 450);
  await page.mouse.wheel(0, -5000);
  await stands(page, 0);
  await visit.release();
  expect(await visit.y()).toBe(0);
});

for (const journey of ["Back", "Research and Back twice"])
  test(`Back from a link on the page keeps the place: ${journey}`, async ({
    page,
    site,
    visit,
  }) => {
    await visit.start({ at: 3000 });
    const before = await visit.y();
    await visit.follow("a[href='#practice']");
    await visit.glided(before);
    if (journey === "Back") {
      await page.goBack();
      await page.waitForURL(site + "index.html");
    } else {
      const waitUntil = "commit";
      await visit.research();
      visit.hold();
      await page.goBack({ waitUntil });
      await page.waitForURL(site + "index.html#practice", { waitUntil });
      // Chromium refuses the next step until this page has taken over, a moment after the commit.
      await visit.y();
      await page.goBack({ waitUntil });
      await page.waitForURL(site + "index.html", { waitUntil });
      await visit.release();
    }
    await stands(page, 3000);
    await page.waitForTimeout(400);
    expect(await visit.y()).toBe(3000);
  });
