import React, { useState, useMemo, useEffect } from 'react';
import {
  X,
  DollarSign,
  CheckCircle2,
  CreditCard,
  Calendar,
  User,
  Phone,
  MapPin,
  FileText,
  Package,
  Plus,
  Trash2,
  Save,
  Clock,
  Flame,
  Server,
  History,
  Edit3,
  AlertCircle,
  Check,
} from 'lucide-react';
import { apiUpdateSaleStatus } from '../utils/api';
import { alertDialog, confirmDialog } from '../utils/dialog';
import { formatPhoneBR, formatCpfCnpj } from '../utils/rentalsData';
import './MegaPrintEditSaleModal.css';

const PAYMENT_METHODS = [
  'Pix',
  'Dinheiro',
  'Cartão de Crédito',
  'Cartão de Débito',
  'Transferência Bancária',
  'Boleto Faturado',
  '50% de Entrada + 50% na Entrega',
];

const PRODUCTION_STAGES = [
  { value: 'Aguardando Arte', label: '🎨 Aguardando Arte / Arquivo' },
  { value: 'Em Produção', label: '🖨️ Em Produção / Impressão' },
  { value: 'Acabamento', label: '✂️ Acabamento / Refile / Ilhós' },
  { value: 'Pronto para Retirada', label: '📦 Pronto para Retirada' },
  { value: 'Entregue', label: '✅ Entregue / Concluído' },
];

