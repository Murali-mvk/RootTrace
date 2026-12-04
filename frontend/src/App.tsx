import { createElement, lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from 'react'
import {
  Activity, Archive, ArrowDownRight, ArrowRight, ArrowUpRight, BadgeCheck, Bell, BookOpen,
  Boxes, Braces, Bug, Check, CheckCircle2, ChevronDown, ChevronLeft, ChevronRight,
  CircleHelp, Clock3, Code2, Copy, Download, FileCode2, FileImage, FileText,
  Eye, EyeOff, Filter, FolderKanban, GitBranch, Layers3, LayoutDashboard, ListChecks, LoaderCircle,
  LockKeyhole, Mail, Menu, MessageSquare, Moon, MoreHorizontal, Paperclip, Plus, RefreshCw, Search, Send, Settings, ShieldAlert, Sparkles,
  Sun, TerminalSquare, Trash2, Upload, UserRound, X, Zap,
} from 'lucide-react'
import { motion, AnimatePresence } from 'framer-motion'
import { ActionModal, BentoActionGrid, type BentoActionId } from './BentoActionGrid'
import type { ActivityPoint } from './Charts'
import type { ExplorerEntity, ExplorerRelationship, PossibleCauseItem } from './RootCauseExplorer'
import { supabase, supabaseConfigError } from './lib/supabase'
import { apiDelete, apiGet, apiPatch, apiPost, ApiError } from './lib/api'
import './App.css'

const ActivityChart = lazy(() => import('./Charts').then((module) => ({ default: module.ActivityChart })))
const CategoryChart = lazy(() => import('./Charts').then((module) => ({ default: module.CategoryChart })))
const ReportsBarChart = lazy(() => import('./Charts').then((module) => ({ default: module.ReportsBarChart })))
const RootCauseExplorer = lazy(() => import('./RootCauseExplorer'))

type EvidenceKind = 'Screenshot' | 'Code snippet' | 'Terminal output' | 'Error log' | 'Configuration' | 'Other'
type Severity = 'Critical' | 'High' | 'Medium' | 'Low'
type Status = 'active' | 'resolved' | 'archived'
type Page = 'Overview' | 'Investigations' | 'New Investigation' | 'Evidence library' | 'Root cause explorer' | 'Solution workspace' | 'Solution history' | 'Reports' | 'Settings'

type Evidence = {
  id: string
  investigation_id: string
  evidence_type: 'screenshot' | 'code' | 'terminal' | 'log' | 'configuration' | 'other'
  title: string
  content: string
  file_path?: string | null
  metadata?: Record<string, unknown> | null
  created_at: string
  signedUrl?: string
}

type VerificationStep = {
  id: string
  solution_id: string
  description: string
  is_completed: boolean
  completed_at?: string | null
  created_at: string
}

type SolutionItem = {
  id: string
  investigation_id: string
  cause_id?: string | null
  title: string
  description: string
  status: 'suggested' | 'in_progress' | 'completed' | 'failed'
  created_at: string
}

type AnalysisPayload = {
  summary?: string
  rootCause?: string
  confidence?: number
  reasoning?: string[]
  evidenceUsed?: string[]
  fixes?: { title: string; description: string; commands?: string[] }[]
  verificationSteps?: string[]
  limitations?: string[]
  isAiGenerated?: boolean
  modelUsed?: string
}

type Investigation = {
  id: string
  code?: string | null
  title: string
  category: string
  severity: Severity
  language: string
  environment: string
  description: string
  tags: string[]
  status: Status
  created_at: string
  updated_at: string
  resolved_at?: string | null
  root_cause: string
  analysis?: AnalysisPayload | null
  evidence: Evidence[]
  possible_causes: PossibleCauseItem[]
  solutions: SolutionItem[]
  verification_steps: VerificationStep[]
}

type ChatMessage = {
  id: string
  investigation_id: string
  role: 'user' | 'assistant' | 'system'
  content: string
  metadata?: Record<string, unknown> | null
  created_at: string
}

type ReportItem = {
  id: string
  investigation_id: string
  title: string
  summary: string
  content: Record<string, unknown>
  is_ai_generated: boolean
  created_at: string
  updated_at: string
}

type NavItem = { label: Page; icon: typeof LayoutDashboard }

const THEME_KEY = 'roottrace-theme'
const evidenceKinds: EvidenceKind[] = ['Screenshot', 'Code snippet', 'Terminal output', 'Error log', 'Configuration', 'Other']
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
const categoryColors = ['#7965df', '#65c7a5', '#f0b878', '#e98d98', '#719edb']

function mapDbTypeToKind(type: string): EvidenceKind {
  switch (type) {
    case 'screenshot': return 'Screenshot'
    case 'code': return 'Code snippet'
    case 'terminal': return 'Terminal output'
    case 'log': return 'Error log'
    case 'configuration': return 'Configuration'
    default: return 'Other'
  }
}

function mapKindToDbType(kind: EvidenceKind): Evidence['evidence_type'] {
  switch (kind) {
    case 'Screenshot': return 'screenshot'
    case 'Code snippet': return 'code'
    case 'Terminal output': return 'terminal'
    case 'Error log': return 'log'
    case 'Configuration': return 'configuration'
    default: return 'other'
  }
}

function getAttachmentKind(file: File): EvidenceKind | null {
  if (file.type.startsWith('image/')) return 'Screenshot'
  const dot = file.name.lastIndexOf('.')
  const ext = dot >= 0 ? file.name.slice(dot).toLowerCase() : ''
  if (['.log', '.txt', '.out', '.md'].includes(ext)) return 'Error log'
  if (['.js', '.jsx', '.ts', '.tsx', '.py', '.java', '.go', '.rs', '.sql', '.sh'].includes(ext)) return 'Code snippet'
  if (['.json', '.yaml', '.yml', '.env', '.toml', '.ini', '.conf', '.config', '.xml', '.csv'].includes(ext) || file.type.startsWith('text/')) return 'Configuration'
  if (['.pdf', '.doc', '.docx', '.xls', '.xlsx'].includes(ext)) return 'Other'
  return null
}

function formatRelative(date: string) {
  const days = Math.max(0, Math.floor((Date.now() - new Date(date).getTime()) / 86400000))
  if (days === 0) return 'Today'
  if (days === 1) return 'Yesterday'
  return `${days} days ago`
}

function formatStatusLabel(status: Status | Severity): string {
  if (status === 'active') return 'Active'
  if (status === 'resolved') return 'Resolved'
  if (status === 'archived') return 'Archived'
  return status
}

function getIconForEvidence(kind: EvidenceKind) {
  if (kind === 'Screenshot') return FileImage
  if (kind === 'Code snippet') return Code2
  if (kind === 'Terminal output') return TerminalSquare
  if (kind === 'Configuration') return Settings
  return FileText
}

function normalizeInvestigation(raw: Record<string, unknown>): Investigation {
  return {
    id: String(raw.id),
    code: typeof raw.code === 'string' ? raw.code : null,
    title: String(raw.title ?? ''),
    category: String(raw.category ?? 'Application error'),
    severity: (raw.severity as Severity) || 'Medium',
    language: String(raw.language ?? 'Not specified'),
    environment: String(raw.environment ?? 'Not specified'),
    description: String(raw.description ?? ''),
    tags: Array.isArray(raw.tags) ? raw.tags.map(String) : [],
    status: (raw.status as Status) || 'active',
    created_at: String(raw.created_at ?? new Date().toISOString()),
    updated_at: String(raw.updated_at ?? new Date().toISOString()),
    resolved_at: typeof raw.resolved_at === 'string' ? raw.resolved_at : null,
    root_cause: String(raw.root_cause ?? 'Not identified yet'),
    analysis: (raw.analysis as AnalysisPayload) ?? null,
    evidence: Array.isArray(raw.evidence) ? (raw.evidence as Evidence[]) : [],
    possible_causes: Array.isArray(raw.possible_causes) ? (raw.possible_causes as PossibleCauseItem[]) : [],
    solutions: Array.isArray(raw.solutions) ? (raw.solutions as SolutionItem[]) : [],
    verification_steps: Array.isArray(raw.verification_steps) ? (raw.verification_steps as VerificationStep[]) : [],
  }
}

function App() {
  const [authReady, setAuthReady] = useState(false)
  const [isAuthenticated, setIsAuthenticated] = useState(false)
  const [recoveryMode, setRecoveryMode] = useState(false)
  const [profile, setProfile] = useState({ id: '', name: '', email: '' })

  const [investigations, setInvestigations] = useState<Investigation[]>([])
  const [loadingWorkspace, setLoadingWorkspace] = useState(false)
  const [page, setPage] = useState<Page>('Overview')
  const [pageBeforeNew, setPageBeforeNew] = useState<Page>('Overview')
  const [activeId, setActiveId] = useState('')
  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    const saved = localStorage.getItem(THEME_KEY)
    return saved === 'dark' ? 'dark' : 'light'
  })
  const [collapsed, setCollapsed] = useState(false)
  const [mobileNavOpen, setMobileNavOpen] = useState(false)
  const [mobileSearchOpen, setMobileSearchOpen] = useState(false)
  const [search, setSearch] = useState('')
  const searchInputRef = useRef<HTMLInputElement>(null)
  const [statusFilter, setStatusFilter] = useState('All status')
  const [draftAttachments, setDraftAttachments] = useState<File[]>([])
  const [creatingInvestigation, setCreatingInvestigation] = useState(false)
  const [analyzingId, setAnalyzingId] = useState<string | null>(null)
  const [editingEvidence, setEditingEvidence] = useState<Evidence | 'new' | null>(null)
  const [selectedEvidenceKind, setSelectedEvidenceKind] = useState<EvidenceKind>('Code snippet')
  const [selectedEvidenceFile, setSelectedEvidenceFile] = useState<File | null>(null)
  const [showConfirmDelete, setShowConfirmDelete] = useState(false)
  const [notificationsOpen, setNotificationsOpen] = useState(false)
  const [toast, setToast] = useState('')

  // Explorer, Chat, Reports state for active investigation
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])
  const [chatLoading, setChatLoading] = useState(false)
  const [chatSending, setChatSending] = useState(false)
  const [chatError, setChatError] = useState('')
  const [entities, setEntities] = useState<ExplorerEntity[]>([])
  const [relationships, setRelationships] = useState<ExplorerRelationship[]>([])
  const [reports, setReports] = useState<ReportItem[]>([])
  const [generatingReport, setGeneratingReport] = useState(false)

  const active = investigations.find((item) => item.id === activeId) ?? investigations[0]

  const filteredInvestigations = useMemo(() => investigations.filter((item) => {
    const matchesSearch = `${item.title} ${item.code ?? ''} ${item.id} ${item.category} ${item.tags.join(' ')}`.toLowerCase().includes(search.toLowerCase())
    return matchesSearch && (statusFilter === 'All status' || item.status === statusFilter.toLowerCase())
  }), [investigations, search, statusFilter])

  useEffect(() => {
    document.documentElement.dataset.theme = theme
  }, [theme])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 4000)
    return () => window.clearTimeout(timer)
  }, [toast])

  const loadInvestigations = useCallback(async () => {
    setLoadingWorkspace(true)
    try {
      const res = await apiGet<{ success: boolean; investigations: Record<string, unknown>[] }>('/api/investigations?limit=100')
      const list = (res.investigations ?? []).map(normalizeInvestigation)
      setInvestigations(list)
      setActiveId((prev) => (prev && list.some((i) => i.id === prev) ? prev : list[0]?.id ?? ''))
    } catch (error) {
      console.error('Failed to load investigations:', error)
      setToast(error instanceof Error ? error.message : 'Failed to load investigations.')
    } finally {
      setLoadingWorkspace(false)
    }
  }, [])

  const loadInvestigationDetails = useCallback(async (id: string) => {
    if (!id) return
    try {
      const [detailRes, explorerRes, reportsRes] = await Promise.all([
        apiGet<{ success: boolean; investigation: Record<string, unknown> }>(`/api/investigations/${id}`),
        apiGet<{ success: boolean; entities: ExplorerEntity[]; relationships: ExplorerRelationship[] }>(`/api/investigations/${id}/explorer`),
        apiGet<{ success: boolean; reports: ReportItem[] }>(`/api/investigations/${id}/reports`),
      ])
      const full = normalizeInvestigation(detailRes.investigation)
      // Fetch signed URLs for file evidence
      const evidenceWithUrls = await Promise.all(full.evidence.map(async (ev) => {
        if (!ev.file_path) return ev
        try {
          const urlRes = await apiGet<{ signedUrl: string }>(`/api/investigations/${id}/evidence/${ev.id}/file?mode=url`)
          return { ...ev, signedUrl: urlRes.signedUrl }
        } catch {
          return ev
        }
      }))
      full.evidence = evidenceWithUrls
      setInvestigations((prev) => prev.map((item) => (item.id === id ? full : item)))
      setEntities(explorerRes.entities ?? [])
      setRelationships(explorerRes.relationships ?? [])
      setReports(reportsRes.reports ?? [])
    } catch (error) {
      console.error('Failed to load investigation details:', error)
    }
  }, [])

  const loadChatMessages = useCallback(async (id: string) => {
    if (!id) return
    setChatLoading(true)
    setChatError('')
    try {
      const res = await apiGet<{ success: boolean; messages: ChatMessage[] }>(`/api/investigations/${id}/chat`)
      setChatMessages(res.messages ?? [])
    } catch (error) {
      setChatError(error instanceof Error ? error.message : 'Failed to load chat history.')
    } finally {
      setChatLoading(false)
    }
  }, [])

  useEffect(() => {
    let mounted = true

    if (!supabase) {
      setIsAuthenticated(false)
      setAuthReady(true)
      return
    }

    const client = supabase

    const syncSession = async (session: Awaited<ReturnType<typeof client.auth.getSession>>['data']['session']) => {
      if (!mounted) return
      if (session?.user) {
        setIsAuthenticated(true)
        try {
          const meRes = await apiGet<{ success: boolean; user: { id: string; name: string; full_name?: string; email: string } }>('/api/auth/me')
          if (!mounted) return
          setProfile({
            id: meRes.user.id,
            name: meRes.user.full_name || meRes.user.name || session.user.email?.split('@')[0] || 'User',
            email: meRes.user.email || session.user.email || '',
          })
        } catch {
          const metaName = typeof session.user.user_metadata?.full_name === 'string'
            ? session.user.user_metadata.full_name
            : session.user.email?.split('@')[0] || 'User'
          setProfile({ id: session.user.id, name: metaName, email: session.user.email || '' })
        }
        await loadInvestigations()
      } else {
        setIsAuthenticated(false)
        setInvestigations([])
        setActiveId('')
      }
      if (mounted) setAuthReady(true)
    }

    void client.auth.getSession().then(({ data }) => syncSession(data.session)).catch(() => {
      if (mounted) setAuthReady(true)
    })

    const { data: listener } = client.auth.onAuthStateChange((event, session) => {
      if (event === 'PASSWORD_RECOVERY') {
        setRecoveryMode(true)
      }
      void syncSession(session)
    })

    return () => {
      mounted = false
      listener.subscription.unsubscribe()
    }
  }, [loadInvestigations])

  useEffect(() => {
    if (isAuthenticated && active?.id) {
      void loadInvestigationDetails(active.id)
      void loadChatMessages(active.id)
    }
  }, [isAuthenticated, active?.id, loadInvestigationDetails, loadChatMessages])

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

  const changeTheme = (nextTheme: 'light' | 'dark') => {
    setTheme(nextTheme)
    localStorage.setItem(THEME_KEY, nextTheme)
  }

  const updateInvestigation = async (id: string, updates: Partial<Investigation>) => {
    // Optimistic update
    setInvestigations((items) => items.map((item) => item.id === id ? { ...item, ...updates } : item))
    try {
      const payload: Record<string, unknown> = {}
      if (updates.title !== undefined) payload.title = updates.title
      if (updates.category !== undefined) payload.category = updates.category
      if (updates.severity !== undefined) payload.severity = updates.severity
      if (updates.language !== undefined) payload.language = updates.language
      if (updates.environment !== undefined) payload.environment = updates.environment
      if (updates.description !== undefined) payload.description = updates.description
      if (updates.tags !== undefined) payload.tags = updates.tags
      if (updates.status !== undefined) payload.status = updates.status
      if (updates.root_cause !== undefined) payload.root_cause = updates.root_cause
      if (Object.keys(payload).length > 0) {
        await apiPatch(`/api/investigations/${id}`, payload)
      }
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Failed to save changes.')
    }
  }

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
      if (!kind) {
        rejected.push(`${file.name}: unsupported file type`)
      } else if (file.size > 10 * 1024 * 1024) {
        rejected.push(`${file.name}: exceeds 10 MB limit`)
      } else if (!draftAttachments.some((item) => item.name === file.name && item.size === file.size)) {
        accepted.push(file)
      }
    }
    const remainingSlots = Math.max(0, 8 - draftAttachments.length)
    if (accepted.length > remainingSlots) rejected.push('You can attach up to 8 files.')
    setDraftAttachments((current) => [...current, ...accepted.slice(0, remainingSlots)])
    if (rejected.length) setToast(rejected.join('. '))
  }

  const handleBentoAction = (action: Exclude<BentoActionId, 'upload-screenshot'>) => {
    if (action === 'new-investigation') { openNewInvestigation(); return }
    if (action === 'explore-root-causes') { setPage('Root cause explorer'); return }
    if (action === 'investigation-history' || action === 'saved-solutions') { setPage('Solution history'); return }
    const kind: EvidenceKind = action === 'add-code' ? 'Code snippet' : action === 'add-logs' ? 'Error log' : 'Configuration'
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
    if (!file.type.startsWith('image/')) { setToast('Choose an image file to add a screenshot.'); return }
    if (file.size > 10 * 1024 * 1024) { setToast('The screenshot is larger than 10 MB.'); return }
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
    if (label === 'New Investigation') { openNewInvestigation(); return }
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
    try {
      const firstLine = description.split(/\r?\n/).find((line) => line.trim())?.trim() ?? 'New investigation'
      const title = firstLine.length > 72 ? `${firstLine.slice(0, 69).trimEnd()}...` : firstLine
      const createRes = await apiPost<{ success: boolean; investigation: Record<string, unknown> }>('/api/investigations', {
        title,
        description,
        category: 'Application error',
        severity: 'Medium',
        language: 'Not specified',
        environment: 'Not specified',
        tags: [],
      })
      const created = normalizeInvestigation(createRes.investigation)

      if (draftAttachments.length > 0) {
        const uploadForm = new FormData()
        draftAttachments.forEach((f) => uploadForm.append('files', f))
        await apiPost(`/api/investigations/${created.id}/evidence/uploads`, uploadForm)
      }

      await loadInvestigations()
      setActiveId(created.id)
      await loadInvestigationDetails(created.id)
      setDraftAttachments([])
      setPage('Investigations')
      setToast('Investigation saved to Supabase.')
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Failed to create investigation.')
    } finally {
      setCreatingInvestigation(false)
    }
  }

  const handleEvidenceSave = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!active || editingEvidence === null) return
    const data = new FormData(event.currentTarget)
    const kind = String(data.get('kind') ?? selectedEvidenceKind) as EvidenceKind
    const title = String(data.get('title') ?? '').trim()
    const content = String(data.get('content') ?? '')
    const file = data.get('file')
    const formFile = file instanceof File && file.size > 0 ? file : undefined
    const chosenFile = formFile ?? selectedEvidenceFile ?? undefined

    try {
      if (editingEvidence === 'new' && chosenFile) {
        const uploadForm = new FormData()
        uploadForm.append('files', chosenFile)
        await apiPost(`/api/investigations/${active.id}/evidence/uploads`, uploadForm)
        setToast('File uploaded to Supabase Storage.')
      } else if (editingEvidence === 'new') {
        if (!content.trim()) {
          setToast('Enter evidence content or choose a file to upload.')
          return
        }
        await apiPost(`/api/investigations/${active.id}/evidence`, {
          evidence_type: mapKindToDbType(kind),
          title: title || kind,
          content,
        })
        setToast('Evidence added to Supabase.')
      } else {
        await apiPatch(`/api/investigations/${active.id}/evidence/${editingEvidence.id}`, {
          evidence_type: mapKindToDbType(kind),
          title: title || editingEvidence.title,
          content,
        })
        setToast('Evidence updated.')
      }
      setEditingEvidence(null)
      setSelectedEvidenceFile(null)
      await loadInvestigationDetails(active.id)
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Failed to save evidence.')
    }
  }

  const handleDeleteEvidence = async (evidenceId: string) => {
    if (!active) return
    try {
      await apiDelete(`/api/investigations/${active.id}/evidence/${evidenceId}`)
      await loadInvestigationDetails(active.id)
      setToast('Evidence deleted.')
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Failed to delete evidence.')
    }
  }

  const removeInvestigation = async () => {
    if (!active) return
    try {
      await apiDelete(`/api/investigations/${active.id}`)
      setShowConfirmDelete(false)
      await loadInvestigations()
      setPage('Investigations')
      setToast('Investigation deleted.')
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Failed to delete investigation.')
    }
  }

  const runAiAnalysis = async () => {
    if (!active) return
    setAnalyzingId(active.id)
    try {
      const res = await apiPost<{ success: boolean; analysis: AnalysisPayload }>(`/api/investigations/${active.id}/analyze`, { save: true })
      await loadInvestigationDetails(active.id)
      setPage('Root cause explorer')
      setToast(`AI analysis complete (${res.analysis?.modelUsed || 'OpenRouter free model'}).`)
    } catch (error) {
      setToast(error instanceof ApiError ? error.message : 'AI analysis failed.')
    } finally {
      setAnalyzingId(null)
    }
  }

  const toggleResolveInvestigation = async () => {
    if (!active) return
    try {
      const endpoint = active.status === 'resolved' ? 'reopen' : 'resolve'
      await apiPatch(`/api/investigations/${active.id}/${endpoint}`)
      await loadInvestigations()
      await loadInvestigationDetails(active.id)
      setToast(active.status === 'resolved' ? 'Investigation reopened.' : 'Investigation marked as resolved.')
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Could not update investigation status.')
    }
  }

  const archiveInvestigation = async () => {
    if (!active) return
    try {
      await apiPatch(`/api/investigations/${active.id}/archive`)
      await loadInvestigations()
      await loadInvestigationDetails(active.id)
      setToast('Investigation archived.')
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Could not archive investigation.')
    }
  }

  const sendChatMessage = async (messageText: string) => {
    if (!active || !messageText.trim() || chatSending) return
    setChatSending(true)
    setChatError('')
    try {
      const res = await apiPost<{ success: boolean; userMessage: ChatMessage; assistantMessage: ChatMessage }>(`/api/investigations/${active.id}/chat`, { message: messageText.trim() })
      setChatMessages((prev) => [...prev, res.userMessage, res.assistantMessage])
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Failed to get AI response.'
      setChatError(msg)
      setToast(msg)
      await loadChatMessages(active.id)
    } finally {
      setChatSending(false)
    }
  }

  const signOut = async () => {
    try {
      if (supabase) await supabase.auth.signOut()
      await apiPost('/api/auth/logout').catch(() => undefined)
    } finally {
      setIsAuthenticated(false)
      setNotificationsOpen(false)
      setPage('Overview')
      setToast('')
    }
  }

  const categoryData = useMemo(() => {
    const counts = investigations.reduce<Record<string, number>>((acc, item) => {
      acc[item.category] = (acc[item.category] ?? 0) + 1
      return acc
    }, {})
    return Object.entries(counts).map(([name, value]) => ({ name, value }))
  }, [investigations])

  const activityData: ActivityPoint[] = useMemo(() => {
    const days: ActivityPoint[] = []
    for (let i = 6; i >= 0; i -= 1) {
      const d = new Date(Date.now() - i * 86400000)
      const key = d.toISOString().slice(0, 10)
      const label = d.toLocaleDateString('en-US', { weekday: 'short' })
      days.push({
        day: label,
        created: investigations.filter((inv) => inv.created_at.slice(0, 10) === key).length,
        resolved: investigations.filter((inv) => inv.resolved_at && inv.resolved_at.slice(0, 10) === key).length,
      })
    }
    return days
  }, [investigations])

  if (!authReady) {
    return <main className="login-shell"><LoadingView /></main>
  }

  if (!isAuthenticated || recoveryMode) {
    return <LoginPage
      theme={theme}
      onTheme={changeTheme}
      recoveryMode={recoveryMode}
      onRecoveryDone={() => setRecoveryMode(false)}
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
        {!collapsed && <button className="workspace-switcher" onClick={() => setPage('Settings')}>
          <div className="workspace-avatar">{(profile.name || 'U').split(' ').map((part) => part[0]).join('').slice(0, 2).toUpperCase()}</div>
          <span className="workspace-copy"><strong>{profile.name.split(' ')[0] || 'User'}’s workspace</strong><small>Supabase Connected</small></span>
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
          <button type="button" className="help-card" onClick={() => setToast('Tip: press Ctrl K to search investigations. All data syncs to Supabase.')}>
            <div className="help-icon"><CircleHelp size={17} /></div>
            <div><strong>Need a hand?</strong><span>Quick tips & shortcuts</span></div>
            <ChevronRight size={15} />
          </button>
          <div className="profile-row">
            <div className="profile-avatar">{(profile.name || 'U').charAt(0).toUpperCase()}</div>
            <div className="profile-copy"><strong>{profile.name}</strong><span>{profile.email}</span></div>
            <button type="button" className="profile-signout" onClick={() => { void signOut() }} title="Sign out">Sign out</button>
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
            <button className="icon-button profile-quick-action" aria-label="Account settings" title="Profile & Settings" onClick={() => setPage('Settings')}><UserRound size={18} /></button>
            <div className="notification-wrap">
              <button className="icon-button notification-button" aria-label="Notifications" title="Notifications" aria-expanded={notificationsOpen} onClick={() => setNotificationsOpen((open) => !open)}><Bell size={18} />{investigations.some((item) => item.status === 'active') && <i />}</button>
              {notificationsOpen && <div className="notification-popover" role="dialog" aria-label="Workspace notifications">
                <div className="notification-heading"><strong>Active investigations</strong><span>{investigations.filter((item) => item.status === 'active').length} open</span></div>
                {investigations.filter((item) => item.status === 'active').slice(0, 3).map((item) => <button key={item.id} className="notification-item" onClick={() => { setNotificationsOpen(false); openInvestigation(item.id) }}><span className="notification-dot" /><span><strong>{item.title}</strong><small>{formatStatusLabel(item.status)} · {item.severity} severity</small></span><ChevronRight size={14} /></button>)}
                <button className="notification-view-all" onClick={() => { setNotificationsOpen(false); setPage('Investigations') }}>View investigations <ArrowRight size={14} /></button>
              </div>}
            </div>
          </div>
        </header>

        <div className="page-content">
          {loadingWorkspace ? <LoadingView /> : <>
            {page === 'Overview' && <Dashboard
              investigations={investigations}
              categoryData={categoryData}
              activityData={activityData}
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
              onUpdate={(updates) => active && void updateInvestigation(active.id, updates)}
              onDelete={() => setShowConfirmDelete(true)}
              onArchive={() => void archiveInvestigation()}
              onAddEvidence={(kind) => { setSelectedEvidenceKind(kind ?? 'Code snippet'); setEditingEvidence('new') }}
              onEditEvidence={(evidence) => { setSelectedEvidenceKind(mapDbTypeToKind(evidence.evidence_type)); setEditingEvidence(evidence) }}
              onDeleteEvidence={(id) => void handleDeleteEvidence(id)}
              onAnalyze={() => void runAiAnalysis()}
              analyzing={analyzingId === active?.id}
              onResolve={() => void toggleResolveInvestigation()}
              onToast={setToast}
              focusedEvidenceId={null}
              chatMessages={chatMessages}
              chatLoading={chatLoading}
              chatSending={chatSending}
              chatError={chatError}
              onSendChat={sendChatMessage}
              onRetryChat={() => active && void loadChatMessages(active.id)}
            />}
            {page === 'Evidence library' && <EvidenceLibrary investigations={investigations} onOpen={openInvestigation} onEdit={onEvidenceEdit} />}
            {page === 'Root cause explorer' && <ExplorerPage
              active={active}
              entities={entities}
              relationships={relationships}
              onUpdate={(updates) => active && void updateInvestigation(active.id, updates)}
              onAddEntity={async (name, entityType, desc) => {
                if (!active) return
                await apiPost(`/api/investigations/${active.id}/explorer/entities`, { name, entity_type: entityType, description: desc })
                await loadInvestigationDetails(active.id)
                setToast('Entity saved.')
              }}
              onDeleteEntity={async (entityId) => {
                if (!active) return
                await apiDelete(`/api/investigations/${active.id}/explorer/entities/${entityId}`)
                await loadInvestigationDetails(active.id)
                setToast('Entity removed.')
              }}
              onRunAnalysis={() => void runAiAnalysis()}
              analyzing={analyzingId === active?.id}
              onSolution={() => setPage('Solution workspace')}
            />}
            {page === 'Solution workspace' && <SolutionWorkspace
              active={active}
              onToggleStep={async (step) => {
                if (!active) return
                await apiPatch(`/api/investigations/${active.id}/checks/${step.id}`, { is_completed: !step.is_completed })
                await loadInvestigationDetails(active.id)
              }}
              onAddStep={async (desc) => {
                if (!active) return
                await apiPost(`/api/investigations/${active.id}/checks`, { description: desc })
                await loadInvestigationDetails(active.id)
                setToast('Verification step added.')
              }}
              onResolve={() => void toggleResolveInvestigation()}
              onBack={() => setPage('Root cause explorer')}
              onToast={setToast}
            />}
            {page === 'Solution history' && <HistoryPage investigations={investigations} onOpen={openInvestigation} />}
            {page === 'Reports' && <ReportsPage
              active={active}
              investigations={investigations}
              categoryData={categoryData}
              activityData={activityData}
              reports={reports}
              generating={generatingReport}
              onGenerate={async () => {
                if (!active) return
                setGeneratingReport(true)
                try {
                  await apiPost(`/api/investigations/${active.id}/reports/generate`)
                  await loadInvestigationDetails(active.id)
                  setToast('Report generated and saved to Supabase.')
                } catch (err) {
                  setToast(err instanceof Error ? err.message : 'Failed to generate report.')
                } finally {
                  setGeneratingReport(false)
                }
              }}
              onDeleteReport={async (reportId) => {
                if (!active) return
                await apiDelete(`/api/investigations/${active.id}/reports/${reportId}`)
                await loadInvestigationDetails(active.id)
                setToast('Report deleted.')
              }}
            />}
            {page === 'Settings' && <SettingsPage
              theme={theme}
              onTheme={changeTheme}
              profile={profile}
              onUpdateProfile={async (newName) => {
                await apiPatch('/api/auth/profile', { full_name: newName })
                if (supabase) await supabase.auth.updateUser({ data: { full_name: newName } })
                setProfile((p) => ({ ...p, name: newName }))
                setToast('Profile updated.')
              }}
              onSignOut={() => void signOut()}
            />}
          </>}
        </div>
        <footer className="app-footer"><span>RootTrace <span className="footer-dot">·</span> Supabase & OpenRouter Workspace</span><span><span className="live-dot" /> Connected</span></footer>
      </main>

      <AnimatePresence>
        {editingEvidence !== null && active && <EvidenceModal evidence={editingEvidence === 'new' ? null : editingEvidence} kind={selectedEvidenceKind} initialFile={selectedEvidenceFile} onClose={() => { setEditingEvidence(null); setSelectedEvidenceFile(null) }} onSubmit={(e) => { void handleEvidenceSave(e) }} />}
        {showConfirmDelete && <ActionModal title="Delete investigation?" subtitle="This permanently deletes the investigation, its evidence, and related records from Supabase." onClose={() => setShowConfirmDelete(false)}>
          <div className="confirm-actions"><button className="button button-quiet" onClick={() => setShowConfirmDelete(false)}>Keep investigation</button><button className="button button-danger" onClick={() => { void removeInvestigation() }}><Trash2 size={16} /> Delete permanently</button></div>
        </ActionModal>}
      </AnimatePresence>
      <AnimatePresence>{toast && <motion.div className="toast-message" role="status" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 12 }}><CheckCircle2 size={17} />{toast}<button aria-label="Dismiss notification" onClick={() => setToast('')}><X size={15} /></button></motion.div>}</AnimatePresence>
    </div>
  )

  function onEvidenceEdit(investigationId: string, evidence: Evidence) {
    setActiveId(investigationId)
    setSelectedEvidenceKind(mapDbTypeToKind(evidence.evidence_type))
    setEditingEvidence(evidence)
    setPage('Investigations')
  }
}

