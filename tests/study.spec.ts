/** The Study page: the practice question, the command block and the two scroll stories. */
import type { Locator, Page } from "@playwright/test";

import { contrast } from "./colour.ts";
import { COMMANDS, outlined, tabTo } from "./commands.ts";
import { test as base, expect, fontsReady, near } from "./fixtures.ts";
import { STORY, picture, untilDrawn } from "./scenes.ts";

declare global {
  interface Window {
    told: number;
  }
}

const RIGHT = "Handed out four at a time to whichever thread is free next";
const WRONG = "Split into equal blocks, one per thread, before the loop starts";
const WHY =
  "A thread asks for four more iterations each time it finishes. A fixed rotation would be static scheduling with a chunk size of four.";
const MASTERED = "Mastered: 9 of the last 10 correct";
const UNMASTERED = "8 of the last 10 correct. Mastered at 9.";
const MOTION = ["no-preference", "reduce"] as const;

const test = base.extend<{ study: Page }>({
  study: async ({ page, site }, use) => {
    await page.goto(site + "index.html");
    await fontsReady(page);
    await use(page);
  },
});

const checkButton = (page: Page) => page.locator("#check");
const tab = (page: Page, name: string) => page.getByRole("button", { name });
const showAtTheEdge = (node: Locator) =>
  node.evaluate((node) => node.scrollIntoView({ block: "end", behavior: "instant" }));

test("a right answer masters the topic", async ({ study }) => {
  const check = checkButton(study);
  const slide = study.locator("#slide");
  await expect(check).toHaveText("Submit answer");
  await expect(check).toBeDisabled();
  await expect(slide).toBeHidden();
  await study.getByText(RIGHT).click();
  await expect(check).toBeEnabled();
  await check.click();
  await expect(study.locator("#say")).toHaveText(`✓ Correct. ${WHY}`);
  await expect(study.locator(".opt.right")).toHaveCount(1);
  await expect(study.locator(".opt").nth(1).locator(".mk")).toHaveText("✓ Right answer");
  await expect(study.locator(".mk")).toHaveCount(1);
  await expect(study.locator("#mastery")).toHaveText(MASTERED);
  await expect(study.locator("#ten i")).toHaveCount(10);
  await expect(study.locator("#ten")).toHaveAttribute(
    "aria-label",
    "Last ten answers, oldest first: 9 correct",
  );
  await expect(slide).toBeVisible();
  await expect(slide).toContainText("p. 35");
  await expect(check).toHaveText("Try again");
  await check.click();
  await expect(slide).toBeHidden();
  await expect(study.locator("#say")).toHaveText("");
  await expect(study.locator("#field input:checked")).toHaveCount(0);
  await expect(study.locator("#field input").first()).toBeFocused();
  await expect(check).toBeDisabled();
});

test("a wrong answer shows the right one", async ({ study }) => {
  await study.getByText(WRONG).click();
  await checkButton(study).click();
  await expect(study.locator("#say")).toContainText("✕ Not quite.");
  await expect(study.locator(".opt").nth(1).locator(".mk")).toHaveText("✓ Right answer");
  await expect(study.locator(".mk")).toHaveCount(1);
  await expect(study.locator("#mastery")).toHaveText(UNMASTERED);
});

// The strip holds nine past answers and one of the visitor's, however often they try.
test("trying again replaces the answer", async ({ study }) => {
  const check = checkButton(study);
  for (const option of [RIGHT, RIGHT, WRONG, WRONG, RIGHT]) {
    await study.getByText(option).click();
    await check.click();
    await expect(study.locator("#mastery")).toHaveText(option === RIGHT ? MASTERED : UNMASTERED);
    await expect(study.locator("#ten i")).toHaveCount(10);
    await expect(study.locator("#ten .new")).toHaveCount(1);
    await check.click();
  }
});

