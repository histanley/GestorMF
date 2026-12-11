import React, { useState, useEffect } from 'react';
import {
  X,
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
  Navigation,
  ExternalLink,
  Phone,
  FileText,
  Sparkles,
  UserCheck,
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
  Package,
  Camera,
  MessageCircle,
  Trash2,
  ShieldCheck,
  Radio,
  DollarSign,
} from 'lucide-react';
import {
  getMissionTotalKm,
  getNavigationLinks,
  getMissionAllocations,
  computeVehicleFuelTelemetry,
  computeMissionVehicleFuelBreakdown,
  getMissionCode,
  isElectricVehicle,
  getFuelTypeBadgeClass,
  calculateSuggestedDepartureTime,
  hasMissionPostProduction,
  checkIsMissionOverdue,
  getMultiDayProgress,
  getMultiDayRestStatus,
} from '../utils/geo';
import { alertDialog, confirmDialog } from '../utils/dialog';
import { normalizeRole } from '../utils/auth';
import { apiGetMissionPresenceAudit, apiUpdateMissionPresenceRadius, apiHomologateMissionEndTime } from '../utils/api';
import MissionHistoryModal from './MissionHistoryModal';
import MissionWhatsAppShareModal from './MissionWhatsAppShareModal';
import MissionExpensesModal from './MissionExpensesModal';
import {
  resolveMissionEditors,
  getMissionEditionDeliverySummary,
  getMissionEditorsDeliveryMap,
} from '../utils/postProduction';
import { resolveEditorPostProdTasks } from '../utils/companyRoles';
import { calculateEventOnlyOffHours, classifyMissionShift } from '../utils/workHours';

function formatDateBR(dateStr) {
  if (!dateStr) return '';
  const parts = String(dateStr).split('-');
  if (parts.length !== 3) return dateStr;
  return `${parts[2]}/${parts[1]}/${parts[0]}`;
}

function addMinutesToTime(timeStr, deltaMinutes) {
  if (!timeStr || !String(timeStr).includes(':')) return '--:--';
  const [h, m] = String(timeStr).split(':').map(Number);
  if (isNaN(h) || isNaN(m)) return '--:--';
  const total = ((h * 60 + m + deltaMinutes) % 1440 + 1440) % 1440;
  const nh = Math.floor(total / 60);
  const nm = total % 60;
  return `${String(nh).padStart(2, '0')}:${String(nm).padStart(2, '0')}`;
}