function LoginPage({ theme, onTheme, recoveryMode, onRecoveryDone }: {
  theme: 'light' | 'dark'
  onTheme: (theme: 'light' | 'dark') => void
  recoveryMode: boolean
  onRecoveryDone: () => void
}) {
  const [showPassword, setShowPassword] = useState(false)
  const [notice, setNotice] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [authView, setAuthView] = useState<'welcome' | 'sign-in' | 'create-account' | 'forgot-password'>(recoveryMode ? 'forgot-password' : 'welcome')

  const submitSignIn = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) { setNotice(supabaseConfigError || 'Supabase is not configured.'); return }
    setSubmitting(true)
    setNotice('')
    const data = new FormData(event.currentTarget)
    const email = String(data.get('email') ?? '').trim()
    const password = String(data.get('password') ?? '')
    const { error } = await supabase.auth.signInWithPassword({ email, password })
    setSubmitting(false)
    if (error) setNotice(error.message)
  }

  const submitCreateAccount = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) { setNotice(supabaseConfigError || 'Supabase is not configured.'); return }
    const data = new FormData(event.currentTarget)
    const name = String(data.get('name') ?? '').trim()
    const email = String(data.get('email') ?? '').trim()
    const password = String(data.get('password') ?? '')
    const confirmPassword = String(data.get('confirmPassword') ?? '')
    if (password !== confirmPassword) {
      setNotice('Passwords do not match.')
      return
    }
    setSubmitting(true)
    setNotice('')
    const { data: authData, error } = await supabase.auth.signUp({
      email,
      password,
      options: {
        data: { full_name: name, name },
        emailRedirectTo: window.location.origin,
      },
    })
    setSubmitting(false)
    if (error) {
      setNotice(error.message)
      return
    }
    if (!authData.session) {
      setNotice('Account created! Please check your email to verify your address before signing in.')
    }
  }

  const submitForgotPassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (!supabase) { setNotice(supabaseConfigError || 'Supabase is not configured.'); return }
    setSubmitting(true)
    setNotice('')
    const data = new FormData(event.currentTarget)
    if (recoveryMode) {
      const password = String(data.get('password') ?? '')
      const { error } = await supabase.auth.updateUser({ password })
      setSubmitting(false)
      if (error) setNotice(error.message)
      else {
        setNotice('Password updated! You can now continue.')
        onRecoveryDone()
      }
      return
    }
    const email = String(data.get('email') ?? '').trim()
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: window.location.origin })
    setSubmitting(false)
    if (error) setNotice(error.message)
    else setNotice('Password reset instructions sent if an account exists for that email.')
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
          {authView !== 'welcome' && <button className="login-home-button" type="button" onClick={() => { setNotice(''); setAuthView('welcome') }}>Back</button>}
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
            <span><strong>Multi-source evidence</strong><small>Screenshots, PDFs, docs, code, and logs.</small></span>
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
        <footer className="login-story-footer"><ShieldAlert size={14} /> Supabase Auth <i /> Private Storage <i /> OpenRouter AI</footer>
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
            <form className="login-form" onSubmit={(e) => { void submitSignIn(e) }}>
              <label className="login-field">
                <span>Email address</span>
                <span className="login-input-wrap"><Mail size={17} /><input type="email" name="email" autoComplete="email" placeholder="you@company.com" required /></span>
              </label>
              <label className="login-field">
                <span>Password</span>
                <span className="login-input-wrap"><LockKeyhole size={17} /><input type={showPassword ? 'text' : 'password'} name="password" autoComplete="current-password" placeholder="Enter your password" required /><button type="button" className="login-password-toggle" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Hide password' : 'Show password'}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></span>
              </label>
              <div className="login-options">
                <span />
                <button type="button" className="login-text-button" onClick={() => { setNotice(''); setAuthView('forgot-password') }}>Forgot password?</button>
              </div>
              <button type="submit" className="login-submit" disabled={submitting}>{submitting ? 'Signing in...' : 'Sign In'} <ArrowRight size={17} /></button>
            </form>
            <div className="login-divider"><span>NEW TO ROOTTRACE?</span></div>
            <button type="button" className="login-create-account" onClick={() => { setNotice(''); setAuthView('create-account') }}>Create an account <ArrowRight size={15} /></button>
          </> : authView === 'forgot-password' ? <>
            <div className="login-card-heading">
              <span className="login-welcome-label">ACCOUNT RECOVERY</span>
              <h2>{recoveryMode ? 'Set New Password' : 'Reset Password'}</h2>
              <p>{recoveryMode ? 'Enter your new password below.' : 'We will email you a password reset link.'}</p>
            </div>
            <form className="login-form" onSubmit={(e) => { void submitForgotPassword(e) }}>
              {recoveryMode ? (
                <label className="login-field">
                  <span>New password</span>
                  <span className="login-input-wrap"><LockKeyhole size={17} /><input type={showPassword ? 'text' : 'password'} name="password" minLength={8} placeholder="At least 8 characters" required /></span>
                </label>
              ) : (
                <label className="login-field">
                  <span>Email address</span>
                  <span className="login-input-wrap"><Mail size={17} /><input type="email" name="email" placeholder="you@company.com" required /></span>
                </label>
              )}
              <button type="submit" className="login-submit" disabled={submitting}>{submitting ? 'Submitting...' : recoveryMode ? 'Update password' : 'Send reset link'} <ArrowRight size={17} /></button>
            </form>
            {!recoveryMode && <button type="button" className="login-create-account" onClick={() => { setNotice(''); setAuthView('sign-in') }}>Back to sign in <ArrowRight size={15} /></button>}
          </> : <>
            <div className="login-card-heading">
              <span className="login-welcome-label">START YOUR WORKSPACE</span>
              <h2>Create an Account</h2>
              <p>Set up your RootTrace debugging workspace.</p>
            </div>
            <form className="login-form login-register-form" onSubmit={(e) => { void submitCreateAccount(e) }}>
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
              <button type="submit" className="login-submit" disabled={submitting}>{submitting ? 'Creating account...' : 'Create account'} <ArrowRight size={17} /></button>
            </form>
            <div className="login-divider"><span>ALREADY HAVE AN ACCOUNT?</span></div>
            <button type="button" className="login-create-account" onClick={() => { setNotice(''); setAuthView('sign-in') }}>Back to sign in <ArrowRight size={15} /></button>
          </>}
          {(notice || supabaseConfigError) && <p className="login-notice" role="status">{notice || supabaseConfigError}</p>}
        </div>
        <p className="login-security"><ShieldAlert size={14} /> Protected by Supabase Authentication & Row Level Security</p>
      </section>
    </div>
  </main>
}

