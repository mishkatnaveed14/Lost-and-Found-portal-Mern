import { api } from './api';

export const authApi = {
  getPolicy: () => api.get('/auth/policy'),
  login: (payload) => api.post('/auth/login', payload),
  verifyAdmin2fa: (payload) => api.post('/auth/admin-2fa/verify', payload),
  resendAdmin2fa: (challengeToken) => api.post('/auth/admin-2fa/resend', { challengeToken }),
  setupAdminTotp: () => api.post('/auth/2fa/setup'),
  enableAdminTotp: (code) => api.post('/auth/2fa/enable', { code }),
  disableAdminTotp: (payload) => api.post('/auth/2fa/disable', payload),
  register: (payload) => api.post('/auth/register', payload),
  verifyEmail: (payload) => api.post('/auth/verify-email', payload),
  resendOtp: (email) => api.post('/auth/resend-otp', { email }),
  logout: () => api.post('/auth/logout'),
  logoutAllDevices: () => api.post('/auth/logout-all'),
  refresh: () => api.post('/auth/refresh'),
  me: () => api.get('/auth/me'),
  bootstrapStatus: () => api.get('/auth/bootstrap-status'),
  setupAdmin: (payload) => api.post('/auth/setup-admin', payload),
  claimAdmin: (passcode = '') => api.post('/auth/claim-admin', { passcode }),
  forgotPassword: (email) => api.post('/auth/forgot-password', { email }),
  resetPassword: (payload) => api.post('/auth/reset-password', payload),
  updateProfile: (payload) => api.patch('/auth/profile', payload),
  updatePassword: (payload) => api.patch('/auth/password', payload),
};

export const dashboardApi = {
  getSummary: () => api.get('/dashboard/summary'),
};

export const lostFoundApi = {
  list: (params) => api.get('/lost-found', { params }),
  create: (payload) => api.post('/lost-found', payload),
  requestClaim: (id, proof) => api.post(`/lost-found/${id}/claim`, { proof }),
  verifyClaim: (id, decision, resolvedNote) =>
    api.patch(`/lost-found/${id}/claim-verify`, {
      decision,
      resolvedNote,
    }),
  updateStatus: (id, status, resolvedNote) =>
    api.patch(`/lost-found/${id}/status`, { status, resolvedNote }),
  remove: (id) => api.delete(`/lost-found/${id}`),
};

export const complaintsApi = {
  list: (params) => api.get('/complaints', { params }),
  create: (payload) => api.post('/complaints', payload),
  updateStatus: (id, status, adminNotes) => {
    const payload = { status };
    if (adminNotes !== undefined) {
      payload.adminNotes = adminNotes;
    }
    return api.patch(`/complaints/${id}/status`, payload);
  },
  remove: (id) => api.delete(`/complaints/${id}`),
};
export const volunteersApi = {
  list: (params) => api.get('/volunteers', { params }),
  register: (payload) => api.post('/volunteers', payload),
  updateStatus: (id, status) => api.patch(`/volunteers/${id}/status`, { status }),
  remove: (id) => api.delete(`/volunteers/${id}`),
  listEvents: () => api.get('/volunteers/events'),
  createEvent: (payload) => api.post('/volunteers/events', payload),
  deleteEvent: (id) => api.delete(`/volunteers/events/${id}`),
};

export const notificationsApi = {
  list: () => api.get('/notifications'),
  markRead: (id) => api.patch(`/notifications/${id}/read`),
  markAllRead: () => api.patch('/notifications/read-all'),
};

export const chatApi = {
  getRooms: () => api.get('/chat/rooms'),
  getMessages: (roomId) => api.get(`/chat/rooms/${encodeURIComponent(roomId)}/messages`),
  sendMessage: (payload) => api.post('/chat/messages', payload),
};

export const usersApi = {
  directory: () => api.get('/users/directory'),
  listAll: () => api.get('/users'),
  auditLogs: (params) => api.get('/users/audit-logs', { params }),
  updateRole: (id, role) => api.patch(`/users/${id}/role`, { role }),
  reviewStaffRequest: (id, decision) =>
    api.patch(`/users/${id}/staff-request`, { decision }),
  verifyUser: (id) => api.patch(`/users/${id}/verify`),
  suspend: (id, suspended, reason) =>
    api.patch(`/users/${id}/suspend`, { suspended, reason }),
  moderateChat: (id, payload) =>
    api.patch(`/users/${id}/chat-moderation`, payload),
  remove: (id) => api.delete(`/users/${id}`),
};

export const uploadApi = {
  uploadFile: (file, purpose = 'general') => {
    const formData = new FormData();
    formData.append('file', file);
    const endpoint = purpose === 'complaint' ? '/uploads?purpose=complaint' : '/uploads';
    return api.post(endpoint, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
  },
};
