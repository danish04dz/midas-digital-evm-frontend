import React, { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch, apiForm, clearAuth, getUser, API_BASE } from '../utils/api';
import { socket } from '../utils/socket';

const HOUSES    = ['Gryffindor', 'Hufflepuff', 'Ravenclaw', 'Slytherin'];
const POSITIONS = ['Boys Captain', 'Girls Captain', 'Vice Captain'];
const HOUSE_CFG = {
  Gryffindor: { emoji:'🦁', color:'red',     cls:'bg-red-950 text-red-300 border-red-800' },
  Hufflepuff: { emoji:'🦡', color:'amber',   cls:'bg-amber-950 text-amber-300 border-amber-800' },
  Ravenclaw:  { emoji:'🦅', color:'blue',    cls:'bg-blue-950 text-blue-300 border-blue-800' },
  Slytherin:  { emoji:'🐍', color:'emerald', cls:'bg-emerald-950 text-emerald-300 border-emerald-800' },
};
const BOOTH_STATUS_CLR = { idle:'text-slate-500', ready:'text-emerald-400', active:'text-blue-400', completed:'text-amber-400' };

export default function AdminDashboard() {
  const navigate = useNavigate();
  const user     = getUser();
  const [tab, setTab]     = useState('overview');
  const [election, setElection]     = useState(null);
  const [stats, setStats]           = useState(null);
  const [candidates, setCandidates] = useState([]);
  const [voters, setVoters]         = useState([]);
  const [officers, setOfficers]     = useState([]);
  const [booths, setBooths]         = useState([]);
  const [loading, setLoading]       = useState({});
  const [msg, setMsg]               = useState({ type:'', text:'' });
  const [showPrint, setShowPrint]   = useState(false);

  // Forms
  const [candForm, setCandForm]   = useState({ name:'', house:'Gryffindor', position:'Boys Captain' });
  const [candFile, setCandFile]   = useState(null);
  const [voterForm, setVoterForm] = useState({ name:'', className:'', house:'Gryffindor' });
  const [officerForm, setOfficerForm] = useState({ name:'', email:'', password:'', boothId:1 });
  const [excelFile, setExcelFile] = useState(null);
  const [filterHouse, setFilterHouse] = useState('All');

  const setLoad = (key, val) => setLoading(p => ({ ...p, [key]: val }));
  const showMsg = (type, text) => { setMsg({ type, text }); setTimeout(() => setMsg({ type:'', text:'' }), 4000); };

  const fetchAll = async () => {
    try {
      const [e, s, cands, vs, offs, bs] = await Promise.all([
        apiFetch('/admin/election'),
        apiFetch('/admin/stats'),
        apiFetch('/admin/candidates'),
        apiFetch('/admin/voters'),
        apiFetch('/admin/officers'),
        apiFetch('/admin/booths')
      ]);
      setElection(e); setStats(s); setCandidates(cands);
      setVoters(vs); setOfficers(offs); setBooths(bs);
    } catch (err) { console.error(err); }
  };

  const [health, setHealth] = useState({
    server: false,
    socket: false,
    mongo: false,
    totalVotesDB: 0,
    dbName: 'evm_digital_voting_db',
    lastPing: null
  });

  useEffect(() => {
    fetchAll();
    socket.emit('join_admin');
    socket.on('stats_updated', fetchAll);
    socket.on('election_state', (s) => setElection(prev => ({ ...prev, ...s })));
    socket.on('candidates_updated', () => apiFetch('/admin/candidates').then(setCandidates).catch(()=>{}));
    socket.on('voters_updated', () => apiFetch('/admin/voters').then(setVoters).catch(()=>{}));

    const checkHealth = async () => {
      try {
        const res = await fetch(`${API_BASE}/health`);
        const data = await res.json();
        setHealth({
          server: data.status === 'ok',
          socket: socket.connected,
          mongo: !!data.mongo,
          totalVotesDB: data.totalVotesDB || 0,
          dbName: data.dbName || 'evm_digital_voting_db',
          lastPing: new Date()
        });
      } catch {
        setHealth(prev => ({ ...prev, server: false, socket: socket.connected, mongo: false }));
      }
    };

    checkHealth();
    const interval = setInterval(checkHealth, 4000);

    return () => {
      clearInterval(interval);
      socket.off('stats_updated'); socket.off('election_state');
      socket.off('candidates_updated'); socket.off('voters_updated');
    };
  }, []);

  // ── ELECTION ACTIONS ─────────────────────────────────────────────
  const startElection = async () => {
    if (!window.confirm('Start the election? All booths will go live.')) return;
    setLoad('elStart', true);
    try { const e = await apiFetch('/admin/election/start', { method:'POST' }); setElection(e); showMsg('success', '✅ Election started!'); }
    catch (err) { showMsg('error', err.message); }
    setLoad('elStart', false);
  };

  const stopElection = async () => {
    if (!window.confirm('Stop the election? This will lock all booths.')) return;
    setLoad('elStop', true);
    try { const e = await apiFetch('/admin/election/stop', { method:'POST' }); setElection(e); showMsg('success', 'Election stopped'); }
    catch (err) { showMsg('error', err.message); }
    setLoad('elStop', false);
  };

  const resetElection = async () => {
    if (!window.confirm('⚠️ RESET ALL VOTES? This cannot be undone!')) return;
    setLoad('elReset', true);
    try { await apiFetch('/admin/election/reset', { method:'POST' }); fetchAll(); showMsg('success', 'Election reset'); }
    catch (err) { showMsg('error', err.message); }
    setLoad('elReset', false);
  };

  const togglePublish = async () => {
    setLoad('publish', true);
    try { const d = await apiFetch('/admin/election/publish', { method:'POST' }); setElection(prev => ({ ...prev, resultsPublished: d.resultsPublished })); showMsg('success', d.resultsPublished ? '📣 Results published!' : '🔒 Results unpublished'); }
    catch (err) { showMsg('error', err.message); }
    setLoad('publish', false);
  };

  // ── CANDIDATES ───────────────────────────────────────────────────
  const addCandidate = async (e) => {
    e.preventDefault();
    setLoad('cand', true);
    try {
      const fd = new FormData();
      fd.append('name', candForm.name); fd.append('house', candForm.house); fd.append('position', candForm.position);
      if (candFile) fd.append('symbolImage', candFile);
      await apiForm('/admin/candidates', 'POST', fd);
      setCandForm({ name:'', house:'Gryffindor', position:'Boys Captain' }); setCandFile(null);
      showMsg('success', '✅ Candidate registered!');
      apiFetch('/admin/candidates').then(setCandidates);
    } catch (err) { showMsg('error', err.message); }
    setLoad('cand', false);
  };

  const deleteCandidate = async (id) => {
    if (!window.confirm('Delete this candidate?')) return;
    try { await apiFetch(`/admin/candidates/${id}`, { method:'DELETE' }); apiFetch('/admin/candidates').then(setCandidates); }
    catch (err) { showMsg('error', err.message); }
  };

  // ── VOTERS ──────────────────────────────────────────────────────
  const addVoter = async (e) => {
    e.preventDefault(); setLoad('voter', true);
    try {
      await apiFetch('/admin/voters', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(voterForm) });
      setVoterForm({ name:'', className:'', house:'Gryffindor' }); showMsg('success', '✅ Voter registered!');
      apiFetch('/admin/voters').then(setVoters);
    } catch (err) { showMsg('error', err.message); }
    setLoad('voter', false);
  };

  const bulkUpload = async (e) => {
    e.preventDefault(); if (!excelFile) { showMsg('error','Select an Excel file first'); return; }
    setLoad('bulk', true);
    try {
      const fd = new FormData(); fd.append('voterFile', excelFile);
      const d = await apiForm('/admin/voters/bulk-upload', 'POST', fd);
      setExcelFile(null); showMsg('success', d.message);
      apiFetch('/admin/voters').then(setVoters);
    } catch (err) { showMsg('error', err.message); }
    setLoad('bulk', false);
  };

  const deleteAllVoters = async () => {
    if (!window.confirm('Delete ALL voters? Cannot undo!')) return;
    try { await apiFetch('/admin/voters/all', { method:'DELETE' }); apiFetch('/admin/voters').then(setVoters); showMsg('success','All voters deleted'); }
    catch (err) { showMsg('error', err.message); }
  };

  // ── OFFICERS ────────────────────────────────────────────────────
  const addOfficer = async (e) => {
    e.preventDefault(); setLoad('officer', true);
    try {
      await apiFetch('/admin/officers', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify(officerForm) });
      setOfficerForm({ name:'', email:'', password:'', boothId:1 }); showMsg('success','✅ Officer created!');
      apiFetch('/admin/officers').then(setOfficers);
    } catch (err) { showMsg('error', err.message); }
    setLoad('officer', false);
  };

  const deleteOfficer = async (id) => {
    if (!window.confirm('Delete this officer?')) return;
    try { await apiFetch(`/admin/officers/${id}`, { method:'DELETE' }); apiFetch('/admin/officers').then(setOfficers); }
    catch (err) { showMsg('error', err.message); }
  };

  const assignOfficer = async (boothNumber, officerId) => {
    try {
      await apiFetch(`/admin/booths/${boothNumber}/assign`, { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ officerId }) });
      apiFetch('/admin/booths').then(setBooths);
    } catch (err) { showMsg('error', err.message); }
  };

  const handleLogout = () => { clearAuth(); navigate('/login'); };
  const handlePrint  = () => window.print();

  const displayedVoters = filterHouse === 'All' ? voters : voters.filter(v => v.house === filterHouse);
  const elStatus = election?.status || 'setup';

  const STATUS_CONFIG = {
    setup:     { label:'SETUP', cls:'text-slate-400 bg-slate-900 border-slate-700' },
    active:    { label:'LIVE', cls:'text-emerald-300 bg-emerald-950 border-emerald-700 pulse-ring' },
    completed: { label:'ENDED', cls:'text-amber-300 bg-amber-950 border-amber-700' }
  };
  const stCfg = STATUS_CONFIG[elStatus] || STATUS_CONFIG.setup;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      {/* Print Styles */}
      <style>{`
        @media print {
          body * { visibility: hidden !important; }
          #voter-print-area, #voter-print-area * { visibility: visible !important; }
          .no-print { display: none !important; visibility: hidden !important; height: 0 !important; margin: 0 !important; padding: 0 !important; }
          #voter-print-area { position: absolute; left:0; top:0; width:100%; background:white !important; padding:0 !important; margin:0 !important; }
          @page { size: A4 portrait; margin: 4mm 5mm; }
          .print-page-break { page-break-after: always; break-after: page; height: 275mm; overflow: hidden; box-sizing: border-box; }
        }
      `}</style>

      {/* Navbar */}
      <header className="bg-slate-900/95 border-b border-slate-800 px-4 sm:px-6 py-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sticky top-0 z-50 backdrop-blur">
        <div className="flex items-center gap-3">
          <span className="text-2xl animate-float">🗳️</span>
          <div>
            <h1 className="font-black text-white text-base uppercase tracking-wide">Super Admin</h1>
            <p className="text-xs text-slate-400 truncate max-w-[200px] sm:max-w-none">Midas Election Digital EVM · {user?.email}</p>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto justify-between sm:justify-end text-xs">
          <div className="flex items-center gap-2">
            <span className={`px-2.5 py-1 rounded-full text-xs font-black border ${stCfg.cls}`}>{stCfg.label}</span>
            <span className="text-xs text-slate-400 font-semibold">{stats?.totalVoted || 0} / {stats?.totalVoters || 0} voted</span>
          </div>
          <div className="flex items-center gap-2">
            <a href="/result" target="_blank" className="text-xs text-slate-300 hover:text-white bg-slate-800 border border-slate-700 px-3 py-1.5 rounded-lg transition font-medium">Results ↗</a>
            <button onClick={handleLogout} className="text-xs text-red-400 hover:text-red-300 bg-red-950/40 border border-red-900/60 px-3 py-1.5 rounded-lg transition font-medium">Logout</button>
          </div>
        </div>
      </header>

      {/* Tabs — Mobile Touch Scrollable */}
      <div className="bg-slate-900/50 border-b border-slate-800 px-4 sm:px-6">
        <div className="flex gap-2 overflow-x-auto scroll-x-touch py-1">
          {[
            {id:'overview',    label:'📊 Overview'},
            {id:'election',    label:'⚡ Election'},
            {id:'candidates',  label:'🏆 Candidates'},
            {id:'voters',      label:'👥 Voters'},
            {id:'booths',      label:'🏢 Booths & Officers'},
          ].map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className={`px-4 py-2.5 text-xs sm:text-sm font-semibold border-b-2 transition whitespace-nowrap shrink-0 ${tab===t.id ? 'text-blue-400 border-blue-500' : 'text-slate-400 border-transparent hover:text-white'}`}>
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Message Banner */}
      {msg.text && (
        <div className={`fixed top-16 right-4 z-50 px-5 py-3 rounded-xl text-sm font-semibold border shadow-xl animate-fadeUp ${
          msg.type==='success' ? 'bg-emerald-950 border-emerald-700 text-emerald-300' : 'bg-red-950 border-red-800 text-red-300'
        }`}>
          {msg.text}
        </div>
      )}

      <main className="max-w-7xl mx-auto px-4 py-6">

        {/* ══ OVERVIEW ══════════════════════════════════════════════════ */}
        {tab === 'overview' && (
          <div className="space-y-6 animate-fadeUp">
            {/* Live System Monitor & Health Signals */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 shadow-2xl space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div className="flex items-center gap-2.5">
                  <span className="w-3 h-3 rounded-full bg-emerald-400 animate-ping" />
                  <h2 className="font-black text-white text-base uppercase tracking-wide">📡 Live System Health & Signal Monitor</h2>
                </div>
                <span className="text-xs text-slate-400 font-mono bg-slate-950 px-3 py-1 rounded-lg border border-slate-800">
                  Ping: {health.lastPing ? health.lastPing.toLocaleTimeString() : 'Pinging...'}
                </span>
              </div>

              <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
                {/* Signal 1: Server */}
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 flex items-center gap-3">
                  <div className={`w-3.5 h-3.5 rounded-full shrink-0 ${health.server ? 'bg-emerald-400 shadow-[0_0_10px_#34d399] animate-pulse' : 'bg-red-500'}`} />
                  <div className="min-w-0">
                    <p className="text-[10px] text-slate-400 font-bold uppercase">Node.js Server</p>
                    <p className="text-xs font-bold text-white truncate">{health.server ? 'HTTP 200 OK (Port 5000)' : 'Offline / Error'}</p>
                  </div>
                </div>

                {/* Signal 2: WebSocket */}
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 flex items-center gap-3">
                  <div className={`w-3.5 h-3.5 rounded-full shrink-0 ${health.socket ? 'bg-blue-400 shadow-[0_0_10px_#60a5fa] animate-pulse' : 'bg-red-500'}`} />
                  <div className="min-w-0">
                    <p className="text-[10px] text-slate-400 font-bold uppercase">WebSocket Room</p>
                    <p className="text-xs font-bold text-white truncate">{health.socket ? 'Socket.IO Active' : 'Disconnected'}</p>
                  </div>
                </div>

                {/* Signal 3: MongoDB */}
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 flex items-center gap-3">
                  <div className={`w-3.5 h-3.5 rounded-full shrink-0 ${health.mongo ? 'bg-emerald-400 shadow-[0_0_10px_#34d399] animate-pulse' : 'bg-red-500'}`} />
                  <div className="min-w-0">
                    <p className="text-[10px] text-slate-400 font-bold uppercase">MongoDB Database</p>
                    <p className="text-xs font-bold text-white truncate">{health.mongo ? 'evm_digital_voting_db' : 'DB Disconnected'}</p>
                  </div>
                </div>

                {/* Signal 4: DB Votes Saved */}
                <div className="bg-slate-950 border border-slate-800 rounded-xl p-3.5 flex items-center gap-3">
                  <div className="w-3.5 h-3.5 rounded-full bg-amber-400 shadow-[0_0_10px_#fbbf24] animate-pulse shrink-0" />
                  <div className="min-w-0">
                    <p className="text-[10px] text-slate-400 font-bold uppercase">Votes Saved in DB</p>
                    <p className="text-xs font-black text-amber-300 font-mono truncate">{health.totalVotesDB} DB Records</p>
                  </div>
                </div>
              </div>
            </div>
            {/* Stats Row */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {[
                { label:'Total Voters', val: stats?.totalVoters || 0, color:'text-blue-400' },
                { label:'Votes Cast',   val: stats?.totalVoted || 0, color:'text-emerald-400' },
                { label:'Turnout',      val: `${stats?.totalVoters ? ((stats.totalVoted/stats.totalVoters)*100).toFixed(1) : 0}%`, color:'text-amber-400' },
                { label:'Candidates',   val: candidates.length, color:'text-purple-400' },
              ].map(s => (
                <div key={s.label} className="bg-slate-900 border border-slate-800 rounded-2xl p-5 text-center">
                  <p className={`text-3xl font-black ${s.color}`}>{s.val}</p>
                  <p className="text-xs text-slate-500 mt-1">{s.label}</p>
                </div>
              ))}
            </div>

            {/* House Turnout */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
              <h2 className="font-bold text-white mb-4">House-wise Turnout</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {HOUSES.map(h => {
                  const hs = stats?.houseStats?.[h] || { total:0, voted:0, pct:0 };
                  const cfg = HOUSE_CFG[h];
                  return (
                    <div key={h} className="space-y-2">
                      <div className="flex justify-between items-center">
                        <span className={`text-sm font-bold px-2.5 py-0.5 rounded-full border ${cfg.cls}`}>{cfg.emoji} {h}</span>
                        <span className="text-slate-400 text-sm">{hs.voted}/{hs.total} · {hs.pct}%</span>
                      </div>
                      <div className="w-full bg-slate-800 rounded-full h-2">
                        <div className="h-2 rounded-full transition-all duration-500 bg-blue-500" style={{ width:`${hs.pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Booth Status */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6">
              <h2 className="font-bold text-white mb-4">Booth Status</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                {(booths.length ? booths : [1,2,3,4].map(i => ({ boothNumber:i, status:'idle', assignedOfficer:null }))).map(b => (
                  <div key={b.boothNumber} className="bg-slate-950 border border-slate-800 rounded-xl p-4 text-center">
                    <p className="text-2xl font-black text-white">Booth {b.boothNumber}</p>
                    <p className={`text-xs font-bold mt-1 uppercase ${BOOTH_STATUS_CLR[b.status] || 'text-slate-500'}`}>{b.status}</p>
                    <p className="text-xs text-slate-500 mt-1 truncate">{b.assignedOfficer?.name || 'No officer'}</p>
                    <div className="flex gap-1 justify-center mt-2">
                      <a href={`/control/${b.boothNumber}`} target="_blank"
                        className="text-[10px] px-2 py-0.5 bg-slate-800 hover:bg-slate-700 rounded text-slate-400 transition">CU</a>
                      <a href={`/ballot/${b.boothNumber}`} target="_blank"
                        className="text-[10px] px-2 py-0.5 bg-slate-800 hover:bg-slate-700 rounded text-slate-400 transition">BU</a>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Live Admin Results & Candidate Standings */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-bold text-white text-lg flex items-center gap-2">
                    <span>👑</span> Live Candidate Vote Standings (Super Admin Only)
                  </h2>
                  <p className="text-xs text-slate-400">Updates automatically in real time as votes are cast across all booths.</p>
                </div>
                <button
                  onClick={togglePublish}
                  disabled={loading.publish}
                  className={`px-4 py-2 text-xs font-bold rounded-xl transition ${
                    election?.resultsPublished
                      ? 'bg-amber-900 hover:bg-amber-800 text-amber-200 border border-amber-700'
                      : 'bg-emerald-700 hover:bg-emerald-600 text-white'
                  }`}
                >
                  {election?.resultsPublished ? '🔒 Unpublish Public Results' : '📣 Publish Results to Public'}
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {HOUSES.map(house => {
                  const houseCands = (candidates || []).filter(c => c.house === house);
                  const cfg = HOUSE_CFG[house];

                  return (
                    <div key={house} className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-3">
                      <div className="flex items-center justify-between border-b border-slate-800 pb-2">
                        <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${cfg.cls}`}>
                          {cfg.emoji} {house} House
                        </span>
                        <span className="text-[11px] text-slate-500">{houseCands.length} candidates</span>
                      </div>

                      {POSITIONS.map(pos => {
                        const posCands = houseCands.filter(c => c.position === pos).sort((a,b) => b.voteCount - a.voteCount);

                        return (
                          <div key={pos} className="space-y-1">
                            <p className="text-[11px] font-bold text-slate-400 uppercase">{pos}</p>
                            {posCands.length === 0 ? (
                              <p className="text-[11px] text-slate-600 italic">No candidates registered</p>
                            ) : (
                              <div className="space-y-1">
                                {posCands.map((c, rank) => (
                                  <div key={c._id} className="flex items-center justify-between bg-slate-900 px-3 py-1.5 rounded-lg text-xs">
                                    <div className="flex items-center gap-2">
                                      <span className={`w-4 h-4 rounded flex items-center justify-center font-bold text-[10px] ${rank === 0 ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-400'}`}>
                                        #{rank + 1}
                                      </span>
                                      <span className="font-semibold text-white">{c.name}</span>
                                    </div>
                                    <span className="font-black text-emerald-400 font-mono">{c.voteCount} votes</span>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* ══ ELECTION ══════════════════════════════════════════════════ */}
        {tab === 'election' && (
          <div className="max-w-2xl mx-auto space-y-5 animate-fadeUp">
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-4">
              <h2 className="font-bold text-white text-lg">Election Control</h2>
              <div className="flex items-center gap-3">
                <span className={`px-4 py-1.5 rounded-full text-sm font-black border ${stCfg.cls}`}>STATUS: {stCfg.label}</span>
                {election?.startedAt && <span className="text-xs text-slate-500">Started: {new Date(election.startedAt).toLocaleTimeString()}</span>}
              </div>
              <div className="grid grid-cols-2 gap-3">
                <button onClick={startElection} disabled={elStatus==='active'||loading.elStart}
                  className="py-3 bg-emerald-700 hover:bg-emerald-600 disabled:opacity-40 text-white font-bold rounded-xl transition text-sm">
                  {loading.elStart ? '...' : '▶ Start Election'}
                </button>
                <button onClick={stopElection} disabled={elStatus!=='active'||loading.elStop}
                  className="py-3 bg-red-800 hover:bg-red-700 disabled:opacity-40 text-white font-bold rounded-xl transition text-sm">
                  {loading.elStop ? '...' : '⏹ Stop Election'}
                </button>
                <button onClick={togglePublish} disabled={elStatus!=='completed'||loading.publish}
                  className={`py-3 font-bold rounded-xl transition text-sm disabled:opacity-40 ${election?.resultsPublished ? 'bg-amber-800 hover:bg-amber-700 text-white' : 'bg-blue-700 hover:bg-blue-600 text-white'}`}>
                  {loading.publish ? '...' : election?.resultsPublished ? '🔒 Unpublish' : '📣 Publish Results'}
                </button>
                <button onClick={resetElection} disabled={loading.elReset}
                  className="py-3 bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-slate-300 font-bold rounded-xl transition text-sm border border-slate-700">
                  {loading.elReset ? '...' : '🔄 Reset All Votes'}
                </button>
              </div>
            </div>

            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-6 space-y-3">
              <h3 className="font-bold text-white">Booth Links</h3>
              <div className="space-y-2">
                {[1,2,3,4].map(i => (
                  <div key={i} className="flex items-center gap-3 bg-slate-950 rounded-xl px-4 py-3">
                    <span className="font-bold text-white text-sm w-16">Booth {i}</span>
                    <a href={`/control/${i}`} target="_blank" className="text-xs text-blue-400 hover:text-blue-300 border border-blue-900 px-2 py-1 rounded-lg">Control Unit /control/{i}</a>
                    <a href={`/ballot/${i}`} target="_blank" className="text-xs text-emerald-400 hover:text-emerald-300 border border-emerald-900 px-2 py-1 rounded-lg">Ballot Unit /ballot/{i}</a>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ══ CANDIDATES ════════════════════════════════════════════════ */}
        {tab === 'candidates' && (
          <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 animate-fadeUp">
            {/* Add Form */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4 h-fit">
              <h2 className="font-bold text-white">Register Candidate</h2>
              <form onSubmit={addCandidate} className="space-y-3">
                <input required value={candForm.name} onChange={e => setCandForm({...candForm, name:e.target.value})}
                  placeholder="Full Name"
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-white text-sm placeholder-slate-600 focus:outline-none focus:border-amber-500 transition" />
                <select value={candForm.house} onChange={e => setCandForm({...candForm, house:e.target.value})}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-white text-sm focus:outline-none focus:border-amber-500 transition">
                  {HOUSES.map(h => <option key={h}>{h}</option>)}
                </select>
                <select value={candForm.position} onChange={e => setCandForm({...candForm, position:e.target.value})}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-white text-sm focus:outline-none focus:border-amber-500 transition">
                  {POSITIONS.map(p => <option key={p}>{p}</option>)}
                </select>
                <div>
                  <label className="text-xs text-slate-400 block mb-1">Symbol Image (optional)</label>
                  <input type="file" accept="image/*" onChange={e => setCandFile(e.target.files[0])}
                    className="w-full text-xs text-slate-400 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:bg-slate-800 file:text-white hover:file:bg-slate-700 cursor-pointer" />
                </div>
                <button type="submit" disabled={loading.cand}
                  className="w-full py-2.5 bg-amber-600 hover:bg-amber-500 disabled:opacity-50 text-white font-bold rounded-xl text-sm transition">
                  {loading.cand ? 'Adding...' : '+ Add Candidate'}
                </button>
              </form>
              <div className="text-xs text-slate-500 border-t border-slate-800 pt-3 space-y-1">
                <p>Max 4 candidates per position per house</p>
                <p>Total registered: {candidates.length}</p>
              </div>
            </div>

            {/* Candidates by House */}
            <div className="lg:col-span-3 space-y-5">
              {HOUSES.map(house => {
                const houseCands = candidates.filter(c => c.house === house);
                const cfg = HOUSE_CFG[house];
                return (
                  <div key={house} className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
                    <div className="px-5 py-3 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
                      <h3 className={`font-black text-sm px-2.5 py-1 rounded-full border ${cfg.cls}`}>{cfg.emoji} {house}</h3>
                      <span className="text-xs text-slate-500">{houseCands.length}/12 candidates</span>
                    </div>
                    {POSITIONS.map(pos => {
                      const posCands = houseCands.filter(c => c.position === pos);
                      return (
                        <div key={pos} className="border-b border-slate-800 last:border-0">
                          <div className="px-5 py-2 bg-slate-900/50">
                            <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">{pos} ({posCands.length}/4)</p>
                          </div>
                          {posCands.length === 0 && (
                            <p className="px-5 py-3 text-xs text-slate-600 italic">No candidates yet</p>
                          )}
                          <div className="divide-y divide-slate-800/50">
                            {posCands.map(c => (
                              <div key={c._id} className="px-5 py-3 flex items-center gap-3">
                                <div className="w-10 h-10 rounded-lg bg-slate-950 border border-slate-700 overflow-hidden flex items-center justify-center shrink-0">
                                  <img src={c.symbolUrl} alt={c.name} className="w-full h-full object-contain" />
                                </div>
                                <div className="flex-1 min-w-0">
                                  <p className="font-bold text-white text-sm truncate">{c.name}</p>
                                  <p className="text-xs text-slate-500">{c.voteCount} votes</p>
                                </div>
                                <button onClick={() => deleteCandidate(c._id)}
                                  className="p-1.5 text-slate-600 hover:text-red-400 hover:bg-red-950/40 rounded-lg transition text-sm">🗑</button>
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* ══ VOTERS ════════════════════════════════════════════════════ */}
        {tab === 'voters' && (
          <div className="space-y-5 animate-fadeUp">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {/* Add Single */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
                <h2 className="font-bold text-white text-sm">Add Single Voter</h2>
                <form onSubmit={addVoter} className="space-y-2.5">
                  <input required value={voterForm.name} onChange={e => setVoterForm({...voterForm, name:e.target.value})}
                    placeholder="Full Name" className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-white text-sm placeholder-slate-600 focus:outline-none focus:border-emerald-500 transition" />
                  <input required value={voterForm.className} onChange={e => setVoterForm({...voterForm, className:e.target.value})}
                    placeholder="Class (e.g. 10-A)" className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-white text-sm placeholder-slate-600 focus:outline-none focus:border-emerald-500 transition" />
                  <select value={voterForm.house} onChange={e => setVoterForm({...voterForm, house:e.target.value})}
                    className="w-full bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-white text-sm focus:outline-none focus:border-emerald-500 transition">
                    {HOUSES.map(h => <option key={h}>{h}</option>)}
                  </select>
                  <button type="submit" disabled={loading.voter}
                    className="w-full py-2.5 bg-emerald-700 hover:bg-emerald-600 disabled:opacity-50 text-white font-bold rounded-xl text-sm transition">
                    {loading.voter ? 'Adding...' : '+ Add Voter'}
                  </button>
                </form>
              </div>

              {/* Bulk Upload */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
                <h2 className="font-bold text-white text-sm">Bulk Upload (Excel)</h2>
                <p className="text-xs text-slate-500">Columns needed: <span className="text-slate-400">Name, Class, House</span></p>
                <p className="text-xs text-slate-600">Houses must match exactly: Gryffindor, Hufflepuff, Ravenclaw, Slytherin</p>
                <form onSubmit={bulkUpload} className="space-y-2.5">
                  <input type="file" accept=".xlsx,.xls,.csv" onChange={e => setExcelFile(e.target.files[0])}
                    className="w-full text-xs text-slate-400 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:bg-slate-800 file:text-white hover:file:bg-slate-700 cursor-pointer" />
                  <button type="submit" disabled={loading.bulk || !excelFile}
                    className="w-full py-2.5 bg-blue-700 hover:bg-blue-600 disabled:opacity-40 text-white font-bold rounded-xl text-sm transition">
                    {loading.bulk ? 'Uploading...' : '📤 Upload Excel'}
                  </button>
                </form>
              </div>

              {/* Actions */}
              <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-3">
                <h2 className="font-bold text-white text-sm">Actions</h2>
                <div className="space-y-2">
                  <button onClick={() => setShowPrint(!showPrint)}
                    className="w-full py-2.5 bg-blue-700 hover:bg-blue-600 text-white font-bold rounded-xl text-sm transition border border-blue-600 shadow">
                    🖨️ Print Voter ID Cards (12 Cards / 3x4 A4 Grid)
                  </button>
                  {showPrint && (
                    <button onClick={handlePrint}
                      className="w-full py-2 bg-blue-700 hover:bg-blue-600 text-white font-bold rounded-xl text-sm transition">
                      🖨️ Print Now
                    </button>
                  )}
                  <button onClick={deleteAllVoters}
                    className="w-full py-2.5 bg-red-950 hover:bg-red-900 text-red-300 font-semibold rounded-xl text-sm transition border border-red-800">
                    🗑️ Delete All Voters
                  </button>
                </div>
                <div className="pt-2 border-t border-slate-800 space-y-1 text-xs text-slate-500">
                  {HOUSES.map(h => {
                    const cnt = voters.filter(v => v.house===h).length;
                    const cfg = HOUSE_CFG[h];
                    return <p key={h}>{cfg.emoji} {h}: <span className="text-slate-300 font-semibold">{cnt}</span></p>;
                  })}
                </div>
              </div>
            </div>

            {/* Print Area — 12 Cards per A4 Sheet (3 columns x 4 rows with Centered Extra-Large QR Code) */}
            {showPrint && (
              <div className="space-y-4">
                <div className="no-print bg-slate-100 p-3 rounded-xl border border-slate-300 flex items-center justify-between text-xs text-slate-700">
                  <span>📄 Layout Preview: <strong className="text-slate-900">12 Voter ID Cards per A4 Sheet (3x4 Grid)</strong> ({Math.ceil(voters.length / 12)} page(s) total)</span>
                  <button onClick={handlePrint} className="px-4 py-1.5 bg-blue-600 hover:bg-blue-500 text-white font-bold rounded-lg transition shadow">
                    🖨️ Print Now (A4 3x4)
                  </button>
                </div>

                <div id="voter-print-area" className="bg-white text-gray-900 p-3 rounded-2xl space-y-6">

                {Array.from({ length: Math.ceil(voters.length / 12) }).map((_, pageIdx) => {
                  const pageVoters = voters.slice(pageIdx * 12, (pageIdx + 1) * 12);
                  return (
                    <div key={pageIdx} className="print-page-break bg-white p-2 border-b-2 border-dashed border-gray-300 last:border-0" style={{ minHeight: '278mm' }}>
                      {/* Page Header */}
                      <div className="border-b-2 border-slate-900 pb-1 mb-2 flex items-center justify-between">
                        <div>
                          <h2 className="text-xs font-black uppercase text-slate-900 tracking-wide">MIDAS CONCEPT SCHOOL, SAUSAR</h2>
                          <p className="text-[8px] text-blue-900 font-bold uppercase tracking-wider">OFFICIAL VOTER CARDS DIRECTORY 2026</p>
                        </div>
                        <div className="text-right text-[7.5px] text-gray-500 font-bold">
                          <span>Page {pageIdx + 1} of {Math.ceil(voters.length / 12)}</span>
                          <span className="block text-slate-900 font-mono text-[8.5px]">Total: {voters.length} Voters</span>
                        </div>
                      </div>

                      {/* 12 Cards Grid (3 Columns x 4 Rows) */}
                      <div className="grid grid-cols-3 gap-2.5">
                        {pageVoters.map(v => {
                          const cfg = HOUSE_CFG[v.house] || HOUSE_CFG.Gryffindor;
                          const bgColors = { Gryffindor: '#991b1b', Hufflepuff: '#b45309', Ravenclaw: '#1d4ed8', Slytherin: '#15803d' };

                          return (
                            <div key={v._id} className="border-2 border-gray-900 rounded-xl overflow-hidden bg-white flex flex-col justify-between shadow-sm text-center" style={{ height: '64mm' }}>
                              {/* Header — 2 Lines Centered */}
                              <div className="bg-slate-900 text-white px-2 py-1 border-b border-gray-900 text-center">
                                <p className="text-[7.5px] font-black uppercase tracking-tight text-white leading-none">MIDAS CONCEPT SCHOOL, SAUSAR</p>
                                <p className="text-[6px] text-amber-300 font-bold uppercase tracking-wider mt-0.5">DIGITAL ELECTION 2026</p>
                              </div>

                              {/* House Title Banner */}
                              <div className="pt-1 text-center">
                                <span className="inline-block px-2 py-0.5 rounded-full text-[7.5px] font-black text-white uppercase shadow-sm" style={{ background: bgColors[v.house] || '#111827' }}>
                                  {cfg.emoji} {v.house.toUpperCase()} HOUSE {cfg.emoji}
                                </span>
                              </div>

                              {/* Huge Centered QR Code */}
                              <div className="py-0.5 px-2 flex flex-col items-center justify-center flex-1">
                                {v.qrCodeDataUrl ? (
                                  <img src={v.qrCodeDataUrl} alt="QR" className="w-24 h-24 border-2 border-gray-900 rounded-lg p-0.5 bg-white object-contain shadow-md" />
                                ) : (
                                  <div className="w-24 h-24 border border-gray-300 rounded bg-gray-100 flex items-center justify-center text-[8px]">NO QR</div>
                                )}
                                <span className="text-[5.5px] text-gray-600 font-bold uppercase tracking-wider mt-0.5">Scan QR Before Voting</span>
                              </div>

                              {/* Student Details & Voter ID Footer */}
                              <div className="bg-slate-100 border-t-2 border-gray-900 px-2 py-1 text-left space-y-0.5">
                                <div className="flex items-center justify-between text-[8.5px]">
                                  <div className="truncate pr-1">
                                    <span className="text-gray-500 font-bold text-[6.5px] uppercase">NAME: </span>
                                    <span className="font-black text-gray-900 text-[9.5px]">{v.name}</span>
                                  </div>
                                  <div className="shrink-0 text-right">
                                    <span className="text-gray-500 font-bold text-[6.5px] uppercase">CLASS: </span>
                                    <span className="font-bold text-gray-900 text-[9px]">{v.className}</span>
                                  </div>
                                </div>
                                <div className="pt-0.5 border-t border-gray-300 flex items-center justify-between">
                                  <span className="text-[7px] font-bold text-gray-600 uppercase">VOTER ID:</span>
                                  <span className="font-black text-[10.5px] text-blue-900 font-mono tracking-tight">{v.voterId}</span>
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
                </div>
              </div>
            )}

            {/* Voters Table */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden">
              <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between flex-wrap gap-3">
                <h2 className="font-bold text-white">All Voters ({voters.length})</h2>
                <div className="flex gap-2">
                  {['All', ...HOUSES].map(h => (
                    <button key={h} onClick={() => setFilterHouse(h)}
                      className={`px-3 py-1 rounded-lg text-xs font-semibold transition ${filterHouse===h ? 'bg-blue-600 text-white' : 'bg-slate-800 text-slate-400 hover:text-white'}`}>
                      {h === 'All' ? 'All' : HOUSE_CFG[h].emoji + ' ' + h}
                    </button>
                  ))}
                </div>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-950 text-slate-500 text-xs uppercase">
                    <tr>
                      <th className="px-4 py-3 text-left">Voter ID</th>
                      <th className="px-4 py-3 text-left">Name</th>
                      <th className="px-4 py-3 text-left">Class</th>
                      <th className="px-4 py-3 text-left">House</th>
                      <th className="px-4 py-3 text-left">Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {displayedVoters.length === 0 && (
                      <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-600">No voters registered</td></tr>
                    )}
                    {displayedVoters.map(v => {
                      const cfg = HOUSE_CFG[v.house] || HOUSE_CFG.Gryffindor;
                      return (
                        <tr key={v._id} className="hover:bg-slate-800/30 transition">
                          <td className="px-4 py-3 font-mono text-blue-400 text-xs">{v.voterId}</td>
                          <td className="px-4 py-3 font-semibold text-white">{v.name}</td>
                          <td className="px-4 py-3 text-slate-400">{v.className}</td>
                          <td className="px-4 py-3">
                            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${cfg.cls}`}>{cfg.emoji} {v.house}</span>
                          </td>
                          <td className="px-4 py-3">
                            {v.hasVoted
                              ? <span className="text-xs font-semibold text-emerald-400">✅ Voted (Booth {v.votedAtBooth || '?'})</span>
                              : <span className="text-xs text-slate-600">Pending</span>
                            }
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ══ BOOTHS & OFFICERS ═════════════════════════════════════════ */}
        {tab === 'booths' && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 animate-fadeUp">
            {/* Create Officer */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <h2 className="font-bold text-white">Create Booth Officer</h2>
              <form onSubmit={addOfficer} className="space-y-3">
                <input required value={officerForm.name} onChange={e => setOfficerForm({...officerForm, name:e.target.value})}
                  placeholder="Officer Full Name" className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white text-sm placeholder-slate-600 focus:outline-none focus:border-blue-500 transition" />
                <input required type="email" value={officerForm.email} onChange={e => setOfficerForm({...officerForm, email:e.target.value})}
                  placeholder="officer@school.edu" className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white text-sm placeholder-slate-600 focus:outline-none focus:border-blue-500 transition" />
                <input required type="password" value={officerForm.password} onChange={e => setOfficerForm({...officerForm, password:e.target.value})}
                  placeholder="Password" className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white text-sm placeholder-slate-600 focus:outline-none focus:border-blue-500 transition" />
                <select value={officerForm.boothId} onChange={e => setOfficerForm({...officerForm, boothId:parseInt(e.target.value)})}
                  className="w-full bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-blue-500 transition">
                  {[1,2,3,4].map(i => <option key={i} value={i}>Booth {i}</option>)}
                </select>
                <button type="submit" disabled={loading.officer}
                  className="w-full py-3 bg-blue-700 hover:bg-blue-600 disabled:opacity-50 text-white font-bold rounded-xl text-sm transition">
                  {loading.officer ? 'Creating...' : '+ Create Officer'}
                </button>
              </form>

              {/* Officers List */}
              <div className="border-t border-slate-800 pt-4 space-y-2">
                <h3 className="font-semibold text-white text-sm">Officers ({officers.length})</h3>
                {officers.length === 0 && <p className="text-xs text-slate-600">No officers created yet</p>}
                {officers.map(o => (
                  <div key={o._id} className="flex items-center justify-between bg-slate-950 rounded-xl px-4 py-3">
                    <div>
                      <p className="font-semibold text-white text-sm">{o.name}</p>
                      <p className="text-xs text-slate-500">{o.email} · Booth {o.boothId || '?'}</p>
                    </div>
                    <button onClick={() => deleteOfficer(o._id)}
                      className="text-slate-600 hover:text-red-400 p-1.5 hover:bg-red-950/40 rounded-lg transition text-sm">🗑</button>
                  </div>
                ))}
              </div>
            </div>

            {/* Booth Assignment */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-4">
              <h2 className="font-bold text-white">Booth Assignment</h2>
              <div className="space-y-3">
                {(booths.length ? booths : [1,2,3,4].map(i => ({ boothNumber:i, name:`Booth ${i}`, status:'idle', assignedOfficer:null }))).map(b => (
                  <div key={b.boothNumber} className="bg-slate-950 border border-slate-800 rounded-xl p-4 space-y-2">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-bold text-white">{b.name}</p>
                        <p className={`text-xs font-semibold uppercase ${BOOTH_STATUS_CLR[b.status]}`}>{b.status}</p>
                      </div>
                      <div className="text-xs text-slate-500">
                        {b.assignedOfficer ? <span className="text-emerald-400 font-semibold">👤 {b.assignedOfficer.name}</span> : 'Unassigned'}
                      </div>
                    </div>
                    <select
                      value={b.assignedOfficer?._id || ''}
                      onChange={e => assignOfficer(b.boothNumber, e.target.value || null)}
                      className="w-full bg-slate-900 border border-slate-700 rounded-lg px-3 py-2 text-white text-xs focus:outline-none transition"
                    >
                      <option value="">— No Officer —</option>
                      {officers.map(o => <option key={o._id} value={o._id}>{o.name} ({o.email})</option>)}
                    </select>
                    <div className="flex gap-2 pt-1">
                      <a href={`/control/${b.boothNumber}`} target="_blank"
                        className="flex-1 text-center text-xs py-1.5 bg-blue-950 hover:bg-blue-900 text-blue-300 rounded-lg transition border border-blue-900">
                        Open Control Unit →
                      </a>
                      <a href={`/ballot/${b.boothNumber}`} target="_blank"
                        className="flex-1 text-center text-xs py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-300 rounded-lg transition">
                        Open Ballot →
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

      </main>
    </div>
  );
}
