import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Printer,
  Share2,
  Download,
  FileText,
  Calendar,
  Clock,
  User,
  ShieldCheck,
  QrCode as QrIcon,
  Loader,
  Building,
  CreditCard,
  CheckCircle,
  Hammer,
  DollarSign,
  EyeOff,
  Scissors,
  Play,
} from 'lucide-react';
import QRCode from 'qrcode';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { alertDialog } from '../utils/dialog';
import { apiRegisterIssuedDocument } from '../utils/api';

function formatDateBR(dateStr) {
  if (!dateStr) return 'A definir';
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

const OS_STAGES = [
  'Aguardando Arte',
  'Em Produção',
  'Acabamento',
  'Pronto para Retirada',
  'Entregue',
];

const MF_STAGE_LABELS = {
  'Aguardando Arte': 'Aprovada / Programada',
  'Em Produção': 'Em Execução',
  'Acabamento': 'Pós-Produção',
  'Pronto para Retirada': 'Pronta p/ Entrega',
  'Entregue': 'Concluída / Entregue',
};

export default function MegaPrintServiceOrderModal({
  company = 'megaprint',
  sale,
  linkedQuote = null,
  currentUser,
  defaultShowValues,
  onViewOriginalQuote = null,
  onClose,
}) {
  const rawRole = String(currentUser?.role || '').toUpperCase();
  const canSeeFinancials =
    rawRole === 'ADMIN' || rawRole === 'MANAGER' || rawRole === 'GESTOR';
  const [showValues, setShowValues] = useState(() =>
    defaultShowValues !== undefined ? Boolean(defaultShowValues) : canSeeFinancials
  );
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('');
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const sheetRef = useRef(null);

  if (!sale) return null;

  const isMegaFilmes =
    company === 'megafilmes' ||
    String(sale?.company || '').toLowerCase() === 'megafilmes' ||
    String(sale?.code || '').toUpperCase().startsWith('MF');

  const companyInfo = isMegaFilmes
    ? {
        brandTitle: 'MEGAFILMES PRODUÇÕES AUDIOVISUAIS',
        brandShort: 'MegaFilmes',
        legalName: 'RG DA SILVA - ME',
        cnpj: '21.973.641/0001-00',
        address: 'Alameda dos Tatus, 155 - Dr. Silvio Leite - CEP: 69314-318 - Boa Vista / RR',
        addressShort: 'Alameda dos Tatus, 155 - Dr. Silvio Leite - Boa Vista, RR',
        phone: '(95) 99815-1738',
        email: 'megafilmesefotografia@gmail.com',
        pixPhone: '95998151738',
        pixCnpj: '21.973.641/0001-00',
        pixBeneficiary: 'RG DA SILVA - ME (Mega Filmes e Fotografia)',
      }
    : {
        brandTitle: 'MEGA PRINT COMUNICAÇÃO VISUAL',
        brandShort: 'Mega Print',
        legalName: 'S. O. DO NASCIMENTO',
        cnpj: '54.901.981/0001-77',
        address: 'Rua Sardinha, 1051, Santa Tereza - Boa Vista / RR',
        addressShort: 'Rua Sardinha, 1051, Santa Tereza - Boa Vista, RR',
        phone: '(95) 98121-3537',
        email: 'megaprintrr@gmail.com',
        pixPhone: '95998151738',
        pixCnpj: '54.901.981/0001-77',
        pixBeneficiary: 'S. O. DO NASCIMENTO (Mega Print)',
      };

  const brandTitle = companyInfo.brandTitle;
  const brandShort = companyInfo.brandShort;

  const authorizerName = currentUser?.name || sale.seller_name || linkedQuote?.seller_name || (isMegaFilmes ? 'Diretoria MegaFilmes' : 'Gestão Mega Print');
  const authorizerRole =
    rawRole === 'ADMIN'
      ? 'Direção Comercial & Produção'
      : 'Coordenação Operacional & Vendas';

  const parsedItems = useMemo(() => {
    if (Array.isArray(sale.items) && sale.items.length > 0) return sale.items;
    if (typeof sale.items_json === 'string') {
      try {
        const parsed = JSON.parse(sale.items_json);
        if (Array.isArray(parsed)) return parsed;
      } catch { }
    }
    if (Array.isArray(linkedQuote?.items)) return linkedQuote.items;
    return [];
  }, [sale, linkedQuote]);

  const totalM2 = useMemo(() => {
    return parsedItems.reduce((acc, it) => {
      if (it.calc_type === 'm2' || (Number(it.width) > 0 && Number(it.height) > 0)) {
        const area = Number(it.m2) || Number(it.width) * Number(it.height) || 0;
        return acc + area * (Number(it.quantity) || 1);
      }
      return acc;
    }, 0);
  }, [parsedItems]);

  const osHash = useMemo(() => {
    const totalNum = Number(sale.total) || 0;
    const str = `OS-${sale.code || 'MP'}-${totalNum.toFixed(2)}-${sale.sale_date || ''}-${authorizerName}`;
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = (hash << 5) - hash + str.charCodeAt(i);
      hash |= 0;
    }
    return 'OS-AUTH-' + Math.abs(hash).toString(16).toUpperCase().padStart(8, '0');
  }, [sale, authorizerName]);

  useEffect(() => {
    if (sheetRef.current) {
      sheetRef.current.scrollTop = 0;
    }
  }, [sale]);

  useEffect(() => {
    const verifyUrl = `https://gestormf.shop/validar.php?code=${encodeURIComponent(
      sale.code || 'OS'
    )}&type=service_order&auth=${encodeURIComponent(osHash)}`;

    QRCode.toDataURL(verifyUrl, {
      width: 200,
      margin: 1,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => setQrCodeDataUrl(url))
      .catch(() => { });
  }, [sale, osHash]);

  const currentStage = sale.production_status || 'Aguardando Arte';
  const currentStageIdx = Math.max(0, OS_STAGES.indexOf(currentStage));
  const displayStage = isMegaFilmes
    ? (MF_STAGE_LABELS[currentStage] || currentStage)
    : currentStage;
  const showDimensionsCol = !isMegaFilmes || totalM2 > 0;

  // Registra silenciosamente a O.S. emitida no acervo de validação pública (preserva autorizador e selo OS-AUTH-*)
  useEffect(() => {
    if (!sale?.code || !osHash) return;
    apiRegisterIssuedDocument({
      code: sale.code,
      docType: 'service_order',
      brand: isMegaFilmes ? 'megafilmes' : 'megaprint',
      title: 'Ordem de Serviço & Execução de Produção',
      holderName: sale.client_name || 'Cliente Comercial',
      holderRole: sale.seller_name ? `Consultor: ${sale.seller_name}` : 'Ordem de Serviço Oficial',
      referencePeriod: `Emissão: ${formatDateBR(sale.sale_date)}${
        sale.delivery_date ? ` • Entrega: ${formatDateBR(sale.delivery_date)}` : ''
      }`,
      statusLabel: displayStage,
      totalAmount: Number(sale.total) || 0,
      authorizerName,
      authorizerRole: `${authorizerRole} • ${brandShort}`,
      authSignature: osHash,
      issuedAtLabel: formatDateBR(sale.sale_date),
      summaryItems: parsedItems.slice(0, 10).map((it, idx) => ({
        label: `Item ${idx + 1}: ${it.name || 'Item da O.S.'}`,
        value: `${Number(it.quantity) || 1} un.${it.finishing ? ` • ${it.finishing}` : ''}`,
      })),
    }).catch(() => {});
  }, [
    sale?.code,
    sale?.client_name,
    sale?.seller_name,
    sale?.sale_date,
    sale?.delivery_date,
    sale?.production_status,
    sale?.total,
    displayStage,
    isMegaFilmes,
    authorizerName,
    authorizerRole,
    brandShort,
    osHash,
    parsedItems,
  ]);

  const rawPriority = String(sale.production_priority || 'normal').toLowerCase();
  const priorityMeta =
    rawPriority === 'urgent'
      ? { label: 'URGENTE', emoji: '🚨', bg: '#fee2e2', border: '#ef4444', color: '#b91c1c' }
      : rawPriority === 'high'
        ? { label: 'ALTA PRIORIDADE', emoji: '🔥', bg: '#ffedd5', border: '#f97316', color: '#c2410c' }
        : { label: 'NORMAL', emoji: '⏳', bg: '#e0f2fe', border: '#38bdf8', color: '#0369a1' };

  const startDate = sale.production_start_date || sale.sale_date;
  const deadlineText = sale.delivery_deadline || linkedQuote?.delivery_deadline || 'Conforme programação';
  const paymentMethod = sale.payment_method || linkedQuote?.payment_method || 'Conforme aprovado';
  const totalVal = Number(sale.total) || 0;
  const paidVal = Number(sale.paid_amount) || 0;
  const remainingVal = Math.max(0, totalVal - paidVal);

  const clientDoc = sale.client_document || linkedQuote?.client_document || '';
  const clientEmail = sale.client_email || linkedQuote?.client_email || '';
  const clientAddress = sale.client_address || linkedQuote?.client_address || '';

  const handlePrint = () => {
    if (!sheetRef.current) return;
    document.body.classList.add('printing-rental-contract');
    window.print();
    setTimeout(() => {
      document.body.classList.remove('printing-rental-contract');
    }, 1500);
  };

  const handleDownloadPdf = async () => {
    if (!sheetRef.current || isDownloadingPdf) return;
    setIsDownloadingPdf(true);
    try {
      const element = sheetRef.current;
      const images = Array.from(element.querySelectorAll('img'));
      await Promise.all(
        images.map((img) => {
          if (img.complete) return Promise.resolve();
          return new Promise((resolve) => {
            img.onload = resolve;
            img.onerror = resolve;
          });
        })
      );

      const prevMinHeight = element.style.minHeight;
      const targetMinHeight = Math.max(element.offsetHeight, Math.round(element.offsetWidth * 1.4142));
      element.style.minHeight = `${targetMinHeight}px`;

      const canvas = await html2canvas(element, {
        scale: 2.2,
        useCORS: true,
        allowTaint: true,
        logging: false,
        backgroundColor: '#ffffff',
      });

      element.style.minHeight = prevMinHeight;

      const imgData = canvas.toDataURL('image/jpeg', 0.98);
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      });

      const pdfWidth = pdf.internal.pageSize.getWidth();
      const pdfHeight = (canvas.height * pdfWidth) / canvas.width;
      pdf.addImage(imgData, 'JPEG', 0, 0, pdfWidth, Math.min(pdfHeight, 297));

      const cleanCode = String(sale.code || 'OS').replace(/[^a-zA-Z0-9_-]/g, '_');
      const suffix = showValues ? 'Completa' : 'Producao';
      const filename = `Ordem_de_Servico_${cleanCode}_${suffix}.pdf`;
      pdf.save(filename);

      alertDialog({
        title: 'Ordem de Serviço Baixada!',
        message: `O arquivo ${filename} foi salvo no seu dispositivo.`,
        variant: 'success',
      });
    } catch (err) {
      console.error('Erro ao exportar Ordem de Serviço:', err);
      window.print();
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleShareWhatsApp = async () => {
    const itemsText = parsedItems
      .map((it, idx) => {
        const dim =
          it.calc_type === 'm2' && it.width && it.height
            ? ` [${it.width}m × ${it.height}m = ${it.m2 || (Number(it.width) * Number(it.height)).toFixed(2)}m²]`
            : '';
        const fin = it.finishing ? ` • Acabamento: ${it.finishing}` : '';
        const val = showValues && it.total ? ` — ${formatCurrency(it.total)}` : '';
        return `  ${idx + 1}. *${it.name}* (${it.quantity || 1}x)${dim}${fin}${val}`;
      })
      .join('\n');

    let text = `🛠️ *${brandTitle} — ORDEM DE SERVIÇO OFICIAL*
📋 *O.S. Nº:* #${sale.code}${linkedQuote?.code ? ` (Ref. Orçamento #${linkedQuote.code})` : ''}
👤 *Cliente:* ${sale.client_name}
${!isMegaFilmes || rawPriority === 'urgent' ? `⚡ *Prioridade:* ${priorityMeta.emoji} ${priorityMeta.label}\n` : ''}📌 *Status Atual:* ${displayStage}

📅 *${isMegaFilmes ? 'PRAZOS DO SERVIÇO:' : 'CRONOGRAMA DE EXECUÇÃO:'}*
• *Aprovação / Emissão:* ${formatDateBR(sale.sale_date)}
${!isMegaFilmes ? `• *Início na Fila de Produção:* ${formatDateBR(startDate)}\n` : ''}• *Prazo Contratado:* ${deadlineText}
• *Previsão / Limite de Entrega:* *${formatDateBR(sale.delivery_date)}*

📦 *Itens & Especificações da O.S.:*
${itemsText}`;

    if (showValues) {
      text += `\n\n💰 *Resumo Financeiro da O.S.:*
• *Valor Total:* ${formatCurrency(totalVal)}
• *Valor Pago / Entrada:* ${formatCurrency(paidVal)}
• *Saldo na Entrega:* *${formatCurrency(remainingVal)}* (${sale.payment_status || 'Pendente'})`;
    }

    if (sale.production_notes) {
      text += `\n\n⚙️ *Instruções Técnicas:* ${sale.production_notes}`;
    }

    text += `\n\n🔐 *Registro Digital:* ${osHash}`;

    try {
      await navigator.clipboard.writeText(text);
      const rawPhone = String(sale.client_phone || '').replace(/\D/g, '');
      const whatsappUrl =
        rawPhone.length >= 10
          ? `https://api.whatsapp.com/send?phone=55${rawPhone}&text=${encodeURIComponent(text)}`
          : `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;
      window.open(whatsappUrl, '_blank');
    } catch {
      alertDialog({
        title: 'Aviso',
        message: 'Não foi possível copiar automaticamente para a área de transferência.',
        variant: 'warning',
      });
    }
  };

  return (
    <div className="modal-overlay rental-contract-overlay" onClick={onClose}>
      <div className="rental-contract-modal rc-modal-service-order" onClick={(e) => e.stopPropagation()}>
        {/* Barra Superior da Ordem de Serviço */}
        <div className="rc-modal-topbar rc-modal-topbar-os no-print">
          <div className="rc-topbar-left">
            <div className="rc-topbar-brand-badge rc-os-brand-pill">
              <Hammer size={15} style={{ color: '#38bdf8' }} />
              <span>Ordem de Serviço</span>
            </div>
            <span className="rc-topbar-status-chip">
              #{sale.code} • {displayStage}
            </span>
          </div>

          <div className="rc-topbar-actions">
            {canSeeFinancials && (
              <button
                type="button"
                className={`rc-action-btn ${showValues ? 'rc-action-mode-client' : 'rc-action-mode-prod'}`}
                onClick={() => setShowValues((v) => !v)}
                title="Alternar entre Via do Cliente (com valores) e Via da Oficina/Produção (sem valores)"
              >
                {showValues ? <DollarSign size={14} /> : <EyeOff size={14} />}
                <span>{showValues ? 'Via Cliente' : 'Via Produção'}</span>
              </button>
            )}

            {canSeeFinancials && linkedQuote && typeof onViewOriginalQuote === 'function' && (
              <button
                type="button"
                className="rc-action-btn rc-action-quote-ref"
                onClick={() => onViewOriginalQuote(linkedQuote)}
                title="Consultar proposta comercial original e retornar a esta O.S."
              >
                <FileText size={14} />
                <span>Ver Orçamento Orig.</span>
              </button>
            )}

            <button
              type="button"
              className="rc-action-btn rc-action-whatsapp"
              onClick={handleShareWhatsApp}
              title="Compartilhar Ordem de Serviço no WhatsApp"
            >
              <Share2 size={14} />
              <span>WhatsApp</span>
            </button>

            <button
              type="button"
              className="rc-action-btn rc-action-download"
              onClick={handleDownloadPdf}
              disabled={isDownloadingPdf}
              title="Baixar Ordem de Serviço em PDF"
            >
              {isDownloadingPdf ? (
                <>
                  <Loader size={14} className="spinner" />
                  <span>Gerando...</span>
                </>
              ) : (
                <>
                  <Download size={14} />
                  <span>Baixar PDF</span>
                </>
              )}
            </button>

            <button
              type="button"
              className="rc-action-btn rc-action-print"
              onClick={handlePrint}
              title="Imprimir Ordem de Serviço (A4)"
            >
              <Printer size={14} />
              <span>Imprimir</span>
            </button>

            <button
              type="button"
              className="rc-action-btn rc-action-close"
              onClick={onClose}
              title="Fechar"
            >
              <X size={15} />
              <span>Fechar</span>
            </button>
          </div>
        </div>

        {/* Folha A4 Oficial da Ordem de Serviço */}
        <div className="rc-document-sheet rc-document-sheet-megaprint" ref={sheetRef}>
          <div className="rc-doc-header-official rc-doc-header-megaprint">
            <div className="rc-header-logo-col rc-header-logo-col-megaprint">
              <img
                src={isMegaFilmes ? '/assets/megafilmes-logo-light.png' : '/assets/megaprint-logo-light.png?v=20261130_4'}
                alt={brandTitle}
                className="rc-header-logo-img rc-header-logo-img-megaprint"
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = isMegaFilmes ? '/logo-light.png' : '/assets/megaprint-logo.jpg';
                }}
              />
            </div>

            <div className="rc-header-center-info">
              <div className="rc-header-company-text">
                <div className="rc-ci-row rc-ci-main">{companyInfo.brandTitle}</div>
                <div className="rc-ci-row">{companyInfo.legalName} • CNPJ: {companyInfo.cnpj}</div>
                <div className="rc-ci-row">{companyInfo.address}</div>
                <div className="rc-ci-row">Fone / WhatsApp: {companyInfo.phone} • {companyInfo.email}</div>
              </div>
            </div>

            <div className="rc-header-meta-col">
              <div className="rc-contract-meta-card" style={{ borderColor: '#0284c7', background: '#f0f9ff' }}>
                <span className="rc-meta-type-tag" style={{ background: '#0284c7', color: '#ffffff' }}>
                  ORDEM DE SERVIÇO
                </span>
                <strong className="rc-meta-code-val" style={{ color: '#0369a1' }}>
                  #{sale.code}
                </strong>
                <span className="rc-meta-legal-ref">
                  {linkedQuote?.code ? `Ref. Orçamento #${linkedQuote.code}` : 'Documento Oficial de Execução'}
                </span>
                <span className="rc-meta-issue-date">
                  Emissão: {formatDateBR(sale.sale_date)}
                </span>
                <span className="rc-meta-date" style={{ color: '#0369a1', fontWeight: 700 }}>
                  Status: {displayStage}
                </span>
                {(!isMegaFilmes || rawPriority === 'urgent') && (
                  <span
                    style={{
                      marginTop: '4px',
                      display: 'inline-block',
                      padding: '2px 8px',
                      borderRadius: '999px',
                      fontSize: '0.66rem',
                      fontWeight: 800,
                      letterSpacing: '0.04em',
                      background: priorityMeta.bg,
                      border: `1px solid ${priorityMeta.border}`,
                      color: priorityMeta.color,
                    }}
                  >
                    PRIORIDADE: {priorityMeta.label}
                  </span>
                )}
              </div>
            </div>
          </div>

          <div
            className="rc-title-bar"
            style={{
              background: 'linear-gradient(90deg, #0f172a 0%, #0369a1 100%)',
              color: '#ffffff',
            }}
          >
            <h2 style={{ color: '#ffffff' }}>
              {isMegaFilmes
                ? (showValues
                  ? 'ORDEM DE SERVIÇO & PRODUÇÃO AUDIOVISUAL — VIA DO CLIENTE / GESTÃO'
                  : 'ORDEM DE SERVIÇO TÉCNICA — FICHA DE PRODUÇÃO & OPERAÇÃO (EQUIPE)')
                : (showValues
                  ? 'ORDEM DE SERVIÇO & EXECUÇÃO DE PRODUÇÃO — VIA DO CLIENTE / GESTÃO'
                  : 'ORDEM DE SERVIÇO TÉCNICA — FICHA DE PRODUÇÃO & ACABAMENTO (OFICINA)')}
            </h2>
          </div>

          {/* CRONOGRAMA OFICIAL DE PRAZOS VÁLIDOS (4 COLUNAS — EXCLUSIVO MEGA PRINT) */}
          {!isMegaFilmes && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(4, 1fr)',
                gap: '8px',
                margin: '10px 0 12px',
              }}
            >
              <div style={{ background: '#f8fafc', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '8px 10px' }}>
                <span style={{ display: 'block', fontSize: '0.63rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase' }}>
                  1. Aprovação / Venda
                </span>
                <strong style={{ fontSize: '0.84rem', color: '#0f172a' }}>
                  <Calendar size={12} style={{ verticalAlign: '-2px', marginRight: 4, color: '#0284c7' }} />
                  {formatDateBR(sale.sale_date)}
                </strong>
              </div>

              <div style={{ background: '#eff6ff', border: '1px solid #93c5fd', borderRadius: '8px', padding: '8px 10px' }}>
                <span style={{ display: 'block', fontSize: '0.63rem', fontWeight: 800, color: '#1d4ed8', textTransform: 'uppercase' }}>
                  2. Início na Fila (Produção)
                </span>
                <strong style={{ fontSize: '0.84rem', color: '#1e3a8a' }}>
                  <Play size={12} style={{ verticalAlign: '-2px', marginRight: 4, color: '#2563eb' }} />
                  {formatDateBR(startDate)}
                </strong>
              </div>

              <div style={{ background: '#fefce8', border: '1px solid #fde047', borderRadius: '8px', padding: '8px 10px' }}>
                <span style={{ display: 'block', fontSize: '0.63rem', fontWeight: 800, color: '#a16207', textTransform: 'uppercase' }}>
                  3. Prazo Contratado
                </span>
                <strong style={{ fontSize: '0.8rem', color: '#713f12' }}>
                  <Clock size={12} style={{ verticalAlign: '-2px', marginRight: 4, color: '#ca8a04' }} />
                  {deadlineText}
                </strong>
              </div>

              <div style={{ background: '#ecfdf5', border: '1.5px solid #34d399', borderRadius: '8px', padding: '8px 10px' }}>
                <span style={{ display: 'block', fontSize: '0.63rem', fontWeight: 800, color: '#047857', textTransform: 'uppercase' }}>
                  4. Data Limite / Entrega
                </span>
                <strong style={{ fontSize: '0.88rem', color: '#065f46' }}>
                  <CheckCircle size={12} style={{ verticalAlign: '-2px', marginRight: 4, color: '#059669' }} />
                  {formatDateBR(sale.delivery_date)}
                </strong>
              </div>
            </div>
          )}

          {/* ESTEIRA DE ETAPAS DA ORDEM DE SERVIÇO (EXCLUSIVO MEGA PRINT) */}
          {!isMegaFilmes && (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(5, 1fr)',
                gap: '6px',
                marginBottom: '12px',
                padding: '7px 10px',
                borderRadius: '8px',
                background: '#f1f5f9',
                border: '1px solid #cbd5e1',
              }}
            >
              {OS_STAGES.map((st, idx) => {
                const isDone = idx <= currentStageIdx;
                const isCurrent = idx === currentStageIdx;
                return (
                  <div
                    key={st}
                    style={{
                      textAlign: 'center',
                      padding: '4px 6px',
                      borderRadius: '6px',
                      fontSize: '0.67rem',
                      fontWeight: isCurrent ? 900 : 700,
                      background: isCurrent ? '#0284c7' : isDone ? '#dbeafe' : '#ffffff',
                      color: isCurrent ? '#ffffff' : isDone ? '#1e40af' : '#64748b',
                      border: `1px solid ${isCurrent ? '#0369a1' : isDone ? '#93c5fd' : '#e2e8f0'}`,
                    }}
                  >
                    {idx + 1}. {st}
                  </div>
                );
              })}
            </div>
          )}

          {/* DADOS DO CLIENTE E UNIDADE EXECUTORA */}
          <div className="rc-parties-grid" style={isMegaFilmes ? { marginTop: '10px' } : undefined}>
            <div className="rc-party-card">
              <h3 className="rc-card-title">
                <User size={13} /> DADOS DO CLIENTE / SOLICITANTE
              </h3>
              <p><strong>Cliente:</strong> {sale.client_name}</p>
              <p>
                <strong>Telefone / WhatsApp:</strong> {sale.client_phone || 'Não informado'}
                {clientDoc ? ` • CPF/CNPJ: ${clientDoc}` : ''}
              </p>
              {clientEmail && <p><strong>E-mail:</strong> {clientEmail}</p>}
              {clientAddress && <p><strong>Endereço / Local:</strong> {clientAddress}</p>}
            </div>

            <div className="rc-party-card">
              <h3 className="rc-card-title">
                <Building size={13} /> UNIDADE DE PRODUÇÃO &amp; RESPONSÁVEL
              </h3>
              <p><strong>Unidade Executora:</strong> {brandTitle}</p>
              <p><strong>Consultor / Emissor:</strong> {sale.seller_name || authorizerName}</p>
              {isMegaFilmes ? (
                <>
                  <p>
                    <strong>Serviços Contratados:</strong> {parsedItems.length} item(ns)
                  </p>
                  <p>
                    <strong>Prazo / Entrega:</strong> {deadlineText}
                    {sale.delivery_date ? ` • Previsão: ${formatDateBR(sale.delivery_date)}` : ''}
                  </p>
                </>
              ) : (
                <p>
                  <strong>Volume Técnico:</strong> {parsedItems.length} item(ns)
                  {totalM2 > 0 ? ` • Área Total: ${totalM2.toFixed(2)} m²` : ''}
                </p>
              )}
              {showValues && (
                <p>
                  <strong>Condição de Pagamento:</strong> <CreditCard size={11} style={{ verticalAlign: '-1px' }} /> {paymentMethod}
                </p>
              )}
            </div>
          </div>

          {/* TABELA TÉCNICA DE ITENS A PRODUZIR */}
          <div className="rc-items-section" style={{ marginTop: '10px' }}>
            <table className="rc-items-table">
              <thead>
                <tr>
                  <th style={{ width: showDimensionsCol ? (showValues ? '38%' : '48%') : (showValues ? '58%' : '88%') }}>
                    {isMegaFilmes ? 'Serviço a Executar' : 'Produto / Material / Serviço a Executar'}
                  </th>
                  {showDimensionsCol && (
                    <th style={{ width: showValues ? '22%' : '26%' }}>Medidas / Área (m²)</th>
                  )}
                  <th style={{ width: showDimensionsCol ? '10%' : '12%', textAlign: 'center' }}>Qtd</th>
                  {!showValues && showDimensionsCol && <th style={{ width: '16%' }}>Acabamento</th>}
                  {showValues && (
                    <>
                      <th style={{ width: '15%', textAlign: 'right' }}>
                        {showDimensionsCol ? 'Unit. / m²' : 'Valor Unit.'}
                      </th>
                      <th style={{ width: '15%', textAlign: 'right' }}>Subtotal</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {parsedItems.map((it, idx) => {
                  const hasDim =
                    (it.calc_type === 'm2' || (Number(it.width) > 0 && Number(it.height) > 0)) &&
                    it.width &&
                    it.height;
                  const itemM2 = hasDim
                    ? Number(it.m2) || Number(Number(it.width) * Number(it.height)).toFixed(2)
                    : 0;

                  return (
                    <tr key={idx}>
                      <td>
                        <strong>{it.name}</strong>
                        {it.category && <span className="rc-table-cat"> • {it.category}</span>}
                        {showValues && it.finishing && (
                          <div className="rc-table-asset-sub">
                            <Scissors size={10} style={{ verticalAlign: '-1px' }} /> Acabamento: <strong>{it.finishing}</strong>
                          </div>
                        )}
                      </td>
                      {showDimensionsCol && (
                        <td>
                          {hasDim ? (
                            <span>
                              <strong>{it.width}m × {it.height}m</strong> ({itemM2} m²/peça)
                            </span>
                          ) : (
                            <span>Unidade / Serviço</span>
                          )}
                        </td>
                      )}
                      <td style={{ textAlign: 'center', fontWeight: 800 }}>{it.quantity || 1}</td>
                      {!showValues && showDimensionsCol && (
                        <td>
                          <strong>{it.finishing || 'Padrão'}</strong>
                        </td>
                      )}
                      {showValues && (
                        <>
                          <td style={{ textAlign: 'right' }}>{formatCurrency(it.unit_price)}</td>
                          <td style={{ textAlign: 'right' }}>
                            <strong>{formatCurrency(it.total)}</strong>
                          </td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* INSTRUÇÕES TÉCNICAS DA PRODUÇÃO, LINK SERVIDOR & OBSERVAÇÕES */}
          {(sale.server_link || sale.production_notes || sale.notes) && (
            <div
              style={{
                background: '#fffbeb',
                border: '1px solid #fcd34d',
                borderRadius: '8px',
                padding: '10px 14px',
                marginTop: '10px',
                fontSize: '0.76rem',
                color: '#78350f',
              }}
            >
              {sale.server_link && !showValues && (
                <div style={{ marginBottom: sale.production_notes || sale.notes ? '6px' : 0 }}>
                  <strong style={{ color: '#92400e' }}>🖥️ Link do Servidor {brandShort}: </strong>
                  <span style={{ fontFamily: 'monospace', fontWeight: 700 }}>{sale.server_link}</span>
                </div>
              )}
              {sale.production_notes && (
                <div style={{ marginBottom: sale.notes ? '6px' : 0 }}>
                  <strong style={{ color: '#92400e' }}>⚙️ Instruções Técnicas da Produção / Acabamento: </strong>
                  <span>{sale.production_notes}</span>
                </div>
              )}
              {sale.notes && (
                <div>
                  <strong style={{ color: '#334155' }}>📝 Observações da O.S.: </strong>
                  <span>{sale.notes}</span>
                </div>
              )}
            </div>
          )}

          {/* QUADRO FINANCEIRO DA ORDEM DE SERVIÇO (OCULTO NA VIA DA OFICINA) */}
          {showValues && (
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                background: '#f1f5f9',
                border: '1px solid #cbd5e1',
                borderRadius: '8px',
                padding: '10px 16px',
                marginTop: '10px',
                gap: '16px',
              }}
            >
              <div style={{ fontSize: '0.75rem', color: '#334155' }}>
                <strong style={{ color: '#0f172a' }}>Situação Financeira da O.S.: {sale.payment_status || 'Pendente'}</strong>
                <div>Chave Pix p/ Quitação: <strong>{companyInfo.pixPhone}</strong> ou CNPJ <strong>{companyInfo.pixCnpj}</strong></div>
                <div>Favorecido: {companyInfo.pixBeneficiary}</div>
              </div>

              <div style={{ textAlign: 'right', minWidth: '235px' }}>
                <div style={{ fontSize: '0.79rem', color: '#475569' }}>
                  Valor Total da O.S.: <strong>{formatCurrency(totalVal)}</strong>
                </div>
                <div style={{ fontSize: '0.79rem', color: '#15803d' }}>
                  Sinal / Valor Pago: <strong>{formatCurrency(paidVal)}</strong>
                </div>
                <div
                  style={{
                    fontSize: '1.06rem',
                    fontWeight: 900,
                    color: remainingVal > 0 ? '#b45309' : '#15803d',
                    marginTop: '2px',
                  }}
                >
                  {remainingVal > 0
                    ? `SALDO NA ENTREGA: ${formatCurrency(remainingVal)}`
                    : 'ORDEM DE SERVIÇO QUITADA'}
                </div>
              </div>
            </div>
          )}

          {/* TERMOS DE EXECUÇÃO E CONFERÊNCIA DE ENTREGA */}
          <div className="rc-terms-box" style={{ marginTop: '10px' }}>
            <h4 className="rc-terms-title">TERMOS DE EXECUÇÃO &amp; PROTOCOLO DE ENTREGA DA ORDEM DE SERVIÇO</h4>
            {isMegaFilmes ? (
              <ol className="rc-terms-list">
                <li><strong>CRONOGRAMA &amp; PRAZOS:</strong> A execução desta O.S. observa o início programado em <strong>{formatDateBR(startDate)}</strong> e previsão de entrega até <strong>{formatDateBR(sale.delivery_date)}</strong> ({deadlineText}), condicionada à logística e às informações fornecidas pelo contratante.</li>
                <li><strong>CONFERÊNCIA &amp; RECEBIMENTO:</strong> No ato da entrega dos arquivos digitais, transmissões ou serviços previstos nesta O.S., o contratante ou responsável designado confere a conformidade dos itens executados.</li>
                <li><strong>REVISÕES &amp; PADRÃO TÉCNICO:</strong> Eventuais ajustes pontuais de pós-produção devem ser solicitados dentro do escopo contratado, respeitando o padrão técnico audiovisual e os prazos acordados.</li>
              </ol>
            ) : (
              <ol className="rc-terms-list">
                <li><strong>PRAZOS VÁLIDOS:</strong> O cronograma desta O.S. considera o início em <strong>{formatDateBR(startDate)}</strong> e previsão de conclusão/entrega até <strong>{formatDateBR(sale.delivery_date)}</strong> ({deadlineText}), condicionado à aprovação final da arte.</li>
                <li><strong>CONFERÊNCIA NA RETIRADA:</strong> No ato da entrega/retirada, o cliente ou portador autorizado confere medidas, acabamento e quantidade dos itens descritos nesta Ordem de Serviço.</li>
                <li><strong>PADRÃO GRÁFICO CMYK:</strong> Impressões seguem padrão industrial CMYK, podendo apresentar variação natural de até 10% em relação a telas luminosas (RGB).</li>
              </ol>
            )}
          </div>

          {/* ASSINATURA DE RECEBIMENTO + QR CODE DE VALIDAÇÃO */}
          <div className="rc-signatures-grid-v2 rc-signatures-megaprint">
            <div className="rc-sig-client-box">
              <div className="rc-sig-line"></div>
              <span className="rc-sig-name">{sale.client_name}</span>
              <span className="rc-sig-role">ASSINATURA DE CONFERÊNCIA / RECEBIMENTO DA O.S.</span>
              <span className="rc-sig-doc">Data da Retirada: ____/____/________ • Hora: ____:____</span>
              <small className="rc-sig-subtext">Declaro ter conferido e recebido os materiais/serviços desta O.S.</small>
            </div>

            <div className="rc-sig-systemic-box">
              <div className="rc-qrcode-wrap">
                {qrCodeDataUrl ? (
                  <img src={qrCodeDataUrl} alt="QR Code da O.S." className="rc-qrcode-img" />
                ) : (
                  <div className="rc-qrcode-placeholder"><QrIcon size={34} /></div>
                )}
              </div>
              <div className="rc-systemic-info">
                <span className="rc-systemic-badge">
                  <ShieldCheck size={11} /> ORDEM DE SERVIÇO AUTENTICADA
                </span>
                <strong className="rc-systemic-authorizer">{authorizerName}</strong>
                <span className="rc-systemic-role">{authorizerRole} • {brandShort}</span>
                <span className="rc-systemic-hash">Selo O.S.: <code>{osHash}</code></span>
                <span className="rc-systemic-validity">Documento operacional emitido pelo sistema MegaGestão</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
