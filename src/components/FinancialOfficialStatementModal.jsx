import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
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
  CheckCircle2,
  AlertCircle,
  QrCode as QrIcon,
  Loader,
  Receipt,
  DollarSign,
  TrendingDown,
  TrendingUp,
  CreditCard,
  Zap,
} from 'lucide-react';
import QRCode from 'qrcode';
import { exportSheetToMultiPagePdf, printOfficialSheet } from '../utils/pdfExport';
import { alertDialog } from '../utils/dialog';
import { apiRegisterIssuedDocument } from '../utils/api';

/**
 * Formata valores numéricos para o padrão monetário brasileiro (R$)
 */
function formatCurrency(val) {
  const num = Number(val) || 0;
  return num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

/**
 * Formata data ISO (YYYY-MM-DD) para formato legível DD/MM/AAAA
 */
function formatDateBR(dateStr) {
  if (!dateStr) return '—';
  try {
    const raw = String(dateStr).split(/[T ]/)[0];
    const parts = raw.split('-');
    if (parts.length === 3) return `${parts[2]}/${parts[1]}/${parts[0]}`;
    return raw;
  } catch {
    return dateStr;
  }
}

/**
 * Modal Oficial de Detalhamento & Fechamento Financeiro
 * Segue estritamente a identidade visual de documento timbrado (A4) do sistema de Aluguéis / Termo Oficial.
 */
export default function FinancialOfficialStatementModal({
  collaborator,
  monthKey = '2026-11',
  monthLabel = 'Novembro de 2026',
  financialSummary = {},
  financialEntries = [],
  statementMissions = [],
  autoAction = null,
  currentUser = null,
  onClose,
}) {
  const sheetRef = useRef(null);
  const didAutoActionRef = useRef(false);
  const [qrCodeDataUrl, setQrCodeDataUrl] = useState('');
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);

  // Responsável pela autorização sistêmica
  const authorizerName = currentUser?.name || 'Diretoria MegaFilmes';
  const rawRole = (currentUser?.role || '').toUpperCase();
  const authorizerRole = rawRole === 'ADMIN'
    ? 'Administrador do Sistema'
    : (rawRole === 'MANAGER' ? 'Gestor de Frota & Operações' : 'Diretoria Administrativa');

  // Código determinístico do comprovante financeiro (Ex: EXT-202611-001)
  const statementCode = useMemo(() => {
    const cleanMonth = String(monthKey || '2026-11').replace(/[^0-9]/g, '');
    const cleanId = String(collaborator?.id || '1').replace(/[^0-9]/g, '').slice(-3).padStart(3, '0');
    return `EXT-${cleanMonth}-${cleanId}`;
  }, [monthKey, collaborator]);

  // Hash determinístico de integridade e autenticidade digital (Lei 14.063/2020)
  const statementHash = useMemo(() => {
    const amt = Number(financialSummary?.netTotal || 0);
    const amtStr = amt % 1 === 0 ? String(amt) : amt.toFixed(2);
    const str = `${statementCode}-${collaborator?.name}-${amtStr}-${monthKey}-${authorizerName}`;
    let hash = 0;
    for (let i = 0; i < str.length; i++) {
      hash = (hash << 5) - hash + str.charCodeAt(i);
      hash |= 0;
    }
    return 'AUTH-FIN-' + Math.abs(hash).toString(16).toUpperCase().padStart(8, '0');
  }, [statementCode, collaborator, financialSummary, monthKey, authorizerName]);

  // Data e hora de emissão formatadas
  const issueDateFormatted = useMemo(() => {
    return new Date().toLocaleDateString('pt-BR');
  }, []);

  // Previsão oficial de quitação (dia 05 do mês subsequente)
  const nextMonthForecast = useMemo(() => {
    try {
      const [y, m] = monthKey.split('-').map(Number);
      const nextDate = new Date(y, m, 5);
      const monthNames = [
        'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
        'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
      ];
      return `Dia 05 de ${monthNames[nextDate.getMonth()]} de ${nextDate.getFullYear()}`;
    } catch {
      return 'Dia 05 do próximo mês';
    }
  }, [monthKey]);

  // Registro automático do documento oficial no acervo de validação (QR Code)
  useEffect(() => {
    if (!statementCode || !statementHash) return;
    const isPaid = Boolean(financialSummary?.isPaid);
    const isCycleOpen = Boolean(financialSummary?.isCycleOpen);
    const effectiveReceivable = isPaid
      ? Number(financialSummary?.paidAmount || financialSummary?.netTotal || 0)
      : Number(financialSummary?.remainingBalance ?? financialSummary?.netTotal ?? 0);
    apiRegisterIssuedDocument({
      code: statementCode,
      docType: 'financial_statement',
      brand: 'megafilmes',
      title: 'Detalhamento & Fechamento Financeiro (Raio-X)',
      holderName: collaborator?.name || 'Colaborador',
      holderRole: collaborator?.role || 'Colaborador Operacional',
      referencePeriod: monthLabel || monthKey,
      statusLabel: isPaid ? 'Quitado' : (isCycleOpen ? 'Em Apuração (Ciclo Aberto até Dia 05)' : 'Pendente de Quitação'),
      totalAmount: effectiveReceivable,
      authorizerName,
      authorizerRole,
      authSignature: statementHash,
      issuedAtLabel: issueDateFormatted,
      summaryItems: [
        { label: 'Competência', value: monthLabel || monthKey },
        { label: 'Subtotal Bruto', value: formatCurrency(financialSummary?.grossTotal || 0) },
        { label: 'Horas Extras Apuradas', value: `${financialSummary?.totalHours || 0}h` },
        { label: 'Diárias de Campo', value: `${financialSummary?.totalDays || 0}d` },
        { label: 'Previsão de Quitação', value: nextMonthForecast || 'Dia 05 útil' },
      ],
    }).catch(() => {});
  }, [statementCode, statementHash, monthLabel, monthKey, collaborator?.name, collaborator?.role, financialSummary?.isPaid, financialSummary?.netTotal, financialSummary?.grossTotal, financialSummary?.totalHours, financialSummary?.totalDays, authorizerName, authorizerRole, issueDateFormatted, nextMonthForecast]);

  // Geração do QR Code de validação pública
  useEffect(() => {
    const verifyUrl = `https://gestormf.shop/validar.php?code=${encodeURIComponent(statementCode)}&auth=${encodeURIComponent(statementHash)}`;
    QRCode.toDataURL(verifyUrl, {
      width: 200,
      margin: 1,
      color: {
        dark: '#0f172a',
        light: '#ffffff',
      },
    })
      .then((url) => setQrCodeDataUrl(url))
      .catch((e) => console.warn('Erro ao gerar QRCode do extrato financeiro:', e));
  }, [statementCode, statementHash]);

  // Scroll to top ao abrir
  useEffect(() => {
    if (sheetRef.current) {
      sheetRef.current.scrollTop = 0;
    }
  }, []);

  // Missões completas com ênfase em Hora Extra (ordenadas destacando horas extras / cronologia)
  const overtimeStats = useMemo(() => {
    const list = Array.isArray(statementMissions) ? statementMissions : [];
    const overtimeList = list.filter(
      (m) => m.remunerationType === 'off_hours' && ((m.offHoursWorked || 0) + (m.extraHoursApproved || 0) > 0) && m.isCompleted
    );
    const totalOvertimeHours = overtimeList.reduce(
      (acc, m) => acc + (m.offHoursWorked || 0) + (m.extraHoursApproved || 0),
      0
    );
    const totalOvertimeVal = overtimeList.reduce((acc, m) => acc + (Number(m.itemAmount) || 0), 0);
    return {
      hasAllMissions: list.length > 0,
      allCount: list.length,
      overtimeCount: overtimeList.length,
      totalOvertimeHours: Number(totalOvertimeHours.toFixed(1)),
      totalOvertimeVal: Number(totalOvertimeVal.toFixed(2)),
    };
  }, [statementMissions]);

  const debitEntries = useMemo(
    () => (financialEntries || []).filter((e) => e.type === 'debit'),
    [financialEntries]
  );

  const carryoverEntries = useMemo(
    () => (financialEntries || []).filter((e) => e.type === 'credit' && e.category === 'carryover'),
    [financialEntries]
  );

  // Limpeza preventiva da classe de impressão ao desmontar
  useEffect(() => {
    return () => {
      document.body.classList.remove('printing-rental-contract');
      document.body.classList.remove('printing-official-statement');
    };
  }, []);

  // Impressão nativa A4 retrato fiel ao documento exportado
  const handlePrint = async () => {
    if (!sheetRef.current) return;
    await printOfficialSheet(sheetRef.current);
  };

  // Download do arquivo PDF em alta definição com suporte multipágina A4
  const handleDownloadPdf = async () => {
    if (!sheetRef.current || isDownloadingPdf) return;
    setIsDownloadingPdf(true);

    try {
      const cleanName = (collaborator.name || 'Colaborador').replace(/[^a-zA-Z0-9_-]/g, '_');
      const filename = `RaioX_Oficial_${cleanName}_${monthKey}.pdf`;

      await exportSheetToMultiPagePdf(sheetRef.current, filename);

      alertDialog({
        title: 'PDF Baixado com Sucesso!',
        message: `O documento oficial ${filename} foi gerado e baixado no seu dispositivo.`,
        variant: 'success',
      });
    } catch (err) {
      console.error('Erro na exportação para PDF:', err);
      window.print();
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  // Disparo automático quando aberto diretamente pelos botões "Baixar PDF" ou "Imprimir" do Raio-X
  useEffect(() => {
    if (!autoAction || !qrCodeDataUrl || didAutoActionRef.current) return;
    didAutoActionRef.current = true;
    const timer = setTimeout(() => {
      if (autoAction === 'pdf') {
        handleDownloadPdf();
      } else if (autoAction === 'print') {
        handlePrint();
      }
    }, 320);
    return () => clearTimeout(timer);
  }, [autoAction, qrCodeDataUrl]);

  // Envio oficial do resumo formatado via WhatsApp
  const handleShareWhatsApp = async () => {
    const isPaid = Boolean(financialSummary.isPaid);
    const isCycleOpen = Boolean(financialSummary.isCycleOpen);
    const receivableNow = isPaid
      ? Number(financialSummary.paidAmount || financialSummary.netTotal || 0)
      : Number(financialSummary.remainingBalance ?? financialSummary.netTotal ?? 0);
    const statusText = isPaid
      ? '✅ QUITADO / PAGO'
      : isCycleOpen
        ? `🟢 EM APURAÇÃO (Ciclo aberto • fecha em ${financialSummary.cycleStatus?.closingDateBR || 'dia 05'})`
        : '⏳ AGUARDANDO QUITAÇÃO (Fechado no dia 05)';

    // Lista de lançamentos discriminados
    const entriesList = (financialEntries || []).slice(0, 15).map((e, idx) => {
      const signal = e.type === 'credit' ? '+' : '-';
      return `  ${idx + 1}. [${formatDateBR(e.date)}] *${e.title}* (${e.categoryLabel || e.category}): ${signal} ${formatCurrency(e.amount)}`;
    }).join('\n');

    const entriesMoreNotice = (financialEntries || []).length > 15
      ? `\n  _(+ ${financialEntries.length - 15} lançamentos detalhados no extrato em PDF)_`
      : '';

    const text = `🎬 *MEGAFILMES — DETALHAMENTO & FECHAMENTO FINANCEIRO OFICIAL*
📄 *Documento Nº:* ${statementCode}
👤 *Colaborador(a):* ${collaborator.name}
💼 *Função:* ${collaborator.role || 'Colaborador Operacional'}
🔑 *Chave PIX:* ${collaborator.pixKey || 'Pendente de cadastro'} ${collaborator.pixType ? `(${collaborator.pixType})` : ''}

📅 *Competência:* ${monthLabel}
📆 *Previsão de Quitação:* ${nextMonthForecast} via PIX
📊 *Status:* ${statusText}

💰 *RESUMO GERAL DA APURAÇÃO:*
• Subtotal Bruto: *${formatCurrency(financialSummary.grossTotal || 0)}*
  - Horas Extras (${financialSummary.totalHours || 0}h): ${formatCurrency(financialSummary.totalHoursVal || 0)}
  - Diárias de Campo (${financialSummary.totalDays || 0}d): ${formatCurrency(financialSummary.totalDaysVal || 0)}
  - Cachês / Fixos (${financialSummary.totalCustomCount || 0}): ${formatCurrency(financialSummary.totalCustomVal || 0)}
• Vales & Adiantamentos Deduzidos: *-${formatCurrency(financialSummary.totalAdvancesVal || 0)}* (${financialSummary.advancesCount || 0} vales)

💵 *${isPaid ? 'TOTAL QUITADO:' : isCycleOpen ? 'VALOR A RECEBER (ATÉ O MOMENTO):' : 'VALOR LÍQUIDO A RECEBER:'}* *${formatCurrency(receivableNow)}*

📋 *DISCRIMINAÇÃO DOS LANÇAMENTOS:*
${entriesList || '  • Nenhum lançamento com crédito/débito registrado no período.'}${entriesMoreNotice}

🔐 *AUTENTICAÇÃO DIGITAL SISTÊMICA:*
• *Responsável:* ${authorizerName} (${authorizerRole})
• *Selo Digital:* ${statementHash}
• *QR Code de Validação:* Integrado ao documento PDF

_MegaFilmes Produções Audiovisuais_
_Alameda dos Tatus, 155 - Dr. Silvio Leite - Boa Vista, RR_`;

    try {
      await navigator.clipboard.writeText(text);

      const rawPhone = String(collaborator.phone || collaborator.phoneNumber || '').replace(/\D/g, '');
      const whatsappUrl = rawPhone.length >= 10
        ? `https://api.whatsapp.com/send?phone=55${rawPhone}&text=${encodeURIComponent(text)}`
        : `https://api.whatsapp.com/send?text=${encodeURIComponent(text)}`;

      alertDialog({
        title: 'Copiado para o WhatsApp!',
        message: 'Resumo oficial do extrato financeiro copiado com sucesso! Abrindo o WhatsApp...',
        variant: 'success',
      });

      setTimeout(() => {
        window.open(whatsappUrl, '_blank');
      }, 700);
    } catch {
      alertDialog({
        title: 'Erro ao copiar',
        message: 'Não foi possível copiar para a área de transferência.',
        variant: 'warning',
      });
    }
  };

  const isPaid = Boolean(financialSummary.isPaid);
  const isCycleOpen = Boolean(financialSummary.isCycleOpen);
  const isPartial = Boolean(financialSummary.isPartial && !isPaid);
  const finalBalanceDisplay = isPaid
    ? Number(financialSummary.paidAmount || financialSummary.netTotal || 0)
    : Number(financialSummary.remainingBalance ?? financialSummary.netTotal ?? 0);

  if (!collaborator) return null;

  return createPortal(
    <div
      className="modal-overlay rental-contract-overlay official-statement-overlay"
      onClick={onClose}
      style={{ zIndex: 100020 }}
    >
      <div
        className="rental-contract-modal official-statement-modal"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: 940 }}
      >
        {/* Barra Superior de Ações — Fiel ao Termo Oficial de Aluguéis */}
        <div className="rc-modal-topbar no-print">
          <div className="rc-topbar-left">
            <div className="rc-topbar-brand-badge">
              <FileText size={16} className="text-gold" />
              <span>Detalhamento Financeiro &nbsp;•&nbsp; {monthLabel}</span>
            </div>
          </div>

          <div className="rc-topbar-actions">
            <button
              type="button"
              className="rc-action-btn rc-action-whatsapp"
              onClick={handleShareWhatsApp}
              title="Copiar resumo oficial e abrir WhatsApp do colaborador"
            >
              <Share2 size={15} />
              <span>WhatsApp</span>
            </button>
            <button
              type="button"
              className="rc-action-btn rc-action-download"
              onClick={handleDownloadPdf}
              disabled={isDownloadingPdf}
              title="Baixar Extrato Financeiro Oficial em PDF A4"
            >
              {isDownloadingPdf ? (
                <>
                  <Loader size={15} className="spinner" />
                  <span>Baixando PDF...</span>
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
              title="Imprimir Extrato Oficial (Folha A4)"
            >
              <Printer size={15} />
              <span>Imprimir</span>
            </button>
            <button
              type="button"
              className="rc-action-btn rc-action-close"
              onClick={onClose}
              title="Fechar Janela"
              aria-label="Fechar"
            >
              <X size={16} />
              <span>Fechar</span>
            </button>
          </div>
        </div>

        {/* Folha do Documento Oficial A4 (Pronta para Visualização, Download e Impressão) */}
        <div className="rc-document-sheet" ref={sheetRef}>
          {/* Cabeçalho Corporativo Oficial Timbrado — Fiel ao Modelo da MegaFilmes */}
          <div className="rc-doc-header-official">
            <div className="rc-header-logo-col">
              <img
                src="/images/contract/header-logo.png?v=2"
                alt="Mega Filmes e Fotografia"
                className="rc-header-logo-img"
                onError={(e) => {
                  e.currentTarget.onerror = null;
                  e.currentTarget.src = '/logo.png';
                }}
              />
            </div>

            <div className="rc-header-center-info">
              <div className="rc-header-company-text">
                <div className="rc-ci-row rc-ci-main">RG DA SILVA - ME : CNPJ: 21.973.641/0001-00</div>
                <div className="rc-ci-row">Endereço: Alameda dos Tatus 155 Dr. Silvio Leite</div>
                <div className="rc-ci-row">Cep: 69314318 - Boa Vista Roraima</div>
                <div className="rc-ci-row">Fone: 95 99815-1738</div>
                <div className="rc-ci-row rc-ci-email">megafilmesefotografia@gmail.com</div>
              </div>
            </div>

            <div className="rc-header-meta-col">
              <div className="rc-contract-meta-card">
                <span className="rc-meta-type-tag">FECHAMENTO &amp; EXTRATO OFICIAL</span>
                <strong className="rc-meta-code-val">{statementCode}</strong>
                <span className="rc-meta-legal-ref">Consolidação e Prestação de Contas (CC Art. 422)</span>
                <span className="rc-meta-issue-date">Emissão: {issueDateFormatted}</span>
              </div>
            </div>
          </div>

          {/* Faixa de Título Escura */}
          <div className="rc-title-bar">
            <h2>COMPROVANTE OFICIAL DE FECHAMENTO FINANCEIRO &amp; SALDO OPERACIONAL</h2>
          </div>

          {/* Dados das Partes (2 Colunas Compactas) */}
          <div className="rc-parties-grid">
            <div className="rc-party-card">
              <h3 className="rc-card-title">
                <ShieldCheck size={13} /> FONTE PAGADORA / GESTÃO
              </h3>
              <p><strong>Razão:</strong> RG DA SILVA - ME (Mega Filmes e Fotografia)</p>
              <p><strong>CNPJ:</strong> 21.973.641/0001-00 • <strong>Sede:</strong> Alameda dos Tatus, 155 - Dr. Silvio Leite - Boa Vista, RR</p>
              <p><strong>Resp. Sistêmico:</strong> {authorizerName} ({authorizerRole})</p>
            </div>

            <div className="rc-party-card">
              <h3 className="rc-card-title">
                <User size={13} /> COLABORADOR(A) / PRESTADOR(A)
              </h3>
              <p><strong>Nome:</strong> {collaborator.name}</p>
              <p>
                <strong>Função Principal:</strong> {collaborator.role || 'Colaborador Operacional'}
                {Array.isArray(collaborator.roles) && collaborator.roles.length > 0 && (
                  <span> ({collaborator.roles.join(', ')})</span>
                )}
              </p>
              <p>
                <strong>Chave PIX:</strong> {collaborator.pixKey || 'Pendente de cadastro'}
                {collaborator.pixType && <span> ({collaborator.pixType})</span>}
                {collaborator.phone && <span> • <strong>Tel:</strong> {collaborator.phone}</span>}
              </p>
            </div>
          </div>

          {/* Faixa de Competência & Cronograma Oficial */}
          <div className="rc-schedule-strip">
            <div className="rc-sched-box">
              <span className="rc-sched-lbl">COMPETÊNCIA DE REFERÊNCIA</span>
              <span className="rc-sched-val">
                <Calendar size={13} /> {monthLabel}
              </span>
            </div>

            <div className="rc-sched-box highlight">
              <span className="rc-sched-lbl">PREVISÃO OFICIAL DE QUITAÇÃO</span>
              <span className="rc-sched-val">
                <Clock size={13} /> {nextMonthForecast} (PIX Instantâneo)
              </span>
            </div>

            <div className="rc-sched-box duration">
              <span className="rc-sched-lbl">STATUS DA QUITAÇÃO</span>
              <span className="rc-sched-val">
                {isPaid ? (
                  <span style={{ color: '#16a34a', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <CheckCircle2 size={14} /> QUITADO / PAGO
                  </span>
                ) : isCycleOpen ? (
                  <span style={{ color: '#0284c7', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <Clock size={14} /> EM APURAÇÃO (ATÉ DIA 05)
                  </span>
                ) : isPartial ? (
                  <span style={{ color: '#0d9488', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <AlertCircle size={14} /> PARCIALMENTE PAGO
                  </span>
                ) : (
                  <span style={{ color: '#d97706', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                    <AlertCircle size={14} /> AGUARDANDO QUITAÇÃO
                  </span>
                )}
              </span>
            </div>
          </div>

          {/* Tabela Oficial de Discriminação: Todas as Missões (ênfase em Hora Extra) ou Lançamentos */}
          <div className="rc-items-section">
            {overtimeStats.hasAllMissions ? (
              <>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    flexWrap: 'wrap',
                    marginBottom: 8,
                  }}
                >
                  <div className="rc-section-title" style={{ marginBottom: 0 }}>
                    <Receipt size={14} /> Relatório Completo de Missões ({overtimeStats.allCount}) • Ênfase em Horas Extras
                  </div>
                  {overtimeStats.overtimeCount > 0 && (
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '3px 10px',
                        borderRadius: '9999px',
                        background: '#fef3c7',
                        border: '1px solid #f59e0b',
                        color: '#92400e',
                        fontSize: '0.73rem',
                        fontWeight: 800,
                      }}
                    >
                      <Zap size={12} />
                      <span>
                        {overtimeStats.overtimeCount} missão(ões) com Hora Extra • {overtimeStats.totalOvertimeHours}h ({formatCurrency(overtimeStats.totalOvertimeVal)})
                      </span>
                    </span>
                  )}
                </div>

                <table className="rc-items-table">
                  <thead>
                    <tr>
                      <th style={{ width: '36%' }}>Missão / Pauta &amp; Horário</th>
                      <th style={{ width: '12%' }}>Data</th>
                      <th style={{ width: '16%' }}>Função</th>
                      <th style={{ width: '24%' }}>Apuração / Regra</th>
                      <th style={{ width: '12%', textAlign: 'right' }}>Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {statementMissions.map((mis, idx) => {
                      const totalH = (mis.offHoursWorked || 0) + (mis.extraHoursApproved || 0);
                      const isOvertime = mis.remunerationType === 'off_hours' && totalH > 0;
                      const isDaily = mis.remunerationType === 'daily';
                      const isCustom = mis.remunerationType === 'custom';
                      const amountVal = Number(mis.itemAmount) || 0;

                      return (
                        <tr
                          key={mis.id || idx}
                          style={
                            isOvertime
                              ? {
                                  backgroundColor: '#fffbeb',
                                  boxShadow: 'inset 3px 0 0 #f59e0b',
                                }
                              : !mis.isCompleted
                                ? { opacity: 0.72, backgroundColor: '#f8fafc' }
                                : undefined
                          }
                        >
                          <td>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                              <strong style={{ color: isOvertime ? '#92400e' : '#0f172a' }}>{mis.description}</strong>
                              {mis.code && <span className="rc-table-cat">#{mis.code}</span>}
                              {isOvertime && (
                                <span
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 3,
                                    padding: '1px 6px',
                                    borderRadius: 4,
                                    background: '#f59e0b',
                                    color: '#ffffff',
                                    fontSize: '0.66rem',
                                    fontWeight: 800,
                                  }}
                                >
                                  ⚡ HORA EXTRA (+{totalH}h)
                                </span>
                              )}
                              {!mis.isCompleted && (
                                <span
                                  style={{
                                    padding: '1px 6px',
                                    borderRadius: 4,
                                    background: '#e2e8f0',
                                    color: '#475569',
                                    fontSize: '0.65rem',
                                    fontWeight: 700,
                                  }}
                                >
                                  Agendada (Não Homologada)
                                </span>
                              )}
                            </div>
                            <div className="rc-table-asset-sub">
                              Horário: {mis.departureTime || '--:--'} às {mis.returnTimeEstimated || '--:--'}
                              {mis.locationName ? ` • ${mis.locationName}` : ''}
                            </div>
                          </td>
                          <td>
                            {formatDateBR(mis.date)}
                            {mis.isMultiDay && mis.endDate ? ` a ${formatDateBR(mis.endDate)}` : ''}
                          </td>
                          <td style={{ fontSize: '0.76rem', color: '#334155', fontWeight: 600 }}>
                            {mis.roleInMission || 'Equipe'}
                          </td>
                          <td>
                            {isOvertime ? (
                              <span style={{ color: '#b45309', fontWeight: 800, fontSize: '0.76rem' }}>
                                ⚡ {totalH.toFixed(1)}h extras @ {formatCurrency(mis.effectiveHourlyRate || 50)}/h
                              </span>
                            ) : isDaily ? (
                              <span style={{ color: '#0e7490', fontWeight: 700, fontSize: '0.76rem' }}>
                                📅 {mis.daysCount || 1} Diária(s) @ {formatCurrency(mis.effectiveDailyRate || 200)}
                              </span>
                            ) : isCustom ? (
                              <span style={{ color: '#7e22ce', fontWeight: 700, fontSize: '0.76rem' }}>
                                🎯 Personalizada / Cachê
                              </span>
                            ) : mis.isOnlyEditor ? (
                              <span style={{ color: '#64748b', fontSize: '0.74rem' }}>
                                🎬 Pós-Produção na Base (0h extra)
                              </span>
                            ) : (
                              <span style={{ color: '#64748b', fontSize: '0.74rem' }}>
                                Expediente Comercial (0h extra)
                              </span>
                            )}
                          </td>
                          <td style={{ textAlign: 'right', fontWeight: isOvertime || amountVal > 0 ? 800 : 500 }}>
                            {!mis.isCompleted ? (
                              <span style={{ color: '#94a3b8', fontSize: '0.74rem' }}>
                                Prev. {formatCurrency(amountVal)}
                              </span>
                            ) : amountVal > 0 ? (
                              <span style={{ color: isOvertime ? '#b45309' : '#16a34a' }}>
                                + {formatCurrency(amountVal)}
                              </span>
                            ) : (
                              <span style={{ color: '#94a3b8' }}>R$ 0,00</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}

                    {carryoverEntries.map((item, idx) => (
                      <tr key={item.id || `carry-${idx}`} style={{ backgroundColor: '#fff7ed', boxShadow: 'inset 3px 0 0 #ea580c' }}>
                        <td>
                          <strong style={{ color: '#9a3412' }}>{item.title}</strong>
                          {item.missionCode && <span className="rc-table-cat"> • {item.missionCode}</span>}
                          {item.detail && <div className="rc-table-asset-sub">{item.detail}</div>}
                        </td>
                        <td>{formatDateBR(item.date)}</td>
                        <td style={{ fontSize: '0.76rem', fontWeight: 700, color: '#9a3412' }}>Saldo Anterior</td>
                        <td style={{ fontSize: '0.76rem', fontWeight: 700, color: '#c2410c' }}>Transporte Fechamento Dia 05</td>
                        <td style={{ textAlign: 'right', fontWeight: 800, color: '#ea580c' }}>
                          + {formatCurrency(item.amount)}
                        </td>
                      </tr>
                    ))}

                    {debitEntries.map((item, idx) => (
                      <tr key={item.id || `adv-${idx}`} style={{ backgroundColor: '#fff1f2' }}>
                        <td>
                          <strong style={{ color: '#9f1239' }}>{item.title}</strong>
                          {item.missionCode && <span className="rc-table-cat"> • {item.missionCode}</span>}
                          {item.detail && <div className="rc-table-asset-sub">{item.detail}</div>}
                        </td>
                        <td>{formatDateBR(item.date)}</td>
                        <td style={{ fontSize: '0.76rem', fontWeight: 700, color: '#be123c' }}>Dedução</td>
                        <td style={{ fontSize: '0.76rem', color: '#be123c' }}>Vale / Adiantamento</td>
                        <td style={{ textAlign: 'right', fontWeight: 800, color: '#e11d48' }}>
                          - {formatCurrency(item.amount)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            ) : (
              <>
                <div className="rc-section-title" style={{ marginBottom: 6 }}>
                  <Receipt size={14} /> Discriminação de Diárias, Horas Extras, Cachês e Deduções
                </div>
                <table className="rc-items-table">
                  <thead>
                    <tr>
                      <th style={{ width: '42%' }}>Descrição do Serviço / Pauta / Missão</th>
                      <th style={{ width: '13%' }}>Data</th>
                      <th style={{ width: '25%' }}>Categoria / Memória de Cálculo</th>
                      <th style={{ width: '8%', textAlign: 'center' }}>Tipo</th>
                      <th style={{ width: '12%', textAlign: 'right' }}>Valor</th>
                    </tr>
                  </thead>
                  <tbody>
                    {financialEntries && financialEntries.length > 0 ? (
                      financialEntries.map((item, idx) => {
                        const isOvertimeEntry = item.category === 'hours';
                        return (
                          <tr
                            key={item.id || idx}
                            style={isOvertimeEntry ? { backgroundColor: '#fffbeb', boxShadow: 'inset 3px 0 0 #f59e0b' } : undefined}
                          >
                            <td>
                              <strong>{item.title}</strong>
                              {item.missionCode && (
                                <span className="rc-table-cat"> • {item.missionCode}</span>
                              )}
                              {item.detail && (
                                <div className="rc-table-asset-sub">{item.detail}</div>
                              )}
                            </td>
                            <td>{formatDateBR(item.date)}</td>
                            <td>
                              <span style={{ fontWeight: 700, color: isOvertimeEntry ? '#b45309' : undefined }}>
                                {isOvertimeEntry ? '⚡ ' : ''}{item.categoryLabel || item.category}
                              </span>
                            </td>
                            <td style={{ textAlign: 'center' }}>
                              {item.type === 'credit' ? (
                                <span style={{ color: '#16a34a', fontWeight: 800 }}>Crédito (+)</span>
                              ) : (
                                <span style={{ color: '#e11d48', fontWeight: 800 }}>Débito (-)</span>
                              )}
                            </td>
                            <td style={{ textAlign: 'right', fontWeight: 700 }}>
                              {item.type === 'credit' ? (
                                <span style={{ color: isOvertimeEntry ? '#b45309' : '#16a34a' }}>+ {formatCurrency(item.amount)}</span>
                              ) : (
                                <span style={{ color: '#e11d48' }}>- {formatCurrency(item.amount)}</span>
                              )}
                            </td>
                          </tr>
                        );
                      })
                    ) : (
                      <tr>
                        <td colSpan="5" style={{ textAlign: 'center', padding: '16px', color: '#64748b' }}>
                          Nenhum lançamento operacional registrado para esta competência.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </>
            )}
          </div>

          {/* Resumo Financeiro & Totais */}
          <div className="rc-financial-summary">
            <div className="rc-fin-details">
              <p>
                <strong>Forma de Quitação:</strong> Transferência Instantânea (PIX) •{' '}
                <strong>Status:</strong>{' '}
                <span className={`rc-pay-status status-${isPaid ? 'pago' : 'pendente'}`}>
                  {isPaid ? 'Pago / Quitado' : isCycleOpen ? 'Ciclo em Andamento (Fecha Dia 05)' : isPartial ? 'Parcialmente Pago' : 'Aguardando Pagamento'}
                </span>
              </p>
              <p>
                <strong>Destino do Pagamento:</strong> Chave PIX: {collaborator.pixKey || 'Pendente de cadastro'}
                {collaborator.pixType && <span> ({collaborator.pixType})</span>}
              </p>
              <p className="rc-notes-p" style={{ fontSize: '0.72rem', color: '#64748b', marginTop: 4 }}>
                <strong>Observações:</strong> Horas extras calculadas estritamente fora do expediente comercial em missões concluídas. Vales e adiantamentos liberados pela Diretoria são deduzidos integralmente na folha.
              </p>
            </div>

            <div className="rc-fin-totals">
              <div className="rc-fin-row">
                <span>Subtotal Bruto (Créditos):</span>
                <span>+ {formatCurrency(financialSummary.grossTotal || 0)}</span>
              </div>
              {Number(financialSummary.totalHoursVal) > 0 && (
                <div className="rc-fin-row" style={{ fontSize: '0.74rem', color: '#64748b' }}>
                  <span>Horas Extras ({financialSummary.totalHours || 0}h):</span>
                  <span>{formatCurrency(financialSummary.totalHoursVal)}</span>
                </div>
              )}
              {Number(financialSummary.totalDaysVal) > 0 && (
                <div className="rc-fin-row" style={{ fontSize: '0.74rem', color: '#64748b' }}>
                  <span>Diárias de Campo ({financialSummary.totalDays || 0}d):</span>
                  <span>{formatCurrency(financialSummary.totalDaysVal)}</span>
                </div>
              )}
              {Number(financialSummary.totalCustomVal) > 0 && (
                <div className="rc-fin-row" style={{ fontSize: '0.74rem', color: '#64748b' }}>
                  <span>Cachês / Fixos ({financialSummary.totalCustomCount || 0}):</span>
                  <span>{formatCurrency(financialSummary.totalCustomVal)}</span>
                </div>
              )}
              {Number(financialSummary.previousBalanceAmount) !== 0 && (
                <div
                  className="rc-fin-row"
                  style={{
                    fontSize: '0.74rem',
                    color: Number(financialSummary.previousBalanceAmount) < 0 ? '#e11d48' : '#c2410c',
                    fontWeight: 700,
                  }}
                >
                  <span>
                    {Number(financialSummary.previousBalanceAmount) < 0
                      ? `Saldo Devedor Mês Anterior (${financialSummary.previousBalanceLabel || 'Anterior'}):`
                      : `Saldo Mês Anterior (${financialSummary.previousBalanceLabel || 'Anterior'}):`}
                  </span>
                  <span>
                    {Number(financialSummary.previousBalanceAmount) < 0
                      ? formatCurrency(financialSummary.previousBalanceAmount)
                      : `+ ${formatCurrency(financialSummary.previousBalanceAmount)}`}
                  </span>
                </div>
              )}
              {Number(financialSummary.totalAdvancesVal) > 0 && (
                <div className="rc-fin-row text-discount">
                  <span>Vales &amp; Adiantamentos Deduzidos:</span>
                  <span style={{ color: '#e11d48', fontWeight: 700 }}>- {formatCurrency(financialSummary.totalAdvancesVal)}</span>
                </div>
              )}
              {!isPaid && Number(financialSummary.paidAmount) > 0 && (
                <div className="rc-fin-row text-discount">
                  <span>Pagamentos Já Recebidos no Ciclo:</span>
                  <span style={{ color: '#059669', fontWeight: 700 }}>- {formatCurrency(financialSummary.paidAmount)}</span>
                </div>
              )}
              <div className="rc-fin-row total-highlight">
                <span>
                  {isPaid
                    ? 'TOTAL QUITADO / PAGO:'
                    : finalBalanceDisplay < 0
                      ? 'VALE A COMPENSAR:'
                      : isCycleOpen
                        ? 'VALOR A RECEBER (ATÉ AGORA):'
                        : 'VALOR LÍQUIDO A RECEBER:'}
                </span>
                <span style={finalBalanceDisplay < 0 ? { color: '#e11d48' } : undefined}>
                  {formatCurrency(finalBalanceDisplay)}
                </span>
              </div>
            </div>
          </div>

          {/* Cláusulas e Termo de Responsabilidade Financeira */}
          <div className="rc-clauses-box">
            <h4 className="rc-clauses-title">
              CONDIÇÕES GERAIS DE FECHAMENTO FINANCEIRO E REGRAS DE PAGAMENTO (LEI Nº 10.406 - CÓDIGO CIVIL)
            </h4>
            <ol className="rc-clauses-list">
              <li>
                <strong>APURAÇÃO AUTOMÁTICA E TRANSPARÊNCIA:</strong> As horas extras, cachês e diárias de campo são apurados de forma transparente e automatizada a partir das escalas e encerramentos operacionais homologados pela Diretoria.
              </li>
              <li>
                <strong>DEDUÇÃO DE VALES E ADIANTAMENTOS:</strong> Todo adiantamento salarial liberado pela gestão administrativa durante o mês de vigência é discriminado e deduzido pontualmente da folha de pagamento na apuração do saldo líquido.
              </li>
              <li>
                <strong>DATA E FORMA DE QUITAÇÃO:</strong> A quitação oficial do saldo líquido apurado é efetuada impreterivelmente até o dia 05 do mês subsequente, via transferência eletrônica instantânea (PIX) para a chave cadastrada pelo titular.
              </li>
              <li>
                <strong>PRAZO PARA AUDITORIA E REVISÃO:</strong> O colaborador dispõe do prazo de até 48 (quarenta e oito) horas após a emissão deste extrato para solicitar qualquer conferência ou auditoria operacional de lançamentos junto à Administração.
              </li>
              <li>
                <strong>RECIBO E EFICÁCIA LIBERATÓRIA:</strong> A concretização do crédito bancário acompanhada deste comprovante confere eficácia liberatória sobre as pautas e horas discriminadas nesta competência.
              </li>
            </ol>
          </div>

          {/* Campo de Assinaturas com QR Code Sistêmico Oficial */}
          <div className="rc-signatures-grid-v2">
            <div className="rc-sig-client-box">
              <div className="rc-sig-line"></div>
              <span className="rc-sig-name">{collaborator.name}</span>
              <span className="rc-sig-role">{collaborator.role || 'COLABORADOR OPERACIONAL'}</span>
              <span className="rc-sig-doc">Chave PIX: {collaborator.pixKey || 'Pendente de cadastro'}</span>
              <small className="rc-sig-subtext">Visto e Concordância do Prestador</small>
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
                <span className="rc-systemic-role">{authorizerRole} • MegaFilmes</span>
                <span className="rc-systemic-hash">Registro: <code>{statementHash}</code></span>
                <span className="rc-systemic-validity">Válido eletronicamente conforme Lei 14.063/20</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}
