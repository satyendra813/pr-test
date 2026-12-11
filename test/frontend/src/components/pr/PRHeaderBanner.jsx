import React from 'react'
import {
  Bug, ShieldAlert, Flame, Lock, DollarSign, Bot, FileCode, RefreshCw,
  CheckCircle, AlertTriangle, Clock, Eye, GitMerge,
} from 'lucide-react'
import { RatingBadge, formatUsd, formatTokens } from './prShared'

const STATUS_CONFIG = {
  APPROVED: { badge: 'badge-approved', label: 'Approved', icon: CheckCircle },
  CHANGES_REQUESTED: { badge: 'badge-changes', label: 'Changes Requested', icon: AlertTriangle },
  PENDING: { badge: 'badge-pending', label: 'Pending', icon: Clock },
  REVIEWING: { badge: 'badge-reviewing', label: 'Reviewing', icon: Eye },
  MERGED: { badge: 'badge-merged', label: 'Merged', icon: GitMerge },
}

function MetricTile({ count, label, sublabel, grade, icon: Icon }) {
  return (
    <div style={{
      background: 'var(--bg-card)',
      borderRadius: 'var(--radius-md)',
      padding: '14px 16px',
      border: '1px solid var(--border-color)',
      flex: 1,
      minWidth: 140,
      boxShadow: 'var(--shadow-sm)',
    }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
        <span style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1 }}>
          {count}
        </span>
        {grade && <RatingBadge grade={grade} />}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
        {Icon && <Icon size={12} color="var(--text-muted)" />}
        <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-secondary)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          {label}
        </span>
      </div>
      {sublabel && (
        <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', marginTop: 2 }}>{sublabel}</div>
      )}
    </div>
  )
}

