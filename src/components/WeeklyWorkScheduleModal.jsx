import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  X,
  Calendar,
  ChevronLeft,
  ChevronRight,
  Users,
  Search,
  Check,
  Copy,
  RefreshCw,
  Save,
  Info,
  Sun,
  Briefcase,
  Sparkles,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import { apiGetWorkSchedules, apiSaveWorkSchedule } from '../utils/api';
import {
  WEEKLY_SCALE_START_DATE,
  shiftIsoDateDays,
  getSaturdayOfWeekIso,
  getEffectiveScheduleWeekStartIso,
} from '../utils/workHours';
import './WeeklyWorkScheduleModal.css';

function formatIsoBR(iso) {
  if (!iso || !String(iso).includes('-')) return '--/--/----';
  const [y, m, d] = String(iso).split('T')[0].split('-');
  if (!y || !m || !d) return iso;
  return `${d}/${m}/${y}`;
}

function formatIsoShortBR(iso) {
  if (!iso || !String(iso).includes('-')) return '--/--';
  const [, m, d] = String(iso).split('T')[0].split('-');
  if (!m || !d) return iso;
  return `${d}/${m}`;
}

function getInitials(name) {
  const parts = String(name || '?').trim().split(/\s+/);
  return ((parts[0]?.[0] || '') + (parts[1]?.[0] || '')).toUpperCase() || '?';
}

function normalizeCompany(company) {
  const raw = String(company || '').toLowerCase();
  if (raw.includes('print')) return 'Mega Print';
  return 'MegaFilmes';
}

