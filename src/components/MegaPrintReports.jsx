import React, { useState, useMemo } from 'react';
import {
  BarChart3,
  TrendingUp,
  TrendingDown,
  DollarSign,
  Download,
  Calendar,
  Filter,
  CheckCircle2,
  AlertTriangle,
  Layers,
  Award,
  ArrowUpRight,
  ArrowDownRight,
  RotateCcw,
  FileText,
  Package,
  Plus,
  Trash2,
  Edit,
  X,
  ShoppingBag,
  Users
} from 'lucide-react';
import { apiSaveMegaPrintPurchase, apiDeleteMegaPrintPurchase } from '../utils/api';
import { alertDialog, confirmDialog } from '../utils/dialog';
import MegaPrintReportDocumentModal from './MegaPrintReportDocumentModal';

const formatBRL = (v) =>
  (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const formatCompactBRL = (v) => {
  const num = Number(v) || 0;
  if (Math.abs(num) >= 1000000) return `R$ ${(num / 1000000).toFixed(2)}M`;
  if (Math.abs(num) >= 1000) return `R$ ${(num / 1000).toFixed(1)}k`;
  return formatBRL(num);
};

const formatPct = (v) => `${(Number(v) || 0).toFixed(1)}%`;

const formatDateBR = (dateStr) => {
  if (!dateStr) return '—';
  const parts = String(dateStr).split('T')[0].split(' ')[0].split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return dateStr;
};

const MONTH_NAMES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const formatMonthLabel = (ym) => {
  if (!ym || !ym.includes('-')) return ym || '—';
  const [y, m] = ym.split('-');
  const idx = parseInt(m, 10) - 1;
  return `${MONTH_NAMES[idx] || m}/${y.slice(2)}`;
};

const parseItemsJSON = (raw) => {
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const classifyPaymentModality = (methodRaw = '') => {
  const m = String(methodRaw || '').toLowerCase();
  if (
    m.includes('parcel') ||
    m.includes('entrada') ||
    m.includes('50%') ||
    m.includes('2x') ||
    m.includes('3x') ||
    m.includes('4x')
  ) {
    return 'Parcelado / Sinal';
  }
  if (m.includes('boleto') || m.includes('fatur') || m.includes('empenho') || m.includes('prazo')) {
    return 'Faturado / Empenho';
  }
  return 'À Vista';
};

// Gráfico comparativo limpo de Receita × Custo × Lucro
function ProfitTrendChart({ data = [] }) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  if (!data || data.length === 0) {
    return (
      <div className="mpr-chart-empty">
        <BarChart3 size={28} />
        <span>Sem movimentações financeiras no período selecionado</span>
      </div>
    );
  }

  const width = 760;
  const height = 250;
  const padL = 62;
  const padR = 20;
  const padT = 20;
  const padB = 34;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;

  const series = [
    { key: 'billed', label: 'Faturamento', color: '#38bdf8' },
    { key: 'cost', label: 'Custo (CMV)', color: '#f59e0b' },
    { key: 'profit', label: 'Lucro Bruto', color: '#10b981' }
  ];

  const allValues = data.flatMap((d) => series.map((s) => Number(d[s.key]) || 0));
  const rawMax = Math.max(...allValues, 1);
  const rawMin = Math.min(...allValues, 0);
  const maxVal = rawMax * 1.15;
  const minVal = rawMin < 0 ? rawMin * 1.15 : 0;
  const span = Math.max(maxVal - minVal, 1);

  const getY = (val) => padT + chartH - (((Number(val) || 0) - minVal) / span) * chartH;
  const zeroY = getY(0);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => {
    const val = minVal + span * r;
    return { val, y: getY(val) };
  });

  const hoveredItem = hoveredIdx !== null ? data[hoveredIdx] : null;
  const slotW = chartW / Math.max(data.length, 1);
  const groupW = Math.min(slotW * 0.72, 60);
  const barW = Math.max(7, (groupW - 8) / 3);

  return (
    <div className="mpr-ts-chart-container">
      <div className="mpr-ts-legend">
        {series.map((s) => (
          <div key={s.key} className="mpr-ts-legend-item">
            <span className="mpr-ts-dot" style={{ background: s.color }} />
            <span>{s.label}</span>
          </div>
        ))}
      </div>

      <div className="mpr-ts-svg-wrap" style={{ position: 'relative' }}>
        <svg viewBox={`0 0 ${width} ${height}`} className="mpr-ts-svg" preserveAspectRatio="xMidYMid meet">
          {yTicks.map((t, idx) => (
            <g key={idx}>
              <line
                x1={padL}
                y1={t.y}
                x2={width - padR}
                y2={t.y}
                stroke="rgba(255,255,255,0.06)"
                strokeDasharray="4 4"
              />
              <text
                x={padL - 8}
                y={t.y + 4}
                textAnchor="end"
                fill="rgba(255,255,255,0.45)"
                fontSize="10"
              >
                {formatCompactBRL(t.val)}
              </text>
            </g>
          ))}

          {minVal < 0 && (
            <line
              x1={padL}
              y1={zeroY}
              x2={width - padR}
              y2={zeroY}
              stroke="rgba(239,68,68,0.45)"
              strokeWidth="1"
            />
          )}

          {data.map((d, idx) => {
            const centerX = padL + slotW * idx + slotW / 2;
            const startX = centerX - groupW / 2;
            const isHovered = hoveredIdx === idx;

            return (
              <g
                key={d.label + idx}
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
                style={{ cursor: 'pointer' }}
              >
                {isHovered && (
                  <rect
                    x={padL + slotW * idx + 2}
                    y={padT}
                    width={Math.max(slotW - 4, 8)}
                    height={chartH}
                    rx={6}
                    fill="rgba(255,255,255,0.04)"
                  />
                )}
                {series.map((s, sIdx) => {
                  const val = Number(d[s.key]) || 0;
                  const valY = getY(val);
                  const topY = Math.min(valY, zeroY);
                  const bh = Math.max(2, Math.abs(zeroY - valY));
                  const barColor = s.key === 'profit' && val < 0 ? '#ef4444' : s.color;
                  return (
                    <rect
                      key={s.key}
                      x={startX + sIdx * (barW + 4)}
                      y={topY}
                      width={barW}
                      height={bh}
                      rx={3}
                      fill={barColor}
                      fillOpacity={isHovered ? 1 : 0.85}
                    />
                  );
                })}
                <text
                  x={centerX}
                  y={height - 10}
                  textAnchor="middle"
                  fill={isHovered ? '#fff' : 'rgba(255,255,255,0.52)'}
                  fontSize="10.5"
                >
                  {d.label}
                </text>
              </g>
            );
          })}
        </svg>

        {hoveredItem && (
          <div className="mpr-ts-tooltip">
            <strong>{hoveredItem.fullLabel || hoveredItem.label}</strong>
            <div className="mpr-ts-tooltip-rows">
              {series.map((s) => {
                const v = Number(hoveredItem[s.key]) || 0;
                const dotColor = s.key === 'profit' && v < 0 ? '#ef4444' : s.color;
                return (
                  <div key={s.key} className="mpr-ts-tooltip-row">
                    <span className="mpr-ts-dot" style={{ background: dotColor }} />
                    <span>{s.label}:</span>
                    <strong>{formatBRL(v)}</strong>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// COMPONENTE PRINCIPAL: RELATÓRIOS ENXUTOS & PRECISOS MEGA PRINT
// ============================================================================
export default function MegaPrintReports({
  company = 'megaprint',
  quotes = [],
  sales = [],
  items = [],
  clients = [],
  purchases = [],
  stock = [],
  currentUser = null,
  onRefreshData
}) {
  // 4 relatórios enxutos e sem redundância
  const [activeReport, setActiveReport] = useState('profit_loss');
  // 'profit_loss' | 'quotes_sales' | 'materials_roi' | 'clients_ranking'

  // Filtros globais
  const [periodPreset, setPeriodPreset] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [modalityFilter, setModalityFilter] = useState('ALL');
  const [payStatusFilter, setPayStatusFilter] = useState('ALL');
  const [clientFilter, setClientFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');

  // Filtro local na aba Orçamentos -> Vendas
  const [quoteStatusView, setQuoteStatusView] = useState('ALL'); // 'ALL' | 'CONVERTED' | 'OPEN' | 'LOST'

  // Modal de Documento Oficial PDF (idêntico aos documentos Mega Print)
  const [isDocModalOpen, setIsDocModalOpen] = useState(false);

  // Modal de Compra de Material (Valor Comprado x Receita Gerada)
  const [isPurchaseModalOpen, setIsPurchaseModalOpen] = useState(false);
  const [isSavingPurchase, setIsSavingPurchase] = useState(false);
  const [purchaseForm, setPurchaseForm] = useState({
    id: '',
    item_id: '',
    stock_id: '',
    add_to_stock: true,
    material_name: '',
    category: 'Lonas & Banners',
    supplier: '',
    purchase_date: new Date().toISOString().split('T')[0],
    unit_type: 'm2',
    quantity_bought: 0,
    total_cost: 0,
    invoice_code: '',
    notes: ''
  });

  // Mapa rápido do catálogo por ID e nome normalizado
  const catalogMap = useMemo(() => {
    const byId = new Map();
    const byName = new Map();
    (items || []).forEach((it) => {
      if (it.id) byId.set(String(it.id), it);
      if (it.name) byName.set(String(it.name).toLowerCase().trim(), it);
    });
    return { byId, byName };
  }, [items]);

  // Índices cruzados entre Orçamentos e Vendas
  const { quotesById, salesById, salesByQuoteId } = useMemo(() => {
    const qMap = new Map();
    const sMap = new Map();
    const sqMap = new Map();
    (quotes || []).forEach((q) => {
      if (q.id) qMap.set(String(q.id), q);
    });
    (sales || []).forEach((s) => {
      if (s.id) sMap.set(String(s.id), s);
      if (s.quote_id) sqMap.set(String(s.quote_id), s);
    });
    return { quotesById: qMap, salesById: sMap, salesByQuoteId: sqMap };
  }, [quotes, sales]);

  const availableCategories = useMemo(() => {
    const set = new Set();
    (items || []).forEach((it) => it.category && set.add(it.category));
    (sales || []).forEach((s) => {
      parseItemsJSON(s.items_json).forEach((it) => it.category && set.add(it.category));
    });
    (purchases || []).forEach((p) => p.category && set.add(p.category));
    return Array.from(set).sort();
  }, [items, sales, purchases]);

  const availableClients = useMemo(() => {
    const set = new Set();
    (clients || []).forEach((c) => c.name && set.add(c.name));
    (quotes || []).forEach((q) => q.client_name && set.add(q.client_name));
    (sales || []).forEach((s) => s.client_name && set.add(s.client_name));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [clients, quotes, sales]);

  const dateRange = useMemo(() => {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const todayISO = toISO(now);

    if (periodPreset === 'today') return { from: todayISO, to: todayISO };
    if (periodPreset === '7d') {
      const d = new Date(now);
      d.setDate(d.getDate() - 6);
      return { from: toISO(d), to: todayISO };
    }
    if (periodPreset === '30d') {
      const d = new Date(now);
      d.setDate(d.getDate() - 29);
      return { from: toISO(d), to: todayISO };
    }
    if (periodPreset === 'this_month') {
      const first = new Date(now.getFullYear(), now.getMonth(), 1);
      return { from: toISO(first), to: todayISO };
    }
    if (periodPreset === 'last_month') {
      const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const last = new Date(now.getFullYear(), now.getMonth(), 0);
      return { from: toISO(first), to: toISO(last) };
    }
    if (periodPreset === 'this_year') {
      return { from: `${now.getFullYear()}-01-01`, to: `${now.getFullYear()}-12-31` };
    }
    if (periodPreset === 'custom') {
      return { from: dateFrom || '', to: dateTo || '' };
    }
    return { from: '', to: '' };
  }, [periodPreset, dateFrom, dateTo]);

  // Enriquecimento preciso de VENDAS (cálculo correto de m², descontos e CMV real do catálogo)
  const enrichedSales = useMemo(() => {
    return (sales || []).map((s) => {
      const linkedQuote = s.quote_id ? quotesById.get(String(s.quote_id)) : null;
      const parsedItems = parseItemsJSON(s.items_json);
      const paymentMethod =
        s.payment_method ||
        linkedQuote?.payment_method ||
        (s.payment_status === 'Pago' ? 'Pix à Vista' : '50% de Entrada + 50% na Entrega');
      const modality = classifyPaymentModality(paymentMethod);
      const total = Number(s.total) || 0;
      const paid = Number(s.paid_amount) || 0;
      const pending = Math.max(0, total - paid);

      let totalM2 = 0;
      let rawItemsSum = 0;
      let estimatedCost = 0;
      let missingCostCount = 0;
      const itemCategories = new Set();

      const detailedItems = parsedItems.map((it) => {
        const qty = Number(it.quantity) || 1;
        const catRef =
          catalogMap.byId.get(String(it.item_id || it.id || '')) ||
          catalogMap.byName.get(String(it.name || '').toLowerCase().trim());

        const catName = it.category || catRef?.category || 'Outros Serviços';
        itemCategories.add(catName);

        const isM2 = it.calc_type === 'm2';
        const rawAreaPerUnit = isM2
          ? Number(it.m2) || (Number(it.width) || 0) * (Number(it.height) || 0) || 0
          : 0;
        const minM2 = Number(it.min_m2 || catRef?.min_m2 || 0);
        const effAreaPerUnit = isM2 && minM2 > 0 && rawAreaPerUnit < minM2 ? minM2 : rawAreaPerUnit;
        const itemM2Total = isM2 ? effAreaPerUnit * qty : 0;
        totalM2 += itemM2Total;

        const unitPrice = Number(it.unit_price) || Number(catRef?.price) || 0;
        const itemGross =
          Number(it.total) ||
          Number(it.subtotal) ||
          (isM2 ? itemM2Total * unitPrice : qty * unitPrice);
        rawItemsSum += itemGross;

        const unitCost = Number(it.cost) || Number(catRef?.cost) || 0;
        const itemCost =
          unitCost > 0
            ? isM2
              ? unitCost * (itemM2Total > 0 ? itemM2Total : qty)
              : unitCost * qty
            : 0;

        if (unitCost === 0 && (catRef?.type || 'product') === 'product') {
          missingCostCount += 1;
        }
        estimatedCost += itemCost;

        return {
          ...it,
          resolvedItemId: catRef?.id ? String(catRef.id) : it.item_id ? String(it.item_id) : '',
          resolvedName: it.name || catRef?.name || 'Material / Serviço',
          category: catName,
          qty,
          m2Total: itemM2Total,
          grossAmount: itemGross,
          costAmount: itemCost,
          hasCostConfigured: unitCost > 0
        };
      });

      const quoteDisc = Number(linkedQuote?.discount) || Number(s.discount) || 0;
      const impliedDisc = rawItemsSum > total ? rawItemsSum - total : 0;
      const discount = Math.max(quoteDisc, impliedDisc);
      const grossTotal = Math.max(total + discount, rawItemsSum);
      const netFactor = rawItemsSum > 0 ? total / rawItemsSum : 1;

      const itemsWithNet = detailedItems.map((di) => ({
        ...di,
        netRevenue: di.grossAmount * netFactor,
        profit: di.grossAmount * netFactor - di.costAmount
      }));

      const saleDate = String(s.sale_date || s.created_at || '').split('T')[0].split(' ')[0];
      const grossProfit = total - estimatedCost;
      const marginPct = total > 0 ? (grossProfit / total) * 100 : 0;

      return {
        ...s,
        linkedQuote,
        saleDate,
        saleMonth: saleDate ? saleDate.slice(0, 7) : '',
        paymentMethod,
        modality,
        total,
        paid,
        pending,
        discount,
        grossTotal,
        estimatedCost,
        grossProfit,
        marginPct,
        missingCostCount,
        parsedItems: itemsWithNet,
        totalM2,
        categories: Array.from(itemCategories)
      };
    });
  }, [sales, quotesById, catalogMap]);

  // Enriquecimento preciso de ORÇAMENTOS + vínculo real com Venda gerada
  const enrichedQuotes = useMemo(() => {
    const todayISO = new Date().toISOString().split('T')[0];
    return (quotes || []).map((q) => {
      const parsedItems = parseItemsJSON(q.items_json);
      const issueDate = String(q.issue_date || q.created_at || '').split('T')[0].split(' ')[0];
      const expiryDate = String(q.expiry_date || '').split('T')[0];
      const linkedSale =
        (q.sale_id && salesById.get(String(q.sale_id))) ||
        salesByQuoteId.get(String(q.id)) ||
        null;

      const isConverted = Boolean(linkedSale) || q.status === 'Aprovado';
      let effectiveStatus = q.status || 'Pendente';
      if (linkedSale) {
        effectiveStatus = 'Convertido';
      } else if (effectiveStatus === 'Pendente' && expiryDate && expiryDate < todayISO) {
        effectiveStatus = 'Vencido';
      }

      const paymentMethod = q.payment_method || '50% de Entrada + 50% na Entrega';
      const modality = classifyPaymentModality(paymentMethod);
      const categories = Array.from(
        new Set(parsedItems.map((it) => it.category || 'Outros Serviços'))
      );

      return {
        ...q,
        issueDate,
        issueMonth: issueDate ? issueDate.slice(0, 7) : '',
        effectiveStatus,
        isConverted,
        linkedSale,
        paymentMethod,
        modality,
        total: Number(q.total) || 0,
        subtotal: Number(q.subtotal) || Number(q.total) || 0,
        discount: Number(q.discount) || 0,
        parsedItems,
        categories
      };
    });
  }, [quotes, salesById, salesByQuoteId]);

  // Aplica filtros às Vendas, Orçamentos e Compras de Materiais
  const filteredSales = useMemo(() => {
    return enrichedSales.filter((s) => {
      if (dateRange.from && s.saleDate && s.saleDate < dateRange.from) return false;
      if (dateRange.to && s.saleDate && s.saleDate > dateRange.to) return false;
      if (modalityFilter !== 'ALL' && s.modality !== modalityFilter) return false;
      if (payStatusFilter !== 'ALL' && (s.payment_status || 'Pendente') !== payStatusFilter) return false;
      if (clientFilter !== 'ALL' && s.client_name !== clientFilter) return false;
      if (categoryFilter !== 'ALL' && !s.categories.includes(categoryFilter)) return false;
      return true;
    });
  }, [enrichedSales, dateRange, modalityFilter, payStatusFilter, clientFilter, categoryFilter]);

  const filteredQuotes = useMemo(() => {
    return enrichedQuotes.filter((q) => {
      if (dateRange.from && q.issueDate && q.issueDate < dateRange.from) return false;
      if (dateRange.to && q.issueDate && q.issueDate > dateRange.to) return false;
      if (modalityFilter !== 'ALL' && q.modality !== modalityFilter) return false;
      if (clientFilter !== 'ALL' && q.client_name !== clientFilter) return false;
      if (categoryFilter !== 'ALL' && !q.categories.includes(categoryFilter)) return false;
      return true;
    });
  }, [enrichedQuotes, dateRange, modalityFilter, clientFilter, categoryFilter]);

  const filteredPurchases = useMemo(() => {
    return (purchases || []).filter((p) => {
      const pDate = String(p.purchase_date || p.created_at || '').split('T')[0].split(' ')[0];
      if (dateRange.from && pDate && pDate < dateRange.from) return false;
      if (dateRange.to && pDate && pDate > dateRange.to) return false;
      if (categoryFilter !== 'ALL' && p.category !== categoryFilter) return false;
      return true;
    });
  }, [purchases, dateRange, categoryFilter]);

  // ==========================================================================
  // MOTOR ANALÍTICO PRECISO (LUCRO/PREJUÍZO, ORÇAMENTOS->VENDAS, MATERIAIS)
  // ==========================================================================
  const analytics = useMemo(() => {
    // 1. Orçamentos -> Vendas
    const totalQuotesCount = filteredQuotes.length;
    const totalQuotesVal = filteredQuotes.reduce((acc, q) => acc + q.total, 0);
    const convertedQuotes = filteredQuotes.filter((q) => q.isConverted);
    const openQuotes = filteredQuotes.filter((q) => !q.isConverted && q.effectiveStatus === 'Pendente');
    const lostQuotes = filteredQuotes.filter(
      (q) => !q.isConverted && (q.effectiveStatus === 'Vencido' || q.effectiveStatus === 'Recusado')
    );

    const convertedQuotesVal = convertedQuotes.reduce(
      (acc, q) => acc + (q.linkedSale ? Number(q.linkedSale.total) || q.total : q.total),
      0
    );
    const openQuotesVal = openQuotes.reduce((acc, q) => acc + q.total, 0);
    const lostQuotesVal = lostQuotes.reduce((acc, q) => acc + q.total, 0);

    const conversionRateCount =
      totalQuotesCount > 0 ? (convertedQuotes.length / totalQuotesCount) * 100 : 0;
    const conversionRateValue =
      totalQuotesVal > 0 ? (convertedQuotesVal / totalQuotesVal) * 100 : 0;

    const directSales = filteredSales.filter((s) => !s.quote_id);
    const directSalesVal = directSales.reduce((acc, s) => acc + s.total, 0);

    // 2. Financeiro: Lucro, Prejuízo & Caixa
    const totalSalesCount = filteredSales.length;
    const grossRevenue = filteredSales.reduce((acc, s) => acc + s.grossTotal, 0);
    const totalDiscounts = filteredSales.reduce((acc, s) => acc + s.discount, 0);
    const netRevenue = filteredSales.reduce((acc, s) => acc + s.total, 0);
    const totalReceived = filteredSales.reduce((acc, s) => acc + s.paid, 0);
    const totalReceivable = filteredSales.reduce((acc, s) => acc + s.pending, 0);
    const totalCMV = filteredSales.reduce((acc, s) => acc + s.estimatedCost, 0);

    const operatingProfit = netRevenue - totalCMV;
    const grossProfit = operatingProfit;
    const operatingMarginPct = netRevenue > 0 ? (operatingProfit / netRevenue) * 100 : 0;
    const receiptRatePct = netRevenue > 0 ? (totalReceived / netRevenue) * 100 : 0;
    const avgTicket = totalSalesCount > 0 ? netRevenue / totalSalesCount : 0;
    const totalM2 = filteredSales.reduce((acc, s) => acc + s.totalM2, 0);

    const profitableSalesCount = filteredSales.filter((s) => s.grossProfit >= 0).length;
    const lossSalesCount = filteredSales.filter((s) => s.grossProfit < 0).length;
    const totalLossAmount = filteredSales
      .filter((s) => s.grossProfit < 0)
      .reduce((acc, s) => acc + Math.abs(s.grossProfit), 0);
    const salesMissingCostCount = filteredSales.filter((s) => s.missingCostCount > 0).length;

    // 3. Compras de Materiais vs Receita Gerada
    const totalPurchasedValue = filteredPurchases.reduce(
      (acc, p) => acc + (Number(p.total_cost) || 0),
      0
    );
    const netAfterPurchases = netRevenue - totalPurchasedValue;
    const realCashBalance = totalReceived - totalPurchasedValue;
    const materialsROI =
      totalPurchasedValue > 0
        ? ((netRevenue - totalPurchasedValue) / totalPurchasedValue) * 100
        : null;

    // Cruzamento detalhado Material Comprado x Gerado
    const matMap = new Map();
    const ensureMat = (key, defaults) => {
      if (!matMap.has(key)) {
        matMap.set(key, {
          key,
          itemId: defaults.itemId || '',
          name: defaults.name || 'Material Gráfico',
          category: defaults.category || 'Outros Serviços',
          unitType: defaults.unitType || 'm2',
          purchasedQty: 0,
          purchasedCost: 0,
          purchaseCount: 0,
          lastPurchaseDate: '',
          soldQty: 0,
          soldM2: 0,
          soldCmv: 0,
          revenueGenerated: 0,
          salesOrders: 0
        });
      }
      return matMap.get(key);
    };

    filteredPurchases.forEach((p) => {
      const catRef = p.item_id
        ? catalogMap.byId.get(String(p.item_id))
        : catalogMap.byName.get(String(p.material_name || '').toLowerCase().trim());
      const key = catRef?.id
        ? `id:${catRef.id}`
        : `name:${String(p.material_name || '').toLowerCase().trim()}`;

      const entry = ensureMat(key, {
        itemId: catRef?.id ? String(catRef.id) : p.item_id || '',
        name: catRef?.name || p.material_name,
        category: p.category || catRef?.category || 'Outros Serviços',
        unitType: p.unit_type || catRef?.calc_type || 'm2'
      });

      entry.purchasedQty += Number(p.quantity_bought) || 0;
      entry.purchasedCost += Number(p.total_cost) || 0;
      entry.purchaseCount += 1;
      const pDate = String(p.purchase_date || '').split('T')[0];
      if (!entry.lastPurchaseDate || pDate > entry.lastPurchaseDate) {
        entry.lastPurchaseDate = pDate;
      }
    });

    filteredSales.forEach((s) => {
      s.parsedItems.forEach((it) => {
        if (categoryFilter !== 'ALL' && it.category !== categoryFilter) return;
        const key = it.resolvedItemId
          ? `id:${it.resolvedItemId}`
          : `name:${String(it.resolvedName || '').toLowerCase().trim()}`;

        const entry = ensureMat(key, {
          itemId: it.resolvedItemId,
          name: it.resolvedName,
          category: it.category,
          unitType: it.calc_type || 'unit'
        });

        entry.soldQty += it.qty;
        entry.soldM2 += it.m2Total;
        entry.soldCmv += it.costAmount;
        entry.revenueGenerated += it.netRevenue;
        entry.salesOrders += 1;
      });
    });

    const materialPerformance = Array.from(matMap.values())
      .map((m) => {
        const operationalProfit = m.revenueGenerated - m.soldCmv;
        const purchaseBalance = m.revenueGenerated - m.purchasedCost;
        const roiPct =
          m.purchasedCost > 0 ? (purchaseBalance / m.purchasedCost) * 100 : null;
        const marginPct =
          m.revenueGenerated > 0 ? (operationalProfit / m.revenueGenerated) * 100 : 0;

        let status = 'catalog';
        if (m.purchasedCost > 0) {
          if (m.revenueGenerated === 0) status = 'no_sales_yet';
          else if (purchaseBalance >= 0) status = 'paid_back';
          else status = 'recovering';
        } else if (operationalProfit < 0) {
          status = 'loss';
        }

        return {
          ...m,
          operationalProfit,
          purchaseBalance,
          roiPct,
          marginPct,
          status
        };
      })
      .sort((a, b) => b.revenueGenerated + b.purchasedCost - (a.revenueGenerated + a.purchasedCost));

    // 4. Série Mensal (Vendas × CMV × Lucro)
    const monthlyMap = new Map();
    filteredSales.forEach((s) => {
      if (!s.saleMonth) return;
      const m = monthlyMap.get(s.saleMonth) || {
        month: s.saleMonth,
        label: formatMonthLabel(s.saleMonth),
        fullLabel: formatMonthLabel(s.saleMonth),
        billed: 0,
        received: 0,
        cost: 0,
        profit: 0,
        salesCount: 0
      };
      m.billed += s.total;
      m.received += s.paid;
      m.cost += s.estimatedCost;
      m.profit += s.grossProfit;
      m.salesCount += 1;
      monthlyMap.set(s.saleMonth, m);
    });
    const monthlyFlow = Array.from(monthlyMap.values()).sort((a, b) =>
      a.month.localeCompare(b.month)
    );

    // 5. Desempenho por Vendedor
    const sellerMap = new Map();
    filteredQuotes.forEach((q) => {
      const name = q.seller_name || 'Comercial Mega Print';
      const s = sellerMap.get(name) || { name, quotes: 0, converted: 0, quotedVal: 0, soldVal: 0 };
      s.quotes += 1;
      s.quotedVal += q.total;
      if (q.isConverted) s.converted += 1;
      sellerMap.set(name, s);
    });
    filteredSales.forEach((sale) => {
      const name = sale.seller_name || 'Comercial Mega Print';
      const s = sellerMap.get(name) || { name, quotes: 0, converted: 0, quotedVal: 0, soldVal: 0 };
      s.soldVal += sale.total;
      sellerMap.set(name, s);
    });
    const sellerPerformance = Array.from(sellerMap.values())
      .map((sp) => ({
        ...sp,
        conversion: sp.quotes > 0 ? (sp.converted / sp.quotes) * 100 : 0
      }))
      .sort((a, b) => b.soldVal - a.soldVal);

    // 6. Clientes & Curva ABC (com Lucro)
    const clientMap = new Map();
    filteredSales.forEach((s) => {
      const name = s.client_name || 'Cliente Balcão';
      const c = clientMap.get(name) || {
        name,
        revenue: 0,
        paid: 0,
        pending: 0,
        cost: 0,
        profit: 0,
        orders: 0,
        m2: 0,
        lastDate: ''
      };
      c.revenue += s.total;
      c.paid += s.paid;
      c.pending += s.pending;
      c.cost += s.estimatedCost;
      c.profit += s.grossProfit;
      c.orders += 1;
      c.m2 += s.totalM2;
      if (!c.lastDate || (s.saleDate && s.saleDate > c.lastDate)) c.lastDate = s.saleDate;
      clientMap.set(name, c);
    });
    const sortedClients = Array.from(clientMap.values()).sort((a, b) => b.revenue - a.revenue);
    const clientABC = sortedClients.reduce(
      (acc, c) => {
        const nextSum = acc.sum + c.revenue;
        const share = netRevenue > 0 ? (c.revenue / netRevenue) * 100 : 0;
        const cumShare = netRevenue > 0 ? (nextSum / netRevenue) * 100 : 100;
        const tier = cumShare <= 80 ? 'A' : cumShare <= 95 ? 'B' : 'C';
        acc.items.push({
          ...c,
          share,
          tier,
          avgTicket: c.orders > 0 ? c.revenue / c.orders : 0
        });
        acc.sum = nextSum;
        return acc;
      },
      { sum: 0, items: [] }
    ).items;

    // 7. Vendas ordenadas por Lucro / Prejuízo (mostrando primeiro prejuízos e recentes)
    const salesWithProfit = [...filteredSales].sort((a, b) => {
      if ((a.grossProfit < 0) !== (b.grossProfit < 0)) {
        return a.grossProfit < 0 ? -1 : 1;
      }
      return String(b.saleDate || '').localeCompare(String(a.saleDate || ''));
    });

    // 8. Orçamentos rastreáveis
    const trackedQuotes = [...filteredQuotes].sort((a, b) =>
      String(b.issueDate || '').localeCompare(String(a.issueDate || ''))
    );

    return {
      totalQuotesCount,
      totalQuotesVal,
      convertedQuotes,
      convertedQuotesVal,
      openQuotes,
      openQuotesVal,
      lostQuotes,
      lostQuotesVal,
      conversionRateCount,
      conversionRateValue,
      directSales,
      directSalesVal,
      totalSalesCount,
      grossRevenue,
      totalDiscounts,
      netRevenue,
      totalReceived,
      totalReceivable,
      totalCMV,
      operatingProfit,
      grossProfit,
      operatingMarginPct,
      receiptRatePct,
      avgTicket,
      totalM2,
      profitableSalesCount,
      lossSalesCount,
      totalLossAmount,
      salesMissingCostCount,
      totalPurchasedValue,
      netAfterPurchases,
      realCashBalance,
      materialsROI,
      materialPerformance,
      monthlyFlow,
      sellerPerformance,
      clientABC,
      salesWithProfit,
      trackedQuotes
    };
  }, [filteredSales, filteredQuotes, filteredPurchases, catalogMap, categoryFilter]);

  // Lista filtrada na aba Orçamentos -> Vendas
  const displayedQuotes = useMemo(() => {
    if (quoteStatusView === 'CONVERTED') return analytics.trackedQuotes.filter((q) => q.isConverted);
    if (quoteStatusView === 'OPEN') {
      return analytics.trackedQuotes.filter((q) => !q.isConverted && q.effectiveStatus === 'Pendente');
    }
    if (quoteStatusView === 'LOST') {
      return analytics.trackedQuotes.filter(
        (q) => !q.isConverted && (q.effectiveStatus === 'Vencido' || q.effectiveStatus === 'Recusado')
      );
    }
    return analytics.trackedQuotes;
  }, [analytics.trackedQuotes, quoteStatusView]);

  // Abertura rápida de compra de material
  const handleOpenNewPurchase = (prefillMat = null) => {
    const matchedCatalog = prefillMat?.itemId
      ? items.find((i) => String(i.id) === String(prefillMat.itemId))
      : null;
    const matchedStock = matchedCatalog?.stock_item_id
      ? stock.find((s) => String(s.id) === String(matchedCatalog.stock_item_id))
      : prefillMat?.name
        ? stock.find((s) => String(s.name || '').toLowerCase() === String(prefillMat.name).toLowerCase())
        : null;

    setPurchaseForm({
      id: '',
      item_id: prefillMat?.itemId || '',
      stock_id: matchedStock?.id || '',
      add_to_stock: true,
      material_name: matchedStock?.name || prefillMat?.name || '',
      category: matchedStock?.category || prefillMat?.category || availableCategories[0] || 'Lonas & Banners',
      supplier: matchedStock?.supplier || '',
      purchase_date: new Date().toISOString().split('T')[0],
      unit_type: matchedStock?.unit || prefillMat?.unitType || 'm2',
      quantity_bought: 0,
      total_cost: 0,
      invoice_code: '',
      notes: ''
    });
    setIsPurchaseModalOpen(true);
  };

  const handleEditPurchase = (p) => {
    setPurchaseForm({
      id: p.id,
      item_id: p.item_id || '',
      stock_id: p.stock_id || '',
      add_to_stock: false,
      material_name: p.material_name || '',
      category: p.category || 'Lonas & Banners',
      supplier: p.supplier || '',
      purchase_date: String(p.purchase_date || new Date().toISOString().split('T')[0]).split('T')[0],
      unit_type: p.unit_type || 'm2',
      quantity_bought: Number(p.quantity_bought) || 0,
      total_cost: Number(p.total_cost) || 0,
      invoice_code: p.invoice_code || '',
      notes: p.notes || ''
    });
    setIsPurchaseModalOpen(true);
  };

  const handleSavePurchase = async (e) => {
    e.preventDefault();
    if (!purchaseForm.material_name.trim() || Number(purchaseForm.total_cost) <= 0) {
      await alertDialog({
        title: 'Dados Incompletos',
        message: 'Informe o nome do material e o valor total comprado maior que zero.',
        variant: 'warning'
      });
      return;
    }

    setIsSavingPurchase(true);
    try {
      const res = await apiSaveMegaPrintPurchase(purchaseForm, company);
      if (res && res.success) {
        setIsPurchaseModalOpen(false);
        if (onRefreshData) await onRefreshData();
      } else {
        await alertDialog({
          title: 'Erro ao Salvar Compra',
          message: res?.error || 'Não foi possível registrar a compra do material.',
          variant: 'danger'
        });
      }
    } catch (err) {
      await alertDialog({
        title: 'Erro de Conexão',
        message: err.message || 'Falha ao salvar compra.',
        variant: 'danger'
      });
    } finally {
      setIsSavingPurchase(false);
    }
  };

  const handleDeletePurchase = async (p) => {
    const ok = await confirmDialog({
      title: 'Excluir Compra de Material',
      message: `Remover o lançamento de "${p.material_name}" (${formatBRL(p.total_cost)})?`,
      confirmText: 'Excluir',
      variant: 'danger'
    });
    if (!ok) return;
    try {
      const res = await apiDeleteMegaPrintPurchase(p.id, company);
      if (res && res.success && onRefreshData) {
        await onRefreshData();
      }
    } catch (err) {
      console.warn('Erro ao remover compra:', err);
    }
  };

  // Exportação CSV exata da aba atual
  const handleExportCSV = () => {
    const sep = ';';
    let filename = `megaprint_${activeReport}.csv`;
    let headers = [];
    let rows = [];

    if (activeReport === 'profit_loss') {
      filename = 'megaprint_lucro_prejuizo_pedidos.csv';
      headers = ['OS', 'Cliente', 'Data', 'Pagamento', 'Receita Líquida', 'Desconto', 'Custo CMV', 'Lucro/Prejuízo', 'Margem %', 'Recebido', 'A Receber'];
      rows = analytics.salesWithProfit.map((s) => [
        s.code,
        s.client_name,
        formatDateBR(s.saleDate),
        s.paymentMethod,
        s.total.toFixed(2).replace('.', ','),
        s.discount.toFixed(2).replace('.', ','),
        s.estimatedCost.toFixed(2).replace('.', ','),
        s.grossProfit.toFixed(2).replace('.', ','),
        s.marginPct.toFixed(1).replace('.', ','),
        s.paid.toFixed(2).replace('.', ','),
        s.pending.toFixed(2).replace('.', ',')
      ]);
    } else if (activeReport === 'quotes_sales') {
      filename = 'megaprint_orcamentos_conversao_vendas.csv';
      headers = ['Orçamento', 'Cliente', 'Emissão', 'Validade', 'Vendedor', 'Valor Orçado', 'Virou Venda?', 'OS Gerada', 'Valor Venda'];
      rows = analytics.trackedQuotes.map((q) => [
        q.code,
        q.client_name,
        formatDateBR(q.issueDate),
        formatDateBR(q.expiry_date),
        q.seller_name || '—',
        q.total.toFixed(2).replace('.', ','),
        q.isConverted ? 'SIM' : q.effectiveStatus,
        q.linkedSale?.code || '—',
        q.linkedSale ? Number(q.linkedSale.total).toFixed(2).replace('.', ',') : '0,00'
      ]);
    } else if (activeReport === 'materials_roi') {
      filename = 'megaprint_materiais_comprado_vs_gerado.csv';
      headers = ['Material', 'Categoria', 'Qtd/m² Comprada', 'Valor Comprado (R$)', 'Qtd/m² Vendida', 'Custo CMV', 'Receita Gerada (R$)', 'Saldo Compra (Gerado - Comprado)', 'Lucro Operacional (Gerado - CMV)', 'ROI %'];
      rows = analytics.materialPerformance.map((m) => [
        m.name,
        m.category,
        m.purchasedQty.toFixed(2).replace('.', ','),
        m.purchasedCost.toFixed(2).replace('.', ','),
        (m.soldM2 > 0 ? m.soldM2 : m.soldQty).toFixed(2).replace('.', ','),
        m.soldCmv.toFixed(2).replace('.', ','),
        m.revenueGenerated.toFixed(2).replace('.', ','),
        m.purchaseBalance.toFixed(2).replace('.', ','),
        m.operationalProfit.toFixed(2).replace('.', ','),
        m.roiPct !== null ? m.roiPct.toFixed(1).replace('.', ',') : 'N/D'
      ]);
    } else {
      filename = 'megaprint_clientes_curva_abc.csv';
      headers = ['Classe', 'Cliente', 'Pedidos', 'Faturamento', 'Lucro Estimado', 'Recebido', 'A Receber', 'Participação %'];
      rows = analytics.clientABC.map((c) => [
        c.tier,
        c.name,
        c.orders,
        c.revenue.toFixed(2).replace('.', ','),
        c.profit.toFixed(2).replace('.', ','),
        c.paid.toFixed(2).replace('.', ','),
        c.pending.toFixed(2).replace('.', ','),
        c.share.toFixed(1).replace('.', ',')
      ]);
    }

    const csvContent =
      '\uFEFF' +
      [
        headers.join(sep),
        ...rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(sep))
      ].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleResetFilters = () => {
    setPeriodPreset('all');
    setDateFrom('');
    setDateTo('');
    setModalityFilter('ALL');
    setPayStatusFilter('ALL');
    setClientFilter('ALL');
    setCategoryFilter('ALL');
  };

  const hasActiveFilters =
    periodPreset !== 'all' ||
    modalityFilter !== 'ALL' ||
    payStatusFilter !== 'ALL' ||
    clientFilter !== 'ALL' ||
    categoryFilter !== 'ALL';

  const PERIOD_OPTIONS = [
    { id: 'all', label: 'Tudo' },
    { id: 'today', label: 'Hoje' },
    { id: '7d', label: '7 Dias' },
    { id: '30d', label: '30 Dias' },
    { id: 'this_month', label: 'Este Mês' },
    { id: 'last_month', label: 'Mês Ant.' },
    { id: 'this_year', label: 'Ano' },
    { id: 'custom', label: 'Personalizado' }
  ];

  const filterSummary = useMemo(() => {
    const pObj = PERIOD_OPTIONS.find((p) => p.id === periodPreset);
    const periodLabel =
      periodPreset === 'custom'
        ? `${formatDateBR(dateFrom)} até ${formatDateBR(dateTo)}`
        : pObj?.label || 'Tudo';
    return {
      periodLabel,
      modalityLabel: modalityFilter === 'ALL' ? 'Todas' : modalityFilter,
      payStatusLabel: payStatusFilter === 'ALL' ? 'Todos Status' : payStatusFilter,
      clientLabel: clientFilter === 'ALL' ? 'Todos Clientes' : clientFilter,
      categoryLabel: categoryFilter === 'ALL' ? 'Todas Categorias' : categoryFilter
    };
  }, [periodPreset, dateFrom, dateTo, modalityFilter, payStatusFilter, clientFilter, categoryFilter]);

  const REPORT_NAV = [
    { id: 'profit_loss', label: 'Lucro, Prejuízo & Caixa', sub: 'DRE, margem e resultado por OS', icon: DollarSign },
    { id: 'quotes_sales', label: 'Orçamentos → Vendas', sub: 'Quais orçamentos viraram venda', icon: TrendingUp },
    { id: 'materials_roi', label: 'Materiais: Comprado × Gerado', sub: 'Custo comprado e retorno real', icon: Layers },
    { id: 'clients_ranking', label: 'Clientes & Ranking', sub: 'Curva ABC e top produtos', icon: Users }
  ];

  return (
    <div className="mpr-root">
      {/* CABEÇALHO ENXUTO */}
      <div className="mpr-header-bar">
        <div className="mpr-header-title">
          <div className="mpr-header-icon">
            <BarChart3 size={20} />
          </div>
          <div>
            <h2>Relatórios Financeiros &amp; Comerciais Mega Print</h2>
            <p>Lucro e prejuízo reais, conversão de orçamentos em vendas e retorno sobre materiais comprados.</p>
          </div>
        </div>

        <div className="mpr-header-actions">
          <button
            type="button"
            className="mpr-btn-export"
            onClick={handleExportCSV}
            title="Exportar dados desta aba para Excel (CSV)"
          >
            <Download size={14} /> Excel (CSV)
          </button>
          <button
            type="button"
            className="mpr-btn-print"
            onClick={() => setIsDocModalOpen(true)}
            title="Visualizar e baixar relatório em PDF com o layout oficial Mega Print"
          >
            <FileText size={14} /> Baixar PDF Oficial
          </button>
        </div>
      </div>

      {/* BARRA DE FILTROS */}
      <div className="mpr-filters-panel">
        <div className="mpr-filters-row">
          <div className="mpr-filter-group">
            <label><Calendar size={12} /> Período</label>
            <div className="mpr-period-pills">
              {PERIOD_OPTIONS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`mpr-period-pill ${periodPreset === p.id ? 'active' : ''}`}
                  onClick={() => setPeriodPreset(p.id)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {periodPreset === 'custom' && (
            <div className="mpr-custom-dates">
              <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
              <span>até</span>
              <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            </div>
          )}
        </div>

        <div className="mpr-filters-selects">
          <div className="mpr-select-box">
            <Filter size={13} />
            <span>Modalidade:</span>
            <select value={modalityFilter} onChange={(e) => setModalityFilter(e.target.value)}>
              <option value="ALL">Todas</option>
              <option value="À Vista">À Vista</option>
              <option value="Parcelado / Sinal">Parcelado / Sinal</option>
              <option value="Faturado / Empenho">Boleto / Empenho</option>
            </select>
          </div>

          <div className="mpr-select-box">
            <span>Pagamento:</span>
            <select value={payStatusFilter} onChange={(e) => setPayStatusFilter(e.target.value)}>
              <option value="ALL">Todos</option>
              <option value="Pago">Quitado (Pago)</option>
              <option value="Parcial">Parcial (Sinal)</option>
              <option value="Pendente">Em Aberto</option>
            </select>
          </div>

          <div className="mpr-select-box">
            <span>Cliente:</span>
            <select value={clientFilter} onChange={(e) => setClientFilter(e.target.value)}>
              <option value="ALL">Todos ({availableClients.length})</option>
              {availableClients.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div className="mpr-select-box">
            <span>Categoria:</span>
            <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="ALL">Todas</option>
              {availableCategories.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          {hasActiveFilters && (
            <button type="button" className="mpr-btn-reset" onClick={handleResetFilters}>
              <RotateCcw size={13} /> Limpar
            </button>
          )}
        </div>
      </div>

      {/* ÁREA PRINCIPAL (SIDEBAR ENXUTA + CONTEÚDO) */}
      <div className="mpr-workspace">
        <aside className="mpr-sidebar">
          <div className="mpr-sidebar-title">RELATÓRIOS</div>
          <nav className="mpr-nav-list">
            {REPORT_NAV.map((item) => {
              const Icon = item.icon;
              const isActive = activeReport === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`mpr-nav-item ${isActive ? 'active' : ''}`}
                  onClick={() => setActiveReport(item.id)}
                >
                  <div className="mpr-nav-icon">
                    <Icon size={16} />
                  </div>
                  <div className="mpr-nav-text">
                    <strong>{item.label}</strong>
                    <span>{item.sub}</span>
                  </div>
                </button>
              );
            })}
          </nav>
        </aside>

        <div className="mpr-content">
          {/* ============================================================== */}
          {/* 1. LUCRO, PREJUÍZO & CAIXA                                     */}
          {/* ============================================================== */}
          {activeReport === 'profit_loss' && (
            <div className="mpr-section-stack">
              {analytics.salesMissingCostCount > 0 && (
                <div className="mpr-inline-alert is-warning">
                  <AlertTriangle size={16} />
                  <span>
                    Atenção: <strong>{analytics.salesMissingCostCount} venda(s)</strong> contêm produtos com custo unitário R$ 0,00 no catálogo. Cadastre o custo real em <em>Produtos &amp; Serviços</em> ou lance a nota na aba <em>Materiais</em> para 100% de precisão.
                  </span>
                </div>
              )}

              <div className="mpr-kpi-grid">
                <div className="mpr-kpi-card kpi-blue">
                  <div className="mpr-kpi-top">
                    <span>Faturamento Líquido</span>
                    <DollarSign size={16} />
                  </div>
                  <strong>{formatBRL(analytics.netRevenue)}</strong>
                  <small>{analytics.totalSalesCount} venda(s) • Ticket {formatBRL(analytics.avgTicket)}</small>
                </div>

                <div className="mpr-kpi-card kpi-orange">
                  <div className="mpr-kpi-top">
                    <span>Custos (CMV / Compras)</span>
                    <ShoppingBag size={16} />
                  </div>
                  <strong>{formatBRL(analytics.totalCMV)}</strong>
                  <small>Compras lançadas: {formatBRL(analytics.totalPurchasedValue)}</small>
                </div>

                <div className={`mpr-kpi-card ${analytics.operatingProfit >= 0 ? 'kpi-emerald' : 'kpi-red'}`}>
                  <div className="mpr-kpi-top">
                    <span>{analytics.operatingProfit >= 0 ? 'Lucro Operacional' : 'Prejuízo Operacional'}</span>
                    {analytics.operatingProfit >= 0 ? <TrendingUp size={16} /> : <TrendingDown size={16} />}
                  </div>
                  <strong>{formatBRL(analytics.operatingProfit)}</strong>
                  <small>
                    Margem {formatPct(analytics.operatingMarginPct)} •{' '}
                    {analytics.lossSalesCount > 0
                      ? `${analytics.lossSalesCount} OS com prejuízo (-${formatBRL(analytics.totalLossAmount)})`
                      : `${analytics.profitableSalesCount} OS lucrativas`}
                  </small>
                </div>

                <div className="mpr-kpi-card kpi-purple">
                  <div className="mpr-kpi-top">
                    <span>Caixa Recebido vs Compras</span>
                    <CheckCircle2 size={16} />
                  </div>
                  <strong>{formatBRL(analytics.totalReceived)}</strong>
                  <small>
                    A receber: {formatBRL(analytics.totalReceivable)} • Saldo caixa: {formatBRL(analytics.realCashBalance)}
                  </small>
                </div>
              </div>

              {/* DRE Simplificada & Precisa */}
              <div className="mpr-card">
                <div className="mpr-card-header">
                  <div>
                    <h3>Demonstrativo de Lucro, Prejuízo &amp; Fluxo de Caixa</h3>
                    <p>Confronto direto entre faturamento, descontos, custo consumido (CMV) e compras de materiais.</p>
                  </div>
                </div>
                <div className="mpr-dre-table-wrap">
                  <table className="mpr-dre-table">
                    <thead>
                      <tr>
                        <th>Estrutura Financeira</th>
                        <th style={{ textAlign: 'right' }}>Valor (R$)</th>
                        <th style={{ textAlign: 'right' }}>% s/ Rec. Líq.</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="dre-row-highlight">
                        <td><strong>(+) Receita Bruta de Vendas</strong> (antes de descontos)</td>
                        <td style={{ textAlign: 'right' }}><strong>{formatBRL(analytics.grossRevenue)}</strong></td>
                        <td style={{ textAlign: 'right' }}>
                          {analytics.netRevenue > 0 ? formatPct((analytics.grossRevenue / analytics.netRevenue) * 100) : '0.0%'}
                        </td>
                      </tr>
                      <tr className="dre-row-deduct">
                        <td style={{ paddingLeft: '1.6rem' }}>(-) Descontos Comerciais Concedidos</td>
                        <td style={{ textAlign: 'right' }}>- {formatBRL(analytics.totalDiscounts)}</td>
                        <td style={{ textAlign: 'right' }}>
                          {analytics.netRevenue > 0 ? `-${formatPct((analytics.totalDiscounts / analytics.netRevenue) * 100)}` : '0.0%'}
                        </td>
                      </tr>
                      <tr className="dre-row-subtotal">
                        <td><strong>(=) Receita Líquida Operacional</strong></td>
                        <td style={{ textAlign: 'right' }}><strong>{formatBRL(analytics.netRevenue)}</strong></td>
                        <td style={{ textAlign: 'right' }}><strong>100.0%</strong></td>
                      </tr>
                      <tr className="dre-row-deduct">
                        <td style={{ paddingLeft: '1.6rem' }}>(-) Custo Consumido dos Produtos Vendidos (CMV Real)</td>
                        <td style={{ textAlign: 'right' }}>- {formatBRL(analytics.totalCMV)}</td>
                        <td style={{ textAlign: 'right' }}>
                          {analytics.netRevenue > 0 ? `-${formatPct((analytics.totalCMV / analytics.netRevenue) * 100)}` : '0.0%'}
                        </td>
                      </tr>
                      <tr className={analytics.operatingProfit >= 0 ? 'dre-row-profit' : 'dre-row-loss'}>
                        <td>
                          <strong>
                            {analytics.operatingProfit >= 0 ? '(=) Lucro Operacional (Vendas - CMV)' : '(=) Prejuízo Operacional (Vendas - CMV)'}
                          </strong>
                        </td>
                        <td style={{ textAlign: 'right' }}><strong>{formatBRL(analytics.operatingProfit)}</strong></td>
                        <td style={{ textAlign: 'right' }}><strong>{formatPct(analytics.operatingMarginPct)}</strong></td>
                      </tr>
                      <tr className="dre-row-divider">
                        <td colSpan={3}><strong>CONFRONTO COM COMPRAS DE MATERIAIS &amp; CAIXA</strong></td>
                      </tr>
                      <tr className="dre-row-deduct">
                        <td style={{ paddingLeft: '1.6rem' }}>(-) Compras de Materiais Registradas no Período</td>
                        <td style={{ textAlign: 'right' }}>- {formatBRL(analytics.totalPurchasedValue)}</td>
                        <td style={{ textAlign: 'right' }}>
                          {analytics.netRevenue > 0 ? `-${formatPct((analytics.totalPurchasedValue / analytics.netRevenue) * 100)}` : '—'}
                        </td>
                      </tr>
                      <tr className={analytics.netAfterPurchases >= 0 ? 'dre-row-profit' : 'dre-row-loss'}>
                        <td>
                          <strong>(=) Resultado Líquido (Faturamento - Compras)</strong>
                        </td>
                        <td style={{ textAlign: 'right' }}><strong>{formatBRL(analytics.netAfterPurchases)}</strong></td>
                        <td style={{ textAlign: 'right' }}>
                          <strong>{analytics.materialsROI !== null ? `ROI ${analytics.materialsROI.toFixed(1)}%` : '—'}</strong>
                        </td>
                      </tr>
                      <tr>
                        <td style={{ paddingLeft: '1.6rem' }}>• Entradas Recebidas em Caixa ({formatPct(analytics.receiptRatePct)})</td>
                        <td style={{ textAlign: 'right' }} className="text-emerald"><strong>{formatBRL(analytics.totalReceived)}</strong></td>
                        <td style={{ textAlign: 'right' }}>Saldo livre: {formatBRL(analytics.realCashBalance)}</td>
                      </tr>
                      <tr>
                        <td style={{ paddingLeft: '1.6rem' }}>• Saldo A Receber de Clientes (Parcelas / Sinais / Empenhos)</td>
                        <td style={{ textAlign: 'right' }} className="text-orange"><strong>{formatBRL(analytics.totalReceivable)}</strong></td>
                        <td style={{ textAlign: 'right' }}>{formatPct(Math.max(0, 100 - analytics.receiptRatePct))}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Evolução Mensal */}
              <div className="mpr-card">
                <div className="mpr-card-header">
                  <div>
                    <h3>Evolução Mensal: Faturamento × Custo (CMV) × Lucro</h3>
                    <p>Barras em vermelho indicam meses com prejuízo operacional.</p>
                  </div>
                </div>
                <ProfitTrendChart data={analytics.monthlyFlow} />
              </div>

              {/* Tabela Pedido por Pedido (Lucro vs Prejuízo) */}
              <div className="mpr-card">
                <div className="mpr-card-header">
                  <div>
                    <h3>Resultado Detalhado por Pedido (OS)</h3>
                    <p>Pedidos com margem negativa (prejuízo) aparecem destacados no topo para ação imediata.</p>
                  </div>
                </div>
                <div className="mpr-table-wrap">
                  <table className="mpr-table">
                    <thead>
                      <tr>
                        <th>OS</th>
                        <th>Cliente</th>
                        <th>Data</th>
                        <th>Valor Venda</th>
                        <th>Desconto</th>
                        <th>Custo CMV</th>
                        <th>Lucro / Prejuízo</th>
                        <th>Margem</th>
                        <th>Situação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.salesWithProfit.length === 0 ? (
                        <tr><td colSpan={9} className="mpr-td-empty">Nenhuma venda registrada no período selecionado.</td></tr>
                      ) : (
                        analytics.salesWithProfit.map((s) => (
                          <tr key={s.id} className={s.grossProfit < 0 ? 'mpr-row-loss' : ''}>
                            <td><strong>#{s.code}</strong></td>
                            <td>{s.client_name}</td>
                            <td>{formatDateBR(s.saleDate)}</td>
                            <td><strong>{formatBRL(s.total)}</strong></td>
                            <td className="text-muted">{s.discount > 0 ? `- ${formatBRL(s.discount)}` : '—'}</td>
                            <td className="text-orange">{formatBRL(s.estimatedCost)}</td>
                            <td className={s.grossProfit >= 0 ? 'text-emerald' : 'text-red'}>
                              <strong>{formatBRL(s.grossProfit)}</strong>
                            </td>
                            <td>
                              <span className={`mpr-badge ${s.grossProfit < 0 ? 'bg-red' : s.marginPct >= 40 ? 'bg-emerald' : 'bg-amber'}`}>
                                {s.marginPct.toFixed(1)}%
                              </span>
                            </td>
                            <td>
                              <span className={`mpr-badge ${s.payment_status === 'Pago' ? 'bg-emerald' : s.payment_status === 'Parcial' ? 'bg-amber' : 'bg-red'}`}>
                                {s.payment_status || 'Pendente'}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* 2. ORÇAMENTOS -> VENDAS (RASTREAMENTO REAL)                    */}
          {/* ============================================================== */}
          {activeReport === 'quotes_sales' && (
            <div className="mpr-section-stack">
              <div className="mpr-kpi-grid">
                <div className="mpr-kpi-card kpi-purple">
                  <div className="mpr-kpi-top">
                    <span>Orçamentos Emitidos</span>
                    <FileText size={16} />
                  </div>
                  <strong>{analytics.totalQuotesCount} propostas</strong>
                  <small>Volume orçado: {formatBRL(analytics.totalQuotesVal)}</small>
                </div>

                <div className="mpr-kpi-card kpi-emerald">
                  <div className="mpr-kpi-top">
                    <span>Viraram Venda</span>
                    <CheckCircle2 size={16} />
                  </div>
                  <strong>{analytics.convertedQuotes.length} convertido(s)</strong>
                  <small>{formatBRL(analytics.convertedQuotesVal)} fechados em OS</small>
                </div>

                <div className="mpr-kpi-card kpi-blue">
                  <div className="mpr-kpi-top">
                    <span>Taxa de Conversão</span>
                    <TrendingUp size={16} />
                  </div>
                  <strong>{formatPct(analytics.conversionRateCount)}</strong>
                  <small>Em valor: {formatPct(analytics.conversionRateValue)} do orçado</small>
                </div>

                <div className="mpr-kpi-card kpi-orange">
                  <div className="mpr-kpi-top">
                    <span>Em Aberto / Perdidos</span>
                    <AlertTriangle size={16} />
                  </div>
                  <strong>{analytics.openQuotes.length} abertos · {analytics.lostQuotes.length} perdidos</strong>
                  <small>
                    Em aberto: {formatBRL(analytics.openQuotesVal)} • Vendas diretas s/ orç.: {analytics.directSales.length} ({formatCompactBRL(analytics.directSalesVal)})
                  </small>
                </div>
              </div>

              {/* Tabela Rastreável: Cada Orçamento e a Venda Gerada */}
              <div className="mpr-card">
                <div className="mpr-card-header">
                  <div>
                    <h3>Rastreabilidade: Orçamento × Venda Gerada</h3>
                    <p>Veja individualmente cada orçamento emitido e se ele se transformou em Ordem de Serviço.</p>
                  </div>
                  <div className="mpr-chart-switcher">
                    {[
                      { id: 'ALL', label: `Todos (${analytics.trackedQuotes.length})` },
                      { id: 'CONVERTED', label: `Convertidos (${analytics.convertedQuotes.length})` },
                      { id: 'OPEN', label: `Em Aberto (${analytics.openQuotes.length})` },
                      { id: 'LOST', label: `Venc./Perdidos (${analytics.lostQuotes.length})` }
                    ].map((st) => (
                      <button
                        key={st.id}
                        type="button"
                        className={quoteStatusView === st.id ? 'active' : ''}
                        onClick={() => setQuoteStatusView(st.id)}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="mpr-table-wrap">
                  <table className="mpr-table">
                    <thead>
                      <tr>
                        <th>Orçamento</th>
                        <th>Cliente</th>
                        <th>Emissão / Validade</th>
                        <th>Vendedor</th>
                        <th>Valor Orçado</th>
                        <th>Status</th>
                        <th>Venda Gerada (OS)</th>
                        <th>Valor Vendido</th>
                      </tr>
                    </thead>
                    <tbody>
                      {displayedQuotes.length === 0 ? (
                        <tr><td colSpan={8} className="mpr-td-empty">Nenhum orçamento encontrado neste filtro.</td></tr>
                      ) : (
                        displayedQuotes.map((q) => (
                          <tr key={q.id}>
                            <td><strong>#{q.code}</strong></td>
                            <td>{q.client_name}</td>
                            <td>
                              {formatDateBR(q.issueDate)}
                              <small className="text-muted" style={{ display: 'block' }}>
                                Val.: {formatDateBR(q.expiry_date)}
                              </small>
                            </td>
                            <td>{q.seller_name || '—'}</td>
                            <td><strong>{formatBRL(q.total)}</strong></td>
                            <td>
                              <span
                                className={`mpr-badge ${
                                  q.isConverted
                                    ? 'bg-emerald'
                                    : q.effectiveStatus === 'Pendente'
                                    ? 'bg-amber'
                                    : 'bg-red'
                                }`}
                              >
                                {q.isConverted ? 'Virou Venda' : q.effectiveStatus}
                              </span>
                            </td>
                            <td>
                              {q.linkedSale ? (
                                <strong className="text-cyan">#{q.linkedSale.code}</strong>
                              ) : q.isConverted ? (
                                <span className="text-emerald">Aprovado</span>
                              ) : (
                                <span className="text-muted">Não convertido</span>
                              )}
                            </td>
                            <td>
                              {q.linkedSale ? (
                                <div>
                                  <strong className="text-emerald">{formatBRL(q.linkedSale.total)}</strong>
                                  <small className="text-muted" style={{ display: 'block' }}>
                                    {q.linkedSale.payment_status || 'Pendente'}
                                  </small>
                                </div>
                              ) : (
                                <span className="text-muted">—</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Conversão por Vendedor */}
              <div className="mpr-card">
                <div className="mpr-card-header">
                  <div>
                    <h3>Conversão por Vendedor / Consultor</h3>
                    <p>Eficiência comercial da equipe na conversão de propostas.</p>
                  </div>
                </div>
                <div className="mpr-table-wrap">
                  <table className="mpr-table">
                    <thead>
                      <tr>
                        <th>Vendedor</th>
                        <th>Orçamentos</th>
                        <th>Convertidos</th>
                        <th>Taxa de Conversão</th>
                        <th>Valor Orçado</th>
                        <th>Valor Vendido</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.sellerPerformance.length === 0 ? (
                        <tr><td colSpan={6} className="mpr-td-empty">Sem dados de vendedores no período.</td></tr>
                      ) : (
                        analytics.sellerPerformance.map((sp) => (
                          <tr key={sp.name}>
                            <td><strong>{sp.name}</strong></td>
                            <td>{sp.quotes}</td>
                            <td>{sp.converted}</td>
                            <td>
                              <span className={`mpr-badge ${sp.conversion >= 50 ? 'bg-emerald' : sp.conversion >= 25 ? 'bg-amber' : 'bg-red'}`}>
                                {sp.conversion.toFixed(1)}%
                              </span>
                            </td>
                            <td>{formatBRL(sp.quotedVal)}</td>
                            <td><strong className="text-cyan">{formatBRL(sp.soldVal)}</strong></td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* 3. MATERIAIS: VALOR COMPRADO x RECEITA GERADA                  */}
          {/* ============================================================== */}
          {activeReport === 'materials_roi' && (
            <div className="mpr-section-stack">
              <div className="mpr-kpi-grid">
                <div className="mpr-kpi-card kpi-orange">
                  <div className="mpr-kpi-top">
                    <span>Valor Comprado (Materiais)</span>
                    <ShoppingBag size={16} />
                  </div>
                  <strong>{formatBRL(analytics.totalPurchasedValue)}</strong>
                  <small>{filteredPurchases.length} nota(s) / entrada(s) registrada(s)</small>
                </div>

                <div className="mpr-kpi-card kpi-blue">
                  <div className="mpr-kpi-top">
                    <span>Faturamento Gerado</span>
                    <DollarSign size={16} />
                  </div>
                  <strong>{formatBRL(analytics.netRevenue)}</strong>
                  <small>{analytics.totalM2.toFixed(2)} m² faturados em {analytics.totalSalesCount} vendas</small>
                </div>

                <div className={`mpr-kpi-card ${analytics.netAfterPurchases >= 0 ? 'kpi-emerald' : 'kpi-red'}`}>
                  <div className="mpr-kpi-top">
                    <span>Saldo (Gerado − Comprado)</span>
                    {analytics.netAfterPurchases >= 0 ? <ArrowUpRight size={16} /> : <ArrowDownRight size={16} />}
                  </div>
                  <strong>{formatBRL(analytics.netAfterPurchases)}</strong>
                  <small>
                    {analytics.totalPurchasedValue > 0
                      ? analytics.netAfterPurchases >= 0
                        ? 'Investimento em material já recuperado'
                        : 'Falta faturar para pagar as compras'
                      : 'Lance compras para medir retorno sobre estoque'}
                  </small>
                </div>

                <div className="mpr-kpi-card kpi-purple">
                  <div className="mpr-kpi-top">
                    <span>ROI sobre Materiais</span>
                    <TrendingUp size={16} />
                  </div>
                  <strong>{analytics.materialsROI !== null ? `${analytics.materialsROI.toFixed(1)}%` : '—'}</strong>
                  <small>Lucro operac. (Gerado − CMV): {formatBRL(analytics.operatingProfit)}</small>
                </div>
              </div>

              {/* Tabela Cruzada Material Comprado vs Gerado */}
              <div className="mpr-card">
                <div className="mpr-card-header">
                  <div>
                    <h3>Desempenho por Material: Comprado × Gerado × Lucro</h3>
                    <p>Compare quanto foi investido na compra de cada insumo versus quanto ele gerou nas vendas.</p>
                  </div>
                  <button
                    type="button"
                    className="mpr-btn-add-purchase"
                    onClick={() => handleOpenNewPurchase()}
                  >
                    <span className="mpr-btn-add-purchase-icon">
                      <Plus size={14} strokeWidth={2.6} />
                    </span>
                    <span>Registrar Compra de Material</span>
                  </button>
                </div>

                <div className="mpr-table-wrap">
                  <table className="mpr-table">
                    <thead>
                      <tr>
                        <th>Material / Insumo</th>
                        <th>Comprado (Qtd/m²)</th>
                        <th>Valor Comprado</th>
                        <th>Usado em Vendas</th>
                        <th>Custo CMV</th>
                        <th>Gerou em Vendas</th>
                        <th>Saldo (Gerado − Compra)</th>
                        <th>Lucro Operac.</th>
                        <th style={{ textAlign: 'right' }}>Status / Ação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.materialPerformance.length === 0 ? (
                        <tr>
                          <td colSpan={9} className="mpr-td-empty">
                            Nenhuma compra ou venda de material registrada no período. Clique em &quot;Registrar Compra de Material&quot; acima para começar.
                          </td>
                        </tr>
                      ) : (
                        analytics.materialPerformance.map((mat) => (
                          <tr key={mat.key}>
                            <td>
                              <strong>{mat.name}</strong>
                              <small className="text-muted" style={{ display: 'block' }}>{mat.category}</small>
                            </td>
                            <td>
                              {mat.purchasedQty > 0
                                ? `${mat.purchasedQty.toFixed(2)} ${mat.unitType === 'm2' ? 'm²' : 'un'}`
                                : '—'}
                            </td>
                            <td className="text-orange">
                              <strong>{mat.purchasedCost > 0 ? formatBRL(mat.purchasedCost) : '—'}</strong>
                            </td>
                            <td>
                              {mat.soldM2 > 0
                                ? `${mat.soldM2.toFixed(2)} m²`
                                : mat.soldQty > 0
                                ? `${mat.soldQty} un`
                                : '0'}
                            </td>
                            <td className="text-muted">{formatBRL(mat.soldCmv)}</td>
                            <td className="text-cyan"><strong>{formatBRL(mat.revenueGenerated)}</strong></td>
                            <td className={mat.purchasedCost > 0 ? (mat.purchaseBalance >= 0 ? 'text-emerald' : 'text-red') : 'text-muted'}>
                              <strong>
                                {mat.purchasedCost > 0
                                  ? `${formatBRL(mat.purchaseBalance)} ${mat.roiPct !== null ? `(${mat.roiPct.toFixed(0)}%)` : ''}`
                                  : 'Sem compra'}
                              </strong>
                            </td>
                            <td className={mat.operationalProfit >= 0 ? 'text-emerald' : 'text-red'}>
                              <strong>{formatBRL(mat.operationalProfit)}</strong>
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <div className="mpr-status-action-cell">
                                <span
                                  className={`mpr-badge ${
                                    mat.status === 'paid_back'
                                      ? 'bg-emerald'
                                      : mat.status === 'recovering' || mat.status === 'loss'
                                      ? 'bg-red'
                                      : mat.status === 'no_sales_yet'
                                      ? 'bg-amber'
                                      : 'bg-catalog'
                                  }`}
                                >
                                  <span className="mpr-badge-dot" />
                                  {mat.status === 'paid_back'
                                    ? 'Pago & Lucrando'
                                    : mat.status === 'recovering'
                                    ? 'Em Recuperação'
                                    : mat.status === 'no_sales_yet'
                                    ? 'Sem Saída'
                                    : mat.status === 'loss'
                                    ? 'Prejuízo'
                                    : 'Catálogo'}
                                </span>
                                <button
                                  type="button"
                                  className="mpr-mini-btn is-add-purchase"
                                  onClick={() => handleOpenNewPurchase(mat)}
                                  title={`Lançar compra / entrada de estoque para ${mat.name}`}
                                >
                                  <Plus size={12} strokeWidth={2.6} />
                                  <span>Compra</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Histórico de Notas / Compras Lançadas */}
              <div className="mpr-card">
                <div className="mpr-card-header">
                  <div>
                    <h3>Histórico de Compras de Materiais Registradas</h3>
                    <p>Notas e compras lançadas no sistema para cálculo exato de retorno.</p>
                  </div>
                </div>
                <div className="mpr-table-wrap">
                  <table className="mpr-table">
                    <thead>
                      <tr>
                        <th>Data</th>
                        <th>Material</th>
                        <th>Categoria</th>
                        <th>Fornecedor / NF</th>
                        <th>Qtd / Metragem</th>
                        <th>Valor Pago</th>
                        <th style={{ textAlign: 'right' }}>Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredPurchases.length === 0 ? (
                        <tr><td colSpan={7} className="mpr-td-empty">Nenhuma compra de material lançada neste período.</td></tr>
                      ) : (
                        filteredPurchases.map((p) => (
                          <tr key={p.id}>
                            <td>{formatDateBR(p.purchase_date)}</td>
                            <td><strong>{p.material_name}</strong></td>
                            <td><span className="mpr-badge bg-slate">{p.category}</span></td>
                            <td>{p.supplier || '—'}{p.invoice_code ? ` • NF ${p.invoice_code}` : ''}</td>
                            <td>{Number(p.quantity_bought).toFixed(2)} {p.unit_type === 'm2' ? 'm²' : 'un'}</td>
                            <td className="text-orange"><strong>{formatBRL(p.total_cost)}</strong></td>
                            <td style={{ textAlign: 'right' }}>
                              <div style={{ display: 'inline-flex', gap: '6px' }}>
                                <button type="button" className="mpr-mini-btn" onClick={() => handleEditPurchase(p)} title="Editar">
                                  <Edit size={13} />
                                </button>
                                <button type="button" className="mpr-mini-btn is-danger" onClick={() => handleDeletePurchase(p)} title="Excluir">
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* 4. CLIENTES (CURVA ABC) & RANKING DE PRODUTOS                  */}
          {/* ============================================================== */}
          {activeReport === 'clients_ranking' && (
            <div className="mpr-section-stack">
              <div className="mpr-card">
                <div className="mpr-card-header">
                  <div>
                    <h3>Curva ABC de Clientes (Faturamento, Recebimento &amp; Lucro)</h3>
                    <p>Classe A: até 80% do faturamento • Classe B: 80–95% • Classe C: demais clientes.</p>
                  </div>
                </div>
                <div className="mpr-table-wrap">
                  <table className="mpr-table">
                    <thead>
                      <tr>
                        <th>Classe</th>
                        <th>Cliente / Empresa</th>
                        <th>Pedidos</th>
                        <th>Faturado</th>
                        <th>Recebido</th>
                        <th>A Receber</th>
                        <th>Lucro Gerado</th>
                        <th>Partic.</th>
                        <th>Última Compra</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.clientABC.length === 0 ? (
                        <tr><td colSpan={9} className="mpr-td-empty">Sem vendas no período filtrado.</td></tr>
                      ) : (
                        analytics.clientABC.map((c) => (
                          <tr key={c.name}>
                            <td>
                              <span className={`mpr-abc-pill tier-${c.tier.toLowerCase()}`}>
                                {c.tier === 'A' && <Award size={11} />} Classe {c.tier}
                              </span>
                            </td>
                            <td><strong>{c.name}</strong></td>
                            <td>{c.orders}</td>
                            <td><strong className="text-cyan">{formatBRL(c.revenue)}</strong></td>
                            <td className="text-emerald">{formatBRL(c.paid)}</td>
                            <td className={c.pending > 0 ? 'text-orange' : 'text-muted'}>{formatBRL(c.pending)}</td>
                            <td className={c.profit >= 0 ? 'text-emerald' : 'text-red'}>
                              <strong>{formatBRL(c.profit)}</strong>
                            </td>
                            <td><strong>{c.share.toFixed(1)}%</strong></td>
                            <td>{formatDateBR(c.lastDate)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* MODAL DE DOCUMENTO OFICIAL PDF (MESMA APARÊNCIA DOS DOCUMENTOS MEGA PRINT) */}
      {isDocModalOpen && (
        <MegaPrintReportDocumentModal
          company={company}
          analytics={analytics}
          activeReport={activeReport}
          filterSummary={filterSummary}
          currentUser={currentUser}
          onClose={() => setIsDocModalOpen(false)}
        />
      )}

      {/* MODAL MODERNO PARA REGISTRAR / EDITAR COMPRA DE MATERIAL & ENTRADA NO ALMOXARIFADO */}
      {isPurchaseModalOpen && (
        <div className="mp-modal-overlay" onClick={() => setIsPurchaseModalOpen(false)}>
          <div className="mp-modal-card mp-item-modal-card mp-exec-modal-wide" onClick={(e) => e.stopPropagation()}>
            <div className="mp-modal-header mp-item-modal-header">
              <div className="mp-modal-title">
                <div className="mp-modal-title-icon">
                  <Package size={20} className="text-orange" />
                </div>
                <div>
                  <strong>
                    {purchaseForm.id ? 'Editar Compra de Material' : 'Registrar Compra de Material / Insumo'}
                  </strong>
                  <span className="mp-modal-subtitle">
                    Lance notas de aquisição e abasteça automaticamente o saldo do Almoxarifado
                  </span>
                </div>
              </div>
              <button type="button" className="mp-btn-close" onClick={() => setIsPurchaseModalOpen(false)}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSavePurchase} className="mp-item-form-modern">
              {/* Bloco 1: Integração com Almoxarifado e Catálogo */}
              <div className="mp-form-section-card">
                <div className="mp-form-grid-2">
                  <div className="mp-form-group">
                    <label>
                      <Package size={13} className="text-orange" />
                      <span>Insumo no Almoxarifado ( Abastecer Estoque )</span>
                    </label>
                    <select
                      className="mp-select-styled"
                      value={purchaseForm.stock_id || ''}
                      onChange={(e) => {
                        const stChosen = stock.find((s) => String(s.id) === e.target.value);
                        if (stChosen) {
                          setPurchaseForm((prev) => ({
                            ...prev,
                            stock_id: stChosen.id,
                            material_name: stChosen.name,
                            category: stChosen.category || prev.category,
                            unit_type: stChosen.unit || prev.unit_type,
                            supplier: stChosen.supplier || prev.supplier,
                          }));
                        } else {
                          setPurchaseForm((prev) => ({ ...prev, stock_id: '' }));
                        }
                      }}
                    >
                      <option value="">✨ Novo Insumo / Selecionar pelo Nome</option>
                      {stock.map((st) => (
                        <option key={st.id} value={st.id}>
                          📦 {st.name} (Saldo atual: {st.current_qty} {st.unit})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="mp-form-group">
                    <label>
                      <Layers size={13} className="text-blue" />
                      <span>Vincular ao Catálogo Comercial (Opcional)</span>
                    </label>
                    <select
                      className="mp-select-styled"
                      value={purchaseForm.item_id}
                      onChange={(e) => {
                        const chosen = items.find((i) => String(i.id) === e.target.value);
                        if (chosen) {
                          setPurchaseForm((prev) => ({
                            ...prev,
                            item_id: chosen.id,
                            stock_id: chosen.stock_item_id || prev.stock_id,
                            material_name: prev.material_name || chosen.name,
                            category: chosen.category || prev.category,
                            unit_type: chosen.calc_type || 'm2',
                          }));
                        } else {
                          setPurchaseForm((prev) => ({ ...prev, item_id: '' }));
                        }
                      }}
                    >
                      <option value="">-- Sem vínculo direto ao catálogo --</option>
                      {items.map((it) => (
                        <option key={it.id} value={it.id}>
                          {it.name} ({it.category})
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {!purchaseForm.id && (
                  <label className="mp-stock-autosync-toggle">
                    <input
                      type="checkbox"
                      checked={Boolean(purchaseForm.add_to_stock)}
                      onChange={(e) => setPurchaseForm({ ...purchaseForm, add_to_stock: e.target.checked })}
                    />
                    <span>
                      Somar automaticamente a quantidade comprada ao saldo do <strong>Almoxarifado</strong>
                    </span>
                  </label>
                )}
              </div>

              {/* Bloco 2: Identificação & Data */}
              <div className="mp-form-section-card">
                <div className="mp-form-group">
                  <label>
                    <FileText size={13} className="text-orange" />
                    <span>Nome do Material / Insumo Comprado *</span>
                  </label>
                  <input
                    type="text"
                    required
                    className="mp-input-styled"
                    placeholder="Ex: Bobina Lona Frontlight 440g, Caneca Branca Sublimática, Resma A4..."
                    value={purchaseForm.material_name}
                    onChange={(e) => setPurchaseForm({ ...purchaseForm, material_name: e.target.value })}
                  />
                </div>

                <div className="mp-form-grid-2">
                  <div className="mp-form-group">
                    <label>
                      <Filter size={13} />
                      <span>Categoria</span>
                    </label>
                    <input
                      type="text"
                      className="mp-input-styled"
                      list="mpr-cats-datalist"
                      value={purchaseForm.category}
                      onChange={(e) => setPurchaseForm({ ...purchaseForm, category: e.target.value })}
                    />
                    <datalist id="mpr-cats-datalist">
                      {availableCategories.map((c) => (
                        <option key={c} value={c} />
                      ))}
                    </datalist>
                  </div>

                  <div className="mp-form-group">
                    <label>
                      <Calendar size={13} />
                      <span>Data da Compra *</span>
                    </label>
                    <input
                      type="date"
                      required
                      className="mp-input-styled"
                      value={purchaseForm.purchase_date}
                      onChange={(e) => setPurchaseForm({ ...purchaseForm, purchase_date: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              {/* Bloco 3: Quantidade, Unidade, Custo e Fornecedor */}
              <div className="mp-form-section-card">
                <div className="mp-form-grid-3">
                  <div className="mp-form-group">
                    <label>
                      <Layers size={13} />
                      <span>Unidade de Medida</span>
                    </label>
                    <select
                      className="mp-select-styled"
                      value={purchaseForm.unit_type}
                      onChange={(e) => setPurchaseForm({ ...purchaseForm, unit_type: e.target.value })}
                    >
                      <option value="m2">Metro Quadrado (m²)</option>
                      <option value="m">Metro Linear (m)</option>
                      <option value="un">Unidade / Peça (un)</option>
                      <option value="folha">Folhas (fls)</option>
                      <option value="chapa">Chapa</option>
                      <option value="rolo">Bobina / Rolo</option>
                      <option value="litro">Litro (Tinta / Químico)</option>
                    </select>
                  </div>

                  <div className="mp-form-group">
                    <label>
                      <Package size={13} />
                      <span>Quantidade Comprada *</span>
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      className="mp-input-styled"
                      value={purchaseForm.quantity_bought}
                      onChange={(e) =>
                        setPurchaseForm({ ...purchaseForm, quantity_bought: parseFloat(e.target.value) || 0 })
                      }
                    />
                  </div>

                  <div className="mp-form-group">
                    <label>
                      <DollarSign size={13} className="text-emerald" />
                      <span>Valor Total Pago (R$) *</span>
                    </label>
                    <div className="mp-input-currency-wrapper">
                      <span className="mp-currency-prefix">R$</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        className="mp-input-styled mp-input-with-prefix font-bold"
                        value={purchaseForm.total_cost}
                        onChange={(e) =>
                          setPurchaseForm({ ...purchaseForm, total_cost: parseFloat(e.target.value) || 0 })
                        }
                      />
                    </div>
                  </div>
                </div>

                {Number(purchaseForm.quantity_bought) > 0 && Number(purchaseForm.total_cost) > 0 && (
                  <div className="mp-unit-cost-hint">
                    💡 Custo unitário calculado:{' '}
                    <strong>
                      {formatBRL(Number(purchaseForm.total_cost) / Number(purchaseForm.quantity_bought))} / {purchaseForm.unit_type}
                    </strong>
                  </div>
                )}

                <div className="mp-form-grid-2" style={{ marginTop: '10px' }}>
                  <div className="mp-form-group">
                    <label>
                      <ShoppingBag size={13} />
                      <span>Fornecedor</span>
                    </label>
                    <input
                      type="text"
                      className="mp-input-styled"
                      placeholder="Ex: Distribuidora Norte"
                      value={purchaseForm.supplier}
                      onChange={(e) => setPurchaseForm({ ...purchaseForm, supplier: e.target.value })}
                    />
                  </div>

                  <div className="mp-form-group">
                    <label>
                      <FileText size={13} />
                      <span>Nº Nota Fiscal / Pedido</span>
                    </label>
                    <input
                      type="text"
                      className="mp-input-styled"
                      placeholder="Ex: NF-00124"
                      value={purchaseForm.invoice_code}
                      onChange={(e) => setPurchaseForm({ ...purchaseForm, invoice_code: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              <div className="mp-modal-actions mp-item-modal-actions">
                <button
                  type="button"
                  className="mp-btn-cancel-modern"
                  onClick={() => setIsPurchaseModalOpen(false)}
                >
                  <X size={15} /> Cancelar
                </button>
                <button
                  type="submit"
                  className="mp-btn-action-primary-modern"
                  disabled={isSavingPurchase}
                >
                  <CheckCircle2 size={16} /> {isSavingPurchase ? 'Salvando...' : 'Salvar Compra & Estoque'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
