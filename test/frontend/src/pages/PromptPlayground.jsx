import { useState, useEffect } from 'react'
import { useAuth } from '../App'
import Header from '../components/Header'
import FormattedMarkdown from '../components/FormattedMarkdown'
import { Play, Sparkles, Sliders, Layers, ChevronRight, HelpCircle, Terminal, Cpu, Clock, AlertCircle, Bot } from 'lucide-react'

const MOCK_DIFFS = {
  sql_injection: `diff --git a/backend/app/db.py b/backend/app/db.py
index a1b2c3d..e5f6g7h 100644
--- a/backend/app/db.py
+++ b/backend/app/db.py
@@ -8,4 +8,4 @@
 def query_user_profile(user_input_id):
     # UNSAFE: vulnerable to SQL injection
-    query = "SELECT * FROM users WHERE id = " + user_input_id
-    return db.execute(query)
+    query = "SELECT * FROM users WHERE id = :id"
+    return db.execute(query, id=user_input_id)`,

  pep8_naming: `diff --git a/backend/app/utils.py b/backend/app/utils.py
index 9876543..1234567 100644
--- a/backend/app/utils.py
+++ b/backend/app/utils.py
@@ -1,5 +1,5 @@
-class myHelperClass:
-    def CalcValue(self, ValX):
-        Temp_result = ValX * 2.5
-        return Temp_result
+class MyHelperClass:
+    def calc_value(self, val_x):
+        temp_result = val_x * 2.5
+        return temp_result`,

  hardcoded_secrets: `diff --git a/backend/app/config.py b/backend/app/config.py
--- a/backend/app/config.py
+++ b/backend/app/config.py
@@ -12,3 +12,3 @@
-STRIPE_API_KEY = "sk_live_51Nz849BnH10293J"
-JWT_SECRET = "my-secret-key-12345"
+STRIPE_API_KEY = os.getenv("STRIPE_API_KEY")
+JWT_SECRET = os.getenv("JWT_SECRET")`
}

const DEFAULT_SYSTEM_PROMPT = `You are a professional code review assistant. Review the provided git diff against organizational standards.
Analyze the code and output validation findings containing:
- rule_id (e.g. RULE-SEC-101)
- category (SECURITY, BUG, STYLE, PERFORMANCE)
- title (short summary)
- description (explain the violation)
- suggestion (clean code fix)`

