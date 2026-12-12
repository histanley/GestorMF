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
  ChevronDown,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  Clock,
  Zap,
  Layers,
  Eye,
} from 'lucide-react';
import { apiGetMegaPrintData } from '../utils/api';
import MegaPrintServiceOrderModal from './MegaPrintServiceOrderModal';
import MegaPrintProposalModal from './MegaPrintProposalModal';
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

function computeDaysDiffFromToday(isoDateStr, todayIsoStr) {
  if (!isoDateStr || !todayIsoStr) return null;
  const cleanTarget = String(isoDateStr).split('T')[0];
  const [ty, tm, td] = cleanTarget.split('-').map(Number);
  const [cy, cm, cd] = todayIsoStr.split('-').map(Number);
  if (!ty || !tm || !td || !cy || !cm || !cd) return null;
  const targetUtc = Date.UTC(ty, tm - 1, td);
  const todayUtc = Date.UTC(cy, cm - 1, cd);
  return Math.round((targetUtc - todayUtc) / 86400000);
}

/**
 * Remove textos automáticos internos ("Gerado a partir do Orçamento #MP-...")
 * para exibir na TV somente instruções técnicas reais de produção.
 */
function extractCleanProductionNotes(order) {
  const cleanPart = (raw) => {
    if (!raw) return '';
    return String(raw)
      .replace(/Gerado\s+a\s+partir\s+do\s+Or[çc]amento\s*#[A-Za-z0-9_-]+\.?\s*/gi, '')
      .replace(/^[•\-–—\s.]+|[•\-–—\s]+$/g, '')
      .trim();
  };

  const pNote = cleanPart(order?.production_notes);
  const gNote = cleanPart(order?.notes);

  if (pNote && gNote) {
    if (pNote.toLowerCase() === gNote.toLowerCase()) return pNote;
    if (pNote.toLowerCase().includes(gNote.toLowerCase())) return pNote;
    if (gNote.toLowerCase().includes(pNote.toLowerCase())) return gNote;
    return `${pNote} • ${gNote}`;
  }
  return pNote || gNote || '';
}

function isImageArtUrl(url) {
  if (!url || typeof url !== 'string') return false;
  if (url.startsWith('data:image/')) return true;
  if (/\.(jpeg|jpg|gif|png|webp|svg|bmp)($|\?)/i.test(url)) return true;
  if (!url.startsWith('http')) return true;
  return false;
}

// Desempate FIFO real: OS mais antiga na fila sempre primeiro (created_at -> production_start_date -> sale_date -> #OS crescente)
function compareOldestOrderFirst(a, b) {
  const createdA = String(a.created_at || '').trim();
  const createdB = String(b.created_at || '').trim();
  if (createdA && createdB && createdA !== createdB) {
    return createdA.localeCompare(createdB);
  }

  const startA = String(a.production_start_date || a.sale_date || '').split('T')[0];
  const startB = String(b.production_start_date || b.sale_date || '').split('T')[0];
  if (startA && startB && startA !== startB) {
    return startA.localeCompare(startB);
  }

  const codeA = String(a.code || '');
  const codeB = String(b.code || '');
  if (codeA !== codeB) {
    return codeA.localeCompare(codeB, undefined, { numeric: true, sensitivity: 'base' });
  }

  return String(a.id || '').localeCompare(String(b.id || ''), undefined, { numeric: true, sensitivity: 'base' });
}

let sharedPrintAudioCtx = null;

function getPrintAudioContext() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedPrintAudioCtx || sharedPrintAudioCtx.state === 'closed') {
    sharedPrintAudioCtx = new AudioCtx();
  }
  if (sharedPrintAudioCtx.state === 'suspended') {
    sharedPrintAudioCtx.resume().catch(() => {});
  }
  return sharedPrintAudioCtx;
}

