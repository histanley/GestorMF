import React, { useState, useEffect, useRef } from 'react';
import {
  Receipt,
  X,
  Plus,
  Camera,
  Check,
  XCircle,
  Trash2,
  Eye,
  Wallet,
  Building2,
  Clock,
  CheckCircle2,
  DollarSign,
} from 'lucide-react';
import {
  apiGetMissionExpenses,
  apiAddMissionExpense,
  apiReviewMissionExpense,
  apiDeleteMissionExpense,
} from '../utils/api';
import { alertDialog, confirmDialog } from '../utils/dialog';
import { getNativePosition } from '../utils/nativeBridge';
import './MissionExpensesModal.css';

export const EXPENSE_CATEGORIES = [
  { id: 'combustivel', label: 'Combustível Extra', icon: '⛽', color: '#f59e0b' },
  { id: 'alimentacao', label: 'Alimentação / Lanche', icon: '🍽️', color: '#10b981' },
  { id: 'medicamentos', label: 'Medicamentos / Saúde', icon: '💊', color: '#f43f5e' },
  { id: 'manutencao', label: 'Manutenção / Borracharia', icon: '🔧', color: '#fb923c' },
  { id: 'pedagio_estacionamento', label: 'Estacion. / Pedágio', icon: '🅿️', color: '#38bdf8' },
  { id: 'hospedagem', label: 'Hospedagem / Pernoite', icon: '🏨', color: '#a855f7' },
  { id: 'materiais', label: 'Materiais / Pilhas / Cabos', icon: '📦', color: '#06b6d4' },
  { id: 'outros', label: 'Imprevisto / Outros', icon: '🧾', color: '#94a3b8' },
];

