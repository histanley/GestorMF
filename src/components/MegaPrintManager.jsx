import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  Printer,
  Plus,
  Search,
  Filter,
  FileText,
  DollarSign,
  TrendingUp,
  Clock,
  CheckCircle,
  AlertCircle,
  XCircle,
  Calendar,
  User,
  Phone,
  Mail,
  MapPin,
  Trash2,
  Edit,
  Eye,
  Share2,
  Download,
  ArrowRight,
  Package,
  Layers,
  Sparkles,
  Maximize2,
  RefreshCw,
  ShoppingBag,
  Send,
  X,
  CreditCard,
  Percent,
  Calculator,
  Sliders,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  ChevronsDownUp,
  ChevronsUpDown,
  Wallet,
  Timer,
  QrCode,
  Banknote,
  Landmark,
  Handshake,
  History,
  Tag,
  Ruler,
  Save,
  Play,
  Scissors,
  Flame,
  Hammer,
  AlertTriangle,
  CheckCheck,
  PackageCheck,
  Check,
  Image as ImageIcon,
  ImagePlus,
  UploadCloud,
  ExternalLink,
  Link2,
  ZoomIn,
  Kanban,
  LayoutGrid,
  List,
  ArrowUpDown,
  SlidersHorizontal,
  BarChart3,
  Film,
  Tv,
  Server,
  Copy,
  Zap
} from 'lucide-react';
import { ROLES, normalizeRole } from '../utils/auth';
import {
  apiGetMegaPrintData,
  apiSaveMegaPrintQuote,
  apiDeleteMegaPrintQuote,
  apiConvertQuoteToSale,
  apiUpdateSaleStatus,
  apiDeleteMegaPrintSale,
  apiSaveMegaPrintItem,
  apiDeleteMegaPrintItem,
  apiSaveMegaPrintClient,
  apiDeleteMegaPrintClient,
  apiSeedMegaPrintDefaultItems
} from '../utils/api';
import { alertDialog, confirmDialog } from '../utils/dialog';
import { formatPhoneBR, formatCpfCnpj } from '../utils/rentalsData';
import MegaPrintProposalModal from './MegaPrintProposalModal';
import MegaPrintServiceOrderModal from './MegaPrintServiceOrderModal';
import MegaPrintWarehouseSection from './MegaPrintWarehouseSection';
import MegaPrintClientHistoryModal from './MegaPrintClientHistoryModal';
import MegaPrintReports from './MegaPrintReports';
import MegaPrintEditSaleModal from './MegaPrintEditSaleModal';
import PaginationBar, { usePagination } from './PaginationBar';