for (const [width, height] of [
  [1440, 900],
  [844, 390],
  [390, 844],
  [320, 568],
])
  for (const reducedMotion of MOTION)
    test(`submitting brings the verdict into view: ${width}x${height} ${reducedMotion}`, async ({
      openPage,
      site,
    }) => {
      const page = await openPage({ viewport: { width, height }, reducedMotion });
      await page.goto(site + "index.html");
      await fontsReady(page);
      await expect(page.locator("html.settled")).toHaveCount(1);
      await page.getByText(RIGHT).click();
      const check = checkButton(page);
      // The button stands at the lower edge, so what follows it is out of sight.
      await showAtTheEdge(check);
      await check.focus();
      const before = await page.evaluate(() => scrollY);
      await page.keyboard.press("Enter");
      await expect(page.locator("#say")).toContainText("✓ Correct.");
      if (reducedMotion === "reduce") {
        // There at once: nothing glides.
        const moved = await page.evaluate(() => scrollY);
        await page.waitForTimeout(300);
        expect(await page.evaluate(() => scrollY)).toBe(moved);
        expect(moved).toBeGreaterThan(before);
      }
      await expect(page.locator("#say")).toBeInViewport({ ratio: 1 });
      await expect(check).toBeFocused();
      if (width <= 900) await expect(page.locator("#slide h3")).toBeInViewport({ ratio: 0.9 });
    });

for (const [width, height] of [
  [1440, 900],
  [720, 450],
  [375, 553],
  [320, 256],
])
  test(`a retry shows the question again: ${width}x${height}`, async ({ openPage, site }) => {
    const page = await openPage({ viewport: { width, height }, reducedMotion: "reduce" });
    await page.goto(site + "index.html");
    await fontsReady(page);
    await page.getByText(RIGHT).click();
    const check = checkButton(page);
    await showAtTheEdge(check);
    const bar = (await page.locator("header").first().boundingBox())!.height;
    await check.press("Enter");
    await expect(check).toHaveText("Try again");
    expect((await check.boundingBox())!.y).toBeGreaterThanOrEqual(bar);
    await check.press("Enter");
    await expect(page.locator("#o0")).toBeFocused();
    for (const part of ["legend", "#o0"]) {
      const box = (await page.locator(part).boundingBox())!;
      expect(box.y, part).toBeGreaterThanOrEqual(bar);
      expect(box.y + box.height, part).toBeLessThanOrEqual(height);
    }
  });

test("the slide follows the verdict on a narrow screen", async ({ openPage, site }) => {
  const page = await openPage({ viewport: { width: 900, height: 900 } });
  await page.goto(site + "index.html");
  const parts = page.locator("#check, #say, #slide, .topic");
  const order = await parts.evaluateAll((all) =>
    all.map((node) => (node.id || node.className).split(" ")[0]),
  );
  expect(order).toEqual(["check", "say", "slide", "topic"]);
  await page.getByText(RIGHT).click();
  await checkButton(page).click();
  const tops = await parts.evaluateAll((all) =>
    all.map((node) => node.getBoundingClientRect().top),
  );
  expect(tops).toEqual(tops.toSorted((a, b) => a - b));
  await page.setViewportSize({ width: 901, height: 900 });
  // Read at one moment: the page may still be gliding to the verdict.
  const [, say, slide, topic] = await parts.evaluateAll((all) =>
    all.map((node) => node.getBoundingClientRect().toJSON() as DOMRect),
  );
  expect(slide.x).toBeGreaterThan(say.x + say.width);
  expect(slide.y).toBeLessThan(say.y);
  // Mastery stays right under the verdict.
  near(topic.y - say.y - say.height, 24, 1);
});

test("multi-select needs both", async ({ study }) => {
  await tab(study, "Multi-select").click();
  const options = study.locator(".opt");
  await options.nth(1).click();
  await checkButton(study).click();
  await expect(study.locator("#say")).toContainText("✕ Not quite.");
  await checkButton(study).click();
  await options.nth(3).click();
  await options.nth(1).click();
  await checkButton(study).click();
  await expect(study.locator("#say")).toContainText("✓ Correct.");
  await expect(study.locator(".mk")).toHaveCount(2);
});

