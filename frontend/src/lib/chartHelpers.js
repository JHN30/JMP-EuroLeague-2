export function thinAxisLabels(labels, maxLabels) {
  if (!Array.isArray(labels) || labels.length <= maxLabels || maxLabels < 2) {
    return labels;
  }
  const lastIndex = labels.length - 1;
  const step = lastIndex / (maxLabels - 1);
  const keepIndexes = new Set();
  for (let i = 0; i < maxLabels; i += 1) {
    keepIndexes.add(Math.round(i * step));
  }
  keepIndexes.add(0);
  keepIndexes.add(lastIndex);
  return labels.map((label, index) => (keepIndexes.has(index) ? label : ""));
}

// A continuous single-hue scale for a 0-100 percentage: the neutral surface at 0, the full primary colour at 60, then on
// toward the text colour, so 60% and 100% stay apart. Its lightness only moves one way, so the order survives every form
// of colour-vision deficiency and greyscale. Built from theme variables via color-mix() so it re-themes automatically.
const RAMP_FULL_COLOR = 60;
const RAMP_END_MIX = 60;

export function efficiencyRamp(percentage) {
  const value = Number.isFinite(percentage) ? Math.min(100, Math.max(0, percentage)) : 0;
  if (value <= RAMP_FULL_COLOR) {
    return `color-mix(in oklab, var(--color-primary) ${((value / RAMP_FULL_COLOR) * 100).toFixed(1)}%, var(--color-base-300))`;
  }
  const beyond = ((value - RAMP_FULL_COLOR) / (100 - RAMP_FULL_COLOR)) * RAMP_END_MIX;
  return `color-mix(in oklab, var(--color-base-content) ${beyond.toFixed(1)}%, var(--color-primary))`;
}
