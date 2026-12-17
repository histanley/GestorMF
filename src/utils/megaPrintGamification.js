// ==============================================================================
// SISTEMA DE GAMIFICAÇÃO INDEPENDENTE — MEGA PRINT COMUNICAÇÃO VISUAL
// Escala CMYK (0 a 10.000 XP), 10 Patentes Gráficas, 4 Trilhas CMYK,
// 12 Especialidades Oficiais da Gráfica, 16 Conquistas Desbloqueáveis,
// Desafios da Oficina, Filtro Temporal e Ranking da Equipe Mega Print.
// ==============================================================================

import { isMemberTotemInMission, isMemberPlataforma360InMission, isMissionEligibleForPayout } from './workHours.js';

export const MP_MAX_CAREER_XP = 10000;

export const MP_CAREER_TIERS = [
  {
    level: 1,
    min: 0,
    max: 250,
    title: 'Aprendiz de Plotter',
    color: '#00AEEF', // Ciano CMYK
    icon: '🌱',
    insigniaClass: 'mp-insignia-1',
    badgeLabel: 'Nível 1 • Integração Gráfica',
    description:
      'Início da jornada na Mega Print. Fase de ambientação com mídias, medidas em m², fechamento de arquivos e organização da fila de produção.',
    skillsDemonstrated: 'Cuidado com insumos, conferência de medidas e agilidade no atendimento.',
    overcomeMessage:
      'Você superou com êxito a fase de ambientação gráfica! Provou precisão nas medidas, zelo pelos materiais e rápida adaptação à esteira da Mega Print.'
  },
  {
    level: 2,
    min: 250,
    max: 600,
    title: 'Arte-Finalista Júnior',
    color: '#38bdf8',
    icon: '🎨',
    insigniaClass: 'mp-insignia-2',
    badgeLabel: 'Nível 2 • Pré-Impressão & Orçamentos',
    description:
      'Domínio inicial de gabaritos, criação de orçamentos comerciais e preparo técnico de artes sem erros de margem ou sangria.',
    skillsDemonstrated: 'Fechamento correto em PDF/CDR, orçamentos rápidos e anexo preciso de artes.',
    overcomeMessage:
      'Você superou o estágio de Arte-Finalista Júnior! Conquistou autonomia na elaboração de propostas e preparo técnico de arquivos para impressão.'
  },
  {
    level: 3,
    min: 600,
    max: 1200,
    title: 'Operador de Impressão',
    color: '#EC008C', // Magenta CMYK
    icon: '🖨️',
    insigniaClass: 'mp-insignia-3',
    badgeLabel: 'Nível 3 • Ritmo de Máquina',
    description:
      'Firmeza técnica nas impressoras digitais e plotters de recorte. Controle apurado de perfis CMYK e zero desperdício de lona ou vinil.',
    skillsDemonstrated: 'Fidelidade de cores CMYK, produtividade contínua e zelo pelas cabeças de impressão.',
    overcomeMessage:
      'Patente de Operador de Impressão superada com louvor! Você provou ritmo constante de máquina e fidelidade visual em cada tiragem.'
  },
  {
    level: 4,
    min: 1200,
    max: 2000,
    title: 'Especialista em Acabamento',
    color: '#f97316', // Laranja Mega Print
    icon: '✂️',
    insigniaClass: 'mp-insignia-4',
    badgeLabel: 'Nível 4 • Refile, Ilhós & Solda',
    description:
      'Acabamento fino e polivalência. Domina laminação, aplicação de adesivos, bainha, ilhós e entrega impecável no balcão ou instalação.',
    skillsDemonstrated: 'Refile milimétrico, zero refação, entrega pontual e atendimento consultivo.',
    overcomeMessage:
      'Patente de Especialista em Acabamento superada com mérito! Você se consolidou como profissional completo da pré-impressão à entrega final.'
  },
  {
    level: 5,
    min: 2000,
    max: 3200,
    title: 'Mestre da Metragem',
    color: '#eab308', // Amarelo CMYK
    icon: '📐',
    insigniaClass: 'mp-insignia-5',
    badgeLabel: 'Nível 5 • Grandes Formatos & Volume',
    description:
      'Alta capacidade de entrega em grandes metragens (m²), lonas para fachadas, adesivos perfurados e projetos corporativos complexos.',
    skillsDemonstrated: 'Gestão de grandes formatos, cálculo preciso de insumos e velocidade de giro.',
    overcomeMessage:
      'Você dominou a escala de Grandes Formatos! Sua produtividade em m² e controle técnico elevam o faturamento e a capacidade da gráfica.'
  },
  {
    level: 6,
    min: 3200,
    max: 4600,
    title: 'Diretor de Arte CMYK',
    color: '#a855f7',
    icon: '🔮',
    insigniaClass: 'mp-insignia-6',
    badgeLabel: 'Nível 6 • Elite Visual & Técnica',
    description:
      'Referência estética e produtiva da gráfica. Resolve demandas urgentes sob pressão e garante padrão visual premium em cada peça.',
    skillsDemonstrated: 'Composição visual de alto impacto, resolução técnica e apoio aos colegas.',
    overcomeMessage:
      'Você alcançou e superou a elite visual da Mega Print! Tornou-se referência de qualidade estética e agilidade sob pressão.'
  },
  {
    level: 7,
    min: 4600,
    max: 6200,
    title: 'Estrategista Comercial',
    color: '#f43f5e',
    icon: '🚀',
    insigniaClass: 'mp-insignia-7',
    badgeLabel: 'Nível 7 • Conversão & Negócios',
    description:
      'Alta taxa de aprovação de propostas comerciais. Converte orçamentos em vendas recorrentes com precisão na precificação e prazos.',
    skillsDemonstrated: 'Negociação consultiva, fechamento de grandes contas e fidelização de clientes.',
    overcomeMessage:
      'Patente Estratégica superada! Seu poder de conversão comercial e gestão de contas transforma oportunidades em vendas sólidas.'
  },
  {
    level: 8,
    min: 6200,
    max: 7800,
    title: 'Guardião da Qualidade',
    color: '#10b981',
    icon: '🛡️',
    insigniaClass: 'mp-insignia-8',
    badgeLabel: 'Nível 8 • Pilar da Mega Print',
    description:
      'Confiabilidade máxima da liderança. Coordena entregas estratégicas, garante padrão de excelência e mantém a esteira fluida.',
    skillsDemonstrated: 'Visão completa da gráfica, liderança prática e excelência constante.',
    overcomeMessage:
      'Você se consagrou como Guardião da Qualidade! Um pilar de confiança da Mega Print com entregas rigorosas e visão 360° da produção.'
  },
  {
    level: 9,
    min: 7800,
    max: 9500,
    title: 'Grão-Mestre da Gráfica',
    color: '#fbbf24',
    icon: '👑',
    insigniaClass: 'mp-insignia-9',
    badgeLabel: 'Nível 9 • Maestria Completa',
    description:
      'Domínio total da cadeia gráfica: atendimento, orçamento, arte-final, impressão digital, acabamento e expedição sem falhas.',
    skillsDemonstrated: 'Maestria técnica e comercial, inovação em materiais e prestígio na equipe.',
    overcomeMessage:
      'Maestria absoluta comprovada! Você domina cada engrenagem da comunicação visual com prestígio e liderança exemplar.'
  },
  {
    level: 10,
    min: 9500,
    max: 1000000,
    title: 'Lenda CMYK Mega Print',
    color: '#34d399',
    icon: '🏆',
    insigniaClass: 'mp-insignia-10',
    badgeLabel: 'Nível 10 • Hall da Fama Mega Print',
    description:
      'O topo absoluto da Mega Print Comunicação Visual. Centenas de produções entregues, milhares de metros impressos e respeito unânime.',
    skillsDemonstrated: 'Legado permanente, excelência inquestionável e consagração máxima.',
    overcomeMessage:
      'Consagração definitiva no Hall da Fama da Mega Print Comunicação Visual!'
  }
];

