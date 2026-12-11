import React from 'react'
import { CheckCircle, AlertCircle, Info, X } from 'lucide-react'

export default function ToastBanner({ toast, onDismiss }) {
  if (!toast) return null
  const isError = toast.type === 'error'
  const isSuccess = toast.type === 'success'
  const Icon = isError ? AlertCircle : isSuccess ? CheckCircle : Info
  const accent = isError ? '#ef4444' : isSuccess ? '#10b981' : '#2563eb'
  const bg = isError ? '#fef2f2' : isSuccess ? '#ecfdf5' : '#eff6ff'
  const border = isError ? 'rgba(239, 68, 68, 0.25)' : isSuccess ? 'rgba(16, 185, 129, 0.25)' : 'rgba(37, 99, 235, 0.25)'

  return (
    <div
      role="status"
      aria-live="polite"
      className="toast-banner"
      style={{
        background: bg,
        borderColor: border,
        color: 'var(--text-primary)',
      }}
    >
      <Icon size={16} color={accent} style={{ flexShrink: 0 }} />
      <span style={{ flex: 1, fontSize: '0.8rem', fontWeight: 600 }}>{toast.message}</span>
      {onDismiss && (
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          style={{
            background: 'none',
            border: 'none',
            padding: 2,
            cursor: 'pointer',
            color: 'var(--text-muted)',
            display: 'inline-flex',
            alignItems: 'center',
          }}
        >
          <X size={14} />
        </button>
      )}
    </div>
  )
}
