import React, { useState, useEffect, useRef } from 'react';
import { useParams } from 'react-router-dom';
import { socket } from '../utils/socket';

const POSITIONS = ['Boys Captain', 'Girls Captain', 'Vice Captain'];
const POS_EMOJI = { 'Boys Captain':'👦', 'Girls Captain':'👧', 'Vice Captain':'🏆' };

const HOUSE_CFG = {
  Gryffindor: { emoji:'🦁', cls:'bg-red-950/80 border-red-700 text-red-200' },
  Hufflepuff: { emoji:'🦡', cls:'bg-amber-950/80 border-amber-700 text-amber-200' },
  Ravenclaw:  { emoji:'🦅', cls:'bg-blue-950/80 border-blue-700 text-blue-200' },
  Slytherin:  { emoji:'🐍', cls:'bg-emerald-950/80 border-emerald-700 text-emerald-200' },
};

// Web Audio API beep sound
const playBeep = (freq = 880, duration = 250) => {
  try {
    const ctx  = new (window.AudioContext || window.webkitAudioContext)();
    const osc  = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.frequency.value = freq;
    osc.type = 'sine';
    gain.gain.setValueAtTime(0.3, ctx.currentTime);
    osc.start();
    setTimeout(() => { osc.stop(); ctx.close(); }, duration);
  } catch {}
};

// Loud electronic unlock chime when ballot is released by officer
const playUnlockChime = () => {
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    const now = ctx.currentTime;

    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'triangle';
    osc1.frequency.setValueAtTime(523.25, now);
    gain1.gain.setValueAtTime(0.4, now);
    gain1.gain.exponentialRampToValueAtTime(0.01, now + 0.25);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.25);

    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(880, now + 0.18);
    gain2.gain.setValueAtTime(0.5, now + 0.18);
    gain2.gain.exponentialRampToValueAtTime(0.01, now + 0.6);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.18);
    osc2.stop(now + 0.6);

    setTimeout(() => ctx.close(), 700);
  } catch {}
};

