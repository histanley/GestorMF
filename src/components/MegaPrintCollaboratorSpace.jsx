import React, { useState, useMemo, useEffect } from 'react';
import {
  Trophy,
  Award,
  Sparkles,
  CreditCard,
  Copy,
  Check,
  Edit2,
  Trash2,
  Plus,
  X,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  Zap,
  Target,
  Printer,
  FileText,
  ShoppingBag,
  Layers,
  Flame,
  Lock,
  ArrowRight,
  Ruler,
  Briefcase,
  Package,
  Clock,
  Compass,
  DollarSign,
  Calendar,
  Receipt,
  ShieldCheck,
  ExternalLink,
  AlertCircle,
  Wallet
} from 'lucide-react';
import FinancialOfficialStatementModal from './FinancialOfficialStatementModal';
import PaymentHistoryModal from './PaymentHistoryModal';
import { apiGetSalaryAdvances, apiGetPayouts } from '../utils/api';
import {
  PAYROLL_CARRYOVER_START_MONTH,
  getDefaultFinancialMonthKey,
  shiftFinancialMonthKey,
  formatFinancialMonthLabel,
  getNextMonthPaymentForecast,
  computeCollaboratorFinancialData,
  getClosingPeriodLabel,
  formatFinancialDateBR,
  formatFinancialDateTimeBR,
  getFinancialCycleStatus
} from '../utils/collaboratorFinance';
import {
  MP_MAX_CAREER_XP,
  MP_TRACKS,
  MP_OFFICIAL_SPECIALTIES,
  MP_ROLE_ICONS_MAP,
  calculateMegaPrintProfile,
  buildMegaPrintShopQuests
} from '../utils/megaPrintGamification';
import { alertDialog, confirmDialog } from '../utils/dialog';

