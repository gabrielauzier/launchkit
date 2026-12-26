import { Navigate } from 'react-router-dom'
import { useAuth } from '@/contexts/auth-context'
import { DesignSystemBridge } from '@/components/design-system-bridge'

export function ProtectedRoute({ children }: { children: React.ReactNode }) {
  const { token, isLoading } = useAuth()

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    )
  }

  if (!token) {
    return <Navigate to="/login" replace />
  }

  // The bridge reads the admin formats, which need a session: mounted above
  // the sign-in pages, its 401 sent the login page back to /login in a loop.
  return <DesignSystemBridge>{children}</DesignSystemBridge>
}
