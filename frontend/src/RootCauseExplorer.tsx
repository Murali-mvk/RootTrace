import { createElement, useEffect, useMemo, useState, type CSSProperties } from 'react'
import {
  Background, BackgroundVariant, Controls, Handle, MiniMap, Position, ReactFlow,
  useEdgesState, useNodesState, type Edge, type Node, type NodeProps,
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import { motion } from 'framer-motion'
import { AlertTriangle, Check, CircleDot, Code2, FileText, GitBranch, Lightbulb, Plus, ShieldCheck, Sparkles, Trash2 } from 'lucide-react'

export type ExplorerEntity = {
  id: string
  name: string
  entity_type: string
  description: string
  confidence?: number | null
  is_ai_generated?: boolean
}

export type ExplorerRelationship = {
  id: string
  source_entity_id: string
  target_entity_id: string
  relationship_type: string
  description: string
  confidence?: number | null
  is_ai_generated?: boolean
}

export type PossibleCauseItem = {
  id: string
  title: string
  explanation?: string | null
  confidence?: number | null
  rank?: number | null
  is_root_cause?: boolean | null
}

type CauseNodeData = {
  title: string
  description: string
  kind: string
  confidence?: number
  evidence?: string
  isAiGenerated?: boolean
  entityId?: string
  accent: string
}
type CauseNode = Node<CauseNodeData, 'cause'>

const iconForKind = (kind: string) => {
  if (kind === 'Issue') return AlertTriangle
  if (kind === 'Symptom' || kind === 'event') return CircleDot
  if (kind === 'Evidence' || kind === 'document') return FileText
  if (kind === 'Root cause') return ShieldCheck
  if (kind === 'Recommended fix') return Lightbulb
  return GitBranch
}

function CauseCard({ data, selected }: NodeProps<CauseNode>) {
  return <div className={`cause-node cause-${data.accent} ${selected ? 'node-selected' : ''}`} style={{ '--node-accent': `var(--${data.accent}-accent)` } as CSSProperties}>
    <Handle type="target" position={Position.Left} className="cause-handle" />
    <div className="cause-node-head">
      <span className="cause-icon">{createElement(iconForKind(data.kind), { size: 15 })}</span>
      <span className="cause-kind">{data.kind}</span>
      {data.confidence !== undefined && <span className="confidence-chip">{Math.round(data.confidence)}%</span>}
    </div>
    <strong>{data.title}</strong>
    <p>{data.description}</p>
    {data.isAiGenerated && <span className="node-evidence"><Sparkles size={11} /> AI-suggested</span>}
    <Handle type="source" position={Position.Right} className="cause-handle" />
  </div>
}

const nodeTypes = { cause: CauseCard }

export default function RootCauseExplorer({
  title,
  description,
  rootCause,
  evidenceCount,
  entities,
  relationships,
  possibleCauses,
  onSelectRootCause,
  onAddEntity,
  onDeleteEntity,
  onRunAnalysis,
  analyzing,
}: {
  title: string
  description: string
  rootCause: string
  evidenceCount: number
  entities: ExplorerEntity[]
  relationships: ExplorerRelationship[]
  possibleCauses: PossibleCauseItem[]
  onSelectRootCause: (cause: string) => void
  onAddEntity: (name: string, entityType: string, desc: string) => Promise<void>
  onDeleteEntity: (entityId: string) => Promise<void>
  onRunAnalysis: () => void
  analyzing: boolean
}) {
  const builtGraph = useMemo(() => {
    const nodesList: CauseNode[] = [
      {
        id: 'issue-root',
        type: 'cause',
        position: { x: 40, y: 180 },
        data: {
          title,
          description: description || 'Reported investigation issue',
          kind: 'Issue',
          accent: 'rose',
        },
      },
    ]
    const edgesList: Edge[] = []

    entities.forEach((entity, idx) => {
      const nodeId = `entity-${entity.id}`
      nodesList.push({
        id: nodeId,
        type: 'cause',
        position: { x: 340 + (idx % 2) * 260, y: 40 + Math.floor(idx / 2) * 160 },
        data: {
          title: entity.name,
          description: entity.description || entity.entity_type,
          kind: entity.entity_type,
          confidence: entity.confidence ?? undefined,
          isAiGenerated: entity.is_ai_generated,
          entityId: entity.id,
          accent: entity.entity_type === 'document' ? 'blue' : entity.entity_type === 'system' ? 'amber' : 'violet',
        },
      })
    })

    relationships.forEach((rel) => {
      edgesList.push({
        id: `rel-${rel.id}`,
        source: `entity-${rel.source_entity_id}`,
        target: `entity-${rel.target_entity_id}`,
        label: rel.relationship_type,
        animated: Boolean(rel.is_ai_generated),
        style: { stroke: 'var(--graph-edge)', strokeWidth: 2 },
      })
    })

    possibleCauses.forEach((cause, idx) => {
      const nodeId = `cause-${cause.id}`
      nodesList.push({
        id: nodeId,
        type: 'cause',
        position: { x: 900, y: 60 + idx * 160 },
        data: {
          title: cause.title,
          description: cause.explanation || 'Candidate cause',
          kind: cause.is_root_cause ? 'Root cause' : 'Possible cause',
          confidence: cause.confidence ?? undefined,
          isAiGenerated: true,
          accent: cause.is_root_cause ? 'green' : 'violet',
        },
      })
      edgesList.push({
        id: `edge-issue-${cause.id}`,
        source: 'issue-root',
        target: nodeId,
        animated: Boolean(cause.is_root_cause),
        style: {
          stroke: cause.is_root_cause ? 'var(--green-accent)' : 'var(--graph-edge)',
          strokeWidth: cause.is_root_cause ? 2.4 : 1.6,
        },
      })
    })

    if (possibleCauses.length === 0 && rootCause && rootCause !== 'Not identified yet') {
      nodesList.push({
        id: 'confirmed-root',
        type: 'cause',
        position: { x: 640, y: 180 },
        data: {
          title: rootCause,
          description: 'Selected investigation root cause',
          kind: 'Root cause',
          accent: 'green',
        },
      })
      edgesList.push({
        id: 'edge-issue-confirmed',
        source: 'issue-root',
        target: 'confirmed-root',
        animated: true,
        style: { stroke: 'var(--green-accent)', strokeWidth: 2.2 },
      })
    }

    return { nodesList, edgesList }
  }, [title, description, rootCause, entities, relationships, possibleCauses])

  const [nodes, setNodes, onNodesChange] = useNodesState(builtGraph.nodesList)
  const [edges, setEdges, onEdgesChange] = useEdgesState(builtGraph.edgesList)
  const [selectedId, setSelectedId] = useState('issue-root')

  useEffect(() => {
    setNodes(builtGraph.nodesList)
    setEdges(builtGraph.edgesList)
  }, [builtGraph, setNodes, setEdges])

  const selectedNode = useMemo(() => nodes.find((node) => node.id === selectedId) ?? nodes[0], [nodes, selectedId])
  const details = selectedNode?.data as CauseNodeData | undefined

  const handleAddEntityPrompt = async () => {
    const name = window.prompt('Entity name (e.g., Auth Service, John Doe, Postgres Pool)')
    if (!name?.trim()) return
    const entityType = window.prompt('Entity type (person, organization, location, event, document, system, other)', 'system') || 'other'
    const desc = window.prompt('Short description of this entity') || ''
    await onAddEntity(name.trim(), entityType.trim().toLowerCase(), desc.trim())
  }

  return <div className="explorer-layout">
    <div className="explorer-canvas-wrap">
      <div className="graph-toolbar">
        <div className="graph-legend"><span><i className="legend-issue" />Issue</span><span><i className="legend-evidence" />Entity</span><span><i className="legend-cause" />Cause</span><span><i className="legend-solution" />Root cause</span></div>
        <div style={{ display: 'flex', gap: 8 }}>
          <button className="button button-quiet button-small" onClick={() => { void handleAddEntityPrompt() }}><Plus size={14} /> Add entity</button>
          <button className="button button-primary button-small" onClick={onRunAnalysis} disabled={analyzing}><Sparkles size={14} /> {analyzing ? 'Analyzing...' : 'Analyze with AI'}</button>
        </div>
      </div>
      <div className="flow-canvas">
        <ReactFlow nodes={nodes} edges={edges} onNodesChange={onNodesChange} onEdgesChange={onEdgesChange} nodeTypes={nodeTypes} onNodeClick={(_, node) => setSelectedId(node.id)} fitView fitViewOptions={{ padding: 0.2, minZoom: 0.4, maxZoom: 1 }} minZoom={0.25} maxZoom={1.5} nodesDraggable nodesConnectable={false} elementsSelectable>
          <Background variant={BackgroundVariant.Dots} gap={22} size={1} color="var(--graph-dots)" />
          <MiniMap nodeColor={(node) => `var(--${(node.data as CauseNodeData).accent}-accent)`} maskColor="var(--minimap-mask)" className="flow-minimap" pannable zoomable />
          <Controls showInteractive={false} className="flow-controls" />
        </ReactFlow>
        <div className="graph-caption"><span><span className="live-dot" /> SAVED INVESTIGATION GRAPH</span><span>{nodes.length} nodes <i>·</i> {edges.length} connections</span></div>
      </div>
    </div>
    <aside className="explorer-inspector">
      <section className="panel inspector-card">
        <div className="inspector-label"><span className="eyebrow">SELECTED NODE</span><span className="selected-pulse" /></div>
        {details && <>
          <div className={`inspector-icon inspector-${details.accent}`}>{(() => { const Icon = iconForKind(details.kind); return <Icon size={19} /> })()}</div>
          <span className="inspector-kind">{details.kind}{details.isAiGenerated ? ' · AI-suggested' : ''}</span>
          <h2>{details.title}</h2>
          <p>{details.description}</p>
          {details.confidence !== undefined && <div className="confidence-block"><div><span>Confidence</span><strong>{Math.round(details.confidence)}%</strong></div><div className="progress-track"><motion.div className="progress-value" initial={{ width: 0 }} animate={{ width: `${details.confidence}%` }} /></div><small>AI-estimated confidence — verify against primary evidence</small></div>}
          {(details.kind === 'Possible cause' || details.kind === 'Root cause') && <button className="button button-primary button-full choose-root" onClick={() => onSelectRootCause(details.title)}><Check size={15} /> Use this as root cause</button>}
          {details.entityId && <button className="button button-quiet button-full choose-root" onClick={() => { void onDeleteEntity(details.entityId!) }}><Trash2 size={14} /> Remove entity</button>}
        </>}
      </section>
      <section className="panel graph-context"><div className="context-icon"><Code2 size={16} /></div><div><span>INVESTIGATING</span><strong>{title}</strong></div></section>
      <section className="panel graph-context"><div className="context-icon evidence-context"><FileText size={16} /></div><div><span>LINKED EVIDENCE</span><strong>{evidenceCount} evidence items</strong></div></section>
      <div className="explorer-footnote"><Sparkles size={13} /><span>AI-suggested entities and causes are clearly marked and saved in Supabase. Verify before concluding.</span></div>
    </aside>
  </div>
}
