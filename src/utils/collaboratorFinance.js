import {
  calculateEventOnlyOffHours,
  isMissionEligibleForPayout,
  isMemberEligibleForExtraHours,
  calculateExtraHoursRemuneration,
  isTotemOutsideBusinessHours
} from './workHours';
import { getMissionCode } from './geo';

function formatBRL(val) {
  return (Number(val) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function getDefaultFinancialMonthKey() {
  const d = new Date();
  const target = d.getDate() <= 5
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
    const nextDate = new Date(y, m, 5);
    const monthNames = [
      'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
      'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
    ];
    return `Dia 05 de ${monthNames[nextDate.getMonth()]} de ${nextDate.getFullYear()}`;
  } catch {
    return 'Dia 05 do próximo mês';
  }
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
 * Calcula resumo financeiro e lançamentos (horas extras, diárias, cachês e vales) do mês.
 */
export function computeCollaboratorFinancialData(member, missions = [], monthKey = '', closures = {}, advances = []) {
  if (!member) {
    return {
      summary: {
        totalHours: 0,
        totalHoursVal: 0,
        totalDays: 0,
        totalDaysVal: 0,
        totalCustomCount: 0,
        totalCustomVal: 0,
        grossTotal: 0,
        totalAdvancesVal: 0,
        advancesCount: 0,
        advances: [],
        netTotal: 0,
        total: 0,
        isPaid: false,
        clearedAt: null
      },
      entries: []
    };
  }

  const memberMissions = filterMemberMissions(member, missions);
  const monthMissions = memberMissions.filter((m) => (m.date || '').startsWith(monthKey));

  const hourlyRate = Number(member.hourlyRate ?? member.hourly_rate ?? 50);
  const dailyRate = Number(member.dailyRate ?? member.daily_rate ?? 200);

  let totalHours = 0;
  let totalHoursVal = 0;
  let totalDays = 0;
  let totalDaysVal = 0;
  let totalCustomCount = 0;
  let totalCustomVal = 0;
  const entries = [];

  monthMissions.forEach((m) => {
    if (!isMissionEligibleForPayout(m)) return;

    const isMDay = Boolean(m.isMultiDay || (m.endDate && m.endDate !== m.date));
    const isTotem = (m.description || '').toUpperCase().includes('TOTEM');
    const isTotemOffHours = isTotem ? isTotemOutsideBusinessHours(m) : false;
    const rawCustomRate =
      m.customRates &&
      m.customRates[member.id] !== undefined &&
      m.customRates[member.id] !== null &&
      m.customRates[member.id] !== ''
        ? Number(m.customRates[member.id])
        : null;
    const customRate = isTotem
      ? (isTotemOffHours ? (rawCustomRate !== null && rawCustomRate > 0 ? rawCustomRate : 200) : 0)
      : rawCustomRate;

    const memberMode = isTotem
      ? 'custom'
      : (m.memberRemunerationTypes && m.memberRemunerationTypes[member.id]) ||
        m.remunerationType ||
        (isMDay ? 'daily' : 'off_hours');

    if (memberMode === 'custom') {
      const val = customRate !== null ? customRate : 0;
      totalCustomCount += 1;
      totalCustomVal += val;
      entries.push({
        id: `m-custom-${m.id}`,
        date: m.date,
        type: 'credit',
        category: 'custom',
        categoryLabel: isTotem ? (isTotemOffHours ? 'Totem (Fora Exped.)' : 'Totem (Expediente)') : 'Cachê / Fixo',
        badgeColor: '#a855f7',
        missionCode: getMissionCode(m),
        title: m.title || m.description || 'Serviço com Remuneração Personalizada',
        detail: isTotem
          ? (isTotemOffHours
              ? 'Totem fora do expediente comercial (adicional R$ 200,00)'
              : 'Totem em expediente comercial — sem adicional de R$ 200,00')
          : 'Valor fixo acordado individualmente',
        amount: val,
        rawMission: m
      });
    } else if (memberMode === 'daily') {
      const { isAssignedEditor, isFieldCrew } = isFieldCrewInMission(member, m);
      if (!(isAssignedEditor && !isFieldCrew)) {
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
        totalDays += days;
        totalDaysVal += val;
        entries.push({
          id: `m-daily-${m.id}`,
          date: m.date,
          type: 'credit',
          category: 'daily',
          categoryLabel: 'Diária',
          badgeColor: '#06b6d4',
          missionCode: getMissionCode(m),
          title: m.title || m.description || 'Diária Operacional',
          detail: `${days} ${days > 1 ? 'diárias' : 'diária'} @ ${formatBRL(rate)}/dia`,
          amount: val,
          rawMission: m
        });
      }
    } else if (isMemberEligibleForExtraHours(member, m)) {
      const offHoursInfo = calculateEventOnlyOffHours(m);
      const approvedExtra = Number(m.extraHoursApproved) || 0;
      const offHoursTotal = (offHoursInfo.offHours || 0) + approvedExtra;
      totalHours += offHoursTotal;
      if (offHoursTotal > 0) {
        const rate = customRate !== null ? customRate : hourlyRate;
        const remun = calculateExtraHoursRemuneration(offHoursTotal, rate);
        totalHoursVal += remun.amount;
        entries.push({
          id: `m-hours-${m.id}`,
          date: m.date,
          type: 'credit',
          category: 'hours',
          categoryLabel: 'Horas Extras',
          badgeColor: '#f59e0b',
          missionCode: getMissionCode(m),
          title: m.title || m.description || 'Atuação Fora do Expediente',
          detail: `${offHoursTotal.toFixed(1)}h extras @ ${formatBRL(rate)}/hora extra`,
          amount: remun.amount,
          rawMission: m
        });
      }
    }
  });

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
      rawAdvance: adv
    });
  });

  entries.sort((a, b) => (b.date || '').localeCompare(a.date || ''));

  const closure = closures?.[member.id] || null;
  const isPaid = closure?.status === 'Pago';
  const grossTotal = Number((totalHoursVal + totalDaysVal + totalCustomVal).toFixed(2));
  const totalAdvancesVal = Number(
    advancesList.reduce((acc, a) => acc + (Number(a.amount) || 0), 0).toFixed(2)
  );
  const netTotal = Number(Math.max(0, grossTotal - totalAdvancesVal).toFixed(2));

  return {
    summary: {
      totalHours: Number(totalHours.toFixed(1)),
      totalHoursVal: Number(totalHoursVal.toFixed(2)),
      totalDays,
      totalDaysVal: Number(totalDaysVal.toFixed(2)),
      totalCustomCount,
      totalCustomVal: Number(totalCustomVal.toFixed(2)),
      grossTotal,
      totalAdvancesVal,
      advancesCount: advancesList.length,
      advances: advancesList,
      netTotal,
      total: isPaid ? grossTotal : netTotal,
      isPaid,
      clearedAt: closure?.clearedAt || null
    },
    entries
  };
}
