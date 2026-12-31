/** What each visitor's own settings must not break: small screens, text spacing, reduced motion, high
    contrast, no scripts and screen readers. */
import type { BrowserContextOptions, Locator, Page } from "@playwright/test";

import { CONTRAST_IN_PAGE } from "./colour.ts";
import { HOSTS, test as base, expect, fontsReady, near, scrollPage } from "./fixtures.ts";
import { STORY, picture } from "./scenes.ts";

const PAGES = ["index.html", "research.html", "engineering.html"];
const PHONES = [
  [390, 844],
  [320, 640],
  [768, 1024],
  [844, 390],
];
// The text spacing a reader must be able to set (WCAG 1.4.12).
const SPACED =
  "* { letter-spacing: 0.12em !important; word-spacing: 0.16em !important; line-height: 1.5 !important }";

type Opened = (
  address: string,
  width?: number,
  height?: number,
  options?: BrowserContextOptions,
) => Promise<Page>;

const test = base.extend<{ opened: Opened }>({
  opened: async ({ openPage, site }, use) =>
    use(async (address, width = 1440, height = 900, options = {}) => {
      const page = await openPage({ viewport: { width, height }, ...options });
      await page.goto(site + address);
      await fontsReady(page);
      return page;
    }),
});

/** The texts that don't keep clear of the edge that would cut them. */
const cut = (texts: Locator) =>
  texts.evaluateAll((all) =>
    all
      .filter((node) => {
        const text = document.createRange();
        text.selectNodeContents(node);
        const { left, right } = text.getBoundingClientRect();
        let clip = node.parentElement;
        while (clip && getComputedStyle(clip).overflowX === "visible") clip = clip.parentElement;
        const edge = (clip ?? document.documentElement).getBoundingClientRect();
        return (
          left < Math.max(0, edge.left) - 0.5 || right > Math.min(innerWidth, edge.right) + 0.5
        );
      })
      .map((node) => node.textContent),
  );

for (const name of PAGES)
  test(`titles fit the smallest phones: ${name}`, async ({ opened }) => {
    const page = await opened(name, 320, 640);
    const titles = page.locator(".dune");
    for (const width of [320, 360, 390, 901, 1024, 1440]) {
      await page.setViewportSize({ width, height: 640 });
      const lines = await titles.evaluateAll((all) =>
        all.map(
          (title) =>
            (title as HTMLElement).offsetHeight / parseFloat(getComputedStyle(title).lineHeight),
        ),
      );
      expect(lines).toHaveLength(2);
      for (const count of lines) near(count, 2, 0.05);
      expect(await cut(titles)).toEqual([]);
    }
    await page.setViewportSize({ width: 320, height: 640 });
    await page.addStyleTag({ content: SPACED });
    expect(await cut(page.locator(".dune, #funnel text"))).toEqual([]);
  });

test("a story heading is no larger than the others", async ({ opened }) => {
  const page = await opened("index.html");
  const size = (locator: Locator) => locator.evaluate((node) => getComputedStyle(node).fontSize);
  expect(await size(page.locator(".step h2").first())).toBe(
    await size(page.locator("#practice h2")),
  );
});

test("small text keeps a readable line", async ({ opened }) => {
  const page = await opened("research.html");
  const longest = await page.locator("main p.small, main p.src").evaluateAll((all) =>
    Math.max(
      ...all.map((p) => {
        const lines = p.getBoundingClientRect().height / parseFloat(getComputedStyle(p).lineHeight);
        const text = p.textContent!.trim().replace(/\s+/g, " ").length;
        return lines > 3.5 ? text / (lines - 0.5) : 0;
      }),
    ),
  );
  expect(longest).toBeGreaterThan(60);
  expect(longest).toBeLessThan(82);
});

for (const [width, height] of PHONES)
  test(`story text never has dots behind it: ${width}x${height}`, async ({ opened }) => {
    const page = await opened("index.html", width, height);
    // What is behind the text: the page without it, and without what may pass in front of it.
    await page.addStyleTag({
      content:
        ".copy * { color: transparent !important; -webkit-text-stroke: 0 !important }" +
        ".top, .pause { visibility: hidden }",
    });
    const reader = await page.context().newPage();
    await reader.evaluate(CONTRAST_IN_PAGE);
    for (let at = 0; at < 5 * height; at += Math.trunc(height * 0.35)) {
      await scrollPage(page, at);
      await page.waitForTimeout(150);
      const lines = await page.locator(".copy :is(h1, h2, .lead)").evaluateAll((all) =>
        all
          .flatMap((node) => {
            const text = document.createRange();
            text.selectNodeContents(node);
            return [...text.getClientRects()];
          })
          .filter(({ y, width, height }) => width > 1 && y > 0 && y + height < innerHeight)
          .map(({ x, y, width, height }) => [x, y, width, height].map(Math.round)),
      );
      const shot = (await page.screenshot()).toString("base64");
      const worst = await reader.evaluate(
        async ({ shot, lines }) => {
          const image = new Image();
          image.src = "data:image/png;base64," + shot;
          await image.decode();
          const canvas = new OffscreenCanvas(image.width, image.height);
          const c = canvas.getContext("2d")!;
          c.drawImage(image, 0, 0);
          let worst = 21;
          for (const [x, y, width, height] of lines) {
            const { data } = c.getImageData(x, y, width, height);
            for (let i = 0; i < data.length; i += 4)
              worst = Math.min(
                worst,
                window.contrast([166, 174, 186], [data[i], data[i + 1], data[i + 2]]),
              );
          }
          return worst;
        },
        { shot, lines },
      );
      expect(worst, `${at} px down`).toBeGreaterThan(7);
    }
  });

