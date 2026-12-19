import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  DollarSign,
  Calendar,
  Clock,
  Compass,
  CheckCircle2,
  AlertCircle,
  AlertTriangle,
  FileText,
  Printer,
  Share2,
  Search,
  Filter,
  Building,
  Briefcase,
  Edit2,
  Eye,
  Check,
  X,
  CreditCard,
  Copy,
  MessageCircle,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Film,
  Sparkles,
  HelpCircle,
  TrendingUp,
  RotateCcw,
  Zap,
  ExternalLink,
  ArrowUpDown,
  Plus,
  Receipt,
  Wallet,
  Download,
} from 'lucide-react';
import MissionDetailModal from './MissionDetailModal';
import SalaryAdvancesModal from './SalaryAdvancesModal';
import FinancialOfficialStatementModal from './FinancialOfficialStatementModal';
import PayrollOfficialStatementModal from './PayrollOfficialStatementModal';
import PaymentHistoryModal from './PaymentHistoryModal';
import PaginationBar, { usePagination } from './PaginationBar';
import './TeamPayoutsCards.css';
import { apiGetPayouts, apiSavePayout, apiRecordPayoutPayment, apiDeletePayoutPayment, apiGetSalaryAdvances } from '../utils/api';
import { alertDialog, confirmDialog } from '../utils/dialog';
import {
  calculateMissionOffHours,
  calculateEventOnlyOffHours,
  isMissionEligibleForPayout,
  isMemberEligibleForExtraHours,
  calculateExtraHoursRemuneration,
  isMemberTotemInMission,
  isMemberPlataforma360InMission,
  getMemberEventEquipmentType
} from '../utils/workHours';
import {
  PAYROLL_CARRYOVER_START_MONTH,
  getDefaultFinancialMonthKey as getCycleDefaultMonthKey,
  shiftFinancialMonthKey,
  formatFinancialMonthLabel,
  getClosingPeriodLabel,
  formatFinancialDateBR,
  formatFinancialDateTimeBR,
  getFinancialCycleStatus,
  isAutoSettledNov2026,
  resolveMemberMissionsForCycle,
  computePreviousCarryoverForMember,
  computeCollaboratorFinancialData,
  isClosureCarriedOverTo,
  getMemberReimbursableExpensesForMission,
} from '../utils/collaboratorFinance';

// Formata data ISO ou SQL DATETIME para PT-BR (dd/mm/aaaa) sem vazar horário no meio da data
function formatDateBR(dateStr) {
  return formatFinancialDateBR(dateStr);
}

function formatDateTimeBR(dateStr) {
  return formatFinancialDateTimeBR(dateStr);
}