export default function BallotUnit() {
  const { boothId: paramBoothId } = useParams();
  const boothId = parseInt(paramBoothId || 1);

  const [state, setState] = useState({
    isUnlocked: false,
    activeVoter: null,
    candidates: [],
    sessionId: null
  });

  const [selected, setSelected]    = useState({});  // position → candidateId
  const [vvpat, setVvpat]          = useState(null); // receipt slip
  const [submitting, setSubmitting] = useState(false);
  const [error, setError]          = useState('');
  const [confirming, setConfirming] = useState(false);

  const wasUnlockedRef = useRef(false);

  useEffect(() => {
    // Join per-booth room
    socket.emit('join_booth', boothId);

    const handleState = (s) => {
      if (s.isUnlocked && !wasUnlockedRef.current) {
        playUnlockChime();
      }
      wasUnlockedRef.current = !!s.isUnlocked;

      setState(s);
      if (!s.isUnlocked) {
        setSelected({});
        setVvpat(null);
        setError('');
        setConfirming(false);
      }
    };

    const handleLocked = () => {
      setState({ isUnlocked: false, activeVoter: null, candidates: [], sessionId: null });
      setSelected({});
      setConfirming(false);
    };

    const handleVoteError = ({ message }) => {
      setError(message);
      setSubmitting(false);
      setConfirming(false);
    };

    socket.on('ballot_state',  handleState);
    socket.on('ballot_locked', handleLocked);
    socket.on('vote_error',   handleVoteError);

    return () => {
      socket.off('ballot_state',  handleState);
      socket.off('ballot_locked', handleLocked);
      socket.off('vote_error',   handleVoteError);
    };
  }, [boothId]);

  // Group candidates by position
  const byPosition = {};
  POSITIONS.forEach(pos => { byPosition[pos] = []; });
  (state.candidates || []).forEach(c => {
    if (byPosition[c.position]) byPosition[c.position].push(c);
  });

  const totalRequired = POSITIONS.length;
  const totalSelected = Object.keys(selected).length;
  const allSelected   = totalSelected === totalRequired;

  const handleSelect = (position, candidateId) => {
    if (vvpat) return;
    playBeep(880, 150); // short click beep
    setSelected(prev => ({ ...prev, [position]: candidateId }));
    setError('');
  };

  const handleConfirmClick = () => {
    if (!allSelected) {
      setError(`Please select candidates for all ${totalRequired} positions.`);
      return;
    }
    setError('');
    setConfirming(true);
  };

  const handleFinalSubmit = () => {
    if (!allSelected || submitting) return;
    setSubmitting(true);
    playBeep(1200, 2000); // long EVM success beep

    const selections = Object.entries(selected).map(([position, candidateId]) => ({ position, candidateId }));

    // Build VVPAT receipt
    const receipt = selections.map(({ position, candidateId }) => {
      const cand = state.candidates.find(c => c._id === candidateId);
      return { position, name: cand?.name || '—', house: cand?.house || '', symbolUrl: cand?.symbolUrl };
    });

    setVvpat(receipt);

    socket.emit('submit_vote', {
      boothId,
      sessionId: state.sessionId,
      selections
    });

    setSubmitting(false);
    setConfirming(false);
  };

  // ── 1. STANDBY / LOCKED SCREEN ──────────────────────────────────
  if (!state.isUnlocked) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
        {/* Header */}
        <header className="bg-slate-900 border-b border-slate-800 px-6 py-4 flex items-center justify-between sticky top-0 z-40">
          <div className="flex items-center gap-3">
            <span className="text-2xl animate-float">🗳️</span>
            <div>
              <h1 className="font-black text-white text-base uppercase tracking-wide">Midas Election Digital EVM #{boothId}</h1>
              <p className="text-xs text-slate-400">Midas Concept School, Sausar · Official Ballot</p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="w-2.5 h-2.5 rounded-full bg-slate-500 animate-ping"></span>
            <span className="text-slate-400 font-mono font-bold uppercase tracking-wider">BOOTH-{boothId} STANDBY</span>
          </div>
        </header>

        {/* Catchy EVM Slogan Banner */}
        <div className="max-w-md w-full mx-auto px-4 pt-6">
          <div className="bg-gradient-to-r from-blue-950/60 via-slate-900 to-indigo-950/60 border border-blue-800/50 rounded-2xl p-3.5 text-center shadow-xl animate-fadeUp">
            <p className="text-xs font-black text-blue-300 uppercase tracking-wide flex items-center justify-center gap-2">
              <span>🛡️</span> 100% SECRET & TAMPER-PROOF DIGITAL VOTING
            </p>
          </div>
        </div>

        {/* Main Lock Display */}
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-md w-full text-center space-y-6 animate-scaleIn">
            <div className="glass-card border-2 border-slate-800 rounded-3xl p-8 space-y-6 shadow-2xl relative overflow-hidden">
              
              {/* Standby Lock Badge with Glow */}
              <div className="relative">
                <div className="w-24 h-24 bg-gradient-to-br from-slate-900 to-slate-950 border border-slate-700/80 rounded-3xl flex items-center justify-center mx-auto text-5xl shadow-2xl animate-float">
                  🔒
                </div>
                <div className="absolute -top-1 right-1/3 bg-amber-950 border border-amber-800 text-amber-300 text-[10px] font-black px-2 py-0.5 rounded-full uppercase tracking-wider animate-pulse">
                  STANDBY
                </div>
              </div>

              <div className="space-y-2">
                <h2 className="text-2xl font-black text-white uppercase tracking-tight">BALLOT UNIT STANDBY</h2>
                <p className="text-slate-300 text-sm font-medium">
                  Please show your <span className="text-blue-400 font-bold">Voter ID Card</span> to <span className="text-emerald-400 font-bold">Officer #{boothId}</span> to unlock your vote screen.
                </p>
              </div>

              {/* Step-by-Step Guidelines */}
              <div className="bg-slate-950/90 border border-slate-800 rounded-2xl p-4 text-left space-y-3 text-xs text-slate-400">
                <p className="font-bold text-slate-200 uppercase tracking-wider text-[10px] flex items-center justify-between border-b border-slate-800 pb-2">
                  <span>How To Cast Your Secret Vote</span>
                  <span className="text-emerald-400 font-mono">4 STEPS</span>
                </p>
                <div className="space-y-2.5">
                  {[
                    { step: '1', title: 'Verify Voter ID Card', desc: 'Scan QR code or present ID card to Control Officer' },
                    { step: '2', title: 'Ballot Unlocks Instantly', desc: 'Screen unlocks showing only your House candidates' },
                    { step: '3', title: 'Tap Choice & Red Lamp Lights', desc: 'Select 1 Boys Captain, 1 Girls Captain & 1 Vice Captain' },
                    { step: '4', title: 'VVPAT Slip Printed', desc: 'Review receipt slip — vote is encrypted & sealed' }
                  ].map((item) => (
                    <div key={item.step} className="flex items-start gap-3">
                      <span className="w-5 h-5 rounded-lg bg-blue-900/80 text-blue-300 border border-blue-700 flex items-center justify-center font-black text-[11px] shrink-0 mt-0.5">
                        {item.step}
                      </span>
                      <div>
                        <p className="font-bold text-white text-xs leading-tight">{item.title}</p>
                        <p className="text-[11px] text-slate-400 leading-snug">{item.desc}</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-500 font-mono">
              Booth Room: booth-{boothId} · Isolated Room Protocol
            </p>
          </div>
        </main>
      </div>
    );
  }

  // ── 2. VVPAT PAPER SLIP RECEIPT ──────────────────────────────────
  if (vvpat) {
    return (
      <div className="min-h-screen bg-slate-950 text-slate-100 flex items-center justify-center p-6">
        <div className="max-w-md w-full bg-white text-gray-900 rounded-3xl overflow-hidden shadow-2xl border-4 border-emerald-500 animate-print-slip">
          <div className="bg-emerald-600 px-6 py-4 text-white text-center">
            <p className="text-base font-black uppercase tracking-wider">✅ VOTE RECORDED SUCCESSFULLY</p>
            <p className="text-xs opacity-90 mt-0.5">Official VVPAT Paper Slip · Midas Election Digital EVM 2026</p>
          </div>

          <div className="p-6 space-y-4">
            <div className="bg-gray-50 border border-gray-200 rounded-2xl p-4 flex items-center justify-between">
              <div>
                <p className="text-[10px] text-gray-400 font-bold uppercase">Voter</p>
                <p className="font-black text-lg text-gray-900">{state.activeVoter?.name}</p>
                <p className="text-xs text-gray-500">ID: {state.activeVoter?.voterId}</p>
              </div>
              <div className="text-right">
                <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-gray-900 text-white">
                  {state.activeVoter?.house}
                </span>
              </div>
            </div>

            <div className="border border-gray-200 rounded-2xl p-4 space-y-3">
              <p className="text-[10px] text-gray-400 font-bold uppercase">Sealed Choices Recorded</p>
              {vvpat.map(({ position, name, house, symbolUrl }) => (
                <div key={position} className="flex items-center justify-between border-b border-gray-100 pb-2.5 last:border-0 last:pb-0">
                  <div className="flex items-center gap-2">
                    {symbolUrl && <img src={symbolUrl} alt={name} className="w-7 h-7 rounded object-contain border" />}
                    <div>
                      <p className="text-[10px] text-gray-500 font-semibold">{POS_EMOJI[position]} {position}</p>
                      <p className="font-black text-sm text-gray-900">{name}</p>
                    </div>
                  </div>
                  <span className="text-xs font-semibold text-gray-500">{house}</span>
                </div>
              ))}
            </div>

            <p className="text-center text-xs text-gray-400 font-mono animate-pulse">
              🔒 EVM auto-locking in 3 seconds...
            </p>
          </div>
        </div>
      </div>
    );
  }

  const voterHouse = state.activeVoter?.house || 'Gryffindor';
  const houseConfig = HOUSE_CFG[voterHouse] || HOUSE_CFG.Gryffindor;

  // ── 3. VOTING SCREEN ──────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Top Header */}
      <header className="bg-slate-900 border-b border-slate-800 px-6 py-3 flex items-center justify-between sticky top-0 z-40">
        <div className="flex items-center gap-3">
          <span className="text-xl">🗳️</span>
          <div>
            <h1 className="font-black text-white text-base uppercase tracking-wide">EVM Ballot Unit #{boothId}</h1>
            <p className="text-xs text-slate-400">Midas Election Digital EVM 2026</p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping"></span>
          <span className="text-emerald-400 font-bold">BALLOT UNLOCKED</span>
        </div>
      </header>

      {/* Voter Identification Bar */}
      <div className="bg-slate-900/90 border-b-2 border-emerald-600 px-6 py-3.5 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-slate-950 border border-slate-700 flex items-center justify-center text-xl">
            {houseConfig.emoji}
          </div>
          <div>
            <p className="text-[10px] text-emerald-400 font-bold uppercase tracking-wider">Active Voter</p>
            <h2 className="font-black text-white text-lg leading-tight">{state.activeVoter?.name}</h2>
            <p className="text-xs text-slate-400 font-mono">
              Class: {state.activeVoter?.className} · ID: {state.activeVoter?.voterId}
            </p>
          </div>
        </div>

        <div className="text-right">
          <span className={`inline-block px-3 py-1 rounded-full text-xs font-black border ${houseConfig.cls}`}>
            {houseConfig.emoji} {voterHouse} House
          </span>
          <p className="text-xs font-bold text-emerald-400 mt-1">
            {totalSelected} / {totalRequired} Selected
          </p>
        </div>
      </div>

      {/* EVM Slogan Banner */}
      <div className="max-w-4xl mx-auto px-4 pt-4 w-full">
        <div className="bg-gradient-to-r from-blue-950/60 via-slate-900 to-indigo-950/60 border border-blue-800/50 rounded-2xl p-4 flex items-center justify-between shadow-xl animate-fadeUp">
          <div className="flex items-center gap-3">
            <span className="text-2xl animate-float">🛡️</span>
            <div>
              <p className="font-black text-white text-sm uppercase tracking-wide">OFFICIAL SECURE DIGITAL EVM BALLOT</p>
              <p className="text-xs text-blue-300">Your secret vote is 100% confidential, tamper-proof & encrypted.</p>
            </div>
          </div>
          <div className="hidden sm:flex items-center gap-2">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 shadow-[0_0_10px_#34d399] animate-pulse"></span>
            <span className="text-xs font-mono text-emerald-400 font-bold">EVM SYSTEM ACTIVE</span>
          </div>
        </div>
      </div>

      {/* Voting Area */}
      <main className="max-w-4xl mx-auto px-4 py-6 w-full flex-1 space-y-6">

        {error && (
          <div className="bg-red-950 border border-red-800 text-red-200 rounded-xl px-4 py-3 text-sm animate-fadeUp">
            ⚠️ {error}
          </div>
        )}

        {/* Position Sections */}
        {POSITIONS.map(pos => {
          const posCandidates = byPosition[pos] || [];
          const currentSelected = selected[pos];

          return (
            <div key={pos} className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
              <div className="px-5 py-3.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
                <h3 className="font-black text-white text-base uppercase tracking-wide flex items-center gap-2">
                  <span>{POS_EMOJI[pos]}</span>
                  <span>SELECT {pos}</span>
                  <span className="text-slate-500 font-normal text-xs uppercase font-sans">({voterHouse} only)</span>
                </h3>
                {currentSelected ? (
                  <span className="text-xs font-bold text-emerald-400 bg-emerald-950/80 border border-emerald-800 px-3 py-1 rounded-full flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
                    ✓ Candidate Selected
                  </span>
                ) : (
                  <span className="text-xs font-bold text-amber-400 animate-pulse">
                    Press Blue Button To Choose
                  </span>
                )}
              </div>

              {posCandidates.length === 0 ? (
                <div className="p-6 text-center text-slate-500 text-sm">
                  No candidates registered for {pos} in {voterHouse} House
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-4">
                  {posCandidates.map(cand => {
                    const isSelected = currentSelected === cand._id;
                    return (
                      <button
                        key={cand._id}
                        type="button"
                        onClick={() => handleSelect(pos, cand._id)}
                        className={`relative rounded-2xl p-4 border-2 text-center transition-all duration-200 active:scale-95 ${
                          isSelected
                            ? 'border-blue-500 bg-gradient-to-b from-blue-950/90 to-slate-950 ring-4 ring-blue-500/30 scale-105 shadow-2xl animate-glow-blue'
                            : 'border-slate-800 bg-slate-950 hover:border-slate-600 hover:bg-slate-900'
                        }`}
                      >
                        {/* EVM Red LED Selection Indicator Lamp */}
                        <div className="flex items-center justify-between mb-3 border-b border-slate-800/80 pb-2">
                          <div className="flex items-center gap-1.5">
                            <span className={`w-3 h-3 rounded-full border transition-all duration-300 ${
                              isSelected
                                ? 'bg-red-500 border-red-400 shadow-[0_0_12px_#ef4444] animate-pulse'
                                : 'bg-slate-900 border-slate-700'
                            }`} />
                            <span className={`text-[9px] font-bold uppercase tracking-wider ${isSelected ? 'text-red-400 font-mono' : 'text-slate-600'}`}>
                              {isSelected ? 'RED LAMP ON' : 'EVM LAMP'}
                            </span>
                          </div>
                          {isSelected && (
                            <span className="text-[10px] font-black text-emerald-400 bg-emerald-950 border border-emerald-800 px-1.5 py-0.5 rounded">
                              ✓ VOTED
                            </span>
                          )}
                        </div>

                        <div className="w-16 h-16 mx-auto mb-3 rounded-2xl bg-white border border-slate-200 flex items-center justify-center overflow-hidden p-1 shadow-md">
                          <img src={cand.symbolUrl} alt={cand.name} className="w-full h-full object-contain" />
                        </div>

                        <p className="font-black text-white text-sm leading-tight truncate">{cand.name}</p>
                        <p className="text-[10px] text-slate-400 mt-1 font-semibold uppercase">{cand.house}</p>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}

        {/* Submit Bar */}
        <div className="sticky bottom-4 z-30">
          <button
            onClick={handleConfirmClick}
            disabled={!allSelected}
            className={`w-full py-5 font-black text-xl rounded-2xl transition-all shadow-2xl flex items-center justify-center gap-3 ${
              allSelected
                ? 'bg-blue-600 hover:bg-blue-500 text-white shadow-blue-600/40 cursor-pointer animate-glow-blue hover-lift'
                : 'bg-slate-800 text-slate-500 cursor-not-allowed border border-slate-700'
            }`}
          >
            {allSelected ? (
              <span>CONFIRM & REVIEW SELECTIONS →</span>
            ) : (
              <span>Select {totalRequired - totalSelected} more candidate(s) to proceed</span>
            )}
          </button>
        </div>
      </main>

      {/* Confirmation Modal */}
      {confirming && (
        <div className="fixed inset-0 bg-slate-950/90 backdrop-blur z-50 flex items-center justify-center p-4">
          <div className="bg-slate-900 border border-slate-800 rounded-3xl p-6 max-w-md w-full space-y-5 shadow-2xl animate-fadeUp">
            <div className="text-center space-y-1">
              <div className="w-12 h-12 bg-blue-600/20 text-blue-400 rounded-2xl flex items-center justify-center mx-auto text-2xl font-bold">
                🗳️
              </div>
              <h3 className="text-xl font-black text-white">Confirm Your Selections</h3>
              <p className="text-xs text-slate-400">Please review your votes before final submission.</p>
            </div>

            <div className="bg-slate-950 border border-slate-800 rounded-2xl p-4 space-y-3">
              {POSITIONS.map(pos => {
                const candId = selected[pos];
                const cand   = state.candidates.find(c => c._id === candId);
                return (
                  <div key={pos} className="flex items-center justify-between border-b border-slate-800/80 pb-2.5 last:border-0 last:pb-0">
                    <div>
                      <p className="text-[10px] text-slate-500 uppercase font-bold">{POS_EMOJI[pos]} {pos}</p>
                      <p className="font-black text-white text-sm">{cand?.name || '—'}</p>
                    </div>
                    {cand?.symbolUrl && (
                      <img src={cand.symbolUrl} alt="" className="w-8 h-8 rounded bg-white p-0.5 object-contain" />
                    )}
                  </div>
                );
              })}
            </div>

            <div className="flex gap-3">
              <button
                onClick={() => setConfirming(false)}
                disabled={submitting}
                className="flex-1 py-3 bg-slate-800 hover:bg-slate-700 text-slate-300 font-bold rounded-xl text-sm transition"
              >
                ← Back
              </button>
              <button
                onClick={handleFinalSubmit}
                disabled={submitting}
                className="flex-2 py-3 bg-emerald-600 hover:bg-emerald-500 text-white font-black rounded-xl text-sm transition shadow-lg shadow-emerald-600/30"
              >
                {submitting ? 'Casting Vote...' : '✅ CONFIRM & CAST VOTE'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
