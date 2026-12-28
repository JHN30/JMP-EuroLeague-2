// A short choice as a row of pressed buttons, used by the Advanced and Games tabs (teamProfile.css `.advanced-switch`).
export default function Switch({ label, choices, value, onChange, className = "" }) {
  return (
    <div role="group" aria-label={label} className={`advanced-switch ${className}`}>
      {choices.map((choice) => (
        <button key={choice.key} type="button" className="touch-target" aria-pressed={choice.key === value} onClick={() => onChange(choice.key)}>
          {choice.label}
        </button>
      ))}
    </div>
  );
}