export const MP_XP_WEIGHTS = {
  quoteCreated: 25,       // Por orçamento elaborado pelo colaborador
  quoteApproved: 50,      // Por venda aprovada / fechada pelo colaborador
  saleArtAttached: 15,    // Por pedido com arte anexada na linha de produção
  saleDelivered: 35,      // Por pedido entregue com êxito
  teamProductionShare: 10,// Participação produtiva em OS da gráfica entregue
  perM2Produced: 3,       // +3 XP por m² impresso/produzido
  highTicketBonus: 30,    // Pedido acima de R$ 1.000,00
  cmykComboBonus: 25      // Bônus por atuação completa (Orçamento + Arte + Entrega)
};

export const MP_TRACKS = [
  {
    id: 'cyan',
    key: 'C',
    name: 'Ciano • Pré-Impressão & Arte',
    shortName: 'Pré-Impressão & Arte',
    color: '#00AEEF',
    icon: '🎨',
    desc: 'Anexo de artes, conferência técnica e preparação para máquina'
  },
  {
    id: 'magenta',
    key: 'M',
    name: 'Magenta • Comercial & Vendas',
    shortName: 'Comercial & Orçamentos',
    color: '#EC008C',
    icon: '📄',
    desc: 'Orçamentos elaborados, negociação e conversão em vendas'
  },
  {
    id: 'yellow',
    key: 'Y',
    name: 'Amarelo • Impressão & Metragem',
    shortName: 'Impressão & m²',
    color: '#EAB308',
    icon: '🖨️',
    desc: 'Execução em máquina e volume total em metros quadrados (m²)'
  },
  {
    id: 'key',
    key: 'K',
    name: 'Preto (Key) • Acabamento & Entrega',
    shortName: 'Acabamento & Entrega',
    color: '#10b981',
    icon: '📦',
    desc: 'Refile, ilhós, conferência final e expedição ao cliente'
  }
];

// 12 Especialidades Oficiais da Mega Print (equivalente às 12 funções operacionais)
export const MP_OFFICIAL_SPECIALTIES = [
  {
    id: 'orcamentista',
    name: 'Orçamentista Comercial',
    icon: '📄',
    color: '#EC008C',
    xpRate: 25,
    rateLabel: '25 XP/orç.',
    desc: 'Elaboração de propostas comerciais e cotações de materiais gráficos'
  },
  {
    id: 'fechamento',
    name: 'Conversão & Fechamento',
    icon: '🤝',
    color: '#f97316',
    xpRate: 50,
    rateLabel: '50 XP/venda',
    desc: 'Aprovação de propostas e entrada de novos pedidos comerciais'
  },
  {
    id: 'grande_formato',
    name: 'Impressão Grande Formato',
    icon: '🖨️',
    color: '#00AEEF',
    xpRate: 20,
    rateLabel: '20 XP/OS m²',
    desc: 'Plotagem e impressão digital em lonas, vinis e adesivos por m²'
  },
  {
    id: 'comunicacao_visual',
    name: 'Comunicação Visual & ACM',
    icon: '🏗️',
    color: '#f59e0b',
    xpRate: 30,
    rateLabel: '30 XP/OS',
    desc: 'Placas em ACM, letra caixa, totens, fachadas e envelopamento'
  },
  {
    id: 'arte_final',
    name: 'Arte Final & Pré-Impressão',
    icon: '🎨',
    color: '#38bdf8',
    xpRate: 15,
    rateLabel: '15 XP/arte',
    desc: 'Conferência técnica, fechamento de arquivo e anexo de arte na OS'
  },
  {
    id: 'acabamento',
    name: 'Acabamento & Refile',
    icon: '✂️',
    color: '#a855f7',
    xpRate: 18,
    rateLabel: '18 XP/OS',
    desc: 'Refile, laminação, ilhós, solda de lona, recorte e aplicação'
  },
  {
    id: 'grafica_rapida',
    name: 'Gráfica Rápida & Brindes',
    icon: '🎁',
    color: '#f43f5e',
    xpRate: 15,
    rateLabel: '15 XP/OS',
    desc: 'Cartões de visita, panfletos, rótulos, canecas e personalizados'
  },
  {
    id: 'expedicao',
    name: 'Expedição & Balcão',
    icon: '🏷️',
    color: '#06b6d4',
    xpRate: 15,
    rateLabel: '15 XP/OS',
    desc: 'Conferência de saída e liberação de pedidos prontos para retirada'
  },
  {
    id: 'entrega_final',
    name: 'Entrega Concluída',
    icon: '📦',
    color: '#10b981',
    xpRate: 35,
    rateLabel: '35 XP/OS',
    desc: 'Finalização completa e entrega confirmada ao cliente'
  },
  {
    id: 'urgencia',
    name: 'Pronta Resposta & Urgência',
    icon: '⚡',
    color: '#fb923c',
    xpRate: 25,
    rateLabel: '25 XP/OS',
    desc: 'Execução ágil de ordens de alto ticket ou prazo imediato'
  },
  {
    id: 'fidelizacao',
    name: 'Atendimento & Clientes',
    icon: '🧲',
    color: '#22d3ee',
    xpRate: 12,
    rateLabel: '12 XP/cliente',
    desc: 'Carteira de clientes únicos atendidos com excelência'
  },
  {
    id: 'metragem',
    name: 'Volume em Metragem (m²)',
    icon: '📐',
    color: '#eab308',
    xpRate: 3,
    rateLabel: '3 XP/m²',
    desc: 'Metragem total produzida em impressões digitais e adesivos'
  }
];

// ==============================================================================
// FUNÇÕES / CARGOS OFICIAIS DOS COLABORADORES MEGA PRINT NO SISTEMA
// Integra o módulo de Equipes, Central ADM (Ranking) e Gamificação CMYK
// ==============================================================================

export const MP_COMPANY_ROLES = [
  'Orçamentista / Vendedor(a)',
  'Arte-Finalista / Pré-Impressão',
  'Operador(a) de Impressão / Plotter',
  'Especialista em Acabamento',
  'Instalador(a) / Comunicação Visual',
  'Atendimento & Balcão',
  'Expedição & Entregas',
];

export const MP_ROLE_ICONS_MAP = {
  'Orçamentista / Vendedor(a)': '📄',
  'Arte-Finalista / Pré-Impressão': '🎨',
  'Operador(a) de Impressão / Plotter': '🖨️',
  'Especialista em Acabamento': '✂️',
  'Instalador(a) / Comunicação Visual': '🏗️',
  'Atendimento & Balcão': '🤝',
  'Expedição & Entregas': '📦',
  'Designer Gráfico': '🎨',
  'Operador de Totem': '🖼️',
  'Operador de Plataforma 360º': '🔄',
  'Motorista / Produção': '🚗',
  'Assistente Geral': '🛠️',
  'Social Mídia': '📱',
};

