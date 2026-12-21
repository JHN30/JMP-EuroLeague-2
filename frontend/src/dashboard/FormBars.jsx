const FORM_WORD = { W: "win", L: "loss" };

export function FormKey({ standings }) {
  if (!standings.some(entry => entry.form?.length)) return null;
  return (
    <p className="form-key mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
      <span>Last five, oldest first</span>
      <span className="flex items-center gap-1"><i aria-hidden="true" className="is-win" />Win</span>
      <span className="flex items-center gap-1"><i aria-hidden="true" className="is-loss" />Loss</span>
    </p>
  );
}

// A club's last five results from its standings entry, oldest first, as slim bars: narrow enough to sit beside a full club name
// on Home's game cards and in its League table. Nothing without a form.
export default function FormBars({ entry }) {
  const form = [...(entry?.form ?? [])].sort((a, b) => a.resultOrdinal - b.resultOrdinal).slice(-5);
  if (form.length === 0) return <span className="form-bars" />;
  return (
    <span className="form-bars" role="img" aria-label={`Last ${form.length}, oldest first: ${form.map((f) => FORM_WORD[f.result] ?? "unknown").join(", ")}`}>
      {form.map((f) => <i key={f.resultOrdinal} className={f.result === "W" ? "is-win" : f.result === "L" ? "is-loss" : ""} />)}
    </span>
  );
}
