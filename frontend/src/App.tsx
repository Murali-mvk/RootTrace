import { createElement, lazy, Suspense, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import {
  Activity, ArrowDownRight, ArrowRight, ArrowUpRight, BadgeCheck, Bell, BookOpen,
  Boxes, Braces, Bug, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight,
  CircleHelp, Clock3, Code2, Copy, Download, FileCode2, FileImage, FileText,
  Eye, EyeOff, Filter, FolderKanban, GitBranch, Layers3, LayoutDashboard, ListChecks, LoaderCircle,
  LockKeyhole, Mail, Menu, Moon, MoreHorizontal, Paperclip, Plus, Search, Send, Settings, ShieldAlert, Sparkles,
  Sun, TerminalSquare, Trash2, Upload, UserRound, X, Zap,
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { ActionModal, BentoActionGrid, type BentoActionId } from './BentoActionGrid'
import './App.css'

const ActivityChart = lazy(() => import('./Charts').then((module) => ({ default: module.ActivityChart })))
const CategoryChart = lazy(() => import('./Charts').then((module) => ({ default: module.CategoryChart })))
const ReportsBarChart = lazy(() => import('./Charts').then((module) => ({ default: module.ReportsBarChart })))
const RootCauseExplorer = lazy(() => import('./RootCauseExplorer'))

type EvidenceKind = 'Screenshot' | 'Code snippet' | 'Terminal output' | 'Error log' | 'Configuration'
type Severity = 'Critical' | 'High' | 'Medium' | 'Low'
type Status = 'Active' | 'Analyzing' | 'Resolved'
type Page = 'Overview' | 'Investigations' | 'New Investigation' | 'Evidence library' | 'Root cause explorer' | 'Solution workspace' | 'Solution history' | 'Reports' | 'Settings'

type Evidence = {
  id: string
  kind: EvidenceKind
  title: string
  content: string
  dataUrl?: string
  fileName?: string
}

type Investigation = {
  id: string
  title: string
  category: string
  severity: Severity
  language: string
  environment: string
  description: string
  tags: string[]
  status: Status
  createdAt: string
  rootCause: string
  evidence: Evidence[]
  verification: { label: string; done: boolean }[]
}

type PrototypeAccount = { name: string; email: string; password: string }
type PrototypeAuthResult = { ok: boolean; message?: string }
type NavItem = { label: Page; icon: typeof LayoutDashboard }

const STORAGE_KEY = 'roottrace-investigations-v1'
const THEME_KEY = 'roottrace-theme'
const evidenceKinds: EvidenceKind[] = ['Screenshot', 'Code snippet', 'Terminal output', 'Error log', 'Configuration']
const navItems: NavItem[] = [
  { label: 'Overview', icon: LayoutDashboard },
  { label: 'Investigations', icon: FolderKanban },
  { label: 'New Investigation', icon: Plus },
  { label: 'Evidence library', icon: Layers3 },
  { label: 'Root cause explorer', icon: GitBranch },
  { label: 'Solution history', icon: Clock3 },
  { label: 'Reports', icon: Activity },
  { label: 'Settings', icon: Settings },
]

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3600000).toISOString()
const makeSeed = (): Investigation[] => [
  {
    id: 'RT-1042', title: 'API timeout on checkout flow', category: 'Performance', severity: 'High',
    language: 'TypeScript', environment: 'Production · us-east-1', description: 'Checkout requests intermittently exceed the 5s gateway timeout after the latest catalog sync. The issue is most visible during peak traffic.',
    tags: ['api', 'timeout', 'checkout'], status: 'Active', createdAt: hoursAgo(2),
    rootCause: 'Database connection pool exhaustion during catalog sync',
    evidence: [
      { id: 'e1', kind: 'Error log', title: 'Gateway timeout trace', content: '2025-11-06T09:31:48Z ERROR checkout-api: upstream request timed out after 5000ms\nrequest_id=ck_7f82 route=/v2/checkout\npool_wait_ms=4832 active_connections=40 max_connections=40' },
      { id: 'e2', kind: 'Code snippet', title: 'Checkout data loader', content: 'const order = await db.orders.findOne({ id: orderId });\nconst inventory = await db.inventory.find({ sku: { $in: skus } });\nreturn buildCheckout(order, inventory);' },
      { id: 'e3', kind: 'Terminal output', title: 'Pool saturation snapshot', content: '$ kubectl exec checkout-api -- curl localhost:9090/metrics | grep db_pool\ndb_pool_active_connections 40\ndb_pool_wait_count_total 1248' },
    ],
    verification: [{ label: 'Increase connection pool capacity', done: false }, { label: 'Load-test checkout at peak concurrency', done: false }, { label: 'Confirm p95 latency stays below 800 ms', done: false }],
  },
  {
    id: 'RT-1041', title: 'Hydration mismatch in settings', category: 'Rendering', severity: 'Medium',
    language: 'React', environment: 'Staging · Chrome 131', description: 'Settings panel flashes and emits a hydration warning when loading a saved theme preference.',
    tags: ['react', 'hydration', 'theme'], status: 'Analyzing', createdAt: hoursAgo(19),
    rootCause: 'Client-only theme preference rendered before hydration',
    evidence: [
      { id: 'e4', kind: 'Error log', title: 'Console warning', content: 'Warning: Text content did not match. Server: "Light mode" Client: "Dark mode"\nat ThemeToggle (src/components/ThemeToggle.tsx:18)' },
      { id: 'e5', kind: 'Code snippet', title: 'Theme preference hook', content: 'const [theme, setTheme] = useState(() =>\n  localStorage.getItem("theme") ?? "light"\n);' },
    ],
    verification: [{ label: 'Read theme preference after hydration', done: true }, { label: 'Verify server and client render consistently', done: false }],
  },
  {
    id: 'RT-1038', title: 'Worker memory climbs overnight', category: 'Memory', severity: 'Critical',
    language: 'Python', environment: 'Production · background workers', description: 'Memory usage increases over the first 8 hours and triggers a worker restart.',
    tags: ['python', 'memory', 'worker'], status: 'Resolved', createdAt: hoursAgo(43),
    rootCause: 'Unclosed streaming response retained in retry handler',
    evidence: [
      { id: 'e6', kind: 'Error log', title: 'OOM kill event', content: 'worker-7 kernel: Memory cgroup out of memory: Killed process 2481 (python) total-vm:1938360kB' },
      { id: 'e7', kind: 'Code snippet', title: 'Retry stream handler', content: 'for attempt in range(3):\n    response = client.stream(url)\n    try:\n        return parse(response)\n    except RetryableError:\n        continue' },
    ],
    verification: [{ label: 'Close streaming responses on retry', done: true }, { label: 'Run a 24-hour soak test', done: true }],
  },
  {
    id: 'RT-1035', title: 'Webhook signature verification fails', category: 'Authentication', severity: 'Low',
    language: 'Node.js', environment: 'Production · webhook service', description: 'A small percentage of incoming partner webhooks fail signature validation.',
    tags: ['webhooks', 'crypto', 'node'], status: 'Resolved', createdAt: hoursAgo(96),
    rootCause: 'Request body was normalized before the signature was computed',
    evidence: [
      { id: 'e8', kind: 'Error log', title: 'Signature mismatch sample', content: 'signature_check_failed partner=orbit-pay expected=sha256:5d0c… received=sha256:15aa…' },
      { id: 'e9', kind: 'Configuration', title: 'Body parser config', content: 'app.use(express.json());\napp.post("/hooks/:partner", verifySignature, handleWebhook);' },
    ],
    verification: [{ label: 'Verify signature against raw request bytes', done: true }, { label: 'Replay partner delivery fixtures', done: true }],
  },
]

const categoryColors = ['#7965df', '#65c7a5', '#f0b878', '#e98d98', '#719edb']

function getAttachmentKind(file: File): EvidenceKind | null {
  if (file.type.startsWith('image/')) return 'Screenshot'
  const extension = file.name.slice(file.name.lastIndexOf('.')).toLowerCase()
  if (['.log', '.txt', '.out'].includes(extension)) return 'Error log'
  if (['.js', '.jsx', '.ts', '.tsx', '.py', '.java', '.go', '.rs', '.sql', '.sh'].includes(extension)) return 'Code snippet'
  if (['.json', '.yaml', '.yml', '.env', '.toml', '.ini', '.conf', '.config', '.xml', '.csv'].includes(extension) || file.type.startsWith('text/')) return 'Configuration'
  return null
}

function isInvestigationArray(value: unknown): value is Investigation[] {
  return Array.isArray(value) && value.every((item) =>
    typeof item === 'object' && item !== null &&
    typeof item.id === 'string' && typeof item.title === 'string' &&
    typeof item.createdAt === 'string' && Array.isArray(item.tags) &&
    Array.isArray(item.evidence) && Array.isArray(item.verification),
  )
}

function loadInitialWorkspace() {
  let investigations = makeSeed()
  let theme: 'light' | 'dark' = 'light'
  let errorMessage = ''
  try {
    const saved = localStorage.getItem(STORAGE_KEY)
    if (saved) {
      const parsed: unknown = JSON.parse(saved)
      if (isInvestigationArray(parsed)) investigations = parsed
      else errorMessage = 'Saved data is incomplete. Your demo workspace is still available.'
    }
    const savedTheme = localStorage.getItem(THEME_KEY)
    if (savedTheme === 'dark' || savedTheme === 'light') theme = savedTheme
  } catch (error) {
    console.error('Unable to load RootTrace demo data from local storage.', error)
    errorMessage = 'Saved data could not be loaded. Your demo workspace is still available.'
  }
  return { investigations, theme, errorMessage }
}

function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onerror = () => reject(new Error('The selected image could not be read.'))
    reader.onload = () => {
      const image = new Image()
      image.onerror = () => reject(new Error('The selected file is not a valid image.'))
      image.onload = () => {
        const scale = Math.min(1, 1400 / Math.max(image.width, image.height))
        const canvas = document.createElement('canvas')
        canvas.width = Math.max(1, Math.round(image.width * scale))
        canvas.height = Math.max(1, Math.round(image.height * scale))
        const context = canvas.getContext('2d')
        if (!context) {
          reject(new Error('Image processing is unavailable in this browser.'))
          return
        }
        context.fillStyle = '#ffffff'
        context.fillRect(0, 0, canvas.width, canvas.height)
        context.drawImage(image, 0, 0, canvas.width, canvas.height)
        resolve(canvas.toDataURL('image/jpeg', 0.78))
      }
      image.src = String(reader.result)
    }
    reader.readAsDataURL(file)
  })
}

