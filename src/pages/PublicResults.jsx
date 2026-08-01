import React, { useState, useEffect } from 'react';
import { API_BASE } from '../utils/api';
import { socket } from '../utils/socket';

const HOUSES    = ['Gryffindor', 'Hufflepuff', 'Ravenclaw', 'Slytherin'];
const POSITIONS = ['Boys Captain', 'Girls Captain', 'Vice Captain'];

const HOUSE_CFG = {
  Gryffindor: { emoji:'🦁', cls:'bg-red-950 text-red-300 border-red-800' },
  Hufflepuff: { emoji:'🦡', cls:'bg-amber-950 text-amber-300 border-amber-800' },
  Ravenclaw:  { emoji:'🦅', cls:'bg-blue-950 text-blue-300 border-blue-800' },
  Slytherin:  { emoji:'🐍', cls:'bg-emerald-950 text-emerald-300 border-emerald-800' },
};

const POS_EMOJI = { 'Boys Captain':'👦', 'Girls Captain':'👧', 'Vice Captain':'🏆' };

export default function PublicResults() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchResults = async () => {
    try {
      const res  = await fetch(`${API_BASE}/public/results`);
      const json = await res.json();
      setData(json);
    } catch (err) {
      console.error('Fetch results error:', err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchResults();
    socket.emit('join_result');

    const interval = setInterval(fetchResults, 6000);

    socket.on('results_published', ({ isPublished }) => {
      setData(prev => prev ? { ...prev, isPublished } : prev);
      fetchResults();
    });

    socket.on('stats_updated', fetchResults);

    return () => {
      clearInterval(interval);
      socket.off('results_published');
      socket.off('stats_updated');
    };
  }, []);

  const isPublished = data?.isPublished || false;

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Header */}
      <header className="bg-slate-900 border-b border-slate-800 px-6 py-4 flex items-center justify-between sticky top-0 z-40">
        <div className="flex items-center gap-3">
          <span className="text-2xl">🏆</span>
          <div>
            <h1 className="font-black text-white text-lg uppercase tracking-wide">Midas Election Digital EVM 2026</h1>
            <p className="text-xs text-slate-400">Midas Concept School, Sausar</p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <a
            href="/login"
            className="text-xs text-slate-400 hover:text-white border border-slate-800 hover:border-slate-600 px-3.5 py-2 rounded-xl transition"
          >
            Officer Login →
          </a>
        </div>
      </header>

      {/* Main Area */}
      <main className="max-w-6xl mx-auto px-4 py-8 flex-1 w-full space-y-8">
        {loading ? (
          <div className="text-center py-20 text-slate-500 font-medium">Loading election data...</div>
        ) : !isPublished ? (
          /* LOCKED STATE */
          <div className="max-w-lg mx-auto text-center py-16 space-y-6">
            <div className="bg-slate-900 border border-slate-800 rounded-3xl p-10 space-y-5 shadow-2xl animate-fadeUp">
              <div className="w-20 h-20 bg-slate-950 border border-slate-800 rounded-2xl flex items-center justify-center mx-auto text-4xl shadow-inner">
                🔒
              </div>
              <div className="space-y-2">
                <h2 className="text-2xl font-black text-white uppercase tracking-wide">Results are Sealed</h2>
                <p className="text-slate-400 text-sm leading-relaxed">
                  The Super Admin will publish the official house candidate results once voting has concluded.
                </p>
              </div>

              {/* Turnout Summary */}
              <div className="bg-slate-950 border border-slate-800 rounded-2xl p-5 space-y-3 text-left">
                <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">Live Election Turnout</p>
                <div className="flex items-center justify-between">
                  <span className="text-sm text-slate-300">Total Votes Cast:</span>
                  <span className="text-xl font-black text-emerald-400">{data?.totalVoted || 0}</span>
                </div>
                <div className="w-full bg-slate-900 rounded-full h-2">
                  <div
                    className="bg-emerald-500 h-2 rounded-full transition-all duration-500"
                    style={{ width: `${data?.totalVoters ? ((data.totalVoted / data.totalVoters) * 100).toFixed(1) : 0}%` }}
                  />
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-600 font-mono">
              Auto-refreshing every 6 seconds...
            </p>
          </div>
        ) : (
          /* PUBLISHED RESULTS STATE */
          <div className="space-y-8 animate-fadeUp">
            {/* Header Banner */}
            <div className="bg-gradient-to-r from-amber-950/80 via-slate-900 to-amber-950/80 border-2 border-amber-600/60 rounded-3xl p-6 text-center space-y-2 shadow-2xl">
              <span className="inline-block px-3 py-1 bg-amber-500 text-slate-950 text-xs font-black rounded-full uppercase tracking-wider">
                OFFICIAL RESULTS PUBLISHED
              </span>
              <h2 className="text-3xl font-black text-white">Midas Concept School Election 2026</h2>
              <p className="text-sm text-amber-200">
                Total Turnout: <span className="font-bold">{data?.totalVoted}</span> / {data?.totalVoters} votes
              </p>
            </div>

            {/* Winners By House */}
            <div className="space-y-6">
              <h3 className="text-xl font-black text-white uppercase tracking-wide flex items-center gap-2">
                <span>👑</span> House Captain Winners
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {HOUSES.map(house => {
                  const houseWinners = data?.winners?.[house] || {};
                  const cfg = HOUSE_CFG[house];

                  return (
                    <div key={house} className="bg-slate-900 border border-slate-800 rounded-3xl p-6 space-y-4 shadow-xl">
                      <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                        <span className={`text-base font-black px-3 py-1 rounded-full border ${cfg.cls}`}>
                          {cfg.emoji} {house} House Winners
                        </span>
                      </div>

                      <div className="grid grid-cols-3 gap-3">
                        {POSITIONS.map(pos => {
                          const winner = houseWinners[pos];
                          return (
                            <div key={pos} className="bg-slate-950 border border-slate-800 rounded-2xl p-3 text-center space-y-2 relative overflow-hidden">
                              <span className="text-[10px] font-bold text-amber-400 uppercase tracking-wider block">
                                {POS_EMOJI[pos]} {pos}
                              </span>

                              {winner ? (
                                <>
                                  <div className="w-12 h-12 mx-auto rounded-xl bg-white border border-amber-400 flex items-center justify-center overflow-hidden p-0.5 shadow">
                                    <img src={winner.symbolUrl} alt={winner.name} className="w-full h-full object-contain" />
                                  </div>
                                  <p className="font-black text-white text-xs leading-tight truncate">{winner.name}</p>
                                  <p className="text-xs font-black text-emerald-400">{winner.voteCount} votes</p>
                                </>
                              ) : (
                                <p className="text-xs text-slate-600 py-4">No Winner</p>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Complete House Candidate Breakdown */}
            <div className="space-y-6">
              <h3 className="text-xl font-black text-white uppercase tracking-wide flex items-center gap-2">
                <span>📊</span> Full Vote Breakdown By House
              </h3>

              {HOUSES.map(house => {
                const houseCands = (data?.candidates || []).filter(c => c.house === house);
                const cfg = HOUSE_CFG[house];

                return (
                  <div key={house} className="bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-xl">
                    <div className="px-5 py-3.5 bg-slate-950 border-b border-slate-800 flex items-center justify-between">
                      <span className={`text-sm font-black px-3 py-1 rounded-full border ${cfg.cls}`}>
                        {cfg.emoji} {house} House Candidates
                      </span>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 divide-y md:divide-y-0 md:divide-x divide-slate-800">
                      {POSITIONS.map(pos => {
                        const posCands = houseCands.filter(c => c.position === pos).sort((a,b) => b.voteCount - a.voteCount);

                        return (
                          <div key={pos} className="p-4 space-y-3">
                            <p className="text-xs font-bold text-slate-400 uppercase tracking-wider border-b border-slate-800 pb-2">
                              {POS_EMOJI[pos]} {pos}
                            </p>

                            {posCands.length === 0 ? (
                              <p className="text-xs text-slate-600 italic py-2">No candidates</p>
                            ) : (
                              <div className="space-y-2">
                                {posCands.map((c, rank) => (
                                  <div
                                    key={c._id}
                                    className={`flex items-center gap-3 p-2.5 rounded-xl border transition ${
                                      rank === 0 ? 'bg-amber-950/30 border-amber-700/60' : 'bg-slate-950 border-slate-800'
                                    }`}
                                  >
                                    <span className={`w-6 h-6 rounded-lg flex items-center justify-center font-black text-xs shrink-0 ${
                                      rank === 0 ? 'bg-amber-500 text-slate-950' : 'bg-slate-800 text-slate-400'
                                    }`}>
                                      #{rank + 1}
                                    </span>
                                    <img src={c.symbolUrl} alt="" className="w-8 h-8 rounded bg-white p-0.5 object-contain shrink-0" />
                                    <div className="flex-1 min-w-0">
                                      <p className="font-bold text-white text-xs truncate">{c.name}</p>
                                    </div>
                                    <span className="font-black text-sm text-emerald-400">{c.voteCount}</span>
                                  </div>
                                ))}
                              </div>
                            )}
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
      </main>
    </div>
  );
}
