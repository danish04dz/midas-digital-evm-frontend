import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { API_BASE, setAuth, getToken, getUser } from '../utils/api';

export default function Login() {
  const navigate = useNavigate();
  const [form, setForm]     = useState({ email: '', password: '' });
  const [error, setError]   = useState('');
  const [loading, setLoading] = useState(false);

  // If user is already logged in, redirect to dashboard automatically
  useEffect(() => {
    const token = getToken();
    const user  = getUser();
    if (token && user) {
      if (user.role === 'superadmin') {
        navigate('/admin', { replace: true });
      } else if (user.boothId) {
        navigate(`/control/${user.boothId}`, { replace: true });
      } else {
        navigate('/control/1', { replace: true });
      }
    }
  }, [navigate]);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError(''); setLoading(true);
    try {
      const res  = await fetch(`${API_BASE}/auth/login`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form)
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.message || 'Login failed');
      setAuth(data.token, data.user);
      // Redirect based on role
      if (data.user.role === 'superadmin') navigate('/admin');
      else if (data.user.boothId) navigate(`/control/${data.user.boothId}`);
      else navigate('/control/1');
    } catch (err) { setError(err.message); }
    finally { setLoading(false); }
  };

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md space-y-6 animate-fadeUp">
        {/* Header */}
        <div className="text-center">
          <div className="w-20 h-20 bg-gradient-to-br from-blue-600 to-indigo-700 rounded-3xl flex items-center justify-center mx-auto mb-5 text-4xl shadow-2xl shadow-blue-900/50 animate-float">
            🗳️
          </div>
          <h1 className="text-3xl font-black text-white tracking-tight">Midas Election Digital EVM</h1>
          <p className="text-slate-400 text-sm mt-1.5 font-medium">Midas Concept School, Sausar · 2026</p>
        </div>

        {/* Card */}
        <form onSubmit={handleSubmit} className="glass-card rounded-3xl p-8 space-y-5 shadow-2xl border border-slate-800">
          {error && (
            <div className="bg-red-950/80 border border-red-800 text-red-300 rounded-2xl px-4 py-3 text-sm animate-scaleIn">
              ⚠️ {error}
            </div>
          )}
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Email Address</label>
            <input
              type="email" required value={form.email}
              onChange={e => setForm({ ...form, email: e.target.value })}
              placeholder="admin@school.edu"
              className="w-full bg-slate-950/80 border border-slate-700/80 rounded-xl px-4 py-3.5 text-white placeholder-slate-600 focus:outline-none focus:border-blue-500 transition text-sm shadow-inner"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Password</label>
            <input
              type="password" required value={form.password}
              onChange={e => setForm({ ...form, password: e.target.value })}
              placeholder="••••••••"
              className="w-full bg-slate-950/80 border border-slate-700/80 rounded-xl px-4 py-3.5 text-white placeholder-slate-600 focus:outline-none focus:border-blue-500 transition text-sm shadow-inner"
            />
          </div>
          <button
            type="submit" disabled={loading}
            className="w-full py-4 bg-blue-600 hover:bg-blue-500 active:scale-98 disabled:opacity-50 text-white font-black text-base rounded-2xl transition-all shadow-xl shadow-blue-600/30 hover-lift"
          >
            {loading ? 'Authenticating...' : 'LOGIN TO EVM SYSTEM →'}
          </button>
        </form>

        {/* Quick Access */}
        <div className="text-center space-y-2.5">
          <p className="text-xs text-slate-500 uppercase tracking-wider font-semibold">Quick Screen Access</p>
          <div className="flex gap-2 justify-center flex-wrap">
            {[1,2,3,4].map(i => (
              <a key={i} href={`/ballot/${i}`}
                className="text-xs text-slate-400 hover:text-white border border-slate-800 hover:border-slate-600 bg-slate-900/60 px-3.5 py-2 rounded-xl transition hover-lift">
                Ballot Unit {i}
              </a>
            ))}
            <a href="/result" className="text-xs text-slate-400 hover:text-white border border-slate-800 hover:border-slate-600 bg-slate-900/60 px-3.5 py-2 rounded-xl transition hover-lift">
              Live Results
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
