/** The pinned scenes on every kind of screen: what is drawn, what is said and the way past. */
import type { Page } from "@playwright/test";

import { expect, fontsReady, scrollPage, test } from "./fixtures.ts";
import {
  type Frame,
  frames,
  labelsWhileScrolling,
  linesWhileScrolling,
  noteLabels,
  picture,
  span,
  untilDrawn,
} from "./scenes.ts";

const SCENES = Object.entries({
  "engineering.html": ["board", "run"],
  "research.html": ["pipeline"],
});
// A phone held upright with its toolbar showing, a laptop's low window, and a phone held sideways.
const PINNED = [
  [360, 512],
  [360, 560],
  [375, 553],
  [390, 664],
  [1280, 600],
];
const UNPINNED = [
  [320, 256],
  [320, 568],
  [844, 390],
];

const isPinned = (page: Page, scene: string) =>
  page.locator(`#${scene} .pin`).evaluate((pin) => getComputedStyle(pin).position === "sticky");

/** The labels one frame cuts at the canvas's edge or prints over each other. */
function faults({ width, height, labels }: Frame) {
  const seen = labels.filter(({ alpha }) => alpha >= 0.1);
  return seen.flatMap((one, i) => [
    ...(Math.min(one.left, one.top) < 0 || one.right > width || one.bottom > height
      ? [`${one.text} is cut`]
      : []),
    ...seen
      .slice(i + 1)
      .filter(
        (other) =>
          Math.min(one.right, other.right) > Math.max(one.left, other.left) &&
          Math.min(one.bottom, other.bottom) > Math.max(one.top, other.top),
      )
      .map((other) => `${one.text} meets ${other.text}`),
  ]);
}

for (const [address, scenes] of SCENES) {
  test(`a scene is drawn in a light colour: ${address}`, async ({ page, site }) => {
    await page.goto(site + address);
    for (const scene of scenes) {
      const canvas = page.locator(`#${scene} canvas`);
      await canvas.scrollIntoViewIfNeeded();
      await untilDrawn(page, canvas);
    }
  });

  for (const [width, height] of [...PINNED, ...UNPINNED])
    test(`every label is whole and readable: ${address} ${width}x${height}`, async ({
      openPage,
      site,
    }) => {
      const page = await openPage({ viewport: { width, height } });
      await noteLabels(page);
      await page.goto(site + address);
      await fontsReady(page);
      for (const scene of scenes) {
        const found = await labelsWhileScrolling(page, scene);
        expect([...new Set(found.flatMap(faults))]).toEqual([]);
        const shown = found.map(
          ({ labels }) => new Map(labels.map(({ text, alpha }) => [`${text} ${alpha}`, alpha])),
        );
        expect(shown.every(({ size }) => size > 0)).toBe(true);
        // A label that isn't fading is there to be read: from 0.55 it reaches 4.5:1.
        const faint = shown
          .slice(1)
          .flatMap((after, i) =>
            [...after].filter(([label, alpha]) => alpha < 0.55 && shown[i].has(label)),
          );
        expect(faint).toEqual([]);
      }
    });
}

test("a low phone tells every line beside a steady drawing", async ({ openPage, site }) => {
  const page = await openPage({ viewport: { width: 375, height: 553 } });
  await noteLabels(page);
  for (const [address, scenes] of SCENES) {
    await page.goto(site + address);
    for (const scene of scenes) {
      expect(await isPinned(page, scene)).toBe(true);
      const listed = await page.locator(`#${scene} .beats li`).allTextContents();
      expect(await linesWhileScrolling(page, scene)).toEqual(listed);
      // A screen reader gets the whole list, though only one line shows.
      await expect(page.locator(`#${scene}`).getByRole("listitem")).toHaveCount(listed.length);
      const found = await labelsWhileScrolling(page, scene);
      expect(new Set(found.map(({ height }) => height)).size).toBe(1);
    }
  }
});

/** Whether the canvas shows one picture wherever the page is scrolled to. */
async function isStill(page: Page, scene: string) {
  const [start] = await span(page, scene);
  const pictures = new Set<string>();
  for (const y of [start - 100, start + 100, start + 250]) {
    await scrollPage(page, y);
    await frames(page);
    pictures.add(await picture(page.locator(`#${scene} canvas`)));
  }
  return pictures.size === 1;
}

