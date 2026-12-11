/**
 * App.jsx — Root application component.
 *
 * Manages authentication state, routing between Login, Dashboard,
 * and PR Details pages, and provides the auth context.
 */
import { useState, useEffect, createContext, useContext, lazy, Suspense } from 'react'
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useSearchParams } from 'react-router-dom'

const Login = lazy(() => import('./pages/Login'))
const Dashboard = lazy(() => import('./pages/Dashboard'))
const PRDetails = lazy(() => import('./pages/PRDetails'))
const RulesManager = lazy(() => import('./pages/RulesManager'))
const ConnectRepos = lazy(() => import('./pages/ConnectRepos'))
const PromptPlayground = lazy(() => import('./pages/PromptPlayground'))

const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000'

// Auth Context
const AuthContext = createContext(null)
export const useAuth = () => useContext(AuthContext)

function AuthCallback() {
  const [searchParams] = useSearchParams()
  const navigate = useNavigate()
  const { setToken } = useAuth()

  useEffect(() => {
    const token = searchParams.get('token')
    if (token) {
      localStorage.setItem('jwt_token', token)
      setToken(token)
      navigate('/', { replace: true })
    } else {
      navigate('/login?error=' + encodeURIComponent(searchParams.get('error') || 'auth_failed'), { replace: true })
    }
  }, [searchParams, navigate, setToken])

  return (
    <div className="loading-container">
      <div className="spinner"></div>
    </div>
  )
}

function ProtectedRoute({ children }) {
  const { token, authReady } = useAuth()
  if (!authReady) {
    return (
      <div className="loading-container">
        <div className="spinner"></div>
      </div>
    )
  }
  if (!token) return <Navigate to="/login" replace />
  return children
}

function AppRoutes() {
  return (
    <Suspense fallback={<div className="loading-container"><div className="spinner"></div></div>}>
      <Routes>
        <Route path="/login" element={<Login />} />
        <Route path="/auth/callback" element={<AuthCallback />} />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <Dashboard />
            </ProtectedRoute>
          }
        />
        <Route
          path="/pr/:prId"
          element={
            <ProtectedRoute>
              <PRDetails />
            </ProtectedRoute>
          }
        />
        <Route
          path="/rules"
          element={
            <ProtectedRoute>
              <RulesManager />
            </ProtectedRoute>
          }
        />
        <Route
          path="/repos/connect"
          element={
            <ProtectedRoute>
              <ConnectRepos />
            </ProtectedRoute>
          }
        />
        <Route
          path="/playground"
          element={
            <ProtectedRoute>
              <PromptPlayground />
            </ProtectedRoute>
          }
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Suspense>
  )
}

export default function App() {
  const [token, setToken] = useState(localStorage.getItem('jwt_token'))
  const [user, setUser] = useState(null)
  const [authReady, setAuthReady] = useState(!localStorage.getItem('jwt_token'))
  const [navVersion, setNavVersion] = useState(0)

  const refreshNavCounts = () => setNavVersion(v => v + 1)

  useEffect(() => {
    if (!token) {
      setUser(null)
      setAuthReady(true)
      return
    }

    let cancelled = false
    setAuthReady(false)
    fetch(`${API_URL}/api/auth/me`, {
      headers: { Authorization: `Bearer ${token}` },
    })
      .then(res => {
        if (!res.ok) throw new Error('Invalid token')
        return res.json()
      })
      .then(data => {
        if (!cancelled) setUser(data)
      })
      .catch(() => {
        if (!cancelled) {
          localStorage.removeItem('jwt_token')
          setToken(null)
          setUser(null)
        }
      })
      .finally(() => {
        if (!cancelled) setAuthReady(true)
      })

    return () => { cancelled = true }
  }, [token])

  const logout = () => {
    localStorage.removeItem('jwt_token')
    setToken(null)
    setUser(null)
    setAuthReady(true)
  }

  return (
    <AuthContext.Provider value={{ token, setToken, user, logout, API_URL, authReady, navVersion, refreshNavCounts }}>
      <BrowserRouter>
        <AppRoutes />
      </BrowserRouter>
    </AuthContext.Provider>
  )
}
