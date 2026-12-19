import '@fontsource-variable/geist'
import '@fontsource-variable/geist-mono'
import '@/shared/components/auth-frame.css'
import fillipLogoWhite from '@/assets/brand/fillip-logo-white.png'
import { Aurora, Marquee, Meteors, TextReveal } from '@/shared/components/Fx.jsx'

// The signed-out pages' frame: the story in the midnight frame on the left, the form
// on a bright sheet on the right. Styles in auth-frame.css, effects in Fx.jsx.
const MODULES = ['Sales', 'Billing & tax', 'Delivery', 'People', 'Assets', 'Planning', 'Inventory', 'Approvals', 'Knowledge', 'Insights']

export default function AuthFrame({ children }) {
  return (
    <div className="auth-split">
      <aside className="auth-story" aria-hidden="true">
        <Aurora />
        <div className="auth-grid" />
        <Meteors />
        <img className="auth-logo" src={fillipLogoWhite} alt="Fillip Technologies" />
        <div className="auth-copy">
          <p className="auth-product">
            <span className="auth-pulse" />
            FBOS business operating system
          </p>
          <p className="auth-headline">
            <TextReveal text="The whole business," delay={150} />{' '}
            <em><TextReveal text="in one ledger." delay={450} /></em>
          </p>
          <Marquee className="auth-modules" items={MODULES} />
        </div>
        <div className="auth-foot">
          <span>© {new Date().getFullYear()} Fillip Technologies</span>
        </div>
      </aside>
      <main className="auth-panel">{children}</main>
    </div>
  )
}
