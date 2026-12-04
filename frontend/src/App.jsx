import React from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { AuthProvider } from "./context/AuthContext";
import { SocketProvider } from "./context/SocketContext";
import { ProtectedRoute } from "./components/ProtectedRoute";
import { DashboardLayout } from "./layouts/DashboardLayout";
import { LoginPage } from "./pages/LoginPage";
import { SignupPage } from "./pages/SignupPage";
import { ForgotPasswordPage } from "./pages/ForgotPasswordPage";
import { OverviewPage } from "./pages/OverviewPage";
import { LostFoundPage } from "./pages/LostFoundPage";
import { ComplaintsPage } from "./pages/ComplaintsPage";
import { VolunteersPage } from "./pages/VolunteersPage";
import { ChatPage } from "./pages/ChatPage";
import { AdminPanelPage } from "./pages/AdminPanelPage";
import { SettingsPage } from "./pages/SettingsPage";
import { PrivateAdminPortalPage } from "./pages/PrivateAdminPortalPage";
import { ThemeProvider } from "./context/ThemeContext";

export default function App() {
  return (
    <BrowserRouter>
      <ThemeProvider>
        <AuthProvider>
          <SocketProvider>
            <Routes>
              <Route path="/login" element={<LoginPage />} />
              <Route path="/signup" element={<SignupPage />} />
              <Route path="/forgot-password" element={<ForgotPasswordPage />} />
              <Route
                path="/portal-admin-init"
                element={<PrivateAdminPortalPage />}
              />

              <Route
                path="/"
                element={
                  <ProtectedRoute>
                    <DashboardLayout />
                  </ProtectedRoute>
                }
              >
                <Route index element={<Navigate to="/overview" replace />} />
                <Route path="overview" element={<OverviewPage />} />
                <Route path="lost-found" element={<LostFoundPage />} />
                <Route path="complaints" element={<ComplaintsPage />} />
                <Route path="volunteers" element={<VolunteersPage />} />
                <Route path="messages" element={<ChatPage />} />
                <Route
                  path="admin"
                  element={
                    <ProtectedRoute allowedRoles={["admin"]}>
                      <AdminPanelPage />
                    </ProtectedRoute>
                  }
                />
                <Route path="settings" element={<SettingsPage />} />
              </Route>

              <Route path="*" element={<Navigate to="/overview" replace />} />
            </Routes>
          </SocketProvider>
        </AuthProvider>
      </ThemeProvider>
    </BrowserRouter>
  );
}
