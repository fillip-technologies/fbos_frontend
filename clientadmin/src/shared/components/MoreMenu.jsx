import '@/shared/components/more-menu.css'

// The less-used buttons of a page header, folded behind one "More" button. Put links and buttons
// with className="more-menu-item" inside; the menu closes when one is chosen.
export default function MoreMenu({ label = 'More', children }) {
  const close = (e) => {
    if (e.target.closest('a, button')) e.currentTarget.removeAttribute('open')
  }
  return (
    <details className="more-menu" onClick={close}>
      <summary className="btn secondary">{label}</summary>
      <div className="more-menu-list">{children}</div>
    </details>
  )
}
