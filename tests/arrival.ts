/** Notes what the dots of a page's story do as it opens, and compares the pictures. */
import { type Page, expect } from "@playwright/test";

import { drawn } from "./scenes.ts";

/** The middle of a dot in the window, its size and its light. */
export type Dot = [x: number, y: number, size: number, light: number];

declare global {
  interface Window {
    first?: Dot[];
    latest?: Dot[];
    early: Dot[];
    atReveal: number;
    litAtReveal: boolean;
    corner?: DOMRect;
  }
}

export const TITLES = {
  Study: "Pick up where",
  Research: "Swap a stage",
  Engineering: "Every request",
};
export const ARRIVED = 2500; // ms: an arrival takes 1.3 s, and longer on a machine that drops frames

/** Notes what the page's first story draws: its first and its latest picture. The latest one outlives
    the page. A picture drawn before the story's scripts run, which clear the canvas for each of
    theirs, is noted apart as early. */
function record(isDrawn: typeof drawn) {
  const { clearRect, drawImage } = CanvasRenderingContext2D.prototype;
  const isStory = (canvas: HTMLCanvasElement) => canvas === document.querySelector(".story canvas");
  window.early = [];
  addEventListener("pagereveal", () => {
    window.atReveal = window.early.length;
    window.litAtReveal = isDrawn(document.querySelector(".story canvas"));
  });
  Object.assign(CanvasRenderingContext2D.prototype, {
    clearRect(this: CanvasRenderingContext2D, ...box: [number, number, number, number]) {
      if (isStory(this.canvas)) {
        window.latest = [];
        window.first ??= window.latest;
        window.corner = this.canvas.getBoundingClientRect();
      }
      clearRect.apply(this, box);
    },
    drawImage(
      this: CanvasRenderingContext2D,
      image: CanvasImageSource,
      x: number,
      y: number,
      width: number,
      height: number,
    ) {
      if (isStory(this.canvas)) {
        const { left, top } = window.corner ?? this.canvas.getBoundingClientRect();
        const dot: Dot = [x + width / 2 + left, y + height / 2 + top, width, this.globalAlpha];
        (window.latest ?? window.early).push(dot);
      }
      drawImage.apply(this, [image, x, y, width, height] as never);
    },
  });
  addEventListener("pagehide", () => {
    if (window.latest) sessionStorage.setItem("test-last", JSON.stringify(window.latest));
  });
}

export const recordDots = (page: Page) => page.addInitScript(`(${record})(${drawn})`);

export const distance = (one: ArrayLike<number>, other: ArrayLike<number>) =>
  Math.hypot(one[0] - other[0], one[1] - other[1]);

/** The mean distance between the places of the same dots in two pictures, in px. */
export function apart(one: ArrayLike<number>[], other: ArrayLike<number>[]) {
  expect([one.length, other.length]).toEqual([3000, 3000]);
  return one.reduce((sum, dot, i) => sum + distance(dot, other[i]), 0) / one.length;
}

export const middle = (dots: Dot[]) =>
  [0, 1].map((axis) => dots.reduce((sum, dot) => sum + dot[axis], 0) / dots.length);

export async function first(page: Page) {
  await page.waitForFunction(() => window.first?.length);
  return page.evaluate(() => window.first!);
}

/** The latest picture of the page before this one. */
export const last = (page: Page) =>
  page.evaluate(() => JSON.parse(sessionStorage.getItem("test-last")!) as Dot[]);

/** Changes pages through the top bar, and returns the new page's first picture. */
export async function follow(page: Page, name: keyof typeof TITLES) {
  // By the mouse: a locator's click may scroll the page first, which moves the dots.
  const link = page.locator("header").getByRole("link", { name, exact: true });
  const box = (await link.boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator("h1")).toContainText(TITLES[name]);
  return first(page);
}
