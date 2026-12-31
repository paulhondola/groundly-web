/** The dots of a page's story gather when it opens, out of the page before or out of a scatter. */
import type { Page } from "@playwright/test";

import {
  ARRIVED,
  type Dot,
  TITLES,
  apart,
  distance,
  first,
  follow,
  last,
  middle,
  recordDots,
} from "./arrival.ts";
import { test as base, expect, near } from "./fixtures.ts";
import { STORY, untilDrawn } from "./scenes.ts";

type Recorded = {
  recorded: Page;
  /** The first picture an address shows with reduced motion: the finished shape. */
  finished: (address: string) => Promise<Dot[]>;
};

const test = base.extend<Recorded>({
  recorded: async ({ page }, use) => {
    await recordDots(page);
    await use(page);
  },
  finished: async ({ openPage, site }, use) =>
    use(async (address) => {
      const page = await openPage({ reducedMotion: "reduce" });
      await recordDots(page);
      await page.goto(site + address);
      return first(page);
    }),
});

const atReveal = (page: Page) => page.evaluate(() => window.atReveal);

test("a link carries the dots over", async ({ recorded, site }) => {
  await recorded.goto(site + "index.html");
  for (const name of ["Research", "Engineering"] as const) {
    await recorded.waitForTimeout(ARRIVED);
    const opened = await follow(recorded, name);
    expect(apart(opened, await last(recorded))).toBeLessThan(1);
  }
});

// Its scripts run later. Without the dots, the stage would be empty until then.
test("the dots are there when the page first shows", async ({ recorded, site }) => {
  await recorded.goto(site + "index.html");
  expect(await atReveal(recorded)).toBe(0);
  for (const name of ["Research", "Engineering"] as const) {
    await recorded.waitForTimeout(ARRIVED);
    const opened = await follow(recorded, name);
    expect(await atReveal(recorded)).toBe(3000);
    expect(await recorded.evaluate(() => window.litAtReveal)).toBe(true);
    expect(apart(await recorded.evaluate(() => window.early), opened)).toBeLessThan(0.01);
  }
  await recorded.reload();
  await first(recorded);
  expect(await atReveal(recorded)).toBe(0);
});

test("a first visit starts scattered", async ({ recorded, site, finished }) => {
  const shape = await finished("index.html");
  await recorded.goto(site + "index.html");
  expect(apart(await first(recorded), shape)).toBeGreaterThan(40);
  await recorded.waitForTimeout(ARRIVED);
  // The orb turns, so its dots can't be compared one by one, but its size can.
  const centre = middle(shape);
  const reach = (dots: Dot[]) => Math.max(...dots.map((dot) => distance(dot, centre)));
  const latest = await recorded.evaluate(() => window.latest!);
  expect(latest).toHaveLength(3000);
  expect(reach(latest)).toBeLessThan(reach(shape) + 10);
});

test("a reload starts scattered", async ({ recorded, site }) => {
  await recorded.goto(site + "index.html");
  await follow(recorded, "Research");
  await recorded.waitForTimeout(ARRIVED);
  await recorded.reload();
  expect(apart(await first(recorded), await last(recorded))).toBeGreaterThan(40);
});

test("another site starts scattered", async ({ recorded, site, subsite, finished }) => {
  await recorded.goto(site + "index.html");
  await recorded.waitForTimeout(ARRIVED);
  await recorded.goto(subsite + "index.html");
  await recorded.evaluate((address) => {
    location.href = address;
  }, site + "research.html");
  await recorded.waitForURL(site + "research.html");
  const opened = await first(recorded);
  expect(await atReveal(recorded)).toBe(0);
  expect(apart(opened, await last(recorded))).toBeGreaterThan(40);
  expect(apart(opened, await finished("research.html"))).toBeGreaterThan(40);
});

// The page it left is the one it was first opened from, so only the way it opened tells them apart.
test("Back starts scattered", async ({ recorded, site }) => {
  await recorded.goto(site + "index.html");
  for (const name of ["Research", "Study"] as const) {
    await follow(recorded, name);
    await recorded.waitForTimeout(ARRIVED);
  }
  await recorded.goBack();
  await expect(recorded.locator("h1")).toContainText(TITLES.Research);
  expect(apart(await first(recorded), await last(recorded))).toBeGreaterThan(40);
  expect(await atReveal(recorded)).toBe(0);
});

test("dots from a while ago are not used", async ({ recorded, site }) => {
  await recorded.goto(site + "index.html");
  await recorded.waitForTimeout(ARRIVED);
  await recorded.addInitScript(() => {
    const now = Date.now;
    Date.now = () => now() + 10_000;
  });
  expect(apart(await follow(recorded, "Research"), await last(recorded))).toBeGreaterThan(40);
  expect(await atReveal(recorded)).toBe(0);
});

