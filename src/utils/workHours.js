/**
 * Utilitário de Cálculo de Horário Comercial vs. Banco de Horas (Horas Extras)
 * 
 * Regras do MegaGestão:
 * - Até 31/12/2026 (Regra anterior 44h/sem):
 *   - Segunda a Sexta: 08:00 às 18:00 (almoço 12h–14h)
 *   - Sábado: 08:00 às 12:00 (4 horas)
 *   - Domingo: 100% fora do expediente
 * 
 * - A partir de 01/01/2027 (EC nº 141/2026 — Escala 5x2 / 2 dias de repouso semanal remunerado):
 *   - Segunda a Sexta: 08:00 às 18:00 (almoço 12h–14h)
 *   - Sábado: 100% fora do expediente (repouso semanal)
 *   - Domingo: 100% fora do expediente (repouso semanal)
 * 
 * - Benefício Exclusivo MegaFilmes (Domingos a partir de 11/12/2026):
 *   - Por padrão, missões no domingo contabilizam +1h de antecedência e +1h de pós-evento
 *     (ex.: evento 10:00–12:00 conta de 09:00 às 13:00 = 4h extras).
 *   - Nos demais dias permanece estritamente início do evento até final do evento.
 */

export const EC_141_2026_START_DATE = '2027-01-01';
export const SUNDAY_MEGAFILMES_BONUS_START_DATE = '2026-12-11';

export function isEc141Scale5x2Date(dateStr) {
  if (!dateStr) return false;
  return String(dateStr).slice(0, 10) >= EC_141_2026_START_DATE;
}

export function getDayOfWeekFromIso(dateStr) {
  if (!dateStr) return -1;
  const parts = String(dateStr).slice(0, 10).split('-').map(Number);
  if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) return -1;
  return new Date(parts[0], parts[1] - 1, parts[2], 12, 0, 0).getDay();
}

export function isSundayBenefitEligibleDate(dateStr) {
  if (!dateStr) return false;
  const iso = String(dateStr).slice(0, 10);
  if (iso < SUNDAY_MEGAFILMES_BONUS_START_DATE) return false;
  return getDayOfWeekFromIso(iso) === 0;
}

export function shiftTimeStringMinutes(timeStr, deltaMin) {
  if (!timeStr || !String(timeStr).includes(':')) return timeStr;
  const [h, m] = String(timeStr).split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return timeStr;
  const clamped = Math.max(0, Math.min(23 * 60 + 59, h * 60 + m + deltaMin));
  return `${String(Math.floor(clamped / 60)).padStart(2, '0')}:${String(clamped % 60).padStart(2, '0')}`;
}

/**
 * Resolve com precisão os horários de início e fim do evento no local,
 * desconsiderando o percurso de ida e volta da base.
 *
 * Regra MegaFilmes:
 * "Quero pagar apenas horário de início e fim do evento, não quero que seja
 * contabilizado o deslocamento da base até o evento e nem do evento até a base,
 * apenas o horário do evento."
 */
export function resolveEventTimes(data) {
  if (!data) return { startTime: null, endTime: null };

  // 1. Início do evento:
  // Prioridade: eventStartTime -> arrivalTimeEstimated -> departureTime
  const startTime = data.eventStartTime || data.arrivalTimeEstimated || data.departureTime || null;

  // 2. Término do evento:
  // Prioridade: actualEventEndTime (homologado via GPS/Admin) -> eventEndTime -> dedução subtraindo viagem de volta
  // Proteção contra anomalia de GPS pré-evento (ex: actualEventEndTime 08:47 < startTime 09:00 em missão diurna)
  let endTime = data.actualEventEndTime || data.eventEndTime || null;
  if (
    data.actualEventEndTime &&
    startTime &&
    String(startTime).includes(':') &&
    String(data.actualEventEndTime).includes(':')
  ) {
    const [sh, sm] = String(startTime).split(':').map(Number);
    const [ah, am] = String(data.actualEventEndTime).split(':').map(Number);
    const startMin = sh * 60 + sm;
    const actualMin = ah * 60 + am;
    const plannedRef = data.plannedEventEndTime || data.eventEndTime || null;
    let isPlannedOvernight = false;
    if (plannedRef && String(plannedRef).includes(':')) {
      const [ph, pm] = String(plannedRef).split(':').map(Number);
      isPlannedOvernight = (ph * 60 + pm) < startMin;
    }
    if (!isPlannedOvernight && actualMin < startMin) {
      endTime = data.plannedEventEndTime || (data.eventEndTime !== data.actualEventEndTime ? data.eventEndTime : null);
    }
  }
  if (!endTime && data.returnTimeEstimated) {
    const returnTime = data.returnTimeEstimated;
    const oneWayMin = Number(data.drivingDurationMinutes) || (Number(data.roundTripDurationMinutes) ? Math.round(Number(data.roundTripDurationMinutes) / 2) : 0);
    if (oneWayMin > 0 && String(returnTime).includes(':')) {
      const [rh, rm] = String(returnTime).split(':').map(Number);
      const retTotalMin = rh * 60 + rm;
      const endTotalMin = retTotalMin - oneWayMin;
      if (endTotalMin >= 0) {
        const eh = Math.floor(endTotalMin / 60);
        const em = endTotalMin % 60;
        endTime = `${String(eh).padStart(2, '0')}:${String(em).padStart(2, '0')}`;
      } else {
        endTime = returnTime;
      }
    } else {
      endTime = returnTime;
    }
  }

  return { startTime, endTime };
}

/**
 * Calcula as horas extras (fora do expediente) EXCLUSIVAMENTE sobre o período do evento
 * (Início do Evento até Fim do Evento), EXCLUINDO totalmente o deslocamento de ida/volta à base.
 */