for (const [width, height] of [...PHONES, [320, 256], [1440, 900]])
  test(`Pause can always be pressed: ${width}x${height}`, async ({ opened }) => {
    const page = await opened("index.html", width, height);
    const blocked = await page.evaluate(async () => {
      const pause = document.querySelector(".pause")!;
      const story = document.querySelector<HTMLElement>("#story")!;
      const blocked = [];
      for (let top = 0; top < story.offsetHeight - innerHeight; top += 60) {
        scrollTo({ top, behavior: "instant" });
        await new Promise(requestAnimationFrame);
        const { x, y, width, height } = pause.getBoundingClientRect();
        if (document.elementFromPoint(x + width / 2, y + height / 2) !== pause) blocked.push(top);
      }
      return blocked;
    });
    expect(blocked).toEqual([]);
    // With a step at rest, its heading is clear of the top bar and the button.
    const covered = await page.evaluate(async () => {
      const covered = [];
      for (const step of document.querySelectorAll("#story .step")) {
        scrollTo({ top: step.getBoundingClientRect().top + scrollY, behavior: "instant" });
        await new Promise(requestAnimationFrame);
        const text = document.createRange();
        text.selectNodeContents(step.querySelector("h1, h2")!);
        for (const over of document.querySelectorAll(".top, #story .pause")) {
          const box = over.getBoundingClientRect();
          for (const line of text.getClientRects())
            if (
              line.left < box.right &&
              line.right > box.left &&
              line.top < box.bottom &&
              line.bottom > box.top
            )
              covered.push([over.className, line.top, box.bottom]);
        }
      }
      return covered;
    });
    expect(covered).toEqual([]);
    const beforeTheLink = await page.evaluate(() => {
      const [pause, link] = [".pause", "#story .copy a"].map((each) =>
        document.querySelector(each),
      );
      return !!(pause!.compareDocumentPosition(link!) & Node.DOCUMENT_POSITION_FOLLOWING);
    });
    expect(beforeTheLink).toBe(true);
  });

async function isStill(page: Page, canvas: Locator) {
  await page.waitForTimeout(200);
  const before = await picture(canvas);
  await page.waitForTimeout(300);
  return (await picture(canvas)) === before;
}

test("reduced motion can be switched while the page is open", async ({ opened }) => {
  const page = await opened("index.html");
  const story = page.locator(STORY).first();
  const badge = page.locator("#badge");
  await page.evaluate(() => window.scrollTo({ top: innerHeight * 0.45, behavior: "instant" }));
  await page.waitForTimeout(2500); // until the dots have arrived
  expect(await isStill(page, story)).toBe(false);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await isStill(page, story)).toBe(true);
  // The change from one object to the next is over too: a scroll event has nothing left to do.
  const before = await picture(story);
  await page.evaluate(() => dispatchEvent(new Event("scroll")));
  await page.waitForTimeout(200);
  expect(await picture(story)).toBe(before);
  await badge.scrollIntoViewIfNeeded();
  expect(await isStill(page, badge)).toBe(true);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  expect(await isStill(page, badge)).toBe(false);
  // Off, it goes back to what Pause says.
  await scrollPage(page, 0);
  expect(await isStill(page, story)).toBe(false);
  await page.locator(".pause").first().click();
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  expect(await isStill(page, story)).toBe(true);
});

test("the catalogue follows reduced motion too", async ({ opened }) => {
  const page = await opened("swarm.html");
  const stage = page.locator("#stage");
  expect(await isStill(page, stage)).toBe(false);
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await isStill(page, stage)).toBe(true);
});

for (const width of [1440, 390])
  test(`the versions are a table: ${width}`, async ({ opened }) => {
    const page = await opened("research.html", width);
    const table = page.locator("#steps");
    await expect(table).toHaveRole("table");
    await expect(table.getByRole("columnheader")).toHaveText([
      "Version",
      "Exact page in the top 8",
      "MRR",
      "Median search",
    ]);
    await expect(table.getByRole("row")).toHaveCount(6);
    const last = table.getByRole("row").last();
    await expect(last.getByRole("rowheader")).toContainText("+ split by structure");
    await expect(last.getByRole("cell")).toHaveText(["48 of 50", "0.840", "579 ms"]);
  });

