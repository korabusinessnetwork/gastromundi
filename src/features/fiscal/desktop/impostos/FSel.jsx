
export default function FSel({ id, value, onChange, opts, placeholder, erro }) {
  return (
    <select
      id={id}
      value={value ?? ""}
      onChange={e => onChange(e.target.value)}
      aria-invalid={erro ? true : undefined}
      className={`impostos-admin__select${value ? "" : " impostos-admin__select--vazio"}${erro ? " impostos-admin__input--erro" : ""}`}
    >
      {placeholder && <option value="">{placeholder}</option>}
      {opts.map(o => <option key={o.v} value={o.v}>{o.l}</option>)}
    </select>
  );
}
