import React, { useState, useMemo } from 'react';
import {
  BarChart3,
  PieChart as PieChartIcon,
  TrendingUp,
  TrendingDown,
  DollarSign,
  Calendar,
  Download,
  Printer,
  Wallet,
  CreditCard,
  Banknote,
  Landmark,
  Layers,
  Users,
  CheckCircle,
  Clock,
  AlertTriangle,
  ArrowUpRight,
  ArrowDownRight,
  Activity,
  Award,
  Target,
  Percent,
  SlidersHorizontal,
  RotateCcw,
  ChevronRight,
  Sparkles,
  CircleDot,
  Waves
} from 'lucide-react';

// ============================================================================
// UTILITÁRIOS DE FORMATAÇÃO E CLASSIFICAÇÃO FINANCEIRA
// ============================================================================
const formatBRL = (v) =>
  (Number(v) || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });

const formatCompactBRL = (v) => {
  const num = Number(v) || 0;
  if (Math.abs(num) >= 1000000) return `R$ ${(num / 1000000).toFixed(1)}M`;
  if (Math.abs(num) >= 1000) return `R$ ${(num / 1000).toFixed(1)}k`;
  return `R$ ${num.toFixed(0)}`;
};

const formatPct = (v) => `${(Number(v) || 0).toFixed(1)}%`;

const formatDateBR = (dateStr) => {
  if (!dateStr) return '—';
  const parts = String(dateStr).split('T')[0].split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return dateStr;
};

const MONTH_NAMES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

const formatMonthLabel = (ym) => {
  if (!ym || !ym.includes('-')) return ym || '—';
  const [y, m] = ym.split('-');
  const idx = parseInt(m, 10) - 1;
  return `${MONTH_NAMES[idx] || m}/${String(y).slice(-2)}`;
};

