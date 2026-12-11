import React, { useState, useMemo, useId } from 'react'
import { ZoomIn, ZoomOut, RotateCcw, Copy, Check, Code, Eye, GitFork } from 'lucide-react'

function cleanLabel(raw) {
  if (!raw) return ''
  let text = String(raw).trim()
  if ((text.startsWith('"') && text.endsWith('"')) || (text.startsWith("'") && text.endsWith("'"))) {
    text = text.slice(1, -1)
  }
  return text.replace(/<br\s*\/?>/gi, ' ').replace(/\s+/g, ' ').trim()
}

function truncateText(str, maxLen = 36) {
  if (!str) return ''
  return str.length > maxLen ? str.slice(0, maxLen - 1) + '…' : str
}

// ── Sequence Diagram Parser ───────────────────────────────────────────────
function parseSequenceDiagram(code) {
  const lines = code.split(/\r?\n/)
  const participantsMap = new Map()
  const participantOrder = []
  const rows = []
  const blocks = []
  const blockStack = []
  let autonumber = false
  let msgCount = 0

  const ensureParticipant = (id, alias, kind = 'participant') => {
    const cleanId = id.trim()
    if (!cleanId) return
    if (!participantsMap.has(cleanId)) {
      participantsMap.set(cleanId, {
        id: cleanId,
        label: alias ? cleanLabel(alias) : cleanId,
        kind,
      })
      participantOrder.push(cleanId)
    } else if (alias) {
      const existing = participantsMap.get(cleanId)
      existing.label = cleanLabel(alias)
      if (kind === 'actor') existing.kind = 'actor'
    }
  }

  for (let i = 1; i < lines.length; i++) {
    const rawLine = lines[i].trim()
    if (!rawLine || rawLine.startsWith('%%')) continue

    if (/^autonumber\b/i.test(rawLine)) {
      autonumber = true
      continue
    }

    const partMatch = rawLine.match(/^(participant|actor)\s+([A-Za-z0-9_.-]+)(?:\s+as\s+(.+))?$/i)
    if (partMatch) {
      ensureParticipant(partMatch[2], partMatch[3], partMatch[1].toLowerCase())
      continue
    }

    const blockStart = rawLine.match(/^(alt|opt|loop|par|critical|break)\b\s*(.*)$/i)
    if (blockStart) {
      blockStack.push({
        type: blockStart[1].toUpperCase(),
        label: cleanLabel(blockStart[2] || ''),
        startRow: rows.length,
        dividers: [],
      })
      continue
    }

    const elseMatch = rawLine.match(/^(else|and)\b\s*(.*)$/i)
    if (elseMatch && blockStack.length > 0) {
      blockStack[blockStack.length - 1].dividers.push({
        row: rows.length,
        label: cleanLabel(elseMatch[2] || ''),
        kind: elseMatch[1].toUpperCase(),
      })
      continue
    }

    if (/^end\b/i.test(rawLine)) {
      if (blockStack.length > 0) {
        const popped = blockStack.pop()
        popped.endRow = Math.max(popped.startRow, rows.length - 1)
        blocks.push(popped)
      }
      continue
    }

    const noteMatch = rawLine.match(/^Note\s+(over|left of|right of)\s+([^:]+):\s*(.*)$/i)
    if (noteMatch) {
      const pos = noteMatch[1].toLowerCase()
      const targets = noteMatch[2].split(',').map(t => t.trim()).filter(Boolean)
      targets.forEach(t => ensureParticipant(t))
      rows.push({
        kind: 'note',
        pos,
        targets,
        text: cleanLabel(noteMatch[3]),
      })
      continue
    }

    const msgMatch = rawLine.match(/^([A-Za-z0-9_.-]+)\s*(-->>|->>|-->|->|--x|-x|--\)|-\))\s*([+-]?)([A-Za-z0-9_.-]+)\s*:\s*(.*)$/)
    if (msgMatch) {
      const from = msgMatch[1].replace(/[+-]$/, '')
      const arrow = msgMatch[2]
      const to = msgMatch[4]
      let text = cleanLabel(msgMatch[5])
      ensureParticipant(from)
      ensureParticipant(to)
      msgCount += 1
      if (autonumber) {
        text = `${msgCount}. ${text}`
      }
      rows.push({
        kind: 'message',
        from,
        to,
        dashed: arrow.startsWith('--'),
        cross: arrow.endsWith('x'),
        text,
      })
      continue
    }
  }

  // Close any unclosed blocks gracefully
  while (blockStack.length > 0) {
    const popped = blockStack.pop()
    popped.endRow = Math.max(popped.startRow, rows.length - 1)
    blocks.push(popped)
  }

  const participants = participantOrder.map(id => participantsMap.get(id))
  if (participants.length === 0) return null

  return { type: 'sequence', participants, rows, blocks }
}

