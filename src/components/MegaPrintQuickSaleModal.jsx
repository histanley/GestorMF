import React, { useState, useMemo, useEffect } from 'react';
import {
  Zap,
  X,
  Search,
  Plus,
  Minus,
  Trash2,
  User,
  Phone,
  CheckCircle,
  Printer,
  PackageCheck,
  DollarSign,
  ShoppingCart,
  AlertTriangle,
  Sparkles,
  Mail,
  MapPin,
  CreditCard,
  FileText,
} from 'lucide-react';
import { apiCreateDirectSale } from '../utils/api';
import { alertDialog } from '../utils/dialog';
import { formatPhoneBR, formatCpfCnpj } from '../utils/rentalsData';

const QUICK_PAYMENT_METHODS = [
  'Pix à Vista',
  'Dinheiro',
  'Cartão de Débito',
  'Cartão de Crédito à Vista',
  'Cartão de Crédito em até 3x sem juros',
  '50% de Entrada + 50% na Entrega',
  'Boleto Faturado — 15 dias',
  'Empenho / Ordem de Compra',
];

const formatBRL = (v) =>
  (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function getLocalTodayIso() {
  const dt = new Date();
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, '0');
  const d = String(dt.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function normalizeStr(v) {
  return String(v || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

export default function MegaPrintQuickSaleModal({
  isOpen,
  onClose,
  company = 'megaprint',
  currentUser,
  items = [],
  clients = [],
  stock = [],
  onSaleCreated,
}) {
  const [clientName, setClientName] = useState('');
  const [clientPhone, setClientPhone] = useState('');
  const [clientDocument, setClientDocument] = useState('');
  const [clientEmail, setClientEmail] = useState('');
  const [clientAddress, setClientAddress] = useState('');
  const [clientNotes, setClientNotes] = useState('');
  const [clientId, setClientId] = useState('');
  const [showClientSuggestions, setShowClientSuggestions] = useState(false);

  const [productSearch, setProductSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('ALL');
  const [draftItem, setDraftItem] = useState({
    item_id: '',
    name: '',
    category: 'Impressão',
    calc_type: 'unit',
    unit_label: 'un',
    width: '1.00',
    height: '1.00',
    quantity: '1',
    unit_price: '',
    finishing: '',
    stock_item_id: '',
    stock_consumption: 1,
  });

  const [cartItems, setCartItems] = useState([]);
  const [discountInput, setDiscountInput] = useState('0');
  const [paymentMethod, setPaymentMethod] = useState('Pix à Vista');
  const [paidAmountInput, setPaidAmountInput] = useState('0');
  const [isPaidAutoSynced, setIsPaidAutoSynced] = useState(true);

  const [fulfillmentMode, setFulfillmentMode] = useState('balcao'); // 'balcao' | 'queue'
  const [queueStage, setQueueStage] = useState('Em Produção');
  const [deliveryDate, setDeliveryDate] = useState(getLocalTodayIso);
  const [priority, setPriority] = useState('normal');
  const [notes, setNotes] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setClientName('');
    setClientPhone('');
    setClientDocument('');
    setClientEmail('');
    setClientAddress('');
    setClientNotes('');
    setClientId('');
    setShowClientSuggestions(false);
    setProductSearch('');
    setSelectedCategory('ALL');
    setDraftItem({
      item_id: '',
      name: '',
      category: 'Impressão',
      calc_type: 'unit',
      unit_label: 'un',
      width: '1.00',
      height: '1.00',
      quantity: '1',
      unit_price: '',
      finishing: '',
      stock_item_id: '',
      stock_consumption: 1,
    });
    setCartItems([]);
    setDiscountInput('0');
    setPaymentMethod('Pix à Vista');
    setPaidAmountInput('0');
    setIsPaidAutoSynced(true);
    setFulfillmentMode('balcao');
    setQueueStage('Em Produção');
    setDeliveryDate(getLocalTodayIso());
    setPriority('normal');
    setNotes('');
    setIsSaving(false);
  }, [isOpen]);

  const stockByIdMap = useMemo(() => {
    const map = new Map();
    (stock || []).forEach((st) => map.set(String(st.id), st));
    return map;
  }, [stock]);

  const recognizedClient = useMemo(() => {
    const clean = normalizeStr(clientName);
    if (!clean || clean === 'cliente balcao') return null;
    return (clients || []).find(
      (c) => (clientId && c.id === clientId) || normalizeStr(c.name) === clean
    ) || null;
  }, [clients, clientId, clientName]);

  const matchingClients = useMemo(() => {
    const q = normalizeStr(clientName);
    const list = Array.isArray(clients) ? clients : [];
    if (!q) return list.slice(0, 6);
    return list
      .filter((c) => {
        const nm = normalizeStr(c.name);
        const ph = String(c.phone || '');
        const doc = normalizeStr(c.cpf_cnpj || c.document);
        const em = normalizeStr(c.email);
        return nm.includes(q) || ph.includes(clientName.trim()) || doc.includes(q) || em.includes(q);
      })
      .slice(0, 8);
  }, [clients, clientName]);

  const activeCatalogItems = useMemo(
    () => (items || []).filter((it) => it.active !== false && Number(it.active ?? 1) !== 0),
    [items]
  );

  const catalogCategories = useMemo(() => {
    const setCats = new Set();
    activeCatalogItems.forEach((it) => {
      const cat = String(it.category || '').trim();
      if (cat) setCats.add(cat);
    });
    return ['ALL', ...Array.from(setCats)];
  }, [activeCatalogItems]);

  const matchingCatalogItems = useMemo(() => {
    const q = normalizeStr(productSearch);
    return activeCatalogItems.filter((it) => {
      if (selectedCategory !== 'ALL' && String(it.category || '').trim() !== selectedCategory) {
        return false;
      }
      if (!q) return true;
      const nm = normalizeStr(it.name);
      const cat = normalizeStr(it.category);
      const desc = normalizeStr(it.description);
      return nm.includes(q) || cat.includes(q) || desc.includes(q);
    });
  }, [activeCatalogItems, productSearch, selectedCategory]);

  const draftPreview = useMemo(() => {
    const qty = Math.max(0.01, parseFloat(draftItem.quantity) || 1);
    const price = Math.max(0, parseFloat(draftItem.unit_price) || 0);
    if (draftItem.calc_type === 'm2') {
      const w = Math.max(0, parseFloat(draftItem.width) || 0);
      const h = Math.max(0, parseFloat(draftItem.height) || 0);
      const m2 = Number((w * h).toFixed(4));
      const total = Number((m2 * qty * price).toFixed(2));
      return { qty, price, w, h, m2, total };
    }
    return { qty, price, w: 0, h: 0, m2: 0, total: Number((qty * price).toFixed(2)) };
  }, [draftItem]);

  const cartSubtotal = useMemo(
    () => Number(cartItems.reduce((acc, it) => acc + (Number(it.total) || 0), 0).toFixed(2)),
    [cartItems]
  );

  const discountVal = Math.max(0, parseFloat(discountInput) || 0);
  const saleTotal = Math.max(0, Number((cartSubtotal - discountVal).toFixed(2)));

  useEffect(() => {
    if (isPaidAutoSynced) {
      setPaidAmountInput(saleTotal.toFixed(2));
    }
  }, [saleTotal, isPaidAutoSynced]);

  if (!isOpen) return null;

  const handleSelectCatalogProduct = (catIt) => {
    setDraftItem({
      item_id: catIt.id || '',
      name: catIt.name || '',
      category: catIt.category || 'Impressão',
      calc_type: catIt.calc_type === 'm2' ? 'm2' : 'unit',
      unit_label: catIt.unit_label || (catIt.calc_type === 'm2' ? 'm²' : 'un'),
      width: '1.00',
      height: '1.00',
      quantity: '1',
      unit_price: String(Number(catIt.price) || 0),
      finishing: '',
      stock_item_id: catIt.stock_item_id || '',
      stock_consumption: Number(catIt.stock_consumption) || 1,
    });
  };

  const handleQuickAddUnitProduct = (catIt) => {
    const unitPrice = Math.max(0, Number(catIt.price) || 0);
    if (unitPrice <= 0) {
      handleSelectCatalogProduct(catIt);
      return;
    }

    setCartItems((prev) => {
      const existingIdx = prev.findIndex(
        (x) =>
          x.item_id === catIt.id &&
          x.calc_type === 'unit' &&
          !x.finishing &&
          Number(x.unit_price) === unitPrice
      );
      if (existingIdx !== -1) {
        return prev.map((x, idx) => {
          if (idx !== existingIdx) return x;
          const nextQty = Number(x.quantity || 1) + 1;
          const nextTotal = Number((nextQty * Number(x.unit_price || 0)).toFixed(2));
          return { ...x, quantity: nextQty, subtotal: nextTotal, total: nextTotal };
        });
      }
      return [
        ...prev,
        {
          uid: `qs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          item_id: catIt.id || null,
          name: catIt.name || 'Item',
          category: catIt.category || 'Impressão',
          calc_type: 'unit',
          unit_label: catIt.unit_label || 'un',
          width: 0,
          height: 0,
          m2: 0,
          quantity: 1,
          unit_price: unitPrice,
          price: unitPrice,
          finishing: '',
          subtotal: unitPrice,
          total: unitPrice,
          stock_item_id: catIt.stock_item_id || null,
          stock_consumption: Number(catIt.stock_consumption) || 1,
        },
      ];
    });
  };

  const handleChangeCartItemQty = (uid, delta) => {
    setCartItems((prev) =>
      prev
        .map((it) => {
          if (it.uid !== uid) return it;
          const nextQty = Math.max(0, Number(it.quantity || 1) + delta);
          if (nextQty <= 0) return null;
          const unitBase =
            it.calc_type === 'm2'
              ? Number(it.m2 || 1) * Number(it.unit_price || 0)
              : Number(it.unit_price || 0);
          const nextTotal = Number((nextQty * unitBase).toFixed(2));
          return { ...it, quantity: nextQty, subtotal: nextTotal, total: nextTotal };
        })
        .filter(Boolean)
    );
  };

  const handleConfiguratorKeyDown = (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      handleAddItemToCart();
    }
  };

  const handleAddItemToCart = () => {
    const cleanName = (draftItem.name || productSearch).trim();
    if (!cleanName) {
      alertDialog({
        title: 'Selecione ou Digite o Produto',
        message: 'Escolha um item do catálogo ou informe o nome do produto/serviço para adicionar.',
        variant: 'warning',
      });
      return;
    }

    const qty = Math.max(0.01, parseFloat(draftItem.quantity) || 1);
    const price = Math.max(0, parseFloat(draftItem.unit_price) || 0);
    if (price <= 0) {
      alertDialog({
        title: 'Informe o Valor',
        message: 'Informe um valor unitário maior que R$ 0,00 para adicionar o item.',
        variant: 'warning',
      });
      return;
    }

    const isM2 = draftItem.calc_type === 'm2';
    const w = isM2 ? Math.max(0.01, parseFloat(draftItem.width) || 1) : 0;
    const h = isM2 ? Math.max(0.01, parseFloat(draftItem.height) || 1) : 0;
    const m2Val = isM2 ? Number((w * h).toFixed(4)) : 0;
    const lineTotal = isM2 ? Number((m2Val * qty * price).toFixed(2)) : Number((qty * price).toFixed(2));

    setCartItems((prev) => [
      ...prev,
      {
        uid: `qs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        item_id: draftItem.item_id || null,
        name: cleanName,
        category: draftItem.category || 'Impressão',
        calc_type: isM2 ? 'm2' : 'unit',
        unit_label: draftItem.unit_label || (isM2 ? 'm²' : 'un'),
        width: w,
        height: h,
        m2: m2Val,
        quantity: qty,
        unit_price: price,
        price,
        finishing: draftItem.finishing.trim(),
        subtotal: lineTotal,
        total: lineTotal,
        stock_item_id: draftItem.stock_item_id || null,
        stock_consumption: Number(draftItem.stock_consumption) || 1,
      },
    ]);

    setProductSearch('');
    setDraftItem({
      item_id: '',
      name: '',
      category: 'Impressão',
      calc_type: 'unit',
      unit_label: 'un',
      width: '1.00',
      height: '1.00',
      quantity: '1',
      unit_price: '',
      finishing: '',
      stock_item_id: '',
      stock_consumption: 1,
    });
  };

  const handleSelectClient = (cl) => {
    setClientId(cl.id || '');
    setClientName(cl.name || '');
    setClientPhone(cl.phone ? formatPhoneBR(cl.phone) : '');
    setClientDocument(cl.cpf_cnpj || cl.document ? formatCpfCnpj(cl.cpf_cnpj || cl.document) : '');
    setClientEmail(cl.email || '');
    setClientAddress(cl.address || '');
    setClientNotes(cl.notes || '');
    setShowClientSuggestions(false);
  };

  const handleSubmitQuickSale = async (e) => {
    e.preventDefault();
    if (isSaving) return;

    if (cartItems.length === 0) {
      await alertDialog({
        title: 'Adicione Itens à Venda',
        message: 'Adicione pelo menos 1 produto ou serviço ao carrinho antes de concluir.',
        variant: 'warning',
      });
      return;
    }

    const paidNum = Math.max(0, parseFloat(paidAmountInput) || 0);
    const todayIso = getLocalTodayIso();
    const cleanItems = cartItems.map(({ uid: _uid, ...rest }) => rest);

    setIsSaving(true);
    try {
      const payload = {
        company,
        client_id: clientId || null,
        client_name: clientName.trim() || 'Cliente Balcão',
        client_phone: clientPhone.trim() || null,
        client_document: clientDocument.trim() || null,
        client_email: clientEmail.trim() || null,
        client_address: clientAddress.trim() || null,
        client_notes: clientNotes.trim() || null,
        seller_name: currentUser?.name || 'Mega Print',
        sale_date: todayIso,
        production_start_date: todayIso,
        delivery_date: fulfillmentMode === 'balcao' ? todayIso : (deliveryDate || todayIso),
        delivery_deadline:
          fulfillmentMode === 'balcao' ? 'Pronta Entrega (mesmo dia)' : 'Conforme fila de produção',
        items: cleanItems,
        discount: discountVal,
        paid_amount: paidNum,
        payment_method: paymentMethod,
        production_status: fulfillmentMode === 'balcao' ? 'Entregue' : queueStage,
        production_priority: fulfillmentMode === 'balcao' ? 'normal' : priority,
        sale_type: fulfillmentMode === 'balcao' ? 'Venda Rápida' : 'Venda Direta (Produção)',
        notes:
          notes.trim() ||
          (fulfillmentMode === 'balcao'
            ? 'Venda Rápida / Balcão (sem emissão de orçamento).'
            : 'Venda Direta enviada para produção (sem orçamento prévio).'),
      };

      const res = await apiCreateDirectSale(payload, company);
      if (res && res.success) {
        const alerts = Array.isArray(res.stock_alerts) ? res.stock_alerts : [];
        const alertMsg =
          alerts.length > 0
            ? `\n\n⚠️ Alerta de estoque no Almoxarifado:\n${alerts
                .map((a) => `• ${a.name}: ${a.current_qty} ${a.unit} (mín. ${a.min_qty})`)
                .join('\n')}`
            : '';

        if (typeof onSaleCreated === 'function') {
          onSaleCreated(res);
        }
        onClose();

        await alertDialog({
          title: `Venda Rápida #${res.sale_code} Concluída!`,
          message: `Total: ${formatBRL(res.total)} • Pagamento: ${res.payment_status} (${paymentMethod})\nStatus: ${res.production_status}${alertMsg}`,
          variant: alerts.length > 0 ? 'warning' : 'success',
        });
      } else {
        await alertDialog({
          title: 'Não Foi Possível Concluir',
          message: res?.error || 'Erro ao registrar a venda rápida no servidor.',
          variant: 'danger',
        });
      }
    } catch (err) {
      await alertDialog({
        title: 'Erro de Conexão',
        message: err?.message || 'Falha ao comunicar com o servidor para registrar a venda.',
        variant: 'danger',
      });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="mp-modal-overlay">
      <div className="mp-modal-card mp-quick-sale-modal" onClick={(e) => e.stopPropagation()}>
        <div className="mp-modal-header mp-qs-header">
          <div className="mp-modal-title">
            <div className="mp-qs-icon-badge">
              <Zap size={20} />
            </div>
            <div>
              <strong>Venda Rápida • Mega Print</strong>
              <span className="mp-modal-sub">
                Registro direto de venda/balcão sem necessidade de emitir orçamento prévio
              </span>
            </div>
          </div>
          <button type="button" className="mp-btn-close" onClick={onClose} title="Fechar janela">
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleSubmitQuickSale} className="mp-qs-form">
          <div className="mp-qs-body">
            {/* 1. BUSCA INSTANTÂNEA DE PRODUTOS E MONTAGEM DO CARRINHO */}
            <div className="mp-form-fieldset mp-qs-section">
              <div className="mp-qs-legend-row">
                <div className="mp-fs-legend" style={{ marginBottom: 0 }}>
                  <Search size={14} /> 1. Buscar &amp; Adicionar Produtos / Serviços
                </div>
                <span className="mp-qs-results-count">
                  {matchingCatalogItems.length} item(ns) no catálogo
                </span>
              </div>

              <div className="mp-qs-search-wrap">
                <Search size={15} className="mp-qs-search-icon" />
                <input
                  type="text"
                  className="mp-qs-search-input"
                  placeholder="Digite o nome do produto/serviço (ex: banner, adesivo, caneca, impressão)..."
                  value={productSearch}
                  onChange={(e) => {
                    const val = e.target.value;
                    setProductSearch(val);
                    setDraftItem((prev) => ({
                      ...prev,
                      item_id: '',
                      name: val,
                      stock_item_id: '',
                    }));
                  }}
                />
                {productSearch && (
                  <button
                    type="button"
                    className="mp-wh-catalog-search-clear"
                    title="Limpar busca"
                    onClick={() => {
                      setProductSearch('');
                      setDraftItem((prev) => ({ ...prev, item_id: '', name: '', stock_item_id: '' }));
                    }}
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              {catalogCategories.length > 2 && (
                <div className="mp-qs-categories-row">
                  {catalogCategories.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`mp-qs-cat-pill ${selectedCategory === cat ? 'is-active' : ''}`}
                      onClick={() => setSelectedCategory(cat)}
                    >
                      {cat === 'ALL' ? 'Todos' : cat}
                    </button>
                  ))}
                </div>
              )}

              {matchingCatalogItems.length > 0 && (
                <div className="mp-qs-catalog-results">
                  {matchingCatalogItems.map((catIt) => {
                    const linkedStock = catIt.stock_item_id
                      ? stockByIdMap.get(String(catIt.stock_item_id))
                      : null;
                    const isSelected = draftItem.item_id === catIt.id;
                    const canQuickPlus = catIt.calc_type !== 'm2' && Number(catIt.price) > 0;
                    return (
                      <div
                        key={catIt.id}
                        role="button"
                        tabIndex={0}
                        className={`mp-qs-product-pill ${isSelected ? 'is-selected' : ''}`}
                        onClick={() => handleSelectCatalogProduct(catIt)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            handleSelectCatalogProduct(catIt);
                          }
                        }}
                        title="Clique para configurar quantidade/medidas ou use +1 para adicionar direto"
                      >
                        <div className="mp-qs-pp-main">
                          <strong className="mp-qs-pp-name">{catIt.name}</strong>
                          <div className="mp-qs-pp-meta">
                            <span>{catIt.category || 'Catálogo'}</span>
                            {linkedStock && (
                              <span
                                className={`mp-qs-stock-tag ${
                                  linkedStock.stock_status === 'out'
                                    ? 'is-out'
                                    : linkedStock.stock_status === 'low'
                                      ? 'is-low'
                                      : 'is-ok'
                                }`}
                              >
                                Estoque: {linkedStock.current_qty} {linkedStock.unit}
                              </span>
                            )}
                          </div>
                        </div>
                        <div className="mp-qs-pp-right">
                          <span className="mp-qs-pp-price">
                            {formatBRL(catIt.price)}
                            {catIt.calc_type === 'm2' ? '/m²' : `/${catIt.unit_label || 'un'}`}
                          </span>
                          {canQuickPlus && (
                            <button
                              type="button"
                              className="mp-qs-quick-plus"
                              title="Adicionar +1 unidade direto ao carrinho"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleQuickAddUnitProduct(catIt);
                              }}
                            >
                              +1
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Barra de configuração do item selecionado ou avulso */}
              <div className="mp-qs-add-box">
                <div className="mp-qs-selected-banner">
                  <span className="mp-qs-selected-label">
                    {draftItem.name.trim()
                      ? `Configurando: ${draftItem.name.trim()}`
                      : 'Selecione um item acima ou digite o nome na busca para adicionar'}
                  </span>
                  {draftItem.name.trim() && (
                    <span className="mp-qs-selected-mode-tag">
                      {draftItem.calc_type === 'm2' ? 'Cálculo por m²' : `Por ${draftItem.unit_label || 'un'}`}
                    </span>
                  )}
                </div>

                <div className="mp-qs-add-grid">
                  <div className="mp-form-group">
                    <label>Modo</label>
                    <select
                      value={draftItem.calc_type}
                      onChange={(e) =>
                        setDraftItem((prev) => ({ ...prev, calc_type: e.target.value }))
                      }
                    >
                      <option value="unit">Unidade (un)</option>
                      <option value="m2">Metro² (m²)</option>
                    </select>
                  </div>

                  {draftItem.calc_type === 'm2' && (
                    <>
                      <div className="mp-form-group">
                        <label>Largura (m)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={draftItem.width}
                          onChange={(e) =>
                            setDraftItem((prev) => ({ ...prev, width: e.target.value }))
                          }
                          onKeyDown={handleConfiguratorKeyDown}
                        />
                      </div>
                      <div className="mp-form-group">
                        <label>Altura (m)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          value={draftItem.height}
                          onChange={(e) =>
                            setDraftItem((prev) => ({ ...prev, height: e.target.value }))
                          }
                          onKeyDown={handleConfiguratorKeyDown}
                        />
                      </div>
                    </>
                  )}

                  <div className="mp-form-group">
                    <label>Qtd.</label>
                    <input
                      type="number"
                      step="1"
                      min="1"
                      value={draftItem.quantity}
                      onChange={(e) =>
                        setDraftItem((prev) => ({ ...prev, quantity: e.target.value }))
                      }
                      onKeyDown={handleConfiguratorKeyDown}
                    />
                  </div>

                  <div className="mp-form-group">
                    <label>Valor {draftItem.calc_type === 'm2' ? '(R$/m²)' : '(R$/un)'}</label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      placeholder="0,00"
                      value={draftItem.unit_price}
                      onChange={(e) =>
                        setDraftItem((prev) => ({ ...prev, unit_price: e.target.value }))
                      }
                      onKeyDown={handleConfiguratorKeyDown}
                    />
                  </div>

                  <div className="mp-form-group">
                    <label>Acabamento / Detalhe (Opcional)</label>
                    <input
                      type="text"
                      placeholder="Ex: Ilhós, recorte, fosco..."
                      value={draftItem.finishing}
                      onChange={(e) =>
                        setDraftItem((prev) => ({ ...prev, finishing: e.target.value }))
                      }
                      onKeyDown={handleConfiguratorKeyDown}
                    />
                  </div>
                </div>

                <div className="mp-qs-add-footer">
                  <div className="mp-qs-draft-preview">
                    {draftItem.calc_type === 'm2' && (
                      <span>Área: {draftPreview.m2.toFixed(2)} m² • </span>
                    )}
                    <span>Subtotal do item: </span>
                    <strong>{formatBRL(draftPreview.total)}</strong>
                  </div>
                  <button
                    type="button"
                    className="mp-qs-btn-add"
                    onClick={handleAddItemToCart}
                  >
                    <Plus size={15} />
                    <span>Adicionar Item</span>
                  </button>
                </div>
              </div>

              {/* Carrinho da Venda Rápida */}
              {cartItems.length > 0 ? (
                <div className="mp-qs-cart-list">
                  <div className="mp-qs-cart-header">
                    <span>
                      <ShoppingCart size={13} /> Itens da Venda ({cartItems.length})
                    </span>
                    <span>Subtotal: {formatBRL(cartSubtotal)}</span>
                  </div>
                  {cartItems.map((it) => (
                    <div key={it.uid} className="mp-qs-cart-row">
                      <div className="mp-qs-cart-info">
                        <strong>{it.name}</strong>
                        <small>
                          {it.calc_type === 'm2'
                            ? `${it.quantity}x (${it.width}m × ${it.height}m = ${Number(it.m2).toFixed(2)} m²) @ ${formatBRL(it.unit_price)}/m²`
                            : `${it.quantity} ${it.unit_label} @ ${formatBRL(it.unit_price)}`}
                          {it.finishing ? ` • ${it.finishing}` : ''}
                        </small>
                      </div>
                      <div className="mp-qs-cart-right">
                        <div className="mp-qs-qty-stepper">
                          <button
                            type="button"
                            title="Diminuir quantidade"
                            onClick={() => handleChangeCartItemQty(it.uid, -1)}
                          >
                            <Minus size={12} />
                          </button>
                          <span>{it.quantity}</span>
                          <button
                            type="button"
                            title="Aumentar quantidade"
                            onClick={() => handleChangeCartItemQty(it.uid, 1)}
                          >
                            <Plus size={12} />
                          </button>
                        </div>
                        <strong>{formatBRL(it.total)}</strong>
                        <button
                          type="button"
                          className="mp-btn-icon text-danger"
                          title="Remover item"
                          onClick={() =>
                            setCartItems((prev) => prev.filter((x) => x.uid !== it.uid))
                          }
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="mp-qs-cart-empty">
                  <Sparkles size={14} />
                  <span>Clique em <strong>+1</strong> em qualquer produto acima ou selecione e clique em &ldquo;Adicionar Item&rdquo;.</span>
                </div>
              )}
            </div>

            {/* 2. CLIENTE, PAGAMENTO & ENTREGA */}
            <div className="mp-qs-bottom-grid">
            <div className="mp-form-fieldset mp-qs-section">
              <div className="mp-fs-legend">
                <User size={14} /> 2. Dados do Cliente (Opcional / Balcão)
              </div>

              <div className="mp-form-group mp-client-autocomplete-wrap">
                <div className="mp-client-label-row">
                  <label>
                    Nome do Cliente / Empresa
                    {recognizedClient && (
                      <span
                        className="mp-client-recognized-badge"
                        style={{ marginLeft: 6 }}
                        title="Dados preenchidos automaticamente do cadastro de clientes"
                      >
                        <CheckCircle size={10} /> Cadastrado
                      </span>
                    )}
                  </label>
                  <button
                    type="button"
                    className="mp-qs-balcao-chip"
                    onClick={() => {
                      setClientId('');
                      setClientName('Cliente Balcão');
                      setClientPhone('');
                      setClientDocument('');
                      setClientEmail('');
                      setClientAddress('');
                      setClientNotes('');
                      setShowClientSuggestions(false);
                    }}
                  >
                    Cliente Balcão
                  </button>
                </div>
                <input
                  type="text"
                  autoComplete="off"
                  placeholder="Deixe vazio para Cliente Balcão ou busque cadastrado..."
                  value={clientName}
                  onFocus={() => setShowClientSuggestions(true)}
                  onBlur={() => setTimeout(() => setShowClientSuggestions(false), 160)}
                  onChange={(e) => {
                    setClientId('');
                    setClientName(e.target.value);
                    setShowClientSuggestions(true);
                  }}
                />
                {showClientSuggestions && matchingClients.length > 0 && (
                  <div className="mp-client-suggestions-menu">
                    <div className="mp-client-suggestions-head">
                      <User size={11} /> Clientes cadastrados ({matchingClients.length})
                    </div>
                    {matchingClients.map((cl) => (
                      <button
                        key={cl.id}
                        type="button"
                        className="mp-client-suggestion-item"
                        onMouseDown={(e) => {
                          e.preventDefault();
                          handleSelectClient(cl);
                        }}
                      >
                        <div className="mp-cs-main">
                          <strong>{cl.name}</strong>
                          {cl.cpf_cnpj && <span className="mp-cs-doc">{cl.cpf_cnpj}</span>}
                        </div>
                        <div className="mp-cs-meta">
                          {cl.phone && (
                            <span>
                              <Phone size={10} /> {cl.phone}
                            </span>
                          )}
                          {cl.email && (
                            <span>
                              <Mail size={10} /> {cl.email}
                            </span>
                          )}
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="mp-qs-client-grid-2" style={{ marginTop: 8 }}>
                <div className="mp-form-group">
                  <label>
                    <Phone size={12} /> WhatsApp / Telefone
                  </label>
                  <input
                    type="text"
                    placeholder="(95) 99999-9999"
                    value={clientPhone}
                    onChange={(e) => setClientPhone(formatPhoneBR(e.target.value))}
                  />
                </div>

                <div className="mp-form-group">
                  <label>
                    <CreditCard size={12} /> CPF / CNPJ
                  </label>
                  <input
                    type="text"
                    placeholder="000.000.000-00 ou CNPJ"
                    value={clientDocument}
                    onChange={(e) => setClientDocument(formatCpfCnpj(e.target.value))}
                  />
                </div>
              </div>

              <div className="mp-qs-client-grid-2" style={{ marginTop: 8 }}>
                <div className="mp-form-group">
                  <label>
                    <Mail size={12} /> E-mail (Opcional)
                  </label>
                  <input
                    type="email"
                    placeholder="cliente@empresa.com.br"
                    value={clientEmail}
                    onChange={(e) => setClientEmail(e.target.value)}
                  />
                </div>

                <div className="mp-form-group">
                  <label>
                    <MapPin size={12} /> Endereço do Cliente (Opcional)
                  </label>
                  <input
                    type="text"
                    placeholder="Ex: Av. Ville Roy, 1234 - Centro"
                    value={clientAddress}
                    onChange={(e) => setClientAddress(e.target.value)}
                  />
                </div>
              </div>

              <div className="mp-form-group" style={{ marginTop: 8 }}>
                <label>
                  <FileText size={12} /> Observação / Detalhes do Cliente (Opcional)
                </label>
                <input
                  type="text"
                  placeholder="Ponto de referência, contato secundário, horário de entrega..."
                  value={clientNotes}
                  onChange={(e) => setClientNotes(e.target.value)}
                />
              </div>

              <div className="mp-form-group" style={{ marginTop: 8 }}>
                <label>Destino da Venda</label>
                <div className="mp-qs-mode-toggle">
                  <button
                    type="button"
                    className={`mp-qs-mode-btn ${fulfillmentMode === 'balcao' ? 'is-active' : ''}`}
                    onClick={() => setFulfillmentMode('balcao')}
                  >
                    <PackageCheck size={14} />
                    <span>Pronta Entrega / Balcão</span>
                  </button>
                  <button
                    type="button"
                    className={`mp-qs-mode-btn ${fulfillmentMode === 'queue' ? 'is-active' : ''}`}
                    onClick={() => setFulfillmentMode('queue')}
                  >
                    <Printer size={14} />
                    <span>Enviar p/ Produção</span>
                  </button>
                </div>
              </div>

              {fulfillmentMode === 'queue' && (
                <div className="mp-qs-queue-opts">
                  <div className="mp-form-group">
                    <label>Etapa Inicial</label>
                    <select value={queueStage} onChange={(e) => setQueueStage(e.target.value)}>
                      <option value="Aguardando Arte">Aguardando Arte</option>
                      <option value="Em Produção">Em Produção</option>
                      <option value="Acabamento">Acabamento</option>
                      <option value="Pronto para Retirada">Pronto para Retirada</option>
                    </select>
                  </div>
                  <div className="mp-form-group">
                    <label>Previsão Entrega</label>
                    <input
                      type="date"
                      value={deliveryDate}
                      onChange={(e) => setDeliveryDate(e.target.value)}
                    />
                  </div>
                  <div className="mp-form-group">
                    <label>Prioridade</label>
                    <select value={priority} onChange={(e) => setPriority(e.target.value)}>
                      <option value="normal">Normal</option>
                      <option value="high">Alta</option>
                      <option value="urgent">Urgente</option>
                    </select>
                  </div>
                </div>
              )}
            </div>

            <div className="mp-form-fieldset mp-qs-section">
              <div className="mp-fs-legend">
                <DollarSign size={14} /> 3. Pagamento &amp; Fechamento
              </div>

              <div className="mp-qs-pay-grid">
                <div className="mp-form-group">
                  <label>Desconto (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={discountInput}
                    onChange={(e) => setDiscountInput(e.target.value)}
                  />
                </div>
                <div className="mp-form-group">
                  <label>Forma de Pagamento</label>
                  <select
                    value={paymentMethod}
                    onChange={(e) => setPaymentMethod(e.target.value)}
                  >
                    {QUICK_PAYMENT_METHODS.map((pm) => (
                      <option key={pm} value={pm}>
                        {pm}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="mp-form-group" style={{ marginTop: 8 }}>
                <div className="mp-client-label-row">
                  <label>Valor Pago Agora (R$)</label>
                  <div className="mp-qs-pay-shortcuts">
                    <button
                      type="button"
                      onClick={() => {
                        setIsPaidAutoSynced(true);
                        setPaidAmountInput(saleTotal.toFixed(2));
                      }}
                    >
                      100% Pago
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsPaidAutoSynced(false);
                        setPaidAmountInput((saleTotal * 0.5).toFixed(2));
                      }}
                    >
                      50% Sinal
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setIsPaidAutoSynced(false);
                        setPaidAmountInput('0');
                      }}
                    >
                      Pendente
                    </button>
                  </div>
                </div>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={paidAmountInput}
                  onChange={(e) => {
                    setIsPaidAutoSynced(false);
                    setPaidAmountInput(e.target.value);
                  }}
                />
              </div>

              <div className="mp-form-group" style={{ marginTop: 8 }}>
                <label>Observação (Opcional)</label>
                <input
                  type="text"
                  placeholder="Ex: Retirado no balcão, arte enviada no WhatsApp..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              <div className="mp-qs-total-banner">
                <div>
                  <span>Total da Venda Rápida</span>
                  {discountVal > 0 && (
                    <small>
                      Subtotal {formatBRL(cartSubtotal)} − Desconto {formatBRL(discountVal)}
                    </small>
                  )}
                </div>
                <strong>{formatBRL(saleTotal)}</strong>
              </div>
            </div>
            </div>
          </div>

          <div className="mp-qs-footer">
            <div className="mp-qs-notice-line">
              <AlertTriangle size={13} />
              <span>
                Gera automaticamente a O.S. (#VND) e dá baixa no Almoxarifado para itens vinculados.
              </span>
            </div>

            <div className="mp-qs-footer-actions">
              <div className="mp-qs-footer-total">
                <span>Total:</span>
                <strong>{formatBRL(saleTotal)}</strong>
              </div>
              <button type="button" className="mp-btn-cancel-modern" onClick={onClose}>
                <X size={15} /> Cancelar
              </button>
              <button
                type="submit"
                className="mp-qs-btn-submit"
                disabled={isSaving || cartItems.length === 0}
              >
                <CheckCircle size={16} />
                <span>{isSaving ? 'Registrando Venda...' : 'Concluir Venda Rápida'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
