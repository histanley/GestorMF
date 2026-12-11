import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Printer,
  Sparkles,
  Scissors,
  PackageCheck,
  Flame,
  Package,
  Ruler,
  RefreshCw,
  Maximize2,
  Minimize2,
  Sun,
  Moon,
  Kanban,
  List,
  Calendar,
  Play,
  Pause,
  ZoomIn,
  Layers,
  CheckCircle2,
} from 'lucide-react';
import { apiGetMegaPrintData, subscribeToRealtimeSync } from '../utils/api';
import './MegaPrintProductionTvDashboard.css';

function getLocalIsoDate(offsetDays = 0) {
  const d = new Date(Date.now() + offsetDays * 86400000);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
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

const TV_STAGE_COLUMNS = [
  {
    id: 'Aguardando Arte',
    key: 'art',
    title: '1. Aguardando Arte',
    subtitle: 'Pré-impressão & Fechamento',
    shortLabel: 'Aguardando Arte',
    pillClass: 'st-art',
    icon: Sparkles,
  },
  {
    id: 'Em Produção',
    key: 'machine',
    title: '2. Na Máquina / Impressão',
    subtitle: 'Plotters & Impressão Digital',
    shortLabel: 'Na Máquina',
    pillClass: 'st-machine',
    icon: Printer,
  },
  {
    id: 'Acabamento',
    key: 'finish',
    title: '3. Acabamento',
    subtitle: 'Corte, Refile, Solda & Ilhós',
    shortLabel: 'Acabamento',
    pillClass: 'st-finish',
    icon: Scissors,
  },
  {
    id: 'Pronto para Retirada',
    key: 'ready',
    title: '4. Pronto p/ Retirada',
    subtitle: 'Expedição & Entrega no Balcão',
    shortLabel: 'Pronto p/ Retirada',
    pillClass: 'st-ready',
    icon: PackageCheck,
  },
];

export default function MegaPrintProductionTvDashboard() {
  const [sales, setSales] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState(null);
  const [now, setNow] = useState(() => new Date());

  // Preferências visuais independentes da TV (salvas no navegador da TV)
  const [tvViewMode, setTvViewMode] = useState(() => {
    try {
      return localStorage.getItem('mptv_view_mode') || 'board';
    } catch {
      return 'board';
    }
  }); // 'board' | 'products' | 'cycle'
  const [cycleActiveView, setCycleActiveView] = useState('board');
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
  const [lightboxUrl, setLightboxUrl] = useState(null);

  const scrollContainersRef = useRef([]);
  const hoveredSetRef = useRef(new Set());

  useEffect(() => {
    document.title = 'Mega Print • Painel TV Fila de Produção';
  }, []);

  useEffect(() => {
    try { localStorage.setItem('mptv_view_mode', tvViewMode); } catch {}
  }, [tvViewMode]);

  useEffect(() => {
    try { localStorage.setItem('mptv_auto_scroll', autoScroll ? '1' : '0'); } catch {}
  }, [autoScroll]);

  useEffect(() => {
    try { localStorage.setItem('mptv_scale_lg', largeScale ? '1' : '0'); } catch {}
  }, [largeScale]);

  useEffect(() => {
    try { localStorage.setItem('mptv_light_mode', tvLightMode ? '1' : '0'); } catch {}
  }, [tvLightMode]);

  // Relógio em tempo real (1s)
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Alternância automática entre Quadro Esteira e Lista de Produtos quando no modo 'cycle'
  useEffect(() => {
    if (tvViewMode !== 'cycle') {
      setCycleActiveView(tvViewMode);
      return undefined;
    }
    setCycleActiveView('board');
    const timer = setInterval(() => {
      setCycleActiveView((prev) => (prev === 'board' ? 'products' : 'board'));
    }, 22000);
    return () => clearInterval(timer);
  }, [tvViewMode]);

  // Monitoramento de Fullscreen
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

  // Busca em tempo real dos dados da Mega Print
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
    const pollTimer = setInterval(() => {
      fetchProductionData(true);
    }, 12000);

    const onFocus = () => fetchProductionData(true);
    window.addEventListener('focus', onFocus);

    let unsub = null;
    try {
      if (typeof subscribeToRealtimeSync === 'function') {
        unsub = subscribeToRealtimeSync(() => {
          fetchProductionData(true);
        });
      }
    } catch {}

    return () => {
      clearInterval(pollTimer);
      window.removeEventListener('focus', onFocus);
      if (typeof unsub === 'function') unsub();
    };
  }, [fetchProductionData]);

  // Rolagem automática suave para colunas/tabela que ultrapassem a altura da TV
  useEffect(() => {
    if (!autoScroll) return undefined;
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
            st.pauseTicks = 28; // ~3.3s pausa no final
          } else {
            el.scrollTop += 1.4;
          }
        } else {
          el.scrollTop = 0;
          st.dir = 1;
          st.pauseTicks = 28; // ~3.3s pausa no topo
        }
        states.set(el, st);
      });
    }, 120);

    return () => clearInterval(interval);
  }, [autoScroll, cycleActiveView, sales.length]);

  // Processamento dos pedidos ativos na fila de produção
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
        let priorityLabel = 'Fila Normal';
        let priorityClass = 'prio-normal';

        if (isReady) {
          priorityLevel = 4;
          priorityLabel = 'Pronto p/ Retirada';
          priorityClass = 'prio-ready';
        } else if (isExpress || (dDate && dDate <= todayStr)) {
          priorityLevel = 1;
          priorityLabel = dDate && dDate < todayStr ? '🚨 Atrasado' : '🔥 Urgente / Hoje';
          priorityClass = 'prio-urgent';
        } else if (dDate && dDate <= afterTomorrow) {
          priorityLevel = 2;
          priorityLabel = '⚡ Alta Prioridade';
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

  // Lista explodida de todos os produtos individuais na fila de produção
  const explodedProducts = useMemo(() => {
    const rows = [];
    activeOrders.forEach((order) => {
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
        const lineM2 = (it.calc_type === 'm2' || unitM2 > 0) ? unitM2 * qty : 0;

        rows.push({
          rowKey: `${order.id}-${idx}`,
          orderId: order.id,
          code: order.code,
          clientName: order.client_name,
          deliveryDate: order.delivery_date,
          deliveryDeadline: order.delivery_deadline,
          priorityLevel: order.priorityLevel,
          priorityLabel: order.priorityLabel,
          priorityClass: order.priorityClass,
          stageTitle: stageDef.shortLabel,
          stagePillClass: stageDef.pillClass,
          artUrl: order.art_url,
          orderNotes: order.notes,
          productName: it.name || 'Item Gráfico',
          category: it.category || '',
          quantity: qty,
          width: w,
          height: h,
          lineM2,
          finishing: it.finishing || it.description || '',
        });
      });
    });
    return rows;
  }, [activeOrders]);

  // Estatísticas globais da TV
  const tvStats = useMemo(() => {
    let urgentCount = 0;
    let artCount = 0;
    let machineCount = 0;
    let finishCount = 0;
    let readyCount = 0;
    let totalM2 = 0;
    let machineM2 = 0;
    let totalProductLines = explodedProducts.length;
    let totalUnits = 0;

    activeOrders.forEach((o) => {
      totalM2 += o.orderM2;
      totalUnits += o.orderUnits;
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
      totalProductLines,
      totalUnits,
      urgentCount,
      artCount,
      machineCount,
      machineM2,
      finishCount,
      readyCount,
      totalM2,
    };
  }, [activeOrders, explodedProducts.length]);

  const stageColumnsData = useMemo(() => {
    return TV_STAGE_COLUMNS.map((col) => {
      const colOrders = activeOrders.filter((o) => o.production_status === col.id);
      const colM2 = colOrders.reduce((acc, o) => acc + o.orderM2, 0);
      return {
        ...col,
        orders: colOrders,
        colM2,
      };
    });
  }, [activeOrders]);

  const timeFormatted = now.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const dateFormatted = now.toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
  });
  const syncTimeStr = lastSyncAt
    ? lastSyncAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
    : '--:--:--';

  // Reseta referências de scroll ao trocar modo
  scrollContainersRef.current = [];

  return (
    <div className={`mptv-root ${tvLightMode ? 'is-light' : ''} ${largeScale ? 'is-scale-lg' : ''}`}>
      <div className="mptv-cmyk-topline" />

      {/* CABEÇALHO DO PAINEL TV */}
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

          <div className="mptv-brand-text">
            <div className="mptv-brand-title-row">
              <h1>PAINEL DE PRODUÇÃO &amp; IMPRESSÃO</h1>
              <span className="mptv-live-pill">
                <span className="mptv-live-dot" />
                AO VIVO
              </span>
            </div>
            <span className="mptv-brand-sub">
              Monitoramento em Tempo Real • Salão de Impressoras, Acabamento &amp; Expedição Mega Print
            </span>
          </div>
        </div>

        <div className="mptv-clock-block">
          <span className="mptv-clock-time">{timeFormatted}</span>
          <div className="mptv-clock-meta">
            <span className="mptv-clock-date">{dateFormatted}</span>
            <span className="mptv-clock-sync">
              {isSyncing ? 'Sincronizando fila...' : `Atualizado às ${syncTimeStr} (auto 12s)`}
            </span>
          </div>
        </div>

        <div className="mptv-controls">
          <div className="mptv-mode-group" role="group" aria-label="Modo de exibição na TV">
            <button
              type="button"
              className={`mptv-ctrl-btn ${tvViewMode === 'board' ? 'is-active' : ''}`}
              onClick={() => setTvViewMode('board')}
              title="Exibir Esteira em 4 Colunas"
            >
              <Kanban size={14} />
              <span>Esteira</span>
            </button>
            <button
              type="button"
              className={`mptv-ctrl-btn ${tvViewMode === 'products' ? 'is-active' : ''}`}
              onClick={() => setTvViewMode('products')}
              title="Exibir Lista Completa de Produtos na Fila"
            >
              <List size={14} />
              <span>Produtos</span>
            </button>
            <button
              type="button"
              className={`mptv-ctrl-btn ${tvViewMode === 'cycle' ? 'is-active' : ''}`}
              onClick={() => setTvViewMode('cycle')}
              title="Alternar automaticamente entre Esteira e Lista de Produtos a cada 22s"
            >
              <Layers size={14} />
              <span>Ciclo TV</span>
            </button>
          </div>

          <button
            type="button"
            className={`mptv-ctrl-btn ${autoScroll ? 'is-active' : ''}`}
            onClick={() => setAutoScroll((v) => !v)}
            title="Ativar/pausar rolagem automática das colunas na TV"
          >
            {autoScroll ? <Pause size={13} /> : <Play size={13} />}
            <span>Rolagem {autoScroll ? 'ON' : 'OFF'}</span>
          </button>

          <button
            type="button"
            className={`mptv-ctrl-btn ${largeScale ? 'is-active' : ''}`}
            onClick={() => setLargeScale((v) => !v)}
            title="Aumentar escala das letras para TVs distantes"
          >
            <ZoomIn size={14} />
            <span>TV+</span>
          </button>

          <button
            type="button"
            className="mptv-ctrl-btn"
            onClick={() => setTvLightMode((v) => !v)}
            title={tvLightMode ? 'Alternar para Modo Escuro TV' : 'Alternar para Modo Claro'}
          >
            {tvLightMode ? <Moon size={14} /> : <Sun size={14} />}
          </button>

          <button
            type="button"
            className="mptv-ctrl-btn"
            onClick={() => fetchProductionData(false)}
            title="Atualizar dados agora"
          >
            <RefreshCw size={14} className={isSyncing ? 'spin' : ''} />
          </button>

          <button
            type="button"
            className="mptv-ctrl-btn is-active"
            onClick={toggleFullscreen}
            title="Colocar em Tela Cheia na TV (F11)"
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span>{isFullscreen ? 'Sair Tela Cheia' : 'Tela Cheia'}</span>
          </button>
        </div>
      </header>

      {/* FAIXA DE INDICADORES OPERACIONAIS */}
      <section className="mptv-kpis-row">
        <div className="mptv-kpi-tile tone-cyan">
          <div className="mptv-kpi-info">
            <span className="mptv-kpi-label">Na Fila de Produção</span>
            <strong className="mptv-kpi-value">{tvStats.activeOrdersCount}</strong>
            <span className="mptv-kpi-sub">
              {tvStats.totalProductLines} produto(s) • {tvStats.totalUnits} un.
            </span>
          </div>
          <div className="mptv-kpi-icon">
            <Package size={20} />
          </div>
        </div>

        <div className={`mptv-kpi-tile tone-urgent ${tvStats.urgentCount > 0 ? 'has-alert' : ''}`}>
          <div className="mptv-kpi-info">
            <span className="mptv-kpi-label">Urgentes / Entrega Hoje</span>
            <strong className="mptv-kpi-value">{tvStats.urgentCount}</strong>
            <span className="mptv-kpi-sub">
              {tvStats.urgentCount > 0 ? 'Prioridade máxima na linha!' : 'Sem atrasos críticos'}
            </span>
          </div>
          <div className="mptv-kpi-icon">
            <Flame size={20} />
          </div>
        </div>

        <div className="mptv-kpi-tile tone-art">
          <div className="mptv-kpi-info">
            <span className="mptv-kpi-label">1. Aguardando Arte</span>
            <strong className="mptv-kpi-value">{tvStats.artCount}</strong>
            <span className="mptv-kpi-sub">Pré-impressão &amp; arquivo</span>
          </div>
          <div className="mptv-kpi-icon">
            <Sparkles size={20} />
          </div>
        </div>

        <div className="mptv-kpi-tile tone-machine">
          <div className="mptv-kpi-info">
            <span className="mptv-kpi-label">2. Na Máquina</span>
            <strong className="mptv-kpi-value">{tvStats.machineCount}</strong>
            <span className="mptv-kpi-sub">{tvStats.machineM2.toFixed(2)} m² em impressão</span>
          </div>
          <div className="mptv-kpi-icon">
            <Printer size={20} />
          </div>
        </div>

        <div className="mptv-kpi-tile tone-finish">
          <div className="mptv-kpi-info">
            <span className="mptv-kpi-label">3. Em Acabamento</span>
            <strong className="mptv-kpi-value">{tvStats.finishCount}</strong>
            <span className="mptv-kpi-sub">Corte, refile, solda &amp; ilhós</span>
          </div>
          <div className="mptv-kpi-icon">
            <Scissors size={20} />
          </div>
        </div>

        <div className="mptv-kpi-tile tone-ready">
          <div className="mptv-kpi-info">
            <span className="mptv-kpi-label">Metragem Total / Prontos</span>
            <strong className="mptv-kpi-value">{tvStats.totalM2.toFixed(1)} m²</strong>
            <span className="mptv-kpi-sub">{tvStats.readyCount} pronto(s) p/ retirada</span>
          </div>
          <div className="mptv-kpi-icon">
            <Ruler size={20} />
          </div>
        </div>
      </section>

      {/* CONTEÚDO CENTRAL: ESTEIRA 4 COLUNAS OU PAINEL DE PRODUTOS */}
      {isLoading ? (
        <div className="mptv-col-empty" style={{ flex: 1 }}>
          <RefreshCw size={34} className="spin" />
          <strong>Carregando fila de produção da Mega Print...</strong>
        </div>
      ) : cycleActiveView === 'products' ? (
        <div
          className="mptv-products-table-wrap"
          ref={(el) => {
            scrollContainersRef.current[0] = el;
          }}
          onMouseEnter={() => hoveredSetRef.current.add(0)}
          onMouseLeave={() => hoveredSetRef.current.delete(0)}
        >
          {explodedProducts.length === 0 ? (
            <div className="mptv-col-empty" style={{ minHeight: '320px' }}>
              <CheckCircle2 size={44} />
              <strong style={{ fontSize: '1.1rem' }}>Nenhum produto pendente na fila de produção</strong>
              <span>Assim que novos pedidos entrarem em produção, eles aparecerão automaticamente nesta tela.</span>
            </div>
          ) : (
            <table className="mptv-table">
              <thead>
                <tr>
                  <th>OS</th>
                  <th>Prioridade</th>
                  <th>Etapa Atual</th>
                  <th>Qtd</th>
                  <th>Produto / Material</th>
                  <th>Medidas &amp; Metragem</th>
                  <th>Acabamento / Observações</th>
                  <th>Cliente</th>
                  <th>Entrega</th>
                </tr>
              </thead>
              <tbody>
                {explodedProducts.map((row) => (
                  <tr
                    key={row.rowKey}
                    className={row.priorityLevel === 1 ? 'row-urgent' : ''}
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
                      <strong style={{ fontSize: '0.96rem' }}>{row.productName}</strong>
                      {row.category && (
                        <div style={{ fontSize: '0.73rem', opacity: 0.72 }}>{row.category}</div>
                      )}
                    </td>
                    <td>
                      {row.width > 0 && row.height > 0 ? (
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px' }}>
                          <span className="mptv-spec-pill">
                            {row.width}m × {row.height}m
                          </span>
                          {row.lineM2 > 0 && (
                            <span className="mptv-spec-pill is-m2">
                              {row.lineM2.toFixed(2)} m²
                            </span>
                          )}
                        </div>
                      ) : row.lineM2 > 0 ? (
                        <span className="mptv-spec-pill is-m2">{row.lineM2.toFixed(2)} m²</span>
                      ) : (
                        <span style={{ opacity: 0.6 }}>Unidade</span>
                      )}
                    </td>
                    <td>
                      {row.finishing ? (
                        <span className="mptv-spec-pill is-finish">{row.finishing}</span>
                      ) : null}
                      {row.orderNotes ? (
                        <div style={{ fontSize: '0.75rem', marginTop: row.finishing ? 4 : 0, color: '#fbbf24' }}>
                          Obs: {row.orderNotes}
                        </div>
                      ) : !row.finishing ? (
                        <span style={{ opacity: 0.45 }}>—</span>
                      ) : null}
                    </td>
                    <td>
                      <strong>{row.clientName}</strong>
                    </td>
                    <td>
                      <div style={{ fontWeight: 800 }}>
                        {formatDateBR(row.deliveryDate) || 'A combinar'}
                      </div>
                      {row.deliveryDeadline && (
                        <div style={{ fontSize: '0.72rem', opacity: 0.75 }}>{row.deliveryDeadline}</div>
                      )}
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
            return (
              <section key={col.id} className={`mptv-stage-col stage-${col.key}`}>
                <div className="mptv-col-head">
                  <div className="mptv-col-title-wrap">
                    <span className="mptv-col-icon">
                      <StageIcon size={17} />
                    </span>
                    <div className="mptv-col-titles">
                      <strong>{col.title}</strong>
                      <small>{col.subtitle}</small>
                    </div>
                  </div>

                  <div className="mptv-col-badges">
                    {col.colM2 > 0 && (
                      <span className="mptv-col-m2">{col.colM2.toFixed(1)} m²</span>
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
                      <StageIcon size={28} style={{ opacity: 0.35 }} />
                      <span>Nenhum pedido nesta etapa</span>
                    </div>
                  ) : (
                    col.orders.map((order) => {
                      const hasArtImage = isImageArtUrl(order.art_url);
                      const itemsList = Array.isArray(order.parsedItems) ? order.parsedItems : [];

                      return (
                        <article
                          key={order.id}
                          className={`mptv-order-card ${order.priorityClass}`}
                        >
                          <div className="mptv-card-top">
                            <span className="mptv-os-code">#{order.code}</span>
                            <span className={`mptv-prio-badge ${order.priorityClass}`}>
                              {order.priorityLabel}
                            </span>
                          </div>

                          <div className="mptv-client-row">
                            <div className="mptv-client-info">
                              <strong className="mptv-client-name">{order.client_name}</strong>
                              <div className="mptv-deadline-line">
                                <Calendar size={12} />
                                <span>
                                  Entrega:{' '}
                                  <strong>
                                    {formatDateBR(order.delivery_date) || 'A combinar'}
                                  </strong>
                                </span>
                                {order.delivery_deadline && (
                                  <span>• {order.delivery_deadline}</span>
                                )}
                              </div>
                            </div>

                            {hasArtImage && (
                              <div
                                className="mptv-art-thumb"
                                onClick={() => setLightboxUrl(order.art_url)}
                                title="Ampliar arte gráfica"
                              >
                                <img src={order.art_url} alt={`Arte OS #${order.code}`} />
                              </div>
                            )}
                          </div>

                          {/* TODOS OS PRODUTOS DESTA ORDEM DE PRODUÇÃO */}
                          {itemsList.length > 0 && (
                            <div className="mptv-products-list">
                              {itemsList.map((it, iIdx) => {
                                const qty = Number(it.quantity) || 1;
                                const w = Number(it.width) || 0;
                                const h = Number(it.height) || 0;
                                const unitM2 = Number(it.m2) || (w > 0 && h > 0 ? w * h : 0);
                                const totalItemM2 =
                                  it.calc_type === 'm2' || unitM2 > 0 ? unitM2 * qty : 0;
                                const finishText = it.finishing || it.description || '';

                                return (
                                  <div key={`${order.id}-it-${iIdx}`} className="mptv-prod-item">
                                    <div className="mptv-prod-main">
                                      <span className="mptv-prod-qty">{qty}x</span>
                                      <span className="mptv-prod-name">
                                        {it.name || 'Produto Gráfico'}
                                      </span>
                                    </div>

                                    {(w > 0 || totalItemM2 > 0 || finishText) && (
                                      <div className="mptv-prod-specs">
                                        {w > 0 && h > 0 && (
                                          <span className="mptv-spec-pill">
                                            📐 {w}m × {h}m
                                          </span>
                                        )}
                                        {totalItemM2 > 0 && (
                                          <span className="mptv-spec-pill is-m2">
                                            {totalItemM2.toFixed(2)} m²
                                          </span>
                                        )}
                                        {finishText && (
                                          <span className="mptv-spec-pill is-finish">
                                            ✂️ {finishText}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                          {order.notes && (
                            <div className="mptv-notes-box">
                              📌 Obs: {order.notes}
                            </div>
                          )}
                        </article>
                      );
                    })
                  )}
                </div>
              </section>
            );
          })}
        </main>
      )}

      {/* RODAPÉ INFORMATIVO DA TV */}
      <footer className="mptv-footer-bar">
        <div className="mptv-footer-highlights">
          <span className="mptv-footer-tag">
            🖨️ Mega Print Comunicação Visual &amp; Gráfica
          </span>
          <span>•</span>
          <span className="mptv-footer-tag">
            📦 {tvStats.activeOrdersCount} OS ativa(s) ({tvStats.totalProductLines} item(ns) / {tvStats.totalM2.toFixed(2)} m²)
          </span>
          {tvStats.urgentCount > 0 && (
            <>
              <span>•</span>
              <span className="mptv-footer-tag is-urgent">
                🚨 Atenção equipe: {tvStats.urgentCount} pedido(s) com entrega urgente / para hoje!
              </span>
            </>
          )}
        </div>

        <div>
          Modo: <strong>{tvViewMode === 'cycle' ? `Ciclo Automático (${cycleActiveView === 'board' ? 'Esteira' : 'Produtos'})` : tvViewMode === 'products' ? 'Lista de Produtos' : 'Esteira 4 Etapas'}</strong>
        </div>
      </footer>

      {lightboxUrl && (
        <div className="mptv-lightbox" onClick={() => setLightboxUrl(null)}>
          <img src={lightboxUrl} alt="Visualização da Arte" />
        </div>
      )}
    </div>
  );
}
