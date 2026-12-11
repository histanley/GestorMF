import React, { useEffect, useState } from 'react';
import {
  X,
  Printer,
  Sparkles,
  Scissors,
  PackageCheck,
  CheckCheck,
  Calendar,
  User,
  Phone,
  FileText,
  Layers,
  Ruler,
  Package,
  Flame,
  Clock,
  ExternalLink,
  ZoomIn,
  Tag,
} from 'lucide-react';
import './MegaPrintProductionTvDashboard.css';

const MODAL_STAGES = [
  { id: 'Aguardando Arte', label: 'Arte', icon: Sparkles },
  { id: 'Em Produção', label: 'Impressão', icon: Printer },
  { id: 'Acabamento', label: 'Acabamento', icon: Scissors },
  { id: 'Pronto para Retirada', label: 'Pronto', icon: PackageCheck },
  { id: 'Entregue', label: 'Entregue', icon: CheckCheck },
];

function formatDateBR(dateStr) {
  if (!dateStr) return '';
  const parts = String(dateStr).split('T')[0].split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return dateStr;
}

function isImageArtUrl(url) {
  if (!url || typeof url !== 'string') return false;
  if (url.startsWith('data:image/')) return true;
  return Boolean(url.match(/\.(jpeg|jpg|gif|png|webp|svg)($|\?)/i));
}

function formatCmDimensions(wMeters, hMeters) {
  const wCm = Math.round(Number(wMeters) * 100);
  const hCm = Math.round(Number(hMeters) * 100);
  if (!wCm || !hCm) return '';
  return `${wCm}cm × ${hCm}cm`;
}

