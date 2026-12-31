/** The Research page: the two demos, the pinned scene and the charts. */
import type { Locator, Page } from "@playwright/test";

import recorded from "../recorded/research.json";
import { COMMANDS, tabTo } from "./commands.ts";
import { test as base, expect, fontsReady, near } from "./fixtures.ts";
import { linesWhileScrolling } from "./scenes.ts";

const LINES = recorded.pipeline.beats.map(([, line]) => line as string);
const SEARCHES = ["Keywords (BM25)", "Meaning (dense)", "Weighted terms (sparse)"];

const test = base.extend<{ research: Page }>({
  research: async ({ page, site }, use) => {
    await page.goto(site + "research.html");
    await fontsReady(page);
    await use(page);
  },
});

const button = (page: Page, name: string) => page.getByRole("button", { name, exact: true });
const listed = (page: Page, number: number) => page.locator(`#order [data-page="${number}"]`);
const pressed = (locator: Locator, on: boolean) =>
  expect(locator).toHaveAttribute("aria-pressed", String(on));

test("each mistake shows its scores", async ({ research }) => {
  await expect(research.locator("#faults button")).toHaveText(recorded.ocr.map(({ name }) => name));
  await pressed(button(research, "Misread letters"), true);
  for (const mistake of recorded.ocr) {
    await button(research, mistake.name).click();
    await expect(research.locator('#faults [aria-pressed="true"]')).toHaveText([mistake.name]);
    await expect(research.locator("#scores .met b")).toHaveText(mistake.scores);
    await expect(research.locator("#page mark")).toHaveText(mistake.page);
    await expect(research.locator("#got mark")).toHaveText(mistake.got);
    await expect(research.locator("#verdict")).toHaveText(mistake.why);
  }
});

async function turn(locator: Locator, on: boolean) {
  if (((await locator.getAttribute("aria-pressed")) === "true") !== on) await locator.click();
}

test("every combination of searches", async ({ research }) => {
  expect(recorded.ranks).toHaveLength(14);
  const searches = SEARCHES.map((name) => button(research, name));
  for (const wanted of recorded.ranks) {
    // On first: the only search left on can't be switched off.
    for (const on of [true, false])
      for (const [i, search] of searches.entries())
        if (wanted.searches[i] === on) await turn(search, on);
    await turn(button(research, "Rerank"), wanted.rerank);
    await expect(research.locator("#won")).toHaveText(wanted.won);
    await expect(research.locator("#why")).toHaveText(wanted.why);
    await expect(research.locator("#order button span:nth-child(3)")).toHaveText(
      wanted.order.map(([, worth]) => worth as string),
    );
    const order = await research
      .locator("#order button")
      .evaluateAll((all) => all.map((each) => Number(each.dataset.page)));
    expect(order).toEqual(wanted.order.map(([number]) => number as number));
    for (const [i, search] of searches.entries())
      await expect(search).toBeEnabled({ enabled: !wanted.locked[i] });
    await expect(research.locator("#chart")).toHaveAttribute("aria-label", wanted.chart);
  }
});

test("a page can be followed", async ({ research }) => {
  await listed(research, 33).click();
  await pressed(listed(research, 33), true);
  await expect(listed(research, 33)).toBeFocused();
  await research.locator('#chart [data-page="12"] text').first().click();
  await pressed(listed(research, 12), true);
  await pressed(listed(research, 33), false);

  const [keywords, meaning, terms] = SEARCHES.map((name) => button(research, name));
  await keywords.focus();
  await tabTo(research, meaning);
  await research.keyboard.press("Enter");
  await pressed(meaning, false);
  await research.keyboard.press("Space");
  await pressed(meaning, true);
  await tabTo(research, terms);
  await tabTo(research, button(research, "Rerank"));
  await research.keyboard.press("Space");
  await pressed(button(research, "Rerank"), false);
  const first = research.locator("#order button").first();
  await tabTo(research, first);
  await research.keyboard.press("Enter");
  await pressed(first, true);
  await expect(first).toBeFocused();

  await button(research, "No mistakes").focus();
  await tabTo(research, button(research, "Invented sentence"));
  await research.keyboard.press("Enter");
  await pressed(button(research, "Invented sentence"), true);
});

test("the scene tells its nine lines", async ({ research }) => {
  expect(LINES).toHaveLength(9);
  expect(await linesWhileScrolling(research, "pipeline")).toEqual(LINES);
});

/** All nine lines of the scene take room on the page: a clipped list counts as visible. */
async function listedInFull(page: Page) {
  const lines = page.locator("#pipeline .beats li");
  await expect(lines).toHaveText(LINES);
  for (const line of await lines.all()) await expect(line).toBeVisible();
  const box = (await page.locator("#pipeline .beats").boundingBox())!;
  expect(Math.min(box.width, box.height)).toBeGreaterThan(100);
  await expect(page.locator("#pipeline .beat")).toBeHidden();
}

test("reduced motion lists the scene", async ({ openPage, site }) => {
  const page = await openPage({ reducedMotion: "reduce" });
  await page.goto(site + "research.html");
  await listedInFull(page);
  await expect(page.locator("#pipeline .pin")).toHaveCSS("position", "static");
});

