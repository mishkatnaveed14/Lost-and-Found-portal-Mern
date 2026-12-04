import React from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export const ProtectedRoute = ({ children, allowedRoles }) => {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F4F5F7] flex items-center justify-center">
        <div className="bg-white border border-[#E8E8E8] rounded-xl px-8 py-6 flex items-center gap-3">
          <div className="w-5 h-5 border-2 border-[#299D91] border-t-transparent rounded-full animate-spin" />
          <span className="text-sm font-medium text-[#525256]">Loading workspace...</span>
        </div>
      </div>
    );
  }

  if (!user) {
    return <Navigate to="/login" state={{ from: location }} replace />;
  }

  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to="/overview" replace />;
  }

  return <>{children}</>;
};
