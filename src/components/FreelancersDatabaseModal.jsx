import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Star,
  Plus,
  Search,
  Edit3,
  Trash2,
  Camera,
  Phone,
  Mail,
  CreditCard,
  Film,
  Award,
  AlertTriangle,
  Users,
  Calendar,
  MapPin,
  Download,
  MessageSquare,
  Check,
  Sparkles,
  Upload,
} from 'lucide-react';
import {
  apiGetFreelancers,
  apiSaveFreelancer,
  apiDeleteFreelancer,
  apiSaveFreelancerReview,
  apiDeleteFreelancerReview,
  apiImportFreelancersBatch,
} from '../utils/api';
import { getMissionCode } from '../utils/geo';
import { formatPhoneBR } from '../utils/rentalsData';
import { alertDialog, confirmDialog } from '../utils/dialog';
import PaginationBar, { usePagination } from './PaginationBar';
import './FreelancersDatabaseModal.css';

export const FREELANCER_SPECIALTIES = [
  'Fotógrafo(a)',
  'Cinegrafista',
  'Operador de Drone',
  'Operador de Totem',
  'Operador Plataforma 360º',
  'Transmissão Ao Vivo',
  'Editor de Vídeos',
  'Editor de Fotos',
  'Técnico de Áudio',
  'Iluminador',
  'Designer Gráfico',
  'Assistente de Produção',
  'Motorista',
];

const RATING_LABELS = {
  1: '1★ Ruim — Evitar',
  2: '2★ Abaixo do Esperado',
  3: '3★ Regular / Bom',
  4: '4★ Muito Bom',
  5: '5★ Excelente / Top',
};

function normName(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase();
}

function formatDateBR(dateStr) {
  if (!dateStr) return '--/--/----';
  const clean = String(dateStr).split('T')[0].split(' ')[0];
  const parts = clean.split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return dateStr;
}

function formatBRL(v) {
  return (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function resizeImageToDataUrl(file, maxSize = 256) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Falha ao ler imagem'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Arquivo de imagem inválido'));
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let w = img.width;
        let h = img.height;
        if (w > h) {
          if (w > maxSize) {
            h = Math.round((h * maxSize) / w);
            w = maxSize;
          }
        } else if (h > maxSize) {
          w = Math.round((w * maxSize) / h);
          h = maxSize;
        }
        canvas.width = Math.max(1, w);
        canvas.height = Math.max(1, h);
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        resolve(canvas.toDataURL('image/jpeg', 0.85));
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

function StarRow({ value = 0, size = 14 }) {
  const rounded = Math.round(Number(value) || 0);
  return (
    <span className="fr-stars-row" aria-label={`${Number(value || 0).toFixed(1)} de 5 estrelas`}>
      {[1, 2, 3, 4, 5].map((n) => (
        <Star
          key={n}
          size={size}
          className={n <= rounded ? 'fr-star-filled' : 'fr-star-empty'}
          fill={n <= rounded ? '#fbbf24' : 'none'}
        />
      ))}
    </span>
  );
}

