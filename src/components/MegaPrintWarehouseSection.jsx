import React, { useState, useMemo } from 'react';
import {
  Package,
  Plus,
  Search,
  AlertTriangle,
  CheckCircle,
  XCircle,
  DollarSign,
  Layers,
  Edit,
  Trash2,
  ArrowUpCircle,
  ArrowDownCircle,
  History,
  X,
  Sliders,
  FileText,
  ShoppingBag,
  Tag,
  Copy,
  Share2,
  Bell,
} from 'lucide-react';
import {
  apiSaveMegaPrintStockItem,
  apiAdjustMegaPrintStock,
  apiDeleteMegaPrintStockItem,
} from '../utils/api';
import { alertDialog, confirmDialog } from '../utils/dialog';
import PaginationBar, { usePagination } from './PaginationBar';

const formatBRL = (v) =>
  (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const UNIT_LABELS = {
  m2: 'm²',
  m: 'm',
  un: 'un',
  folha: 'fls',
  chapa: 'chapa(s)',
  rolo: 'rolo(s)',
  litro: 'L',
};

export default function MegaPrintWarehouseSection({
  company = 'megaprint',
  stock = [],
  stockMovements = [],
  items = [],
  isManagerOrAdmin = false,
  sectionMode = 'warehouse',
  onSwitchToWarehouse = null,
  onRefresh,
}) {
  const isRestockMode = sectionMode === 'restock';
  const [search, setSearch] = useState('');
  const [filterView, setFilterView] = useState('ALL'); // 'ALL' | 'ALERTS' | 'OK' | 'MOVEMENTS'
  const [restockFilter, setRestockFilter] = useState('NEEDED'); // 'NEEDED' | 'PREVENTIVE' | 'ALL'

  // Modal de Cadastro / Edição de Item do Almoxarifado (com Estoque Mínimo e Vínculo ao Catálogo)
  const [isStockModalOpen, setIsStockModalOpen] = useState(false);
  const [isSavingStock, setIsSavingStock] = useState(false);
  const [catalogLinkSearch, setCatalogLinkSearch] = useState('');
  const [stockForm, setStockForm] = useState({
    id: '',
    name: '',
    category: 'Lonas & Banners',
    unit: 'un',
    current_qty: 0,
    min_qty: 5,
    unit_cost: 0,
    supplier: '',
    notes: '',
    linked_catalog_ids: [],
  });

  // Modal de Entrada / Reposição ou Ajuste de Saldo
  const [adjustModal, setAdjustModal] = useState(null); // { item, mode: 'entry' | 'out' | 'set' }
  const [isSavingAdjust, setIsSavingAdjust] = useState(false);
  const [adjustForm, setAdjustForm] = useState({
    quantity: 0,
    total_cost: 0,
    supplier: '',
    invoice_code: '',
    notes: '',
    record_purchase: true,
  });

  // Mapa de quais itens do catálogo consomem cada insumo do almoxarifado
  const linkedCatalogByStockId = useMemo(() => {
    const map = new Map();
    (items || []).forEach((it) => {
      if (it.stock_item_id) {
        const key = String(it.stock_item_id);
        if (!map.has(key)) map.set(key, []);
        map.get(key).push(it);
      }
    });
    return map;
  }, [items]);

  const metrics = useMemo(() => {
    let lowCount = 0;
    let outCount = 0;
    let okCount = 0;
    let preventiveCount = 0;
    let totalValue = 0;
    let estimatedRestockCost = 0;
    const alertItems = [];
    const preventiveItems = [];

    (stock || []).forEach((st) => {
      const curr = Number(st.current_qty) || 0;
      const minQ = Number(st.effective_min_qty ?? st.min_qty) || 0;
      const cost = Number(st.unit_cost) || 0;
      if (curr > 0 && cost > 0) {
        totalValue += curr * cost;
      }
      if (st.stock_status === 'out' || curr <= 0) {
        outCount++;
        const target = Math.max(minQ * 2, minQ || 5);
        const suggestedBuy = Math.max(1, target - Math.max(0, curr));
        estimatedRestockCost += suggestedBuy * cost;
        alertItems.push({ ...st, suggestedBuy, suggestedCost: suggestedBuy * cost });
      } else if (st.stock_status === 'low') {
        lowCount++;
        const target = Math.max(minQ * 2, minQ + 1);
        const suggestedBuy = Math.max(1, target - curr);
        estimatedRestockCost += suggestedBuy * cost;
        alertItems.push({ ...st, suggestedBuy, suggestedCost: suggestedBuy * cost });
      } else {
        okCount++;
        if (minQ > 0 && curr <= minQ * 1.5) {
          preventiveCount++;
          const target = minQ * 2;
          const suggestedBuy = Math.max(1, target - curr);
          preventiveItems.push({ ...st, isPreventive: true, suggestedBuy, suggestedCost: suggestedBuy * cost });
        }
      }
    });

    // Ordena itens em alerta: primeiro os esgotados (Em Falta), depois menor percentual em relação ao mínimo
    alertItems.sort((a, b) => {
      const aOut = a.stock_status === 'out' || Number(a.current_qty) <= 0 ? 0 : 1;
      const bOut = b.stock_status === 'out' || Number(b.current_qty) <= 0 ? 0 : 1;
      if (aOut !== bOut) return aOut - bOut;
      const aRatio = (Number(a.current_qty) || 0) / Math.max(1, Number(a.effective_min_qty ?? a.min_qty) || 1);
      const bRatio = (Number(b.current_qty) || 0) / Math.max(1, Number(b.effective_min_qty ?? b.min_qty) || 1);
      return aRatio - bRatio;
    });

    return {
      totalItems: stock.length,
      lowCount,
      outCount,
      alertCount: lowCount + outCount,
      preventiveCount,
      okCount,
      totalValue,
      estimatedRestockCost,
      alertItems,
      preventiveItems,
    };
  }, [stock]);

  const filteredStock = useMemo(() => {
    return (stock || []).filter((st) => {
      if (filterView === 'ALERTS' && st.stock_status !== 'out' && st.stock_status !== 'low') {
        return false;
      }
      if (filterView === 'OK' && (st.stock_status === 'out' || st.stock_status === 'low')) {
        return false;
      }
      if (search.trim()) {
        const q = search.toLowerCase();
        const linkedNames = (linkedCatalogByStockId.get(String(st.id)) || [])
          .map((i) => i.name.toLowerCase())
          .join(' ');
        return (
          String(st.name || '').toLowerCase().includes(q) ||
          String(st.category || '').toLowerCase().includes(q) ||
          String(st.supplier || '').toLowerCase().includes(q) ||
          linkedNames.includes(q)
        );
      }
      return true;
    });
  }, [stock, filterView, search, linkedCatalogByStockId]);

  const filteredMovements = useMemo(() => {
    if (!search.trim()) return stockMovements || [];
    const q = search.toLowerCase();
    return (stockMovements || []).filter(
      (mv) =>
        String(mv.stock_name || '').toLowerCase().includes(q) ||
        String(mv.reference_code || '').toLowerCase().includes(q) ||
        String(mv.notes || '').toLowerCase().includes(q) ||
        String(mv.actor_name || '').toLowerCase().includes(q)
    );
  }, [stockMovements, search]);

  const stockPagination = usePagination(filteredStock, {
    defaultPageSize: 50,
    storageKey: `mp_stock_${company}`,
  });

  const movementsPagination = usePagination(filteredMovements, {
    defaultPageSize: 50,
    storageKey: `mp_stock_movs_${company}`,
  });

  const normalizeSearchText = (str) =>
    String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase();

  const filteredLinkCatalogItems = useMemo(() => {
    const list = Array.isArray(items) ? items : [];
    const q = normalizeSearchText(catalogLinkSearch).trim();
    const linkedSet = new Set(stockForm.linked_catalog_ids || []);
    const matched = q
      ? list.filter((it) => {
          const name = normalizeSearchText(it.name);
          const cat = normalizeSearchText(it.category);
          const desc = normalizeSearchText(it.description);
          return name.includes(q) || cat.includes(q) || desc.includes(q);
        })
      : list;

    return [...matched].sort((a, b) => {
      const aLinked = linkedSet.has(a.id) ? 0 : 1;
      const bLinked = linkedSet.has(b.id) ? 0 : 1;
      if (aLinked !== bLinked) return aLinked - bLinked;
      return String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR');
    });
  }, [items, catalogLinkSearch, stockForm.linked_catalog_ids]);

  const handleOpenNewStock = () => {
    setCatalogLinkSearch('');
    setStockForm({
      id: '',
      name: '',
      category: 'Brindes & Promocional',
      unit: 'un',
      current_qty: 0,
      min_qty: 5,
      unit_cost: 0,
      supplier: '',
      notes: '',
      linked_catalog_ids: [],
    });
    setIsStockModalOpen(true);
  };

  const handleOpenEditStock = (st) => {
    setCatalogLinkSearch('');
    const linked = (linkedCatalogByStockId.get(String(st.id)) || []).map((c) => c.id);
    setStockForm({
      id: st.id,
      name: st.name || '',
      category: st.category || 'Insumos Gerais',
      unit: st.unit || 'un',
      current_qty: Number(st.current_qty) || 0,
      min_qty: Number(st.min_qty) || 0,
      unit_cost: Number(st.unit_cost) || 0,
      supplier: st.supplier || '',
      notes: st.notes || '',
      linked_catalog_ids: linked,
    });
    setIsStockModalOpen(true);
  };

  const handleOpenAdjust = (st, mode = 'entry') => {
    setAdjustModal({ item: st, mode });
    setAdjustForm({
      quantity: mode === 'set' ? Number(st.current_qty) || 0 : 0,
      total_cost: 0,
      supplier: st.supplier || '',
      invoice_code: '',
      notes: '',
      record_purchase: mode === 'entry',
    });
  };

  const handleSaveStockItem = async (e) => {
    e.preventDefault();
    if (!stockForm.name.trim()) return;
    setIsSavingStock(true);
    try {
      const res = await apiSaveMegaPrintStockItem(stockForm, company);
      if (res && res.success) {
        setIsStockModalOpen(false);
        if (onRefresh) await onRefresh();
      } else {
        await alertDialog({
          title: 'Erro ao Salvar',
          message: res?.error || 'Não foi possível salvar o item no Almoxarifado.',
          variant: 'danger',
        });
      }
    } catch (err) {
      await alertDialog({
        title: 'Erro de Conexão',
        message: err.message || 'Falha ao salvar item do estoque.',
        variant: 'danger',
      });
    } finally {
      setIsSavingStock(false);
    }
  };

  const handleSaveAdjust = async (e) => {
    e.preventDefault();
    if (!adjustModal?.item) return;
    setIsSavingAdjust(true);
    try {
      const res = await apiAdjustMegaPrintStock(
        {
          stock_id: adjustModal.item.id,
          mode: adjustModal.mode,
          ...adjustForm,
        },
        company
      );
      if (res && res.success) {
        setAdjustModal(null);
        if (onRefresh) await onRefresh();
      } else {
        await alertDialog({
          title: 'Erro ao Movimentar Estoque',
          message: res?.error || 'Não foi possível atualizar o saldo.',
          variant: 'danger',
        });
      }
    } catch (err) {
      await alertDialog({
        title: 'Erro de Conexão',
        message: err.message || 'Falha ao movimentar estoque.',
        variant: 'danger',
      });
    } finally {
      setIsSavingAdjust(false);
    }
  };

  const handleDeleteStock = async (st) => {
    const ok = await confirmDialog({
      title: 'Remover Insumo do Almoxarifado',
      message: `Deseja remover "${st.name}" do controle de estoque? Os produtos vinculados no catálogo continuarão ativos, apenas sem baixa automática deste insumo.`,
      confirmText: 'Remover',
      variant: 'danger',
    });
    if (!ok) return;
    await apiDeleteMegaPrintStockItem(st.id, company);
    if (onRefresh) await onRefresh();
  };

  const buildPurchaseListText = () => {
    const targetList =
      metrics.alertItems.length > 0
        ? metrics.alertItems
        : metrics.preventiveItems;
    if (targetList.length === 0) return '';

    const companyTitle = company === 'megafilmes' ? 'MegaFilmes' : 'Mega Print';
    const todayBR = new Date().toLocaleDateString('pt-BR');
    const lines = [
      `📦 *LISTA DE REPOSIÇÃO DE ESTOQUE — ${companyTitle.toUpperCase()}*`,
      `📅 Emitida em: ${todayBR}`,
      '',
    ];

    targetList.forEach((st, idx) => {
      const uLbl = UNIT_LABELS[st.unit] || st.unit;
      const isDec = st.unit === 'm2' || st.unit === 'm' || st.unit === 'litro';
      const currFmt = Number(st.current_qty || 0).toFixed(isDec ? 2 : 0);
      const minFmt = Number(st.effective_min_qty ?? st.min_qty ?? 0).toFixed(isDec ? 2 : 0);
      const buyFmt = Number(st.suggestedBuy || 1).toFixed(isDec ? 2 : 0);
      const statusTag =
        st.stock_status === 'out' || Number(st.current_qty) <= 0
          ? '🔴 EM FALTA'
          : st.stock_status === 'low'
            ? '🟡 ESTOQUE BAIXO'
            : '🟠 PREVENTIVO';
      lines.push(
        `${idx + 1}. *${st.name}* (${statusTag})`,
        `   • Saldo atual: ${currFmt} ${uLbl} (Mín: ${minFmt} ${uLbl})`,
        `   • Comprar sugerido: *+${buyFmt} ${uLbl}*${st.supplier ? ` | Fornecedor: ${st.supplier}` : ''}`
      );
    });

    if (metrics.estimatedRestockCost > 0) {
      lines.push('', `💰 *Estimativa Total:* ${formatBRL(metrics.estimatedRestockCost)}`);
    }
    return lines.join('\n');
  };

  const handleCopyPurchaseList = async () => {
    const txt = buildPurchaseListText();
    if (!txt) {
      await alertDialog({
        title: 'Estoque em Dia',
        message: 'Não há nenhum insumo em falta, estoque baixo ou atenção preventiva no momento.',
        variant: 'info',
      });
      return;
    }
    try {
      await navigator.clipboard.writeText(txt);
      await alertDialog({
        title: 'Lista de Compras Copiada!',
        message: 'A lista de reposição com quantidades sugeridas foi copiada para a área de transferência.',
        variant: 'info',
      });
    } catch {
      await alertDialog({
        title: 'Lista de Reposição',
        message: txt,
        variant: 'info',
      });
    }
  };

  const handleSharePurchaseListWhatsApp = async () => {
    const txt = buildPurchaseListText();
    if (!txt) {
      await alertDialog({
        title: 'Estoque em Dia',
        message: 'Não há nenhum insumo precisando de reposição no momento.',
        variant: 'info',
      });
      return;
    }
    window.open(`https://wa.me/?text=${encodeURIComponent(txt)}`, '_blank');
  };

  const restockDisplayList = useMemo(() => {
    let base = [];
    if (restockFilter === 'NEEDED') {
      base = metrics.alertItems;
    } else if (restockFilter === 'PREVENTIVE') {
      base = metrics.preventiveItems;
    } else {
      base = (stock || []).map((st) => {
        const foundAlert = metrics.alertItems.find((a) => String(a.id) === String(st.id));
        if (foundAlert) return foundAlert;
        const foundPrev = metrics.preventiveItems.find((p) => String(p.id) === String(st.id));
        if (foundPrev) return foundPrev;
        const minQ = Number(st.effective_min_qty ?? st.min_qty) || 0;
        const curr = Number(st.current_qty) || 0;
        const suggestedBuy = Math.max(0, minQ * 2 - curr);
        return { ...st, suggestedBuy, suggestedCost: suggestedBuy * (Number(st.unit_cost) || 0) };
      });
    }
    if (!search.trim()) return base;
    const q = search.toLowerCase();
    return base.filter(
      (st) =>
        String(st.name || '').toLowerCase().includes(q) ||
        String(st.category || '').toLowerCase().includes(q) ||
        String(st.supplier || '').toLowerCase().includes(q)
    );
  }, [restockFilter, metrics.alertItems, metrics.preventiveItems, stock, search]);

  const restockPagination = usePagination(restockDisplayList, {
    defaultPageSize: 50,
    storageKey: `mp_restock_${company}`,
  });

  return (
    <div className="mp-warehouse-wrap">
      {isRestockMode ? (
        <>
          {/* KPIs FOCADOS NA CENTRAL DE ALERTAS & REPOSIÇÃO */}
          <div className="mp-wh-kpi-grid mp-kpi-grid-hero">
            <div
              className={`mp-kpi-card mp-kpi-hero-card tone-red ${metrics.outCount > 0 ? 'has-live-alert' : ''} ${restockFilter === 'NEEDED' && metrics.outCount > 0 ? 'is-active-filter' : ''}`}
              onClick={() => setRestockFilter('NEEDED')}
            >
              <div className="mp-kpi-hero-top">
                <span className="mp-kpi-hero-title">Em Falta / Esgotados</span>
                <span className="mp-kpi-hero-icon">
                  <XCircle size={21} />
                </span>
              </div>
              <div className="mp-kpi-hero-value">{metrics.outCount}</div>
              <div className="mp-kpi-hero-sub">
                <span>
                  {metrics.outCount > 0 ? '🚨 Compra imediata necessária' : '✅ Nenhum insumo zerado'}
                </span>
              </div>
            </div>

            <div
              className={`mp-kpi-card mp-kpi-hero-card tone-amber ${metrics.lowCount > 0 ? 'has-live-alert' : ''} ${restockFilter === 'NEEDED' ? 'is-active-filter' : ''}`}
              onClick={() => setRestockFilter('NEEDED')}
            >
              <div className="mp-kpi-hero-top">
                <span className="mp-kpi-hero-title">Estoque Baixo (Alerta)</span>
                <span className="mp-kpi-hero-icon">
                  <AlertTriangle size={21} />
                </span>
              </div>
              <div className="mp-kpi-hero-value">{metrics.lowCount}</div>
              <div className="mp-kpi-hero-sub">
                <span>
                  {metrics.lowCount > 0 ? '⚠️ Atingiu o limite mínimo' : 'Nenhum insumo em estoque baixo'}
                </span>
              </div>
            </div>

            <div
              className={`mp-kpi-card mp-kpi-hero-card tone-cyan ${restockFilter === 'PREVENTIVE' ? 'is-active-filter' : ''}`}
              onClick={() => setRestockFilter('PREVENTIVE')}
              title="Insumos com saldo entre 100% e 150% do limite mínimo (atenção preventiva)"
            >
              <div className="mp-kpi-hero-top">
                <span className="mp-kpi-hero-title">Atenção Preventiva</span>
                <span className="mp-kpi-hero-icon">
                  <Bell size={21} />
                </span>
              </div>
              <div className="mp-kpi-hero-value">{metrics.preventiveCount}</div>
              <div className="mp-kpi-hero-sub">
                <span>
                  {metrics.preventiveCount > 0
                    ? 'Próximos de atingir o estoque mínimo'
                    : 'Todos os demais com folga saudável'}
                </span>
              </div>
            </div>

            <div
              className="mp-kpi-card mp-kpi-hero-card tone-cmyk-emerald"
              onClick={() => setRestockFilter('ALL')}
            >
              <div className="mp-kpi-hero-top">
                <span className="mp-kpi-hero-title">Estimativa p/ Reposição</span>
                <span className="mp-kpi-hero-icon">
                  <DollarSign size={21} />
                </span>
              </div>
              <div className="mp-kpi-hero-value is-currency">
                {formatBRL(metrics.estimatedRestockCost)}
              </div>
              <div className="mp-kpi-hero-sub">
                <span>Custo estimado p/ recompor estoque ideal</span>
              </div>
            </div>
          </div>

          {/* CABEÇALHO DA CENTRAL DE REPOSIÇÃO & LISTA DE COMPRAS */}
          <div className="mp-section-intro" style={{ marginTop: '12px' }}>
            <div>
              <h3>Central de Alertas &amp; Lista de Reposição</h3>
              <p>
                Acompanhe os insumos abaixo do mínimo, gere a lista automática de compra com quantidades sugeridas e registre entradas rapidamente.
              </p>
            </div>

            <div className="mp-restock-actions-row">
              <button
                type="button"
                className="mp-restock-btn-secondary"
                onClick={handleCopyPurchaseList}
                title="Copiar lista de compras formatada"
              >
                <Copy size={15} /> Copiar Lista
              </button>
              <button
                type="button"
                className="mp-restock-btn-wa"
                onClick={handleSharePurchaseListWhatsApp}
                title="Enviar lista de compras para o fornecedor ou comprador via WhatsApp"
              >
                <Share2 size={15} /> Enviar Lista (WhatsApp)
              </button>
            </div>
          </div>

          <div className="mp-wh-toolbar">
            <div className="mp-search-box" style={{ flex: '1 1 260px' }}>
              <Search size={15} />
              <input
                type="text"
                placeholder="Buscar insumo em alerta, categoria ou fornecedor..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              {search && (
                <button type="button" className="mp-clear-search" onClick={() => setSearch('')}>
                  <X size={14} />
                </button>
              )}
            </div>

            <div className="mp-wh-view-pills">
              <button
                type="button"
                className={`mp-chip mp-chip-urgent ${restockFilter === 'NEEDED' ? 'active' : ''}`}
                onClick={() => setRestockFilter('NEEDED')}
              >
                🚨 Precisam de Compra ({metrics.alertCount})
              </button>
              <button
                type="button"
                className={`mp-chip ${restockFilter === 'PREVENTIVE' ? 'active' : ''}`}
                onClick={() => setRestockFilter('PREVENTIVE')}
              >
                🟠 Atenção Preventiva ({metrics.preventiveCount})
              </button>
              <button
                type="button"
                className={`mp-chip ${restockFilter === 'ALL' ? 'active' : ''}`}
                onClick={() => setRestockFilter('ALL')}
              >
                📋 Todos os Insumos ({metrics.totalItems})
              </button>
            </div>
          </div>

          {restockFilter === 'NEEDED' && metrics.alertCount === 0 && !search.trim() ? (
            <div className="mp-restock-healthy-card">
              <div className="mp-restock-healthy-icon">
                <CheckCircle size={32} />
              </div>
              <div className="mp-restock-healthy-text">
                <h4>Estoque 100% Abastecido — Nenhum Alerta Ativo!</h4>
                <p>
                  Todos os <strong>{metrics.totalItems} insumo(s)</strong> do almoxarifado estão acima da quantidade mínima configurada.
                  Assim que uma venda aprovada reduzir qualquer item até o limite mínimo, o alerta aparecerá automaticamente aqui e no sino de notificações.
                </p>
              </div>
              <div className="mp-restock-healthy-btns">
                {metrics.preventiveCount > 0 && (
                  <button
                    type="button"
                    className="mp-restock-btn-secondary"
                    onClick={() => setRestockFilter('PREVENTIVE')}
                  >
                    Ver {metrics.preventiveCount} em Atenção Preventiva
                  </button>
                )}
                {onSwitchToWarehouse && (
                  <button
                    type="button"
                    className="mp-restock-btn-secondary"
                    onClick={onSwitchToWarehouse}
                  >
                    Ajustar Limites Mínimos
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="mp-table-responsive">
              <table className="mp-table">
                <thead>
                  <tr>
                    <th>Insumo &amp; Fornecedor</th>
                    <th>Produtos Vinculados</th>
                    <th>Saldo Atual</th>
                    <th>Mínimo Configurado</th>
                    <th>Sugestão de Compra</th>
                    <th>Custo Estimado</th>
                    <th>Situação</th>
                    {isManagerOrAdmin && <th style={{ textAlign: 'right' }}>Reposição Rápida</th>}
                  </tr>
                </thead>
                <tbody>
                  {restockDisplayList.length === 0 ? (
                    <tr>
                      <td colSpan={isManagerOrAdmin ? 8 : 7} style={{ textAlign: 'center', padding: '2rem', opacity: 0.65 }}>
                        Nenhum insumo encontrado neste filtro.
                      </td>
                    </tr>
                  ) : (
                    restockPagination.paginatedItems.map((st) => {
                      const uLbl = UNIT_LABELS[st.unit] || st.unit;
                      const isDec = st.unit === 'm2' || st.unit === 'm' || st.unit === 'litro';
                      const currFmt = Number(st.current_qty || 0).toFixed(isDec ? 2 : 0);
                      const minFmt = Number(st.effective_min_qty ?? st.min_qty ?? 0).toFixed(isDec ? 2 : 0);
                      const buyFmt = Number(st.suggestedBuy || 0).toFixed(isDec ? 2 : 0);
                      const linkedCats = linkedCatalogByStockId.get(String(st.id)) || [];

                      return (
                        <tr
                          key={st.id}
                          className={
                            st.stock_status === 'out'
                              ? 'mp-wh-row-out'
                              : st.stock_status === 'low'
                                ? 'mp-wh-row-low'
                                : ''
                          }
                        >
                          <td>
                            <div className="mp-catalog-item-cell">
                              <strong className="mp-catalog-item-title">{st.name}</strong>
                              <span className="mp-catalog-item-desc">
                                {st.category}
                                {st.supplier ? ` • Fornecedor: ${st.supplier}` : ' • Fornecedor não informado'}
                              </span>
                            </div>
                          </td>

                          <td>
                            {linkedCats.length > 0 ? (
                              <div className="mp-wh-linked-pills">
                                {linkedCats.slice(0, 2).map((c) => (
                                  <span key={c.id} className="mp-wh-linked-pill" title={c.name}>
                                    {c.name}
                                  </span>
                                ))}
                                {linkedCats.length > 2 && (
                                  <span className="mp-wh-linked-pill is-more">+{linkedCats.length - 2}</span>
                                )}
                              </div>
                            ) : (
                              <span style={{ fontSize: '0.76rem', opacity: 0.55 }}>Sem vínculo</span>
                            )}
                          </td>

                          <td>
                            <strong
                              className={`mp-wh-balance-num ${
                                st.stock_status === 'out'
                                  ? 'is-out'
                                  : st.stock_status === 'low'
                                    ? 'is-low'
                                    : 'is-ok'
                              }`}
                            >
                              {currFmt} {uLbl}
                            </strong>
                          </td>

                          <td>
                            <span
                              className="mp-wh-min-badge"
                              onClick={() => isManagerOrAdmin && handleOpenEditStock(st)}
                              style={{ cursor: isManagerOrAdmin ? 'pointer' : 'default' }}
                              title={isManagerOrAdmin ? 'Clique para ajustar o estoque mínimo' : ''}
                            >
                              🔔 Mín: <strong>{minFmt} {uLbl}</strong>
                            </span>
                          </td>

                          <td>
                            {Number(st.suggestedBuy) > 0 ? (
                              <span className="mp-restock-suggest-pill">
                                +{buyFmt} {uLbl}
                              </span>
                            ) : (
                              <span style={{ fontSize: '0.76rem', opacity: 0.6 }}>Abastecido</span>
                            )}
                          </td>

                          <td>
                            {Number(st.suggestedCost) > 0 ? (
                              <strong>{formatBRL(st.suggestedCost)}</strong>
                            ) : (
                              '—'
                            )}
                          </td>

                          <td>
                            {st.stock_status === 'out' ? (
                              <span className="mp-wh-status-pill is-out">🔴 Em Falta</span>
                            ) : st.stock_status === 'low' ? (
                              <span className="mp-wh-status-pill is-low">🟡 Estoque Baixo</span>
                            ) : st.isPreventive ? (
                              <span className="mp-wh-status-pill is-low">🟠 Preventivo</span>
                            ) : (
                              <span className="mp-wh-status-pill is-ok">🟢 Regular</span>
                            )}
                          </td>

                          {isManagerOrAdmin && (
                            <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                              <div className="mp-actions-cluster" style={{ justifyContent: 'flex-end' }}>
                                <button
                                  type="button"
                                  className="mp-wh-btn-entry"
                                  onClick={() => {
                                    setAdjustModal({ item: st, mode: 'entry' });
                                    const sug = Number(st.suggestedBuy) || 0;
                                    setAdjustForm({
                                      quantity: sug > 0 ? sug : 0,
                                      total_cost: sug > 0 && Number(st.unit_cost) > 0 ? Number((sug * Number(st.unit_cost)).toFixed(2)) : 0,
                                      supplier: st.supplier || '',
                                      invoice_code: '',
                                      notes: 'Reposição via Central de Alertas',
                                      record_purchase: true,
                                    });
                                  }}
                                  title="Registrar entrada já preenchida com a quantidade sugerida"
                                >
                                  <ArrowUpCircle size={14} /> + Repor Agora
                                </button>
                                <button
                                  type="button"
                                  className="mp-btn-icon"
                                  onClick={() => handleOpenEditStock(st)}
                                  title="Editar estoque mínimo ou fornecedor"
                                >
                                  <Edit size={15} />
                                </button>
                              </div>
                            </td>
                          )}
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
              <PaginationBar
                page={restockPagination.page}
                totalPages={restockPagination.totalPages}
                totalItems={restockPagination.totalItems}
                pageSize={restockPagination.pageSize}
                startIndex={restockPagination.startIndex}
                endIndex={restockPagination.endIndex}
                onPageChange={restockPagination.setPage}
                onPageSizeChange={restockPagination.setPageSize}
                itemLabel="alertas de reposição"
              />
            </div>
          )}
        </>
      ) : (
        <>
          {/* BANNER DE ALERTA DE ESTOQUE BAIXO / EM FALTA PARA GESTORES & ADMINISTRADORES */}
      {metrics.alertItems.length > 0 && (
        <div className="mp-wh-alert-banner" role="alert">
          <div className="mp-wh-alert-head">
            <div className="mp-wh-alert-title">
              <AlertTriangle size={18} />
              <strong>
                Alerta de Reposição do Almoxarifado ({metrics.alertItems.length}{' '}
                {metrics.alertItems.length === 1 ? 'insumo precisa' : 'insumos precisam'} de compra)
              </strong>
            </div>
            <span>As vendas continuam liberadas normalmente, mas providencie a aquisição dos itens abaixo:</span>
          </div>

          <div className="mp-wh-alert-chips">
            {metrics.alertItems.map((al) => {
              const isOut = al.stock_status === 'out' || Number(al.current_qty) <= 0;
              const uLbl = UNIT_LABELS[al.unit] || al.unit;
              return (
                <div key={al.id} className={`mp-wh-alert-chip ${isOut ? 'is-out' : 'is-low'}`}>
                  <span className="mp-wh-ac-dot" />
                  <strong>{al.name}:</strong>
                  <span>
                    {Number(al.current_qty).toFixed(al.unit === 'm2' || al.unit === 'm' ? 2 : 0)} {uLbl}
                    {al.effective_min_qty > 0 ? ` (mín: ${al.effective_min_qty} ${uLbl})` : ''}
                  </span>
                  {isManagerOrAdmin && (
                    <button
                      type="button"
                      className="mp-wh-ac-repor-btn"
                      onClick={() => handleOpenAdjust(al, 'entry')}
                    >
                      + Repor
                    </button>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* KPIs DO ALMOXARIFADO (HERO CARDS COM PERSONALIDADE & DESTAQUE) */}
      <div className="mp-wh-kpi-grid mp-kpi-grid-hero">
        <div
          className={`mp-kpi-card mp-kpi-hero-card tone-cyan ${filterView === 'ALL' ? 'is-active-filter' : ''}`}
          onClick={() => setFilterView('ALL')}
        >
          <div className="mp-kpi-hero-top">
            <span className="mp-kpi-hero-title">Insumos no Almoxarifado</span>
            <span className="mp-kpi-hero-icon">
              <Package size={21} />
            </span>
          </div>
          <div className="mp-kpi-hero-value">{metrics.totalItems}</div>
          <div className="mp-kpi-hero-sub">
            <span>✅ {metrics.okCount} item(ns) com saldo saudável</span>
          </div>
        </div>

        <div
          className={`mp-kpi-card mp-kpi-hero-card tone-amber ${metrics.lowCount > 0 ? 'has-live-alert' : ''} ${filterView === 'ALERTS' ? 'is-active-filter' : ''}`}
          onClick={() => setFilterView('ALERTS')}
        >
          <div className="mp-kpi-hero-top">
            <span className="mp-kpi-hero-title">Estoque Baixo (Comprar)</span>
            <span className="mp-kpi-hero-icon">
              <AlertTriangle size={21} />
            </span>
          </div>
          <div className="mp-kpi-hero-value">{metrics.lowCount}</div>
          <div className="mp-kpi-hero-sub">
            <span>
              {metrics.lowCount > 0 ? '⚠️ Abaixo do limite mínimo definido' : 'Nenhum insumo em alerta baixo'}
            </span>
          </div>
        </div>

        <div
          className={`mp-kpi-card mp-kpi-hero-card tone-red ${metrics.outCount > 0 ? 'has-live-alert' : ''} ${filterView === 'ALERTS' && metrics.outCount > 0 ? 'is-active-filter' : ''}`}
          onClick={() => setFilterView('ALERTS')}
        >
          <div className="mp-kpi-hero-top">
            <span className="mp-kpi-hero-title">Em Falta / Zerados</span>
            <span className="mp-kpi-hero-icon">
              <XCircle size={21} />
            </span>
          </div>
          <div className="mp-kpi-hero-value">{metrics.outCount}</div>
          <div className="mp-kpi-hero-sub">
            <span>
              {metrics.outCount > 0 ? '🚨 Providenciar reposição imediata' : 'Zero materiais esgotados'}
            </span>
          </div>
        </div>

        <div
          className="mp-kpi-card mp-kpi-hero-card tone-cmyk-emerald"
          onClick={() => setFilterView('OK')}
          title="Clique para filtrar itens com estoque abastecido"
        >
          <div className="mp-kpi-hero-top">
            <span className="mp-kpi-hero-title">Valor Estimado em Estoque</span>
            <span className="mp-kpi-hero-icon">
              <DollarSign size={21} />
            </span>
          </div>
          <div className="mp-kpi-hero-value is-currency">{formatBRL(metrics.totalValue)}</div>
          <div className="mp-kpi-hero-sub">
            <span>Capital investido em insumos físicos</span>
          </div>
        </div>
      </div>

      {/* CABEÇALHO E FILTROS DO ALMOXARIFADO */}
      <div className="mp-section-intro" style={{ marginTop: '12px' }}>
        <div>
          <h3>Almoxarifado &amp; Controle de Estoque Integrado</h3>
          <p>
            Cada venda aprovada debita automaticamente os insumos vinculados. Defina o estoque mínimo de canecas, lonas, papéis e chapas para receber alertas de compra.
          </p>
        </div>

        {isManagerOrAdmin && (
          <button type="button" className="mp-btn-action-primary" onClick={handleOpenNewStock}>
            <Plus size={16} /> Cadastrar Insumo / Produto em Estoque
          </button>
        )}
      </div>

      <div className="mp-wh-toolbar">
        <div className="mp-search-box" style={{ flex: '1 1 260px' }}>
          <Search size={15} />
          <input
            type="text"
            placeholder="Buscar insumo (ex: caneca, lona 440g, folha A4, acrílico), fornecedor ou O.S..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {search && (
            <button type="button" className="mp-clear-search" onClick={() => setSearch('')}>
              <X size={14} />
            </button>
          )}
        </div>

        <div className="mp-wh-view-pills">
          <button
            type="button"
            className={`mp-chip ${filterView === 'ALL' ? 'active' : ''}`}
            onClick={() => setFilterView('ALL')}
          >
            Todos ({metrics.totalItems})
          </button>
          <button
            type="button"
            className={`mp-chip mp-chip-urgent ${filterView === 'ALERTS' ? 'active' : ''}`}
            onClick={() => setFilterView('ALERTS')}
          >
            🚨 Em Alerta / Comprar ({metrics.alertCount})
          </button>
          <button
            type="button"
            className={`mp-chip ${filterView === 'OK' ? 'active' : ''}`}
            onClick={() => setFilterView('OK')}
          >
            ✅ Estoque Regular ({metrics.okCount})
          </button>
          <button
            type="button"
            className={`mp-chip ${filterView === 'MOVEMENTS' ? 'active' : ''}`}
            onClick={() => setFilterView('MOVEMENTS')}
          >
            <History size={13} style={{ verticalAlign: '-2px', marginRight: 4 }} />
            Extrato de Saídas &amp; Entradas ({stockMovements.length})
          </button>
        </div>
      </div>

      {/* TABELA DE EXTRATO DE MOVIMENTAÇÕES OU TABELA DE ESTOQUE ATUAL */}
      {filterView === 'MOVEMENTS' ? (
        <div className="mp-table-responsive">
          <table className="mp-table">
            <thead>
              <tr>
                <th>Data / Hora</th>
                <th>Insumo / Material</th>
                <th>Operação</th>
                <th>Ref. / O.S.</th>
                <th>Movimentação</th>
                <th>Saldo Após</th>
                <th>Responsável</th>
                <th>Detalhes</th>
              </tr>
            </thead>
            <tbody>
              {filteredMovements.length === 0 ? (
                <tr>
                  <td colSpan={8} style={{ textAlign: 'center', padding: '2rem', opacity: 0.6 }}>
                    Nenhuma movimentação de estoque registrada ainda.
                  </td>
                </tr>
              ) : (
                movementsPagination.paginatedItems.map((mv) => {
                  const isPositive = Number(mv.qty_delta) >= 0;
                  const dtStr = mv.created_at
                    ? new Date(mv.created_at.replace(' ', 'T')).toLocaleString('pt-BR', {
                        day: '2-digit',
                        month: '2-digit',
                        year: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })
                    : '—';

                  const typeLabel =
                    mv.movement_type === 'sale_debit'
                      ? '📤 Baixa por Venda/O.S.'
                      : mv.movement_type === 'sale_reversal'
                        ? '↩️ Estorno de O.S.'
                        : mv.movement_type === 'entry'
                          ? '📥 Entrada / Compra'
                          : '⚖️ Ajuste Manual';

                  return (
                    <tr key={mv.id}>
                      <td style={{ whiteSpace: 'nowrap', fontSize: '0.78rem' }}>{dtStr}</td>
                      <td><strong>{mv.stock_name}</strong></td>
                      <td>
                        <span className={`mp-badge ${isPositive ? 'mp-badge-approved' : 'mp-badge-pending'}`}>
                          {typeLabel}
                        </span>
                      </td>
                      <td>
                        {mv.reference_code ? (
                          <strong className="mp-code-tag">#{String(mv.reference_code).replace(/^#/, '')}</strong>
                        ) : (
                          '—'
                        )}
                      </td>
                      <td style={{ fontWeight: 800, color: isPositive ? '#34d399' : '#f87171' }}>
                        {isPositive ? `+${mv.qty_delta}` : mv.qty_delta}
                      </td>
                      <td><strong>{mv.balance_after}</strong></td>
                      <td>{mv.actor_name || 'Sistema'}</td>
                      <td style={{ fontSize: '0.78rem', opacity: 0.82 }}>{mv.notes || '—'}</td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          <PaginationBar
            page={movementsPagination.page}
            totalPages={movementsPagination.totalPages}
            totalItems={movementsPagination.totalItems}
            pageSize={movementsPagination.pageSize}
            startIndex={movementsPagination.startIndex}
            endIndex={movementsPagination.endIndex}
            onPageChange={movementsPagination.setPage}
            onPageSizeChange={movementsPagination.setPageSize}
            itemLabel="movimentações"
          />
        </div>
      ) : (
        <div className="mp-table-responsive">
          <table className="mp-table">
            <thead>
              <tr>
                <th>Insumo / Produto no Almoxarifado</th>
                <th>Itens do Catálogo Vinculados</th>
                <th>Saldo Atual</th>
                <th>Estoque Mínimo (Alerta)</th>
                <th>Custo Unit.</th>
                <th>Status</th>
                {isManagerOrAdmin && <th style={{ textAlign: 'right' }}>Ações</th>}
              </tr>
            </thead>
            <tbody>
              {filteredStock.length === 0 ? (
                <tr>
                  <td colSpan={isManagerOrAdmin ? 7 : 6} style={{ textAlign: 'center', padding: '2rem', opacity: 0.6 }}>
                    Nenhum insumo encontrado neste filtro.
                  </td>
                </tr>
              ) : (
                stockPagination.paginatedItems.map((st) => {
                  const uLbl = UNIT_LABELS[st.unit] || st.unit;
                  const isDecimalUnit = st.unit === 'm2' || st.unit === 'm' || st.unit === 'litro';
                  const currFormatted = Number(st.current_qty || 0).toFixed(isDecimalUnit ? 2 : 0);
                  const minFormatted = Number(st.effective_min_qty || st.min_qty || 0).toFixed(isDecimalUnit ? 2 : 0);
                  const refCap = Math.max(
                    Number(st.reference_qty) || 0,
                    Number(st.current_qty) || 0,
                    (Number(st.effective_min_qty) || 1) * 3
                  );
                  const pct = Math.max(0, Math.min(100, Math.round(((Number(st.current_qty) || 0) / refCap) * 100)));
                  const linkedCats = linkedCatalogByStockId.get(String(st.id)) || [];

                  return (
                    <tr key={st.id} className={st.stock_status === 'out' ? 'mp-wh-row-out' : st.stock_status === 'low' ? 'mp-wh-row-low' : ''}>
                      <td>
                        <div className="mp-catalog-item-cell">
                          <strong className="mp-catalog-item-title">{st.name}</strong>
                          <span className="mp-catalog-item-desc">
                            {st.category}
                            {st.supplier ? ` • Fornecedor: ${st.supplier}` : ''}
                          </span>
                        </div>
                      </td>

                      <td>
                        {linkedCats.length > 0 ? (
                          <div className="mp-wh-linked-pills">
                            {linkedCats.slice(0, 3).map((c) => (
                              <span key={c.id} className="mp-wh-linked-pill" title={c.name}>
                                {c.name}
                              </span>
                            ))}
                            {linkedCats.length > 3 && (
                              <span className="mp-wh-linked-pill is-more">+{linkedCats.length - 3}</span>
                            )}
                          </div>
                        ) : (
                          <span style={{ fontSize: '0.76rem', opacity: 0.55 }}>Sem vínculo no catálogo</span>
                        )}
                      </td>

                      <td style={{ minWidth: '155px' }}>
                        <div className="mp-wh-balance-cell">
                          <strong
                            className={`mp-wh-balance-num ${
                              st.stock_status === 'out'
                                ? 'is-out'
                                : st.stock_status === 'low'
                                  ? 'is-low'
                                  : 'is-ok'
                            }`}
                          >
                            {currFormatted} {uLbl}
                          </strong>
                          <div className="mp-wh-gauge">
                            <div
                              className={`mp-wh-gauge-fill ${
                                st.stock_status === 'out'
                                  ? 'is-out'
                                  : st.stock_status === 'low'
                                    ? 'is-low'
                                    : 'is-ok'
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                      </td>

                      <td>
                        <span
                          className="mp-wh-min-badge"
                          onClick={() => isManagerOrAdmin && handleOpenEditStock(st)}
                          style={{ cursor: isManagerOrAdmin ? 'pointer' : 'default' }}
                          title={isManagerOrAdmin ? 'Clique para alterar a quantidade mínima de alerta' : ''}
                        >
                          🔔 Mín: <strong>{minFormatted} {uLbl}</strong>
                        </span>
                      </td>

                      <td>
                        {Number(st.unit_cost) > 0 ? `${formatBRL(st.unit_cost)} /${uLbl}` : '—'}
                      </td>

                      <td>
                        {st.stock_status === 'out' ? (
                          <span className="mp-wh-status-pill is-out">🔴 Em Falta</span>
                        ) : st.stock_status === 'low' ? (
                          <span className="mp-wh-status-pill is-low">🟡 Estoque Baixo</span>
                        ) : (
                          <span className="mp-wh-status-pill is-ok">🟢 Regular</span>
                        )}
                      </td>

                      {isManagerOrAdmin && (
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div className="mp-actions-cluster" style={{ justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              className="mp-wh-btn-entry"
                              onClick={() => handleOpenAdjust(st, 'entry')}
                              title="Registrar Entrada / Reposição deste insumo"
                            >
                              <ArrowUpCircle size={14} /> Repor
                            </button>
                            <button
                              type="button"
                              className="mp-btn-icon"
                              onClick={() => handleOpenAdjust(st, 'out')}
                              title="Registrar baixa avulsa / perda"
                            >
                              <ArrowDownCircle size={15} />
                            </button>
                            <button
                              type="button"
                              className="mp-btn-icon"
                              onClick={() => handleOpenEditStock(st)}
                              title="Editar insumo, estoque mínimo e vínculos"
                            >
                              <Edit size={15} />
                            </button>
                            <button
                              type="button"
                              className="mp-btn-icon text-danger"
                              onClick={() => handleDeleteStock(st)}
                              title="Remover do Almoxarifado"
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        </td>
                      )}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
          <PaginationBar
            page={stockPagination.page}
            totalPages={stockPagination.totalPages}
            totalItems={stockPagination.totalItems}
            pageSize={stockPagination.pageSize}
            startIndex={stockPagination.startIndex}
            endIndex={stockPagination.endIndex}
            onPageChange={stockPagination.setPage}
            onPageSizeChange={stockPagination.setPageSize}
            itemLabel="insumos"
          />
        </div>
      )}
        </>
      )}

      {/* MODAL 1: CADASTRAR / EDITAR INSUMO DO ALMOXARIFADO & ESTOQUE MÍNIMO */}
      {isStockModalOpen && (
        <div className="mp-modal-overlay">
          <div className="mp-modal-card mp-item-modal-card mp-exec-modal-wide" onClick={(e) => e.stopPropagation()}>
            <div className="mp-modal-header mp-item-modal-header">
              <div className="mp-modal-title">
                <div className="mp-modal-title-icon">
                  <Package size={20} className="text-orange" />
                </div>
                <div>
                  <strong>
                    {stockForm.id ? 'Configurar Insumo & Estoque Mínimo' : 'Novo Insumo / Produto no Almoxarifado'}
                  </strong>
                  <span className="mp-modal-subtitle">
                    Defina saldo atual, quantidade mínima para alerta de compra e produtos vinculados
                  </span>
                </div>
              </div>
              <button type="button" className="mp-btn-close" onClick={() => setIsStockModalOpen(false)}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveStockItem} className="mp-item-form-modern">
              <div className="mp-form-section-card">
                <div className="mp-form-group">
                  <label>
                    <Tag size={13} className="text-orange" />
                    <span>Nome do Insumo ou Produto Físico *</span>
                  </label>
                  <input
                    type="text"
                    required
                    className="mp-input-styled"
                    placeholder="Ex: Caneca Branca Sublimática 325ml, Bobina Lona 440g, Papel Fotográfico A4..."
                    value={stockForm.name}
                    onChange={(e) => setStockForm({ ...stockForm, name: e.target.value })}
                  />
                </div>

                <div className="mp-form-grid-2">
                  <div className="mp-form-group">
                    <label>
                      <Layers size={13} className="text-purple" />
                      <span>Categoria</span>
                    </label>
                    <input
                      type="text"
                      list="mp-wh-cats"
                      className="mp-input-styled"
                      value={stockForm.category}
                      onChange={(e) => setStockForm({ ...stockForm, category: e.target.value })}
                    />
                    <datalist id="mp-wh-cats">
                      <option value="Lonas & Banners" />
                      <option value="Adesivos & Vinis" />
                      <option value="Papelaria & Impressão" />
                      <option value="Placas & Sinalização" />
                      <option value="Brindes & Promocional" />
                      <option value="Tintas & Acabamento" />
                    </datalist>
                  </div>

                  <div className="mp-form-group">
                    <label>
                      <Sliders size={13} className="text-blue" />
                      <span>Unidade de Controle no Estoque</span>
                    </label>
                    <select
                      className="mp-select-styled"
                      value={stockForm.unit}
                      onChange={(e) => setStockForm({ ...stockForm, unit: e.target.value })}
                    >
                      <option value="un">Unidades / Peças (ex: Canecas, Brindes)</option>
                      <option value="m2">Metros Quadrados — m² (ex: Lonas, Vinis, Chapas)</option>
                      <option value="m">Metros Lineares — m (ex: Bobinas por metro)</option>
                      <option value="folha">Folhas (ex: Sulfite A4, Papel Fotográfico)</option>
                      <option value="chapa">Chapas Inteiras (ex: Acrílico, ACM, PS)</option>
                      <option value="litro">Litros (ex: Tintas Eco-Solvente / UV)</option>
                    </select>
                  </div>
                </div>
              </div>

              <div className="mp-form-section-card">
                <div className="mp-form-grid-3">
                  <div className="mp-form-group">
                    <label>
                      <Package size={13} className="text-emerald" />
                      <span>Saldo Atual em Estoque</span>
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      className="mp-input-styled font-bold"
                      value={stockForm.current_qty}
                      onChange={(e) =>
                        setStockForm({ ...stockForm, current_qty: parseFloat(e.target.value) || 0 })
                      }
                    />
                  </div>

                  <div className="mp-form-group">
                    <label>
                      <AlertTriangle size={13} className="text-amber" />
                      <span>Qtd. Mínima p/ Alerta *</span>
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      className="mp-input-styled font-bold"
                      value={stockForm.min_qty}
                      onChange={(e) =>
                        setStockForm({ ...stockForm, min_qty: parseFloat(e.target.value) || 0 })
                      }
                    />
                  </div>

                  <div className="mp-form-group">
                    <label>
                      <DollarSign size={13} />
                      <span>Custo Unitário (R$)</span>
                    </label>
                    <div className="mp-input-currency-wrapper">
                      <span className="mp-currency-prefix">R$</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="mp-input-styled mp-input-with-prefix"
                        value={stockForm.unit_cost}
                        onChange={(e) =>
                          setStockForm({ ...stockForm, unit_cost: parseFloat(e.target.value) || 0 })
                        }
                      />
                    </div>
                  </div>
                </div>

                <div className="mp-form-grid-2" style={{ marginTop: '10px' }}>
                  <div className="mp-form-group">
                    <label>
                      <ShoppingBag size={13} />
                      <span>Fornecedor Habitual</span>
                    </label>
                    <input
                      type="text"
                      className="mp-input-styled"
                      placeholder="Ex: Distribuidora Norte / SublimaBR..."
                      value={stockForm.supplier}
                      onChange={(e) => setStockForm({ ...stockForm, supplier: e.target.value })}
                    />
                  </div>

                  <div className="mp-form-group">
                    <label>
                      <FileText size={13} />
                      <span>Observações</span>
                    </label>
                    <input
                      type="text"
                      className="mp-input-styled"
                      placeholder="Local na prateleira, código, especificação..."
                      value={stockForm.notes}
                      onChange={(e) => setStockForm({ ...stockForm, notes: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              {/* Vínculo Direto com Produtos do Catálogo */}
              {items.length > 0 && (
                <div className="mp-form-section-card">
                  <div className="mp-form-group">
                    <label>
                      <Layers size={13} className="text-cyan" />
                      <span>
                        Produtos / Serviços do Catálogo que consomem este insumo ({stockForm.linked_catalog_ids.length} vinculado(s))
                      </span>
                    </label>

                    {stockForm.linked_catalog_ids.length > 0 && (
                      <div className="mp-wh-linked-summary">
                        {stockForm.linked_catalog_ids.map((linkedId) => {
                          const catObj = items.find((it) => it.id === linkedId);
                          if (!catObj) return null;
                          return (
                            <span key={linkedId} className="mp-wh-linked-pill">
                              <span>✓ {catObj.name}</span>
                              <button
                                type="button"
                                aria-label={`Desvincular ${catObj.name}`}
                                onClick={() =>
                                  setStockForm((prev) => ({
                                    ...prev,
                                    linked_catalog_ids: prev.linked_catalog_ids.filter((id) => id !== linkedId),
                                  }))
                                }
                              >
                                <X size={11} />
                              </button>
                            </span>
                          );
                        })}
                      </div>
                    )}

                    <div className="mp-wh-catalog-search-bar">
                      <Search size={14} className="mp-wh-catalog-search-icon" />
                      <input
                        type="text"
                        className="mp-wh-catalog-search-input"
                        placeholder="Digite para filtrar e carregar produtos/serviços do catálogo..."
                        value={catalogLinkSearch}
                        onChange={(e) => setCatalogLinkSearch(e.target.value)}
                      />
                      {catalogLinkSearch && (
                        <button
                          type="button"
                          className="mp-wh-catalog-search-clear"
                          title="Limpar busca"
                          onClick={() => setCatalogLinkSearch('')}
                        >
                          <X size={13} />
                        </button>
                      )}
                      <span className="mp-wh-catalog-search-count">
                        {filteredLinkCatalogItems.length} de {items.length}
                      </span>
                    </div>

                    <div className="mp-wh-catalog-link-grid">
                      {filteredLinkCatalogItems.length === 0 ? (
                        <div className="mp-wh-catalog-empty">
                          Nenhum produto ou serviço encontrado para &ldquo;{catalogLinkSearch}&rdquo;.
                        </div>
                      ) : (
                        filteredLinkCatalogItems.map((catIt) => {
                          const isChecked = stockForm.linked_catalog_ids.includes(catIt.id);
                          return (
                            <button
                              key={catIt.id}
                              type="button"
                              className={`mp-wh-cat-chip ${isChecked ? 'is-selected' : ''}`}
                              onClick={() => {
                                setStockForm((prev) => {
                                  const exists = prev.linked_catalog_ids.includes(catIt.id);
                                  const next = exists
                                    ? prev.linked_catalog_ids.filter((id) => id !== catIt.id)
                                    : [...prev.linked_catalog_ids, catIt.id];
                                  return { ...prev, linked_catalog_ids: next };
                                });
                              }}
                            >
                              <span>{isChecked ? '✓' : '+'}</span>
                              <span>{catIt.name}</span>
                            </button>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
              )}

              <div className="mp-modal-actions mp-item-modal-actions">
                <button
                  type="button"
                  className="mp-btn-cancel-modern"
                  onClick={() => setIsStockModalOpen(false)}
                >
                  <X size={15} /> Cancelar
                </button>
                <button type="submit" className="mp-btn-action-primary-modern" disabled={isSavingStock}>
                  <CheckCircle size={16} /> {isSavingStock ? 'Salvando...' : 'Salvar no Almoxarifado'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MODAL 2: ENTRADA / REPOSIÇÃO OU BAIXA AVULSA DE ESTOQUE */}
      {adjustModal && (
        <div className="mp-modal-overlay">
          <div className="mp-modal-card mp-item-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="mp-modal-header mp-item-modal-header">
              <div className="mp-modal-title">
                <div className="mp-modal-title-icon">
                  {adjustModal.mode === 'entry' ? (
                    <ArrowUpCircle size={20} className="text-emerald" />
                  ) : (
                    <ArrowDownCircle size={20} className="text-orange" />
                  )}
                </div>
                <div>
                  <strong>
                    {adjustModal.mode === 'entry'
                      ? `Repor Estoque: ${adjustModal.item.name}`
                      : `Baixa / Ajuste: ${adjustModal.item.name}`}
                  </strong>
                  <span className="mp-modal-subtitle">
                    Saldo atual: {adjustModal.item.current_qty}{' '}
                    {UNIT_LABELS[adjustModal.item.unit] || adjustModal.item.unit} • Mínimo:{' '}
                    {adjustModal.item.effective_min_qty || adjustModal.item.min_qty}{' '}
                    {UNIT_LABELS[adjustModal.item.unit] || adjustModal.item.unit}
                  </span>
                </div>
              </div>
              <button type="button" className="mp-btn-close" onClick={() => setAdjustModal(null)}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveAdjust} className="mp-item-form-modern">
              <div className="mp-form-section-card">
                <div className="mp-form-grid-2">
                  <div className="mp-form-group">
                    <label>
                      <Package size={13} />
                      <span>
                        {adjustModal.mode === 'entry'
                          ? `Quantidade Adquirida (${UNIT_LABELS[adjustModal.item.unit] || adjustModal.item.unit}) *`
                          : `Quantidade a Descontar (${UNIT_LABELS[adjustModal.item.unit] || adjustModal.item.unit}) *`}
                      </span>
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      required
                      className="mp-input-styled font-bold"
                      value={adjustForm.quantity}
                      onChange={(e) =>
                        setAdjustForm({ ...adjustForm, quantity: parseFloat(e.target.value) || 0 })
                      }
                    />
                  </div>

                  {adjustModal.mode === 'entry' && (
                    <div className="mp-form-group">
                      <label>
                        <DollarSign size={13} className="text-emerald" />
                        <span>Valor Total Pago na Compra (R$)</span>
                      </label>
                      <div className="mp-input-currency-wrapper">
                        <span className="mp-currency-prefix">R$</span>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          className="mp-input-styled mp-input-with-prefix"
                          value={adjustForm.total_cost}
                          onChange={(e) =>
                            setAdjustForm({ ...adjustForm, total_cost: parseFloat(e.target.value) || 0 })
                          }
                        />
                      </div>
                    </div>
                  )}
                </div>

                {adjustModal.mode === 'entry' && (
                  <>
                    <div className="mp-form-grid-2" style={{ marginTop: '10px' }}>
                      <div className="mp-form-group">
                        <label>Fornecedor</label>
                        <input
                          type="text"
                          className="mp-input-styled"
                          placeholder="Ex: Distribuidora Norte"
                          value={adjustForm.supplier}
                          onChange={(e) => setAdjustForm({ ...adjustForm, supplier: e.target.value })}
                        />
                      </div>
                      <div className="mp-form-group">
                        <label>Nº Nota Fiscal / Pedido</label>
                        <input
                          type="text"
                          className="mp-input-styled"
                          placeholder="Ex: NF-00150"
                          value={adjustForm.invoice_code}
                          onChange={(e) => setAdjustForm({ ...adjustForm, invoice_code: e.target.value })}
                        />
                      </div>
                    </div>

                    {Number(adjustForm.total_cost) > 0 && (
                      <label className="mp-stock-autosync-toggle" style={{ marginTop: '10px' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(adjustForm.record_purchase)}
                          onChange={(e) => setAdjustForm({ ...adjustForm, record_purchase: e.target.checked })}
                        />
                        <span>
                          Registrar automaticamente esta compra nos <strong>Relatórios Financeiros (Materiais)</strong>
                        </span>
                      </label>
                    )}
                  </>
                )}

                <div className="mp-form-group" style={{ marginTop: '10px' }}>
                  <label>Motivo / Observação</label>
                  <input
                    type="text"
                    className="mp-input-styled"
                    placeholder={
                      adjustModal.mode === 'entry'
                        ? 'Ex: Chegada de nova caixa com 36 canecas / nova bobina 50m...'
                        : 'Ex: Perda de teste de impressão / avaria...'
                    }
                    value={adjustForm.notes}
                    onChange={(e) => setAdjustForm({ ...adjustForm, notes: e.target.value })}
                  />
                </div>
              </div>

              <div className="mp-modal-actions mp-item-modal-actions">
                <button type="button" className="mp-btn-cancel-modern" onClick={() => setAdjustModal(null)}>
                  <X size={15} /> Cancelar
                </button>
                <button type="submit" className="mp-btn-action-primary-modern" disabled={isSavingAdjust}>
                  <CheckCircle size={16} />{' '}
                  {isSavingAdjust
                    ? 'Salvando...'
                    : adjustModal.mode === 'entry'
                      ? 'Confirmar Entrada no Estoque'
                      : 'Confirmar Baixa'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
