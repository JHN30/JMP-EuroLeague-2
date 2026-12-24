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

export default function FormBars({ entry, letters = false }) {
  const form = [...(entry?.form ?? [])].sort((a, b) => a.resultOrdinal - b.resultOrdinal).slice(-5);
  if (form.length === 0) return letters ? null : <span className="form-bars" />;
  return (
    <span className={letters ? "face-off-form" : "form-bars"} role="img" aria-label={`Last ${form.length}, oldest first: ${form.map((f) => FORM_WORD[f.result] ?? "unknown").join(", ")}`}>
      {form.map(({ resultOrdinal, result }) => (
        <i key={resultOrdinal} className={result === "W" ? "is-win" : result === "L" ? "is-loss" : ""}>
          {letters && (FORM_WORD[result] ? result : "-")}
        </i>
      ))}
    </span>
  );
}
