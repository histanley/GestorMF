import React, { useState, useEffect, useMemo } from 'react';
import {
  ShieldCheck,
  Clock,
  DollarSign,
  Trophy,
  Shield,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Check,
  X,
  Calendar,
  MapPin,
  Car,
  User,
  Users,
  CreditCard,
  Briefcase,
  ChevronRight,
  Filter,
  Sparkles,
  Search,
  Film,
  RotateCcw,
  CheckCheck,
  AlertTriangle,
  History,
  HardDrive,
  Copy,
  ExternalLink,
  Camera,
  MessageSquare,
  Compass,
  LayoutGrid,
  List,
  Kanban,
  Scale,
  FileText,
  ShoppingBag,
  Receipt,
  Wallet,
  Building2,
  TrendingUp,
  ArrowUpRight,
  Layers,
} from 'lucide-react';
import TeamPayoutsDashboard from './TeamPayoutsDashboard';
import TeamPerformanceRanking from './TeamPerformanceRanking';
import MissionHistoryModal from './MissionHistoryModal';
import EquipmentRentalManager from './EquipmentRentalManager';
import RejectPostProductionModal from './RejectPostProductionModal';
import { confirmDialog, alertDialog } from '../utils/dialog';
import { getMissionCode } from '../utils/geo';
import { clearPostProductionNotification } from '../utils/notifications';
import { apiRequest, apiGetPayouts, apiGetSalaryAdvances, apiHomologateMissionEndTime, apiGetMegaPrintData } from '../utils/api';
import {
  PAYROLL_CARRYOVER_START_MONTH,
  getDefaultFinancialMonthKey,
  shiftFinancialMonthKey,
  computeCollaboratorFinancialData,
} from '../utils/collaboratorFinance';
import {
  resolveMissionEditors,
  getMissionEditionDeliverySummary,
  getMissionEditorsDeliveryMap,
  formatDeliveryDateTimeBR,
} from '../utils/postProduction';
import './AdminExecutiveHub.css';

function formatDateBR(dateStr) {
  if (!dateStr) return '';
  const parts = String(dateStr).split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return dateStr;
}

