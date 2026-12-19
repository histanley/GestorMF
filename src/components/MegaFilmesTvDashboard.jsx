import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import {
  Film,
  Camera,
  MapPin,
  Clock,
  Users,
  Car,
  Maximize2,
  Minimize2,
  Sun,
  Moon,
  ZoomIn,
  RefreshCw,
  AlertTriangle,
  CheckCircle2,
  Radio,
  CalendarDays,
  Scissors,
  Hourglass,
  Video,
  Volume2,
  VolumeX,
  CalendarRange,
  Sparkles,
  Check,
} from 'lucide-react';
import { apiGetMissions, apiGetMembers, apiGetWorkSchedules } from '../utils/api';
import { computeMissionAutoStatus, getMissionCode } from '../utils/geo';
import {
  getEffectiveScheduleWeekStartIso,
  getSaturdayOfWeekIso,
  missionHasAnyTotem,
  missionHasAnyPlataforma360,
} from '../utils/workHours';
import {
  normalizeMissionMultiEditors,
  getMissionEditionDeliverySummary,
  resolveMissionEditors,
} from '../utils/postProduction';
import './MegaFilmesTvDashboard.css';

const WEEKDAYS = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado'];
const FIELD_STATUSES = ['Em Preparo', 'Em Deslocamento', 'Em Rota', 'Em Execução'];

let sharedFilmesAudioCtx = null;

function getFilmesAudioContext() {
  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  if (!AudioCtx) return null;
  if (!sharedFilmesAudioCtx || sharedFilmesAudioCtx.state === 'closed') {
    sharedFilmesAudioCtx = new AudioCtx();
  }
  if (sharedFilmesAudioCtx.state === 'suspended') {
    sharedFilmesAudioCtx.resume().catch(() => {});
  }
  return sharedFilmesAudioCtx;
}

function playFilmesNoveltyChime(kind = 'new') {
  try {
    const ctx = getFilmesAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = kind === 'new' ? [587.33, 739.99, 880] : [659.25, 880];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.14);
      gain.gain.setValueAtTime(0.001, now + idx * 0.14);
      gain.gain.exponentialRampToValueAtTime(0.2, now + idx * 0.14 + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.34);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.14);
      osc.stop(now + idx * 0.14 + 0.36);
    });
  } catch {
    // Ignora bloqueio de autoplay do navegador
  }
}