// ── Flowchart Parser ──────────────────────────────────────────────────────
function parseNodeToken(token) {
  const t = token.trim()
  let m
  if ((m = t.match(/^([A-Za-z0-9_.-]+)\[\((.+)\)\]$/))) {
    return { id: m[1], label: cleanLabel(m[2]), shape: 'cylinder' }
  }
  if ((m = t.match(/^([A-Za-z0-9_.-]+)\(\[(.+)\]\)$/))) {
    return { id: m[1], label: cleanLabel(m[2]), shape: 'stadium' }
  }
  if ((m = t.match(/^([A-Za-z0-9_.-]+)\(\((.+)\)\)$/))) {
    return { id: m[1], label: cleanLabel(m[2]), shape: 'circle' }
  }
  if ((m = t.match(/^([A-Za-z0-9_.-]+)\{(.+)\}$/))) {
    return { id: m[1], label: cleanLabel(m[2]), shape: 'diamond' }
  }
  if ((m = t.match(/^([A-Za-z0-9_.-]+)\((.+)\)$/))) {
    return { id: m[1], label: cleanLabel(m[2]), shape: 'round' }
  }
  if ((m = t.match(/^([A-Za-z0-9_.-]+)\[(.+)\]$/))) {
    return { id: m[1], label: cleanLabel(m[2]), shape: 'rect' }
  }
  const idMatch = t.match(/^([A-Za-z0-9_.-]+)/)
  if (idMatch) {
    return { id: idMatch[1], label: null, shape: null }
  }
  return null
}

function splitEdgeChain(line) {
  // Matches edge connectors outside brackets/quotes:
  // -->|label|, -.->|label|, ==>|label|, ---|label|, -- label -->, -. label .->, == label ==>
  const edgeRegex = /\s*(--\|[^|]*\|->|-\.->\|[^|]*\||==>\|[^|]*\||-->\|[^|]*\||---\|[^|]*\||--\s+[^-]+?\s+-->|-\.\s+[^.]+?\s+\.->|==\s+[^=]+?\s+==>|-\.->|==>|-->|---|-\.-|===)\s*/g
  const parts = []
  let lastIndex = 0
  let match

  while ((match = edgeRegex.exec(line)) !== null) {
    // Make sure we aren't splitting inside [...], (...), {...} or quotes
    const prefix = line.slice(0, match.index)
    let depth = 0
    let inQuote = false
    for (let i = 0; i < prefix.length; i++) {
      const ch = prefix[i]
      if (ch === '"') inQuote = !inQuote
      else if (!inQuote) {
        if (ch === '[' || ch === '(' || ch === '{') depth++
        else if (ch === ']' || ch === ')' || ch === '}') depth = Math.max(0, depth - 1)
      }
    }
    if (depth > 0 || inQuote) continue

    parts.push({ type: 'nodeGroup', raw: line.slice(lastIndex, match.index).trim() })
    parts.push({ type: 'edge', raw: match[1].trim() })
    lastIndex = edgeRegex.lastIndex
  }
  parts.push({ type: 'nodeGroup', raw: line.slice(lastIndex).trim() })
  return parts
}

function parseEdgeMeta(raw) {
  let style = 'solid'
  let arrow = true
  let label = ''

  if (raw.includes('-.') || raw.includes('-.-')) style = 'dashed'
  else if (raw.includes('==')) style = 'thick'

  if (raw === '---' || raw === '-.-' || raw === '===') arrow = false

  const pipeMatch = raw.match(/\|([^|]+)\|/)
  if (pipeMatch) {
    label = cleanLabel(pipeMatch[1])
  } else {
    const inlineMatch = raw.match(/^(?:--|\-\.|==)\s+(.+?)\s+(?:-->|\.->|==>)$/)
    if (inlineMatch) label = cleanLabel(inlineMatch[1])
  }
  return { style, arrow, label }
}

