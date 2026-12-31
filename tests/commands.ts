import { type Locator, type Page, expect } from "@playwright/test";

/** The commands in the block that closes each page. */
export const COMMANDS = [
  "uv tool install groundly",
  "groundly start",
  "groundly index my-course ~/path/to/folder",
  "claude mcp add --scope user groundly -- groundly mcp",
  "groundly skill install",
];

/** Whether the focused button, or the row of the focused option, has a visible outline. */
export const outlined = (page: Page) =>
  page.evaluate(() => {
    const style = getComputedStyle(
      document.activeElement!.closest("label") ?? document.activeElement!,
    );
    return style.outlineStyle !== "none" && parseFloat(style.outlineWidth) > 0;
  });

export async function tabTo(page: Page, target: Locator) {
  for (let i = 0; i < 20; i++) {
    await page.keyboard.press("Tab");
    if (await target.evaluate((node) => node === document.activeElement)) {
      expect(await outlined(page)).toBe(true);
      return;
    }
  }
  throw new Error("Tab never reached it");
}
