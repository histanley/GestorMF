import React, { useState, useMemo } from 'react';
import {
  X,
  User,
  Phone,
  Mail,
  FileText,
  ShoppingBag,
  DollarSign,
  Calendar,
  Clock,
  RotateCcw,
  Copy,
  Eye,
  Share2,
  CheckCircle,
  AlertCircle,
  Plus,
  Layers,
  ChevronRight,
  Printer,
  Sparkles
} from 'lucide-react';

function formatDateBR(dateStr) {
  if (!dateStr) return '';
  const parts = String(dateStr).split('T')[0].split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  }
  return dateStr;
}

function formatCurrency(val) {
  const num = Number(val) || 0;
  return num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export default function MegaPrintClientHistoryModal({
  client,
  clientName,
  clients = [],
  quotes = [],
  sales = [],
  onClose,
  onCloneToNewQuote,
  onPreviewQuote,
  onNewQuoteForClient
}) {
  const targetName = (client?.name || clientName || '').trim();

  const [activeTab, setActiveTab] = useState('all'); // 'all' | 'sales' | 'quotes'

  // Localiza dados cadastrais do cliente
  const clientInfo = useMemo(() => {
    if (!targetName) return null;
    // 1. Busca por ID ou Nome na lista oficial de clientes
    const found = clients.find(
      (c) =>
        (client?.id && c.id === client.id) ||
        (c.name || '').trim().toLowerCase() === targetName.toLowerCase()
    );
    if (found) return found;

    // 2. Se já veio como objeto com dados
    if (client && typeof client === 'object' && client.name) {
      return {
        id: client.id || '',
        name: client.name,
        phone: client.phone || '',
        email: client.email || '',
        cpf_cnpj: client.cpf_cnpj || client.document || '',
        address: client.address || ''
      };
    }

    // 3. Se não tiver na lista de clientes, busca do primeiro orçamento ou venda com esse exato nome
    const qFound = quotes.find(
      (q) => (q.client_name || '').trim().toLowerCase() === targetName.toLowerCase()
    );
    const sFound = sales.find(
      (s) => (s.client_name || '').trim().toLowerCase() === targetName.toLowerCase()
    );

    return {
      id: '',
      name: targetName,
      phone: qFound?.client_phone || sFound?.client_phone || '',
      email: qFound?.client_email || '',
      cpf_cnpj: qFound?.client_document || '',
      address: ''
    };
  }, [client, targetName, clients, quotes, sales]);

  // Funções de normalização para comparação estrita
  const cleanDoc = (doc) => (doc || '').replace(/\D/g, '');
  const normalizeStr = (str) =>
    (str || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '');

  // Regra de associação exclusiva: um orçamento ou venda pertence ao cliente se:
  // - O client_id for igual ao ID do cliente
  // - OU o CPF/CNPJ for estritamente igual (mínimo 11 dígitos numéricos válidos)
  // - OU o Nome do Cliente for idêntico (normalizado sem acentos)
  // IMPORTANTE: Jamais agrupar exclusivamente por telefone, pois múltiplos clientes podem compartilhar o mesmo contato ou número de teste.
  const matchesRecord = (rec) => {
    if (!rec) return false;

    // 1. Vínculo direto por client_id
    if (clientInfo?.id && rec.client_id && rec.client_id === clientInfo.id) {
      return true;
    }

    // 2. Vínculo por CPF/CNPJ se ambos tiverem documento preenchido com ao menos 11 dígitos
    const recDoc = cleanDoc(rec.client_document || rec.cpf_cnpj);
    const targetDoc = cleanDoc(clientInfo?.cpf_cnpj);
    if (recDoc && targetDoc && recDoc.length >= 11 && recDoc === targetDoc) {
      return true;
    }

    // 3. Vínculo estrito por Nome do Cliente (normalizado sem acentos)
    const recName = normalizeStr(rec.client_name || rec.name);
    const targetNormalizedName = normalizeStr(clientInfo?.name || targetName);
    if (recName && targetNormalizedName && recName === targetNormalizedName) {
      return true;
    }

    return false;
  };

  // Filtra orçamentos exclusivos do cliente
  const clientQuotes = useMemo(() => {
    if (!targetName) return [];
    return quotes.filter(matchesRecord);
  }, [quotes, clientInfo, targetName]);

  // Filtra vendas exclusivas do cliente
  const clientSales = useMemo(() => {
    if (!targetName) return [];
    return sales.filter(matchesRecord);
  }, [sales, clientInfo, targetName]);

  // Totais e KPIs do cliente
  const clientStats = useMemo(() => {
    const totalSpent = clientSales.reduce((acc, s) => acc + (Number(s.total) || 0), 0);
    const totalQuotesVal = clientQuotes.reduce((acc, q) => acc + (Number(q.total) || 0), 0);
    const completedOrders = clientSales.filter(
      (s) => s.production_status === 'Entregue' || s.production_status === 'Concluído'
    ).length;

    // Itens únicos já pedidos pelo cliente
    const allItems = [];
    [...clientSales, ...clientQuotes].forEach((rec) => {
      (rec.items || []).forEach((it) => {
        if (it.name) allItems.push(it.name);
      });
    });

    return {
      totalSpent,
      totalOrders: clientSales.length,
      totalQuotes: clientQuotes.length,
      completedOrders,
      uniqueItemsCount: new Set(allItems).size
    };
  }, [clientSales, clientQuotes]);

  // Linha do tempo unificada (Vendas e Orçamentos ordenados do mais recente ao mais antigo)
  const timelineRecords = useMemo(() => {
    const list = [
      ...clientSales.map((s) => ({
        ...s,
        recordType: 'sale',
        date: s.sale_date || s.created_at
      })),
      ...clientQuotes.map((q) => ({
        ...q,
        recordType: 'quote',
        date: q.issue_date || q.created_at
      }))
    ];

    list.sort((a, b) => {
      const da = (a.date || '').split('T')[0];
      const db = (b.date || '').split('T')[0];
      return db.localeCompare(da);
    });

    if (activeTab === 'sales') return list.filter((x) => x.recordType === 'sale');
    if (activeTab === 'quotes') return list.filter((x) => x.recordType === 'quote');
    return list;
  }, [clientSales, clientQuotes, activeTab]);

  if (!targetName) return null;

  return (
    <div className="mp-modal-overlay">
      <div
        className="mp-modal-card mp-client-history-modal"
        onClick={(e) => e.stopPropagation()}
      >
        {/* CABEÇALHO DO MODAL */}
        <div className="mp-modal-header mp-ch-header">
          <div className="mp-ch-header-left">
            <div className="mp-ch-avatar">
              <User size={26} />
            </div>
            <div>
              <div className="mp-ch-badge-row">
                <span className="mp-ch-client-tag">Perfil &amp; Histórico na Mega Print</span>
                {clientStats.totalOrders > 0 && (
                  <span className="mp-ch-vip-tag">
                    <Sparkles size={11} /> {clientStats.totalOrders} pedido(s) realizados
                  </span>
                )}
              </div>
              <h2 className="mp-ch-name">{clientInfo.name}</h2>
              <div className="mp-ch-contacts">
                {clientInfo.phone && (
                  <span className="mp-ch-contact-chip">
                    <Phone size={12} /> {clientInfo.phone}
                  </span>
                )}
                {clientInfo.cpf_cnpj && (
                  <span className="mp-ch-contact-chip">
                    <FileText size={12} /> {clientInfo.cpf_cnpj}
                  </span>
                )}
                {clientInfo.email && (
                  <span className="mp-ch-contact-chip">
                    <Mail size={12} /> {clientInfo.email}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="mp-ch-header-right">
            <button
              type="button"
              className="mp-btn-action-primary"
              onClick={() => {
                onClose();
                onNewQuoteForClient(clientInfo);
              }}
              title="Abrir novo orçamento pré-preenchido para este cliente"
            >
              <Plus size={15} /> Novo Orçamento
            </button>
            <button
              type="button"
              className="mp-btn-close"
              onClick={onClose}
              title="Fechar"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* METRICS CARDS DO CLIENTE */}
        <div className="mp-ch-kpi-grid">
          <div className="mp-ch-kpi-card highlight-green">
            <span className="mp-ch-kpi-lbl">Total Investido</span>
            <strong className="mp-ch-kpi-val text-green">
              {formatCurrency(clientStats.totalSpent)}
            </strong>
            <small>em pedidos faturados / vendas</small>
          </div>

          <div className="mp-ch-kpi-card highlight-blue">
            <span className="mp-ch-kpi-lbl">Pedidos de Produção</span>
            <strong className="mp-ch-kpi-val text-blue">
              {clientStats.totalOrders}
            </strong>
            <small>{clientStats.completedOrders} já entregues</small>
          </div>

          <div className="mp-ch-kpi-card highlight-orange">
            <span className="mp-ch-kpi-lbl">Orçamentos Emitidos</span>
            <strong className="mp-ch-kpi-val text-orange">
              {clientStats.totalQuotes}
            </strong>
            <small>propostas comerciais</small>
          </div>

          <div className="mp-ch-kpi-card highlight-purple">
            <span className="mp-ch-kpi-lbl">Variedade de Materiais</span>
            <strong className="mp-ch-kpi-val text-purple">
              {clientStats.uniqueItemsCount}
            </strong>
            <small>produtos/serviços diferentes</small>
          </div>
        </div>

        {/* NAVEGAÇÃO DE ABAS DO HISTÓRICO */}
        <div className="mp-ch-tabs-bar">
          <button
            type="button"
            className={`mp-ch-tab ${activeTab === 'all' ? 'active' : ''}`}
            onClick={() => setActiveTab('all')}
          >
            Todos os Registros ({timelineRecords.length})
          </button>
          <button
            type="button"
            className={`mp-ch-tab ${activeTab === 'sales' ? 'active' : ''}`}
            onClick={() => setActiveTab('sales')}
          >
            📦 Vendas &amp; Produção ({clientSales.length})
          </button>
          <button
            type="button"
            className={`mp-ch-tab ${activeTab === 'quotes' ? 'active' : ''}`}
            onClick={() => setActiveTab('quotes')}
          >
            📝 Orçamentos ({clientQuotes.length})
          </button>
        </div>

        {/* LISTAGEM DE HISTÓRICO DETALHADO */}
        <div className="mp-ch-content-list">
          {timelineRecords.length === 0 ? (
            <div className="mp-ch-empty">
              <Layers size={40} className="text-muted" />
              <h4>Nenhum histórico registrado para este cliente</h4>
              <p>Clique em "+ Novo Orçamento" acima para gerar a primeira proposta.</p>
            </div>
          ) : (
            timelineRecords.map((rec, rIdx) => {
              const isSale = rec.recordType === 'sale';
              const itemsList = rec.items || [];

              return (
                <div key={rec.id || rIdx} className="mp-ch-order-card">
                  {/* CABEÇALHO DO PEDIDO */}
                  <div className="mp-ch-oc-top">
                    <div className="mp-ch-oc-info">
                      <div className="mp-ch-oc-code-row">
                        <strong className="mp-ch-oc-code">
                          {isSale ? '📦 Pedido #' : '📝 Orçamento #'}{rec.code}
                        </strong>
                        <span className={`mp-ch-oc-type-badge ${isSale ? 'is-sale' : 'is-quote'}`}>
                          {isSale ? 'Venda / Produção' : 'Orçamento'}
                        </span>
                        {isSale ? (
                          <span className={`mp-badge ${rec.production_status === 'Entregue' ? 'mp-badge-approved' : 'mp-badge-pending'}`}>
                            {rec.production_status || 'Em Produção'}
                          </span>
                        ) : (
                          <span className={`mp-badge ${rec.status === 'Aprovado' ? 'mp-badge-approved' : rec.status === 'Vencido' ? 'mp-badge-expired' : 'mp-badge-pending'}`}>
                            {rec.status || 'Pendente'}
                          </span>
                        )}
                      </div>

                      <div className="mp-ch-oc-meta">
                        <span>
                          <Calendar size={13} /> {formatDateBR(rec.date)}
                        </span>
                        {rec.payment_method && (
                          <span>• Pagamento: {rec.payment_method}</span>
                        )}
                        {rec.delivery_deadline && (
                          <span>• Prazo: {rec.delivery_deadline}</span>
                        )}
                      </div>
                    </div>

                    <div className="mp-ch-oc-total-box">
                      <span className="mp-ch-oc-total-lbl">Valor do Pedido</span>
                      <strong className="mp-ch-oc-total-val text-green">
                        {formatCurrency(rec.total)}
                      </strong>
                    </div>
                  </div>

                  {/* ITENS DETALHADOS DESTE PEDIDO */}
                  <div className="mp-ch-items-box">
                    <span className="mp-ch-items-title">
                      Itens &amp; Especificações ({itemsList.length} {itemsList.length === 1 ? 'item' : 'itens'}):
                    </span>
                    <div className="mp-ch-items-table-wrap">
                      <table className="mp-ch-items-table">
                        <thead>
                          <tr>
                            <th>Item</th>
                            <th>Medidas / Área</th>
                            <th style={{ textAlign: 'center' }}>Qtd</th>
                            <th style={{ textAlign: 'right' }}>Unitário</th>
                            <th style={{ textAlign: 'right' }}>Subtotal</th>
                          </tr>
                        </thead>
                        <tbody>
                          {itemsList.map((it, iIdx) => (
                            <tr key={iIdx}>
                              <td>
                                <strong>{it.name}</strong>
                                {it.finishing && (
                                  <small className="mp-ch-finish-note">
                                    Acabamento: {it.finishing}
                                  </small>
                                )}
                              </td>
                              <td>
                                {it.calc_type === 'm2'
                                  ? `${it.width}m × ${it.height}m (${it.m2} m²)`
                                  : 'Unidade'}
                              </td>
                              <td style={{ textAlign: 'center' }}>{it.quantity}</td>
                              <td style={{ textAlign: 'right' }}>{formatCurrency(it.unit_price)}</td>
                              <td style={{ textAlign: 'right' }}>
                                <strong className="text-green">{formatCurrency(it.total)}</strong>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  {/* OBSERVAÇÕES SE HOUVER */}
                  {rec.notes && (
                    <div className="mp-ch-notes-box">
                      <strong>Observações:</strong> {rec.notes}
                    </div>
                  )}

                  {/* BARRA DE AÇÕES DO PEDIDO: REFAZER / COPIAR / VISUALIZAR */}
                  <div className="mp-ch-actions-bar">
                    <button
                      type="button"
                      className="mp-ch-btn-reorder"
                      onClick={() => {
                        onClose();
                        onCloneToNewQuote(rec);
                      }}
                      title="Copiar todos os itens e dados deste pedido para um Novo Orçamento"
                    >
                      <RotateCcw size={15} />
                      <span>Refazer / Copiar este Pedido</span>
                    </button>

                    {!isSale && (
                      <button
                        type="button"
                        className="mp-ch-btn-view"
                        onClick={() => {
                          onPreviewQuote(rec);
                        }}
                        title="Ver proposta comercial oficial com PDF / Impressão"
                      >
                        <Eye size={15} />
                        <span>Ver Orçamento</span>
                      </button>
                    )}

                    {clientInfo.phone && (
                      <button
                        type="button"
                        className="mp-ch-btn-wpp"
                        onClick={() => {
                          const rawPhone = clientInfo.phone.replace(/\D/g, '');
                          const msg = `Olá ${clientInfo.name}, referente ao seu pedido #${rec.code} na Mega Print...`;
                          window.open(
                            `https://api.whatsapp.com/send?phone=55${rawPhone}&text=${encodeURIComponent(msg)}`,
                            '_blank'
                          );
                        }}
                        title="Falar com o cliente sobre este pedido no WhatsApp"
                      >
                        <Share2 size={14} />
                        <span>WhatsApp</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
