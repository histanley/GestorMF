import React, { useState, useMemo, useEffect, useCallback } from 'react';
import {
  Trophy,
  Medal,
  Award,
  Crown,
  Flame,
  Star,
  Sparkles,
  TrendingUp,
  Compass,
  Calendar,
  Clock,
  Route,
  Car,
  Camera,
  Video,
  Film,
  Plane,
  Eye,
  Shield,
  Users,
  CheckCircle,
  ChevronRight,
  X,
  Search,
  Filter,
  Layers,
  MapPin,
  Check,
  Building,
  Activity,
  Zap,
  Briefcase,
  Radio,
  Sliders,
  Printer,
  FileText,
  ShoppingBag,
  Ruler,
  RefreshCw,
  RotateCcw,
  Package,
} from 'lucide-react';
import {
  OFFICIAL_COMPANY_ROLES,
  ROLE_ICONS_MAP,
  ROLE_COLORS_MAP,
  ROLE_XP_POINTS,
  ACTIVITY_XP_POINTS,
  normalizeToOfficialRole,
  computeMemberRoleCounts,
  calculateMemberPerformanceProfile,
  isMissionCompleted,
  getCareerProgression,
  MAX_CAREER_XP,
} from '../utils/companyRoles';
import { apiGetMegaPrintData } from '../utils/api';
import {
  MP_MAX_CAREER_XP,
  MP_OFFICIAL_SPECIALTIES,
  MP_COMPANY_ROLES,
  MP_ROLE_ICONS_MAP,
  MP_ROLE_COLORS_MAP,
  isMegaPrintRole,
  buildMegaPrintLeaderboard,
  filterMegaPrintDataByPeriod,
} from '../utils/megaPrintGamification';
import { MegaPrintXpModal } from './MegaPrintCollaboratorSpace';

// Formata data ISO para PT-BR (dd/mm/aaaa)
function formatDateBR(dateStr) {
  if (!dateStr) return '';
  const parts = String(dateStr).split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return dateStr;
}

