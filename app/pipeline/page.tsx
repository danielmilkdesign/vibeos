'use client';

import React, { useState } from 'react';
import {
  Search,
  Plus,
  Clock,
  Lock,
  AlertCircle,
  TrendingUp,
  DollarSign,
  ChevronRight,
  Filter
} from 'lucide-react';
import { useAuth } from '../../lib/auth-context';
import { useCrmCollection } from '../../lib/crm-client';
import { getStoredData } from '../../lib/crm-store';
import { canonicalStage, commercialMetrics, filterOpportunities, PIPELINE_STAGES } from '../../lib/commercial-domain';
import { Opportunity, Company, Lead } from '../../types/crm';

interface KanbanColumn {
  id: string;
  title: string;
}

export default function PipelinePage() {
  const { user } = useAuth();
  const [opportunities, saveOpportunities] = useCrmCollection<Opportunity[]>('vibe_opps', []);
  const [companies] = useCrmCollection<Company[]>('vibe_companies', []);
  const [leads, saveLeads] = useCrmCollection<Lead[]>('vibe_leads', []);
  const [saveError, setSaveError] = useState('');
  const [clearingQualified, setClearingQualified] = useState(false);
  const [clearStatus, setClearStatus] = useState('');
  const [copyStatus, setCopyStatus] = useState('');
  const [pendingLeadId, setPendingLeadId] = useState<string | null>(null);
  const [confirmingSend, setConfirmingSend] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [segmentFilter, setSegmentFilter] = useState('ALL');
  const [isNewOppModalOpen, setIsNewOppModalOpen] = useState(false);

  // Mandatory Next Action Prompt State
  const [pendingMove, setPendingMove] = useState<{ oppId: string; newStage: any } | null>(null);
  const [nextActionText, setNextActionText] = useState('');
  const [nextActionDate, setNextActionDate] = useState('');

  // Form State
  const [newTitle, setNewTitle] = useState('');
  const [newCompany, setNewCompany] = useState('');
  const [newDecisor, setNewDecisor] = useState('');
  const [newValue, setNewValue] = useState(0);
  const [newStage, setNewStage] = useState('QUALIFICADO');

  const metrics = commercialMetrics(opportunities, []);
  const totalPipeline = metrics.openValue;
  const weightedValue = metrics.weightedValue;
  const closedWonCount = metrics.wonCount;
  const conversionRate = metrics.conversionRate?.toFixed(1) ?? '—';
  const weightedPercent = totalPipeline > 0 ? ((weightedValue / totalPipeline) * 100).toFixed(0) : '0';

  const columns: readonly KanbanColumn[] = PIPELINE_STAGES;
  const qualifiedCount = opportunities.filter(opp => canonicalStage(opp.stage) === 'QUALIFICADO').length;
  const canClearQualified = user && ['ADMINISTRADOR', 'GESTOR_COMERCIAL', 'COMERCIAL'].includes(user.role);

  const clearQualified = async () => {
    if (!canClearQualified || clearingQualified) return;
    const current = getStoredData<Opportunity[]>('vibe_opps', []);
    const remaining = current.filter(opp => canonicalStage(opp.stage) !== 'QUALIFICADO');
    const count = current.length - remaining.length;
    if (!count) return;
    const label = count === 1 ? '1 oportunidade' : `${count} oportunidades`;
    if (!window.confirm(`Remover ${label} da etapa Qualificado, independentemente dos filtros? Os leads e as empresas cadastrados serão mantidos.`)) return;

    setClearingQualified(true);
    setSaveError('');
    setClearStatus('');
    try {
      await saveOpportunities(remaining);
      setClearStatus(`${label} ${count === 1 ? 'removida' : 'removidas'} do Pipeline.`);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Não foi possível limpar a etapa Qualificado.');
    } finally {
      setClearingQualified(false);
    }
  };

  const copyText = async (text: string) => {
    setCopyStatus('');
    try {
      await navigator.clipboard.writeText(text);
      setCopyStatus('Texto copiado. O envio ainda não foi confirmado.');
    } catch {
      setCopyStatus('Não foi possível copiar o texto.');
    }
  };

  const confirmSend = async () => {
    if (!pendingLeadId || confirmingSend) return;
    const lead = leads.find(item => item.id === pendingLeadId);
    if (!lead || lead.status === 'ABORDADO_WHATSAPP') { setPendingLeadId(null); return; }
    setConfirmingSend(true);
    setSaveError('');
    try {
      await saveLeads(leads.map(item => item.id === pendingLeadId
        ? { ...item, status: 'ABORDADO_WHATSAPP', updatedAt: new Date().toISOString() }
        : item));
      setPendingLeadId(null);
    } catch (error) {
      setSaveError(error instanceof Error ? error.message : 'Não foi possível confirmar o envio.');
    } finally {
      setConfirmingSend(false);
    }
  };

  const handleStageChangeInitiate = (oppId: string, targetStage: string) => {
    if (targetStage !== 'FECHADO_GANHO' && targetStage !== 'FECHADO_PERDIDO') {
      setPendingMove({ oppId, newStage: targetStage });
      setNextActionText('');
      setNextActionDate('');
    } else {
      executeStageUpdate(oppId, targetStage);
    }
  };

  const executeStageUpdate = async (oppId: string, targetStage: string, actionNote?: string) => {
    setSaveError('');
    const updated = opportunities.map((o) => {
      if (o.id === oppId) {
        return {
          ...o,
          stage: targetStage as any,
          nextAction: actionNote || o.nextAction,
          nextActionDate: nextActionDate ? new Date(nextActionDate).toISOString() : o.nextActionDate,
          ...(['FECHADO_GANHO','FECHADO_PERDIDO'].includes(targetStage) ? {closedAt:new Date().toISOString()} : {}),
          updatedAt: new Date().toISOString()
        };
      }
      return o;
    });

    try {
      await saveOpportunities(updated);
      setPendingMove(null);
    } catch (error) { setSaveError(error instanceof Error ? error.message : 'Não foi possível salvar a etapa.'); }
  };

  const handleConfirmNextAction = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pendingMove) return;
    executeStageUpdate(
      pendingMove.oppId,
      pendingMove.newStage,
      `${nextActionText} (${nextActionDate || 'Data em aberto'})`
    );
  };

  const handleCreateOpportunity = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCompany) return;

    const newOpp: Opportunity = {
      id: crypto.randomUUID(),
      companyId: companies.find(c => c.name.toLowerCase() === newCompany.trim().toLowerCase())?.id,
      title: newTitle || 'Oportunidade a diagnosticar',
      companyName: newCompany,
      decisorName: newDecisor || 'Decisor a qualificar',
      offerName: 'Oferta pendente de diagnóstico',
      setupValue: Number(newValue),
      recurringValue: 0,
      stage: newStage as any,
      estimatedValue: Number(newValue),
      probability: newStage === 'QUALIFICADO' ? 30 : newStage === 'ANALISE_AGENDADA' ? 50 : 70,
      nextAction: 'Agendar diagnóstico inicial de 30 min',
      nextActionDate: new Date(Date.now() + 2 * 86400000).toISOString(),
      ownerName: user?.name || 'Equipe comercial',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    const updated = [newOpp, ...opportunities];
    try { await saveOpportunities(updated); } catch(error) { setSaveError(error instanceof Error ? error.message : 'Não foi possível criar a oportunidade.'); return; }
    setIsNewOppModalOpen(false);
    setNewCompany('');
    setNewTitle('');
    setNewDecisor('');
  };

  const filteredOpps = opportunities.filter((opp) => {
    const matchesSearch =
      opp.companyName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      opp.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (opp.decisorName && opp.decisorName.toLowerCase().includes(searchQuery.toLowerCase()));

    return matchesSearch && filterOpportunities([opp], '', segmentFilter, companies).length > 0;
  });

  return (
    <div className="p-6 lg:p-8 space-y-6">
      {saveError && <p role="alert" className="text-rose-400">{saveError}</p>}
      {clearStatus && <p role="status" className="text-success">{clearStatus}</p>}
      {copyStatus && <p role="status" className="text-slate-200">{copyStatus}</p>}
      {/* 1. Header & Summary Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 pb-4 border-b border-white/[0.06]">
        <div>
          <h1 className="text-xl lg:text-2xl font-semibold text-white tracking-tight">
            Pipeline Comercial
          </h1>
          <p className="text-sm text-slate-400 mt-1">
            Gestão visual do funil de vendas e próximos passos com os clientes.
          </p>
        </div>

        {/* Clean Metrics Summary */}
        <div className="flex flex-wrap items-center gap-3">
          <div className="px-3.5 py-2 rounded-lg bg-white/[0.02] border border-white/[0.06]">
            <span className="text-[10px] text-slate-400 uppercase tracking-wider block">Total no Funil</span>
            <span className="text-sm font-semibold text-white">R$ {totalPipeline.toLocaleString('pt-BR')}</span>
            <span className="text-[11px] text-slate-400 ml-1">({opportunities.length} deals)</span>
          </div>

          <div className="px-3.5 py-2 rounded-lg bg-white/[0.02] border border-white/[0.06]">
            <span className="text-[10px] text-slate-400 uppercase tracking-wider block">Ponderado</span>
            <span className="text-sm font-semibold text-cyan-400">R$ {weightedValue.toLocaleString('pt-BR')}</span>
            <span className="text-[11px] text-slate-400 ml-1">({weightedPercent}%)</span>
          </div>

          <div className="px-3.5 py-2 rounded-lg bg-white/[0.02] border border-white/[0.06]">
            <span className="text-[10px] text-slate-400 uppercase tracking-wider block">Conversão</span>
            <span className="text-sm font-semibold text-emerald-400">{conversionRate}%</span>
            <span className="text-[11px] text-slate-400 ml-1">({closedWonCount} ganhos)</span>
          </div>
        </div>
      </div>

      {/* 2. Control Toolbar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
        <div className="flex items-center gap-2 flex-1 max-w-md">
          <div className="relative w-full">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Buscar por empresa, oferta ou decisor..."
              className="w-full h-8 pl-8 pr-3 bg-white/[0.03] border border-white/[0.06] rounded-lg text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-white/[0.15] transition-colors"
            />
          </div>

          <select
            value={segmentFilter}
            onChange={(e) => setSegmentFilter(e.target.value)}
            className="h-8 px-2.5 bg-white/[0.03] border border-white/[0.06] rounded-lg text-xs text-slate-300 focus:outline-none cursor-pointer"
          >
            <option value="ALL">Todos os nichos</option>
            <option value="ESTETICA">Estética</option>
            <option value="ODONTOLOGIA">Odontologia</option>
            <option value="ADVOCACIA">Advocacia</option>
          </select>
        </div>

        <button
          onClick={() => setIsNewOppModalOpen(true)}
          className="h-8 px-3.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          type="button"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Nova Oportunidade</span>
        </button>
      </div>

      {/* 3. Horizontal Kanban Board */}
      <div className="w-full overflow-x-auto pb-4">
        <div className="flex items-start gap-3 min-w-max">
          {columns.map((col) => {
            const colOpps = filteredOpps.filter((o) => {
              const stage = canonicalStage(o.stage);
              if (col.id === 'QUALIFICADO') return stage === 'QUALIFICADO' || stage === 'LEAD_NOVO';
              if (col.id === 'ANALISE_AGENDADA') return stage === 'ANALISE_AGENDADA' || stage === 'REUNIAO_AGENDADA';
              if (col.id === 'ANALISE_REALIZADA') return stage === 'ANALISE_REALIZADA' || stage === 'DIAGNOSTICO_GERADO';
              if (col.id === 'NEGOCIACAO') return stage === 'NEGOCIACAO' || stage === 'ABORDADO_WHATSAPP' || stage === 'ABORDADO_EMAIL';
              if (col.id === 'FECHADO_GANHO') return stage === 'FECHADO_GANHO' || stage === 'FECHADO';
              return stage === col.id;
            });
            const colTotal = colOpps.reduce((acc, o) => acc + (o.estimatedValue || 0), 0);

            return (
              <div
                key={col.id}
                className="w-72 bg-white/[0.015] border border-white/[0.05] rounded-xl p-3 flex flex-col gap-2.5 shrink-0"
              >
                {/* Column Header */}
                <div className="flex items-center justify-between pb-2 border-b border-white/[0.04]">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-semibold text-white">{col.title}</span>
                    <span className="px-1.5 py-0.5 rounded bg-white/[0.05] text-[10px] text-slate-400 font-medium">
                      {colOpps.length}
                    </span>
                  </div>
                  {col.id === 'FECHADO_GANHO' ? (
                    <Lock className="w-3.5 h-3.5 text-slate-500" />
                  ) : (
                    <button
                      onClick={() => {
                        setNewStage(col.id);
                        setIsNewOppModalOpen(true);
                      }}
                      className="p-1 hover:bg-white/[0.06] rounded text-slate-500 hover:text-white transition-colors"
                      title="Adicionar nesta etapa"
                    >
                      <Plus className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
                {col.id === 'QUALIFICADO' && canClearQualified && (
                  <button
                    type="button"
                    onClick={clearQualified}
                    disabled={clearingQualified || qualifiedCount === 0}
                    className="min-h-10 self-start rounded-md px-2 text-xs font-medium text-error hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:text-muted-foreground disabled:opacity-60"
                  >
                    {clearingQualified ? 'Limpando…' : 'Limpar qualificados'}
                  </button>
                )}

                <div className="flex items-center justify-between text-[11px] text-slate-400 px-0.5">
                  <span>Subtotal</span>
                  <span className={`font-medium ${col.id === 'FECHADO_GANHO' ? 'text-emerald-400' : 'text-slate-200'}`}>
                    R$ {colTotal.toLocaleString('pt-BR')}
                  </span>
                </div>

                {/* Cards Container */}
                <div className="flex flex-col gap-2 min-h-[420px]">
                  {colOpps.length === 0 ? (
                    <div className="py-12 px-2 text-center text-xs text-slate-400 flex flex-col items-center justify-center my-auto">
                      <span>Nenhum deal nesta etapa</span>
                    </div>
                  ) : (
                    colOpps.map((opp) => {
                      const isDelayed = Boolean(opp.nextActionDate && new Date(opp.nextActionDate).getTime() < Date.now());
                      const lead = leads.find(item => item.id === opp.leadId);
                      const analysis = lead?.analysis;
                      const whatsappLink = analysis?.linkWhatsApp && /^https:\/\/wa\.me\/[1-9]\d*(?:\?text=[^#]*)?$/.test(analysis.linkWhatsApp)
                        ? analysis.linkWhatsApp : null;
                      return (
                        <div
                          key={opp.id}
                          className="p-3 rounded-lg bg-white/[0.02] border border-white/[0.05] hover:border-white/[0.12] transition-colors flex flex-col gap-2 group"
                        >
                          {/* Company Name & Urgent Badge */}
                          <div className="flex items-start justify-between gap-1">
                            <span className="text-xs font-medium text-white truncate">
                              {opp.companyName}
                            </span>
                            {isDelayed && (
                              <span className="text-[10px] text-amber-400 bg-amber-400/10 px-1.5 py-0.2 rounded font-medium shrink-0">
                                Atrasado
                              </span>
                            )}
                          </div>

                          {/* Offer Title */}
                          <div className="text-[11px] text-slate-400 truncate">
                            {opp.title}
                          </div>

                          {/* Value & Decisor */}
                          <div className="flex items-center justify-between pt-1 border-t border-white/[0.04] text-xs">
                            <span className={`font-semibold ${col.id === 'FECHADO_GANHO' ? 'text-emerald-400' : 'text-white'}`}>
                              R$ {opp.estimatedValue.toLocaleString('pt-BR')}
                            </span>
                            <span className="text-[11px] text-slate-400 truncate max-w-[110px]">
                              {opp.decisorName || 'Decisor'}
                            </span>
                          </div>

                          {/* Next Action Box */}
                          {col.id !== 'FECHADO_GANHO' && opp.nextAction && (
                            <div className="px-2 py-1.5 rounded bg-white/[0.02] border border-white/[0.03] text-[11px] text-slate-400 flex items-center gap-1.5 truncate">
                              <Clock className="w-3 h-3 text-slate-500 shrink-0" />
                              <span className="truncate">{opp.nextAction}</span>
                            </div>
                          )}

                          {/* Card Footer: Stage Advance Dropdown */}
                          <a className="text-xs text-cyan-300 underline focus-visible:ring-2 focus-visible:ring-cyan-400" href={`/propostas?leadId=${encodeURIComponent(opp.leadId || '')}&opportunityId=${encodeURIComponent(opp.id)}`}>Diagnóstico e rascunhos de proposta</a>
                          {analysis && (analysis.textoAbordagem || whatsappLink) && (
                            <div className="flex flex-col gap-2 text-xs text-slate-200">
                              {analysis.textoAbordagem && <>
                                <p className="whitespace-pre-wrap">{analysis.textoAbordagem}</p>
                                <button type="button" onClick={() => copyText(analysis.textoAbordagem!)} className="rounded border border-slate-500 p-2 text-left focus-visible:ring-2 focus-visible:ring-offset-2">Copiar texto</button>
                              </>}
                              {whatsappLink && <a href={whatsappLink} target="_blank" rel="noopener noreferrer" className="rounded border border-slate-500 p-2 focus-visible:ring-2 focus-visible:ring-offset-2">Abrir WhatsApp</a>}
                              {lead && lead.status !== 'ABORDADO_WHATSAPP' && <button type="button" onClick={() => setPendingLeadId(lead.id)} className="rounded border border-slate-500 p-2 text-left focus-visible:ring-2 focus-visible:ring-offset-2">Confirmar envio</button>}
                            </div>
                          )}
                          {col.id !== 'FECHADO_GANHO' && (
                            <div className="flex items-center justify-between pt-1 text-[11px]">
                              <select
                                value={canonicalStage(opp.stage)}
                                onChange={(e) => handleStageChangeInitiate(opp.id, e.target.value)}
                                className="bg-white/[0.04] border border-white/[0.06] rounded px-1.5 py-0.5 text-[10px] text-cyan-400 focus:outline-none cursor-pointer"
                              >
                                <option value="QUALIFICADO">Mover: Qualificado</option>
                                <option value="ANALISE_AGENDADA">Mover: Análise</option>
                                <option value="ANALISE_REALIZADA">Mover: Diagnóstico</option>
                                <option value="PROPOSTA_ENVIADA">Mover: Proposta</option>
                                <option value="NEGOCIACAO">Mover: Negociação</option>
                                <option value="FECHADO_GANHO">Mover: Fechado ✓</option>
                                <option value="FECHADO_PERDIDO">Mover: Perdido</option>
                              </select>

                              <div
                                className="w-5 h-5 rounded-full bg-white/[0.06] text-slate-300 flex items-center justify-center text-[9px] font-medium"
                                title={`Responsável: ${opp.ownerName}`}
                              >
                                DL
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {pendingLeadId && <div role="dialog" aria-modal="true" aria-labelledby="confirm-send-title" className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4">
        <div className="rounded-xl border border-slate-500 bg-slate-900 p-5 text-slate-100 space-y-4 max-w-md">
          <h2 id="confirm-send-title" className="font-semibold">Confirmar envio pelo WhatsApp</h2>
          <p>Confirme somente após enviar manualmente a mensagem. Copiar o texto ou abrir o WhatsApp não comprova o envio.</p>
          <div className="flex gap-2">
            <button type="button" disabled={confirmingSend} onClick={() => setPendingLeadId(null)} className="rounded border border-slate-500 p-2 focus-visible:ring-2 focus-visible:ring-offset-2">Cancelar</button>
            <button type="button" disabled={confirmingSend} onClick={confirmSend} className="rounded bg-cyan-500 p-2 text-slate-950 focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50">Sim, confirmar envio</button>
          </div>
        </div>
      </div>}

      {/* Mandatory Next Action Modal */}
      {pendingMove && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#0E1422] border border-white/[0.08] w-full max-w-md rounded-xl p-5 shadow-2xl space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-white">
                Próximo Passo Obrigatório
              </h3>
              <p className="text-xs text-slate-400 mt-1">
                Defina o compromisso e a data limite para esta oportunidade não esfriar.
              </p>
            </div>

            <form onSubmit={handleConfirmNextAction} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">Qual a próxima ação?</label>
                <input
                  type="text"
                  required
                  value={nextActionText}
                  onChange={(e) => setNextActionText(e.target.value)}
                  placeholder="Ex: Apresentar Proposta Comercial / Follow-up"
                  className="w-full bg-white/[0.03] border border-white/[0.08] rounded-lg px-3 py-2 text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">Data Limite da Ação</label>
                <input
                  type="date"
                  required
                  value={nextActionDate}
                  onChange={(e) => setNextActionDate(e.target.value)}
                  className="w-full bg-white/[0.03] border border-white/[0.08] rounded-lg px-3 py-2 text-white focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setPendingMove(null)}
                  className="px-3 py-1.5 text-slate-400 hover:text-white rounded-lg text-xs font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold rounded-lg text-xs transition-colors"
                >
                  Confirmar Avanço
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* New Opportunity Modal */}
      {isNewOppModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#0E1422] border border-white/[0.08] w-full max-w-md rounded-xl p-5 shadow-2xl space-y-4">
            <div>
              <h3 className="text-sm font-semibold text-white">Nova Oportunidade</h3>
              <p className="text-xs text-slate-400 mt-0.5">Cadastrar oportunidade no pipeline</p>
            </div>

            <form onSubmit={handleCreateOpportunity} className="space-y-3 text-xs">
              <div>
                <label className="block text-slate-300 font-medium mb-1">Empresa</label>
                <input
                  type="text"
                  required
                  value={newCompany}
                  onChange={(e) => setNewCompany(e.target.value)}
                  placeholder="Ex: Prime Odontologia"
                  className="w-full bg-white/[0.03] border border-white/[0.08] rounded-lg px-3 py-2 text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div>
                <label className="block text-slate-300 font-medium mb-1">Título da Oferta</label>
                <input
                  type="text"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="Presença Própria (Setup + SEO Local)"
                  className="w-full bg-white/[0.03] border border-white/[0.08] rounded-lg px-3 py-2 text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Decisor</label>
                  <input
                    type="text"
                    value={newDecisor}
                    onChange={(e) => setNewDecisor(e.target.value)}
                    placeholder="Dr. Fernando"
                    className="w-full bg-white/[0.03] border border-white/[0.08] rounded-lg px-3 py-2 text-white placeholder:text-slate-500 focus:outline-none focus:border-cyan-400"
                  />
                </div>
                <div>
                  <label className="block text-slate-300 font-medium mb-1">Valor (R$)</label>
                  <input
                    type="number"
                    value={newValue}
                    onChange={(e) => setNewValue(Number(e.target.value))}
                    className="w-full bg-white/[0.03] border border-white/[0.08] rounded-lg px-3 py-2 text-white focus:outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-white/[0.06]">
                <button
                  type="button"
                  onClick={() => setIsNewOppModalOpen(false)}
                  className="px-3 py-1.5 text-slate-400 hover:text-white rounded-lg text-xs font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold rounded-lg text-xs transition-colors"
                >
                  Criar Oportunidade
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
