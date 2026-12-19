// ==============================================================================
// GestorMF - Cliente de Conexão com a API HostGator (MySQL + Tempo Real)
// ==============================================================================
import { normalizeRole } from './auth';

const PROD_API_ORIGIN = 'https://gestormf.shop';
const API_BASE = (typeof window !== 'undefined' && (window.location.origin.includes('localhost') || window.location.protocol.startsWith('capacitor') || window.location.protocol.startsWith('file')))
  ? `${PROD_API_ORIGIN}/api`
  : '/api';

const MOBILE_GPS_SESSION_KEY = 'gestormf_mobile_gps_session_v1';

// Limpeza de tokens legados expostos em navegadores desktop
try {
  localStorage.removeItem('gestormf_token');
} catch (e) {}

function isMobileOrNativeRuntime() {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  try {
    if (window.Capacitor && typeof window.Capacitor.isNativePlatform === 'function' && window.Capacitor.isNativePlatform()) {
      return true;
    }
  } catch (e) {}
  return Boolean(navigator.userAgentData?.mobile) || /Android|iPhone|iPad|iPod|Mobile|Capacitor/i.test(navigator.userAgent || '');
}

let cachedMobileGpsToken = '';
try {
  if (typeof localStorage !== 'undefined' && isMobileOrNativeRuntime()) {
    cachedMobileGpsToken = localStorage.getItem(MOBILE_GPS_SESSION_KEY) || '';
  }
} catch (e) {}

export function getAuthToken() {
  if (cachedMobileGpsToken) return cachedMobileGpsToken;
  try {
    if (typeof localStorage !== 'undefined' && isMobileOrNativeRuntime()) {
      cachedMobileGpsToken = localStorage.getItem(MOBILE_GPS_SESSION_KEY) || '';
      return cachedMobileGpsToken;
    }
  } catch (e) {}
  return '';
}

export function setAuthToken(token) {
  try {
    localStorage.removeItem('gestormf_token');
    if (!token) {
      cachedMobileGpsToken = '';
      localStorage.removeItem(MOBILE_GPS_SESSION_KEY);
    } else if (isMobileOrNativeRuntime() && /^[a-f0-9]{16,128}$/i.test(String(token).trim())) {
      cachedMobileGpsToken = String(token).trim();
      localStorage.setItem(MOBILE_GPS_SESSION_KEY, cachedMobileGpsToken);
    }
  } catch (e) {}
}

let currentCsrfToken = (typeof localStorage !== 'undefined' ? localStorage.getItem('gestormf_csrf_token') : '') || '';

function getCsrfFromCookie() {
  if (typeof document === 'undefined') return '';
  const match = document.cookie.match(/gestormf_csrf=([^;]+)/);
  return match ? match[1] : '';
}

export function setCsrfToken(token) {
  if (token) {
    currentCsrfToken = token;
    try {
      localStorage.setItem('gestormf_csrf_token', token);
    } catch (e) {}
  }
}

export function getCsrfToken() {
  return currentCsrfToken || (typeof localStorage !== 'undefined' ? localStorage.getItem('gestormf_csrf_token') : '') || getCsrfFromCookie();
}

export async function apiRequest(endpoint, options = {}) {
  // Adiciona timestamp único para quebrar qualquer cache de disco de navegadores móveis (Safari/Chrome Mobile)
  const sep = endpoint.includes('?') ? '&' : '?';
  const url = `${API_BASE}${endpoint}${sep}_t=${Date.now()}`;
  const csrf = getCsrfToken();
  const mobileGpsToken = getAuthToken();

  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    'X-Requested-With': 'XMLHttpRequest',
    ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
    ...(mobileGpsToken ? { 'X-GPS-Token': mobileGpsToken } : {}),
    'Cache-Control': 'no-cache, no-store, must-revalidate',
    'Pragma': 'no-cache',
    ...(options.headers || {})
  };

  try {
    const res = await fetch(url, {
      ...options,
      credentials: 'include',
      cache: 'no-store',
      headers
    });
    const text = await res.text();
    let data = null;
    try {
      data = JSON.parse(text);
    } catch (e) {
      // resposta não é JSON
    }

    if (!res.ok) {
      let errorMsg = data?.error;
      if (!errorMsg) {
        if (text && text.length < 200 && !text.includes('<!DOCTYPE') && !text.includes('<html')) {
          errorMsg = text;
        } else if (res.status === 500) {
          errorMsg = 'Erro no servidor ao processar requisição. Verifique os logs de erro ou contate o administrador.';
        } else if (res.status === 401) {
          errorMsg = 'Sessão expirada ou não autenticada. Faça login novamente.';
        } else {
          errorMsg = `Erro HTTP ${res.status}`;
        }
      }
      return {
        ...(data && typeof data === 'object' ? data : {}),
        success: false,
        error: errorMsg,
        status: res.status,
        rawText: text
      };
    }

    return data || { success: true };
  } catch (err) {
    console.warn(`[API] Erro ao conectar com ${url}:`, err.message);
    return { success: false, error: err.message, networkError: true };
  }
}