test("a written answer waits for review", async ({ study }) => {
  await tab(study, "Written").click();
  const check = checkButton(study);
  await expect(check).toHaveText("Submit answer");
  const { border, hint, opacity, behind } = await study.locator("#written").evaluate((field) => {
    const { color, opacity } = getComputedStyle(field, "::placeholder");
    const behind = getComputedStyle(document.body).backgroundColor;
    return { border: getComputedStyle(field).borderTopColor, hint: color, opacity, behind };
  });
  const rgb = (colour: string) => colour.match(/\d+/g)!.slice(0, 3).map(Number);
  expect(contrast(rgb(border), rgb(behind))).toBeGreaterThanOrEqual(3);
  expect(contrast(rgb(hint), rgb(behind))).toBeGreaterThanOrEqual(4.5);
  expect(opacity).toBe("1");
  const answer = study.getByRole("textbox", { name: "Your answer" });
  await answer.fill("   ");
  await expect(check).toBeDisabled();
  await answer.fill("Fast threads take more.");
  await check.click();
  await expect(study.locator("#say")).toHaveText(
    /^Waiting for your agent’s review\. It won’t count towards mastery until then\. Reference answer: A thread that finishes early/,
  );
  await expect(study.locator("#mastery")).toHaveText(UNMASTERED);
});

test("a tab starts its question over", async ({ study }) => {
  for (const name of ["Single choice", "Multi-select"])
    for (const checked of [false, true]) {
      await tab(study, "Single choice").click();
      await study.getByText(RIGHT).click();
      if (checked) await checkButton(study).click();
      await tab(study, name).click();
      await expect(study.locator("#field input:checked")).toHaveCount(0);
      await expect(study.locator("#say")).toHaveText("");
      await expect(study.locator("#slide")).toBeHidden();
      await expect(study.locator("#wait")).toBeVisible();
      await expect(checkButton(study)).toBeDisabled();
    }
});

test("the question works from the keyboard", async ({ study }) => {
  const [single, multi] = [tab(study, "Single choice"), tab(study, "Multi-select")];
  await single.focus();
  await tabTo(study, multi);
  await study.keyboard.press("Enter");
  await expect(multi).toHaveAttribute("aria-pressed", "true");
  await single.focus();
  await study.keyboard.press("Space");
  await expect(single).toHaveAttribute("aria-pressed", "true");
  const inputs = study.locator("#field input");
  await tabTo(study, inputs.first());
  await study.keyboard.press("ArrowDown");
  await expect(inputs.nth(1)).toBeChecked();
  expect(await outlined(study)).toBe(true);
  await tabTo(study, checkButton(study));
  await study.keyboard.press("Enter");
  await expect(study.locator("#say")).toContainText("✓ Correct.");
  await expect(checkButton(study)).toHaveText("Try again");
  await study.keyboard.press("Enter");
  await expect(inputs.first()).toBeFocused();
  await expect(study.locator("#say")).toHaveText("");
});

test("an answer given before the script loads counts", async ({ page, site }) => {
  const held = Promise.withResolvers<void>();
  await page.route("**/*.js", async (route) => {
    await held.promise;
    await route.continue();
  });
  await page.goto(site + "index.html", { waitUntil: "commit" });
  await page.getByText(RIGHT).click();
  held.resolve();
  await expect(checkButton(page)).toBeEnabled();
  await expect(page.locator("#field input").nth(1)).toBeChecked();
  await checkButton(page).click();
  await expect(page.locator("#say")).toContainText("✓ Correct.");
});

