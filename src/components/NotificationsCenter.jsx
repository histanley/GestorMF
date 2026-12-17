import React, { useState, useMemo, useRef } from 'react';
import {
  Bell,
  CheckCheck,
  Trash2,
  X,
  MapPin,
  Fuel,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  Clock,
  Lock,
  Send,
  Mail,
  Users,
  User,
  Flame,
  Package,
  Search,
  Printer,
  Calendar,
} from 'lucide-react';
import { normalizeRole, ROLES } from '../utils/auth';

/**
 * Identifica se uma notificação pertence ao módulo Mega Print (pedidos, prazos, arte, fila).
 */
export function isMegaPrintNotification(n) {
  if (!n) return false;
  if (
    n.type === 'megaprint' ||
    n.type === 'megaprint_order' ||
    n.type === 'megaprint_deadline'
  ) {
    return true;
  }
  if (n.megaPrintSaleId || n.megaPrintQuoteId || n.megaPrintCategory) {
    return true;
  }
  if (n.type === 'mission' || n.missionId || n.megaPrintAssignedMission) {
    return false;
  }
  const text = `${n.title || ''} ${n.message || ''} ${n.description || ''} ${n.details || ''}`.toLowerCase();
  return /mega\s*print|\b#?mp-\d|fila\s+de\s+produ[çc][ãa]o|gr[áa]fica\s+cmyk/.test(text);
}

/**
 * Identifica notificações operacionais da MegaFilmes (missões, mapas, viaturas, combustível,
 * pós-produção de vídeo e aluguéis) para impedir vazamento aos colaboradores da Mega Print.
 */
export function isMegaFilmesOperationalNotification(n) {
  if (!n) return false;
  if (
    n.missionId ||
    n.vehicleId ||
    n.rentalId ||
    n.type === 'mission' ||
    n.type === 'fuel' ||
    n.type === 'rental'
  ) {
    return true;
  }
  if (isMegaPrintNotification(n)) return false;

  const combined = `${n.title || ''} ${n.message || ''} ${n.description || ''} ${n.details || ''}`.toLowerCase();
  return (
    /#mis-/.test(combined) ||
    /\bmiss[ãa]o\b|\bmiss[õo]es\b/.test(combined) ||
    /\bpauta\b|\bpautas\b/.test(combined) ||
    /\bviatura\b|\bviaturas\b|\bfrota\b/.test(combined) ||
    /\bcombust[íi]vel\b|\btanque\b|\babastec|\bbateria baixa\b/.test(combined) ||
    /\bp[óo]s-produ[çc][ãa]o\b|\bedi[çc][ãa]o conclu[íi]da\b|\beditor\b/.test(combined) ||
    /\baluguel\b|\balugu[ée]is\b|\bloca[çc][ãa]o\b|\bloca[çc][õo]es\b|\btotem\b|plataforma\s*360|360[º°]/.test(combined) ||
    /\bmapa\b|\bsa[íi]da prevista\b/.test(combined)
  );
}

/**
 * Regra única de visibilidade por perfil usada tanto no badge quanto na Central de Notificações.
 */
export function isNotificationVisibleForUser(n, options = {}) {
  if (!n) return false;
  const {
    isMegaPrintOnly = false,
    canSeeRentals = true,
    assignedMissionIds = null,
    currentUserId = null,
  } = options;

  if (isMegaPrintOnly) {
    if (isMegaPrintNotification(n)) return true;

    // Permite notificações de missão exclusivamente se o colaborador Mega Print fizer parte dela
    if ((n.type === 'mission' || n.missionId) && !n.vehicleId && !n.rentalId) {
      if (assignedMissionIds instanceof Set) {
        return assignedMissionIds.has(String(n.missionId));
      }
      if (n.megaPrintAssignedMission && n.assignedUserId && currentUserId) {
        return String(n.assignedUserId) === String(currentUserId);
      }
      return false;
    }

    if (n.type === 'system_message' && !isMegaFilmesOperationalNotification(n)) {
      return true;
    }
    return false;
  }

  if (!canSeeRentals && (n.type === 'rental' || n.rentalId)) {
    return false;
  }

  return true;
}