function parseFlowchart(code, direction) {
  const lines = code.split(/\r?\n/)
  const nodesMap = new Map()
  const edges = []

  const upsertNode = (tok) => {
    const parsed = parseNodeToken(tok)
    if (!parsed) return null
    if (!nodesMap.has(parsed.id)) {
      nodesMap.set(parsed.id, {
        id: parsed.id,
        label: parsed.label || parsed.id,
        shape: parsed.shape || 'rect',
      })
    } else {
      const existing = nodesMap.get(parsed.id)
      if (parsed.label) existing.label = parsed.label
      if (parsed.shape) existing.shape = parsed.shape
    }
    return parsed.id
  }

  for (let i = 1; i < lines.length; i++) {
    const rawLine = lines[i].replace(/;\s*$/, '').trim()
    if (!rawLine || rawLine.startsWith('%%')) continue
    if (/^(subgraph|end|direction|classDef|class|style|linkStyle|click)\b/i.test(rawLine)) continue

    const parts = splitEdgeChain(rawLine)
    if (parts.length === 1) {
      // Standalone node definition
      rawLine.split('&').forEach(t => upsertNode(t))
      continue
    }

    for (let p = 0; p < parts.length - 2; p += 2) {
      const srcGroup = parts[p].raw
      const edgeRaw = parts[p + 1].raw
      const dstGroup = parts[p + 2].raw
      const meta = parseEdgeMeta(edgeRaw)

      const srcIds = srcGroup.split('&').map(t => upsertNode(t)).filter(Boolean)
      const dstIds = dstGroup.split('&').map(t => upsertNode(t)).filter(Boolean)

      srcIds.forEach(s => {
        dstIds.forEach(d => {
          edges.push({ from: s, to: d, ...meta })
        })
      })
    }
  }

  const nodes = Array.from(nodesMap.values())
  if (nodes.length === 0) return null

  // Compute topological layers safely (handling cycles)
  const inDegree = new Map(nodes.map(n => [n.id, 0]))
  const adj = new Map(nodes.map(n => [n.id, []]))
  edges.forEach(e => {
    if (e.from !== e.to) {
      adj.get(e.from)?.push(e.to)
      inDegree.set(e.to, (inDegree.get(e.to) || 0) + 1)
    }
  })

  const rank = new Map(nodes.map(n => [n.id, 0]))
  const queue = nodes.filter(n => (inDegree.get(n.id) || 0) === 0).map(n => n.id)
  if (queue.length === 0) queue.push(nodes[0].id)

  const visitedCount = new Map()
  const processed = new Set()

  while (queue.length > 0) {
    const u = queue.shift()
    processed.add(u)
    const uRank = rank.get(u) || 0
    for (const v of adj.get(u) || []) {
      const visits = (visitedCount.get(`${u}->${v}`) || 0) + 1
      if (visits > 1) continue
      visitedCount.set(`${u}->${v}`, visits)
      if (!processed.has(v)) {
        rank.set(v, Math.max(rank.get(v) || 0, uRank + 1))
        inDegree.set(v, (inDegree.get(v) || 1) - 1)
        if ((inDegree.get(v) || 0) <= 0) {
          queue.push(v)
        }
      }
    }
  }

  // Ensure any disconnected/cyclic nodes are placed in sensible ranks
  nodes.forEach(n => {
    if (!processed.has(n.id)) {
      let maxParentRank = -1
      edges.forEach(e => {
        if (e.to === n.id && processed.has(e.from)) {
          maxParentRank = Math.max(maxParentRank, rank.get(e.from) || 0)
        }
      })
      rank.set(n.id, maxParentRank >= 0 ? maxParentRank + 1 : 0)
    }
  })

  return {
    type: 'flowchart',
    direction: direction === 'LR' || direction === 'RL' ? 'LR' : 'TD',
    nodes,
    edges,
    rank,
  }
}

function parseMermaid(code) {
  if (!code || !code.trim()) return null
  const lines = code.trim().split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('%%'))
  if (lines.length === 0) return null

  const header = lines[0]
  if (/^sequenceDiagram\b/i.test(header)) {
    return parseSequenceDiagram(lines.join('\n'))
  }
  const flowMatch = header.match(/^(?:flowchart|graph)\s+(TD|TB|LR|RL|BT)\b/i)
  if (flowMatch) {
    return parseFlowchart(lines.join('\n'), flowMatch[1].toUpperCase())
  }
  if (/^(?:flowchart|graph)\b/i.test(header)) {
    return parseFlowchart(lines.join('\n'), 'TD')
  }
  return null
}

