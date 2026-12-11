import { useCallback, useEffect, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ethers } from "ethers";
import { Search, ExternalLink, AlertCircle, ShieldCheck, FlaskConical } from "lucide-react";
import SignalTable from "../components/SignalTable";
import SignalModal from "../components/SignalModal";
import StatCard from "../components/StatCard";
import SignalTypeBadge from "../components/SignalTypeBadge";
import { fetchSignalsByWallet, IS_DEMO } from "../lib/contract";
import { shortAddress, explorerAddressUrl, SIGNAL_STYLES } from "../lib/utils";

const DEMO_WALLETS = [
  { address:"0xd3aD4c7e8F9b2A1c3E5D7f0B8e2a4C6d8F0B2e4A", label:"Smart Money × 5 signals" },
  { address:"0xA1b2C3d4E5f6A7b8C9d0E1f2A3b4C5d6E7f8A9b0", label:"Whale × 3 signals"       },
  { address:"0xF0e1D2c3B4a5F6e7D8c9B0a1F2e3D4c5B6a7F8e9", label:"Mixed × 3 signals"       },
  { address:"0xBb1a2C3d4E5f6A7b8C9d0E1f2A3b4C5d6E7f8A9c", label:"Smart Money × 3 signals" },
];

/* ── Score ring ─────────────────────────────────────────────────────── */
function ScoreRing({ score }) {
  const r    = 34;
  const circ = 2 * Math.PI * r;
  const dash = (score / 100) * circ;
  const col  = score >= 70 ? "#00ff88" : score >= 40 ? "#fbbf24" : "#f87171";
  const label= score >= 70 ? "High" : score >= 40 ? "Medium" : "Low";
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="relative w-28 h-28">
        <div className="absolute inset-2 rounded-full" style={{ background:`radial-gradient(circle, ${col}12 0%, transparent 70%)` }} />
        <svg className="w-full h-full -rotate-90 absolute inset-0" viewBox="0 0 88 88">
          <circle cx={44} cy={44} r={r} fill="none" stroke="rgba(255,255,255,0.04)" strokeWidth={7} />
          <circle cx={44} cy={44} r={r} fill="none" stroke={col} strokeWidth={7} strokeLinecap="round"
            strokeDasharray={`${dash} ${circ}`}
            style={{ transition:"stroke-dasharray 1.1s cubic-bezier(0.16,1,0.3,1)", filter:`drop-shadow(0 0 6px ${col}90)` }}
          />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="font-display text-2xl font-bold tabular-nums" style={{ color:col }}>{score}</span>
          <span className="text-[9px] font-mono text-slate-600">/ 100</span>
        </div>
      </div>
      <div className="text-center">
        <span className="text-xs font-mono font-semibold" style={{ color:col }}>{label} conviction</span>
        <p className="text-[10px] font-mono text-slate-700 mt-0.5">SmartMoney Score</p>
      </div>
    </div>
  );
}