/**
 * Categorização inteligente de notificações para roteamento nos filtros.
 */
export function getNotificationCategory(n) {
  if (!n) return 'messages';

  if (isMegaPrintNotification(n)) {
    return 'megaprint';
  }

  if (n.type === 'fuel' || n.vehicleId) {
    return 'fuel';
  }

  if (n.type === 'rental' || n.rentalId) {
    return 'rental';
  }

  if (n.type === 'mission' || n.type === 'extra_hours' || n.missionId) {
    return 'mission';
  }

  if (n.type === 'system_message') {
    const t = String(n.title || '').toLowerCase();
    const msg = String(n.message || n.description || '').toLowerCase();
    const combined = `${t} ${msg}`;

    if (
      combined.includes('aluguel') ||
      combined.includes('aluguéis') ||
      combined.includes('locação') ||
      combined.includes('devolução')
    ) {
      return 'rental';
    }
    if (
      combined.includes('frota') ||
      combined.includes('combustível') ||
      combined.includes('viatura') ||
      combined.includes('bateria') ||
      combined.includes('reserva') ||
      combined.includes('abastec')
    ) {
      return 'fuel';
    }
    if (
      combined.includes('missão') ||
      combined.includes('pauta') ||
      combined.includes('pós-produção') ||
      combined.includes('edição') ||
      combined.includes('mapa') ||
      combined.includes('#mis-') ||
      combined.includes('reaberta') ||
      combined.includes('hora extra') ||
      combined.includes('horas extras') ||
      combined.includes('prorrogação')
    ) {
      return 'mission';
    }
    return 'messages';
  }

  return 'messages';
}

export function getMegaPrintSubCategory(n) {
  if (!n) return 'order';
  if (n.type === 'megaprint_deadline' || n.megaPrintCategory === 'deadline') {
    return 'deadline';
  }
  return 'order';
}

/**
 * Verifica se a notificação representa uma pendência operacional ativa.
 */
export function isNotificationPending(n, isNotificationLocked) {
  if (!n) return false;
  if (n.isResolved) return false;

  if (isMegaPrintNotification(n)) {
    if (getMegaPrintSubCategory(n) === 'deadline') return true;
    return !n.read;
  }

  const lockStatus = isNotificationLocked ? isNotificationLocked(n) : { locked: false };
  if (lockStatus.locked) return true;

  if (n.type === 'fuel' || n.vehicleId) return true;
  if (n.type === 'rental' || n.rentalId) return true;
  if (n.type === 'extra_hours') return true;
  if (n.type === 'system_message' && n.priority === 'URGENT' && !n.read) return true;

  return false;
}