for (const clipboard of ["allowed", "refused", "missing"])
  test(`Copy falls back to selecting: ${clipboard}`, async ({ page, site }) => {
    const allowed = clipboard === "allowed";
    if (allowed) await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    else
      await page.addInitScript((missing) => {
        if (missing) Object.defineProperty(navigator, "clipboard", { value: undefined });
        else navigator.clipboard.writeText = () => Promise.reject(new Error("no"));
      }, clipboard === "missing");
    await page.goto(site + "index.html");
    const command = COMMANDS[2];
    const button = page.getByRole("button", { name: `Copy: ${command}`, exact: true });
    const status = page.locator("#start [role=status]");
    await expect(status).toHaveText("");
    await status.evaluate((node) => {
      window.told = 0;
      new MutationObserver((records) => {
        if (records.some((each) => each.addedNodes.length)) window.told += 1;
      }).observe(node, { childList: true });
    });
    await button.click();
    await expect(button).toHaveText(allowed ? "Copied" : "Selected");
    const got = await page.evaluate(
      (allowed) => (allowed ? navigator.clipboard.readText() : getSelection()!.toString()),
      allowed,
    );
    expect(got).toBe(command);
    const said = allowed ? "Copied" : "Not copied. The command is selected";
    await expect(status).toContainText(said);
    const told = await page.evaluate(() => window.told);
    // A screen reader speaks only when something is added, so the same words need a new node.
    await button.click();
    await page.waitForFunction((before) => window.told > before, told);
    await expect(status).toContainText(said);
    await expect(button).toHaveText("Copy");
  });

async function moves(page: Page, canvas: Locator) {
  const before = await picture(canvas);
  await page.waitForTimeout(300);
  return (await picture(canvas)) !== before;
}

test("Pause stops every drawing", async ({ study }) => {
  const badge = study.locator("#badge");
  await badge.scrollIntoViewIfNeeded();
  expect(await moves(study, badge)).toBe(true);
  const pauses = study.locator(".pause");
  await expect(pauses).toHaveText(["Pause motion", "Pause motion"]);
  await pauses.first().click();
  await expect(pauses).toHaveText(["Play motion", "Play motion"]);
  const drawings = await study.locator(`${STORY}, #badge`).all();
  expect(drawings).toHaveLength(3);
  for (const [i, canvas] of drawings.entries()) {
    await canvas.scrollIntoViewIfNeeded();
    await study.waitForTimeout(400);
    expect(await moves(study, canvas), `drawing ${i} moves`).toBe(false);
  }
});

test("the paused badge still shows mastery", async ({ study }) => {
  await study.locator(".pause").first().click();
  await study.getByText(RIGHT).click();
  const badge = study.locator("#badge");
  await badge.scrollIntoViewIfNeeded();
  await study.waitForTimeout(300);
  const question = await picture(badge);
  await checkButton(study).click();
  await expect(study.locator("#mastery")).toContainText("Mastered: 9");
  await badge.scrollIntoViewIfNeeded();
  await study.waitForTimeout(2500); // the change of shape takes 1.3 s
  expect(await picture(badge)).not.toBe(question);
  expect(await moves(study, badge)).toBe(false);
});

// While paused the dots don't turn, and a scroll event puts them exactly in place.
test("the dots ease to the scrolled place", async ({ study }) => {
  await untilDrawn(study, study.locator(STORY).first()); // the first place is taken without easing
  const [early, late] = await study.evaluate(async () => {
    const canvas = document.querySelector<HTMLCanvasElement>(".story canvas")!;
    const pause = document.querySelector<HTMLElement>(".pause")!;
    const [first, second] = document.querySelectorAll("#story .step");
    // A slow machine's three frames could last until the dots arrive, so each counts as 16 ms.
    let time = performance.now();
    performance.now = () => time;
    const frames = async () => {
      for (let i = 0; i < 3; i++, time += 16) await new Promise(requestAnimationFrame);
    };
    const scrollOn = async (steps: number) => {
      const step = second.getBoundingClientRect().top - first.getBoundingClientRect().top;
      const scrolled = new Promise((done) => addEventListener("scroll", done, { once: true }));
      scrollBy({ top: step * steps, behavior: "instant" });
      await scrolled;
      await frames();
    };
    // Whether what is drawn when motion pauses is the exact place.
    const compare = async () => {
      const now = canvas.toDataURL();
      pause.click();
      dispatchEvent(new Event("scroll"));
      await frames();
      const exact = canvas.toDataURL();
      pause.click();
      return now === exact;
    };
    // Pausing ends the dots' arrival, so that only the easing is left to measure.
    for (let i = 0; i < 2; i++) {
      pause.click();
      await frames();
    }
    await scrollOn(0.5);
    const early = await compare();
    delete (performance as { now?: unknown }).now;
    await scrollOn(-0.1);
    await new Promise((done) => setTimeout(done, 1500));
    return [early, await compare()];
  });
  expect(early, "the dots jumped").toBe(false);
  expect(late, "the dots stopped short").toBe(true);
});

