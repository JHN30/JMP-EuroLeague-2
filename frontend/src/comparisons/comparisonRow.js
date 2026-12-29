// Keep the visible precision and the difference in sync. Some feeds report rates as
// fractions and others as percentages, so subtract the formatted figures in their display units.
function numeric(shown) {
  return parseFloat(shown.replaceAll(",", "").replace("−", "-"));
}

export function comparisonRow(row) {
  const { a, b, direction, key } = row;
  const neutral = direction === "none" || direction === "neutral" || direction === "style";
  const lower = direction === "lower";
  const valid = Number.isFinite(a.value) && Number.isFinite(b.value);
  const percent = a.shown.endsWith("%") || b.shown.endsWith("%");
  const morePrecision = valid && a.shown === b.shown && a.value !== b.value && key !== "record";
  const display = (entry) => {
    if (!morePrecision) return entry;
    const value = entry.value * (row.scale ?? 1);
    const sign = entry.shown.startsWith("+") ? "+" : "";
    return { ...entry, shown: sign + value.toFixed(2) + (percent ? "%" : "") };
  };
  const left = display(a);
  const right = display(b);
  // Club places sort by negated position. Records compare by win percentage, never by subtracting scores.
  const delta = key === "record" ? a.value - b.value : numeric(left.shown) - numeric(right.shown);
  let better = null;
  if (valid && !neutral) {
    if (delta === 0) better = "level";
    else better = (lower ? a.value < b.value : a.value > b.value) ? "a" : "b";
  }
  const gap = Math.abs(Number(delta.toFixed(3)));
  const unit = percent ? " pp" : key === "place" ? (gap === 1 ? " place" : " places") : "";
  const sign = delta > 0 ? "+" : delta < 0 ? "−" : "";
  const difference = !valid || key === "record" ? "—" : sign + gap + (percent ? " pp" : "");
  return { ...row, a: left, b: right, valid, neutral, lower, better, difference, gap: gap + unit };
}
