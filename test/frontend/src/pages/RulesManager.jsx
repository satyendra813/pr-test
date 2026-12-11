/**
 * RulesManager.jsx — Quality Profile Rules Configuration dashboard.
 *
 * Implements full CRUD operations for rules catalog (including adding, editing, and deleting rules),
 * and adds an AI-powered generator wizard using Gemini to automatically generate multiple code guidelines.
 * Rules are repo-scoped: each repo can have its own custom rules in addition to global/default rules.
 */
import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../App'
import Header from '../components/Header'
import FormattedMarkdown from '../components/FormattedMarkdown'
import {
  ArrowLeft, Shield, Bug, Eye, Zap, Flame, Clock, CheckCircle,
  XCircle, Filter, BookOpen, AlertTriangle, ShieldCheck, Info,
  ChevronDown, ChevronUp, Search, Settings, Plus, Sparkles, Trash2, Edit2, X,
  Check, CheckSquare, Square, Loader2
} from 'lucide-react'

const CATEGORY_BADGES = {
  BUG: 'badge-bug',
  SECURITY: 'badge-security',
  PERFORMANCE: 'badge-performance',
  STYLE: 'badge-style',
  BEST_PRACTICE: 'badge-info',
  DOCUMENTATION: 'badge-info',
}

const SEVERITIES = ['CRITICAL', 'HIGH', 'MEDIUM', 'LOW', 'INFO']
const CATEGORIES = ['BUG', 'SECURITY', 'PERFORMANCE', 'STYLE', 'BEST_PRACTICE', 'DOCUMENTATION']

const sevColors = {
  CRITICAL: '#ef4444',
  HIGH: '#f97316',
  MEDIUM: '#f59e0b',
  LOW: '#84cc16',
  INFO: '#64748b',
}

