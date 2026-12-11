/**
 * PRDetails.jsx — Streamlined SonarQube + CodeRabbit PR Review Inspector.
 */
import React, { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../App'
import Header from '../components/Header'
import RuleDetailModal from '../components/RuleDetailModal'
import ToastBanner from '../components/ToastBanner'
import DiffViewer, { extractSnippetFromPatch } from '../components/pr/DiffViewer'
import PRHeaderBanner from '../components/pr/PRHeaderBanner'
import PRIssuesTab from '../components/pr/PRIssuesTab'
import PRWalkthroughTab from '../components/pr/PRWalkthroughTab'
import PRChatPanel from '../components/pr/PRChatPanel'
import PRHistoryTab from '../components/pr/PRHistoryTab'
import { stripCodeFences, getRiskColor, formatDebt, formatUsd } from '../components/pr/prShared'
import {
  ArrowLeft, GitMerge, FileCode, ExternalLink,
  ChevronDown, ChevronRight, Columns, AlignLeft,
} from 'lucide-react'

const SPECIALIST_AGENTS = [
  { key: 'security', label: 'Security & Taint', color: '#ef4444', aliases: ['security', 'security & taint', 'security_taint', 'security_agent', 'taint'] },
  { key: 'bug', label: 'Bug & Logic', color: '#f97316', aliases: ['bug', 'bug & logic', 'bug_logic', 'logic', 'bug_agent'] },
  { key: 'performance', label: 'Performance & Architecture', color: '#eab308', aliases: ['performance', 'performance & architecture', 'perf', 'architecture', 'performance_agent'] },
  { key: 'standards', label: 'Standards & Tests', color: '#3b82f6', aliases: ['standards', 'standards & tests', 'style', 'tests', 'standards_agent', 'documentation'] },
]

export default function PRDetails() {
  const { prId } = useParams()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()
  const { token, API_URL } = useAuth()
  const chatEndRef = useRef(null)
  const pollIntervalRef = useRef(null)
  const pollTimeoutRef = useRef(null)
  const activeFindingIdRef = useRef(null)
  const toastTimerRef = useRef(null)

  const [pr, setPr] = useState(null)
  const [loading, setLoading] = useState(true)
  const [merging, setMerging] = useState(false)
  const [mergeResult, setMergeResult] = useState(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [committingFindingId, setCommittingFindingId] = useState(null)
  const [activeTab, setActiveTab] = useState('issues')
  const [diffMode, setDiffMode] = useState('unified')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [severityFilter, setSeverityFilter] = useState('ALL')
  const [specialistFilter, setSpecialistFilter] = useState(null)
  const [history, setHistory] = useState([])
  const [updatingStatusId, setUpdatingStatusId] = useState(null)
  const [copiedSuggestionId, setCopiedSuggestionId] = useState(null)
  const [toast, setToast] = useState(null)
  const [pendingDismissal, setPendingDismissal] = useState(null)

  const [users, setUsers] = useState([])
  const [commentInputs, setCommentInputs] = useState({})
  const [activeFindingId, setActiveFindingId] = useState(null)
  const [activeStep, setActiveStep] = useState(null)
  const [rulesCatalog, setRulesCatalog] = useState([])
  const [ruleModalData, setRuleModalData] = useState(null)

  const [chatMessages, setChatMessages] = useState([
    { role: 'ai', content: "Hi! I'm your AI review assistant. Ask me anything about this pull request — I can explain findings, suggest improvements, or help you apply fixes." }
  ])
  const [chatInput, setChatInput] = useState('')
  const [chatLoading, setChatLoading] = useState(false)
  const [expandedFiles, setExpandedFiles] = useState(new Set())

  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }

  const showToast = useCallback((message, type = 'info') => {
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    setToast({ message, type })
    toastTimerRef.current = setTimeout(() => setToast(null), 3600)
  }, [])

  useEffect(() => {
    activeFindingIdRef.current = activeFindingId
    setPendingDismissal(null)
  }, [activeFindingId])

  const stopPolling = useCallback(() => {
    if (pollIntervalRef.current) {
      clearInterval(pollIntervalRef.current)
      pollIntervalRef.current = null
    }
    if (pollTimeoutRef.current) {
      clearTimeout(pollTimeoutRef.current)
      pollTimeoutRef.current = null
    }
  }, [])

  useEffect(() => {
    return () => {
      stopPolling()
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current)
    }
  }, [stopPolling])

  const fetchRepoRules = useCallback(async (repoId) => {
    try {
      const res = await fetch(`${API_URL}/api/dashboard/repos/${repoId}/rules`, { headers })
      if (res.ok) {
        const data = await res.json()
        setRulesCatalog(data.rules || [])
      }
    } catch (err) {
      console.error(err)
    }
  }, [API_URL, token])

  const fetchHistory = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/dashboard/prs/${prId}/history`, { headers })
      if (res.ok) {
        const data = await res.json()
        setHistory(data.history || [])
      }
    } catch (err) {
      console.error('Failed to fetch history:', err)
    }
  }, [API_URL, token, prId])

  const fetchUsers = useCallback(async () => {
    try {
      const res = await fetch(`${API_URL}/api/dashboard/users`, { headers })
      if (res.ok) {
        const data = await res.json()
        setUsers(data.users || [])
      }
    } catch (err) {
      console.error('Failed to fetch users list:', err)
    }
  }, [API_URL, token])

  const fetchPR = useCallback(async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const res = await fetch(`${API_URL}/api/dashboard/prs/${prId}`, { headers })
      if (res.ok) {
        const data = await res.json()
        setPr(data)

        if (!silent) {
          const initialExpanded = new Set()
          data.diff_files?.slice(0, 2).forEach(f => initialExpanded.add(f.filename))
          setExpandedFiles(initialExpanded)
        }

        const runs = data.analysis_runs || []
        const findings = runs[0]?.findings || []
        const paramFindingId = searchParams.get('findingId')
        if (paramFindingId && findings.some(f => String(f.id) === String(paramFindingId))) {
          setActiveFindingId(Number(paramFindingId))
        } else if (activeFindingIdRef.current && findings.some(f => f.id === activeFindingIdRef.current)) {
          // Preserve currently selected finding across silent triage updates
        } else if (findings.length > 0) {
          setActiveFindingId(findings[0].id)
        } else {
          setActiveFindingId(null)
        }

        if (data.repo_id && !silent) {
          fetchRepoRules(data.repo_id)
        }
      }
    } catch (err) {
      console.error('Failed to fetch PR:', err)
    } finally {
      if (!silent) setLoading(false)
    }
  }, [API_URL, token, prId, searchParams, fetchRepoRules])

  const startReviewPolling = useCallback(() => {
    stopPolling()
    setAnalyzing(true)

    pollIntervalRef.current = setInterval(async () => {
      try {
        const pollRes = await fetch(`${API_URL}/api/dashboard/prs/${prId}`, { headers })
        if (pollRes.ok) {
          const pollData = await pollRes.json()
          const runs = pollData.analysis_runs || []
          const firstRun = runs[0]
          if (pollData.status !== 'REVIEWING' && firstRun && firstRun.conclusion !== 'PENDING') {
            setPr(pollData)
            stopPolling()
            setAnalyzing(false)
            fetchHistory()
          }
        }
      } catch (err) {
        console.error('Polling error:', err)
      }
    }, 3000)

    pollTimeoutRef.current = setTimeout(() => {
      stopPolling()
      setAnalyzing(false)
    }, 90000)
  }, [API_URL, token, prId, stopPolling, fetchHistory])

  useEffect(() => {
    fetchPR(false)
    fetchHistory()
    fetchUsers()
  }, [prId])

  useEffect(() => {
    const paramFindingId = searchParams.get('findingId')
    if (paramFindingId && pr?.analysis_runs?.[0]?.findings) {
      const target = pr.analysis_runs[0].findings.find(f => String(f.id) === String(paramFindingId))
      if (target) {
        setActiveFindingId(target.id)
        setActiveTab('issues')
      }
    }
  }, [searchParams, pr])

  useEffect(() => {
    if (pr?.status === 'REVIEWING' && !pollIntervalRef.current) {
      startReviewPolling()
    }
  }, [pr?.status, startReviewPolling])

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [chatMessages])

  const handleCopyFix = (text, findingId = null) => {
    const clean = stripCodeFences(text)
    if (!navigator.clipboard?.writeText) return
    navigator.clipboard.writeText(clean).then(() => {
      if (findingId !== null) {
        setCopiedSuggestionId(findingId)
        setTimeout(() => setCopiedSuggestionId(null), 1800)
      }
      showToast('Suggested fix copied to clipboard.', 'success')
    }).catch(() => {})
  }

  const handleMerge = async () => {
    if (!window.confirm('Are you sure you want to merge this pull request?')) return
    setMerging(true)
    try {
      const res = await fetch(`${API_URL}/api/dashboard/prs/${prId}/merge`, {
        method: 'POST',
        headers,
      })
      const data = await res.json()
      if (res.ok) {
        setMergeResult(data)
        showToast(data.message || 'Pull request merged successfully.', 'success')
        fetchPR(true)
      } else {
        const msg = data.detail || 'Merge failed'
        setMergeResult({ status: 'error', message: msg })
        showToast(msg, 'error')
      }
    } catch (err) {
      setMergeResult({ status: 'error', message: err.message })
      showToast(`Error: ${err.message}`, 'error')
    } finally {
      setMerging(false)
    }
  }

  const handleReanalyze = async () => {
    setAnalyzing(true)
    try {
      const res = await fetch(`${API_URL}/api/dashboard/prs/${prId}/reanalyze`, {
        method: 'POST',
        headers,
      })
      if (res.ok) {
        setPr(prev => prev ? { ...prev, status: 'REVIEWING' } : null)
        showToast('Re-analysis started...', 'info')
        startReviewPolling()
      } else {
        showToast('Failed to trigger re-analysis', 'error')
        setAnalyzing(false)
      }
    } catch (err) {
      showToast(`Error: ${err.message}`, 'error')
      setAnalyzing(false)
    }
  }

  const handleCommitFix = async (finding, patchOverride = null) => {
    if (!window.confirm(`Commit this fix directly to branch '${pr.source_branch}' on GitHub?`)) return
    const filePatch = patchOverride || pr?.diff_files?.find(df => df.filename === finding.file_path)?.patch
    const originalContent = finding.code_snippet || extractSnippetFromPatch(filePatch, finding.line_number, finding.end_line_number)
    const fixedContent = stripCodeFences(finding.suggestion)

    setCommittingFindingId(finding.id)
    try {
      const res = await fetch(`${API_URL}/api/dashboard/prs/${prId}/commit-fix`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          file_path: finding.file_path,
          original_content: originalContent,
          fixed_content: fixedContent,
          commit_message: `fix: apply AI-suggested improvement for ${finding.title}`,
        }),
      })

      const data = await res.json()
      if (res.ok) {
        showToast('Fix committed to branch! Re-analyzing PR...', 'success')
        handleReanalyze()
      } else {
        showToast(`Failed to commit fix: ${data.detail || 'Unknown error'}`, 'error')
      }
    } catch (err) {
      showToast(`Error: ${err.message}`, 'error')
    } finally {
      setCommittingFindingId(null)
    }
  }

  const handleUpdateFindingStatus = async (findingId, newStatus, comment = '') => {
    setUpdatingStatusId(findingId)
    try {
      const res = await fetch(`${API_URL}/api/dashboard/findings/${findingId}/status`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ status: newStatus, comment }),
      })
      if (res.ok) {
        await fetchPR(true)
        showToast(`Finding updated to ${newStatus.replace('_', ' ').toLowerCase()}.`, 'success')
      } else {
        const data = await res.json()
        showToast(`Failed: ${data.detail || 'Unknown error'}`, 'error')
      }
    } catch (err) {
      showToast(`Error: ${err.message}`, 'error')
    } finally {
      setUpdatingStatusId(null)
    }
  }

  const handleLogFeedback = async (findingId, feedbackType, overrideReason = '') => {
    setUpdatingStatusId(findingId)
    try {
      const res = await fetch(`${API_URL}/api/dashboard/findings/${findingId}/feedback`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ feedback_type: feedbackType, override_reason: overrideReason }),
      })
      if (res.ok) {
        const data = await res.json()
        setPr(prev => {
          if (!prev) return prev
          const updatedRuns = prev.analysis_runs.map(run => ({
            ...run,
            findings: run.findings.map(f => (
              f.id === findingId
                ? { ...f, status: data.new_status, resolved_at: new Date().toISOString(), resolution_comment: overrideReason }
                : f
            )),
          }))
          return { ...prev, analysis_runs: updatedRuns }
        })
        setPendingDismissal(null)
        await fetchPR(true)
        showToast(
          feedbackType === 'FALSE_POSITIVE'
            ? 'Marked as False Positive & saved to repo memory.'
            : "Marked as Won't Fix.",
          'success'
        )
      } else {
        const data = await res.json()
        showToast(`Failed: ${data.detail || 'Unknown error'}`, 'error')
      }
    } catch (err) {
      showToast(`Error: ${err.message}`, 'error')
    } finally {
      setUpdatingStatusId(null)
    }
  }

  const handleAssignIssue = async (findingId, username) => {
    try {
      const res = await fetch(`${API_URL}/api/dashboard/findings/${findingId}/assign`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ username: username || null }),
      })
      if (res.ok) {
        await fetchPR(true)
        showToast(username ? `Assigned to ${username}.` : 'Finding unassigned.', 'success')
      }
    } catch (err) {
      console.error(err)
    }
  }

  const handleAddComment = async (findingId) => {
    const text = commentInputs[findingId] || ''
    if (!text.trim()) return

    try {
      const res = await fetch(`${API_URL}/api/dashboard/findings/${findingId}/comments`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ text }),
      })
      if (res.ok) {
        setCommentInputs(prev => ({ ...prev, [findingId]: '' }))
        await fetchPR(true)
      }
    } catch (err) {
      console.error(err)
    }
  }

  const handleSelectStep = (findingId, stepIdx, step) => {
    setActiveStep({
      finding_id: findingId,
      step_index: stepIdx,
      file_path: step.file_path,
      line_number: step.line_number,
      description: step.description,
    })

    setActiveTab('diff')
    setExpandedFiles(prev => {
      const next = new Set(prev)
      next.add(step.file_path)
      return next
    })

    setTimeout(() => {
      const el = document.getElementById(`diff-card-${step.file_path.replace(/[^a-zA-Z0-9]/g, '-')}`)
      el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
    }, 100)
  }

  const handleShowRuleDetails = async (ruleId) => {
    setRuleModalData(null)
    const placeholder = rulesCatalog.find(r => r.rule_id === ruleId)
    if (placeholder) setRuleModalData({ ...placeholder, loading: true })

    try {
      const url = new URL(`${API_URL}/api/dashboard/rules/${ruleId}`)
      if (pr?.repo_id) url.searchParams.set('repo_id', pr.repo_id)
      const res = await fetch(url.toString(), { headers })
      if (res.ok) {
        setRuleModalData(await res.json())
        return
      }
    } catch (err) {
      console.error('Failed to fetch rule details:', err)
    }

    const base = placeholder || {}
    setRuleModalData({
      ...base,
      rule_id: ruleId,
      title: base.title || ruleId.replace('RULE-CUSTOM-', '').replace(/-/g, ' '),
      description: base.description || 'Custom AI code rule discovered dynamically during review.',
      category: base.category || 'INFO',
      severity: base.severity || 'INFO',
      remediation: base.remediation || 'Review and update this custom block to conform with general safety guidelines.',
      non_compliant: base.non_compliant || '',
      compliant: base.compliant || '',
    })
  }

  const handleToggleRuleEnabled = async (ruleId, currentEnabled) => {
    if (!pr?.repo_id) return
    try {
      const res = await fetch(`${API_URL}/api/dashboard/repos/${pr.repo_id}/rules/${ruleId}`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          enabled: !currentEnabled,
          custom_severity: ruleModalData?.severity || null,
        }),
      })
      if (res.ok) await handleShowRuleDetails(ruleId)
    } catch (err) {
      console.error('Failed to toggle rule enabled state:', err)
    }
  }

  const handleAddRuleExclusion = async (ruleId, pathPattern, reason) => {
    if (!pr?.repo_id || !pathPattern) return false
    try {
      const res = await fetch(`${API_URL}/api/dashboard/repos/${pr.repo_id}/rules/${ruleId}/exclusions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ path_pattern: pathPattern, reason: reason || null }),
      })
      if (res.ok) {
        await handleShowRuleDetails(ruleId)
        return true
      }
      return false
    } catch (err) {
      console.error('Failed to add rule exclusion:', err)
      return false
    }
  }

  const handleRemoveRuleExclusion = async (ruleId, exclusionId) => {
    if (!pr?.repo_id) return false
    try {
      const res = await fetch(`${API_URL}/api/dashboard/repos/${pr.repo_id}/rules/${ruleId}/exclusions/${exclusionId}`, {
        method: 'DELETE',
        headers,
      })
      if (res.ok) {
        await handleShowRuleDetails(ruleId)
        return true
      }
      return false
    } catch (err) {
      console.error('Failed to remove rule exclusion:', err)
      return false
    }
  }

  const handleChat = async (event) => {
    event.preventDefault()
    const userMsg = chatInput.trim()
    if (!userMsg || chatLoading) return

    const historyPayload = chatMessages.map(m => ({ role: m.role, content: m.content }))
    setChatLoading(true)
    setChatMessages(prev => [...prev, { role: 'user', content: userMsg }, { role: 'ai', content: '' }])
    setChatInput('')

    try {
      const res = await fetch(`${API_URL}/api/dashboard/prs/${prId}/chat`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ message: userMsg, history: historyPayload }),
      })

      if (!res.ok) throw new Error(`Failed to send message: ${res.statusText}`)

      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let streamText = ''

      while (true) {
        const { value, done } = await reader.read()
        if (done) break
        streamText += decoder.decode(value, { stream: true })
        setChatMessages(prev => {
          const updated = [...prev]
          if (updated.length > 0) updated[updated.length - 1] = { role: 'ai', content: streamText }
          return updated
        })
      }
    } catch (err) {
      setChatMessages(prev => {
        const updated = [...prev]
        if (updated.length > 0 && updated[updated.length - 1].role === 'ai') {
          updated[updated.length - 1] = { role: 'ai', content: `Error: ${err.message}` }
          return updated
        }
        return [...updated, { role: 'ai', content: `Error: ${err.message}` }]
      })
    } finally {
      setChatLoading(false)
    }
  }

  const toggleFile = (filename) => {
    setExpandedFiles(prev => {
      const next = new Set(prev)
      next.has(filename) ? next.delete(filename) : next.add(filename)
      return next
    })
  }

  if (loading) {
    return (
      <div className="loading-container">
        <div className="spinner"></div>
      </div>
    )
  }

  if (!pr) {
    return (
      <div className="container page-section">
        <div className="glass-card empty-state">
          <h3 className="empty-state-title">PR Not Found</h3>
          <button className="btn btn-primary" onClick={() => navigate('/')}>Back to Dashboard</button>
        </div>
      </div>
    )
  }

  const latestRun = pr.analysis_runs?.[0]
  const findings = latestRun?.findings || []

  let gateConditions = []
  if (latestRun?.quality_gate_details) {
    try {
      const parsed = JSON.parse(latestRun.quality_gate_details)
      gateConditions = parsed.conditions || []
    } catch (e) { /* ignore */ }
  }

  const gateStatus = !latestRun
    ? 'PENDING'
    : (latestRun.quality_gate_status || (latestRun.conclusion === 'APPROVED' ? 'PASSED' : latestRun.conclusion === 'PENDING' ? 'PENDING' : 'FAILED'))
  const gatePassed = gateStatus === 'PASSED'
  const gatePending = gateStatus === 'PENDING'

  let parsedSpecialistSummary = []
  if (latestRun?.specialist_summary) {
    if (typeof latestRun.specialist_summary === 'string') {
      try {
        parsedSpecialistSummary = JSON.parse(latestRun.specialist_summary) || []
      } catch (e) {
        parsedSpecialistSummary = []
      }
    } else if (typeof latestRun.specialist_summary === 'object') {
      parsedSpecialistSummary = latestRun.specialist_summary
    }
  }

  const getSpecialistCardData = (spec) => {
    let entry = null
    if (Array.isArray(parsedSpecialistSummary)) {
      entry = parsedSpecialistSummary.find(row => {
        const agentName = (row?.agent || row?.name || '').toLowerCase()
        return spec.aliases.includes(agentName) || agentName.includes(spec.key)
      }) || null
    } else if (parsedSpecialistSummary && typeof parsedSpecialistSummary === 'object') {
      const matchingKey = Object.keys(parsedSpecialistSummary).find(k =>
        spec.aliases.includes(k.toLowerCase()) || k.toLowerCase().includes(spec.key)
      )
      entry = matchingKey ? parsedSpecialistSummary[matchingKey] : null
    }
    const agentFindingsCount = findings.filter(f => {
      const sa = (f.specialist_agent || '').toLowerCase()
      return spec.aliases.includes(sa) || sa.includes(spec.key)
    }).length

    if (typeof entry === 'number') {
      return { count: entry, status: entry > 0 ? 'FINDINGS' : 'CLEAN', summary: null, durationMs: null, costUsd: null, totalTokens: null }
    }
    if (entry && typeof entry === 'object') {
      const count = entry.findings_count ?? entry.count ?? agentFindingsCount
      return {
        count,
        status: entry.status || (count > 0 ? 'FINDINGS' : 'CLEAN'),
        summary: entry.summary || null,
        durationMs: entry.duration_ms ?? null,
        costUsd: entry.cost_usd ?? null,
        totalTokens: entry.total_tokens ?? null,
      }
    }
    return { count: agentFindingsCount, status: agentFindingsCount > 0 ? 'FINDINGS' : 'CLEAN', summary: null, durationMs: null, costUsd: null, totalTokens: null }
  }

  const categoryCounts = {}
  findings.forEach(f => {
    categoryCounts[f.category] = (categoryCounts[f.category] || 0) + 1
  })

  const hotspots = findings.filter(f => f.category === 'SECURITY')
  const hotspotsToReview = hotspots.filter(f => !f.hotspot_status || f.hotspot_status === 'TO_REVIEW').length

  const filteredFindings = findings.filter(f => {
    if (statusFilter !== 'ALL' && (f.status || 'OPEN') !== statusFilter) return false
    if (severityFilter !== 'ALL' && f.severity !== severityFilter) return false
    if (specialistFilter) {
      const spec = SPECIALIST_AGENTS.find(s => s.key === specialistFilter)
      const sa = (f.specialist_agent || '').toLowerCase()
      if (!spec || (!spec.aliases.includes(sa) && !sa.includes(spec.key))) return false
    }
    return true
  })

  const activeFinding = findings.find(f => f.id === activeFindingId) || filteredFindings[0]
  const activeFileDiff = pr.diff_files?.find(df => df.filename === activeFinding?.file_path)
  const isMerged = pr.status === 'MERGED'

  const tabs = [
    { id: 'walkthrough', label: 'Walkthrough & Architecture', count: null },
    { id: 'issues', label: 'Issues', count: findings.length },
    { id: 'diff', label: 'Code Changes', count: pr.diff_files?.length || 0 },
    { id: 'history', label: 'Activity & Trends', count: history.length },
    { id: 'chat', label: 'AI Chat Assistant', count: null },
  ]

  return (
    <div style={{ background: '#f8fafc', minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Header />
      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />

      <div className="container" style={{ flex: 1, padding: '24px 20px', maxWidth: 1400, margin: '0 auto', width: '100%' }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={() => navigate('/')}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            <ArrowLeft size={14} />
            Back to Dashboard
          </button>

          {pr.html_url && (
            <a
              href={pr.html_url}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary btn-sm"
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6, textDecoration: 'none' }}
            >
              <ExternalLink size={14} />
              View on GitHub
            </a>
          )}
        </div>

        <PRHeaderBanner
          pr={pr}
          latestRun={latestRun}
          gateStatus={gateStatus}
          gatePassed={gatePassed}
          gatePending={gatePending}
          gateConditions={gateConditions}
          analyzing={analyzing}
          isMerged={isMerged}
          onReanalyze={handleReanalyze}
          categoryCounts={categoryCounts}
          hotspotsToReview={hotspotsToReview}
          specialistAgents={SPECIALIST_AGENTS}
          getSpecialistCardData={getSpecialistCardData}
          specialistFilter={specialistFilter}
          setSpecialistFilter={setSpecialistFilter}
          setActiveTab={setActiveTab}
        />

        {/* Merge & Run Summary Bar */}
        <div className="glass-card animate-fade-in-up" style={{ padding: '14px 20px', marginBottom: 20, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            {isMerged ? (
              <span style={{ color: 'var(--status-merged)', fontWeight: 700, fontSize: '0.875rem', display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <GitMerge size={16} /> PR Merged Successfully
              </span>
            ) : (
              <button
                className={`btn ${gatePassed ? 'btn-success' : 'btn-secondary'} btn-sm`}
                onClick={handleMerge}
                disabled={merging || !gatePassed}
                title={!gatePassed ? 'Cannot merge — Quality Gate has failed. Fix the issues and re-analyze first.' : ''}
                id="merge-btn"
                style={{ padding: '6px 14px', fontSize: '0.8125rem', ...(!gatePassed ? { opacity: 0.5, cursor: 'not-allowed' } : {}) }}
              >
                {merging ? 'Merging...' : !gatePassed ? 'Merge Blocked (Quality Gate Failed)' : 'Merge Pull Request'}
              </button>
            )}
            {mergeResult && (
              <span style={{
                fontSize: '0.75rem',
                color: mergeResult.status === 'merged' ? 'var(--status-approved)' : 'var(--accent-red)',
                padding: '4px 10px',
                background: mergeResult.status === 'merged' ? 'var(--status-approved-light)' : 'var(--accent-red-light)',
                borderRadius: 'var(--radius-sm)',
                border: `1px solid ${mergeResult.status === 'merged' ? 'rgba(16, 185, 129, 0.2)' : 'rgba(239, 68, 68, 0.2)'}`,
              }}>
                {mergeResult.message}
              </span>
            )}
          </div>

          {latestRun && (
            <div style={{ display: 'flex', gap: 20, fontSize: '0.75rem', color: 'var(--text-secondary)', flexWrap: 'wrap' }}>
              <span>Debt: <strong style={{ color: '#d97706' }}>{formatDebt(latestRun.total_debt_minutes)}</strong></span>
              <span>Debt Ratio: <strong>{latestRun.debt_ratio || 0}%</strong></span>
              <span>Risk: <strong style={{ color: getRiskColor(latestRun.risk_score) }}>{latestRun.risk_score?.toFixed(0)}</strong></span>
              <span>Lines: <strong>{latestRun.lines_analyzed}</strong></span>
              <span>AI Cost: <strong style={{ color: '#0284c7', fontFamily: 'var(--font-mono)' }}>{formatUsd(latestRun.estimated_cost_usd)}</strong></span>
            </div>
          )}
        </div>

        {/* Tabs Navigation */}
        <div style={{ display: 'flex', borderBottom: '2px solid var(--border-color)', marginBottom: 20, overflowX: 'auto' }}>
          {tabs.map(tab => (
            <button
              key={tab.id}
              onClick={() => {
                setActiveTab(tab.id)
                setActiveStep(null)
              }}
              style={{
                padding: '12px 20px',
                fontSize: '0.85rem',
                fontWeight: activeTab === tab.id ? 700 : 500,
                color: activeTab === tab.id ? 'var(--accent-brand)' : 'var(--text-secondary)',
                background: 'none',
                border: 'none',
                borderBottom: activeTab === tab.id ? '2px solid var(--accent-brand)' : '2px solid transparent',
                cursor: 'pointer',
                marginBottom: -2,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                whiteSpace: 'nowrap',
                transition: 'all 0.15s ease',
              }}
            >
              {tab.label}
              {tab.count !== null && (
                <span style={{
                  fontSize: '0.65rem',
                  fontWeight: 700,
                  background: activeTab === tab.id ? 'var(--accent-brand-light)' : 'var(--bg-secondary)',
                  color: activeTab === tab.id ? 'var(--accent-brand)' : 'var(--text-secondary)',
                  padding: '2px 8px',
                  borderRadius: 10,
                }}>
                  {tab.count}
                </span>
              )}
            </button>
          ))}
        </div>

        {activeTab === 'walkthrough' && <PRWalkthroughTab latestRun={latestRun} />}

        {activeTab === 'issues' && (
          <PRIssuesTab
            statusFilter={statusFilter}
            setStatusFilter={setStatusFilter}
            severityFilter={severityFilter}
            setSeverityFilter={setSeverityFilter}
            filteredFindings={filteredFindings}
            activeFindingId={activeFindingId}
            setActiveFindingId={setActiveFindingId}
            setActiveStep={setActiveStep}
            activeFinding={activeFinding}
            activeFileDiff={activeFileDiff}
            users={users}
            onAssignIssue={handleAssignIssue}
            updatingStatusId={updatingStatusId}
            pendingDismissal={pendingDismissal}
            setPendingDismissal={setPendingDismissal}
            onUpdateFindingStatus={handleUpdateFindingStatus}
            onLogFeedback={handleLogFeedback}
            onCopyFix={handleCopyFix}
            copiedSuggestionId={copiedSuggestionId}
            onCommitFix={handleCommitFix}
            committingFindingId={committingFindingId}
            isMerged={isMerged}
            setActiveTab={setActiveTab}
            setExpandedFiles={setExpandedFiles}
            onSelectStep={handleSelectStep}
            onShowRuleDetails={handleShowRuleDetails}
            commentInputs={commentInputs}
            setCommentInputs={setCommentInputs}
            onAddComment={handleAddComment}
          />
        )}

        {activeTab === 'diff' && (
          <div className="animate-fade-in-up">
            <div className="glass-card" style={{ padding: '10px 16px', marginBottom: 14, display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 10 }}>
              <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                Changed Files ({pr.diff_files?.length || 0}) · Inline AI Findings ({findings.length})
              </div>
              <div style={{ display: 'inline-flex', background: 'var(--bg-secondary)', padding: 3, borderRadius: 8, border: '1px solid var(--border-color)' }}>
                <button
                  type="button"
                  onClick={() => setDiffMode('unified')}
                  className="btn btn-sm"
                  style={{
                    border: 'none',
                    background: diffMode === 'unified' ? '#ffffff' : 'transparent',
                    color: diffMode === 'unified' ? 'var(--accent-brand)' : 'var(--text-secondary)',
                    boxShadow: diffMode === 'unified' ? 'var(--shadow-sm)' : 'none',
                    padding: '4px 10px',
                    fontSize: '0.72rem',
                  }}
                >
                  <AlignLeft size={12} /> Unified
                </button>
                <button
                  type="button"
                  onClick={() => setDiffMode('split')}
                  className="btn btn-sm"
                  style={{
                    border: 'none',
                    background: diffMode === 'split' ? '#ffffff' : 'transparent',
                    color: diffMode === 'split' ? 'var(--accent-brand)' : 'var(--text-secondary)',
                    boxShadow: diffMode === 'split' ? 'var(--shadow-sm)' : 'none',
                    padding: '4px 10px',
                    fontSize: '0.72rem',
                  }}
                >
                  <Columns size={12} /> Side-by-Side
                </button>
              </div>
            </div>

            {pr.diff_files?.length > 0 ? (
              pr.diff_files.map((file, i) => {
                const fileFindings = findings.filter(f => f.file_path === file.filename)
                return (
                  <div
                    key={i}
                    className="glass-card diff-file-card"
                    style={{ marginBottom: 12 }}
                    id={`diff-card-${file.filename.replace(/[^a-zA-Z0-9]/g, '-')}`}
                  >
                    <div
                      className="diff-file-header"
                      onClick={() => toggleFile(file.filename)}
                      style={{ cursor: 'pointer' }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        {expandedFiles.has(file.filename) ? (
                          <ChevronDown size={14} color="var(--text-muted)" />
                        ) : (
                          <ChevronRight size={14} color="var(--text-muted)" />
                        )}
                        <span className="diff-file-name">{file.filename}</span>
                        {fileFindings.length > 0 && (
                          <span style={{ fontSize: '0.65rem', fontWeight: 700, padding: '1px 7px', borderRadius: 10, background: 'rgba(239,68,68,0.1)', color: '#ef4444' }}>
                            {fileFindings.length} {fileFindings.length === 1 ? 'finding' : 'findings'}
                          </span>
                        )}
                        {activeStep && activeStep.file_path === file.filename && (
                          <span style={{ fontSize: '0.65rem', color: '#f59e0b', fontWeight: 600, background: '#fffbeb', padding: '1px 6px', borderRadius: 4, border: '1px solid #fde68a' }}>
                            Viewing Active Step Flow ({activeStep.step_index + 1})
                          </span>
                        )}
                      </div>
                      <div className="diff-file-stats">
                        <span className="diff-file-add">+{file.additions}</span>
                        <span className="diff-file-del">-{file.deletions}</span>
                      </div>
                    </div>
                    {expandedFiles.has(file.filename) && (
                      <div className="diff-file-body">
                        <DiffViewer
                          patch={file.patch}
                          filename={file.filename}
                          activeLine={activeStep?.file_path === file.filename ? activeStep.line_number : null}
                          diffMode={diffMode}
                          findings={fileFindings}
                          onCopyFix={(text) => handleCopyFix(text)}
                          onCommitFix={handleCommitFix}
                          committingFindingId={committingFindingId}
                          isMerged={isMerged}
                          onSelectFinding={(fId) => {
                            setActiveFindingId(fId)
                            setActiveTab('issues')
                          }}
                        />
                      </div>
                    )}
                  </div>
                )
              })
            ) : (
              <div className="glass-card empty-state">
                <FileCode size={28} color="var(--text-muted)" />
                <h3 className="empty-state-title">No Diff Available</h3>
              </div>
            )}
          </div>
        )}

        {activeTab === 'history' && <PRHistoryTab history={history} />}

        {activeTab === 'chat' && (
          <PRChatPanel
            chatMessages={chatMessages}
            chatInput={chatInput}
            setChatInput={setChatInput}
            chatLoading={chatLoading}
            handleChat={handleChat}
            chatEndRef={chatEndRef}
          />
        )}
      </div>

      {ruleModalData && (
        <RuleDetailModal
          rule={ruleModalData}
          repoId={pr?.repo_id}
          onClose={() => setRuleModalData(null)}
          onToggleEnabled={handleToggleRuleEnabled}
          onAddExclusion={handleAddRuleExclusion}
          onRemoveExclusion={handleRemoveRuleExclusion}
        />
      )}
    </div>
  )
}
