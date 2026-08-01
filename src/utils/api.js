export const API_BASE = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';

// Cookie helper utilities
const setCookie = (name, value, days = 7) => {
  const expires = new Date(Date.now() + days * 86400000).toUTCString();
  document.cookie = `${name}=${encodeURIComponent(value)}; expires=${expires}; path=/; SameSite=Lax`;
};

const getCookie = (name) => {
  const matches = document.cookie.match(new RegExp(`(?:^|; )${name.replace(/([\.$?*|{}\(\)\[\]\\\/\+^])/g, '\\$1')}=([^;]*)`));
  return matches ? decodeURIComponent(matches[1]) : null;
};

const deleteCookie = (name) => {
  document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 UTC; path=/;`;
};

export const getToken = () => {
  return getCookie('evm_token') || localStorage.getItem('evm_token');
};

export const getUser = () => {
  try {
    const raw = getCookie('evm_user') || localStorage.getItem('evm_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

export const setAuth = (token, user) => {
  setCookie('evm_token', token, 7);
  setCookie('evm_user', JSON.stringify(user), 7);
  localStorage.setItem('evm_token', token);
  localStorage.setItem('evm_user', JSON.stringify(user));
};

export const clearAuth = () => {
  deleteCookie('evm_token');
  deleteCookie('evm_user');
  localStorage.removeItem('evm_token');
  localStorage.removeItem('evm_user');
};

export const verifySession = async () => {
  const token = getToken();
  if (!token) return null;
  try {
    const user = await apiFetch('/auth/me');
    if (user) {
      setAuth(token, user);
      return user;
    }
  } catch {
    clearAuth();
    return null;
  }
};

export const apiFetch = async (path, opts = {}) => {
  const token = getToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...opts,
    headers: {
      'Authorization': `Bearer ${token}`,
      ...(opts.headers || {})
    }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) {
      clearAuth();
    }
    throw new Error(data.message || `HTTP ${res.status}`);
  }
  return data;
};

export const apiForm = async (path, method = 'POST', formData) => {
  const token = getToken();
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: { 'Authorization': `Bearer ${token}` },
    body: formData
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 401) clearAuth();
    throw new Error(data.message || `HTTP ${res.status}`);
  }
  return data;
};