function Dashboard({ investigations, categoryData, activityData, onOpen, onCreate, onViewAll, onAction, onScreenshot, activeTitle, userName, onViewActivity, onShowCategoryInfo }: {
  investigations: Investigation[]
  categoryData: { name: string; value: number }[]
  activityData: ActivityPoint[]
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
  const activeCount = investigations.filter((item) => item.status === 'active').length
  const resolvedCount = investigations.filter((item) => item.status === 'resolved').length
  const stats = [
    { title: 'Total investigations', value: investigations.length, change: 'All time', icon: FolderKanban, color: 'violet', note: 'saved in Supabase', up: true },
    { title: 'Active investigations', value: activeCount, change: `${activeCount} open`, icon: Activity, color: 'amber', note: 'across your workspace', up: false },
    { title: 'Resolved issues', value: resolvedCount, change: `${investigations.length ? Math.round((resolvedCount / investigations.length) * 100) : 0}% rate`, icon: BadgeCheck, color: 'green', note: 'verified resolutions', up: true },
    { title: 'Evidence items', value: investigations.reduce((sum, i) => sum + i.evidence.length, 0), change: 'Private storage', icon: Clock3, color: 'blue', note: 'attached clues', up: true },
  ]
  return <motion.div className="dashboard-page page-enter" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
    <div className="page-heading heading-with-action">
      <div><div className="eyebrow"><span className="live-dot" /> {todayLabel}</div><h1>Welcome back, {userName.split(' ')[0] || 'Developer'}!</h1><p>Your RootTrace workspace is connected to Supabase.</p></div>
      <button className="button button-primary" onClick={onCreate}><Plus size={17} /> New investigation</button>
    </div>
    <div className="stats-grid">{stats.map(({ title, value, change, icon: Icon, color, note, up }) =>
      <motion.article className="stat-card clay-panel" key={title} whileHover={{ y: -3 }}>
        <div className="stat-top"><span className="stat-label">{title}</span><span className={`stat-icon ${color}`}><Icon size={18} /></span></div>
        <div className="stat-value">{value}</div>
        <div className="stat-foot"><span className={`stat-change ${color}`}>{up ? <ArrowUpRight size={13} /> : <ArrowDownRight size={13} />}{change}</span><span>{note}</span></div>
      </motion.article>)}
    </div>
    <BentoActionGrid activeTitle={activeTitle} onAction={onAction} onScreenshot={onScreenshot} />
    <div className="dashboard-charts">
      <section className="panel activity-panel">
        <div className="section-heading"><div><h2>Investigation activity</h2><p>Issues created and resolved over the last 7 days</p></div><button className="select-button" onClick={onViewActivity}>View investigations <ChevronRight size={14} /></button></div>
        <div className="chart-legend"><span><i className="legend-dot violet-dot" /> Created</span><span><i className="legend-dot green-dot" /> Resolved</span></div>
        <div className="chart-area"><Suspense fallback={<div className="chart-skeleton" />}><ActivityChart data={activityData} /></Suspense></div>
      </section>
      <section className="panel category-panel">
        <div className="section-heading"><div><h2>Error categories</h2><p>Where issues are coming from</p></div><button className="icon-button subtle-button" aria-label="Open category report" onClick={onShowCategoryInfo}><MoreHorizontal size={18} /></button></div>
        <div className="category-chart">
          <Suspense fallback={<div className="chart-skeleton" />}><CategoryChart data={categoryData.length ? categoryData : [{ name: 'None', value: 1 }]} colors={categoryColors} onSelect={(category) => { const found = investigations.find((item) => item.category === category); if (found) onOpen(found.id) }} /></Suspense>
          <div className="donut-label"><strong>{investigations.length}</strong><span>total issues</span></div>
        </div>
        <div className="category-legend">{categoryData.slice(0, 4).map((item, index) => <button key={item.name} onClick={() => { const found = investigations.find((issue) => issue.category === item.name); if (found) onOpen(found.id) }}><i style={{ background: categoryColors[index % categoryColors.length] }} /><span>{item.name}</span><strong>{item.value}</strong></button>)}</div>
      </section>
    </div>
    <div className="dashboard-bottom">
      <section className="panel recent-panel">
        <div className="section-heading"><div><h2>Recent investigations</h2><p>Pick up where you left off</p></div><button className="text-button" onClick={onViewAll}>View all <ChevronRight size={15} /></button></div>
        {investigations.length === 0 ? <EmptyState title="No investigations yet" message="Create your first investigation to get started." action="New investigation" onAction={onCreate} /> : <div className="investigation-table">
          <div className="table-header"><span>ISSUE</span><span>SEVERITY</span><span>STATUS</span><span>UPDATED</span><span /></div>
          {investigations.slice(0, 4).map((item) => <button className="table-row" key={item.id} onClick={() => onOpen(item.id)}>
            <span className="issue-cell"><span className={`issue-icon ${item.category.toLowerCase()}`}><Bug size={15} /></span><span><strong>{item.title}</strong><small>{item.code || item.id.slice(0, 8)} <i>·</i> {item.category}</small></span></span>
            <span><StatusBadge status={item.severity} /></span><span><StatusBadge status={item.status} /></span><span className="updated-cell">{formatRelative(item.created_at)}</span><ChevronRight size={16} className="row-chevron" />
          </button>)}
        </div>}
      </section>
      <ActivityTimeline investigations={investigations} userName={userName} onViewActivity={onViewActivity} />
    </div>
  </motion.div>
}

function StatusBadge({ status }: { status: Severity | Status }) {
  return <span className={`status-badge ${status.toLowerCase()}`}><i />{formatStatusLabel(status)}</span>
}

function ActivityTimeline({ investigations, userName, onViewActivity }: { investigations: Investigation[]; userName: string; onViewActivity: () => void }) {
  const events = investigations.slice(0, 4)
  return <section className="panel timeline-panel"><div className="section-heading"><div><h2>Activity</h2><p>Latest workspace updates</p></div><button className="icon-button subtle-button" aria-label="View all activity" onClick={onViewActivity}><MoreHorizontal size={18} /></button></div>
    <div className="timeline">{events.length ? events.map((item, index) => <div className="timeline-event" key={item.id}><span className={`timeline-icon timeline-${index}`}><Activity size={14} /></span><div><p><strong>{item.status === 'resolved' ? 'Resolved' : 'Updated'} an investigation</strong></p><span>{item.title}</span><small>{formatRelative(item.updated_at)} · {userName}</small></div></div>) : <p style={{ fontSize: 13, color: 'var(--muted)' }}>No activity recorded yet.</p>}</div>
    <button className="timeline-more" onClick={onViewActivity}>View investigations <ChevronRight size={14} /></button>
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
        <h1>What are you investigating?</h1>
        <p>Describe what’s happening and attach logs, code, PDFs, docs, spreadsheets, or screenshots.</p>
      </div>
      <form className="chat-composer-form" onSubmit={(e) => { void onSubmit(e) }}>
        <div className="chat-composer">
          {attachments.length > 0 && <div className="attachment-chips" aria-label="Attached evidence">
            {attachments.map((file) => <span className="attachment-chip" key={`${file.name}-${file.lastModified}`}>
              {getAttachmentKind(file) === 'Screenshot' ? <FileImage size={15} /> : <FileText size={15} />}
              <span title={file.name}>{file.name}</span>
              <button type="button" aria-label={`Remove ${file.name}`} onClick={() => onRemoveAttachment(file)}><X size={13} /></button>
            </span>)}
          </div>}
          <label className="visually-hidden" htmlFor="investigation-description">Describe the technical problem</label>
          <textarea id="investigation-description" name="description" rows={3} placeholder="Describe the issue or investigation..." required autoFocus onKeyDown={(event) => {
            if (event.key === 'Enter' && !event.shiftKey) {
              event.preventDefault()
              event.currentTarget.form?.requestSubmit()
            }
          }} />
          <div className="chat-composer-toolbar">
            <label className="composer-attach chat-attach" title="Attach images, PDF, DOC/DOCX, CSV/Excel, logs, or code">
              <Paperclip size={17} /><span>Attach files</span>
              <input type="file" multiple accept="image/*,.pdf,.doc,.docx,.csv,.xls,.xlsx,.txt,.log,.out,.md,.js,.jsx,.ts,.tsx,.py,.java,.go,.rs,.sql,.sh,.json,.yaml,.yml,.env,.toml,.ini,.conf,.config,.xml" onChange={(event: ChangeEvent<HTMLInputElement>) => {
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
        <p className="chat-disclaimer">Up to 8 files · 10 MB per file · Stored privately in Supabase Storage.</p>
      </form>
    </section>
  </motion.div>
}

function InvestigationWorkspace({ active, investigations, search, statusFilter, onStatusFilter, onOpen, onNew, onUpdate, onDelete, onArchive, onAddEvidence, onEditEvidence, onDeleteEvidence, onAnalyze, analyzing, onResolve, onToast, focusedEvidenceId, chatMessages, chatLoading, chatSending, chatError, onSendChat, onRetryChat }: {
  active?: Investigation
  investigations: Investigation[]
  search: string
  statusFilter: string
  onStatusFilter: (filter: string) => void
  onOpen: (id: string) => void
  onNew: () => void
  onUpdate: (updates: Partial<Investigation>) => void
  onDelete: () => void
  onArchive: () => void
  onAddEvidence: (kind?: EvidenceKind) => void
  onEditEvidence: (evidence: Evidence) => void
  onDeleteEvidence: (id: string) => void
  onAnalyze: () => void
  analyzing: boolean
  onResolve: () => void
  onToast: (message: string) => void
  focusedEvidenceId: string | null
  chatMessages: ChatMessage[]
  chatLoading: boolean
  chatSending: boolean
  chatError: string
  onSendChat: (text: string) => Promise<void>
  onRetryChat: () => void
}) {
  const [expandedEvidence, setExpandedEvidence] = useState<string | null>(focusedEvidenceId)
  const [chatInput, setChatInput] = useState('')
  const issueTitleRef = useRef<HTMLInputElement>(null)
  const [draftEvidenceOpen, setDraftEvidenceOpen] = useState(false)

  const copySummary = async () => {
    try {
      await navigator.clipboard.writeText(`${active?.title ?? ''}\n${active?.code || active?.id || ''}\n${active?.description ?? ''}`)
      onToast('Investigation summary copied.')
    } catch {
      onToast('Clipboard access is unavailable in this browser.')
    }
  }

  if (!active) return <EmptyState title="No investigations yet" message="Create an investigation to start tracing a bug to its root cause." action="New investigation" onAction={onNew} />
  const complete = Math.min(100, Math.round((active.evidence.length / 5) * 100))
  const technologies = [active.language, ...active.tags.filter((tag) => !active.language.toLowerCase().includes(tag.toLowerCase())).slice(0, 3)]
  const selectableInvestigations = investigations.some((item) => item.id === active.id) ? investigations : [active, ...investigations]

  return <motion.div className="investigations-page page-enter" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
    <div className="page-heading workspace-heading">
      <div><div className="eyebrow"><span className="breadcrumb-link">Investigations</span><ChevronRight size={12} /> {active.code || active.id.slice(0, 8)}</div><h1>Investigation details</h1><p>Captured {formatRelative(active.created_at)} <span className="inline-dot">·</span> Saved in Supabase</p></div>
      <div className="heading-actions">
        <button className="button button-quiet delete-workspace" title="Delete investigation" onClick={onDelete}><Trash2 size={16} /><span>Delete</span></button>
        {active.status !== 'archived' && <button className="button button-quiet" title="Archive investigation" onClick={onArchive}><Archive size={16} /><span>Archive</span></button>}
        <button className="button button-outline" onClick={onResolve}>{active.status === 'resolved' ? <Activity size={16} /> : <Check size={16} />}{active.status === 'resolved' ? 'Reopen' : 'Mark resolved'}</button>
        <button className="button button-primary" onClick={onAnalyze} disabled={analyzing}><Sparkles size={16} /> {analyzing ? 'Analyzing...' : 'Analyze evidence'}</button>
      </div>
    </div>
    <div className="workspace-toolbar">
      <div className="investigation-switcher"><span className="switcher-label">INVESTIGATION</span><select aria-label="Select investigation" value={active.id} onChange={(event) => onOpen(event.target.value)}>{selectableInvestigations.map((item) => <option key={item.id} value={item.id}>{item.code || item.id.slice(0, 8)} — {item.title}</option>)}</select><ChevronDown size={14} /></div>
      <div className="toolbar-right"><label className="button button-quiet toolbar-filter"><Filter size={15} /><select aria-label="Filter investigations by status" value={statusFilter} onChange={(event) => onStatusFilter(event.target.value)}><option>All status</option><option value="active">Active</option><option value="resolved">Resolved</option><option value="archived">Archived</option></select><ChevronDown size={13} /></label><button className="icon-button subtle-button" aria-label="Copy investigation summary" onClick={() => { void copySummary() }}><Copy size={16} /></button></div>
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

      <section className="evidence-column">
        <div className="evidence-heading"><div><div className="section-overline">COLLECTED CONTEXT</div><h2>Evidence <span className="count-pill">{active.evidence.length}</span></h2><p>Attach clues that help connect symptoms to the cause.</p></div><button className="button button-outline button-small" onClick={() => setDraftEvidenceOpen(!draftEvidenceOpen)}><Plus size={15} /> Add evidence</button></div>
        {draftEvidenceOpen && <div className="evidence-type-picker">{evidenceKinds.map((kind) => <button key={kind} onClick={() => onAddEvidence(kind)}><EvidenceIcon kind={kind} />{kind}</button>)}</div>}
        <button className="upload-zone" onClick={() => onAddEvidence('Screenshot')}><span className="upload-icon"><Upload size={19} /></span><span><strong>Upload evidence file or screenshot</strong><small>Images, PDF, DOC/DOCX, CSV/Excel, logs & code · up to 10 MB</small></span><span className="browse-link">Browse files</span></button>
        {active.evidence.length === 0 ? <div className="empty-evidence"><div><FileText size={22} /></div><strong>No evidence added yet</strong><span>Add code, logs, documents, or screenshots.</span><button className="text-button" onClick={() => onAddEvidence('Code snippet')}>Add your first clue <ChevronRight size={14} /></button></div> :
          <div className="evidence-list">{active.evidence.map((item) => {
            const kind = mapDbTypeToKind(item.evidence_type)
            const Icon = getIconForEvidence(kind)
            const expanded = expandedEvidence === item.id
            const fileName = typeof item.metadata?.fileName === 'string' ? item.metadata.fileName : undefined
            return <article className={`evidence-card ${expanded ? 'expanded' : ''}`} key={item.id}>
              <button className="evidence-summary" onClick={() => setExpandedEvidence(expanded ? null : item.id)}><span className={`evidence-kind-icon ${kind === 'Error log' ? 'error-kind' : kind === 'Screenshot' ? 'image-kind' : ''}`}><Icon size={17} /></span><span className="evidence-copy"><strong>{item.title}</strong><small>{kind} <i>·</i> {fileName ?? formatRelative(item.created_at)}</small></span><span className="evidence-complete"><CheckCircle2 size={15} /></span><ChevronDown size={15} className="evidence-chevron" /></button>
              {expanded && <div className="evidence-expanded">
                {item.signedUrl && kind === 'Screenshot' && <img className="evidence-preview" src={item.signedUrl} alt={item.title} />}
                {item.signedUrl && kind !== 'Screenshot' && <p style={{ marginBottom: 8 }}><a href={item.signedUrl} target="_blank" rel="noreferrer" className="text-button"><Download size={14} /> Download {fileName || item.title}</a></p>}
                {item.content && <pre className={kind === 'Code snippet' || kind === 'Terminal output' || kind === 'Error log' ? 'code-panel' : 'config-panel'}>{item.content}</pre>}
                <div className="evidence-actions"><button onClick={() => onEditEvidence(item)}><Braces size={13} /> Edit evidence</button><button className="danger-text" onClick={() => onDeleteEvidence(item.id)}><Trash2 size={13} /> Remove</button></div>
              </div>}
            </article>
          })}</div>}

        <section className="panel" style={{ marginTop: 16, padding: 18 }}>
          <div className="section-heading">
            <div><h2><MessageSquare size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} />Investigation Chat</h2><p>Ask questions grounded in your saved evidence (OpenRouter AI)</p></div>
            {chatError && <button className="button button-quiet button-small" onClick={onRetryChat}><RefreshCw size={13} /> Retry</button>}
          </div>
          <div style={{ maxHeight: 280, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 10, margin: '12px 0' }}>
            {chatLoading ? <p style={{ fontSize: 13, color: 'var(--muted)' }}>Loading chat history...</p> : chatMessages.length === 0 ? <p style={{ fontSize: 13, color: 'var(--muted)' }}>No messages yet. Ask a question about this investigation.</p> : chatMessages.map((m) => (
              <div key={m.id} style={{ alignSelf: m.role === 'user' ? 'flex-end' : 'flex-start', maxWidth: '88%', padding: '10px 12px', borderRadius: 12, background: m.role === 'user' ? 'var(--accent)' : 'var(--surface-2, rgba(120,120,140,0.12))', color: m.role === 'user' ? '#fff' : 'inherit', fontSize: 13, whiteSpace: 'pre-wrap' }}>
                <div style={{ fontSize: 11, opacity: 0.75, marginBottom: 4 }}>{m.role === 'user' ? 'You' : 'RootTrace AI (Assistant)'}</div>
                {m.content}
              </div>
            ))}
          </div>
          <form onSubmit={(e) => { e.preventDefault(); const t = chatInput; setChatInput(''); void onSendChat(t) }} style={{ display: 'flex', gap: 8 }}>
            <input value={chatInput} onChange={(e) => setChatInput(e.target.value)} placeholder="Ask RootTrace AI about the evidence..." style={{ flex: 1, padding: '10px 12px', borderRadius: 10, border: '1px solid var(--border)', background: 'var(--surface)' }} disabled={chatSending} />
            <button className="button button-primary button-small" type="submit" disabled={chatSending || !chatInput.trim()}>{chatSending ? 'Sending...' : 'Send'}</button>
          </form>
        </section>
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
          <div className="status-current"><StatusBadge status={active.status} /><span>{formatRelative(active.updated_at)}</span></div>
          <div className="status-actions"><button className="button button-primary button-full" onClick={onAnalyze} disabled={analyzing}><Sparkles size={15} /> {analyzing ? 'Analyzing...' : 'Run AI analysis'}</button><span><ShieldAlert size={13} /> Powered by OpenRouter free model</span></div>
        </section>
      </aside>
    </div>
    <div className="workspace-bottom-note"><span><Zap size={14} /> Persisted in Supabase PostgreSQL</span><span>Protected by RLS</span></div>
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
      const kind = mapDbTypeToKind(item.evidence_type)
      const Icon = getIconForEvidence(kind)
      return <motion.button className="library-card clay-panel" key={item.id} whileHover={{ y: -2 }} onClick={() => onEdit(item.investigation.id, item)}>
        <div className="library-card-top"><span className="evidence-kind-icon"><Icon size={17} /></span><span className="library-kind">{kind}</span><MoreHorizontal size={17} /></div>
        {item.signedUrl && kind === 'Screenshot' ? <img src={item.signedUrl} alt="" className="library-thumb" /> : <pre className="library-preview">{item.content || 'Stored file in Supabase Storage'}</pre>}
        <strong>{item.title}</strong><span className="library-linked" onClick={(event) => { event.stopPropagation(); onOpen(item.investigation.id) }}><FolderKanban size={13} />{item.investigation.title}<ChevronRight size={13} /></span>
      </motion.button>
    })}</div> : <EmptyState title="No evidence found" message="Try another search, or add evidence from an investigation." />}
  </motion.div>
}

