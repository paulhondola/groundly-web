/** The Engineering page: its two pinned scenes, the modules, the code excerpt and the tables. */
import type { Page } from "@playwright/test";

import recorded from "../recorded/engineering.json";
import { COMMANDS, tabTo } from "./commands.ts";
import { test as base, expect, fontsReady, near } from "./fixtures.ts";
import { linesWhileScrolling } from "./scenes.ts";

const LINES = Object.entries(recorded).map(
  ([name, { beats }]) => [name, beats.map(([, line]) => line as string)] as const,
);
const MODULES = [
  "subjects",
  "indexing",
  "retrieval",
  "jobs",
  "grounding",
  "runs",
  "practice",
  "sharing",
  "system",
];

const test = base.extend<{ engineering: Page }>({
  engineering: async ({ page, site }, use) => {
    await page.goto(site + "engineering.html");
    await fontsReady(page);
    await use(page);
  },
});

test("only the parts not built yet are marked planned", async ({ engineering }) => {
  await expect(engineering.locator(".planned")).toHaveCount(2);
  await expect(engineering.locator("#board-planned")).toHaveText(
    "Planned The phone and the memory service.",
  );
  for (const name of ["The agent Planned", "Seatbelt on macOS, bubblewrap on Linux"])
    await expect(engineering.getByRole("cell", { name, exact: true })).toBeVisible();
  await expect(engineering.locator('meta[name="description"]')).toHaveAttribute(
    "content",
    /and agents that run sealed in a sandbox/,
  );
});

test("the page says which key the agent never holds", async ({ engineering }) => {
  await expect(engineering.locator("#run h2")).toHaveText("An agent that never holds the run key.");
  const text = await engineering.locator("main").evaluate((main) =>
    [...main.children]
      .filter((part) => !part.matches("#board, #run"))
      .map((part) => (part as HTMLElement).innerText)
      .join(" "),
  );
  expect([...text.matchAll(/(\w+) keys?\b/g)].map(([, word]) => word)).toEqual(["run", "run"]);
});

for (const [width, height, pace] of [
  [1440, 900, 0.51],
  [390, 844, 0.42],
])
  test(`the scenes keep the pace of the one on Research: ${width}x${height}`, async ({
    openPage,
    site,
  }) => {
    const page = await openPage({ viewport: { width, height } });
    await page.goto(site + "engineering.html");
    for (const [name, lines] of LINES) {
      const tall = await page
        .locator(`#${name}`)
        .evaluate((scene) => (scene as HTMLElement).offsetHeight);
      near((tall / height - 1) / lines.length, pace, 0.02);
    }
  });

test("both scenes tell their lines", async ({ engineering }) => {
  expect(LINES.map(([name, lines]) => [name, lines.length])).toEqual([
    ["board", 9],
    ["run", 11],
  ]);
  for (const [name, lines] of LINES)
    expect(await linesWhileScrolling(engineering, name)).toEqual(lines);
});

async function readsInFull(page: Page) {
  // All twenty lines take room on the page: a clipped list counts as visible.
  for (const [name, lines] of LINES) {
    const listed = page.locator(`#${name} .beats li`);
    await expect(listed).toHaveText(lines);
    for (const line of await listed.all()) await expect(line).toBeVisible();
    const box = (await page.locator(`#${name} .beats`).boundingBox())!;
    expect(Math.min(box.width, box.height)).toBeGreaterThan(100);
    await expect(page.locator(`#${name} .beat`)).toBeHidden();
  }
  await expect(page.locator("#modules .mods b")).toHaveText(MODULES);
  for (const module of await page.locator("#modules .mods li").all())
    await expect(module).toBeVisible();
  await expect(page.locator("#modules pre")).toContainText("Core module layers");
  await expect(page.locator("#modules pre")).toBeVisible();
  for (const [name, rows] of [
    ["flexible", 4],
    ["stack", 10],
  ] as const) {
    await expect(page.locator(`#${name} table`)).toBeVisible();
    await expect(page.locator(`#${name} tbody tr`)).toHaveCount(rows);
  }
}

test("reduced motion lists both scenes", async ({ openPage, site }) => {
  const page = await openPage({ reducedMotion: "reduce" });
  await page.goto(site + "engineering.html");
  await readsInFull(page);
  for (const [name] of LINES)
    await expect(page.locator(`#${name} .pin`)).toHaveCSS("position", "static");
});

test("the page reads without JavaScript", async ({ openPage, site }) => {
  const page = await openPage({ javaScriptEnabled: false });
  await page.goto(site + "engineering.html");
  await readsInFull(page);
  await expect(page.locator("#cmds code")).toHaveText(COMMANDS);
  for (const command of await page.locator("#cmds code").all()) await expect(command).toBeVisible();
});

test("the code excerpt can be scrolled from the keyboard", async ({ engineering }) => {
  // From the top bar, so that only real Tab presses reach the excerpt.
  await engineering.locator("header .gh").focus();
  await tabTo(engineering, engineering.locator("#modules pre"));
});