export default function WeeklyWorkScheduleModal({ isOpen, members = [], onClose }) {
  const defaultWeekStart = useMemo(() => getEffectiveScheduleWeekStartIso(new Date()), []);

  const [schedulesMap, setSchedulesMap] = useState({});
  const [selectedWeekStart, setSelectedWeekStart] = useState(defaultWeekStart);
  const [selectedIds, setSelectedIds] = useState([]);
  const [notes, setNotes] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [companyFilter, setCompanyFilter] = useState('TODOS');
  const [isLoading, setIsLoading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);

  const activeMembers = useMemo(() => {
    return (Array.isArray(members) ? members : [])
      .filter((m) => m && m.active !== false && String(m.name || '').trim() !== '')
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR'));
  }, [members]);

  const loadSchedules = useCallback(async () => {
    setIsLoading(true);
    try {
      const res = await apiGetWorkSchedules();
      if (res && res.success && Array.isArray(res.schedules)) {
        const nextMap = {};
        res.schedules.forEach((sc) => {
          if (sc && sc.weekStartDate) {
            nextMap[sc.weekStartDate] = sc;
          }
        });
        setSchedulesMap(nextMap);
      }
    } catch {
      // Silencioso; mantém estado local
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!isOpen) return;
    setSelectedWeekStart(getEffectiveScheduleWeekStartIso(new Date()));
    setFeedback(null);
    loadSchedules();
  }, [isOpen, loadSchedules]);

  // Sincroniza formulário quando muda a semana selecionada ou os dados carregados
  useEffect(() => {
    const existing = schedulesMap[selectedWeekStart];
    if (existing) {
      setSelectedIds(Array.isArray(existing.mondayOffMemberIds) ? existing.mondayOffMemberIds.map(String) : []);
      setNotes(existing.notes || '');
    } else {
      setSelectedIds([]);
      setNotes('');
    }
    setFeedback(null);
  }, [selectedWeekStart, schedulesMap]);

  const selectedSaturdayIso = useMemo(
    () => getSaturdayOfWeekIso(selectedWeekStart),
    [selectedWeekStart]
  );

  const prevWeekStartIso = useMemo(
    () => shiftIsoDateDays(selectedWeekStart, -7),
    [selectedWeekStart]
  );

  const prevWeekSchedule = schedulesMap[prevWeekStartIso] || null;
  const currentSavedSchedule = schedulesMap[selectedWeekStart] || null;

  const filteredMembers = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return activeMembers.filter((m) => {
      if (companyFilter !== 'TODOS' && normalizeCompany(m.company) !== companyFilter) {
        return false;
      }
      if (!q) return true;
      const name = String(m.name || '').toLowerCase();
      const role = String(m.roleTitle || m.specialty || m.role || '').toLowerCase();
      const comp = normalizeCompany(m.company).toLowerCase();
      return name.includes(q) || role.includes(q) || comp.includes(q);
    });
  }, [activeMembers, companyFilter, searchTerm]);

  const selectedSet = useMemo(() => new Set(selectedIds.map(String)), [selectedIds]);

  const mondayOffMembers = useMemo(
    () => activeMembers.filter((m) => selectedSet.has(String(m.id))),
    [activeMembers, selectedSet]
  );

  const mondayWorkMembers = useMemo(
    () => activeMembers.filter((m) => !selectedSet.has(String(m.id))),
    [activeMembers, selectedSet]
  );

  const configuredWeeksSorted = useMemo(() => {
    return Object.keys(schedulesMap)
      .filter((k) => k >= WEEKLY_SCALE_START_DATE)
      .sort();
  }, [schedulesMap]);

  const toggleMember = (memberId) => {
    const idStr = String(memberId);
    setSelectedIds((prev) =>
      prev.includes(idStr) ? prev.filter((x) => x !== idStr) : [...prev, idStr]
    );
    setFeedback(null);
  };

  const handleStepWeek = (deltaWeeks) => {
    const nextIso = shiftIsoDateDays(selectedWeekStart, deltaWeeks * 7);
    if (nextIso < WEEKLY_SCALE_START_DATE) {
      setSelectedWeekStart(WEEKLY_SCALE_START_DATE);
      return;
    }
    setSelectedWeekStart(nextIso);
  };

  const handleCopyPreviousWeek = () => {
    if (!prevWeekSchedule || !Array.isArray(prevWeekSchedule.mondayOffMemberIds)) {
      setFeedback({ type: 'error', text: 'A semana anterior ainda não possui escala salva.' });
      return;
    }
    setSelectedIds(prevWeekSchedule.mondayOffMemberIds.map(String));
    if (prevWeekSchedule.notes && !notes) {
      setNotes(prevWeekSchedule.notes);
    }
    setFeedback({ type: 'info', text: `Escala copiada da semana de ${formatIsoShortBR(prevWeekStartIso)}. Clique em "Salvar Escala" para confirmar.` });
  };

  const handleInvertPreviousWeek = () => {
    if (!prevWeekSchedule || !Array.isArray(prevWeekSchedule.mondayOffMemberIds)) {
      setFeedback({ type: 'error', text: 'A semana anterior ainda não possui escala salva para inverter o rodízio.' });
      return;
    }
    const prevSet = new Set(prevWeekSchedule.mondayOffMemberIds.map(String));
    const invertedIds = activeMembers
      .filter((m) => !prevSet.has(String(m.id)))
      .map((m) => String(m.id));
    setSelectedIds(invertedIds);
    setFeedback({ type: 'info', text: `Rodízio invertido em relação à semana de ${formatIsoShortBR(prevWeekStartIso)}. Revise e clique em "Salvar Escala".` });
  };

  const handleSave = async () => {
    setIsSaving(true);
    setFeedback(null);
    try {
      const res = await apiSaveWorkSchedule({
        weekStartDate: selectedWeekStart,
        mondayOffMemberIds: selectedIds,
        notes: notes.trim(),
      });
      if (res && res.success && res.schedule) {
        setSchedulesMap((prev) => ({
          ...prev,
          [res.schedule.weekStartDate]: res.schedule,
        }));
        setFeedback({
          type: 'success',
          text: `Escala da semana ${formatIsoShortBR(selectedWeekStart)} a ${formatIsoShortBR(selectedSaturdayIso)} salva e atualizada no Painel TV!`,
        });
      } else {
        setFeedback({
          type: 'error',
          text: res?.error || 'Não foi possível salvar a escala.',
        });
      }
    } catch (err) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Erro de comunicação ao salvar escala.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  if (!isOpen) return null;

  const isAtStartWeek = selectedWeekStart <= WEEKLY_SCALE_START_DATE;

  return (
    <div className="wws-overlay">
      <div className="wws-modal" role="dialog" aria-modal="true" aria-label="Escala Semanal Comercial">
        {/* Cabeçalho */}
        <header className="wws-header">
          <div className="wws-header-left">
            <div className="wws-header-icon">
              <Calendar size={22} />
            </div>
            <div>
              <h2>Escala Comercial • Folga Segunda ↔ Sábado</h2>
              <p>Norma trabalhista a partir de 04/01/2027 — exibição automática no Painel TV</p>
            </div>
          </div>
          <button
            type="button"
            className="wws-close-btn"
            onClick={onClose}
            title="Fechar janela"
            aria-label="Fechar"
          >
            <X size={20} />
          </button>
        </header>

        {/* Corpo */}
        <div className="wws-body">
          {/* Aviso de Regra */}
          <div className="wws-rule-banner">
            <Info size={18} className="wws-rule-icon" />
            <div className="wws-rule-text">
              <strong>Regra do Horário Comercial (vigência 04/01/2027):</strong>{' '}
              Colaboradores marcados com <em>Folga na Segunda</em> trabalham no <strong>Sábado</strong> em horário comercial. Quem trabalha na <strong>Segunda</strong> tem <strong>folga no Sábado</strong>.{' '}
              <span className="wws-rule-highlight">
                Horas extras, Totens e Plataforma 360º continuam funcionando normalmente.
              </span>
            </div>
          </div>

          {/* Navegação da Semana */}
          <div className="wws-week-bar">
            <div className="wws-week-nav">
              <button
                type="button"
                className="wws-nav-btn"
                onClick={() => handleStepWeek(-1)}
                disabled={isAtStartWeek}
                title={isAtStartWeek ? 'Início da vigência: 04/01/2027' : 'Semana anterior'}
              >
                <ChevronLeft size={16} />
                <span>Semana Anterior</span>
              </button>

              <div className="wws-week-current">
                <span className="wws-week-tag">
                  {currentSavedSchedule ? (
                    <><CheckCircle2 size={12} /> Escala Salva</>
                  ) : (
                    <>Não configurada</>
                  )}
                </span>
                <strong>
                  Seg {formatIsoBR(selectedWeekStart)} → Sáb {formatIsoBR(selectedSaturdayIso)}
                </strong>
                <small>
                  Vigência comercial • Segunda (folga selecionada) ↔ Sábado (expediente selecionado)
                </small>
              </div>

              <button
                type="button"
                className="wws-nav-btn"
                onClick={() => handleStepWeek(1)}
                title="Próxima semana"
              >
                <span>Próxima Semana</span>
                <ChevronRight size={16} />
              </button>
            </div>

            <div className="wws-week-quick-actions">
              {selectedWeekStart !== defaultWeekStart && (
                <button
                  type="button"
                  className="wws-quick-btn"
                  onClick={() => setSelectedWeekStart(defaultWeekStart)}
                >
                  <Sparkles size={14} />
                  <span>Ir p/ {formatIsoShortBR(defaultWeekStart)}</span>
                </button>
              )}
              <button
                type="button"
                className="wws-quick-btn"
                onClick={handleCopyPreviousWeek}
                disabled={!prevWeekSchedule}
                title="Copiar a mesma escala da semana anterior"
              >
                <Copy size={14} />
                <span>Copiar Anterior</span>
              </button>
              <button
                type="button"
                className="wws-quick-btn is-accent"
                onClick={handleInvertPreviousWeek}
                disabled={!prevWeekSchedule}
                title="Inverter o grupo da semana anterior (rodízio alternado)"
              >
                <RefreshCw size={14} />
                <span>Inverter Rodízio</span>
              </button>
            </div>
          </div>

          {/* Atalhos de semanas já configuradas */}
          {configuredWeeksSorted.length > 0 && (
            <div className="wws-saved-weeks">
              <span className="wws-saved-weeks-label">Semanas configuradas:</span>
              <div className="wws-saved-weeks-pills">
                {configuredWeeksSorted.map((weekIso) => {
                  const sc = schedulesMap[weekIso];
                  const count = Array.isArray(sc?.mondayOffMemberIds) ? sc.mondayOffMemberIds.length : 0;
                  const active = weekIso === selectedWeekStart;
                  return (
                    <button
                      key={weekIso}
                      type="button"
                      className={`wws-week-pill ${active ? 'is-active' : ''}`}
                      onClick={() => setSelectedWeekStart(weekIso)}
                    >
                      <span>{formatIsoShortBR(weekIso)}–{formatIsoShortBR(getSaturdayOfWeekIso(weekIso))}</span>
                      <b>{count}</b>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* KPIs + Filtros */}
          <div className="wws-toolbar">
            <div className="wws-search-wrap">
              <Search size={15} />
              <input
                type="text"
                placeholder="Buscar colaborador por nome ou cargo..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>

            <div className="wws-company-tabs">
              {['TODOS', 'MegaFilmes', 'Mega Print'].map((comp) => (
                <button
                  key={comp}
                  type="button"
                  className={companyFilter === comp ? 'is-active' : ''}
                  onClick={() => setCompanyFilter(comp)}
                >
                  {comp === 'TODOS' ? 'Todas Empresas' : comp}
                </button>
              ))}
            </div>

            <div className="wws-counters">
              <span className="wws-counter is-sat">
                <Sun size={13} />
                <b>{mondayOffMembers.length}</b> Folga Seg / Trabalha Sáb
              </span>
              <span className="wws-counter is-mon">
                <Briefcase size={13} />
                <b>{mondayWorkMembers.length}</b> Trabalha Seg / Folga Sáb
              </span>
            </div>
          </div>

          {/* Lista clicável de colaboradores */}
          {isLoading ? (
            <div className="wws-loading">Carregando escalas salvas...</div>
          ) : (
            <div className="wws-members-grid">
              {filteredMembers.map((m) => {
                const isMondayOff = selectedSet.has(String(m.id));
                const comp = normalizeCompany(m.company);
                const roleLabel = m.roleTitle || m.specialty || m.role || 'Colaborador';
                return (
                  <button
                    key={m.id}
                    type="button"
                    className={`wws-member-card ${isMondayOff ? 'is-monday-off' : ''}`}
                    onClick={() => toggleMember(m.id)}
                  >
                    <div className="wws-member-avatar">
                      {m.photoUrl ? (
                        <img src={m.photoUrl} alt={m.name} />
                      ) : (
                        <span>{getInitials(m.name)}</span>
                      )}
                      {isMondayOff && (
                        <span className="wws-member-check">
                          <Check size={11} />
                        </span>
                      )}
                    </div>

                    <div className="wws-member-info">
                      <div className="wws-member-name-row">
                        <strong>{m.name}</strong>
                        <span className={`wws-comp-tag ${comp === 'Mega Print' ? 'is-print' : 'is-filmes'}`}>
                          {comp}
                        </span>
                      </div>
                      <small>{roleLabel}</small>
                      <div className={`wws-status-badge ${isMondayOff ? 'is-sat' : 'is-mon'}`}>
                        {isMondayOff
                          ? '🌴 Folga Segunda → Trabalha Sábado'
                          : '🏢 Trabalha Segunda → Folga Sábado'}
                      </div>
                    </div>
                  </button>
                );
              })}
              {filteredMembers.length === 0 && (
                <div className="wws-empty">Nenhum colaborador encontrado para este filtro.</div>
              )}
            </div>
          )}

          {/* Resumo Visual em 2 Colunas (Prévia do Painel TV) */}
          <div className="wws-summary-grid">
            <div className="wws-summary-box is-sat">
              <div className="wws-summary-head">
                <strong>🌴 Folga na Segunda ({formatIsoShortBR(selectedWeekStart)}) → Trabalha no Sábado ({formatIsoShortBR(selectedSaturdayIso)})</strong>
                <span>{mondayOffMembers.length}</span>
              </div>
              <div className="wws-summary-chips">
                {mondayOffMembers.length === 0 ? (
                  <small className="wws-summary-empty">
                    Nenhum colaborador selecionado. Clique nos cards acima para definir quem folga na segunda e trabalha no sábado.
                  </small>
                ) : (
                  mondayOffMembers.map((m) => (
                    <span key={m.id} className="wws-summary-chip is-sat">
                      {m.photoUrl ? (
                        <img src={m.photoUrl} alt={m.name} />
                      ) : (
                        <span className="wws-chip-init">{getInitials(m.name)}</span>
                      )}
                      <span>{m.name}</span>
                    </span>
                  ))
                )}
              </div>
            </div>

            <div className="wws-summary-box is-mon">
              <div className="wws-summary-head">
                <strong>🏢 Trabalha na Segunda ({formatIsoShortBR(selectedWeekStart)}) → Folga no Sábado ({formatIsoShortBR(selectedSaturdayIso)})</strong>
                <span>{mondayWorkMembers.length}</span>
              </div>
              <div className="wws-summary-chips">
                {mondayWorkMembers.length === 0 ? (
                  <small className="wws-summary-empty">Todos os colaboradores estão na escala de sábado.</small>
                ) : (
                  mondayWorkMembers.map((m) => (
                    <span key={m.id} className="wws-summary-chip is-mon">
                      {m.photoUrl ? (
                        <img src={m.photoUrl} alt={m.name} />
                      ) : (
                        <span className="wws-chip-init">{getInitials(m.name)}</span>
                      )}
                      <span>{m.name}</span>
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>

          {/* Observação Opcional */}
          <div className="wws-notes-row">
            <label htmlFor="wws-notes-input">Observação da escala (opcional):</label>
            <input
              id="wws-notes-input"
              type="text"
              placeholder="Ex: Rodízio Turma A — expediente comercial sábado 08h às 12h..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          {feedback && (
            <div className={`wws-feedback is-${feedback.type}`}>
              {feedback.type === 'error' ? <AlertCircle size={16} /> : <CheckCircle2 size={16} />}
              <span>{feedback.text}</span>
            </div>
          )}
        </div>

        {/* Rodapé */}
        <footer className="wws-footer">
          <div className="wws-footer-hint">
            <Users size={14} />
            <span>Exibido automaticamente na barra inferior do Painel TV MegaFilmes</span>
          </div>
          <div className="wws-footer-actions">
            <button type="button" className="wws-btn-cancel" onClick={onClose}>
              Fechar
            </button>
            <button
              type="button"
              className="wws-btn-save"
              onClick={handleSave}
              disabled={isSaving}
            >
              <Save size={15} />
              <span>{isSaving ? 'Salvando...' : 'Salvar Escala da Semana'}</span>
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
