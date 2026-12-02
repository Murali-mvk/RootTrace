import { createElement, useEffect, useMemo, useState, type CSSProperties } from 'react'
import {
  Background, BackgroundVariant, Controls, Handle, MiniMap, Position, ReactFlow,
  useEdgesState, useNodesState, type Edge, type Node, type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { motion } from 'framer-motion'
import { AlertTriangle, Check, ChevronRight, CircleDot, Code2, FileText, GitBranch, Lightbulb, ShieldCheck, Sparkles } from 'lucide-react'

type CauseNodeData = {
  title: string
  description: string
  kind: string
  confidence?: number
  evidence?: string
  accent: string
}
type CauseNode = Node<CauseNodeData, 'cause'>

const initialNodes: CauseNode[] = [
  { id: 'error', type: 'cause', position: { x: 30, y: 198 }, data: { title: 'Reported error', description: 'Checkout requests time out at 5 seconds', kind: 'Issue', accent: 'rose' } },
  { id: 'symptom', type: 'cause', position: { x: 255, y: 198 }, data: { title: 'Latency spike', description: 'Upstream wait consumes the full timeout budget', kind: 'Symptom', accent: 'amber' } },
  { id: 'evidence', type: 'cause', position: { x: 485, y: 198 }, data: { title: 'Pool saturation', description: '40 / 40 active · 1,248 queued requests', kind: 'Evidence', evidence: 'e3', accent: 'blue' } },
  { id: 'cause-sync', type: 'cause', position: { x: 730, y: 82 }, data: { title: 'Catalog sync burst', description: 'Concurrent writes consume shared connections', kind: 'Possible cause', confidence: 68, evidence: 'e2', accent: 'violet' } },
  { id: 'cause-pool', type: 'cause', position: { x: 730, y: 307 }, data: { title: 'Pool capacity too low', description: 'Connection limit is below peak demand', kind: 'Possible cause', confidence: 86, evidence: 'e3', accent: 'violet' } },
  { id: 'root', type: 'cause', position: { x: 1002, y: 198 }, data: { title: 'Connection pool exhaustion', description: 'Database connections are held while catalog sync runs.', kind: 'Root cause', confidence: 92, evidence: 'e1, e3', accent: 'green' } },
  { id: 'solution', type: 'cause', position: { x: 1287, y: 198 }, data: { title: 'Right-size & isolate', description: 'Raise pool capacity and isolate sync workload.', kind: 'Recommended fix', accent: 'teal' } },
]

const initialEdges: Edge[] = [
  { id: 'e-error-symptom', source: 'error', target: 'symptom', animated: true, style: { stroke: 'var(--graph-edge)', strokeWidth: 2 } },
  { id: 'e-symptom-evidence', source: 'symptom', target: 'evidence', animated: true, style: { stroke: 'var(--graph-edge)', strokeWidth: 2 } },
  { id: 'e-evidence-sync', source: 'evidence', target: 'cause-sync', style: { stroke: 'var(--graph-edge)', strokeWidth: 1.8 } },
  { id: 'e-evidence-pool', source: 'evidence', target: 'cause-pool', style: { stroke: 'var(--graph-edge)', strokeWidth: 1.8 } },
  { id: 'e-sync-root', source: 'cause-sync', target: 'root', style: { stroke: 'var(--graph-edge)', strokeWidth: 1.8 } },
  { id: 'e-pool-root', source: 'cause-pool', target: 'root', animated: true, style: { stroke: 'var(--green-accent)', strokeWidth: 2.4 } },
  { id: 'e-root-solution', source: 'root', target: 'solution', animated: true, style: { stroke: 'var(--green-accent)', strokeWidth: 2.2 } },
]
const mobilePositions: Record<string, { x: number; y: number }> = {
  error: { x: 65, y: 20 },
  symptom: { x: 65, y: 165 },
  evidence: { x: 65, y: 310 },
  'cause-sync': { x: 65, y: 455 },
  'cause-pool': { x: 65, y: 600 },
  root: { x: 65, y: 745 },
  solution: { x: 65, y: 890 },
}

const iconForKind = (kind: string) => {
  if (kind === 'Issue') return AlertTriangle
  if (kind === 'Symptom') return CircleDot
  if (kind === 'Evidence') return FileText
  if (kind === 'Root cause') return ShieldCheck
  if (kind === 'Recommended fix') return Lightbulb
  return GitBranch
}

function CauseCard({ data, selected }: NodeProps<CauseNode>) {
  return <div className={`cause-node cause-${data.accent} ${selected ? 'node-selected' : ''}`} style={{ '--node-accent': `var(--${data.accent}-accent)` } as CSSProperties}>
    <Handle type="target" position={Position.Left} className="cause-handle" />
    <div className="cause-node-head"><span className="cause-icon">{createElement(iconForKind(data.kind), { size: 15 })}</span><span className="cause-kind">{data.kind}</span>{data.confidence !== undefined && <span className="confidence-chip">{data.confidence}%</span>}</div>
    <strong>{data.title}</strong><p>{data.description}</p>
    {data.evidence && <span className="node-evidence"><Sparkles size={11} /> Linked evidence</span>}
    <Handle type="source" position={Position.Right} className="cause-handle" />
  </div>
}

const nodeTypes = { cause: CauseCard }

export default function RootCauseExplorer({ title, rootCause, evidenceCount, onSelectRootCause, onOpenEvidence }: {
  title: string
  rootCause: string
  evidenceCount: number
  onSelectRootCause: (cause: string) => void
  onOpenEvidence: (evidenceId: string) => void
}) {
  const [isMobile, setIsMobile] = useState(() => window.matchMedia('(max-width: 700px)').matches)
  const [nodes, setNodes, onNodesChange] = useNodesState(initialNodes.map((node) =>
    isMobile
      ? { ...node, position: mobilePositions[node.id], data: node.id === 'root' && rootCause !== 'Not identified yet' ? { ...node.data, title: rootCause } : node.data }
      :
    node.id === 'root' && rootCause !== 'Not identified yet'
      ? { ...node, data: { ...node.data, title: rootCause } }
      : node,
  ))
  const [edges, , onEdgesChange] = useEdgesState(initialEdges)
  const [selectedId, setSelectedId] = useState('root')
  const selectedNode = useMemo(() => nodes.find((node) => node.id === selectedId), [nodes, selectedId])
  const details = selectedNode?.data as CauseNodeData | undefined
  useEffect(() => {
    const media = window.matchMedia('(max-width: 700px)')
    const updateLayout = () => {
      const mobile = media.matches
      setIsMobile(mobile)
      setNodes((current) => current.map((node) => ({
        ...node,
        position: mobile ? mobilePositions[node.id] : initialNodes.find((initial) => initial.id === node.id)?.position ?? node.position,
      })))
    }
    media.addEventListener('change', updateLayout)
    return () => media.removeEventListener('change', updateLayout)
  }, [setNodes])
  const selectNode = (node: CauseNode) => {
    setSelectedId(node.id)
    if (node.id === 'root' || node.data.confidence !== undefined) {
      onSelectRootCause(node.data.title)
      if (node.id !== 'root') {
        setNodes((current) => current.map((item) => item.id === 'root'
          ? { ...item, data: { ...item.data, title: node.data.title } }
          : item))
      }
    }
  }
  const resetGraph = () => {
    setNodes(initialNodes.map((node) => ({
      ...node,
      position: isMobile ? mobilePositions[node.id] : { ...node.position },
      data: node.id === 'root' && rootCause !== 'Not identified yet'
        ? { ...node.data, title: rootCause }
        : node.data,
    })))
    setSelectedId('root')
  }

  return <div className="explorer-layout">
    <div className="explorer-canvas-wrap">
      <div className="graph-toolbar">
        <div className="graph-legend"><span><i className="legend-issue" />Reported issue</span><span><i className="legend-evidence" />Evidence</span><span><i className="legend-cause" />Cause</span><span><i className="legend-solution" />Solution</span></div>
        <button className="button button-quiet button-small" onClick={resetGraph}><GitBranch size={14} /> Reset layout</button>
      </div>
      <div className="flow-canvas">
        <ReactFlow nodes={nodes} edges={edges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} nodeTypes={nodeTypes} onNodeClick={(_, node) => selectNode(node as CauseNode)} fitView={!isMobile} fitViewOptions={{ padding: 0.18, minZoom: 0.48, maxZoom: 1 }} defaultViewport={isMobile ? { x: 0, y: 0, zoom: 0.82 } : undefined} minZoom={0.25} maxZoom={1.5} nodesDraggable nodesConnectable={false} elementsSelectable>
          <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="var(--graph-dots)" />
          <MiniMap nodeColor={(node) => `var(--${(node.data as CauseNodeData).accent}-accent)`} maskColor="var(--minimap-mask)" className="flow-minimap" pannable zoomable />
          <Controls showInteractive={false} className="flow-controls" />
        </ReactFlow>
        <div className="graph-caption"><span><span className="live-dot" /> LIVE CAUSAL MAP</span><span>{nodes.length} nodes <i>·</i> {edges.length} connections</span></div>
      </div>
    </div>
    <aside className="explorer-inspector">
      <section className="panel inspector-card">
        <div className="inspector-label"><span className="eyebrow">SELECTED NODE</span><span className="selected-pulse" /></div>
        {details && <>
          <div className={`inspector-icon inspector-${details.accent}`}>{(() => { const Icon = iconForKind(details.kind); return <Icon size={19} /> })()}</div>
          <span className="inspector-kind">{details.kind}</span><h2>{details.title}</h2><p>{details.description}</p>
          {details.confidence !== undefined && <div className="confidence-block"><div><span>Confidence</span><strong>{details.confidence}%</strong></div><div className="progress-track"><motion.div className="progress-value" initial={{ width: 0 }} animate={{ width: `${details.confidence}%` }} /></div><small>Based on linked evidence and signal strength</small></div>}
          {details.evidence && <div className="linked-evidence"><span>SUPPORTING EVIDENCE</span><button onClick={() => onOpenEvidence(details.evidence?.split(',')[0].trim() ?? '')}><FileText size={14} />{details.evidence} <ChevronRight size={14} /></button></div>}
          {(selectedId === 'root' || details.confidence !== undefined) && <button className="button button-primary button-full choose-root" onClick={() => onSelectRootCause(details.title)}><Check size={15} /> Use this as root cause</button>}
        </>}
      </section>
      <section className="panel graph-context"><div className="context-icon"><Code2 size={16} /></div><div><span>INVESTIGATING</span><strong>{title}</strong></div></section>
      <section className="panel graph-context"><div className="context-icon evidence-context"><FileText size={16} /></div><div><span>LINKED EVIDENCE</span><strong>{evidenceCount} evidence items</strong></div></section>
      <div className="explorer-footnote"><Sparkles size={13} /><span>Suggested connections are demo analysis. Validate each cause against your system.</span></div>
    </aside>
  </div>
}