// ------------------------------------------------------------------------------
// 1. AUTENTICAÇÃO SEGURA (BCRYPT + SESSÕES SEGURAS)
// ------------------------------------------------------------------------------
export async function apiLogin(email, password) {
  const body = { email: (email || '').trim().toLowerCase(), password };
  const res = await apiRequest('/auth.php?action=login', {
    method: 'POST',
    body: JSON.stringify(body)
  });

  if (res.success && res.csrfToken) {
    setCsrfToken(res.csrfToken);
  }
  if (res.success && res.gpsToken) {
    setAuthToken(res.gpsToken);
  }

  if (res.success && res.user) {
    res.user.role = normalizeRole(res.user.role);
    localStorage.setItem('gestormf_current_user', JSON.stringify(res.user));
    if (res.user.email) {
      try {
        localStorage.setItem('gestormf_last_login_email', res.user.email);
      } catch (_) {}
    }
  }
  return res;
}

export async function apiGetCurrentUser() {
  const res = await apiRequest('/auth.php?action=me');
  if (res.success && res.csrfToken) {
    setCsrfToken(res.csrfToken);
  }
  if (res.success && res.gpsToken) {
    setAuthToken(res.gpsToken);
  }
  if (res.success && res.user) {
    res.user.role = normalizeRole(res.user.role);
    localStorage.setItem('gestormf_current_user', JSON.stringify(res.user));
  }
  return res;
}

export async function apiUpdateProfile(profileData) {
  return await apiRequest('/auth.php?action=update_profile', {
    method: 'POST',
    body: JSON.stringify(profileData)
  });
}

export async function apiChangePassword(currentPassword, newPassword) {
  return await apiRequest('/auth.php?action=change_password', {
    method: 'POST',
    body: JSON.stringify({
      current_password: currentPassword,
      new_password: newPassword
    })
  });
}

export async function apiLogout() {
  await apiRequest('/auth.php?action=logout', { method: 'POST' });
  setAuthToken(null);
  localStorage.removeItem('gestormf_current_user');
}

export async function apiListUsers() {
  return await apiRequest('/auth.php?action=list_users');
}

export async function apiSyncUsers(users) {
  return await apiRequest('/auth.php?action=sync_users', {
    method: 'POST',
    body: JSON.stringify({ users })
  });
}

export async function apiCreateUser(userData) {
  return await apiRequest('/auth.php?action=create_user', {
    method: 'POST',
    body: JSON.stringify(userData)
  });
}

export async function apiDeleteUser(userId) {
  return await apiRequest('/auth.php?action=delete_user', {
    method: 'POST',
    body: JSON.stringify({ user_id: userId })
  });
}

export async function apiPurgeOrphanedUsers() {
  return await apiRequest('/auth.php?action=purge_orphaned_users', {
    method: 'POST',
    body: JSON.stringify({})
  });
}

export async function apiUpdateUserAvatar(userId, avatar) {
  return await apiRequest('/auth.php?action=update_avatar', {
    method: 'POST',
    body: JSON.stringify({ user_id: userId, avatar })
  });
}

export async function apiUpdatePixKey(pixKey) {
  return await apiRequest('/auth.php?action=update_pix', {
    method: 'POST',
    body: JSON.stringify({ pixKey })
  });
}

export async function apiUpdateExtraHoursAvailability(availability, memberId = null) {
  return await apiRequest('/auth.php?action=update_availability', {
    method: 'POST',
    body: JSON.stringify({ availability, memberId })
  });
}

export async function apiUpdateUser(userId, userData) {
  return await apiRequest('/auth.php?action=update_user', {
    method: 'POST',
    body: JSON.stringify({ id: userId, ...userData })
  });
}

// ------------------------------------------------------------------------------
// 2. MISSÕES (CRUD + AUDITORIA)
// ------------------------------------------------------------------------------
export async function apiGetMissions() {
  return await apiRequest('/missions.php');
}

