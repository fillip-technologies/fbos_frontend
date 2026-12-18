import '@/features/delivery/project-outline.css'
import { Link } from 'react-router-dom'
import ProjectPlan from '@/features/delivery/components/ProjectPlan.jsx'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'

// The project's work in one place: the plan (milestones → stages → tasks) and, below it, every
// other task of the project. The old ?tab=plan / milestones / tasks / board links open here.
export default function ProjectWork(props) {
  const { project } = props
  const { user: me } = useAuth()
  return (
    <>
      {hasAccess(me, ACCESS.manageTasks) && (
        <div className="po-work-bar">
          <Link className="btn" to={`/tasks/new?project=${project.id}`}>+ New task</Link>
        </div>
      )}
      <ProjectPlan {...props} />
    </>
  )
}
