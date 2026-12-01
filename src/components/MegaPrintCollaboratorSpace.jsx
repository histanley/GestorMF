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
  TrendingUp,
  Lock,
  ArrowRight,
  Crown,
  Ruler
} from 'lucide-react';
import {
  MP_MAX_CAREER_XP,
  MP_CAREER_TIERS,
  MP_TRACKS,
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

  // Modal do Extrato Completo CMYK (Carreira, Conquistas, Histórico)
  const [isXpModalOpen, setIsXpModalOpen] = useState(false);
  const [badgeFilter, setBadgeFilter] = useState('ALL'); // 'ALL' | 'UNLOCKED' | 'LOCKED'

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

  const filteredBadges = useMemo(() => {
    const list = profile?.allAchievements || [];
    if (badgeFilter === 'UNLOCKED') return list.filter((a) => a.isUnlocked);
    if (badgeFilter === 'LOCKED') return list.filter((a) => !a.isUnlocked);
    return list;
  }, [profile, badgeFilter]);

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
      {/* 1. CARD HERO UNIFICADO: IDENTIDADE, PIX & GAMIFICAÇÃO CMYK        */}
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
              <span className="cs-upc-role-main" title="Função na Mega Print">
                🎨 {myMember.role || 'Equipe Mega Print'}
                <span className="cs-upc-role-tag main">Mega Print</span>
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
                title="Abrir Extrato Completo CMYK, Patentes e Conquistas"
              >
                <span>Ver Extrato CMYK</span>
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
              <span>Jornada de Patentes:</span>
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
                {progression.icon} Nível {progression.level} (Atual)
              </span>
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
                    <span>{track.icon} {tData.count} {tData.unitLabel}</span>
                    <small>{track.desc}</small>
                  </div>
                </button>
              );
            })}
          </div>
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
          title="Ver Galeria Completa de Conquistas"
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
      {/* 3. GRADE INFERIOR: DESAFIOS DA OFICINA + RANKING MEGA PRINT       */}
      {/* ================================================================= */}
      <div className="mp-space-grid-2">
        {/* DESAFIOS ATIVOS DA OFICINA */}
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
                        {row.mySalesCount} vendas • {row.unlockedCount} troféus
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
      {/* 4. VITRINE RÁPIDA DE CONQUISTAS & TROFÉUS MEGA PRINT              */}
      {/* ================================================================= */}
      <div className="mp-space-panel">
        <div className="mp-space-panel-head">
          <div>
            <h3>
              <Award size={17} className="text-amber" /> Sala de Troféus Mega Print ({profile.unlockedCount} de{' '}
              {profile.totalAchievementsCount} Desbloqueados)
            </h3>
            <p>Elabore propostas, anexe artes e entregue pedidos com qualidade para colecionar todas as insígnias.</p>
          </div>
          <div className="mp-badge-filters">
            {[
              { id: 'ALL', label: `Todos (${profile.totalAchievementsCount})` },
              { id: 'UNLOCKED', label: `Desbloqueados (${profile.unlockedCount})` },
              { id: 'LOCKED', label: `A Conquistar (${profile.totalAchievementsCount - profile.unlockedCount})` }
            ].map((f) => (
              <button
                key={f.id}
                type="button"
                className={badgeFilter === f.id ? 'active' : ''}
                onClick={() => setBadgeFilter(f.id)}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>

        <div className="mp-badges-showcase-grid">
          {filteredBadges.map((b) => {
            const pct = Math.min(100, Math.round(((Number(b.current) || 0) / Math.max(1, b.target)) * 100));
            return (
              <div
                key={b.id}
                className={`mp-trophy-card ${b.isUnlocked ? 'is-unlocked' : 'is-locked'}`}
                style={{ '--trophy-color': b.color }}
              >
                <div className="mp-trophy-top">
                  <span className="mp-trophy-icon">{b.icon}</span>
                  <span className={`mp-trophy-rarity rarity-${b.rarity.toLowerCase()}`}>{b.rarity}</span>
                </div>
                <strong className="mp-trophy-name">{b.name}</strong>
                <p className="mp-trophy-desc">{b.desc}</p>
                <div className="mp-trophy-progress-wrap">
                  <div className="mp-trophy-progress-track">
                    <div
                      className="mp-trophy-progress-fill"
                      style={{
                        width: `${pct}%`,
                        background: b.isUnlocked ? b.color : '#64748b'
                      }}
                    />
                  </div>
                  <span className="mp-trophy-progress-txt">
                    {b.isUnlocked ? '✓ Conquistado' : `${b.current}/${b.target} (${pct}%)`}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ================================================================= */}
      {/* 5. MODAL COMPLETO DE EXTRATO CMYK & CARREIRA MEGA PRINT           */}
      {/* ================================================================= */}
      {isXpModalOpen && (
        <div className="cs-modal-backdrop" onClick={() => setIsXpModalOpen(false)}>
          <div className="cs-xp-modal-container" onClick={(e) => e.stopPropagation()}>
            <div className="cs-xp-modal-header">
              <div className="cs-xp-modal-title-group">
                <div
                  className="cs-xp-modal-icon"
                  style={{ borderColor: progression.color, color: progression.color }}
                >
                  {progression.icon}
                </div>
                <div>
                  <div className="cs-xp-modal-kicker">
                    <span className="cs-xp-modal-level-pill" style={{ background: progression.color }}>
                      Nível {progression.level} • {progression.title}
                    </span>
                    <span className="cs-xp-modal-subtag">Gamificação Oficial Mega Print</span>
                  </div>
                  <h3 className="cs-xp-modal-title">Extrato de XP CMYK &amp; Evolução na Gráfica</h3>
                </div>
              </div>
              <button
                type="button"
                className="cs-modal-close-btn"
                onClick={() => setIsXpModalOpen(false)}
                title="Fechar"
              >
                <X size={20} />
              </button>
            </div>

            <div className="cs-xp-modal-body">
              {/* Hero do Extrato */}
              <div className="cs-xp-modal-hero-card">
                <div className="cs-xp-modal-hero-top">
                  <div className="cs-xp-modal-score-big">
                    <span className="cs-xp-modal-score-num">{progression.score}</span>
                    <span className="cs-xp-modal-score-lbl">XP CMYK ACUMULADOS</span>
                  </div>
                  <div className="cs-xp-modal-next-info">
                    <strong>{progression.title}</strong>
                    <span>
                      {progression.level >= 10
                        ? '🏆 Patente máxima alcançada! Lenda CMYK Mega Print.'
                        : `Faltam ${progression.remainingForNext} XP para alcançar "${progression.nextTier?.title}"`}
                    </span>
                  </div>
                </div>

                <div className="cs-xp-modal-progress-bar-wrap">
                  <div
                    className="cs-xp-modal-progress-fill mp-cmyk-progress-fill"
                    style={{ width: `${Math.max(4, progression.progressPercent)}%` }}
                  />
                </div>
                <div className="cs-xp-modal-progress-meta">
                  <span>{progression.progressPercent}% do nível atual</span>
                  <span>
                    Meta Geral: {progression.score} / {MP_MAX_CAREER_XP.toLocaleString('pt-BR')} XP ({progression.overallPercent}%)
                  </span>
                </div>
              </div>

              {/* Escada Completa das 10 Patentes Mega Print */}
              <div className="cs-xp-ladder-section">
                <h4 className="cs-xp-modal-heading">
                  <TrendingUp size={18} className="text-amber" /> Escada Oficial de Patentes CMYK (10 Níveis)
                </h4>
                <div className="cs-xp-ladder-list">
                  {progression.tiers.map((tier) => (
                    <div
                      key={tier.level}
                      className={`cs-xp-ladder-card status-${tier.status}`}
                      style={{ '--tier-color': tier.color }}
                    >
                      <div className="cs-ladder-left">
                        <div className="cs-ladder-icon" style={{ borderColor: tier.color }}>
                          {tier.icon}
                        </div>
                        <div>
                          <div className="cs-ladder-title-row">
                            <strong>
                              Nível {tier.level} — {tier.title}
                            </strong>
                            <span className={`cs-ladder-status-tag tag-${tier.status}`}>
                              {tier.isCompleted
                                ? '✓ SUPERADO'
                                : tier.isCurrent
                                ? '★ PATENTE ATUAL'
                                : `🔒 ${tier.min} XP`}
                            </span>
                          </div>
                          <p className="cs-ladder-desc">{tier.description}</p>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Histórico Cronológico de XP */}
              <div className="cs-xp-history-section">
                <h4 className="cs-xp-modal-heading">
                  <Layers size={18} className="text-cyan" /> Histórico de Pontuações ({profile.xpHistory.length} registros)
                </h4>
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

            <div className="cs-xp-modal-footer">
              <button
                type="button"
                className="cs-xp-modal-print-btn"
                onClick={() => window.print()}
              >
                <Printer size={16} /> Imprimir Extrato CMYK
              </button>
              <button
                type="button"
                className="cs-xp-modal-close-footer-btn"
                onClick={() => setIsXpModalOpen(false)}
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
