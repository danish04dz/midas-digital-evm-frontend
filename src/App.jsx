import React from 'react';
import { Routes, Route, Navigate } from 'react-router-dom';
import Login           from './pages/Login';
import AdminDashboard  from './pages/AdminDashboard';
import ControlUnit     from './pages/ControlUnit';
import BallotUnit      from './pages/BallotUnit';
import PublicResults   from './pages/PublicResults';
import ProtectedRoute  from './components/ProtectedRoute';

export default function App() {
  return (
    <Routes>
      <Route path="/"            element={<Navigate to="/result" replace />} />
      <Route path="/login"       element={<Login />} />
      <Route path="/result"      element={<PublicResults />} />

      {/* Ballot units — no login required */}
      <Route path="/ballot/:boothId" element={<BallotUnit />} />
      <Route path="/ballot"          element={<Navigate to="/ballot/1" replace />} />

      {/* Protected routes */}
      <Route path="/admin" element={
        <ProtectedRoute role="superadmin"><AdminDashboard /></ProtectedRoute>
      } />
      <Route path="/control/:boothId" element={
        <ProtectedRoute role="officer"><ControlUnit /></ProtectedRoute>
      } />
      <Route path="/control" element={<Navigate to="/login" replace />} />

      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
