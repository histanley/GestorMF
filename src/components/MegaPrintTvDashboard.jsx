import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Printer,
  Sparkles,
  Scissors,
  PackageCheck,
  Flame,
  Calendar,
  Ruler,
  Package,
  RefreshCw,
  Maximize2,
  Minimize2,
  Volume2,
  VolumeX,
  Sun,
  Moon,
  Kanban,
  LayoutGrid,
  Columns,
  CheckCircle,
  AlertTriangle,
  RotateCw,
  ZoomIn,
  FileText,
  User,
} from 'lucide-react';
import { apiGetMegaPrintData } from '../utils/api';
import './MegaPrintTvDashboard.css';

function getLocalIsoDate(offsetDays = 0) {
  const d = new Date();
  if (offsetDays) d.setDate(d.getDate() + offsetDays);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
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
  if (/\.(jpeg|jpg|gif|png|webp|svg|bmp)($|\?)/i.test(url)) return true;
  if (!url.startsWith('http')) return true;
  return false;
}

function playNewOrderChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const notes = [587.33, 880]; // D5 -> A5
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.16);
      gain.gain.setValueAtTime(0.001, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.18, now + idx * 0.16 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.36);
    });
  } catch {
    // Ignora bloqueio de autoplay do navegador
  }
}

const STAGE_META = {
  'Aguardando Arte': {
    id: 'Aguardando Arte',
    shortLabel: '1. Aguardando Arte',
    badgeLabel: 'Aguardando Arte',
    colClass: 'stage-art',
    pillClass: 'st-art',
    icon: Sparkles,
  },
  'Em Produção': {
    id: 'Em Produção',
    shortLabel: '2. Na Máquina / Impressão',
    badgeLabel: 'Na Máquina',
    colClass: 'stage-prod',
    pillClass: 'st-prod',
    icon: Printer,
  },
  Acabamento: {
    id: 'Acabamento',
    shortLabel: '3. Acabamento',
    badgeLabel: 'Acabamento',
    colClass: 'stage-finish',
    pillClass: 'st-finish',
    icon: Scissors,
  },
  'Pronto para Retirada': {
    id: 'Pronto para Retirada',
    shortLabel: '4. Pronto p/ Retirada',
    badgeLabel: 'Pronto p/ Retirada',
    colClass: 'stage-ready',
    pillClass: 'st-ready',
    icon: PackageCheck,
  },
};

const GRID_PAGE_SIZE = 6;