export default function MegaPrintOrderDetailModal({
  order,
  onClose,
  lightMode = false,
  showFinancials = false,
}) {
  const [zoomArt, setZoomArt] = useState(false);

  useEffect(() => {
    if (!order) return undefined;
    const onKey = (e) => {
      if (e.key === 'Escape') {
        if (zoomArt) setZoomArt(false);
        else onClose?.();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [order, zoomArt, onClose]);

  if (!order) return null;

  const parsedItems = Array.isArray(order.parsedItems)
    ? order.parsedItems
    : Array.isArray(order.items)
      ? order.items
      : typeof order.items_json === 'string'
        ? (() => {
            try {
              return JSON.parse(order.items_json);
            } catch {
              return [];
            }
          })()
        : [];

  let totalM2 = 0;
  let totalUnits = 0;
  parsedItems.forEach((it) => {
    const qty = Number(it.quantity) || 1;
    totalUnits += qty;
    const w = Number(it.width) || 0;
    const h = Number(it.height) || 0;
    const unitM2 = Number(it.m2) || (w > 0 && h > 0 ? w * h : 0);
    if (it.calc_type === 'm2' || unitM2 > 0) {
      totalM2 += unitM2 * qty;
    }
  });

  const currentStatus = order.production_status || 'Em Produção';
  const stageIdx = Math.max(
    0,
    MODAL_STAGES.findIndex((s) => s.id === currentStatus)
  );
  const hasImageArt = isImageArtUrl(order.art_url);
  const cleanPhone = String(order.client_phone || '').replace(/\D/g, '');

  return (
    <div
      className={`mpod-overlay ${lightMode ? 'is-light' : ''}`}
      onClick={() => onClose?.()}
      role="dialog"
      aria-modal="true"
    >
      <div className="mpod-modal" onClick={(e) => e.stopPropagation()}>
        <div className="mpod-cmyk-bar" />

        {/* Cabeçalho Moderno */}
        <header className="mpod-header">
          <div className="mpod-header-left">
            <span className="mpod-os-pill">#{order.code}</span>
            {order.priorityLabel && (
              <span className={`mpod-prio-pill ${order.priorityClass || 'prio-normal'}`}>
                {order.priorityLevel === 1 && <Flame size={13} />}
                {order.priorityLabel}
              </span>
            )}
            <span className="mpod-stage-current">{currentStatus}</span>
          </div>

          <button
            type="button"
            className="mpod-close-btn"
            onClick={() => onClose?.()}
            title="Fechar (Esc)"
          >
            <X size={18} />
          </button>
        </header>

        {/* Trilha de Progresso Compacta */}
        <div className="mpod-stepper">
          {MODAL_STAGES.map((st, idx) => {
            const Icon = st.icon;
            const isDone = idx < stageIdx;
            const isCurrent = idx === stageIdx;
            return (
              <div
                key={st.id}
                className={`mpod-step ${isDone ? 'is-done' : ''} ${isCurrent ? 'is-current' : ''}`}
              >
                <span className="mpod-step-dot">
                  <Icon size={13} />
                </span>
                <span className="mpod-step-lbl">{st.label}</span>
              </div>
            );
          })}
        </div>

        {/* Corpo Rolável */}
        <div className="mpod-body">
          {/* Resumo Rápido do Pedido */}
          <div className="mpod-meta-grid">
            <div className="mpod-meta-card">
              <span className="mpod-meta-lbl">
                <User size={12} /> Cliente
              </span>
              <strong className="mpod-meta-val">{order.client_name || 'Cliente'}</strong>
              {order.client_phone && (
                <a
                  href={`https://wa.me/55${cleanPhone}`}
                  target="_blank"
                  rel="noreferrer"
                  className="mpod-meta-sub mpod-phone-link"
                >
                  <Phone size={11} /> {order.client_phone}
                </a>
              )}
            </div>

            <div className="mpod-meta-card">
              <span className="mpod-meta-lbl">
                <Calendar size={12} /> Prazo de Entrega
              </span>
              <strong className="mpod-meta-val is-accent">
                {formatDateBR(order.delivery_date) || 'A combinar'}
              </strong>
              <span className="mpod-meta-sub">
                {order.delivery_deadline || (order.sale_date ? `Pedido em ${formatDateBR(order.sale_date)}` : 'Fluxo padrão')}
              </span>
            </div>

            <div className="mpod-meta-card">
              <span className="mpod-meta-lbl">
                <Layers size={12} /> Volume de Produção
              </span>
              <strong className="mpod-meta-val">
                {parsedItems.length} {parsedItems.length === 1 ? 'item' : 'itens'} ({totalUnits} un.)
              </strong>
              <span className="mpod-meta-sub">
                {totalM2 > 0 ? `📐 ${totalM2.toFixed(2)} m² no total` : 'Produção unitária'}
              </span>
            </div>

            <div className="mpod-meta-card">
              <span className="mpod-meta-lbl">
                <Clock size={12} /> Atendimento
              </span>
              <strong className="mpod-meta-val">
                {order.seller_name || 'Equipe Mega Print'}
              </strong>
              <span className="mpod-meta-sub">
                {showFinancials && order.total
                  ? `${Number(order.total).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })} • ${order.payment_status || 'Pendente'}`
                  : order.sale_type || 'Sob Encomenda'}
              </span>
            </div>
          </div>

          {/* Lista Detalhada de Produtos e Especificações Técnicas */}
          <div className="mpod-section">
            <div className="mpod-section-head">
              <h3>
                <Package size={15} /> Produtos &amp; Especificações de Produção ({parsedItems.length})
              </h3>
            </div>

            <div className="mpod-products-stack">
              {parsedItems.length === 0 ? (
                <div className="mpod-empty-prod">Nenhum item detalhado neste pedido.</div>
              ) : (
                parsedItems.map((it, idx) => {
                  const qty = Number(it.quantity) || 1;
                  const w = Number(it.width) || 0;
                  const h = Number(it.height) || 0;
                  const unitM2 = Number(it.m2) || (w > 0 && h > 0 ? w * h : 0);
                  const lineM2 = it.calc_type === 'm2' || unitM2 > 0 ? unitM2 * qty : 0;
                  const cmText = w > 0 && h > 0 ? formatCmDimensions(w, h) : '';
                  const finishText = it.finishing || it.description || '';

                  return (
                    <div key={`mpod-it-${idx}`} className="mpod-prod-card">
                      <div className="mpod-prod-card-top">
                        <span className="mpod-qty-badge">{qty}x</span>
                        <div className="mpod-prod-title-col">
                          <strong>{it.name || 'Produto Gráfico'}</strong>
                          {it.category && (
                            <span className="mpod-prod-cat">
                              <Tag size={10} /> {it.category}
                            </span>
                          )}
                        </div>
                        {lineM2 > 0 && (
                          <span className="mpod-m2-total-badge">
                            <Ruler size={12} /> {lineM2.toFixed(2)} m²
                          </span>
                        )}
                      </div>

                      {(w > 0 || unitM2 > 0 || finishText) && (
                        <div className="mpod-prod-specs-grid">
                          {w > 0 && h > 0 && (
                            <div className="mpod-spec-box">
                              <span>Medidas (L × A)</span>
                              <strong>
                                {w}m × {h}m {cmText ? <small>({cmText})</small> : null}
                              </strong>
                            </div>
                          )}
                          {unitM2 > 0 && qty > 1 && (
                            <div className="mpod-spec-box">
                              <span>Área por Peça</span>
                              <strong>{unitM2.toFixed(2)} m² / un.</strong>
                            </div>
                          )}
                          {finishText && (
                            <div className="mpod-spec-box is-wide">
                              <span>Acabamento / Detalhes Técnicos</span>
                              <strong>{finishText}</strong>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Arte Gráfica & Observações */}
          {(order.art_url || order.notes) && (
            <div className="mpod-bottom-split">
              {order.art_url && (
                <div className="mpod-art-panel">
                  <span className="mpod-sub-lbl">Arte Gráfica Anexada</span>
                  {hasImageArt ? (
                    <div
                      className="mpod-art-preview"
                      onClick={() => setZoomArt(true)}
                      title="Clique para ampliar a arte"
                    >
                      <img src={order.art_url} alt={`Arte #${order.code}`} />
                      <span className="mpod-art-zoom-pill">
                        <ZoomIn size={13} /> Ampliar Arte
                      </span>
                    </div>
                  ) : (
                    <a
                      href={order.art_url}
                      target="_blank"
                      rel="noreferrer"
                      className="mpod-art-cloud-btn"
                    >
                      <ExternalLink size={15} /> Abrir Arquivo / Link da Arte na Nuvem
                    </a>
                  )}
                </div>
              )}

              {order.notes && (
                <div className="mpod-notes-panel">
                  <span className="mpod-sub-lbl">
                    <FileText size={12} /> Observações do Pedido
                  </span>
                  <p>{order.notes}</p>
                </div>
              )}
            </div>
          )}
        </div>

        <footer className="mpod-footer">
          <button type="button" className="mpod-btn-close" onClick={() => onClose?.()}>
            Fechar Detalhes
          </button>
        </footer>
      </div>

      {zoomArt && hasImageArt && (
        <div
          className="mptv-lightbox"
          onClick={(e) => {
            e.stopPropagation();
            setZoomArt(false);
          }}
        >
          <img src={order.art_url} alt={`Arte Ampliada #${order.code}`} />
        </div>
      )}
    </div>
  );
}
