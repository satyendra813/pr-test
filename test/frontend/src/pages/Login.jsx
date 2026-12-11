import { useState, useEffect } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '../App'
import Logo from '../components/Logo'
import { Shield, Zap, Eye, GitBranch, ArrowRight, RefreshCw, AlertCircle } from 'lucide-react'

function GithubIcon({ size = 18 }) {
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} fill="currentColor">
      <path d="M12 0C5.37 0 0 5.37 0 12c0 5.3 3.438 9.8 8.205 11.385.6.11.82-.26.82-.577 0-.285-.01-1.04-.015-2.04-3.338.724-4.042-1.61-4.042-1.61C4.422 18.07 3.633 17.7 3.633 17.7c-1.087-.744.084-.729.084-.729 1.205.084 1.838 1.236 1.838 1.236 1.07 1.835 2.809 1.305 3.495.998.108-.776.417-1.305.76-1.605-2.665-.3-5.466-1.332-5.466-5.93 0-1.31.465-2.38 1.235-3.22-.135-.303-.54-1.523.105-3.176 0 0 1.005-.322 3.3 1.23.96-.267 1.98-.399 3-.405 1.02.006 2.04.138 3 .405 2.28-1.552 3.285-1.23 3.285-1.23.645 1.653.24 2.873.12 3.176.765.84 1.23 1.91 1.23 3.22 0 4.61-2.805 5.625-5.475 5.92.42.36.81 1.096.81 2.22 0 1.606-.015 2.896-.015 3.286 0 .315.21.69.825.57C20.565 21.795 24 17.3 24 12c0-6.63-5.37-12-12-12z" />
    </svg>
  )
}