// As when a tablet is turned: a page decides its number of dots once, by its width.
for (const [before, after] of [
  [1180, 820],
  [820, 1180],
])
  test(`a page with another number of dots starts scattered: ${before} to ${after}`, async ({
    recorded,
    site,
  }) => {
    await recorded.setViewportSize({ width: before, height: 900 });
    await recorded.goto(site + "index.html");
    await recorded.waitForTimeout(ARRIVED);
    await recorded.setViewportSize({ width: after, height: 900 });
    await recorded.waitForTimeout(500);
    const opened = await follow(recorded, "Research");
    expect(opened.length).not.toBe((await last(recorded)).length);
    expect(await atReveal(recorded)).toBe(0);
  });

// Two pages in between open and close with their stories off screen.
test("dots no story took are not used later", async ({ recorded, site }) => {
  await recorded.goto(site + "index.html");
  await recorded.waitForTimeout(ARRIVED);
  const left = await recorded.evaluate(() => window.latest!);
  for (const address of ["research.html#results", "index.html#start"]) {
    await recorded.evaluate((address) => {
      location.href = address;
    }, site + address);
    await recorded.waitForURL(site + address);
    await first(recorded);
    await recorded.waitForTimeout(500); // clicks do nothing until the fade ends
  }
  expect(apart(await follow(recorded, "Research"), left)).toBeGreaterThan(40);
  expect(await atReveal(recorded)).toBe(0);
});

// Halfway between the two stories, or with the last px of the first one still showing.
for (const showing of [0, 50])
  test(`leaving without the shape on screen starts scattered: ${showing} px showing`, async ({
    recorded,
    site,
    finished,
  }) => {
    await recorded.goto(site + "index.html");
    await recorded.waitForTimeout(ARRIVED);
    const boxes = await recorded.evaluate((showing) => {
      const boxes = () =>
        [...document.querySelectorAll(".story")].map((story) => story.getBoundingClientRect());
      const [one, two] = boxes();
      const between = scrollY + (one.bottom + two.top - innerHeight) / 2;
      const top = showing ? scrollY + one.bottom - showing : between;
      scrollTo({ top, behavior: "instant" });
      return boxes().map(({ top, bottom }) => ({ top, bottom }));
    }, showing);
    if (showing) near(boxes[0].bottom, showing, 1);
    else expect(boxes[0].bottom).toBeLessThan(0);
    expect(boxes[1].top).toBeGreaterThan(900);
    await recorded.waitForTimeout(500);
    const opened = await follow(recorded, "Research");
    expect(apart(opened, await last(recorded))).toBeGreaterThan(40);
    expect(apart(opened, await finished("research.html"))).toBeGreaterThan(40);
  });

// Back can restore a page from memory. This browser never does, so the events are sent by hand.
test("dots saved before Back are not used", async ({ recorded, site, finished }) => {
  await recorded.goto(site + "index.html");
  await recorded.waitForTimeout(ARRIVED);
  const left = await recorded.evaluate(() => {
    const dots = [...window.latest!];
    dispatchEvent(new PageTransitionEvent("pagehide", { persisted: true }));
    dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
    const [one, two] = [...document.querySelectorAll(".story")].map((story) =>
      story.getBoundingClientRect(),
    );
    scrollTo({ top: scrollY + (one.bottom + two.top - innerHeight) / 2, behavior: "instant" });
    return dots;
  });
  await recorded.waitForTimeout(500);
  const opened = await follow(recorded, "Research");
  expect(apart(opened, left)).toBeGreaterThan(40);
  expect(apart(opened, await finished("research.html"))).toBeGreaterThan(40);
});

test("a story off screen does not arrive", async ({ recorded, site, finished }) => {
  await recorded.goto(site + "research.html#results");
  // With reduced motion the page is shorter, so its story is elsewhere: compare the shapes alone.
  const shape = (dots: Dot[]) => {
    const [left, top] = middle(dots);
    return dots.map(([x, y]) => [x - left, y - top]);
  };
  const opened = shape(await first(recorded));
  expect(apart(opened, shape(await finished("research.html#results")))).toBeLessThan(15);
});

test("reduced motion has no arrival", async ({ openPage, site, finished }) => {
  const page = await openPage({ reducedMotion: "reduce" });
  await recordDots(page);
  await page.goto(site + "index.html");
  await first(page);
  const opened = await follow(page, "Research");
  expect(apart(opened, await finished("research.html"))).toBeLessThan(0.01);
  expect(await atReveal(page)).toBe(0);
});

// No recorder here, because it needs storage itself.
test("blocked storage is no error", async ({ page, site }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "sessionStorage", {
      get() {
        throw new DOMException("blocked", "SecurityError");
      },
    });
  });
  await page.goto(site + "index.html");
  await untilDrawn(page, page.locator(STORY).first());
  await page.locator("header").getByRole("link", { name: "Research", exact: true }).click();
  await expect(page.locator("h1")).toContainText(TITLES.Research);
  await untilDrawn(page, page.locator(STORY).first());
});
