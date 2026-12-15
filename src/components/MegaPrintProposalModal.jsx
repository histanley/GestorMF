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
  Package,
  QrCode as QrIcon,
  Loader,
  Phone,
  Mail,
  Building,
  CreditCard,
  Layers,
  Sparkles,
  ArrowLeft
} from 'lucide-react';
import QRCode from 'qrcode';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { alertDialog } from '../utils/dialog';
import { apiRegisterIssuedDocument } from '../utils/api';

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

export default function MegaPrintProposalModal({
  company = 'megaprint',
  quote,
  currentUser,
  returnServiceOrderCode = null,
  onClose,
}) {
  const isMegaFilmes = company === 'megafilmes' || String(quote?.company || '').toLowerCase() === 'megafilmes' || String(quote?.code || '').toUpperCase().startsWith('MF-');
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
  if (!quote) return null;

  const authorizerName = currentUser?.name || quote.seller_name || 'Rodrigo Guedes';
  const rawRole = (currentUser?.role || '').toUpperCase();
  const authorizerRole = rawRole === 'ADMIN'
    ? 'Diretor Comercial & Produção'
    : 'Consultor Comercial Especializado';

  // Hash determinístico de integridade do orçamento
  const quoteHash = useMemo(() => {
    if (!quote) return isMegaFilmes ? 'AUTH-MF-000000' : 'AUTH-MP-000000';
    const totalNum = Number(quote.total) || 0;
    const str = `${quote.code || 'MP'}-${totalNum.toFixed(2)}-${quote.issue_date || ''}-${authorizerName}`;
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = (hash << 5) - hash + str.charCodeAt(i);
      hash |= 0;
    }
    const prefix = isMegaFilmes ? 'AUTH-MF-' : 'AUTH-MP-';
    return prefix + Math.abs(hash).toString(16).toUpperCase().padStart(8, '0');
  }, [quote, authorizerName, isMegaFilmes]);

  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('');
  const sheetRef = useRef(null);

  useEffect(() => {
    if (sheetRef.current) {
      sheetRef.current.scrollTop = 0;
    }
  }, [quote]);

  useEffect(() => {
    if (!quote) return;

    // URL pública direta para conferência ou dados de autenticidade
    const verifyUrl = `https://gestormf.shop/validar.php?code=${encodeURIComponent(quote.code || 'MP')}&type=quote&auth=${encodeURIComponent(quoteHash)}`;

    QRCode.toDataURL(verifyUrl, {
      width: 200,
      margin: 1,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => setQrCodeDataUrl(url))
      .catch((e) => console.warn('Erro ao gerar QRCode do Orçamento:', e));
  }, [quote, quoteHash]);

  // Registra silenciosamente o orçamento emitido no acervo de validação pública
  useEffect(() => {
    if (!quote?.code || !quoteHash) return;
    const issueDateUsed = quote.issue_date || new Date().toISOString().split('T')[0];
    apiRegisterIssuedDocument({
      code: quote.code,
      docType: 'quote',
      brand: isMegaFilmes ? 'megafilmes' : 'megaprint',
      title: isMegaFilmes
        ? 'Proposta Comercial de Serviços Audiovisuais & Produção'
        : 'Proposta Comercial de Fornecimento & Serviços Gráficos',
      holderName: quote.client_name || 'Cliente Comercial',
      holderRole: quote.seller_name ? `Consultor: ${quote.seller_name}` : 'Proposta Comercial',
      referencePeriod: `Emissão: ${formatDateBR(quote.issue_date)}${
        quote.expiry_date ? ` • Validade: ${formatDateBR(quote.expiry_date)}` : ''
      }`,
      statusLabel: quote.status || 'Pendente',
      totalAmount: Number(quote.total) || 0,
      authorizerName,
      authorizerRole: `${authorizerRole} • ${brandShort}`,
      authSignature: quoteHash,
      issuedAtLabel: formatDateBR(issueDateUsed),
      summaryItems: (quote.items || []).slice(0, 10).map((it, idx) => ({
        label: `Item ${idx + 1}: ${it.name || 'Item da Proposta'}`,
        value: `${Number(it.quantity) || 1} un.${it.finishing ? ` • ${it.finishing}` : ''}`,
      })),
    }).catch(() => {});
  }, [
    quote?.code,
    quote?.client_name,
    quote?.seller_name,
    quote?.issue_date,
    quote?.expiry_date,
    quote?.status,
    quote?.total,
    quote?.items,
    isMegaFilmes,
    authorizerName,
    authorizerRole,
    brandShort,
    quoteHash,
  ]);

  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  const handlePrint = () => {
    if (!sheetRef.current) return;

    // Aplica classe de impressão no body para isolar apenas o documento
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

      // Garantir carregamento das imagens antes da captura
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

      const cleanCode = (quote.code || (isMegaFilmes ? 'MF-0000' : 'MP-0000')).replace(/[^a-zA-Z0-9_-]/g, '_');
      const filename = `Orcamento_${isMegaFilmes ? 'MegaFilmes' : 'MegaPrint'}_${cleanCode}.pdf`;

      pdf.save(filename);

      alertDialog({
        title: 'PDF Baixado com Sucesso!',
        message: `O arquivo ${filename} foi gerado e baixado no seu dispositivo.`,
        variant: 'success',
      });
    } catch (err) {
      console.error('Erro na exportação para PDF:', err);
      window.print();
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleCopyWhatsApp = async () => {
    const itemsList = (quote.items || [])
      .map((it, idx) => {
        const dimStr = it.calc_type === 'm2' ? ` [${it.width}m × ${it.height}m = ${it.m2}m²]` : '';
        const finishStr = it.finishing ? ` (Acabamento: ${it.finishing})` : '';
        return `  ${idx + 1}. *${it.name}* (${it.quantity}x)${dimStr}${finishStr} — ${formatCurrency(it.total)}`;
      })
      .join('\n');

    let text = `${isMegaFilmes ? '🎬' : '🖨️'} *${brandTitle} — PROPOSTA COMERCIAL*
📄 *Orçamento Nº:* #${quote.code}
👤 *Cliente:* ${quote.client_name}
📞 *Telefone:* ${quote.client_phone || 'Não informado'}
${quote.client_document ? `📑 *CPF/CNPJ:* ${quote.client_document}\n` : ''}${quote.client_address ? `📍 *Endereço:* ${quote.client_address}\n` : ''}${quote.client_notes ? `📝 *Detalhes do Cliente:* ${quote.client_notes}\n` : ''}
📅 *Emissão:* ${formatDateBR(quote.issue_date)}
⏳ *Validade da Proposta:* até ${formatDateBR(quote.expiry_date)}

📦 *Itens do Orçamento:*
${itemsList}

💰 *Subtotal:* ${formatCurrency(quote.subtotal || quote.total)}`;

    if (Number(quote.discount) > 0) {
      text += `\n🏷️ *Desconto Especial:* - ${formatCurrency(quote.discount)}`;
    }

    text += `\n💎 *VALOR TOTAL:* *${formatCurrency(quote.total)}*

💳 *Condição de Pagamento:* ${quote.payment_method || '50% entrada + 50% na retirada'}
🚚 *Prazo de Produção / Entrega:* ${quote.delivery_deadline || '2 a 3 dias úteis'}
${quote.notes ? `\n📝 *Observações:* ${quote.notes}` : ''}

🔐 *Autenticação Sistêmica Digital:*
• *Responsável:* ${authorizerName} (${authorizerRole})
• *Selo Digital:* ${quoteHash}
• *QR Code:* Integrado ao documento PDF

_${isMegaFilmes ? 'MegaFilmes — Audiovisual & Produção Executiva' : 'Mega Print Comunicação Visual & Gráfica Rápida'}_
_${companyInfo.address}_
_WhatsApp Comercial: ${companyInfo.phone}_`;

    try {
      await navigator.clipboard.writeText(text);

      const rawPhone = (quote.client_phone || '').replace(/\D/g, '');
      const whatsappUrl = rawPhone.length >= 10
        ? `https://api.whatsapp.com/send?phone=55${rawPhone}&text=${encodeURIComponent(text)}`
        : `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;

      alertDialog({
        title: 'Copiado para o WhatsApp!',
        message: 'Orçamento comercial copiado com sucesso! Abrindo o WhatsApp para envio ao cliente...',
        variant: 'success',
      });

      setTimeout(() => {
        window.open(whatsappUrl, '_blank');
      }, 700);
    } catch {
      alertDialog({
        title: 'Erro ao copiar',
        message: 'Não foi possível copiar automaticamente para a área de transferência.',
        variant: 'warning',
      });
    }
  };

  return (
    <div className="modal-overlay rental-contract-overlay" onClick={onClose}>
      <div className="rental-contract-modal rc-modal-service-order" onClick={(e) => e.stopPropagation()}>
        {/* Barra Superior de Ações com Design Padronizado do Sistema */}
        <div className="rc-modal-topbar rc-modal-topbar-os no-print">
          <div className="rc-topbar-left">
            {returnServiceOrderCode && (
              <button
                type="button"
                className="rc-action-btn rc-action-back-os"
                onClick={onClose}
                title={`Voltar para a Ordem de Serviço #${returnServiceOrderCode}`}
              >
                <ArrowLeft size={14} />
                <span>Voltar p/ O.S. #{returnServiceOrderCode}</span>
              </button>
            )}
            <div className="rc-topbar-brand-badge">
              <FileText size={16} className="text-gold" />
              <span>Orçamento Comercial</span>
            </div>
            <span className="rc-topbar-status-chip">
              {quote.status === 'Aprovado' ? 'Proposta Aprovada' : (quote.status === 'Vencido' ? 'Proposta Vencida' : 'Proposta Aberta')}
            </span>
          </div>

          <div className="rc-topbar-actions">
            <button
              type="button"
              className="rc-action-btn rc-action-whatsapp"
              onClick={handleCopyWhatsApp}
              title="Copiar proposta e abrir WhatsApp com o cliente"
            >
              <Share2 size={14} />
              <span>WhatsApp</span>
            </button>
            <button
              type="button"
              className="rc-action-btn rc-action-download"
              onClick={handleDownloadPdf}
              disabled={isDownloadingPdf}
              title="Baixar Proposta Oficial em PDF"
            >
              {isDownloadingPdf ? (
                <>
                  <Loader size={14} className="spinner" />
                  <span>Baixando...</span>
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
              title="Imprimir Orçamento (A4)"
            >
              <Printer size={14} />
              <span>Imprimir</span>
            </button>
            <button
              type="button"
              className="rc-action-btn rc-action-close"
              onClick={onClose}
              title={returnServiceOrderCode ? `Fechar orçamento e voltar para a O.S. #${returnServiceOrderCode}` : 'Fechar Janela'}
              aria-label="Fechar"
            >
              <X size={15} />
              <span>{returnServiceOrderCode ? 'Voltar à O.S.' : 'Fechar'}</span>
            </button>
          </div>
        </div>

        {/* Folha do Documento A4 Timbrada & Autenticada */}
        <div className="rc-document-sheet rc-document-sheet-megaprint" ref={sheetRef}>
          {/* Cabeçalho Corporativo Oficial Timbrado com Logo Mega Print */}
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
                <div className="rc-ci-row">{companyInfo.legalName}: CNPJ: {companyInfo.cnpj}</div>
                <div className="rc-ci-row">{companyInfo.address}</div>
                <div className="rc-ci-row">Fone / WhatsApp: {companyInfo.phone}</div>
                <div className="rc-ci-row rc-ci-email">{companyInfo.email}</div>
              </div>
            </div>

            <div className="rc-header-meta-col">
              <div className="rc-contract-meta-card">
                <span className="rc-meta-type-tag">ORÇAMENTO COMERCIAL</span>
                <strong className="rc-meta-code-val">#{quote.code}</strong>
                <span className="rc-meta-legal-ref">Proposta Comercial Formal</span>
                <span className="rc-meta-issue-date">
                  Emissão: {formatDateBR(quote.issue_date || new Date().toISOString().split('T')[0])}
                </span>
                <span className="rc-meta-date" style={{ color: '#d97706', fontWeight: 600 }}>
                  Válido até: {formatDateBR(quote.expiry_date)}
                </span>
              </div>
            </div>
          </div>

          <div className="rc-title-bar">
            <h2>
              {isMegaFilmes
                ? 'PROPOSTA COMERCIAL DE SERVIÇOS AUDIOVISUAIS & PRODUÇÃO'
                : 'PROPOSTA COMERCIAL DE FORNECIMENTO & SERVIÇOS GRÁFICOS'}
            </h2>
          </div>

          {/* Dados das Partes (2 Colunas Compactas e Elegantes) */}
          <div className="rc-parties-grid">
            <div className="rc-party-card">
              <h3 className="rc-card-title">
                <Building size={13} /> EMPRESA FORNECEDORA
              </h3>
              <p><strong>Razão:</strong> {companyInfo.legalName} ({companyInfo.brandTitle})</p>
              <p><strong>Sede:</strong> {companyInfo.addressShort}</p>
              <p><strong>Vendedor / Consultor:</strong> {authorizerName} ({authorizerRole})</p>
            </div>

            <div className="rc-party-card">
              <h3 className="rc-card-title">
                <User size={13} /> CLIENTE / CONTRATANTE
              </h3>
              <p><strong>Nome / Razão:</strong> {quote.client_name}</p>
              <p>
                <strong>CPF / CNPJ:</strong> {quote.client_document || 'Não informado'} •{' '}
                <strong>Telefone:</strong> {quote.client_phone || 'Não informado'}
              </p>
              {quote.client_email && <p><strong>E-mail:</strong> {quote.client_email}</p>}
              {quote.client_address && <p><strong>Endereço:</strong> {quote.client_address}</p>}
              {quote.client_notes && <p><strong>Obs. / Detalhes:</strong> {quote.client_notes}</p>}
            </div>
          </div>

          {/* Faixa de Condições & Prazos Comerciais */}
          <div className="rc-schedule-strip">
            <div className="rc-sched-box">
              <span className="rc-sched-lbl">FORMA DE PAGAMENTO</span>
              <span className="rc-sched-val">
                <CreditCard size={13} /> {quote.payment_method || '50% entrada + 50% na retirada'}
              </span>
            </div>

            <div className="rc-sched-box highlight">
              <span className="rc-sched-lbl">PRAZO DE PRODUÇÃO / ENTREGA</span>
              <span className="rc-sched-val">
                <Clock size={13} /> {quote.delivery_deadline || '2 a 3 dias úteis'}
              </span>
            </div>

            <div className="rc-sched-box duration">
              <span className="rc-sched-lbl">VALIDADE DA PROPOSTA</span>
              <span className="rc-sched-val">
                <Calendar size={13} /> {formatDateBR(quote.expiry_date)}
              </span>
            </div>
          </div>

          {/* Tabela de Produtos & Serviços */}
          <div className="rc-items-section">
            <table className="rc-items-table">
              <thead>
                <tr>
                  <th style={{ width: '42%' }}>Item / Especificações do Produto ou Serviço</th>
                  <th style={{ width: '22%' }}>Dimensões / Modo</th>
                  <th style={{ width: '8%', textAlign: 'center' }}>Qtd</th>
                  <th style={{ width: '13%', textAlign: 'right' }}>Valor Unit./m²</th>
                  <th style={{ width: '15%', textAlign: 'right' }}>Subtotal</th>
                </tr>
              </thead>
              <tbody>
                {(quote.items || []).map((it, idx) => (
                  <tr key={idx}>
                    <td>
                      <strong>{it.name}</strong>
                      {it.category && <span className="rc-table-cat"> • {it.category}</span>}
                      {it.finishing && (
                        <div className="rc-table-asset-sub">
                          Acabamento: {it.finishing}
                        </div>
                      )}
                    </td>
                    <td>
                      {it.calc_type === 'm2' ? (
                        <span>{it.width}m × {it.height}m <strong>({it.m2} m²)</strong></span>
                      ) : (
                        <span>Unidade / Peça</span>
                      )}
                    </td>
                    <td style={{ textAlign: 'center' }}>{it.quantity} un</td>
                    <td style={{ textAlign: 'right' }}>{formatCurrency(it.unit_price)}</td>
                    <td style={{ textAlign: 'right' }}>
                      <strong>{formatCurrency(it.total)}</strong>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Observações da Proposta (se houver) */}
          {quote.notes && (
            <div style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '8px',
              padding: '10px 14px',
              marginTop: '12px',
              fontSize: '0.76rem',
              color: '#334155'
            }}>
              <strong style={{ display: 'block', color: '#0f172a', marginBottom: '4px' }}>
                📝 Observações Gerais &amp; Especificações Técnicas:
              </strong>
              <div style={{ whiteSpace: 'pre-wrap' }}>{quote.notes}</div>
            </div>
          )}

          {/* Resumo Financeiro & Chave Pix */}
          <div style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            background: '#f1f5f9',
            border: '1px solid #cbd5e1',
            borderRadius: '8px',
            padding: '12px 18px',
            marginTop: '12px',
            gap: '16px'
          }}>
            <div style={{ fontSize: '0.76rem', color: '#334155' }}>
              <strong style={{ color: '#0f172a' }}>Dados para Pagamento / Sinal via Pix:</strong>
              <div>Chave Pix: <strong>{companyInfo.pixPhone}</strong> (Telefone) ou <strong>{companyInfo.pixCnpj}</strong> (CNPJ)</div>
              <div>Beneficiário: {companyInfo.pixBeneficiary}</div>
            </div>

            <div style={{ textAlign: 'right', minWidth: '220px' }}>
              <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
                Subtotal: <strong>{formatCurrency(quote.subtotal || quote.total)}</strong>
              </div>
              {Number(quote.discount) > 0 && (
                <div style={{ fontSize: '0.8rem', color: '#16a34a' }}>
                  Desconto Especial: <strong>- {formatCurrency(quote.discount)}</strong>
                </div>
              )}
              <div style={{ fontSize: '1.15rem', fontWeight: 900, color: '#0f172a', marginTop: '2px' }}>
                TOTAL: <span style={{ color: '#16a34a' }}>{formatCurrency(quote.total)}</span>
              </div>
            </div>
          </div>

          {/* Cláusulas e Condições Comerciais */}
          <div className="rc-terms-box">
            {isMegaFilmes ? (
              <>
                <h4 className="rc-terms-title">CONDIÇÕES GERAIS DE PRESTAÇÃO DE SERVIÇOS AUDIOVISUAIS</h4>
                <ol className="rc-terms-list">
                  <li><strong>CONFIRMAÇÃO &amp; RESERVA DE DATA:</strong> A reserva da equipe, equipamentos e cronograma de captação somente é confirmada após o aceite formal desta proposta e o pagamento do sinal/entrada acordado.</li>
                  <li><strong>EXECUÇÃO &amp; LOGÍSTICA TÉCNICA:</strong> O contratante compromete-se a garantir livre acesso da equipe ao local do evento/gravação, bem como pontos de energia elétrica compatíveis e autorizações necessárias para captação e transmissão.</li>
                  <li><strong>PÓS-PRODUÇÃO &amp; ENTREGA:</strong> O prazo de edição e entrega final do material audiovisual passa a contar a partir da data de realização do último dia de gravação/evento ou entrega das referências solicitadas ao cliente.</li>
                  <li><strong>DIREITOS &amp; USO DE IMAGEM:</strong> O contratante declara possuir as autorizações de imagem, voz e propriedade intelectual aplicáveis ao conteúdo gravado, respondendo pela respectiva exibição e divulgação.</li>
                </ol>
              </>
            ) : (
              <>
                <h4 className="rc-terms-title">CONDIÇÕES GERAIS DE FORNECIMENTO &amp; PRODUÇÃO GRÁFICA</h4>
                <ol className="rc-terms-list">
                  <li><strong>APROVAÇÃO DA ARTE:</strong> A produção somente será iniciada após aprovação formal do layout/arte digital pelo cliente e confirmação do pagamento do sinal/entrada acordado.</li>
                  <li><strong>FIDELIDADE DE CORES:</strong> Pequenas variações de tonalidade (até 10%) podem ocorrer entre a visualização em telas RGB e a impressão real em CMYK, o que é inerente ao processo gráfico industrial.</li>
                  <li><strong>DIREITOS &amp; RESPONSABILIDADE:</strong> O cliente declara possuir os direitos de uso das marcas, imagens e logotipos fornecidos para reprodução nos materiais encomendados.</li>
                  <li><strong>RETIRADA &amp; INSTALAÇÃO:</strong> O prazo de entrega informado passa a contar a partir do dia útil subsequente à aprovação final da arte e confirmação financeira.</li>
                </ol>
              </>
            )}
          </div>

          {/* Campo de Assinaturas com Autenticação Digital Sistêmica e QR Code */}
          <div className="rc-signatures-grid-v2 rc-signatures-megaprint">
            <div className="rc-sig-client-box">
              <div className="rc-sig-line"></div>
              <span className="rc-sig-name">{quote.client_name}</span>
              <span className="rc-sig-role">CLIENTE / DE ACORDO COM A PROPOSTA</span>
              <span className="rc-sig-doc">CPF/CNPJ: {quote.client_document || '_______________'}</span>
              <small className="rc-sig-subtext">Aceite comercial e autorização de produção</small>
            </div>

            <div className="rc-sig-systemic-box">
              <div className="rc-qrcode-wrap">
                {qrCodeDataUrl ? (
                  <img src={qrCodeDataUrl} alt="QR Code de Autenticação Sistêmica" className="rc-qrcode-img" />
                ) : (
                  <div className="rc-qrcode-placeholder"><QrIcon size={34} /></div>
                )}
              </div>
              <div className="rc-systemic-info">
                <span className="rc-systemic-badge">
                  <ShieldCheck size={11} /> AUTENTICAÇÃO DIGITAL SISTÊMICA
                </span>
                <strong className="rc-systemic-authorizer">{authorizerName}</strong>
                <span className="rc-systemic-role">{authorizerRole} • {brandShort}</span>
                <span className="rc-systemic-hash">Registro: <code>{quoteHash}</code></span>
                <span className="rc-systemic-validity">Válido eletronicamente conforme Lei 14.063/20</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