export function calculateEventOnlyOffHours(missionOrData) {
  if (!missionOrData) {
    return {
      totalMinutes: 0,
      totalHours: 0,
      inHoursMinutes: 0,
      inHours: 0,
      offHoursMinutes: 0,
      offHours: 0,
      lunchOffHoursMinutes: 0,
      lunchOffHours: 0,
      hasLunchOffHours: false,
      breakMinutes: 0,
      breakHours: 0,
      isOffHours: false,
      offHoursSegments: [],
    };
  }

  const { startTime, endTime } = resolveEventTimes(missionOrData);
  const startDateStr = missionOrData.date;
  const endDateStr = missionOrData.endDate || missionOrData.date;
  const isMultiDay = Boolean(missionOrData.isMultiDay || (missionOrData.endDate && missionOrData.endDate !== missionOrData.date));

  let effectiveLunchOption = missionOrData.lunchBreakOption;
  let effectiveHasLunchBreak = missionOrData.hasLunchBreak;

  // Regra Oficial MegaFilmes para Missões em Campo (atuais, futuras e finalizadas):
  // Se não foi explicitamente marcado que a equipe teve pausa livre de almoço ('with_break' ou hasLunchBreak === true),
  // as missões de campo são contínuas ('no_break'). Quando a missão cruzar o intervalo comercial das 12h às 14h,
  // esse período é automaticamente contabilizado como HORAS EXTRAS para a equipe de campo!
  if (effectiveLunchOption !== 'with_break' && effectiveHasLunchBreak !== true) {
    effectiveLunchOption = 'no_break';
    effectiveHasLunchBreak = false;
  }

  // Benefício Exclusivo MegaFilmes (Domingo): +1h de antecedência e +1h de pós-evento por padrão
  // Ex.: evento no domingo das 10:00 às 12:00 → contabiliza das 09:00 às 13:00 (4h extras).
  const applySundayBonus = Boolean(
    !isMultiDay &&
    startTime &&
    endTime &&
    isSundayBenefitEligibleDate(startDateStr)
  );

  const countedStartTime = applySundayBonus ? shiftTimeStringMinutes(startTime, -60) : startTime;
  const countedEndTime = applySundayBonus ? shiftTimeStringMinutes(endTime, 60) : endTime;

  const baseResult = calculateMissionOffHours(startDateStr, countedStartTime, endDateStr, countedEndTime, isMultiDay, {
    hasLunchBreak: effectiveHasLunchBreak,
    lunchBreakOption: effectiveLunchOption,
  });

  const isEc141 = isEc141Scale5x2Date(startDateStr);
  const isSaturday5x2 = Boolean(isEc141 && getDayOfWeekFromIso(startDateStr) === 6);

  if (applySundayBonus && baseResult.offHoursMinutes > 0) {
    const rawEventRes = calculateMissionOffHours(startDateStr, startTime, endDateStr, endTime, isMultiDay, {
      hasLunchBreak: effectiveHasLunchBreak,
      lunchBreakOption: effectiveLunchOption,
    });
    const bonusMin = Math.max(0, baseResult.offHoursMinutes - rawEventRes.offHoursMinutes);
    const bonusHours = Number((bonusMin / 60).toFixed(1));
    const segments = Array.isArray(baseResult.offHoursSegments) ? [...baseResult.offHoursSegments] : [];
    if (bonusHours > 0) {
      segments.push({
        label: `🎁 Benefício Domingo MegaFilmes (+1h pré +1h pós: ${countedStartTime}–${countedEndTime})`,
        hours: bonusHours,
        minutes: bonusMin,
        type: 'sunday_bonus',
      });
    }
    return {
      ...baseResult,
      offHoursSegments: segments,
      hasSundayBonus: true,
      sundayBonusHours: bonusHours,
      sundayEventStart: startTime,
      sundayEventEnd: endTime,
      sundayCountedStart: countedStartTime,
      sundayCountedEnd: countedEndTime,
      isEc141Scale5x2: isEc141,
      isSaturday5x2,
    };
  }

  return {
    ...baseResult,
    hasSundayBonus: false,
    sundayBonusHours: 0,
    sundayEventStart: startTime,
    sundayEventEnd: endTime,
    sundayCountedStart: startTime,
    sundayCountedEnd: endTime,
    isEc141Scale5x2: isEc141,
    isSaturday5x2,
  };
}

/**
 * Regra Oficial MegaFilmes para Pauta TOTEM Fotográfico:
 * O cachê adicional de R$ 200,00 aplica-se SOMENTE quando a missão ocorre fora do expediente comercial.
 * Se a missão de Totem ocorrer 100% dentro do expediente comercial, o valor correspondente é R$ 0,00.
 */
export function isTotemOutsideBusinessHours(missionOrData) {
  if (!missionOrData) return false;
  const off = calculateEventOnlyOffHours(missionOrData);
  return Boolean(off?.isOffHours && (off.offHours || 0) > 0);
}

export function resolveTotemMemberRate(missionOrData, memberId) {
  const isOutside = isTotemOutsideBusinessHours(missionOrData);
  if (!isOutside) {
    return 0;
  }
  const raw =
    missionOrData?.customRates &&
      memberId !== undefined &&
      missionOrData.customRates[memberId] !== undefined &&
      missionOrData.customRates[memberId] !== null &&
      missionOrData.customRates[memberId] !== ''
      ? Number(missionOrData.customRates[memberId])
      : null;
  return raw !== null ? raw : 200;
}

/**
 * Normaliza nome de função e identifica se corresponde à operação de Totem Fotográfico.
 */
export function isTotemRoleName(roleStr) {
  if (!roleStr) return false;
  const clean = String(roleStr)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  return clean.includes('totem') || clean.includes('toten');
}

/**
 * Verifica se um colaborador específico possui a função de Operador de Totem
 * atribuída explicitamente no campo `memberRoles` da missão.
 */
export function memberHasTotemRoleInMission(missionOrData, memberOrId) {
  if (!missionOrData) return false;
  const memberId = typeof memberOrId === 'object' ? memberOrId?.id : memberOrId;
  if (memberId === undefined || memberId === null || memberId === '') return false;
  const raw =
    missionOrData?.memberRoles?.[memberId] ??
    missionOrData?.memberRoles?.[String(memberId)];
  if (!raw) return false;

  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(',').map((s) => s.trim()).filter(Boolean)
      : [];

  return list.some((r) => isTotemRoleName(r));
}

/**
 * Identifica se a missão é uma pauta exclusiva (standalone) de TOTEM Fotográfico.
 * Mantém retrocompatibilidade com missões antigas de Totem que não possuam outra função em `memberRoles`.
 */
export function isStandaloneTotemMission(missionOrData) {
  if (!missionOrData) return false;
  const descUpper = String(missionOrData?.description || '').trim().toUpperCase();
  if (!descUpper.includes('TOTEM')) return false;
  if (descUpper.startsWith('TOTEM')) return true;

  const rolesMap = missionOrData?.memberRoles;
  if (rolesMap && typeof rolesMap === 'object') {
    const hasNonTotemRole = Object.values(rolesMap).some((val) => {
      const list = Array.isArray(val)
        ? val
        : typeof val === 'string'
          ? val.split(',').map((s) => s.trim()).filter(Boolean)
          : [];
      return list.some((r) => !isTotemRoleName(r));
    });
    if (hasNonTotemRole) return false;
  }

  return true;
}

/**
 * Retorna true quando este colaborador específico atua com Totem na missão:
 * - Pauta standalone de TOTEM Fotográfico, OU
 * - Colaborador marcado com a função Operador de Totem em uma missão mesclada.
 */
export function isMemberTotemInMission(missionOrData, memberOrId) {
  if (!missionOrData) return false;
  if (isStandaloneTotemMission(missionOrData)) return true;
  return memberHasTotemRoleInMission(missionOrData, memberOrId);
}

/**
 * Retorna true quando a missão envolve Totem Fotográfico (pauta standalone ou mesclada).
 */
export function missionHasAnyTotem(missionOrData) {
  if (!missionOrData) return false;
  if (isStandaloneTotemMission(missionOrData)) return true;
  if (String(missionOrData?.description || '').toUpperCase().includes('TOTEM')) return true;
  const rolesMap = missionOrData?.memberRoles;
  if (rolesMap && typeof rolesMap === 'object') {
    return Object.values(rolesMap).some((val) => {
      const list = Array.isArray(val)
        ? val
        : typeof val === 'string'
          ? val.split(',').map((s) => s.trim()).filter(Boolean)
          : [];
      return list.some((r) => isTotemRoleName(r));
    });
  }
  return false;
}

/**
 * Regra Oficial MegaFilmes para Pauta Plataforma 360º (segue a mesma política do Totem):
 * Adicional de R$ 200,00 aplica-se SOMENTE quando a missão ocorre fora do expediente comercial.
 */
export function resolvePlataforma360MemberRate(missionOrData, memberId) {
  return resolveTotemMemberRate(missionOrData, memberId);
}

/**
 * Normaliza nome de função e identifica se corresponde à operação de Plataforma 360º.
 */
export function isPlataforma360RoleName(roleStr) {
  if (!roleStr) return false;
  const clean = String(roleStr)
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
  return clean.includes('plataforma') || clean.includes('360');
}

/**
 * Verifica se um colaborador específico possui a função de Operador de Plataforma 360º
 * atribuída explicitamente no campo `memberRoles` da missão.
 */