function formatBRL(val) {
  return (Number(val) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatDateBR(dateStr) {
  return formatFinancialDateBR(dateStr);
}

function formatDateTimeBR(dateStr) {
  return formatFinancialDateTimeBR(dateStr);
}

/**
 * Modal Completo de Extrato de Pontuação CMYK, Jornada das 10 Patentes,
 * 12 Especialidades Gráficas, 16 Conquistas & Insígnias e Histórico Cronológico.
 * Reutilizado tanto no Meu Espaço do colaborador quanto no Raio-X do Administrador.
 */
export function MegaPrintXpModal({ isOpen, onClose, member, profile }) {
  if (!isOpen || !profile) return null;

  const { progression } = profile;
  const memberName = member?.name || 'Colaborador Mega Print';

  return (
    <div className="cs-modal-backdrop" onClick={onClose}>
      <div className="cs-xp-modal-container mp-xp-modal-shell" onClick={(e) => e.stopPropagation()}>
        {/* Header do Modal */}
        <div className="cs-xp-modal-header">
          <div className="cs-xp-modal-header-left">
            <div
              className="cs-xp-modal-icon-badge"
              style={{
                borderColor: progression.color || '#00AEEF',
                color: progression.color || '#00AEEF'
              }}
            >
              <Trophy size={22} />
            </div>
            <div>
              <div className="cs-xp-modal-tag-row">
                <span
                  className="cs-xp-modal-tag"
                  style={{
                    borderColor: progression.color || '#00AEEF',
                    color: progression.color || '#00AEEF'
                  }}
                >
                  Nível {progression.level} • {progression.title}
                </span>
                <span className="cs-xp-modal-subtag">
                  Gamificação Oficial CMYK • {memberName}
                </span>
              </div>
              <h3 className="cs-xp-modal-title">
                Extrato de Pontuação de XP CMYK &amp; Especialidades Gráficas
              </h3>
            </div>
          </div>

          <button
            type="button"
            className="cs-xp-modal-close"
            onClick={onClose}
            title="Fechar Extrato"
          >
            <X size={20} />
          </button>
        </div>

        {/* Corpo Rolável do Modal */}
        <div className="cs-xp-modal-body">
          {/* Card Hero do Modal: Patente Atual & Progresso */}
          <div className="cs-xp-modal-hero-card mp-xp-modal-hero-cmyk">
            <div className="cs-xp-modal-hero-top">
              <div className="cs-xp-modal-score-big">
                <span className="cs-xp-modal-score-num">{progression.score}</span>
                <span className="cs-xp-modal-score-lbl">XP CMYK ACUMULADO</span>
              </div>

              <div className="cs-xp-modal-tier-badge-box">
                <span
                  className="cs-xp-modal-tier-name"
                  style={{ color: progression.color || '#00AEEF' }}
                >
                  {progression.icon} {progression.title}
                </span>
                <p className="cs-xp-modal-tier-phrase">
                  {progression.level >= 10
                    ? 'Parabéns! Você alcançou a consagração máxima no Hall da Fama da Mega Print Comunicação Visual.'
                    : `Já foram conquistados ${progression.currentLevelXP} XP nesta patente. Faltam ${progression.remainingForNext} XP para o próximo nível.`}
                </p>
              </div>
            </div>

            <div className="cs-xp-modal-bar-wrap">
              <div className="cs-xp-progress-bar-bg large">
                <div
                  className="cs-xp-progress-fill mp-cmyk-progress-fill"
                  style={{ width: `${Math.max(4, progression.progressPercent)}%` }}
                />
              </div>
              <div className="cs-xp-progress-meta">
                <span>
                  {progression.progressPercent}% no Nível {progression.level} • {progression.overallPercent}% do Hall da Fama ({MP_MAX_CAREER_XP.toLocaleString('pt-BR')} XP)
                </span>
                <span>
                  {progression.level >= 10
                    ? '🌟 Nível Máximo (Hall da Fama)'
                    : `${progression.score} / ${progression.score + progression.remainingForNext} XP`}
                </span>
              </div>
            </div>

            {/* Box Explicativo Didático da Patente Atual */}
            <div className="cs-xp-current-tier-explainer">
              <div className="cs-xp-current-tier-explainer-top">
                <span className="cs-xp-current-tier-icon">{progression.icon || '🎨'}</span>
                <div className="cs-xp-current-tier-info">
                  <div className="cs-xp-current-tier-tags">
                    <strong
                      className="cs-xp-current-tier-name"
                      style={{ color: progression.color || '#00AEEF' }}
                    >
                      Nível {progression.level} • {progression.title}
                    </strong>
                    <span className="cs-xp-current-tier-badge">{progression.badgeLabel}</span>
                  </div>
                  <span className="cs-xp-current-tier-skills-summary">
                    <strong>Competências em destaque:</strong> {progression.currentTier?.skillsDemonstrated}
                  </span>
                </div>
              </div>
              <p className="cs-xp-current-tier-text">{progression.description}</p>
            </div>
          </div>

          {/* Grid de 4 KPIs de Fontes de XP CMYK */}
          <div className="cs-xp-kpi-grid">
            <div className="cs-xp-kpi-card">
              <div className="cs-xp-kpi-header">
                <span className="cs-xp-kpi-title">Comercial &amp; Orçamentos</span>
                <FileText size={16} className="text-magenta-cmyk" />
              </div>
              <strong className="cs-xp-kpi-value text-magenta-cmyk">
                +{profile.breakdown?.quotesXP + profile.breakdown?.salesClosedXP || 0} XP
              </strong>
              <span className="cs-xp-kpi-desc">
                {profile.myQuotesCount} orçamento(s) • {profile.mySalesCount} venda(s) fechada(s)
              </span>
            </div>

            <div className="cs-xp-kpi-card">
              <div className="cs-xp-kpi-header">
                <span className="cs-xp-kpi-title">Artes &amp; Pré-Impressão</span>
                <Sparkles size={16} className="text-cyan-bright" />
              </div>
              <strong className="cs-xp-kpi-value text-cyan-bright">
                +{profile.breakdown?.artFinishingTotalXP || 0} XP
              </strong>
              <span className="cs-xp-kpi-desc">
                Artes finais anexadas e combos completos CMYK
              </span>
            </div>

            <div className="cs-xp-kpi-card">
              <div className="cs-xp-kpi-header">
                <span className="cs-xp-kpi-title">Produção &amp; Metragem</span>
                <Ruler size={16} className="text-amber" />
              </div>
              <strong className="cs-xp-kpi-value text-amber">
                +{profile.breakdown?.volumeCommercialTotalXP || 0} XP
              </strong>
              <span className="cs-xp-kpi-desc">
                {(profile.myM2 > 0 ? profile.myM2 : profile.shopM2).toFixed(1)} m² produzidos e grandes contas
              </span>
            </div>

            <div className="cs-xp-kpi-card">
              <div className="cs-xp-kpi-header">
                <span className="cs-xp-kpi-title">Entregas Concluídas</span>
                <Package size={16} className="text-emerald" />
              </div>
              <strong className="cs-xp-kpi-value text-emerald">
                +{profile.breakdown?.deliveredXP || 0} XP
              </strong>
              <span className="cs-xp-kpi-desc">
                {profile.myDeliveredCount} OS próprias • {profile.shopDeliveredCount} entregas da gráfica
              </span>
            </div>
          </div>

          {/* Trilha de Carreira & Níveis Superados */}
          <div className="cs-xp-career-journey-section">
            <div className="cs-xp-section-title-row">
              <div>
                <h4 className="cs-xp-modal-heading">
                  <Trophy size={18} className="text-amber" />
                  Jornada de Carreira CMYK &amp; Níveis Superados
                </h4>
                <span className="cs-xp-modal-heading-sub">
                  Entenda o que representa cada patente gráfica, veja os níveis superados e os próximos marcos
                </span>
              </div>
              {progression.completedTiers && progression.completedTiers.length > 0 && (
                <span className="cs-xp-journey-counter-badge">
                  <CheckCircle2 size={14} className="text-emerald" />
                  <span>
                    {progression.completedTiers.length} de {progression.tiers.length} patentes superadas
                  </span>
                </span>
              )}
            </div>

            {/* Banner de Celebração de Patentes Superadas */}
            {progression.completedTiers && progression.completedTiers.length > 0 && (
              <div className="cs-xp-overcome-banner">
                <div className="cs-xp-overcome-banner-icon">
                  <Sparkles size={20} />
                </div>
                <div className="cs-xp-overcome-banner-body">
                  <strong className="cs-xp-overcome-banner-title">
                    Parabéns pela evolução profissional na Mega Print!
                  </strong>
                  <p className="cs-xp-overcome-banner-desc">
                    Você já superou com louvor {progression.completedTiers.length === 1 ? 'o nível de' : 'as patentes de'}{' '}
                    <strong>
                      {progression.completedTiers
                        .map((t) => `${t.icon} Nível ${t.level} • ${t.title}`)
                        .join(' e ')}
                    </strong>
                    . Sua consistência comercial e técnica comprova que você está preparado para projetos cada vez maiores na gráfica!
                  </p>
                </div>
              </div>
            )}

            {/* Grid dos 10 Níveis de Carreira */}
            <div className="cs-xp-career-tiers-list">
              {progression.tiers.map((tier) => {
                const isCompleted = tier.isCompleted;
                const isCurrent = tier.isCurrent;
                const isLocked = tier.isLocked;

                return (
                  <div
                    key={tier.level}
                    className={`cs-xp-career-card ${isCompleted ? 'is-completed' : ''} ${isCurrent ? 'is-current' : ''} ${isLocked ? 'is-locked' : ''}`}
                    style={{ '--tier-color': tier.color }}
                  >
                    <div className="cs-xp-career-card-top">
                      <div className="cs-xp-career-card-identity">
                        <span className="cs-xp-career-card-icon">{tier.icon}</span>
                        <div>
                          <div className="cs-xp-career-card-meta">
                            <span className="cs-xp-career-card-level" style={{ color: tier.color }}>
                              NÍVEL {tier.level}
                            </span>
                            <span className="cs-xp-career-card-range">
                              {tier.level === 10 ? `${tier.min}+ XP` : `${tier.min} a ${tier.max} XP`}
                            </span>
                            <span className="cs-xp-career-card-subtag">{tier.badgeLabel}</span>
                          </div>
                          <strong className="cs-xp-career-card-title" style={{ color: tier.color }}>
                            {tier.title}
                          </strong>
                        </div>
                      </div>

                      <div className="cs-xp-career-card-badge-wrap">
                        {isCompleted && (
                          <span className="cs-career-pill completed">
                            <CheckCircle2 size={13} />
                            <span>Já Superado com Êxito</span>
                          </span>
                        )}
                        {isCurrent && (
                          <span
                            className="cs-career-pill current"
                            style={{ borderColor: tier.color, color: tier.color }}
                          >
                            <Sparkles size={13} />
                            <span>Seu Nível Atual ({progression.progressPercent}%)</span>
                          </span>
                        )}
                        {isLocked && (
                          <span className="cs-career-pill locked">
                            <Lock size={12} />
                            <span>Próximo Objetivo</span>
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="cs-xp-career-card-desc">{tier.description}</p>

                    {isCompleted && (
                      <div className="cs-career-status-box completed">
                        <div className="cs-career-status-header">
                          <CheckCircle2 size={14} className="text-emerald" />
                          <strong className="text-emerald">Etapa Concluída &amp; Superada:</strong>
                        </div>
                        <p className="cs-career-status-text">{tier.overcomeMessage}</p>
                        <span className="cs-career-status-skills">
                          <strong>Competências consolidadas:</strong> {tier.skillsDemonstrated}
                        </span>
                      </div>
                    )}

                    {isCurrent && (
                      <div className="cs-career-status-box current">
                        <div className="cs-career-status-header">
                          <Target size={14} style={{ color: tier.color }} />
                          <strong style={{ color: tier.color }}>O que você representa neste patamar:</strong>
                        </div>
                        <span className="cs-career-status-skills">
                          <strong>Habilidades exercidas no dia a dia:</strong> {tier.skillsDemonstrated}
                        </span>
                        <div className="cs-career-status-next-step">
                          {progression.remainingForNext > 0 ? (
                            <span>
                              Você já possui <strong>{progression.score} XP</strong>. Faltam{' '}
                              <strong>{progression.remainingForNext} XP</strong> para alcançar o{' '}
                              <strong>
                                Nível {tier.level + 1} ({progression.nextTier?.title})
                              </strong>
                              .
                            </span>
                          ) : (
                            <span>Você atingiu a pontuação máxima desta patente!</span>
                          )}
                        </div>
                      </div>
                    )}

                    {isLocked && (
                      <div className="cs-career-status-box locked">
                        <div className="cs-career-status-header">
                          <Lock size={13} />
                          <span>
                            Requer <strong>{tier.min} XP</strong> acumulados (faltam{' '}
                            {Math.max(0, tier.min - progression.score)} XP).
                          </span>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Grid Discriminado pelas 12 Especialidades Oficiais da Mega Print */}
          <div className="cs-xp-section-title-row">
            <div>
              <h4 className="cs-xp-modal-heading">
                <Target size={18} className="text-cyan-bright" />
                Detalhamento de Pontos pelas {MP_OFFICIAL_SPECIALTIES.length} Especialidades Oficiais
              </h4>
              <span className="cs-xp-modal-heading-sub">
                Cada especialidade da gráfica possui seu valor próprio de pontuação por atividade concluída
              </span>
            </div>
          </div>

          <div className="cs-xp-roles-detailed-grid">
            {MP_OFFICIAL_SPECIALTIES.map((spec) => {
              const mData = profile.specialtyMetrics?.[spec.id] || { count: 0, points: 0 };
              const count = mData.count || 0;
              const pts = mData.points || 0;
              const hasPts = pts > 0;
              const isAssignedRole = Array.isArray(profile.linkedSpecialtyIds) && profile.linkedSpecialtyIds.includes(spec.id);

              return (
                <div
                  key={spec.id}
                  className={`cs-xp-role-card ${hasPts ? 'has-points' : ''} ${isAssignedRole ? 'is-assigned-role' : ''}`}
                  style={hasPts || isAssignedRole ? { borderColor: `${spec.color}55` } : undefined}
                >
                  <div className="cs-xp-role-card-top">
                    <span className="cs-xp-role-card-icon">{spec.icon}</span>
                    <div className="cs-xp-role-card-meta">
                      {isAssignedRole && (
                        <span
                          className="cs-role-badge main"
                          style={{
                            color: '#00AEEF',
                            borderColor: 'rgba(0, 174, 239, 0.45)',
                            background: 'rgba(0, 174, 239, 0.14)'
                          }}
                          title="Especialidade diretamente vinculada à sua função na Mega Print"
                        >
                          ⭐ Sua Função
                        </span>
                      )}
                      {hasPts && (
                        <span
                          className="cs-role-badge sec"
                          style={{
                            color: spec.color,
                            borderColor: `${spec.color}44`,
                            background: `${spec.color}18`
                          }}
                        >
                          Ativa
                        </span>
                      )}
                      <span className="cs-role-rate-badge">{spec.rateLabel}</span>
                    </div>
                  </div>

                  <div className="cs-xp-role-card-body">
                    <strong className="cs-xp-role-card-name">{spec.name}</strong>
                    <span className="cs-xp-role-card-sub">
                      {count > 0
                        ? spec.id === 'metragem'
                          ? `${mData.unitDisplay || `${count} m²`} produzidos`
                          : `${count} atividade(s) registrada(s)`
                        : 'Ainda não realizada'}
                    </span>
                  </div>

                  <div className="cs-xp-role-card-footer">
                    <span className="cs-xp-role-card-label">Pontuação Total:</span>
                    <strong
                      className="cs-xp-role-card-score"
                      style={{ color: hasPts ? spec.color : undefined }}
                    >
                      {pts > 0 ? `+${pts} XP` : '0 XP'}
                    </strong>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Galeria Completa de Conquistas & Insígnias (16 de 16) */}
          {profile.allAchievements && profile.allAchievements.length > 0 && (
            <div className="cs-xp-badges-wrapper">
              <div className="cs-xp-section-title-row">
                <div>
                  <h4 className="cs-xp-modal-heading">
                    <Award size={18} className="text-amber" />
                    Galeria de Conquistas &amp; Insígnias ({profile.unlockedCount} de{' '}
                    {profile.totalAchievementsCount} Desbloqueadas)
                  </h4>
                  <span className="cs-xp-modal-heading-sub">
                    Gere propostas, anexe artes finais e entregue pedidos com qualidade para colecionar todas as insígnias
                  </span>
                </div>
              </div>

              <div className="cs-xp-badges-grid">
                {profile.allAchievements.map((b) => (
                  <div
                    key={b.id}
                    className={`cs-xp-badge-card ${b.isUnlocked ? 'is-unlocked' : 'is-locked'}`}
                    style={{
                      borderColor: b.isUnlocked ? b.color || '#00AEEF' : 'rgba(255, 255, 255, 0.08)'
                    }}
                  >
                    <div className="cs-xp-badge-card-top-row">
                      <span className="cs-xp-badge-card-icon">{b.icon || '🏅'}</span>
                      <span
                        className="cs-badge-rarity-pill"
                        style={{
                          borderColor: b.color ? `${b.color}45` : 'rgba(255,255,255,0.1)',
                          color: b.color || '#94a3b8',
                          background: b.color ? `${b.color}18` : 'transparent'
                        }}
                      >
                        {b.rarity} • {b.category}
                      </span>
                    </div>
                    <div className="cs-xp-badge-card-content">
                      <strong
                        className="cs-xp-badge-card-title"
                        style={{ color: b.isUnlocked ? b.color || '#00AEEF' : '#94a3b8' }}
                      >
                        {b.name}
                      </strong>
                      <p className="cs-xp-badge-card-desc">{b.desc}</p>
                      <div className="cs-badge-progress-wrap">
                        <div className="cs-badge-progress-track">
                          <div
                            className="cs-badge-progress-fill"
                            style={{
                              width: `${Math.min(100, Math.round(((b.current || 0) / Math.max(1, b.target)) * 100))}%`,
                              background: b.isUnlocked ? b.color || '#10b981' : '#38bdf8'
                            }}
                          />
                        </div>
                        <span className="cs-badge-progress-text">
                          {b.isUnlocked ? '✅ Conquistado' : `Progresso: ${b.current || 0} / ${b.target}`}
                        </span>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Histórico Cronológico de Pontuações CMYK */}
          <div className="cs-xp-badges-wrapper">
            <div className="cs-xp-section-title-row">
              <div>
                <h4 className="cs-xp-modal-heading">
                  <Layers size={18} className="text-cyan-bright" />
                  Histórico de Pontuações CMYK ({profile.xpHistory.length} registros)
                </h4>
                <span className="cs-xp-modal-heading-sub">
                  Detalhamento cronológico das pontuações computadas em orçamentos, artes e entregas
                </span>
              </div>
            </div>

            {profile.xpHistory.length === 0 ? (
              <div className="mp-space-empty-inline">
                Gere seu primeiro orçamento, anexe uma arte ou conclua um pedido para iniciar seu histórico de XP!
              </div>
            ) : (
              <div className="mp-xp-ledger">
                {profile.xpHistory.slice(0, 30).map((item) => (
                  <div key={item.id} className="mp-xp-ledger-row">
                    <span className="mp-xp-ledger-icon">{item.icon}</span>
                    <div className="mp-xp-ledger-info">
                      <strong>{item.title}</strong>
                      <span>{item.detail}</span>
                    </div>
                    <div className="mp-xp-ledger-right">
                      <strong className="text-emerald">+{item.xp} XP</strong>
                      <small>{formatDateBR(item.date)}</small>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Rodapé do Modal */}
        <div className="cs-xp-modal-footer">
          <button
            type="button"
            className="cs-btn-print-xp-modal"
            onClick={() => window.print()}
            title="Imprimir Extrato CMYK"
          >
            <Printer size={16} />
            <span>Imprimir Extrato</span>
          </button>
          <button
            type="button"
            className="cs-btn-close-xp-modal"
            onClick={onClose}
            title="Fechar janela de extrato"
          >
            <X size={16} />
            <span>Fechar Extrato</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export default function MegaPrintCollaboratorSpace({
  currentUser = null,
  members = [],
  missions = [],
  quotes = [],
  sales = [],
  items = [],
  clients = [],
  onUpdatePixKey = null,
  onNavigateMegaPrintTab = null
}) {
  // Identifica o membro correspondente ao colaborador Mega Print logado
  const myMember = useMemo(() => {
    if (!currentUser) return null;
    const found = (members || []).find(
      (m) =>
        (currentUser.memberId && String(m.id) === String(currentUser.memberId)) ||
        (currentUser.id && (String(m.userId) === String(currentUser.id) || String(m.id) === String(currentUser.id))) ||
        (m.name && currentUser.name && m.name.trim().toLowerCase() === currentUser.name.trim().toLowerCase())
    );
    return (
      found || {
        id: currentUser.memberId || currentUser.id,
        name: currentUser.name || 'Colaborador Mega Print',
        role: currentUser.title || currentUser.role || 'Colaborador Mega Print',
        company: currentUser.company || 'Mega Print',
        photoUrl: currentUser.avatar || null,
        pixKey: currentUser.pixKey || currentUser.pix_key || ''
      }
    );
  }, [members, currentUser]);

  // Competência financeira selecionada e carregamentos de horas extras / vales
  const [currentMonthKey, setCurrentMonthKey] = useState(getDefaultFinancialMonthKey);
  const [monthClosures, setMonthClosures] = useState({});
  const [closuresByMonth, setClosuresByMonth] = useState({});
  const [myAdvances, setMyAdvances] = useState([]);
  const [advancesByMonth, setAdvancesByMonth] = useState({});
  const [isFinancialModalOpen, setIsFinancialModalOpen] = useState(false);
  const [isOfficialStatementModalOpen, setIsOfficialStatementModalOpen] = useState(false);
  const [isMyPaymentHistoryOpen, setIsMyPaymentHistoryOpen] = useState(false);
  const [financialTabFilter, setFinancialTabFilter] = useState('all'); // 'all' | 'credits' | 'debits'
  const [viewingReceipt, setViewingReceipt] = useState(null);
  const previewReceiptUrl = typeof viewingReceipt === 'string' ? viewingReceipt : viewingReceipt?.receiptUrl || viewingReceipt;

  useEffect(() => {
    let active = true;
    const monthsToLoad = [];
    let cursor = PAYROLL_CARRYOVER_START_MONTH;
    let safety = 0;
    while (cursor <= currentMonthKey && safety < 24) {
      monthsToLoad.push(cursor);
      cursor = shiftFinancialMonthKey(cursor, 1);
      safety++;
    }
    if (!monthsToLoad.includes(currentMonthKey)) monthsToLoad.push(currentMonthKey);

    Promise.all(
      monthsToLoad.map((mk) =>
        apiGetPayouts(mk)
          .then((res) => ({ mk, closures: res?.success && res.closures ? res.closures : {} }))
          .catch(() => ({ mk, closures: {} }))
      )
    ).then((results) => {
      if (!active) return;
      const mapByMonth = {};
      results.forEach(({ mk, closures }) => {
        mapByMonth[mk] = closures;
      });
      setClosuresByMonth((prev) => ({ ...prev, ...mapByMonth }));
      setMonthClosures(mapByMonth[currentMonthKey] || {});
    });

    return () => {
      active = false;
    };
  }, [currentMonthKey]);

  useEffect(() => {
    if (!myMember?.id) return;
    let active = true;
    const monthsToLoad = [];
    let cursor = PAYROLL_CARRYOVER_START_MONTH;
    let safety = 0;
    while (cursor <= currentMonthKey && safety < 24) {
      monthsToLoad.push(cursor);
      cursor = shiftFinancialMonthKey(cursor, 1);
      safety++;
    }
    if (!monthsToLoad.includes(currentMonthKey)) monthsToLoad.push(currentMonthKey);

    Promise.all(
      monthsToLoad.map((mk) =>
        apiGetSalaryAdvances(mk, myMember.id)
          .then((res) => ({ mk, advances: res?.success && Array.isArray(res.advances) ? res.advances : [] }))
          .catch(() => ({ mk, advances: [] }))
      )
    ).then((results) => {
      if (!active) return;
      const mapByMonth = {};
      results.forEach(({ mk, advances }) => {
        mapByMonth[mk] = advances;
      });
      setAdvancesByMonth((prev) => ({ ...prev, ...mapByMonth }));
      setMyAdvances(mapByMonth[currentMonthKey] || []);
    });

    return () => {
      active = false;
    };
  }, [currentMonthKey, myMember?.id]);

  const monthLabel = useMemo(() => formatFinancialMonthLabel(currentMonthKey), [currentMonthKey]);
  const nextMonthForecast = useMemo(() => getNextMonthPaymentForecast(currentMonthKey), [currentMonthKey]);
  const closingPeriodBadge = useMemo(() => getClosingPeriodLabel(currentMonthKey), [currentMonthKey]);
  const currentCycleStatus = useMemo(() => getFinancialCycleStatus(currentMonthKey), [currentMonthKey]);

  const { summary: financialSummary, entries: financialEntries } = useMemo(
    () => computeCollaboratorFinancialData(myMember, missions, currentMonthKey, monthClosures, myAdvances, {
      closuresByMonth,
      advancesByMonth,
    }),
    [myMember, missions, currentMonthKey, monthClosures, closuresByMonth, myAdvances, advancesByMonth]
  );

  const filteredFinancialEntries = useMemo(() => {
    if (financialTabFilter === 'credits') return financialEntries.filter((e) => e.type === 'credit');
    if (financialTabFilter === 'debits') return financialEntries.filter((e) => e.type === 'debit');
    return financialEntries;
  }, [financialEntries, financialTabFilter]);

  const handlePrevFinancialMonth = () => setCurrentMonthKey((k) => shiftFinancialMonthKey(k, -1));
  const handleNextFinancialMonth = () => setCurrentMonthKey((k) => shiftFinancialMonthKey(k, 1));

  // Perfil gamificado independente da Mega Print
  const mpData = useMemo(() => ({ quotes, sales, items, clients, missions }), [quotes, sales, items, clients, missions]);
  const profile = useMemo(() => {
    if (!myMember) return null;
    return calculateMegaPrintProfile(myMember, mpData);
  }, [myMember, mpData]);

  const shopQuests = useMemo(() => buildMegaPrintShopQuests({ quotes, sales }), [quotes, sales]);

  // Edição da Chave PIX pessoal
  const [isEditingPix, setIsEditingPix] = useState(false);
  const [pixInput, setPixInput] = useState('');
  const [isSavingPix, setIsSavingPix] = useState(false);
  const [copiedPix, setCopiedPix] = useState(false);

  // Modal do Extrato Completo CMYK (Carreira, 12 Especialidades, 16 Conquistas, Histórico)
  const [isXpModalOpen, setIsXpModalOpen] = useState(false);

  const handleCopyPix = () => {
    if (!myMember?.pixKey) return;
    navigator.clipboard.writeText(myMember.pixKey);
    setCopiedPix(true);
    setTimeout(() => setCopiedPix(false), 2000);
  };

  const handleStartEditPix = () => {
    setPixInput(myMember?.pixKey || '');
    setIsEditingPix(true);
  };

  const handleSavePix = async () => {
    const cleaned = pixInput.trim();
    if (!cleaned) {
      await alertDialog({
        title: 'Chave PIX Vazia',
        message: 'Digite sua chave PIX ou clique em Cancelar.',
        variant: 'warning'
      });
      return;
    }
    setIsSavingPix(true);
    try {
      if (onUpdatePixKey && myMember) {
        const res = await onUpdatePixKey(myMember.id, cleaned);
        if (res === false) return;
      }
      setIsEditingPix(false);
    } finally {
      setIsSavingPix(false);
    }
  };

  const handleDeletePix = async () => {
    const ok = await confirmDialog({
      title: 'Excluir Chave PIX',
      message: 'Deseja remover sua chave PIX cadastrada?',
      confirmText: 'Sim, Excluir',
      variant: 'danger'
    });
    if (!ok) return;
    if (onUpdatePixKey && myMember) {
      await onUpdatePixKey(myMember.id, '');
    }
  };

  if (!myMember || !profile) {
    return (
      <div className="mp-empty-state">
        <Sparkles size={42} className="text-orange" />
        <h3>Carregando seu Espaço Mega Print...</h3>
      </div>
    );
  }

  const { progression } = profile;

  return (
    <div className="collaborator-space-container mp-collab-space-parity">
      {/* ================================================================= */}
      {/* 1. CARD HERO UNIFICADO: IDENTIDADE, PIX, PATENTE CMYK & CONQUISTAS */}
      {/* ================================================================= */}
      <div className="cs-unified-profile-card">
        <div
          className="cs-upc-ambient-glow"
          style={{
            background: `radial-gradient(circle at 50% -20%, ${progression.color}2e 0%, transparent 72%)`
          }}
        />

        {/* SEÇÃO SUPERIOR: AVATAR, IDENTIDADE & CHAVE PIX */}
        <div className="cs-upc-top-grid">
          <div className="cs-upc-avatar-wrap">
            <div
              className={`cs-upc-avatar ${progression.insigniaClass || ''}`}
              style={{
                borderColor: progression.color,
                boxShadow: `0 0 28px ${progression.color}55`
              }}
            >
              {myMember.photoUrl ? (
                <img src={myMember.photoUrl} alt={myMember.name} />
              ) : (
                <span>{myMember.name.slice(0, 2).toUpperCase()}</span>
              )}
            </div>
            <div
              className="cs-upc-avatar-insignia"
              title={`${progression.icon} ${progression.title}`}
              style={{
                borderColor: progression.color,
                background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
                boxShadow: `0 4px 14px ${progression.color}70`
              }}
            >
              <span className="cs-insignia-icon">{progression.icon}</span>
            </div>
          </div>

          <div className="cs-upc-identity">
            <div className="cs-upc-name-row">
              <h2 className="cs-upc-name">{myMember.name}</h2>
              <span className="cs-upc-company-pill">
                <Printer size={11} className="text-cyan-bright" />
                {myMember.company || 'Mega Print'}
              </span>
            </div>

            <div className="cs-upc-roles-wrap">
              <span className="cs-upc-role-main" title="Função Principal na Mega Print">
                {MP_ROLE_ICONS_MAP[myMember.role] || '🎨'} {myMember.role || 'Equipe Mega Print'}
                <span className="cs-upc-role-tag main">Principal</span>
              </span>

              {Array.isArray(myMember.secondaryRoles) &&
                myMember.secondaryRoles.map((secRole) => (
                  <span key={secRole} className="cs-upc-role-sec">
                    {MP_ROLE_ICONS_MAP[secRole] || '✨'} {secRole}
                    <span className="cs-upc-role-tag sec">Adicional</span>
                  </span>
                ))}
            </div>
          </div>

          {/* CHAVE PIX */}
          <div className="cs-upc-pix-box">
            {isEditingPix ? (
              <div className="cs-upc-pix-edit">
                <input
                  type="text"
                  className="cs-upc-pix-input"
                  placeholder="Chave PIX (CPF, celular, e-mail...)"
                  value={pixInput}
                  autoFocus
                  onChange={(e) => setPixInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleSavePix();
                    }
                    if (e.key === 'Escape') setIsEditingPix(false);
                  }}
                />
                <button
                  type="button"
                  className="cs-upc-pix-btn save"
                  onClick={handleSavePix}
                  disabled={isSavingPix}
                  title="Salvar Chave PIX"
                >
                  <Check size={13} />
                </button>
                <button
                  type="button"
                  className="cs-upc-pix-btn cancel"
                  onClick={() => setIsEditingPix(false)}
                  disabled={isSavingPix}
                  title="Cancelar"
                >
                  <X size={13} />
                </button>
              </div>
            ) : (
              <div className="cs-upc-pix-display">
                <div className="cs-upc-pix-header">
                  <CreditCard size={12} className="text-cyan-bright" />
                  <span>CHAVE PIX</span>
                </div>
                <div className="cs-upc-pix-body">
                  <strong
                    className={`cs-upc-pix-val ${!myMember?.pixKey ? 'empty' : ''}`}
                    title={myMember?.pixKey || 'Nenhuma chave cadastrada'}
                  >
                    {myMember?.pixKey || 'Não cadastrada'}
                  </strong>
                  {myMember?.pixKey ? (
                    <div className="cs-upc-pix-actions">
                      <button
                        type="button"
                        onClick={handleCopyPix}
                        className={`cs-upc-pix-action-btn copy ${copiedPix ? 'copied' : ''}`}
                        title="Copiar Chave PIX"
                      >
                        {copiedPix ? <Check size={11} /> : <Copy size={11} />}
                        <span>{copiedPix ? 'Copiado!' : 'Copiar'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleStartEditPix}
                        className="cs-upc-pix-action-btn edit"
                        title="Editar Chave PIX"
                      >
                        <Edit2 size={11} />
                      </button>
                      <button
                        type="button"
                        onClick={handleDeletePix}
                        className="cs-upc-pix-action-btn delete"
                        title="Excluir Chave PIX"
                      >
                        <Trash2 size={11} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={handleStartEditPix}
                      className="cs-upc-pix-add-btn"
                    >
                      <Plus size={11} /> Cadastrar PIX
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="cs-upc-divider" />

        {/* SEÇÃO DE GAMIFICAÇÃO CMYK MEGA PRINT */}
        <div
          className="cs-upc-gamification"
          style={{ '--tier-accent': progression.color || '#00aeef' }}
        >
          <div className="cs-upc-tier-row cs-upc-tier-showcase">
            {/* Medalhão de Emblema da Patente CMYK */}
            <div className="cs-upc-tier-emblem" title={`Patente Nível ${progression.level}: ${progression.title}`}>
              <span className="cs-upc-tier-emblem-icon">{progression.icon || '🎨'}</span>
              <span className="cs-upc-tier-emblem-lvl">NV {progression.level}</span>
            </div>

            <div className="cs-upc-tier-lead">
              <div className="cs-upc-tier-badge">
                <span className="cs-upc-tier-pill">
                  NÍVEL {progression.level} DE 10
                </span>
                <span className="cs-upc-tier-sub">Patente Gráfica CMYK</span>
                {progression.level < 10 && progression.nextTier?.title && (
                  <span className="cs-upc-tier-next-hint">
                    Próxima: <strong>{progression.nextTier.title}</strong>
                  </span>
                )}
              </div>
              <h3 className="cs-upc-tier-heading">
                {progression.title}
              </h3>
              <p className="cs-upc-tier-desc">{progression.description}</p>
            </div>

            <div className="cs-upc-score-lead cs-upc-score-card">
              <div className="cs-upc-score-display">
                <Sparkles size={19} className="text-amber" />
                <span className="cs-upc-score-val">
                  {Number(progression.score || 0).toLocaleString('pt-BR')}
                </span>
                <span className="cs-upc-score-unit">XP CMYK</span>
              </div>
              <button
                type="button"
                className="cs-upc-extrato-btn"
                onClick={() => setIsXpModalOpen(true)}
                title="Abrir Extrato Completo CMYK, 10 Patentes, Especialidades e 16 Conquistas"
              >
                <span>Ver Extrato</span>
                <ChevronRight size={14} />
              </button>
            </div>
          </div>

          {/* Barra de Progresso CMYK */}
          <div className="cs-upc-progress-section">
            <div className="cs-upc-progress-track">
              <div
                className="cs-upc-progress-bar mp-cmyk-progress-fill"
                style={{
                  width: `${Math.max(4, progression.progressPercent)}%`,
                  boxShadow: `0 0 14px ${progression.color}70`
                }}
              />
            </div>
            <div className="cs-upc-progress-labels">
              <span className="cs-upc-progress-pct">
                <Zap size={12} className="text-cyan-bright" />
                {progression.progressPercent}% no Nível {progression.level} • {progression.overallPercent}% rumo a{' '}
                {MP_MAX_CAREER_XP.toLocaleString('pt-BR')} XP
              </span>
              <span className="cs-upc-progress-rem">
                {progression.level >= 10
                  ? '🌟 Patente Lendária Máxima da Mega Print (Hall da Fama)'
                  : `Faltam ${progression.remainingForNext} XP para o Nível ${progression.level + 1} (${progression.nextTier?.title || ''})`}
              </span>
            </div>
          </div>

          {/* Timeline de Níveis Superados */}
          <div className="cs-upc-timeline-row">
            <span className="cs-upc-timeline-label">
              <CheckCircle2 size={13} className="text-emerald" />
              <span>Níveis superados:</span>
            </span>
            <div className="cs-upc-timeline-chips">
              {progression.completedTiers.map((t) => (
                <span key={t.level} className="cs-upc-timeline-chip">
                  {t.icon} Nível {t.level} ({t.title})
                </span>
              ))}
              <span
                className="cs-upc-timeline-current-chip"
                style={{ color: progression.color, borderColor: `${progression.color}66` }}
              >
                👑 Nível {progression.level} (Atual)
              </span>
            </div>
          </div>

          {/* Pontuando em (Especialidades Gráficas Ativas) */}
          <div className="cs-upc-roles-scoring">
            <span className="cs-upc-roles-scoring-label">
              <Target size={13} className="text-cyan-bright" />
              <span>Pontuando em:</span>
            </span>
            <div className="cs-upc-roles-scoring-list">
              {profile.activeSpecialtiesSummary.length > 0 ? (
                profile.activeSpecialtiesSummary.map((spec) => (
                  <button
                    key={spec.id}
                    type="button"
                    className={`cs-upc-role-chip ${spec.isAssignedRole ? 'is-assigned-role' : ''}`}
                    onClick={() => setIsXpModalOpen(true)}
                    title={`${spec.name}: ${spec.unitDisplay} gerando +${spec.points} XP CMYK.`}
                  >
                    <span className="chip-ico">{spec.icon}</span>
                    <span className="chip-txt">{spec.name}</span>
                    <strong className="chip-pts" style={{ color: spec.color }}>
                      +{spec.points} XP
                    </strong>
                  </button>
                ))
              ) : Array.isArray(profile.linkedSpecialtyIds) && profile.linkedSpecialtyIds.length > 0 ? (
                MP_OFFICIAL_SPECIALTIES.filter((sp) => profile.linkedSpecialtyIds.includes(sp.id)).map((spec) => (
                  <button
                    key={spec.id}
                    type="button"
                    className="cs-upc-role-chip is-assigned-role"
                    onClick={() => setIsXpModalOpen(true)}
                    title={`Especialidade vinculada à sua função (${spec.rateLabel}). Atue em orçamentos, artes ou produção para pontuar!`}
                  >
                    <span className="chip-ico">{spec.icon}</span>
                    <span className="chip-txt">{spec.name}</span>
                    <strong className="chip-pts" style={{ color: spec.color }}>
                      {spec.rateLabel}
                    </strong>
                  </button>
                ))
              ) : (
                <span className="cs-upc-role-empty">
                  🎨 Elabore orçamentos, anexe artes ou conclua entregas para pontuar nas especialidades da Mega Print!
                </span>
              )}
            </div>
          </div>

          {/* 4 Trilhas CMYK */}
          <div className="mp-cmyk-tracks-grid">
            {MP_TRACKS.map((track) => {
              const tData = profile.trackScores[track.id] || { xp: 0, count: 0, unitLabel: '' };
              return (
                <button
                  key={track.id}
                  type="button"
                  className="mp-cmyk-track-card"
                  style={{ '--track-color': track.color }}
                  onClick={() => setIsXpModalOpen(true)}
                  title={`${track.name}: ${track.desc}`}
                >
                  <div className="mp-track-top">
                    <span className="mp-track-letter" style={{ background: track.color }}>
                      {track.key}
                    </span>
                    <span className="mp-track-name">{track.shortName}</span>
                    <strong className="mp-track-xp" style={{ color: track.color }}>
                      +{tData.xp} XP
                    </strong>
                  </div>
                  <div className="mp-track-meta">
                    <span>
                      {track.icon} {tData.count} {tData.unitLabel}
                    </span>
                    <small>{track.desc}</small>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Vitrine Compacta de Conquistas & Insígnias dentro do Card Hero (16 de 16) */}
          {profile.allAchievements && (
            <div className="cs-upc-achievements-tray">
              <div className="cs-upc-achievements-header">
                <div className="cs-upc-achievements-title">
                  <Award size={15} className="text-amber" />
                  <span>Conquistas &amp; Insígnias Mega Print</span>
                  <span className="cs-upc-achievements-count">
                    ({profile.unlockedCount} de {profile.totalAchievementsCount} desbloqueadas)
                  </span>
                </div>
                <button
                  type="button"
                  className="cs-upc-achievements-see-all"
                  onClick={() => setIsXpModalOpen(true)}
                  title="Ver todas as 16 conquistas, requisitos e patentes"
                >
                  <span>Ver Todos os Desafios</span>
                  <ChevronRight size={13} />
                </button>
              </div>

              <div className="cs-upc-achievements-grid">
                {profile.allAchievements.map((ach) => (
                  <div
                    key={ach.id}
                    className={`cs-upc-ach-badge ${ach.isUnlocked ? 'is-unlocked' : 'is-locked'}`}
                    style={ach.isUnlocked ? { borderColor: `${ach.color}55` } : undefined}
                    title={`${ach.name} (${ach.rarity}): ${ach.desc}. Progresso: ${ach.current}/${ach.target}`}
                    onClick={() => setIsXpModalOpen(true)}
                  >
                    <span className="cs-ach-icon">{ach.icon}</span>
                    <div className="cs-ach-info">
                      <strong className="cs-ach-name">{ach.name}</strong>
                      <span className="cs-ach-status">
                        {ach.isUnlocked ? (
                          <span className="ach-unlocked-lbl" style={{ color: ach.color }}>
                            ✅ Conquistado
                          </span>
                        ) : (
                          <span className="ach-locked-lbl">
                            🔒 {ach.current}/{ach.target}
                          </span>
                        )}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* ================================================================= */}
      {/* 2. RESUMO FINANCEIRO DO MÊS (MESMO PADRÃO OFICIAL DA MEGAFILMES)  */}
      {/* ================================================================= */}
      <div className="cs-section-block">
        <div className="cs-section-header-row">
          <div>
            <h3 className="cs-section-heading">
              <DollarSign size={18} className="text-amber" />
              Meu Fechamento &amp; Saldo do Mês
            </h3>
            <span className="cs-section-header-sub">
              Apuração oficial e transparente de horas extras, diárias, cachês e vales salariais • {closingPeriodBadge}
            </span>
          </div>

          <div className="cs-fin-header-actions">
            <div className="cs-month-switcher" title="Alternar competência financeira">
              <button type="button" onClick={handlePrevFinancialMonth} title="Mês Anterior">
                <ChevronLeft size={15} />
              </button>
              <span>
                <Calendar size={13} className="text-amber" />
                {monthLabel}
              </span>
              <button type="button" onClick={handleNextFinancialMonth} title="Próximo Mês">
                <ChevronRight size={15} />
              </button>
            </div>

            <button
              type="button"
              className="cs-btn-view-xp-extrato cs-btn-view-financial-extrato"
              onClick={() => setIsMyPaymentHistoryOpen(true)}
              title="Ver seu histórico pessoal de todos os pagamentos recebidos"
            >
              <DollarSign size={14} className="text-green" />
              <span>Histórico de Pagamentos</span>
            </button>

            <button
              type="button"
              className="cs-btn-view-xp-extrato cs-btn-view-financial-extrato"
              onClick={() => {
                setFinancialTabFilter('all');
                setIsFinancialModalOpen(true);
              }}
              title="Abrir Extrato Financeiro Transparente do Mês"
            >
              <Receipt size={14} className="text-green" />
              <span>Ver Extrato Financeiro</span>
            </button>
          </div>
        </div>

        {/* PAINEL HERO DE CLAREZA TOTAL: QUANTO TENHO PARA RECEBER + CONTA PASSO A PASSO */}
        {(() => {
          const isPaid = Boolean(financialSummary.isPaid);
          const isOpen = Boolean(financialSummary.isCycleOpen ?? currentCycleStatus.isCycleOpen);
          const shortPeriod = currentCycleStatus.shortPeriodBR || closingPeriodBadge;
          const closingDateBR = currentCycleStatus.closingDateBR || 'dia 05';
          const closingDayShort = currentCycleStatus.closingDayShortBR || '05';
          const remVal = isPaid
            ? Number(financialSummary.total || 0)
            : Number((financialSummary.remainingBalance ?? financialSummary.netTotal ?? 0).toFixed(2));
          const isNeg = !isPaid && remVal < -0.01;
          const prevLabel =
            financialSummary.previousBalanceLabel ||
            formatFinancialMonthLabel(shiftFinancialMonthKey(currentMonthKey, -1));
          const prevKey = financialSummary.previousBalanceMonthKey || shiftFinancialMonthKey(currentMonthKey, -1);
          const prevShortName = String(prevLabel || 'Mês anterior').split(' ')[0];

          return (
            <div
              className={`cs-fin-clarity-hero ${
                isPaid ? 'is-paid' : isNeg ? 'is-negative' : isOpen ? 'is-open' : 'is-pending'
              }`}
            >
              <div className="cs-fch-main">
                <div className="cs-fch-badges-row">
                  {isOpen ? (
                    <span className="cs-fch-cycle-pill is-open">
                      <span className="cs-fch-live-dot" />
                      Ciclo em Andamento • {shortPeriod} (fecha em {closingDayShort})
                    </span>
                  ) : isPaid ? (
                    <span className="cs-fch-cycle-pill is-paid">
                      <CheckCircle2 size={13} />
                      Competência Encerrada em {closingDateBR} • Quitada
                    </span>
                  ) : (
                    <span className="cs-fch-cycle-pill is-pending">
                      <Clock size={13} />
                      Competência Encerrada em {closingDateBR} • Aguardando Pagamento
                    </span>
                  )}

                  {!isPaid && (
                    <span className="cs-fch-forecast-tag">
                      📅 Pagamento: a partir de {closingDateBR} (PIX)
                    </span>
                  )}
                </div>

                <span className="cs-fch-eyebrow">
                  {isPaid
                    ? `VALOR RECEBIDO EM ${monthLabel.toUpperCase()}`
                    : isNeg
                      ? 'ADIANTAMENTO / VALE A COMPENSAR'
                      : isOpen
                        ? 'QUANTO TENHO PARA RECEBER (ACUMULADO ATÉ HOJE)'
                        : `VALOR LÍQUIDO A RECEBER (${monthLabel.toUpperCase()})`}
                </span>

                <div className="cs-fch-amount-row">
                  <strong
                    className={`cs-fch-big-amount ${
                      isPaid ? 'is-paid' : isNeg ? 'is-negative' : remVal > 0 ? 'is-gold' : 'is-neutral'
                    }`}
                  >
                    {formatBRL(isNeg ? remVal : Math.max(0, remVal))}
                  </strong>
                </div>

                <p className="cs-fch-explain">
                  {isPaid ? (
                    <>
                      ✅ Os valores desta competência ({shortPeriod}) já foram pagos e quitados
                      {financialSummary.clearedAt ? (
                        <>
                          {' '}
                          em <strong>{formatDateTimeBR(financialSummary.clearedAt)}</strong>
                        </>
                      ) : null}
                      .
                    </>
                  ) : isOpen &&
                    Math.abs(remVal) <= 0.01 &&
                    financialSummary.currentMonthGross > 0 &&
                    (financialSummary.totalAdvancesVal > 0 || financialSummary.paidAmount > 0) ? (
                    <>
                      Você acumulou <strong>{formatBRL(financialSummary.currentMonthGross)}</strong> neste ciclo de{' '}
                      {monthLabel} até agora, valor já compensado por{' '}
                      <strong>-{formatBRL(financialSummary.totalAdvancesVal + financialSummary.paidAmount)}</strong> em
                      vale/adiantamento recebido. Novos lançamentos até <strong>{closingDateBR}</strong> somarão ao seu
                      valor a receber!
                    </>
                  ) : isOpen && isNeg ? (
                    <>
                      Seus vales/adiantamentos neste ciclo (
                      <strong>-{formatBRL(financialSummary.totalAdvancesVal)}</strong>) superam os ganhos acumulados até
                      hoje (<strong>{formatBRL(financialSummary.currentMonthGross)}</strong>). Novos ganhos até{' '}
                      <strong>{closingDateBR}</strong> abaterão essa diferença automaticamente.
                    </>
                  ) : isOpen && remVal > 0 ? (
                    <>
                      Este é o seu saldo líquido acumulado até hoje em <strong>{monthLabel}</strong> ({shortPeriod}). O
                      fechamento do mês ocorre todo <strong>dia 05 ({closingDateBR})</strong>, podendo o pagamento ser
                      feito no dia 05 ou posterior.
                    </>
                  ) : isOpen ? (
                    <>
                      O ciclo de <strong>{monthLabel}</strong> ({shortPeriod}) está acontecendo agora e encerra em{' '}
                      <strong>{closingDateBR}</strong>. À medida que forem registrados horas extras, diárias, cachês ou
                      vales, seu saldo aparecerá aqui automaticamente.
                    </>
                  ) : remVal > 0 ? (
                    <>
                      O ciclo de <strong>{monthLabel}</strong> ({shortPeriod}) encerrou em{' '}
                      <strong>{closingDateBR}</strong>. Este é o valor líquido fechado que você tem para receber da
                      empresa.
                    </>
                  ) : (
                    <>Nenhum saldo pendente a receber nesta competência.</>
                  )}
                </p>

                {isOpen &&
                  prevKey >= PAYROLL_CARRYOVER_START_MONTH &&
                  (financialSummary.previousBalanceAmount > 0 ? (
                    <button
                      type="button"
                      className="cs-fch-prev-notice is-unpaid"
                      onClick={() => setCurrentMonthKey(prevKey)}
                      title={`Clique para abrir os detalhes de ${prevLabel}`}
                    >
                      <AlertCircle size={14} />
                      <span>
                        Inclui <strong>+{formatBRL(financialSummary.previousBalanceAmount)}</strong> pendentes da folha
                        de <strong>{prevLabel}</strong> (encerrada dia 05) • Ver {prevShortName} →
                      </span>
                    </button>
                  ) : financialSummary.prevMonthIsPaid ? (
                    <button
                      type="button"
                      className="cs-fch-prev-notice is-settled"
                      onClick={() => setCurrentMonthKey(prevKey)}
                      title={`Clique para consultar o extrato quitado de ${prevLabel}`}
                    >
                      <CheckCircle2 size={14} />
                      <span>
                        Folha anterior de <strong>{prevLabel}</strong> (até dia 05):{' '}
                        <strong>✅ Já paga ({formatBRL(financialSummary.prevMonthPaidAmount)}</strong>
                        {financialSummary.prevMonthClearedAt
                          ? ` em ${formatDateBR(financialSummary.prevMonthClearedAt)}`
                          : ''}
                        <strong>)</strong> • Ver {prevShortName} →
                      </span>
                    </button>
                  ) : null)}
              </div>

              {/* COLUNA DIREITA: CONTA TRANSPARENTE PASSO A PASSO */}
              <div className="cs-fin-clarity-ledger">
                <div className="cs-fcl-title">
                  <Receipt size={13} />
                  <span>Como chegamos neste valor</span>
                </div>

                <div className="cs-fcl-row">
                  <span>(+) Ganhos deste ciclo ({shortPeriod})</span>
                  <strong className="is-credit">+{formatBRL(financialSummary.currentMonthGross)}</strong>
                </div>

                {prevKey >= PAYROLL_CARRYOVER_START_MONTH && currentMonthKey > PAYROLL_CARRYOVER_START_MONTH && (
                  <div className="cs-fcl-row">
                    <span>
                      {financialSummary.previousBalanceAmount < 0
                        ? `(−) Saldo a compensar (${prevShortName})`
                        : `(+) Saldo pendente de ${prevShortName}`}
                    </span>
                    {financialSummary.previousBalanceAmount !== 0 ? (
                      <strong className={financialSummary.previousBalanceAmount < 0 ? 'is-debit' : 'is-carry'}>
                        {financialSummary.previousBalanceAmount > 0 ? '+' : ''}
                        {formatBRL(financialSummary.previousBalanceAmount)}
                      </strong>
                    ) : (
                      <strong className="is-settled-zero">
                        R$ 0,00 {financialSummary.prevMonthIsPaid ? '(Já pago)' : ''}
                      </strong>
                    )}
                  </div>
                )}

                <div className="cs-fcl-row">
                  <span>
                    (−) Vales &amp; Adiantamentos
                    {financialSummary.advancesCount > 0 ? ` (${financialSummary.advancesCount})` : ''}
                  </span>
                  <strong className={financialSummary.totalAdvancesVal > 0 ? 'is-debit' : 'is-muted'}>
                    {financialSummary.totalAdvancesVal > 0
                      ? `-${formatBRL(financialSummary.totalAdvancesVal)}`
                      : 'R$ 0,00'}
                  </strong>
                </div>

                {!isPaid && financialSummary.paidAmount > 0 && (
                  <div className="cs-fcl-row">
                    <span>(−) Pagamentos já recebidos neste ciclo</span>
                    <strong className="is-settled-zero">-{formatBRL(financialSummary.paidAmount)}</strong>
                  </div>
                )}

                <div className="cs-fcl-divider" />

                <div className="cs-fcl-total-row">
                  <span>
                    {isPaid ? '(=) Total Quitado' : isNeg ? '(=) Saldo a Compensar' : '(=) Valor a Receber'}
                  </span>
                  <strong className={isPaid ? 'is-paid' : isNeg ? 'is-debit' : 'is-gold'}>
                    {formatBRL(remVal)}
                  </strong>
                </div>
              </div>
            </div>
          );
        })()}

        <div className="cs-summary-grid">
          {/* Card Horas Extras */}
          <div
            className="cs-summary-card cs-card-hours is-clickable"
            onClick={() => {
              setFinancialTabFilter('credits');
              setIsFinancialModalOpen(true);
            }}
            title="Clique para ver o extrato detalhado de horas extras"
            style={{ cursor: 'pointer' }}
          >
            <div className="cs-card-header">
              <span className="cs-card-lbl">Horas Extras ({financialSummary.totalHours}h)</span>
              <Clock size={18} className="text-amber" />
            </div>
            <strong className="cs-card-val text-amber">{formatBRL(financialSummary.totalHoursVal)}</strong>
            <span className="cs-card-sub" title="Taxa individual por hora extra">
              Taxa: {formatBRL(myMember.hourlyRate || 50)} / hora extra
            </span>
          </div>

          {/* Card Diárias */}
          <div
            className="cs-summary-card cs-card-travel is-clickable"
            onClick={() => {
              setFinancialTabFilter('credits');
              setIsFinancialModalOpen(true);
            }}
            title="Clique para ver o extrato detalhado de diárias"
            style={{ cursor: 'pointer' }}
          >
            <div className="cs-card-header">
              <span className="cs-card-lbl">Diárias ({financialSummary.totalDays} dias)</span>
              <Compass size={18} className="text-cyan" />
            </div>
            <strong className="cs-card-val text-cyan">{formatBRL(financialSummary.totalDaysVal)}</strong>
            <span className="cs-card-sub">Taxa diária: {formatBRL(myMember.dailyRate || 200)}/dia</span>
          </div>

          {/* Card Personalizadas (Cachês) */}
          {financialSummary.totalCustomCount > 0 && (
            <div
              className="cs-summary-card cs-card-custom is-clickable"
              onClick={() => {
                setFinancialTabFilter('credits');
                setIsFinancialModalOpen(true);
              }}
              title="Clique para ver os cachês personalizados"
              style={{ borderLeft: '3px solid #a855f7', background: 'rgba(168, 85, 247, 0.08)', cursor: 'pointer' }}
            >
              <div className="cs-card-header">
                <span className="cs-card-lbl">Personalizadas ({financialSummary.totalCustomCount})</span>
                <Sparkles size={18} className="text-purple" />
              </div>
              <strong className="cs-card-val text-purple">{formatBRL(financialSummary.totalCustomVal)}</strong>
              <span className="cs-card-sub">Cachês e valores fixos acordados</span>
            </div>
          )}

          {/* Card Reembolsos */}
          {financialSummary.totalReimbursementsVal > 0 && (
            <div
              className="cs-summary-card cs-card-reimb is-clickable"
              onClick={() => {
                setFinancialTabFilter('credits');
                setIsFinancialModalOpen(true);
              }}
              title="Clique para ver os reembolsos aprovados"
              style={{ borderLeft: '3px solid #10b981', background: 'rgba(16, 185, 129, 0.08)', cursor: 'pointer' }}
            >
              <div className="cs-card-header">
                <span className="cs-card-lbl">Reembolsos ({financialSummary.totalReimbursementsCount})</span>
                <Wallet size={18} className="text-green" />
              </div>
              <strong className="cs-card-val text-green">+{formatBRL(financialSummary.totalReimbursementsVal)}</strong>
              <span className="cs-card-sub">Gastos pagos por você</span>
            </div>
          )}

          {/* Card Saldo do Mês Anterior */}
          {financialSummary.previousBalanceAmount > 0 && (
            <div
              className="cs-summary-card cs-card-carryover is-clickable"
              onClick={() => {
                setFinancialTabFilter('credits');
                setIsFinancialModalOpen(true);
              }}
              title={financialSummary.previousBalanceDetail || 'Saldo acumulado do mês anterior'}
              style={{ borderLeft: '3px solid #fb923c', background: 'rgba(251, 146, 60, 0.09)', cursor: 'pointer' }}
            >
              <div className="cs-card-header">
                <span className="cs-card-lbl">Saldo Mês Anterior</span>
                <AlertCircle size={18} className="text-orange" />
              </div>
              <strong className="cs-card-val text-orange">
                +{formatBRL(financialSummary.previousBalanceAmount)}
              </strong>
              <span className="cs-card-sub" style={{ color: '#fdba74' }}>
                {financialSummary.previousBalanceLabel || 'Competência anterior'} • Ver extrato ↗
              </span>
            </div>
          )}

          {/* Card Vales e Adiantamentos Concedidos */}
          <div
            className="cs-summary-card cs-card-advances is-clickable"
            onClick={() => {
              setFinancialTabFilter('debits');
              setIsFinancialModalOpen(true);
            }}
            style={{
              borderLeft: '3px solid #f43f5e',
              background:
                financialSummary.totalAdvancesVal > 0 ? 'rgba(244, 63, 94, 0.08)' : 'rgba(255, 255, 255, 0.02)',
              cursor: 'pointer'
            }}
            title="Clique para ver o extrato detalhado dos seus vales e adiantamentos salariais"
          >
            <div className="cs-card-header">
              <span className="cs-card-lbl">
                Vales &amp; Adiantamentos
                {financialSummary.advancesCount > 0 && ` (${financialSummary.advancesCount})`}
              </span>
              <Receipt size={18} className="text-rose" />
            </div>
            <strong className={`cs-card-val ${financialSummary.totalAdvancesVal > 0 ? 'text-rose' : 'text-muted'}`}>
              {financialSummary.totalAdvancesVal > 0 ? `-${formatBRL(financialSummary.totalAdvancesVal)}` : 'R$ 0,00'}
            </strong>
            <span
              className="cs-card-sub"
              style={{ color: financialSummary.totalAdvancesVal > 0 ? '#fda4af' : '#94a3b8' }}
            >
              {financialSummary.totalAdvancesVal > 0
                ? 'Deduzido do saldo bruto • Ver comprovantes ↗'
                : 'Nenhum vale no mês • Ver extrato ↗'}
            </span>
          </div>

          {/* Card Total a Receber / Quitado */}
          <div
            className={`cs-summary-card cs-card-total is-clickable ${financialSummary.isPaid ? 'is-paid' : 'is-pending'}`}
            onClick={() => {
              setFinancialTabFilter('all');
              setIsFinancialModalOpen(true);
            }}
            title="Clique para abrir o extrato financeiro completo"
            style={{ cursor: 'pointer' }}
          >
            <div className="cs-card-header">
              <span className="cs-card-lbl">
                {financialSummary.isPaid
                  ? 'Total Quitado'
                  : financialSummary.isPartial
                    ? 'A Receber (Restante)'
                    : financialSummary.remainingBalance < 0
                      ? 'Vale a Compensar'
                      : financialSummary.isCycleOpen
                        ? 'A Receber (Até Agora)'
                        : 'Valor Líquido a Receber'}
              </span>
              {financialSummary.isPaid ? (
                <CheckCircle2 size={18} className="text-green" />
              ) : (
                <DollarSign size={18} className="text-gold" />
              )}
            </div>
            <strong
              className={`cs-card-val ${
                financialSummary.isPaid
                  ? 'text-green'
                  : financialSummary.remainingBalance < 0
                    ? 'text-rose'
                    : 'text-gold'
              }`}
            >
              {formatBRL(financialSummary.total)}
            </strong>
            <span className="cs-card-sub">
              {financialSummary.isPaid
                ? `✅ Folha quitada${financialSummary.clearedAt ? ` em ${formatDateBR(financialSummary.clearedAt)}` : ''}`
                : financialSummary.isPartial
                  ? `Já pago: ${formatBRL(financialSummary.paidAmount)} • Líquido: ${formatBRL(financialSummary.netTotal)}`
                  : financialSummary.isCycleOpen
                    ? `🟢 Ciclo aberto (${currentCycleStatus.shortPeriodBR} • fecha ${currentCycleStatus.closingDayShortBR})`
                    : `⏳ Fechado em ${currentCycleStatus.closingDateBR} • Aguardando PIX`}
            </span>
          </div>
        </div>
      </div>

      {/* ================================================================= */}
      {/* 2B. KPIs DA MINHA ATUAÇÃO NA MEGA PRINT                           */}
      {/* ================================================================= */}
      <div className="mp-space-kpis">
        <div
          className="mp-space-kpi-card"
          onClick={() => onNavigateMegaPrintTab && onNavigateMegaPrintTab('quotes')}
          title="Ir para Orçamentos"
        >
          <div className="mp-sk-head">
            <span>Orçamentos Emitidos</span>
            <FileText size={16} className="text-cyan" />
          </div>
          <strong>{profile.myQuotesCount}</strong>
          <small>{profile.myApprovedQuotesCount} convertido(s) em venda</small>
        </div>

        <div
          className="mp-space-kpi-card"
          onClick={() => onNavigateMegaPrintTab && onNavigateMegaPrintTab('sales')}
          title="Ir para Vendas & Produção"
        >
          <div className="mp-sk-head">
            <span>Vendas Fechadas</span>
            <ShoppingBag size={16} className="text-emerald" />
          </div>
          <strong>{profile.mySalesCount}</strong>
          <small>Volume: {formatBRL(profile.myRevenue)}</small>
        </div>

        <div
          className="mp-space-kpi-card"
          onClick={() => onNavigateMegaPrintTab && onNavigateMegaPrintTab('queue')}
          title="Ir para Fila de Produção"
        >
          <div className="mp-sk-head">
            <span>Metragem Produzida</span>
            <Ruler size={16} className="text-orange" />
          </div>
          <strong>{(profile.myM2 > 0 ? profile.myM2 : profile.shopM2).toFixed(2)} m²</strong>
          <small>
            {profile.myM2 > 0
              ? `Suas OS • ${profile.shopM2.toFixed(1)} m² total da gráfica`
              : `Total ativo/produzido na gráfica`}
          </small>
        </div>

        <div
          className="mp-space-kpi-card"
          onClick={() => setIsXpModalOpen(true)}
          title="Ver Extrato & Galeria Completa"
        >
          <div className="mp-sk-head">
            <span>Troféus &amp; Insígnias</span>
            <Trophy size={16} className="text-amber" />
          </div>
          <strong>
            {profile.unlockedCount} <small>/ {profile.totalAchievementsCount}</small>
          </strong>
          <small>{profile.activeCmykTracksCount} de 4 trilhas CMYK ativas</small>
        </div>
      </div>

      {/* ================================================================= */}
      {/* 3. ATUAÇÃO FIEL PELAS 12 ESPECIALIDADES OFICIAIS DA MEGA PRINT    */}
      {/* ================================================================= */}
      <div className="cs-section-block">
        <div className="cs-section-header-row">
          <div>
            <h3 className="cs-section-heading">
              <Briefcase size={18} className="text-cyan-bright" />
              Minhas Atuações por Especialidade na Mega Print ({MP_OFFICIAL_SPECIALTIES.length} Especialidades Oficiais)
            </h3>
            <span className="cs-section-header-sub">
              Rastreamento fiel e pontuação das especialidades cumpridas em orçamentos, artes e produção gráfica
            </span>
          </div>

          <button
            type="button"
            className="cs-btn-view-xp-extrato"
            onClick={() => setIsXpModalOpen(true)}
            title="Abrir Extrato Completo de XP CMYK"
          >
            <Trophy size={14} className="text-amber" />
            <span>Ver Extrato de XP</span>
          </button>
        </div>

        <div className="cs-roles-grid">
          {MP_OFFICIAL_SPECIALTIES.map((spec) => {
            const mData = profile.specialtyMetrics?.[spec.id] || { count: 0, points: 0 };
            const count = mData.count || 0;
            const pts = mData.points || 0;
            const hasActivity = count > 0;
            const isLinkedSpec = Array.isArray(profile.linkedSpecialtyIds) && profile.linkedSpecialtyIds.includes(spec.id);

            return (
              <div
                key={spec.id}
                className={`cs-role-item ${hasActivity ? 'has-count' : 'no-count'} ${isLinkedSpec ? 'role-card-sec' : ''}`}
                style={hasActivity ? { borderColor: `${spec.color}48` } : undefined}
              >
                <div className="cs-role-item-left">
                  <span className="cs-role-icon">{spec.icon}</span>
                  <div className="cs-role-info">
                    <div className="cs-role-name" title={spec.desc}>
                      {spec.name}
                    </div>
                    <div className={`cs-role-status ${hasActivity ? 'is-done' : ''}`}>
                      {hasActivity ? `✅ ${spec.rateLabel}` : isLinkedSpec ? '🎯 Especialidade Vinculada' : 'Ainda não exercida'}
                    </div>
                  </div>
                </div>

                <div className="cs-role-counts-col">
                  <div
                    className={`cs-role-count-badge ${hasActivity ? 'active' : ''}`}
                    style={hasActivity ? { background: `${spec.color}22`, color: spec.color } : undefined}
                    title={spec.id === 'metragem' ? `${count} m² produzidos` : `${count}x registradas`}
                  >
                    {spec.id === 'metragem' ? `${count}m²` : `${count}x`}
                  </div>
                  {pts > 0 && (
                    <div className="cs-role-xp-mini-badge" title={`+${pts} XP gerados`}>
                      +{pts} XP
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ================================================================= */}
      {/* 4. DESAFIOS ATIVOS DA OFICINA MEGA PRINT                          */}
      {/* ================================================================= */}
      <div className="mp-space-panel">
        <div className="mp-space-panel-head">
          <div>
            <h3>
              <Flame size={17} className="text-orange" /> Desafios Ativos da Gráfica
            </h3>
            <p>Cumpra missões reais da linha de produção Mega Print para ganhar mais XP CMYK.</p>
          </div>
        </div>

        <div className="mp-quests-list">
          {shopQuests.map((q) => (
            <div key={q.id} className={`mp-quest-item ${q.isCompleted ? 'is-done' : ''}`}>
              <div className="mp-quest-icon">{q.icon}</div>
              <div className="mp-quest-body">
                <div className="mp-quest-top">
                  <strong>{q.title}</strong>
                  <span className="mp-quest-xp">{q.rewardXP}</span>
                </div>
                <p>{q.desc}</p>
              </div>
              {onNavigateMegaPrintTab && (
                <button
                  type="button"
                  className={`mp-quest-btn ${q.isCompleted ? 'done' : ''}`}
                  onClick={() => onNavigateMegaPrintTab(q.targetTab)}
                >
                  {q.isCompleted ? (
                    <>
                      <Check size={13} /> Em Dia
                    </>
                  ) : (
                    <>
                      {q.actionLabel} <ArrowRight size={13} />
                    </>
                  )}
                </button>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* ================================================================= */}
      {/* 5. MODAL COMPLETO DE EXTRATO CMYK & CARREIRA MEGA PRINT           */}
      {/* ================================================================= */}
      <MegaPrintXpModal
        isOpen={isXpModalOpen}
        onClose={() => setIsXpModalOpen(false)}
        member={myMember}
        profile={profile}
      />

      {/* ================================================================= */}
      {/* 6. MODAL DETALHADO DE EXTRATO FINANCEIRO (HORAS EXTRAS & VALES)   */}
      {/* ================================================================= */}
      {isFinancialModalOpen && (
        <div className="cs-modal-backdrop" onClick={() => setIsFinancialModalOpen(false)}>
          <div className="cs-xp-modal-container cs-fin-modal-container mp-xp-modal-shell" onClick={(e) => e.stopPropagation()}>
            <div className="cs-xp-modal-header">
              <div className="cs-xp-modal-header-left">
                <div
                  className="cs-xp-modal-icon-badge"
                  style={{
                    borderColor: '#10b981',
                    color: '#34d399',
                    background: 'rgba(16, 185, 129, 0.1)'
                  }}
                >
                  <DollarSign size={22} />
                </div>
                <div>
                  <div className="cs-xp-modal-tag-row">
                    <span
                      className="cs-xp-modal-tag"
                      style={{
                        borderColor: '#10b981',
                        color: '#34d399',
                        background: 'rgba(16, 185, 129, 0.15)'
                      }}
                    >
                      {monthLabel}
                    </span>
                    <span className="cs-xp-modal-subtag">Fechamento &amp; Saldo Mega Print</span>
                  </div>
                  <h3 className="cs-xp-modal-title">Extrato Financeiro Transparente</h3>
                </div>
              </div>

              <button
                type="button"
                className="cs-xp-modal-close"
                onClick={() => setIsFinancialModalOpen(false)}
                title="Fechar Extrato Financeiro"
              >
                <X size={20} />
              </button>
            </div>

            <div className="cs-xp-modal-body">
              <div className="cs-xp-modal-hero-card cs-fin-hero-card">
                <div className="cs-xp-modal-hero-top">
                  <div className="cs-xp-modal-score-big">
                    <span className="cs-fin-hero-amount" style={{ color: financialSummary.isPaid ? '#34d399' : '#fbbf24' }}>
                      {formatBRL(financialSummary.total)}
                    </span>
                    <span className="cs-xp-modal-score-lbl">
                      {financialSummary.isPaid
                        ? 'TOTAL SALARIAL QUITADO EM FOLHA'
                        : financialSummary.totalAdvancesVal > 0
                          ? 'SALDO LÍQUIDO A RECEBER VIA PIX'
                          : 'TOTAL APURADO (PENDENTE DE QUITAÇÃO)'}
                    </span>
                  </div>

                  <div className="cs-fin-hero-status-box">
                    <div className="cs-fin-status-pill-wrap">
                      {financialSummary.isPaid ? (
                        <span className="cs-fin-status-pill is-paid">
                          <CheckCircle2 size={13} />
                          <span>Quitado em {financialSummary.clearedAt ? formatDateBR(financialSummary.clearedAt) : 'Folha'}</span>
                        </span>
                      ) : (
                        <span className="cs-fin-status-pill is-pending">
                          <Clock size={13} />
                          <span>Previsão: {nextMonthForecast}</span>
                        </span>
                      )}
                    </div>

                    <div className="cs-fin-pix-destination-card">
                      <div className="cs-fin-pix-info">
                        <span className="cs-fin-pix-lbl">Chave PIX Cadastrada:</span>
                        <strong className="cs-fin-pix-val">
                          {myMember.pixKey ? myMember.pixKey : 'Nenhuma chave cadastrada'}
                        </strong>
                      </div>
                      {myMember.pixKey && (
                        <button
                          type="button"
                          className="cs-fin-btn-copy-pix"
                          onClick={handleCopyPix}
                          title="Copiar chave PIX"
                        >
                          {copiedPix ? <Check size={13} className="text-green" /> : <Copy size={13} />}
                          <span>{copiedPix ? 'Copiada!' : 'Copiar'}</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                <div className="cs-xp-modal-bar-wrap">
                  <div className="cs-fin-ratio-bar">
                    <div
                      className="cs-fin-ratio-fill net"
                      style={{
                        width: `${financialSummary.grossTotal > 0 ? Math.min(100, Math.max(0, (financialSummary.netTotal / financialSummary.grossTotal) * 100)) : 100}%`
                      }}
                      title={`Líquido a Receber: ${formatBRL(financialSummary.netTotal)}`}
                    />
                    {financialSummary.totalAdvancesVal > 0 && (
                      <div
                        className="cs-fin-ratio-fill advance"
                        style={{
                          width: `${Math.min(100, Math.max(0, (financialSummary.totalAdvancesVal / financialSummary.grossTotal) * 100))}%`
                        }}
                        title={`Vales Deduzidos: -${formatBRL(financialSummary.totalAdvancesVal)}`}
                      />
                    )}
                  </div>
                  <div className="cs-xp-progress-meta">
                    <span>
                      Bruto Apurado: <strong>{formatBRL(financialSummary.grossTotal)}</strong>
                      {financialSummary.totalAdvancesVal > 0 && (
                        <>
                          {' '}• Vales Deduzidos:{' '}
                          <strong className="text-rose">-{formatBRL(financialSummary.totalAdvancesVal)}</strong>
                        </>
                      )}
                    </span>
                    <span>
                      Líquido Final: <strong className="text-green">{formatBRL(financialSummary.netTotal)}</strong>
                    </span>
                  </div>
                </div>

                <div className="cs-fin-explainer-box">
                  <ShieldCheck size={18} className="text-cyan" style={{ flexShrink: 0 }} />
                  <p className="cs-fin-explainer-text">
                    <strong>Regra Oficial de Fechamento:</strong> Suas horas extras, diárias, cachês e adiantamentos salariais (vales) são consolidados automaticamente em tempo real. Os vales liberados pela Diretoria são deduzidos do saldo bruto e o pagamento do líquido é feito até o dia 05 via PIX.
                  </p>
                </div>
              </div>

              <div className="cs-xp-kpi-grid">
                <div className="cs-xp-kpi-card" style={{ borderLeft: '3px solid #f59e0b' }}>
                  <div className="cs-xp-kpi-header">
                    <span>Horas Extras ({financialSummary.totalHours}h)</span>
                    <Clock size={16} className="text-amber" />
                  </div>
                  <strong className="cs-xp-kpi-value text-amber">{formatBRL(financialSummary.totalHoursVal)}</strong>
                  <span className="cs-xp-kpi-desc">Taxa contratada: {formatBRL(myMember.hourlyRate || 50)} / hora extra</span>
                </div>

                <div className="cs-xp-kpi-card" style={{ borderLeft: '3px solid #06b6d4' }}>
                  <div className="cs-xp-kpi-header">
                    <span>Diárias ({financialSummary.totalDays}d)</span>
                    <Compass size={16} className="text-cyan" />
                  </div>
                  <strong className="cs-xp-kpi-value text-cyan">{formatBRL(financialSummary.totalDaysVal)}</strong>
                  <span className="cs-xp-kpi-desc">Taxa diária: {formatBRL(myMember.dailyRate || 200)} / dia</span>
                </div>

                <div className="cs-xp-kpi-card" style={{ borderLeft: '3px solid #a855f7' }}>
                  <div className="cs-xp-kpi-header">
                    <span>Cachês / Personalizadas</span>
                    <Sparkles size={16} className="text-purple" />
                  </div>
                  <strong className="cs-xp-kpi-value text-purple">{formatBRL(financialSummary.totalCustomVal)}</strong>
                  <span className="cs-xp-kpi-desc">{financialSummary.totalCustomCount} registro(s) com cachê fixo</span>
                </div>

                <div className="cs-xp-kpi-card" style={{ borderLeft: '3px solid #f43f5e' }}>
                  <div className="cs-xp-kpi-header">
                    <span>Vales &amp; Adiantamentos</span>
                    <Receipt size={16} className="text-rose" />
                  </div>
                  <strong className="cs-xp-kpi-value text-rose">
                    {financialSummary.totalAdvancesVal > 0 ? `-${formatBRL(financialSummary.totalAdvancesVal)}` : 'R$ 0,00'}
                  </strong>
                  <span className="cs-xp-kpi-desc">{financialSummary.advancesCount} adiantamento(s) no mês</span>
                </div>
              </div>

              <div className="cs-fin-entries-section">
                <div className="cs-fin-entries-header">
                  <div>
                    <h4 className="cs-xp-modal-heading">
                      <Receipt size={17} className="text-emerald" />
                      Lançamentos &amp; Memória de Cálculo do Mês
                    </h4>
                    <span className="cs-xp-modal-heading-sub">
                      Rastreamento transparente de cada hora extra, diária e vale concedido
                    </span>
                  </div>

                  <div className="cs-fin-tabs-group">
                    <button
                      type="button"
                      className={`cs-fin-tab-btn ${financialTabFilter === 'all' ? 'active' : ''}`}
                      onClick={() => setFinancialTabFilter('all')}
                    >
                      Todos ({financialEntries.length})
                    </button>
                    <button
                      type="button"
                      className={`cs-fin-tab-btn ${financialTabFilter === 'credits' ? 'active' : ''}`}
                      onClick={() => setFinancialTabFilter('credits')}
                    >
                      Créditos ({financialEntries.filter((e) => e.type === 'credit').length})
                    </button>
                    <button
                      type="button"
                      className={`cs-fin-tab-btn ${financialTabFilter === 'debits' ? 'active' : ''}`}
                      onClick={() => setFinancialTabFilter('debits')}
                    >
                      Vales ({financialEntries.filter((e) => e.type === 'debit').length})
                    </button>
                  </div>
                </div>

                {filteredFinancialEntries.length > 0 ? (
                  <div className="cs-fin-entries-table-wrap">
                    <table className="cs-fin-entries-table">
                      <thead>
                        <tr>
                          <th>Data</th>
                          <th>Categoria</th>
                          <th>Referência</th>
                          <th>Memória de Cálculo</th>
                          <th className="text-right">Valor</th>
                          <th className="text-center">Comprovante</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredFinancialEntries.map((item) => (
                          <tr key={item.id} className={`cs-fin-row ${item.type}`}>
                            <td className="cs-fin-cell-date">
                              <span className="cs-fin-date-badge">
                                <Calendar size={11} />
                                {formatDateBR(item.date)}
                              </span>
                            </td>
                            <td className="cs-fin-cell-cat">
                              <span
                                className="cs-fin-cat-pill"
                                style={{
                                  borderColor: `${item.badgeColor}40`,
                                  background: `${item.badgeColor}15`,
                                  color: item.badgeColor
                                }}
                              >
                                {item.categoryLabel}
                              </span>
                            </td>
                            <td className="cs-fin-cell-ref">
                              <strong className="cs-fin-item-title">{item.title}</strong>
                              <span className="cs-fin-item-code">{item.missionCode}</span>
                            </td>
                            <td className="cs-fin-cell-detail">
                              <span className="cs-fin-calc-detail">{item.detail}</span>
                            </td>
                            <td className="cs-fin-cell-amount text-right">
                              <strong className={`cs-fin-amount ${item.type === 'credit' ? 'text-green' : 'text-rose'}`}>
                                {item.type === 'credit' ? `+${formatBRL(item.amount)}` : `-${formatBRL(item.amount)}`}
                              </strong>
                            </td>
                            <td className="cs-fin-cell-receipt text-center">
                              {item.receiptUrl ? (
                                <button
                                  type="button"
                                  className="cs-fin-btn-receipt adv-btn-view-receipt"
                                  onClick={() => setViewingReceipt(item.receiptUrl)}
                                  title="Visualizar comprovante de transferência anexado"
                                >
                                  <FileText size={13} />
                                  <span>Ver Anexo</span>
                                </button>
                              ) : (
                                <span className="text-muted" style={{ fontSize: '0.72rem' }}>—</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <div className="cs-fin-empty-state">
                    <Receipt size={32} className="text-muted" style={{ opacity: 0.4, marginBottom: 8 }} />
                    <strong>Nenhum lançamento financeiro encontrado para este filtro.</strong>
                    <p>Suas diárias, horas extras e vales do mês aparecerão detalhados aqui.</p>
                  </div>
                )}
              </div>
            </div>

            <div className="cs-xp-modal-footer">
              <div className="cs-fin-footer-summary">
                <span>Bruto: <strong className="text-amber">+{formatBRL(financialSummary.grossTotal)}</strong></span>
                <span>•</span>
                <span>Vales: <strong className="text-rose">-{formatBRL(financialSummary.totalAdvancesVal)}</strong></span>
                <span>•</span>
                <span>Líquido: <strong className="text-green">={formatBRL(financialSummary.netTotal)}</strong></span>
              </div>

              <div className="cs-fin-footer-btns">
                <button
                  type="button"
                  className="btn-secondary cs-btn-detalhes-fin"
                  onClick={() => setIsOfficialStatementModalOpen(true)}
                  title="Abrir detalhamento financeiro oficial com emissão de PDF e envio no WhatsApp"
                >
                  <FileText size={15} />
                  <span>Detalhamento Financeiro</span>
                </button>
                <button
                  type="button"
                  className="btn-primary"
                  onClick={() => setIsFinancialModalOpen(false)}
                >
                  Concluir
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Modal Oficial de Detalhamento & Fechamento Financeiro (PDF / WhatsApp) */}
      {isOfficialStatementModalOpen && (
        <FinancialOfficialStatementModal
          collaborator={myMember}
          monthKey={currentMonthKey}
          monthLabel={monthLabel}
          financialSummary={financialSummary}
          financialEntries={financialEntries}
          currentUser={currentUser}
          onClose={() => setIsOfficialStatementModalOpen(false)}
        />
      )}

      {/* Modal de Histórico Pessoal de Pagamentos Recebidos */}
      <PaymentHistoryModal
        isOpen={isMyPaymentHistoryOpen}
        mode="collaborator"
        initialMonth="all"
        collaboratorName={myMember?.name || currentUser?.name || ''}
        onClose={() => setIsMyPaymentHistoryOpen(false)}
      />

      {/* Modal de Pré-visualização de Comprovante de Vale */}
      {previewReceiptUrl && (
        <div className="advances-modal-overlay" onClick={() => setViewingReceipt(null)} style={{ zIndex: 100010 }}>
          <div className="advances-modal-card" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 620 }}>
            <div className="advances-modal-header">
              <h3 className="advances-modal-title" style={{ fontSize: '1rem', display: 'flex', alignItems: 'center', gap: 6 }}>
                <Receipt size={17} className="text-rose" />
                Comprovante de Transferência do Vale
              </h3>
              <button
                type="button"
                className="advances-modal-close"
                onClick={() => setViewingReceipt(null)}
              >
                ✕
              </button>
            </div>
            <div style={{ padding: '16px 0', textAlign: 'center' }}>
              <img
                src={previewReceiptUrl}
                alt="Comprovante de Transferência"
                style={{ maxWidth: '100%', maxHeight: '65vh', borderRadius: 8, border: '1px solid rgba(255,255,255,0.1)' }}
              />
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 12 }}>
              <a
                href={previewReceiptUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-secondary"
                style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: '0.8rem' }}
              >
                <ExternalLink size={13} />
                <span>Abrir Original</span>
              </a>
              <button
                type="button"
                className="btn-primary"
                onClick={() => setViewingReceipt(null)}
              >
                Fechar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