export default function MegaPrintTvDashboard({ theme: appTheme = 'dark' }) {
  const [sales, setSales] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [syncError, setSyncError] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState(null);
  const [nowClock, setNowClock] = useState(() => new Date());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState(null);

  // Preferências persistidas na TV do salão
  const [tvMode, setTvMode] = useState(() => {
    try {
      return localStorage.getItem('mptv_view_mode') || 'columns4';
    } catch {
      return 'columns4';
    }
  });
  const [tvTheme, setTvTheme] = useState(() => {
    try {
      return localStorage.getItem('mptv_theme') || 'dark';
    } catch {
      return appTheme === 'light' ? 'light' : 'dark';
    }
  });
  const [largeScale, setLargeScale] = useState(() => {
    try {
      return localStorage.getItem('mptv_large_scale') === '1';
    } catch {
      return false;
    }
  });
  const [autoRotate, setAutoRotate] = useState(() => {
    try {
      const saved = localStorage.getItem('mptv_auto_rotate');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [soundEnabled, setSoundEnabled] = useState(() => {
    try {
      return localStorage.getItem('mptv_sound_enabled') === '1';
    } catch {
      return false;
    }
  });

  const [gridPage, setGridPage] = useState(0);
  const knownIdsRef = useRef(null);
  const colBodyRefs = useRef({});

  useEffect(() => {
    document.title = 'Painel TV — Fila de Produção Mega Print';
  }, []);

  useEffect(() => {
    try { localStorage.setItem('mptv_view_mode', tvMode); } catch {}
  }, [tvMode]);
  useEffect(() => {
    try { localStorage.setItem('mptv_theme', tvTheme); } catch {}
  }, [tvTheme]);
  useEffect(() => {
    try { localStorage.setItem('mptv_large_scale', largeScale ? '1' : '0'); } catch {}
  }, [largeScale]);
  useEffect(() => {
    try { localStorage.setItem('mptv_auto_rotate', autoRotate ? '1' : '0'); } catch {}
  }, [autoRotate]);
  useEffect(() => {
    try { localStorage.setItem('mptv_sound_enabled', soundEnabled ? '1' : '0'); } catch {}
  }, [soundEnabled]);

  // Relógio digital ao vivo (1s)
  useEffect(() => {
    const timer = setInterval(() => setNowClock(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  // Monitora Fullscreen do navegador
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  // Busca dados em tempo real da fila Mega Print a cada 15 segundos
  const fetchQueueData = useCallback(async (manual = false) => {
    if (manual) setIsLoading(true);
    try {
      const res = await apiGetMegaPrintData('megaprint');
      if (res && res.success) {
        const nextSales = Array.isArray(res.sales) ? res.sales : [];
        const activeIds = new Set(
          nextSales
            .filter((s) => (s.production_status || 'Aguardando Arte') !== 'Entregue')
            .map((s) => String(s.id))
        );

        if (knownIdsRef.current !== null && soundEnabled) {
          let hasBrandNew = false;
          activeIds.forEach((id) => {
            if (!knownIdsRef.current.has(id)) hasBrandNew = true;
          });
          if (hasBrandNew) playNewOrderChime();
        }
        knownIdsRef.current = activeIds;

        setSales(nextSales);
        setSyncError(false);
        setLastSyncAt(new Date());
      } else {
        setSyncError(true);
      }
    } catch {
      setSyncError(true);
    } finally {
      setIsLoading(false);
    }
  }, [soundEnabled]);

  useEffect(() => {
    fetchQueueData(true);
    const interval = setInterval(() => {
      fetchQueueData(false);
    }, 15000);
    return () => clearInterval(interval);
  }, [fetchQueueData]);

  // Processamento e priorização fiel à Fila de Produção
  const { activeOrders, deliveredCount, stats } = useMemo(() => {
    const todayStr = getLocalIsoDate(0);
    const tomorrowStr = getLocalIsoDate(1);
    const afterTomorrowStr = getLocalIsoDate(2);

    let activeInQueue = 0;
    let urgentCount = 0;
    let artCount = 0;
    let inProdCount = 0;
    let finishingCount = 0;
    let readyCount = 0;
    let delivered = 0;
    let totalM2 = 0;
    let machineM2 = 0;
    let totalPieces = 0;

    const mapped = (sales || []).map((sale) => {
      const pStatus = sale.production_status || 'Aguardando Arte';
      const isDelivered = pStatus === 'Entregue';
      const isReady = pStatus === 'Pronto para Retirada';
      const dDate = sale.delivery_date ? String(sale.delivery_date).split('T')[0] : '';
      const rawExplicitPrio = String(sale.production_priority || 'normal').toLowerCase();
      const explicitPrio = ['urgent', 'high', 'normal'].includes(rawExplicitPrio) ? rawExplicitPrio : 'normal';
      const isExpress =
        String(sale.delivery_deadline || '').toLowerCase().includes('express') ||
        String(sale.delivery_deadline || '').toLowerCase().includes('mesmo dia') ||
        String(sale.notes || '').toLowerCase().includes('urgente') ||
        String(sale.production_notes || '').toLowerCase().includes('urgente');

      let priorityLevel = 3;
      let priorityShort = 'Fila Normal';
      let priorityClass = 'prio-normal';

      if (isDelivered) {
        priorityLevel = 5;
        priorityShort = 'Entregue';
        priorityClass = 'prio-delivered';
      } else if (isReady) {
        priorityLevel = 4;
        priorityShort = 'Pronto';
        priorityClass = 'prio-ready';
      } else if (explicitPrio === 'urgent' || isExpress || (dDate && dDate <= todayStr)) {
        priorityLevel = 1;
        priorityShort =
          dDate && dDate < todayStr
            ? 'Atrasado!'
            : explicitPrio === 'urgent'
              ? '🚨 Urgente!'
              : 'Urgente / Hoje';
        priorityClass = 'prio-urgent';
      } else if (explicitPrio === 'high' || (dDate && (dDate === tomorrowStr || dDate <= afterTomorrowStr))) {
        priorityLevel = 2;
        priorityShort = 'Alta Prioridade';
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
      let orderPieces = 0;
      parsedItems.forEach((it) => {
        const qty = Number(it.quantity) || 1;
        orderPieces += qty;
        if (it.calc_type === 'm2' || (Number(it.width) > 0 && Number(it.height) > 0)) {
          const singleM2 = Number(it.m2) || Number(it.width) * Number(it.height) || 0;
          orderM2 += singleM2 * qty;
        }
      });

      if (isDelivered) {
        delivered++;
      } else {
        activeInQueue++;
        totalM2 += orderM2;
        totalPieces += orderPieces || 1;
        if (priorityLevel === 1) urgentCount++;
        if (pStatus === 'Aguardando Arte') artCount++;
        if (pStatus === 'Em Produção') {
          inProdCount++;
          machineM2 += orderM2;
        }
        if (pStatus === 'Acabamento') finishingCount++;
        if (pStatus === 'Pronto para Retirada') readyCount++;
      }

      return {
        ...sale,
        production_status: pStatus,
        parsedItems,
        orderM2,
        orderPieces: orderPieces || 1,
        priorityLevel,
        priorityShort,
        priorityClass,
      };
    });

    const active = mapped
      .filter((o) => o.production_status !== 'Entregue')
      .sort((a, b) => {
        if (a.priorityLevel !== b.priorityLevel) return a.priorityLevel - b.priorityLevel;
        const dA = a.delivery_date || '9999-99-99';
        const dB = b.delivery_date || '9999-99-99';
        if (dA !== dB) return dA.localeCompare(dB);
        return String(b.code || '').localeCompare(String(a.code || ''));
      });

    return {
      activeOrders: active,
      deliveredCount: delivered,
      stats: {
        activeInQueue,
        urgentCount,
        artCount,
        inProdCount,
        finishingCount,
        readyCount,
        totalM2,
        machineM2,
        totalPieces,
      },
    };
  }, [sales]);

  const totalGridPages = Math.max(1, Math.ceil(activeOrders.length / GRID_PAGE_SIZE));

  useEffect(() => {
    if (gridPage >= totalGridPages) {
      setGridPage(0);
    }
  }, [gridPage, totalGridPages]);

  // Auto-rotação de páginas na Grade de Produtos e auto-scroll suave nas colunas longas
  useEffect(() => {
    if (!autoRotate) return undefined;

    const timer = setInterval(() => {
      if (tvMode === 'products') {
        setGridPage((prev) => (prev + 1) % totalGridPages);
      } else {
        Object.values(colBodyRefs.current).forEach((el) => {
          if (!el) return;
          const maxScroll = el.scrollHeight - el.clientHeight;
          if (maxScroll <= 16) return;
          if (el.scrollTop + el.clientHeight >= el.scrollHeight - 18) {
            el.scrollTo({ top: 0, behavior: 'smooth' });
          } else {
            el.scrollBy({ top: Math.max(180, Math.floor(el.clientHeight * 0.65)), behavior: 'smooth' });
          }
        });
      }
    }, 12000);

    return () => clearInterval(timer);
  }, [autoRotate, tvMode, totalGridPages]);

  const stageColumns = useMemo(() => {
    const keys =
      tvMode === 'shop3'
        ? ['Aguardando Arte', 'Em Produção', 'Acabamento']
        : ['Aguardando Arte', 'Em Produção', 'Acabamento', 'Pronto para Retirada'];

    return keys.map((key) => ({
      ...STAGE_META[key],
      orders: activeOrders.filter((o) => (STAGE_META[o.production_status] ? o.production_status : 'Aguardando Arte') === key),
    }));
  }, [activeOrders, tvMode]);

  const pagedGridOrders = useMemo(() => {
    const start = gridPage * GRID_PAGE_SIZE;
    return activeOrders.slice(start, start + GRID_PAGE_SIZE);
  }, [activeOrders, gridPage]);

  const urgentOrNextOrders = useMemo(() => {
    const urg = activeOrders.filter((o) => o.priorityLevel <= 2);
    return (urg.length > 0 ? urg : activeOrders).slice(0, 8);
  }, [activeOrders]);

  const clockTimeStr = nowClock.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
  const clockDateStr = nowClock.toLocaleDateString('pt-BR', {
    weekday: 'short',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });

  const renderOrderCard = (order, showStageBadge = false) => {
    const stMeta = STAGE_META[order.production_status] || STAGE_META['Aguardando Arte'];
    const StIcon = stMeta.icon;
    const hasImageArt = isImageArtUrl(order.art_url);
    const combinedNotes = [order.production_notes, order.notes].filter(Boolean).join(' • ');

    return (
      <div key={order.id} className={`mptv-order-card ${order.priorityClass}`}>
        <div className="mptv-card-top">
          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            <span className="mptv-os-code">#{order.code}</span>
            {showStageBadge && (
              <span className={`mptv-stage-pill ${stMeta.pillClass}`}>
                <StIcon size={12} /> {stMeta.badgeLabel}
              </span>
            )}
          </div>

          <span className={`mptv-prio-pill ${order.priorityClass}`}>
            {order.priorityLevel === 1 && <Flame size={12} />}
            {order.priorityLevel === 2 && <AlertTriangle size={12} />}
            <span>{order.priorityShort}</span>
          </span>
        </div>

        <div className="mptv-client-block">
          <div className="mptv-client-info">
            <strong className="mptv-client-name">{order.client_name || 'Cliente Balcão'}</strong>
            <div className="mptv-meta-line">
              <span className="mptv-deadline-tag">
                <Calendar size={12} />
                Entrega: {formatDateBR(order.delivery_date) || order.delivery_deadline || 'A combinar'}
              </span>
              {order.delivery_deadline && order.delivery_date && (
                <span>({order.delivery_deadline})</span>
              )}
              {order.seller_name && (
                <span>
                  <User size={11} style={{ verticalAlign: '-1px' }} /> {order.seller_name}
                </span>
              )}
              <span className={`mptv-art-status-badge ${order.art_url ? 'has-art' : 'no-art'}`}>
                {order.art_url ? (
                  <>
                    <CheckCircle size={11} /> Arte OK
                  </>
                ) : (
                  <>
                    <AlertTriangle size={11} /> Sem Arte
                  </>
                )}
              </span>
            </div>
          </div>

          {hasImageArt && (
            <div
              className="mptv-art-thumb"
              onClick={() => setLightboxUrl(order.art_url)}
              title="Ampliar arte anexada"
            >
              <img src={order.art_url} alt={`Arte OS #${order.code}`} />
            </div>
          )}
        </div>

        {/* TODOS OS PRODUTOS, MEDIDAS E ACABAMENTOS DA ORDEM DE SERVIÇO */}
        <div className="mptv-products-list">
          {order.parsedItems && order.parsedItems.length > 0 ? (
            order.parsedItems.map((prod, idx) => {
              const qty = Number(prod.quantity) || 1;
              const hasDimensions =
                (prod.calc_type === 'm2' || (Number(prod.width) > 0 && Number(prod.height) > 0)) &&
                prod.width &&
                prod.height;
              const itemM2 = hasDimensions
                ? (Number(prod.m2) || Number(prod.width) * Number(prod.height) || 0) * qty
                : 0;

              return (
                <div key={idx} className="mptv-product-item">
                  <div className="mptv-prod-main">
                    <span className="mptv-prod-qty">{qty}x</span>
                    <span className="mptv-prod-name">{prod.name || 'Produto / Serviço Gráfico'}</span>
                  </div>

                  <div className="mptv-prod-specs">
                    {hasDimensions ? (
                      <span className="mptv-spec-dim">
                        <Ruler size={12} /> {prod.width}m × {prod.height}m • {itemM2.toFixed(2)} m²
                      </span>
                    ) : (
                      <span className="mptv-spec-dim">
                        <Package size={12} /> {qty} unid.
                      </span>
                    )}

                    {prod.finishing && (
                      <span className="mptv-spec-finish">
                        <Scissors size={11} /> {prod.finishing}
                      </span>
                    )}

                    {prod.category && <span className="mptv-spec-cat">{prod.category}</span>}
                  </div>
                </div>
              );
            })
          ) : (
            <div className="mptv-product-item">
              <div className="mptv-prod-main">
                <span className="mptv-prod-qty">1x</span>
                <span className="mptv-prod-name">Serviço Gráfico — ver instruções da OS</span>
              </div>
            </div>
          )}
        </div>

        {combinedNotes && (
          <div className="mptv-notes-box">
            <FileText size={12} style={{ verticalAlign: '-2px', marginRight: 4 }} />
            <strong>Obs:</strong> {combinedNotes}
          </div>
        )}
      </div>
    );
  };

  return (
    <div className={`mptv-root ${tvTheme === 'light' ? 'is-light' : ''} ${largeScale ? 'is-large-scale' : ''}`}>
      <div className="mptv-cmyk-topline" />

      {/* CABEÇALHO TV SALÃO DE PRODUÇÃO */}
      <header className="mptv-header">
        <div className="mptv-brand">
          <div className="mptv-logo-box">
            <img
              src={
                tvTheme === 'light'
                  ? '/assets/megaprint-logo-light.png?v=20261130_2'
                  : '/assets/megaprint-logo-dark.png?v=20261130_2'
              }
              alt="Mega Print"
            />
          </div>
          <div className="mptv-brand-text">
            <div className="mptv-title-row">
              <h1>Fila de Produção • Salão &amp; Impressoras</h1>
              <span className={`mptv-live-pill ${syncError ? 'is-error' : ''}`}>
                <span className="mptv-live-dot" />
                {syncError ? 'RECONECTANDO' : 'AO VIVO • 15s'}
              </span>
            </div>
            <span className="mptv-subtitle">
              Monitoramento operacional de produtos, medidas, metragens e acabamentos em tempo real
            </span>
          </div>
        </div>

        <div className="mptv-controls">
          <div className="mptv-mode-group" role="group" aria-label="Modo de exibição na TV">
            <button
              type="button"
              className={`mptv-mode-btn ${tvMode === 'columns4' ? 'active' : ''}`}
              onClick={() => setTvMode('columns4')}
              title="4 Colunas: Arte, Máquina, Acabamento e Pronto p/ Retirada"
            >
              <Kanban size={14} />
              <span>Esteira (4 Etapas)</span>
            </button>
            <button
              type="button"
              className={`mptv-mode-btn ${tvMode === 'shop3' ? 'active' : ''}`}
              onClick={() => setTvMode('shop3')}
              title="3 Colunas Focadas no Chão de Fábrica: Arte, Máquina e Acabamento"
            >
              <Columns size={14} />
              <span>Salão (3 Etapas)</span>
            </button>
            <button
              type="button"
              className={`mptv-mode-btn ${tvMode === 'products' ? 'active' : ''}`}
              onClick={() => setTvMode('products')}
              title="Grade Ampliada de Produtos com Rotação Automática de Páginas"
            >
              <LayoutGrid size={14} />
              <span>Grade TV</span>
            </button>
          </div>

          <button
            type="button"
            className={`mptv-ctrl-btn ${autoRotate ? 'is-on' : ''}`}
            onClick={() => setAutoRotate((v) => !v)}
            title="Rolagem / troca automática de páginas a cada 12 segundos"
          >
            <RotateCw size={14} />
            <span>Auto</span>
          </button>

          <button
            type="button"
            className={`mptv-ctrl-btn ${soundEnabled ? 'is-on' : ''}`}
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              if (next) playNewOrderChime();
            }}
            title="Aviso sonoro ao entrar novo pedido na fila"
          >
            {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
            <span>Som</span>
          </button>

          <button
            type="button"
            className={`mptv-ctrl-btn ${largeScale ? 'is-on' : ''}`}
            onClick={() => setLargeScale((v) => !v)}
            title="Aumentar escala das fontes para TVs distantes"
          >
            <ZoomIn size={14} />
            <span>A+</span>
          </button>

          <button
            type="button"
            className="mptv-ctrl-btn"
            onClick={() => setTvTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
            title="Alternar tema escuro / claro"
          >
            {tvTheme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
          </button>

          <button
            type="button"
            className="mptv-ctrl-btn"
            onClick={() => fetchQueueData(true)}
            title="Atualizar dados agora"
          >
            <RefreshCw size={14} className={isLoading ? 'spin' : ''} />
          </button>

          <button
            type="button"
            className={`mptv-ctrl-btn ${isFullscreen ? 'is-on' : ''}`}
            onClick={toggleFullscreen}
            title="Modo Tela Cheia para Televisão (F11)"
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span>Tela Cheia</span>
          </button>
        </div>

        <div className="mptv-clock-box">
          <span className="mptv-clock-time">{clockTimeStr}</span>
          <span className="mptv-clock-date">{clockDateStr}</span>
        </div>
      </header>

      {/* FAIXA DE INDICADORES DO CHÃO DE FÁBRICA */}
      <section className="mptv-kpi-strip" aria-label="Resumo da produção">
        <div className="mptv-kpi-tile kpi-total">
          <div className="mptv-kpi-info">
            <span className="mptv-kpi-label">Ordens na Fila</span>
            <span className="mptv-kpi-sub">{stats.totalPieces} peça(s) em linha</span>
          </div>
          <span className="mptv-kpi-val">{stats.activeInQueue}</span>
        </div>

        <div className={`mptv-kpi-tile kpi-urgent ${stats.urgentCount > 0 ? 'has-urgent' : ''}`}>
          <div className="mptv-kpi-info">
            <span className="mptv-kpi-label">🚨 Urgentes / Hoje</span>
            <span className="mptv-kpi-sub">Prioridade máxima</span>
          </div>
          <span className="mptv-kpi-val">{stats.urgentCount}</span>
        </div>

        <div className="mptv-kpi-tile kpi-art">
          <div className="mptv-kpi-info">
            <span className="mptv-kpi-label">🎨 Aguard. Arte</span>
            <span className="mptv-kpi-sub">Pré-impressão</span>
          </div>
          <span className="mptv-kpi-val">{stats.artCount}</span>
        </div>

        <div className="mptv-kpi-tile kpi-machine">
          <div className="mptv-kpi-info">
            <span className="mptv-kpi-label">🖨️ Na Máquina</span>
            <span className="mptv-kpi-sub">{stats.machineM2.toFixed(2)} m² imprimindo</span>
          </div>
          <span className="mptv-kpi-val">{stats.inProdCount}</span>
        </div>

        <div className="mptv-kpi-tile kpi-finish">
          <div className="mptv-kpi-info">
            <span className="mptv-kpi-label">✂️ Acabamento</span>
            <span className="mptv-kpi-sub">Refile, ilhós &amp; solda</span>
          </div>
          <span className="mptv-kpi-val">{stats.finishingCount}</span>
        </div>

        <div className="mptv-kpi-tile kpi-m2">
          <div className="mptv-kpi-info">
            <span className="mptv-kpi-label">📐 Total em Linha</span>
            <span className="mptv-kpi-sub">📦 {stats.readyCount} pronto(s) p/ retirada</span>
          </div>
          <span className="mptv-kpi-val">{stats.totalM2.toFixed(2)} m²</span>
        </div>
      </section>

      {/* PALCO PRINCIPAL */}
      <main className="mptv-stage">
        {isLoading && activeOrders.length === 0 ? (
          <div className="mptv-empty-hall">
            <RefreshCw size={42} className="spin" style={{ color: '#38bdf8' }} />
            <h2>Sincronizando Fila de Produção Mega Print...</h2>
            <p>Buscando ordens de serviço, produtos, metragens e acabamentos ativos.</p>
          </div>
        ) : activeOrders.length === 0 ? (
          <div className="mptv-empty-hall">
            <PackageCheck size={54} style={{ color: '#10b981' }} />
            <h2>Fila de Produção Limpa no Momento!</h2>
            <p>
              Nenhuma ordem de serviço pendente na esteira. Assim que um novo pedido for aprovado, ele aparecerá automaticamente nesta tela.
            </p>
          </div>
        ) : tvMode === 'products' ? (
          <div className="mptv-products-grid-wrap">
            {totalGridPages > 1 && (
              <div className="mptv-grid-pagination-bar">
                <span>
                  Exibindo página <strong>{gridPage + 1}</strong> de <strong>{totalGridPages}</strong> ({activeOrders.length} ordens ativas)
                </span>
                <div className="mptv-page-dots">
                  {Array.from({ length: totalGridPages }).map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      className={`mptv-page-dot ${gridPage === idx ? 'active' : ''}`}
                      onClick={() => setGridPage(idx)}
                    >
                      Pág. {idx + 1}
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="mptv-products-grid">
              {pagedGridOrders.map((order) => renderOrderCard(order, true))}
            </div>
          </div>
        ) : (
          <div className={`mptv-columns-board ${tvMode === 'shop3' ? 'cols-3' : ''}`}>
            {stageColumns.map((col) => {
              const ColIcon = col.icon;
              return (
                <section key={col.id} className={`mptv-col ${col.colClass}`}>
                  <div className="mptv-col-head">
                    <div className="mptv-col-title">
                      <ColIcon size={17} />
                      <span>{col.shortLabel}</span>
                    </div>
                    <span className="mptv-col-count">{col.orders.length}</span>
                  </div>

                  <div
                    className="mptv-col-body"
                    ref={(el) => {
                      colBodyRefs.current[col.id] = el;
                    }}
                  >
                    {col.orders.length === 0 ? (
                      <div className="mptv-col-empty">Nenhum produto nesta etapa</div>
                    ) : (
                      col.orders.map((order) => renderOrderCard(order, false))
                    )}
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </main>

      {/* RODAPÉ COM FILA DE PRIORIDADES E STATUS DE SINCRONIZAÇÃO */}
      <footer className="mptv-footer">
        <div className="mptv-ticker-area">
          <span className="mptv-ticker-label">
            <Flame size={12} /> Na Vez / Próximas Entregas
          </span>
          <div className="mptv-ticker-items">
            {urgentOrNextOrders.length === 0 ? (
              <span className="mptv-ticker-chip">Sem entregas pendentes na fila ativa</span>
            ) : (
              urgentOrNextOrders.map((o) => {
                const firstProd = o.parsedItems?.[0];
                return (
                  <span key={`tick-${o.id}`} className="mptv-ticker-chip">
                    <strong>#{o.code}</strong> {o.client_name}
                    {firstProd ? ` • ${firstProd.quantity || 1}x ${firstProd.name}` : ''}
                    {o.delivery_date ? ` (${formatDateBR(o.delivery_date)})` : ''}
                  </span>
                );
              })
            )}
          </div>
        </div>

        <div className="mptv-footer-meta">
          <span>✅ Concluídos/Entregues: <strong>{deliveredCount}</strong></span>
          {lastSyncAt && (
            <span>
              🟢 Atualizado às{' '}
              {lastSyncAt.toLocaleTimeString('pt-BR', {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })}
            </span>
          )}
        </div>
      </footer>

      {lightboxUrl && (
        <div className="mptv-lightbox" onClick={() => setLightboxUrl(null)}>
          <img src={lightboxUrl} alt="Arte ampliada" />
        </div>
      )}
    </div>
  );
}
