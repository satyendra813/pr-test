import React, { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import { Copy, Check, Terminal } from 'lucide-react'
import MermaidDiagram from './MermaidDiagram'

/**
 * Custom CodeBlock renderer with syntax styling & one-click copy button
 */
function CodeBlock({ children, className }) {
  const [copied, setCopied] = useState(false)
  const language = className ? className.replace('language-', '') : ''
  const codeString = String(children).replace(/\n$/, '')

  const handleCopy = () => {
    if (!navigator.clipboard?.writeText) return
    navigator.clipboard.writeText(codeString).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    }).catch(() => {})
  }

  return (
    <div style={{
      borderRadius: 'var(--radius-md, 8px)',
      border: '1px solid var(--border-color, #e2e8f0)',
      overflow: 'hidden',
      margin: '12px 0',
      background: 'var(--bg-primary, #f8fafc)',
      color: 'var(--text-primary, #0f172a)',
      boxShadow: 'var(--shadow-sm)',
    }}>
      {/* Header bar for code block */}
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
          <Terminal size={12} color="var(--accent-brand, #2563eb)" />
          <span>{language ? language.toUpperCase() : 'CODE'}</span>
        </div>
        <button
          onClick={handleCopy}
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            background: 'var(--bg-card, #ffffff)',
            border: '1px solid var(--border-color, #e2e8f0)',
            borderRadius: 4,
            color: copied ? 'var(--status-approved, #10b981)' : 'var(--text-secondary, #475569)',
            padding: '3px 8px',
            fontSize: '0.65rem',
            cursor: 'pointer',
            transition: 'all 0.15s ease',
          }}
        >
          {copied ? <Check size={11} /> : <Copy size={11} />}
          <span>{copied ? 'Copied!' : 'Copy'}</span>
        </button>
      </div>

      {/* Code body */}
      <pre style={{
        margin: 0,
        padding: '12px 16px',
        overflowX: 'auto',
        fontFamily: 'var(--font-mono, consolas, monospace)',
        fontSize: '0.78rem',
        lineHeight: 1.6,
        color: 'var(--text-primary, #0f172a)',
        whiteSpace: 'pre',
      }}>
        <code>{codeString}</code>
      </pre>
    </div>
  )
}

/**
 * FormattedMarkdown — Rich Markdown Parser & Renderer for AI generated responses.
 * Parses bold (**), italic (*), code blocks, headers, bullet lists, blockquotes,
 * tables, links, and inline code badges.
 */