export default function PRHeaderBanner({
  pr,
  latestRun,
  gateStatus,
  gatePassed,
  gatePending,
  gateConditions,
  analyzing,
  isMerged,
  onReanalyze,
  categoryCounts,
  hotspotsToReview,
  specialistAgents,
  getSpecialistCardData,
  specialistFilter,
  setSpecialistFilter,
  setActiveTab,
}) {
  const statusCfg = STATUS_CONFIG[pr.status] || STATUS_CONFIG.PENDING
  const StatusIcon = statusCfg.icon

  return (
    <div className="glass-card animate-fade-in-up" style={{
      padding: 0,
      borderRadius: 'var(--radius-lg)',
      marginBottom: 20,
      border: '1px solid var(--border-color)',
      overflow: 'hidden',
      background: 'var(--bg-card)',
      boxShadow: 'var(--shadow-sm)',
    }}>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'stretch' }}>
        {/* Quality Gate Status Circle Panel */}
        <div style={{
          flex: '0 0 260px',
          padding: '24px',
          textAlign: 'center',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'center',
          alignItems: 'center',
          borderRight: '1px solid var(--border-color)',
          background: gatePassed
            ? 'linear-gradient(135deg, var(--status-approved-light), rgba(16,185,129,0.01))'
            : gatePending
            ? 'linear-gradient(135deg, var(--status-pending-light), rgba(234,179,8,0.01))'
            : 'linear-gradient(135deg, var(--accent-red-light), rgba(239,68,68,0.01))',
        }}>
          <span style={{ fontSize: '0.65rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
            Quality Gate
          </span>
          <div style={{
            width: 72,
            height: 72,
            borderRadius: '50%',
            background: gatePassed ? 'var(--status-approved-light)' : gatePending ? 'var(--status-pending-light)' : 'var(--accent-red-light)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            border: `3px solid ${gatePassed ? 'rgba(16,185,129,0.3)' : gatePending ? 'rgba(234,179,8,0.3)' : 'rgba(239,68,68,0.3)'}`,
            marginBottom: 8,
          }}>
            <span style={{ fontSize: '1.05rem', fontWeight: 900, color: gatePassed ? 'var(--status-approved)' : gatePending ? '#d97706' : 'var(--accent-red)' }}>
              {gateStatus}
            </span>
          </div>

          {gateConditions.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 4, marginBottom: 8 }}>
              {gateConditions.map((cond, cIdx) => {
                const condLabel = typeof cond === 'string'
                  ? cond
                  : `${cond.metric_name || cond.metric || cond.condition || 'Check'}: ${(cond.description || cond.status || cond.actual_value) ?? cond.actual ?? cond.message ?? ''}`
                const condOk = typeof cond === 'object' && (cond.status === 'OK' || cond.status === 'PASSED' || cond.passed === true)
                return (
                  <span
                    key={cIdx}
                    style={{
                      fontSize: '0.62rem',
                      fontWeight: 700,
                      padding: '2px 7px',
                      borderRadius: 10,
                      background: condOk ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.12)',
                      color: condOk ? '#047857' : '#b91c1c',
                      border: `1px solid ${condOk ? 'rgba(16,185,129,0.25)' : 'rgba(239,68,68,0.25)'}`,
                    }}
                  >
                    {condLabel}
                  </span>
                )
              })}
            </div>
          )}

          <button
            className="btn btn-secondary btn-sm"
            onClick={onReanalyze}
            disabled={analyzing || pr.status === 'REVIEWING' || isMerged}
            title={isMerged ? 'Cannot re-analyze a merged PR' : ''}
            style={{ fontSize: '0.7rem', padding: '3px 8px', marginTop: 4, ...(isMerged ? { opacity: 0.5, cursor: 'not-allowed' } : {}) }}
          >
            <RefreshCw size={10} className={analyzing || pr.status === 'REVIEWING' ? 'animate-spin' : ''} />
            Re-analyze
          </button>
        </div>

        {/* PR Meta & High Level Specs */}
        <div style={{ flex: 1, padding: '24px 28px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div>
            <h1 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: 6, display: 'flex', alignItems: 'center', gap: 8, marginTop: 0 }}>
              {pr.title}
              <span style={{ color: 'var(--text-muted-light)', fontWeight: 400 }}>#{pr.pr_number}</span>
            </h1>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
              <span className={`badge ${statusCfg.badge}`} style={{ fontSize: '0.65rem' }}>
                <StatusIcon size={11} /> {statusCfg.label}
              </span>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', display: 'flex', alignItems: 'center', gap: 4 }}>
                <FileCode size={13} color="var(--text-muted)" /> {pr.repo_name}
              </span>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>
                {pr.source_branch} → {pr.target_branch}
              </span>
              {latestRun?.executed_model && (
                <span style={{
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  padding: '2px 8px',
                  borderRadius: 10,
                  background: 'rgba(59, 130, 246, 0.08)',
                  color: '#2563eb',
                  border: '1px solid rgba(59, 130, 246, 0.2)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}>
                  <Bot size={11} /> {latestRun.executed_model}
                </span>
              )}
              {(pr.total_cost_usd != null || latestRun?.estimated_cost_usd != null) && (
                <span
                  title={`Latest run: ${formatUsd(latestRun?.estimated_cost_usd)} (${formatTokens(latestRun?.total_tokens)} tok) | Cumulative PR spend across ${pr.run_count || 1} run(s): ${formatUsd(pr.total_cost_usd)} (${formatTokens(pr.total_tokens)} tok${latestRun?.cost_is_estimated ? ', estimated' : ''})`}
                  style={{
                    fontSize: '0.68rem',
                    fontWeight: 700,
                    padding: '2px 8px',
                    borderRadius: 10,
                    background: 'rgba(14, 165, 233, 0.1)',
                    color: '#0284c7',
                    border: '1px solid rgba(14, 165, 233, 0.25)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    fontFamily: 'var(--font-mono)',
                  }}
                >
                  <DollarSign size={11} />
                  {formatUsd(pr.total_cost_usd ?? latestRun?.estimated_cost_usd)} total
                  {pr.run_count > 1 ? ` (${pr.run_count} runs)` : ''}
                  {(pr.total_tokens || latestRun?.total_tokens) ? ` · ${formatTokens(pr.total_tokens || latestRun?.total_tokens)} tok` : ''}
                </span>
              )}
            </div>
          </div>

          {latestRun && (
            <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginTop: 10 }}>
              <MetricTile count={categoryCounts['BUG'] || 0} label="Bugs" sublabel="Reliability" grade={latestRun.reliability_rating} icon={Bug} />
              <MetricTile count={categoryCounts['SECURITY'] || 0} label="Security" sublabel="Vulnerabilities" grade={latestRun.security_rating} icon={ShieldAlert} />
              <MetricTile count={(categoryCounts['STYLE'] || 0) + (categoryCounts['BEST_PRACTICE'] || 0) + (categoryCounts['PERFORMANCE'] || 0)} label="Code Smells" sublabel="Maintainability" grade={latestRun.maintainability_rating} icon={Flame} />
              <MetricTile count={hotspotsToReview} label="Hotspots" sublabel="Security review" grade={hotspotsToReview > 0 ? 'D' : 'A'} icon={Lock} />
              <MetricTile
                count={formatUsd(latestRun.estimated_cost_usd)}
                label="AI Review Cost"
                sublabel={`${formatTokens(latestRun.total_tokens)} tok${latestRun.cost_is_estimated ? ' (est.)' : ''}${pr.run_count > 1 ? ` · All: ${formatUsd(pr.total_cost_usd)}` : ''}`}
                icon={DollarSign}
              />
            </div>
          )}

          {/* Multi-Agent Specialist Breakdown Bar */}
          {latestRun && (
            <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border-color)' }}>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 8 }}>
                <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.05em', display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <Bot size={12} /> Multi-Agent Specialist Breakdown
                </span>
                {specialistFilter && (
                  <button
                    type="button"
                    onClick={() => setSpecialistFilter(null)}
                    className="btn btn-ghost btn-sm"
                    style={{ fontSize: '0.68rem', padding: '1px 8px' }}
                  >
                    Clear filter
                  </button>
                )}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
                {specialistAgents.map(spec => {
                  const info = getSpecialistCardData(spec)
                  const isSelected = specialistFilter === spec.key
                  return (
                    <button
                      key={spec.key}
                      type="button"
                      onClick={() => {
                        setSpecialistFilter(prev => (prev === spec.key ? null : spec.key))
                        setActiveTab('issues')
                      }}
                      style={{
                        textAlign: 'left',
                        padding: '8px 10px',
                        borderRadius: 6,
                        border: `1.5px solid ${isSelected ? spec.color : 'var(--border-color)'}`,
                        background: isSelected ? `${spec.color}10` : 'var(--bg-primary)',
                        cursor: 'pointer',
                        transition: 'all 0.15s ease',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                        <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-primary)' }}>{spec.label}</span>
                        <span style={{
                          fontSize: '0.68rem',
                          fontWeight: 800,
                          padding: '1px 6px',
                          borderRadius: 10,
                          background: info.count > 0 ? `${spec.color}18` : 'rgba(16,185,129,0.12)',
                          color: info.count > 0 ? spec.color : '#10b981',
                        }}>
                          {info.count}
                        </span>
                      </div>
                      {info.summary && (
                        <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', marginTop: 3, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                          {info.summary}
                        </div>
                      )}
                      {(info.costUsd != null || info.durationMs != null) && (
                        <div style={{ fontSize: '0.62rem', color: 'var(--text-muted)', marginTop: 3, fontFamily: 'var(--font-mono)', display: 'flex', gap: 8 }}>
                          {info.costUsd != null && <span>{formatUsd(info.costUsd)}</span>}
                          {info.totalTokens != null && info.totalTokens > 0 && <span>{formatTokens(info.totalTokens)} tok</span>}
                          {info.durationMs != null && <span>{info.durationMs}ms</span>}
                        </div>
                      )}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