export default function WalletExplorer() {
  const [params, setParams] = useSearchParams();
  const [input,    setInput]    = useState(params.get("address") ?? "");
  const [address,  setAddress]  = useState("");
  const [signals,  setSignals]  = useState(null);
  const [loading,  setLoading]  = useState(false);
  const [error,    setError]    = useState("");
  const [selected, setSelected] = useState(null);
  // Only the latest lookup may write its result (sample buttons can be
  // clicked while an earlier request is still in flight).
  const latest = useRef(0);

  const lookup = useCallback(async (raw) => {
    const addr = (raw ?? "").trim();
    const id = ++latest.current;
    setError(""); setSignals(null); setLoading(false);
    // Accept any 40-hex address regardless of checksum casing (the sample
    // wallets are not checksummed), then normalise it for the RPC call.
    if (!ethers.isAddress(addr.toLowerCase())) {
      setAddress("");
      setParams({}, { replace: true }); // a reload must not bring back the previous wallet
      setError("Enter a valid Mantle / Ethereum address (0x…).");
      return;
    }
    setInput(addr);
    setAddress(addr);
    setParams({ address: addr }, { replace: true });
    setLoading(true);
    try {
      const rows = await fetchSignalsByWallet(ethers.getAddress(addr.toLowerCase()));
      if (id === latest.current) setSignals(rows);
    } catch (err) {
      if (id === latest.current) setError(err?.message ?? "RPC error — check connection.");
    } finally {
      if (id === latest.current) setLoading(false);
    }
  }, [setParams]);

  // A link to /wallet?address=0x… runs the lookup straight away; a link to
  // plain /wallet (e.g. the nav item while a result is open) starts fresh.
  const fromUrl = params.get("address");
  useEffect(() => {
    if (fromUrl) {
      if (fromUrl.toLowerCase() !== address.toLowerCase()) lookup(fromUrl);
    } else if (address) {
      latest.current++;
      setAddress(""); setInput(""); setSignals(null); setError(""); setLoading(false); setSelected(null);
    }
  }, [fromUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  const smartCount = signals?.filter((s) => s.type === "SMART_MONEY_IN").length ?? 0;
  const avgConf    = signals?.length ? Math.round(signals.reduce((a, s) => a + s.confidence, 0) / signals.length) : 0;
  const score      = signals?.length ? Math.round((smartCount / signals.length) * 100) : 0;
  const typeCounts = signals ? Object.fromEntries(Object.keys(SIGNAL_STYLES).map((t) => [t, signals.filter((s) => s.type === t).length])) : {};

  return (
    <div className="space-y-6 max-w-4xl">
      {selected && <SignalModal signal={selected} onClose={() => setSelected(null)} />}

      {/* Header */}
      <div className="flex items-center gap-3 animate-slideDown">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style={{ background:"rgba(0,255,136,0.1)", border:"1px solid rgba(0,255,136,0.25)", boxShadow:"0 0 16px rgba(0,255,136,0.12)" }}>
          <Search size={18} className="text-accent" />
        </div>
        <div>
          <h1 className="font-display text-xl font-bold text-slate-100 tracking-wide">Wallet Explorer</h1>
          <p className="text-xs font-mono text-slate-600 mt-0.5">Signal history + SmartMoney conviction for any wallet</p>
        </div>
      </div>

      {/* Search form */}
      <form onSubmit={(e) => { e.preventDefault(); lookup(input); }} className="glass-card glass-card-accent rounded-2xl p-5 space-y-3 animate-fadeUp" style={{ animationFillMode:"both" }}>
        <label htmlFor="wallet-input" className="section-label block">Wallet Address</label>
        <div className="flex gap-2">
          <input
            id="wallet-input"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="0x…"
            spellCheck={false} autoComplete="off"
            className="flex-1 min-w-0 rounded-xl px-4 py-3 text-sm font-mono text-slate-200 placeholder-slate-700 focus:outline-none transition-all"
            style={{ background:"rgba(2,13,24,0.9)", border:"1px solid rgba(0,255,136,0.12)", boxShadow:"inset 0 2px 8px rgba(0,0,0,0.3)" }}
            onFocus={(e) => (e.target.style.borderColor = "rgba(0,255,136,0.35)")}
            onBlur={(e)  => (e.target.style.borderColor = "rgba(0,255,136,0.12)")}
          />
          <button type="submit" disabled={loading}
            className="px-5 py-3 rounded-xl font-mono text-sm font-semibold cursor-pointer transition-all active:scale-95 disabled:opacity-40 disabled:cursor-not-allowed flex items-center gap-2 shrink-0"
            style={{ background:"rgba(0,255,136,0.12)", border:"1px solid rgba(0,255,136,0.25)", color:"#00ff88", boxShadow:"0 0 12px rgba(0,255,136,0.1)" }}
          >
            <Search size={14} />
            {loading ? "Fetching…" : "Lookup"}
          </button>
        </div>
        {error && <p className="flex items-center gap-2 text-red-400 text-xs font-mono" role="alert"><AlertCircle size={12} /> {error}</p>}

        {/* Demo wallet hints */}
        {IS_DEMO && (
          <div>
            <p className="section-label mb-2 flex items-center gap-1.5">
              <FlaskConical size={10} className="text-accent/40" />
              Demo wallets — click to load sample data
            </p>
            <div className="flex flex-wrap gap-2">
              {DEMO_WALLETS.map((w) => (
                <button
                  key={w.address}
                  type="button"
                  onClick={() => lookup(w.address)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono cursor-pointer transition-all"
                  style={{ background:"rgba(0,255,136,0.04)", border:"1px solid rgba(0,255,136,0.1)", color:"#64748b" }}
                  onMouseEnter={e => { e.currentTarget.style.borderColor="rgba(0,255,136,0.2)"; e.currentTarget.style.color="#94a3b8"; }}
                  onMouseLeave={e => { e.currentTarget.style.borderColor="rgba(0,255,136,0.1)"; e.currentTarget.style.color="#64748b"; }}
                >
                  <span className="text-accent/50">{shortAddress(w.address)}</span>
                  <span className="text-slate-700">·</span>
                  {w.label}
                </button>
              ))}
            </div>
          </div>
        )}
      </form>

      {/* Results */}
      {signals !== null && !loading && (
        <div className="space-y-4 animate-fadeUp" style={{ animationFillMode:"both" }}>

          {/* Summary card */}
          <div className="glass-card glass-card-accent rounded-2xl p-6">
            <div className="flex flex-col sm:flex-row gap-6">
              <div className="flex justify-center sm:justify-start shrink-0">
                <ScoreRing score={score} />
              </div>
              <div className="flex-1 min-w-0">
                <p className="section-label mb-2">Analyzed wallet</p>
                <a href={explorerAddressUrl(address)} target="_blank" rel="noopener noreferrer"
                  className="flex items-center gap-1.5 font-mono text-sm text-slate-300 hover:text-accent transition-colors cursor-pointer w-fit group mb-4"
                >
                  {shortAddress(address)}
                  <ExternalLink size={11} className="opacity-40 group-hover:opacity-100" />
                </a>
                {signals.length > 0 && (
                  <div className="flex flex-wrap gap-x-4 gap-y-2">
                    {Object.entries(typeCounts).map(([type, count]) =>
                      count > 0 ? (
                        <div key={type} className="flex items-center gap-2">
                          <SignalTypeBadge type={type} />
                          <span className="text-xs font-mono text-slate-600">×{count}</span>
                        </div>
                      ) : null
                    )}
                  </div>
                )}
              </div>
            </div>
          </div>

          {signals.length > 0 && (
            <div className="grid grid-cols-3 gap-3">
              <StatCard label="Total Signals"  value={signals.length} accent="green" />
              <StatCard label="Smart Money In" value={smartCount} sub="of total" accent="green" />
              <StatCard label="Avg Confidence" value={`${avgConf}%`} accent="amber" />
            </div>
          )}

          <div className="glass-card glass-card-accent rounded-2xl overflow-hidden">
            <div className="px-5 pt-4 pb-3 border-b border-white/[0.04]">
              <p className="section-label">{IS_DEMO ? "Sample signal history — click for details" : "Signal history — click to verify"}</p>
            </div>
            {signals.length === 0 ? (
              <div className="py-16 text-center text-slate-700 font-mono text-sm">
                <ShieldCheck size={28} className="mx-auto mb-3 text-slate-800" />
                No signals detected for this wallet
              </div>
            ) : (
              <SignalTable signals={signals} onRowClick={setSelected} />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