function formatBRL(v) {
  return (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function getCategoryMeta(catId) {
  return EXPENSE_CATEGORIES.find((c) => c.id === catId) || EXPENSE_CATEGORIES[EXPENSE_CATEGORIES.length - 1];
}

function compressReceiptImage(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (ev) => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1000;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          const ratio = Math.min(maxDim / width, maxDim / height);
          width = Math.round(width * ratio);
          height = Math.round(height * ratio);
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      };
      img.onerror = reject;
      img.src = ev.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export default function MissionExpensesModal({
  isOpen = false,
  mission = null,
  currentUser = null,
  myMember = null,
  isAdminOrManager = false,
  onClose = () => {},
  onExpensesChanged = null,
}) {
  const [expenses, setExpenses] = useState([]);
  const [summary, setSummary] = useState({
    count: 0,
    pendingCount: 0,
    totalAmount: 0,
    approvedAmount: 0,
    reimbursePendingAmount: 0,
  });
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [showAddForm, setShowAddForm] = useState(true);
  const [lightboxImage, setLightboxImage] = useState(null);

  // Formulário de nova despesa
  const [category, setCategory] = useState('alimentacao');
  const [urgency, setUrgency] = useState('normal');
  const [amount, setAmount] = useState('');
  const [paidBy, setPaidBy] = useState('collaborator');
  const [paymentMethod, setPaymentMethod] = useState('PIX');
  const [description, setDescription] = useState('');
  const [receiptImage, setReceiptImage] = useState(null);
  const fileInputRef = useRef(null);

  const loadExpenses = async () => {
    if (!mission?.id) return;
    setIsLoading(true);
    try {
      const res = await apiGetMissionExpenses(mission.id);
      if (res && res.success) {
        const list = Array.isArray(res.expenses) ? res.expenses : [];
        setExpenses(list);
        if (res.summary) setSummary(res.summary);
        if (list.length > 0 && isAdminOrManager) {
          setShowAddForm(false);
        }
      }
    } catch (err) {
      console.error('Erro ao carregar despesas da missão:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && mission?.id) {
      setShowAddForm(!isAdminOrManager);
      loadExpenses();
    }
  }, [isOpen, mission?.id]);

  if (!isOpen || !mission) return null;

  const handleReceiptChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressReceiptImage(file);
      setReceiptImage(compressed);
    } catch {
      await alertDialog({
        title: 'Erro na Imagem',
        message: 'Não foi possível ler a foto do comprovante. Tente outra imagem.',
        variant: 'danger',
      });
    }
  };

  const handleSubmitExpense = async (e) => {
    e.preventDefault();
    const numericVal = Number(String(amount || '').replace(',', '.'));
    if (!Number.isFinite(numericVal) || numericVal <= 0) {
      await alertDialog({
        title: 'Valor Inválido',
        message: 'Informe um valor de gasto maior que zero.',
        variant: 'warning',
      });
      return;
    }

    setIsSaving(true);
    try {
      // Captura GPS opcional silenciosa para auditoria (não bloqueia se indisponível)
      let gpsLat = null;
      let gpsLon = null;
      try {
        const pos = await getNativePosition({ timeout: 3500, maximumAge: 60000 });
        if (pos?.lat && pos?.lon) {
          gpsLat = pos.lat;
          gpsLon = pos.lon;
        }
      } catch {}

      const res = await apiAddMissionExpense({
        missionId: mission.id,
        memberId: myMember?.id || currentUser?.memberId || null,
        category,
        urgency,
        amount: Number(numericVal.toFixed(2)),
        paidBy,
        paymentMethod,
        description: description.trim(),
        receiptImage,
        gpsLat,
        gpsLon,
      });

      if (res && res.success) {
        setAmount('');
        setDescription('');
        setReceiptImage(null);
        if (fileInputRef.current) fileInputRef.current.value = '';
        await loadExpenses();
        if (onExpensesChanged) onExpensesChanged();
        await alertDialog({
          title: '🧾 Despesa Registrada!',
          message: res.message || 'Gasto salvo com sucesso e enviado para a gestão.',
          variant: 'success',
        });
      } else {
        await alertDialog({
          title: 'Erro ao Registrar',
          message: res?.error || 'Não foi possível salvar a despesa.',
          variant: 'danger',
        });
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleReview = async (expense, newStatus) => {
    const res = await apiReviewMissionExpense({
      expenseId: expense.id,
      status: newStatus,
    });
    if (res && res.success) {
      await loadExpenses();
      if (onExpensesChanged) onExpensesChanged();
    } else {
      await alertDialog({
        title: 'Erro',
        message: res?.error || 'Não foi possível atualizar o status.',
        variant: 'danger',
      });
    }
  };

  const handleDelete = async (expense) => {
    const ok = await confirmDialog({
      title: 'Excluir Despesa',
      message: `Deseja remover o gasto de ${formatBRL(expense.amount)} (${getCategoryMeta(expense.category).label})?`,
      confirmText: 'Excluir',
      cancelText: 'Cancelar',
      variant: 'danger',
    });
    if (!ok) return;

    const res = await apiDeleteMissionExpense({ expenseId: expense.id });
    if (res && res.success) {
      await loadExpenses();
      if (onExpensesChanged) onExpensesChanged();
    } else {
      await alertDialog({
        title: 'Erro',
        message: res?.error || 'Não foi possível excluir a despesa.',
        variant: 'danger',
      });
    }
  };

  const myMemberId = String(myMember?.id || currentUser?.memberId || '');

  return (
    <div className="modal-overlay mex-overlay" onClick={onClose}>
      <div className="mex-modal" onClick={(e) => e.stopPropagation()}>
        {/* Header */}
        <div className="mex-header">
          <div>
            <span className="mex-eyebrow">
              <Receipt size={12} /> DESPESAS &amp; IMPREVISTOS DE CAMPO
            </span>
            <h3>{mission.description || 'Missão em Campo'}</h3>
            <p className="mex-sub">
              {mission.code ? `#${mission.code} • ` : ''}
              {mission.locationName || 'Local da Missão'}
            </p>
          </div>
          <button type="button" className="mex-close-btn" onClick={onClose} title="Fechar">
            <X size={18} />
          </button>
        </div>

        {/* Resumo Financeiro da Missão */}
        <div className="mex-summary-strip">
          <div className="mex-sum-card">
            <span>Total Lançado ({summary.count})</span>
            <strong>{formatBRL(summary.totalAmount)}</strong>
          </div>
          <div className="mex-sum-card is-amber">
            <span>A Reembolsar (Bolso)</span>
            <strong>{formatBRL(summary.reimbursePendingAmount)}</strong>
          </div>
          <div className="mex-sum-card is-cyan">
            <span>Aguardando Aprovação</span>
            <strong>{summary.pendingCount} item(ns)</strong>
          </div>
        </div>

        {/* Toggle para abrir/ocultar formulário */}
        <div className="mex-section-bar">
          <strong>{showAddForm ? 'Lançar Novo Gasto Imprevisto' : 'Despesas Registradas nesta Missão'}</strong>
          <button
            type="button"
            className="mex-toggle-form-btn"
            onClick={() => setShowAddForm((prev) => !prev)}
          >
            {showAddForm ? (
              <>Ver Lista ({expenses.length})</>
            ) : (
              <><Plus size={14} /> Novo Gasto</>
            )}
          </button>
        </div>

        {/* Formulário de Registro de Gasto */}
        {showAddForm && (
          <form onSubmit={handleSubmitExpense} className="mex-form">
            <div className="mex-field">
              <label>Tipo de Gasto / Imprevisto</label>
              <div className="mex-cat-grid">
                {EXPENSE_CATEGORIES.map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    className={`mex-cat-pill ${category === cat.id ? 'is-active' : ''}`}
                    style={category === cat.id ? { borderColor: cat.color, background: `${cat.color}22` } : undefined}
                    onClick={() => setCategory(cat.id)}
                  >
                    <span className="mex-cat-ico">{cat.icon}</span>
                    <span>{cat.label}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="mex-row-2">
              <div className="mex-field">
                <label>Valor Gasto (R$) *</label>
                <input
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="Ex: 45,50"
                />
              </div>

              <div className="mex-field">
                <label>Forma de Pagamento</label>
                <select value={paymentMethod} onChange={(e) => setPaymentMethod(e.target.value)}>
                  <option value="PIX">PIX</option>
                  <option value="Dinheiro">Dinheiro</option>
                  <option value="Cartão Débito/Crédito">Cartão Débito/Crédito</option>
                </select>
              </div>
            </div>

            <div className="mex-field">
              <label>Nível de Urgência do Gasto</label>
              <div className="mex-paidby-row">
                <button
                  type="button"
                  className={`mex-paidby-btn ${urgency === 'normal' ? 'is-active' : ''}`}
                  onClick={() => setUrgency('normal')}
                >
                  <Clock size={14} />
                  <span>Não Urgente (Pedir Aprovação)</span>
                </button>
                <button
                  type="button"
                  className={`mex-paidby-btn mex-urgent-btn ${urgency === 'urgent' ? 'is-active' : ''}`}
                  onClick={() => setUrgency('urgent')}
                >
                  <span>🚨 Urgente / Emergência</span>
                </button>
              </div>
              <small className="mex-urgency-hint">
                {urgency === 'normal'
                  ? 'O Administrador receberá uma notificação e precisará aprovar antes de somar ao saldo de reembolso.'
                  : 'Para emergências reais em campo (pneu, medicamento, combustível). Notifica o Administrador em caráter urgente.'}
              </small>
            </div>

            <div className="mex-field">
              <label>Origem do Dinheiro</label>
              <div className="mex-paidby-row">
                <button
                  type="button"
                  className={`mex-paidby-btn ${paidBy === 'collaborator' ? 'is-active' : ''}`}
                  onClick={() => setPaidBy('collaborator')}
                >
                  <Wallet size={14} />
                  <span>Paguei do Meu Bolso (Reembolsar)</span>
                </button>
                <button
                  type="button"
                  className={`mex-paidby-btn ${paidBy === 'company_card' ? 'is-active' : ''}`}
                  onClick={() => setPaidBy('company_card')}
                >
                  <Building2 size={14} />
                  <span>Verba / Cartão da Empresa</span>
                </button>
              </div>
            </div>

            <div className="mex-field">
              <label>Descrição / Motivo do Gasto</label>
              <input
                type="text"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Ex: Almoço da equipe na estrada, remédio para dor de cabeça, conserto de pneu..."
              />
            </div>

            <div className="mex-field">
              <label>Foto da Nota Fiscal / Comprovante (Opcional, recomendado)</label>
              <div className="mex-receipt-row">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  onChange={handleReceiptChange}
                  style={{ display: 'none' }}
                />
                <button
                  type="button"
                  className="mex-camera-btn"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Camera size={15} />
                  <span>{receiptImage ? 'Trocar Foto do Comprovante' : 'Tirar Foto / Anexar Comprovante'}</span>
                </button>
                {receiptImage && (
                  <div className="mex-receipt-thumb-wrap">
                    <img
                      src={receiptImage}
                      alt="Comprovante"
                      className="mex-receipt-thumb"
                      onClick={() => setLightboxImage(receiptImage)}
                    />
                    <button
                      type="button"
                      className="mex-receipt-remove"
                      onClick={() => {
                        setReceiptImage(null);
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                    >
                      <X size={12} />
                    </button>
                  </div>
                )}
              </div>
            </div>

            <button type="submit" className="mex-submit-btn" disabled={isSaving}>
              <DollarSign size={16} />
              <span>{isSaving ? 'Registrando despesa...' : 'Registrar Gasto na Missão'}</span>
            </button>
          </form>
        )}

        {/* Lista de Despesas Registradas */}
        <div className="mex-list-section">
          {isLoading ? (
            <div className="mex-empty">Carregando despesas da missão...</div>
          ) : expenses.length === 0 ? (
            <div className="mex-empty">
              Nenhuma despesa imprevista registrada para esta missão ainda.
            </div>
          ) : (
            <div className="mex-list">
              {expenses.map((exp) => {
                const cat = getCategoryMeta(exp.category);
                const isOwnExpense =
                  (myMemberId && String(exp.memberId) === myMemberId) ||
                  (currentUser?.name && exp.memberName && exp.memberName.trim().toLowerCase() === currentUser.name.trim().toLowerCase());
                const canDelete = isAdminOrManager || (isOwnExpense && exp.status !== 'REIMBURSED');
                return (
                  <div key={exp.id} className={`mex-item status-${(exp.status || 'PENDING').toLowerCase()}`}>
                    <div className="mex-item-top">
                      <div className="mex-item-left">
                        <span className="mex-item-cat-ico" style={{ background: `${cat.color}22`, borderColor: `${cat.color}55` }}>
                          {cat.icon}
                        </span>
                        <div>
                          <div className="mex-item-title-row">
                            <strong>{cat.label}</strong>
                            <span className={`mex-urgency-tag ${exp.urgency === 'urgent' ? 'is-urgent' : 'is-normal'}`}>
                              {exp.urgency === 'urgent' ? '🚨 Urgente' : '🕒 Não Urgente'}
                            </span>
                            <span className={`mex-paidby-tag ${exp.paidBy === 'collaborator' ? 'is-reimburse' : 'is-company'}`}>
                              {exp.paidBy === 'collaborator' ? 'Reembolsar' : 'Verba Empresa'}
                            </span>
                          </div>
                          <small className="mex-item-meta">
                            Por <strong>{exp.memberName}</strong> • {exp.paymentMethod}
                            {exp.createdAt ? ` • ${new Date(String(exp.createdAt).replace(' ', 'T')).toLocaleString('pt-BR')}` : ''}
                          </small>
                        </div>
                      </div>

                      <div className="mex-item-right">
                        <strong className="mex-item-val">{formatBRL(exp.amount)}</strong>
                        <span className={`mex-status-pill status-${(exp.status || 'PENDING').toLowerCase()}`}>
                          {exp.status === 'APPROVED' && <><Check size={10} /> Aprovado</>}
                          {exp.status === 'REIMBURSED' && <><CheckCircle2 size={10} /> Reembolsado</>}
                          {exp.status === 'REJECTED' && <><XCircle size={10} /> Recusado</>}
                          {exp.status === 'PENDING' && <><Clock size={10} /> Pendente</>}
                        </span>
                      </div>
                    </div>

                    {exp.description && <p className="mex-item-desc">{exp.description}</p>}

                    <div className="mex-item-actions">
                      {exp.receiptImage && (
                        <button
                          type="button"
                          className="mex-act-btn is-view"
                          onClick={() => setLightboxImage(exp.receiptImage)}
                        >
                          <Eye size={12} /> Ver Comprovante
                        </button>
                      )}

                      {isAdminOrManager && exp.status === 'PENDING' && (
                        <>
                          <button
                            type="button"
                            className="mex-act-btn is-approve"
                            onClick={() => handleReview(exp, 'APPROVED')}
                          >
                            <Check size={12} /> Aprovar
                          </button>
                          <button
                            type="button"
                            className="mex-act-btn is-reject"
                            onClick={() => handleReview(exp, 'REJECTED')}
                          >
                            <XCircle size={12} /> Recusar
                          </button>
                        </>
                      )}

                      {isAdminOrManager && exp.paidBy === 'collaborator' && (exp.status === 'PENDING' || exp.status === 'APPROVED') && (
                        <button
                          type="button"
                          className="mex-act-btn is-reimbursed"
                          onClick={() => handleReview(exp, 'REIMBURSED')}
                        >
                          <CheckCircle2 size={12} /> Marcar Reembolsado
                        </button>
                      )}

                      {canDelete && (
                        <button
                          type="button"
                          className="mex-act-btn is-delete"
                          onClick={() => handleDelete(exp)}
                        >
                          <Trash2 size={12} /> Excluir
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Lightbox do Comprovante */}
      {lightboxImage && (
        <div className="mex-lightbox" onClick={() => setLightboxImage(null)}>
          <div className="mex-lightbox-inner" onClick={(e) => e.stopPropagation()}>
            <button type="button" className="mex-lightbox-close" onClick={() => setLightboxImage(null)}>
              <X size={20} />
            </button>
            <img src={lightboxImage} alt="Comprovante da Despesa" />
          </div>
        </div>
      )}
    </div>
  );
}
