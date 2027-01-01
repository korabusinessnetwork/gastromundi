
export default function FLabel({ children, htmlFor }) {
  if (htmlFor) return <label htmlFor={htmlFor} className="impostos-admin__label">{children}</label>;
  return <div className="impostos-admin__label">{children}</div>;
}
