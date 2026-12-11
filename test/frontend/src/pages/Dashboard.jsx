/**
 * Dashboard.jsx — Streamlined SonarQube-style Overview Dashboard.
 *
 * Two high-signal tabs:
 *   1. Pull Requests (status/search filters, ratings, Quality Gate, AI Cost pills)
 *   2. Analytics & Spend (Risk Trend, Vulnerability Breakdown, Spend KPIs, Security Hotspots, collapsible Audit Activity)
 */
import { useState, useEffect, useCallback, useRef } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../App'
import Header from '../components/Header'
import ToastBanner from '../components/ToastBanner'
import {
  ResponsiveContainer, AreaChart, Area, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip
} from 'recharts'
import {
  GitPullRequest, CheckCircle, Bug, Gauge, RefreshCw,
  ChevronRight, ChevronDown, User, GitBranch, Shield, ShieldAlert,
  Activity, XCircle, Settings, Search, Filter,
  Database, BarChart3, DollarSign,
} from 'lucide-react'

const STATUS_CONFIG = {
  APPROVED: { badge: 'badge-approved', label: 'Approved' },
  CHANGES_REQUESTED: { badge: 'badge-changes', label: 'Changes Requested' },
  PENDING: { badge: 'badge-pending', label: 'Pending' },
  REVIEWING: { badge: 'badge-reviewing', label: 'Reviewing' },
  MERGED: { badge: 'badge-merged', label: 'Merged' },
  CLOSED: { badge: 'badge-changes', label: 'Closed' },
}

function getRiskColor(score) {
  if (score <= 20) return '#10b981'
  if (score <= 50) return '#f59e0b'
  if (score <= 75) return '#f97316'
  return '#ef4444'
}

const getGradeColor = (grade) => {
  switch (grade) {
    case 'A': return '#10b981'
    case 'B': return '#84cc16'
    case 'C': return '#f59e0b'
    case 'D': return '#f97316'
    case 'E': return '#ef4444'
    default: return '#64748b'
  }
}