export async function apiSaveMission(mission) {
  return await apiRequest('/missions.php', {
    method: 'POST',
    body: JSON.stringify(mission)
  });
}

export async function apiDeleteMission(missionId, deleteSeries = false) {
  const query = deleteSeries ? '&deleteSeries=true' : '';
  return await apiRequest(`/missions.php?id=${encodeURIComponent(missionId)}${query}`, {
    method: 'DELETE'
  });
}

export async function apiRequestExtraHours({
  missionId,
  hoursRequested = 1.0,
  reason = '',
  memberId = null,
  memberName = null,
  totalExtensionHours = null,
  inHoursReturnTime = null,
  gpsLat = null,
  gpsLon = null,
  gpsAccuracy = null,
  gpsCapturedAt = null,
}) {
  return await apiRequest('/missions.php?action=request_extra_hours', {
    method: 'POST',
    body: JSON.stringify({
      missionId,
      hoursRequested,
      reason,
      memberId,
      memberName,
      totalExtensionHours,
      inHoursReturnTime,
      gpsLat,
      gpsLon,
      gpsAccuracy,
      gpsCapturedAt,
    })
  });
}

export async function apiMissionCheckpoint({ missionId, type, lat, lon, accuracy = null, memberId = null }) {
  return await apiRequest('/missions.php?action=checkpoint', {
    method: 'POST',
    body: JSON.stringify({ missionId, type, lat, lon, accuracy, memberId }),
  });
}

export async function apiGetMissionPresenceAudit(missionId) {
  return await apiRequest(`/missions.php?action=presence_audit&missionId=${encodeURIComponent(missionId)}`);
}

export async function apiUpdateMissionPresenceRadius({ missionId, radiusM = 400 }) {
  return await apiRequest('/missions.php?action=update_presence_radius', {
    method: 'POST',
    body: JSON.stringify({ missionId, radiusM }),
  });
}

export async function apiHomologateMissionEndTime({ missionId, actualEventEndTime, source = 'gps_geofence', notes = '' }) {
  return await apiRequest('/missions.php?action=homologate_end_time', {
    method: 'POST',
    body: JSON.stringify({ missionId, actualEventEndTime, source, notes }),
  });
}

export async function apiExtendMissionReturnTime({ missionId, newReturnTime, hoursAdded = 1.0, reason = '', memberId = null, memberName = null }) {
  return await apiRequest('/missions.php?action=extend_return_time', {
    method: 'POST',
    body: JSON.stringify({ missionId, newReturnTime, hoursAdded, reason, memberId, memberName })
  });
}

export async function apiRespondExtraHours({ missionId, requestId, decision = 'APPROVE', manualOverrideJustification = '' }) {
  return await apiRequest('/missions.php?action=respond_extra_hours', {
    method: 'POST',
    body: JSON.stringify({ missionId, requestId, decision, manualOverrideJustification })
  });
}

export async function apiGetMissionExpenses(missionId = '') {
  const qs = missionId ? `&missionId=${encodeURIComponent(missionId)}` : '';
  return await apiRequest(`/missions.php?action=mission_expenses${qs}`);
}

