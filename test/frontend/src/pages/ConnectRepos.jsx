import { useState, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../App'
import Header from '../components/Header'
import {
  GitBranch, ArrowLeft, RefreshCw, ExternalLink,
  Plus, Check, Building, Lock, Globe, AlertCircle,
  Search, ShieldAlert, Sparkles, CheckCircle, Database, Loader2
} from 'lucide-react'

export default function ConnectRepos() {
  const { token, user, logout, API_URL, refreshNavCounts } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const [repos, setRepos] = useState([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [config, setConfig] = useState(null)
  const [searchQuery, setSearchQuery] = useState('')
  const [togglingId, setTogglingId] = useState(null)
  const [indexingRepoId, setIndexingRepoId] = useState(null)
  const [notif, setNotif] = useState(null)

  const headers = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json'
  }

  // Detect if we are in a popup and redirecting from GitHub installation callback
  useEffect(() => {
    const status = searchParams.get('status')
    if (status === 'success') {
      if (window.opener && window.opener !== window) {
        try {
          window.opener.postMessage({ type: 'GITHUB_APP_INSTALLED', status: 'success' }, window.location.origin)
        } catch (e) {
          console.error('Failed to postMessage to opener:', e)
        }
        setTimeout(() => {
          try {
            window.close()
          } catch (e) {
            console.error('Failed to close popup window:', e)
          }
        }, 500)
      } else {
        showNotification('GitHub App installed successfully!', 'success')
        // Remove query parameters
        navigate('/repos/connect', { replace: true })
        fetchRepos(true)
      }
    }
  }, [searchParams])

  // Listen for installation confirmation from popups
  useEffect(() => {
    const handleMessage = (event) => {
      if (event.origin !== window.location.origin) return
      if (event.data?.type === 'GITHUB_APP_INSTALLED') {
        showNotification('GitHub App installed successfully!', 'success')
        fetchRepos(true)
      }
    }
    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [])

  const handleInstallPopup = (e) => {
    if (e) e.preventDefault()
    if (!config?.app_install_url) return
    const width = 800
    const height = 800
    const left = window.screen.width / 2 - width / 2
    const top = window.screen.height / 2 - height / 2
    window.open(
      config.app_install_url,
      'GitHubAppInstall',
      `width=${width},height=${height},top=${top},left=${left},scrollbars=yes`
    )
  }

  const showNotification = (msg, type = 'success') => {
    setNotif({ msg, type })
    setTimeout(() => setNotif(null), 5000)
  }

  const fetchConfig = async () => {
    try {
      const res = await fetch(`${API_URL}/api/github/config`, { headers })
      if (res.ok) {
        setConfig(await res.json())
      }
    } catch (err) {
      console.error('Failed to fetch github config:', err)
    }
  }

  const fetchRepos = async (isSilent = false) => {
    if (!isSilent) setLoading(true)
    else setRefreshing(true)
    try {
      const res = await fetch(`${API_URL}/api/github/user-repos`, { headers })
      if (res.ok) {
        setRepos(await res.json())
      } else {
        console.error('Failed to fetch user repositories')
      }
    } catch (err) {
      console.error('Error fetching repositories:', err)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  const handleToggleRepo = async (repo) => {
    setTogglingId(repo.github_repo_id)
    const newActiveState = !repo.is_active

    try {
      const res = await fetch(`${API_URL}/api/github/repos/toggle`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          github_repo_id: repo.github_repo_id,
          name: repo.name,
          owner_login: repo.owner_login,
          installation_id: repo.installation_id,
          is_active: newActiveState
        })
      })

      if (res.ok) {
        const data = await res.json()
        setRepos(prev =>
          prev.map(r =>
            r.github_repo_id === repo.github_repo_id
              ? { ...r, is_active: data.is_active, db_id: data.db_id }
              : r
          )
        )
        if (refreshNavCounts) refreshNavCounts()
        showNotification(
          `${repo.owner_login}/${repo.name} ${newActiveState ? 'onboarded successfully' : 'deprovisioned successfully'}.`,
          'success'
        )
      } else {
        const errData = await res.json()
        showNotification(errData.detail || 'Failed to toggle repository connection.', 'error')
      }
    } catch (err) {
      showNotification('Network error toggling repository connection.', 'error')
    } finally {
      setTogglingId(null)
    }
  }

  const handleIndexMemory = async (repo) => {
    const repoId = repo.db_id || repo.id
    if (!repoId) return
    setIndexingRepoId(repoId)
    try {
      const res = await fetch(`${API_URL}/api/dashboard/repos/${repoId}/index-memory`, {
        method: 'POST',
        headers,
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok) {
        setRepos(prev =>
          prev.map(r => {
            const idMatch = (r.db_id || r.id) === repoId
            if (!idMatch) return r
            return {
              ...r,
              memory_status: {
                indexed: true,
                chunks_count: data.chunks_count ?? 0,
                files_indexed: data.files_indexed ?? 0,
                last_indexed_at: data.last_indexed_at || new Date().toISOString(),
                status: data.status || 'indexed',
              },
            }
          })
        )
        showNotification(
          data.message || `Indexed ${data.files_indexed ?? 0} files (${data.chunks_count ?? 0} chunks) for ${repo.name}.`,
          'success'
        )
      } else {
        showNotification(data.detail || 'Failed to index repository memory.', 'error')
      }
    } catch (err) {
      showNotification('Network error indexing repository memory.', 'error')
    } finally {
      setIndexingRepoId(null)
    }
  }

  useEffect(() => {
    fetchConfig()
    fetchRepos()
  }, [])

  // Filter repositories based on search
  const filteredRepos = repos.filter(repo => {
    const query = searchQuery.toLowerCase()
    return (
      (repo.name || '').toLowerCase().includes(query) ||
      (repo.owner_login || '').toLowerCase().includes(query)
    )
  })

  // Group by Organization / Installation Account
  const groupedRepos = filteredRepos.reduce((acc, repo) => {
    const orgKey = repo.installation_account || repo.owner_login
    if (!acc[orgKey]) {
      acc[orgKey] = {
        name: orgKey,
        avatar: repo.installation_avatar || '',
        repos: []
      }
    }
    acc[orgKey].repos.push(repo)
    return acc
  }, {})

  const orgKeys = Object.keys(groupedRepos)

  return (
    <div style={{ background: '#f8fafc', minHeight: '100vh', display: 'flex', flexDirection: 'column' }}>
      <Header />

      {/* Main Content */}
      <div className="container" style={{ flex: 1, padding: '24px 20px', maxWidth: 1000, margin: '0 auto', width: '100%', paddingBottom: '70px' }}>
        {/* Back and Title Row */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 24, gap: 16 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <button className="btn btn-secondary" onClick={() => navigate('/')} style={{ padding: '8px 12px', minWidth: 'auto' }}>
              <ArrowLeft size={16} />
            </button>
            <div>
              <h1 style={{ fontSize: '1.5rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>Connect GitHub Repositories</h1>
              <p style={{ color: 'var(--text-secondary)', fontSize: '0.85rem', marginTop: 4, margin: 0 }}>
                Select which repositories to onboard for automatic AI quality reviews.
              </p>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {config?.app_install_url && (
              <button
                onClick={handleInstallPopup}
                className="btn btn-primary"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                <Plus size={14} />
                Install App on Org
              </button>
            )}
            <button
              className="btn btn-secondary"
              onClick={() => fetchRepos(true)}
              disabled={loading || refreshing}
            >
              <RefreshCw size={14} className={refreshing ? 'animate-spin' : ''} />
              Sync Repos
            </button>
          </div>
        </div>

        {/* Notifications */}
        {notif && (
          <div
            className={`glass-card`}
            style={{
              padding: '12px 16px',
              marginBottom: 20,
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              background: notif.type === 'error' ? 'var(--accent-red-light)' : 'var(--status-approved-light)',
              borderColor: notif.type === 'error' ? 'rgba(239, 68, 68, 0.2)' : 'rgba(16, 185, 129, 0.2)',
              color: notif.type === 'error' ? 'var(--accent-red)' : 'var(--status-approved)',
              borderWidth: '1px',
              borderStyle: 'solid'
            }}
          >
            {notif.type === 'error' ? <ShieldAlert size={18} /> : <CheckCircle size={18} />}
            <span style={{ fontSize: '0.875rem', fontWeight: 600 }}>{notif.msg}</span>
          </div>
        )}

        {/* Search & Stats Header */}
        <div className="glass-card" style={{ padding: '16px 20px', marginBottom: 20, display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ position: 'relative', flex: 1 }}>
            <Search 
              size={14} 
              color="var(--text-muted)" 
              style={{ 
                position: 'absolute', 
                left: 12, 
                top: '50%', 
                transform: 'translateY(-50%)', 
                pointerEvents: 'none' 
              }} 
            />
            <input
              type="text"
              placeholder="Search available repositories..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="input"
              style={{ paddingLeft: 34, width: '100%' }}
            />
          </div>
          <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', fontWeight: 600 }}>
            {repos.filter(r => r.is_active).length} Connected / {repos.length} Available
          </div>
        </div>

        {/* Main Loading / Empty / List body */}
        {loading ? (
          <div className="loading-container" style={{ minHeight: 300 }}>
            <div className="spinner"></div>
          </div>
        ) : orgKeys.length === 0 ? (
          <div className="glass-card" style={{ padding: '48px 24px', textAlign: 'center', color: 'var(--text-secondary)' }}>
            <Building size={48} color="var(--text-muted-light)" style={{ margin: '0 auto 16px auto' }} />
            <h3 style={{ fontWeight: 800, color: 'var(--text-primary)', margin: 0 }}>No Repositories Available</h3>
            <p style={{ maxWidth: 450, margin: '8px auto 20px auto', fontSize: '0.85rem', lineHeight: 1.5 }}>
              We couldn't find any repositories connected. Ensure you have installed the GitHub App on your personal account or organization and authorized it.
            </p>
            {config?.app_install_url && (
              <button
                onClick={handleInstallPopup}
                className="btn btn-primary"
              >
                <Plus size={14} />
                Install GitHub App
              </button>
            )}
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 24 }}>
            {orgKeys.map(orgName => {
              const org = groupedRepos[orgName]
              return (
                <div key={orgName} className="glass-card" style={{ padding: 0, overflow: 'hidden' }}>
                  {/* Org Header Row */}
                  <div style={{ padding: '16px 20px', background: 'var(--bg-primary)', borderBottom: '1px solid var(--border-color)', display: 'flex', alignItems: 'center', gap: 12 }}>
                    {org.avatar ? (
                      <img src={org.avatar} alt={orgName} style={{ width: 24, height: 24, borderRadius: 'var(--radius-sm)', border: '1px solid var(--border-color)' }} />
                    ) : (
                      <Building size={20} color="var(--text-muted)" />
                    )}
                    <span style={{ fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)' }}>{orgName}</span>
                    <span style={{ fontSize: '0.72rem', background: 'var(--bg-secondary)', padding: '2px 8px', borderRadius: 10, fontWeight: 700, color: 'var(--text-secondary)' }}>
                      {org.repos.length} Repositories
                    </span>
                  </div>

                  {/* Repos list table */}
                  <div style={{ display: 'flex', flexDirection: 'column' }}>
                    {org.repos.map((repo, idx) => (
                      <div
                        key={repo.github_repo_id}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '16px 20px',
                          borderBottom: idx === org.repos.length - 1 ? 'none' : '1px solid var(--border-color)',
                          background: repo.is_active ? 'var(--status-approved-light)' : 'transparent'
                        }}
                      >
                        {/* Title and Visibility */}
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                            <span style={{ fontSize: '0.875rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                              {repo.name}
                            </span>
                            <span
                              style={{
                                fontSize: '0.65rem',
                                padding: '2px 6px',
                                borderRadius: 4,
                                fontWeight: 700,
                                background: repo.private ? 'var(--accent-red-light)' : 'var(--status-approved-light)',
                                color: repo.private ? 'var(--accent-red)' : 'var(--status-approved)',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 4,
                                border: `1px solid ${repo.private ? 'rgba(239, 68, 68, 0.15)' : 'rgba(16, 185, 129, 0.15)'}`
                              }}
                            >
                              {repo.private ? <Lock size={10} /> : <Globe size={10} />}
                              {repo.private ? 'Private' : 'Public'}
                            </span>
                          </div>
                          {repo.description && (
                            <span style={{ fontSize: '0.78rem', color: 'var(--text-secondary)', maxWidth: 600 }}>
                              {repo.description}
                            </span>
                          )}
                          <a
                            href={repo.html_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ fontSize: '0.7rem', color: 'var(--accent-brand)', textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4, width: 'fit-content' }}
                          >
                            View on GitHub
                            <ExternalLink size={10} />
                          </a>
                        </div>

                        {/* Action Onboard & Index Memory buttons */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                          {repo.is_active && (repo.db_id || repo.id) && (() => {
                            const targetRepoId = repo.db_id || repo.id
                            const isIndexing = indexingRepoId === targetRepoId
                            const mem = repo.memory_status
                            return (
                              <>
                                {mem && (mem.indexed || mem.chunks_count > 0 || mem.status) && (
                                  <span
                                    style={{
                                      fontSize: '0.7rem',
                                      fontWeight: 700,
                                      padding: '3px 9px',
                                      borderRadius: 12,
                                      background: mem.indexed ? 'rgba(59, 130, 246, 0.08)' : 'var(--bg-secondary)',
                                      color: mem.indexed ? 'var(--accent-brand)' : 'var(--text-secondary)',
                                      border: `1px solid ${mem.indexed ? 'rgba(59, 130, 246, 0.2)' : 'var(--border-color)'}`,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 4,
                                    }}
                                    title={mem.last_indexed_at ? `Last indexed: ${new Date(mem.last_indexed_at).toLocaleString()}` : undefined}
                                  >
                                    <Database size={11} />
                                    {mem.chunks_count != null ? `${mem.chunks_count} chunks` : mem.status}
                                  </span>
                                )}
                                <button
                                  type="button"
                                  onClick={() => handleIndexMemory(repo)}
                                  disabled={isIndexing}
                                  className="btn btn-secondary"
                                  style={{
                                    padding: '6px 12px',
                                    fontSize: '0.75rem',
                                    fontWeight: 700,
                                    borderRadius: 'var(--radius-sm)',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 6,
                                  }}
                                >
                                  {isIndexing ? (
                                    <Loader2 size={12} className="animate-spin" />
                                  ) : (
                                    <Database size={12} />
                                  )}
                                  {isIndexing ? 'Indexing...' : 'Index Memory'}
                                </button>
                              </>
                            )
                          })()}

                          <button
                            onClick={() => handleToggleRepo(repo)}
                            disabled={togglingId === repo.github_repo_id}
                            className={`btn ${repo.is_active ? 'btn-secondary' : 'btn-primary'}`}
                            style={{
                              padding: '6px 16px',
                              fontSize: '0.78rem',
                              fontWeight: 700,
                              borderRadius: 'var(--radius-sm)',
                              borderColor: repo.is_active ? 'rgba(16, 185, 129, 0.2)' : 'transparent',
                              color: repo.is_active ? 'var(--status-approved)' : 'var(--text-inverse)',
                              background: repo.is_active ? 'var(--status-approved-light)' : 'var(--accent-brand)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 6
                            }}
                          >
                            {togglingId === repo.github_repo_id ? (
                              <RefreshCw size={12} className="animate-spin" />
                            ) : repo.is_active ? (
                              <Check size={12} />
                            ) : (
                              <Plus size={12} />
                            )}
                            {togglingId === repo.github_repo_id
                              ? 'Saving...'
                              : repo.is_active
                              ? 'Active'
                              : 'Connect'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