// ── SVG Renderers ─────────────────────────────────────────────────────────
function SequenceSvg({ parsed, uid }) {
  const { participants, rows, blocks } = parsed
  const colGap = 176
  const marginX = 72
  const boxW = 136
  const boxH = 38
  const topY = 24
  const startRowY = 92
  const rowH = 52

  const xByParticipant = new Map()
  participants.forEach((p, idx) => {
    xByParticipant.set(p.id, marginX + idx * colGap + boxW / 2)
  })

  const totalRows = Math.max(1, rows.length)
  const endY = startRowY + totalRows * rowH + 18
  const svgWidth = Math.max(420, marginX * 2 + (participants.length - 1) * colGap + boxW)
  const svgHeight = endY + boxH + 28

  const arrowId = `seq-arrow-${uid}`
  const arrowOpenId = `seq-cross-${uid}`

  return (
    <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} width="100%" style={{ minWidth: Math.min(svgWidth, 560), height: 'auto', display: 'block' }}>
      <defs>
        <marker id={arrowId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#2563eb" />
        </marker>
        <marker id={arrowOpenId} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="8" markerHeight="8" orient="auto">
          <path d="M 1 1 L 9 9 M 9 1 L 1 9" stroke="#ef4444" strokeWidth="2" />
        </marker>
      </defs>

      {/* Block Frames (alt/loop/opt) */}
      {blocks.map((blk, bIdx) => {
        const y1 = startRowY + blk.startRow * rowH - 22
        const y2 = startRowY + (blk.endRow + 1) * rowH - 10
        const x1 = 22
        const w = svgWidth - 44
        const h = Math.max(40, y2 - y1)
        return (
          <g key={`blk-${bIdx}`}>
            <rect x={x1} y={y1} width={w} height={h} rx={6} fill="rgba(59, 130, 246, 0.04)" stroke="#93c5fd" strokeWidth="1.2" />
            <path d={`M ${x1} ${y1} h 56 l 8 10 v 10 h -64 z`} fill="#2563eb" />
            <text x={x1 + 10} y={y1 + 14} fill="#ffffff" fontSize="10" fontWeight="700" fontFamily="var(--font-sans)">
              {blk.type}
            </text>
            {blk.label && (
              <text x={x1 + 74} y={y1 + 14} fill="#1e3a8a" fontSize="11" fontWeight="600" fontFamily="var(--font-sans)">
                [{truncateText(blk.label, 44)}]
              </text>
            )}
            {blk.dividers.map((div, dIdx) => {
              const dy = startRowY + div.row * rowH - 18
              return (
                <g key={`div-${dIdx}`}>
                  <line x1={x1} y1={dy} x2={x1 + w} y2={dy} stroke="#93c5fd" strokeDasharray="4,3" strokeWidth="1.2" />
                  {div.label && (
                    <text x={x1 + 12} y={dy + 14} fill="#1e40af" fontSize="10.5" fontWeight="600" fontFamily="var(--font-sans)">
                      [{div.kind}: {truncateText(div.label, 42)}]
                    </text>
                  )}
                </g>
              )
            })}
          </g>
        )
      })}

      {/* Lifelines */}
      {participants.map((p) => {
        const cx = xByParticipant.get(p.id)
        return (
          <line
            key={`life-${p.id}`}
            x1={cx}
            y1={topY + boxH}
            x2={cx}
            y2={endY}
            stroke="#cbd5e1"
            strokeWidth="1.5"
            strokeDasharray="5,4"
          />
        )
      })}

      {/* Participant Top & Bottom Boxes */}
      {participants.map((p) => {
        const cx = xByParticipant.get(p.id)
        const bx = cx - boxW / 2
        const isActor = p.kind === 'actor'
        return (
          <g key={`p-${p.id}`}>
            {[topY, endY].map((by, posIdx) => (
              <g key={posIdx}>
                <rect
                  x={bx}
                  y={by}
                  width={boxW}
                  height={boxH}
                  rx={isActor ? 19 : 7}
                  fill={isActor ? '#eff6ff' : '#ffffff'}
                  stroke={isActor ? '#3b82f6' : '#cbd5e1'}
                  strokeWidth="1.5"
                />
                <text
                  x={cx}
                  y={by + boxH / 2 + 4}
                  textAnchor="middle"
                  fill="#0f172a"
                  fontSize="12"
                  fontWeight="700"
                  fontFamily="var(--font-sans)"
                >
                  {truncateText(p.label, 18)}
                </text>
              </g>
            ))}
          </g>
        )
      })}

      {/* Messages & Notes */}
      {rows.map((row, idx) => {
        const y = startRowY + idx * rowH + 14

        if (row.kind === 'note') {
          const xs = row.targets.map(t => xByParticipant.get(t)).filter(v => v !== undefined)
          const minX = xs.length ? Math.min(...xs) : marginX
          const maxX = xs.length ? Math.max(...xs) : marginX
          let nx = minX - 75
          let nw = Math.max(150, maxX - minX + 120)
          if (row.pos === 'left of') {
            nx = minX - 155
            nw = 140
          } else if (row.pos === 'right of') {
            nx = minX + 15
            nw = 140
          }
          nx = Math.max(12, Math.min(svgWidth - nw - 12, nx))
          return (
            <g key={`row-${idx}`}>
              <rect x={nx} y={y - 16} width={nw} height={30} rx={5} fill="#fef9c3" stroke="#eab308" strokeWidth="1.2" />
              <text x={nx + nw / 2} y={y + 3} textAnchor="middle" fill="#713f12" fontSize="11" fontWeight="600" fontFamily="var(--font-sans)">
                {truncateText(row.text, 28)}
              </text>
            </g>
          )
        }

        const x1 = xByParticipant.get(row.from) ?? marginX
        const x2 = xByParticipant.get(row.to) ?? marginX

        if (row.from === row.to) {
          // Self message loop
          const loopW = 46
          const loopH = 22
          return (
            <g key={`row-${idx}`}>
              <path
                d={`M ${x1} ${y - 6} H ${x1 + loopW} V ${y + loopH - 6} H ${x1 + 3}`}
                fill="none"
                stroke="#2563eb"
                strokeWidth="1.75"
                strokeDasharray={row.dashed ? '5,4' : undefined}
                markerEnd={`url(#${row.cross ? arrowOpenId : arrowId})`}
              />
              <rect x={x1 + loopW + 6} y={y - 8} width={Math.min(180, row.text.length * 6.5 + 14)} height={18} rx={4} fill="#ffffff" stroke="#e2e8f0" />
              <text x={x1 + loopW + 13} y={y + 5} fill="#0f172a" fontSize="11" fontWeight="600" fontFamily="var(--font-sans)">
                {truncateText(row.text, 26)}
              </text>
            </g>
          )
        }

        const midX = (x1 + x2) / 2
        const dir = x2 > x1 ? 1 : -1
        const startX = x1 + dir * 2
        const endX = x2 - dir * 4
        const labelText = truncateText(row.text, 38)
        const pillW = Math.min(Math.abs(x2 - x1) - 16, Math.max(60, labelText.length * 6.4 + 16))

        return (
          <g key={`row-${idx}`}>
            <line
              x1={startX}
              y1={y + 4}
              x2={endX}
              y2={y + 4}
              stroke={row.cross ? '#ef4444' : '#2563eb'}
              strokeWidth="1.75"
              strokeDasharray={row.dashed ? '5,4' : undefined}
              markerEnd={`url(#${row.cross ? arrowOpenId : arrowId})`}
            />
            {labelText && (
              <>
                <rect x={midX - pillW / 2} y={y - 18} width={pillW} height={18} rx={4} fill="#ffffff" />
                <text x={midX} y={y - 5} textAnchor="middle" fill="#0f172a" fontSize="11" fontWeight="600" fontFamily="var(--font-sans)">
                  {labelText}
                </text>
              </>
            )}
          </g>
        )
      })}
    </svg>
  )
}