export default function RulesManager() {
  const { token, API_URL } = useAuth()
  const navigate = useNavigate()

  const [repos, setRepos] = useState([])
  const [selectedRepoId, setSelectedRepoId] = useState(null)
  const [rules, setRules] = useState([])
  const [loading, setLoading] = useState(true)
  const [categoryFilter, setCategoryFilter] = useState('ALL')
  const [searchQuery, setSearchQuery] = useState('')
  const [expandedRuleId, setExpandedRuleId] = useState(null)
  const [updatingRuleId, setUpdatingRuleId] = useState(null)
  const [ruleExclusions, setRuleExclusions] = useState({})
  const [loadingExclusionsForRule, setLoadingExclusionsForRule] = useState(null)
  const [exclusionDrafts, setExclusionDrafts] = useState({})

  // Custom rule creation / edit modal states
  const [isRuleModalOpen, setIsRuleModalOpen] = useState(false)
  const [isEditMode, setIsEditMode] = useState(false)
  const [ruleForm, setRuleForm] = useState({
    rule_id: '',
    title: '',
    description: '',
    category: 'BUG',
    severity: 'MEDIUM',
    impact: '',
    remediation: '',
    non_compliant: '',
    compliant: '',
    remediation_minutes: 10,
    repo_id: null
  })

  // AI generator wizard states
  const [isAiModalOpen, setIsAiModalOpen] = useState(false)
  const [aiWizardStep, setAiWizardStep] = useState(1) // 1=input, 2=review, 3=saving
  const [aiTechInput, setAiTechInput] = useState('')
  const [aiDescInput, setAiDescInput] = useState('')
  const [aiRepoId, setAiRepoId] = useState(null)
  const [aiGenerating, setAiGenerating] = useState(false)
  const [generatedRules, setGeneratedRules] = useState([])
  const [selectedGeneratedRules, setSelectedGeneratedRules] = useState(new Set())
  const [aiAgreed, setAiAgreed] = useState(false)
  const [aiSaving, setAiSaving] = useState(false)

  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

  useEffect(() => {
    fetchInitialData()
  }, [])

  const fetchGlobalRulesFallback = async () => {
    setLoading(true)
    try {
      const res = await fetch(`${API_URL}/api/dashboard/rules`, { headers })
      if (res.ok) {
        const data = await res.json()
        setRules(Array.isArray(data) ? data : (data.rules || []))
      }
    } catch (err) {
      // Optional endpoint when no repo is connected
    } finally {
      setLoading(false)
    }
  }

  const fetchInitialData = async () => {
    setLoading(true)
    try {
      // Fetch connected repositories directly
      const reposRes = await fetch(`${API_URL}/api/github/connected-repos`, { headers })
      if (reposRes.ok) {
        const repoList = await reposRes.json()
        // Map repository shape to match selector needs
        const mappedRepos = repoList.map(r => ({
          id: r.id,
          name: r.full_name
        }))
        setRepos(mappedRepos)
        if (mappedRepos.length > 0) {
          setSelectedRepoId(mappedRepos[0].id)
        } else {
          await fetchGlobalRulesFallback()
        }
      } else {
        await fetchGlobalRulesFallback()
      }
    } catch (err) {
      console.error('Failed to load initial repo data:', err)
      setLoading(false)
    }
  }

  const fetchRules = async (repoId) => {
    if (!repoId) {
      await fetchGlobalRulesFallback()
      return
    }
    setLoading(true)
    try {
      const res = await fetch(`${API_URL}/api/dashboard/repos/${repoId}/rules`, { headers })
      if (res.ok) {
        const data = await res.json()
        setRules(data.rules || [])
      }
    } catch (err) {
      console.error('Failed to fetch rules:', err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (selectedRepoId) {
      fetchRules(selectedRepoId)
    }
  }, [selectedRepoId])

  const handleToggleRule = async (ruleId, currentEnabled) => {
    if (!selectedRepoId) return
    setUpdatingRuleId(ruleId)
    try {
      const rule = rules.find(r => r.rule_id === ruleId)
      const res = await fetch(`${API_URL}/api/dashboard/repos/${selectedRepoId}/rules/${ruleId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          enabled: !currentEnabled,
          custom_severity: rule.severity !== rule.default_severity ? rule.severity : null
        })
      })
      if (res.ok) {
        setRules(prev => prev.map(r => r.rule_id === ruleId ? { ...r, enabled: !currentEnabled } : r))
      }
    } catch (err) {
      console.error('Failed to toggle rule:', err)
    } finally {
      setUpdatingRuleId(null)
    }
  }

  const handleSeverityChange = async (ruleId, newSeverity) => {
    if (!selectedRepoId) return
    setUpdatingRuleId(ruleId)
    try {
      const rule = rules.find(r => r.rule_id === ruleId)
      const res = await fetch(`${API_URL}/api/dashboard/repos/${selectedRepoId}/rules/${ruleId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          enabled: rule.enabled,
          custom_severity: newSeverity
        })
      })
      if (res.ok) {
        setRules(prev => prev.map(r => r.rule_id === ruleId ? { ...r, severity: newSeverity } : r))
      }
    } catch (err) {
      console.error('Failed to update severity:', err)
    } finally {
      setUpdatingRuleId(null)
    }
  }

  const handleSaveRule = async (e) => {
    e.preventDefault()
    const method = isEditMode ? 'PUT' : 'POST'
    const endpoint = isEditMode ? `${API_URL}/api/dashboard/rules/${ruleForm.rule_id}` : `${API_URL}/api/dashboard/rules`

    const payload = { ...ruleForm }
    if (!isEditMode) {
      payload.repo_id = ruleForm.repo_id === '' || ruleForm.repo_id === null ? null : Number(ruleForm.repo_id)
    }

    try {
      const res = await fetch(endpoint, {
        method,
        headers,
        body: JSON.stringify(payload)
      })
      if (res.ok) {
        const saved = await res.json().catch(() => null)
        setIsRuleModalOpen(false)
        if (selectedRepoId) {
          fetchRules(selectedRepoId)
        } else if (saved) {
          setRules(prev => {
            const exists = prev.some(r => r.rule_id === saved.rule_id)
            const normalized = { ...saved, enabled: saved.enabled !== false, is_custom: true }
            return exists
              ? prev.map(r => (r.rule_id === saved.rule_id ? { ...r, ...normalized } : r))
              : [normalized, ...prev]
          })
        }
      } else {
        const errData = await res.json()
        alert(errData.detail || 'Failed to save rule')
      }
    } catch (err) {
      alert(`Error saving rule: ${err.message}`)
    }
  }

  const loadExclusionsForRule = async (ruleId) => {
    if (!selectedRepoId) return
    setLoadingExclusionsForRule(ruleId)
    try {
      const res = await fetch(`${API_URL}/api/dashboard/repos/${selectedRepoId}/rules/${ruleId}/exclusions`, { headers })
      if (res.ok) {
        const data = await res.json()
        setRuleExclusions(prev => ({ ...prev, [ruleId]: data.exclusions || [] }))
      }
    } catch (err) {
      console.error('Failed to load exclusions:', err)
    } finally {
      setLoadingExclusionsForRule(null)
    }
  }

  const handleAddExclusion = async (ruleId) => {
    const draft = exclusionDrafts[ruleId] || {}
    const pattern = (draft.pattern || '').trim()
    const reason = (draft.reason || '').trim()
    if (!selectedRepoId || !pattern) return
    try {
      const res = await fetch(`${API_URL}/api/dashboard/repos/${selectedRepoId}/rules/${ruleId}/exclusions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ path_pattern: pattern, reason: reason || null })
      })
      if (res.ok) {
        const exclusion = await res.json()
        setRuleExclusions(prev => ({
          ...prev,
          [ruleId]: [...(prev[ruleId] || []), exclusion]
        }))
        setExclusionDrafts(prev => ({ ...prev, [ruleId]: { pattern: '', reason: '' } }))
      } else {
        const errData = await res.json()
        alert(errData.detail || 'Failed to add exclusion')
      }
    } catch (err) {
      console.error('Failed to add exclusion:', err)
    }
  }

  const handleRemoveExclusion = async (ruleId, exclusionId) => {
    if (!selectedRepoId) return
    try {
      const res = await fetch(`${API_URL}/api/dashboard/repos/${selectedRepoId}/rules/${ruleId}/exclusions/${exclusionId}`, {
        method: 'DELETE',
        headers,
      })
      if (res.ok) {
        setRuleExclusions(prev => ({
          ...prev,
          [ruleId]: (prev[ruleId] || []).filter(e => e.id !== exclusionId)
        }))
      } else {
        const errData = await res.json()
        alert(errData.detail || 'Failed to remove exclusion')
      }
    } catch (err) {
      console.error('Failed to remove exclusion:', err)
    }
  }

  const handleExpandRule = (ruleId) => {
    const nextId = expandedRuleId === ruleId ? null : ruleId
    setExpandedRuleId(nextId)
    if (nextId) {
      loadExclusionsForRule(ruleId)
    }
  }

  const handleDeleteRule = async (ruleId) => {
    if (!window.confirm(`Are you sure you want to permanently delete custom rule '${ruleId}'?`)) return
    try {
      const res = await fetch(`${API_URL}/api/dashboard/rules/${ruleId}`, {
        method: 'DELETE',
        headers
      })
      if (res.ok) {
        if (selectedRepoId) {
          fetchRules(selectedRepoId)
        } else {
          setRules(prev => prev.filter(r => r.rule_id !== ruleId))
        }
      } else {
        const errData = await res.json()
        alert(errData.detail || 'Failed to delete rule')
      }
    } catch (err) {
      console.error(err)
    }
  }

  const handleEditRuleClick = (rule) => {
    setRuleForm({
      rule_id: rule.rule_id,
      title: rule.title,
      description: rule.description,
      category: rule.category,
      severity: rule.default_severity || rule.severity,
      impact: rule.impact || '',
      remediation: rule.remediation || '',
      non_compliant: rule.non_compliant || '',
      compliant: rule.compliant || '',
      remediation_minutes: rule.remediation_minutes || 10,
      repo_id: rule.repo_id || null
    })
    setIsEditMode(true)
    setIsRuleModalOpen(true)
  }

  const handleCreateRuleClick = () => {
    setRuleForm({
      rule_id: '',
      title: '',
      description: '',
      category: 'BUG',
      severity: 'MEDIUM',
      impact: '',
      remediation: '',
      non_compliant: '',
      compliant: '',
      remediation_minutes: 10,
      repo_id: selectedRepoId
    })
    setIsEditMode(false)
    setIsRuleModalOpen(true)
  }

  // ── AI Rule Generation Wizard ──────────────────────────────────

  const openAiWizard = () => {
    setAiWizardStep(1)
    setAiTechInput('')
    setAiDescInput('')
    setAiRepoId(selectedRepoId)
    setGeneratedRules([])
    setSelectedGeneratedRules(new Set())
    setAiAgreed(false)
    setAiSaving(false)
    setAiGenerating(false)
    setIsAiModalOpen(true)
  }

  const handleGenerateAiRules = async () => {
    if (!aiTechInput.trim()) {
      alert('Please specify at least one technology (e.g., React, Python Flask, etc.)')
      return
    }
    if (!aiRepoId) {
      alert('Please select a repository to scope these rules to.')
      return
    }
    setAiGenerating(true)
    try {
      const res = await fetch(`${API_URL}/api/dashboard/rules/generate-ai`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          technologies: aiTechInput,
          description: aiDescInput,
          repo_id: aiRepoId
        })
      })
      if (res.ok) {
        const data = await res.json()
        const rulesArr = data.rules || []
        setGeneratedRules(rulesArr)
        // Select all by default
        setSelectedGeneratedRules(new Set(rulesArr.map((_, i) => i)))
        setAiWizardStep(2)
      } else {
        const errData = await res.json()
        alert(errData.detail || 'AI failed to generate rules')
      }
    } catch (err) {
      alert(err.message)
    } finally {
      setAiGenerating(false)
    }
  }

  const toggleGeneratedRule = (index) => {
    setSelectedGeneratedRules(prev => {
      const next = new Set(prev)
      if (next.has(index)) {
        next.delete(index)
      } else {
        next.add(index)
      }
      return next
    })
  }

  const toggleAllGeneratedRules = () => {
    if (selectedGeneratedRules.size === generatedRules.length) {
      setSelectedGeneratedRules(new Set())
    } else {
      setSelectedGeneratedRules(new Set(generatedRules.map((_, i) => i)))
    }
  }

  const handleBatchSaveRules = async () => {
    if (!aiAgreed) {
      alert('Please confirm that you have reviewed the rules.')
      return
    }
    if (selectedGeneratedRules.size === 0) {
      alert('Please select at least one rule to save.')
      return
    }

    setAiSaving(true)
    try {
      const selectedRulesList = generatedRules
        .filter((_, i) => selectedGeneratedRules.has(i))
        .map(r => ({
          rule_id: r.rule_id || `RULE-AI-${Date.now()}-${Math.random().toString(36).substring(2, 6).toUpperCase()}`,
          title: r.title,
          description: r.description,
          category: r.category || 'BEST_PRACTICE',
          severity: r.severity || 'MEDIUM',
          impact: r.impact || '',
          remediation: r.remediation || '',
          non_compliant: r.non_compliant || '',
          compliant: r.compliant || '',
          remediation_minutes: r.remediation_minutes || 10,
          repo_id: aiRepoId
        }))

      const res = await fetch(`${API_URL}/api/dashboard/rules/batch-save`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          repo_id: aiRepoId,
          rules: selectedRulesList
        })
      })

      if (res.ok) {
        const result = await res.json()
        setIsAiModalOpen(false)
        // If the AI repo matches the currently selected repo, refresh
        if (aiRepoId === selectedRepoId) {
          fetchRules(selectedRepoId)
        } else {
          setSelectedRepoId(aiRepoId)
        }
        alert(`Successfully saved ${result.saved_count} rules!`)
      } else {
        const errData = await res.json()
        alert(errData.detail || 'Failed to save rules')
      }
    } catch (err) {
      alert(`Error saving rules: ${err.message}`)
    } finally {
      setAiSaving(false)
    }
  }

  // ── Filtering ──────────────────────────────────────────────────

  const filteredRules = rules.filter(r => {
    if (categoryFilter !== 'ALL' && r.category !== categoryFilter) return false
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase()
      return (
        r.rule_id.toLowerCase().includes(query) ||
        r.title.toLowerCase().includes(query) ||
        r.description.toLowerCase().includes(query)
      )
    }
    return true
  })

  return (
    <div style={{ background: '#f8fafc', minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Header />

      <div className="container page-section" style={{ padding: '24px 20px', maxWidth: 1200, margin: '0 auto', width: '100%', paddingBottom: '56px' }}>
        
        {/* Back Link */}
        <div style={{ marginBottom: 20 }}>
          <button className="btn btn-secondary btn-sm" onClick={() => navigate('/')} id="back-to-dashboard" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <ArrowLeft size={14} /> Back to Dashboard
          </button>
        </div>

        {/* Header Section */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, flexWrap: 'wrap', gap: 16 }}>
          <div>
            <h1 style={{ fontSize: '1.5rem', fontWeight: 800, display: 'flex', alignItems: 'center', gap: 8, margin: 0 }}>
              <Settings size={22} color="var(--accent-brand)" />
              Quality Profiles & Rules
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: 4, margin: 0 }}>
              Define rule definitions, toggle active checks, or use AI to generate new guidelines.
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button className="btn btn-secondary" onClick={handleCreateRuleClick}>
              <Plus size={14} /> Add Custom Rule
            </button>
            <button className="btn btn-primary" onClick={openAiWizard}>
              <Sparkles size={14} /> Generate Rules with AI
            </button>
            {/* Repo Selector */}
            <select
              value={selectedRepoId || ''}
              onChange={e => setSelectedRepoId(e.target.value ? Number(e.target.value) : null)}
              className="input"
              style={{ width: 'auto', padding: '6px 12px', fontSize: '0.8125rem' }}
              disabled={loading && repos.length === 0}
            >
              {repos.length === 0 ? (
                <option value="">Global Rules (No Connected Repos)</option>
              ) : (
                repos.map(repo => (
                  <option key={repo.id} value={repo.id}>{repo.name}</option>
                ))
              )}
            </select>
          </div>
        </div>

        {/* Loading Spinner */}
        {loading && rules.length === 0 ? (
          <div className="loading-container">
            <div className="spinner"></div>
          </div>
        ) : (
          <>
            {/* Filter and Search Bar */}
            <div className="glass-card" style={{ padding: '12px 16px', marginBottom: 20, display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap', background: 'var(--bg-card)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 6, flex: 1, minWidth: 240 }}>
                <Search size={16} color="var(--text-muted)" />
                <input
                  type="text"
                  placeholder="Search rules catalog by ID, name or description..."
                  value={searchQuery}
                  onChange={e => setSearchQuery(e.target.value)}
                  className="input"
                  style={{ border: 'none', padding: 4, background: 'transparent', fontSize: '0.85rem' }}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <Filter size={14} color="var(--text-muted)" />
                <select
                  value={categoryFilter}
                  onChange={e => setCategoryFilter(e.target.value)}
                  className="input"
                  style={{ padding: '6px 12px', fontSize: '0.8125rem', width: 'auto', height: 30 }}
                >
                  <option value="ALL">All Categories</option>
                  {CATEGORIES.map(c => (
                    <option key={c} value={c}>{c}</option>
                  ))}
                </select>
              </div>
            </div>

            {/* Rules List */}
            {filteredRules.length === 0 ? (
              <div className="glass-card empty-state" style={{ padding: 40, textAlign: 'center' }}>
                <Info size={28} color="var(--text-muted)" />
                <h3 className="empty-state-title" style={{ marginTop: 12 }}>No rules match your filters</h3>
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                {filteredRules.map(rule => {
                  const isExpanded = expandedRuleId === rule.rule_id
                  const isSaving = updatingRuleId === rule.rule_id
                  return (
                    <div
                      key={rule.rule_id}
                      className="glass-card"
                      style={{
                        padding: '16px 20px',
                        opacity: rule.enabled ? 1 : 0.65,
                        borderLeft: `4px solid ${rule.enabled ? 'var(--accent-brand)' : 'var(--border-color)'}`,
                        transition: 'all var(--transition-base)',
                        background: 'var(--bg-card)',
                        cursor: 'pointer',
                        boxShadow: 'var(--shadow-sm)'
                      }}
                      onClick={() => handleExpandRule(rule.rule_id)}
                      onMouseEnter={(e) => { if (rule.enabled) { e.currentTarget.style.boxShadow = 'var(--shadow-md)'; } }}
                      onMouseLeave={(e) => { e.currentTarget.style.boxShadow = 'var(--shadow-sm)'; }}
                    >
                      {/* Top Row: Info and Toggles */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flex: 1, minWidth: 260 }}>
                          <input
                            type="checkbox"
                            checked={rule.enabled}
                            onChange={(e) => { e.stopPropagation(); handleToggleRule(rule.rule_id, rule.enabled) }}
                            disabled={isSaving}
                            style={{ width: 16, height: 16, cursor: 'pointer' }}
                            onClick={e => e.stopPropagation()}
                          />
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <span style={{ fontFamily: 'monospace', fontSize: '0.75rem', color: 'var(--text-muted-light)', fontWeight: 600 }}>
                                {rule.rule_id}
                              </span>
                              <span className={`badge ${CATEGORY_BADGES[rule.category]}`}>
                                {rule.category}
                              </span>
                              {rule.is_custom && (
                                <span style={{ fontSize: '0.625rem', background: 'var(--accent-brand-light)', color: 'var(--accent-brand)', padding: '2px 6px', borderRadius: 4, fontWeight: 700, border: '1px solid rgba(59, 130, 246, 0.15)' }}>
                                  CUSTOM
                                </span>
                              )}
                              {rule.repo_id && (
                                <span style={{ fontSize: '0.625rem', background: 'var(--status-pending-light)', color: 'var(--status-pending)', padding: '2px 6px', borderRadius: 4, fontWeight: 700, border: '1px solid rgba(234, 179, 8, 0.15)' }}>
                                  REPO-SPECIFIC
                                </span>
                              )}
                            </div>
                            <h3 style={{ fontSize: '0.9375rem', fontWeight: 700, marginTop: 4, color: 'var(--text-primary)', margin: 0 }}>
                              {rule.title}
                            </h3>
                          </div>
                        </div>

                        {/* Severity Override & Actions */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }} onClick={e => e.stopPropagation()}>
                          <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Severity:</span>
                          <select
                            value={rule.severity}
                            onChange={e => handleSeverityChange(rule.rule_id, e.target.value)}
                            disabled={isSaving || !rule.enabled}
                            style={{
                              fontSize: '0.75rem',
                              fontWeight: 600,
                              padding: '4px 8px',
                              borderRadius: 6,
                              border: '1px solid var(--border-color)',
                              background: 'var(--bg-secondary)',
                              color: sevColors[rule.severity],
                              cursor: 'pointer',
                              height: 30
                            }}
                          >
                            {SEVERITIES.map(sev => (
                              <option key={sev} value={sev}>{sev}</option>
                            ))}
                          </select>

                          {rule.is_custom && (
                            <div style={{ display: 'flex', gap: 4 }}>
                              <button
                                onClick={(e) => { e.stopPropagation(); handleEditRuleClick(rule) }}
                                className="btn btn-secondary btn-sm"
                                style={{ height: 30, padding: 6 }}
                              >
                                <Edit2 size={12} />
                              </button>
                              <button
                                onClick={(e) => { e.stopPropagation(); handleDeleteRule(rule.rule_id) }}
                                className="btn btn-secondary btn-sm"
                                style={{ height: 30, padding: 6, color: 'var(--accent-red)' }}
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          )}

                          <button
                            onClick={(e) => {
                              e.stopPropagation()
                              handleToggleRule(rule.rule_id, rule.enabled)
                            }}
                            disabled={isSaving || !selectedRepoId}
                            className="btn btn-secondary btn-sm"
                            style={{
                              height: 30,
                              padding: '4px 12px',
                              color: rule.enabled ? 'var(--accent-red)' : 'var(--status-approved)',
                              borderColor: rule.enabled ? 'rgba(239, 68, 68, 0.25)' : 'rgba(16, 185, 129, 0.25)',
                            }}
                          >
                            {isSaving ? 'Saving…' : rule.enabled ? 'Disable' : 'Enable'}
                          </button>

                          {/* Expand Details Trigger */}
                          <button
                            onClick={(e) => { e.stopPropagation(); handleExpandRule(rule.rule_id) }}
                            style={{
                              background: 'none',
                              border: 'none',
                              color: 'var(--text-muted)',
                              cursor: 'pointer',
                              padding: 4,
                            }}
                          >
                            {isExpanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
                          </button>
                        </div>
                      </div>

                      {/* Expanded Section (Detailed explanation + compliant/non-compliant examples) */}
                      {isExpanded && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid var(--border-color)', fontSize: '0.8125rem', cursor: 'default' }}
                        >
                          <FormattedMarkdown content={rule.description} style={{ marginBottom: 12 }} />

                          <div style={{ display: 'grid', gap: 12, marginBottom: 16 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: '0.9rem' }}>
                              <span>Enabled</span>
                              <strong>{rule.enabled ? 'Yes' : 'No'}</strong>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: '0.9rem' }}>
                              <span>Current Severity</span>
                              <strong>{rule.severity}</strong>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: '0.9rem' }}>
                              <span>Historical Exclusions</span>
                              <strong>{(ruleExclusions[rule.rule_id] || []).length}</strong>
                            </div>
                            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10, fontSize: '0.9rem' }}>
                              <span>Detection Count</span>
                              <strong>{rule.detection_count ?? '—'}</strong>
                            </div>
                          </div>

                          {rule.impact && (
                            <div style={{ marginBottom: 16 }}>
                              <h4 style={{ fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                                <AlertTriangle size={12} /> Impact
                              </h4>
                              <FormattedMarkdown content={rule.impact} />
                            </div>
                          )}

                          {rule.remediation && (
                            <div style={{ marginBottom: 16 }}>
                              <h4 style={{ fontWeight: 700, color: 'var(--text-primary)', marginBottom: 4, display: 'flex', alignItems: 'center', gap: 4 }}>
                                <BookOpen size={12} /> How to fix it
                              </h4>
                              <FormattedMarkdown content={rule.remediation} />
                            </div>
                          )}

                          {ruleExclusions[rule.rule_id] && (
                            <div style={{ marginBottom: 16, padding: 14, background: 'var(--bg-primary)', borderRadius: 'var(--radius-md)', border: '1px solid var(--border-color)' }}>
                              <h4 style={{ fontWeight: 700, color: 'var(--text-primary)', marginBottom: 10 }}>Rule Exclusions</h4>
                              {(ruleExclusions[rule.rule_id] || []).length === 0 ? (
                                <div style={{ color: 'var(--text-muted-light)', fontSize: '0.85rem' }}>No exclusions have been configured yet for this rule.</div>
                              ) : (
                                <div style={{ display: 'grid', gap: 10 }}>
                                  {ruleExclusions[rule.rule_id].map(exclusion => (
                                    <div key={exclusion.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 10, alignItems: 'center', padding: 12, background: 'var(--bg-secondary)', borderRadius: 'var(--radius-sm)' }}>
                                      <div>
                                        <div style={{ fontFamily: 'var(--font-mono)', fontSize: '0.82rem', color: 'var(--text-primary)' }}>
                                          {exclusion.path_pattern}
                                        </div>
                                        {exclusion.reason && (
                                          <div style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                                            {exclusion.reason}
                                          </div>
                                        )}
                                      </div>
                                      <button
                                        onClick={(e) => { e.stopPropagation(); handleRemoveExclusion(rule.rule_id, exclusion.id) }}
                                        className="btn btn-ghost btn-sm"
                                        style={{ color: '#ef4444', minWidth: 70 }}
                                      >
                                        Remove
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}

                          <div style={{ background: 'rgba(15, 23, 42, 0.03)', border: '1px solid rgba(148, 163, 184, 0.16)', borderRadius: 12, padding: 16, marginBottom: 12 }}>
                            <h4 style={{ fontWeight: 700, color: 'var(--text-primary)', marginBottom: 10 }}>Add Exclusion</h4>
                            <div style={{ display: 'grid', gap: 10 }}>
                              <input
                                type="text"
                                placeholder="Path pattern (e.g. src/**/*.test.js)"
                                value={exclusionDrafts[rule.rule_id]?.pattern || ''}
                                onChange={(e) => {
                                  const val = e.target.value
                                  setExclusionDrafts(prev => ({
                                    ...prev,
                                    [rule.rule_id]: { ...(prev[rule.rule_id] || {}), pattern: val }
                                  }))
                                }}
                                className="input"
                                style={{ fontSize: '0.85rem' }}
                                disabled={!selectedRepoId}
                              />
                              <input
                                type="text"
                                placeholder="Reason (optional)"
                                value={exclusionDrafts[rule.rule_id]?.reason || ''}
                                onChange={(e) => {
                                  const val = e.target.value
                                  setExclusionDrafts(prev => ({
                                    ...prev,
                                    [rule.rule_id]: { ...(prev[rule.rule_id] || {}), reason: val }
                                  }))
                                }}
                                className="input"
                                style={{ fontSize: '0.85rem' }}
                                disabled={!selectedRepoId}
                              />
                              <button
                                type="button"
                                onClick={(e) => { e.stopPropagation(); handleAddExclusion(rule.rule_id) }}
                                disabled={!selectedRepoId || !(exclusionDrafts[rule.rule_id]?.pattern || '').trim()}
                                className="btn btn-primary"
                                style={{ justifyContent: 'center' }}
                              >
                                Add exclusion
                              </button>
                            </div>
                          </div>

                          {/* Compliant / Non-compliant code block comparison */}
                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16, marginTop: 12 }}>
                            {rule.non_compliant && (
                              <div>
                                <h5 style={{ color: '#ef4444', fontWeight: 700, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 4 }}>
                                  <XCircle size={12} /> Non-compliant Code
                                </h5>
                                <pre style={{
                                  background: '#fef2f2',
                                  border: '1px solid #fee2e2',
                                  padding: 10,
                                  borderRadius: 'var(--radius-sm)',
                                  color: '#991b1b',
                                  fontFamily: 'monospace',
                                  fontSize: '0.75rem',
                                  overflowX: 'auto',
                                }}>
                                  {rule.non_compliant}
                                </pre>
                              </div>
                            )}

                            {rule.compliant && (
                              <div>
                                <h5 style={{ color: '#10b981', fontWeight: 700, marginBottom: 6, display: 'flex', alignItems: 'center', gap: 4 }}>
                                  <CheckCircle size={12} /> Compliant Code
                                </h5>
                                <pre style={{
                                  background: '#ecfdf5',
                                  border: '1px solid #d1fae5',
                                  padding: 10,
                                  borderRadius: 'var(--radius-sm)',
                                  color: '#065f46',
                                  fontFamily: 'monospace',
                                  fontSize: '0.75rem',
                                  overflowX: 'auto',
                                }}>
                                  {rule.compliant}
                                </pre>
                              </div>
                            )}
                          </div>
                        </div>
                      )}
                    </div>
                  )
                })}
              </div>
            )}
          </>
        )}
      </div>

      {/* ═══════════════════════════════════════════════════════════════════
          MODAL: CREATE / EDIT CUSTOM RULE
          ═══════════════════════════════════════════════════════════════════ */}
      {isRuleModalOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15,23,42,0.4)', backdropFilter: 'blur(2px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: 20 }}>
          <div className="glass-card" style={{ width: '100%', maxWidth: 650, maxHeight: '90vh', background: 'var(--bg-card)', overflowY: 'auto', padding: 24, position: 'relative' }}>
            <button onClick={() => setIsRuleModalOpen(false)} style={{ position: 'absolute', top: 20, right: 20, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}>
              <X size={18} />
            </button>
            <h2 style={{ fontSize: '1.2rem', fontWeight: 800, marginBottom: 20, display: 'flex', alignItems: 'center', gap: 6 }}>
              {isEditMode ? <Edit2 size={18} /> : <Plus size={18} />}
              {isEditMode ? 'Edit Custom Rule Definition' : 'Create Custom Rule'}
            </h2>

            <form onSubmit={handleSaveRule} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Rule ID</label>
                  <input
                    type="text"
                    required
                    disabled={isEditMode}
                    placeholder="e.g. RULE-BUG-NULLPTR"
                    value={ruleForm.rule_id}
                    onChange={e => setRuleForm(prev => ({ ...prev, rule_id: e.target.value.toUpperCase() }))}
                    className="input"
                    style={{ fontSize: '0.8rem' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Rule Title</label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Avoid null pointers"
                    value={ruleForm.title}
                    onChange={e => setRuleForm(prev => ({ ...prev, title: e.target.value }))}
                    className="input"
                    style={{ fontSize: '0.8rem' }}
                  />
                </div>
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Description</label>
                <textarea
                  required
                  placeholder="Explain what coding pattern this rule checks and why..."
                  value={ruleForm.description}
                  onChange={e => setRuleForm(prev => ({ ...prev, description: e.target.value }))}
                  className="input"
                  style={{ minHeight: 60, fontSize: '0.8rem', resize: 'vertical' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Category</label>
                  <select
                    value={ruleForm.category}
                    onChange={e => setRuleForm(prev => ({ ...prev, category: e.target.value }))}
                    className="input"
                    style={{ fontSize: '0.8rem', height: 32 }}
                  >
                    {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Severity</label>
                  <select
                    value={ruleForm.severity}
                    onChange={e => setRuleForm(prev => ({ ...prev, severity: e.target.value }))}
                    className="input"
                    style={{ fontSize: '0.8rem', height: 32 }}
                  >
                    {SEVERITIES.map(s => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Remediation minutes</label>
                  <input
                    type="number"
                    value={ruleForm.remediation_minutes}
                    onChange={e => setRuleForm(prev => ({ ...prev, remediation_minutes: Number(e.target.value) }))}
                    className="input"
                    style={{ fontSize: '0.8rem' }}
                  />
                </div>
              </div>

              {/* Repo Scope Selector */}
              {!isEditMode && (
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Scope to Repository</label>
                  <select
                    value={ruleForm.repo_id || ''}
                    onChange={e => setRuleForm(prev => ({ ...prev, repo_id: e.target.value ? Number(e.target.value) : null }))}
                    className="input"
                    style={{ fontSize: '0.8rem', height: 32 }}
                  >
                    <option value="">Global (all repos)</option>
                    {repos.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                  </select>
                </div>
              )}

              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Impact</label>
                <textarea
                  placeholder="Describe the security, reliability, or performance impact if this rule is violated..."
                  value={ruleForm.impact}
                  onChange={e => setRuleForm(prev => ({ ...prev, impact: e.target.value }))}
                  className="input"
                  style={{ minHeight: 54, fontSize: '0.8rem', resize: 'vertical' }}
                />
              </div>

              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Remediation details (How to fix)</label>
                <input
                  type="text"
                  placeholder="e.g. Ensure references are checked before usage."
                  value={ruleForm.remediation}
                  onChange={e => setRuleForm(prev => ({ ...prev, remediation: e.target.value }))}
                  className="input"
                  style={{ fontSize: '0.8rem' }}
                />
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Non-compliant code example</label>
                  <textarea
                    placeholder="e.g. value = obj.property"
                    value={ruleForm.non_compliant}
                    onChange={e => setRuleForm(prev => ({ ...prev, non_compliant: e.target.value }))}
                    className="input"
                    style={{ minHeight: 80, fontFamily: 'monospace', fontSize: '0.75rem', resize: 'vertical' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Compliant code example</label>
                  <textarea
                    placeholder="e.g. value = obj ? obj.property : null"
                    value={ruleForm.compliant}
                    onChange={e => setRuleForm(prev => ({ ...prev, compliant: e.target.value }))}
                    className="input"
                    style={{ minHeight: 80, fontFamily: 'monospace', fontSize: '0.75rem', resize: 'vertical' }}
                  />
                </div>
              </div>

              <button type="submit" className="btn btn-primary" style={{ marginTop: 10, justifyContent: 'center' }}>
                Save Custom Rule
              </button>
            </form>
          </div>
        </div>
      )}

      {/* ═══════════════════════════════════════════════════════════════════
          MODAL: AI RULE GENERATOR WIZARD (3 Steps)
          ═══════════════════════════════════════════════════════════════════ */}
      {isAiModalOpen && (
        <div style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(15,23,42,0.4)', backdropFilter: 'blur(2px)', display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 100, padding: 20 }}>
          <div className="glass-card" style={{ width: '100%', maxWidth: aiWizardStep === 2 ? 800 : 550, maxHeight: '90vh', background: 'var(--bg-card)', overflowY: 'auto', padding: 24, position: 'relative', transition: 'max-width 0.3s ease' }}>
            <button onClick={() => setIsAiModalOpen(false)} style={{ position: 'absolute', top: 20, right: 20, background: 'none', border: 'none', cursor: 'pointer', color: 'var(--text-muted)' }}>
              <X size={18} />
            </button>

            {/* Wizard Step Indicator */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 20 }}>
              {[1, 2, 3].map(step => (
                <div key={step} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <div style={{
                    width: 28, height: 28, borderRadius: '50%',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '0.75rem', fontWeight: 700,
                    background: aiWizardStep >= step ? '#3b82f6' : 'var(--bg-secondary)',
                    color: aiWizardStep >= step ? '#fff' : 'var(--text-muted)',
                    transition: 'all 0.2s ease'
                  }}>
                    {aiWizardStep > step ? <Check size={14} /> : step}
                  </div>
                  <span style={{ fontSize: '0.75rem', color: aiWizardStep >= step ? 'var(--text-primary)' : 'var(--text-muted)', fontWeight: aiWizardStep === step ? 700 : 400 }}>
                    {step === 1 ? 'Configure' : step === 2 ? 'Review Rules' : 'Confirm & Save'}
                  </span>
                  {step < 3 && <div style={{ width: 20, height: 1, background: 'var(--border-color)' }} />}
                </div>
              ))}
            </div>

            {/* ── STEP 1: Input ── */}
            {aiWizardStep === 1 && (
              <>
                <h2 style={{ fontSize: '1.2rem', fontWeight: 800, marginBottom: 14, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Sparkles size={18} color="#3b82f6" />
                  Generate Rules with AI
                </h2>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: 20 }}>
                  Tell us your technology stack, and Gemini will generate a comprehensive set of code review rules tailored for your project.
                </p>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Target Repository *</label>
                    <select
                      value={aiRepoId || ''}
                      onChange={e => setAiRepoId(Number(e.target.value))}
                      className="input"
                      style={{ fontSize: '0.8rem', height: 34 }}
                    >
                      {repos.map(r => <option key={r.id} value={r.id}>{r.name}</option>)}
                    </select>
                  </div>

                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Technologies / Frameworks *</label>
                    <input
                      type="text"
                      placeholder="e.g. React, TypeScript, Node.js Express, PostgreSQL"
                      value={aiTechInput}
                      onChange={e => setAiTechInput(e.target.value)}
                      className="input"
                      style={{ fontSize: '0.8rem' }}
                    />
                    <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: 4 }}>
                      Comma-separated list of technologies your project uses.
                    </p>
                  </div>

                  <div>
                    <label style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-secondary)', display: 'block', marginBottom: 4 }}>Additional Context (Optional)</label>
                    <textarea
                      placeholder="e.g. We use React Hooks extensively, have a REST API with JWT auth, and deploy to AWS Lambda..."
                      value={aiDescInput}
                      onChange={e => setAiDescInput(e.target.value)}
                      className="input"
                      style={{ minHeight: 60, fontSize: '0.8rem', resize: 'vertical' }}
                    />
                  </div>

                  <button
                    onClick={handleGenerateAiRules}
                    disabled={aiGenerating}
                    className="btn btn-primary"
                    style={{ justifyContent: 'center', gap: 8 }}
                  >
                    {aiGenerating ? (
                      <>
                        <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />
                        Generating rules... (this may take 15-30s)
                      </>
                    ) : (
                      <>
                        <Sparkles size={14} /> Generate Rules
                      </>
                    )}
                  </button>
                </div>
              </>
            )}

            {/* ── STEP 2: Review Generated Rules ── */}
            {aiWizardStep === 2 && (
              <>
                <h2 style={{ fontSize: '1.2rem', fontWeight: 800, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Shield size={18} color="#3b82f6" />
                  Review Generated Rules
                </h2>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: 16 }}>
                  AI generated <strong>{generatedRules.length}</strong> rules. Select the ones you want to keep, then confirm to save.
                </p>

                {/* Bulk actions */}
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 12 }}>
                  <button
                    onClick={toggleAllGeneratedRules}
                    className="btn btn-ghost btn-sm"
                    style={{ gap: 6 }}
                  >
                    {selectedGeneratedRules.size === generatedRules.length ? <CheckSquare size={14} /> : <Square size={14} />}
                    {selectedGeneratedRules.size === generatedRules.length ? 'Deselect All' : 'Select All'}
                  </button>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    {selectedGeneratedRules.size} of {generatedRules.length} selected
                  </span>
                </div>

                {/* Generated Rules Checklist */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxHeight: '50vh', overflowY: 'auto', paddingRight: 4 }}>
                  {generatedRules.map((rule, index) => {
                    const isSelected = selectedGeneratedRules.has(index)
                    return (
                      <div
                        key={index}
                        onClick={() => toggleGeneratedRule(index)}
                        style={{
                          padding: '12px 16px',
                          border: `2px solid ${isSelected ? '#3b82f6' : 'var(--border-color)'}`,
                          borderRadius: 8,
                          cursor: 'pointer',
                          background: isSelected ? 'rgba(59, 130, 246, 0.04)' : 'var(--bg-secondary)',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'flex-start', gap: 10 }}>
                          <div style={{ marginTop: 2 }}>
                            {isSelected ? <CheckSquare size={16} color="#3b82f6" /> : <Square size={16} color="var(--text-muted)" />}
                          </div>
                          <div style={{ flex: 1 }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, marginBottom: 4, flexWrap: 'wrap' }}>
                              <span style={{ fontFamily: 'monospace', fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                {rule.rule_id}
                              </span>
                              <span className={`badge ${CATEGORY_BADGE_STYLE(rule.category)}`} style={{ fontSize: '0.6rem' }}>
                                {rule.category}
                              </span>
                              <span style={{ fontSize: '0.65rem', fontWeight: 700, color: sevColors[rule.severity] || '#64748b' }}>
                                {rule.severity}
                              </span>
                            </div>
                            <h4 style={{ fontSize: '0.8125rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: 2 }}>
                              {rule.title}
                            </h4>
                            <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', lineHeight: 1.4 }}>
                              {rule.description?.substring(0, 150)}{rule.description?.length > 150 ? '...' : ''}
                            </p>
                          </div>
                        </div>
                      </div>
                    )
                  })}
                </div>

                {/* Navigation Buttons */}
                <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
                  <button onClick={() => setAiWizardStep(1)} className="btn btn-ghost" style={{ flex: 1, justifyContent: 'center' }}>
                    ← Back
                  </button>
                  <button
                    onClick={() => { if (selectedGeneratedRules.size > 0) setAiWizardStep(3); else alert('Please select at least one rule.') }}
                    className="btn btn-primary"
                    style={{ flex: 1, justifyContent: 'center' }}
                    disabled={selectedGeneratedRules.size === 0}
                  >
                    Continue → ({selectedGeneratedRules.size} selected)
                  </button>
                </div>
              </>
            )}

            {/* ── STEP 3: Confirm & Save ── */}
            {aiWizardStep === 3 && (
              <>
                <h2 style={{ fontSize: '1.2rem', fontWeight: 800, marginBottom: 10, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <ShieldCheck size={18} color="#10b981" />
                  Confirm & Save Rules
                </h2>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: 20 }}>
                  You're about to save <strong>{selectedGeneratedRules.size}</strong> AI-generated rules to repository <strong>{repos.find(r => r.id === aiRepoId)?.name || 'Unknown'}</strong>.
                </p>

                {/* Summary of selected rules */}
                <div style={{ background: 'var(--bg-secondary)', borderRadius: 8, padding: 16, marginBottom: 20, maxHeight: 200, overflowY: 'auto' }}>
                  {generatedRules.filter((_, i) => selectedGeneratedRules.has(i)).map((rule, idx) => (
                    <div key={idx} style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '4px 0', borderBottom: idx < selectedGeneratedRules.size - 1 ? '1px solid var(--border-color)' : 'none' }}>
                      <CheckCircle size={12} color="#10b981" />
                      <span style={{ fontSize: '0.75rem', fontWeight: 600 }}>{rule.title}</span>
                      <span className={`badge ${CATEGORY_BADGE_STYLE(rule.category)}`} style={{ fontSize: '0.55rem' }}>{rule.category}</span>
                    </div>
                  ))}
                </div>

                {/* Agreement Checkbox */}
                <label style={{ display: 'flex', alignItems: 'flex-start', gap: 10, padding: '12px 16px', border: `2px solid ${aiAgreed ? '#10b981' : 'var(--border-color)'}`, borderRadius: 8, cursor: 'pointer', background: aiAgreed ? 'rgba(16, 185, 129, 0.04)' : 'transparent', transition: 'all 0.15s ease', marginBottom: 16 }}>
                  <input
                    type="checkbox"
                    checked={aiAgreed}
                    onChange={e => setAiAgreed(e.target.checked)}
                    style={{ width: 16, height: 16, marginTop: 2, cursor: 'pointer' }}
                  />
                  <span style={{ fontSize: '0.8rem', color: 'var(--text-primary)', lineHeight: 1.5 }}>
                    I have reviewed the AI-generated rules and confirm they are appropriate for my repository. I understand these rules will be used during code reviews.
                  </span>
                </label>

                {/* Navigation Buttons */}
                <div style={{ display: 'flex', gap: 10 }}>
                  <button onClick={() => setAiWizardStep(2)} className="btn btn-ghost" style={{ flex: 1, justifyContent: 'center' }}>
                    ← Back
                  </button>
                  <button
                    onClick={handleBatchSaveRules}
                    disabled={!aiAgreed || aiSaving}
                    className="btn btn-primary"
                    style={{ flex: 1, justifyContent: 'center', gap: 8, opacity: !aiAgreed ? 0.5 : 1 }}
                  >
                    {aiSaving ? (
                      <>
                        <Loader2 size={14} style={{ animation: 'spin 1s linear infinite' }} />
                        Saving...
                      </>
                    ) : (
                      <>
                        <ShieldCheck size={14} /> Save {selectedGeneratedRules.size} Rules
                      </>
                    )}
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      {/* Inline keyframe for spinner */}
      <style>{`
        @keyframes spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
      `}</style>
    </div>
  )
}

function CATEGORY_BADGE_STYLE(category) {
  return CATEGORY_BADGES[category] || 'badge-info'
}