const parseItemsJSON = (raw) => {
  if (Array.isArray(raw)) return raw;
  try {
    const parsed = JSON.parse(raw || '[]');
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

// Classifica forma de pagamento em: 'À Vista' | 'Parcelado / Sinal' | 'Faturado / Empenho'
const classifyPaymentModality = (methodRaw = '') => {
  const m = String(methodRaw || '').toLowerCase();
  if (!m) return 'À Vista';
  if (m.includes('boleto') || m.includes('faturado') || m.includes('empenho') || m.includes('ordem de compra')) {
    return 'Faturado / Empenho';
  }
  if (
    m.includes('entrada') ||
    m.includes('parcel') ||
    m.includes('3x') ||
    m.includes('6x') ||
    m.includes('2x') ||
    m.includes('4x') ||
    m.includes('5x') ||
    m.includes('10x') ||
    m.includes('12x') ||
    m.includes('sinal')
  ) {
    return 'Parcelado / Sinal';
  }
  return 'À Vista';
};

const CHART_PALETTE = [
  '#f97316', // Laranja Mega Print
  '#38bdf8', // Ciano
  '#10b981', // Esmeralda
  '#a855f7', // Roxo
  '#f59e0b', // Âmbar
  '#ec4899', // Magenta CMYK
  '#6366f1', // Índigo
  '#14b8a6', // Teal
  '#ef4444', // Vermelho
  '#84cc16'  // Lima
];

// ============================================================================
// COMPONENTES DE GRÁFICOS INTERATIVOS EM SVG PURO (ONDA, DISCO, PIZZA, BARRAS)
// ============================================================================

/**
 * Gráfico de Disco (Rosca/Donut) ou Pizza (Pie) ou Barras Horizontais
 * Alternável pelo usuário com hover interativo!
 */
function DistributionChart({
  data = [],
  mode = 'donut', // 'donut' | 'pie' | 'bars'
  valueFormatter = formatBRL,
  centerLabel = 'Total',
  emptyText = 'Sem dados no período selecionado'
}) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const validData = useMemo(
    () => data.filter((d) => (Number(d.value) || 0) > 0),
    [data]
  );
  const total = useMemo(
    () => validData.reduce((acc, d) => acc + (Number(d.value) || 0), 0),
    [validData]
  );

  if (validData.length === 0 || total <= 0) {
    return (
      <div className="mpr-chart-empty">
        <PieChartIcon size={28} />
        <span>{emptyText}</span>
      </div>
    );
  }

  // Modo Barras Horizontais
  if (mode === 'bars') {
    const maxVal = Math.max(...validData.map((d) => Number(d.value) || 0), 1);
    return (
      <div className="mpr-hbar-list">
        {validData.map((item, idx) => {
          const pct = (item.value / total) * 100;
          const barW = Math.max(4, (item.value / maxVal) * 100);
          const color = item.color || CHART_PALETTE[idx % CHART_PALETTE.length];
          return (
            <div
              key={item.label}
              className={`mpr-hbar-item ${hoveredIdx === idx ? 'is-hovered' : ''}`}
              onMouseEnter={() => setHoveredIdx(idx)}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              <div className="mpr-hbar-top">
                <span className="mpr-hbar-name">
                  <span className="mpr-dot" style={{ background: color }} />
                  {item.label}
                  {item.count !== undefined && <small className="mpr-hbar-cnt">({item.count})</small>}
                </span>
                <span className="mpr-hbar-val">
                  <strong>{valueFormatter(item.value)}</strong>
                  <span className="mpr-hbar-pct">{pct.toFixed(1)}%</span>
                </span>
              </div>
              <div className="mpr-hbar-track">
                <div
                  className="mpr-hbar-fill"
                  style={{
                    width: `${barW}%`,
                    background: `linear-gradient(90deg, ${color}, ${color}cc)`,
                    boxShadow: hoveredIdx === idx ? `0 0 12px ${color}66` : 'none'
                  }}
                />
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  // Modo Donut (Disco/Rosca) ou Pie (Pizza)
  const size = 210;
  const cx = size / 2;
  const cy = size / 2;
  const outerR = 86;
  const innerR = mode === 'donut' ? 54 : 0;

  const slices = validData.reduce(
    (acc, item, idx) => {
      const pct = item.value / total;
      const angle = pct * 360;
      const startAngle = acc.angle;
      const endAngle = startAngle + angle;
      const color = item.color || CHART_PALETTE[idx % CHART_PALETTE.length];

      if (pct >= 0.9999) {
        acc.list.push({ ...item, idx, pct: 100, color, isFull: true });
        acc.angle = endAngle;
        return acc;
      }

      const rad = (deg) => (deg * Math.PI) / 180;
      const x1 = cx + outerR * Math.cos(rad(startAngle));
      const y1 = cy + outerR * Math.sin(rad(startAngle));
      const x2 = cx + outerR * Math.cos(rad(endAngle));
      const y2 = cy + outerR * Math.sin(rad(endAngle));
      const largeArc = angle > 180 ? 1 : 0;

      let path;
      if (innerR > 0) {
        const ix1 = cx + innerR * Math.cos(rad(endAngle));
        const iy1 = cy + innerR * Math.sin(rad(endAngle));
        const ix2 = cx + innerR * Math.cos(rad(startAngle));
        const iy2 = cy + innerR * Math.sin(rad(startAngle));
        path = `M ${x1} ${y1} A ${outerR} ${outerR} 0 ${largeArc} 1 ${x2} ${y2} L ${ix1} ${iy1} A ${innerR} ${innerR} 0 ${largeArc} 0 ${ix2} ${iy2} Z`;
      } else {
        path = `M ${cx} ${cy} L ${x1} ${y1} A ${outerR} ${outerR} 0 ${largeArc} 1 ${x2} ${y2} Z`;
      }

      acc.list.push({ ...item, idx, pct: pct * 100, color, path, isFull: false });
      acc.angle = endAngle;
      return acc;
    },
    { angle: -90, list: [] }
  ).list;

  const activeSlice = hoveredIdx !== null ? slices[hoveredIdx] : null;

  return (
    <div className="mpr-radial-layout">
      <div className="mpr-radial-svg-wrap">
        <svg viewBox={`0 0 ${size} ${size}`} className="mpr-radial-svg">
          {slices.map((s) => {
            const isHovered = hoveredIdx === s.idx;
            if (s.isFull) {
              return mode === 'donut' ? (
                <circle
                  key={s.label}
                  cx={cx}
                  cy={cy}
                  r={(outerR + innerR) / 2}
                  fill="none"
                  stroke={s.color}
                  strokeWidth={outerR - innerR}
                  className="mpr-slice"
                  onMouseEnter={() => setHoveredIdx(s.idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                />
              ) : (
                <circle
                  key={s.label}
                  cx={cx}
                  cy={cy}
                  r={outerR}
                  fill={s.color}
                  className="mpr-slice"
                  onMouseEnter={() => setHoveredIdx(s.idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                />
              );
            }
            return (
              <path
                key={s.label}
                d={s.path}
                fill={s.color}
                stroke="rgba(11, 17, 32, 0.75)"
                strokeWidth="2"
                className={`mpr-slice ${isHovered ? 'is-active' : ''}`}
                style={{
                  transform: isHovered ? 'scale(1.045)' : 'scale(1)',
                  transformOrigin: `${cx}px ${cy}px`,
                  filter: isHovered ? `drop-shadow(0 0 10px ${s.color}88)` : 'none'
                }}
                onMouseEnter={() => setHoveredIdx(s.idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
            );
          })}
        </svg>

        {mode === 'donut' && (
          <div className="mpr-donut-center">
            <span className="mpr-donut-lbl">
              {activeSlice ? activeSlice.label : centerLabel}
            </span>
            <strong className="mpr-donut-val" style={{ color: activeSlice ? activeSlice.color : undefined }}>
              {activeSlice ? valueFormatter(activeSlice.value) : valueFormatter(total)}
            </strong>
            {activeSlice && (
              <span className="mpr-donut-pct">{activeSlice.pct.toFixed(1)}%</span>
            )}
          </div>
        )}
      </div>

      <div className="mpr-radial-legend">
        {slices.map((s) => (
          <div
            key={s.label}
            className={`mpr-legend-row ${hoveredIdx === s.idx ? 'is-hovered' : ''}`}
            onMouseEnter={() => setHoveredIdx(s.idx)}
            onMouseLeave={() => setHoveredIdx(null)}
          >
            <span className="mpr-legend-left">
              <span className="mpr-dot" style={{ background: s.color }} />
              <span className="mpr-legend-name" title={s.label}>{s.label}</span>
              {s.count !== undefined && <small className="mpr-legend-cnt">({s.count})</small>}
            </span>
            <span className="mpr-legend-right">
              <strong>{valueFormatter(s.value)}</strong>
              <span className="mpr-legend-pct">{s.pct.toFixed(1)}%</span>
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * Gráfico de Série Temporal Comparativo:
 * Suporta Onda Suavizada (wave), Colunas Agrupadas (bar) e Linha (line)
 * com múltiplas séries (ex: Receita Faturada vs Receita Recebida; Orçado vs Vendido).
 */
function TimeSeriesChart({
  data = [], // [{ label, s1, s2, extra }]
  series = [
    { key: 's1', label: 'Série 1', color: '#38bdf8' },
    { key: 's2', label: 'Série 2', color: '#10b981' }
  ],
  mode = 'wave', // 'wave' | 'bar' | 'line'
  valueFormatter = formatBRL,
  height = 240,
  emptyText = 'Sem movimentações no período selecionado'
}) {
  const [hoveredIdx, setHoveredIdx] = useState(null);

  if (!data || data.length === 0) {
    return (
      <div className="mpr-chart-empty" style={{ minHeight: `${height}px` }}>
        <Activity size={28} />
        <span>{emptyText}</span>
      </div>
    );
  }

  const width = 760;
  const padL = 62;
  const padR = 24;
  const padT = 22;
  const padB = 36;
  const chartW = width - padL - padR;
  const chartH = height - padT - padB;

  const allValues = data.flatMap((d) => series.map((s) => Number(d[s.key]) || 0));
  const rawMax = Math.max(...allValues, 1);
  const maxVal = rawMax * 1.15;

  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((r) => ({
    val: maxVal * r,
    y: padT + chartH - chartH * r
  }));

  const xStep = data.length > 1 ? chartW / (data.length - 1) : chartW / 2;
  const getX = (i) => (data.length === 1 ? padL + chartW / 2 : padL + i * xStep);
  const getY = (val) => padT + chartH - ((Number(val) || 0) / maxVal) * chartH;

  // Função para curva Bézier suave (Onda)
  const buildSmoothPath = (points) => {
    if (points.length === 0) return '';
    if (points.length === 1) return `M ${points[0].x} ${points[0].y}`;
    let d = `M ${points[0].x} ${points[0].y}`;
    for (let i = 0; i < points.length - 1; i++) {
      const p0 = points[i];
      const p1 = points[i + 1];
      const cx1 = p0.x + (p1.x - p0.x) * 0.42;
      const cy1 = p0.y;
      const cx2 = p0.x + (p1.x - p0.x) * 0.58;
      const cy2 = p1.y;
      d += ` C ${cx1} ${cy1}, ${cx2} ${cy2}, ${p1.x} ${p1.y}`;
    }
    return d;
  };

  const hoveredItem = hoveredIdx !== null ? data[hoveredIdx] : null;

  // Limita rótulos do eixo X para não sobrepor em muitos dias
  const labelInterval = data.length > 14 ? Math.ceil(data.length / 10) : 1;

  return (
    <div className="mpr-ts-container">
      {/* Legenda superior */}
      <div className="mpr-ts-legend">
        {series.map((s) => (
          <span key={s.key} className="mpr-ts-legend-item">
            <span className="mpr-dot" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
        {hoveredItem && (
          <div className="mpr-ts-hover-readout">
            <span className="mpr-ts-hover-date">{hoveredItem.fullLabel || hoveredItem.label}</span>
            {series.map((s) => (
              <span key={s.key} className="mpr-ts-hover-val" style={{ color: s.color }}>
                {s.label}: <strong>{valueFormatter(hoveredItem[s.key] || 0)}</strong>
              </span>
            ))}
          </div>
        )}
      </div>

      <svg viewBox={`0 0 ${width} ${height}`} className="mpr-ts-svg" preserveAspectRatio="none">
        <defs>
          {series.map((s) => (
            <linearGradient key={s.key} id={`mprGrad-${s.key}`} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={s.color} stopOpacity="0.42" />
              <stop offset="100%" stopColor={s.color} stopOpacity="0.02" />
            </linearGradient>
          ))}
        </defs>

        {/* Grid horizontal e labels Y */}
        {yTicks.map((t, i) => (
          <g key={i}>
            <line
              x1={padL}
              y1={t.y}
              x2={width - padR}
              y2={t.y}
              stroke="rgba(148, 163, 184, 0.14)"
              strokeDasharray={i === 0 ? '0' : '4 4'}
            />
            <text
              x={padL - 8}
              y={t.y + 4}
              textAnchor="end"
              className="mpr-axis-text"
            >
              {formatCompactBRL(t.val)}
            </text>
          </g>
        ))}

        {/* MODO BARRAS AGRUPADAS */}
        {mode === 'bar' && (
          <g>
            {data.map((d, idx) => {
              const slotW = chartW / Math.max(data.length, 1);
              const groupW = Math.min(slotW * 0.72, 54);
              const barW = Math.max(6, (groupW - (series.length - 1) * 4) / series.length);
              const centerX = padL + slotW * idx + slotW / 2;
              const startX = centerX - groupW / 2;

              return (
                <g
                  key={idx}
                  onMouseEnter={() => setHoveredIdx(idx)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  style={{ cursor: 'pointer' }}
                >
                  {hoveredIdx === idx && (
                    <rect
                      x={centerX - slotW / 2}
                      y={padT}
                      width={slotW}
                      height={chartH}
                      fill="rgba(56, 189, 248, 0.06)"
                      rx="4"
                    />
                  )}
                  {series.map((s, sIdx) => {
                    const val = Number(d[s.key]) || 0;
                    const y = getY(val);
                    const bh = Math.max(2, padT + chartH - y);
                    return (
                      <rect
                        key={s.key}
                        x={startX + sIdx * (barW + 4)}
                        y={y}
                        width={barW}
                        height={bh}
                        rx="4"
                        fill={s.color}
                        opacity={hoveredIdx === null || hoveredIdx === idx ? 0.92 : 0.45}
                      />
                    );
                  })}
                  {idx % labelInterval === 0 && (
                    <text x={centerX} y={height - 10} textAnchor="middle" className="mpr-axis-text">
                      {d.label}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        )}

        {/* MODO ONDA (WAVE/AREA) OU LINHA (LINE) */}
        {(mode === 'wave' || mode === 'line') && (
          <g>
            {series.map((s) => {
              const pts = data.map((d, i) => ({ x: getX(i), y: getY(d[s.key] || 0) }));
              const linePath =
                mode === 'wave'
                  ? buildSmoothPath(pts)
                  : pts.map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x} ${p.y}`).join(' ');

              const areaPath =
                pts.length > 0
                  ? `${linePath} L ${pts[pts.length - 1].x} ${padT + chartH} L ${pts[0].x} ${padT + chartH} Z`
                  : '';

              return (
                <g key={s.key}>
                  {mode === 'wave' && pts.length > 1 && (
                    <path d={areaPath} fill={`url(#mprGrad-${s.key})`} />
                  )}
                  <path
                    d={linePath}
                    fill="none"
                    stroke={s.color}
                    strokeWidth="2.8"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                  {pts.map((p, i) => (
                    <circle
                      key={i}
                      cx={p.x}
                      cy={p.y}
                      r={hoveredIdx === i ? 5.5 : data.length <= 15 ? 3.5 : 2.2}
                      fill={hoveredIdx === i ? '#ffffff' : s.color}
                      stroke={s.color}
                      strokeWidth="2"
                    />
                  ))}
                </g>
              );
            })}

            {/* Zonas invisíveis de hover + labels X */}
            {data.map((d, i) => {
              const x = getX(i);
              const hitW = data.length > 1 ? chartW / data.length : chartW;
              return (
                <g
                  key={i}
                  onMouseEnter={() => setHoveredIdx(i)}
                  onMouseLeave={() => setHoveredIdx(null)}
                  style={{ cursor: 'pointer' }}
                >
                  {hoveredIdx === i && (
                    <line
                      x1={x}
                      y1={padT}
                      x2={x}
                      y2={padT + chartH}
                      stroke="rgba(255, 255, 255, 0.25)"
                      strokeDasharray="3 3"
                    />
                  )}
                  <rect
                    x={Math.max(padL, x - hitW / 2)}
                    y={padT}
                    width={hitW}
                    height={chartH}
                    fill="transparent"
                  />
                  {i % labelInterval === 0 && (
                    <text x={x} y={height - 10} textAnchor="middle" className="mpr-axis-text">
                      {d.label}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        )}
      </svg>
    </div>
  );
}

// Seletores reutilizáveis de formato de gráfico (nível de módulo)
function TimeChartSwitcher({ value, onChange }) {
  return (
    <div className="mpr-chart-switcher">
      <button
        type="button"
        className={value === 'wave' ? 'active' : ''}
        onClick={() => onChange('wave')}
        title="Gráfico de Onda / Área Suavizada"
      >
        <Waves size={13} /> Onda
      </button>
      <button
        type="button"
        className={value === 'bar' ? 'active' : ''}
        onClick={() => onChange('bar')}
        title="Gráfico de Colunas Comparativas"
      >
        <BarChart3 size={13} /> Colunas
      </button>
      <button
        type="button"
        className={value === 'line' ? 'active' : ''}
        onClick={() => onChange('line')}
        title="Gráfico de Linhas"
      >
        <Activity size={13} /> Linha
      </button>
    </div>
  );
}

function DistChartSwitcher({ value, onChange }) {
  return (
    <div className="mpr-chart-switcher">
      <button
        type="button"
        className={value === 'donut' ? 'active' : ''}
        onClick={() => onChange('donut')}
        title="Gráfico de Disco / Rosca"
      >
        <CircleDot size={13} /> Disco
      </button>
      <button
        type="button"
        className={value === 'pie' ? 'active' : ''}
        onClick={() => onChange('pie')}
        title="Gráfico de Pizza"
      >
        <PieChartIcon size={13} /> Pizza
      </button>
      <button
        type="button"
        className={value === 'bars' ? 'active' : ''}
        onClick={() => onChange('bars')}
        title="Barras Comparativas"
      >
        <BarChart3 size={13} /> Barras
      </button>
    </div>
  );
}

// ============================================================================
// COMPONENTE PRINCIPAL: CENTRAL DE RELATÓRIOS & BI MEGA PRINT
// ============================================================================
export default function MegaPrintReports({
  quotes = [],
  sales = [],
  items = [],
  clients = []
}) {
  // Seção ativa do menu de relatórios (inspirado no menu ERP + BI de gráfica)
  const [activeReport, setActiveReport] = useState('overview');
  // 'overview' | 'cash_daily' | 'cash_monthly' | 'reconciliation' | 'sales_funnel' | 'dre' | 'production_abc'

  // Filtros globais
  const [periodPreset, setPeriodPreset] = useState('all'); // 'today' | '7d' | '30d' | 'this_month' | 'last_month' | 'this_year' | 'all' | 'custom'
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [modalityFilter, setModalityFilter] = useState('ALL'); // 'ALL' | 'À Vista' | 'Parcelado / Sinal' | 'Faturado / Empenho'
  const [payStatusFilter, setPayStatusFilter] = useState('ALL'); // 'ALL' | 'Pago' | 'Parcial' | 'Pendente'
  const [clientFilter, setClientFilter] = useState('ALL');
  const [categoryFilter, setCategoryFilter] = useState('ALL');

  // Formatos alternáveis de gráficos (Onda, Colunas, Linha | Disco/Rosca, Pizza, Barras)
  const [tsChartType, setTsChartType] = useState('wave'); // 'wave' | 'bar' | 'line'
  const [distChartType, setDistChartType] = useState('donut'); // 'donut' | 'pie' | 'bars'

  // Mapa rápido de custos e categorias do catálogo de produtos
  const catalogMap = useMemo(() => {
    const byId = new Map();
    const byName = new Map();
    (items || []).forEach((it) => {
      if (it.id) byId.set(String(it.id), it);
      if (it.name) byName.set(String(it.name).toLowerCase().trim(), it);
    });
    return { byId, byName };
  }, [items]);

  // Mapa de orçamentos por ID para cruzar dados (payment_method, discount, subtotal) nas vendas
  const quotesById = useMemo(() => {
    const map = new Map();
    (quotes || []).forEach((q) => {
      if (q.id) map.set(String(q.id), q);
    });
    return map;
  }, [quotes]);

  // Lista de categorias existentes para o filtro
  const availableCategories = useMemo(() => {
    const set = new Set();
    (items || []).forEach((it) => {
      if (it.category) set.add(it.category);
    });
    (sales || []).forEach((s) => {
      parseItemsJSON(s.items_json).forEach((it) => {
        if (it.category) set.add(it.category);
      });
    });
    return Array.from(set).sort();
  }, [items, sales]);

  // Lista de clientes únicos para filtro
  const availableClients = useMemo(() => {
    const set = new Set();
    (clients || []).forEach((c) => c.name && set.add(c.name));
    (quotes || []).forEach((q) => q.client_name && set.add(q.client_name));
    (sales || []).forEach((s) => s.client_name && set.add(s.client_name));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [clients, quotes, sales]);

  // Calcula intervalo de datas conforme o preset selecionado
  const dateRange = useMemo(() => {
    const now = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    const toISO = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const todayISO = toISO(now);

    if (periodPreset === 'today') return { from: todayISO, to: todayISO };
    if (periodPreset === '7d') {
      const d = new Date(now);
      d.setDate(d.getDate() - 6);
      return { from: toISO(d), to: todayISO };
    }
    if (periodPreset === '30d') {
      const d = new Date(now);
      d.setDate(d.getDate() - 29);
      return { from: toISO(d), to: todayISO };
    }
    if (periodPreset === 'this_month') {
      const first = new Date(now.getFullYear(), now.getMonth(), 1);
      return { from: toISO(first), to: todayISO };
    }
    if (periodPreset === 'last_month') {
      const first = new Date(now.getFullYear(), now.getMonth() - 1, 1);
      const last = new Date(now.getFullYear(), now.getMonth(), 0);
      return { from: toISO(first), to: toISO(last) };
    }
    if (periodPreset === 'this_year') {
      return { from: `${now.getFullYear()}-01-01`, to: `${now.getFullYear()}-12-31` };
    }
    if (periodPreset === 'custom') {
      return { from: dateFrom || '', to: dateTo || '' };
    }
    return { from: '', to: '' }; // 'all'
  }, [periodPreset, dateFrom, dateTo]);

  // Enriquece vendas com forma de pagamento, modalidade, itens, m² e custo estimado (CMV)
  const enrichedSales = useMemo(() => {
    return (sales || []).map((s) => {
      const linkedQuote = s.quote_id ? quotesById.get(String(s.quote_id)) : null;
      const parsedItems = parseItemsJSON(s.items_json);
      const paymentMethod =
        s.payment_method ||
        linkedQuote?.payment_method ||
        (s.payment_status === 'Pago' ? 'Pix à Vista' : '50% de Entrada + 50% na Entrega');
      const modality = classifyPaymentModality(paymentMethod);
      const total = Number(s.total) || 0;
      const paid = Number(s.paid_amount) || 0;
      const pending = Math.max(0, total - paid);
      const discount = Number(linkedQuote?.discount) || 0;
      const grossTotal = total + discount;

      let totalM2 = 0;
      let estimatedCost = 0;
      const itemCategories = new Set();

      parsedItems.forEach((it) => {
        const qty = Number(it.quantity) || 1;
        const m2 = it.calc_type === 'm2' ? (Number(it.m2) || (Number(it.width) * Number(it.height)) || 0) : 0;
        totalM2 += m2 * qty;

        const catRef =
          catalogMap.byId.get(String(it.item_id || it.id || '')) ||
          catalogMap.byName.get(String(it.name || '').toLowerCase().trim());

        const catName = it.category || catRef?.category || 'Outros Serviços';
        itemCategories.add(catName);

        // Custo real do catálogo se existir; senão estima 40% sobre o preço de venda (padrão gráfico)
        const unitCost = Number(it.cost) || Number(catRef?.cost) || 0;
        if (unitCost > 0) {
          estimatedCost += it.calc_type === 'm2' ? unitCost * (m2 || 1) * qty : unitCost * qty;
        } else {
          const lineSub = Number(it.subtotal) || (Number(it.unit_price) || 0) * qty;
          estimatedCost += lineSub * 0.4;
        }
      });

      const saleDate = String(s.sale_date || s.created_at || '').split('T')[0].split(' ')[0];

      return {
        ...s,
        saleDate,
        saleMonth: saleDate ? saleDate.slice(0, 7) : '',
        paymentMethod,
        modality,
        total,
        paid,
        pending,
        discount,
        grossTotal,
        estimatedCost,
        grossProfit: total - estimatedCost,
        parsedItems,
        totalM2,
        categories: Array.from(itemCategories)
      };
    });
  }, [sales, quotesById, catalogMap]);

  // Enriquece orçamentos
  const enrichedQuotes = useMemo(() => {
    const todayISO = new Date().toISOString().split('T')[0];
    return (quotes || []).map((q) => {
      const parsedItems = parseItemsJSON(q.items_json);
      const issueDate = String(q.issue_date || q.created_at || '').split('T')[0].split(' ')[0];
      const expiryDate = String(q.expiry_date || '').split('T')[0];
      let effectiveStatus = q.status || 'Pendente';
      if (effectiveStatus === 'Pendente' && expiryDate && expiryDate < todayISO) {
        effectiveStatus = 'Vencido';
      }
      const paymentMethod = q.payment_method || '50% de Entrada + 50% na Entrega';
      const modality = classifyPaymentModality(paymentMethod);
      const categories = Array.from(new Set(parsedItems.map((it) => it.category || 'Outros Serviços')));

      return {
        ...q,
        issueDate,
        issueMonth: issueDate ? issueDate.slice(0, 7) : '',
        effectiveStatus,
        paymentMethod,
        modality,
        total: Number(q.total) || 0,
        subtotal: Number(q.subtotal) || Number(q.total) || 0,
        discount: Number(q.discount) || 0,
        parsedItems,
        categories
      };
    });
  }, [quotes]);

  // Aplica filtros globais às Vendas
  const filteredSales = useMemo(() => {
    return enrichedSales.filter((s) => {
      if (dateRange.from && s.saleDate && s.saleDate < dateRange.from) return false;
      if (dateRange.to && s.saleDate && s.saleDate > dateRange.to) return false;
      if (modalityFilter !== 'ALL' && s.modality !== modalityFilter) return false;
      if (payStatusFilter !== 'ALL' && (s.payment_status || 'Pendente') !== payStatusFilter) return false;
      if (clientFilter !== 'ALL' && s.client_name !== clientFilter) return false;
      if (categoryFilter !== 'ALL' && !s.categories.includes(categoryFilter)) return false;
      return true;
    });
  }, [enrichedSales, dateRange, modalityFilter, payStatusFilter, clientFilter, categoryFilter]);

  // Aplica filtros globais aos Orçamentos
  const filteredQuotes = useMemo(() => {
    return enrichedQuotes.filter((q) => {
      if (dateRange.from && q.issueDate && q.issueDate < dateRange.from) return false;
      if (dateRange.to && q.issueDate && q.issueDate > dateRange.to) return false;
      if (modalityFilter !== 'ALL' && q.modality !== modalityFilter) return false;
      if (clientFilter !== 'ALL' && q.client_name !== clientFilter) return false;
      if (categoryFilter !== 'ALL' && !q.categories.includes(categoryFilter)) return false;
      return true;
    });
  }, [enrichedQuotes, dateRange, modalityFilter, clientFilter, categoryFilter]);

  // ==========================================================================
  // MOTOR ANALÍTICO COMPLETO (KPIs, FUNIL, CAIXA, CONCILIAÇÃO, DRE, ABC)
  // ==========================================================================
  const analytics = useMemo(() => {
    // 1. Orçamentos & Funil de Conversão
    const totalQuotesCount = filteredQuotes.length;
    const totalQuotesVal = filteredQuotes.reduce((acc, q) => acc + q.total, 0);
    const approvedQuotes = filteredQuotes.filter((q) => q.effectiveStatus === 'Aprovado' || q.sale_id);
    const pendingQuotes = filteredQuotes.filter((q) => q.effectiveStatus === 'Pendente');
    const expiredQuotes = filteredQuotes.filter((q) => q.effectiveStatus === 'Vencido' || q.effectiveStatus === 'Recusado');

    const approvedQuotesVal = approvedQuotes.reduce((acc, q) => acc + q.total, 0);
    const pendingQuotesVal = pendingQuotes.reduce((acc, q) => acc + q.total, 0);
    const expiredQuotesVal = expiredQuotes.reduce((acc, q) => acc + q.total, 0);

    const conversionRateCount = totalQuotesCount > 0 ? (approvedQuotes.length / totalQuotesCount) * 100 : 0;
    const conversionRateValue = totalQuotesVal > 0 ? (approvedQuotesVal / totalQuotesVal) * 100 : 0;

    // 2. Vendas & Financeiro
    const totalSalesCount = filteredSales.length;
    const grossRevenue = filteredSales.reduce((acc, s) => acc + s.grossTotal, 0);
    const totalDiscounts = filteredSales.reduce((acc, s) => acc + s.discount, 0);
    const netRevenue = filteredSales.reduce((acc, s) => acc + s.total, 0);
    const totalReceived = filteredSales.reduce((acc, s) => acc + s.paid, 0);
    const totalReceivable = filteredSales.reduce((acc, s) => acc + s.pending, 0);
    const totalCMV = filteredSales.reduce((acc, s) => acc + s.estimatedCost, 0);
    const grossProfit = netRevenue - totalCMV;
    const grossMarginPct = netRevenue > 0 ? (grossProfit / netRevenue) * 100 : 0;
    const receiptRatePct = netRevenue > 0 ? (totalReceived / netRevenue) * 100 : 0;
    const avgTicket = totalSalesCount > 0 ? netRevenue / totalSalesCount : 0;
    const totalM2 = filteredSales.reduce((acc, s) => acc + s.totalM2, 0);
    const deliveredSales = filteredSales.filter((s) => s.production_status === 'Entregue').length;
    const paidSales = filteredSales.filter((s) => s.payment_status === 'Pago').length;

    // 3. À Vista vs Parcelado vs Faturado
    const modalityBuckets = {
      'À Vista': { label: 'À Vista (Pix / Débito / 1x)', value: 0, count: 0, paid: 0, color: '#10b981' },
      'Parcelado / Sinal': { label: 'Parcelado / Entrada + Entrega', value: 0, count: 0, paid: 0, color: '#f97316' },
      'Faturado / Empenho': { label: 'Boleto Faturado / Empenho', value: 0, count: 0, paid: 0, color: '#a855f7' }
    };
    const methodMap = new Map();

    filteredSales.forEach((s) => {
      const b = modalityBuckets[s.modality] || modalityBuckets['À Vista'];
      b.value += s.total;
      b.count += 1;
      b.paid += s.paid;

      const mKey = s.paymentMethod || 'Não informado';
      const cur = methodMap.get(mKey) || { label: mKey, value: 0, paid: 0, pending: 0, count: 0, modality: s.modality };
      cur.value += s.total;
      cur.paid += s.paid;
      cur.pending += s.pending;
      cur.count += 1;
      methodMap.set(mKey, cur);
    });

    const modalityDistribution = Object.values(modalityBuckets);
    const paymentMethodsBreakdown = Array.from(methodMap.values()).sort((a, b) => b.value - a.value);

    // 4. Fluxo de Caixa Diário
    const dailyMap = new Map();
    filteredSales.forEach((s) => {
      const d = s.saleDate || 'Sem data';
      const cur = dailyMap.get(d) || {
        date: d,
        label: d !== 'Sem data' ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : 'N/D',
        fullLabel: formatDateBR(d),
        billed: 0,
        received: 0,
        pending: 0,
        count: 0,
        m2: 0
      };
      cur.billed += s.total;
      cur.received += s.paid;
      cur.pending += s.pending;
      cur.count += 1;
      cur.m2 += s.totalM2;
      dailyMap.set(d, cur);
    });
    const dailyFlow = Array.from(dailyMap.values()).sort((a, b) => a.date.localeCompare(b.date));

    // 5. Fluxo de Caixa Mensal + Comparativo Orçado vs Vendido por Mês
    const monthlyMap = new Map();
    const ensureMonth = (ym) => {
      if (!monthlyMap.has(ym)) {
        monthlyMap.set(ym, {
          month: ym,
          label: formatMonthLabel(ym),
          fullLabel: formatMonthLabel(ym),
          quoted: 0,
          quotesCount: 0,
          billed: 0,
          received: 0,
          pending: 0,
          discounts: 0,
          cost: 0,
          profit: 0,
          salesCount: 0,
          m2: 0
        });
      }
      return monthlyMap.get(ym);
    };

    filteredQuotes.forEach((q) => {
      if (!q.issueMonth) return;
      const m = ensureMonth(q.issueMonth);
      m.quoted += q.total;
      m.quotesCount += 1;
    });

    filteredSales.forEach((s) => {
      if (!s.saleMonth) return;
      const m = ensureMonth(s.saleMonth);
      m.billed += s.total;
      m.received += s.paid;
      m.pending += s.pending;
      m.discounts += s.discount;
      m.cost += s.estimatedCost;
      m.profit += s.grossProfit;
      m.salesCount += 1;
      m.m2 += s.totalM2;
    });

    const monthlyFlow = Array.from(monthlyMap.values()).sort((a, b) => a.month.localeCompare(b.month));
    // Calcula variação MoM (Mês contra Mês)
    const monthlyWithMoM = monthlyFlow.map((m, idx) => {
      const prev = idx > 0 ? monthlyFlow[idx - 1] : null;
      const momPct = prev && prev.billed > 0 ? ((m.billed - prev.billed) / prev.billed) * 100 : null;
      const convPct = m.quoted > 0 ? Math.min(100, (m.billed / m.quoted) * 100) : 0;
      return { ...m, momPct, convPct };
    });

    // 6. Status de Pagamento (Conciliação)
    const payStatusDist = [
      {
        label: 'Quitados (Pago)',
        value: filteredSales.filter((s) => s.payment_status === 'Pago').reduce((a, s) => a + s.total, 0),
        count: paidSales,
        color: '#10b981'
      },
      {
        label: 'Pagamento Parcial (Sinal)',
        value: filteredSales.filter((s) => s.payment_status === 'Parcial').reduce((a, s) => a + s.total, 0),
        count: filteredSales.filter((s) => s.payment_status === 'Parcial').length,
        color: '#f59e0b'
      },
      {
        label: 'Pendentes / A Receber',
        value: filteredSales.filter((s) => (s.payment_status || 'Pendente') === 'Pendente').reduce((a, s) => a + s.total, 0),
        count: filteredSales.filter((s) => (s.payment_status || 'Pendente') === 'Pendente').length,
        color: '#ef4444'
      }
    ];

    // 7. Status de Orçamentos (Distribuição)
    const quoteStatusDist = [
      { label: 'Aprovados (Convertidos)', value: approvedQuotesVal, count: approvedQuotes.length, color: '#10b981' },
      { label: 'Pendentes (Em Negociação)', value: pendingQuotesVal, count: pendingQuotes.length, color: '#f59e0b' },
      { label: 'Vencidos / Perdidos', value: expiredQuotesVal, count: expiredQuotes.length, color: '#ef4444' }
    ];

    // 8. Ranking de Produtos, Categorias e Volume m²
    const categoryMap = new Map();
    const productMap = new Map();

    filteredSales.forEach((s) => {
      s.parsedItems.forEach((it) => {
        const qty = Number(it.quantity) || 1;
        const m2 = it.calc_type === 'm2' ? (Number(it.m2) || (Number(it.width) * Number(it.height)) || 0) * qty : 0;
        const rev = Number(it.subtotal) || (Number(it.unit_price) || 0) * qty;
        const catRef =
          catalogMap.byId.get(String(it.item_id || it.id || '')) ||
          catalogMap.byName.get(String(it.name || '').toLowerCase().trim());
        const cat = it.category || catRef?.category || 'Outros Serviços';
        const unitCost = Number(it.cost) || Number(catRef?.cost) || 0;
        const cost = unitCost > 0
          ? (it.calc_type === 'm2' ? unitCost * (m2 || qty) : unitCost * qty)
          : rev * 0.4;

        // Categoria
        const cObj = categoryMap.get(cat) || { label: cat, value: 0, cost: 0, profit: 0, m2: 0, count: 0 };
        cObj.value += rev;
        cObj.cost += cost;
        cObj.profit += rev - cost;
        cObj.m2 += m2;
        cObj.count += qty;
        categoryMap.set(cat, cObj);

        // Produto
        const pName = it.name || 'Item Personalizado';
        const pObj = productMap.get(pName) || { name: pName, category: cat, revenue: 0, cost: 0, m2: 0, qty: 0, orders: 0 };
        pObj.revenue += rev;
        pObj.cost += cost;
        pObj.m2 += m2;
        pObj.qty += qty;
        pObj.orders += 1;
        productMap.set(pName, pObj);
      });
    });

    const categoriesBreakdown = Array.from(categoryMap.values()).sort((a, b) => b.value - a.value);
    const topProducts = Array.from(productMap.values()).sort((a, b) => b.revenue - a.revenue);

    // 9. Curva ABC de Clientes (LTV & Recorrência)
    const clientMap = new Map();
    filteredSales.forEach((s) => {
      const name = s.client_name || 'Cliente Balcão';
      const c = clientMap.get(name) || { name, revenue: 0, paid: 0, pending: 0, orders: 0, m2: 0, lastDate: '' };
      c.revenue += s.total;
      c.paid += s.paid;
      c.pending += s.pending;
      c.orders += 1;
      c.m2 += s.totalM2;
      if (s.saleDate > c.lastDate) c.lastDate = s.saleDate;
      clientMap.set(name, c);
    });
    const sortedClients = Array.from(clientMap.values()).sort((a, b) => b.revenue - a.revenue);
    const clientABC = sortedClients.reduce(
      (acc, c) => {
        const nextAccRev = acc.sum + c.revenue;
        const share = netRevenue > 0 ? (c.revenue / netRevenue) * 100 : 0;
        const cumShare = netRevenue > 0 ? (nextAccRev / netRevenue) * 100 : 100;
        const tier = cumShare <= 80 ? 'A' : cumShare <= 95 ? 'B' : 'C';
        acc.list.push({ ...c, share, cumShare, tier, avgTicket: c.orders > 0 ? c.revenue / c.orders : 0 });
        acc.sum = nextAccRev;
        return acc;
      },
      { sum: 0, list: [] }
    ).list;

    // 10. Desempenho por Vendedor
    const sellerMap = new Map();
    filteredQuotes.forEach((q) => {
      const name = q.seller_name || 'Comercial Mega Print';
      const s = sellerMap.get(name) || { name, quotes: 0, quotedVal: 0, sales: 0, soldVal: 0 };
      s.quotes += 1;
      s.quotedVal += q.total;
      sellerMap.set(name, s);
    });
    filteredSales.forEach((sale) => {
      const name = sale.seller_name || 'Comercial Mega Print';
      const s = sellerMap.get(name) || { name, quotes: 0, quotedVal: 0, sales: 0, soldVal: 0 };
      s.sales += 1;
      s.soldVal += sale.total;
      sellerMap.set(name, s);
    });
    const sellerPerformance = Array.from(sellerMap.values())
      .map((s) => ({
        ...s,
        conversion: s.quotes > 0 ? Math.min(100, (s.sales / s.quotes) * 100) : 0
      }))
      .sort((a, b) => b.soldVal - a.soldVal);

    // 11. Status da Esteira de Produção
    const prodStages = [
      { id: 'Aguardando Arte', label: '1. Aguardando Arte', color: '#f97316' },
      { id: 'Em Produção', label: '2. Na Máquina', color: '#38bdf8' },
      { id: 'Acabamento', label: '3. Acabamento', color: '#f59e0b' },
      { id: 'Pronto para Retirada', label: '4. Pronto p/ Retirada', color: '#10b981' },
      { id: 'Entregue', label: '5. Entregue', color: '#6366f1' }
    ].map((st) => {
      const list = filteredSales.filter((s) => (s.production_status || 'Aguardando Arte') === st.id);
      return {
        ...st,
        count: list.length,
        value: list.reduce((a, s) => a + s.total, 0),
        m2: list.reduce((a, s) => a + s.totalM2, 0)
      };
    });

    // 12. Insights Automáticos de Inteligência Comercial
    const insights = [];
    if (totalQuotesCount > 0) {
      if (conversionRateCount >= 50) {
        insights.push({
          tone: 'positive',
          title: 'Excelente Conversão Comercial',
          desc: `${conversionRateCount.toFixed(1)}% dos orçamentos viraram vendas (${approvedQuotes.length} de ${totalQuotesCount}). Seus preços e propostas estão muito aderentes.`
        });
      } else if (conversionRateCount > 0) {
        insights.push({
          tone: 'warning',
          title: 'Oportunidade em Orçamentos Pendentes',
          desc: `Taxa de conversão atual em ${conversionRateCount.toFixed(1)}%. Há ${pendingQuotes.length} orçamento(s) somando ${formatBRL(pendingQuotesVal)} aguardando follow-up.`
        });
      } else {
        insights.push({
          tone: 'info',
          title: 'Orçamentos Aguardando Aprovação',
          desc: `Existem ${totalQuotesCount} orçamento(s) emitidos (${formatBRL(totalQuotesVal)}) no período selecionado. Faça acompanhamento ativo via WhatsApp.`
        });
      }
    }

    const vistaVal = modalityBuckets['À Vista'].value;
    const parcVal = modalityBuckets['Parcelado / Sinal'].value + modalityBuckets['Faturado / Empenho'].value;
    if (netRevenue > 0) {
      const vistaPct = (vistaVal / netRevenue) * 100;
      insights.push({
        tone: vistaPct >= 50 ? 'positive' : 'info',
        title: vistaPct >= 50 ? 'Predominância de Vendas à Vista' : 'Predominância de Vendas Parceladas / Sinal',
        desc: `${vistaPct.toFixed(1)}% do faturamento (${formatBRL(vistaVal)}) foi fechado à vista e ${(100 - vistaPct).toFixed(1)}% (${formatBRL(parcVal)}) parcelado ou faturado.`
      });
    }

    if (totalReceivable > 0) {
      insights.push({
        tone: 'warning',
        title: 'Contas a Receber em Aberto',
        desc: `Existe um saldo de ${formatBRL(totalReceivable)} pendente de quitação (${(100 - receiptRatePct).toFixed(1)}% do faturado). Consulte a aba Conciliação para cobrar.`
      });
    }

    if (topProducts.length > 0) {
      insights.push({
        tone: 'positive',
        title: `Carro-Chefe: ${topProducts[0].name}`,
        desc: `Lidera o faturamento com ${formatBRL(topProducts[0].revenue)}${topProducts[0].m2 > 0 ? ` e ${topProducts[0].m2.toFixed(2)} m² impressos` : ''}.`
      });
    }

    return {
      totalQuotesCount,
      totalQuotesVal,
      approvedQuotes,
      pendingQuotes,
      expiredQuotes,
      approvedQuotesVal,
      pendingQuotesVal,
      expiredQuotesVal,
      conversionRateCount,
      conversionRateValue,
      totalSalesCount,
      grossRevenue,
      totalDiscounts,
      netRevenue,
      totalReceived,
      totalReceivable,
      totalCMV,
      grossProfit,
      grossMarginPct,
      receiptRatePct,
      avgTicket,
      totalM2,
      deliveredSales,
      paidSales,
      modalityDistribution,
      paymentMethodsBreakdown,
      dailyFlow,
      monthlyFlow: monthlyWithMoM,
      payStatusDist,
      quoteStatusDist,
      categoriesBreakdown,
      topProducts,
      clientABC,
      sellerPerformance,
      prodStages,
      insights
    };
  }, [filteredQuotes, filteredSales, catalogMap]);

  // ==========================================================================
  // EXPORTAÇÃO CSV (EXCEL) & IMPRESSÃO EXECUTIVA
  // ==========================================================================
  const handleExportCSV = () => {
    const sep = ';';
    let headers = [];
    let rows = [];
    let filename = `MegaPrint_Relatorio_${activeReport}_${new Date().toISOString().slice(0, 10)}.csv`;

    if (activeReport === 'cash_daily') {
      headers = ['Data', 'Pedidos', 'Faturado (R$)', 'Recebido (R$)', 'A Receber (R$)', 'Volume (m2)'];
      rows = analytics.dailyFlow.map((d) => [
        d.fullLabel,
        d.count,
        d.billed.toFixed(2).replace('.', ','),
        d.received.toFixed(2).replace('.', ','),
        d.pending.toFixed(2).replace('.', ','),
        d.m2.toFixed(2).replace('.', ',')
      ]);
    } else if (activeReport === 'cash_monthly') {
      headers = ['Mês', 'Orçamentos (R$)', 'Vendas (R$)', 'Recebido (R$)', 'A Receber (R$)', 'CMV Est. (R$)', 'Lucro Bruto (R$)', 'Conversão (%)', 'Volume (m2)'];
      rows = analytics.monthlyFlow.map((m) => [
        m.label,
        m.quoted.toFixed(2).replace('.', ','),
        m.billed.toFixed(2).replace('.', ','),
        m.received.toFixed(2).replace('.', ','),
        m.pending.toFixed(2).replace('.', ','),
        m.cost.toFixed(2).replace('.', ','),
        m.profit.toFixed(2).replace('.', ','),
        m.convPct.toFixed(1).replace('.', ','),
        m.m2.toFixed(2).replace('.', ',')
      ]);
    } else if (activeReport === 'dre') {
      headers = ['Linha DRE', 'Valor (R$)', '% Receita Líquida'];
      const base = analytics.netRevenue || 1;
      rows = [
        ['(+) Receita Bruta de Vendas', analytics.grossRevenue.toFixed(2).replace('.', ','), ((analytics.grossRevenue / base) * 100).toFixed(1).replace('.', ',')],
        ['(-) Descontos Comerciais Concedidos', (-analytics.totalDiscounts).toFixed(2).replace('.', ','), ((-analytics.totalDiscounts / base) * 100).toFixed(1).replace('.', ',')],
        ['(=) Receita Líquida Operacional', analytics.netRevenue.toFixed(2).replace('.', ','), '100,0'],
        ['(-) Custo de Materiais / Produção (CMV)', (-analytics.totalCMV).toFixed(2).replace('.', ','), ((-analytics.totalCMV / base) * 100).toFixed(1).replace('.', ',')],
        ['(=) Lucro Bruto / Margem de Contribuição', analytics.grossProfit.toFixed(2).replace('.', ','), analytics.grossMarginPct.toFixed(1).replace('.', ',')],
        ['Caixa Efetivamente Recebido', analytics.totalReceived.toFixed(2).replace('.', ','), analytics.receiptRatePct.toFixed(1).replace('.', ',')],
        ['Saldo a Receber (Em Aberto)', analytics.totalReceivable.toFixed(2).replace('.', ','), (100 - analytics.receiptRatePct).toFixed(1).replace('.', ',')]
      ];
    } else if (activeReport === 'production_abc') {
      headers = ['Cliente', 'Classe ABC', 'Pedidos', 'Faturamento (R$)', 'Ticket Médio (R$)', 'Participação (%)', 'Volume (m2)'];
      rows = analytics.clientABC.map((c) => [
        c.name,
        c.tier,
        c.orders,
        c.revenue.toFixed(2).replace('.', ','),
        c.avgTicket.toFixed(2).replace('.', ','),
        c.share.toFixed(1).replace('.', ','),
        c.m2.toFixed(2).replace('.', ',')
      ]);
    } else {
      headers = ['OS / Código', 'Data', 'Cliente', 'Modalidade', 'Forma de Pagamento', 'Status Pgto', 'Produção', 'Total (R$)', 'Recebido (R$)', 'Pendente (R$)', 'Metragem (m2)'];
      rows = filteredSales.map((s) => [
        s.code,
        formatDateBR(s.saleDate),
        s.client_name,
        s.modality,
        s.paymentMethod,
        s.payment_status || 'Pendente',
        s.production_status || 'Aguardando Arte',
        s.total.toFixed(2).replace('.', ','),
        s.paid.toFixed(2).replace('.', ','),
        s.pending.toFixed(2).replace('.', ','),
        s.totalM2.toFixed(2).replace('.', ',')
      ]);
    }

    const csvContent =
      '\uFEFF' +
      [headers.join(sep), ...rows.map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(sep))].join('\n');

    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handlePrintReport = () => {
    window.print();
  };

  const handleResetFilters = () => {
    setPeriodPreset('all');
    setDateFrom('');
    setDateTo('');
    setModalityFilter('ALL');
    setPayStatusFilter('ALL');
    setClientFilter('ALL');
    setCategoryFilter('ALL');
  };

  const hasActiveFilters =
    periodPreset !== 'all' ||
    modalityFilter !== 'ALL' ||
    payStatusFilter !== 'ALL' ||
    clientFilter !== 'ALL' ||
    categoryFilter !== 'ALL';

  // Menu de Relatórios (inspirado na referência do usuário + BI de Gráfica)
  const REPORT_NAV = [
    { id: 'overview', label: 'Visão Executiva & BI', sub: 'Painel geral 360°', icon: BarChart3 },
    { id: 'cash_daily', label: 'Fluxo de Caixa Diário', sub: 'Entradas e saldo por dia', icon: Banknote },
    { id: 'cash_monthly', label: 'Fluxo de Caixa Mensal', sub: 'Evolução e comparativo MoM', icon: Calendar },
    { id: 'reconciliation', label: 'Conciliação & Pagamentos', sub: 'À vista vs parcelado e saldos', icon: Landmark },
    { id: 'sales_funnel', label: 'Relatórios de Vendas', sub: 'Conversão, funil e orçamentos', icon: TrendingUp },
    { id: 'dre', label: 'DRE Gerencial', sub: 'Receita, CMV, descontos e lucro', icon: DollarSign },
    { id: 'production_abc', label: 'Produção, m² & Curva ABC', sub: 'Produtos, materiais e clientes', icon: Layers }
  ];

  return (
    <div className="mpr-root">
      {/* CABEÇALHO DO MÓDULO DE RELATÓRIOS */}
      <div className="mpr-header-bar">
        <div className="mpr-header-title">
          <div className="mpr-header-icon">
            <BarChart3 size={20} />
          </div>
          <div>
            <h2>Central de Relatórios &amp; Inteligência Comercial</h2>
            <p>Análises financeiras, conversão de orçamentos, conciliação bancária, DRE e produtividade gráfica em tempo real.</p>
          </div>
        </div>

        <div className="mpr-header-actions">
          <button type="button" className="mpr-btn-export" onClick={handleExportCSV} title="Baixar tabela atual para Excel (CSV)">
            <Download size={14} /> Exportar Excel (CSV)
          </button>
          <button type="button" className="mpr-btn-print" onClick={handlePrintReport} title="Imprimir ou salvar relatório em PDF">
            <Printer size={14} /> Imprimir / PDF
          </button>
        </div>
      </div>

      {/* BARRA DE FILTROS AVANÇADOS */}
      <div className="mpr-filters-panel">
        <div className="mpr-filters-row">
          <div className="mpr-filter-group">
            <label><Calendar size={12} /> Período</label>
            <div className="mpr-period-pills">
              {[
                { id: 'all', label: 'Tudo' },
                { id: 'today', label: 'Hoje' },
                { id: '7d', label: '7 Dias' },
                { id: '30d', label: '30 Dias' },
                { id: 'this_month', label: 'Este Mês' },
                { id: 'last_month', label: 'Mês Ant.' },
                { id: 'this_year', label: 'Ano' },
                { id: 'custom', label: 'Personalizado' }
              ].map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`mpr-period-pill ${periodPreset === p.id ? 'active' : ''}`}
                  onClick={() => setPeriodPreset(p.id)}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </div>

          {periodPreset === 'custom' && (
            <div className="mpr-custom-dates">
              <input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
              <span>até</span>
              <input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
            </div>
          )}
        </div>

        <div className="mpr-filters-selects">
          <div className="mpr-select-box">
            <CreditCard size={13} />
            <span>Modalidade:</span>
            <select value={modalityFilter} onChange={(e) => setModalityFilter(e.target.value)}>
              <option value="ALL">Todas (À Vista + Parcelado)</option>
              <option value="À Vista">À Vista (Pix / Débito / 1x)</option>
              <option value="Parcelado / Sinal">Parcelado / Entrada + Entrega</option>
              <option value="Faturado / Empenho">Boleto Faturado / Empenho</option>
            </select>
          </div>

          <div className="mpr-select-box">
            <Wallet size={13} />
            <span>Pagamento:</span>
            <select value={payStatusFilter} onChange={(e) => setPayStatusFilter(e.target.value)}>
              <option value="ALL">Todos os Status</option>
              <option value="Pago">Quitados (Pago)</option>
              <option value="Parcial">Parcial (Com Sinal)</option>
              <option value="Pendente">Pendentes (Em Aberto)</option>
            </select>
          </div>

          <div className="mpr-select-box">
            <Users size={13} />
            <span>Cliente:</span>
            <select value={clientFilter} onChange={(e) => setClientFilter(e.target.value)}>
              <option value="ALL">Todos os Clientes ({availableClients.length})</option>
              {availableClients.map((c) => (
                <option key={c} value={c}>{c}</option>
              ))}
            </select>
          </div>

          <div className="mpr-select-box">
            <Layers size={13} />
            <span>Categoria:</span>
            <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)}>
              <option value="ALL">Todas as Categorias</option>
              {availableCategories.map((cat) => (
                <option key={cat} value={cat}>{cat}</option>
              ))}
            </select>
          </div>

          {hasActiveFilters && (
            <button type="button" className="mpr-btn-reset" onClick={handleResetFilters}>
              <RotateCcw size={13} /> Limpar Filtros
            </button>
          )}
        </div>
      </div>

      {/* LAYOUT PRINCIPAL: MENU LATERAL DE RELATÓRIOS + ÁREA ANALÍTICA */}
      <div className="mpr-workspace">
        {/* SIDEBAR DE RELATÓRIOS */}
        <aside className="mpr-sidebar">
          <div className="mpr-sidebar-head">
            <SlidersHorizontal size={14} />
            <span>Relatórios Disponíveis</span>
          </div>
          <nav className="mpr-sidebar-nav">
            {REPORT_NAV.map((item) => {
              const Icon = item.icon;
              const isActive = activeReport === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  className={`mpr-nav-item ${isActive ? 'active' : ''}`}
                  onClick={() => setActiveReport(item.id)}
                >
                  <div className="mpr-nav-icon">
                    <Icon size={16} />
                  </div>
                  <div className="mpr-nav-text">
                    <strong>{item.label}</strong>
                    <span>{item.sub}</span>
                  </div>
                  <ChevronRight size={14} className="mpr-nav-arrow" />
                </button>
              );
            })}
          </nav>

          {/* Resumo Rápido Lateral */}
          <div className="mpr-sidebar-summary">
            <div className="mpr-sum-title">
              <Sparkles size={13} /> Raio-X do Filtro
            </div>
            <div className="mpr-sum-row">
              <span>Orçamentos</span>
              <strong>{analytics.totalQuotesCount}</strong>
            </div>
            <div className="mpr-sum-row">
              <span>Vendas Fechadas</span>
              <strong>{analytics.totalSalesCount}</strong>
            </div>
            <div className="mpr-sum-row">
              <span>Taxa Conversão</span>
              <strong className="text-emerald">{formatPct(analytics.conversionRateCount)}</strong>
            </div>
            <div className="mpr-sum-row">
              <span>Volume Impresso</span>
              <strong className="text-cyan">{analytics.totalM2.toFixed(2)} m²</strong>
            </div>
          </div>
        </aside>

        {/* CONTEÚDO ANALÍTICO */}
        <div className="mpr-content">
          {/* ============================================================== */}
          {/* 1. VISÃO EXECUTIVA & BI 360°                                   */}
          {/* ============================================================== */}
          {activeReport === 'overview' && (
            <div className="mpr-section-stack">
              {/* KPIs Executivos */}
              <div className="mpr-kpi-grid">
                <div className="mpr-kpi-card kpi-blue">
                  <div className="mpr-kpi-top">
                    <span>Faturamento Líquido</span>
                    <DollarSign size={16} />
                  </div>
                  <strong>{formatBRL(analytics.netRevenue)}</strong>
                  <small>{analytics.totalSalesCount} venda(s) • Ticket médio {formatBRL(analytics.avgTicket)}</small>
                </div>

                <div className="mpr-kpi-card kpi-emerald">
                  <div className="mpr-kpi-top">
                    <span>Caixa Recebido</span>
                    <Wallet size={16} />
                  </div>
                  <strong>{formatBRL(analytics.totalReceived)}</strong>
                  <small>{formatPct(analytics.receiptRatePct)} quitado • A receber: {formatBRL(analytics.totalReceivable)}</small>
                </div>

                <div className="mpr-kpi-card kpi-orange">
                  <div className="mpr-kpi-top">
                    <span>Conversão Orç. → Venda</span>
                    <Target size={16} />
                  </div>
                  <strong>{formatPct(analytics.conversionRateCount)}</strong>
                  <small>{analytics.approvedQuotes.length} de {analytics.totalQuotesCount} orçamentos aprovados</small>
                </div>

                <div className="mpr-kpi-card kpi-purple">
                  <div className="mpr-kpi-top">
                    <span>Lucro Bruto Estimado</span>
                    <TrendingUp size={16} />
                  </div>
                  <strong>{formatBRL(analytics.grossProfit)}</strong>
                  <small>Margem bruta de {formatPct(analytics.grossMarginPct)} • {analytics.totalM2.toFixed(2)} m²</small>
                </div>
              </div>

              {/* Insights Inteligentes */}
              {analytics.insights.length > 0 && (
                <div className="mpr-insights-grid">
                  {analytics.insights.map((ins, idx) => (
                    <div key={idx} className={`mpr-insight-card tone-${ins.tone}`}>
                      <div className="mpr-insight-dot" />
                      <div>
                        <strong>{ins.title}</strong>
                        <p>{ins.desc}</p>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              {/* Gráfico Principal Temporal: Orçado vs Faturado vs Recebido */}
              <div className="mpr-card">
                <div className="mpr-card-header">
                  <div>
                    <h3>Evolução Comparativa: Orçamentos vs Vendas vs Caixa Recebido</h3>
                    <p>Compare o volume orçado com o que efetivamente converteu em vendas e entrou em caixa mês a mês.</p>
                  </div>
                  <TimeChartSwitcher value={tsChartType} onChange={setTsChartType} />
                </div>
                <TimeSeriesChart
                  data={analytics.monthlyFlow}
                  series={[
                    { key: 'quoted', label: 'Orçamentos Emitidos', color: '#a855f7' },
                    { key: 'billed', label: 'Vendas Fechadas', color: '#38bdf8' },
                    { key: 'received', label: 'Caixa Recebido', color: '#10b981' }
                  ]}
                  mode={tsChartType}
                />
              </div>

              {/* Grade Dupla: À Vista vs Parcelado + Status de Orçamentos */}
              <div className="mpr-grid-2">
                <div className="mpr-card">
                  <div className="mpr-card-header">
                    <div>
                      <h3>À Vista vs Parcelado / Faturado</h3>
                      <p>Como seus clientes estão pagando pelos serviços gráficos.</p>
                    </div>
                    <DistChartSwitcher value={distChartType} onChange={setDistChartType} />
                  </div>
                  <DistributionChart
                    data={analytics.modalityDistribution}
                    mode={distChartType}
                    centerLabel="Vendas"
                  />
                </div>

                <div className="mpr-card">
                  <div className="mpr-card-header">
                    <div>
                      <h3>Efetividade dos Orçamentos</h3>
                      <p>Proporção financeira entre aprovados, pendentes e vencidos.</p>
                    </div>
                    <DistChartSwitcher value={distChartType} onChange={setDistChartType} />
                  </div>
                  <DistributionChart
                    data={analytics.quoteStatusDist}
                    mode={distChartType}
                    centerLabel="Orçado"
                  />
                </div>
              </div>

              {/* Grade Dupla: Categorias Mais Vendidas + Esteira de Produção */}
              <div className="mpr-grid-2">
                <div className="mpr-card">
                  <div className="mpr-card-header">
                    <div>
                      <h3>Faturamento por Categoria Gráfica</h3>
                      <p>Participação de cada linha de produto na receita.</p>
                    </div>
                  </div>
                  <DistributionChart
                    data={analytics.categoriesBreakdown}
                    mode="bars"
                  />
                </div>

                <div className="mpr-card">
                  <div className="mpr-card-header">
                    <div>
                      <h3>Distribuição da Produção Atual</h3>
                      <p>Pedidos e valor em cada estágio da gráfica.</p>
                    </div>
                  </div>
                  <DistributionChart
                    data={analytics.prodStages}
                    mode={distChartType}
                    centerLabel="Em Linha"
                  />
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* 2. FLUXO DE CAIXA DIÁRIO                                       */}
          {/* ============================================================== */}
          {activeReport === 'cash_daily' && (
            <div className="mpr-section-stack">
              <div className="mpr-kpi-grid">
                <div className="mpr-kpi-card kpi-blue">
                  <div className="mpr-kpi-top">
                    <span>Total Faturado (Período)</span>
                    <DollarSign size={16} />
                  </div>
                  <strong>{formatBRL(analytics.netRevenue)}</strong>
                  <small>{analytics.dailyFlow.length} dia(s) com movimentação</small>
                </div>
                <div className="mpr-kpi-card kpi-emerald">
                  <div className="mpr-kpi-top">
                    <span>Entradas Confirmadas</span>
                    <CheckCircle size={16} />
                  </div>
                  <strong>{formatBRL(analytics.totalReceived)}</strong>
                  <small>Média diária: {formatBRL(analytics.dailyFlow.length ? analytics.totalReceived / analytics.dailyFlow.length : 0)}</small>
                </div>
                <div className="mpr-kpi-card kpi-orange">
                  <div className="mpr-kpi-top">
                    <span>Saldo a Receber</span>
                    <Clock size={16} />
                  </div>
                  <strong>{formatBRL(analytics.totalReceivable)}</strong>
                  <small>{formatPct(100 - analytics.receiptRatePct)} ainda em aberto</small>
                </div>
                <div className="mpr-kpi-card kpi-purple">
                  <div className="mpr-kpi-top">
                    <span>Média de Vendas / Dia</span>
                    <Activity size={16} />
                  </div>
                  <strong>{formatBRL(analytics.dailyFlow.length ? analytics.netRevenue / analytics.dailyFlow.length : 0)}</strong>
                  <small>{analytics.totalSalesCount} pedido(s) registrados</small>
                </div>
              </div>

              <div className="mpr-card">
                <div className="mpr-card-header">
                  <div>
                    <h3>Fluxo de Caixa Diário — Faturado vs Recebido vs Pendente</h3>
                    <p>Acompanhe dia a dia o volume vendido versus o dinheiro que efetivamente entrou no caixa.</p>
                  </div>
                  <TimeChartSwitcher value={tsChartType} onChange={setTsChartType} />
                </div>
                <TimeSeriesChart
                  data={analytics.dailyFlow}
                  series={[
                    { key: 'billed', label: 'Vendas do Dia', color: '#38bdf8' },
                    { key: 'received', label: 'Recebido no Dia', color: '#10b981' },
                    { key: 'pending', label: 'A Receber', color: '#f97316' }
                  ]}
                  mode={tsChartType}
                  height={270}
                />
              </div>

              <div className="mpr-card">
                <div className="mpr-card-header">
                  <div>
                    <h3>Extrato Analítico Diário</h3>
                    <p>Detalhamento consolidado por data de venda.</p>
                  </div>
                </div>
                <div className="mpr-table-wrap">
                  <table className="mpr-table">
                    <thead>
                      <tr>
                        <th>Data</th>
                        <th>Pedidos</th>
                        <th>Metragem (m²)</th>
                        <th>Faturado</th>
                        <th>Recebido (Caixa)</th>
                        <th>A Receber</th>
                        <th>% Quitação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.dailyFlow.length === 0 ? (
                        <tr><td colSpan={7} className="mpr-td-empty">Nenhuma venda encontrada para o período filtrado.</td></tr>
                      ) : (
                        [...analytics.dailyFlow].reverse().map((d) => {
                          const pct = d.billed > 0 ? (d.received / d.billed) * 100 : 0;
                          return (
                            <tr key={d.date}>
                              <td><strong>{d.fullLabel}</strong></td>
                              <td>{d.count}</td>
                              <td>{d.m2 > 0 ? `${d.m2.toFixed(2)} m²` : '—'}</td>
                              <td><strong>{formatBRL(d.billed)}</strong></td>
                              <td className="text-emerald"><strong>{formatBRL(d.received)}</strong></td>
                              <td className={d.pending > 0 ? 'text-orange' : 'text-muted'}>{formatBRL(d.pending)}</td>
                              <td>
                                <span className={`mpr-badge ${pct >= 99.9 ? 'bg-emerald' : pct > 0 ? 'bg-amber' : 'bg-red'}`}>
                                  {pct.toFixed(0)}%
                                </span>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* 3. FLUXO DE CAIXA MENSAL                                       */}
          {/* ============================================================== */}
          {activeReport === 'cash_monthly' && (
            <div className="mpr-section-stack">
              <div className="mpr-card">
                <div className="mpr-card-header">
                  <div>
                    <h3>Fluxo de Caixa Mensal &amp; Comparativo de Lucratividade</h3>
                    <p>Visualize a evolução mensal do Faturamento, Caixa Recebido e Lucro Bruto Estimado.</p>
                  </div>
                  <TimeChartSwitcher value={tsChartType} onChange={setTsChartType} />
                </div>
                <TimeSeriesChart
                  data={analytics.monthlyFlow}
                  series={[
                    { key: 'billed', label: 'Faturamento Mensal', color: '#38bdf8' },
                    { key: 'received', label: 'Caixa Recebido', color: '#10b981' },
                    { key: 'profit', label: 'Lucro Bruto Est.', color: '#a855f7' }
                  ]}
                  mode={tsChartType}
                  height={280}
                />
              </div>

              <div className="mpr-card">
                <div className="mpr-card-header">
                  <div>
                    <h3>Tabela Comparativa Mês a Mês (MoM)</h3>
                    <p>Desempenho mensal com taxa de crescimento, conversão de orçamentos e volume de m².</p>
                  </div>
                </div>
                <div className="mpr-table-wrap">
                  <table className="mpr-table">
                    <thead>
                      <tr>
                        <th>Mês/Ano</th>
                        <th>Orçamentos</th>
                        <th>Vendas</th>
                        <th>Recebido</th>
                        <th>Pendente</th>
                        <th>Lucro Bruto</th>
                        <th>Conv. %</th>
                        <th>Vol. m²</th>
                        <th>Var. MoM</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.monthlyFlow.length === 0 ? (
                        <tr><td colSpan={9} className="mpr-td-empty">Sem histórico mensal no período filtrado.</td></tr>
                      ) : (
                        [...analytics.monthlyFlow].reverse().map((m) => (
                          <tr key={m.month}>
                            <td><strong>{m.label}</strong></td>
                            <td>{formatBRL(m.quoted)} <small className="text-muted">({m.quotesCount})</small></td>
                            <td><strong>{formatBRL(m.billed)}</strong> <small className="text-muted">({m.salesCount})</small></td>
                            <td className="text-emerald"><strong>{formatBRL(m.received)}</strong></td>
                            <td className={m.pending > 0 ? 'text-orange' : 'text-muted'}>{formatBRL(m.pending)}</td>
                            <td className="text-purple"><strong>{formatBRL(m.profit)}</strong></td>
                            <td>
                              <span className="mpr-badge bg-cyan">{m.convPct.toFixed(1)}%</span>
                            </td>
                            <td>{m.m2 > 0 ? `${m.m2.toFixed(1)} m²` : '—'}</td>
                            <td>
                              {m.momPct === null ? (
                                <span className="text-muted">—</span>
                              ) : m.momPct >= 0 ? (
                                <span className="mpr-trend up"><ArrowUpRight size={13} /> +{m.momPct.toFixed(1)}%</span>
                              ) : (
                                <span className="mpr-trend down"><ArrowDownRight size={13} /> {m.momPct.toFixed(1)}%</span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* 4. CONCILIAÇÃO BANCÁRIA & FORMAS DE PAGAMENTO                  */}
          {/* ============================================================== */}
          {activeReport === 'reconciliation' && (
            <div className="mpr-section-stack">
              <div className="mpr-kpi-grid">
                <div className="mpr-kpi-card kpi-emerald">
                  <div className="mpr-kpi-top">
                    <span>Total Conciliado (Recebido)</span>
                    <CheckCircle size={16} />
                  </div>
                  <strong>{formatBRL(analytics.totalReceived)}</strong>
                  <small>{analytics.paidSales} venda(s) 100% quitadas</small>
                </div>

                <div className="mpr-kpi-card kpi-orange">
                  <div className="mpr-kpi-top">
                    <span>Contas a Receber (Em Aberto)</span>
                    <AlertTriangle size={16} />
                  </div>
                  <strong>{formatBRL(analytics.totalReceivable)}</strong>
                  <small>Diferença entre vendido e recebido</small>
                </div>

                <div className="mpr-kpi-card kpi-blue">
                  <div className="mpr-kpi-top">
                    <span>Vendas À Vista</span>
                    <Banknote size={16} />
                  </div>
                  <strong>{formatBRL(analytics.modalityDistribution[0]?.value || 0)}</strong>
                  <small>{analytics.modalityDistribution[0]?.count || 0} pedido(s) à vista</small>
                </div>

                <div className="mpr-kpi-card kpi-purple">
                  <div className="mpr-kpi-top">
                    <span>Parcelado / Sinal / Faturado</span>
                    <CreditCard size={16} />
                  </div>
                  <strong>
                    {formatBRL(
                      (analytics.modalityDistribution[1]?.value || 0) +
                      (analytics.modalityDistribution[2]?.value || 0)
                    )}
                  </strong>
                  <small>
                    {(analytics.modalityDistribution[1]?.count || 0) +
                     (analytics.modalityDistribution[2]?.count || 0)} pedido(s) a prazo/sinal
                  </small>
                </div>
              </div>

              <div className="mpr-grid-2">
                <div className="mpr-card">
                  <div className="mpr-card-header">
                    <div>
                      <h3>À Vista vs Parcelado vs Faturado</h3>
                      <p>Distribuição do faturamento por modalidade de pagamento.</p>
                    </div>
                    <DistChartSwitcher value={distChartType} onChange={setDistChartType} />
                  </div>
                  <DistributionChart
                    data={analytics.modalityDistribution}
                    mode={distChartType}
                    centerLabel="Total"
                  />
                </div>

                <div className="mpr-card">
                  <div className="mpr-card-header">
                    <div>
                      <h3>Status de Liquidação (Conciliação)</h3>
                      <p>Pedidos quitados, com sinal parcial e pendentes.</p>
                    </div>
                    <DistChartSwitcher value={distChartType} onChange={setDistChartType} />
                  </div>
                  <DistributionChart
                    data={analytics.payStatusDist}
                    mode={distChartType}
                    centerLabel="Conciliação"
                  />
                </div>
              </div>

              {/* Detalhamento por Forma de Pagamento Exata */}
              <div className="mpr-card">
                <div className="mpr-card-header">
                  <div>
                    <h3>Quebra Detalhada por Meio de Pagamento</h3>
                    <p>Compare exatamente Pix, Débito, Crédito 1x/3x/6x, 50%+50%, Boleto e Empenho.</p>
                  </div>
                </div>
                <div className="mpr-table-wrap">
                  <table className="mpr-table">
                    <thead>
                      <tr>
                        <th>Forma de Pagamento</th>
                        <th>Modalidade</th>
                        <th>Pedidos</th>
                        <th>Volume Vendido</th>
                        <th>Já Recebido</th>
                        <th>Pendente</th>
                        <th>Participação</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.paymentMethodsBreakdown.length === 0 ? (
                        <tr><td colSpan={7} className="mpr-td-empty">Nenhuma venda registrada no filtro atual.</td></tr>
                      ) : (
                        analytics.paymentMethodsBreakdown.map((pm) => {
                          const share = analytics.netRevenue > 0 ? (pm.value / analytics.netRevenue) * 100 : 0;
                          return (
                            <tr key={pm.label}>
                              <td><strong>{pm.label}</strong></td>
                              <td>
                                <span className={`mpr-badge ${pm.modality === 'À Vista' ? 'bg-emerald' : pm.modality === 'Parcelado / Sinal' ? 'bg-amber' : 'bg-purple'}`}>
                                  {pm.modality}
                                </span>
                              </td>
                              <td>{pm.count}</td>
                              <td><strong>{formatBRL(pm.value)}</strong></td>
                              <td className="text-emerald">{formatBRL(pm.paid)}</td>
                              <td className={pm.pending > 0 ? 'text-orange' : 'text-muted'}>{formatBRL(pm.pending)}</td>
                              <td><strong>{share.toFixed(1)}%</strong></td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Lista de Conciliação de Saldos em Aberto */}
              <div className="mpr-card">
                <div className="mpr-card-header">
                  <div>
                    <h3>Conciliação de Pedidos com Saldo em Aberto</h3>
                    <p>Pedidos com pagamento pendente ou apenas sinal pago — pronto para conferência bancária e cobrança.</p>
                  </div>
                </div>
                <div className="mpr-table-wrap">
                  <table className="mpr-table">
                    <thead>
                      <tr>
                        <th>OS</th>
                        <th>Data</th>
                        <th>Cliente</th>
                        <th>Condição</th>
                        <th>Total</th>
                        <th>Pago</th>
                        <th>Saldo Devedor</th>
                        <th>Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredSales.filter((s) => s.pending > 0.01).length === 0 ? (
                        <tr>
                          <td colSpan={8} className="mpr-td-empty text-emerald">
                            ✅ Parabéns! Todos os pedidos do período filtrado estão 100% quitados e conciliados.
                          </td>
                        </tr>
                      ) : (
                        filteredSales
                          .filter((s) => s.pending > 0.01)
                          .sort((a, b) => b.pending - a.pending)
                          .map((s) => (
                            <tr key={s.id}>
                              <td><strong className="text-cyan">#{s.code}</strong></td>
                              <td>{formatDateBR(s.saleDate)}</td>
                              <td><strong>{s.client_name}</strong></td>
                              <td>{s.paymentMethod}</td>
                              <td>{formatBRL(s.total)}</td>
                              <td className="text-emerald">{formatBRL(s.paid)}</td>
                              <td className="text-orange"><strong>{formatBRL(s.pending)}</strong></td>
                              <td>
                                <span className={`mpr-badge ${s.payment_status === 'Parcial' ? 'bg-amber' : 'bg-red'}`}>
                                  {s.payment_status || 'Pendente'}
                                </span>
                              </td>
                            </tr>
                          ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* 5. RELATÓRIOS DE VENDAS & FUNIL DE ORÇAMENTOS                  */}
          {/* ============================================================== */}
          {activeReport === 'sales_funnel' && (
            <div className="mpr-section-stack">
              {/* Funil Visual de Conversão Comercial */}
              <div className="mpr-card">
                <div className="mpr-card-header">
                  <div>
                    <h3>Funil de Evolução: Orçamento → Venda → Quitação → Entrega</h3>
                    <p>Avalie se os orçamentos emitidos estão gerando negócios reais e onde está o maior gargalo comercial.</p>
                  </div>
                </div>

                <div className="mpr-funnel">
                  {[
                    {
                      step: '1. Orçamentos Emitidos',
                      count: analytics.totalQuotesCount,
                      value: analytics.totalQuotesVal,
                      pct: 100,
                      color: '#a855f7'
                    },
                    {
                      step: '2. Orçamentos Aprovados (Vendas)',
                      count: analytics.approvedQuotes.length,
                      value: analytics.approvedQuotesVal,
                      pct: analytics.conversionRateCount,
                      color: '#38bdf8'
                    },
                    {
                      step: '3. Pedidos Quitados (Pagos)',
                      count: analytics.paidSales,
                      value: analytics.totalReceived,
                      pct: analytics.totalSalesCount > 0 ? (analytics.paidSales / analytics.totalSalesCount) * 100 : 0,
                      color: '#10b981'
                    },
                    {
                      step: '4. Pedidos Entregues ao Cliente',
                      count: analytics.deliveredSales,
                      value: filteredSales.filter((s) => s.production_status === 'Entregue').reduce((a, s) => a + s.total, 0),
                      pct: analytics.totalSalesCount > 0 ? (analytics.deliveredSales / analytics.totalSalesCount) * 100 : 0,
                      color: '#f97316'
                    }
                  ].map((f, idx) => (
                    <div key={f.step} className="mpr-funnel-row">
                      <div className="mpr-funnel-info">
                        <strong>{f.step}</strong>
                        <span>{f.count} registro(s) • <strong>{formatBRL(f.value)}</strong></span>
                      </div>
                      <div className="mpr-funnel-bar-wrap">
                        <div
                          className="mpr-funnel-bar"
                          style={{
                            width: `${Math.max(8, idx === 0 ? 100 : f.pct)}%`,
                            background: `linear-gradient(90deg, ${f.color}, ${f.color}bb)`
                          }}
                        >
                          <span>{f.pct.toFixed(1)}%</span>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mpr-grid-2">
                <div className="mpr-card">
                  <div className="mpr-card-header">
                    <div>
                      <h3>Status dos Orçamentos (Valor R$)</h3>
                      <p>Compare volume aprovado, em aberto e vencido/perdido.</p>
                    </div>
                    <DistChartSwitcher value={distChartType} onChange={setDistChartType} />
                  </div>
                  <DistributionChart
                    data={analytics.quoteStatusDist}
                    mode={distChartType}
                    centerLabel="Orçamentos"
                  />
                </div>

                <div className="mpr-card">
                  <div className="mpr-card-header">
                    <div>
                      <h3>Desempenho por Vendedor / Consultor</h3>
                      <p>Taxa de conversão e faturamento individual da equipe comercial.</p>
                    </div>
                  </div>
                  <div className="mpr-table-wrap">
                    <table className="mpr-table">
                      <thead>
                        <tr>
                          <th>Vendedor</th>
                          <th>Orçamentos</th>
                          <th>Vendas</th>
                          <th>Conversão</th>
                          <th>Vendido</th>
                        </tr>
                      </thead>
                      <tbody>
                        {analytics.sellerPerformance.length === 0 ? (
                          <tr><td colSpan={5} className="mpr-td-empty">Sem dados comerciais no período.</td></tr>
                        ) : (
                          analytics.sellerPerformance.map((sp) => (
                            <tr key={sp.name}>
                              <td><strong>{sp.name}</strong></td>
                              <td>{sp.quotes} <small className="text-muted">({formatCompactBRL(sp.quotedVal)})</small></td>
                              <td>{sp.sales}</td>
                              <td>
                                <span className={`mpr-badge ${sp.conversion >= 50 ? 'bg-emerald' : sp.conversion >= 25 ? 'bg-amber' : 'bg-red'}`}>
                                  {sp.conversion.toFixed(1)}%
                                </span>
                              </td>
                              <td><strong className="text-cyan">{formatBRL(sp.soldVal)}</strong></td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>

              {/* Comparativo Temporal Orçamentos vs Vendas */}
              <div className="mpr-card">
                <div className="mpr-card-header">
                  <div>
                    <h3>Comparativo Temporal: Propostas Emitidas vs Vendas Aprovadas</h3>
                    <p>Acompanhe a tração comercial da gráfica ao longo dos meses.</p>
                  </div>
                  <TimeChartSwitcher value={tsChartType} onChange={setTsChartType} />
                </div>
                <TimeSeriesChart
                  data={analytics.monthlyFlow}
                  series={[
                    { key: 'quoted', label: 'Valor Orçado', color: '#a855f7' },
                    { key: 'billed', label: 'Valor Vendido', color: '#10b981' }
                  ]}
                  mode={tsChartType}
                />
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* 6. DRE GERENCIAL (DEMONSTRATIVO DE RESULTADO DO EXERCÍCIO)     */}
          {/* ============================================================== */}
          {activeReport === 'dre' && (
            <div className="mpr-section-stack">
              <div className="mpr-kpi-grid">
                <div className="mpr-kpi-card kpi-blue">
                  <div className="mpr-kpi-top">
                    <span>Receita Bruta</span>
                    <DollarSign size={16} />
                  </div>
                  <strong>{formatBRL(analytics.grossRevenue)}</strong>
                  <small>Antes dos descontos comerciais</small>
                </div>
                <div className="mpr-kpi-card kpi-orange">
                  <div className="mpr-kpi-top">
                    <span>Descontos &amp; CMV</span>
                    <TrendingDown size={16} />
                  </div>
                  <strong>{formatBRL(analytics.totalDiscounts + analytics.totalCMV)}</strong>
                  <small>Desc: {formatBRL(analytics.totalDiscounts)} • CMV: {formatBRL(analytics.totalCMV)}</small>
                </div>
                <div className="mpr-kpi-card kpi-emerald">
                  <div className="mpr-kpi-top">
                    <span>Lucro Bruto (Margem)</span>
                    <TrendingUp size={16} />
                  </div>
                  <strong>{formatBRL(analytics.grossProfit)}</strong>
                  <small>Margem de contribuição: {formatPct(analytics.grossMarginPct)}</small>
                </div>
                <div className="mpr-kpi-card kpi-purple">
                  <div className="mpr-kpi-top">
                    <span>Eficiência de Caixa</span>
                    <Percent size={16} />
                  </div>
                  <strong>{formatPct(analytics.receiptRatePct)}</strong>
                  <small>{formatBRL(analytics.totalReceived)} efetivamente em conta</small>
                </div>
              </div>

              {/* Tabela Estruturada de DRE */}
              <div className="mpr-card">
                <div className="mpr-card-header">
                  <div>
                    <h3>DRE — Demonstrativo Gerencial de Resultado (Mega Print)</h3>
                    <p>Estrutura contábil simplificada cruzando faturamento, descontos concedidos e custo unitário/m² do catálogo de insumos.</p>
                  </div>
                </div>

                <div className="mpr-dre-table-wrap">
                  <table className="mpr-dre-table">
                    <thead>
                      <tr>
                        <th>Estrutura do Resultado</th>
                        <th style={{ textAlign: 'right' }}>Valor (R$)</th>
                        <th style={{ textAlign: 'right' }}>AV % (s/ Rec. Líq.)</th>
                      </tr>
                    </thead>
                    <tbody>
                      <tr className="dre-row-highlight">
                        <td><strong>(+) RECEITA BRUTA DE VENDAS &amp; SERVIÇOS</strong></td>
                        <td style={{ textAlign: 'right' }}><strong>{formatBRL(analytics.grossRevenue)}</strong></td>
                        <td style={{ textAlign: 'right' }}>
                          {analytics.netRevenue > 0 ? formatPct((analytics.grossRevenue / analytics.netRevenue) * 100) : '0.0%'}
                        </td>
                      </tr>
                      <tr className="dre-row-deduct">
                        <td style={{ paddingLeft: '1.8rem' }}>(-) Descontos Comerciais Concedidos em Propostas</td>
                        <td style={{ textAlign: 'right' }}>- {formatBRL(analytics.totalDiscounts)}</td>
                        <td style={{ textAlign: 'right' }}>
                          {analytics.netRevenue > 0 ? `-${formatPct((analytics.totalDiscounts / analytics.netRevenue) * 100)}` : '0.0%'}
                        </td>
                      </tr>
                      <tr className="dre-row-subtotal">
                        <td><strong>(=) RECEITA LÍQUIDA OPERACIONAL</strong></td>
                        <td style={{ textAlign: 'right' }}><strong>{formatBRL(analytics.netRevenue)}</strong></td>
                        <td style={{ textAlign: 'right' }}><strong>100.0%</strong></td>
                      </tr>
                      <tr className="dre-row-deduct">
                        <td style={{ paddingLeft: '1.8rem' }}>(-) Custo de Materiais / Produção Gráfica (CMV Catálogo)</td>
                        <td style={{ textAlign: 'right' }}>- {formatBRL(analytics.totalCMV)}</td>
                        <td style={{ textAlign: 'right' }}>
                          {analytics.netRevenue > 0 ? `-${formatPct((analytics.totalCMV / analytics.netRevenue) * 100)}` : '0.0%'}
                        </td>
                      </tr>
                      <tr className="dre-row-profit">
                        <td><strong>(=) LUCRO BRUTO / MARGEM DE CONTRIBUIÇÃO</strong></td>
                        <td style={{ textAlign: 'right' }}><strong>{formatBRL(analytics.grossProfit)}</strong></td>
                        <td style={{ textAlign: 'right' }}><strong>{formatPct(analytics.grossMarginPct)}</strong></td>
                      </tr>
                      <tr className="dre-row-divider">
                        <td colSpan={3}><strong>REGIME DE CAIXA (REALIZAÇÃO FINANCEIRA)</strong></td>
                      </tr>
                      <tr>
                        <td style={{ paddingLeft: '1.8rem' }}>• Entradas Efetivamente Recebidas no Período</td>
                        <td style={{ textAlign: 'right' }} className="text-emerald"><strong>{formatBRL(analytics.totalReceived)}</strong></td>
                        <td style={{ textAlign: 'right' }}>{formatPct(analytics.receiptRatePct)}</td>
                      </tr>
                      <tr>
                        <td style={{ paddingLeft: '1.8rem' }}>• Contas a Receber em Aberto (Crédito / Parcelas / Sinais)</td>
                        <td style={{ textAlign: 'right' }} className="text-orange"><strong>{formatBRL(analytics.totalReceivable)}</strong></td>
                        <td style={{ textAlign: 'right' }}>{formatPct(100 - analytics.receiptRatePct)}</td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Rentabilidade por Categoria Gráfica */}
              <div className="mpr-card">
                <div className="mpr-card-header">
                  <div>
                    <h3>Margem &amp; Rentabilidade por Categoria de Material</h3>
                    <p>Descubra quais linhas da gráfica trazem maior margem de lucro líquido.</p>
                  </div>
                </div>
                <div className="mpr-table-wrap">
                  <table className="mpr-table">
                    <thead>
                      <tr>
                        <th>Categoria</th>
                        <th>Receita</th>
                        <th>Custo (CMV)</th>
                        <th>Lucro Bruto</th>
                        <th>Margem %</th>
                        <th>Volume m²</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.categoriesBreakdown.length === 0 ? (
                        <tr><td colSpan={6} className="mpr-td-empty">Sem vendas categorizadas no filtro atual.</td></tr>
                      ) : (
                        analytics.categoriesBreakdown.map((c) => {
                          const margin = c.value > 0 ? (c.profit / c.value) * 100 : 0;
                          return (
                            <tr key={c.label}>
                              <td><strong>{c.label}</strong></td>
                              <td>{formatBRL(c.value)}</td>
                              <td className="text-muted">{formatBRL(c.cost)}</td>
                              <td className="text-emerald"><strong>{formatBRL(c.profit)}</strong></td>
                              <td>
                                <span className={`mpr-badge ${margin >= 50 ? 'bg-emerald' : margin >= 30 ? 'bg-cyan' : 'bg-amber'}`}>
                                  {margin.toFixed(1)}%
                                </span>
                              </td>
                              <td>{c.m2 > 0 ? `${c.m2.toFixed(2)} m²` : '—'}</td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* ============================================================== */}
          {/* 7. PRODUÇÃO, METRAGEM m², PRODUTOS & CURVA ABC DE CLIENTES     */}
          {/* ============================================================== */}
          {activeReport === 'production_abc' && (
            <div className="mpr-section-stack">
              <div className="mpr-grid-2">
                <div className="mpr-card">
                  <div className="mpr-card-header">
                    <div>
                      <h3>Volume Impresso por Categoria (m²)</h3>
                      <p>Consumo de mídia e substratos em metros quadrados.</p>
                    </div>
                    <DistChartSwitcher value={distChartType} onChange={setDistChartType} />
                  </div>
                  <DistributionChart
                    data={analytics.categoriesBreakdown.map((c) => ({ ...c, value: c.m2 }))}
                    mode={distChartType}
                    valueFormatter={(v) => `${(Number(v) || 0).toFixed(2)} m²`}
                    centerLabel="Total m²"
                    emptyText="Sem itens calculados em m² neste período"
                  />
                </div>

                <div className="mpr-card">
                  <div className="mpr-card-header">
                    <div>
                      <h3>Esteira de Produção (Por Estágio)</h3>
                      <p>Distribuição financeira dos pedidos em cada fase produtiva.</p>
                    </div>
                    <DistChartSwitcher value={distChartType} onChange={setDistChartType} />
                  </div>
                  <DistributionChart
                    data={analytics.prodStages}
                    mode={distChartType}
                    centerLabel="Produção"
                  />
                </div>
              </div>

              {/* Top Produtos / Serviços */}
              <div className="mpr-card">
                <div className="mpr-card-header">
                  <div>
                    <h3>Ranking de Produtos &amp; Serviços Mais Rentáveis</h3>
                    <p>Materiais campeões em faturamento, pedidos e área impressa.</p>
                  </div>
                </div>
                <div className="mpr-table-wrap">
                  <table className="mpr-table">
                    <thead>
                      <tr>
                        <th>#</th>
                        <th>Produto / Serviço</th>
                        <th>Categoria</th>
                        <th>Qtd / Peças</th>
                        <th>Área (m²)</th>
                        <th>Faturamento</th>
                        <th>Lucro Est.</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.topProducts.length === 0 ? (
                        <tr><td colSpan={7} className="mpr-td-empty">Sem produtos vendidos no período filtrado.</td></tr>
                      ) : (
                        analytics.topProducts.slice(0, 15).map((p, idx) => (
                          <tr key={p.name}>
                            <td><strong>{idx + 1}º</strong></td>
                            <td><strong>{p.name}</strong></td>
                            <td><span className="mpr-badge bg-slate">{p.category}</span></td>
                            <td>{p.qty}</td>
                            <td>{p.m2 > 0 ? <strong className="text-cyan">{p.m2.toFixed(2)} m²</strong> : '—'}</td>
                            <td><strong>{formatBRL(p.revenue)}</strong></td>
                            <td className="text-emerald"><strong>{formatBRL(p.revenue - p.cost)}</strong></td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Curva ABC de Clientes */}
              <div className="mpr-card">
                <div className="mpr-card-header">
                  <div>
                    <h3>Curva ABC de Clientes (Fidelidade &amp; LTV)</h3>
                    <p>Classificação Pareto: Classe A (até 80% da receita), Classe B (80-95%), Classe C (restante).</p>
                  </div>
                </div>
                <div className="mpr-table-wrap">
                  <table className="mpr-table">
                    <thead>
                      <tr>
                        <th>Classe</th>
                        <th>Cliente / Empresa</th>
                        <th>Pedidos</th>
                        <th>Faturamento Total</th>
                        <th>Ticket Médio</th>
                        <th>Participação</th>
                        <th>Volume m²</th>
                        <th>Última Compra</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.clientABC.length === 0 ? (
                        <tr><td colSpan={8} className="mpr-td-empty">Sem compras de clientes no período filtrado.</td></tr>
                      ) : (
                        analytics.clientABC.map((c) => (
                          <tr key={c.name}>
                            <td>
                              <span className={`mpr-abc-pill tier-${c.tier.toLowerCase()}`}>
                                {c.tier === 'A' && <Award size={11} />} Classe {c.tier}
                              </span>
                            </td>
                            <td><strong>{c.name}</strong></td>
                            <td>{c.orders}</td>
                            <td><strong className="text-cyan">{formatBRL(c.revenue)}</strong></td>
                            <td>{formatBRL(c.avgTicket)}</td>
                            <td><strong>{c.share.toFixed(1)}%</strong></td>
                            <td>{c.m2 > 0 ? `${c.m2.toFixed(2)} m²` : '—'}</td>
                            <td>{formatDateBR(c.lastDate)}</td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
