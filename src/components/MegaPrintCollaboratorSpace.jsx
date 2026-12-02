import React, { useState, useMemo } from 'react';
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
  Crown,
  Ruler,
  Briefcase,
  Package
} from 'lucide-react';
import {
  MP_MAX_CAREER_XP,
  MP_TRACKS,
  MP_OFFICIAL_SPECIALTIES,
  calculateMegaPrintProfile,
  buildMegaPrintLeaderboard,
  buildMegaPrintShopQuests
} from '../utils/megaPrintGamification';
import { alertDialog, confirmDialog } from '../utils/dialog';

function formatBRL(val) {
  return (Number(val) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function formatDateBR(dateStr) {
  if (!dateStr) return '—';
  const clean = String(dateStr).split('T')[0].split(' ')[0];
  const parts = clean.split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return dateStr;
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

              return (
                <div
                  key={spec.id}
                  className={`cs-xp-role-card ${hasPts ? 'has-points' : ''}`}
                  style={hasPts ? { borderColor: `${spec.color}55` } : undefined}
                >
                  <div className="cs-xp-role-card-top">
                    <span className="cs-xp-role-card-icon">{spec.icon}</span>
                    <div className="cs-xp-role-card-meta">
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

  // Perfil gamificado independente da Mega Print
  const mpData = useMemo(() => ({ quotes, sales, items, clients }), [quotes, sales, items, clients]);
  const profile = useMemo(() => {
    if (!myMember) return null;
    return calculateMegaPrintProfile(myMember, mpData);
  }, [myMember, mpData]);

  const leaderboard = useMemo(() => buildMegaPrintLeaderboard(members, mpData), [members, mpData]);
  const shopQuests = useMemo(() => buildMegaPrintShopQuests({ quotes, sales }), [quotes, sales]);

  const myRankPosition = useMemo(() => {
    if (!myMember) return null;
    const idx = leaderboard.findIndex(
      (r) =>
        String(r.id) === String(myMember.id) ||
        r.name.trim().toLowerCase() === myMember.name.trim().toLowerCase()
    );
    return idx >= 0 ? idx + 1 : null;
  }, [leaderboard, myMember]);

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
    <div className="mp-space-container">
      {/* ================================================================= */}
      {/* 1. CARD HERO UNIFICADO: IDENTIDADE, PIX, PATENTE CMYK & CONQUISTAS */}
      {/* ================================================================= */}
      <div className="cs-unified-profile-card mp-space-hero-card">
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
              <span className="mp-space-brand-pill">
                <Printer size={11} />
                Mega Print Comunicação Visual
              </span>
              {myRankPosition && (
                <span className="mp-space-rank-pill" title="Sua colocação no Ranking da Mega Print">
                  <Crown size={11} /> #{myRankPosition} no Ranking
                </span>
              )}
            </div>

            <div className="cs-upc-roles-wrap">
              <span className="cs-upc-role-main" title="Função Principal na Mega Print">
                🎨 {myMember.role || 'Equipe Mega Print'}
                <span className="cs-upc-role-tag main">Principal</span>
              </span>

              {Array.isArray(myMember.secondaryRoles) &&
                myMember.secondaryRoles.map((secRole) => (
                  <span key={secRole} className="cs-upc-role-sec">
                    ✨ {secRole}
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
        <div className="cs-upc-gamification">
          <div className="cs-upc-tier-row">
            <div className="cs-upc-tier-lead">
              <div className="cs-upc-tier-badge">
                <span
                  className="cs-upc-tier-pill"
                  style={{ color: progression.color, borderColor: `${progression.color}55` }}
                >
                  NÍVEL {progression.level} • {progression.title.toUpperCase()}
                </span>
                <span className="cs-upc-tier-sub">Patente Gráfica CMYK</span>
              </div>
              <h3 className="cs-upc-tier-heading" style={{ color: progression.color }}>
                {progression.icon} {progression.title}
              </h3>
              <p className="cs-upc-tier-desc">{progression.description}</p>
            </div>

            <div className="cs-upc-score-lead">
              <div className="cs-upc-score-display">
                <Sparkles size={20} className="text-amber" />
                <span className="cs-upc-score-val">{progression.score}</span>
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
                    className="cs-upc-role-chip"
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
      {/* 2. KPIs DA MINHA ATUAÇÃO NA MEGA PRINT                             */}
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

            return (
              <div
                key={spec.id}
                className={`cs-role-item ${hasActivity ? 'has-count' : 'no-count'}`}
                style={hasActivity ? { borderColor: `${spec.color}48` } : undefined}
              >
                <div className="cs-role-item-left">
                  <span className="cs-role-icon">{spec.icon}</span>
                  <div className="cs-role-info">
                    <div className="cs-role-name" title={spec.desc}>
                      {spec.name}
                    </div>
                    <div className={`cs-role-status ${hasActivity ? 'is-done' : ''}`}>
                      {hasActivity ? `✅ ${spec.rateLabel}` : 'Ainda não pontuada'}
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
      {/* 4. DESAFIOS ATIVOS DA OFICINA + RANKING DA EQUIPE MEGA PRINT      */}
      {/* ================================================================= */}
      <div className="mp-space-grid-2">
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

        {/* RANKING DA EQUIPE MEGA PRINT */}
        <div className="mp-space-panel">
          <div className="mp-space-panel-head">
            <div>
              <h3>
                <Trophy size={17} className="text-amber" /> Ranking da Equipe Mega Print
              </h3>
              <p>Classificação exclusiva da unidade gráfica por XP CMYK, vendas e metragem.</p>
            </div>
          </div>

          {leaderboard.length === 0 ? (
            <div className="mp-space-empty-inline">
              Nenhum colaborador vinculado à Mega Print encontrado ainda.
            </div>
          ) : (
            <div className="mp-leaderboard-list">
              {leaderboard.map((row, idx) => {
                const isMe =
                  String(row.id) === String(myMember.id) ||
                  row.name.trim().toLowerCase() === myMember.name.trim().toLowerCase();
                const medal = idx === 0 ? '🥇' : idx === 1 ? '🥈' : idx === 2 ? '🥉' : `${idx + 1}º`;

                return (
                  <div key={row.id || row.name} className={`mp-lb-row ${isMe ? 'is-me' : ''}`}>
                    <div className="mp-lb-rank">{medal}</div>
                    <div className="mp-lb-avatar" style={{ borderColor: row.color }}>
                      {row.photoUrl ? (
                        <img src={row.photoUrl} alt={row.name} />
                      ) : (
                        <span>{row.name.slice(0, 2).toUpperCase()}</span>
                      )}
                    </div>
                    <div className="mp-lb-info">
                      <div className="mp-lb-name">
                        <strong>{row.name}</strong>
                        {isMe && <span className="mp-lb-you">Você</span>}
                      </div>
                      <span className="mp-lb-title" style={{ color: row.color }}>
                        {row.icon} Nível {row.level} • {row.title}
                      </span>
                    </div>
                    <div className="mp-lb-stats">
                      <strong className="mp-lb-xp">{row.score} XP</strong>
                      <small>
                        {row.mySalesCount} vendas • {row.unlockedCount}/{row.totalAchievementsCount} troféus
                      </small>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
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
    </div>
  );
}