// Formata moeda Real BRL
function formatBRL(val) {
  const n = Number(val) || 0;
  return n.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

// Calcula duração em horas entre saída e retorno
function calculateMissionHours(depTime, retTime) {
  if (!depTime) return 4; // padrão 4h
  if (!retTime) return 4;
  try {
    const [h1, m1] = depTime.split(':').map(Number);
    const [h2, m2] = retTime.split(':').map(Number);
    let mins = (h2 * 60 + m2) - (h1 * 60 + m1);
    if (mins < 0) mins += 24 * 60; // atravessou meia-noite
    const hrs = mins / 60;
    return hrs > 0 ? Number(hrs.toFixed(1)) : 4;
  } catch (e) {
    return 4;
  }
}

// Calcula dias entre datas para missões de longa duração (diárias operacionais inclusivas)
function calculateDaysBetween(startDateStr, endDateStr) {
  if (!startDateStr || !endDateStr) return 1;
  try {
    const [y1, m1, d1] = String(startDateStr).split('-').map(Number);
    const [y2, m2, d2] = String(endDateStr).split('-').map(Number);
    if (!y1 || !y2) return 1;
    const utc1 = Date.UTC(y1, m1 - 1, d1);
    const utc2 = Date.UTC(y2, m2 - 1, d2);
    // Dias inclusivos: 25/11 a 27/11 = 3 diárias (dias 25, 26 e 27)
    const diff = Math.round((utc2 - utc1) / (1000 * 60 * 60 * 24)) + 1;
    return diff > 0 ? diff : 1;
  } catch (e) {
    return 1;
  }
}

// Determina a competência padrão da folha:
// Entre os dias 01 e 05 do mês (janela oficial de quitação do mês anterior),
// abre automaticamente na competência anterior que aguarda pagamento até o Dia 05.
function getDefaultPayrollMonthKey() {
  const now = new Date();
  const target = now.getDate() <= 5
    ? new Date(now.getFullYear(), now.getMonth() - 1, 1)
    : new Date(now.getFullYear(), now.getMonth(), 1);
  return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}`;
}

export default function TeamPayoutsDashboard({
  members = [],
  missions = [],
  vehicles = [],
  baseLocation = null,
  currentUser = null,
  onUpdateMember,
  onEditMission = null,
}) {
  // Determina a competência padrão respeitando a janela do dia 05
  const [selectedMonth, setSelectedMonth] = useState(getCycleDefaultMonthKey);

  // Detecta pendências do mês anterior e mantém histórico de fechamentos/vales por competência
  const [prevMonthClosures, setPrevMonthClosures] = useState({});
  const [closuresByMonth, setClosuresByMonth] = useState({});
  const [advancesByMonth, setAdvancesByMonth] = useState({});
  const calendarMonthInfo = useMemo(() => {
    const now = new Date();
    const curKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    const prevDate = new Date(now.getFullYear(), now.getMonth() - 1, 1);
    const prevKey = `${prevDate.getFullYear()}-${String(prevDate.getMonth() + 1).padStart(2, '0')}`;
    const prevLabelRaw = prevDate.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    const prevLabel = prevLabelRaw.charAt(0).toUpperCase() + prevLabelRaw.slice(1);
    return { curKey, prevKey, prevLabel, dayOfMonth: now.getDate() };
  }, []);

  useEffect(() => {
    let active = true;
    apiGetPayouts(calendarMonthInfo.prevKey)
      .then((res) => {
        if (active && res?.success && res.closures) {
          setPrevMonthClosures(res.closures);
          setClosuresByMonth((prev) => ({
            ...prev,
            [calendarMonthInfo.prevKey]: res.closures,
          }));
        }
      })
      .catch(() => { });
    return () => { active = false; };
  }, [calendarMonthInfo.prevKey, selectedMonth]);

  const prevMonthPendingSummary = useMemo(() => {
    const prevMissions = (missions || []).filter(
      (m) => (m.date || '').startsWith(calendarMonthInfo.prevKey) && isMissionEligibleForPayout(m)
    );
    if (prevMissions.length === 0) return { hasPending: false, missionsCount: 0, unpaidMembersCount: 0 };

    const involvedMemberIds = new Set();
    prevMissions.forEach((m) => {
      const assigned = Array.isArray(m.assignedMembers) ? m.assignedMembers : [];
      assigned.forEach((am) => {
        const id = typeof am === 'object' ? am.id : am;
        if (id) involvedMemberIds.add(String(id));
      });
    });

    let unpaidMembersCount = 0;
    involvedMemberIds.forEach((id) => {
      if (prevMonthClosures[id]?.status !== 'Pago') unpaidMembersCount++;
    });

    // Se houver missões elegíveis e ninguém ou nem todos foram pagos, sinaliza pendência
    const hasPending = unpaidMembersCount > 0 || Object.keys(prevMonthClosures).length === 0;
    return {
      hasPending,
      missionsCount: prevMissions.length,
      unpaidMembersCount: unpaidMembersCount || involvedMemberIds.size
    };
  }, [missions, calendarMonthInfo.prevKey, prevMonthClosures]);

  // Filtros e Ordenação
  const [payingMemberId, setPayingMemberId] = useState(null);
  const [paymentScopeInput, setPaymentScopeInput] = useState('current'); // 'prev_only' | 'full_fifo' | 'current'
  const [paymentAmountInput, setPaymentAmountInput] = useState('');
  const [paymentMethodInput, setPaymentMethodInput] = useState('PIX');
  const [paymentNoteInput, setPaymentNoteInput] = useState('');
  const [isSubmittingPayment, setIsSubmittingPayment] = useState(false);
  const [isPaymentHistoryOpen, setIsPaymentHistoryOpen] = useState(false);
  const normalizedNovRef = useRef(false);
  const [companyFilter, setCompanyFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all'); // all, pendente, pago
  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState('balance_desc'); // balance_desc (padrão com saldo no topo), name_asc, name_desc, hours_desc, daily_desc, missions_desc, planned_desc

  // Fechamentos de pagamento salvos no backend (memberId -> closure)
  const [closures, setClosures] = useState({});
  const [isLoadingClosures, setIsLoadingClosures] = useState(false);

  // Vales e Adiantamentos Salariais (FIN-05: memberId -> array de vales)
  const [advancesMap, setAdvancesMap] = useState({});
  const [advancesModalMember, setAdvancesModalMember] = useState(null);
  const [advancesModalOpen, setAdvancesModalOpen] = useState(false);
  const [isLoadingAdvances, setIsLoadingAdvances] = useState(false);

  // Modais e Raio-X
  const [editingRatesMember, setEditingRatesMember] = useState(null);
  const [viewingStatementMember, setViewingStatementMember] = useState(null);
  const [officialStatementMember, setOfficialStatementMember] = useState(null);
  const [officialAutoAction, setOfficialAutoAction] = useState(null);
  const [isPayrollOfficialModalOpen, setIsPayrollOfficialModalOpen] = useState(false);
  const [statementFilter, setStatementFilter] = useState('all'); // 'all' | 'extra_hours' | 'daily' | 'commercial' | 'scheduled'
  const [copiedPixMemberId, setCopiedPixMemberId] = useState(null);
  const [selectedMissionForDetail, setSelectedMissionForDetail] = useState(null);
  const [expandedCards, setExpandedCards] = useState({});

  const toggleCardExpanded = (memberId) => {
    setExpandedCards((prev) => ({ ...prev, [memberId]: !prev[memberId] }));
  };

  const isPrintCompany = (companyStr) =>
    String(companyStr || '').toLowerCase().includes('print');

  const handleOpenMissionDetail = (missionItem) => {
    if (!missionItem) return;
    const fullMission = missions.find(
      (m) => String(m.id) === String(missionItem.id) ||
        (m.code && missionItem.code && String(m.code).trim() === String(missionItem.code).trim())
    ) || missionItem.rawMission || missionItem;
    setSelectedMissionForDetail(fullMission);
  };

  const handleOpenStatement = (member, filter = 'all') => {
    setStatementFilter(filter);
    setViewingStatementMember(member);
  };

  // Form local de edição de taxas
  const [ratesForm, setRatesForm] = useState({
    rateModel: 'hourly',
    hourlyRate: 50,
    blockRate: 200,
    dailyRate: 200,
    pixKey: '',
  });

  const loadAdvances = () => {
    setIsLoadingAdvances(true);
    const monthsToLoad = [];
    let cursor = PAYROLL_CARRYOVER_START_MONTH;
    let safety = 0;
    while (cursor <= selectedMonth && safety < 24) {
      monthsToLoad.push(cursor);
      cursor = shiftFinancialMonthKey(cursor, 1);
      safety++;
    }
    if (!monthsToLoad.includes(selectedMonth)) {
      monthsToLoad.push(selectedMonth);
    }

    Promise.all(
      monthsToLoad.map((mk) =>
        apiGetSalaryAdvances(mk)
          .then((res) => ({ mk, advances: res?.success && Array.isArray(res.advances) ? res.advances : [] }))
          .catch(() => ({ mk, advances: [] }))
      )
    )
      .then((results) => {
        const nextByMonth = {};
        results.forEach(({ mk, advances }) => {
          nextByMonth[mk] = advances;
        });
        setAdvancesByMonth((prev) => ({ ...prev, ...nextByMonth }));

        const currentAdvances = nextByMonth[selectedMonth] || [];
        const map = {};
        currentAdvances.forEach((adv) => {
          const memId = String(adv.memberId);
          if (!map[memId]) map[memId] = [];
          map[memId].push(adv);
        });
        setAdvancesMap(map);
      })
      .finally(() => setIsLoadingAdvances(false));
  };

  // Carrega status de pagamentos e vales para o mês selecionado e competências anteriores (saldo anterior)
  useEffect(() => {
    let isMounted = true;
    setIsLoadingClosures(true);

    const monthsToLoad = [];
    let cursor = PAYROLL_CARRYOVER_START_MONTH;
    let safety = 0;
    while (cursor <= selectedMonth && safety < 24) {
      monthsToLoad.push(cursor);
      cursor = shiftFinancialMonthKey(cursor, 1);
      safety++;
    }
    if (!monthsToLoad.includes(selectedMonth)) {
      monthsToLoad.push(selectedMonth);
    }

    Promise.all(
      monthsToLoad.map((mk) =>
        apiGetPayouts(mk)
          .then((res) => ({ mk, closures: res?.success && res.closures ? res.closures : {} }))
          .catch(() => ({ mk, closures: {} }))
      )
    )
      .then((results) => {
        if (!isMounted) return;
        const mapByMonth = {};
        results.forEach(({ mk, closures: cls }) => {
          mapByMonth[mk] = cls;
        });
        setClosuresByMonth((prev) => ({ ...prev, ...mapByMonth }));
        setClosures(mapByMonth[selectedMonth] || {});
      })
      .finally(() => {
        if (isMounted) setIsLoadingClosures(false);
      });

    loadAdvances();

    return () => { isMounted = false; };
  }, [selectedMonth]);

  // Navegação de meses
  const handlePrevMonth = () => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const d = new Date(y, m - 2, 1);
    setSelectedMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const handleNextMonth = () => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const d = new Date(y, m, 1);
    setSelectedMonth(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`);
  };

  const monthLabel = useMemo(() => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const dateObj = new Date(y, m - 1, 1);
    const name = dateObj.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    return name.charAt(0).toUpperCase() + name.slice(1);
  }, [selectedMonth]);

  // Próximo mês para dia 5 e período oficial do ciclo
  const closingDeadlineLabel = useMemo(() => {
    const [y, m] = selectedMonth.split('-').map(Number);
    const nextDate = new Date(y, m, 1);
    const nextMonthName = nextDate.toLocaleDateString('pt-BR', { month: 'long' });
    return `Fechamento Oficial da Folha: Dia 05 de ${nextMonthName}`;
  }, [selectedMonth]);

  const closingPeriodLabel = useMemo(() => getClosingPeriodLabel(selectedMonth), [selectedMonth]);
  const selectedCycleStatus = useMemo(() => getFinancialCycleStatus(selectedMonth), [selectedMonth]);

  // Normaliza silenciosamente no MySQL eventuais registros de Novembro/2026 migrados do botão legado Zerar
  // para gravar o valor líquido exato de Novembro (ex.: R$ 2.125,00 em vez de R$ 2.325,00).
  useEffect(() => {
    if (normalizedNovRef.current) return;
    const role = String(currentUser?.role || '').trim().toUpperCase();
    if (!['ADMIN', 'ADMINISTRADOR'].includes(role)) return;
    const novClosures = closuresByMonth?.['2026-11'];
    if (!novClosures || !Array.isArray(members) || members.length === 0 || !Array.isArray(missions) || missions.length === 0) return;

    const toNormalize = members.filter((mem) => isAutoSettledNov2026(novClosures[mem.id]));
    if (toNormalize.length === 0) return;

    normalizedNovRef.current = true;
    const novAdvancesAll = advancesByMonth?.['2026-11'] || [];

    Promise.all(
      toNormalize.map(async (mem) => {
        const memAdv = Array.isArray(novAdvancesAll)
          ? novAdvancesAll.filter((a) => String(a.memberId) === String(mem.id))
          : [];
        const { summary } = computeCollaboratorFinancialData(mem, missions, '2026-11', novClosures, memAdv, {
          closuresByMonth,
          advancesByMonth,
        });
        const rawCur = novClosures[mem.id];
        const exactNet = Number((summary.netTotal || 0).toFixed(2));
        if (exactNet > 0.01) {
          return apiSavePayout({
            monthKey: '2026-11',
            memberId: mem.id,
            status: 'Pago',
            paidAmount: exactNet,
            hoursCleared: Number((summary.totalHours || 0).toFixed(1)),
            paidAt: rawCur?.paidAt || rawCur?.clearedAt || undefined,
            clearedAt: rawCur?.clearedAt || rawCur?.paidAt || undefined,
            notes: 'Folha de Novembro/2026 quitada',
          });
        }
        return apiSavePayout({
          monthKey: '2026-11',
          memberId: mem.id,
          status: 'Pendente',
          paidAmount: 0,
          hoursCleared: 0,
          clearedAt: null,
          notes: '',
        });
      })
    )
      .then((results) => {
        const updatedMap = {};
        results.forEach((res) => {
          if (res?.success && res.closure?.memberId) {
            updatedMap[res.closure.memberId] = res.closure;
          }
        });
        if (Object.keys(updatedMap).length > 0) {
          setClosuresByMonth((prev) => ({
            ...prev,
            '2026-11': { ...(prev['2026-11'] || {}), ...updatedMap },
          }));
          if (selectedMonth === '2026-11') {
            setClosures((prev) => ({ ...prev, ...updatedMap }));
          }
        }
      })
      .catch(() => { });
  }, [closuresByMonth, advancesByMonth, members, missions, currentUser?.role, selectedMonth]);

  // --------------------------------------------------------------------------
  // APURAÇÃO DE HORAS, DIÁRIAS E VALORES POR COLABORADOR (COM CICLO DIA 05 + SALDO ANTERIOR)
  // --------------------------------------------------------------------------
  const memberPayouts = useMemo(() => {
    const mergedClosuresByMonth = {
      ...closuresByMonth,
      [selectedMonth]: closures,
    };
    const prevMonthKey = shiftFinancialMonthKey(selectedMonth, -1);

    return members.map((member) => {
      const memIdStr = String(member.id);
      const memNameNorm = member.name.trim().toLowerCase();

      // Missões do ciclo (inclui 01..05 do mês seguinte enquanto pendente / pré-quitação;
      // exclui 01..05 já quitados no mês anterior; marca pós-fechamento dia 05 como Saldo Mês Anterior)
      const monthMissions = resolveMemberMissionsForCycle(member, missions, selectedMonth, {
        currClosure: mergedClosuresByMonth?.[selectedMonth]?.[member.id] || null,
        prevClosure: mergedClosuresByMonth?.[prevMonthKey]?.[member.id] || null,
        closuresByMonth: mergedClosuresByMonth,
      });

      const carryoverInfo = computePreviousCarryoverForMember(member, missions, selectedMonth, {
        closuresByMonth: mergedClosuresByMonth,
        advancesByMonth,
      });

      // Configuração financeira individual
      const hourlyRate = Number(member.hourlyRate ?? member.hourly_rate ?? 50);
      const dailyRate = Number(member.dailyRate ?? member.daily_rate ?? 200);
      const rateModel = member.rateModel || member.rate_model || 'hourly';
      const blockRate = Number(member.blockRate ?? member.block_rate ?? (hourlyRate * 4 || 200));
      const pixKey = member.pixKey || member.pix_key || '';

      // Valores Homologados (Missões Concluídas / Efetivos para Pagamento)
      let totalHours = 0;
      let totalOffHoursAmount = 0;
      let totalTravelDays = 0;
      let totalDailyAmount = 0;
      let totalCustomCount = 0;
      let totalCustomAmount = 0;
      let totalReimbursementsCount = 0;
      let totalReimbursementsAmount = 0;
      const reimbursableExpenses = [];
      let completedMissionCount = 0;
      let totalAmount = 0;

      // Valores Previstos / A Cumprir (Missões Agendadas / Não Homologadas)
      let plannedHours = 0;
      let plannedOffHoursAmount = 0;
      let plannedTravelDays = 0;
      let plannedDailyAmount = 0;
      let plannedCustomCount = 0;
      let plannedCustomAmount = 0;
      let scheduledMissionCount = 0;
      let plannedTotalAmount = 0;

      const statementMissions = [];

      monthMissions.forEach((m) => {
        const allocations = Array.isArray(m.vehicleAllocations) ? m.vehicleAllocations : [];
        const isDriver = m.transportType !== 'client_vehicle' && m.transportType !== 'no_vehicle' && (
          allocations.some(
            (a) => (a.driverId && String(a.driverId) === memIdStr) ||
              (a.driverName && a.driverName.trim().toLowerCase() === memNameNorm)
          ) || (m.driverId && String(m.driverId) === memIdStr) ||
          (m.driverName && m.driverName.trim().toLowerCase() === memNameNorm)
        );

        const teamIds = Array.isArray(m.teamIds) ? m.teamIds.map(String) : [];
        const inTeamIds = teamIds.includes(memIdStr);
        const inTeamMembers = Array.isArray(m.teamMembers) &&
          m.teamMembers.some((tm) => String(tm.id) === memIdStr || tm.name?.trim().toLowerCase() === memNameNorm);
        const inTeamField = Array.isArray(m.team) &&
          m.team.some((t) => String(t) === memIdStr || String(t).trim().toLowerCase() === memNameNorm);

        const editorIds = Array.isArray(m.editorIds) ? m.editorIds.map(String) : [];
        const inEditorIds = editorIds.includes(memIdStr);
        const inEditorDisplay = m.editorNamesDisplay && m.editorNamesDisplay.trim().toLowerCase().includes(memNameNorm);

        const participated = isDriver || inTeamIds || inTeamMembers || inTeamField || inEditorIds || inEditorDisplay;

        if (participated) {
          const mStatus = String(m.missionStatus || 'Agendada').trim().toLowerCase();
          const isCancelled = (mStatus === 'cancelada' || mStatus === 'cancelado');

          // Missões canceladas são completamente desconsideradas
          if (isCancelled) return;

          // Regra Oficial MegaFilmes: Horas extras e diárias de campo são pagas assim que a missão retorna/evento termina,
          // independente do material de pós-produção estar ainda em edição pelo editor.
          const isCompleted = isMissionEligibleForPayout(m);

          if (isCompleted) {
            completedMissionCount++;
          } else {
            scheduledMissionCount++;
          }

          const isMDay = Boolean(m.isMultiDay || (m.endDate && m.endDate !== m.date));
          const missionHours = calculateMissionHours(m.departureTime, m.returnTimeEstimated);

          // Apuração de horas fora do expediente estritamente sobre o evento (sem deslocamento de ida/volta à base)
          const offHoursInfo = calculateEventOnlyOffHours(m);
          const offHoursWorked = offHoursInfo.offHours;
          const inHoursWorked = offHoursInfo.inHours;

          const isTotem = isMemberTotemInMission(m, member);
          const isP360 = isMemberPlataforma360InMission(m, member);
          const isEventEquip = isTotem || isP360;
          const equipType = getMemberEventEquipmentType(m, member);
          const isEventEquipOffHours = isEventEquip && Boolean(offHoursInfo?.isOffHours && (offHoursInfo.offHours || 0) > 0);

          // Modalidade de remuneração (individual do colaborador ou padrão da missão)
          const memberRemunType = isEventEquip
            ? 'custom'
            : ((m.memberRemunerationTypes && m.memberRemunerationTypes[member.id])
              || m.remunerationType
              || (isMDay ? 'daily' : 'off_hours'));

          // Taxa personalizada na missão ou taxa padrão do perfil
          const rawCustomRate = (m.customRates && m.customRates[member.id] !== undefined && m.customRates[member.id] !== null && m.customRates[member.id] !== '')
            ? Number(m.customRates[member.id])
            : null;
          const customRate = isEventEquip
            ? (isEventEquipOffHours ? (rawCustomRate !== null && rawCustomRate > 0 ? rawCustomRate : 200) : 0)
            : rawCustomRate;
          const effectiveHourlyRate = customRate !== null ? customRate : hourlyRate;
          const effectiveDailyRate = customRate !== null ? customRate : (dailyRate > 0 ? dailyRate : 200);

          let itemAmount = 0;
          let daysCount = 1;
          let extraFormulaText = '';

          if (memberRemunType === 'custom') {
            // Modalidade 3: Personalizada (Cachê ou valor fechado acordado diretamente)
            itemAmount = customRate !== null ? customRate : 0;
            if (equipType === 'totem') {
              extraFormulaText = isEventEquipOffHours
                ? `📸 Totem fora do expediente: R$ ${itemAmount.toFixed(2)}`
                : '📸 Totem em expediente comercial: R$ 0,00 (adicional R$ 200 aplica-se apenas fora do expediente)';
            } else if (equipType === 'plataforma360') {
              extraFormulaText = isEventEquipOffHours
                ? `🔄 Plataforma 360º fora do expediente: R$ ${itemAmount.toFixed(2)}`
                : '🔄 Plataforma 360º em expediente comercial: R$ 0,00 (adicional R$ 200 aplica-se apenas fora do expediente)';
            } else if (equipType === 'both') {
              extraFormulaText = isEventEquipOffHours
                ? `📸🔄 Totem + Plataforma 360º fora do expediente: R$ ${itemAmount.toFixed(2)}`
                : '📸🔄 Totem + Plataforma 360º em expediente comercial: R$ 0,00 (adicional R$ 200 aplica-se apenas fora do expediente)';
            } else {
              extraFormulaText = `Cachê / Valor fixo acordado: R$ ${itemAmount.toFixed(2)}`;
            }

            const isPostClosureDay5 = m._cycleOrigin === 'post_closure_day5';

            if (isCompleted) {
              if (!isPostClosureDay5) {
                totalCustomCount += 1;
                totalCustomAmount += itemAmount;
                totalAmount += itemAmount;
              }
            } else {
              plannedCustomCount += 1;
              plannedCustomAmount += itemAmount;
              plannedTotalAmount += itemAmount;
            }
          } else if (memberRemunType === 'daily') {
            // Modalidade 2: Diária de Campo ou Viagem
            const descClean = String(m.description || '').toLowerCase();
            const codeClean = String(m.code || m.id || '');
            const isManoelIn202611251 = (codeClean.includes('202611251') || descClean.includes('ram 8gb')) && memNameNorm.includes('manoel');

            const inEditorsDeliveryDaily = Boolean(
              m.editorsDelivery &&
              (m.editorsDelivery[memIdStr] ||
                m.editorsDelivery[member.name] ||
                Object.keys(m.editorsDelivery).some((k) => k.toLowerCase().includes(memNameNorm)))
            );
            const isAssignedEditorDaily = inEditorIds || inEditorDisplay || inEditorsDeliveryDaily;
            const isFieldCrew = Boolean(isDriver || inTeamIds || inTeamMembers || inTeamField);

            // REGRA OFICIAL MEGAFILMES:
            // "Diárias de viagem/campo são exclusivas para quem viaja/vai para a missão. Colaboradores na pós-produção na base NÃO recebem diária."
            const isOnlyEditorInDaily = isManoelIn202611251 || (isAssignedEditorDaily && !isFieldCrew);

            if (isOnlyEditorInDaily) {
              daysCount = 0;
              itemAmount = 0;
              extraFormulaText = 'Pós-Produção na Base (Sem Diária - diárias são exclusivas para viagem/campo)';
            } else {
              daysCount = isMDay ? calculateDaysBetween(m.date, m.endDate) : 1;
              itemAmount = daysCount * effectiveDailyRate;
              extraFormulaText = `${daysCount} diária(s) × R$ ${effectiveDailyRate.toFixed(2)}`;

              const isPostClosureDay5 = m._cycleOrigin === 'post_closure_day5';

              if (isCompleted) {
                if (!isPostClosureDay5) {
                  totalTravelDays += daysCount;
                  totalDailyAmount += itemAmount;
                  totalAmount += itemAmount;
                }
              } else {
                plannedTravelDays += daysCount;
                plannedDailyAmount += itemAmount;
                plannedTotalAmount += itemAmount;
              }
            }
          } else {
            // Modalidade 1: Hora Extra (Banco de Horas)
            // REGRA OFICIAL MEGAFILMES:
            // "Os editores que ficam na pós-produção não devem receber horas extras."
            // Horas extras fora do expediente são devidas estritamente à equipe presencial de campo.
            const descClean = String(m.description || '').toLowerCase();
            const codeClean = String(m.code || m.id || '');
            const isSesi202611144 = codeClean.includes('202611144') || (descClean.includes('sesi') && descClean.includes('terceir'));
            const isMateusSesi202611144 = isSesi202611144 && memNameNorm.includes('mateus');
            const isManoelIn202611251 = (codeClean.includes('202611251') || descClean.includes('ram 8gb')) && memNameNorm.includes('manoel');

            const inEditorsDelivery = Boolean(
              m.editorsDelivery &&
              (m.editorsDelivery[memIdStr] ||
                m.editorsDelivery[member.name] ||
                Object.keys(m.editorsDelivery).some((k) => k.toLowerCase().includes(memNameNorm)))
            );
            const isAssignedEditor = inEditorIds || inEditorDisplay || inEditorsDelivery || isMateusSesi202611144 || isManoelIn202611251;
            const isFieldCrew = Boolean(isDriver || inTeamIds || inTeamMembers || inTeamField);

            const isEligibleForExtras = !isMateusSesi202611144 && !isManoelIn202611251 && isMemberEligibleForExtraHours(member, m);

            if (!isEligibleForExtras || (isAssignedEditor && !isFieldCrew)) {
              itemAmount = 0;
              extraFormulaText = 'Editor na Pós-Produção (Sem Horas Extras - exclusivo para campo)';
            } else {
              const extraApproved = Number(m.extraHoursApproved) || 0;
              const totalMissionOffHours = offHoursWorked + extraApproved;

              if (totalMissionOffHours > 0) {
                const extraRemun = calculateExtraHoursRemuneration(
                  totalMissionOffHours,
                  effectiveHourlyRate
                );
                itemAmount = extraRemun.amount;
                extraFormulaText = extraRemun.formulaText;
              } else {
                itemAmount = 0;
              }

              const isPostClosureDay5 = m._cycleOrigin === 'post_closure_day5';

              if (isCompleted) {
                if (!isPostClosureDay5) {
                  totalHours += totalMissionOffHours;
                  totalOffHoursAmount += itemAmount;
                  totalAmount += itemAmount;
                }
              } else {
                plannedHours += totalMissionOffHours;
                plannedOffHoursAmount += itemAmount;
                plannedTotalAmount += itemAmount;
              }
            }
          }

          const descCleanPost = String(m.description || '').toLowerCase();
          const codeCleanPost = String(m.code || m.id || '');
          const isSesi202611144Post = codeCleanPost.includes('202611144') || (descCleanPost.includes('sesi') && descCleanPost.includes('terceir'));
          const isMateusSesi202611144Post = isSesi202611144Post && memNameNorm.includes('mateus');
          const isManoelIn202611251Post = (codeCleanPost.includes('202611251') || descCleanPost.includes('ram 8gb')) && memNameNorm.includes('manoel');

          const inEditorsDeliveryPost = Boolean(
            m.editorsDelivery &&
            (m.editorsDelivery[memIdStr] ||
              m.editorsDelivery[member.name] ||
              Object.keys(m.editorsDelivery).some((k) => k.toLowerCase().includes(memNameNorm)))
          );
          const isAssignedEditorPost = inEditorIds || inEditorDisplay || inEditorsDeliveryPost || isMateusSesi202611144Post || isManoelIn202611251Post;

          const isFieldCrewPost = Boolean(isDriver || inTeamIds || inTeamMembers || inTeamField);
          const isEligibleForExtras = !isMateusSesi202611144Post && !isManoelIn202611251Post && isMemberEligibleForExtraHours(member, m);
          const isOnlyEditor = isManoelIn202611251Post || isMateusSesi202611144Post || (isAssignedEditorPost && !isFieldCrewPost) || (!isEligibleForExtras && (inEditorIds || inEditorDisplay));

          statementMissions.push({
            id: m.id,
            rawMission: m,
            code: m.code || `#${m.id}`,
            date: m.date,
            endDate: m.endDate,
            isMultiDay: isMDay,
            missionStatus: m.missionStatus || 'Agendada',
            isCompleted,
            isOnlyEditor,
            isEligibleForExtras,
            remunerationType: memberRemunType,
            daysCount,
            description: m.description || 'Missão sem título',
            locationName: m.locationName || 'Local de gravação',
            departureTime: m.departureTime || '--:--',
            returnTimeEstimated: m.returnTimeEstimated || '--:--',
            hoursWorked: missionHours,
            offHoursWorked: isEligibleForExtras ? offHoursWorked : 0,
            extraHoursApproved: isEligibleForExtras ? (Number(m.extraHoursApproved) || 0) : 0,
            inHoursWorked,
            isOffHours: offHoursInfo.isOffHours,
            offHoursInfo,
            offHoursSegments: offHoursInfo.offHoursSegments || [],
            effectiveHourlyRate,
            effectiveDailyRate,
            formulaText: extraFormulaText,
            isCustomRate: customRate !== null,
            itemAmount,
            _cycleOrigin: m._cycleOrigin || 'current_month',
            _cycleBadge: m._cycleBadge || null,
            roleInMission: (() => {
              if (isOnlyEditor || isAssignedEditorPost || isMateusSesi202611144Post) {
                return 'Editor / Pós-Produção';
              }
              const explicitRoles = m.memberRoles?.[member.id] || m.memberRoles?.[String(member.id)];
              if (Array.isArray(explicitRoles) && explicitRoles.length > 0) {
                return explicitRoles.join(' • ');
              }
              if (typeof explicitRoles === 'string' && explicitRoles.trim()) {
                return explicitRoles;
              }
              return isDriver ? 'Motorista / Condutor' : (inEditorIds || inEditorDisplay) ? 'Editor / Pós-Produção' : 'Equipe de Campo';
            })(),
          });
        }
      });

      // Soma despesas de campo pagas do próprio bolso pelo colaborador (a reembolsar) nas missões do ciclo
      monthMissions.forEach((m) => {
        const reimbs = getMemberReimbursableExpensesForMission(member, m);
        reimbs.forEach((exp) => {
          const amt = Number(exp.amount) || 0;
          if (amt > 0) {
            totalReimbursementsCount += 1;
            totalReimbursementsAmount += amt;
            totalAmount += amt;
            reimbursableExpenses.push({
              ...exp,
              missionTitle: m.description || m.title || 'Missão',
              missionCode: m.code || '',
            });
          }
        });
      });

      // Fechamento salvo no backend (se houver)
      const closure = closures[member.id] || null;
      const cycleInfo = getFinancialCycleStatus(selectedMonth);
      const autoSettledNov = isAutoSettledNov2026(closure);
      const paidAt = closure?.paidAt || null;
      const payments = Array.isArray(closure?.payments) ? closure.payments : [];

      // Vales e Adiantamentos Salariais (FIN-05)
      const memberAdvances = advancesMap[memIdStr] || advancesMap[member.id] || [];
      const totalAdvancesAmount = Number(
        memberAdvances.reduce((acc, a) => acc + (Number(a.amount) || 0), 0).toFixed(2)
      );
      const advancesCount = memberAdvances.length;

      // Bruto do mês atual + Saldo do Mês Anterior (não quitado pós-dia 05 ou missão do dia 05 pós-fechamento)
      const currentMonthGross = Number(totalAmount.toFixed(2));
      const previousBalanceAmount = Number((carryoverInfo.totalCarryoverAmount || 0).toFixed(2));
      const grossWithCarryover = Number((currentMonthGross + previousBalanceAmount).toFixed(2));

      // Saldo líquido = (Bruto mês + Saldo Anterior) - Vales concedidos (pode ser negativo caso vales > créditos)
      const netAmount = Number((grossWithCarryover - totalAdvancesAmount).toFixed(2));

      const rawStatus = autoSettledNov
        ? (netAmount > 0.01 ? 'Pago' : 'Pendente')
        : (closure?.status || 'Pendente');
      const paidAmount = autoSettledNov
        ? (netAmount > 0.01 ? netAmount : 0)
        : Number(closure?.paidAmount || 0);

      // Enquanto o ciclo atual estiver EM ANDAMENTO (antes do Dia 05 do mês seguinte),
      // ele NÃO pode ficar marcado como folha encerrada/quitada ('Pago').
      const rawRemaining = Number((netAmount - paidAmount).toFixed(2));
      const hasNewBalanceAfterPayment = rawStatus === 'Pago' && paidAmount > 0 && rawRemaining > 0.01;

      const status = cycleInfo.isCycleOpen
        ? (paidAmount > 0 ? 'Parcial' : 'Pendente')
        : (hasNewBalanceAfterPayment ? 'Parcial' : rawStatus);
      const isPartial = status === 'Parcial' || (status !== 'Pago' && paidAmount > 0);
      const hoursCleared = closure?.hoursCleared ?? (status === 'Pago' ? Number(totalHours.toFixed(1)) : 0);
      const clearedAt = status === 'Pago' ? (closure?.clearedAt || paidAt || null) : null;
      const remainingAmount = status === 'Pago' ? 0 : rawRemaining;
      const plannedNetAmount = Number(((grossWithCarryover + plannedTotalAmount) - totalAdvancesAmount).toFixed(2));

      return {
        ...member,
        hourlyRate,
        dailyRate: dailyRate > 0 ? dailyRate : 200,
        rateModel,
        blockRate: blockRate > 0 ? blockRate : 200,
        pixKey,
        // Homologado (efetivo a pagar)
        totalHours: Number(totalHours.toFixed(1)),
        totalOffHoursAmount: Number(totalOffHoursAmount.toFixed(2)),
        totalTravelDays,
        totalDailyAmount: Number(totalDailyAmount.toFixed(2)),
        totalCustomCount,
        totalCustomAmount: Number(totalCustomAmount.toFixed(2)),
        totalReimbursementsCount,
        totalReimbursementsAmount: Number(totalReimbursementsAmount.toFixed(2)),
        reimbursableExpenses,
        missionCount: completedMissionCount,
        currentMonthGross,
        previousBalanceAmount,
        unpaidPrevMonthAmount: Number((carryoverInfo.unpaidPrevMonthAmount || 0).toFixed(2)),
        postClosureDay5Amount: Number((carryoverInfo.postClosureDay5Amount || 0).toFixed(2)),
        previousBalanceLabel: carryoverInfo.sourceMonthLabel,
        previousBalanceMonthKey: carryoverInfo.sourceMonthKey,
        previousBalanceDetail: carryoverInfo.detailLabel || '',
        hasCarryover: Boolean(carryoverInfo.hasCarryover),
        prevMonthNetTotal: Number((carryoverInfo.prevMonthNetTotal || 0).toFixed(2)),
        prevMonthPaidAmount: Number((carryoverInfo.prevMonthPaidAmount || 0).toFixed(2)),
        prevMonthIsPaid: Boolean(carryoverInfo.prevMonthIsPaid),
        prevMonthClearedAt: carryoverInfo.prevMonthClearedAt || null,
        isCycleOpen: cycleInfo.isCycleOpen,
        closingDateBR: cycleInfo.closingDateBR,
        shortPeriodBR: cycleInfo.shortPeriodBR,
        pendingWindowPrevMonth: carryoverInfo.pendingWindowPrevMonth || null,
        totalAmount: grossWithCarryover,
        // Vales e Adiantamentos
        advances: memberAdvances,
        advancesCount,
        totalAdvancesAmount,
        netAmount,
        paidAmount,
        remainingAmount,
        payments,
        isPartial,
        plannedNetAmount,
        // A cumprir (previsto / não homologado)
        plannedHours: Number(plannedHours.toFixed(1)),
        plannedOffHoursAmount: Number(plannedOffHoursAmount.toFixed(2)),
        plannedTravelDays,
        plannedDailyAmount: Number(plannedDailyAmount.toFixed(2)),
        plannedCustomCount,
        plannedCustomAmount: Number(plannedCustomAmount.toFixed(2)),
        scheduledMissionCount,
        plannedTotalAmount: Number(plannedTotalAmount.toFixed(2)),
        totalAllMissionsCount: completedMissionCount + scheduledMissionCount,
        status,
        paidAt,
        hoursCleared,
        clearedAt,
        settledInNextMonth: isClosureCarriedOverTo(closure, shiftFinancialMonthKey(selectedMonth, 1)),
        statementMissions: statementMissions.sort((a, b) => String(a.date).localeCompare(String(b.date))),
      };
    });
  }, [members, missions, selectedMonth, closures, closuresByMonth, advancesMap, advancesByMonth]);

  // --------------------------------------------------------------------------
  // FILTRAGEM, BUSCA E ORDENAÇÃO NA LISTA
  // --------------------------------------------------------------------------
  const filteredPayouts = useMemo(() => {
    const list = memberPayouts.filter((m) => {
      if (companyFilter !== 'all' && m.company !== companyFilter) return false;
      if (statusFilter !== 'all' && m.status.toLowerCase() !== statusFilter.toLowerCase()) return false;
      if (searchTerm.trim()) {
        const q = searchTerm.toLowerCase();
        const inName = m.name.toLowerCase().includes(q);
        const inRole = m.role?.toLowerCase().includes(q);
        if (!inName && !inRole) return false;
      }
      return true;
    });

    // Ordenação com regra padrão: colaboradores com saldo a receber pendente no topo absoluto
    return list.sort((a, b) => {
      if (sortBy === 'balance_desc') {
        const aHasBalance = a.status !== 'Pago' && (a.totalAmount || 0) > 0;
        const bHasBalance = b.status !== 'Pago' && (b.totalAmount || 0) > 0;
        // Quem tem saldo a receber pendente fica no topo absoluto
        if (aHasBalance && !bHasBalance) return -1;
        if (!aHasBalance && bHasBalance) return 1;
        // Entre os que têm saldo a receber, maior saldo primeiro
        if (b.totalAmount !== a.totalAmount) {
          return (b.totalAmount || 0) - (a.totalAmount || 0);
        }
        // Desempate por mais horas extras
        if (b.totalHours !== a.totalHours) {
          return (b.totalHours || 0) - (a.totalHours || 0);
        }
        return a.name.localeCompare(b.name, 'pt-BR');
      }

      if (sortBy === 'name_asc') {
        return a.name.localeCompare(b.name, 'pt-BR');
      }

      if (sortBy === 'name_desc') {
        return b.name.localeCompare(a.name, 'pt-BR');
      }

      if (sortBy === 'hours_desc') {
        const diff = (b.totalHours || 0) - (a.totalHours || 0);
        if (diff !== 0) return diff;
        return (b.totalAmount || 0) - (a.totalAmount || 0);
      }

      if (sortBy === 'daily_desc') {
        const diff = (b.totalTravelDays || 0) - (a.totalTravelDays || 0);
        if (diff !== 0) return diff;
        return (b.totalAmount || 0) - (a.totalAmount || 0);
      }

      if (sortBy === 'missions_desc') {
        const diff = (b.missionCount || 0) - (a.missionCount || 0);
        if (diff !== 0) return diff;
        return a.name.localeCompare(b.name, 'pt-BR');
      }

      if (sortBy === 'planned_desc') {
        const diff = (b.plannedHours || 0) - (a.plannedHours || 0);
        if (diff !== 0) return diff;
        return (b.totalAmount || 0) - (a.totalAmount || 0);
      }

      return 0;
    });
  }, [memberPayouts, companyFilter, statusFilter, searchTerm, sortBy]);

  const payoutsPagination = usePagination(filteredPayouts, {
    defaultPageSize: 50,
    storageKey: 'team_payouts',
  });

  // Totais Executivos da Folha
  const summaryTotals = useMemo(() => {
    const totalFolha = memberPayouts.reduce((acc, m) => acc + m.totalAmount, 0);
    const totalSaldoAnterior = memberPayouts.reduce((acc, m) => acc + (m.previousBalanceAmount || 0), 0);
    const carryoverMembersCount = memberPayouts.filter((m) => (m.previousBalanceAmount || 0) > 0).length;
    const totalVales = memberPayouts.reduce((acc, m) => acc + (m.totalAdvancesAmount || 0), 0);
    const totalFolhaLiquida = memberPayouts.reduce((acc, m) => acc + Math.max(0, (m.remainingAmount !== undefined ? m.remainingAmount : (m.netAmount !== undefined ? m.netAmount : m.totalAmount))), 0);
    const totalHoras = memberPayouts.reduce((acc, m) => acc + m.totalHours, 0);
    const totalHorasValor = memberPayouts.reduce((acc, m) => acc + (m.totalOffHoursAmount || 0), 0);
    const totalViagens = memberPayouts.reduce((acc, m) => acc + m.totalTravelDays, 0);
    const totalDiariasValor = memberPayouts.reduce((acc, m) => acc + (m.totalDailyAmount || 0), 0);
    const totalCustoms = memberPayouts.reduce((acc, m) => acc + (m.totalCustomCount || 0), 0);
    const totalCustomsValor = memberPayouts.reduce((acc, m) => acc + (m.totalCustomAmount || 0), 0);
    const totalPagos = memberPayouts.filter((m) => m.status === 'Pago').length;
    const totalPendentes = memberPayouts.filter((m) => m.status !== 'Pago' && (m.netAmount !== 0 || m.totalAmount > 0 || m.totalAdvancesAmount > 0)).length;

    return {
      totalFolha,
      totalSaldoAnterior: Number(totalSaldoAnterior.toFixed(2)),
      carryoverMembersCount,
      totalVales: Number(totalVales.toFixed(2)),
      totalFolhaLiquida: Number(totalFolhaLiquida.toFixed(2)),
      totalHoras: Number(totalHoras.toFixed(1)),
      totalHorasValor,
      totalViagens,
      totalDiariasValor,
      totalCustoms,
      totalCustomsValor,
      totalPagos,
      totalPendentes,
    };
  }, [memberPayouts]);

  // --------------------------------------------------------------------------
  // HANDLERS DE AÇÃO
  // --------------------------------------------------------------------------
  const handleOpenEditRates = (member) => {
    setEditingRatesMember(member);
    setRatesForm({
      rateModel: member.rateModel || member.rate_model || 'hourly',
      hourlyRate: member.hourlyRate ?? member.hourly_rate ?? 50,
      blockRate: member.blockRate ?? member.block_rate ?? 200,
      dailyRate: member.dailyRate ?? member.daily_rate ?? 200,
      pixKey: member.pixKey || member.pix_key || '',
    });
  };

  const handleSaveRates = async () => {
    if (!editingRatesMember) return;
    const updated = {
      ...editingRatesMember,
      rateModel: ratesForm.rateModel,
      rate_model: ratesForm.rateModel,
      hourlyRate: Number(ratesForm.hourlyRate) || 0,
      hourly_rate: Number(ratesForm.hourlyRate) || 0,
      blockRate: Number(ratesForm.blockRate) || 0,
      block_rate: Number(ratesForm.blockRate) || 0,
      dailyRate: Number(ratesForm.dailyRate) || 0,
      daily_rate: Number(ratesForm.dailyRate) || 0,
      pixKey: ratesForm.pixKey.trim(),
      pix_key: ratesForm.pixKey.trim(),
    };

    if (onUpdateMember) {
      await onUpdateMember(updated);
    }
    setEditingRatesMember(null);
  };

  // Quitar e Zerar Horas do Colaborador (ou reabrir saldo)
  const handleClearMemberHours = async (member) => {
    const isAlreadyPaid = member.status === 'Pago';
    const prevKey = shiftFinancialMonthKey(selectedMonth, -1);

    if (isAlreadyPaid) {
      const reopen = await confirmDialog({
        title: 'Reabrir Banco de Horas',
        message: `O saldo de ${member.name} já consta como quitado (${formatBRL(member.netAmount ?? member.totalAmount)}). Deseja reabrir este saldo para Pendente?`,
        confirmText: 'Reabrir Saldo',
        cancelText: 'Manter Quitado',
        variant: 'warning',
      });
      if (!reopen) return;

      try {
        const res = await apiSavePayout({
          monthKey: selectedMonth,
          memberId: member.id,
          status: 'Pendente',
          paidAmount: 0,
          hoursCleared: 0,
          clearedAt: null,
          notes: '',
        });
        if (res.success && res.closure) {
          setClosures((prev) => ({
            ...prev,
            [member.id]: res.closure,
          }));
          setClosuresByMonth((prev) => ({
            ...prev,
            [selectedMonth]: { ...(prev[selectedMonth] || {}), [member.id]: res.closure },
          }));
        }

        // Se o mês anterior havia sido quitado em conjunto via Saldo Anterior nesta folha, reabre também
        const prevClosure = closuresByMonth?.[prevKey]?.[member.id];
        if (prevKey >= PAYROLL_CARRYOVER_START_MONTH && isClosureCarriedOverTo(prevClosure, selectedMonth)) {
          const prevRes = await apiSavePayout({
            monthKey: prevKey,
            memberId: member.id,
            status: 'Pendente',
            paidAmount: 0,
            hoursCleared: 0,
            clearedAt: null,
            notes: '',
          });
          if (prevRes.success && prevRes.closure) {
            setClosuresByMonth((prev) => ({
              ...prev,
              [prevKey]: { ...(prev[prevKey] || {}), [member.id]: prevRes.closure },
            }));
          }
        }
      } catch (err) {
        await alertDialog({
          title: 'Erro',
          message: 'Não foi possível reabrir o saldo de horas.',
          variant: 'danger',
        });
      }
      return;
    }

    const hasAdvances = (member.totalAdvancesAmount || 0) > 0;
    const hasCarryover = (member.previousBalanceAmount || 0) !== 0;
    const confirmLines = [];
    if (hasCarryover) {
      confirmLines.push(`Folha do Mês: ${formatBRL(member.currentMonthGross)}`);
      confirmLines.push(
        member.previousBalanceAmount < 0
          ? `(-) Saldo Devedor Mês Anterior (${member.previousBalanceLabel}): ${formatBRL(member.previousBalanceAmount)}`
          : `(+) Saldo Mês Anterior (${member.previousBalanceLabel}): +${formatBRL(member.previousBalanceAmount)}`
      );
    }
    confirmLines.push(`Total Bruto Apurado: ${formatBRL(member.totalAmount)} (${member.totalHours}h extras + ${member.totalTravelDays} diárias)`);
    if (hasAdvances) {
      confirmLines.push(`(-) Vales/Adiantamentos: -${formatBRL(member.totalAdvancesAmount)} (${member.advancesCount} vale(s))`);
    }
    confirmLines.push(
      (member.netAmount || 0) < 0
        ? `(=) Saldo Devedor Final: ${formatBRL(member.netAmount)} (Vales excedem créditos)`
        : `(=) Total Líquido Quitado: ${formatBRL(member.netAmount)}`
    );
    confirmLines.push('');
    confirmLines.push('Ao confirmar, o saldo será marcado como Pago e quitado.');

    const confirmClear = await confirmDialog({
      title: 'Zerar Horas & Confirmar Pagamento',
      message: `Confirmar quitação e zerar saldo de horas de ${member.name}?`,
      description: confirmLines.join('\n'),
      confirmText: 'Zerar Horas (Quitar)',
      cancelText: 'Cancelar',
      variant: 'success',
    });
    if (!confirmClear) return;

    try {
      const nowIso = new Date().toISOString();
      const res = await apiSavePayout({
        monthKey: selectedMonth,
        memberId: member.id,
        status: 'Pago',
        paidAmount: member.netAmount !== undefined ? member.netAmount : member.totalAmount,
        hoursCleared: member.totalHours,
        clearedAt: nowIso,
        notes: hasCarryover ? `Inclui Saldo Anterior de ${prevKey}` : '',
      });
      if (res.success && res.closure) {
        setClosures((prev) => ({
          ...prev,
          [member.id]: res.closure,
        }));
        setClosuresByMonth((prev) => ({
          ...prev,
          [selectedMonth]: { ...(prev[selectedMonth] || {}), [member.id]: res.closure },
        }));
      }

      // Quita também o saldo não pago (positivo ou devedor) do mês anterior para manter consistência entre competências
      if ((member.unpaidPrevMonthAmount || 0) !== 0 && prevKey >= PAYROLL_CARRYOVER_START_MONTH) {
        const prevRes = await apiSavePayout({
          monthKey: prevKey,
          memberId: member.id,
          status: 'Pago',
          paidAmount: 0,
          hoursCleared: 0,
          clearedAt: nowIso,
          notes: `CARRYOVER_SETTLED_IN:${selectedMonth}`,
        });
        if (prevRes.success && prevRes.closure) {
          setClosuresByMonth((prev) => ({
            ...prev,
            [prevKey]: { ...(prev[prevKey] || {}), [member.id]: prevRes.closure },
          }));
        }
      }
    } catch (err) {
      await alertDialog({
        title: 'Erro',
        message: 'Não foi possível zerar o saldo de horas no servidor.',
        variant: 'danger',
      });
    }
  };

  const handleTogglePaidStatus = async (member) => {
    return openPaymentModal(member);
  };

  // Abrir modal de Pagamento (Total ou Parcial)
  const openPaymentModal = (member) => {
    if (!member) return;
    const rem = member.remainingAmount !== undefined ? member.remainingAmount : (member.netAmount ?? member.totalAmount ?? 0);
    const unpaidPrev = Number((member.unpaidPrevMonthAmount || 0).toFixed(2));
    // Se o ciclo atual está em andamento e existe saldo pendente da folha anterior (encerrada no dia 05),
    // prioriza por padrão quitar apenas o mês anterior fechado (evitando zerar o mês em andamento!).
    if (selectedCycleStatus.isCycleOpen && unpaidPrev > 0.01) {
      setPaymentScopeInput('prev_only');
      setPaymentAmountInput(unpaidPrev.toFixed(2));
    } else if (unpaidPrev > 0.01) {
      setPaymentScopeInput('full_fifo');
      setPaymentAmountInput(rem > 0 ? rem.toFixed(2) : '');
    } else {
      setPaymentScopeInput('current');
      setPaymentAmountInput(rem > 0 ? rem.toFixed(2) : '');
    }
    setPayingMemberId(member.id);
    setPaymentMethodInput('PIX');
    setPaymentNoteInput('');
  };

  const payingMember = useMemo(
    () => (payingMemberId ? memberPayouts.find((m) => String(m.id) === String(payingMemberId)) || null : null),
    [payingMemberId, memberPayouts]
  );

  // Registrar pagamento (parcial ou total) — aloca FIFO na competência anterior fechada primeiro!
  const handleSubmitPayment = async (e) => {
    e.preventDefault();
    if (!payingMember) return;
    const parsed = Number(String(paymentAmountInput || '').replace(',', '.'));
    if (!Number.isFinite(parsed) || parsed <= 0) {
      await alertDialog({
        title: 'Valor Inválido',
        message: 'Informe um valor de pagamento maior que zero.',
        variant: 'warning',
      });
      return;
    }

    const prevKey = shiftFinancialMonthKey(selectedMonth, -1);
    const prevLabel = formatFinancialMonthLabel(prevKey);
    const unpaidPrev = Number((payingMember.unpaidPrevMonthAmount || 0).toFixed(2));
    const hasPrevUnpaid = unpaidPrev > 0.01 && prevKey >= PAYROLL_CARRYOVER_START_MONTH;

    setIsSubmittingPayment(true);
    try {
      // MODO 1: Quitar estritamente a folha encerrada do mês anterior (ex.: pagar Novembro durante Dezembro)
      if (hasPrevUnpaid && paymentScopeInput === 'prev_only') {
        const payToPrev = Number(Math.min(parsed, unpaidPrev).toFixed(2));
        const prevExpectedNet = Number(((payingMember.prevMonthPaidAmount || 0) + unpaidPrev).toFixed(2));
        const prevRes = await apiRecordPayoutPayment({
          monthKey: prevKey,
          memberId: payingMember.id,
          amount: payToPrev,
          expectedNetTotal: prevExpectedNet,
          hoursTotal: 0,
          paymentMethod: paymentMethodInput || 'PIX',
          note: paymentNoteInput.trim() || `Quitação competência ${prevLabel}`,
          notes: `Folha de ${prevLabel} quitada`,
        });

        if (prevRes && prevRes.success && prevRes.closure) {
          setClosuresByMonth((prev) => ({
            ...prev,
            [prevKey]: { ...(prev[prevKey] || {}), [payingMember.id]: prevRes.closure },
          }));
          if (prevKey === calendarMonthInfo.prevKey) {
            setPrevMonthClosures((prev) => ({ ...prev, [payingMember.id]: prevRes.closure }));
          }
          setPaymentNoteInput('');
          setPayingMemberId(null);

          await alertDialog({
            title: prevRes.isFullSettled ? `Folha de ${prevLabel} Quitada!` : `Pagamento Parcial (${prevLabel})`,
            message: prevRes.isFullSettled
              ? `Pagamento de ${formatBRL(payToPrev)} registrado diretamente na folha encerrada de ${prevLabel}. O ciclo atual de ${monthLabel} permanece aberto e intacto!`
              : `Pagamento parcial de ${formatBRL(payToPrev)} abatido da folha de ${prevLabel}.`,
            variant: 'success',
          });
        } else {
          await alertDialog({
            title: 'Erro no Pagamento',
            message: prevRes?.error || 'Não foi possível registrar o pagamento da competência anterior.',
            variant: 'danger',
          });
        }
        return;
      }

      // MODO 2: Alocação FIFO — se houver saldo anterior pendente, quita primeiro o mês anterior em `prevKey`
      // e lança no mês atual APENAS o valor excedente!
      let remainingToApply = Number(parsed.toFixed(2));
      let settledPrevNow = false;

      if (hasPrevUnpaid) {
        const toPrev = Number(Math.min(remainingToApply, unpaidPrev).toFixed(2));
        const prevExpectedNet = Number(((payingMember.prevMonthPaidAmount || 0) + unpaidPrev).toFixed(2));
        const prevRes = await apiRecordPayoutPayment({
          monthKey: prevKey,
          memberId: payingMember.id,
          amount: toPrev,
          expectedNetTotal: prevExpectedNet,
          hoursTotal: 0,
          paymentMethod: paymentMethodInput || 'PIX',
          note: paymentNoteInput.trim() || `Quitação competência ${prevLabel}`,
          notes: `Folha de ${prevLabel} quitada`,
        });

        if (!prevRes || !prevRes.success || !prevRes.closure) {
          await alertDialog({
            title: 'Erro no Pagamento',
            message: prevRes?.error || 'Não foi possível quitar o saldo do mês anterior.',
            variant: 'danger',
          });
          return;
        }

        setClosuresByMonth((prev) => ({
          ...prev,
          [prevKey]: { ...(prev[prevKey] || {}), [payingMember.id]: prevRes.closure },
        }));
        if (prevKey === calendarMonthInfo.prevKey) {
          setPrevMonthClosures((prev) => ({ ...prev, [payingMember.id]: prevRes.closure }));
        }
        remainingToApply = Number((remainingToApply - toPrev).toFixed(2));
        settledPrevNow = Boolean(prevRes.isFullSettled);

        if (remainingToApply <= 0.01) {
          setPaymentNoteInput('');
          setPayingMemberId(null);
          await alertDialog({
            title: settledPrevNow ? `Folha de ${prevLabel} Quitada!` : 'Pagamento Parcial Registrado',
            message: `Valor de ${formatBRL(toPrev)} registrado na competência ${prevLabel}.`,
            variant: 'success',
          });
          return;
        }
      }

      // Aplica o valor restante na competência atual (`selectedMonth`)
      const currentOnlyNet = Number(
        (
          (payingMember.netAmount ?? payingMember.totalAmount ?? 0) -
          (hasPrevUnpaid ? unpaidPrev : 0)
        ).toFixed(2)
      );

      const res = await apiRecordPayoutPayment({
        monthKey: selectedMonth,
        memberId: payingMember.id,
        amount: remainingToApply,
        expectedNetTotal: currentOnlyNet,
        hoursTotal: payingMember.totalHours || 0,
        paymentMethod: paymentMethodInput || 'PIX',
        note: paymentNoteInput.trim(),
        notes: '',
      });

      if (res && res.success && res.closure) {
        setClosures((prev) => ({
          ...prev,
          [payingMember.id]: res.closure,
        }));
        setClosuresByMonth((prev) => ({
          ...prev,
          [selectedMonth]: { ...(prev[selectedMonth] || {}), [payingMember.id]: res.closure },
        }));

        setPaymentNoteInput('');
        if (res.isFullSettled && !selectedCycleStatus.isCycleOpen) {
          setPayingMemberId(null);
        } else {
          const nextRem = Math.max(0, Number((currentOnlyNet - (res.closure.paidAmount || 0)).toFixed(2)));
          setPaymentAmountInput(nextRem > 0 ? nextRem.toFixed(2) : '');
          if (nextRem <= 0.01) setPayingMemberId(null);
        }

        await alertDialog({
          title: (!selectedCycleStatus.isCycleOpen && res.isFullSettled) ? 'Pagamento Total Registrado' : 'Pagamento Registrado',
          message: selectedCycleStatus.isCycleOpen
            ? `Pagamento antecipado de ${formatBRL(remainingToApply)} registrado em ${monthLabel}. O ciclo continua aberto até ${selectedCycleStatus.closingDateBR}.`
            : (res.message || 'Pagamento salvo com sucesso.'),
          variant: 'success',
        });
      } else {
        await alertDialog({
          title: 'Erro no Pagamento',
          message: res?.error || 'Não foi possível registrar o pagamento.',
          variant: 'danger',
        });
      }
    } catch (err) {
      await alertDialog({
        title: 'Erro',
        message: 'Falha de comunicação ao registrar pagamento.',
        variant: 'danger',
      });
    } finally {
      setIsSubmittingPayment(false);
    }
  };

  // Estornar um pagamento específico do histórico
  const handleDeletePaymentEntry = async (member, payment) => {
    const ok = await confirmDialog({
      title: 'Estornar Pagamento',
      message: `Remover o pagamento de ${formatBRL(payment.amount)} (${payment.method || 'PIX'}) de ${member.name}?`,
      description: 'O saldo devedor do colaborador será recalculado automaticamente.',
      confirmText: 'Estornar',
      cancelText: 'Cancelar',
      variant: 'warning',
    });
    if (!ok) return;

    const prevKey = shiftFinancialMonthKey(selectedMonth, -1);
    try {
      const res = await apiDeletePayoutPayment({
        monthKey: selectedMonth,
        memberId: member.id,
        paymentId: payment.id,
        expectedNetTotal: Number((member.netAmount ?? member.totalAmount ?? 0).toFixed(2)),
        hoursTotal: member.totalHours || 0,
      });
      if (res && res.success && res.closure) {
        setClosures((prev) => ({
          ...prev,
          [member.id]: res.closure,
        }));
        setClosuresByMonth((prev) => ({
          ...prev,
          [selectedMonth]: { ...(prev[selectedMonth] || {}), [member.id]: res.closure },
        }));

        // Se deixou de estar totalmente pago e o mês anterior havia sido quitado junto aqui, reabre o mês anterior
        if (res.closure.status !== 'Pago') {
          const prevClosure = closuresByMonth?.[prevKey]?.[member.id];
          if (prevKey >= PAYROLL_CARRYOVER_START_MONTH && isClosureCarriedOverTo(prevClosure, selectedMonth)) {
            const prevRes = await apiSavePayout({
              monthKey: prevKey,
              memberId: member.id,
              status: 'Pendente',
              paidAmount: 0,
              hoursCleared: 0,
              clearedAt: null,
              notes: '',
            });
            if (prevRes.success && prevRes.closure) {
              setClosuresByMonth((prev) => ({
                ...prev,
                [prevKey]: { ...(prev[prevKey] || {}), [member.id]: prevRes.closure },
              }));
            }
          }
        }
      }
    } catch (err) {
      await alertDialog({
        title: 'Erro',
        message: 'Não foi possível estornar o pagamento.',
        variant: 'danger',
      });
    }
  };

  // Compartilhar demonstrativo no WhatsApp do colaborador
  const handleShareWhatsApp = (member) => {
    const digitsPhone = member.phone ? member.phone.replace(/\D/g, '') : '';
    const isPaid = member.status === 'Pago';
    const hasAdvances = (member.totalAdvancesAmount || 0) > 0;
    const lines = [
      `📋 *MegaGestão - Extrato de Diárias & Horas*`,
      `👤 *Colaborador:* ${member.name}`,
      `📅 *Mês de Referência:* ${monthLabel}`,
      `---------------------------------------`,
      `🎯 *Missões Concluídas:* ${member.missionCount}${member.scheduledMissionCount > 0 ? ` (+${member.scheduledMissionCount} agendadas)` : ''}`,
      `⏱️ *Horas Extras Homologadas:* ${member.totalHours}h (${formatBRL(member.totalOffHoursAmount)})`,
      `📅 *Diárias Homologadas:* ${member.totalTravelDays} diárias (${formatBRL(member.totalDailyAmount)})`,
      member.totalCustomCount > 0 ? `🎯 *Remunerações Personalizadas / Cachês:* ${member.totalCustomCount} missões (${formatBRL(member.totalCustomAmount)})` : null,
      member.plannedHours > 0 ? `⏳ *Previsão em Pautas Agendadas (A Cumprir):* ${member.plannedHours}h (${formatBRL(member.plannedOffHoursAmount)}) - Não Homologadas` : null,
      (member.previousBalanceAmount || 0) !== 0 ? `↩️ *Saldo Mês Anterior (${member.previousBalanceLabel}):* ${member.previousBalanceAmount > 0 ? `+${formatBRL(member.previousBalanceAmount)}` : formatBRL(member.previousBalanceAmount)}` : null,
      `💼 *Total Bruto de Créditos:* ${formatBRL(member.totalAmount)}`,
      hasAdvances ? `🎟️ *(-) Vales / Adiantamentos:* -${formatBRL(member.totalAdvancesAmount)} (${member.advancesCount} vale${member.advancesCount === 1 ? '' : 's'})` : null,
      (member.netAmount ?? member.totalAmount) < 0
        ? `⚠️ *Saldo Devedor (A Compensar):* ${formatBRL(member.netAmount)}`
        : `💰 *Total Líquido a Pagar:* ${formatBRL(member.netAmount !== undefined ? member.netAmount : member.totalAmount)}`,
      member.pixKey ? `💳 *Chave PIX:* ${member.pixKey}` : null,
      (() => {
        const otMissions = (member.statementMissions || []).filter(
          (mis) => mis.remunerationType === 'off_hours' && ((mis.offHoursWorked || 0) + (mis.extraHoursApproved || 0) > 0) && mis.isCompleted
        );
        if (otMissions.length === 0) return null;
        const otLines = otMissions.slice(0, 10).map((mis) => {
          const th = ((mis.offHoursWorked || 0) + (mis.extraHoursApproved || 0)).toFixed(1);
          return `  ⚡ [${formatDateBR(mis.date)}] ${mis.description} (+${th}h = ${formatBRL(mis.itemAmount)})`;
        }).join('\n');
        return `---------------------------------------\n⚡ *Missões com Hora Extra (${otMissions.length}):*\n${otLines}`;
      })(),
      `---------------------------------------`,
      isPaid
        ? `Status: *✅ HORAS ZERADAS & PAGAS* (Quitado)`
        : `Status: *⏳ SALDO PENDENTE* (Fechamento dia 05)`,
      `MegaFilmes & Mega Print • Sistema Operacional`,
    ].filter(Boolean).join('\n');

    const encoded = encodeURIComponent(lines);
    const url = digitsPhone.length >= 10
      ? `https://wa.me/55${digitsPhone}?text=${encoded}`
      : `https://wa.me/?text=${encoded}`;

    window.open(url, '_blank');
  };

  // Copiar chave PIX com feedback temporário
  const handleCopyPix = async (pixKey, memberId) => {
    if (!pixKey) return;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(pixKey);
      } else {
        const textArea = document.createElement('textarea');
        textArea.value = pixKey;
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
      }
      setCopiedPixMemberId(memberId);
      setTimeout(() => setCopiedPixMemberId(null), 2500);
    } catch (err) {
      console.warn('Erro ao copiar chave PIX:', err);
    }
  };

  // Imprimir relatório geral da folha
  const handlePrintReport = () => {
    window.print();
  };

  // Imprimir Raio-X / Extrato Individual de Fechamento do Colaborador (A4 / PDF)
  const handlePrintStatement = () => {
    document.body.classList.add('printing-statement-xray');
    window.print();
    setTimeout(() => {
      document.body.classList.remove('printing-statement-xray');
    }, 1500);
  };

  // Dados estruturados para o Documento Timbrado Oficial (A4 / PDF / WhatsApp)
  const officialStatementData = useMemo(() => {
    if (!officialStatementMember) return null;
    const m = officialStatementMember;
    const advList = advancesMap[String(m.id)] || advancesMap[m.id] || m.advances || [];
    const { summary, entries } = computeCollaboratorFinancialData(
      m,
      missions,
      selectedMonth,
      closures,
      advList,
      { closuresByMonth, advancesByMonth }
    );

    return {
      collaborator: m,
      monthKey: selectedMonth,
      monthLabel,
      financialSummary: summary,
      financialEntries: entries,
      statementMissions: m.statementMissions || [],
    };
  }, [officialStatementMember, missions, selectedMonth, monthLabel, closures, closuresByMonth, advancesMap, advancesByMonth]);

  return (
    <div className="team-payouts-dashboard">
      {/* AVISO INTELIGENTE: FECHAMENTO DIA 05 EM CURSO OU SALDO ANTERIOR ATIVO */}
      {selectedMonth === calendarMonthInfo.curKey && prevMonthPendingSummary.hasPending && calendarMonthInfo.dayOfMonth <= 5 && (
        <div className="payouts-prev-month-alert">
          <div className="payouts-prev-alert-left">
            <AlertTriangle size={18} className="text-amber" />
            <div>
              <strong>Folha de {calendarMonthInfo.prevLabel} em fechamento até o Dia 05!</strong>
              <span>
                As missões de 01 a 05 deste mês estão agrupadas em {calendarMonthInfo.prevLabel} para pagamento conjunto. O que não for quitado até o Dia 05 (ou missão do Dia 05 após pagamento) entra aqui automaticamente como Saldo do Mês Anterior.
              </span>
            </div>
          </div>
          <button
            type="button"
            className="payouts-prev-alert-btn"
            onClick={() => setSelectedMonth(calendarMonthInfo.prevKey)}
          >
            <ChevronLeft size={15} /> Abrir {calendarMonthInfo.prevLabel}
          </button>
        </div>
      )}

      {summaryTotals.totalSaldoAnterior > 0 && (
        <div className="payouts-prev-month-alert is-carryover-active">
          <div className="payouts-prev-alert-left">
            <RotateCcw size={18} className="text-amber" />
            <div>
              <strong>
                Folha de {formatFinancialMonthLabel(shiftFinancialMonthKey(selectedMonth, -1))} (encerrada no dia 05) possui {summaryTotals.carryoverMembersCount} colaborador{summaryTotals.carryoverMembersCount === 1 ? '' : 'es'} com saldo pendente (+{formatBRL(summaryTotals.totalSaldoAnterior)})
              </strong>
              <span>
                Para pagar o mês fechado sem mexer nos lançamentos de {monthLabel} (que está em andamento), abra {formatFinancialMonthLabel(shiftFinancialMonthKey(selectedMonth, -1))} ao lado ou use a opção <strong>Quitar Mês Anterior</strong> no botão <strong>Pagar</strong>.
              </span>
            </div>
          </div>
          <button
            type="button"
            className="payouts-prev-alert-btn"
            onClick={handlePrevMonth}
          >
            <ChevronLeft size={15} /> Abrir {formatFinancialMonthLabel(shiftFinancialMonthKey(selectedMonth, -1))}
          </button>
        </div>
      )}

      {/* ============================================================== */}
      {/* 1. BARRA SUPERIOR: SELETOR DE MÊS & CONTROLES EXECUTIVOS       */}
      {/* ============================================================== */}
      <div className="payouts-toolbar-panel">
        <div className="payouts-month-selector">
          <button
            type="button"
            className="payouts-month-nav-btn"
            onClick={handlePrevMonth}
            title="Mês Anterior"
          >
            <ChevronLeft size={18} />
          </button>

          <div className="payouts-month-current">
            <Calendar size={18} className="text-amber" />
            <span className="payouts-month-title">{monthLabel}</span>
          </div>

          <button
            type="button"
            className="payouts-month-nav-btn"
            onClick={handleNextMonth}
            title="Próximo Mês"
          >
            <ChevronRight size={18} />
          </button>

          <span className="payouts-deadline-badge">{closingDeadlineLabel}</span>
          <span className="payouts-cycle-pill">{closingPeriodLabel}</span>
          {selectedCycleStatus.isCycleOpen ? (
            <span
              className="payouts-cycle-pill"
              style={{
                background: 'rgba(16, 185, 129, 0.14)',
                borderColor: 'rgba(16, 185, 129, 0.38)',
                color: '#34d399',
                fontWeight: 800,
              }}
              title={`Este ciclo começou após o dia 05 e ainda está acontecendo até ${selectedCycleStatus.closingDateBR}`}
            >
              🟢 Ciclo em Andamento (fecha {selectedCycleStatus.closingDayShortBR})
            </span>
          ) : (
            <span
              className="payouts-cycle-pill"
              style={{
                background: 'rgba(56, 189, 248, 0.12)',
                borderColor: 'rgba(56, 189, 248, 0.35)',
                color: '#7dd3fc',
                fontWeight: 700,
              }}
              title={`Competência fechada em ${selectedCycleStatus.closingDateBR}`}
            >
              🔒 Fechado em {selectedCycleStatus.closingDateBR}
            </span>
          )}
        </div>

        <div className="payouts-toolbar-actions">
          <button
            type="button"
            className="btn-payout-add-advance"
            onClick={() => {
              setAdvancesModalMember(null);
              setAdvancesModalOpen(true);
            }}
            title="Lançar um novo vale ou adiantamento salarial para qualquer colaborador"
          >
            <Receipt size={15} />
            <span>+ Lançar Vale</span>
          </button>

          <button
            type="button"
            className="btn-payout-history"
            onClick={() => setIsPaymentHistoryOpen(true)}
            title="Ver histórico geral de todos os pagamentos realizados à equipe"
          >
            <Clock size={15} />
            <span>Histórico de Pagamentos</span>
          </button>

          <button
            type="button"
            className="btn-payout-print"
            onClick={() => setIsPayrollOfficialModalOpen(true)}
            title="Abrir folha de pagamento consolidada timbrada com download em PDF e WhatsApp"
          >
            <Printer size={15} />
            <span>Imprimir Folha</span>
          </button>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 2. CARDS DE RESUMO EXECUTIVO (TOTAL DA FOLHA DO MÊS)          */}
      {/* ============================================================== */}
      <div className="payouts-summary-grid">
        <div className="payout-summary-card card-total-value">
          <div className="psc-icon-wrap">
            <DollarSign size={24} />
          </div>
          <div className="psc-info">
            <span className="psc-label">Líquido a Pagar (Folha do Mês)</span>
            <strong className="psc-value">{formatBRL(summaryTotals.totalFolhaLiquida)}</strong>
            <span className="psc-sub">
              {summaryTotals.totalVales > 0 || summaryTotals.totalSaldoAnterior > 0
                ? [
                  summaryTotals.totalSaldoAnterior > 0 ? `Inclui Saldo Ant.: +${formatBRL(summaryTotals.totalSaldoAnterior)}` : null,
                  summaryTotals.totalVales > 0 ? `Vales: -${formatBRL(summaryTotals.totalVales)}` : null,
                ].filter(Boolean).join(' • ')
                : 'Soma de todas as diárias e horas'}
            </span>
          </div>
        </div>

        <div
          className="payout-summary-card card-advances is-clickable"
          onClick={() => {
            setAdvancesModalMember(null);
            setAdvancesModalOpen(true);
          }}
          title="Clique para lançar ou auditar vales e adiantamentos salariais"
          style={{ cursor: 'pointer' }}
        >
          <div className="psc-icon-wrap" style={{ background: 'rgba(244, 63, 94, 0.15)', color: '#fb7185' }}>
            <Receipt size={24} />
          </div>
          <div className="psc-info">
            <span className="psc-label">Vales / Adiantamentos</span>
            <strong className="psc-value text-rose">{formatBRL(summaryTotals.totalVales)}</strong>
            <span className="psc-sub">Adiantamentos deduzidos da folha</span>
          </div>
        </div>

        <div className="payout-summary-card card-hours">
          <div className="psc-icon-wrap">
            <Clock size={24} />
          </div>
          <div className="psc-info">
            <span className="psc-label">Horas Extras ({summaryTotals.totalHoras}h)</span>
            <strong className="psc-value text-amber">{formatBRL(summaryTotals.totalHorasValor)}</strong>
            <span className="psc-sub">Fora do expediente comercial</span>
          </div>
        </div>

        <div className="payout-summary-card card-travel">
          <div className="psc-icon-wrap">
            <Compass size={24} />
          </div>
          <div className="psc-info">
            <span className="psc-label">Diárias ({summaryTotals.totalViagens} d)</span>
            <strong className="psc-value text-cyan">{formatBRL(summaryTotals.totalDiariasValor)}</strong>
            <span className="psc-sub">Viagens e diárias de campo</span>
          </div>
        </div>

        <div className="payout-summary-card card-status">
          <div className="psc-icon-wrap">
            <CheckCircle2 size={24} />
          </div>
          <div className="psc-info psc-info-status">
            <span className="psc-label">Status de Pagamento</span>
            <div className="psc-status-stacked">
              <div className="psc-status-row is-paid">
                <span className="psc-status-dot is-paid" />
                <span className="psc-status-num">{summaryTotals.totalPagos}</span>
                <span className="psc-status-text">Pagos</span>
              </div>
              <div className="psc-status-row is-pending">
                <span className="psc-status-dot is-pending" />
                <span className="psc-status-num">{summaryTotals.totalPendentes}</span>
                <span className="psc-status-text">Pendentes</span>
              </div>
            </div>
            <span className="psc-sub">Previsão de quitação até dia 05</span>
          </div>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 3. FILTROS E BUSCA                                             */}
      {/* ============================================================== */}
      <div className="payouts-filters-bar">
        <div className="pf-left">
          <div className="pf-select-wrap">
            <Building size={14} />
            <select
              value={companyFilter}
              onChange={(e) => setCompanyFilter(e.target.value)}
              className="pf-select"
            >
              <option value="all">Todas as Empresas</option>
              <option value="MegaFilmes">MegaFilmes</option>
              <option value="Mega Print">Mega Print</option>
            </select>
          </div>

          <div className="pf-select-wrap">
            <Filter size={14} />
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="pf-select"
            >
              <option value="all">Todos os Status</option>
              <option value="pendente">⏳ Apenas Pendentes</option>
              <option value="pago">✅ Apenas Pagos</option>
            </select>
          </div>

          <div className="pf-select-wrap pf-sort-wrap" title="Ordenar lista de colaboradores">
            <ArrowUpDown size={14} className="text-amber" />
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="pf-select pf-select-sort"
            >
              <option value="balance_desc">💰 Saldo a Receber (Padrão)</option>
              <option value="name_asc">🔤 Ordem Alfabética (A → Z)</option>
              <option value="name_desc">🔤 Ordem Alfabética (Z → A)</option>
              <option value="hours_desc">⚡ Mais Horas Extras</option>
              <option value="daily_desc">📅 Mais Diárias de Campo</option>
              <option value="missions_desc">🎯 Mais Missões Concluídas</option>
              <option value="planned_desc">⏳ Mais Horas a Cumprir</option>
            </select>
          </div>
        </div>

        <div className="pf-right" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          {filteredPayouts.length > 0 && (() => {
            const allOpen = filteredPayouts.every((m) => Boolean(expandedCards[m.id]));
            return (
              <button
                type="button"
                className="pf-expand-all-btn"
                onClick={() => {
                  if (allOpen) {
                    setExpandedCards({});
                  } else {
                    const next = {};
                    filteredPayouts.forEach((m) => { next[m.id] = true; });
                    setExpandedCards(next);
                  }
                }}
                title={allOpen ? 'Recolher todos os cards' : 'Expandir todos os cards'}
              >
                {allOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                <span>{allOpen ? 'Recolher Todos' : 'Expandir Todos'}</span>
              </button>
            );
          })()}
          <div className="pf-search-wrap">
            <Search size={14} />
            <input
              type="text"
              placeholder="Buscar colaborador ou função..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="pf-search-input"
            />
            {searchTerm && (
              <button className="pf-clear-btn" onClick={() => setSearchTerm('')}>
                <X size={12} />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* ============================================================== */}
      {/* 4. TABELA / CARDS DE FECHAMENTO POR COLABORADOR                */}
      {/* ============================================================== */}
      <div className="payouts-table-container">
        {filteredPayouts.length === 0 ? (
          <div className="payouts-empty-state">
            <DollarSign size={40} className="text-muted" />
            <h4>Nenhum colaborador encontrado</h4>
            <p>Ajuste os filtros de busca ou selecione outro mês acima.</p>
          </div>
        ) : (
          <>
          <div className="payouts-cards-list">
            {payoutsPagination.paginatedItems.map((member) => {
              const isPaid = member.status === 'Pago';
              const isPartial = Boolean(member.isPartial && !isPaid);
              const netVal = member.netAmount !== undefined ? member.netAmount : member.totalAmount;
              const displayBalance = isPaid ? 0 : (member.remainingAmount !== undefined ? member.remainingAmount : netVal);
              const isNegativeNet = displayBalance < 0;
              const memberIsPrint = isPrintCompany(member.company);
              const isExpanded = Boolean(expandedCards[member.id]);

              return (
                <div
                  key={member.id}
                  className={`payout-member-card pmc-v2 ${memberIsPrint ? 'card-company-print' : 'card-company-filmes'} ${isPaid ? 'is-paid' : 'is-pending'} ${isExpanded ? 'is-expanded' : ''}`}
                >
                  {/* BOTÃO EXPANDIR / RECOLHER — FIXO NO TOPO DIREITO DO CARD */}
                  <button
                    type="button"
                    className={`pmc-v2-expand-btn ${isExpanded ? 'is-open' : ''}`}
                    onClick={() => toggleCardExpanded(member.id)}
                    title={isExpanded ? 'Recolher detalhes' : 'Expandir detalhes do colaborador'}
                    aria-expanded={isExpanded}
                  >
                    {isExpanded ? <ChevronUp size={15} /> : <ChevronDown size={15} />}
                  </button>

                  {/* LINHA HORIZONTAL COMPACTA */}
                  <div className="pmc-compact-row" onClick={() => toggleCardExpanded(member.id)}>
                    {/* 1. Perfil + Distinção MegaFilmes / Mega Print */}
                    <div className="pmc-v2-profile">
                      <div className="pmc-v2-avatar">
                        {member.photoUrl ? (
                          <img src={member.photoUrl} alt={member.name} />
                        ) : (
                          <div className="pmc-v2-avatar-ph">
                            {member.name.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                      </div>
                      <div className="pmc-v2-ident">
                        <div className="pmc-v2-name-line">
                          <strong className="pmc-v2-name" title={member.name}>{member.name}</strong>
                        </div>
                        <div className="pmc-v2-subline">
                          <span className={`pmc-company-pill ${memberIsPrint ? 'is-print' : 'is-filmes'}`}>
                            {memberIsPrint ? <Printer size={9} /> : <Film size={9} />}
                            <span>{memberIsPrint ? 'Mega Print' : 'MegaFilmes'}</span>
                          </span>
                          <span className="pmc-v2-role-text" title={`${member.role} • ${formatBRL(member.hourlyRate || 50)}/h`}>
                            {member.role}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* 2. Chips Compactos de Produção & Saldo */}
                    <div className="pmc-v2-chips" onClick={(e) => e.stopPropagation()}>
                      {member.totalHours > 0 && (
                        <button
                          type="button"
                          className="pmc-mini-chip chip-amber"
                          onClick={() => handleOpenStatement(member, 'extra_hours')}
                          title="Abrir Raio-X de Horas Extras"
                        >
                          <Zap size={11} /> {member.totalHours}h Extras ({formatBRL(member.totalOffHoursAmount)})
                        </button>
                      )}
                      {member.totalTravelDays > 0 && (
                        <button
                          type="button"
                          className="pmc-mini-chip chip-cyan"
                          onClick={() => handleOpenStatement(member, 'daily')}
                          title="Abrir Raio-X de Diárias"
                        >
                          <Calendar size={11} /> {member.totalTravelDays}d Diárias ({formatBRL(member.totalDailyAmount)})
                        </button>
                      )}
                      {member.totalCustomCount > 0 && (
                        <button
                          type="button"
                          className="pmc-mini-chip chip-purple"
                          onClick={() => handleOpenStatement(member, 'custom')}
                          title="Abrir Raio-X de Cachês"
                        >
                          <Sparkles size={11} /> {member.totalCustomCount} Cachê ({formatBRL(member.totalCustomAmount)})
                        </button>
                      )}
                      {member.totalReimbursementsAmount > 0 && (
                        <button
                          type="button"
                          className="pmc-mini-chip chip-cyan"
                          onClick={() => handleOpenStatement(member, 'all')}
                          title={`${member.totalReimbursementsCount} despesa(s) de campo pagas do próprio bolso (reembolso incluído no saldo a pagar)`}
                          style={{ borderColor: 'rgba(16, 185, 129, 0.45)', background: 'rgba(16, 185, 129, 0.14)', color: '#6ee7b7' }}
                        >
                          <Receipt size={11} /> Reembolsos (+{formatBRL(member.totalReimbursementsAmount)})
                        </button>
                      )}
                      {member.previousBalanceAmount !== 0 ? (
                        <button
                          type="button"
                          className={`pmc-mini-chip ${member.previousBalanceAmount < 0 ? 'chip-rose' : 'chip-orange'}`}
                          onClick={() => handleOpenStatement(member, 'all')}
                          title={member.previousBalanceDetail || 'Saldo pendente do mês anterior'}
                        >
                          <RotateCcw size={10} /> Ant.: {member.previousBalanceAmount > 0 ? '+' : ''}{formatBRL(member.previousBalanceAmount)}
                        </button>
                      ) : member.prevMonthIsPaid && member.isCycleOpen ? (
                        <span
                          className="pmc-mini-chip"
                          style={{
                            borderColor: 'rgba(16, 185, 129, 0.35)',
                            background: 'rgba(16, 185, 129, 0.10)',
                            color: '#6ee7b7',
                          }}
                          title={`${member.previousBalanceLabel || 'Mês anterior'} já quitado (${formatBRL(member.prevMonthPaidAmount)}${member.prevMonthClearedAt ? ` em ${formatDateTimeBR(member.prevMonthClearedAt)}` : ''})`}
                        >
                          <Check size={10} /> {(member.previousBalanceLabel || 'Mês Ant.').split(' ')[0]} Quitado
                        </span>
                      ) : null}
                      {member.totalAdvancesAmount > 0 && (
                        <button
                          type="button"
                          className="pmc-mini-chip chip-rose"
                          onClick={() => {
                            setAdvancesModalMember(member);
                            setAdvancesModalOpen(true);
                          }}
                          title="Gerenciar Vales"
                        >
                          <Receipt size={11} /> Vales: -{formatBRL(member.totalAdvancesAmount)}
                        </button>
                      )}
                      {member.totalHours === 0 && member.totalTravelDays === 0 && member.totalCustomCount === 0 && (member.totalReimbursementsAmount || 0) === 0 && member.previousBalanceAmount === 0 && member.totalAdvancesAmount === 0 && (
                        <span className="pmc-mini-chip chip-muted">
                          {member.missionCount} concluída(s){member.scheduledMissionCount > 0 ? ` • ${member.scheduledMissionCount} agend.` : ''}
                        </span>
                      )}
                    </div>

                    {/* 3. Saldo Líquido & Status */}
                    <div className="pmc-v2-balance">
                      <strong
                        className={`pmc-v2-total-val ${isPaid ? 'is-paid' : isNegativeNet ? 'is-negative' : 'is-gold'}`}
                        title={isPaid ? `Saldo quitado (Total pago: ${formatBRL(member.paidAmount || netVal)})` : isPartial ? `Total líquido: ${formatBRL(netVal)} • Já pago: ${formatBRL(member.paidAmount)}` : ''}
                      >
                        {formatBRL(displayBalance)}
                      </strong>
                      {isPaid ? (
                        <span className="pmc-v2-status-pill is-paid" title={`Quitado em ${formatDateTimeBR(member.clearedAt)} • Pago: ${formatBRL(member.paidAmount || netVal)}`}>
                          <Check size={10} /> Quitado
                        </span>
                      ) : isPartial ? (
                        <span className="pmc-v2-status-pill is-partial" title={`Já pago: ${formatBRL(member.paidAmount)} de ${formatBRL(netVal)}`}>
                          💠 Parcial • Pago {formatBRL(member.paidAmount)}
                        </span>
                      ) : isNegativeNet ? (
                        <span className="pmc-v2-status-pill is-negative">
                          ⚠️ Vale a compensar
                        </span>
                      ) : member.isCycleOpen ? (
                        <span
                          className="pmc-v2-status-pill is-pending"
                          title={`Ciclo ${member.shortPeriodBR} em andamento — fecha em ${member.closingDateBR}`}
                          style={
                            displayBalance > 0
                              ? undefined
                              : { background: 'rgba(16, 185, 129, 0.12)', borderColor: 'rgba(16, 185, 129, 0.32)', color: '#6ee7b7' }
                          }
                        >
                          {displayBalance > 0 ? '🟢 Em apuração • A receber' : '🟢 Ciclo em andamento'}
                        </span>
                      ) : (
                        <span className="pmc-v2-status-pill is-pending">
                          ⏳ Aguardando pagamento
                        </span>
                      )}
                    </div>

                    {/* 4. Ações Rápidas + Recolher/Expandir */}
                    <div className="pmc-v2-actions" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="pmc-v2-btn btn-vale"
                        onClick={() => {
                          setAdvancesModalMember(member);
                          setAdvancesModalOpen(true);
                        }}
                        title={`Lançar ou gerenciar vales (${member.advancesCount || 0})`}
                      >
                        <Plus size={12} />
                        <span>Vale{member.advancesCount > 0 ? ` (${member.advancesCount})` : ''}</span>
                      </button>

                      <button
                        type="button"
                        className="pmc-v2-btn btn-xray"
                        onClick={() => handleOpenStatement(member, 'all')}
                        title="Abrir Raio-X completo"
                      >
                        <Zap size={12} /> <span>Raio-X</span>
                      </button>

                      <button
                        type="button"
                        className={`pmc-v2-btn btn-clear ${isPaid ? 'is-cleared' : isPartial ? 'is-partial' : ''}`}
                        onClick={() => openPaymentModal(member)}
                        title={isPaid ? 'Saldo quitado. Clique para ver pagamentos ou reabrir.' : isPartial ? `Pagamento parcial registrado (${formatBRL(member.paidAmount)}). Clique para pagar o restante.` : 'Registrar pagamento total ou parcial para o colaborador'}
                      >
                        {isPaid ? <CheckCircle2 size={13} /> : <DollarSign size={13} />}
                        <span>{isPaid ? 'Pago' : 'Pagar'}</span>
                      </button>
                    </div>
                  </div>

                  {/* CONTEÚDO EXPANSÍVEL (3 COLUNAS HORIZONTAIS) */}
                  {isExpanded && (
                    <div className="pmc-v2-drawer">
                      {/* Coluna 1: Taxas & Composição do Saldo */}
                      <div className="pmc-v2-box">
                        <div className="pmc-v2-box-title">
                          <span>Taxas &amp; Composição</span>
                          <span className={`pmc-company-pill ${memberIsPrint ? 'is-print' : 'is-filmes'}`}>
                            {memberIsPrint ? 'Mega Print' : 'MegaFilmes'}
                          </span>
                        </div>
                        <div className="pmc-v2-kv-row">
                          <span>Hora Extra:</span>
                          <strong>{formatBRL(member.hourlyRate || 50)}/h</strong>
                        </div>
                        <div className="pmc-v2-kv-row">
                          <span>Diária de Campo:</span>
                          <strong>{formatBRL(member.dailyRate || 200)}/dia</strong>
                        </div>
                        <div className="pmc-v2-kv-row">
                          <span>Produção Mês Atual:</span>
                          <strong>{formatBRL(member.currentMonthGross)}</strong>
                        </div>
                        {member.totalReimbursementsAmount > 0 && (
                          <div className="pmc-v2-kv-row">
                            <span>Reembolsos de Campo ({member.totalReimbursementsCount}):</span>
                            <strong style={{ color: '#34d399' }}>+{formatBRL(member.totalReimbursementsAmount)}</strong>
                          </div>
                        )}
                        {member.previousBalanceAmount !== 0 && (
                          <div className="pmc-v2-kv-row">
                            <span>Saldo Mês Ant.:</span>
                            <strong className={member.previousBalanceAmount < 0 ? 'text-rose' : 'text-orange'}>
                              {member.previousBalanceAmount > 0 ? '+' : ''}{formatBRL(member.previousBalanceAmount)}
                            </strong>
                          </div>
                        )}
                        {member.paidAmount > 0 && (
                          <div className="pmc-v2-kv-row">
                            <span>Já Pago no Mês:</span>
                            <strong style={{ color: '#34d399' }}>-{formatBRL(member.paidAmount)}</strong>
                          </div>
                        )}
                        {member.totalAdvancesAmount > 0 && (
                          <div className="pmc-v2-kv-row">
                            <span>Vales ({member.advancesCount}):</span>
                            <strong className="text-rose">-{formatBRL(member.totalAdvancesAmount)}</strong>
                          </div>
                        )}
                        <div className="pmc-v2-drawer-btns">
                          <button
                            type="button"
                            className="pmc-v2-btn-edit-rates"
                            onClick={() => handleOpenEditRates(member)}
                          >
                            <Edit2 size={12} /> Editar Taxas / PIX
                          </button>
                        </div>
                      </div>

                      {/* Coluna 2: Produção & Lançamentos */}
                      <div className="pmc-v2-box">
                        <div className="pmc-v2-box-title">
                          <span>Produção &amp; Lançamentos</span>
                          <span>
                            {member.missionCount} concluída(s){member.scheduledMissionCount > 0 ? ` • ${member.scheduledMissionCount} agend.` : ''}
                          </span>
                        </div>

                        <div className="pmc-v2-prod-row" onClick={() => handleOpenStatement(member, 'extra_hours')}>
                          <div className="pmc-v2-prod-left">
                            <strong className="text-amber">{member.totalHours}h</strong>
                            <span>Horas Extras ({formatBRL(member.totalOffHoursAmount)})</span>
                          </div>
                          <span className="pmc-v2-prod-tag"><Zap size={10} /> Raio-X</span>
                        </div>

                        <div className="pmc-v2-prod-row" onClick={() => handleOpenStatement(member, 'daily')}>
                          <div className="pmc-v2-prod-left">
                            <strong className="text-cyan">{member.totalTravelDays}d</strong>
                            <span>Diárias ({formatBRL(member.totalDailyAmount)})</span>
                          </div>
                          <span className="pmc-v2-prod-tag tag-cyan"><Calendar size={10} /> Raio-X</span>
                        </div>

                        {member.totalCustomCount > 0 && (
                          <div className="pmc-v2-prod-row" onClick={() => handleOpenStatement(member, 'custom')}>
                            <div className="pmc-v2-prod-left">
                              <strong className="text-purple">{member.totalCustomCount}x</strong>
                              <span>Cachês / Totem / 360º ({formatBRL(member.totalCustomAmount)})</span>
                            </div>
                            <span className="pmc-v2-prod-tag tag-purple"><Sparkles size={10} /> Raio-X</span>
                          </div>
                        )}

                        {member.plannedHours > 0 && (
                          <div className="pmc-v2-prod-row" onClick={() => handleOpenStatement(member, 'scheduled')}>
                            <div className="pmc-v2-prod-left">
                              <strong className="text-amber">⏳ {member.plannedHours}h</strong>
                              <span>A cumprir (não homologadas)</span>
                            </div>
                            <span className="pmc-v2-prod-tag">Agendadas</span>
                          </div>
                        )}
                      </div>

                      {/* Coluna 3: Chave PIX & WhatsApp */}
                      <div className="pmc-v2-box">
                        <div className="pmc-v2-box-title">
                          <span>Chave PIX &amp; Envio</span>
                          <CreditCard size={12} className="text-cyan" />
                        </div>
                        {member.pixKey ? (
                          <div className="pmc-v2-pix-val" title={member.pixKey}>
                            {member.pixKey}
                          </div>
                        ) : (
                          <div className="pmc-v2-pix-val" style={{ opacity: 0.6, fontFamily: 'inherit' }}>
                            Sem chave PIX cadastrada
                          </div>
                        )}
                        <div className="pmc-v2-drawer-btns">
                          {member.pixKey ? (
                            <button
                              type="button"
                              className="pmc-v2-btn-pix"
                              onClick={() => handleCopyPix(member.pixKey, member.id)}
                            >
                              {copiedPixMemberId === member.id ? <Check size={12} /> : <Copy size={12} />}
                              <span>{copiedPixMemberId === member.id ? 'Copiada!' : 'Copiar PIX'}</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="pmc-v2-btn-pix"
                              onClick={() => handleOpenEditRates(member)}
                            >
                              <Plus size={12} /> Cadastrar PIX
                            </button>
                          )}
                          <button
                            type="button"
                            className="pmc-v2-btn-wa"
                            onClick={() => handleShareWhatsApp(member)}
                          >
                            <MessageCircle size={13} /> WhatsApp
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <PaginationBar
            page={payoutsPagination.page}
            totalPages={payoutsPagination.totalPages}
            totalItems={payoutsPagination.totalItems}
            pageSize={payoutsPagination.pageSize}
            startIndex={payoutsPagination.startIndex}
            endIndex={payoutsPagination.endIndex}
            onPageChange={payoutsPagination.setPage}
            onPageSizeChange={payoutsPagination.setPageSize}
            itemLabel="colaboradores"
          />
          </>
        )}
      </div>

      {/* ============================================================== */}
      {/* 5. MODAL: EDITAR TAXAS INDIVIDUAIS DO COLABORADOR              */}
      {/* ============================================================== */}
      {editingRatesMember && (
        <div className="modal-overlay">
          <div
            className="modal-box modal-edit-rates"
            onClick={(e) => e.stopPropagation()}
            style={{ maxWidth: '500px' }}
          >
            <div className="modal-header">
              <h2>
                <DollarSign size={18} style={{ color: '#fbbf24', marginRight: 8 }} />
                Configurar Remuneração: {editingRatesMember.name}
              </h2>
              <button className="modal-close" onClick={() => setEditingRatesMember(null)}>✕</button>
            </div>

            <div className="modal-form">
              <div className="xray-banner-context extras" style={{ marginBottom: 16 }}>
                <Zap size={18} className="text-amber" />
                <div style={{ fontSize: '0.82rem' }}>
                  <strong>Regra MegaFilmes:</strong> Remuneração organizada estritamente em 3 modalidades: <strong>Hora Extra</strong> (multiplicada proporcionalmente pelas horas trabalhadas), <strong>Diária</strong> (valor integral da diária) ou <strong>Personalizada</strong> (definida diretamente na missão).
                </div>
              </div>

              {/* Valor por Hora Extra */}
              <div className="form-group">
                <label>Valor da Hora Extra (R$/h)</label>
                <input
                  type="number"
                  step="5"
                  min="0"
                  value={ratesForm.hourlyRate}
                  onChange={(e) => setRatesForm({ ...ratesForm, hourlyRate: e.target.value })}
                  placeholder="Ex: 50.00"
                />
                <small className="field-hint-sub">
                  Valor pago por cada hora extra trabalhada (fora do expediente comercial ou adicional aprovado). Padrão: R$ 50,00/h.
                </small>
              </div>

              {/* Valor da Diária de Campo */}
              <div className="form-group">
                <label>Valor da Diária de Campo (R$/dia)</label>
                <input
                  type="number"
                  step="10"
                  min="0"
                  value={ratesForm.dailyRate}
                  onChange={(e) => setRatesForm({ ...ratesForm, dailyRate: e.target.value })}
                  placeholder="Ex: 200.00"
                />
                <small className="field-hint-sub">
                  Remuneração de 24h para o dia todo em operações na modalidade diária ou viagens de campo (Padrão: R$ 200,00/dia).
                </small>
              </div>

              {/* Chave PIX */}
              <div className="form-group">
                <label>Chave PIX do Colaborador (Opcional)</label>
                <input
                  type="text"
                  value={ratesForm.pixKey}
                  onChange={(e) => setRatesForm({ ...ratesForm, pixKey: e.target.value })}
                  placeholder="CPF, E-mail, Celular ou Chave Aleatória"
                />
                <small className="field-hint-sub">Facilita a conferência no dia do pagamento.</small>
              </div>

              <div className="modal-footer" style={{ marginTop: 16 }}>
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => setEditingRatesMember(null)}
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={handleSaveRates}
                >
                  <Check size={15} /> Salvar Taxas
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 6. MODAL: ESPELHO / EXTRATO DE MISSÕES DO MÊS                  */}
      {/* ============================================================== */}
      {/* ============================================================== */}
      {/* 6. MODAL: RAIO-X & ESPELHO DE MISSÕES, HORAS EXTRAS & DIÁRIAS   */}
      {/* ============================================================== */}
      {viewingStatementMember && (() => {
        const allMissions = viewingStatementMember.statementMissions || [];
        const missionsWithExtras = allMissions.filter(
          (m) => m.remunerationType === 'off_hours' && (m.offHoursWorked > 0 || (m.extraHoursApproved || 0) > 0)
        );
        const missionsWithDaily = allMissions.filter(
          (m) => m.remunerationType === 'daily'
        );
        const missionsWithCustom = allMissions.filter(
          (m) => m.remunerationType === 'custom'
        );
        const missionsCommercial = allMissions.filter(
          (m) => m.remunerationType === 'off_hours' && m.offHoursWorked === 0 && (m.extraHoursApproved || 0) === 0
        );
        const missionsScheduled = allMissions.filter(
          (m) => !m.isCompleted
        );

        const displayedMissions = allMissions.filter((item) => {
          if (statementFilter === 'extra_hours') {
            return item.remunerationType === 'off_hours' && (item.offHoursWorked > 0 || (item.extraHoursApproved || 0) > 0);
          }
          if (statementFilter === 'daily') {
            return item.remunerationType === 'daily';
          }
          if (statementFilter === 'custom') {
            return item.remunerationType === 'custom';
          }
          if (statementFilter === 'commercial') {
            return item.remunerationType === 'off_hours' && item.offHoursWorked === 0 && (item.extraHoursApproved || 0) === 0;
          }
          if (statementFilter === 'scheduled') {
            return !item.isCompleted;
          }
          return true;
        });

        return (
          <div className="modal-overlay statement-modal-overlay">
            <div
              className="modal-box modal-statement modal-xray-box printable-statement-sheet"
              onClick={(e) => e.stopPropagation()}
              style={{ maxWidth: '1000px', width: 'min(96vw, 1000px)' }}
            >
              <div className="modal-header statement-xray-modal-header">
                <div className="statement-xray-title-wrap">
                  <div className="statement-xray-title-row">
                    <Zap size={20} className="text-amber" />
                    <h2>Raio-X de Horas Extras &amp; Diárias</h2>
                  </div>
                  <span className="statement-sub-header">
                    {viewingStatementMember.name} • {viewingStatementMember.role || 'Colaborador'} • {monthLabel}
                  </span>
                </div>
                <div className="statement-header-actions no-print rc-topbar-actions" style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <button
                    type="button"
                    className="rc-action-btn rc-action-whatsapp"
                    onClick={() => handleShareWhatsApp(viewingStatementMember)}
                    title="Enviar demonstrativo com horas extras no WhatsApp do colaborador"
                  >
                    <Share2 size={15} />
                    <span>WhatsApp</span>
                  </button>
                  <button
                    type="button"
                    className="rc-action-btn rc-action-download"
                    onClick={() => {
                      setOfficialAutoAction('pdf');
                      setOfficialStatementMember(viewingStatementMember);
                    }}
                    title="Gerar e baixar PDF oficial timbrado com todas as missões e assinatura sistêmica"
                  >
                    <Download size={15} />
                    <span>Baixar PDF</span>
                  </button>
                  <button
                    type="button"
                    className="rc-action-btn rc-action-print"
                    onClick={() => {
                      setOfficialAutoAction('print');
                      setOfficialStatementMember(viewingStatementMember);
                    }}
                    title="Visualizar e imprimir Documento Oficial A4 (modelo MegaFilmes com assinatura sistêmica)"
                  >
                    <Printer size={15} />
                    <span>Imprimir</span>
                  </button>
                  <button
                    type="button"
                    className="rc-action-btn rc-action-close"
                    onClick={() => setViewingStatementMember(null)}
                    title="Fechar Janela"
                    aria-label="Fechar"
                  >
                    <X size={16} />
                    <span>Fechar</span>
                  </button>
                </div>
              </div>

              <div className="modal-form statement-body">
                {/* Cabeçalho Corporativo Oficial para Impressão Timbrada (visível somente na impressão A4) */}
                <div className="statement-print-header">
                  <div className="sph-brand">
                    <img
                      src="/logo.png"
                      alt="Mega Filmes"
                      className="sph-logo"
                      onError={(e) => { e.currentTarget.style.display = 'none'; }}
                    />
                    <div>
                      <h1 className="sph-company-name">MEGA FILMES &amp; PRODUÇÕES</h1>
                      <div className="sph-doc-title">Extrato Operacional Oficial • Raio-X de Horas Extras &amp; Diárias</div>
                    </div>
                  </div>
                  <div className="sph-meta-box">
                    <div><strong>Competência:</strong> {monthLabel}</div>
                    <div><strong>Colaborador:</strong> {viewingStatementMember.name} ({viewingStatementMember.role || 'Produção'})</div>
                    {viewingStatementMember.pixKey && <div><strong>Chave PIX:</strong> {viewingStatementMember.pixKey}</div>}
                    <div><strong>Emissão:</strong> {new Date().toLocaleDateString('pt-BR')} às {new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}</div>
                    <div><strong>Situação:</strong> {viewingStatementMember.status === 'Pago' ? 'QUITADO / PAGO' : 'PENDENTE DE QUITAÇÃO'}</div>
                  </div>
                </div>

                {/* Resumo do Colaborador — Cards Uniformes e Alinhados */}
                <div className="statement-summary-banner ssb-v2-grid">
                  <div
                    className={`ssb-item ssb-card-v2 tone-slate ssb-clickable ${statementFilter === 'all' ? 'is-selected' : ''}`}
                    onClick={() => setStatementFilter('all')}
                    title="Ver todas as missões"
                  >
                    <span className="ssb-lbl">Total Missões</span>
                    <strong className="ssb-val">{viewingStatementMember.missionCount}</strong>
                    <small className="ssb-sub">Ver todas</small>
                  </div>

                  <div
                    className={`ssb-item ssb-card-v2 tone-amber ssb-clickable ${statementFilter === 'extra_hours' ? 'is-selected' : ''}`}
                    onClick={() => setStatementFilter('extra_hours')}
                    title="Filtrar apenas missões que geraram horas extras"
                  >
                    <span className="ssb-lbl">⚡ Horas Extras</span>
                    <strong className="ssb-val text-amber">{viewingStatementMember.totalHours}h</strong>
                    <small className="ssb-sub text-amber">{formatBRL(viewingStatementMember.totalOffHoursAmount)}</small>
                  </div>

                  <div
                    className={`ssb-item ssb-card-v2 tone-cyan ssb-clickable ${statementFilter === 'daily' ? 'is-selected' : ''}`}
                    onClick={() => setStatementFilter('daily')}
                    title="Filtrar apenas missões com diárias"
                  >
                    <span className="ssb-lbl">📅 Diárias</span>
                    <strong className="ssb-val text-cyan">{viewingStatementMember.totalTravelDays}d</strong>
                    <small className="ssb-sub text-cyan">{formatBRL(viewingStatementMember.totalDailyAmount)}</small>
                  </div>

                  {viewingStatementMember.totalCustomCount > 0 && (
                    <div
                      className={`ssb-item ssb-card-v2 tone-purple ssb-clickable ${statementFilter === 'custom' ? 'is-selected' : ''}`}
                      onClick={() => setStatementFilter('custom')}
                      title="Filtrar apenas missões com remuneração personalizada/cachê"
                    >
                      <span className="ssb-lbl">🎯 Personalizadas</span>
                      <strong className="ssb-val text-purple">{viewingStatementMember.totalCustomCount}</strong>
                      <small className="ssb-sub text-purple">{formatBRL(viewingStatementMember.totalCustomAmount)}</small>
                    </div>
                  )}

                  {viewingStatementMember.totalAdvancesAmount > 0 && (
                    <div
                      className="ssb-item ssb-card-v2 tone-rose ssb-clickable ssb-advances-card"
                      onClick={() => {
                        setAdvancesModalMember(viewingStatementMember);
                        setAdvancesModalOpen(true);
                      }}
                      title="Clique para gerenciar ou auditar os vales deste colaborador"
                    >
                      <span className="ssb-lbl">🎟️ Vales</span>
                      <strong className="ssb-val text-rose">-{formatBRL(viewingStatementMember.totalAdvancesAmount)}</strong>
                      <small className="ssb-sub text-rose">
                        {viewingStatementMember.advancesCount} {viewingStatementMember.advancesCount === 1 ? 'vale deduzido' : 'vales deduzidos'}
                      </small>
                    </div>
                  )}

                  {(() => {
                    const netVal = viewingStatementMember.netAmount !== undefined
                      ? viewingStatementMember.netAmount
                      : viewingStatementMember.totalAmount;
                    const remVal = viewingStatementMember.status === 'Pago'
                      ? (viewingStatementMember.paidAmount || netVal)
                      : (viewingStatementMember.remainingAmount !== undefined ? viewingStatementMember.remainingAmount : netVal);
                    const isNeg = remVal < 0;
                    const isPaidStmt = viewingStatementMember.status === 'Pago';
                    const toneCls = isPaidStmt || (!isNeg && remVal === 0) ? 'tone-emerald' : isNeg ? 'tone-rose' : 'tone-gold';
                    return (
                      <div className={`ssb-item ssb-card-v2 ssb-total ssb-total-v2 ${toneCls} ${isNeg ? 'is-negative' : ''}`}>
                        <span className="ssb-lbl">
                          {isPaidStmt
                            ? 'Total Quitado'
                            : isNeg
                              ? 'Vale a Compensar'
                              : viewingStatementMember.isCycleOpen
                                ? 'A Receber (Até Agora)'
                                : 'Valor Líquido a Pagar'}
                        </span>
                        <strong className={`ssb-val ${isPaidStmt || (!isNeg && remVal === 0) ? 'text-green' : isNeg ? 'text-rose' : 'text-gold'}`}>
                          {formatBRL(remVal)}
                        </strong>
                        <small className={`ssb-sub ${isNeg ? 'text-rose' : 'text-emerald'}`}>
                          {viewingStatementMember.paidAmount > 0 && !isPaidStmt
                            ? `Pago: ${formatBRL(viewingStatementMember.paidAmount)} / ${formatBRL(netVal)}`
                            : viewingStatementMember.totalAdvancesAmount > 0
                              ? `Bruto ${formatBRL(viewingStatementMember.totalAmount)} • Vale -${formatBRL(viewingStatementMember.totalAdvancesAmount)}`
                              : viewingStatementMember.isCycleOpen
                                ? `Ciclo ${viewingStatementMember.shortPeriodBR} (aberto)`
                                : 'Folha encerrada dia 05'}
                        </small>
                      </div>
                    );
                  })()}
                </div>

                {viewingStatementMember.previousBalanceAmount !== 0 ? (
                  <div className="statement-carryover-banner">
                    <RotateCcw size={16} className={viewingStatementMember.previousBalanceAmount < 0 ? 'text-rose' : 'text-orange'} />
                    <span>
                      <strong>
                        {viewingStatementMember.previousBalanceAmount < 0
                          ? `Saldo Devedor Mês Anterior (${formatBRL(viewingStatementMember.previousBalanceAmount)}):`
                          : `Saldo Pendente do Mês Anterior (+${formatBRL(viewingStatementMember.previousBalanceAmount)}):`}
                      </strong>{' '}
                      {viewingStatementMember.previousBalanceDetail || `Saldo de ${viewingStatementMember.previousBalanceLabel} considerado neste fechamento.`}
                    </span>
                  </div>
                ) : viewingStatementMember.prevMonthIsPaid && viewingStatementMember.isCycleOpen ? (
                  <div
                    className="statement-cleared-banner"
                    style={{ background: 'rgba(16, 185, 129, 0.08)', borderColor: 'rgba(16, 185, 129, 0.28)' }}
                  >
                    <CheckCircle2 size={16} className="text-green" />
                    <span>
                      <strong>Folha Anterior ({viewingStatementMember.previousBalanceLabel}) já quitada:</strong>{' '}
                      Pagamento de <strong>{formatBRL(viewingStatementMember.prevMonthPaidAmount)}</strong> realizado
                      {viewingStatementMember.prevMonthClearedAt ? ` em ${formatDateTimeBR(viewingStatementMember.prevMonthClearedAt)}` : ''}.{' '}
                      Este extrato abaixo mostra apenas a movimentação do ciclo atual em andamento ({viewingStatementMember.shortPeriodBR} • fecha em {viewingStatementMember.closingDateBR}).
                    </span>
                  </div>
                ) : null}

                {viewingStatementMember.status === 'Pago' && (
                  <div className="statement-cleared-banner">
                    <CheckCircle2 size={16} className="text-green" />
                    <span>
                      <strong>Horas Zeradas &amp; Saldo Quitado:</strong> Esta competência ({monthLabel}) foi quitada
                      {viewingStatementMember.clearedAt ? ` em ${formatDateTimeBR(viewingStatementMember.clearedAt)}` : ''} ({formatBRL(viewingStatementMember.paidAmount || viewingStatementMember.netAmount)}).
                    </span>
                  </div>
                )}

                {/* Chave PIX Evidenciada no Extrato do Colaborador */}
                {viewingStatementMember.pixKey ? (
                  <div className="statement-pix-banner">
                    <div className="spb-left">
                      <CreditCard size={18} className="text-cyan" />
                      <div>
                        <span className="spb-label">Chave PIX para Pagamento:</span>
                        <strong className="spb-key">{viewingStatementMember.pixKey}</strong>
                      </div>
                    </div>
                    <button
                      type="button"
                      className={`btn-copy-pix btn-copy-pix-large ${copiedPixMemberId === viewingStatementMember.id ? 'is-copied' : ''}`}
                      onClick={() => handleCopyPix(viewingStatementMember.pixKey, viewingStatementMember.id)}
                      title="Copiar chave PIX"
                    >
                      {copiedPixMemberId === viewingStatementMember.id ? (
                        <>
                          <Check size={14} />
                          <span>Chave Copiada!</span>
                        </>
                      ) : (
                        <>
                          <Copy size={14} />
                          <span>Copiar Chave PIX</span>
                        </>
                      )}
                    </button>
                  </div>
                ) : null}

                {/* Aviso de Horas e Valores Agendados a Cumprir (Não Homologados) */}
                {viewingStatementMember.plannedHours > 0 && (
                  <div className="statement-planned-banner">
                    <Clock size={16} className="text-amber" />
                    <span>
                      <strong>Horas Agendadas Não Homologadas:</strong> Existem <strong>{viewingStatementMember.plannedHours}h extras ({formatBRL(viewingStatementMember.plannedOffHoursAmount)})</strong> previstas em pautas agendadas que ainda não foram realizadas. Elas <strong>NÃO</strong> constam no Total Líquido a pagar e só serão homologadas após a conclusão efetiva das missões.
                    </span>
                  </div>
                )}

                {/* BARRA DE NAVEGAÇÃO / FILTROS DO RAIO-X */}
                <div className="statement-xray-filter-bar">
                  <button
                    type="button"
                    className={`xray-filter-tab ${statementFilter === 'all' ? 'is-active' : ''}`}
                    onClick={() => setStatementFilter('all')}
                  >
                    <FileText size={13} />
                    <span>Todas as Missões ({allMissions.length})</span>
                  </button>
                  <button
                    type="button"
                    className={`xray-filter-tab tab-extras ${statementFilter === 'extra_hours' ? 'is-active' : ''}`}
                    onClick={() => setStatementFilter('extra_hours')}
                  >
                    <Zap size={13} className="text-amber" />
                    <span>🔥 Geraram Horas Extras ({missionsWithExtras.length})</span>
                  </button>
                  <button
                    type="button"
                    className={`xray-filter-tab tab-daily ${statementFilter === 'daily' ? 'is-active' : ''}`}
                    onClick={() => setStatementFilter('daily')}
                  >
                    <Calendar size={13} className="text-cyan" />
                    <span>📅 Geraram Diárias ({missionsWithDaily.length})</span>
                  </button>
                  <button
                    type="button"
                    className={`xray-filter-tab tab-custom ${statementFilter === 'custom' ? 'is-active' : ''}`}
                    onClick={() => setStatementFilter('custom')}
                  >
                    <Sparkles size={13} className="text-purple" />
                    <span>🎯 Personalizadas ({missionsWithCustom.length})</span>
                  </button>
                  <button
                    type="button"
                    className={`xray-filter-tab tab-commercial ${statementFilter === 'commercial' ? 'is-active' : ''}`}
                    onClick={() => setStatementFilter('commercial')}
                  >
                    <CheckCircle2 size={13} className="text-green" />
                    <span>🟢 Expediente Normal (0h) ({missionsCommercial.length})</span>
                  </button>
                  {missionsScheduled.length > 0 && (
                    <button
                      type="button"
                      className={`xray-filter-tab tab-scheduled ${statementFilter === 'scheduled' ? 'is-active' : ''}`}
                      onClick={() => setStatementFilter('scheduled')}
                    >
                      <Clock size={13} />
                      <span>⏳ Agendadas ({missionsScheduled.length})</span>
                    </button>
                  )}
                </div>

                {/* Banner de Contexto do Filtro de Raio-X */}
                {statementFilter === 'extra_hours' && (
                  <div className="xray-banner-context extras">
                    <Zap size={16} className="text-amber" />
                    <div>
                      <strong>Raio-X de Missões com Hora Extra ({missionsWithExtras.length} {missionsWithExtras.length === 1 ? 'missão' : 'missões'}):</strong>
                      <span> Exibindo detalhadamente todas as missões que geraram horas extras (saída antes das 08h, retorno após as 18h, trabalho aos fins de semana ou adicionais de pauta autorizados pela gestão).</span>
                    </div>
                  </div>
                )}

                {statementFilter === 'daily' && (
                  <div className="xray-banner-context daily">
                    <Calendar size={16} className="text-cyan" />
                    <div>
                      <strong>Raio-X de Missões com Diária ({missionsWithDaily.length} {missionsWithDaily.length === 1 ? 'missão' : 'missões'}):</strong>
                      <span> Exibindo viagens e pautas de campo remuneradas pela modalidade diária integral.</span>
                    </div>
                  </div>
                )}

                {statementFilter === 'custom' && (
                  <div className="xray-banner-context custom" style={{ borderLeft: '3px solid #a855f7', background: 'rgba(168, 85, 247, 0.1)', display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 14px', borderRadius: '8px' }}>
                    <Sparkles size={16} className="text-purple" />
                    <div>
                      <strong>Raio-X de Remunerações Personalizadas ({missionsWithCustom.length} {missionsWithCustom.length === 1 ? 'missão' : 'missões'}):</strong>
                      <span> Exibindo missões com cachê fixo ou remuneração acordada especificamente para este colaborador.</span>
                    </div>
                  </div>
                )}

                {statementFilter === 'scheduled' && (
                  <div className="xray-banner-context scheduled" style={{ borderLeft: '3px solid #38bdf8', background: 'rgba(56, 189, 248, 0.1)', display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 14px', borderRadius: '8px' }}>
                    <Clock size={16} className="text-cyan" />
                    <div>
                      <strong>Raio-X de Missões Agendadas / Não Homologadas ({missionsScheduled.length} {missionsScheduled.length === 1 ? 'missão' : 'missões'}):</strong>
                      <span> Exibindo pautas agendadas que ainda não foram finalizadas. As horas extras destas missões são estimativas e só serão homologadas para pagamento após a conclusão do serviço em campo.</span>
                    </div>
                  </div>
                )}

                {/* Lista Detalhada de Missões com Raio-X */}
                <div className="statement-missions-list">
                  {displayedMissions.length === 0 ? (
                    <div className="statement-empty-xray">
                      <Zap size={32} className="empty-xray-icon text-amber" />
                      <strong>Nenhuma missão encontrada para este filtro.</strong>
                      <p>
                        {statementFilter === 'extra_hours'
                          ? 'Este colaborador não possui missões que geraram horas extras neste mês. Todas as missões registradas ocorreram dentro do expediente comercial normal (08h às 18h).'
                          : statementFilter === 'daily'
                            ? 'Nenhuma missão de viagem ou na modalidade diária registrada para este colaborador neste mês.'
                            : statementFilter === 'commercial'
                              ? 'Todas as missões realizadas neste mês geraram horas extras ou foram por diária.'
                              : statementFilter === 'scheduled'
                                ? 'Este colaborador não possui missões agendadas pendentes de realização neste mês.'
                                : 'Nenhuma missão registrada para este colaborador neste mês.'}
                      </p>
                    </div>
                  ) : (
                    displayedMissions.map((item) => {
                      const isCustom = item.remunerationType === 'custom';
                      const isDaily = item.remunerationType === 'daily';
                      const hasExtra = item.remunerationType === 'off_hours' && (item.offHoursWorked > 0 || (item.extraHoursApproved || 0) > 0);
                      const totalExtraHours = (item.offHoursWorked || 0) + (item.extraHoursApproved || 0);

                      return (
                        <div
                          key={item.id}
                          className={`statement-item-row ${!item.isCompleted ? 'row-scheduled-pending' : ''} ${hasExtra ? 'row-has-extras' : ''} ${isDaily ? 'row-has-daily' : ''} ${isCustom ? 'row-has-custom' : ''}`}
                        >
                          <div className="sir-left">
                            <div className="sir-code-date">
                              <span
                                className="sir-code sir-clickable"
                                onClick={() => handleOpenMissionDetail(item)}
                                title="🔍 Clique para ver os detalhes completos desta missão"
                                role="button"
                                tabIndex={0}
                              >
                                {item.code}
                                <ExternalLink size={10} className="sir-link-icon" />
                              </span>
                              <span className="sir-date">
                                <Calendar size={12} /> {formatDateBR(item.date)}
                                {item.isMultiDay && item.endDate && ` a ${formatDateBR(item.endDate)}`}
                              </span>

                              {/* Badge de Homologação de Missão Concluída vs. Agendada */}
                              {item.isCompleted ? (
                                <span className="sir-badge-homologated">
                                  ✅ Concluída (Homologada)
                                </span>
                              ) : (
                                <span className="sir-badge-unhomologated">
                                  ⏳ Agendada (Aguardando Realização)
                                </span>
                              )}

                              {item._cycleOrigin === 'closing_window_day5' && (
                                <span className="sir-badge-cycle-window" title="Missão executada entre dias 01 e 05 e agrupada no fechamento do mês anterior">
                                  📆 Janela Dia 05
                                </span>
                              )}
                              {item._cycleOrigin === 'post_closure_day5' && (
                                <span className="sir-badge-post-closure" title="Missão do dia 05 realizada após a quitação da folha anterior — incluída como Saldo do Mês Anterior">
                                  ↩️ Saldo Mês Ant. (Dia 05)
                                </span>
                              )}

                              {isCustom ? (
                                <span className="sir-badge-custom" style={{ background: 'rgba(168, 85, 247, 0.15)', color: '#c084fc', border: '1px solid rgba(168, 85, 247, 0.3)', padding: '2px 8px', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 700 }}>
                                  🎯 Personalizada (Cachê)
                                </span>
                              ) : isDaily ? (
                                <span className="sir-badge-multiday">
                                  📅 Diária {item.isMultiDay ? `Viagem (${item.daysCount}d)` : 'Campo (1d)'}
                                </span>
                              ) : item.isOnlyEditor ? (
                                <span className="sir-badge-hours" style={{ background: 'rgba(56, 189, 248, 0.12)', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.35)', padding: '2px 8px', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 700 }} title="Editores na pós-produção não recebem horas extras">
                                  🎬 Pós-Produção (Sem Horas Extras)
                                </span>
                              ) : hasExtra ? (
                                <span className={`sir-badge-hours ${item.isCompleted ? 'sir-badge-offhours' : 'sir-badge-offhours-planned'}`} title={item.isCompleted ? "Horas extras homologadas no banco de horas" : "Horas extras previstas"}>
                                  ⏱️ +{totalExtraHours}h Extras {item.isCompleted ? '' : '(A Cumprir)'}
                                </span>
                              ) : (
                                <span className="sir-badge-hours sir-badge-inhours" title="Missão realizada 100% dentro do expediente comercial normal">
                                  🟢 Expediente Comercial (0h extra)
                                </span>
                              )}
                            </div>

                            <strong
                              className="sir-desc sir-clickable"
                              onClick={() => handleOpenMissionDetail(item)}
                              title="🔍 Clique para ver os detalhes completos desta missão"
                              role="button"
                              tabIndex={0}
                            >
                              {item.description}
                            </strong>
                            <span className="sir-loc">{item.locationName}</span>

                            {/* RAIO-X EXPLICATIVO DA MISSÃO */}
                            {item.isOnlyEditor && !isCustom && (!isDaily || item.itemAmount === 0) ? (
                              <div className="sir-xray-box" style={{ borderLeft: '3px solid #38bdf8', background: 'rgba(56, 189, 248, 0.08)', padding: '8px 12px', borderRadius: '6px', marginTop: '6px' }}>
                                <div className="sxb-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                  <div className="sxb-title" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    <Briefcase size={13} className="text-cyan" />
                                    <span>Raio-X de Pós-Produção:</span>
                                    <strong style={{ color: '#38bdf8' }}>Pós-Produção em Base / Estúdio</strong>
                                  </div>
                                  <strong className="sxb-amount" style={{ color: '#94a3b8' }}>R$ 0,00</strong>
                                </div>
                                <div className="sxb-body" style={{ marginTop: '4px', fontSize: '0.78rem', color: '#cbd5e1' }}>
                                  <div className="sxb-line">
                                    <span>Conforme as diretrizes oficiais da MegaFilmes, diárias de viagem e horas extras são destinadas estritamente à equipe que atua presencialmente em campo / viagem. Os editores que atuam na pós-produção na base não recebem diárias nem horas extras de campo.</span>
                                  </div>
                                </div>
                              </div>
                            ) : isCustom ? (
                              <div className="sir-xray-box xray-custom-box" style={{ borderLeft: '3px solid #a855f7', background: 'rgba(168, 85, 247, 0.08)', padding: '8px 12px', borderRadius: '6px', marginTop: '6px' }}>
                                <div className="sxb-header" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                  <div className="sxb-title" style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                    <Sparkles size={13} style={{ color: '#c084fc' }} />
                                    <span>Raio-X de Remuneração:</span>
                                    <strong style={{ color: '#c084fc' }}>Personalizada (Cachê / Valor Acordado)</strong>
                                  </div>
                                  <strong className="sxb-amount text-gold">+{formatBRL(item.itemAmount)}</strong>
                                </div>
                                <div className="sxb-body" style={{ marginTop: '4px', fontSize: '0.78rem', color: '#cbd5e1' }}>
                                  <div className="sxb-line">
                                    <span>Remuneração direta acordada para este colaborador nesta missão.</span>
                                  </div>
                                  <div className="sxb-calc" style={{ marginTop: '2px', color: '#94a3b8' }}>
                                    {item.formulaText || `Cálculo: Valor fixo da pauta = ${formatBRL(item.itemAmount)}`}
                                  </div>
                                </div>
                              </div>
                            ) : hasExtra ? (
                              <div className="sir-xray-box xray-extra-box">
                                <div className="sxb-header">
                                  <div className="sxb-title">
                                    <Zap size={13} className="text-amber" />
                                    <span>Raio-X da Hora Extra:</span>
                                    <strong className="text-amber">+{totalExtraHours}h extras geradas</strong>
                                  </div>
                                  <strong className="sxb-amount text-gold">+{formatBRL(item.itemAmount)}</strong>
                                </div>
                                <div className="sxb-body">
                                  {item.offHoursWorked > 0 && (
                                    <div className="sxb-line">
                                      <Clock size={11} className="text-amber" />
                                      <span>
                                        <strong>{item.offHoursWorked}h</strong> fora do expediente normal{' '}
                                        {String(item.date || '').slice(0, 10) >= '2027-01-01'
                                          ? '(seg-sex 08h-18h • sáb/dom 100% extra — EC 141/2026)'
                                          : '(seg-sex 08h-18h / sáb 08h-12h)'}.
                                        {item.offHoursInfo?.hasSundayBonus
                                          ? <> 🎁 <strong>Benefício Domingo MegaFilmes</strong> (+1h pré +1h pós: <strong>{item.offHoursInfo.sundayCountedStart}–{item.offHoursInfo.sundayCountedEnd}</strong>).</>
                                          : <> Saída às <strong>{item.departureTime}</strong> e retorno às <strong>{item.returnTimeEstimated}</strong>.</>}
                                      </span>
                                    </div>
                                  )}
                                  {item.extraHoursApproved > 0 && (
                                    <div className="sxb-line">
                                      <Sparkles size={11} className="text-gold" />
                                      <span>
                                        <strong>+{item.extraHoursApproved}h</strong> extras adicionais autorizadas pela gestão na pauta.
                                      </span>
                                    </div>
                                  )}
                                  <div className="sxb-calc">
                                    {item.formulaText ? (
                                      <span>{item.formulaText} {item.isCustomRate ? '(com taxa personalizada na pauta)' : ''}</span>
                                    ) : (
                                      <span>Cálculo: {totalExtraHours}h × {formatBRL(item.effectiveHourlyRate)}/h = <strong>{formatBRL(item.itemAmount)}</strong></span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            ) : isDaily ? (
                              <div className="sir-xray-box xray-daily-box">
                                <div className="sxb-header">
                                  <div className="sxb-title">
                                    <Calendar size={13} className="text-cyan" />
                                    <span>Raio-X da Diária:</span>
                                    <strong className="text-cyan">{item.daysCount} diária(s) de viagem/campo</strong>
                                  </div>
                                  <strong className="sxb-amount text-cyan">+{formatBRL(item.itemAmount)}</strong>
                                </div>
                                <div className="sxb-body">
                                  <div className="sxb-line">
                                    <Compass size={11} className="text-cyan" />
                                    <span>
                                      Deslocamento de <strong>{formatDateBR(item.date)}</strong> {item.isMultiDay && item.endDate ? `até ${formatDateBR(item.endDate)}` : ''} ({item.daysCount} {item.daysCount === 1 ? 'dia integral' : 'dias integrais'}).
                                    </span>
                                  </div>
                                  <div className="sxb-calc">
                                    Cálculo: {item.daysCount} d × {formatBRL(item.effectiveDailyRate)}/dia {item.isCustomRate ? '(Taxa personalizada na pauta)' : '(Padrão)'} = <strong>{formatBRL(item.itemAmount)}</strong>
                                  </div>
                                </div>
                              </div>
                            ) : (
                              <div className="sir-xray-box xray-normal-box">
                                <div className="sxb-line">
                                  <CheckCircle2 size={11} className="text-green" />
                                  <span>Missão das <strong>{item.departureTime}</strong> às <strong>{item.returnTimeEstimated}</strong> realizada 100% no horário comercial. <strong>Não gerou horas extras.</strong></span>
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="sir-right">
                            <span className="sir-role">{item.roleInMission}</span>
                            {item.isCompleted ? (
                              <strong className={`sir-amount ${item.itemAmount > 0 ? 'text-gold' : 'text-muted'}`}>
                                {formatBRL(item.itemAmount)}
                              </strong>
                            ) : (
                              <div className="sir-amount-scheduled-wrap">
                                <strong className="sir-amount text-muted">
                                  R$ 0,00
                                </strong>
                                <small className="sir-amount-planned-hint">
                                  Previsto: {formatBRL(item.itemAmount)}
                                </small>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>

                {/* Seção de Vales e Adiantamentos Salariais do Mês */}
                {viewingStatementMember.totalAdvancesAmount > 0 && (
                  <div className="statement-advances-section" style={{ marginTop: 20 }}>
                    <div className="sas-header" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <Receipt size={16} className="text-rose" />
                        <strong style={{ fontSize: '0.95rem' }}>Vales e Adiantamentos Salariais Concedidos no Mês ({viewingStatementMember.advancesCount})</strong>
                      </div>
                      <span className="text-rose" style={{ fontWeight: 800, fontSize: '0.95rem' }}>
                        Total Deduzido: -{formatBRL(viewingStatementMember.totalAdvancesAmount)}
                      </span>
                    </div>

                    <div className="statement-advances-table-wrap">
                      <table className="statement-advances-table">
                        <thead>
                          <tr>
                            <th>Data</th>
                            <th>Valor</th>
                            <th>Forma de Pgto</th>
                            <th>Motivo / Justificativa</th>
                            <th>Autorizado Por</th>
                          </tr>
                        </thead>
                        <tbody>
                          {viewingStatementMember.advances.map((adv) => (
                            <tr key={adv.id}>
                              <td>{formatDateBR(adv.date)}</td>
                              <td className="text-rose" style={{ fontWeight: 700 }}>-{formatBRL(adv.amount)}</td>
                              <td>{adv.paymentMethod || 'PIX'}</td>
                              <td>{adv.reason || 'Adiantamento salarial'}</td>
                              <td>{adv.authorizedBy || 'Gestão'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    {/* Resumo Consolidado de Créditos e Débitos */}
                    <div className="statement-totals-reconciliation" style={{
                      marginTop: 12,
                      padding: '12px 16px',
                      background: 'rgba(255,255,255,0.03)',
                      borderRadius: 8,
                      border: '1px solid rgba(255,255,255,0.08)',
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center'
                    }}>
                      <div>
                        <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>Total de Créditos (Bruto): </span>
                        <strong style={{ color: '#fbbf24' }}>{formatBRL(viewingStatementMember.totalAmount)}</strong>
                        <span style={{ margin: '0 8px', color: '#64748b' }}>•</span>
                        <span style={{ fontSize: '0.8rem', color: '#94a3b8' }}>Vales Concedidos: </span>
                        <strong className="text-rose">-{formatBRL(viewingStatementMember.totalAdvancesAmount)}</strong>
                      </div>
                      <div>
                        <span style={{ fontSize: '0.85rem', color: '#e2e8f0', marginRight: 8 }}>
                          {(viewingStatementMember.netAmount || 0) < 0 ? 'Saldo Devedor (A Compensar):' : 'Saldo Líquido Final:'}
                        </span>
                        <strong
                          style={{
                            fontSize: '1.1rem',
                            whiteSpace: 'nowrap',
                            color: (viewingStatementMember.netAmount || 0) < 0 ? '#fb7185' : '#4ade80',
                          }}
                        >
                          {formatBRL(viewingStatementMember.netAmount)}
                        </strong>
                      </div>
                    </div>
                  </div>
                )}

                {/* Rodapé Oficial Timbrado para Impressão com Linhas de Assinatura (visível apenas na impressão) */}
                <div className="statement-print-footer">
                  <div className="spf-sign-col">
                    <div className="spf-sign-line" />
                    <strong>{viewingStatementMember.name}</strong>
                    <span>Colaborador • {viewingStatementMember.role || 'Produção'}</span>
                  </div>
                  <div className="spf-sign-col">
                    <div className="spf-sign-line" />
                    <strong>Diretoria Executiva / Gestão</strong>
                    <span>Mega Filmes &amp; Fotografia</span>
                  </div>
                </div>

                {/* Rodapé do Modal com Ações */}
                <div className="modal-footer statement-footer no-print" style={{ marginTop: 16 }}>
                  <button
                    type="button"
                    className={`btn-clear-hours-modal ${viewingStatementMember.status === 'Pago' ? 'is-cleared' : ''}`}
                    onClick={() => {
                      const target = viewingStatementMember;
                      setViewingStatementMember(null);
                      openPaymentModal(target);
                    }}
                  >
                    {viewingStatementMember.status === 'Pago' ? (
                      <>
                        <CheckCircle2 size={15} />
                        <span>Pagamentos / Reabrir</span>
                      </>
                    ) : (
                      <>
                        <DollarSign size={15} />
                        <span>Pagar Colaborador</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    className="btn-secondary btn-statement-print cs-btn-detalhes-fin"
                    onClick={() => setOfficialStatementMember(viewingStatementMember)}
                    title="Abrir detalhamento financeiro oficial com termo timbrado, PDF e WhatsApp"
                  >
                    <FileText size={15} />
                    <span>Detalhamento Financeiro</span>
                  </button>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={() => handleShareWhatsApp(viewingStatementMember)}
                  >
                    <MessageCircle size={15} /> Enviar no WhatsApp
                  </button>
                  <button
                    type="button"
                    className="btn-primary"
                    onClick={() => setViewingStatementMember(null)}
                  >
                    Fechar Raio-X
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal de Detalhes da Missão acionado pelo Raio-X */}
      {selectedMissionForDetail && (
        <MissionDetailModal
          isOpen={Boolean(selectedMissionForDetail)}
          mission={selectedMissionForDetail}
          missions={missions}
          vehicles={vehicles}
          members={members}
          baseLocation={baseLocation}
          userRole="admin"
          onClose={() => setSelectedMissionForDetail(null)}
          onEditMission={(m) => {
            setSelectedMissionForDetail(null);
            if (onEditMission) onEditMission(m);
          }}
        />
      )}

      {/* Modal de Lançamento e Gestão de Vales e Adiantamentos Salariais (FIN-05) */}
      {advancesModalOpen && (
        <SalaryAdvancesModal
          isOpen={true}
          member={advancesModalMember}
          members={members}
          monthKey={selectedMonth}
          monthLabel={monthLabel}
          grossAmount={advancesModalMember?.totalAmount || 0}
          advances={advancesModalMember ? (advancesMap[String(advancesModalMember.id)] || advancesMap[advancesModalMember.id] || []) : []}
          advancesMap={advancesMap}
          currentUser={currentUser}
          onClose={() => {
            setAdvancesModalMember(null);
            setAdvancesModalOpen(false);
          }}
          onRefresh={() => {
            loadAdvances();
          }}
          onAdvancesChanged={() => {
            loadAdvances();
          }}
        />
      )}

      {/* Modal Oficial de Detalhamento & Fechamento Financeiro Timbrado (A4 / PDF / WhatsApp) */}
      {officialStatementData && (
        <FinancialOfficialStatementModal
          collaborator={officialStatementData.collaborator}
          monthKey={officialStatementData.monthKey}
          monthLabel={officialStatementData.monthLabel}
          financialSummary={officialStatementData.financialSummary}
          financialEntries={officialStatementData.financialEntries}
          statementMissions={officialStatementData.statementMissions}
          autoAction={officialAutoAction}
          currentUser={currentUser}
          onClose={() => {
            setOfficialStatementMember(null);
            setOfficialAutoAction(null);
          }}
        />
      )}

      {/* Modal Oficial de Fechamento Consolidado da Folha Timbrado (A4 / PDF / WhatsApp) */}
      {isPayrollOfficialModalOpen && (
        <PayrollOfficialStatementModal
          monthKey={selectedMonth}
          monthLabel={monthLabel}
          summaryTotals={summaryTotals}
          memberPayouts={memberPayouts}
          currentUser={currentUser}
          onClose={() => setIsPayrollOfficialModalOpen(false)}
        />
      )}

      {/* Modal de Histórico Geral de Pagamentos (Diretoria) */}
      <PaymentHistoryModal
        isOpen={isPaymentHistoryOpen}
        mode="admin"
        initialMonth="all"
        onClose={() => setIsPaymentHistoryOpen(false)}
        onPaymentCancelled={(monthKey, memberId, updatedClosure) => {
          if (monthKey === selectedMonth && updatedClosure) {
            setClosures((prev) => ({
              ...prev,
              [memberId]: updatedClosure,
            }));
          }
          if (updatedClosure) {
            setClosuresByMonth((prev) => ({
              ...prev,
              [monthKey]: { ...(prev[monthKey] || {}), [memberId]: updatedClosure },
            }));
          }
        }}
      />

      {/* Modal de Pagamento ao Colaborador (Total ou Parcial com Saldo Remanescente + Proteção Mês Anterior) */}
      {payingMember && (() => {
        const prevKeyForModal = shiftFinancialMonthKey(selectedMonth, -1);
        const prevLabelForModal = payingMember.previousBalanceLabel || formatFinancialMonthLabel(prevKeyForModal);
        const unpaidPrevForModal = Number((payingMember.unpaidPrevMonthAmount || 0).toFixed(2));
        const hasPrevUnpaidModal = unpaidPrevForModal > 0.01 && prevKeyForModal >= PAYROLL_CARRYOVER_START_MONTH;
        const isPrevOnlyScope = hasPrevUnpaidModal && paymentScopeInput === 'prev_only';

        const netTotal = Number((payingMember.netAmount ?? payingMember.totalAmount ?? 0).toFixed(2));
        const currentCycleOnlyNet = Number((netTotal - (hasPrevUnpaidModal ? unpaidPrevForModal : 0)).toFixed(2));
        const paidSoFar = Number((payingMember.paidAmount || 0).toFixed(2));
        const remBeforeAll = payingMember.status === 'Pago' ? 0 : Math.max(0, Number((netTotal - paidSoFar).toFixed(2)));
        const remBefore = isPrevOnlyScope ? unpaidPrevForModal : remBeforeAll;
        const typedVal = Number(String(paymentAmountInput || '').replace(',', '.')) || 0;
        const remAfter = Math.max(0, Number((remBefore - typedVal).toFixed(2)));
        const willSettleFull = typedVal > 0 && remAfter <= 0.01;
        const rawPaymentsList = Array.isArray(payingMember.payments) ? payingMember.payments : [];
        const paymentsList = rawPaymentsList.length > 0
          ? rawPaymentsList
          : (paidSoFar > 0
            ? [{
              id: `legacy-${selectedMonth}-${payingMember.id}`,
              amount: paidSoFar,
              method: 'PIX',
              paidAt: payingMember.paidAt || payingMember.clearedAt || null,
              note: 'Quitação registrada na competência',
              isLegacyRow: true,
            }]
            : []);

        return (
          <div className="modal-overlay" style={{ zIndex: 1300 }}>
            <div className="pmc-pay-modal" onClick={(e) => e.stopPropagation()}>
              <div className="pmc-pay-header">
                <div>
                  <span className="pmc-pay-eyebrow">
                    PAGAMENTO DE COLABORADOR • {isPrevOnlyScope ? prevLabelForModal.toUpperCase() : monthLabel.toUpperCase()}
                  </span>
                  <h3>💰 Pagar {payingMember.name}</h3>
                </div>
                <button type="button" className="pmc-pay-close" onClick={() => setPayingMemberId(null)}>
                  <X size={18} />
                </button>
              </div>

              {hasPrevUnpaidModal && (
                <div
                  style={{
                    marginBottom: '12px',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    background: 'rgba(245, 158, 11, 0.10)',
                    border: '1px solid rgba(245, 158, 11, 0.35)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                  }}
                >
                  <div style={{ fontSize: '0.78rem', color: '#fde68a', fontWeight: 700 }}>
                    📅 Qual competência você está pagando agora?
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: '6px' }}>
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentScopeInput('prev_only');
                        setPaymentAmountInput(unpaidPrevForModal.toFixed(2));
                      }}
                      style={{
                        textAlign: 'left',
                        padding: '8px 10px',
                        borderRadius: '8px',
                        cursor: 'pointer',
                        border: isPrevOnlyScope ? '1.5px solid #10b981' : '1px solid rgba(148, 163, 184, 0.25)',
                        background: isPrevOnlyScope ? 'rgba(16, 185, 129, 0.15)' : 'rgba(15, 23, 42, 0.55)',
                        color: '#f8fafc',
                        fontSize: '0.78rem',
                      }}
                    >
                      <strong style={{ display: 'block', color: isPrevOnlyScope ? '#34d399' : '#e2e8f0' }}>
                        ✅ Somente {prevLabelForModal} — Folha fechada dia 05 ({formatBRL(unpaidPrevForModal)})
                      </strong>
                      <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                        Quita apenas {prevLabelForModal} e mantém {monthLabel} ({payingMember.shortPeriodBR}) em andamento sem zerar!
                      </span>
                    </button>

                    {remBeforeAll > unpaidPrevForModal + 0.01 && (
                      <button
                        type="button"
                        onClick={() => {
                          setPaymentScopeInput('full_fifo');
                          setPaymentAmountInput(remBeforeAll.toFixed(2));
                        }}
                        style={{
                          textAlign: 'left',
                          padding: '8px 10px',
                          borderRadius: '8px',
                          cursor: 'pointer',
                          border: !isPrevOnlyScope ? '1.5px solid #38bdf8' : '1px solid rgba(148, 163, 184, 0.25)',
                          background: !isPrevOnlyScope ? 'rgba(56, 189, 248, 0.14)' : 'rgba(15, 23, 42, 0.55)',
                          color: '#f8fafc',
                          fontSize: '0.78rem',
                        }}
                      >
                        <strong style={{ display: 'block', color: !isPrevOnlyScope ? '#7dd3fc' : '#e2e8f0' }}>
                          💳 Tudo ({prevLabelForModal}: {formatBRL(unpaidPrevForModal)} + {monthLabel}: {formatBRL(Math.max(0, currentCycleOnlyNet - paidSoFar))})
                        </strong>
                        <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                          Quita {prevLabelForModal} primeiro e abate o restante como adiantamento em {monthLabel}.
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {selectedCycleStatus.isCycleOpen && !hasPrevUnpaidModal && (
                <div
                  style={{
                    marginBottom: '12px',
                    padding: '9px 12px',
                    borderRadius: '9px',
                    background: 'rgba(56, 189, 248, 0.09)',
                    border: '1px solid rgba(56, 189, 248, 0.28)',
                    fontSize: '0.75rem',
                    color: '#bae6fd',
                    lineHeight: 1.4,
                  }}
                >
                  🟢 <strong>Ciclo de {monthLabel} em andamento ({selectedCycleStatus.shortPeriodBR}):</strong> esta folha só encerra em{' '}
                  <strong>{selectedCycleStatus.closingDateBR}</strong>. Para adiantamentos durante o mês, prefira usar <strong>+ Vale</strong>.
                  {payingMember.prevMonthIsPaid && (
                    <span> A folha anterior ({prevLabelForModal}) já consta como <strong>✅ Quitada ({formatBRL(payingMember.prevMonthPaidAmount)})</strong>.</span>
                  )}
                </div>
              )}

              <div className="pmc-pay-summary-grid">
                <div className="pmc-pay-stat">
                  <span>{isPrevOnlyScope ? `Líquido (${prevLabelForModal})` : 'Líquido Apurado'}</span>
                  <strong>{formatBRL(isPrevOnlyScope ? unpaidPrevForModal : netTotal)}</strong>
                </div>
                <div className="pmc-pay-stat is-emerald">
                  <span>Já Pago</span>
                  <strong>{formatBRL(isPrevOnlyScope ? 0 : paidSoFar)}</strong>
                </div>
                <div className="pmc-pay-stat is-gold">
                  <span>Saldo a Pagar</span>
                  <strong>{formatBRL(remBefore)}</strong>
                </div>
              </div>

              {payingMember.status !== 'Pago' && remBefore > 0 ? (
                <form onSubmit={handleSubmitPayment} className="pmc-pay-form">
                  <div className="pmc-pay-quick-row">
                    <button
                      type="button"
                      className={`pmc-pay-quick-btn ${Math.abs(typedVal - remBefore) < 0.01 ? 'active' : ''}`}
                      onClick={() => setPaymentAmountInput(remBefore.toFixed(2))}
                    >
                      ✅ Pagamento Total ({formatBRL(remBefore)})
                    </button>
                    <button
                      type="button"
                      className={`pmc-pay-quick-btn ${typedVal > 0 && typedVal < remBefore - 0.01 ? 'active' : ''}`}
                      onClick={() => setPaymentAmountInput((remBefore / 2).toFixed(2))}
                    >
                      💠 Metade ({formatBRL(remBefore / 2)})
                    </button>
                  </div>

                  <div className="pmc-pay-inputs-row">
                    <div className="pmc-pay-field">
                      <label>Valor do Pagamento (R$)</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.01"
                        required
                        value={paymentAmountInput}
                        onChange={(e) => setPaymentAmountInput(e.target.value)}
                        placeholder="0,00"
                      />
                    </div>
                    <div className="pmc-pay-field">
                      <label>Forma de Pagamento</label>
                      <select
                        value={paymentMethodInput}
                        onChange={(e) => setPaymentMethodInput(e.target.value)}
                      >
                        <option value="PIX">PIX</option>
                        <option value="Dinheiro">Dinheiro</option>
                        <option value="Transferência">Transferência</option>
                      </select>
                    </div>
                  </div>

                  <div className="pmc-pay-field">
                    <label>Observação / Comprovante (opcional)</label>
                    <input
                      type="text"
                      value={paymentNoteInput}
                      onChange={(e) => setPaymentNoteInput(e.target.value)}
                      placeholder={isPrevOnlyScope ? `Ex.: Quitação folha ${prevLabelForModal} via PIX...` : 'Ex.: Pagamento via PIX...'}
                    />
                  </div>

                  {typedVal > 0 && (
                    <div className={`pmc-pay-preview ${willSettleFull ? 'is-full' : 'is-partial'}`}>
                      {isPrevOnlyScope ? (
                        willSettleFull ? (
                          <span>
                            ✅ <strong>Quitação de {prevLabelForModal}:</strong> o saldo de <strong>{prevLabelForModal}</strong> será quitado e{' '}
                            <strong>{monthLabel}</strong> continuará em apuração normal!
                          </span>
                        ) : (
                          <span>
                            💠 <strong>Parcial de {prevLabelForModal}:</strong> após registrar <strong>{formatBRL(typedVal)}</strong>, restará{' '}
                            <strong>{formatBRL(remAfter)}</strong> referente a {prevLabelForModal}.
                          </span>
                        )
                      ) : willSettleFull ? (
                        <span>
                          ✅ <strong>Pagamento Total:</strong>{' '}
                          {selectedCycleStatus.isCycleOpen
                            ? `o saldo acumulado até hoje será abatido (novas missões até ${selectedCycleStatus.closingDateBR} somarão normalmente).`
                            : `o saldo desta competência de ${payingMember.name} será quitado!`}
                        </span>
                      ) : (
                        <span>
                          💠 <strong>Pagamento Parcial:</strong> após registrar <strong>{formatBRL(typedVal)}</strong>, restará{' '}
                          <strong>{formatBRL(remAfter)}</strong> de saldo para o colaborador.
                        </span>
                      )}
                    </div>
                  )}

                  <div className="pmc-pay-actions">
                    <button type="button" className="btn-secondary" onClick={() => setPayingMemberId(null)}>
                      Cancelar
                    </button>
                    <button type="submit" className="btn-primary pmc-pay-submit" disabled={isSubmittingPayment || typedVal <= 0}>
                      <DollarSign size={15} />
                      <span>
                        {isSubmittingPayment
                          ? 'Registrando...'
                          : isPrevOnlyScope && willSettleFull
                            ? `Quitar ${prevLabelForModal} (${formatBRL(typedVal)})`
                            : willSettleFull
                              ? `Confirmar Pagamento (${formatBRL(typedVal)})`
                              : `Registrar Parcial (${formatBRL(typedVal)})`}
                      </span>
                    </button>
                  </div>
                </form>
              ) : payingMember.status === 'Pago' ? (
                <div className="pmc-pay-settled-box">
                  <div>
                    <strong>✅ Saldo totalmente quitado!</strong>
                    <p>Todos os valores desta competência foram pagos ({formatBRL(paidSoFar || netTotal)}).</p>
                  </div>
                  <button
                    type="button"
                    className="btn-secondary"
                    onClick={async () => {
                      await handleClearMemberHours(payingMember);
                    }}
                  >
                    <RotateCcw size={14} /> Reabrir Saldo
                  </button>
                </div>
              ) : (
                <div
                  className="pmc-pay-settled-box"
                  style={{ background: 'rgba(15, 23, 42, 0.6)', borderColor: 'rgba(148, 163, 184, 0.25)' }}
                >
                  <div>
                    <strong>🟢 Nenhum saldo líquido a pagar neste momento</strong>
                    <p style={{ marginTop: 4 }}>
                      {payingMember.totalAdvancesAmount > 0 && payingMember.currentMonthGross > 0
                        ? `Os ganhos acumulados até agora (${formatBRL(payingMember.currentMonthGross)}) já foram compensados por vales/adiantamentos (-${formatBRL(payingMember.totalAdvancesAmount)}).`
                        : `Ainda não há valores líquidos pendentes para pagamento nesta competência (${selectedCycleStatus.shortPeriodBR}).`}
                    </p>
                  </div>
                </div>
              )}

              {/* Histórico de Pagamentos Registrados no Mês */}
              <div className="pmc-pay-history">
                <div className="pmc-pay-history-title">
                  <span>Pagamentos Registrados ({paymentsList.length})</span>
                  {payingMember.pixKey && (
                    <span className="pmc-pay-pix-chip">🔑 PIX: {payingMember.pixKey}</span>
                  )}
                </div>
                {paymentsList.length === 0 ? (
                  <p className="pmc-pay-empty">Nenhum pagamento registrado nesta competência ainda.</p>
                ) : (
                  <div className="pmc-pay-history-list">
                    {paymentsList.map((pmt) => (
                      <div key={pmt.id} className="pmc-pay-history-item">
                        <div>
                          <strong>{formatBRL(pmt.amount)}</strong>
                          <span className="pmc-pay-method-tag">{pmt.method || 'PIX'}</span>
                          <small>
                            {pmt.paidAt ? formatDateTimeBR(pmt.paidAt) : ''}
                            {pmt.note ? ` • ${pmt.note}` : ''}
                          </small>
                        </div>
                        {pmt.isLegacyRow ? (
                          <button
                            type="button"
                            className="pmc-pay-undo-btn"
                            title="Reabrir esta quitação"
                            onClick={() => handleClearMemberHours(payingMember)}
                          >
                            Reabrir
                          </button>
                        ) : (
                          <button
                            type="button"
                            className="pmc-pay-undo-btn"
                            title="Estornar este pagamento"
                            onClick={() => handleDeletePaymentEntry(payingMember, pmt)}
                          >
                            Estornar
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