function isoDate(offsetDays = 0, base = new Date()) {
  const d = new Date(base);
  if (offsetDays) d.setDate(d.getDate() + offsetDays);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function parseLocal(dateStr, timeStr, fallbackTime = '00:00') {
  const clean = String(dateStr || '').split('T')[0];
  const [y, m, d] = clean.split('-').map(Number);
  if (!y || !m || !d) return null;
  const [hh, mm] = String(timeStr || fallbackTime).split(':').map(Number);
  return new Date(y, m - 1, d, Number.isFinite(hh) ? hh : 0, Number.isFinite(mm) ? mm : 0, 0, 0);
}

function getStart(m) {
  return parseLocal(m.date, m.eventStartTime || m.departureTime, '08:00');
}

function getEnd(m) {
  const start = getStart(m);
  const endDateStr = m.isMultiDay && m.endDate ? m.endDate : m.date;
  const candidate = m.actualReturnTime || m.returnTimeEstimated || m.arrivalTimeEstimated;
  let end = candidate ? parseLocal(endDateStr, candidate) : null;
  if (end && start && end <= start) end = new Date(end.getTime() + 86400000);
  if (!end && start) end = new Date(start.getTime() + 2 * 3600000);
  return end;
}

function fmtDateShort(dateStr) {
  const clean = String(dateStr || '').split('T')[0].split('-');
  if (clean.length !== 3) return '';
  return `${clean[2]}/${clean[1]}`;
}

function weekdayOf(dateStr) {
  const d = parseLocal(dateStr, '12:00');
  return d ? WEEKDAYS[d.getDay()] : '';
}

function fmtCountdown(ms) {
  const abs = Math.abs(ms);
  const totalMin = Math.floor(abs / 60000);
  const days = Math.floor(totalMin / 1440);
  const hours = Math.floor((totalMin % 1440) / 60);
  const mins = totalMin % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${String(mins).padStart(2, '0')}min`;
  return `${mins} min`;
}

function initials(name) {
  const parts = String(name || '?').trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || '?';
}

function firstName(name) {
  return String(name || '').trim().split(/\s+/)[0] || '';
}

function friendlyName(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (parts.length <= 1) return parts[0] || '';
  if (parts[0].length <= 4) return `${parts[0]} ${parts[1]}`;
  return parts[0];
}

function isMegaFilmesMember(m) {
  if (!m || m.active === false) return false;
  if (!String(m.name || '').trim()) return false;
  return !String(m.company || '').toLowerCase().includes('print');
}

function missionTeam(m, members) {
  const driverIds = new Set();
  (Array.isArray(m.vehicleAllocations) ? m.vehicleAllocations : []).forEach((a) => {
    if (a?.driverId) driverIds.add(String(a.driverId));
  });
  if (m.driverId) driverIds.add(String(m.driverId));

  const ids = new Set();
  driverIds.forEach((id) => ids.add(id));
  (Array.isArray(m.teamIds) ? m.teamIds : []).forEach((id) => ids.add(String(id)));

  const list = [];
  ids.forEach((id) => {
    const mem = members.find((x) => String(x.id) === id);
    if (mem) {
      list.push({
        id: String(mem.id),
        name: mem.name,
        displayName: friendlyName(mem.name),
        photoUrl: mem.photoUrl || '',
        isDriver: driverIds.has(String(mem.id)),
        isGuest: false,
      });
    }
  });

  // Inclui freelancers / convidados externos escalados na missão
  const guests = Array.isArray(m.guests) ? m.guests : [];
  guests.forEach((g, idx) => {
    const gName = typeof g === 'string' ? g.trim() : String(g?.name || '').trim();
    if (!gName) return;
    list.push({
      id: `guest-${g?.freelancerId || idx}-${gName}`,
      name: gName,
      displayName: friendlyName(gName),
      photoUrl: typeof g === 'object' ? (g?.photoUrl || '') : '',
      isDriver: false,
      isGuest: true,
    });
  });

  // Motoristas primeiro, depois equipe interna e por fim freelancers
  list.sort((a, b) => {
    if (a.isDriver !== b.isDriver) return a.isDriver ? -1 : 1;
    if (a.isGuest !== b.isGuest) return a.isGuest ? 1 : -1;
    return a.displayName.localeCompare(b.displayName, 'pt-BR');
  });

  return list;
}

function vehicleLabel(m) {
  if (m.vehicleName) return m.vehicleName;
  if (m.vehicle && m.vehicle.name) return m.vehicle.name;
  const a = Array.isArray(m.vehicleAllocations) ? m.vehicleAllocations[0] : null;
  return a?.vehicleName || a?.name || '';
}

function deadlineInfo(m, now) {
  if (!m.deliveryDeadlineDate) return null;
  const dl = parseLocal(m.deliveryDeadlineDate, m.deliveryDeadlineTime || '18:00');
  if (!dl) return null;
  const diff = dl.getTime() - now.getTime();
  const today = isoDate(0, now);
  const tomorrow = isoDate(1, now);
  const timeLbl = m.deliveryDeadlineTime || '18:00';
  if (diff < 0) {
    return { tone: 'late', label: `Atrasado há ${fmtCountdown(diff)}`, sub: `${fmtDateShort(m.deliveryDeadlineDate)} às ${timeLbl}` };
  }
  if (m.deliveryDeadlineDate === today) {
    return { tone: 'today', label: `Entrega HOJE às ${timeLbl}`, sub: `faltam ${fmtCountdown(diff)}` };
  }
  if (m.deliveryDeadlineDate === tomorrow) {
    return { tone: 'soon', label: `Entrega amanhã às ${timeLbl}`, sub: fmtDateShort(m.deliveryDeadlineDate) };
  }
  return { tone: 'ok', label: `Entrega ${fmtDateShort(m.deliveryDeadlineDate)} às ${timeLbl}`, sub: `em ${fmtCountdown(diff)}` };
}

export default function MegaFilmesTvDashboard({ theme: appTheme = 'dark' }) {
  const [missions, setMissions] = useState([]);
  const [members, setMembers] = useState([]);
  const [workSchedules, setWorkSchedules] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [syncError, setSyncError] = useState(false);
  const [lastSyncAt, setLastSyncAt] = useState(null);
  const [clock, setClock] = useState(() => new Date());
  const [tick, setTick] = useState(() => new Date());
  const [isFullscreen, setIsFullscreen] = useState(false);

  const [tvTheme, setTvTheme] = useState(() => {
    try {
      return localStorage.getItem('mftv_theme') || (appTheme === 'light' ? 'light' : 'dark');
    } catch {
      return 'dark';
    }
  });
  const [largeScale, setLargeScale] = useState(() => {
    try {
      return localStorage.getItem('mftv_large_scale') === '1';
    } catch {
      return false;
    }
  });
  const [soundEnabled, setSoundEnabled] = useState(() => {
    try {
      const saved = localStorage.getItem('mftv_sound_enabled');
      return saved === null ? true : saved === '1';
    } catch {
      return true;
    }
  });
  const [noveltyNotice, setNoveltyNotice] = useState(null);
  const noveltyTimerRef = useRef(null);
  const knownSnapshotRef = useRef(null);

  const bodyRefs = useRef({});

  useEffect(() => {
    document.title = 'Painel TV — Serviços MegaFilmes';
  }, []);

  useEffect(() => {
    try { localStorage.setItem('mftv_theme', tvTheme); } catch {}
  }, [tvTheme]);
  useEffect(() => {
    try { localStorage.setItem('mftv_large_scale', largeScale ? '1' : '0'); } catch {}
  }, [largeScale]);
  useEffect(() => {
    try { localStorage.setItem('mftv_sound_enabled', soundEnabled ? '1' : '0'); } catch {}
  }, [soundEnabled]);

  useEffect(() => {
    const unlock = () => {
      if (soundEnabled) getFilmesAudioContext();
    };
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [soundEnabled]);

  useEffect(() => () => {
    if (noveltyTimerRef.current) clearTimeout(noveltyTimerRef.current);
  }, []);

  useEffect(() => {
    const t = setInterval(() => setClock(new Date()), 1000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    const t = setInterval(() => setTick(new Date()), 20000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {});
    } else {
      document.exitFullscreen?.().catch(() => {});
    }
  };

  const fetchAll = useCallback(async (manual = false) => {
    if (manual) setIsLoading(true);
    try {
      const [mRes, memRes, wsRes] = await Promise.all([
        apiGetMissions(),
        apiGetMembers(),
        apiGetWorkSchedules().catch(() => null),
      ]);
      if (mRes && mRes.success && Array.isArray(mRes.missions)) {
        const mems = memRes && memRes.success && Array.isArray(memRes.members) ? memRes.members : [];
        const now = new Date();
        const normalizedMissions = mRes.missions.map((m) => {
          const normalized = normalizeMissionMultiEditors(m, mems);
          return { ...normalized, missionStatus: computeMissionAutoStatus(normalized, now) };
        });

        const nextMissionMap = new Map();
        normalizedMissions.forEach((m) => {
          const summary = getMissionEditionDeliverySummary(m, mems);
          nextMissionMap.set(String(m.id), {
            title: m.description || m.title || 'Missão',
            status: m.missionStatus || 'Agendada',
            editionStatus: m.editionStatus || '',
            deliveredCount: summary.deliveredCount || 0,
          });
        });

        if (knownSnapshotRef.current !== null) {
          let detectedKind = null;
          let detectedMsg = null;
          const prev = knownSnapshotRef.current;

          nextMissionMap.forEach((curr, id) => {
            const old = prev.missions.get(id);
            if (!old) {
              if (curr.status !== 'Cancelada') {
                detectedKind = 'new';
                detectedMsg = `Nova pauta agendada: ${curr.title}`;
              }
            } else if (old.status !== curr.status) {
              if (!detectedKind) detectedKind = 'update';
              detectedMsg = detectedMsg || `${curr.title} → ${curr.status}`;
            } else if (old.deliveredCount !== curr.deliveredCount || old.editionStatus !== curr.editionStatus) {
              if (!detectedKind) detectedKind = 'update';
              detectedMsg = detectedMsg || `Atualização na pós-produção: ${curr.title}`;
            }
          });

          if (detectedKind) {
            if (soundEnabled) playFilmesNoveltyChime(detectedKind);
            if (detectedMsg) {
              setNoveltyNotice(detectedMsg);
              if (noveltyTimerRef.current) clearTimeout(noveltyTimerRef.current);
              noveltyTimerRef.current = setTimeout(() => setNoveltyNotice(null), 6500);
            }
          }
        }

        knownSnapshotRef.current = {
          missions: nextMissionMap,
        };

        setMembers(mems);
        setMissions(normalizedMissions);
        setSyncError(false);
        setLastSyncAt(new Date());
      } else {
        setSyncError(true);
      }
      if (wsRes && wsRes.success && Array.isArray(wsRes.schedules)) {
        setWorkSchedules(wsRes.schedules);
      }
    } catch {
      setSyncError(true);
    } finally {
      setIsLoading(false);
    }
  }, [soundEnabled]);

  useEffect(() => {
    fetchAll(true);
    const t = setInterval(() => fetchAll(false), 20000);
    return () => clearInterval(t);
  }, [fetchAll]);

  const data = useMemo(() => {
    const now = tick;
    const today = isoDate(0, now);
    const tomorrow = isoDate(1, now);
    const limit = isoDate(8, now);

    const live = missions.filter((m) => m.missionStatus !== 'Cancelada');

    const inField = live
      .filter((m) => FIELD_STATUSES.includes(m.missionStatus))
      .sort((a, b) => (getStart(a)?.getTime() || 0) - (getStart(b)?.getTime() || 0));

    const todayList = live
      .filter((m) => m.date === today || (m.isMultiDay && m.endDate && m.date <= today && m.endDate >= today))
      .filter((m) => !FIELD_STATUSES.includes(m.missionStatus))
      .sort((a, b) => (getStart(a)?.getTime() || 0) - (getStart(b)?.getTime() || 0));

    const tomorrowList = live
      .filter((m) => m.date === tomorrow)
      .sort((a, b) => (getStart(a)?.getTime() || 0) - (getStart(b)?.getTime() || 0));

    const upcoming = live
      .filter((m) => m.date > tomorrow && m.date < limit && m.missionStatus === 'Agendada')
      .sort((a, b) => (getStart(a)?.getTime() || 0) - (getStart(b)?.getTime() || 0));

    const isFinished = (m) => ['Finalizada', 'Finalizado', 'Concluída'].includes(m.missionStatus);

    const editing = [];
    const awaiting = [];
    live.forEach((m) => {
      if (isFinished(m)) return;
      const sum = getMissionEditionDeliverySummary(m, members);
      if (!sum.hasPostProduction) return;
      const delivered =
        sum.isFullyDelivered || m.editionStatus === 'Edição Concluída' || m.editionStatus === 'Entregue';
      if (delivered) awaiting.push(m);
      else editing.push(m);
    });
    const byOldestMissionFirst = (a, b) => {
      const dateA = String(a.date || '9999-99-99').split('T')[0];
      const dateB = String(b.date || '9999-99-99').split('T')[0];
      if (dateA !== dateB) return dateA.localeCompare(dateB);
      const createdA = String(a.createdAt || a.created_at || '');
      const createdB = String(b.createdAt || b.created_at || '');
      if (createdA && createdB && createdA !== createdB) return createdA.localeCompare(createdB);
      const codeA = String(a.code || a.id || '');
      const codeB = String(b.code || b.id || '');
      return codeA.localeCompare(codeB, undefined, { numeric: true, sensitivity: 'base' });
    };

    const byDeadline = (a, b) => {
      const da = a.deliveryDeadlineDate ? `${a.deliveryDeadlineDate} ${a.deliveryDeadlineTime || '18:00'}` : '9999';
      const db = b.deliveryDeadlineDate ? `${b.deliveryDeadlineDate} ${b.deliveryDeadlineTime || '18:00'}` : '9999';
      const cmp = da.localeCompare(db);
      if (cmp !== 0) return cmp;
      return byOldestMissionFirst(a, b);
    };
    editing.sort(byDeadline);
    awaiting.sort(byDeadline);

    const overdueEditing = editing.filter((m) => {
      const dl = deadlineInfo(m, now);
      return dl && dl.tone === 'late';
    }).length;

    return {
      inField,
      todayList,
      tomorrowList,
      upcoming,
      editing,
      awaiting,
      overdueEditing,
      todayTotal: live.filter((m) => m.date === today).length,
    };
  }, [missions, members, tick]);

  // Rolagem automática suave das colunas (ping-pong) para leitura em TV sem interação
  useEffect(() => {
    const state = {};
    const timer = setInterval(() => {
      Object.entries(bodyRefs.current).forEach(([key, el]) => {
        if (!el) return;
        const max = el.scrollHeight - el.clientHeight;
        if (max <= 4) {
          el.scrollTop = 0;
          return;
        }
        const s = state[key] || (state[key] = { dir: 1, pause: 60 });
        if (s.pause > 0) {
          s.pause -= 1;
          return;
        }
        el.scrollTop += s.dir * 0.8;
        if (el.scrollTop >= max - 1) {
          s.dir = -1;
          s.pause = 90;
        } else if (el.scrollTop <= 0) {
          s.dir = 1;
          s.pause = 90;
        }
      });
    }, 40);
    return () => clearInterval(timer);
  }, []);

  const now = tick;
  const timeStr = clock.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  const dateStr = `${WEEKDAYS[clock.getDay()]}, ${clock.toLocaleDateString('pt-BR', { day: '2-digit', month: 'long', year: 'numeric' })}`;

  const renderCard = (m, mode) => {
    const team = missionTeam(m, members);
    const start = getStart(m);
    const end = getEnd(m);
    const vehicle = vehicleLabel(m);
    const code = getMissionCode(m, missions);
    const startLbl = m.eventStartTime || m.departureTime || '--:--';
    const endLbl = m.returnTimeEstimated || m.arrivalTimeEstimated || '';
    const hasTotem = missionHasAnyTotem(m);
    const has360 = missionHasAnyPlataforma360(m);

    let statusPill = null;
    let progress = null;
    let countdown = null;
    let tone = 'scheduled';

    if (mode === 'field') {
      tone = 'live';
      statusPill = m.missionStatus === 'Em Execução' ? 'AO VIVO • EM EXECUÇÃO' : m.missionStatus === 'Em Preparo' ? 'EM PREPARO' : 'A CAMINHO';
      if (start && end) {
        progress = Math.min(100, Math.max(0, ((now - start) / (end - start)) * 100));
        const left = end - now;
        countdown = left > 0 ? `Retorno em ${fmtCountdown(left)}` : 'Retorno previsto atingido';
      }
    } else if (mode === 'day') {
      const isDone = ['Finalizada', 'Finalizado', 'Concluída', 'Pendente'].includes(m.missionStatus);
      if (isDone) {
        tone = 'done';
        statusPill = 'CONCLUÍDA';
      } else if (start) {
        const diff = start - now;
        if (diff > 0) {
          countdown = `Começa em ${fmtCountdown(diff)}`;
          tone = diff < 3600000 ? 'soon' : 'scheduled';
          statusPill = diff < 3600000 ? 'INICIANDO EM BREVE' : 'AGENDADA';
        } else {
          statusPill = 'AGENDADA';
        }
      }
    } else {
      statusPill = weekdayOf(m.date).toUpperCase();
    }

    const progressPct = progress !== null ? Math.round(progress) : null;

    return (
      <article key={m.id} className={`mftv-card tone-${tone}`}>
        <div className="mftv-card-top">
          <div className="mftv-card-codes">
            <span className="mftv-code">#{code}</span>
            {hasTotem && <span className="mftv-addon-badge is-totem">+TOTEM</span>}
            {has360 && <span className="mftv-addon-badge is-360">+360º</span>}
          </div>
          {statusPill && (
            <span className={`mftv-pill pill-${tone}`}>
              {tone === 'live' && <span className="mftv-live-dot" />}
              {statusPill}
            </span>
          )}
        </div>

        <h3 className="mftv-card-title">{m.description || m.title || 'Serviço'}</h3>

        <div className="mftv-meta-strip">
          <div className="mftv-time-pill">
            <Clock size={14} />
            <strong>{startLbl}</strong>
            {endLbl && <span className="mftv-time-sep">→ {endLbl}</span>}
          </div>
          {mode === 'upcoming' && <span className="mftv-date-tag">{fmtDateShort(m.date)}</span>}
          {vehicle && (
            <span className="mftv-vehicle-pill" title={vehicle}>
              <Car size={13} />
              <span>{vehicle}</span>
            </span>
          )}
        </div>

        {m.locationName && (
          <div className="mftv-loc">
            <MapPin size={14} />
            <span>{m.locationName}</span>
          </div>
        )}

        {progress !== null && (
          <div className="mftv-live-telemetry">
            <div className="mftv-telemetry-head">
              <span className="mftv-telemetry-countdown">{countdown || 'Em andamento'}</span>
              <strong className="mftv-telemetry-pct">{progressPct}%</strong>
            </div>
            <div className="mftv-progress-track">
              <div className="mftv-progress-fill" style={{ width: `${Math.max(4, progress)}%` }}>
                <span className="mftv-progress-dot" />
              </div>
            </div>
            <div className="mftv-telemetry-times">
              <span>Início {startLbl}</span>
              {endLbl && <span>Previsão {endLbl}</span>}
            </div>
          </div>
        )}

        {progress === null && countdown && (
          <div className={`mftv-countdown-pill tone-${tone}`}>
            <Clock size={13} />
            <span>{countdown}</span>
          </div>
        )}

        {team.length > 0 && (
          <div className="mftv-crew-box">
            <div className="mftv-crew-head">
              <span><Users size={12} /> Equipe Escalada</span>
              <b>{team.length} {team.length === 1 ? 'pessoa' : 'pessoas'}</b>
            </div>
            <div className="mftv-crew-chips">
              {team.map((person) => (
                <span
                  key={person.id}
                  className={`mftv-crew-chip ${person.isDriver ? 'is-driver' : ''} ${person.isGuest ? 'is-guest' : ''}`}
                  title={person.name}
                >
                  <span className="mftv-crew-avatar">
                    {person.photoUrl ? (
                      <img src={person.photoUrl} alt={person.name} />
                    ) : (
                      initials(person.name)
                    )}
                  </span>
                  <span className="mftv-crew-name">{person.displayName}</span>
                  {person.isDriver && <span className="mftv-crew-role is-driver" title="Motorista">🚗</span>}
                  {person.isGuest && <span className="mftv-crew-role is-guest">Freela</span>}
                </span>
              ))}
            </div>
          </div>
        )}
      </article>
    );
  };

  const renderPostCard = (m, awaiting) => {
    const editors = resolveMissionEditors(m, members);
    const deliverySummary = getMissionEditionDeliverySummary(m, members);
    const dl = deadlineInfo(m, now);
    return (
      <article key={m.id} className={`mftv-card pp ${awaiting ? 'tone-awaiting' : `tone-pp-${dl?.tone || 'ok'}`}`}>
        <div className="mftv-card-top">
          <span className="mftv-code">#{getMissionCode(m, missions)}</span>
          <span className={`mftv-pill ${awaiting ? 'pill-awaiting' : `pill-pp-${dl?.tone || 'ok'}`}`}>
            {awaiting ? 'AGUARDANDO APROVAÇÃO' : dl?.tone === 'late' ? 'ATRASADO' : 'EM EDIÇÃO'}
          </span>
        </div>
        <h3 className="mftv-card-title">{m.description || 'Serviço'}</h3>
        {!awaiting && dl && (
          <div className={`mftv-deadline tone-${dl.tone}`}>
            <Hourglass size={15} />
            <div>
              <strong>{dl.label}</strong>
              <small>{dl.sub}</small>
            </div>
          </div>
        )}
        {awaiting && (
          <div className="mftv-deadline tone-awaiting">
            <CheckCircle2 size={15} />
            <div>
              <strong>Entregue pelos editores</strong>
              <small>Aguardando decisão da diretoria</small>
            </div>
          </div>
        )}
        {editors.length > 0 && (
          <div className="mftv-crew-box is-post">
            <div className="mftv-crew-head">
              <span><Scissors size={12} /> Pós-Produção</span>
              <b>{deliverySummary.deliveredCount}/{editors.length} entregues</b>
            </div>
            <div className="mftv-crew-chips">
              {editors.map((ed) => {
                const isDone = deliverySummary.deliveryMap?.[String(ed.id)]?.status === 'delivered';
                const taskShort = ed.postProdShortLabel || 'Vídeos';
                const isPhotos = String(taskShort).toLowerCase().includes('foto');
                return (
                  <span
                    key={ed.id}
                    className={`mftv-crew-chip is-editor ${isDone ? 'is-done' : ''}`}
                    title={`${ed.name} • ${ed.postProdLabel || 'Editar Vídeos'}`}
                  >
                    <span className="mftv-crew-avatar">
                      {ed.avatar ? <img src={ed.avatar} alt={ed.name} /> : initials(ed.name)}
                    </span>
                    <span className="mftv-crew-name">{friendlyName(ed.name)}</span>
                    <span className={`mftv-editor-task ${isPhotos ? 'is-photos' : 'is-videos'}`}>
                      {ed.postProdEmoji || (isPhotos ? '📷' : '🎬')} {taskShort}
                    </span>
                    {isDone && (
                      <span className="mftv-editor-done" title="Entregue">
                        <Check size={10} />
                      </span>
                    )}
                  </span>
                );
              })}
            </div>
          </div>
        )}
      </article>
    );
  };

  const empty = (icon, title, sub) => (
    <div className="mftv-empty">
      {icon}
      <strong>{title}</strong>
      <small>{sub}</small>
    </div>
  );

  const kpis = [
    {
      key: 'field',
      label: 'Em Campo Agora',
      value: data.inField.length,
      icon: <Radio size={19} />,
      tone: 'live',
      livePulse: data.inField.length > 0,
      sub:
        data.inField.length > 0
          ? 'Equipe(s) gravando ou em rota'
          : 'Nenhuma equipe externa agora',
      subHighlight: data.inField.length > 0,
    },
    {
      key: 'today',
      label: 'Serviços Hoje',
      value: data.todayTotal,
      icon: <Camera size={19} />,
      tone: 'gold',
      sub:
        data.todayList.length > 0
          ? `${data.todayList.length} pauta(s) na agenda do dia`
          : data.inField.length > 0
            ? 'Operação do dia em andamento'
            : 'Sem pautas pendentes hoje',
    },
    {
      key: 'upcoming',
      label: 'Próximos 7 Dias',
      value: data.upcoming.length + data.tomorrowList.length,
      icon: <CalendarDays size={19} />,
      tone: 'cyan',
      sub:
        data.tomorrowList.length > 0
          ? `${data.tomorrowList.length} p/ amanhã • ${data.upcoming.length} na semana`
          : `${data.upcoming.length} pauta(s) programada(s)`,
    },
    {
      key: 'editing',
      label: 'Em Edição',
      value: data.editing.length,
      icon: <Scissors size={19} />,
      tone: data.overdueEditing > 0 ? 'rose' : 'violet',
      alertBadge: data.overdueEditing > 0 ? `${data.overdueEditing} atraso` : null,
      sub:
        data.overdueEditing > 0
          ? `${data.overdueEditing} atrasada(s) na pós-produção`
          : data.editing.length > 0
            ? 'Todas dentro do prazo'
            : 'Fila de edição zerada',
      subHighlight: data.overdueEditing > 0,
    },
    {
      key: 'awaiting',
      label: 'Aguardando Aprovação',
      value: data.awaiting.length,
      icon: <CheckCircle2 size={19} />,
      tone: 'amber',
      sub:
        data.awaiting.length > 0
          ? 'Prontas p/ decisão da diretoria'
          : 'Nenhuma entrega pendente',
      subHighlight: data.awaiting.length > 0,
    },
  ];

  const tvScheduleInfo = useMemo(() => {
    const targetWeek = getEffectiveScheduleWeekStartIso(tick);
    const list = Array.isArray(workSchedules) ? workSchedules : [];
    const exact = list.find((s) => String(s.weekStartDate || '').slice(0, 10) === targetWeek);
    const fallbackUpcoming = !exact
      ? list
          .filter((s) => String(s.weekStartDate || '').slice(0, 10) >= targetWeek)
          .sort((a, b) => String(a.weekStartDate).localeCompare(String(b.weekStartDate)))[0]
      : null;
    const activeSchedule = exact || fallbackUpcoming || null;
    const weekStartIso = activeSchedule ? String(activeSchedule.weekStartDate).slice(0, 10) : targetWeek;
    const saturdayIso = getSaturdayOfWeekIso(weekStartIso);
    const offIds = new Set(
      (Array.isArray(activeSchedule?.mondayOffMemberIds) ? activeSchedule.mondayOffMemberIds : []).map(String)
    );
    // Apenas colaboradores ativos da MegaFilmes
    const megaFilmesMembers = (Array.isArray(members) ? members : [])
      .filter(isMegaFilmesMember)
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR'));

    const mondayOffMembers = megaFilmesMembers.filter((m) => offIds.has(String(m.id)));
    const saturdayOffMembers = megaFilmesMembers.filter((m) => !offIds.has(String(m.id)));

    return {
      weekStartIso,
      saturdayIso,
      hasSaved: Boolean(activeSchedule),
      notes: activeSchedule?.notes || '',
      mondayOffMembers,
      saturdayOffMembers,
    };
  }, [workSchedules, members, tick]);

  const dayGroups = [
    { label: 'Hoje', date: isoDate(0, now), list: data.todayList },
    { label: 'Amanhã', date: isoDate(1, now), list: data.tomorrowList },
  ];

  const upcomingByDate = {};
  data.upcoming.forEach((m) => {
    (upcomingByDate[m.date] = upcomingByDate[m.date] || []).push(m);
  });

  return (
    <div className={`mftv-root theme-${tvTheme} ${largeScale ? 'is-large' : ''}`}>
      <div className="mftv-wave-top" />

      <header className="mftv-header">
        <div className="mftv-brand">
          <div className="mftv-logo-showcase">
            <div className="mftv-logo-glow" aria-hidden="true" />
            <div className="mftv-logo-frame">
              <div className="mftv-logo-inner">
                <img
                  src={
                    tvTheme === 'light'
                      ? '/images/contract/header-logo.png'
                      : '/assets/megafilmes-logo-dark.png'
                  }
                  alt="Mega Filmes e Fotografia"
                  className="mftv-logo-img"
                />
              </div>
            </div>
          </div>
          <div className="mftv-brand-text">
            <h1>Painel de Serviços <em>• MegaFilmes</em></h1>
            <p>Produção audiovisual e fotografia — acompanhamento em tempo real</p>
          </div>
        </div>

        <div className="mftv-clock">
          <strong>{timeStr}</strong>
          <span>{dateStr}</span>
        </div>

        <div className="mftv-controls">
          <span className={`mftv-sync ${syncError ? 'is-error' : ''}`}>
            <span className="mftv-sync-dot" />
            {syncError
              ? 'Sem conexão'
              : lastSyncAt
                ? `Atualizado ${lastSyncAt.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
                : 'Sincronizando…'}
          </span>
          <button
            type="button"
            className={`mftv-sound-btn ${soundEnabled ? 'is-on' : ''}`}
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              if (next) playFilmesNoveltyChime('new');
            }}
            title={
              soundEnabled
                ? 'Aviso sonoro ATIVO: emite som quando houver novas pautas ou atualizações'
                : 'Aviso sonoro DESATIVADO: clique para ativar som de novidades'
            }
          >
            {soundEnabled ? <Volume2 size={16} /> : <VolumeX size={16} />}
            <span>{soundEnabled ? 'Som Ativo' : 'Sem Som'}</span>
          </button>
          <button type="button" onClick={() => fetchAll(true)} title="Atualizar agora">
            <RefreshCw size={16} className={isLoading ? 'spin' : ''} />
          </button>
          <button type="button" onClick={() => setLargeScale((v) => !v)} className={largeScale ? 'is-on' : ''} title="Ampliar textos para TV grande">
            <ZoomIn size={16} />
          </button>
          <button type="button" onClick={() => setTvTheme((t) => (t === 'dark' ? 'light' : 'dark'))} title="Alternar tema">
            {tvTheme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <button type="button" onClick={toggleFullscreen} title="Tela cheia">
            {isFullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          </button>
        </div>
        <div className="mftv-wave-bottom" />
      </header>

      {noveltyNotice && (
        <div className="mftv-novelty-toast" role="status" aria-live="polite">
          <Volume2 size={16} />
          <span>{noveltyNotice}</span>
        </div>
      )}

      <section className="mftv-kpis">
        {kpis.map((k) => (
          <div
            key={k.key}
            className={`mftv-kpi tone-${k.tone} ${k.livePulse ? 'is-live-active' : ''} ${k.alertBadge ? 'has-alert' : ''}`}
          >
            <div className="mftv-kpi-num-wrap">
              <strong className="mftv-kpi-val">{k.value}</strong>
            </div>

            <div className="mftv-kpi-content">
              <div className="mftv-kpi-top">
                <span className="mftv-kpi-label">{k.label}</span>
                <div className="mftv-kpi-icon">{k.icon}</div>
              </div>

              {(k.livePulse || k.alertBadge) && (
                <div className="mftv-kpi-pills">
                  {k.livePulse && (
                    <span className="mftv-kpi-mini-pill is-live">
                      <span className="mftv-kpi-live-dot" /> AO VIVO
                    </span>
                  )}
                  {k.alertBadge && (
                    <span className="mftv-kpi-mini-pill is-alert">{k.alertBadge}</span>
                  )}
                </div>
              )}

              <div className={`mftv-kpi-sub ${k.subHighlight ? 'is-highlight' : ''}`}>
                {k.sub}
              </div>
            </div>
          </div>
        ))}
      </section>

      <main className="mftv-board">
        {/* 1. EM CAMPO */}
        <section className="mftv-col col-live">
          <div className="mftv-col-head">
            <span className="mftv-col-icon"><Radio size={18} /></span>
            <div>
              <h2>Em Campo Agora</h2>
              <small>Equipes em preparo, deslocamento ou gravação</small>
            </div>
            <b>{data.inField.length}</b>
          </div>
          <div className="mftv-col-body" ref={(el) => { bodyRefs.current.field = el; }}>
            {data.inField.length === 0
              ? empty(<Camera size={34} />, 'Nenhuma equipe em campo', 'Quando uma missão começar ela aparece aqui ao vivo.')
              : data.inField.map((m) => renderCard(m, 'field'))}
          </div>
        </section>

        {/* 2. HOJE & AMANHÃ */}
        <section className="mftv-col col-day">
          <div className="mftv-col-head">
            <span className="mftv-col-icon"><CalendarDays size={18} /></span>
            <div>
              <h2>Agenda • Hoje &amp; Amanhã</h2>
              <small>Serviços programados para os próximos dois dias</small>
            </div>
            <b>{data.todayList.length + data.tomorrowList.length}</b>
          </div>
          <div className="mftv-col-body" ref={(el) => { bodyRefs.current.day = el; }}>
            {dayGroups.every((g) => g.list.length === 0)
              ? empty(<CalendarDays size={34} />, 'Agenda livre', 'Nenhum serviço pendente para hoje ou amanhã.')
              : dayGroups.map((g) => g.list.length > 0 && (
                  <div key={g.label} className="mftv-group">
                    <div className="mftv-group-label">
                      <strong>{g.label}</strong>
                      <span>{weekdayOf(g.date)} • {fmtDateShort(g.date)}</span>
                    </div>
                    {g.list.map((m) => renderCard(m, 'day'))}
                  </div>
                ))}
          </div>
        </section>

        {/* 3. PRÓXIMOS DIAS */}
        <section className="mftv-col col-next">
          <div className="mftv-col-head">
            <span className="mftv-col-icon"><Video size={18} /></span>
            <div>
              <h2>Próximos Dias</h2>
              <small>Agenda da semana</small>
            </div>
            <b>{data.upcoming.length}</b>
          </div>
          <div className="mftv-col-body" ref={(el) => { bodyRefs.current.next = el; }}>
            {data.upcoming.length === 0
              ? empty(<CalendarDays size={34} />, 'Sem serviços agendados', 'Nada marcado nos próximos 7 dias.')
              : Object.keys(upcomingByDate).sort().map((d) => (
                  <div key={d} className="mftv-group">
                    <div className="mftv-group-label">
                      <strong>{weekdayOf(d)}</strong>
                      <span>{fmtDateShort(d)}</span>
                    </div>
                    {upcomingByDate[d].map((m) => renderCard(m, 'upcoming'))}
                  </div>
                ))}
          </div>
        </section>

        {/* 4. PÓS-PRODUÇÃO */}
        <section className="mftv-col col-post">
          <div className="mftv-col-head">
            <span className="mftv-col-icon"><Scissors size={18} /></span>
            <div>
              <h2>Pós-Produção</h2>
              <small>Edições em andamento e prazos de entrega</small>
            </div>
            <b>{data.editing.length + data.awaiting.length}</b>
          </div>
          <div className="mftv-col-body" ref={(el) => { bodyRefs.current.post = el; }}>
            {data.editing.length + data.awaiting.length === 0
              ? empty(<CheckCircle2 size={34} />, 'Tudo entregue', 'Nenhuma edição pendente no momento.')
              : (
                <>
                  {data.editing.length > 0 && (
                    <div className="mftv-group">
                      <div className="mftv-group-label">
                        <strong>Em Edição</strong>
                        {data.overdueEditing > 0 && (
                          <span className="late"><AlertTriangle size={12} /> {data.overdueEditing} atrasada(s)</span>
                        )}
                      </div>
                      {data.editing.map((m) => renderPostCard(m, false))}
                    </div>
                  )}
                  {data.awaiting.length > 0 && (
                    <div className="mftv-group">
                      <div className="mftv-group-label">
                        <strong>Aguardando Aprovação</strong>
                      </div>
                      {data.awaiting.map((m) => renderPostCard(m, true))}
                    </div>
                  )}
                </>
              )}
          </div>
        </section>
      </main>

      <footer className="mftv-scale-footer">
        <div className="mftv-scale-wave" aria-hidden="true" />

        <div className="mftv-scale-anchor">
          <div className="mftv-scale-anchor-icon">
            <CalendarRange size={20} />
          </div>
          <div className="mftv-scale-anchor-text">
            <span className="mftv-scale-kicker">ESCALA COMERCIAL • MEGAFILMES</span>
            <strong>
              Seg {fmtDateShort(tvScheduleInfo.weekStartIso)} ↔ Sáb {fmtDateShort(tvScheduleInfo.saturdayIso)}
            </strong>
            <small>
              <Sparkles size={11} /> Extras, Totem e 360º seguem normais
            </small>
          </div>
        </div>

        <div className="mftv-scale-columns">
          {/* BLOCO 1: FOLGAM NA SEGUNDA -> TRABALHAM NO SÁBADO */}
          <div className="mftv-scale-card is-sat-work">
            <div className="mftv-scale-card-head">
              <div className="mftv-scale-day-badges">
                <span className="mftv-day-badge is-off">
                  🌴 FOLGAM NA SEGUNDA ({fmtDateShort(tvScheduleInfo.weekStartIso)})
                </span>
                <span className="mftv-day-arrow">→</span>
                <span className="mftv-day-badge is-work-sat">
                  🛠️ TRABALHAM NO SÁBADO ({fmtDateShort(tvScheduleInfo.saturdayIso)})
                </span>
              </div>
              <b className="mftv-scale-count is-amber">{tvScheduleInfo.mondayOffMembers.length}</b>
            </div>

            <div className="mftv-scale-people">
              {tvScheduleInfo.mondayOffMembers.length > 0 ? (
                tvScheduleInfo.mondayOffMembers.map((m) => (
                  <span key={m.id} className="mftv-scale-person is-sat-work">
                    <span className="mftv-scale-avatar">
                      {m.photoUrl ? <img src={m.photoUrl} alt={m.name} /> : initials(m.name)}
                    </span>
                    <b>{friendlyName(m.name)}</b>
                  </span>
                ))
              ) : (
                <span className="mftv-scale-empty">
                  Nenhuma folga de segunda definida para esta semana (Tabela de Serviço → Escala Seg/Sáb)
                </span>
              )}
            </div>
          </div>

          {/* BLOCO 2: TRABALHAM NA SEGUNDA -> FOLGAM NO SÁBADO */}
          <div className="mftv-scale-card is-sat-off">
            <div className="mftv-scale-card-head">
              <div className="mftv-scale-day-badges">
                <span className="mftv-day-badge is-work-mon">
                  💼 TRABALHAM NA SEGUNDA ({fmtDateShort(tvScheduleInfo.weekStartIso)})
                </span>
                <span className="mftv-day-arrow">→</span>
                <span className="mftv-day-badge is-off-sat">
                  🛋️ FOLGAM NO SÁBADO ({fmtDateShort(tvScheduleInfo.saturdayIso)})
                </span>
              </div>
              <b className="mftv-scale-count is-emerald">{tvScheduleInfo.saturdayOffMembers.length}</b>
            </div>

            <div className="mftv-scale-people">
              {tvScheduleInfo.saturdayOffMembers.length > 0 ? (
                tvScheduleInfo.saturdayOffMembers.map((m) => (
                  <span key={m.id} className="mftv-scale-person is-sat-off">
                    <span className="mftv-scale-avatar">
                      {m.photoUrl ? <img src={m.photoUrl} alt={m.name} /> : initials(m.name)}
                    </span>
                    <b>{friendlyName(m.name)}</b>
                  </span>
                ))
              ) : (
                <span className="mftv-scale-empty">Toda a equipe escalada para o sábado.</span>
              )}
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
}