/** The first story's picture, that far between the places of its first two steps. */
async function scrolled(page: Page, fraction: number) {
  await page.evaluate((fraction) => {
    const [first, second] = document.querySelectorAll("#story .step");
    const top = (step: Element) => step.getBoundingClientRect().top + scrollY;
    // The story starts under the top bar: its first step's place is the story's top.
    const at = top(first) + (top(second) - top(first)) * fraction;
    scrollTo({ top: at, behavior: "instant" });
  }, fraction);
  await page.waitForTimeout(200);
  return picture(page.locator(STORY).first());
}

test("reduced motion holds the dots still", async ({ openPage, site }) => {
  const page = await openPage({ reducedMotion: "reduce" });
  await page.goto(site + "index.html");
  await page.waitForTimeout(300);
  const pictures = () =>
    page
      .locator("canvas")
      .evaluateAll((all) => all.map((canvas) => (canvas as HTMLCanvasElement).toDataURL()));
  const before = await pictures();
  expect(before.length).toBeGreaterThan(0);
  await page.waitForTimeout(300);
  expect(await pictures()).toEqual(before);
  for (const pause of await page.locator(".pause").all()) await expect(pause).toBeHidden();
  const start = await scrolled(page, 0);
  const end = await scrolled(page, 1);
  expect(start).not.toBe(end);
  expect(await scrolled(page, 0.49)).toBe(start);
  expect(await scrolled(page, 0.51)).toBe(end);
});

/** The second story's picture, with that share of the window filled by the story. */
async function entering(page: Page, share: number) {
  await page.evaluate((share) => {
    const { top } = [...document.querySelectorAll(".story")].at(-1)!.getBoundingClientRect();
    scrollTo({ top: scrollY + top - (1 - share) * innerHeight, behavior: "instant" });
  }, share);
  await page.waitForTimeout(200);
  return picture(page.locator(STORY).last());
}

for (const reducedMotion of MOTION)
  test(`the phone forms as it scrolls in: ${reducedMotion}`, async ({ openPage, site }) => {
    const page = await openPage({ reducedMotion });
    await page.goto(site + "index.html");
    // The dots don't turn while paused, so pictures compare.
    if (reducedMotion === "no-preference") await page.locator(".pause").first().click();
    const before = await entering(page, 0.1);
    const halfway = await entering(page, 0.5);
    const formed = await entering(page, 0.85);
    expect(formed).not.toBe(before);
    expect(await entering(page, 1)).toBe(formed);
    expect([before, formed].includes(halfway)).toBe(reducedMotion === "reduce");
    expect(await entering(page, 0.1)).toBe(before);
  });

test("the first picture fits the place", async ({ openPage, site }) => {
  const shown = async (address: string) => {
    const page = await openPage({ reducedMotion: "reduce" });
    await page.goto(site + address);
    await page.waitForTimeout(400);
    return { page, first: await picture(page.locator(STORY).first()) };
  };
  const top = await shown("index.html");
  const { page, first } = await shown("index.html#index");
  expect(first).not.toBe(top.first);
  await page.evaluate(() => dispatchEvent(new Event("scroll")));
  await page.waitForTimeout(200);
  expect(await picture(page.locator(STORY).first())).toBe(first);
});