export function memberHasPlataforma360RoleInMission(missionOrData, memberOrId) {
  if (!missionOrData) return false;
  const memberId = typeof memberOrId === 'object' ? memberOrId?.id : memberOrId;
  if (memberId === undefined || memberId === null || memberId === '') return false;
  const raw =
    missionOrData?.memberRoles?.[memberId] ??
    missionOrData?.memberRoles?.[String(memberId)];
  if (!raw) return false;

  const list = Array.isArray(raw)
    ? raw
    : typeof raw === 'string'
      ? raw.split(',').map((s) => s.trim()).filter(Boolean)
      : [];

  return list.some((r) => isPlataforma360RoleName(r));
}

/**
 * Identifica se a missão é uma pauta exclusiva (standalone) de Plataforma 360º.
 */
export function isStandalonePlataforma360Mission(missionOrData) {
  if (!missionOrData) return false;
  const descUpper = String(missionOrData?.description || '').trim().toUpperCase();
  const hasDesc360 = descUpper.includes('PLATAFORMA 360') || descUpper.includes('PLATAFORMA360');
  if (!hasDesc360) return false;
  if (descUpper.startsWith('PLATAFORMA 360') || descUpper.startsWith('PLATAFORMA360')) return true;

  const rolesMap = missionOrData?.memberRoles;
  if (rolesMap && typeof rolesMap === 'object') {
    const hasNonP360Role = Object.values(rolesMap).some((val) => {
      const list = Array.isArray(val)
        ? val
        : typeof val === 'string'
          ? val.split(',').map((s) => s.trim()).filter(Boolean)
          : [];
      return list.some((r) => !isPlataforma360RoleName(r));
    });
    if (hasNonP360Role) return false;
  }

  return true;
}

/**
 * Retorna true quando este colaborador específico atua com Plataforma 360º na missão:
 * - Pauta standalone de Plataforma 360º, OU
 * - Colaborador marcado com a função Operador de Plataforma 360º em uma missão mesclada.
 */
export function isMemberPlataforma360InMission(missionOrData, memberOrId) {
  if (!missionOrData) return false;
  if (isStandalonePlataforma360Mission(missionOrData)) return true;
  return memberHasPlataforma360RoleInMission(missionOrData, memberOrId);
}

/**
 * Retorna true quando a missão envolve Plataforma 360º (pauta standalone ou mesclada).
 */
export function missionHasAnyPlataforma360(missionOrData) {
  if (!missionOrData) return false;
  if (isStandalonePlataforma360Mission(missionOrData)) return true;
  const descUpper = String(missionOrData?.description || '').toUpperCase();
  if (descUpper.includes('PLATAFORMA 360') || descUpper.includes('PLATAFORMA360')) return true;
  const rolesMap = missionOrData?.memberRoles;
  if (rolesMap && typeof rolesMap === 'object') {
    return Object.values(rolesMap).some((val) => {
      const list = Array.isArray(val)
        ? val
        : typeof val === 'string'
          ? val.split(',').map((s) => s.trim()).filter(Boolean)
          : [];
      return list.some((r) => isPlataforma360RoleName(r));
    });
  }
  return false;
}

/**
 * Helpers unificados para equipamentos de eventos (Totem Fotográfico e Plataforma 360º)
 */
export function isEventEquipmentRoleName(roleStr) {
  return isTotemRoleName(roleStr) || isPlataforma360RoleName(roleStr);
}

export function isMemberEventEquipmentInMission(missionOrData, memberOrId) {
  return isMemberTotemInMission(missionOrData, memberOrId) || isMemberPlataforma360InMission(missionOrData, memberOrId);
}

export function getMemberEventEquipmentType(missionOrData, memberOrId) {
  const hasTotem = isMemberTotemInMission(missionOrData, memberOrId);
  const hasP360 = isMemberPlataforma360InMission(missionOrData, memberOrId);
  if (hasTotem && hasP360) return 'both';
  if (hasTotem) return 'totem';
  if (hasP360) return 'plataforma360';
  return null;
}

/**
 * Determina se a missão já teve sua parte de campo/evento encerrada e equipe retornada à base,
 * estando 100% elegível para contabilização e pagamento de horas extras e diárias.
 *
 * Regra do Diretor:
 * "Sei que as missões que tem pós-produção não finalizam até os editores entregarem o material,
 * mas devemos contabilizar as horas extras do colaborador sem que isso dependa do final da missão,
 * sem que dependa do editor entregar o material. Quero que as horas extras sejam pagas assim que o evento terminar."
 */
export function isMissionEligibleForPayout(mission, referenceNow = new Date()) {
  if (!mission) return false;
  const status = String(mission.missionStatus || 'Agendada').trim().toLowerCase();

  // Missões canceladas nunca geram remuneração
  if (status === 'cancelada' || status === 'cancelado') return false;

  // Se já está Finalizada ou Concluída
  if (status === 'finalizada' || status === 'finalizado' || status === 'concluída' || status === 'concluida') return true;

  // Se está 'Pendente' (status onde o campo já foi realizado e aguarda edição/aprovação de vídeo)
  if (status === 'pendente') return true;

  // Se o retorno da missão ou o evento já aconteceu no tempo
  const dateStr = mission.endDate || mission.date;
  const timeStr = mission.returnTimeEstimated || mission.eventEndTime || mission.arrivalTimeEstimated || '23:59';
  if (dateStr) {
    try {
      const [y, m, d] = String(dateStr).split('-').map(Number);
      const [h, min] = String(timeStr).split(':').map(Number);
      const missionEnd = new Date(y, m - 1, d, h || 0, min || 0, 0, 0);
      if (missionEnd <= referenceNow) {
        return true;
      }
    } catch (e) { }
  }

  return false;
}

/**
 * Verifica se um colaborador é elegível para receber horas extras em uma missão.
 *
 * REGRA OFICIAL MEGAFILMES:
 * "Os editores que ficam na pós-produção não devem receber horas extras."
 *
 * Horas extras fora do expediente são devidas estritamente à equipe operacional
 * que atuou presencialmente em campo no local do evento (membros de campo e condutores).
 * Quem participou exclusivamente na pós-produção/edição não recebe horas extras.
 */
