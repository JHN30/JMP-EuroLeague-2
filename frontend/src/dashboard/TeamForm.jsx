const FORM_WORD = { W: "win", L: "loss" };

export default function TeamForm({ entry }) {
  const form = [...(entry?.form ?? [])].sort((a, b) => a.resultOrdinal - b.resultOrdinal).slice(-5);
  if (form.length === 0) return null;
  return (
    <span className="team-form" role="img" aria-label={`Last ${form.length}, oldest first: ${form.map((f) => FORM_WORD[f.result] ?? "unknown").join(", ")}`}>
      {form.map(({ resultOrdinal, result }) => (
        <span key={resultOrdinal} className={result === "W" ? "is-win" : result === "L" ? "is-loss" : ""}>
          {FORM_WORD[result] ? result : "-"}
        </span>
      ))}
    </span>
  );
}
