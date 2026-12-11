import React, { useState } from 'react'
import { Copy, Check } from 'lucide-react'
import FormattedMarkdown from '../FormattedMarkdown'
import { CATEGORY_BADGES, sevColors, stripCodeFences } from './prShared'

export function parsePatchLines(patch) {
  if (!patch) return []
  const lines = patch.split('\n')
  let oldLine = 0
  let newLine = 0
  let currentHunkIdx = -1

  return lines.map((line, idx) => {
    if (line.startsWith('@@')) {
      const match = line.match(/@@\s+-(\d+)(?:,\d+)?\s+\+(\d+)(?:,\d+)?\s+@@/)
      if (match) {
        oldLine = parseInt(match[1], 10) - 1
        newLine = parseInt(match[2], 10) - 1
      }
      currentHunkIdx += 1
      return { idx, line, kind: 'hunk', oldLine: null, newLine: null, hunkIdx: currentHunkIdx }
    }
    if (
      line.startsWith('diff ') ||
      line.startsWith('index ') ||
      line.startsWith('---') ||
      line.startsWith('+++')
    ) {
      return { idx, line, kind: 'file-meta', oldLine: null, newLine: null, hunkIdx: currentHunkIdx }
    }
    if (line.startsWith('-')) {
      oldLine += 1
      return { idx, line, kind: 'del', oldLine, newLine: null, hunkIdx: currentHunkIdx }
    }
    if (line.startsWith('+')) {
      newLine += 1
      return { idx, line, kind: 'add', oldLine: null, newLine, hunkIdx: currentHunkIdx }
    }
    oldLine += 1
    newLine += 1
    return { idx, line, kind: 'context', oldLine, newLine, hunkIdx: currentHunkIdx }
  })
}

export function extractSnippetFromPatch(patch, lineNumber, endLineNumber) {
  if (!patch || !lineNumber) return ''
  const parsed = parsePatchLines(patch)
  const end = endLineNumber && endLineNumber >= lineNumber ? endLineNumber : lineNumber
  const matched = parsed.filter(
    item => item.newLine !== null && item.newLine >= lineNumber && item.newLine <= end
  )
  if (matched.length === 0) return ''
  return matched
    .map(item => (item.line.startsWith('+') || item.line.startsWith(' ') ? item.line.slice(1) : item.line))
    .join('\n')
}

export function InlineFindingCard({
  finding,
  patch,
  onCopyFix,
  onCommitFix,
  committingFindingId,
  isMerged,
  onSelectFinding,
}) {
  const [copied, setCopied] = useState(false)
  const fallbackSnippet = finding.code_snippet || extractSnippetFromPatch(patch, finding.line_number, finding.end_line_number)
  const canCommit = Boolean(finding.suggestion && fallbackSnippet)

  const handleCopy = () => {
    if (!finding.suggestion) return
    onCopyFix?.(finding.suggestion)
    setCopied(true)
    setTimeout(() => setCopied(false), 1800)
  }

  return (
    <div
      className="inline-finding-thread"
      style={{ borderLeftColor: sevColors[finding.severity] || 'var(--accent-brand)' }}
    >
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8, marginBottom: 6 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
          <span style={{
            fontSize: '0.6rem',
            fontWeight: 800,
            padding: '2px 6px',
            borderRadius: 4,
            background: `${sevColors[finding.severity] || '#64748b'}18`,
            color: sevColors[finding.severity] || '#64748b',
          }}>
            {finding.severity}
          </span>
          <span className={`badge ${CATEGORY_BADGES[finding.category] || 'badge-info'}`} style={{ fontSize: '0.6rem' }}>
            {finding.category}
          </span>
          {finding.specialist_agent && (
            <span style={{ fontSize: '0.62rem', fontWeight: 700, padding: '2px 6px', borderRadius: 4, background: 'rgba(139,92,246,0.08)', color: '#7c3aed' }}>
              {finding.specialist_agent}
            </span>
          )}
          <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
            L{finding.line_number}{finding.end_line_number && finding.end_line_number > finding.line_number ? `–L${finding.end_line_number}` : ''}
          </span>
        </div>
        {onSelectFinding && (
          <button
            type="button"
            onClick={() => onSelectFinding(finding.id)}
            className="btn btn-ghost btn-sm"
            style={{ fontSize: '0.68rem', padding: '2px 8px' }}
          >
            Inspect Issue →
          </button>
        )}
      </div>

      <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>
        {finding.title}
      </div>
      <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)', lineHeight: 1.5, marginBottom: finding.suggestion ? 8 : 0 }}>
        <FormattedMarkdown content={finding.description} />
      </div>

      {finding.suggestion && (
        <div style={{ marginTop: 8, background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: 6, padding: 10 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6, gap: 8 }}>
            <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#065f46' }}>AI Suggested Fix</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <button
                type="button"
                onClick={handleCopy}
                className="btn btn-secondary btn-sm"
                style={{ fontSize: '0.66rem', padding: '2px 8px', color: copied ? '#10b981' : 'var(--text-secondary)' }}
              >
                {copied ? <Check size={11} /> : <Copy size={11} />}
                {copied ? 'Copied!' : 'Copy Fix'}
              </button>
              {canCommit && onCommitFix && (
                <button
                  type="button"
                  onClick={() => onCommitFix(finding, patch)}
                  disabled={committingFindingId === finding.id || isMerged}
                  className="btn btn-success btn-sm"
                  style={{ fontSize: '0.66rem', padding: '2px 8px', ...(isMerged ? { opacity: 0.5, cursor: 'not-allowed' } : {}) }}
                >
                  {committingFindingId === finding.id ? 'Committing...' : 'Commit Fix to Branch'}
                </button>
              )}
            </div>
          </div>
          <pre style={{ margin: 0, background: '#ffffff', border: '1px solid #dcfce7', padding: 8, borderRadius: 4, fontFamily: 'var(--font-mono)', fontSize: '0.7rem', overflowX: 'auto', whiteSpace: 'pre-wrap' }}>
            {stripCodeFences(finding.suggestion)}
          </pre>
        </div>
      )}
    </div>
  )
}