function formatRelative(date: string) {
  const days = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 86400000))
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  return `${days} days ago`
}

function getIconForEvidence(kind: EvidenceKind) {
  if (kind === 'Screenshot') return FileImage
  if (kind === 'Code snippet') return Code2
  if (kind === 'Terminal output') return TerminalSquare
  if (kind === 'Configuration') return Settings
  return FileText
}

function App() {
  const [initialWorkspace] = useState(loadInitialWorkspace)
  const [investigations, setInvestigations] = useState<Investigation[]>(initialWorkspace.investigations)
  const [workspaceOpen, setWorkspaceOpen] = useState(false)
  const [prototypeAccount, setPrototypeAccount] = useState<PrototypeAccount | null>(null)
  const [profile, setProfile] = useState({ name: 'Morgan Lee', email: 'morgan@example.com' })
  const [page, setPage] = useState<Page>('Overview')
  const [pageBeforeNew, setPageBeforeNew] = useState<Page>('Overview')
  const [activeId, setActiveId] = useState('RT-1042')
  const [theme, setTheme] = useState<'light' | 'dark'>(initialWorkspace.theme)
  const [collapsed, setCollapsed] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false)
  const [search, setSearch] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)
  const [statusFilter, setStatusFilter] = useState('All status')
  const [draftAttachments, setDraftAttachments] = useState<File[]>([])
  const [creatingInvestigation, setCreatingInvestigation] = useState(false)
  const [editingEvidence, setEditingEvidence] = useState<Evidence | 'new' | null>(null)
  const [selectedEvidenceKind, setSelectedEvidenceKind] = useState<EvidenceKind>('Code snippet')
  const [selectedEvidenceFile, setSelectedEvidenceFile] = useState<File | null>(null)
  const [showConfirmDelete, setShowConfirmDelete] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [focusedEvidenceId, setFocusedEvidenceId] = useState<string | null>(null)
  const [toast, setToast] = useState(initialWorkspace.errorMessage)
  const [storageReady, setStorageReady] = useState(false)

  const active = investigations.find((item) => item.id === activeId) ?? investigations[0]
  const filteredInvestigations = useMemo(() => investigations.filter((item) => {
    const matchesSearch = `${item.title} ${item.id} ${item.category} ${item.tags.join(' ')}`.toLowerCase().includes(search.toLowerCase())
    return matchesSearch && (statusFilter === 'All status' || item.status === statusFilter)
  }), [investigations, search, statusFilter])

  useEffect(() => {
    const timer = window.setTimeout(() => setStorageReady(true), 140)
    return () => window.clearTimeout(timer)
  }, [])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  useEffect(() => {
    if (!storageReady) return
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(investigations))
    } catch (error) {
      console.error('Unable to save RootTrace investigations to local storage.', error)
      window.setTimeout(() => setToast('Could not save your latest change. Try removing a large screenshot.'), 0)
    }
  }, [investigations, storageReady])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 3500)
    return () => window.clearTimeout(timer)
  }, [toast])

  const openNewInvestigation = () => {
    setPageBeforeNew(page)
    setDraftAttachments([])
    setPage('New Investigation')
  }

  const closeNewInvestigation = () => {
    setDraftAttachments([])
    setPage(pageBeforeNew)
  }

  const addDraftAttachments = (files: File[]) => {
    const accepted: File[] = []
    const rejected: string[] = []
    for (const file of files) {
      const kind = getAttachmentKind(file)
      const sizeLimit = kind === 'Screenshot' ? 10 * 1024 * 1024 : 256 * 1024
      if (!kind) {
        rejected.push(`${file.name}: unsupported file type`)
      } else if (file.size > sizeLimit) {
        rejected.push(`${file.name}: file is too large`)
      } else if (!draftAttachments.some((item) => item.name === file.name && item.size === file.size && item.lastModified === file.lastModified)) {
        accepted.push(file)
      }
    }

    const remainingSlots = Math.max(0, 8 - draftAttachments.length)
    if (accepted.length > remainingSlots) rejected.push('You can attach up to 8 files.')
    setDraftAttachments((current) => [...current, ...accepted.slice(0, remainingSlots)])
    if (rejected.length) setToast(rejected.join('. '))
  }

  useEffect(() => {
    const handleShortcut = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        searchInputRef.current?.focus()
      }
    }
    window.addEventListener('keydown', handleShortcut)
    return () => window.removeEventListener('keydown', handleShortcut)
  }, [])

  const updateInvestigation = (id: string, updates: Partial<Investigation>) => {
    setInvestigations((items) => items.map((item) => item.id === id ? { ...item, ...updates } : item))
  }

  const changeTheme = (nextTheme: 'light' | 'dark') => {
    setTheme(nextTheme)
    try {
      localStorage.setItem(THEME_KEY, nextTheme)
    } catch (error) {
      console.error('Unable to save the RootTrace theme preference.', error)
      setToast('Your theme changed, but could not be saved.')
    }
  }

  const handleBentoAction = (action: Exclude<BentoActionId, 'upload-screenshot'>) => {
    if (action === 'new-investigation') {
      openNewInvestigation()
      return
    }
    if (action === 'explore-root-causes') {
      setPage('Root cause explorer')
      return
    }
    if (action === 'investigation-history' || action === 'saved-solutions') {
      setPage('Solution history')
      return
    }
    const kind: EvidenceKind = action === 'add-code' ? 'Code snippet'
      : action === 'add-logs' ? 'Error log'
        : 'Configuration'
    if (!active) {
      setToast('Create an investigation before attaching evidence.')
      openNewInvestigation()
      return
    }
    setSelectedEvidenceKind(kind)
    setSelectedEvidenceFile(null)
    setEditingEvidence('new')
  }

  const handleScreenshotAction = (file: File) => {
    if (!file.type.startsWith('image/')) {
      setToast('Choose an image file to add a screenshot.')
      return
    }
    if (file.size > 10 * 1024 * 1024) {
      setToast('The screenshot is larger than 10 MB. Choose a smaller image.')
      return
    }
    if (!active) {
      setToast('Create an investigation before attaching evidence.')
      openNewInvestigation()
      return
    }
    setSelectedEvidenceKind('Screenshot')
    setSelectedEvidenceFile(file)
    setEditingEvidence('new')
  }

  const handleNavigate = (label: NavItem['label']) => {
    setMobileNavOpen(false)
    if (label === 'New Investigation') {
      openNewInvestigation()
      return
    }
    setPage(label)
  }

  const openInvestigation = (id: string) => {
    setActiveId(id)
    setPage('Investigations')
  }

  const handleCreateInvestigation = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (creatingInvestigation) return
    const data = new FormData(event.currentTarget)
    const description = String(data.get('description') ?? '').trim()
    if (!description) {
      setToast('Describe the issue before starting the investigation.')
      return
    }
    setCreatingInvestigation(true)
    let evidence: Evidence[]
    try {
      evidence = await Promise.all(draftAttachments.map(async (file) => {
        const kind = getAttachmentKind(file)
        if (!kind) throw new Error(`Unsupported attachment: ${file.name}`)
        const dataUrl = kind === 'Screenshot' ? await compressImage(file) : undefined
        const content = kind === 'Screenshot' ? '' : await file.text()
        return {
          id: crypto.randomUUID(),
          kind,
          title: file.name,
          content,
          dataUrl,
          fileName: file.name,
        }
      }))
    } catch (error) {
      console.error('Unable to prepare investigation attachments.', error)
      setToast('One or more attachments could not be read. Remove them and try again.')
      return
    } finally {
      setCreatingInvestigation(false)
    }
    const firstLine = description.split(/\r?\n/).find((line) => line.trim())?.trim() ?? 'New investigation'
    const title = firstLine.length > 72 ? `${firstLine.slice(0, 69).trimEnd()}...` : firstLine
    const investigation: Investigation = {
      id: `RT-${Date.now().toString().slice(-6)}`,
      title,
      category: 'Application error',
      severity: 'Medium',
      language: 'Not specified',
      environment: 'Not specified',
      description,
      tags: [],
      status: 'Active',
      createdAt: new Date().toISOString(),
      rootCause: 'Not identified yet',
      evidence,
      verification: [{ label: 'Reproduce the reported issue', done: false }, { label: 'Verify the recommended fix', done: false }],
    }
    setInvestigations((items) => [investigation, ...items])
    setActiveId(investigation.id)
    setDraftAttachments([])
    setPage('Investigations')
    setToast('Investigation created and saved to this browser.')
  }

  const handleEvidenceSave = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!active || editingEvidence === null) return
    const data = new FormData(event.currentTarget)
    const kind = String(data.get('kind') ?? selectedEvidenceKind) as EvidenceKind
    const title = String(data.get('title') ?? '').trim()
    const content = String(data.get('content') ?? '')
    const file = data.get('file')
    const formImage = file instanceof File && file.size > 0 ? file : undefined
    const image = formImage ?? selectedEvidenceFile ?? undefined
    const finish = (dataUrl?: string) => {
      const old = editingEvidence === 'new' ? null : editingEvidence
      const evidence: Evidence = {
        id: old?.id ?? crypto.randomUUID(),
        kind,
        title: title || image?.name || kind,
        content,
        dataUrl: kind === 'Screenshot' ? dataUrl ?? old?.dataUrl : undefined,
        fileName: kind === 'Screenshot' ? image?.name ?? old?.fileName : undefined,
      }
      const next = old
        ? active.evidence.map((entry) => entry.id === old.id ? evidence : entry)
        : [...active.evidence, evidence]
      updateInvestigation(active.id, { evidence: next })
      setEditingEvidence(null)
      setSelectedEvidenceFile(null)
      setToast(old ? 'Evidence updated.' : 'Evidence added to this investigation.')
    }
    if (kind === 'Screenshot' && image) {
      if (image.size > 10 * 1024 * 1024) {
        setToast('The screenshot is larger than 10 MB. Choose a smaller image.')
        return
      }
      if (!image.type.startsWith('image/')) {
        setToast('Choose an image file to add a screenshot.')
        return
      }
      compressImage(image)
        .then((dataUrl) => finish(dataUrl))
        .catch((error: unknown) => {
          console.error('Unable to process the selected screenshot.', error)
          setToast('The screenshot could not be processed. Try another image.')
        })
      return
    }
    if (kind === 'Screenshot' && !image && (editingEvidence === 'new' || !editingEvidence.dataUrl)) {
      setToast('Choose an image file to add a screenshot.')
      return
    }
    finish()
  }

  const removeInvestigation = () => {
    if (!active) return
    const remaining = investigations.filter((item) => item.id !== active.id)
    setInvestigations(remaining)
    setActiveId(remaining[0]?.id ?? '')
    setShowConfirmDelete(false)
    setPage('Investigations')
    setToast('Investigation deleted.')
  }

  const runDemoAnalysis = () => {
    if (!active) return
    updateInvestigation(active.id, {
      rootCause: active.rootCause === 'Not identified yet' ? 'Database connection pool exhaustion during catalog sync' : active.rootCause,
      status: 'Analyzing',
    })
    setPage('Root cause explorer')
    setToast('Demo analysis complete · review the suggested cause and evidence links.')
  }

  const resolveInvestigation = () => {
    if (!active) return
    updateInvestigation(active.id, { status: active.status === 'Resolved' ? 'Active' : 'Resolved' })
    setToast(active.status === 'Resolved' ? 'Investigation reopened.' : 'Investigation marked as resolved.')
  }

  const enterDemoWorkspace = () => {
    setProfile({ name: 'Morgan Lee', email: 'morgan@example.com' })
    setWorkspaceOpen(true)
  }

  const signInToPrototype = (email: string, password: string): PrototypeAuthResult => {
    if (!prototypeAccount) {
      return { ok: false, message: 'No prototype account exists in this session. Create one first, or enter the demo workspace.' }
    }
    if (prototypeAccount.email !== email.trim().toLowerCase() || prototypeAccount.password !== password) {
      return { ok: false, message: 'Email or password does not match the prototype account created in this session.' }
    }
    setProfile({ name: prototypeAccount.name, email: prototypeAccount.email })
    setPage('Overview')
    setWorkspaceOpen(true)
    return { ok: true }
  }

  const createPrototypeAccount = (name: string, email: string, password: string): PrototypeAuthResult => {
    const normalizedEmail = email.trim().toLowerCase()
    if (prototypeAccount?.email === normalizedEmail) {
      return { ok: false, message: 'A prototype account with this email already exists in this session. Sign in instead.' }
    }
    const account = { name: name.trim(), email: normalizedEmail, password }
    setPrototypeAccount(account)
    setProfile({ name: account.name, email: account.email })
    setPage('Overview')
    setWorkspaceOpen(true)
    setToast('Prototype account created. This session is not protected by real authentication.')
    return { ok: true }
  }

  const signOutPrototype = () => {
    setWorkspaceOpen(false)
    setNotificationsOpen(false)
    setPage('Overview')
    setToast('')
  }

  const categoryData = useMemo(() => {
    const counts = investigations.reduce<Record<string, number>>((acc, item) => {
      acc[item.category] = (acc[item.category] ?? 0) + 1
      return acc
    }, {})
    return Object.entries(counts).map(([name, value]) => ({ name, value }))
  }, [investigations])

  if (!workspaceOpen) {
    return <LoginPage
      theme={theme}
      onTheme={changeTheme}
      onEnterDemo={enterDemoWorkspace}
      onSignIn={signInToPrototype}
      onCreateAccount={createPrototypeAccount}
      accountExists={prototypeAccount !== null}
    />
  }

  return (
    <div className={`app-shell ${collapsed ? 'sidebar-collapsed' : ''}`}>
      <aside className={`sidebar clay-panel ${mobileNavOpen ? 'mobile-open' : ''}`}>
        <div className="brand-row">
          <div className="brand-mark"><GitBranch size={19} strokeWidth={2.2} /></div>
          {!collapsed && <span className="brand-name">roottrace<span>.</span></span>}
          <button className="icon-button collapse-button" aria-label="Collapse sidebar" title="Collapse sidebar" onClick={() => setCollapsed(!collapsed)}>
            {collapsed ? <ChevronRight size={17} /> : <ChevronLeft size={17} />}
          </button>
        </div>
        {!collapsed && <button className="workspace-switcher" onClick={() => setToast('This prototype includes one local workspace. Workspace switching is not connected to a team service.')}>
          <div className="workspace-avatar">{profile.name.split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</div>
          <span className="workspace-copy"><strong>{profile.name.split(' ')[0]}’s workspace</strong><small>Local prototype</small></span>
          <ChevronDown size={16} />
        </button>}
        <div className="nav-caption">{!collapsed && 'WORKSPACE'}</div>
        <nav className="main-nav" aria-label="Main navigation">
          {navItems.map(({ label, icon: Icon }) => {
            const selected = label === page || (label === 'Root cause explorer' && page === 'Solution workspace')
            const isDivider = label === 'Solution history'
            return <button key={label} className={`nav-link ${selected ? 'active' : ''} ${isDivider ? 'nav-divider' : ''}`} onClick={() => handleNavigate(label)} title={label}>
              <Icon size={18} strokeWidth={selected ? 2.2 : 1.8} /><span>{label}</span>
              {label === 'Investigations' && !collapsed && <span className="nav-count">{investigations.length}</span>}
            </button>
          })}
        </nav>
        {!collapsed && <div className="sidebar-bottom">
          <button type="button" className="help-card" onClick={() => setToast('Tip: press Ctrl K to search investigations. Your changes save automatically on this device.')}>
            <div className="help-icon"><CircleHelp size={17} /></div>
            <div><strong>Need a hand?</strong><span>Quick tips & shortcuts</span></div>
            <ChevronRight size={15} />
          </button>
          <div className="profile-row">
            <div className="profile-avatar">{profile.name.charAt(0).toUpperCase()}</div>
            <div className="profile-copy"><strong>{profile.name}</strong><span>{profile.email}</span></div>
            <button type="button" className="profile-signout" onClick={signOutPrototype} title="Sign out of prototype workspace">Sign out</button>
          </div>
        </div>}
      </aside>

      <main className="main-area">
        <header className="topbar">
          <button className="icon-button mobile-menu" aria-label="Open navigation" onClick={() => setMobileNavOpen(!mobileNavOpen)}><Menu size={20} /></button>
          <div className="breadcrumb"><span>Workspace</span><ChevronRight size={14} /><strong>{page}</strong></div>
          <div className="topbar-actions">
            <div className={`search-field ${mobileSearchOpen ? 'search-open' : ''}`}>
              <button className="search-trigger" aria-label="Open search" onClick={() => { setMobileSearchOpen(!mobileSearchOpen); window.setTimeout(() => searchInputRef.current?.focus(), 0) }}><Search size={16} /></button>
              <input ref={searchInputRef} aria-label="Search investigations" placeholder="Search investigations..." value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { setPage('Investigations'); setMobileSearchOpen(false) } }} />
              <kbd>Ctrl K</kbd>
            </div>
            <button className="icon-button theme-toggle" aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`} title="Toggle theme" onClick={() => changeTheme(theme === 'light' ? 'dark' : 'light')}>{theme === 'light' ? <Moon size={18} /> : <Sun size={18} />}</button>
            <button className="icon-button profile-quick-action" aria-label="Account profile" title={`Sign out ${profile.name}`} onClick={signOutPrototype}><UserRound size={18} /></button>
            <div className="notification-wrap">
              <button className="icon-button notification-button" aria-label="Notifications" title="Notifications" aria-expanded={notificationsOpen} onClick={() => setNotificationsOpen((open) => !open)}><Bell size={18} />{investigations.some((item) => item.status !== 'Resolved') && <i />}</button>
              {notificationsOpen && <div className="notification-popover" role="dialog" aria-label="Workspace notifications">
                <div className="notification-heading"><strong>Workspace updates</strong><span>{investigations.filter((item) => item.status !== 'Resolved').length} open</span></div>
                {investigations.filter((item) => item.status !== 'Resolved').slice(0, 3).map((item) => <button key={item.id} className="notification-item" onClick={() => { setNotificationsOpen(false); openInvestigation(item.id) }}><span className="notification-dot" /><span><strong>{item.title}</strong><small>{item.status} · {item.severity} severity</small></span><ChevronRight size={14} /></button>)}
                <button className="notification-view-all" onClick={() => { setNotificationsOpen(false); setPage('Investigations') }}>View investigations <ArrowRight size={14} /></button>
              </div>}
            </div>
          </div>
        </header>

        <div className="page-content">
          {!storageReady ? <LoadingView /> : <>
            {page === 'Overview' && <Dashboard
              investigations={investigations}
              categoryData={categoryData}
              onOpen={openInvestigation}
              onCreate={openNewInvestigation}
              onViewAll={() => setPage('Investigations')}
              onAction={handleBentoAction}
              onScreenshot={handleScreenshotAction}
              activeTitle={active?.title ?? ''}
              userName={profile.name}
              onViewActivity={() => setPage('Investigations')}
              onShowCategoryInfo={() => setPage('Reports')}
            />}
            {page === 'New Investigation' && <NewInvestigationChat
              attachments={draftAttachments}
              onAttachFiles={addDraftAttachments}
              onRemoveAttachment={(file) => setDraftAttachments((items) => items.filter((item) => item !== file))}
              onCancel={closeNewInvestigation}
              onSubmit={handleCreateInvestigation}
              isSubmitting={creatingInvestigation}
            />}
            {page === 'Investigations' && <InvestigationWorkspace
              active={active}
              investigations={filteredInvestigations}
              search={search}
              statusFilter={statusFilter}
              onStatusFilter={setStatusFilter}
              onNew={openNewInvestigation}
              onOpen={openInvestigation}
              onUpdate={(updates) => active && updateInvestigation(active.id, updates)}
              onDelete={() => setShowConfirmDelete(true)}
              onAddEvidence={(kind) => { setSelectedEvidenceKind(kind ?? 'Code snippet'); setEditingEvidence('new') }}
              onEditEvidence={(evidence) => { setSelectedEvidenceKind(evidence.kind); setEditingEvidence(evidence) }}
              onDeleteEvidence={(id) => active && updateInvestigation(active.id, { evidence: active.evidence.filter((evidence) => evidence.id !== id) })}
              onAnalyze={runDemoAnalysis}
              onResolve={resolveInvestigation}
              onToast={setToast}
              focusedEvidenceId={focusedEvidenceId}
            />}
            {page === 'Evidence library' && <EvidenceLibrary investigations={investigations} onOpen={openInvestigation} onEdit={onEvidenceEdit} />}
            {page === 'Root cause explorer' && <ExplorerPage active={active} onUpdate={(updates) => active && updateInvestigation(active.id, updates)} onSolution={() => setPage('Solution workspace')} onOpenEvidence={(id) => { setFocusedEvidenceId(id); setPage('Investigations') }} />}
            {page === 'Solution workspace' && <SolutionWorkspace active={active} onUpdate={(updates) => active && updateInvestigation(active.id, updates)} onBack={() => setPage('Root cause explorer')} onToast={setToast} />}
            {page === 'Solution history' && <HistoryPage investigations={investigations} onOpen={openInvestigation} />}
            {page === 'Reports' && <ReportsPage investigations={investigations} categoryData={categoryData} />}
            {page === 'Settings' && <SettingsPage theme={theme} onTheme={changeTheme} onReset={resetDemoData} />}
          </>}
        </div>
        <footer className="app-footer"><span>RootTrace <span className="footer-dot">·</span> Developer workspace</span><span><span className="live-dot" /> All changes saved locally</span></footer>
      </main>

      <AnimatePresence>
        {editingEvidence !== null && active && <EvidenceModal evidence={editingEvidence === 'new' ? null : editingEvidence} kind={selectedEvidenceKind} initialFile={selectedEvidenceFile} onClose={() => { setEditingEvidence(null); setSelectedEvidenceFile(null) }} onSubmit={handleEvidenceSave} />}
        {showConfirmDelete && <ActionModal title="Delete investigation?" subtitle="This action removes the investigation and its evidence from this browser." onClose={() => setShowConfirmDelete(false)}>
          <div className="confirm-actions"><button className="button button-quiet" onClick={() => setShowConfirmDelete(false)}>Keep investigation</button><button className="button button-danger" onClick={removeInvestigation}><Trash2 size={16} /> Delete permanently</button></div>
        </ActionModal>}
      </AnimatePresence>
      <AnimatePresence>{toast && <motion.div className="toast-message" role="status" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }}><CheckCircle2 size={17} />{toast}<button aria-label="Dismiss notification" onClick={() => setToast('')}><X size={15} /></button></motion.div>}</AnimatePresence>
    </div>
  )

  function resetDemoData() {
    setInvestigations(makeSeed())
    setActiveId('RT-1042')
    setToast('Demo workspace restored.')
  }

  function onEvidenceEdit(investigationId: string, evidence: Evidence) {
    setActiveId(investigationId)
    setSelectedEvidenceKind(evidence.kind)
    setEditingEvidence(evidence)
    setPage('Investigations')
  }
}

function LoginPage({ theme, onTheme, onEnterDemo, onSignIn, onCreateAccount, accountExists }: {
  theme: 'light' | 'dark'
  onTheme: (theme: 'light' | 'dark') => void
  onEnterDemo: () => void
  onSignIn: (email: string, password: string) => PrototypeAuthResult
  onCreateAccount: (name: string, email: string, password: string) => PrototypeAuthResult
  accountExists: boolean
}) {
  const [showPassword, setShowPassword] = useState(false)
  const [remember, setRemember] = useState(true)
  const [notice, setNotice] = useState('')
  const [authView, setAuthView] = useState<'welcome' | 'sign-in' | 'create-account'>('welcome')

  const submitSignIn = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const result = onSignIn(String(data.get('email') ?? ''), String(data.get('password') ?? ''))
    if (!result.ok) setNotice(result.message ?? 'Could not sign in to the prototype account.')
  }

  const submitCreateAccount = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    const name = String(data.get('name') ?? '').trim()
    const email = String(data.get('email') ?? '')
    const password = String(data.get('password') ?? '')
    const confirmPassword = String(data.get('confirmPassword') ?? '')
    if (password !== confirmPassword) {
      setNotice('Passwords do not match.')
      return
    }
    const result = onCreateAccount(name, email, password)
    if (!result.ok) setNotice(result.message ?? 'Could not create a prototype account.')
  }

  const screenClass = authView === 'welcome' ? 'login-shell-welcome' : authView === 'sign-in' ? 'login-shell-sign-in' : 'login-shell-sign-up'

  return <main className={`login-shell ${screenClass}`}>
    <div className="login-decoration login-orb login-orb-one" aria-hidden="true" />
    <div className="login-decoration login-orb login-orb-two" aria-hidden="true" />
    <div className="login-decoration login-spark login-spark-one" aria-hidden="true">✦</div>
    <div className="login-layout">
      <section className="login-story" aria-labelledby="login-story-title">
        <header className="login-brand">
          <span className="login-brand-icon"><GitBranch size={22} strokeWidth={2.2} /></span>
          <span>RootTrace<span className="login-brand-period">.</span></span>
          {authView === 'sign-in' && <button className="login-home-button" type="button" onClick={() => setAuthView('welcome')}>Back</button>}
        </header>
        <p className="login-tagline">Find the cause. Understand the evidence. Fix the problem.</p>
        <div className="login-story-copy">
          <span className="login-kicker"><span className="live-dot" /> EVIDENCE-BASED DEBUGGING</span>
          <h1 id="login-story-title">Debug smarter.<br />Find the real cause.</h1>
          <p>Bring your technical evidence together, uncover root causes and discover reliable solutions.</p>
        </div>
        <div className="login-features">
          <article className="login-feature">
            <span className="login-feature-icon login-feature-lavender"><FileImage size={18} /></span>
            <span><strong>Multi-source evidence</strong><small>Screenshots, code, commands and logs.</small></span>
          </article>
          <article className="login-feature">
            <span className="login-feature-icon login-feature-mint"><GitBranch size={18} /></span>
            <span><strong>Intelligent analysis</strong><small>Connect clues to uncover likely causes.</small></span>
          </article>
          <article className="login-feature">
            <span className="login-feature-icon login-feature-peach"><CheckCircle2 size={18} /></span>
            <span><strong>Guided solutions</strong><small>Understand errors and verify your fixes.</small></span>
          </article>
        </div>
        <div className="login-preview-wrap" aria-label="RootTrace investigation workspace preview">
          <div className="login-preview">
            <aside className="preview-sidebar">
              <div className="preview-mark"><GitBranch size={13} /></div>
              <div className="preview-nav preview-nav-active"><LayoutDashboard size={12} /><span>Overview</span></div>
              <div className="preview-nav"><FolderKanban size={12} /><span>Investigations</span></div>
              <div className="preview-nav"><Layers3 size={12} /><span>Evidence library</span></div>
              <div className="preview-nav"><GitBranch size={12} /><span>Root cause explorer</span></div>
              <div className="preview-recent-label">RECENT</div>
              <div className="preview-recent"><i className="preview-dot preview-dot-red" /><span>API timeout on checkout</span></div>
              <div className="preview-recent"><i className="preview-dot preview-dot-amber" /><span>Hydration mismatch</span></div>
              <div className="preview-recent"><i className="preview-dot preview-dot-green" /><span>Worker memory leak</span></div>
            </aside>
            <div className="preview-main">
              <div className="preview-topline"><span>INVESTIGATION · RT-1042</span><span className="preview-status"><i /> Active</span></div>
              <h2>API timeout on checkout flow</h2>
              <p>Requests exceed the 5s gateway timeout after the latest catalog sync.</p>
              <div className="preview-evidence-grid">
                <span><FileImage size={13} /><b>Images</b><small>02 files</small></span>
                <span><Code2 size={13} /><b>Code</b><small>01 snippet</small></span>
                <span><TerminalSquare size={13} /><b>Logs</b><small>03 entries</small></span>
                <span><Settings size={13} /><b>Context</b><small>02 details</small></span>
              </div>
              <div className="preview-problem">
                <span>PROBLEM DESCRIPTION</span>
                <div className="preview-lines"><i /><i /><i /></div>
              </div>
              <div className="preview-analysis">
                <span className="preview-analysis-icon"><Sparkles size={12} /></span>
                <span><b>Possible root cause</b><small>Connection pool saturation during catalog sync</small></span>
                <strong>92%</strong>
              </div>
              <button className="preview-analyze" type="button" onClick={onEnterDemo}><Sparkles size={12} /> Analyze evidence <ArrowRight size={12} /></button>
            </div>
          </div>
        </div>
        <footer className="login-story-footer"><ShieldAlert size={14} /> Secure <i /> Reliable <i /> Built for smarter debugging</footer>
      </section>

      <section className="login-panel-wrap" aria-label="Account access">
        <button className="login-theme-toggle" type="button" onClick={() => onTheme(theme === 'light' ? 'dark' : 'light')} aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}>
          {theme === 'light' ? <Moon size={17} /> : <Sun size={17} />}
          <span>{theme === 'light' ? 'Dark mode' : 'Light mode'}</span>
        </button>
        <div className="login-card">
          <div className="login-user-icon"><UserRound size={23} /></div>
          {authView === 'welcome' ? <>
            <div className="login-card-heading">
              <span className="login-welcome-label">YOUR DEBUGGING WORKSPACE</span>
              <h2>Welcome to RootTrace</h2>
              <p>Sign in or create an account to get started.</p>
            </div>
            <div className="login-welcome-actions">
              <button type="button" className="login-submit" onClick={() => setAuthView('sign-in')}>Log in <ArrowRight size={17} /></button>
              <button type="button" className="login-secondary" onClick={() => setAuthView('create-account')}>Sign up</button>
            </div>
          </> : authView === 'sign-in' ? <>
            <div className="login-card-heading">
              <span className="login-welcome-label">WELCOME BACK</span>
              <h2>Welcome Back</h2>
              <p>Sign in to continue your debugging journey.</p>
            </div>
            <form className="login-form" onSubmit={submitSignIn}>
              <label className="login-field">
                <span>Email address</span>
                <span className="login-input-wrap"><Mail size={17} /><input type="email" name="email" autoComplete="email" placeholder="you@company.com" required /></span>
              </label>
              <label className="login-field">
                <span>Password</span>
                <span className="login-input-wrap"><LockKeyhole size={17} /><input type={showPassword ? 'text' : 'password'} name="password" autoComplete="current-password" placeholder="Enter your password" required /><button type="button" className="login-password-toggle" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></span>
              </label>
              <div className="login-options">
                <label className="login-remember"><input type="checkbox" checked={remember} onChange={(event) => setRemember(event.target.checked)} /><span>Remember me</span></label>
                <button type="button" className="login-text-button" onClick={() => setNotice('Password recovery is not available because authentication is not connected in this demo.')}>Forgot password?</button>
              </div>
              <button type="submit" className="login-submit">Sign In <ArrowRight size={17} /></button>
            </form>
            <div className="login-divider"><span>{accountExists ? 'PROTOTYPE ACCOUNT READY' : 'NEW TO ROOTTRACE?'}</span></div>
            <button type="button" className="login-create-account" onClick={() => { setNotice(''); setAuthView('create-account') }}>Create an account <ArrowRight size={15} /></button>
          </> : <>
            <div className="login-card-heading">
              <span className="login-welcome-label">START YOUR WORKSPACE</span>
              <h2>Create an Account</h2>
              <p>Set up your RootTrace debugging workspace.</p>
            </div>
            <form className="login-form login-register-form" onSubmit={submitCreateAccount}>
              <label className="login-field">
                <span>Full name</span>
                <span className="login-input-wrap"><UserRound size={17} /><input type="text" name="name" autoComplete="name" placeholder="Morgan Lee" required /></span>
              </label>
              <label className="login-field">
                <span>Work email</span>
                <span className="login-input-wrap"><Mail size={17} /><input type="email" name="email" autoComplete="email" placeholder="you@company.com" required /></span>
              </label>
              <label className="login-field">
                <span>Password</span>
                <span className="login-input-wrap"><LockKeyhole size={17} /><input type={showPassword ? 'text' : 'password'} name="password" autoComplete="new-password" placeholder="Create a strong password" minLength={8} required /><button type="button" className="login-password-toggle" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></span>
              </label>
              <label className="login-field">
                <span>Confirm password</span>
                <span className="login-input-wrap"><LockKeyhole size={17} /><input type={showPassword ? 'text' : 'password'} name="confirmPassword" autoComplete="new-password" placeholder="Repeat your password" minLength={8} required /></span>
              </label>
              <label className="login-remember login-terms"><input type="checkbox" required /><span>I agree to the Terms and Privacy Policy.</span></label>
              <button type="submit" className="login-submit">Create account <ArrowRight size={17} /></button>
            </form>
            <div className="login-divider"><span>ALREADY HAVE AN ACCOUNT?</span></div>
            <button type="button" className="login-create-account" onClick={() => { setNotice(''); setAuthView('sign-in') }}>Back to sign in <ArrowRight size={15} /></button>
          </>}
          {notice && <p className="login-notice" role="status">{notice}</p>}
          <p className="prototype-auth-note"><ShieldAlert size={13} /> Prototype only: accounts exist in memory for this session. No server, secure session, or real authentication is connected.</p>
        </div>
        <p className="login-security"><ShieldAlert size={14} /> Secure <i /> Reliable <i /> Built for smarter debugging</p>
      </section>
    </div>
  </main>
}

function Dashboard({ investigations, categoryData, onOpen, onCreate, onViewAll, onAction, onScreenshot, activeTitle, userName, onViewActivity, onShowCategoryInfo }: {
  investigations: Investigation[]
  categoryData: { name: string; value: number }[]
  onOpen: (id: string) => void
  onCreate: () => void
  onViewAll: () => void
  onAction: (action: Exclude<BentoActionId, 'upload-screenshot'>) => void
  onScreenshot: (file: File) => void
  activeTitle: string
  userName: string
  onViewActivity: () => void
  onShowCategoryInfo: () => void
}) {
  const [todayLabel] = useState(() => new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' }).toUpperCase())
  const activeCount = investigations.filter((item) => item.status !== 'Resolved').length
  const resolvedCount = investigations.filter((item) => item.status === 'Resolved').length
  const recent = [...investigations].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 4)
  const stats = [
    { title: 'Total investigations', value: investigations.length, change: '+12.8%', icon: FolderKanban, color: 'violet', note: 'vs. last month', up: true },
    { title: 'Active investigations', value: activeCount, change: '2 need attention', icon: Activity, color: 'amber', note: 'across your workspace', up: false },
    { title: 'Resolved issues', value: resolvedCount, change: '+18.2%', icon: BadgeCheck, color: 'green', note: 'vs. last month', up: true },
    { title: 'Avg. resolution time', value: '4.2h', change: '−24%', icon: Clock3, color: 'blue', note: 'faster this month', up: true },
  ]
  return <motion.div className="dashboard-page page-enter" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
    <div className="page-heading heading-with-action">
      <div><div className="eyebrow"><span className="live-dot" /> {todayLabel}</div><h1>Good morning! Ready to solve something?</h1><p>Your debugging workspace is ready. Let’s investigate.</p></div>
      <button className="button button-primary" onClick={onCreate}><Plus size={17} /> New investigation</button>
    </div>
    <div className="stats-grid">{stats.map(({ title, value, change, icon: Icon, color, note, up }) =>
      <motion.article className="stat-card clay-panel" key={title} whileHover={{ y: -3 }}>
        <div className="stat-top"><span className="stat-label">{title}</span><span className={`stat-icon ${color}`}><Icon size={18} /></span></div>
        <div className="stat-value">{value}</div>
        <div className="stat-foot"><span className={`stat-change ${color}`}>{typeof value === 'string' || up ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{change}</span><span>{note}</span></div>
      </motion.article>)}
    </div>
    <BentoActionGrid activeTitle={activeTitle} onAction={onAction} onScreenshot={onScreenshot} />
    <div className="dashboard-charts">
      <section className="panel activity-panel">
        <div className="section-heading"><div><h2>Investigation activity</h2><p>Issues created and resolved over the last 7 days</p></div><button className="select-button" onClick={onViewActivity}>View investigations <ChevronRight size={14} /></button></div>
        <div className="chart-legend"><span><i className="legend-dot violet-dot" /> Created</span><span><i className="legend-dot green-dot" /> Resolved</span></div>
        <div className="chart-area"><Suspense fallback={<div className="chart-skeleton" />}><ActivityChart /></Suspense></div>
      </section>
      <section className="panel category-panel">
        <div className="section-heading"><div><h2>Error categories</h2><p>Where issues are coming from</p></div><button className="icon-button subtle-button" aria-label="Open category report" onClick={onShowCategoryInfo}><MoreHorizontal size={18} /></button></div>
        <div className="category-chart">
          <Suspense fallback={<div className="chart-skeleton" />}><CategoryChart data={categoryData} colors={categoryColors} onSelect={(category) => onOpen(investigations.find((item) => item.category === category)?.id ?? investigations[0]?.id)} /></Suspense>
          <div className="donut-label"><strong>{investigations.length}</strong><span>total issues</span></div>
        </div>
        <div className="category-legend">{categoryData.slice(0, 4).map((item, index) => <button key={item.name} onClick={() => onOpen(investigations.find((issue) => issue.category === item.name)?.id ?? investigations[0]?.id)}><i style={{ background: categoryColors[index % categoryColors.length] }} /><span>{item.name}</span><strong>{item.value}</strong></button>)}</div>
      </section>
    </div>
    <div className="dashboard-bottom">
      <section className="panel recent-panel">
        <div className="section-heading"><div><h2>Recent investigations</h2><p>Pick up where you left off</p></div><button className="text-button" onClick={onViewAll}>View all <ChevronRight size={15} /></button></div>
        <div className="investigation-table">
          <div className="table-header"><span>ISSUE</span><span>SEVERITY</span><span>STATUS</span><span>UPDATED</span><span /></div>
          {recent.map((item) => <button className="table-row" key={item.id} onClick={() => onOpen(item.id)}>
            <span className="issue-cell"><span className={`issue-icon ${item.category.toLowerCase()}`}><Bug size={15} /></span><span><strong>{item.title}</strong><small>{item.id} <i>·</i> {item.category}</small></span></span>
            <span><StatusBadge status={item.severity} /></span><span><StatusBadge status={item.status} /></span><span className="updated-cell">{formatRelative(item.createdAt)}</span><ChevronRight size={16} className="row-chevron" />
          </button>)}
        </div>
      </section>
      <ActivityTimeline investigations={investigations} userName={userName} onViewActivity={onViewActivity} />
    </div>
  </motion.div>
}

function StatusBadge({ status }: { status: Severity | Status }) {
  return <span className={`status-badge ${status.toLowerCase()}`}><i />{status}</span>
}

function ActivityTimeline({ investigations, userName, onViewActivity }: { investigations: Investigation[]; userName: string; onViewActivity: () => void }) {
  const events = [...investigations].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 4)
  return <section className="panel timeline-panel"><div className="section-heading"><div><h2>Activity</h2><p>Latest workspace updates</p></div><button className="icon-button subtle-button" aria-label="View all activity" onClick={onViewActivity}><MoreHorizontal size={18} /></button></div>
    <div className="timeline">{events.map((item, index) => <div className="timeline-event" key={item.id}><span className={`timeline-icon timeline-${index}`}><Activity size={14} /></span><div><p><strong>{item.status === 'Resolved' ? 'Resolved' : 'Updated'} an investigation</strong></p><span>{item.title}</span><small>{formatRelative(item.createdAt)} · {userName}</small></div></div>)}</div>
    <button className="timeline-more" onClick={onViewActivity}>View activity log <ChevronRight size={14} /></button>
  </section>
}

function NewInvestigationChat({ attachments, onAttachFiles, onRemoveAttachment, onCancel, onSubmit, isSubmitting }: {
  attachments: File[]
  onAttachFiles: (files: File[]) => void
  onRemoveAttachment: (file: File) => void
  onCancel: () => void
  onSubmit: (event: FormEvent<HTMLFormElement>) => void
  isSubmitting: boolean
}) {
  return <motion.div className="new-chat-page page-enter" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
    <div className="new-chat-toolbar">
      <span className="new-chat-label"><Sparkles size={14} /> NEW INVESTIGATION</span>
      <button className="button button-quiet button-small" onClick={onCancel}><ChevronLeft size={15} /> Back</button>
    </div>
    <section className="chat-conversation" aria-label="New investigation chat">
      <div className="chat-welcome">
        <span className="chat-welcome-mark"><GitBranch size={21} /></span>
        <h1>What are you debugging?</h1>
        <p>Describe what’s happening and add any logs, code, or screenshots that could help.</p>
      </div>
      <form className="chat-composer-form" onSubmit={onSubmit}>
        <div className="chat-composer">
          {attachments.length > 0 && <div className="attachment-chips" aria-label="Attached evidence">
            {attachments.map((file) => <span className="attachment-chip" key={`${file.name}-${file.lastModified}`}>
              {getAttachmentKind(file) === 'Screenshot' ? <FileImage size={15} /> : <FileText size={15} />}
              <span title={file.name}>{file.name}</span>
              <button type="button" aria-label={`Remove ${file.name}`} onClick={() => onRemoveAttachment(file)}><X size={13} /></button>
            </span>)}
          </div>}
          <label className="visually-hidden" htmlFor="investigation-description">Describe the technical problem</label>
          <textarea id="investigation-description" name="description" rows={3} placeholder="Message RootTrace about the issue..." required autoFocus onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              event.currentTarget.form?.requestSubmit()
            }
          }} />
          <div className="chat-composer-toolbar">
            <label className="composer-attach chat-attach" title="Attach images, logs, code, or configuration files">
              <Paperclip size={17} /><span>Attach files</span>
              <input type="file" multiple accept="image/*,.txt,.log,.out,.js,.jsx,.ts,.tsx,.py,.java,.go,.rs,.sql,.sh,.json,.yaml,.yml,.env,.toml,.ini,.conf,.config,.xml,.csv" onChange={(event: ChangeEvent<HTMLInputElement>) => {
                onAttachFiles(Array.from(event.currentTarget.files ?? []))
                event.currentTarget.value = ''
              }} />
            </label>
            <span className="chat-composer-note">Enter to send · Shift + Enter for a new line</span>
            <button className="chat-send-button" type="submit" aria-label="Start investigation" title="Start investigation" disabled={isSubmitting}>
              {isSubmitting ? <LoaderCircle size={18} className="chat-send-loading" /> : <Send size={17} />}
            </button>
          </div>
        </div>
        <p className="chat-disclaimer">Up to 8 files · 10 MB per image · 256 KB per text file. Analysis tools are demo-only.</p>
      </form>
    </section>
  </motion.div>
}

function InvestigationWorkspace({ active, investigations, search, statusFilter, onStatusFilter, onOpen, onNew, onUpdate, onDelete, onAddEvidence, onEditEvidence, onDeleteEvidence, onAnalyze, onResolve, onToast, focusedEvidenceId }: {
  active?: Investigation
  investigations: Investigation[]
  search: string
  statusFilter: string
  onStatusFilter: (filter: string) => void
  onOpen: (id: string) => void
  onNew: () => void
  onUpdate: (updates: Partial<Investigation>) => void
  onDelete: () => void
  onAddEvidence: (kind?: EvidenceKind) => void
  onEditEvidence: (evidence: Evidence) => void
  onDeleteEvidence: (id: string) => void
  onAnalyze: () => void
  onResolve: () => void
  onToast: (message: string) => void
  focusedEvidenceId: string | null
}) {
  const [expandedEvidence, setExpandedEvidence] = useState<string | null>(focusedEvidenceId)
  const issueTitleRef = useRef<HTMLInputElement>(null)
  const [draftEvidenceOpen, setDraftEvidenceOpen] = useState(false)
  const copySummary = async () => {
    try {
      await navigator.clipboard.writeText(`${active?.title ?? ''}\n${active?.id ?? ''}\n${active?.description ?? ''}`)
      onToast('Investigation summary copied.')
    } catch (error) {
      console.error('Unable to copy the investigation summary.', error)
      onToast('Clipboard access is unavailable in this browser.')
    }
  }
  if (!active) return <EmptyState title="No investigations yet" message="Create an investigation to start tracing a bug to its root cause." action="New investigation" onAction={onNew} />
  const complete = Math.min(100, Math.round((active.evidence.length / 5) * 100))
  const technologies = [active.language, ...active.tags.filter((tag) => !active.language.toLowerCase().includes(tag.toLowerCase())).slice(0, 3)]
  const selectableInvestigations = investigations.some((item) => item.id === active.id) ? investigations : [active, ...investigations]

  return <motion.div className="investigations-page page-enter" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
    <div className="page-heading workspace-heading">
      <div><div className="eyebrow"><span className="breadcrumb-link">Investigations</span><ChevronRight size={12} /> {active.id}</div><h1>Investigation details</h1><p>Captured {formatRelative(active.createdAt)} <span className="inline-dot">·</span> Last updated just now</p></div>
      <div className="heading-actions"><button className="button button-quiet delete-workspace" title="Delete investigation" onClick={onDelete}><Trash2 size={16} /><span>Delete</span></button><button className="button button-outline" onClick={onResolve}>{active.status === 'Resolved' ? <Activity size={16} /> : <Check size={16} />}{active.status === 'Resolved' ? 'Reopen' : 'Mark resolved'}</button><button className="button button-primary" onClick={onAnalyze}><Sparkles size={16} /> Analyze evidence</button></div>
    </div>
    <div className="workspace-toolbar">
      <div className="investigation-switcher"><span className="switcher-label">INVESTIGATION</span><select aria-label="Select investigation" value={active.id} onChange={(event) => onOpen(event.target.value)}>{selectableInvestigations.map((item) => <option key={item.id} value={item.id}>{item.id} — {item.title}</option>)}</select><ChevronDown size={14} /></div>
      <div className="toolbar-right"><label className="button button-quiet toolbar-filter"><Filter size={15} /><select aria-label="Filter investigations by status" value={statusFilter} onChange={(event) => onStatusFilter(event.target.value)}><option>All status</option><option>Active</option><option>Analyzing</option><option>Resolved</option></select><ChevronDown size={13} /></label><button className="icon-button subtle-button" aria-label="Copy investigation summary" onClick={() => { void copySummary() }}><Copy size={16} /></button></div>
    </div>
    {search && <div className="search-result-note"><Search size={12} />Showing {investigations.length} matching investigation{investigations.length === 1 ? '' : 's'} for “{search}”</div>}
    <div className="workspace-grid">
      <section className="panel issue-panel"><div className="section-heading"><div><h2>Issue details</h2><p>Context for the investigation</p></div><button className="icon-button subtle-button" aria-label="Focus issue title" onClick={() => issueTitleRef.current?.focus()}><MoreHorizontal size={17} /></button></div>
        <div className="issue-fields">
          <label className="field"><span>Issue title</span><input ref={issueTitleRef} value={active.title} onChange={(event) => onUpdate({ title: event.target.value })} /></label>
          <div className="field-pair"><label className="field"><span>Category</span><select value={active.category} onChange={(event) => onUpdate({ category: event.target.value })}><option>Performance</option><option>Rendering</option><option>Memory</option><option>Authentication</option><option>Network</option><option>Application error</option></select></label><label className="field"><span>Severity</span><select value={active.severity} onChange={(event) => onUpdate({ severity: event.target.value as Severity })}><option>Critical</option><option>High</option><option>Medium</option><option>Low</option></select></label></div>
          <div className="field-pair"><label className="field"><span>Language</span><input value={active.language} onChange={(event) => onUpdate({ language: event.target.value })} /></label><label className="field"><span>Environment</span><input value={active.environment} onChange={(event) => onUpdate({ environment: event.target.value })} /></label></div>
          <label className="field"><span>Description</span><textarea rows={4} value={active.description} onChange={(event) => onUpdate({ description: event.target.value })} /></label>
          <div className="field"><span>Tags</span><div className="tag-list">{active.tags.map((tag) => <button className="tag-chip" key={tag} onClick={() => onUpdate({ tags: active.tags.filter((item) => item !== tag) })}>{tag}<X size={11} /></button>)}<button className="add-tag" onClick={() => { const tag = window.prompt('Add a tag'); if (tag?.trim()) onUpdate({ tags: [...active.tags, tag.trim()] }) }}><Plus size={12} /> Add tag</button></div></div>
        </div>
      </section>
      <section className="evidence-column"><div className="evidence-heading"><div><div className="section-overline">COLLECTED CONTEXT</div><h2>Evidence <span className="count-pill">{active.evidence.length}</span></h2><p>Attach clues that help connect symptoms to the cause.</p></div><button className="button button-outline button-small" onClick={() => setDraftEvidenceOpen(!draftEvidenceOpen)}><Plus size={15} /> Add evidence</button></div>
        {draftEvidenceOpen && <div className="evidence-type-picker">{evidenceKinds.map((kind) => <button key={kind} onClick={() => onAddEvidence(kind)}><EvidenceIcon kind={kind} />{kind}</button>)}</div>}
        <button className="upload-zone" onClick={() => onAddEvidence('Screenshot')}><span className="upload-icon"><Upload size={19} /></span><span><strong>Upload a screenshot or file</strong><small>PNG, JPG, GIF or WEBP · up to 10 MB</small></span><span className="browse-link">Browse files</span></button>
        {active.evidence.length === 0 ? <div className="empty-evidence"><div><FileText size={22} /></div><strong>No evidence added yet</strong><span>Add code, logs, screenshots or configuration details.</span><button className="text-button" onClick={() => onAddEvidence('Code snippet')}>Add your first clue <ChevronRight size={14} /></button></div> :
          <div className="evidence-list">{active.evidence.map((item) => {
            const Icon = getIconForEvidence(item.kind)
            const expanded = expandedEvidence === item.id
            return <article className={`evidence-card ${expanded ? 'expanded' : ''}`} key={item.id}>
              <button className="evidence-summary" onClick={() => setExpandedEvidence(expanded ? null : item.id)}><span className={`evidence-kind-icon ${item.kind === 'Error log' ? 'error-kind' : item.kind === 'Screenshot' ? 'image-kind' : ''}`}><Icon size={17} /></span><span className="evidence-copy"><strong>{item.title}</strong><small>{item.kind} <i>·</i> {item.fileName ?? 'Added just now'}</small></span><span className="evidence-complete"><CheckCircle2 size={15} /></span><ChevronDown size={15} className="evidence-chevron" /></button>
              {expanded && <div className="evidence-expanded">
                {item.dataUrl && <img className="evidence-preview" src={item.dataUrl} alt={item.title} />}
                {item.content && <pre className={item.kind === 'Code snippet' || item.kind === 'Terminal output' || item.kind === 'Error log' ? 'code-panel' : 'config-panel'}>{item.content}</pre>}
                <div className="evidence-actions"><button onClick={() => onEditEvidence(item)}><Braces size={13} /> Edit evidence</button><button className="danger-text" onClick={() => onDeleteEvidence(item.id)}><Trash2 size={13} /> Remove</button></div>
              </div>}
            </article>
          })}</div>}
      </section>
      <aside className="workspace-aside">
        <section className="panel completeness-panel"><div className="section-heading"><div><h2>Evidence health</h2><p>Build a stronger signal</p></div><CircleHelp size={15} className="muted-icon" /></div>
          <div className="completeness-number"><strong>{complete}<small>%</small></strong><span>{complete >= 80 ? 'Looking solid' : 'A few more clues will help'}</span></div>
          <div className="progress-track"><motion.div className="progress-value" initial={{ width: 0 }} animate={{ width: `${complete}%` }} /></div>
          <div className="evidence-progress-label"><span>{active.evidence.length} of 5 recommended</span><span>{complete >= 80 ? 'Complete' : 'In progress'}</span></div>
          <div className="recommended-list">{['Error message or log', 'Related code path', 'Runtime environment'].map((label, index) => <div key={label} className={index < active.evidence.length ? 'done' : ''}><span>{index < active.evidence.length ? <Check size={11} /> : <span>{index + 1}</span>}</span>{label}</div>)}</div>
        </section>
        <section className="panel technologies-panel"><div className="section-heading"><div><h2>Detected stack</h2><p>From your investigation</p></div><span className="scan-indicator"><i /> Live</span></div>
          <div className="technology-list">{technologies.map((technology, index) => <span className="technology-chip" key={`${technology}-${index}`}><span className={`tech-dot tech-${index}`} />{technology}</span>)}</div>
          <button className="add-technology" onClick={() => { const technology = window.prompt('Add a technology'); if (technology?.trim()) onUpdate({ tags: [...active.tags, technology.trim()] }) }}><Plus size={13} /> Add technology</button>
        </section>
        <section className="panel status-panel"><div className="section-heading"><div><h2>Investigation status</h2><p>Keep your team in sync</p></div></div>
          <div className="status-current"><StatusBadge status={active.status} /><span>Updated just now</span></div>
          <div className="status-actions"><button className="button button-primary button-full" onClick={onAnalyze}><Sparkles size={15} /> Run demo analysis</button><span><ShieldAlert size={13} /> Clearly labeled demo analysis</span></div>
        </section>
      </aside>
    </div>
    <div className="workspace-bottom-note"><span><Zap size={14} /> Changes save automatically</span><span>Private to this browser</span></div>
  </motion.div>
}

function EvidenceIcon({ kind }: { kind: EvidenceKind }) {
  return createElement(getIconForEvidence(kind), { size: 15 })
}

function EvidenceLibrary({ investigations, onOpen, onEdit }: {
  investigations: Investigation[]
  onOpen: (id: string) => void
  onEdit: (id: string, evidence: Evidence) => void
}) {
  const [query, setQuery] = useState('')
  const evidence = investigations.flatMap((item) => item.evidence.map((entry) => ({ ...entry, investigation: item }))).filter(({ title, content, investigation }) => `${title} ${content} ${investigation.title}`.toLowerCase().includes(query.toLowerCase()))
  return <motion.div className="page-enter secondary-page" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
    <PageHeader eyebrow="KNOWLEDGE BASE" title="Evidence library" description="Every clue, connected to the investigation it came from." action={<span className="count-pill">{evidence.length} items</span>} />
    <div className="library-toolbar"><label className="search-field library-search"><Search size={16} /><input placeholder="Search evidence..." value={query} onChange={(event) => setQuery(event.target.value)} /></label><span className="muted-copy">Across {investigations.length} investigations</span></div>
    {evidence.length ? <div className="library-grid">{evidence.map((item) => {
      const Icon = getIconForEvidence(item.kind)
      return <motion.button className="library-card clay-panel" key={item.id} whileHover={{ y: -2 }} onClick={() => onEdit(item.investigation.id, item)}>
        <div className="library-card-top"><span className="evidence-kind-icon"><Icon size={17} /></span><span className="library-kind">{item.kind}</span><MoreHorizontal size={17} /></div>
        {item.dataUrl ? <img src={item.dataUrl} alt="" className="library-thumb" /> : <pre className="library-preview">{item.content || 'No preview available'}</pre>}
        <strong>{item.title}</strong><span className="library-linked" onClick={(event) => { event.stopPropagation(); onOpen(item.investigation.id) }}><FolderKanban size={13} />{item.investigation.title}<ChevronRight size={13} /></span>
      </motion.button>
    })}</div> : <EmptyState title="No evidence found" message="Try another search, or add evidence from an investigation." />}
  </motion.div>
}

function ExplorerPage({ active, onUpdate, onSolution, onOpenEvidence }: { active?: Investigation; onUpdate: (updates: Partial<Investigation>) => void; onSolution: () => void; onOpenEvidence: (evidenceId: string) => void }) {
  return <motion.div className="page-enter explorer-page" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
    <PageHeader eyebrow="SIGNATURE WORKSPACE" title="Root cause explorer" description={active ? <>Trace the chain behind <strong>{active.title}</strong>.</> : 'Map symptoms, evidence, and possible causes.'} action={<div className="explorer-heading-actions"><div className="demo-label"><Sparkles size={13} /> DEMO ANALYSIS</div><button className="button button-outline button-small" onClick={onSolution}>Solution workspace <ChevronRight size={13} /></button></div>} />
    {!active ? <EmptyState title="Choose an investigation" message="Create an investigation to explore cause and effect." /> : <Suspense fallback={<LoadingView />}><RootCauseExplorer
      title={active.title}
      rootCause={active.rootCause}
      evidenceCount={active.evidence.length}
      onSelectRootCause={(rootCause) => onUpdate({ rootCause })}
      onOpenEvidence={onOpenEvidence}
    /></Suspense>}
  </motion.div>
}

function SolutionWorkspace({ active, onUpdate, onBack, onToast }: {
  active?: Investigation
  onUpdate: (updates: Partial<Investigation>) => void
  onBack: () => void
  onToast: (message: string) => void
}) {
  if (!active) return <EmptyState title="No investigation selected" message="Select an investigation before reviewing a solution." />
  const checksDone = active.verification.filter((item) => item.done).length
  const progress = active.verification.length ? Math.round((checksDone / active.verification.length) * 100) : 0
  const toggleCheck = (index: number) => onUpdate({ verification: active.verification.map((item, current) => current === index ? { ...item, done: !item.done } : item) })
  const addCheck = () => {
    const label = window.prompt('What should be verified?')
    if (label?.trim()) onUpdate({ verification: [...active.verification, { label: label.trim(), done: false }] })
  }
  const copyText = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      onToast('Copied to clipboard.')
    } catch (error) {
      console.error('Unable to copy the solution snippet.', error)
      onToast('Clipboard access is unavailable in this browser.')
    }
  }
  const command = 'npm run test -- --run\nnpm run build'
  const snippet = 'const client = new Pool({\n  max: 60,\n  idleTimeoutMillis: 30_000,\n  connectionTimeoutMillis: 5_000,\n});\n\n// Keep background syncs isolated from checkout traffic.'
  return <motion.div className="page-enter solution-page" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
    <div className="solution-heading"><div><div className="eyebrow"><button onClick={onBack}>Root cause explorer</button><ChevronRight size={12} /> SOLUTION</div><h1>Turn the diagnosis into a fix.</h1><p>A practical path from root cause to verified resolution.</p></div><StatusBadge status={active.status} /></div>
    <div className="solution-layout">
      <div className="solution-main">
        <section className="panel root-cause-card"><div className="root-cause-icon"><GitBranch size={19} /></div><div><span className="solution-overline">IDENTIFIED ROOT CAUSE</span><h2>{active.rootCause}</h2><p>Concurrent catalog synchronization is consuming the shared database connections. Checkout requests wait in the pool until the gateway timeout is reached.</p></div><span className="solution-confidence">92% confidence</span></section>
        <section className="panel solution-section"><div className="section-heading"><div><h2>Recommended fix</h2><p>Increase safe capacity and isolate background work.</p></div><span className="fix-label"><Sparkles size={12} /> DEMO SUGGESTION</span></div>
          <div className="fix-step"><span>1</span><div><strong>Raise the connection pool limit</strong><p>Set the maximum above peak checkout concurrency and monitor saturation before increasing it further.</p></div></div>
          <div className="fix-step"><span>2</span><div><strong>Separate catalog sync workload</strong><p>Use a dedicated pool or queue for background synchronization so it cannot starve the checkout path.</p></div></div>
          <div className="fix-step"><span>3</span><div><strong>Add pool wait observability</strong><p>Alert on sustained wait time and active connections approaching the configured maximum.</p></div></div>
        </section>
        <section className="panel solution-section"><div className="section-heading"><div><h2>Example configuration</h2><p>Adjust values for your database and traffic profile.</p></div><button className="text-button" onClick={() => copyText(snippet)}><Copy size={13} /> Copy</button></div><div className="code-label"><FileCode2 size={13} /> TypeScript</div><pre className="solution-code">{snippet}</pre><div className="code-label command-label"><TerminalSquare size={13} /> Verify locally</div><div className="command-box"><code>{command}</code><button aria-label="Copy verification commands" onClick={() => copyText(command)}><Copy size={13} /></button></div></section>
        <section className="panel solution-section"><div className="section-heading"><div><h2>Supporting evidence</h2><p>{active.evidence.length} clue{active.evidence.length === 1 ? '' : 's'} linked to this diagnosis</p></div></div><div className="supporting-evidence">{active.evidence.slice(0, 3).map((item) => <div key={item.id}><span className="evidence-kind-icon"><EvidenceIcon kind={item.kind} /></span><span><strong>{item.title}</strong><small>{item.kind}</small></span><CheckCircle2 size={15} /></div>)}</div></section>
      </div>
      <aside className="solution-aside">
        <section className="panel verification-panel"><div className="section-heading"><div><h2>Verification checklist</h2><p>Confirm the fix, step by step</p></div><button className="icon-button subtle-button" onClick={addCheck} aria-label="Add verification step"><Plus size={16} /></button></div><div className="verification-progress"><strong>{progress}%</strong><div className="progress-track"><motion.div className="progress-value" initial={{ width: 0 }} animate={{ width: `${progress}%` }} /></div><span>{checksDone} of {active.verification.length} complete</span></div><div className="checklist">{active.verification.map((item, index) => <label key={`${index}-${item.label}`} className={item.done ? 'checked' : ''}><input type="checkbox" checked={item.done} onChange={() => toggleCheck(index)} /><span className="custom-checkbox"><Check size={11} /></span><span>{item.label}</span></label>)}</div><button className="button button-primary button-full" disabled={progress < 100} onClick={() => { onUpdate({ status: 'Resolved' }); onToast('All checks complete. Investigation resolved.') }}>{progress === 100 ? <CheckCircle2 size={15} /> : <ListChecks size={15} />}{progress === 100 ? 'Mark investigation resolved' : 'Complete verification first'}</button></section>
        <section className="panel solution-note"><div className="solution-note-icon"><ShieldAlert size={16} /></div><div><strong>Validate before shipping</strong><p>This is demo analysis, not an AI-generated or production-verified fix. Test changes in your own environment.</p></div></section>
      </aside>
    </div>
  </motion.div>
}

function HistoryPage({ investigations, onOpen }: { investigations: Investigation[]; onOpen: (id: string) => void }) {
  const resolved = investigations.filter((item) => item.status === 'Resolved')
  return <motion.div className="page-enter secondary-page" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
    <PageHeader eyebrow="LEARN FROM EVERY FIX" title="Solution history" description="A searchable record of what you diagnosed and how you fixed it." action={<span className="count-pill">{resolved.length} resolved</span>} />
    <div className="history-layout"><section className="panel history-list"><div className="section-heading"><div><h2>Resolved investigations</h2><p>Previously diagnosed and verified</p></div></div>
      {resolved.length ? resolved.map((item) => <button className="history-item" key={item.id} onClick={() => onOpen(item.id)}><span className="history-check"><Check size={17} /></span><span className="history-copy"><strong>{item.title}</strong><span>{item.rootCause}</span><small>{item.id} <i>·</i> {item.language} <i>·</i> {formatRelative(item.createdAt)}</small></span><ChevronRight size={17} /></button>) : <div className="empty-state compact"><strong>No resolved issues yet</strong><span>Mark an investigation resolved to build your solution history.</span></div>}
    </section><div className="panel history-insight"><div className="insight-icon"><BookOpen size={19} /></div><h2>Your team’s memory,<br />getting smarter.</h2><p>Every resolution adds context your team can use next time a familiar symptom appears.</p><div className="insight-stat"><strong>{investigations.reduce((sum, item) => sum + item.evidence.length, 0)}</strong><span>pieces of evidence collected</span></div></div></div>
  </motion.div>
}

function ReportsPage({ investigations, categoryData }: { investigations: Investigation[]; categoryData: { name: string; value: number }[] }) {
  const [exporting, setExporting] = useState(false)
  const exportReport = () => {
    const payload = JSON.stringify({ generatedAt: new Date().toISOString(), investigations }, null, 2)
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([payload], { type: 'application/json' }))
    link.download = 'roottrace-workspace-report.json'
    link.click()
    URL.revokeObjectURL(link.href)
    setExporting(true)
    window.setTimeout(() => setExporting(false), 1200)
  }
  return <motion.div className="page-enter secondary-page" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
    <PageHeader eyebrow="WORKSPACE INSIGHTS" title="Reports" description="Understand trends in your team’s debugging workflow." action={<button className="button button-primary" onClick={exportReport}>{exporting ? <Check size={16} /> : <Download size={16} />}{exporting ? 'Exported' : 'Export report'}</button>} />
    <div className="report-stats"><div className="panel report-stat"><span>Resolution rate</span><strong>{investigations.length ? Math.round((investigations.filter((item) => item.status === 'Resolved').length / investigations.length) * 100) : 0}%</strong><small><span className="green-text">↑ 8.4%</span> vs. previous period</small></div><div className="panel report-stat"><span>Evidence collected</span><strong>{investigations.reduce((sum, item) => sum + item.evidence.length, 0)}</strong><small>Across {investigations.length} investigations</small></div><div className="panel report-stat"><span>Open investigations</span><strong>{investigations.filter((item) => item.status !== 'Resolved').length}</strong><small>Active and analyzing</small></div></div>
    <div className="reports-grid"><section className="panel report-chart"><div className="section-heading"><div><h2>Weekly activity</h2><p>Investigation volume in the last 7 days</p></div></div><div className="report-chart-inner"><Suspense fallback={<div className="chart-skeleton" />}><ReportsBarChart /></Suspense></div></section>
      <section className="panel report-chart"><div className="section-heading"><div><h2>Issue breakdown</h2><p>By category</p></div></div><div className="report-category-list">{categoryData.map((item, index) => <div key={item.name}><span><i style={{ background: categoryColors[index % categoryColors.length] }} />{item.name}</span><strong>{item.value}</strong><div><i style={{ width: `${Math.max(4, (item.value / Math.max(1, investigations.length)) * 100)}%`, background: categoryColors[index % categoryColors.length] }} /></div></div>)}</div></section></div>
    <section className="panel report-findings">
      <div className="section-heading"><div><h2>Investigation findings</h2><p>Problem descriptions, evidence, identified root causes, and resolution steps.</p></div></div>
      {investigations.length ? <div className="report-finding-list">{investigations.map((item) => (
        <article className="report-finding-card" key={item.id}>
          <div className="report-finding-header"><div><h3>{item.title}</h3><span>{item.id} · {item.category}</span></div><StatusBadge status={item.status} /></div>
          <div className="report-finding-grid">
            <section className="report-finding-block"><h4>Problem description</h4><p>{item.description || 'No problem description was provided.'}</p></section>
            <section className="report-finding-block"><h4>Evidence findings <span>({item.evidence.length})</span></h4>
              {item.evidence.length ? <div className="report-evidence-list">{item.evidence.map((evidence) => (
                <details className="report-evidence-item" key={evidence.id}>
                  <summary><strong>{evidence.title}</strong><span>{evidence.kind}</span></summary>
                  {evidence.dataUrl ? <p>Image evidence attached ({evidence.fileName ?? evidence.title}). View it in the Evidence library.</p> : <pre>{evidence.content || 'No text content was captured.'}</pre>}
                </details>
              ))}</div> : <p>No evidence has been attached.</p>}
            </section>
            <section className="report-finding-block report-root-cause"><h4>Root cause found</h4><p>{item.rootCause || 'Not identified yet'}</p></section>
            <section className="report-finding-block"><h4>Resolution steps</h4>
              {item.verification.length ? <ul className="report-resolution-list">{item.verification.map((step, index) => <li key={`${step.label}-${index}`}><span>{step.label}</span><small>{step.done ? 'Verified' : 'Pending'}</small></li>)}</ul> : <p>No resolution steps have been recorded.</p>}
            </section>
          </div>
        </article>
      ))}</div> : <EmptyState title="No investigation findings yet" message="Create an investigation to see its problem description, evidence, and root cause here." />}
    </section>
  </motion.div>
}

function SettingsPage({ theme, onTheme, onReset }: { theme: 'light' | 'dark'; onTheme: (theme: 'light' | 'dark') => void; onReset: () => void }) {
  return <motion.div className="page-enter secondary-page" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
    <PageHeader eyebrow="PREFERENCES" title="Settings" description="Tune your RootTrace workspace to the way you work." />
    <div className="settings-layout"><section className="panel settings-panel"><div className="settings-section-head"><div className="settings-section-icon"><Sun size={17} /></div><div><h2>Appearance</h2><p>Choose the surface that feels right.</p></div></div><div className="settings-option"><div><strong>Color theme</strong><span>Light or dark clay surfaces</span></div><div className="theme-choice"><button className={theme === 'light' ? 'selected' : ''} onClick={() => onTheme('light')}><Sun size={15} /> Light</button><button className={theme === 'dark' ? 'selected' : ''} onClick={() => onTheme('dark')}><Moon size={15} /> Dark</button></div></div>
      <div className="settings-divider" /><div className="settings-section-head"><div className="settings-section-icon"><Boxes size={17} /></div><div><h2>Demo workspace</h2><p>Investigations and evidence save in this browser.</p></div></div><div className="settings-option"><div><strong>Restore sample data</strong><span>Replace your workspace with the original demo investigations.</span></div><button className="button button-outline" onClick={onReset}>Restore demo data</button></div>
      <div className="settings-divider" /><div className="settings-section-head"><div className="settings-section-icon"><ShieldAlert size={17} /></div><div><h2>Analysis</h2><p>Keep the scope of simulated insights clear.</p></div></div><div className="demo-analysis-note"><Sparkles size={16} /><span><strong>Demo analysis only</strong><br />Root cause suggestions are illustrative and are not generated by an AI service.</span></div>
    </section><aside className="panel settings-aside"><div className="settings-brand-mark"><GitBranch size={20} /></div><span className="settings-version">ROOTTRACE · DEMO</span><h2>Find the cause.<br />Understand the evidence.<br /><span>Fix the problem.</span></h2><p>Your investigations stay on this device. No account or backend connection is required.</p><div className="privacy-indicator"><span className="live-dot" /> Local-first workspace</div></aside></div>
  </motion.div>
}

function PageHeader({ eyebrow, title, description, action }: { eyebrow: string; title: string; description: ReactNode; action?: ReactNode }) {
  return <div className="page-heading heading-with-action"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action}</div>
}

function EmptyState({ title, message, action, onAction }: { title: string; message: string; action?: string; onAction?: () => void }) {
  return <div className="empty-state"><div className="empty-state-icon"><FileCode2 size={23} /></div><strong>{title}</strong><span>{message}</span>{action && <button className="button button-primary" onClick={onAction}><Plus size={15} />{action}</button>}</div>
}

function LoadingView() {
  return <div className="loading-view" aria-label="Loading workspace"><div className="loading-top"><span /><span /></div><div className="loading-cards"><span /><span /><span /><span /></div><div className="loading-body"><span /><span /></div><LoaderCircle size={21} className="loader" /></div>
}

function EvidenceModal({ evidence, kind, initialFile, onClose, onSubmit }: { evidence: Evidence | null; kind: EvidenceKind; initialFile: File | null; onClose: () => void; onSubmit: (event: FormEvent<HTMLFormElement>) => void }) {
  const [selectedKind, setSelectedKind] = useState<EvidenceKind>(evidence?.kind ?? kind)
  return <ActionModal title={evidence ? 'Edit evidence' : 'Add evidence'} subtitle="Keep supporting clues attached to this investigation." onClose={onClose}>
    <form className="modal-form" onSubmit={onSubmit}>
      <label className="field full"><span>Evidence type</span><select name="kind" value={selectedKind} onChange={(event) => setSelectedKind(event.target.value as EvidenceKind)}>{evidenceKinds.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label className="field full"><span>Title</span><input name="title" defaultValue={evidence?.title ?? ''} placeholder={selectedKind === 'Screenshot' ? 'Screenshot title' : 'Give this evidence a name'} autoFocus={selectedKind === 'Screenshot'} /></label>
      {selectedKind === 'Screenshot' && <div className="upload-input"><FileImage size={18} /><label><strong>{initialFile?.name ?? evidence?.fileName ?? 'Choose an image'}</strong><span>PNG, JPG, GIF or WEBP · up to 10 MB</span><input name="file" type="file" accept="image/*" /></label></div>}
      {evidence?.dataUrl && selectedKind === 'Screenshot' && <img className="modal-image-preview" src={evidence.dataUrl} alt={evidence.title} />}
      {selectedKind !== 'Screenshot' && <label className="field full"><span>{selectedKind} content</span><textarea name="content" rows={7} defaultValue={evidence?.content ?? ''} placeholder={selectedKind === 'Code snippet' ? 'Paste the relevant code...' : 'Paste logs or configuration details...'} className="modal-code-input" autoFocus /></label>}
      <div className="modal-actions"><button type="button" className="button button-quiet" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary"><Check size={15} /> Save evidence</button></div>
    </form>
  </ActionModal>
}

export default App