function ExplorerPage({ active, entities, relationships, onUpdate, onAddEntity, onDeleteEntity, onRunAnalysis, analyzing, onSolution }: {
  active?: Investigation
  entities: ExplorerEntity[]
  relationships: ExplorerRelationship[]
  onUpdate: (updates: Partial<Investigation>) => void
  onAddEntity: (name: string, entityType: string, desc: string) => Promise<void>
  onDeleteEntity: (entityId: string) => Promise<void>
  onRunAnalysis: () => void
  analyzing: boolean
  onSolution: () => void
}) {
  return <motion.div className="page-enter explorer-page" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
    <PageHeader eyebrow="SIGNATURE WORKSPACE" title="Root cause explorer" description={active ? <>Trace the chain behind <strong>{active.title}</strong>.</> : 'Map symptoms, evidence, and possible causes.'} action={<div className="explorer-heading-actions"><button className="button button-outline button-small" onClick={onSolution}>Solution workspace <ChevronRight size={13} /></button></div>} />
    {!active ? <EmptyState title="Choose an investigation" message="Create an investigation to explore cause and effect." /> : <Suspense fallback={<LoadingView />}><RootCauseExplorer
      title={active.title}
      description={active.description}
      rootCause={active.root_cause}
      evidenceCount={active.evidence.length}
      entities={entities}
      relationships={relationships}
      possibleCauses={active.possible_causes}
      onSelectRootCause={(root_cause) => onUpdate({ root_cause })}
      onAddEntity={onAddEntity}
      onDeleteEntity={onDeleteEntity}
      onRunAnalysis={onRunAnalysis}
      analyzing={analyzing}
    /></Suspense>}
  </motion.div>
}

