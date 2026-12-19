import React, { useState, useEffect, useMemo } from 'react';
import {
  History,
  X,
  Search,
  Calendar,
  DollarSign,
  CheckCircle2,
  CreditCard,
  Users,
  Building2,
  Trash2,
  Pencil,
  Check,
} from 'lucide-react';
import { apiGetPayoutHistory, apiDeletePayoutPayment, apiUpdatePayoutPayment } from '../utils/api';
import { formatFinancialMonthLabel } from '../utils/collaboratorFinance';
import { confirmDialog, alertDialog } from '../utils/dialog';
import PaginationBar, { usePagination } from './PaginationBar';

function formatBRL(v) {
  return (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatDateTimeBR(dtStr) {
  if (!dtStr) return '--';
  try {
    const normalized = String(dtStr).includes(' ') && !String(dtStr).includes('T')
      ? String(dtStr).replace(' ', 'T')
      : String(dtStr);
    const d = new Date(normalized);
    if (Number.isNaN(d.getTime())) return dtStr;
    return d.toLocaleString('pt-BR');
  } catch {
    return dtStr;
  }
}

export default function PaymentHistoryModal({
  isOpen = false,
  mode = 'admin', // 'admin' | 'collaborator'
  initialMonth = 'all',
  collaboratorName = '',
  onClose = () => {},
  onPaymentCancelled = null,
}) {
  const isAdminMode = mode === 'admin';
  const [records, setRecords] = useState([]);
  const [availableMonths, setAvailableMonths] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [cancellingId, setCancellingId] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [editAmount, setEditAmount] = useState('');
  const [editMethod, setEditMethod] = useState('PIX');
  const [editNote, setEditNote] = useState('');
  const [isSavingEdit, setIsSavingEdit] = useState(false);

  const [monthFilter, setMonthFilter] = useState(initialMonth || 'all');
  const [companyFilter, setCompanyFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;
    setIsLoading(true);
    apiGetPayoutHistory({ month: 'all', scope: isAdminMode ? 'all' : 'self' })
      .then((res) => {
        if (cancelled) return;
        if (res && res.success) {
          setRecords(Array.isArray(res.history) ? res.history : []);
          setAvailableMonths(Array.isArray(res.summary?.months) ? res.summary.months : []);
        }
      })
      .catch((err) => {
        console.error('Erro ao carregar histórico de pagamentos:', err);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen]);

  const filteredRecords = useMemo(() => {
    return records.filter((rec) => {
      if (monthFilter !== 'all' && rec.monthKey !== monthFilter) return false;
      if (isAdminMode && companyFilter !== 'all') {
        const comp = String(rec.memberCompany || '').toLowerCase();
        const isPrint = comp.includes('print');
        if (companyFilter === 'Mega Print' && !isPrint) return false;
        if (companyFilter === 'MegaFilmes' && isPrint) return false;
      }
      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        const hay = `${rec.memberName || ''} ${rec.memberRole || ''} ${rec.method || ''} ${rec.note || ''} ${rec.paidBy || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [records, monthFilter, companyFilter, searchTerm, isAdminMode]);

  const historyPagination = usePagination(filteredRecords, {
    defaultPageSize: 50,
    storageKey: 'payout_history_modal',
  });

  const filteredSummary = useMemo(() => {
    const totalPaid = filteredRecords.reduce((acc, r) => acc + (Number(r.amount) || 0), 0);
    const uniqueMembers = new Set(filteredRecords.map((r) => String(r.memberId))).size;
    const uniqueMonths = new Set(filteredRecords.map((r) => r.monthKey)).size;
    return {
      count: filteredRecords.length,
      totalPaid: Number(totalPaid.toFixed(2)),
      uniqueMembers,
      uniqueMonths,
    };
  }, [filteredRecords]);

  const startEditPayment = (rec) => {
    setEditingId(rec.id);
    setEditAmount(String(Number(rec.amount || 0).toFixed(2)));
    setEditMethod(rec.method || 'PIX');
    setEditNote(rec.note || '');
  };

  const handleSaveEditPayment = async (rec) => {
    const parsed = Number(String(editAmount || '').replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      await alertDialog({
        title: 'Valor Inválido',
        message: 'Informe um valor maior que R$ 0,00.',
        variant: 'warning',
      });
      return;
    }

    setIsSavingEdit(true);
    try {
      const res = await apiUpdatePayoutPayment({
        monthKey: rec.monthKey,
        memberId: rec.memberId,
        paymentId: rec.id,
        amount: Number(parsed.toFixed(2)),
        method: editMethod || 'PIX',
        note: editNote.trim(),
      });
      if (res && res.success) {
        const newId = res.payment?.id || rec.id;
        setRecords((prev) =>
          prev.map((item) =>
            item.id === rec.id
              ? {
                  ...item,
                  id: newId,
                  amount: Number(parsed.toFixed(2)),
                  method: editMethod || 'PIX',
                  note: editNote.trim(),
                }
              : item
          )
        );
        if (typeof onPaymentCancelled === 'function' && res.closure) {
          onPaymentCancelled(rec.monthKey, rec.memberId, res.closure);
        }
        setEditingId(null);
      } else {
        await alertDialog({
          title: 'Erro ao Salvar',
          message: res?.error || 'Não foi possível atualizar este lançamento.',
          variant: 'danger',
        });
      }
    } catch {
      await alertDialog({
        title: 'Erro',
        message: 'Falha de comunicação ao atualizar o lançamento.',
        variant: 'danger',
      });
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleCancelPayment = async (rec) => {
    if (!isAdminMode || !rec) return;
    const ok = await confirmDialog({
      title: 'Cancelar / Estornar Lançamento',
      message: `Cancelar o pagamento de ${formatBRL(rec.amount)} para ${rec.memberName} (${formatFinancialMonthLabel(rec.monthKey)})?`,
      description: 'O lançamento será removido do histórico e o saldo a receber do colaborador será recalculado imediatamente.',
      variant: 'danger',
      confirmText: 'Sim, Cancelar Lançamento',
      cancelText: 'Voltar',
    });
    if (!ok) return;

    setCancellingId(rec.id);
    try {
      const res = await apiDeletePayoutPayment({
        monthKey: rec.monthKey,
        memberId: rec.memberId,
        paymentId: rec.id,
      });
      if (res && res.success) {
        setRecords((prev) => prev.filter((item) => item.id !== rec.id));
        if (typeof onPaymentCancelled === 'function') {
          onPaymentCancelled(rec.monthKey, rec.memberId, res.closure);
        }
        await alertDialog({
          title: 'Lançamento Cancelado',
          message: `Pagamento de ${formatBRL(rec.amount)} para ${rec.memberName} estornado com sucesso.`,
          variant: 'success',
        });
      } else {
        await alertDialog({
          title: 'Erro ao Cancelar',
          message: res?.error || 'Não foi possível cancelar este lançamento.',
          variant: 'danger',
        });
      }
    } catch (err) {
      await alertDialog({
        title: 'Erro',
        message: 'Falha de comunicação ao cancelar o lançamento.',
        variant: 'danger',
      });
    } finally {
      setCancellingId(null);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="modal-overlay" style={{ zIndex: 1360 }}>
      <div className="phm-modal" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="phm-header">
          <div>
            <span className="phm-eyebrow">
              <History size={12} />{' '}
              {isAdminMode ? 'HISTÓRICO GERAL DE PAGAMENTOS • DIRETORIA' : 'MEU HISTÓRICO DE PAGAMENTOS RECEBIDOS'}
            </span>
            <h3>
              {isAdminMode
                ? '📜 Histórico de Pagamentos da Equipe'
                : `💰 Pagamentos Recebidos${collaboratorName ? ` — ${collaboratorName}` : ''}`}
            </h3>
          </div>
          <button type="button" className="phm-close" onClick={onClose} title="Fechar">
            <X size={18} />
          </button>
        </div>

        {/* KPIs */}
        <div className="phm-kpi-grid">
          <div className="phm-kpi is-emerald">
            <span>{isAdminMode ? 'Total Pago (Filtro)' : 'Total Recebido'}</span>
            <strong>{formatBRL(filteredSummary.totalPaid)}</strong>
          </div>
          <div className="phm-kpi is-cyan">
            <span>Pagamentos Registrados</span>
            <strong>{filteredSummary.count} lançamento(s)</strong>
          </div>
          <div className="phm-kpi is-amber">
            <span>{isAdminMode ? 'Colaboradores Pagos' : 'Competências Pagas'}</span>
            <strong>
              {isAdminMode
                ? `${filteredSummary.uniqueMembers} colaborador(es)`
                : `${filteredSummary.uniqueMonths} mês(es)`}
            </strong>
          </div>
        </div>

        {/* Filtros */}
        <div className="phm-filters">
          <div className="phm-filter-item">
            <Calendar size={14} />
            <select value={monthFilter} onChange={(e) => setMonthFilter(e.target.value)}>
              <option value="all">Todas as Competências</option>
              {availableMonths.map((mk) => (
                <option key={mk} value={mk}>
                  {formatFinancialMonthLabel(mk)}
                </option>
              ))}
            </select>
          </div>

          {isAdminMode && (
            <div className="phm-filter-item">
              <Building2 size={14} />
              <select value={companyFilter} onChange={(e) => setCompanyFilter(e.target.value)}>
                <option value="all">Todas as Empresas</option>
                <option value="MegaFilmes">MegaFilmes</option>
                <option value="Mega Print">Mega Print</option>
              </select>
            </div>
          )}

          <div className="phm-filter-item phm-search-wrap">
            <Search size={14} />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder={isAdminMode ? 'Buscar colaborador, PIX ou observação...' : 'Buscar por forma de pagamento ou observação...'}
            />
            {searchTerm && (
              <button type="button" className="phm-clear-search" onClick={() => setSearchTerm('')}>
                <X size={12} />
              </button>
            )}
          </div>
        </div>

        {/* Lista Cronológica de Pagamentos */}
        <div className="phm-list-wrap">
          {isLoading ? (
            <div className="phm-empty">Carregando histórico de pagamentos...</div>
          ) : filteredRecords.length === 0 ? (
            <div className="phm-empty">
              <DollarSign size={32} style={{ opacity: 0.4, marginBottom: 6 }} />
              <p>Nenhum pagamento registrado encontrado para os filtros selecionados.</p>
            </div>
          ) : (
            <>
            <div className="phm-list">
              {historyPagination.paginatedItems.map((rec) => {
                const isPrint = String(rec.memberCompany || '').toLowerCase().includes('print');
                return (
                  <div key={rec.id} className="phm-row">
                    <div className="phm-row-left">
                      {isAdminMode && (
                        <div className="phm-avatar">
                          {rec.memberPhoto ? (
                            <img src={rec.memberPhoto} alt={rec.memberName} />
                          ) : (
                            <span>{(rec.memberName || 'C').slice(0, 2).toUpperCase()}</span>
                          )}
                        </div>
                      )}
                      <div className="phm-row-info">
                        <div className="phm-row-title">
                          {isAdminMode ? (
                            <>
                              <strong>{rec.memberName}</strong>
                              <span className={`phm-comp-pill ${isPrint ? 'is-print' : 'is-filmes'}`}>
                                {isPrint ? 'Mega Print' : 'MegaFilmes'}
                              </span>
                            </>
                          ) : (
                            <strong>Folha {formatFinancialMonthLabel(rec.monthKey)}</strong>
                          )}
                          <span className={`phm-type-pill ${rec.isPartial ? 'is-partial' : 'is-full'}`}>
                            {rec.isPartial ? '💠 Parcial' : <><CheckCircle2 size={10} /> Quitado</>}
                          </span>
                          <span className="phm-method-pill">
                            <CreditCard size={10} /> {rec.method || 'PIX'}
                          </span>
                        </div>

                        <div className="phm-row-meta">
                          <span>📅 {formatDateTimeBR(rec.paidAt)}</span>
                          {isAdminMode && (
                            <span>• Competência: <strong>{formatFinancialMonthLabel(rec.monthKey)}</strong></span>
                          )}
                          {rec.paidBy && <span>• Registrado por {rec.paidBy}</span>}
                        </div>

                        {rec.note && editingId !== rec.id && <div className="phm-row-note">📝 {rec.note}</div>}

                        {isAdminMode && editingId === rec.id && (
                          <div
                            style={{
                              marginTop: '8px',
                              padding: '8px 10px',
                              borderRadius: '8px',
                              background: 'rgba(15, 23, 42, 0.72)',
                              border: '1px solid rgba(56, 189, 248, 0.35)',
                              display: 'flex',
                              flexWrap: 'wrap',
                              alignItems: 'center',
                              gap: '6px',
                            }}
                          >
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={editAmount}
                              onChange={(e) => setEditAmount(e.target.value)}
                              placeholder="Valor (R$)"
                              style={{
                                width: '105px',
                                padding: '5px 8px',
                                borderRadius: '6px',
                                background: 'rgba(2, 6, 23, 0.85)',
                                border: '1px solid rgba(148, 163, 184, 0.3)',
                                color: '#f8fafc',
                                fontSize: '0.78rem',
                                fontWeight: 700,
                              }}
                            />
                            <select
                              value={editMethod}
                              onChange={(e) => setEditMethod(e.target.value)}
                              style={{
                                padding: '5px 8px',
                                borderRadius: '6px',
                                background: 'rgba(2, 6, 23, 0.85)',
                                border: '1px solid rgba(148, 163, 184, 0.3)',
                                color: '#f8fafc',
                                fontSize: '0.76rem',
                                fontWeight: 600,
                              }}
                            >
                              <option value="PIX">PIX</option>
                              <option value="Transferência">Transferência</option>
                              <option value="Dinheiro">Dinheiro</option>
                              <option value="Outro">Outro</option>
                            </select>
                            <input
                              type="text"
                              value={editNote}
                              onChange={(e) => setEditNote(e.target.value)}
                              placeholder="Observação..."
                              style={{
                                flex: '1 1 140px',
                                padding: '5px 8px',
                                borderRadius: '6px',
                                background: 'rgba(2, 6, 23, 0.85)',
                                border: '1px solid rgba(148, 163, 184, 0.3)',
                                color: '#f8fafc',
                                fontSize: '0.76rem',
                              }}
                            />
                            <button
                              type="button"
                              disabled={isSavingEdit}
                              onClick={() => handleSaveEditPayment(rec)}
                              title="Salvar alteração"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px',
                                padding: '5px 9px',
                                borderRadius: '6px',
                                border: '1px solid rgba(16, 185, 129, 0.55)',
                                background: 'rgba(16, 185, 129, 0.2)',
                                color: '#6ee7b7',
                                fontSize: '0.74rem',
                                fontWeight: 700,
                                cursor: isSavingEdit ? 'wait' : 'pointer',
                              }}
                            >
                              <Check size={13} />
                              <span>{isSavingEdit ? 'Salvando...' : 'Salvar'}</span>
                            </button>
                            <button
                              type="button"
                              disabled={isSavingEdit}
                              onClick={() => setEditingId(null)}
                              title="Cancelar edição"
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                width: '26px',
                                height: '26px',
                                borderRadius: '6px',
                                border: '1px solid rgba(148, 163, 184, 0.3)',
                                background: 'rgba(255, 255, 255, 0.05)',
                                color: '#94a3b8',
                                cursor: 'pointer',
                              }}
                            >
                              <X size={13} />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="phm-row-val" style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <strong>{formatBRL(rec.amount)}</strong>
                      {isAdminMode && (
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '5px' }}>
                          <button
                            type="button"
                            disabled={isSavingEdit || cancellingId === rec.id}
                            onClick={() => (editingId === rec.id ? setEditingId(null) : startEditPayment(rec))}
                            title="Editar lançamento"
                            aria-label="Editar lançamento"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              width: '28px',
                              height: '28px',
                              padding: 0,
                              borderRadius: '7px',
                              border: '1px solid rgba(56, 189, 248, 0.4)',
                              background: editingId === rec.id ? 'rgba(56, 189, 248, 0.24)' : 'rgba(56, 189, 248, 0.1)',
                              color: '#7dd3fc',
                              cursor: 'pointer',
                              flexShrink: 0,
                            }}
                          >
                            <Pencil size={13} />
                          </button>
                          <button
                            type="button"
                            disabled={cancellingId === rec.id || isSavingEdit}
                            onClick={() => handleCancelPayment(rec)}
                            title="Cancelar / estornar lançamento"
                            aria-label="Cancelar / estornar lançamento"
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              width: '28px',
                              height: '28px',
                              padding: 0,
                              borderRadius: '7px',
                              border: '1px solid rgba(244, 63, 94, 0.45)',
                              background: 'rgba(244, 63, 94, 0.12)',
                              color: '#fda4af',
                              cursor: cancellingId === rec.id ? 'wait' : 'pointer',
                              flexShrink: 0,
                            }}
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
            <PaginationBar
              page={historyPagination.page}
              totalPages={historyPagination.totalPages}
              totalItems={historyPagination.totalItems}
              pageSize={historyPagination.pageSize}
              startIndex={historyPagination.startIndex}
              endIndex={historyPagination.endIndex}
              onPageChange={historyPagination.setPage}
              onPageSizeChange={historyPagination.setPageSize}
              itemLabel="pagamentos"
              compact
            />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