function playNewOrderChime(kind = 'new') {
  try {
    const ctx = getPrintAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = kind === 'new' ? [587.33, 739.99, 880] : [659.25, 880];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.2, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.36);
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

export default function MegaPrintTvDashboard({ theme: appTheme = 'dark', currentUser = null }) {
  const [sales, setSales] = useState([]);
  const [quotes, setQuotes] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [syncError, setSyncError] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState(null);
  const [nowClock, setNowClock] = useState(() => new Date());
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState(null);
  const [selectedServiceOrder, setSelectedServiceOrder] = useState(null);
  const [returnToServiceOrder, setReturnToServiceOrder] = useState(null);
  const [previewQuote, setPreviewQuote] = useState(null);

  // Estado de recolher/expandir detalhes por card + modo compacto recolhido por padrão
  const [collapsedMap, setCollapsedMap] = useState({});
  const [allCollapsed, setAllCollapsed] = useState(true);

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
      const saved = localStorage.getItem('mptv_sound_enabled');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [noveltyNotice, setNoveltyNotice] = useState(null);
  const noveltyTimerRef = useRef(null);

  const [gridPage, setGridPage] = useState(0);
  const knownSnapshotRef = useRef(null);
  const colBodyRefs = useRef({});

  useEffect(() => {
    const unlock = () => {
      if (soundEnabled) getPrintAudioContext();
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [soundEnabled]);

  useEffect(() => () => {
    if (noveltyTimerRef.current) clearTimeout(noveltyTimerRef.current);
  }, []);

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

  // Alterna recolhimento individual de um card
  const toggleCardCollapse = (orderId) => {
    setCollapsedMap((prev) => {
      const current = prev[orderId] !== undefined ? prev[orderId] : allCollapsed;
      return {
        ...prev,
        [orderId]: !current,
      };
    });
  };

  // Alterna recolhimento global de todos os cards
  const handleToggleAllCollapsed = () => {
    const next = !allCollapsed;
    setAllCollapsed(next);
    setCollapsedMap({});
  };

  // Busca dados em tempo real da fila Mega Print a cada 15 segundos
  const fetchQueueData = useCallback(async (manual = false) => {
    if (manual) setIsLoading(true);
    try {
      const res = await apiGetMegaPrintData('megaprint');
      if (res && res.success) {
        const nextSales = Array.isArray(res.sales) ? res.sales : [];
        const nextQuotes = Array.isArray(res.quotes) ? res.quotes : [];
        const nextSnapshot = new Map();
        nextSales.forEach((s) => {
          const id = String(s.id);
          nextSnapshot.set(id, {
            code: s.code || id,
            client: s.client_name || 'Cliente',
            status: s.production_status || 'Aguardando Arte',
            priority: String(s.production_priority || 'normal').toLowerCase(),
            hasArt: Boolean(s.art_url || s.server_link),
            delivery: s.delivery_date || '',
          });
        });

        if (knownSnapshotRef.current !== null) {
          let detectedKind = null;
          let detectedMsg = null;

          nextSnapshot.forEach((curr, id) => {
            const prev = knownSnapshotRef.current.get(id);
            if (!prev) {
              if (curr.status !== 'Entregue') {
                detectedKind = 'new';
                detectedMsg = `Nova OS #${curr.code} na fila • ${curr.client}`;
              }
            } else if (prev.status !== curr.status) {
              if (!detectedKind) detectedKind = 'update';
              detectedMsg = detectedMsg || `OS #${curr.code} (${curr.client}) → ${curr.status}`;
            } else if (prev.priority !== curr.priority && curr.priority === 'urgent') {
              if (!detectedKind) detectedKind = 'new';
              detectedMsg = detectedMsg || `OS #${curr.code} marcada como URGENTE!`;
            } else if (!prev.hasArt && curr.hasArt) {
              if (!detectedKind) detectedKind = 'update';
              detectedMsg = detectedMsg || `Arte vinculada na OS #${curr.code} (${curr.client})`;
            }
          });

          if (detectedKind) {
            if (soundEnabled) playNewOrderChime(detectedKind);
            if (detectedMsg) {
              setNoveltyNotice(detectedMsg);
              if (noveltyTimerRef.current) clearTimeout(noveltyTimerRef.current);
              noveltyTimerRef.current = setTimeout(() => setNoveltyNotice(null), 6500);
            }
          }
        }
        knownSnapshotRef.current = nextSnapshot;

        setSales(nextSales);
        setQuotes(nextQuotes);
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
      const explicitPrioWeight = explicitPrio === 'urgent' ? 0 : explicitPrio === 'high' ? 1 : 2;
      const isExpress =
        String(sale.delivery_deadline || '').toLowerCase().includes('express') ||
        String(sale.delivery_deadline || '').toLowerCase().includes('mesmo dia') ||
        String(sale.notes || '').toLowerCase().includes('urgente') ||
        String(sale.production_notes || '').toLowerCase().includes('urgente');

      const daysDiff = computeDaysDiffFromToday(dDate, todayStr);

      // Prioridade intrínseca real da OS (preservada inclusive na coluna 4. Pronto p/ Retirada!)
      // 0: Atrasada, 1: Urgente / Express / Entrega Hoje, 2: Alta Prioridade (1-2 dias), 3: Normal
      let intrinsicPriorityRank = 3;
      if (!isDelivered && !isReady && dDate && dDate < todayStr) {
        intrinsicPriorityRank = 0;
      } else if (explicitPrio === 'urgent' || isExpress || (!isDelivered && !isReady && dDate && dDate === todayStr)) {
        intrinsicPriorityRank = 1;
      } else if (explicitPrio === 'high' || (!isDelivered && !isReady && dDate && (dDate === tomorrowStr || dDate <= afterTomorrowStr))) {
        intrinsicPriorityRank = 2;
      }

      const stageGroupRank = isDelivered ? 2 : isReady ? 1 : 0;

      let priorityLevel = 3;
      let priorityShort = 'Normal';
      let priorityClass = 'prio-normal';

      if (isDelivered) {
        priorityLevel = 5;
        priorityShort = 'Entregue';
        priorityClass = 'prio-delivered';
      } else if (isReady) {
        priorityLevel = 4;
        priorityShort =
          explicitPrio === 'urgent'
            ? 'Urgente • Pronto'
            : explicitPrio === 'high'
              ? 'Alta • Pronto'
              : 'Pronto p/ Retirada';
        priorityClass = explicitPrio === 'urgent' ? 'prio-urgent' : explicitPrio === 'high' ? 'prio-high' : 'prio-ready';
      } else if (intrinsicPriorityRank <= 1) {
        priorityLevel = 1;
        priorityShort =
          dDate && dDate < todayStr
            ? 'Atrasado!'
            : explicitPrio === 'urgent'
              ? 'Urgente'
              : 'Urgente • Hoje';
        priorityClass = 'prio-urgent';
      } else if (intrinsicPriorityRank === 2) {
        priorityLevel = 2;
        priorityShort = 'Alta Prioridade';
        priorityClass = 'prio-high';
      }

      // Texto amigável de contagem regressiva do prazo
      let slaCountdownText = '';
      let slaToneClass = 'sla-normal';
      if (isReady) {
        slaCountdownText = 'Aguardando Retirada';
        slaToneClass = 'sla-ready';
      } else if (daysDiff !== null) {
        if (daysDiff < 0) {
          const absDays = Math.abs(daysDiff);
          slaCountdownText = absDays === 1 ? 'Atrasado há 1 dia' : `Atrasado há ${absDays} dias`;
          slaToneClass = 'sla-overdue';
        } else if (daysDiff === 0) {
          slaCountdownText = 'Entrega Hoje!';
          slaToneClass = 'sla-today';
        } else if (daysDiff === 1) {
          slaCountdownText = 'Entrega Amanhã';
          slaToneClass = 'sla-soon';
        } else if (daysDiff <= 2) {
          slaCountdownText = `Faltam ${daysDiff} dias`;
          slaToneClass = 'sla-soon';
        } else {
          slaCountdownText = `Em ${daysDiff} dias`;
          slaToneClass = 'sla-normal';
        }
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
        explicitPrio,
        explicitPrioWeight,
        intrinsicPriorityRank,
        stageGroupRank,
        slaCountdownText,
        slaToneClass,
        cleanNotes: extractCleanProductionNotes(sale),
      };
    });

    const active = mapped
      .filter((o) => o.production_status !== 'Entregue')
      .sort((a, b) => {
        if (a.stageGroupRank !== b.stageGroupRank) return a.stageGroupRank - b.stageGroupRank;
        if (a.intrinsicPriorityRank !== b.intrinsicPriorityRank) {
          return a.intrinsicPriorityRank - b.intrinsicPriorityRank;
        }
        if (a.explicitPrioWeight !== b.explicitPrioWeight) {
          return a.explicitPrioWeight - b.explicitPrioWeight;
        }
        const dA = a.delivery_date ? String(a.delivery_date).split('T')[0] : '9999-99-99';
        const dB = b.delivery_date ? String(b.delivery_date).split('T')[0] : '9999-99-99';
        if (dA !== dB) return dA.localeCompare(dB);
        return compareOldestOrderFirst(a, b);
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

  const renderPriorityIcon = (order) => {
    if (order.priorityLevel === 1) return <Zap size={13} strokeWidth={2.5} />;
    if (order.priorityLevel === 2) return <Flame size={13} strokeWidth={2.4} />;
    if (order.priorityLevel === 4) return <PackageCheck size={13} strokeWidth={2.4} />;
    return <Clock size={12} strokeWidth={2.3} />;
  };

  const renderOrderCard = (order, showStageBadge = false) => {
    const stMeta = STAGE_META[order.production_status] || STAGE_META['Aguardando Arte'];
    const StIcon = stMeta.icon;
    const hasImageArt = isImageArtUrl(order.art_url);
    const isCollapsed = collapsedMap[order.id] !== undefined ? collapsedMap[order.id] : allCollapsed;
    const itemCount = order.parsedItems?.length || 1;
    const firstItemName = order.parsedItems?.[0]?.name || 'Serviço Gráfico';

    return (
      <article
        key={order.id}
        className={`mptv-order-card ${order.priorityClass} ${isCollapsed ? 'is-collapsed' : 'is-expanded'}`}
      >
        {/* TOPO DO CARD: STATUS DE PRIORIDADE EM DESTAQUE + CÓDIGO O.S. + BOTÃO EXPANDIR/RECOLHER */}
        <div className="mptv-card-top">
          <div className="mptv-card-top-left">
            <span className={`mptv-prio-pill ${order.priorityClass}`}>
              <span className="mptv-prio-beacon" />
              {renderPriorityIcon(order)}
              <span>{order.priorityShort}</span>
            </span>

            {showStageBadge && (
              <span className={`mptv-stage-pill ${stMeta.pillClass}`}>
                <StIcon size={12} /> {stMeta.badgeLabel}
              </span>
            )}
          </div>

          <div className="mptv-card-top-right">
            <button
              type="button"
              className="mptv-os-code mptv-os-code-btn"
              onClick={(e) => {
                e.stopPropagation();
                setSelectedServiceOrder(order);
              }}
              title={`Clique para abrir os detalhes completos da Ordem de Serviço #${order.code}`}
            >
              <Eye size={12} className="mptv-os-code-eye" />
              <span>#{order.code}</span>
            </button>
            <button
              type="button"
              className="mptv-expand-btn"
              onClick={() => toggleCardCollapse(order.id)}
              title={isCollapsed ? 'Expandir produtos, medidas e detalhes' : 'Recolher detalhes deste card'}
              aria-expanded={!isCollapsed}
            >
              {isCollapsed ? <ChevronDown size={15} strokeWidth={2.5} /> : <ChevronUp size={15} strokeWidth={2.5} />}
            </button>
          </div>
        </div>

        {/* BLOCO HERO: NOME DO CLIENTE + FAIXA DE PRAZO EM ALTO DESTAQUE */}
        <div className="mptv-client-hero">
          <div className="mptv-client-main">
            <strong className="mptv-client-name">{order.client_name || 'Cliente Balcão'}</strong>

            {/* CÁPSULA DE PRAZO & CONTAGEM REGRESSIVA */}
            <div className="mptv-deadline-bar">
              <div className={`mptv-deadline-capsule ${order.slaToneClass}`}>
                <Calendar size={13} />
                <span className="mptv-deadline-label">Entrega:</span>
                <strong className="mptv-deadline-date">
                  {formatDateBR(order.delivery_date) || order.delivery_deadline || 'A combinar'}
                </strong>
              </div>

              {order.slaCountdownText && (
                <span className={`mptv-sla-badge ${order.slaToneClass}`}>
                  {order.slaCountdownText}
                </span>
              )}

              {order.delivery_deadline && order.delivery_date && (
                <span className="mptv-contract-deadline-chip">
                  {order.delivery_deadline}
                </span>
              )}
            </div>
          </div>

          {hasImageArt && !isCollapsed && (
            <div
              className="mptv-art-thumb"
              onClick={() => setLightboxUrl(order.art_url)}
              title="Ampliar arte anexada"
            >
              <img src={order.art_url} alt={`Arte OS #${order.code}`} />
            </div>
          )}
        </div>

        {/* MODO RECOLHIDO: RESUMO COMPACTO ELEGANTE EM UMA LINHA */}
        {isCollapsed ? (
          <div
            className="mptv-collapsed-summary"
            onClick={() => toggleCardCollapse(order.id)}
            title="Clique para expandir todos os itens e medidas"
          >
            <div className="mptv-collapsed-items-preview">
              <Layers size={13} className="mptv-summary-icon" />
              <span className="mptv-collapsed-lead">
                {itemCount === 1
                  ? `${order.orderPieces}x ${firstItemName}`
                  : `${itemCount} itens (${order.orderPieces} unid.) • ${firstItemName}...`}
              </span>
            </div>
            <div className="mptv-collapsed-metrics">
              {order.orderM2 > 0 && (
                <span className="mptv-collapsed-m2">{order.orderM2.toFixed(2)} m²</span>
              )}
              <span className={`mptv-art-dot-pill ${order.art_url || order.server_link ? 'has-art' : 'no-art'}`}>
                {order.art_url ? 'Arte OK' : order.server_link ? 'Servidor OK' : 'Sem Arte'}
              </span>
            </div>
          </div>
        ) : (
          /* MODO EXPANDIDO: PRODUTOS, MEDIDAS, ACABAMENTOS E INSTRUÇÕES TÉCNICAS REAIS */
          <div className="mptv-card-details">
            <div className="mptv-submeta-strip">
              <span className={`mptv-art-status-badge ${order.art_url || order.server_link ? 'has-art' : 'no-art'}`}>
                {order.art_url ? (
                  <>
                    <CheckCircle size={11} /> Arte Anexada
                  </>
                ) : order.server_link ? (
                  <>
                    <CheckCircle size={11} /> No Servidor MegaPrint
                  </>
                ) : (
                  <>
                    <AlertTriangle size={11} /> Aguardando Arte
                  </>
                )}
              </span>

              {order.seller_name && (
                <span className="mptv-seller-tag">
                  <User size={11} /> {order.seller_name}
                </span>
              )}

              {order.orderM2 > 0 && (
                <span className="mptv-total-m2-tag">
                  <Ruler size={11} /> Total: {order.orderM2.toFixed(2)} m²
                </span>
              )}
            </div>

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
                            <Ruler size={12} /> {prod.width}m × {prod.height}m • <strong>{itemM2.toFixed(2)} m²</strong>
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

            {order.cleanNotes && (
              <div className="mptv-notes-box">
                <FileText size={13} className="mptv-notes-icon" />
                <div className="mptv-notes-content">
                  <strong>Instrução:</strong> {order.cleanNotes}
                </div>
              </div>
            )}
          </div>
        )}
      </article>
    );
  };

  return (
    <div className={`mptv-root ${tvTheme === 'light' ? 'is-light' : ''} ${largeScale ? 'is-large-scale' : ''}`}>
      {/* ONDA DE LUZ CMYK SUPERIOR EM FLUXO CONTÍNUO */}
      <div className="mptv-cmyk-wave-topline" />

      {/* CABEÇALHO TV SALÃO DE PRODUÇÃO COM ONDA CMYK INTEGRADA */}
      <header className="mptv-header">
        <div className="mptv-brand">
          <div className="mptv-logo-showcase">
            <div className="mptv-logo-inner">
              <img
                src={
                  tvTheme === 'light'
                    ? '/assets/megaprint-logo-light.png?v=20261130_2'
                    : '/assets/megaprint-logo-dark.png?v=20261130_2'
                }
                alt="Mega Print"
              />
            </div>
          </div>

          <div className="mptv-brand-text">
            <div className="mptv-title-row">
              <h1>Fila de Produção • Salão &amp; Impressoras</h1>
              <span className={`mptv-live-pill ${syncError ? 'is-error' : ''}`}>
                <span className="mptv-live-dot" />
                {syncError ? 'RECONECTANDO' : 'AO VIVO • 15s'}
              </span>
            </div>
            <div className="mptv-subtitle-row">
              <div className="mptv-cmyk-mini-dots" aria-hidden="true">
                <span className="dot-c" />
                <span className="dot-m" />
                <span className="dot-y" />
                <span className="dot-k" />
              </div>
              <span className="mptv-subtitle">
                Monitoramento operacional de clientes, prazos, prioridades e medidas em tempo real
              </span>
            </div>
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
            className={`mptv-ctrl-btn ${allCollapsed ? 'is-on' : ''}`}
            onClick={handleToggleAllCollapsed}
            title={allCollapsed ? 'Expandir detalhes de todos os cards' : 'Recolher detalhes de todos os cards (Visão Compacta)'}
          >
            {allCollapsed ? <ChevronsUpDown size={14} /> : <ChevronsDownUp size={14} />}
            <span>{allCollapsed ? 'Expandir Tudo' : 'Recolher'}</span>
          </button>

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
              if (next) playNewOrderChime('new');
            }}
            title={
              soundEnabled
                ? 'Aviso sonoro ATIVO: toca som quando entra nova OS ou há atualização de etapa/urgência/arte'
                : 'Aviso sonoro DESATIVADO: clique para ativar som de novidades'
            }
          >
            {soundEnabled ? <Volume2 size={14} /> : <VolumeX size={14} />}
            <span>{soundEnabled ? 'Som Ativo' : 'Sem Som'}</span>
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

      {/* AVISO VISUAL + SONORO DE NOVIDADE EM TEMPO REAL */}
      {noveltyNotice && (
        <div className="mptv-novelty-toast" role="status" aria-live="polite">
          <Volume2 size={16} />
          <span>{noveltyNotice}</span>
        </div>
      )}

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
                      <span className="mptv-col-icon-box">
                        <ColIcon size={16} />
                      </span>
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
                      <div className="mptv-col-empty">
                        <span className="mptv-col-empty-dot" />
                        <span>Nenhum produto nesta etapa</span>
                      </div>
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

      {/* RODAPÉ COM ONDA CMYK E FILA DE PRIORIDADES */}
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
                  <button
                    key={`tick-${o.id}`}
                    type="button"
                    className={`mptv-ticker-chip mptv-ticker-chip-btn ${o.priorityLevel === 1 ? 'is-urgent' : ''}`}
                    onClick={() => setSelectedServiceOrder(o)}
                    title={`Abrir Ordem de Serviço #${o.code}`}
                  >
                    <strong>#{o.code}</strong>
                    <span className="mptv-ticker-client">{o.client_name}</span>
                    {firstProd ? ` • ${firstProd.quantity || 1}x ${firstProd.name}` : ''}
                    {o.delivery_date ? (
                      <span className="mptv-ticker-date">{formatDateBR(o.delivery_date)}</span>
                    ) : null}
                  </button>
                );
              })
            )}
          </div>
        </div>

        <div className="mptv-footer-meta">
          <span>✅ Entregues: <strong>{deliveredCount}</strong></span>
          {lastSyncAt && (
            <span>
              🟢{' '}
              {lastSyncAt.toLocaleTimeString('pt-BR', {
                hour: '2-digit',
                minute: '2-digit',
                second: '2-digit',
              })}
            </span>
          )}
        </div>
      </footer>

      {selectedServiceOrder && (
        <MegaPrintServiceOrderModal
          company="megaprint"
          sale={selectedServiceOrder}
          linkedQuote={
            quotes.find(
              (x) =>
                (selectedServiceOrder.quote_id &&
                  (x.id === selectedServiceOrder.quote_id || x.code === selectedServiceOrder.quote_id)) ||
                (x.sale_id && x.sale_id === selectedServiceOrder.id)
            ) || null
          }
          currentUser={currentUser}
          onViewOriginalQuote={(origQ) => {
            setReturnToServiceOrder(selectedServiceOrder);
            setSelectedServiceOrder(null);
            setPreviewQuote(origQ);
          }}
          onClose={() => {
            setReturnToServiceOrder(null);
            setSelectedServiceOrder(null);
          }}
        />
      )}

      {previewQuote && (
        <MegaPrintProposalModal
          company="megaprint"
          quote={previewQuote}
          currentUser={currentUser}
          returnServiceOrderCode={returnToServiceOrder?.code || null}
          onClose={() => {
            setPreviewQuote(null);
            if (returnToServiceOrder) {
              setSelectedServiceOrder(returnToServiceOrder);
              setReturnToServiceOrder(null);
            }
          }}
        />
      )}

      {lightboxUrl && (
        <div className="mptv-lightbox" onClick={() => setLightboxUrl(null)}>
          <img src={lightboxUrl} alt="Arte ampliada" />
        </div>
      )}
    </div>
  );
}