export default function Login() {
  const { token, API_URL } = useAuth()
  const navigate = useNavigate()
  const [searchParams] = useSearchParams()

  const oauthErrorParam = searchParams.get('error')
  const oauthErrorMessage = oauthErrorParam
    ? (oauthErrorParam === 'auth_failed'
        ? 'GitHub authentication failed or was cancelled. Please try again.'
        : `Authentication error: ${oauthErrorParam}`)
    : ''

  const [step, setStep] = useState('login') // 'login', 'checking-connection', 'connect-github'
  const [config, setConfig] = useState(null)
  const [errorMsg, setErrorMsg] = useState('')
  const [checking, setChecking] = useState(false)

  // Redirect to GitHub auth
  const handleLogin = () => {
    window.location.href = `${API_URL}/api/auth/github`
  }

  // Bypass login
  const handleDevLogin = () => {
    window.location.href = `${API_URL}/api/auth/dev-login`
  }

  // Check connection state post-auth
  const checkGitHubConnection = async (userToken) => {
    setChecking(true)
    setErrorMsg('')
    const headers = { Authorization: `Bearer ${userToken}` }
    
    try {
      // 1. Fetch multi-tenant config
      const configRes = await fetch(`${API_URL}/api/github/config`, { headers })
      if (!configRes.ok) throw new Error('Failed to load GitHub configurations')
      
      const configData = await configRes.json()
      setConfig(configData)

      if (!configData.is_multitenant) {
        // If not running in SaaS mode, redirect directly to dashboard
        navigate('/', { replace: true })
        return
      }

      // 2. Fetch available user repositories
      const reposRes = await fetch(`${API_URL}/api/github/user-repos`, { headers })
      if (reposRes.ok) {
        const userRepos = await reposRes.json()
        if (userRepos.length > 0) {
          // Connected & App authorized -> go to dashboard
          navigate('/', { replace: true })
        } else {
          // Authenticated but GitHub App needs installation
          setStep('connect-github')
        }
      } else {
        // User oauth token could be expired or lacks scopes -> connect
        setStep('connect-github')
      }
    } catch (err) {
      console.error('Error during login connection check:', err)
      setErrorMsg('Unable to verify repository access authorization. Redirecting...')
      setTimeout(() => {
        navigate('/', { replace: true })
      }, 2500)
    } finally {
      setChecking(false)
    }
  }

  // Intercept authentication token on load
  useEffect(() => {
    if (token) {
      setStep('checking-connection')
      checkGitHubConnection(token)
    }
  }, [token])

  // Listen for installation confirmation from popup inside login page
  useEffect(() => {
    const handleMessage = (event) => {
      if (event.origin !== window.location.origin) return
      if (event.data?.type === 'GITHUB_APP_INSTALLED') {
        if (token) {
          setStep('checking-connection')
          checkGitHubConnection(token)
        }
      }
    }
    window.addEventListener('message', handleMessage)
    return () => window.removeEventListener('message', handleMessage)
  }, [token])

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

  if (step === 'checking-connection' || checking) {
    return (
      <div className="login-page" style={{ background: 'linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%)' }}>
        <div className="login-card animate-fade-in-up" style={{
          width: 380,
          padding: '48px 36px',
          textAlign: 'center',
          background: 'var(--bg-card)',
          borderRadius: 'var(--radius-lg)',
          boxShadow: 'var(--shadow-premium)',
          border: '1px solid var(--border-color)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center'
        }}>
          <RefreshCw size={36} className="animate-spin" color="var(--accent-brand)" style={{ marginBottom: 20 }} />
          <h2 style={{ fontSize: '1.25rem', fontWeight: 800, color: 'var(--text-primary)', margin: '0 0 8px 0' }}>Verifying Access</h2>
          <p style={{ color: 'var(--text-secondary)', fontSize: '0.8125rem', lineHeight: 1.5, margin: 0 }}>
            Syncing repository integrations and validating session scopes...
          </p>
          {errorMsg && (
            <div style={{ marginTop: 16, color: 'var(--accent-red)', fontSize: '0.75rem', fontWeight: 600 }}>
              {errorMsg}
            </div>
          )}
        </div>
      </div>
    )
  }

  if (step === 'connect-github') {
    return (
      <div className="login-page" style={{ background: 'linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%)' }}>
        <div className="login-card animate-fade-in-up" style={{
          width: 380,
          padding: '48px 36px',
          background: 'var(--bg-card)',
          borderRadius: 'var(--radius-lg)',
          boxShadow: 'var(--shadow-premium)',
          border: '1px solid var(--border-color)',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center'
        }}>
          <div style={{
            width: 56,
            height: 56,
            borderRadius: '50%',
            background: 'var(--status-pending-light)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            marginBottom: 24,
            border: '1px solid rgba(234, 179, 8, 0.15)'
          }}>
            <GitBranch size={24} color="var(--status-pending)" />
          </div>

          <h1 style={{
            fontSize: '1.4rem',
            fontWeight: 800,
            color: 'var(--text-primary)',
            margin: '0 0 8px 0',
            textAlign: 'center'
          }}>Connect GitHub App</h1>
          <p style={{
            fontSize: '0.8125rem',
            color: 'var(--text-secondary)',
            lineHeight: 1.5,
            margin: '0 0 24px 0',
            textAlign: 'center'
          }}>
            To enable automated pull request reviews, please authorize our GitHub App on your repositories.
          </p>

          {errorMsg && (
            <div 
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                padding: 10,
                borderRadius: 'var(--radius-sm)',
                background: 'var(--accent-red-light)',
                color: 'var(--accent-red)',
                fontSize: '0.75rem',
                fontWeight: 600,
                marginBottom: 16,
                border: '1px solid rgba(239, 68, 68, 0.15)',
                width: '100%'
              }}
            >
              <AlertCircle size={14} />
              {errorMsg}
            </div>
          )}

          <button 
            onClick={handleInstallPopup}
            className="btn btn-primary"
            style={{ 
              display: 'flex', 
              alignItems: 'center', 
              justifyContent: 'center', 
              gap: 8,
              width: '100%',
              height: 42,
              fontSize: '0.875rem',
              fontWeight: 700
            }}
            id="install-app-login-btn"
          >
            <GithubIcon size={16} />
            Authorize GitHub App
            <ArrowRight size={14} />
          </button>

          <div style={{ marginTop: 24, display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'center', width: '100%' }}>
            <button 
              onClick={() => navigate('/', { replace: true })}
              className="btn btn-secondary btn-sm"
              style={{
                width: '100%',
                fontSize: '0.8rem',
                fontWeight: 600
              }}
              id="skip-onboard-btn"
            >
              Skip for now
            </button>
            
            <button 
              onClick={() => checkGitHubConnection(token)}
              style={{
                background: 'none',
                border: 'none',
                color: 'var(--text-muted)',
                fontSize: '0.75rem',
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 4
              }}
            >
              <RefreshCw size={10} className={checking ? 'animate-spin' : ''} />
              I've installed the app, refresh status
            </button>
          </div>
        </div>
      </div>
    )
  }

  // Default step: 'login'
  return (
    <div className="login-page" style={{ background: 'linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%)' }}>
      <div className="login-card animate-fade-in-up" style={{
        width: 380,
        padding: '48px 36px',
        textAlign: 'center',
        background: 'var(--bg-card)',
        borderRadius: 'var(--radius-lg)',
        boxShadow: 'var(--shadow-premium)',
        border: '1px solid var(--border-color)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center'
      }}>
        {/* CodeShodhak Logo */}
        <Logo size={64} style={{ marginBottom: 24 }} />

        <h1 style={{
          fontSize: '1.5rem',
          fontWeight: 800,
          color: 'var(--text-primary)',
          margin: '0 0 8px 0',
          letterSpacing: '-0.02em'
        }}>
          CodeShodhak
        </h1>
        <p style={{
          fontSize: '0.8125rem',
          color: 'var(--text-secondary)',
          lineHeight: 1.5,
          margin: '0 0 28px 0',
          maxWidth: '280px'
        }}>
          Automated code analysis & security scanning for your pull requests.
        </p>

        {(oauthErrorMessage || errorMsg) && (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              padding: '10px 12px',
              borderRadius: 'var(--radius-sm)',
              background: 'var(--accent-red-light)',
              color: 'var(--accent-red)',
              fontSize: '0.75rem',
              fontWeight: 600,
              marginBottom: 16,
              border: '1px solid rgba(239, 68, 68, 0.2)',
              width: '100%',
              textAlign: 'left',
            }}
          >
            <AlertCircle size={15} style={{ flexShrink: 0 }} />
            <span>{oauthErrorMessage || errorMsg}</span>
          </div>
        )}

        {/* Primary Action Button */}
        <button
          className="btn btn-primary"
          onClick={handleLogin}
          id="github-login-btn"
          style={{
            width: '100%',
            height: 42,
            display: 'inline-flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            fontSize: '0.875rem',
            fontWeight: 700,
            marginBottom: 20
          }}
        >
          <GithubIcon size={16} />
          Sign in with GitHub
        </button>

        {/* Developer Bypass Option */}
        <button
          onClick={handleDevLogin}
          className="btn btn-secondary btn-sm"
          style={{
            fontSize: '0.72rem',
            color: 'var(--text-secondary)',
            fontWeight: 600,
            padding: '6px 12px',
            border: '1px solid var(--border-color)'
          }}
          id="dev-bypass-btn"
        >
          Use developer bypass
        </button>
      </div>
    </div>
  )
}
