// Let the browser composite flat CSS fills, including translucent tints, in sRGB.
// Evaluate on text with no opacity effects or background images.
export function textContrast(element) {
  const ctx = document.createElement("canvas").getContext("2d");
  function paint(color) {
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 1, 1);
  }
  function luminance() {
    const pixel = ctx.getImageData(0, 0, 1, 1).data;
    const [r, g, b] = Array.from(pixel.slice(0, 3), byte => {
      const value = byte / 255;
      return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  const fills = [];
  for (let node = element; node; node = node.parentElement) fills.unshift(getComputedStyle(node).backgroundColor);
  fills.forEach(paint);
  const background = luminance();
  paint(getComputedStyle(element).color);
  const text = luminance();
  return (Math.max(text, background) + 0.05) / (Math.min(text, background) + 0.05);
}
