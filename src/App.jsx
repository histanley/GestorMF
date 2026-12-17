import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import './App.css';
import logoDark from './assets/logo-dark.png';
import logoLight from './assets/logo-light.png';
import {
  MapPin,
  Film,
  Table,
  Car,
  Users,
  Settings,
  Plus,
  Navigation,
  Fuel,
  Clock,
  Sparkles,
  ChevronRight,
  TrendingUp,
  AlertCircle,
  AlertTriangle,
  Sun,
  Moon,
  Menu,
  X,
  Smartphone,
  Tablet,
  Monitor,
  LogOut,
  Sliders,
  Bell,
  BellRing,
  Radio,
  FileText,
  Shield,
  ShieldCheck,
  Zap,
  User,
  UserRound,
  Camera,
  Printer,
  Flame,
  ShoppingBag,
  Layers,
  BarChart3,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Briefcase,
  Package,
} from 'lucide-react';

import MapView from './components/MapView';
import ServiceBoard from './components/ServiceBoard';
import VehicleManager from './components/VehicleManager';
import TeamManager from './components/TeamManager';
import AdminCenter from './components/AdminCenter';
import CollaboratorSpace from './components/CollaboratorSpace';
import EquipmentRentalManager from './components/EquipmentRentalManager';
import MegaPrintManager from './components/MegaPrintManager';
import MegaPrintCollaboratorSpace from './components/MegaPrintCollaboratorSpace';
import MegaPrintTvDashboard from './components/MegaPrintTvDashboard';
import MegaFilmesTvDashboard from './components/MegaFilmesTvDashboard';
import MegaPrintQuickSaleModal from './components/MegaPrintQuickSaleModal';
import SmartHeaderGreeting from './components/SmartHeaderGreeting';
import MissionModal from './components/MissionModal';
import MissionDetailModal from './components/MissionDetailModal';
import SettingsModal from './components/SettingsModal';
import LoginScreen from './components/LoginScreen';
import PublicDocumentVerifier from './components/PublicDocumentVerifier';
import UserMenu from './components/UserMenu';
import UserProfileModal from './components/UserProfileModal';
import PermissionsModal from './components/PermissionsModal';
import ConfirmModal from './components/ConfirmModal';
import NotificationsCenter, { isMegaPrintNotification, isNotificationVisibleForUser } from './components/NotificationsCenter';
import SendMessageModal from './components/SendMessageModal';
import MegaAssistant from './components/mega/MegaAssistant';
import './components/MapViewportFix.css';
import './components/ExecutiveHighlights.css';
import { registerDialogListener, confirmDialog, alertDialog } from './utils/dialog';
import { normalizeMissionMultiEditors } from './utils/postProduction';
import { MP_COMPANY_ROLES } from './utils/megaPrintGamification';

import {
  getCurrentUser,
  setCurrentUser as setStoredCurrentUser,
  getStoredUsers,
  logoutUser,
  removeMemberAccount,
  ROLES,
  ROLE_CONFIG,
  normalizeRole,
} from './utils/auth';

import {
  DEFAULT_SETTINGS,
  DEFAULT_ROLES,
  INITIAL_VEHICLES,
  INITIAL_MEMBERS,
  INITIAL_MISSIONS,
} from './utils/initialData';
import {
  apiRequest,
  apiGetMissions,
  apiSaveMission,
  apiDeleteMission,
  apiGetVehicles,
  apiSaveVehicle,
  apiDeleteVehicle,
  apiAddFuelLog,
  apiDeleteFuelLog,
  apiGetMembers,
  apiSaveMember,
  apiDeleteMember,
  apiGetSettings,
  apiSaveSettings,
  subscribeToRealtimeSync,
  apiLogout,
  apiSyncUsers,
  apiSendGpsLocation,
  apiStopGpsLocation,
  apiGetBackgroundGpsCredentials,
  apiGetMessages,
  apiSendMessage,
  apiMarkMessageRead,
  apiDeleteMessage,
  apiDismissAllMessages,
  apiRespondExtraHours,
  apiUpdatePixKey,
  apiUpdateExtraHoursAvailability,
  apiGetMegaPrintData,
  apiGetCurrentUser,
  getAuthToken,
  setAuthToken,
} from './utils/api';
import {
  sendPushNotification,
  requestNotificationPermission,
  playNotificationSound,
  checkAndNotifyPendingPostProductions,
  checkAndNotifyPendingRentals,
  detectAndNotifyNewRentals,
  checkAndNotifyPendingExtraHours,
  clearPostProductionNotification,
} from './utils/notifications';
import {
  fetchRouteOSRM,
  calculateFuelEstimate,
  calculateArrivalTime,
  getMissionTotalKm,
  computeMissionAutoStatus,
  getLocalTodayStr,
  computeVehicleFuelTelemetry,
  getMissionCode,
  formatDateBR,
  isElectricVehicle,
  sortMissionsByStatusPriority,
} from './utils/geo';
import {
  isNativeApp,
  getAppPlatform,
  getNativePosition,
  watchNativePosition,
  enqueueOfflineGpsPoint,
  flushOfflineGpsQueue,
  initNativeLifecycleListeners,
  requestLocationPermissions,
  startNativeBackgroundMissionTracking,
  stopNativeBackgroundMissionTracking
} from './utils/nativeBridge';
import { SYSTEM_NAME, SYSTEM_VERSION } from './utils/version';

// Limpeza única e definitiva para entrada em Produção (Zerar dados fictícios de demonstração)
const PROD_CLEAN_KEY = 'gestormf_prod_clean_v2';
if (typeof window !== 'undefined' && localStorage.getItem(PROD_CLEAN_KEY) !== 'true') {
  localStorage.setItem('gestormf_vehicles', JSON.stringify([]));
  localStorage.setItem('gestormf_members', JSON.stringify([]));
  localStorage.setItem('gestormf_missions', JSON.stringify([]));
  localStorage.setItem(PROD_CLEAN_KEY, 'true');
}

