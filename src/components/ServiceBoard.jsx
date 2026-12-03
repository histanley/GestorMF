import React, { useState, useMemo } from 'react';
import {
  Calendar,
  Clock,
  MapPin,
  Users,
  Car,
  Fuel,
  Film,
  CheckCircle2,
  AlertCircle,
  Edit2,
  Trash2,
  Navigation,
  Printer,
  Plus,
  Search,
  Eye,
  X,
  ExternalLink,
  Phone,
  Briefcase,
  FileText,
  Sparkles,
  Route,
  User,
  UserCheck,
  ChevronLeft,
  ChevronRight,
  Hash,
  SunDim,
  Swords,
  History,
  RotateCcw,
  AlertTriangle,
  Check,
  Repeat,
  UserPlus,
  CheckCheck,
  Zap,
  Lock,
  Folder,
  HardDrive,
  Table,
  CalendarRange,
  CalendarDays,
  MessageCircle,
  Package,
} from 'lucide-react';
import ServiceBoardWeekView from './ServiceBoardWeekView';
import ServiceBoardMonthView from './ServiceBoardMonthView';
import {
  getMissionTotalKm,
  getNavigationLinks,
  getMissionAllocations,
  computeVehicleFuelTelemetry,
  computeMissionVehicleFuelBreakdown,
  getMissionCode,
  isElectricVehicle,
  getFuelUnit,
  getFuelNoun,
  getFuelTypeIcon,
  getFuelTypeBadgeClass,
  calculateSuggestedDepartureTime,
  sortMissionsByStatusPriority,
  hasMissionPostProduction,
  checkIsMissionOverdue,
  getMultiDayProgress,
  getMultiDayRestStatus,
} from '../utils/geo';
import { confirmDialog, alertDialog } from '../utils/dialog';
import { normalizeRole } from '../utils/auth';
import { classifyMissionShift } from '../utils/workHours';
import { sendPushNotification, clearPostProductionNotification } from '../utils/notifications';
import MissionHistoryModal from './MissionHistoryModal';
import MissionWhatsAppShareModal from './MissionWhatsAppShareModal';
import RejectPostProductionModal from './RejectPostProductionModal';
import ConcludePostProductionModal from './ConcludePostProductionModal';
import ServiceBoardOfficialPrintModal from './ServiceBoardOfficialPrintModal';
import {
  resolveMissionEditors,
  getMissionEditionDeliverySummary,
  getMissionEditorsDeliveryMap,
  formatDeliveryDateTimeBR,
} from '../utils/postProduction';

