/** The WCAG contrast of two colours, each as red, green and blue. Also runs in the page. */
export function contrast(one: ArrayLike<number>, other: ArrayLike<number>) {
  const light = (colour: ArrayLike<number>) =>
    [0.2126, 0.7152, 0.0722].reduce((sum, weight, i) => {
      const v = colour[i] / 255;
      return sum + weight * (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
    }, 0.05);
  const [x, y] = [light(one), light(other)];
  return Math.max(x, y) / Math.min(x, y);
}

declare global {
  interface Window {
    contrast: typeof contrast;
  }
}

/** Gives a page that is already open its own copy of contrast. */
export const CONTRAST_IN_PAGE = `window.contrast = ${contrast}`;