export default function PromptPlayground() {
  const { token, API_URL } = useAuth()
  const [activeSubTab, setActiveSubTab] = useState('sandbox') // graph | sandbox
  const [selectedModel, setSelectedModel] = useState('gemini-2.5-flash')
  const [providerType, setProviderType] = useState('google')
  const [repos, setRepos] = useState([])
  const [selectedRepoId, setSelectedRepoId] = useState('')
  const [monthlyCap, setMonthlyCap] = useState(1000000)
  const [perPrCap, setPerPrCap] = useState(4000)
  const [systemPrompt, setSystemPrompt] = useState(DEFAULT_SYSTEM_PROMPT)
  const [selectedTemplate, setSelectedTemplate] = useState('sql_injection')
  const [customDiff, setCustomDiff] = useState(MOCK_DIFFS.sql_injection)
  const [isSimulating, setIsSimulating] = useState(false)
  const [simulationResult, setSimulationResult] = useState(null)
  const [simulationError, setSimulationError] = useState('')

  useEffect(() => {
    if (!token) return
    fetch(`${API_URL}/api/github/connected-repos`, {
      headers: { Authorization: `Bearer ${token}` }
    })
      .then(res => (res.ok ? res.json() : []))
      .then(data => setRepos(Array.isArray(data) ? data : []))
      .catch(() => {})
  }, [token, API_URL])

  const promptTokenEstimate = Math.round(((systemPrompt || '').length + (customDiff || '').length) / 4)

  const handleTemplateChange = (e) => {
    const val = e.target.value
    setSelectedTemplate(val)
    setCustomDiff(MOCK_DIFFS[val] || '')
  }

  const handleProviderChange = (nextProvider) => {
    setProviderType(nextProvider)
    if (nextProvider === 'google' && !selectedModel.startsWith('gemini-')) {
      setSelectedModel('gemini-2.5-flash')
    } else if (nextProvider !== 'google' && selectedModel.startsWith('gemini-')) {
      setSelectedModel('llama3')
    }
  }

  const handleRunSimulation = async () => {
    setSimulationError('')
    if (promptTokenEstimate > perPrCap) {
      setSimulationResult({
        markdown_report: `### ❌ Simulation Blocked by Token Budget

*   **Error:** PR token size limit exceeded.
*   **Reason:** The estimated input size of **${promptTokenEstimate} tokens** exceeds the configured per-PR cap of **${perPrCap} tokens**.
*   **Action Required:** Increase the per-PR token cap under Simulation Controls, or optimize the input system prompt and diff fields.`
      })
      return
    }

    setIsSimulating(true)
    setSimulationResult(null)
    try {
      const res = await fetch(`${API_URL}/api/dashboard/playground/simulate`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          system_prompt: systemPrompt,
          diff: customDiff,
          provider_type: providerType,
          model: selectedModel,
          repo_id: selectedRepoId ? Number(selectedRepoId) : null,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        throw new Error(data.detail || `Simulation failed (${res.status})`)
      }
      setSimulationResult(data)
    } catch (err) {
      setSimulationError(err.message || 'Failed to run simulation.')
    } finally {
      setIsSimulating(false)
    }
  }

  return (
    <div style={{ background: '#f8fafc', minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Header />
      <div className="animate-fade-in-up" style={{ padding: '24px 32px', maxWidth: 1200, margin: '0 auto', width: '100%' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
          <div>
            <h1 style={{ margin: 0, fontSize: '1.75rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              Workflow & Prompt Sandbox
            </h1>
            <p style={{ margin: '4px 0 0', color: 'var(--text-muted)', fontSize: '0.88rem' }}>
              Simulate generative AI prompts, model routing, and view the multi-tenant review pipeline.
            </p>
          </div>
        </div>

      {/* Tabs */}
      <div style={{ display: 'flex', borderBottom: '2px solid var(--border-color)', marginBottom: 24 }}>
        <button
          onClick={() => setActiveSubTab('graph')}
          style={{
            padding: '12px 20px',
            fontSize: '0.85rem',
            fontWeight: activeSubTab === 'graph' ? 700 : 500,
            color: activeSubTab === 'graph' ? 'var(--text-primary)' : 'var(--text-muted)',
            background: 'none',
            border: 'none',
            borderBottom: activeSubTab === 'graph' ? '2px solid #3b82f6' : '2px solid transparent',
            cursor: 'pointer',
            marginBottom: -2,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <Layers size={14} /> Workflow Graph
        </button>
        <button
          onClick={() => setActiveSubTab('sandbox')}
          style={{
            padding: '12px 20px',
            fontSize: '0.85rem',
            fontWeight: activeSubTab === 'sandbox' ? 700 : 500,
            color: activeSubTab === 'sandbox' ? 'var(--text-primary)' : 'var(--text-muted)',
            background: 'none',
            border: 'none',
            borderBottom: activeSubTab === 'sandbox' ? '2px solid #3b82f6' : '2px solid transparent',
            cursor: 'pointer',
            marginBottom: -2,
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
        >
          <Sliders size={14} /> Prompt Simulator
        </button>
      </div>

      {/* GRAPH VIEW */}
      {activeSubTab === 'graph' && (
        <div style={{ display: 'grid', gap: 24 }}>
          <div className="glass-card" style={{ padding: 24 }}>
            <h2 style={{ fontSize: '1.1rem', fontWeight: 800, margin: '0 0 8px' }}>Active Review Workflow Graph</h2>
            <p style={{ fontSize: '0.82rem', color: 'var(--text-muted)', margin: '0 0 24px' }}>
              Every pull request event triggers the following asynchronous review sequence.
            </p>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 16, alignItems: 'center' }}>
              <div className="workflow-node" style={{ padding: 16, background: '#f8fafc', border: '1px dashed #cbd5e1', borderRadius: 12, textAlign: 'center' }}>
                <div style={{ fontWeight: 700, fontSize: '0.8rem', color: 'var(--text-primary)', marginBottom: 4 }}>1. Git Event Gateway</div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Webhook opened/updated payload</div>
              </div>
              <div style={{ textAlign: 'center', color: '#94a3b8' }}><ChevronRight size={20} style={{ margin: '0 auto' }} /></div>

              <div className="workflow-node" style={{ padding: 16, background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', borderRadius: 12, textAlign: 'center' }}>
                <div style={{ fontWeight: 700, fontSize: '0.8rem', color: '#3b82f6', marginBottom: 4 }}>2. AST Profiler</div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Extract constructs (AUTH, DB) & lang</div>
              </div>
              <div style={{ textAlign: 'center', color: '#94a3b8' }}><ChevronRight size={20} style={{ margin: '0 auto' }} /></div>

              <div className="workflow-node" style={{ padding: 16, background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', borderRadius: 12, textAlign: 'center' }}>
                <div style={{ fontWeight: 700, fontSize: '0.8rem', color: '#f59e0b', marginBottom: 4 }}>3. Model Router</div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Select model: Pro vs Flash</div>
              </div>
              <div style={{ textAlign: 'center', color: '#94a3b8' }}><ChevronRight size={20} style={{ margin: '0 auto' }} /></div>

              <div className="workflow-node" style={{ padding: 16, background: 'var(--bg-secondary)', border: '1px solid var(--border-color)', borderRadius: 12, textAlign: 'center' }}>
                <div style={{ fontWeight: 700, fontSize: '0.8rem', color: '#10b981', marginBottom: 4 }}>4. Hybrid RAG</div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Filter Vector standards by AST tags</div>
              </div>
              <div style={{ textAlign: 'center', color: '#94a3b8' }}><ChevronRight size={20} style={{ margin: '0 auto' }} /></div>

              <div className="workflow-node" style={{ padding: 16, background: '#eff6ff', border: '1.5px solid #3b82f6', borderRadius: 12, textAlign: 'center' }}>
                <div style={{ fontWeight: 700, fontSize: '0.8rem', color: '#1d4ed8', marginBottom: 4 }}>5. Verification Guard</div>
                <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>Strict JSON rule id mapping checking</div>
              </div>
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 20 }}>
            <div className="glass-card" style={{ padding: 20 }}>
              <h3 style={{ fontSize: '0.95rem', fontWeight: 700, margin: '0 0 8px' }}>Pre-Retrieval AST Parsing</h3>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                Instead of searching vector guidelines with the raw code diff, the engine parses files with tree-sitter context on commit, identifying modified imports and decorators. This filters guidelines to only relative items, reducing noise.
              </p>
            </div>
            <div className="glass-card" style={{ padding: 20 }}>
              <h3 style={{ fontSize: '0.95rem', fontWeight: 700, margin: '0 0 8px' }}>Intelligent Model Routing</h3>
              <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', lineHeight: 1.5 }}>
                To optimize token costs, the platform routes styling, HTML, tests and documentation edits to fast, lightweight models. Critical business layers, database operations and routing decorators route to high-capacity models.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* SANDBOX VIEW */}
      {activeSubTab === 'sandbox' && (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 24, alignItems: 'start' }}>
          
          {/* Inputs Panel */}
          <div className="glass-card" style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
              <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700 }}>Simulation Controls</h3>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Config</span>
            </div>

            <div style={{ display: 'grid', gap: 12 }}>
              <div style={{ display: 'grid', gap: 6 }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Repository Context (Optional)</label>
                <select
                  value={selectedRepoId}
                  onChange={(e) => setSelectedRepoId(e.target.value)}
                  className="input"
                  style={{ height: 36 }}
                >
                  <option value="">Global Profile (No specific repository)</option>
                  {repos.map(r => (
                    <option key={r.id} value={r.id}>{r.full_name || r.name}</option>
                  ))}
                </select>
              </div>

              <div style={{ display: 'grid', gap: 6 }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Model Provider</label>
                <select
                  value={providerType}
                  onChange={(e) => handleProviderChange(e.target.value)}
                  className="input"
                  style={{ height: 36 }}
                >
                  <option value="google">Google Gemini (Cloud SaaS)</option>
                  <option value="ollama">Ollama (Offline Private Cloud)</option>
                  <option value="openai_compatible">vLLM / Custom OpenAI-Compatible (Offline)</option>
                </select>
              </div>

              {providerType !== 'google' ? (
                <div style={{ display: 'grid', gap: 6 }}>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Offline Model Name</label>
                  <input
                    type="text"
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    className="input"
                    placeholder="e.g. llama3, mistral"
                    style={{ height: 36 }}
                  />
                </div>
              ) : (
                <div style={{ display: 'grid', gap: 6 }}>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Select Model</label>
                  <select
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    className="input"
                    style={{ height: 36 }}
                  >
                    <option value="gemini-2.5-flash">Gemini 2.5 Flash (Light / Cost-Effective)</option>
                    <option value="gemini-2.5-pro">Gemini 2.5 Pro (Premium / Complex reasoning)</option>
                  </select>
                </div>
              )}

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div style={{ display: 'grid', gap: 6 }}>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Monthly Cap (Tokens)</label>
                  <input
                    type="number"
                    value={monthlyCap}
                    onChange={(e) => setMonthlyCap(Number(e.target.value))}
                    className="input"
                    style={{ height: 36 }}
                  />
                </div>
                <div style={{ display: 'grid', gap: 6 }}>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Per-PR Cap (Tokens)</label>
                  <input
                    type="number"
                    value={perPrCap}
                    onChange={(e) => setPerPrCap(Number(e.target.value))}
                    className="input"
                    style={{ height: 36 }}
                  />
                </div>
              </div>

              <div style={{ background: 'var(--bg-secondary)', padding: '10px 14px', borderRadius: 8, display: 'flex', justifyContent: 'space-between', alignItems: 'center', border: '1px solid var(--border-color)' }}>
                <span style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Estimated Token Size:</span>
                <span style={{
                  fontSize: '0.75rem',
                  fontWeight: 800,
                  padding: '2px 8px',
                  borderRadius: 4,
                  background: promptTokenEstimate > perPrCap ? 'rgba(239, 68, 68, 0.15)' : 'rgba(16, 185, 129, 0.15)',
                  color: promptTokenEstimate > perPrCap ? '#ef4444' : '#10b981'
                }}>
                  {promptTokenEstimate} / {perPrCap} Tokens
                </span>
              </div>

              <div style={{ display: 'grid', gap: 6 }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>System Prompt</label>
                <textarea
                  value={systemPrompt}
                  onChange={(e) => setSystemPrompt(e.target.value)}
                  rows={6}
                  className="input"
                  style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', lineHeight: 1.4 }}
                />
              </div>

              <div style={{ display: 'grid', gap: 6 }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Select Diff Template</label>
                <select
                  value={selectedTemplate}
                  onChange={handleTemplateChange}
                  className="input"
                  style={{ height: 36 }}
                >
                  <option value="sql_injection">SQL Injection Vulnerability</option>
                  <option value="pep8_naming">PEP-8 Style Violations</option>
                  <option value="hardcoded_secrets">Hardcoded API Secrets</option>
                </select>
              </div>

              <div style={{ display: 'grid', gap: 6 }}>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)' }}>Code Diff to Analyze</label>
                <textarea
                  value={customDiff}
                  onChange={(e) => setCustomDiff(e.target.value)}
                  rows={8}
                  className="input"
                  style={{ fontFamily: 'var(--font-mono)', fontSize: '0.72rem', background: 'var(--bg-secondary)', color: 'var(--text-primary)' }}
                />
              </div>

              <button
                onClick={handleRunSimulation}
                disabled={isSimulating}
                className="btn btn-primary"
                style={{ width: '100%', justifyContent: 'center', height: 38 }}
              >
                {isSimulating ? (
                  <>Simulating Review...</>
                ) : (
                  <>
                    <Play size={14} /> Run Prompt Simulation
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Results Output Panel */}
          <div className="glass-card" style={{ padding: 20, minHeight: 480, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                <Terminal size={14} color="var(--text-muted)" /> Simulation Output
              </h3>
              {simulationResult && (
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  {(simulationResult.executed_model || simulationResult.model) && (
                    <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '2px 8px', borderRadius: 10, background: 'rgba(59,130,246,0.1)', color: '#2563eb', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Bot size={11} /> {simulationResult.executed_model || simulationResult.model}
                    </span>
                  )}
                  {simulationResult.tokens_estimated != null && (
                    <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '2px 8px', borderRadius: 10, background: 'var(--bg-secondary)', color: 'var(--text-secondary)', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Cpu size={11} /> {simulationResult.tokens_estimated} tokens
                    </span>
                  )}
                  {simulationResult.latency_ms != null && (
                    <span style={{ fontSize: '0.68rem', fontWeight: 700, padding: '2px 8px', borderRadius: 10, background: 'rgba(16,185,129,0.1)', color: '#059669', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Clock size={11} /> {simulationResult.latency_ms} ms
                    </span>
                  )}
                </div>
              )}
            </div>

            {simulationError && (
              <div style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: '10px 14px',
                borderRadius: 8,
                background: 'var(--accent-red-light)',
                color: 'var(--accent-red)',
                border: '1px solid rgba(239, 68, 68, 0.2)',
                fontSize: '0.8rem',
                fontWeight: 600,
              }}>
                <AlertCircle size={15} />
                <span>{simulationError}</span>
              </div>
            )}

            {isSimulating ? (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 12 }}>
                <div className="spinner" style={{ width: 24, height: 24 }}></div>
                <div style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Running live prompt simulation against {selectedModel}...</div>
              </div>
            ) : simulationResult ? (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 16 }}>
                {simulationResult.walkthrough && (
                  <div style={{ padding: 14, borderRadius: 8, background: 'var(--bg-primary)', border: '1px solid var(--border-color)' }}>
                    <div style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--accent-brand)', textTransform: 'uppercase', marginBottom: 8 }}>
                      Walkthrough & Architecture
                    </div>
                    <FormattedMarkdown content={simulationResult.walkthrough} />
                  </div>
                )}

                {simulationResult.markdown_report && (
                  <div>
                    <FormattedMarkdown content={simulationResult.markdown_report} />
                  </div>
                )}

                {Array.isArray(simulationResult.findings) && simulationResult.findings.length > 0 && (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                    <div style={{ fontSize: '0.78rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                      Structured Findings ({simulationResult.findings.length})
                    </div>
                    {simulationResult.findings.map((f, idx) => (
                      <div key={idx} className="glass-card" style={{ padding: 12, borderLeft: '3px solid var(--accent-primary)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap', marginBottom: 4 }}>
                          <span style={{ fontSize: '0.62rem', fontWeight: 800, padding: '1px 6px', borderRadius: 4, background: 'rgba(239,68,68,0.1)', color: '#ef4444' }}>
                            {f.severity || 'MEDIUM'}
                          </span>
                          <span style={{ fontSize: '0.62rem', fontWeight: 700, padding: '1px 6px', borderRadius: 4, background: 'var(--bg-secondary)', color: 'var(--text-secondary)' }}>
                            {f.category || 'REVIEW'}
                          </span>
                          {f.rule_id && (
                            <span style={{ fontSize: '0.65rem', fontFamily: 'var(--font-mono)', color: '#2563eb' }}>{f.rule_id}</span>
                          )}
                          {f.file_path && (
                            <span style={{ fontSize: '0.65rem', fontFamily: 'var(--font-mono)', color: 'var(--text-muted)', marginLeft: 'auto' }}>
                              {f.file_path}{f.line_number ? `:${f.line_number}` : ''}
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4 }}>{f.title}</div>
                        <div style={{ fontSize: '0.76rem', color: 'var(--text-secondary)' }}>
                          <FormattedMarkdown content={f.description} />
                        </div>
                        {f.suggestion && (
                          <pre style={{ marginTop: 8, background: '#f0fdf4', border: '1px solid #bbf7d0', padding: 8, borderRadius: 6, fontSize: '0.7rem', overflowX: 'auto', whiteSpace: 'pre-wrap' }}>
                            {f.suggestion}
                          </pre>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', textAlign: 'center', padding: 24 }}>
                <HelpCircle size={32} style={{ marginBottom: 12 }} />
                <h4 style={{ margin: 0, fontSize: '0.88rem', color: 'var(--text-primary)' }}>No Simulation Run Yet</h4>
                <p style={{ margin: '6px 0 0', fontSize: '0.78rem' }}>
                  Adjust configuration controls and click "Run Prompt Simulation" to check outputs.
                </p>
              </div>
            )}
          </div>
        </div>
      )}
      </div>
    </div>
  )
}