export default function TeamPerformanceRanking({
  members = [],
  missions = [],
  onOpenEditMember = null,
}) {
  const [periodFilter, setPeriodFilter] = useState('all'); // all, month, 30days, 90days, year
  const [companyFilter, setCompanyFilter] = useState('all'); // all, MegaFilmes, Mega Print
  const [roleFilter, setRoleFilter] = useState('all'); // all ou uma das 11 funções oficiais
  const [sortCriteria, setSortCriteria] = useState('score'); // score, missions, driving, distance, multiday, extrahours, completed, role_...
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedMemberDetail, setSelectedMemberDetail] = useState(null);

  // ============================================================================
  // SISTEMA DE GAMIFICAÇÃO INDEPENDENTE DA MEGA PRINT (VISUALIZADO PELO ADMIN)
  // ============================================================================
  const isMegaPrintMode = companyFilter === 'Mega Print';
  const [mpData, setMpData] = useState({ quotes: [], sales: [], items: [], clients: [] });
  const [mpLoaded, setMpLoaded] = useState(false);
  const [mpLoading, setMpLoading] = useState(false);
  const [mpRoleFilter, setMpRoleFilter] = useState('all');
  const [mpSpecialtyFilter, setMpSpecialtyFilter] = useState('all');
  const [mpSortCriteria, setMpSortCriteria] = useState('score');
  const [selectedMpMemberDetail, setSelectedMpMemberDetail] = useState(null);

  const loadMegaPrintGamificationData = useCallback(async () => {
    setMpLoading(true);
    try {
      const res = await apiGetMegaPrintData();
      if (res && res.success) {
        setMpData({
          quotes: Array.isArray(res.quotes) ? res.quotes : [],
          sales: Array.isArray(res.sales) ? res.sales : [],
          items: Array.isArray(res.items) ? res.items : [],
          clients: Array.isArray(res.clients) ? res.clients : [],
        });
        setMpLoaded(true);
      }
    } catch (err) {
      console.warn('Erro ao carregar dados da Mega Print para gamificação:', err);
    } finally {
      setMpLoading(false);
    }
  }, []);

  useEffect(() => {
    const hasMpMembers = (members || []).some((m) => String(m.company || '').toLowerCase().includes('print'));
    if ((isMegaPrintMode || (companyFilter === 'all' && hasMpMembers)) && !mpLoaded && !mpLoading) {
      loadMegaPrintGamificationData();
    }
  }, [isMegaPrintMode, companyFilter, members, mpLoaded, mpLoading, loadMegaPrintGamificationData]);

  // Normaliza texto para busca insensível a acentos
  const normalize = (txt) =>
    String(txt || '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  // --------------------------------------------------------------------------
  // 1. FILTRAGEM TEMPORAL E ESTRITA DAS MISSÕES (SOMENTE CONCLUÍDAS/FINALIZADAS)
  // --------------------------------------------------------------------------
  const filteredMissions = useMemo(() => {
    const now = new Date();
    const currentYear = now.getFullYear();
    const currentMonth = String(now.getMonth() + 1).padStart(2, '0');
    const currentYearMonth = `${currentYear}-${currentMonth}`;

    const pastDate = (days) => {
      const d = new Date();
      d.setDate(d.getDate() - days);
      return d.toISOString().slice(0, 10);
    };

    return missions.filter((m) => {
      // REGRA FUNDAMENTAL: Somente missões que foram realmente concluídas/finalizadas
      // são computadas no ranking para garantir pontuação 100% fiel e real.
      // Missões agendadas, futuras ou canceladas não são contabilizadas.
      if (!isMissionCompleted(m)) return false;

      const mDate = m.date || '';
      if (!mDate) return true;

      if (periodFilter === 'month') {
        return mDate.startsWith(currentYearMonth);
      }
      if (periodFilter === '30days') {
        return mDate >= pastDate(30);
      }
      if (periodFilter === '90days') {
        return mDate >= pastDate(90);
      }
      if (periodFilter === 'year') {
        return mDate.startsWith(String(currentYear));
      }
      return true; // 'all'
    });
  }, [missions, periodFilter]);

  // --------------------------------------------------------------------------
  // 2. CÁLCULO DAS MÉTRICAS E SCORE GAMIFICADO FIEL POR COLABORADOR
  // --------------------------------------------------------------------------
  const mpScopedData = useMemo(
    () => filterMegaPrintDataByPeriod(mpData, periodFilter),
    [mpData, periodFilter]
  );

  const mpLeaderboardAll = useMemo(
    () => buildMegaPrintLeaderboard(members, mpData, periodFilter),
    [members, mpData, periodFilter]
  );

  const mpLeaderboardById = useMemo(() => {
    const map = new Map();
    mpLeaderboardAll.forEach((row) => {
      map.set(String(row.id), row);
    });
    return map;
  }, [mpLeaderboardAll]);

  // Funções disponíveis para colaboradores da Mega Print (Oficiais + atribuídas dinamicamente em Equipes)
  const mpAvailableRoles = useMemo(() => {
    const set = new Set(MP_COMPANY_ROLES);
    (members || []).forEach((m) => {
      if (String(m.company || '').toLowerCase().includes('print')) {
        if (m.role && m.role.trim()) set.add(m.role.trim());
        if (Array.isArray(m.secondaryRoles)) {
          m.secondaryRoles.forEach((sr) => sr && sr.trim() && set.add(sr.trim()));
        }
      }
    });
    return Array.from(set);
  }, [members]);

  // Funções extras personalizadas presentes em colaboradores fora dos catálogos padrão
  const customTeamRoles = useMemo(() => {
    const set = new Set();
    (members || []).forEach((m) => {
      const candidates = [m.role, ...(Array.isArray(m.secondaryRoles) ? m.secondaryRoles : [])];
      candidates.forEach((r) => {
        const cleanR = String(r || '').trim();
        if (cleanR && !OFFICIAL_COMPANY_ROLES.includes(cleanR) && !mpAvailableRoles.includes(cleanR)) {
          set.add(cleanR);
        }
      });
    });
    return Array.from(set);
  }, [members, mpAvailableRoles]);

  const membersStats = useMemo(() => {
    return members.map((member) => {
      const baseProfile = calculateMemberPerformanceProfile(member, filteredMissions);
      const isMpMember = String(member.company || '').toLowerCase().includes('print');
      if (companyFilter === 'all' && isMpMember) {
        const mpRow = mpLeaderboardById.get(String(member.id));
        if (mpRow) {
          return {
            ...baseProfile,
            isMpUnifiedCard: true,
            mpRow,
            score: mpRow.score,
          };
        }
      }
      return baseProfile;
    });
  }, [members, filteredMissions, companyFilter, mpLeaderboardById]);

  // --------------------------------------------------------------------------
  // 3. FILTRAGEM POR EMPRESA, FUNÇÃO, BUSCA E ORDENAÇÃO DO RANKING
  // --------------------------------------------------------------------------
  const rankedMembers = useMemo(() => {
    let list = [...membersStats];

    // Filtro por empresa
    if (companyFilter !== 'all') {
      list = list.filter((m) => m.company === companyFilter);
    }

    // Filtro por Modalidade / Função Específica (MegaFilmes, Mega Print ou Personalizada)
    if (roleFilter !== 'all') {
      const isMpTargetRole = MP_COMPANY_ROLES.includes(roleFilter) || (isMegaPrintRole(roleFilter) && !OFFICIAL_COMPANY_ROLES.includes(roleFilter)) || customTeamRoles.includes(roleFilter);
      list = list.filter((m) => {
        const exactMain = String(m.role || '').trim() === roleFilter;
        const exactSec = Array.isArray(m.secondaryRoles) && m.secondaryRoles.includes(roleFilter);
        if (exactMain || exactSec) return true;
        if (isMpTargetRole) return false;
        const isOfficialMain = normalizeToOfficialRole(m.role) === roleFilter;
        const hasSecondary = Array.isArray(m.secondaryRoles) &&
          m.secondaryRoles.map(normalizeToOfficialRole).includes(roleFilter);
        const hasExercised = (m.roleCounts?.[roleFilter] || 0) > 0;
        return isOfficialMain || hasSecondary || hasExercised;
      });
    }

    // Busca textual por nome ou função
    if (searchTerm.trim()) {
      const q = normalize(searchTerm);
      list = list.filter((m) => {
        const inName = normalize(m.name).includes(q);
        const inRole = m.allRoles.some((r) => normalize(r).includes(q));
        return inName || inRole;
      });
    }

    // Ordenação dinâmica
    list.sort((a, b) => {
      if (sortCriteria === 'missions') {
        return b.totalMissions - a.totalMissions || b.score - a.score;
      }
      if (sortCriteria === 'driving') {
        return b.drivingCount - a.drivingCount || b.score - a.score;
      }
      if (sortCriteria === 'distance') {
        return b.estimatedDistanceKm - a.estimatedDistanceKm || b.score - a.score;
      }
      if (sortCriteria === 'multiday') {
        return b.multiDayCount - a.multiDayCount || b.score - a.score;
      }
      if (sortCriteria === 'extrahours') {
        return b.totalApprovedExtraHours - a.totalApprovedExtraHours || b.score - a.score;
      }
      if (sortCriteria === 'completed') {
        return b.completedCount - a.completedCount || b.score - a.score;
      }
      if (sortCriteria.startsWith('role_')) {
        const targetRole = sortCriteria.replace('role_', '');
        const countB = b.roleCounts?.[targetRole] || 0;
        const countA = a.roleCounts?.[targetRole] || 0;
        return countB - countA || b.score - a.score;
      }
      // Padrão: Maior pontuação (Score XP)
      return b.score - a.score || b.totalMissions - a.totalMissions;
    });

    return list;
}, [membersStats, companyFilter, roleFilter, searchTerm, sortCriteria, customTeamRoles]);

// Colaboradores no Top 3 do pódio
const top1 = rankedMembers[0] || null;
const top2 = rankedMembers[1] || null;
const top3 = rankedMembers[2] || null;

const tierTop1 = top1 ? getCareerProgression(top1.score) : null;
const tierTop2 = top2 ? getCareerProgression(top2.score) : null;
const tierTop3 = top3 ? getCareerProgression(top3.score) : null;

// Pontuação máxima para escala de barra percentual
const maxScore = top1 ? Math.max(top1.score, 100) : 100;

// Destaques / Lideranças Globais por Modalidade
const bestDriver = useMemo(() => {
  return [...membersStats].sort((a, b) => b.drivingCount - a.drivingCount || b.estimatedDistanceKm - a.estimatedDistanceKm)[0] || null;
}, [membersStats]);

const bestTraveler = useMemo(() => {
  return [...membersStats].sort((a, b) => b.multiDayCount - a.multiDayCount)[0] || null;
}, [membersStats]);

const bestCine = useMemo(() => {
  return [...membersStats].sort((a, b) => (b.roleCounts['Cinegrafista'] || 0) - (a.roleCounts['Cinegrafista'] || 0))[0] || null;
}, [membersStats]);

const bestDrone = useMemo(() => {
  return [...membersStats].sort((a, b) => (b.roleCounts['Piloto de Drone'] || 0) - (a.roleCounts['Piloto de Drone'] || 0))[0] || null;
}, [membersStats]);

const bestEditor = useMemo(() => {
  return [...membersStats].sort((a, b) => (b.roleCounts['Editor de Vídeo'] || 0) - (a.roleCounts['Editor de Vídeo'] || 0))[0] || null;
}, [membersStats]);

const bestStreamer = useMemo(() => {
  return [...membersStats].sort((a, b) => (b.roleCounts['Transmissão (Streamer)'] || 0) - (a.roleCounts['Transmissão (Streamer)'] || 0))[0] || null;
}, [membersStats]);

// --------------------------------------------------------------------------
// 4. MÉTRICAS E RANKING INDEPENDENTE DA MEGA PRINT (CMYK)
// --------------------------------------------------------------------------
const mpRankedMembers = useMemo(() => {
  let list = [...mpLeaderboardAll];

  if (mpRoleFilter !== 'all') {
    list = list.filter((row) => {
      const allR = Array.isArray(row.allRoles) ? row.allRoles : [row.role, ...(row.secondaryRoles || [])];
      return allR.some((r) => String(r || '').trim().toLowerCase() === mpRoleFilter.toLowerCase());
    });
  }

  if (mpSpecialtyFilter !== 'all') {
    list = list.filter((row) => {
      const mData = row.profile?.specialtyMetrics?.[mpSpecialtyFilter];
      const hasSpecPts = (mData?.count || 0) > 0;
      const hasLinkedRole = Array.isArray(row.linkedSpecialtyIds) && row.linkedSpecialtyIds.includes(mpSpecialtyFilter);
      return hasSpecPts || hasLinkedRole;
    });
  }

  if (searchTerm.trim()) {
    const q = normalize(searchTerm);
    list = list.filter((row) => {
      const inName = normalize(row.name).includes(q);
      const allR = Array.isArray(row.allRoles) ? row.allRoles : [row.role, ...(row.secondaryRoles || [])];
      const inRole = allR.some((r) => normalize(r).includes(q));
      return inName || inRole;
    });
  }

  list.sort((a, b) => {
    if (mpSortCriteria === 'sales') {
      return b.mySalesCount - a.mySalesCount || b.score - a.score;
    }
    if (mpSortCriteria === 'quotes') {
      return b.myQuotesCount - a.myQuotesCount || b.score - a.score;
    }
    if (mpSortCriteria === 'm2') {
      return b.myM2 - a.myM2 || b.score - a.score;
    }
    if (mpSortCriteria === 'delivered') {
      return b.myDeliveredCount - a.myDeliveredCount || b.score - a.score;
    }
    if (mpSortCriteria === 'trophies') {
      return b.unlockedCount - a.unlockedCount || b.score - a.score;
    }
    if (mpSortCriteria.startsWith('spec_')) {
      const specId = mpSortCriteria.replace('spec_', '');
      const bPts = b.profile?.specialtyMetrics?.[specId]?.points || 0;
      const aPts = a.profile?.specialtyMetrics?.[specId]?.points || 0;
      return bPts - aPts || b.score - a.score;
    }
    return b.score - a.score || b.mySalesCount - a.mySalesCount;
  });

  return list;
}, [mpLeaderboardAll, mpRoleFilter, mpSpecialtyFilter, searchTerm, mpSortCriteria]);

const mpTop1 = mpRankedMembers[0] || null;
const mpTop2 = mpRankedMembers[1] || null;
const mpTop3 = mpRankedMembers[2] || null;
const mpMaxScore = mpTop1 ? Math.max(mpTop1.score, 100) : 100;

const mpBestSales = useMemo(
  () => [...mpLeaderboardAll].sort((a, b) => b.mySalesCount - a.mySalesCount || b.myRevenue - a.myRevenue)[0] || null,
  [mpLeaderboardAll]
);

const mpBestM2 = useMemo(
  () => [...mpLeaderboardAll].sort((a, b) => b.myM2 - a.myM2 || b.myDeliveredCount - a.myDeliveredCount)[0] || null,
  [mpLeaderboardAll]
);

const mpBestTrophies = useMemo(
  () => [...mpLeaderboardAll].sort((a, b) => b.unlockedCount - a.unlockedCount || b.score - a.score)[0] || null,
  [mpLeaderboardAll]
);

const mpShopTotals = useMemo(() => {
  const quotesCount = (mpScopedData.quotes || []).length;
  const salesList = mpScopedData.sales || [];
  const deliveredCount = salesList.filter((s) => s.production_status === 'Entregue').length;
  const totalRevenue = salesList.reduce((acc, s) => acc + (Number(s.total) || 0), 0);
  return { quotesCount, salesCount: salesList.length, deliveredCount, totalRevenue };
}, [mpScopedData]);

return (
  <div className="team-ranking-dashboard">
    {/* ============================================================== */}
    {/* 1. BARRA SUPERIOR DE FILTROS E ALTERNÂNCIA DE GAMIFICAÇÃO      */}
    {/* ============================================================== */}
    <div className="ranking-toolbar-panel">
      <div className="ranking-toolbar-left">
        <div className="ranking-scope-badge">
          <Shield size={14} className="text-purple" />
          <span>Exclusivo para Administradores</span>
        </div>
        {(() => {
          const hasActiveFilters =
            periodFilter !== 'all' ||
            roleFilter !== 'all' ||
            mpRoleFilter !== 'all' ||
            mpSpecialtyFilter !== 'all' ||
            sortCriteria !== 'score' ||
            mpSortCriteria !== 'score' ||
            Boolean(searchTerm.trim());

          {
            isMegaPrintMode ? (
              <div
                className="ranking-completed-only-badge mp-scope-cmyk-pill"
                title="Pontuação CMYK calculada com base em Orçamentos, Artes Anexadas, Metragem (m²) e Entregas Mega Print."
              >
                <Printer size={13} className="text-cyan" />
                <span>Gamificação CMYK Mega Print</span>
              </div>
            ) : (
              <div
                className="ranking-completed-only-badge"
                title="Apenas missões formalmente finalizadas e entregues geram pontos no ranking. Missões agendadas ou em andamento não computam."
              >
                <CheckCircle size={13} className="text-emerald" />
                <span>Apenas Missões Concluídas</span>
              </div>
            )
          }
          const handleResetRankingFilters = () => {
            setPeriodFilter('all');
            setRoleFilter('all');
            setMpRoleFilter('all');
            setMpSpecialtyFilter('all');
            setSortCriteria('score');
            setMpSortCriteria('score');
            setSearchTerm('');
          };

          {/* Alternador Rápido dos Dois Sistemas de Gamificação */ }
          <div className="ranking-gamification-switcher" role="group" aria-label="Sistema de Gamificação">
            <button
              type="button"
              className={`rgs-btn ${companyFilter === 'all' ? 'is-active' : ''}`}
              onClick={() => setCompanyFilter('all')}
              title="Visão Geral MegaFilmes (Todas as Empresas)"
            >
              <Building size={13} />
              <span>Todas</span>
            </button>
            <button
              type="button"
              className={`rgs-btn rgs-filmes ${companyFilter === 'MegaFilmes' ? 'is-active' : ''}`}
              onClick={() => setCompanyFilter('MegaFilmes')}
              title="Carregar Gamificação Oficial MegaFilmes (Audiovisual)"
            >
              <Film size={13} />
              <span>MegaFilmes</span>
            </button>
            <button
              type="button"
              className={`rgs-btn rgs-print ${companyFilter === 'Mega Print' ? 'is-active' : ''}`}
              onClick={() => setCompanyFilter('Mega Print')}
              title="Carregar Gamificação Oficial Mega Print (CMYK)"
            >
              <Printer size={13} />
              <span>Mega Print CMYK</span>
            </button>
          </div>
          return (
            <div className="ranking-toolbar-panel ranking-toolbar-v2">
              {/* Linha 1: Escopo, Seletor de Sistema/Empresa e Período */}
              <div className="ranking-toolbar-top-row">
                <div className="ranking-toolbar-brand-group">
                  <div className="ranking-scope-badge">
                    <Shield size={14} className="text-purple" />
                    <span>Exclusivo para Administradores</span>
                  </div>

                  <div className="ranking-filter-pill-group">
                    <span className="ranking-filter-lbl">Período:</span>
                    {[
                      { id: 'all', label: 'Todo o Histórico' },
                      { id: 'month', label: 'Este Mês' },
                      { id: '30days', label: 'Últimos 30 Dias' },
                      { id: '90days', label: 'Últimos 90 Dias' },
                      { id: 'year', label: 'Este Ano' },
                    ].map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        className={`ranking-period-btn ${periodFilter === p.id ? 'is-active' : ''}`}
                        onClick={() => setPeriodFilter(p.id)}
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
                {isMegaPrintMode ? (
                  <div
                    className="ranking-completed-only-badge mp-scope-cmyk-pill"
                    title="Pontuação CMYK calculada com base em Orçamentos, Artes Anexadas, Metragem (m²) e Entregas Mega Print."
                  >
                    <Printer size={13} className="text-cyan" />
                    <span>Gamificação CMYK Mega Print</span>
                  </div>
                ) : companyFilter === 'MegaFilmes' ? (
                  <div
                    className="ranking-completed-only-badge mf-scope-filmes-pill"
                    title="Gamificação Oficial Mega Filmes: apenas missões formalmente finalizadas e entregues geram pontos no ranking."
                  >
                    <Film size={13} className="text-amber" />
                    <span>Gamificação Mega Filmes</span>
                  </div>
                ) : (
                  <div
                    className="ranking-completed-only-badge"
                    title="Apenas missões formalmente finalizadas e entregues geram pontos no ranking. Missões agendadas ou em andamento não computam."
                  >
                    <CheckCircle size={13} className="text-emerald" />
                    <span>Apenas Missões Concluídas</span>
                  </div>
                )}

                <div className="ranking-toolbar-right">
                  {/* Filtro por Empresa (Select sincronizado) */}
                  <div className="ranking-select-wrap">
                    <Building size={14} />
                    <select
                      value={companyFilter}
                      onChange={(e) => setCompanyFilter(e.target.value)}
                      className="ranking-select"
                      title="Alternar Empresa / Sistema de Gamificação"
                    >
                      <option value="all">Todas as Empresas</option>
                      <option value="MegaFilmes">MegaFilmes</option>
                      <option value="Mega Print">Mega Print</option>
                    </select>
                  </div>

                  {isMegaPrintMode ? (
                    <>
                      {/* Filtro por Função / Cargo Mega Print */}
                      <div className="ranking-select-wrap">
                        <Users size={14} />
                        <select
                          value={mpRoleFilter}
                          onChange={(e) => setMpRoleFilter(e.target.value)}
                          className="ranking-select"
                          title="Filtrar por cargo / função do colaborador Mega Print"
                        >
                          <option value="all">Todas Funções Mega Print ({mpAvailableRoles.length})</option>
                          {mpAvailableRoles.map((r) => (
                            <option key={r} value={r}>
                              {MP_ROLE_ICONS_MAP[r] || ROLE_ICONS_MAP[r] || '🖨️'} {r}
                            </option>
                          ))}
                        </select>
                        {/* Alternador Principal de Empresa / Sistema de Gamificação (sem select duplicado) */}
                        <div className="ranking-gamification-switcher" role="group" aria-label="Sistema de Gamificação">
                          <button
                            type="button"
                            className={`rgs-btn ${companyFilter === 'all' ? 'is-active' : ''}`}
                            onClick={() => {
                              setCompanyFilter('all');
                              setRoleFilter('all');
                            }}
                            title="Visão Geral Unificada (MegaFilmes + Mega Print)"
                          >
                            <Building size={13} />
                            <span>Todas</span>
                          </button>
                          <button
                            type="button"
                            className={`rgs-btn rgs-filmes ${companyFilter === 'MegaFilmes' ? 'is-active' : ''}`}
                            onClick={() => {
                              setCompanyFilter('MegaFilmes');
                              setRoleFilter('all');
                            }}
                            title="Carregar Gamificação Oficial MegaFilmes (Audiovisual)"
                          >
                            <Film size={13} />
                            <span>MegaFilmes</span>
                          </button>
                          <button
                            type="button"
                            className={`rgs-btn rgs-print ${companyFilter === 'Mega Print' ? 'is-active' : ''}`}
                            onClick={() => {
                              setCompanyFilter('Mega Print');
                              setRoleFilter('all');
                            }}
                            title="Carregar Gamificação Oficial Mega Print (CMYK)"
                          >
                            <Printer size={13} />
                            <span>Mega Print CMYK</span>
                          </button>
                        </div>
                      </div>

                      {/* Filtro por Especialidade Mega Print */}
                      <div className="ranking-select-wrap">
                        <Briefcase size={14} />
                        <select
                          value={mpSpecialtyFilter}
                          onChange={(e) => setMpSpecialtyFilter(e.target.value)}
                          className="ranking-select"
                        >
                          <option value="all">Todas Especialidades ({MP_OFFICIAL_SPECIALTIES.length})</option>
                          {MP_OFFICIAL_SPECIALTIES.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.icon} {s.name}
                            </option>
                          ))}
                        </select>
                        <div className="ranking-filter-pill-group">
                          <span className="ranking-filter-lbl">Período:</span>
                          {[
                            { id: 'all', label: 'Todo o Histórico' },
                            { id: 'month', label: 'Este Mês' },
                            { id: '30days', label: '30 Dias' },
                            { id: '90days', label: '90 Dias' },
                            { id: 'year', label: 'Este Ano' },
                          ].map((p) => (
                            <button
                              key={p.id}
                              type="button"
                              className={`ranking-period-btn ${periodFilter === p.id ? 'is-active' : ''}`}
                              onClick={() => setPeriodFilter(p.id)}
                            >
                              {p.label}
                            </button>
                          ))}
                        </div>
                      </div>

                      {/* Critério de Ordenação Mega Print */}
                      <div className="ranking-select-wrap">
                        <TrendingUp size={14} />
                        <select
                          value={mpSortCriteria}
                          onChange={(e) => setMpSortCriteria(e.target.value)}
                          className="ranking-select"
                        >
                          <option value="score">🏆 Maior Pontuação (XP CMYK)</option>
                          <option value="sales">🛍️ Mais Vendas Fechadas</option>
                          <option value="quotes">📄 Mais Orçamentos Emitidos</option>
                          <option value="m2">📐 Maior Metragem (m²)</option>
                          <option value="delivered">📦 Mais Entregas Concluídas</option>
                          <option value="trophies">🏅 Mais Troféus Desbloqueados</option>
                          <optgroup label="Classificar por Especialidade Gráfica:">
                            {MP_OFFICIAL_SPECIALTIES.map((s) => (
                              <option key={s.id} value={`spec_${s.id}`}>
                                {s.icon} Maior XP: {s.name}
                              </option>
                            ))}
                          </optgroup>
                        </select>
                        {/* Linha 2: Busca rápida, Cargo/Função, Especialidade, Ordenação e Limpar */}
                        <div className="ranking-toolbar-controls-row">
                          <div className="ranking-search-wrap ranking-search-grow">
                            <Search size={14} />
                            <input
                              type="text"
                              placeholder="Buscar colaborador ou função..."
                              value={searchTerm}
                              onChange={(e) => setSearchTerm(e.target.value)}
                              className="ranking-search-input"
                            />
                            {searchTerm && (
                              <button
                                type="button"
                                className="ranking-search-clear"
                                onClick={() => setSearchTerm('')}
                                title="Limpar busca"
                              >
                                <X size={13} />
                              </button>
                            )}
                          </div>

                          <button
                            type="button"
                            className="ranking-mp-refresh-btn"
                            onClick={loadMegaPrintGamificationData}
                            disabled={mpLoading}
                            title="Atualizar pontuações e vendas da Mega Print"
                          >
                            <RefreshCw size={14} className={mpLoading ? 'spin' : ''} />
                          </button>
                        </>
                        ) : (
                        <>
                          {/* Filtro por Modalidade / Função Oficial (MegaFilmes + Mega Print quando em Todas) */}
                          <div className="ranking-select-wrap">
                            <Briefcase size={14} />
                            <select
                              value={roleFilter}
                              onChange={(e) => setRoleFilter(e.target.value)}
                              className="ranking-select"
                            >
                              {companyFilter === 'MegaFilmes' ? (
                                <>
                                  <option value="all">Todas as Funções ({OFFICIAL_COMPANY_ROLES.length})</option>
                                  {OFFICIAL_COMPANY_ROLES.map((r) => (
                                    {
                                      isMegaPrintMode?(
                <>
                                    <div className="ranking-select-wrap">
                                      <Users size={14} />
                                      <select
                                        value={mpRoleFilter}
                                        onChange={(e) => setMpRoleFilter(e.target.value)}
                                        className="ranking-select"
                                        title="Filtrar por cargo / função do colaborador Mega Print"
                                      >
                                        <option value="all">Todas Funções Mega Print ({mpAvailableRoles.length})</option>
                                        {mpAvailableRoles.map((r) => (
                                          <option key={r} value={r}>
                                            {ROLE_ICONS_MAP[r] || '💼'} {r}
                                            {MP_ROLE_ICONS_MAP[r] || ROLE_ICONS_MAP[r] || '🖨️'} {r}
                                          </option>
                                        ))}
                                      </>
                                      ) : (
                                      <>
                                        <option value="all">
                                          Todas as Funções ({OFFICIAL_COMPANY_ROLES.length + mpAvailableRoles.length + customTeamRoles.length})
                                        </option>
                                        <optgroup label={`🎬 Funções MegaFilmes (${OFFICIAL_COMPANY_ROLES.length})`}>
                                          {OFFICIAL_COMPANY_ROLES.map((r) => (
                                            <option key={`mf-${r}`} value={r}>
                                              {ROLE_ICONS_MAP[r] || '💼'} {r}
                                            </select>
                  </div>

                                        <div className="ranking-select-wrap">
                                          <Briefcase size={14} />
                                          <select
                                            value={mpSpecialtyFilter}
                                            onChange={(e) => setMpSpecialtyFilter(e.target.value)}
                                            className="ranking-select"
                                          >
                                            <option value="all">Todas Especialidades ({MP_OFFICIAL_SPECIALTIES.length})</option>
                                            {MP_OFFICIAL_SPECIALTIES.map((s) => (
                                              <option key={s.id} value={s.id}>
                                                {s.icon} {s.name}
                                              </option>
                                            ))}
                                          </select>
                                        </div>

                                        <div className="ranking-select-wrap">
                                          <TrendingUp size={14} />
                                          <select
                                            value={mpSortCriteria}
                                            onChange={(e) => setMpSortCriteria(e.target.value)}
                                            className="ranking-select"
                                          >
                                            <option value="score">🏆 Maior Pontuação (XP CMYK)</option>
                                            <option value="sales">🛍️ Mais Vendas Fechadas</option>
                                            <option value="quotes">📄 Mais Orçamentos Emitidos</option>
                                            <option value="m2">📐 Maior Metragem (m²)</option>
                                            <option value="delivered">📦 Mais Entregas Concluídas</option>
                                            <option value="trophies">🏅 Mais Troféus Desbloqueados</option>
                                            <optgroup label="Classificar por Especialidade Gráfica:">
                                              {MP_OFFICIAL_SPECIALTIES.map((s) => (
                                                <option key={s.id} value={`spec_${s.id}`}>
                                                  {s.icon} Maior XP: {s.name}
                                                </option>
                                              ))}
                                            </optgroup>
                                            <optgroup label={`🖨️ Funções Mega Print (${mpAvailableRoles.length})`}>
                                              {mpAvailableRoles
                                                .filter((r) => !OFFICIAL_COMPANY_ROLES.includes(r))
                                                .map((r) => (
                                                  <option key={`mp-${r}`} value={r}>
                                                    {MP_ROLE_ICONS_MAP[r] || '🖨️'} {r}
                                                  </select>
                  </div>

                                            <button
                                              type="button"
                                              className="ranking-mp-refresh-btn"
                                              onClick={loadMegaPrintGamificationData}
                                              disabled={mpLoading}
                                              title="Atualizar pontuações e vendas da Mega Print"
                                            >
                                              <RefreshCw size={14} className={mpLoading ? 'spin' : ''} />
                                            </button>
                                          </>
                                          ) : (
                                          <>
                                            <div className="ranking-select-wrap">
                                              <Briefcase size={14} />
                                              <select
                                                value={roleFilter}
                                                onChange={(e) => setRoleFilter(e.target.value)}
                                                className="ranking-select"
                                              >
                                                {companyFilter === 'MegaFilmes' ? (
                                                  <>
                                                    <option value="all">Todas as Funções ({OFFICIAL_COMPANY_ROLES.length})</option>
                                                    {OFFICIAL_COMPANY_ROLES.map((r) => (
                                                      <option key={r} value={r}>
                                                        {ROLE_ICONS_MAP[r] || '💼'} {r}
                                                      </option>
                                                    ))}
                                                  </optgroup>
                                                {customTeamRoles.length > 0 && (
                                                  <optgroup label={`✨ Outras Funções (${customTeamRoles.length})`}>
                                                    {customTeamRoles.map((r) => (
                                                      <option key={`cust-${r}`} value={r}>
                                                        💼 {r}
                                                      </option>
                                                    ))}
                                                  </optgroup>
                        </>
                                              ) : (
                                              <>
                                                <option value="all">
                                                  Todas as Funções ({OFFICIAL_COMPANY_ROLES.length + mpAvailableRoles.filter((r) => !OFFICIAL_COMPANY_ROLES.includes(r)).length + customTeamRoles.length})
                                                </option>
                                                <optgroup label={`🎬 Funções MegaFilmes (${OFFICIAL_COMPANY_ROLES.length})`}>
                                                  {OFFICIAL_COMPANY_ROLES.map((r) => (
                                                    <option key={`mf-${r}`} value={r}>
                                                      {ROLE_ICONS_MAP[r] || '💼'} {r}
                                                    </option>
                                                  ))}
                                                </optgroup>
                                                <optgroup label={`🖨️ Funções Mega Print (${mpAvailableRoles.filter((r) => !OFFICIAL_COMPANY_ROLES.includes(r)).length})`}>
                                                  {mpAvailableRoles
                                                    .filter((r) => !OFFICIAL_COMPANY_ROLES.includes(r))
                                                    .map((r) => (
                                                      <option key={`mp-${r}`} value={r}>
                                                        {MP_ROLE_ICONS_MAP[r] || '🖨️'} {r}
                                                      </option>
                                                    ))}
                                                </optgroup>
                                                {customTeamRoles.length > 0 && (
                                                  <optgroup label={`✨ Outras Funções (${customTeamRoles.length})`}>
                                                    {customTeamRoles.map((r) => (
                                                      <option key={`cust-${r}`} value={r}>
                                                        💼 {r}
                                                      </option>
                                                    ))}
                                                  </optgroup>
                                                )}
                                              </>
                      )}
                                            </>
                  )}
                                          </select>
                                        </div>
                                      </select>
                                    </div>

              {/* Critério de Ordenação MegaFilmes */ }
                                    < div className = "ranking-select-wrap" >
                <TrendingUp size={14} />
                <select
                  value={sortCriteria}
                  onChange={(e) => setSortCriteria(e.target.value)}
                  className="ranking-select"
                  <div className="ranking-select-wrap">
                    <TrendingUp size={14} />
                    <select
                      value={sortCriteria}
                      onChange={(e) => setSortCriteria(e.target.value)}
                      className="ranking-select"
                    >
                      <option value="score">🏆 Maior Pontuação (Score XP)</option>
                      <option value="missions">🎯 Mais Missões de Campo</option>
                      <option value="driving">🚗 Mais Vezes Dirigindo</option>
                      <option value="distance">🛣️ Mais Km Conduzidos</option>
                      <option value="multiday">🧭 Mais Viagens Longas (+1 dia)</option>
                      <option value="extrahours">⚡ Mais Horas Extras Dedicadas</option>
                      <option value="completed">✅ Mais Missões Concluídas</option>
                      <optgroup label="Classificar por Atuação em Função:">
                        {OFFICIAL_COMPANY_ROLES.map((r) => (
                          <option key={r} value={`role_${r}`}>
                            {ROLE_ICONS_MAP[r] || '💼'} Mais Atuações: {r}
                          </option>
                        ))}
                      </optgroup>
                    </select>
                  </div>
                </>
                              )}

                              {hasActiveFilters && (
                                <button
                                  type="button"
                                  className="ranking-reset-filters-btn"
                                  onClick={handleResetRankingFilters}
                                  title="Limpar todos os filtros ativos"
                                >
                                  <option value="score">🏆 Maior Pontuação (Score XP)</option>
                                  <option value="missions">🎯 Mais Missões de Campo</option>
                                  <option value="driving">🚗 Mais Vezes Dirigindo</option>
                                  <option value="distance">🛣️ Mais Km Conduzidos</option>
                                  <option value="multiday">🧭 Mais Viagens Longas (+1 dia)</option>
                                  <option value="extrahours">⚡ Mais Horas Extras Dedicadas</option>
                                  <option value="completed">✅ Mais Missões Concluídas</option>
                                  <optgroup label="Classificar por Atuação em Função:">
                                    {OFFICIAL_COMPANY_ROLES.map((r) => (
                                      <option key={r} value={`role_${r}`}>
                                        {ROLE_ICONS_MAP[r] || '💼'} Mais Atuações: {r}
                                      </option>
                                    ))}
                                  </optgroup>
                                </select>
              </div>
                        </>
          )}

                        {/* Campo de Busca Rápida */}
                        <div className="ranking-search-wrap">
                          <Search size={14} />
                          <input
                            type="text"
                            placeholder="Buscar colaborador ou função..."
                            value={searchTerm}
                            onChange={(e) => setSearchTerm(e.target.value)}
                            className="ranking-search-input"
                          />
                          {searchTerm && (
                            <button className="ranking-search-clear" onClick={() => setSearchTerm('')}>
                              <X size={12} />
                            </button>
                          )}
                          <RotateCcw size={13} />
                          <span>Limpar</span>
                        </button>
              )}
                      </div>
                    </div>
                </div>
              </div>
              );
      })()}

              {isMegaPrintMode ? (
                /* ============================================================== */
                /* SISTEMA DE GAMIFICAÇÃO OFICIAL MEGA PRINT (VISÃO ADMINISTRADOR) */
                /* ============================================================== */
                <div className="ranking-megaprint-universe">
                  {/* Barra Rápida de Filtro pelas 12 Especialidades Oficiais Mega Print */}
                  <div className="ranking-role-pills-bar">
                    <span className="ranking-role-pills-label">Especialidades CMYK:</span>
                    <button
                      type="button"
                      className={`ranking-role-quick-btn ${mpSpecialtyFilter === 'all' ? 'active' : ''}`}
                      onClick={() => setMpSpecialtyFilter('all')}
                    >
                      <span>🖨️ Todas ({MP_OFFICIAL_SPECIALTIES.length})</span>
                    </button>
                    {MP_OFFICIAL_SPECIALTIES.map((spec) => {
                      const isAct = mpSpecialtyFilter === spec.id;
                      return (
                        {/* Painel Organizado de Especialidades CMYK Mega Print */ }
                        < div className = "ranking-roles-showcase" >
            <div className="rrs-header">
              <div className="rrs-title-group">
                <span className="rrs-label">Especialidades CMYK</span>
                <span className="rrs-count-chip">
                  {mpSpecialtyFilter === 'all'
                    ? `Todas (${MP_OFFICIAL_SPECIALTIES.length})`
                    : `Ativa: ${MP_OFFICIAL_SPECIALTIES.find((s) => s.id === mpSpecialtyFilter)?.name || mpSpecialtyFilter}`}
                </span>
              </div>
              {mpSpecialtyFilter !== 'all' && (
                <button
                  key={spec.id}
                  type="button"
                  className={`ranking-role-quick-btn ${isAct ? 'active' : ''}`}
                  style={{
                    borderColor: isAct ? spec.color : 'rgba(255,255,255,0.08)',
                    background: isAct ? `${spec.color}25` : 'rgba(255,255,255,0.03)',
                    color: isAct ? '#ffffff' : '#cbd5e1',
                  }}
                  onClick={() => setMpSpecialtyFilter(spec.id)}
                  className="rrs-clear-btn"
                  onClick={() => setMpSpecialtyFilter('all')}
                >
                  <span>{spec.icon}</span>
                  <span>{spec.name}</span>
                  <X size={12} /> Ver todas
                </button>
              );
            })}
              )}
            </div>
            <div className="rrs-grid">
              <button
                type="button"
                className={`ranking-role-quick-btn rrs-chip ${mpSpecialtyFilter === 'all' ? 'active' : ''}`}
                onClick={() => setMpSpecialtyFilter('all')}
              >
                <span className="rrs-chip-icon">🖨️</span>
                <span className="rrs-chip-text">Todas as Especialidades</span>
              </button>
              {MP_OFFICIAL_SPECIALTIES.map((spec) => {
                const isAct = mpSpecialtyFilter === spec.id;
                return (
                  <button
                    key={spec.id}
                    type="button"
                    className={`ranking-role-quick-btn rrs-chip ${isAct ? 'active' : ''}`}
                    style={{
                      borderColor: isAct ? spec.color : undefined,
                      background: isAct ? `${spec.color}22` : undefined,
                    }}
                    onClick={() => setMpSpecialtyFilter(spec.id)}
                  >
                    <span className="rrs-chip-icon">{spec.icon}</span>
                    <span className="rrs-chip-text">{spec.name}</span>
                  </button>
                );
              })}
            </div>
          </div>

                  {mpLoading && !mpLoaded ? (
                    <div className="ranking-empty-state">
                      <RefreshCw size={36} className="spin text-cyan" />
                      <h4>Carregando Sistema de Gamificação Mega Print CMYK...</h4>
                      <p>Apurando orçamentos, vendas, metragem (m²), artes e entregas da gráfica.</p>
                    </div>
                  ) : (
                    <>
                      {/* Destaques de Liderança Mega Print */}
                      <div className="ranking-leader-cards-grid">
                        <div className="leader-kpi-card leader-card-gold">
                          <div className="leader-kpi-icon-wrap">
                            <Crown size={22} />
                          </div>
                          <div className="leader-kpi-body">
                            <span className="leader-kpi-label">Líder Geral Mega Print (CMYK)</span>
                            <strong className="leader-kpi-name">{mpTop1 ? mpTop1.name : 'Nenhum'}</strong>
                            <div className="leader-kpi-metric">
                              <span className="kpi-bold-metric">{mpTop1 ? mpTop1.score : 0} XP</span>
                              <span className="kpi-sub-metric">
                                ({mpTop1 ? `${mpTop1.icon} ${mpTop1.title}` : 'Sem registros'})
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="leader-kpi-card leader-card-blue">
                          <div className="leader-kpi-icon-wrap">
                            <ShoppingBag size={22} />
                          </div>
                          <div className="leader-kpi-body">
                            <span className="leader-kpi-label">Campeão Comercial (Vendas)</span>
                            <strong className="leader-kpi-name">
                              {mpBestSales && mpBestSales.mySalesCount > 0 ? mpBestSales.name : 'Em apuração'}
                            </strong>
                            <div className="leader-kpi-metric">
                              <span className="kpi-bold-metric">
                                {mpBestSales ? mpBestSales.mySalesCount : 0} vendas
                              </span>
                              <span className="kpi-sub-metric">
                                ({mpBestSales ? mpBestSales.myQuotesCount : 0} orçamentos)
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="leader-kpi-card leader-card-purple">
                          <div className="leader-kpi-icon-wrap">
                            <Ruler size={22} />
                          </div>
                          <div className="leader-kpi-body">
                            <span className="leader-kpi-label">Gigante da Metragem &amp; Produção</span>
                            <strong className="leader-kpi-name">
                              {mpBestM2 && (mpBestM2.myM2 > 0 || mpBestM2.shopM2 > 0) ? mpBestM2.name : 'Sem registros'}
                            </strong>
                            <div className="leader-kpi-metric">
                              <span className="kpi-bold-metric">
                                {(mpBestM2 ? (mpBestM2.myM2 > 0 ? mpBestM2.myM2 : mpBestM2.shopM2) : 0).toFixed(1)} m²
                              </span>
                              <span className="kpi-sub-metric">
                                ({mpShopTotals.deliveredCount} entregas concluídas)
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="leader-kpi-card leader-card-amber">
                          <div className="leader-kpi-icon-wrap">
                            <Award size={22} />
                          </div>
                          <div className="leader-kpi-body">
                            <span className="leader-kpi-label">Colecionador de Insígnias CMYK</span>
                            <strong className="leader-kpi-name">
                              {mpBestTrophies ? mpBestTrophies.name : 'Nenhum'}
                            </strong>
                            <div className="leader-kpi-metric">
                              <span className="kpi-bold-metric">
                                {mpBestTrophies ? `${mpBestTrophies.unlockedCount}/${mpBestTrophies.totalAchievementsCount}` : '0/16'} troféus
                              </span>
                              <span className="kpi-sub-metric">
                                ({mpShopTotals.salesCount} OS • {mpShopTotals.quotesCount} orç.)
                              </span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Pódio Mega Print (quando >= 2 colaboradores) */}
                      {mpRankedMembers.length >= 2 && !searchTerm && (
                        <div className="ranking-podium-section mp-ranking-podium">
                          <div className="podium-title-row">
                            <Trophy size={18} className="text-cyan" />
                            <h3>Pódio de Reconhecimento Mega Print CMYK</h3>
                            <span className="podium-sub-pill">Clique para abrir o Extrato Completo CMYK</span>
                          </div>

                          <div className="ranking-podium-container">
                            {mpTop2 && (
                              <div
                                className="podium-step podium-step-silver"
                                onClick={() => setSelectedMpMemberDetail(mpTop2)}
                                title="Clique para abrir o Extrato Completo CMYK"
                              >
                                <div className="podium-card-content">
                                  <div className="podium-medal-badge silver-medal">
                                    <Medal size={20} />
                                    <span>2º Lugar</span>
                                  </div>
                                  <div className="podium-avatar-wrap silver-glow" style={{ borderColor: mpTop2.color }}>
                                    {mpTop2.photoUrl ? (
                                      <img src={mpTop2.photoUrl} alt={mpTop2.name} className="podium-avatar-img" />
                                    ) : (
                                      <div className="podium-avatar-placeholder">{mpTop2.name.slice(0, 2).toUpperCase()}</div>
                                    )}
                                    <div
                                      className="podium-insignia-badge"
                                      title={`${mpTop2.icon} ${mpTop2.title}`}
                                      style={{ borderColor: mpTop2.color, background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)' }}
                                    >
                                      <span className="pib-icon">{mpTop2.icon}</span>
                                    </div>
                                  </div>
                                  <h4 className="podium-member-name">{mpTop2.name}</h4>
                                  <span className="podium-member-role">{mpTop2.role}</span>
                                  <span className="podium-member-tier" style={{ color: mpTop2.color }}>
                                    {mpTop2.icon} Nível {mpTop2.level} • {mpTop2.title}
                                  </span>
                                  <div className="podium-score-pill">
                                    <Zap size={13} />
                                    <strong>{mpTop2.score} XP CMYK</strong>
                                  </div>
                                  <div className="podium-quick-stats">
                                    <span>🛍️ {mpTop2.mySalesCount} vendas</span>
                                    <span>📄 {mpTop2.myQuotesCount} orç.</span>
                                    <span>🏆 {mpTop2.unlockedCount}/{mpTop2.totalAchievementsCount}</span>
                                  </div>
                                </div>
                                <div className="podium-pedestal pedestal-silver">
                                  <span className="pedestal-number">2</span>
                                </div>
                              </div>
                            )}

                            {mpTop1 && (
                              <div
                                className="podium-step podium-step-gold"
                                onClick={() => setSelectedMpMemberDetail(mpTop1)}
                                title="Clique para abrir o Extrato Completo CMYK"
                              >
                                <div className="podium-card-content">
                                  <div className="podium-crown-icon">
                                    <Crown size={28} />
                                  </div>
                                  <div className="podium-medal-badge gold-medal">
                                    <Trophy size={20} />
                                    <span>1º Lugar • Campeão CMYK</span>
                                  </div>
                                  <div className="podium-avatar-wrap gold-glow" style={{ borderColor: mpTop1.color }}>
                                    {mpTop1.photoUrl ? (
                                      <img src={mpTop1.photoUrl} alt={mpTop1.name} className="podium-avatar-img" />
                                    ) : (
                                      <div className="podium-avatar-placeholder">{mpTop1.name.slice(0, 2).toUpperCase()}</div>
                                    )}
                                    <div
                                      className="podium-insignia-badge"
                                      title={`${mpTop1.icon} ${mpTop1.title}`}
                                      style={{ borderColor: mpTop1.color, background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)' }}
                                    >
                                      <span className="pib-icon">{mpTop1.icon}</span>
                                    </div>
                                  </div>
                                  <h4 className="podium-member-name">{mpTop1.name}</h4>
                                  <span className="podium-member-role">{mpTop1.role}</span>
                                  <span className="podium-member-tier" style={{ color: mpTop1.color }}>
                                    {mpTop1.icon} Nível {mpTop1.level} • {mpTop1.title}
                                  </span>
                                  <div className="podium-score-pill gold-score">
                                    <Sparkles size={14} />
                                    <strong>{mpTop1.score} XP CMYK</strong>
                                  </div>
                                  <div className="podium-quick-stats">
                                    <span>🛍️ {mpTop1.mySalesCount} vendas</span>
                                    <span>📄 {mpTop1.myQuotesCount} orç.</span>
                                    <span>🏆 {mpTop1.unlockedCount}/{mpTop1.totalAchievementsCount}</span>
                                  </div>
                                </div>
                                <div className="podium-pedestal pedestal-gold">
                                  <span className="pedestal-number">1</span>
                                </div>
                              </div>
                            )}

                            {mpTop3 && (
                              <div
                                className="podium-step podium-step-bronze"
                                onClick={() => setSelectedMpMemberDetail(mpTop3)}
                                title="Clique para abrir o Extrato Completo CMYK"
                              >
                                <div className="podium-card-content">
                                  <div className="podium-medal-badge bronze-medal">
                                    <Award size={20} />
                                    <span>3º Lugar</span>
                                  </div>
                                  <div className="podium-avatar-wrap bronze-glow" style={{ borderColor: mpTop3.color }}>
                                    {mpTop3.photoUrl ? (
                                      <img src={mpTop3.photoUrl} alt={mpTop3.name} className="podium-avatar-img" />
                                    ) : (
                                      <div className="podium-avatar-placeholder">{mpTop3.name.slice(0, 2).toUpperCase()}</div>
                                    )}
                                    <div
                                      className="podium-insignia-badge"
                                      title={`${mpTop3.icon} ${mpTop3.title}`}
                                      style={{ borderColor: mpTop3.color, background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)' }}
                                    >
                                      <span className="pib-icon">{mpTop3.icon}</span>
                                    </div>
                                  </div>
                                  <h4 className="podium-member-name">{mpTop3.name}</h4>
                                  <span className="podium-member-role">{mpTop3.role}</span>
                                  <span className="podium-member-tier" style={{ color: mpTop3.color }}>
                                    {mpTop3.icon} Nível {mpTop3.level} • {mpTop3.title}
                                  </span>
                                  <div className="podium-score-pill">
                                    <Zap size={13} />
                                    <strong>{mpTop3.score} XP CMYK</strong>
                                  </div>
                                  <div className="podium-quick-stats">
                                    <span>🛍️ {mpTop3.mySalesCount} vendas</span>
                                    <span>📄 {mpTop3.myQuotesCount} orç.</span>
                                    <span>🏆 {mpTop3.unlockedCount}/{mpTop3.totalAchievementsCount}</span>
                                  </div>
                                </div>
                                <div className="podium-pedestal pedestal-bronze">
                                  <span className="pedestal-number">3</span>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* Classificação Geral da Equipe Mega Print */}
                      <div className="ranking-table-header-row">
                        <div className="rth-title">
                          <Printer size={17} className="text-cyan" />
                          <h3>Classificação Geral Mega Print ({mpRankedMembers.length} Colaboradores)</h3>
                        </div>
                        <div className="rth-meta">
                          <span>Sistema Próprio: <strong>Gamificação CMYK Mega Print</strong></span>
                        </div>
                      </div>

                      {mpRankedMembers.length === 0 ? (
                        <div className="ranking-empty-state">
                          <Printer size={36} />
                          <h4>Nenhum colaborador Mega Print encontrado</h4>
                          <p>Verifique os filtros aplicados ou vincule colaboradores à empresa Mega Print em Equipes.</p>
                        </div>
                      ) : (
                        <div className="ranking-members-grid">
                          {mpRankedMembers.map((member, index) => {
                            const rankPosition = index + 1;
                            const prog = member.progression;
                            const activeSpecs = member.profile?.activeSpecialtiesSummary || [];
                            const relPercent = Math.min(Math.round((member.score / mpMaxScore) * 100), 100);
                            let rankClass = 'rank-regular';
                            if (rankPosition === 1) rankClass = 'rank-gold';
                            else if (rankPosition === 2) rankClass = 'rank-silver';
                            else if (rankPosition === 3) rankClass = 'rank-bronze';

                            return (
                              <div
                                key={member.id}
                                className={`ranking-member-card ${rankClass}`}
                                onClick={() => setSelectedMpMemberDetail(member)}
                              >
                                <div className="rmc-position-col">
                                  <div className={`rmc-rank-badge ${rankClass}`}>
                                    {rankPosition === 1 ? '🥇' : rankPosition === 2 ? '🥈' : rankPosition === 3 ? '🥉' : `#${rankPosition}`}
                                  </div>
                                </div>

                                <div className="rmc-avatar-col">
                                  <div className="rmc-avatar-wrap-insignia">
                                    {member.photoUrl ? (
                                      <img src={member.photoUrl} alt={member.name} className="rmc-avatar-img" />
                                    ) : (
                                      <div className="rmc-avatar-placeholder">{member.name.slice(0, 2).toUpperCase()}</div>
                                    )}
                                    <div
                                      className="rmc-avatar-insignia-badge"
                                      title={`${prog.icon} Nível ${prog.level} • ${prog.title}`}
                                      style={{ borderColor: prog.color, background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)' }}
                                    >
                                      <span className="rmc-insignia-icon">{prog.icon}</span>
                                    </div>
                                  </div>
                                </div>

                                <div className="rmc-info-col">
                                  <div className="rmc-name-row">
                                    <strong className="rmc-name">{member.name}</strong>
                                    <span
                                      className="rmc-tier-badge"
                                      style={{
                                        color: prog.color,
                                        borderColor: `${prog.color}45`,
                                        background: `${prog.color}15`,
                                      }}
                                    >
                                      {prog.icon} Nível {prog.level} • {prog.title}
                                    </span>
                                    <span className="rmc-company-tag mp-tag-cmyk">Mega Print</span>
                                  </div>

                                  <div className="rmc-roles-wrap">
                                    <span className="rmc-primary-role">
                                      {MP_ROLE_ICONS_MAP[member.role] || ROLE_ICONS_MAP[member.role] || '🖨️'} {member.role}
                                    </span>
                                    {Array.isArray(member.secondaryRoles) && member.secondaryRoles.map((sr) => (
                                      <span key={sr} className="rmc-sec-role-pill">
                                        +{MP_ROLE_ICONS_MAP[sr] || ROLE_ICONS_MAP[sr] || ''} {sr}
                                      </span>
                                    ))}
                                  </div>

                                  {/* Chips das Especialidades Gráficas Pontuadas */}
                                  <div className="rmc-roles-chips-strip">
                                    {activeSpecs.slice(0, 5).map((sp) => (
                                      <span
                                        key={sp.id}
                                        className="rmc-role-chip-tag"
                                        style={{ borderColor: `${sp.color}45`, background: `${sp.color}14` }}
                                        title={`${sp.name}: +${sp.points} XP CMYK`}
                                      >
                                        <span className="rmc-role-chip-icon">{sp.icon}</span>
                                        <span className="rmc-role-chip-name">{sp.name}:</span>
                                        <strong className="rmc-role-chip-count" style={{ color: sp.color }}>
                                          +{sp.points} XP
                                        </strong>
                                      </span>
                                    ))}
                                  </div>

                                  {/* Barra Rumo a 10.000 XP CMYK */}
                                  <div className="rmc-progress-track">
                                    <div
                                      className="rmc-progress-fill mp-cmyk-progress-fill"
                                      style={{ width: `${Math.max(prog.overallPercent, relPercent > 0 ? 4 : 3)}%` }}
                                    />
                                  </div>
                                  <div className="rmc-progress-meta-row">
                                    <span className="rmc-progress-meta-text">
                                      Meta {MP_MAX_CAREER_XP.toLocaleString('pt-BR')} XP: <strong>{prog.overallPercent}%</strong> ({member.score} XP)
                                    </span>
                                    <span className="rmc-progress-meta-next" style={{ color: prog.color }}>
                                      {prog.level >= 10
                                        ? '🌟 Hall da Fama CMYK'
                                        : `Faltam ${prog.remainingForNext} XP para ${prog.nextTier?.title || 'próxima patente'}`}
                                    </span>
                                  </div>
                                </div>

                                <div className="rmc-metrics-col">
                                  <div className="rmc-metric-pill" title="Orçamentos emitidos">
                                    <span className="rmc-metric-num text-cyan">📄 {member.myQuotesCount}</span>
                                    <span className="rmc-metric-txt">Orçamentos</span>
                                  </div>
                                  <div className="rmc-metric-pill" title="Vendas aprovadas">
                                    <span className="rmc-metric-num text-amber">🛍️ {member.mySalesCount}</span>
                                    <span className="rmc-metric-txt">Vendas</span>
                                  </div>
                                  <div className="rmc-metric-pill" title="Metragem produzida">
                                    <span className="rmc-metric-num text-green">
                                      📐 {(member.myM2 > 0 ? member.myM2 : member.shopM2).toFixed(1)}
                                    </span>
                                    <span className="rmc-metric-txt">m² Prod.</span>
                                  </div>
                                  <div className="rmc-metric-pill" title="Insígnias CMYK desbloqueadas">
                                    <span className="rmc-metric-num text-purple">
                                      🏆 {member.unlockedCount}/{member.totalAchievementsCount}
                                    </span>
                                    <span className="rmc-metric-txt">Troféus</span>
                                  </div>
                                </div>

                                <div className="rmc-score-col">
                                  <div className="rmc-score-box">
                                    <span className="rmc-score-val">{member.score}</span>
                                    <span className="rmc-score-lbl">XP CMYK</span>
                                  </div>
                                  <button
                                    type="button"
                                    className="btn-view-member-ray"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedMpMemberDetail(member);
                                    }}
                                    title="Abrir Extrato Completo CMYK, 10 Patentes e 16 Conquistas"
                                  >
                                    <Eye size={13} />
                                    <span>Extrato CMYK</span>
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </>
                  )}

                  {/* Modal Completo de Extrato CMYK removido para bloco global abaixo */}
                </div>
              ) : (
                <>

                  {/* ============================================================== */}
                  {/* BARRA RÁPIDA DE FILTRO POR MODALIDADES / FUNÇÕES OFICIAIS       */}
                  {/* PAINEL ORGANIZADO DE FILTRO POR MODALIDADE / FUNÇÃO NA EQUIPE  */}
                  {/* ============================================================== */}
                  <div className="ranking-role-pills-bar">
                    <span className="ranking-role-pills-label">Modalidade:</span>
                    <button
                      type="button"
                      className={`ranking-role-quick-btn ${roleFilter === 'all' ? 'active' : ''}`}
                      onClick={() => setRoleFilter('all')}
                    >
                      <span>🌐 Todas as Funções</span>
                    </button>
                    {OFFICIAL_COMPANY_ROLES.map((roleName) => {
                      const isAct = roleFilter === roleName;
                      const icon = ROLE_ICONS_MAP[roleName] || '💼';
                      const color = ROLE_COLORS_MAP[roleName] || '#3b82f6';
                      return (
                        <div className="ranking-roles-showcase">
                          <div className="rrs-header">
                            <div className="rrs-title-group">
                              <span className="rrs-label">
                                {companyFilter === 'MegaFilmes' ? 'Modalidades MegaFilmes' : 'Modalidades & Funções'}
                              </span>
                              <span className="rrs-count-chip">
                                {roleFilter === 'all'
                                  ? `${OFFICIAL_COMPANY_ROLES.length + (companyFilter === 'all' ? mpAvailableRoles.filter((r) => !OFFICIAL_COMPANY_ROLES.includes(r)).length + customTeamRoles.length : 0)} funções`
                                  : `Ativa: ${roleFilter}`}
                              </span>
                            </div>
                            {roleFilter !== 'all' && (
                              <button
                                key={roleName}
                                type="button"
                                className={`ranking-role-quick-btn ${isAct ? 'active' : ''}`}
                                style={{
                                  borderColor: isAct ? color : 'rgba(255,255,255,0.08)',
                                  background: isAct ? `${color}25` : 'rgba(255,255,255,0.03)',
                                  color: isAct ? '#ffffff' : '#cbd5e1',
                                }}
                                onClick={() => setRoleFilter(roleName)}
                                className="rrs-clear-btn"
                                onClick={() => setRoleFilter('all')}
                              >
                                <span>{icon}</span>
                                <span>{roleName}</span>
                                <X size={12} /> Ver todas
                              </button>
                            );
        })}
                            {companyFilter === 'all' &&
                              [...mpAvailableRoles.filter((r) => !OFFICIAL_COMPANY_ROLES.includes(r)), ...customTeamRoles].map((roleName) => {
          )}
                          </div>

                          <div className="rrs-grid">
                            <button
                              type="button"
                              className={`ranking-role-quick-btn rrs-chip ${roleFilter === 'all' ? 'active' : ''}`}
                              onClick={() => setRoleFilter('all')}
                            >
                              <span className="rrs-chip-icon">🌐</span>
                              <span className="rrs-chip-text">Todas as Funções</span>
                            </button>
                            {OFFICIAL_COMPANY_ROLES.map((roleName) => {
                              const isAct = roleFilter === roleName;
                              const icon = MP_ROLE_ICONS_MAP[roleName] || '🖨️';
                              const color = MP_ROLE_COLORS_MAP[roleName] || '#00AEEF';
                              const icon = ROLE_ICONS_MAP[roleName] || '💼';
                              const color = ROLE_COLORS_MAP[roleName] || '#3b82f6';
                              return (
                                <button
                                  key={`mp-pill-${roleName}`}
                                  key={roleName}
                                  type="button"
                                  className={`ranking-role-quick-btn ${isAct ? 'active' : ''}`}
                                  className={`ranking-role-quick-btn rrs-chip ${isAct ? 'active' : ''}`}
                                  style={{
                                    borderColor: isAct ? color : 'rgba(0, 174, 239, 0.22)',
                                    background: isAct ? `${color}25` : 'rgba(0, 174, 239, 0.06)',
                                    color: isAct ? '#ffffff' : '#cbd5e1',
                                    borderColor: isAct ? color : undefined,
                                    background: isAct ? `${color}22` : undefined,
                                  }}
                                  onClick={() => setRoleFilter(roleName)}
                                  title={`Função Mega Print: ${roleName}`}
                                >
                                  <span>{icon}</span>
                                  <span>{roleName}</span>
                                  <span className="rrs-chip-icon">{icon}</span>
                                  <span className="rrs-chip-text">{roleName}</span>
                                </button>
                              );
                            })}
                            {companyFilter === 'all' &&
                              [...mpAvailableRoles.filter((r) => !OFFICIAL_COMPANY_ROLES.includes(r)), ...customTeamRoles].map((roleName) => {
                                const isAct = roleFilter === roleName;
                                const icon = MP_ROLE_ICONS_MAP[roleName] || '🖨️';
                                const color = MP_ROLE_COLORS_MAP[roleName] || '#00AEEF';
                                return (
                                  <button
                                    key={`mp-pill-${roleName}`}
                                    type="button"
                                    className={`ranking-role-quick-btn rrs-chip ${isAct ? 'active' : ''}`}
                                    style={{
                                      borderColor: isAct ? color : undefined,
                                      background: isAct ? `${color}22` : undefined,
                                    }}
                                    onClick={() => setRoleFilter(roleName)}
                                    title={`Função Mega Print: ${roleName}`}
                                  >
                                    <span className="rrs-chip-icon">{icon}</span>
                                    <span className="rrs-chip-text">{roleName}</span>
                                  </button>
                                );
                              })}
                          </div>
                        </div>

      {/* ============================================================== */ }
                      {/* 2. DESTAQUES DE LIDERANÇA / CARDS EXECUTIVOS                   */ }
                      {/* ============================================================== */ }
                      <div className="ranking-leader-cards-grid">
                        {/* Líder Geral XP */}
                        <div className="leader-kpi-card leader-card-gold">
                          <div className="leader-kpi-icon-wrap">
                            <Crown size={22} />
                          </div>
                          <div className="leader-kpi-body">
                            <span className="leader-kpi-label">Líder Geral de Engajamento</span>
                            <strong className="leader-kpi-name">{top1 ? top1.name : 'Nenhum'}</strong>
                            <div className="leader-kpi-metric">
                              <span className="kpi-bold-metric">{top1 ? top1.score : 0} XP</span>
                              <span className="kpi-sub-metric">({top1 ? top1.totalMissions : 0} missões)</span>
                            </div>
                          </div>
                        </div>

                        {/* Piloto Ás da Frota */}
                        <div className="leader-kpi-card leader-card-blue">
                          <div className="leader-kpi-icon-wrap">
                            <Car size={22} />
                          </div>
                          <div className="leader-kpi-body">
                            <span className="leader-kpi-label">Piloto Ás da Frota (Condutor)</span>
                            <strong className="leader-kpi-name">{bestDriver && bestDriver.drivingCount > 0 ? bestDriver.name : 'Sem registros'}</strong>
                            <div className="leader-kpi-metric">
                              <span className="kpi-bold-metric">{bestDriver ? bestDriver.drivingCount : 0} viagens</span>
                              <span className="kpi-sub-metric">({bestDriver ? bestDriver.estimatedDistanceKm : 0} km guiados)</span>
                            </div>
                          </div>
                        </div>

                        {/* Mestre da Câmera (Cinegrafista) */}
                        <div className="leader-kpi-card leader-card-purple">
                          <div className="leader-kpi-icon-wrap">
                            <Video size={22} />
                          </div>
                          <div className="leader-kpi-body">
                            <span className="leader-kpi-label">Lente de Ouro (Cinegrafia)</span>
                            <strong className="leader-kpi-name">{bestCine && (bestCine.roleCounts['Cinegrafista'] || 0) > 0 ? bestCine.name : 'Sem registros'}</strong>
                            <div className="leader-kpi-metric">
                              <span className="kpi-bold-metric">{bestCine ? (bestCine.roleCounts['Cinegrafista'] || 0) : 0} pautas</span>
                              <span className="kpi-sub-metric">em captação de vídeo</span>
                            </div>
                          </div>
                        </div>

                        {/* Transmissão & Streaming / Pós-Produção */}
                        <div className="leader-kpi-card leader-card-amber">
                          <div className="leader-kpi-icon-wrap">
                            <Radio size={22} />
                          </div>
                          <div className="leader-kpi-body">
                            <span className="leader-kpi-label">Voz &amp; Sinal (Transmissão Ao Vivo)</span>
                            <strong className="leader-kpi-name">{bestStreamer && (bestStreamer.roleCounts['Transmissão (Streamer)'] || 0) > 0 ? bestStreamer.name : (bestEditor && (bestEditor.roleCounts['Editor de Vídeo'] || 0) > 0 ? bestEditor.name : 'Sem registros')}</strong>
                            <div className="leader-kpi-metric">
                              <span className="kpi-bold-metric">
                                {bestStreamer && (bestStreamer.roleCounts['Transmissão (Streamer)'] || 0) > 0
                                  ? `${bestStreamer.roleCounts['Transmissão (Streamer)']} transmissões`
                                  : bestEditor
                                    ? `${bestEditor.roleCounts['Editor de Vídeo'] || 0} edições`
                                    : '0 registros'}
                              </span>
                              <span className="kpi-sub-metric">ao vivo &amp; switchers</span>
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* ============================================================== */ }
                      {/* 3. PÓDIO DOS CAMPEÕES (TOP 3 VISUAL DE DESTAQUE)               */ }
                      {/* ============================================================== */ }
                      {
                        rankedMembers.length >= 2 && !searchTerm && (
                          <div className="ranking-podium-section">
                            <div className="podium-title-row">
                              <Trophy size={18} className="text-gold" />
                              <h3>Pódio de Reconhecimento &amp; Desempenho</h3>
                              <span className="podium-sub-pill">Colaboradores Mais Participativos</span>
                            </div>

                            <div className="ranking-podium-container">
                              {/* 2º Lugar - Prata */}
                              {top2 && (
                                <div
                                  className="podium-step podium-step-silver"
                                  onClick={() => setSelectedMemberDetail(top2)}
                                  title="Clique para ver o raio-x completo"
                                >
                                  <div className="podium-card-content">
                                    <div className="podium-medal-badge silver-medal">
                                      <Medal size={20} />
                                      <span>2º Lugar</span>
                                    </div>

                                    <div className="podium-avatar-wrap silver-glow" style={{ borderColor: tierTop2?.color }}>
                                      {top2.photoUrl ? (
                                        <img src={top2.photoUrl} alt={top2.name} className="podium-avatar-img" />
                                      ) : (
                                        <div className="podium-avatar-placeholder">
                                          {top2.name.slice(0, 2).toUpperCase()}
                                        </div>
                                      )}
                                      {/* Insígnia Oficial de Patente sobre a Foto */}
                                      <div
                                        className="podium-insignia-badge"
                                        title={`${tierTop2?.icon} ${tierTop2?.title}`}
                                        style={{
                                          borderColor: tierTop2?.color || '#38bdf8',
                                          background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
                                        }}
                                      >
                                        <span className="pib-icon">{tierTop2?.icon}</span>

                                      </div>
                                    </div>

                                    <h4 className="podium-member-name">{top2.name}</h4>
                                    <span className="podium-member-role">{top2.role}</span>
                                    <span className="podium-member-tier" style={{ color: tierTop2?.color }}>
                                      {tierTop2?.icon} {tierTop2?.title}
                                    </span>

                                    <div className="podium-score-pill">
                                      <Zap size={13} />
                                      <strong>{top2.score} XP</strong>
                                    </div>

                                    <div className="podium-quick-stats">
                                      <span>🎯 {top2.totalMissions} missões</span>
                                      <span>🚗 {top2.drivingCount}x ao volante</span>
                                      {top2.multiDayCount > 0 && <span>🧭 {top2.multiDayCount}x viagens</span>}
                                    </div>
                                  </div>
                                  <div className="podium-pedestal pedestal-silver">
                                    <span className="pedestal-number">2</span>
                                  </div>
                                </div>
                              )}

                              {/* 1º Lugar - Ouro (Destaque Central) */}
                              {top1 && (
                                <div
                                  className="podium-step podium-step-gold"
                                  onClick={() => setSelectedMemberDetail(top1)}
                                  title="Clique para ver o raio-x completo"
                                >
                                  <div className="podium-card-content">
                                    <div className="podium-crown-icon">
                                      <Crown size={28} />
                                    </div>
                                    <div className="podium-medal-badge gold-medal">
                                      <Trophy size={20} />
                                      <span>1º Lugar • Campeão</span>
                                    </div>

                                    <div className="podium-avatar-wrap gold-glow" style={{ borderColor: tierTop1?.color }}>
                                      {top1.photoUrl ? (
                                        <img src={top1.photoUrl} alt={top1.name} className="podium-avatar-img" />
                                      ) : (
                                        <div className="podium-avatar-placeholder">
                                          {top1.name.slice(0, 2).toUpperCase()}
                                        </div>
                                      )}
                                      {/* Insígnia Oficial de Patente sobre a Foto */}
                                      <div
                                        className="podium-insignia-badge"
                                        title={`${tierTop1?.icon} ${tierTop1?.title}`}
                                        style={{
                                          borderColor: tierTop1?.color || '#fbbf24',
                                          background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
                                        }}
                                      >
                                        <span className="pib-icon">{tierTop1?.icon}</span>

                                      </div>
                                    </div>

                                    <h4 className="podium-member-name">{top1.name}</h4>
                                    <span className="podium-member-role">{top1.role}</span>
                                    <span className="podium-member-tier" style={{ color: tierTop1?.color }}>
                                      {tierTop1?.icon} {tierTop1?.title}
                                    </span>

                                    <div className="podium-score-pill gold-score">
                                      <Sparkles size={14} />
                                      <strong>{top1.score} XP</strong>
                                    </div>

                                    <div className="podium-quick-stats">
                                      <span>🎯 {top1.totalMissions} missões</span>
                                      <span>🚗 {top1.drivingCount}x ao volante</span>
                                      {top1.multiDayCount > 0 && <span>🧭 {top1.multiDayCount}x viagens</span>}
                                    </div>
                                  </div>
                                  <div className="podium-pedestal pedestal-gold">
                                    <span className="pedestal-number">1</span>
                                  </div>
                                </div>
                              )}

                              {/* 3º Lugar - Bronze */}
                              {top3 && (
                                <div
                                  className="podium-step podium-step-bronze"
                                  onClick={() => setSelectedMemberDetail(top3)}
                                  title="Clique para ver o raio-x completo"
                                >
                                  <div className="podium-card-content">
                                    <div className="podium-medal-badge bronze-medal">
                                      <Award size={20} />
                                      <span>3º Lugar</span>
                                    </div>

                                    <div className="podium-avatar-wrap bronze-glow" style={{ borderColor: tierTop3?.color }}>
                                      {top3.photoUrl ? (
                                        <img src={top3.photoUrl} alt={top3.name} className="podium-avatar-img" />
                                      ) : (
                                        <div className="podium-avatar-placeholder">
                                          {top3.name.slice(0, 2).toUpperCase()}
                                        </div>
                                      )}
                                      {/* Insígnia Oficial de Patente sobre a Foto */}
                                      <div
                                        className="podium-insignia-badge"
                                        title={`${tierTop3?.icon} ${tierTop3?.title}`}
                                        style={{
                                          borderColor: tierTop3?.color || '#cd7f32',
                                          background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
                                        }}
                                      >
                                        <span className="pib-icon">{tierTop3?.icon}</span>

                                      </div>
                                    </div>

                                    <h4 className="podium-member-name">{top3.name}</h4>
                                    <span className="podium-member-role">{top3.role}</span>
                                    <span className="podium-member-tier" style={{ color: tierTop3?.color }}>
                                      {tierTop3?.icon} {tierTop3?.title}
                                    </span>

                                    <div className="podium-score-pill">
                                      <Zap size={13} />
                                      <strong>{top3.score} XP</strong>
                                    </div>

                                    <div className="podium-quick-stats">
                                      <span>🎯 {top3.totalMissions} missões</span>
                                      <span>🚗 {top3.drivingCount}x ao volante</span>
                                      {top3.multiDayCount > 0 && <span>🧭 {top3.multiDayCount}x viagens</span>}
                                    </div>
                                  </div>
                                  <div className="podium-pedestal pedestal-bronze">
                                    <span className="pedestal-number">3</span>
                                  </div>
                                </div>
                              )}
                            </div>
                          </div>
                        )
                      }

                      {/* ============================================================== */ }
                      {/* 4. LISTA COMPLETA DOS COLABORADORES (CARDS INTERATIVOS)        */ }
                      {/* ============================================================== */ }
                      <div className="ranking-table-header-row">
                        <div className="rth-title">
                          <Activity size={17} className="text-cyan" />
                          <h3>Classificação Geral da Equipe ({rankedMembers.length} Colaboradores)</h3>
                          {roleFilter !== 'all' && (
                            <span className="rth-filter-tag">
                              Filtrado por: {ROLE_ICONS_MAP[roleFilter] || ''} {roleFilter}
                            </span>
                          )}
                        </div>
                        <div className="rth-meta">
                          <span>Critério: <strong>{sortCriteria === 'score' ? 'Pontuação Geral (Score XP)' : sortCriteria === 'missions' ? 'Missões Realizadas' : sortCriteria === 'driving' ? 'Condução ao Volante' : sortCriteria.startsWith('role_') ? `Atuação: ${sortCriteria.replace('role_', '')}` : 'Atividade Operacional'}</strong></span>
                        </div>
                      </div>

                      {
                        rankedMembers.length === 0 ? (
                          <div className="ranking-empty-state">
                            <Users size={36} />
                            <h4>Nenhum colaborador encontrado</h4>
                            <p>Tente ajustar os filtros de busca, modalidade ou período temporal acima.</p>
                          </div>
                        ) : (
                        <div className="ranking-members-grid">
                          {rankedMembers.map((member, index) => {
                            const rankPosition = index + 1;
                            const isMpUnified = Boolean(member.isMpUnifiedCard && member.mpRow);
                            const mpRow = member.mpRow;
                            const memberTier = isMpUnified ? mpRow.progression : getCareerProgression(member.score);
                            const progressPercent = Math.min(Math.round((member.score / maxScore) * 100), 100);

                            let rankClass = 'rank-regular';
                            if (rankPosition === 1) rankClass = 'rank-gold';
                            else if (rankPosition === 2) rankClass = 'rank-silver';
                            else if (rankPosition === 3) rankClass = 'rank-bronze';

                            return (
                              <div
                                key={member.id}
                                className={`ranking-member-card ${rankClass}`}
                                onClick={() => {
                                  if (isMpUnified) {
                                    setSelectedMpMemberDetail(mpRow);
                                  } else {
                                    setSelectedMemberDetail(member);
                                  }
                                }}
                              >
                                {/* Posição no ranking */}
                                <div className="rmc-position-col">
                                  <div className={`rmc-rank-badge ${rankClass}`}>
                                    {rankPosition === 1 ? '🥇' : rankPosition === 2 ? '🥈' : rankPosition === 3 ? '🥉' : `#${rankPosition}`}
                                  </div>
                                </div>

                                {/* Avatar e Perfil com Insígnia Flutuante */}
                                <div className="rmc-avatar-col">
                                  <div className="rmc-avatar-wrap-insignia">
                                    {member.photoUrl ? (
                                      <img src={member.photoUrl} alt={member.name} className="rmc-avatar-img" />
                                    ) : (
                                      <div className="rmc-avatar-placeholder">
                                        {member.name.slice(0, 2).toUpperCase()}
                                      </div>
                                    )}
                                    <div
                                      className="rmc-avatar-insignia-badge"
                                      title={`${memberTier.icon} ${memberTier.title}`}
                                      style={{
                                        borderColor: memberTier.color,
                                        background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
                                      }}
                                    >
                                      <span className="rmc-insignia-icon">{memberTier.icon}</span>

                                    </div>
                                  </div>
                                </div>

                                {/* Informações e Funções */}
                                <div className="rmc-info-col">
                                  <div className="rmc-name-row">
                                    <strong className="rmc-name">{member.name}</strong>
                                    <span
                                      className="rmc-tier-badge"
                                      style={{
                                        color: memberTier.color,
                                        borderColor: `${memberTier.color}45`,
                                        background: `${memberTier.color}15`,
                                      }}
                                      title={memberTier.description}
                                    >
                                      {memberTier.icon} {memberTier.title}
                                    </span>
                                    <span className="rmc-company-tag">{member.company}</span>
                                    {member.canDrive && (
                                      <span className="rmc-cnh-tag" title={`Habilitado CNH ${member.cnhCategory || 'AB'}`}>
                                        🚗 {member.cnhCategory || 'CNH'}
                                      </span>
                                    )}
                                  </div>

                                  <div className="rmc-roles-wrap">
                                    <span className="rmc-primary-role">{member.role}</span>
                                    {Array.isArray(member.secondaryRoles) && member.secondaryRoles.map((sr) => (
                                      <span key={sr} className="rmc-sec-role-pill">+{sr}</span>
                                    ))}
                                  </div>

                                  {/* Chips Fiéis das Funções Oficiais / Especialidades CMYK Cumpridas */}
                                  <div className="rmc-roles-chips-strip">
                                    {isMpUnified ? (
                                      (mpRow.profile?.activeSpecialtiesSummary || []).slice(0, 5).map((sp) => (
                                        <span
                                          key={sp.id}
                                          className="rmc-role-chip-tag"
                                          style={{ borderColor: `${sp.color}45`, background: `${sp.color}14` }}
                                          title={`${sp.name}: +${sp.points} XP CMYK`}
                                        >
                                          <span className="rmc-role-chip-icon">{sp.icon}</span>
                                          <span className="rmc-role-chip-name">{sp.name}:</span>
                                          <strong className="rmc-role-chip-count" style={{ color: sp.color }}>
                                            +{sp.points} XP
                                          </strong>
                                        </span>
                                      ))
                                    ) : (
                                      OFFICIAL_COMPANY_ROLES.filter((r) => (member.roleCounts?.[r] || 0) > 0).map((r) => {
                                        const count = member.roleCounts[r];
                                        const pts = member.rolePoints?.[r] || (count * (ROLE_XP_POINTS[r] || 20));
                                        const icon = ROLE_ICONS_MAP[r] || '💼';
                                        const color = ROLE_COLORS_MAP[r] || '#3b82f6';
                                        return (
                                          <span
                                            key={r}
                                            className="rmc-role-chip-tag"
                                            style={{
                                              borderColor: `${color}40`,
                                              background: `${color}12`,
                                            }}
                                            title={`${count}x como ${r} (+${pts} XP)`}
                                          >
                                            <span className="rmc-role-chip-icon">{icon}</span>
                                            <span className="rmc-role-chip-name">{r}:</span>
                                            <strong className="rmc-role-chip-count" style={{ color }}>{count}x</strong>
                                          </span>
                                        );
                                      })
                                    )}
                                  </div>

                                  {/* Barra de Engajamento Rumo a 10.000 XP */}
                                  <div className="rmc-progress-track" title={`${member.score} / 10.000 XP (${memberTier.overallPercent}% do Hall da Fama)`}>
                                    <div
                                      className="rmc-progress-fill"
                                      style={{
                                        width: `${Math.max(memberTier.overallPercent, 3)}%`,
                                        background: `linear-gradient(90deg, #06b6d4 0%, ${memberTier.color || '#f59e0b'} 100%)`,
                                      }}
                                    />
                                  </div>
                                  <div className="rmc-progress-meta-row">
                                    <span className="rmc-progress-meta-text">
                                      Meta 10.000 XP: <strong>{memberTier.overallPercent}%</strong> ({member.score} XP)
                                    </span>
                                    <span className="rmc-progress-meta-next" style={{ color: memberTier.color }}>
                                      {memberTier.level >= 10
                                        ? '🌟 Hall da Fama Conquistado'
                                        : `Faltam ${memberTier.remainingForNext} XP para ${memberTier.nextTier?.title || 'próxima patente'}`}
                                    </span>
                                  </div>
                                </div>

                                {/* Métricas e Estatísticas Fiéis e Detalhadas */}
                                <div className="rmc-metrics-col">
                                  {/* Total de Missões */}
                                  <div className="rmc-metric-pill" title="Total de missões operacionais">
                                    <span className="rmc-metric-num">{member.totalMissions}</span>
                                    <span className="rmc-metric-txt">Missões</span>
                                  </div>

                                  {/* Pílulas Dinâmicas das Funções Reais Exercidas */}
                                  {Array.isArray(member.activeRolesSummary) && member.activeRolesSummary.slice(0, 3).map((ar) => (
                                    <div
                                      key={ar.role}
                                      className="rmc-metric-pill rmc-pill-role-dynamic"
                                      style={{ borderColor: `${ar.color}40`, background: `${ar.color}15` }}
                                      title={`${ar.count}x atuações como ${ar.role} (+${ar.points} XP)`}
                                    >
                                      <span className="rmc-metric-num" style={{ color: ar.color }}>
                                        {ar.icon} {ar.count}
                                      </span>
                                      <span className="rmc-metric-txt">{ar.role.split(' ')[0]}</span>
                                    </div>
                                  ))}

                                  {/* Quilometragem ao Volante */}
                                  {member.drivingCount > 0 && (
                                    <div className="rmc-metric-pill rmc-pill-driving" title={`${member.drivingCount}x ao volante (${member.estimatedDistanceKm} km guiados)`}>
                                      <span className="rmc-metric-num text-cyan">🚗 {member.drivingCount}</span>
                                      <span className="rmc-metric-txt">Ao Volante</span>
                                    </div>
                                  )}

                                  {/* Viagens de Mais de 1 Dia */}
                                  {member.multiDayCount > 0 && (
                                    <div className="rmc-metric-pill rmc-pill-multiday" title={`${member.multiDayCount}x viagens de longa duração (+1 dia / diária fora)`}>
                                      <span className="rmc-metric-num text-amber">🧭 {member.multiDayCount}</span>
                                      <span className="rmc-metric-txt">Viagens (+1d)</span>
                                    </div>
                                  )}

                                  {/* Horas Extras Aprovadas */}
                                  {member.totalApprovedExtraHours > 0 && (
                                    <div className="rmc-metric-pill rmc-pill-extrahours" title={`${member.totalApprovedExtraHours}h extras aprovadas de dedicação em campo`}>
                                      <span className="rmc-metric-num text-amber">⚡ +{member.totalApprovedExtraHours}h</span>
                                      <span className="rmc-metric-txt">Extras</span>
                                    </div>
                                  )}
                                </div>

                                {/* Pontuação XP e Ação (XP em cima e Raio-X / Extrato CMYK embaixo, perfeitamente alinhados) */}
                                <div className="rmc-score-col">
                                  <div className="rmc-score-box" title={`${member.score} ${isMpUnified ? 'XP CMYK' : 'XP (Pontos de Experiência)'}`}>
                                    <span className="rmc-score-val">{member.score}</span>
                                    <span className="rmc-score-lbl">{isMpUnified ? 'XP CMYK' : 'XP'}</span>
                                  </div>
                                  <button
                                    type="button"
                                    className="btn-view-member-ray"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (isMpUnified) {
                                        setSelectedMpMemberDetail(mpRow);
                                      } else {
                                        setSelectedMemberDetail(member);
                                      }
                                    }}
                                    title={isMpUnified ? 'Abrir Extrato Completo CMYK Mega Print' : 'Ver Raio-X Detalhado do Colaborador'}
                                  >
                                    <Eye size={13} />
                                    <span>{isMpUnified ? 'Extrato CMYK' : 'Raio-X'}</span>
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )
                      }

                      {/* ============================================================== */ }
                      {/* 5. MODAL DE RAIO-X COMPLETO DO COLABORADOR COM EXTRATO FIEL     */ }
                      {/* ============================================================== */ }
                      {
                        selectedMemberDetail && (() => {
                          const detailTier = getCareerProgression(selectedMemberDetail.score);
                          return (
                            <div className="modal-overlay" onClick={() => setSelectedMemberDetail(null)}>
                              <div
                                className="modal-box ranking-ray-modal"
                                onClick={(e) => e.stopPropagation()}
                                style={{ maxWidth: '840px' }}
                              >
                                <div className="modal-header ray-modal-header">
                                  <div className="ray-header-info">
                                    {/* Avatar com Halo Épico e Insígnia Oficial de Patente - Idêntico ao Meu Espaço */}
                                    <div className="cs-upc-avatar-wrap ray-avatar-wrap">
                                      <div
                                        className="cs-upc-avatar ray-avatar-large"
                                        style={{
                                          borderColor: detailTier.color || '#f59e0b',
                                          boxShadow: `0 0 26px ${detailTier.color ? detailTier.color + '55' : 'rgba(245, 158, 11, 0.45)'}`,
                                        }}
                                      >
                                        {selectedMemberDetail.photoUrl ? (
                                          <img src={selectedMemberDetail.photoUrl} alt={selectedMemberDetail.name} />
                                        ) : (
                                          <div className="ray-avatar-placeholder">
                                            {selectedMemberDetail.name.slice(0, 2).toUpperCase()}
                                          </div>
                                        )}
                                      </div>
                                      {/* Insígnia Flutuante Sobre o Avatar com Ícone de Patente */}
                                      <div
                                        className="cs-upc-avatar-insignia ray-avatar-insignia"
                                        title={`${detailTier.icon} ${detailTier.title}`}
                                        style={{
                                          borderColor: detailTier.color || '#38bdf8',
                                          background: 'linear-gradient(135deg, #1e293b 0%, #0f172a 100%)',
                                          boxShadow: `0 4px 14px ${detailTier.color ? detailTier.color + '70' : 'rgba(0,0,0,0.5)'}`,
                                        }}
                                      >
                                        <span className="cs-insignia-icon rai-icon">{detailTier.icon}</span>
                                      </div>
                                    </div>

                                    <div className="ray-header-identity">
                                      <div className="ray-title-row">
                                        <h2>{selectedMemberDetail.name}</h2>
                                        <span
                                          className="ray-tier-pill"
                                          style={{
                                            borderColor: `${detailTier.color}50`,
                                            color: detailTier.color,
                                            background: `${detailTier.color}15`,
                                          }}
                                        >
                                          {detailTier.icon} {detailTier.title}
                                        </span>
                                        <span className="ray-company-pill">{selectedMemberDetail.company}</span>
                                        {selectedMemberDetail.canDrive && (
                                          <span className="ray-cnh-pill">🚗 CNH {selectedMemberDetail.cnhCategory || 'AB'}</span>
                                        )}
                                      </div>

                                      <div className="ray-roles-block">
                                        <span className="ray-roles-section-lbl">Atribuições:</span>
                                        <div className="ray-roles-list">
                                          <span className="ray-role-main" title="Função Principal">
                                            <span className="ray-role-ico">
                                              {ROLE_ICONS_MAP[normalizeToOfficialRole(selectedMemberDetail.role)] || MP_ROLE_ICONS_MAP[selectedMemberDetail.role] || '💼'}
                                            </span>
                                            <span>{selectedMemberDetail.role}</span>
                                            <small className="ray-role-main-tag">Principal</small>
                                          </span>
                                          {Array.isArray(selectedMemberDetail.secondaryRoles) &&
                                            selectedMemberDetail.secondaryRoles.map((sr) => (
                                              <span key={sr} className="ray-sec-role" title={`Atribuição adicional: ${sr}`}>
                                                <span className="ray-sec-plus">+</span>
                                                <span>
                                                  {ROLE_ICONS_MAP[normalizeToOfficialRole(sr)] || MP_ROLE_ICONS_MAP[sr] || ''} {sr}
                                                </span>
                                              </span>
                                            ))}
                                        </div>
                                      </div>
                                    </div>
                                  </div>

                                  <button
                                    type="button"
                                    className="modal-close ray-modal-close-btn"
                                    onClick={() => setSelectedMemberDetail(null)}
                                    title="Fechar Raio-X"
                                    aria-label="Fechar janela"
                                  >
                                    <X size={17} />
                                  </button>
                                </div>

                                <div className="modal-form ray-modal-body">
                                  {/* Placar de Pontuação e Assiduidade */}
                                  <div className="ray-score-banner">
                                    <div className="rsb-score-col">
                                      <span className="rsb-tier-tag" style={{ color: detailTier.color, borderColor: `${detailTier.color}45` }}>
                                        {detailTier.icon} {detailTier.title.toUpperCase()}
                                      </span>
                                      <div className="rsb-score-number">
                                        <Trophy size={26} className="text-gold" />
                                        <strong>{selectedMemberDetail.score}</strong>
                                        <span>XP</span>
                                      </div>
                                      <span className="rsb-score-hint">
                                        Meta 10.000 XP: <strong>{detailTier.overallPercent}%</strong> • {detailTier.level >= 10 ? 'Hall da Fama' : `Faltam ${detailTier.remainingForNext} XP para ${detailTier.nextTier?.title || 'próxima patente'}`}
                                      </span>
                                    </div>

                                    <div className="rsb-kpi-grid">
                                      <div className="rsb-kpi-item">
                                        <span className="rsb-kpi-num">{selectedMemberDetail.totalMissions}</span>
                                        <span className="rsb-kpi-lbl">Missões Totais</span>
                                      </div>
                                      <div className="rsb-kpi-item">
                                        <span className="rsb-kpi-num text-cyan">{selectedMemberDetail.drivingCount}</span>
                                        <span className="rsb-kpi-lbl">Ao Volante</span>
                                      </div>
                                      <div className="rsb-kpi-item">
                                        <span className="rsb-kpi-num text-amber">{selectedMemberDetail.multiDayCount}</span>
                                        <span className="rsb-kpi-lbl">Viagens (+1d)</span>
                                      </div>
                                      <div className="rsb-kpi-item">
                                        <span className="rsb-kpi-num text-green">{selectedMemberDetail.estimatedDistanceKm}</span>
                                        <span className="rsb-kpi-lbl">Km Guiados</span>
                                      </div>
                                      <div className="rsb-kpi-item">
                                        <span className="rsb-kpi-num text-amber">+{selectedMemberDetail.totalApprovedExtraHours}h</span>
                                        <span className="rsb-kpi-lbl">Horas Extras</span>
                                      </div>
                                      <div className="rsb-kpi-item">
                                        <span className="rsb-kpi-num text-purple">{selectedMemberDetail.completedCount}</span>
                                        <span className="rsb-kpi-lbl">Concluídas</span>
                                      </div>
                                    </div>
                                  </div>

                                  {/* EXTRATO DISCRIMINADO DE PONTUAÇÃO XP */}
                                  <div className="ray-breakdown-card">
                                    <h4 className="ray-sub-heading" style={{ marginBottom: '8px' }}>
                                      <Sparkles size={15} className="text-gold" /> Extrato Transparente de Pontuação (Score XP)
                                    </h4>
                                    <div className="ray-breakdown-grid">
                                      <div className="ray-breakdown-item">
                                        <span className="rbi-label">Atuações Técnicas nas 11 Funções:</span>
                                        <strong className="rbi-value text-blue">+{selectedMemberDetail.breakdown?.rolesTotalXP || 0} XP</strong>
                                      </div>
                                      <div className="ray-breakdown-item">
                                        <span className="rbi-label">Presença Base em Escalas ({selectedMemberDetail.totalMissions}x):</span>
                                        <strong className="rbi-value">+{selectedMemberDetail.breakdown?.missionBaseXP || 0} XP</strong>
                                      </div>
                                      <div className="ray-breakdown-item">
                                        <span className="rbi-label">Expedições de Longa Duração (+1 dia / {selectedMemberDetail.multiDayCount}x):</span>
                                        <strong className="rbi-value text-amber">+{selectedMemberDetail.breakdown?.multiDayXP || 0} XP</strong>
                                      </div>
                                      <div className="ray-breakdown-item">
                                        <span className="rbi-label">Quilometragem Conduzida ({selectedMemberDetail.estimatedDistanceKm} km):</span>
                                        <strong className="rbi-value text-cyan">+{selectedMemberDetail.breakdown?.drivingKmXP || 0} XP</strong>
                                      </div>
                                      <div className="ray-breakdown-item">
                                        <span className="rbi-label">Horas Extras em Campo ({selectedMemberDetail.totalApprovedExtraHours}h):</span>
                                        <strong className="rbi-value text-amber">+{selectedMemberDetail.breakdown?.extraHoursXP || 0} XP</strong>
                                      </div>
                                      <div className="ray-breakdown-item">
                                        <span className="rbi-label">Missões Concluídas com Sucesso ({selectedMemberDetail.completedCount}x):</span>
                                        <strong className="rbi-value text-green">+{selectedMemberDetail.breakdown?.completedBonusXP || 0} XP</strong>
                                      </div>
                                    </div>
                                  </div>

                                  {/* ATUAÇÃO FIEL PELAS 11 FUNÇÕES DA EMPRESA */}
                                  <div className="ray-roles-matrix-section">
                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '4px' }}>
                                      <h4 className="ray-sub-heading" style={{ margin: 0 }}>
                                        <Briefcase size={15} /> Atuação por Função na Empresa (11 Funções Oficiais)
                                      </h4>
                                      <span style={{ fontSize: '0.75rem', color: '#94a3b8' }}>
                                        Rastreamento fiel e pontuação individual de cada cargo
                                      </span>
                                    </div>

                                    <div className="ray-roles-matrix-grid" style={{
                                      display: 'grid',
                                      gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))',
                                      gap: '0.65rem',
                                      marginBottom: '1.25rem'
                                    }}>
                                      {OFFICIAL_COMPANY_ROLES.map((roleName) => {
                                        const count = selectedMemberDetail.roleCounts?.[roleName] || 0;
                                        const pts = selectedMemberDetail.rolePoints?.[roleName] || (count * (ROLE_XP_POINTS[roleName] || 15));
                                        const isMainRole = normalizeToOfficialRole(selectedMemberDetail.role) === roleName;
                                        const isSecRole = Array.isArray(selectedMemberDetail.secondaryRoles) &&
                                          selectedMemberDetail.secondaryRoles.map(normalizeToOfficialRole).includes(roleName);
                                        const icon = ROLE_ICONS_MAP[roleName] || '💼';
                                        const color = ROLE_COLORS_MAP[roleName] || '#3b82f6';

                                        return (
                                          <div
                                            key={roleName}
                                            style={{
                                              background: count > 0 ? `${color}10` : 'rgba(255,255,255,0.02)',
                                              border: count > 0 ? `1.5px solid ${color}55` : '1px solid rgba(255,255,255,0.05)',
                                              borderRadius: '10px',
                                              padding: '10px 12px',
                                              display: 'flex',
                                              alignItems: 'center',
                                              justifyContent: 'space-between',
                                              gap: '8px'
                                            }}
                                          >
                                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                                              <span style={{ fontSize: '1.25rem' }}>{icon}</span>
                                              <div style={{ minWidth: 0 }}>
                                                <div style={{
                                                  fontSize: '0.82rem',
                                                  fontWeight: 700,
                                                  color: count > 0 ? '#f8fafc' : '#64748b',
                                                  whiteSpace: 'nowrap',
                                                  overflow: 'hidden',
                                                  textOverflow: 'ellipsis'
                                                }} title={roleName}>
                                                  {roleName}
                                                </div>
                                                <div style={{ fontSize: '0.7rem', color: isMainRole ? '#fbbf24' : isSecRole ? '#38bdf8' : count > 0 ? color : '#64748b' }}>
                                                  {isMainRole ? 'Principal' : isSecRole ? 'Secundária' : count > 0 ? 'Exercida' : 'Sem atuação'}
                                                </div>
                                              </div>
                                            </div>

                                            <div style={{ textAlign: 'right', flexShrink: 0 }}>
                                              <div style={{
                                                padding: '2px 8px',
                                                borderRadius: '999px',
                                                fontSize: '0.82rem',
                                                fontWeight: 800,
                                                background: count > 0 ? color : 'rgba(255,255,255,0.06)',
                                                color: count > 0 ? '#0f172a' : '#64748b'
                                              }}>
                                                {count}x
                                              </div>
                                              {count > 0 && (
                                                <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#f59e0b', marginTop: '2px' }}>
                                                  +{pts} XP
                                                </div>
                                              )}
                                            </div>
                                          </div>
                                        );
                                      })}
                                    </div>
                                  </div>

                                  {/* Conquistas & Desafios */}
                                  {selectedMemberDetail.allAchievements && selectedMemberDetail.allAchievements.length > 0 && (
                                    <div className="ray-badges-section">
                                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '8px' }}>
                                        <h4 className="ray-sub-heading" style={{ margin: 0 }}>
                                          <Award size={15} /> Conquistas &amp; Insígnias ({selectedMemberDetail.unlockedCount} de {selectedMemberDetail.totalAchievementsCount} Desbloqueadas)
                                        </h4>
                                      </div>
                                      <div className="ray-badges-grid">
                                        {selectedMemberDetail.allAchievements.map((b) => (
                                          <div
                                            key={b.id}
                                            className={`ray-badge-item ${b.isUnlocked ? 'is-unlocked' : 'is-locked'}`}
                                            style={{ borderColor: b.isUnlocked ? (b.color || '#f59e0b') : 'rgba(255,255,255,0.06)' }}
                                          >
                                            <span className="ray-badge-icon">{b.icon}</span>
                                            <div style={{ minWidth: 0, flex: 1 }}>
                                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px' }}>
                                                <strong className="ray-badge-name" style={{ color: b.isUnlocked ? (b.color || '#f59e0b') : '#94a3b8' }}>{b.name}</strong>
                                                <span style={{ fontSize: '0.65rem', padding: '1px 5px', borderRadius: '4px', background: 'rgba(255,255,255,0.06)', color: b.color || '#94a3b8' }}>
                                                  {b.rarity}
                                                </span>
                                              </div>
                                              <span className="ray-badge-desc">{b.desc}</span>
                                              <div style={{ fontSize: '0.68rem', marginTop: '2px', color: b.isUnlocked ? '#34d399' : '#64748b' }}>
                                                {b.isUnlocked ? '✅ Conquistado' : `🔒 Progresso: ${b.current || 0}/${b.target}`}
                                              </div>
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  )}

                                  {/* Histórico Recente de Missões */}
                                  <div className="ray-history-section">
                                    <h4 className="ray-sub-heading">
                                      <Clock size={15} /> Histórico de Missões ({selectedMemberDetail.missionHistory.length})
                                    </h4>

                                    {selectedMemberDetail.missionHistory.length === 0 ? (
                                      <p className="ray-empty-history">
                                        Nenhuma missão registrada no período selecionado.
                                      </p>
                                    ) : (
                                      <div className="ray-history-list">
                                        {selectedMemberDetail.missionHistory.map((m) => (
                                          <div key={m.id} className="ray-history-row">
                                            <div className="rhr-left">
                                              <div className="rhr-code-row">
                                                <span className="rhr-code">{m.code}</span>
                                                <span className="rhr-date">
                                                  <Calendar size={12} /> {formatDateBR(m.date)}
                                                  {m.isMultiDay && m.endDate && ` a ${formatDateBR(m.endDate)}`}
                                                </span>
                                                {m.isMultiDay && (
                                                  <span className="rhr-multiday-badge">🧭 Viagem</span>
                                                )}
                                                {m.extraHours > 0 && (
                                                  <span className="rhr-multiday-badge" style={{ background: 'rgba(245, 158, 11, 0.2)', color: '#fbbf24', borderColor: 'rgba(245, 158, 11, 0.4)' }}>
                                                    ⚡ +{m.extraHours}h extra
                                                  </span>
                                                )}
                                              </div>
                                              <strong className="rhr-desc">{m.description}</strong>
                                              <span className="rhr-loc"><MapPin size={11} /> {m.locationName}</span>
                                            </div>

                                            <div className="rhr-right">
                                              <div style={{ display: 'flex', gap: '4px', flexWrap: 'wrap', justifyContent: 'flex-end' }}>
                                                {Array.isArray(m.rolesExercised) && m.rolesExercised.map((role) => (
                                                  <span
                                                    key={role}
                                                    className="rhr-role-badge"
                                                    style={{
                                                      background: `${ROLE_COLORS_MAP[role] || '#3b82f6'}20`,
                                                      borderColor: `${ROLE_COLORS_MAP[role] || '#3b82f6'}50`,
                                                      color: ROLE_COLORS_MAP[role] || '#93c5fd'
                                                    }}
                                                  >
                                                    {ROLE_ICONS_MAP[role] || '💼'} {role}
                                                  </span>
                                                ))}
                                              </div>
                                              <span className="rhr-status-pill">{m.status}</span>
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                </div>

                                {/* Rodapé Fixo do Modal */}
                                <div className="modal-footer ray-modal-footer">
                                  {onOpenEditMember && (
                                    <button
                                      type="button"
                                      className="btn-secondary"
                                      onClick={() => {
                                        const mem = selectedMemberDetail;
                                        setSelectedMemberDetail(null);
                                        onOpenEditMember(mem);
                                      }}
                                    >
                                      Editar Colaborador
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="btn-primary"
                                    onClick={() => setSelectedMemberDetail(null)}
                                  >
                                    Fechar Raio-X
                                  </button>
                                </div>
                              </div>
                            </div>
                          );
                        })()
                      }
        </>
      )}

                  {/* Modal Completo de Extrato CMYK do Colaborador Selecionado (Mega Print CMYK ou visão unificada) */}
                  <MegaPrintXpModal
                    isOpen={Boolean(selectedMpMemberDetail)}
                    onClose={() => setSelectedMpMemberDetail(null)}
                    member={selectedMpMemberDetail}
                    profile={selectedMpMemberDetail?.profile || null}
                  />
                </div>
              );
}