test("the page reads without JavaScript", async ({ openPage, site }) => {
  const page = await openPage({ javaScriptEnabled: false });
  await page.goto(site + "research.html");
  await listedInFull(page);
  for (const text of ["Reciprocal rank fusion (RRF)", "0.840", "11 of 350 passed"])
    await expect(page.getByText(text).first()).toBeVisible();
  await expect(page.locator(".tally > div")).toHaveText(["6better", "37the same", "7worse"]);
  await expect(page.locator(".tally")).toBeVisible();
  await expect(page.locator("#cmds code")).toHaveText(COMMANDS);
  for (const command of await page.locator("#cmds code").all()) await expect(command).toBeVisible();
});

test("charts follow the window", async ({ openPage, site }) => {
  const page = await openPage({ viewport: { width: 1000, height: 900 } });
  await page.goto(site + "research.html");
  const fit = () =>
    page.waitForFunction(() =>
      ["chart", "funnel", "moves", "interval"].every((id) => {
        const svg = document.getElementById(id)!;
        return Number(svg.getAttribute("viewBox")?.split(" ")[2]) === svg.clientWidth;
      }),
    );
  await fit();
  const before = await page.locator("#chart").getAttribute("viewBox");
  await page.setViewportSize({ width: 800, height: 900 });
  await fit();
  expect(await page.locator("#chart").getAttribute("viewBox")).not.toBe(before);
});

for (const width of [1440, 375])
  test(`a link to a section lands on it: ${width}`, async ({ openPage, site }) => {
    const page = await openPage({ viewport: { width, height: 900 } });
    await page.goto(site + "research.html#results");
    await fontsReady(page);
    await page.waitForTimeout(500);
    const top = await page.locator("#results").evaluate((node) => node.getBoundingClientRect().top);
    near(top, 84, 4);
  });

test("the paper link is hidden", async ({ research }) => {
  await expect(research.locator("#paper")).toHaveCount(1);
  await expect(research.locator("#paper")).toBeHidden();
});

test("the sentences about the measurements read as before", async ({ research }) => {
  for (const sentence of [
    "Times are from one 200-file course on a 16 GB M1 Pro, December 2026, median of three runs.",
    "pages counted in November 2026. Nearly all the picture-only pages come from one scanned course.",
    "Three vision-language models (MinerU, PaddleOCR-VL and Granite-Docling) took 13 to 42 times as long as Docling on digital pages, and two of them invented text or got stuck repeating it.",
    "Searching by meaning alone put the exact page in the top eight most often. Rereading the 12 best candidates moved the right page higher in the list, and it takes most of the search time.",
    "Term lookup was made faster between the second and third rows. All of this comes from one course on one 16 GB M1 Pro, in December 2026. Two queries",
    "Query 3 moved only for the exact page. The interval",
    "before it saves a topic map or a question an agent wrote.",
  ])
    await expect(research.locator("body")).toContainText(sentence);
});

test("the card calls the times no proof of a faster splitter", async ({ research }) => {
  await expect(research.locator("#compare .verdict")).toHaveText("A tie on ranking.");
  await expect(research.locator("#compare .card")).toContainText(
    "took 241 s, so they don’t show that either splitter is faster.",
  );
});

test("a new OCR engine has four conditions", async ({ research }) => {
  const conditions = research.locator("#ocr .bar li");
  await expect(conditions).toHaveCount(4);
  await expect(conditions.last()).toContainText("without Apple Silicon");
});

test("the options not built yet are marked planned", async ({ research }) => {
  const planned = research.locator("td").filter({ has: research.locator(".planned") });
  await expect(planned).toHaveText([
    "Planned Granite-Docling, MinerU2.5",
    "Fixed size. Planned Where the topic changes",
    "Planned A second method",
    "Granite-Docling Planned",
    "MinerU2.5 Planned",
  ]);
});

test("a short answer comes before the scene", async ({ research }) => {
  const short = research.locator("#short");
  expect(
    await short.evaluate((node) => node.nextElementSibling === document.getElementById("pipeline")),
  ).toBe(true);
  const links = await short
    .locator("a")
    .evaluateAll((all) => all.map((link) => link.getAttribute("href")!));
  expect(links).toEqual(["#results", "#compare", "#pipeline", "#ocr", "#ranking"]);
  for (const link of links) await expect(research.locator(link)).toHaveCount(1);
  await expect(short).toContainText("was a tie");
  await expect(short.locator("h3", { hasText: "Still open" })).toHaveCount(1);
  await expect(short).toContainText("hasn’t been counted");
});

for (const [width, height] of [
  [1440, 900],
  [390, 844],
])
  test(`the short answer fits one screen: ${width}x${height}`, async ({ openPage, site }) => {
    const page = await openPage({ viewport: { width, height } });
    await page.goto(site + "research.html");
    await fontsReady(page);
    const reads = await page
      .locator("#short > .in")
      .evaluate((node) => (node as HTMLElement).offsetHeight);
    expect(reads).toBeLessThanOrEqual(height - 84); // what the top bar leaves
  });

test("the sum is read as a sentence", async ({ research }) => {
  const name =
    "One over 60 plus 2, plus one over 60 plus 1, plus one over 60 plus 2, equals 0.0487";
  await expect(research.getByRole("img", { name, exact: true })).toBeVisible();
  // Chromium keeps an image's text in its tree, so the figures are hidden from it.
  await expect(research.locator(".eq > :not([aria-hidden='true'])")).toHaveCount(0);
});