function SolutionWorkspace({ active, onToggleStep, onAddStep, onResolve, onBack, onToast }: {
  active?: Investigation
  onToggleStep: (step: VerificationStep) => Promise<void>
  onAddStep: (description: string) => Promise<void>
  onResolve: () => void
  onBack: () => void
  onToast: (message: string) => void
}) {
  if (!active) return <EmptyState title="No investigation selected" message="Select an investigation before reviewing a solution." />
  const checksDone = active.verification_steps.filter((item) => item.is_completed).length
  const progress = active.verification_steps.length ? Math.round((checksDone / active.verification_steps.length) * 100) : 0
  const addCheck = () => {
    const label = window.prompt('What should be verified?')
    if (label?.trim()) void onAddStep(label.trim())
  }
  const copyText = async (value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      onToast('Copied to clipboard.')
    } catch {
      onToast('Clipboard access is unavailable in this browser.')
    }
  }
  return <motion.div className="page-enter solution-page" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
    <div className="solution-heading"><div><div className="eyebrow"><button onClick={onBack}>Root cause explorer</button><ChevronRight size={12} /> SOLUTION</div><h1>Turn the diagnosis into a fix.</h1><p>Saved possible causes, solutions, and verification steps.</p></div><StatusBadge status={active.status} /></div>
    <div className="solution-layout">
      <div className="solution-main">
        <section className="panel root-cause-card"><div className="root-cause-icon"><GitBranch size={19} /></div><div><span className="solution-overline">ROOT CAUSE</span><h2>{active.root_cause}</h2><p>{active.analysis?.summary || active.description}</p></div>{active.analysis?.confidence !== undefined && <span className="solution-confidence">{Math.round(active.analysis.confidence)}% AI confidence</span>}</section>
        <section className="panel solution-section"><div className="section-heading"><div><h2>Solutions</h2><p>Recommended and saved fixes for this investigation</p></div></div>
          {active.solutions.length === 0 ? <p style={{ fontSize: 13, color: 'var(--muted)' }}>No solutions recorded yet. Run AI analysis or add verification steps.</p> : active.solutions.map((sol, idx) => (
            <div className="fix-step" key={sol.id}><span>{idx + 1}</span><div><strong>{sol.title}</strong><p style={{ whiteSpace: 'pre-wrap' }}>{sol.description}</p></div><button className="icon-button subtle-button" aria-label="Copy solution" onClick={() => { void copyText(sol.description) }}><Copy size={14} /></button></div>
          ))}
        </section>
        <section className="panel solution-section"><div className="section-heading"><div><h2>Supporting evidence</h2><p>{active.evidence.length} clue{active.evidence.length === 1 ? '' : 's'} linked to this investigation</p></div></div><div className="supporting-evidence">{active.evidence.slice(0, 5).map((item) => <div key={item.id}><span className="evidence-kind-icon"><EvidenceIcon kind={mapDbTypeToKind(item.evidence_type)} /></span><span><strong>{item.title}</strong><small>{mapDbTypeToKind(item.evidence_type)}</small></span><CheckCircle2 size={15} /></div>)}</div></section>
      </div>
      <aside className="solution-aside">
        <section className="panel verification-panel"><div className="section-heading"><div><h2>Verification checklist</h2><p>Confirm the fix, step by step</p></div><button className="icon-button subtle-button" onClick={addCheck} aria-label="Add verification step"><Plus size={16} /></button></div><div className="verification-progress"><strong>{progress}%</strong><div className="progress-track"><motion.div className="progress-value" initial={{ width: 0 }} animate={{ width: `${progress}%` }} /></div><span>{checksDone} of {active.verification_steps.length} complete</span></div><div className="checklist">{active.verification_steps.map((item) => <label key={item.id} className={item.is_completed ? 'checked' : ''}><input type="checkbox" checked={item.is_completed} onChange={() => { void onToggleStep(item) }} /><span className="custom-checkbox"><Check size={11} /></span><span>{item.description}</span></label>)}</div><button className="button button-primary button-full" disabled={active.verification_steps.length > 0 && progress < 100} onClick={onResolve}>{progress === 100 || active.verification_steps.length === 0 ? <CheckCircle2 size={15} /> : <ListChecks size={15} />}{active.status === 'resolved' ? 'Reopen investigation' : progress === 100 || active.verification_steps.length === 0 ? 'Mark investigation resolved' : 'Complete verification first'}</button></section>
        <section className="panel solution-note"><div className="solution-note-icon"><ShieldAlert size={16} /></div><div><strong>Validate before shipping</strong><p>AI-generated suggestions are clearly labeled. Test and verify changes in your environment.</p></div></section>
      </aside>
    </div>
  </motion.div>
}

