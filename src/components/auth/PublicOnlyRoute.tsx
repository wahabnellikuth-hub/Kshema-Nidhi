import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useApp } from '../../context/AppContext';

export function PublicOnlyRoute({ children }: { children?: React.ReactNode }) {
  const { isConfigured, authLoading, session, user, currentOrganiser, isPasswordRecovery } = useApp();
  const location = useLocation();

  if (authLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!isConfigured) {
    return <Navigate to="/admin/setup" replace />;
  }

  if (isPasswordRecovery) {
    return <Navigate to="/admin/reset-password" replace />;
  }

  if (session && user) {
    if (!currentOrganiser || !currentOrganiser.is_active) {
      return <Navigate to="/admin/access-pending" replace />;
    }
    const fromState = (location.state as { from?: { pathname?: string } } | null)?.from?.pathname;
    return <Navigate to={fromState || '/admin'} replace />;
  }

  return children ? <>{children}</> : <Outlet />;
}
