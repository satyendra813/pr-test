import React from 'react'
import { Activity } from 'lucide-react'
import {
  ResponsiveContainer, AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip
} from 'recharts'
import { RatingBadge, formatDebt, getRiskColor, formatUsd, formatTokens } from './prShared'

export default function PRHistoryTab({ history }) {
  if (!history || history.length === 0) {
    return (
      <div className="animate-fade-in-up" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
        <div className="glass-card empty-state" style={{ padding: 32 }}>
          <Activity size={28} color="var(--text-muted)" />
          <h3 className="empty-state-title" style={{ marginTop: 12 }}>No History Yet</h3>
          <p className="empty-state-text">Review and analyze PR changes to generate a trend graph.</p>
        </div>
      </div>
    )
  }

  return (
    <div className="animate-fade-in-up" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="glass-card" style={{ padding: 20, background: 'var(--bg-card)' }}>
        <h3 style={{ margin: '0 0 12px', fontSize: '0.92rem', fontWeight: 800, color: 'var(--text-primary)' }}>
          Risk Score & Technical Debt Trend
        </h3>
        <div style={{ width: '100%', height: 220 }}>
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart
              data={history.map(h => ({
                commit: (h.commit_sha || `#${h.id}`).slice(0, 7),
                risk_score: Number(h.risk_score ?? 0),
                debt_minutes: Number(h.total_debt_minutes ?? 0),
                issues_found: Number(h.issues_found ?? 0),
              }))}
              margin={{ top: 8, right: 16, left: -12, bottom: 0 }}
            >
              <defs>
                <linearGradient id="prRiskGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#ef4444" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#ef4444" stopOpacity={0.02} />
                </linearGradient>
                <linearGradient id="prDebtGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="5%" stopColor="#f59e0b" stopOpacity={0.28} />
                  <stop offset="95%" stopColor="#f59e0b" stopOpacity={0.02} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
              <XAxis dataKey="commit" tick={{ fontSize: 11, fill: '#64748b' }} />
              <YAxis tick={{ fontSize: 11, fill: '#64748b' }} />
              <Tooltip />
              <Area type="monotone" dataKey="risk_score" name="Risk Score" stroke="#ef4444" fill="url(#prRiskGrad)" strokeWidth={2} />
              <Area type="monotone" dataKey="debt_minutes" name="Debt (mins)" stroke="#f59e0b" fill="url(#prDebtGrad)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="glass-card" style={{ padding: 0, overflow: 'hidden' }}>
        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8125rem' }}>
            <thead>
              <tr style={{ background: 'var(--bg-secondary)', borderBottom: '1px solid var(--border-color)' }}>
                <th style={{ padding: '12px 16px', textAlign: 'left', fontWeight: 600, color: 'var(--text-muted)', fontSize: '0.6875rem', textTransform: 'uppercase' }}>Analysis Date</th>
                <th style={{ padding: '12px 16px', textAlign: 'center', fontWeight: 600, color: 'var(--text-muted)', fontSize: '0.6875rem', textTransform: 'uppercase' }}>Commit</th>
                <th style={{ padding: '12px 16px', textAlign: 'center', fontWeight: 600, color: 'var(--text-muted)', fontSize: '0.6875rem', textTransform: 'uppercase' }}>Quality Gate</th>
                <th style={{ padding: '12px 16px', textAlign: 'center', fontWeight: 600, color: 'var(--text-muted)', fontSize: '0.6875rem', textTransform: 'uppercase' }}>Reliability</th>
                <th style={{ padding: '12px 16px', textAlign: 'center', fontWeight: 600, color: 'var(--text-muted)', fontSize: '0.6875rem', textTransform: 'uppercase' }}>Security</th>
                <th style={{ padding: '12px 16px', textAlign: 'center', fontWeight: 600, color: 'var(--text-muted)', fontSize: '0.6875rem', textTransform: 'uppercase' }}>Maintainability</th>
                <th style={{ padding: '12px 16px', textAlign: 'center', fontWeight: 600, color: 'var(--text-muted)', fontSize: '0.6875rem', textTransform: 'uppercase' }}>Issues</th>
                <th style={{ padding: '12px 16px', textAlign: 'center', fontWeight: 600, color: 'var(--text-muted)', fontSize: '0.6875rem', textTransform: 'uppercase' }}>Debt</th>
                <th style={{ padding: '12px 16px', textAlign: 'center', fontWeight: 600, color: 'var(--text-muted)', fontSize: '0.6875rem', textTransform: 'uppercase' }}>Risk Score</th>
                <th style={{ padding: '12px 16px', textAlign: 'center', fontWeight: 600, color: 'var(--text-muted)', fontSize: '0.6875rem', textTransform: 'uppercase' }}>AI Cost</th>
              </tr>
            </thead>
            <tbody>
              {[...history].reverse().map((h) => (
                <tr key={h.id} style={{ borderBottom: '1px solid var(--border-color)' }}>
                  <td style={{ padding: '12px 16px', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                    {h.date ? new Date(h.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : '-'}
                  </td>
                  <td style={{ padding: '12px 16px', textAlign: 'center', fontFamily: 'var(--font-mono)', fontSize: '0.75rem' }}>{h.commit_sha}</td>
                  <td style={{ padding: '12px 16px', textAlign: 'center' }}>
                    <span style={{
                      fontSize: '0.65rem',
                      fontWeight: 700,
                      padding: '2px 8px',
                      borderRadius: 4,
                      background: h.quality_gate_status === 'PASSED' ? 'rgba(16,185,129,0.12)' : 'rgba(239,68,68,0.12)',
                      color: h.quality_gate_status === 'PASSED' ? '#10b981' : '#ef4444',
                    }}>
                      {h.quality_gate_status}
                    </span>
                  </td>
                  <td style={{ padding: '12px 16px', textAlign: 'center' }}><RatingBadge grade={h.reliability_rating} size={24} /></td>
                  <td style={{ padding: '12px 16px', textAlign: 'center' }}><RatingBadge grade={h.security_rating} size={24} /></td>
                  <td style={{ padding: '12px 16px', textAlign: 'center' }}><RatingBadge grade={h.maintainability_rating} size={24} /></td>
                  <td style={{ padding: '12px 16px', textAlign: 'center', fontWeight: 600 }}>{h.issues_found}</td>
                  <td style={{ padding: '12px 16px', textAlign: 'center', color: '#d97706', fontFamily: 'var(--font-mono)' }}>{formatDebt(h.total_debt_minutes)}</td>
                  <td style={{ padding: '12px 16px', textAlign: 'center', fontWeight: 700, color: getRiskColor(h.risk_score) }}>{h.risk_score}</td>
                  <td style={{ padding: '12px 16px', textAlign: 'center', fontFamily: 'var(--font-mono)', fontSize: '0.72rem', color: '#0284c7' }}>
                    {formatUsd(h.estimated_cost_usd)}
                    {h.total_tokens > 0 ? ` (${formatTokens(h.total_tokens)})` : ''}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
