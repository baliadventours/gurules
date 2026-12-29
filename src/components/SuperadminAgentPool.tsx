import React, { useEffect, useState, useCallback } from 'react';
import {
  AgentNode,
  AgentFailoverLog,
  ProviderUsageLog,
  TestCaseResult,
} from '../types';
import {
  Cpu,
  RefreshCw,
  Plus,
  Trash2,
  AlertTriangle,
  CheckCircle2,
  ArrowRightLeft,
  RotateCcw,
  FlaskConical,
  Activity,
} from 'lucide-react';

interface SuperadminAgentPoolProps {
  onFailoverNotice?: (message: string) => void;
}

export const SuperadminAgentPool: React.FC<SuperadminAgentPoolProps> = ({
  onFailoverNotice,
}) => {
  const [agents, setAgents] = useState<AgentNode[]>([]);
  const [failoverLogs, setFailoverLogs] = useState<AgentFailoverLog[]>([]);
  const [usageLogs, setUsageLogs] = useState<ProviderUsageLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [newAgentName, setNewAgentName] = useState('');
  const [newEnvSlot, setNewEnvSlot] = useState<AgentNode['envSlot']>('BACKUP_KEY_1');
  const [newModel, setNewModel] = useState<AgentNode['model']>('gemini-3.8-flash');
  const [newTokenLimit, setNewTokenLimit] = useState<number>(100000);
  const [isAdding, setIsAdding] = useState(false);
  const [isSimulating, setIsSimulating] = useState(false);

  // 11 Mandatory Tests State
  const [testResults, setTestResults] = useState<TestCaseResult[]>([]);
  const [runningTests, setRunningTests] = useState(false);

  const fetchAgents = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/agents');
      if (res.ok) {
        const data = await res.json();
        setAgents(data.agents || []);
        setFailoverLogs(data.failoverLogs || []);
        setUsageLogs(data.providerUsage || []);
      }
    } catch {
      // ignore offline
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchAgents();
  }, [fetchAgents]);

  const handleRunMandatoryTests = async () => {
    setRunningTests(true);
    try {
      const res = await fetch('/api/tests/run-all', { method: 'POST' });
      const data = await res.json();
      if (res.ok && data.results) {
        setTestResults(data.results);
        onFailoverNotice?.(
          `Suite Pengujian Selesai: ${data.passedTests}/${data.totalTests} Skenario Lulus!`
        );
      }
    } catch {
      // ignore
    } finally {
      setRunningTests(false);
    }
  };

  const handleAddAgent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newAgentName.trim()) return;
    setIsAdding(true);
    try {
      const res = await fetch('/api/admin/agents/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newAgentName.trim(),
          envSlot: newEnvSlot,
          model: newModel,
          tokenLimit: newTokenLimit,
        }),
      });
      const data = await res.json();
      if (res.ok && data.agents) {
        setAgents(data.agents);
        setFailoverLogs(data.failoverLogs || []);
        setNewAgentName('');
        onFailoverNotice?.('Node Agent Cadangan baru berhasil ditambahkan ke antrean failover!');
      }
    } finally {
      setIsAdding(false);
    }
  };

  const handleSimulateTokenExhaustion = async (agentId?: string) => {
    setIsSimulating(true);
    try {
      const res = await fetch('/api/admin/agents/simulate-exhaust', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ agentId }),
      });
      const data = await res.json();
      if (res.ok && data.agents) {
        setAgents(data.agents);
        setFailoverLogs(data.failoverLogs || []);
        if (data.switchedToAgent) {
          onFailoverNotice?.(
            `Auto-Switch Berhasil! ${data.exhaustedAgent} kehabisan token -> Otomatis beralih ke ${data.switchedToAgent}.`
          );
        }
      }
    } finally {
      setIsSimulating(false);
    }
  };

  const handleResetQuota = async (agentId?: string) => {
    const res = await fetch('/api/admin/agents/reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ agentId }),
    });
    const data = await res.json();
    if (res.ok && data.agents) {
      setAgents(data.agents);
      setFailoverLogs(data.failoverLogs || []);
      onFailoverNotice?.('Kuota token Agent berhasil di-reset ke status Aktif/Siaga!');
    }
  };

  const handleDeleteAgent = async (id: string) => {
    const res = await fetch(`/api/admin/agents/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
    const data = await res.json();
    if (res.ok && data.agents) {
      setAgents(data.agents);
    }
  };

  return (
    <div className="space-y-5">
      {/* 1. SUITE PENGUJIAN WAJIB OTOMATIS (11 SKENARIO PR_PINTAR_PRODUCT_MEMORY.md) */}
      <div className="rounded-3xl bg-white border-2 border-slate-950 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-10 h-10 rounded-2xl bg-lime-300 border-2 border-slate-950 flex items-center justify-center shrink-0">
              <FlaskConical className="w-5 h-5 text-slate-950" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-950 font-display">
                Verifikasi Otomatis 11 Pengujian Wajib (MVP Test Suite)
              </h3>
              <p className="text-xs text-slate-600">
                Uji idempotensi debit, refund tunggal otomatis, isolasi data antar-pengguna, & AI Router
              </p>
            </div>
          </div>

          <button
            type="button"
            disabled={runningTests}
            onClick={handleRunMandatoryTests}
            className="min-h-[42px] px-4 py-2 rounded-2xl bg-rose-500 hover:bg-rose-600 text-white font-extrabold text-xs border-2 border-slate-950 shadow-[3px_3px_0px_#0F172A] flex items-center gap-1.5 cursor-pointer"
          >
            <FlaskConical className="w-4 h-4" />
            <span>{runningTests ? 'Menjalankan 11 Tes...' : 'Jalankan 11 Tes Wajib'}</span>
          </button>
        </div>

        {testResults.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-slate-200">
            {testResults.map((t) => (
              <div
                key={t.id}
                className="p-3 rounded-2xl bg-slate-50 border border-slate-200 flex items-start justify-between gap-3 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2 py-0.5 rounded-md font-mono text-[10px] font-extrabold ${
                        t.passed ? 'bg-lime-300 text-slate-950' : 'bg-rose-200 text-rose-950'
                      }`}
                    >
                      {t.passed ? 'PASS' : 'FAIL'}
                    </span>
                    <span className="font-extrabold text-slate-950">{t.name}</span>
                  </div>
                  <p className="text-[11px] text-slate-600">{t.detail}</p>
                </div>
                <span className="text-[10px] font-mono font-bold text-slate-500 shrink-0">
                  {t.category}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 2. MULTI-AGENT ROUTER & FAILOVER POOL */}
      <div className="rounded-3xl bg-white border-2 border-slate-950 p-5 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-sky-300 border-2 border-slate-950 text-slate-950 flex items-center justify-center shrink-0">
              <Cpu className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-slate-950 font-display">
                AI Router · Multi-Agent Failover & Cost Logger
              </h3>
              <p className="text-xs text-slate-600">
                Routing model hemat vs vision vs verifier selektif + cadangan otomatis
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSimulating}
              onClick={() => handleSimulateTokenExhaustion()}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-amber-300 hover:bg-amber-200 border border-slate-950 text-slate-950 font-extrabold text-xs flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>Simulasi Failover</span>
            </button>
            <button
              type="button"
              onClick={() => handleResetQuota()}
              className="min-h-[38px] px-3 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-950 text-slate-800 font-extrabold text-xs flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          </div>
        </div>

        {loading ? (
          <div className="p-4 text-center text-xs text-slate-500">Memuat antrean Agent AI...</div>
        ) : (
          <div className="space-y-3">
            {agents.map((ag, idx) => {
              const pct = Math.min(100, Math.round((ag.tokensUsed / ag.tokenLimit) * 100));
              const isExhausted = ag.status === 'QUOTA_EXHAUSTED';
              const isActive = ag.status === 'ACTIVE';

              return (
                <div
                  key={ag.id}
                  className={`p-3.5 rounded-2xl border-2 transition-all ${
                    isActive
                      ? 'border-slate-950 bg-lime-100'
                      : isExhausted
                      ? 'border-rose-300 bg-rose-50'
                      : 'border-slate-200 bg-slate-50'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="flex items-center gap-2 text-xs">
                        <span className="font-mono font-bold text-slate-500">#{idx + 1}</span>
                        <span className="font-extrabold text-slate-950">{ag.name}</span>
                        {isActive ? (
                          <span className="text-[11px] font-extrabold text-emerald-800 flex items-center gap-1">
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            AKTIF
                          </span>
                        ) : isExhausted ? (
                          <span className="text-[11px] font-extrabold text-rose-600 flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            DIALIHKAN
                          </span>
                        ) : (
                          <span className="text-[11px] font-bold text-slate-500">STANDBY</span>
                        )}
                      </div>

                      <div className="text-[11px] text-slate-600 font-mono">
                        Slot: {ag.envSlot} · Model: {ag.model} · Request: {ag.totalRequests}x
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      {isExhausted ? (
                        <button
                          type="button"
                          onClick={() => handleResetQuota(ag.id)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Aktifkan</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleSimulateTokenExhaustion(ag.id)}
                          className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-slate-700 text-[11px] font-bold cursor-pointer"
                        >
                          Uji Limit
                        </button>
                      )}
                      {agents.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleDeleteAgent(ag.id)}
                          className="p-1.5 rounded-lg bg-white border border-slate-300 text-slate-500 hover:text-rose-600 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="mt-2 flex items-center justify-between text-[10px] font-mono text-slate-600">
                    <span>Token: {ag.tokensUsed.toLocaleString('id-ID')} / {ag.tokenLimit.toLocaleString('id-ID')}</span>
                    <span>{pct}%</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Form Tambah Node */}
        <form
          onSubmit={handleAddAgent}
          className="rounded-2xl bg-slate-50 border border-slate-200 p-3.5 space-y-3"
        >
          <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
            <Plus className="w-4 h-4 text-rose-600" />
            <span>Tambah Node Provider / API Key Cadangan</span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <input
              type="text"
              value={newAgentName}
              onChange={(e) => setNewAgentName(e.target.value)}
              placeholder="Nama Node (misal: Gemini Backup #4)"
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold"
            />
            <select
              value={newEnvSlot}
              onChange={(e) => setNewEnvSlot(e.target.value as AgentNode['envSlot'])}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold"
            >
              <option value="PRIMARY_KEY">Slot: GEMINI_API_KEY</option>
              <option value="BACKUP_KEY_1">Slot: GEMINI_API_KEY_BACKUP_1</option>
              <option value="BACKUP_KEY_2">Slot: GEMINI_API_KEY_BACKUP_2</option>
              <option value="BACKUP_KEY_3">Slot: GEMINI_API_KEY_BACKUP_3</option>
            </select>
            <select
              value={newModel}
              onChange={(e) => setNewModel(e.target.value as AgentNode['model'])}
              className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 bg-white text-xs font-bold"
            >
              <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite (Hemat)</option>
              <option value="gemini-3.8-flash">gemini-3.8-flash (Vision/Standar)</option>
              <option value="gemini-flash-latest">gemini-flash-latest (Kompleks)</option>
            </select>
          </div>
          <button
            type="submit"
            disabled={isAdding || !newAgentName.trim()}
            className="px-4 py-2 rounded-xl bg-slate-950 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
          >
            + Tambahkan Node ke Antrean Router
          </button>
        </form>

        {/* Cost Logger (provider_usage) */}
        {usageLogs.length > 0 && (
          <div className="space-y-2 pt-2 border-t border-slate-200">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-slate-900">
              <Activity className="w-4 h-4 text-emerald-700" />
              <span>Cost Logger Terbaru (provider_usage):</span>
            </div>
            <div className="space-y-1.5 max-h-48 overflow-y-auto">
              {usageLogs.slice(0, 6).map((u) => (
                <div
                  key={u.id}
                  className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2 text-[11px] font-mono"
                >
                  <div>
                    <span className="font-bold text-slate-900">{u.model}</span> ·{' '}
                    <span>{u.taskType}</span> · <span>{u.latencyMs}ms</span>
                  </div>
                  <span className="font-bold text-emerald-800">
                    {u.status} · ~Rp{u.estimatedCostIdr}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {failoverLogs.length > 0 && (
          <div className="space-y-1.5 pt-2 border-t border-slate-200">
            <p className="text-xs font-extrabold text-slate-900">Log Auto-Switch:</p>
            {failoverLogs.slice(0, 3).map((l) => (
              <p key={l.id} className="text-[11px] text-slate-600 font-mono">
                • {l.fromAgentName} → {l.toAgentName}: {l.reason}
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
