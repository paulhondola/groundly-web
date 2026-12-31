/** Scrolling through a pinned scene, as Research and Engineering have them. */
import type { Locator, Page } from "@playwright/test";

import { scrollPage } from "./fixtures.ts";

type Label = {
  text: string;
  alpha: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
};
export type Frame = { width: number; height: number; labels: Label[] };

export const STORY = ".story canvas";

/** Waits for two frames, so that what a scroll changed is drawn. */
export const frames = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );

/** Where a pinned scene starts and ends, as places to scroll to. */
export const span = (page: Page, id: string) =>
  page.evaluate((id) => {
    const scene = document.getElementById(id)!;
    const from = scene.getBoundingClientRect().top + scrollY;
    return [from, from + scene.offsetHeight - innerHeight];
  }, id);

/** Scrolls through a pinned scene in small steps and returns each new line it shows. */
export async function linesWhileScrolling(page: Page, id: string) {
  const [start, end] = (await span(page, id)).map(Math.trunc);
  const line = page.locator(`#${id} .beat`);
  const lines: string[] = [];
  for (let y = start; ; y = Math.min(y + 100, end + 1)) {
    await scrollPage(page, y);
    await frames(page);
    const said = await line.textContent();
    if (said && !lines.includes(said)) lines.push(said);
    if (y > end) return lines;
  }
}

/** Whether a canvas shows something light. A canvas that finds no colour in the theme draws in black.
    Runs in the page. */
export function drawn(node: unknown) {
  const canvas = node as HTMLCanvasElement;
  const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
  return pixels.some((red, i) => i % 4 === 0 && red > 200 && pixels[i + 3] > 200);
}

export const untilDrawn = async (page: Page, canvas: Locator) =>
  page.waitForFunction(drawn, (await canvas.elementHandle()) as unknown);

export const picture = (canvas: Locator) =>
  canvas.evaluate((node) => (node as HTMLCanvasElement).toDataURL());

/** Notes each word a canvas draws since it was last cleared: its box in CSS pixels and its opacity. */
export const noteLabels = (page: Page) =>
  page.addInitScript(() => {
    type Noted = HTMLCanvasElement & { labels?: object[] };
    const { clearRect, fillText } = CanvasRenderingContext2D.prototype;
    Object.assign(CanvasRenderingContext2D.prototype, {
      clearRect(this: CanvasRenderingContext2D, ...box: [number, number, number, number]) {
        (this.canvas as Noted).labels = [];
        clearRect.apply(this, box);
      },
      fillText(this: CanvasRenderingContext2D, text: string, x: number, y: number) {
        const { a, d, e, f } = this.getTransform();
        const scale = this.canvas.width / this.canvas.clientWidth;
        const size = this.measureText(text);
        ((this.canvas as Noted).labels ??= []).push({
          text,
          alpha: this.globalAlpha,
          left: (a * (x - size.actualBoundingBoxLeft) + e) / scale,
          right: (a * (x + size.actualBoundingBoxRight) + e) / scale,
          top: (d * (y - size.actualBoundingBoxAscent) + f) / scale,
          bottom: (d * (y + size.actualBoundingBoxDescent) + f) / scale,
        });
        fillText.call(this, text, x, y);
      },
    });
  });

/** Every label at 41 moments of a scene. The page needs noteLabels from its start. */
export async function labelsWhileScrolling(page: Page, id: string) {
  const [start, end] = await span(page, id);
  const canvas = page.locator(`#${id} canvas`);
  const found: Frame[] = [];
  // The board's last beat zooms in on two parts and leaves the others behind on purpose.
  for (let step = 0; step <= (id === "board" ? 36 : 40); step++) {
    await scrollPage(page, start + ((end - start) * step) / 40);
    await frames(page);
    found.push(
      await canvas.evaluate((node) => {
        const { clientWidth, clientHeight, labels } = node as HTMLCanvasElement & {
          labels: Frame["labels"];
        };
        return { width: clientWidth, height: clientHeight, labels };
      }),
    );
  }
  return found;
}