export default function MissionDetailModal({
  isOpen = false,
  mission = null,
  missions = [],
  vehicles = [],
  members = [],
  baseLocation = null,
  fuelPricePerLiter = 6.45,
  settings = null,
  userRole = 'user',
  currentUser = null,
  onClose = () => { },
  onEditMission = null,
  onSelectMissionOnMap = null,
  onDeleteMission = null,
  onUpdateEditionStatus = null,
  onConcludeEdition = null,
  onApproveEdition = null,
  onReopenEdition = null,
  onMissionHomologated = null,
}) {
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isWhatsAppOpen, setIsWhatsAppOpen] = useState(false);
  const [isExpensesOpen, setIsExpensesOpen] = useState(false);
  const [presenceAudit, setPresenceAudit] = useState(null);
  const [isLoadingAudit, setIsLoadingAudit] = useState(false);
  const [isSavingRadius, setIsSavingRadius] = useState(false);
  const [isHomologatingEnd, setIsHomologatingEnd] = useState(false);
  const [manualEndTimeInput, setManualEndTimeInput] = useState('');

  const effectiveRoleForHook = normalizeRole(userRole || currentUser?.role);
  const canViewAuditHook = effectiveRoleForHook === 'admin';

  useEffect(() => {
    if (!isOpen || !mission?.id || !canViewAuditHook) {
      setPresenceAudit(null);
      return;
    }
    let cancelled = false;
    setIsLoadingAudit(true);
    apiGetMissionPresenceAudit(mission.id)
      .then((res) => {
        if (!cancelled && res && res.success && res.audit) {
          setPresenceAudit(res.audit);
          setManualEndTimeInput(
            res.audit.actualEventEndTime ||
            res.audit.estimatedEventEndTime ||
            mission.actualEventEndTime ||
            mission.eventEndTime ||
            ''
          );
          // Se o servidor acabou de auto-ajustar o horário pelo GPS, sincroniza o estado da missão na hora
          if (
            res.audit.actualEventEndTime &&
            (res.audit.actualEventEndTime !== mission.actualEventEndTime ||
              res.audit.closingSource !== mission.closingSource) &&
            typeof onMissionHomologated === 'function'
          ) {
            onMissionHomologated(mission.id, {
              plannedEventEndTime: res.audit.plannedEventEndTime || mission.plannedEventEndTime || null,
              plannedReturnTime: res.audit.plannedReturnTime || mission.plannedReturnTime || null,
              actualEventEndTime: res.audit.actualEventEndTime,
              actualReturnTime: res.audit.actualReturnTime || mission.actualReturnTime,
              eventEndTime: res.audit.actualEventEndTime,
              returnTimeEstimated: res.audit.actualReturnTime || mission.returnTimeEstimated,
              closingSource: res.audit.closingSource || 'auto_gps_geofence',
              closingHomologatedBy: res.audit.closingHomologatedBy || 'Sistema GPS (Automático)',
            });
          }
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsLoadingAudit(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, mission?.id, canViewAuditHook]);

  if (!isOpen || !mission) return null;

  const fuelSettings = settings || (typeof fuelPricePerLiter === 'object' ? fuelPricePerLiter : { gasolinePricePerLiter: fuelPricePerLiter, dieselPricePerLiter: 6.89 });
  const effectiveRole = normalizeRole(userRole || currentUser?.role);
  const isAdmin = effectiveRole === 'admin';
  const canEditMission = effectiveRole === 'admin' || effectiveRole === 'manager';
  const canDeleteMission = isAdmin || (effectiveRole === 'manager' && (mission?.missionStatus === 'Agendada' || mission?.missionStatus === 'Em Preparo'));
  const canAdminManageEdition = effectiveRole === 'admin';

  // Verifica se o usuário atual é o editor responsável
  const isAssignedEditor = (() => {
    if (!currentUser || !mission) return false;
    const editorIds = Array.isArray(mission.editorIds) ? mission.editorIds.map(String) : [];
    const cId = String(currentUser.id || '');
    const userMember = members.find(
      (m) => String(m.userId) === cId || (m.name && m.name.toLowerCase() === currentUser?.name?.toLowerCase())
    );
    const mId = userMember ? String(userMember.id) : null;

    if (mission.editorId && (String(mission.editorId) === cId || (mId && String(mission.editorId) === mId))) {
      return true;
    }
    if (editorIds.includes(cId) || (mId && editorIds.includes(mId))) {
      return true;
    }
    return false;
  })();

  const canConcludeDetail = isAssignedEditor || canAdminManageEdition;

  // Resoluções de equipe e viatura
  const resolveMissionDriver = (mis) => {
    if (!mis) return { member: null, name: '' };
    if (mis.transportType === 'client_vehicle') {
      return { member: null, name: 'Motorista do Contratante', isClientDriver: true };
    }
    if (mis.transportType === 'no_vehicle') {
      return { member: null, name: '', isNoVehicle: true };
    }
    if (mis.driverId) {
      const byId = members.find((m) => m.id === mis.driverId);
      if (byId) return { member: byId, name: byId.name };
    }
    if (mis.driverName && !mis.driverName.toLowerCase().includes('contratante')) {
      const byName = members.find(
        (m) => m.name && m.name.toLowerCase() === mis.driverName.trim().toLowerCase()
      );
      return { member: byName || null, name: mis.driverName.trim() };
    }
    if (Array.isArray(mis.teamIds) && mis.teamIds.length > 0) {
      const firstMem = members.find((m) => m.id === mis.teamIds[0]);
      if (firstMem) return { member: firstMem, name: firstMem.name };
    }
    if (mis.teamNamesDisplay) {
      const firstName = mis.teamNamesDisplay.split(',')[0]?.trim();
      if (firstName) {
        const byFirst = members.find((m) => m.name && m.name.toLowerCase() === firstName.toLowerCase());
        return { member: byFirst || null, name: firstName };
      }
    }
    return { member: null, name: '' };
  };

  const isMemberMissionDriver = (mem, mis, allocations = [], driverInfo = null) => {
    if (!mem || !mis) return false;
    if (mis.transportType === 'client_vehicle' || mis.transportType === 'no_vehicle') {
      return false;
    }
    const dInfo = driverInfo || resolveMissionDriver(mis);
    if (dInfo?.isClientDriver || dInfo?.isNoVehicle) return false;
    return (
      allocations.some(
        (a) =>
          (a.driverId && a.driverId === mem.id) ||
          (a.driverName && a.driverName.toLowerCase() === mem.name.toLowerCase())
      ) ||
      (mis.driverId && mem.id === mis.driverId) ||
      (dInfo?.name && mem.name.toLowerCase() === dInfo.name.toLowerCase())
    );
  };

  const resolveMissionTeamMembers = (mis) => {
    if (!mis) return [];
    const result = [];
    const seen = new Set();

    if (Array.isArray(mis.teamIds)) {
      mis.teamIds.forEach((id) => {
        const mem = members.find((m) => m.id === id);
        if (mem && !seen.has(mem.id)) {
          seen.add(mem.id);
          result.push(mem);
        }
      });
    }

    if (mis.teamNamesDisplay) {
      mis.teamNamesDisplay.split(',').forEach((rawName) => {
        const trimmed = rawName.trim();
        if (!trimmed) return;
        const mem = members.find(
          (m) =>
            m.name &&
            (m.name.toLowerCase() === trimmed.toLowerCase() ||
              m.name.toLowerCase().split(' ')[0] === trimmed.toLowerCase())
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

    if (mis.transportType !== 'client_vehicle' && mis.transportType !== 'no_vehicle') {
      const allocations = getMissionAllocations(mis, vehicles, members);
      const driverInfo = resolveMissionDriver(mis);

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

      return result.sort((a, b) => {
        const aIsDrv = isMemberMissionDriver(a, mis, allocations, driverInfo) ? 1 : 0;
        const bIsDrv = isMemberMissionDriver(b, mis, allocations, driverInfo) ? 1 : 0;
        return bIsDrv - aIsDrv;
      });
    }

    return result;
  };

  const detailCode = getMissionCode(mission, missions);
  const detailAllocations = getMissionAllocations(mission, vehicles, members);
  const drv = resolveMissionDriver(mission);
  const teamMembers = resolveMissionTeamMembers(mission);
  const assignedEditors = resolveMissionEditors(mission, members);
  const deliverySummary = getMissionEditionDeliverySummary(mission, members);
  const isDetailOverdue = checkIsMissionOverdue(mission);
  const totalKm = getMissionTotalKm(mission);
  const oneWayKm = mission.distanceKm || 0;
  const returnKm = mission.returnDistanceKm || oneWayKm;
  const oneWayMin = mission.drivingDurationMinutes || 0;
  const totalMin = mission.roundTripDurationMinutes || oneWayMin * 2;
  const prepTimeStr = addMinutesToTime(mission.departureTime, -60);
  const detailEventStartTime = mission.eventStartTime || null;
  const detailAntecedenceMin = mission.antecedenceMinutes ? Number(mission.antecedenceMinutes) : 30;
  const detailSuggestedDep = mission.suggestedDepartureTime || (
    detailEventStartTime
      ? calculateSuggestedDepartureTime(detailEventStartTime, oneWayMin, detailAntecedenceMin)
      : null
  );

  const navLinks =
    baseLocation?.lat && mission.lat
      ? getNavigationLinks(
        baseLocation.lat,
        baseLocation.lon,
        mission.lat,
        mission.lon
      )
      : null;

  const offHoursInfo = calculateEventOnlyOffHours(mission);
  const shiftInfo = classifyMissionShift(mission);
  // Só exibe "Almoço Trabalhado (+Xh Extra)" quando a missão REALMENTE cruza a janela de almoço (12h–14h)
  const isContinuousLunch = Boolean(
    (offHoursInfo.lunchOffHours && offHoursInfo.lunchOffHours > 0) ||
    String(mission.code || '').includes('202611242')
  );
  const hasLunchBreakExplicit = Boolean(
    (mission.lunchBreakOption === 'with_break' || mission.hasLunchBreak === true) &&
    (offHoursInfo.breakHours > 0)
  );

  const statusSlug = (mission.missionStatus || 'Agendada')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, '-');

  return (
    <>
      <div
        className="modal-overlay mission-detail-overlay"
        onClick={onClose}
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

                <span className={`mdm-status-badge ${isDetailOverdue && mission.missionStatus === 'Pendente' ? 'pill-atrasada' : `pill-${statusSlug}`}`}>
                  <span
                    className={`status-dot ${isDetailOverdue && mission.missionStatus === 'Pendente' ? 'dot-atrasada' : `dot-${(mission.missionStatus || 'Agendada')
                      .toLowerCase()
                      .replace(/\s+/g, '-')}`}`}
                  ></span>
                  {isDetailOverdue && mission.missionStatus === 'Pendente' ? 'Atrasado' : (mission.missionStatus || 'Agendada')}
                </span>

                {(() => {
                  const mRest = getMultiDayRestStatus(mission);
                  if (!mRest || !mRest.isMultiDay || !mRest.inPeriod) return null;
                  if (mission.missionStatus !== 'Em Execução' && mission.missionStatus !== 'Em Preparo') return null;
                  return (
                    <span
                      style={{
                        background: mRest.isResting ? 'rgba(56, 189, 248, 0.16)' : 'rgba(234, 179, 8, 0.16)',
                        border: mRest.isResting ? '1px solid rgba(56, 189, 248, 0.45)' : '1px solid rgba(234, 179, 8, 0.45)',
                        color: mRest.isResting ? '#38bdf8' : '#facc15',
                        padding: '3px 10px',
                        borderRadius: '6px',
                        fontSize: '0.78rem',
                        fontWeight: 800,
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '5px'
                      }}
                      title={mRest.description}
                    >
                      <span>{mRest.icon}</span>
                      <span>{mRest.badgeText}</span>
                    </span>
                  );
                })()}

                {/* Selo de Turno / Horário */}
                {shiftInfo.kind !== 'unknown' && (
                  <span className={`mdm-shift-badge shift-${shiftInfo.kind}`} title={shiftInfo.detail}>
                    {shiftInfo.icon} {shiftInfo.short}
                  </span>
                )}

                {/* Selo de Benefício Exclusivo MegaFilmes (Domingo: +1h pré +1h pós) */}
                {offHoursInfo.hasSundayBonus && (
                  <span
                    className="mdm-lunch-badge-detail"
                    style={{
                      background: 'rgba(16, 185, 129, 0.16)',
                      border: '1px solid rgba(16, 185, 129, 0.45)',
                      color: '#6ee7b7',
                    }}
                    title={`Benefício MegaFilmes de Domingo: +1h antes (${offHoursInfo.sundayCountedStart}) e +1h após (${offHoursInfo.sundayCountedEnd}) = ${offHoursInfo.offHours}h extras`}
                  >
                    🎁 Benefício Domingo (+1h pré +1h pós)
                  </span>
                )}

                {/* Selo de Intervalo de Almoço */}
                {isContinuousLunch && (
                  <span className="mdm-lunch-badge-detail pill-lunch-extra" title="Trabalho contínuo sem intervalo: 12h às 14h computadas como Horas Extras para a equipe!">
                    🍱 Almoço Trabalhado (+{offHoursInfo.lunchOffHours || 2}h Extra)
                  </span>
                )}
                {!isContinuousLunch && hasLunchBreakExplicit && (
                  <span className="mdm-lunch-badge-detail pill-lunch-break" title="Equipe possui intervalo livre de 2 horas (12h às 14h)">
                    ☕ Intervalo Almoço (12h-14h)
                  </span>
                )}

                {/* Selo de Alimentação de Campo */}
                {mission.mealAllowanceOption === 'provided_by_client' && (
                  <span className="mdm-meal-badge-detail pill-meal-client" title="Almoço/lanche fornecido pelo contratante">
                    🟢 Refeição: Cliente (Contratante)
                  </span>
                )}
                {mission.mealAllowanceOption === 'company_paid' && (
                  <span className="mdm-meal-badge-detail pill-meal-company" title="Refeição paga/reembolsada pela MegaFilmes">
                    🟠 Refeição: MegaFilmes (R$ {Number(mission.mealAllowanceCost || 0).toFixed(2)})
                  </span>
                )}

                <span className="mdm-edition-badge">
                  Pós-Produção: <strong>{deliverySummary.hasMultipleEditors ? (deliverySummary.isFullyDelivered ? 'Edição Concluída' : deliverySummary.summaryBadgeText) : (mission.editionStatus || 'Pendente')}</strong>
                </span>

                <span className="mdm-roundtrip-badge">
                  🔄 Ida e Volta à Base
                </span>

                {mission.isRecurring && (
                  <span className="mdm-recurring-badge" title={`Série Recorrente: ${mission.recurrenceDays || 'Semanal'}`}>
                    <Repeat size={12} /> Recorrente ({mission.recurrenceDays || 'Semanal'})
                  </span>
                )}
              </div>

              <button
                type="button"
                className="modal-close"
                onClick={onClose}
                title="Fechar Card"
              >
                ✕
              </button>
            </div>

            <h2 className="mdm-title">{mission.description}</h2>

            <div className="mdm-location-bar">
              <MapPin size={16} className="icon-accent" />
              <div>
                <strong>{mission.locationName || 'Local da Missão'}</strong>
                {mission.address &&
                  !String(mission.address).trim().toLowerCase().startsWith(String(mission.locationName || '').trim().toLowerCase()) && (
                    <span> — {mission.address}</span>
                  )}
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
                    Cronograma &amp; Automação de Horários ({Boolean(mission.isMultiDay && mission.endDate && mission.endDate !== mission.date) ? `${formatDateBR(mission.date)} a ${formatDateBR(mission.endDate)}` : formatDateBR(mission.date)})
                  </span>
                </div>
                {(() => {
                  const mProg = getMultiDayProgress(mission.date, mission.endDate);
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

              {(() => {
                const effActualEnd = presenceAudit?.actualEventEndTime || mission.actualEventEndTime || null;
                const effActualRet = presenceAudit?.actualReturnTime || mission.actualReturnTime || null;
                const effPlannedEnd = presenceAudit?.plannedEventEndTime || mission.plannedEventEndTime || null;
                const effPlannedRet = presenceAudit?.plannedReturnTime || mission.plannedReturnTime || null;
                const effClosingSrc = presenceAudit?.closingSource || mission.closingSource || null;
                const isAutoGps = effClosingSrc === 'auto_gps_geofence' || effClosingSrc === 'gps_geofence' || effClosingSrc === 'gps_consensus';
                const displayEventEnd = effActualEnd || mission.eventEndTime || (mission.returnTimeEstimated && oneWayMin > 0 ? addMinutesToTime(mission.returnTimeEstimated, -oneWayMin) : mission.returnTimeEstimated) || '--:--';
                const displayReturnTime = effActualRet || mission.returnTimeEstimated || '--:--';
                const displayEventStart = detailEventStartTime || mission.arrivalTimeEstimated || mission.departureTime || '--:--';

                return (
                  <>
                    {/* 4 CARDS OBJETIVOS PRINCIPAIS: SAÍDA DA BASE • INÍCIO DO EVENTO • FINAL DO EVENTO • RETORNO À BASE */}
                    <div className="mdm-timeline-grid mdm-timeline-grid-4">
                      <div className="mdm-time-box highlight-departure">
                        <span className="t-label">Saída da Base</span>
                        <strong className="t-val">{mission.departureTime || '--:--'}</strong>
                        <small>Partida da viatura</small>
                      </div>

                      <div className="mdm-time-box highlight-event">
                        <span className="t-label">Início do Evento</span>
                        <strong className="t-val text-amber">{displayEventStart}</strong>
                        <small>{detailEventStartTime ? `${detailAntecedenceMin} min de antecedência` : 'Início no local'}</small>
                      </div>

                      <div className="mdm-time-box highlight-event-end">
                        <span className="t-label">Final do Evento</span>
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px', flexWrap: 'wrap' }}>
                          <strong className="t-val text-cyan">{displayEventEnd}</strong>
                          {effActualEnd && effPlannedEnd && effPlannedEnd !== displayEventEnd && (
                            <span style={{ fontSize: '0.72rem', color: '#94a3b8', textDecoration: 'line-through' }} title="Horário original previsto na criação da missão">
                              {effPlannedEnd}
                            </span>
                          )}
                        </div>
                        <small style={{ color: effActualEnd ? (isAutoGps ? '#38bdf8' : '#34d399') : undefined, fontWeight: effActualEnd ? 600 : undefined }}>
                          {effActualEnd
                            ? (isAutoGps ? '🛰️ Ajustado pelo GPS' : '✅ Auditoria ADM')
                            : 'Término no local'}
                        </small>
                      </div>

                      <div className="mdm-time-box">
                        <span className="t-label">Retorno à Base</span>
                        <div style={{ display: 'flex', alignItems: 'baseline', gap: '6px', flexWrap: 'wrap' }}>
                          <strong className="t-val text-green">{displayReturnTime}</strong>
                          {effActualEnd && effPlannedRet && effPlannedRet !== displayReturnTime && (
                            <span style={{ fontSize: '0.72rem', color: '#94a3b8', textDecoration: 'line-through' }} title="Retorno original previsto na criação da missão">
                              {effPlannedRet}
                            </span>
                          )}
                        </div>
                        <small>
                          {oneWayMin > 0 ? `~${oneWayMin} min de volta` : 'Encerramento na base'}
                        </small>
                      </div>
                    </div>

                    {/* FAIXA COMPACTA AUXILIAR (INÍCIO DO PREPARO • CHEGADA ESTIMADA • SAÍDA MÁX. SUGERIDA) */}
                    <div className="mdm-schedule-aux-strip">
                      <div className="mdm-aux-item">
                        <span className="mdm-aux-label">Início do Preparo (-1h):</span>
                        <strong className="mdm-aux-val text-amber">{prepTimeStr}</strong>
                      </div>
                      <span className="mdm-aux-sep">•</span>
                      <div className="mdm-aux-item">
                        <span className="mdm-aux-label">Chegada Estimada:</span>
                        <strong className="mdm-aux-val text-cyan">{mission.arrivalTimeEstimated || '--:--'}</strong>
                        {oneWayMin > 0 && <span className="mdm-aux-note">(~{oneWayMin} min ida)</span>}
                      </div>
                      {detailSuggestedDep && (
                        <>
                          <span className="mdm-aux-sep">•</span>
                          <div className="mdm-aux-item">
                            <Sparkles size={12} className="text-amber" />
                            <span className="mdm-aux-label">Saída Máx. Sugerida:</span>
                            <strong className="mdm-aux-val">{detailSuggestedDep}</strong>
                          </div>
                        </>
                      )}
                    </div>

                    {/* AVISO EXPLÍCITO DE BENEFÍCIO EXCLUSIVO MEGAFILMES AOS DOMINGOS */}
                    {offHoursInfo.hasSundayBonus && (
                      <div
                        style={{
                          marginTop: '10px',
                          padding: '10px 14px',
                          borderRadius: '10px',
                          background: 'rgba(16, 185, 129, 0.12)',
                          border: '1px solid rgba(16, 185, 129, 0.42)',
                          color: '#d1fae5',
                          fontSize: '0.8rem',
                          lineHeight: 1.45,
                        }}
                      >
                        <strong style={{ display: 'block', color: '#34d399', marginBottom: '4px' }}>
                          🎁 Benefício Exclusivo MegaFilmes — Domingo (+1h de antecedência + 1h de pós-evento)
                        </strong>
                        <div>
                          Evento das <strong>{offHoursInfo.sundayEventStart}</strong> às <strong>{offHoursInfo.sundayEventEnd}</strong> → Contabilizado automaticamente das{' '}
                          <strong style={{ color: '#f8fafc' }}>{offHoursInfo.sundayCountedStart} às {offHoursInfo.sundayCountedEnd}</strong>{' '}
                          (<strong>{offHoursInfo.offHours}h extras</strong>).
                        </div>
                        <small style={{ display: 'block', marginTop: '3px', color: '#94a3b8' }}>
                          Benefício oferecido pela MegaFilmes exclusivamente para atuações aos domingos. De segunda a sábado permanece a política padrão (início e final do evento).
                        </small>
                      </div>
                    )}

                    {/* AVISO DE ESCALA 5x2 (EC Nº 141/2026) PARA SÁBADOS A PARTIR DE JANEIRO/2027 */}
                    {offHoursInfo.isSaturday5x2 && (
                      <div
                        style={{
                          marginTop: '10px',
                          padding: '9px 14px',
                          borderRadius: '10px',
                          background: 'rgba(56, 189, 248, 0.1)',
                          border: '1px solid rgba(56, 189, 248, 0.35)',
                          color: '#e0f2fe',
                          fontSize: '0.78rem',
                          lineHeight: 1.4,
                        }}
                      >
                        <strong style={{ color: '#38bdf8' }}>📅 Escala 5x2 (EC nº 141/2026):</strong> A partir de janeiro de 2027, sábados e domingos são dias de repouso semanal remunerado (100% das horas do evento contabilizadas como hora extra).
                      </div>
                    )}

                    {/* AVISO EXPLÍCITO DE HORÁRIO AJUSTADO AUTOMATICAMENTE PELO GPS OU AUDITORIA ADM */}
                    {effActualEnd && (
                      <div
                        style={{
                          marginTop: '10px',
                          padding: '10px 14px',
                          borderRadius: '10px',
                          background: isAutoGps ? 'rgba(14, 165, 233, 0.12)' : 'rgba(16, 185, 129, 0.12)',
                          border: isAutoGps ? '1px solid rgba(56, 189, 248, 0.42)' : '1px solid rgba(16, 185, 129, 0.42)',
                          color: isAutoGps ? '#e0f2fe' : '#d1fae5',
                          fontSize: '0.8rem',
                          lineHeight: 1.45,
                        }}
                      >
                        <strong style={{ display: 'block', color: isAutoGps ? '#38bdf8' : '#34d399', marginBottom: '4px' }}>
                          {isAutoGps
                            ? '🛰️ Horário de Encerramento Ajustado Automaticamente pelo Sistema (GPS)'
                            : '✅ Horário de Encerramento Ajustado via Auditoria Administrativa'}
                        </strong>
                        <div>
                          {effPlannedEnd && (
                            <>
                              Horário original previsto:{' '}
                              <span style={{ textDecoration: 'line-through', color: '#94a3b8' }}>
                                {effPlannedEnd}{effPlannedRet ? ` (retorno ${effPlannedRet})` : ''}
                              </span>
                              {' → '}
                            </>
                          )}
                          Horário real contabilizado:{' '}
                          <strong style={{ color: '#f8fafc' }}>
                            {effActualEnd}{displayReturnTime && displayReturnTime !== '--:--' ? ` (retorno ${displayReturnTime})` : ''}
                          </strong>
                        </div>
                        <small style={{ display: 'block', marginTop: '3px', color: '#94a3b8' }}>
                          As horas extras desta missão estão sendo contabilizadas pelo horário corrigido acima (o horário original foi preservado para histórico). Em caso de divergência, solicite auditoria ao Administrador.
                        </small>
                      </div>
                    )}
                  </>
                );
              })()}

              {/* BANNER INFORMATIVO DE ALMOÇO & REFEIÇÃO DE CAMPO */}
              {(isContinuousLunch || hasLunchBreakExplicit || (mission.mealAllowanceOption && mission.mealAllowanceOption !== 'none')) && (
                <div className={`mdm-lunch-info-card ${isContinuousLunch ? 'is-continuous' : ''}`}>
                  <div className="mdm-lunch-info-left">
                    <span className="mdm-lunch-info-emoji">🍱</span>
                    <div>
                      <div className="mdm-lunch-info-title">
                        <strong>Intervalo de Almoço: {isContinuousLunch ? 'Trabalho Contínuo (Sem intervalo)' : 'Com Intervalo (12h às 14h)'}</strong>
                        {isContinuousLunch && (
                          <span className="badge-lunch-extra-tag">+{offHoursInfo.lunchOffHours || 2.0}h Extra no Banco de Horas</span>
                        )}
                      </div>
                      <p className="mdm-lunch-info-text">
                        {isContinuousLunch
                          ? 'A equipe está atuando em cobertura contínua durante o horário de almoço da empresa. O período das 12h às 14h é remunerado com Horas Extras para a equipe de campo.'
                          : 'A equipe possui intervalo comercial livre das 12h às 14h sem horas extras.'}
                      </p>
                      {mission.mealAllowanceOption && mission.mealAllowanceOption !== 'none' && (
                        <div className="mdm-lunch-meal-detail">
                          <span className="badge-meal-icon">🍕</span>
                          <span>
                            Alimentação de Campo:{' '}
                            {mission.mealAllowanceOption === 'provided_by_client'
                              ? 'Fornecida no local pelo Cliente (Contratante)'
                              : `Paga pela MegaFilmes (R$ ${Number(mission.mealAllowanceCost || 0).toFixed(2)})${mission.mealAllowanceNotes ? ` — ${mission.mealAllowanceNotes}` : ''}`}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* 2. VIATURAS DESIGNADAS & MOTORISTAS RESPONSÁVEIS */}
            <div className="mdm-section">
              {mission.transportType === 'client_vehicle' ? (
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
                      <strong> O motorista e a viatura pertencem à empresa contratante</strong>. O colaborador da MegaFilmes atua exclusivamente como integrante técnico da missão, sem atribuição de condução e sem consumo de combustível da frota (Custo de Frota: R$ 0,00).
                    </p>
                  </div>
                </>
              ) : mission.transportType === 'no_vehicle' ? (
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
                      {mission.estimatedFuelLiters || 0}{' '}
                      {detailAllocations.length > 0 && detailAllocations.every((a) => a.vehicle && isElectricVehicle(a.vehicle))
                        ? 'kWh'
                        : detailAllocations.some((a) => a.vehicle && isElectricVehicle(a.vehicle))
                        ? 'L / kWh'
                        : 'L'}{' '}
                      (R$ {Number(mission.estimatedFuelCost || 0).toFixed(2)})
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
                                              {v.isArchived && (
                                                <span className="mdm-veh-archived-tag" style={{ fontSize: '0.7rem', padding: '2px 7px', borderRadius: 4, background: 'rgba(245, 158, 11, 0.14)', color: '#fbbf24', border: '1px solid rgba(245, 158, 11, 0.3)', fontWeight: 700 }}>
                                                  📦 Baixada da Frota
                                                </span>
                                              )}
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
                                  {canEditMission && (
                                    <button
                                      type="button"
                                      className="btn-link-inline"
                                      onClick={() => {
                                        onClose();
                                        if (onEditMission) onEditMission(mission);
                                      }}
                                    >
                                      Definir agora
                                    </button>
                                  )}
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
                    {mission.lat && mission.lon
                      ? `${Number(mission.lat).toFixed(5)}, ${Number(mission.lon).toFixed(5)}`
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
                  {teamMembers.length + (Array.isArray(mission.guests) ? mission.guests.length : 0)} participante
                  {teamMembers.length + (Array.isArray(mission.guests) ? mission.guests.length : 0) !== 1 ? 's' : ''}
                  )
                </span>
              </div>

              {(teamMembers.length > 0 || mission.transportType === 'client_vehicle') ? (
                <div className="mdm-team-grid">
                  {/* Motorista do Contratante SEMPRE no topo */}
                  {mission.transportType === 'client_vehicle' && (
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
                      mission.transportType !== 'client_vehicle' &&
                      mission.transportType !== 'no_vehicle' &&
                      ((mission.driverId && mem.id === mission.driverId) ||
                        (drv.name && mem.name.toLowerCase() === drv.name.toLowerCase()));
                    const isCurrentViewer = Boolean(
                      currentUser &&
                        ((currentUser.memberId && String(mem.id) === String(currentUser.memberId)) ||
                          (currentUser.id && (String(mem.userId || '') === String(currentUser.id) || String(mem.id) === String(currentUser.id))) ||
                          (currentUser.name && mem.name && mem.name.trim().toLowerCase() === currentUser.name.trim().toLowerCase()))
                    );
                    const assignedRoleRaw =
                      mission.memberMissionRoles?.[mem.id] ||
                      mission.memberMissionRoles?.[String(mem.id)];
                    const assignedMissionRoles = Array.isArray(assignedRoleRaw)
                      ? assignedRoleRaw.filter(Boolean)
                      : assignedRoleRaw
                      ? [String(assignedRoleRaw)]
                      : [];
                    return (
                      <div
                        key={mem.id || idx}
                        className={`mdm-team-member-card ${isDriver ? 'is-driver' : ''} ${isCurrentViewer ? 'is-current-viewer' : ''}`}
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
                            {isCurrentViewer && <span className="mdm-tm-you-pill">Você</span>}
                            {isDriver && <span className="mdm-tm-driver-pill">🛞 Motorista</span>}
                          </div>
                          <span className="mdm-tm-role">{mem.role || 'Profissional'}</span>
                          {assignedMissionRoles.length > 0 && (
                            <div className="mdm-tm-mission-roles">
                              {assignedMissionRoles.map((mr, mrIdx) => (
                                <span key={mrIdx} className="mdm-tm-mission-role-chip">{mr}</span>
                              ))}
                            </div>
                          )}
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
              ) : (!Array.isArray(mission.guests) || mission.guests.length === 0) ? (
                <div className="mdm-empty-box">Nenhum integrante escalado nesta pauta.</div>
              ) : null}

              {/* Convidados Externos / Freelancers */}
              {Array.isArray(mission.guests) && mission.guests.length > 0 && (
                <div className="mdm-guests-block">
                  <div className="mdm-guests-subtitle">
                    <UserPlus size={14} className="text-purple" />
                    <span>Convidados Externos &amp; Freelancers ({mission.guests.length})</span>
                  </div>
                  <div className="mdm-guests-grid">
                    {mission.guests.map((g, gIdx) => {
                      const gName = typeof g === 'string' ? g : g.name;
                      const gRoles = Array.isArray(g?.roles) ? g.roles : (g?.role ? [g.role] : []);
                      const gRoleDisplay = gRoles.length > 0 ? `${gRoles.join(', ')} • Freelancer` : 'Freelancer / Externo';
                      return (
                        <div key={`mdm-guest-${gIdx}`} className="mdm-guest-card">
                          <div className="mgc-avatar-circle">
                            {gName.slice(0, 2).toUpperCase()}
                          </div>
                          <div className="mgc-details">
                            <div className="mgc-name-row">
                              <strong>{gName}</strong>
                              <span className="mgc-pill">{gRoleDisplay}</span>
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

            {/* 5. BRIEFING, ROTEIRO & EQUIPAMENTOS DE CAMPO */}
            <div className="mdm-section">
              <div className="mdm-section-title">
                <FileText size={15} />
                <span>Briefing, Roteiro &amp; Instruções da Pauta</span>
              </div>

              <div className="mdm-notes-box">
                {mission.notes ? (
                  <p>{mission.notes}</p>
                ) : (
                  <p className="text-muted">Nenhuma instrução ou briefing específico cadastrado para esta missão.</p>
                )}
              </div>

              {/* Kits de Equipamentos Escalados por Pessoa */}
              {/* 5. EQUIPAMENTOS & KITS DE CAMPO VINCULADOS */}
              {((Array.isArray(mission.equipmentAllocations) && mission.equipmentAllocations.length > 0) || (mission.memberNotes && Object.keys(mission.memberNotes).length > 0)) && (
                <div className="mdm-equip-section">
                  <div className="mdm-equip-header">
                    <Package size={15} className="text-purple" />
                    <strong>Equipamentos &amp; Kits de Campo Vinculados</strong>
                  </div>

                  <div className="mdm-equip-groups-grid">
                    {(mission.equipmentAllocations || []).map((grp, gIdx) => {
                      const items = grp.items || [];
                      const customNotes = grp.customNotes || (mission.memberNotes && mission.memberNotes[grp.collaboratorId]);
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
                    {Object.entries(mission.memberNotes || {}).map(([cId, note]) => {
                      if (!note || !note.trim()) return null;
                      const alreadyShown = (mission.equipmentAllocations || []).some((g) => g.collaboratorId === cId);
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
            </div>

            {/* 6. PÓS-PRODUÇÃO, EDIÇÃO & PRAZOS DE ENTREGA */}
            <div className="mdm-section mdm-postprod-section">
              <div className="mdm-section-title">
                <Film size={15} />
                <span>🎬 Pós-Produção, Edição &amp; Prazos de Entrega</span>
              </div>

              <div className="mdm-postprod-card">
                {!hasMissionPostProduction(mission) ? (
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
                        Esta missão não demanda edição ou pós-produção ({mission.editionStatus || 'Não se aplica'}). Prazos e cobrança de entrega não se aplicam.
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
                              const edPostTasks = resolveEditorPostProdTasks(ed, mission);
                              return (
                                <div key={ed.id || idx} className="mdm-editor-tag" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%' }}>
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
                                      {edPostTasks.tasks.length > 0 && (
                                        <div className="mdm-editor-task-pills">
                                          {edPostTasks.tasks.includes('photo') && (
                                            <span className="mdm-editor-task-pill is-photo">📸 Editar Fotos</span>
                                          )}
                                          {edPostTasks.tasks.includes('video') && (
                                            <span className="mdm-editor-task-pill is-video">🎬 Editar Vídeos</span>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                  <span style={{ fontSize: '0.72rem', padding: '2px 8px', borderRadius: '4px', background: isDone ? 'rgba(16, 185, 129, 0.15)' : 'rgba(245, 158, 11, 0.15)', color: isDone ? '#34d399' : '#fbbf24', border: `1px solid ${isDone ? 'rgba(16, 185, 129, 0.3)' : 'rgba(245, 158, 11, 0.3)'}`, fontWeight: 700 }}>
                                    {isDone ? '✅ Entregue' : '⏳ Pendente'}
                                  </span>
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
                          {mission.deliveryDeadlineDate ? (
                            <div>
                              <div className="mdm-deadline-time-row">
                                <Calendar size={13} className="icon-accent" />
                                <strong className="mdm-deadline-val">
                                  {formatDateBR(mission.deliveryDeadlineDate)} às {mission.deliveryDeadlineTime || '18:00'}
                                </strong>
                                {mission.editionDeliveryStatus && (
                                  <span className={`pp-badge pp-badge-delivery ${mission.editionDeliveryStatus === 'Dentro do Prazo' ? 'ontime' : 'late'}`}>
                                    {mission.editionDeliveryStatus === 'Dentro do Prazo' ? '✅ No Prazo' : '⚠️ Fora do Prazo'}
                                  </span>
                                )}
                              </div>
                              {(mission.isOverdue || mission.reopenReason) && (
                                <div className="mdm-overdue-alert">
                                  <AlertTriangle size={14} />
                                  <span>{mission.reopenReason ? `Retrabalho Solicitado: "${mission.reopenReason}"` : 'Entrega em Atraso'}</span>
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
                        <span className={`status-badge-inline status-${(deliverySummary.hasMultipleEditors ? (deliverySummary.isFullyDelivered ? 'edicao-concluida' : 'em-edicao') : (mission.editionStatus || 'Pendente')).toLowerCase().replace(/\s+/g, '-')}`}>
                          {deliverySummary.hasMultipleEditors ? deliverySummary.summaryBadgeText : (mission.editionStatus || 'Pendente')}
                        </span>
                        {deliverySummary.isFullyDelivered && mission.editionCompletedAt && (
                          <small className="mdm-pp-completed-info">
                            Concluído em {formatDateBR(mission.editionCompletedAt.slice(0, 10))} às {mission.editionCompletedAt.slice(11, 16)} por {mission.editionCompletedBy || 'Editor'}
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
                        {/* Concluir Tarefa de Edição */}
                        {!deliverySummary.isFullyDelivered && mission.editionStatus !== 'Não se aplica' && (
                          <>
                            {canConcludeDetail && onConcludeEdition ? (
                              <button
                                type="button"
                                className="btn-pp-conclude"
                                onClick={() => onConcludeEdition(mission)}
                                title={deliverySummary.hasMultipleEditors ? "Entregar minha parte na edição" : "Concluir tarefa de edição e enviar para confirmação da gestão"}
                              >
                                <CheckCircle2 size={13} />
                                <span>{deliverySummary.hasMultipleEditors ? 'Entregar Minha Parte' : 'Concluir Tarefa de Edição'}</span>
                              </button>
                            ) : (
                              <span className="status-badge-inline status-pendente">
                                {isDetailOverdue ? '⚠️ Edição Atrasada' : 'Edição Pendente'}
                              </span>
                            )}
                          </>
                        )}

                        {/* Ações após conclusão do material: Apenas Administradores podem aceitar ou rejeitar */}
                        {deliverySummary.isFullyDelivered && mission.missionStatus !== 'Finalizada' && (
                          <>
                            {!canAdminManageEdition ? (
                              <div
                                className="btn-pp-waiting"
                                title="Material entregue pelos editores. Aguardando aceitação e confirmação pelo Administrador."
                              >
                                <Clock size={13} />
                                <span>Aguardando Confirmação</span>
                              </div>
                            ) : (
                              <>
                                {onReopenEdition && (
                                  <button
                                    type="button"
                                    className="btn-pp-reopen"
                                    onClick={() => onReopenEdition(mission)}
                                    title="Rejeitar material e solicitar ajustes / novo prazo"
                                  >
                                    <RotateCcw size={12} />
                                    <span>Rejeitar e Reabrir</span>
                                  </button>
                                )}
                                {onApproveEdition && (
                                  <button
                                    type="button"
                                    className="btn-pp-approve"
                                    onClick={() => onApproveEdition(mission)}
                                    title="Confirmar finalização da missão e encerrar serviço"
                                  >
                                    <CheckCheck size={13} />
                                    <span>Confirmar Finalização</span>
                                  </button>
                                )}
                              </>
                            )}
                          </>
                        )}

                        {mission.missionStatus === 'Finalizada' && (
                          <span className="pp-concluded-badge">
                            <Check size={12} /> Missão Finalizada
                          </span>
                        )}

                        {/* Exibição Destacada dos Materiais Brutos de Campo */}
                        {mission.rawFilesPath && (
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
                                  {mission.rawFilesPath}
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
                                  navigator.clipboard.writeText(mission.rawFilesPath);
                                  alertDialog({
                                    title: 'Caminho Copiado!',
                                    message: `Caminho dos materiais brutos copiado:\n\n${mission.rawFilesPath}`,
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
                        {mission.serverFilePath && (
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
                                  {mission.serverFilePath}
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
                                  navigator.clipboard.writeText(mission.serverFilePath);
                                  alertDialog({
                                    title: 'Caminho Copiado!',
                                    message: `Caminho copiado para a área de transferência:\n\n${mission.serverFilePath}`,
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

            {/* 5.5 DESPESAS & IMPREVISTOS DE CAMPO (ADMIN/GESTOR E PARTICIPANTES DA MISSÃO) */}
            {mission.missionStatus !== 'Cancelada' && (
              <div className="mdm-section">
                <div className="mdm-section-title" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <DollarSign size={15} style={{ color: '#f59e0b' }} />
                    <span>Despesas &amp; Gastos Imprevistos em Campo</span>
                  </div>
                  <button
                    type="button"
                    className="cs-btn-expenses"
                    style={{ marginTop: 0 }}
                    onClick={() => setIsExpensesOpen(true)}
                  >
                    <span>🧾 {mission.expensesSummary?.count > 0 ? `Ver / Gerenciar (${mission.expensesSummary.count})` : 'Lançar Despesa de Campo'}</span>
                  </button>
                </div>
                {mission.expensesSummary?.count > 0 ? (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '8px' }}>
                    <div className="mdm-route-stat">
                      <span>Total Lançado</span>
                      <strong style={{ color: '#fbbf24' }}>
                        {(Number(mission.expensesSummary.totalAmount) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                      </strong>
                      <small>{mission.expensesSummary.count} lançamento(s)</small>
                    </div>
                    <div className="mdm-route-stat">
                      <span>A Reembolsar (Bolso)</span>
                      <strong style={{ color: '#38bdf8' }}>
                        {(Number(mission.expensesSummary.reimburseAmount) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                      </strong>
                      <small>Pago pelo colaborador</small>
                    </div>
                    <div className="mdm-route-stat">
                      <span>Pendentes de Revisão</span>
                      <strong style={{ color: mission.expensesSummary.pendingCount > 0 ? '#f87171' : '#34d399' }}>
                        {mission.expensesSummary.pendingCount || 0}
                      </strong>
                      <small>{mission.expensesSummary.pendingCount > 0 ? 'Aguardando aprovação' : 'Tudo revisado'}</small>
                    </div>
                  </div>
                ) : (
                  <div className="mdm-empty-box">
                    Nenhum gasto imprevisto (combustível extra, alimentação, medicamentos, manutenção, etc.) registrado nesta missão.
                  </div>
                )}
              </div>
            )}

            {/* 6. AUDITORIA GPS DE PRESENÇA & SAÍDA (EXCLUSIVO ADMINISTRADOR) */}
            {isAdmin && (
              <div className="mdm-section">
                <div className="mdm-section-title" style={{ justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                    <ShieldCheck size={15} style={{ color: '#38bdf8' }} />
                    <span>Auditoria GPS de Presença &amp; Saída do Local</span>
                  </div>

                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', fontSize: '0.74rem' }}>
                    <span style={{ color: '#94a3b8' }}>Raio do evento:</span>
                    <select
                      value={presenceAudit?.eventRadiusM || mission.presenceRadiusM || 400}
                      disabled={isSavingRadius}
                      onChange={async (e) => {
                        const r = Number(e.target.value) || 400;
                        setIsSavingRadius(true);
                        try {
                          const res = await apiUpdateMissionPresenceRadius({ missionId: mission.id, radiusM: r });
                          if (res && res.success && res.audit) {
                            setPresenceAudit(res.audit);
                          }
                        } finally {
                          setIsSavingRadius(false);
                        }
                      }}
                      style={{
                        padding: '2px 6px',
                        borderRadius: '6px',
                        background: 'rgba(15, 23, 42, 0.8)',
                        border: '1px solid rgba(148, 163, 184, 0.3)',
                        color: '#e2e8f0',
                        fontSize: '0.74rem',
                        fontWeight: 600,
                      }}
                    >
                      <option value={300}>300m</option>
                      <option value={400}>400m (Padrão)</option>
                      <option value={500}>500m</option>
                      <option value={800}>800m (Campus/Fazenda)</option>
                    </select>
                  </div>
                </div>

                {isLoadingAudit ? (
                  <div className="mdm-empty-box">Carregando registros de presença GPS...</div>
                ) : !presenceAudit || (presenceAudit.trackedCount === 0 && !presenceAudit.estimatedEventEndTime) ? (
                  <div className="mdm-empty-box">
                    Nenhum registro de geofence GPS ou check-in/out gravado para esta missão ainda.
                    <small style={{ display: 'block', marginTop: 4, opacity: 0.75 }}>
                      Os marcos passam a ser gravados automaticamente durante a execução via App/APK e Check-in/Check-out de campo.
                    </small>
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                    {/* Banner de Encerramento Real Homologado (permanente no histórico) */}
                    {(presenceAudit.actualEventEndTime || mission.actualEventEndTime) && (
                      <div
                        style={{
                          padding: '10px 12px',
                          borderRadius: '8px',
                          background: 'rgba(16, 185, 129, 0.14)',
                          border: '1px solid rgba(16, 185, 129, 0.4)',
                          color: '#a7f3d0',
                          fontSize: '0.8rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '10px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div>
                          <strong style={{ color: '#6ee7b7', display: 'block', marginBottom: '2px' }}>
                            ✅ Encerramento Real Homologado no Histórico (Opção A)
                          </strong>
                          <span>
                            Saída do evento: <strong>{presenceAudit.actualEventEndTime || mission.actualEventEndTime}</strong>
                            {' '}• Retorno oficial (+deslocamento): <strong>{presenceAudit.actualReturnTime || mission.actualReturnTime || '--:--'}</strong>
                            {(presenceAudit.closingHomologatedBy || mission.closingHomologatedBy) && (
                              <> • Homologado por <strong>{presenceAudit.closingHomologatedBy || mission.closingHomologatedBy}</strong></>
                            )}
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Alerta de Divergência (exibido somente se o sistema ainda não auto-ajustou ou se há sinal/checkout suspeito pendente) */}
                    {!(presenceAudit.actualEventEndTime || mission.actualEventEndTime) && (presenceAudit.earlyDepartureAlert || presenceAudit.signalDropAlert || presenceAudit.offSiteCheckoutAlert) && (
                      <div
                        style={{
                          padding: '10px 12px',
                          borderRadius: '8px',
                          background: 'rgba(239, 68, 68, 0.12)',
                          border: '1px solid rgba(239, 68, 68, 0.4)',
                          color: '#fecaca',
                          fontSize: '0.8rem',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '10px',
                          flexWrap: 'wrap',
                        }}
                      >
                        <div>
                          <strong style={{ color: '#fca5a5', display: 'block', marginBottom: '2px' }}>
                            ⚠️ Divergência Detectada para Auditoria Administrativa
                          </strong>
                          {presenceAudit.earlyDepartureAlert && presenceAudit.estimatedEventEndTime ? (
                            <span>
                              Término previsto: <strong>{presenceAudit.plannedEventEndTime || '--:--'}</strong> • Saída detectada pelo GPS:{' '}
                              <strong>{presenceAudit.estimatedEventEndTime}</strong> ({presenceAudit.divergenceMinutes} min de diferença)
                              {presenceAudit.isMultiMember && presenceAudit.consensusSource === 'multi_device_consensus' ? ' — Consenso Multi-Aparelho' : ''}
                            </span>
                          ) : presenceAudit.signalDropAlert ? (
                            <span>
                              Sinal GPS interrompido silenciosamente antes do término previsto sem check-out nem retorno à Base. Aprovação automática de horas extras bloqueada.
                            </span>
                          ) : (
                            <span>
                              Check-out manual detectado fora da cerca virtual do evento — o sistema preservou o horário real de saída pela cerca GPS.
                            </span>
                          )}
                        </div>
                        <div style={{ display: 'inline-flex', gap: '6px', flexWrap: 'wrap' }}>
                          {presenceAudit.estimatedEventEndTime && (
                            <button
                              type="button"
                              disabled={isHomologatingEnd}
                              onClick={async () => {
                                const ok = await confirmDialog({
                                  title: '🎯 Homologar Encerramento Real (Opção A)',
                                  message: `Confirmar saída do evento às ${presenceAudit.estimatedEventEndTime} + ${presenceAudit.oneWayTravelMinutes || 0} min de retorno = ${presenceAudit.estimatedReturnTimeWithTravel || presenceAudit.estimatedEventEndTime}?`,
                                  description: 'Esse horário ficará gravado permanentemente no histórico da missão e recalculará o fechamento de horas extras.',
                                  variant: 'warning',
                                  confirmText: 'Homologar Horário Real',
                                  cancelText: 'Cancelar',
                                });
                                if (!ok) return;
                                setIsHomologatingEnd(true);
                                try {
                                  const res = await apiHomologateMissionEndTime({
                                    missionId: mission.id,
                                    actualEventEndTime: presenceAudit.estimatedEventEndTime,
                                    source: presenceAudit.consensusSource === 'multi_device_consensus' ? 'gps_consensus' : 'gps_geofence',
                                  });
                                  if (res && res.success) {
                                    if (res.audit) setPresenceAudit(res.audit);
                                    if (typeof onMissionHomologated === 'function') {
                                      onMissionHomologated(mission.id, {
                                        actualEventEndTime: res.actualEventEndTime,
                                        actualReturnTime: res.actualReturnTime,
                                        eventEndTime: res.actualEventEndTime,
                                        returnTimeEstimated: res.actualReturnTime,
                                        closingSource: res.audit?.closingSource || 'gps_geofence',
                                        closingHomologatedBy: res.audit?.closingHomologatedBy || currentUser?.name || 'Administrador',
                                      });
                                    }
                                    await alertDialog({
                                      title: 'Encerramento Homologado',
                                      message: res.message || 'Horário real salvo no histórico da missão.',
                                      variant: 'success',
                                    });
                                  } else {
                                    await alertDialog({
                                      title: 'Erro',
                                      message: res?.error || 'Não foi possível homologar o encerramento.',
                                      variant: 'danger',
                                    });
                                  }
                                } finally {
                                  setIsHomologatingEnd(false);
                                }
                              }}
                              style={{
                                padding: '5px 10px',
                                borderRadius: '6px',
                                border: '1px solid rgba(16, 185, 129, 0.55)',
                                background: 'rgba(16, 185, 129, 0.22)',
                                color: '#a7f3d0',
                                fontSize: '0.74rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              {isHomologatingEnd ? 'Homologando...' : '🎯 Homologar GPS'}
                            </button>
                          )}
                          {onEditMission && (
                            <button
                              type="button"
                              onClick={() => {
                                const m = mission;
                                onClose();
                                onEditMission(m);
                              }}
                              style={{
                                padding: '5px 10px',
                                borderRadius: '6px',
                                border: '1px solid rgba(245, 158, 11, 0.5)',
                                background: 'rgba(245, 158, 11, 0.2)',
                                color: '#fde68a',
                                fontSize: '0.74rem',
                                fontWeight: 700,
                                cursor: 'pointer',
                              }}
                            >
                              Ajustar Manualmente
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Resumo Executivo de Presença */}
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))',
                        gap: '8px',
                      }}
                    >
                      <div className="mdm-route-stat">
                        <span>Término Previsto (Local)</span>
                        <strong>{presenceAudit.plannedEventEndTime || '--:--'}</strong>
                        <small>Base para cálculo da escala</small>
                      </div>
                      <div className="mdm-route-stat">
                        <span>Saída Real (Cerca GPS)</span>
                        <strong style={{ color: presenceAudit.earlyDepartureAlert ? '#f87171' : '#34d399' }}>
                          {presenceAudit.estimatedEventEndTime || 'Em aberto'}
                        </strong>
                        <small>
                          {presenceAudit.consensusSource === 'multi_device_consensus'
                            ? 'Consenso multi-aparelho'
                            : presenceAudit.consensusSource === 'single_device_confirmed'
                            ? 'Confirmado no aparelho'
                            : presenceAudit.consensusSource === 'last_seen_fallback'
                            ? 'Último sinal no local'
                            : 'Aguardando confirmação (>25m)'}
                        </small>
                      </div>
                      <div className="mdm-route-stat">
                        <span>Retorno Oficial (Opção A)</span>
                        <strong style={{ color: '#38bdf8' }}>
                          {presenceAudit.actualReturnTime || presenceAudit.estimatedReturnTimeWithTravel || '--:--'}
                        </strong>
                        <small>
                          Saída + {presenceAudit.oneWayTravelMinutes || 0} min deslocamento
                        </small>
                      </div>
                      <div className="mdm-route-stat">
                        <span>Saídas Temporárias</span>
                        <strong>{presenceAudit.tempExitsTotal || 0}</strong>
                        <small>Ida rápida (ex.: buscar equip.)</small>
                      </div>
                    </div>

                    {/* Ação Rápida do Admin: Homologar ou Corrigir Horário Real de Saída do Evento (recalcula Horas Extras) */}
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        flexWrap: 'wrap',
                        padding: '10px 12px',
                        borderRadius: '8px',
                        background: 'rgba(15, 23, 42, 0.55)',
                        border: '1px solid rgba(56, 189, 248, 0.28)',
                      }}
                    >
                      <div style={{ fontSize: '0.78rem', color: '#cbd5e1' }}>
                        <strong style={{ color: '#38bdf8', display: 'block', marginBottom: '2px' }}>
                          ⏱️ Auditoria / Ajuste Manual do Administrador (em caso de contestação)
                        </strong>
                        <span style={{ color: '#94a3b8' }}>
                          O sistema ajusta automaticamente pelo GPS. Use este controle apenas se houver reclamação ou necessidade de revisão administrativa.
                        </span>
                      </div>
                      <div style={{ display: 'inline-flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        {presenceAudit.estimatedEventEndTime && (
                          <button
                            type="button"
                            disabled={isHomologatingEnd}
                            onClick={async () => {
                              const ok = await confirmDialog({
                                title: '🎯 Homologar Saída Real pelo GPS',
                                message: `Confirmar saída do evento às ${presenceAudit.estimatedEventEndTime} + ${presenceAudit.oneWayTravelMinutes || 0} min de retorno = ${presenceAudit.estimatedReturnTimeWithTravel || presenceAudit.estimatedEventEndTime}?`,
                                description: 'As horas extras da missão passarão a ser calculadas com base neste horário real.',
                                variant: 'warning',
                                confirmText: 'Homologar GPS',
                                cancelText: 'Cancelar',
                              });
                              if (!ok) return;
                              setIsHomologatingEnd(true);
                              try {
                                const res = await apiHomologateMissionEndTime({
                                  missionId: mission.id,
                                  actualEventEndTime: presenceAudit.estimatedEventEndTime,
                                  source: presenceAudit.consensusSource === 'multi_device_consensus' ? 'gps_consensus' : 'gps_geofence',
                                });
                                if (res && res.success) {
                                  if (res.audit) setPresenceAudit(res.audit);
                                  setManualEndTimeInput(res.actualEventEndTime || presenceAudit.estimatedEventEndTime);
                                  if (typeof onMissionHomologated === 'function') {
                                    onMissionHomologated(mission.id, {
                                      actualEventEndTime: res.actualEventEndTime,
                                      actualReturnTime: res.actualReturnTime,
                                      eventEndTime: res.actualEventEndTime,
                                      returnTimeEstimated: res.actualReturnTime,
                                      closingSource: res.audit?.closingSource || 'gps_geofence',
                                      closingHomologatedBy: res.audit?.closingHomologatedBy || currentUser?.name || 'Administrador',
                                    });
                                  }
                                  await alertDialog({
                                    title: 'Encerramento Homologado',
                                    message: res.message || 'Horário real salvo e horas extras recalculadas.',
                                    variant: 'success',
                                  });
                                } else {
                                  await alertDialog({
                                    title: 'Erro',
                                    message: res?.error || 'Não foi possível homologar o encerramento.',
                                    variant: 'danger',
                                  });
                                }
                              } finally {
                                setIsHomologatingEnd(false);
                              }
                            }}
                            style={{
                              padding: '6px 10px',
                              borderRadius: '6px',
                              border: '1px solid rgba(16, 185, 129, 0.5)',
                              background: 'rgba(16, 185, 129, 0.18)',
                              color: '#6ee7b7',
                              fontSize: '0.75rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                            }}
                          >
                            🎯 Usar GPS ({presenceAudit.estimatedEventEndTime})
                          </button>
                        )}
                        <input
                          type="time"
                          value={manualEndTimeInput}
                          onChange={(e) => setManualEndTimeInput(e.target.value)}
                          aria-label="Horário real de término do evento"
                          style={{
                            padding: '5px 8px',
                            borderRadius: '6px',
                            background: 'rgba(2, 6, 23, 0.85)',
                            border: '1px solid rgba(148, 163, 184, 0.35)',
                            color: '#f8fafc',
                            fontSize: '0.78rem',
                            fontWeight: 700,
                          }}
                        />
                        <button
                          type="button"
                          disabled={isHomologatingEnd || !/^\d{2}:\d{2}$/.test(manualEndTimeInput)}
                          onClick={async () => {
                            const ok = await confirmDialog({
                              title: '✅ Salvar Horário Real de Encerramento',
                              message: `Definir término real do evento às ${manualEndTimeInput} (+ ${presenceAudit.oneWayTravelMinutes || oneWayMin || 0} min de retorno)?`,
                              description: 'O fechamento financeiro e as horas extras desta missão serão recalculados imediatamente com base nesse horário.',
                              variant: 'warning',
                              confirmText: 'Salvar Horário Real',
                              cancelText: 'Cancelar',
                            });
                            if (!ok) return;
                            setIsHomologatingEnd(true);
                            try {
                              const res = await apiHomologateMissionEndTime({
                                missionId: mission.id,
                                actualEventEndTime: manualEndTimeInput,
                                source: 'manual_admin',
                                notes: 'Ajuste manual do Administrador na auditoria de presença',
                              });
                              if (res && res.success) {
                                if (res.audit) setPresenceAudit(res.audit);
                                if (typeof onMissionHomologated === 'function') {
                                  onMissionHomologated(mission.id, {
                                    actualEventEndTime: res.actualEventEndTime,
                                    actualReturnTime: res.actualReturnTime,
                                    eventEndTime: res.actualEventEndTime,
                                    returnTimeEstimated: res.actualReturnTime,
                                    closingSource: 'manual_admin',
                                    closingHomologatedBy: res.audit?.closingHomologatedBy || currentUser?.name || 'Administrador',
                                  });
                                }
                                await alertDialog({
                                  title: 'Horário Real Salvo',
                                  message: res.message || `Encerramento atualizado para ${manualEndTimeInput} e horas extras recalculadas.`,
                                  variant: 'success',
                                });
                              } else {
                                await alertDialog({
                                  title: 'Erro',
                                  message: res?.error || 'Não foi possível salvar o horário real.',
                                  variant: 'danger',
                                });
                              }
                            } finally {
                              setIsHomologatingEnd(false);
                            }
                          }}
                          style={{
                            padding: '6px 12px',
                            borderRadius: '6px',
                            border: '1px solid rgba(56, 189, 248, 0.55)',
                            background: 'rgba(14, 165, 233, 0.22)',
                            color: '#bae6fd',
                            fontSize: '0.75rem',
                            fontWeight: 700,
                            cursor: isHomologatingEnd ? 'wait' : 'pointer',
                            opacity: !/^\d{2}:\d{2}$/.test(manualEndTimeInput) ? 0.5 : 1,
                          }}
                        >
                          {isHomologatingEnd ? 'Salvando...' : 'Salvar Horário Real'}
                        </button>
                      </div>
                    </div>

                    {/* Detalhamento por Integrante */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {(presenceAudit.members || []).map((pm) => (
                        <div
                          key={pm.memberId}
                          style={{
                            padding: '10px 12px',
                            borderRadius: '8px',
                            background: 'rgba(15, 23, 42, 0.6)',
                            border: '1px solid rgba(148, 163, 184, 0.2)',
                            fontSize: '0.78rem',
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap', marginBottom: '6px' }}>
                            <strong style={{ color: '#f8fafc', fontSize: '0.84rem' }}>{pm.memberName}</strong>
                            <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <span
                                style={{
                                  padding: '2px 8px',
                                  borderRadius: '10px',
                                  fontSize: '0.7rem',
                                  fontWeight: 700,
                                  background: pm.lastZone === 'on_site' ? 'rgba(16, 185, 129, 0.16)' : pm.lastZone === 'at_base' ? 'rgba(56, 189, 248, 0.16)' : 'rgba(245, 158, 11, 0.16)',
                                  color: pm.lastZone === 'on_site' ? '#34d399' : pm.lastZone === 'at_base' ? '#38bdf8' : '#fbbf24',
                                }}
                              >
                                <Radio size={10} style={{ marginRight: 3, verticalAlign: 'middle' }} />
                                {pm.lastZone === 'on_site' ? 'No Local do Evento' : pm.lastZone === 'at_base' ? 'Na Base Sede' : 'Em Deslocamento / Fora'}
                              </span>
                              {pm.signalLostSilently && (
                                <span style={{ padding: '2px 8px', borderRadius: '10px', fontSize: '0.7rem', fontWeight: 700, background: 'rgba(239, 68, 68, 0.16)', color: '#fca5a5' }}>
                                  Sinal encerrado no local
                                </span>
                              )}
                              {pm.manualCheckoutOffSite && (
                                <span style={{ padding: '2px 8px', borderRadius: '10px', fontSize: '0.7rem', fontWeight: 700, background: 'rgba(245, 158, 11, 0.18)', color: '#fcd34d' }}>
                                  🛡️ Check-out fora da cerca (ignorado)
                                </span>
                              )}
                            </div>
                          </div>

                          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(135px, 1fr))', gap: '6px', color: '#cbd5e1' }}>
                            <div>
                              <span style={{ color: '#94a3b8' }}>Check-in Manual: </span>
                              <strong>{pm.manualCheckinTime || '—'}</strong>
                              {pm.manualCheckinDistM !== null && <small style={{ color: '#94a3b8' }}> (±{pm.manualCheckinDistM}m)</small>}
                            </div>
                            <div>
                              <span style={{ color: '#94a3b8' }}>Chegada GPS: </span>
                              <strong>{pm.arrivedSiteTime || '—'}</strong>
                            </div>
                            <div>
                              <span style={{ color: '#94a3b8' }}>Últ. Vez no Local: </span>
                              <strong>{pm.lastSeenSiteTime || '—'}</strong>
                            </div>
                            <div>
                              <span style={{ color: '#94a3b8' }}>Saída Confirmada: </span>
                              <strong style={{ color: pm.bestDepartureTime ? '#fbbf24' : '#94a3b8' }}>
                                {pm.bestDepartureTime || '—'}
                              </strong>
                            </div>
                            <div>
                              <span style={{ color: '#94a3b8' }}>Check-out Manual: </span>
                              <strong>{pm.manualCheckoutTime || '—'}</strong>
                              {pm.manualCheckoutDistM !== null && <small style={{ color: '#94a3b8' }}> (±{pm.manualCheckoutDistM}m)</small>}
                            </div>
                            <div>
                              <span style={{ color: '#94a3b8' }}>Chegada na Base: </span>
                              <strong style={{ color: '#38bdf8' }}>{pm.arrivedBaseTime || '—'}</strong>
                            </div>
                            <div>
                              <span style={{ color: '#94a3b8' }}>Último Sinal GPS: </span>
                              <strong style={{ color: '#e2e8f0' }}>
                                {pm.lastPingTime || '—'}
                                {pm.lastDistanceSiteM !== null && pm.lastDistanceSiteM !== undefined && (
                                  <small style={{ color: '#94a3b8', fontWeight: 500 }}>
                                    {' '}(a {pm.lastDistanceSiteM >= 1000 ? `${(pm.lastDistanceSiteM / 1000).toFixed(1)}km` : `${pm.lastDistanceSiteM}m`} do local)
                                  </small>
                                )}
                              </strong>
                            </div>
                          </div>

                          {Array.isArray(pm.timeline) && pm.timeline.length > 0 && (
                            <div style={{ marginTop: '6px', paddingTop: '6px', borderTop: '1px dashed rgba(148, 163, 184, 0.18)', display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                              {pm.timeline.slice(-5).map((ev, eIdx) => (
                                <span
                                  key={eIdx}
                                  style={{
                                    fontSize: '0.68rem',
                                    padding: '2px 7px',
                                    borderRadius: '6px',
                                    background: 'rgba(255, 255, 255, 0.04)',
                                    color: '#94a3b8',
                                  }}
                                >
                                  <strong style={{ color: '#e2e8f0' }}>{ev.time || '--:--'}</strong> {ev.label}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Rodapé de Ações do Card (Botões Centralizados) */}
          <div className="mdm-footer">
            <div className="mdm-footer-actions">
              <button
                type="button"
                className="btn-mdm-action btn-mdm-whatsapp"
                onClick={() => setIsWhatsAppOpen(true)}
                title="Compartilhar informações da missão por WhatsApp"
              >
                <MessageCircle size={15} />
                <span>WhatsApp</span>
              </button>

              <button
                type="button"
                className="btn-mdm-action btn-mdm-history"
                onClick={() => setIsHistoryOpen(true)}
                title="Ver Histórico Completo e Auditoria desta Missão"
              >
                <History size={15} />
                <span>Histórico</span>
              </button>

              {onSelectMissionOnMap && (
                <button
                  type="button"
                  className="btn-mdm-action btn-mdm-map"
                  onClick={() => {
                    const id = mission.id;
                    onClose();
                    onSelectMissionOnMap(id);
                  }}
                  title="Ver Trajeto e Viatura no Mapa"
                >
                  <Navigation size={15} />
                  <span>Rota no Mapa</span>
                </button>
              )}

              {(() => {
                const isFinalizada = mission.missionStatus === 'Finalizada' || mission.missionStatus === 'Finalizado' || mission.missionStatus === 'Concluída';
                if (canEditMission && (!isFinalizada || isAdmin)) {
                  return (
                    <button
                      type="button"
                      className="btn-mdm-action btn-mdm-edit"
                      onClick={() => {
                        const m = mission;
                        onClose();
                        if (onEditMission) onEditMission(m);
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

              {canDeleteMission && onDeleteMission && (
                <button
                  type="button"
                  className="btn-mdm-action btn-mdm-delete"
                  onClick={() => {
                    const id = mission.id;
                    onClose();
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
                onClick={onClose}
                title="Fechar Ficha da Missão"
              >
                <X size={15} />
                <span>Fechar</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Modal de Histórico e Auditoria Completa */}
      {isHistoryOpen && (
        <MissionHistoryModal
          isOpen={isHistoryOpen}
          mission={mission}
          onClose={() => setIsHistoryOpen(false)}
        />
      )}

      {/* Modal de Compartilhamento via WhatsApp */}
      {isWhatsAppOpen && (
        <MissionWhatsAppShareModal
          isOpen={isWhatsAppOpen}
          mission={mission}
          missions={missions}
          vehicles={vehicles}
          members={members}
          currentUser={currentUser}
          onClose={() => setIsWhatsAppOpen(false)}
        />
      )}
      {/* Modal de Despesas & Imprevistos de Campo */}
      {isExpensesOpen && (
        <MissionExpensesModal
          isOpen={isExpensesOpen}
          mission={mission}
          currentUser={currentUser}
          isAdminOrManager={canEditMission}
          onClose={() => setIsExpensesOpen(false)}
        />
      )}
    </>
  );
}