export async function apiAddMissionExpense(payload) {
  return await apiRequest('/missions.php?action=add_mission_expense', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
}

export async function apiReviewMissionExpense({ expenseId, status, reviewNote = '' }) {
  return await apiRequest('/missions.php?action=review_mission_expense', {
    method: 'POST',
    body: JSON.stringify({ expenseId, status, reviewNote }),
  });
}

export async function apiDeleteMissionExpense({ expenseId }) {
  return await apiRequest('/missions.php?action=delete_mission_expense', {
    method: 'POST',
    body: JSON.stringify({ expenseId }),
  });
}

// ------------------------------------------------------------------------------
// 3. VIATURAS (CRUD + AUDITORIA)
// ------------------------------------------------------------------------------
export async function apiGetVehicles() {
  return await apiRequest('/vehicles.php');
}

export async function apiSaveVehicle(vehicle) {
  return await apiRequest('/vehicles.php', {
    method: 'POST',
    body: JSON.stringify(vehicle)
  });
}

export async function apiAddFuelLog({ vehicleId, fuelLog, currentFuelPercent, currentKm }) {
  return await apiRequest('/vehicles.php?action=add_fuel_log', {
    method: 'POST',
    body: JSON.stringify({ vehicleId, fuelLog, currentFuelPercent, currentKm })
  });
}

export async function apiDeleteFuelLog({ vehicleId, fuelLogId }) {
  return await apiRequest('/vehicles.php?action=delete_fuel_log', {
    method: 'POST',
    body: JSON.stringify({ vehicleId, fuelLogId })
  });
}

export async function apiDeleteVehicle(vehicleId) {
  return await apiRequest(`/vehicles.php?id=${encodeURIComponent(vehicleId)}`, {
    method: 'DELETE'
  });
}

// ------------------------------------------------------------------------------
// 4. COLABORADORES & EQUIPES
// ------------------------------------------------------------------------------
export async function apiGetMembers() {
  return await apiRequest('/members.php');
}

export async function apiSaveMember(member) {
  return await apiRequest('/members.php', {
    method: 'POST',
    body: JSON.stringify(member)
  });
}

export async function apiDeleteMember(memberId) {
  return await apiRequest(`/members.php?id=${encodeURIComponent(memberId)}`, {
    method: 'DELETE'
  });
}

// ------------------------------------------------------------------------------
// 5. CONFIGURAÇÕES DA EMPRESA & SEDE
// ------------------------------------------------------------------------------
export async function apiGetSettings() {
  return await apiRequest('/settings.php');
}

export async function apiSaveSettings(settings, roles = null) {
  return await apiRequest('/settings.php', {
    method: 'POST',
    body: JSON.stringify({ settings, roles })
  });
}

// ------------------------------------------------------------------------------
// 5.1 FECHAMENTO DE DIÁRIAS, HORAS & PAGAMENTOS (PAYOUTS)
// ------------------------------------------------------------------------------
export async function apiGetPayouts(monthKey) {
  const q = monthKey ? `?month=${encodeURIComponent(monthKey)}` : '';
  return await apiRequest(`/payouts.php${q}`);
}

export async function apiSavePayout(payoutData) {
  return await apiRequest('/payouts.php', {
    method: 'POST',
    body: JSON.stringify(payoutData)
  });
}

export async function apiRecordPayoutPayment(paymentData) {
  return await apiRequest('/payouts.php?action=record_payment', {
    method: 'POST',
    body: JSON.stringify(paymentData)
  });
}

export async function apiDeletePayoutPayment(payload) {
  return await apiRequest('/payouts.php?action=delete_payment', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function apiUpdatePayoutPayment(payload) {
  return await apiRequest('/payouts.php?action=update_payment', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export async function apiGetPayoutHistory({ month = 'all', memberId = '', scope = '' } = {}) {
  const params = new URLSearchParams();
  params.append('action', 'history');
  if (month) params.append('month', month);
  if (memberId) params.append('memberId', memberId);
  if (scope) params.append('scope', scope);
  return await apiRequest(`/payouts.php?${params.toString()}`);
}

// ------------------------------------------------------------------------------
// 5.2 VALES & ADIANTAMENTOS SALARIAIS DE COLABORADORES (FIN-05)
// ------------------------------------------------------------------------------
export async function apiGetSalaryAdvances(monthKey, memberId = '', options = {}) {
  const params = new URLSearchParams();
  if (monthKey) params.append('month', monthKey);
  if (memberId) params.append('memberId', memberId);
  if (options && options.startDate) params.append('startDate', options.startDate);
  if (options && options.endDate) params.append('endDate', options.endDate);
  const q = params.toString() ? `?${params.toString()}` : '';

  try {
    const res = await apiRequest(`/advances.php${q}`);
    if (res && res.success && Array.isArray(res.advances)) {
      // Salva no cache local offline
      try {
        const cacheKey = `gestormf_advances_${monthKey || 'all'}`;
        localStorage.setItem(cacheKey, JSON.stringify(res.advances));
      } catch (_) {}
      return res;
    }
    return res;
  } catch (err) {
    // Fallback offline a partir do localStorage
    try {
      const cacheKey = `gestormf_advances_${monthKey || 'all'}`;
      const cached = localStorage.getItem(cacheKey);
      if (cached) {
        let list = JSON.parse(cached);
        if (memberId) {
          list = list.filter((a) => String(a.memberId) === String(memberId));
        }
        return { success: true, advances: list, fromCache: true };
      }
    } catch (_) {}
    return { success: false, advances: [], error: err.message };
  }
}

export async function apiSaveSalaryAdvance(advanceData) {
  try {
    const res = await apiRequest('/advances.php', {
      method: 'POST',
      body: JSON.stringify(advanceData)
    });
    // Atualiza cache local offline
    if (res && res.success && res.advance) {
      try {
        const monthKey = res.advance.monthKey || advanceData.monthKey;
        const cacheKey = `gestormf_advances_${monthKey || 'all'}`;
        const cached = localStorage.getItem(cacheKey);
        let list = cached ? JSON.parse(cached) : [];
        const idx = list.findIndex((a) => a.id === res.advance.id);
        if (idx >= 0) {
          list[idx] = res.advance;
        } else {
          list.unshift(res.advance);
        }
        localStorage.setItem(cacheKey, JSON.stringify(list));
      } catch (_) {}
    }
    return res;
  } catch (err) {
    // Modo offline simulado
    try {
      const monthKey = advanceData.monthKey || (advanceData.date ? advanceData.date.slice(0, 7) : new Date().toISOString().slice(0, 7));
      const simulated = {
        id: advanceData.id || `adv-local-${Date.now()}`,
        memberId: advanceData.memberId,
        monthKey,
        date: advanceData.date || new Date().toISOString().slice(0, 10),
        amount: Number(advanceData.amount) || 0,
        description: advanceData.description || 'Adiantamento de Salário',
        paymentMethod: advanceData.paymentMethod || 'PIX',
        registeredBy: 'Local (Offline)',
        registeredById: 'local',
        receiptUrl: advanceData.receiptUrl || '',
        status: 'Concedido',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };
      const cacheKey = `gestormf_advances_${monthKey || 'all'}`;
      const cached = localStorage.getItem(cacheKey);
      let list = cached ? JSON.parse(cached) : [];
      list.unshift(simulated);
      localStorage.setItem(cacheKey, JSON.stringify(list));
      return { success: true, advance: simulated, fromLocal: true };
    } catch (_) {
      return { success: false, error: err.message };
    }
  }
}

export async function apiDeleteSalaryAdvance(advanceId) {
  try {
    const res = await apiRequest(`/advances.php?id=${encodeURIComponent(advanceId)}`, {
      method: 'DELETE'
    });
    return res;
  } catch (err) {
    return { success: false, error: err.message };
  }
}

export async function apiAttachSalaryAdvanceReceipt(advanceId, receiptDataUrl) {
  try {
    const res = await apiRequest('/advances.php', {
      method: 'POST',
      body: JSON.stringify({
        action: 'attach_receipt',
        id: advanceId,
        receiptUrl: receiptDataUrl
      })
    });
    return res;
  } catch (err) {
    return { success: false, error: err.message };
  }
}

// ------------------------------------------------------------------------------
// 6. TRILHA DE AUDITORIA (AUDIT LOGS)
// ------------------------------------------------------------------------------
export async function apiGetAuditLogs(module = '', search = '', limit = 100, user = '') {
  const params = { module, search, limit };
  if (user) params.user = user;
  const query = new URLSearchParams(params).toString();
  return await apiRequest(`/audit.php?${query}`);
}

// ------------------------------------------------------------------------------
// 7. LOCALIZAÇÃO GPS CONSENTIDO EM TEMPO REAL
// ------------------------------------------------------------------------------
export async function apiSendGpsLocation(locationData) {
  return await apiRequest('/gps.php?action=update', {
    method: 'POST',
    body: JSON.stringify(locationData)
  });
}

export async function apiStopGpsLocation(memberId) {
  return await apiRequest('/gps.php?action=stop', {
    method: 'POST',
    body: JSON.stringify({ memberId, isActive: false })
  });
}

export async function apiGetBackgroundGpsCredentials() {
  const res = await apiRequest('/gps.php?action=bg_credentials');
  if (res && res.success) {
    if (res.csrfToken) setCsrfToken(res.csrfToken);
    if (res.token) setAuthToken(res.token);
  }
  return res;
}

export async function apiGetActiveGpsLocations() {
  return await apiRequest('/gps.php?action=active');
}

// ------------------------------------------------------------------------------
// 8. BACKUP E RESTAURAÇÃO TESTADA
// ------------------------------------------------------------------------------
export async function apiGetBackupStats() {
  return await apiRequest('/backup.php?action=stats');
}

export async function apiRestoreBackup(backupFileOrJson) {
  if (typeof FormData !== 'undefined' && (backupFileOrJson instanceof File || backupFileOrJson instanceof Blob)) {
    const formData = new FormData();
    formData.append('backup_file', backupFileOrJson, backupFileOrJson.name || 'backup.json');
    return await apiRequest('/backup.php?action=restore', {
      method: 'POST',
      body: formData
    });
  }
  return await apiRequest('/backup.php?action=restore', {
    method: 'POST',
    body: JSON.stringify(backupFileOrJson)
  });
}

export async function apiDownloadFullJsonBackup() {
  const csrf = getCsrfToken();
  const headers = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(csrf ? { 'X-CSRF-Token': csrf } : {})
  };

  const res = await fetch(`${API_BASE}/backup.php?action=export_json&_t=${Date.now()}`, {
    credentials: 'include',
    headers
  });

  if (!res.ok) {
    let errMsg = 'Falha ao baixar backup completo em JSON do servidor.';
    try {
      const errJson = await res.json();
      if (errJson?.error) errMsg = errJson.error;
    } catch (_) {}
    throw new Error(errMsg);
  }

  const blob = await res.blob();
  const filename = `gestormf_backup_total_${new Date().toISOString().slice(0, 10)}.json`;
  const blobUrl = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(blobUrl);
  return { filename, sizeBytes: blob.size };
}

export async function apiDownloadBackup() {
  const csrf = getCsrfToken();
  const headers = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(csrf ? { 'X-CSRF-Token': csrf } : {})
  };

  const res = await fetch(`${API_BASE}/backup.php?action=download&_t=${Date.now()}`, {
    credentials: 'include',
    headers
  });

  if (!res.ok) {
    let errMsg = 'Falha ao baixar snapshot do banco de dados. Verifique suas credenciais.';
    try {
      const errJson = await res.json();
      if (errJson?.error) errMsg = errJson.error;
    } catch (_) {}
    throw new Error(errMsg);
  }

  const blob = await res.blob();
  const filename = `gestormf_snapshot_${new Date().toISOString().slice(0, 10)}.enc.json`;
  const blobUrl = window.URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = blobUrl;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.URL.revokeObjectURL(blobUrl);
  return { filename, sizeBytes: blob.size };
}

export function getBackupDownloadUrl() {
  return `${API_BASE}/backup.php?action=download`;
}

// ------------------------------------------------------------------------------
// 10. WEB PUSH NOTIFICATIONS (PWA)
// ------------------------------------------------------------------------------
export async function apiRegisterPushSubscription(subscription) {
  const subData = subscription.toJSON ? subscription.toJSON() : subscription;
  return await apiRequest('/push.php?action=subscribe', {
    method: 'POST',
    body: JSON.stringify({
      endpoint: subData.endpoint,
      keys: subData.keys || {}
    })
  });
}

export async function apiUnsubscribePush(endpoint) {
  return await apiRequest('/push.php?action=unsubscribe', {
    method: 'POST',
    body: JSON.stringify({ endpoint })
  });
}

// ------------------------------------------------------------------------------
// 9. ATUALIZAÇÃO EM TEMPO REAL ULTRA-RÁPIDA (POLLING INTELIGENTE SEM F5)
// ------------------------------------------------------------------------------
export function subscribeToRealtimeSync(onUpdate) {
  let isSubscribed = true;
  let currentVersion = 0;
  let pollInterval = null;

  const checkSync = async () => {
    if (!isSubscribed) return;
    try {
      const res = await apiRequest(`/sync.php?version=${currentVersion}`);
      if (res && res.changed && res.version !== currentVersion) {
        currentVersion = res.version;
        onUpdate(res);
      }
    } catch (e) {
      // network silence
    }
  };

  // 1. Checagem imediata inicial
  checkSync();

  // 2. Loop de polling leve a cada 3 segundos (resposta de 3ms na HostGator)
  pollInterval = setInterval(checkSync, 3000);

  // 3. Ao reativar a aba no celular (destravar tela ou trocar de app), checa na mesma fração de segundo!
  const handleVisibility = () => {
    if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
      checkSync();
    }
  };
  const handleFocus = () => {
    checkSync();
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
  }

  return () => {
    isSubscribed = false;
    if (pollInterval) {
      clearInterval(pollInterval);
    }
    if (typeof window !== 'undefined') {
      window.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
    }
  };
}

// ==============================================================================
// 12. SISTEMA DE COMUNICADOS E MENSAGENS INTERNAS (ADMIN / GESTOR -> TODOS OU INDIVIDUAL)
// ==============================================================================
export async function apiGetMessages() {
  return await apiRequest('/messages.php?action=list');
}

export async function apiSendMessage(messageData) {
  return await apiRequest('/messages.php?action=send', {
    method: 'POST',
    body: JSON.stringify(messageData),
  });
}

export async function apiMarkMessageRead(messageId) {
  return await apiRequest('/messages.php?action=mark_read', {
    method: 'POST',
    body: JSON.stringify({ messageId }),
  });
}

export async function apiDeleteMessage(messageId) {
  return await apiRequest(`/messages.php?action=delete&id=${encodeURIComponent(messageId)}`, {
    method: 'POST',
    body: JSON.stringify({ messageId }),
  });
}

export async function apiDismissAllMessages() {
  return await apiRequest('/messages.php?action=dismiss_all', {
    method: 'POST',
    body: JSON.stringify({}),
  });
}

// ==============================================================================
// 13. SISTEMA COMERCIAL MEGA PRINT (ORÇAMENTOS, VENDAS, PRODUTOS & CLIENTES)
// ==============================================================================
export async function apiGetMegaPrintData(company = 'megaprint') {
  const c = encodeURIComponent(company || 'megaprint');
  return await apiRequest(`/megaprint.php?action=bootstrap&company=${c}`);
}

export async function apiSaveMegaPrintQuote(quoteData, company = 'megaprint') {
  const target = quoteData?.company || company || 'megaprint';
  return await apiRequest(`/megaprint.php?action=save_quote&company=${encodeURIComponent(target)}`, {
    method: 'POST',
    body: JSON.stringify({ ...quoteData, company: target }),
  });
}

export async function apiDeleteMegaPrintQuote(quoteId, company = 'megaprint') {
  const target = company || 'megaprint';
  return await apiRequest(`/megaprint.php?action=delete_quote&company=${encodeURIComponent(target)}`, {
    method: 'POST',
    body: JSON.stringify({ id: quoteId, company: target }),
  });
}

export async function apiConvertQuoteToSale(quoteId, extraData = {}, company = 'megaprint') {
  const target = extraData?.company || company || 'megaprint';
  return await apiRequest(`/megaprint.php?action=convert_to_sale&company=${encodeURIComponent(target)}`, {
    method: 'POST',
    body: JSON.stringify({ quote_id: quoteId, ...extraData, company: target }),
  });
}

export async function apiCreateDirectSale(saleData, company = 'megaprint') {
  const target = saleData?.company || company || 'megaprint';
  return await apiRequest(`/megaprint.php?action=save_direct_sale&company=${encodeURIComponent(target)}`, {
    method: 'POST',
    body: JSON.stringify({ ...saleData, company: target }),
  });
}

export async function apiUpdateSaleStatus(saleId, statusData = {}, company = 'megaprint') {
  const target = statusData?.company || company || 'megaprint';
  return await apiRequest(`/megaprint.php?action=update_sale_status&company=${encodeURIComponent(target)}`, {
    method: 'POST',
    body: JSON.stringify({ id: saleId, ...statusData, company: target }),
  });
}

export async function apiDeleteMegaPrintSale(saleId, company = 'megaprint') {
  const target = company || 'megaprint';
  return await apiRequest(`/megaprint.php?action=delete_sale&company=${encodeURIComponent(target)}`, {
    method: 'POST',
    body: JSON.stringify({ id: saleId, company: target }),
  });
}

export async function apiSaveMegaPrintItem(itemData, company = 'megaprint') {
  const target = itemData?.company || company || 'megaprint';
  return await apiRequest(`/megaprint.php?action=save_item&company=${encodeURIComponent(target)}`, {
    method: 'POST',
    body: JSON.stringify({ ...itemData, company: target }),
  });
}

export async function apiDeleteMegaPrintItem(itemId, company = 'megaprint') {
  const target = company || 'megaprint';
  return await apiRequest(`/megaprint.php?action=delete_item&company=${encodeURIComponent(target)}`, {
    method: 'POST',
    body: JSON.stringify({ id: itemId, company: target }),
  });
}

export async function apiSaveMegaPrintClient(clientData, company = 'megaprint') {
  const target = clientData?.company || company || 'megaprint';
  return await apiRequest(`/megaprint.php?action=save_client&company=${encodeURIComponent(target)}`, {
    method: 'POST',
    body: JSON.stringify({ ...clientData, company: target }),
  });
}

export async function apiDeleteMegaPrintClient(clientId, company = 'megaprint') {
  const target = company || 'megaprint';
  return await apiRequest(`/megaprint.php?action=delete_client&company=${encodeURIComponent(target)}`, {
    method: 'POST',
    body: JSON.stringify({ id: clientId, company: target }),
  });
}

export async function apiSeedMegaPrintDefaultItems(company = 'megaprint') {
  const target = company || 'megaprint';
  return await apiRequest(`/megaprint.php?action=seed_default_items&company=${encodeURIComponent(target)}`, {
    method: 'POST',
    body: JSON.stringify({ company: target }),
  });
}

export async function apiSaveMegaPrintPurchase(purchaseData, company = 'megaprint') {
  const target = purchaseData?.company || company || 'megaprint';
  return await apiRequest(`/megaprint.php?action=save_purchase&company=${encodeURIComponent(target)}`, {
    method: 'POST',
    body: JSON.stringify({ ...purchaseData, company: target }),
  });
}

export async function apiDeleteMegaPrintPurchase(purchaseId, company = 'megaprint') {
  const target = company || 'megaprint';
  return await apiRequest(`/megaprint.php?action=delete_purchase&company=${encodeURIComponent(target)}`, {
    method: 'POST',
    body: JSON.stringify({ id: purchaseId, company: target }),
  });
}

export async function apiSaveMegaPrintStockItem(stockData, company = 'megaprint') {
  const target = stockData?.company || company || 'megaprint';
  return await apiRequest(`/megaprint.php?action=save_stock_item&company=${encodeURIComponent(target)}`, {
    method: 'POST',
    body: JSON.stringify({ ...stockData, company: target }),
  });
}

export async function apiAdjustMegaPrintStock(adjustData, company = 'megaprint') {
  const target = adjustData?.company || company || 'megaprint';
  return await apiRequest(`/megaprint.php?action=adjust_stock&company=${encodeURIComponent(target)}`, {
    method: 'POST',
    body: JSON.stringify({ ...adjustData, company: target }),
  });
}

export async function apiDeleteMegaPrintStockItem(stockId, company = 'megaprint') {
  const target = company || 'megaprint';
  return await apiRequest(`/megaprint.php?action=delete_stock_item&company=${encodeURIComponent(target)}`, {
    method: 'POST',
    body: JSON.stringify({ id: stockId, company: target }),
  });
}

// Registro automático de documentos oficiais emitidos (Extratos, Folhas e Relatórios)
export async function apiRegisterIssuedDocument(documentData) {
  return await apiRequest('/documents.php?action=register', {
    method: 'POST',
    body: JSON.stringify(documentData),
  });
}

// ------------------------------------------------------------------------------
// ASSISTENTE INTELIGENTE MEGA (GEMINI + DADOS REAIS)
// ------------------------------------------------------------------------------
export async function apiGetMegaStatus() {
  return await apiRequest('/mega_chat.php');
}

export async function apiSendMegaChat({ message, history = [], context = {} }) {
  return await apiRequest('/mega_chat.php', {
    method: 'POST',
    body: JSON.stringify({ message, history, context }),
  });
}

// ------------------------------------------------------------------------------
// BANCO DE DADOS & AVALIAÇÕES DE FREELANCERS (ADMIN / GESTOR)
// ------------------------------------------------------------------------------
export async function apiGetFreelancers() {
  return await apiRequest('/freelancers.php?action=list');
}

export async function apiSaveFreelancer(freelancerData) {
  return await apiRequest('/freelancers.php?action=save', {
    method: 'POST',
    body: JSON.stringify(freelancerData),
  });
}

export async function apiDeleteFreelancer(id) {
  return await apiRequest('/freelancers.php?action=delete', {
    method: 'POST',
    body: JSON.stringify({ id }),
  });
}

export async function apiSaveFreelancerReview(reviewData) {
  return await apiRequest('/freelancers.php?action=save_review', {
    method: 'POST',
    body: JSON.stringify(reviewData),
  });
}

export async function apiDeleteFreelancerReview(id) {
  return await apiRequest('/freelancers.php?action=delete_review', {
    method: 'POST',
    body: JSON.stringify({ id }),
  });
}

export async function apiImportFreelancersBatch(freelancers = []) {
  return await apiRequest('/freelancers.php?action=import_batch', {
    method: 'POST',
    body: JSON.stringify({ freelancers }),
  });
}

// ------------------------------------------------------------------------------
// ESCALA SEMANAL COMERCIAL (FOLGA SEGUNDA <-> TRABALHO SÁBADO — A PARTIR DE 04/01/2027)
// ------------------------------------------------------------------------------
export async function apiGetWorkSchedules() {
  return await apiRequest('/work_schedules.php?action=list');
}

export async function apiSaveWorkSchedule(scheduleData) {
  return await apiRequest('/work_schedules.php?action=save', {
    method: 'POST',
    body: JSON.stringify(scheduleData),
  });
}