function getPersonInitials(name) {
  const parts = String(name || 'ED').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'ED';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function stripRawGpsFromLocation(locStr) {
  if (!locStr) return 'Local não definido';
  return String(locStr)
    .replace(/\s*\(GPS:\s*[-0-9.,\s]+\)/gi, '')
    .trim() || 'Local não definido';
}

function formatSmartServerPath(pathStr, maxLen = 34) {
  if (!pathStr) return '';
  const str = String(pathStr).trim();
  if (str.length <= maxLen) return str;
  const sep = str.includes('\\') ? '\\' : '/';
  const segments = str.split(/[\\/]+/).filter(Boolean);
  if (segments.length >= 3) {
    const head = str.startsWith('\\\\') ? `\\\\${segments[0]}` : segments[0];
    const tail = segments.slice(-2).join(sep);
    const candidate = `${head}${sep}...${sep}${tail}`;
    if (candidate.length <= maxLen + 6) return candidate;
    return `${head}${sep}...${sep}${segments[segments.length - 1]}`;
  }
  return `${str.slice(0, 14)}...${str.slice(-16)}`;
}

function formatBRL(value) {
  return (Number(value) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export default function AdminCenter({
  currentUser,
  members = [],
  missions = [],
  vehicles = [],
  reserveAlertVehicles = [],
  rentals: initialRentals = [],
  baseLocation = null,
  closures = {},
  onUpdateMember = null,
  onRespondExtraHours = null,
  onSaveMission = null,
  onEditMission = null,
  onOpenMissionDetail = null,
  reloadServerMissions = null,
  onNavigateTab = null,
  onOpenCommercial = null,
  initialSubTab = null,
  onConsumeInitialSubTab = null,
}) {
  // Sincronização e consulta de aluguéis para métricas de devolução e atrasos
  const [rentalsList, setRentalsList] = useState(initialRentals);
  const [manualOverrideNotes, setManualOverrideNotes] = useState({});
  const [homologatingMissionId, setHomologatingMissionId] = useState(null);
  const [commercialData, setCommercialData] = useState({
    megaprint: { quotes: [], sales: [] },
    megafilmes: { quotes: [], sales: [] },
  });
  const [isLoadingCommercial, setIsLoadingCommercial] = useState(false);

  useEffect(() => {
    if (Array.isArray(initialRentals) && initialRentals.length > 0) {
      setRentalsList(initialRentals);
    } else {
      let isMounted = true;
      apiRequest('/rentals.php')
        .then((res) => {
          if (isMounted && res && res.success && Array.isArray(res.rentals)) {
            setRentalsList(res.rentals);
          }
        })
        .catch(() => {});
      return () => {
        isMounted = false;
      };
    }
  }, [initialRentals]);
  // 1. Extrai todas as solicitações de horas extras de todas as missões
  const allExtraHoursRequests = useMemo(() => {
    const list = [];
    missions.forEach((m) => {
      const reqs = Array.isArray(m.extraHoursRequests) ? m.extraHoursRequests : [];
      reqs.forEach((r) => {
        const mem = members.find((mb) => String(mb.id) === String(r.memberId) || mb.name?.toLowerCase() === r.memberName?.toLowerCase());
        list.push({
          ...r,
          missionId: m.id,
          missionTitle: m.description,
          missionCode: m.code,
          missionDate: m.date,
          missionEndDate: m.endDate,
          departureTime: m.departureTime,
          returnTimeEstimated: m.returnTimeEstimated,
          locationName: m.locationName,
          vehiclePlate: m.vehiclePlate,
          presenceAuditSummary: m.presenceAuditSummary || null,
          actualEventEndTime: m.actualEventEndTime || null,
          actualReturnTime: m.actualReturnTime || null,
          closingHomologatedBy: m.closingHomologatedBy || null,
          memberPhoto: mem?.photoUrl || null,
          memberRole: mem?.role || 'Colaborador',
          memberPix: mem?.pixKey || '',
          memberCompany: mem?.company || 'MegaFilmes',
        });
      });
    });

    return list.sort((a, b) => {
      const tA = new Date(a.createdAt || a.missionDate || 0).getTime();
      const tB = new Date(b.createdAt || b.missionDate || 0).getTime();
      return tB - tA;
    });
  }, [missions, members]);

  const pendingRequests = useMemo(() => {
    return allExtraHoursRequests.filter((r) => r.status === 'PENDING');
  }, [allExtraHoursRequests]);

  const historyRequests = useMemo(() => {
    return allExtraHoursRequests.filter((r) => r.status !== 'PENDING');
  }, [allExtraHoursRequests]);

  // 2. Extrai missões de Pós-Produção que precisam de aprovação da Diretoria
  // Regra Estrita: Quando todos os editores escalados (1 ou mais) entregaram suas partes,
  // ou quando o status de edição for Edição Concluída / Entregue, a missão entra imediatamente na fila de decisão!
  const pendingEditions = useMemo(() => {
    return missions.filter((m) => {
      const isFinished = m.missionStatus === 'Finalizada' || m.missionStatus === 'Finalizado' || m.missionStatus === 'Concluída';
      if (isFinished) return false;

      const summary = getMissionEditionDeliverySummary(m, members);
      if (!summary.hasPostProduction) return false;

      // Se houver múltiplos editores, SÓ entra para aprovação final da diretoria se TODOS concluírem!
      if (summary.hasMultipleEditors) {
        return summary.isFullyDelivered;
      }

      // Se houver 1 editor designado e ele já entregou (ou o status for Edição Concluída / Entregue)
      if (summary.total === 1 && summary.isFullyDelivered) {
        return true;
      }

      return m.editionStatus === 'Edição Concluída' || m.editionStatus === 'Entregue';
    });
  }, [missions, members]);

  const historyEditions = useMemo(() => {
    const list = missions.filter((m) => {
      const isFinished = m.missionStatus === 'Finalizada' || m.missionStatus === 'Finalizado' || m.missionStatus === 'Concluída';
      if (!isFinished) return false;
      const summary = getMissionEditionDeliverySummary(m, members);
      return summary.hasPostProduction || m.editionStatus === 'Edição Concluída' || m.editionStatus === 'Entregue';
    });

    // Ordena pelas aprovações mais recentes no topo
    return list.sort((a, b) => {
      const appA = Array.isArray(a.editionHistory)
        ? [...a.editionHistory].reverse().find((ev) => ev && ev.type === 'APPROVED')
        : null;
      const appB = Array.isArray(b.editionHistory)
        ? [...b.editionHistory].reverse().find((ev) => ev && ev.type === 'APPROVED')
        : null;
      const tA = new Date(appA?.timestamp || a.updatedAt || a.editionCompletedAt || a.date || 0).getTime();
      const tB = new Date(appB?.timestamp || b.updatedAt || b.editionCompletedAt || b.date || 0).getTime();
      return tB - tA;
    });
  }, [missions, members]);

  // Filtros internos
  const [approvalsSubView, setApprovalsSubView] = useState('pending');
  const [ppSubView, setPpSubView] = useState('pending');
  const [searchTerm, setSearchTerm] = useState('');
  const [isProcessingId, setIsProcessingId] = useState(null);

  // Sub-aba inicial: abre em "Resumo Geral" ('overview') por padrão, exceto quando direcionado por notificação/atalho
  const [adminTab, setAdminTab] = useState(() => {
    if (initialSubTab) return initialSubTab;
    return 'overview';
  });

  useEffect(() => {
    if (initialSubTab) {
      setAdminTab(initialSubTab);
      if (initialSubTab === 'approvals_hours') {
        setApprovalsSubView('pending');
      }
      if (onConsumeInitialSubTab) {
        onConsumeInitialSubTab();
      }
    }
  }, [initialSubTab, onConsumeInitialSubTab]);

  // Modo de visualização de Pós-Produção: 'kanban' (padrão) | 'cards' | 'list'
  const [ppViewMode, setPpViewMode] = useState(() => {
    try {
      return localStorage.getItem('gestormf_admin_pp_view_mode_v2') || 'kanban';
    } catch {
      return 'kanban';
    }
  });

  const handleSetPpViewMode = (mode) => {
    setPpViewMode(mode);
    try {
      localStorage.setItem('gestormf_admin_pp_view_mode_v2', mode);
    } catch {}
  };

  // Estados de modais e ações
  const [reopenModal, setReopenModal] = useState({
    isOpen: false,
    mission: null,
    reason: '',
    hasNewDeadline: false,
    newDeadlineDate: '',
    newDeadlineTime: '18:00',
  });
  const [selectedHistoryMission, setSelectedHistoryMission] = useState(null);
  const [copiedPathId, setCopiedPathId] = useState(null);

  // Ação de Horas Extras
  const handleAction = async (missionId, requestId, decision, manualOverrideJustification = '') => {
    if (!onRespondExtraHours) return;
    setIsProcessingId(requestId);
    try {
      await onRespondExtraHours(missionId, requestId, decision, manualOverrideJustification);
      if (manualOverrideJustification) {
        setManualOverrideNotes((prev) => {
          const next = { ...prev };
          delete next[requestId];
          return next;
        });
      }
    } finally {
      setIsProcessingId(null);
    }
  };

  // Ação: Homologar encerramento real da missão via GPS (Opção A: saída do evento + deslocamento)
  const handleHomologateMissionEnd = async (missionId, estimatedEventEndTime, estimatedReturnWithTravel, oneWayMin) => {
    if (!missionId || !estimatedEventEndTime) return;
    const confirmed = await confirmDialog({
      title: '🎯 Homologar Encerramento Real (GPS — Opção A)',
      message: `Aplicar saída real do evento às ${estimatedEventEndTime} (+${oneWayMin || 0} min retorno = ${estimatedReturnWithTravel || estimatedEventEndTime})?`,
      description: 'O horário oficial de encerramento e retorno da missão será atualizado e travado no histórico, recalculando automaticamente as horas extras.',
      variant: 'warning',
      confirmText: 'Homologar Horário Real',
      cancelText: 'Cancelar',
    });
    if (!confirmed) return;

    setHomologatingMissionId(missionId);
    try {
      const res = await apiHomologateMissionEndTime({
        missionId,
        actualEventEndTime: estimatedEventEndTime,
        source: 'gps_geofence',
      });
      if (res && res.success) {
        await alertDialog({
          title: 'Encerramento Real Homologado',
          message: res.message || 'Horário real salvo no histórico da missão.',
          variant: 'success',
        });
        if (reloadServerMissions) reloadServerMissions();
      } else {
        await alertDialog({
          title: 'Erro ao Homologar',
          message: res?.error || 'Não foi possível homologar o encerramento.',
          variant: 'danger',
        });
      }
    } finally {
      setHomologatingMissionId(null);
    }
  };

  // Ação: Confirmar Finalização da Missão / Pós-Produção
  const handleApproveEdition = async (mission) => {
    const confirmed = await confirmDialog({
      title: '⭐ Confirmar Finalização e Encerrar Missão',
      message: `Deseja aprovar a pós-produção da pauta "${mission.description}" como concluída?`,
      description: 'Ao confirmar, a missão será FINALIZADA e travada para novas edições, concluindo o ciclo do serviço.',
      variant: 'success',
      confirmText: 'Confirmar Finalização',
      cancelText: 'Cancelar',
    });
    if (!confirmed) return;

    const now = new Date();
    const newEvent = {
      id: 'h-' + Date.now(),
      type: 'APPROVED',
      user: currentUser?.name || 'Administrador',
      timestamp: now.toISOString(),
      title: 'Material Aprovado e Missão Finalizada',
      description: `Pós-produção aprovada para entrega final por ${currentUser?.name || 'Administrador'} na Central do Administrador. Serviço encerrado com sucesso.`,
      isOverdue: false,
    };

    const updatedHistory = Array.isArray(mission.editionHistory)
      ? [...mission.editionHistory, newEvent]
      : [newEvent];

    const deliveryMap = getMissionEditorsDeliveryMap(mission, members);
    const finalizedDelivery = { ...deliveryMap };
    Object.keys(finalizedDelivery).forEach((k) => {
      finalizedDelivery[k] = {
        ...finalizedDelivery[k],
        status: 'delivered',
        deliveredAt: finalizedDelivery[k]?.deliveredAt || now.toISOString(),
      };
    });

    const mVer = (mission.version !== undefined && mission.version !== null) ? Number(mission.version) : 1;
    const updatedMission = {
      ...mission,
      editionStatus: 'Edição Concluída',
      missionStatus: 'Finalizada',
      isOverdue: 0,
      reopenReason: '',
      editorsDelivery: finalizedDelivery,
      editionHistory: updatedHistory,
      version: mVer,
      forceOverwrite: true,
      ignoreConflicts: true,
    };

    if (onSaveMission) {
      const res = await onSaveMission(updatedMission);
      if (res && res.success === false) {
        await alertDialog({
          title: 'Erro ao Finalizar',
          message: res.error || 'Não foi possível confirmar a finalização da missão.',
          variant: 'danger',
        });
        return;
      }
      clearPostProductionNotification(mission.id);
      if (reloadServerMissions) {
        reloadServerMissions().catch(() => {});
      }
      await alertDialog({
        title: '🎉 Missão Finalizada com Sucesso',
        message: `A pauta "${mission.description}" foi aprovada e finalizada com sucesso!`,
        variant: 'success',
      });
    }
  };

  // Ação: Rejeitar e Reabrir Serviço
  const handleConfirmReopen = async ({
    mission: m,
    reason,
    targetEditorId,
    hasNewDeadline,
    newDeadlineDate,
    newDeadlineTime,
  }) => {
    const now = new Date();
    const hasDeadlineVal = Boolean(hasNewDeadline && newDeadlineDate);
    const newDeadlineStr = hasDeadlineVal
      ? `${formatDateBR(newDeadlineDate)} às ${newDeadlineTime || '18:00'}`
      : (m.deliveryDeadlineDate ? `${formatDateBR(m.deliveryDeadlineDate)} às ${m.deliveryDeadlineTime || '18:00'}` : 'Não estipulado');

    const assignedEditors = resolveMissionEditors(m, members);
    const deliveryMap = getMissionEditorsDeliveryMap(m, members);
    const updatedDelivery = { ...deliveryMap };

    let targetDesc = 'todos os editores';
    if (targetEditorId && targetEditorId !== 'ALL') {
      const targetEd = assignedEditors.find((e) => String(e.id) === String(targetEditorId));
      targetDesc = targetEd ? targetEd.name : `Editor #${targetEditorId}`;
      const existingTarget = updatedDelivery[String(targetEditorId)] || {};
      updatedDelivery[String(targetEditorId)] = {
        ...existingTarget,
        editorId: String(targetEditorId),
        editorName: targetDesc,
        status: 'pending',
        deliveredAt: null,
        reopenReason: reason,
        reopenedAt: now.toISOString(),
      };
    } else {
      // Reabre para todos os editores
      assignedEditors.forEach((ed) => {
        const k = String(ed.id);
        updatedDelivery[k] = {
          ...(updatedDelivery[k] || {}),
          editorId: k,
          editorName: ed.name,
          status: 'pending',
          deliveredAt: null,
          reopenReason: reason,
          reopenedAt: now.toISOString(),
        };
      });
      Object.keys(updatedDelivery).forEach((k) => {
        updatedDelivery[k] = {
          ...updatedDelivery[k],
          status: 'pending',
          deliveredAt: null,
          reopenReason: reason,
          reopenedAt: now.toISOString(),
        };
      });
    }

    const newEvent = {
      id: 'h-' + Date.now(),
      type: 'REOPENED',
      user: currentUser?.name || 'Administrador',
      timestamp: now.toISOString(),
      title: `Missão Reaberta para Pós-Produção (${targetDesc})`,
      description: `Ajustes solicitados pela Diretoria: "${reason}". Devolução direcionada para: ${targetDesc}.` + (hasDeadlineVal ? ` Novo prazo: ${newDeadlineStr}.` : ''),
      reason,
      targetEditorId: targetEditorId || 'ALL',
      newDeadline: hasDeadlineVal ? newDeadlineStr : null,
      isOverdue: true,
    };

    const updatedHistory = Array.isArray(m.editionHistory)
      ? [...m.editionHistory, newEvent]
      : [newEvent];

    const mVer = (m.version !== undefined && m.version !== null) ? Number(m.version) : 1;
    const updatedMission = {
      ...m,
      editionStatus: 'Em Edição',
      missionStatus: 'Pendente',
      editionCompletedAt: null,
      editionCompletedBy: null,
      isOverdue: 1,
      reopenReason: reason,
      deliveryDeadlineDate: hasDeadlineVal ? newDeadlineDate : m.deliveryDeadlineDate,
      deliveryDeadlineTime: hasDeadlineVal ? (newDeadlineTime || '18:00') : m.deliveryDeadlineTime,
      editorsDelivery: updatedDelivery,
      editionHistory: updatedHistory,
      version: mVer,
      forceOverwrite: true,
      ignoreConflicts: true,
    };

    if (onSaveMission) {
      const res = await onSaveMission(updatedMission);
      if (res && res.success === false) {
        await alertDialog({
          title: 'Erro ao Reabrir',
          message: res.error || 'Não foi possível registrar a recusa do serviço.',
          variant: 'danger',
        });
        return;
      }
      clearPostProductionNotification(m.id);
      await alertDialog({
        title: '↩️ Serviço Reaberto',
        message: `A missão "${m.description}" retornou para o status Pendente (Em Edição). Orientações enviadas para ${targetDesc}.` + (hasDeadlineVal ? ` Novo prazo: ${newDeadlineStr}.` : ''),
        variant: 'warning',
      });
    }
    setReopenModal({ isOpen: false, mission: null });
  };

  // Copiar caminho do servidor
  const handleCopyServerPath = (path, missionId) => {
    if (!path) return;
    navigator.clipboard.writeText(path);
    setCopiedPathId(missionId);
    setTimeout(() => setCopiedPathId(null), 2000);
  };

  // Estatísticas de Gestão Operacional & Decisão (Atenção para Administradores)
  const totalPendingApprovals = pendingEditions.length + pendingRequests.length;

  const editionDeadlinesStats = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    let overdue = 0;
    let dueToday = 0;
    let inProgress = 0;

    missions.forEach((m) => {
      const isFinished = m.missionStatus === 'Finalizada' || m.missionStatus === 'Finalizado' || m.missionStatus === 'Concluída';
      if (isFinished) return;

      const summary = getMissionEditionDeliverySummary(m, members);
      if (!summary.hasPostProduction) return;

      if (!summary.isFullyDelivered && m.editionStatus !== 'Edição Concluída' && m.editionStatus !== 'Entregue') {
        inProgress++;
        if (m.deliveryDeadlineDate) {
          if (m.deliveryDeadlineDate < todayStr) {
            overdue++;
          } else if (m.deliveryDeadlineDate === todayStr) {
            dueToday++;
          }
        }
      }
    });

    return { overdue, dueToday, inProgress, totalAlerts: overdue + dueToday };
  }, [missions, members]);

  const rentalStats = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    let overdue = 0;
    let dueToday = 0;
    let active = 0;
    let totalRevenue = 0;
    let totalReceivable = 0;

    (rentalsList || []).forEach((r) => {
      if (!r || r.status === 'cancelled') return;
      const total = Number(r.totalAmount) || 0;
      const paid = r.paymentStatus === 'Pago'
        ? (Number(r.paidAmount) > 0 ? Number(r.paidAmount) : total)
        : (Number(r.paidAmount) || 0);
      totalRevenue += total;
      totalReceivable += Math.max(0, total - paid);

      if (r.status === 'returned') return;
      active++;
      if (r.status === 'overdue' || (r.endDate && r.endDate < todayStr)) {
        overdue++;
      } else if (r.endDate === todayStr) {
        dueToday++;
      }
    });

    return {
      overdue,
      dueToday,
      active,
      totalAlerts: overdue + dueToday,
      totalRevenue: Number(totalRevenue.toFixed(2)),
      totalReceivable: Number(totalReceivable.toFixed(2)),
    };
  }, [rentalsList]);

  useEffect(() => {
    let active = true;
    setIsLoadingCommercial(true);
    Promise.all([
      apiGetMegaPrintData('megaprint').catch(() => null),
      apiGetMegaPrintData('megafilmes').catch(() => null),
    ])
      .then(([mpRes, mfRes]) => {
        if (!active) return;
        setCommercialData({
          megaprint: {
            quotes: mpRes?.success && Array.isArray(mpRes.quotes) ? mpRes.quotes : [],
            sales: mpRes?.success && Array.isArray(mpRes.sales) ? mpRes.sales : [],
          },
          megafilmes: {
            quotes: mfRes?.success && Array.isArray(mfRes.quotes) ? mfRes.quotes : [],
            sales: mfRes?.success && Array.isArray(mfRes.sales) ? mfRes.sales : [],
          },
        });
      })
      .finally(() => {
        if (active) setIsLoadingCommercial(false);
      });
    return () => { active = false; };
  }, []);

  const commercialStats = useMemo(() => {
    const summarizeCompany = (quotes = [], sales = []) => {
      const pendingQuotes = quotes.filter((q) => {
        const st = String(q.status || 'Pendente').trim().toLowerCase();
        return st !== 'aprovado' && st !== 'recusado' && st !== 'cancelado' && st !== 'vencido';
      });
      const pendingQuotesTotal = pendingQuotes.reduce((acc, q) => acc + (Number(q.total) || 0), 0);

      const validSales = sales.filter((s) => {
        const ps = String(s.production_status || s.productionStatus || '').trim().toLowerCase();
        const py = String(s.payment_status || s.paymentStatus || '').trim().toLowerCase();
        return ps !== 'cancelado' && py !== 'cancelado';
      });
      const activeOrders = validSales.filter((s) => {
        const ps = String(s.production_status || s.productionStatus || 'Em Produção').trim().toLowerCase();
        return ps !== 'entregue' && ps !== 'concluído' && ps !== 'concluido' && ps !== 'finalizado';
      });

      let totalRevenue = 0;
      let totalReceived = 0;
      validSales.forEach((s) => {
        const t = Number(s.total) || 0;
        const py = String(s.payment_status || s.paymentStatus || '').trim().toLowerCase();
        const p = py === 'pago' ? (Number(s.paid_amount ?? s.paidAmount) > 0 ? Number(s.paid_amount ?? s.paidAmount) : t) : (Number(s.paid_amount ?? s.paidAmount) || 0);
        totalRevenue += t;
        totalReceived += Math.min(t, p);
      });

      return {
        quotesCount: quotes.length,
        pendingQuotesCount: pendingQuotes.length,
        pendingQuotesTotal: Number(pendingQuotesTotal.toFixed(2)),
        pendingQuotesList: pendingQuotes.slice(0, 5),
        salesCount: validSales.length,
        activeOrdersCount: activeOrders.length,
        activeOrdersList: activeOrders.slice(0, 5),
        totalRevenue: Number(totalRevenue.toFixed(2)),
        totalReceived: Number(totalReceived.toFixed(2)),
        totalReceivable: Number(Math.max(0, totalRevenue - totalReceived).toFixed(2)),
      };
    };

    const mp = summarizeCompany(commercialData.megaprint.quotes, commercialData.megaprint.sales);
    const mf = summarizeCompany(commercialData.megafilmes.quotes, commercialData.megafilmes.sales);

    return {
      megaprint: mp,
      megafilmes: mf,
      totalPendingQuotes: mp.pendingQuotesCount + mf.pendingQuotesCount,
      totalPendingQuotesValue: Number((mp.pendingQuotesTotal + mf.pendingQuotesTotal).toFixed(2)),
      totalActiveOrders: mp.activeOrdersCount + mf.activeOrdersCount,
      totalRevenue: Number((mp.totalRevenue + mf.totalRevenue).toFixed(2)),
      totalReceivable: Number((mp.totalReceivable + mf.totalReceivable).toFixed(2)),
    };
  }, [commercialData]);

  const computedReserveVehicles = useMemo(() => {
    if (Array.isArray(reserveAlertVehicles) && reserveAlertVehicles.length > 0) {
      return reserveAlertVehicles;
    }
    return (vehicles || []).filter((v) => {
      const fl = String(v.fuelLevel || v.fuel_level || '').toLowerCase();
      return fl === 'reserva' || fl === 'crítico' || fl === 'critico' || (Number(v.fuelPercent) > 0 && Number(v.fuelPercent) <= 15);
    });
  }, [reserveAlertVehicles, vehicles]);

  const [closuresByMonth, setClosuresByMonth] = useState({});
  const [advancesByMonth, setAdvancesByMonth] = useState({});
  const defaultPayrollMonthKey = useMemo(() => getDefaultFinancialMonthKey(), []);

  useEffect(() => {
    let active = true;
    const monthsToLoad = [];
    let cursor = PAYROLL_CARRYOVER_START_MONTH;
    let safety = 0;
    while (cursor <= defaultPayrollMonthKey && safety < 24) {
      monthsToLoad.push(cursor);
      cursor = shiftFinancialMonthKey(cursor, 1);
      safety++;
    }
    if (!monthsToLoad.includes(defaultPayrollMonthKey)) monthsToLoad.push(defaultPayrollMonthKey);

    Promise.all([
      ...monthsToLoad.map((mk) =>
        apiGetPayouts(mk)
          .then((res) => ({ kind: 'c', mk, data: res?.success && res.closures ? res.closures : {} }))
          .catch(() => ({ kind: 'c', mk, data: {} }))
      ),
      ...monthsToLoad.map((mk) =>
        apiGetSalaryAdvances(mk)
          .then((res) => ({ kind: 'a', mk, data: res?.success && Array.isArray(res.advances) ? res.advances : [] }))
          .catch(() => ({ kind: 'a', mk, data: [] }))
      ),
    ]).then((results) => {
      if (!active) return;
      const cMap = {};
      const aMap = {};
      results.forEach((r) => {
        if (r.kind === 'c') cMap[r.mk] = r.data;
        else aMap[r.mk] = r.data;
      });
      setClosuresByMonth(cMap);
      setAdvancesByMonth(aMap);
    });

    return () => { active = false; };
  }, [defaultPayrollMonthKey, adminTab]);

  const payoutsStats = useMemo(() => {
    const activeClosures = Object.keys(closuresByMonth[defaultPayrollMonthKey] || {}).length > 0
      ? closuresByMonth[defaultPayrollMonthKey]
      : closures;
    const activeAdvances = advancesByMonth[defaultPayrollMonthKey] || [];
    let pendingCount = 0;
    let paidCount = 0;
    let totalRemainingToPay = 0;
    let totalPaidMonth = 0;
    let totalNetMonth = 0;

    (members || []).forEach((mem) => {
      const memAdvances = activeAdvances.filter((a) => String(a.memberId) === String(mem.id));
      const fin = computeCollaboratorFinancialData(mem, missions, defaultPayrollMonthKey, activeClosures, memAdvances, {
        closuresByMonth,
        advancesByMonth,
      });
      const paidAmt = Number(fin.summary.paidAmount || 0);
      const remAmt = Number(fin.summary.remainingBalance || 0);
      const netAmt = Number(fin.summary.netTotal || 0);
      totalPaidMonth += paidAmt;
      totalNetMonth += Math.max(0, netAmt);
      if (fin.summary.isPaid) {
        paidCount++;
      } else if (remAmt > 0.01) {
        pendingCount++;
        totalRemainingToPay += remAmt;
      }
    });

    const totalAdvancesAmount = activeAdvances.reduce((acc, a) => acc + (Number(a.amount) || 0), 0);

    let pendingExpensesCount = 0;
    let totalExpensesAmount = 0;
    (missions || []).forEach((m) => {
      const sum = m.expensesSummary;
      if (sum) {
        pendingExpensesCount += Number(sum.pendingCount || 0);
        totalExpensesAmount += Number(sum.totalAmount || 0);
      } else if (Array.isArray(m.missionExpenses)) {
        m.missionExpenses.forEach((e) => {
          totalExpensesAmount += Number(e.amount || 0);
          if (String(e.status || 'PENDING').toUpperCase() === 'PENDING') {
            pendingExpensesCount++;
          }
        });
      }
    });

    return {
      pendingCount,
      paidCount,
      totalRemainingToPay: Number(totalRemainingToPay.toFixed(2)),
      totalPaidMonth: Number(totalPaidMonth.toFixed(2)),
      totalNetMonth: Number(totalNetMonth.toFixed(2)),
      advancesCount: activeAdvances.length,
      totalAdvancesAmount: Number(totalAdvancesAmount.toFixed(2)),
      pendingExpensesCount,
      totalExpensesAmount: Number(totalExpensesAmount.toFixed(2)),
    };
  }, [members, missions, closures, closuresByMonth, advancesByMonth, defaultPayrollMonthKey]);

  const activeFieldMissions = useMemo(() => {
    return (missions || []).filter((m) => {
      const s = m.missionStatus;
      return s === 'Em Deslocamento' || s === 'Em Execução' || s === 'Em Rota' || s === 'Em Preparo';
    });
  }, [missions]);

  const scheduledTodayMissionsCount = useMemo(() => {
    const todayStr = new Date().toISOString().split('T')[0];
    return (missions || []).filter((m) => m.date === todayStr && m.missionStatus === 'Agendada').length;
  }, [missions]);

  // Ações de Fácil Acesso ao Clicar nos Cards de Topo
  const handleGoToApprovals = () => {
    if (pendingEditions.length > 0) {
      setAdminTab('approvals_pp');
      setPpSubView('pending');
    } else {
      setAdminTab('approvals_hours');
      setApprovalsSubView('pending');
    }
  };

  const handleGoToDeadlines = () => {
    setAdminTab('approvals_pp');
    setPpSubView('pending');
  };

  const handleGoToRentals = () => {
    setAdminTab('rentals');
  };

  const handleGoToFleet = async () => {
    if (onNavigateTab) {
      onNavigateTab('vehicles');
      return;
    }
    if (computedReserveVehicles.length > 0) {
      const names = computedReserveVehicles
        .map((item) => {
          const v = item.vehicle || item;
          return `• ${v.name || 'Viatura'} (${v.plate || 'S/ placa'})`;
        })
        .join('\n');
      await alertDialog({
        title: '⚠️ Viaturas em Reserva de Combustível',
        message: `As seguintes viaturas atingiram o nível de reserva ou crítico:\n\n${names}\n\nAcesse o menu "Viaturas & Combustível" para autorizar o abastecimento.`,
        variant: 'warning',
      });
    } else {
      await alertDialog({
        title: '⛽ Frota Operacional',
        message: `Todas as ${vehicles.length} viaturas cadastradas estão com nível de combustível adequado.`,
        variant: 'info',
      });
    }
  };

  const handleGoToPayouts = () => {
    setAdminTab('payouts');
  };

  const handleGoToField = async () => {
    if (onNavigateTab) {
      onNavigateTab('map');
      return;
    }
    if (activeFieldMissions.length > 0) {
      const list = activeFieldMissions
        .map((m) => `• ${m.code || 'MISSÃO'}: ${m.description} (${m.missionStatus})`)
        .join('\n');
      await alertDialog({
        title: '📍 Missões em Campo Agora',
        message: `Equipes em atividade na rua:\n\n${list}`,
        variant: 'info',
      });
    } else {
      await alertDialog({
        title: '📍 Operação de Campo',
        message: 'Nenhuma equipe está em deslocamento ou execução no momento.',
        variant: 'info',
      });
    }
  };

  // Lista filtrada para Horas Extras
  const displayedRequests = useMemo(() => {
    const base = approvalsSubView === 'pending' ? pendingRequests : historyRequests;
    if (!searchTerm.trim()) return base;
    const q = searchTerm.toLowerCase();
    return base.filter(
      (r) =>
        r.memberName?.toLowerCase().includes(q) ||
        r.missionTitle?.toLowerCase().includes(q) ||
        r.missionCode?.toLowerCase().includes(q) ||
        r.reason?.toLowerCase().includes(q)
    );
  }, [approvalsSubView, pendingRequests, historyRequests, searchTerm]);

  // Lista filtrada para Pós-Produção
  const displayedEditions = useMemo(() => {
    const base = ppSubView === 'pending' ? pendingEditions : historyEditions;
    if (!searchTerm.trim()) return base;
    const q = searchTerm.toLowerCase();
    return base.filter(
      (m) =>
        m.description?.toLowerCase().includes(q) ||
        m.code?.toLowerCase().includes(q) ||
        m.locationName?.toLowerCase().includes(q) ||
        m.editorNamesDisplay?.toLowerCase().includes(q) ||
        m.editionCompletedBy?.toLowerCase().includes(q) ||
        m.serverFilePath?.toLowerCase().includes(q)
    );
  }, [ppSubView, pendingEditions, historyEditions, searchTerm]);

  // Colunas organizadas para o Quadro Kanban de Pós-Produção (Fluxo / Pipeline)
  const kanbanColumns = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    const filterFn = (m) => {
      if (!q) return true;
      return (
        m.description?.toLowerCase().includes(q) ||
        m.code?.toLowerCase().includes(q) ||
        m.locationName?.toLowerCase().includes(q) ||
        m.editorNamesDisplay?.toLowerCase().includes(q) ||
        m.editionCompletedBy?.toLowerCase().includes(q) ||
        m.serverFilePath?.toLowerCase().includes(q)
      );
    };

    // Priorização real nas colunas ativas: prazos vencidos/mais próximos e missões mais antigas sempre no topo
    const sortByPriorityAndOldest = (a, b) => {
      const dlA = a.deliveryDeadlineDate ? `${a.deliveryDeadlineDate} ${a.deliveryDeadlineTime || '18:00'}` : '9999-99-99 99:99';
      const dlB = b.deliveryDeadlineDate ? `${b.deliveryDeadlineDate} ${b.deliveryDeadlineTime || '18:00'}` : '9999-99-99 99:99';
      if (dlA !== dlB) return dlA.localeCompare(dlB);

      const dateA = String(a.date || '9999-99-99').split('T')[0];
      const dateB = String(b.date || '9999-99-99').split('T')[0];
      if (dateA !== dateB) return dateA.localeCompare(dateB);

      const codeA = String(a.code || a.id || '');
      const codeB = String(b.code || b.id || '');
      return codeA.localeCompare(codeB, undefined, { numeric: true, sensitivity: 'base' });
    };

    // 1. Em Edição (Em produção pelos editores, não entregue e não finalizada)
    const inProduction = missions.filter((m) => {
      const isFin = m.missionStatus === 'Finalizada' || m.missionStatus === 'Finalizado' || m.missionStatus === 'Concluída';
      if (isFin) return false;
      const summary = getMissionEditionDeliverySummary(m, members);
      if (!summary.hasPostProduction) return false;
      const hasRecentReopen = Array.isArray(m.editionHistory) && m.editionHistory.slice(-1)[0]?.type === 'REOPENED';
      if (hasRecentReopen) return false;
      return !summary.isFullyDelivered && m.editionStatus !== 'Edição Concluída' && m.editionStatus !== 'Entregue';
    }).filter(filterFn).sort(sortByPriorityAndOldest);

    // 2. Aguardando Decisão da Diretoria (Todos entregaram ou status entregue)
    const awaitingDecision = [...pendingEditions.filter(filterFn)].sort(sortByPriorityAndOldest);

    // 3. Reabertas / Ajustes Solicitados
    const reopened = missions.filter((m) => {
      const isFin = m.missionStatus === 'Finalizada' || m.missionStatus === 'Finalizado' || m.missionStatus === 'Concluída';
      if (isFin) return false;
      const hasRecentReopen = Array.isArray(m.editionHistory) && m.editionHistory.some((ev) => ev && ev.type === 'REOPENED');
      return hasRecentReopen && m.editionStatus === 'Em Edição';
    }).filter(filterFn).sort(sortByPriorityAndOldest);

    // 4. Aprovadas & Finalizadas
    const approved = historyEditions.filter(filterFn);

    return {
      inProduction,
      awaitingDecision,
      reopened,
      approved,
    };
  }, [missions, members, pendingEditions, historyEditions, searchTerm]);

  // Renderizador de Card individual para o Quadro Kanban de Pós-Produção
  const handleOpenMissionDetails = (mission) => {
    if (!mission) return;
    if (typeof onOpenMissionDetail === 'function') {
      onOpenMissionDetail(mission);
    } else {
      setSelectedHistoryMission(mission);
    }
  };

  const renderKanbanCard = (mission, colKey) => {
    const mCode = getMissionCode(mission, missions);
    const assignedEditors = resolveMissionEditors(mission, members);
    const deliverySummary = getMissionEditionDeliverySummary(mission, members);
    const lastConcludeEvent = Array.isArray(mission.editionHistory)
      ? [...mission.editionHistory].reverse().find((ev) => ev.type === 'CONCLUDED' || ev.serverFilePath || ev.message)
      : null;
    const serverPath = mission.serverFilePath || lastConcludeEvent?.serverFilePath || null;
    const todayStr = new Date().toISOString().split('T')[0];
    const isOverdue = mission.deliveryDeadlineDate && mission.deliveryDeadlineDate < todayStr;
    const isDueToday = mission.deliveryDeadlineDate === todayStr;
    const rawLoc = mission.locationName || mission.address || 'Local não definido';

    return (
      <div key={mission.id} className={`ac-pp-kcard is-col-${colKey}`}>
        <div className="ac-pp-kcard-top">
          <button
            type="button"
            className="ac-rc-code ac-kcard-code-pill ac-mission-trigger-code"
            onClick={() => handleOpenMissionDetails(mission)}
            title="Clique para abrir os detalhes completos da missão"
          >
            #{mCode}
          </button>
          <div className="ac-kcard-top-meta">
            <span className="ac-kcard-date-chip">
              <Calendar size={11} className="text-amber" />
              <span>{formatDateBR(mission.date)}</span>
            </span>
            <button
              type="button"
              className="ac-kcard-audit-btn"
              onClick={() => setSelectedHistoryMission(mission)}
              title="Ver auditoria e histórico da missão"
            >
              <History size={12} />
            </button>
          </div>
        </div>

        <div className="ac-kcard-heading-block">
          <button
            type="button"
            className="ac-pp-kcard-title ac-mission-trigger-title"
            onClick={() => handleOpenMissionDetails(mission)}
            title="Clique para abrir os detalhes completos da missão"
          >
            {mission.description}
          </button>
          <div className="ac-pp-kcard-loc" title={rawLoc}>
            <MapPin size={11} className="text-amber" />
            <span>{stripRawGpsFromLocation(rawLoc)}</span>
          </div>
        </div>

        {/* Editores e Entregas */}
        {assignedEditors.length > 0 && (
          <div className="ac-kcard-editors-box">
            {assignedEditors.map((ed) => {
              const edDeliv = deliverySummary.deliveryMap[String(ed.id)];
              const isDone = edDeliv && edDeliv.status === 'delivered';
              const initials = String(ed.name || 'ED')
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map((p) => p[0])
                .join('')
                .toUpperCase();
              return (
                <div key={ed.id} className="ac-kcard-editor-row">
                  <div className="ac-kcard-editor-info">
                    <span className="ac-kcard-editor-avatar">{initials}</span>
                    <div className="ac-kcard-editor-name-wrap">
                      <span className="ac-kcard-editor-name">{ed.name}</span>
                      <div className="pp-editor-task-pills">
                        {(ed.postProdTasks || ['video']).includes('photo') && (
                          <span className="pp-task-pill is-compact is-photo">📸 Fotos</span>
                        )}
                        {(ed.postProdTasks || ['video']).includes('video') && (
                          <span className="pp-task-pill is-compact is-video">🎬 Vídeos</span>
                        )}
                      </div>
                    </div>
                  </div>
                  <span className={`ac-deliv-badge ${isDone ? 'done' : 'pending'}`}>
                    {isDone ? '✓ Entregue' : '⏳ Pendente'}
                  </span>
                </div>
              );
            })}
          </div>
        )}

        {/* Prazo */}
        {mission.deliveryDeadlineDate && (
          <div className="ac-kcard-deadline-row">
            <span className="ac-kcard-deadline-text">
              Prazo: <strong>{formatDateBR(mission.deliveryDeadlineDate)}</strong> às {mission.deliveryDeadlineTime || '18:00'}
            </span>
            <span className={`ac-deadline-chip ${isOverdue ? 'overdue' : (isDueToday ? 'today' : 'ontime')}`}>
              {isOverdue ? '⚠️ Atrasado' : (isDueToday ? '⏰ Hoje' : '✓ No Prazo')}
            </span>
          </div>
        )}

        {/* Servidor */}
        {serverPath && (
          <div className="aphl-server-box ac-kcard-server-box">
            <code className="aphl-server-code" title={serverPath}>
              {serverPath}
            </code>
            <button
              type="button"
              className="ac-btn-copy-path"
              onClick={() => handleCopyServerPath(serverPath, `kb-${mission.id}`)}
              title="Copiar caminho da pasta no servidor"
            >
              {copiedPathId === `kb-${mission.id}` ? (
                <Check size={11} className="text-emerald" />
              ) : (
                <Copy size={11} />
              )}
            </button>
          </div>
        )}

        {/* Ações por Coluna */}
        {colKey === 'awaiting_decision' && (
          <div className="ac-pp-kcard-actions ac-kcard-decision-actions">
            <button
              type="button"
              className="ac-kcard-btn-approve"
              onClick={() => handleApproveEdition(mission)}
            >
              <Check size={13} strokeWidth={2.6} />
              <span>Aprovar</span>
            </button>
            <button
              type="button"
              className="ac-kcard-btn-reject"
              onClick={() => setReopenModal({
                isOpen: true,
                mission,
                reason: '',
                hasNewDeadline: false,
                newDeadlineDate: mission.deliveryDeadlineDate || '',
                newDeadlineTime: mission.deliveryDeadlineTime || '18:00',
              })}
            >
              <RotateCcw size={12} />
              <span>Rejeitar</span>
            </button>
          </div>
        )}

        {colKey === 'reopened' && (
          <div className="ac-kcard-reopened-box">
            <small className="ac-kcard-reopen-reason">
              ⚠️ {mission.reopenReason || 'Ajustes solicitados pela diretoria'}
            </small>
            <button
              type="button"
              className="ac-kcard-btn-edit-reopen"
              onClick={() => setReopenModal({
                isOpen: true,
                mission,
                reason: mission.reopenReason || '',
                hasNewDeadline: false,
                newDeadlineDate: mission.deliveryDeadlineDate || '',
                newDeadlineTime: mission.deliveryDeadlineTime || '18:00',
              })}
            >
              <RotateCcw size={11} />
              <span>Alterar Ajustes / Prazo</span>
            </button>
          </div>
        )}

        {colKey === 'approved' && (
          <div className="ac-pp-kcard-actions ac-kcard-approved-footer">
            <span className="ac-kcard-finalized-tag">
              <CheckCircle2 size={13} />
              <span>Finalizada</span>
            </span>
            <button
              type="button"
              className="ac-kcard-btn-reopen-discreet"
              title="Reabrir pós-produção para solicitar revisão"
              onClick={() => setReopenModal({
                isOpen: true,
                mission,
                reason: '',
                hasNewDeadline: false,
                newDeadlineDate: mission.deliveryDeadlineDate || '',
                newDeadlineTime: mission.deliveryDeadlineTime || '18:00',
              })}
            >
              <RotateCcw size={11} />
              <span>Reabrir</span>
            </button>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="admin-center-container">
      {/* ============================================================== */}
      {/* 1. MENU DE NAVEGAÇÃO SUPERIOR                                  */}
      {/* ============================================================== */}
      <nav className="ac-top-nav-shell" aria-label="Menu da Central do Administrador">
        <div className="ac-top-nav-pills">
          <button
            type="button"
            className={`ac-top-nav-btn is-overview ${adminTab === 'overview' ? 'is-active' : ''}`}
            onClick={() => setAdminTab('overview')}
            title="Visão consolidada 360° da Diretoria em página única"
          >
            <LayoutGrid size={15} />
            <span>Resumo Geral</span>
          </button>

          <button
            type="button"
            className={`ac-top-nav-btn ${adminTab === 'approvals_pp' ? 'is-active' : ''}`}
            onClick={() => setAdminTab('approvals_pp')}
          >
            <Film size={15} />
            <span>Pós-Produção</span>
            {pendingEditions.length > 0 && (
              <span className="ac-top-nav-badge">{pendingEditions.length}</span>
            )}
          </button>

          <button
            type="button"
            className={`ac-top-nav-btn ${adminTab === 'approvals_hours' ? 'is-active' : ''}`}
            onClick={() => setAdminTab('approvals_hours')}
          >
            <Clock size={15} />
            <span>Horas Extras</span>
            {pendingRequests.length > 0 && (
              <span className="ac-top-nav-badge">{pendingRequests.length}</span>
            )}
          </button>

          <button
            type="button"
            className={`ac-top-nav-btn is-commercial ${adminTab === 'commercial' ? 'is-active' : ''}`}
            onClick={() => setAdminTab('commercial')}
          >
            <Briefcase size={15} />
            <span>Comercial (Print &amp; Filmes)</span>
            {(commercialStats.totalActiveOrders + commercialStats.totalPendingQuotes) > 0 && (
              <span className="ac-top-nav-badge">
                {commercialStats.totalActiveOrders + commercialStats.totalPendingQuotes}
              </span>
            )}
          </button>

          <button
            type="button"
            className={`ac-top-nav-btn ${adminTab === 'payouts' ? 'is-active' : ''}`}
            onClick={() => setAdminTab('payouts')}
          >
            <DollarSign size={15} />
            <span>Financeiro, Vales &amp; Diárias</span>
            {payoutsStats.pendingCount > 0 && (
              <span className="ac-top-nav-badge">{payoutsStats.pendingCount}</span>
            )}
          </button>

          <button
            type="button"
            className={`ac-top-nav-btn ${adminTab === 'rentals' ? 'is-active' : ''}`}
            onClick={() => setAdminTab('rentals')}
          >
            <Camera size={15} />
            <span>Aluguéis &amp; Acervo</span>
            {rentalStats.totalAlerts > 0 && (
              <span className="ac-top-nav-badge">{rentalStats.totalAlerts}</span>
            )}
          </button>

          <button
            type="button"
            className={`ac-top-nav-btn ${adminTab === 'ranking' ? 'is-active' : ''}`}
            onClick={() => setAdminTab('ranking')}
          >
            <Trophy size={15} />
            <span>Inteligência &amp; Ranking</span>
          </button>
        </div>
      </nav>

      {/* ============================================================== */}
      {/* 2. CONTEÚDO DAS SUB-ABAS (CADA MÓDULO LIVRE EM TELA CHEIA)     */}
      {/* ============================================================== */}
      <div className="admin-center-content">
        {/* ============================================================ */}
        {/* SUB-ABA 0: RESUMO GERAL (PAINEL DE GESTÃO & DECISÃO EM PÁGINA ÚNICA) */}
        {/* ============================================================ */}
        {adminTab === 'overview' && (
          <div className="ac-overview-single-page">
            <section className="ac-exec-hero ac-exec-hero-standalone">
              <div className="ac-exec-hero-watermark" aria-hidden="true">
                <Scale size={140} strokeWidth={1.3} />
              </div>

              <div className="ac-exec-hero-top">
                <div>
                  <div className="ac-exec-hero-eyebrow">
                    <ShieldCheck size={12} /> CENTRAL EXECUTIVA 360° • DIRETORIA
                  </div>
                  <h1 className="ac-exec-hero-title">Painel de Gestão &amp; Decisão</h1>
                  <p className="ac-exec-hero-sub">
                    Resumo geral em página única — clique em qualquer indicador para abrir o módulo correspondente em tela cheia.
                  </p>
                </div>

                <div className="ac-exec-quick-summary">
                  <div className="ac-exec-summary-chip" title="Receita somada (Vendas Mega Print + MegaFilmes + Aluguéis)">
                    <TrendingUp size={14} style={{ color: '#34d399' }} />
                    <span>Receita Grupo:</span>
                    <strong>{formatBRL(commercialStats.totalRevenue + rentalStats.totalRevenue)}</strong>
                  </div>
                  <div className="ac-exec-summary-chip" title="Total líquido pendente de quitação para a equipe">
                    <Wallet size={14} style={{ color: '#fbbf24' }} />
                    <span>Folha a Quitar:</span>
                    <strong style={{ color: payoutsStats.totalRemainingToPay > 0 ? '#fbbf24' : '#34d399' }}>
                      {formatBRL(payoutsStats.totalRemainingToPay)}
                    </strong>
                  </div>
                </div>
              </div>

              {/* FAIXA 1: OPERAÇÃO, APROVAÇÕES, MISSÕES & ALUGUÉIS */}
              <div className="ac-exec-band">
                <div className="ac-exec-band-label">
                  <span>Operação, Missões &amp; Pendências de Decisão</span>
                </div>
                <div className="ac-exec-grid-4">
                  {/* 1. APROVAÇÕES PENDENTES */}
                  <div
                    className="ac-exec-card accent-amber"
                    onClick={handleGoToApprovals}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && handleGoToApprovals()}
                  >
                    <div className="ac-exec-card-head">
                      <div className="ac-exec-card-title-wrap">
                        <span className="ac-exec-card-icon" style={{ color: '#fbbf24' }}><Clock size={14} /></span>
                        <span className="ac-exec-card-label">Aprovações Pendentes</span>
                      </div>
                      <span className={`ac-exec-card-pill ${totalPendingApprovals > 0 ? 'is-warning' : 'is-success'}`}>
                        {totalPendingApprovals > 0 ? 'Decisão' : 'Em Dia'}
                      </span>
                    </div>
                    <div className="ac-exec-card-main">
                      <span className="ac-exec-card-val">{totalPendingApprovals}</span>
                    </div>
                    <div className="ac-exec-card-sub">
                      <span>{pendingEditions.length} Pós-Produção • {pendingRequests.length} Horas Extras</span>
                      <ArrowUpRight size={13} />
                    </div>
                  </div>

                  {/* 2. PRAZOS DE EDIÇÃO */}
                  <div
                    className={`ac-exec-card ${editionDeadlinesStats.overdue > 0 ? 'accent-rose' : 'accent-emerald'}`}
                    onClick={handleGoToDeadlines}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && handleGoToDeadlines()}
                  >
                    <div className="ac-exec-card-head">
                      <div className="ac-exec-card-title-wrap">
                        <span className="ac-exec-card-icon" style={{ color: editionDeadlinesStats.overdue > 0 ? '#fb7185' : '#34d399' }}>
                          {editionDeadlinesStats.overdue > 0 ? <AlertTriangle size={14} /> : <Film size={14} />}
                        </span>
                        <span className="ac-exec-card-label">Prazos de Pós-Produção</span>
                      </div>
                      <span className={`ac-exec-card-pill ${editionDeadlinesStats.overdue > 0 ? 'is-danger' : (editionDeadlinesStats.dueToday > 0 ? 'is-warning' : 'is-success')}`}>
                        {editionDeadlinesStats.overdue > 0 ? 'Atraso' : (editionDeadlinesStats.dueToday > 0 ? 'Hoje' : 'No Prazo')}
                      </span>
                    </div>
                    <div className="ac-exec-card-main">
                      <span className="ac-exec-card-val" style={{ color: editionDeadlinesStats.overdue > 0 ? '#fb7185' : undefined }}>
                        {editionDeadlinesStats.overdue > 0 ? editionDeadlinesStats.overdue : editionDeadlinesStats.inProgress}
                      </span>
                    </div>
                    <div className="ac-exec-card-sub">
                      <span>{editionDeadlinesStats.overdue} expirada(s) • {editionDeadlinesStats.inProgress} em edição</span>
                      <ArrowUpRight size={13} />
                    </div>
                  </div>

                  {/* 3. MISSÕES & FROTA */}
                  <div
                    className={`ac-exec-card ${computedReserveVehicles.length > 0 ? 'accent-rose' : 'accent-cyan'}`}
                    onClick={handleGoToField}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && handleGoToField()}
                  >
                    <div className="ac-exec-card-head">
                      <div className="ac-exec-card-title-wrap">
                        <span className="ac-exec-card-icon" style={{ color: '#38bdf8' }}><Compass size={14} /></span>
                        <span className="ac-exec-card-label">Missões &amp; Frota</span>
                      </div>
                      <span className={`ac-exec-card-pill ${computedReserveVehicles.length > 0 ? 'is-danger' : (activeFieldMissions.length > 0 ? 'is-info' : 'is-success')}`}>
                        {computedReserveVehicles.length > 0 ? `${computedReserveVehicles.length} Reserva` : (activeFieldMissions.length > 0 ? 'Em Campo' : 'Base')}
                      </span>
                    </div>
                    <div className="ac-exec-card-main">
                      <span className="ac-exec-card-val">{activeFieldMissions.length}</span>
                    </div>
                    <div className="ac-exec-card-sub">
                      <span>{scheduledTodayMissionsCount} agendada(s) hoje • {vehicles.length} viaturas</span>
                      <ArrowUpRight size={13} />
                    </div>
                  </div>

                  {/* 4. ALUGUÉIS & DEVOLUÇÕES */}
                  <div
                    className={`ac-exec-card ${rentalStats.overdue > 0 ? 'accent-rose' : 'accent-cyan'}`}
                    onClick={handleGoToRentals}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && handleGoToRentals()}
                  >
                    <div className="ac-exec-card-head">
                      <div className="ac-exec-card-title-wrap">
                        <span className="ac-exec-card-icon" style={{ color: '#22d3ee' }}><Camera size={14} /></span>
                        <span className="ac-exec-card-label">Aluguéis &amp; Devoluções</span>
                      </div>
                      <span className={`ac-exec-card-pill ${rentalStats.overdue > 0 ? 'is-danger' : (rentalStats.dueToday > 0 ? 'is-warning' : (rentalStats.active > 0 ? 'is-info' : 'is-success'))}`}>
                        {rentalStats.overdue > 0 ? 'Atraso' : (rentalStats.dueToday > 0 ? 'Vence Hoje' : (rentalStats.active > 0 ? 'Ativos' : 'Livre'))}
                      </span>
                    </div>
                    <div className="ac-exec-card-main">
                      <span className="ac-exec-card-val">{rentalStats.active}</span>
                    </div>
                    <div className="ac-exec-card-sub">
                      <span>{rentalStats.overdue} atraso • A receber: {formatBRL(rentalStats.totalReceivable)}</span>
                      <ArrowUpRight size={13} />
                    </div>
                  </div>
                </div>
              </div>

              {/* FAIXA 2: COMERCIAL (MEGA PRINT & MEGAFILMES) & FINANCEIRO */}
              <div className="ac-exec-band">
                <div className="ac-exec-band-label">
                  <span>Comercial (Mega Print &amp; MegaFilmes), Folha, Vales &amp; Despesas</span>
                </div>
                <div className="ac-exec-grid-4">
                  {/* 5. COMERCIAL MEGA PRINT */}
                  <div
                    className="ac-exec-card accent-magenta"
                    onClick={() => setAdminTab('commercial')}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && setAdminTab('commercial')}
                  >
                    <div className="ac-exec-card-head">
                      <div className="ac-exec-card-title-wrap">
                        <span className="ac-exec-card-icon" style={{ color: '#f472b6' }}><Building2 size={14} /></span>
                        <span className="ac-exec-card-label">Comercial Mega Print</span>
                      </div>
                      <span className="ac-exec-card-pill is-magenta">
                        {commercialStats.megaprint.activeOrdersCount} OS Ativa{commercialStats.megaprint.activeOrdersCount !== 1 ? 's' : ''}
                      </span>
                    </div>
                    <div className="ac-exec-card-main">
                      <span className="ac-exec-card-val is-money">{formatBRL(commercialStats.megaprint.totalRevenue)}</span>
                    </div>
                    <div className="ac-exec-card-sub">
                      <span>{commercialStats.megaprint.pendingQuotesCount} orç. pendente(s) • Rec.: {formatBRL(commercialStats.megaprint.totalReceivable)}</span>
                      <ArrowUpRight size={13} />
                    </div>
                  </div>

                  {/* 6. COMERCIAL MEGAFILMES */}
                  <div
                    className="ac-exec-card accent-gold"
                    onClick={() => setAdminTab('commercial')}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && setAdminTab('commercial')}
                  >
                    <div className="ac-exec-card-head">
                      <div className="ac-exec-card-title-wrap">
                        <span className="ac-exec-card-icon" style={{ color: '#fbbf24' }}><Film size={14} /></span>
                        <span className="ac-exec-card-label">Comercial MegaFilmes</span>
                      </div>
                      <span className="ac-exec-card-pill is-warning">
                        {commercialStats.megafilmes.activeOrdersCount} OS Ativa{commercialStats.megafilmes.activeOrdersCount !== 1 ? 's' : ''}
                      </span>
                    </div>
                    <div className="ac-exec-card-main">
                      <span className="ac-exec-card-val is-money">{formatBRL(commercialStats.megafilmes.totalRevenue)}</span>
                    </div>
                    <div className="ac-exec-card-sub">
                      <span>{commercialStats.megafilmes.pendingQuotesCount} orç. pendente(s) • Rec.: {formatBRL(commercialStats.megafilmes.totalReceivable)}</span>
                      <ArrowUpRight size={13} />
                    </div>
                  </div>

                  {/* 7. FOLHA & PAGAMENTOS */}
                  <div
                    className={`ac-exec-card ${payoutsStats.pendingCount > 0 ? 'accent-amber' : 'accent-emerald'}`}
                    onClick={handleGoToPayouts}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && handleGoToPayouts()}
                  >
                    <div className="ac-exec-card-head">
                      <div className="ac-exec-card-title-wrap">
                        <span className="ac-exec-card-icon" style={{ color: '#34d399' }}><DollarSign size={14} /></span>
                        <span className="ac-exec-card-label">Folha &amp; Pagamentos</span>
                      </div>
                      <span className={`ac-exec-card-pill ${payoutsStats.pendingCount > 0 ? 'is-warning' : 'is-success'}`}>
                        {payoutsStats.pendingCount > 0 ? `${payoutsStats.pendingCount} A Quitar` : '100% Quitado'}
                      </span>
                    </div>
                    <div className="ac-exec-card-main">
                      <span className="ac-exec-card-val is-money" style={{ color: payoutsStats.totalRemainingToPay > 0 ? '#fbbf24' : '#34d399' }}>
                        {formatBRL(payoutsStats.totalRemainingToPay)}
                      </span>
                    </div>
                    <div className="ac-exec-card-sub">
                      <span>Pago no mês: {formatBRL(payoutsStats.totalPaidMonth)} • {payoutsStats.paidCount} quitado(s)</span>
                      <ArrowUpRight size={13} />
                    </div>
                  </div>

                  {/* 8. VALES & DESPESAS DE CAMPO */}
                  <div
                    className="ac-exec-card accent-violet"
                    onClick={handleGoToPayouts}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => e.key === 'Enter' && handleGoToPayouts()}
                  >
                    <div className="ac-exec-card-head">
                      <div className="ac-exec-card-title-wrap">
                        <span className="ac-exec-card-icon" style={{ color: '#a78bfa' }}><Receipt size={14} /></span>
                        <span className="ac-exec-card-label">Vales &amp; Despesas Campo</span>
                      </div>
                      <span className={`ac-exec-card-pill ${payoutsStats.pendingExpensesCount > 0 ? 'is-warning' : 'is-info'}`}>
                        {payoutsStats.pendingExpensesCount > 0 ? `${payoutsStats.pendingExpensesCount} Desp. Pend.` : `${payoutsStats.advancesCount} Vale(s)`}
                      </span>
                    </div>
                    <div className="ac-exec-card-main">
                      <span className="ac-exec-card-val is-money">
                        {formatBRL(payoutsStats.totalAdvancesAmount + payoutsStats.totalExpensesAmount)}
                      </span>
                    </div>
                    <div className="ac-exec-card-sub">
                      <span>Vales: {formatBRL(payoutsStats.totalAdvancesAmount)} • Desp.: {formatBRL(payoutsStats.totalExpensesAmount)}</span>
                      <ArrowUpRight size={13} />
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* RADAR COMPACTO DE PÁGINA ÚNICA: DECISÕES IMEDIATAS & ATALHOS DIRETOS */}
            <div className="ac-overview-radar-grid">
              <div className="ac-overview-radar-box">
                <div className="ac-orb-head">
                  <strong><Scale size={14} style={{ color: '#fbbf24' }} /> Radar de Decisões Imediatas</strong>
                  <span>Prioridades aguardando ação da Diretoria</span>
                </div>
                <div className="ac-orb-list">
                  {pendingEditions.length > 0 && (
                    <button
                      type="button"
                      className="ac-orb-item is-amber"
                      onClick={() => { setAdminTab('approvals_pp'); setPpSubView('pending'); }}
                    >
                      <span className="ac-orb-dot" />
                      <span className="ac-orb-text">
                        <strong>{pendingEditions.length} entrega(s) de Pós-Produção</strong> aguardando validação final
                      </span>
                      <span className="ac-orb-cta">Avaliar no Kanban →</span>
                    </button>
                  )}
                  {pendingRequests.length > 0 && (
                    <button
                      type="button"
                      className="ac-orb-item is-amber"
                      onClick={() => { setAdminTab('approvals_hours'); setApprovalsSubView('pending'); }}
                    >
                      <span className="ac-orb-dot" />
                      <span className="ac-orb-text">
                        <strong>{pendingRequests.length} solicitação(ões) de Hora Extra</strong> pendentes de decisão
                      </span>
                      <span className="ac-orb-cta">Analisar →</span>
                    </button>
                  )}
                  {rentalStats.overdue > 0 && (
                    <button
                      type="button"
                      className="ac-orb-item is-rose"
                      onClick={() => setAdminTab('rentals')}
                    >
                      <span className="ac-orb-dot" />
                      <span className="ac-orb-text">
                        <strong>{rentalStats.overdue} locação(ões) de equipamento</strong> com devolução em atraso
                      </span>
                      <span className="ac-orb-cta">Ver Aluguéis →</span>
                    </button>
                  )}
                  {payoutsStats.pendingExpensesCount > 0 && (
                    <button
                      type="button"
                      className="ac-orb-item is-violet"
                      onClick={handleGoToPayouts}
                    >
                      <span className="ac-orb-dot" />
                      <span className="ac-orb-text">
                        <strong>{payoutsStats.pendingExpensesCount} despesa(s) de campo</strong> aguardando aprovação
                      </span>
                      <span className="ac-orb-cta">Conferir →</span>
                    </button>
                  )}
                  {pendingEditions.length === 0 && pendingRequests.length === 0 && rentalStats.overdue === 0 && payoutsStats.pendingExpensesCount === 0 && (
                    <div className="ac-orb-calm">
                      <CheckCircle2 size={16} style={{ color: '#34d399' }} />
                      <span>Nenhuma pendência crítica aguardando aprovação imediata no momento.</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="ac-overview-radar-box">
                <div className="ac-orb-head">
                  <strong><Compass size={14} style={{ color: '#38bdf8' }} /> Acesso Direto aos Módulos</strong>
                  <span>Abra cada área em tela cheia sem o painel acima</span>
                </div>
                <div className="ac-orb-shortcuts">
                  <button type="button" className="ac-orb-shortcut" onClick={() => setAdminTab('approvals_pp')}>
                    <Film size={14} style={{ color: '#fbbf24' }} />
                    <span>Kanban Pós-Produção</span>
                  </button>
                  <button type="button" className="ac-orb-shortcut" onClick={() => setAdminTab('commercial')}>
                    <Briefcase size={14} style={{ color: '#38bdf8' }} />
                    <span>Comercial Print &amp; Filmes</span>
                  </button>
                  <button type="button" className="ac-orb-shortcut" onClick={() => setAdminTab('payouts')}>
                    <DollarSign size={14} style={{ color: '#34d399' }} />
                    <span>Folha, Vales &amp; Diárias</span>
                  </button>
                  <button type="button" className="ac-orb-shortcut" onClick={() => setAdminTab('rentals')}>
                    <Camera size={14} style={{ color: '#22d3ee' }} />
                    <span>Aluguéis &amp; Acervo</span>
                  </button>
                  <button type="button" className="ac-orb-shortcut" onClick={() => setAdminTab('ranking')}>
                    <Trophy size={14} style={{ color: '#f59e0b' }} />
                    <span>Inteligência &amp; Ranking</span>
                  </button>
                  <button type="button" className="ac-orb-shortcut" onClick={handleGoToField}>
                    <Compass size={14} style={{ color: '#a78bfa' }} />
                    <span>Mapa &amp; Frotas ao Vivo</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* SUB-ABA 1: APROVAÇÕES DE PÓS-PRODUÇÃO (MATERIAIS E VÍDEOS)   */}
        {/* ============================================================ */}
        {adminTab === 'approvals_pp' && (
          <div className="ac-approvals-view">
            {/* Header com Filtros de Pendentes vs Histórico */}
            <div className="ac-approvals-toolbar">
              <div className="ac-filter-pills">
                <button
                  type="button"
                  className={`ac-pill-btn ${ppSubView === 'pending' ? 'active' : ''}`}
                  onClick={() => setPpSubView('pending')}
                >
                  <Clock size={14} />
                  <span>Pendentes de Decisão ({pendingEditions.length})</span>
                </button>
                <button
                  type="button"
                  className={`ac-pill-btn ${ppSubView === 'history' ? 'active' : ''}`}
                  onClick={() => setPpSubView('history')}
                >
                  <CheckCircle2 size={14} />
                  <span>Histórico Finalizado ({historyEditions.length})</span>
                </button>
              </div>

              {/* Seletor de Modo de Visualização: Kanban (Padrão) | Cards | Lista */}
              <div className="ac-view-mode-toggle" role="group" aria-label="Modo de visualização">
                <button
                  type="button"
                  className={`ac-vm-btn ${ppViewMode === 'kanban' ? 'active' : ''}`}
                  onClick={() => handleSetPpViewMode('kanban')}
                  title="Visualização em Fluxo / Quadro Kanban (Padrão)"
                >
                  <Kanban size={14} />
                  <span>Kanban</span>
                </button>
                <button
                  type="button"
                  className={`ac-vm-btn ${ppViewMode === 'cards' ? 'active' : ''}`}
                  onClick={() => handleSetPpViewMode('cards')}
                  title="Visualização em Cards Detalhados"
                >
                  <LayoutGrid size={14} />
                  <span>Cards</span>
                </button>
                <button
                  type="button"
                  className={`ac-vm-btn ${ppViewMode === 'list' ? 'active' : ''}`}
                  onClick={() => handleSetPpViewMode('list')}
                  title="Visualização em Lista / Tabela Executiva"
                >
                  <List size={14} />
                  <span>Lista</span>
                </button>
              </div>

              {/* Barra de Pesquisa */}
              <div className="ac-search-box">
                <Search size={14} className="ac-search-icon" />
                <input
                  type="text"
                  placeholder="Buscar por pauta, código, editor ou local..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="ac-search-input"
                />
                {searchTerm && (
                  <button type="button" onClick={() => setSearchTerm('')} className="ac-search-clear">
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>

            {/* Visualização em Quadro Kanban Completo (Com Destaque Executivo na Coluna 2) */}
            {ppViewMode === 'kanban' ? (
              <div className="ac-pp-kanban-board ac-pp-kanban-board-v2">
                {/* 1. Em Edição */}
                <div className="ac-pp-kanban-col col-tone-cyan">
                  <div className="ac-pp-kanban-header">
                    <div className="ac-kcol-head-left">
                      <span className="ac-kcol-icon-box">
                        <Clock size={15} />
                      </span>
                      <div className="ac-kcol-titles">
                        <span className="ac-pp-kanban-title">1. Em Edição</span>
                        <span className="ac-kcol-subtitle">Produção audiovisual em curso</span>
                      </div>
                    </div>
                    <span className="ac-pp-kanban-badge">{kanbanColumns.inProduction.length}</span>
                  </div>
                  <div className="ac-pp-kanban-cards">
                    {kanbanColumns.inProduction.length === 0 ? (
                      <div className="ac-empty-col">
                        <span className="ac-empty-col-icon">
                          <Film size={20} />
                        </span>
                        <strong>Nenhuma edição em andamento</strong>
                        <small>As novas pautas em pós-produção aparecerão aqui.</small>
                      </div>
                    ) : (
                      kanbanColumns.inProduction.map((m) => renderKanbanCard(m, 'in_production'))
                    )}
                  </div>
                </div>

                {/* 2. Aguardando Decisão (COLUNA HERO DE MÁXIMA IMPORTÂNCIA PARA A DIRETORIA) */}
                <div className={`ac-pp-kanban-col col-tone-decision-spotlight ${kanbanColumns.awaitingDecision.length > 0 ? 'has-pending-decisions' : ''}`}>
                  <div className="ac-pp-kanban-header">
                    <div className="ac-kcol-head-left">
                      <span className="ac-kcol-icon-box is-spotlight">
                        <Scale size={16} />
                      </span>
                      <div className="ac-kcol-titles">
                        <div className="ac-kcol-title-row">
                          <span className="ac-pp-kanban-title">2. Aguardando Decisão</span>
                          <span className="ac-kcol-priority-tag">AÇÃO DIRETORIA</span>
                        </div>
                        <span className="ac-kcol-subtitle">Entregas prontas para aprovação final</span>
                      </div>
                    </div>
                    <span className="ac-pp-kanban-badge is-spotlight-badge">
                      {kanbanColumns.awaitingDecision.length}
                    </span>
                  </div>
                  <div className="ac-pp-kanban-cards">
                    {kanbanColumns.awaitingDecision.length === 0 ? (
                      <div className="ac-empty-col is-spotlight-empty">
                        <span className="ac-empty-col-icon">
                          <CheckCircle2 size={22} />
                        </span>
                        <strong>Tudo decidido pela Diretoria!</strong>
                        <small>Nenhuma entrega aguardando aprovação neste momento.</small>
                      </div>
                    ) : (
                      kanbanColumns.awaitingDecision.map((m) => renderKanbanCard(m, 'awaiting_decision'))
                    )}
                  </div>
                </div>

                {/* 3. Ajustes / Reabertas */}
                <div className="ac-pp-kanban-col col-tone-rose">
                  <div className="ac-pp-kanban-header">
                    <div className="ac-kcol-head-left">
                      <span className="ac-kcol-icon-box">
                        <RotateCcw size={15} />
                      </span>
                      <div className="ac-kcol-titles">
                        <span className="ac-pp-kanban-title">3. Ajustes Solicitados</span>
                        <span className="ac-kcol-subtitle">Revisões devolvidas aos editores</span>
                      </div>
                    </div>
                    <span className="ac-pp-kanban-badge">{kanbanColumns.reopened.length}</span>
                  </div>
                  <div className="ac-pp-kanban-cards">
                    {kanbanColumns.reopened.length === 0 ? (
                      <div className="ac-empty-col">
                        <span className="ac-empty-col-icon is-calm">
                          <CheckCircle2 size={20} />
                        </span>
                        <strong>Nenhum ajuste pendente</strong>
                        <small>Nenhuma missão devolvida para correção no momento.</small>
                      </div>
                    ) : (
                      kanbanColumns.reopened.map((m) => renderKanbanCard(m, 'reopened'))
                    )}
                  </div>
                </div>

                {/* 4. Aprovadas & Finalizadas */}
                <div className="ac-pp-kanban-col col-tone-emerald">
                  <div className="ac-pp-kanban-header">
                    <div className="ac-kcol-head-left">
                      <span className="ac-kcol-icon-box">
                        <CheckCircle2 size={15} />
                      </span>
                      <div className="ac-kcol-titles">
                        <span className="ac-pp-kanban-title">4. Aprovadas</span>
                        <span className="ac-kcol-subtitle">Concluídas e homologadas</span>
                      </div>
                    </div>
                    <span className="ac-pp-kanban-badge">{kanbanColumns.approved.length}</span>
                  </div>
                  <div className="ac-pp-kanban-cards">
                    {kanbanColumns.approved.length === 0 ? (
                      <div className="ac-empty-col">
                        <span className="ac-empty-col-icon">
                          <CheckCircle2 size={20} />
                        </span>
                        <strong>Nenhuma aprovada no filtro</strong>
                        <small>As pós-produções homologadas ficam arquivadas aqui.</small>
                      </div>
                    ) : (
                      kanbanColumns.approved.map((m) => renderKanbanCard(m, 'approved'))
                    )}
                  </div>
                </div>
              </div>
            ) : displayedEditions.length === 0 ? (
              <div className="ac-empty-card">
                <div className="ac-empty-icon-box">
                  {ppSubView === 'pending' ? <CheckCircle2 size={42} className="text-emerald" /> : <Film size={42} className="text-muted" />}
                </div>
                <h3>
                  {ppSubView === 'pending'
                    ? 'Nenhuma Pós-Produção Pendente de Aprovação!'
                    : 'Nenhum histórico de pós-produção encontrado.'}
                </h3>
                <p>
                  {ppSubView === 'pending'
                    ? 'Todas as filmagens concluídas em campo cujos materiais foram entregues pelos editores já foram avaliadas.'
                    : 'Nenhuma missão finalizada corresponde aos filtros informados.'}
                </p>
              </div>
            ) : ppSubView === 'history' ? (
              /* ============================================================ */
              /* HISTÓRICO DE APROVAÇÃO EM LISTA COM DIA E HORA DA APROVAÇÃO  */
              /* ============================================================ */
              <div className="ac-pp-history-list-wrap">
                <div className="ac-pp-history-list-header">
                  <div className="aphl-col aphl-col-mission">Missão &amp; Pauta</div>
                  <div className="aphl-col aphl-col-editors">Editores &amp; Entregas (Dia e Hora)</div>
                  <div className="aphl-col aphl-col-approval">Aprovação da Diretoria (Dia e Hora)</div>
                  <div className="aphl-col aphl-col-server">Pasta no Servidor</div>
                  <div className="aphl-col aphl-col-actions">Ações</div>
                </div>

                <div className="ac-pp-history-list-rows">
                  {displayedEditions.map((mission) => {
                    const mCode = getMissionCode(mission, missions);
                    const isOverdue = Boolean(mission.isOverdue || mission.editionDeliveryStatus === 'Atrasado' || mission.editionDeliveryStatus === 'Fora do Prazo');
                    const assignedEditors = resolveMissionEditors(mission, members);
                    const deliverySummary = getMissionEditionDeliverySummary(mission, members);

                    // Encontra o último evento APPROVED no editionHistory
                    const lastApprovedEvent = Array.isArray(mission.editionHistory)
                      ? [...mission.editionHistory].reverse().find((ev) => ev && ev.type === 'APPROVED')
                      : null;

                    const approvedAtRaw = lastApprovedEvent?.timestamp || mission.updatedAt || mission.editionCompletedAt || null;
                    const approvedAtStr = formatDeliveryDateTimeBR(approvedAtRaw);
                    const approvedByStr = lastApprovedEvent?.user || 'Administrador';

                    // Extrai caminho principal do servidor
                    const lastConcludeEvent = Array.isArray(mission.editionHistory)
                      ? [...mission.editionHistory].reverse().find((ev) => ev && (ev.type === 'CONCLUDED' || ev.type === 'COMPLETED' || ev.serverFilePath))
                      : null;
                    const firstEditorWithPath = assignedEditors
                      .map((ed) => deliverySummary.deliveryMap[String(ed.id)]?.serverFilePath)
                      .find(Boolean);
                    const serverPath = mission.serverFilePath || firstEditorWithPath || lastConcludeEvent?.serverFilePath || null;

                    return (
                      <div key={mission.id} className="ac-pp-history-row">
                        {/* 1. Missão & Pauta */}
                        <div className="aphl-cell aphl-col-mission">
                          <div className="aphl-mission-top">
                            <button
                              type="button"
                              className="ac-rc-code ac-mission-trigger-code"
                              onClick={() => handleOpenMissionDetails(mission)}
                              title="Clique para abrir os detalhes completos da missão"
                            >
                              #{mCode}
                            </button>
                            <span className="ac-rc-status-pill status-approved">
                              <span className="ac-status-dot" />
                              Missão Finalizada
                            </span>
                            <span className={`ac-pp-status-badge ${isOverdue ? 'overdue' : 'ontime'}`} style={{ fontSize: '0.68rem', padding: '2px 7px' }}>
                              {isOverdue ? '⚠️ Fora do Prazo' : '✅ No Prazo'}
                            </span>
                          </div>
                          <button
                            type="button"
                            className="aphl-mission-title ac-mission-trigger-title"
                            onClick={() => handleOpenMissionDetails(mission)}
                            title="Clique para abrir os detalhes completos da missão"
                          >
                            {mission.description}
                          </button>
                          <div className="aphl-mission-meta">
                            <span>
                              <Calendar size={12} className="text-amber" /> {formatDateBR(mission.date)}
                              {mission.departureTime ? ` (${mission.departureTime})` : ''}
                            </span>
                            <span>
                              <MapPin size={12} className="text-amber" />{' '}
                              <span title={mission.locationName || mission.address || ''}>
                                {stripRawGpsFromLocation(mission.locationName || mission.address)}
                              </span>
                            </span>
                          </div>
                        </div>

                        {/* 2. Editores & Entregas (Dia e Hora) */}
                        <div className="aphl-cell aphl-col-editors">
                          {assignedEditors.length > 0 ? (
                            <div className="aphl-editors-stack">
                              {assignedEditors.map((ed) => {
                                const edDeliv = deliverySummary.deliveryMap[String(ed.id)];
                                const isDone = edDeliv && edDeliv.status === 'delivered';
                                const delivStr = formatDeliveryDateTimeBR(
                                  edDeliv?.deliveredAt || mission.editionCompletedAt || lastConcludeEvent?.timestamp
                                );
                                return (
                                  <div key={ed.id} className="aphl-editor-item">
                                    <div className="aphl-editor-name-row">
                                      <div className="ac-list-editor-avatar">
                                        {getPersonInitials(ed.name)}
                                      </div>
                                      <strong>{ed.name}</strong>
                                      <div className="pp-editor-task-pills" style={{ marginTop: 0 }}>
                                        {(ed.postProdTasks || ['video']).includes('photo') && (
                                          <span className="pp-task-pill is-compact is-photo">📸 Fotos</span>
                                        )}
                                        {(ed.postProdTasks || ['video']).includes('video') && (
                                          <span className="pp-task-pill is-compact is-video">🎬 Vídeos</span>
                                        )}
                                      </div>
                                      <span className={`aphl-ed-badge ${isDone ? 'done' : 'pending'}`}>
                                        {isDone ? '✓ Entregou' : '⏳ Pendente'}
                                      </span>
                                    </div>
                                    {delivStr && (
                                      <div className="aphl-editor-time">
                                        <Clock size={11} />
                                        <span>Entregue em: <strong>{delivStr}</strong></span>
                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <span className="text-muted" style={{ fontSize: '0.78rem' }}>
                              {mission.editionCompletedBy || mission.editorNamesDisplay || 'Editor Responsável'}
                            </span>
                          )}
                        </div>

                        {/* 3. Aprovação da Diretoria (Dia e Hora) */}
                        <div className="aphl-cell aphl-col-approval">
                          <div className="aphl-approval-badge-box">
                            <div className="aphl-approval-status-line">
                              <CheckCircle2 size={14} className="text-emerald" />
                              <strong>Aprovada e Finalizada</strong>
                            </div>
                            <div className="aphl-approval-datetime">
                              <Clock size={12} className="text-cyan" />
                              <span>
                                Dia e Hora: <strong>{approvedAtStr || formatDateBR(mission.date)}</strong>
                              </span>
                            </div>
                            <div className="aphl-approval-by">
                              <ShieldCheck size={12} className="text-amber" />
                              <span>Por: <strong>{approvedByStr}</strong></span>
                            </div>
                          </div>
                        </div>

                        {/* 4. Pasta no Servidor */}
                        <div className="aphl-cell aphl-col-server">
                          {serverPath ? (
                            <div className="aphl-server-box">
                              <code className="aphl-server-code" title={serverPath}>
                                {serverPath}
                              </code>
                              <button
                                type="button"
                                className="ac-btn-copy-path"
                                onClick={() => handleCopyServerPath(serverPath, `hist-${mission.id}`)}
                                title="Copiar caminho da pasta no servidor"
                              >
                                {copiedPathId === `hist-${mission.id}` ? (
                                  <>
                                    <Check size={12} className="text-emerald" />
                                    <span>Copiado!</span>
                                  </>
                                ) : (
                                  <>
                                    <Copy size={12} />
                                    <span>Copiar</span>
                                  </>
                                )}
                              </button>
                            </div>
                          ) : (
                            <span className="text-muted" style={{ fontSize: '0.76rem' }}>Não informado</span>
                          )}
                        </div>

                        {/* 5. Ações (Auditoria & Reabrir) */}
                        <div className="aphl-cell aphl-col-actions">
                          <button
                            type="button"
                            className="ac-btn-history"
                            onClick={() => setSelectedHistoryMission(mission)}
                            title="Ver histórico e auditoria completa da missão"
                          >
                            <History size={13} />
                            <span>Auditoria</span>
                          </button>

                          <button
                            type="button"
                            className="ac-btn-reject aphl-btn-reopen"
                            onClick={() => setReopenModal({
                              isOpen: true,
                              mission,
                              reason: '',
                              hasNewDeadline: false,
                              newDeadlineDate: mission.deliveryDeadlineDate || '',
                              newDeadlineTime: mission.deliveryDeadlineTime || '18:00',
                            })}
                            title="Reabrir esta missão finalizada e deixar em aberto novamente as entregas da pós-produção"
                          >
                            <RotateCcw size={13} />
                            <span>Reabrir</span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : ppViewMode === 'list' ? (
              /* ============================================================ */
              /* VISUALIZAÇÃO EM LISTA / TABELA EXECUTIVA ALINHADA V2         */
              /* ============================================================ */
              <div className="ac-pp-table-wrap ac-pp-table-wrap-v2">
                <table className="ac-pp-table ac-pp-table-v2">
                  <thead>
                    <tr>
                      <th className="col-w-code">Código &amp; Status</th>
                      <th className="col-w-mission">Pauta &amp; Local</th>
                      <th className="col-w-date">Data da Pauta</th>
                      <th className="col-w-editors">Editores &amp; Entregas</th>
                      <th className="col-w-deadline">Prazo de Entrega</th>
                      <th className="col-w-server">Servidor / Pasta</th>
                      <th className="col-w-actions">Ações de Decisão</th>
                    </tr>
                  </thead>
                  <tbody>
                    {displayedEditions.map((mission) => {
                      const mCode = getMissionCode(mission, missions);
                      const isPending = mission.missionStatus !== 'Finalizada' && mission.missionStatus !== 'Finalizado' && mission.missionStatus !== 'Concluída';
                      const isOverdue = Boolean(mission.isOverdue || mission.editionDeliveryStatus === 'Atrasado');
                      const todayStr = new Date().toISOString().split('T')[0];
                      const isDueToday = mission.deliveryDeadlineDate === todayStr;

                      const assignedEditors = resolveMissionEditors(mission, members);
                      const deliverySummary = getMissionEditionDeliverySummary(mission, members);

                      const lastConcludeEvent = Array.isArray(mission.editionHistory)
                        ? [...mission.editionHistory].reverse().find((ev) => ev.type === 'CONCLUDED' || ev.serverFilePath || ev.message)
                        : null;
                      const firstEditorWithPath = assignedEditors
                        .map((ed) => deliverySummary.deliveryMap[String(ed.id)]?.serverFilePath)
                        .find(Boolean);
                      const serverPath = mission.serverFilePath || firstEditorWithPath || lastConcludeEvent?.serverFilePath || null;
                      const rawLocation = mission.locationName || mission.address || 'Local não definido';
                      const cleanLocation = stripRawGpsFromLocation(rawLocation);

                      return (
                        <tr key={mission.id} className="ac-pp-tr-v2">
                          {/* 1. Código & Status */}
                          <td className="td-code-status">
                            <div className="ac-list-code-stack">
                              <button
                                type="button"
                                className="ac-rc-code ac-list-code-tag ac-mission-trigger-code"
                                onClick={() => handleOpenMissionDetails(mission)}
                                title="Clique para abrir os detalhes completos da missão"
                              >
                                #{mCode}
                              </button>
                              <span className={`ac-list-status-pill ${isPending ? 'is-awaiting' : 'is-done'}`}>
                                <span className="ac-list-status-dot" />
                                {isPending ? 'Aguardando' : 'Finalizada'}
                              </span>
                            </div>
                          </td>

                          {/* 2. Pauta & Local */}
                          <td className="td-mission-info">
                            <div className="ac-list-mission-stack">
                              <button
                                type="button"
                                className="ac-pp-row-title ac-mission-trigger-title"
                                onClick={() => handleOpenMissionDetails(mission)}
                                title="Clique para abrir os detalhes completos da missão"
                              >
                                {mission.description}
                              </button>
                              <div className="ac-list-loc-line" title={rawLocation}>
                                <MapPin size={12} className="text-amber" />
                                <span>{cleanLocation}</span>
                              </div>
                            </div>
                          </td>

                          {/* 3. Data da Pauta */}
                          <td className="td-mission-date">
                            <div className="ac-list-date-stack">
                              <div className="ac-pp-row-date">
                                <Calendar size={13} className="text-amber" />
                                <span>{formatDateBR(mission.date)}</span>
                              </div>
                              {mission.departureTime && (
                                <div className="ac-list-time-sub">
                                  <Clock size={11} className="text-cyan" />
                                  <span>Saída às {mission.departureTime}</span>
                                </div>
                              )}
                            </div>
                          </td>

                          {/* 4. Editores & Entregas */}
                          <td className="td-editors">
                            {assignedEditors.length > 0 ? (
                              <div className="ac-list-editors-stack">
                                {assignedEditors.map((ed) => {
                                  const edDeliv = deliverySummary.deliveryMap[String(ed.id)];
                                  const isDone = edDeliv && edDeliv.status === 'delivered';
                                  const delivTimeStr = isDone && edDeliv?.deliveredAt
                                    ? formatDeliveryDateTimeBR(edDeliv.deliveredAt)
                                    : '';
                                  return (
                                    <div key={ed.id} className="ac-list-editor-cardlet">
                                      <div className="ac-list-editor-avatar">
                                        {getPersonInitials(ed.name)}
                                      </div>
                                      <div className="ac-list-editor-meta">
                                        <span className="ac-list-editor-name">{ed.name}</span>
                                        <div className="pp-editor-task-pills">
                                          {(ed.postProdTasks || ['video']).includes('photo') && (
                                            <span className="pp-task-pill is-compact is-photo">📸 Fotos</span>
                                          )}
                                          {(ed.postProdTasks || ['video']).includes('video') && (
                                            <span className="pp-task-pill is-compact is-video">🎬 Vídeos</span>
                                          )}
                                        </div>
                                        {delivTimeStr && (
                                          <span className="ac-list-editor-time" title={`Entregue em ${delivTimeStr}`}>
                                            Entregue {delivTimeStr}
                                          </span>
                                        )}
                                      </div>
                                      <span className={`ac-deliv-badge ac-list-deliv-pill ${isDone ? 'done' : 'pending'}`}>
                                        {isDone ? '✓ Entregue' : '⏳ Pendente'}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <span className="ac-list-muted-empty">Sem editores vinculados</span>
                            )}
                          </td>

                          {/* 5. Prazo de Entrega */}
                          <td className="td-deadline">
                            {mission.deliveryDeadlineDate ? (
                              <div className="ac-list-deadline-stack">
                                <span className="ac-list-deadline-date">
                                  {formatDateBR(mission.deliveryDeadlineDate)}{' '}
                                  <small>às {mission.deliveryDeadlineTime || '18:00'}</small>
                                </span>
                                <span className={`ac-deadline-chip ${isOverdue ? 'overdue' : (isDueToday ? 'today' : 'ontime')}`}>
                                  {isOverdue ? '⚠️ Atrasado' : (isDueToday ? '⏰ Hoje' : '✓ No Prazo')}
                                </span>
                              </div>
                            ) : (
                              <span className="ac-list-muted-empty">Não estipulado</span>
                            )}
                          </td>

                          {/* 6. Servidor / Pasta */}
                          <td className="td-server">
                            {serverPath ? (
                              <div className="ac-list-server-capsule" title={serverPath}>
                                <HardDrive size={13} className="ac-list-server-icon" />
                                <code className="ac-list-server-path">{formatSmartServerPath(serverPath)}</code>
                                <button
                                  type="button"
                                  className={`ac-list-copy-btn ${copiedPathId === `table-${mission.id}` ? 'is-copied' : ''}`}
                                  onClick={() => handleCopyServerPath(serverPath, `table-${mission.id}`)}
                                  title="Copiar caminho completo da pasta no servidor"
                                >
                                  {copiedPathId === `table-${mission.id}` ? (
                                    <>
                                      <Check size={11} />
                                      <span>Copiado</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy size={11} />
                                      <span>Copiar</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            ) : (
                              <span className="ac-list-muted-empty">Não informado</span>
                            )}
                          </td>

                          {/* 7. Ações de Decisão */}
                          <td className="td-actions">
                            <div className="ac-list-actions-bar">
                              <button
                                type="button"
                                className="ac-list-btn-approve"
                                onClick={() => handleApproveEdition(mission)}
                                title="Aprovar entrega e finalizar pós-produção"
                              >
                                <Check size={13} strokeWidth={2.6} />
                                <span>Aprovar</span>
                              </button>

                              <button
                                type="button"
                                className="ac-list-btn-reject"
                                onClick={() => setReopenModal({
                                  isOpen: true,
                                  mission,
                                  reason: '',
                                  hasNewDeadline: false,
                                  newDeadlineDate: mission.deliveryDeadlineDate || '',
                                  newDeadlineTime: mission.deliveryDeadlineTime || '18:00',
                                })}
                                title="Rejeitar e solicitar ajustes aos editores"
                              >
                                <RotateCcw size={12} />
                                <span>Rejeitar</span>
                              </button>

                              <button
                                type="button"
                                className="ac-list-btn-audit"
                                onClick={() => setSelectedHistoryMission(mission)}
                                title="Auditoria completa da missão"
                              >
                                <History size={13} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : (
              <div className="ac-requests-grid ac-pp-grid ac-pp-minimal-grid">
                {displayedEditions.map((mission) => {
                  const mCode = getMissionCode(mission, missions);
                  const isPending = mission.missionStatus !== 'Finalizada' && mission.missionStatus !== 'Finalizado' && mission.missionStatus !== 'Concluída';
                  const isOverdue = Boolean(mission.isOverdue || mission.editionDeliveryStatus === 'Atrasado');
                  const todayStr = new Date().toISOString().split('T')[0];
                  const isDueToday = mission.deliveryDeadlineDate === todayStr;

                  const assignedEditors = resolveMissionEditors(mission, members);
                  const deliverySummary = getMissionEditionDeliverySummary(mission, members);

                  const lastConcludeEvent = Array.isArray(mission.editionHistory)
                    ? [...mission.editionHistory].reverse().find((ev) => ev.type === 'CONCLUDED' || ev.serverFilePath || ev.message)
                    : null;
                  const fallbackMessage = lastConcludeEvent?.message || mission.editorMessage || null;
                  const fallbackServerPath = mission.serverFilePath || lastConcludeEvent?.serverFilePath || null;

                  // Coleta editores normalizados + deduplica caminhos do servidor e observações repetidas
                  const editorRows = assignedEditors.length > 0
                    ? assignedEditors.map((ed) => {
                        const edDeliv = deliverySummary.deliveryMap[String(ed.id)];
                        const isDone = Boolean(edDeliv && edDeliv.status === 'delivered');
                        const deliveredAtStr = isDone && edDeliv?.deliveredAt
                          ? formatDeliveryDateTimeBR(edDeliv.deliveredAt)
                          : '';
                        return {
                          id: String(ed.id),
                          name: ed.name,
                          initials: getPersonInitials(ed.name),
                          isDone,
                          deliveredAtStr,
                          path: edDeliv?.serverFilePath ? String(edDeliv.serverFilePath).trim() : '',
                          note: edDeliv?.notes ? String(edDeliv.notes).trim() : '',
                        };
                      })
                    : [
                        {
                          id: 'fallback-ed',
                          name:
                            mission.editionCompletedBy ||
                            mission.editorNamesDisplay ||
                            mission.editorName ||
                            'Editor Responsável',
                          initials: getPersonInitials(
                            mission.editionCompletedBy || mission.editorNamesDisplay || mission.editorName || 'ED'
                          ),
                          isDone: true,
                          deliveredAtStr: formatDeliveryDateTimeBR(
                            mission.editionCompletedAt || lastConcludeEvent?.timestamp
                          ),
                          path: fallbackServerPath ? String(fallbackServerPath).trim() : '',
                          note: fallbackMessage ? String(fallbackMessage).trim() : '',
                        },
                      ];

                  const allPaths = [
                    ...editorRows.map((r) => r.path).filter(Boolean),
                    ...(fallbackServerPath ? [String(fallbackServerPath).trim()] : []),
                  ];
                  const uniquePaths = Array.from(new Set(allPaths));

                  const allNotes = [
                    ...editorRows.map((r) => r.note).filter(Boolean),
                    ...(fallbackMessage ? [String(fallbackMessage).trim()] : []),
                  ];
                  const uniqueNotes = Array.from(new Set(allNotes));

                  const rawLoc = mission.locationName || mission.address || 'Local não definido';
                  const cleanLoc = stripRawGpsFromLocation(rawLoc);

                  return (
                    <article
                      key={mission.id}
                      className={`ac-pp-minimal-card ${isPending ? 'is-pending' : 'is-finalized'}`}
                    >
                      {/* 1. TOPO MINIMALISTA: CÓDIGO CLICÁVEL, STATUS E AUDITORIA DISCRETA */}
                      <div className="ac-ppm-top">
                        <div className="ac-ppm-top-left">
                          <button
                            type="button"
                            className="ac-rc-code ac-ppm-code ac-mission-trigger-code"
                            onClick={() => handleOpenMissionDetails(mission)}
                            title="Clique para abrir os detalhes completos da missão"
                          >
                            #{mCode}
                          </button>
                          <span className={`ac-ppm-status-pill ${isPending ? 'is-awaiting' : 'is-done'}`}>
                            <span className="ac-ppm-status-dot" />
                            {isPending ? 'Aguardando Decisão' : 'Finalizada'}
                          </span>
                        </div>

                        <button
                          type="button"
                          className="ac-ppm-audit-btn"
                          onClick={() => setSelectedHistoryMission(mission)}
                          title="Histórico e auditoria da pós-produção"
                        >
                          <History size={13} />
                        </button>
                      </div>

                      {/* 2. TÍTULO DA MISSÃO CLICÁVEL + DATA & LOCAL ENXUTOS */}
                      <div className="ac-ppm-header-body">
                        <button
                          type="button"
                          className="ac-ppm-title ac-mission-trigger-title"
                          onClick={() => handleOpenMissionDetails(mission)}
                          title="Clique para ver todos os detalhes da missão (equipe, viatura, horários e rota)"
                        >
                          <span>{mission.description}</span>
                          <ArrowUpRight size={14} className="ac-ppm-title-arrow" />
                        </button>

                        <div className="ac-ppm-meta-line">
                          <span className="ac-ppm-meta-item">
                            <Calendar size={12} className="text-amber" />
                            <span>{formatDateBR(mission.date)}</span>
                          </span>
                          <span className="ac-ppm-meta-sep">•</span>
                          <span className="ac-ppm-meta-item is-loc" title={rawLoc}>
                            <MapPin size={12} className="text-amber" />
                            <span>{cleanLoc}</span>
                          </span>
                        </div>
                      </div>

                      {/* 3. FAIXA ENXUTA DE PRAZO DE EDIÇÃO */}
                      <div className="ac-ppm-deadline-strip">
                        <div className="ac-ppm-deadline-left">
                          <span className="ac-ppm-deadline-label">Prazo de Edição</span>
                          <strong className="ac-ppm-deadline-val">
                            {mission.deliveryDeadlineDate
                              ? `${formatDateBR(mission.deliveryDeadlineDate)} às ${mission.deliveryDeadlineTime || '18:00'}`
                              : 'Não estipulado'}
                          </strong>
                        </div>
                        <span className={`ac-deadline-chip ${isOverdue ? 'overdue' : (isDueToday ? 'today' : 'ontime')}`}>
                          {isOverdue ? '⚠️ Atrasado' : (isDueToday ? '⏰ Hoje' : '✓ No Prazo')}
                        </span>
                      </div>

                      {/* 4. LISTA LIMPA E ELEGANTE DE EDITORES RESPONSÁVEIS */}
                      <div className="ac-ppm-editors-list">
                        {editorRows.map((ed) => (
                          <div key={ed.id} className="ac-ppm-editor-row">
                            <div className="ac-list-editor-avatar">{ed.initials}</div>
                            <div className="ac-ppm-editor-info">
                              <strong className="ac-ppm-editor-name">{ed.name}</strong>
                              {ed.deliveredAtStr && (
                                <span className="ac-ppm-editor-time">Entregue em {ed.deliveredAtStr}</span>
                              )}
                            </div>
                            <span className={`ac-deliv-badge ac-list-deliv-pill ${ed.isDone ? 'done' : 'pending'}`}>
                              {ed.isDone ? '✓ Entregue' : '⏳ Pendente'}
                            </span>
                          </div>
                        ))}
                      </div>

                      {/* 5. PASTA NO SERVIDOR (SEM REPETIÇÃO) + OBSERVAÇÃO DO EDITOR (SE HOUVER) */}
                      {(uniquePaths.length > 0 || uniqueNotes.length > 0) && (
                        <div className="ac-ppm-deliverables-box">
                          {uniquePaths.map((pStr, pIdx) => {
                            const copyKey = `card-p-${mission.id}-${pIdx}`;
                            return (
                              <div key={copyKey} className="ac-ppm-server-row" title={pStr}>
                                <HardDrive size={13} className="ac-ppm-server-icon" />
                                <code className="ac-ppm-server-code">{formatSmartServerPath(pStr, 42)}</code>
                                <button
                                  type="button"
                                  className={`ac-list-copy-btn ${copiedPathId === copyKey ? 'is-copied' : ''}`}
                                  onClick={() => handleCopyServerPath(pStr, copyKey)}
                                  title="Copiar caminho completo da pasta no servidor"
                                >
                                  {copiedPathId === copyKey ? (
                                    <>
                                      <Check size={11} />
                                      <span>Copiado</span>
                                    </>
                                  ) : (
                                    <>
                                      <Copy size={11} />
                                      <span>Copiar</span>
                                    </>
                                  )}
                                </button>
                              </div>
                            );
                          })}

                          {uniqueNotes.map((noteStr, nIdx) => (
                            <div key={`note-${mission.id}-${nIdx}`} className="ac-ppm-note-row">
                              <MessageSquare size={12} className="text-amber" />
                              <span>&ldquo;{noteStr}&rdquo;</span>
                            </div>
                          ))}
                        </div>
                      )}

                      {/* 6. RODAPÉ DE DECISÃO MINIMALISTA E ELEGANTE */}
                      {isPending ? (
                        <div className="ac-ppm-footer">
                          <button
                            type="button"
                            className="ac-ppm-btn-reject"
                            onClick={() => setReopenModal({
                              isOpen: true,
                              mission,
                              reason: '',
                              hasNewDeadline: false,
                              newDeadlineDate: mission.deliveryDeadlineDate || '',
                              newDeadlineTime: mission.deliveryDeadlineTime || '18:00',
                            })}
                            title="Solicitar ajustes e reabrir prazo aos editores"
                          >
                            <RotateCcw size={13} />
                            <span>Solicitar Ajuste</span>
                          </button>

                          <button
                            type="button"
                            className="ac-ppm-btn-approve"
                            onClick={() => handleApproveEdition(mission)}
                            title="Aprovar material entregue e finalizar pós-produção"
                          >
                            <Check size={14} strokeWidth={2.6} />
                            <span>Aprovar Entrega</span>
                          </button>
                        </div>
                      ) : (
                        <div className="ac-ppm-footer is-finalized-footer">
                          <span className="ac-kcard-finalized-tag">
                            <CheckCircle2 size={14} />
                            <span>Pós-Produção Homologada</span>
                          </span>
                          <button
                            type="button"
                            className="ac-kcard-btn-reopen-discreet"
                            onClick={() => setReopenModal({
                              isOpen: true,
                              mission,
                              reason: '',
                              hasNewDeadline: false,
                              newDeadlineDate: mission.deliveryDeadlineDate || '',
                              newDeadlineTime: mission.deliveryDeadlineTime || '18:00',
                            })}
                            title="Reabrir pós-produção para solicitar revisão"
                          >
                            <RotateCcw size={11} />
                            <span>Reabrir</span>
                          </button>
                        </div>
                      )}
                    </article>
                  );
                })}

                {/* Cards temporários elegantes para preencher as 3 colunas quando houver 0, 1 ou 2 cards */}
                {displayedEditions.length < 3 &&
                  Array.from({ length: 3 - displayedEditions.length }).map((_, slotIdx) => {
                    const posNum = String(displayedEditions.length + slotIdx + 1).padStart(2, '0');
                    const isAllClear = displayedEditions.length === 0;
                    const hasSearch = Boolean(searchTerm && searchTerm.trim());

                    let slotBadge = `POSIÇÃO ${posNum}`;
                    let statusTag = ppSubView === 'pending' ? 'FILA LIVRE' : 'SEM REGISTROS';
                    let title = 'Sem Produções Pendentes';
                    let desc = 'Por hora, não há novas entregas aguardando validação nesta posição. Assim que um editor concluir, o card aparecerá aqui.';

                    if (hasSearch) {
                      title = 'Nenhum Resultado';
                      desc = 'Nenhuma produção corresponde ao termo pesquisado nesta coluna.';
                      statusTag = 'FILTRO';
                    } else if (ppSubView !== 'pending') {
                      title = isAllClear ? 'Histórico Vazio por Hora' : 'Espaço do Histórico';
                      desc = 'As produções aprovadas e concluídas pela gestão ficam listadas automaticamente nesta área.';
                    } else if (!isAllClear) {
                      title = 'Espaço Livre para Validação';
                      desc = 'Por hora, não há outras produções pendentes de validação. Novas entregas aparecerão aqui automaticamente.';
                    } else {
                      slotBadge = `ILHA DE EDIÇÃO • 0${slotIdx + 1}`;
                      title = 'Por hora, tudo validado!';
                      desc = 'Não há produções pendentes de validação no momento. Quando um editor enviar material finalizado, ele aparecerá aqui.';
                    }

                    return (
                      <div
                        key={`pp-empty-slot-${ppSubView}-${posNum}`}
                        className={`pp-empty-slot-card ${isAllClear ? 'is-primary-empty' : 'is-filler-slot'}`}
                      >
                        <div className="pes-top-bar">
                          <span className="pes-box-tag">{slotBadge}</span>
                          <span className="pes-status-tag">{statusTag}</span>
                        </div>

                        {/* Arte Blueprint Minimalista da Ilha de Pós-Produção */}
                        <div className="pes-artwork-wrap" aria-hidden="true">
                          <div className="pes-spotlight-glow" />
                          <svg
                            viewBox="0 0 240 132"
                            className="pes-blueprint-svg"
                            fill="none"
                            xmlns="http://www.w3.org/2000/svg"
                          >
                            {/* Monitor / Ilha de Edição */}
                            <rect
                              x="44"
                              y="22"
                              width="152"
                              height="84"
                              rx="10"
                              stroke="currentColor"
                              strokeWidth="1.8"
                              strokeDasharray="5 4"
                            />
                            {/* Barra superior do monitor */}
                            <line
                              x1="56"
                              y1="36"
                              x2="184"
                              y2="36"
                              stroke="currentColor"
                              strokeWidth="1.2"
                              strokeOpacity="0.45"
                            />
                            <circle cx="58" cy="29" r="2" fill="currentColor" fillOpacity="0.6" />
                            <circle cx="65" cy="29" r="2" fill="currentColor" fillOpacity="0.4" />
                            <circle cx="72" cy="29" r="2" fill="currentColor" fillOpacity="0.3" />

                            {/* Faixas da Timeline */}
                            <rect x="58" y="76" width="52" height="8" rx="3" stroke="currentColor" strokeWidth="1.2" strokeOpacity="0.55" />
                            <rect x="116" y="76" width="66" height="8" rx="3" stroke="#f59e0b" strokeWidth="1.2" strokeOpacity="0.65" />
                            <rect x="58" y="89" width="84" height="7" rx="3" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.4" />
                            <rect x="148" y="89" width="34" height="7" rx="3" stroke="currentColor" strokeWidth="1.1" strokeOpacity="0.35" />

                            {/* Check de Validação Central */}
                            <circle cx="120" cy="56" r="13" stroke="#10b981" strokeWidth="1.7" strokeDasharray="3 2" />
                            <path
                              d="M114.5 56 L118.2 59.8 L126 52"
                              stroke="#34d399"
                              strokeWidth="2"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                            />

                            {/* Base do Monitor */}
                            <path
                              d="M106 106 L102 117 H138 L134 106"
                              stroke="currentColor"
                              strokeWidth="1.5"
                              strokeOpacity="0.55"
                              strokeLinecap="round"
                            />
                            <line
                              x1="84"
                              y1="118"
                              x2="156"
                              y2="118"
                              stroke="currentColor"
                              strokeWidth="1.6"
                              strokeDasharray="4 3"
                              strokeOpacity="0.45"
                            />
                          </svg>
                        </div>

                        <div className="pes-content">
                          <strong className="pes-title">{title}</strong>
                          <p className="pes-desc">{desc}</p>
                        </div>

                        <div className="pes-footer">
                          <span className="pes-pill">
                            <CheckCircle2 size={13} />
                            <span>{ppSubView === 'pending' ? 'Monitoramento Automático' : 'Arquivo Sincronizado'}</span>
                          </span>
                        </div>
                      </div>
                    );
                  })}
              </div>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* SUB-ABA 2: APROVAÇÕES DE HORAS EXTRAS                        */}
        {/* ============================================================ */}
        {adminTab === 'approvals_hours' && (
          <div className="ac-approvals-view">
            {/* Header com Filtros de Pendentes vs Histórico */}
            <div className="ac-approvals-toolbar">
              <div className="ac-filter-pills">
                <button
                  type="button"
                  className={`ac-pill-btn ${approvalsSubView === 'pending' ? 'active' : ''}`}
                  onClick={() => setApprovalsSubView('pending')}
                >
                  <Clock size={14} />
                  <span>Pendentes de Decisão ({pendingRequests.length})</span>
                </button>
                <button
                  type="button"
                  className={`ac-pill-btn ${approvalsSubView === 'history' ? 'active' : ''}`}
                  onClick={() => setApprovalsSubView('history')}
                >
                  <CheckCircle2 size={14} />
                  <span>Histórico Avaliado ({historyRequests.length})</span>
                </button>
              </div>

              {/* Barra de Pesquisa */}
              <div className="ac-search-box">
                <Search size={14} className="ac-search-icon" />
                <input
                  type="text"
                  placeholder="Buscar por colaborador, pauta ou missão..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="ac-search-input"
                />
                {searchTerm && (
                  <button type="button" onClick={() => setSearchTerm('')} className="ac-search-clear">
                    <X size={12} />
                  </button>
                )}
              </div>
            </div>

            {/* Lista de Solicitações */}
            {displayedRequests.length === 0 ? (
              <div className="ac-empty-card">
                <div className="ac-empty-icon-box">
                  {approvalsSubView === 'pending' ? <CheckCircle2 size={42} className="text-emerald" /> : <Clock size={42} className="text-muted" />}
                </div>
                <h3>
                  {approvalsSubView === 'pending'
                    ? 'Nenhuma Solicitação de Hora Extra Pendente!'
                    : 'Nenhum histórico de horas extras encontrado.'}
                </h3>
                <p>
                  {approvalsSubView === 'pending'
                    ? 'Todas as horas extras solicitadas pelos colaboradores em campo foram avaliadas.'
                    : 'Nenhuma solicitação aprovada ou recusada corresponde aos filtros.'}
                </p>
              </div>
            ) : (
              <div className="ac-requests-grid">
                {displayedRequests.map((req) => {
                  const isPending = req.status === 'PENDING';
                  const isApproved = req.status === 'APPROVED';
                  const isProcessing = isProcessingId === req.id;

                  return (
                    <div
                      key={req.id || `${req.missionId}-${req.memberId}`}
                      className={`ac-request-card ${isPending ? 'card-pending' : isApproved ? 'card-approved' : 'card-rejected'}`}
                    >
                      {/* Topo do Card: Colaborador e Status */}
                      <div className="ac-rc-header">
                        <div className="ac-rc-member">
                          <div className="ac-rc-avatar">
                            {req.memberPhoto ? (
                              <img src={req.memberPhoto} alt={req.memberName} />
                            ) : (
                              <span>{(req.memberName || 'C').slice(0, 2).toUpperCase()}</span>
                            )}
                          </div>
                          <div className="ac-rc-member-info">
                            <strong className="ac-rc-name">{req.memberName}</strong>
                            <div className="ac-rc-meta">
                              <span className="ac-rc-role">💼 {req.memberRole}</span>
                              <span className="ac-rc-company">{req.memberCompany}</span>
                              {req.memberPix && (
                                <span className="ac-rc-pix" title="Chave PIX">
                                  🔑 PIX: {req.memberPix}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Badge de Horas e Status */}
                        <div className="ac-rc-status-box">
                          <span className="ac-rc-hours-badge">
                            +{req.hoursRequested}h
                          </span>
                          <span className={`ac-rc-status-pill status-${(req.status || 'PENDING').toLowerCase()}`}>
                            {isPending ? 'Aguardando Aprovação' : isApproved ? 'Aprovada' : 'Recusada'}
                          </span>
                        </div>
                      </div>

                      {/* Informações da Missão Vinculada */}
                      <div className="ac-rc-mission-box">
                        <div className="ac-rc-mission-top">
                          <span className="ac-rc-code">{req.missionCode || `#${req.missionId}`}</span>
                          <span className="ac-rc-date">
                            📅 {req.missionDate ? formatDateBR(req.missionDate) : '--'}
                          </span>
                          {req.departureTime && (
                            <span className="ac-rc-time">
                              🕒 {req.departureTime} às {req.returnTimeEstimated || '--:--'}
                            </span>
                          )}
                          {req.vehiclePlate && (
                            <span className="ac-rc-veh">
                              🚗 {req.vehiclePlate}
                            </span>
                          )}
                        </div>
                        <strong className="ac-rc-mission-title">
                          {req.missionTitle}
                        </strong>
                        {req.locationName && (
                          <div className="ac-rc-mission-loc">
                            <MapPin size={12} /> {req.locationName}
                          </div>
                        )}
                      </div>

                      {/* Justificativa do Colaborador */}
                      <div className="ac-rc-reason-box">
                        <span className="ac-rc-reason-lbl">Justificativa do Colaborador:</span>
                        <p className="ac-rc-reason-text">
                          "{req.reason || 'Sem justificativa detalhada.'}"
                        </p>
                        {req.createdAt && (
                          <small className="ac-rc-created-at">
                            Solicitado em {new Date(req.createdAt).toLocaleString('pt-BR')}
                          </small>
                        )}
                      </div>

                      {/* Auditoria GPS da Solicitação & Presença em Campo (Opção A) */}
                      {(req.gps || req.presenceAuditSummary || req.actualEventEndTime) && (() => {
                        const auditSum = req.presenceAuditSummary;
                        const isOutsideFence = req.gps?.withinEventRadius === false;
                        const isSignalDrop = Boolean(auditSum?.signalDropAlert);
                        const isEarlyExit = Boolean(auditSum?.earlyDepartureAlert);
                        const isOffSiteCheckout = Boolean(auditSum?.offSiteCheckoutAlert);
                        const hasDangerAlert = isOutsideFence || isSignalDrop || isEarlyExit || isOffSiteCheckout;
                        const canHomologateGps = Boolean(auditSum?.estimatedEventEndTime && !req.actualEventEndTime);

                        return (
                          <div
                            style={{
                              marginTop: '8px',
                              padding: '10px 12px',
                              borderRadius: '8px',
                              fontSize: '0.76rem',
                              background: hasDangerAlert ? 'rgba(239, 68, 68, 0.11)' : 'rgba(16, 185, 129, 0.1)',
                              border: `1px solid ${hasDangerAlert ? 'rgba(239, 68, 68, 0.38)' : 'rgba(16, 185, 129, 0.3)'}`,
                              color: hasDangerAlert ? '#fecaca' : '#a7f3d0',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '5px',
                            }}
                          >
                            {req.gps && (
                              <div>
                                <strong>
                                  {req.gps.withinEventRadius
                                    ? '📍 GPS confirmado no local do evento'
                                    : '🚨 ALERTA GPS: Solicitado FORA da cerca do evento'}
                                </strong>
                                {req.gps.distanceSiteM !== null && req.gps.distanceSiteM !== undefined && (
                                  <span>
                                    {' '}• Distância: <strong>{req.gps.distanceSiteM >= 1000 ? `${(req.gps.distanceSiteM / 1000).toFixed(2)} km` : `${req.gps.distanceSiteM}m`}</strong>
                                    {req.gps.zone === 'at_base' ? ' (Aparelho na Base Sede)' : ''}
                                  </span>
                                )}
                              </div>
                            )}

                            {auditSum && (auditSum.estimatedEventEndTime || isSignalDrop || isOffSiteCheckout) && (
                              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', justifyContent: 'space-between' }}>
                                <div>
                                  ⏱️ <strong>Auditoria Cerca GPS:</strong> Previsto <strong>{auditSum.plannedEventEndTime || '--:--'}</strong>
                                  {' '}× Saída Real <strong>{auditSum.estimatedEventEndTime || 'Sem confirmação'}</strong>
                                  {auditSum.estimatedReturnTimeWithTravel && (
                                    <span>
                                      {' '}→ Retorno Oficial (Opção A): <strong>{auditSum.estimatedReturnTimeWithTravel}</strong>
                                      {auditSum.oneWayTravelMinutes > 0 ? ` (+${auditSum.oneWayTravelMinutes}m)` : ''}
                                    </span>
                                  )}
                                  {isEarlyExit && auditSum.divergenceMinutes !== null && (
                                    <span style={{ color: '#fca5a5', fontWeight: 700 }}>
                                      {' '}({auditSum.divergenceMinutes} min de diferença)
                                    </span>
                                  )}
                                </div>

                                {canHomologateGps && (
                                  <button
                                    type="button"
                                    disabled={homologatingMissionId === req.missionId}
                                    onClick={() => handleHomologateMissionEnd(
                                      req.missionId,
                                      auditSum.estimatedEventEndTime,
                                      auditSum.estimatedReturnTimeWithTravel,
                                      auditSum.oneWayTravelMinutes
                                    )}
                                    style={{
                                      padding: '4px 9px',
                                      borderRadius: '6px',
                                      border: '1px solid rgba(245, 158, 11, 0.55)',
                                      background: 'rgba(245, 158, 11, 0.22)',
                                      color: '#fde68a',
                                      fontSize: '0.72rem',
                                      fontWeight: 700,
                                      cursor: 'pointer',
                                    }}
                                  >
                                    {homologatingMissionId === req.missionId ? 'Homologando...' : '🎯 Homologar Horário Real (GPS)'}
                                  </button>
                                )}
                              </div>
                            )}

                            {isSignalDrop && (
                              <div style={{ color: '#fca5a5', fontWeight: 700 }}>
                                🔇 QUEDA SILENCIOSA DE GPS: o sinal sumiu antes do término previsto sem check-out nem retorno à Base. Aprovação automática bloqueada.
                              </div>
                            )}

                            {isOffSiteCheckout && (
                              <div style={{ color: '#fcd34d', fontWeight: 600 }}>
                                🛡️ Anti-Fraude: check-out manual feito fora da cerca do evento — o sistema preservou o horário real de saída da cerca GPS.
                              </div>
                            )}

                            {req.actualEventEndTime && (
                              <div style={{ color: '#6ee7b7', fontWeight: 700 }}>
                                ✅ Encerramento Homologado: saída do local às {req.actualEventEndTime} • retorno oficial {req.actualReturnTime || '--:--'}
                                {req.closingHomologatedBy ? ` (por ${req.closingHomologatedBy})` : ''}
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {/* Feedback de Resposta no Histórico */}
                      {!isPending && (
                        <div className={`ac-rc-history-feedback ${isApproved ? 'approved' : 'rejected'}`}>
                          <span>
                            {isApproved ? '✅ Aprovada' : '❌ Recusada'} por <strong>{req.respondedBy || 'Administrador'}</strong>
                            {req.respondedAt && ` em ${new Date(req.respondedAt).toLocaleString('pt-BR')}`}
                          </span>
                          {req.manualOverrideJustification && (
                            <div style={{ marginTop: '4px', fontSize: '0.74rem', opacity: 0.9 }}>
                              📝 Revisão Manual: "{req.manualOverrideJustification}"
                            </div>
                          )}
                        </div>
                      )}

                      {/* Botões de Decisão (Apenas quando pendente — com trava anti-fraude em queda de GPS ou fora da cerca) */}
                      {isPending && (() => {
                        const requiresManualReview = Boolean(
                          req.presenceAuditSummary?.signalDropAlert || req.gps?.withinEventRadius === false
                        );
                        const overrideText = manualOverrideNotes[req.id] || '';
                        const canManualApprove = overrideText.trim().length >= 8;

                        return (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginTop: '8px' }}>
                            {requiresManualReview && (
                              <div
                                style={{
                                  padding: '8px 10px',
                                  borderRadius: '8px',
                                  background: 'rgba(245, 158, 11, 0.1)',
                                  border: '1px solid rgba(245, 158, 11, 0.35)',
                                }}
                              >
                                <label style={{ display: 'block', fontSize: '0.73rem', fontWeight: 700, color: '#fcd34d', marginBottom: '5px' }}>
                                  🔒 Revisão Manual Obrigatória (justifique para liberar apesar do alerta GPS):
                                </label>
                                <input
                                  type="text"
                                  value={overrideText}
                                  onChange={(e) =>
                                    setManualOverrideNotes((prev) => ({ ...prev, [req.id]: e.target.value }))
                                  }
                                  placeholder="Ex.: Colaborador confirmou término com cliente, bateria acabou no local..."
                                  style={{
                                    width: '100%',
                                    padding: '6px 10px',
                                    borderRadius: '6px',
                                    border: '1px solid rgba(245, 158, 11, 0.45)',
                                    background: 'rgba(15, 23, 42, 0.65)',
                                    color: '#f8fafc',
                                    fontSize: '0.76rem',
                                  }}
                                />
                              </div>
                            )}
                            <div className="ac-rc-actions-row">
                              <button
                                type="button"
                                className="ac-btn-approve"
                                disabled={isProcessing || (requiresManualReview && !canManualApprove)}
                                title={requiresManualReview && !canManualApprove ? 'Informe uma justificativa administrativa (mín. 8 caracteres) para liberar manualmente.' : ''}
                                onClick={() => handleAction(req.missionId, req.id, 'APPROVE', overrideText.trim())}
                              >
                                <Check size={15} />
                                <span>
                                  {requiresManualReview
                                    ? `Liberar Manualmente (+${req.hoursRequested}h)`
                                    : `Aprovar +${req.hoursRequested}h`}
                                </span>
                              </button>
                              <button
                                type="button"
                                className="ac-btn-reject"
                                disabled={isProcessing}
                                onClick={() => handleAction(req.missionId, req.id, 'REJECT')}
                              >
                                <X size={15} />
                                <span>Recusar</span>
                              </button>
                            </div>
                          </div>
                        );
                      })()}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ============================================================ */}
        {/* SUB-ABA 3: DIÁRIAS & FECHAMENTO FINANCEIRO                  */}
        {/* ============================================================ */}
        {adminTab === 'payouts' && (
          <div className="ac-payouts-view">
            <TeamPayoutsDashboard
              currentUser={currentUser}
              members={members}
              missions={missions}
              vehicles={vehicles}
              baseLocation={baseLocation}
              onUpdateMember={onUpdateMember}
              onEditMission={onEditMission}
            />
          </div>
        )}

        {/* ============================================================ */}
        {/* SUB-ABA 4: INTELIGÊNCIA & RANKING                            */}
        {/* ============================================================ */}
        {adminTab === 'ranking' && (
          <div className="ac-ranking-view">
            <TeamPerformanceRanking
              members={members}
              missions={missions}
              onOpenEditMember={null}
            />
          </div>
        )}

        {/* ============================================================ */}
        {/* SUB-ABA 5: ALUGUEL & ESTOQUE DE EQUIPAMENTOS                 */}
        {/* ============================================================ */}
        {adminTab === 'rentals' && (
          <div className="ac-rentals-view">
            <EquipmentRentalManager currentUser={currentUser} />
          </div>
        )}

        {/* ============================================================ */}
        {/* SUB-ABA 6: COMERCIAL INTEGRADO (MEGA PRINT & MEGAFILMES)     */}
        {/* ============================================================ */}
        {adminTab === 'commercial' && (
          <div className="ac-comm-view">
            <div className="ac-comm-summary-bar">
              <div className="ac-comm-sum-box">
                <span>Receita Comercial Consolidada</span>
                <strong style={{ color: '#34d399' }}>{formatBRL(commercialStats.totalRevenue)}</strong>
                <small>Print: {formatBRL(commercialStats.megaprint.totalRevenue)} • Filmes: {formatBRL(commercialStats.megafilmes.totalRevenue)}</small>
              </div>
              <div className="ac-comm-sum-box">
                <span>Saldo a Receber (Vendas)</span>
                <strong style={{ color: '#38bdf8' }}>{formatBRL(commercialStats.totalReceivable)}</strong>
                <small>Soma de pedidos em aberto ou parciais</small>
              </div>
              <div className="ac-comm-sum-box">
                <span>Orçamentos em Negociação</span>
                <strong style={{ color: '#fbbf24' }}>{commercialStats.totalPendingQuotes}</strong>
                <small>Potencial em aberto: {formatBRL(commercialStats.totalPendingQuotesValue)}</small>
              </div>
              <div className="ac-comm-sum-box">
                <span>Ordens de Serviço em Execução</span>
                <strong style={{ color: '#f472b6' }}>{commercialStats.totalActiveOrders}</strong>
                <small>Pedidos ativos na fila de produção</small>
              </div>
            </div>

            {isLoadingCommercial ? (
              <div className="ac-comm-empty">Sincronizando dados comerciais da Mega Print e MegaFilmes...</div>
            ) : (
              <div className="ac-comm-split-grid">
                {[
                  {
                    key: 'megaprint',
                    name: 'Mega Print',
                    subtitle: 'Comunicação Visual, Gráfica & Plotagem',
                    icon: Building2,
                    stats: commercialStats.megaprint,
                  },
                  {
                    key: 'megafilmes',
                    name: 'MegaFilmes',
                    subtitle: 'Produtora Audiovisual, Eventos & Coberturas',
                    icon: Film,
                    stats: commercialStats.megafilmes,
                  },
                ].map((comp) => {
                  const IconComp = comp.icon;
                  return (
                    <div key={comp.key} className={`ac-comm-company-card is-${comp.key}`}>
                      <div className="ac-comm-comp-head">
                        <div className="ac-comm-comp-title">
                          <span className="ac-comm-comp-badge">
                            <IconComp size={18} />
                          </span>
                          <div>
                            <h3>{comp.name}</h3>
                            <span>{comp.subtitle}</span>
                          </div>
                        </div>

                        <div className="ac-comm-comp-actions">
                          <button
                            type="button"
                            className="ac-comm-btn is-primary"
                            onClick={() => onOpenCommercial && onOpenCommercial(comp.key, 'quotes')}
                          >
                            <FileText size={13} />
                            <span>Abrir Orçamentos</span>
                          </button>
                          <button
                            type="button"
                            className="ac-comm-btn"
                            onClick={() => onOpenCommercial && onOpenCommercial(comp.key, 'queue')}
                          >
                            <Layers size={13} />
                            <span>Fila / OS</span>
                          </button>
                        </div>
                      </div>

                      <div className="ac-comm-mini-kpis">
                        <div className="ac-comm-mk">
                          <span>Faturamento (OS)</span>
                          <strong style={{ color: '#34d399' }}>{formatBRL(comp.stats.totalRevenue)}</strong>
                        </div>
                        <div className="ac-comm-mk">
                          <span>Recebido / Quitado</span>
                          <strong style={{ color: '#38bdf8' }}>{formatBRL(comp.stats.totalReceived)}</strong>
                        </div>
                        <div className="ac-comm-mk">
                          <span>A Receber</span>
                          <strong style={{ color: comp.stats.totalReceivable > 0 ? '#fbbf24' : '#94a3b8' }}>
                            {formatBRL(comp.stats.totalReceivable)}
                          </strong>
                        </div>
                      </div>

                      <div>
                        <div className="ac-comm-section-hdr">
                          <span>Ordens de Serviço em Execução ({comp.stats.activeOrdersCount})</span>
                        </div>
                        {comp.stats.activeOrdersList.length === 0 ? (
                          <div className="ac-comm-empty">Nenhuma OS em execução no momento.</div>
                        ) : (
                          <div className="ac-comm-list">
                            {comp.stats.activeOrdersList.map((sale) => (
                              <div key={sale.id} className="ac-comm-item">
                                <div className="ac-comm-item-left">
                                  <strong>{sale.client_name || sale.clientName || 'Cliente'}</strong>
                                  <span>
                                    {sale.code || sale.sale_number || `#${String(sale.id).slice(-5)}`}
                                    {sale.delivery_date ? ` • Entrega: ${formatDateBR(sale.delivery_date)}` : ''}
                                  </span>
                                </div>
                                <div className="ac-comm-item-right">
                                  <strong>{formatBRL(sale.total)}</strong>
                                  <span>{sale.production_status || 'Em Produção'}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      <div>
                        <div className="ac-comm-section-hdr">
                          <span>Orçamentos Pendentes ({comp.stats.pendingQuotesCount})</span>
                        </div>
                        {comp.stats.pendingQuotesList.length === 0 ? (
                          <div className="ac-comm-empty">Nenhum orçamento aguardando aprovação.</div>
                        ) : (
                          <div className="ac-comm-list">
                            {comp.stats.pendingQuotesList.map((quote) => (
                              <div key={quote.id} className="ac-comm-item">
                                <div className="ac-comm-item-left">
                                  <strong>{quote.client_name || quote.clientName || 'Cliente'}</strong>
                                  <span>
                                    {quote.code || quote.quote_number || `#${String(quote.id).slice(-5)}`}
                                    {quote.issue_date ? ` • Emitido: ${formatDateBR(quote.issue_date)}` : ''}
                                  </span>
                                </div>
                                <div className="ac-comm-item-right">
                                  <strong>{formatBRL(quote.total)}</strong>
                                  <span>{quote.status || 'Pendente'}</span>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ============================================================== */}
      {/* 4. MODAL: REJEITAR E REABRIR PÓS-PRODUÇÃO (MODERNO & SELETIVO) */}
      {/* ============================================================== */}
      <RejectPostProductionModal
        isOpen={Boolean(reopenModal.isOpen)}
        onClose={() => setReopenModal({ isOpen: false, mission: null })}
        mission={reopenModal.mission}
        missions={missions}
        members={members}
        currentUser={currentUser}
        onConfirmReopen={handleConfirmReopen}
      />

      {/* ============================================================== */}
      {/* 5. MODAL: HISTÓRICO COMPLETO DA MISSÃO                         */}
      {/* ============================================================== */}
      {selectedHistoryMission && (
        <MissionHistoryModal
          isOpen={Boolean(selectedHistoryMission)}
          onClose={() => setSelectedHistoryMission(null)}
          mission={selectedHistoryMission}
          missions={missions}
        />
      )}
    </div>
  );
}