export default function FormattedMarkdown({ content, className = '', style = {} }) {
  if (!content) return null

  return (
    <div className={`formatted-markdown ${className}`} style={{ lineHeight: 1.6, ...style }}>
      <ReactMarkdown
        components={{
          pre({ children }) {
            const childArray = React.Children.toArray(children)
            const codeEl = childArray.find(el => React.isValidElement(el))
            if (codeEl) {
              const codeClassName = codeEl.props?.className || ''
              const rawCode = Array.isArray(codeEl.props?.children)
                ? codeEl.props.children.join('')
                : String(codeEl.props?.children ?? '')
              const codeString = rawCode.replace(/\n$/, '')
              const match = /language-([^\s]+)/.exec(codeClassName)
              const language = match ? match[1].toLowerCase() : ''

              if (language === 'mermaid') {
                return <MermaidDiagram code={codeString} />
              }
              return <CodeBlock className={codeClassName}>{codeString}</CodeBlock>
            }
            return <CodeBlock>{children}</CodeBlock>
          },
          code({ className: codeClassName, children, ...props }) {
            return (
              <code
                className={codeClassName}
                style={{
                  background: 'rgba(59, 130, 246, 0.08)',
                  color: '#2563eb',
                  border: '1px solid rgba(59, 130, 246, 0.2)',
                  padding: '2px 6px',
                  borderRadius: 4,
                  fontSize: '0.82em',
                  fontFamily: 'var(--font-mono, monospace)',
                  fontWeight: 600,
                  whiteSpace: 'break-spaces',
                }}
                {...props}
              >
                {children}
              </code>
            )
          },
          p({ children }) {
            return <p style={{ margin: '0 0 10px 0', lineHeight: 1.65 }}>{children}</p>
          },
          strong({ children }) {
            return <strong style={{ fontWeight: 700, color: 'var(--text-primary, #0f172a)' }}>{children}</strong>
          },
          em({ children }) {
            return <em style={{ fontStyle: 'italic', color: 'var(--text-secondary, #334155)' }}>{children}</em>
          },
          h1({ children }) {
            return (
              <h1 style={{
                fontSize: '1.25rem',
                fontWeight: 800,
                color: 'var(--text-primary, #0f172a)',
                marginTop: '16px',
                marginBottom: '8px',
                borderBottom: '1px solid var(--border-color, #e2e8f0)',
                paddingBottom: '4px'
              }}>
                {children}
              </h1>
            )
          },
          h2({ children }) {
            return (
              <h2 style={{
                fontSize: '1.1rem',
                fontWeight: 800,
                color: 'var(--text-primary, #0f172a)',
                marginTop: '14px',
                marginBottom: '6px'
              }}>
                {children}
              </h2>
            )
          },
          h3({ children }) {
            return (
              <h3 style={{
                fontSize: '0.95rem',
                fontWeight: 700,
                color: 'var(--text-primary, #0f172a)',
                marginTop: '12px',
                marginBottom: '6px'
              }}>
                {children}
              </h3>
            )
          },
          ul({ children }) {
            return (
              <ul style={{
                paddingLeft: '20px',
                margin: '8px 0 12px 0',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px'
              }}>
                {children}
              </ul>
            )
          },
          ol({ children }) {
            return (
              <ol style={{
                paddingLeft: '20px',
                margin: '8px 0 12px 0',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px'
              }}>
                {children}
              </ol>
            )
          },
          li({ children }) {
            return <li style={{ margin: '2px 0', lineHeight: 1.6 }}>{children}</li>
          },
          blockquote({ children }) {
            return (
              <blockquote style={{
                borderLeft: '4px solid var(--accent-brand, #2563eb)',
                background: 'var(--accent-brand-light, #eff6ff)',
                margin: '10px 0',
                padding: '10px 14px',
                borderRadius: '0 var(--radius-sm, 6px) var(--radius-sm, 6px) 0',
                color: 'var(--text-secondary, #475569)',
                fontSize: '0.875rem',
                borderTop: '1px solid var(--border-color, #e2e8f0)',
                borderRight: '1px solid var(--border-color, #e2e8f0)',
                borderBottom: '1px solid var(--border-color, #e2e8f0)',
              }}>
                {children}
              </blockquote>
            )
          },
          table({ children }) {
            return (
              <div style={{ overflowX: 'auto', margin: '12px 0' }}>
                <table style={{
                  width: '100%',
                  borderCollapse: 'collapse',
                  fontSize: '0.8125rem',
                  border: '1px solid var(--border-color, #e2e8f0)',
                  borderRadius: 6,
                  overflow: 'hidden'
                }}>
                  {children}
                </table>
              </div>
            )
          },
          th({ children }) {
            return (
              <th style={{
                background: 'var(--bg-secondary, #f8fafc)',
                padding: '8px 12px',
                textAlign: 'left',
                fontWeight: 700,
                borderBottom: '2px solid var(--border-color, #e2e8f0)'
              }}>
                {children}
              </th>
            )
          },
          td({ children }) {
            return (
              <td style={{
                padding: '8px 12px',
                borderBottom: '1px solid var(--border-color, #e2e8f0)'
              }}>
                {children}
              </td>
            )
          },
          a({ href, children }) {
            return (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  color: '#2563eb',
                  textDecoration: 'underline',
                  fontWeight: 600
                }}
              >
                {children}
              </a>
            )
          }
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
}