export const MP_ROLE_COLORS_MAP = {
  'Orçamentista / Vendedor(a)': '#EC008C',
  'Arte-Finalista / Pré-Impressão': '#00AEEF',
  'Operador(a) de Impressão / Plotter': '#EAB308',
  'Especialista em Acabamento': '#a855f7',
  'Instalador(a) / Comunicação Visual': '#f97316',
  'Atendimento & Balcão': '#22d3ee',
  'Expedição & Entregas': '#10b981',
  'Designer Gráfico': '#38bdf8',
  'Operador de Totem': '#0ea5e9',
  'Operador de Plataforma 360º': '#d946ef',
  'Motorista / Produção': '#10b981',
  'Assistente Geral': '#64748b',
  'Social Mídia': '#a855f7',
};

export const MP_ROLE_TO_SPECIALTIES_MAP = {
  'Orçamentista / Vendedor(a)': ['orcamentista', 'fechamento', 'fidelizacao', 'urgencia'],
  'Arte-Finalista / Pré-Impressão': ['arte_final', 'grafica_rapida'],
  'Designer Gráfico': ['arte_final', 'comunicacao_visual', 'grafica_rapida'],
  'Operador(a) de Impressão / Plotter': ['grande_formato', 'metragem', 'grafica_rapida'],
  'Especialista em Acabamento': ['acabamento', 'grande_formato'],
  'Instalador(a) / Comunicação Visual': ['comunicacao_visual', 'acabamento', 'urgencia'],
  'Atendimento & Balcão': ['fidelizacao', 'expedicao', 'orcamentista'],
  'Expedição & Entregas': ['expedicao', 'entrega_final'],
  'Operador de Totem': ['comunicacao_visual', 'entrega_final'],
  'Operador de Plataforma 360º': ['comunicacao_visual', 'entrega_final'],
  'Motorista / Produção': ['entrega_final', 'expedicao'],
  'Assistente Geral': ['acabamento', 'expedicao'],
  'Social Mídia': ['arte_final', 'fidelizacao'],
};

export function isMegaPrintRole(roleName = '') {
  const clean = cleanName(roleName);
  if (!clean) return false;
  return (
    MP_COMPANY_ROLES.some((r) => cleanName(r) === clean) ||
    clean.includes('orcament') ||
    clean.includes('vendedor') ||
    clean.includes('arte') ||
    clean.includes('pre-impress') ||
    clean.includes('plotter') ||
    clean.includes('impress') ||
    clean.includes('acabament') ||
    clean.includes('refile') ||
    clean.includes('instalad') ||
    clean.includes('fachada') ||
    clean.includes('acm') ||
    clean.includes('atendiment') ||
    clean.includes('balcao') ||
    clean.includes('expedic') ||
    clean.includes('grafic')
  );
}

export function normalizeToMegaPrintRole(roleStr) {
  if (!roleStr) return 'Atendimento & Balcão';
  const clean = cleanName(roleStr);
  if (clean.includes('orcament') || clean.includes('vendedor') || clean.includes('comercial')) {
    return 'Orçamentista / Vendedor(a)';
  }
  if (clean.includes('arte-final') || clean.includes('arte final') || clean.includes('pre-impress')) {
    return 'Arte-Finalista / Pré-Impressão';
  }
  if (clean.includes('plotter') || clean.includes('impress')) {
    return 'Operador(a) de Impressão / Plotter';
  }
  if (clean.includes('acabament') || clean.includes('refile') || clean.includes('ilhos') || clean.includes('solda')) {
    return 'Especialista em Acabamento';
  }
  if (clean.includes('instalad') || clean.includes('fachada') || clean.includes('acm') || clean.includes('comunicacao visual')) {
    return 'Instalador(a) / Comunicação Visual';
  }
  if (clean.includes('atendiment') || clean.includes('balcao')) {
    return 'Atendimento & Balcão';
  }
  if (clean.includes('expedic') || clean.includes('entreg')) {
    return 'Expedição & Entregas';
  }
  if (clean.includes('design')) return 'Designer Gráfico';
  return String(roleStr).trim();
}

export function getMegaPrintRoleMeta(roleName = '') {
  const norm = normalizeToMegaPrintRole(roleName);
  return {
    name: String(roleName || norm).trim(),
    normalized: norm,
    icon: MP_ROLE_ICONS_MAP[roleName] || MP_ROLE_ICONS_MAP[norm] || '🖨️',
    color: MP_ROLE_COLORS_MAP[roleName] || MP_ROLE_COLORS_MAP[norm] || '#00AEEF',
    specialtyIds: getMegaPrintSpecialtiesForRole(roleName),
  };
}

export function getMegaPrintSpecialtiesForRole(roleName = '') {
  if (!roleName) return [];
  if (MP_ROLE_TO_SPECIALTIES_MAP[roleName]) {
    return MP_ROLE_TO_SPECIALTIES_MAP[roleName];
  }
  const norm = normalizeToMegaPrintRole(roleName);
  if (MP_ROLE_TO_SPECIALTIES_MAP[norm]) {
    return MP_ROLE_TO_SPECIALTIES_MAP[norm];
  }
  const clean = cleanName(roleName);
  const matched = new Set();
  if (clean.includes('orcam') || clean.includes('vend') || clean.includes('comerc')) {
    matched.add('orcamentista');
    matched.add('fechamento');
  }
  if (clean.includes('design') || clean.includes('arte') || clean.includes('criac')) {
    matched.add('arte_final');
  }
  if (clean.includes('plot') || clean.includes('impr') || clean.includes('maquina') || clean.includes('lona')) {
    matched.add('grande_formato');
    matched.add('metragem');
  }
  if (clean.includes('acab') || clean.includes('refile') || clean.includes('corte')) {
    matched.add('acabamento');
  }
  if (clean.includes('instal') || clean.includes('fachada') || clean.includes('acm') || clean.includes('adesiv')) {
    matched.add('comunicacao_visual');
  }
  if (clean.includes('atend') || clean.includes('client') || clean.includes('balc')) {
    matched.add('fidelizacao');
  }
  if (clean.includes('exped') || clean.includes('entreg') || clean.includes('motoboy') || clean.includes('motorista')) {
    matched.add('expedicao');
    matched.add('entrega_final');
  }
  return Array.from(matched);
}

export function getMegaPrintMemberRoles(member) {
  if (!member) {
    return { primaryRole: '', secondaryRoles: [], allRoles: [], linkedSpecialtyIds: [] };
  }
  const primaryRole = String(member.role || '').trim();
  const secondaryRoles = Array.isArray(member.secondaryRoles)
    ? member.secondaryRoles.map((r) => String(r || '').trim()).filter(Boolean)
    : [];
  const allRoles = Array.from(new Set([primaryRole, ...secondaryRoles].filter(Boolean)));
  const specSet = new Set();
  allRoles.forEach((r) => {
    getMegaPrintSpecialtiesForRole(r).forEach((sp) => specSet.add(sp));
  });
  return {
    primaryRole,
    secondaryRoles,
    allRoles,
    linkedSpecialtyIds: Array.from(specSet),
  };
}