function formatBRL(v) {
  return (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatDateBR(dateStr) {
  if (!dateStr) return '—';
  const clean = String(dateStr).split('T')[0].split(' ')[0];
  const parts = clean.split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return dateStr;
}

function getTodayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export default function MegaPrintEditSaleModal({
  sale,
  company = 'megaprint',
  catalogItems = [],
  initialTab = 'payment', // 'payment' | 'details' | 'items'
  onClose,
  onUpdated,
}) {
  const [liveSale, setLiveSale] = useState(sale);
  const [activeTab, setActiveTab] = useState(initialTab || 'payment');
  const [isSavingSale, setIsSavingSale] = useState(false);
  const [isSavingPayment, setIsSavingPayment] = useState(false);
  const [deletingPayId, setDeletingPayId] = useState(null);

  // Formulário de dados da O.S.
  const [form, setForm] = useState(() => ({
    client_name: sale?.client_name || '',
    client_phone: sale?.client_phone || '',
    client_document: sale?.client_document || '',
    client_email: sale?.client_email || '',
    client_address: sale?.client_address || '',
    sale_date: sale?.sale_date ? String(sale.sale_date).split('T')[0] : getTodayIso(),
    production_start_date: (sale?.production_start_date || sale?.sale_date)
      ? String(sale.production_start_date || sale.sale_date).split('T')[0]
      : getTodayIso(),
    delivery_date: sale?.delivery_date ? String(sale.delivery_date).split('T')[0] : '',
    delivery_deadline: sale?.delivery_deadline || '',
    production_priority: String(sale?.production_priority || 'normal').toLowerCase(),
    production_status: sale?.production_status || 'Aguardando Arte',
    payment_method: sale?.payment_method || 'Pix',
    server_link: sale?.server_link || '',
    production_notes: sale?.production_notes || '',
    notes: sale?.notes || '',
  }));

  // Itens editáveis da O.S.
  const [itemsList, setItemsList] = useState(() => {
    const raw = Array.isArray(sale?.items) ? sale.items : [];
    return raw.map((it, idx) => ({
      _key: `it-${idx}-${Date.now()}`,
      item_id: it.item_id || '',
      name: it.name || '',
      category: it.category || '',
      calc_type: it.calc_type || 'unit',
      width: it.width ?? '',
      height: it.height ?? '',
      m2: it.m2 ?? '',
      quantity: Number(it.quantity) || 1,
      unit_price: Number(it.unit_price) || 0,
      total: Number(it.total) || (Number(it.unit_price) || 0) * (Number(it.quantity) || 1),
      finishing: it.finishing || '',
    }));
  });
  const [selectedCatalogId, setSelectedCatalogId] = useState('');

  // Formulário de lançamento de novo pagamento / complemento
  const computedItemsTotal = useMemo(() => {
    if (itemsList.length === 0) return Number(liveSale?.total) || 0;
    return Number(
      itemsList
        .reduce((acc, it) => acc + (Number(it.total) || 0), 0)
        .toFixed(2)
    );
  }, [itemsList, liveSale?.total]);

  const currentTotal = itemsList.length > 0 ? computedItemsTotal : (Number(liveSale?.total) || 0);
  const currentPaid = Number(liveSale?.paid_amount) || 0;
  const remainingAmount = Math.max(0, Number((currentTotal - currentPaid).toFixed(2)));
  const computedPayStatus =
    currentTotal > 0 && currentPaid >= currentTotal - 0.009
      ? 'Pago'
      : currentPaid > 0.009
        ? 'Parcial'
        : 'Pendente';

  const [paymentForm, setPaymentForm] = useState(() => ({
    amount: remainingAmount > 0 ? remainingAmount.toFixed(2) : '',
    method: 'Pix',
    date: getTodayIso(),
    note: '',
  }));

  // Ajuste manual opcional do valor total pago
  const [showManualAdjust, setShowManualAdjust] = useState(false);
  const [manualPaidAmount, setManualPaidAmount] = useState(() => String(currentPaid.toFixed(2)));

  useEffect(() => {
    setManualPaidAmount(String(currentPaid.toFixed(2)));
    setPaymentForm((prev) => ({
      ...prev,
      amount: remainingAmount > 0 ? remainingAmount.toFixed(2) : '',
    }));
  }, [currentPaid, remainingAmount]);

  if (!sale || !liveSale) return null;

  const paymentHistory = Array.isArray(liveSale.payment_history) ? liveSale.payment_history : [];

  const syncUpdatedSale = (updated) => {
    if (!updated) return;
    setLiveSale(updated);
    if (typeof onUpdated === 'function') {
      onUpdated(updated);
    }
  };

  // Registrar novo pagamento / complemento
  const handleAddPayment = async (overrideAmount = null, overrideNote = null) => {
    const rawVal = overrideAmount !== null ? overrideAmount : paymentForm.amount;
    const parsedAmt = Number(String(rawVal || '').replace(',', '.'));
    if (!Number.isFinite(parsedAmt) || parsedAmt <= 0) {
      await alertDialog({
        title: 'Valor Inválido',
        message: 'Informe um valor de pagamento maior que R$ 0,00.',
        variant: 'warning',
      });
      return;
    }

    setIsSavingPayment(true);
    try {
      const res = await apiUpdateSaleStatus(
        liveSale.id,
        {
          add_payment: {
            amount: Number(parsedAmt.toFixed(2)),
            method: paymentForm.method || 'Pix',
            date: paymentForm.date || getTodayIso(),
            note:
              overrideNote !== null
                ? overrideNote
                : paymentForm.note.trim() ||
                  (parsedAmt >= remainingAmount - 0.009 && remainingAmount > 0
                    ? 'Quitação do saldo restante'
                    : 'Complemento de pagamento'),
          },
        },
        company
      );

      if (res && res.success) {
        if (res.sale) {
          syncUpdatedSale(res.sale);
        } else {
          const nextPaid = Number((currentPaid + parsedAmt).toFixed(2));
          syncUpdatedSale({
            ...liveSale,
            paid_amount: nextPaid,
            payment_status: nextPaid >= currentTotal - 0.009 ? 'Pago' : 'Parcial',
          });
        }
        setPaymentForm((prev) => ({ ...prev, note: '' }));
        await alertDialog({
          title: 'Pagamento Registrado!',
          message: `Lançamento de ${formatBRL(parsedAmt)} (${paymentForm.method || 'Pix'}) registrado na O.S. #${liveSale.code}.`,
          variant: 'success',
        });
      } else {
        await alertDialog({
          title: 'Erro ao Registrar Pagamento',
          message: res?.error || 'Não foi possível salvar o pagamento.',
          variant: 'danger',
        });
      }
    } catch {
      await alertDialog({
        title: 'Erro de Conexão',
        message: 'Falha ao comunicar com o servidor para registrar o pagamento.',
        variant: 'danger',
      });
    } finally {
      setIsSavingPayment(false);
    }
  };

  // Quitar saldo restante em 1 clique
  const handleQuickPayRemaining = async () => {
    if (remainingAmount <= 0.009) return;
    const ok = await confirmDialog({
      title: 'Quitar Saldo Restante da O.S.',
      message: `Confirmar o recebimento de ${formatBRL(remainingAmount)} via ${paymentForm.method || 'Pix'} para quitar integralmente a O.S. #${liveSale.code}?`,
      confirmText: `Confirmar ${formatBRL(remainingAmount)}`,
      cancelText: 'Cancelar',
      variant: 'success',
    });
    if (!ok) return;
    await handleAddPayment(remainingAmount, paymentForm.note.trim() || 'Quitação integral do saldo restante');
  };

  // Estornar / remover lançamento do histórico de pagamentos da O.S.
  const handleDeletePaymentEntry = async (entry) => {
    const ok = await confirmDialog({
      title: 'Remover Lançamento de Pagamento',
      message: `Deseja estornar o lançamento de ${formatBRL(entry.amount)} (${entry.method || 'Pix'}) da O.S. #${liveSale.code}?`,
      description: 'O total pago e o status financeiro da O.S. serão recalculados imediatamente.',
      confirmText: 'Sim, Estornar',
      cancelText: 'Cancelar',
      variant: 'danger',
    });
    if (!ok) return;

    setDeletingPayId(entry.id);
    try {
      const res = await apiUpdateSaleStatus(
        liveSale.id,
        { delete_payment_id: entry.id },
        company
      );
      if (res && res.success && res.sale) {
        syncUpdatedSale(res.sale);
      } else {
        await alertDialog({
          title: 'Erro',
          message: res?.error || 'Não foi possível estornar o pagamento.',
          variant: 'danger',
        });
      }
    } catch {
      await alertDialog({
        title: 'Erro de Conexão',
        message: 'Falha ao remover o lançamento.',
        variant: 'danger',
      });
    } finally {
      setDeletingPayId(null);
    }
  };

  // Ajuste manual direto do total pago
  const handleSaveManualPaid = async () => {
    const parsed = Number(String(manualPaidAmount || '').replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed < 0) {
      await alertDialog({
        title: 'Valor Inválido',
        message: 'Informe um valor igual ou maior que R$ 0,00.',
        variant: 'warning',
      });
      return;
    }
    setIsSavingPayment(true);
    try {
      const res = await apiUpdateSaleStatus(
        liveSale.id,
        { paid_amount: Number(parsed.toFixed(2)) },
        company
      );
      if (res && res.success && res.sale) {
        syncUpdatedSale(res.sale);
        setShowManualAdjust(false);
        await alertDialog({
          title: 'Total Pago Ajustado',
          message: `Valor pago da O.S. #${liveSale.code} atualizado para ${formatBRL(parsed)}.`,
          variant: 'success',
        });
      }
    } finally {
      setIsSavingPayment(false);
    }
  };

  // Helpers de edição de itens
  const handleItemChange = (key, field, value) => {
    setItemsList((prev) =>
      prev.map((it) => {
        if (it._key !== key) return it;
        const next = { ...it, [field]: value };
        const qty = Math.max(1, Number(next.quantity) || 1);
        const unitPrice = Math.max(0, Number(next.unit_price) || 0);
        if (next.calc_type === 'm2') {
          const w = Number(next.width) || 0;
          const h = Number(next.height) || 0;
          const m2Val = w > 0 && h > 0 ? Number((w * h).toFixed(2)) : Number(next.m2) || 1;
          next.m2 = m2Val;
          next.total = Number((m2Val * unitPrice * qty).toFixed(2));
        } else {
          next.total = Number((unitPrice * qty).toFixed(2));
        }
        return next;
      })
    );
  };

  const handleAddItemFromCatalog = () => {
    if (selectedCatalogId) {
      const found = catalogItems.find((c) => String(c.id) === String(selectedCatalogId));
      if (found) {
        const unitPrice = Number(found.price) || 0;
        const isM2 = found.calc_type === 'm2';
        setItemsList((prev) => [
          ...prev,
          {
            _key: `it-new-${Date.now()}`,
            item_id: found.id,
            name: found.name,
            category: found.category || '',
            calc_type: isM2 ? 'm2' : 'unit',
            width: isM2 ? 1 : '',
            height: isM2 ? 1 : '',
            m2: isM2 ? 1 : '',
            quantity: 1,
            unit_price: unitPrice,
            total: unitPrice,
            finishing: '',
          },
        ]);
        setSelectedCatalogId('');
        return;
      }
    }
    setItemsList((prev) => [
      ...prev,
      {
        _key: `it-custom-${Date.now()}`,
        item_id: '',
        name: 'Novo Item / Serviço',
        category: '',
        calc_type: 'unit',
        width: '',
        height: '',
        m2: '',
        quantity: 1,
        unit_price: 0,
        total: 0,
        finishing: '',
      },
    ]);
  };

  const handleRemoveItem = (key) => {
    setItemsList((prev) => prev.filter((it) => it._key !== key));
  };

  // Salvar alterações gerais da O.S. (Dados + Itens)
  const handleSaveSaleChanges = async (e) => {
    if (e) e.preventDefault();
    if (!form.client_name.trim()) {
      await alertDialog({
        title: 'Campo Obrigatório',
        message: 'Informe o nome do cliente da Ordem de Serviço.',
        variant: 'warning',
      });
      return;
    }

    setIsSavingSale(true);
    try {
      const cleanItems = itemsList
        .filter((it) => String(it.name || '').trim() !== '')
        .map(({ _key, ...rest }) => ({
          ...rest,
          quantity: Number(rest.quantity) || 1,
          unit_price: Number(rest.unit_price) || 0,
          total: Number(rest.total) || 0,
        }));

      const payload = {
        client_name: form.client_name.trim(),
        client_phone: form.client_phone.trim(),
        client_document: form.client_document.trim(),
        client_email: form.client_email.trim(),
        client_address: form.client_address.trim(),
        sale_date: form.sale_date,
        production_start_date: form.production_start_date,
        delivery_date: form.delivery_date,
        delivery_deadline: form.delivery_deadline.trim(),
        production_priority: form.production_priority,
        production_status: form.production_status,
        payment_method: form.payment_method,
        server_link: form.server_link.trim(),
        production_notes: form.production_notes.trim(),
        notes: form.notes.trim(),
      };

      if (cleanItems.length > 0) {
        payload.items = cleanItems;
        payload.total = Number(
          cleanItems.reduce((acc, it) => acc + (Number(it.total) || 0), 0).toFixed(2)
        );
      }

      const res = await apiUpdateSaleStatus(liveSale.id, payload, company);
      if (res && res.success) {
        if (res.sale) {
          syncUpdatedSale(res.sale);
        }
        await alertDialog({
          title: 'Ordem de Serviço Atualizada!',
          message: `As alterações da O.S. #${liveSale.code} foram salvas com sucesso.`,
          variant: 'success',
        });
        onClose();
      } else {
        await alertDialog({
          title: 'Erro ao Salvar',
          message: res?.error || 'Não foi possível salvar as alterações da O.S.',
          variant: 'danger',
        });
      }
    } catch {
      await alertDialog({
        title: 'Erro de Conexão',
        message: 'Falha ao salvar alterações da Ordem de Serviço.',
        variant: 'danger',
      });
    } finally {
      setIsSavingSale(false);
    }
  };

  return (
    <div className="mp-modal-overlay mp-edit-sale-overlay">
      <div className="mp-edit-sale-modal" onClick={(e) => e.stopPropagation()}>
        {/* Cabeçalho */}
        <div className="mp-es-header">
          <div className="mp-es-title-wrap">
            <div className="mp-es-icon-badge">
              <Edit3 size={19} />
            </div>
            <div>
              <div className="mp-es-title-row">
                <h3>Editar O.S. #{liveSale.code}</h3>
                <span
                  className={`mp-badge ${
                    computedPayStatus === 'Pago'
                      ? 'mp-badge-approved'
                      : computedPayStatus === 'Parcial'
                        ? 'mp-badge-pending'
                        : 'mp-badge-expired'
                  }`}
                >
                  {computedPayStatus}
                </span>
              </div>
              <p className="mp-es-subtitle">
                Cliente: <strong>{form.client_name || liveSale.client_name}</strong> • Emissão:{' '}
                {formatDateBR(form.sale_date)}
              </p>
            </div>
          </div>

          <button type="button" className="mp-btn-close" onClick={onClose} title="Fechar">
            <X size={18} />
          </button>
        </div>

        {/* Faixa KPI Financeira da O.S. */}
        <div className="mp-es-kpi-strip">
          <div className="mp-es-kpi is-total">
            <span>Valor Total da O.S.</span>
            <strong>{formatBRL(currentTotal)}</strong>
          </div>
          <div className="mp-es-kpi is-paid">
            <span>Total Recebido</span>
            <strong>{formatBRL(currentPaid)}</strong>
          </div>
          <div className={`mp-es-kpi ${remainingAmount > 0.009 ? 'is-remaining' : 'is-settled'}`}>
            <span>{remainingAmount > 0.009 ? 'Saldo a Receber' : 'Situação'}</span>
            <strong>
              {remainingAmount > 0.009 ? formatBRL(remainingAmount) : '✅ Quitada'}
            </strong>
          </div>
        </div>

        {/* Abas Internas */}
        <div className="mp-es-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'payment'}
            className={`mp-es-tab ${activeTab === 'payment' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('payment')}
          >
            <DollarSign size={15} />
            <span>Pagamentos &amp; Quitação</span>
            {remainingAmount > 0.009 && <span className="mp-es-tab-dot" />}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'details'}
            className={`mp-es-tab ${activeTab === 'details' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('details')}
          >
            <FileText size={15} />
            <span>Dados &amp; Prazos da O.S.</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'items'}
            className={`mp-es-tab ${activeTab === 'items' ? 'is-active' : ''}`}
            onClick={() => setActiveTab('items')}
          >
            <Package size={15} />
            <span>Itens &amp; Valores ({itemsList.length})</span>
          </button>
        </div>

        {/* Corpo com Scroll */}
        <div className="mp-es-body">
          {/* ========================================================== */}
          {/* ABA 1: PAGAMENTOS & COMPLEMENTO / QUITAÇÃO                 */}
          {/* ========================================================== */}
          {activeTab === 'payment' && (
            <div className="mp-es-section-stack">
              {remainingAmount > 0.009 ? (
                <div className="mp-es-card mp-es-pay-card">
                  <div className="mp-es-card-head">
                    <div>
                      <h4>Registrar Novo Pagamento / Complemento</h4>
                      <p>
                        Informe o valor recebido do cliente para completar ou quitar o pagamento desta O.S.
                      </p>
                    </div>
                    <button
                      type="button"
                      className="mp-es-btn-quitar"
                      disabled={isSavingPayment}
                      onClick={handleQuickPayRemaining}
                    >
                      <CheckCircle2 size={15} />
                      <span>Quitar Saldo ({formatBRL(remainingAmount)})</span>
                    </button>
                  </div>

                  <div className="mp-es-grid-3">
                    <div className="mp-es-field">
                      <label>
                        <DollarSign size={12} /> Valor Recebido (R$) *
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        className="mp-es-input is-highlight"
                        value={paymentForm.amount}
                        onChange={(e) =>
                          setPaymentForm((prev) => ({ ...prev, amount: e.target.value }))
                        }
                        placeholder="0,00"
                      />
                    </div>

                    <div className="mp-es-field">
                      <label>
                        <CreditCard size={12} /> Forma de Pagamento
                      </label>
                      <select
                        className="mp-es-input"
                        value={paymentForm.method}
                        onChange={(e) =>
                          setPaymentForm((prev) => ({ ...prev, method: e.target.value }))
                        }
                      >
                        {PAYMENT_METHODS.map((m) => (
                          <option key={m} value={m}>
                            {m}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="mp-es-field">
                      <label>
                        <Calendar size={12} /> Data do Recebimento
                      </label>
                      <input
                        type="date"
                        className="mp-es-input"
                        value={paymentForm.date}
                        onChange={(e) =>
                          setPaymentForm((prev) => ({ ...prev, date: e.target.value }))
                        }
                      />
                    </div>
                  </div>

                  <div className="mp-es-pay-bottom-row">
                    <div className="mp-es-field" style={{ flex: 1 }}>
                      <label>Observação do Pagamento (opcional)</label>
                      <input
                        type="text"
                        className="mp-es-input"
                        value={paymentForm.note}
                        onChange={(e) =>
                          setPaymentForm((prev) => ({ ...prev, note: e.target.value }))
                        }
                        placeholder="Ex: 2ª parcela via Pix, complemento na retirada..."
                      />
                    </div>
                    <button
                      type="button"
                      className="mp-es-btn-primary"
                      disabled={isSavingPayment}
                      onClick={() => handleAddPayment()}
                    >
                      <Check size={15} />
                      <span>{isSavingPayment ? 'Registrando...' : 'Registrar Pagamento'}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="mp-es-settled-banner">
                  <CheckCircle2 size={22} />
                  <div>
                    <strong>Ordem de Serviço 100% Quitada!</strong>
                    <span>
                      Todo o valor de {formatBRL(currentTotal)} já foi recebido. Caso precise corrigir algum lançamento, utilize o histórico ou o ajuste manual abaixo.
                    </span>
                  </div>
                </div>
              )}

              {/* Histórico de Pagamentos da O.S. */}
              <div className="mp-es-card">
                <div className="mp-es-card-head">
                  <h4>
                    <History size={15} /> Histórico de Pagamentos desta O.S. ({paymentHistory.length})
                  </h4>
                  <button
                    type="button"
                    className="mp-es-link-btn"
                    onClick={() => setShowManualAdjust((v) => !v)}
                  >
                    {showManualAdjust ? 'Ocultar ajuste manual' : 'Ajustar valor pago manualmente'}
                  </button>
                </div>

                {showManualAdjust && (
                  <div className="mp-es-manual-box">
                    <div className="mp-es-field" style={{ flex: '0 1 200px' }}>
                      <label>Novo Total Pago (R$)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="mp-es-input"
                        value={manualPaidAmount}
                        onChange={(e) => setManualPaidAmount(e.target.value)}
                      />
                    </div>
                    <button
                      type="button"
                      className="mp-es-btn-secondary"
                      disabled={isSavingPayment}
                      onClick={handleSaveManualPaid}
                    >
                      <Save size={14} /> Aplicar Ajuste
                    </button>
                  </div>
                )}

                {paymentHistory.length === 0 ? (
                  <div className="mp-es-empty-hist">
                    {currentPaid > 0.009 ? (
                      <>
                        <AlertCircle size={15} />
                        <span>
                          Entrada inicial registrada de <strong>{formatBRL(currentPaid)}</strong> (
                          {liveSale.payment_method || 'Forma não especificada'}). Novos complementos lançados acima aparecerão detalhados aqui.
                        </span>
                      </>
                    ) : (
                      <span>Nenhum pagamento recebido até o momento para esta O.S.</span>
                    )}
                  </div>
                ) : (
                  <div className="mp-es-pay-list">
                    {paymentHistory.map((ph) => (
                      <div key={ph.id} className="mp-es-pay-row">
                        <div className="mp-es-pay-row-info">
                          <div className="mp-es-pay-row-top">
                            <strong>{formatBRL(ph.amount)}</strong>
                            <span className="mp-es-method-pill">{ph.method || 'Pix'}</span>
                            <span className="mp-es-date-pill">📅 {formatDateBR(ph.date)}</span>
                          </div>
                          <div className="mp-es-pay-row-meta">
                            {ph.actorName && <span>Registrado por {ph.actorName}</span>}
                            {ph.note && <span>• {ph.note}</span>}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="mp-btn-icon text-danger"
                          disabled={deletingPayId === ph.id}
                          onClick={() => handleDeletePaymentEntry(ph)}
                          title="Estornar / remover este pagamento"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* ========================================================== */}
          {/* ABA 2: DADOS GERAIS, CLIENTE, DATAS E PRODUÇÃO             */}
          {/* ========================================================== */}
          {activeTab === 'details' && (
            <div className="mp-es-section-stack">
              <div className="mp-es-card">
                <h4>
                  <User size={15} /> Dados do Cliente
                </h4>
                <div className="mp-es-grid-2">
                  <div className="mp-es-field">
                    <label>Nome / Razão Social *</label>
                    <input
                      type="text"
                      className="mp-es-input"
                      value={form.client_name}
                      onChange={(e) => setForm((p) => ({ ...p, client_name: e.target.value }))}
                    />
                  </div>
                  <div className="mp-es-field">
                    <label>
                      <Phone size={12} /> Telefone / WhatsApp
                    </label>
                    <input
                      type="text"
                      className="mp-es-input"
                      value={form.client_phone}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, client_phone: formatPhoneBR(e.target.value) }))
                      }
                      placeholder="(95) 99999-9999"
                    />
                  </div>
                  <div className="mp-es-field">
                    <label>CPF / CNPJ</label>
                    <input
                      type="text"
                      className="mp-es-input"
                      value={form.client_document}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, client_document: formatCpfCnpj(e.target.value) }))
                      }
                      placeholder="000.000.000-00"
                    />
                  </div>
                  <div className="mp-es-field">
                    <label>
                      <MapPin size={12} /> Endereço / Local
                    </label>
                    <input
                      type="text"
                      className="mp-es-input"
                      value={form.client_address}
                      onChange={(e) => setForm((p) => ({ ...p, client_address: e.target.value }))}
                    />
                  </div>
                </div>
              </div>

              <div className="mp-es-card">
                <h4>
                  <Clock size={15} /> Cronograma, Prioridade &amp; Produção
                </h4>
                <div className="mp-es-grid-4">
                  <div className="mp-es-field">
                    <label>Aprovação / Venda</label>
                    <input
                      type="date"
                      className="mp-es-input"
                      value={form.sale_date}
                      onChange={(e) => setForm((p) => ({ ...p, sale_date: e.target.value }))}
                    />
                  </div>
                  <div className="mp-es-field">
                    <label>Início na Fila</label>
                    <input
                      type="date"
                      className="mp-es-input"
                      value={form.production_start_date}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, production_start_date: e.target.value }))
                      }
                    />
                  </div>
                  <div className="mp-es-field">
                    <label>Previsão de Entrega</label>
                    <input
                      type="date"
                      className="mp-es-input"
                      value={form.delivery_date}
                      onChange={(e) => setForm((p) => ({ ...p, delivery_date: e.target.value }))}
                    />
                  </div>
                  <div className="mp-es-field">
                    <label>Prazo Contratado</label>
                    <input
                      type="text"
                      className="mp-es-input"
                      value={form.delivery_deadline}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, delivery_deadline: e.target.value }))
                      }
                      placeholder="Ex: 2 a 3 dias úteis"
                    />
                  </div>
                </div>

                <div className="mp-es-grid-3" style={{ marginTop: 12 }}>
                  <div className="mp-es-field">
                    <label>
                      <Flame size={12} /> Prioridade
                    </label>
                    <select
                      className="mp-es-input"
                      value={form.production_priority}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, production_priority: e.target.value }))
                      }
                    >
                      <option value="normal">⏳ Normal</option>
                      <option value="high">🔥 Alta Prioridade</option>
                      <option value="urgent">🚨 Urgente</option>
                    </select>
                  </div>

                  <div className="mp-es-field">
                    <label>Etapa da Produção</label>
                    <select
                      className="mp-es-input"
                      value={form.production_status}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, production_status: e.target.value }))
                      }
                    >
                      {PRODUCTION_STAGES.map((st) => (
                        <option key={st.value} value={st.value}>
                          {st.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="mp-es-field">
                    <label>
                      <CreditCard size={12} /> Condição de Pagamento
                    </label>
                    <input
                      type="text"
                      className="mp-es-input"
                      value={form.payment_method}
                      onChange={(e) => setForm((p) => ({ ...p, payment_method: e.target.value }))}
                      placeholder="Ex: 50% Entrada + 50% Entrega"
                    />
                  </div>
                </div>

                <div className="mp-es-field" style={{ marginTop: 12 }}>
                  <label>
                    <Server size={12} /> Link / Caminho do Servidor
                  </label>
                  <input
                    type="text"
                    className="mp-es-input"
                    value={form.server_link}
                    onChange={(e) => setForm((p) => ({ ...p, server_link: e.target.value }))}
                    placeholder="Ex: \\SERVIDOR\Artes\Cliente..."
                  />
                </div>

                <div className="mp-es-grid-2" style={{ marginTop: 12 }}>
                  <div className="mp-es-field">
                    <label>Instruções Técnicas da Produção</label>
                    <textarea
                      rows={3}
                      className="mp-es-input"
                      value={form.production_notes}
                      onChange={(e) =>
                        setForm((p) => ({ ...p, production_notes: e.target.value }))
                      }
                      placeholder="Instruções de impressão, corte, ilhós, instalação..."
                    />
                  </div>
                  <div className="mp-es-field">
                    <label>Observações Gerais da O.S.</label>
                    <textarea
                      rows={3}
                      className="mp-es-input"
                      value={form.notes}
                      onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                      placeholder="Observações comerciais / entrega..."
                    />
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ========================================================== */}
          {/* ABA 3: ITENS & VALORES DA O.S.                             */}
          {/* ========================================================== */}
          {activeTab === 'items' && (
            <div className="mp-es-section-stack">
              <div className="mp-es-card">
                <div className="mp-es-card-head">
                  <h4>
                    <Package size={15} /> Itens da Ordem de Serviço
                  </h4>
                  <div className="mp-es-add-item-bar">
                    <select
                      className="mp-es-input"
                      value={selectedCatalogId}
                      onChange={(e) => setSelectedCatalogId(e.target.value)}
                      style={{ minWidth: 210 }}
                    >
                      <option value="">+ Item avulso (personalizado)</option>
                      {catalogItems.map((ci) => (
                        <option key={ci.id} value={ci.id}>
                          {ci.name} ({formatBRL(ci.price)})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      className="mp-es-btn-secondary"
                      onClick={handleAddItemFromCatalog}
                    >
                      <Plus size={14} /> Adicionar
                    </button>
                  </div>
                </div>

                {itemsList.length === 0 ? (
                  <div className="mp-es-empty-hist">
                    Nenhum item na lista. Clique em Adicionar para incluir itens nesta O.S.
                  </div>
                ) : (
                  <div className="mp-es-items-list">
                    {itemsList.map((it) => (
                      <div key={it._key} className="mp-es-item-row">
                        <div className="mp-es-item-top">
                          <input
                            type="text"
                            className="mp-es-input"
                            style={{ flex: '1 1 240px', fontWeight: 700 }}
                            value={it.name}
                            onChange={(e) => handleItemChange(it._key, 'name', e.target.value)}
                            placeholder="Descrição do produto ou serviço"
                          />
                          <div className="mp-es-item-num-field">
                            <small>Qtd</small>
                            <input
                              type="number"
                              min="1"
                              step="1"
                              className="mp-es-input"
                              value={it.quantity}
                              onChange={(e) =>
                                handleItemChange(it._key, 'quantity', e.target.value)
                              }
                            />
                          </div>
                          <div className="mp-es-item-num-field">
                            <small>Unit. (R$)</small>
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              className="mp-es-input"
                              value={it.unit_price}
                              onChange={(e) =>
                                handleItemChange(it._key, 'unit_price', e.target.value)
                              }
                            />
                          </div>
                          <div className="mp-es-item-sub">
                            <small>Subtotal</small>
                            <strong>{formatBRL(it.total)}</strong>
                          </div>
                          <button
                            type="button"
                            className="mp-btn-icon text-danger"
                            onClick={() => handleRemoveItem(it._key)}
                            title="Remover item"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>

                        <div className="mp-es-item-extra">
                          {it.calc_type === 'm2' && (
                            <>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                className="mp-es-input mp-es-input-xs"
                                value={it.width}
                                onChange={(e) =>
                                  handleItemChange(it._key, 'width', e.target.value)
                                }
                                placeholder="Larg. (m)"
                              />
                              <span style={{ opacity: 0.6 }}>×</span>
                              <input
                                type="number"
                                step="0.01"
                                min="0"
                                className="mp-es-input mp-es-input-xs"
                                value={it.height}
                                onChange={(e) =>
                                  handleItemChange(it._key, 'height', e.target.value)
                                }
                                placeholder="Alt. (m)"
                              />
                              <span className="mp-es-m2-pill">{it.m2 || 0} m²</span>
                            </>
                          )}
                          <input
                            type="text"
                            className="mp-es-input mp-es-input-fin"
                            value={it.finishing || ''}
                            onChange={(e) =>
                              handleItemChange(it._key, 'finishing', e.target.value)
                            }
                            placeholder="Acabamento / observação do item (opcional)"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div className="mp-es-items-total-bar">
                  <span>Novo Valor Total dos Itens:</span>
                  <strong>{formatBRL(currentTotal)}</strong>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Rodapé de Ações */}
        <div className="mp-es-footer">
          <button type="button" className="mp-es-btn-cancel" onClick={onClose}>
            Fechar
          </button>
          {activeTab !== 'payment' && (
            <button
              type="button"
              className="mp-es-btn-save"
              disabled={isSavingSale}
              onClick={handleSaveSaleChanges}
            >
              <Save size={15} />
              <span>{isSavingSale ? 'Salvando...' : 'Salvar Alterações da O.S.'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