const formatDebt = (mins) => {
  if (!mins || mins <= 0) return '0m'
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

const formatUsd = (val) => {
  const num = Number(val || 0)
  if (num <= 0) return '$0.00'
  if (num < 0.01) return `$${num.toFixed(4)}`
  if (num < 1) return `$${num.toFixed(3)}`
  return `$${num.toFixed(2)}`
}

const formatTokens = (n) => {
  const num = Number(n || 0)
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}k`
  return `${num}`
}

function RatingBadge({ grade, size = 20 }) {
  const color = getGradeColor(grade)
  return (
    <span style={{
      width: size,
      height: size,
      borderRadius: 4,
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontSize: size * 0.55,
      fontWeight: 800,
      background: `${color}15`,
      color: color,
      border: `1px solid ${color}35`,
      flexShrink: 0,
      userSelect: 'none',
    }}>
      {grade || 'A'}
    </span>
  )
}

function StatTile({ title, value, subtext, icon: Icon, color = 'var(--text-primary)' }) {
  return (
    <div className="glass-card" style={{ padding: '18px 22px', display: 'flex', flexDirection: 'column', gap: 6, background: 'var(--bg-card)' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <span style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          {title}
        </span>
        {Icon && <Icon size={14} color="var(--text-muted-light)" />}
      </div>
      <div style={{ fontSize: '1.75rem', fontWeight: 800, color: color, lineHeight: 1.1 }}>
        {value}
      </div>
      {subtext && (
        <div style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: 2 }}>{subtext}</div>
      )}
    </div>
  )
}

export default function Dashboard() {
  const { token, API_URL } = useAuth()
  const navigate = useNavigate()
  const toastTimerRef = useRef(null)

  const [stats, setStats] = useState(null)
  const [prs, setPrs] = useState([])
  const [analytics, setAnalytics] = useState(null)
  const [auditLogs, setAuditLogs] = useState([])
  const [loading, setLoading] = useState(true)
  const [uploading, setUploading] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [activeTab, setActiveTab] = useState('prs') // 'prs' | 'analytics'
  const [auditExpanded, setAuditExpanded] = useState(false)
  const [toast, setToast] = useState(null)

  const headers = { Authorization: `Bearer ${token}` }

  const showToast = useCallback((message, type = 'info') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    setToast({ message, type })
    toastTimerRef.current = setTimeout(() => setToast(null), 3600)
  }, [])

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [])

  const fetchData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const [statsRes, prsRes, analyticsRes, auditRes] = await Promise.all([
        fetch(`${API_URL}/api/dashboard/stats`, { headers }),
        fetch(`${API_URL}/api/dashboard/prs`, { headers }),
        fetch(`${API_URL}/api/dashboard/analytics/overview`, { headers }),
        fetch(`${API_URL}/api/dashboard/audit/logs`, { headers }),
      ])

      if (statsRes.ok) setStats(await statsRes.json())
      if (prsRes.ok) {
        const data = await prsRes.json()
        setPrs(Array.isArray(data) ? data : (data.pull_requests || []))
      }
      if (analyticsRes.ok) setAnalytics(await analyticsRes.json())
      if (auditRes.ok) {
        const data = await auditRes.json()
        setAuditLogs(data.logs || [])
      }
    } catch (err) {
      console.error('Failed to fetch dashboard data:', err)
    } finally {
      if (!silent) setLoading(false)
    }
  }, [API_URL, token])

  const handleUploadStandards = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    setUploading(true)
    const formData = new FormData()
    formData.append('file', file)
    formData.append('source', file.name)
    formData.append('category', 'uploaded')

    try {
      const res = await fetch(`${API_URL}/api/dashboard/standards/upload`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: formData,
      })
      const data = await res.json()
      if (res.ok) {
        showToast(data.message || 'Coding standards uploaded successfully!', 'success')
        fetchData()
      } else {
        showToast(`Failed to upload: ${data.detail || 'Unknown error'}`, 'error')
      }
    } catch (err) {
      showToast(`Error: ${err.message}`, 'error')
    } finally {
      setUploading(false)
      e.target.value = ''
    }
  }

  useEffect(() => {
    fetchData()
  }, [fetchData])

  // Auto-poll every 5s when any PR is currently REVIEWING
  const hasReviewingPR = prs.some(pr => pr.status === 'REVIEWING')
  useEffect(() => {
    if (!hasReviewingPR) return
    const timer = setInterval(() => {
      fetchData(true)
    }, 5000)
    return () => clearInterval(timer)
  }, [hasReviewingPR, fetchData])

  const filteredPRs = prs.filter(pr => {
    if (statusFilter !== 'ALL' && pr.status !== statusFilter) return false
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase()
      return (
        (pr.title || '').toLowerCase().includes(query) ||
        (pr.author || '').toLowerCase().includes(query) ||
        (pr.repo_name || '').toLowerCase().includes(query)
      )
    }
    return true
  })

  const hotspots = analytics?.security_hotspots || []

  return (
    <div style={{ background: '#f8fafc', minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Header />
      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />

      <div className="container" style={{ flex: 1, padding: '24px 20px', maxWidth: 1400, margin: '0 auto', width: '100%', paddingBottom: '56px' }}>

        {/* Dashboard Header Title Row */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, flexWrap: 'wrap', gap: 16 }}>
          <div>
            <h1 style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>Overview</h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: 4, margin: 0 }}>
              Code quality, security standards, and Quality Gate diagnostics for all pull requests.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn-secondary" onClick={() => navigate('/repos/connect')} id="connect-repos-btn">
              <GitBranch size={14} />
              Connect Repos
            </button>
            <button className="btn btn-secondary" onClick={() => navigate('/rules')} id="quality-profiles-btn">
              <Settings size={14} />
              Quality Profiles
            </button>
            <label className="btn btn-secondary" style={{ cursor: 'pointer', margin: 0 }} id="upload-standards-label">
              {uploading ? 'Uploading...' : 'Upload Standards'}
              <input
                type="file"
                accept=".txt,.md"
                onChange={handleUploadStandards}
                style={{ display: 'none' }}
                disabled={uploading}
              />
            </label>
            <button className="btn btn-secondary" onClick={() => fetchData()} id="refresh-btn">
              <RefreshCw size={14} />
              Refresh
            </button>
          </div>
        </div>

        {loading ? (
          <div className="loading-container">
            <div className="spinner"></div>
          </div>
        ) : (
          <>
            {/* Top KPI Strip */}
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(200px, 1fr))', gap: 16, marginBottom: 24 }}>
              <div className="glass-card" style={{
                padding: '18px 22px',
                display: 'flex',
                alignItems: 'center',
                gap: 16,
                background: 'var(--bg-card)',
                borderLeft: `4px solid ${(stats?.quality_gate_pass_rate || 0) >= 80 ? 'var(--status-approved)' : 'var(--accent-red)'}`,
              }}>
                <div style={{
                  width: 44,
                  height: 44,
                  borderRadius: '50%',
                  background: (stats?.quality_gate_pass_rate || 0) >= 80 ? 'var(--status-approved-light)' : 'var(--accent-red-light)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}>
                  {(stats?.quality_gate_pass_rate || 0) >= 80
                    ? <CheckCircle size={22} color="var(--status-approved)" />
                    : <XCircle size={22} color="var(--accent-red)" />
                  }
                </div>
                <div>
                  <div style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1.1 }}>
                    {stats?.quality_gate_pass_rate || 0}%
                  </div>
                  <div style={{ fontSize: '0.6875rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em', marginTop: 2 }}>
                    Gate Pass Rate
                  </div>
                </div>
              </div>

              <StatTile title="Total PRs" value={stats?.total_prs || 0} subtext="Tracked pull requests" icon={GitPullRequest} />
              <StatTile title="Open Issues" value={stats?.open_issues || 0} subtext={`Waived: ${analytics?.waived_findings || 0}`} icon={Bug} color="var(--accent-red)" />
              <StatTile title="Avg Risk Score" value={(stats?.avg_risk_score || 0).toFixed(0)} subtext="Quality metric" icon={Gauge} color={getRiskColor(stats?.avg_risk_score || 0)} />
              <StatTile title="Total Findings" value={stats?.total_findings || 0} subtext={`False Positives: ${stats?.false_positives || 0}`} icon={Activity} color="var(--status-merged)" />
              <StatTile
                title="AI Review Spend"
                value={formatUsd(stats?.total_llm_cost_usd)}
                subtext={`Avg ${formatUsd(stats?.avg_cost_per_pr_usd)}/PR · ${formatTokens(stats?.total_tokens_used)} tok`}
                icon={DollarSign}
                color="#0ea5e9"
              />
            </div>

            {/* Streamlined 2-Tab Navigation */}
            <div style={{
              display: 'flex',
              gap: 8,
              borderBottom: '1px solid var(--border-color)',
              marginBottom: 20,
              paddingBottom: 2,
            }}>
              <button
                onClick={() => setActiveTab('prs')}
                style={{
                  padding: '10px 16px',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  color: activeTab === 'prs' ? 'var(--text-primary)' : 'var(--text-muted)',
                  background: 'none',
                  border: 'none',
                  borderBottom: activeTab === 'prs' ? '2px solid var(--accent-brand)' : '2px solid transparent',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  transition: 'all var(--transition-fast)',
                }}
              >
                <GitPullRequest size={14} color={activeTab === 'prs' ? 'var(--accent-brand)' : 'var(--text-muted)'} />
                Pull Requests
                <span style={{ fontSize: '0.7rem', padding: '1px 6px', background: activeTab === 'prs' ? 'var(--accent-brand-light)' : 'var(--bg-secondary)', borderRadius: 10, color: activeTab === 'prs' ? 'var(--accent-brand)' : 'var(--text-secondary)', fontWeight: 700 }}>
                  {filteredPRs.length}
                </span>
              </button>

              <button
                onClick={() => setActiveTab('analytics')}
                style={{
                  padding: '10px 16px',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  color: activeTab === 'analytics' ? 'var(--text-primary)' : 'var(--text-muted)',
                  background: 'none',
                  border: 'none',
                  borderBottom: activeTab === 'analytics' ? '2px solid var(--accent-brand)' : '2px solid transparent',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 8,
                  transition: 'all var(--transition-fast)',
                }}
              >
                <BarChart3 size={14} color={activeTab === 'analytics' ? 'var(--accent-brand)' : 'var(--text-muted)'} />
                Analytics & Spend
                {hotspots.length > 0 && (
                  <span style={{ fontSize: '0.7rem', padding: '1px 6px', background: 'var(--accent-red-light)', borderRadius: 10, color: 'var(--accent-red)', fontWeight: 800 }}>
                    {hotspots.length} hotspots
                  </span>
                )}
              </button>
            </div>

            {/* Tab 1: Pull Requests */}
            {activeTab === 'prs' && (
              <div className="glass-card" style={{ padding: '16px 20px', background: 'var(--bg-card)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12, borderBottom: '1px solid var(--border-color)', paddingBottom: 16, marginBottom: 16 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flex: 1, minWidth: 280 }}>
                    <Search size={16} color="var(--text-muted)" />
                    <input
                      type="text"
                      placeholder="Search PR by title, author, or repository..."
                      value={searchQuery}
                      onChange={e => setSearchQuery(e.target.value)}
                      className="input"
                      style={{ border: 'none', background: 'transparent', padding: 4, fontSize: '0.85rem', boxShadow: 'none' }}
                    />
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                    <Filter size={13} color="var(--text-muted)" />
                    <select
                      value={statusFilter}
                      onChange={e => setStatusFilter(e.target.value)}
                      className="input"
                      style={{ padding: '4px 8px', fontSize: '0.8rem', width: 'auto', height: 30 }}
                    >
                      <option value="ALL">All Statuses</option>
                      <option value="APPROVED">Approved</option>
                      <option value="CHANGES_REQUESTED">Changes Requested</option>
                      <option value="REVIEWING">Reviewing</option>
                      <option value="PENDING">Pending</option>
                      <option value="MERGED">Merged</option>
                      <option value="CLOSED">Closed</option>
                    </select>
                  </div>
                </div>

                <div style={{
                  display: 'grid',
                  gridTemplateColumns: '1.2fr 1fr 140px 140px 40px',
                  padding: '8px 12px',
                  fontSize: '0.7rem',
                  fontWeight: 700,
                  color: 'var(--text-muted)',
                  textTransform: 'uppercase',
                  borderBottom: '1px solid var(--border-color)',
                  alignItems: 'center',
                  gap: 16,
                }}>
                  <div>Pull Request</div>
                  <div>Repository & Branches</div>
                  <div style={{ textAlign: 'center' }}>Ratings (R · S · M)</div>
                  <div style={{ textAlign: 'center' }}>Status & Gate</div>
                  <div></div>
                </div>

                {filteredPRs.length === 0 ? (
                  <div style={{ padding: 48, textAlign: 'center' }}>
                    <GitPullRequest size={32} color="var(--text-muted)" style={{ margin: '0 auto 10px' }} />
                    <h3 style={{ fontSize: '0.9rem', color: 'var(--text-primary)', fontWeight: 700 }}>No pull requests tracked</h3>
                    <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', marginTop: 4 }}>Connect repositories via webhooks to automate reviews.</p>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {filteredPRs.map(pr => {
                      const statusCfg = STATUS_CONFIG[pr.status] || STATUS_CONFIG.PENDING
                      const gateLabel = pr.quality_gate_status || 'PENDING'
                      const gatePassed = gateLabel === 'PASSED'
                      const gateFailed = gateLabel === 'FAILED'

                      return (
                        <div
                          key={pr.id}
                          onClick={() => navigate(`/pr/${pr.id}`)}
                          style={{
                            display: 'grid',
                            gridTemplateColumns: '1.2fr 1fr 140px 140px 40px',
                            padding: '12px',
                            borderBottom: '1px solid var(--border-color)',
                            alignItems: 'center',
                            cursor: 'pointer',
                            gap: 16,
                            transition: 'background var(--transition-fast)',
                          }}
                          className="pr-table-row"
                        >
                          <div style={{ minWidth: 0 }}>
                            <h3 style={{ fontSize: '0.875rem', fontWeight: 700, color: 'var(--text-primary)', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                              {pr.title}
                              <span style={{ color: 'var(--text-muted)', fontWeight: 400, marginLeft: 6 }}>#{pr.pr_number}</span>
                            </h3>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 4 }}>
                              {pr.author_avatar ? (
                                <img src={pr.author_avatar} alt={pr.author} style={{ width: 14, height: 14, borderRadius: '50%' }} />
                              ) : (
                                <User size={12} color="var(--text-muted)" />
                              )}
                              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{pr.author}</span>
                            </div>
                          </div>

                          <div style={{ minWidth: 0 }}>
                            <span style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-primary)', display: 'block', textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>
                              {pr.repo_name}
                            </span>
                            <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                              {pr.source_branch} → {pr.target_branch}
                            </span>
                          </div>

                          <div style={{ display: 'flex', justifyContent: 'center', gap: 6 }}>
                            {pr.risk_score != null ? (
                              <>
                                <RatingBadge grade={pr.reliability_rating} />
                                <RatingBadge grade={pr.security_rating} />
                                <RatingBadge grade={pr.maintainability_rating} />
                              </>
                            ) : (
                              <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>No runs</span>
                            )}
                          </div>

                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 3 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                              <span style={{
                                fontSize: '0.55rem',
                                fontWeight: 800,
                                padding: '1px 5px',
                                borderRadius: 3,
                                background: gatePassed
                                  ? 'rgba(16,185,129,0.1)'
                                  : gateFailed
                                  ? 'rgba(239,68,68,0.1)'
                                  : 'rgba(234,179,8,0.12)',
                                color: gatePassed ? '#10b981' : gateFailed ? '#ef4444' : '#d97706',
                                letterSpacing: '0.02em',
                              }}>
                                {gateLabel}
                              </span>
                              <span className={`badge ${statusCfg.badge}`} style={{ fontSize: '0.6rem', padding: '0 5px' }}>{statusCfg.label}</span>
                            </div>
                            {pr.risk_score != null && (
                              <span style={{ fontSize: '0.6875rem', color: 'var(--text-muted)' }}>
                                {pr.issues_found} issues · {formatDebt(pr.total_debt_minutes)}
                              </span>
                            )}
                            {(pr.total_cost_usd != null || pr.latest_run_cost_usd != null) && (
                              <span
                                title={`Latest run: ${formatUsd(pr.latest_run_cost_usd)} | Total across ${pr.run_count || 1} run(s): ${formatUsd(pr.total_cost_usd)} (${formatTokens(pr.total_tokens)} tokens${pr.cost_is_estimated ? ', estimated' : ''})`}
                                style={{
                                  fontSize: '0.625rem',
                                  fontWeight: 700,
                                  padding: '1px 6px',
                                  borderRadius: 10,
                                  background: 'rgba(14, 165, 233, 0.1)',
                                  color: '#0284c7',
                                  border: '1px solid rgba(14, 165, 233, 0.22)',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: 3,
                                  fontFamily: 'var(--font-mono)',
                                }}
                              >
                                <DollarSign size={10} />
                                {formatUsd(pr.total_cost_usd ?? pr.latest_run_cost_usd)}
                                {pr.total_tokens > 0 ? ` · ${formatTokens(pr.total_tokens)} tok` : ''}
                              </span>
                            )}
                          </div>

                          <div style={{ textAlign: 'right' }}>
                            <ChevronRight size={16} color="var(--text-muted)" />
                          </div>
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Tab 2: Analytics & Spend */}
            {activeTab === 'analytics' && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
                {/* AI Review Spend & Quality KPIs */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 12 }}>
                  <div className="glass-card" style={{ padding: '12px 16px' }}>
                    <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Total AI Spend</div>
                    <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#0284c7', fontFamily: 'var(--font-mono)', marginTop: 2 }}>
                      {formatUsd(stats?.total_llm_cost_usd)}
                    </div>
                  </div>
                  <div className="glass-card" style={{ padding: '12px 16px' }}>
                    <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Avg Cost / PR</div>
                    <div style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', marginTop: 2 }}>
                      {formatUsd(stats?.avg_cost_per_pr_usd)}
                    </div>
                  </div>
                  <div className="glass-card" style={{ padding: '12px 16px' }}>
                    <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Total Tokens</div>
                    <div style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-primary)', fontFamily: 'var(--font-mono)', marginTop: 2 }}>
                      {formatTokens(stats?.total_tokens_used)}
                    </div>
                  </div>
                  <div className="glass-card" style={{ padding: '12px 16px' }}>
                    <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Technical Debt</div>
                    <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#d97706', marginTop: 2 }}>
                      {formatDebt(analytics?.total_technical_debt_minutes || 0)}
                    </div>
                  </div>
                  <div className="glass-card" style={{ padding: '12px 16px' }}>
                    <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Repositories</div>
                    <div style={{ fontSize: '1.15rem', fontWeight: 800, color: 'var(--text-primary)', marginTop: 2 }}>
                      {analytics?.total_repositories || 0}
                    </div>
                  </div>
                  {analytics?.trend_summary && (
                    <div className="glass-card" style={{ padding: '12px 16px' }}>
                      <div style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Risk Trend</div>
                      <div style={{ fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)', marginTop: 2 }}>
                        {analytics.trend_summary.trend_direction} ({analytics.trend_summary.runs_analyzed} runs)
                      </div>
                    </div>
                  )}
                </div>

                {/* Charts: Risk Score Trend + Security Vulnerability Breakdown */}
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(320px, 1fr))', gap: 20 }}>
                  <div className="glass-card" style={{ padding: '16px 20px', background: 'var(--bg-card)' }}>
                    <h3 style={{ fontSize: '0.9rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: 12 }}>
                      Risk Score & Issues Trend
                    </h3>
                    {analytics?.activity_over_time && analytics.activity_over_time.length > 0 ? (
                      <div style={{ width: '100%', height: 220 }}>
                        <ResponsiveContainer width="100%" height="100%">
                          <AreaChart
                            data={[...analytics.activity_over_time].reverse().map(r => ({
                              commit: (r.commit_sha || `#${r.run_id}`).slice(0, 7),
                              risk_score: Number(r.risk_score ?? 0),
                              issues_found: Number(r.issues_found ?? 0),
                            }))}
                            margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                          >
                            <defs>
                              <linearGradient id="riskTrendGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#ef4444" stopOpacity={0.28} />
                                <stop offset="95%" stopColor="#ef4444" stopOpacity={0.02} />
                              </linearGradient>
                              <linearGradient id="issuesTrendGrad" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#2563eb" stopOpacity={0.28} />
                                <stop offset="95%" stopColor="#2563eb" stopOpacity={0.02} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis dataKey="commit" tick={{ fontSize: 11, fill: '#64748b' }} />
                            <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
                            <Tooltip />
                            <Area type="monotone" dataKey="risk_score" name="Risk Score" stroke="#ef4444" fill="url(#riskTrendGrad)" strokeWidth={2} />
                            <Area type="monotone" dataKey="issues_found" name="Issues Found" stroke="#2563eb" fill="url(#issuesTrendGrad)" strokeWidth={2} />
                          </AreaChart>
                        </ResponsiveContainer>
                      </div>
                    ) : (
                      <div style={{ padding: 32, textAlign: 'center', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        No trend data available yet.
                      </div>
                    )}
                  </div>

                  <div className="glass-card" style={{ padding: '16px 20px', background: 'var(--bg-card)' }}>
                    <h3 style={{ fontSize: '0.9rem', fontWeight: 800, color: 'var(--text-primary)', marginBottom: 12 }}>
                      Security Vulnerabilities by Severity
                    </h3>
                    {Object.keys(analytics?.security_vulnerabilities || {}).length > 0 ? (
                      <div style={{ width: '100%', height: 220 }}>
                        <ResponsiveContainer width="100%" height="100%">
                          <BarChart
                            data={Object.entries(analytics?.security_vulnerabilities || {}).map(([sev, count]) => ({
                              severity: sev,
                              count: Number(count ?? 0),
                            }))}
                            margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
                          >
                            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                            <XAxis dataKey="severity" tick={{ fontSize: 11, fill: '#64748b' }} />
                            <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#64748b' }} />
                            <Tooltip />
                            <Bar dataKey="count" name="Vulnerabilities" fill="#ef4444" radius={[4, 4, 0, 0]} />
                          </BarChart>
                        </ResponsiveContainer>
                      </div>
                    ) : (
                      <div style={{ padding: 32, textAlign: 'center', fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                        No security vulnerability metrics recorded.
                      </div>
                    )}
                  </div>
                </div>

                {/* Security Hotspots Quick List */}
                <div className="glass-card" style={{ padding: '16px 20px', background: 'var(--bg-card)' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <ShieldAlert size={16} color="var(--accent-red)" />
                      <h3 style={{ fontSize: '0.92rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>
                        Security Hotspots
                      </h3>
                      <span style={{ fontSize: '0.7rem', padding: '1px 7px', background: 'var(--accent-red-light)', borderRadius: 10, color: 'var(--accent-red)', fontWeight: 800 }}>
                        {hotspots.length}
                      </span>
                    </div>
                    <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                      Click any hotspot to triage in PR Inspector
                    </span>
                  </div>

                  {hotspots.length === 0 ? (
                    <div style={{ padding: 24, textAlign: 'center', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }}>
                      <Shield size={18} color="#10b981" />
                      <span style={{ fontSize: '0.8rem', color: '#10b981', fontWeight: 700 }}>No open security hotspots across active repositories.</span>
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                      {hotspots.map(h => (
                        <div
                          key={h.id}
                          onClick={() => navigate(`/pr/${h.pr_id}?findingId=${h.id}`)}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '12px 14px',
                            borderRadius: 'var(--radius-md)',
                            border: '1px solid var(--border-color)',
                            background: 'var(--bg-primary)',
                            cursor: 'pointer',
                            gap: 14,
                            transition: 'border-color var(--transition-fast)',
                          }}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <span style={{ fontSize: '0.65rem', background: 'var(--accent-red)', color: '#ffffff', fontWeight: 800, padding: '1px 6px', borderRadius: 3 }}>
                                {h.severity}
                              </span>
                              <span style={{ fontSize: '0.7rem', color: 'var(--accent-red)', fontWeight: 700, fontFamily: 'var(--font-mono)' }}>
                                {h.rule_id}
                              </span>
                              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                                PR #{h.pr_number}: {h.pr_title}
                              </span>
                            </div>
                            <div style={{ fontSize: '0.84rem', fontWeight: 700, color: 'var(--text-primary)', marginTop: 4 }}>
                              {h.title}
                            </div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)', marginTop: 2 }}>
                              {h.file_path}#L{h.line_number}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation()
                              navigate(`/pr/${h.pr_id}?findingId=${h.id}`)
                            }}
                            className="btn btn-secondary btn-sm"
                            style={{ color: 'var(--accent-red)', background: 'var(--accent-red-light)', borderColor: 'rgba(239, 68, 68, 0.15)' }}
                          >
                            Triage
                            <ChevronRight size={14} />
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Collapsible Recent Audit Activity */}
                <div className="glass-card" style={{ padding: '14px 20px', background: 'var(--bg-card)' }}>
                  <button
                    type="button"
                    onClick={() => setAuditExpanded(prev => !prev)}
                    style={{
                      width: '100%',
                      background: 'none',
                      border: 'none',
                      padding: 0,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      color: 'var(--text-primary)',
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                      <Database size={16} color="var(--accent-brand)" />
                      <span style={{ fontSize: '0.9rem', fontWeight: 800 }}>Recent Audit Activity</span>
                      <span style={{ fontSize: '0.7rem', padding: '1px 7px', background: 'var(--bg-secondary)', borderRadius: 10, color: 'var(--text-secondary)', fontWeight: 700 }}>
                        {auditLogs.length} events · {analytics?.activity_over_time?.length || 0} runs
                      </span>
                    </div>
                    {auditExpanded ? <ChevronDown size={16} color="var(--text-muted)" /> : <ChevronRight size={16} color="var(--text-muted)" />}
                  </button>

                  {auditExpanded && (
                    <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 20 }}>
                      <div style={{ overflowX: 'auto' }}>
                        <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 8 }}>
                          System Audit Trail
                        </div>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                          <thead>
                            <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-muted)', textAlign: 'left' }}>
                              <th style={{ padding: '8px 12px' }}>Timestamp</th>
                              <th style={{ padding: '8px 12px' }}>User ID</th>
                              <th style={{ padding: '8px 12px' }}>Action</th>
                              <th style={{ padding: '8px 12px' }}>Entity</th>
                              <th style={{ padding: '8px 12px' }}>IP Address</th>
                              <th style={{ padding: '8px 12px' }}>Context</th>
                            </tr>
                          </thead>
                          <tbody>
                            {auditLogs.length === 0 ? (
                              <tr>
                                <td colSpan={6} style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)' }}>
                                  No audit logs recorded for this tenant.
                                </td>
                              </tr>
                            ) : (
                              auditLogs.map(log => {
                                const actionStr = log.action || ''
                                const payloadStr =
                                  typeof log.payload === 'object' && log.payload !== null
                                    ? JSON.stringify(log.payload)
                                    : (log.payload || '—')
                                return (
                                  <tr key={log.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                                    <td style={{ padding: '8px 12px', color: 'var(--text-secondary)' }}>
                                      {log.created_at ? new Date(log.created_at).toLocaleString() : 'N/A'}
                                    </td>
                                    <td style={{ padding: '8px 12px', fontWeight: 700 }}>Developer #{log.user_id}</td>
                                    <td style={{ padding: '8px 12px' }}>
                                      <span style={{
                                        background: actionStr.includes('CREATE') ? 'var(--status-approved-light)' : 'var(--status-reviewing-light)',
                                        color: actionStr.includes('CREATE') ? 'var(--status-approved)' : 'var(--status-reviewing)',
                                        padding: '2px 6px',
                                        borderRadius: 3,
                                        fontWeight: 800,
                                        fontSize: '0.62rem',
                                      }}>
                                        {actionStr || 'ACTION'}
                                      </span>
                                    </td>
                                    <td style={{ padding: '8px 12px', fontWeight: 600, fontSize: '0.72rem' }}>
                                      {log.entity_type} #{log.entity_id}
                                    </td>
                                    <td style={{ padding: '8px 12px', fontFamily: 'var(--font-mono)' }}>{log.ip_address}</td>
                                    <td style={{ padding: '8px 12px', color: 'var(--text-secondary)', maxWidth: 220, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={payloadStr}>
                                      {payloadStr}
                                    </td>
                                  </tr>
                                )
                              })
                            )}
                          </tbody>
                        </table>
                      </div>

                      <div style={{ overflowX: 'auto' }}>
                        <div style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-secondary)', marginBottom: 8 }}>
                          Recent Analysis Runs
                        </div>
                        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                          <thead>
                            <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-muted)', textAlign: 'left' }}>
                              <th style={{ padding: '8px 12px' }}>Run ID</th>
                              <th style={{ padding: '8px 12px' }}>Commit SHA</th>
                              <th style={{ padding: '8px 12px' }}>Issues</th>
                              <th style={{ padding: '8px 12px' }}>Risk Score</th>
                              <th style={{ padding: '8px 12px' }}>Verdict</th>
                              <th style={{ padding: '8px 12px' }}>Completed At</th>
                            </tr>
                          </thead>
                          <tbody>
                            {!analytics?.activity_over_time || analytics.activity_over_time.length === 0 ? (
                              <tr>
                                <td colSpan={6} style={{ padding: 20, textAlign: 'center', color: 'var(--text-muted)' }}>
                                  No analysis runs recorded yet.
                                </td>
                              </tr>
                            ) : (
                              analytics.activity_over_time.map(run => (
                                <tr key={run.run_id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                                  <td style={{ padding: '8px 12px', fontWeight: 700 }}>#{run.run_id}</td>
                                  <td style={{ padding: '8px 12px', fontFamily: 'var(--font-mono)' }}>{run.commit_sha}</td>
                                  <td style={{ padding: '8px 12px', color: run.issues_found > 0 ? 'var(--accent-red)' : 'var(--status-approved)', fontWeight: 700 }}>
                                    {run.issues_found}
                                  </td>
                                  <td style={{ padding: '8px 12px', color: getRiskColor(run.risk_score), fontWeight: 700 }}>
                                    {run.risk_score}
                                  </td>
                                  <td style={{ padding: '8px 12px' }}>
                                    <span style={{
                                      fontSize: '0.62rem',
                                      fontWeight: 800,
                                      padding: '2px 6px',
                                      borderRadius: 3,
                                      background: run.conclusion === 'APPROVED' ? 'var(--status-approved-light)' : 'var(--accent-red-light)',
                                      color: run.conclusion === 'APPROVED' ? 'var(--status-approved)' : 'var(--accent-red)',
                                    }}>
                                      {run.conclusion}
                                    </span>
                                  </td>
                                  <td style={{ padding: '8px 12px', color: 'var(--text-secondary)' }}>
                                    {run.completed_at ? new Date(run.completed_at).toLocaleString() : 'N/A'}
                                  </td>
                                </tr>
                              ))
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  )
}