export function DiffViewer({
  patch,
  activeLine,
  inlineOnly = false,
  diffMode = 'unified',
  findings = [],
  onCopyFix,
  onCommitFix,
  committingFindingId,
  isMerged,
  onSelectFinding,
}) {
  if (!patch) return <div style={{ padding: 16, color: 'var(--text-muted)' }}>Binary file or no changes</div>

  const allParsed = parsePatchLines(patch)

  let linesToRender = allParsed
  if (inlineOnly && activeLine) {
    const matchingLines = allParsed.filter(
      item => item.newLine !== null && Math.abs(item.newLine - activeLine) <= 5
    )
    const activeHunks = new Set(matchingLines.map(m => m.hunkIdx))
    linesToRender = allParsed.filter(item => {
      if (item.kind === 'hunk') return activeHunks.has(item.hunkIdx)
      if (item.kind === 'file-meta') return false
      if (item.newLine !== null && Math.abs(item.newLine - activeLine) <= 5) return true
      if (item.kind === 'del' && activeHunks.has(item.hunkIdx)) {
        const nearestNew = allParsed.find(
          other => other.idx > item.idx && other.newLine !== null
        )
        if (nearestNew && Math.abs(nearestNew.newLine - activeLine) <= 5) return true
      }
      return false
    })
  }

  const findingsByLine = new Map()
  const renderedFindingIds = new Set()
  if (!inlineOnly && findings.length > 0) {
    findings.forEach(f => {
      const ln = f.line_number || 0
      if (!findingsByLine.has(ln)) findingsByLine.set(ln, [])
      findingsByLine.get(ln).push(f)
    })
  }

  if (diffMode === 'split' && !inlineOnly) {
    const splitRows = []
    let i = 0
    while (i < linesToRender.length) {
      const item = linesToRender[i]
      if (item.kind === 'hunk' || item.kind === 'file-meta') {
        splitRows.push({ type: 'full', item })
        i += 1
      } else if (item.kind === 'context') {
        splitRows.push({ type: 'pair', left: item, right: item })
        i += 1
      } else if (item.kind === 'del' || item.kind === 'add') {
        const dels = []
        const adds = []
        while (i < linesToRender.length && (linesToRender[i].kind === 'del' || linesToRender[i].kind === 'add')) {
          if (linesToRender[i].kind === 'del') dels.push(linesToRender[i])
          else adds.push(linesToRender[i])
          i += 1
        }
        const maxLen = Math.max(dels.length, adds.length)
        for (let k = 0; k < maxLen; k++) {
          splitRows.push({ type: 'pair', left: dels[k] || null, right: adds[k] || null })
        }
      } else {
        i += 1
      }
    }

    return (
      <div className="diff-container" style={{ borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
        <div className="split-diff-grid">
          {splitRows.map((row, rIdx) => {
            if (row.type === 'full') {
              return (
                <div
                  key={`full-${rIdx}`}
                  className="diff-line diff-line-header"
                  style={{ gridColumn: '1 / -1', borderBottom: '1px solid var(--border-color)' }}
                >
                  <span className="diff-line-number"></span>
                  <span>{row.item.line}</span>
                </div>
              )
            }

            const rightNewLine = row.right?.newLine
            const lineFindings = rightNewLine ? (findingsByLine.get(rightNewLine) || []) : []
            lineFindings.forEach(f => renderedFindingIds.add(f.id))
            const isHighlighted = activeLine && rightNewLine === activeLine

            return (
              <React.Fragment key={`pair-${rIdx}`}>
                <div
                  className={`split-diff-cell ${
                    row.left
                      ? row.left.kind === 'del'
                        ? 'diff-line-del'
                        : ''
                      : 'split-diff-empty'
                  }`}
                >
                  <span className="diff-line-number" style={{ opacity: 0.55 }}>
                    {row.left?.oldLine ?? ''}
                  </span>
                  <span>{row.left ? row.left.line : ''}</span>
                </div>
                <div
                  className={`split-diff-cell ${
                    row.right
                      ? row.right.kind === 'add'
                        ? 'diff-line-add'
                        : ''
                      : 'split-diff-empty'
                  }`}
                  style={isHighlighted ? { background: 'rgba(245, 158, 11, 0.14)', borderLeft: '3px solid #f59e0b' } : undefined}
                >
                  <span className="diff-line-number" style={{ opacity: 0.55 }}>
                    {row.right?.newLine ?? ''}
                  </span>
                  <span>{row.right ? row.right.line : ''}</span>
                </div>
                {lineFindings.length > 0 && (
                  <div style={{ gridColumn: '1 / -1', background: '#f8fafc', borderTop: '1px solid var(--border-color)', borderBottom: '1px solid var(--border-color)' }}>
                    {lineFindings.map(f => (
                      <InlineFindingCard
                        key={f.id}
                        finding={f}
                        patch={patch}
                        onCopyFix={onCopyFix}
                        onCommitFix={onCommitFix}
                        committingFindingId={committingFindingId}
                        isMerged={isMerged}
                        onSelectFinding={onSelectFinding}
                      />
                    ))}
                  </div>
                )}
              </React.Fragment>
            )
          })}
        </div>
        {findings.filter(f => !renderedFindingIds.has(f.id)).map(f => (
          <InlineFindingCard
            key={`unmatched-${f.id}`}
            finding={f}
            patch={patch}
            onCopyFix={onCopyFix}
            onCommitFix={onCommitFix}
            committingFindingId={committingFindingId}
            isMerged={isMerged}
            onSelectFinding={onSelectFinding}
          />
        ))}
      </div>
    )
  }

  return (
    <div className="diff-container" style={{ borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)', overflow: 'hidden' }}>
      {linesToRender.map(({ line, idx, kind, newLine }) => {
        let cls = 'diff-line'
        if (kind === 'hunk' || kind === 'file-meta') cls += ' diff-line-header'
        else if (kind === 'add') cls += ' diff-line-add'
        else if (kind === 'del') cls += ' diff-line-del'

        const displayLineNum = kind === 'del' || kind === 'hunk' || kind === 'file-meta' ? '' : (newLine ?? '')
        const isHighlighted = activeLine && newLine === activeLine
        const lineFindings = !inlineOnly && newLine ? (findingsByLine.get(newLine) || []) : []
        lineFindings.forEach(f => renderedFindingIds.add(f.id))

        return (
          <React.Fragment key={idx}>
            <div
              className={cls}
              style={isHighlighted ? { background: 'rgba(245, 158, 11, 0.12)', borderLeft: '3px solid #f59e0b' } : {}}
            >
              <span className="diff-line-number" style={{ opacity: 0.5 }}>{displayLineNum}</span>
              <span style={{ flex: 1, minWidth: 0, fontFamily: 'var(--font-mono)', fontSize: '0.75rem' }}>{line}</span>
            </div>
            {lineFindings.map(f => (
              <InlineFindingCard
                key={f.id}
                finding={f}
                patch={patch}
                onCopyFix={onCopyFix}
                onCommitFix={onCommitFix}
                committingFindingId={committingFindingId}
                isMerged={isMerged}
                onSelectFinding={onSelectFinding}
              />
            ))}
          </React.Fragment>
        )
      })}
      {!inlineOnly && findings.filter(f => !renderedFindingIds.has(f.id)).map(f => (
        <InlineFindingCard
          key={`unmatched-${f.id}`}
          finding={f}
          patch={patch}
          onCopyFix={onCopyFix}
          onCommitFix={onCommitFix}
          committingFindingId={committingFindingId}
          isMerged={isMerged}
          onSelectFinding={onSelectFinding}
        />
      ))}
    </div>
  )
}

export default DiffViewer