function FlowchartSvg({ parsed, uid }) {
  const { direction, nodes, edges, rank } = parsed
  const isLR = direction === 'LR'

  // Group nodes by rank
  const layers = new Map()
  nodes.forEach(n => {
    const r = rank.get(n.id) || 0
    if (!layers.has(r)) layers.set(r, [])
    layers.get(r).push(n)
  })

  const sortedRanks = Array.from(layers.keys()).sort((a, b) => a - b)

  // Compute node sizes
  const nodeGeo = new Map()
  nodes.forEach(n => {
    const textLen = truncateText(n.label, 28).length
    const w = n.shape === 'circle' ? 68 : Math.max(124, Math.min(230, textLen * 7.4 + 34))
    const h = n.shape === 'diamond' ? 64 : n.shape === 'circle' ? 68 : 44
    nodeGeo.set(n.id, { ...n, w, h, x: 0, y: 0, r: rank.get(n.id) || 0 })
  })

  const padding = 40
  const layerGap = isLR ? 90 : 72
  const siblingGap = isLR ? 32 : 36

  // Determine max dimension per layer
  let maxCrossExtent = 0
  const layerExtents = sortedRanks.map(r => {
    const items = layers.get(r)
    const crossSum = items.reduce((sum, n) => {
      const g = nodeGeo.get(n.id)
      return sum + (isLR ? g.h : g.w)
    }, 0) + Math.max(0, items.length - 1) * siblingGap
    maxCrossExtent = Math.max(maxCrossExtent, crossSum)
    const mainMax = Math.max(...items.map(n => {
      const g = nodeGeo.get(n.id)
      return isLR ? g.w : g.h
    }))
    return { r, items, crossSum, mainMax }
  })

  let mainCursor = padding
  layerExtents.forEach(({ items, crossSum, mainMax }) => {
    let crossCursor = padding + (maxCrossExtent - crossSum) / 2
    items.forEach(n => {
      const g = nodeGeo.get(n.id)
      if (isLR) {
        g.x = mainCursor + (mainMax - g.w) / 2
        g.y = crossCursor
        crossCursor += g.h + siblingGap
      } else {
        g.x = crossCursor
        g.y = mainCursor + (mainMax - g.h) / 2
        crossCursor += g.w + siblingGap
      }
    })
    mainCursor += mainMax + layerGap
  })

  const svgWidth = Math.max(360, (isLR ? mainCursor - layerGap + padding : maxCrossExtent + padding * 2))
  const svgHeight = Math.max(240, (isLR ? maxCrossExtent + padding * 2 : mainCursor - layerGap + padding))
  const arrowId = `flow-arrow-${uid}`

  return (
    <svg viewBox={`0 0 ${svgWidth} ${svgHeight}`} width="100%" style={{ minWidth: Math.min(svgWidth, 500), height: 'auto', display: 'block' }}>
      <defs>
        <marker id={arrowId} viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0 1.5 L 10 5 L 0 8.5 z" fill="#475569" />
        </marker>
      </defs>

      {/* Edges */}
      {edges.map((e, idx) => {
        const s = nodeGeo.get(e.from)
        const d = nodeGeo.get(e.to)
        if (!s || !d) return null

        let pathD = ''
        let labelX = 0
        let labelY = 0

        if (s.id === d.id) {
          const sx = s.x + s.w
          const sy = s.y + s.h / 2
          pathD = `M ${sx} ${sy - 8} C ${sx + 48} ${sy - 28}, ${sx + 48} ${sy + 28}, ${sx} ${sy + 8}`
          labelX = sx + 44
          labelY = sy
        } else if (isLR) {
          const forward = d.x >= s.x + s.w - 4
          if (forward) {
            const x1 = s.x + s.w
            const y1 = s.y + s.h / 2
            const x2 = d.x
            const y2 = d.y + d.h / 2
            const cx = (x1 + x2) / 2
            pathD = `M ${x1} ${y1} C ${cx} ${y1}, ${cx} ${y2}, ${x2} ${y2}`
            labelX = (x1 + x2) / 2
            labelY = (y1 + y2) / 2
          } else {
            // Back-edge curves below
            const x1 = s.x + s.w / 2
            const y1 = s.y + s.h
            const x2 = d.x + d.w / 2
            const y2 = d.y + d.h
            const curveY = Math.max(y1, y2) + 38
            pathD = `M ${x1} ${y1} C ${x1} ${curveY}, ${x2} ${curveY}, ${x2} ${y2}`
            labelX = (x1 + x2) / 2
            labelY = curveY - 8
          }
        } else {
          const forward = d.y >= s.y + s.h - 4
          if (forward) {
            const x1 = s.x + s.w / 2
            const y1 = s.y + s.h
            const x2 = d.x + d.w / 2
            const y2 = d.y
            const cy = (y1 + y2) / 2
            pathD = `M ${x1} ${y1} C ${x1} ${cy}, ${x2} ${cy}, ${x2} ${y2}`
            labelX = (x1 + x2) / 2
            labelY = (y1 + y2) / 2
          } else {
            // Back-edge curves to the right
            const x1 = s.x + s.w
            const y1 = s.y + s.h / 2
            const x2 = d.x + d.w
            const y2 = d.y + d.h / 2
            const curveX = Math.max(x1, x2) + 46
            pathD = `M ${x1} ${y1} C ${curveX} ${y1}, ${curveX} ${y2}, ${x2} ${y2}`
            labelX = curveX - 10
            labelY = (y1 + y2) / 2
          }
        }

        const pillText = truncateText(e.label, 22)
        const pillW = pillText ? Math.max(36, pillText.length * 6.5 + 14) : 0

        return (
          <g key={`edge-${idx}`}>
            <path
              d={pathD}
              fill="none"
              stroke="#64748b"
              strokeWidth={e.style === 'thick' ? 2.6 : 1.6}
              strokeDasharray={e.style === 'dashed' ? '5,4' : undefined}
              markerEnd={e.arrow ? `url(#${arrowId})` : undefined}
            />
            {pillText && (
              <g>
                <rect x={labelX - pillW / 2} y={labelY - 10} width={pillW} height={20} rx={10} fill="#ffffff" stroke="#cbd5e1" strokeWidth="1" />
                <text x={labelX} y={labelY + 4} textAnchor="middle" fill="#334155" fontSize="10.5" fontWeight="600" fontFamily="var(--font-sans)">
                  {pillText}
                </text>
              </g>
            )}
          </g>
        )
      })}

      {/* Nodes */}
      {nodes.map((n) => {
        const g = nodeGeo.get(n.id)
        const cx = g.x + g.w / 2
        const cy = g.y + g.h / 2
        const displayLabel = truncateText(g.label, 26)

        return (
          <g key={`node-${n.id}`}>
            {g.shape === 'diamond' ? (
              <polygon
                points={`${cx},${g.y} ${g.x + g.w},${cy} ${cx},${g.y + g.h} ${g.x},${cy}`}
                fill="#eff6ff"
                stroke="#2563eb"
                strokeWidth="1.6"
              />
            ) : g.shape === 'circle' ? (
              <circle
                cx={cx}
                cy={cy}
                r={g.w / 2}
                fill="#ecfdf5"
                stroke="#10b981"
                strokeWidth="1.6"
              />
            ) : g.shape === 'cylinder' ? (
              <g>
                <path
                  d={`M ${g.x} ${g.y + 8} A ${g.w / 2} 8 0 0 1 ${g.x + g.w} ${g.y + 8} V ${g.y + g.h - 8} A ${g.w / 2} 8 0 0 1 ${g.x} ${g.y + g.h - 8} Z`}
                  fill="#f5f3ff"
                  stroke="#8b5cf6"
                  strokeWidth="1.6"
                />
                <ellipse cx={cx} cy={g.y + 8} rx={g.w / 2} ry={8} fill="#ede9fe" stroke="#8b5cf6" strokeWidth="1.4" />
              </g>
            ) : (
              <rect
                x={g.x}
                y={g.y}
                width={g.w}
                height={g.h}
                rx={g.shape === 'stadium' ? g.h / 2 : g.shape === 'round' ? 12 : 7}
                fill="#ffffff"
                stroke="#3b82f6"
                strokeWidth="1.6"
              />
            )}
            <text
              x={cx}
              y={cy + 4}
              textAnchor="middle"
              fill="#0f172a"
              fontSize="11.5"
              fontWeight="700"
              fontFamily="var(--font-sans)"
            >
              {displayLabel}
            </text>
          </g>
        )
      })}
    </svg>
  )
}

