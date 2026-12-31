/** The catalogue of swarm objects, at /swarm. */
import type { Locator, Page } from "@playwright/test";

import { HOSTS, expect, test } from "./fixtures.ts";
import { picture, untilDrawn } from "./scenes.ts";

const NAMES = [
  "Orb",
  "Book",
  "Ranked rows",
  "Plug",
  "Topic map",
  "Question mark",
  "Check mark",
  "Dome",
  "Joined boxes",
  "Play button",
  "Phone and orb",
  "One book, many",
  "Pipeline",
  "Scanned page",
  "Memory",
];

/** What a canvas shows, once the swarm has drawn on it. */
async function drawnPicture(page: Page, canvas: Locator) {
  await canvas.scrollIntoViewIfNeeded();
  await untilDrawn(page, canvas);
  return picture(canvas);
}

const changes = (canvas: Locator, before: string) =>
  expect.poll(() => picture(canvas), { timeout: 30_000 }).not.toBe(before);

test("every object can be picked", async ({ page, site }) => {
  await page.goto(site + "swarm.html");
  const buttons = page.getByRole("group", { name: "Object" }).getByRole("button");
  await expect(buttons).toHaveText(NAMES);
  const pressed = page.locator("#pick [aria-pressed=true]");
  await expect(pressed).toHaveText(["Orb"]);
  await buttons.getByText("Book", { exact: true }).click();
  await expect(pressed).toHaveText(["Book"]);
  await expect(page.locator("#name")).toHaveText("Index: book");
  await expect(page.locator("#says")).toHaveText(
    "groundly index apd ~/Courses/parallel-algorithms",
  );
});

test("the agent can be changed", async ({ openPage, site }) => {
  const page = await openPage({ reducedMotion: "reduce" }); // so that only a choice changes the picture
  await page.goto(site + "swarm.html");
  const stage = page.locator("#stage");
  const objects = page.getByRole("group", { name: "Object" });
  const agents = page.getByRole("group", { name: "Agent drawn as" });
  const orb = await drawnPicture(page, stage);
  await expect(agents).toHaveCount(0);
  await objects.getByRole("button", { name: "Plug" }).click();
  await changes(stage, orb);
  const plug = await picture(stage);
  await agents.getByRole("button", { name: "Helper" }).click();
  await changes(stage, plug);
  await objects.getByRole("button", { name: "Dome" }).click();
  await expect(agents.locator("[aria-pressed=true]")).toHaveText(["Helper"]);
});

test("reduced motion starts paused", async ({ openPage, site }) => {
  const page = await openPage({ reducedMotion: "reduce" });
  await page.goto(site + "swarm.html");
  const button = page.locator("#pause");
  await expect(button).toHaveText("Play motion");
  const stage = page.locator("#stage");
  const before = await drawnPicture(page, stage);
  await page.waitForTimeout(300);
  expect(await picture(stage)).toBe(before);
  await button.click();
  await expect(button).toHaveText("Pause motion");
  await changes(stage, before);
});

for (const host of HOSTS)
  test(`search engines are told to skip it: ${host}`, async ({ page, site, subsite }) => {
    await page.goto({ site, subsite }[host] + "swarm.html");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex");
  });
