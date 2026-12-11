import React from 'react'
import {
  Filter, CheckCircle, UserPlus, X, Copy, Check, Code, Maximize2,
  TrendingUp, ChevronRight, BookOpen, MessageCircle, ShieldCheck,
} from 'lucide-react'
import FormattedMarkdown from '../FormattedMarkdown'
import DiffViewer, { extractSnippetFromPatch } from './DiffViewer'
import { CATEGORY_BADGES, sevColors, stripCodeFences } from './prShared'

const SEVERITY_ORDER = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO']

const FINDING_STATUS_OPTIONS = [
  { value: 'OPEN', label: 'Open', color: '#3b82f6' },
  { value: 'CONFIRMED', label: 'Confirmed', color: '#f59e0b' },
  { value: 'RESOLVED', label: 'Resolved', color: '#10b981' },
  { value: 'FALSE_POSITIVE', label: 'False Positive', color: '#8b5cf6', feedbackType: 'FALSE_POSITIVE' },
  { value: 'WONT_FIX', label: "Won't Fix", color: '#64748b', feedbackType: 'OUT_OF_SCOPE' },
]

export default function PRIssuesTab({
  statusFilter,
  setStatusFilter,
  severityFilter,
  setSeverityFilter,
  filteredFindings,
  activeFindingId,
  setActiveFindingId,
  setActiveStep,
  activeFinding,
  activeFileDiff,
  users,
  onAssignIssue,
  updatingStatusId,
  pendingDismissal,
  setPendingDismissal,
  onUpdateFindingStatus,
  onLogFeedback,
  onCopyFix,
  copiedSuggestionId,
  onCommitFix,
  committingFindingId,
  isMerged,
  setActiveTab,
  setExpandedFiles,
  onSelectStep,
  onShowRuleDetails,
  commentInputs,
  setCommentInputs,
  onAddComment,
}) {
  const activeStatus = activeFinding?.status || 'OPEN'
  const isPendingDismissalForActive = pendingDismissal && pendingDismissal.findingId === activeFinding?.id

  return (
    <div className="animate-fade-in-up" style={{ display: 'grid', gridTemplateColumns: '380px 1fr', gap: 20, alignItems: 'stretch' }}>
      {/* Left Panel: Filters & Issues List */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="glass-card" style={{ padding: 12, background: 'var(--bg-card)' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Filter size={12} color="var(--text-muted)" />
              <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Filter Issues</span>
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
              <select
                value={statusFilter}
                onChange={e => setStatusFilter(e.target.value)}
                className="input"
                style={{ padding: '4px 8px', fontSize: '0.7rem', height: 28 }}
              >
                <option value="ALL">All Statuses</option>
                {FINDING_STATUS_OPTIONS.map(o => (
                  <option key={o.value} value={o.value}>{o.label}</option>
                ))}
                <option value="WAIVED">Waived</option>
              </select>

              <select
                value={severityFilter}
                onChange={e => setSeverityFilter(e.target.value)}
                className="input"
                style={{ padding: '4px 8px', fontSize: '0.7rem', height: 28 }}
              >
                <option value="ALL">All Severities</option>
                {SEVERITY_ORDER.map(sev => (
                  <option key={sev} value={sev}>{sev}</option>
                ))}
              </select>
            </div>
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: '680px', overflowY: 'auto', paddingRight: 4 }}>
          {filteredFindings.length === 0 ? (
            <div className="glass-card empty-state" style={{ padding: 24, textAlign: 'center' }}>
              <CheckCircle size={20} color="var(--text-muted)" />
              <div style={{ fontSize: '0.8rem', fontWeight: 600, marginTop: 4 }}>No issues match filters</div>
            </div>
          ) : (
            filteredFindings.map((f) => {
              const isActive = activeFindingId === f.id
              return (
                <div
                  key={f.id}
                  onClick={() => {
                    setActiveFindingId(f.id)
                    setActiveStep(null)
                  }}
                  className="glass-card"
                  style={{
                    padding: '10px 14px',
                    cursor: 'pointer',
                    background: isActive ? 'var(--accent-brand-light)' : 'var(--bg-card)',
                    borderLeft: `4px solid ${sevColors[f.severity] || '#64748b'}`,
                    borderColor: isActive ? 'var(--accent-brand)' : (sevColors[f.severity] || '#64748b'),
                    boxShadow: isActive ? 'var(--shadow-md)' : 'var(--shadow-sm)',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
                    <span style={{
                      fontSize: '0.55rem',
                      fontWeight: 700,
                      padding: '1px 5px',
                      borderRadius: 3,
                      background: `${sevColors[f.severity]}15`,
                      color: sevColors[f.severity],
                    }}>
                      {f.severity}
                    </span>
                    <span className={`badge ${CATEGORY_BADGES[f.category]}`} style={{ fontSize: '0.55rem', padding: '0 4px' }}>
                      {f.category}
                    </span>
                    {f.rule_id && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation()
                          onShowRuleDetails(f.rule_id)
                        }}
                        className="btn btn-ghost btn-sm"
                        style={{
                          fontSize: '0.65rem',
                          fontFamily: 'var(--font-mono)',
                          padding: '2px 6px',
                          borderColor: 'rgba(59, 130, 246, 0.15)',
                          color: '#3b82f6',
                          background: 'rgba(59, 130, 246, 0.05)',
                          height: 'auto',
                          marginLeft: 'auto',
                        }}
                      >
                        {f.rule_id}
                      </button>
                    )}
                    <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', marginLeft: f.rule_id ? 0 : 'auto', fontFamily: 'monospace' }}>
                      {f.file_path.split('/').pop()}:{f.line_number}{f.end_line_number && f.end_line_number > f.line_number ? `-${f.end_line_number}` : ''}
                    </span>
                  </div>
                  {f.specialist_agent && (
                    <div style={{ fontSize: '0.62rem', color: '#7c3aed', fontWeight: 600, marginBottom: 3 }}>
                      Agent: {f.specialist_agent}
                    </div>
                  )}
                  <h4 style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-primary)', lineBreak: 'anywhere' }}>
                    {f.title}
                  </h4>
                </div>
              )
            })
          )}
        </div>
      </div>

      {/* Right Panel: Focused Active Issue Inspector (CodeRabbit Flow) */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        {activeFinding ? (
          <div className="glass-card animate-fade-in-up" style={{ padding: 24, background: 'var(--bg-card)', display: 'flex', flexDirection: 'column', gap: 16 }}>

            {/* 1. Issue Header + Assignee */}
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', gap: 16, borderBottom: '1px solid var(--border-color)', paddingBottom: 14 }}>
              <div style={{ flex: 1, minWidth: 260 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 6 }}>
                  <span className={`badge ${CATEGORY_BADGES[activeFinding.category]}`}>{activeFinding.category}</span>
                  <span style={{
                    fontSize: '0.65rem',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: 4,
                    background: `${sevColors[activeFinding.severity]}15`,
                    color: sevColors[activeFinding.severity],
                    border: `1.5px solid ${sevColors[activeFinding.severity]}30`,
                  }}>
                    {activeFinding.severity}
                  </span>
                  {activeFinding.specialist_agent && (
                    <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '2px 8px', borderRadius: 10, background: 'rgba(139,92,246,0.1)', color: '#7c3aed' }}>
                      {activeFinding.specialist_agent}
                    </span>
                  )}
                </div>
                <h2 style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
                  {activeFinding.title}
                </h2>
                <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginTop: 4 }}>
                  {activeFinding.file_path}:{activeFinding.line_number}{activeFinding.end_line_number && activeFinding.end_line_number > activeFinding.line_number ? `–${activeFinding.end_line_number}` : ''}
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <UserPlus size={13} color="var(--text-muted)" />
                <select
                  value={activeFinding.assignee?.username || ''}
                  onChange={e => onAssignIssue(activeFinding.id, e.target.value)}
                  className="input"
                  style={{ padding: '4px 8px', fontSize: '0.75rem', width: 'auto', height: 30 }}
                  aria-label="Assign issue"
                >
                  <option value="">Unassigned</option>
                  {users.map(u => (
                    <option key={u.id} value={u.username}>{u.username}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Unified Inline Triage Action Bar */}
            <div style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
              padding: '10px 12px',
              background: 'var(--bg-secondary)',
              borderRadius: 8,
              border: '1px solid var(--border-color)',
            }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
                <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  Triage Status
                </span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                  {FINDING_STATUS_OPTIONS.map(opt => {
                    const isSelected = activeStatus === opt.value
                    const isBusy = updatingStatusId === activeFinding.id
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        disabled={isBusy}
                        onClick={() => {
                          if (opt.feedbackType) {
                            setPendingDismissal({
                              findingId: activeFinding.id,
                              status: opt.value,
                              label: opt.label,
                              feedbackType: opt.feedbackType,
                              reason: '',
                            })
                          } else {
                            setPendingDismissal(null)
                            onUpdateFindingStatus(activeFinding.id, opt.value)
                          }
                        }}
                        className="triage-pill"
                        style={{
                          background: isSelected ? opt.color : '#ffffff',
                          color: isSelected ? '#ffffff' : 'var(--text-secondary)',
                          borderColor: isSelected ? opt.color : 'var(--border-color)',
                        }}
                      >
                        {opt.label}
                      </button>
                    )
                  })}
                  {activeStatus === 'WAIVED' && (
                    <span className="triage-pill" style={{ background: '#7c3aed', color: '#ffffff', borderColor: '#7c3aed' }}>
                      Waived
                    </span>
                  )}
                </div>
              </div>

              {isPendingDismissalForActive && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    onLogFeedback(
                      activeFinding.id,
                      pendingDismissal.feedbackType,
                      pendingDismissal.reason.trim()
                    )
                  }}
                  style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', paddingTop: 6, borderTop: '1px solid var(--border-color)' }}
                >
                  <input
                    type="text"
                    className="input"
                    placeholder={`Optional reason for marking ${pendingDismissal.label}...`}
                    value={pendingDismissal.reason}
                    onChange={(e) => setPendingDismissal(prev => prev ? { ...prev, reason: e.target.value } : null)}
                    style={{ flex: 1, minWidth: 200, padding: '5px 10px', fontSize: '0.75rem' }}
                    autoFocus
                  />
                  <button
                    type="submit"
                    className="btn btn-primary btn-sm"
                    disabled={updatingStatusId === activeFinding.id}
                  >
                    {updatingStatusId === activeFinding.id ? 'Saving...' : `Confirm ${pendingDismissal.label}`}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => setPendingDismissal(null)}
                    aria-label="Cancel dismissal"
                  >
                    <X size={13} /> Cancel
                  </button>
                </form>
              )}

              {activeFinding.resolution_comment && (
                <div style={{ fontSize: '0.72rem', color: 'var(--text-secondary)', paddingTop: 4, borderTop: '1px dashed var(--border-color)' }}>
                  <strong>Resolution note:</strong> {activeFinding.resolution_comment}
                </div>
              )}
            </div>

            {/* 2. Why it matters (Description) */}
            <div style={{ fontSize: '0.85rem', color: 'var(--text-secondary)', lineHeight: 1.55, background: 'var(--bg-secondary)', padding: 14, borderRadius: 8 }}>
              <div style={{ fontSize: '0.75rem', fontWeight: 700, marginBottom: 6, color: 'var(--text-primary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                Why it matters
              </div>
              <FormattedMarkdown content={activeFinding.description} />
            </div>

            {/* 3. Suggested Fix (with Copy Fix & Commit Fix) */}
            {activeFinding.suggestion && (() => {
              const fallbackSnippet = activeFinding.code_snippet || extractSnippetFromPatch(activeFileDiff?.patch, activeFinding.line_number, activeFinding.end_line_number)
              const canCommit = Boolean(fallbackSnippet)
              return (
                <div style={{ border: '1px solid #bbf7d0', borderRadius: 8, padding: 14, background: '#f0fdf4' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8, gap: 8 }}>
                    <h4 style={{ fontSize: '0.78rem', fontWeight: 700, color: '#065f46', margin: 0 }}>
                      Suggested Fix
                    </h4>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => onCopyFix(activeFinding.suggestion, activeFinding.id)}
                        className="btn btn-secondary btn-sm"
                        style={{ fontSize: '0.68rem', padding: '3px 10px', color: copiedSuggestionId === activeFinding.id ? '#10b981' : 'var(--text-secondary)' }}
                      >
                        {copiedSuggestionId === activeFinding.id ? <Check size={11} /> : <Copy size={11} />}
                        {copiedSuggestionId === activeFinding.id ? 'Copied!' : 'Copy Fix'}
                      </button>
                      {canCommit && (
                        <button
                          type="button"
                          className="btn btn-success btn-sm"
                          onClick={() => onCommitFix(activeFinding, activeFileDiff?.patch)}
                          disabled={committingFindingId === activeFinding.id || isMerged}
                          title={isMerged ? 'Cannot commit fixes to a merged PR' : ''}
                          style={{ fontSize: '0.68rem', padding: '3px 10px', ...(isMerged ? { opacity: 0.5, cursor: 'not-allowed' } : {}) }}
                        >
                          {committingFindingId === activeFinding.id ? 'Committing...' : isMerged ? 'PR Merged' : 'Commit Fix'}
                        </button>
                      )}
                    </div>
                  </div>
                  <pre style={{
                    margin: 0,
                    background: '#ffffff',
                    border: '1px solid #dcfce7',
                    padding: 10,
                    borderRadius: 6,
                    fontFamily: 'var(--font-mono)',
                    fontSize: '0.72rem',
                    color: 'var(--text-primary)',
                    overflowX: 'auto',
                    whiteSpace: 'pre-wrap',
                  }}>
                    {stripCodeFences(activeFinding.suggestion)}
                  </pre>
                </div>
              )
            })()}

            {/* 4. Code Context */}
            {activeFileDiff ? (
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
                  <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: 4 }}>
                    <Code size={13} color="var(--text-muted)" />
                    Code Context (Line {activeFinding.line_number})
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('diff')
                      setExpandedFiles(prev => {
                        const next = new Set(prev)
                        next.add(activeFinding.file_path)
                        return next
                      })
                      setTimeout(() => {
                        const el = document.getElementById(`diff-card-${activeFinding.file_path.replace(/[^a-zA-Z0-9]/g, '-')}`)
                        el?.scrollIntoView({ behavior: 'smooth' })
                      }, 100)
                    }}
                    className="btn btn-ghost btn-sm"
                    style={{ height: 'auto', padding: '3px 8px', fontSize: '0.65rem' }}
                  >
                    <Maximize2 size={10} /> View Full Diff
                  </button>
                </div>
                <DiffViewer
                  patch={activeFileDiff.patch}
                  filename={activeFinding.file_path}
                  activeLine={activeFinding.line_number}
                  inlineOnly={true}
                />
              </div>
            ) : (
              <div style={{ padding: 12, border: '1px solid var(--border-color)', borderRadius: 6, fontSize: '0.75rem', color: 'var(--text-muted)', textAlign: 'center' }}>
                No code patch context available for this file.
              </div>
            )}

            {/* Optional Propagation Path */}
            {activeFinding.code_flow_steps && activeFinding.code_flow_steps.length > 0 && (
              <div style={{ border: '1px solid var(--border-color)', borderRadius: 8, padding: 14, background: 'var(--bg-secondary)' }}>
                <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 4 }}>
                  <TrendingUp size={13} />
                  Propagation Path ({activeFinding.code_flow_steps.length} Steps)
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {activeFinding.code_flow_steps.map((step, sIdx) => (
                    <div
                      key={sIdx}
                      onClick={() => onSelectStep(activeFinding.id, sIdx, step)}
                      style={{
                        padding: '8px 12px',
                        background: '#ffffff',
                        border: '1px solid var(--border-color)',
                        borderRadius: 6,
                        fontSize: '0.75rem',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: 10,
                      }}
                    >
                      <span style={{
                        width: 18,
                        height: 18,
                        borderRadius: '50%',
                        background: 'var(--bg-secondary)',
                        color: 'var(--text-secondary)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        fontWeight: 700,
                        fontSize: '0.625rem',
                      }}>
                        {sIdx + 1}
                      </span>
                      <div style={{ flex: 1 }}>
                        <span style={{ fontWeight: 700, color: '#3b82f6' }}>{step.file_path}:{step.line_number}</span>
                        <span style={{ marginLeft: 8, color: 'var(--text-secondary)' }}>{step.description}</span>
                      </div>
                      <ChevronRight size={12} color="var(--text-muted)" />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* 5. Rule Reference */}
            {activeFinding.rule_id && (
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: 10,
                padding: '10px 14px',
                borderRadius: 8,
                border: '1px solid rgba(59, 130, 246, 0.2)',
                background: 'rgba(59, 130, 246, 0.04)',
              }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <BookOpen size={14} color="#2563eb" />
                  <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-primary)' }}>Rule Reference:</span>
                  <span style={{ fontSize: '0.75rem', fontFamily: 'var(--font-mono)', color: '#2563eb', fontWeight: 600 }}>
                    {activeFinding.rule_id}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => onShowRuleDetails(activeFinding.rule_id)}
                  className="btn btn-secondary btn-sm"
                  style={{ fontSize: '0.7rem', padding: '3px 10px' }}
                >
                  View Guidelines & Exclusions
                </button>
              </div>
            )}

            {/* 6. Comments & Discussion */}
            <div style={{ borderTop: '1px solid var(--border-color)', paddingTop: 16 }}>
              <h3 style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: 10, display: 'flex', alignItems: 'center', gap: 4 }}>
                <MessageCircle size={14} color="var(--text-muted)" />
                Discussion Feed ({activeFinding.comments?.length || 0})
              </h3>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, marginBottom: 12 }}>
                {activeFinding.comments?.map(c => (
                  <div key={c.id} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                    <img src={c.avatar_url} alt={c.username} style={{ width: 22, height: 22, borderRadius: '50%', border: '1.5px solid var(--border-color)' }} />
                    <div style={{ flex: 1, background: 'var(--bg-secondary)', padding: '8px 12px', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.6875rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: 2 }}>
                        <span>{c.username}</span>
                        <span style={{ color: 'var(--text-muted)', fontWeight: 400 }}>{new Date(c.created_at).toLocaleDateString()}</span>
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{c.text}</div>
                    </div>
                  </div>
                ))}
              </div>
              {isMerged ? (
                <div style={{ padding: '10px 14px', background: 'var(--bg-secondary)', borderRadius: 6, border: '1px solid var(--border-color)', fontSize: '0.75rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: 6 }}>
                  Discussion is locked — this PR has been merged.
                </div>
              ) : (
                <div style={{ display: 'flex', gap: 8 }}>
                  <input
                    type="text"
                    placeholder="Add a comment to this discussion..."
                    value={commentInputs[activeFinding.id] || ''}
                    onChange={e => setCommentInputs(prev => ({ ...prev, [activeFinding.id]: e.target.value }))}
                    className="input"
                    style={{ padding: '6px 12px', fontSize: '0.75rem' }}
                    onKeyDown={e => { if (e.key === 'Enter') onAddComment(activeFinding.id) }}
                  />
                  <button
                    onClick={() => onAddComment(activeFinding.id)}
                    className="btn btn-primary btn-sm"
                    style={{ padding: '6px 16px' }}
                  >
                    Send
                  </button>
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="glass-card empty-state" style={{ padding: 48, textAlign: 'center' }}>
            <ShieldCheck size={36} color="var(--text-muted)" />
            <h3 className="empty-state-title" style={{ marginTop: 12 }}>No Active Issue</h3>
            <p className="empty-state-text">Select an issue from the left list to review detailed diagnostics and code context.</p>
          </div>
        )}
      </div>
    </div>
  )
}