test("crossing 900 px moves the dots", async ({ openPage, site }) => {
  const page = await openPage({ viewport: { width: 1000, height: 900 }, reducedMotion: "reduce" });
  await page.goto(site + "index.html#index");
  /** Where the middle of the lit pixels lies, as a fraction of the canvas's width. */
  const middle = async () => {
    await page.waitForTimeout(400);
    return page
      .locator(STORY)
      .first()
      .evaluate((node) => {
        const canvas = node as HTMLCanvasElement;
        const { width, height } = canvas;
        const pixels = canvas.getContext("2d")!.getImageData(0, 0, width, height).data;
        let [sum, weight] = [0, 0];
        for (let i = 3; i < pixels.length; i += 4) {
          sum += (((i - 3) / 4) % width) * pixels[i];
          weight += pixels[i];
        }
        return weight ? sum / weight / width : -1;
      });
  };
  near(await middle(), 0.73, 0.04);
  await page.setViewportSize({ width: 800, height: 900 });
  near(await middle(), 0.5, 0.04);
});

test("the page reads without JavaScript", async ({ openPage, site }) => {
  const page = await openPage({ javaScriptEnabled: false });
  await page.goto(site + "index.html");
  await expect(page.locator("legend")).toContainText("how are loop iterations given to threads?");
  for (const text of [WRONG, RIGHT, "Dealt four at a time in a fixed rotation"])
    await expect(page.getByText(text)).toBeVisible();
  for (const command of COMMANDS)
    await expect(page.locator("#cmds code").getByText(command, { exact: true })).toBeVisible();
  await expect(page.getByRole("table")).toBeVisible();
  await expect(page.getByRole("cell", { name: "Answers and mastery" })).toBeVisible();
  const slide = page.locator("#slide");
  await expect(slide).toBeHidden();
  expect(await slide.textContent()).toContain("it requests the next one");
  await expect(page.locator("noscript p")).toBeVisible();
  const copies = page.locator("#cmds button");
  await expect(copies).toHaveCount(COMMANDS.length);
  for (const copy of await copies.all()) await expect(copy).toBeHidden();
});

test("the note about JavaScript is only for those without", async ({ study }) => {
  await expect(study.locator("noscript p")).toBeHidden();
});

test("what is planned and what leaves the computer", async ({ study }) => {
  const planned = study.locator(".copy h2").filter({ has: study.locator(".planned") });
  await expect(planned).toHaveText(["Planned Practise away from your desk."]);
  const button = study.locator(".copy").filter({ hasText: "Start it with one button." });
  await expect(button).toContainText("It works with Claude Code on macOS and Linux. Planned Codex");
  await expect(study.locator("td[data-l='Leaves?']")).toHaveText([
    "The passages your agent looks up, if it uses a cloud model, and any course file you share. Planned Any backup you make",
    "What your agent asks to read, and any course file you share. Planned Any backup you make",
    "What your agent reads when you ask it for questions, a test, grading or a report. Planned Any backup you make",
    "Groundly never asks for a key or an account",
  ]);
});

test("the commands say which version they install", async ({ study }) => {
  await expect(study.locator("#start")).toContainText("These commands install version 1.9.");
});

test("the start block says what is needed and what comes next", async ({ study }) => {
  const start = study.locator("#start");
  for (const text of [
    "a terminal",
    "2.7 GB",
    "2.3 GB",
    "in plain letters, digits, - and _",
    "“map my-course”",
    "http://127.0.0.1:8765/",
  ])
    await expect(start).toContainText(text);
  await expect(start.getByRole("link", { name: "uv", exact: true })).toBeVisible();
  await expect(start.getByRole("link", { name: "GitHub" })).toHaveAttribute(
    "href",
    "https://github.com/paulhondola/groundly/issues",
  );
  await expect(start.getByRole("button")).toHaveCount(COMMANDS.length);
});