for (const [width, height] of UNPINNED)
  test(`a screen too small for a scene lists it: ${width}x${height}`, async ({
    openPage,
    site,
  }) => {
    const page = await openPage({ viewport: { width, height } });
    for (const [address, scenes] of SCENES) {
      await page.goto(site + address);
      for (const scene of scenes) {
        expect(await isPinned(page, scene)).toBe(false);
        expect((await page.locator(`#${scene} canvas`).boundingBox())!.height).toBe(520);
        const box = (await page.locator(`#${scene} .beats`).boundingBox())!;
        expect(Math.min(box.width, box.height)).toBeGreaterThan(200);
        await expect(page.locator(`#${scene} .beat`)).toBeHidden();
        await expect(page.locator(`#${scene} .way`)).toBeHidden();
        expect(await isStill(page, scene)).toBe(true);
      }
    }
  });

test("reduced motion stops a scene while the page is open", async ({ page, site }) => {
  await page.goto(site + "research.html");
  const [start, end] = await span(page, "pipeline");
  await scrollPage(page, start + (end - start) * 0.2);
  await frames(page);
  const canvas = page.locator("#pipeline canvas");
  const played = await picture(canvas);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await frames(page);
  const stopped = await picture(canvas);
  expect(stopped).not.toBe(played);
  expect(await isStill(page, "pipeline")).toBe(true);
  expect(await picture(canvas)).toBe(stopped);
});

// The heights a phone has with its toolbar showing and hidden.
for (const scene of ["board", "run"])
  for (const [width, low, high] of [
    [360, 512, 568],
    [360, 560, 660],
    [375, 553, 650],
    [390, 664, 764],
    [320, 460, 548],
    [844, 340, 390],
  ])
    test(`a phone's toolbar leaves the visitor in the scene: ${scene} ${width}x${low}-${high}`, async ({
      openPage,
      site,
    }) => {
      const page = await openPage({ viewport: { width, height: low } });
      await page.goto(site + "engineering.html");
      const [start, end] = await span(page, scene);
      await scrollPage(page, (start + end) / 2);
      const pinned = await isPinned(page, scene);
      for (const height of [high, low]) {
        await page.setViewportSize({ width, height });
        await frames(page);
        expect(await isPinned(page, scene)).toBe(pinned);
        const seen = await page.evaluate(
          () => document.elementFromPoint(innerWidth / 2, innerHeight / 2)!.closest("section")!.id,
        );
        expect(seen).toBe(scene);
      }
    });

for (const [width, height] of [
  [1440, 900],
  [390, 664],
])
  test(`a scene shows its place and a way past: ${width}x${height}`, async ({ openPage, site }) => {
    const page = await openPage({ viewport: { width, height } });
    await page.goto(site + "engineering.html#board");
    const place = page.locator("#board .way span[aria-hidden=true]");
    await expect(place).toHaveText("1 of 9");
    // The link lands where the scene is pinned, or its line would hang below the screen.
    const top = await page.locator("#board").evaluate((scene) => scene.getBoundingClientRect().top);
    expect(Math.abs(top)).toBeLessThanOrEqual(1);
    await expect(page.locator("#board .beat")).toBeInViewport({ ratio: 1 });
    const [start, end] = await span(page, "board");
    await scrollPage(page, start + (end - start) * 0.5);
    await expect(place).toHaveText("5 of 9");

    const skip = page.getByRole("link", { name: "Skip the scene “Four ways in, one core.”" });
    await expect(skip).toBeInViewport({ ratio: 1 });
    const box = (await skip.boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
    await skip.press("Enter");
    // The scene has gone behind the top bar, but for a little of its empty edge.
    const bar = (await page.locator("header").first().boundingBox())!.height;
    await page.waitForFunction((bar) => {
      const { bottom } = document.getElementById("board")!.getBoundingClientRect();
      return bottom >= bar && bottom < bar + 24;
    }, bar);
    await page.keyboard.press("Tab");
    expect(
      await page.evaluate(() => document.querySelector("#board")!.contains(document.activeElement)),
    ).toBe(false);
  });
