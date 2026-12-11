import React from 'react'
import { Sparkles, Send } from 'lucide-react'
import FormattedMarkdown from '../FormattedMarkdown'

export default function PRChatPanel({
  chatMessages,
  chatInput,
  setChatInput,
  chatLoading,
  handleChat,
  chatEndRef,
}) {
  return (
    <div className="animate-fade-in-up">
      <div className="glass-card chat-card" style={{ height: 520, background: 'var(--bg-card)' }}>
        <div className="chat-header" style={{ padding: '12px 20px', borderBottom: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', gap: 8 }}>
          <Sparkles size={16} color="var(--status-reviewing)" />
          <span className="chat-header-title" style={{ fontWeight: 700, fontSize: '0.85rem' }}>AI Review Assistant</span>
        </div>

        <div className="chat-messages" style={{ padding: 20 }}>
          {chatMessages.map((msg, i) => (
            <div
              key={i}
              className={`chat-message ${msg.role === 'user' ? 'chat-message-user' : 'chat-message-ai'}`}
            >
              {msg.role === 'user' ? (
                msg.content
              ) : !msg.content && chatLoading && i === chatMessages.length - 1 ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div className="spinner" style={{ width: 12, height: 12, borderWidth: 1.5 }}></div>
                  <span>Formulating response...</span>
                </div>
              ) : (
                <FormattedMarkdown content={msg.content} />
              )}
            </div>
          ))}
          <div ref={chatEndRef} />
        </div>

        <form className="chat-input-area" onSubmit={handleChat} style={{ padding: 16, borderTop: '1px solid var(--border-color)' }}>
          <input
            className="input"
            type="text"
            placeholder="Ask a question about this PR changes, rules or security hotspots..."
            value={chatInput}
            onChange={e => setChatInput(e.target.value)}
            disabled={chatLoading}
            id="chat-input"
            style={{ borderRadius: 'var(--radius-md)' }}
          />
          <button
            type="submit"
            className="btn btn-primary btn-icon"
            disabled={chatLoading || !chatInput.trim()}
            id="chat-send-btn"
          >
            <Send size={16} />
          </button>
        </form>
      </div>
    </div>
  )
}