test("quiet marks can be seen", async ({ opened }) => {
  const page = await opened("research.html");
  await page.evaluate(CONTRAST_IN_PAGE);
  const faint = await page.evaluate(() => {
    const rgb = (colour: string) => colour.match(/[\d.]+/g)!.map(Number);
    const [page, panel] = [
      [11, 13, 16],
      [18, 21, 26],
    ];
    const marks = [
      ["#chart g path:nth-of-type(2)", "stroke", panel],
      ["#chart g circle[r='16']", "stroke", panel],
      ["#census circle", "fill", page],
      ["#census circle[fill=none]", "stroke", page],
      [".gates circle", "fill", page],
      [".key .c", "backgroundColor", page],
    ] as const;
    return marks.flatMap(([mark, part, behind]) =>
      [...document.querySelectorAll(mark)]
        .map((node) => getComputedStyle(node)[part])
        .filter((colour) => colour !== "none" && window.contrast(rgb(colour), behind) < 3)
        .map((colour) => `${mark} ${colour}`),
    );
  });
  expect(faint).toEqual([]);
});

for (const colorScheme of ["dark", "light"] as const)
  test(`high contrast themes keep states and data: ${colorScheme}`, async ({ opened, site }) => {
    const page = await opened("research.html", 1440, 900, { forcedColors: "active", colorScheme });

    /** The one background that everything a selector finds has. */
    async function painted(selector: string, part?: string) {
      const colours = await page
        .locator(selector)
        .evaluateAll(
          (all, part) => all.map((node) => getComputedStyle(node, part).backgroundColor),
          part,
        );
      expect(new Set(colours).size, selector).toBe(1);
      return colours[0];
    }
    const borders = (selector: string) =>
      page
        .locator(selector)
        .evaluateAll((all) => all.map((link) => getComputedStyle(link).borderBottomColor));

    const canvas = await painted("body");
    const current = await borders('nav [aria-current="page"]');
    expect(current).toHaveLength(1);
    expect(current[0]).not.toBe(canvas);
    expect([...new Set(await borders("nav a:not([aria-current])"))]).toEqual([canvas]);
    const marked = await painted('#faults [aria-pressed="true"]');
    expect(marked).not.toBe(canvas);
    expect(await painted('#faults [aria-pressed="false"]')).not.toBe(marked);
    expect(await painted('#order [aria-pressed="true"]')).toBe(marked);
    for (const data of [".hits i:not(.o)", ".mrr i"])
      expect([canvas, "rgba(0, 0, 0, 0)"]).not.toContain(await painted(data));
    expect(await painted(".met i", "::before")).not.toBe(canvas);
    const words = page.locator("#page mark").first();
    expect(await words.evaluate((mark) => getComputedStyle(mark).color)).not.toBe(canvas);
    expect(await painted("#got mark")).not.toBe(canvas);
    for (const drawing of ["#census", ".key", "#chart", "#pipeline canvas"])
      expect(await painted(drawing)).toBe("rgb(11, 13, 16)");

    await page.goto(site + "index.html");
    expect(await painted('#tabs [aria-pressed="true"]')).toBe(marked);
    expect(await painted('#tabs [aria-pressed="false"]')).not.toBe(marked);
  });

test("a score stays with its title on a phone", async ({ opened }) => {
  const page = await opened("research.html", 390, 844);
  const rows = () =>
    page.locator("#order button").evaluateAll((all) =>
      all.map((button) => {
        const box = (i: number) => {
          const text = document.createRange();
          text.selectNodeContents(button.querySelector(`span:nth-child(${i})`)!);
          const { left, right, top, bottom } = text.getBoundingClientRect();
          return { left, right, top, bottom };
        };
        return { title: box(2), score: box(3) };
      }),
    );
  const beside = await rows();
  expect(beside.length).toBeGreaterThan(0);
  for (const { title, score } of beside) {
    expect(score.left).toBeGreaterThan(title.right);
    expect(score.top).toBeLessThan(title.bottom);
  }
  await page.locator("#rerank").click();
  for (const { title, score } of await rows()) {
    near(score.left, title.left, 1);
    expect(score.top).toBeGreaterThanOrEqual(title.bottom - 1);
  }
});

for (const name of ["index.html", "research.html"])
  test(`Pause is hidden without JavaScript: ${name}`, async ({ openPage, site }) => {
    const page = await openPage({ javaScriptEnabled: false });
    await page.goto(site + name);
    for (const pause of await page.locator(".pause").all()) await expect(pause).toBeHidden();
    expect(await page.content()).not.toContain("Page not found");
  });

for (const address of ["nothing", "no/such/page.html"])
  for (const host of HOSTS)
    for (const javaScriptEnabled of [true, false])
      test(`a wrong address says so once: ${host} ${address}, scripts ${javaScriptEnabled}`, async ({
        openPage,
        problems,
        site,
        subsite,
      }) => {
        const home = { site, subsite }[host];
        const page = await openPage({ javaScriptEnabled });
        await page.goto(home + address);
        await expect(page).toHaveTitle("Groundly: page not found");
        await expect(page.locator("title")).toHaveCount(1);
        await expect(page.getByRole("heading")).toHaveText(["Page not found"]);
        const link = page.getByRole("link", { name: "Go to the study page" });
        await expect(link).toHaveCount(1);
        problems.length = 0; // the browser logs the 404
        await link.click();
        await expect(page).toHaveURL(home);
      });
