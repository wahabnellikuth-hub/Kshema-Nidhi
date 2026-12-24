import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { useApp } from '../../context/AppContext';
import type { OrganiserRole } from '../../types/database';

interface ProtectedRouteProps {
  allowedRoles?: OrganiserRole[];
  children?: React.ReactNode;
}

export function ProtectedRoute({ allowedRoles, children }: ProtectedRouteProps) {
  const {
    isConfigured,
    authLoading,
    dataLoading,
    session,
    user,
    isPasswordRecovery,
    currentOrganiser,
  } = useApp();
  const location = useLocation();

  if (authLoading || (session && user && dataLoading && !currentOrganiser)) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <div className="text-center space-y-2">
          <div className="w-10 h-10 border-4 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-semibold text-slate-600">Verifying session...</p>
        </div>
      </div>
    );
  }

  if (!isConfigured) {
    return <Navigate to="/admin/setup" replace />;
  }

  if (!session || !user) {
    return <Navigate to="/admin/login" state={{ from: location }} replace />;
  }

  if (isPasswordRecovery) {
    return <Navigate to="/admin/reset-password" replace />;
  }

  if (!currentOrganiser || !currentOrganiser.is_active) {
    return <Navigate to="/admin/access-pending" replace />;
  }

  if (allowedRoles && !allowedRoles.includes(currentOrganiser.role)) {
    return <Navigate to="/admin" replace />;
  }

  return children ? <>{children}</> : <Outlet />;
}