export default function NotificationsCenter({
  notifications = [],
  currentUser = null,
  isMegaPrintOnly = false,
  assignedMissionIds = null,
  onClose,
  onMarkAsRead,
  onMarkAllAsRead,
  onClearAll,
  onDeleteNotification,
  isNotificationLocked,
  onSelectNotification,
  canSendMessage = false,
  onOpenSendMessage,
}) {
  const [filter, setFilter] = useState('all');
  const [searchTerm, setSearchTerm] = useState('');
  const segmentedBarRef = useRef(null);

  const normalizedRole = normalizeRole(currentUser?.role);
  const canSeeRentals =
    !isMegaPrintOnly &&
    (normalizedRole === ROLES.ADMIN || normalizedRole === ROLES.MANAGER);

  // Restringe rigidamente as notificações exibidas conforme perfil do usuário
  const visibleNotifications = useMemo(() => {
    return notifications.filter((n) =>
      isNotificationVisibleForUser(n, {
        isMegaPrintOnly,
        canSeeRentals,
        assignedMissionIds,
        currentUserId: currentUser?.id,
      })
    );
  }, [notifications, isMegaPrintOnly, canSeeRentals, assignedMissionIds, currentUser?.id]);

  // Ordenação inteligente: Prioriza não lidas, urgentes/prazos críticos e recentes
  const sortedNotifications = useMemo(() => {
    return [...visibleNotifications].sort((a, b) => {
      if (Boolean(a.read) !== Boolean(b.read)) {
        return a.read ? 1 : -1;
      }
      const aUrgent = a.priority === 'URGENT' || a.megaPrintUrgency === 'overdue' ? 1 : 0;
      const bUrgent = b.priority === 'URGENT' || b.megaPrintUrgency === 'overdue' ? 1 : 0;
      if (aUrgent !== bUrgent) return bUrgent - aUrgent;
      return (b.timestamp || 0) - (a.timestamp || 0);
    });
  }, [visibleNotifications]);

  // Contagens por categoria para as abas
  const stats = useMemo(() => {
    let unread = 0;
    let pending = 0;
    let mission = 0;
    let messages = 0;
    let fuel = 0;
    let rental = 0;
    let mpOrders = 0;
    let mpDeadlines = 0;

    visibleNotifications.forEach((n) => {
      if (!n.read) unread++;
      if (isNotificationPending(n, isNotificationLocked)) pending++;

      const cat = getNotificationCategory(n);
      if (cat === 'megaprint') {
        if (getMegaPrintSubCategory(n) === 'deadline') {
          mpDeadlines++;
        } else {
          mpOrders++;
        }
      } else if (cat === 'mission') {
        mission++;
      } else if (cat === 'fuel') {
        fuel++;
      } else if (cat === 'rental') {
        rental++;
      } else {
        messages++;
      }
    });

    return {
      total: visibleNotifications.length,
      unread,
      pending,
      mission,
      messages,
      fuel,
      rental,
      mpOrders,
      mpDeadlines,
    };
  }, [visibleNotifications, isNotificationLocked]);

  // Filtragem combinada por aba + busca textual
  const filteredNotifications = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();

    return sortedNotifications.filter((n) => {
      let passesFilter = true;
      if (filter === 'unread') {
        passesFilter = !n.read;
      } else if (filter === 'pending') {
        passesFilter = isNotificationPending(n, isNotificationLocked);
      } else if (filter === 'mp_orders') {
        passesFilter =
          getNotificationCategory(n) === 'megaprint' &&
          getMegaPrintSubCategory(n) === 'order';
      } else if (filter === 'mp_deadlines') {
        passesFilter =
          getNotificationCategory(n) === 'megaprint' &&
          getMegaPrintSubCategory(n) === 'deadline';
      } else if (filter !== 'all') {
        passesFilter = getNotificationCategory(n) === filter;
      }

      if (!passesFilter) return false;
      if (!query) return true;

      const haystack = [
        n.title,
        n.message,
        n.description,
        n.details,
        n.senderName,
        n.recipientName,
        n.megaPrintCode,
        n.megaPrintClient,
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return haystack.includes(query);
    });
  }, [sortedNotifications, filter, searchTerm, isNotificationLocked]);

  const filterTabs = useMemo(() => {
    if (isMegaPrintOnly) {
      const mpTabs = [
        { id: 'all', label: 'Todas', count: stats.total, icon: Bell },
        {
          id: 'unread',
          label: 'Não lidas',
          count: stats.unread,
          accent: stats.unread > 0 ? 'unread' : '',
        },
        {
          id: 'mp_orders',
          label: 'Pedidos',
          count: stats.mpOrders,
          icon: Printer,
          accent: stats.mpOrders > 0 ? 'megaprint' : '',
        },
        {
          id: 'mp_deadlines',
          label: 'Prazos',
          count: stats.mpDeadlines,
          icon: Calendar,
          accent: stats.mpDeadlines > 0 ? 'pending' : '',
        },
      ];
      if (stats.mission > 0) {
        mpTabs.push({
          id: 'mission',
          label: 'Missões',
          count: stats.mission,
          icon: MapPin,
          accent: 'megaprint',
        });
      }
      mpTabs.push({ id: 'messages', label: 'Avisos', count: stats.messages, icon: Mail });
      return mpTabs;
    }

    const tabs = [
      { id: 'all', label: 'Todas', count: stats.total, icon: Bell },
      {
        id: 'unread',
        label: 'Não lidas',
        count: stats.unread,
        accent: stats.unread > 0 ? 'unread' : '',
      },
      {
        id: 'pending',
        label: 'Pendências',
        count: stats.pending,
        icon: AlertTriangle,
        accent: stats.pending > 0 ? 'pending' : '',
      },
      { id: 'mission', label: 'Missões', count: stats.mission, icon: MapPin },
      { id: 'messages', label: 'Avisos', count: stats.messages, icon: Mail },
      { id: 'fuel', label: 'Frota', count: stats.fuel, icon: Fuel },
    ];

    if (canSeeRentals) {
      tabs.push({ id: 'rental', label: 'Aluguéis', count: stats.rental, icon: Package });
    }

    return tabs;
  }, [isMegaPrintOnly, canSeeRentals, stats]);

  const formatTimeAgo = (timestamp) => {
    if (!timestamp) return 'Agora';
    const diff = Date.now() - timestamp;
    if (diff < 60000) return 'Agora';
    const mins = Math.floor(diff / 60000);
    if (mins < 60) return `${mins} min`;
    const hours = Math.floor(mins / 60);
    if (hours < 24) return `${hours}h`;
    const days = Math.floor(hours / 24);
    if (days < 7) return `${days}d`;
    return new Date(timestamp).toLocaleDateString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
    });
  };

  const getCategoryMeta = (n) => {
    const cat = getNotificationCategory(n);
    if (cat === 'megaprint') {
      const sub = getMegaPrintSubCategory(n);
      if (sub === 'deadline') {
        const isOverdue = n.megaPrintUrgency === 'overdue';
        return {
          label: isOverdue ? 'Prazo Atrasado' : n.megaPrintUrgency === 'today' ? 'Entrega Hoje' : 'Prazo',
          tone: isOverdue ? 'danger' : 'warning',
          icon: <Clock size={16} />,
          cta: 'Ver prazo na fila',
        };
      }
      return {
        label: 'Mega Print',
        tone: 'megaprint',
        icon: <Printer size={16} />,
        cta: 'Abrir na fila de produção',
      };
    }

    if (cat === 'fuel') {
      return {
        label: 'Frota',
        tone: n.isResolved ? 'success' : 'warning',
        icon: <Fuel size={16} />,
        cta: 'Abrir gestão da frota',
      };
    }

    if (cat === 'rental') {
      return {
        label: 'Aluguéis',
        tone: 'purple',
        icon: <Package size={16} />,
        cta: 'Ver equipamentos & locações',
      };
    }

    if (cat === 'mission') {
      const isDirectMissionCard = isMegaPrintOnly || n.megaPrintAssignedMission;
      return {
        label: isDirectMissionCard ? 'Escala · Missão' : 'Missão',
        tone: n.isResolved ? 'success' : 'info',
        icon: <MapPin size={16} />,
        cta: isDirectMissionCard ? 'Abrir detalhes da missão' : 'Visualizar missão no mapa',
      };
    }

    if (n.priority === 'URGENT') {
      return {
        label: 'Urgente',
        tone: 'danger',
        icon: <Flame size={16} />,
        cta: null,
      };
    }

    return {
      label: 'Comunicado',
      tone: 'message',
      icon: <Mail size={16} />,
      cta: null,
    };
  };

  const handleTabsWheel = (e) => {
    if (!segmentedBarRef.current) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      segmentedBarRef.current.scrollLeft += e.deltaY;
    }
  };

  return (
    <div
      className="notifications-dropdown-panel notif-modern-panel"
      onClick={(e) => e.stopPropagation()}
    >
      {/* Cabeçalho limpo e alinhado */}
      <div className="notif-modern-header">
        <div className="notif-modern-header-left">
          <div className={`notif-modern-icon-badge ${stats.unread > 0 ? 'has-unread' : ''}`}>
            <Bell size={16} />
            {stats.unread > 0 && <span className="notif-modern-pulse-dot" />}
          </div>
          <div className="notif-modern-title-stack">
            <h3 className="notif-modern-title">
              {isMegaPrintOnly ? 'Notificações Mega Print' : 'Central de Notificações'}
            </h3>
            <span className={`notif-modern-subtitle ${stats.unread > 0 ? 'has-unread' : ''}`}>
              {stats.unread > 0
                ? `${stats.unread} não lida${stats.unread > 1 ? 's' : ''}`
                : 'Tudo em dia'}
              {stats.total > 0 ? ` · ${stats.total} no total` : ''}
            </span>
          </div>
        </div>

        <div className="notif-modern-header-actions">
          {canSendMessage && (
            <button
              type="button"
              className="notif-modern-action-cta"
              onClick={onOpenSendMessage}
              title="Enviar comunicado ou mensagem para a equipe"
            >
              <Send size={13} />
              <span>Enviar</span>
            </button>
          )}

          {stats.unread > 0 && (
            <button
              type="button"
              className="notif-modern-icon-btn"
              onClick={onMarkAllAsRead}
              title="Marcar todas como lidas"
              aria-label="Marcar todas como lidas"
            >
              <CheckCheck size={15} />
            </button>
          )}

          {visibleNotifications.length > 0 && (
            <button
              type="button"
              className="notif-modern-icon-btn is-danger"
              onClick={onClearAll}
              title="Limpar notificações resolvidas"
              aria-label="Limpar notificações"
            >
              <Trash2 size={15} />
            </button>
          )}

          <button
            type="button"
            className="notif-modern-icon-btn"
            onClick={onClose}
            title="Fechar painel"
            aria-label="Fechar"
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* Abas de filtro enxutas em linha única */}
      <div className="notif-modern-tabs-wrapper">
        <div
          className="notif-modern-tabs"
          ref={segmentedBarRef}
          onWheel={handleTabsWheel}
          role="tablist"
        >
          {filterTabs.map((tab) => {
            const TabIcon = tab.icon;
            const isActive = filter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                className={`notif-modern-tab ${isActive ? 'is-active' : ''} ${tab.accent ? `accent-${tab.accent}` : ''}`}
                onClick={() => setFilter(tab.id)}
              >
                {TabIcon && <TabIcon size={12} className="notif-modern-tab-icon" />}
                <span>{tab.label}</span>
                <span className="notif-modern-tab-count">{tab.count}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Campo de Busca minimalista */}
      <div className="notif-modern-search-wrap">
        <div className="notif-modern-search-box">
          <Search size={14} className="notif-modern-search-icon" />
          <input
            type="text"
            className="notif-modern-search-input"
            placeholder={
              isMegaPrintOnly
                ? 'Buscar por pedido #OS, cliente, prazo ou aviso...'
                : 'Buscar por pauta, viatura, colaborador ou código...'
            }
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
          {searchTerm && (
            <button
              type="button"
              className="notif-modern-search-clear"
              onClick={() => setSearchTerm('')}
              title="Limpar busca"
              aria-label="Limpar busca"
            >
              <X size={13} />
            </button>
          )}
        </div>
      </div>

      {/* Lista de Notificações */}
      <div className="notif-modern-list">
        {filteredNotifications.length === 0 ? (
          <div className="notif-modern-empty">
            <div className="notif-modern-empty-icon">
              <CheckCircle2 size={24} />
            </div>
            <strong>
              {searchTerm
                ? 'Nenhum resultado encontrado'
                : filter === 'unread'
                ? 'Tudo lido por aqui'
                : filter === 'pending' || filter === 'mp_deadlines'
                ? 'Nenhuma pendência em aberto'
                : filter === 'mp_orders'
                ? 'Sem notificações de pedidos'
                : 'Nenhuma notificação'}
            </strong>
            <p>
              {searchTerm
                ? `Nada corresponde a "${searchTerm}".`
                : isMegaPrintOnly
                ? 'Novos pedidos realizados e alertas de prazos da Mega Print aparecerão aqui.'
                : 'Novas pautas, comunicados da gestão e alertas operacionais aparecerão aqui.'}
            </p>
          </div>
        ) : (
          filteredNotifications.map((notif) => {
            const lockStatus = isNotificationLocked
              ? isNotificationLocked(notif)
              : { locked: false, reason: '' };
            const isSystemMsg = notif.type === 'system_message';
            const meta = getCategoryMeta(notif);

            return (
              <div
                key={notif.id}
                className={`notif-modern-card tone-${meta.tone} ${!notif.read ? 'is-unread' : ''} ${
                  notif.isResolved ? 'is-resolved' : ''
                }`}
                onClick={() => {
                  if (!notif.read && onMarkAsRead) {
                    onMarkAsRead(notif.id);
                  }
                  if (onSelectNotification) {
                    onSelectNotification(notif);
                  }
                }}
              >
                <div className={`notif-modern-card-icon tone-${meta.tone}`}>
                  {meta.icon}
                </div>

                <div className="notif-modern-card-body">
                  <div className="notif-modern-card-top">
                    <div className="notif-modern-card-tags">
                      <span className={`notif-modern-chip tone-${meta.tone}`}>
                        {meta.label}
                      </span>

                      {isSystemMsg && notif.senderName && (
                        <span className="notif-modern-meta-muted">
                          por {notif.senderName}
                        </span>
                      )}

                      {isSystemMsg && notif.recipientType === 'ALL' && (
                        <span className="notif-modern-audience-chip">
                          <Users size={10} /> Geral
                        </span>
                      )}

                      {isSystemMsg && notif.recipientType && notif.recipientType !== 'ALL' && (
                        <span className="notif-modern-audience-chip is-direct">
                          <User size={10} /> Direta
                        </span>
                      )}

                      {lockStatus.locked && (
                        <span
                          className="notif-modern-state-chip is-locked"
                          title={lockStatus.reason}
                        >
                          <Lock size={10} /> Ativa
                        </span>
                      )}

                      {notif.isResolved && (
                        <span className="notif-modern-state-chip is-resolved">
                          <CheckCircle2 size={10} /> Resolvida
                        </span>
                      )}
                    </div>

                    <div className="notif-modern-card-actions">
                      <span className="notif-modern-time">
                        {formatTimeAgo(notif.timestamp)}
                      </span>
                      {!notif.read && <span className="notif-modern-dot" title="Não lida" />}
                      {onDeleteNotification && (
                        <button
                          type="button"
                          className={`notif-modern-del-btn ${lockStatus.locked ? 'is-locked' : ''}`}
                          onClick={(e) => {
                            e.stopPropagation();
                            onDeleteNotification(notif.id);
                          }}
                          title={lockStatus.locked ? lockStatus.reason : 'Excluir notificação'}
                          aria-label="Excluir notificação"
                        >
                          {lockStatus.locked ? <Lock size={12} /> : <Trash2 size={12} />}
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="notif-modern-card-title">{notif.title}</div>

                  {(notif.message || notif.description) && (
                    <div className="notif-modern-card-text">
                      {notif.message || notif.description}
                    </div>
                  )}

                  {(notif.details || meta.cta) && (
                    <div className="notif-modern-card-footer">
                      {notif.details && (
                        <span className={`notif-modern-details ${notif.isResolved ? 'is-resolved' : ''}`}>
                          {notif.details}
                        </span>
                      )}
                      {meta.cta && (
                        <span className="notif-modern-cta-link">
                          <ExternalLink size={11} /> {meta.cta}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