export function isMemberEligibleForExtraHours(member, mission) {
  if (!member || !mission) return false;
  const memIdStr = String(member.id);
  const memNameNorm = String(member.name || '').trim().toLowerCase();

  // Caso específico missão #202611144 (Fotos SESI Terceirão):
  // Diretriz expressa da Diretoria: Mateus Henrique é estritamente editor da pós-produção e não foi a campo.
  // Editores de pós-produção não recebem horas extras.
  const codeClean = String(mission.code || '');
  const idClean = String(mission.id || '');
  const descClean = String(mission.description || '').toLowerCase();
  const isSesi202611144 =
    codeClean.includes('202611144') ||
    idClean.includes('202611144') ||
    (descClean.includes('sesi') && descClean.includes('terceir'));
  if (isSesi202611144 && memNameNorm.includes('mateus')) {
    return false;
  }

  // 1. Checa se o colaborador é editor designado da missão (pós-produção)
  const editorIds = Array.isArray(mission.editorIds) ? mission.editorIds.map(String) : [];
  const inEditorIds = editorIds.includes(memIdStr) || (mission.editorId && String(mission.editorId) === memIdStr);
  const inEditorDisplay = mission.editorNamesDisplay && mission.editorNamesDisplay.trim().toLowerCase().includes(memNameNorm);
  const inEditorName = mission.editorName && String(mission.editorName).trim().toLowerCase().includes(memNameNorm);
  const inEditorsDelivery = Boolean(
    mission.editorsDelivery &&
    (mission.editorsDelivery[memIdStr] ||
      mission.editorsDelivery[member.name] ||
      (memNameNorm && Object.keys(mission.editorsDelivery).some((k) => k.toLowerCase().includes(memNameNorm))))
  );
  const isAssignedEditor = inEditorIds || inEditorDisplay || inEditorName || inEditorsDelivery;

  // 2. Checa se o colaborador foi condutor/motorista em campo
  const allocations = Array.isArray(mission.vehicleAllocations) ? mission.vehicleAllocations : [];
  const isDriver = allocations.some(
    (a) => (a.driverId && String(a.driverId) === memIdStr) ||
      (a.driverName && String(a.driverName).trim().toLowerCase() === memNameNorm)
  ) || (mission.driverId && String(mission.driverId) === memIdStr) ||
    (mission.driverName && String(mission.driverName).trim().toLowerCase() === memNameNorm);

  // 3. Checa funções explícitas atribuídas no evento de campo
  const explicitRoles = mission.memberRoles?.[member.id] || mission.memberRoles?.[memIdStr];
  const roleArray = Array.isArray(explicitRoles) ? explicitRoles : (typeof explicitRoles === 'string' && explicitRoles.trim() ? [explicitRoles] : []);

  const hasFieldRole = roleArray.some((r) => {
    const rNorm = String(r).trim().toLowerCase();
    return !rNorm.includes('editor') && !rNorm.includes('pós-produção') && !rNorm.includes('pos-producao') && !rNorm.includes('designer');
  });

  const isOnlyEditorRole = roleArray.length > 0 && !hasFieldRole;

  // 4. Checa se esteve escalado na equipe presencial de campo
  const teamIds = Array.isArray(mission.teamIds) ? mission.teamIds.map(String) : [];
  const inTeamIds = teamIds.includes(memIdStr);
  const inTeamMembers = Array.isArray(mission.teamMembers) &&
    mission.teamMembers.some((tm) => String(tm.id) === memIdStr || String(tm.name || '').trim().toLowerCase() === memNameNorm);
  const inTeamField = Array.isArray(mission.team) &&
    mission.team.some((t) => String(t) === memIdStr || String(t).trim().toLowerCase() === memNameNorm);

  const isFieldCrew = Boolean(isDriver || inTeamIds || inTeamMembers || inTeamField || hasFieldRole);

  // REGRA OFICIAL MEGAFILMES:
  // "Os editores que ficam na pós-produção na base não devem receber horas extras."
  // Se o colaborador foi presencialmente a campo (escalado na equipe de campo como fotógrafo, cinegrafista, operador, motorista):
  // Ele RECEBE as horas extras geradas pela sua atuação presencial fora do expediente normal!
  // O fato de também realizar a edição ou entrega das fotos/vídeos na base em horário de expediente NÃO cancela suas horas extras de campo.
  if (isFieldCrew && !isOnlyEditorRole) {
    return true;
  }

  // Se o colaborador atuou APENAS como editor de pós-produção (sem ter ido a campo presencialmente), NÃO recebe horas extras de campo:
  if (isAssignedEditor || isOnlyEditorRole) {
    return false;
  }

  return false;
}

/**
 * Calcula os minutos totais, minutos em expediente e minutos fora do expediente (banco de horas)
 * entre dois horários em determinada(s) data(s).
 */