function HistoryPage({ investigations, onOpen }: { investigations: Investigation[]; onOpen: (id: string) => void }) {
  const resolved = investigations.filter((item) => item.status === 'resolved')
  return <motion.div className="page-enter secondary-page" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
    <PageHeader eyebrow="LEARN FROM EVERY FIX" title="Solution history" description="A searchable record of what you diagnosed and how you fixed it." action={<span className="count-pill">{resolved.length} resolved</span>} />
    <div className="history-layout"><section className="panel history-list"><div className="section-heading"><div><h2>Resolved investigations</h2><p>Previously diagnosed and verified</p></div></div>
      {resolved.length ? resolved.map((item) => <button className="history-item" key={item.id} onClick={() => onOpen(item.id)}><span className="history-check"><Check size={17} /></span><span className="history-copy"><strong>{item.title}</strong><span>{item.root_cause}</span><small>{item.code || item.id.slice(0, 8)} <i>·</i> {item.language} <i>·</i> {formatRelative(item.created_at)}</small></span><ChevronRight size={17} /></button>) : <div className="empty-state compact"><strong>No resolved issues yet</strong><span>Mark an investigation resolved to build your solution history.</span></div>}
    </section><div className="panel history-insight"><div className="insight-icon"><BookOpen size={19} /></div><h2>Your team’s memory,<br />getting smarter.</h2><p>Every resolution adds context your team can use next time a familiar symptom appears.</p><div className="insight-stat"><strong>{investigations.reduce((sum, item) => sum + item.evidence.length, 0)}</strong><span>pieces of evidence collected</span></div></div></div>
  </motion.div>
}

