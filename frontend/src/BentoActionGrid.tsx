import { useEffect, useRef, type ReactNode } from 'react'
import {
  ArrowUpRight, Bookmark, Code2, FileImage, GitBranch, History, Plus,
  Settings2, Terminal, X, type LucideIcon,
} from 'lucide-react'
import { motion } from 'framer-motion'

export type BentoActionId =
  | 'upload-screenshot'
  | 'add-code'
  | 'add-logs'
  | 'add-configuration'
  | 'new-investigation'
  | 'investigation-history'
  | 'explore-root-causes'
  | 'saved-solutions'

type BentoAction = {
  id: BentoActionId
  title: string
  description: string
  icon: LucideIcon
  size: 'large' | 'medium' | 'small'
}

const actions: BentoAction[] = [
  { id: 'upload-screenshot', title: 'Screenshots & Images', description: 'Capture errors and unexpected behavior.', icon: FileImage, size: 'large' },
  { id: 'add-code', title: 'Code & Commands', description: 'Add code, SQL and terminal commands.', icon: Code2, size: 'large' },
  { id: 'add-logs', title: 'Logs & Outputs', description: 'Add stack traces and console output.', icon: Terminal, size: 'medium' },
  { id: 'add-configuration', title: 'Configuration & Context', description: 'Share runtime and environment details.', icon: Settings2, size: 'medium' },
  { id: 'new-investigation', title: 'Start New Investigation', description: 'Begin a fresh debugging session.', icon: Plus, size: 'small' },
  { id: 'investigation-history', title: 'Investigation History', description: 'Revisit previous investigations.', icon: History, size: 'small' },
  { id: 'explore-root-causes', title: 'Explore Root Causes', description: 'View the cause-and-effect graph.', icon: GitBranch, size: 'small' },
  { id: 'saved-solutions', title: 'Saved Solutions', description: 'Access previously saved fixes.', icon: Bookmark, size: 'small' },
]

export function BentoActionIcon({ icon: Icon, className = '' }: { icon: LucideIcon; className?: string }) {
  return <span className={`bento-action-icon ${className}`} aria-hidden="true"><Icon size={19} strokeWidth={1.8} /></span>
}

export function BentoActionCard({ action, onClick }: { action: BentoAction; onClick: () => void }) {
  return <motion.button
    type="button"
    className={`bento-action-card bento-${action.size} bento-${action.id}`}
    onClick={onClick}
    whileHover={{ y: -3, scale: 1.008 }}
    whileTap={{ scale: 0.985, y: 1 }}
    transition={{ duration: 0.16, ease: 'easeOut' }}
    aria-label={`${action.title}. ${action.description}`}
  >
    <BentoActionIcon icon={action.icon} />
    <span className="bento-action-copy"><strong>{action.title}</strong><span>{action.description}</span></span>
    <ArrowUpRight className="bento-action-arrow" size={16} aria-hidden="true" />
  </motion.button>
}

export function BentoActionGrid({ onAction, onScreenshot, activeTitle }: {
  onAction: (action: Exclude<BentoActionId, 'upload-screenshot'>) => void
  onScreenshot: (file: File) => void
  activeTitle: string
}) {
  const fileInput = useRef<HTMLInputElement>(null)

  const activate = (action: BentoActionId) => {
    if (action === 'upload-screenshot') {
      fileInput.current?.click()
      return
    }
    onAction(action)
  }

  return <section className="bento-section" aria-labelledby="bento-heading">
    <div className="bento-heading">
      <div><h2 id="bento-heading">Quick actions</h2><p>{activeTitle ? `Add a clue to ${activeTitle}, or move on to the next step.` : 'Start an investigation to begin collecting clues.'}</p></div>
      <span className="bento-shortcut"><span className="bento-shortcut-dot" /> WORKSPACE SHORTCUTS</span>
    </div>
    <div className="bento-grid">
      {actions.map((action) => <BentoActionCard key={action.id} action={action} onClick={() => activate(action.id)} />)}
    </div>
    <input
      ref={fileInput}
      className="visually-hidden"
      type="file"
      accept="image/*"
      aria-label="Choose a screenshot to upload"
      onChange={(event) => {
        const file = event.currentTarget.files?.[0]
        if (file) onScreenshot(file)
        event.currentTarget.value = ''
      }}
    />
  </section>
}

export function ActionModal({ title, subtitle, onClose, children }: {
  title: string
  subtitle: string
  onClose: () => void
  children: ReactNode
}) {
  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [onClose])

  return <motion.div
      className="modal-backdrop"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      onClick={(event) => { if (event.target === event.currentTarget) onClose() }}
    >
      <motion.section
        className="modal clay-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="action-modal-title"
        initial={{ opacity: 0, y: 16, scale: 0.98 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        exit={{ opacity: 0, y: 8, scale: 0.98 }}
        transition={{ duration: 0.18 }}
      >
        <div className="modal-heading">
          <div><h2 id="action-modal-title">{title}</h2><p>{subtitle}</p></div>
          <button className="icon-button subtle-button" aria-label="Close dialog" onClick={onClose}><X size={18} /></button>
        </div>
        {children}
      </motion.section>
  </motion.div>
}
