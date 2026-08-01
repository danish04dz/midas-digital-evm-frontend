import React from 'react';
import { Navigate } from 'react-router-dom';
import { getToken, getUser } from '../utils/api';

export default function ProtectedRoute({ children, role }) {
  const token = getToken();
  const user  = getUser();

  if (!token || !user) return <Navigate to="/login" replace />;

  if (role === 'superadmin' && user.role !== 'superadmin') {
    // Redirect officer to their booth
    if (user.role === 'booth_officer' && user.boothId) {
      return <Navigate to={`/control/${user.boothId}`} replace />;
    }
    return <Navigate to="/login" replace />;
  }

  if (role === 'officer' && !['superadmin', 'booth_officer'].includes(user.role)) {
    return <Navigate to="/login" replace />;
  }

  return children;
}
