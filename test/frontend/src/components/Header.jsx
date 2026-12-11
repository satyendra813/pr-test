import { useState, useEffect, useRef } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useAuth } from '../App'
import Logo from './Logo'
import {
  LogOut, Settings, GitBranch,
  User, ChevronDown, LayoutDashboard
} from 'lucide-react'

export default function Header() {
  const { token, setToken, user, logout, API_URL, navVersion } = useAuth()
  const navigate = useNavigate()
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const [config, setConfig] = useState(null)
  const [isConnected, setIsConnected] = useState(false)
  const [connectedCount, setConnectedCount] = useState(0)
  const [loading, setLoading] = useState(true)
  const [tenants, setTenants] = useState([])
  const [activeTenant, setActiveTenant] = useState(null)
  const dropdownRef = useRef(null)

  const headers = { Authorization: `Bearer ${token}` }

  // Toggle dropdown
  const toggleDropdown = () => setDropdownOpen(!dropdownOpen)

  // Switch tenant context
  const handleSwitchTenant = async (tenantId) => {
    try {
      const res = await fetch(`${API_URL}/api/auth/tenants/switch`, {
        method: 'POST',
        headers: {
          ...headers,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({ tenant_id: tenantId })
      })
      if (res.ok) {
        const data = await res.json()
        const nextToken = data.access_token || data.token
        if (nextToken) {
          localStorage.setItem('jwt_token', nextToken)
          if (setToken) setToken(nextToken)
        }
        window.location.reload()
      }
    } catch (err) {
      console.error('Failed to switch tenant:', err)
    }
  }

  // Close dropdown on click outside
  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setDropdownOpen(false)
      }
    }
    document.addEventListener('mousedown', handleClickOutside)
    return () => document.removeEventListener('mousedown', handleClickOutside)
  }, [])

  // Fetch connection status, config, and tenants
  useEffect(() => {
    if (!token) return

    const fetchData = async () => {
      try {
        // Fetch config first
        const configRes = await fetch(`${API_URL}/api/github/config`, { headers })
        if (configRes.ok) {
          const configData = await configRes.json()
          setConfig(configData)

          // Always fetch connected repos for badge count
          const reposRes = await fetch(`${API_URL}/api/github/connected-repos`, { headers })
          if (reposRes.ok) {
            const connectedRepos = await reposRes.json()
            setConnectedCount(Array.isArray(connectedRepos) ? connectedRepos.length : 0)
          }

          if (configData.is_multitenant) {
            // Fetch all user repos to determine if App is authorized
            const userReposRes = await fetch(`${API_URL}/api/github/user-repos`, { headers })
            if (userReposRes.ok) {
              const userRepos = await userReposRes.json()
              setIsConnected(Array.isArray(userRepos) && userRepos.length > 0)
            } else {
              setIsConnected(false)
            }
          }
        }

        // Fetch user organization memberships
        const tenantsRes = await fetch(`${API_URL}/api/auth/tenants`, { headers })
        if (tenantsRes.ok) {
          const tenantsData = await tenantsRes.json()
          setTenants(tenantsData)
          const active = tenantsData.find(t => t.is_active) || tenantsData[0]
          setActiveTenant(active)
        }
      } catch (err) {
        console.error('Header data fetch failed:', err)
      } finally {
        setLoading(false)
      }
    }

    fetchData()
  }, [token, navVersion])

  return (
    <nav className="navbar" style={{ background: '#ffffff', borderBottom: '1px solid var(--border-color)', zIndex: 100, boxShadow: 'var(--shadow-sm)' }}>
      <div className="container navbar-inner" style={{ padding: '0 20px', height: 56, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>

        {/* Brand logo & Tenant Switcher */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <Link to="/" style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}>
            <div className="navbar-brand" style={{ color: 'var(--text-primary)', fontWeight: 800, display: 'flex', alignItems: 'center', gap: 10 }}>
              <Logo size={28} />
              CodeShodhak
            </div>
          </Link>

          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <Link
              to="/"
              style={{
                fontSize: '0.76rem',
                fontWeight: 600,
                color: 'var(--text-secondary)',
                padding: '4px 10px',
                borderRadius: 6,
                borderBottom: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5
              }}
            >
              <LayoutDashboard size={13} />
              Dashboard
            </Link>
            <Link
              to="/repos/connect"
              style={{
                fontSize: '0.76rem',
                fontWeight: 600,
                color: 'var(--text-secondary)',
                padding: '4px 10px',
                borderRadius: 6,
                borderBottom: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5
              }}
            >
              <GitBranch size={13} />
              Connect Repos
              {connectedCount > 0 && (
                <span style={{ background: 'var(--status-approved-light)', color: 'var(--status-approved)', padding: '1px 6px', borderRadius: 10, fontSize: '0.62rem', fontWeight: 700 }}>
                  {connectedCount}
                </span>
              )}
            </Link>
            <Link
              to="/rules"
              style={{
                fontSize: '0.76rem',
                fontWeight: 600,
                color: 'var(--text-secondary)',
                padding: '4px 10px',
                borderRadius: 6,
                borderBottom: 'none',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5
              }}
            >
              <Settings size={13} />
              Rules
            </Link>
          </div>

          {tenants.length > 1 && (
            <div style={{ position: 'relative', display: 'inline-flex', alignItems: 'center' }}>
              <select
                value={activeTenant?.id || ''}
                onChange={(e) => handleSwitchTenant(Number(e.target.value))}
                style={{
                  background: 'var(--bg-secondary)',
                  color: 'var(--text-primary)',
                  border: '1px solid var(--border-color)',
                  borderRadius: 'var(--radius-sm)',
                  padding: '4px 8px',
                  fontSize: '0.72rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                  outline: 'none',
                }}
              >
                {tenants.map(t => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* User profile & GitHub statuses */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>

          {/* GitHub Connection Badge (SaaS mode only) */}
          {config?.is_multitenant && !loading && (
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <div
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '4px 10px',
                  borderRadius: 12,
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  background: isConnected ? 'var(--status-approved-light)' : 'var(--status-pending-light)',
                  border: `1px solid ${isConnected ? 'rgba(16, 185, 129, 0.2)' : 'rgba(234, 179, 8, 0.2)'}`,
                  color: isConnected ? 'var(--status-approved)' : 'var(--status-pending)'
                }}
              >
                <span
                  style={{
                    width: 6,
                    height: 6,
                    borderRadius: '50%',
                    background: isConnected ? 'var(--status-approved)' : 'var(--status-pending)',
                    display: 'inline-block'
                  }}
                />
                {isConnected ? 'Connected' : 'Not Connected'}
              </div>

              {!isConnected && (
                <button
                  onClick={() => navigate('/repos/connect')}
                  className="btn btn-secondary btn-sm"
                  style={{
                    padding: '2px 8px',
                    fontSize: '0.7rem',
                    height: 22,
                    minWidth: 'auto',
                    background: 'var(--status-pending-light)',
                    borderColor: 'rgba(234, 179, 8, 0.2)',
                    color: 'var(--status-pending)',
                    margin: 0
                  }}
                >
                  Connect GitHub
                </button>
              )}
            </div>
          )}

          {/* User profile dropdown trigger */}
          <div ref={dropdownRef} style={{ position: 'relative' }}>
            <div
              onClick={toggleDropdown}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                cursor: 'pointer',
                userSelect: 'none',
                padding: '4px 8px',
                borderRadius: 6,
                background: dropdownOpen ? 'var(--bg-secondary)' : 'transparent',
                transition: 'background 0.2s'
              }}
            >
              {user?.avatar_url ? (
                <img
                  src={user.avatar_url}
                  alt="avatar"
                  className="navbar-avatar"
                  style={{ border: '1px solid var(--border-color)', margin: 0, width: 28, height: 28 }}
                />
              ) : (
                <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'var(--bg-secondary)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  <User size={14} color="var(--text-muted)" />
                </div>
              )}
              <ChevronDown size={14} color="var(--text-muted)" style={{ transform: dropdownOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
            </div>

            {/* Premium Dropdown menu */}
            {dropdownOpen && (
              <div
                className="glass-card"
                style={{
                  position: 'absolute',
                  right: 0,
                  top: '100%',
                  marginTop: 8,
                  width: 220,
                  padding: 8,
                  background: '#ffffff',
                  borderColor: 'var(--border-color)',
                  boxShadow: 'var(--shadow-lg)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 4,
                  animation: 'fadeIn 0.15s ease-out'
                }}
              >
                {/* User info header */}
                <div style={{ padding: '8px 12px', borderBottom: '1px solid var(--border-color)', marginBottom: 4 }}>
                  <div style={{ fontSize: '0.825rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                    {user?.username || 'Developer'}
                  </div>
                  <div style={{ fontSize: '0.7rem', color: 'var(--text-secondary)', marginTop: 2, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {user?.email || 'No email associated'}
                  </div>
                </div>

                {/* Dropdown items */}
                <button
                  onClick={() => { setDropdownOpen(false); navigate('/') }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 12px',
                    fontSize: '0.78rem',
                    color: 'var(--text-secondary)',
                    background: 'none',
                    border: 'none',
                    textAlign: 'left',
                    width: '100%',
                    cursor: 'pointer',
                    borderRadius: 4,
                    transition: 'all 0.15s'
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-secondary)'; e.currentTarget.style.color = 'var(--text-primary)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'none'; e.currentTarget.style.color = 'var(--text-secondary)'; }}
                >
                  <LayoutDashboard size={14} />
                  Overview Dashboard
                </button>

                <button
                  onClick={() => { setDropdownOpen(false); navigate('/repos/connect') }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 12px',
                    fontSize: '0.78rem',
                    color: 'var(--text-secondary)',
                    background: 'none',
                    border: 'none',
                    textAlign: 'left',
                    width: '100%',
                    cursor: 'pointer',
                    borderRadius: 4,
                    transition: 'all 0.15s'
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-secondary)'; e.currentTarget.style.color = 'var(--text-primary)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'none'; e.currentTarget.style.color = 'var(--text-secondary)'; }}
                >
                  <GitBranch size={14} />
                  Connect Repos
                  {connectedCount > 0 && (
                    <span style={{ marginLeft: 'auto', background: 'var(--status-approved-light)', color: 'var(--status-approved)', padding: '1px 6px', borderRadius: 10, fontSize: '0.62rem' }}>
                      {connectedCount}
                    </span>
                  )}
                </button>

                <button
                  onClick={() => { setDropdownOpen(false); navigate('/rules') }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 12px',
                    fontSize: '0.78rem',
                    color: 'var(--text-secondary)',
                    background: 'none',
                    border: 'none',
                    textAlign: 'left',
                    width: '100%',
                    cursor: 'pointer',
                    borderRadius: 4,
                    transition: 'all 0.15s'
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--bg-secondary)'; e.currentTarget.style.color = 'var(--text-primary)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'none'; e.currentTarget.style.color = 'var(--text-secondary)'; }}
                >
                  <Settings size={14} />
                  Quality Profiles
                </button>

                {/* Log out section */}
                <div style={{ height: 1, background: 'var(--border-color)', margin: '4px 0' }} />

                <button
                  onClick={() => { setDropdownOpen(false); logout() }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    padding: '8px 12px',
                    fontSize: '0.78rem',
                    color: 'var(--accent-red)',
                    background: 'none',
                    border: 'none',
                    textAlign: 'left',
                    width: '100%',
                    cursor: 'pointer',
                    borderRadius: 4,
                    transition: 'all 0.15s'
                  }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--accent-red-light)'; e.currentTarget.style.color = 'var(--accent-red)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'none'; e.currentTarget.style.color = 'var(--accent-red)'; }}
                >
                  <LogOut size={14} />
                  Log Out
                </button>

              </div>
            )}
          </div>

        </div>

      </div>
    </nav>
  )
}