function ReportsPage({ active, investigations, categoryData, activityData, reports, generating, onGenerate, onDeleteReport }: {
  active?: Investigation
  investigations: Investigation[]
  categoryData: { name: string; value: number }[]
  activityData: ActivityPoint[]
  reports: ReportItem[]
  generating: boolean
  onGenerate: () => Promise<void>
  onDeleteReport: (id: string) => Promise<void>
}) {
  const exportReport = (payloadObj: unknown, fileName: string) => {
    const payload = JSON.stringify(payloadObj, null, 2)
    const link = document.createElement('a')
    link.href = URL.createObjectURL(new Blob([payload], { type: 'application/json' }))
    link.download = fileName
    link.click()
    URL.revokeObjectURL(link.href)
  }

  return <motion.div className="page-enter secondary-page" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
    <PageHeader eyebrow="WORKSPACE INSIGHTS" title="Reports" description="Generate, save, and export structured investigation reports." action={<div style={{ display: 'flex', gap: 8 }}>
      {active && <button className="button button-primary" onClick={() => { void onGenerate() }} disabled={generating}><Sparkles size={16} /> {generating ? 'Generating...' : 'Generate report'}</button>}
      <button className="button button-outline" onClick={() => exportReport({ generatedAt: new Date().toISOString(), investigations }, 'roottrace-workspace-report.json')}><Download size={16} /> Export JSON</button>
    </div>} />
    <div className="report-stats"><div className="panel report-stat"><span>Resolution rate</span><strong>{investigations.length ? Math.round((investigations.filter((item) => item.status === 'resolved').length / investigations.length) * 100) : 0}%</strong><small>Across {investigations.length} investigations</small></div><div className="panel report-stat"><span>Evidence collected</span><strong>{investigations.reduce((sum, item) => sum + item.evidence.length, 0)}</strong><small>Stored in Supabase</small></div><div className="panel report-stat"><span>Open investigations</span><strong>{investigations.filter((item) => item.status === 'active').length}</strong><small>Active</small></div></div>
    <div className="reports-grid"><section className="panel report-chart"><div className="section-heading"><div><h2>Weekly activity</h2><p>Investigation volume in the last 7 days</p></div></div><div className="report-chart-inner"><Suspense fallback={<div className="chart-skeleton" />}><ReportsBarChart data={activityData} /></Suspense></div></section>
      <section className="panel report-chart"><div className="section-heading"><div><h2>Issue breakdown</h2><p>By category</p></div></div><div className="report-category-list">{categoryData.map((item, index) => <div key={item.name}><span><i style={{ background: categoryColors[index % categoryColors.length] }} />{item.name}</span><strong>{item.value}</strong><div><i style={{ width: `${Math.max(4, (item.value / Math.max(1, investigations.length)) * 100)}%`, background: categoryColors[index % categoryColors.length] }} /></div></div>)}</div></section></div>
    <section className="panel report-findings">
      <div className="section-heading"><div><h2>Saved reports {active ? `for ${active.title}` : ''}</h2><p>Generated from verified database records and clearly labeled AI suggestions.</p></div></div>
      {reports.length ? <div className="report-finding-list">{reports.map((rep) => (
        <article className="report-finding-card" key={rep.id}>
          <div className="report-finding-header">
            <div><h3>{rep.title}</h3><span>{formatRelative(rep.created_at)} {rep.is_ai_generated ? '· Includes AI-generated analysis' : ''}</span></div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button className="button button-quiet button-small" onClick={() => exportReport(rep, `report-${rep.id.slice(0, 8)}.json`)}><Download size={14} /> Export</button>
              <button className="button button-quiet button-small" onClick={() => { void onDeleteReport(rep.id) }}><Trash2 size={14} /></button>
            </div>
          </div>
          <p style={{ marginTop: 8 }}>{rep.summary}</p>
        </article>
      ))}</div> : <EmptyState title="No saved reports yet" message="Select an investigation and click Generate report to save a structured report." />}
    </section>
  </motion.div>
}