export default function FreelancersDatabaseModal({
  isOpen = false,
  missions = [],
  onClose,
}) {
  const [freelancers, setFreelancers] = useState([]);
  const [isLoading, setIsLoading] = useState(false);
  const [search, setSearch] = useState('');
  const [specialtyFilter, setSpecialtyFilter] = useState('ALL');
  const [ratingFilter, setRatingFilter] = useState('ALL'); // 'ALL' | 'TOP' | 'MID' | 'LOW' | 'UNRATED'
  const [sortBy, setSortBy] = useState('rating_desc'); // 'rating_desc' | 'rating_asc' | 'missions_desc' | 'name_asc'

  // Sub-modais: Cadastro/Edição, Avaliação e Detalhe/Missões
  const [formModal, setFormModal] = useState(null); // null | { isNew, data }
  const [isSavingForm, setIsSavingForm] = useState(false);
  const [customSpecialty, setCustomSpecialty] = useState('');
  const photoInputRef = useRef(null);

  const [reviewModal, setReviewModal] = useState(null); // null | { freelancer, missionId, rating, comment }
  const [isSavingReview, setIsSavingReview] = useState(false);

  const [detailFreelancerId, setDetailFreelancerId] = useState(null);
  const [isImporting, setIsImporting] = useState(false);

  const loadFreelancers = async () => {
    setIsLoading(true);
    try {
      const res = await apiGetFreelancers();
      if (res && res.success && Array.isArray(res.freelancers)) {
        setFreelancers(res.freelancers);
      }
    } catch (err) {
      console.error('Erro ao carregar banco de freelancers:', err);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      loadFreelancers();
    }
  }, [isOpen]);

  // Mapeia todas as missões em que cada freelancer participou (por freelancerId ou nome em mission.guests)
  const missionsByFreelancerKey = useMemo(() => {
    const byId = new Map();
    const byName = new Map();

    (missions || []).forEach((m) => {
      const guests = Array.isArray(m.guests) ? m.guests : [];
      guests.forEach((g) => {
        const gName = typeof g === 'string' ? g : g?.name;
        const gId = typeof g === 'object' && g?.freelancerId ? String(g.freelancerId) : '';
        const gRoles =
          typeof g === 'object' && Array.isArray(g?.roles) && g.roles.length > 0
            ? g.roles
            : typeof g === 'object' && g?.role
              ? [g.role]
              : [];

        const entry = {
          mission: m,
          code: getMissionCode(m, missions),
          roles: gRoles,
        };

        if (gId) {
          if (!byId.has(gId)) byId.set(gId, []);
          byId.get(gId).push(entry);
        }
        const nKey = normName(gName);
        if (nKey) {
          if (!byName.has(nKey)) byName.set(nKey, []);
          byName.get(nKey).push(entry);
        }
      });
    });

    return { byId, byName };
  }, [missions]);

  // Descobre convidados/freelancers presentes nas missões que ainda não estão no banco
  const unimportedFromMissions = useMemo(() => {
    const existingNames = new Set(freelancers.map((f) => normName(f.name)));
    const discovered = new Map();

    (missions || []).forEach((m) => {
      const guests = Array.isArray(m.guests) ? m.guests : [];
      guests.forEach((g) => {
        const gName = String(typeof g === 'string' ? g : g?.name || '').trim();
        const key = normName(gName);
        if (!key || existingNames.has(key)) return;
        const gRoles =
          typeof g === 'object' && Array.isArray(g?.roles) && g.roles.length > 0
            ? g.roles
            : typeof g === 'object' && g?.role
              ? [g.role]
              : [];
        if (!discovered.has(key)) {
          discovered.set(key, { name: gName, specialties: new Set() });
        }
        gRoles.forEach((r) => {
          if (r && String(r).trim()) discovered.get(key).specialties.add(String(r).trim());
        });
      });
    });

    return Array.from(discovered.values()).map((d) => ({
      name: d.name,
      specialties: Array.from(d.specialties),
    }));
  }, [missions, freelancers]);

  // Enriquece cada freelancer com suas missões reais ordenadas da mais recente para a mais antiga
  const enrichedFreelancers = useMemo(() => {
    return freelancers.map((fr) => {
      const seenMissionIds = new Set();
      const matchedMissions = [];

      const byIdHits = missionsByFreelancerKey.byId.get(String(fr.id)) || [];
      const byNameHits = missionsByFreelancerKey.byName.get(normName(fr.name)) || [];

      [...byIdHits, ...byNameHits].forEach((hit) => {
        const mid = String(hit.mission?.id || '');
        if (mid && !seenMissionIds.has(mid)) {
          seenMissionIds.add(mid);
          matchedMissions.push(hit);
        }
      });

      matchedMissions.sort((a, b) =>
        String(b.mission?.date || '').localeCompare(String(a.mission?.date || ''))
      );

      return {
        ...fr,
        missionsList: matchedMissions,
        missionsCount: matchedMissions.length,
      };
    });
  }, [freelancers, missionsByFreelancerKey]);

  const kpis = useMemo(() => {
    const total = enrichedFreelancers.length;
    const rated = enrichedFreelancers.filter((f) => f.reviewsCount > 0);
    const avgAll =
      rated.length > 0
        ? rated.reduce((acc, f) => acc + Number(f.avgRating || 0), 0) / rated.length
        : 0;
    const topCount = rated.filter((f) => Number(f.avgRating) >= 4).length;
    const lowCount = rated.filter((f) => Number(f.avgRating) <= 2.5).length;
    const totalMissions = enrichedFreelancers.reduce((acc, f) => acc + f.missionsCount, 0);
    return { total, avgAll, topCount, lowCount, totalMissions };
  }, [enrichedFreelancers]);

  const allSpecialtiesInDb = useMemo(() => {
    const set = new Set(FREELANCER_SPECIALTIES);
    enrichedFreelancers.forEach((f) => (f.specialties || []).forEach((s) => set.add(s)));
    return Array.from(set);
  }, [enrichedFreelancers]);

  const filteredFreelancers = useMemo(() => {
    const q = normName(search);
    const list = enrichedFreelancers.filter((f) => {
      if (specialtyFilter !== 'ALL') {
        if (!(f.specialties || []).includes(specialtyFilter)) return false;
      }
      if (ratingFilter === 'TOP' && !(f.reviewsCount > 0 && Number(f.avgRating) >= 4)) return false;
      if (
        ratingFilter === 'MID' &&
        !(f.reviewsCount > 0 && Number(f.avgRating) > 2.5 && Number(f.avgRating) < 4)
      ) {
        return false;
      }
      if (ratingFilter === 'LOW' && !(f.reviewsCount > 0 && Number(f.avgRating) <= 2.5)) return false;
      if (ratingFilter === 'UNRATED' && f.reviewsCount > 0) return false;

      if (q) {
        const hay = normName(
          `${f.name} ${f.phone || ''} ${f.email || ''} ${(f.specialties || []).join(' ')} ${f.notes || ''}`
        );
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === 'rating_desc') {
        if ((b.reviewsCount > 0 ? 1 : 0) !== (a.reviewsCount > 0 ? 1 : 0)) {
          return (b.reviewsCount > 0 ? 1 : 0) - (a.reviewsCount > 0 ? 1 : 0);
        }
        if (Number(b.avgRating) !== Number(a.avgRating)) {
          return Number(b.avgRating) - Number(a.avgRating);
        }
        return b.missionsCount - a.missionsCount;
      }
      if (sortBy === 'rating_asc') {
        if ((b.reviewsCount > 0 ? 1 : 0) !== (a.reviewsCount > 0 ? 1 : 0)) {
          return (b.reviewsCount > 0 ? 1 : 0) - (a.reviewsCount > 0 ? 1 : 0);
        }
        if (Number(a.avgRating) !== Number(b.avgRating)) {
          return Number(a.avgRating) - Number(b.avgRating);
        }
        return b.missionsCount - a.missionsCount;
      }
      if (sortBy === 'missions_desc') {
        if (b.missionsCount !== a.missionsCount) return b.missionsCount - a.missionsCount;
        return Number(b.avgRating) - Number(a.avgRating);
      }
      return String(a.name || '').localeCompare(String(b.name || ''), 'pt-BR');
    });
  }, [enrichedFreelancers, search, specialtyFilter, ratingFilter, sortBy]);

  const pagination = usePagination(filteredFreelancers, {
    defaultPageSize: 50,
    storageKey: 'freelancers_db',
  });

  const detailFreelancer = useMemo(
    () => enrichedFreelancers.find((f) => String(f.id) === String(detailFreelancerId)) || null,
    [enrichedFreelancers, detailFreelancerId]
  );

  if (!isOpen) return null;

  const openNewForm = () => {
    setCustomSpecialty('');
    setFormModal({
      isNew: true,
      data: {
        id: '',
        name: '',
        phone: '',
        email: '',
        pixKey: '',
        photoUrl: '',
        specialties: [],
        dailyRate: '',
        notes: '',
      },
    });
  };

  const openEditForm = (fr) => {
    setCustomSpecialty('');
    setFormModal({
      isNew: false,
      data: {
        id: fr.id,
        name: fr.name || '',
        phone: fr.phone || '',
        email: fr.email || '',
        pixKey: fr.pixKey || '',
        photoUrl: fr.photoUrl || '',
        specialties: Array.isArray(fr.specialties) ? [...fr.specialties] : [],
        dailyRate: fr.dailyRate ? String(fr.dailyRate) : '',
        notes: fr.notes || '',
      },
    });
  };

  const handlePhotoFileChange = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const dataUrl = await resizeImageToDataUrl(file, 256);
      setFormModal((prev) =>
        prev ? { ...prev, data: { ...prev.data, photoUrl: dataUrl } } : prev
      );
    } catch {
      await alertDialog({
        title: 'Imagem Inválida',
        message: 'Não foi possível processar esta foto. Escolha um arquivo JPG, PNG ou WEBP.',
        variant: 'warning',
      });
    } finally {
      if (photoInputRef.current) photoInputRef.current.value = '';
    }
  };

  const toggleSpecialtyInForm = (spec) => {
    setFormModal((prev) => {
      if (!prev) return prev;
      const cur = prev.data.specialties || [];
      const next = cur.includes(spec) ? cur.filter((s) => s !== spec) : [...cur, spec];
      return { ...prev, data: { ...prev.data, specialties: next } };
    });
  };

  const handleAddCustomSpecialty = () => {
    const clean = customSpecialty.trim();
    if (!clean) return;
    setFormModal((prev) => {
      if (!prev) return prev;
      const cur = prev.data.specialties || [];
      if (cur.includes(clean)) return prev;
      return { ...prev, data: { ...prev.data, specialties: [...cur, clean] } };
    });
    setCustomSpecialty('');
  };

  const handleSaveFreelancerForm = async (e) => {
    e.preventDefault();
    if (!formModal?.data?.name?.trim()) {
      await alertDialog({
        title: 'Nome Obrigatório',
        message: 'Informe o nome do freelancer.',
        variant: 'warning',
      });
      return;
    }

    setIsSavingForm(true);
    try {
      const res = await apiSaveFreelancer({
        ...formModal.data,
        dailyRate: Number(String(formModal.data.dailyRate || '0').replace(',', '.')) || 0,
      });
      if (res && res.success) {
        setFormModal(null);
        await loadFreelancers();
        await alertDialog({
          title: 'Salvo com Sucesso!',
          message: res.message || 'Freelancer salvo no banco de dados.',
          variant: 'success',
        });
      } else {
        await alertDialog({
          title: 'Erro ao Salvar',
          message: res?.error || 'Não foi possível salvar o freelancer.',
          variant: 'danger',
        });
      }
    } finally {
      setIsSavingForm(false);
    }
  };

  const handleDeleteFreelancer = async (fr) => {
    const ok = await confirmDialog({
      title: 'Remover Freelancer',
      message: `Deseja remover "${fr.name}" do banco de dados de freelancers?`,
      confirmText: 'Sim, Remover',
      cancelText: 'Cancelar',
      variant: 'danger',
    });
    if (!ok) return;
    const res = await apiDeleteFreelancer(fr.id);
    if (res && res.success) {
      if (detailFreelancerId === fr.id) setDetailFreelancerId(null);
      await loadFreelancers();
    }
  };

  const openReviewModal = (fr, presetMission = null) => {
    setReviewModal({
      freelancer: fr,
      missionId: presetMission?.mission?.id ? String(presetMission.mission.id) : '',
      missionCode: presetMission?.code || '',
      missionTitle: presetMission?.mission?.description || '',
      rating: 5,
      comment: '',
    });
  };

  const handleSaveReview = async (e) => {
    e.preventDefault();
    if (!reviewModal?.freelancer) return;

    const chosenMissionHit = reviewModal.missionId
      ? (reviewModal.freelancer.missionsList || []).find(
          (h) => String(h.mission?.id) === String(reviewModal.missionId)
        )
      : null;

    setIsSavingReview(true);
    try {
      const res = await apiSaveFreelancerReview({
        freelancerId: reviewModal.freelancer.id,
        missionId: reviewModal.missionId || '',
        missionCode: chosenMissionHit?.code || reviewModal.missionCode || '',
        missionTitle: chosenMissionHit?.mission?.description || reviewModal.missionTitle || '',
        rating: reviewModal.rating,
        comment: reviewModal.comment,
      });
      if (res && res.success) {
        setReviewModal(null);
        await loadFreelancers();
        await alertDialog({
          title: 'Avaliação Registrada!',
          message: `Nota ${reviewModal.rating}★ salva para ${reviewModal.freelancer.name}.`,
          variant: 'success',
        });
      } else {
        await alertDialog({
          title: 'Erro',
          message: res?.error || 'Não foi possível salvar a avaliação.',
          variant: 'danger',
        });
      }
    } finally {
      setIsSavingReview(false);
    }
  };

  const handleDeleteReview = async (rev) => {
    const ok = await confirmDialog({
      title: 'Excluir Avaliação',
      message: `Remover a avaliação de ${rev.rating}★ feita por ${rev.reviewerName || 'Gestão'}?`,
      confirmText: 'Remover',
      cancelText: 'Cancelar',
      variant: 'danger',
    });
    if (!ok) return;
    const res = await apiDeleteFreelancerReview(rev.id);
    if (res && res.success) {
      await loadFreelancers();
    }
  };

  const handleImportFromMissions = async () => {
    if (unimportedFromMissions.length === 0) return;
    const ok = await confirmDialog({
      title: 'Importar Freelancers das Missões',
      message: `Foram encontrados ${unimportedFromMissions.length} freelancer(s)/convidado(s) nas missões anteriores que ainda não estão no banco:\n\n${unimportedFromMissions
        .slice(0, 8)
        .map((u) => `• ${u.name}`)
        .join('\n')}${unimportedFromMissions.length > 8 ? `\n... e mais ${unimportedFromMissions.length - 8}` : ''}\n\nDeseja importá-los agora?`,
      confirmText: 'Importar Agora',
      cancelText: 'Cancelar',
      variant: 'primary',
    });
    if (!ok) return;
    setIsImporting(true);
    try {
      const res = await apiImportFreelancersBatch(unimportedFromMissions);
      if (res && res.success) {
        await loadFreelancers();
        await alertDialog({
          title: 'Importação Concluída!',
          message: res.message || 'Freelancers importados com sucesso.',
          variant: 'success',
        });
      }
    } finally {
      setIsImporting(false);
    }
  };

  return (
    <div className="modal-overlay fr-db-overlay">
      <div className="fr-db-modal" onClick={(e) => e.stopPropagation()}>
        {/* Cabeçalho */}
        <div className="fr-db-header">
          <div className="fr-db-title-wrap">
            <div className="fr-db-icon-badge">
              <Award size={20} />
            </div>
            <div>
              <span className="fr-db-eyebrow">ACESSO GESTÃO &amp; DIRETORIA • TABELA DE SERVIÇOS</span>
              <h2>Banco de Dados &amp; Ranking de Freelancers</h2>
              <p>
                Cadastre fotos, especialidades, acompanhe missões realizadas e avalie de 1 a 5 estrelas os melhores e piores profissionais.
              </p>
            </div>
          </div>

          <div className="fr-db-header-actions">
            {unimportedFromMissions.length > 0 && (
              <button
                type="button"
                className="fr-btn-import"
                disabled={isImporting}
                onClick={handleImportFromMissions}
                title="Importar automaticamente freelancers que já participaram de missões anteriores"
              >
                <Download size={15} />
                <span>
                  {isImporting
                    ? 'Importando...'
                    : `Importar das Missões (${unimportedFromMissions.length})`}
                </span>
              </button>
            )}
            <button type="button" className="fr-btn-primary" onClick={openNewForm}>
              <Plus size={15} />
              <span>Novo Freelancer</span>
            </button>
            <button type="button" className="fr-btn-close" onClick={onClose} title="Fechar">
              <X size={18} />
            </button>
          </div>
        </div>

        {/* KPIs */}
        <div className="fr-kpi-grid">
          <div className="fr-kpi is-cyan">
            <span>Cadastrados</span>
            <strong>{kpis.total}</strong>
            <small>Profissionais no banco</small>
          </div>
          <div className="fr-kpi is-gold">
            <span>Média Geral</span>
            <strong>{kpis.avgAll > 0 ? `${kpis.avgAll.toFixed(1)} ★` : '—'}</strong>
            <small>Avaliação da equipe</small>
          </div>
          <div className="fr-kpi is-emerald">
            <span>Melhores (4–5★)</span>
            <strong>{kpis.topCount}</strong>
            <small>Altamente recomendados</small>
          </div>
          <div className="fr-kpi is-rose">
            <span>Atenção (1–2★)</span>
            <strong>{kpis.lowCount}</strong>
            <small>Avaliação baixa / alerta</small>
          </div>
          <div className="fr-kpi is-violet">
            <span>Participações</span>
            <strong>{kpis.totalMissions}</strong>
            <small>Missões realizadas</small>
          </div>
        </div>

        {/* Filtros & Ordenação */}
        <div className="fr-toolbar">
          <div className="fr-search-wrap">
            <Search size={15} />
            <input
              type="text"
              placeholder="Buscar freelancer por nome, especialidade ou telefone..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button type="button" className="fr-clear-btn" onClick={() => setSearch('')}>
                <X size={13} />
              </button>
            )}
          </div>

          <select
            className="fr-select"
            value={specialtyFilter}
            onChange={(e) => setSpecialtyFilter(e.target.value)}
          >
            <option value="ALL">Especialidade: Todas</option>
            {allSpecialtiesInDb.map((sp) => (
              <option key={sp} value={sp}>
                {sp}
              </option>
            ))}
          </select>

          <select
            className="fr-select"
            value={ratingFilter}
            onChange={(e) => setRatingFilter(e.target.value)}
          >
            <option value="ALL">Estrelas: Todas</option>
            <option value="TOP">⭐ Melhores (4★ a 5★)</option>
            <option value="MID">⭐ Regulares (3★)</option>
            <option value="LOW">⚠️ Piores / Atenção (1★ a 2★)</option>
            <option value="UNRATED">Sem Avaliação</option>
          </select>

          <select
            className="fr-select is-sort"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
          >
            <option value="rating_desc">🏆 Ordenar: Melhores Primeiro (5★ → 1★)</option>
            <option value="rating_asc">⚠️ Ordenar: Piores Primeiro (1★ → 5★)</option>
            <option value="missions_desc">🎬 Ordenar: Mais Missões</option>
            <option value="name_asc">🔤 Ordenar: A → Z</option>
          </select>
        </div>

        {/* Corpo / Grade de Freelancers */}
        <div className="fr-db-body">
          {isLoading ? (
            <div className="fr-empty-state">Carregando banco de dados de freelancers...</div>
          ) : filteredFreelancers.length === 0 ? (
            <div className="fr-empty-state">
              <Users size={42} style={{ opacity: 0.4 }} />
              <h4>Nenhum freelancer encontrado</h4>
              <p>
                {freelancers.length === 0
                  ? 'Cadastre seus freelancers ou clique em "Importar das Missões" acima para montar o ranking.'
                  : 'Ajuste os filtros de busca, especialidade ou estrelas.'}
              </p>
              <button type="button" className="fr-btn-primary" onClick={openNewForm}>
                <Plus size={15} /> Cadastrar Primeiro Freelancer
              </button>
            </div>
          ) : (
            <>
              <div className="fr-cards-grid">
                {pagination.paginatedItems.map((fr, idx) => {
                  const rankTier =
                    fr.reviewsCount === 0
                      ? 'unrated'
                      : Number(fr.avgRating) >= 4
                        ? 'top'
                        : Number(fr.avgRating) <= 2.5
                          ? 'low'
                          : 'mid';

                  return (
                    <article key={fr.id} className={`fr-card tier-${rankTier}`}>
                      <div className="fr-card-head">
                        <div className="fr-avatar-wrap">
                          {fr.photoUrl ? (
                            <img src={fr.photoUrl} alt={fr.name} className="fr-avatar-img" />
                          ) : (
                            <span className="fr-avatar-fallback">
                              {(fr.name || 'FR').slice(0, 2).toUpperCase()}
                            </span>
                          )}
                          {sortBy === 'rating_desc' && pagination.page === 1 && idx < 3 && fr.reviewsCount > 0 && (
                            <span className={`fr-rank-medal medal-${idx + 1}`}>#{idx + 1}</span>
                          )}
                        </div>

                        <div className="fr-card-ident">
                          <div className="fr-card-name-row">
                            <strong title={fr.name}>{fr.name}</strong>
                            {rankTier === 'top' && (
                              <span className="fr-tier-pill is-top">🏆 Top</span>
                            )}
                            {rankTier === 'low' && (
                              <span className="fr-tier-pill is-low">⚠️ Atenção</span>
                            )}
                          </div>

                          <div className="fr-rating-line">
                            <StarRow value={fr.avgRating} size={14} />
                            <span className="fr-rating-num">
                              {fr.reviewsCount > 0
                                ? `${Number(fr.avgRating).toFixed(1)} (${fr.reviewsCount} aval.)`
                                : 'Sem avaliações'}
                            </span>
                          </div>

                          {fr.phone && (
                            <span className="fr-contact-sub">
                              <Phone size={11} /> {fr.phone}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Especialidades */}
                      <div className="fr-specs-row">
                        {(fr.specialties || []).length > 0 ? (
                          fr.specialties.map((sp) => (
                            <span key={sp} className="fr-spec-pill">
                              {sp}
                            </span>
                          ))
                        ) : (
                          <span className="fr-spec-empty">Sem especialidade cadastrada</span>
                        )}
                      </div>

                      {/* Resumo de Missões & Diária */}
                      <div className="fr-meta-strip">
                        <span>
                          <Film size={12} /> <strong>{fr.missionsCount}</strong>{' '}
                          {fr.missionsCount === 1 ? 'missão' : 'missões'}
                        </span>
                        {fr.dailyRate > 0 && (
                          <span>
                            <CreditCard size={12} /> Base: <strong>{formatBRL(fr.dailyRate)}</strong>
                          </span>
                        )}
                      </div>

                      {fr.reviews?.[0]?.comment && (
                        <div className="fr-last-comment" title={fr.reviews[0].comment}>
                          <MessageSquare size={11} /> “{fr.reviews[0].comment}”
                        </div>
                      )}

                      {/* Ações */}
                      <div className="fr-card-actions">
                        <button
                          type="button"
                          className="fr-act-btn is-rate"
                          onClick={() => openReviewModal(fr)}
                        >
                          <Star size={13} /> Avaliar
                        </button>
                        <button
                          type="button"
                          className="fr-act-btn is-detail"
                          onClick={() => setDetailFreelancerId(fr.id)}
                        >
                          <Film size={13} /> Missões ({fr.missionsCount})
                        </button>
                        <button
                          type="button"
                          className="fr-act-icon"
                          onClick={() => openEditForm(fr)}
                          title="Editar cadastro e foto"
                        >
                          <Edit3 size={14} />
                        </button>
                        <button
                          type="button"
                          className="fr-act-icon is-danger"
                          onClick={() => handleDeleteFreelancer(fr)}
                          title="Remover freelancer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>

              <PaginationBar
                page={pagination.page}
                totalPages={pagination.totalPages}
                totalItems={pagination.totalItems}
                pageSize={pagination.pageSize}
                startIndex={pagination.startIndex}
                endIndex={pagination.endIndex}
                onPageChange={pagination.setPage}
                onPageSizeChange={pagination.setPageSize}
                itemLabel="freelancers"
              />
            </>
          )}
        </div>
      </div>

      {/* ================================================================== */}
      {/* SUBMODAL 1: CADASTRAR / EDITAR FREELANCER (COM FOTO & ESPECIALIDADES) */}
      {/* ================================================================== */}
      {formModal && (
        <div className="modal-overlay fr-submodal-overlay">
          <div className="fr-submodal" onClick={(e) => e.stopPropagation()}>
            <div className="fr-sub-header">
              <h3>{formModal.isNew ? 'Cadastrar Novo Freelancer' : `Editar — ${formModal.data.name}`}</h3>
              <button type="button" className="fr-btn-close" onClick={() => setFormModal(null)}>
                <X size={17} />
              </button>
            </div>

            <form onSubmit={handleSaveFreelancerForm} className="fr-sub-body">
              {/* Upload de Foto de Perfil */}
              <div className="fr-photo-upload-row">
                <div className="fr-photo-preview">
                  {formModal.data.photoUrl ? (
                    <img src={formModal.data.photoUrl} alt="Foto de perfil" />
                  ) : (
                    <Camera size={26} />
                  )}
                </div>
                <div className="fr-photo-controls">
                  <strong>Foto de Perfil do Freelancer</strong>
                  <span>Envie uma foto nítida para identificação rápida na escala e no ranking.</span>
                  <div className="fr-photo-btns">
                    <input
                      ref={photoInputRef}
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={handlePhotoFileChange}
                    />
                    <button
                      type="button"
                      className="fr-btn-secondary"
                      onClick={() => photoInputRef.current?.click()}
                    >
                      <Upload size={13} /> Enviar Foto
                    </button>
                    {formModal.data.photoUrl && (
                      <button
                        type="button"
                        className="fr-btn-ghost-danger"
                        onClick={() =>
                          setFormModal((p) => (p ? { ...p, data: { ...p.data, photoUrl: '' } } : p))
                        }
                      >
                        Remover Foto
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="fr-form-grid-2">
                <div className="fr-field">
                  <label>Nome Completo *</label>
                  <input
                    type="text"
                    required
                    value={formModal.data.name}
                    onChange={(e) =>
                      setFormModal((p) => ({ ...p, data: { ...p.data, name: e.target.value } }))
                    }
                    placeholder="Ex: Carlos Silva"
                  />
                </div>
                <div className="fr-field">
                  <label>Telefone / WhatsApp</label>
                  <input
                    type="text"
                    value={formModal.data.phone}
                    onChange={(e) =>
                      setFormModal((p) => ({
                        ...p,
                        data: { ...p.data, phone: formatPhoneBR(e.target.value) },
                      }))
                    }
                    placeholder="(95) 99999-9999"
                  />
                </div>
                <div className="fr-field">
                  <label>Chave PIX</label>
                  <input
                    type="text"
                    value={formModal.data.pixKey}
                    onChange={(e) =>
                      setFormModal((p) => ({ ...p, data: { ...p.data, pixKey: e.target.value } }))
                    }
                    placeholder="CPF, telefone, e-mail ou aleatória"
                  />
                </div>
                <div className="fr-field">
                  <label>Cachê / Diária Base (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    value={formModal.data.dailyRate}
                    onChange={(e) =>
                      setFormModal((p) => ({
                        ...p,
                        data: { ...p.data, dailyRate: e.target.value },
                      }))
                    }
                    placeholder="0,00"
                  />
                </div>
              </div>

              <div className="fr-field">
                <label>E-mail (Opcional)</label>
                <input
                  type="email"
                  value={formModal.data.email}
                  onChange={(e) =>
                    setFormModal((p) => ({ ...p, data: { ...p.data, email: e.target.value } }))
                  }
                  placeholder="freelancer@email.com"
                />
              </div>

              {/* Especialidades */}
              <div className="fr-field">
                <label>Especialidades (clique para marcar)</label>
                <div className="fr-specs-picker">
                  {allSpecialtiesInDb.map((sp) => {
                    const active = (formModal.data.specialties || []).includes(sp);
                    return (
                      <button
                        key={sp}
                        type="button"
                        className={`fr-spec-toggle ${active ? 'is-selected' : ''}`}
                        onClick={() => toggleSpecialtyInForm(sp)}
                      >
                        {active && <Check size={12} />} {sp}
                      </button>
                    );
                  })}
                </div>
                <div className="fr-custom-spec-row">
                  <input
                    type="text"
                    value={customSpecialty}
                    onChange={(e) => setCustomSpecialty(e.target.value)}
                    placeholder="Adicionar outra especialidade..."
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleAddCustomSpecialty();
                      }
                    }}
                  />
                  <button
                    type="button"
                    className="fr-btn-secondary"
                    onClick={handleAddCustomSpecialty}
                  >
                    <Plus size={13} /> Incluir
                  </button>
                </div>
              </div>

              <div className="fr-field">
                <label>Observações Internas (Equipamento próprio, disponibilidade, etc.)</label>
                <textarea
                  rows={2}
                  value={formModal.data.notes}
                  onChange={(e) =>
                    setFormModal((p) => ({ ...p, data: { ...p.data, notes: e.target.value } }))
                  }
                  placeholder="Ex: Possui câmera Sony FX3 + lente 24-70mm; pontual..."
                />
              </div>

              <div className="fr-sub-footer">
                <button
                  type="button"
                  className="fr-btn-cancel"
                  onClick={() => setFormModal(null)}
                >
                  Cancelar
                </button>
                <button type="submit" className="fr-btn-primary" disabled={isSavingForm}>
                  <Check size={15} /> {isSavingForm ? 'Salvando...' : 'Salvar Freelancer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* SUBMODAL 2: AVALIAR FREELANCER (1 A 5 ESTRELAS)                    */}
      {/* ================================================================== */}
      {reviewModal && (
        <div className="modal-overlay fr-submodal-overlay">
          <div className="fr-submodal fr-submodal-sm" onClick={(e) => e.stopPropagation()}>
            <div className="fr-sub-header">
              <h3>Avaliar Freelancer — {reviewModal.freelancer.name}</h3>
              <button type="button" className="fr-btn-close" onClick={() => setReviewModal(null)}>
                <X size={17} />
              </button>
            </div>

            <form onSubmit={handleSaveReview} className="fr-sub-body">
              <div className="fr-star-picker-box">
                <span>Selecione a nota (1 a 5 estrelas):</span>
                <div className="fr-star-picker-row">
                  {[1, 2, 3, 4, 5].map((n) => (
                    <button
                      key={n}
                      type="button"
                      className={`fr-star-pick-btn ${n <= reviewModal.rating ? 'is-on' : ''}`}
                      onClick={() => setReviewModal((p) => ({ ...p, rating: n }))}
                      title={RATING_LABELS[n]}
                    >
                      <Star
                        size={30}
                        fill={n <= reviewModal.rating ? '#fbbf24' : 'none'}
                      />
                    </button>
                  ))}
                </div>
                <strong className={`fr-rating-caption level-${reviewModal.rating}`}>
                  {RATING_LABELS[reviewModal.rating]}
                </strong>
              </div>

              <div className="fr-field">
                <label>Vincular à Missão (Opcional)</label>
                <select
                  value={reviewModal.missionId}
                  onChange={(e) =>
                    setReviewModal((p) => ({ ...p, missionId: e.target.value }))
                  }
                >
                  <option value="">Avaliação geral (sem missão específica)</option>
                  {(reviewModal.freelancer.missionsList || []).map((h) => (
                    <option key={h.mission.id} value={h.mission.id}>
                      #{h.code} — {h.mission.description} ({formatDateBR(h.mission.date)})
                    </option>
                  ))}
                </select>
              </div>

              <div className="fr-field">
                <label>Comentário / Feedback Interno</label>
                <textarea
                  rows={3}
                  value={reviewModal.comment}
                  onChange={(e) =>
                    setReviewModal((p) => ({ ...p, comment: e.target.value }))
                  }
                  placeholder="Ex: Muito pontual, entrega excelente qualidade, ótimo trato com o cliente..."
                />
              </div>

              <div className="fr-sub-footer">
                <button
                  type="button"
                  className="fr-btn-cancel"
                  onClick={() => setReviewModal(null)}
                >
                  Cancelar
                </button>
                <button type="submit" className="fr-btn-primary" disabled={isSavingReview}>
                  <Star size={14} /> {isSavingReview ? 'Salvando...' : 'Salvar Avaliação'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ================================================================== */}
      {/* SUBMODAL 3: DETALHE DO FREELANCER — MISSÕES & HISTÓRICO DE NOTAS   */}
      {/* ================================================================== */}
      {detailFreelancer && (
        <div className="modal-overlay fr-submodal-overlay">
          <div className="fr-submodal fr-submodal-lg" onClick={(e) => e.stopPropagation()}>
            <div className="fr-sub-header">
              <div className="fr-detail-head-profile">
                {detailFreelancer.photoUrl ? (
                  <img
                    src={detailFreelancer.photoUrl}
                    alt={detailFreelancer.name}
                    className="fr-detail-avatar"
                  />
                ) : (
                  <span className="fr-detail-avatar-ph">
                    {(detailFreelancer.name || 'FR').slice(0, 2).toUpperCase()}
                  </span>
                )}
                <div>
                  <h3>{detailFreelancer.name}</h3>
                  <div className="fr-rating-line">
                    <StarRow value={detailFreelancer.avgRating} size={15} />
                    <span>
                      {detailFreelancer.reviewsCount > 0
                        ? `${Number(detailFreelancer.avgRating).toFixed(1)} de 5 (${detailFreelancer.reviewsCount} avaliações)`
                        : 'Ainda sem avaliações'}
                    </span>
                  </div>
                </div>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  className="fr-btn-primary"
                  onClick={() => openReviewModal(detailFreelancer)}
                >
                  <Star size={14} /> Nova Avaliação
                </button>
                <button
                  type="button"
                  className="fr-btn-close"
                  onClick={() => setDetailFreelancerId(null)}
                >
                  <X size={17} />
                </button>
              </div>
            </div>

            <div className="fr-sub-body">
              {/* Informações Rápidas */}
              <div className="fr-detail-info-bar">
                {detailFreelancer.phone && (
                  <span>
                    <Phone size={13} /> {detailFreelancer.phone}
                  </span>
                )}
                {detailFreelancer.email && (
                  <span>
                    <Mail size={13} /> {detailFreelancer.email}
                  </span>
                )}
                {detailFreelancer.pixKey && (
                  <span>
                    <CreditCard size={13} /> PIX: <strong>{detailFreelancer.pixKey}</strong>
                  </span>
                )}
                {detailFreelancer.dailyRate > 0 && (
                  <span>
                    <Sparkles size={13} /> Diária base: <strong>{formatBRL(detailFreelancer.dailyRate)}</strong>
                  </span>
                )}
              </div>

              {detailFreelancer.notes && (
                <div className="fr-detail-notes">📝 {detailFreelancer.notes}</div>
              )}

              {/* Missões que Participou */}
              <div className="fr-detail-section">
                <h4>
                  <Film size={15} /> Missões que Participou ({detailFreelancer.missionsCount})
                </h4>
                {detailFreelancer.missionsList.length === 0 ? (
                  <div className="fr-empty-mini">
                    Nenhuma missão registrada com este freelancer ainda. Ao escalá-lo em "Nova Missão", ela aparecerá aqui automaticamente.
                  </div>
                ) : (
                  <div className="fr-missions-list">
                    {detailFreelancer.missionsList.map((hit) => (
                      <div key={hit.mission.id} className="fr-mission-row">
                        <div className="fr-mission-info">
                          <div className="fr-mission-top">
                            <span className="fr-mission-code">#{hit.code}</span>
                            <strong>{hit.mission.description || 'Missão'}</strong>
                          </div>
                          <div className="fr-mission-meta">
                            <span>
                              <Calendar size={11} /> {formatDateBR(hit.mission.date)}
                            </span>
                            {hit.mission.locationName && (
                              <span>
                                <MapPin size={11} /> {hit.mission.locationName}
                              </span>
                            )}
                            {hit.roles.length > 0 && (
                              <span className="fr-role-chip">{hit.roles.join(' • ')}</span>
                            )}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="fr-act-btn is-rate"
                          onClick={() => openReviewModal(detailFreelancer, hit)}
                        >
                          <Star size={12} /> Avaliar Missão
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Histórico de Avaliações */}
              <div className="fr-detail-section">
                <h4>
                  <Star size={15} /> Histórico de Avaliações ({detailFreelancer.reviewsCount})
                </h4>
                {(detailFreelancer.reviews || []).length === 0 ? (
                  <div className="fr-empty-mini">Nenhuma avaliação registrada ainda.</div>
                ) : (
                  <div className="fr-reviews-list">
                    {detailFreelancer.reviews.map((rev) => (
                      <div key={rev.id} className="fr-review-row">
                        <div className="fr-review-left">
                          <div className="fr-review-top">
                            <StarRow value={rev.rating} size={13} />
                            <strong>{rev.rating}.0</strong>
                            {rev.missionCode && (
                              <span className="fr-mission-code">
                                #{rev.missionCode} {rev.missionTitle ? `• ${rev.missionTitle}` : ''}
                              </span>
                            )}
                          </div>
                          {rev.comment && <p className="fr-review-comment">{rev.comment}</p>}
                          <small className="fr-review-meta">
                            Avaliado por <strong>{rev.reviewerName || 'Gestão'}</strong> •{' '}
                            {formatDateBR(rev.createdAt)}
                          </small>
                        </div>
                        <button
                          type="button"
                          className="fr-act-icon is-danger"
                          onClick={() => handleDeleteReview(rev)}
                          title="Excluir avaliação"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