export function calculateMissionOffHours(
  startDateStr,
  departureTime,
  endDateStr,
  returnTime,
  isMultiDay = false,
  options = {}
) {
  let effectiveMultiDay = isMultiDay;
  let effectiveOptions = options;
  if (typeof isMultiDay === 'object' && isMultiDay !== null) {
    effectiveOptions = isMultiDay;
    effectiveMultiDay = Boolean(effectiveOptions.isMultiDay);
  }

  if (!startDateStr || !departureTime || !returnTime) {
    return {
      totalMinutes: 0,
      totalHours: 0,
      inHoursMinutes: 0,
      inHours: 0,
      offHoursMinutes: 0,
      offHours: 0,
      lunchOffHoursMinutes: 0,
      lunchOffHours: 0,
      hasLunchOffHours: false,
      breakMinutes: 0,
      breakHours: 0,
      isOffHours: false,
      offHoursSegments: [],
    };
  }

  const effectiveEndDateStr = (effectiveMultiDay && endDateStr) ? endDateStr : startDateStr;

  const [y1, m1, d1] = String(startDateStr).split('-').map(Number);
  const [h1, min1] = String(departureTime).split(':').map(Number);

  const [y2, m2, d2] = String(effectiveEndDateStr).split('-').map(Number);
  const [h2, min2] = String(returnTime).split(':').map(Number);

  if (!y1 || !m1 || !d1 || isNaN(h1) || isNaN(min1) || !y2 || !m2 || !d2 || isNaN(h2) || isNaN(min2)) {
    return {
      totalMinutes: 0,
      totalHours: 0,
      inHoursMinutes: 0,
      inHours: 0,
      offHoursMinutes: 0,
      offHours: 0,
      lunchOffHoursMinutes: 0,
      lunchOffHours: 0,
      hasLunchOffHours: false,
      breakMinutes: 0,
      breakHours: 0,
      isOffHours: false,
      offHoursSegments: [],
    };
  }

  const start = new Date(y1, m1 - 1, d1, h1, min1, 0, 0);
  let end = new Date(y2, m2 - 1, d2, h2, min2, 0, 0);

  // Se o retorno for menor ou igual à saída na mesma data, significa que atravessou a meia-noite
  if (end <= start && startDateStr === effectiveEndDateStr) {
    end = new Date(y2, m2 - 1, d2 + 1, h2, min2, 0, 0);
  }

  if (end <= start) {
    return {
      totalMinutes: 0,
      totalHours: 0,
      inHoursMinutes: 0,
      inHours: 0,
      offHoursMinutes: 0,
      offHours: 0,
      lunchOffHoursMinutes: 0,
      lunchOffHours: 0,
      hasLunchOffHours: false,
      breakMinutes: 0,
      breakHours: 0,
      isOffHours: false,
      offHoursSegments: [],
    };
  }

  const totalMinutes = Math.round((end.getTime() - start.getTime()) / (1000 * 60));
  let offHoursMinutes = 0;
  let inHoursMinutes = 0;
  let lunchOffHoursMinutes = 0;
  let breakMinutes = 0;

  const {
    hasLunchBreak,
    lunchBreakOption,
    treatLunchAsOffHours,
  } = effectiveOptions || {};

  // Determina a política de almoço da missão:
  // - 'no_break' / hasLunchBreak === false: Trabalho contínuo sem pausa! Das 12h às 14h é HORA EXTRA.
  // - 'with_break' / hasLunchBreak === true: Equipe pausa para almoçar. Das 12h às 14h é intervalo não remunerado.
  // - Se não informado explicitamente: por padrão, se cruzar o almoço sem opção definida, mantém comercial para compatibilidade legado
  const isLunchContinuous = lunchBreakOption === 'no_break' || hasLunchBreak === false || treatLunchAsOffHours === true;
  const isLunchWithBreak = lunchBreakOption === 'with_break' || hasLunchBreak === true;

  // Percorre minuto a minuto
  const cur = new Date(start.getTime());
  while (cur < end) {
    const dayOfWeek = cur.getDay(); // 0 = Domingo, 1 = Segunda, ..., 6 = Sábado
    const curHour = cur.getHours();
    const curMinute = cur.getMinutes();
    const minuteOfDay = curHour * 60 + curMinute;

    let isWorkHour = false;
    let isLunchTime = false;

    if (dayOfWeek >= 1 && dayOfWeek <= 5) {
      // Segunda a Sexta:
      // Manhã: 08:00 (480 min) às 12:00 (720 min)
      // Almoço: 12:00 (720 min) às 14:00 (840 min)
      // Tarde: 14:00 (840 min) às 18:00 (1080 min)
      if (minuteOfDay >= 480 && minuteOfDay < 720) {
        isWorkHour = true;
      } else if (minuteOfDay >= 720 && minuteOfDay < 840) {
        isLunchTime = true;
        if (isLunchContinuous) {
          // Trabalho contínuo sem intervalo de almoço: o período vira HORA EXTRA!
          isWorkHour = false;
        } else if (isLunchWithBreak) {
          // Com intervalo de almoço: pausa não remunerada
          isWorkHour = false;
        } else {
          // Padrão legado se não especificado
          isWorkHour = true;
        }
      } else if (minuteOfDay >= 840 && minuteOfDay < 1080) {
        isWorkHour = true;
      }
    } else if (dayOfWeek === 6) {
      // Sábado:
      // - Até 31/12/2026: expediente comercial das 08:00 às 12:00 (regra antiga 44h/sem)
      // - A partir de 01/01/2027 (EC nº 141/2026 — Escala 5x2): 100% fora do expediente (repouso semanal)
      const curIsoDate = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, '0')}-${String(cur.getDate()).padStart(2, '0')}`;
      if (curIsoDate < EC_141_2026_START_DATE && minuteOfDay >= 480 && minuteOfDay < 720) {
        isWorkHour = true;
      } else {
        isWorkHour = false;
      }
    } else {
      // Domingo: 100% fora do expediente
      isWorkHour = false;
    }

    if (isLunchTime && isLunchWithBreak) {
      breakMinutes++;
    } else if (isLunchTime && isLunchContinuous) {
      lunchOffHoursMinutes++;
      offHoursMinutes++;
    } else if (isWorkHour) {
      inHoursMinutes++;
    } else {
      offHoursMinutes++;
    }

    cur.setMinutes(cur.getMinutes() + 1);
  }

  const offHours = Number((offHoursMinutes / 60).toFixed(1));
  const lunchOffHours = Number((lunchOffHoursMinutes / 60).toFixed(1));
  const inHours = Number((inHoursMinutes / 60).toFixed(1));
  const breakHours = Number((breakMinutes / 60).toFixed(1));
  const totalHours = Number((totalMinutes / 60).toFixed(1));

  const offHoursSegments = [];
  if (lunchOffHoursMinutes > 0) {
    offHoursSegments.push({
      label: 'Intervalo de Almoço Trabalhado (12h às 14h)',
      hours: lunchOffHours,
      minutes: lunchOffHoursMinutes,
      type: 'lunch',
    });
  }
  const standardOffMinutes = offHoursMinutes - lunchOffHoursMinutes;
  if (standardOffMinutes > 0) {
    offHoursSegments.push({
      label: 'Fora do Expediente Comercial',
      hours: Number((standardOffMinutes / 60).toFixed(1)),
      minutes: standardOffMinutes,
      type: 'standard',
    });
  }

  return {
    totalMinutes,
    totalHours,
    inHoursMinutes,
    inHours,
    offHoursMinutes,
    offHours,
    lunchOffHoursMinutes,
    lunchOffHours,
    hasLunchOffHours: lunchOffHoursMinutes > 0,
    breakMinutes,
    breakHours,
    isOffHours: offHoursMinutes > 0,
    offHoursSegments,
    lunchBreakOption: isLunchContinuous ? 'no_break' : (isLunchWithBreak ? 'with_break' : 'default'),
  };
}

/**
 * Retorna uma mensagem amigável explicando o detalhamento das horas fora do expediente
 */
export function getOffHoursWarningText(offHoursResult) {
  if (!offHoursResult || !offHoursResult.isOffHours) return null;

  const { offHours, lunchOffHours } = offHoursResult;
  let lunchDetail = '';
  if (lunchOffHours && lunchOffHours > 0) {
    lunchDetail = ` (sendo ${lunchOffHours}h pelo intervalo de almoço das 12h às 14h trabalhado de forma contínua)`;
  }
  return `Atenção: Esta missão possui ${offHours}h fora do horário de expediente comercial${lunchDetail}. As ${offHours} horas excedentes serão acrescidas automaticamente no banco de horas do colaborador com seus respectivos valores.`;
}

/**
 * Formata data YYYY-MM-DD para DD/MM/AAAA
 */
function formatSimpleDateBR(dateStr) {
  if (!dateStr) return '';
  const parts = String(dateStr).split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return dateStr;
}

/**
 * Verifica se uma determinada data e horário estão fora do expediente comercial regular.
 * Expediente regular:
 * - Segunda a Sexta: 08:00 às 18:00
 * - Sábado: 08:00 às 12:00
 * - Domingo: Fora de expediente o dia todo
 * 
 * @param {Date|string} dateInput - Objeto Date ou string YYYY-MM-DD
 * @param {string} timeStr - Horário HH:mm (opcional se dateInput for Date)
 * @returns {boolean} true se estiver fora do expediente
 */
export function isOffHoursTime(dateInput, timeStr = null) {
  let dateObj;
  if (dateInput instanceof Date) {
    dateObj = dateInput;
  } else if (typeof dateInput === 'string' && timeStr) {
    const [y, m, d] = dateInput.split('-').map(Number);
    const [h, min] = timeStr.split(':').map(Number);
    dateObj = new Date(y, m - 1, d, h || 0, min || 0, 0, 0);
  } else if (typeof dateInput === 'string' && dateInput.includes('T')) {
    dateObj = new Date(dateInput);
  } else {
    return false;
  }

  const dayOfWeek = dateObj.getDay(); // 0 = Domingo, 1 = Segunda, ..., 6 = Sábado
  const minuteOfDay = dateObj.getHours() * 60 + dateObj.getMinutes();

  if (dayOfWeek >= 1 && dayOfWeek <= 5) {
    // Segunda a Sexta: 08:00 (480 min) às 18:00 (1080 min)
    return minuteOfDay < 480 || minuteOfDay > 1080;
  } else if (dayOfWeek === 6) {
    // Sábado: 08:00 (480 min) às 12:00 (720 min)
    return minuteOfDay < 480 || minuteOfDay > 720;
  } else {
    // Domingo: 100% fora do expediente
    return true;
  }
}

/**
 * Retorna a data local atual no formato YYYY-MM-DD (sem deslocamento UTC após as 20h).
 */
export function getLocalTodayIso(referenceDate = new Date()) {
  const d = referenceDate instanceof Date ? referenceDate : new Date(referenceDate);
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Calcula o horário efetivo de término da missão (HH:mm) somando
 * as horas extras já aprovadas pela gestão ao retorno base previsto.
 */
export function resolveEffectiveMissionEndTimeStr(mission) {
  const baseReturn = mission?.returnTimeEstimated || mission?.arrivalTimeEstimated || '18:00';
  const extraHours = Number(mission?.extraHoursApproved || 0);
  if (!extraHours || !String(baseReturn).includes(':')) {
    return baseReturn;
  }

  const [retH, retM] = String(baseReturn).split(':').map(Number);
  if (isNaN(retH) || isNaN(retM)) return baseReturn;

  const dateParts = String(mission?.date || getLocalTodayIso()).split('-').map(Number);
  const baseDate = new Date(dateParts[0], dateParts[1] - 1, dateParts[2], retH, retM, 0, 0);
  const effectiveDate = new Date(baseDate.getTime() + Math.round(extraHours * 60) * 60 * 1000);
  const hStr = String(effectiveDate.getHours()).padStart(2, '0');
  const mStr = String(effectiveDate.getMinutes()).padStart(2, '0');
  return `${hStr}:${mStr}`;
}

function isOffHoursMinuteInterval(dateObj) {
  const dayOfWeek = dateObj.getDay();
  const minuteOfDay = dateObj.getHours() * 60 + dateObj.getMinutes();
  if (dayOfWeek >= 1 && dayOfWeek <= 5) {
    return minuteOfDay < 480 || minuteOfDay >= 1080;
  }
  if (dayOfWeek === 6) {
    return minuteOfDay < 480 || minuteOfDay >= 720;
  }
  return true;
}

/**
 * Avalia uma extensão de horário de uma missão (ex: +30min, +1h, +2h).
 * Informa se o novo horário permanece integralmente no expediente ou se gera horas extras.
 * 
 * @param {string} missionDate - YYYY-MM-DD
 * @param {string} currentEndTimeStr - HH:mm
 * @param {number} extensionHours - Horas adicionais (ex: 0.5, 1, 2)
 * @returns {object} Detalhes da extensão
 */
export function evaluateMissionExtension(missionDate, currentEndTimeStr, extensionHours = 1.0) {
  if (!currentEndTimeStr) {
    return {
      isFullInHours: true,
      isOffHours: false,
      isMixedExtension: false,
      newEndTimeStr: '--:--',
      inHoursCapTimeStr: null,
      inHoursExtensionMinutes: 0,
      offHoursExtensionMinutes: 0,
      offHoursExtensionHours: 0,
    };
  }

  const [retH, retM] = String(currentEndTimeStr).split(':').map(Number);
  const dateParts = String(missionDate || getLocalTodayIso()).split('-').map(Number);
  const baseEnd = new Date(dateParts[0], dateParts[1] - 1, dateParts[2], retH || 0, retM || 0, 0, 0);

  const extensionMs = Math.round(Number(extensionHours || 1.0) * 60) * 60 * 1000;
  const extendedEnd = new Date(baseEnd.getTime() + extensionMs);

  const newEndH = String(extendedEnd.getHours()).padStart(2, '0');
  const newEndMin = String(extendedEnd.getMinutes()).padStart(2, '0');
  const newEndTimeStr = `${newEndH}:${newEndMin}`;

  const currentIsOffHours = isOffHoursTime(baseEnd);
  const extendedIsOffHours = isOffHoursTime(extendedEnd);

  // Calcula minuto a minuto o intervalo estendido [cur, cur + 1min)
  let inHoursExtensionMinutes = 0;
  let offHoursExtensionMinutes = 0;
  let inHoursBoundaryDate = null;
  const cur = new Date(baseEnd.getTime());
  while (cur < extendedEnd) {
    if (isOffHoursMinuteInterval(cur)) {
      offHoursExtensionMinutes++;
    } else {
      inHoursExtensionMinutes++;
      if (offHoursExtensionMinutes === 0) {
        inHoursBoundaryDate = new Date(cur.getTime() + 60 * 1000);
      }
    }
    cur.setMinutes(cur.getMinutes() + 1);
  }

  const isFullInHours = offHoursExtensionMinutes === 0 && !currentIsOffHours;
  const isOffHours = offHoursExtensionMinutes > 0 || currentIsOffHours;
  const isMixedExtension = inHoursExtensionMinutes > 0 && offHoursExtensionMinutes > 0;

  let inHoursCapTimeStr = null;
  if (isMixedExtension && inHoursBoundaryDate) {
    const capH = String(inHoursBoundaryDate.getHours()).padStart(2, '0');
    const capM = String(inHoursBoundaryDate.getMinutes()).padStart(2, '0');
    inHoursCapTimeStr = `${capH}:${capM}`;
  }

  return {
    isFullInHours,
    isOffHours,
    isMixedExtension,
    currentIsOffHours,
    extendedIsOffHours,
    newEndTimeStr,
    inHoursCapTimeStr,
    inHoursExtensionMinutes,
    offHoursExtensionMinutes,
    offHoursExtensionHours: Number((offHoursExtensionMinutes / 60).toFixed(2)),
  };
}

/**
 * Avalia se um colaborador declarou indisponibilidade para horas extras
 * e se a missão atual conflita com esse bloqueio.
 */
export function checkMemberExtraHoursAvailability(
  member,
  missionDate,
  departureTime,
  returnTime,
  isMultiDay = false,
  endDate = null
) {
  if (!member || !member.extraHoursAvailability) {
    return { isUnavailable: false };
  }

  const {
    status,
    scope = 'always_offhours',
    startDate,
    startTime = '18:00',
    endDate: unavailEndDate,
    endTime = '23:59',
    reason = '',
    presetReason = '',
  } = member.extraHoursAvailability;

  // Se o colaborador está disponível, sem bloqueio
  if (status !== 'unavailable') {
    return { isUnavailable: false };
  }

  // Calcula se a missão proposta tem horas fora do expediente
  const offHoursData = calculateMissionOffHours(
    missionDate,
    departureTime,
    endDate,
    returnTime,
    isMultiDay
  );

  // Se a missão ocorre 100% no horário comercial normal, a indisponibilidade de hora extra não afeta
  if (!offHoursData.isOffHours) {
    return { isUnavailable: false };
  }

  const fullReason = reason || presetReason || 'Não disponível para horas extras fora do expediente';

  // 1. Bloqueio Completo: Sempre indisponível para qualquer hora extra fora do expediente
  if (scope === 'always_offhours') {
    return {
      isUnavailable: true,
      scope: 'always_offhours',
      reason: fullReason,
      badgeText: '🚫 Indisponível p/ Horas Extras',
      offHours: offHoursData.offHours,
      periodLabel: 'Todo o período fora do expediente',
    };
  }

  // 2. Bloqueio em Período Específico (Data e Horário)
  if (scope === 'specific_period' && startDate && startTime) {
    try {
      const effEndDate = unavailEndDate || startDate;
      const effEndTime = endTime || '23:59';

      const [uy1, um1, ud1] = startDate.split('-').map(Number);
      const [uh1, umin1] = startTime.split(':').map(Number);
      const unavailStart = new Date(uy1, um1 - 1, ud1, uh1, umin1, 0, 0);

      const [uy2, um2, ud2] = effEndDate.split('-').map(Number);
      const [uh2, umin2] = effEndTime.split(':').map(Number);
      const unavailEnd = new Date(uy2, um2 - 1, ud2, uh2, umin2, 0, 0);

      if (missionDate && departureTime && returnTime) {
        const [my1, mm1, md1] = missionDate.split('-').map(Number);
        const [mh1, mmin1] = departureTime.split(':').map(Number);
        const missionStart = new Date(my1, mm1 - 1, md1, mh1, mmin1, 0, 0);

        const effMissionEndDate = (isMultiDay && endDate) ? endDate : missionDate;
        const [my2, mm2, md2] = effMissionEndDate.split('-').map(Number);
        const [mh2, mmin2] = returnTime.split(':').map(Number);
        let missionEnd = new Date(my2, mm2 - 1, md2, mh2, mmin2, 0, 0);
        if (missionEnd <= missionStart && missionDate === effMissionEndDate) {
          missionEnd = new Date(my2, mm2 - 1, md2 + 1, mh2, mmin2, 0, 0);
        }

        // Checa se os intervalos se sobrepõem
        const overlaps = (missionStart < unavailEnd) && (missionEnd > unavailStart);

        if (overlaps) {
          const periodLabel = `${formatSimpleDateBR(startDate)} ${startTime} até ${formatSimpleDateBR(effEndDate)} ${effEndTime}`;
          return {
            isUnavailable: true,
            scope: 'specific_period',
            reason: fullReason,
            periodLabel,
            badgeText: `🚫 Indisponível (${startTime} - ${effEndTime})`,
            offHours: offHoursData.offHours,
          };
        }
      }
    } catch (e) {
      console.warn('Erro ao checar intervalo de indisponibilidade:', e);
    }
  }

  return { isUnavailable: false };
}

/**
 * Calcula a remuneração de Hora Extra segundo as regras oficiais da MegaFilmes:
 * - Ao ser chamado fora do expediente, o colaborador fecha automaticamente um pacote base de até 4 horas (R$ 200,00).
 * - A partir da 4ª hora (5ª hora em diante), cada hora adicional é somada hora a hora pelo valor da taxa horária do colaborador (padrão R$ 50/h).
 * 
 * Exemplos práticos:
 * - Ficou 1h extra: Pacote de chamada (até 4h) = R$ 200,00
 * REGRA OFICIAL MEGAFILMES:
 * Remuneração direta e proporcional por hora extra trabalhada: horas × taxa individual.
 * Sem combo obrigatório de 4 horas.
 *
 * @param {number} hours - Quantidade de horas extras (fora do expediente + aprovadas)
 * @param {number} hourlyRate - Taxa da hora extra individual (padrão 50)
 * @returns {object} { amount, hoursCount, formulaText }
 */
export function calculateExtraHoursRemuneration(hours, hourlyRate = 50) {
  const h = Number(hours) || 0;
  if (h <= 0) {
    return {
      amount: 0,
      hoursCount: 0,
      formulaText: 'Sem horas extras',
    };
  }

  const rate = Number(hourlyRate > 0 ? hourlyRate : 50);
  const amount = Number((h * rate).toFixed(2));

  return {
    amount,
    hoursCount: h,
    formulaText: `${h}h extra(s) × R$ ${rate.toFixed(2).replace('.', ',')}/h = R$ ${amount.toFixed(2).replace('.', ',')}`,
  };
}

/**
 * Classifica o turno e regime de horário da missão:
 * - 'in_hours': Dentro do Expediente Comercial · Diurna
 * - 'off_day': Fora do Expediente · Diurna (ex: sáb tarde, dom diurno, antes das 8h)
 * - 'off_night': Fora do Expediente · Noturna (ex: após 18h ou antes das 6h)
 * - 'off_mixed': Fora do Expediente · Diurna e Noturna
 * - 'unknown': Sem horários definidos
 */
export function classifyMissionShift(missionOrData) {
  if (!missionOrData) {
    return {
      kind: 'unknown',
      label: 'Horário Indefinido',
      short: 'Indefinido',
      icon: '⏱️',
      detail: 'Sem horários definidos para apuração',
      partial: false,
      inHoursMinutes: 0,
      offDayMinutes: 0,
      offNightMinutes: 0,
      totalMinutes: 0,
    };
  }

  const { startTime, endTime } = resolveEventTimes(missionOrData);
  const startDateStr = missionOrData.date;
  const endDateStr = (missionOrData.isMultiDay && missionOrData.endDate) ? missionOrData.endDate : startDateStr;

  if (!startDateStr || !startTime || !endTime) {
    return {
      kind: 'unknown',
      label: 'Horário Indefinido',
      short: 'Indefinido',
      icon: '⏱️',
      detail: 'Sem horários suficientes para apuração',
      partial: false,
      inHoursMinutes: 0,
      offDayMinutes: 0,
      offNightMinutes: 0,
      totalMinutes: 0,
    };
  }

  const [y1, m1, d1] = String(startDateStr).split('-').map(Number);
  const [h1, min1] = String(startTime).split(':').map(Number);
  const [y2, m2, d2] = String(endDateStr).split('-').map(Number);
  const [h2, min2] = String(endTime).split(':').map(Number);

  if (!y1 || !m1 || !d1 || isNaN(h1) || isNaN(min1) || !y2 || !m2 || !d2 || isNaN(h2) || isNaN(min2)) {
    return {
      kind: 'unknown',
      label: 'Horário Inválido',
      short: 'Inválido',
      icon: '⚠️',
      detail: 'Formato de data ou hora inválido',
      partial: false,
      inHoursMinutes: 0,
      offDayMinutes: 0,
      offNightMinutes: 0,
      totalMinutes: 0,
    };
  }

  const start = new Date(y1, m1 - 1, d1, h1, min1, 0, 0);
  let end = new Date(y2, m2 - 1, d2, h2, min2, 0, 0);

  if (end <= start && startDateStr === endDateStr) {
    end = new Date(y2, m2 - 1, d2 + 1, h2, min2, 0, 0);
  }

  if (end <= start) {
    return {
      kind: 'unknown',
      label: 'Horário Incoerente',
      short: 'Incoerente',
      icon: '⚠️',
      detail: 'Horário final anterior ao inicial',
      partial: false,
      inHoursMinutes: 0,
      offDayMinutes: 0,
      offNightMinutes: 0,
      totalMinutes: 0,
    };
  }

  let inHoursMin = 0;
  let offDayMin = 0;
  let offNightMin = 0;
  let lunchMin = 0;

  let effectiveLunchOption = missionOrData.lunchBreakOption;
  let effectiveHasLunchBreak = missionOrData.hasLunchBreak;
  if (effectiveLunchOption !== 'with_break' && effectiveHasLunchBreak !== true) {
    effectiveLunchOption = 'no_break';
    effectiveHasLunchBreak = false;
  }
  const isLunchContinuous = effectiveLunchOption === 'no_break' || effectiveHasLunchBreak === false;
  const isLunchWithBreak = effectiveLunchOption === 'with_break' || effectiveHasLunchBreak === true;

  const cur = new Date(start.getTime());
  while (cur < end) {
    const dayOfWeek = cur.getDay(); // 0 = Domingo, 1 = Segunda ... 6 = Sábado
    const curHour = cur.getHours();
    const curMinute = cur.getMinutes();
    const minuteOfDay = curHour * 60 + curMinute;

    let isWorkHour = false;
    let isLunchTime = false;

    if (dayOfWeek >= 1 && dayOfWeek <= 5) {
      // Seg a Sex: 08:00 às 12:00 e 14:00 às 18:00
      if (minuteOfDay >= 480 && minuteOfDay < 720) {
        isWorkHour = true;
      } else if (minuteOfDay >= 720 && minuteOfDay < 840) {
        isLunchTime = true;
        if (isLunchContinuous) {
          isWorkHour = false;
        } else if (isLunchWithBreak) {
          isWorkHour = false;
        } else {
          isWorkHour = true;
        }
      } else if (minuteOfDay >= 840 && minuteOfDay < 1080) {
        isWorkHour = true;
      }
    } else if (dayOfWeek === 6) {
      // Sábado: 08:00 às 12:00
      if (minuteOfDay >= 480 && minuteOfDay < 720) {
        isWorkHour = true;
      }
    } else {
      // Domingo: 100% fora
      isWorkHour = false;
    }

    if (isLunchTime && isLunchWithBreak) {
      // Pausa de almoço (intervalo não trabalhado)
    } else if (isLunchTime && isLunchContinuous) {
      lunchMin++;
      offDayMin++;
    } else if (isWorkHour) {
      inHoursMin++;
    } else {
      // Fora do expediente comercial: diurno (06:00 às 18:00) vs noturno (18:00 às 06:00)
      if (minuteOfDay >= 360 && minuteOfDay < 1080) {
        offDayMin++;
      } else {
        offNightMin++;
      }
    }

    cur.setMinutes(cur.getMinutes() + 1);
  }

  const totalMin = inHoursMin + offDayMin + offNightMin;
  const offTotalMin = offDayMin + offNightMin;
  const partial = inHoursMin > 0 && offTotalMin > 0;

  const lunchOffH = Number((lunchMin / 60).toFixed(1));
  const hasLunchExtra = lunchMin > 0;

  if (offTotalMin === 0) {
    return {
      kind: 'in_hours',
      label: 'Dentro do Expediente · Diurna',
      short: 'Expediente (Diurna)',
      icon: '☀️',
      detail: 'Horário 100% dentro do expediente comercial da produtora',
      partial: false,
      inHoursMinutes: inHoursMin,
      offDayMinutes: offDayMin,
      offNightMinutes: offNightMin,
      lunchMinutes: lunchMin,
      lunchOffHours: lunchOffH,
      hasLunchExtra,
      totalMinutes: totalMin,
    };
  }

  if (offDayMin > 0 && offNightMin === 0) {
    const lunchText = hasLunchExtra ? ` (inclui ${lunchOffH}h de almoço trabalhado)` : '';
    return {
      kind: 'off_day',
      label: partial ? `Mista · Expediente e Fora (Diurna)${lunchText}` : `Fora do Expediente · Diurna${lunchText}`,
      short: partial ? (hasLunchExtra ? 'Expediente + Almoço Extra' : 'Expediente + Fora Diurna') : 'Fora Exp. (Diurna)',
      icon: hasLunchExtra ? '🍱' : '🌤️',
      detail: partial
        ? `Possui ${Math.round(inHoursMin / 60)}h em expediente e ${(offDayMin / 60).toFixed(1)}h fora do expediente em período diurno${lunchText}`
        : `Horário realizado fora do expediente comercial em período diurno${lunchText}`,
      partial,
      inHoursMinutes: inHoursMin,
      offDayMinutes: offDayMin,
      offNightMinutes: offNightMin,
      lunchMinutes: lunchMin,
      lunchOffHours: lunchOffH,
      hasLunchExtra,
      totalMinutes: totalMin,
    };
  }

  if (offNightMin > 0 && offDayMin === 0) {
    return {
      kind: 'off_night',
      label: partial ? 'Mista · Expediente e Noturna' : 'Fora do Expediente · Noturna',
      short: partial ? 'Expediente + Noturna' : 'Fora Exp. (Noturna)',
      icon: '🌙',
      detail: partial
        ? `Possui ${Math.round(inHoursMin / 60)}h em expediente e ${(offNightMin / 60).toFixed(1)}h fora do expediente em período noturno`
        : 'Horário realizado fora do expediente comercial em período noturno (após 18h ou madrugada)',
      partial,
      inHoursMinutes: inHoursMin,
      offDayMinutes: offDayMin,
      offNightMinutes: offNightMin,
      lunchMinutes: lunchMin,
      lunchOffHours: lunchOffH,
      hasLunchExtra,
      totalMinutes: totalMin,
    };
  }

  const lunchText = hasLunchExtra ? ` (inclui ${lunchOffH}h de almoço trabalhado)` : '';
  return {
    kind: 'off_mixed',
    label: partial ? `Mista · Expediente, Diurna e Noturna${lunchText}` : `Fora do Expediente · Diurna e Noturna${lunchText}`,
    short: hasLunchExtra ? 'Fora Exp. (Almoço + Noturna)' : 'Fora Exp. (Mista)',
    icon: '🌗',
    detail: `Horário fora do expediente abrangendo períodos diurnos (${(offDayMin / 60).toFixed(1)}h) e noturnos (${(offNightMin / 60).toFixed(1)}h)${lunchText}`,
    partial,
    inHoursMinutes: inHoursMin,
    offDayMinutes: offDayMin,
    offNightMinutes: offNightMin,
    lunchMinutes: lunchMin,
    lunchOffHours: lunchOffH,
    hasLunchExtra,
    totalMinutes: totalMin,
  };
}

/**
 * ============================================================================
 * ESCALA SEMANAL COMERCIAL (A PARTIR DE 04/01/2027)
 * Regra de Horário Comercial (Nova Norma Trabalhista Brasil 2027):
 * - Colaboradores escalados para FOLGAR na Segunda-feira trabalham no Sábado da mesma semana.
 * - Colaboradores que trabalharam na Segunda-feira NÃO trabalham no Sábado (folga no sábado).
 * - Importante: aplica-se exclusivamente ao horário comercial; horas extras, Totens e
 *   Plataforma 360º continuam funcionando normalmente sem alteração.
 * ============================================================================
 */
export const WEEKLY_SCALE_START_DATE = '2027-01-04';

export function shiftIsoDateDays(dateStr, deltaDays = 0) {
  const clean = String(dateStr || '').slice(0, 10);
  const [y, m, d] = clean.split('-').map(Number);
  if (!y || !m || !d) return clean;
  const dt = new Date(y, m - 1, d, 12, 0, 0);
  dt.setDate(dt.getDate() + deltaDays);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function getMondayOfWeekIso(dateOrIso = new Date()) {
  let dt;
  if (dateOrIso instanceof Date) {
    dt = new Date(dateOrIso.getFullYear(), dateOrIso.getMonth(), dateOrIso.getDate(), 12, 0, 0);
  } else {
    const clean = String(dateOrIso || '').slice(0, 10);
    const [y, m, d] = clean.split('-').map(Number);
    dt = y && m && d ? new Date(y, m - 1, d, 12, 0, 0) : new Date();
  }
  const day = dt.getDay(); // 0=Dom, 1=Seg, ..., 6=Sab
  const diffToMonday = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diffToMonday);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function getSaturdayOfWeekIso(mondayIso) {
  return shiftIsoDateDays(mondayIso, 5);
}

/**
 * Determina qual semana de escala deve ser exibida no Painel TV / seletor padrão:
 * - Antes de 04/01/2027: exibe a primeira semana da nova norma (2027-01-04) para já mostrar a escala planejada.
 * - A partir de 04/01/2027: de segunda a sábado exibe a semana atual; no domingo já antecipa a segunda-feira seguinte.
 */
export function getEffectiveScheduleWeekStartIso(now = new Date()) {
  const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  if (todayIso < WEEKLY_SCALE_START_DATE) {
    return WEEKLY_SCALE_START_DATE;
  }
  if (now.getDay() === 0) {
    // Domingo: já exibe a semana que começa amanhã (segunda)
    return shiftIsoDateDays(todayIso, 1);
  }
  return getMondayOfWeekIso(now);
}

export function isMemberMondayOffSaturdayWork(memberId, dateStr, schedulesList = []) {
  if (!memberId || !dateStr) return false;
  const iso = String(dateStr).slice(0, 10);
  if (iso < WEEKLY_SCALE_START_DATE) return false;
  const weekStart = getMondayOfWeekIso(iso);
  const found = (Array.isArray(schedulesList) ? schedulesList : []).find(
    (s) => String(s.weekStartDate || s.week_start_date || '').slice(0, 10) === weekStart
  );
  if (!found) return false;
  const ids = Array.isArray(found.mondayOffMemberIds)
    ? found.mondayOffMemberIds
    : Array.isArray(found.monday_off_member_ids)
      ? found.monday_off_member_ids
      : [];
  return ids.map(String).includes(String(memberId));
}


