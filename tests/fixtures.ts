/** The built website in headless Chromium, behind a plain static host. */
import { existsSync } from "node:fs";
import { join } from "node:path";

import { type BrowserContextOptions, type Page, expect, test as base } from "@playwright/test";

import { serve } from "./serve.ts";

export const WEBSITE = join(import.meta.dirname, "..");
export const HOSTS = ["site", "subsite"] as const;

type Shared = { site: string; subsite: string };
type Each = {
  /** What went wrong in the browser; a test that expects some clears the list. */
  problems: string[];
  openPage: (options?: BrowserContextOptions) => Promise<Page>;
};

async function served(folder: string, prefix: string, use: (url: string) => Promise<void>) {
  if (!existsSync(join(WEBSITE, folder, "index.html")))
    throw new Error("no website build — run: bun run build:test");
  const host = serve(join(WEBSITE, folder), { prefix });
  await use(host.url);
  await host.stop();
}

export const test = base.extend<Each, Shared>({
  site: [async ({}, use) => served("build", "", use), { scope: "worker" }],
  subsite: [async ({}, use) => served("build-sub", "/groundly-web", use), { scope: "worker" }],

  problems: async ({}, use) => {
    const found: string[] = [];
    await use(found);
    expect(found).toEqual([]);
  },

  openPage: async ({ browser, problems }, use) => {
    const contexts: { close(): Promise<void> }[] = [];
    await use(async (options) => {
      const context = await browser.newContext({
        viewport: { width: 1440, height: 900 },
        // Only the tests of the saved copy allow it: the others test the pages as they are served.
        serviceWorkers: "block",
        ...options,
      });
      contexts.push(context);
      context.on("console", (message) => {
        if (message.type() === "error") problems.push(message.text());
      });
      context.on("weberror", (error) => {
        // A page that is drawn before the fade is ready changes without one.
        const text = String(error.error());
        if (!text.includes("Page already revealed")) problems.push(text);
      });
      context.on("requestfailed", (request) => {
        // Aborted: a page change drops requests. csp: without JavaScript, modulepreload.
        const failure = request.failure()?.errorText ?? "";
        if (!["net::ERR_ABORTED", "csp"].includes(failure))
          problems.push(`${request.url()}: ${failure}`);
      });
      context.on("response", (response) => {
        if (response.status() >= 400) problems.push(`${response.url()}: ${response.status()}`);
      });
      return context.newPage();
    });
    for (const context of contexts) await context.close();
  },

  page: async ({ openPage }, use) => use(await openPage()),
});

export { expect };

/** Expects a measured number within `off` of the one it should be. */
export function near(value: number, wanted: number, off: number) {
  expect(Math.abs(value - wanted), `${value} should be near ${wanted}`).toBeLessThanOrEqual(off);
}

export const fontsReady = (page: Page) => page.evaluate(() => document.fonts.ready.then(() => {}));

export const scrollPage = (page: Page, y: number) =>
  page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), y);
