import {
  calculateEventOnlyOffHours,
  isMissionEligibleForPayout,
  isMemberEligibleForExtraHours,
  calculateExtraHoursRemuneration,
  isTotemOutsideBusinessHours,
  isMemberTotemInMission,
  isMemberPlataforma360InMission,
  getMemberEventEquipmentType
} from './workHours.js';
import { getMissionCode } from './geo.js';

/**
 * Mês inicial de vigência do transporte automático de Saldo do Mês Anterior
 * (evita arrastar competências legadas anteriores à implantação da folha oficial).
 */
export const PAYROLL_CARRYOVER_START_MONTH = '2026-11';
export const PAYROLL_CUTOFF_DAY = 5;

function formatBRL(val) {
  return (Number(val) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function toLocalDateISO(d = new Date()) {
  const dt = d instanceof Date ? d : new Date(d);
  if (Number.isNaN(dt.getTime())) return '';
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function getDefaultFinancialMonthKey(referenceNow = new Date()) {
  const d = referenceNow instanceof Date ? referenceNow : new Date(referenceNow);
  const target = d.getDate() <= PAYROLL_CUTOFF_DAY
    ? new Date(d.getFullYear(), d.getMonth() - 1, 1)
    : new Date(d.getFullYear(), d.getMonth(), 1);
  return `${target.getFullYear()}-${String(target.getMonth() + 1).padStart(2, '0')}`;
}

export function shiftFinancialMonthKey(monthKey, deltaMonths) {
  const [y, m] = String(monthKey || '').split('-').map(Number);
  const d = new Date(y || new Date().getFullYear(), (m || 1) - 1 + deltaMonths, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function formatFinancialMonthLabel(monthKey) {
  try {
    const [year, month] = String(monthKey || '').split('-');
    const date = new Date(parseInt(year, 10), parseInt(month, 10) - 1, 1);
    const raw = date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' });
    return raw.charAt(0).toUpperCase() + raw.slice(1);
  } catch {
    return monthKey;
  }
}

export function getNextMonthPaymentForecast(monthKey) {
  try {
    const [y, m] = String(monthKey || '').split('-').map(Number);
    const nextDate = new Date(y, m, PAYROLL_CUTOFF_DAY);
    const monthNames = [
      'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
      'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
    ];
    return `Dia 05 de ${monthNames[nextDate.getMonth()]} de ${nextDate.getFullYear()}`;
  } catch {
    return 'Dia 05 do próximo mês';
  }
}

export function getClosingPeriodLabel(monthKey) {
  try {
    const [y, m] = String(monthKey || '').split('-').map(Number);
    const nextKey = shiftFinancialMonthKey(monthKey, 1);
    const [, nm] = nextKey.split('-').map(Number);
    const startDay = monthKey > PAYROLL_CARRYOVER_START_MONTH ? '06' : '01';
    if (monthKey < PAYROLL_CARRYOVER_START_MONTH) {
      return `Competência ${String(m).padStart(2, '0')}/${y}`;
    }
    return `Período: ${startDay}/${String(m).padStart(2, '0')} a 05/${String(nm).padStart(2, '0')}`;
  } catch {
    return 'Fechamento Dia 05';
  }
}

export function formatFinancialDateBR(dateStr) {
  if (!dateStr) return '';
  const clean = String(dateStr).trim().split(/[T ]/)[0];
  const parts = clean.split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return clean;
}

export function formatFinancialDateTimeBR(dateStr) {
  if (!dateStr) return '';
  const str = String(dateStr).trim();
  const [datePart, timeRaw] = str.split(/[T ]/);
  const parts = (datePart || '').split('-');
  const dateBR = parts.length === 3 ? `${parts[2]}/${parts[1]}/${parts[0]}` : datePart;
  if (!timeRaw) return dateBR;
  const hhmm = timeRaw.replace(/Z$/i, '').slice(0, 5);
  return hhmm && hhmm.includes(':') ? `${dateBR} às ${hhmm}` : dateBR;
}

export function getFinancialCycleStatus(monthKey, referenceNow = new Date()) {
  if (!monthKey || !/^\d{4}-\d{2}$/.test(monthKey)) {
    return {
      startDateIso: '',
      closingDateIso: '',
      startDateBR: '',
      closingDateBR: '',
      shortPeriodBR: '',
      closingDayShortBR: '05',
      isCycleOpen: false,
      isClosingToday: false,
      isCycleClosed: true,
    };
  }
  const [y, m] = monthKey.split('-').map(Number);
  const nextKey = shiftFinancialMonthKey(monthKey, 1);
  const [ny, nm] = nextKey.split('-').map(Number);
  const startDay = monthKey > PAYROLL_CARRYOVER_START_MONTH ? '06' : '01';
  const mm = String(m).padStart(2, '0');
  const nmm = String(nm).padStart(2, '0');
  const startDateIso = `${monthKey}-${startDay}`;
  const closingDateIso = `${nextKey}-05`;
  const startDateBR = `${startDay}/${mm}/${y}`;
  const closingDateBR = `05/${nmm}/${ny}`;
  const shortPeriodBR = `${startDay}/${mm} a 05/${nmm}`;
  const closingDayShortBR = `05/${nmm}`;

  const todayIso = toLocalDateISO(referenceNow);
  const isLegacy = monthKey < PAYROLL_CARRYOVER_START_MONTH;
  const isCycleOpen = !isLegacy && todayIso < closingDateIso;
  const isClosingToday = !isLegacy && todayIso === closingDateIso;
  const isCycleClosed = isLegacy || todayIso > closingDateIso;

  return {
    startDateIso,
    closingDateIso,
    startDateBR,
    closingDateBR,
    shortPeriodBR,
    closingDayShortBR,
    isCycleOpen,
    isClosingToday,
    isCycleClosed,
  };
}

export function isAutoSettledNov2026(closure) {
  return Boolean(
    closure &&
    closure.status === 'Pago' &&
    String(closure.notes || '').trim() === 'AUTO_SETTLED_NOV2026'
  );
}

export function getClosingWindowDates(monthKey) {
  const nextMonthKey = shiftFinancialMonthKey(monthKey, 1);
  return {
    nextMonthKey,
    startDate: `${nextMonthKey}-01`,
    endDate: `${nextMonthKey}-05`,
    deadlineStr: `${nextMonthKey}-05`,
  };
}

export function isDateInNextClosingWindow(dateStr, monthKey) {
  if (!dateStr || !monthKey || monthKey < PAYROLL_CARRYOVER_START_MONTH) return false;
  const clean = String(dateStr).slice(0, 10);
  const { startDate, endDate } = getClosingWindowDates(monthKey);
  return clean >= startDate && clean <= endDate;
}

export function isDateInEarlyMonthWindow(dateStr, monthKey) {
  if (!dateStr || !monthKey) return false;
  const clean = String(dateStr).slice(0, 10);
  return clean >= `${monthKey}-01` && clean <= `${monthKey}-05`;
}

function parseTimestampMs(raw) {
  if (!raw) return 0;
  const str = String(raw).trim();
  if (!str) return 0;
  const normalized = str.includes(' ') && !str.includes('T') ? str.replace(' ', 'T') : str;
  const ms = new Date(normalized).getTime();
  return Number.isNaN(ms) ? 0 : ms;
}

export function getMissionEventTimestampMs(mission) {
  if (!mission) return 0;
  const dateStr = String(mission.endDate || mission.date || '').slice(0, 10);
  if (!dateStr || dateStr.length !== 10) return 0;
  const [y, m, d] = dateStr.split('-').map(Number);
  const timeStr = mission.returnTimeEstimated || mission.eventEndTime || mission.arrivalTimeEstimated || mission.departureTime || '23:59';
  const [h, min] = String(timeStr).split(':').map(Number);
  return new Date(y, (m || 1) - 1, d || 1, Number.isFinite(h) ? h : 23, Number.isFinite(min) ? min : 59, 0, 0).getTime();
}

/**
 * Verifica se a missão aconteceu/encerrou após o timestamp de quitação do fechamento anterior
 * (ex.: colaborador quitado às 14h do dia 05 e escalado para outra missão na noite do dia 05).
 */
export function didMissionOccurAfterClosure(mission, closure) {
  if (!mission || !closure || closure.status !== 'Pago') return false;
  const clearedMs = parseTimestampMs(closure.clearedAt || closure.paidAt);
  if (!clearedMs) return false;
  const missionMs = getMissionEventTimestampMs(mission);
  if (!missionMs) return false;
  return missionMs > clearedMs;
}

export function isClosureCarriedOverTo(closure, targetMonthKey) {
  if (!closure || closure.status !== 'Pago') return false;
  return String(closure.notes || '').trim() === `CARRYOVER_SETTLED_IN:${targetMonthKey}`;
}

/**
 * Retorna despesas de campo pagas do próprio bolso pelo colaborador (a reembolsar) em uma missão.
 */
export function getMemberReimbursableExpensesForMission(member, mission) {
  if (!member || !mission || !Array.isArray(mission.missionExpenses) || mission.missionExpenses.length === 0) {
    return [];
  }
  const mStatus = String(mission.missionStatus || '').trim().toLowerCase();
  if (mStatus === 'cancelada' || mStatus === 'cancelado') return [];

  const memIdStr = String(member.id || '');
  const memNameNorm = String(member.name || '').trim().toLowerCase();

  return mission.missionExpenses.filter((exp) => {
    if (!exp) return false;
    if (exp.paidBy !== 'collaborator') return false;
    const st = String(exp.status || 'PENDING').toUpperCase();
    // Apenas despesas APROVADAS (urgentes ou aprovadas pelo Administrador) entram no saldo a reembolsar
    if (st !== 'APPROVED') return false;
    const amt = Number(exp.amount) || 0;
    if (amt <= 0) return false;
    const byId = memIdStr && String(exp.memberId || '') === memIdStr;
    const byName = memNameNorm && String(exp.memberName || '').trim().toLowerCase() === memNameNorm;
    return byId || byName;
  });
}

/**
 * Filtra as missões nas quais o colaborador participa (equipe, motorista ou editor).
 */
export function filterMemberMissions(member, missions = []) {
  if (!member) return [];
  const memIdStr = String(member.id || '');
  const memNameNorm = String(member.name || '').trim().toLowerCase();

  return (missions || []).filter((m) => {
    const allocations = Array.isArray(m.vehicleAllocations) ? m.vehicleAllocations : [];
    const isDriver =
      allocations.some(
        (a) =>
          (a.driverId && String(a.driverId) === memIdStr) ||
          (a.driverName && a.driverName.trim().toLowerCase() === memNameNorm)
      ) ||
      (m.driverId && String(m.driverId) === memIdStr) ||
      (m.driverName && m.driverName.trim().toLowerCase() === memNameNorm);

    const teamIds = Array.isArray(m.teamIds) ? m.teamIds.map(String) : [];
    const inTeamIds = teamIds.includes(memIdStr);
    const inTeamMembers =
      Array.isArray(m.teamMembers) &&
      m.teamMembers.some((tm) => String(tm.id) === memIdStr || tm.name?.trim().toLowerCase() === memNameNorm);
    const inTeamField =
      Array.isArray(m.team) &&
      m.team.some((t) => String(t) === memIdStr || String(t).trim().toLowerCase() === memNameNorm);

    const editorIds = Array.isArray(m.editorIds) ? m.editorIds.map(String) : [];
    const inEditor =
      editorIds.includes(memIdStr) ||
      (m.editorNamesDisplay && m.editorNamesDisplay.toLowerCase().includes(memNameNorm));

    return isDriver || inTeamIds || inTeamMembers || inTeamField || inEditor;
  });
}

function isFieldCrewInMission(member, m) {
  const memIdStr = String(member?.id || '');
  const memNameNorm = String(member?.name || '').trim().toLowerCase();
  const allocations = Array.isArray(m.vehicleAllocations) ? m.vehicleAllocations : [];
  const isDriver =
    m.transportType !== 'client_vehicle' &&
    m.transportType !== 'no_vehicle' &&
    (allocations.some(
      (a) =>
        (a.driverId && String(a.driverId) === memIdStr) ||
        (a.driverName && a.driverName.trim().toLowerCase() === memNameNorm)
    ) ||
      (m.driverId && String(m.driverId) === memIdStr) ||
      (m.driverName && m.driverName.trim().toLowerCase() === memNameNorm));

  const teamIds = Array.isArray(m.teamIds) ? m.teamIds.map(String) : [];
  const inTeamIds = teamIds.includes(memIdStr);
  const inTeamMembers =
    Array.isArray(m.teamMembers) &&
    m.teamMembers.some((tm) => String(tm.id) === memIdStr || tm.name?.trim().toLowerCase() === memNameNorm);
  const inTeamField =
    Array.isArray(m.team) &&
    m.team.some((t) => String(t) === memIdStr || String(t).trim().toLowerCase() === memNameNorm);

  const editorIds = Array.isArray(m.editorIds) ? m.editorIds.map(String) : [];
  const inEditorIds = editorIds.includes(memIdStr);
  const inEditorDisplay = m.editorNamesDisplay && m.editorNamesDisplay.trim().toLowerCase().includes(memNameNorm);
  const inEditorsDelivery = Boolean(
    m.editorsDelivery &&
      (m.editorsDelivery[memIdStr] ||
        m.editorsDelivery[member?.name] ||
        Object.keys(m.editorsDelivery).some((k) => k.toLowerCase().includes(memNameNorm)))
  );

  const isAssignedEditor = inEditorIds || inEditorDisplay || inEditorsDelivery;
  const isFieldCrew = Boolean(isDriver || inTeamIds || inTeamMembers || inTeamField);
  return { isAssignedEditor, isFieldCrew };
}

/**
 * Calcula detalhadamente a remuneração de um colaborador em uma única missão.
 */
export function computeMissionMemberDetails(member, m) {
  if (!member || !m) {
    return {
      isCancelled: true,
      isCompleted: false,
      memberMode: 'off_hours',
      amount: 0,
      hours: 0,
      days: 0,
      customCount: 0,
      category: 'hours',
      categoryLabel: 'Horas Extras',
      badgeColor: '#f59e0b',
      title: '',
      detail: '',
      formulaText: '',
      isOnlyEditor: false,
      isEligibleForExtras: false,
    };
  }

  const mStatus = String(m.missionStatus || 'Agendada').trim().toLowerCase();
  const isCancelled = mStatus === 'cancelada' || mStatus === 'cancelado';
  if (isCancelled) {
    return {
      isCancelled: true,
      isCompleted: false,
      memberMode: 'off_hours',
      amount: 0,
      hours: 0,
      days: 0,
      customCount: 0,
      category: 'hours',
      categoryLabel: 'Cancelada',
      badgeColor: '#64748b',
      title: m.title || m.description || 'Missão cancelada',
      detail: 'Missão cancelada',
      formulaText: '',
      isOnlyEditor: false,
      isEligibleForExtras: false,
    };
  }

  const memIdStr = String(member.id || '');
  const memNameNorm = String(member.name || '').trim().toLowerCase();
  const hourlyRate = Number(member.hourlyRate ?? member.hourly_rate ?? 50);
  const dailyRateRaw = Number(member.dailyRate ?? member.daily_rate ?? 200);
  const dailyRate = dailyRateRaw > 0 ? dailyRateRaw : 200;

  const isCompleted = isMissionEligibleForPayout(m);
  const isMDay = Boolean(m.isMultiDay || (m.endDate && m.endDate !== m.date));
  const isTotem = isMemberTotemInMission(m, member);
  const isP360 = isMemberPlataforma360InMission(m, member);
  const isEventEquip = isTotem || isP360;
  const equipType = getMemberEventEquipmentType(m, member);
  const offHoursInfo = calculateEventOnlyOffHours(m);
  const isEventEquipOffHours = isEventEquip && Boolean(offHoursInfo?.isOffHours && (offHoursInfo.offHours || 0) > 0);

  const rawCustomRate =
    m.customRates &&
    m.customRates[member.id] !== undefined &&
    m.customRates[member.id] !== null &&
    m.customRates[member.id] !== ''
      ? Number(m.customRates[member.id])
      : null;

  const customRate = isEventEquip
    ? (isEventEquipOffHours ? (rawCustomRate !== null && rawCustomRate > 0 ? rawCustomRate : 200) : 0)
    : rawCustomRate;

  const memberMode = isEventEquip
    ? 'custom'
    : (m.memberRemunerationTypes && m.memberRemunerationTypes[member.id]) ||
      m.remunerationType ||
      (isMDay ? 'daily' : 'off_hours');

  const codeClean = String(m.code || m.id || '');
  const descClean = String(m.description || '').toLowerCase();
  const isSesi202611144 = codeClean.includes('202611144') || (descClean.includes('sesi') && descClean.includes('terceir'));
  const isMateusSesi202611144 = isSesi202611144 && memNameNorm.includes('mateus');
  const isManoelIn202611251 = (codeClean.includes('202611251') || descClean.includes('ram 8gb')) && memNameNorm.includes('manoel');

  const { isAssignedEditor: baseEditor, isFieldCrew } = isFieldCrewInMission(member, m);
  const isAssignedEditor = baseEditor || isMateusSesi202611144 || isManoelIn202611251;
  const isEligibleForExtras = !isMateusSesi202611144 && !isManoelIn202611251 && isMemberEligibleForExtraHours(member, m);
  const isOnlyEditor = isManoelIn202611251 || isMateusSesi202611144 || (isAssignedEditor && !isFieldCrew);

  if (memberMode === 'custom') {
    const val = customRate !== null ? customRate : 0;
    let equipCategoryLabel = 'Cachê / Fixo';
    let equipDetail = 'Valor fixo acordado individualmente';
    let equipFormulaText = `Cachê / Valor fixo acordado: R$ ${val.toFixed(2)}`;

    if (equipType === 'totem') {
      equipCategoryLabel = isEventEquipOffHours ? 'Totem (Fora Exped.)' : 'Totem (Expediente)';
      equipDetail = isEventEquipOffHours
        ? 'Totem fora do expediente comercial (adicional R$ 200,00)'
        : 'Totem em expediente comercial — sem adicional de R$ 200,00';
      equipFormulaText = isEventEquipOffHours
        ? `📸 Totem fora do expediente: R$ ${val.toFixed(2)}`
        : '📸 Totem em expediente comercial: R$ 0,00 (adicional R$ 200 aplica-se apenas fora do expediente)';
    } else if (equipType === 'plataforma360') {
      equipCategoryLabel = isEventEquipOffHours ? 'Plataforma 360º (Fora Exped.)' : 'Plataforma 360º (Expediente)';
      equipDetail = isEventEquipOffHours
        ? 'Plataforma 360º fora do expediente comercial (adicional R$ 200,00)'
        : 'Plataforma 360º em expediente comercial — sem adicional de R$ 200,00';
      equipFormulaText = isEventEquipOffHours
        ? `🔄 Plataforma 360º fora do expediente: R$ ${val.toFixed(2)}`
        : '🔄 Plataforma 360º em expediente comercial: R$ 0,00 (adicional R$ 200 aplica-se apenas fora do expediente)';
    } else if (equipType === 'both') {
      equipCategoryLabel = isEventEquipOffHours ? 'Totem + 360º (Fora Exped.)' : 'Totem + 360º (Expediente)';
      equipDetail = isEventEquipOffHours
        ? 'Totem + Plataforma 360º fora do expediente comercial (adicional R$ 200,00)'
        : 'Totem + Plataforma 360º em expediente comercial — sem adicional de R$ 200,00';
      equipFormulaText = isEventEquipOffHours
        ? `📸🔄 Totem + Plataforma 360º fora do expediente: R$ ${val.toFixed(2)}`
        : '📸🔄 Totem + Plataforma 360º em expediente comercial: R$ 0,00 (adicional R$ 200 aplica-se apenas fora do expediente)';
    }

    return {
      isCancelled: false,
      isCompleted,
      memberMode,
      amount: val,
      hours: 0,
      days: 0,
      customCount: 1,
      category: 'custom',
      categoryLabel: equipCategoryLabel,
      badgeColor: '#a855f7',
      title: m.title || m.description || 'Serviço com Remuneração Personalizada',
      detail: equipDetail,
      formulaText: equipFormulaText,
      isOnlyEditor,
      isEligibleForExtras: false,
      offHoursInfo,
    };
  }

  if (memberMode === 'daily') {
    if (isOnlyEditor) {
      return {
        isCancelled: false,
        isCompleted,
        memberMode,
        amount: 0,
        hours: 0,
        days: 0,
        customCount: 0,
        category: 'daily',
        categoryLabel: 'Diária',
        badgeColor: '#06b6d4',
        title: m.title || m.description || 'Diária Operacional',
        detail: 'Pós-Produção na Base (Sem Diária)',
        formulaText: 'Pós-Produção na Base (Sem Diária - diárias são exclusivas para viagem/campo)',
        isOnlyEditor: true,
        isEligibleForExtras: false,
        offHoursInfo,
      };
    }

    let days = 1;
    if (isMDay && m.date && m.endDate) {
      try {
        const [y1, m1, d1] = m.date.split('-').map(Number);
        const [y2, m2, d2] = m.endDate.split('-').map(Number);
        const diff = Math.round((Date.UTC(y2, m2 - 1, d2) - Date.UTC(y1, m1 - 1, d1)) / (1000 * 60 * 60 * 24)) + 1;
        days = diff > 0 ? diff : 1;
      } catch {
        days = 1;
      }
    }
    const rate = customRate !== null ? customRate : dailyRate;
    const val = days * rate;
    return {
      isCancelled: false,
      isCompleted,
      memberMode,
      amount: val,
      hours: 0,
      days,
      customCount: 0,
      category: 'daily',
      categoryLabel: 'Diária',
      badgeColor: '#06b6d4',
      title: m.title || m.description || 'Diária Operacional',
      detail: `${days} ${days > 1 ? 'diárias' : 'diária'} @ ${formatBRL(rate)}/dia`,
      formulaText: `${days} diária(s) × R$ ${rate.toFixed(2)}`,
      isOnlyEditor: false,
      isEligibleForExtras: false,
      effectiveDailyRate: rate,
      offHoursInfo,
    };
  }

  // Modalidade padrão: Hora Extra (Banco de Horas)
  if (!isEligibleForExtras || (isAssignedEditor && !isFieldCrew)) {
    return {
      isCancelled: false,
      isCompleted,
      memberMode: 'off_hours',
      amount: 0,
      hours: 0,
      days: 0,
      customCount: 0,
      category: 'hours',
      categoryLabel: 'Horas Extras',
      badgeColor: '#f59e0b',
      title: m.title || m.description || 'Pós-Produção',
      detail: 'Editor na Pós-Produção (Sem Horas Extras)',
      formulaText: 'Editor na Pós-Produção (Sem Horas Extras - exclusivo para campo)',
      isOnlyEditor: true,
      isEligibleForExtras: false,
      offHoursInfo,
    };
  }

  const approvedExtra = Number(m.extraHoursApproved) || 0;
  const offHoursTotal = (offHoursInfo.offHours || 0) + approvedExtra;
  const rate = customRate !== null ? customRate : hourlyRate;
  const remun = offHoursTotal > 0 ? calculateExtraHoursRemuneration(offHoursTotal, rate) : { amount: 0, formulaText: '' };

  return {
    isCancelled: false,
    isCompleted,
    memberMode: 'off_hours',
    amount: remun.amount,
    hours: offHoursTotal,
    days: 0,
    customCount: 0,
    category: 'hours',
    categoryLabel: 'Horas Extras',
    badgeColor: '#f59e0b',
    title: m.title || m.description || 'Atuação Fora do Expediente',
    detail: `${offHoursTotal.toFixed(1)}h extras @ ${formatBRL(rate)}/hora extra${offHoursInfo.hasSundayBonus ? ` • 🎁 Benefício Domingo MegaFilmes (+1h pré +1h pós: ${offHoursInfo.sundayCountedStart}–${offHoursInfo.sundayCountedEnd})` : ''}`,
    formulaText: remun.formulaText,
    isOnlyEditor: false,
    isEligibleForExtras: true,
    effectiveHourlyRate: rate,
    offHoursInfo,
  };
}

/**
 * Resolve as missões do colaborador que compõem o ciclo da competência `monthKey`:
 * - Inclui `01..30/31` de `monthKey` (excluindo `01..05` que pertencem ao fechamento aberto/pago do mês anterior)
 * - Inclui `01..05` do mês seguinte quando `monthKey >= 2026-11` e o mês ainda está pendente (ou ocorreu antes da quitação)
 * - Qualquer missão de `01..05` que acontecer APÓS a quitação do mês anterior entra no mês atual marcada como `post_closure_day5`
 */
export function resolveMemberMissionsForCycle(member, allMissions = [], monthKey = '', options = {}) {
  if (!member || !monthKey) return [];
  const {
    currClosure = null,
    prevClosure = null,
    closuresByMonth = null,
  } = options;

  const prevMonthKey = shiftFinancialMonthKey(monthKey, -1);
  const nextMonthKey = shiftFinancialMonthKey(monthKey, 1);

  const effCurrClosure = currClosure || closuresByMonth?.[monthKey]?.[member.id] || null;
  const effPrevClosure = prevClosure || closuresByMonth?.[prevMonthKey]?.[member.id] || null;

  const memberMissions = filterMemberMissions(member, allMissions);
  const result = [];

  memberMissions.forEach((m) => {
    const mDate = String(m.date || '').slice(0, 10);
    if (!mDate) return;

    // 1. Missão dentro do mês calendário M
    if (mDate.startsWith(monthKey)) {
      const isEarlyM = prevMonthKey >= PAYROLL_CARRYOVER_START_MONTH && isDateInEarlyMonthWindow(mDate, monthKey);
      if (isEarlyM) {
        // Os dias 01..05 de M fazem parte da janela de fechamento do mês anterior (M_prev)
        if (effPrevClosure?.status === 'Pago' && !isClosureCarriedOverTo(effPrevClosure, monthKey)) {
          // M_prev foi quitado diretamente: se a missão aconteceu APÓS a quitação (ex.: noite do dia 05),
          // ela não foi paga em M_prev e entra aqui como Saldo do Mês Anterior!
          if (didMissionOccurAfterClosure(m, effPrevClosure)) {
            result.push({
              ...m,
              _cycleOrigin: 'post_closure_day5',
              _cycleBadge: 'Dia 05 • Saldo Mês Anterior',
            });
          }
          // Caso contrário, já foi paga junto com M_prev -> não duplica em M.
          return;
        }
        // Se M_prev ainda NÃO foi pago (pendente ou transportado via carryover para M),
        // essas missões de 01..05 pertencem ao fechamento de M_prev (e chegam em M via Saldo Anterior após o dia 05).
        return;
      }

      result.push({
        ...m,
        _cycleOrigin: 'current_month',
        _cycleBadge: null,
      });
      return;
    }

    // 2. Missão nos dias 01..05 do mês seguinte (janela de fechamento do dia 05 de M)
    if (monthKey >= PAYROLL_CARRYOVER_START_MONTH && isDateInNextClosingWindow(mDate, monthKey)) {
      if (effCurrClosure?.status === 'Pago' && !isClosureCarriedOverTo(effCurrClosure, nextMonthKey)) {
        // M já foi pago: mantém no espelho de M apenas o que aconteceu até o momento da quitação
        if (!didMissionOccurAfterClosure(m, effCurrClosure)) {
          result.push({
            ...m,
            _cycleOrigin: 'closing_window_day5',
            _cycleBadge: 'Janela Dia 05',
          });
        }
        return;
      }

      // M está pendente (ou foi transportado como saldo anterior para M_next): puxa 01..05 de M_next para M
      result.push({
        ...m,
        _cycleOrigin: 'closing_window_day5',
        _cycleBadge: 'Janela Dia 05',
      });
    }
  });

  return result;
}

/**
 * Calcula o Saldo do Mês Anterior (carryover) acumulado em `targetMonthKey`:
 * 1) Saldo líquido não quitado de `prevMonthKey` após passar o Dia 05 (ou quitado em conjunto em `targetMonthKey`);
 * 2) Missões dos dias 01..05 ocorridas após a quitação direta do mês anterior (ex.: missão no dia 05 à noite não paga).
 */
export function computePreviousCarryoverForMember(member, allMissions = [], targetMonthKey = '', options = {}) {
  const emptyCarryover = {
    hasCarryover: false,
    unpaidPrevMonthAmount: 0,
    postClosureDay5Amount: 0,
    totalCarryoverAmount: 0,
    sourceMonthKey: null,
    sourceMonthLabel: null,
    pendingWindowPrevMonth: null,
    hours: 0,
    days: 0,
    customCount: 0,
    detailLabel: '',
    isCarriedFromPrevMonth: false,
    prevMonthNetTotal: 0,
    prevMonthPaidAmount: 0,
    prevMonthIsPaid: false,
    prevMonthClearedAt: null,
  };

  if (!member || !targetMonthKey || targetMonthKey <= PAYROLL_CARRYOVER_START_MONTH) {
    return emptyCarryover;
  }

  const {
    closuresByMonth = {},
    advancesByMonth = {},
    referenceNow = new Date(),
    depth = 0,
  } = options;

  if (depth > 12) return emptyCarryover;

  const prevMonthKey = shiftFinancialMonthKey(targetMonthKey, -1);
  if (prevMonthKey < PAYROLL_CARRYOVER_START_MONTH) return emptyCarryover;

  const todayStr = toLocalDateISO(referenceNow);
  const prevClosingDeadline = `${targetMonthKey}-05`;
  const prevClosure = closuresByMonth?.[prevMonthKey]?.[member.id] || null;
  const targetClosure = closuresByMonth?.[targetMonthKey]?.[member.id] || null;
  const wasSettledTogetherHere =
    isClosureCarriedOverTo(prevClosure, targetMonthKey) &&
    Number(targetClosure?.paidAmount || 0) > 0;
  const isPastClosingDeadline = todayStr > prevClosingDeadline;
  const prevAutoSettled = isAutoSettledNov2026(prevClosure);

  let unpaidPrevMonthAmount = 0;
  let unpaidPrevHours = 0;
  let unpaidPrevDays = 0;
  let unpaidPrevCustom = 0;
  let pendingWindowPrevMonth = null;
  let prevMonthNetTotal = 0;
  let prevMonthPaidAmount = 0;
  let prevMonthIsPaid = false;
  let prevMonthClearedAt = prevClosure?.clearedAt || prevClosure?.paidAt || null;

  const hasRecordedPrevPaidAmount = Number(prevClosure?.paidAmount || 0) > 0;
  const shouldInspectPrevMonth =
    depth === 0 ||
    prevClosure?.status !== 'Pago' ||
    wasSettledTogetherHere ||
    hasRecordedPrevPaidAmount ||
    prevAutoSettled;

  if (shouldInspectPrevMonth) {
    const prevAdvancesAll = advancesByMonth?.[prevMonthKey] || [];
    const prevMemberAdvances = Array.isArray(prevAdvancesAll)
      ? prevAdvancesAll.filter((a) => String(a.memberId) === String(member.id))
      : [];

    const prevData = computeCollaboratorFinancialData(
      member,
      allMissions,
      prevMonthKey,
      closuresByMonth?.[prevMonthKey] || {},
      prevMemberAdvances,
      {
        closuresByMonth,
        advancesByMonth,
        referenceNow,
        depth: depth + 1,
      }
    );

    prevMonthNetTotal = Number((prevData?.summary?.netTotal || 0).toFixed(2));
    prevMonthPaidAmount = prevAutoSettled
      ? Math.max(0, prevMonthNetTotal)
      : (hasRecordedPrevPaidAmount
          ? Number(prevClosure?.paidAmount || 0)
          : (prevClosure?.status === 'Pago' && !wasSettledTogetherHere ? Math.max(0, prevMonthNetTotal) : 0));
    prevMonthIsPaid = Boolean(prevData?.summary?.isPaid && (prevMonthNetTotal > 0 || prevMonthPaidAmount > 0));
    prevMonthClearedAt = prevData?.summary?.clearedAt || prevMonthClearedAt;

    const prevPendingNet = Number((prevMonthNetTotal - prevMonthPaidAmount).toFixed(2));

    if (prevPendingNet > 0.01) {
      if (isPastClosingDeadline || wasSettledTogetherHere) {
        unpaidPrevMonthAmount = prevPendingNet;
        unpaidPrevHours = prevData.summary.totalHours || 0;
        unpaidPrevDays = prevData.summary.totalDays || 0;
        unpaidPrevCustom = prevData.summary.totalCustomCount || 0;
      } else {
        // Ainda dentro dos dias 01..05: o mês anterior está aberto aguardando quitação até o Dia 05
        pendingWindowPrevMonth = {
          monthKey: prevMonthKey,
          monthLabel: formatFinancialMonthLabel(prevMonthKey),
          amount: prevPendingNet,
          deadlineStr: prevClosingDeadline,
        };
      }
    } else if (prevPendingNet < -0.01 && prevClosure?.status !== 'Pago') {
      // Saldo devedor (vales > créditos no mês anterior não quitado): abate automaticamente no mês seguinte
      unpaidPrevMonthAmount = prevPendingNet;
    }
  }

  // Missões dos dias 01..05 do mês alvo ocorridas após quitação direta do mês anterior
  const postClosureMissions = resolveMemberMissionsForCycle(member, allMissions, targetMonthKey, {
    closuresByMonth,
  }).filter((m) => m._cycleOrigin === 'post_closure_day5');

  let postClosureDay5Amount = 0;
  let postHours = 0;
  let postDays = 0;
  let postCustom = 0;

  postClosureMissions.forEach((m) => {
    const details = computeMissionMemberDetails(member, m);
    if (!details.isCancelled && details.isCompleted && details.amount > 0) {
      postClosureDay5Amount += details.amount;
      postHours += details.hours || 0;
      postDays += details.days || 0;
      postCustom += details.customCount || 0;
    }
  });

  postClosureDay5Amount = Number(postClosureDay5Amount.toFixed(2));
  const totalCarryoverAmount = Number((unpaidPrevMonthAmount + postClosureDay5Amount).toFixed(2));
  const prevLabel = formatFinancialMonthLabel(prevMonthKey);

  const detailParts = [];
  if (unpaidPrevMonthAmount > 0) {
    detailParts.push(`Folha não quitada de ${prevLabel} (${formatBRL(unpaidPrevMonthAmount)})`);
  } else if (unpaidPrevMonthAmount < 0) {
    detailParts.push(`Saldo devedor (Vales excedentes) de ${prevLabel} (${formatBRL(unpaidPrevMonthAmount)})`);
  }
  if (postClosureDay5Amount > 0) {
    detailParts.push(`Missão dia 05 pós-fechamento (${formatBRL(postClosureDay5Amount)})`);
  }

  return {
    hasCarryover: totalCarryoverAmount !== 0,
    unpaidPrevMonthAmount,
    postClosureDay5Amount,
    totalCarryoverAmount,
    sourceMonthKey: prevMonthKey,
    sourceMonthLabel: prevLabel,
    pendingWindowPrevMonth,
    hours: Number((unpaidPrevHours + postHours).toFixed(1)),
    days: unpaidPrevDays + postDays,
    customCount: unpaidPrevCustom + postCustom,
    detailLabel: detailParts.join(' + '),
    isCarriedFromPrevMonth: unpaidPrevMonthAmount !== 0,
    prevMonthNetTotal,
    prevMonthPaidAmount,
    prevMonthIsPaid,
    prevMonthClearedAt,
  };
}

/**
 * Calcula resumo financeiro e lançamentos (horas extras, diárias, cachês, saldo anterior e vales) do mês.
 */
export function computeCollaboratorFinancialData(member, missions = [], monthKey = '', closures = {}, advances = [], options = {}) {
  if (!member) {
    return {
      summary: {
        totalHours: 0,
        totalHoursVal: 0,
        totalDays: 0,
        totalDaysVal: 0,
        totalCustomCount: 0,
        totalCustomVal: 0,
        totalReimbursementsCount: 0,
        totalReimbursementsVal: 0,
        currentMonthGross: 0,
        previousBalanceAmount: 0,
        unpaidPrevMonthAmount: 0,
        postClosureDay5Amount: 0,
        previousBalanceLabel: null,
        previousBalanceDetail: '',
        pendingWindowPrevMonth: null,
        hasCarryover: false,
        grossTotal: 0,
        totalAdvancesVal: 0,
        advancesCount: 0,
        advances: [],
        netTotal: 0,
        total: 0,
        isPaid: false,
        clearedAt: null,
      },
      entries: [],
      cycleMissions: [],
    };
  }

  const {
    closuresByMonth = {},
    advancesByMonth = {},
    referenceNow = new Date(),
    depth = 0,
  } = options;

  const mergedClosuresByMonth = {
    ...closuresByMonth,
    [monthKey]: closures && Object.keys(closures).length > 0 ? closures : (closuresByMonth[monthKey] || {}),
  };
  const mergedAdvancesByMonth = {
    ...advancesByMonth,
    [monthKey]: Array.isArray(advances) ? advances : (advancesByMonth[monthKey] || []),
  };

  const prevMonthKey = shiftFinancialMonthKey(monthKey, -1);
  const cycleMissions = resolveMemberMissionsForCycle(member, missions, monthKey, {
    currClosure: mergedClosuresByMonth?.[monthKey]?.[member.id] || null,
    prevClosure: mergedClosuresByMonth?.[prevMonthKey]?.[member.id] || null,
    closuresByMonth: mergedClosuresByMonth,
  });

  const carryoverInfo = computePreviousCarryoverForMember(member, missions, monthKey, {
    closuresByMonth: mergedClosuresByMonth,
    advancesByMonth: mergedAdvancesByMonth,
    referenceNow,
    depth,
  });

  let totalHours = 0;
  let totalHoursVal = 0;
  let totalDays = 0;
  let totalDaysVal = 0;
  let totalCustomCount = 0;
  let totalCustomVal = 0;
  let totalReimbursementsCount = 0;
  let totalReimbursementsVal = 0;
  const entries = [];

  cycleMissions.forEach((m) => {
    const details = computeMissionMemberDetails(member, m);
    const isPostClosureDay5 = m._cycleOrigin === 'post_closure_day5';

    // Reembolsos de despesas de campo (pagas do próprio bolso) entram imediatamente no saldo a receber
    if (!details.isCancelled) {
      const reimbList = getMemberReimbursableExpensesForMission(member, m);
      reimbList.forEach((exp) => {
        const expAmt = Number(exp.amount) || 0;
        totalReimbursementsCount += 1;
        totalReimbursementsVal += expAmt;
        entries.push({
          id: `reimb-${exp.id}`,
          date: (exp.createdAt || m.date || '').slice(0, 10),
          type: 'credit',
          category: 'reimbursement',
          categoryLabel: 'Reembolso de Campo',
          badgeColor: '#10b981',
          missionCode: getMissionCode(m),
          title: `Reembolso: ${m.title || m.description || 'Missão'}`,
          detail: `${exp.description || exp.category || 'Gasto imprevisto'} • ${exp.paymentMethod || 'PIX'} (${exp.status === 'APPROVED' ? 'Aprovado' : 'Pendente'})`,
          amount: expAmt,
          rawMission: m,
          rawExpense: exp,
        });
      });
    }

    if (details.isCancelled || !details.isCompleted) return;

    if (details.category === 'custom') {
      if (!isPostClosureDay5) {
        totalCustomCount += details.customCount;
        totalCustomVal += details.amount;
      }
    } else if (details.category === 'daily') {
      if (!isPostClosureDay5 && details.days > 0) {
        totalDays += details.days;
        totalDaysVal += details.amount;
      }
    } else if (details.isEligibleForExtras && !isPostClosureDay5) {
      totalHours += details.hours;
      totalHoursVal += details.amount;
    }

    if (details.amount > 0 || details.category === 'custom') {
      const originSuffix = isPostClosureDay5
        ? ' • Saldo Mês Anterior (Dia 05 Pós-Fechamento)'
        : (m._cycleOrigin === 'closing_window_day5' ? ' • Janela Fechamento Dia 05' : '');

      entries.push({
        id: `m-${details.category}-${m.id}`,
        date: m.date,
        type: 'credit',
        category: isPostClosureDay5 ? 'carryover' : details.category,
        categoryLabel: isPostClosureDay5 ? 'Saldo Anterior (Dia 05)' : details.categoryLabel,
        badgeColor: isPostClosureDay5 ? '#fb923c' : details.badgeColor,
        missionCode: getMissionCode(m),
        title: m.title || m.description || details.title,
        detail: `${details.detail}${originSuffix}`,
        amount: details.amount,
        rawMission: m,
        cycleOrigin: m._cycleOrigin,
      });
    }
  });

  // Lançamento consolidado de saldo não quitado do mês anterior (quando > 0)
  if (carryoverInfo.unpaidPrevMonthAmount > 0) {
    entries.push({
      id: `carryover-${carryoverInfo.sourceMonthKey}`,
      date: `${monthKey}-06`,
      type: 'credit',
      category: 'carryover',
      categoryLabel: 'Saldo Mês Anterior',
      badgeColor: '#fb923c',
      missionCode: `SALDO ${carryoverInfo.sourceMonthKey}`,
      title: `Saldo não quitado de ${carryoverInfo.sourceMonthLabel}`,
      detail: `Horas extras, diárias e cachês pendentes após fechamento do dia 05 (já deduzidos eventuais vales de ${carryoverInfo.sourceMonthLabel})`,
      amount: carryoverInfo.unpaidPrevMonthAmount,
      carryoverMeta: carryoverInfo,
    });
  }

  const advancesList = Array.isArray(advances) ? advances : [];
  advancesList.forEach((adv) => {
    entries.push({
      id: `adv-${adv.id}`,
      date: adv.date,
      type: 'debit',
      category: 'advance',
      categoryLabel: 'Vale / Adiantamento',
      badgeColor: '#f43f5e',
      missionCode: `VALE #${String(adv.id).slice(-4)}`,
      title: adv.reason || adv.description || 'Adiantamento salarial concedido',
      detail: `Forma: ${adv.paymentMethod || adv.payment_method || 'PIX'} • Concedido pela Diretoria`,
      amount: Number(adv.amount) || 0,
      receiptUrl: adv.receiptUrl || adv.receipt_url || null,
      rawAdvance: adv,
    });
  });

  entries.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const closure = mergedClosuresByMonth?.[monthKey]?.[member.id] || null;
  const cycleStatus = getFinancialCycleStatus(monthKey, referenceNow);
  const autoSettledNov = isAutoSettledNov2026(closure);
  const currentMonthGross = Number((totalHoursVal + totalDaysVal + totalCustomVal + totalReimbursementsVal).toFixed(2));
  const previousBalanceAmount = carryoverInfo.totalCarryoverAmount;
  const grossTotal = Number((currentMonthGross + previousBalanceAmount).toFixed(2));
  const totalAdvancesVal = Number(
    advancesList.reduce((acc, a) => acc + (Number(a.amount) || 0), 0).toFixed(2)
  );
  const netTotal = Number((grossTotal - totalAdvancesVal).toFixed(2));

  const rawIsPaidStatus = autoSettledNov ? (netTotal > 0.01) : (closure?.status === 'Pago');
  const paidAmount = autoSettledNov
    ? (netTotal > 0.01 ? netTotal : 0)
    : Number(closure?.paidAmount || 0);
  const payments = Array.isArray(closure?.payments) ? closure.payments : [];

  // Regra Oficial do Ciclo Dia 05:
  // Enquanto o ciclo estiver EM ANDAMENTO (antes do dia 05 do mês seguinte: cycleStatus.isCycleOpen === true),
  // o mês NÃO está encerrado/quitado — qualquer pagamento antecipado abate apenas `paidAmount` como parcial!
  const rawRemaining = Number((netTotal - paidAmount).toFixed(2));
  const hasNewBalanceAfterPayment = rawIsPaidStatus && paidAmount > 0 && rawRemaining > 0.01;

  const isPaid = !cycleStatus.isCycleOpen && rawIsPaidStatus && !hasNewBalanceAfterPayment;
  const isPartial = !isPaid && (closure?.status === 'Parcial' || paidAmount > 0);
  const remainingBalance = isPaid ? 0 : rawRemaining;
  const resolvedPaidDisplay = isPaid && paidAmount > 0 ? paidAmount : netTotal;

  return {
    summary: {
      totalHours: Number(totalHours.toFixed(1)),
      totalHoursVal: Number(totalHoursVal.toFixed(2)),
      totalDays,
      totalDaysVal: Number(totalDaysVal.toFixed(2)),
      totalCustomCount,
      totalCustomVal: Number(totalCustomVal.toFixed(2)),
      totalReimbursementsCount,
      totalReimbursementsVal: Number(totalReimbursementsVal.toFixed(2)),
      currentMonthGross,
      previousBalanceAmount,
      unpaidPrevMonthAmount: carryoverInfo.unpaidPrevMonthAmount,
      postClosureDay5Amount: carryoverInfo.postClosureDay5Amount,
      previousBalanceLabel: carryoverInfo.sourceMonthLabel,
      previousBalanceMonthKey: carryoverInfo.sourceMonthKey,
      previousBalanceDetail: carryoverInfo.detailLabel,
      pendingWindowPrevMonth: carryoverInfo.pendingWindowPrevMonth,
      hasCarryover: carryoverInfo.hasCarryover,
      prevMonthNetTotal: carryoverInfo.prevMonthNetTotal,
      prevMonthPaidAmount: carryoverInfo.prevMonthPaidAmount,
      prevMonthIsPaid: carryoverInfo.prevMonthIsPaid,
      prevMonthClearedAt: carryoverInfo.prevMonthClearedAt,
      cycleStatus,
      isCycleOpen: cycleStatus.isCycleOpen,
      isClosingToday: cycleStatus.isClosingToday,
      isCycleClosed: cycleStatus.isCycleClosed,
      grossTotal,
      totalAdvancesVal,
      advancesCount: advancesList.length,
      advances: advancesList,
      netTotal,
      paidAmount,
      remainingBalance,
      payments,
      isPartial,
      total: isPaid ? resolvedPaidDisplay : remainingBalance,
      isPaid,
      clearedAt: isPaid ? (closure?.clearedAt || closure?.paidAt || null) : null,
      settledInNextMonth: isClosureCarriedOverTo(closure, shiftFinancialMonthKey(monthKey, 1)),
    },
    entries,
    cycleMissions,
  };
}