export default function App() {
  // Estado de Autenticação do Usuário Atual (Administrador, Gestor, Usuário)
  const [currentUser, setCurrentUser] = useState(() => getCurrentUser());
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false);
  const [isPermissionsModalOpen, setIsPermissionsModalOpen] = useState(false);
  const [soundAlerts, setSoundAlerts] = useState(true);
  const [compactMode, setCompactMode] = useState(false);
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);

  // Reconhecimento do Tipo de Dispositivo (Celular, Tablet ou PC)
  const [deviceInfo, setDeviceInfo] = useState(() => {
    if (typeof window === 'undefined') return { type: 'desktop', width: 1200, isTouch: false };
    const width = window.innerWidth;
    const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    const type = width <= 768 ? 'mobile' : width <= 1024 ? 'tablet' : 'desktop';
    return { type, width, isTouch };
  });

  // Atualiza detecção em tempo real quando a tela ou rotação muda
  useEffect(() => {
    const handleResize = () => {
      const width = window.innerWidth;
      const isTouch = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
      const type = width <= 768 ? 'mobile' : width <= 1024 ? 'tablet' : 'desktop';
      setDeviceInfo({ type, width, isTouch });
      if (width > 1024) {
        setIsMobileDrawerOpen(false);
      }
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  // Ativação automática do Modo Compacto em dispositivos Móveis e Tablets
  useEffect(() => {
    const savedCompact = localStorage.getItem('gestormf_compact_mode');
    if (savedCompact !== null) {
      setCompactMode(savedCompact === 'true');
    } else {
      if (deviceInfo.type === 'mobile' || deviceInfo.type === 'tablet') {
        setCompactMode(true);
      }
    }
  }, [deviceInfo.type]);

  const handleSetCompactMode = (val) => {
    setCompactMode(val);
    localStorage.setItem('gestormf_compact_mode', val ? 'true' : 'false');
  };

  // Permissões por Nível de Acesso
  const userRole = normalizeRole(currentUser?.role);
  const isAdmin = userRole === ROLES.ADMIN;
  const isAdminUser = isAdmin;
  const isManagerUser = userRole === ROLES.MANAGER;
  const canCreateMission = userRole === ROLES.ADMIN || userRole === ROLES.MANAGER;
  const canManageSettings = userRole === ROLES.ADMIN;
  // Apenas Gestores e Administradores visualizam e acessam Viaturas e Equipes
  const canManageFleetAndTeams = userRole === ROLES.ADMIN || userRole === ROLES.MANAGER;
  // Apenas Gestores e Administradores visualizam e acessam o módulo de Aluguéis
  const canManageRentals = userRole === ROLES.ADMIN || userRole === ROLES.MANAGER;
  // Apenas Gestores e Administradores visualizam Relatórios BI da Mega Print
  const canAccessMegaPrintReports = userRole === ROLES.ADMIN || userRole === ROLES.MANAGER;
  // Administradores e Gestores podem enviar mensagens e comunicados (para todos ou individual)
  const canSendMessage = userRole === ROLES.ADMIN || userRole === ROLES.MANAGER;

  // Estado de Navegação de Abas: 'map' (Mapa), 'board' (Tabela de Serviço), 'vehicles' (Viaturas), 'teams' (Equipes), 'rentals' (Aluguéis), 'megaprint' (Mega Print Comercial)
  const [activeTab, setActiveTab] = useState('map');
  // Empresa selecionada na Central Comercial (apenas Admin pode alternar entre Mega Print e MegaFilmes)
  const [commercialCompany, setCommercialCompany] = useState('megaprint');
  const [isCommercialMenuOpen, setIsCommercialMenuOpen] = useState(false);
  const commercialMenuRef = useRef(null);

  useEffect(() => {
    if (!isCommercialMenuOpen) return undefined;
    const onDocClick = (e) => {
      if (commercialMenuRef.current && !commercialMenuRef.current.contains(e.target)) {
        setIsCommercialMenuOpen(false);
      }
    };
    const onEsc = (e) => {
      if (e.key === 'Escape') setIsCommercialMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onEsc);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onEsc);
    };
  }, [isCommercialMenuOpen]);

  const handleOpenCommercialCompany = (companyKey) => {
    setCommercialCompany(companyKey === 'megafilmes' ? 'megafilmes' : 'megaprint');
    setActiveTab('megaprint');
    setIsCommercialMenuOpen(false);
  };
  // Posição da Assistente Mega no desktop: 'floating' (canto inferior direito ao iniciar) | 'header' (standby na barra de boas-vindas)
  const [megaDockMode, setMegaDockMode] = useState('floating');
  const [megaChatOpen, setMegaChatOpen] = useState(false);
  const [megaMessages, setMegaMessages] = useState([]);

  const handleSendMegaToStandby = () => {
    setMegaChatOpen(false);
    setMegaDockMode('header');
  };

  const handleWakeMegaFromHeader = () => {
    setMegaDockMode('floating');
    setMegaChatOpen(true);
  };

  // Estado do Tema (Modo Escuro / Modo Claro) persistente no LocalStorage
  const [theme, setTheme] = useState(() => {
    return localStorage.getItem('gestormf_theme') || 'dark';
  });

  useEffect(() => {
    localStorage.setItem('gestormf_theme', theme);
    document.documentElement.setAttribute('data-theme', theme);
    if (theme === 'light') {
      document.body.classList.add('light-theme');
      document.body.classList.remove('dark-theme');
    } else {
      document.body.classList.add('dark-theme');
      document.body.classList.remove('light-theme');
    }
  }, [theme]);

  // Identificação de dispositivo móvel (iOS / Android / Telas Pequenas) para otimização de layout
  useEffect(() => {
    const ua = navigator.userAgent || '';
    const isMobileUa = /Android|iPhone|iPad|iPod|webOS|BlackBerry|IEMobile|Opera Mini/i.test(ua);
    const isMobile = isNativeApp() || isMobileUa || window.innerWidth <= 900;
    if (isMobile) {
      document.body.classList.add('is-mobile-device');
    }
    if (isNativeApp()) {
      document.body.classList.add('is-native-app');
      document.body.classList.add(`platform-${getAppPlatform()}`);
    }
  }, []);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  // Estados persistentes no LocalStorage
  const [settings, setSettings] = useState(() => {
    const saved = localStorage.getItem('gestormf_settings');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        if (!parsed.baseLocation || parsed.baseLocation.lat < 0 || parsed.baseLocation.address?.includes('Principal')) {
          return DEFAULT_SETTINGS;
        }
        if (Math.abs(Number(parsed.baseLocation.lat) - 2.825358) < 0.0002) {
          parsed.baseLocation.lat = 2.8293822995808733;
          parsed.baseLocation.lon = -60.730887232802566;
        }
        if (!parsed.companyName || parsed.companyName.trim().toLowerCase() === 'mega') {
          parsed.companyName = DEFAULT_SETTINGS.companyName;
        }
        return parsed;
      } catch (e) {
        return DEFAULT_SETTINGS;
      }
    }
    return DEFAULT_SETTINGS;
  });

  const [vehicles, setVehicles] = useState(() => {
    const saved = localStorage.getItem('gestormf_vehicles');
    return saved ? JSON.parse(saved) : INITIAL_VEHICLES;
  });

  const [archivedVehicles, setArchivedVehicles] = useState(() => {
    try {
      const saved = localStorage.getItem('gestormf_archived_vehicles');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  // Lista combinada (Frota Ativa + Viaturas Baixadas) para preservar integralmente missões já finalizadas
  const allVehicles = useMemo(() => {
    const map = new Map();
    archivedVehicles.forEach((v) => { if (v && v.id) map.set(v.id, v); });
    vehicles.forEach((v) => { if (v && v.id) map.set(v.id, v); });
    return Array.from(map.values());
  }, [vehicles, archivedVehicles]);

  const [members, setMembers] = useState(() => {
    const saved = localStorage.getItem('gestormf_members');
    return saved ? JSON.parse(saved) : INITIAL_MEMBERS;
  });

  // Identificação do colaborador atual vinculado ao usuário logado
  const currentMember = useMemo(() => {
    if (!currentUser) return null;
    return (
      members.find(
        (m) =>
          (currentUser.memberId && String(m.id) === String(currentUser.memberId)) ||
          (currentUser.id && (String(m.userId) === String(currentUser.id) || String(m.id) === String(currentUser.id))) ||
          (m.name && currentUser.name && m.name.trim().toLowerCase() === currentUser.name.trim().toLowerCase())
      ) || null
    );
  }, [members, currentUser]);

  // Detecção de vínculo com a empresa Mega Print
  const isMegaPrintMember = useMemo(() => {
    const compUser = String(currentUser?.company || '').toLowerCase();
    const compMember = String(currentMember?.company || '').toLowerCase();
    const deptUser = String(currentUser?.department || '').toLowerCase();
    const titleUser = String(currentUser?.title || '').toLowerCase();
    return (
      compUser.includes('print') ||
      compMember.includes('print') ||
      deptUser.includes('print') ||
      titleUser.includes('print')
    );
  }, [currentUser, currentMember]);

  // Apenas colaboradores da Mega Print e Administradores possuem acesso ao módulo comercial Mega Print
  const canAccessMegaPrint = isAdminUser || isMegaPrintMember;

  // Colaborador exclusivo da Mega Print (sem privilégios de Admin global):
  // acessa nativamente apenas o módulo Mega Print (menu principal transformado) e seu Meu Espaço Mega Print
  const isMegaPrintOnlyUser = Boolean(isMegaPrintMember && !isAdminUser);

  const [megaPrintSubTab, setMegaPrintSubTab] = useState('queue'); // 'queue' | 'quotes' | 'sales' | 'items' | 'stock' | 'clients' | 'reports'
  const [isMpProductsNavOpen, setIsMpProductsNavOpen] = useState(false);
  const mpProductsNavRef = useRef(null);
  useEffect(() => {
    if (!isMpProductsNavOpen) return undefined;
    const handleOutside = (e) => {
      if (mpProductsNavRef.current && !mpProductsNavRef.current.contains(e.target)) {
        setIsMpProductsNavOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setIsMpProductsNavOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isMpProductsNavOpen]);
  const [adminCommercialSubTab, setAdminCommercialSubTab] = useState(null);
  const [megaPrintSnapshot, setMegaPrintSnapshot] = useState({
    quotes: [],
    sales: [],
    items: [],
    clients: [],
    stock: [],
    lowStockCount: 0,
    activeQueueCount: 0,
  });

  const knownMegaPrintSalesRef = useRef(null);
  const [isQuickSaleModalOpen, setIsQuickSaleModalOpen] = useState(false);
  const [megaPrintRefreshToken, setMegaPrintRefreshToken] = useState(0);

  const refreshMegaPrintSnapshotNow = useCallback(() => {
    if (!currentUser || !canAccessMegaPrint) return Promise.resolve(null);
    return apiGetMegaPrintData('megaprint')
      .then((res) => {
        if (!res || !res.success) return null;
        const salesArr = res.sales || [];
        const stockArr = res.stock || [];
        const lowStockCount = stockArr.filter(
          (st) => st.stock_status === 'out' || st.stock_status === 'low'
        ).length;
        const activeQueueCount = salesArr.filter(
          (s) => (s.production_status || 'Aguardando Arte') !== 'Entregue'
        ).length;
        setMegaPrintSnapshot({
          quotes: res.quotes || [],
          sales: salesArr,
          items: res.items || [],
          clients: res.clients || [],
          stock: stockArr,
          lowStockCount,
          activeQueueCount,
        });
        return res;
      })
      .catch(() => null);
  }, [currentUser, canAccessMegaPrint]);

  const handleOpenQuickSale = useCallback(() => {
    if (!canAccessMegaPrint) return;
    if (!megaPrintSnapshot?.items || megaPrintSnapshot.items.length === 0) {
      refreshMegaPrintSnapshotNow();
    }
    setIsQuickSaleModalOpen(true);
  }, [canAccessMegaPrint, megaPrintSnapshot?.items, refreshMegaPrintSnapshotNow]);

  const handleQuickSaleCreated = useCallback(() => {
    refreshMegaPrintSnapshotNow();
    setMegaPrintRefreshToken((prev) => prev + 1);
  }, [refreshMegaPrintSnapshotNow]);

  // Carrega dados da Mega Print periodicamente para contadores, Almoxarifado (alertas de estoque) e Notificações em tempo real
  useEffect(() => {
    if (!currentUser || !canAccessMegaPrint) {
      knownMegaPrintSalesRef.current = null;
      return;
    }
    let active = true;

    const loadMegaPrintSnapshot = () => {
      apiGetMegaPrintData()
        .then((res) => {
          if (!active || !res || !res.success) return;
          const salesArr = res.sales || [];
          const stockArr = res.stock || [];
          const lowStockCount = stockArr.filter(
            (st) => st.stock_status === 'out' || st.stock_status === 'low'
          ).length;
          const activeQueueCount = salesArr.filter(
            (s) => (s.production_status || 'Aguardando Arte') !== 'Entregue'
          ).length;
          setMegaPrintSnapshot({
            quotes: res.quotes || [],
            sales: salesArr,
            items: res.items || [],
            clients: res.clients || [],
            stock: stockArr,
            lowStockCount,
            activeQueueCount,
          });
        })
        .catch(() => { });
    };

    loadMegaPrintSnapshot();
    const mpInterval = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) {
        loadMegaPrintSnapshot();
      }
    }, 15000);

    return () => {
      active = false;
      clearInterval(mpInterval);
    };
  }, [currentUser, canAccessMegaPrint]);

  // Alertas automáticos de Estoque Baixo / Em Falta no Almoxarifado Mega Print (para Administradores e Gestores Mega Print)
  useEffect(() => {
    const canReceiveStockAlerts = isAdminUser || (isMegaPrintMember && isManagerUser);
    if (!currentUser || !canReceiveStockAlerts) return;
    const stockArr = Array.isArray(megaPrintSnapshot?.stock) ? megaPrintSnapshot.stock : [];
    if (stockArr.length === 0) return;

    const alertMap = new Map();
    stockArr.forEach((st) => {
      if (st.stock_status === 'out' || st.stock_status === 'low') {
        alertMap.set(String(st.id), st);
      }
    });

    setNotifications((prev) => {
      const existingIds = new Set(prev.map((n) => n.id));
      let changed = false;

      const nextList = prev.map((n) => {
        if (n.megaPrintStockId && !n.isResolved && !alertMap.has(String(n.megaPrintStockId))) {
          changed = true;
          return {
            ...n,
            isResolved: true,
            read: true,
            details: '✅ Estoque normalizado no Almoxarifado Mega Print.',
          };
        }
        return n;
      });

      const toAdd = [];
      alertMap.forEach((st) => {
        const notifId = `notif-mp-stock-${st.id}-${st.stock_status}`;
        if (!existingIds.has(notifId)) {
          const isOut = st.stock_status === 'out';
          toAdd.push({
            id: notifId,
            type: 'megaprint',
            megaPrintCategory: 'stock',
            megaPrintStockId: st.id,
            priority: isOut ? 'URGENT' : 'HIGH',
            title: isOut
              ? `🔴 Em Falta no Almoxarifado Mega Print: ${st.name}`
              : `🟡 Estoque Baixo na Mega Print: ${st.name}`,
            message: `Saldo atual: ${st.current_qty} ${st.unit} (mínimo configurado: ${st.effective_min_qty || st.min_qty} ${st.unit}).`,
            description: `Saldo atual: ${st.current_qty} ${st.unit} (mínimo: ${st.effective_min_qty || st.min_qty} ${st.unit}).`,
            details: 'Providencie a aquisição/reposição do insumo em Produtos & Serviços → Almoxarifado.',
            timestamp: Date.now(),
            read: false,
          });
        }
      });

      if (toAdd.length === 0 && !changed) return prev;
      return [...toAdd, ...nextList];
    });
  }, [megaPrintSnapshot?.stock, currentUser, isAdminUser, isMegaPrintMember, isManagerUser]);

  // Nota: O isolamento rigoroso de notificações Mega Print (permitindo apenas pedidos/prazos Mega Print e missões escaladas ao próprio colaborador)
  // é aplicado logo abaixo após o cálculo de assignedMissionIds.

  // Sincroniza notificações exclusivas da Mega Print (Novos Pedidos e Prazos de Entrega)
  useEffect(() => {
    if (!currentUser || !isMegaPrintOnlyUser) return;
    const salesArr = Array.isArray(megaPrintSnapshot?.sales) ? megaPrintSnapshot.sales : [];
    if (salesArr.length === 0) return;

    let dismissedMpIds = new Set();
    try {
      const raw = localStorage.getItem('gestormf_dismissed_mp_notifs');
      if (raw) dismissedMpIds = new Set(JSON.parse(raw));
    } catch (e) { }

    const now = new Date();
    const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(
      now.getDate()
    ).padStart(2, '0')}`;
    const todayMs = new Date(`${todayStr}T12:00:00`).getTime();

    const prevKnown = knownMegaPrintSalesRef.current;
    const newOrderNotifs = [];
    const deadlineNotifs = [];
    let hasNewlyPlacedOrder = false;

    salesArr.forEach((sale) => {
      const status = sale.production_status || 'Aguardando Arte';
      const isDelivered = status === 'Entregue';
      const saleCode = sale.code || `OS-${sale.id}`;
      const clientLabel = sale.client_name || 'Cliente Balcão';
      const deliveryRaw = sale.delivery_date ? String(sale.delivery_date).slice(0, 10) : '';
      const deliveryLabel = deliveryRaw ? formatDateBR(deliveryRaw) : 'A definir';
      const saleTs = sale.created_at
        ? new Date(sale.created_at).getTime()
        : sale.sale_date
          ? new Date(`${String(sale.sale_date).slice(0, 10)}T09:00:00`).getTime()
          : Date.now();

      // 1. Notificação de Pedido Realizado (em tempo real ou pedidos recentes em aberto na carga inicial)
      const orderNotifId = `mp-order-${sale.id}`;
      const isKnown = prevKnown ? prevKnown.has(String(sale.id)) : false;
      const isRecentOrOpen =
        !isDelivered &&
        (!saleTs || Date.now() - saleTs <= 7 * 24 * 60 * 60 * 1000 || status === 'Aguardando Arte');

      if (!dismissedMpIds.has(orderNotifId)) {
        if (prevKnown !== null && !isKnown && !isDelivered) {
          hasNewlyPlacedOrder = true;
          newOrderNotifs.push({
            id: orderNotifId,
            type: 'megaprint_order',
            megaPrintCategory: 'order',
            megaPrintSaleId: sale.id,
            megaPrintCode: saleCode,
            megaPrintClient: clientLabel,
            title: `🛍️ Novo Pedido Mega Print: ${saleCode}`,
            message: `${clientLabel} • Prazo: ${deliveryLabel}`,
            details: `Etapa: ${status}${sale.seller_name ? ` • Vendedor: ${sale.seller_name}` : ''}`,
            timestamp: Date.now(),
            read: false,
            isResolved: false,
          });
        } else if (prevKnown === null && isRecentOrOpen) {
          newOrderNotifs.push({
            id: orderNotifId,
            type: 'megaprint_order',
            megaPrintCategory: 'order',
            megaPrintSaleId: sale.id,
            megaPrintCode: saleCode,
            megaPrintClient: clientLabel,
            title: `🖨️ Pedido na Fila: ${saleCode}`,
            message: `${clientLabel} • Prazo: ${deliveryLabel}`,
            details: `Etapa: ${status}${sale.seller_name ? ` • Vendedor: ${sale.seller_name}` : ''}`,
            timestamp: saleTs || Date.now(),
            read: false,
            isResolved: false,
          });
        }
      }

      // 2. Notificação de Prazo de Entrega (Atrasado, Hoje ou Amanhã)
      if (!isDelivered && deliveryRaw && /^\d{4}-\d{2}-\d{2}$/.test(deliveryRaw)) {
        const dueMs = new Date(`${deliveryRaw}T12:00:00`).getTime();
        const diffDays = Math.round((dueMs - todayMs) / 86400000);
        if (diffDays <= 1) {
          const urgency = diffDays < 0 ? 'overdue' : diffDays === 0 ? 'today' : 'upcoming';
          const deadlineId = `mp-deadline-${sale.id}-${urgency}`;
          if (!dismissedMpIds.has(deadlineId)) {
            const titleText =
              urgency === 'overdue'
                ? `🚨 Prazo Atrasado: ${saleCode}`
                : urgency === 'today'
                  ? `⏰ Entrega Hoje: ${saleCode}`
                  : `📅 Entrega Amanhã: ${saleCode}`;
            const diffMsg =
              urgency === 'overdue'
                ? `${clientLabel} — Venceu há ${Math.abs(diffDays)} dia(s) (${deliveryLabel}).`
                : urgency === 'today'
                  ? `${clientLabel} — Entrega programada para hoje (${deliveryLabel}).`
                  : `${clientLabel} — Entrega prevista para amanhã (${deliveryLabel}).`;

            deadlineNotifs.push({
              id: deadlineId,
              type: 'megaprint_deadline',
              megaPrintCategory: 'deadline',
              megaPrintUrgency: urgency,
              megaPrintSaleId: sale.id,
              megaPrintCode: saleCode,
              megaPrintClient: clientLabel,
              priority: urgency === 'overdue' ? 'URGENT' : 'NORMAL',
              title: titleText,
              message: diffMsg,
              details: `Etapa atual: ${status}`,
              timestamp: Date.now(),
              read: false,
              isResolved: false,
            });
          }
        }
      }
    });

    knownMegaPrintSalesRef.current = new Set(salesArr.map((s) => String(s.id)));

    const deliveredIds = new Set(
      salesArr
        .filter((s) => (s.production_status || '') === 'Entregue')
        .map((s) => String(s.id))
    );

    setNotifications((prev) => {
      let changed = false;
      const existingIds = new Set(prev.map((n) => n.id));

      // Marca pedidos já entregues como resolvidos
      const updatedPrev = prev.map((n) => {
        if (n.megaPrintSaleId && deliveredIds.has(String(n.megaPrintSaleId)) && !n.isResolved) {
          changed = true;
          return {
            ...n,
            isResolved: true,
            details: `✅ Pedido entregue (${n.megaPrintCode || ''}). Notificação liberada.`,
          };
        }
        return n;
      });

      const toAdd = [...deadlineNotifs, ...newOrderNotifs].filter((n) => !existingIds.has(n.id));
      if (toAdd.length === 0 && !changed) return prev;
      return [...toAdd, ...updatedPrev];
    });

    if (hasNewlyPlacedOrder) {
      playNotificationSound();
      const firstNew = newOrderNotifs[0];
      if (firstNew) {
        sendPushNotification(firstNew.title, {
          body: firstNew.message,
          tag: firstNew.id,
        });
      }
    }
  }, [megaPrintSnapshot?.sales, currentUser, isMegaPrintOnlyUser]);

  // Protege e direciona abas conforme permissões:
  useEffect(() => {
    if (isAdminUser && activeTab === 'me') {
      setActiveTab('admin');
    }
    if (!isAdminUser && activeTab === 'admin') {
      setActiveTab(isMegaPrintOnlyUser ? 'megaprint' : 'me');
    }
    if (isMegaPrintOnlyUser && activeTab !== 'megaprint' && activeTab !== 'me') {
      setActiveTab('megaprint');
    }
    if (!canManageFleetAndTeams && (activeTab === 'vehicles' || activeTab === 'teams')) {
      setActiveTab(isMegaPrintOnlyUser ? 'megaprint' : 'map');
    }
    if (!canManageRentals && activeTab === 'rentals') {
      setActiveTab(isAdminUser ? 'admin' : isMegaPrintOnlyUser ? 'megaprint' : 'me');
    }
    if (!canAccessMegaPrint && activeTab === 'megaprint') {
      setActiveTab(isAdminUser ? 'admin' : 'map');
    }
  }, [isAdminUser, isMegaPrintOnlyUser, canManageFleetAndTeams, canManageRentals, canAccessMegaPrint, activeTab]);

  const [roles, setRoles] = useState(() => {
    const saved = localStorage.getItem('gestormf_roles');
    const parsed = saved ? JSON.parse(saved) : DEFAULT_ROLES;
    const baseList = Array.isArray(parsed) ? parsed : DEFAULT_ROLES;
    const requiredExtras = ['Operador de Totem', 'Operador de Plataforma 360º', ...MP_COMPANY_ROLES];
    const nextList = [...baseList];
    requiredExtras.forEach((r) => {
      if (!nextList.includes(r)) nextList.push(r);
    });
    return nextList;
  });

  const [missions, setMissions] = useState(() => {
    const saved = localStorage.getItem('gestormf_missions');
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        const hasOldData = parsed.some(
          (m) =>
            (m.lat !== null && m.lat < 0) ||
            m.address?.includes('Paulista') ||
            m.address?.includes('Ibirapuera')
        );
        if (hasOldData) {
          return INITIAL_MISSIONS;
        }
        // Garante que missões antigas sem rota viária recebam as coordenadas de rua iniciais e sanitiza dados
        return parsed
          .filter((m) => m && typeof m === 'object' && m.id)
          .map((m) => {
            const cleanLat = m.lat !== null && m.lat !== undefined && !isNaN(Number(m.lat)) ? Number(m.lat) : null;
            const cleanLon = m.lon !== null && m.lon !== undefined && !isNaN(Number(m.lon)) ? Number(m.lon) : null;
            const cleanRouteCoords = Array.isArray(m.routeCoordinates)
              ? m.routeCoordinates
                .filter((pt) => Array.isArray(pt) && pt.length >= 2 && !isNaN(Number(pt[0])) && !isNaN(Number(pt[1])))
                .map((pt) => [Number(pt[0]), Number(pt[1])])
              : [];
            const cleanReturnCoords = Array.isArray(m.returnCoordinates)
              ? m.returnCoordinates
                .filter((pt) => Array.isArray(pt) && pt.length >= 2 && !isNaN(Number(pt[0])) && !isNaN(Number(pt[1])))
                .map((pt) => [Number(pt[0]), Number(pt[1])])
              : [];

            const initialMatch = INITIAL_MISSIONS.find((init) => init.id === m.id);
            if (initialMatch && cleanRouteCoords.length <= 2) {
              return {
                ...m,
                lat: initialMatch.lat,
                lon: initialMatch.lon,
                distanceKm: initialMatch.distanceKm,
                totalDistanceKm: initialMatch.totalDistanceKm,
                drivingDurationMinutes: initialMatch.drivingDurationMinutes,
                roundTripDurationMinutes: initialMatch.roundTripDurationMinutes,
                routeCoordinates: initialMatch.routeCoordinates,
              };
            }
            return {
              ...m,
              lat: cleanLat,
              lon: cleanLon,
              routeCoordinates: cleanRouteCoords,
              returnCoordinates: cleanReturnCoords,
              lunchBreakOption: m.lunchBreakOption || (m.hasLunchBreak === true ? 'with_break' : 'no_break'),
              hasLunchBreak: m.hasLunchBreak !== undefined ? Boolean(m.hasLunchBreak) : (m.lunchBreakOption === 'with_break'),
            };
          });
      } catch (e) {
        return INITIAL_MISSIONS;
      }
    }
    return INITIAL_MISSIONS;
  });

  // Estados de Modais e Seleções
  const [isMissionModalOpen, setIsMissionModalOpen] = useState(false);
  const [editingMission, setEditingMission] = useState(null);
  const [detailMissionId, setDetailMissionId] = useState(null);
  const [adminInitialSubTab, setAdminInitialSubTab] = useState(null);
  const [initialCoordsForNewMission, setInitialCoordsForNewMission] = useState(null);
  const [isSettingsModalOpen, setIsSettingsModalOpen] = useState(false);
  const [selectedMissionId, setSelectedMissionId] = useState(INITIAL_MISSIONS[0]?.id || null);
  const [mapMissionFilter, setMapMissionFilter] = useState('ativas'); // 'ativas' (Agendada + Em Preparo + Em Execução) | 'agendadas' | 'andamento' | 'finalizadas'
  const [rentals, setRentals] = useState([]);

  const detailMission = useMemo(() => {
    if (!detailMissionId) return null;
    return missions.find((m) => m.id === detailMissionId) || null;
  }, [detailMissionId, missions]);

  // Estados de Notificações Push e Alertas em Tempo Real
  const knownMissionsRef = useRef(null);
  const prevMissionsMapRef = useRef(new Map());
  const [incomingMissionAlert, setIncomingMissionAlert] = useState(null);
  const [notificationPermissionState, setNotificationPermissionState] = useState(() => {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      return Notification.permission;
    }
    return 'unsupported';
  });
  const [dismissNotificationPrompt, setDismissNotificationPrompt] = useState(false);

  // No aplicativo nativo (iOS e Android), solicita permissão de notificações nativas na inicialização
  useEffect(() => {
    if (isNativeApp()) {
      requestNotificationPermission().then((status) => {
        setNotificationPermissionState(status);
      }).catch(() => { });
    }
  }, []);

  // Central de Notificações & Mensagens Internas
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isSendMessageOpen, setIsSendMessageOpen] = useState(false);
  const notificationsRef = useRef(null);
  const [notifications, setNotifications] = useState(() => {
    try {
      const saved = localStorage.getItem('gestormf_notifications_v1');
      return saved ? JSON.parse(saved) : [];
    } catch (e) {
      return [];
    }
  });

  // Salva histórico no localStorage
  useEffect(() => {
    try {
      localStorage.setItem('gestormf_notifications_v1', JSON.stringify(notifications.slice(0, 200)));
    } catch (e) { }
  }, [notifications]);

  // Fecha dropdown ao clicar fora
  useEffect(() => {
    if (!isNotificationsOpen) return;
    const handleClickOutside = (e) => {
      if (notificationsRef.current && !notificationsRef.current.contains(e.target)) {
        setIsNotificationsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('touchstart', handleClickOutside);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('touchstart', handleClickOutside);
    };
  }, [isNotificationsOpen]);

  const handleMarkAsRead = (id) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, read: true } : n))
    );
    const target = notifications.find((n) => n.id === id);
    if (target?.type === 'system_message') {
      apiMarkMessageRead(id).catch(() => { });
    }
  };

  const handleMarkAllAsRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
    notifications.forEach((n) => {
      if (n.type === 'system_message' && !n.read) {
        apiMarkMessageRead(n.id).catch(() => { });
      }
    });
  };

  // Sincronização periódica de Mensagens Internas & Comunicados do Servidor
  const fetchServerMessages = useCallback(async () => {
    if (!currentUser) return;
    try {
      const res = await apiGetMessages();
      if (res && res.success && Array.isArray(res.messages)) {
        const canSeeRentals =
          !isMegaPrintOnlyUser &&
          ['ADMIN', 'MANAGER'].includes(currentUser?.role);

        setNotifications((prev) => {
          let hasNewUnread = false;
          const prevMsgIds = new Set(prev.filter((n) => n.type === 'system_message').map((n) => n.id));
          const mappedMsgs = res.messages
            .map((m) => ({
              id: m.id,
              type: 'system_message',
              title: m.title,
              message: m.message,
              senderId: m.senderId,
              senderName: m.senderName,
              senderRole: m.senderRole,
              recipientType: m.recipientType,
              recipientName: m.recipientName,
              priority: m.priority,
              read: m.isRead,
              timestamp: new Date(m.createdAt).getTime(),
            }))
            .filter((msgObj) =>
              isNotificationVisibleForUser(msgObj, {
                isMegaPrintOnly: isMegaPrintOnlyUser,
                canSeeRentals,
                assignedMissionIds,
                currentUserId: currentUser?.id,
              })
            );

          mappedMsgs.forEach((msgObj) => {
            if (!msgObj.read && !prevMsgIds.has(msgObj.id)) {
              hasNewUnread = true;
            }
          });

          if (hasNewUnread) {
            playNotificationSound();
            if (typeof navigator !== 'undefined' && navigator.vibrate) {
              try {
                navigator.vibrate([200, 100, 200, 100, 300]);
              } catch (e) { }
            }
            const firstUnread = mappedMsgs.find((m) => !m.read);
            if (firstUnread) {
              sendPushNotification(firstUnread.title || 'Novo Comunicado', {
                body: `${firstUnread.senderName ? firstUnread.senderName + ': ' : ''}${firstUnread.message || ''}`,
                tag: 'msg-' + firstUnread.id,
              });
            }
          }

          const nonMsgNotifs = prev.filter((n) => n.type !== 'system_message');
          return [...mappedMsgs, ...nonMsgNotifs];
        });
      }
    } catch (err) { }
  }, [currentUser, isMegaPrintOnlyUser]);

  useEffect(() => {
    fetchServerMessages();
    const interval = setInterval(fetchServerMessages, 12000);
    return () => clearInterval(interval);
  }, [fetchServerMessages]);

  // Monitora continuamente materiais de pós-produção pendentes de aprovação da diretoria
  // Alerta o Administrador/Gestor imediatamente e repete a notificação a cada 30min até decisão
  // Monitora continuamente materiais de pós-produção e solicitações de horas extras pendentes
  // Alerta o Administrador/Gestor imediatamente e repete a cada 30min até decisão
  useEffect(() => {
    if (!currentUser || isMegaPrintOnlyUser || !Array.isArray(missions) || missions.length === 0) return;

    const syncPendingAdminAlerts = () => {
      checkAndNotifyPendingPostProductions(missions, currentUser);
      const ehrAlerts = checkAndNotifyPendingExtraHours(missions, currentUser);
      if (['ADMIN', 'MANAGER'].includes(currentUser?.role)) {
        setNotifications((prev) => {
          const prevMap = new Map(prev.filter((n) => n.type === 'extra_hours').map((n) => [n.id, n]));
          const nextEhr = ehrAlerts.map((a) => {
            const existing = prevMap.get(a.id);
            return existing ? { ...a, read: existing.read } : a;
          });
          const others = prev.filter((n) => n.type !== 'extra_hours');
          return [...nextEhr, ...others];
        });
      }
    };

    syncPendingAdminAlerts();
    const ppCheckInterval = setInterval(syncPendingAdminAlerts, 30000);

    return () => clearInterval(ppCheckInterval);
  }, [missions, currentUser, isMegaPrintOnlyUser]);

  // Monitora continuamente locações/aluguéis (novas locações, vencimentos hoje/amanhã e atrasos)
  // Alerta apenas usuários com acesso MegaFilmes/ADM (nunca colaboradores exclusivos da Mega Print)
  const prevRentalsMapRef = useRef(null);

  useEffect(() => {
    if (!currentUser || isMegaPrintOnlyUser) return;

    let isMounted = true;
    const checkRentals = async () => {
      try {
        const res = await apiRequest('/rentals.php');
        if (!isMounted) return;
        if (res && res.success && Array.isArray(res.rentals)) {
          setRentals(res.rentals);
          const rentalAlerts = checkAndNotifyPendingRentals(res.rentals, currentUser);
          const newRentalAlerts = detectAndNotifyNewRentals(prevRentalsMapRef.current, res.rentals, currentUser);
          prevRentalsMapRef.current = new Map(res.rentals.map((r) => [String(r.id), r]));

          setNotifications((prev) => {
            const prevRentalMap = new Map(prev.filter((n) => n.type === 'rental').map((n) => [n.id, n]));

            // Mantém avisos de nova locação e remove alertas antigos de vencimento/atraso já resolvidos
            const preservedNewRentalNotifs = prev.filter(
              (n) => n.type === 'rental' && String(n.id).startsWith('rental-new-')
            );

            const nextDueAlerts = rentalAlerts.map((a) => {
              const existing = prevRentalMap.get(a.id);
              return existing ? { ...a, read: existing.read } : a;
            });

            const existingNewIds = new Set(preservedNewRentalNotifs.map((n) => n.id));
            const mergedNewAlerts = [
              ...newRentalAlerts.filter((a) => !existingNewIds.has(a.id)),
              ...preservedNewRentalNotifs,
            ];

            const nonRentalNotifs = prev.filter((n) => n.type !== 'rental');
            return [...mergedNewAlerts, ...nextDueAlerts, ...nonRentalNotifs];
          });
        }
      } catch (e) {
        // silencioso
      }
    };

    checkRentals();
    const rentalInterval = setInterval(checkRentals, 30000);
    return () => {
      isMounted = false;
      clearInterval(rentalInterval);
    };
  }, [currentUser, isMegaPrintOnlyUser]);

  // Verifica com precisão se o usuário faz parte da missão (motorista, equipe ou editor)
  const isUserInMission = useCallback((mis, user, membersOverride = null) => {
    if (!mis || !user) return false;
    const memberPool = Array.isArray(membersOverride) ? membersOverride : members;
    const matchedMember =
      memberPool.find(
        (m) =>
          (user.memberId && String(m.id) === String(user.memberId)) ||
          (user.id && (String(m.userId || '') === String(user.id) || String(m.id) === String(user.id))) ||
          (m.name && user.name && m.name.trim().toLowerCase() === user.name.trim().toLowerCase())
      ) ||
      (currentUser && String(user.id || '') === String(currentUser.id || '') ? currentMember : null) ||
      null;

    const uId = String(user.id || '').trim();
    const uMemId = String(user.memberId || matchedMember?.id || '').trim();
    const uName = (user.name || '').trim().toLowerCase();
    const mName = (matchedMember?.name || '').trim().toLowerCase();
    const firstWord = (mName || uName).split(' ')[0] || '';
    const isHgama = uName.includes('histanley') || uName.includes('hgama') || uName.includes('gama');
    const isJoaoPedro = uName.includes('joão') || uName.includes('pedro') || uName.includes('joao');

    const matchesId = (candidateId) => {
      if (candidateId === undefined || candidateId === null || candidateId === '') return false;
      const cid = String(candidateId).trim();
      return Boolean((uId && cid === uId) || (uMemId && cid === uMemId));
    };

    const matchesName = (target) => {
      if (!target) return false;
      const t = String(target).trim().toLowerCase();
      if (!t) return false;
      if (t === uName || (mName && t === mName)) return true;
      if (isHgama && (t.includes('hgama') || t.includes('histanley') || t.includes('gama'))) return true;
      if (isJoaoPedro && (t.includes('pedro') || t.includes('joão') || t.includes('joao'))) return true;
      if (!t.includes(' ') && firstWord.length >= 3 && t === firstWord) return true;
      return false;
    };

    // 1. Motorista (driverId, driverIds, driverName ou vehicleAllocations)
    if (matchesId(mis.driverId)) return true;
    if (Array.isArray(mis.driverIds) && mis.driverIds.some((id) => matchesId(id))) return true;
    if (mis.driverName && matchesName(mis.driverName)) return true;
    if (Array.isArray(mis.vehicleAllocations)) {
      if (
        mis.vehicleAllocations.some(
          (a) => a && (matchesId(a.driverId) || (a.driverName && matchesName(a.driverName)))
        )
      ) {
        return true;
      }
    }

    // 2. Equipe Escalada em Campo (teamIds, teamMembers, teamNames, teamNamesDisplay)
    if (Array.isArray(mis.teamIds) && mis.teamIds.some((id) => matchesId(id))) return true;
    if (
      Array.isArray(mis.teamMembers) &&
      mis.teamMembers.some(
        (tm) => tm && (matchesId(tm.id) || (tm.name && matchesName(tm.name)))
      )
    ) {
      return true;
    }
    if (Array.isArray(mis.teamNames) && mis.teamNames.some((tn) => matchesName(tn))) return true;
    if (mis.teamNamesDisplay) {
      const namesList = mis.teamNamesDisplay.split(',').map((s) => s.trim().toLowerCase());
      if (namesList.some((s) => matchesName(s))) return true;
    }

    // 3. Editor de Pós-Produção (editorId, editorIds, editorName, editorNamesDisplay)
    if (matchesId(mis.editorId)) return true;
    if (Array.isArray(mis.editorIds) && mis.editorIds.some((id) => matchesId(id))) return true;
    if (mis.editorName && matchesName(mis.editorName)) return true;
    if (mis.editorNamesDisplay) {
      const editorsList = mis.editorNamesDisplay.split(',').map((s) => s.trim().toLowerCase());
      if (editorsList.some((s) => matchesName(s))) return true;
    }

    return false;
  }, [members, currentUser, currentMember]);

  // IDs das missões em que o colaborador logado realmente participa
  const assignedMissionIds = useMemo(() => {
    const ids = new Set();
    if (!currentUser) return ids;
    missions.forEach((m) => {
      if (m && m.id && isUserInMission(m, currentUser)) {
        ids.add(String(m.id));
      }
    });
    return ids;
  }, [missions, currentUser, isUserInMission]);

  // Monta objeto padronizado e informativo para notificações de escala em missão
  const buildAssignedMissionNotif = useCallback(
    (mis, { id, title, timestamp, isMegaPrintAssigned = false } = {}) => {
      const destination = mis.locationName || mis.address || 'Local Definido';
      const dateStr = mis.date ? formatDateBR(mis.date) : '';
      const timeStr = mis.departureTime ? `Saída às ${mis.departureTime}` : 'Horário a definir';
      const scheduleSummary = [dateStr, timeStr].filter(Boolean).join(' • ');

      const myMemId = String(currentMember?.id || currentUser?.memberId || currentUser?.id || '');
      const roleMap = mis.memberMissionRoles || {};
      const myMissionRolesRaw = roleMap[myMemId] || roleMap[String(currentUser?.id || '')];
      const myRolesList = Array.isArray(myMissionRolesRaw)
        ? myMissionRolesRaw.filter(Boolean)
        : myMissionRolesRaw
          ? [String(myMissionRolesRaw)]
          : [];
      const isDriverHere =
        mis.transportType !== 'client_vehicle' &&
        mis.transportType !== 'no_vehicle' &&
        (String(mis.driverId || '') === myMemId ||
          (Array.isArray(mis.vehicleAllocations) &&
            mis.vehicleAllocations.some((a) => String(a?.driverId || '') === myMemId)));
      if (isDriverHere && !myRolesList.some((r) => r.toLowerCase().includes('motorista'))) {
        myRolesList.unshift('Motorista');
      }
      const myRoleLabel =
        myRolesList.length > 0
          ? myRolesList.join(', ')
          : currentMember?.role || 'Equipe Escalada';

      const transportLabel =
        mis.transportType === 'client_vehicle'
          ? 'Viatura do Contratante'
          : mis.transportType === 'no_vehicle'
            ? 'Sem Viatura (Próprio / A Pé)'
            : mis.vehicleNameDisplay || 'Mega';

      return {
        id: id || `notif-mis-${mis.id}`,
        title: title || `🎯 Escala de Missão: #${mis.code || ''}`,
        message: `${mis.description || 'Nova Missão'} • ${destination} • ${scheduleSummary}`,
        description: `${mis.description || 'Nova Missão'} • ${destination} • ${scheduleSummary}`,
        details: `Função: ${myRoleLabel} • Viatura: ${transportLabel}${mis.missionStatus ? ` • ${mis.missionStatus}` : ''}`,
        timestamp: timestamp || Date.now(),
        type: 'mission',
        missionId: mis.id,
        missionCode: mis.code || '',
        megaPrintAssignedMission: Boolean(isMegaPrintAssigned),
        assignedUserId: currentUser?.id || null,
        read: false,
        isResolved: mis.missionStatus === 'Finalizada',
      };
    },
    [currentMember, currentUser]
  );

  const isUserInMissionRef = useRef(isUserInMission);
  isUserInMissionRef.current = isUserInMission;
  const buildAssignedMissionNotifRef = useRef(buildAssignedMissionNotif);
  buildAssignedMissionNotifRef.current = buildAssignedMissionNotif;

  // Isolamento rigoroso para colaboradores da Mega Print:
  // remove notificações operacionais antigas que não pertençam a pedidos/prazos Mega Print
  // nem a missões em que o colaborador esteja efetivamente escalado.
  useEffect(() => {
    if (!currentUser || !isMegaPrintOnlyUser) return;
    setNotifications((prev) => {
      const filtered = prev.filter((n) =>
        isNotificationVisibleForUser(n, {
          isMegaPrintOnly: true,
          canSeeRentals: false,
          assignedMissionIds: missions.length > 0 ? assignedMissionIds : null,
          currentUserId: currentUser?.id,
        })
      );
      return filtered.length === prev.length ? prev : filtered;
    });
  }, [currentUser, isMegaPrintOnlyUser, assignedMissionIds, missions.length]);

  // Regra de Governança e Operações:
  // Não permite excluir notificação de combustível até o carro ser abastecido (tanque > 10%)
  // e não permite excluir notificação de missão até o serviço/missão ser finalizado.
  const isNotificationLocked = useCallback(
    (notif) => {
      if (!notif) return { locked: false, reason: '' };

      // 0. Notificação de Solicitação de Hora Extra (trava apenas enquanto estiver PENDING)
      if (notif.type === 'extra_hours') {
        const m = missions.find((mis) => mis.id === notif.missionId);
        const reqs = Array.isArray(m?.extraHoursRequests) ? m.extraHoursRequests : [];
        const stillPending = reqs.some(
          (r) => r.status === 'PENDING' && (!notif.requestId || String(r.id) === String(notif.requestId))
        );
        if (stillPending) {
          return {
            locked: true,
            reason: 'Esta solicitação de hora extra ainda aguarda decisão (aprovar/recusar) na Central do Administrador.',
          };
        }
        return { locked: false, reason: '' };
      }

      // 1. Notificação de Combustível / Frota
      if ((notif.type === 'fuel' || notif.vehicleId) && notif.vehicleId) {
        const v = vehicles.find((veh) => veh.id === notif.vehicleId);
        if (v) {
          const tel = computeVehicleFuelTelemetry(
            v,
            missions,
            settings?.fuelPricePerLiter || 6.45
          );
          if (tel.isReserveAlert) {
            return {
              locked: true,
              reason: `Viatura ${v.name} (${v.plate}) ainda está em reserva (${tel.currentPercent}%). Abasteça o veículo para liberar a exclusão.`,
            };
          }
        }
      }

      // 2. Notificação de Missão / Pauta / Pós-produção
      if ((notif.type === 'mission' || notif.missionId) && notif.missionId) {
        const m = missions.find((mis) => mis.id === notif.missionId);
        if (m) {
          const isDone =
            m.missionStatus === 'Finalizado' ||
            m.missionStatus === 'Finalizada' ||
            m.missionStatus === 'Concluída' ||
            m.editionStatus === 'Edição Concluída' ||
            m.editionStatus === 'Entregue';
          if (!isDone) {
            return {
              locked: true,
              reason: `A missão "${m.description}" (#${m.code || ''}) ainda está em andamento. Conclua a tarefa para liberar a exclusão.`,
            };
          }
        }
      }

      return { locked: false, reason: '' };
    },
    [vehicles, missions, settings]
  );

  const handleDeleteNotification = async (id) => {
    const notif = notifications.find((n) => n.id === id);
    if (!notif) return;

    const lockStatus = isNotificationLocked(notif);
    if (lockStatus.locked) {
      await alertDialog({
        title: '🔒 Notificação Bloqueada',
        message: lockStatus.reason,
        description: 'Por política operacional, avisos de pendências ativas permanecem até que o veículo seja abastecido ou a missão seja concluída.',
        variant: 'warning',
      });
      return;
    }

    if (notif.type === 'system_message') {
      apiDeleteMessage(id).catch(() => { });
    }

    if (notif.type === 'mission' && notif.missionId) {
      try {
        const raw = localStorage.getItem('gestormf_dismissed_missions');
        const set = new Set(raw ? JSON.parse(raw) : []);
        set.add(notif.missionId);
        localStorage.setItem('gestormf_dismissed_missions', JSON.stringify(Array.from(set)));
      } catch (e) { }
    }

    if (notif.megaPrintSaleId || notif.type === 'megaprint_order' || notif.type === 'megaprint_deadline') {
      try {
        const raw = localStorage.getItem('gestormf_dismissed_mp_notifs');
        const set = new Set(raw ? JSON.parse(raw) : []);
        set.add(notif.id);
        localStorage.setItem('gestormf_dismissed_mp_notifs', JSON.stringify(Array.from(set)));
      } catch (e) { }
    }

    setNotifications((prev) => prev.filter((n) => n.id !== id));
  };

  const handleClearAllNotifications = async () => {
    const canSeeRentals =
      !isMegaPrintOnlyUser &&
      ['ADMIN', 'MANAGER'].includes(currentUser?.role);
    const visibleList = notifications.filter((n) =>
      isNotificationVisibleForUser(n, {
        isMegaPrintOnly: isMegaPrintOnlyUser,
        canSeeRentals,
        assignedMissionIds,
        currentUserId: currentUser?.id,
      })
    );
    const lockedCount = visibleList.filter((n) => isNotificationLocked(n).locked).length;
    const clearableCount = visibleList.length - lockedCount;

    if (lockedCount > 0 && clearableCount === 0) {
      await alertDialog({
        title: '🔒 Nenhuma Notificação Pôde Ser Excluída',
        message: 'Todas as notificações atuais referem-se a viaturas que ainda precisam de combustível ou missões em andamento.',
        description: 'Elas serão liberadas para exclusão assim que as viaturas forem abastecidas ou as tarefas forem concluídas.',
        variant: 'info',
      });
      return;
    }

    apiDismissAllMessages().catch(() => { });

    try {
      const activeMisIds = visibleList.filter((n) => n.type === 'mission' && n.missionId).map((n) => n.missionId);
      if (activeMisIds.length > 0) {
        const raw = localStorage.getItem('gestormf_dismissed_missions');
        const set = new Set(raw ? JSON.parse(raw) : []);
        activeMisIds.forEach((id) => set.add(id));
        localStorage.setItem('gestormf_dismissed_missions', JSON.stringify(Array.from(set)));
      }
      const mpIds = visibleList
        .filter((n) => n.megaPrintSaleId || n.type === 'megaprint_order' || n.type === 'megaprint_deadline')
        .map((n) => n.id);
      if (mpIds.length > 0) {
        const rawMp = localStorage.getItem('gestormf_dismissed_mp_notifs');
        const mpSet = new Set(rawMp ? JSON.parse(rawMp) : []);
        mpIds.forEach((id) => mpSet.add(id));
        localStorage.setItem('gestormf_dismissed_mp_notifs', JSON.stringify(Array.from(mpSet)));
      }
    } catch (e) { }

    if (lockedCount > 0) {
      setNotifications((prev) => prev.filter((n) => isNotificationLocked(n).locked));
      await alertDialog({
        title: 'Notificações Resolvidas Limpas',
        message: `Foram removidas ${clearableCount} notificação(ões) já concluída(s).`,
        description: `${lockedCount} notificação(ões) com pendências ativas (carros em reserva ou missões abertas) foram mantidas até resolução.`,
        variant: 'info',
      });
    } else {
      setNotifications([]);
    }
  };

  const handleSelectNotification = (notif) => {
    if (isMegaPrintNotification(notif)) {
      setIsNotificationsOpen(false);
      if (canAccessMegaPrint) {
        setActiveTab('megaprint');
        if (notif.megaPrintCategory === 'stock' || notif.megaPrintStockId) {
          setCommercialCompany('megaprint');
          setMegaPrintSubTab('restock');
          setAdminCommercialSubTab('restock');
        } else {
          setMegaPrintSubTab('queue');
        }
      }
      return;
    }
    const isExtraHoursAdminAlert =
      notif.type === 'extra_hours' ||
      notif.targetAdminTab === 'approvals_hours' ||
      (notif.type === 'system_message' && /solicita[çc][ãa]o de hora extra/i.test(String(notif.title || '')));
    if (isExtraHoursAdminAlert && isAdminUser) {
      setIsNotificationsOpen(false);
      setAdminInitialSubTab('approvals_hours');
      setActiveTab('admin');
      return;
    }
    if (notif.missionId) {
      const canOpenMission = !isMegaPrintOnlyUser || assignedMissionIds.has(String(notif.missionId));
      setIsNotificationsOpen(false);
      if (!canOpenMission) return;
      setSelectedMissionId(notif.missionId);
      setDetailMissionId(notif.missionId);
      if (!isMegaPrintOnlyUser) {
        setActiveTab('map');
      }
      return;
    }
    if (isMegaPrintOnlyUser) {
      setIsNotificationsOpen(false);
      return;
    }
    if (notif.rentalId || notif.type === 'rental') {
      setIsNotificationsOpen(false);
      if (canManageRentals) {
        setActiveTab('rentals');
      }
      return;
    }
    if (notif.vehicleId || notif.type === 'fuel') {
      setIsNotificationsOpen(false);
      if (canManageFleetAndTeams) {
        setActiveTab('vehicles');
      } else {
        setActiveTab('map');
      }
      return;
    }
  };

  const unreadNotificationsCount = useMemo(() => {
    const canSeeRentals =
      !isMegaPrintOnlyUser &&
      ['ADMIN', 'MANAGER'].includes(currentUser?.role);
    return notifications.filter(
      (n) =>
        !n.read &&
        isNotificationVisibleForUser(n, {
          isMegaPrintOnly: isMegaPrintOnlyUser,
          canSeeRentals,
          assignedMissionIds,
          currentUserId: currentUser?.id,
        })
    ).length;
  }, [notifications, isMegaPrintOnlyUser, currentUser?.role, currentUser?.id, assignedMissionIds]);

  // Diálogo Global de Confirmação e Alertas Modernos
  const [activeDialog, setActiveDialog] = useState(null);

  useEffect(() => {
    return registerDialogListener((dialogData) => {
      setActiveDialog(dialogData);
    });
  }, []);

  // Estados do Transmissor GPS Automático em Segundo Plano (Smartphone e Computador)
  const [lastGpsCoords, setLastGpsCoords] = useState(null);
  const [gpsAccuracy, setGpsAccuracy] = useState(null);
  const [batteryLevel, setBatteryLevel] = useState(null);
  const [gpsPermissionState, setGpsPermissionState] = useState('unknown'); // 'unknown' | 'granted' | 'denied'
  const lastGpsSentTimeRef = useRef(0);
  const lastGpsCoordsRef = useRef(null);
  const gpsAccuracyRef = useRef(null);
  const gpsWatchIdRef = useRef(null);
  const missionsRef = useRef(missions);
  missionsRef.current = missions;
  const batteryLevelRef = useRef(batteryLevel);
  batteryLevelRef.current = batteryLevel;

  // Carregamento inicial do banco MySQL HostGator e Atualização em Tempo Real (Sem F5)
  useEffect(() => {
    if (!currentUser) return;
    let isMounted = true;

    async function loadDataFromApi() {
      try {
        const [mRes, vRes, memRes, sRes] = await Promise.all([
          apiGetMissions(),
          apiGetVehicles(),
          apiGetMembers(),
          apiGetSettings()
        ]);

        if (!isMounted) return;

        if (mRes.success && Array.isArray(mRes.missions)) {
          const now = new Date();
          const curMembers = (memRes.success && Array.isArray(memRes.members)) ? memRes.members : members;
          const freshMissions = mRes.missions.map((m) => {
            const normalized = normalizeMissionMultiEditors(m, curMembers);
            return {
              ...normalized,
              missionStatus: computeMissionAutoStatus(normalized, now),
            };
          });
          setMissions(freshMissions);

          // Detecção de Novas Missões em Tempo Real para envio de Push Notification e Central de Notificações
          // Para colaboradores exclusivos Mega Print: notifica SOMENTE missões em que estejam escalados.
          if (knownMissionsRef.current !== null && currentUser) {
            const newMissions = freshMissions.filter(
              (m) => !knownMissionsRef.current.has(m.id)
            );

            if (isMegaPrintOnlyUser) {
              const assignedNewMissions = newMissions.filter((newMis) =>
                isUserInMissionRef.current(newMis, currentUser, curMembers)
              );

              assignedNewMissions.forEach((newMis) => {
                const destination = newMis.locationName || newMis.address || 'Local Definido';
                const timeStr = newMis.departureTime ? `Saída às ${newMis.departureTime}` : 'Hoje';
                sendPushNotification(`🎯 Você foi escalado para uma Missão!`, {
                  body: `${newMis.description} • ${timeStr} • ${destination} (#${newMis.code || ''})`,
                  data: { missionId: newMis.id },
                });
                setIncomingMissionAlert(newMis);
                playNotificationSound();
              });

              const createdAssignedNotifs = assignedNewMissions.map((newMis) =>
                buildAssignedMissionNotifRef.current(newMis, {
                  id: `notif-mp-mis-${newMis.id}-${Date.now()}`,
                  title: `🎯 Escala de Missão: #${newMis.code || ''}`,
                  timestamp: Date.now(),
                  isMegaPrintAssigned: true,
                })
              );

              if (createdAssignedNotifs.length > 0) {
                setNotifications((prev) => {
                  const newMisIds = new Set(createdAssignedNotifs.map((n) => String(n.missionId)));
                  return [
                    ...createdAssignedNotifs,
                    ...prev.filter((n) => !n.missionId || !newMisIds.has(String(n.missionId))),
                  ];
                });
              }
            } else {
              newMissions.forEach((newMis) => {
                const isAssigned = isUserInMissionRef.current(newMis, currentUser, curMembers);
                const destination = newMis.locationName || newMis.address || 'Local Definido';
                const timeStr = newMis.departureTime ? `Saída às ${newMis.departureTime}` : 'Hoje';

                if (isAssigned) {
                  sendPushNotification(`🎯 Missão Designada para Você!`, {
                    body: `${newMis.description} • ${timeStr} • ${destination} (#${newMis.code || ''})`,
                    data: { missionId: newMis.id },
                  });
                  setIncomingMissionAlert(newMis);
                } else {
                  sendPushNotification(`📅 Nova Missão Cadastrada: #${newMis.code || ''}`, {
                    body: `${newMis.description} • ${destination} • ${timeStr}`,
                    data: { missionId: newMis.id },
                  });
                }
              });

              // Adiciona novas missões à Central de Notificações para a equipe MegaFilmes
              const createdNotifs = newMissions.map((newMis) => {
                const destination = newMis.locationName || newMis.address || 'Local Definido';
                const timeStr = newMis.departureTime ? `Saída às ${newMis.departureTime}` : 'Hoje';
                const isAssigned = isUserInMissionRef.current(newMis, currentUser, curMembers);

                return {
                  id: `notif-${newMis.id}-${Date.now()}`,
                  title: isAssigned ? '🎯 Missão Designada para Você!' : `📅 Nova Missão: #${newMis.code || ''}`,
                  message: `${newMis.description} • ${destination} • ${timeStr}`,
                  details: `Viatura: ${newMis.vehicleNameDisplay || 'Mega'} • Equipe: ${newMis.teamNamesDisplay || '--'}`,
                  timestamp: Date.now(),
                  type: 'mission',
                  missionId: newMis.id,
                  read: false,
                };
              });

              if (createdNotifs.length > 0) {
                setNotifications((prev) => [...createdNotifs, ...prev]);
              }
            }
          } else if (knownMissionsRef.current === null && currentUser) {
            // Carga inicial: Garante que missões ativas apareçam na Central de Notificações
            // (Para Mega Print: SOMENTE missões em que o colaborador esteja escalado)
            let dismissedMissions = new Set();
            try {
              const rawD = localStorage.getItem('gestormf_dismissed_missions');
              if (rawD) dismissedMissions = new Set(JSON.parse(rawD));
            } catch (e) { }

            const activeMissionNotifs = [];
            freshMissions.forEach((newMis) => {
              if (newMis.missionStatus === 'Finalizada') return;
              if (dismissedMissions.has(newMis.id)) return;
              const isAssigned = isUserInMissionRef.current(newMis, currentUser, curMembers);

              if (isMegaPrintOnlyUser) {
                if (!isAssigned) return;
                activeMissionNotifs.push(
                  buildAssignedMissionNotifRef.current(newMis, {
                    id: `notif-mis-${newMis.id}`,
                    title: `🎯 Escala de Missão: #${newMis.code || ''}`,
                    timestamp: newMis.updatedAt ? new Date(newMis.updatedAt).getTime() : Date.now(),
                    isMegaPrintAssigned: true,
                  })
                );
                return;
              }

              const destination = newMis.locationName || newMis.address || 'Local Definido';
              const timeStr = newMis.departureTime ? `Saída às ${newMis.departureTime}` : 'Hoje';
              activeMissionNotifs.push({
                id: `notif-mis-${newMis.id}`,
                title: isAssigned ? '🎯 Missão Designada para Você!' : `📅 Nova Missão: #${newMis.code || ''}`,
                message: `${newMis.description} • ${destination} • ${timeStr}`,
                details: `Viatura: ${newMis.vehicleNameDisplay || 'Mega'} • Equipe: ${newMis.teamNamesDisplay || '--'} • Status: ${newMis.missionStatus}`,
                timestamp: newMis.updatedAt ? new Date(newMis.updatedAt).getTime() : Date.now(),
                type: 'mission',
                missionId: newMis.id,
                read: false,
              });
            });

            if (activeMissionNotifs.length > 0) {
              setNotifications((prev) => {
                const existingMisIds = new Set(
                  prev.filter((n) => n.type === 'mission').map((n) => String(n.missionId))
                );
                const toAdd = activeMissionNotifs.filter(
                  (n) => !existingMisIds.has(String(n.missionId))
                );
                return toAdd.length > 0 ? [...toAdd, ...prev] : prev;
              });
            }
          }

          // Notificações em Tempo Real para Escala em Missão Existente e Transições Operacionais
          if (prevMissionsMapRef.current.size > 0 && currentUser) {
            freshMissions.forEach((m) => {
              const prev = prevMissionsMapRef.current.get(m.id);
              if (!prev) return;

              const wasInMission = isUserInMissionRef.current(prev, currentUser, curMembers);
              const isNowInMission = isUserInMissionRef.current(m, currentUser, curMembers);

              // Colaborador acabou de ser incluído/escalado em uma missão que já existia:
              if (!wasInMission && isNowInMission && m.missionStatus !== 'Finalizada') {
                const destination = m.locationName || m.address || 'Local Definido';
                const timeStr = m.departureTime ? `Saída às ${m.departureTime}` : 'Hoje';
                const escalatedNotif = buildAssignedMissionNotifRef.current(m, {
                  id: `notif-escalado-${m.id}-${m.version || Date.now()}`,
                  title: `🎯 Você foi escalado para uma Missão!`,
                  timestamp: Date.now(),
                  isMegaPrintAssigned: isMegaPrintOnlyUser,
                });
                setNotifications((p) => [
                  escalatedNotif,
                  ...p.filter((n) => String(n.missionId || '') !== String(m.id)),
                ]);
                sendPushNotification(`🎯 Você foi escalado para uma Missão!`, {
                  body: `${m.description} • ${timeStr} • ${destination} (#${m.code || ''})`,
                  data: { missionId: m.id },
                });
                setIncomingMissionAlert(m);
                playNotificationSound();
              }

              if (isMegaPrintOnlyUser) return;

              // 1. Editor concluiu pós-produção e aguarda confirmação da gestão:
              if (
                prev.editionStatus !== 'Edição Concluída' &&
                m.editionStatus === 'Edição Concluída' &&
                m.missionStatus !== 'Finalizada' &&
                ['ADMIN', 'MANAGER'].includes(currentUser?.role)
              ) {
                const notifId = `await-appr-${m.id}-${m.version || Date.now()}`;
                const notifItem = {
                  id: notifId,
                  title: `🎬 Pós-Produção Concluída: #${m.code || ''}`,
                  description: `${m.editionCompletedBy || 'O editor'} concluiu a edição de "${m.description}". Aguardando sua confirmação.`,
                  message: `${m.editionCompletedBy || 'O editor'} concluiu a edição de "${m.description}". Aguardando sua confirmação.`,
                  timestamp: Date.now(),
                  read: false,
                  missionId: m.id,
                  type: 'mission',
                };
                setNotifications((p) => [notifItem, ...p.filter((n) => n.id !== notifId)]);
                sendPushNotification(`🎬 Pós-Produção Concluída: #${m.code || ''}`, {
                  body: `${m.editionCompletedBy || 'O editor'} concluiu "${m.description}". Aguardando sua confirmação.`,
                  data: { missionId: m.id },
                });
                playNotificationSound();
              }

              // 2. Administrador rejeitou e reabriu pauta para ajustes (notifica o editor):
              if (
                m.editionStatus !== 'Edição Concluída' &&
                prev.editionStatus === 'Edição Concluída' &&
                m.reopenReason &&
                isNowInMission
              ) {
                const notifId = `reopened-${m.id}-${m.version || Date.now()}`;
                const notifItem = {
                  id: notifId,
                  title: `⚠️ Ajustes Solicitados: #${m.code || ''}`,
                  description: `A gestão solicitou ajustes na pauta "${m.description}": "${m.reopenReason}".`,
                  message: `A gestão solicitou ajustes na pauta "${m.description}": "${m.reopenReason}".`,
                  timestamp: Date.now(),
                  read: false,
                  missionId: m.id,
                  type: 'mission',
                };
                setNotifications((p) => [notifItem, ...p.filter((n) => n.id !== notifId)]);
                sendPushNotification(`⚠️ Pauta Reaberta para Ajustes!`, {
                  body: `${m.description} • Ajustes: "${m.reopenReason}"`,
                  data: { missionId: m.id },
                });
                playNotificationSound();
              }

              // 3. Administrador aprovou a entrega e finalizou a missão (notifica o editor):
              if (
                m.missionStatus === 'Finalizada' &&
                prev.missionStatus !== 'Finalizada' &&
                isNowInMission
              ) {
                const notifId = `approved-${m.id}-${m.version || Date.now()}`;
                const notifItem = {
                  id: notifId,
                  title: `⭐ Missão Aprovada & Finalizada: #${m.code || ''}`,
                  description: `A gestão aprovou a pós-produção da pauta "${m.description}". Missão encerrada com sucesso!`,
                  message: `A gestão aprovou a pós-produção da pauta "${m.description}". Missão encerrada com sucesso!`,
                  timestamp: Date.now(),
                  read: false,
                  missionId: m.id,
                  type: 'mission',
                };
                setNotifications((p) => [notifItem, ...p.filter((n) => n.id !== notifId)]);
                sendPushNotification(`⭐ Missão Finalizada & Aprovada!`, {
                  body: `Pós-produção de "${m.description}" aprovada com sucesso.`,
                  data: { missionId: m.id },
                });
                playNotificationSound();
              }

              // 4. Nova solicitação de Hora Extra em campo (notifica ADM/Gestor imediatamente) ou resposta (notifica colaborador):
              const prevReqs = Array.isArray(prev.extraHoursRequests) ? prev.extraHoursRequests : [];
              const nextReqs = Array.isArray(m.extraHoursRequests) ? m.extraHoursRequests : [];
              const prevReqMap = new Map(prevReqs.map((r) => [String(r.id), r]));

              nextReqs.forEach((r) => {
                if (!r || !r.id) return;
                const prevReq = prevReqMap.get(String(r.id));

                // 4a. Solicitação recém-criada -> alerta Gestor/ADM
                if (
                  r.status === 'PENDING' &&
                  (!prevReq || prevReq.status !== 'PENDING') &&
                  ['ADMIN', 'MANAGER'].includes(currentUser?.role)
                ) {
                  const mCode = m.code || `#${m.id}`;
                  const hoursLabel = Number(r.hoursRequested || 1.0);
                  const requester = r.memberName || 'Colaborador em Campo';
                  const title = `⏱️ Solicitação de Hora Extra: +${hoursLabel}h (${mCode})`;
                  const body = `${requester} solicitou +${hoursLabel}h na missão "${m.description}".${r.reason ? ' Motivo: ' + r.reason : ''}`;
                  const notifId = `ehr-${r.id}`;
                  setNotifications((p) => [
                    {
                      id: notifId,
                      type: 'extra_hours',
                      missionId: m.id,
                      requestId: r.id,
                      targetAdminTab: 'approvals_hours',
                      title,
                      message: body,
                      priority: 'high',
                      read: false,
                      timestamp: Date.now(),
                    },
                    ...p.filter((n) => n.id !== notifId),
                  ]);
                  sendPushNotification(title, {
                    body,
                    tag: `ehr-pending-${r.id}`,
                    data: { missionId: m.id, requestId: r.id, type: 'extra_hours_approval' },
                  });
                  playNotificationSound();
                  try {
                    localStorage.setItem(`gestormf_last_ehr_notify_${r.id}`, String(Date.now()));
                  } catch (e) { }
                }

                // 4b. Solicitação avaliada -> alerta o colaborador solicitante
                if (
                  prevReq &&
                  prevReq.status === 'PENDING' &&
                  r.status !== 'PENDING' &&
                  (isNowInMission ||
                    (currentUser?.memberId && String(currentUser.memberId) === String(r.memberId)) ||
                    (currentUser?.id && String(currentUser.id) === String(r.memberId)))
                ) {
                  const approved = r.status === 'APPROVED';
                  const mCode = m.code || `#${m.id}`;
                  const title = approved
                    ? `✅ Hora Extra Aprovada: +${r.hoursRequested}h (${mCode})`
                    : `❌ Hora Extra Recusada: +${r.hoursRequested}h (${mCode})`;
                  const body = `${r.respondedBy || 'Gestão'} ${approved ? 'aprovou' : 'recusou'} sua solicitação na missão "${m.description}".`;
                  const notifId = `ehr-resp-${r.id}`;
                  setNotifications((p) => [
                    {
                      id: notifId,
                      type: 'mission',
                      missionId: m.id,
                      title,
                      message: body,
                      priority: approved ? 'high' : 'normal',
                      read: false,
                      timestamp: Date.now(),
                    },
                    ...p.filter((n) => n.id !== notifId),
                  ]);
                  sendPushNotification(title, {
                    body,
                    tag: notifId,
                    data: { missionId: m.id, type: 'extra_hours_response' },
                  });
                  playNotificationSound();
                }
              });
            });
          }

          const nextMap = new Map();
          freshMissions.forEach((m) => nextMap.set(m.id, m));
          prevMissionsMapRef.current = nextMap;

          knownMissionsRef.current = new Set(freshMissions.map((m) => m.id));
        }
        if (vRes.success && Array.isArray(vRes.vehicles)) {
          setVehicles(vRes.vehicles);
          if (Array.isArray(vRes.archivedVehicles)) {
            setArchivedVehicles(vRes.archivedVehicles);
          }
        }
        if (memRes.success && Array.isArray(memRes.members)) {
          setMembers(memRes.members);
        }
        if (sRes.success && sRes.settings) {
          setSettings((prev) => ({ ...prev, ...sRes.settings }));
          if (Array.isArray(sRes.roles) && sRes.roles.length > 0) {
            const requiredExtras = ['Operador de Totem', 'Operador de Plataforma 360º', ...MP_COMPANY_ROLES];
            const merged = [...sRes.roles];
            requiredExtras.forEach((r) => {
              if (!merged.includes(r)) merged.push(r);
            });
            setRoles(merged);
          }
        }
      } catch (err) {
        // Fallback para estado local
      }
    }

    loadDataFromApi();

    // Ativa Engine de Sincronização em Tempo Real (reflete mudanças instantâneas nos computadores)
    const unsubscribeSync = subscribeToRealtimeSync(() => {
      if (isMounted) {
        loadDataFromApi();
      }
    });

    // Fallback de polling de alta frequência (6s) para conexões móveis onde SSE pode sofrer timeout
    const fallbackPoll = setInterval(() => {
      if (isMounted && typeof document !== 'undefined' && !document.hidden) {
        loadDataFromApi();
      }
    }, 6000);

    return () => {
      isMounted = false;
      unsubscribeSync();
      clearInterval(fallbackPoll);
    };
  }, [currentUser, isMegaPrintOnlyUser]);

  // Validação real da sessão no servidor ao abrir o app (elimina "sessão fantasma" quando o token antigo de 12h expirou)
  const isCheckingExpiredRef = useRef(false);
  const handleConfirmedSessionExpired = useCallback((staleUser) => {
    if (isCheckingExpiredRef.current) return;
    isCheckingExpiredRef.current = true;
    try {
      if (staleUser?.email) {
        localStorage.setItem('gestormf_last_login_email', staleUser.email);
      }
      sessionStorage.setItem('gestormf_session_expired_notice', '1');
      sessionStorage.removeItem('gestormf_staff_gps_visible');
    } catch (_) {}
    stopNativeBackgroundMissionTracking();
    setAuthToken(null);
    logoutUser();
    setCurrentUser(null);
    setTimeout(() => {
      isCheckingExpiredRef.current = false;
    }, 1500);
  }, []);

  useEffect(() => {
    if (!currentUser?.id) return;
    let cancelled = false;
    apiGetCurrentUser()
      .then((meRes) => {
        if (cancelled || !meRes) return;
        if (meRes.status === 401) {
          handleConfirmedSessionExpired(currentUser);
        } else if (meRes.success && meRes.user) {
          try {
            if (meRes.user.email) {
              localStorage.setItem('gestormf_last_login_email', meRes.user.email);
            }
          } catch (_) {}
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [currentUser?.id, handleConfirmedSessionExpired]);

  // Garante a sincronização automática de usuários e credenciais locais para o banco MySQL na HostGator
  useEffect(() => {
    if (currentUser && (currentUser.role === 'ADMIN' || currentUser.role === 'MANAGER')) {
      const localUsers = getStoredUsers().filter(
        (u) => !['admin@megagestao.com', 'gestor@megagestao.com', 'usuario@megagestao.com'].includes(u.email)
      );
      if (localUsers.length > 0) {
        apiSyncUsers(localUsers).catch((err) => {
          console.warn('Sincronização em segundo plano de usuários:', err);
        });
      }
    }
  }, [currentUser]);

  // Transmissor Contínuo e Automático de GPS em Tempo Real para Smartphone e Aplicativo Móvel
  // REGRA: Administradores NUNCA são rastreados nem transmitem localização GPS (apenas Gestores e Usuários)
  useEffect(() => {
    const isAdminUser = normalizeRole(currentUser?.role) === ROLES.ADMIN;

    if (!currentUser || isAdminUser) {
      if (gpsWatchIdRef.current !== null) {
        if (typeof gpsWatchIdRef.current.clear === 'function') {
          gpsWatchIdRef.current.clear();
        } else if (typeof navigator !== 'undefined' && navigator.geolocation) {
          navigator.geolocation.clearWatch(gpsWatchIdRef.current);
        }
        gpsWatchIdRef.current = null;
      }
      if (isAdminUser && currentUser?.id) {
        apiStopGpsLocation().catch(() => { });
      }
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setGpsPermissionState('denied');
      return;
    }

    // Regra de Negócio: Computadores/Notebooks do trabalho NUNCA transmitem GPS de campo
    // (evita sobrescrever a localização real do celular quando o colaborador está logado nos dois)
    const isMobileBrowser =
      typeof navigator !== 'undefined' &&
      (Boolean(navigator.userAgentData?.mobile) ||
        /Android|iPhone|iPad|iPod|Mobile/i.test(navigator.userAgent || ''));
    if (!isNativeApp() && !isMobileBrowser) {
      return;
    }

    let isCancelled = false;

    // Leitura opcional do nível de bateria para acompanhamento da central
    if (navigator.getBattery) {
      navigator.getBattery()
        .then((battery) => {
          if (isCancelled) return;
          const pct = Math.round(battery.level * 100);
          batteryLevelRef.current = pct;
          setBatteryLevel(pct);
          battery.addEventListener('levelchange', () => {
            const updatedPct = Math.round(battery.level * 100);
            batteryLevelRef.current = updatedPct;
            setBatteryLevel(updatedPct);
          });
        })
        .catch(() => { });
    }

    const resolveActiveMissionId = () => {
      const currentMissions = Array.isArray(missionsRef.current) ? missionsRef.current : [];
      const activeMission = currentMissions.find((m) => {
        const isExec = m.missionStatus === 'Em Execução' || m.missionStatus === 'Em Preparo';
        return isExec && isUserInMission(m, currentUser);
      }) || currentMissions.find((m) => {
        return isUserInMission(m, currentUser) && m.missionStatus !== 'Finalizada';
      });
      return activeMission?.id || null;
    };

    const flushQueuedPoints = () => {
      flushOfflineGpsQueue(async (queuedPoint) => {
        try {
          const res = await apiSendGpsLocation({ ...queuedPoint, fromOfflineQueue: true });
          if (res && res.success) return true;
          // Descarta definitivamente pontos inválidos (400/422) para não travar a fila
          if (res && (res.status === 400 || res.status === 422)) return true;
          return false;
        } catch (e) {
          return false;
        }
      });
    };

    const sendLocationPacket = (lat, lon, speed, heading, accuracy, capturedAt = null) => {
      if (isCancelled) return;
      lastGpsSentTimeRef.current = Date.now();
      const speedMs = Math.max(0, Number(speed) || 0);
      const packet = {
        memberId: currentUser.memberId || currentUser.id,
        memberName: currentUser.name,
        missionId: resolveActiveMissionId(),
        lat,
        lon,
        speed: speedMs,
        heading: Math.max(0, Number(heading) || 0),
        accuracy: Math.max(0, Number(accuracy) || 0),
        battery: batteryLevelRef.current,
        deviceType: isNativeApp() ? 'native_mobile' : 'mobile_web',
        platform: getAppPlatform(),
        isActive: true,
        capturedAt: capturedAt || new Date().toISOString()
      };

      apiSendGpsLocation(packet)
        .then((res) => {
          if (isCancelled) return;
          if (res && res.success) {
            setGpsPermissionState('granted');
            flushQueuedPoints();
          } else if (res && res.status === 401) {
            // Verifica se a sessão realmente expirou no servidor para destravar novo login imediato
            apiGetCurrentUser().then((meRes) => {
              if (!isCancelled && meRes && meRes.status === 401) {
                handleConfirmedSessionExpired(currentUser);
              }
            }).catch(() => {});
          } else if (res && ![400, 401, 403, 422].includes(res.status)) {
            enqueueOfflineGpsPoint(packet);
          }
        })
        .catch(() => {
          // Em caso de falha de conexão ou offline, persiste na fila nativa
          enqueueOfflineGpsPoint(packet);
        });
    };

    const handlePosSuccess = (pos) => {
      if (isCancelled) return;
      const { latitude, longitude, speed, heading, accuracy } = pos.coords;
      const capturedAt = pos.timestamp ? new Date(pos.timestamp).toISOString() : new Date().toISOString();
      setLastGpsCoords({ lat: latitude, lon: longitude });
      setGpsAccuracy(accuracy);
      lastGpsCoordsRef.current = { lat: latitude, lon: longitude };
      gpsAccuracyRef.current = accuracy;
      setGpsPermissionState('granted');
      sendLocationPacket(latitude, longitude, speed, heading, accuracy, capturedAt);
    };

    const handlePosError = (err) => {
      if (isCancelled) return;
      if (err && err.code === 1) { // PERMISSION_DENIED
        setGpsPermissionState('denied');
      }
    };

    const geoOptions = {
      enableHighAccuracy: true,
      maximumAge: 10000,
      timeout: 20000,
    };

    // Solicitação inicial de permissão compatível com Native Android / iOS e Web
    requestLocationPermissions().then((granted) => {
      if (!isCancelled && granted) setGpsPermissionState('granted');
    }).catch(() => { });

    // 1. DISPARO IMEDIATO NA INICIALIZAÇÃO / LOGIN (Automático, com fallback via rede em ambientes fechados)
    if (isNativeApp()) {
      getNativePosition()
        .then((natPos) => {
          if (isCancelled) return;
          setLastGpsCoords({ lat: natPos.lat, lon: natPos.lon });
          setGpsAccuracy(natPos.accuracy);
          lastGpsCoordsRef.current = { lat: natPos.lat, lon: natPos.lon };
          gpsAccuracyRef.current = natPos.accuracy;
          setGpsPermissionState('granted');
          sendLocationPacket(natPos.lat, natPos.lon, natPos.speedMs ?? 0, natPos.heading, natPos.accuracy, natPos.capturedAt);
        })
        .catch(() => {
          if (!isCancelled) {
            navigator.geolocation?.getCurrentPosition(
              handlePosSuccess,
              () => {
                navigator.geolocation?.getCurrentPosition(
                  handlePosSuccess,
                  handlePosError,
                  { enableHighAccuracy: false, maximumAge: 30000, timeout: 10000 }
                );
              },
              geoOptions
            );
          }
        });
    } else {
      navigator.geolocation.getCurrentPosition(
        handlePosSuccess,
        (err) => {
          if (err && err.code === 1) {
            handlePosError(err);
            return;
          }
          navigator.geolocation.getCurrentPosition(
            handlePosSuccess,
            handlePosError,
            { enableHighAccuracy: false, maximumAge: 30000, timeout: 10000 }
          );
        },
        geoOptions
      );
    }

    // 2. MONITORAMENTO CONTÍNUO DE MOVIMENTO (watchNativePosition - Nativo no iOS/Android, sem popups da webview)
    let nativeWatcher = null;
    watchNativePosition(
      (pos) => {
        if (isCancelled) return;
        const { latitude, longitude, speed, heading, accuracy } = pos.coords;
        const capturedAt = pos.timestamp ? new Date(pos.timestamp).toISOString() : new Date().toISOString();
        setLastGpsCoords({ lat: latitude, lon: longitude });
        setGpsAccuracy(accuracy);
        lastGpsCoordsRef.current = { lat: latitude, lon: longitude };
        gpsAccuracyRef.current = accuracy;
        setGpsPermissionState('granted');

        const now = Date.now();
        // Transmite a cada 15 segundos em movimento
        if (now - lastGpsSentTimeRef.current >= 15000) {
          sendLocationPacket(latitude, longitude, speed, heading, accuracy, capturedAt);
        }
      },
      handlePosError,
      geoOptions
    ).then((watcher) => {
      if (isCancelled) {
        if (watcher && typeof watcher.clear === 'function') {
          watcher.clear();
        }
        return;
      }
      nativeWatcher = watcher;
      gpsWatchIdRef.current = watcher;
    });

    // 3. HEARTBEAT CONTÍNUO A CADA 20 SEGUNDOS (Garante atualização na central mesmo com colaborador parado)
    const heartbeatInterval = setInterval(() => {
      if (isCancelled) return;
      if (isNativeApp()) {
        getNativePosition()
          .then((natPos) => {
            if (isCancelled) return;
            sendLocationPacket(natPos.lat, natPos.lon, natPos.speedMs ?? 0, natPos.heading, natPos.accuracy, natPos.capturedAt);
          })
          .catch(() => {
            if (!isCancelled && lastGpsCoordsRef.current?.lat && lastGpsCoordsRef.current?.lon) {
              sendLocationPacket(
                lastGpsCoordsRef.current.lat,
                lastGpsCoordsRef.current.lon,
                0,
                0,
                gpsAccuracyRef.current || 10
              );
            }
          });
      } else {
        navigator.geolocation.getCurrentPosition(
          handlePosSuccess,
          () => {
            if (!isCancelled && lastGpsCoordsRef.current?.lat && lastGpsCoordsRef.current?.lon) {
              sendLocationPacket(
                lastGpsCoordsRef.current.lat,
                lastGpsCoordsRef.current.lon,
                0,
                0,
                gpsAccuracyRef.current || 10
              );
            }
          },
          { enableHighAccuracy: false, maximumAge: 30000, timeout: 10000 }
        );
      }
    }, 20000);

    // Ouvinte nativo de ciclo de vida (retomada em primeiro plano) e restabelecimento de internet
    const handleOnlineFlush = () => {
      if (!isCancelled) flushQueuedPoints();
    };
    window.addEventListener('online', handleOnlineFlush);

    const cleanupNativeLifecycle = initNativeLifecycleListeners(() => {
      if (isCancelled) return;
      handleOnlineFlush();
      if (isNativeApp()) {
        getNativePosition().then((natPos) => {
          if (!isCancelled) {
            sendLocationPacket(natPos.lat, natPos.lon, natPos.speedMs ?? 0, natPos.heading, natPos.accuracy, natPos.capturedAt);
          }
        }).catch(() => { });
      }
    });

    return () => {
      isCancelled = true;
      clearInterval(heartbeatInterval);
      window.removeEventListener('online', handleOnlineFlush);
      cleanupNativeLifecycle();
      if (nativeWatcher && typeof nativeWatcher.clear === 'function') {
        nativeWatcher.clear();
      } else if (gpsWatchIdRef.current) {
        if (typeof gpsWatchIdRef.current.clear === 'function') {
          gpsWatchIdRef.current.clear();
        } else if (typeof navigator !== 'undefined' && navigator.geolocation) {
          navigator.geolocation.clearWatch(gpsWatchIdRef.current);
        }
        gpsWatchIdRef.current = null;
      }
    };
  }, [currentUser?.id, currentUser?.role, currentUser?.memberId, currentUser?.name]);

  // =========================================================================
  // FASE 2 NATIVA: RASTREAMENTO GPS EM SEGUNDO PLANO (ANDROID FOREGROUND / iOS)
  // Inicia assim que o colaborador (não-admin) faz login no app nativo, garantindo
  // que o serviço já esteja ativo mesmo se a missão começar com o celular no bolso.
  // =========================================================================
  const activeBgMission = useMemo(() => {
    if (!currentUser || !isNativeApp()) return null;
    const roleNorm = normalizeRole(currentUser.role);
    if (roleNorm === 'admin') return null; // Administradores nunca são rastreados
    const list = Array.isArray(missions) ? missions : [];
    return (
      list.find((m) => {
        const isActiveStatus = m.missionStatus === 'Em Execução' || m.missionStatus === 'Em Preparo';
        return isActiveStatus && isUserInMission(m, currentUser);
      }) || null
    );
  }, [currentUser, missions]);

  const shouldRunNativeBgGps = Boolean(
    currentUser && isNativeApp() && normalizeRole(currentUser.role) !== 'admin'
  );

  useEffect(() => {
    if (!isNativeApp()) return;

    if (!shouldRunNativeBgGps || !currentUser) {
      stopNativeBackgroundMissionTracking();
      return;
    }

    let cancelled = false;
    const apiBase = typeof window !== 'undefined' && window.location?.origin?.startsWith('https://')
      ? `${window.location.origin}/api/gps.php`
      : 'https://gestormf.shop/api/gps.php';

    const syncAndStartBgGps = async () => {
      let bgToken = getAuthToken() || '';
      let bgCsrf = '';
      try {
        const credRes = await apiGetBackgroundGpsCredentials();
        if (credRes && credRes.status === 401) {
          handleConfirmedSessionExpired(currentUser);
          return;
        }
        if (credRes && credRes.success && credRes.token) {
          bgToken = credRes.token;
          bgCsrf = credRes.csrfToken || '';
        }
      } catch (e) {
        console.warn('[GPS BG] Não foi possível obter credenciais nativas:', e);
      }

      if (cancelled) return;

      await startNativeBackgroundMissionTracking({
        apiUrl: apiBase,
        authToken: bgToken,
        csrfToken: bgCsrf,
        missionTitle: activeBgMission?.description || activeBgMission?.locationName || 'Conectado à Central MegaGestão',
        onPosition: (pos) => {
          if (!pos?.coords) return;
          const { latitude, longitude, speed, heading, accuracy } = pos.coords;
          setLastGpsCoords({ lat: latitude, lon: longitude });
          setGpsAccuracy(accuracy);
          lastGpsCoordsRef.current = { lat: latitude, lon: longitude };
          gpsAccuracyRef.current = accuracy;
          setGpsPermissionState('granted');

          // Fallback JS caso a WebView esteja acordada e o último envio tenha passado de 18s
          if (Date.now() - lastGpsSentTimeRef.current >= 18000) {
            lastGpsSentTimeRef.current = Date.now();
            apiSendGpsLocation({
              memberId: currentUser.memberId || currentUser.id,
              memberName: currentUser.name,
              missionId: activeBgMission?.id || null,
              lat: latitude,
              lon: longitude,
              speed: Math.max(0, Number(speed) || 0),
              heading: Math.max(0, Number(heading) || 0),
              accuracy: Math.max(0, Number(accuracy) || 0),
              battery: batteryLevelRef.current,
              deviceType: 'native_mobile',
              platform: getAppPlatform(),
              isActive: true,
              capturedAt: pos.timestamp ? new Date(pos.timestamp).toISOString() : new Date().toISOString(),
            }).catch(() => {});
          }
        },
        onError: (err) => {
          if (err && (err.code === 'NOT_AUTHORIZED' || err.code === 'PERMISSION_DENIED')) {
            setGpsPermissionState('denied');
          }
        },
      });
    };

    syncAndStartBgGps();
    // Revalida e sincroniza os cabeçalhos nativos a cada 10 minutos
    const refreshBgHeadersInterval = setInterval(() => {
      if (!cancelled) syncAndStartBgGps();
    }, 10 * 60 * 1000);

    return () => {
      cancelled = true;
      clearInterval(refreshBgHeadersInterval);
    };
  }, [shouldRunNativeBgGps, activeBgMission?.id, activeBgMission?.description, currentUser, handleConfirmedSessionExpired]);

  // Garante parada limpa ao sair da conta
  useEffect(() => {
    if (!currentUser && isNativeApp()) {
      stopNativeBackgroundMissionTracking();
    }
  }, [currentUser]);

  // Automação periódica de Status das Missões (verificação a cada 30 segundos)
  // (1h antes -> Em Preparo | Horário de saída -> Em Execução | 30min após término -> Finalizado)
  useEffect(() => {
    const updateTimeAndStatuses = () => {
      const now = new Date();

      setMissions((prevMissions) => {
        let changed = false;
        const nextMissions = prevMissions.map((m) => {
          const autoStatus = computeMissionAutoStatus(m, now);
          const needRoundTrip = m.isRoundTrip !== true;
          if (m.missionStatus !== autoStatus || needRoundTrip) {
            changed = true;
            return {
              ...m,
              isRoundTrip: true,
              missionStatus: autoStatus,
            };
          }
          return m;
        });
        return changed ? nextMissions : prevMissions;
      });
    };

    updateTimeAndStatuses();
    const interval = setInterval(updateTimeAndStatuses, 30000);
    return () => clearInterval(interval);
  }, []);

  // Persistência automática, título do sistema e aplicação de cores personalizadas
  useEffect(() => {
    localStorage.setItem('gestormf_settings', JSON.stringify(settings));
    if (settings?.companyName && typeof document !== 'undefined') {
      document.title = `${settings.companyName} • Sistema Operacional`;
    }
    if (settings?.accentColor) {
      document.documentElement.style.setProperty('--accent-gold', settings.accentColor);
    }
    if (settings?.accentColorSecondary) {
      document.documentElement.style.setProperty('--accent-cyan', settings.accentColorSecondary);
    }
  }, [settings]);

  useEffect(() => {
    localStorage.setItem('gestormf_vehicles', JSON.stringify(vehicles));
  }, [vehicles]);

  useEffect(() => {
    localStorage.setItem('gestormf_archived_vehicles', JSON.stringify(archivedVehicles));
  }, [archivedVehicles]);

  useEffect(() => {
    localStorage.setItem('gestormf_members', JSON.stringify(members));
  }, [members]);

  useEffect(() => {
    localStorage.setItem('gestormf_roles', JSON.stringify(roles));
  }, [roles]);

  useEffect(() => {
    localStorage.setItem('gestormf_missions', JSON.stringify(missions));
  }, [missions]);

  // Sincroniza automaticamente as rotas viárias reais (OSRM rua a rua, estilo Waze/Google Maps)
  // para todas as missões cadastradas sempre que a base ou novas missões sem rota detalhada carregarem
  const isSyncingRoutesRef = useRef(false);

  useEffect(() => {
    const baseLat = settings?.baseLocation?.lat;
    const baseLon = settings?.baseLocation?.lon;
    if (!baseLat || !baseLon) return;
    if (isSyncingRoutesRef.current) return;

    const baseKey = `${baseLat.toFixed(5)},${baseLon.toFixed(5)}`;
    const needsSync = missions.filter(
      (m) =>
        m.lat &&
        m.lon &&
        !isNaN(Number(m.lat)) &&
        !isNaN(Number(m.lon)) &&
        m.osrmBaseKey !== baseKey
    );

    if (needsSync.length === 0) return;

    isSyncingRoutesRef.current = true;
    let cancelled = false;

    (async () => {
      try {
        const updatesById = {};
        for (const m of needsSync) {
          if (cancelled) break;
          const routeRes = await fetchRouteOSRM(baseLat, baseLon, Number(m.lat), Number(m.lon));
          if (cancelled) break;

          const veh = vehicles.find((v) => v.id === m.vehicleId);
          const autonomy = veh ? veh.autonomyKmPerLiter : settings?.defaultAutonomy || 12;
          const fuelRes = calculateFuelEstimate({
            distanceKm: routeRes.distanceKm,
            totalRoundTripKm: routeRes.totalRoundTripKm,
            roundTrip: m.isRoundTrip ?? true,
            autonomyKmPerLiter: autonomy,
            fuelPricePerLiter: settings?.fuelPricePerLiter || 6.45,
          });
          const arrival = calculateArrivalTime(m.departureTime, routeRes.durationMinutes);

          updatesById[m.id] = {
            distanceKm: routeRes.distanceKm,
            returnDistanceKm: routeRes.returnDistanceKm,
            totalDistanceKm: routeRes.totalRoundTripKm,
            drivingDurationMinutes: routeRes.durationMinutes,
            roundTripDurationMinutes: routeRes.roundTripDurationMinutes,
            routeCoordinates: routeRes.coordinates || [],
            returnCoordinates: routeRes.returnCoordinates || [],
            estimatedFuelLiters: fuelRes.litersNeeded,
            estimatedFuelCost: fuelRes.estimatedCost,
            arrivalTimeEstimated: arrival !== '--:--' ? arrival : m.arrivalTimeEstimated,
            osrmBaseKey: baseKey,
          };
        }

        if (!cancelled && Object.keys(updatesById).length > 0) {
          setMissions((prev) =>
            prev.map((item) => (updatesById[item.id] ? { ...item, ...updatesById[item.id] } : item))
          );
        }
      } catch (err) {
        console.warn('Erro ao sincronizar rotas OSRM:', err);
      } finally {
        isSyncingRoutesRef.current = false;
      }
    })();

    return () => {
      cancelled = true;
      isSyncingRoutesRef.current = false;
    };
  }, [settings?.baseLocation?.lat, settings?.baseLocation?.lon, missions.length]);

  // Handlers de Missões
  const handleOpenNewMission = (coords = null) => {
    if (!canCreateMission || isMegaPrintOnlyUser) {
      alert('Seu nível de acesso atual (Usuário) permite apenas consulta operacional e acompanhamento de status. A criação de novas missões é reservada para Gestores e Administradores.');
      return;
    }
    setEditingMission(null);
    setInitialCoordsForNewMission(coords);
    setIsMissionModalOpen(true);
  };

  const handleLogout = () => {
    apiLogout().catch(() => { });
    logoutUser();
    setCurrentUser(null);
    try { sessionStorage.removeItem('gestormf_staff_gps_visible'); } catch { }
  };

  const handleEditMission = (mission) => {
    setEditingMission(mission);
    setInitialCoordsForNewMission(null);
    setIsMissionModalOpen(true);
  };

  const handleSaveMission = async (savedMission) => {
    try {
      const res = await apiSaveMission(savedMission);
      if (res && !res.success) {
        return res;
      }

      const updatedRecord = {
        ...savedMission,
        id: res?.id || savedMission.id,
        version: res?.version || (savedMission.version ? savedMission.version + 1 : 1),
        updatedAt: res?.updatedAt || new Date().toISOString()
      };

      setMissions((prev) => {
        const index = prev.findIndex((m) => m.id === updatedRecord.id);
        let list;
        if (index >= 0) {
          list = [...prev];
          list[index] = updatedRecord;
        } else {
          list = [updatedRecord, ...prev];
        }

        // Se for criação de missão recorrente com agendamentos adicionais retornados pelo servidor:
        if (res && Array.isArray(res.createdMissions) && res.createdMissions.length > 0) {
          const map = new Map(list.map((m) => [m.id, m]));
          res.createdMissions.forEach((cm) => {
            const normalizedChild = {
              ...updatedRecord,
              ...cm,
              id: cm.id,
              code: cm.code,
              date: cm.date,
              deliveryDeadlineDate: cm.deliveryDeadlineDate || cm.date,
              isRecurring: true,
              recurrenceId: res.recurrenceId || updatedRecord.recurrenceId,
              recurrenceDays: updatedRecord.recurrenceDays,
              version: 1,
            };
            map.set(cm.id, normalizedChild);
            if (knownMissionsRef.current) knownMissionsRef.current.add(cm.id);
          });
          list = Array.from(map.values());
        }

        // Se estiver editando e optou por atualizar todas as futuras da série:
        if (savedMission.updateSeries && savedMission.recurrenceId) {
          list = list.map((m) => {
            if (m.recurrenceId === savedMission.recurrenceId && m.date > savedMission.date && m.id !== updatedRecord.id) {
              return {
                ...m,
                description: updatedRecord.description,
                locationName: updatedRecord.locationName,
                address: updatedRecord.address,
                lat: updatedRecord.lat,
                lon: updatedRecord.lon,
                departureTime: updatedRecord.departureTime,
                arrivalTimeEstimated: updatedRecord.arrivalTimeEstimated,
                returnTimeEstimated: updatedRecord.returnTimeEstimated,
                eventStartTime: updatedRecord.eventStartTime,
                antecedenceMinutes: updatedRecord.antecedenceMinutes,
                suggestedDepartureTime: updatedRecord.suggestedDepartureTime,
                vehicleId: updatedRecord.vehicleId,
                vehicleNameDisplay: updatedRecord.vehicleNameDisplay,
                vehicleAllocations: updatedRecord.vehicleAllocations,
                driverId: updatedRecord.driverId,
                driverName: updatedRecord.driverName,
                teamIds: updatedRecord.teamIds,
                teamNamesDisplay: updatedRecord.teamNamesDisplay,
                editorId: updatedRecord.editorId,
                editorName: updatedRecord.editorName,
                editorIds: updatedRecord.editorIds,
                editorNamesDisplay: updatedRecord.editorNamesDisplay,
                deliveryDeadlineTime: updatedRecord.deliveryDeadlineTime,
                distanceKm: updatedRecord.distanceKm,
                totalDistanceKm: updatedRecord.totalDistanceKm,
                drivingDurationMinutes: updatedRecord.drivingDurationMinutes,
                roundTripDurationMinutes: updatedRecord.roundTripDurationMinutes,
                estimatedFuelLiters: updatedRecord.estimatedFuelLiters,
                estimatedFuelCost: updatedRecord.estimatedFuelCost,
                routeCoordinates: updatedRecord.routeCoordinates,
                returnCoordinates: updatedRecord.returnCoordinates,
                notes: updatedRecord.notes,
                version: (m.version || 1) + 1,
                updatedAt: new Date().toISOString()
              };
            }
            return m;
          });
        }

        return list;
      });
      setSelectedMissionId(updatedRecord.id);

      // Marca imediatamente nos conhecidos para que o próprio usuário que salvou a missão não receba alerta de "Nova Missão Atribuída"
      if (knownMissionsRef.current) {
        knownMissionsRef.current.add(updatedRecord.id);
      }

      // Adiciona imediatamente a notificação da nova missão à Central de Notificações
      if (!editingMission) {
        const destStr = updatedRecord.locationName || updatedRecord.address || 'Local Definido';
        const timeStr = updatedRecord.departureTime ? `Saída às ${updatedRecord.departureTime}` : 'Hoje';
        const newNotifItem = {
          id: `notif-${updatedRecord.id}-${Date.now()}`,
          title: `📅 Nova Missão Cadastrada: #${updatedRecord.code || ''}`,
          message: `${updatedRecord.description} • ${destStr} • ${timeStr}`,
          details: `Viatura: ${updatedRecord.vehicleNameDisplay || 'Mega'} • Equipe: ${updatedRecord.teamNamesDisplay || '--'}`,
          timestamp: Date.now(),
          type: 'mission',
          missionId: updatedRecord.id,
          read: false,
        };
        setNotifications((prev) => [newNotifItem, ...prev.filter((n) => n.missionId !== updatedRecord.id)]);
        playNotificationSound();
      }

      // Notificações Push & Central de Notificações (APENAS para quem faz parte da missão)
      const isUserAssigned = isUserInMission(updatedRecord, currentUser);
      const isAssignedEditor = (updatedRecord.editorIds || []).some(
        (id) => String(id) === String(currentUser?.id) || String(id) === String(currentUser?.memberId)
      ) || (updatedRecord.editorName && updatedRecord.editorName.toLowerCase() === (currentUser?.name || '').toLowerCase());

      const historyArr = Array.isArray(updatedRecord.editionHistory) ? updatedRecord.editionHistory : [];
      const lastHistoryItem = historyArr.length > 0 ? historyArr[historyArr.length - 1] : null;

      if (lastHistoryItem && lastHistoryItem.type === 'MESSAGE') {
        const notifId = `msg-${lastHistoryItem.id || Date.now()}`;
        const notifItem = {
          id: notifId,
          title: `💬 Nova Mensagem na Missão #${updatedRecord.code || ''}`,
          description: `${lastHistoryItem.user}: "${lastHistoryItem.description}"`,
          message: `${lastHistoryItem.user}: "${lastHistoryItem.description}"`,
          timestamp: Date.now(),
          read: false,
          missionId: updatedRecord.id,
          type: 'mission',
        };
        setNotifications((prev) => [notifItem, ...prev]);
        sendPushNotification(`💬 Mensagem: #${updatedRecord.code || ''}`, {
          body: `${lastHistoryItem.user}: "${lastHistoryItem.description}"`,
          data: { missionId: updatedRecord.id },
        });
        playNotificationSound();
      } else if (lastHistoryItem && lastHistoryItem.type === 'APPROVED') {
        const notifId = `appr-${lastHistoryItem.id || Date.now()}`;
        const notifItem = {
          id: notifId,
          title: `⭐ Missão Finalizada & Aprovada: #${updatedRecord.code || ''}`,
          description: `A pós-produção da pauta "${updatedRecord.description}" foi aprovada e finalizada pela gestão.`,
          message: `A pós-produção da pauta "${updatedRecord.description}" foi aprovada e finalizada.`,
          timestamp: Date.now(),
          read: false,
          missionId: updatedRecord.id,
          type: 'mission',
        };
        setNotifications((prev) => [notifItem, ...prev]);
        sendPushNotification(`⭐ Missão Finalizada & Aprovada!`, {
          body: `${updatedRecord.description} foi concluída com sucesso.`,
          data: { missionId: updatedRecord.id },
        });
        playNotificationSound();
      } else if (updatedRecord.reopenReason && isUserAssigned) {
        const notifId = `reopen-${updatedRecord.id}-${Date.now()}`;
        const notifItem = {
          id: notifId,
          title: `⚠️ Pauta Reaberta para Ajustes: #${updatedRecord.code || ''}`,
          description: `${updatedRecord.description} — Motivo: "${updatedRecord.reopenReason}". Missão em atraso para retrabalho.`,
          message: `${updatedRecord.description} — Motivo: "${updatedRecord.reopenReason}"`,
          timestamp: Date.now(),
          read: false,
          missionId: updatedRecord.id,
          type: 'mission',
        };
        setNotifications((prev) => {
          if (prev.some((n) => n.id === notifId)) return prev;
          return [notifItem, ...prev];
        });
        sendPushNotification(`⚠️ Pauta Reaberta para Ajustes!`, {
          body: `${updatedRecord.description} • Motivo: "${updatedRecord.reopenReason}"`,
          data: { missionId: updatedRecord.id },
        });
        playNotificationSound();
      } else if (
        savedMission.editionStatus === 'Edição Concluída' &&
        updatedRecord.editionDeliveryStatus &&
        updatedRecord.editionDeliveryStatus !== ''
      ) {
        const notifId = `comp-${savedMission.id}-${savedMission.editionDeliveryStatus}`;
        const notifItem = {
          id: notifId,
          title: `🎬 Edição Concluída (${savedMission.editionDeliveryStatus}): #${savedMission.code || ''}`,
          description: `${savedMission.description} finalizada por ${savedMission.editionCompletedBy || 'Editor'}.`,
          message: `${savedMission.description} finalizada por ${savedMission.editionCompletedBy || 'Editor'}.`,
          timestamp: Date.now(),
          read: false,
          missionId: savedMission.id,
          type: 'mission',
        };
        setNotifications((prev) => {
          if (prev.some((n) => n.id === notifId)) return prev;
          return [notifItem, ...prev];
        });
        sendPushNotification(`🎬 Edição Concluída (${savedMission.editionDeliveryStatus})!`, {
          body: `${savedMission.description} por ${savedMission.editionCompletedBy || 'Editor'}`,
          data: { missionId: savedMission.id },
        });
        playNotificationSound();
      } else if (savedMission.editorNamesDisplay && isAssignedEditor) {
        const notifId = `assign-${savedMission.id}`;
        const deadlineInfo = savedMission.deliveryDeadlineDate ? `Prazo: ${formatDateBR(savedMission.deliveryDeadlineDate)} às ${savedMission.deliveryDeadlineTime || '18:00'}` : '';
        const notifItem = {
          id: notifId,
          title: `🎬 Pauta para Edição: #${savedMission.code || ''}`,
          description: `${savedMission.description} — Editor: ${savedMission.editorNamesDisplay}. ${deadlineInfo}`,
          message: `${savedMission.description} — Editor: ${savedMission.editorNamesDisplay}. ${deadlineInfo}`,
          timestamp: Date.now(),
          read: false,
          missionId: savedMission.id,
          type: 'mission',
        };
        setNotifications((prev) => {
          if (prev.some((n) => n.id === notifId)) return prev;
          return [notifItem, ...prev];
        });
        sendPushNotification(`🎬 Nova Pauta para Edição!`, {
          body: `${savedMission.description} • ${deadlineInfo}`,
          data: { missionId: savedMission.id },
        });
        playNotificationSound();
      }

      return res || { success: true };
    } catch (e) {
      console.warn('Erro ao salvar missão na API:', e);
      return { success: false, error: e.message };
    }
  };

  const handleDeleteMission = async (missionId) => {
    const mis = missions.find((m) => m.id === missionId);
    if (!mis) return;

    let deleteSeries = false;
    if (mis.isRecurring || mis.recurrenceId) {
      const choice = await confirmDialog({
        title: '🔁 Excluir Missão Recorrente',
        message: `A missão "${mis.description}" (#${mis.code || ''}) faz parte de uma série recorrente (${mis.recurrenceDays || 'Semanal'}).`,
        description: 'Deseja excluir apenas esta ocorrência ou todas as futuras missões desta série?',
        confirmText: 'Excluir Toda a Série',
        cancelText: 'Excluir Apenas Esta',
        variant: 'danger',
      });
      deleteSeries = Boolean(choice);
    } else {
      const confirmed = await confirmDialog({
        title: 'Excluir Missão',
        message: `Tem certeza que deseja excluir a missão "${mis.description}"?`,
        description: 'O agendamento, rota viária e os registros de combustível desta missão serão removidos.',
        confirmText: 'Sim, Excluir',
        cancelText: 'Cancelar',
        variant: 'danger',
      });
      if (!confirmed) return;
    }

    try {
      const res = await apiDeleteMission(missionId, deleteSeries);
      if (res && res.success) {
        if (deleteSeries && mis.recurrenceId) {
          setMissions((prev) => prev.filter((m) => !(m.recurrenceId === mis.recurrenceId && m.date >= mis.date) && m.id !== missionId));
        } else {
          setMissions((prev) => prev.filter((m) => m.id !== missionId));
        }
        if (selectedMissionId === missionId) setSelectedMissionId(null);
      } else {
        await alertDialog({
          title: 'Erro ao Excluir',
          message: res?.error || 'Não foi possível excluir a missão.',
          variant: 'danger',
        });
      }
    } catch (err) {
      await alertDialog({
        title: 'Erro de Conexão',
        message: 'Falha ao conectar com o servidor para excluir a missão.',
        variant: 'danger',
      });
    }
  };

  const reloadServerMissions = async () => {
    try {
      const mRes = await apiGetMissions();
      if (mRes.success && Array.isArray(mRes.missions)) {
        const now = new Date();
        setMissions(
          mRes.missions.map((m) => {
            const normalized = normalizeMissionMultiEditors(m, members);
            return {
              ...normalized,
              missionStatus: computeMissionAutoStatus(normalized, now),
            };
          })
        );
      }
    } catch (e) {
      console.warn('Erro ao recarregar missões:', e);
    }
  };

  const handleUpdateMissionStatus = async (missionId, newStatus) => {
    const target = missions.find((m) => m.id === missionId);
    if (!target) return;
    const updated = { ...target, missionStatus: newStatus };
    try {
      const res = await apiSaveMission(updated);
      if (res && res.success) {
        setMissions((prev) =>
          prev.map((m) =>
            m.id === missionId
              ? { ...updated, version: res.version || (m.version ? m.version + 1 : 1) }
              : m
          )
        );
      } else if (res?.status === 409 || res?.conflict) {
        await reloadServerMissions();
        await alertDialog({
          title: 'Conflito de Concorrência',
          message: res.error || 'Esta missão foi alterada por outro usuário. Os dados mais recentes foram recarregados automaticamente.',
          variant: 'warning',
        });
      } else {
        await alertDialog({
          title: 'Erro ao Atualizar',
          message: res?.error || 'Não foi possível atualizar o status da missão.',
          variant: 'danger',
        });
      }
    } catch (e) {
      await alertDialog({
        title: 'Erro de Conexão',
        message: 'Falha de comunicação com o servidor ao atualizar status.',
        variant: 'danger',
      });
    }
  };

  const handleUpdateEditionStatus = async (missionId, newStatus) => {
    const target = missions.find((m) => m.id === missionId);
    if (!target) return;

    const isEditionDone =
      newStatus === 'Edição Concluída' ||
      newStatus === 'Entregue' ||
      newStatus === 'Entregue ao Cliente' ||
      newStatus === 'Não se aplica' ||
      newStatus === 'Não se aplica (Mega Print / Instalação)';

    let nextMissionStatus = target.missionStatus;
    if (
      target.missionStatus === 'Finalizada' ||
      target.missionStatus === 'Finalizado' ||
      target.missionStatus === 'Pendente'
    ) {
      nextMissionStatus = isEditionDone ? 'Finalizada' : 'Pendente';
    } else {
      nextMissionStatus = computeMissionAutoStatus({ ...target, editionStatus: newStatus }, new Date(), true);
    }

    const updated = { ...target, editionStatus: newStatus, missionStatus: nextMissionStatus };
    try {
      const res = await apiSaveMission(updated);
      if (res && res.success) {
        setMissions((prev) =>
          prev.map((m) =>
            m.id === missionId
              ? { ...updated, version: res.version || (m.version ? m.version + 1 : 1) }
              : m
          )
        );
      } else if (res?.status === 409 || res?.conflict) {
        await reloadServerMissions();
        await alertDialog({
          title: 'Conflito de Concorrência',
          message: res.error || 'Esta missão foi alterada por outro usuário. Os dados mais recentes foram recarregados automaticamente.',
          variant: 'warning',
        });
      } else {
        await alertDialog({
          title: 'Erro ao Atualizar',
          message: res?.error || 'Não foi possível atualizar o status de pós-produção.',
          variant: 'danger',
        });
      }
    } catch (e) {
      await alertDialog({
        title: 'Erro de Conexão',
        message: 'Falha de comunicação com o servidor ao atualizar pós-produção.',
        variant: 'danger',
      });
    }
  };

  // Handlers de Viaturas (P1-08: Confirmação síncrona com tratamento de erro e rollback)
  const handleAddVehicle = async (newVeh) => {
    try {
      const res = await apiSaveVehicle(newVeh);
      if (!res.success) {
        await alertDialog({
          title: 'Erro ao Salvar Viatura',
          message: res.error || 'Falha ao salvar viatura no servidor.',
          variant: 'danger',
        });
        return false;
      }
      const saved = { ...newVeh, id: res.id || newVeh.id };
      setVehicles((prev) => [...prev, saved]);
      return true;
    } catch (e) {
      await alertDialog({
        title: 'Erro de Conexão',
        message: 'Falha ao conectar com o servidor para salvar a viatura.',
        variant: 'danger',
      });
      return false;
    }
  };

  const handleUpdateVehicle = async (updatedVeh) => {
    const previous = vehicles;
    try {
      const res = await apiSaveVehicle(updatedVeh);
      if (!res.success) {
        await alertDialog({
          title: 'Erro ao Atualizar Viatura',
          message: res.error || 'Falha ao atualizar dados da viatura no servidor.',
          variant: 'danger',
        });
        return false;
      }
      setVehicles((prev) => prev.map((v) => (v.id === updatedVeh.id ? updatedVeh : v)));
      return true;
    } catch (e) {
      setVehicles(previous);
      await alertDialog({
        title: 'Erro de Conexão',
        message: 'Falha de rede ao atualizar viatura.',
        variant: 'danger',
      });
      return false;
    }
  };

  const handleDeleteVehicle = async (vehId) => {
    const targetVeh = vehicles.find((v) => v.id === vehId);
    const label = targetVeh ? `${targetVeh.name} (${targetVeh.plate})` : 'esta viatura';
    const confirmed = await confirmDialog({
      title: 'Remover Viatura da Frota Ativa',
      message: `Tem certeza que deseja remover ${label} da frota ativa?`,
      description: 'A viatura deixará de aparecer na frota ativa e para novas missões, mas todos os registros das missões já finalizadas e seu histórico serão preservados no sistema.',
      confirmText: 'Sim, Remover da Frota',
      cancelText: 'Cancelar',
      variant: 'danger',
    });
    if (!confirmed) return false;

    const previous = vehicles;
    setVehicles((prev) => prev.filter((v) => v.id !== vehId));
    try {
      const res = await apiDeleteVehicle(vehId);
      if (!res.success) {
        setVehicles(previous);
        await alertDialog({
          title: 'Erro ao Remover Viatura',
          message: res.error || 'Falha ao remover viatura no servidor.',
          variant: 'danger',
        });
        return false;
      }

      // Garante snapshot no estado local das missões e mantém viatura no histórico de baixadas
      if (targetVeh) {
        const snapshotLabel = `${targetVeh.name} (${targetVeh.plate})`;
        setMissions((prevMissions) =>
          prevMissions.map((m) => {
            const hasDirect = m.vehicleId === vehId;
            const hasInAlloc =
              Array.isArray(m.vehicleAllocations) &&
              m.vehicleAllocations.some((a) => a && a.vehicleId === vehId);
            if (!hasDirect && !hasInAlloc) return m;

            const nextAllocs = Array.isArray(m.vehicleAllocations)
              ? m.vehicleAllocations.map((a) =>
                a && a.vehicleId === vehId
                  ? {
                    ...a,
                    vehicleName:
                      a.vehicleName && a.vehicleName !== 'Viatura'
                        ? a.vehicleName
                        : snapshotLabel,
                    fuelType: a.fuelType || targetVeh.fuelType,
                  }
                  : a
              )
              : m.vehicleAllocations;

            return {
              ...m,
              vehicleNameDisplay:
                m.vehicleNameDisplay &&
                  m.vehicleNameDisplay !== 'Viatura' &&
                  m.vehicleNameDisplay !== 'Não alocada'
                  ? m.vehicleNameDisplay
                  : snapshotLabel,
              vehicleAllocations: nextAllocs,
            };
          })
        );
      }

      if (res.archived) {
        const archObj =
          res.archivedVehicle ||
          (targetVeh
            ? {
              ...targetVeh,
              isArchived: true,
              status: 'Baixada',
              archivedAt: new Date().toISOString(),
            }
            : null);
        if (archObj) {
          setArchivedVehicles((prevArch) => [
            ...prevArch.filter((av) => av.id !== archObj.id),
            archObj,
          ]);
        }
      }
      return true;
    } catch (e) {
      setVehicles(previous);
      await alertDialog({
        title: 'Erro de Conexão',
        message: 'Falha ao conectar com o servidor para remover a viatura.',
        variant: 'danger',
      });
      return false;
    }
  };

  const handleAddFuelLog = async (vehicleId, fuelLog) => {
    let updatedTargetVeh = null;
    const previousVehicles = vehicles;

    setVehicles((prev) => {
      const nextVehicles = prev.map((v) => {
        if (String(v.id) === String(vehicleId)) {
          const logs = v.fuelLogs ? [...v.fuelLogs, fuelLog] : [fuelLog];
          const tempVeh = { ...v, fuelLogs: logs };
          const tel = computeVehicleFuelTelemetry(
            tempVeh,
            missions,
            settings?.fuelPricePerLiter || 6.45
          );

          updatedTargetVeh = {
            ...v,
            fuelLogs: logs,
            currentFuelPercent: tel.currentPercent,
            currentKm: fuelLog.km ? Math.max(v.currentKm || 0, fuelLog.km) : v.currentKm,
          };
          return updatedTargetVeh;
        }
        return v;
      });
      try {
        localStorage.setItem('gestormf_vehicles', JSON.stringify(nextVehicles));
      } catch (e) { }
      return nextVehicles;
    });

    // Persistência Imediata no MySQL (com fallback para salvamento completo da viatura)
    try {
      const res = await apiAddFuelLog({
        vehicleId,
        fuelLog,
        currentFuelPercent: updatedTargetVeh?.currentFuelPercent,
        currentKm: updatedTargetVeh?.currentKm,
      });
      if (!res.success) {
        if (updatedTargetVeh) {
          const resFull = await apiSaveVehicle(updatedTargetVeh);
          if (!resFull.success) {
            setVehicles(previousVehicles);
            await alertDialog({
              title: 'Erro ao Gravar Abastecimento',
              message: res.error || resFull.error || 'Não foi possível salvar o abastecimento no servidor.',
              variant: 'danger',
            });
            return false;
          }
        } else {
          setVehicles(previousVehicles);
          return false;
        }
      }
      return true;
    } catch (e) {
      if (updatedTargetVeh) {
        try {
          const resFull = await apiSaveVehicle(updatedTargetVeh);
          if (resFull.success) return true;
        } catch (e2) { }
      }
      setVehicles(previousVehicles);
      await alertDialog({
        title: 'Erro de Conexão',
        message: 'Falha ao salvar o abastecimento no servidor. Verifique sua conexão com a internet.',
        variant: 'danger',
      });
      return false;
    }
  };

  const handleDeleteFuelLog = async (vehicleId, fuelLogId) => {
    let updatedTargetVeh = null;
    const previousVehicles = vehicles;

    setVehicles((prev) =>
      prev.map((v) => {
        if (v.id === vehicleId) {
          updatedTargetVeh = {
            ...v,
            fuelLogs: (v.fuelLogs || []).filter((f) => f.id !== fuelLogId),
          };
          return updatedTargetVeh;
        }
        return v;
      })
    );

    try {
      const res = await apiDeleteFuelLog({ vehicleId, fuelLogId });
      if (!res.success) {
        if (updatedTargetVeh) {
          const resFull = await apiSaveVehicle(updatedTargetVeh);
          if (!resFull.success) {
            setVehicles(previousVehicles);
            await alertDialog({
              title: 'Erro ao Excluir Abastecimento',
              message: res.error || resFull.error || 'Falha ao excluir abastecimento no servidor.',
              variant: 'danger',
            });
            return false;
          }
        } else {
          setVehicles(previousVehicles);
          return false;
        }
      }
      return true;
    } catch (e) {
      if (updatedTargetVeh) {
        try {
          const resFull = await apiSaveVehicle(updatedTargetVeh);
          if (resFull.success) return true;
        } catch (e2) { }
      }
      setVehicles(previousVehicles);
      await alertDialog({
        title: 'Erro de Conexão',
        message: 'Falha ao excluir abastecimento no servidor.',
        variant: 'danger',
      });
      return false;
    }
  };

  // Handlers de Funções da Empresa
  const handleAddRole = async (newRole) => {
    const trimmed = newRole ? newRole.trim() : '';
    if (!trimmed || roles.includes(trimmed)) return;
    const nextRoles = [...roles, trimmed];
    setRoles(nextRoles);
    localStorage.setItem('gestormf_roles', JSON.stringify(nextRoles));
    try {
      await apiSaveSettings(settings, nextRoles);
    } catch (err) {
      console.warn('Erro ao salvar nova função no servidor:', err);
    }
  };

  const handleUpdateRole = async (oldRole, updatedRole) => {
    const trimmedOld = oldRole ? oldRole.trim() : '';
    const trimmedNew = updatedRole ? updatedRole.trim() : '';
    if (!trimmedNew || trimmedOld === trimmedNew) return;

    const nextRoles = roles.map((r) => (r === trimmedOld ? trimmedNew : r));
    setRoles(nextRoles);
    localStorage.setItem('gestormf_roles', JSON.stringify(nextRoles));

    // Atualiza colaboradores que tinham essa função como principal ou secundária
    const membersToUpdate = [];
    const nextMembers = members.map((m) => {
      let changed = false;
      let newRole = m.role;
      let newSecRoles = Array.isArray(m.secondaryRoles) ? [...m.secondaryRoles] : [];

      if (m.role === trimmedOld) {
        newRole = trimmedNew;
        changed = true;
      }
      if (newSecRoles.includes(trimmedOld)) {
        newSecRoles = newSecRoles.map((sr) => (sr === trimmedOld ? trimmedNew : sr));
        changed = true;
      }

      if (changed) {
        const updatedMember = { ...m, role: newRole, secondaryRoles: newSecRoles };
        membersToUpdate.push(updatedMember);
        return updatedMember;
      }
      return m;
    });

    setMembers(nextMembers);
    localStorage.setItem('gestormf_members', JSON.stringify(nextMembers));

    try {
      // 1. Salva a lista de funções atualizada no servidor MySQL
      await apiSaveSettings(settings, nextRoles);

      // 2. Atualiza todos os colaboradores afetados no banco de dados
      for (const m of membersToUpdate) {
        await apiSaveMember(m);
      }
    } catch (err) {
      console.warn('Erro ao persistir renomeação de funções no servidor:', err);
    }
  };

  const handleDeleteRole = async (roleToDelete) => {
    const trimmed = roleToDelete ? roleToDelete.trim() : '';
    const nextRoles = roles.filter((r) => r !== trimmed);
    setRoles(nextRoles);
    localStorage.setItem('gestormf_roles', JSON.stringify(nextRoles));
    try {
      await apiSaveSettings(settings, nextRoles);
    } catch (err) {
      console.warn('Erro ao remover função no servidor:', err);
    }
  };

  // Handlers de Membros (P1-08: Confirmação síncrona com tratamento de erro e rollback)
  const handleAddMember = async (newMem) => {
    try {
      const res = await apiSaveMember(newMem);
      if (!res.success) {
        await alertDialog({
          title: 'Erro ao Salvar Colaborador',
          message: res.error || 'Falha ao salvar colaborador no servidor.',
          variant: 'danger',
        });
        return false;
      }
      const saved = { ...newMem, id: res.id || newMem.id };
      setMembers((prev) => [...prev, saved]);
      return true;
    } catch (e) {
      await alertDialog({
        title: 'Erro de Conexão',
        message: 'Falha ao conectar com o servidor para salvar o colaborador.',
        variant: 'danger',
      });
      return false;
    }
  };

  const handleUpdateMember = async (updatedMem) => {
    const previous = members;
    // Atualização otimista imediata no estado e no cache local
    setMembers((prev) => {
      const next = prev.map((m) => (m.id === updatedMem.id ? updatedMem : m));
      localStorage.setItem('gestormf_members', JSON.stringify(next));
      return next;
    });

    try {
      const res = await apiSaveMember(updatedMem);
      if (!res.success) {
        // Fallback resiliente: se falhou por privilégio mas tem alteração de disponibilidade, salva pela rota específica
        if (updatedMem.extraHoursAvailability) {
          const availRes = await apiUpdateExtraHoursAvailability(updatedMem.extraHoursAvailability, updatedMem.id);
          if (availRes && availRes.success) return true;
        }
        setMembers(previous);
        localStorage.setItem('gestormf_members', JSON.stringify(previous));
        await alertDialog({
          title: 'Erro ao Atualizar Colaborador',
          message: res.error || 'Falha ao atualizar dados do colaborador no servidor.',
          variant: 'danger',
        });
        return false;
      }
      return true;
    } catch (e) {
      if (updatedMem.extraHoursAvailability) {
        try {
          const availRes = await apiUpdateExtraHoursAvailability(updatedMem.extraHoursAvailability, updatedMem.id);
          if (availRes && availRes.success) return true;
        } catch (_) { }
      }
      setMembers(previous);
      localStorage.setItem('gestormf_members', JSON.stringify(previous));
      await alertDialog({
        title: 'Erro de Conexão',
        message: 'Falha de rede ao atualizar dados do colaborador.',
        variant: 'danger',
      });
      return false;
    }
  };

  const handleUpdateMemberAvailability = async (memberId, availability) => {
    // Atualização otimista imediata em todos os colaboradores correspondentes
    setMembers((prev) => {
      const next = prev.map((m) => {
        const isMatch = m.id === memberId ||
          (currentUser && (m.userId === currentUser.id || (m.name && m.name.trim().toLowerCase() === currentUser.name?.trim().toLowerCase())));
        return isMatch ? { ...m, extraHoursAvailability: availability } : m;
      });
      localStorage.setItem('gestormf_members', JSON.stringify(next));
      return next;
    });

    try {
      const res = await apiUpdateExtraHoursAvailability(availability, memberId);
      return res;
    } catch (err) {
      console.warn('Erro ao persistir disponibilidade de horas extras:', err);
      return { success: false, error: err.message };
    }
  };

  const handleDeleteMember = async (memId, skipConfirm = false) => {
    if (!skipConfirm) {
      const confirmed = await confirmDialog({
        title: 'Excluir Colaborador',
        message: 'Tem certeza que deseja remover este colaborador permanentemente?',
        description: 'O colaborador e seu acesso ao sistema serão removidos.',
        confirmText: 'Sim, Remover',
        cancelText: 'Cancelar',
        variant: 'danger',
      });
      if (!confirmed) return false;
    }

    const targetMember = members.find((m) => m.id === memId);
    const previous = members;
    setMembers((prev) => prev.filter((m) => m.id !== memId));
    try {
      const res = await apiDeleteMember(memId);
      if (!res.success) {
        setMembers(previous);
        await alertDialog({
          title: 'Erro ao Remover Colaborador',
          message: res.error || 'Falha ao excluir colaborador no servidor.',
          variant: 'danger',
        });
        return false;
      }
      removeMemberAccount(memId, targetMember?.name || '', targetMember?.userId || '');
      return true;
    } catch (e) {
      setMembers(previous);
      await alertDialog({
        title: 'Erro de Conexão',
        message: 'Falha de rede ao remover colaborador.',
        variant: 'danger',
      });
      return false;
    }
  };

  const handleUpdatePixKey = async (memberId, newPixKey) => {
    const trimmed = (newPixKey || '').trim();
    setMembers((prev) => {
      const next = prev.map((m) => (m.id === memberId ? { ...m, pixKey: trimmed } : m));
      localStorage.setItem('gestormf_members', JSON.stringify(next));
      return next;
    });

    if (currentUser) {
      const updatedCur = { ...currentUser, pixKey: trimmed };
      setCurrentUser(updatedCur);
      setStoredCurrentUser(updatedCur);
    }

    try {
      await apiUpdatePixKey(trimmed);
    } catch (err) {
      console.warn('Erro ao sincronizar Chave PIX com o backend:', err);
    }
  };

  // Reset e Backup
  const handleResetDemoData = () => {
    setSettings(DEFAULT_SETTINGS);
    setVehicles([]);
    setArchivedVehicles([]);
    setMembers([]);
    setMissions([]);
    setSelectedMissionId(null);
    localStorage.setItem('gestormf_vehicles', JSON.stringify([]));
    localStorage.setItem('gestormf_archived_vehicles', JSON.stringify([]));
    localStorage.setItem('gestormf_members', JSON.stringify([]));
    localStorage.setItem('gestormf_missions', JSON.stringify([]));
    localStorage.setItem('gestormf_settings', JSON.stringify(DEFAULT_SETTINGS));
  };

  const handleClearMissions = () => {
    setMissions([]);
    setSelectedMissionId(null);
    localStorage.setItem('gestormf_missions', JSON.stringify([]));
  };

  const handleImportData = (data) => {
    if (data.settings) setSettings(data.settings);
    if (data.vehicles) {
      setVehicles(data.vehicles.filter((v) => !v.isArchived && !v.is_archived));
      setArchivedVehicles(data.vehicles.filter((v) => v.isArchived || v.is_archived));
    }
    if (data.archivedVehicles) setArchivedVehicles(data.archivedVehicles);
    if (data.members) setMembers(data.members);
    if (data.missions) setMissions(data.missions);
  };

  // Filtros de Missões na aba Mapa & Frotas
  // Por padrão ('ativas'), exibe apenas missões Agendadas, Em Preparo e Em Execução (oculta Finalizadas)
  const isMissionAgendada = (m) => !m.missionStatus || m.missionStatus === 'Agendada';
  const isMissionEmAndamento = (m) =>
    m.missionStatus === 'Em Execução' ||
    m.missionStatus === 'Em Preparo' ||
    m.missionStatus === 'Saiu' ||
    m.missionStatus === 'Em Deslocamento';
  const isMissionFinalizada = (m) => {
    if (!m) return false;
    const s = (m.missionStatus || '').toLowerCase();
    return s === 'finalizada' || s === 'finalizado' || s === 'concluída' || s === 'concluida';
  };
  const isMissionPendente = (m) => {
    if (!m) return false;
    const s = (m.missionStatus || '').trim().toLowerCase();
    return s === 'pendente' || s === 'pendente (pós-prod.)' || s === 'pós-produção' || s === 'pos-producao';
  };
  // 'Ativas' inclui apenas missões ativas em campo (Em Andamento e Agendadas; exclui Pendentes de Pós-Produção, Finalizadas e Canceladas)
  const isMissionAtiva = (m) => !isMissionFinalizada(m) && !isMissionPendente(m) && m.missionStatus !== 'Cancelada';

  const countAtivas = missions.filter(isMissionAtiva).length;
  const countAgendadas = missions.filter(isMissionAgendada).length;
  const countAndamento = missions.filter(isMissionEmAndamento).length;
  const countPendentes = missions.filter(isMissionPendente).length;
  const countFinalizadas = missions.filter(isMissionFinalizada).length;

  const filteredMapMissions = useMemo(() => {
    const list = missions.filter((m) => {
      if (mapMissionFilter === 'agendadas') return isMissionAgendada(m);
      if (mapMissionFilter === 'andamento') return isMissionEmAndamento(m);
      if (isAdminUser && mapMissionFilter === 'pendentes') return isMissionPendente(m);
      if (isAdminUser && mapMissionFilter === 'finalizadas') return isMissionFinalizada(m);
      // Padrão ('ativas'): mostra apenas missões ativas em campo (Agendadas, Em Preparo e Em Execução)
      return isMissionAtiva(m);
    });

    // Ordenação estrita por prioridade de status
    return sortMissionsByStatusPriority(list);
  }, [missions, mapMissionFilter, isAdminUser]);

  // Totais rápidos para métricas (baseados na listagem visível)
  const totalKmScheduled = filteredMapMissions.reduce(
    (acc, m) => acc + getMissionTotalKm(m),
    0
  );
  const totalFuelCostScheduled = filteredMapMissions.reduce(
    (acc, m) => acc + (parseFloat(m.estimatedFuelCost) || 0),
    0
  );

  // Detecta viaturas em reserva crítica de combustível (<= 10% do tanque)
  const reserveAlertVehicles = vehicles
    .map((v) => ({
      vehicle: v,
      telemetry: computeVehicleFuelTelemetry(v, missions, settings?.fuelPricePerLiter || 6.45),
    }))
    .filter((item) => item.telemetry.isReserveAlert);

  // Sincroniza alertas de combustível da frota na Central de Notificações
  // REGRA DO USUÁRIO: NUNCA repete avisos de combustível já informados, e nunca exibe para colaboradores Mega Print.
  useEffect(() => {
    if (!isMegaPrintOnlyUser && reserveAlertVehicles.length > 0) {
      setNotifications((prev) => {
        const newAlerts = [];
        reserveAlertVehicles.forEach((item) => {
          const v = item.vehicle;
          const tel = item.telemetry || {};
          const currentLiters = tel.currentLiters ?? tel.fuelLiters ?? 0;
          const currentPercent = tel.currentPercent ?? tel.currentFuelPercent ?? 0;
          const isElec = isElectricVehicle(v);
          const unit = isElec ? 'kWh' : 'L';

          // Se já existe qualquer notificação para este veículo (mesmo que já lida), NÃO cria outra!
          const alreadyExists = prev.some(
            (n) => n.type === 'fuel' && n.vehicleId === v.id
          );

          if (!alreadyExists) {
            newAlerts.push({
              id: `fuel-res-${v.id}`,
              title: isElec ? `⚡ Bateria Baixa (${v.name})` : `⚠️ Reserva de Combustível (${v.name})`,
              message: `Viatura ${v.name} (${v.plate}) está com apenas ${Number(currentLiters).toFixed(1)} ${unit} (${Number(currentPercent).toFixed(0)}%).`,
              details: isElec ? 'Recarga imediata da bateria recomendada.' : 'Abastecimento imediato recomendado.',
              timestamp: Date.now(),
              type: 'fuel',
              vehicleId: v.id,
              read: false,
              isResolved: false,
            });
          }
        });
        return newAlerts.length > 0 ? [...newAlerts, ...prev] : prev;
      });
    }
  }, [reserveAlertVehicles, isMegaPrintOnlyUser]);

  // Atualização dinâmica de status: Quando o veículo é abastecido ou a missão é concluída,
  // marca a notificação como resolvida e atualiza a mensagem liberando a exclusão!
  useEffect(() => {
    setNotifications((prev) => {
      let changed = false;
      const next = prev.map((n) => {
        // Veículo abastecido ou recarregado
        if (n.type === 'fuel' && n.vehicleId) {
          const v = vehicles.find((veh) => veh.id === n.vehicleId);
          if (v) {
            const tel = computeVehicleFuelTelemetry(v, missions, settings?.fuelPricePerLiter || 6.45);
            if (!tel.isReserveAlert && !n.isResolved) {
              changed = true;
              const isElec = isElectricVehicle(v);
              const unit = isElec ? 'kWh' : 'L';
              return {
                ...n,
                isResolved: true,
                details: `✅ Viatura ${isElec ? 'recarregada' : 'abastecida'} (${tel.currentPercent}% • ${tel.currentLiters}${unit}). Notificação liberada para exclusão.`,
              };
            }
          }
        }
        // Missão concluída
        if (n.type === 'mission' && n.missionId) {
          const m = missions.find((mis) => mis.id === n.missionId);
          if (m) {
            const isDone =
              m.missionStatus === 'Finalizado' ||
              m.missionStatus === 'Finalizada' ||
              m.missionStatus === 'Concluída' ||
              m.editionStatus === 'Edição Concluída' ||
              m.editionStatus === 'Entregue';
            if (isDone && !n.isResolved) {
              changed = true;
              return {
                ...n,
                isResolved: true,
                details: `✅ Missão finalizada (#${m.code || ''}). Notificação liberada para exclusão.`,
              };
            }
          }
        }
        return n;
      });
      return changed ? next : prev;
    });
  }, [vehicles, missions, settings]);

  // Inicialização inteligente única na primeira execução (apenas para missões atribuídas ao usuário MegaFilmes)
  const hasCheckedSeedNotifsRef = useRef(false);
  useEffect(() => {
    const alreadySeeded = localStorage.getItem('gestormf_notifs_seeded_v1');
    if (!isMegaPrintOnlyUser && !hasCheckedSeedNotifsRef.current && !alreadySeeded && missions.length > 0 && currentUser) {
      hasCheckedSeedNotifsRef.current = true;
      localStorage.setItem('gestormf_notifs_seeded_v1', 'true');
      setNotifications((prev) => {
        if (prev.length > 0) return prev;
        const myMissions = missions.filter((m) => isUserInMission(m, currentUser));
        return myMissions.slice(0, 3).map((m) => ({
          id: `seed-${m.id}`,
          title: `🎯 Missão: ${m.description}`,
          message: `${m.locationName || m.address || 'Local Definido'} • Saída: ${m.departureTime || '--'} (#${m.code || ''})`,
          details: `Viatura: ${m.vehicleNameDisplay || 'Mega'} • Status: ${m.missionStatus || 'Agendada'}`,
          timestamp: Date.now() - 1000 * 60 * 20,
          type: 'mission',
          missionId: m.id,
          read: false,
          isResolved: false,
        }));
      });
    }
  }, [missions, currentUser, isUserInMission, isMegaPrintOnlyUser]);

  // Solicitações de Horas Extras Pendentes para Administradores
  const pendingExtraHoursRequests = useMemo(() => {
    if (!isAdminUser) return [];
    const list = [];
    missions.forEach((m) => {
      const reqs = Array.isArray(m.extraHoursRequests) ? m.extraHoursRequests : [];
      reqs.forEach((r) => {
        if (r.status === 'PENDING') {
          list.push({
            ...r,
            missionId: m.id,
            missionTitle: m.description,
            missionCode: m.code,
          });
        }
      });
    });
    return list;
  }, [isAdminUser, missions]);

  const handleRespondExtraHours = async (missionId, requestId, decision, manualOverrideJustification = '') => {
    try {
      const res = await apiRespondExtraHours({ missionId, requestId, decision, manualOverrideJustification });
      if (res.success) {
        await alertDialog({
          title: decision === 'APPROVE' ? 'Hora Extra Aprovada' : 'Hora Extra Recusada',
          message: res.message || 'Status atualizado com sucesso.',
          variant: decision === 'APPROVE' ? 'success' : 'info',
        });
        reloadServerMissions();
      } else {
        await alertDialog({
          title: 'Erro',
          message: res.error || 'Não foi possível atualizar a solicitação.',
          variant: 'danger',
        });
      }
    } catch (err) {
      await alertDialog({
        title: 'Erro de Conexão',
        message: 'Falha ao processar solicitação de hora extra.',
        variant: 'danger',
      });
    }
  };

  const currentLogo = settings?.logoUrl || (theme === 'light' ? logoLight : logoDark);

  // Verificação pública de documentos via QR Code (acessível sem necessidade de login)
  const urlParams = new URLSearchParams(window.location.search);
  const verifyCode = urlParams.get('code') || urlParams.get('verify') || urlParams.get('doc');
  const verifyAuth = urlParams.get('auth') || urlParams.get('sig') || '';
  const isVerifierRoute = window.location.pathname.includes('/validar') || !!verifyCode;

  if (isVerifierRoute && verifyCode) {
    return <PublicDocumentVerifier code={verifyCode} auth={verifyAuth} />;
  }

  // Se nenhum usuário estiver logado, exibe a tela de login moderna com autenticação
  if (!currentUser) {
    return (
      <LoginScreen
        theme={theme}
        toggleTheme={toggleTheme}
        onLoginSuccess={(user) => {
          setStoredCurrentUser(user);
          setCurrentUser(user);
          try { sessionStorage.removeItem('gestormf_staff_gps_visible'); } catch { }
        }}
      />
    );
  }

  // Painel TV Dedicado da Fila de Produção Mega Print (nova aba limpa para TVs do salão de impressão/acabamento)
  const tvModeParam = urlParams.get('tv');
  const tvDashParam = urlParams.get('dashboard');
  if (tvModeParam === 'megaprint' || tvModeParam === 'megaprint-queue' || tvDashParam === 'megaprint-tv') {
    return <MegaPrintTvDashboard theme={theme} currentUser={currentUser} />;
  }

  // Painel TV de Serviços MegaFilmes (missões em campo, agenda, pós-produção e comercial)
  if (tvModeParam === 'megafilmes' || tvModeParam === 'megafilmes-services' || tvDashParam === 'megafilmes-tv') {
    return <MegaFilmesTvDashboard theme={theme} />;
  }

  const hasFuelAlert = reserveAlertVehicles.length > 0 && activeTab !== 'vehicles' && canManageFleetAndTeams;

  return (
    <div className={`app-container ${compactMode ? 'compact-mode' : ''} ${hasFuelAlert ? 'has-fuel-alert' : ''} ${!isMegaPrintOnlyUser && activeTab === 'map' ? 'is-map-tab' : ''} device-${deviceInfo.type}`}>
      {/* Barra de Navegação Superior Principal */}
      <header className="app-header">
        <div className="header-left">
          {/* Botão Menu Sanduíche para Celulares e Tablets */}
          {deviceInfo.type !== 'desktop' && (
            <button
              type="button"
              className="mobile-hamburger-btn"
              onClick={() => setIsMobileDrawerOpen(true)}
              title="Abrir Menu Lateral"
              aria-label="Abrir Menu de Navegação"
            >
              <Menu size={22} />
              {unreadNotificationsCount > 0 && (
                <span
                  className="mobile-hamburger-badge"
                  title={`${unreadNotificationsCount} notificações não lidas`}
                >
                  {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                </span>
              )}
            </button>
          )}

          <div
            className="brand-badge-box"
            onClick={() => setActiveTab(isMegaPrintOnlyUser ? 'megaprint' : 'map')}
            title={isMegaPrintOnlyUser ? 'Ir para Mega Print (Fila de Produção)' : 'Ir para Mapa & Frotas'}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                setActiveTab(isMegaPrintOnlyUser ? 'megaprint' : 'map');
              }
            }}
            style={{ cursor: 'pointer' }}
          >
            <img
              src={currentLogo}
              alt={isMegaPrintOnlyUser ? 'Mega Print - Ir para Central Comercial' : 'Mega Gestão - Ir para Mapa & Frotas'}
              className="brand-logo-img"
            />
          </div>
        </div>

        {/* Abas Principais (Menu Moderno para Telas Maiores) */}
        <nav className="nav-tabs-container" aria-label="Menu principal">
          {isMegaPrintOnlyUser ? (
            <>
              <button
                className={`tab-btn tab-btn-mp-sub ${activeTab === 'megaprint' && megaPrintSubTab === 'queue' ? 'active' : ''}`}
                onClick={() => { setActiveTab('megaprint'); setMegaPrintSubTab('queue'); }}
                title="Fila de Produção e Acompanhamento de Serviços"
              >
                <span className="tab-icon-box">
                  <Flame size={15} />
                </span>
                <span className="tab-label">Fila de Produção</span>
                <span className="tab-badge">{megaPrintSnapshot.activeQueueCount}</span>
              </button>

              <button
                className={`tab-btn tab-btn-mp-sub ${activeTab === 'megaprint' && megaPrintSubTab === 'quotes' ? 'active' : ''}`}
                onClick={() => { setActiveTab('megaprint'); setMegaPrintSubTab('quotes'); }}
                title="Gestão e Emissão de Orçamentos Mega Print"
              >
                <span className="tab-icon-box">
                  <FileText size={15} />
                </span>
                <span className="tab-label">Orçamentos</span>
                <span className="tab-badge">{megaPrintSnapshot.quotes.length}</span>
              </button>

              <button
                className={`tab-btn tab-btn-mp-sub ${activeTab === 'megaprint' && megaPrintSubTab === 'sales' ? 'active' : ''}`}
                onClick={() => { setActiveTab('megaprint'); setMegaPrintSubTab('sales'); }}
                title="Pedidos Aprovados, Vendas e Entrega"
              >
                <span className="tab-icon-box">
                  <ShoppingBag size={15} />
                </span>
                <span className="tab-label">Vendas &amp; Produção</span>
                <span className="tab-badge">{megaPrintSnapshot.sales.length}</span>
              </button>

              <div
                className="commercial-nav-dropdown-wrap"
                style={{ position: 'relative' }}
                ref={mpProductsNavRef}
              >
                <button
                  type="button"
                  className={`tab-btn tab-btn-mp-sub ${activeTab === 'megaprint' && (megaPrintSubTab === 'items' || megaPrintSubTab === 'stock' || megaPrintSubTab === 'restock') ? 'active' : ''}`}
                  onClick={() => setIsMpProductsNavOpen((v) => !v)}
                  title="Produtos & Serviços, Almoxarifado e Alertas de Reposição"
                >
                  <span className="tab-icon-box">
                    <Layers size={15} />
                  </span>
                  <span className="tab-label">
                    {megaPrintSubTab === 'stock'
                      ? 'Produtos • Estoque'
                      : megaPrintSubTab === 'restock'
                        ? 'Produtos • Reposição'
                        : 'Produtos & Serviços'}
                  </span>
                  <span className={`tab-badge ${megaPrintSnapshot.lowStockCount > 0 ? 'badge-danger-pulse' : ''}`}>
                    {megaPrintSnapshot.lowStockCount > 0
                      ? `🚨 ${megaPrintSnapshot.lowStockCount}`
                      : megaPrintSnapshot.items.length}
                  </span>
                  <ChevronDown size={12} style={{ marginLeft: 2, opacity: 0.8 }} />
                </button>

                {isMpProductsNavOpen && (
                  <div className="mp-products-submenu mp-top-header-submenu">
                    <button
                      type="button"
                      className={`mp-psub-item ${activeTab === 'megaprint' && megaPrintSubTab === 'items' ? 'active' : ''}`}
                      onClick={() => {
                        setActiveTab('megaprint');
                        setMegaPrintSubTab('items');
                        setIsMpProductsNavOpen(false);
                      }}
                    >
                      <Layers size={15} className="text-blue" />
                      <div>
                        <strong>Catálogo de Produtos &amp; Serviços</strong>
                        <small>Tabela comercial, m²/un e vínculos ({megaPrintSnapshot.items.length})</small>
                      </div>
                    </button>

                    <button
                      type="button"
                      className={`mp-psub-item ${activeTab === 'megaprint' && megaPrintSubTab === 'stock' ? 'active' : ''}`}
                      onClick={() => {
                        setActiveTab('megaprint');
                        setMegaPrintSubTab('stock');
                        setIsMpProductsNavOpen(false);
                      }}
                    >
                      <Package size={15} className="text-orange" />
                      <div>
                        <strong>Almoxarifado &amp; Estoque</strong>
                        <small>Insumos, canecas, lonas e estoque mínimo ({(megaPrintSnapshot.stock || []).length})</small>
                      </div>
                    </button>

                    <button
                      type="button"
                      className={`mp-psub-item ${activeTab === 'megaprint' && megaPrintSubTab === 'restock' ? 'active' : ''}`}
                      onClick={() => {
                        setActiveTab('megaprint');
                        setMegaPrintSubTab('restock');
                        setIsMpProductsNavOpen(false);
                      }}
                    >
                      <AlertTriangle
                        size={15}
                        style={{ color: megaPrintSnapshot.lowStockCount > 0 ? '#f87171' : '#34d399', flexShrink: 0 }}
                      />
                      <div>
                        <strong>Alertas &amp; Lista de Reposição</strong>
                        <small>
                          {megaPrintSnapshot.lowStockCount > 0
                            ? `${megaPrintSnapshot.lowStockCount} insumo(s) abaixo do mínimo p/ comprar`
                            : 'Lista de compras, prevenção e estoque em dia'}
                        </small>
                      </div>
                      {megaPrintSnapshot.lowStockCount > 0 ? (
                        <span className="mp-psub-alert-badge">🚨 {megaPrintSnapshot.lowStockCount}</span>
                      ) : (
                        <span className="mp-psub-ok-badge">Em dia</span>
                      )}
                    </button>
                  </div>
                )}
              </div>

              <button
                className={`tab-btn tab-btn-mp-sub ${activeTab === 'megaprint' && megaPrintSubTab === 'clients' ? 'active' : ''}`}
                onClick={() => { setActiveTab('megaprint'); setMegaPrintSubTab('clients'); }}
                title="Base de Clientes Mega Print"
              >
                <span className="tab-icon-box">
                  <Users size={15} />
                </span>
                <span className="tab-label">Clientes</span>
                <span className="tab-badge">{megaPrintSnapshot.clients.length}</span>
              </button>

              {canAccessMegaPrintReports && (
                <button
                  className={`tab-btn tab-btn-mp-sub ${activeTab === 'megaprint' && megaPrintSubTab === 'reports' ? 'active' : ''}`}
                  onClick={() => { setActiveTab('megaprint'); setMegaPrintSubTab('reports'); }}
                  title="Indicadores e Relatórios Comerciais"
                >
                  <span className="tab-icon-box">
                    <BarChart3 size={15} />
                  </span>
                  <span className="tab-label">Relatórios</span>
                  <span className="tab-badge tab-badge-bi">BI</span>
                </button>
              )}

              <button
                className={`tab-btn tab-btn-meu-espaco ${activeTab === 'me' ? 'active' : ''}`}
                onClick={() => setActiveTab('me')}
                title="Meu Espaço Mega Print: Gamificação CMYK, Financeiro e PIX"
              >
                <span className="tab-icon-box meu-espaco-icon-medallion">
                  <UserRound size={14} strokeWidth={2.3} />
                  <span className="meu-espaco-presence-dot" aria-hidden="true" />
                </span>
                <span className="tab-label">Meu Espaço</span>
              </button>
            </>
          ) : (
            <>
              <button
                className={`tab-btn ${activeTab === 'map' ? 'active' : ''}`}
                onClick={() => setActiveTab('map')}
              >
                <span className="tab-icon-box">
                  <Navigation size={15} />
                </span>
                <span className="tab-label">Mapa &amp; Frotas</span>
                <span className="tab-badge">{countAtivas}</span>
              </button>

              <button
                className={`tab-btn ${activeTab === 'board' ? 'active' : ''}`}
                onClick={() => setActiveTab('board')}
              >
                <span className="tab-icon-box">
                  <Table size={15} />
                </span>
                <span className="tab-label">Tabela de Serviço</span>
              </button>

              {/* Abas Estratégicas: Exclusivas para Gestores e Administradores */}
              {canManageFleetAndTeams && (
                <>
                  <button
                    className={`tab-btn ${activeTab === 'vehicles' ? 'active' : ''} ${reserveAlertVehicles.length > 0 ? 'tab-btn-reserve-alert' : ''
                      }`}
                    onClick={() => setActiveTab('vehicles')}
                  >
                    <span className="tab-icon-box">
                      <Car size={15} />
                    </span>
                    <span className="tab-label">Viaturas &amp; Combustível</span>
                    <span className={`tab-badge ${reserveAlertVehicles.length > 0 ? 'badge-danger-pulse' : ''}`}>
                      {reserveAlertVehicles.length > 0
                        ? `⚠️ ${reserveAlertVehicles.length}`
                        : vehicles.length}
                    </span>
                  </button>

                  <button
                    className={`tab-btn ${activeTab === 'teams' ? 'active' : ''}`}
                    onClick={() => setActiveTab('teams')}
                  >
                    <span className="tab-icon-box">
                      <Users size={15} />
                    </span>
                    <span className="tab-label">Equipes</span>
                    <span className="tab-badge">{members.length}</span>
                  </button>

                </>
              )}

              {/* Módulo de Aluguel no Menu Principal: Para Gestores fica avulso; para Administradores vai para dentro de "Comercial" */}
              {canManageRentals && !isAdminUser && (
                <button
                  className={`tab-btn tab-btn-rentals ${activeTab === 'rentals' ? 'active' : ''}`}
                  onClick={() => setActiveTab('rentals')}
                  title="Aluguel & Equipamentos: Gestão de Estoque e Locações Externas"
                >
                  <span className="tab-icon-box">
                    <Camera size={15} />
                  </span>
                  <span className="tab-label">Aluguéis</span>
                  <span className="tab-badge tab-badge-rentals">Acervo</span>
                </button>
              )}

              {/* Módulo Comercial: Para Admin exibe "Comercial" com seletor Mega Print / MegaFilmes / Aluguéis; para equipe Mega Print abre direto */}
              {canAccessMegaPrint && (
                isAdminUser ? (
                  <div className="commercial-nav-dropdown-wrap" ref={commercialMenuRef}>
                    <button
                      type="button"
                      className={`tab-btn tab-btn-megaprint ${(activeTab === 'megaprint' || activeTab === 'rentals') ? 'active' : ''} ${activeTab === 'megaprint' && commercialCompany === 'megafilmes' ? 'is-megafilmes-active' : ''}`}
                      onClick={() => setIsCommercialMenuOpen((v) => !v)}
                      title="Central Comercial: Escolha entre Mega Print, MegaFilmes ou Aluguéis"
                      aria-expanded={isCommercialMenuOpen}
                    >
                      <span className="tab-icon-box">
                        <Briefcase size={15} />
                      </span>
                      <span className="tab-label">Comercial</span>
                      <span className="tab-badge tab-badge-orange">Vendas</span>
                      <ChevronDown size={13} className={`commercial-nav-chevron ${isCommercialMenuOpen ? 'is-open' : ''}`} />
                    </button>

                    {isCommercialMenuOpen && (
                      <div className="commercial-chooser-menu" role="menu">
                        <div className="ccm-header">
                          <span>Escolha o Sistema Comercial</span>
                        </div>
                        <button
                          type="button"
                          className={`ccm-option is-print ${activeTab === 'megaprint' && commercialCompany === 'megaprint' ? 'is-selected' : ''}`}
                          onClick={() => handleOpenCommercialCompany('megaprint')}
                        >
                          <div className="ccm-opt-icon is-print">
                            <Printer size={17} />
                          </div>
                          <div className="ccm-opt-info">
                            <strong>Mega Print</strong>
                            <span>Comunicação Visual &amp; Gráfica</span>
                          </div>
                          {activeTab === 'megaprint' && commercialCompany === 'megaprint' && (
                            <span className="ccm-active-pill">Ativo</span>
                          )}
                        </button>

                        <button
                          type="button"
                          className={`ccm-option is-filmes ${activeTab === 'megaprint' && commercialCompany === 'megafilmes' ? 'is-selected' : ''}`}
                          onClick={() => handleOpenCommercialCompany('megafilmes')}
                        >
                          <div className="ccm-opt-icon is-filmes">
                            <Film size={17} />
                          </div>
                          <div className="ccm-opt-info">
                            <strong>MegaFilmes</strong>
                            <span>Audiovisual &amp; Produção</span>
                          </div>
                          {activeTab === 'megaprint' && commercialCompany === 'megafilmes' && (
                            <span className="ccm-active-pill is-filmes">Ativo</span>
                          )}
                        </button>

                        {canManageRentals && (
                          <button
                            type="button"
                            className={`ccm-option is-rentals ${activeTab === 'rentals' ? 'is-selected' : ''}`}
                            onClick={() => {
                              setActiveTab('rentals');
                              setIsCommercialMenuOpen(false);
                            }}
                          >
                            <div className="ccm-opt-icon is-rentals">
                              <Camera size={17} />
                            </div>
                            <div className="ccm-opt-info">
                              <strong>Aluguéis</strong>
                              <span>Acervo &amp; Locações Externas</span>
                            </div>
                            {activeTab === 'rentals' && (
                              <span className="ccm-active-pill is-rentals">Ativo</span>
                            )}
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <button
                    className={`tab-btn tab-btn-megaprint ${activeTab === 'megaprint' ? 'active' : ''}`}
                    onClick={() => setActiveTab('megaprint')}
                    title="Mega Print Comercial: Orçamentos, Vendas e Pedidos"
                  >
                    <span className="tab-icon-box">
                      <Printer size={15} />
                    </span>
                    <span className="tab-label">Mega Print</span>
                    <span className="tab-badge tab-badge-orange">Vendas</span>
                  </button>
                )
              )}

              {/* Se for COLABORADOR: Exibe Meu Espaço (Central ADM foi removida do menu superior) */}
              {!isAdminUser && (
                <button
                  className={`tab-btn tab-btn-meu-espaco ${activeTab === 'me' ? 'active' : ''}`}
                  onClick={() => setActiveTab('me')}
                  title="Meu Espaço Individual: Horas Extras, Diárias e Funções"
                >
                  <span className="tab-icon-box meu-espaco-icon-medallion">
                    <UserRound size={14} strokeWidth={2.3} />
                    <span className="meu-espaco-presence-dot" aria-hidden="true" />
                  </span>
                  <span className="tab-label">Meu Espaço</span>
                </button>
              )}
            </>
          )}
        </nav>

        {/* Ações Rápidas no Header */}
        <div className="header-right">
          {canCreateMission && !isMegaPrintOnlyUser && (
            <button
              type="button"
              className="btn-new-mission"
              onClick={() => handleOpenNewMission()}
              title="Cadastrar nova missão e escala operacional"
            >
              <span className="btn-new-mission-icon">
                <Plus size={14} strokeWidth={2.75} />
              </span>
              <span className="btn-new-mission-label">Nova Missão</span>
            </button>
          )}

          {/* Central de Notificações - No modo desktop fica no cabeçalho; no modo app/mobile fica dentro do menu */}
          <div className="notifications-header-wrapper" ref={notificationsRef}>
            {deviceInfo.type === 'desktop' && (
              <button
                type="button"
                className={`btn-notifications-header ${isNotificationsOpen ? 'is-open' : ''} ${unreadNotificationsCount > 0 ? 'has-unread' : ''}`}
                onClick={() => setIsNotificationsOpen((prev) => !prev)}
                title={unreadNotificationsCount > 0 ? `Central de Notificações (${unreadNotificationsCount} novas)` : 'Central de Notificações'}
                aria-label="Central de Notificações"
              >
                <Bell size={18} />
                {unreadNotificationsCount > 0 && (
                  <span className="notifications-badge-count">
                    {unreadNotificationsCount > 9 ? '9+' : unreadNotificationsCount}
                  </span>
                )}
              </button>
            )}

            {isNotificationsOpen && (
              <NotificationsCenter
                notifications={notifications}
                currentUser={currentUser}
                isMegaPrintOnly={isMegaPrintOnlyUser}
                assignedMissionIds={assignedMissionIds}
                onClose={() => setIsNotificationsOpen(false)}
                onMarkAsRead={handleMarkAsRead}
                onMarkAllAsRead={handleMarkAllAsRead}
                onClearAll={handleClearAllNotifications}
                onDeleteNotification={handleDeleteNotification}
                isNotificationLocked={isNotificationLocked}
                onSelectNotification={handleSelectNotification}
                canSendMessage={canSendMessage}
                onOpenSendMessage={() => {
                  setIsNotificationsOpen(false);
                  setIsSendMessageOpen(true);
                }}
              />
            )}
          </div>

          {/* Botão de Alternância de Tema (Modo Claro / Modo Escuro - Apenas Ícone) */}
          <button
            type="button"
            className={`theme-toggle-btn ${theme === 'light' ? 'is-light' : 'is-dark'}`}
            onClick={toggleTheme}
            title={theme === 'dark' ? 'Ativar Modo Claro' : 'Ativar Modo Escuro'}
            aria-label="Alternar entre modo claro e escuro"
          >
            {theme === 'dark' ? <Sun size={17} /> : <Moon size={17} />}
          </button>

          {canManageSettings && (
            <button
              className="btn-settings-header"
              onClick={() => setIsSettingsModalOpen(true)}
              title="Configurações da Base & Combustível"
            >
              <Settings size={18} />
            </button>
          )}

          {/* Menu do Usuário Autenticado com Avatar e Níveis */}
          <UserMenu
            currentUser={currentUser}
            isMegaPrintOnly={isMegaPrintOnlyUser}
            onLogout={handleLogout}
            onOpenAdmin={isAdminUser ? () => setActiveTab('admin') : null}
            onOpenSettings={() => setIsSettingsModalOpen(true)}
            onOpenProfile={() => setIsProfileModalOpen(true)}
            onOpenPermissions={() => setIsPermissionsModalOpen(true)}
            compactMode={compactMode}
            setCompactMode={handleSetCompactMode}
            soundAlerts={soundAlerts}
            setSoundAlerts={setSoundAlerts}
          />
        </div>
      </header>

      {/* Menu Sanduíche Lateral Deslizante (Drawer) para Celulares e Tablets */}
      {isMobileDrawerOpen && (
        <div className="mobile-drawer-overlay" onClick={() => setIsMobileDrawerOpen(false)}>
          <aside className="mobile-drawer-content" onClick={(e) => e.stopPropagation()}>
            <div className="md-header">
              <div className="md-user-info">
                <div className="md-avatar">
                  {currentUser?.avatar ? (
                    <img src={currentUser.avatar} alt={currentUser.name} />
                  ) : (
                    <span>{currentUser?.name?.slice(0, 2).toUpperCase() || 'US'}</span>
                  )}
                </div>
                <div className="md-user-text">
                  <strong className="md-name">{currentUser?.name}</strong>
                  <span className="md-email">{currentUser?.email}</span>
                  <div className="md-badges-row">
                    <span className={`md-role-badge role-badge-${userRole}`}>
                      {ROLE_CONFIG[userRole]?.label || (userRole === 'admin' ? 'Administrador' : userRole === 'manager' ? 'Gestor' : 'Usuário')}
                    </span>
                  </div>
                </div>
              </div>
              <button
                type="button"
                className="md-close-btn"
                onClick={() => setIsMobileDrawerOpen(false)}
                title="Fechar Menu"
              >
                <X size={20} />
              </button>
            </div>

            {/* Destaque para Central de Notificações no Menu do Modo App */}
            <div className="md-notif-highlight-section">
              <button
                type="button"
                className={`btn-md-notifications ${unreadNotificationsCount > 0 ? 'has-unread' : ''}`}
                onClick={() => {
                  setIsMobileDrawerOpen(false);
                  setIsNotificationsOpen(true);
                }}
              >
                <div className="md-notif-left">
                  <div className="md-notif-icon-box">
                    <Bell size={19} />
                    {unreadNotificationsCount > 0 && <span className="md-notif-pulse-dot" />}
                  </div>
                  <div className="md-notif-text">
                    <span className="md-notif-title">Notificações &amp; Avisos</span>
                    <span className="md-notif-sub">
                      {unreadNotificationsCount > 0
                        ? `${unreadNotificationsCount} aviso${unreadNotificationsCount > 1 ? 's' : ''} novo${unreadNotificationsCount > 1 ? 's' : ''} pendente${unreadNotificationsCount > 1 ? 's' : ''}`
                        : 'Nenhuma notificação nova'}
                    </span>
                  </div>
                </div>
                {unreadNotificationsCount > 0 ? (
                  <span className="md-notif-badge">{unreadNotificationsCount}</span>
                ) : (
                  <span className="md-notif-badge empty">0</span>
                )}
              </button>
            </div>

            <nav className="md-nav-links">
              {isMegaPrintOnlyUser ? (
                <>
                  <button
                    className={`md-nav-item ${activeTab === 'megaprint' && megaPrintSubTab === 'queue' ? 'active' : ''}`}
                    onClick={() => { setActiveTab('megaprint'); setMegaPrintSubTab('queue'); setIsMobileDrawerOpen(false); }}
                  >
                    <Flame size={18} />
                    <span>Fila de Produção</span>
                    <span className="md-nav-badge">{megaPrintSnapshot.activeQueueCount}</span>
                  </button>

                  <button
                    className={`md-nav-item ${activeTab === 'megaprint' && megaPrintSubTab === 'quotes' ? 'active' : ''}`}
                    onClick={() => { setActiveTab('megaprint'); setMegaPrintSubTab('quotes'); setIsMobileDrawerOpen(false); }}
                  >
                    <FileText size={18} />
                    <span>Orçamentos</span>
                    <span className="md-nav-badge">{megaPrintSnapshot.quotes.length}</span>
                  </button>

                  <button
                    className={`md-nav-item ${activeTab === 'megaprint' && megaPrintSubTab === 'sales' ? 'active' : ''}`}
                    onClick={() => { setActiveTab('megaprint'); setMegaPrintSubTab('sales'); setIsMobileDrawerOpen(false); }}
                  >
                    <ShoppingBag size={18} />
                    <span>Vendas &amp; Produção</span>
                    <span className="md-nav-badge">{megaPrintSnapshot.sales.length}</span>
                  </button>

                  <button
                    className={`md-nav-item ${activeTab === 'megaprint' && megaPrintSubTab === 'items' ? 'active' : ''}`}
                    onClick={() => { setActiveTab('megaprint'); setMegaPrintSubTab('items'); setIsMobileDrawerOpen(false); }}
                  >
                    <Layers size={18} />
                    <span>Produtos &amp; Serviços</span>
                    <span className="md-nav-badge">{megaPrintSnapshot.items.length}</span>
                  </button>

                  <button
                    className={`md-nav-item ${activeTab === 'megaprint' && megaPrintSubTab === 'stock' ? 'active' : ''}`}
                    onClick={() => { setActiveTab('megaprint'); setMegaPrintSubTab('stock'); setIsMobileDrawerOpen(false); }}
                  >
                    <Package size={18} />
                    <span>Almoxarifado &amp; Estoque</span>
                    <span className="md-nav-badge">{(megaPrintSnapshot.stock || []).length}</span>
                  </button>

                  <button
                    className={`md-nav-item ${activeTab === 'megaprint' && megaPrintSubTab === 'restock' ? 'active' : ''}`}
                    onClick={() => { setActiveTab('megaprint'); setMegaPrintSubTab('restock'); setIsMobileDrawerOpen(false); }}
                  >
                    <AlertTriangle size={18} />
                    <span>Alertas &amp; Reposição</span>
                    <span className="md-nav-badge">
                      {megaPrintSnapshot.lowStockCount > 0 ? `🚨 ${megaPrintSnapshot.lowStockCount}` : 'OK'}
                    </span>
                  </button>

                  <button
                    className={`md-nav-item ${activeTab === 'megaprint' && megaPrintSubTab === 'clients' ? 'active' : ''}`}
                    onClick={() => { setActiveTab('megaprint'); setMegaPrintSubTab('clients'); setIsMobileDrawerOpen(false); }}
                  >
                    <Users size={18} />
                    <span>Clientes</span>
                    <span className="md-nav-badge">{megaPrintSnapshot.clients.length}</span>
                  </button>

                  {canAccessMegaPrintReports && (
                    <button
                      className={`md-nav-item ${activeTab === 'megaprint' && megaPrintSubTab === 'reports' ? 'active' : ''}`}
                      onClick={() => { setActiveTab('megaprint'); setMegaPrintSubTab('reports'); setIsMobileDrawerOpen(false); }}
                    >
                      <BarChart3 size={18} />
                      <span>Relatórios BI</span>
                    </button>
                  )}

                  <button
                    className={`md-nav-item ${activeTab === 'me' ? 'active' : ''}`}
                    onClick={() => { setActiveTab('me'); setIsMobileDrawerOpen(false); }}
                  >
                    <UserRound size={18} />
                    <span>Meu Espaço (Mega Print)</span>
                  </button>
                </>
              ) : (
                <>
                  <button
                    className={`md-nav-item ${activeTab === 'map' ? 'active' : ''}`}
                    onClick={() => { setActiveTab('map'); setIsMobileDrawerOpen(false); }}
                  >
                    <Navigation size={18} />
                    <span>Mapa &amp; Frotas</span>
                    <span className="md-nav-badge">{countAtivas}</span>
                  </button>

                  <button
                    className={`md-nav-item ${activeTab === 'board' ? 'active' : ''}`}
                    onClick={() => { setActiveTab('board'); setIsMobileDrawerOpen(false); }}
                  >
                    <Table size={18} />
                    <span>Tabela de Serviço</span>
                    <span className="md-nav-badge">{missions.length}</span>
                  </button>

                  {canManageFleetAndTeams && (
                    <>
                      <button
                        className={`md-nav-item ${activeTab === 'vehicles' ? 'active' : ''}`}
                        onClick={() => { setActiveTab('vehicles'); setIsMobileDrawerOpen(false); }}
                      >
                        <Car size={18} />
                        <span>Viaturas &amp; Combustível</span>
                        {reserveAlertVehicles.length > 0 && (
                          <span className="md-nav-badge danger">⚠️ {reserveAlertVehicles.length}</span>
                        )}
                      </button>

                      <button
                        className={`md-nav-item ${activeTab === 'teams' ? 'active' : ''}`}
                        onClick={() => { setActiveTab('teams'); setIsMobileDrawerOpen(false); }}
                      >
                        <Users size={18} />
                        <span>Equipes &amp; Administradores</span>
                        <span className="md-nav-badge">{members.length}</span>
                      </button>
                    </>
                  )}

                  {canManageRentals && !isAdminUser && (
                    <button
                      className={`md-nav-item ${activeTab === 'rentals' ? 'active' : ''}`}
                      onClick={() => { setActiveTab('rentals'); setIsMobileDrawerOpen(false); }}
                    >
                      <Camera size={18} />
                      <span>Aluguel de Equipamentos</span>
                    </button>
                  )}

                  {canAccessMegaPrint && (
                    isAdminUser ? (
                      <>
                        <button
                          className={`md-nav-item ${activeTab === 'megaprint' && commercialCompany === 'megaprint' ? 'active' : ''}`}
                          onClick={() => { handleOpenCommercialCompany('megaprint'); setIsMobileDrawerOpen(false); }}
                        >
                          <Printer size={18} />
                          <span>Comercial • Mega Print</span>
                        </button>
                        <button
                          className={`md-nav-item ${activeTab === 'megaprint' && commercialCompany === 'megafilmes' ? 'active' : ''}`}
                          onClick={() => { handleOpenCommercialCompany('megafilmes'); setIsMobileDrawerOpen(false); }}
                        >
                          <Film size={18} />
                          <span>Comercial • MegaFilmes</span>
                        </button>
                        {canManageRentals && (
                          <button
                            className={`md-nav-item ${activeTab === 'rentals' ? 'active' : ''}`}
                            onClick={() => { setActiveTab('rentals'); setIsMobileDrawerOpen(false); }}
                          >
                            <Camera size={18} />
                            <span>Comercial • Aluguéis</span>
                          </button>
                        )}
                      </>
                    ) : (
                      <button
                        className={`md-nav-item ${activeTab === 'megaprint' ? 'active' : ''}`}
                        onClick={() => { setActiveTab('megaprint'); setIsMobileDrawerOpen(false); }}
                      >
                        <Printer size={18} />
                        <span>Mega Print (Vendas)</span>
                      </button>
                    )
                  )}

                  {isAdminUser ? (
                    <button
                      className={`md-nav-item ${activeTab === 'admin' ? 'active' : ''}`}
                      onClick={() => { setActiveTab('admin'); setIsMobileDrawerOpen(false); }}
                    >
                      <ShieldCheck size={18} />
                      <span>Central ADM</span>
                      {pendingExtraHoursRequests.length > 0 && (
                        <span className="md-nav-badge danger">⏱️ {pendingExtraHoursRequests.length}</span>
                      )}
                    </button>
                  ) : (
                    <button
                      className={`md-nav-item ${activeTab === 'me' ? 'active' : ''}`}
                      onClick={() => { setActiveTab('me'); setIsMobileDrawerOpen(false); }}
                    >
                      <UserRound size={18} />
                      <span>Meu Espaço (Colaborador)</span>
                    </button>
                  )}
                </>
              )}
            </nav>

            {canCreateMission && !isMegaPrintOnlyUser && (
              <div className="md-quick-action">
                <button
                  type="button"
                  className="btn-md-new-mission"
                  onClick={() => {
                    setIsMobileDrawerOpen(false);
                    handleOpenNewMission();
                  }}
                >
                  <Plus size={18} />
                  <span>Nova Missão</span>
                </button>
              </div>
            )}

            <div className="md-settings-section">
              <div className="md-section-label">Preferências &amp; Ajustes</div>

              <div className="md-toggle-item">
                <div className="md-toggle-left">
                  <Sliders size={16} />
                  <span>Modo Compacto</span>
                </div>
                <label className="custom-switch">
                  <input
                    type="checkbox"
                    checked={compactMode}
                    onChange={(e) => handleSetCompactMode(e.target.checked)}
                  />
                  <span className="slider round" />
                </label>
              </div>

              <div className="md-toggle-item">
                <div className="md-toggle-left">
                  <Bell size={16} />
                  <span>Alertas Sonoros</span>
                </div>
                <label className="custom-switch">
                  <input
                    type="checkbox"
                    checked={soundAlerts}
                    onChange={(e) => setSoundAlerts(e.target.checked)}
                  />
                  <span className="slider round" />
                </label>
              </div>

              <button
                type="button"
                className="md-action-item"
                onClick={() => {
                  setIsMobileDrawerOpen(false);
                  setIsNotificationsOpen(true);
                }}
              >
                <Bell size={16} />
                <span>Central de Notificações</span>
                {unreadNotificationsCount > 0 && (
                  <span
                    className="md-badge"
                    style={{
                      marginLeft: 'auto',
                      background: 'linear-gradient(135deg, #ef4444, #f97316)',
                      color: '#fff',
                      fontSize: '11px',
                      fontWeight: '800',
                      padding: '2px 8px',
                      borderRadius: '10px',
                    }}
                  >
                    {unreadNotificationsCount} nova{unreadNotificationsCount > 1 ? 's' : ''}
                  </span>
                )}
              </button>

              <button
                type="button"
                className="md-action-item"
                onClick={() => {
                  toggleTheme();
                }}
              >
                {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
                <span>Alternar para Modo {theme === 'dark' ? 'Claro' : 'Escuro'}</span>
              </button>

              <button
                type="button"
                className="md-action-item"
                onClick={() => {
                  setIsMobileDrawerOpen(false);
                  setIsProfileModalOpen(true);
                }}
              >
                <Shield size={16} />
                <span>Meu Perfil &amp; Senha</span>
              </button>

              {canManageSettings && (
                <button
                  type="button"
                  className="md-action-item"
                  onClick={() => {
                    setIsMobileDrawerOpen(false);
                    setIsSettingsModalOpen(true);
                  }}
                >
                  <Settings size={16} />
                  <span>Configurações da Base</span>
                </button>
              )}
            </div>

            <div className="md-footer">
              <button
                type="button"
                className="btn-md-logout"
                onClick={() => {
                  setIsMobileDrawerOpen(false);
                  handleLogout();
                }}
              >
                <LogOut size={16} />
                <span>Sair do Sistema</span>
              </button>
              <div className="md-version-caption" style={{ textAlign: 'center', marginTop: '0.85rem', fontSize: '0.78rem', color: '#64748b', letterSpacing: '0.02em', fontWeight: 500 }}>
                {SYSTEM_NAME} • Versão {SYSTEM_VERSION}
              </div>
            </div>
          </aside>
        </div>
      )}

      {/* ALERTA EM TEMPO REAL: NOVA MISSÃO ATRIBUÍDA */}
      {incomingMissionAlert && (
        <div className="incoming-mission-alert-banner">
          <div className="imab-left">
            <div className="imab-icon-pulse">
              <BellRing size={20} />
            </div>
            <div className="imab-text">
              <span className="imab-title">🚨 Nova Missão Atribuída a Você!</span>
              <span className="imab-desc">
                <strong>{incomingMissionAlert.description}</strong> • {formatDateBR(incomingMissionAlert.date)} • Saída: {incomingMissionAlert.departureTime || 'Hoje'} ({incomingMissionAlert.locationName || incomingMissionAlert.address || 'Local Definido'})
              </span>
            </div>
          </div>
          <div className="imab-actions">
            <button
              type="button"
              className="btn-imab-view"
              onClick={() => {
                setSelectedMissionId(incomingMissionAlert.id);
                setDetailMissionId(incomingMissionAlert.id);
                if (!isMegaPrintOnlyUser) {
                  setActiveTab('map');
                }
                setIncomingMissionAlert(null);
              }}
            >
              {isMegaPrintOnlyUser ? 'Ver Detalhes da Missão' : 'Abrir Detalhes'}
            </button>
            <button
              type="button"
              className="btn-imab-close"
              onClick={() => setIncomingMissionAlert(null)}
              title="Dispensar aviso"
            >
              <X size={16} />
            </button>
          </div>
        </div>
      )}

      {/* BANNER DE SOLICITAÇÃO DE PERMISSÃO DE NOTIFICAÇÃO NO CELULAR */}
      {notificationPermissionState === 'default' && !dismissNotificationPrompt && currentUser && (
        <div className="notification-permission-prompt">
          <div className="npp-left">
            <Bell size={18} className="npp-icon-anim" />
            <span>
              <strong>Ative as notificações no seu celular</strong> para receber pushs e avisos sonoros de novas missões instantaneamente!
            </span>
          </div>
          <div className="npp-actions">
            <button
              type="button"
              className="btn-npp-allow"
              onClick={async () => {
                const res = await requestNotificationPermission();
                setNotificationPermissionState(res);
              }}
            >
              Ativar Notificações 🔔
            </button>
            <button
              type="button"
              className="btn-npp-dismiss"
              onClick={() => setDismissNotificationPrompt(true)}
            >
              Depois
            </button>
          </div>
        </div>
      )}

      {/* AVISO GLOBAL DE RESERVA / BATERIA BAIXA (<= 10%) EM QUALQUER TELA (Apenas Gestor/Admin) */}
      {reserveAlertVehicles.length > 0 && activeTab !== 'vehicles' && canManageFleetAndTeams && (() => {
        const hasElecReserve = reserveAlertVehicles.some(({ vehicle: rv }) => isElectricVehicle(rv));
        const allElecReserve = reserveAlertVehicles.every(({ vehicle: rv }) => isElectricVehicle(rv));

        return (
          <div className="global-fuel-reserve-bar">
            <div className="gfr-left">
              <AlertCircle size={17} className="gfr-icon" />
              <span>
                <strong>
                  {allElecReserve
                    ? '⚡ ALERTA DE BATERIA BAIXA (≤ 10%):'
                    : hasElecReserve
                      ? '⚡🚨 ALERTA DE BATERIA / RESERVA CRÍTICA (≤ 10%):'
                      : '🚨 ALERTA DE RESERVA DE COMBUSTÍVEL (≤ 10%):'}
                </strong>{' '}
                {reserveAlertVehicles
                  .map(({ vehicle: rv, telemetry: rt }) => {
                    const unit = isElectricVehicle(rv) ? 'kWh' : 'L';
                    return `${rv.name} (${rv.plate}: ${rt.currentPercent}% • ${rt.currentLiters}${unit})`;
                  })
                  .join(' | ')}{' '}
                —{' '}
                <strong>
                  {allElecReserve
                    ? 'Recarga imediata da bateria necessária!'
                    : hasElecReserve
                      ? 'Recarga / Abastecimento imediato necessário!'
                      : 'Abastecimento imediato necessário!'}
                </strong>
              </span>
            </div>
            <button
              type="button"
              className="btn-gfr-action"
              onClick={() => setActiveTab('vehicles')}
            >
              {hasElecReserve ? <Zap size={14} /> : <Fuel size={14} />} Ir para{' '}
              {hasElecReserve ? 'Recarga / Frotas' : 'Abastecimento'}
            </button>
          </div>
        );
      })()}

      {/* Conteúdo Principal com Abas */}
      <main className="app-main-content">
        {/* ============================================================== */}
        {/* CABEÇALHO INTELIGENTE FIXO: SAUDAÇÃO, CLIMA & MISSÃO          */}
        {/* ============================================================== */}
        <div className="smart-header-sticky-wrapper">
          <SmartHeaderGreeting
            currentUser={currentUser}
            userRole={userRole}
            megaAvatarModel={settings?.megaAvatarModel || 'model1'}
            megaDockMode={megaDockMode}
            onWakeMegaFromHeader={handleWakeMegaFromHeader}
            missions={missions}
            members={members}
            vehicles={vehicles}
            baseLocation={settings.baseLocation}
            countAtivas={countAtivas}
            pendingExtraHoursRequests={pendingExtraHoursRequests}
            activeTab={activeTab}
            onNavigateTab={(tab) => setActiveTab(tab)}
            onNewMission={canManageFleetAndTeams ? () => handleOpenNewMission() : null}
            onOpenDetailMission={(m) => setDetailMissionId(typeof m === 'object' ? m.id : m)}
            isMegaPrintOnly={isMegaPrintOnlyUser}
            onOpenQuickSale={isMegaPrintOnlyUser ? handleOpenQuickSale : null}
            megaPrintStats={{
              activeQueueCount: megaPrintSnapshot.activeQueueCount,
              quotesCount: megaPrintSnapshot.quotes.length
            }}
          />
        </div>

        {/* ALERTA DE HORAS EXTRAS PENDENTES (Para Administradores fora da aba admin) */}
        {isAdminUser && activeTab !== 'admin' && pendingExtraHoursRequests.length > 0 && (
          <div className="ehr-pending-admin-alert">
            <div className="ehr-alert-header">
              <Clock size={16} className="text-amber" />
              <strong>⏱️ {pendingExtraHoursRequests.length} Solicitação{pendingExtraHoursRequests.length !== 1 ? 'ões' : ''} de Hora Extra Aguardando Sua Aprovação</strong>
            </div>
            <p className="ehr-alert-msg">
              Colaboradores de campo solicitaram horas extras que necessitam da sua validação para cômputo na folha.
            </p>
            <button
              type="button"
              className="btn-ehr-open-admin"
              onClick={() => {
                setAdminInitialSubTab('approvals_hours');
                setActiveTab('admin');
              }}
            >
              <span>Avaliar na Central do Admin</span>
              <ChevronRight size={14} />
            </button>
          </div>
        )}

        {/* ABA 1: MAPA E MONITORAMENTO DE MISSÕES EM TEMPO REAL (Prioritária) */}
        {!isMegaPrintOnlyUser && activeTab === 'map' && (
          <div className="map-view-layout">
            {/* Barra Lateral com Lista de Missões e Resumo do Dia */}
            <aside className="map-missions-sidebar">
              <div className="sidebar-header">
                <h3>Missões & Deslocamentos</h3>
                <span className="sidebar-count">{filteredMapMissions.length} exibidas</span>
              </div>

              {/* Filtro de Status em Mapa & Frotas: Hierarquia organizada sem quebra de linha */}
              <div className="map-sidebar-filters">
                <button
                  type="button"
                  className={`map-filter-btn is-primary-row ${mapMissionFilter === 'ativas' ? 'active filter-all' : ''}`}
                  onClick={() => setMapMissionFilter('ativas')}
                  title="Exibe apenas missões ativas em campo (Em Andamento e Agendadas)"
                >
                  <span className="mf-label-group">
                    <Layers size={13} className="mf-icon" />
                    <span className="mf-label-text">Ativas em Campo</span>
                  </span>
                  <span className="filter-count">{countAtivas}</span>
                </button>

                <div className="map-filter-subrow" role="group" aria-label="Subfiltros de missões ativas">
                  <button
                    type="button"
                    className={`map-filter-btn is-sub-pill ${mapMissionFilter === 'andamento' ? 'active filter-andamento' : ''}`}
                    onClick={() => setMapMissionFilter('andamento')}
                    title="Exibe missões Em Preparo e Em Execução"
                  >
                    <span className="mf-label-group">
                      <Radio size={12} className="mf-icon" />
                      <span className="mf-label-text">Em Andamento</span>
                    </span>
                    <span className="filter-count">{countAndamento}</span>
                  </button>
                  <button
                    type="button"
                    className={`map-filter-btn is-sub-pill ${mapMissionFilter === 'agendadas' ? 'active filter-agendadas' : ''}`}
                    onClick={() => setMapMissionFilter('agendadas')}
                    title="Exibe missões futuras agendadas"
                  >
                    <span className="mf-label-group">
                      <Calendar size={12} className="mf-icon" />
                      <span className="mf-label-text">Agendadas</span>
                    </span>
                    <span className="filter-count">{countAgendadas}</span>
                  </button>
                </div>

                {isAdminUser && (
                  <>
                    <button
                      type="button"
                      className={`map-filter-btn is-full-row ${mapMissionFilter === 'pendentes' ? 'active filter-pendente' : ''}`}
                      onClick={() => setMapMissionFilter('pendentes')}
                      title="Exibe missões já concluídas em campo aguardando pós-produção ou edição"
                    >
                      <span className="mf-label-group">
                        <Clock size={13} className="mf-icon" />
                        <span className="mf-label-text">Pendentes (Pós-Prod.)</span>
                      </span>
                      <span className="filter-count">{countPendentes}</span>
                    </button>

                    <button
                      type="button"
                      className={`map-filter-btn is-full-row ${mapMissionFilter === 'finalizadas' ? 'active filter-finalizadas' : ''}`}
                      onClick={() => setMapMissionFilter('finalizadas')}
                      title="Clique para visualizar missões já finalizadas"
                    >
                      <span className="mf-label-group">
                        <CheckCircle2 size={13} className="mf-icon" />
                        <span className="mf-label-text">Finalizadas</span>
                      </span>
                      <span className="filter-count">{countFinalizadas}</span>
                    </button>
                  </>
                )}
              </div>

              {/* Resumo Rápido de Combustível e Deslocamento (Visível apenas para Administradores e Gestores) */}
              {canManageFleetAndTeams && (
                <div className="day-overview-card">
                  <div className="overview-item">
                    <span className="overview-label">KM Previsto Total</span>
                    <strong className="overview-val">{totalKmScheduled.toFixed(1)} km</strong>
                  </div>
                  <div className="overview-item">
                    <span className="overview-label">Combustível Total</span>
                    <strong className="overview-val gold">R$ {totalFuelCostScheduled.toFixed(2)}</strong>
                  </div>
                </div>
              )}

              <div className="missions-scroll-list">
                {filteredMapMissions.length === 0 ? (
                  <div className="empty-list-notice">
                    {missions.length === 0
                      ? 'Nenhuma missão cadastrada. Clique no mapa ou no botão "+ Nova Missão" para agendar.'
                      : mapMissionFilter === 'ativas' && countFinalizadas > 0
                        ? `Nenhuma missão ativa no momento (${countFinalizadas} finalizada${countFinalizadas > 1 ? 's' : ''
                        } oculta${countFinalizadas > 1 ? 's' : ''
                        } — clique no filtro "Finalizadas" acima se desejar visualizá-las).`
                        : 'Nenhuma missão encontrada neste filtro de status.'}
                  </div>
                ) : (
                  filteredMapMissions.map((m) => {
                    const isSelected = selectedMissionId === m.id;
                    const isExecuting = m.missionStatus === 'Em Execução';
                    const mCode = getMissionCode(m, missions);
                    return (
                      <div
                        key={m.id}
                        className={`mission-list-item ${isSelected ? 'active' : ''} ${isExecuting ? 'item-executing' : ''
                          }`}
                        onClick={() => setSelectedMissionId(m.id)}
                      >
                        <div className="item-status-bar">
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                            <span className="mission-code-mini">#{mCode}</span>
                            <span className={`status-tag tag-${(m.missionStatus || 'Agendada').toLowerCase().replace(/\s+/g, '-')}`}>
                              {isExecuting && <span className="exec-pulse-dot"></span>}
                              {m.missionStatus === 'Pendente' ? 'Pendente (Pós-Prod.)' : (m.missionStatus || 'Agendada')}
                            </span>
                            {Boolean(m.isMultiDay || (m.endDate && m.endDate !== m.date)) && (
                              <span className="mission-multiday-tag" title={`Missão de múltiplos dias: de ${m.date} a ${m.endDate}`}>
                                🗓️ {m.date && m.endDate ? `${m.date.slice(8, 10)}/${m.date.slice(5, 7)} a ${m.endDate.slice(8, 10)}/${m.endDate.slice(5, 7)}` : 'Múltiplos Dias'}
                              </span>
                            )}
                          </div>
                          <div className="item-schedule-meta">
                            <span className="item-date">
                              📅 {Boolean(m.isMultiDay && m.endDate && m.endDate !== m.date)
                                ? `${formatDateBR(m.date)} a ${formatDateBR(m.endDate)}`
                                : formatDateBR(m.date)}
                            </span>
                            <span className="item-time">Saída: {m.departureTime || '--:--'}</span>
                          </div>
                        </div>

                        <h4 className="item-title">{m.description}</h4>

                        <div className="item-location">
                          <MapPin size={13} className="icon-accent" />
                          <span>{m.locationName || m.address || 'Local não definido'}</span>
                        </div>

                        <div className="item-footer">
                          <div className="item-veh-row">
                            <div className="item-veh" title={m.vehicleNameDisplay || 'Sem viatura'}>
                              <Car size={12} className="item-veh-icon" />
                              <span>
                                {m.vehicleNameDisplay ? m.vehicleNameDisplay.split('(')[0].trim() : 'Sem carro'}
                                {m.driverName ? ` • 🛞 ${m.driverName.split(' ')[0]}` : ''}
                              </span>
                            </div>
                          </div>

                          <div className="item-bottom-row">
                            <div className="item-metrics-group">
                              <span className="item-metric-chip km-chip" title={`Ida: ${m.distanceKm || 0} km | Total Ida e Volta: ${getMissionTotalKm(m)} km`}>
                                <Navigation size={11} />
                                <span>{getMissionTotalKm(m)} km</span>
                              </span>
                              {canManageFleetAndTeams && (
                                <span className="item-metric-chip fuel-chip" title="Custo estimado de combustível">
                                  <Fuel size={11} />
                                  <span>R$ {Number(m.estimatedFuelCost || 0).toFixed(2)}</span>
                                </span>
                              )}
                            </div>

                            <button
                              type="button"
                              className="item-btn-details"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDetailMissionId(m.id);
                              }}
                              title="Abrir Detalhes Completos da Missão"
                            >
                              <FileText size={11} />
                              <span>Detalhes</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
                {/* Espaçador inferior generoso para a barra de rolagem nunca cortar o último card */}
                {filteredMapMissions.length > 0 && (
                  <div className="missions-scroll-bottom-spacer" style={{ height: '90px', flexShrink: 0 }} />
                )}
              </div>
            </aside>

            {/* Mapa Interativo Leaflet */}
            <section className="map-canvas-section">
              <MapView
                baseLocation={settings.baseLocation}
                missions={filteredMapMissions}
                selectedMissionId={selectedMissionId}
                onSelectMission={(id) => setSelectedMissionId(id)}
                onOpenNewMissionAtCoord={(lat, lon) => handleOpenNewMission({ lat, lon })}
                onOpenDetailMission={(m) => setDetailMissionId(typeof m === 'object' ? m.id : m)}
                theme={theme}
                userRole={userRole}
                gpsPermissionState={gpsPermissionState}
              />
            </section>
          </div>
        )}

        {/* ABA 2: TABELA DE SERVIÇO (Idêntica e modernizada da foto) */}
        {!isMegaPrintOnlyUser && activeTab === 'board' && (
          <ServiceBoard
            missions={missions}
            vehicles={allVehicles}
            members={members}
            baseLocation={settings.baseLocation}
            fuelPricePerLiter={settings.fuelPricePerLiter}
            settings={settings}
            userRole={userRole}
            currentUser={currentUser}
            onNewMission={() => handleOpenNewMission()}
            onEditMission={handleEditMission}
            onDeleteMission={handleDeleteMission}
            onSaveMission={handleSaveMission}
            onSelectMissionOnMap={(id) => {
              const target = missions.find((m) => m.id === id);
              if (target && isMissionFinalizada(target)) {
                setMapMissionFilter('finalizadas');
              } else {
                setMapMissionFilter('ativas');
              }
              setSelectedMissionId(id);
              setActiveTab('map');
            }}
            onUpdateMissionStatus={handleUpdateMissionStatus}
            onUpdateEditionStatus={handleUpdateEditionStatus}
            onMissionHomologated={(id, patch) => {
              setMissions((prev) =>
                prev.map((m) => (m.id === id ? { ...m, ...patch } : m))
              );
            }}
          />
        )}

        {/* ABA 3: CONTROLE DE VIATURAS & COMBUSTÍVEL (Apenas Gestores e Administradores) */}
        {activeTab === 'vehicles' && canManageFleetAndTeams && (
          <VehicleManager
            vehicles={vehicles}
            archivedVehicles={archivedVehicles}
            missions={missions}
            members={members}
            fuelPricePerLiter={settings.fuelPricePerLiter}
            settings={settings}
            userRole={userRole}
            onAddVehicle={handleAddVehicle}
            onUpdateVehicle={handleUpdateVehicle}
            onDeleteVehicle={handleDeleteVehicle}
            onAddFuelLog={handleAddFuelLog}
            onDeleteFuelLog={handleDeleteFuelLog}
          />
        )}

        {/* ABA 4: EQUIPES & MEMBROS (Apenas Gestores e Administradores) */}
        {activeTab === 'teams' && canManageFleetAndTeams && (
          <TeamManager
            members={members}
            missions={missions}
            roles={roles}
            userRole={userRole}
            currentUser={currentUser}
            onAddMember={handleAddMember}
            onUpdateMember={handleUpdateMember}
            onDeleteMember={handleDeleteMember}
            onAddRole={handleAddRole}
            onUpdateRole={handleUpdateRole}
            onDeleteRole={handleDeleteRole}
          />
        )}

        {/* ABA 5: CENTRAL DO ADMINISTRADOR (Exclusiva para Administradores) */}
        {activeTab === 'admin' && isAdminUser && (
          <AdminCenter
            currentUser={currentUser}
            members={members}
            missions={missions}
            vehicles={allVehicles}
            reserveAlertVehicles={reserveAlertVehicles}
            rentals={rentals}
            baseLocation={settings?.baseLocation}
            onUpdateMember={handleUpdateMember}
            onRespondExtraHours={handleRespondExtraHours}
            onSaveMission={handleSaveMission}
            onEditMission={handleEditMission}
            onOpenMissionDetail={(m) => setDetailMissionId(m?.id || m)}
            reloadServerMissions={reloadServerMissions}
            onNavigateTab={(tab) => setActiveTab(tab)}
            onOpenCommercial={(companyKey, subTab) => {
              setCommercialCompany(companyKey === 'megafilmes' ? 'megafilmes' : 'megaprint');
              setAdminCommercialSubTab(subTab || 'quotes');
              setActiveTab('megaprint');
            }}
            initialSubTab={adminInitialSubTab}
            onConsumeInitialSubTab={() => setAdminInitialSubTab(null)}
          />
        )}

        {/* ABA 6: MEU ESPAÇO (Área Individual do Colaborador - MegaFilmes ou Mega Print independente) */}
        {activeTab === 'me' && !isAdminUser && (
          isMegaPrintOnlyUser ? (
            <MegaPrintCollaboratorSpace
              currentUser={currentUser}
              members={members}
              missions={missions}
              quotes={megaPrintSnapshot.quotes}
              sales={megaPrintSnapshot.sales}
              items={megaPrintSnapshot.items}
              clients={megaPrintSnapshot.clients}
              onUpdatePixKey={handleUpdatePixKey}
              onNavigateMegaPrintTab={(subTab) => {
                setMegaPrintSubTab(subTab);
                setActiveTab('megaprint');
              }}
            />
          ) : (
            <CollaboratorSpace
              currentUser={currentUser}
              members={members}
              missions={missions}
              onReloadMissions={reloadServerMissions}
              onUpdatePixKey={handleUpdatePixKey}
              onUpdateMember={handleUpdateMember}
              onUpdateAvailability={handleUpdateMemberAvailability}
              onSaveMission={handleSaveMission}
            />
          )
        )}

        {/* ABA 7: ALUGUEL DE EQUIPAMENTOS (Apenas Gestores e Administradores) */}
        {activeTab === 'rentals' && canManageRentals && (
          <EquipmentRentalManager currentUser={currentUser} />
        )}

        {/* ABA 8: CENTRAL COMERCIAL (MEGA PRINT + MEGAFILMES PARA ADMIN) */}
        {activeTab === 'megaprint' && canAccessMegaPrint && (
          <MegaPrintManager
            currentUser={currentUser}
            members={members}
            userRole={userRole}
            isAdminUser={isAdminUser}
            isMegaPrintMember={isMegaPrintMember}
            company={isAdminUser ? commercialCompany : 'megaprint'}
            onChangeCompany={isAdminUser ? setCommercialCompany : null}
            controlledSubTab={isMegaPrintOnlyUser ? megaPrintSubTab : adminCommercialSubTab}
            onChangeSubTab={isMegaPrintOnlyUser ? setMegaPrintSubTab : setAdminCommercialSubTab}
            hideSubNavTabs={isMegaPrintOnlyUser}
            onDataSync={setMegaPrintSnapshot}
            onOpenQuickSale={canAccessMegaPrint ? handleOpenQuickSale : null}
            refreshToken={megaPrintRefreshToken}
          />
        )}
      </main>

      {/* Modal de Nova/Editar Missão com Rota Automática */}
      <MissionModal
        isOpen={isMissionModalOpen}
        onClose={() => setIsMissionModalOpen(false)}
        onSaveMission={handleSaveMission}
        editingMission={editingMission}
        initialCoords={initialCoordsForNewMission}
        baseLocation={settings.baseLocation}
        fuelPricePerLiter={settings.fuelPricePerLiter}
        settings={settings}
        vehicles={vehicles}
        archivedVehicles={archivedVehicles}
        members={members}
        missions={missions}
        currentUser={currentUser}
        userRole={userRole}
      />

      {/* Modal / Ficha Completa de Detalhes da Missão (Acessível pelo Mapa, Barra Lateral e Tabela) */}
      <MissionDetailModal
        isOpen={Boolean(detailMission)}
        mission={detailMission}
        missions={missions}
        vehicles={allVehicles}
        members={members}
        baseLocation={settings.baseLocation}
        fuelPricePerLiter={settings.fuelPricePerLiter}
        settings={settings}
        userRole={userRole}
        currentUser={currentUser}
        onClose={() => setDetailMissionId(null)}
        onEditMission={(m) => {
          setDetailMissionId(null);
          handleEditMission(m);
        }}
        onDeleteMission={(id) => {
          setDetailMissionId(null);
          handleDeleteMission(id);
        }}
        onSelectMissionOnMap={
          isMegaPrintOnlyUser
            ? null
            : (id) => {
              setDetailMissionId(null);
              const target = missions.find((m) => m.id === id);
              if (target && isMissionFinalizada(target)) {
                setMapMissionFilter('finalizadas');
              } else {
                setMapMissionFilter('ativas');
              }
              setSelectedMissionId(id);
              setActiveTab('map');
            }
        }
        onUpdateEditionStatus={(id, status) => {
          handleUpdateEditionStatus(id, status);
        }}
        onMissionHomologated={(id, patch) => {
          setMissions((prev) =>
            prev.map((m) => (m.id === id ? { ...m, ...patch } : m))
          );
        }}
      />

      {/* Modal de Configurações da Sede & Combustível (Apenas Administrador) */}
      <SettingsModal
        isOpen={isSettingsModalOpen}
        onClose={() => setIsSettingsModalOpen(false)}
        currentUser={currentUser}
        settings={settings}
        onSaveSettings={(newSettings) => {
          setSettings(newSettings);
          apiSaveSettings(newSettings, roles).catch((e) => console.warn('Erro ao salvar settings na API:', e));
        }}
        onResetDemoData={handleResetDemoData}
        onClearMissions={handleClearMissions}
        members={members}
        allDataToExport={{ settings, vehicles: allVehicles, members, missions, roles }}
        onImportData={handleImportData}
        roles={roles}
        onAddRole={handleAddRole}
        onUpdateRole={handleUpdateRole}
        onDeleteRole={handleDeleteRole}
      />

      {/* Modal de Perfil e Credenciais do Usuário */}
      <UserProfileModal
        isOpen={isProfileModalOpen}
        onClose={() => setIsProfileModalOpen(false)}
        currentUser={currentUser}
        members={members}
        onUserUpdated={(updated) => {
          setStoredCurrentUser(updated);
          setCurrentUser(updated);
          setMembers((prev) =>
            prev.map((m) =>
              (updated.memberId && m.id === updated.memberId) ||
                (!updated.memberId && m.name && m.name.toLowerCase() === updated.name.toLowerCase())
                ? {
                  ...m,
                  photoUrl: updated.avatar,
                  name: updated.name,
                  phone: updated.phone || m.phone,
                  pixKey: updated.pixKey !== undefined ? updated.pixKey : m.pixKey,
                }
                : m
            )
          );
        }}
      />

      {/* Modal de Matriz de Permissões de Acesso */}
      <PermissionsModal
        isOpen={isPermissionsModalOpen}
        onClose={() => setIsPermissionsModalOpen(false)}
        currentRole={currentUser?.role}
        isMegaPrintMember={isMegaPrintMember}
        isMegaPrintOnly={isMegaPrintOnlyUser}
      />

      {/* Modal de Envio de Mensagens e Comunicados (Admin e Gestor -> Toda Equipe ou Individual) */}
      <SendMessageModal
        isOpen={isSendMessageOpen}
        onClose={() => setIsSendMessageOpen(false)}
        members={members}
        onMessageSent={fetchServerMessages}
        alertDialog={alertDialog}
      />

      {/* Barra de Navegação Inferior para Celulares (Estilo App Nativo) */}
      {deviceInfo.type === 'mobile' && (
        <nav className="mobile-bottom-nav" aria-label="Navegação rápida do aplicativo">
          <button
            type="button"
            className={`mbn-item ${activeTab === 'map' ? 'active' : ''}`}
            onClick={() => setActiveTab('map')}
          >
            <Navigation size={19} />
            <span>Mapa</span>
          </button>

          <button
            type="button"
            className={`mbn-item ${activeTab === 'board' ? 'active' : ''}`}
            onClick={() => setActiveTab('board')}
          >
            <Table size={19} />
            <span>Pautas</span>
            {missions.length > 0 && <span className="mbn-badge">{missions.length}</span>}
          </button>

          {canCreateMission && !isMegaPrintOnlyUser && (
            <button
              type="button"
              className="mbn-center-action"
              onClick={() => handleOpenNewMission()}
              title="Nova Missão"
              aria-label="Criar Nova Missão"
            >
              <Plus size={24} />
            </button>
          )}

          {canManageFleetAndTeams && (
            <button
              type="button"
              className={`mbn-item ${activeTab === 'vehicles' ? 'active' : ''}`}
              onClick={() => setActiveTab('vehicles')}
            >
              <Car size={19} />
              <span>Viaturas</span>
              {reserveAlertVehicles.length > 0 && (
                <span className="mbn-badge danger">!</span>
              )}
            </button>
          )}

          {isAdminUser ? (
            <button
              type="button"
              className={`mbn-item ${activeTab === 'admin' ? 'active' : ''}`}
              onClick={() => setActiveTab('admin')}
            >
              <ShieldCheck size={19} />
              <span>Admin</span>
              {pendingExtraHoursRequests.length > 0 && (
                <span className="mbn-badge danger">{pendingExtraHoursRequests.length}</span>
              )}
            </button>
          ) : canManageFleetAndTeams ? (
            <button
              type="button"
              className={`mbn-item ${activeTab === 'teams' ? 'active' : ''}`}
              onClick={() => setActiveTab('teams')}
            >
              <Users size={19} />
              <span>Equipes</span>
            </button>
          ) : (
            <button
              type="button"
              className={`mbn-item ${activeTab === 'me' ? 'active' : ''}`}
              onClick={() => setActiveTab('me')}
            >
              <UserRound size={19} />
              <span>Meu Espaço</span>
            </button>
          )}
        </nav>
      )}
      {/* Mega: assistente flutuante no canto inferior direito (desktop quando ativa + sempre no mobile/APK) */}
      {(megaDockMode === 'floating' || deviceInfo.type !== 'desktop') && (
        <MegaAssistant
          currentUser={currentUser}
          placement={megaDockMode === 'floating' ? 'floating' : 'floating-mobile'}
          avatarModel={settings?.megaAvatarModel || 'model1'}
          activeTab={activeTab}
          onNavigateTab={(tab) => setActiveTab(tab)}
          onNewMission={canManageFleetAndTeams ? () => handleOpenNewMission() : null}
          open={megaChatOpen}
          onOpenChange={setMegaChatOpen}
          messages={megaMessages}
          onMessagesChange={setMegaMessages}
          onRestInHeader={handleSendMegaToStandby}
        />
      )}
      {/* Modal de Venda Rápida Direta (Mega Print) */}
      {canAccessMegaPrint && (
        <MegaPrintQuickSaleModal
          isOpen={isQuickSaleModalOpen}
          onClose={() => setIsQuickSaleModalOpen(false)}
          company="megaprint"
          currentUser={currentUser}
          items={megaPrintSnapshot.items}
          clients={megaPrintSnapshot.clients}
          stock={megaPrintSnapshot.stock}
          onSaleCreated={handleQuickSaleCreated}
        />
      )}

      {/* Modal e Diálogo Global de Confirmação & Alertas Modernos */}
      <ConfirmModal dialog={activeDialog} onClose={() => setActiveDialog(null)} />
    </div>
  );
}