function SettingsPage({ theme, onTheme, profile, onUpdateProfile, onSignOut }: {
  theme: 'light' | 'dark'
  onTheme: (theme: 'light' | 'dark') => void
  profile: { id: string; name: string; email: string }
  onUpdateProfile: (name: string) => Promise<void>
  onSignOut: () => void
}) {
  const [nameInput, setNameInput] = useState(profile.name)
  const [saving, setSaving] = useState(false)

  return <motion.div className="page-enter secondary-page" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}>
    <PageHeader eyebrow="PREFERENCES" title="Settings" description="Manage your RootTrace profile, appearance, and account." />
    <div className="settings-layout">
      <section className="panel settings-panel">
        <div className="settings-section-head"><div className="settings-section-icon"><UserRound size={17} /></div><div><h2>Profile</h2><p>{profile.email}</p></div></div>
        <form onSubmit={(e) => { e.preventDefault(); setSaving(true); void onUpdateProfile(nameInput.trim()).finally(() => setSaving(false)) }} className="settings-option" style={{ gap: 12 }}>
          <input value={nameInput} onChange={(e) => setNameInput(e.target.value)} placeholder="Full name" style={{ flex: 1, padding: '8px 12px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface)' }} required />
          <button className="button button-primary button-small" type="submit" disabled={saving}>{saving ? 'Saving...' : 'Save name'}</button>
        </form>
        <div className="settings-divider" />
        <div className="settings-section-head"><div className="settings-section-icon"><Sun size={17} /></div><div><h2>Appearance</h2><p>Choose the surface that feels right.</p></div></div>
        <div className="settings-option"><div><strong>Color theme</strong><span>Light or dark clay surfaces</span></div><div className="theme-choice"><button className={theme === 'light' ? 'selected' : ''} onClick={() => onTheme('light')}><Sun size={15} /> Light</button><button className={theme === 'dark' ? 'selected' : ''} onClick={() => onTheme('dark')}><Moon size={15} /> Dark</button></div></div>
        <div className="settings-divider" />
        <div className="settings-section-head"><div className="settings-section-icon"><Boxes size={17} /></div><div><h2>Session</h2><p>Authenticated via Supabase Auth.</p></div></div>
        <div className="settings-option"><div><strong>Sign out</strong><span>End your active session on this device.</span></div><button className="button button-outline" onClick={onSignOut}>Sign out</button></div>
      </section>
      <aside className="panel settings-aside"><div className="settings-brand-mark"><GitBranch size={20} /></div><span className="settings-version">ROOTTRACE · CLOUD</span><h2>Find the cause.<br />Understand the evidence.<br /><span>Fix the problem.</span></h2><p>Your investigations, evidence, and reports are stored securely in Supabase.</p><div className="privacy-indicator"><span className="live-dot" /> RLS & Private Storage active</div></aside>
    </div>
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
  const [selectedKind, setSelectedKind] = useState<EvidenceKind>(evidence ? mapDbTypeToKind(evidence.evidence_type) : kind)
  const fileName = typeof evidence?.metadata?.fileName === 'string' ? evidence.metadata.fileName : undefined
  return <ActionModal title={evidence ? 'Edit evidence' : 'Add evidence'} subtitle="Keep supporting clues attached to this investigation." onClose={onClose}>
    <form className="modal-form" onSubmit={onSubmit}>
      <label className="field full"><span>Evidence type</span><select name="kind" value={selectedKind} onChange={(event) => setSelectedKind(event.target.value as EvidenceKind)}>{evidenceKinds.map((item) => <option key={item}>{item}</option>)}</select></label>
      <label className="field full"><span>Title</span><input name="title" defaultValue={evidence?.title ?? ''} placeholder={selectedKind === 'Screenshot' ? 'Screenshot title' : 'Give this evidence a name'} /></label>
      {!evidence && <div className="upload-input"><FileImage size={18} /><label><strong>{initialFile?.name ?? fileName ?? 'Choose a file (optional for text evidence)'}</strong><span>Images, PDF, DOC/DOCX, CSV/Excel, logs, code · up to 10 MB</span><input name="file" type="file" /></label></div>}
      {evidence?.signedUrl && selectedKind === 'Screenshot' && <img className="modal-image-preview" src={evidence.signedUrl} alt={evidence.title} />}
      <label className="field full"><span>{selectedKind} content / notes</span><textarea name="content" rows={7} defaultValue={evidence?.content ?? ''} placeholder={selectedKind === 'Code snippet' ? 'Paste the relevant code...' : 'Paste logs, notes, or configuration details...'} className="modal-code-input" /></label>
      <div className="modal-actions"><button type="button" className="button button-quiet" onClick={onClose}>Cancel</button><button type="submit" className="button button-primary"><Check size={15} /> Save evidence</button></div>
    </form>
  </ActionModal>
}

export default App
