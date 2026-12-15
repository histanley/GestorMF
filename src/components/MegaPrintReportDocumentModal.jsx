import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Printer,
  Download,
  FileText,
  Calendar,
  Building,
  ShieldCheck,
  QrCode as QrIcon,
  Loader,
  TrendingUp,
  Layers,
  Filter
} from 'lucide-react';
import QRCode from 'qrcode';
import html2canvas from 'html2canvas';
import { jsPDF } from 'jspdf';
import { alertDialog } from '../utils/dialog';
import { apiRegisterIssuedDocument } from '../utils/api';

const formatBRL = (val) => {
  const num = Number(val) || 0;
  return num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
};

const formatDateBR = (dateStr) => {
  if (!dateStr) return '—';
  const parts = String(dateStr).split('T')[0].split(' ')[0].split('-');
  if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return dateStr;
};

export default function MegaPrintReportDocumentModal({
  company = 'megaprint',
  analytics,
  activeReport,
  filterSummary,
  currentUser,
  onClose
}) {
  const isMegaFilmes = company === 'megafilmes';
  const companyInfo = isMegaFilmes
    ? {
        brandTitle: 'MEGAFILMES PRODUÇÕES AUDIOVISUAIS',
        brandShort: 'MegaFilmes',
        legalName: 'RG DA SILVA - ME',
        cnpj: '21.973.641/0001-00',
        address: 'Alameda dos Tatus, 155 - Dr. Silvio Leite - CEP: 69314-318 - Boa Vista / RR',
        phone: '(95) 99815-1738',
        email: 'megafilmesefotografia@gmail.com',
      }
    : {
        brandTitle: 'MEGA PRINT COMUNICAÇÃO VISUAL',
        brandShort: 'Mega Print',
        legalName: 'S. O. DO NASCIMENTO',
        cnpj: '54.901.981/0001-77',
        address: 'Rua Sardinha, 1051, Santa Tereza - Boa Vista / RR',
        phone: '(95) 98121-3537',
        email: 'megaprintrr@gmail.com',
      };

  const [docScope, setDocScope] = useState('full'); // 'full' | 'active'
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('');
  const sheetRef = useRef(null);

  const now = useMemo(() => new Date(), []);
  const issueDateISO = useMemo(() => now.toISOString().split('T')[0], [now]);
  const docCode = useMemo(() => {
    const pad = (n) => String(n).padStart(2, '0');
    const prefix = isMegaFilmes ? 'REL-MF-' : 'REL-';
    return `${prefix}${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}-${pad(now.getHours())}${pad(now.getMinutes())}`;
  }, [now, isMegaFilmes]);

  const authorizerName = currentUser?.name || 'Rodrigo Guedes';
  const rawRole = String(currentUser?.role || '').toUpperCase();
  const authorizerRole = rawRole === 'ADMIN'
    ? 'Diretor Administrativo & Comercial'
    : (isMegaFilmes ? 'Gestor Comercial MegaFilmes' : 'Gestor Comercial Mega Print');

  const docHash = useMemo(() => {
    const str = `${docCode}-${analytics.netRevenue.toFixed(2)}-${analytics.grossProfit.toFixed(2)}-${authorizerName}`;
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = (hash << 5) - hash + str.charCodeAt(i);
      hash |= 0;
    }
    const prefix = isMegaFilmes ? 'AUTH-MFR-' : 'AUTH-MPR-';
    return prefix + Math.abs(hash).toString(16).toUpperCase().padStart(8, '0');
  }, [docCode, analytics.netRevenue, analytics.grossProfit, authorizerName, isMegaFilmes]);

  useEffect(() => {
    const verifyUrl = `https://gestormf.shop/validar.php?code=${encodeURIComponent(docCode)}&type=report&auth=${encodeURIComponent(docHash)}`;
    QRCode.toDataURL(verifyUrl, {
      width: 200,
      margin: 1,
      color: { dark: '#0f172a', light: '#ffffff' }
    })
      .then((url) => setQrCodeDataUrl(url))
      .catch(() => {});
  }, [docCode, docHash]);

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
        scale: 2,
        useCORS: true,
        allowTaint: true,
        logging: false,
        backgroundColor: '#ffffff'
      });

      element.style.minHeight = prevMinHeight;

      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4'
      });

      const pageWidth = pdf.internal.pageSize.getWidth();
      const pageHeight = pdf.internal.pageSize.getHeight();
      const imgData = canvas.toDataURL('image/jpeg', 0.96);
      const imgHeight = (canvas.height * pageWidth) / canvas.width;

      let heightLeft = imgHeight;
      let position = 0;

      pdf.addImage(imgData, 'JPEG', 0, position, pageWidth, imgHeight);
      heightLeft -= pageHeight;

      while (heightLeft > 2) {
        position = heightLeft - imgHeight;
        pdf.addPage();
        pdf.addImage(imgData, 'JPEG', 0, position, pageWidth, imgHeight);
        heightLeft -= pageHeight;
      }

      const scopeTag = docScope === 'full' ? 'Completo' : activeReport;
      const companyTag = isMegaFilmes ? 'MegaFilmes' : 'MegaPrint';
      const filename = `Relatorio_${companyTag}_${scopeTag}_${docCode}.pdf`;
      pdf.save(filename);

      alertDialog({
        title: 'PDF Oficial Baixado!',
        message: `O documento ${filename} foi gerado no padrão oficial ${companyInfo.brandShort}.`,
        variant: 'success'
      });
    } catch (err) {
      console.error('Erro ao gerar PDF do relatório:', err);
      window.print();
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const showProfitSection = docScope === 'full' || activeReport === 'profit_loss';
  const showQuotesSection = docScope === 'full' || activeReport === 'quotes_sales';
  const showMaterialsSection = docScope === 'full' || activeReport === 'materials_roi';
  const showClientsSection = docScope === 'full' || activeReport === 'clients_ranking';

  const reportTitle =
    docScope === 'full'
      ? 'RELATÓRIO GERENCIAL COMPLETO — RESULTADO, ORÇAMENTOS & MATERIAIS'
      : activeReport === 'profit_loss'
      ? 'RELATÓRIO GERENCIAL DE LUCRO, PREJUÍZO & CAIXA'
      : activeReport === 'quotes_sales'
      ? 'RELATÓRIO DE CONVERSÃO: ORÇAMENTOS EM VENDAS'
      : activeReport === 'materials_roi'
      ? 'RELATÓRIO DE MATERIAIS: VALOR COMPRADO × RECEITA GERADA'
      : 'RELATÓRIO DE CLIENTES (CURVA ABC) & RANKING DE PRODUTOS';

  // Registro automático do relatório gerencial no acervo de validação (QR Code)
  useEffect(() => {
    if (!docCode || !docHash) return;
    apiRegisterIssuedDocument({
      code: docCode,
      docType: isMegaFilmes ? 'megafilmes_report' : 'megaprint_report',
      brand: isMegaFilmes ? 'megafilmes' : 'megaprint',
      title: reportTitle,
      holderName: companyInfo.brandTitle,
      holderRole: docScope === 'full' ? 'Relatório Executivo Completo' : 'Relatório Gerencial Filtrado',
      referencePeriod: filterSummary?.periodLabel || formatDateBR(issueDateISO),
      statusLabel: 'Auditado & Emitido Oficialmente',
      totalAmount: Number(analytics?.netRevenue ?? 0),
      authorizerName,
      authorizerRole,
      authSignature: docHash,
      issuedAtLabel: formatDateBR(issueDateISO),
      summaryItems: [
        { label: 'Período Analisado', value: filterSummary?.periodLabel || 'Geral' },
        { label: 'Escopo', value: docScope === 'full' ? 'Completo' : activeReport },
        { label: 'Registros de Vendas / Orçamentos', value: `${analytics?.totalSalesCount || 0} venda(s) • ${analytics?.totalQuotesCount || 0} orçamento(s)` },
        { label: 'Faturamento Líquido', value: formatBRL(analytics?.netRevenue || 0) },
        { label: 'Resultado Operacional (CMV)', value: formatBRL(analytics?.operatingProfit || 0) },
      ],
    }).catch(() => {});
  }, [
    docCode,
    docHash,
    docScope,
    activeReport,
    reportTitle,
    filterSummary?.periodLabel,
    analytics?.netRevenue,
    analytics?.operatingProfit,
    analytics?.totalSalesCount,
    analytics?.totalQuotesCount,
    authorizerName,
    authorizerRole,
    issueDateISO,
    isMegaFilmes,
    companyInfo.brandTitle,
  ]);

  return (
    <div className="modal-overlay rental-contract-overlay" onClick={onClose}>
      <div className="rental-contract-modal" onClick={(e) => e.stopPropagation()}>
        {/* Barra Superior de Ações Padronizada Mega Print */}
        <div className="rc-modal-topbar no-print">
          <div className="rc-topbar-left">
            <div className="rc-topbar-brand-badge">
              <FileText size={16} className="text-gold" />
              <span>Documento Oficial {companyInfo.brandShort}</span>
            </div>

            <div className="mpr-doc-scope-switch">
              <button
                type="button"
                className={docScope === 'full' ? 'active' : ''}
                onClick={() => setDocScope('full')}
              >
                Relatório Completo
              </button>
              <button
                type="button"
                className={docScope === 'active' ? 'active' : ''}
                onClick={() => setDocScope('active')}
              >
                Somente Aba Atual
              </button>
            </div>
          </div>

          <div className="rc-topbar-actions">
            <button
              type="button"
              className="rc-action-btn rc-action-download"
              onClick={handleDownloadPdf}
              disabled={isDownloadingPdf}
              title="Baixar Relatório Oficial em PDF"
            >
              {isDownloadingPdf ? (
                <>
                  <Loader size={15} className="spinner" />
                  <span>Gerando PDF...</span>
                </>
              ) : (
                <>
                  <Download size={15} />
                  <span>Baixar PDF</span>
                </>
              )}
            </button>
            <button
              type="button"
              className="rc-action-btn rc-action-print"
              onClick={handlePrint}
              title="Imprimir Relatório (A4)"
            >
              <Printer size={15} />
              <span>Imprimir</span>
            </button>
            <button
              type="button"
              className="rc-action-btn rc-action-close"
              onClick={onClose}
              title="Fechar"
            >
              <X size={16} />
              <span>Fechar</span>
            </button>
          </div>
        </div>

        {/* Folha A4 Timbrada Mega Print */}
        <div className="rc-document-sheet rc-document-sheet-megaprint" ref={sheetRef}>
          {/* Cabeçalho Corporativo Oficial idêntico ao Orçamento Mega Print */}
          <div className="rc-doc-header-official rc-doc-header-megaprint">
            <div className="rc-header-logo-col rc-header-logo-col-megaprint">
              <img
                src={isMegaFilmes ? '/assets/megafilmes-logo-light.png' : '/assets/megaprint-logo-light.png?v=20261130_4'}
                alt={companyInfo.brandTitle}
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
                <span className="rc-meta-type-tag">RELATÓRIO GERENCIAL</span>
                <strong className="rc-meta-code-val">#{docCode}</strong>
                <span className="rc-meta-legal-ref">Auditoria &amp; BI Comercial</span>
                <span className="rc-meta-issue-date">Emissão: {formatDateBR(issueDateISO)}</span>
                <span className="rc-meta-date" style={{ color: '#0284c7', fontWeight: 700 }}>
                  Período: {filterSummary.periodLabel}
                </span>
              </div>
            </div>
          </div>

          <div className="rc-title-bar">
            <h2>{reportTitle}</h2>
          </div>

          {/* Bloco de Escopo e Filtros Aplicados */}
          <div className="rc-parties-grid">
            <div className="rc-party-card">
              <h3 className="rc-card-title">
                <Building size={13} /> UNIDADE &amp; RESPONSÁVEL
              </h3>
              <p><strong>Empresa:</strong> {companyInfo.legalName} ({companyInfo.brandTitle})</p>
              <p><strong>Emitido por:</strong> {authorizerName} ({authorizerRole})</p>
              <p><strong>Registros analisados:</strong> {analytics.totalSalesCount} venda(s) • {analytics.totalQuotesCount} orçamento(s)</p>
            </div>

            <div className="rc-party-card">
              <h3 className="rc-card-title">
                <Filter size={13} /> PARÂMETROS &amp; FILTROS DO RELATÓRIO
              </h3>
              <p><strong>Período:</strong> {filterSummary.periodLabel}</p>
              <p><strong>Modalidade / Pagamento:</strong> {filterSummary.modalityLabel} • {filterSummary.payStatusLabel}</p>
              <p><strong>Cliente / Categoria:</strong> {filterSummary.clientLabel} • {filterSummary.categoryLabel}</p>
            </div>
          </div>

          {/* Faixa Executiva de Indicadores-Chave */}
          <div className="rc-schedule-strip">
            <div className="rc-sched-box">
              <span className="rc-sched-lbl">FATURAMENTO LÍQUIDO</span>
              <span className="rc-sched-val" style={{ color: '#0369a1', fontWeight: 800 }}>
                <TrendingUp size={13} /> {formatBRL(analytics.netRevenue)}
              </span>
            </div>

            <div className="rc-sched-box highlight">
              <span className="rc-sched-lbl">MATERIAL COMPRADO (INVEST.)</span>
              <span className="rc-sched-val" style={{ color: '#b45309', fontWeight: 800 }}>
                <Layers size={13} /> {formatBRL(analytics.totalPurchasedValue)}
              </span>
            </div>

            <div className="rc-sched-box duration">
              <span className="rc-sched-lbl">
                {analytics.operatingProfit >= 0 ? 'LUCRO OPERACIONAL (CMV)' : 'PREJUÍZO OPERACIONAL'}
              </span>
              <span
                className="rc-sched-val"
                style={{ color: analytics.operatingProfit >= 0 ? '#15803d' : '#dc2626', fontWeight: 800 }}
              >
                <Calendar size={13} /> {formatBRL(analytics.operatingProfit)} ({analytics.operatingMarginPct.toFixed(1)}%)
              </span>
            </div>
          </div>

          {/* SEÇÃO 1: DRE LUCRO, PREJUÍZO & CAIXA */}
          {showProfitSection && (
            <div className="mpr-doc-section">
              <h4 className="mpr-doc-section-title">1. DEMONSTRATIVO DE LUCRO, PREJUÍZO &amp; CAIXA (DRE ENXUTA)</h4>
              <table className="rc-items-table">
                <thead>
                  <tr>
                    <th style={{ width: '58%' }}>Indicador Financeiro</th>
                    <th style={{ width: '24%', textAlign: 'right' }}>Valor (R$)</th>
                    <th style={{ width: '18%', textAlign: 'right' }}>% s/ Rec. Líq.</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td><strong>(+) Receita Bruta de Vendas</strong> (antes de descontos)</td>
                    <td style={{ textAlign: 'right' }}><strong>{formatBRL(analytics.grossRevenue)}</strong></td>
                    <td style={{ textAlign: 'right' }}>
                      {analytics.netRevenue > 0 ? `${((analytics.grossRevenue / analytics.netRevenue) * 100).toFixed(1)}%` : '0.0%'}
                    </td>
                  </tr>
                  <tr>
                    <td style={{ paddingLeft: '18px' }}>(-) Descontos Comerciais Concedidos</td>
                    <td style={{ textAlign: 'right', color: '#dc2626' }}>- {formatBRL(analytics.totalDiscounts)}</td>
                    <td style={{ textAlign: 'right' }}>
                      {analytics.netRevenue > 0 ? `-${((analytics.totalDiscounts / analytics.netRevenue) * 100).toFixed(1)}%` : '0.0%'}
                    </td>
                  </tr>
                  <tr style={{ background: '#f8fafc' }}>
                    <td><strong>(=) Receita Líquida de Vendas</strong></td>
                    <td style={{ textAlign: 'right' }}><strong>{formatBRL(analytics.netRevenue)}</strong></td>
                    <td style={{ textAlign: 'right' }}><strong>100.0%</strong></td>
                  </tr>
                  <tr>
                    <td style={{ paddingLeft: '18px' }}>(-) Custo Consumido dos Materiais Vendidos (CMV Real Catálogo)</td>
                    <td style={{ textAlign: 'right', color: '#b45309' }}>- {formatBRL(analytics.totalCMV)}</td>
                    <td style={{ textAlign: 'right' }}>
                      {analytics.netRevenue > 0 ? `-${((analytics.totalCMV / analytics.netRevenue) * 100).toFixed(1)}%` : '0.0%'}
                    </td>
                  </tr>
                  <tr style={{ background: analytics.operatingProfit >= 0 ? '#f0fdf4' : '#fef2f2' }}>
                    <td>
                      <strong style={{ color: analytics.operatingProfit >= 0 ? '#15803d' : '#dc2626' }}>
                        (=) {analytics.operatingProfit >= 0 ? 'LUCRO OPERACIONAL BRUTO (Vendas - CMV)' : 'PREJUÍZO OPERACIONAL BRUTO'}
                      </strong>
                    </td>
                    <td style={{ textAlign: 'right', color: analytics.operatingProfit >= 0 ? '#15803d' : '#dc2626' }}>
                      <strong>{formatBRL(analytics.operatingProfit)}</strong>
                    </td>
                    <td style={{ textAlign: 'right', color: analytics.operatingProfit >= 0 ? '#15803d' : '#dc2626' }}>
                      <strong>{analytics.operatingMarginPct.toFixed(1)}%</strong>
                    </td>
                  </tr>
                  <tr>
                    <td>(-) Total Registrado em Compras de Materiais (Insumos)</td>
                    <td style={{ textAlign: 'right', color: '#b45309' }}>- {formatBRL(analytics.totalPurchasedValue)}</td>
                    <td style={{ textAlign: 'right' }}>
                      {analytics.netRevenue > 0 ? `-${((analytics.totalPurchasedValue / analytics.netRevenue) * 100).toFixed(1)}%` : '—'}
                    </td>
                  </tr>
                  <tr style={{ background: analytics.netAfterPurchases >= 0 ? '#f0fdf4' : '#fef2f2' }}>
                    <td>
                      <strong style={{ color: analytics.netAfterPurchases >= 0 ? '#15803d' : '#dc2626' }}>
                        (=) RESULTADO SOBRE COMPRAS (Faturamento Líq. - Compras)
                      </strong>
                    </td>
                    <td style={{ textAlign: 'right', color: analytics.netAfterPurchases >= 0 ? '#15803d' : '#dc2626' }}>
                      <strong>{formatBRL(analytics.netAfterPurchases)}</strong>
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <strong>{analytics.materialsROI !== null ? `ROI ${analytics.materialsROI.toFixed(1)}%` : '—'}</strong>
                    </td>
                  </tr>
                  <tr>
                    <td>• Caixa Efetivamente Recebido ({analytics.receiptRatePct.toFixed(1)}%) / A Receber</td>
                    <td style={{ textAlign: 'right', color: '#0369a1' }}><strong>{formatBRL(analytics.totalReceived)}</strong></td>
                    <td style={{ textAlign: 'right', color: '#d97706' }}>A rec.: {formatBRL(analytics.totalReceivable)}</td>
                  </tr>
                </tbody>
              </table>

              {analytics.salesWithProfit.length > 0 && (
                <>
                  <h4 className="mpr-doc-section-title" style={{ marginTop: '12px' }}>
                    DETALHAMENTO DE LUCRO / PREJUÍZO POR PEDIDO (OS)
                  </h4>
                  <table className="rc-items-table">
                    <thead>
                      <tr>
                        <th style={{ width: '14%' }}>Código</th>
                        <th style={{ width: '26%' }}>Cliente</th>
                        <th style={{ width: '12%' }}>Data</th>
                        <th style={{ width: '14%', textAlign: 'right' }}>Venda</th>
                        <th style={{ width: '14%', textAlign: 'right' }}>Custo CMV</th>
                        <th style={{ width: '20%', textAlign: 'right' }}>Lucro / Prejuízo</th>
                      </tr>
                    </thead>
                    <tbody>
                      {analytics.salesWithProfit.slice(0, 25).map((s) => (
                        <tr key={s.id}>
                          <td><strong>{s.code}</strong></td>
                          <td>{s.client_name}</td>
                          <td>{formatDateBR(s.saleDate)}</td>
                          <td style={{ textAlign: 'right' }}>{formatBRL(s.total)}</td>
                          <td style={{ textAlign: 'right' }}>{formatBRL(s.estimatedCost)}</td>
                          <td style={{ textAlign: 'right', color: s.grossProfit >= 0 ? '#15803d' : '#dc2626', fontWeight: 700 }}>
                            {formatBRL(s.grossProfit)} ({s.marginPct.toFixed(1)}%)
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              )}
            </div>
          )}

          {/* SEÇÃO 2: ORÇAMENTOS -> VENDAS */}
          {showQuotesSection && (
            <div className="mpr-doc-section">
              <h4 className="mpr-doc-section-title">
                2. RASTREABILIDADE DE CONVERSÃO: ORÇAMENTOS → VENDAS ({analytics.conversionRateCount.toFixed(1)}% em qtd • {analytics.conversionRateValue.toFixed(1)}% em R$)
              </h4>
              <table className="rc-items-table">
                <thead>
                  <tr>
                    <th style={{ width: '14%' }}>Orçamento</th>
                    <th style={{ width: '26%' }}>Cliente</th>
                    <th style={{ width: '12%' }}>Emissão</th>
                    <th style={{ width: '14%', textAlign: 'right' }}>Valor Orçado</th>
                    <th style={{ width: '16%', textAlign: 'center' }}>Conversão</th>
                    <th style={{ width: '18%', textAlign: 'right' }}>Venda / OS</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.trackedQuotes.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', color: '#64748b' }}>
                        Nenhum orçamento registrado no período selecionado.
                      </td>
                    </tr>
                  ) : (
                    analytics.trackedQuotes.slice(0, 30).map((q) => (
                      <tr key={q.id}>
                        <td><strong>#{q.code}</strong></td>
                        <td>{q.client_name}</td>
                        <td>{formatDateBR(q.issueDate)}</td>
                        <td style={{ textAlign: 'right' }}>{formatBRL(q.total)}</td>
                        <td style={{ textAlign: 'center', fontWeight: 700, color: q.isConverted ? '#15803d' : q.effectiveStatus === 'Pendente' ? '#d97706' : '#dc2626' }}>
                          {q.isConverted ? 'CONVERTIDO' : q.effectiveStatus.toUpperCase()}
                        </td>
                        <td style={{ textAlign: 'right' }}>
                          {q.linkedSale ? (
                            <strong>#{q.linkedSale.code} ({formatBRL(q.linkedSale.total)})</strong>
                          ) : (
                            <span style={{ color: '#94a3b8' }}>Não convertido</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* SEÇÃO 3: MATERIAIS (VALOR COMPRADO x RECEITA GERADA) */}
          {showMaterialsSection && (
            <div className="mpr-doc-section">
              <h4 className="mpr-doc-section-title">
                3. MATERIAIS &amp; INSUMOS: VALOR COMPRADO × RECEITA GERADA × LUCRO/PREJUÍZO
              </h4>
              <table className="rc-items-table">
                <thead>
                  <tr>
                    <th style={{ width: '28%' }}>Material / Produto</th>
                    <th style={{ width: '13%', textAlign: 'right' }}>Comprado (R$)</th>
                    <th style={{ width: '13%', textAlign: 'right' }}>Qtd/m² Usada</th>
                    <th style={{ width: '14%', textAlign: 'right' }}>Custo CMV</th>
                    <th style={{ width: '14%', textAlign: 'right' }}>Gerado (R$)</th>
                    <th style={{ width: '18%', textAlign: 'right' }}>Saldo / Lucro</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.materialPerformance.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', color: '#64748b' }}>
                        Sem compras ou saídas de materiais no período.
                      </td>
                    </tr>
                  ) : (
                    analytics.materialPerformance.slice(0, 30).map((mat) => {
                      const mainBalance = mat.purchasedCost > 0 ? mat.purchaseBalance : mat.operationalProfit;
                      return (
                        <tr key={mat.key}>
                          <td>
                            <strong>{mat.name}</strong>
                            <div className="rc-table-asset-sub">{mat.category}</div>
                          </td>
                          <td style={{ textAlign: 'right', color: '#b45309' }}>
                            {mat.purchasedCost > 0 ? formatBRL(mat.purchasedCost) : '—'}
                          </td>
                          <td style={{ textAlign: 'right' }}>
                            {mat.soldM2 > 0 ? `${mat.soldM2.toFixed(2)} m²` : mat.soldQty > 0 ? `${mat.soldQty} un` : '—'}
                          </td>
                          <td style={{ textAlign: 'right' }}>{formatBRL(mat.soldCmv)}</td>
                          <td style={{ textAlign: 'right', color: '#0369a1' }}>
                            <strong>{formatBRL(mat.revenueGenerated)}</strong>
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: 700, color: mainBalance >= 0 ? '#15803d' : '#dc2626' }}>
                            {formatBRL(mainBalance)}
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* SEÇÃO 4: CLIENTES & CURVA ABC */}
          {showClientsSection && (
            <div className="mpr-doc-section">
              <h4 className="mpr-doc-section-title">4. CURVA ABC DE CLIENTES &amp; RENTABILIDADE</h4>
              <table className="rc-items-table">
                <thead>
                  <tr>
                    <th style={{ width: '10%', textAlign: 'center' }}>Classe</th>
                    <th style={{ width: '32%' }}>Cliente</th>
                    <th style={{ width: '10%', textAlign: 'center' }}>Pedidos</th>
                    <th style={{ width: '16%', textAlign: 'right' }}>Faturado</th>
                    <th style={{ width: '16%', textAlign: 'right' }}>Lucro Est.</th>
                    <th style={{ width: '16%', textAlign: 'right' }}>Participação</th>
                  </tr>
                </thead>
                <tbody>
                  {analytics.clientABC.length === 0 ? (
                    <tr>
                      <td colSpan={6} style={{ textAlign: 'center', color: '#64748b' }}>
                        Sem faturamento por cliente no período.
                      </td>
                    </tr>
                  ) : (
                    analytics.clientABC.slice(0, 25).map((c) => (
                      <tr key={c.name}>
                        <td style={{ textAlign: 'center' }}><strong>{c.tier}</strong></td>
                        <td><strong>{c.name}</strong></td>
                        <td style={{ textAlign: 'center' }}>{c.orders}</td>
                        <td style={{ textAlign: 'right' }}>{formatBRL(c.revenue)}</td>
                        <td style={{ textAlign: 'right', color: c.profit >= 0 ? '#15803d' : '#dc2626' }}>
                          <strong>{formatBRL(c.profit)}</strong>
                        </td>
                        <td style={{ textAlign: 'right' }}>{c.share.toFixed(1)}%</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Rodapé de Autenticação Sistêmica Oficial Mega Print */}
          <div className="rc-signatures-grid-v2 rc-signatures-megaprint">
            <div className="rc-sig-client-box">
              <div className="rc-sig-line" />
              <span className="rc-sig-name">DIRETORIA / CONFERÊNCIA GERENCIAL</span>
              <span className="rc-sig-role">{companyInfo.brandTitle}</span>
              <span className="rc-sig-doc">CNPJ: {companyInfo.cnpj}</span>
              <small className="rc-sig-subtext">Documento emitido exclusivamente a partir dos registros do sistema</small>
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
                <span className="rc-systemic-role">{authorizerRole} • {companyInfo.brandShort}</span>
                <span className="rc-systemic-hash">Registro: <code>{docHash}</code></span>
                <span className="rc-systemic-validity">Emitido em {formatDateBR(issueDateISO)}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
