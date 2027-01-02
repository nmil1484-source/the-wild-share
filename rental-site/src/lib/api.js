import axios from 'axios';

// Use relative path for API calls - works in both dev and production
const API_BASE_URL = '/api';

// Create axios instance
const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Add token to requests if available
api.interceptors.request.use((config) => {
  const token = localStorage.getItem('access_token');
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Auth API
export const authAPI = {
  register: (data) => api.post('/auth/register', data),
  login: (data) => api.post('/auth/login', data),
  getProfile: () => api.get('/auth/me'),
  updateProfile: (data) => api.put('/auth/profile', data),
  deleteAccount: () => api.delete('/auth/delete-account'),
  requestPasswordReset: (data) => api.post('/auth/request-password-reset', data),
  resetPassword: (data) => api.post('/auth/reset-password', data),
};

// Equipment API
export const equipmentAPI = {
  getPriceGuide: (category) => api.get('/equipment/price-guide', { params: { category } }),
  search: (params) => api.get('/equipment', { params }),
  searchMap: (params) => api.get('/equipment/map', { params }),
  getById: (id) => api.get(`/equipment/${id}`),
  create: (data) => api.post('/equipment', data),
  update: (id, data) => api.put(`/equipment/${id}`, data),
  delete: (id) => api.delete(`/equipment/${id}`),
  getMyEquipment: () => api.get('/my-equipment'),
  getBlockedDates: (id) => api.get(`/equipment/${id}/blocked-dates`),
  setBlockedDates: (id, startDate, endDate, blocked) => api.put(`/equipment/${id}/blocked-dates`, { start_date: startDate, end_date: endDate, blocked }),
};

// Bookings API
export const placesAPI = {
  suggest: (q) => api.get('/places', { params: { q } }),
  nearest: (latitude, longitude) => api.get('/places', { params: { latitude, longitude } }),
}

export const bookingsAPI = {
  create: (data) => api.post('/bookings', data),
  getById: (id) => api.get(`/bookings/${id}`),
  getMyBookings: () => api.get('/my-bookings'),
  getOwnerBookings: () => api.get('/owner-bookings'),
  getEstimate: (equipmentId, startDate, endDate) => api.get(`/equipment/${equipmentId}/estimate`, { params: { start_date: startDate, end_date: endDate } }),
  getRentalFee: () => api.get('/rental-fee'),
  pay: (id) => api.post(`/bookings/${id}/payment`),
  confirmReturn: (id) => api.post(`/bookings/${id}/returned`),
  reportProblem: (id, data) => api.post(`/bookings/${id}/problem`, data),
  addPhotos: (id, form) => api.post(`/bookings/${id}/photos`, form, { headers: { 'Content-Type': 'multipart/form-data' } }),
  answerReport: (id, kind, note) => api.post(`/bookings/${id}/answer`, { kind, note }),
  extend: (id, returnDate) => api.post(`/bookings/${id}/extend`, { return_date: returnDate }),
  reportLate: (id, data) => api.post(`/bookings/${id}/late`, data),
  reportDamage: (id, data) => api.post(`/bookings/${id}/damage`, data),
  updateStatus: (id, status) => api.put(`/bookings/${id}/status`, { status }),
};

// Owner bank setup and payouts, on Stripe
export const payoutsAPI = {
  getStatus: () => api.get('/stripe/check-onboarding-status'),
  startSetup: () => api.post('/stripe/create-onboarding-link'),
  openDashboard: () => api.post('/stripe/dashboard-link'),
};

// Messages API
export const messagesAPI = {
  // partnerId is the renter when the owner writes; renters always reach the owner
  sendMessage: (equipmentId, message, partnerId) => api.post(`/equipment/${equipmentId}/messages`, { message, partner_id: partnerId }),
  getConversation: (equipmentId, partnerId, params) => api.get(`/equipment/${equipmentId}/messages`, { params: { partner_id: partnerId, ...params } }),
  getMyMessages: () => api.get('/messages'),
  getUnreadCount: () => api.get('/messages/unread-count'),
};

// Reviews API
export const reviewsAPI = {
  createReview: (bookingId, data) => api.post(`/bookings/${bookingId}/review`, data),
  getEquipmentReviews: (equipmentId) => api.get(`/equipment/${equipmentId}/reviews`),
  getUserReviews: (userId) => api.get(`/users/${userId}/reviews`),
  getMyReviews: () => api.get('/my-reviews'),
  reviewRenter: (bookingId, data) => api.post(`/bookings/${bookingId}/renter-review`, data),
  getRenterReviews: (bookingId) => api.get(`/bookings/${bookingId}/renter-reviews`),
  canReview: (bookingId) => api.get(`/bookings/${bookingId}/can-review`),
};

// Photos
export const uploadAPI = {
  images: (form) => api.post('/upload/images', form, { headers: { 'Content-Type': 'multipart/form-data' } }),
};

// Public profiles
export const usersAPI = {
  getProfile: (id) => api.get(`/users/${id}`),
};

// Saved listings
export const savedAPI = {
  getAll: () => api.get('/saved'),
  add: (equipmentId) => api.put(`/saved/${equipmentId}`),
  remove: (equipmentId) => api.delete(`/saved/${equipmentId}`),
};

// Reports about listings and people
export const agreementsAPI = {
  getDocuments: () => api.get('/agreements'),
  getForBooking: (bookingId) => api.get(`/bookings/${bookingId}/agreements`),
  acceptForBooking: (bookingId, kind, answer) => api.post(`/bookings/${bookingId}/agreements/${kind}`, answer),
  getGuestRelease: (token) => api.get(`/agreements/guest/${token}`),
  signAsGuest: (token, answer) => api.post(`/agreements/guest/${token}`, answer),
}

export const reportsAPI = {
  create: (data) => api.post('/reports', data),
};

// Admin tools
export const adminAPI = {
  getStats: () => api.get('/admin/dashboard/stats'),
  list: (path, params) => api.get(`/admin/${path}`, { params }),
  closeReport: (id) => api.post(`/admin/reports/${id}/close`),
  approve: (id) => api.post(`/admin/equipment/${id}/approve`),
  hide: (id, reason) => api.post(`/admin/equipment/${id}/reject`, { reason }),
  deleteListing: (id) => api.delete(`/admin/equipment/${id}`),
  ban: (id, reason) => api.post(`/admin/users/${id}/ban`, { reason }),
  unban: (id) => api.post(`/admin/users/${id}/unban`),
  deleteUser: (id) => api.delete(`/admin/users/${id}`),
  resolveProblem: (bookingId, amount) => api.post(`/admin/bookings/${bookingId}/problem`, { refund_amount: amount }),
  resolveLate: (bookingId, approve) => api.post(`/admin/bookings/${bookingId}/late`, { approve }),
  resolveDamage: (bookingId, approve) => api.post(`/admin/bookings/${bookingId}/damage`, { approve }),
};

// Identity Verification API
export const identityAPI = {
  createVerificationSession: () => api.post('/identity/create-verification-session'),
  getVerificationStatus: () => api.get('/identity/verification-status'),
};

export default api;

