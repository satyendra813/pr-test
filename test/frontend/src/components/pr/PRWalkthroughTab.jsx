import React from 'react'
import { GitFork, Sparkles } from 'lucide-react'
import FormattedMarkdown from '../FormattedMarkdown'

export default function PRWalkthroughTab({ latestRun }) {
  return (
    <div className="animate-fade-in-up" style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="glass-card" style={{ padding: 24, background: 'var(--bg-card)' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, paddingBottom: 14, marginBottom: 16, borderBottom: '1px solid var(--border-color)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <GitFork size={18} color="var(--accent-brand)" />
            <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              PR Walkthrough & Architecture Summary
            </h2>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
            {latestRun?.executed_model && (
              <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '3px 9px', borderRadius: 12, background: 'rgba(59,130,246,0.08)', color: '#2563eb' }}>
                Model: {latestRun.executed_model}
              </span>
            )}
            {latestRun?.execution_duration != null && (
              <span style={{ fontSize: '0.7rem', fontWeight: 700, padding: '3px 9px', borderRadius: 12, background: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}>
                Duration: {Number(latestRun.execution_duration).toFixed(1)}s
              </span>
            )}
          </div>
        </div>

        {latestRun?.summary ? (
          <FormattedMarkdown content={latestRun.summary} />
        ) : (
          <div className="empty-state" style={{ padding: 36 }}>
            <Sparkles size={28} color="var(--text-muted)" />
            <h3 className="empty-state-title" style={{ marginTop: 10 }}>Walkthrough Not Available Yet</h3>
            <p className="empty-state-text">Run or wait for the AI analysis to generate the walkthrough, file-by-file summary, and sequence/architecture diagram.</p>
          </div>
        )}
      </div>
    </div>
  )
}
