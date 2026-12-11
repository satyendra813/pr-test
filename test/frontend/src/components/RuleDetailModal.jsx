import { useState, useEffect, useCallback } from 'react'
import { useAuth } from '../App'
import FormattedMarkdown from './FormattedMarkdown'
import { X, CheckCircle, AlertTriangle, XCircle, Loader2 } from 'lucide-react'

const CATEGORY_BADGES = {
  BUG: 'badge-bug',
  SECURITY: 'badge-security',
  PERFORMANCE: 'badge-performance',
  STYLE: 'badge-style',
  BEST_PRACTICE: 'badge-info',
  DOCUMENTATION: 'badge-info',
  INFO: 'badge-info',
}

const SEVERITY_COLORS = {
  CRITICAL: '#dc2626',
  HIGH: '#f97316',
  MEDIUM: '#f59e0b',
  LOW: '#22c55e',
  INFO: '#3b82f6',
}

function renderAnalyticsValue(value, suffix = '') {
  return value !== undefined && value !== null ? `${value}${suffix}` : '—'
}

export default function RuleDetailModal({ rule, repoId, onClose, onToggleEnabled, onAddExclusion, onRemoveExclusion }) {
  const { token, API_URL } = useAuth()
  const [newPathPattern, setNewPathPattern] = useState('')
  const [newReason, setNewReason] = useState('')
  const [isSavingExclusion, setIsSavingExclusion] = useState(false)
  const [removingExclusionId, setRemovingExclusionId] = useState(null)
  const [isTogglingEnabled, setIsTogglingEnabled] = useState(false)
  const [telemetry, setTelemetry] = useState(null)
  const [isLoadingTelemetry, setIsLoadingTelemetry] = useState(false)

  const fetchTelemetry = useCallback(async () => {
    if (!repoId || !rule?.rule_id) {
      setTelemetry(null)
      return
    }
    setIsLoadingTelemetry(true)
    try {
      const headers = {}
      if (token) {
        headers['Authorization'] = `Bearer ${token}`
      }
      const res = await fetch(`${API_URL}/api/dashboard/repos/${repoId}/rules/${rule.rule_id}/telemetry`, {
        headers
      })
      if (res.ok) {
        const data = await res.json()
        setTelemetry(data)
      }
    } catch (err) {
      console.error("Failed to fetch rule telemetry:", err)
    } finally {
      setIsLoadingTelemetry(false)
    }
  }, [API_URL, token, repoId, rule?.rule_id])

  useEffect(() => {
    fetchTelemetry()
  }, [fetchTelemetry])

  if (!rule) return null

  const canManage = Boolean(repoId && onToggleEnabled && onAddExclusion && onRemoveExclusion)
  const enabled = rule.enabled !== false

  const handleAdd = async () => {
    if (!newPathPattern.trim() || !onAddExclusion) return
    setIsSavingExclusion(true)
    const success = await onAddExclusion(rule.rule_id, newPathPattern.trim(), newReason.trim())
    if (success) {
      setNewPathPattern('')
      setNewReason('')
      await fetchTelemetry()
    }
    setIsSavingExclusion(false)
  }

  const handleRemove = async (id) => {
    if (!onRemoveExclusion) return
    setRemovingExclusionId(id)
    const success = await onRemoveExclusion(rule.rule_id, id)
    if (success !== false) {
      await fetchTelemetry()
    }
    setRemovingExclusionId(null)
  }

  const handleToggle = async () => {
    if (!onToggleEnabled) return
    setIsTogglingEnabled(true)
    await onToggleEnabled(rule.rule_id, enabled)
    await fetchTelemetry()
    setIsTogglingEnabled(false)
  }

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.15)',
        backdropFilter: 'blur(4px)',
        zIndex: 300,
        display: 'flex',
        justifyContent: 'flex-end',
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="glass-card animate-fade-in-up"
        style={{
          width: '100%',
          maxWidth: 560,
          height: '100vh',
          overflowY: 'auto',
          background: 'var(--bg-card)',
          padding: '28px 26px',
          boxShadow: 'var(--shadow-lg)',
          borderLeft: '1px solid var(--border-color)',
          display: 'flex',
          flexDirection: 'column',
          gap: 24,
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, alignItems: 'flex-start' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 10 }}>
              <span className={`badge ${CATEGORY_BADGES[rule.category] || 'badge-info'}`}>{rule.category}</span>
              <span style={{ fontWeight: 700, color: SEVERITY_COLORS[rule.severity] || 'var(--text-muted)', fontSize: '0.8rem' }}>
                {rule.severity || 'INFO'}
              </span>
            </div>
            <h2 style={{ margin: 0, fontSize: '1.5rem', fontWeight: 800, color: 'var(--text-primary)' }}>{rule.title}</h2>
            <div style={{ marginTop: 8, fontFamily: 'var(--font-mono)', color: 'var(--text-muted-light)', fontSize: '0.8rem' }}>
              {rule.rule_id}
            </div>
          </div>

          <button
            onClick={onClose}
            className="btn btn-secondary btn-icon"
            aria-label="Close rule drawer"
          >
            <X size={18} />
          </button>
        </div>

        <div style={{ display: 'grid', gap: 20, gridTemplateColumns: '1fr', alignItems: 'start' }}>
          <section>
            <h3 style={{ margin: '0 0 10px', fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)' }}>Rule Intent</h3>
            <FormattedMarkdown content={rule.description || 'No rule intent is available.'} />
          </section>

          <section>
            <h3 style={{ margin: '0 0 10px', fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)' }}>Remediation Library</h3>
            <div style={{ display: 'grid', gap: 16, gridTemplateColumns: '1fr 1fr' }}>
              <div style={{ background: 'var(--accent-red-light)', border: '1px solid rgba(239, 68, 68, 0.15)', borderRadius: 'var(--radius-md)', padding: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                  <XCircle size={16} color="var(--accent-red)" />
                  <span style={{ fontWeight: 700, color: 'var(--accent-red)' }}>Non-compliant Example</span>
                </div>
                <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: 'var(--accent-red)', overflowX: 'auto' }}>
                  {rule.non_compliant || 'No non-compliant example provided.'}
                </pre>
              </div>
              <div style={{ background: 'var(--status-approved-light)', border: '1px solid rgba(16, 185, 129, 0.15)', borderRadius: 'var(--radius-md)', padding: 16 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
                  <CheckCircle size={16} color="var(--status-approved)" />
                  <span style={{ fontWeight: 700, color: 'var(--status-approved)' }}>Compliant Example</span>
                </div>
                <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: 'var(--status-approved)', overflowX: 'auto' }}>
                  {rule.compliant || 'No compliant example provided.'}
                </pre>
              </div>
            </div>
          </section>

          <section style={{ background: 'var(--bg-primary)', border: '1px solid var(--border-color)', borderRadius: 'var(--radius-md)', padding: 18 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, marginBottom: 14 }}>
              <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, color: 'var(--text-primary)' }}>Analytics</h3>
              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                {isLoadingTelemetry ? (
                  <>
                    <Loader2 size={12} className="animate-spin" />
                    Loading telemetry...
                  </>
                ) : (
                  'Organization insights'
                )}
              </span>
            </div>
            <div style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: '0.88rem' }}>
                <span>Total Detections</span>
                <strong>{isLoadingTelemetry && !telemetry ? 'Loading…' : renderAnalyticsValue(telemetry ? telemetry.total_detections : rule.detection_count)}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: '0.88rem' }}>
                <span>Fix Acceptance Rate</span>
                <strong>{isLoadingTelemetry && !telemetry ? 'Loading…' : renderAnalyticsValue(telemetry ? telemetry.fix_acceptance_rate : rule.fix_acceptance_rate, '%')}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: '0.88rem' }}>
                <span>Rule Enabled</span>
                <strong>{enabled ? 'Yes' : 'No'}</strong>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: '0.88rem' }}>
                <span>Historical Exclusions</span>
                <strong>{isLoadingTelemetry && !telemetry ? 'Loading…' : renderAnalyticsValue(telemetry ? (telemetry?.exclusions_log?.length ?? 0) : (rule.exclusions ? rule.exclusions.length : 0))}</strong>
              </div>
              <div style={{ display: 'grid', gap: 8, fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                <div><strong>Scope:</strong> {rule.repo_id ? `Repo-specific (${rule.repo_id})` : 'Global'}</div>
                <div><strong>Source:</strong> {rule.source || 'N/A'}</div>
              </div>

              <div style={{ display: 'grid', gap: 10, padding: 14, borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)', background: 'var(--bg-primary)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
                  <div>
                    <div style={{ fontSize: '0.95rem', fontWeight: 700 }}>Rule Governance</div>
                    <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginTop: 2 }}>
                      Manage rule scope and exclusions for this repository.
                    </div>
                  </div>
                  <button
                    onClick={handleToggle}
                    disabled={!canManage || isTogglingEnabled}
                    className={`btn ${enabled ? 'btn-danger' : 'btn-success'}`}
                    style={{
                      padding: '8px 16px',
                      borderRadius: 'var(--radius-sm)',
                      cursor: canManage ? 'pointer' : 'not-allowed',
                      fontWeight: 700,
                    }}
                  >
                    {isTogglingEnabled ? 'Saving…' : enabled ? 'Disable Rule' : 'Enable Rule'}
                  </button>
                </div>

                {!canManage && (
                  <div style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                    Repository context is unavailable in this view. Use the Rules Manager to configure this rule.
                  </div>
                )}
              </div>

              {((telemetry && telemetry.exclusions_log && telemetry.exclusions_log.length > 0) || (rule.exclusions && rule.exclusions.length > 0)) && (
                <div style={{ marginTop: 12, padding: 12, background: 'var(--bg-secondary)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)' }}>
                  <strong style={{ display: 'block', marginBottom: 8, fontSize: '0.88rem', color: 'var(--text-primary)' }}>Excluded Paths</strong>
                  <div style={{ display: 'grid', gap: 10 }}>
                    {(telemetry?.exclusions_log || rule.exclusions || []).map((exclusion) => (
                      <div key={exclusion.id || exclusion.path_pattern} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10, padding: 10, background: 'var(--bg-primary)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)' }}>
                        <div>
                          <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.78rem', color: 'var(--text-primary)' }}>
                            {exclusion.path_pattern}
                          </div>
                          {exclusion.reason && (
                            <span style={{ fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                              {exclusion.reason}
                            </span>
                          )}
                        </div>
                        <button
                          onClick={() => handleRemove(exclusion.id)}
                          disabled={!canManage || removingExclusionId === exclusion.id}
                          style={{
                            border: 'none',
                            background: 'none',
                            color: 'var(--accent-red)',
                            cursor: canManage ? 'pointer' : 'not-allowed',
                            fontWeight: 700,
                            fontSize: '0.78rem'
                          }}
                        >
                          {removingExclusionId === exclusion.id ? 'Removing…' : 'Remove'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ marginTop: 12, padding: 12, background: 'var(--bg-card)', borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 10 }}>
                  <strong style={{ fontSize: '0.88rem', color: 'var(--text-primary)' }}>Add Exclusion</strong>
                  {!canManage && (
                    <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>Repository context required</span>
                  )}
                </div>
                <div style={{ display: 'grid', gap: 10 }}>
                  <input
                    type="text"
                    value={newPathPattern}
                    onChange={(e) => setNewPathPattern(e.target.value)}
                    placeholder="Path pattern, e.g. src/**/*.spec.ts"
                    className="input"
                    style={{ fontSize: '0.82rem' }}
                    disabled={!canManage}
                  />
                  <input
                    type="text"
                    value={newReason}
                    onChange={(e) => setNewReason(e.target.value)}
                    placeholder="Reason (optional)"
                    className="input"
                    style={{ fontSize: '0.82rem' }}
                    disabled={!canManage}
                  />
                  <button
                    type="button"
                    onClick={handleAdd}
                    disabled={!canManage || isSavingExclusion || !newPathPattern.trim()}
                    className="btn btn-primary"
                    style={{
                      padding: '8px 16px',
                      borderRadius: 'var(--radius-sm)',
                      cursor: canManage ? 'pointer' : 'not-allowed',
                    }}
                  >
                    {isSavingExclusion ? 'Saving…' : 'Add Exclusion'}
                  </button>
                </div>
              </div>
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}