function cleanName(val) {
  return String(val || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function namesMatch(a, b) {
  const na = cleanName(a);
  const nb = cleanName(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  const firstA = na.split(/\s+/)[0];
  const firstB = nb.split(/\s+/)[0];
  if (firstA.length >= 4 && firstA === firstB && (na.includes(nb) || nb.includes(na))) {
    return true;
  }
  return false;
}

function parseItems(raw) {
  if (Array.isArray(raw)) return raw;
  try {
    const p = JSON.parse(raw || '[]');
    return Array.isArray(p) ? p : [];
  } catch {
    return [];
  }
}

function calcItemsM2(itemsArr) {
  return itemsArr.reduce((acc, it) => {
    if (it.calc_type === 'm2') {
      const m2 = Number(it.m2) || Number(it.width) * Number(it.height) || 0;
      const qty = Number(it.quantity) || 1;
      return acc + m2 * qty;
    }
    return acc;
  }, 0);
}

function matchesPeriod(dateStr, periodFilter = 'all') {
  if (!periodFilter || periodFilter === 'all') return true;
  const clean = String(dateStr || '').slice(0, 10);
  if (!clean) return true;

  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = String(now.getMonth() + 1).padStart(2, '0');
  const currentYearMonth = `${currentYear}-${currentMonth}`;

  const pastDate = (days) => {
    const d = new Date();
    d.setDate(d.getDate() - days);
    return d.toISOString().slice(0, 10);
  };

  if (periodFilter === 'month') return clean.startsWith(currentYearMonth);
  if (periodFilter === '30days') return clean >= pastDate(30);
  if (periodFilter === '90days') return clean >= pastDate(90);
  if (periodFilter === 'year') return clean.startsWith(String(currentYear));
  return true;
}

/**
 * Filtra orçamentos e vendas da Mega Print por período temporal.
 */
export function filterMegaPrintDataByPeriod({ quotes = [], sales = [], items = [], clients = [] } = {}, periodFilter = 'all') {
  if (!periodFilter || periodFilter === 'all') {
    return { quotes, sales, items, clients };
  }
  return {
    quotes: (quotes || []).filter((q) => matchesPeriod(q.issue_date || q.created_at, periodFilter)),
    sales: (sales || []).filter((s) => matchesPeriod(s.sale_date || s.delivery_date || s.created_at, periodFilter)),
    items,
    clients
  };
}

/**
 * Calcula a progressão de nível CMYK a partir do score de XP.
 */
export function getMegaPrintCareerProgression(score = 0) {
  const s = Math.max(0, Math.round(Number(score) || 0));
  const currentTier =
    MP_CAREER_TIERS.find((t) => s >= t.min && s < t.max) || MP_CAREER_TIERS[MP_CAREER_TIERS.length - 1];
  const span = Math.max(1, currentTier.max - currentTier.min);
  const currentLevelXP = Math.max(0, s - currentTier.min);
  const isMaxTier = currentTier.level >= 10;
  const remainingForNext = isMaxTier ? 0 : Math.max(0, currentTier.max - s);
  const progressPercent = isMaxTier ? 100 : Math.min(100, Math.max(0, Math.round((currentLevelXP / span) * 100)));
  const overallPercent = Math.min(100, Math.max(0, Math.round((s / MP_MAX_CAREER_XP) * 100)));

  const tiers = MP_CAREER_TIERS.map((tier) => {
    let status = 'locked';
    if (tier.level < currentTier.level) status = 'completed';
    else if (tier.level === currentTier.level) status = 'current';
    return {
      ...tier,
      status,
      isCompleted: status === 'completed',
      isCurrent: status === 'current',
      isLocked: status === 'locked'
    };
  });

  const completedTiers = tiers.filter((t) => t.isCompleted);
  const nextTier = tiers.find((t) => t.level === currentTier.level + 1) || null;

  return {
    currentTier,
    level: currentTier.level,
    title: currentTier.title,
    color: currentTier.color,
    icon: currentTier.icon,
    insigniaClass: currentTier.insigniaClass,
    badgeLabel: currentTier.badgeLabel,
    description: currentTier.description,
    score: s,
    currentLevelXP,
    neededForNextLevel: span,
    remainingForNext,
    progressPercent,
    overallPercent,
    overallMaxXP: MP_MAX_CAREER_XP,
    tiers,
    completedTiers,
    nextTier
  };
}

function classifyOrderSpecialties(parsedItems = []) {
  let hasLargeFormat = false;
  let hasVisualComm = false;
  let hasQuickPrint = false;
  let hasFinishingDetail = false;

  parsedItems.forEach((it) => {
    const txt = cleanName(`${it.name || ''} ${it.category || ''} ${it.finishing || ''}`);
    if (it.calc_type === 'm2' || txt.includes('lona') || txt.includes('adesivo') || txt.includes('vinil') || txt.includes('banner') || txt.includes('perfurado')) {
      hasLargeFormat = true;
    }
    if (txt.includes('acm') || txt.includes('placa') || txt.includes('letra caixa') || txt.includes('totem') || txt.includes('fachada') || txt.includes('envelopamento') || txt.includes('pvc')) {
      hasVisualComm = true;
    }
    if (txt.includes('cartao') || txt.includes('panfleto') || txt.includes('rotulo') || txt.includes('caneca') || txt.includes('copo') || txt.includes('folha') || it.calc_type === 'unit') {
      hasQuickPrint = true;
    }
    if (String(it.finishing || '').trim() || txt.includes('refile') || txt.includes('ilhos') || txt.includes('bainha') || txt.includes('laminacao') || txt.includes('recorte')) {
      hasFinishingDetail = true;
    }
  });

  return { hasLargeFormat, hasVisualComm, hasQuickPrint, hasFinishingDetail };
}

/**
 * Calcula o perfil gamificado completo de um colaborador da Mega Print
 * utilizando os dados do módulo Mega Print (orçamentos, vendas, fila por operador, m²)
 * e as funções oficiais atribuídas ao colaborador.
 */
export function calculateMegaPrintProfile(member, { quotes = [], sales = [], items = [], clients = [], missions = [] } = {}) {
  const memberName = member?.name || 'Colaborador Mega Print';
  const memberIdStr = String(member?.id || member?.userId || '');
  const memberRolesInfo = getMegaPrintMemberRoles(member);

  // Orçamentos atribuídos ao colaborador
  const myQuotes = (quotes || []).filter((q) => {
    const byId = memberIdStr && (String(q.seller_id || '') === memberIdStr || String(q.created_by || '') === memberIdStr);
    const byName = namesMatch(q.seller_name, memberName);
    return byId || byName;
  });

  const myApprovedQuotes = myQuotes.filter((q) => q.status === 'Aprovado' || q.sale_id);

  // Vendas atribuídas diretamente ao colaborador + atuações registradas por etapa (Arte, Impressão, Acabamento, Entrega)
  const enrichedSales = (sales || []).map((s) => {
    const parsedItems = parseItems(s.items_json);
    const totalM2 = calcItemsM2(parsedItems);
    const isMine = namesMatch(s.seller_name, memberName);
    const classes = classifyOrderSpecialties(parsedItems);
    const st = s.production_status || 'Aguardando Arte';
    const stageHist = parseItems(s.stage_history);
    const myStages = stageHist.filter(
      (ev) =>
        ev &&
        ((memberIdStr && ev.actorId && String(ev.actorId) === memberIdStr) ||
          namesMatch(ev.actorName, memberName))
    );
    const didAttachArt = myStages.some((ev) => cleanName(ev.stage).includes('arte'));
    const didProduction = myStages.some((ev) => cleanName(ev.stage).includes('produc'));
    const didFinishing = myStages.some((ev) => cleanName(ev.stage).includes('acabament'));
    const didReady = myStages.some((ev) => cleanName(ev.stage).includes('pronto'));
    const didDeliver = myStages.some((ev) => cleanName(ev.stage).includes('entreg'));
    const hasMyStageAction = myStages.length > 0;

    return {
      ...s,
      parsedItems,
      stageHist,
      myStages,
      totalM2,
      isMine,
      didAttachArt,
      didProduction,
      didFinishing,
      didReady,
      didDeliver,
      hasMyStageAction,
      totalVal: Number(s.total) || 0,
      hasArt: Boolean(s.art_url && String(s.art_url).trim()),
      isDelivered: st === 'Entregue',
      isReadyOrDelivered: st === 'Pronto para Retirada' || st === 'Entregue',
      isFinishingOrDone: st === 'Acabamento' || st === 'Pronto para Retirada' || st === 'Entregue' || classes.hasFinishingDetail,
      ...classes
    };
  });

  const mySales = enrichedSales.filter((s) => s.isMine);
  const myStageOrders = enrichedSales.filter((s) => !s.isMine && s.hasMyStageAction);
  const myDirectArtsCount = enrichedSales.filter((s) => s.didAttachArt || (s.isMine && s.hasArt)).length;
  const myDirectProductionCount = enrichedSales.filter((s) => s.didProduction).length;
  const myDirectFinishingCount = enrichedSales.filter((s) => s.didFinishing || (s.isMine && s.isFinishingOrDone)).length;
  const myDirectReadyCount = enrichedSales.filter((s) => s.didReady || (s.isMine && s.isReadyOrDelivered)).length;
  const myDirectDeliveredCount = enrichedSales.filter((s) => s.didDeliver || (s.isMine && s.isDelivered)).length;
  const stageActionsCount = enrichedSales.reduce((acc, s) => acc + s.myStages.length, 0);

  const shopDeliveredSales = enrichedSales.filter((s) => s.isDelivered);
  const myDeliveredSales = mySales.filter((s) => s.isDelivered);
  const mySalesWithArt = mySales.filter((s) => s.hasArt);
  const shopSalesWithArt = enrichedSales.filter((s) => s.hasArt);

  // Metragem (m²) produzida (vendas próprias + ordens onde executou produção/acabamento)
  const myM2 = enrichedSales
    .filter((s) => s.isMine || s.didProduction || s.didFinishing)
    .reduce((acc, s) => acc + s.totalM2, 0);
  const shopM2 = enrichedSales.reduce((acc, s) => acc + s.totalM2, 0);
  const myRevenue = mySales.reduce((acc, s) => acc + s.totalVal, 0);
  const highTicketOrders = enrichedSales.filter((s) => (s.isMine || s.hasMyStageAction) && s.totalVal >= 1000).length;
  const comboOrders = mySales.filter((s) => s.hasArt && s.isDelivered).length;

  // Clientes únicos atendidos
  const uniqueClients = new Set();
  myQuotes.forEach((q) => q.client_name && uniqueClients.add(cleanName(q.client_name)));
  enrichedSales.forEach((s) => (s.isMine || s.hasMyStageAction) && s.client_name && uniqueClients.add(cleanName(s.client_name)));

  // Pontuação detalhada por categoria & trilha CMYK
  const stageArtOnlyCount = enrichedSales.filter((s) => !s.isMine && s.didAttachArt).length;
  const stageProdOnlyCount = enrichedSales.filter((s) => !s.isMine && s.didProduction).length;
  const stageFinishOnlyCount = enrichedSales.filter((s) => !s.isMine && s.didFinishing).length;
  const stageReadyOnlyCount = enrichedSales.filter((s) => !s.isMine && s.didReady).length;
  const stageDelivOnlyCount = enrichedSales.filter((s) => !s.isMine && s.didDeliver).length;

  const passiveArtOthers = Math.max(0, shopSalesWithArt.length - mySalesWithArt.length - stageArtOnlyCount);
  const passiveDelivOthers = Math.max(0, shopDeliveredSales.length - myDeliveredSales.length - stageDelivOnlyCount);

  const quotesXP = myQuotes.length * MP_XP_WEIGHTS.quoteCreated;
  const salesClosedXP = mySales.length * MP_XP_WEIGHTS.quoteApproved;
  const artXP =
    (mySalesWithArt.length + stageArtOnlyCount) * MP_XP_WEIGHTS.saleArtAttached +
    passiveArtOthers * 5;
  const productionStageXP = stageProdOnlyCount * 20 + stageFinishOnlyCount * 18 + stageReadyOnlyCount * 15;
  const deliveredXP =
    (myDeliveredSales.length + stageDelivOnlyCount) * MP_XP_WEIGHTS.saleDelivered +
    passiveDelivOthers * MP_XP_WEIGHTS.teamProductionShare;
  const m2XP = Math.round(myM2 * MP_XP_WEIGHTS.perM2Produced + Math.max(0, shopM2 - myM2) * 1);
  const highTicketXP = highTicketOrders * MP_XP_WEIGHTS.highTicketBonus;
  const comboXP = comboOrders * MP_XP_WEIGHTS.cmykComboBonus;

  // Missões de Operador de Totem ou Plataforma 360º executadas em campo (standalone ou mescladas com outras coberturas)
  const myTotemMissions = (missions || []).filter((m) => {
    if (!m) return false;
    const st = String(m.missionStatus || m.status || '').trim().toLowerCase();
    if (st === 'cancelada' || st === 'cancelado') return false;
    const inTeamIds = Array.isArray(m.teamIds) && m.teamIds.map(String).includes(memberIdStr);
    const inTeamMembers = Array.isArray(m.teamMembers) &&
      m.teamMembers.some((tm) => String(tm.id) === memberIdStr || namesMatch(tm.name, memberName));
    const inDriver =
      (memberIdStr && String(m.driverId || '') === memberIdStr) ||
      (m.driverName && namesMatch(m.driverName, memberName)) ||
      (Array.isArray(m.vehicleAllocations) &&
        m.vehicleAllocations.some((a) => (memberIdStr && String(a.driverId || '') === memberIdStr) || namesMatch(a.driverName, memberName)));
    if (!inTeamIds && !inTeamMembers && !inDriver) return false;
    return isMemberTotemInMission(m, member) || isMemberPlataforma360InMission(m, member);
  });
  const totemCompletedCount = myTotemMissions.filter((m) => isMissionEligibleForPayout(m)).length;
  const totemMissionsXP = myTotemMissions.length * 25 + totemCompletedCount * 15;

  const totalScore = quotesXP + salesClosedXP + artXP + productionStageXP + deliveredXP + m2XP + highTicketXP + comboXP + totemMissionsXP;

  // Contagem & XP das 12 Especialidades Oficiais da Mega Print
  const baseOrdersPool = enrichedSales.filter((s) => s.isMine || s.hasMyStageAction);
  const largeFormatCount = baseOrdersPool.filter((s) => s.hasLargeFormat || s.didProduction).length;
  const visualCommCount = baseOrdersPool.filter((s) => s.hasVisualComm).length;
  const quickPrintCount = baseOrdersPool.filter((s) => s.hasQuickPrint).length;
  const passiveFinishingCount = Math.max(0, enrichedSales.filter((s) => !s.isMine && !s.didFinishing && s.isFinishingOrDone).length);
  const finishingCount = myDirectFinishingCount + passiveFinishingCount;
  const readyCount = myDirectReadyCount;

  const specialtyMetrics = {
    orcamentista: {
      count: myQuotes.length,
      points: quotesXP
    },
    fechamento: {
      count: mySales.length,
      points: salesClosedXP
    },
    grande_formato: {
      count: largeFormatCount,
      points: largeFormatCount * 20
    },
    comunicacao_visual: {
      count: visualCommCount + myTotemMissions.length,
      points: visualCommCount * 30 + totemMissionsXP
    },
    arte_final: {
      count: myDirectArtsCount + passiveArtOthers,
      points: artXP
    },
    acabamento: {
      count: finishingCount,
      points: myDirectFinishingCount * 18 + passiveFinishingCount * 6
    },
    grafica_rapida: {
      count: quickPrintCount,
      points: quickPrintCount * 15
    },
    expedicao: {
      count: readyCount,
      points: readyCount * 15
    },
    entrega_final: {
      count: myDirectDeliveredCount + passiveDelivOthers,
      points: deliveredXP
    },
    urgencia: {
      count: highTicketOrders,
      points: highTicketXP
    },
    fidelizacao: {
      count: uniqueClients.size,
      points: uniqueClients.size * 12
    },
    metragem: {
      count: Number((myM2 > 0 ? myM2 : shopM2).toFixed(1)),
      unitDisplay: `${(myM2 > 0 ? myM2 : shopM2).toFixed(1)}m²`,
      points: m2XP
    }
  };

  const activeSpecialtiesSummary = MP_OFFICIAL_SPECIALTIES
    .map((spec) => {
      const mData = specialtyMetrics[spec.id] || { count: 0, points: 0 };
      const isAssignedRole = memberRolesInfo.linkedSpecialtyIds.includes(spec.id);
      return {
        ...spec,
        count: mData.count,
        unitDisplay: mData.unitDisplay || `${mData.count}x`,
        points: mData.points,
        isAssignedRole
      };
    })
    .filter((s) => s.count > 0 && s.points > 0)
    .sort((a, b) => Number(b.isAssignedRole) - Number(a.isAssignedRole) || b.points - a.points || b.count - a.count);

  // Trilhas CMYK individuais
  const trackScores = {
    cyan: {
      xp: artXP,
      count: myDirectArtsCount,
      shopCount: shopSalesWithArt.length,
      unitLabel: 'arte(s)'
    },
    magenta: {
      xp: quotesXP + salesClosedXP + highTicketXP,
      count: myQuotes.length + mySales.length,
      quotesCount: myQuotes.length,
      salesCount: mySales.length,
      unitLabel: 'proposta(s)/venda(s)'
    },
    yellow: {
      xp: m2XP + stageProdOnlyCount * 20,
      count: Number(myM2.toFixed(1)),
      shopCount: Number(shopM2.toFixed(1)),
      unitLabel: 'm²'
    },
    key: {
      xp: deliveredXP + comboXP + stageFinishOnlyCount * 18 + stageReadyOnlyCount * 15 + totemMissionsXP,
      count: myDirectDeliveredCount + myStageOrders.length + myTotemMissions.length,
      shopCount: shopDeliveredSales.length,
      unitLabel: 'entrega(s)/etapa(s)'
    }
  };

  const activeCmykTracksCount = Object.values(trackScores).filter((v) => v.xp > 0).length;

  // Histórico cronológico para o Extrato de XP
  const xpHistory = [];
  myQuotes.forEach((q) => {
    xpHistory.push({
      id: `q-${q.id}`,
      date: q.issue_date || q.created_at || '',
      track: 'magenta',
      icon: '📄',
      title: `Orçamento #${q.code} — ${q.client_name}`,
      detail: `Proposta comercial emitida (${(Number(q.total) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })})`,
      xp: MP_XP_WEIGHTS.quoteCreated
    });
  });

  enrichedSales.forEach((s) => {
    if (s.isMine) {
      let orderXP = MP_XP_WEIGHTS.quoteApproved;
      const tags = ['Venda Fechada (+50 XP)'];
      if (s.hasArt) {
        orderXP += MP_XP_WEIGHTS.saleArtAttached;
        tags.push('Arte Anexada (+15 XP)');
      }
      if (s.isDelivered) {
        orderXP += MP_XP_WEIGHTS.saleDelivered;
        tags.push('Entrega Concluída (+35 XP)');
      }
      if (s.totalM2 > 0) {
        const m2Pts = Math.round(s.totalM2 * MP_XP_WEIGHTS.perM2Produced);
        orderXP += m2Pts;
        tags.push(`${s.totalM2.toFixed(1)} m² (+${m2Pts} XP)`);
      }
      if (s.totalVal >= 1000) {
        orderXP += MP_XP_WEIGHTS.highTicketBonus;
        tags.push('Grande Projeto (+30 XP)');
      }
      if (s.hasArt && s.isDelivered) {
        orderXP += MP_XP_WEIGHTS.cmykComboBonus;
        tags.push('Combo CMYK (+25 XP)');
      }
      xpHistory.push({
        id: `s-${s.id}`,
        date: s.sale_date || s.created_at || '',
        track: s.isDelivered ? 'key' : 'yellow',
        icon: s.isDelivered ? '📦' : '🖨️',
        title: `OS #${s.code} — ${s.client_name}`,
        detail: tags.join(' • '),
        xp: orderXP
      });
    } else if (s.hasMyStageAction) {
      let stageXP = 0;
      const stageTags = [];
      if (s.didAttachArt) { stageXP += 15; stageTags.push('Arte Anexada (+15 XP)'); }
      if (s.didProduction) { stageXP += 20; stageTags.push('Produção/Plotter (+20 XP)'); }
      if (s.didFinishing) { stageXP += 18; stageTags.push('Acabamento (+18 XP)'); }
      if (s.didReady) { stageXP += 15; stageTags.push('Expedição (+15 XP)'); }
      if (s.didDeliver) { stageXP += 35; stageTags.push('Entrega Concluída (+35 XP)'); }
      if (s.totalM2 > 0 && (s.didProduction || s.didFinishing)) {
        const m2Pts = Math.round(s.totalM2 * MP_XP_WEIGHTS.perM2Produced);
        stageXP += m2Pts;
        stageTags.push(`${s.totalM2.toFixed(1)} m² (+${m2Pts} XP)`);
      }
      if (stageXP > 0) {
        xpHistory.push({
          id: `stage-${s.id}`,
          date: s.sale_date || s.created_at || '',
          track: s.didAttachArt ? 'cyan' : s.didProduction ? 'yellow' : 'key',
          icon: s.didAttachArt ? '🎨' : s.didProduction ? '🖨️' : s.didFinishing ? '✂️' : '📦',
          title: `Atuação na OS #${s.code} — ${s.client_name}`,
          detail: stageTags.join(' • '),
          xp: stageXP
        });
      }
    } else if (s.isDelivered || s.hasArt) {
      const coopXP =
        (s.isDelivered ? MP_XP_WEIGHTS.teamProductionShare : 0) +
        (s.hasArt ? 5 : 0) +
        Math.round(s.totalM2 * 1);
      if (coopXP > 0) {
        xpHistory.push({
          id: `coop-${s.id}`,
          date: s.sale_date || s.created_at || '',
          track: 'key',
          icon: '🤝',
          title: `Produção Equipe #${s.code} — ${s.client_name}`,
          detail: `Apoio operacional na gráfica${s.totalM2 > 0 ? ` (${s.totalM2.toFixed(1)} m²)` : ''}`,
          xp: coopXP
        });
      }
    }
  });

  myTotemMissions.forEach((m) => {
    const isCompleted = isMissionEligibleForPayout(m);
    const mXp = 25 + (isCompleted ? 15 : 0);
    const isP360 = isMemberPlataforma360InMission(m, member);
    const isTotem = isMemberTotemInMission(m, member);
    const roleLabel = isP360 && isTotem
      ? 'Operador de Totem & Plataforma 360º'
      : isP360
        ? 'Operador de Plataforma 360º'
        : 'Operador de Totem';
    const opDesc = isP360 && isTotem
      ? 'Operação de Totem & Plataforma 360º'
      : isP360
        ? 'Operação de Plataforma 360º'
        : 'Operação de Totem Fotográfico';
    xpHistory.push({
      id: `totem-${m.id}`,
      date: m.date || m.createdAt || '',
      track: 'key',
      icon: isP360 && !isTotem ? '🔄' : '🖼️',
      title: `${roleLabel} — ${m.description || m.locationName || 'Evento'}`,
      detail: `Missão #${m.code || ''} • ${opDesc} (+25 XP)${isCompleted ? ' • Concluída (+15 XP)' : ''}`,
      xp: mXp
    });
  });

  xpHistory.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

  // 16 Conquistas & Insígnias Exclusivas da Mega Print
  const effectiveM2 = Math.max(myM2, shopM2);
  const effectiveDelivered = Math.max(myDeliveredSales.length, shopDeliveredSales.length);
  const effectiveArts = Math.max(mySalesWithArt.length, shopSalesWithArt.length);
  const allVisualCommCount = enrichedSales.filter((s) => s.hasVisualComm).length;
  const allQuickPrintCount = enrichedSales.filter((s) => s.hasQuickPrint).length;
  const allFinishingCount = enrichedSales.filter((s) => s.isFinishingOrDone).length;

  const allAchievements = [
    {
      id: 'mp-first-quote',
      icon: '🎨',
      name: 'Primeiro Traço',
      category: 'Comercial',
      rarity: 'Comum',
      color: '#00AEEF',
      desc: 'Elaborar o primeiro orçamento comercial ou anexar uma arte na Mega Print',
      current: myQuotes.length + effectiveArts,
      target: 1,
      isUnlocked: myQuotes.length + effectiveArts >= 1
    },
    {
      id: 'mp-first-sale',
      icon: '🖨️',
      name: 'Plotter Aquecida',
      category: 'Impressão',
      rarity: 'Comum',
      color: '#EC008C',
      desc: 'Ter a primeira venda convertida e enviada para a fila de impressão',
      current: Math.max(mySales.length, enrichedSales.length > 0 ? 1 : 0),
      target: 1,
      isUnlocked: mySales.length >= 1 || enrichedSales.length >= 1
    },
    {
      id: 'mp-art-pro',
      icon: '🖼️',
      name: 'Olho de Águia CMYK',
      category: 'Pré-Impressão',
      rarity: 'Comum',
      color: '#38bdf8',
      desc: 'Organizar arquivos e anexar arte gráfica em 3 ordens de serviço',
      current: effectiveArts,
      target: 3,
      isUnlocked: effectiveArts >= 3
    },
    {
      id: 'mp-m2-10',
      icon: '📐',
      name: 'Régua de Ouro',
      category: 'Metragem',
      rarity: 'Comum',
      color: '#eab308',
      desc: 'Alcançar a marca de 10 m² produzidos na comunicação visual',
      current: Number(effectiveM2.toFixed(1)),
      target: 10,
      isUnlocked: effectiveM2 >= 10
    },
    {
      id: 'mp-finishing-3',
      icon: '✂️',
      name: 'Mestre do Refile',
      category: 'Acabamento',
      rarity: 'Rara',
      color: '#a855f7',
      desc: 'Realizar acabamento, ilhós, bainha ou recorte em 3 pedidos da esteira',
      current: Math.max(baseOrdersPool.filter((s) => s.isFinishingOrDone).length, allFinishingCount),
      target: 3,
      isUnlocked: Math.max(baseOrdersPool.filter((s) => s.isFinishingOrDone).length, allFinishingCount) >= 3
    },
    {
      id: 'mp-visual-comm',
      icon: '🏗️',
      name: 'Arquiteto de Fachadas',
      category: 'ACM & Estruturas',
      rarity: 'Rara',
      color: '#f59e0b',
      desc: 'Produzir placas em ACM, letra caixa, totem ou envelopamento na oficina',
      requirement: '1+ projeto visual / totem',
      current: Math.max(visualCommCount, allVisualCommCount) + myTotemMissions.length,
      target: 1,
      isUnlocked: Math.max(visualCommCount, allVisualCommCount) + myTotemMissions.length >= 1
    },
    {
      id: 'mp-quick-print',
      icon: '🎁',
      name: 'Gráfica Express',
      category: 'Gráfica Rápida',
      rarity: 'Comum',
      color: '#fb7185',
      desc: 'Entregar pedidos de gráfica rápida, cartões, rótulos ou personalizados',
      current: Math.max(quickPrintCount, allQuickPrintCount),
      target: 2,
      isUnlocked: Math.max(quickPrintCount, allQuickPrintCount) >= 2
    },
    {
      id: 'mp-closer-5',
      icon: '🤝',
      name: 'Fechador Nato',
      category: 'Comercial',
      rarity: 'Rara',
      color: '#ec4899',
      desc: 'Converter 5 orçamentos em vendas confirmadas na Mega Print',
      current: mySales.length,
      target: 5,
      isUnlocked: mySales.length >= 5
    },
    {
      id: 'mp-delivery-5',
      icon: '📦',
      name: 'Entrega Expressa',
      category: 'Expedição',
      rarity: 'Rara',
      color: '#10b981',
      desc: 'Concluir e entregar 5 pedidos com sucesso ao cliente final',
      current: effectiveDelivered,
      target: 5,
      isUnlocked: effectiveDelivered >= 5
    },
    {
      id: 'mp-high-ticket',
      icon: '💎',
      name: 'Projeto Corporativo',
      category: 'Comercial',
      rarity: 'Rara',
      color: '#a855f7',
      desc: 'Fechar um pedido de alto valor igual ou superior a R$ 1.000,00',
      current: highTicketOrders,
      target: 1,
      isUnlocked: highTicketOrders >= 1
    },
    {
      id: 'mp-clients-5',
      icon: '🧲',
      name: 'Imã de Clientes',
      category: 'Relacionamento',
      rarity: 'Rara',
      color: '#06b6d4',
      desc: 'Atender 5 clientes distintos entre orçamentos e vendas',
      current: Math.max(uniqueClients.size, clients.length),
      target: 5,
      isUnlocked: Math.max(uniqueClients.size, clients.length) >= 5
    },
    {
      id: 'mp-m2-50',
      icon: '🚀',
      name: 'Gigante da Metragem',
      category: 'Metragem',
      rarity: 'Épica',
      color: '#f97316',
      desc: 'Superar 50 m² impressos e entregues com padrão Mega Print',
      current: Number(effectiveM2.toFixed(1)),
      target: 50,
      isUnlocked: effectiveM2 >= 50
    },
    {
      id: 'mp-cmyk-combo',
      icon: '🔥',
      name: 'Domínio CMYK Total',
      category: 'Polivalência',
      rarity: 'Épica',
      color: '#f43f5e',
      desc: 'Pontuar simultaneamente nas 4 trilhas CMYK (Arte, Vendas, m² e Entrega)',
      current: activeCmykTracksCount,
      target: 4,
      isUnlocked: activeCmykTracksCount >= 4
    },
    {
      id: 'mp-polyvalent-4',
      icon: '🛡️',
      name: 'Especialista Multitarefa',
      category: 'Versatilidade',
      rarity: 'Épica',
      color: '#22d3ee',
      desc: 'Atuar ativamente em pelo menos 5 especialidades gráficas da oficina',
      current: activeSpecialtiesSummary.length,
      target: 5,
      isUnlocked: activeSpecialtiesSummary.length >= 5
    },
    {
      id: 'mp-master-xp',
      icon: '👑',
      name: 'Patente Especialista',
      category: 'Carreira',
      rarity: 'Épica',
      color: '#fbbf24',
      desc: 'Alcançar 1.200 XP e conquistar a patente Especialista em Acabamento',
      current: totalScore,
      target: 1200,
      isUnlocked: totalScore >= 1200
    },
    {
      id: 'mp-legend-xp',
      icon: '🏆',
      name: 'Lenda CMYK Mega Print',
      category: 'Carreira',
      rarity: 'Lendária',
      color: '#34d399',
      desc: 'Ultrapassar 4.600 XP e entrar para a elite histórica da Mega Print',
      current: totalScore,
      target: 4600,
      isUnlocked: totalScore >= 4600
    }
  ];

  const badges = allAchievements.filter((a) => a.isUnlocked);
  const progression = getMegaPrintCareerProgression(totalScore);

  return {
    member,
    assignedRoles: memberRolesInfo.allRoles,
    primaryRole: memberRolesInfo.primaryRole,
    secondaryRoles: memberRolesInfo.secondaryRoles,
    linkedSpecialtyIds: memberRolesInfo.linkedSpecialtyIds,
    stageActionsCount,
    myDirectProductionCount,
    progression,
    score: totalScore,
    myQuotesCount: myQuotes.length,
    myApprovedQuotesCount: myApprovedQuotes.length,
    mySalesCount: mySales.length,
    myDeliveredCount: myDeliveredSales.length,
    myArtsCount: myDirectArtsCount,
    shopDeliveredCount: shopDeliveredSales.length,
    myM2: Number(myM2.toFixed(2)),
    shopM2: Number(shopM2.toFixed(2)),
    myRevenue,
    uniqueClientsCount: uniqueClients.size,
    catalogItemsCount: (items || []).length,
    activeCmykTracksCount,
    trackScores,
    specialtyMetrics,
    activeSpecialtiesSummary,
    breakdown: {
      quotesXP,
      salesClosedXP,
      artXP,
      productionStageXP,
      deliveredXP,
      m2XP,
      highTicketXP,
      comboXP,
      totemMissionsXP,
      specialtiesTotalXP: quotesXP + salesClosedXP + artXP + productionStageXP + deliveredXP + totemMissionsXP,
      productionTotalXP: salesClosedXP + productionStageXP + deliveredXP,
      artFinishingTotalXP: artXP + comboXP + stageFinishOnlyCount * 18,
      volumeCommercialTotalXP: m2XP + highTicketXP
    },
    allAchievements,
    badges,
    unlockedCount: badges.length,
    totalAchievementsCount: allAchievements.length,
    xpHistory
  };
}

/**
 * Calcula o Ranking Exclusivo dos Colaboradores da Mega Print com suporte a período.
 */
export function buildMegaPrintLeaderboard(members = [], mpData = {}, periodFilter = 'all') {
  const mpMembers = (members || []).filter((m) =>
    String(m.company || '').toLowerCase().includes('print')
  );
  const scopedData = filterMegaPrintDataByPeriod(mpData, periodFilter);

  return mpMembers
    .map((m) => {
      const profile = calculateMegaPrintProfile(m, scopedData);
      return {
        id: m.id,
        name: m.name,
        company: m.company || 'Mega Print',
        role: m.role || 'Colaborador Mega Print',
        secondaryRoles: Array.isArray(m.secondaryRoles) ? m.secondaryRoles : [],
        allRoles: profile.assignedRoles || [m.role || 'Colaborador Mega Print'],
        linkedSpecialtyIds: profile.linkedSpecialtyIds || [],
        stageActionsCount: profile.stageActionsCount || 0,
        photoUrl: m.photoUrl,
        canDrive: Boolean(m.canDrive ?? m.hasCnh),
        cnhCategory: m.cnhCategory,
        score: profile.score,
        level: profile.progression.level,
        title: profile.progression.title,
        icon: profile.progression.icon,
        color: profile.progression.color,
        progression: profile.progression,
        myQuotesCount: profile.myQuotesCount,
        mySalesCount: profile.mySalesCount,
        myDeliveredCount: profile.myDeliveredCount,
        myArtsCount: profile.myArtsCount,
        myM2: profile.myM2,
        shopM2: profile.shopM2,
        myRevenue: profile.myRevenue,
        uniqueClientsCount: profile.uniqueClientsCount,
        unlockedCount: profile.unlockedCount,
        totalAchievementsCount: profile.totalAchievementsCount,
        isMegaPrintGamification: true,
        profile
      };
    })
    .sort((a, b) => b.score - a.score || b.mySalesCount - a.mySalesCount || a.name.localeCompare(b.name));
}

/**
 * Gera missões rápidas / desafios ativos da oficina Mega Print com base nos dados reais.
 */
export function buildMegaPrintShopQuests({ quotes = [], sales = [] } = {}) {
  const missingArtSales = (sales || []).filter(
    (s) => s.production_status !== 'Entregue' && (!s.art_url || !String(s.art_url).trim())
  );
  const pendingQuotes = (quotes || []).filter((q) => (q.status || 'Pendente') === 'Pendente');
  const finishingSales = (sales || []).filter((s) => s.production_status === 'Acabamento');
  const readySales = (sales || []).filter((s) => s.production_status === 'Pronto para Retirada');

  return [
    {
      id: 'quest-art',
      icon: '🎨',
      title: 'Zerar Fila Sem Arte Anexada',
      desc:
        missingArtSales.length > 0
          ? `${missingArtSales.length} pedido(s) em andamento aguardando imagem ou link da arte gráfica.`
          : 'Todas as ordens ativas já possuem arte anexada! Excelente organização.',
      rewardXP: '+15 XP por arte',
      targetTab: 'queue',
      actionLabel: 'Ir p/ Fila de Produção',
      pendingCount: missingArtSales.length,
      isCompleted: missingArtSales.length === 0
    },
    {
      id: 'quest-quotes',
      icon: '📄',
      title: 'Converter Orçamentos Pendentes',
      desc:
        pendingQuotes.length > 0
          ? `${pendingQuotes.length} orçamento(s) aguardando aprovação para entrar em produção.`
          : 'Nenhum orçamento pendente parado! Tudo convertido ou atualizado.',
      rewardXP: '+50 XP por venda',
      targetTab: 'quotes',
      actionLabel: 'Abrir Orçamentos',
      pendingCount: pendingQuotes.length,
      isCompleted: pendingQuotes.length === 0
    },
    {
      id: 'quest-finish',
      icon: '✂️',
      title: 'Finalizar Acabamento & Expedição',
      desc:
        finishingSales.length + readySales.length > 0
          ? `${finishingSales.length} em acabamento e ${readySales.length} pronto(s) para retirada.`
          : 'Esteira de acabamento e expedição 100% em dia!',
      rewardXP: '+35 XP por entrega',
      targetTab: 'queue',
      actionLabel: 'Ver Esteira',
      pendingCount: finishingSales.length + readySales.length,
      isCompleted: finishingSales.length + readySales.length === 0
    }
  ];
}