// Formata YYYY-MM-DD para DD/MM/AAAA
function formatDateBR(dateStr) {
  if (!dateStr || !String(dateStr).includes('-')) return dateStr || '--/--/----';
  const parts = String(dateStr).split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

// Calcula horário 1h antes (Início do Preparo) e 30min depois (Encerramento Automático)
function addMinutesToTime(timeStr, deltaMinutes) {
  if (!timeStr || !String(timeStr).includes(':')) return '--:--';
  const [h, m] = String(timeStr).split(':').map(Number);
  if (isNaN(h) || isNaN(m)) return '--:--';
  const total = ((h * 60 + m + deltaMinutes) % 1440 + 1440) % 1440;
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
}

// Selo de turno da missão: dentro do expediente (diurna) / fora do expediente (diurna ou noturna)
function ShiftBadge({ mission, compact = false }) {
  const shift = classifyMissionShift(mission);
  if (shift.kind === 'unknown') return null;
  return (
    <span
      className={`shift-badge shift-${shift.kind}${compact ? ' shift-compact' : ''}`}
      title={`${shift.label} — ${shift.detail}`}
    >
      <span className="shift-icon">{shift.icon}</span>
      <span className="shift-text">{compact ? shift.short : shift.label}</span>
    </span>
  );
}

export default function ServiceBoard({
  missions = [],
  vehicles = [],
  members = [],
  baseLocation,
  fuelPricePerLiter = 6.45,
  settings = null,
  userRole = 'user',
  currentUser = null,
  onNewMission,
  onEditMission,
  onDeleteMission,
  onSelectMissionOnMap,
  onUpdateMissionStatus,
  onUpdateEditionStatus,
  onSaveMission,
}) {
  const fuelSettings = settings || (typeof fuelPricePerLiter === 'object' ? fuelPricePerLiter : { gasolinePricePerLiter: fuelPricePerLiter, dieselPricePerLiter: 6.89 });
  const effectiveRole = normalizeRole(userRole || currentUser?.role);
  const isAdmin = effectiveRole === 'admin';
  const canCreateMission = effectiveRole === 'admin' || effectiveRole === 'manager';
  const canEditMission = effectiveRole === 'admin' || effectiveRole === 'manager';
  const canDeleteMission = effectiveRole === 'admin' || effectiveRole === 'manager';
  const canViewFinancials = effectiveRole === 'admin' || effectiveRole === 'manager';
  // REGRA ESTRITA: Apenas Administradores podem aprovar, aceitar ou rejeitar a pós-produção
  const canAdminManageEdition = effectiveRole === 'admin';
  // Apenas Gestores e Administradores podem homologar e emitir a Tabela Oficial de Serviço
  const canPrintOfficialSchedule = effectiveRole === 'admin' || effectiveRole === 'manager';
  const [isPrintModalOpen, setIsPrintModalOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterMissionStatus, setFilterMissionStatus] = useState('ATIVAS');
  const [filterEditionStatus, setFilterEditionStatus] = useState('TODOS');
  // Modos de Visualização da Tabela de Serviço: 'table' (Tabela detalhada), 'week' (Semana), 'month' (Mês)
  const [viewMode, setViewMode] = useState(() => {
    try {
      return localStorage.getItem('gestormf_board_view_mode') || 'table';
    } catch {
      return 'table';
    }
  });

  const handleSetViewMode = (mode) => {
    setViewMode(mode);
    try {
      localStorage.setItem('gestormf_board_view_mode', mode);
    } catch { }
  };
  const [selectedDetailMissionId, setSelectedDetailMissionId] = useState(null);
  const [selectedHistoryMission, setSelectedHistoryMission] = useState(null);
  const [whatsappShareMission, setWhatsappShareMission] = useState(null);
  const [reopenModal, setReopenModal] = useState({
    isOpen: false,
    mission: null,
    reason: '',
    hasNewDeadline: false,
    newDeadlineDate: '',
    newDeadlineTime: '18:00',
  });
  const [concludeModal, setConcludeModal] = useState({
    isOpen: false,
    mission: null,
    isLate: false,
    deadlineStr: '',
    serverFilePath: '',
    editorMessage: '',
  });
  const [currentPage, setCurrentPage] = useState(1);
  const ITEMS_PER_PAGE = 10;

  // Localiza o colaborador (membro) vinculado ao usuário atualmente logado
  const userMember = useMemo(() => {
    if (!currentUser) return null;
    return members.find(
      (m) =>
        (m.userId && (String(m.userId) === String(currentUser.id))) ||
        (m.id && (String(m.id) === String(currentUser.id))) ||
        (currentUser.email && m.email && m.email.toLowerCase() === currentUser.email.toLowerCase()) ||
        (currentUser.name && m.name && (
          m.name.toLowerCase() === currentUser.name.toLowerCase() ||
          m.name.toLowerCase().includes(currentUser.name.toLowerCase()) ||
          currentUser.name.toLowerCase().includes(m.name.toLowerCase())
        ))
    ) || null;
  }, [members, currentUser]);

  // Função robusta que valida se o usuário logado é o editor responsável pela missão
  const checkIsAssignedEditor = (mission) => {
    if (!currentUser || !mission) return false;
    const editorIds = Array.isArray(mission.editorIds) ? mission.editorIds.map(String) : [];
    const cId = String(currentUser.id);
    const mId = userMember ? String(userMember.id) : null;

    if (mission.editorId && (String(mission.editorId) === cId || (mId && String(mission.editorId) === mId))) {
      return true;
    }
    if (editorIds.includes(cId) || (mId && editorIds.includes(mId))) {
      return true;
    }

    const names = (mission.editorNamesDisplay || mission.editorName || '').toLowerCase();
    const uName = (currentUser.name || '').toLowerCase();
    const mName = (userMember?.name || '').toLowerCase();

    if (uName && names.includes(uName)) return true;
    if (mName && names.includes(mName)) return true;

    const uFirst = uName.split(' ')[0];
    const mFirst = mName.split(' ')[0];
    if (uFirst && uFirst.length >= 3 && names.includes(uFirst)) return true;
    if (mFirst && mFirst.length >= 3 && names.includes(mFirst)) return true;

    return false;
  };

  // Ação: Concluir Pós-Produção (Validando pontualidade em relação ao prazo estipulado)
  // Ação: Concluir Pós-Produção (Abre modal moderno com suporte a múltiplos editores)
  const handleConcludeEdition = async (mission) => {
    const isAssignedEditor = checkIsAssignedEditor(mission);
    const canConclude = isAssignedEditor || canAdminManageEdition;

    if (!canConclude) {
      await alertDialog({
        title: 'Acesso Restrito',
        message: 'Somente o editor responsável designado para esta pós-produção (ou Administrador) pode dar esta tarefa como concluída.',
        variant: 'warning',
      });
      return;
    }

    setConcludeModal({
      isOpen: true,
      mission,
    });
  };

  const handleConfirmConclude = async ({
    mission,
    editorId,
    editorName,
    serverFilePath,
    editorMessage,
    isLate,
  }) => {
    if (!mission) return;
    const now = new Date();
    const deliveryStatus = isLate ? 'Fora do Prazo' : 'Dentro do Prazo';

    const assignedEditors = resolveMissionEditors(mission, members);
    const existingDelivery = getMissionEditorsDeliveryMap(mission, members);

    const edKey = String(editorId || assignedEditors[0]?.id || 'editor');
    const updatedDelivery = {
      ...existingDelivery,
      [edKey]: {
        editorId: edKey,
        editorName: editorName || 'Editor',
        status: 'delivered',
        deliveredAt: now.toISOString(),
        serverFilePath: serverFilePath || null,
        notes: editorMessage || null,
        isLate,
      },
    };

    // Avalia se todos os editores concluíram suas partes
    const pendingRemaining = assignedEditors.filter((e) => {
      const d = updatedDelivery[String(e.id)];
      return !d || d.status !== 'delivered';
    });
    const isAllFinished = assignedEditors.length > 0 && pendingRemaining.length === 0;

    const descParts = [
      `Entrega de pós-produção registrada para ${editorName}.`,
      serverFilePath ? `Local no Servidor: "${serverFilePath}".` : null,
      editorMessage ? `Mensagem: "${editorMessage}".` : null,
      `Pontualidade: ${deliveryStatus}.`,
      isAllFinished ? 'Todos os editores concluíram.' : `Aguardando ${pendingRemaining.map((e) => e.name).join(', ')}.`,
    ].filter(Boolean).join(' ');

    const newEvent = {
      id: 'h-' + Date.now(),
      type: isAllFinished ? 'COMPLETED' : 'PARTIAL_COMPLETED',
      user: currentUser?.name || editorName || 'Editor',
      timestamp: now.toISOString(),
      title: isAllFinished ? `Edição Totalmente Concluída (${deliveryStatus})` : `Parte Entregue por ${editorName} (${deliveryStatus})`,
      description: descParts,
      status: deliveryStatus,
      isOverdue: isLate,
      serverFilePath: serverFilePath || null,
      message: editorMessage || null,
    };

    const updatedHistory = Array.isArray(mission.editionHistory)
      ? [...mission.editionHistory, newEvent]
      : [newEvent];

    // Preserva intacto o Briefing/Roteiro da missão (notes), registrando a entrega nos campos dedicados (serverFilePath e editionHistory)
    const missionVer = (mission.version !== undefined && mission.version !== null) ? Number(mission.version) : 1;
    const updatedMission = {
      ...mission,
      editionStatus: isAllFinished ? 'Edição Concluída' : 'Em Edição',
      missionStatus: 'Pendente',
      editionDeliveryStatus: deliveryStatus,
      serverFilePath: serverFilePath || mission.serverFilePath || null,
      editionCompletedAt: isAllFinished ? now.toISOString() : (mission.editionCompletedAt || now.toISOString()),
      editionCompletedBy: isAllFinished ? (currentUser?.name || editorName) : mission.editionCompletedBy,
      isOverdue: isLate ? 1 : 0,
      reopenReason: '',
      notes: mission.notes || '',
      editorsDelivery: updatedDelivery,
      editionHistory: updatedHistory,
      version: missionVer,
    };

    setConcludeModal({ isOpen: false, mission: null });

    if (onSaveMission) {
      const res = await onSaveMission(updatedMission);
      if (res && res.success === false) {
        await alertDialog({
          title: 'Não foi possível concluir',
          message: res.error || 'Erro ao registrar a conclusão da tarefa de pós-produção.',
          variant: 'danger',
        });
        return;
      }
      clearPostProductionNotification(mission.id);

      if (isAllFinished) {
        sendPushNotification(`🎬 Nova Pós-Produção Pronta para Avaliação! (#${getMissionCode(mission, missions)})`, {
          body: `Todos os editores (${assignedEditors.map(e => e.name).join(', ')}) concluíram "${mission.description}". Enviado para aprovação da diretoria.`,
          tag: `pp-pending-${mission.id}`,
          data: { missionId: mission.id, type: 'post_production_approval' },
        });
        await alertDialog({
          title: '✅ Edição Concluída!',
          message: 'Todos os editores escalados finalizaram suas partes com sucesso! A diretoria foi notificada para avaliar e aprovar o material na Central do Administrador.',
          variant: 'success',
        });
      } else {
        await alertDialog({
          title: '✅ Sua Parte Foi Entregue!',
          message: `Sua etapa da pós-produção foi registrada com sucesso! A pauta continuará em edição até que ${pendingRemaining.map(e => e.name).join(', ')} também finalize a respectiva parte. Assim que todos concluírem, será enviada para aprovação da diretoria.`,
          variant: 'success',
        });
      }
    } else if (onUpdateEditionStatus) {
      onUpdateEditionStatus(mission.id, isAllFinished ? 'Edição Concluída' : 'Em Edição');
    }
  };

  // Ação: Reabrir / Recusar serviço (Apenas Administradores / Gestores)
  const handleReopenClick = async (mission) => {
    if (!canAdminManageEdition) {
      await alertDialog({
        title: 'Acesso Restrito',
        message: 'Apenas Administradores e Gestores têm permissão para recusar serviços e solicitar retrabalho.',
        variant: 'warning',
      });
      return;
    }
    setReopenModal({
      isOpen: true,
      mission,
    });
  };

  const handleConfirmReopen = async ({
    mission: m,
    reason,
    targetEditorId,
    hasNewDeadline,
    newDeadlineDate,
    newDeadlineTime,
  }) => {
    if (!canAdminManageEdition) {
      await alertDialog({
        title: 'Acesso Restrito',
        message: 'Apenas Administradores podem rejeitar e reabrir materiais de pós-produção.',
        variant: 'warning',
      });
      return;
    }

    const now = new Date();
    const hasDeadlineVal = Boolean(hasNewDeadline && newDeadlineDate);
    const newDeadlineStr = hasDeadlineVal
      ? `${formatDateBR(newDeadlineDate)} às ${newDeadlineTime || '18:00'}`
      : (m.deliveryDeadlineDate ? `${formatDateBR(m.deliveryDeadlineDate)} às ${m.deliveryDeadlineTime || '18:00'}` : 'Não estipulado');

    const assignedEditors = resolveMissionEditors(m, members);
    const existingDelivery = getMissionEditorsDeliveryMap(m, members);
    const updatedDelivery = { ...existingDelivery };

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
      description: `Motivo da reabertura / ajustes solicitados: "${reason}". Entregas reabertas para: ${targetDesc}.` + (hasDeadlineVal ? ` Novo prazo estipulado: ${newDeadlineStr}.` : ''),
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
          title: 'Erro ao Rejeitar',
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

  // Ação: Aprovar Entrega Final da Pós-Produção
  const handleApproveEdition = async (mission) => {
    if (!canAdminManageEdition) {
      await alertDialog({
        title: 'Acesso Restrito',
        message: 'Apenas Administradores podem aprovar a entrega final e confirmar a finalização da missão.',
        variant: 'warning',
      });
      return;
    }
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
      description: `Pós-produção aprovada para entrega final por ${currentUser?.name || 'Administrador'}. Serviço encerrado com sucesso.`,
      isOverdue: false,
    };

    const updatedHistory = Array.isArray(mission.editionHistory)
      ? [...mission.editionHistory, newEvent]
      : [newEvent];

    const mVer = (mission.version !== undefined && mission.version !== null) ? Number(mission.version) : 1;
    const updatedMission = {
      ...mission,
      editionStatus: 'Edição Concluída',
      missionStatus: 'Finalizada',
      isOverdue: 0,
      reopenReason: '',
      editionHistory: updatedHistory,
      version: mVer,
    };

    if (onSaveMission) {
      const res = await onSaveMission(updatedMission);
      if (res && res.success === false) {
        await alertDialog({
          title: 'Erro ao Concluir',
          message: res.error || 'Não foi possível aprovar a entrega da pós-produção.',
          variant: 'danger',
        });
        return;
      }
      clearPostProductionNotification(mission.id);
      await alertDialog({
        title: '⭐ Missão Finalizada!',
        message: `A entrega da pós-produção da pauta "${mission.description}" foi aprovada e a missão foi FINALIZADA e encerrada com sucesso!`,
        variant: 'success',
      });
    }
  };

  // Resolve o motorista de uma missão (por driverId, driverName ou 1º membro da equipe)
  const resolveMissionDriver = (mission) => {
    if (!mission) return { member: null, name: '' };
    if (mission.transportType === 'client_vehicle') {
      return { member: null, name: 'Motorista do Contratante', isClientDriver: true };
    }
    if (mission.transportType === 'no_vehicle') {
      return { member: null, name: '', isNoVehicle: true };
    }
    if (mission.driverId) {
      const byId = members.find((m) => m.id === mission.driverId);
      if (byId) return { member: byId, name: byId.name };
    }
    if (mission.driverName) {
      const byName = members.find(
        (m) => m.name.toLowerCase() === mission.driverName.trim().toLowerCase()
      );
      return { member: byName || null, name: mission.driverName.trim() };
    }
    if (Array.isArray(mission.teamIds) && mission.teamIds.length > 0) {
      const firstMem = members.find((m) => m.id === mission.teamIds[0]);
      if (firstMem) return { member: firstMem, name: firstMem.name };
    }
    if (mission.teamNamesDisplay) {
      const firstName = mission.teamNamesDisplay.split(',')[0]?.trim();
      if (firstName) {
        const byFirst = members.find((m) => m.name.toLowerCase() === firstName.toLowerCase());
        return { member: byFirst || null, name: firstName };
      }
    }
    return { member: null, name: '' };
  };

  // Resolve a viatura alocada para a missão
  const resolveMissionVehicle = (mission) => {
    if (!mission) return null;
    return (
      vehicles.find((v) => v.id === mission.vehicleId) ||
      vehicles.find(
        (v) =>
          mission.vehicleNameDisplay &&
          (mission.vehicleNameDisplay.includes(v.plate) ||
            mission.vehicleNameDisplay.toLowerCase().includes(v.name.toLowerCase()))
      ) ||
      null
    );
  };

  // Verifica se um colaborador é motorista de alguma viatura da missão
  const isMemberMissionDriver = (mem, mission, allocations = [], driverInfo = null) => {
    if (!mem || !mission) return false;
    // Se a missão for com viatura do contratante ou sem viatura, nenhum colaborador da MegaFilmes é motorista
    if (mission.transportType === 'client_vehicle' || mission.transportType === 'no_vehicle') {
      return false;
    }
    const dInfo = driverInfo || resolveMissionDriver(mission);
    if (dInfo?.isClientDriver || dInfo?.isNoVehicle) return false;
    return (
      allocations.some(
        (a) =>
          (a.driverId && a.driverId === mem.id) ||
          (a.driverName && a.driverName.toLowerCase() === mem.name.toLowerCase())
      ) ||
      (mission.driverId && mem.id === mission.driverId) ||
      (dInfo?.name && mem.name.toLowerCase() === dInfo.name.toLowerCase())
    );
  };

  // Resolve lista de objetos de membros escalados na missão (Motorista SEMPRE em 1º lugar!)
  const resolveMissionTeamMembers = (mission) => {
    if (!mission) return [];
    const result = [];
    const seen = new Set();

    if (Array.isArray(mission.teamIds)) {
      mission.teamIds.forEach((id) => {
        const mem = members.find((m) => m.id === id);
        if (mem && !seen.has(mem.id)) {
          seen.add(mem.id);
          result.push(mem);
        }
      });
    }

    if (mission.teamNamesDisplay) {
      mission.teamNamesDisplay.split(',').forEach((rawName) => {
        const trimmed = rawName.trim();
        if (!trimmed) return;
        const mem = members.find(
          (m) =>
            m.name.toLowerCase() === trimmed.toLowerCase() ||
            m.name.toLowerCase().split(' ')[0] === trimmed.toLowerCase()
        );
        if (mem && !seen.has(mem.id)) {
          seen.add(mem.id);
          result.push(mem);
        } else if (!mem && !seen.has(trimmed.toLowerCase())) {
          seen.add(trimmed.toLowerCase());
          result.push({ id: `temp-${trimmed}`, name: trimmed, role: 'Equipe Escalada', company: 'MegaFilmes' });
        }
      });
    }

    // Se NÃO for viatura do contratante nem sem viatura, garante motorista alocado e ordena no topo
    if (mission.transportType !== 'client_vehicle' && mission.transportType !== 'no_vehicle') {
      const allocations = getMissionAllocations(mission, vehicles, members);
      const driverInfo = resolveMissionDriver(mission);

      allocations.forEach((alloc) => {
        if (alloc.driverMember && !seen.has(alloc.driverMember.id)) {
          seen.add(alloc.driverMember.id);
          result.unshift(alloc.driverMember);
        } else if (alloc.driverName) {
          const alreadyIn = result.some(
            (r) => r.name.toLowerCase() === alloc.driverName.toLowerCase()
          );
          if (!alreadyIn) {
            result.unshift({
              id: `drv-${alloc.driverName}`,
              name: alloc.driverName,
              role: 'Motorista Escalado',
              company: 'MegaFilmes',
            });
          }
        }
      });

      if (driverInfo.member && !seen.has(driverInfo.member.id)) {
        seen.add(driverInfo.member.id);
        result.unshift(driverInfo.member);
      }

      // Ordena colocando todos os motoristas no topo (1º a aparecer)
      return result.sort((a, b) => {
        const aIsDrv = isMemberMissionDriver(a, mission, allocations, driverInfo) ? 1 : 0;
        const bIsDrv = isMemberMissionDriver(b, mission, allocations, driverInfo) ? 1 : 0;
        return bIsDrv - aIsDrv;
      });
    }

    return result;
  };

  // Resolve lista de editores responsáveis pela pós-produção
  const resolveMissionEditors = (mission) => {
    if (!mission) return [];
    const found = [];
    const seen = new Set();

    if (Array.isArray(mission.editorIds) && mission.editorIds.length > 0) {
      mission.editorIds.forEach((id) => {
        const mem = members.find((m) => m.id === id);
        if (mem && !seen.has(mem.id)) {
          seen.add(mem.id);
          found.push(mem);
        }
      });
    }

    if (mission.editorId) {
      const mem = members.find((m) => m.id === mission.editorId);
      if (mem && !seen.has(mem.id)) {
        seen.add(mem.id);
        found.push(mem);
      }
    }

    if (found.length === 0 && (mission.editorNamesDisplay || mission.editorName)) {
      const names = (mission.editorNamesDisplay || mission.editorName).split(',');
      names.forEach((n) => {
        const tr = n.trim();
        if (tr && !seen.has(tr.toLowerCase())) {
          seen.add(tr.toLowerCase());
          const byName = members.find((m) => m.name.toLowerCase() === tr.toLowerCase());
          found.push(byName || { id: `ed-${tr}`, name: tr, role: 'Editor de Vídeo', company: 'MegaFilmes' });
        }
      });
    }

    return found;
  };

  const filteredMissions = useMemo(() => {
    const list = missions.filter((m) => {
      const driverInfo = resolveMissionDriver(m);
      const mCode = getMissionCode(m, missions);
      const q = searchTerm.toLowerCase().trim();
      const cleanQ = q.replace(/^#/, '');
      const matchesSearch =
        !q ||
        mCode.toLowerCase().includes(cleanQ) ||
        m.description?.toLowerCase().includes(q) ||
        m.locationName?.toLowerCase().includes(q) ||
        m.address?.toLowerCase().includes(q) ||
        m.teamNamesDisplay?.toLowerCase().includes(q) ||
        m.vehicleNameDisplay?.toLowerCase().includes(q) ||
        driverInfo.name?.toLowerCase().includes(q);

      const isFinalizada =
        m.missionStatus === 'Finalizada' ||
        m.missionStatus === 'Finalizado' ||
        m.missionStatus === 'Concluída';
      const matchesMissionStatus =
        (filterMissionStatus === 'ATIVAS' && !isFinalizada && m.missionStatus !== 'Cancelada' && m.missionStatus !== 'Pendente') ||
        filterMissionStatus === 'TODOS' ||
        (filterMissionStatus === 'ANDAMENTO' &&
          (m.missionStatus === 'Em Execução' || m.missionStatus === 'Em Preparo')) ||
        (filterMissionStatus === 'Pendente' && m.missionStatus === 'Pendente') ||
        ((filterMissionStatus === 'Finalizado' || filterMissionStatus === 'Finalizada') && isFinalizada) ||
        m.missionStatus === filterMissionStatus;

      const matchesEditionStatus =
        filterEditionStatus === 'TODOS' || m.editionStatus === filterEditionStatus;

      return matchesSearch && matchesMissionStatus && matchesEditionStatus;
    });

    // Ordenação estrita por prioridade de status:
    // 1º: Em Execução / Em Andamento
    // 2º: Pendentes
    // 3º: Agendadas
    return sortMissionsByStatusPriority(list);
  }, [missions, searchTerm, filterMissionStatus, filterEditionStatus]);

  // Paginação (até 10 missões por página)
  const totalPages = Math.max(1, Math.ceil(filteredMissions.length / ITEMS_PER_PAGE));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const startIndex = (safeCurrentPage - 1) * ITEMS_PER_PAGE;
  const paginatedMissions = filteredMissions.slice(startIndex, startIndex + ITEMS_PER_PAGE);

  // Estatísticas rápidas da tabela
  const countExec = missions.filter(
    (m) => m.missionStatus === 'Em Execução' || m.missionStatus === 'Em Preparo'
  ).length;
  const countAgendada = missions.filter(
    (m) => !m.missionStatus || m.missionStatus === 'Agendada'
  ).length;
  const countPendente = missions.filter(
    (m) => m.missionStatus === 'Pendente'
  ).length;
  const countOverdue = missions.filter(
    (m) => m.missionStatus === 'Pendente' && checkIsMissionOverdue(m)
  ).length;
  const countFinalizado = missions.filter(
    (m) =>
      m.missionStatus === 'Finalizada' ||
      m.missionStatus === 'Finalizado' ||
      m.missionStatus === 'Concluída'
  ).length;
  const totalKmFiltered = filteredMissions.reduce((acc, m) => acc + getMissionTotalKm(m), 0);
  const totalFuelFiltered = filteredMissions.reduce(
    (acc, m) => acc + (parseFloat(m.estimatedFuelCost) || 0),
    0
  );

  // Missão atualmente aberta no Card de Detalhes (sempre sincronizada em tempo real)
  const detailMission = selectedDetailMissionId
    ? missions.find((m) => m.id === selectedDetailMissionId) || null
    : null;

  // Rótulo legível do filtro atual para o cabeçalho de impressão
  const getFilterStatusLabel = () => {
    switch (filterMissionStatus) {
      case 'ATIVAS':
        return 'Missões Ativas (Agendadas, Em Preparo e Em Execução)';
      case 'ANDAMENTO':
        return 'Em Andamento (Em Preparo e Em Execução)';
      case 'Agendada':
        return 'Apenas Missões Agendadas';
      case 'Pendente':
        return 'Missões Pendentes de Pós-Produção';
      case 'Finalizado':
        return 'Histórico de Missões Finalizadas';
      default:
        return 'Todas as Missões';
    }
  };

  const handlePrint = () => {
    if (!canPrintOfficialSchedule) {
      alertDialog({
        title: 'Acesso Restrito à Gestão',
        message: 'Apenas Gestores e Administradores possuem autorização para homologar e emitir a Tabela Oficial de Serviço.',
        variant: 'warning',
      });
      return;
    }
    setIsPrintModalOpen(true);
  };

  // Missões a serem impressas no relatório de parede (todas as missões daquele recorte, sem corte de paginação)
  const wallSheetMissions = useMemo(() => {
    const list = filteredMissions.length > 0 ? filteredMissions : missions;
    return sortMissionsByStatusPriority(list);
  }, [filteredMissions, missions]);

  const emittedAtStr = new Date().toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  return (
    <div className="service-board-container">
      {/* =====================================================================
          RELATÓRIO EXECUTIVO DE IMPRESSÃO / ORDEM DE PAREDE (EXCLUSIVO PRINT)
          ===================================================================== */}
      <div className="print-wall-sheet">
        {/* Cabeçalho Institucional do Documento */}
        <header className="print-doc-header">
          <div className="print-brand-block">
            <div className="print-brand-mark">MF</div>
            <div className="print-brand-text">
              <span className="print-doc-kicker">MEGAFILMES &amp; MEGA PRINT • SISTEMA GESTORMF</span>
              <h1 className="print-doc-title">TABELA DE SERVIÇO &amp; ESCALA OPERACIONAL</h1>
              <p className="print-doc-subtitle">
                Ordem de parede de filmagens, impressões, equipes escaladas, viaturas, motoristas e combustível
              </p>
            </div>
          </div>

          <div className="print-meta-block">
            <div className="print-meta-row">
              <span>Emissão:</span>
              <strong>{emittedAtStr}</strong>
            </div>
            <div className="print-meta-row">
              <span>Recorte / Filtro:</span>
              <strong>{getFilterStatusLabel()}</strong>
            </div>
            {filterEditionStatus !== 'TODOS' && (
              <div className="print-meta-row">
                <span>Pós-Produção:</span>
                <strong>{filterEditionStatus}</strong>
              </div>
            )}
            <div className="print-meta-row">
              <span>Total Listado:</span>
              <strong>
                {wallSheetMissions.length} {wallSheetMissions.length === 1 ? 'pauta' : 'pautas'}
              </strong>
            </div>
          </div>
        </header>

        {/* Faixa Executiva de Indicadores (KPIs do Documento) */}
        <section className="print-summary-strip">
          <div className="print-summary-card">
            <span className="psc-label">PAUTAS NO DOCUMENTO</span>
            <strong className="psc-value">{wallSheetMissions.length} Missões</strong>
          </div>
          <div className="print-summary-card">
            <span className="psc-label">EM EXECUÇÃO / PREPARO</span>
            <strong className="psc-value psc-red">{countExec} Em Andamento</strong>
          </div>
          <div className="print-summary-card">
            <span className="psc-label">AGENDADAS</span>
            <strong className="psc-value psc-cyan">{countAgendada} Pautas</strong>
          </div>
          <div className="print-summary-card">
            <span className="psc-label">FINALIZADAS (HISTÓRICO)</span>
            <strong className="psc-value psc-green">{countFinalizado} Concluídas</strong>
          </div>
          <div className="print-summary-card psc-highlight">
            <span className="psc-label">PERCURSO &amp; COMBUSTÍVEL (FILTRO)</span>
            <strong className="psc-value psc-amber">
              {totalKmFiltered.toFixed(1)} km • R$ {totalFuelFiltered.toFixed(2)}
            </strong>
          </div>
        </section>

        {/* Tabela Oficial 100% Enquadrada (Sem Cortes Horizontais) */}
        <table className="print-schedule-table">
          <thead>
            <tr>
              <th className="pcol-desc">CÓDIGO &amp; PAUTA DA MISSÃO</th>
              <th className="pcol-local">LOCAL &amp; PERCURSO</th>
              <th className="pcol-datetime">AGENDA &amp; HORÁRIOS</th>
              <th className="pcol-team">EQUIPE ESCALADA</th>
              <th className="pcol-status">STATUS &amp; EDIÇÃO</th>
              <th className="pcol-vehicle">VIATURA, MOTORISTA &amp; TANQUE</th>
            </tr>
          </thead>
          <tbody>
            {wallSheetMissions.length === 0 ? (
              <tr>
                <td colSpan="6" className="print-empty-row">
                  Nenhuma missão ou pauta encontrada para os filtros selecionados.
                </td>
              </tr>
            ) : (
              wallSheetMissions.map((mission) => {
                const missionCode = getMissionCode(mission, missions);
                const allocations = getMissionAllocations(mission, vehicles, members);
                const driverInfo = resolveMissionDriver(mission);
                const teamList = resolveMissionTeamMembers(mission);
                const totalKm = getMissionTotalKm(mission);
                const statusSlug = (mission.missionStatus || 'Agendada')
                  .toLowerCase()
                  .normalize('NFD')
                  .replace(/[\u0300-\u036f]/g, '')
                  .replace(/\s+/g, '-');

                return (
                  <tr key={`print-${mission.id}`} className={`print-row prow-${statusSlug}`}>
                    {/* 1. CÓDIGO & PAUTA */}
                    <td className="pcol-desc">
                      <div className="desc-cell-compact">
                        <div className="desc-top-meta">
                          <span className="mission-code-pill">#{missionCode}</span>
                          {mission.isRecurring && (
                            <span className="row-recurring-badge">
                              🔁 {mission.recurrenceDays || 'Recorrente'}
                            </span>
                          )}
                        </div>
                        <strong className="mission-name-compact">{mission.description}</strong>
                        {mission.notes && (
                          <span className="mission-notes-compact">{mission.notes}</span>
                        )}
                      </div>
                    </td>

                    {/* 2. LOCAL & PERCURSO */}
                    <td className="pcol-local">
                      <div className="local-cell-compact">
                        <div className="location-name-compact">
                          <MapPin size={12} className="pin-icon" />
                          <span>{mission.locationName || 'Local não informado'}</span>
                        </div>
                        {mission.address && (
                          <span className="location-address-compact">{mission.address}</span>
                        )}
                        {mission.distanceKm > 0 && (
                          <div className="location-distance-pill-compact">
                            <Navigation size={10} />
                            <span>
                              <strong>{totalKm} km</strong> ida e volta ({mission.distanceKm} km/trecho)
                            </span>
                          </div>
                        )}
                      </div>
                    </td>

                    {/* 3. AGENDA & HORÁRIOS */}
                    <td className="pcol-datetime">
                      <div className="agenda-compact-box">
                        <div className="agenda-date-header">
                          <Calendar size={11} className="date-icon" />
                          <strong>
                            {Boolean(mission.isMultiDay && mission.endDate && mission.endDate !== mission.date)
                              ? `${formatDateBR(mission.date)} a ${formatDateBR(mission.endDate)}`
                              : formatDateBR(mission.date)}
                          </strong>
                        </div>
                        {(() => {
                          const mProg = getMultiDayProgress(mission.date, mission.endDate);
                          if (!mProg || !mProg.isMultiDay) return null;
                          return (
                            <div style={{ marginTop: '3px', marginBottom: '4px' }}>
                              <span style={{
                                background: 'linear-gradient(135deg, #d97706, #b45309)',
                                color: '#ffffff',
                                fontSize: '0.72rem',
                                fontWeight: 800,
                                padding: '2px 7px',
                                borderRadius: '4px',
                                display: 'inline-block',
                                letterSpacing: '0.3px',
                                boxShadow: '0 1px 4px rgba(217, 119, 6, 0.4)'
                              }}>
                                📅 {mProg.badgeText.toUpperCase()}
                              </span>
                            </div>
                          );
                        })()}
                        {mission.transportType === 'client_vehicle' && (
                          <div style={{ marginTop: '2px', marginBottom: '4px' }}>
                            <span style={{
                              background: 'rgba(16, 185, 129, 0.15)',
                              border: '1px solid rgba(16, 185, 129, 0.4)',
                              color: '#34d399',
                              fontSize: '0.70rem',
                              fontWeight: 700,
                              padding: '1px 6px',
                              borderRadius: '4px',
                              display: 'inline-block'
                            }}>
                              🤝 Viatura do Contratante
                            </span>
                          </div>
                        )}
                        <div className="agenda-shift-row"><ShiftBadge mission={mission} compact /></div>
                        <div className={`agenda-times-grid ${mission.eventStartTime ? 'has-event-slot' : ''}`}>
                          <div className="ag-time-item highlight">
                            <span>Saída</span>
                            <strong>{mission.departureTime || '--:--'}</strong>
                          </div>
                          <div className="ag-time-item cyan">
                            <span>Chegada</span>
                            <strong>{mission.arrivalTimeEstimated || '--:--'}</strong>
                          </div>
                          {mission.eventStartTime && (
                            <div className="ag-time-item amber">
                              <span>Evento</span>
                              <strong>{mission.eventStartTime}</strong>
                            </div>
                          )}
                          <div className="ag-time-item muted">
                            <span>Retorno</span>
                            <strong>{mission.returnTimeEstimated || '--:--'}</strong>
                          </div>
                        </div>
                      </div>
                    </td>

                    {/* 4. EQUIPE ESCALADA */}
                    <td className="pcol-team">
                      <div className="equipe-cell-compact">
                        {(teamList.length > 0 || (Array.isArray(mission.guests) && mission.guests.length > 0) || mission.transportType === 'client_vehicle') ? (
                          <div className="equipe-compact-wrap">
                            {mission.transportType === 'client_vehicle' && (
                              <span
                                key="pmem-client-driver"
                                className="member-tag-compact is-driver-first is-client-driver"
                              >
                                <span className="driver-badge-inline">🤝</span>
                                <span className="member-name-full">Motorista do Contratante</span>
                                <span className="driver-role-tag">Motorista</span>
                              </span>
                            )}
                            {teamList.map((mem, i) => {
                              const isDriver = isMemberMissionDriver(
                                mem,
                                mission,
                                allocations,
                                driverInfo
                              );
                              return (
                                <span
                                  key={`pmem-${mem.id || i}`}
                                  className={`member-tag-compact ${isDriver ? 'is-driver-first' : ''}`}
                                >
                                  {isDriver ? (
                                    <span className="driver-badge-inline">🛞</span>
                                  ) : (
                                    <Users size={10} className="member-icon-sm" />
                                  )}
                                  <span className="member-name-full">{mem.name}</span>
                                  {isDriver && (
                                    <span className="driver-role-tag">Motorista</span>
                                  )}
                                </span>
                              );
                            })}
                            {Array.isArray(mission.guests) && mission.guests.map((g, gi) => {
                              const gName = typeof g === 'string' ? g : g.name;
                              const gRoles = Array.isArray(g?.roles) ? g.roles : (g?.role ? [g.role] : []);
                              const gRoleLabel = gRoles.length > 0 ? gRoles.join(', ') : 'Convidado';
                              return (
                                <span
                                  key={`pguest-${gi}`}
                                  className="member-tag-compact is-guest-tag"
                                  title={`${gName} — ${gRoleLabel} (Freelancer / Convidado)`}
                                >
                                  <span className="guest-badge-inline">👤</span>
                                  <span className="member-name-full">{gName}</span>
                                  <span className="guest-role-tag">{gRoleLabel}</span>
                                </span>
                              );
                            })}
                          </div>
                        ) : (
                          <span className="unassigned-badge">Sem equipe</span>
                        )}
                      </div>
                    </td>

                    {/* 5. STATUS & EDIÇÃO */}
                    <td className="pcol-status">
                      <div className="edicao-cell-compact">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
                          <div className={`board-mission-status-pill pill-${statusSlug}`}>
                            <span
                              className={`status-dot dot-${(mission.missionStatus || 'Agendada')
                                .toLowerCase()
                                .replace(/\s+/g, '-')}`}
                            ></span>
                            <span>{mission.missionStatus || 'Agendada'}</span>
                          </div>
                          {(() => {
                            const mRest = getMultiDayRestStatus(mission);
                            if (!mRest || !mRest.isMultiDay || !mRest.inPeriod) return null;
                            if (mission.missionStatus !== 'Em Execução' && mission.missionStatus !== 'Em Preparo') return null;
                            return (
                              <span
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '3px',
                                  padding: '1px 5px',
                                  borderRadius: '4px',
                                  fontSize: '0.68rem',
                                  fontWeight: 800,
                                  background: mRest.isResting ? 'rgba(56, 189, 248, 0.16)' : 'rgba(234, 179, 8, 0.16)',
                                  border: mRest.isResting ? '1px solid rgba(56, 189, 248, 0.45)' : '1px solid rgba(234, 179, 8, 0.45)',
                                  color: mRest.isResting ? '#38bdf8' : '#facc15'
                                }}
                              >
                                {mRest.icon} {mRest.badgeText}
                              </span>
                            );
                          })()}
                        </div>

                        {!hasMissionPostProduction(mission) ? (
                          <div className="postprod-compact-strip">
                            <div className="pp-badge pp-badge-not-applicable">
                              <span>Pós-Produção: Não se aplica</span>
                            </div>
                          </div>
                        ) : (
                          <div className="postprod-compact-strip">
                            {mission.editorNamesDisplay || mission.editorName ? (
                              <div className="pp-badge pp-badge-editor">
                                <Film size={10} />
                                <span>{mission.editorNamesDisplay || mission.editorName}</span>
                              </div>
                            ) : (
                              <div className="pp-badge pp-badge-unassigned">
                                <Film size={10} />
                                <em>Sem Editor</em>
                              </div>
                            )}

                            {mission.deliveryDeadlineDate && (
                              <div className="pp-badge pp-badge-deadline">
                                <Clock size={10} />
                                <span>
                                  {formatDateBR(mission.deliveryDeadlineDate).slice(0, 5)}{' '}
                                  {mission.deliveryDeadlineTime || '18:00'}
                                </span>
                              </div>
                            )}

                            {mission.editionDeliveryStatus && (
                              <div
                                className={`pp-badge pp-badge-delivery ${mission.editionDeliveryStatus === 'Dentro do Prazo' ? 'ontime' : 'late'
                                  }`}
                              >
                                {mission.editionDeliveryStatus === 'Dentro do Prazo'
                                  ? '✅ No Prazo'
                                  : '⚠️ Fora do Prazo'}
                              </div>
                            )}

                            {mission.serverFilePath && (
                              <div className="pp-badge pp-badge-server-path">
                                <Folder size={10} />
                                <span
                                  style={{
                                    maxWidth: '120px',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap',
                                  }}
                                >
                                  {mission.serverFilePath}
                                </span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </td>

                    {/* 6. VIATURA, MOTORISTA & TANQUE */}
                    <td className="pcol-vehicle">
                      <div className="viatura-cell-compact">
                        {allocations.length > 0 ? (
                          <div className="veh-mini-cards-stack">
                            {allocations.map((alloc, aIdx) => {
                              const vObj = alloc.vehicle;
                              const vTel = vObj
                                ? computeVehicleFuelTelemetry(vObj, missions, fuelSettings)
                                : null;
                              const mBd = vObj
                                ? computeMissionVehicleFuelBreakdown({
                                  vehicle: vObj,
                                  totalRoundTripKm: totalKm,
                                  currentTelemetry: vTel,
                                  fuelPricePerLiter: fuelSettings,
                                })
                                : null;

                              const isElecV = isElectricVehicle(vObj);
                              const unitV = isElecV ? 'kWh' : 'L';
                              const iconV = isElecV ? '⚡' : '⛽';
                              const litersUsed =
                                mBd && mBd.litersNeeded > 0
                                  ? mBd.litersNeeded
                                  : Number(mission.estimatedFuelLiters || 0);
                              const costUsed =
                                mBd && mBd.totalCost > 0
                                  ? mBd.totalCost
                                  : Number(mission.estimatedFuelCost || 0);

                              return (
                                <div key={`pveh-${aIdx}`} className="veh-mini-card">
                                  <div className="vmc-top-row">
                                    <div className="vmc-ident">
                                      <Car size={12} className="veh-car-icon" />
                                      <strong className="vmc-name-full">
                                        {vObj ? vObj.name : alloc.vehicleName}
                                      </strong>
                                    </div>
                                    {vObj && <span className="vmc-plate">{vObj.plate}</span>}
                                  </div>

                                  <div className="vmc-middle-row">
                                    <div className="vmc-driver-chip">
                                      <span className="veh-driver-wheel">🛞</span>
                                      <span className="vmc-driver-label">Motorista:</span>
                                      <strong className="vmc-driver-name-full">
                                        {alloc.driverName || driverInfo.name || 'Definir'}
                                      </strong>
                                    </div>

                                    {vTel && (
                                      <span
                                        className={`veh-tank-mini-pill ${vTel.isReserveAlert ? 'pill-reserve' : 'pill-ok'
                                          }`}
                                      >
                                        {iconV} {vTel.currentPercent}% ({vTel.currentLiters}{unitV})
                                      </span>
                                    )}
                                  </div>

                                  <div className="vmc-bottom-row">
                                    <span className="vmc-fuel-stat">
                                      {iconV} Consumo: ~{litersUsed}{unitV} • R$ {costUsed.toFixed(2)}
                                    </span>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        ) : mission.transportType === 'client_vehicle' ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '2px' }}>
                            <span className="unassigned-badge" style={{ color: '#059669', fontWeight: 'bold' }}>
                              🤝 Viatura do Contratante
                            </span>
                            <small style={{ fontSize: '10px', color: '#475569' }}>
                              🛞 Condutor: Equipe do Contratante
                            </small>
                          </div>
                        ) : (
                          <span className="unassigned-badge" style={{ color: '#64748b' }}>
                            Sem viatura
                          </span>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>

        {/* Rodapé de Conferência e Assinatura de Parede */}
        <footer className="print-doc-footer">
          <div className="print-signatures">
            <div className="print-sig-line">
              <span>Coordenação de Operações / Pauta</span>
            </div>
            <div className="print-sig-line">
              <span>Controle de Frotas &amp; Viaturas</span>
            </div>
            <div className="print-sig-line">
              <span>Direção MegaFilmes &amp; Mega Print</span>
            </div>
          </div>
          <div className="print-footer-meta">
            <span>
              Documento gerado pelo sistema <strong>GestorMF — MegaFilmes &amp; Mega Print</strong>
            </span>
            <span>Emissão: {emittedAtStr}</span>
          </div>
        </footer>
      </div>

      {/* Cabeçalho da Tabela de Serviço (Tela Interativa) */}
      <div className="board-header screen-only-block">
        <div className="board-title-group">
          <div className="board-badge">DIGITAL &amp; INTEGRADA</div>
          <h1 className="board-main-title">TABELA DE SERVIÇO</h1>
          <p className="board-subtitle">
            Escala diária de filmagens, impressões, equipes e viaturas — clique em qualquer missão para abrir a ficha completa
          </p>
        </div>

        <div className="board-header-actions">
          {/* Seletor de 3 Modos de Visualização: Tabela, Semana e Mês */}
          <div className="board-view-mode-pills">
            <button
              type="button"
              className={`view-pill-btn ${viewMode === 'table' ? 'active' : ''}`}
              onClick={() => handleSetViewMode('table')}
              title="Modo Tabela Detalhada"
            >
              <Table size={14} />
              <span>Tabela</span>
            </button>
            <button
              type="button"
              className={`view-pill-btn ${viewMode === 'week' ? 'active' : ''}`}
              onClick={() => handleSetViewMode('week')}
              title="Modo Semana (Visão de 7 dias da escala)"
            >
              <CalendarRange size={14} />
              <span>Semana</span>
            </button>
            <button
              type="button"
              className={`view-pill-btn ${viewMode === 'month' ? 'active' : ''}`}
              onClick={() => handleSetViewMode('month')}
              title="Modo Mês (Calendário Mensal Completo)"
            >
              <CalendarDays size={14} />
              <span>Mês</span>
            </button>
          </div>

          <button className="btn-secondary" onClick={handlePrint} title="Imprimir versão para parede ou PDF">
            <Printer size={16} /> Imprimir / Parede
          </button>
          {canCreateMission && (
            <button className="btn-primary" onClick={onNewMission}>
              <Plus size={16} /> Nova Missão / Pauta
            </button>
          )}
        </div>
      </div>

      {/* Resumo Rápido (KPIs da Escala — Padrão: Ativas sem Finalizadas) */}
      <div className="board-kpi-strip">
        <div
          className={`board-kpi-chip ${filterMissionStatus === 'ATIVAS' ? 'active' : ''}`}
          onClick={() => {
            setFilterMissionStatus('ATIVAS');
            setCurrentPage(1);
          }}
          title="Padrão: Exibe Agendadas, Em Preparo e Em Execução"
        >
          <span className="bkpi-dot dot-all"></span>
          <div>
            <span className="bkpi-label">Missões Ativas (Padrão)</span>
            <strong className="bkpi-val">
              <span className="bkpi-num">{countAgendada + countExec}</span>
              <span className="bkpi-text">{(countAgendada + countExec) === 1 ? 'Disponível' : 'Disponíveis'}</span>
            </strong>
          </div>
        </div>

        <div
          className={`board-kpi-chip ${filterMissionStatus === 'ANDAMENTO' ? 'active' : ''}`}
          onClick={() => {
            setFilterMissionStatus(filterMissionStatus === 'ANDAMENTO' ? 'ATIVAS' : 'ANDAMENTO');
            setCurrentPage(1);
          }}
        >
          <span className="bkpi-dot dot-exec"></span>
          <div>
            <span className="bkpi-label">Em Execução / Preparo</span>
            <strong className="bkpi-val text-red">
              <span className="bkpi-num">{countExec}</span>
              <span className="bkpi-text">Em Andamento</span>
            </strong>
          </div>
        </div>

        <div
          className={`board-kpi-chip ${filterMissionStatus === 'Agendada' ? 'active' : ''}`}
          onClick={() => {
            setFilterMissionStatus(filterMissionStatus === 'Agendada' ? 'ATIVAS' : 'Agendada');
            setCurrentPage(1);
          }}
        >
          <span className="bkpi-dot dot-sched"></span>
          <div>
            <span className="bkpi-label">Agendadas</span>
            <strong className="bkpi-val text-cyan">
              <span className="bkpi-num">{countAgendada}</span>
              <span className="bkpi-text">{countAgendada === 1 ? 'Pauta' : 'Pautas'}</span>
            </strong>
          </div>
        </div>

        <div
          className={`board-kpi-chip ${filterMissionStatus === 'Pendente' ? 'active' : ''} ${countOverdue > 0 ? 'kpi-has-overdue' : ''}`}
          onClick={() => {
            setFilterMissionStatus(filterMissionStatus === 'Pendente' ? 'ATIVAS' : 'Pendente');
            setCurrentPage(1);
          }}
          title={countOverdue > 0 ? `${countOverdue} missão(ões) de pós-produção atrasadas!` : 'Clique para visualizar as missões pendentes de pós-produção'}
        >
          <span className={`bkpi-dot ${countOverdue > 0 ? 'dot-overdue' : 'dot-pendente'}`}></span>
          <div>
            <span className="bkpi-label">Pendentes (Pós-Prod.)</span>
            <strong className={`bkpi-val ${countOverdue > 0 ? 'text-red' : 'text-amber'}`}>
              <span className="bkpi-num">{countPendente}</span>
              <span className="bkpi-text">{countPendente === 1 ? 'Pendente' : 'Pendentes'}</span>
              {countOverdue > 0 && (
                <span className="bkpi-overdue-tag">
                  <span className="bkpi-sep">•</span>
                  <span className="bkpi-num">{countOverdue}</span>
                  <span className="bkpi-text">{countOverdue === 1 ? 'Atrasada' : 'Atrasadas'}</span>
                </span>
              )}
            </strong>
          </div>
        </div>

        <div
          className={`board-kpi-chip ${(filterMissionStatus === 'Finalizado' || filterMissionStatus === 'Finalizada') ? 'active' : ''}`}
          onClick={() => {
            setFilterMissionStatus(
              filterMissionStatus === 'Finalizado' || filterMissionStatus === 'Finalizada'
                ? 'ATIVAS'
                : 'Finalizada'
            );
            setCurrentPage(1);
          }}
          title="Clique para visualizar as missões finalizadas"
        >
          <span className="bkpi-dot dot-done"></span>
          <div>
            <span className="bkpi-label">Finalizadas (Histórico)</span>
            <strong className="bkpi-val text-green">
              <span className="bkpi-num">{countFinalizado}</span>
              <span className="bkpi-text">{countFinalizado === 1 ? 'Concluída' : 'Concluídas'}</span>
            </strong>
          </div>
        </div>

        {/* Resumo de Percurso & Combustível: Apenas Gestores e Administradores */}
        {canViewFinancials && (
          <div className="board-kpi-chip static-summary">
            <Route size={16} className="icon-accent" />
            <div>
              <span className="bkpi-label">Percurso &amp; Combustível (Filtro)</span>
              <strong className="bkpi-val gold">
                <span className="bkpi-num">{totalKmFiltered.toFixed(1)}</span>
                <span className="bkpi-text">km</span>
                <span className="bkpi-sep">•</span>
                <span className="bkpi-text">R$</span>
                <span className="bkpi-num">{totalFuelFiltered.toFixed(2)}</span>
              </strong>
            </div>
          </div>
        )}
      </div>

      {/* Barra de Filtros e Busca Rápida */}
      <div className="board-filter-toolbar">
        <div className="search-input-wrapper">
          <Search size={16} className="search-icon" />
          <input
            type="text"
            placeholder="Buscar por código (ex: 202610281), pauta, equipe, motorista, local ou viatura..."
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setCurrentPage(1);
            }}
            className="board-search-input"
          />
          {searchTerm && (
            <button
              type="button"
              className="search-clear-btn"
              onClick={() => {
                setSearchTerm('');
                setCurrentPage(1);
              }}
              title="Limpar busca"
            >
              <X size={14} />
            </button>
          )}
        </div>

        <div className="filter-pills">
          <span className="filter-label">Pós-Produção:</span>
          {['TODOS', 'Pendente', 'Em Edição', 'Edição Concluída', 'Não se aplica'].map((status) => (
            <button
              key={status}
              className={`filter-pill ${filterEditionStatus === status ? 'active' : ''}`}
              onClick={() => {
                setFilterEditionStatus(status);
                setCurrentPage(1);
              }}
            >
              {status === 'TODOS' ? 'Todos' : status}
            </button>
          ))}
        </div>
      </div>

      {/* Visualização 1: Tabela (Desktop + Mobile + Paginação) */}
      {viewMode === 'table' && (
        <>
          {/* Grid da Tabela de Serviço (Exclusivo Desktop / PC - 100% inalterado) */}
          <div className="table-responsive-wrapper desktop-service-board">
            <table className="whiteboard-table compact-service-table">
              <thead>
                <tr>
                  <th className="col-desc">CÓDIGO &amp; PAUTA DA MISSÃO</th>
                  <th className="col-local">LOCAL &amp; PERCURSO</th>
                  <th className="col-agenda">AGENDA &amp; HORÁRIOS</th>
                  <th className="col-equipe">EQUIPE ESCALADA</th>
                  <th className="col-edicao">STATUS &amp; EDIÇÃO</th>
                  <th className="col-viatura">
                    {canViewFinancials ? 'VIATURA, MOTORISTA & TANQUE' : 'VIATURA & MOTORISTA'}
                  </th>
                  <th className="col-acoes">AÇÕES</th>
                </tr>
              </thead>
              <tbody>
                {paginatedMissions.length === 0 ? (
                  <tr>
                    <td colSpan="7" className="empty-table-cell">
                      <div className="empty-state">
                        <Film size={36} className="empty-icon" />
                        <p>Nenhuma missão encontrada com os filtros selecionados.</p>
                        <button className="btn-primary-sm" onClick={onNewMission}>
                          Cadastrar Nova Missão
                        </button>
                      </div>
                    </td>
                  </tr>
                ) : (
                  paginatedMissions.map((mission) => {
                    const missionCode = getMissionCode(mission, missions);
                    const allocations = getMissionAllocations(mission, vehicles, members);
                    const driverInfo = resolveMissionDriver(mission);
                    const teamList = resolveMissionTeamMembers(mission);
                    const statusSlug = (mission.missionStatus || 'Agendada')
                      .toLowerCase()
                      .normalize('NFD')
                      .replace(/[\u0300-\u036f]/g, '')
                      .replace(/\s+/g, '-');
                    const isSelectedRow = selectedDetailMissionId === mission.id;
                    const isOverdueMission = checkIsMissionOverdue(mission);
                    const isAssignedEditor = checkIsAssignedEditor(mission);
                    const deliverySummary = getMissionEditionDeliverySummary(mission, members);

                    const myMemIdStr = userMember ? String(userMember.id) : (currentUser ? String(currentUser.id) : '');
                    const myMemNameNorm = (userMember?.name || currentUser?.name || '').trim().toLowerCase();

                    const matchedEditorObj = deliverySummary.assignedEditors.find((ed) => {
                      const edIdStr = String(ed.id);
                      const edNameNorm = (ed.name || '').trim().toLowerCase();
                      if (myMemIdStr && (edIdStr === myMemIdStr || edIdStr.includes(myMemIdStr))) return true;
                      if (myMemNameNorm && (edNameNorm === myMemNameNorm || edNameNorm.includes(myMemNameNorm) || myMemNameNorm.includes(edNameNorm))) return true;
                      const firstWord = myMemNameNorm.split(' ')[0];
                      if (firstWord && firstWord.length >= 3 && edNameNorm.includes(firstWord)) return true;
                      return false;
                    });

                    const isUserAssignedToThis = Boolean(matchedEditorObj) || isAssignedEditor;
                    const edKey = matchedEditorObj ? String(matchedEditorObj.id) : myMemIdStr;
                    const isMyPartDone = Boolean(deliverySummary.deliveryMap[edKey]?.status === 'delivered');
                    const canConcludeThis = isAssignedEditor || canAdminManageEdition;

                    return (
                      <tr
                        key={mission.id}
                        className={`whiteboard-row row-status-${statusSlug} ${isSelectedRow ? 'row-selected' : ''} ${isOverdueMission ? 'mission-row-overdue' : ''}`}
                        onClick={() => setSelectedDetailMissionId(mission.id)}
                        title="Clique para abrir a Ficha Completa da Missão"
                      >
                        {/* 1. CÓDIGO & DESCRIÇÃO COMPLETA E LEGÍVEL */}
                        <td className="col-desc">
                          <div className="desc-cell-compact">
                            <div className="desc-top-meta">
                              <span
                                className="mission-code-pill"
                                title={`Código da missão: ${missionCode} (Ano + Mês + Dia + Ordem do Dia)`}
                              >
                                #{missionCode}
                              </span>
                              <span className="row-ficha-badge">
                                <Eye size={10} /> Ver Ficha
                              </span>
                              {mission.isRecurring && (
                                <span
                                  className="row-recurring-badge"
                                  title={`Missão Recorrente ${mission.recurrenceDays ? `(${mission.recurrenceDays})` : ''}`}
                                >
                                  <Repeat size={10} /> {mission.recurrenceDays || 'Recorrente'}
                                </span>
                              )}
                            </div>
                            <strong className="mission-name-compact">
                              {mission.description}
                            </strong>
                            {mission.notes && (
                              <span className="mission-notes-compact">
                                {mission.notes}
                              </span>
                            )}
                          </div>
                        </td>

                        {/* 2. LOCAL & PERCURSO SEM ABREVIAÇÃO */}
                        <td className="col-local">
                          <div className="local-cell-compact">
                            <div className="location-name-compact">
                              <MapPin size={13} className="pin-icon" />
                              <span>{mission.locationName || 'Local não informado'}</span>
                            </div>
                            {mission.address && (
                              <span className="location-address-compact">
                                {mission.address}
                              </span>
                            )}
                            {mission.distanceKm > 0 && (
                              <div className="location-distance-pill-compact">
                                <Navigation size={10} />
                                <span>
                                  <strong>{getMissionTotalKm(mission)} km</strong> ida e volta ({mission.distanceKm} km/trecho)
                                </span>
                              </div>
                            )}
                          </div>
                        </td>

                        {/* 3. AGENDA & HORÁRIOS COMPLETOS (SEM ABREVIAÇÕES) */}
                        <td className="col-agenda">
                          <div className="agenda-compact-box">
                            <div className="agenda-date-header">
                              <Calendar size={12} className="date-icon" />
                              <strong>
                                {Boolean(mission.isMultiDay && mission.endDate && mission.endDate !== mission.date)
                                  ? `${formatDateBR(mission.date)} a ${formatDateBR(mission.endDate)}`
                                  : formatDateBR(mission.date)}
                              </strong>
                            </div>
                            {(() => {
                              const mProg = getMultiDayProgress(mission.date, mission.endDate);
                              if (!mProg || !mProg.isMultiDay) return null;
                              const mRest = getMultiDayRestStatus(mission);
                              return (
                                <div style={{ marginTop: '3px', marginBottom: '4px', display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                  <span style={{
                                    background: 'linear-gradient(135deg, #d97706, #b45309)',
                                    color: '#ffffff',
                                    fontSize: '0.74rem',
                                    fontWeight: 800,
                                    padding: '2px 7px',
                                    borderRadius: '4px',
                                    display: 'inline-block',
                                    letterSpacing: '0.3px',
                                    boxShadow: '0 1px 4px rgba(217, 119, 6, 0.4)'
                                  }}>
                                    📅 {mProg.badgeText.toUpperCase()}
                                  </span>
                                  {mRest && mRest.startTime && mRest.endTime && (
                                    <span style={{
                                      fontSize: '0.68rem',
                                      color: '#94a3b8',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '3px'
                                    }} title={`Horário de evento no local: ${mRest.startTime} às ${mRest.endTime}`}>
                                      ⏰ {mRest.startTime} às {mRest.endTime}
                                    </span>
                                  )}
                                </div>
                              );
                            })()}
                            {mission.transportType === 'client_vehicle' && (
                              <div style={{ marginTop: '2px', marginBottom: '4px' }}>
                                <span className="badge-client-vehicle-agenda" title="Missão realizada na viatura do próprio contratante">
                                  🤝 Viatura do Contratante
                                </span>
                              </div>
                            )}
                            <div className="agenda-shift-row"><ShiftBadge mission={mission} compact /></div>
                            <div className={`agenda-times-grid ${mission.eventStartTime ? 'has-event-slot' : ''}`}>
                              <div className="ag-time-item highlight">
                                <span>Saída</span>
                                <strong>{mission.departureTime || '--:--'}</strong>
                              </div>
                              <div className="ag-time-item cyan">
                                <span>Chegada</span>
                                <strong>{mission.arrivalTimeEstimated || '--:--'}</strong>
                              </div>
                              {mission.eventStartTime && (
                                <div className="ag-time-item amber">
                                  <span>Evento</span>
                                  <strong>{mission.eventStartTime}</strong>
                                </div>
                              )}
                              <div className="ag-time-item muted">
                                <span>Retorno</span>
                                <strong>{mission.returnTimeEstimated || '--:--'}</strong>
                              </div>
                            </div>
                          </div>
                        </td>

                        {/* 4. EQUIPE ESCALADA (MOTORISTA SEMPRE EM 1º LUGAR E EM DESTAQUE NO TOPO) */}
                        <td className="col-equipe">
                          <div className="equipe-cell-compact">
                            {(teamList.length > 0 || (Array.isArray(mission.guests) && mission.guests.length > 0) || mission.transportType === 'client_vehicle') ? (
                              <div className="equipe-compact-wrap">
                                {/* Motorista do Contratante sempre no topo se a condução for da viatura do cliente */}
                                {mission.transportType === 'client_vehicle' && (
                                  <span
                                    className="member-tag-compact is-driver-first is-client-driver"
                                    title="Viatura e motorista pertencem ao contratante. O colaborador vai exclusivamente como integrante técnico da missão."
                                  >
                                    <span className="driver-badge-inline" title="Condutor da Viatura do Contratante">
                                      🤝
                                    </span>
                                    <span className="member-name-full">Motorista do Contratante</span>
                                    <span className="driver-role-tag">Motorista</span>
                                  </span>
                                )}
                                {teamList.map((mem, i) => {
                                  const isDriver = isMemberMissionDriver(
                                    mem,
                                    mission,
                                    allocations,
                                    driverInfo
                                  );
                                  return (
                                    <span
                                      key={mem.id || i}
                                      className={`member-tag-compact ${isDriver ? 'is-driver-first' : ''}`}
                                      title={
                                        isDriver
                                          ? `${mem.name} (${mem.role}) — Motorista Responsável pela Viatura`
                                          : `${mem.name} (${mem.role})`
                                      }
                                    >
                                      {isDriver ? (
                                        <span className="driver-badge-inline" title="Condutor da Viatura">
                                          🛞
                                        </span>
                                      ) : mem.photoUrl ? (
                                        <img
                                          src={mem.photoUrl}
                                          alt={mem.name}
                                          className="member-tag-avatar-sm"
                                        />
                                      ) : (
                                        <Users size={11} className="member-icon-sm" />
                                      )}
                                      <span className="member-name-full">{mem.name}</span>
                                      {isDriver && (
                                        <span className="driver-role-tag">Motorista</span>
                                      )}
                                    </span>
                                  );
                                })}
                                {Array.isArray(mission.guests) && mission.guests.map((g, gi) => {
                                  const gName = typeof g === 'string' ? g : g.name;
                                  const gRoles = Array.isArray(g?.roles) ? g.roles : (g?.role ? [g.role] : []);
                                  const gRoleLabel = gRoles.length > 0 ? gRoles.join(', ') : 'Convidado';
                                  return (
                                    <span
                                      key={`guest-${gi}`}
                                      className="member-tag-compact is-guest-tag"
                                      title={`${gName} — ${gRoleLabel} (Convidado Externo / Freelancer)`}
                                    >
                                      <span className="guest-badge-inline" title="Convidado / Freelancer">
                                        👤
                                      </span>
                                      <span className="member-name-full">{gName}</span>
                                      <span className="guest-role-tag">{gRoleLabel}</span>
                                    </span>
                                  );
                                })}
                              </div>
                            ) : (
                              <span className="unassigned-badge">Sem equipe</span>
                            )}
                          </div>
                        </td>

                        {/* 5. STATUS & EDIÇÃO (Com identificação de editor, prazo, pontualidade e ações de conclusão/reabertura) */}
                        <td className="col-edicao" onClick={(e) => e.stopPropagation()}>
                          <div className="edicao-cell-compact">
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <div
                                className={`board-mission-status-pill ${isOverdueMission && mission.missionStatus === 'Pendente' ? 'pill-atrasada' : `pill-${statusSlug}`}`}
                                onClick={() => setSelectedDetailMissionId(mission.id)}
                                style={{ cursor: 'pointer' }}
                                title={isOverdueMission ? 'Missão de pós-produção com entrega atrasada!' : 'Clique para ver os detalhes da missão'}
                              >
                                <span
                                  className={`status-dot ${isOverdueMission && mission.missionStatus === 'Pendente' ? 'dot-atrasada' : `dot-${(mission.missionStatus || 'Agendada')
                                    .toLowerCase()
                                    .replace(/\s+/g, '-')}`}`}
                                ></span>
                                <span>{isOverdueMission && mission.missionStatus === 'Pendente' ? 'Atrasado' : (mission.missionStatus || 'Agendada')}</span>
                              </div>

                              {(() => {
                                const mRest = getMultiDayRestStatus(mission);
                                if (!mRest || !mRest.isMultiDay || !mRest.inPeriod) return null;
                                if (mission.missionStatus !== 'Em Execução' && mission.missionStatus !== 'Em Preparo') return null;

                                return (
                                  <span
                                    className={`board-rest-status-pill ${mRest.isResting ? 'pill-resting' : 'pill-activity'}`}
                                    title={mRest.description}
                                  >
                                    <span>{mRest.icon}</span>
                                    <span>{mRest.badgeText}</span>
                                  </span>
                                );
                              })()}
                            </div>

                            {/* Bloco de Informações de Pós-Produção */}
                            {!hasMissionPostProduction(mission) ? (
                              <div className="postprod-compact-strip">
                                <div className="pp-badge pp-badge-not-applicable" title="Pós-produção não necessária para esta missão (Não se aplica / Mega Print / Instalação)">
                                  <span>Pós-Produção: Não se aplica</span>
                                </div>
                              </div>
                            ) : (
                              <div className="postprod-compact-strip">
                                {/* Fluxo Visual dos Editores: Quem entregou e quem falta entregar */}
                                {deliverySummary.assignedEditors.length > 0 ? (
                                  <div className="pp-editors-flow-wrap">
                                    <div className="pp-editors-chips-grid">
                                      {deliverySummary.assignedEditors.map((ed) => {
                                        const edDeliv = deliverySummary.deliveryMap[String(ed.id)];
                                        const isDelivered = edDeliv && edDeliv.status === 'delivered';
                                        const isMe = matchedEditorObj && String(matchedEditorObj.id) === String(ed.id);
                                        const deliveredTimeLabel = isDelivered && edDeliv?.deliveredAt
                                          ? formatDeliveryDateTimeBR(edDeliv.deliveredAt, true)
                                          : '';

                                        return (
                                          <div
                                            key={ed.id}
                                            className={`pp-editor-status-chip ${isDelivered ? 'is-delivered' : 'is-pending'} ${isMe ? 'is-me' : ''}`}
                                            title={
                                              isDelivered
                                                ? `${ed.name}: Concluído e entregue ${edDeliv?.deliveredAt ? `em ${formatDeliveryDateTimeBR(edDeliv.deliveredAt)}` : ''}`
                                                : `${ed.name}: Aguardando conclusão da sua parte`
                                            }
                                            style={{ flexDirection: 'column', alignItems: 'stretch', gap: '3px' }}
                                          >
                                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', width: '100%' }}>
                                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', overflow: 'hidden' }}>
                                                <Film size={10} style={{ flexShrink: 0 }} />
                                                <span className="pp-chip-name">{ed.name}</span>
                                              </div>
                                              <span className={`pp-chip-tag ${isDelivered ? 'tag-delivered' : 'tag-pending'}`}>
                                                {isDelivered ? '✅ Entregou' : '⏳ Pendente'}
                                              </span>
                                            </div>
                                            {deliveredTimeLabel && (
                                              <div style={{ fontSize: '0.64rem', color: '#6ee7b7', display: 'flex', alignItems: 'center', gap: '4px', opacity: 0.92 }}>
                                                <Clock size={9} style={{ flexShrink: 0 }} />
                                                <span>Entregue: {deliveredTimeLabel}</span>
                                              </div>
                                            )}
                                          </div>
                                        );
                                      })}
                                    </div>

                                    {deliverySummary.assignedEditors.length > 1 && (
                                      <div className="pp-team-counter-strip">
                                        <span>👥 {deliverySummary.deliveredEditors.length}/{deliverySummary.assignedEditors.length} Concluídos</span>
                                        {deliverySummary.pendingEditors.length > 0 && (
                                          <span className="pp-team-pending-names" title={`Aguardando: ${deliverySummary.pendingEditors.map((p) => p.name).join(', ')}`}>
                                            Falta: {deliverySummary.pendingEditors.map((p) => p.name).join(', ')}
                                          </span>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <div className="pp-badge pp-badge-unassigned" title="Sem editor designado">
                                    <Film size={11} />
                                    <em>Sem Editor</em>
                                  </div>
                                )}

                                {/* Prazo de Entrega */}
                                {mission.deliveryDeadlineDate && (
                                  <div className="pp-badge pp-badge-deadline" title={`Prazo estipulado: ${formatDateBR(mission.deliveryDeadlineDate)} às ${mission.deliveryDeadlineTime || '18:00'}`}>
                                    <Clock size={11} />
                                    <span>{formatDateBR(mission.deliveryDeadlineDate).slice(0, 5)} {mission.deliveryDeadlineTime || '18:00'}</span>
                                  </div>
                                )}

                                {/* Alerta de Missão Reaberta / Em Atraso */}
                                {isOverdueMission && (
                                  <div
                                    className="pp-badge pp-badge-overdue"
                                    title={mission.reopenReason ? `Retrabalho solicitado: ${mission.reopenReason}` : 'Prazo estipulado de entrega expirado'}
                                  >
                                    <AlertTriangle size={11} />
                                    <span>{mission.reopenReason ? 'Ajustes Solicitados' : 'Atrasado'}</span>
                                  </div>
                                )}

                                {/* Tag de Pontualidade se Concluída */}
                                {mission.editionDeliveryStatus && (
                                  <div className={`pp-badge pp-badge-delivery ${mission.editionDeliveryStatus === 'Dentro do Prazo' ? 'ontime' : 'late'}`}>
                                    {mission.editionDeliveryStatus === 'Dentro do Prazo' ? '✅ No Prazo' : '⚠️ Fora do Prazo'}
                                  </div>
                                )}

                                {/* Caminho dos Arquivos no Servidor */}
                                {mission.serverFilePath && (
                                  <div
                                    className="pp-badge pp-badge-server-path"
                                    title={`Local no Servidor: ${mission.serverFilePath} (Clique para copiar)`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (navigator.clipboard) {
                                        navigator.clipboard.writeText(mission.serverFilePath);
                                        alertDialog({
                                          title: 'Caminho Copiado!',
                                          message: `Caminho copiado para a área de transferência:\n\n${mission.serverFilePath}`,
                                          variant: 'info'
                                        });
                                      }
                                    }}
                                    style={{ cursor: 'pointer', background: 'rgba(56, 189, 248, 0.12)', borderColor: 'rgba(56, 189, 248, 0.35)', color: '#38bdf8' }}
                                  >
                                    <Folder size={11} />
                                    <span style={{ maxWidth: '120px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                      {mission.serverFilePath}
                                    </span>
                                  </div>
                                )}
                              </div>
                            )}

                            {/* Botões Operacionais de Conclusão / Aprovação / Recusa */}
                            {hasMissionPostProduction(mission) && (
                              <div className="postprod-actions-row">
                                {/* 1. Tarefa de pós-produção pendente / em andamento (ainda não 100% entregue pelos editores) */}
                                {!deliverySummary.isFullyDelivered && mission.editionStatus !== 'Edição Concluída' && mission.editionStatus !== 'Entregue' && (
                                  <>
                                    {isUserAssignedToThis ? (
                                      isMyPartDone ? (
                                        <div className="pp-user-delivered-block">
                                          <div className="pp-user-delivered-badge" title="Você já concluiu e enviou a sua parte desta edição!">
                                            <CheckCircle2 size={12} />
                                            <span>Sua Parte Entregue</span>
                                          </div>
                                          {deliverySummary.pendingEditors.length > 0 && (
                                            <div className="pp-waiting-others-hint">
                                              ⏳ Falta: {deliverySummary.pendingEditors.map((p) => p.name).join(', ')}
                                            </div>
                                          )}
                                          <button
                                            type="button"
                                            className="btn-pp-update-mine"
                                            onClick={() => handleConcludeEdition(mission)}
                                            title="Ver ou atualizar informações da sua entrega de pós-produção"
                                          >
                                            <Edit2 size={10} />
                                            <span>Ver / Atualizar</span>
                                          </button>
                                        </div>
                                      ) : (
                                        <button
                                          type="button"
                                          className="btn-pp-conclude"
                                          onClick={() => handleConcludeEdition(mission)}
                                          title="Concluir e entregar a sua parte da pós-produção"
                                        >
                                          <CheckCircle2 size={12} />
                                          <span>{deliverySummary.hasMultipleEditors ? 'Entregar Minha Parte' : 'Concluir Tarefa'}</span>
                                        </button>
                                      )
                                    ) : canAdminManageEdition ? (
                                      <div className="pp-admin-partial-block" style={{ display: 'flex', flexDirection: 'column', gap: '3px', width: '100%' }}>
                                        {deliverySummary.pendingEditors.length > 0 && (
                                          <span className="pp-waiting-others-hint" style={{ fontSize: '0.68rem' }}>
                                            ⏳ Falta: {deliverySummary.pendingEditors.map((p) => p.name).join(', ')}
                                          </span>
                                        )}
                                        <button
                                          type="button"
                                          className="btn-pp-conclude"
                                          onClick={() => handleConcludeEdition(mission)}
                                          title="Concluir tarefa ou registrar entrega como Administrador"
                                        >
                                          <CheckCircle2 size={12} />
                                          <span>Concluir Tarefa</span>
                                        </button>
                                      </div>
                                    ) : (
                                      <span className={`status-static-tag ${isOverdueMission ? 'status-atrasado' : 'status-pendente'}`}>
                                        {isOverdueMission ? '⚠️ Atrasado' : `Edição: ${mission.editionStatus || 'Pendente'}`}
                                      </span>
                                    )}
                                  </>
                                )}

                                {/* 2. Edição CONCLUÍDA por todos os editores: Apenas Administradores podem aceitar ou rejeitar */}
                                {(deliverySummary.isFullyDelivered || mission.editionStatus === 'Edição Concluída' || mission.editionStatus === 'Entregue') && mission.missionStatus !== 'Finalizada' && (
                                  <div className="pp-approval-flow-row">
                                    {!canAdminManageEdition ? (
                                      <div
                                        className="btn-pp-waiting"
                                        title="Material 100% concluído por todos os editores. Aguardando aceitação e confirmação pelo Administrador."
                                      >
                                        <Clock size={12} />
                                        <span>Aguardando Confirmação</span>
                                      </div>
                                    ) : (
                                      <div className="pp-admin-buttons">
                                        <button
                                          type="button"
                                          className="btn-pp-reopen"
                                          onClick={() => handleReopenClick(mission)}
                                          title="Rejeitar material e solicitar ajustes / novo prazo para os editores"
                                        >
                                          <RotateCcw size={11} />
                                          <span>Rejeitar e Reabrir</span>
                                        </button>
                                        <button
                                          type="button"
                                          className="btn-pp-approve"
                                          onClick={() => handleApproveEdition(mission)}
                                          title="Confirmar finalização da missão e encerrar serviço"
                                        >
                                          <CheckCheck size={12} />
                                          <span>Confirmar Finalização</span>
                                        </button>
                                      </div>
                                    )}
                                  </div>
                                )}

                                {/* 3. Missão já finalizada (com botão de Reabertura para o Administrador) */}
                                {mission.missionStatus === 'Finalizada' && (
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', width: '100%' }}>
                                    <span className="pp-concluded-badge">
                                      <Check size={11} /> Finalizada
                                    </span>
                                    {canAdminManageEdition && (
                                      <button
                                        type="button"
                                        className="btn-pp-reopen"
                                        onClick={() => handleReopenClick(mission)}
                                        title="Reabrir missão e deixar em aberto novamente as entregas da pós-produção"
                                        style={{ width: '100%', justifyContent: 'center', fontSize: '0.7rem', padding: '4px 8px' }}
                                      >
                                        <RotateCcw size={11} />
                                        <span>Reabrir Pós-Produção</span>
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </td>

                        {/* 6. VIATURA, MOTORISTA & TANQUE (MODELO E DADOS 100% APARENTES) */}
                        <td className="col-viatura">
                          <div className="viatura-cell-compact">
                            {allocations.length > 0 ? (
                              <div className="veh-mini-cards-stack">
                                {allocations.map((alloc, aIdx) => {
                                  const vObj = alloc.vehicle;
                                  const vTel = vObj
                                    ? computeVehicleFuelTelemetry(vObj, missions, fuelSettings)
                                    : null;
                                  const mTotalKm = getMissionTotalKm(mission);
                                  const mBd = vObj
                                    ? computeMissionVehicleFuelBreakdown({
                                      vehicle: vObj,
                                      totalRoundTripKm: mTotalKm,
                                      currentTelemetry: vTel,
                                      fuelPricePerLiter: fuelSettings,
                                    })
                                    : null;

                                  const litersUsed =
                                    mBd && mBd.litersNeeded > 0
                                      ? mBd.litersNeeded
                                      : Number(mission.estimatedFuelLiters || 0);
                                  const costUsed =
                                    mBd && mBd.totalCost > 0
                                      ? mBd.totalCost
                                      : Number(mission.estimatedFuelCost || 0);

                                  return (
                                    <div key={aIdx} className="veh-mini-card">
                                      {/* Linha 1: Modelo Completo da Viatura + Placa */}
                                      <div className="vmc-top-row">
                                        <div className="vmc-ident">
                                          <Car size={13} className="veh-car-icon" />
                                          <strong className="vmc-name-full">
                                            {vObj ? vObj.name : alloc.vehicleName}
                                          </strong>
                                        </div>
                                        {vObj && <span className="vmc-plate">{vObj.plate}</span>}
                                      </div>

                                      {/* Linha 2: Motorista Completo + Nível do Tanque */}
                                      <div className="vmc-middle-row">
                                        <div
                                          className="vmc-driver-chip"
                                          onClick={canEditMission ? (e) => {
                                            e.stopPropagation();
                                            onEditMission(mission);
                                          } : undefined}
                                          style={!canEditMission ? { cursor: 'default' } : undefined}
                                          title={canEditMission ? "Clique para alterar o motorista da viatura" : undefined}
                                        >
                                          <span className="veh-driver-wheel">🛞</span>
                                          <span className="vmc-driver-label">Motorista:</span>
                                          <strong className="vmc-driver-name-full">
                                            {alloc.driverName || driverInfo.name || 'Definir'}
                                          </strong>
                                        </div>

                                        {/* Nível do Tanque / Bateria: Apenas Gestores e Administradores */}
                                        {canViewFinancials && vTel && (() => {
                                          const isElecV = isElectricVehicle(vObj);
                                          const unitV = isElecV ? 'kWh' : 'L';
                                          const nounV = isElecV ? 'Bateria' : 'Tanque';
                                          const iconV = getFuelTypeIcon(vObj);
                                          return (
                                            <span
                                              className={`veh-tank-mini-pill ${vTel.isReserveAlert ? 'pill-reserve' : 'pill-ok'
                                                }`}
                                              title={`Nível atual da ${nounV.toLowerCase()}: ${vTel.currentLiters}${unitV} / ${vTel.tankCapacity}${unitV} (${vTel.currentPercent}%)`}
                                            >
                                              {iconV} {vTel.currentPercent}% ({vTel.currentLiters}{unitV})
                                            </span>
                                          );
                                        })()}
                                      </div>

                                      {/* Linha 3: Consumo da Missão e Custo em R$: Apenas Gestores e Administradores */}
                                      {canViewFinancials && (() => {
                                        const isElecV = isElectricVehicle(vObj);
                                        const unitV = isElecV ? 'kWh' : 'L';
                                        return (
                                          <div className="vmc-bottom-row">
                                            <div
                                              className="vmc-fuel-deduction"
                                              title="Combustível/Energia deduzido nesta missão (ida e volta)"
                                            >
                                              {isElecV ? <Zap size={11} className="text-green" /> : <Fuel size={11} />}
                                              <span>
                                                Consumo: <strong>-{litersUsed}{unitV}</strong> •{' '}
                                                <strong>R$ {Number(costUsed || 0).toFixed(2)}</strong>
                                              </span>
                                            </div>
                                          </div>
                                        );
                                      })()}

                                      {canViewFinancials && mBd && mBd.exceedsFullTankCapacity && (
                                        <div
                                          className="veh-excess-fuel-pill"
                                          title={`Ultrapassa 1 tanque (${mBd.maxTankRangeKm} km): +${mBd.excessOverFullTankKm} km | +${mBd.excessOverFullTankLiters}L | Excedente: +R$ ${mBd.excessOverFullTankCost.toFixed(2)}`}
                                        >
                                          ⚠️ Excedente &gt; 1 Tanque: +{mBd.excessOverFullTankLiters}L (+R${' '}
                                          {Number(mBd.excessOverFullTankCost || 0).toFixed(2)})
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            ) : mission.transportType === 'client_vehicle' ? (
                              <div className="col-client-vehicle-card">
                                <span className="cvc-title">
                                  🤝 Viatura do Contratante
                                </span>
                                <span className="cvc-sub">
                                  🛞 Motorista: <strong>Equipe do Contratante</strong>
                                </span>
                                <span className="cvc-note">
                                  (Colaborador MF é integrante técnico)
                                </span>
                              </div>
                            ) : (
                              <span className="no-vehicle-pill">Sem viatura</span>
                            )}
                          </div>
                        </td>

                        {/* 7. AÇÕES COMPACTAS */}
                        <td className="col-acoes" onClick={(e) => e.stopPropagation()}>
                          <div className="acoes-cell-compact">
                            <button
                              className="action-btn-icon view-history"
                              title="Ver Histórico Completo da Missão (Pós-Produção, Prazos & Trilha de Auditoria)"
                              onClick={() => setSelectedHistoryMission(mission)}
                            >
                              <History size={14} />
                            </button>
                            <button
                              className="action-btn-icon view-details"
                              title="Abrir Ficha Completa da Missão"
                              onClick={() => setSelectedDetailMissionId(mission.id)}
                            >
                              <Eye size={14} />
                            </button>
                            <button
                              className="action-btn-icon view-route"
                              title="Visualizar Rota no Mapa Interativo"
                              onClick={() => onSelectMissionOnMap(mission.id)}
                            >
                              <Navigation size={14} />
                            </button>
                            <button
                              className="action-btn-icon share-whatsapp"
                              title="Compartilhar informações da missão por WhatsApp (Freelancers, Convidados ou Equipe)"
                              onClick={() => setWhatsappShareMission(mission)}
                            >
                              <MessageCircle size={14} />
                            </button>
                            {(() => {
                              const isFinalizada = mission.missionStatus === 'Finalizada' || mission.missionStatus === 'Finalizado' || mission.missionStatus === 'Concluída';
                              if (canEditMission && (!isFinalizada || isAdmin)) {
                                return (
                                  <button
                                    className={`action-btn-icon edit ${isFinalizada ? 'edit-finalized-admin' : ''}`}
                                    title={isFinalizada ? "Editar Missão Finalizada (Ajuste Administrativo)" : "Editar Missão / Pauta"}
                                    onClick={() => onEditMission(mission)}
                                  >
                                    <Edit2 size={14} />
                                  </button>
                                );
                              }
                              if (canEditMission && isFinalizada) {
                                return (
                                  <span
                                    className="action-btn-icon locked"
                                    title="Missão finalizada e encerrada (edição exclusiva para Administradores)"
                                    style={{ opacity: 0.45, cursor: 'not-allowed', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                                  >
                                    <Lock size={13} />
                                  </span>
                                );
                              }
                              return null;
                            })()}
                            {canDeleteMission && (
                              <button
                                className="action-btn-icon delete"
                                title="Excluir Missão"
                                onClick={() => onDeleteMission(mission.id)}
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          {/* 2. VISÃO CARDS MODERNOS NATIVOS PARA SMARTPHONE / iOS / ANDROID */}
          <div className="mobile-service-board">
            {paginatedMissions.length === 0 ? (
              <div className="empty-state-mobile">
                <Film size={38} className="empty-icon" />
                <p>Nenhuma missão encontrada com os filtros selecionados.</p>
                {canCreateMission && (
                  <button className="btn-primary-sm" onClick={onNewMission}>
                    <Plus size={14} /> Cadastrar Nova Missão
                  </button>
                )}
              </div>
            ) : (
              paginatedMissions.map((mission) => {
                const missionCode = getMissionCode(mission, missions);
                const allocations = getMissionAllocations(mission, vehicles, members);
                const driverInfo = resolveMissionDriver(mission);
                const teamList = resolveMissionTeamMembers(mission);
                const statusSlug = (mission.missionStatus || 'Agendada')
                  .toLowerCase()
                  .normalize('NFD')
                  .replace(/[\u0300-\u036f]/g, '')
                  .replace(/\s+/g, '-');
                const isSelectedRow = selectedDetailMissionId === mission.id;
                const isOverdueMission = checkIsMissionOverdue(mission);
                const isAssignedEditor = checkIsAssignedEditor(mission);
                const deliverySummary = getMissionEditionDeliverySummary(mission, members);

                const myMemIdStr = userMember ? String(userMember.id) : (currentUser ? String(currentUser.id) : '');
                const myMemNameNorm = (userMember?.name || currentUser?.name || '').trim().toLowerCase();

                const matchedEditorObj = deliverySummary.assignedEditors.find((ed) => {
                  const edIdStr = String(ed.id);
                  const edNameNorm = (ed.name || '').trim().toLowerCase();
                  if (myMemIdStr && (edIdStr === myMemIdStr || edIdStr.includes(myMemIdStr))) return true;
                  if (myMemNameNorm && (edNameNorm === myMemNameNorm || edNameNorm.includes(myMemNameNorm) || myMemNameNorm.includes(edNameNorm))) return true;
                  const firstWord = myMemNameNorm.split(' ')[0];
                  if (firstWord && firstWord.length >= 3 && edNameNorm.includes(firstWord)) return true;
                  return false;
                });

                const isUserAssignedToThis = Boolean(matchedEditorObj) || isAssignedEditor;
                const edKey = matchedEditorObj ? String(matchedEditorObj.id) : myMemIdStr;
                const isMyPartDone = Boolean(deliverySummary.deliveryMap[edKey]?.status === 'delivered');
                const canConcludeThis = isAssignedEditor || canAdminManageEdition;
                const mTotalKm = getMissionTotalKm(mission);

                return (
                  <div
                    key={mission.id}
                    className={`mobile-mission-card card-status-${statusSlug} ${isOverdueMission ? 'card-overdue' : ''} ${isSelectedRow ? 'card-selected' : ''}`}
                    onClick={() => setSelectedDetailMissionId(mission.id)}
                  >
                    {/* 1. TOPO DO CARD: CÓDIGO, BADGES E STATUS */}
                    <div className="mmc-header">
                      <div className="mmc-header-left">
                        <span className="mmc-code-badge">#{missionCode}</span>
                        {mission.isRecurring && (
                          <span className="mmc-recurring-badge" title="Missão Recorrente">
                            <Repeat size={10} /> {mission.recurrenceDays || 'Recorrente'}
                          </span>
                        )}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                        <div className={`mmc-status-pill pill-${statusSlug} ${isOverdueMission && mission.missionStatus === 'Pendente' ? 'pill-atrasada' : ''}`}>
                          <span className={`status-dot dot-${statusSlug}`} />
                          <span>{isOverdueMission && mission.missionStatus === 'Pendente' ? 'Atrasado' : (mission.missionStatus || 'Agendada')}</span>
                        </div>
                        {(() => {
                          const mRest = getMultiDayRestStatus(mission);
                          if (!mRest || !mRest.isMultiDay || !mRest.inPeriod) return null;
                          if (mission.missionStatus !== 'Em Execução' && mission.missionStatus !== 'Em Preparo') return null;

                          return (
                            <span
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '3px',
                                padding: '2px 6px',
                                borderRadius: '5px',
                                fontSize: '0.70rem',
                                fontWeight: 800,
                                background: mRest.isResting ? 'rgba(56, 189, 248, 0.16)' : 'rgba(234, 179, 8, 0.16)',
                                border: mRest.isResting ? '1px solid rgba(56, 189, 248, 0.45)' : '1px solid rgba(234, 179, 8, 0.45)',
                                color: mRest.isResting ? '#38bdf8' : '#facc15',
                                whiteSpace: 'nowrap'
                              }}
                              title={mRest.description}
                            >
                              <span>{mRest.icon}</span>
                              <span>{mRest.badgeText}</span>
                            </span>
                          );
                        })()}
                      </div>
                    </div>

                    {/* 2. TÍTULO / PAUTA & OBSERVAÇÕES */}
                    <div className="mmc-title-row">
                      <h4 className="mmc-mission-title">{mission.description}</h4>
                      {mission.notes && (
                        <p className="mmc-notes-snippet">
                          <FileText size={11} /> {mission.notes}
                        </p>
                      )}
                    </div>

                    {/* 3. LOCAL & PERCURSO */}
                    <div className="mmc-location-box">
                      <div className="mmc-loc-main">
                        <MapPin size={14} className="mmc-pin-icon" />
                        <div className="mmc-loc-text">
                          <strong className="mmc-loc-name">{mission.locationName || 'Local não informado'}</strong>
                          {mission.address && <p className="mmc-loc-address">{mission.address}</p>}
                        </div>
                      </div>
                      {mTotalKm > 0 && (
                        <div className="mmc-distance-badge">
                          <Navigation size={11} />
                          <span><strong>{mTotalKm} km</strong> ida e volta</span>
                        </div>
                      )}
                    </div>

                    {/* 4. AGENDA & HORÁRIOS */}
                    <div className="mmc-schedule-strip">
                      <div className="mmc-date-row">
                        <Calendar size={12} />
                        <span>
                          <strong>Data da Missão:</strong>{' '}
                          {Boolean(mission.isMultiDay && mission.endDate && mission.endDate !== mission.date)
                            ? `${formatDateBR(mission.date)} a ${formatDateBR(mission.endDate)}`
                            : formatDateBR(mission.date)}
                        </span>
                      </div>
                      {(() => {
                        const mProg = getMultiDayProgress(mission.date, mission.endDate);
                        if (!mProg || !mProg.isMultiDay) return null;
                        return (
                          <div style={{ marginTop: '4px', marginBottom: '4px' }}>
                            <span style={{
                              background: 'linear-gradient(135deg, #d97706, #b45309)',
                              color: '#ffffff',
                              fontSize: '0.78rem',
                              fontWeight: 800,
                              padding: '3px 8px',
                              borderRadius: '5px',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              letterSpacing: '0.3px',
                              boxShadow: '0 2px 6px rgba(217, 119, 6, 0.4)'
                            }}>
                              📅 {mProg.badgeText.toUpperCase()}
                            </span>
                          </div>
                        );
                      })()}
                      {mission.transportType === 'client_vehicle' && (
                        <div style={{ marginTop: '2px', marginBottom: '4px' }}>
                          <span style={{
                            background: 'rgba(16, 185, 129, 0.15)',
                            border: '1px solid rgba(16, 185, 129, 0.4)',
                            color: '#34d399',
                            fontSize: '0.74rem',
                            fontWeight: 700,
                            padding: '2px 7px',
                            borderRadius: '4px',
                            display: 'inline-block'
                          }}>
                            🤝 Viatura do Contratante
                          </span>
                        </div>
                      )}
                      <div className="mmc-shift-row"><ShiftBadge mission={mission} /></div>
                      <div className="mmc-times-grid">
                        <div className="mmc-time-box saida">
                          <span className="mmc-time-label">Saída Base</span>
                          <strong className="mmc-time-val">{mission.departureTime || '--:--'}</strong>
                        </div>
                        <div className="mmc-time-box chegada">
                          <span className="mmc-time-label">Chegada</span>
                          <strong className="mmc-time-val">{mission.arrivalTimeEstimated || '--:--'}</strong>
                        </div>
                        <div className="mmc-time-box evento">
                          <span className="mmc-time-label">Início Evento</span>
                          <strong className="mmc-time-val">{mission.eventStartTime || '--:--'}</strong>
                        </div>
                        <div className="mmc-time-box retorno">
                          <span className="mmc-time-label">Retorno</span>
                          <strong className="mmc-time-val">{mission.returnTimeEstimated || '--:--'}</strong>
                        </div>
                      </div>
                    </div>

                    {/* 5. EQUIPE ESCALADA */}
                    <div className="mmc-team-section">
                      <div className="mmc-team-label">
                        <Users size={12} />
                        <span>Equipe Escalada em Campo:</span>
                      </div>
                      <div className="mmc-team-chips">
                        {/* Motorista do Contratante SEMPRE no topo */}
                        {mission.transportType === 'client_vehicle' && (
                          <span className="mmc-member-chip is-driver is-client-driver" title="Viatura e condução pertencem à equipe do Contratante">
                            <span className="mmc-driver-wheel">🤝</span>
                            <strong>Motorista do Contratante</strong>
                            <span className="mmc-role-tag">Motorista</span>
                          </span>
                        )}
                        {/* Motorista em destaque da viatura da empresa */}
                        {mission.transportType !== 'client_vehicle' && driverInfo && !driverInfo.isNoVehicle && (
                          <span className="mmc-member-chip is-driver">
                            <span className="mmc-driver-wheel">🛞</span>
                            <strong>{driverInfo.name}</strong>
                            <span className="mmc-role-tag">Motorista</span>
                          </span>
                        )}
                        {/* Membros escalados */}
                        {teamList.filter((tm) => (driverInfo?.isClientDriver || driverInfo?.isNoVehicle) ? true : tm.name !== driverInfo?.name).map((tm, idx) => (
                          <span key={idx} className="mmc-member-chip">
                            <User size={11} />
                            <span>{tm.name}</span>
                            {tm.role && <span className="mmc-role-tag">{tm.role}</span>}
                          </span>
                        ))}
                        {/* Convidados */}
                        {Array.isArray(mission.guests) && mission.guests.map((g, gIdx) => {
                          const gName = typeof g === 'object' ? (g.name || 'Convidado') : g;
                          const gRoles = Array.isArray(g?.roles) ? g.roles : (g?.role ? [g.role] : []);
                          const gRoleLabel = gRoles.length > 0 ? gRoles.join(', ') : 'Convidado';
                          return (
                            <span key={`g-${gIdx}`} className="mmc-member-chip is-guest" title={`${gName} — ${gRoleLabel}`}>
                              <span>👤</span>
                              <span>{gName}</span>
                              <span className="mmc-role-tag">{gRoleLabel}</span>
                            </span>
                          );
                        })}
                      </div>
                    </div>

                    {/* 6. VIATURA, TANQUE & CONSUMO */}
                    {allocations.length > 0 ? (
                      <div className="mmc-vehicle-section">
                        {allocations.map((alloc, aIdx) => {
                          const vObj = alloc.vehicle;
                          const vTel = vObj ? computeVehicleFuelTelemetry(vObj, missions, fuelSettings) : null;
                          const isElecV = vObj && isElectricVehicle(vObj);
                          const unitV = isElecV ? 'kWh' : 'L';
                          const mBd = vObj ? computeMissionVehicleFuelBreakdown({
                            vehicle: vObj,
                            totalRoundTripKm: mTotalKm,
                            currentTelemetry: vTel,
                            fuelPricePerLiter: fuelSettings,
                          }) : null;
                          const litersUsed = mBd && mBd.litersNeeded > 0 ? mBd.litersNeeded : Number(mission.estimatedFuelLiters || 0);
                          const costUsed = mBd && mBd.totalCost > 0 ? mBd.totalCost : Number(mission.estimatedFuelCost || 0);

                          return (
                            <div key={aIdx} className="mmc-veh-card">
                              <div className="mmc-veh-top">
                                <div className="mmc-veh-ident">
                                  <Car size={13} />
                                  <strong>{vObj ? vObj.name : alloc.vehicleName}</strong>
                                </div>
                                {vObj && <span className="mmc-plate">{vObj.plate}</span>}
                                {canViewFinancials && vTel && (
                                  <span className={`mmc-tank-pill ${vTel.isReserveAlert ? 'reserve' : 'ok'}`}>
                                    {getFuelTypeIcon(vObj)} {vTel.currentPercent}% ({vTel.currentLiters}{unitV})
                                  </span>
                                )}
                              </div>
                              {canViewFinancials && (
                                <div className="mmc-veh-fuel-info">
                                  <Fuel size={11} />
                                  <span>Consumo: <strong>-{litersUsed}{unitV}</strong> • <strong>R$ {Number(costUsed || 0).toFixed(2)}</strong></span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ) : mission.transportType === 'client_vehicle' ? (
                      <div className="mmc-vehicle-section" style={{
                        background: 'rgba(16, 185, 129, 0.08)',
                        border: '1px solid rgba(16, 185, 129, 0.3)',
                        padding: '10px 12px',
                        borderRadius: '8px',
                        marginTop: '8px'
                      }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#34d399', fontWeight: 800, fontSize: '0.80rem' }}>
                          <span>🤝</span>
                          <span>Viatura do Contratante</span>
                        </div>
                        <div style={{ color: '#cbd5e1', fontSize: '0.74rem', marginTop: '3px' }}>
                          🛞 Motorista: <strong style={{ color: '#ffffff' }}>Equipe do Contratante</strong>
                        </div>
                        <div style={{ color: '#64748b', fontSize: '0.68rem', fontStyle: 'italic', marginTop: '2px' }}>
                          (Colaborador MF é integrante técnico • Frota MF: R$ 0,00)
                        </div>
                      </div>
                    ) : null}

                    {/* 7. PÓS-PRODUÇÃO / EDIÇÃO */}
                    {hasMissionPostProduction(mission) && (
                      <div className="mmc-postprod-box" onClick={(e) => e.stopPropagation()}>
                        <div className="mmc-pp-header" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                          {deliverySummary.assignedEditors.length > 0 ? (
                            <div className="pp-editors-flow-wrap">
                              <div className="pp-editors-chips-grid">
                                {deliverySummary.assignedEditors.map((ed) => {
                                  const edDeliv = deliverySummary.deliveryMap[String(ed.id)];
                                  const isDelivered = edDeliv && edDeliv.status === 'delivered';
                                  const isMe = matchedEditorObj && String(matchedEditorObj.id) === String(ed.id);

                                  return (
                                    <div
                                      key={ed.id}
                                      className={`pp-editor-status-chip ${isDelivered ? 'is-delivered' : 'is-pending'} ${isMe ? 'is-me' : ''}`}
                                    >
                                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px', overflow: 'hidden' }}>
                                        <Film size={10} style={{ flexShrink: 0 }} />
                                        <span className="pp-chip-name">{ed.name}</span>
                                      </div>
                                      <span className={`pp-chip-tag ${isDelivered ? 'tag-delivered' : 'tag-pending'}`}>
                                        {isDelivered ? '✅ Entregou' : '⏳ Pendente'}
                                      </span>
                                    </div>
                                  );
                                })}
                              </div>
                              {deliverySummary.assignedEditors.length > 1 && (
                                <div className="pp-team-counter-strip">
                                  <span>👥 {deliverySummary.deliveredEditors.length}/{deliverySummary.assignedEditors.length} Concluídos</span>
                                  {deliverySummary.pendingEditors.length > 0 && (
                                    <span className="pp-team-pending-names">
                                      Falta: {deliverySummary.pendingEditors.map((p) => p.name).join(', ')}
                                    </span>
                                  )}
                                </div>
                              )}
                            </div>
                          ) : (
                            <div className="mmc-pp-editor">
                              <Film size={12} />
                              <span>Editor: <strong>{mission.editorNamesDisplay || mission.editorName || 'Sem Editor'}</strong></span>
                            </div>
                          )}

                          {mission.deliveryDeadlineDate && (
                            <div className="mmc-pp-deadline">
                              <Clock size={11} />
                              <span>Prazo: {formatDateBR(mission.deliveryDeadlineDate).slice(0, 5)} {mission.deliveryDeadlineTime || '18:00'}</span>
                            </div>
                          )}
                        </div>

                        <div className="mmc-pp-actions-row">
                          {mission.editionStatus !== 'Edição Concluída' && mission.editionStatus !== 'Entregue' && (
                            <>
                              {isUserAssignedToThis ? (
                                isMyPartDone ? (
                                  <div className="pp-user-delivered-block">
                                    <div className="pp-user-delivered-badge">
                                      <CheckCircle2 size={12} />
                                      <span>Sua Parte Entregue</span>
                                    </div>
                                    {deliverySummary.pendingEditors.length > 0 && (
                                      <div className="pp-waiting-others-hint">
                                        ⏳ Falta: {deliverySummary.pendingEditors.map((p) => p.name).join(', ')}
                                      </div>
                                    )}
                                    <button
                                      type="button"
                                      className="btn-pp-update-mine"
                                      onClick={() => handleConcludeEdition(mission)}
                                    >
                                      <Edit2 size={10} />
                                      <span>Ver / Atualizar</span>
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    className="mmc-btn-conclude"
                                    onClick={() => handleConcludeEdition(mission)}
                                  >
                                    <CheckCircle2 size={13} /> {deliverySummary.hasMultipleEditors ? 'Entregar Minha Parte' : 'Concluir Tarefa'}
                                  </button>
                                )
                              ) : canAdminManageEdition ? (
                                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, width: '100%' }}>
                                  {deliverySummary.pendingEditors.length > 0 && (
                                    <span className="pp-waiting-others-hint" style={{ fontSize: '0.68rem' }}>
                                      ⏳ Falta: {deliverySummary.pendingEditors.map((p) => p.name).join(', ')}
                                    </span>
                                  )}
                                  <button
                                    type="button"
                                    className="mmc-btn-conclude"
                                    onClick={() => handleConcludeEdition(mission)}
                                  >
                                    <CheckCircle2 size={13} /> Concluir Tarefa
                                  </button>
                                </div>
                              ) : (
                                <span className={`mmc-pp-status-tag ${isOverdueMission ? 'atrasado' : 'pendente'}`}>
                                  {isOverdueMission ? '⚠️ Edição Atrasada' : `Edição: ${mission.editionStatus || 'Pendente'}`}
                                </span>
                              )}
                            </>
                          )}

                          {mission.editionStatus === 'Edição Concluída' && mission.missionStatus !== 'Finalizada' && (
                            <>
                              {!canAdminManageEdition ? (
                                <div className="btn-pp-waiting">
                                  <Clock size={12} /> Aguardando Confirmação
                                </div>
                              ) : (
                                <div className="mmc-admin-buttons">
                                  <button
                                    type="button"
                                    className="btn-pp-reopen"
                                    onClick={() => handleReopenClick(mission)}
                                  >
                                    <RotateCcw size={12} /> Rejeitar
                                  </button>
                                  <button
                                    type="button"
                                    className="btn-pp-approve"
                                    onClick={() => handleApproveEdition(mission)}
                                  >
                                    <CheckCheck size={13} /> Confirmar
                                  </button>
                                </div>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    )}

                    {/* 8. BARRA DE AÇÕES DO CARD */}
                    <div className="mmc-footer-actions" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="mmc-action-pill primary"
                        onClick={() => setSelectedDetailMissionId(mission.id)}
                        title="Abrir Ficha Completa"
                      >
                        <Eye size={13} />
                        <span>Ficha</span>
                      </button>
                      <button
                        type="button"
                        className="mmc-action-pill map"
                        onClick={() => onSelectMissionOnMap(mission.id)}
                        title="Ver no Mapa"
                      >
                        <Navigation size={13} />
                        <span>Mapa</span>
                      </button>
                      <button
                        type="button"
                        className="mmc-action-pill history"
                        onClick={() => setSelectedHistoryMission(mission)}
                        title="Histórico Completo"
                      >
                        <History size={13} />
                      </button>
                      <button
                        type="button"
                        className="mmc-action-pill whatsapp"
                        onClick={() => setWhatsappShareMission(mission)}
                        title="Compartilhar via WhatsApp"
                      >
                        <MessageCircle size={13} />
                      </button>
                      {(() => {
                        const isFinalizada = mission.missionStatus === 'Finalizada' || mission.missionStatus === 'Finalizado' || mission.missionStatus === 'Concluída';
                        if (canEditMission && (!isFinalizada || isAdmin)) {
                          return (
                            <button
                              type="button"
                              className="mmc-action-pill edit"
                              onClick={() => onEditMission(mission)}
                              title={isFinalizada ? "Editar Missão Finalizada (Administrador)" : "Editar Missão"}
                            >
                              <Edit2 size={13} />
                            </button>
                          );
                        }
                        return null;
                      })()}
                      {canDeleteMission && (
                        <button
                          type="button"
                          className="mmc-action-pill delete"
                          onClick={() => onDeleteMission(mission.id)}
                          title="Excluir Missão"
                        >
                          <Trash2 size={13} />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Contador de Páginas / Paginador (Exibido quando passar de 10 missões por página) */}
          {filteredMissions.length > ITEMS_PER_PAGE && (
            <div className="board-pagination-bar">
              <div className="pagination-info">
                Exibindo{' '}
                <strong>
                  {startIndex + 1}–{Math.min(startIndex + ITEMS_PER_PAGE, filteredMissions.length)}
                </strong>{' '}
                de <strong>{filteredMissions.length}</strong> missões • Página{' '}
                <strong>{safeCurrentPage}</strong> de <strong>{totalPages}</strong>
              </div>

              <div className="pagination-controls">
                <button
                  type="button"
                  className="pagination-btn"
                  disabled={safeCurrentPage <= 1}
                  onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft size={15} /> Anterior
                </button>

                <div className="pagination-pages">
                  {Array.from({ length: totalPages }, (_, idx) => idx + 1).map((pageNum) => (
                    <button
                      key={pageNum}
                      type="button"
                      className={`pagination-page-num ${safeCurrentPage === pageNum ? 'active' : ''}`}
                      onClick={() => setCurrentPage(pageNum)}
                    >
                      {pageNum}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  className="pagination-btn"
                  disabled={safeCurrentPage >= totalPages}
                  onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                >
                  Próxima <ChevronRight size={15} />
                </button>
              </div>
            </div>
          )}
        </>
      )}

      {/* Visualização 2: Semana (Visão de 7 dias da escala) */}
      {viewMode === 'week' && (
        <ServiceBoardWeekView
          missions={filteredMissions}
          vehicles={vehicles}
          members={members}
          onSelectMission={(id) => setSelectedDetailMissionId(id)}
          onNewMission={onNewMission}
        />
      )}

      {/* Visualização 3: Mês (Calendário Mensal Completo) */}
      {viewMode === 'month' && (
        <ServiceBoardMonthView
          missions={filteredMissions}
          onSelectMission={(id) => setSelectedDetailMissionId(id)}
          onNewMission={onNewMission}
        />
      )}

      {/* =========================================================
          MODAL / CARD INTERATIVO DE DETALHES COMPLETOS DA MISSÃO
         ========================================================= */}
      {detailMission && (() => {
        const detailCode = getMissionCode(detailMission, missions);
        const detailAllocations = getMissionAllocations(detailMission, vehicles, members);
        const drv = resolveMissionDriver(detailMission);
        const teamMembers = resolveMissionTeamMembers(detailMission);
        const assignedEditors = resolveMissionEditors(detailMission, members);
        const deliverySummary = getMissionEditionDeliverySummary(detailMission, members);
        const isDetailOverdue = checkIsMissionOverdue(detailMission);
        const isDetailEditor = checkIsAssignedEditor(detailMission);
        const myMemIdStr = userMember ? String(userMember.id) : (currentUser ? String(currentUser.id) : '');
        const myMemNameNorm = (userMember?.name || currentUser?.name || '').trim().toLowerCase();

        const matchedDetailEditorObj = assignedEditors.find((ed) => {
          const edIdStr = String(ed.id);
          const edNameNorm = (ed.name || '').trim().toLowerCase();
          if (myMemIdStr && (edIdStr === myMemIdStr || edIdStr.includes(myMemIdStr))) return true;
          if (myMemNameNorm && (edNameNorm === myMemNameNorm || edNameNorm.includes(myMemNameNorm) || myMemNameNorm.includes(edNameNorm))) return true;
          const firstWord = myMemNameNorm.split(' ')[0];
          if (firstWord && firstWord.length >= 3 && edNameNorm.includes(firstWord)) return true;
          return false;
        });

        const isUserAssignedToDetail = Boolean(matchedDetailEditorObj) || isDetailEditor;
        const edDetailKey = matchedDetailEditorObj ? String(matchedDetailEditorObj.id) : myMemIdStr;
        const isDetailMyPartDone = Boolean(deliverySummary.deliveryMap[edDetailKey]?.status === 'delivered');
        const canConcludeDetail = isDetailEditor || canAdminManageEdition;
        const totalKm = getMissionTotalKm(detailMission);
        const oneWayKm = detailMission.distanceKm || 0;
        const returnKm = detailMission.returnDistanceKm || oneWayKm;
        const oneWayMin = detailMission.drivingDurationMinutes || 0;
        const totalMin = detailMission.roundTripDurationMinutes || oneWayMin * 2;
        const prepTimeStr = addMinutesToTime(detailMission.departureTime, -60);
        const autoEndStr = detailMission.returnTimeEstimated || detailMission.arrivalTimeEstimated || '--:--';
        const detailEventStartTime = detailMission.eventStartTime || null;
        const detailAntecedenceMin = detailMission.antecedenceMinutes ? Number(detailMission.antecedenceMinutes) : 30;
        const detailSuggestedDep = detailMission.suggestedDepartureTime || (
          detailEventStartTime
            ? calculateSuggestedDepartureTime(detailEventStartTime, oneWayMin, detailAntecedenceMin)
            : null
        );
        const navLinks =
          baseLocation?.lat && detailMission.lat
            ? getNavigationLinks(
              baseLocation.lat,
              baseLocation.lon,
              detailMission.lat,
              detailMission.lon
            )
            : null;
        const statusSlug = (detailMission.missionStatus || 'Agendada')
          .toLowerCase()
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/\s+/g, '-');

        return (
          <div
            className="modal-overlay mission-detail-overlay"
            onClick={() => setSelectedDetailMissionId(null)}
          >
            <div
              className={`mission-detail-modal card-border-${statusSlug}`}
              onClick={(e) => e.stopPropagation()}
            >
              {/* Cabeçalho do Card da Missão */}
              <div className="mdm-header">
                <div className="mdm-header-top">
                  <div className="mdm-badges-row">
                    <span className="mission-code-pill mdm-code-pill" title="Código único da missão">
                      #{detailCode}
                    </span>

                    <span className={`mdm-status-badge ${isDetailOverdue && detailMission.missionStatus === 'Pendente' ? 'pill-atrasada' : `pill-${statusSlug}`}`}>
                      <span
                        className={`status-dot ${isDetailOverdue && detailMission.missionStatus === 'Pendente' ? 'dot-atrasada' : `dot-${(detailMission.missionStatus || 'Agendada')
                          .toLowerCase()
                          .replace(/\s+/g, '-')}`}`}
                      ></span>
                      {isDetailOverdue && detailMission.missionStatus === 'Pendente' ? 'Atrasado' : (detailMission.missionStatus || 'Agendada')}
                    </span>

                    <span className="mdm-edition-badge">
                      Pós-Produção: <strong>{deliverySummary.hasMultipleEditors ? (deliverySummary.isFullyDelivered ? 'Edição Concluída' : deliverySummary.summaryBadgeText) : (detailMission.editionStatus || 'Pendente')}</strong>
                    </span>

                    <ShiftBadge mission={detailMission} />

                    <span className="mdm-roundtrip-badge">
                      🔄 Ida e Volta à Base
                    </span>

                    {detailMission.isRecurring && (
                      <span className="mdm-recurring-badge" title={`Série Recorrente: ${detailMission.recurrenceDays || 'Semanal'}`}>
                        <Repeat size={12} /> Recorrente ({detailMission.recurrenceDays || 'Semanal'})
                      </span>
                    )}
                  </div>

                  <button
                    type="button"
                    className="modal-close"
                    onClick={() => setSelectedDetailMissionId(null)}
                    title="Fechar Card"
                  >
                    ✕
                  </button>
                </div>

                <h2 className="mdm-title">{detailMission.description}</h2>

                <div className="mdm-location-bar">
                  <MapPin size={16} className="icon-accent" />
                  <div>
                    <strong>{detailMission.locationName || 'Local da Missão'}</strong>
                    {detailMission.address && <span> — {detailMission.address}</span>}
                  </div>
                </div>
              </div>

              {/* Corpo Rolável do Card */}
              <div className="mdm-body">
                {/* 1. LINHA DO TEMPO & HORÁRIOS AUTOMÁTICOS */}
                <div className="mdm-section">
                  <div className="mdm-section-title" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '8px' }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                      <Clock size={15} />
                      <span>
                        Cronograma &amp; Automação de Horários ({Boolean(detailMission.isMultiDay && detailMission.endDate && detailMission.endDate !== detailMission.date) ? `${formatDateBR(detailMission.date)} a ${formatDateBR(detailMission.endDate)}` : formatDateBR(detailMission.date)})
                      </span>
                    </div>
                    {(() => {
                      const mProg = getMultiDayProgress(detailMission.date, detailMission.endDate);
                      if (!mProg || !mProg.isMultiDay) return null;
                      return (
                        <span style={{
                          background: 'linear-gradient(135deg, #d97706, #b45309)',
                          color: '#ffffff',
                          fontSize: '0.80rem',
                          fontWeight: 800,
                          padding: '3px 10px',
                          borderRadius: '6px',
                          letterSpacing: '0.3px',
                          boxShadow: '0 2px 6px rgba(217, 119, 6, 0.4)'
                        }}>
                          📅 {mProg.badgeText.toUpperCase()} ({mProg.dateSpan})
                        </span>
                      );
                    })()}
                  </div>

                  <div className={`mdm-timeline-grid ${detailEventStartTime ? 'has-event-slot-5' : ''}`}>
                    <div className="mdm-time-box">
                      <span className="t-label">Início do Preparo (-1h)</span>
                      <strong className="t-val text-amber">{prepTimeStr}</strong>
                      <small>Viatura e equipe ficam ocupadas</small>
                    </div>

                    <div className="mdm-time-box highlight-departure">
                      <span className="t-label">Saída da Base</span>
                      <strong className="t-val">{detailMission.departureTime || '--:--'}</strong>
                      <small>{detailSuggestedDep ? `Máx. Sugerido: ${detailSuggestedDep}` : 'Início da execução da missão'}</small>
                    </div>

                    <div className="mdm-time-box">
                      <span className="t-label">Chegada Estimada</span>
                      <strong className="t-val text-cyan">{detailMission.arrivalTimeEstimated || '--:--'}</strong>
                      <small>~{oneWayMin} min de deslocamento (ida)</small>
                    </div>

                    {detailEventStartTime && (
                      <div className="mdm-time-box highlight-event">
                        <span className="t-label">Início do Evento</span>
                        <strong className="t-val text-amber">{detailEventStartTime}</strong>
                        <small>{detailAntecedenceMin} min de antecedência no local</small>
                      </div>
                    )}

                    <div className="mdm-time-box">
                      <span className="t-label">Retorno &amp; Encerramento</span>
                      <strong className="t-val text-green">{detailMission.returnTimeEstimated || '--:--'}</strong>
                      <small>Finalização automática no horário</small>
                    </div>
                  </div>

                  {/* BANNER / BADGE INFORMATIVO DE HORÁRIO SUGERIDO DE SAÍDA */}
                  {detailEventStartTime ? (
                    <div className="mdm-smart-schedule-badge">
                      <Sparkles size={14} className="text-amber" />
                      <div>
                        <span>
                          Horário Máximo Sugerido de Saída da Base: <strong>{detailSuggestedDep || detailMission.departureTime}</strong>
                        </span>
                        <span className="mdm-smart-schedule-desc">
                          (Início do evento às <strong>{detailEventStartTime}</strong> − <strong>{detailAntecedenceMin} min</strong> de antecedência no local − <strong>~{oneWayMin} min</strong> de trajeto de ida = <strong>{detailSuggestedDep}</strong>)
                        </span>
                      </div>
                    </div>
                  ) : (
                    <div className="mdm-smart-schedule-badge mdm-badge-info">
                      <Sparkles size={14} className="text-cyan" />
                      <div>
                        <span>
                          Deslocamento estimado até o cliente: <strong>~{oneWayMin} min</strong>
                        </span>
                        <span className="mdm-smart-schedule-desc">
                          Para eventos com 30 min de antecedência na montagem, saia da base no máximo <strong>~{oneWayMin + 30} min</strong> antes do horário marcado com o cliente.
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* 2. VIATURAS DESIGNADAS & MOTORISTAS RESPONSÁVEIS */}
                <div className="mdm-section">
                  {detailMission.transportType === 'client_vehicle' ? (
                    <>
                      <div className="mdm-section-title">
                        <Car size={15} />
                        <span>Transporte da Missão</span>
                      </div>
                      <div style={{ padding: '16px 20px', background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.3)', borderRadius: '10px', color: '#e2e8f0' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
                          <span style={{ fontSize: '1.4rem' }}>🤝</span>
                          <strong style={{ fontSize: '0.98rem', color: '#34d399' }}>Viatura do Contratante (Transporte Fornecido pelo Cliente)</strong>
                        </div>
                        <p style={{ margin: 0, fontSize: '0.88rem', color: '#cbd5e1', lineHeight: '1.5' }}>
                          Nesta missão, o colaborador se desloca na viatura do próprio contratante (ele mesmo leva e traz a equipe).
                          <strong> O motorista e a viatura pertencem à empresa contratante</strong>. O colaborador da MegaFilmes atua exclusivamente como integrante da missão técnica (sem atribuição de condução) e não há consumo de combustível ou bateria para a frota da empresa (Custo de Frota: R$ 0,00).
                        </p>
                      </div>
                    </>
                  ) : detailMission.transportType === 'no_vehicle' ? (
                    <>
                      <div className="mdm-section-title">
                        <Car size={15} />
                        <span>Transporte da Missão</span>
                      </div>
                      <div style={{ padding: '16px 20px', background: 'rgba(168, 85, 247, 0.08)', border: '1px solid rgba(168, 85, 247, 0.3)', borderRadius: '10px', color: '#e2e8f0' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
                          <span style={{ fontSize: '1.4rem' }}>🚶</span>
                          <strong style={{ fontSize: '0.98rem', color: '#c084fc' }}>Sem Viatura da Frota (Transporte Próprio / A Pé)</strong>
                        </div>
                        <p style={{ margin: 0, fontSize: '0.88rem', color: '#cbd5e1', lineHeight: '1.5' }}>
                          A equipe se desloca por conta própria até o local da pauta ou o evento ocorre a pé. Nenhuma viatura da frota é utilizada.
                        </p>
                      </div>
                    </>
                  ) : (
                    <>
                      <div className="mdm-section-title">
                        <Car size={15} />
                        <span>
                          Viaturas Alocadas &amp; Motoristas ({detailAllocations.length} viatura
                          {detailAllocations.length !== 1 ? 's' : ''}) — Consumo Total:{' '}
                          {detailMission.estimatedFuelLiters || 0} L (R${' '}
                          {Number(detailMission.estimatedFuelCost || 0).toFixed(2)})
                        </span>
                      </div>

                      {detailAllocations.length > 0 ? (
                        <div className="mdm-allocations-list">
                      {detailAllocations.map((alloc, aIdx) => {
                        const v = alloc.vehicle;
                        const vTel = v
                          ? computeVehicleFuelTelemetry(v, missions, fuelSettings)
                          : null;
                        const vBd = v
                          ? computeMissionVehicleFuelBreakdown({
                            vehicle: v,
                            totalRoundTripKm: totalKm,
                            currentTelemetry: vTel,
                            fuelPricePerLiter: fuelSettings,
                          })
                          : null;

                        return (
                          <div key={aIdx} className="mdm-two-col">
                            {/* Card da Viatura */}
                            <div className="mdm-info-card">
                              <div className="mdm-section-title" style={{ marginBottom: 8 }}>
                                <Car size={14} />
                                <span>Viatura #{aIdx + 1}</span>
                              </div>
                              {v ? (
                                <div className="mdm-vehicle-box">
                                  {(() => {
                                    const isElecDetail = isElectricVehicle(v);
                                    const unitDetail = isElecDetail ? 'kWh' : 'L';
                                    const nounDetail = isElecDetail ? 'Bateria' : 'Tanque';
                                    return (
                                      <>
                                        <div className="mdm-veh-main">
                                          <div>
                                            <h4 className="mdm-veh-name">{v.name}</h4>
                                            <div className="mdm-veh-tags">
                                              <span className="veh-plate-mono">{v.plate}</span>
                                              <span className="mdm-company-pill">{v.company}</span>
                                              {v.type && <span className="mdm-veh-type">{v.type}</span>}
                                              <span className={`veh-fuel-badge ${getFuelTypeBadgeClass(v)}`} style={{ fontSize: '0.72rem', padding: '2px 6px', borderRadius: 4 }}>
                                                {isElecDetail ? '⚡ Elétrico' : (v.fuelType || 'Gasolina').toLowerCase() === 'diesel' ? '🛢️ Diesel' : '⛽ Gasolina'}
                                              </span>
                                            </div>
                                          </div>
                                        </div>
                                        <div className="mdm-veh-metrics">
                                          <div>
                                            <span>Autonomia</span>
                                            <strong>{v.autonomyKmPerLiter} {isElecDetail ? 'km/kWh' : 'km/L'}</strong>
                                          </div>
                                          <div>
                                            <span>Dedução Missão</span>
                                            <strong style={{ color: 'var(--accent-gold)' }}>
                                              -{vBd ? vBd.litersNeeded : 0}{unitDetail} (-{vBd ? vBd.percentOfTankUsed : 0}%)
                                            </strong>
                                          </div>
                                          <div>
                                            <span>{nounDetail} Atual</span>
                                            <strong
                                              className={
                                                vTel?.isReserveAlert
                                                  ? 'text-danger-bright'
                                                  : 'text-green-bright'
                                              }
                                            >
                                              {vTel ? `${vTel.currentLiters}${unitDetail} (${vTel.currentPercent}%)` : `${v.currentFuelPercent || 75}%`}
                                            </strong>
                                          </div>
                                        </div>

                                        {vBd && vBd.exceedsFullTankCapacity && (
                                          <div className="vft-excess-tank-alert" style={{ marginTop: 8 }}>
                                            {isElecDetail ? <Zap size={13} className="text-green" /> : <Fuel size={13} />}
                                            <span>
                                              <strong>Excedente (&gt; 1 {nounDetail} de {vBd.maxTankRangeKm} km):</strong>{' '}
                                              +{vBd.excessOverFullTankKm} km • +{vBd.excessOverFullTankLiters}{unitDetail} •{' '}
                                              <strong>Valor Excedente: +R$ {Number(vBd.excessOverFullTankCost || 0).toFixed(2)}</strong>
                                            </span>
                                          </div>
                                        )}

                                        {vTel?.isReserveAlert && (
                                          <div className="vft-reserve-alert" style={{ marginTop: 8 }}>
                                            {isElecDetail ? <Zap size={13} className="text-green" /> : <AlertCircle size={13} />}
                                            <span>
                                              <strong>{isElecDetail ? '⚡ Bateria Baixa (≤ 10%):' : '🚨 Reserva de Combustível (≤ 10%):'}</strong>{' '}
                                              {isElecDetail ? 'Recarga imediata da bateria necessária!' : 'Abastecimento imediato necessário!'}
                                            </span>
                                          </div>
                                        )}
                                      </>
                                    );
                                  })()}
                                </div>
                              ) : (
                                <div className="mdm-empty-box">{alloc.vehicleName}</div>
                              )}
                            </div>

                            {/* Card do Motorista desta Viatura */}
                            <div className="mdm-info-card mdm-driver-card">
                              <div className="mdm-section-title" style={{ marginBottom: 8 }}>
                                <UserCheck size={14} />
                                <span>Motorista da Viatura #{aIdx + 1}</span>
                              </div>
                              {alloc.driverName ? (
                                <div className="mdm-driver-box">
                                  <div className="mdm-driver-avatar">
                                    {alloc.driverMember?.photoUrl ? (
                                      <img
                                        src={alloc.driverMember.photoUrl}
                                        alt={alloc.driverName}
                                      />
                                    ) : (
                                      <span>{alloc.driverName.slice(0, 2).toUpperCase()}</span>
                                    )}
                                  </div>
                                  <div className="mdm-driver-details">
                                    <div className="mdm-driver-tag">
                                      🛞 Condutor Responsável (Ida e Volta)
                                    </div>
                                    <h4>{alloc.driverName}</h4>
                                    <span>
                                      {alloc.driverMember?.role || 'Integrante Escalado'}
                                    </span>
                                    {alloc.driverMember?.phone && (
                                      <small className="mdm-driver-phone">
                                        <Phone size={11} /> {alloc.driverMember.phone}
                                      </small>
                                    )}
                                  </div>
                                </div>
                              ) : (
                                <div className="mdm-empty-box">
                                  Nenhum motorista definido.{' '}
                                  <button
                                    type="button"
                                    className="btn-link-inline"
                                    onClick={() => {
                                      setSelectedDetailMissionId(null);
                                      onEditMission(detailMission);
                                    }}
                                  >
                                    Definir agora
                                  </button>
                                </div>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="mdm-empty-box">Nenhuma viatura alocada para esta missão.</div>
                  )}
                    </>
                  )}
                </div>

                {/* 3. ROTA E DESLOCAMENTO (IDA E VOLTA) */}
                <div className="mdm-section">
                  <div className="mdm-section-title">
                    <Navigation size={15} />
                    <span>Dados da Rota e Deslocamento (Ida e Volta à Sede)</span>
                  </div>

                  <div className="mdm-route-strip">
                    <div className="mdm-route-stat">
                      <span>Distância Total (Ida e Volta)</span>
                      <strong>{totalKm} km</strong>
                      <small>
                        Ida: {oneWayKm} km • Volta: {returnKm} km
                      </small>
                    </div>

                    <div className="mdm-route-stat">
                      <span>Tempo Total de Direção</span>
                      <strong>~{totalMin} min</strong>
                      <small>~{oneWayMin} min por trecho</small>
                    </div>

                    <div className="mdm-route-stat">
                      <span>Coordenadas GPS do Destino</span>
                      <strong className="mono-sm">
                        {detailMission.lat && detailMission.lon
                          ? `${Number(detailMission.lat).toFixed(5)}, ${Number(detailMission.lon).toFixed(5)}`
                          : 'Não informadas'}
                      </strong>
                      <small>Trajeto viário OSRM calculado</small>
                    </div>

                    {navLinks && (
                      <div className="mdm-route-actions">
                        <a
                          href={navLinks.googleMaps}
                          target="_blank"
                          rel="noreferrer"
                          className="btn-nav-external google-maps"
                        >
                          <ExternalLink size={13} /> Google Maps
                        </a>
                        <a
                          href={navLinks.waze}
                          target="_blank"
                          rel="noreferrer"
                          className="btn-nav-external waze"
                        >
                          <ExternalLink size={13} /> Waze
                        </a>
                      </div>
                    )}
                  </div>
                </div>

                {/* 4. EQUIPE ESCALADA COMPLETA */}
                <div className="mdm-section">
                  <div className="mdm-section-title">
                    <Users size={15} />
                    <span>
                      Equipe Escalada na Missão (
                      {teamMembers.length + (Array.isArray(detailMission.guests) ? detailMission.guests.length : 0)} participante
                      {teamMembers.length + (Array.isArray(detailMission.guests) ? detailMission.guests.length : 0) !== 1 ? 's' : ''}
                      )
                    </span>
                  </div>

                  {(teamMembers.length > 0 || detailMission.transportType === 'client_vehicle') ? (
                    <div className="mdm-team-grid">
                      {/* Motorista do Contratante SEMPRE no topo */}
                      {detailMission.transportType === 'client_vehicle' && (
                        <div className="mdm-team-member-card is-driver is-client-driver">
                          <div className="mdm-tm-avatar" style={{ background: 'rgba(16, 185, 129, 0.2)', color: '#34d399', fontSize: '1.2rem', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            🤝
                          </div>
                          <div className="mdm-tm-info">
                            <div className="mdm-tm-name-row">
                              <strong>Motorista do Contratante</strong>
                              <span className="mdm-tm-driver-pill" style={{ background: 'rgba(16, 185, 129, 0.2)', borderColor: 'rgba(52, 211, 153, 0.5)', color: '#6ee7b7' }}>🤝 Motorista</span>
                            </div>
                            <span className="mdm-tm-role">Equipe do Contratante (Condução da Viatura)</span>
                          </div>
                        </div>
                      )}
                      {teamMembers.map((mem, idx) => {
                        const isDriver =
                          detailMission.transportType !== 'client_vehicle' &&
                          detailMission.transportType !== 'no_vehicle' &&
                          ((detailMission.driverId && mem.id === detailMission.driverId) ||
                           (drv.name && mem.name.toLowerCase() === drv.name.toLowerCase()));
                        return (
                          <div
                            key={mem.id || idx}
                            className={`mdm-team-member-card ${isDriver ? 'is-driver' : ''}`}
                          >
                            <div className="mdm-tm-avatar">
                              {mem.photoUrl ? (
                                <img src={mem.photoUrl} alt={mem.name} />
                              ) : (
                                <span>{mem.name.slice(0, 2).toUpperCase()}</span>
                              )}
                            </div>
                            <div className="mdm-tm-info">
                              <div className="mdm-tm-name-row">
                                <strong>{mem.name}</strong>
                                {isDriver && <span className="mdm-tm-driver-pill">🛞 Motorista</span>}
                              </div>
                              <span className="mdm-tm-role">{mem.role || 'Profissional'}</span>
                              {mem.phone && (
                                <small className="mdm-tm-phone">
                                  <Phone size={10} /> {mem.phone}
                                </small>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (!Array.isArray(detailMission.guests) || detailMission.guests.length === 0) ? (
                    <div className="mdm-empty-box">Nenhum integrante escalado nesta pauta.</div>
                  ) : null}

                  {/* Convidados Externos / Freelancers */}
                  {Array.isArray(detailMission.guests) && detailMission.guests.length > 0 && (
                    <div className="mdm-guests-block">
                      <div className="mdm-guests-subtitle">
                        <UserPlus size={14} className="text-purple" />
                        <span>Convidados Externos &amp; Freelancers ({detailMission.guests.length})</span>
                      </div>
                      <div className="mdm-guests-grid">
                        {detailMission.guests.map((g, gIdx) => {
                          const gName = typeof g === 'string' ? g : g.name;
                          return (
                            <div key={`mdm-guest-${gIdx}`} className="mdm-guest-card">
                              <div className="mgc-avatar-circle">
                                {gName.slice(0, 2).toUpperCase()}
                              </div>
                              <div className="mgc-details">
                                <div className="mgc-name-row">
                                  <strong>{gName}</strong>
                                  <span className="mgc-pill">Freelancer / Externo</span>
                                </div>
                                <small className="mgc-note">Sem acesso ao sistema • Sem rastreamento GPS</small>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* 5. BRIEFING / EQUIPAMENTOS / OBSERVAÇÕES & STATUS DE EDIÇÃO */}
                <div className="mdm-section">
                  <div className="mdm-section-title">
                    <FileText size={15} />
                    <span>Briefing, Equipamentos &amp; Observações da Pauta</span>
                  </div>

                  <div className="mdm-notes-box">
                    {detailMission.notes ? (
                      <p>{detailMission.notes}</p>
                    ) : (
                      <p className="text-muted">Nenhuma observação ou lista de equipamentos registrada para esta missão.</p>
                    )}
                  </div>
                </div>

                {/* EQUIPAMENTOS & KITS DE CAMPO VINCULADOS */}
                {((Array.isArray(detailMission.equipmentAllocations) && detailMission.equipmentAllocations.length > 0) || (detailMission.memberNotes && Object.keys(detailMission.memberNotes).length > 0)) && (
                  <div className="mdm-equip-section" style={{ marginTop: '14px' }}>
                    <div className="mdm-equip-header">
                      <Package size={15} className="text-purple" />
                      <strong>Equipamentos &amp; Kits de Campo Vinculados</strong>
                    </div>

                    <div className="mdm-equip-groups-grid">
                      {(detailMission.equipmentAllocations || []).map((grp, gIdx) => {
                        const items = grp.items || [];
                        const customNotes = grp.customNotes || (detailMission.memberNotes && detailMission.memberNotes[grp.collaboratorId]);
                        if (items.length === 0 && !customNotes) return null;
                        const isGeneral = grp.collaboratorId === 'general';

                        return (
                          <div key={gIdx} className={`mdm-equip-group-card ${isGeneral ? 'card-general' : ''}`}>
                            <div className="megc-top">
                              <strong>{grp.collaboratorName}</strong>
                              <span className="megc-role">{grp.role || (isGeneral ? 'Geral' : 'Equipe')}</span>
                            </div>

                            {items.length > 0 && (
                              <div className="megc-items-list">
                                {items.map((it, iIdx) => (
                                  <div key={iIdx} className="megc-item-row">
                                    <span className="megc-item-name">
                                      {it.quantity > 1 ? `(${it.quantity}x) ` : ''}{it.name}
                                    </span>
                                    {it.notes && <small className="megc-item-notes">{it.notes}</small>}
                                  </div>
                                ))}
                              </div>
                            )}

                            {customNotes && (
                              <div className="megc-custom-notes">
                                <span className="megc-custom-notes-label">
                                  <FileText size={11} /> Itens / Obs. Manuais:
                                </span>
                                <p className="megc-custom-notes-text">{customNotes}</p>
                              </div>
                            )}
                          </div>
                        );
                      })}

                      {/* Exibe notas manuais de colaboradores que não estão na lista de equipmentAllocations */}
                      {Object.entries(detailMission.memberNotes || {}).map(([cId, note]) => {
                        if (!note || !note.trim()) return null;
                        const alreadyShown = (detailMission.equipmentAllocations || []).some((g) => g.collaboratorId === cId);
                        if (alreadyShown) return null;
                        const mem = members.find((m) => String(m.id) === String(cId));
                        const name = mem ? mem.name : (cId === 'general' ? 'Kit Geral & Itens Coletivos' : cId);
                        const role = mem ? mem.role : (cId === 'general' ? 'Uso Compartilhado' : 'Equipe');

                        return (
                          <div key={`extra-note-${cId}`} className={`mdm-equip-group-card ${cId === 'general' ? 'card-general' : ''}`}>
                            <div className="megc-top">
                              <strong>{name}</strong>
                              <span className="megc-role">{role}</span>
                            </div>
                            <div className="megc-custom-notes">
                              <span className="megc-custom-notes-label">
                                <FileText size={11} /> Itens / Obs. Manuais:
                              </span>
                              <p className="megc-custom-notes-text">{note}</p>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 6. PÓS-PRODUÇÃO, EDIÇÃO & PRAZOS DE ENTREGA */}
                <div className="mdm-section mdm-postprod-section">
                  <div className="mdm-section-title">
                    <Film size={15} />
                    <span>🎬 Pós-Produção, Edição &amp; Prazos de Entrega</span>
                  </div>

                  <div className="mdm-postprod-card">
                    {!hasMissionPostProduction(detailMission) ? (
                      <div
                        style={{
                          padding: '16px',
                          background: 'rgba(148, 163, 184, 0.08)',
                          borderRadius: '8px',
                          border: '1px solid rgba(148, 163, 184, 0.2)',
                          color: '#94a3b8',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '12px',
                        }}
                      >
                        <CheckCircle2 size={20} style={{ color: '#10b981', flexShrink: 0 }} />
                        <div>
                          <strong style={{ display: 'block', color: 'var(--text-primary, #f8fafc)', fontSize: '0.92rem', marginBottom: '2px' }}>
                            Pós-Produção Desativada
                          </strong>
                          <span style={{ fontSize: '0.82rem' }}>
                            Esta missão não demanda edição ou pós-produção ({detailMission.editionStatus || 'Não se aplica'}). Prazos e cobrança de entrega não se aplicam.
                          </span>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="mdm-pp-grid">
                          {/* Editores Responsáveis */}
                          <div className="mdm-pp-block">
                            <label className="mdm-pp-label">
                              <Users size={12} /> Editores Responsáveis Designados
                            </label>
                            {assignedEditors.length > 0 ? (
                              <div className="mdm-editor-tags">
                                {assignedEditors.map((ed, idx) => {
                                  const edDeliv = deliverySummary.deliveryMap[String(ed.id)];
                                  const isDone = edDeliv && edDeliv.status === 'delivered';
                                  const deliveredFullStr = isDone && edDeliv?.deliveredAt
                                    ? formatDeliveryDateTimeBR(edDeliv.deliveredAt)
                                    : '';
                                  return (
                                    <div key={ed.id || idx} className="mdm-editor-tag" style={{ display: 'flex', flexDirection: 'column', gap: '6px', width: '100%' }}>
                                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: '8px' }}>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                          <span className="mdm-editor-avatar">
                                            {ed.photoUrl ? (
                                              <img src={ed.photoUrl} alt={ed.name} />
                                            ) : (
                                              <span>{ed.name.slice(0, 2).toUpperCase()}</span>
                                            )}
                                          </span>
                                          <div className="mdm-editor-info">
                                            <strong>{ed.name}</strong>
                                            <small>{ed.role || 'Editor de Vídeo'}</small>
                                          </div>
                                        </div>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                          <span style={{
                                            fontSize: '0.72rem',
                                            padding: '3px 8px',
                                            borderRadius: '4px',
                                            background: isDone ? 'rgba(16, 185, 129, 0.15)' : 'rgba(245, 158, 11, 0.15)',
                                            color: isDone ? '#34d399' : '#fbbf24',
                                            border: `1px solid ${isDone ? 'rgba(16, 185, 129, 0.3)' : 'rgba(245, 158, 11, 0.3)'}`,
                                            fontWeight: 700
                                          }}>
                                            {isDone ? '✅ Concluído' : '⏳ Pendente'}
                                          </span>
                                        </div>
                                      </div>

                                      {isDone && (
                                        <div style={{
                                          display: 'flex',
                                          flexDirection: 'column',
                                          gap: '3px',
                                          padding: '6px 10px',
                                          borderRadius: '6px',
                                          background: 'rgba(16, 185, 129, 0.07)',
                                          border: '1px solid rgba(16, 185, 129, 0.2)',
                                          fontSize: '0.74rem',
                                          color: '#a7f3d0',
                                        }}>
                                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px', fontWeight: 600 }}>
                                            <Clock size={12} style={{ color: '#34d399', flexShrink: 0 }} />
                                            <span>
                                              Entregue em: <strong style={{ color: '#ecfdf5' }}>{deliveredFullStr || 'Data/hora registrada'}</strong>
                                            </span>
                                          </div>
                                          {edDeliv?.serverFilePath && (
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', color: '#7dd3fc', fontSize: '0.71rem' }}>
                                              <Folder size={11} style={{ flexShrink: 0 }} />
                                              <code style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={edDeliv.serverFilePath}>
                                                {edDeliv.serverFilePath}
                                              </code>
                                            </div>
                                          )}
                                          {edDeliv?.notes && (
                                            <div style={{ fontSize: '0.71rem', color: '#cbd5e1', fontStyle: 'italic' }}>
                                              💬 "{edDeliv.notes}"
                                            </div>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>
                            ) : (
                              <div className="mdm-pp-empty">
                                <em>Nenhum editor designado para esta pauta.</em>
                              </div>
                            )}
                          </div>

                          {/* Prazo Limite de Entrega & Pontualidade */}
                          <div className="mdm-pp-block">
                            <label className="mdm-pp-label">
                              <Clock size={12} /> Prazo Limite de Entrega
                            </label>
                            <div className="mdm-pp-deadline-box">
                              {detailMission.deliveryDeadlineDate ? (
                                <div>
                                  <div className="mdm-deadline-time-row">
                                    <Calendar size={13} className="icon-accent" />
                                    <strong className="mdm-deadline-val">
                                      {formatDateBR(detailMission.deliveryDeadlineDate)} às {detailMission.deliveryDeadlineTime || '18:00'}
                                    </strong>
                                    {detailMission.editionDeliveryStatus && (
                                      <span className={`pp-badge pp-badge-delivery ${detailMission.editionDeliveryStatus === 'Dentro do Prazo' ? 'ontime' : 'late'}`}>
                                        {detailMission.editionDeliveryStatus === 'Dentro do Prazo' ? '✅ No Prazo' : '⚠️ Fora do Prazo'}
                                      </span>
                                    )}
                                  </div>
                                  {(detailMission.isOverdue || detailMission.reopenReason) && (
                                    <div className="mdm-overdue-alert">
                                      <AlertTriangle size={14} />
                                      <span>{detailMission.reopenReason ? `Retrabalho Solicitado: "${detailMission.reopenReason}"` : 'Entrega em Atraso'}</span>
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <span className="text-muted">Prazo limite não estipulado para esta missão.</span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Barra de Status e Ações de Pós-Produção */}
                        <div className="mdm-pp-status-bar">
                          <div className="mdm-pp-status-left">
                            <span className="mdm-pp-label-sm">Situação da Pós-Produção:</span>
                            <span className={`status-badge-inline status-${(deliverySummary.hasMultipleEditors ? (deliverySummary.isFullyDelivered ? 'edicao-concluida' : 'em-edicao') : (detailMission.editionStatus || 'Pendente')).toLowerCase().replace(/\s+/g, '-')}`}>
                              {deliverySummary.hasMultipleEditors ? deliverySummary.summaryBadgeText : (detailMission.editionStatus || 'Pendente')}
                            </span>
                            {deliverySummary.isFullyDelivered && detailMission.editionCompletedAt && (
                              <small className="mdm-pp-completed-info">
                                Concluído em {formatDateBR(detailMission.editionCompletedAt.slice(0, 10))} às {detailMission.editionCompletedAt.slice(11, 16)} por {detailMission.editionCompletedBy || 'Editor'}
                              </small>
                            )}
                          </div>

                          {/* Aviso se a missão possui múltiplos editores e nem todos concluíram */}
                          {deliverySummary.hasMultipleEditors && !deliverySummary.isFullyDelivered && (
                            <div style={{
                              margin: '8px 0',
                              padding: '8px 12px',
                              background: 'rgba(245, 158, 11, 0.08)',
                              border: '1px solid rgba(245, 158, 11, 0.25)',
                              borderRadius: '6px',
                              fontSize: '0.8rem',
                              color: '#fbbf24',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '8px',
                              width: '100%'
                            }}>
                              <AlertTriangle size={15} style={{ flexShrink: 0 }} />
                              <span>
                                Edição compartilhada entre <strong>{assignedEditors.length} editores</strong>. A missão só irá para a tela de aprovação da diretoria quando <strong>todos os editores confirmarem individualmente</strong> a conclusão de sua parte.
                              </span>
                            </div>
                          )}

                          <div className="mdm-pp-actions">
                            {/* Concluir Tarefa de Edição (Individual para cada editor) */}
                            {!deliverySummary.isFullyDelivered && detailMission.editionStatus !== 'Não se aplica' && (
                              <>
                                {isUserAssignedToDetail ? (
                                  isDetailMyPartDone ? (
                                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                      <div className="pp-user-delivered-badge" style={{ padding: '6px 12px', fontSize: '0.82rem' }}>
                                        <CheckCircle2 size={15} />
                                        <span>Sua parte foi entregue com sucesso!</span>
                                      </div>
                                      {deliverySummary.pendingEditors.length > 0 && (
                                        <div className="pp-waiting-others-hint" style={{ fontSize: '0.78rem' }}>
                                          ⏳ Aguardando conclusão dos demais editores: <strong>{deliverySummary.pendingEditors.map((p) => p.name).join(', ')}</strong>
                                        </div>
                                      )}
                                      <button
                                        type="button"
                                        className="btn-pp-update-mine"
                                        style={{ padding: '6px 12px', alignSelf: 'flex-start' }}
                                        onClick={() => handleConcludeEdition(detailMission)}
                                        title="Atualizar detalhes ou link da sua entrega"
                                      >
                                        <Edit2 size={13} />
                                        <span>Atualizar Minha Entrega</span>
                                      </button>
                                    </div>
                                  ) : (
                                    <button
                                      type="button"
                                      className="btn-pp-conclude"
                                      onClick={() => handleConcludeEdition(detailMission)}
                                      title={deliverySummary.hasMultipleEditors ? "Entregar minha parte na edição" : "Concluir tarefa de edição e enviar para confirmação da gestão"}
                                    >
                                      <CheckCircle2 size={13} />
                                      <span>{deliverySummary.hasMultipleEditors ? 'Entregar Minha Parte' : 'Concluir Tarefa de Edição'}</span>
                                    </button>
                                  )
                                ) : canAdminManageEdition ? (
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                                    {deliverySummary.pendingEditors.length > 0 && (
                                      <span className="pp-waiting-others-hint" style={{ fontSize: '0.78rem' }}>
                                        ⏳ Aguardando entregas de: <strong>{deliverySummary.pendingEditors.map((p) => p.name).join(', ')}</strong>
                                      </span>
                                    )}
                                    <button
                                      type="button"
                                      className="btn-pp-conclude"
                                      onClick={() => handleConcludeEdition(detailMission)}
                                      title="Concluir tarefa ou registrar entrega pela gestão"
                                    >
                                      <CheckCircle2 size={13} />
                                      <span>Concluir Tarefa de Edição</span>
                                    </button>
                                  </div>
                                ) : (
                                  <span className="status-badge-inline status-pendente">
                                    {isDetailOverdue ? '⚠️ Edição Atrasada' : 'Edição Pendente'}
                                  </span>
                                )}
                              </>
                            )}

                            {/* Ações após conclusão de TODOS os editores: Apenas Administradores podem aceitar ou rejeitar */}
                            {deliverySummary.isFullyDelivered && detailMission.missionStatus !== 'Finalizada' && (
                              <>
                                {!canAdminManageEdition ? (
                                  <div
                                    className="btn-pp-waiting"
                                    title="Material entregue por todos os editores. Aguardando aceitação e confirmação pelo Administrador."
                                  >
                                    <Clock size={13} />
                                    <span>Aguardando Confirmação</span>
                                  </div>
                                ) : (
                                  <>
                                    <button
                                      type="button"
                                      className="btn-pp-reopen"
                                      onClick={() => handleReopenClick(detailMission)}
                                      title="Rejeitar material e solicitar ajustes / novo prazo"
                                    >
                                      <RotateCcw size={12} />
                                      <span>Rejeitar e Reabrir</span>
                                    </button>
                                    <button
                                      type="button"
                                      className="btn-pp-approve"
                                      onClick={() => handleApproveEdition(detailMission)}
                                      title="Confirmar finalização da missão e encerrar serviço"
                                    >
                                      <CheckCheck size={13} />
                                      <span>Confirmar Finalização</span>
                                    </button>
                                  </>
                                )}
                              </>
                            )}

                            {detailMission.missionStatus === 'Finalizada' && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                                <span className="pp-concluded-badge">
                                  <Check size={12} /> Missão Finalizada
                                </span>
                                {canAdminManageEdition && (
                                  <button
                                    type="button"
                                    className="btn-pp-reopen"
                                    onClick={() => handleReopenClick(detailMission)}
                                    title="Reabrir missão e deixar em aberto novamente as entregas da pós-produção"
                                  >
                                    <RotateCcw size={13} />
                                    <span>Reabrir Missão &amp; Pós-Produção</span>
                                  </button>
                                )}
                              </div>
                            )}

                            {/* Exibição Destacada dos Materiais Brutos de Campo */}
                            {detailMission.rawFilesPath && (
                              <div
                                style={{
                                  marginTop: '10px',
                                  padding: '8px 12px',
                                  background: 'rgba(245, 158, 11, 0.08)',
                                  border: '1px solid rgba(245, 158, 11, 0.3)',
                                  borderRadius: '6px',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: '10px'
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', overflow: 'hidden' }}>
                                  <Folder size={16} style={{ color: '#fbbf24', flexShrink: 0 }} />
                                  <div style={{ overflow: 'hidden' }}>
                                    <div style={{ fontSize: '0.68rem', color: '#fcd34d', textTransform: 'uppercase', fontWeight: 700 }}>
                                      Materiais Brutos (Arquivos de Campo)
                                    </div>
                                    <code style={{ fontSize: '0.82rem', color: '#fde68a', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                      {detailMission.rawFilesPath}
                                    </code>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  className="btn-secondary"
                                  style={{ padding: '3px 8px', fontSize: '0.72rem', flexShrink: 0 }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (navigator.clipboard) {
                                      navigator.clipboard.writeText(detailMission.rawFilesPath);
                                      alertDialog({
                                        title: 'Caminho Copiado!',
                                        message: `Caminho dos materiais brutos copiado:\n\n${detailMission.rawFilesPath}`,
                                        variant: 'info'
                                      });
                                    }
                                  }}
                                >
                                  Copiar
                                </button>
                              </div>
                            )}

                            {/* Exibição Destacada do Caminho no Servidor */}
                            {detailMission.serverFilePath && (
                              <div
                                style={{
                                  marginTop: '10px',
                                  padding: '8px 12px',
                                  background: 'rgba(56, 189, 248, 0.08)',
                                  border: '1px solid rgba(56, 189, 248, 0.25)',
                                  borderRadius: '6px',
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'space-between',
                                  gap: '10px'
                                }}
                              >
                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', overflow: 'hidden' }}>
                                  <Folder size={16} style={{ color: '#38bdf8', flexShrink: 0 }} />
                                  <div style={{ overflow: 'hidden' }}>
                                    <div style={{ fontSize: '0.68rem', color: '#94a3b8', textTransform: 'uppercase', fontWeight: 700 }}>
                                      Local do Arquivo no Servidor
                                    </div>
                                    <code style={{ fontSize: '0.82rem', color: '#38bdf8', display: 'block', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                      {detailMission.serverFilePath}
                                    </code>
                                  </div>
                                </div>
                                <button
                                  type="button"
                                  className="btn-secondary"
                                  style={{ padding: '3px 8px', fontSize: '0.72rem', flexShrink: 0 }}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    if (navigator.clipboard) {
                                      navigator.clipboard.writeText(detailMission.serverFilePath);
                                      alertDialog({
                                        title: 'Caminho Copiado!',
                                        message: `Caminho copiado para a área de transferência:\n\n${detailMission.serverFilePath}`,
                                        variant: 'info'
                                      });
                                    }
                                  }}
                                >
                                  Copiar
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>

              {/* Rodapé de Ações do Card */}
              <div className="mdm-footer">
                <div className="mdm-footer-left">
                  <label>Status de Edição:</label>
                  {canEditMission && detailMission.missionStatus !== 'Finalizada' && detailMission.missionStatus !== 'Finalizado' ? (
                    <select
                      className="status-dropdown"
                      value={deliverySummary.hasMultipleEditors && !deliverySummary.isFullyDelivered ? 'Em Edição' : (detailMission.editionStatus || 'Pendente')}
                      onChange={(e) => {
                        const val = e.target.value;
                        if ((val === 'Edição Concluída' || val === 'Entregue') && deliverySummary.hasMultipleEditors && !deliverySummary.isFullyDelivered) {
                          alertDialog({
                            title: 'Edição Coletiva Pendente',
                            message: `Esta missão possui ${deliverySummary.total} editores designados e ainda faltam confirmações individuais de entrega (${deliverySummary.pendingEditors.map((p) => p.name).join(', ')}).\n\nCada editor deve confirmar individualmente a conclusão de sua respectiva parte para que a pauta seja concluída e enviada para aprovação da diretoria.`,
                            variant: 'warning'
                          });
                          return;
                        }
                        onUpdateEditionStatus(detailMission.id, val);
                      }}
                    >
                      <option value="Pendente">Pendente</option>
                      <option value="Em Edição">Em Edição</option>
                      <option value="Edição Concluída">Edição Concluída</option>
                      <option value="Entregue">Entregue</option>
                      <option value="Não se aplica">Não se aplica</option>
                    </select>
                  ) : (
                    <span className="status-static-tag" style={{ marginLeft: 6 }}>
                      {detailMission.editionStatus || 'Não se aplica'}
                    </span>
                  )}
                </div>

                <div className="mdm-footer-actions">
                  <button
                    type="button"
                    className="btn-mdm-action btn-mdm-whatsapp"
                    onClick={() => setWhatsappShareMission(detailMission)}
                    title="Compartilhar informações da missão por WhatsApp"
                  >
                    <MessageCircle size={15} />
                    <span>WhatsApp</span>
                  </button>

                  <button
                    type="button"
                    className="btn-mdm-action btn-mdm-history"
                    onClick={() => {
                      const m = detailMission;
                      setSelectedHistoryMission(m);
                    }}
                    title="Ver Histórico Completo e Auditoria desta Missão"
                  >
                    <History size={15} />
                    <span>Histórico</span>
                  </button>

                  <button
                    type="button"
                    className="btn-mdm-action btn-mdm-map"
                    onClick={() => {
                      const id = detailMission.id;
                      setSelectedDetailMissionId(null);
                      onSelectMissionOnMap(id);
                    }}
                    title="Ver Trajeto e Viatura no Mapa"
                  >
                    <Navigation size={15} />
                    <span>Rota no Mapa</span>
                  </button>

                  {(() => {
                    const isFinalizada = detailMission.missionStatus === 'Finalizada' || detailMission.missionStatus === 'Finalizado' || detailMission.missionStatus === 'Concluída';
                    if (canEditMission && (!isFinalizada || isAdmin)) {
                      return (
                        <button
                          type="button"
                          className="btn-mdm-action btn-mdm-edit"
                          onClick={() => {
                            const m = detailMission;
                            setSelectedDetailMissionId(null);
                            onEditMission(m);
                          }}
                          title={isFinalizada ? "Editar Missão Finalizada (Ajuste Administrativo)" : "Editar Missão"}
                        >
                          <Edit2 size={15} />
                          <span>Editar Missão</span>
                        </button>
                      );
                    }
                    if (canEditMission && isFinalizada) {
                      return (
                        <span
                          className="btn-mdm-action btn-mdm-locked"
                          title="Missão finalizada e encerrada (edição exclusiva para Administradores)"
                        >
                          <Lock size={14} />
                          <span>Missão Encerrada</span>
                        </span>
                      );
                    }
                    return null;
                  })()}

                  {canDeleteMission && (
                    <button
                      type="button"
                      className="btn-mdm-action btn-mdm-delete"
                      onClick={() => {
                        const id = detailMission.id;
                        setSelectedDetailMissionId(null);
                        onDeleteMission(id);
                      }}
                      title="Excluir Missão"
                    >
                      <Trash2 size={15} />
                      <span>Excluir</span>
                    </button>
                  )}

                  <button
                    type="button"
                    className="btn-mdm-action btn-mdm-close"
                    onClick={() => setSelectedDetailMissionId(null)}
                    title="Fechar Ficha da Missão"
                  >
                    <X size={15} />
                    <span>Fechar</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        );
      })()}

      {/* Modal de Histórico Completo e Auditoria da Missão */}
      <MissionHistoryModal
        isOpen={Boolean(selectedHistoryMission)}
        onClose={() => setSelectedHistoryMission(null)}
        mission={selectedHistoryMission}
        missions={missions}
        vehicles={vehicles}
        members={members}
        currentUser={currentUser}
        onSaveMission={onSaveMission}
      />

      {/* Modal de Compartilhamento da Missão via WhatsApp (Freelancers, Convidados ou Equipe) */}
      <MissionWhatsAppShareModal
        isOpen={Boolean(whatsappShareMission)}
        onClose={() => setWhatsappShareMission(null)}
        mission={whatsappShareMission}
        missions={missions}
        vehicles={vehicles}
        members={members}
        currentUser={currentUser}
      />

      {/* Modal Moderno para Informar Motivo de Rejeição / Reabertura de Edição */}
      <RejectPostProductionModal
        isOpen={Boolean(reopenModal.isOpen)}
        onClose={() => setReopenModal({ isOpen: false, mission: null })}
        mission={reopenModal.mission}
        missions={missions}
        members={members}
        currentUser={currentUser}
        onConfirmReopen={handleConfirmReopen}
      />

      {/* Modal Moderno para Conclusão de Tarefa pelo Editor com Múltiplos Editores */}
      <ConcludePostProductionModal
        isOpen={Boolean(concludeModal.isOpen)}
        onClose={() => setConcludeModal({ isOpen: false, mission: null })}
        mission={concludeModal.mission}
        missions={missions}
        members={members}
        currentUser={currentUser}
        onConfirmConclude={handleConfirmConclude}
      />

      {/* Modal Oficial de Impressão / Exportação da Tabela de Serviço (Timbrado, Excel, Assinatura Digital) */}
      <ServiceBoardOfficialPrintModal
        isOpen={isPrintModalOpen}
        onClose={() => setIsPrintModalOpen(false)}
        missions={missions}
        filteredMissions={wallSheetMissions}
        vehicles={vehicles}
        members={members}
        fuelSettings={fuelSettings}
        filterStatusLabel={getFilterStatusLabel()}
        currentUser={currentUser}
        userRole={effectiveRole}
      />
    </div>
  );
}
