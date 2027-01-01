
export default function FInp({ id, value, onChange, placeholder, maxLength, disabled, type = "text", inputMode, erro }) {
  return (
    <input
      id={id}
      type={type}
      value={value ?? ""}
      onChange={e => onChange(e.target.value)}
      placeholder={placeholder}
      maxLength={maxLength}
      disabled={disabled}
      inputMode={inputMode}
      aria-invalid={erro ? true : undefined}
      className={`impostos-admin__input${disabled ? " impostos-admin__input--disabled" : ""}${erro ? " impostos-admin__input--erro" : ""}`}
    />
  );
}
