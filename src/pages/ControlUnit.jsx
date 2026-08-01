import React, { useState, useEffect, useRef } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { Html5QrcodeScanner } from 'html5-qrcode';
import { apiFetch, clearAuth, getUser } from '../utils/api';
import { socket } from '../utils/socket';

const HOUSE_CFG = {
  Gryffindor: { emoji:'🦁', cls:'bg-red-950 text-red-300 border-red-800' },
  Hufflepuff: { emoji:'🦡', cls:'bg-amber-950 text-amber-300 border-amber-800' },
  Ravenclaw:  { emoji:'🦅', cls:'bg-blue-950 text-blue-300 border-blue-800' },
  Slytherin:  { emoji:'🐍', cls:'bg-emerald-950 text-emerald-300 border-emerald-800' },
};
const HOUSES = ['Gryffindor', 'Hufflepuff', 'Ravenclaw', 'Slytherin'];

export default function ControlUnit() {
  const { boothId: paramBoothId } = useParams();
  const navigate  = useNavigate();
  const user      = getUser();
  const boothId   = parseInt(paramBoothId || user?.boothId || 1);

  const [boothInfo, setBoothInfo]     = useState(null);
  const [election, setElection]       = useState(null);
  const [voterSearch, setVoterSearch] = useState('');
  const [voter, setVoter]             = useState(null);
  const [voterError, setVoterError]   = useState('');
  const [searching, setSearching]     = useState(false);
  const [releasing, setReleasing]     = useState(false);
  const [releaseMsg, setReleaseMsg]   = useState({ type: '', text: '' });
  const [ballotState, setBallotState] = useState({ isUnlocked: false, activeVoter: null });

  // Camera QR Scanner state
  const [showScanner, setShowScanner] = useState(false);

  // Voter Directory state
  const [activeTab, setActiveTab]         = useState('verify'); // 'verify' | 'voters'
  const [voterList, setVoterList]         = useState([]);
  const [listSearch, setListSearch]       = useState('');
  const [listHouseFilter, setListHouse]   = useState('All');
  const [listStatusFilter, setListStatus] = useState('All');

  const inputRef = useRef(null);
  const scannerRef = useRef(null);

  const fetchBoothData = async () => {
    try {
      const data = await apiFetch(`/booth/${boothId}/status`);
      setBoothInfo(data.booth);
      setElection(data.election);
    } catch (err) {
      console.error(err);
    }
  };

  const fetchVoterList = async () => {
    try {
      const list = await apiFetch('/booth/voters/list');
      setVoterList(list);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    fetchBoothData();
    fetchVoterList();

    // Join socket room for this booth
    socket.emit('join_booth', boothId);

    const handleBallotState = (st) => {
      setBallotState(st);
      if (!st.isUnlocked) setReleasing(false);
    };

    const handleBallotLocked = ({ voterName }) => {
      setReleaseMsg({ type: 'success', text: `✅ Vote successfully cast by ${voterName}!` });
      setVoter(null);
      setVoterSearch('');
      setReleasing(false);
      fetchVoterList(); // Refresh list after vote cast
    };

    const handleReleaseError = ({ message }) => {
      setReleaseMsg({ type: 'error', text: message });
      setReleasing(false);
    };

    const handleElectionState = (s) => setElection(prev => ({ ...prev, ...s }));

    socket.on('ballot_state',    handleBallotState);
    socket.on('ballot_locked',   handleBallotLocked);
    socket.on('release_error',   handleReleaseError);
    socket.on('election_state',  handleElectionState);

    return () => {
      socket.off('ballot_state',    handleBallotState);
      socket.off('ballot_locked',   handleBallotLocked);
      socket.off('release_error',   handleReleaseError);
      socket.off('election_state',  handleElectionState);
    };
  }, [boothId]);

  // Live Camera Scanner Setup
  useEffect(() => {
    if (showScanner) {
      const scanner = new Html5QrcodeScanner(
        "camera-qr-reader",
        {
          fps: 15,
          qrbox: { width: 220, height: 220 },
          rememberLastUsedCamera: true,
          supportedScanTypes: [0]
        },
        /* verbose= */ false
      );

      scanner.render((decodedText) => {
        scanner.clear().catch(() => {});
        setShowScanner(false);

        // Parse scanned text (JSON or raw VoterID string)
        let scannedId = decodedText.trim();
        try {
          const parsed = JSON.parse(decodedText);
          if (parsed.voterId) scannedId = parsed.voterId;
        } catch {}

        setVoterSearch(scannedId);
        executeVerify(scannedId);
      }, (error) => {});

      scannerRef.current = scanner;

      return () => {
        scanner.clear().catch(() => {});
      };
    }
  }, [showScanner]);

  const executeVerify = async (queryId) => {
    const searchId = (queryId || voterSearch).trim();
    if (!searchId) return;

    setSearching(true);
    setVoterError('');
    setVoter(null);
    setReleaseMsg({ type: '', text: '' });

    try {
      const res = await apiFetch(`/booth/${boothId}/verify/${encodeURIComponent(searchId)}`);
      setVoter(res.voter);
      setActiveTab('verify');
    } catch (err) {
      setVoterError(err.message);
    } finally {
      setSearching(false);
    }
  };

  const handleVerifySubmit = (e) => {
    if (e) e.preventDefault();
    executeVerify();
  };

const playReleaseSound = () => {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(659.25, now);
    osc.frequency.setValueAtTime(880, now + 0.15);
    gain.gain.setValueAtTime(0.35, now);
    gain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.4);
    setTimeout(() => ctx.close(), 500);
  } catch {}
};

  const handleRelease = () => {
    if (!voter || voter.hasVoted) return;
    playReleaseSound();
    setReleasing(true);
    setReleaseMsg({ type: '', text: '' });
    socket.emit('release_ballot', { boothId, voterId: voter.voterId });
  };

  const handleCancelBallot = () => {
    socket.emit('cancel_ballot', { boothId });
    setVoter(null);
    setVoterSearch('');
    setReleaseMsg({ type: 'info', text: 'Ballot cancelled by officer.' });
  };

  const handleLogout = () => {
    clearAuth();
    navigate('/login');
  };

  // Filtered Voter List
  const filteredVoters = voterList.filter(v => {
    const matchesSearch = v.name.toLowerCase().includes(listSearch.toLowerCase()) ||
                          v.voterId.toLowerCase().includes(listSearch.toLowerCase()) ||
                          v.className.toLowerCase().includes(listSearch.toLowerCase());
    const matchesHouse  = listHouseFilter === 'All' || v.house === listHouseFilter;
    const matchesStatus = listStatusFilter === 'All' ||
                          (listStatusFilter === 'Voted' && v.hasVoted) ||
                          (listStatusFilter === 'Eligible' && !v.hasVoted);
    return matchesSearch && matchesHouse && matchesStatus;
  });

  const elStatus = election?.status || 'setup';

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Navbar */}
      <header className="bg-slate-900 border-b border-slate-800 px-4 sm:px-6 py-3 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 sticky top-0 z-40">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 bg-blue-600 rounded-xl flex items-center justify-center font-black text-white text-lg shadow-lg shadow-blue-600/30 shrink-0">
            CU{boothId}
          </div>
          <div>
            <h1 className="font-black text-white text-base sm:text-lg uppercase tracking-wide flex items-center gap-2">
              Control Unit — Booth {boothId}
            </h1>
            <p className="text-xs text-slate-400 truncate max-w-[220px] sm:max-w-none">
              Officer: <span className="text-slate-200 font-medium">{user?.name || 'Officer'}</span> · Midas Election EVM
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap w-full sm:w-auto justify-between sm:justify-end text-xs">
          <span className={`px-2.5 py-1 rounded-full text-xs font-black uppercase border ${
            elStatus === 'active' ? 'bg-emerald-950 border-emerald-700 text-emerald-300 animate-pulse' :
            elStatus === 'completed' ? 'bg-amber-950 border-amber-700 text-amber-300' :
            'bg-slate-900 border-slate-700 text-slate-400'
          }`}>
            Election {elStatus}
          </span>
          <div className="flex items-center gap-2">
            <a
              href={`/ballot/${boothId}`}
              target="_blank"
              rel="noreferrer"
              className="text-xs text-blue-400 hover:text-blue-300 bg-blue-950/60 border border-blue-900 px-3 py-1.5 rounded-lg transition font-medium"
            >
              Ballot {boothId} ↗
            </a>
            <button
              onClick={handleLogout}
              className="text-xs text-red-400 hover:text-red-300 bg-red-950/40 border border-red-900/60 px-3 py-1.5 rounded-lg transition font-medium"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      {/* Tabs Bar */}
      <div className="bg-slate-900/60 border-b border-slate-800 px-4 sm:px-6">
        <div className="flex gap-2 max-w-4xl mx-auto scroll-x-touch py-1">
          <button
            onClick={() => setActiveTab('verify')}
            className={`px-4 sm:px-5 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition shrink-0 flex items-center gap-2 ${
              activeTab === 'verify'
                ? 'text-blue-400 border-blue-500'
                : 'text-slate-400 border-transparent hover:text-white'
            }`}
          >
            ⚡ Quick Scan & Release
          </button>
          <button
            onClick={() => { setActiveTab('voters'); fetchVoterList(); }}
            className={`px-4 sm:px-5 py-2.5 text-xs sm:text-sm font-bold border-b-2 transition shrink-0 flex items-center gap-2 ${
              activeTab === 'voters'
                ? 'text-blue-400 border-blue-500'
                : 'text-slate-400 border-transparent hover:text-white'
            }`}
          >
            👥 Voter Directory ({voterList.length})
          </button>
        </div>
      </div>

      {/* Main Content */}
      <main className="max-w-4xl mx-auto px-4 py-6 flex-1 w-full space-y-6">

        {/* Election Inactive Alert */}
        {elStatus !== 'active' && (
          <div className="bg-amber-950/60 border border-amber-800 text-amber-200 rounded-2xl p-4 text-sm flex items-center gap-3">
            <span className="text-2xl">⚠️</span>
            <div>
              <p className="font-bold">Election is currently not active ({elStatus.toUpperCase()})</p>
              <p className="text-xs text-amber-300/80">
                The Super Admin must click "Start Election" from the Admin Dashboard before ballots can be released.
              </p>
            </div>
          </div>
        )}

        {/* Live Ballot Status Banner */}
        {ballotState.isUnlocked ? (
          <div className="bg-emerald-950 border-2 border-emerald-600 rounded-2xl p-5 flex items-center justify-between shadow-2xl animate-fadeUp">
            <div className="space-y-1">
              <div className="flex items-center gap-2">
                <span className="w-3 h-3 rounded-full bg-emerald-400 animate-ping" />
                <span className="text-xs font-black text-emerald-400 uppercase tracking-wider">🟢 BALLOT UNLOCKED & ACTIVE</span>
              </div>
              <p className="text-2xl font-black text-white">{ballotState.activeVoter?.name}</p>
              <p className="text-sm text-emerald-200">
                Class: {ballotState.activeVoter?.className} · House: <span className="font-bold">{ballotState.activeVoter?.house}</span> · ID: <span className="font-mono">{ballotState.activeVoter?.voterId}</span>
              </p>
              <p className="text-xs text-amber-300 font-semibold mt-1">
                Student is currently voting on Ballot Unit screen #{boothId}...
              </p>
            </div>
            <button
              onClick={handleCancelBallot}
              className="px-4 py-2.5 bg-red-900 hover:bg-red-800 text-red-200 rounded-xl text-xs font-bold transition shrink-0"
            >
              Cancel Ballot
            </button>
          </div>
        ) : (
          <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-slate-950 border border-slate-800 flex items-center justify-center text-sm">🔒</div>
              <div>
                <p className="text-sm font-bold text-slate-300">Ballot Unit #{boothId} is Standby</p>
                <p className="text-xs text-slate-500">Scan QR or select voter from directory to unlock.</p>
              </div>
            </div>
            <span className="text-xs text-slate-500 font-mono">Room: booth-{boothId}</span>
          </div>
        )}

        {/* Message Banner */}
        {releaseMsg.text && (
          <div className={`rounded-xl px-5 py-4 text-sm font-medium border shadow-lg animate-fadeUp flex items-center justify-between ${
            releaseMsg.type === 'success' ? 'bg-emerald-950 border-emerald-700 text-emerald-200' :
            releaseMsg.type === 'error'   ? 'bg-red-950 border-red-800 text-red-200' :
                                            'bg-slate-900 border-slate-700 text-slate-300'
          }`}>
            <span>{releaseMsg.text}</span>
            {releaseMsg.type === 'success' && (
              <button
                onClick={() => { setReleaseMsg({ type:'', text:'' }); inputRef.current?.focus(); }}
                className="px-3 py-1 bg-emerald-800 hover:bg-emerald-700 text-white text-xs font-bold rounded-lg transition"
              >
                Next Voter →
              </button>
            )}
          </div>
        )}

        {/* ══ TAB 1: QUICK SCAN & VERIFY ════════════════════════════════ */}
        {activeTab === 'verify' && (
          <div className="space-y-6 animate-fadeUp">
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-5 shadow-2xl">
              <div className="flex items-center justify-between">
                <h2 className="font-bold text-white text-lg flex items-center gap-2">
                  <span>🔎</span> Verify Voter Eligibility
                </h2>
                <button
                  type="button"
                  onClick={() => setShowScanner(!showScanner)}
                  className={`px-4 py-2 rounded-xl text-xs font-bold transition flex items-center gap-2 border ${
                    showScanner
                      ? 'bg-red-950 text-red-300 border-red-800 hover:bg-red-900'
                      : 'bg-emerald-950 text-emerald-300 border-emerald-800 hover:bg-emerald-900'
                  }`}
                >
                  📷 {showScanner ? 'Close Phone Camera Scanner' : 'Open Camera QR Scanner'}
                </button>
              </div>

              {/* Fast Camera QR Scanner Box */}
              {showScanner && (
                <div className="bg-slate-950 border-2 border-emerald-600 rounded-2xl p-4 space-y-3 animate-fadeUp">
                  <p className="text-xs text-emerald-400 font-bold uppercase tracking-wider text-center">
                    📷 Point phone camera at Student Voter QR Code
                  </p>
                  <div id="camera-qr-reader" className="w-full max-w-sm mx-auto overflow-hidden rounded-xl bg-black border border-slate-800"></div>
                  <p className="text-[11px] text-slate-500 text-center">
                    Auto-scans and verifies instantly when QR code is detected in frame.
                  </p>
                </div>
              )}

              {/* Manual Input Form */}
              <form onSubmit={handleVerifySubmit} className="flex gap-3">
                <input
                  ref={inputRef}
                  type="text"
                  value={voterSearch}
                  onChange={e => setVoterSearch(e.target.value)}
                  placeholder="Enter or Scan Voter ID (e.g. VTR-2026-GRY-1234)"
                  disabled={ballotState.isUnlocked}
                  className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-4 py-3.5 text-white placeholder-slate-600 focus:outline-none focus:border-blue-500 transition font-mono disabled:opacity-50 text-sm shadow-inner"
                />
                <button
                  type="submit"
                  disabled={searching || ballotState.isUnlocked || !voterSearch.trim()}
                  className="px-7 py-3.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-bold rounded-xl transition shadow-lg shadow-blue-600/30 text-sm"
                >
                  {searching ? 'Verifying...' : 'Verify Voter'}
                </button>
              </form>

              {voterError && (
                <p className="text-red-400 text-sm bg-red-950/50 border border-red-900 px-4 py-2.5 rounded-xl animate-fadeUp">
                  ❌ {voterError}
                </p>
              )}
            </div>

            {/* Verified Voter Details & Release Button */}
            {voter && (
              <div className={`bg-slate-900 border-2 rounded-3xl p-6 space-y-6 animate-fadeUp shadow-2xl ${
                voter.hasVoted ? 'border-red-800' : 'border-emerald-600'
              }`}>
                <div className="flex items-start justify-between border-b border-slate-800 pb-5">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Voter Verified</span>
                      <span className={`text-xs font-bold px-2.5 py-0.5 rounded-full border ${HOUSE_CFG[voter.house]?.cls}`}>
                        {HOUSE_CFG[voter.house]?.emoji} {voter.house}
                      </span>
                    </div>
                    <h3 className="text-3xl font-black text-white">{voter.name}</h3>
                    <p className="text-sm text-slate-300">
                      Class: <span className="font-semibold text-white">{voter.className}</span> · ID: <span className="font-mono text-blue-400">{voter.voterId}</span>
                    </p>
                  </div>

                  <div className="text-right">
                    {voter.hasVoted ? (
                      <div className="bg-red-950 border border-red-800 text-red-300 rounded-xl px-4 py-2 text-xs font-bold">
                        ❌ ALREADY VOTED
                        <p className="text-[10px] text-red-400 font-normal mt-0.5">Booth {voter.votedAtBooth || '?'}</p>
                      </div>
                    ) : (
                      <div className="bg-emerald-950 border border-emerald-800 text-emerald-300 rounded-xl px-4 py-2 text-xs font-bold">
                        ✅ ELIGIBLE TO VOTE
                      </div>
                    )}
                  </div>
                </div>

                {/* Candidate House Preview */}
                <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-1">
                  <p className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                    {HOUSE_CFG[voter.house]?.emoji} {voter.house} Candidates Preview
                  </p>
                  <p className="text-xs text-slate-500">
                    Ballot screen #{boothId} will unlock showing strictly {voter.house} candidates for Boys Captain, Girls Captain & Vice Captain.
                  </p>
                </div>

                {/* Release Action */}
                {!voter.hasVoted && !ballotState.isUnlocked && (
                  <button
                    onClick={handleRelease}
                    disabled={releasing || elStatus !== 'active'}
                    className="w-full py-4 bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-black text-lg rounded-2xl transition shadow-xl shadow-emerald-600/30 flex items-center justify-center gap-2 hover-lift"
                  >
                    {releasing ? 'Unlocking Ballot Unit...' : `🗳️ RELEASE BALLOT UNIT #${boothId}`}
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        {/* ══ TAB 2: VOTER DIRECTORY ═══════════════════════════════════ */}
        {activeTab === 'voters' && (
          <div className="space-y-4 animate-fadeUp">
            {/* Search & Filters */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl p-4 space-y-3">
              <div className="flex flex-col sm:flex-row gap-3">
                <input
                  type="text"
                  value={listSearch}
                  onChange={e => setListSearch(e.target.value)}
                  placeholder="Search voter by name, ID, or class..."
                  className="flex-1 bg-slate-950 border border-slate-700 rounded-xl px-4 py-2.5 text-white text-sm placeholder-slate-600 focus:outline-none focus:border-blue-500 transition"
                />
                <select
                  value={listStatusFilter}
                  onChange={e => setListStatus(e.target.value)}
                  className="bg-slate-950 border border-slate-700 rounded-xl px-3 py-2.5 text-white text-xs focus:outline-none focus:border-blue-500 transition"
                >
                  <option value="All">All Statuses</option>
                  <option value="Eligible">Eligible Only</option>
                  <option value="Voted">Already Voted</option>
                </select>
              </div>

              {/* House Filter Tabs */}
              <div className="flex gap-2 overflow-x-auto pt-1">
                {['All', ...HOUSES].map(h => (
                  <button
                    key={h}
                    onClick={() => setListHouse(h)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition whitespace-nowrap ${
                      listHouseFilter === h
                        ? 'bg-blue-600 text-white'
                        : 'bg-slate-950 border border-slate-800 text-slate-400 hover:text-white'
                    }`}
                  >
                    {h === 'All' ? 'All Houses' : `${HOUSE_CFG[h]?.emoji} ${h}`}
                  </button>
                ))}
              </div>
            </div>

            {/* Voter Table */}
            <div className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
              <div className="px-5 py-3.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
                <h3 className="font-bold text-white text-sm">Voter Directory ({filteredVoters.length})</h3>
                <span className="text-xs text-slate-500">Tap "Verify & Release" to select voter</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-950 text-slate-400 text-xs uppercase">
                    <tr>
                      <th className="px-4 py-3 text-left">Voter ID</th>
                      <th className="px-4 py-3 text-left">Name</th>
                      <th className="px-4 py-3 text-left">Class</th>
                      <th className="px-4 py-3 text-left">House</th>
                      <th className="px-4 py-3 text-left">Status</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/60">
                    {filteredVoters.length === 0 && (
                      <tr>
                        <td colSpan={6} className="px-4 py-10 text-center text-slate-600">
                          No voters matching criteria
                        </td>
                      </tr>
                    )}
                    {filteredVoters.map(v => {
                      const cfg = HOUSE_CFG[v.house] || HOUSE_CFG.Gryffindor;
                      return (
                        <tr key={v._id} className="hover:bg-slate-800/40 transition">
                          <td className="px-4 py-3 font-mono text-blue-400 text-xs">{v.voterId}</td>
                          <td className="px-4 py-3 font-semibold text-white">{v.name}</td>
                          <td className="px-4 py-3 text-slate-400">{v.className}</td>
                          <td className="px-4 py-3">
                            <span className={`text-xs font-semibold px-2 py-0.5 rounded-full border ${cfg.cls}`}>
                              {cfg.emoji} {v.house}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            {v.hasVoted ? (
                              <span className="text-xs font-semibold text-emerald-400">✅ Voted (Booth {v.votedAtBooth || '?'})</span>
                            ) : (
                              <span className="text-xs text-amber-400 font-semibold">Eligible</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {!v.hasVoted ? (
                              <button
                                onClick={() => {
                                  setVoterSearch(v.voterId);
                                  executeVerify(v.voterId);
                                }}
                                disabled={ballotState.isUnlocked}
                                className="px-3 py-1.5 bg-blue-600 hover:bg-blue-500 disabled:opacity-40 text-white font-bold text-xs rounded-xl transition"
                              >
                                Verify & Release →
                              </button>
                            ) : (
                              <span className="text-xs text-slate-600 italic">Complete</span>
                            )}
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

      </main>
    </div>
  );
}
