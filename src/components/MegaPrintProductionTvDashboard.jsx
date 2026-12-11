import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Printer,
  Sparkles,
  Scissors,
  PackageCheck,
  Flame,
  Ruler,
  RefreshCw,
  Maximize2,
  Minimize2,
  Sun,
  Moon,
  Kanban,
  LayoutGrid,
  List,
  Calendar,
  Play,
  Pause,
  ZoomIn,
  Repeat,
  CheckCircle2,
} from 'lucide-react';
import { apiGetMegaPrintData, subscribeToRealtimeSync } from '../utils/api';
import MegaPrintOrderDetailModal from './MegaPrintOrderDetailModal';
import './MegaPrintProductionTvDashboard.css';

function getLocalIsoDate(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

function formatShortDateBR(dateStr) {
  if (!dateStr) return '';
  const parts = String(dateStr).split('T')[0].split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}`;
  }
  return dateStr;
}

function formatDateBR(dateStr) {
  if (!dateStr) return '';
  const parts = String(dateStr).split('T')[0].split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
}

function isImageArtUrl(url) {
  if (!url || typeof url !== 'string') return false;
  if (url.startsWith('data:image/')) return true;
  return Boolean(url.match(/\.(jpeg|jpg|gif|png|webp|svg)($|\?)/i));
}

function cleanOperationalNote(notes) {
  if (!notes) return '';
  const cleaned = String(notes)
    .replace(/Gerado a partir do Or[cç]amento\s*#[A-Za-z0-9_-]+\.?/gi, '')
    .trim();
  return cleaned;
}

const TV_STAGE_COLUMNS = [
  {
    id: 'Aguardando Arte',
    key: 'art',
    title: '1. Aguardando Arte',
    shortLabel: 'Arte',
    pillClass: 'st-art',
    dotClass: 'c-art',
    icon: Sparkles,
  },
  {
    id: 'Em Produção',
    key: 'machine',
    title: '2. Na Máquina / Impressão',
    shortLabel: 'Na Máquina',
    pillClass: 'st-machine',
    dotClass: 'c-machine',
    icon: Printer,
  },
  {
    id: 'Acabamento',
    key: 'finish',
    title: '3. Acabamento',
    shortLabel: 'Acabamento',
    pillClass: 'st-finish',
    dotClass: 'c-finish',
    icon: Scissors,
  },
  {
    id: 'Pronto para Retirada',
    key: 'ready',
    title: '4. Pronto p/ Retirada',
    shortLabel: 'Pronto',
    pillClass: 'st-ready',
    dotClass: 'c-ready',
    icon: PackageCheck,
  },
];

const CYCLE_ORDER = ['kanban', 'cards', 'table'];

export default function MegaPrintProductionTvDashboard() {
  const [sales, setSales] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState(null);
  const [now, setNow] = useState(() => new Date());

  // Modo de visão igual ao da Fila de Produção: 'kanban' | 'cards' | 'table'
  const [tvViewMode, setTvViewMode] = useState(() => {
    try {
      const saved = localStorage.getItem('mptv_view_mode');
      if (saved === 'kanban' || saved === 'cards' || saved === 'table') return saved;
      if (saved === 'products') return 'table';
      return 'kanban';
    } catch {
      return 'kanban';
    }
  });
  const [autoCycle, setAutoCycle] = useState(() => {
    try {
      return localStorage.getItem('mptv_auto_cycle') === '1';
    } catch {
      return false;
    }
  });
  const [stageFilter, setStageFilter] = useState('ALL'); // 'ALL' | 'URGENT' | stageId
  const [selectedOrder, setSelectedOrder] = useState(null);

  const [autoScroll, setAutoScroll] = useState(() => {
    try {
      const v = localStorage.getItem('mptv_auto_scroll');
      return v === null ? true : v === '1';
    } catch {
      return true;
    }
  });
  const [largeScale, setLargeScale] = useState(() => {
    try {
      return localStorage.getItem('mptv_scale_lg') === '1';
    } catch {
      return false;
    }
  });
  const [tvLightMode, setTvLightMode] = useState(() => {
    try {
      return localStorage.getItem('mptv_light_mode') === '1';
    } catch {
      return false;
    }
  });
  const [isFullscreen, setIsFullscreen] = useState(false);

  const scrollContainersRef = useRef([]);
  const hoveredSetRef = useRef(new Set());

  useEffect(() => {
    document.title = 'Mega Print • Painel TV Fila de Produção';
  }, []);

  useEffect(() => {
    try { localStorage.setItem('mptv_view_mode', tvViewMode); } catch {}
  }, [tvViewMode]);

  useEffect(() => {
    try { localStorage.setItem('mptv_auto_cycle', autoCycle ? '1' : '0'); } catch {}
  }, [autoCycle]);

  useEffect(() => {
    try { localStorage.setItem('mptv_auto_scroll', autoScroll ? '1' : '0'); } catch {}
  }, [autoScroll]);

  useEffect(() => {
    try { localStorage.setItem('mptv_scale_lg', largeScale ? '1' : '0'); } catch {}
  }, [largeScale]);

  useEffect(() => {
    try { localStorage.setItem('mptv_light_mode', tvLightMode ? '1' : '0'); } catch {}
  }, [tvLightMode]);

  // Relógio 1s
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Ciclo automático entre Kanban, Cards e Tabela (pausa enquanto o modal de detalhes está aberto)
  useEffect(() => {
    if (!autoCycle || selectedOrder) return undefined;
    const timer = setInterval(() => {
      setTvViewMode((prev) => {
        const idx = CYCLE_ORDER.indexOf(prev);
        return CYCLE_ORDER[(idx + 1) % CYCLE_ORDER.length];
      });
    }, 22000);
    return () => clearInterval(timer);
  }, [autoCycle, selectedOrder]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch (e) {
      console.warn('Fullscreen não disponível:', e);
    }
  };

  const fetchProductionData = useCallback(async (silent = false) => {
    if (!silent) setIsSyncing(true);
    try {
      const res = await apiGetMegaPrintData('megaprint');
      if (res && res.success) {
        setSales(Array.isArray(res.sales) ? res.sales : []);
        setLastSyncAt(new Date());
      }
    } catch (err) {
      console.warn('Erro ao sincronizar Painel TV Mega Print:', err);
    } finally {
      setIsLoading(false);
      setIsSyncing(false);
    }
  }, []);

  useEffect(() => {
    fetchProductionData(false);
    const pollTimer = setInterval(() => fetchProductionData(true), 12000);
    const onFocus = () => fetchProductionData(true);
    window.addEventListener('focus', onFocus);

    let unsub = null;
    try {
      if (typeof subscribeToRealtimeSync === 'function') {
        unsub = subscribeToRealtimeSync(() => fetchProductionData(true));
      }
    } catch {}

    return () => {
      clearInterval(pollTimer);
      window.removeEventListener('focus', onFocus);
      if (typeof unsub === 'function') unsub();
    };
  }, [fetchProductionData]);

  // Rolagem automática suave (pausa quando modal aberto ou mouse sobre a coluna)
  useEffect(() => {
    if (!autoScroll || selectedOrder) return undefined;
    const states = new Map();

    const interval = setInterval(() => {
      const nodes = scrollContainersRef.current.filter(Boolean);
      nodes.forEach((el, idx) => {
        if (hoveredSetRef.current.has(idx)) return;
        const maxScroll = el.scrollHeight - el.clientHeight;
        if (maxScroll <= 12) return;

        const st = states.get(el) || { dir: 1, pauseTicks: 0 };
        if (st.pauseTicks > 0) {
          st.pauseTicks -= 1;
          states.set(el, st);
          return;
        }

        if (st.dir === 1) {
          if (el.scrollTop + 2 >= maxScroll) {
            st.dir = -1;
            st.pauseTicks = 28;
          } else {
            el.scrollTop += 1.4;
          }
        } else {
          el.scrollTop = 0;
          st.dir = 1;
          st.pauseTicks = 28;
        }
        states.set(el, st);
      });
    }, 120);

    return () => clearInterval(interval);
  }, [autoScroll, tvViewMode, sales.length, selectedOrder, stageFilter]);

  // Processamento das ordens ativas
  const activeOrders = useMemo(() => {
    const todayStr = getLocalIsoDate(0);
    const afterTomorrow = getLocalIsoDate(2);

    return (sales || [])
      .filter((sale) => (sale.production_status || 'Em Produção') !== 'Entregue')
      .map((sale) => {
        const pStatus = sale.production_status || 'Em Produção';
        const isReady = pStatus === 'Pronto para Retirada';
        const dDate = sale.delivery_date ? String(sale.delivery_date).split('T')[0] : '';
        const isExpress =
          String(sale.delivery_deadline || '').toLowerCase().includes('express') ||
          String(sale.delivery_deadline || '').toLowerCase().includes('mesmo dia') ||
          String(sale.notes || '').toLowerCase().includes('urgente');

        let priorityLevel = 3;
        let priorityLabel = 'Normal';
        let priorityClass = 'prio-normal';

        if (isReady) {
          priorityLevel = 4;
          priorityLabel = 'Pronto';
          priorityClass = 'prio-ready';
        } else if (isExpress || (dDate && dDate <= todayStr)) {
          priorityLevel = 1;
          priorityLabel = dDate && dDate < todayStr ? 'Atrasado' : 'Urgente';
          priorityClass = 'prio-urgent';
        } else if (dDate && dDate <= afterTomorrow) {
          priorityLevel = 2;
          priorityLabel = 'Alta';
          priorityClass = 'prio-high';
        }

        const parsedItems = Array.isArray(sale.items)
          ? sale.items
          : typeof sale.items_json === 'string'
            ? (() => {
                try {
                  return JSON.parse(sale.items_json);
                } catch {
                  return [];
                }
              })()
            : [];

        let orderM2 = 0;
        let orderUnits = 0;
        parsedItems.forEach((it) => {
          const qty = Number(it.quantity) || 1;
          orderUnits += qty;
          if (it.calc_type === 'm2' || (Number(it.width) > 0 && Number(it.height) > 0)) {
            const m2Val = Number(it.m2) || Number(it.width) * Number(it.height) || 0;
            orderM2 += m2Val * qty;
          }
        });

        return {
          ...sale,
          production_status: pStatus,
          parsedItems,
          orderM2,
          orderUnits,
          opNote: cleanOperationalNote(sale.notes),
          priorityLevel,
          priorityLabel,
          priorityClass,
        };
      })
      .sort((a, b) => {
        if (a.priorityLevel !== b.priorityLevel) return a.priorityLevel - b.priorityLevel;
        const dateA = a.delivery_date || '9999-99-99';
        const dateB = b.delivery_date || '9999-99-99';
        if (dateA !== dateB) return dateA.localeCompare(dateB);
        return String(b.code || '').localeCompare(String(a.code || ''));
      });
  }, [sales]);

  // Mantém o pedido selecionado sincronizado caso atualize em segundo plano
  const syncedSelectedOrder = useMemo(() => {
    if (!selectedOrder) return null;
    return activeOrders.find((o) => String(o.id) === String(selectedOrder.id)) || selectedOrder;
  }, [selectedOrder, activeOrders]);

  // Ordens filtradas pelo filtro rápido da faixa superior
  const filteredOrders = useMemo(() => {
    if (stageFilter === 'ALL') return activeOrders;
    if (stageFilter === 'URGENT') return activeOrders.filter((o) => o.priorityLevel === 1);
    return activeOrders.filter((o) => o.production_status === stageFilter);
  }, [activeOrders, stageFilter]);

  const explodedProducts = useMemo(() => {
    const rows = [];
    filteredOrders.forEach((order) => {
      const stageDef =
        TV_STAGE_COLUMNS.find((c) => c.id === order.production_status) || TV_STAGE_COLUMNS[1];
      const itemsList =
        Array.isArray(order.parsedItems) && order.parsedItems.length > 0
          ? order.parsedItems
          : [{ name: 'Serviço Gráfico / Sob Encomenda', quantity: 1 }];

      itemsList.forEach((it, idx) => {
        const qty = Number(it.quantity) || 1;
        const w = Number(it.width) || 0;
        const h = Number(it.height) || 0;
        const unitM2 = Number(it.m2) || (w > 0 && h > 0 ? w * h : 0);
        const lineM2 = it.calc_type === 'm2' || unitM2 > 0 ? unitM2 * qty : 0;

        rows.push({
          rowKey: `${order.id}-${idx}`,
          orderRef: order,
          code: order.code,
          clientName: order.client_name,
          deliveryDate: order.delivery_date,
          deliveryDeadline: order.delivery_deadline,
          priorityLevel: order.priorityLevel,
          priorityLabel: order.priorityLabel,
          priorityClass: order.priorityClass,
          stageTitle: stageDef.shortLabel,
          stagePillClass: stageDef.pillClass,
          opNote: order.opNote,
          productName: it.name || 'Item Gráfico',
          quantity: qty,
          width: w,
          height: h,
          lineM2,
          finishing: it.finishing || it.description || '',
        });
      });
    });
    return rows;
  }, [filteredOrders]);

  const tvStats = useMemo(() => {
    let urgentCount = 0;
    let artCount = 0;
    let machineCount = 0;
    let finishCount = 0;
    let readyCount = 0;
    let totalM2 = 0;
    let machineM2 = 0;
    let totalItems = 0;

    activeOrders.forEach((o) => {
      totalM2 += o.orderM2;
      totalItems += Math.max(1, (o.parsedItems || []).length);
      if (o.priorityLevel === 1) urgentCount += 1;
      if (o.production_status === 'Aguardando Arte') artCount += 1;
      else if (o.production_status === 'Em Produção') {
        machineCount += 1;
        machineM2 += o.orderM2;
      } else if (o.production_status === 'Acabamento') finishCount += 1;
      else if (o.production_status === 'Pronto para Retirada') readyCount += 1;
    });

    return {
      activeOrdersCount: activeOrders.length,
      totalItems,
      urgentCount,
      artCount,
      machineCount,
      machineM2,
      finishCount,
      readyCount,
      totalM2,
    };
  }, [activeOrders]);

  const stageColumnsData = useMemo(() => {
    return TV_STAGE_COLUMNS.map((col) => {
      const baseOrders =
        stageFilter === 'URGENT'
          ? activeOrders.filter((o) => o.priorityLevel === 1)
          : activeOrders;
      const colOrders = baseOrders.filter((o) => o.production_status === col.id);
      const colM2 = colOrders.reduce((acc, o) => acc + o.orderM2, 0);
      return {
        ...col,
        orders: colOrders,
        colM2,
      };
    });
  }, [activeOrders, stageFilter]);

  const handleToggleStageFilter = (target) => {
    setStageFilter((prev) => (prev === target ? 'ALL' : target));
  };

  const renderCompactOrderCard = (order, showStageBadge = false) => {
    const hasArtImage = isImageArtUrl(order.art_url);
    const itemsList = Array.isArray(order.parsedItems) ? order.parsedItems : [];
    const stageDef =
      TV_STAGE_COLUMNS.find((c) => c.id === order.production_status) || TV_STAGE_COLUMNS[1];

    return (
      <article
        key={order.id}
        className={`mptv-order-card ${order.priorityClass}`}
        onClick={() => setSelectedOrder(order)}
        title="Clique para abrir todos os detalhes dos produtos deste pedido"
      >
        <div className="mptv-card-head">
          <div className="mptv-card-head-left">
            <span className="mptv-os-code">#{order.code}</span>
            {order.delivery_date && (
              <span className="mptv-date-mini">
                <Calendar size={10} /> {formatShortDateBR(order.delivery_date)}
              </span>
            )}
          </div>

          <div className="mptv-card-head-right">
            {showStageBadge && (
              <span className={`mptv-stage-pill ${stageDef.pillClass}`}>
                {stageDef.shortLabel}
              </span>
            )}
            <span className={`mptv-prio-badge ${order.priorityClass}`}>
              {order.priorityLevel === 1 && <Flame size={10} />}
              {order.priorityLabel}
            </span>
          </div>
        </div>

        <div className="mptv-client-line">
          <strong className="mptv-client-name">{order.client_name}</strong>
          {hasArtImage && (
            <span className="mptv-art-mini">
              <img src={order.art_url} alt="Arte" />
            </span>
          )}
        </div>

        {itemsList.length > 0 && (
          <div className="mptv-products-compact">
            {itemsList.map((it, iIdx) => {
              const qty = Number(it.quantity) || 1;
              const w = Number(it.width) || 0;
              const h = Number(it.height) || 0;
              const unitM2 = Number(it.m2) || (w > 0 && h > 0 ? w * h : 0);
              const totalItemM2 = it.calc_type === 'm2' || unitM2 > 0 ? unitM2 * qty : 0;

              return (
                <div key={`${order.id}-it-${iIdx}`} className="mptv-prod-row">
                  <div className="mptv-prod-row-left">
                    <span className="mptv-prod-qty">{qty}x</span>
                    <span className="mptv-prod-name">{it.name || 'Produto Gráfico'}</span>
                  </div>
                  {(w > 0 || totalItemM2 > 0) && (
                    <div className="mptv-prod-row-right">
                      {w > 0 && h > 0 && (
                        <span className="mptv-mini-spec">
                          {w}×{h}m
                        </span>
                      )}
                      {totalItemM2 > 0 && (
                        <span className="mptv-mini-spec is-m2">
                          {totalItemM2.toFixed(2)}m²
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {order.opNote && <div className="mptv-note-inline">📌 {order.opNote}</div>}
      </article>
    );
  };

  const timeFormatted = now.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const dateShort = now.toLocaleDateString('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: '2-digit',
  });
  const syncTimeStr = lastSyncAt
    ? lastSyncAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : '--:--';

  scrollContainersRef.current = [];

  return (
    <div className={`mptv-root ${tvLightMode ? 'is-light' : ''} ${largeScale ? 'is-scale-lg' : ''}`}>
      <div className="mptv-cmyk-topline" />

      {/* CABEÇALHO ULTRA-ENXUTO */}
      <header className="mptv-header">
        <div className="mptv-brand">
          <div className="mptv-logo-box">
            <img
              src={
                tvLightMode
                  ? '/assets/megaprint-logo-light.png?v=20261130_2'
                  : '/assets/megaprint-logo-dark.png'
              }
              alt="Mega Print"
              className="mptv-logo-img"
            />
          </div>
          <div className="mptv-brand-title-row">
            <h1>FILA DE PRODUÇÃO</h1>
            <span className="mptv-live-pill">
              <span className="mptv-live-dot" />
              AO VIVO
            </span>
            <span className="mptv-sync-hint">
              {isSyncing ? 'sincronizando...' : `sync ${syncTimeStr}`}
            </span>
          </div>
        </div>

        {/* SELETOR DE VISÃO: KANBAN | CARDS | TABELA (+ CICLO) */}
        <div className="mptv-center-nav">
          <div className="mptv-segmented-views" role="group" aria-label="Visualização da fila na TV">
            <button
              type="button"
              className={`mptv-seg-btn ${tvViewMode === 'kanban' ? 'is-active' : ''}`}
              onClick={() => {
                setAutoCycle(false);
                setTvViewMode('kanban');
              }}
            >
              <Kanban size={13} />
              <span>Kanban</span>
            </button>
            <button
              type="button"
              className={`mptv-seg-btn ${tvViewMode === 'cards' ? 'is-active' : ''}`}
              onClick={() => {
                setAutoCycle(false);
                setTvViewMode('cards');
              }}
            >
              <LayoutGrid size={13} />
              <span>Cards</span>
            </button>
            <button
              type="button"
              className={`mptv-seg-btn ${tvViewMode === 'table' ? 'is-active' : ''}`}
              onClick={() => {
                setAutoCycle(false);
                setTvViewMode('table');
              }}
            >
              <List size={13} />
              <span>Tabela</span>
            </button>
          </div>

          <button
            type="button"
            className={`mptv-ctrl-btn ${autoCycle ? 'is-active' : ''}`}
            onClick={() => setAutoCycle((v) => !v)}
            title="Alternar automaticamente entre Kanban, Cards e Tabela a cada 22s"
          >
            <Repeat size={13} />
            <span>Ciclo</span>
          </button>
        </div>

        {/* RELÓGIO + CONTROLES COMPACTOS */}
        <div className="mptv-right-tools">
          <div className="mptv-clock-inline">
            <span className="mptv-clock-time">{timeFormatted}</span>
            <span className="mptv-clock-date">{dateShort}</span>
          </div>

          <button
            type="button"
            className={`mptv-ctrl-btn ${autoScroll ? 'is-active' : ''}`}
            onClick={() => setAutoScroll((v) => !v)}
            title="Rolagem automática das colunas/lista"
          >
            {autoScroll ? <Pause size={12} /> : <Play size={12} />}
            <span>Auto</span>
          </button>

          <button
            type="button"
            className={`mptv-ctrl-btn ${largeScale ? 'is-active' : ''}`}
            onClick={() => setLargeScale((v) => !v)}
            title="Ampliar fonte para TVs distantes"
          >
            <ZoomIn size={13} />
            <span>TV+</span>
          </button>

          <button
            type="button"
            className="mptv-ctrl-btn is-icon-only"
            onClick={() => setTvLightMode((v) => !v)}
            title={tvLightMode ? 'Modo Escuro' : 'Modo Claro'}
          >
            {tvLightMode ? <Moon size={13} /> : <Sun size={13} />}
          </button>

          <button
            type="button"
            className="mptv-ctrl-btn is-icon-only"
            onClick={() => fetchProductionData(false)}
            title="Atualizar agora"
          >
            <RefreshCw size={13} className={isSyncing ? 'spin' : ''} />
          </button>

          <button
            type="button"
            className="mptv-ctrl-btn is-active"
            onClick={toggleFullscreen}
            title="Tela Cheia (F11)"
          >
            {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            <span>{isFullscreen ? 'Sair' : 'Tela Cheia'}</span>
          </button>
        </div>
      </header>

      {/* FAIXA DE INDICADORES & FILTROS RÁPIDOS EM LINHA ÚNICA */}
      <div className="mptv-ribbon">
        <div className="mptv-ribbon-pills">
          <button
            type="button"
            className={`mptv-rpill ${stageFilter === 'ALL' ? 'is-selected' : ''}`}
            onClick={() => setStageFilter('ALL')}
          >
            <span className="mptv-rpill-dot c-cyan" />
            <span>Na Fila:</span>
            <strong>{tvStats.activeOrdersCount}</strong>
            <small>({tvStats.totalItems} itens)</small>
          </button>

          <button
            type="button"
            className={`mptv-rpill tone-urgent ${tvStats.urgentCount > 0 ? 'has-alert' : ''} ${stageFilter === 'URGENT' ? 'is-selected' : ''}`}
            onClick={() => handleToggleStageFilter('URGENT')}
          >
            <span className="mptv-rpill-dot c-red" />
            <span>Urgentes / Hoje:</span>
            <strong>{tvStats.urgentCount}</strong>
          </button>

          <button
            type="button"
            className={`mptv-rpill ${stageFilter === 'Aguardando Arte' ? 'is-selected' : ''}`}
            onClick={() => handleToggleStageFilter('Aguardando Arte')}
          >
            <span className="mptv-rpill-dot c-art" />
            <span>1. Arte:</span>
            <strong>{tvStats.artCount}</strong>
          </button>

          <button
            type="button"
            className={`mptv-rpill ${stageFilter === 'Em Produção' ? 'is-selected' : ''}`}
            onClick={() => handleToggleStageFilter('Em Produção')}
          >
            <span className="mptv-rpill-dot c-machine" />
            <span>2. Máquina:</span>
            <strong>{tvStats.machineCount}</strong>
            {tvStats.machineM2 > 0 && <small>({tvStats.machineM2.toFixed(1)}m²)</small>}
          </button>

          <button
            type="button"
            className={`mptv-rpill ${stageFilter === 'Acabamento' ? 'is-selected' : ''}`}
            onClick={() => handleToggleStageFilter('Acabamento')}
          >
            <span className="mptv-rpill-dot c-finish" />
            <span>3. Acabamento:</span>
            <strong>{tvStats.finishCount}</strong>
          </button>

          <button
            type="button"
            className={`mptv-rpill ${stageFilter === 'Pronto para Retirada' ? 'is-selected' : ''}`}
            onClick={() => handleToggleStageFilter('Pronto para Retirada')}
          >
            <span className="mptv-rpill-dot c-ready" />
            <span>4. Prontos:</span>
            <strong>{tvStats.readyCount}</strong>
          </button>
        </div>

        <div className="mptv-ribbon-m2">
          <Ruler size={13} />
          <span>Em Linha:</span>
          <strong>{tvStats.totalM2.toFixed(2)} m²</strong>
        </div>
      </div>

      {/* CONTEÚDO PRINCIPAL OCUPANDO MÁXIMA ÁREA DA TV */}
      {isLoading ? (
        <div className="mptv-col-empty" style={{ flex: 1 }}>
          <RefreshCw size={28} className="spin" />
          <strong>Carregando fila de produção...</strong>
        </div>
      ) : tvViewMode === 'cards' ? (
        <div
          className="mptv-cards-grid-wrap"
          ref={(el) => {
            scrollContainersRef.current[0] = el;
          }}
          onMouseEnter={() => hoveredSetRef.current.add(0)}
          onMouseLeave={() => hoveredSetRef.current.delete(0)}
        >
          {filteredOrders.length === 0 ? (
            <div className="mptv-col-empty" style={{ minHeight: '280px' }}>
              <CheckCircle2 size={38} />
              <strong>Nenhum pedido para o filtro selecionado</strong>
            </div>
          ) : (
            <div className="mptv-cards-grid">
              {filteredOrders.map((order) => renderCompactOrderCard(order, true))}
            </div>
          )}
        </div>
      ) : tvViewMode === 'table' ? (
        <div
          className="mptv-products-table-wrap"
          ref={(el) => {
            scrollContainersRef.current[0] = el;
          }}
          onMouseEnter={() => hoveredSetRef.current.add(0)}
          onMouseLeave={() => hoveredSetRef.current.delete(0)}
        >
          {explodedProducts.length === 0 ? (
            <div className="mptv-col-empty" style={{ minHeight: '280px' }}>
              <CheckCircle2 size={38} />
              <strong>Nenhum produto pendente na fila de produção</strong>
            </div>
          ) : (
            <table className="mptv-table">
              <thead>
                <tr>
                  <th>OS</th>
                  <th>Prioridade</th>
                  <th>Etapa</th>
                  <th>Qtd</th>
                  <th>Produto / Material</th>
                  <th>Medidas &amp; Área</th>
                  <th>Acabamento / Obs</th>
                  <th>Cliente</th>
                  <th>Entrega</th>
                </tr>
              </thead>
              <tbody>
                {explodedProducts.map((row) => (
                  <tr
                    key={row.rowKey}
                    className={row.priorityLevel === 1 ? 'row-urgent' : ''}
                    onClick={() => setSelectedOrder(row.orderRef)}
                    title="Clique para abrir os detalhes completos do pedido e produtos"
                  >
                    <td>
                      <span className="mptv-os-code">#{row.code}</span>
                    </td>
                    <td>
                      <span className={`mptv-prio-badge ${row.priorityClass}`}>
                        {row.priorityLabel}
                      </span>
                    </td>
                    <td>
                      <span className={`mptv-stage-pill ${row.stagePillClass}`}>
                        {row.stageTitle}
                      </span>
                    </td>
                    <td>
                      <span className="mptv-prod-qty">{row.quantity}x</span>
                    </td>
                    <td>
                      <strong>{row.productName}</strong>
                    </td>
                    <td>
                      {row.width > 0 && row.height > 0 ? (
                        <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap' }}>
                          <span className="mptv-mini-spec">
                            {row.width}×{row.height}m
                          </span>
                          {row.lineM2 > 0 && (
                            <span className="mptv-mini-spec is-m2">
                              {row.lineM2.toFixed(2)}m²
                            </span>
                          )}
                        </div>
                      ) : row.lineM2 > 0 ? (
                        <span className="mptv-mini-spec is-m2">{row.lineM2.toFixed(2)}m²</span>
                      ) : (
                        <span style={{ opacity: 0.55 }}>Unid.</span>
                      )}
                    </td>
                    <td>
                      {row.finishing ? (
                        <span style={{ fontWeight: 600 }}>{row.finishing}</span>
                      ) : row.opNote ? (
                        <span style={{ color: '#fbbf24' }}>{row.opNote}</span>
                      ) : (
                        <span style={{ opacity: 0.4 }}>—</span>
                      )}
                    </td>
                    <td>
                      <strong>{row.clientName}</strong>
                    </td>
                    <td>
                      <strong>{formatDateBR(row.deliveryDate) || 'A combinar'}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      ) : (
        <main className="mptv-stage-board">
          {stageColumnsData.map((col, colIdx) => {
            const StageIcon = col.icon;
            const isDimmed =
              stageFilter !== 'ALL' && stageFilter !== 'URGENT' && stageFilter !== col.id;
            return (
              <section
                key={col.id}
                className={`mptv-stage-col stage-${col.key} ${isDimmed ? 'is-dimmed' : ''}`}
              >
                <div className="mptv-col-head">
                  <div className="mptv-col-title-wrap">
                    <span className="mptv-col-icon">
                      <StageIcon size={13} />
                    </span>
                    <strong>{col.title}</strong>
                  </div>

                  <div className="mptv-col-badges">
                    {col.colM2 > 0 && (
                      <span className="mptv-col-m2">{col.colM2.toFixed(1)}m²</span>
                    )}
                    <span className="mptv-col-count">{col.orders.length}</span>
                  </div>
                </div>

                <div
                  className="mptv-col-scroll"
                  ref={(el) => {
                    scrollContainersRef.current[colIdx] = el;
                  }}
                  onMouseEnter={() => hoveredSetRef.current.add(colIdx)}
                  onMouseLeave={() => hoveredSetRef.current.delete(colIdx)}
                >
                  {col.orders.length === 0 ? (
                    <div className="mptv-col-empty">
                      <StageIcon size={20} style={{ opacity: 0.3 }} />
                      <span>Vazio</span>
                    </div>
                  ) : (
                    col.orders.map((order) => renderCompactOrderCard(order, false))
                  )}
                </div>
              </section>
            );
          })}
        </main>
      )}

      {/* MODAL LIMPO E MODERNO DE DETALHES DO PEDIDO E PRODUTOS */}
      <MegaPrintOrderDetailModal
        order={syncedSelectedOrder}
        onClose={() => setSelectedOrder(null)}
        lightMode={tvLightMode}
        showFinancials={false}
      />
    </div>
  );
}
