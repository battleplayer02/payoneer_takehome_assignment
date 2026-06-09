import React from 'react';
import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';
import { AuthProvider } from './context/AuthContext';
import Layout from './components/Layout';
import Login from './pages/Login';
import Dashboard from './pages/Dashboard';
import Users from './pages/Users';
import Roles from './pages/Roles';
import Expenses from './pages/Expenses';
import AuditLog from './pages/AuditLog';
import Payroll from './pages/Payroll';
import Reporting from './pages/Reporting';
import Workflows from './pages/Workflows';
import Invoices from './pages/Invoices';
import Notifications from './pages/Notifications';

export default function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route element={<Layout />}>
            <Route path="/dashboard" element={<Dashboard />} />
            <Route path="/users" element={<Users />} />
            <Route path="/roles" element={<Roles />} />
            <Route path="/expenses" element={<Expenses />} />
            <Route path="/audit" element={<AuditLog />} />
            <Route path="/payroll" element={<Payroll />} />
            <Route path="/reporting" element={<Reporting />} />
            <Route path="/workflows" element={<Workflows />} />
            <Route path="/invoices" element={<Invoices />} />
            <Route path="/notifications" element={<Notifications />} />
          </Route>
          <Route path="*" element={<Navigate to="/dashboard" replace />} />
        </Routes>
      </BrowserRouter>
    </AuthProvider>
  );
}