export default function MermaidDiagram({ code }) {
  const uid = useId().replace(/:/g, '')
  const [viewMode, setViewMode] = useState('diagram') // 'diagram' | 'source'
  const [zoom, setZoom] = useState(1)
  const [copied, setCopied] = useState(false)

  const parsed = useMemo(() => parseMermaid(code), [code])

  const handleCopy = () => {
    if (!navigator.clipboard?.writeText) return
    navigator.clipboard.writeText(code || '').then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }).catch(() => {})
  }

  // Graceful fallback if diagram type isn't supported or failed to parse
  if (!parsed) {
    return (
      <div style={{
        borderRadius: 'var(--radius-md, 8px)',
        border: '1px solid var(--border-color, #e2e8f0)',
        overflow: 'hidden',
        margin: '12px 0',
        background: 'var(--bg-primary, #f8fafc)',
      }}>
        <div style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '6px 14px',
          background: 'var(--bg-secondary, #f1f5f9)',
          borderBottom: '1px solid var(--border-color, #e2e8f0)',
          fontSize: '0.7rem',
          fontWeight: 600,
          color: 'var(--text-secondary, #475569)',
          fontFamily: 'var(--font-mono, monospace)',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <GitFork size={12} color="var(--accent-brand, #2563eb)" />
            <span>MERMAID (SOURCE)</span>
          </div>
          <button
            type="button"
            onClick={handleCopy}
            className="btn btn-secondary btn-sm"
            style={{ padding: '3px 8px', fontSize: '0.65rem' }}
          >
            {copied ? <Check size={11} /> : <Copy size={11} />}
            <span>{copied ? 'Copied!' : 'Copy Mermaid'}</span>
          </button>
        </div>
        <pre style={{
          margin: 0,
          padding: '12px 16px',
          overflowX: 'auto',
          fontFamily: 'var(--font-mono, monospace)',
          fontSize: '0.78rem',
          lineHeight: 1.6,
          color: 'var(--text-primary, #0f172a)',
        }}>
          <code>{code}</code>
        </pre>
      </div>
    )
  }

  return (
    <div style={{
      borderRadius: 'var(--radius-md, 8px)',
      border: '1px solid var(--border-color, #e2e8f0)',
      overflow: 'hidden',
      margin: '14px 0',
      background: '#ffffff',
      boxShadow: 'var(--shadow-sm)',
    }}>
      {/* Toolbar */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        flexWrap: 'wrap',
        gap: 8,
        padding: '8px 14px',
        background: 'var(--bg-secondary, #f1f5f9)',
        borderBottom: '1px solid var(--border-color, #e2e8f0)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <GitFork size={14} color="#2563eb" />
          <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-primary)' }}>
            {parsed.type === 'sequence' ? 'Sequence Diagram' : `Architecture Flowchart (${parsed.direction})`}
          </span>

          <div style={{ display: 'inline-flex', background: '#ffffff', borderRadius: 6, border: '1px solid var(--border-color)', padding: 2, marginLeft: 6 }}>
            <button
              type="button"
              onClick={() => setViewMode('diagram')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '3px 8px',
                fontSize: '0.68rem',
                fontWeight: 700,
                border: 'none',
                borderRadius: 4,
                cursor: 'pointer',
                background: viewMode === 'diagram' ? '#2563eb' : 'transparent',
                color: viewMode === 'diagram' ? '#ffffff' : 'var(--text-secondary)',
              }}
            >
              <Eye size={11} /> Diagram
            </button>
            <button
              type="button"
              onClick={() => setViewMode('source')}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
                padding: '3px 8px',
                fontSize: '0.68rem',
                fontWeight: 700,
                border: 'none',
                borderRadius: 4,
                cursor: 'pointer',
                background: viewMode === 'source' ? '#2563eb' : 'transparent',
                color: viewMode === 'source' ? '#ffffff' : 'var(--text-secondary)',
              }}
            >
              <Code size={11} /> Source
            </button>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          {viewMode === 'diagram' && (
            <>
              <button
                type="button"
                onClick={() => setZoom(z => Math.max(0.5, Number((z - 0.15).toFixed(2))))}
                className="btn btn-secondary btn-sm"
                title="Zoom Out"
                style={{ padding: '3px 7px' }}
              >
                <ZoomOut size={12} />
              </button>
              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-secondary)', minWidth: 38, textAlign: 'center' }}>
                {Math.round(zoom * 100)}%
              </span>
              <button
                type="button"
                onClick={() => setZoom(z => Math.min(2.2, Number((z + 0.15).toFixed(2))))}
                className="btn btn-secondary btn-sm"
                title="Zoom In"
                style={{ padding: '3px 7px' }}
              >
                <ZoomIn size={12} />
              </button>
              <button
                type="button"
                onClick={() => setZoom(1)}
                className="btn btn-secondary btn-sm"
                title="Reset Zoom"
                style={{ padding: '3px 7px' }}
              >
                <RotateCcw size={12} />
              </button>
            </>
          )}
          <button
            type="button"
            onClick={handleCopy}
            className="btn btn-secondary btn-sm"
            style={{
              padding: '3px 8px',
              fontSize: '0.68rem',
              color: copied ? 'var(--status-approved)' : 'var(--text-secondary)',
            }}
          >
            {copied ? <Check size={11} /> : <Copy size={11} />}
            <span>{copied ? 'Copied!' : 'Copy'}</span>
          </button>
        </div>
      </div>

      {/* Body */}
      {viewMode === 'source' ? (
        <pre style={{
          margin: 0,
          padding: '14px 16px',
          overflowX: 'auto',
          background: 'var(--bg-primary, #f8fafc)',
          fontFamily: 'var(--font-mono, monospace)',
          fontSize: '0.78rem',
          lineHeight: 1.6,
          color: 'var(--text-primary)',
        }}>
          <code>{code}</code>
        </pre>
      ) : (
        <div style={{
          overflow: 'auto',
          padding: 16,
          background: 'radial-gradient(circle at 1px 1px, #e2e8f0 1px, transparent 0)',
          backgroundSize: '18px 18px',
          maxHeight: 540,
        }}>
          <div style={{ width: `${Math.round(zoom * 100)}%`, minWidth: '100%', transition: 'width 0.15s ease' }}>
            {parsed.type === 'sequence' ? (
              <SequenceSvg parsed={parsed} uid={uid} />
            ) : (
              <FlowchartSvg parsed={parsed} uid={uid} />
            )}
          </div>
        </div>
      )}
    </div>
  )
}
