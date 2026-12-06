// A number from an API value, keeping a missing or non-numeric value as null (Number(null) would be 0). Numeric strings count.
export function toNumber(raw) {
  if (raw === null || raw === undefined) return null;
  const num = Number(raw);
  return Number.isFinite(num) ? num : null;
}
