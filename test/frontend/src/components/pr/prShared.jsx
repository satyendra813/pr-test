import React from 'react'

export const CATEGORY_BADGES = {
  BUG: 'badge-bug',
  SECURITY: 'badge-security',
  PERFORMANCE: 'badge-performance',
  STYLE: 'badge-style',
  BEST_PRACTICE: 'badge-info',
  DOCUMENTATION: 'badge-info',
  INFO: 'badge-info',
}

export const sevColors = {
  CRITICAL: '#ef4444',
  HIGH: '#f97316',
  MEDIUM: '#f59e0b',
  LOW: '#84cc16',
  INFO: '#64748b',
}

export function stripCodeFences(text) {
  if (!text) return ''
  const trimmed = String(text).trim()
  const fenceMatch = trimmed.match(/^```[a-zA-Z0-9_+-]*\r?\n([\s\S]*?)\r?\n?```$/)
  if (fenceMatch) return fenceMatch[1]
  return trimmed.replace(/^```[a-zA-Z0-9_+-]*\r?\n?/, '').replace(/\r?\n?```$/, '')
}

export function getRiskColor(score) {
  if (score <= 20) return '#10b981'
  if (score <= 50) return '#f59e0b'
  if (score <= 75) return '#f97316'
  return '#ef4444'
}

export function formatDebt(mins) {
  if (!mins || mins <= 0) return '0m'
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return h > 0 ? `${h}h ${m}m` : `${m}m`
}

export function getGradeColor(grade) {
  switch (grade) {
    case 'A': return '#10b981'
    case 'B': return '#84cc16'
    case 'C': return '#f59e0b'
    case 'D': return '#f97316'
    case 'E': return '#ef4444'
    default: return '#64748b'
  }
}

export const formatUsd = (val) => {
  const num = Number(val || 0)
  if (num <= 0) return '$0.00'
  if (num < 0.01) return `$${num.toFixed(4)}`
  if (num < 1) return `$${num.toFixed(3)}`
  return `$${num.toFixed(2)}`
}

export const formatTokens = (n) => {
  const num = Number(n || 0)
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}k`
  return `${num}`
}

export function RatingBadge({ grade, size = 28 }) {
  const color = getGradeColor(grade)
  return (
    <span style={{
      width: size,
      height: size,
      borderRadius: 4,
      display: 'inline-flex',
      alignItems: 'center',
      justifyContent: 'center',
      fontSize: size * 0.48,
      fontWeight: 800,
      background: `${color}18`,
      color: color,
      border: `1.5px solid ${color}40`,
      flexShrink: 0,
    }}>
      {grade || 'A'}
    </span>
  )
}
