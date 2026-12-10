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
} from 'lucide-react';
import { apiGetPayoutHistory } from '../utils/api';
import { formatFinancialMonthLabel } from '../utils/collaboratorFinance';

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
}) {
  const isAdminMode = mode === 'admin';
  const [records, setRecords] = useState([]);
  const [availableMonths, setAvailableMonths] = useState([]);
  const [isLoading, setIsLoading] = useState(false);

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

  if (!isOpen) return null;

  return (
    <div className="modal-overlay" onClick={onClose} style={{ zIndex: 1360 }}>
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
            <div className="phm-list">
              {filteredRecords.map((rec) => {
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

                        {rec.note && <div className="phm-row-note">📝 {rec.note}</div>}
                      </div>
                    </div>

                    <div className="phm-row-val">
                      <strong>{formatBRL(rec.amount)}</strong>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