function getLocalIsoDateOffset(offsetDays = 0) {
  const dt = new Date();
  if (offsetDays) dt.setDate(dt.getDate() + offsetDays);
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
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

function addBusinessDaysToIso(startDateIso, businessDaysToAdd = 3) {
  const baseStr = startDateIso || new Date().toISOString().split('T')[0];
  const [y, m, d] = baseStr.split('-').map(Number);
  const dt = new Date(y || 2026, (m || 1) - 1, d || 1);
  let remaining = Math.max(0, Math.round(Number(businessDaysToAdd) || 0));
  while (remaining > 0) {
    dt.setDate(dt.getDate() + 1);
    if (dt.getDay() !== 0) {
      remaining--;
    }
  }
  const yy = dt.getFullYear();
  const mm = String(dt.getMonth() + 1).padStart(2, '0');
  const dd = String(dt.getDate()).padStart(2, '0');
  return `${yy}-${mm}-${dd}`;
}

function computeDeliveryDateFromDeadline(startDateIso, deadlineStr = '') {
  const dl = String(deadlineStr || '').toLowerCase();
  if (dl.includes('mesmo dia') || dl.includes('pronta entrega')) {
    return startDateIso;
  }
  if (dl.includes('24 horas') || dl.includes('express')) {
    return addBusinessDaysToIso(startDateIso, 1);
  }
  const rangeMatch = dl.match(/(\d+)\s*(?:a\s*(\d+))?\s*dias/i);
  if (rangeMatch) {
    const days = Number(rangeMatch[2] || rangeMatch[1] || 3);
    return addBusinessDaysToIso(startDateIso, days);
  }
  return addBusinessDaysToIso(startDateIso, 3);
}

const PAYMENT_OPTIONS = [
  { label: 'Pix à Vista', desc: 'Pagamento integral na aprovação', icon: QrCode },
  { label: '50% de Entrada + 50% na Entrega', desc: 'Padrão do mercado gráfico', icon: Handshake, entryPct: 50 },
  { label: '30% de Entrada + 70% na Entrega', desc: 'Sinal reduzido para clientes recorrentes', icon: Handshake, entryPct: 30 },
  { label: '100% Antecipado', desc: 'Quitação total antes da produção', icon: Banknote },
  { label: 'Cartão de Débito', desc: 'Débito à vista na máquina', icon: CreditCard },
  { label: 'Cartão de Crédito à Vista', desc: '1x no crédito', icon: CreditCard },
  { label: 'Cartão de Crédito em até 3x sem juros', desc: 'Parcelado sem acréscimo', icon: CreditCard, installments: 3 },
  { label: 'Cartão de Crédito em até 6x (juros da operadora)', desc: 'Para pedidos de maior valor', icon: CreditCard, installments: 6 },
  { label: 'Boleto Faturado — 15 dias', desc: 'Empresas com cadastro aprovado', icon: FileText },
  { label: 'Boleto Faturado — 30 dias', desc: 'Pessoa jurídica / contrato', icon: FileText },
  { label: 'Empenho / Ordem de Compra', desc: 'Órgãos públicos e grandes contas', icon: Landmark },
];

const DEADLINE_OPTIONS = [
  { label: 'Pronta Entrega (mesmo dia)', desc: 'Itens simples em estoque', tone: 'fast' },
  { label: 'Express — 24 horas', desc: 'Urgência (sujeito a taxa)', tone: 'fast' },
  { label: '2 a 3 dias úteis', desc: 'Impressão digital e adesivos' },
  { label: '3 a 5 dias úteis', desc: 'Banners, lonas e placas' },
  { label: '5 a 7 dias úteis', desc: 'ACM, PVC e acabamentos' },
  { label: '7 a 10 dias úteis', desc: 'Fachadas e projetos especiais' },
  { label: '10 a 15 dias úteis', desc: 'Grandes projetos com instalação' },
  { label: 'Data agendada com o cliente', desc: 'Entrega ou instalação marcada' },
];

const PAYMENT_PRESETS = PAYMENT_OPTIONS.map((o) => o.label);
const DEADLINE_PRESETS = DEADLINE_OPTIONS.map((o) => o.label);

const PRODUCTION_PIPELINE_STAGES = [
  { id: 'Aguardando Arte', num: 1, label: 'Arte', sub: 'Pré-impressão', pct: 20, icon: Sparkles },
  { id: 'Em Produção', num: 2, label: 'Impressão', sub: 'Em Máquina', pct: 40, icon: Printer },
  { id: 'Acabamento', num: 3, label: 'Acabamento', sub: 'Corte & Refile', pct: 65, icon: Scissors },
  { id: 'Pronto para Retirada', num: 4, label: 'Pronto', sub: 'Expedição', pct: 90, icon: PackageCheck },
  { id: 'Entregue', num: 5, label: 'Entregue', sub: 'Concluído', pct: 100, icon: CheckCheck }
];

const formatBRL = (v) =>
  (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

function formatDateBR(dateStr) {
  if (!dateStr) return '';
  const parts = String(dateStr).split('T')[0].split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
}

export default function MegaPrintManager({
  currentUser,
  members = [],
  userRole: propUserRole,
  isAdminUser: propIsAdmin,
  isMegaPrintMember: propIsMegaPrintMember,
  company = 'megaprint',
  onChangeCompany = null,
  controlledSubTab = null,
  onChangeSubTab = null,
  hideSubNavTabs = false,
  onDataSync = null,
  onOpenQuickSale = null,
  refreshToken = 0
}) {
  const activeCompany = company === 'megafilmes' ? 'megafilmes' : 'megaprint';
  const isMegaFilmes = activeCompany === 'megafilmes';
  // Identifica se o colaborador pertence à equipe Mega Print
  const isMegaPrintStaff = useMemo(() => {
    if (propIsMegaPrintMember) return true;
    const compUser = String(currentUser?.company || '').toLowerCase();
    const deptUser = String(currentUser?.department || '').toLowerCase();
    const titleUser = String(currentUser?.title || '').toLowerCase();
    if (compUser.includes('print') || deptUser.includes('print') || titleUser.includes('print')) return true;

    const matchedMember = (members || []).find(
      (m) =>
        (currentUser?.memberId && String(m.id) === String(currentUser.memberId)) ||
        (currentUser?.id && (String(m.userId) === String(currentUser.id) || String(m.id) === String(currentUser.id))) ||
        (m.name && currentUser?.name && m.name.trim().toLowerCase() === currentUser.name.trim().toLowerCase())
    );
    return String(matchedMember?.company || '').toLowerCase().includes('print');
  }, [propIsMegaPrintMember, currentUser, members]);

  // Controle de Permissões: Administradores, Gestores e Colaboradores da Mega Print têm acesso completo ao módulo
  const normalizedRole = propUserRole || normalizeRole(currentUser?.role);
  const isManagerOrAdmin = Boolean(
    propIsAdmin ||
    normalizedRole === ROLES.ADMIN ||
    normalizedRole === ROLES.MANAGER ||
    String(currentUser?.role || '').toLowerCase() === 'admin' ||
    String(currentUser?.role || '').toLowerCase() === 'gestor' ||
    isMegaPrintStaff
  );
  const isStrictAdmin = Boolean(
    propIsAdmin ||
    normalizedRole === ROLES.ADMIN ||
    String(currentUser?.role || '').toLowerCase() === 'admin'
  );
  // Relatórios BI são exclusivos de Gestores e Administradores (bloqueado para colaboradores nível usuário)
  const canViewReports = Boolean(
    isStrictAdmin ||
    normalizedRole === ROLES.MANAGER ||
    String(currentUser?.role || '').toLowerCase() === 'gestor'
  );
  const isCollaborator = !isManagerOrAdmin;

  // Sub-abas do Módulo Comercial
  // Colaborador sem acesso completo é direcionado por padrão à Fila de Produção ('queue')
  const [internalSubTab, setInternalSubTab] = useState(() => (isCollaborator ? 'queue' : 'quotes'));
  const activeSubTab = controlledSubTab || internalSubTab;
  const setActiveSubTab = (tab) => {
    if (onChangeSubTab) {
      onChangeSubTab(tab);
    } else {
      setInternalSubTab(tab);
    }
  };

  // Redirecionamento de segurança para colaboradores e restrição de Relatórios BI
  useEffect(() => {
    if (isCollaborator && (activeSubTab === 'quotes' || activeSubTab === 'sales' || activeSubTab === 'clients' || activeSubTab === 'reports')) {
      if (onChangeSubTab) {
        onChangeSubTab('queue');
      } else {
        setInternalSubTab('queue');
      }
      return;
    }
    if (!canViewReports && activeSubTab === 'reports') {
      if (onChangeSubTab) {
        onChangeSubTab('queue');
      } else {
        setInternalSubTab('queue');
      }
    }
  }, [isCollaborator, canViewReports, activeSubTab, onChangeSubTab]);

  // Modos de visualização para Orçamentos: 'table' | 'cards' | 'list'
  const [viewMode, setViewMode] = useState('table');

  // Estados principais de dados
  const [quotes, setQuotes] = useState([]);
  const [sales, setSales] = useState([]);
  const [items, setItems] = useState([]);
  const [clients, setClients] = useState([]);
  const [purchases, setPurchases] = useState([]);
  const [stock, setStock] = useState([]);
  const [stockMovements, setStockMovements] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isProductsMenuOpen, setIsProductsMenuOpen] = useState(false);
  const productsMenuRef = useRef(null);

  useEffect(() => {
    if (!isProductsMenuOpen) return undefined;
    const handleOutside = (e) => {
      if (productsMenuRef.current && !productsMenuRef.current.contains(e.target)) {
        setIsProductsMenuOpen(false);
      }
    };
    const handleEsc = (e) => {
      if (e.key === 'Escape') setIsProductsMenuOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [isProductsMenuOpen]);

  // Modal de Visualização Oficial da Ordem de Serviço (O.S.)
  const [previewServiceOrder, setPreviewServiceOrder] = useState(null);
  const [returnToServiceOrder, setReturnToServiceOrder] = useState(null);

  // Modal de Edição Completa da O.S. & Registro / Complemento de Pagamentos
  const [editingSaleModal, setEditingSaleModal] = useState(null); // { sale, initialTab }

  // Filtros da Aba Vendas & Produção
  const [salesSearch, setSalesSearch] = useState('');
  const [salesPayFilter, setSalesPayFilter] = useState('ALL'); // 'ALL' | 'Pendente' | 'Parcial' | 'Pago'
  const [salesStageFilter, setSalesStageFilter] = useState('ALL');
  const [salesPrioFilter, setSalesPrioFilter] = useState('ALL'); // 'ALL' | 'urgent' | 'high' | 'normal'
  const [salesOriginFilter, setSalesOriginFilter] = useState('ALL'); // 'ALL' | 'quote' | 'direct'

  // Modal de Aprovação de Orçamento -> Ordem de Serviço (com Data de Entrada na Fila & Prazo)
  const [approvingQuote, setApprovingQuote] = useState(null);
  const [isConvertingQuote, setIsConvertingQuote] = useState(false);
  const [approvalForm, setApprovalForm] = useState({
    production_start_date: new Date().toISOString().split('T')[0],
    delivery_date: new Date().toISOString().split('T')[0],
    production_priority: 'normal',
    paid_amount: 0,
    production_notes: '',
  });

  // Fila de Produção para Colaboradores e Gestão
  const [queueFilter, setQueueFilter] = useState('ACTIVE'); // 'ACTIVE' | 'ALL' | 'URGENT' | 'PROD' | 'FINISHING' | 'READY' | 'DELIVERED'
  const [queueSearch, setQueueSearch] = useState('');
  const [queueViewMode, setQueueViewMode] = useState('kanban'); // 'kanban' | 'cards' | 'table'
  const [queueSortBy, setQueueSortBy] = useState('priority'); // 'priority' | 'deadline' | 'oldest' | 'code_desc' | 'client' | 'm2_desc'
  const [queueAllCollapsed, setQueueAllCollapsed] = useState(() => {
    try {
      return localStorage.getItem('mp_queue_all_collapsed') === '1';
    } catch {
      return false;
    }
  });
  const [queueCollapsedMap, setQueueCollapsedMap] = useState({});

  // Busca na aba Clientes
  const [clientSearch, setClientSearch] = useState('');

  // Filtros e busca
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('ALL'); // 'ALL' | 'Pendente' | 'Aprovado' | 'Vencido'

  // Modal de Criação / Edição de Orçamento
  const [isQuoteModalOpen, setIsQuoteModalOpen] = useState(false);
  const [editingQuote, setEditingQuote] = useState(null);
  const [isCustomPayment, setIsCustomPayment] = useState(false);
  const [isCustomDeadline, setIsCustomDeadline] = useState(false);
  const [discountMode, setDiscountMode] = useState('value'); // 'value' | 'percent'
  const [discountInput, setDiscountInput] = useState('');

  // Modal de Visualização & Impressão do Orçamento
  const [previewQuote, setPreviewQuote] = useState(null);

  // Modal de Histórico Completo do Cliente
  const [selectedClientForHistory, setSelectedClientForHistory] = useState(null);

  // Modal de Anexo de Arte e Detalhes Técnicos da Fila de Produção
  const [isArtModalOpen, setIsArtModalOpen] = useState(false);
  const [selectedSaleForArt, setSelectedSaleForArt] = useState(null);
  const [artModalData, setArtModalData] = useState({ art_url: '', server_link: '', production_notes: '' });
  const [artLightboxUrl, setArtLightboxUrl] = useState(null);
  const [isSavingArt, setIsSavingArt] = useState(false);
  const artFileInputRef = useRef(null);

  // Modal de Cadastro de Item (Produto / Serviço)
  const [isItemModalOpen, setIsItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [isSeedingItems, setIsSeedingItems] = useState(false);
  const [itemSearchQuery, setItemSearchQuery] = useState('');
  const [itemCategoryFilter, setItemCategoryFilter] = useState('ALL');

  // Formulário do Orçamento
  const [quoteForm, setQuoteForm] = useState({
    id: '',
    client_name: '',
    client_phone: '',
    client_email: '',
    client_document: '',
    client_address: '',
    client_notes: '',
    seller_name: currentUser?.name || 'Vendedor Mega Print',
    issue_date: new Date().toISOString().split('T')[0],
    expiry_date: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
    payment_method: '50% de Entrada + 50% na Entrega',
    delivery_deadline: '2 a 3 dias úteis',
    notes: '',
    discount: 0,
    items: []
  });

  // Formulário de Item em edição dentro do orçamento
  const [editingQuoteItemIndex, setEditingQuoteItemIndex] = useState(null);
  const [newItemRow, setNewItemRow] = useState({
    item_id: '',
    name: '',
    category: 'Impressão',
    calc_type: 'm2', // 'm2' | 'unit'
    width: '', // metros
    height: '', // metros
    m2: 0,
    quantity: 1,
    unit_price: 0,
    finishing: '', // Acabamento: Ilhós, Bainha, Laminação, etc.
    total: 0
  });

  // Cadastro Rápido de Produto / Serviço dentro da janela de Novo Orçamento
  const [showQuickItemCreator, setShowQuickItemCreator] = useState(false);
  const [quickItemSaving, setQuickItemSaving] = useState(false);
  const [quickItemForm, setQuickItemForm] = useState({
    name: '',
    type: 'product',
    calc_type: 'm2',
    category: 'Impressão',
    price: '',
    description: ''
  });

  // Autocomplete inteligente de Clientes e Produtos no formulário de Novo Orçamento
  const [showClientSuggestions, setShowClientSuggestions] = useState(false);
  const [highlightedClientIdx, setHighlightedClientIdx] = useState(0);
  const [showItemSuggestions, setShowItemSuggestions] = useState(false);
  const [highlightedItemIdx, setHighlightedItemIdx] = useState(0);

  useEffect(() => {
    if (!isQuoteModalOpen) {
      setShowQuickItemCreator(false);
      setShowClientSuggestions(false);
      setShowItemSuggestions(false);
    }
  }, [isQuoteModalOpen]);

  // Formulário de Cadastro de Produto / Serviço
  const [itemForm, setItemForm] = useState({
    id: '',
    name: '',
    type: 'product',
    calc_type: 'm2',
    category: 'Lonas & Banners',
    price: 0,
    cost: 0,
    unit_label: 'm²',
    min_m2: 0,
    description: '',
    stock_qty: 0,
    stock_item_id: '',
    stock_consumption: 1,
    auto_create_stock: false,
    stock_current_qty: 0,
    stock_min_qty: 5,
  });

  const handleOpenTvDashboard = () => {
    const tvUrl = `${window.location.origin}${window.location.pathname}?tv=${isMegaFilmes ? 'megafilmes' : 'megaprint'}`;
    const win = window.open(tvUrl, '_blank');
    if (win) {
      try { win.opener = null; } catch {}
    }
  };

  // Carrega dados iniciais (recarrega ao alternar entre Mega Print e MegaFilmes)
  const loadData = async (companyOverride = activeCompany) => {
    setIsLoading(true);
    try {
      const res = await apiGetMegaPrintData(companyOverride);
      if (res && res.success) {
        setQuotes(res.quotes || []);
        setSales(res.sales || []);
        setItems(res.items || []);
        setClients(res.clients || []);
        setPurchases(res.purchases || []);
        setStock(res.stock || []);
        setStockMovements(res.stock_movements || []);
      }
    } catch (err) {
      console.warn('Erro ao carregar dados comerciais:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSeedDefaultCatalog = async () => {
    const ok = await confirmDialog({
      title: 'Gravar Catálogo no Banco de Dados',
      message: isMegaFilmes
        ? 'Deseja inserir o catálogo padrão de serviços audiovisuais (Cobertura Fotográfica, Filmagem 4K, Drone, Transmissão Ao Vivo, Institucional, Reels, Totem e Pós-Produção) na Central Comercial da MegaFilmes?'
        : 'Deseja inserir o catálogo completo com mais de 30 produtos e serviços gráficos típicos (Lonas, Adesivos, Fachadas, Placas, Papelaria, Brindes e Serviços) diretamente no banco de dados da Mega Print?',
      confirmText: 'Gravar no Banco',
      variant: 'primary'
    });
    if (!ok) return;

    setIsSeedingItems(true);
    try {
      const res = await apiSeedMegaPrintDefaultItems(activeCompany);
      if (res && res.success) {
        if (res.items) setItems(res.items);
        await alertDialog({
          title: 'Catálogo Gravado com Sucesso!',
          message: `Foram gravados ${res.count || (res.items && res.items.length) || 10} produtos e serviços no catálogo de ${isMegaFilmes ? 'MegaFilmes' : 'Mega Print'}.`,
          variant: 'success'
        });
        loadData(activeCompany);
      } else {
        await alertDialog({
          title: 'Erro ao Gravar',
          message: res?.error || 'Não foi possível gravar o catálogo no banco de dados.',
          variant: 'danger'
        });
      }
    } catch (err) {
      await alertDialog({
        title: 'Erro de Conexão',
        message: err.message || 'Falha ao comunicar com o servidor.',
        variant: 'danger'
      });
    } finally {
      setIsSeedingItems(false);
    }
  };

  const filteredCatalogItems = useMemo(() => {
    return items.filter((it) => {
      if (itemCategoryFilter !== 'ALL' && it.category !== itemCategoryFilter) {
        return false;
      }
      if (itemSearchQuery.trim()) {
        const q = itemSearchQuery.toLowerCase();
        const matchName = (it.name || '').toLowerCase().includes(q);
        const matchCat = (it.category || '').toLowerCase().includes(q);
        const matchDesc = (it.description || '').toLowerCase().includes(q);
        if (!matchName && !matchCat && !matchDesc) return false;
      }
      return true;
    });
  }, [items, itemCategoryFilter, itemSearchQuery]);

  const itemsPagination = usePagination(filteredCatalogItems, {
    defaultPageSize: 50,
    storageKey: `mp_items_${activeCompany}`,
  });

  const catalogCategories = useMemo(() => {
    const setCats = new Set(items.map((i) => i.category).filter(Boolean));
    return ['ALL', ...Array.from(setCats)];
  }, [items]);

  useEffect(() => {
    setQuotes([]);
    setSales([]);
    setItems([]);
    setClients([]);
    setPurchases([]);
    setStock([]);
    setStockMovements([]);
    setItemCategoryFilter('ALL');
    loadData(activeCompany);
  }, [activeCompany]);

  useEffect(() => {
    if (refreshToken > 0) {
      loadData(activeCompany);
    }
  }, [refreshToken, activeCompany]);

  const lowStockCount = useMemo(
    () => (stock || []).filter((st) => st.stock_status === 'out' || st.stock_status === 'low').length,
    [stock]
  );

  const stockByIdMap = useMemo(() => {
    const m = new Map();
    (stock || []).forEach((st) => m.set(String(st.id), st));
    return m;
  }, [stock]);

  // Sincroniza contagem e dados da Mega Print com o menu principal e Meu Espaço Mega Print
  useEffect(() => {
    if (typeof onDataSync === 'function') {
      const activeQueueCount = (sales || []).filter(
        (s) => (s.production_status || 'Aguardando Arte') !== 'Entregue'
      ).length;
      onDataSync({
        quotes,
        sales,
        items,
        clients,
        stock,
        lowStockCount,
        activeQueueCount
      });
    }
  }, [quotes, sales, items, clients, stock, lowStockCount, onDataSync]);

  // -------------------------------------------------------------
  // Cálculos de KPIs
  // -------------------------------------------------------------
  const metrics = useMemo(() => {
    const totalQuotes = quotes.length;
    const pendingQuotes = quotes.filter((q) => q.status === 'Pendente');
    const approvedQuotes = quotes.filter((q) => q.status === 'Aprovado');
    const expiredQuotes = quotes.filter((q) => {
      if (q.status === 'Aprovado' || q.status === 'Cancelado') return false;
      if (!q.expiry_date) return false;
      return q.expiry_date < new Date().toISOString().split('T')[0];
    });

    const totalPotential = quotes.reduce((acc, q) => acc + (q.total || 0), 0);
    const approvedRevenue = sales.reduce((acc, s) => acc + (s.total || 0), 0);
    const inProductionCount = sales.filter((s) => s.production_status === 'Em Produção' || s.production_status === 'Acabamento').length;

    return {
      totalQuotes,
      pendingCount: pendingQuotes.length,
      approvedCount: sales.length,
      expiredCount: expiredQuotes.length,
      totalPotential,
      approvedRevenue,
      inProductionCount
    };
  }, [quotes, sales]);

  // Filtro de Orçamentos
  const filteredQuotes = useMemo(() => {
    return quotes.filter((q) => {
      const qText = `${q.code || ''} ${q.client_name || ''} ${q.client_phone || ''} ${q.notes || ''}`.toLowerCase();
      const matchesSearch = !searchQuery || qText.includes(searchQuery.toLowerCase());

      let matchesStatus = true;
      if (statusFilter === 'Pendente') matchesStatus = q.status === 'Pendente';
      else if (statusFilter === 'Aprovado') matchesStatus = q.status === 'Aprovado';
      else if (statusFilter === 'Vencido') {
        matchesStatus = q.status !== 'Aprovado' && q.expiry_date && q.expiry_date < new Date().toISOString().split('T')[0];
      }

      return matchesSearch && matchesStatus;
    });
  }, [quotes, searchQuery, statusFilter]);

  const quotesPagination = usePagination(filteredQuotes, {
    defaultPageSize: 50,
    storageKey: `mp_quotes_${activeCompany}`,
  });

  // Agrupamento para modo Lista (Últimos 7 dias, Este mês, Mais antigos) sobre a página atual
  const groupedQuotes = useMemo(() => {
    const today = new Date();
    const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];
    const firstDayOfMonth = new Date(today.getFullYear(), today.getMonth(), 1).toISOString().split('T')[0];

    const last7 = [];
    const thisMonth = [];
    const older = [];

    quotesPagination.paginatedItems.forEach((q) => {
      const d = q.issue_date || '';
      if (d >= sevenDaysAgo) {
        last7.push(q);
      } else if (d >= firstDayOfMonth) {
        thisMonth.push(q);
      } else {
        older.push(q);
      }
    });

    return { last7, thisMonth, older };
  }, [quotesPagination.paginatedItems]);

  // -------------------------------------------------------------
  // Fila de Produção Gráfica: Priorização e Demandas para Colaboradores
  // -------------------------------------------------------------
  const queueItems = useMemo(() => {
    const todayStr = getLocalIsoDateOffset(0);
    const tomorrow = getLocalIsoDateOffset(1);
    const afterTomorrow = getLocalIsoDateOffset(2);

    return sales.map((sale) => {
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

      // Prioridade intrínseca real da OS (preservada inclusive na coluna 4. Pronto p/ Retirada!)
      // 0: Atrasada, 1: Urgente / Express / Entrega Hoje, 2: Alta Prioridade (1-2 dias), 3: Normal
      let intrinsicPriorityRank = 3;
      if (!isDelivered && !isReady && dDate && dDate < todayStr) {
        intrinsicPriorityRank = 0;
      } else if (explicitPrio === 'urgent' || isExpress || (!isDelivered && !isReady && dDate && dDate === todayStr)) {
        intrinsicPriorityRank = 1;
      } else if (explicitPrio === 'high' || (!isDelivered && !isReady && dDate && (dDate === tomorrow || dDate <= afterTomorrow))) {
        intrinsicPriorityRank = 2;
      }

      const stageGroupRank = isDelivered ? 2 : isReady ? 1 : 0;

      let priorityLevel = 3; // 1: Urgente / Na Vez, 2: Alta (1 a 2 dias), 3: Normal, 4: Pronto, 5: Entregue
      let priorityLabel = 'Fila Normal';
      let priorityClass = 'prio-normal';

      if (isDelivered) {
        priorityLevel = 5;
        priorityLabel = 'Entregue / Concluído';
        priorityClass = 'prio-delivered';
      } else if (isReady) {
        priorityLevel = 4;
        priorityLabel = explicitPrio === 'urgent' ? '🚨 Urgente • Pronto' : explicitPrio === 'high' ? '🔥 Alta • Pronto' : 'Pronto p/ Retirada';
        priorityClass = explicitPrio === 'urgent' ? 'prio-urgent' : explicitPrio === 'high' ? 'prio-high' : 'prio-ready';
      } else if (intrinsicPriorityRank <= 1) {
        priorityLevel = 1;
        priorityLabel =
          dDate && dDate < todayStr
            ? '🚨 Atrasado / Na Vez!'
            : explicitPrio === 'urgent'
              ? '🚨 Urgente (Prioridade)'
              : '🚨 Urgente / Entrega Hoje';
        priorityClass = 'prio-urgent';
      } else if (intrinsicPriorityRank === 2) {
        priorityLevel = 2;
        priorityLabel = explicitPrio === 'high' ? '🔥 Alta Prioridade' : '🔥 Alta Prioridade (1 a 2 dias)';
        priorityClass = 'prio-high';
      } else {
        priorityLevel = 3;
        priorityLabel = '⏳ Fila Normal';
        priorityClass = 'prio-normal';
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

      return {
        ...sale,
        parsedItems,
        priorityLevel,
        priorityLabel,
        priorityClass,
        intrinsicPriorityRank,
        explicitPrioWeight,
        stageGroupRank,
      };
    }).sort((a, b) => {
      if (a.stageGroupRank !== b.stageGroupRank) return a.stageGroupRank - b.stageGroupRank;
      if (a.intrinsicPriorityRank !== b.intrinsicPriorityRank) {
        return a.intrinsicPriorityRank - b.intrinsicPriorityRank;
      }
      if (a.explicitPrioWeight !== b.explicitPrioWeight) {
        return a.explicitPrioWeight - b.explicitPrioWeight;
      }
      const dateA = a.delivery_date ? String(a.delivery_date).split('T')[0] : '9999-99-99';
      const dateB = b.delivery_date ? String(b.delivery_date).split('T')[0] : '9999-99-99';
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      return compareOldestOrderFirst(a, b);
    });
  }, [sales]);

  const queueStats = useMemo(() => {
    let activeInQueue = 0;
    let urgentCount = 0;
    let inProdCount = 0;
    let finishingCount = 0;
    let readyCount = 0;
    let deliveredCount = 0;
    let totalM2 = 0;

    queueItems.forEach((q) => {
      const st = q.production_status || 'Aguardando Arte';
      if (st !== 'Entregue') {
        activeInQueue++;
        if (Array.isArray(q.parsedItems)) {
          q.parsedItems.forEach((it) => {
            if (it.calc_type === 'm2') {
              const m2Val = Number(it.m2) || (Number(it.width) * Number(it.height)) || 0;
              const qty = Number(it.quantity) || 1;
              totalM2 += m2Val * qty;
            }
          });
        }
      }
      if (q.priorityLevel === 1 && st !== 'Entregue') urgentCount++;
      if (st === 'Em Produção') inProdCount++;
      if (st === 'Acabamento') finishingCount++;
      if (st === 'Pronto para Retirada') readyCount++;
      if (st === 'Entregue') deliveredCount++;
    });

    return {
      activeInQueue,
      urgentCount,
      inProdCount,
      finishingCount,
      readyCount,
      deliveredCount,
      totalM2
    };
  }, [queueItems]);

  const filteredQueueItems = useMemo(() => {
    const list = queueItems.filter((item) => {
      const st = item.production_status || 'Aguardando Arte';
      if (queueFilter === 'ACTIVE' && st === 'Entregue') return false;
      if (queueFilter === 'URGENT' && (item.priorityLevel !== 1 || st === 'Entregue')) return false;
      if (queueFilter === 'PROD' && st !== 'Em Produção') return false;
      if (queueFilter === 'FINISHING' && st !== 'Acabamento') return false;
      if (queueFilter === 'READY' && st !== 'Pronto para Retirada') return false;
      if (queueFilter === 'DELIVERED' && st !== 'Entregue') return false;

      if (!queueSearch) return true;
      const term = queueSearch.toLowerCase();
      const codeMatch = String(item.code || '').toLowerCase().includes(term);
      const clientMatch = String(item.client_name || '').toLowerCase().includes(term);
      const phoneMatch = String(item.client_phone || '').includes(term);
      const notesMatch = String(item.notes || '').toLowerCase().includes(term);
      const itemsMatch = Array.isArray(item.parsedItems) && item.parsedItems.some(it =>
        String(it.name || '').toLowerCase().includes(term) ||
        String(it.category || '').toLowerCase().includes(term) ||
        String(it.finishing || '').toLowerCase().includes(term)
      );

      return codeMatch || clientMatch || phoneMatch || notesMatch || itemsMatch;
    });

    return [...list].sort((a, b) => {
      const dateA = a.delivery_date ? String(a.delivery_date).split('T')[0] : '9999-99-99';
      const dateB = b.delivery_date ? String(b.delivery_date).split('T')[0] : '9999-99-99';

      if (queueSortBy === 'oldest') {
        return compareOldestOrderFirst(a, b);
      }
      if (queueSortBy === 'code_desc') {
        return compareOldestOrderFirst(b, a);
      }
      if (queueSortBy === 'client') {
        const cmp = String(a.client_name || '').localeCompare(String(b.client_name || ''));
        return cmp !== 0 ? cmp : compareOldestOrderFirst(a, b);
      }
      if (queueSortBy === 'm2_desc') {
        const m2A = (a.parsedItems || []).reduce((acc, it) => acc + (Number(it.m2) || 0) * (Number(it.quantity) || 1), 0);
        const m2B = (b.parsedItems || []).reduce((acc, it) => acc + (Number(it.m2) || 0) * (Number(it.quantity) || 1), 0);
        if (m2B !== m2A) return m2B - m2A;
        return compareOldestOrderFirst(a, b);
      }
      if (queueSortBy === 'deadline') {
        if (a.stageGroupRank !== b.stageGroupRank) return a.stageGroupRank - b.stageGroupRank;
        if (dateA !== dateB) return dateA.localeCompare(dateB);
        if (a.intrinsicPriorityRank !== b.intrinsicPriorityRank) {
          return a.intrinsicPriorityRank - b.intrinsicPriorityRank;
        }
        if (a.explicitPrioWeight !== b.explicitPrioWeight) {
          return a.explicitPrioWeight - b.explicitPrioWeight;
        }
        return compareOldestOrderFirst(a, b);
      }
      // Padrão ('priority'): Prioritárias + Prazo mais próximo + OS mais antigas primeiro (FIFO real)
      if (a.stageGroupRank !== b.stageGroupRank) return a.stageGroupRank - b.stageGroupRank;
      if (a.intrinsicPriorityRank !== b.intrinsicPriorityRank) {
        return a.intrinsicPriorityRank - b.intrinsicPriorityRank;
      }
      if (a.explicitPrioWeight !== b.explicitPrioWeight) {
        return a.explicitPrioWeight - b.explicitPrioWeight;
      }
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      return compareOldestOrderFirst(a, b);
    });
  }, [queueItems, queueFilter, queueSearch, queueSortBy]);

  // Controle de Expandir / Recolher Cards na Fila de Produção (Individual + Global)
  const areAllVisibleQueueCardsCollapsed = useMemo(() => {
    if (!filteredQueueItems || filteredQueueItems.length === 0) return queueAllCollapsed;
    return filteredQueueItems.every((it) =>
      queueCollapsedMap[it.id] !== undefined ? queueCollapsedMap[it.id] : queueAllCollapsed
    );
  }, [filteredQueueItems, queueCollapsedMap, queueAllCollapsed]);

  const toggleQueueCardCollapse = (orderId) => {
    setQueueCollapsedMap((prev) => {
      const current = prev[orderId] !== undefined ? prev[orderId] : queueAllCollapsed;
      return {
        ...prev,
        [orderId]: !current,
      };
    });
  };

  const handleToggleAllQueueCollapsed = () => {
    const next = !areAllVisibleQueueCardsCollapsed;
    setQueueAllCollapsed(next);
    setQueueCollapsedMap({});
    try {
      localStorage.setItem('mp_queue_all_collapsed', next ? '1' : '0');
    } catch {}
  };

  // Colunas do Quadro Kanban por Estágio
  const kanbanColumns = useMemo(() => {
    const stageDefs = [
      { id: 'Aguardando Arte', num: 1, label: '1. Aguardando Arte', sub: 'Pré-impressão & Arquivos', color: 'orange', icon: Sparkles },
      { id: 'Em Produção', num: 2, label: '2. Na Máquina', sub: 'Impressão em Andamento', color: 'blue', icon: Printer },
      { id: 'Acabamento', num: 3, label: '3. Acabamento', sub: 'Refile / Ilhós / Solda', color: 'amber', icon: Scissors },
      { id: 'Pronto para Retirada', num: 4, label: '4. Pronto p/ Retirada', sub: 'Expedição & Pacote', color: 'emerald', icon: PackageCheck },
      { id: 'Entregue', num: 5, label: '5. Entregue', sub: 'Finalizados com Sucesso', color: 'slate', icon: CheckCheck }
    ];

    return stageDefs.map(def => ({
      ...def,
      items: filteredQueueItems.filter(it => (it.production_status || 'Aguardando Arte') === def.id)
    }));
  }, [filteredQueueItems]);

  // Filtro de Clientes na aba de Clientes
  const filteredClients = useMemo(() => {
    if (!clientSearch) return clients;
    const term = clientSearch.toLowerCase();
    return clients.filter(c =>
      String(c.name || '').toLowerCase().includes(term) ||
      String(c.cpf_cnpj || '').includes(term) ||
      String(c.phone || '').includes(term) ||
      String(c.email || '').toLowerCase().includes(term)
    );
  }, [clients, clientSearch]);

  const clientsPagination = usePagination(filteredClients, {
    defaultPageSize: 50,
    storageKey: `mp_clients_${activeCompany}`,
  });

  // Filtros e paginação da aba Vendas & Produção
  const salesFilterCounts = useMemo(() => {
    let pago = 0;
    let parcial = 0;
    let pendente = 0;
    sales.forEach((s) => {
      const st = s.payment_status || 'Pendente';
      if (st === 'Pago') pago += 1;
      else if (st === 'Parcial') parcial += 1;
      else pendente += 1;
    });
    return { total: sales.length, pago, parcial, pendente };
  }, [sales]);

  const filteredSales = useMemo(() => {
    const q = salesSearch.trim().toLowerCase();
    return sales.filter((s) => {
      if (salesPayFilter !== 'ALL') {
        const paySt = s.payment_status || 'Pendente';
        if (paySt !== salesPayFilter) return false;
      }
      if (salesStageFilter !== 'ALL') {
        const stg = s.production_status || 'Aguardando Arte';
        if (stg !== salesStageFilter) return false;
      }
      if (salesPrioFilter !== 'ALL') {
        const prio = String(s.production_priority || 'normal').toLowerCase();
        if (prio !== salesPrioFilter) return false;
      }
      if (salesOriginFilter === 'direct' && s.quote_id) return false;
      if (salesOriginFilter === 'quote' && !s.quote_id) return false;

      if (q) {
        const itemNames = Array.isArray(s.items)
          ? s.items.map((it) => it.name || '').join(' ')
          : '';
        const hay = `${s.code || ''} ${s.client_name || ''} ${s.client_phone || ''} ${s.notes || ''} ${s.production_notes || ''} ${itemNames}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [sales, salesSearch, salesPayFilter, salesStageFilter, salesPrioFilter, salesOriginFilter]);

  const salesFilterSummary = useMemo(() => {
    let totalVal = 0;
    let remainingVal = 0;
    filteredSales.forEach((s) => {
      const tot = Number(s.total) || 0;
      const paid = Number(s.paid_amount) || 0;
      totalVal += tot;
      remainingVal += Math.max(0, tot - paid);
    });
    return {
      totalVal: Number(totalVal.toFixed(2)),
      remainingVal: Number(remainingVal.toFixed(2)),
    };
  }, [filteredSales]);

  const salesPagination = usePagination(filteredSales, {
    defaultPageSize: 50,
    storageKey: `mp_sales_${activeCompany}`,
  });

  const hasActiveSalesFilters = Boolean(
    salesSearch.trim() ||
    salesPayFilter !== 'ALL' ||
    salesStageFilter !== 'ALL' ||
    salesPrioFilter !== 'ALL' ||
    salesOriginFilter !== 'ALL'
  );

  const handleClearSalesFilters = () => {
    setSalesSearch('');
    setSalesPayFilter('ALL');
    setSalesStageFilter('ALL');
    setSalesPrioFilter('ALL');
    setSalesOriginFilter('ALL');
  };

  const handleAdvanceProductionStatus = async (sale, nextStatus) => {
    const stageEvent = {
      stage: nextStatus,
      actorId: currentUser?.memberId || currentUser?.id || null,
      actorName: currentUser?.name || 'Colaborador Mega Print',
      actorRole: currentUser?.title || currentUser?.role || '',
      timestamp: new Date().toISOString(),
    };
    try {
      const res = await apiUpdateSaleStatus(sale.id, {
        production_status: nextStatus,
        stage_event: stageEvent,
      }, activeCompany);
      if (res && res.success) {
        setSales(prev =>
          prev.map(s =>
            s.id === sale.id
              ? {
                ...s,
                production_status: nextStatus,
                stage_history: [...(Array.isArray(s.stage_history) ? s.stage_history : []), stageEvent],
              }
              : s
          )
        );
      } else {
        loadData();
      }
    } catch (err) {
      console.warn('Erro ao atualizar status da produção:', err);
      loadData();
    }
  };

  const handleOpenArtModal = (sale) => {
    const rawNotes = sale.production_notes || '';
    const cleanNotes = String(rawNotes)
      .replace(/Gerado\s+a\s+partir\s+do\s+Or[çc]amento\s*#[A-Za-z0-9_-]+\.?\s*/gi, '')
      .trim();

    setSelectedSaleForArt(sale);
    setArtModalData({
      art_url: sale.art_url || '',
      server_link: sale.server_link || '',
      production_notes: cleanNotes
    });
    setIsArtModalOpen(true);
  };

  const handleOpenOrCopyServerLink = async (rawLink) => {
    const link = String(rawLink || '').trim();
    if (!link) return;
    if (/^https?:\/\//i.test(link)) {
      window.open(link, '_blank', 'noopener,noreferrer');
      return;
    }
    try {
      await navigator.clipboard.writeText(link);
      await alertDialog({
        title: 'Caminho do Servidor Copiado!',
        message: `O endereço "${link}" foi copiado. Cole na barra do Explorador de Arquivos (Win + E) para abrir a pasta no Servidor MegaPrint.`,
        variant: 'success',
      });
    } catch {
      await alertDialog({
        title: 'Link do Servidor MegaPrint',
        message: link,
        variant: 'info',
      });
    }
  };

  const handleFilePickArt = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 8 * 1024 * 1024) {
      alert('A imagem selecionada é maior que 8MB. Recomendamos comprimir ou usar link externo do Drive/Canva.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (loadEvt) => {
      setArtModalData(prev => ({ ...prev, art_url: loadEvt.target.result }));
    };
    reader.readAsDataURL(file);
  };

  const handleSaveArtAndNotes = async (e) => {
    if (e) e.preventDefault();
    if (!selectedSaleForArt) return;

    setIsSavingArt(true);
    const hasAnyArtRef =
      (artModalData.art_url && String(artModalData.art_url).trim()) ||
      (artModalData.server_link && String(artModalData.server_link).trim());
    const stageEvent = hasAnyArtRef
      ? {
        stage: 'Arte Anexada',
        actorId: currentUser?.memberId || currentUser?.id || null,
        actorName: currentUser?.name || 'Colaborador Mega Print',
        actorRole: currentUser?.title || currentUser?.role || '',
        timestamp: new Date().toISOString(),
      }
      : null;
    try {
      const res = await apiUpdateSaleStatus(selectedSaleForArt.id, {
        art_url: artModalData.art_url,
        server_link: artModalData.server_link || '',
        production_notes: artModalData.production_notes,
        ...(stageEvent ? { stage_event: stageEvent } : {}),
      }, activeCompany);

      if (res && res.success) {
        setSales(prev => prev.map(s => s.id === selectedSaleForArt.id ? {
          ...s,
          art_url: artModalData.art_url,
          server_link: artModalData.server_link || '',
          production_notes: artModalData.production_notes,
          ...(stageEvent
            ? { stage_history: [...(Array.isArray(s.stage_history) ? s.stage_history : []), stageEvent] }
            : {}),
        } : s));
        setIsArtModalOpen(false);
        setSelectedSaleForArt(null);
      } else {
        alert('Não foi possível salvar os anexos da arte.');
      }
    } catch (err) {
      console.error('Erro ao salvar arte:', err);
      alert('Erro ao salvar arte.');
    } finally {
      setIsSavingArt(false);
    }
  };

  const handleWhatsAppReadyNotification = (item) => {
    const cleanPhone = String(item.client_phone || '').replace(/\D/g, '');
    if (!cleanPhone) {
      alert('Telefone do cliente não cadastrado.');
      return;
    }
    const isMf =
      activeCompany === 'megafilmes' ||
      String(item?.company || '').toLowerCase() === 'megafilmes' ||
      String(item?.code || '').toUpperCase().startsWith('MF');
    const brandName = isMf ? 'Mega Filmes e Fotografia' : 'Mega Print Comunicação Visual';
    const addressLine = isMf
      ? 'Alameda dos Tatus, 155 - Dr. Silvio Leite - Boa Vista / RR'
      : 'Rua Sardinha, 1051, Santa Tereza - Boa Vista / RR';
    const phoneLine = isMf ? '(95) 99815-1738' : '(95) 98121-3537';
    const msg = encodeURIComponent(
      `Olá, *${item.client_name}*! 👋\n\n` +
      `Aqui é da equipe de produção da *${brandName}*.\n` +
      `Informamos que o seu pedido *#${item.code}* está concluído e pronto para retirada! 📦✨\n\n` +
      `📍 *Endereço:* ${addressLine}\n` +
      `📞 *Telefone / WhatsApp:* ${phoneLine}\n\n` +
      `Ficamos à disposição para a entrega!`
    );
    window.open(`https://wa.me/55${cleanPhone}?text=${msg}`, '_blank');
  };

  const handleDeleteClient = async (client) => {
    if (!isManagerOrAdmin) {
      alertDialog('Apenas administradores podem excluir clientes do cadastro.');
      return;
    }

    const confirmed = await confirmDialog({
      title: 'Excluir Cliente',
      message: `Tem certeza que deseja excluir o cliente "${client.name}" do cadastro da Mega Print?\n\nEsta ação desvincula o cadastro de contatos. Os orçamentos e pedidos já emitidos continuarão registrados no histórico financeiro.`,
      confirmText: 'Sim, Excluir',
      cancelText: 'Cancelar',
      isDanger: true,
    });
    if (!confirmed) return;

    try {
      const res = await apiDeleteMegaPrintClient(client.id, activeCompany);
      if (res && res.success) {
        setClients(prev => prev.filter(c => c.id !== client.id));
        alertDialog(`Cliente "${client.name}" excluído com sucesso!`);
      } else {
        alertDialog(res?.message || 'Não foi possível excluir o cliente.');
      }
    } catch (err) {
      console.error('Erro ao excluir cliente:', err);
      alertDialog('Erro de conexão ao excluir cliente.');
    }
  };

  // -------------------------------------------------------------
  // Handlers do Formulário de Orçamento & Itens
  // -------------------------------------------------------------
  const handleOpenNewQuote = (quoteToEdit = null) => {
    if (quoteToEdit) {
      setEditingQuote(quoteToEdit);
      const isCustomPay = quoteToEdit.payment_method && !PAYMENT_PRESETS.includes(quoteToEdit.payment_method);
      const isCustomDead = quoteToEdit.delivery_deadline && !DEADLINE_PRESETS.includes(quoteToEdit.delivery_deadline);
      setIsCustomPayment(Boolean(isCustomPay));
      setIsCustomDeadline(Boolean(isCustomDead));
      setQuoteForm({
        id: quoteToEdit.id,
        code: quoteToEdit.code,
        client_name: quoteToEdit.client_name || '',
        client_phone: formatPhoneBR(quoteToEdit.client_phone || ''),
        client_email: quoteToEdit.client_email || '',
        client_document: formatCpfCnpj(quoteToEdit.client_document || ''),
        client_address: quoteToEdit.client_address || '',
        client_notes: quoteToEdit.client_notes || '',
        seller_name: quoteToEdit.seller_name || currentUser?.name || 'Mega Print',
        issue_date: quoteToEdit.issue_date || new Date().toISOString().split('T')[0],
        expiry_date: quoteToEdit.expiry_date || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        payment_method: quoteToEdit.payment_method || '50% de Entrada + 50% na Entrega',
        delivery_deadline: quoteToEdit.delivery_deadline || '2 a 3 dias úteis',
        notes: quoteToEdit.notes || '',
        discount: quoteToEdit.discount || 0,
        items: Array.isArray(quoteToEdit.items) ? [...quoteToEdit.items] : []
      });
    } else {
      setEditingQuote(null);
      setIsCustomPayment(false);
      setIsCustomDeadline(false);
      setQuoteForm({
        id: '',
        client_name: '',
        client_phone: '',
        client_email: '',
        client_document: '',
        client_address: '',
        client_notes: '',
        seller_name: currentUser?.name || 'Mega Print',
        issue_date: new Date().toISOString().split('T')[0],
        expiry_date: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
        payment_method: '50% de Entrada + 50% na Entrega',
        delivery_deadline: '2 a 3 dias úteis',
        notes: '',
        discount: 0,
        items: []
      });
    }

    // Reseta linha de novo item
    setEditingQuoteItemIndex(null);
    setNewItemRow({
      item_id: '',
      name: '',
      category: 'Impressão',
      calc_type: 'm2',
      width: '',
      height: '',
      m2: 0,
      quantity: 1,
      unit_price: 0,
      finishing: '',
      total: 0
    });

    setDiscountMode('value');
    setDiscountInput('');
    setIsQuoteModalOpen(true);
  };

  // Clona um pedido ou orçamento para gerar um Novo Orçamento (Refazer / Copiar)
  const handleCloneToNewQuote = (record) => {
    const clonedItems = (record.items || []).map((it, idx) => ({
      ...it,
      id: 'clone-' + Date.now() + '-' + idx
    }));

    setEditingQuote(null);
    setQuoteForm({
      id: '',
      code: '',
      client_name: record.client_name || '',
      client_phone: formatPhoneBR(record.client_phone || ''),
      client_email: record.client_email || '',
      client_document: formatCpfCnpj(record.client_document || ''),
      client_address: record.client_address || '',
      client_notes: record.client_notes || '',
      seller_name: currentUser?.name || record.seller_name || 'Mega Print',
      issue_date: new Date().toISOString().split('T')[0],
      expiry_date: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      payment_method: record.payment_method || '50% de Entrada + 50% na Entrega',
      delivery_deadline: record.delivery_deadline || '2 a 3 dias úteis',
      notes: record.notes ? `[Copiado do pedido #${record.code}] ${record.notes}` : `[Copiado do pedido #${record.code}]`,
      discount: Number(record.discount || 0),
      items: clonedItems
    });

    setIsCustomPayment(!PAYMENT_PRESETS.includes(record.payment_method));
    setIsCustomDeadline(!DEADLINE_PRESETS.includes(record.delivery_deadline));
    setDiscountMode('value');
    setDiscountInput('');
    setIsQuoteModalOpen(true);

    alertDialog({
      title: 'Pedido Copiado com Sucesso!',
      message: `Os itens e dados do pedido #${record.code} foram carregados em um Novo Orçamento. Você pode ajustar quantidades, acabamentos, valores ou salvar diretamente!`,
      variant: 'success'
    });
  };

  // Abre novo orçamento já pré-preenchido com os dados do cliente
  const handleNewQuoteForClient = (client) => {
    setEditingQuote(null);
    setQuoteForm({
      id: '',
      code: '',
      client_name: client.name || '',
      client_phone: formatPhoneBR(client.phone || ''),
      client_email: client.email || '',
      client_document: formatCpfCnpj(client.cpf_cnpj || ''),
      client_address: client.address || '',
      client_notes: client.notes || '',
      seller_name: currentUser?.name || 'Mega Print',
      issue_date: new Date().toISOString().split('T')[0],
      expiry_date: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString().split('T')[0],
      payment_method: '50% de Entrada + 50% na Entrega',
      delivery_deadline: '2 a 3 dias úteis',
      notes: '',
      discount: 0,
      items: []
    });

    setIsCustomPayment(false);
    setIsCustomDeadline(false);
    setDiscountMode('value');
    setDiscountInput('');
    setIsQuoteModalOpen(true);
  };

  // Visualiza a Ordem de Serviço Oficial (O.S.) de uma venda aprovada
  const handleViewServiceOrder = (sale) => {
    setPreviewServiceOrder(sale);
  };

  // Visualiza o orçamento original vinculado a uma venda (histórico comercial)
  const handleViewSaleQuote = (sale) => {
    let q = quotes.find(
      (x) =>
        (sale.quote_id && (x.id === sale.quote_id || x.code === sale.quote_id)) ||
        (x.sale_id && x.sale_id === sale.id)
    );

    if (q) {
      setPreviewQuote(q);
      return;
    }

    const syntheticQuote = {
      id: sale.id,
      code: sale.quote_id || sale.code,
      client_name: sale.client_name,
      client_phone: sale.client_phone || '',
      client_email: sale.client_email || '',
      client_document: sale.client_document || '',
      client_address: sale.client_address || '',
      client_notes: sale.client_notes || '',
      seller_name: sale.seller_name || currentUser?.name || 'Mega Print',
      issue_date: sale.sale_date,
      expiry_date: sale.delivery_date || sale.sale_date,
      payment_method: sale.payment_method || (sale.payment_status === 'Pago' ? 'Quitação Integral' : '50% de Entrada + 50% na Entrega'),
      delivery_deadline: sale.delivery_deadline || '2 a 3 dias úteis',
      notes: sale.notes || '',
      items: sale.items || [],
      subtotal: Number(sale.total || 0),
      discount: 0,
      total: Number(sale.total || 0),
      status: 'Aprovado'
    };

    setPreviewQuote(syntheticQuote);
  };

  // Normalizador para reconhecimento inteligente de cliente (ignora maiúsculas e acentos)
  const normalizeClientText = (str) =>
    String(str || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .trim();

  // Sugestões dinâmicas de clientes cadastrados ao digitar no Novo Orçamento
  const quoteClientSuggestions = useMemo(() => {
    const raw = quoteForm.client_name || '';
    const term = normalizeClientText(raw);
    const digits = raw.replace(/\D/g, '');
    if (!term) return clients.slice(0, 8);
    return clients
      .filter((c) => {
        const nameNorm = normalizeClientText(c.name);
        const docDigits = String(c.cpf_cnpj || '').replace(/\D/g, '');
        const phoneDigits = String(c.phone || '').replace(/\D/g, '');
        return (
          nameNorm.includes(term) ||
          (digits.length >= 2 && (docDigits.includes(digits) || phoneDigits.includes(digits)))
        );
      })
      .slice(0, 8);
  }, [clients, quoteForm.client_name]);

  // Verifica se o cliente atual no orçamento já é um cliente cadastrado reconhecido
  const recognizedQuoteClient = useMemo(() => {
    const term = normalizeClientText(quoteForm.client_name);
    if (!term) return null;
    return clients.find((c) => normalizeClientText(c.name) === term) || null;
  }, [clients, quoteForm.client_name]);

  // Aplica todos os dados de um cliente selecionado/reconhecido ao formulário do orçamento
  const handleSelectQuoteClient = (client) => {
    if (!client) return;
    setQuoteForm((prev) => ({
      ...prev,
      client_id: client.id || '',
      client_name: client.name || prev.client_name,
      client_phone: client.phone ? formatPhoneBR(client.phone) : prev.client_phone,
      client_document: client.cpf_cnpj ? formatCpfCnpj(client.cpf_cnpj) : prev.client_document,
      client_email: client.email || prev.client_email || '',
      client_address: client.address || prev.client_address || '',
      client_notes: client.notes || prev.client_notes || ''
    }));
    setShowClientSuggestions(false);
    setHighlightedClientIdx(0);
  };

  // Ao digitar no campo Nome do Cliente: reconhece automaticamente se bater com cliente cadastrado
  const handleQuoteClientNameChange = (value) => {
    const norm = normalizeClientText(value);
    const exactMatch = norm ? clients.find((c) => normalizeClientText(c.name) === norm) : null;

    setQuoteForm((prev) => {
      if (exactMatch) {
        return {
          ...prev,
          client_id: exactMatch.id || '',
          client_name: value,
          client_phone: exactMatch.phone ? formatPhoneBR(exactMatch.phone) : prev.client_phone,
          client_document: exactMatch.cpf_cnpj ? formatCpfCnpj(exactMatch.cpf_cnpj) : prev.client_document,
          client_email: exactMatch.email || prev.client_email || '',
          client_address: exactMatch.address || prev.client_address || '',
          client_notes: exactMatch.notes || prev.client_notes || ''
        };
      }
      return {
        ...prev,
        client_id: '',
        client_name: value
      };
    });

    setShowClientSuggestions(true);
    setHighlightedClientIdx(0);
  };

  // Sugestões em tempo real de Produtos/Serviços ao digitar no campo de busca
  const quoteItemSuggestions = useMemo(() => {
    const term = normalizeClientText(newItemRow.name);
    if (!term) return items.slice(0, 12);
    return items
      .filter((it) => {
        const n = normalizeClientText(it.name);
        const cat = normalizeClientText(it.category);
        const desc = normalizeClientText(it.description);
        return n.includes(term) || cat.includes(term) || desc.includes(term);
      })
      .slice(0, 12);
  }, [items, newItemRow.name]);

  // Verifica se o texto digitado já corresponde exatamente a um item do catálogo
  const exactCatalogMatch = useMemo(() => {
    const term = normalizeClientText(newItemRow.name);
    if (!term) return null;
    return items.find((it) => normalizeClientText(it.name) === term) || null;
  }, [items, newItemRow.name]);

  // Ao digitar no campo de Produto/Serviço do orçamento: consulta a base em tempo real
  const handleQuoteItemSearchChange = (value) => {
    const norm = normalizeClientText(value);
    const exact = norm ? items.find((it) => normalizeClientText(it.name) === norm) : null;

    if (exact) {
      const calcType = exact.calc_type || 'unit';
      const unitPrice = Number(exact.price || 0);
      setNewItemRow((prev) => {
        const qty = parseFloat(prev.quantity) || 1;
        let total = 0;
        let m2 = 0;
        if (calcType === 'm2') {
          const w = parseFloat(prev.width) || 0;
          const h = parseFloat(prev.height) || 0;
          m2 = parseFloat((w * h).toFixed(2));
          const effectiveM2 = exact.min_m2 && m2 < exact.min_m2 ? exact.min_m2 : m2;
          total = parseFloat((effectiveM2 * unitPrice * qty).toFixed(2));
        } else {
          total = parseFloat((qty * unitPrice).toFixed(2));
        }
        return {
          ...prev,
          item_id: exact.id,
          name: value,
          category: exact.category || 'Impressão',
          calc_type: calcType,
          unit_price: unitPrice,
          m2,
          total
        };
      });
    } else {
      setNewItemRow((prev) => ({
        ...prev,
        item_id: '',
        name: value
      }));
    }

    setShowItemSuggestions(true);
    setHighlightedItemIdx(0);
  };

  // Abre o cadastro rápido já pré-preenchido com o texto digitado
  const handleOpenQuickItemFromSearch = (prefillName = '') => {
    setQuickItemForm({
      name: prefillName || newItemRow.name.trim(),
      type: 'product',
      calc_type: newItemRow.calc_type || 'm2',
      category: newItemRow.category || 'Impressão',
      price: newItemRow.unit_price ? String(newItemRow.unit_price) : '',
      description: newItemRow.finishing || ''
    });
    setShowItemSuggestions(false);
    setShowQuickItemCreator(true);
  };

  // Cadastro rápido de Produto/Serviço diretamente durante a confecção do orçamento
  const handleSaveQuickItem = async () => {
    const trimmedName = quickItemForm.name.trim();
    if (!trimmedName) {
      alertDialog({
        title: 'Nome obrigatório',
        message: 'Digite o nome do produto ou serviço para cadastrar.',
        variant: 'warning'
      });
      return;
    }

    setQuickItemSaving(true);
    try {
      const calcType = quickItemForm.calc_type || 'm2';
      const parsedPrice = parseFloat(String(quickItemForm.price || '0').replace(',', '.')) || 0;
      const compDesc = (quickItemForm.description || '').trim();
      const payload = {
        name: trimmedName,
        type: quickItemForm.type || 'product',
        calc_type: calcType,
        category: quickItemForm.category.trim() || 'Impressão',
        price: parsedPrice,
        cost: 0,
        unit_label: calcType === 'm2' ? 'm²' : 'un',
        min_m2: 0,
        description: compDesc,
        stock_qty: 0,
        active: 1
      };

      const res = await apiSaveMegaPrintItem(payload, activeCompany);
      if (res && res.success) {
        const createdId = res.id || `mpi-${Date.now()}`;
        const createdItem = { ...payload, id: createdId };

        // Atualiza catálogo local imediatamente e já seleciona no orçamento
        setItems((prev) => [createdItem, ...prev]);

        setNewItemRow((prev) => {
          const qty = parseFloat(prev.quantity) || 1;
          let m2 = 0;
          let total = 0;
          if (calcType === 'm2') {
            const w = parseFloat(prev.width) || 0;
            const h = parseFloat(prev.height) || 0;
            m2 = parseFloat((w * h).toFixed(2));
            total = parseFloat((m2 * parsedPrice * qty).toFixed(2));
          } else {
            total = parseFloat((qty * parsedPrice).toFixed(2));
          }

          return {
            ...prev,
            item_id: createdId,
            name: createdItem.name,
            category: createdItem.category,
            calc_type: calcType,
            unit_price: parsedPrice,
            finishing: compDesc || prev.finishing,
            m2,
            total
          };
        });

        setQuickItemForm({
          name: '',
          type: 'product',
          calc_type: calcType,
          category: 'Impressão',
          price: '',
          description: ''
        });
        setShowQuickItemCreator(false);
        setShowItemSuggestions(false);
      } else {
        alertDialog({
          title: 'Erro ao cadastrar',
          message: res?.error || 'Não foi possível salvar o produto/serviço no catálogo.',
          variant: 'danger'
        });
      }
    } catch (err) {
      console.error('Erro ao cadastrar produto rápido:', err);
      alertDialog({
        title: 'Erro de conexão',
        message: 'Não foi possível salvar o produto/serviço agora.',
        variant: 'danger'
      });
    } finally {
      setQuickItemSaving(false);
    }
  };

  // Ao selecionar um produto/serviço no dropdown rápido
  const handleSelectCatalogItem = (itemId) => {
    const it = items.find((x) => x.id === itemId);
    if (!it) return;

    const calcType = it.calc_type || 'unit';
    const unitPrice = Number(it.price || 0);

    setNewItemRow((prev) => {
      const qty = prev.quantity || 1;
      let total = 0;
      let m2 = 0;

      if (calcType === 'm2') {
        const w = parseFloat(prev.width) || 0;
        const h = parseFloat(prev.height) || 0;
        m2 = parseFloat((w * h).toFixed(2));
        const effectiveM2 = it.min_m2 && m2 < it.min_m2 ? it.min_m2 : m2;
        total = parseFloat((effectiveM2 * unitPrice * qty).toFixed(2));
      } else {
        total = parseFloat((qty * unitPrice).toFixed(2));
      }

      return {
        ...prev,
        item_id: it.id,
        name: it.name,
        category: it.category,
        calc_type: calcType,
        unit_price: unitPrice,
        m2,
        total
      };
    });
  };

  // Recalcula o item quando medidas ou quantidade mudam
  const handleItemDimChange = (field, val) => {
    setNewItemRow((prev) => {
      const next = { ...prev, [field]: val };
      const qty = parseFloat(field === 'quantity' ? val : next.quantity) || 1;
      const unitPrice = parseFloat(field === 'unit_price' ? val : next.unit_price) || 0;

      if (next.calc_type === 'm2') {
        const w = parseFloat(field === 'width' ? val : next.width) || 0;
        const h = parseFloat(field === 'height' ? val : next.height) || 0;
        const m2 = parseFloat((w * h).toFixed(2));
        next.m2 = m2;
        next.total = parseFloat((m2 * unitPrice * qty).toFixed(2));
      } else {
        next.total = parseFloat((qty * unitPrice).toFixed(2));
      }

      return next;
    });
  };

  // Adicionar item à tabela do orçamento (se o produto não existir no catálogo, cadastra automaticamente na hora!)
  const handleAddItemToQuote = async () => {
    const trimmedName = newItemRow.name.trim();
    if (!trimmedName) {
      alertDialog({ title: 'Atenção', message: 'Informe o nome ou selecione um produto/serviço.', variant: 'warning' });
      return;
    }
    if (newItemRow.calc_type === 'm2' && (!newItemRow.width || !newItemRow.height)) {
      alertDialog({ title: 'Medidas Obrigatórias', message: 'Para itens em m², informe a Largura e a Altura em metros.', variant: 'warning' });
      return;
    }

    let resolvedItemId = newItemRow.item_id;
    let resolvedCategory = newItemRow.category || 'Impressão';

    // Se o item digitado ainda não existe na base de dados, cadastra na hora!
    const existing = items.find(
      (it) => it.id === resolvedItemId || normalizeClientText(it.name) === normalizeClientText(trimmedName)
    );

    if (!existing) {
      try {
        const calcType = newItemRow.calc_type || 'm2';
        const autoPayload = {
          name: trimmedName,
          type: 'product',
          calc_type: calcType,
          category: resolvedCategory,
          price: Number(newItemRow.unit_price) || 0,
          cost: 0,
          unit_label: calcType === 'm2' ? 'm²' : 'un',
          min_m2: 0,
          description: (newItemRow.finishing || '').trim(),
          stock_qty: 0,
          active: 1
        };
        const res = await apiSaveMegaPrintItem(autoPayload, activeCompany);
        if (res && res.success) {
          resolvedItemId = res.id || `mpi-${Date.now()}`;
          setItems((prev) => [{ ...autoPayload, id: resolvedItemId }, ...prev]);
        }
      } catch (err) {
        console.warn('Falha ao auto-cadastrar novo item no catálogo:', err);
      }
    } else {
      resolvedItemId = existing.id;
      resolvedCategory = existing.category || resolvedCategory;
    }

    const itemToAdd = {
      ...newItemRow,
      id: 'it-' + Date.now() + Math.random().toString(36).substr(2, 4),
      item_id: resolvedItemId,
      name: trimmedName,
      category: resolvedCategory,
      quantity: Number(newItemRow.quantity) || 1,
      unit_price: Number(newItemRow.unit_price) || 0,
      total: Number(newItemRow.total) || 0,
      m2: Number(newItemRow.m2) || 0
    };

    setQuoteForm((prev) => {
      if (editingQuoteItemIndex !== null && prev.items[editingQuoteItemIndex]) {
        const updated = [...prev.items];
        updated[editingQuoteItemIndex] = {
          ...itemToAdd,
          id: prev.items[editingQuoteItemIndex].id || itemToAdd.id,
        };
        return { ...prev, items: updated };
      }
      return {
        ...prev,
        items: [...prev.items, itemToAdd]
      };
    });

    setEditingQuoteItemIndex(null);
    setShowItemSuggestions(false);

    // Limpa campos para o próximo item
    setNewItemRow({
      item_id: '',
      name: '',
      category: 'Impressão',
      calc_type: 'm2',
      width: '',
      height: '',
      m2: 0,
      quantity: 1,
      unit_price: 0,
      finishing: '',
      total: 0
    });
  };

  const handleEditItemFromQuote = (index) => {
    const it = quoteForm.items[index];
    if (!it) return;
    setEditingQuoteItemIndex(index);
    setNewItemRow({
      item_id: it.item_id || '',
      name: it.name || '',
      category: it.category || 'Impressão',
      calc_type: it.calc_type || 'unit',
      width: it.width !== undefined && it.width !== null ? String(it.width) : '',
      height: it.height !== undefined && it.height !== null ? String(it.height) : '',
      m2: Number(it.m2) || 0,
      quantity: Number(it.quantity) || 1,
      unit_price: Number(it.unit_price) || 0,
      finishing: it.finishing || '',
      total: Number(it.total) || 0
    });
    setShowItemSuggestions(false);
  };

  const handleCancelEditQuoteItem = () => {
    setEditingQuoteItemIndex(null);
    setNewItemRow({
      item_id: '',
      name: '',
      category: 'Impressão',
      calc_type: 'm2',
      width: '',
      height: '',
      m2: 0,
      quantity: 1,
      unit_price: 0,
      finishing: '',
      total: 0
    });
  };

  const handleRemoveItemFromQuote = (index) => {
    setQuoteForm((prev) => {
      const nextItems = [...prev.items];
      nextItems.splice(index, 1);
      return { ...prev, items: nextItems };
    });
    if (editingQuoteItemIndex === index) {
      handleCancelEditQuoteItem();
    } else if (editingQuoteItemIndex !== null && index < editingQuoteItemIndex) {
      setEditingQuoteItemIndex((prev) => (prev !== null ? prev - 1 : null));
    }
  };

  // Subtotal e Total Geral do Orçamento em edição
  const quoteSubtotal = useMemo(() => {
    return quoteForm.items.reduce((acc, it) => acc + (Number(it.total) || 0), 0);
  }, [quoteForm.items]);

  const quoteTotal = useMemo(() => {
    const disc = Number(quoteForm.discount) || 0;
    return Math.max(0, quoteSubtotal - disc);
  }, [quoteSubtotal, quoteForm.discount]);

  const selectedPayment = useMemo(
    () => PAYMENT_OPTIONS.find((o) => o.label === quoteForm.payment_method) || null,
    [quoteForm.payment_method]
  );

  // Desconto em % acompanha o subtotal automaticamente
  useEffect(() => {
    if (discountMode !== 'percent') return;
    const pct = Math.min(100, Math.max(0, parseFloat(String(discountInput).replace(',', '.')) || 0));
    const val = Math.round(quoteSubtotal * pct) / 100;
    setQuoteForm((prev) => (prev.discount === val ? prev : { ...prev, discount: val }));
  }, [discountMode, discountInput, quoteSubtotal]);

  // Salvar Orçamento
  const handleSaveQuote = async (e) => {
    e.preventDefault();
    if (!quoteForm.client_name.trim()) {
      await alertDialog({ title: 'Campo Obrigatório', message: 'Por favor, informe o nome do cliente.', variant: 'warning' });
      return;
    }
    if (quoteForm.items.length === 0) {
      await alertDialog({ title: 'Adicione Itens', message: 'O orçamento precisa ter pelo menos 1 produto ou serviço adicionado.', variant: 'warning' });
      return;
    }

    try {
      const payload = {
        ...quoteForm,
        subtotal: quoteSubtotal,
        total: quoteTotal
      };
      const res = await apiSaveMegaPrintQuote(payload, activeCompany);
      if (res && res.success) {
        setIsQuoteModalOpen(false);
        loadData();
      } else {
        alertDialog({ title: 'Erro', message: res?.error || 'Não foi possível salvar o orçamento.', variant: 'danger' });
      }
    } catch (err) {
      alertDialog({ title: 'Erro de Conexão', message: 'Falha ao salvar orçamento no servidor.', variant: 'danger' });
    }
  };

  // Excluir Orçamento
  const handleDeleteQuote = async (quote) => {
    const ok = await confirmDialog({
      title: 'Excluir Orçamento',
      message: `Tem certeza que deseja excluir o orçamento #${quote.code} de ${quote.client_name}?`,
      confirmText: 'Sim, Excluir',
      cancelText: 'Cancelar',
      variant: 'danger'
    });
    if (!ok) return;

    try {
      const res = await apiDeleteMegaPrintQuote(quote.id, activeCompany);
      if (res && res.success) {
        loadData();
      }
    } catch (err) {
      alertDialog({ title: 'Erro', message: 'Falha ao excluir orçamento.', variant: 'danger' });
    }
  };

  // Excluir Registro Entregue / Ordem Finalizada (Exclusivo para Administrador)
  const handleDeleteDeliveredOrder = async (order) => {
    if (!isStrictAdmin || !order?.id) return;
    const ok = await confirmDialog({
      title: 'Excluir Registro Entregue',
      message: `Deseja excluir permanentemente o registro entregue #${order.code} (${order.client_name || 'Cliente'})? Esta ação removerá o pedido da fila de produção e do histórico de vendas.`,
      confirmText: 'Sim, Excluir Registro',
      cancelText: 'Cancelar',
      variant: 'danger'
    });
    if (!ok) return;

    try {
      const res = await apiDeleteMegaPrintSale(order.id, activeCompany);
      if (res && res.success) {
        loadData();
      } else {
        await alertDialog({
          title: 'Erro ao Excluir',
          message: res?.message || 'Não foi possível excluir o registro entregue.',
          variant: 'danger'
        });
      }
    } catch (err) {
      await alertDialog({
        title: 'Erro de Conexão',
        message: 'Falha ao excluir o registro entregue.',
        variant: 'danger'
      });
    }
  };

  // Abre modal de aprovação de Orçamento -> Ordem de Serviço (com Data de Entrada na Fila & Prazo)
  const handleConvertToSale = (quote) => {
    const todayIso = new Date().toISOString().split('T')[0];
    const suggestedDelivery = computeDeliveryDateFromDeadline(todayIso, quote.delivery_deadline);
    const totalNum = Number(quote.total) || 0;
    const pm = String(quote.payment_method || '').toLowerCase();
    let suggestedPaid = totalNum;
    if (pm.includes('50%')) suggestedPaid = Number((totalNum * 0.5).toFixed(2));
    else if (pm.includes('30%')) suggestedPaid = Number((totalNum * 0.3).toFixed(2));
    else if (pm.includes('boleto') || pm.includes('empenho') || pm.includes('fatur')) suggestedPaid = 0;

    const dlText = String(quote.delivery_deadline || '').toLowerCase();
    const suggestedPrio =
      dlText.includes('express') || dlText.includes('mesmo dia') || dlText.includes('urgente')
        ? 'urgent'
        : 'normal';

    setApprovingQuote(quote);
    setApprovalForm({
      production_start_date: todayIso,
      delivery_date: suggestedDelivery,
      production_priority: suggestedPrio,
      paid_amount: suggestedPaid,
      production_notes: '',
    });
  };

  const handleConfirmConvertQuoteToSale = async (e) => {
    e.preventDefault();
    if (!approvingQuote) return;
    setIsConvertingQuote(true);
    try {
      const res = await apiConvertQuoteToSale(
        approvingQuote.id,
        {
          production_start_date: approvalForm.production_start_date,
          delivery_date: approvalForm.delivery_date,
          production_priority: approvalForm.production_priority || 'normal',
          delivery_deadline: approvingQuote.delivery_deadline || '',
          payment_method: approvingQuote.payment_method || '',
          paid_amount: Number(approvalForm.paid_amount) || 0,
          production_notes: approvalForm.production_notes || '',
        },
        activeCompany
      );
      if (res && res.success) {
        const alerts = Array.isArray(res.stock_alerts) ? res.stock_alerts : [];
        setApprovingQuote(null);
        if (previewQuote) setPreviewQuote(null);
        await loadData(activeCompany);
        setActiveSubTab('sales');

        let alertText = '';
        if (alerts.length > 0) {
          const listStr = alerts
            .map((a) => `• ${a.name}: saldo ${a.current_qty} ${a.unit} (mín: ${a.min_qty} ${a.unit})`)
            .join('\n');
          alertText = `\n\n⚠️ ALERTA DO ALMOXARIFADO (Providenciar Reposição):\n${listStr}`;
        }

        await alertDialog({
          title: `Ordem de Serviço #${res.sale_code} Gerada!`,
          message: `${res.message || 'Orçamento aprovado e programado na fila de produção!'}${alertText}`,
          variant: alerts.length > 0 ? 'warning' : 'success',
        });
      } else {
        await alertDialog({
          title: 'Erro',
          message: res?.error || 'Não foi possível gerar a Ordem de Serviço.',
          variant: 'danger',
        });
      }
    } catch {
      await alertDialog({
        title: 'Erro de Conexão',
        message: 'Falha ao aprovar orçamento.',
        variant: 'danger',
      });
    } finally {
      setIsConvertingQuote(false);
    }
  };

  // Compartilhar Orçamento no WhatsApp
  const handleShareQuoteWhatsApp = (quote) => {
    const phone = (quote.client_phone || '').replace(/\D/g, '');
    const isMf =
      activeCompany === 'megafilmes' ||
      String(quote?.company || '').toLowerCase() === 'megafilmes' ||
      String(quote?.code || '').toUpperCase().startsWith('MF-');
    let text = `*ORÇAMENTO ${isMf ? 'MEGAFILMES' : 'MEGA PRINT'} — #${quote.code}*\n`;
    text += `Olá, *${quote.client_name}*! Segue a proposta comercial solicitada:\n\n`;

    (quote.items || []).forEach((it, idx) => {
      text += `*${idx + 1}. ${it.name}*\n`;
      if (it.calc_type === 'm2') {
        text += `   Medidas: ${it.width}m x ${it.height}m (${it.m2}m²)\n`;
      }
      text += `   Qtd: ${it.quantity} un | Subtotal: R$ ${Number(it.total).toFixed(2)}\n`;
      if (it.finishing) text += `   Acabamento: ${it.finishing}\n`;
    });

    if (quote.discount > 0) {
      text += `\nSubtotal: R$ ${Number(quote.subtotal).toFixed(2)}`;
      text += `\nDesconto Especial: -R$ ${Number(quote.discount).toFixed(2)}`;
    }
    text += `\n*VALOR TOTAL: R$ ${Number(quote.total).toFixed(2)}*\n\n`;
    text += `💳 Condições: ${quote.payment_method || 'À vista Pix'}\n`;
    text += `⏱️ Prazo de Entrega: ${quote.delivery_deadline || '2 a 3 dias úteis'}\n`;
    text += `📅 Validade da Proposta: até ${formatDateBR(quote.expiry_date)}\n\n`;
    text += `Ficamos à disposição para fecharmos o pedido! Equipe ${isMf ? 'MegaFilmes' : 'Mega Print'}.`;

    const encoded = encodeURI(text);
    const url = phone ? `https://wa.me/55${phone}?text=${encoded}` : `https://wa.me/?text=${encoded}`;
    window.open(url, '_blank');
  };

  // -------------------------------------------------------------
  // Renderização de Badges de Status
  // -------------------------------------------------------------
  const renderStatusBadge = (status, expiryDate) => {
    const isExpired = status !== 'Aprovado' && status !== 'Cancelado' && expiryDate && expiryDate < new Date().toISOString().split('T')[0];

    if (isExpired) {
      return (
        <span className="mp-badge mp-badge-expired">
          <Clock size={12} /> Vencido ({formatDateBR(expiryDate)})
        </span>
      );
    }
    if (status === 'Aprovado') {
      return (
        <span className="mp-badge mp-badge-approved">
          <CheckCircle size={12} /> Aprovado / Venda
        </span>
      );
    }
    if (status === 'Recusado' || status === 'Cancelado') {
      return (
        <span className="mp-badge mp-badge-cancelled">
          <XCircle size={12} /> Cancelado
        </span>
      );
    }
    return (
      <span className="mp-badge mp-badge-pending">
        <Clock size={12} /> Ativo / Pendente
      </span>
    );
  };

  return (
    <div className={`megaprint-container ${isMegaFilmes ? 'is-megafilmes-mode' : 'is-megaprint-mode'}`}>
      {/* CABEÇALHO DO MÓDULO COMERCIAL */}
      <div className="megaprint-header">
        <div className="mp-header-left">
          {isMegaFilmes ? (
            <div className="mp-logo-showcase is-megafilmes">
              <div className="mp-logo-glow is-megafilmes" aria-hidden="true" />
              <div className="mp-logo-frame is-megafilmes">
                <img
                  src="/assets/megafilmes-logo-dark.png"
                  alt="Mega Filmes e Fotografia"
                  className="mp-logo-img mp-logo-dark"
                />
                <img
                  src="/assets/megafilmes-logo-light.png"
                  alt="Mega Filmes e Fotografia"
                  className="mp-logo-img mp-logo-light"
                />
              </div>
            </div>
          ) : (
            <div className="mp-logo-showcase">
              <div className="mp-logo-glow" aria-hidden="true" />
              <div className="mp-logo-frame">
                <img
                  src="/assets/megaprint-logo-dark.png"
                  alt="Mega Print — Sua Gráfica Rápida"
                  className="mp-logo-img mp-logo-dark"
                />
                <img
                  src="/assets/megaprint-logo-light.png?v=20261130_2"
                  alt="Mega Print — Sua Gráfica Rápida"
                  className="mp-logo-img mp-logo-light"
                />
              </div>
            </div>
          )}
          <div className="mp-brand-titles">
            <div className="mp-brand-main">
              <strong>Central Comercial</strong>
              <span className="mp-tag">
                {isMegaFilmes ? 'Audiovisual & Produção' : 'Comunicação Visual & Gráfica'}
              </span>
            </div>
            <span className="mp-sub">
              {isMegaFilmes
                ? 'Módulo Integrado de Vendas, Orçamentos e Projetos — MegaFilmes'
                : 'Módulo Integrado de Vendas, Orçamentos e Pedidos'}
            </span>
            <div className="mp-cmyk-bar" aria-hidden="true">
              {isMegaFilmes ? (
                <>
                  <i style={{ background: '#fbbf24' }} />
                  <i style={{ background: '#f59e0b' }} />
                  <i style={{ background: '#ea580c' }} />
                  <i style={{ background: '#fef3c7' }} />
                </>
              ) : (
                <>
                  <i style={{ background: '#00b4ff' }} />
                  <i style={{ background: '#ec1c8c' }} />
                  <i style={{ background: '#ffc61a' }} />
                  <i style={{ background: '#e2e8f0' }} />
                </>
              )}
            </div>
          </div>
        </div>

        <div className="mp-header-right" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          {isStrictAdmin && typeof onChangeCompany === 'function' && (
            <div className="mp-company-switcher" role="group" aria-label="Alternar empresa da Central Comercial">
              <button
                type="button"
                className={`mp-cs-btn is-print ${!isMegaFilmes ? 'is-active' : ''}`}
                onClick={() => onChangeCompany('megaprint')}
                title="Alternar para Central Comercial da Mega Print"
              >
                <Printer size={14} />
                <span>Mega Print</span>
              </button>
              <button
                type="button"
                className={`mp-cs-btn is-filmes ${isMegaFilmes ? 'is-active' : ''}`}
                onClick={() => onChangeCompany('megafilmes')}
                title="Alternar para Central Comercial da MegaFilmes"
              >
                <Film size={14} />
                <span>MegaFilmes</span>
              </button>
            </div>
          )}

          {!isMegaFilmes && (
            <button
              type="button"
              className="mp-btn-tv-dashboard"
              onClick={handleOpenTvDashboard}
              title="Abrir Dashboard da Fila de Produção em nova aba para TV do salão de impressão e acabamento"
            >
              <Tv size={16} />
              <span>Painel TV (Produção)</span>
              <ExternalLink size={13} style={{ opacity: 0.8 }} />
            </button>
          )}

          {isMegaFilmes && (
            <button
              type="button"
              className="mp-btn-tv-dashboard"
              onClick={handleOpenTvDashboard}
              title="Abrir Painel TV de Serviços da MegaFilmes (missões em campo, agenda e pós-produção) em nova aba"
            >
              <Tv size={16} />
              <span>Painel TV (Serviços)</span>
              <ExternalLink size={13} style={{ opacity: 0.8 }} />
            </button>
          )}

          {isManagerOrAdmin ? (
            <div className="mp-header-actions-group" style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              {!isMegaFilmes && typeof onOpenQuickSale === 'function' && (
                <button
                  type="button"
                  className="mp-btn-quick-sale"
                  onClick={onOpenQuickSale}
                  title="Registrar Venda Rápida / Balcão sem precisar emitir orçamento"
                >
                  <Zap size={16} />
                  <span>Venda Rápida</span>
                </button>
              )}
              <button
                type="button"
                className="mp-btn-action-primary"
                onClick={() => handleOpenNewQuote()}
              >
                <Plus size={16} />
                <span>Novo Orçamento</span>
              </button>
            </div>
          ) : (
            <div className="mp-collab-badge">
              <Flame size={15} className="text-orange" />
              <span>Painel da Equipe de Produção</span>
            </div>
          )}
        </div>
      </div>

      {/* NAVEGAÇÃO ENTRE SUB-ABAS ACIMA DOS CARDS KPI (VISÍVEL QUANDO NÃO ESTÁ INTEGRADA AO TOPO DO COLABORADOR) */}
      {!hideSubNavTabs && (
        <div className="mp-nav-toolbar mp-nav-toolbar-above-kpis">
          <div className="mp-nav-tabs">
            <button
              type="button"
              className={`mp-nav-tab ${activeSubTab === 'queue' ? 'is-active' : ''}`}
              onClick={() => setActiveSubTab('queue')}
            >
              <Flame size={15} className="text-orange" />
              <span>Fila de Produção</span>
              <span className={`mp-tab-pill ${queueStats.urgentCount > 0 ? 'mp-tab-pill-urgent' : ''}`}>
                {queueStats.activeInQueue}
              </span>
            </button>

            {isManagerOrAdmin && (
              <>
                <button
                  type="button"
                  className={`mp-nav-tab ${activeSubTab === 'quotes' ? 'is-active' : ''}`}
                  onClick={() => setActiveSubTab('quotes')}
                >
                  <FileText size={15} />
                  <span>Orçamentos</span>
                  <span className="mp-tab-pill">{quotes.length}</span>
                </button>

                <button
                  type="button"
                  className={`mp-nav-tab ${activeSubTab === 'sales' ? 'is-active' : ''}`}
                  onClick={() => setActiveSubTab('sales')}
                >
                  <ShoppingBag size={15} />
                  <span>Vendas &amp; Produção</span>
                  <span className="mp-tab-pill">{sales.length}</span>
                </button>
              </>
            )}

            <div className="mp-products-dropdown-wrap" style={{ position: 'relative' }} ref={productsMenuRef}>
              <button
                type="button"
                className={`mp-nav-tab ${activeSubTab === 'items' || activeSubTab === 'stock' || activeSubTab === 'restock' ? 'is-active' : ''}`}
                onClick={() => setIsProductsMenuOpen((v) => !v)}
              >
                <Layers size={15} />
                <span>
                  {activeSubTab === 'stock'
                    ? 'Produtos • Almoxarifado'
                    : activeSubTab === 'restock'
                      ? 'Produtos • Reposição'
                      : 'Produtos & Serviços'}
                </span>
                <span className={`mp-tab-pill ${lowStockCount > 0 ? 'mp-tab-pill-urgent' : ''}`}>
                  {lowStockCount > 0 ? `🚨 ${lowStockCount}` : items.length}
                </span>
                <ChevronDown size={13} style={{ marginLeft: 2, opacity: 0.75 }} />
              </button>

              {isProductsMenuOpen && (
                <div className="mp-products-submenu">
                  <button
                    type="button"
                    className={`mp-psub-item ${activeSubTab === 'items' ? 'active' : ''}`}
                    onClick={() => {
                      setActiveSubTab('items');
                      setIsProductsMenuOpen(false);
                    }}
                  >
                    <Layers size={15} className="text-blue" />
                    <div>
                      <strong>Catálogo de Produtos &amp; Serviços</strong>
                      <small>Tabela comercial, preços m²/un e vínculos ({items.length})</small>
                    </div>
                  </button>

                  <button
                    type="button"
                    className={`mp-psub-item ${activeSubTab === 'stock' ? 'active' : ''}`}
                    onClick={() => {
                      setActiveSubTab('stock');
                      setIsProductsMenuOpen(false);
                    }}
                  >
                    <Package size={15} className="text-orange" />
                    <div>
                      <strong>Almoxarifado &amp; Estoque</strong>
                      <small>Insumos, canecas, lonas, entradas e estoque mínimo ({stock.length})</small>
                    </div>
                  </button>

                  <button
                    type="button"
                    className={`mp-psub-item ${activeSubTab === 'restock' ? 'active' : ''}`}
                    onClick={() => {
                      setActiveSubTab('restock');
                      setIsProductsMenuOpen(false);
                    }}
                  >
                    <AlertTriangle size={15} style={{ color: lowStockCount > 0 ? '#f87171' : '#34d399', flexShrink: 0 }} />
                    <div>
                      <strong>Alertas &amp; Lista de Reposição</strong>
                      <small>
                        {lowStockCount > 0
                          ? `${lowStockCount} insumo(s) abaixo do mínimo p/ comprar`
                          : 'Lista de compras, prevenção e estoque 100% em dia'}
                      </small>
                    </div>
                    {lowStockCount > 0 ? (
                      <span className="mp-psub-alert-badge">🚨 {lowStockCount}</span>
                    ) : (
                      <span className="mp-psub-ok-badge">Em dia</span>
                    )}
                  </button>
                </div>
              )}
            </div>

            {isManagerOrAdmin && (
              <>
                <button
                  type="button"
                  className={`mp-nav-tab ${activeSubTab === 'clients' ? 'is-active' : ''}`}
                  onClick={() => setActiveSubTab('clients')}
                >
                  <User size={15} />
                  <span>Clientes</span>
                  <span className="mp-tab-pill">{clients.length}</span>
                </button>

                {canViewReports && (
                  <button
                    type="button"
                    className={`mp-nav-tab mp-nav-tab-reports ${activeSubTab === 'reports' ? 'is-active' : ''}`}
                    onClick={() => setActiveSubTab('reports')}
                    title="Relatórios Gerenciais, Gráficos, Fluxo de Caixa, Conciliação e DRE"
                  >
                    <BarChart3 size={15} />
                    <span>Relatórios</span>
                    <span className="mp-tab-pill mp-tab-pill-bi">BI</span>
                  </button>
                )}
              </>
            )}
          </div>

          {/* CONTROLES DE VISUALIZAÇÃO DA FILA DE PRODUÇÃO */}
          {activeSubTab === 'queue' && (
            <div className="mp-view-toggles">
              <button
                type="button"
                className={`mp-view-btn ${queueViewMode === 'kanban' ? 'active' : ''}`}
                onClick={() => setQueueViewMode('kanban')}
                title="Quadro Kanban por Estágios"
              >
                <Kanban size={13} />
                <span>Kanban</span>
              </button>
              <button
                type="button"
                className={`mp-view-btn ${queueViewMode === 'cards' ? 'active' : ''}`}
                onClick={() => setQueueViewMode('cards')}
                title="Fila Detalhada em Cards com Barra"
              >
                <LayoutGrid size={13} />
                <span>Cards</span>
              </button>
              <button
                type="button"
                className={`mp-view-btn ${queueViewMode === 'table' ? 'active' : ''}`}
                onClick={() => setQueueViewMode('table')}
                title="Tabela Operacional Compacta"
              >
                <List size={13} />
                <span>Tabela</span>
              </button>
              {queueViewMode !== 'table' && (
                <button
                  type="button"
                  className={`mp-view-btn mp-view-btn-collapse ${areAllVisibleQueueCardsCollapsed ? 'is-collapsed-active' : ''}`}
                  onClick={handleToggleAllQueueCollapsed}
                  title={
                    areAllVisibleQueueCardsCollapsed
                      ? 'Expandir os detalhes de todos os cards da Fila de Produção'
                      : 'Recolher os detalhes de todos os cards da Fila de Produção'
                  }
                >
                  {areAllVisibleQueueCardsCollapsed ? <ChevronsUpDown size={13} /> : <ChevronsDownUp size={13} />}
                  <span>{areAllVisibleQueueCardsCollapsed ? 'Expandir Todos' : 'Recolher Todos'}</span>
                </button>
              )}
              <button
                type="button"
                className="mp-view-btn mp-view-btn-tv"
                onClick={handleOpenTvDashboard}
                title={
                  isMegaFilmes
                    ? 'Abrir Painel TV de Serviços da MegaFilmes em nova aba do navegador'
                    : 'Abrir Painel TV da Fila de Produção em nova aba do navegador'
                }
              >
                <Tv size={13} />
                <span>Abrir Modo TV</span>
                <ExternalLink size={11} />
              </button>
            </div>
          )}

          {/* CONTROLES DE VISUALIZAÇÃO (TABELA, CARDS, LISTA) - APENAS NA ABA ORÇAMENTOS */}
          {activeSubTab === 'quotes' && isManagerOrAdmin && (
            <div className="mp-view-toggles">
              <button
                type="button"
                className={`mp-view-btn ${viewMode === 'table' ? 'active' : ''}`}
                onClick={() => setViewMode('table')}
                title="Visualização em Tabela"
              >
                Tabela
              </button>
              <button
                type="button"
                className={`mp-view-btn ${viewMode === 'cards' ? 'active' : ''}`}
                onClick={() => setViewMode('cards')}
                title="Visualização em Cards"
              >
                Card
              </button>
              <button
                type="button"
                className={`mp-view-btn ${viewMode === 'list' ? 'active' : ''}`}
                onClick={() => setViewMode('list')}
                title="Visualização em Lista Agrupada"
              >
                Lista
              </button>
            </div>
          )}
        </div>
      )}

      {/* KPI STATS CARDS (Dinâmicos: Fila de Produção ou Gestão Comercial; ocultos em Relatórios BI, Catálogo, Almoxarifado e Reposição para manter o submenu sempre fixo no topo) */}
      {activeSubTab === 'reports' || activeSubTab === 'items' || activeSubTab === 'stock' || activeSubTab === 'restock' || activeSubTab === 'warehouse' ? null : activeSubTab === 'queue' ? (
        <div className="mp-kpi-grid mp-kpi-grid-5 mp-kpi-grid-hero">
          <div
            className={`mp-kpi-card mp-kpi-hero-card tone-cyan ${queueFilter === 'ACTIVE' ? 'is-active-filter' : ''}`}
            onClick={() => setQueueFilter('ACTIVE')}
          >
            <div className="mp-kpi-hero-top">
              <span className="mp-kpi-hero-title">Em Produção na Gráfica</span>
              <span className="mp-kpi-hero-icon">
                <Package size={21} />
              </span>
            </div>
            <div className="mp-kpi-hero-value">{queueStats.activeInQueue}</div>
            <div className="mp-kpi-hero-sub">
              <span>✅ {queueStats.deliveredCount} concluída(s) / entregue(s)</span>
            </div>
          </div>

          <div
            className={`mp-kpi-card mp-kpi-hero-card tone-red ${queueStats.urgentCount > 0 ? 'has-live-alert' : ''} ${queueFilter === 'URGENT' ? 'is-active-filter' : ''}`}
            onClick={() => setQueueFilter('URGENT')}
          >
            <div className="mp-kpi-hero-top">
              <span className="mp-kpi-hero-title">🚨 Urgentes / Hoje</span>
              <span className="mp-kpi-hero-icon">
                <Flame size={21} />
              </span>
            </div>
            <div className="mp-kpi-hero-value">{queueStats.urgentCount}</div>
            <div className="mp-kpi-hero-sub">
              <span>
                {queueStats.urgentCount > 0 ? 'Prioridade máxima na esteira!' : 'Sem atrasos ou urgências'}
              </span>
            </div>
          </div>

          <div
            className={`mp-kpi-card mp-kpi-hero-card tone-magenta ${queueFilter === 'PROD' ? 'is-active-filter' : ''}`}
            onClick={() => setQueueFilter('PROD')}
          >
            <div className="mp-kpi-hero-top">
              <span className="mp-kpi-hero-title">🖨️ Na Máquina / Impressão</span>
              <span className="mp-kpi-hero-icon">
                <Printer size={21} />
              </span>
            </div>
            <div className="mp-kpi-hero-value">{queueStats.inProdCount}</div>
            <div className="mp-kpi-hero-sub">
              <span>✂️ {queueStats.finishingCount} ordem(ns) em acabamento</span>
            </div>
          </div>

          <div
            className={`mp-kpi-card mp-kpi-hero-card tone-emerald ${queueFilter === 'READY' ? 'is-active-filter' : ''}`}
            onClick={() => setQueueFilter('READY')}
          >
            <div className="mp-kpi-hero-top">
              <span className="mp-kpi-hero-title">📦 Prontos p/ Retirada</span>
              <span className="mp-kpi-hero-icon">
                <PackageCheck size={21} />
              </span>
            </div>
            <div className="mp-kpi-hero-value">{queueStats.readyCount}</div>
            <div className="mp-kpi-hero-sub">
              <span>Liberados na expedição / balcão</span>
            </div>
          </div>

          <div
            className="mp-kpi-card mp-kpi-hero-card tone-cmyk"
            title="Volume total de metragem em processamento ativo na gráfica"
          >
            <div className="mp-kpi-hero-top">
              <span className="mp-kpi-hero-title">📐 Metragem em Produção</span>
              <span className="mp-kpi-hero-icon">
                <Ruler size={21} />
              </span>
            </div>
            <div className="mp-kpi-hero-value">
              {queueStats.totalM2 > 0 ? queueStats.totalM2.toFixed(2) : '0.00'}
              <small className="mp-kpi-hero-unit">m²</small>
            </div>
            <div className="mp-kpi-hero-sub">
              <span>Área ativa em impressão e refile</span>
            </div>
          </div>
        </div>
      ) : (
        <div className="mp-kpi-grid mp-kpi-grid-hero">
          <div
            className={`mp-kpi-card mp-kpi-hero-card tone-cyan ${statusFilter === 'ALL' ? 'is-active-filter' : ''}`}
            onClick={() => setStatusFilter('ALL')}
          >
            <div className="mp-kpi-hero-top">
              <span className="mp-kpi-hero-title">Total Emitidos</span>
              <span className="mp-kpi-hero-icon">
                <FileText size={21} />
              </span>
            </div>
            <div className="mp-kpi-hero-value">{metrics.totalQuotes}</div>
            <div className="mp-kpi-hero-sub">
              <span>Volume orçado: <strong>{formatBRL(metrics.totalPotential)}</strong></span>
            </div>
          </div>

          <div
            className={`mp-kpi-card mp-kpi-hero-card tone-amber ${statusFilter === 'Pendente' ? 'is-active-filter' : ''}`}
            onClick={() => setStatusFilter('Pendente')}
          >
            <div className="mp-kpi-hero-top">
              <span className="mp-kpi-hero-title">Pendentes</span>
              <span className="mp-kpi-hero-icon">
                <Clock size={21} />
              </span>
            </div>
            <div className="mp-kpi-hero-value">{metrics.pendingCount}</div>
            <div className="mp-kpi-hero-sub">
              <span>Aguardando aprovação do cliente</span>
            </div>
          </div>

          <div
            className={`mp-kpi-card mp-kpi-hero-card tone-red ${metrics.expiredCount > 0 ? 'has-live-alert' : ''} ${statusFilter === 'Vencido' ? 'is-active-filter' : ''}`}
            onClick={() => setStatusFilter('Vencido')}
          >
            <div className="mp-kpi-hero-top">
              <span className="mp-kpi-hero-title">Vencidos</span>
              <span className="mp-kpi-hero-icon">
                <XCircle size={21} />
              </span>
            </div>
            <div className="mp-kpi-hero-value">{metrics.expiredCount}</div>
            <div className="mp-kpi-hero-sub">
              <span>
                {metrics.expiredCount > 0 ? 'Prazo expirado • Fazer follow-up' : 'Nenhum orçamento vencido'}
              </span>
            </div>
          </div>

          <div
            className={`mp-kpi-card mp-kpi-hero-card tone-emerald ${statusFilter === 'Aprovado' ? 'is-active-filter' : ''}`}
            onClick={() => setStatusFilter('Aprovado')}
          >
            <div className="mp-kpi-hero-top">
              <span className="mp-kpi-hero-title">Aprovados (Vendas)</span>
              <span className="mp-kpi-hero-icon">
                <ShoppingBag size={21} />
              </span>
            </div>
            <div className="mp-kpi-hero-value">{metrics.approvedCount}</div>
            <div className="mp-kpi-hero-sub">
              <span>Faturamento: <strong>{formatBRL(metrics.approvedRevenue)}</strong></span>
            </div>
          </div>
        </div>
      )}

      {/* CONTROLES DE VISUALIZAÇÃO QUANDO O MENU DE SUB-ABAS JÁ ESTÁ NO TOPO (COLABORADOR MEGA PRINT) */}
      {hideSubNavTabs && (activeSubTab === 'queue' || (activeSubTab === 'quotes' && isManagerOrAdmin)) && (
        <div className="mp-nav-toolbar mp-nav-toolbar-toggles-only">
          {activeSubTab === 'queue' && (
            <div className="mp-view-toggles">
              <button
                type="button"
                className={`mp-view-btn ${queueViewMode === 'kanban' ? 'active' : ''}`}
                onClick={() => setQueueViewMode('kanban')}
                title="Quadro Kanban por Estágios"
              >
                <Kanban size={13} />
                <span>Kanban</span>
              </button>
              <button
                type="button"
                className={`mp-view-btn ${queueViewMode === 'cards' ? 'active' : ''}`}
                onClick={() => setQueueViewMode('cards')}
                title="Fila Detalhada em Cards com Barra"
              >
                <LayoutGrid size={13} />
                <span>Cards</span>
              </button>
              <button
                type="button"
                className={`mp-view-btn ${queueViewMode === 'table' ? 'active' : ''}`}
                onClick={() => setQueueViewMode('table')}
                title="Tabela Operacional Compacta"
              >
                <List size={13} />
                <span>Tabela</span>
              </button>
              {queueViewMode !== 'table' && (
                <button
                  type="button"
                  className={`mp-view-btn mp-view-btn-collapse ${areAllVisibleQueueCardsCollapsed ? 'is-collapsed-active' : ''}`}
                  onClick={handleToggleAllQueueCollapsed}
                  title={
                    areAllVisibleQueueCardsCollapsed
                      ? 'Expandir os detalhes de todos os cards da Fila de Produção'
                      : 'Recolher os detalhes de todos os cards da Fila de Produção'
                  }
                >
                  {areAllVisibleQueueCardsCollapsed ? <ChevronsUpDown size={13} /> : <ChevronsDownUp size={13} />}
                  <span>{areAllVisibleQueueCardsCollapsed ? 'Expandir Todos' : 'Recolher Todos'}</span>
                </button>
              )}
              <button
                type="button"
                className="mp-view-btn mp-view-btn-tv"
                onClick={handleOpenTvDashboard}
                title={
                  isMegaFilmes
                    ? 'Abrir Painel TV de Serviços da MegaFilmes em nova aba do navegador'
                    : 'Abrir Painel TV da Fila de Produção em nova aba do navegador'
                }
              >
                <Tv size={13} />
                <span>Abrir Modo TV</span>
                <ExternalLink size={11} />
              </button>
            </div>
          )}

          {activeSubTab === 'quotes' && isManagerOrAdmin && (
            <div className="mp-view-toggles">
              <button
                type="button"
                className={`mp-view-btn ${viewMode === 'table' ? 'active' : ''}`}
                onClick={() => setViewMode('table')}
                title="Visualização em Tabela"
              >
                Tabela
              </button>
              <button
                type="button"
                className={`mp-view-btn ${viewMode === 'cards' ? 'active' : ''}`}
                onClick={() => setViewMode('cards')}
                title="Visualização em Cards"
              >
                Card
              </button>
              <button
                type="button"
                className={`mp-view-btn ${viewMode === 'list' ? 'active' : ''}`}
                onClick={() => setViewMode('list')}
                title="Visualização em Lista Agrupada"
              >
                Lista
              </button>
            </div>
          )}
        </div>
      )}

      {/* BARRA DE FILTRO & BUSCA RÁPIDA - ORÇAMENTOS */}
      {activeSubTab === 'quotes' && isManagerOrAdmin && (
        <div className="mp-filter-bar">
          <div className="mp-search-box">
            <Search size={16} />
            <input
              type="text"
              placeholder="Buscar por cliente, código (#MP...), telefone ou detalhes..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button type="button" onClick={() => setSearchQuery('')} className="mp-clear-search">
                <X size={14} />
              </button>
            )}
          </div>

          <div className="mp-filter-chips">
            <button
              type="button"
              className={`mp-chip ${statusFilter === 'ALL' ? 'active' : ''}`}
              onClick={() => setStatusFilter('ALL')}
            >
              Todos ({quotes.length})
            </button>
            <button
              type="button"
              className={`mp-chip ${statusFilter === 'Pendente' ? 'active' : ''}`}
              onClick={() => setStatusFilter('Pendente')}
            >
              Pendentes ({metrics.pendingCount})
            </button>
            <button
              type="button"
              className={`mp-chip ${statusFilter === 'Aprovado' ? 'active' : ''}`}
              onClick={() => setStatusFilter('Aprovado')}
            >
              Aprovados ({metrics.approvedCount})
            </button>
            <button
              type="button"
              className={`mp-chip ${statusFilter === 'Vencido' ? 'active' : ''}`}
              onClick={() => setStatusFilter('Vencido')}
            >
              Vencidos ({metrics.expiredCount})
            </button>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* ABA FILA DE PRODUÇÃO: DEMANDAS GRÁFICAS & LINHA DE PRODUÇÃO   */}
      {/* ============================================================== */}
      {activeSubTab === 'queue' && (
        <div className="mp-queue-section">
          {/* Barra de Filtros e Organização da Fila */}
          <div className="mp-queue-filter-bar">
            <div className="mp-queue-filter-top">
              <div className="mp-search-box mp-queue-search-box">
                <Search size={16} />
                <input
                  type="text"
                  placeholder="Buscar por OS (#MP...), cliente, produto, medidas ou acabamento..."
                  value={queueSearch}
                  onChange={(e) => setQueueSearch(e.target.value)}
                />
                {queueSearch && (
                  <button type="button" onClick={() => setQueueSearch('')} className="mp-clear-search">
                    <X size={14} />
                  </button>
                )}
              </div>

              {/* Seletor de Ordenação Inteligente */}
              <div className="mp-queue-sort-wrap">
                <SlidersHorizontal size={14} className="text-muted" />
                <span className="mp-queue-sort-label">Ordenar:</span>
                <select
                  value={queueSortBy}
                  onChange={(e) => setQueueSortBy(e.target.value)}
                  className="mp-queue-sort-select"
                >
                  <option value="priority">🚨 Prioridade &amp; Mais Antigas (Fila Real)</option>
                  <option value="deadline">📅 Prazo de Entrega + Mais Antigas</option>
                  <option value="oldest">⏳ Mais Antigas Primeiro (#OS crescente)</option>
                  <option value="code_desc">🔢 Recentes (#OS decrescente)</option>
                  <option value="client">👤 Cliente (A-Z)</option>
                  <option value="m2_desc">📐 Volume de Impressão (m²)</option>
                </select>
              </div>

              {/* Destaque Moderno da Metragem em Processamento */}
              <div
                className="mp-queue-m2-widget"
                title="Metragem quadrada total dos pedidos em processamento ativo na gráfica"
              >
                <div className="mp-queue-m2-badge-icon">
                  <Layers size={14} />
                </div>
                <div className="mp-queue-m2-badge-text">
                  <span className="mp-queue-m2-badge-title">Metragem em Linha</span>
                  <strong className="mp-queue-m2-badge-val">
                    {queueStats.totalM2 > 0 ? queueStats.totalM2.toFixed(2) : '0.00'} m²
                  </strong>
                </div>
              </div>
            </div>

            <div className="mp-queue-chips">
              <button
                type="button"
                className={`mp-chip ${queueFilter === 'ACTIVE' ? 'active' : ''}`}
                onClick={() => setQueueFilter('ACTIVE')}
              >
                Na Fila ({queueStats.activeInQueue})
              </button>
              <button
                type="button"
                className={`mp-chip mp-chip-urgent ${queueFilter === 'URGENT' ? 'active' : ''}`}
                onClick={() => setQueueFilter('URGENT')}
              >
                🚨 Urgentes / Hoje ({queueStats.urgentCount})
              </button>
              <button
                type="button"
                className={`mp-chip ${queueFilter === 'PROD' ? 'active' : ''}`}
                onClick={() => setQueueFilter('PROD')}
              >
                🖨️ Na Máquina ({queueStats.inProdCount})
              </button>
              <button
                type="button"
                className={`mp-chip ${queueFilter === 'FINISHING' ? 'active' : ''}`}
                onClick={() => setQueueFilter('FINISHING')}
              >
                ✂️ Acabamento ({queueStats.finishingCount})
              </button>
              <button
                type="button"
                className={`mp-chip ${queueFilter === 'READY' ? 'active' : ''}`}
                onClick={() => setQueueFilter('READY')}
              >
                📦 Pronto p/ Retirada ({queueStats.readyCount})
              </button>
              <button
                type="button"
                className={`mp-chip ${queueFilter === 'ALL' ? 'active' : ''}`}
                onClick={() => setQueueFilter('ALL')}
              >
                Histórico Todos ({queueItems.length})
              </button>
            </div>
          </div>

          {/* Lista de Ordens na Fila */}
          {isLoading ? (
            <div className="mp-loading-state">
              <RefreshCw size={24} className="spin" />
              <span>Carregando fila de produção da Mega Print...</span>
            </div>
          ) : filteredQueueItems.length === 0 ? (
            <div className="mp-empty-state">
              <Hammer size={48} className="text-muted" />
              <h3>Nenhum pedido na fila com os filtros selecionados</h3>
              <p>Quando um orçamento for aprovado pela gerência, as ordens de serviço aparecerão automaticamente aqui com prioridade, medidas e materiais.</p>
            </div>
          ) : queueViewMode === 'kanban' ? (
            /* ============================================================== */
            /* QUADRO KANBAN: 5 ESTÁGIOS OPERACIONAIS VISUAIS                */
            /* ============================================================== */
            <div className="mp-kanban-board">
              {kanbanColumns.map((col) => (
                <div key={col.id} className={`mp-kanban-col col-${col.color}`}>
                  <div className="mp-kcol-header">
                    <div className="mp-kcol-title">
                      <col.icon size={15} />
                      <span>{col.label}</span>
                    </div>
                    <span className="mp-kcol-count">{col.items.length}</span>
                  </div>
                  <div className="mp-kcol-sub">{col.sub}</div>

                  <div className="mp-kcol-cards">
                    {col.items.length === 0 ? (
                      <div className="mp-kcol-empty">
                        <span>Sem pedidos nesta etapa</span>
                      </div>
                    ) : (
                      col.items.map((item) => {
                        const cleanPhone = String(item.client_phone || '').replace(/\D/g, '');
                        const firstItem = Array.isArray(item.parsedItems) && item.parsedItems[0];
                        const totalItemM2 = (item.parsedItems || []).reduce(
                          (acc, it) => acc + (Number(it.m2) || 0) * (Number(it.quantity) || 1),
                          0
                        );
                        const isWaitingArtStage = col.id === 'Aguardando Arte';
                        const hasArtOrServer = Boolean(item.art_url || item.server_link);
                        const showKanbanArtArea = hasArtOrServer || isWaitingArtStage;
                        const isCardCollapsed =
                          queueCollapsedMap[item.id] !== undefined
                            ? queueCollapsedMap[item.id]
                            : queueAllCollapsed;
                        const parsedCount = Array.isArray(item.parsedItems) ? item.parsedItems.length : 0;

                        return (
                          <div
                            key={item.id}
                            className={`mp-kcard card-${item.priorityClass} ${isCardCollapsed ? 'is-collapsed' : ''}`}
                          >
                            {/* Topo do Card Kanban: OS Sem Quebra, Prioridade e Botão Expandir/Recolher */}
                            <div className="mp-kcard-top">
                              <button
                                type="button"
                                className="mp-kcard-code mp-os-code-clickable"
                                title={`Clique para ver os detalhes da Ordem de Serviço #${item.code}`}
                                onClick={() => handleViewServiceOrder(item)}
                              >
                                <Eye size={12} /> #{item.code}
                              </button>
                              <div className="mp-kcard-top-right">
                                <div className={`mp-kcard-prio-tag ${item.priorityClass}`}>
                                  {item.intrinsicPriorityRank <= 1 ? (
                                    <>
                                      <Flame size={11} /> <span>Urgente</span>
                                    </>
                                  ) : item.intrinsicPriorityRank === 2 ? (
                                    <span>Alta</span>
                                  ) : (
                                    <span>Normal</span>
                                  )}
                                </div>
                                <button
                                  type="button"
                                  className="mp-kcard-collapse-btn"
                                  onClick={() => toggleQueueCardCollapse(item.id)}
                                  title={isCardCollapsed ? 'Expandir detalhes da OS' : 'Recolher detalhes da OS'}
                                  aria-expanded={!isCardCollapsed}
                                >
                                  {isCardCollapsed ? <ChevronDown size={14} /> : <ChevronUp size={14} />}
                                </button>
                              </div>
                            </div>

                            {/* Cliente e WhatsApp */}
                            <div className="mp-kcard-client-row">
                              <strong className="mp-kcard-client-name" title={item.client_name}>
                                {item.client_name}
                              </strong>
                              {item.client_phone && (
                                <a
                                  href={`https://wa.me/55${cleanPhone}`}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="mp-kcard-phone-link"
                                  title="Falar no WhatsApp"
                                >
                                  <Phone size={11} />
                                </a>
                              )}
                            </div>

                            <div className="mp-kcard-deadline">
                              <Calendar size={11} />
                              <span>Entrega: <strong>{formatDateBR(item.delivery_date) || 'A combinar'}</strong></span>
                            </div>

                            {isCardCollapsed ? (
                              /* Resumo Compacto Clicável quando Recolhido */
                              <button
                                type="button"
                                className="mp-kcard-collapsed-summary"
                                onClick={() => toggleQueueCardCollapse(item.id)}
                                title="Clique para expandir itens, medidas e detalhes"
                              >
                                <span className="mp-kcard-collapsed-item">
                                  {firstItem ? firstItem.name : 'Serviço Gráfico Geral'}
                                  {parsedCount > 1 ? ` (+${parsedCount - 1})` : ''}
                                </span>
                                {totalItemM2 > 0 && (
                                  <span className="mp-kcard-collapsed-m2">{totalItemM2.toFixed(2)} m²</span>
                                )}
                              </button>
                            ) : (
                              <>
                                {/* Arte Visual / Link Servidor MegaPrint (Anexar Arte apenas na 1ª coluna Aguardando Arte) */}
                                {showKanbanArtArea && (
                                  <div className="mp-kcard-art-area">
                                    {item.art_url ? (
                                      <div
                                        className="mp-kcard-art-thumb-wrap"
                                        onClick={() => {
                                          if (item.art_url.startsWith('http') && !item.art_url.match(/\.(jpeg|jpg|gif|png|webp)($|\?)/i)) {
                                            window.open(item.art_url, '_blank');
                                          } else {
                                            setArtLightboxUrl(item.art_url);
                                          }
                                        }}
                                        title="Clique para ver arte gráfica"
                                      >
                                        {item.art_url.startsWith('http') && !item.art_url.match(/\.(jpeg|jpg|gif|png|webp)($|\?)/i) ? (
                                          <div className="mp-kcard-art-link">
                                            <Link2 size={15} /> Link Nuvem
                                          </div>
                                        ) : (
                                          <img src={item.art_url} alt="Arte" className="mp-kcard-art-img" />
                                        )}
                                        <span className="mp-kcard-art-overlay"><Eye size={11} /> Ver Arte</span>
                                      </div>
                                    ) : item.server_link ? null : isWaitingArtStage ? (
                                      <button
                                        type="button"
                                        className="mp-kcard-btn-upload-art"
                                        onClick={() => handleOpenArtModal(item)}
                                      >
                                        <ImagePlus size={12} /> Anexar Arte
                                      </button>
                                    ) : null}
                                    {item.server_link && (
                                      <div className="mp-kcard-server-row">
                                        <button
                                          type="button"
                                          className="mp-server-link-chip"
                                          onClick={() => handleOpenOrCopyServerLink(item.server_link)}
                                          title={`Servidor MegaPrint: ${item.server_link} (Clique para copiar/abrir)`}
                                        >
                                          <Server size={12} />
                                          <span>Servidor MegaPrint</span>
                                        </button>
                                        {isWaitingArtStage && (
                                          <button
                                            type="button"
                                            className="mp-server-link-edit-mini"
                                            onClick={() => handleOpenArtModal(item)}
                                            title="Editar arte ou link do servidor"
                                          >
                                            <Edit size={11} />
                                          </button>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                )}

                                {/* Resumo do Pedido / Materiais */}
                                <div className="mp-kcard-specs">
                                  {firstItem ? (
                                    <span className="mp-kcard-spec-item" title={firstItem.name}>
                                      {firstItem.name}
                                      {firstItem.width && firstItem.height && (
                                        <small> ({firstItem.width}m × {firstItem.height}m)</small>
                                      )}
                                      {item.parsedItems.length > 1 && (
                                        <span className="mp-kcard-spec-more"> +{item.parsedItems.length - 1} item(s)</span>
                                      )}
                                    </span>
                                  ) : (
                                    <span className="mp-kcard-spec-item">Serviço Gráfico Geral</span>
                                  )}
                                  {totalItemM2 > 0 && (
                                    <span className="mp-kcard-m2-tag">📐 {totalItemM2.toFixed(2)} m²</span>
                                  )}
                                </div>
                              </>
                            )}

                            {/* Botão de Ação Direta no Kanban */}
                            <div className="mp-kcard-footer">
                              {col.id === 'Aguardando Arte' && (
                                <button
                                  type="button"
                                  className="mp-kbtn-advance step-prod"
                                  onClick={() => handleAdvanceProductionStatus(item, 'Em Produção')}
                                  title="Iniciar impressão deste pedido"
                                >
                                  <Play size={12} /> Iniciar Impressão
                                </button>
                              )}

                              {col.id === 'Em Produção' && (
                                <button
                                  type="button"
                                  className="mp-kbtn-advance step-finish"
                                  onClick={() => handleAdvanceProductionStatus(item, 'Acabamento')}
                                  title="Enviar para refile e acabamento"
                                >
                                  <Scissors size={12} /> Enviar Acabamento
                                </button>
                              )}

                              {col.id === 'Acabamento' && (
                                <button
                                  type="button"
                                  className="mp-kbtn-advance step-ready"
                                  onClick={() => handleAdvanceProductionStatus(item, 'Pronto para Retirada')}
                                  title="Marcar pedido pronto para retirada"
                                >
                                  <PackageCheck size={12} /> Marcar Pronto
                                </button>
                              )}

                              {col.id === 'Pronto para Retirada' && (
                                <button
                                  type="button"
                                  className="mp-kbtn-advance step-deliver"
                                  onClick={() => handleAdvanceProductionStatus(item, 'Entregue')}
                                  title="Confirmar entrega do material"
                                >
                                  <CheckCheck size={13} /> Marcar como Entregue
                                </button>
                              )}

                              {col.id === 'Entregue' && (
                                <div className="mp-kcard-done-row">
                                  <span className="mp-kcard-done-badge">
                                    <CheckCircle size={12} /> Entregue
                                  </span>
                                  <div className="mp-kcard-done-actions">
                                    {isManagerOrAdmin && (
                                      <button
                                        type="button"
                                        className="mp-kbtn-reopen"
                                        onClick={() => handleAdvanceProductionStatus(item, 'Aguardando Arte')}
                                        title="Retornar para produção"
                                      >
                                        Retrabalho
                                      </button>
                                    )}
                                    {isStrictAdmin && (
                                      <button
                                        type="button"
                                        className="mp-kbtn-delete-delivered"
                                        onClick={() => handleDeleteDeliveredOrder(item)}
                                        title="Apenas Administrador: Excluir registro entregue"
                                      >
                                        <Trash2 size={12} />
                                      </button>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })
                    )}
                  </div>
                </div>
              ))}
            </div>
          ) : queueViewMode === 'table' ? (
            /* ============================================================== */
            /* TABELA OPERACIONAL COMPACTA PARA IMPRESSORES                   */
            /* ============================================================== */
            <div className="mp-queue-table-wrap">
              <table className="mp-queue-table">
                <thead>
                  <tr>
                    <th>OS / Código</th>
                    <th>Prioridade</th>
                    <th>Cliente / Contato</th>
                    <th>Entrega</th>
                    <th>Arte Gráfica</th>
                    <th>Itens &amp; Metragem</th>
                    <th>Estágio Atual</th>
                    <th style={{ textAlign: 'right' }}>Ação de Produção</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredQueueItems.map((item) => {
                    const cleanPhone = String(item.client_phone || '').replace(/\D/g, '');
                    const currentStatus = item.production_status || 'Aguardando Arte';
                    const totalItemM2 = (item.parsedItems || []).reduce(
                      (acc, it) => acc + (Number(it.m2) || 0) * (Number(it.quantity) || 1),
                      0
                    );

                    return (
                      <tr key={item.id} className={`tr-prio-${item.priorityClass}`}>
                        <td>
                          <div className="mp-table-os-stack">
                            <button
                            type="button"
                            className="mp-table-os-code mp-os-code-clickable"
                            title={`Clique para ver os detalhes da Ordem de Serviço #${item.code}`}
                            onClick={() => handleViewServiceOrder(item)}
                          >
                            #{item.code}
                          </button>
                            {isManagerOrAdmin && (
                              <button
                                type="button"
                                className="mp-table-btn-quote"
                                onClick={() => handleViewServiceOrder(item)}
                                title="Visualizar / Imprimir Ordem de Serviço (O.S.)"
                              >
                                <Eye size={11} /> O.S.
                              </button>
                            )}
                          </div>
                        </td>
                        <td>
                          <span className={`mp-prio-badge-table ${item.priorityClass}`}>
                            {item.priorityLevel === 1 && <Flame size={12} />}
                            {item.priorityLabel}
                          </span>
                        </td>
                        <td>
                          <div className="mp-table-client-stack">
                            <strong>{item.client_name}</strong>
                            {item.client_phone && (
                              <a
                                href={`https://wa.me/55${cleanPhone}`}
                                target="_blank"
                                rel="noreferrer"
                                className="mp-table-phone"
                              >
                                <Phone size={11} /> {item.client_phone}
                              </a>
                            )}
                          </div>
                        </td>
                        <td>
                          <div className="mp-table-delivery">
                            <span className="mp-table-date">{formatDateBR(item.delivery_date) || 'A combinar'}</span>
                            {item.delivery_deadline && (
                              <small className="mp-table-deadline-sub">{item.delivery_deadline}</small>
                            )}
                          </div>
                        </td>
                        <td>
                          {item.art_url ? (
                            <div
                              className="mp-table-art-thumb"
                              onClick={() => {
                                if (item.art_url.startsWith('http') && !item.art_url.match(/\.(jpeg|jpg|gif|png|webp)($|\?)/i)) {
                                  window.open(item.art_url, '_blank');
                                } else {
                                  setArtLightboxUrl(item.art_url);
                                }
                              }}
                              title="Visualizar arte"
                            >
                              {item.art_url.startsWith('http') && !item.art_url.match(/\.(jpeg|jpg|gif|png|webp)($|\?)/i) ? (
                                <Link2 size={16} />
                              ) : (
                                <img src={item.art_url} alt="Arte" />
                              )}
                              <span>Ver</span>
                            </div>
                          ) : item.server_link ? (
                            <button
                              type="button"
                              className="mp-server-link-chip"
                              onClick={() => handleOpenOrCopyServerLink(item.server_link)}
                              title={`Servidor MegaPrint: ${item.server_link}`}
                            >
                              <Server size={12} /> Servidor
                            </button>
                          ) : currentStatus === 'Aguardando Arte' ? (
                            <button
                              type="button"
                              className="mp-table-btn-art"
                              onClick={() => handleOpenArtModal(item)}
                            >
                              <ImagePlus size={12} /> Anexar
                            </button>
                          ) : (
                            <span className="mp-table-art-dash">—</span>
                          )}
                        </td>
                        <td>
                          <div className="mp-table-items-summary">
                            {Array.isArray(item.parsedItems) && item.parsedItems.length > 0 ? (
                              item.parsedItems.slice(0, 2).map((it, idx) => (
                                <span key={idx} className="mp-table-item-line">
                                  {it.quantity}x {it.name} {it.width && it.height ? `(${it.width}×${it.height}m)` : ''}
                                </span>
                              ))
                            ) : (
                              <span>Serviço Gráfico</span>
                            )}
                            {totalItemM2 > 0 && (
                              <span className="mp-table-m2-pill">📐 {totalItemM2.toFixed(2)} m²</span>
                            )}
                          </div>
                        </td>
                        <td>
                          <span className={`mp-table-status-badge status-${currentStatus.toLowerCase().replace(/\s+/g, '-')}`}>
                            {currentStatus}
                          </span>
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          <div className="mp-table-actions">
                            {currentStatus === 'Aguardando Arte' && (
                              <button
                                type="button"
                                className="mp-btn-table-action step-prod"
                                onClick={() => handleAdvanceProductionStatus(item, 'Em Produção')}
                                title="Iniciar impressão"
                              >
                                <Play size={12} /> Imprimir
                              </button>
                            )}
                            {currentStatus === 'Em Produção' && (
                              <button
                                type="button"
                                className="mp-btn-table-action step-finish"
                                onClick={() => handleAdvanceProductionStatus(item, 'Acabamento')}
                                title="Enviar para acabamento"
                              >
                                <Scissors size={12} /> Acabamento
                              </button>
                            )}
                            {currentStatus === 'Acabamento' && (
                              <button
                                type="button"
                                className="mp-btn-table-action step-ready"
                                onClick={() => handleAdvanceProductionStatus(item, 'Pronto para Retirada')}
                                title="Marcar pronto para retirada"
                              >
                                <PackageCheck size={12} /> Pronto
                              </button>
                            )}
                            {currentStatus === 'Pronto para Retirada' && (
                              <div className="mp-table-action-group">
                                {cleanPhone && (
                                  <button
                                    type="button"
                                    className="mp-btn-table-wa"
                                    onClick={() => handleWhatsAppReadyNotification(item)}
                                    title="Avisar WhatsApp"
                                  >
                                    <Phone size={12} />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="mp-btn-table-action step-deliver"
                                  onClick={() => handleAdvanceProductionStatus(item, 'Entregue')}
                                  title="Marcar como entregue"
                                >
                                  <CheckCheck size={12} /> Entregar
                                </button>
                              </div>
                            )}
                            {currentStatus === 'Entregue' && (
                              <div className="mp-table-done-actions">
                                <span className="mp-table-done-badge">
                                  <CheckCircle size={12} /> Entregue
                                </span>
                                {isStrictAdmin && (
                                  <button
                                    type="button"
                                    className="mp-btn-table-delete-delivered"
                                    onClick={() => handleDeleteDeliveredOrder(item)}
                                    title="Apenas Administrador: Excluir registro entregue"
                                  >
                                    <Trash2 size={12} /> Excluir
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="mp-queue-list">
              {filteredQueueItems.map((item) => {
                const cleanPhone = String(item.client_phone || '').replace(/\D/g, '');
                const currentStatus = item.production_status || 'Aguardando Arte';
                const isWaitingArtStage = currentStatus === 'Aguardando Arte';
                const hasArtOrServer = Boolean(item.art_url || item.server_link);
                const showQCardArtSection = hasArtOrServer || isWaitingArtStage;
                const isCardCollapsed =
                  queueCollapsedMap[item.id] !== undefined
                    ? queueCollapsedMap[item.id]
                    : queueAllCollapsed;
                const firstItem = Array.isArray(item.parsedItems) && item.parsedItems[0];
                const parsedCount = Array.isArray(item.parsedItems) ? item.parsedItems.length : 0;
                const totalItemM2 = (item.parsedItems || []).reduce(
                  (acc, it) => acc + (Number(it.m2) || 0) * (Number(it.quantity) || 1),
                  0
                );

                return (
                  <div
                    key={item.id}
                    className={`mp-queue-card card-${item.priorityClass} ${isCardCollapsed ? 'is-collapsed' : ''}`}
                  >
                    {/* Topo do Card: OS, Cliente, Prioridade, Prazo e Expandir/Recolher */}
                    <div className="mp-qcard-header">
                      <div className="mp-qcard-header-left">
                        <div className="mp-qcard-code-stack">
                          <button
                            type="button"
                            className="mp-qcard-code mp-os-code-clickable"
                            title={`Clique para ver os detalhes da Ordem de Serviço #${item.code}`}
                            onClick={() => handleViewServiceOrder(item)}
                          >
                            #{item.code}
                          </button>
                          {isManagerOrAdmin && (
                            <button
                              type="button"
                              className="mp-qcard-view-btn"
                              title="Visualizar / Imprimir Ordem de Serviço (O.S.)"
                              onClick={() => handleViewServiceOrder(item)}
                            >
                              <Eye size={12} /> Ver O.S.
                            </button>
                          )}
                        </div>
                        <div className="mp-qcard-client-wrap">
                          <strong className="mp-qcard-client">{item.client_name}</strong>
                          {item.client_phone && (
                            <a
                              href={`https://wa.me/55${cleanPhone}`}
                              target="_blank"
                              rel="noreferrer"
                              className="mp-qcard-phone"
                              title="Falar com o cliente no WhatsApp"
                            >
                              <Phone size={11} /> {item.client_phone}
                            </a>
                          )}
                        </div>
                      </div>

                      <div className="mp-qcard-header-right">
                        <div className={`mp-prio-badge ${item.priorityClass}`}>
                          {item.priorityLevel === 1 && <Flame size={14} className="mp-fire-icon" />}
                          {item.priorityLevel === 2 && <AlertTriangle size={14} />}
                          {item.priorityLevel === 3 && <Clock size={14} />}
                          {(item.priorityLevel === 4 || item.priorityLevel === 5) && <CheckCircle size={14} />}
                          <span>{item.priorityLabel}</span>
                        </div>
                        <div className="mp-qcard-deadline">
                          <Calendar size={13} />
                          <span>Entrega: <strong>{formatDateBR(item.delivery_date) || 'A combinar'}</strong></span>
                          {item.delivery_deadline && (
                            <small className="mp-qcard-deadline-sub">({item.delivery_deadline})</small>
                          )}
                        </div>
                        <button
                          type="button"
                          className="mp-qcard-collapse-btn"
                          onClick={() => toggleQueueCardCollapse(item.id)}
                          title={isCardCollapsed ? 'Expandir detalhes da OS' : 'Recolher detalhes da OS'}
                          aria-expanded={!isCardCollapsed}
                        >
                          {isCardCollapsed ? <ChevronDown size={15} /> : <ChevronUp size={15} />}
                        </button>
                      </div>
                    </div>

                    {/* Corpo do Card: Materiais, Dimensões e Acabamentos (oculto quando recolhido) */}
                    {isCardCollapsed ? (
                      <div
                        className="mp-qcard-collapsed-strip"
                        onClick={() => toggleQueueCardCollapse(item.id)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            toggleQueueCardCollapse(item.id);
                          }
                        }}
                        title="Clique para expandir materiais, medidas e esteira completa"
                      >
                        <div className="mp-qcard-collapsed-left">
                          <span className="mp-qcard-collapsed-stage">{currentStatus}</span>
                          <span className="mp-qcard-collapsed-items">
                            {firstItem ? firstItem.name : 'Serviço Gráfico Geral'}
                            {parsedCount > 1 ? ` (+${parsedCount - 1} item(s))` : ''}
                          </span>
                        </div>
                        {totalItemM2 > 0 && (
                          <span className="mp-kcard-collapsed-m2">📐 {totalItemM2.toFixed(2)} m²</span>
                        )}
                      </div>
                    ) : (
                      <div className="mp-qcard-body">
                        {/* Seção Visual de Anexo de Arte e Especificações da Produção */}
                        {showQCardArtSection && (
                          <div className="mp-qcard-art-section">
                            {item.art_url ? (
                              <div className="mp-qcard-art-box has-art">
                                <div
                                  className="mp-qcard-art-thumb-wrap"
                                  onClick={() => {
                                    if (item.art_url.startsWith('http') && !item.art_url.match(/\.(jpeg|jpg|gif|png|webp)($|\?)/i)) {
                                      window.open(item.art_url, '_blank');
                                    } else {
                                      setArtLightboxUrl(item.art_url);
                                    }
                                  }}
                                  title="Clique para visualizar a arte gráfica da produção"
                                >
                                  {item.art_url.startsWith('http') && !item.art_url.match(/\.(jpeg|jpg|gif|png|webp)($|\?)/i) ? (
                                    <div className="mp-qcard-art-link-thumb">
                                      <Link2 size={22} className="text-cyan" />
                                      <span>Link Nuvem</span>
                                    </div>
                                  ) : (
                                    <img src={item.art_url} alt="Arte da Produção" className="mp-qcard-art-thumb" />
                                  )}
                                  <div className="mp-qcard-art-overlay">
                                    <ZoomIn size={13} />
                                    <span>Ver Arte</span>
                                  </div>
                                </div>

                                <div className="mp-qcard-art-details">
                                  <div className="mp-qcard-art-header">
                                    <span className="mp-art-badge-ok">
                                      <CheckCircle size={12} /> Arte Pronta &amp; Anexada
                                    </span>
                                    <div className="mp-art-action-btns">
                                      <button
                                        type="button"
                                        className="mp-btn-art-zoom"
                                        onClick={() => {
                                          if (item.art_url.startsWith('http') && !item.art_url.match(/\.(jpeg|jpg|gif|png|webp)($|\?)/i)) {
                                            window.open(item.art_url, '_blank');
                                          } else {
                                            setArtLightboxUrl(item.art_url);
                                          }
                                        }}
                                        title="Visualizar arte da produção"
                                      >
                                        <Eye size={12} /> Ver em Alta
                                      </button>
                                      {isWaitingArtStage && (
                                        <button
                                          type="button"
                                          className="mp-btn-art-edit"
                                          onClick={() => handleOpenArtModal(item)}
                                          title="Modificar arte ou detalhes técnicos"
                                        >
                                          <Edit size={12} /> Alterar Arte
                                        </button>
                                      )}
                                    </div>
                                  </div>

                                  {item.server_link && (
                                    <div className="mp-qcard-server-bar">
                                      <Server size={13} className="text-orange" />
                                      <span className="mp-qcard-server-path" title={item.server_link}>
                                        <strong>Servidor MegaPrint:</strong> {item.server_link}
                                      </span>
                                      <button
                                        type="button"
                                        className="mp-btn-copy-server-link is-compact"
                                        onClick={() => handleOpenOrCopyServerLink(item.server_link)}
                                      >
                                        <Copy size={11} /> Copiar
                                      </button>
                                    </div>
                                  )}

                                  {item.production_notes ? (
                                    <div className="mp-qcard-art-tech-notes">
                                      <strong>Instruções Técnicas da Produção:</strong> {item.production_notes}
                                    </div>
                                  ) : (
                                    <small className="mp-qcard-art-no-notes">Nenhuma nota técnica complementar registrada.</small>
                                  )}
                                </div>
                              </div>
                            ) : item.server_link ? (
                              <div className="mp-qcard-art-box has-art">
                                <div className="mp-qcard-art-details" style={{ width: '100%' }}>
                                  <div className="mp-qcard-art-header">
                                    <span className="mp-art-badge-ok">
                                      <Server size={12} /> Arquivo no Servidor MegaPrint
                                    </span>
                                    <div className="mp-art-action-btns">
                                      <button
                                        type="button"
                                        className="mp-btn-art-zoom"
                                        onClick={() => handleOpenOrCopyServerLink(item.server_link)}
                                      >
                                        <Copy size={12} /> Copiar Caminho
                                      </button>
                                      {isWaitingArtStage && (
                                        <button
                                          type="button"
                                          className="mp-btn-art-edit"
                                          onClick={() => handleOpenArtModal(item)}
                                        >
                                          <Edit size={12} /> Alterar Arte / Link
                                        </button>
                                      )}
                                    </div>
                                  </div>
                                  <div className="mp-qcard-server-bar">
                                    <Server size={13} className="text-orange" />
                                    <span className="mp-qcard-server-path" title={item.server_link}>
                                      {item.server_link}
                                    </span>
                                  </div>
                                  {item.production_notes ? (
                                    <div className="mp-qcard-art-tech-notes">
                                      <strong>Instruções Técnicas da Produção:</strong> {item.production_notes}
                                    </div>
                                  ) : null}
                                </div>
                              </div>
                            ) : isWaitingArtStage ? (
                              <div
                                className="mp-qcard-art-box no-art"
                                onClick={() => handleOpenArtModal(item)}
                                role="button"
                                tabIndex={0}
                                title="Clique para anexar arquivo da arte ou link do drive/canva"
                              >
                                <div className="mp-qcard-art-placeholder-icon">
                                  <ImagePlus size={22} className="mp-art-icon-pulse" />
                                </div>
                                <div className="mp-qcard-art-placeholder-info">
                                  <strong>Aguardando Anexo da Arte Gráfica</strong>
                                  <span>Clique aqui para anexar a imagem da arte (JPG/PNG) ou link do Drive/Canva com detalhes do corte e acabamento.</span>
                                </div>
                                <button type="button" className="mp-btn-attach-art-cta">
                                  <UploadCloud size={14} /> Anexar Arte
                                </button>
                              </div>
                            ) : null}
                          </div>
                        )}

                        <div className="mp-qcard-materials-header">
                          <Package size={14} />
                          <span>Materiais, Dimensões e Acabamentos Requisitados:</span>
                        </div>

                        {item.parsedItems && item.parsedItems.length > 0 ? (
                          <div className="mp-qcard-items-grid">
                            {item.parsedItems.map((prod, idx) => (
                              <div key={idx} className="mp-qcard-item-box">
                                <div className="mp-qcard-item-title">
                                  <strong>{prod.name || 'Material Gráfico'}</strong>
                                  {prod.category && <span className="mp-qcard-cat-badge">{prod.category}</span>}
                                </div>
                                <div className="mp-qcard-item-specs">
                                  {prod.calc_type === 'm2' && prod.width && prod.height ? (
                                    <span className="mp-qcard-dim-badge">
                                      <Ruler size={13} /> {prod.width}m × {prod.height}m{' '}
                                      <strong>({prod.m2 || (Number(prod.width) * Number(prod.height)).toFixed(2)} m²)</strong>
                                    </span>
                                  ) : (
                                    <span className="mp-qcard-dim-badge">
                                      <Package size={13} /> <strong>{prod.quantity || 1} un</strong>
                                    </span>
                                  )}
                                  {prod.quantity && prod.calc_type === 'm2' && (
                                    <span className="mp-qcard-qty-badge">
                                      Qtd: <strong>{prod.quantity} peça(s)</strong>
                                    </span>
                                  )}
                                  {prod.finishing && (
                                    <span className="mp-qcard-finishing">
                                      <Scissors size={13} /> Acabamento: <strong>{prod.finishing}</strong>
                                    </span>
                                  )}
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <div className="mp-qcard-item-fallback">
                            <span>Pedido sem detalhes de itens individuais decodificados.</span>
                          </div>
                        )}

                        {item.notes && (
                          <div className="mp-qcard-notes">
                            <FileText size={13} />
                            <div>
                              <strong>Observações Gerais do Pedido:</strong> {item.notes}
                            </div>
                          </div>
                        )}
                      </div>
                    )}

                    {/* Rodapé do Card: Barra de Progresso Elaborada da Esteira (oculta quando recolhido) & Ações */}
                    <div className="mp-qcard-footer">
                      {!isCardCollapsed && (() => {
                        const stageIdx = PRODUCTION_PIPELINE_STAGES.findIndex(s => s.id === currentStatus);
                        const activeStageIdx = stageIdx >= 0 ? stageIdx : 0;
                        const activeStage = PRODUCTION_PIPELINE_STAGES[activeStageIdx];
                        const progressPercent = activeStage.pct;

                        return (
                          <div className="mp-pipeline-wrapper">
                            {/* Cabeçalho da Esteira com Status Atual e % de Conclusão */}
                            <div className="mp-pipeline-header">
                              <div className="mp-pipeline-status-info">
                                <span className={`mp-pipeline-pulse-dot stage-${activeStage.num}`} />
                                <span className="mp-pipeline-kicker">ESTEIRA DE PRODUÇÃO:</span>
                                <strong className="mp-pipeline-stage-name">
                                  {activeStage.num}. {activeStage.label}
                                </strong>
                                <span className="mp-pipeline-stage-sub">— {activeStage.sub}</span>
                              </div>

                              <div className="mp-pipeline-badge-pct">
                                <span className="mp-pipeline-pct-val">{progressPercent}%</span>
                                <span className="mp-pipeline-pct-lbl">Concluído</span>
                              </div>
                            </div>

                            {/* Trilha da Barra de Progresso com Preenchimento Dinâmico */}
                            <div className="mp-pipeline-track-container">
                              <div className="mp-pipeline-track-bg">
                                <div
                                  className="mp-pipeline-track-fill"
                                  style={{ width: `${progressPercent}%` }}
                                >
                                  <div className="mp-pipeline-shimmer" />
                                </div>
                              </div>

                              {/* 5 Nós Interconectados sobre a Trilha */}
                              <div className="mp-pipeline-steps-row">
                                {PRODUCTION_PIPELINE_STAGES.map((step, sIdx) => {
                                  const isDone = sIdx < activeStageIdx;
                                  const isCurrent = sIdx === activeStageIdx;
                                  const isFuture = sIdx > activeStageIdx;
                                  const StepIcon = step.icon;

                                  return (
                                    <div
                                      key={step.id}
                                      className={`mp-pipe-step ${isDone ? 'is-done' : ''} ${isCurrent ? 'is-current' : ''} ${isFuture ? 'is-future' : ''}`}
                                      title={`Etapa ${step.num}: ${step.label} (${step.sub})`}
                                    >
                                      <div className="mp-pipe-node">
                                        {isDone ? (
                                          <Check size={11} className="mp-pipe-node-check" />
                                        ) : (
                                          <StepIcon size={11} className="mp-pipe-node-icon" />
                                        )}
                                      </div>
                                      <div className="mp-pipe-text-wrap">
                                        <span className="mp-pipe-step-title">{step.num}. {step.label}</span>
                                        <span className="mp-pipe-step-sub">{step.sub}</span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            </div>
                          </div>
                        );
                      })()}

                      {/* Botão Único Contextual por Nível de Produção */}
                      <div className="mp-qcard-actions">
                        {currentStatus === 'Aguardando Arte' && (
                          <>
                            <button
                              type="button"
                              className="mp-btn-queue-art-action"
                              onClick={() => handleOpenArtModal(item)}
                            >
                              <ImagePlus size={14} /> {item.art_url ? 'Ajustar Arte' : 'Anexar Arte'}
                            </button>
                            <button
                              type="button"
                              className="mp-btn-queue-advance step-prod"
                              onClick={() => handleAdvanceProductionStatus(item, 'Em Produção')}
                              title="Iniciar impressão deste pedido"
                            >
                              <Play size={14} /> Iniciar Impressão
                            </button>
                          </>
                        )}

                        {currentStatus === 'Em Produção' && (
                          <>
                            {item.art_url && (
                              <button
                                type="button"
                                className="mp-btn-queue-art-view"
                                onClick={() => {
                                  if (item.art_url.startsWith('http') && !item.art_url.match(/\.(jpeg|jpg|gif|png|webp)($|\?)/i)) {
                                    window.open(item.art_url, '_blank');
                                  } else {
                                    setArtLightboxUrl(item.art_url);
                                  }
                                }}
                                title="Conferir layout/arte gráfica"
                              >
                                <Eye size={13} /> Ver Arte
                              </button>
                            )}
                            <button
                              type="button"
                              className="mp-btn-queue-advance step-finish"
                              onClick={() => handleAdvanceProductionStatus(item, 'Acabamento')}
                              title="Impressão concluída: avançar para refile e acabamento"
                            >
                              <Scissors size={14} /> Enviar p/ Acabamento
                            </button>
                          </>
                        )}

                        {currentStatus === 'Acabamento' && (
                          <button
                            type="button"
                            className="mp-btn-queue-advance step-ready"
                            onClick={() => handleAdvanceProductionStatus(item, 'Pronto para Retirada')}
                            title="Acabamento finalizado: marcar pedido pronto para retirada"
                          >
                            <PackageCheck size={14} /> Marcar Pronto p/ Retirada
                          </button>
                        )}

                        {currentStatus === 'Pronto para Retirada' && (
                          <>
                            {cleanPhone && (
                              <button
                                type="button"
                                className="mp-btn-queue-whatsapp-notify"
                                onClick={() => handleWhatsAppReadyNotification(item)}
                                title="Avisar cliente no WhatsApp que o material já está pronto"
                              >
                                <Phone size={13} /> Avisar no WhatsApp
                              </button>
                            )}
                            <button
                              type="button"
                              className="mp-btn-queue-advance step-deliver"
                              onClick={() => handleAdvanceProductionStatus(item, 'Entregue')}
                              title="Finalizar e confirmar entrega ao cliente"
                            >
                              <CheckCheck size={14} /> Marcar como Entregue
                            </button>
                          </>
                        )}

                        {currentStatus === 'Entregue' && (
                          <div className="mp-queue-delivered-box">
                            <span className="mp-queue-done-tag">
                              <CheckCircle size={14} /> Concluído &amp; Entregue
                            </span>
                            {isManagerOrAdmin && (
                              <button
                                type="button"
                                className="mp-btn-reopen-status"
                                onClick={() => handleAdvanceProductionStatus(item, 'Aguardando Arte')}
                                title="Apenas Gestor/Admin: Retornar para retrabalho"
                              >
                                Retrabalho
                              </button>
                            )}
                            {isStrictAdmin && (
                              <button
                                type="button"
                                className="mp-btn-delete-delivered"
                                onClick={() => handleDeleteDeliveredOrder(item)}
                                title="Apenas Administrador: Excluir registro entregue"
                              >
                                <Trash2 size={13} /> Excluir
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* CONTEÚDO PRINCIPAL: ORÇAMENTOS (GESTOR / ADMIN)                 */}
      {/* ============================================================== */}
      {activeSubTab === 'quotes' && isManagerOrAdmin && (
        <div className="mp-quotes-section">
          {isLoading ? (
            <div className="mp-loading-state">
              <RefreshCw size={24} className="spin" />
              <span>Carregando orçamentos da Mega Print...</span>
            </div>
          ) : filteredQuotes.length === 0 ? (
            <div className="mp-empty-state">
              <FileText size={48} className="text-muted" />
              <h3>Nenhum orçamento encontrado</h3>
              <p>Cadastre um novo orçamento comercial ou ajuste os filtros de busca.</p>
              <button
                type="button"
                className="mp-btn-action-primary"
                onClick={() => handleOpenNewQuote()}
              >
                <Plus size={16} /> Criar Primeiro Orçamento
              </button>
            </div>
          ) : (
            <>
              {/* MODO 1: TABELA */}
              {viewMode === 'table' && (
                <div className="mp-table-responsive">
                  <table className="mp-table">
                    <thead>
                      <tr>
                        <th>ID / Código</th>
                        <th>Cliente</th>
                        <th>Emissão</th>
                        <th>Validade</th>
                        <th>Telefone</th>
                        <th>Itens</th>
                        <th>Valor Total</th>
                        <th>Status</th>
                        <th style={{ textAlign: 'right' }}>Ações</th>
                      </tr>
                    </thead>
                    <tbody>
                      {quotesPagination.paginatedItems.map((q) => {
                        const totalItems = (q.items || []).length;
                        return (
                          <tr key={q.id}>
                            <td className="mp-td-code">
                              <span
                                className="mp-code-clickable"
                                title="Visualizar Proposta / Orçamento Oficial"
                                onClick={() => setPreviewQuote(q)}
                              >
                                <Eye size={13} className="text-blue" /> <strong>#{q.code}</strong>
                              </span>
                            </td>
                            <td>
                              <div className="mp-client-info">
                                <span
                                  className="mp-client-name mp-client-clickable"
                                  title="Clique para ver o histórico deste cliente na gráfica"
                                  onClick={() =>
                                    setSelectedClientForHistory({
                                      id: q.client_id,
                                      name: q.client_name,
                                      cpf_cnpj: q.client_document,
                                      phone: q.client_phone
                                    })
                                  }
                                >
                                  <User size={13} className="text-orange" /> {q.client_name}
                                </span>
                                {q.client_document && <small className="mp-client-doc">{q.client_document}</small>}
                              </div>
                            </td>
                            <td>{formatDateBR(q.issue_date)}</td>
                            <td>{formatDateBR(q.expiry_date)}</td>
                            <td>{q.client_phone || '—'}</td>
                            <td>
                              <span className="mp-item-count-badge">
                                {totalItems} {totalItems === 1 ? 'item' : 'itens'}
                              </span>
                            </td>
                            <td className="mp-td-val">
                              <strong style={{ whiteSpace: 'nowrap' }}>{formatBRL(q.total)}</strong>
                            </td>
                            <td>{renderStatusBadge(q.status, q.expiry_date)}</td>
                            <td style={{ textAlign: 'right' }}>
                              <div className="mp-actions-cluster">
                                <button
                                  type="button"
                                  className="mp-btn-icon"
                                  title="Visualizar e Imprimir Proposta em PDF"
                                  onClick={() => setPreviewQuote(q)}
                                >
                                  <Eye size={15} />
                                </button>
                                <button
                                  type="button"
                                  className="mp-btn-icon text-green"
                                  title="Enviar no WhatsApp do Cliente"
                                  onClick={() => handleShareQuoteWhatsApp(q)}
                                >
                                  <Share2 size={15} />
                                </button>
                                {q.status !== 'Aprovado' && (
                                  <button
                                    type="button"
                                    className="mp-btn-icon text-orange"
                                    title="Aprovar e Enviar para Produção"
                                    onClick={() => handleConvertToSale(q)}
                                  >
                                    <CheckCircle size={15} />
                                  </button>
                                )}
                                <button
                                  type="button"
                                  className="mp-btn-icon"
                                  title="Editar Orçamento"
                                  onClick={() => handleOpenNewQuote(q)}
                                >
                                  <Edit size={15} />
                                </button>
                                <button
                                  type="button"
                                  className="mp-btn-icon text-danger"
                                  title="Excluir Orçamento"
                                  onClick={() => handleDeleteQuote(q)}
                                >
                                  <Trash2 size={15} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}

              {/* MODO 2: CARDS (Inspirado no print 6) */}
              {viewMode === 'cards' && (
                <div className="mp-cards-grid">
                  {quotesPagination.paginatedItems.map((q) => {
                    const initials = (q.client_name || 'MP')
                      .split(' ')
                      .map((n) => n[0])
                      .slice(0, 2)
                      .join('')
                      .toUpperCase();

                    return (
                      <div key={q.id} className="mp-quote-card">
                        <div className="mp-card-top">
                          <div className="mp-avatar-circle">{initials}</div>
                          <div className="mp-card-client-wrap">
                            <strong className="mp-card-client-name" title={q.client_name}>
                              {q.client_name}
                            </strong>
                            <span className="mp-card-code">Orçamento #{q.code}</span>
                          </div>
                          {renderStatusBadge(q.status, q.expiry_date)}
                        </div>

                        <div className="mp-card-metrics-box">
                          <div className="mp-cm-item">
                            <span className="mp-cm-lbl">Total:</span>
                            <strong className="mp-cm-val text-green" style={{ whiteSpace: 'nowrap' }}>{formatBRL(q.total)}</strong>
                          </div>
                          {q.discount > 0 && (
                            <div className="mp-cm-item">
                              <span className="mp-cm-lbl">Desconto:</span>
                              <span className="mp-cm-disc" style={{ whiteSpace: 'nowrap' }}>{formatBRL(q.discount)}</span>
                            </div>
                          )}
                        </div>

                        <div className="mp-card-footer-info">
                          <span>📅 Emissão: {formatDateBR(q.issue_date)}</span>
                          <span>⏳ Validade: {formatDateBR(q.expiry_date)}</span>
                          <span>📦 Itens: {(q.items || []).length} un</span>
                        </div>

                        <div className="mp-card-actions">
                          <button
                            type="button"
                            className="mp-btn-card-action"
                            onClick={() => setPreviewQuote(q)}
                            title="Ver Proposta Completa"
                          >
                            <Eye size={14} /> Ver
                          </button>
                          <button
                            type="button"
                            className="mp-btn-card-action text-green"
                            onClick={() => handleShareQuoteWhatsApp(q)}
                            title="WhatsApp"
                          >
                            <Share2 size={14} /> WhatsApp
                          </button>
                          {q.status !== 'Aprovado' && (
                            <button
                              type="button"
                              className="mp-btn-card-action text-orange"
                              onClick={() => handleConvertToSale(q)}
                              title="Aprovar e Vender"
                            >
                              <CheckCircle size={14} /> Aprovar
                            </button>
                          )}
                          <button
                            type="button"
                            className="mp-btn-card-action"
                            onClick={() => handleOpenNewQuote(q)}
                            title="Editar"
                          >
                            <Edit size={14} />
                          </button>
                          <button
                            type="button"
                            className="mp-btn-card-action text-danger"
                            onClick={() => handleDeleteQuote(q)}
                            title="Excluir"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              {/* MODO 3: LISTA AGRUPADA (Inspirado no print 5) */}
              {viewMode === 'list' && (
                <div className="mp-list-groups">
                  {/* GRUPO 1: Últimos 7 dias */}
                  {groupedQuotes.last7.length > 0 && (
                    <div className="mp-list-group">
                      <div className="mp-list-group-header">
                        <span className="mp-group-indicator orange" />
                        <strong>Últimos 7 dias</strong>
                        <small className="mp-group-count">({groupedQuotes.last7.length} orçamentos)</small>
                      </div>
                      <div className="mp-list-items">
                        {groupedQuotes.last7.map((q) => (
                          <QuoteListItem
                            key={q.id}
                            quote={q}
                            onPreview={() => setPreviewQuote(q)}
                            onWhatsApp={() => handleShareQuoteWhatsApp(q)}
                            onConvert={() => handleConvertToSale(q)}
                            onEdit={() => handleOpenNewQuote(q)}
                            onDelete={() => handleDeleteQuote(q)}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* GRUPO 2: Este mês */}
                  {groupedQuotes.thisMonth.length > 0 && (
                    <div className="mp-list-group">
                      <div className="mp-list-group-header">
                        <span className="mp-group-indicator blue" />
                        <strong>Este mês</strong>
                        <small className="mp-group-count">({groupedQuotes.thisMonth.length} orçamentos)</small>
                      </div>
                      <div className="mp-list-items">
                        {groupedQuotes.thisMonth.map((q) => (
                          <QuoteListItem
                            key={q.id}
                            quote={q}
                            onPreview={() => setPreviewQuote(q)}
                            onWhatsApp={() => handleShareQuoteWhatsApp(q)}
                            onConvert={() => handleConvertToSale(q)}
                            onEdit={() => handleOpenNewQuote(q)}
                            onDelete={() => handleDeleteQuote(q)}
                          />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* GRUPO 3: Anteriores */}
                  {groupedQuotes.older.length > 0 && (
                    <div className="mp-list-group">
                      <div className="mp-list-group-header">
                        <span className="mp-group-indicator purple" />
                        <strong>Anteriores / Histórico</strong>
                        <small className="mp-group-count">({groupedQuotes.older.length} orçamentos)</small>
                      </div>
                      <div className="mp-list-items">
                        {groupedQuotes.older.map((q) => (
                          <QuoteListItem
                            key={q.id}
                            quote={q}
                            onPreview={() => setPreviewQuote(q)}
                            onWhatsApp={() => handleShareQuoteWhatsApp(q)}
                            onConvert={() => handleConvertToSale(q)}
                            onEdit={() => handleOpenNewQuote(q)}
                            onDelete={() => handleDeleteQuote(q)}
                          />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <PaginationBar
                page={quotesPagination.page}
                totalPages={quotesPagination.totalPages}
                totalItems={quotesPagination.totalItems}
                pageSize={quotesPagination.pageSize}
                startIndex={quotesPagination.startIndex}
                endIndex={quotesPagination.endIndex}
                onPageChange={quotesPagination.setPage}
                onPageSizeChange={quotesPagination.setPageSize}
                itemLabel="orçamentos"
              />
            </>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* CONTEÚDO: VENDAS & PEDIDOS EM PRODUÇÃO (GESTOR / ADMIN)         */}
      {/* ============================================================== */}
      {activeSubTab === 'sales' && isManagerOrAdmin && (
        <div className="mp-sales-section">
          <div className="mp-section-intro">
            <div>
              <h3>Vendas &amp; Ordens de Produção</h3>
              <p>Acompanhe os pedidos aprovados, vendas rápidas, pagamentos e o fluxo de acabamento da {isMegaFilmes ? 'MegaFilmes' : 'Mega Print'}.</p>
            </div>
            {!isMegaFilmes && typeof onOpenQuickSale === 'function' && (
              <button
                type="button"
                className="mp-btn-quick-sale"
                onClick={onOpenQuickSale}
                title="Registrar venda direta no balcão sem precisar emitir orçamento"
              >
                <Zap size={15} />
                <span>Nova Venda Rápida</span>
              </button>
            )}
          </div>

          {/* BARRA DE FILTROS DE VENDAS & PRODUÇÃO */}
          {sales.length > 0 && (
            <div className="mp-sales-filters-bar">
              <div className="mp-sales-filters-top">
                <div className="mp-search-box" style={{ flex: '1 1 260px', minWidth: '220px' }}>
                  <Search size={15} />
                  <input
                    type="text"
                    placeholder="Buscar por O.S. (#VND...), cliente, telefone ou item..."
                    value={salesSearch}
                    onChange={(e) => setSalesSearch(e.target.value)}
                  />
                  {salesSearch && (
                    <button
                      type="button"
                      className="mp-clear-search"
                      onClick={() => setSalesSearch('')}
                      title="Limpar busca"
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>

                <div className="mp-sales-filters-selects">
                  <select
                    className="mp-sales-filter-select"
                    value={salesStageFilter}
                    onChange={(e) => setSalesStageFilter(e.target.value)}
                    title="Filtrar por etapa da produção"
                  >
                    <option value="ALL">Etapa: Todas</option>
                    <option value="Aguardando Arte">🎨 Aguardando Arte</option>
                    <option value="Em Produção">🖨️ Em Produção</option>
                    <option value="Acabamento">✂️ Acabamento</option>
                    <option value="Pronto para Retirada">📦 Pronto p/ Retirada</option>
                    <option value="Entregue">✅ Entregue</option>
                  </select>

                  <select
                    className="mp-sales-filter-select"
                    value={salesPrioFilter}
                    onChange={(e) => setSalesPrioFilter(e.target.value)}
                    title="Filtrar por prioridade"
                  >
                    <option value="ALL">Prioridade: Todas</option>
                    <option value="urgent">🚨 Urgente</option>
                    <option value="high">🔥 Alta</option>
                    <option value="normal">⏳ Normal</option>
                  </select>

                  <select
                    className="mp-sales-filter-select"
                    value={salesOriginFilter}
                    onChange={(e) => setSalesOriginFilter(e.target.value)}
                    title="Filtrar por origem do pedido"
                  >
                    <option value="ALL">Origem: Todas</option>
                    <option value="quote">📄 Ref. Orçamento</option>
                    <option value="direct">⚡ Venda Rápida</option>
                  </select>
                </div>
              </div>

              <div className="mp-sales-filters-bottom">
                <div className="mp-sales-pay-chips" role="group" aria-label="Filtro por status de pagamento">
                  <button
                    type="button"
                    className={`mp-sales-chip ${salesPayFilter === 'ALL' ? 'is-active' : ''}`}
                    onClick={() => setSalesPayFilter('ALL')}
                  >
                    Todas ({salesFilterCounts.total})
                  </button>
                  <button
                    type="button"
                    className={`mp-sales-chip tone-pending ${salesPayFilter === 'Pendente' ? 'is-active' : ''}`}
                    onClick={() => setSalesPayFilter('Pendente')}
                  >
                    Pendentes ({salesFilterCounts.pendente})
                  </button>
                  <button
                    type="button"
                    className={`mp-sales-chip tone-partial ${salesPayFilter === 'Parcial' ? 'is-active' : ''}`}
                    onClick={() => setSalesPayFilter('Parcial')}
                  >
                    Parciais ({salesFilterCounts.parcial})
                  </button>
                  <button
                    type="button"
                    className={`mp-sales-chip tone-paid ${salesPayFilter === 'Pago' ? 'is-active' : ''}`}
                    onClick={() => setSalesPayFilter('Pago')}
                  >
                    Pagas ({salesFilterCounts.pago})
                  </button>
                </div>

                <div className="mp-sales-filter-summary">
                  <span className="mp-sales-summary-pill">
                    Total filtrado: <strong>{formatBRL(salesFilterSummary.totalVal)}</strong>
                  </span>
                  {salesFilterSummary.remainingVal > 0.009 && (
                    <span className="mp-sales-summary-pill is-due">
                      A receber: <strong>{formatBRL(salesFilterSummary.remainingVal)}</strong>
                    </span>
                  )}
                  {hasActiveSalesFilters && (
                    <button
                      type="button"
                      className="mp-sales-clear-btn"
                      onClick={handleClearSalesFilters}
                    >
                      <X size={12} /> Limpar Filtros
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}

          {sales.length === 0 ? (
            <div className="mp-empty-state">
              <ShoppingBag size={48} className="text-muted" />
              <h3>Nenhuma venda registrada ainda</h3>
              <p>Ao aprovar um orçamento na aba "Orçamentos", o pedido é criado automaticamente aqui.</p>
            </div>
          ) : filteredSales.length === 0 ? (
            <div className="mp-empty-state">
              <Filter size={42} className="text-muted" />
              <h3>Nenhuma O.S. encontrada com os filtros atuais</h3>
              <p>Limpe os filtros ou ajuste os termos de pesquisa para visualizar os pedidos.</p>
              <button
                type="button"
                className="mp-btn-action-primary"
                onClick={handleClearSalesFilters}
              >
                <X size={15} /> Limpar Filtros
              </button>
            </div>
          ) : (
            <>
              <div className="mp-table-responsive">
                <table className="mp-table">
                  <thead>
                    <tr>
                      <th>Ordem de Serviço (O.S.)</th>
                      <th>Cliente</th>
                      <th>Aprovação</th>
                      <th>Início na Fila</th>
                      <th>Previsão Entrega</th>
                      <th>Prioridade</th>
                      <th>Valor Total</th>
                      <th>Status Pagamento</th>
                      <th>Etapa da Produção</th>
                      <th style={{ textAlign: 'right' }}>Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {salesPagination.paginatedItems.map((s) => {
                      const saleTotal = Number(s.total) || 0;
                      const salePaid = Number(s.paid_amount) || 0;
                      const saleRemaining = Math.max(0, Number((saleTotal - salePaid).toFixed(2)));
                      const hasDue = saleRemaining > 0.009;
                      return (
                        <tr key={s.id}>
                          <td className="mp-td-code">
                            <div className="mp-code-stack">
                              <span
                                className="mp-code-clickable"
                                title="Visualizar / Imprimir Ordem de Serviço Oficial (PDF)"
                                onClick={() => handleViewServiceOrder(s)}
                              >
                                <Eye size={13} className="text-blue" /> <strong className="mp-code-tag">#{s.code}</strong>
                              </span>
                              {s.quote_id ? (
                                <button
                                  type="button"
                                  className="mp-ref-pill mp-ref-pill-clickable"
                                  title="Consultar o orçamento comercial original que gerou esta O.S."
                                  onClick={() => handleViewSaleQuote(s)}
                                >
                                  <FileText size={10} /> Ref. Orçamento
                                </button>
                              ) : (
                                <span
                                  className="mp-ref-pill is-direct-sale"
                                  title="Venda direta registrada sem emissão de orçamento prévio"
                                >
                                  <Zap size={10} /> Venda Rápida
                                </span>
                              )}
                            </div>
                          </td>
                          <td>
                            <div className="mp-client-info">
                              <span
                                className="mp-client-name mp-client-clickable"
                                title="Clique para ver o histórico deste cliente na gráfica"
                                onClick={() =>
                                  setSelectedClientForHistory({
                                    id: s.client_id,
                                    name: s.client_name,
                                    phone: s.client_phone
                                  })
                                }
                              >
                                <User size={13} className="text-orange" /> {s.client_name}
                              </span>
                              {s.client_phone && (
                                <span className="mp-client-phone-sub">
                                  <Phone size={11} /> {s.client_phone}
                                </span>
                              )}
                            </div>
                          </td>
                          <td>{formatDateBR(s.sale_date)}</td>
                          <td>
                            <strong style={{ color: '#38bdf8' }}>
                              {formatDateBR(s.production_start_date || s.sale_date)}
                            </strong>
                          </td>
                          <td><strong>{formatDateBR(s.delivery_date)}</strong></td>
                          <td>
                            <select
                              className={`mp-prio-select-inline prio-${String(s.production_priority || 'normal').toLowerCase()}`}
                              value={String(s.production_priority || 'normal').toLowerCase()}
                              title="Definir nível de prioridade na Fila de Produção e Painel TV"
                              onChange={async (e) => {
                                const nextPrio = e.target.value;
                                await apiUpdateSaleStatus(s.id, { production_priority: nextPrio }, activeCompany);
                                loadData();
                              }}
                            >
                              <option value="normal">⏳ Normal</option>
                              <option value="high">🔥 Alta</option>
                              <option value="urgent">🚨 Urgente</option>
                            </select>
                          </td>
                          <td className="mp-td-val">
                            <strong style={{ whiteSpace: 'nowrap' }}>{formatBRL(s.total)}</strong>
                          </td>
                          <td>
                            <div className="mp-pay-cell-stack">
                              <button
                                type="button"
                                className={`mp-badge mp-pay-badge-btn ${s.payment_status === 'Pago' ? 'mp-badge-approved' : s.payment_status === 'Parcial' ? 'mp-badge-pending' : 'mp-badge-expired'}`}
                                title="Clique para informar / completar pagamento desta O.S."
                                onClick={() => setEditingSaleModal({ sale: s, initialTab: 'payment' })}
                              >
                                {s.payment_status || 'Pendente'}
                              </button>
                              {hasDue && (
                                <span className="mp-pay-sub-due">
                                  Falta {formatBRL(saleRemaining)}
                                </span>
                              )}
                              {hasDue && salePaid > 0.009 && (
                                <span className="mp-pay-sub-paid">
                                  Pago {formatBRL(salePaid)}
                                </span>
                              )}
                            </div>
                          </td>
                          <td>
                            <div className={`mp-stage-select-wrap stage-${(s.production_status || 'Em Produção').toLowerCase().replace(/[^a-z]/g, '')}`}>
                              <select
                                className="mp-status-select"
                                value={s.production_status || 'Em Produção'}
                                onChange={async (e) => {
                                  const newStatus = e.target.value;
                                  await apiUpdateSaleStatus(s.id, { production_status: newStatus }, activeCompany);
                                  loadData();
                                }}
                              >
                                <option value="Aguardando Arte">🎨 Aguardando Arte / Arquivo</option>
                                <option value="Em Produção">🖨️ Em Produção / Impressão</option>
                                <option value="Acabamento">✂️ Acabamento / Refile / Ilhós</option>
                                <option value="Pronto para Retirada">📦 Pronto para Retirada</option>
                                <option value="Entregue">✅ Entregue / Concluído</option>
                              </select>
                            </div>
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            <div className="mp-actions-cluster">
                              <button
                                type="button"
                                className={`mp-btn-icon ${hasDue ? 'is-pay-due' : ''}`}
                                title={hasDue ? `Registrar / Completar Pagamento (Falta ${formatBRL(saleRemaining)})` : 'Ver / Gerenciar Pagamentos da O.S.'}
                                onClick={() => setEditingSaleModal({ sale: s, initialTab: 'payment' })}
                              >
                                <DollarSign size={15} />
                              </button>
                              <button
                                type="button"
                                className="mp-btn-icon"
                                title="Editar Ordem de Serviço (Cliente, Prazos, Itens e Pagamentos)"
                                onClick={() => setEditingSaleModal({ sale: s, initialTab: 'details' })}
                              >
                                <Edit size={15} />
                              </button>
                              <button
                                type="button"
                                className="mp-btn-icon"
                                title="Visualizar / Baixar Ordem de Serviço (PDF)"
                                onClick={() => handleViewServiceOrder(s)}
                              >
                                <Eye size={15} />
                              </button>
                              <button
                                type="button"
                                className="mp-btn-icon text-danger"
                                title="Excluir Venda"
                                onClick={async () => {
                                  const ok = await confirmDialog({
                                    title: 'Excluir Venda',
                                    message: `Deseja excluir a venda #${s.code}?`,
                                    confirmText: 'Excluir',
                                    variant: 'danger'
                                  });
                                  if (ok) {
                                    await apiDeleteMegaPrintSale(s.id, activeCompany);
                                    loadData();
                                  }
                                }}
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <PaginationBar
                page={salesPagination.page}
                totalPages={salesPagination.totalPages}
                totalItems={salesPagination.totalItems}
                pageSize={salesPagination.pageSize}
                startIndex={salesPagination.startIndex}
                endIndex={salesPagination.endIndex}
                onPageChange={salesPagination.setPage}
                onPageSizeChange={salesPagination.setPageSize}
                itemLabel="ordens de serviço"
              />
            </>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* SUBMENU INTERNO SEMPRE NO TOPO: CATÁLOGO vs ALMOXARIFADO vs REPOSIÇÃO */}
      {/* ============================================================== */}
      {(activeSubTab === 'items' || activeSubTab === 'stock' || activeSubTab === 'restock') && (
        <div className="mp-products-subnav-bar">
          <button
            type="button"
            className={`mp-subnav-pill ${activeSubTab === 'items' ? 'active' : ''}`}
            onClick={() => setActiveSubTab('items')}
          >
            <Layers size={15} />
            <span>Catálogo de Produtos &amp; Serviços</span>
            <span className="mp-subnav-count">{items.length}</span>
          </button>

          <button
            type="button"
            className={`mp-subnav-pill is-warehouse ${activeSubTab === 'stock' ? 'active' : ''}`}
            onClick={() => setActiveSubTab('stock')}
          >
            <Package size={15} />
            <span>Almoxarifado &amp; Estoque de Insumos</span>
            <span className="mp-subnav-count">{stock.length}</span>
          </button>

          <button
            type="button"
            className={`mp-subnav-pill is-restock ${activeSubTab === 'restock' ? 'active' : ''} ${lowStockCount > 0 ? 'has-live-alerts' : ''}`}
            onClick={() => setActiveSubTab('restock')}
          >
            <AlertTriangle size={15} />
            <span>Alertas &amp; Reposição</span>
            <span className={`mp-subnav-count ${lowStockCount > 0 ? 'is-alert' : 'is-ok'}`}>
              {lowStockCount > 0 ? `🚨 ${lowStockCount} p/ repor` : 'Em dia'}
            </span>
          </button>
        </div>
      )}

      {(activeSubTab === 'stock' || activeSubTab === 'restock') && (
        <MegaPrintWarehouseSection
          company={activeCompany}
          stock={stock}
          stockMovements={stockMovements}
          items={items}
          isManagerOrAdmin={isManagerOrAdmin}
          sectionMode={activeSubTab === 'restock' ? 'restock' : 'warehouse'}
          onSwitchToWarehouse={() => setActiveSubTab('stock')}
          onRefresh={() => loadData(activeCompany)}
        />
      )}

      {activeSubTab === 'items' && (
        <div className="mp-items-section">
          <div className="mp-section-intro">
            <div>
              <h3>Catálogo de Produtos &amp; Serviços Gráficos</h3>
              <p>Cadastre materiais com precificação por metro quadrado (m²) ou unidade e vincule ao Almoxarifado para baixa automática.</p>
            </div>
            {isManagerOrAdmin ? (
              <button
                type="button"
                className="mp-btn-action-primary"
                onClick={() => {
                  setEditingItem(null);
                  setItemForm({
                    id: '',
                    name: '',
                    type: 'product',
                    calc_type: 'm2',
                    category: 'Lonas & Banners',
                    price: 0,
                    cost: 0,
                    unit_label: 'm²',
                    min_m2: 0,
                    description: '',
                    stock_qty: 0,
                    stock_item_id: '',
                    stock_consumption: 1,
                    auto_create_stock: false,
                    stock_current_qty: 0,
                    stock_min_qty: 5,
                  });
                  setIsItemModalOpen(true);
                }}
              >
                <Plus size={16} /> Cadastrar Produto / Serviço
              </button>
            ) : (
              <span className="mp-collab-readonly-badge">
                <Layers size={14} /> Consulta de Materiais &amp; Medidas
              </span>
            )}
          </div>

          {/* BARRA DE PESQUISA E FILTROS DE CATEGORIA */}
          {items.length > 0 && (
            <div className="mp-catalog-filters-bar" style={{ display: 'flex', gap: '0.75rem', margin: '1rem 0 1.25rem 0', flexWrap: 'wrap', alignItems: 'center' }}>
              <div className="mp-search-box" style={{ flex: '1 1 240px', minWidth: '220px' }}>
                <Search size={15} className="mp-search-icon" />
                <input
                  type="text"
                  placeholder="Buscar material por nome, categoria ou detalhe..."
                  value={itemSearchQuery}
                  onChange={(e) => setItemSearchQuery(e.target.value)}
                />
                {itemSearchQuery && (
                  <button
                    type="button"
                    className="mp-search-clear"
                    onClick={() => setItemSearchQuery('')}
                    title="Limpar busca"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>

              <div className="mp-catalog-category-chips" style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
                {catalogCategories.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    className={`mp-filter-chip ${itemCategoryFilter === cat ? 'active' : ''}`}
                    onClick={() => setItemCategoryFilter(cat)}
                    style={{
                      padding: '0.4rem 0.8rem',
                      borderRadius: '8px',
                      fontSize: '0.8rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      background: itemCategoryFilter === cat ? '#ff6600' : 'rgba(255, 255, 255, 0.05)',
                      color: itemCategoryFilter === cat ? '#ffffff' : 'rgba(255, 255, 255, 0.75)',
                      border: itemCategoryFilter === cat ? '1px solid #ff6600' : '1px solid rgba(255, 255, 255, 0.1)'
                    }}
                  >
                    {cat === 'ALL' ? `Todos (${items.length})` : cat}
                  </button>
                ))}
              </div>
            </div>
          )}

          {items.length === 0 ? (
            <div
              className="mp-empty-catalog-box"
              style={{
                padding: '3.5rem 2rem',
                textAlign: 'center',
                background: 'rgba(255, 255, 255, 0.02)',
                borderRadius: '16px',
                border: '1px dashed rgba(255, 255, 255, 0.15)',
                margin: '1.5rem 0'
              }}
            >
              <div style={{ color: '#ff6600', marginBottom: '0.85rem' }}>
                <Sparkles size={44} style={{ margin: '0 auto' }} />
              </div>
              <h4 style={{ fontSize: '1.25rem', fontWeight: 700, margin: '0 0 0.5rem 0', color: '#fff' }}>
                Catálogo Vazio no Banco de Dados
              </h4>
              <p style={{ maxWidth: '620px', margin: '0 auto 1.5rem auto', color: 'rgba(255, 255, 255, 0.65)', lineHeight: 1.6, fontSize: '0.92rem' }}>
                Os itens gráficos anteriores não estavam fixados no banco de dados MySQL do servidor. Clique no botão abaixo para
                inserir definitivamente mais de 30 produtos e serviços típicos de gráfica (Lonas Front e Backlight, Adesivos com recorte,
                Placas em PS e ACM, Cartões de Visita, Panfletos, Totens, Instalação e Serviços Técnicos).
              </p>
              <button
                type="button"
                className="mp-btn-action-primary"
                onClick={handleSeedDefaultCatalog}
                disabled={isSeedingItems}
                style={{ padding: '0.8rem 2rem', fontSize: '0.95rem', display: 'inline-flex', alignItems: 'center', gap: '0.5rem' }}
              >
                <Sparkles size={18} />
                <span>{isSeedingItems ? 'Gravando no Banco de Dados...' : 'Gravar Catálogo Gráfico no Banco de Dados'}</span>
              </button>
            </div>
          ) : (
            <div className="mp-table-responsive">
              <table className="mp-table">
                <thead>
                  <tr>
                    <th>Nome do Material / Serviço</th>
                    <th>Tipo</th>
                    <th>Cálculo</th>
                    <th>Categoria</th>
                    <th>Estoque / Almoxarifado</th>
                    <th>Preço de Venda</th>
                    <th>Custo Estimado</th>
                    <th style={{ textAlign: 'right' }}>{isManagerOrAdmin ? 'Ações' : 'Status'}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredCatalogItems.length === 0 ? (
                    <tr>
                      <td colSpan={8} style={{ textAlign: 'center', padding: '2rem', color: 'rgba(255,255,255,0.5)' }}>
                        Nenhum item encontrado com os filtros atuais.
                      </td>
                    </tr>
                  ) : (
                    itemsPagination.paginatedItems.map((it) => {
                      const linkedSt = it.stock_item_id ? stockByIdMap.get(String(it.stock_item_id)) : null;
                      return (
                      <tr key={it.id}>
                        <td>
                          <div className="mp-catalog-item-cell">
                            <strong className="mp-catalog-item-title">{it.name}</strong>
                            {it.description && <span className="mp-catalog-item-desc">{it.description}</span>}
                          </div>
                        </td>
                        <td>
                          <span className={`mp-badge ${it.type === 'service' ? 'mp-badge-pending' : 'mp-badge-approved'}`}>
                            {it.type === 'service' ? 'Serviço' : 'Produto'}
                          </span>
                        </td>
                        <td style={{ whiteSpace: 'nowrap', minWidth: '175px' }}>
                          <span className="mp-badge mp-badge-calc">
                            {it.calc_type === 'm2' ? '📐 Metro Quadrado (m²)' : '📦 Unidade / Quantidade'}
                          </span>
                        </td>
                        <td>{it.category}</td>
                        <td>
                          {linkedSt ? (
                            <span
                              className={`mp-cat-stock-pill ${
                                linkedSt.stock_status === 'out'
                                  ? 'is-out'
                                  : linkedSt.stock_status === 'low'
                                    ? 'is-low'
                                    : 'is-ok'
                              }`}
                              onClick={() => setActiveSubTab('stock')}
                              style={{ cursor: 'pointer' }}
                              title={`Vinculado a "${linkedSt.name}" no Almoxarifado (clique para abrir)`}
                            >
                              {linkedSt.stock_status === 'out' ? '🔴' : linkedSt.stock_status === 'low' ? '🟡' : '🟢'}{' '}
                              <strong>{linkedSt.current_qty} {linkedSt.unit === 'm2' ? 'm²' : linkedSt.unit}</strong>
                              <small>({linkedSt.name})</small>
                            </span>
                          ) : (
                            <span style={{ fontSize: '0.76rem', opacity: 0.55 }}>
                              {it.type === 'service' ? 'Mão de obra' : 'Sem vínculo'}
                            </span>
                          )}
                        </td>
                        <td className="mp-td-val">
                          <strong>R$ {Number(it.price).toFixed(2)}</strong> /{it.unit_label || 'un'}
                        </td>
                        <td>R$ {Number(it.cost).toFixed(2)}</td>
                        {isManagerOrAdmin ? (
                          <td style={{ textAlign: 'right' }}>
                            <div className="mp-actions-cluster">
                              <button
                                type="button"
                                className="mp-btn-icon"
                                onClick={() => {
                                  const existingSt = it.stock_item_id ? stockByIdMap.get(String(it.stock_item_id)) : null;
                                  setEditingItem(it);
                                  setItemForm({
                                    ...it,
                                    stock_item_id: it.stock_item_id || '',
                                    stock_consumption: Number(it.stock_consumption) > 0 ? Number(it.stock_consumption) : 1,
                                    auto_create_stock: false,
                                    stock_current_qty: existingSt ? Number(existingSt.current_qty) || 0 : Number(it.stock_qty) || 0,
                                    stock_min_qty: existingSt ? Number(existingSt.min_qty) || 5 : 5,
                                  });
                                  setIsItemModalOpen(true);
                                }}
                              >
                                <Edit size={15} />
                              </button>
                              <button
                                type="button"
                                className="mp-btn-icon text-danger"
                                onClick={async () => {
                                  const ok = await confirmDialog({
                                    title: 'Desativar Item',
                                    message: `Deseja desativar o item "${it.name}"?`,
                                    confirmText: 'Desativar',
                                    variant: 'danger'
                                  });
                                  if (ok) {
                                    await apiDeleteMegaPrintItem(it.id, activeCompany);
                                    loadData();
                                  }
                                }}
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </td>
                        ) : (
                          <td style={{ textAlign: 'right' }}>
                            <span className="mp-badge mp-badge-approved" style={{ fontSize: '0.72rem' }}>
                              Ativo
                            </span>
                          </td>
                        )}
                      </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
              <PaginationBar
                page={itemsPagination.page}
                totalPages={itemsPagination.totalPages}
                totalItems={itemsPagination.totalItems}
                pageSize={itemsPagination.pageSize}
                startIndex={itemsPagination.startIndex}
                endIndex={itemsPagination.endIndex}
                onPageChange={itemsPagination.setPage}
                onPageSizeChange={itemsPagination.setPageSize}
                itemLabel="itens do catálogo"
              />
            </div>
          )}
        </div>
      )}

      {/* ============================================================== */}
      {/* CONTEÚDO: CADASTRO DE CLIENTES (GESTOR / ADMIN)                 */}
      {/* ============================================================== */}
      {activeSubTab === 'clients' && isManagerOrAdmin && (
        <div className="mp-clients-section">
          <div className="mp-section-intro">
            <div>
              <h3>Clientes da Mega Print ({filteredClients.length})</h3>
              <p>Base de contatos, empresas e clientes frequentes da comunicação visual.</p>
            </div>
            <div className="mp-search-box" style={{ maxWidth: '340px', flex: '0 1 340px' }}>
              <Search size={15} />
              <input
                type="text"
                placeholder="Buscar cliente por nome, telefone ou CPF/CNPJ..."
                value={clientSearch}
                onChange={(e) => setClientSearch(e.target.value)}
              />
              {clientSearch && (
                <button type="button" onClick={() => setClientSearch('')} className="mp-clear-search">
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          <div className="mp-table-responsive">
            <table className="mp-table">
              <thead>
                <tr>
                  <th>Nome / Razão Social</th>
                  <th>Telefone / WhatsApp</th>
                  <th>E-mail</th>
                  <th>CPF / CNPJ</th>
                  <th>Endereço</th>
                  <th style={{ textAlign: 'right' }}>Ações / Histórico</th>
                </tr>
              </thead>
              <tbody>
                {filteredClients.length === 0 ? (
                  <tr>
                    <td colSpan={6} style={{ textAlign: 'center', padding: '2rem', color: '#94a3b8' }}>
                      Nenhum cliente encontrado com os termos pesquisados.
                    </td>
                  </tr>
                ) : (
                  clientsPagination.paginatedItems.map((c) => (
                    <tr key={c.id}>
                      <td>
                        <span
                          className="mp-client-name mp-client-clickable"
                          title="Ver histórico e pedidos deste cliente na Mega Print"
                          onClick={() => setSelectedClientForHistory(c)}
                        >
                          <User size={13} className="text-orange" /> <strong>{c.name}</strong>
                        </span>
                      </td>
                      <td>{c.phone || '—'}</td>
                      <td>{c.email || '—'}</td>
                      <td>{c.cpf_cnpj || '—'}</td>
                      <td>{c.address || '—'}</td>
                      <td style={{ textAlign: 'right' }}>
                        <div className="mp-actions-cluster" style={{ justifyContent: 'flex-end', display: 'inline-flex', gap: '0.45rem' }}>
                          <button
                            type="button"
                            className="mp-btn-action-outline-sm"
                            onClick={() => setSelectedClientForHistory(c)}
                            title="Ver histórico detalhado e pedidos"
                          >
                            <History size={13} /> Histórico &amp; Pedidos
                          </button>
                          {isManagerOrAdmin && (
                            <button
                              type="button"
                              className="mp-btn-icon text-danger"
                              onClick={() => handleDeleteClient(c)}
                              title="Excluir cliente do cadastro"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
          <PaginationBar
            page={clientsPagination.page}
            totalPages={clientsPagination.totalPages}
            totalItems={clientsPagination.totalItems}
            pageSize={clientsPagination.pageSize}
            startIndex={clientsPagination.startIndex}
            endIndex={clientsPagination.endIndex}
            onPageChange={clientsPagination.setPage}
            onPageSizeChange={clientsPagination.setPageSize}
            itemLabel="clientes"
          />
        </div>
      )}

      {/* ============================================================== */}
      {/* ABA RELATÓRIOS & BI GERENCIAL (EXCLUSIVO GESTOR / ADMIN)       */}
      {/* ============================================================== */}
      {activeSubTab === 'reports' && isManagerOrAdmin && canViewReports && (
        <MegaPrintReports
          company={activeCompany}
          quotes={quotes}
          sales={sales}
          items={items}
          clients={clients}
          purchases={purchases}
          stock={stock}
          currentUser={currentUser}
          onRefreshData={() => loadData(activeCompany)}
        />
      )}

      {/* ============================================================== */}
      {/* MODAL 1: CRIAR / EDITAR ORÇAMENTO (COM CALCULADOR M² E UNIDADE) */}
      {/* ============================================================== */}
      {isQuoteModalOpen && (
        <div className="mp-modal-overlay">
          <div className="mp-modal-card mp-quote-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="mp-modal-header">
              <div className="mp-modal-title">
                <Printer size={20} className="text-orange" />
                <div>
                  <strong>{editingQuote ? `Editar Orçamento #${editingQuote.code}` : 'Novo Orçamento Comercial'}</strong>
                  <span className="mp-modal-sub">Mega Print Comunicação Visual</span>
                </div>
              </div>
              <button type="button" className="mp-btn-close" onClick={() => setIsQuoteModalOpen(false)}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveQuote} className="mp-quote-form">
              {/* BLOCO 1: DADOS DO CLIENTE & PROPOSTA */}
              <div className="mp-form-fieldset">
                <div className="mp-fs-legend">
                  <User size={15} /> 1. Dados do Cliente &amp; Proposta
                </div>

                <div className="mp-form-grid-3">
                  <div className="mp-form-group mp-client-autocomplete-wrap">
                    <div className="mp-client-label-row">
                      <label>Nome do Cliente / Empresa *</label>
                      {recognizedQuoteClient && (
                        <span className="mp-client-recognized-badge" title="Dados preenchidos automaticamente do cadastro de clientes">
                          <CheckCircle size={11} /> Cadastrado
                        </span>
                      )}
                    </div>
                    <input
                      type="text"
                      required
                      autoComplete="off"
                      placeholder="Ex: Tribunal de Justiça, Loja Silva..."
                      value={quoteForm.client_name}
                      onFocus={() => setShowClientSuggestions(true)}
                      onBlur={() => setTimeout(() => setShowClientSuggestions(false), 160)}
                      onChange={(e) => handleQuoteClientNameChange(e.target.value)}
                      onKeyDown={(e) => {
                        if (!showClientSuggestions || quoteClientSuggestions.length === 0) return;
                        if (e.key === 'ArrowDown') {
                          e.preventDefault();
                          setHighlightedClientIdx((prev) => (prev + 1) % quoteClientSuggestions.length);
                        } else if (e.key === 'ArrowUp') {
                          e.preventDefault();
                          setHighlightedClientIdx((prev) =>
                            prev <= 0 ? quoteClientSuggestions.length - 1 : prev - 1
                          );
                        } else if (e.key === 'Enter' && quoteClientSuggestions[highlightedClientIdx]) {
                          e.preventDefault();
                          handleSelectQuoteClient(quoteClientSuggestions[highlightedClientIdx]);
                        } else if (e.key === 'Escape') {
                          setShowClientSuggestions(false);
                        }
                      }}
                    />

                    {showClientSuggestions && quoteClientSuggestions.length > 0 && (
                      <div className="mp-client-suggestions-menu">
                        <div className="mp-client-suggestions-head">
                          <User size={11} /> Clientes cadastrados ({quoteClientSuggestions.length})
                        </div>
                        {quoteClientSuggestions.map((c, idx) => (
                          <button
                            key={c.id || c.name}
                            type="button"
                            className={`mp-client-suggestion-item ${idx === highlightedClientIdx ? 'is-highlighted' : ''}`}
                            onMouseDown={(e) => {
                              e.preventDefault();
                              handleSelectQuoteClient(c);
                            }}
                            onMouseEnter={() => setHighlightedClientIdx(idx)}
                          >
                            <div className="mp-cs-main">
                              <strong>{c.name}</strong>
                              {c.cpf_cnpj && <span className="mp-cs-doc">{c.cpf_cnpj}</span>}
                            </div>
                            <div className="mp-cs-meta">
                              {c.phone && (
                                <span><Phone size={10} /> {c.phone}</span>
                              )}
                              {c.email && (
                                <span><Mail size={10} /> {c.email}</span>
                              )}
                            </div>
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  <div className="mp-form-group">
                    <label>WhatsApp / Telefone</label>
                    <input
                      type="text"
                      placeholder="(95) 99999-9999"
                      value={quoteForm.client_phone}
                      onChange={(e) => setQuoteForm({ ...quoteForm, client_phone: formatPhoneBR(e.target.value) })}
                    />
                  </div>

                  <div className="mp-form-group">
                    <label>CPF / CNPJ</label>
                    <input
                      type="text"
                      placeholder="000.000.000-00 ou 00.000.000/0001-00"
                      value={quoteForm.client_document}
                      onChange={(e) => setQuoteForm({ ...quoteForm, client_document: formatCpfCnpj(e.target.value) })}
                    />
                  </div>
                </div>

                <div className="mp-form-grid-3">
                  <div className="mp-form-group">
                    <label>Vendedor Responsável</label>
                    <input
                      type="text"
                      value={quoteForm.seller_name}
                      onChange={(e) => setQuoteForm({ ...quoteForm, seller_name: e.target.value })}
                    />
                  </div>

                  <div className="mp-form-group">
                    <label>Data de Emissão</label>
                    <input
                      type="date"
                      value={quoteForm.issue_date}
                      onChange={(e) => setQuoteForm({ ...quoteForm, issue_date: e.target.value })}
                    />
                  </div>

                  <div className="mp-form-group">
                    <label>Validade da Proposta</label>
                    <input
                      type="date"
                      value={quoteForm.expiry_date}
                      onChange={(e) => setQuoteForm({ ...quoteForm, expiry_date: e.target.value })}
                    />
                  </div>
                </div>

                <div className="mp-form-grid-2">
                  <div className="mp-form-group">
                    <label>Endereço do Cliente (Opcional)</label>
                    <input
                      type="text"
                      placeholder="Ex: Av. Ville Roy, 1234 - Centro, Boa Vista - RR"
                      value={quoteForm.client_address || ''}
                      onChange={(e) => setQuoteForm({ ...quoteForm, client_address: e.target.value })}
                    />
                  </div>

                  <div className="mp-form-group">
                    <label>Observação / Detalhes do Cliente (Opcional)</label>
                    <input
                      type="text"
                      placeholder="Ex: Ponto de referência, contato secundário, horário de entrega..."
                      value={quoteForm.client_notes || ''}
                      onChange={(e) => setQuoteForm({ ...quoteForm, client_notes: e.target.value })}
                    />
                  </div>
                </div>
              </div>

              {/* BLOCO 2: ADIÇÃO INTELIGENTE DE ITENS (COM CALCULADOR M² / UNIDADE) */}
              <div className="mp-form-fieldset">
                <div className="mp-fs-legend">
                  <Calculator size={15} /> 2. Itens do Orçamento (Produtos e Serviços)
                </div>

                {/* ADICIONADOR DE NOVO ITEM */}
                <div className="mp-add-item-box">
                  {/* CADASTRO RÁPIDO INLINE DE PRODUTO OU SERVIÇO */}
                  {showQuickItemCreator && (
                    <div className="mp-quick-item-card">
                      <div className="mp-quick-item-head">
                        <div className="mp-quick-item-title">
                          <Sparkles size={14} className="text-orange" />
                          <strong>Cadastro Rápido de Produto ou Serviço</strong>
                          <span>Digite apenas o nome (os demais campos são opcionais)</span>
                        </div>
                        <button
                          type="button"
                          className="mp-quick-item-close"
                          onClick={() => setShowQuickItemCreator(false)}
                          title="Fechar cadastro rápido"
                        >
                          <X size={15} />
                        </button>
                      </div>

                      <div className="mp-quick-item-name-row">
                        <div className="mp-form-group" style={{ flex: 1 }}>
                          <label>Nome do Produto ou Serviço *</label>
                          <input
                            type="text"
                            autoFocus
                            placeholder="Ex: Adesivo Jateado, Placa PVC 3mm, Criação de Arte..."
                            value={quickItemForm.name}
                            onChange={(e) => setQuickItemForm({ ...quickItemForm, name: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSaveQuickItem();
                              }
                            }}
                          />
                        </div>
                      </div>

                      <div className="mp-quick-item-opt-row">
                        <div className="mp-form-group">
                          <label>Modo de Cálculo</label>
                          <select
                            value={quickItemForm.calc_type}
                            onChange={(e) => setQuickItemForm({ ...quickItemForm, calc_type: e.target.value })}
                          >
                            <option value="m2">📐 Metro Quadrado (m²)</option>
                            <option value="unit">📦 Unidade (un)</option>
                          </select>
                        </div>

                        <div className="mp-form-group">
                          <label>Tipo</label>
                          <select
                            value={quickItemForm.type}
                            onChange={(e) => setQuickItemForm({ ...quickItemForm, type: e.target.value })}
                          >
                            <option value="product">Produto</option>
                            <option value="service">Serviço</option>
                          </select>
                        </div>

                        <div className="mp-form-group">
                          <label>Preço Padrão R$ (Opcional)</label>
                          <input
                            type="number"
                            step="0.01"
                            min="0"
                            placeholder="0,00"
                            value={quickItemForm.price}
                            onChange={(e) => setQuickItemForm({ ...quickItemForm, price: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSaveQuickItem();
                              }
                            }}
                          />
                        </div>

                        <div className="mp-form-group">
                          <label>Categoria (Opcional)</label>
                          <input
                            type="text"
                            placeholder="Ex: Lonas, Adesivos..."
                            value={quickItemForm.category}
                            onChange={(e) => setQuickItemForm({ ...quickItemForm, category: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSaveQuickItem();
                              }
                            }}
                          />
                        </div>
                      </div>

                      <div className="mp-quick-item-name-row">
                        <div className="mp-form-group" style={{ flex: 1 }}>
                          <label>Dados Complementares / Especificações do Produto ou Serviço (Opcional)</label>
                          <input
                            type="text"
                            placeholder="Ex: Gramatura, tipo de mídia, acabamento padrão, garantia ou detalhes técnicos..."
                            value={quickItemForm.description}
                            onChange={(e) => setQuickItemForm({ ...quickItemForm, description: e.target.value })}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleSaveQuickItem();
                              }
                            }}
                          />
                        </div>
                      </div>

                      <div className="mp-quick-item-actions">
                        <button
                          type="button"
                          className="mp-quick-item-cancel"
                          onClick={() => setShowQuickItemCreator(false)}
                          disabled={quickItemSaving}
                        >
                          Cancelar
                        </button>
                        <button
                          type="button"
                          className="mp-quick-item-save"
                          onClick={handleSaveQuickItem}
                          disabled={quickItemSaving || !quickItemForm.name.trim()}
                        >
                          <Plus size={14} />
                          {quickItemSaving ? 'Salvando...' : 'Salvar e Selecionar'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* LINHA 1 ALINHADA: BUSCA/CADASTRO DE PRODUTO + MODO DE CÁLCULO + PREÇO */}
                  <div className="mp-item-top-grid">
                    <div className="mp-form-group mp-item-autocomplete-wrap">
                      <div className="mp-catalog-label-row">
                        <label>
                          Produto ou Serviço
                          {newItemRow.name.trim() && (
                            exactCatalogMatch || newItemRow.item_id ? (
                              <span className="mp-item-status-pill is-saved">
                                <CheckCircle size={10} /> Catálogo
                              </span>
                            ) : (
                              <span className="mp-item-status-pill is-new" title="Ao inserir, este item será cadastrado automaticamente no catálogo">
                                <Sparkles size={10} /> Novo (cadastra na hora)
                              </span>
                            )
                          )}
                        </label>
                        <button
                          type="button"
                          className={`mp-btn-quick-item ${showQuickItemCreator ? 'is-open' : ''}`}
                          onClick={() => {
                            if (!showQuickItemCreator) {
                              handleOpenQuickItemFromSearch(newItemRow.name.trim());
                            } else {
                              setShowQuickItemCreator(false);
                            }
                          }}
                          title="Abrir cadastro rápido com dados complementares"
                        >
                          <Plus size={12} /> Novo Produto / Serviço
                        </button>
                      </div>

                      <div className="mp-item-search-input-wrap">
                        <Search size={14} className="mp-item-search-icon" />
                        <input
                          type="text"
                          autoComplete="off"
                          placeholder="Digite para buscar na base ou cadastrar novo..."
                          value={newItemRow.name}
                          onFocus={() => setShowItemSuggestions(true)}
                          onBlur={() => setTimeout(() => setShowItemSuggestions(false), 170)}
                          onChange={(e) => handleQuoteItemSearchChange(e.target.value)}
                          onKeyDown={(e) => {
                            if (!showItemSuggestions) return;
                            const totalOpts = quoteItemSuggestions.length;
                            if (e.key === 'ArrowDown' && totalOpts > 0) {
                              e.preventDefault();
                              setHighlightedItemIdx((prev) => (prev + 1) % totalOpts);
                            } else if (e.key === 'ArrowUp' && totalOpts > 0) {
                              e.preventDefault();
                              setHighlightedItemIdx((prev) => (prev <= 0 ? totalOpts - 1 : prev - 1));
                            } else if (e.key === 'Enter') {
                              e.preventDefault();
                              if (totalOpts > 0 && quoteItemSuggestions[highlightedItemIdx]) {
                                handleSelectCatalogItem(quoteItemSuggestions[highlightedItemIdx].id);
                                setShowItemSuggestions(false);
                              } else if (newItemRow.name.trim()) {
                                handleOpenQuickItemFromSearch(newItemRow.name.trim());
                              }
                            } else if (e.key === 'Escape') {
                              setShowItemSuggestions(false);
                            }
                          }}
                        />
                        {newItemRow.name && (
                          <button
                            type="button"
                            className="mp-item-clear-btn"
                            title="Limpar produto selecionado"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              setNewItemRow((prev) => ({ ...prev, item_id: '', name: '', unit_price: 0, total: 0 }));
                              setShowItemSuggestions(true);
                            }}
                          >
                            <X size={13} />
                          </button>
                        )}
                      </div>

                      {showItemSuggestions && (
                        <div className="mp-item-suggestions-menu">
                          <div className="mp-client-suggestions-head">
                            <Layers size={11} />
                            {newItemRow.name.trim()
                              ? `Resultados no catálogo (${quoteItemSuggestions.length})`
                              : `Catálogo Mega Print (${items.length} itens)`}
                          </div>

                          {quoteItemSuggestions.map((it, idx) => (
                            <button
                              key={it.id}
                              type="button"
                              className={`mp-item-suggestion-row ${idx === highlightedItemIdx ? 'is-highlighted' : ''}`}
                              onMouseDown={(e) => {
                                e.preventDefault();
                                handleSelectCatalogItem(it.id);
                                setShowItemSuggestions(false);
                              }}
                              onMouseEnter={() => setHighlightedItemIdx(idx)}
                            >
                              <div className="mp-is-top">
                                <strong>{it.name}</strong>
                                <span className="mp-is-price">
                                  R$ {Number(it.price || 0).toFixed(2)}/{it.calc_type === 'm2' ? 'm²' : 'un'}
                                </span>
                              </div>
                              <div className="mp-is-sub">
                                <span className="mp-is-cat">{it.category || 'Impressão'}</span>
                                {it.description && <span className="mp-is-desc">{it.description}</span>}
                              </div>
                            </button>
                          ))}

                          {newItemRow.name.trim() && !exactCatalogMatch && (
                            <button
                              type="button"
                              className="mp-item-create-cta"
                              onMouseDown={(e) => {
                                e.preventDefault();
                                handleOpenQuickItemFromSearch(newItemRow.name.trim());
                              }}
                            >
                              <Plus size={14} />
                              <div>
                                <strong>Cadastrar &ldquo;{newItemRow.name.trim()}&rdquo; no catálogo</strong>
                                <span>Adicionar dados complementares, categoria e preço padrão</span>
                              </div>
                            </button>
                          )}
                        </div>
                      )}
                    </div>

                    <div className="mp-form-group">
                      <label>Modo de Cálculo</label>
                      <select
                        value={newItemRow.calc_type}
                        onChange={(e) => handleItemDimChange('calc_type', e.target.value)}
                      >
                        <option value="m2">📐 Metro Quadrado (m²)</option>
                        <option value="unit">📦 Unidade (un)</option>
                      </select>
                    </div>

                    <div className="mp-form-group">
                      <label>{newItemRow.calc_type === 'm2' ? 'Preço / m² (R$)' : 'Preço Unit. (R$)'}</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        value={newItemRow.unit_price}
                        onChange={(e) => handleItemDimChange('unit_price', e.target.value)}
                      />
                    </div>
                  </div>

                  {/* SE FOR CÁLCULO EM M²: LINHA ÚNICA ALINHADA */}
                  {newItemRow.calc_type === 'm2' ? (
                    <div className="mp-m2-calc-grid">
                      <div className="mp-form-group">
                        <label>Largura (m)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="Ex: 2.50"
                          value={newItemRow.width}
                          onChange={(e) => handleItemDimChange('width', e.target.value)}
                        />
                      </div>

                      <span className="mp-calc-x">×</span>

                      <div className="mp-form-group">
                        <label>Altura (m)</label>
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="Ex: 1.20"
                          value={newItemRow.height}
                          onChange={(e) => handleItemDimChange('height', e.target.value)}
                        />
                      </div>

                      <span className="mp-calc-equal">=</span>

                      <div className="mp-form-group mp-m2-preview">
                        <label>Área Calc.</label>
                        <strong>{newItemRow.m2 || 0} m²</strong>
                      </div>

                      <div className="mp-form-group">
                        <label>Qtd</label>
                        <input
                          type="number"
                          min="1"
                          value={newItemRow.quantity}
                          onChange={(e) => handleItemDimChange('quantity', e.target.value)}
                        />
                      </div>

                      <div className="mp-form-group mp-subtotal-preview">
                        <label>Subtotal do Item</label>
                        <strong className="text-green" style={{ whiteSpace: 'nowrap' }}>{formatBRL(newItemRow.total || 0)}</strong>
                      </div>
                    </div>
                  ) : (
                    /* SE FOR POR UNIDADE: QUANTIDADE X PREÇO */
                    <div className="mp-unit-calculator-row">
                      <div className="mp-form-group" style={{ flex: '1 1 120px' }}>
                        <label>Quantidade</label>
                        <input
                          type="number"
                          min="1"
                          value={newItemRow.quantity}
                          onChange={(e) => handleItemDimChange('quantity', e.target.value)}
                        />
                      </div>

                      <div className="mp-form-group mp-subtotal-preview" style={{ flex: '1 1 150px' }}>
                        <label>Subtotal do Item</label>
                        <strong className="text-green" style={{ whiteSpace: 'nowrap' }}>{formatBRL(newItemRow.total || 0)}</strong>
                      </div>
                    </div>
                  )}

                  <div className="mp-form-grid-item-finish">
                    <div className="mp-form-group" style={{ flex: '1 1 300px' }}>
                      <label>Dados Complementares / Acabamento do Produto ou Serviço (Opcional)</label>
                      <input
                        type="text"
                        placeholder="Ex: Ilhós a cada 30cm, reforço, laminação fosca, instalação inclusa, corte especial..."
                        value={newItemRow.finishing}
                        onChange={(e) => setNewItemRow({ ...newItemRow, finishing: e.target.value })}
                      />
                    </div>

                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                      {editingQuoteItemIndex !== null && (
                        <button
                          type="button"
                          className="mp-btn-secondary"
                          onClick={handleCancelEditQuoteItem}
                          style={{ height: '42px', padding: '0 14px' }}
                        >
                          <X size={15} /> Cancelar
                        </button>
                      )}
                      <button
                        type="button"
                        className="mp-btn-add-item"
                        onClick={handleAddItemToQuote}
                      >
                        {editingQuoteItemIndex !== null ? (
                          <><Save size={16} /> Atualizar Item</>
                        ) : (
                          <><Plus size={16} /> Inserir Item no Orçamento</>
                        )}
                      </button>
                    </div>
                  </div>
                </div>

                {/* TABELA DE ITENS ADICIONADOS */}
                {quoteForm.items.length > 0 && (
                  <div className="mp-table-responsive" style={{ marginTop: '1rem' }}>
                    <table className="mp-table mp-items-added-table">
                      <thead>
                        <tr>
                          <th>Item</th>
                          <th>Dimensões / Área</th>
                          <th>Qtd</th>
                          <th style={{ whiteSpace: 'nowrap' }}>Valor Unitário</th>
                          <th style={{ whiteSpace: 'nowrap' }}>Subtotal</th>
                          <th style={{ width: 88, textAlign: 'right' }}>Ações</th>
                        </tr>
                      </thead>
                      <tbody>
                        {quoteForm.items.map((it, idx) => (
                          <tr
                            key={it.id || idx}
                            style={editingQuoteItemIndex === idx ? { background: 'rgba(245, 158, 11, 0.1)' } : undefined}
                          >
                            <td>
                              <strong>{it.name}</strong>
                              {it.finishing && (
                                <small className="mp-client-doc" style={{ display: 'block', marginTop: 2 }}>
                                  {it.finishing}
                                </small>
                              )}
                            </td>
                            <td style={{ whiteSpace: 'nowrap' }}>
                              {it.calc_type === 'm2'
                                ? `${it.width}m × ${it.height}m (${it.m2} m²)`
                                : '—'}
                            </td>
                            <td style={{ whiteSpace: 'nowrap' }}>{it.quantity}</td>
                            <td style={{ whiteSpace: 'nowrap' }}>{formatBRL(it.unit_price)}</td>
                            <td style={{ whiteSpace: 'nowrap' }}>
                              <strong className="text-green" style={{ whiteSpace: 'nowrap' }}>
                                {formatBRL(it.total)}
                              </strong>
                            </td>
                            <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                                <button
                                  type="button"
                                  className="mp-btn-icon"
                                  title="Editar este item"
                                  onClick={() => handleEditItemFromQuote(idx)}
                                  style={{ color: '#fbbf24' }}
                                >
                                  <Edit size={14} />
                                </button>
                                <button
                                  type="button"
                                  className="mp-btn-icon text-danger"
                                  title="Remover este item"
                                  onClick={() => handleRemoveItemFromQuote(idx)}
                                >
                                  <Trash2 size={14} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              {/* BLOCO 3: CONDIÇÕES COMERCIAIS, PRAZO & FECHAMENTO */}
              <div className="mp-form-fieldset mp-closing-block">
                <div className="mp-fs-legend">
                  <CreditCard size={15} /> 3. Condições Comerciais &amp; Fechamento
                </div>

                {/* ---- FORMA DE PAGAMENTO & PRAZO (MENUS) ---- */}
                <div className="mp-cc-selects">
                  <div className="mp-cc-section">
                    <div className="mp-cc-head">
                      <span className="mp-cc-title"><Wallet size={14} /> Forma de Pagamento</span>
                    </div>
                    <select
                      className="mp-cc-select"
                      value={isCustomPayment ? 'CUSTOM' : quoteForm.payment_method}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === 'CUSTOM') {
                          setIsCustomPayment(true);
                          setQuoteForm({ ...quoteForm, payment_method: '' });
                        } else {
                          setIsCustomPayment(false);
                          setQuoteForm({ ...quoteForm, payment_method: val });
                        }
                      }}
                    >
                      <optgroup label="À vista">
                        <option value="Pix à Vista">Pix à Vista</option>
                        <option value="Cartão de Débito">Cartão de Débito</option>
                        <option value="Cartão de Crédito à Vista">Cartão de Crédito à Vista</option>
                        <option value="100% Antecipado">100% Antecipado</option>
                      </optgroup>
                      <optgroup label="Entrada + saldo na entrega">
                        <option value="50% de Entrada + 50% na Entrega">50% de Entrada + 50% na Entrega</option>
                        <option value="30% de Entrada + 70% na Entrega">30% de Entrada + 70% na Entrega</option>
                      </optgroup>
                      <optgroup label="Parcelado no cartão">
                        <option value="Cartão de Crédito em até 3x sem juros">Cartão de Crédito em até 3x sem juros</option>
                        <option value="Cartão de Crédito em até 6x (juros da operadora)">Cartão de Crédito em até 6x (juros da operadora)</option>
                      </optgroup>
                      <optgroup label="Faturado / Empresas">
                        <option value="Boleto Faturado — 15 dias">Boleto Faturado — 15 dias</option>
                        <option value="Boleto Faturado — 30 dias">Boleto Faturado — 30 dias</option>
                        <option value="Empenho / Ordem de Compra">Empenho / Ordem de Compra (órgãos públicos)</option>
                      </optgroup>
                      <option value="CUSTOM">Outra condição (personalizada)...</option>
                    </select>
                    {isCustomPayment ? (
                      <input
                        type="text"
                        className="mp-cc-custom-input"
                        placeholder="Ex: 40% de entrada + 3 parcelas de R$ 500,00 no boleto..."
                        value={quoteForm.payment_method}
                        onChange={(e) => setQuoteForm({ ...quoteForm, payment_method: e.target.value })}
                        autoFocus
                      />
                    ) : (
                      selectedPayment && <span className="mp-cc-hint">{selectedPayment.desc}</span>
                    )}
                  </div>

                  <div className="mp-cc-section">
                    <div className="mp-cc-head">
                      <span className="mp-cc-title"><Timer size={14} /> Prazo de Produção / Entrega</span>
                    </div>
                    <select
                      className="mp-cc-select"
                      value={isCustomDeadline ? 'CUSTOM' : quoteForm.delivery_deadline}
                      onChange={(e) => {
                        const val = e.target.value;
                        if (val === 'CUSTOM') {
                          setIsCustomDeadline(true);
                          setQuoteForm({ ...quoteForm, delivery_deadline: '' });
                        } else {
                          setIsCustomDeadline(false);
                          setQuoteForm({ ...quoteForm, delivery_deadline: val });
                        }
                      }}
                    >
                      <optgroup label="Imediato">
                        <option value="Pronta Entrega (mesmo dia)">Pronta Entrega (mesmo dia)</option>
                        <option value="Express — 24 horas">Express — 24 horas (urgência)</option>
                      </optgroup>
                      <optgroup label="Prazo padrão">
                        <option value="2 a 3 dias úteis">2 a 3 dias úteis</option>
                        <option value="3 a 5 dias úteis">3 a 5 dias úteis</option>
                        <option value="5 a 7 dias úteis">5 a 7 dias úteis</option>
                      </optgroup>
                      <optgroup label="Projetos maiores">
                        <option value="7 a 10 dias úteis">7 a 10 dias úteis</option>
                        <option value="10 a 15 dias úteis">10 a 15 dias úteis</option>
                        <option value="Data agendada com o cliente">Data agendada com o cliente</option>
                      </optgroup>
                      <option value="CUSTOM">Outro prazo (personalizado)...</option>
                    </select>
                    {isCustomDeadline ? (
                      <input
                        type="text"
                        className="mp-cc-custom-input"
                        placeholder="Ex: Entrega até 15/12 · instalação agendada para o fim de semana..."
                        value={quoteForm.delivery_deadline}
                        onChange={(e) => setQuoteForm({ ...quoteForm, delivery_deadline: e.target.value })}
                        autoFocus
                      />
                    ) : (
                      <span className="mp-cc-hint">
                        {(DEADLINE_OPTIONS.find((o) => o.label === quoteForm.delivery_deadline) || {}).desc}
                        {' · contado após aprovação da arte e sinal'}
                      </span>
                    )}
                  </div>
                </div>

                {/* ---- DESCONTO + OBSERVAÇÕES ---- */}
                <div className="mp-cc-bottom-grid">
                  <div className="mp-cc-section">
                    <div className="mp-cc-head">
                      <span className="mp-cc-title"><Percent size={14} /> Desconto Comercial</span>
                    </div>

                    <div className="mp-cc-discount">
                      <div className="mp-cc-seg">
                        <button
                          type="button"
                          className={discountMode === 'value' ? 'active' : ''}
                          onClick={() => setDiscountMode('value')}
                        >
                          R$
                        </button>
                        <button
                          type="button"
                          className={discountMode === 'percent' ? 'active' : ''}
                          onClick={() => {
                            setDiscountMode('percent');
                            setDiscountInput('');
                          }}
                        >
                          %
                        </button>
                      </div>

                      {discountMode === 'value' ? (
                        <input
                          type="number"
                          step="0.01"
                          min="0"
                          placeholder="0,00"
                          value={quoteForm.discount === 0 ? '' : quoteForm.discount}
                          onChange={(e) => setQuoteForm({ ...quoteForm, discount: parseFloat(e.target.value) || 0 })}
                        />
                      ) : (
                        <input
                          type="number"
                          step="0.5"
                          min="0"
                          max="100"
                          placeholder="0"
                          value={discountInput}
                          onChange={(e) => setDiscountInput(e.target.value)}
                        />
                      )}
                    </div>

                    <div className="mp-cc-quick">
                      {[0, 5, 10, 15].map((pct) => (
                        <button
                          key={pct}
                          type="button"
                          onClick={() => {
                            setDiscountMode('percent');
                            setDiscountInput(String(pct));
                          }}
                        >
                          {pct === 0 ? 'Sem desconto' : `${pct}%`}
                        </button>
                      ))}
                    </div>
                  </div>

                  <div className="mp-cc-section">
                    <div className="mp-cc-head">
                      <span className="mp-cc-title"><FileText size={14} /> Observações da Proposta</span>
                      <span className="mp-cc-hint">Aparece no documento impresso</span>
                    </div>
                    <textarea
                      rows={4}
                      className="mp-cc-notes"
                      placeholder="Ex: Instalação inclusa · arquivos em PDF/CDR fornecidos pelo cliente · acabamento com ilhós a cada 50 cm..."
                      value={quoteForm.notes}
                      onChange={(e) => setQuoteForm({ ...quoteForm, notes: e.target.value })}
                    />
                  </div>
                </div>

                {/* ---- PAINEL DE TOTAIS ---- */}
                <div className="mp-cc-totals">
                  <div className="mp-cc-totals-left">
                    <div className="mp-cc-line">
                      <span>Subtotal ({quoteForm.items.length} {quoteForm.items.length === 1 ? 'item' : 'itens'})</span>
                      <strong>{formatBRL(quoteSubtotal)}</strong>
                    </div>
                    <div className="mp-cc-line">
                      <span>
                        Desconto
                        {discountMode === 'percent' && Number(discountInput) > 0 ? ` (${Number(discountInput)}%)` : ''}
                      </span>
                      <strong className={Number(quoteForm.discount) > 0 ? 'neg' : ''}>
                        - {formatBRL(quoteForm.discount)}
                      </strong>
                    </div>
                    {selectedPayment?.entryPct > 0 && quoteTotal > 0 && (
                      <div className="mp-cc-split">
                        <span>Entrada ({selectedPayment.entryPct}%): <b>{formatBRL((quoteTotal * selectedPayment.entryPct) / 100)}</b></span>
                        <span>Na entrega: <b>{formatBRL(quoteTotal - (quoteTotal * selectedPayment.entryPct) / 100)}</b></span>
                      </div>
                    )}
                    {selectedPayment?.installments > 1 && quoteTotal > 0 && (
                      <div className="mp-cc-split">
                        <span>Em até <b>{selectedPayment.installments}x</b> de <b>{formatBRL(quoteTotal / selectedPayment.installments)}</b></span>
                      </div>
                    )}
                  </div>

                  <div className="mp-cc-totals-right">
                    <span>Total da Proposta</span>
                    <strong>{formatBRL(quoteTotal)}</strong>
                  </div>
                </div>
              </div>

              <div className="mp-modal-actions">
                <button
                  type="button"
                  className="mp-btn-cancel"
                  onClick={() => setIsQuoteModalOpen(false)}
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="mp-btn-action-primary"
                >
                  Salvar Orçamento
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL ORDEM DE SERVIÇO OFICIAL (O.S. EM PDF / IMPRESSÃO)       */}
      {/* ============================================================== */}
      {previewServiceOrder && (
        <MegaPrintServiceOrderModal
          company={activeCompany}
          sale={previewServiceOrder}
          linkedQuote={
            quotes.find(
              (x) =>
                (previewServiceOrder.quote_id &&
                  (x.id === previewServiceOrder.quote_id || x.code === previewServiceOrder.quote_id)) ||
                (x.sale_id && x.sale_id === previewServiceOrder.id)
            ) || null
          }
          currentUser={currentUser}
          onViewOriginalQuote={(origQ) => {
            setReturnToServiceOrder(previewServiceOrder);
            setPreviewServiceOrder(null);
            setPreviewQuote(origQ);
          }}
          onClose={() => {
            setReturnToServiceOrder(null);
            setPreviewServiceOrder(null);
          }}
        />
      )}

      {/* ============================================================== */}
      {/* MODAL DE APROVAÇÃO DE ORÇAMENTO -> ORDEM DE SERVIÇO & FILA     */}
      {/* ============================================================== */}
      {approvingQuote && (
        <div className="mp-modal-overlay">
          <div className="mp-modal-card mp-item-modal-card mp-exec-modal-wide" onClick={(e) => e.stopPropagation()}>
            <div className="mp-modal-header mp-item-modal-header">
              <div className="mp-modal-title">
                <div className="mp-modal-title-icon">
                  <CheckCircle size={20} className="text-emerald" />
                </div>
                <div>
                  <strong>Aprovar Orçamento #{approvingQuote.code} &amp; Gerar Ordem de Serviço</strong>
                  <span className="mp-modal-subtitle">
                    Cliente: {approvingQuote.client_name} • Total: {formatBRL(approvingQuote.total)} • Prazo do Orçamento:{' '}
                    {approvingQuote.delivery_deadline || '2 a 3 dias úteis'}
                  </span>
                </div>
              </div>
              <button type="button" className="mp-btn-close" onClick={() => setApprovingQuote(null)}>
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleConfirmConvertQuoteToSale} className="mp-item-form-modern">
              <div className="mp-form-section-card">
                <div className="mp-form-grid-2">
                  <div className="mp-form-group">
                    <label>
                      <Play size={13} className="text-blue" />
                      <span>Data de Entrada na Fila / Início de Produção *</span>
                    </label>
                    <input
                      type="date"
                      required
                      className="mp-input-styled font-bold"
                      value={approvalForm.production_start_date}
                      onChange={(e) => {
                        const nextStart = e.target.value;
                        const autoDelivery = computeDeliveryDateFromDeadline(
                          nextStart,
                          approvingQuote.delivery_deadline
                        );
                        setApprovalForm((prev) => ({
                          ...prev,
                          production_start_date: nextStart,
                          delivery_date: autoDelivery,
                        }));
                      }}
                    />
                  </div>

                  <div className="mp-form-group">
                    <label>
                      <Calendar size={13} className="text-emerald" />
                      <span>Data Prevista de Entrega / Finalização *</span>
                    </label>
                    <input
                      type="date"
                      required
                      className="mp-input-styled font-bold"
                      value={approvalForm.delivery_date}
                      onChange={(e) =>
                        setApprovalForm((prev) => ({ ...prev, delivery_date: e.target.value }))
                      }
                    />
                  </div>
                </div>

                <div className="mp-unit-cost-hint" style={{ marginTop: '8px' }}>
                  📅 Prazo informado ao cliente no orçamento: <strong>{approvingQuote.delivery_deadline || '2 a 3 dias úteis'}</strong>{' '}
                  — a data de entrega foi calculada automaticamente a partir da entrada na fila e pode ser ajustada se necessário.
                </div>

                <div className="mp-form-group" style={{ marginTop: '14px' }}>
                  <label>
                    <Flame size={13} className="text-orange" />
                    <span>Nível de Prioridade na Produção *</span>
                  </label>
                  <div className="mp-priority-selector-grid" role="radiogroup" aria-label="Nível de Prioridade na Produção">
                    {[
                      {
                        id: 'normal',
                        emoji: '⏳',
                        title: 'Normal',
                        desc: 'Fila padrão por prazo',
                      },
                      {
                        id: 'high',
                        emoji: '🔥',
                        title: 'Alta Prioridade',
                        desc: 'Antecipar na fila',
                      },
                      {
                        id: 'urgent',
                        emoji: '🚨',
                        title: 'Urgente',
                        desc: 'Topo da fila & alerta na TV',
                      },
                    ].map((opt) => {
                      const isSelected = (approvalForm.production_priority || 'normal') === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          className={`mp-prio-option-btn is-${opt.id} ${isSelected ? 'active' : ''}`}
                          onClick={() =>
                            setApprovalForm((prev) => ({
                              ...prev,
                              production_priority: opt.id,
                            }))
                          }
                        >
                          <span className="mp-prio-opt-top">
                            <span className="mp-prio-opt-emoji">{opt.emoji}</span>
                            <strong className="mp-prio-opt-title">{opt.title}</strong>
                          </span>
                          <span className="mp-prio-opt-desc">{opt.desc}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>

              <div className="mp-form-section-card">
                <div className="mp-form-grid-2">
                  <div className="mp-form-group">
                    <label>
                      <DollarSign size={13} className="text-emerald" />
                      <span>Valor Pago / Entrada Recebida (R$)</span>
                    </label>
                    <div className="mp-input-currency-wrapper">
                      <span className="mp-currency-prefix">R$</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max={Number(approvingQuote.total) || 9999999}
                        className="mp-input-styled mp-input-with-prefix font-bold"
                        value={approvalForm.paid_amount}
                        onChange={(e) =>
                          setApprovalForm((prev) => ({
                            ...prev,
                            paid_amount: parseFloat(e.target.value) || 0,
                          }))
                        }
                      />
                    </div>
                  </div>

                  <div className="mp-form-group">
                    <label>
                      <CreditCard size={13} />
                      <span>Condição Acordada</span>
                    </label>
                    <input
                      type="text"
                      disabled
                      className="mp-input-styled"
                      value={approvingQuote.payment_method || 'Conforme proposta'}
                    />
                  </div>
                </div>

                <div className="mp-form-group" style={{ marginTop: '10px' }}>
                  <label>
                    <FileText size={13} className="text-amber" />
                    <span>Instruções Iniciais para a Fila de Produção (Opcional)</span>
                  </label>
                  <input
                    type="text"
                    className="mp-input-styled"
                    placeholder="Ex: Priorizar impressão hoje à tarde; cliente enviará arte vetorizada..."
                    value={approvalForm.production_notes}
                    onChange={(e) =>
                      setApprovalForm((prev) => ({ ...prev, production_notes: e.target.value }))
                    }
                  />
                </div>
              </div>

              {/* PRÉVIA DE IMPACTO NO ALMOXARIFADO (NÃO BLOQUEIA A VENDA) */}
              {Array.isArray(approvingQuote.items) && approvingQuote.items.length > 0 && (
                <div className="mp-form-section-card">
                  <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.8rem', fontWeight: 700, marginBottom: 8 }}>
                    <Package size={14} className="text-orange" />
                    <span>Baixa Automática Prevista no Almoxarifado:</span>
                  </label>
                  <div className="mp-approval-stock-list">
                    {approvingQuote.items.map((qIt, idx) => {
                      const catMatch =
                        items.find((c) => String(c.id) === String(qIt.item_id)) ||
                        items.find((c) => String(c.name || '').toLowerCase() === String(qIt.name || '').toLowerCase());
                      const stItem =
                        (catMatch?.stock_item_id && stockByIdMap.get(String(catMatch.stock_item_id))) ||
                        stock.find((s) => String(s.name || '').toLowerCase() === String(qIt.name || '').toLowerCase()) ||
                        null;

                      const qty = Number(qIt.quantity) || 1;
                      const m2 =
                        qIt.calc_type === 'm2'
                          ? (Number(qIt.m2) || Number(qIt.width || 0) * Number(qIt.height || 0) || 1) * qty
                          : qty;
                      const factor = Number(catMatch?.stock_consumption) > 0 ? Number(catMatch.stock_consumption) : 1;
                      const debit = Number((m2 * factor).toFixed(2));
                      const after = stItem ? Number((Number(stItem.current_qty || 0) - debit).toFixed(2)) : null;
                      const willAlert =
                        stItem && (after <= 0 || (stItem.effective_min_qty > 0 && after <= stItem.effective_min_qty));

                      return (
                        <div key={idx} className={`mp-approval-stock-row ${willAlert ? 'is-alert' : ''}`}>
                          <span>
                            <strong>{qIt.name}</strong> ({qty}x)
                          </span>
                          {stItem ? (
                            <span>
                              Debita <strong>-{debit} {stItem.unit}</strong> de <em>{stItem.name}</em> (Saldo após:{' '}
                              <strong>{after} {stItem.unit}</strong>)
                              {willAlert && ' ⚠️ Gerará Alerta de Compra'}
                            </span>
                          ) : (
                            <span style={{ opacity: 0.65 }}>Sem insumo físico vinculado</span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="mp-modal-actions mp-item-modal-actions">
                <button
                  type="button"
                  className="mp-btn-cancel-modern"
                  onClick={() => setApprovingQuote(null)}
                >
                  <X size={15} /> Cancelar
                </button>
                <button
                  type="submit"
                  className="mp-btn-action-primary-modern"
                  disabled={isConvertingQuote}
                >
                  <CheckCircle size={16} />{' '}
                  {isConvertingQuote ? 'Gerando Ordem de Serviço...' : 'Confirmar & Gerar Ordem de Serviço'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL 2: PROPOSTA COMERCIAL OFICIAL COM AUTENTICAÇÃO DIGITAL   */}
      {/* ============================================================== */}
      {previewQuote && (
        <MegaPrintProposalModal
          company={activeCompany}
          quote={previewQuote}
          currentUser={currentUser}
          returnServiceOrderCode={returnToServiceOrder?.code || null}
          onClose={() => {
            setPreviewQuote(null);
            if (returnToServiceOrder) {
              setPreviewServiceOrder(returnToServiceOrder);
              setReturnToServiceOrder(null);
            }
          }}
        />
      )}

      {/* ============================================================== */}
      {/* MODAL 4: HISTÓRICO COMPLETO DO CLIENTE NA MEGA PRINT           */}
      {/* ============================================================== */}
      {selectedClientForHistory && (
        <MegaPrintClientHistoryModal
          client={selectedClientForHistory}
          clientName={
            typeof selectedClientForHistory === 'string'
              ? selectedClientForHistory
              : selectedClientForHistory.name
          }
          clients={clients}
          quotes={quotes}
          sales={sales}
          onClose={() => setSelectedClientForHistory(null)}
          onCloneToNewQuote={handleCloneToNewQuote}
          onPreviewQuote={(q) => setPreviewQuote(q)}
          onNewQuoteForClient={handleNewQuoteForClient}
        />
      )}

      {/* ============================================================== */}
      {/* MODAL 3: CADASTRO / EDIÇÃO DE PRODUTO OU SERVIÇO               */}
      {/* ============================================================== */}
      {isItemModalOpen && (
        <div className="mp-modal-overlay">
          <div className="mp-modal-card mp-item-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="mp-modal-header mp-item-modal-header">
              <div className="mp-modal-title">
                <div className="mp-modal-title-icon">
                  <Layers size={20} className="text-orange" />
                </div>
                <div>
                  <strong>{editingItem ? 'Editar Item do Catálogo' : 'Novo Produto ou Serviço'}</strong>
                  <span className="mp-modal-subtitle">
                    Cadastre produtos gráficos, lonas, adesivos ou serviços com cálculo por m² ou unidade
                  </span>
                </div>
              </div>
              <button
                type="button"
                className="mp-btn-close"
                title="Fechar janela (X)"
                onClick={() => setIsItemModalOpen(false)}
              >
                <X size={18} />
              </button>
            </div>

            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await apiSaveMegaPrintItem(itemForm, activeCompany);
                if (res && res.success) {
                  setIsItemModalOpen(false);
                  loadData();
                }
              }}
              className="mp-item-form-modern"
            >
              {/* Bloco 1: Identificação & Modo */}
              <div className="mp-form-section-card">
                <div className="mp-form-group">
                  <label>
                    <Tag size={13} className="text-orange" />
                    <span>Nome do Produto ou Serviço</span>
                    <span className="mp-required-dot">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    className="mp-input-styled"
                    placeholder="Ex: Lona Frontlight 440g, Adesivo Vinil Fosco, Fachada ACM..."
                    value={itemForm.name}
                    onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
                  />
                </div>

                <div className="mp-form-grid-2">
                  <div className="mp-form-group">
                    <label>
                      <Package size={13} className="text-blue" />
                      <span>Tipo</span>
                    </label>
                    <select
                      className="mp-select-styled"
                      value={itemForm.type}
                      onChange={(e) => setItemForm({ ...itemForm, type: e.target.value })}
                    >
                      <option value="product">📦 Produto Físico (Lonas, Adesivos, Placas)</option>
                      <option value="service">🛠️ Serviço de Campo / Mão de Obra</option>
                    </select>
                  </div>

                  <div className="mp-form-group">
                    <label>
                      <Calculator size={13} className="text-orange" />
                      <span>Modo de Cálculo Principal</span>
                    </label>
                    <select
                      className="mp-select-styled"
                      value={itemForm.calc_type}
                      onChange={(e) => setItemForm({ ...itemForm, calc_type: e.target.value })}
                    >
                      <option value="m2">📐 Metro Quadrado (m²)</option>
                      <option value="unit">📦 Unidade / Quantidade</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Bloco 2: Categoria, Preço de Venda e Custo */}
              <div className="mp-form-section-card">
                <div className="mp-form-grid-2">
                  <div className="mp-form-group">
                    <label>
                      <Layers size={13} className="text-purple" />
                      <span>Categoria</span>
                    </label>
                    <input
                      type="text"
                      list="mp-categories-list"
                      className="mp-input-styled"
                      placeholder="Ex: Lonas & Banners, Adesivos..."
                      value={itemForm.category}
                      onChange={(e) => setItemForm({ ...itemForm, category: e.target.value })}
                    />
                    <datalist id="mp-categories-list">
                      <option value="Lonas & Banners" />
                      <option value="Adesivos & Vinis" />
                      <option value="Placas & Sinalização" />
                      <option value="Fachadas & ACM" />
                      <option value="Papelaria & Cartões" />
                      <option value="Brindes & Promocional" />
                      <option value="Serviços & Instalação" />
                    </datalist>
                  </div>

                  <div className="mp-form-group">
                    <label>
                      <DollarSign size={13} className="text-emerald" />
                      <span>Preço de Venda (R$)</span>
                      <span className="mp-required-dot">*</span>
                    </label>
                    <div className="mp-input-currency-wrapper">
                      <span className="mp-currency-prefix">R$</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        required
                        className="mp-input-styled mp-input-with-prefix text-emerald font-bold"
                        value={itemForm.price}
                        onChange={(e) => setItemForm({ ...itemForm, price: parseFloat(e.target.value) || 0 })}
                      />
                    </div>
                  </div>
                </div>

                <div className="mp-form-grid-2">
                  <div className="mp-form-group">
                    <label>
                      <Banknote size={13} className="text-slate" />
                      <span>Custo Estimado (R$)</span>
                    </label>
                    <div className="mp-input-currency-wrapper">
                      <span className="mp-currency-prefix">R$</span>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="mp-input-styled mp-input-with-prefix"
                        value={itemForm.cost}
                        onChange={(e) => setItemForm({ ...itemForm, cost: parseFloat(e.target.value) || 0 })}
                      />
                    </div>
                  </div>

                  <div className="mp-form-group">
                    <label>
                      <Ruler size={13} className="text-cyan" />
                      <span>Área Mínima ({itemForm.calc_type === 'm2' ? 'm²' : 'un'})</span>
                    </label>
                    <div className="mp-input-currency-wrapper">
                      <input
                        type="number"
                        step="0.1"
                        min="0"
                        placeholder="0.0"
                        className="mp-input-styled mp-input-with-suffix"
                        value={itemForm.min_m2}
                        onChange={(e) => setItemForm({ ...itemForm, min_m2: parseFloat(e.target.value) || 0 })}
                      />
                      <span className="mp-currency-suffix">{itemForm.calc_type === 'm2' ? 'm²' : 'un'}</span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bloco 2.5: Vínculo com Almoxarifado & Baixa Automática de Estoque */}
              <div className="mp-form-section-card mp-stock-link-card">
                <div className="mp-form-group">
                  <label>
                    <Package size={13} className="text-orange" />
                    <span>Vínculo com o Almoxarifado / Baixa Automática na Venda</span>
                  </label>
                  <select
                    className="mp-select-styled"
                    value={itemForm.auto_create_stock ? '__AUTO_CREATE__' : (itemForm.stock_item_id || '')}
                    onChange={(e) => {
                      const val = e.target.value;
                      if (val === '__AUTO_CREATE__') {
                        setItemForm((prev) => ({
                          ...prev,
                          auto_create_stock: true,
                        }));
                      } else {
                        setItemForm((prev) => ({
                          ...prev,
                          auto_create_stock: false,
                          stock_item_id: val,
                        }));
                      }
                    }}
                  >
                    <option value="">-- Sem baixa física no Almoxarifado (apenas mão de obra / serviço) --</option>
                    <option value="__AUTO_CREATE__">
                      ✨ Criar / controlar estoque próprio deste produto no Almoxarifado (ex: Canecas, Placas)
                    </option>
                    {stock.map((st) => (
                      <option key={st.id} value={st.id}>
                        📦 Consumir de: {st.name} (Saldo: {st.current_qty} {st.unit} • Mín: {st.effective_min_qty || st.min_qty} {st.unit})
                      </option>
                    ))}
                  </select>
                </div>

                {itemForm.auto_create_stock ? (
                  <div className="mp-form-grid-2" style={{ marginTop: '10px' }}>
                    <div className="mp-form-group">
                      <label>
                        <span>Saldo Inicial / Atual no Almoxarifado ({itemForm.calc_type === 'm2' ? 'm²' : 'un'})</span>
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        className="mp-input-styled font-bold"
                        value={itemForm.stock_current_qty ?? 0}
                        onChange={(e) =>
                          setItemForm({ ...itemForm, stock_current_qty: parseFloat(e.target.value) || 0 })
                        }
                      />
                    </div>

                    <div className="mp-form-group">
                      <label>
                        <AlertTriangle size={13} className="text-amber" />
                        <span>Quantidade Mínima para Gerar Alerta</span>
                      </label>
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        className="mp-input-styled font-bold"
                        value={itemForm.stock_min_qty ?? 5}
                        onChange={(e) =>
                          setItemForm({ ...itemForm, stock_min_qty: parseFloat(e.target.value) || 0 })
                        }
                      />
                    </div>
                  </div>
                ) : itemForm.stock_item_id ? (
                  <div className="mp-form-group" style={{ marginTop: '10px' }}>
                    <label>
                      <span>
                        Fator de Consumo por {itemForm.calc_type === 'm2' ? '1 m² vendido' : '1 unidade vendida'} (padrão = 1)
                      </span>
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      className="mp-input-styled"
                      value={itemForm.stock_consumption ?? 1}
                      onChange={(e) =>
                        setItemForm({ ...itemForm, stock_consumption: parseFloat(e.target.value) || 1 })
                      }
                    />
                  </div>
                ) : null}
              </div>

              {/* Bloco 3: Especificações Técnicas */}
              <div className="mp-form-section-card">
                <div className="mp-form-group">
                  <label>
                    <FileText size={13} className="text-slate" />
                    <span>Descrição / Especificações Técnicas</span>
                  </label>
                  <textarea
                    rows={3}
                    className="mp-textarea-styled"
                    placeholder="Detalhes do material, gramatura, acabamentos suportados (ex: ilhós a cada 30cm, laminação fosca, corte especial)..."
                    value={itemForm.description}
                    onChange={(e) => setItemForm({ ...itemForm, description: e.target.value })}
                  />
                </div>
              </div>

              {/* Ações do Rodapé */}
              <div className="mp-modal-actions mp-item-modal-actions">
                <button
                  type="button"
                  className="mp-btn-cancel-modern"
                  onClick={() => setIsItemModalOpen(false)}
                >
                  <X size={15} /> Cancelar
                </button>
                <button
                  type="submit"
                  className="mp-btn-action-primary-modern"
                >
                  <CheckCircle size={16} /> {editingItem ? 'Salvar Alterações' : 'Salvar Item'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL: ANEXAR ARTE & ESPECIFICAÇÕES TÉCNICAS DA PRODUÇÃO       */}
      {/* ============================================================== */}
      {isArtModalOpen && selectedSaleForArt && (
        <div className="mp-modal-overlay">
          <div className="mp-modal-card mp-art-modal-card">
            <div className="mp-modal-header">
              <div className="mp-modal-header-info">
                <div className="mp-modal-badge">
                  <ImageIcon size={14} /> ANEXO DE ARTE &amp; DETALHES TÉCNICOS
                </div>
                <h3>Ordem de Serviço #{selectedSaleForArt.code}</h3>
                <p className="mp-modal-desc">
                  Cliente: <strong>{selectedSaleForArt.client_name}</strong> • Entrega: {formatDateBR(selectedSaleForArt.delivery_date)}
                </p>
              </div>
              <button
                type="button"
                className="mp-btn-close"
                onClick={() => {
                  setIsArtModalOpen(false);
                  setSelectedSaleForArt(null);
                }}
                title="Fechar janela"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSaveArtAndNotes} className="mp-modal-form">
              {/* Opções de Upload: Arquivo ou Link */}
              <div className="mp-art-upload-zone">
                <input
                  type="file"
                  ref={artFileInputRef}
                  style={{ display: 'none' }}
                  accept="image/png,image/jpeg,image/jpg,image/webp,image/svg+xml"
                  onChange={handleFilePickArt}
                />

                {artModalData.art_url ? (
                  <div className="mp-art-preview-card">
                    <div className="mp-art-preview-img-wrap">
                      {artModalData.art_url.startsWith('http') && !artModalData.art_url.match(/\.(jpeg|jpg|gif|png|webp)($|\?)/i) ? (
                        <div className="mp-art-preview-link-box">
                          <ExternalLink size={36} className="text-cyan" />
                          <span>Link em Nuvem Configurado</span>
                          <a href={artModalData.art_url} target="_blank" rel="noreferrer" className="mp-art-preview-url">
                            {artModalData.art_url}
                          </a>
                        </div>
                      ) : (
                        <img src={artModalData.art_url} alt="Prévia da Arte" className="mp-art-preview-img" />
                      )}
                    </div>
                    <div className="mp-art-preview-actions">
                      <button
                        type="button"
                        className="mp-btn-art-choose-file"
                        onClick={() => artFileInputRef.current?.click()}
                      >
                        <UploadCloud size={14} /> Substituir Imagem
                      </button>
                      <button
                        type="button"
                        className="mp-btn-art-remove"
                        onClick={() => setArtModalData(prev => ({ ...prev, art_url: '' }))}
                      >
                        <Trash2 size={14} /> Remover Arte
                      </button>
                    </div>
                  </div>
                ) : (
                  <div
                    className="mp-art-dropzone"
                    onClick={() => artFileInputRef.current?.click()}
                  >
                    <UploadCloud size={38} className="mp-dropzone-icon" />
                    <h4>Clique para enviar imagem da Arte</h4>
                    <p>Formatos suportados: PNG, JPG, JPEG, WEBP ou SVG (até 8MB)</p>
                    <span className="mp-btn-dropzone-pick">
                      <ImagePlus size={14} /> Selecionar do Computador
                    </span>
                  </div>
                )}
              </div>

              {/* Campo para Link / Caminho do Servidor MegaPrint */}
              <div className="mp-form-group" style={{ marginTop: '0.75rem' }}>
                <label>
                  <Server size={13} className="text-orange" />
                  <span>Link do Servidor MegaPrint</span>
                </label>
                <div className="mp-server-link-input-row">
                  <input
                    type="text"
                    className="mp-input-styled"
                    placeholder="Ex: \\SERVIDOR-MEGAPRINT\Artes\2026\... ou Z:\Producao\... ou link do servidor"
                    value={artModalData.server_link || ''}
                    onChange={(e) => setArtModalData((prev) => ({ ...prev, server_link: e.target.value }))}
                  />
                  {artModalData.server_link && (
                    <button
                      type="button"
                      className="mp-btn-copy-server-link"
                      onClick={() => handleOpenOrCopyServerLink(artModalData.server_link)}
                      title="Copiar caminho ou abrir link do Servidor MegaPrint"
                    >
                      <Copy size={13} /> Copiar
                    </button>
                  )}
                </div>
              </div>

              {/* Input Alternativo para Link do Google Drive, Canva ou Servidor */}
              <div className="mp-form-group" style={{ marginTop: '0.75rem' }}>
                <label>
                  <Link2 size={13} className="text-cyan" />
                  <span>Ou cole o Link da Arte (Google Drive, Canva, Dropbox, WeTransfer ou URL Direta)</span>
                </label>
                <input
                  type="url"
                  className="mp-input-styled"
                  placeholder="https://drive.google.com/... ou https://canva.com/..."
                  value={artModalData.art_url}
                  onChange={(e) => setArtModalData(prev => ({ ...prev, art_url: e.target.value }))}
                />
              </div>

              {/* Campo para Observações Técnicas da Produção */}
              <div className="mp-form-group" style={{ marginTop: '0.75rem' }}>
                <label>
                  <FileText size={13} className="text-amber" />
                  <span>Instruções Técnicas da Produção / Detalhes de Acabamento</span>
                </label>
                <textarea
                  rows={4}
                  className="mp-textarea-styled"
                  placeholder="Ex: Refilar com margem de 1cm; aplicar ilhós a cada 20cm; usar verniz fosco; conferir cor azul conforme pantone 286C..."
                  value={artModalData.production_notes}
                  onChange={(e) => setArtModalData(prev => ({ ...prev, production_notes: e.target.value }))}
                />
              </div>

              <div className="mp-modal-actions mp-art-modal-actions">
                <button
                  type="button"
                  className="mp-btn-cancel-modern"
                  onClick={() => {
                    setIsArtModalOpen(false);
                    setSelectedSaleForArt(null);
                  }}
                  disabled={isSavingArt}
                >
                  <X size={15} /> Cancelar
                </button>
                <button
                  type="submit"
                  className="mp-btn-action-primary-modern"
                  disabled={isSavingArt}
                >
                  {isSavingArt ? (
                    <>
                      <RefreshCw size={15} className="spin" /> Salvando...
                    </>
                  ) : (
                    <>
                      <CheckCircle size={15} /> Salvar Arte &amp; Detalhes
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* LIGHTBOX: VISUALIZADOR EM TELA CHEIA DA ARTE GRÁFICA           */}
      {/* ============================================================== */}
      {artLightboxUrl && (
        <div className="mp-lightbox-overlay">
          <div className="mp-lightbox-content" onClick={(e) => e.stopPropagation()}>
            <div className="mp-lightbox-bar">
              <span className="mp-lightbox-title">
                <ImageIcon size={16} /> Arte Gráfica de Produção
              </span>
              <div className="mp-lightbox-btns">
                <a
                  href={artLightboxUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="mp-btn-lightbox-action"
                  title="Abrir imagem original em nova aba"
                >
                  <ExternalLink size={14} /> Abrir Original
                </a>
                <button
                  type="button"
                  className="mp-btn-lightbox-close"
                  onClick={() => setArtLightboxUrl(null)}
                  title="Fechar visualizador"
                >
                  <X size={18} />
                </button>
              </div>
            </div>
            <div className="mp-lightbox-img-wrap">
              <img src={artLightboxUrl} alt="Arte em Alta Resolução" className="mp-lightbox-img" />
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE EDIÇÃO DA O.S. & REGISTRO / COMPLEMENTO DE PAGAMENTOS */}
      {editingSaleModal?.sale && (
        <MegaPrintEditSaleModal
          sale={editingSaleModal.sale}
          company={activeCompany}
          catalogItems={items}
          initialTab={editingSaleModal.initialTab || 'payment'}
          onClose={() => setEditingSaleModal(null)}
          onUpdated={(updatedSale) => {
            if (updatedSale?.id) {
              setSales((prev) =>
                prev.map((item) => (String(item.id) === String(updatedSale.id) ? updatedSale : item))
              );
              setEditingSaleModal((prev) => (prev ? { ...prev, sale: updatedSale } : null));
            }
            loadData(activeCompany);
          }}
        />
      )}
    </div>
  );
}

// Subcomponente de Item na visualização em Lista (Inspirado no print 5)
function QuoteListItem({ quote, onPreview, onWhatsApp, onConvert, onEdit, onDelete }) {
  const initials = (quote.client_name || 'MP')
    .split(' ')
    .map((n) => n[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();

  const totalItems = (quote.items || []).length;

  return (
    <div className="mp-list-item-row">
      <div className="mp-lir-avatar">{initials}</div>
      <div className="mp-lir-client">
        <strong className="mp-lir-name">{quote.client_name}</strong>
        <span className="mp-lir-sub">
          Nº {quote.code} • Emissão: {formatDateBR(quote.issue_date)} • Validade: {formatDateBR(quote.expiry_date)}
        </span>
      </div>

      <div className="mp-lir-metric">
        <span className="mp-lir-lbl">TOTAL</span>
        <strong className="mp-lir-val" style={{ whiteSpace: 'nowrap' }}>{formatBRL(quote.total)}</strong>
      </div>

      <div className="mp-lir-items">
        <span className="mp-lir-lbl">ITENS</span>
        <span className="mp-lir-items-tag">{totalItems} ({totalItems}P / 0S)</span>
      </div>

      <div className="mp-lir-status">
        <span className={`mp-badge ${quote.status === 'Aprovado' ? 'mp-badge-approved' : 'mp-badge-pending'}`}>
          {quote.status}
        </span>
      </div>

      <div className="mp-lir-actions">
        <button type="button" className="mp-btn-icon" onClick={onPreview} title="Ver Proposta">
          <Eye size={15} />
        </button>
        <button type="button" className="mp-btn-icon text-green" onClick={onWhatsApp} title="WhatsApp">
          <Share2 size={15} />
        </button>
        {quote.status !== 'Aprovado' && (
          <button type="button" className="mp-btn-icon text-orange" onClick={onConvert} title="Aprovar">
            <CheckCircle size={15} />
          </button>
        )}
        <button type="button" className="mp-btn-icon" onClick={onEdit} title="Editar">
          <Edit size={15} />
        </button>
        <button type="button" className="mp-btn-icon text-danger" onClick={onDelete} title="Excluir">
          <Trash2 size={15} />
        </button>
      </div>
    </div>
  );
}
