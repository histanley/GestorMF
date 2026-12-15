<?php
// ==============================================================================
// GestorMF - Página Pública de Validação e Autenticidade de Documentos
// Acessível publicamente por qualquer pessoa através do QR Code do documento
// Suporta: Contratos de Locação (MegaFilmes) e Propostas Comerciais (Mega Print)
// ==============================================================================
require_once __DIR__ . '/api/config.php';
require_once __DIR__ . '/api/documents.php';

header('Content-Type: text/html; charset=utf-8');

/**
 * Calcula a assinatura sistêmica determinística para MegaFilmes (AUTH-MF-)
 */
function calculateSystemicHash($str)
{
    $hash = 0;
    $len = strlen($str);
    for ($i = 0; $i < $len; $i++) {
        $hash = ($hash * 31 + ord($str[$i]));
        $hash = ((($hash + 2147483648) % 4294967296) + 4294967296) % 4294967296 - 2147483648;
    }
    $absHash = abs((int)$hash);
    return 'AUTH-MF-' . strtoupper(str_pad(dechex($absHash), 8, '0', STR_PAD_LEFT));
}

/**
 * Calcula a assinatura sistêmica determinística para Mega Print (AUTH-MP-)
 */
function calculateMegaPrintHash($str)
{
    $hash = 0;
    $len = strlen($str);
    for ($i = 0; $i < $len; $i++) {
        $hash = ($hash * 31 + ord($str[$i]));
        $hash = ((($hash + 2147483648) % 4294967296) + 4294967296) % 4294967296 - 2147483648;
    }
    $absHash = abs((int)$hash);
    return 'AUTH-MP-' . strtoupper(str_pad(dechex($absHash), 8, '0', STR_PAD_LEFT));
}

$code = trim($_GET['code'] ?? $_GET['doc'] ?? $_GET['id'] ?? $_GET['auth'] ?? $_GET['hash'] ?? '');
$authParam = trim($_GET['auth'] ?? $_GET['sig'] ?? '');
$type = trim($_GET['type'] ?? '');
$db = getDB();

$rental = null;
$quote = null;
$sale = null;
$linkedQuote = null;
$issuedDoc = null;
$docCategory = 'rental'; // 'rental' | 'megaprint_quote' | 'megaprint_sale' | 'issued_document'
$isValid = false;
$errorMessage = '';

if (!empty($code)) {
    try {
        // 1. Se for explicitamente Ordem de Serviço / Venda (service_order | sale) ou prefixo VND- / MFV- / OS-
        if (
            $type === 'service_order'
            || $type === 'sale'
            || stripos($code, 'VND-') !== false
            || stripos($code, 'MFV-') !== false
            || stripos($code, 'OS-') !== false
        ) {
            $stmt = $db->prepare("SELECT * FROM megaprint_sales WHERE UPPER(TRIM(code)) = UPPER(TRIM(?)) OR UPPER(TRIM(id)) = UPPER(TRIM(?)) OR UPPER(TRIM(quote_id)) = UPPER(TRIM(?)) LIMIT 1");
            $stmt->execute([$code, $code, $code]);
            $sale = $stmt->fetch();
            if ($sale) {
                $isValid = true;
                $docCategory = 'megaprint_sale';
            }
        }

        // 2. Se for explicitamente quote/proposta ou se o código começar com MP- / MF- / AUTH-MP-
        if (
            !$isValid
            && (
                $type === 'quote'
                || stripos($code, 'MP-') !== false
                || stripos($code, 'MF-') !== false
                || stripos($code, 'AUTH-MP-') !== false
            )
        ) {
            $stmt = $db->prepare("SELECT * FROM megaprint_quotes WHERE UPPER(TRIM(code)) = UPPER(TRIM(?)) OR UPPER(TRIM(id)) = UPPER(TRIM(?)) LIMIT 1");
            $stmt->execute([$code, $code]);
            $quote = $stmt->fetch();
            if ($quote) {
                $isValid = true;
                $docCategory = 'megaprint_quote';
            }
        }

        // 3. Tenta localizar na tabela de rentals da MegaFilmes
        if (!$isValid) {
            $stmt = $db->prepare("SELECT * FROM rentals WHERE UPPER(TRIM(code)) = UPPER(TRIM(?)) OR UPPER(TRIM(auth_signature)) = UPPER(TRIM(?)) LIMIT 1");
            $stmt->execute([$code, $code]);
            $rental = $stmt->fetch();
            if ($rental) {
                $isValid = true;
                $docCategory = 'rental';
            }
        }

        // 4. Fallback geral: Ordens de Serviço / Vendas (megaprint_sales)
        if (!$isValid) {
            try {
                $stmt = $db->prepare("SELECT * FROM megaprint_sales WHERE UPPER(TRIM(code)) = UPPER(TRIM(?)) OR UPPER(TRIM(id)) = UPPER(TRIM(?)) OR UPPER(TRIM(quote_id)) = UPPER(TRIM(?)) LIMIT 1");
                $stmt->execute([$code, $code, $code]);
                $sale = $stmt->fetch();
                if ($sale) {
                    $isValid = true;
                    $docCategory = 'megaprint_sale';
                }
            } catch (Exception $e) {
            }
        }

        // 5. Fallback geral: Orçamentos / Propostas (megaprint_quotes)
        if (!$isValid) {
            try {
                $stmt = $db->prepare("SELECT * FROM megaprint_quotes WHERE UPPER(TRIM(code)) = UPPER(TRIM(?)) OR UPPER(TRIM(id)) = UPPER(TRIM(?)) LIMIT 1");
                $stmt->execute([$code, $code]);
                $quote = $stmt->fetch();
                if ($quote) {
                    $isValid = true;
                    $docCategory = 'megaprint_quote';
                }
            } catch (Exception $e) {
            }
        }

        // 6. Documentos oficiais emitidos (Extratos, Folha, Relatórios BI, Escalas)
        if (!$isValid) {
            $resolvedIssued = resolveIssuedDocumentForVerification($db, $code, $authParam);
            if ($resolvedIssued && empty($resolvedIssued['mismatch'])) {
                $issuedDoc = $resolvedIssued;
                $isValid = true;
                $docCategory = 'issued_document';
            }
        }

        if (!$isValid) {
            $isMfNotFound = (
                stripos($code, 'MF-') === 0
                || stripos($code, 'MFV-') === 0
                || stripos($code, 'REL-MF-') === 0
            );
            if (
                !$isMfNotFound
                && (
                    stripos($code, 'MP-') !== false
                    || stripos($code, 'VND-') !== false
                    || (stripos($code, 'REL-') !== false && stripos($code, 'REL-MF-') !== 0)
                    || $type === 'quote'
                    || $type === 'service_order'
                    || $type === 'sale'
                    || $type === 'report'
                )
            ) {
                $errorMessage = 'O código informado (' . htmlspecialchars($code) . ') não corresponde a nenhum documento registrado no acervo oficial da Mega Print.';
            } else {
                $errorMessage = 'O código informado (' . htmlspecialchars($code) . ') não corresponde a nenhum documento registrado no acervo oficial da MegaFilmes.';
            }
        }
    } catch (Exception $e) {
        $errorMessage = 'Erro ao consultar a base de dados de autenticidade.';
    }
} else {
    $errorMessage = 'Nenhum código de documento foi informado para validação.';
}

$items = [];
$maskedDoc = '';
$maskedPhone = '';
$authorizer = 'Gestão Oficial';
$authorizerRole = '';
$authHash = 'AUTH-00000000';
$docTitle = 'Documento Oficial';

if ($isValid) {
    if ($docCategory === 'issued_document' && $issuedDoc) {
        $authorizer = $issuedDoc['authorizer_name'] ?: 'Gestão Oficial';
        $authorizerRole = $issuedDoc['authorizer_role'] ?? '';
        $authHash = $issuedDoc['auth_signature'] ?: $authHash;
        $docTitle = $issuedDoc['title'] ?: 'Documento Oficial Emitido';
        $items = is_array($issuedDoc['summary'] ?? null) ? $issuedDoc['summary'] : [];
    } elseif ($docCategory === 'megaprint_quote') {
        $rawItems = !empty($quote['items_json']) ? json_decode($quote['items_json'], true) : [];
        $items = is_array($rawItems) ? $rawItems : [];

        $rawDoc = $quote['client_document'] ?? '';
        $digits = preg_replace('/\D/', '', $rawDoc);
        if (strlen($digits) === 11) {
            $maskedDoc = '***.' . substr($digits, 3, 3) . '.' . substr($digits, 6, 3) . '-**';
        } elseif (strlen($digits) === 14) {
            $maskedDoc = substr($digits, 0, 2) . '.***.***/' . substr($digits, 8, 4) . '-**';
        } else {
            $maskedDoc = $rawDoc;
        }

        $rawPhone = $quote['client_phone'] ?? '';
        $phoneDigits = preg_replace('/\D/', '', $rawPhone);
        if (strlen($phoneDigits) >= 10) {
            $maskedPhone = '(' . substr($phoneDigits, 0, 2) . ') *****-' . substr($phoneDigits, -4);
        } else {
            $maskedPhone = $rawPhone;
        }

        $quoteMeta = resolveQuoteVerificationMeta($db, $quote, $authParam);
        $authorizer = $quoteMeta['authorizer'];
        $authHash = $quoteMeta['auth_hash'];

        $docTitle = 'Proposta Comercial & Orçamento';
    } elseif ($docCategory === 'megaprint_sale') {
        $rawItems = !empty($sale['items_json']) ? json_decode($sale['items_json'], true) : [];
        $items = is_array($rawItems) ? $rawItems : [];

        if (!empty($sale['quote_id'])) {
            try {
                $stLq = $db->prepare("SELECT * FROM megaprint_quotes WHERE id = ? OR code = ? OR sale_id = ? LIMIT 1");
                $stLq->execute([$sale['quote_id'], $sale['quote_id'], $sale['id']]);
                $linkedQuote = $stLq->fetch() ?: null;
            } catch (Exception $e) {
            }
        } elseif (!empty($sale['id'])) {
            try {
                $stLq = $db->prepare("SELECT * FROM megaprint_quotes WHERE sale_id = ? LIMIT 1");
                $stLq->execute([$sale['id']]);
                $linkedQuote = $stLq->fetch() ?: null;
            } catch (Exception $e) {
            }
        }

        $rawDoc = $sale['client_document'] ?? ($linkedQuote['client_document'] ?? '');
        $digits = preg_replace('/\D/', '', $rawDoc);
        if (strlen($digits) === 11) {
            $maskedDoc = '***.' . substr($digits, 3, 3) . '.' . substr($digits, 6, 3) . '-**';
        } elseif (strlen($digits) === 14) {
            $maskedDoc = substr($digits, 0, 2) . '.***.***/' . substr($digits, 8, 4) . '-**';
        } else {
            $maskedDoc = $rawDoc;
        }

        $rawPhone = $sale['client_phone'] ?? ($linkedQuote['client_phone'] ?? '');
        $phoneDigits = preg_replace('/\D/', '', $rawPhone);
        if (strlen($phoneDigits) >= 10) {
            $maskedPhone = '(' . substr($phoneDigits, 0, 2) . ') *****-' . substr($phoneDigits, -4);
        } else {
            $maskedPhone = $rawPhone;
        }

        $osMeta = resolveServiceOrderVerificationMeta($db, $sale, $linkedQuote, $authParam);
        $authorizer = $osMeta['authorizer'];
        $authorizerRole = $osMeta['authorizer_role'] ?? '';
        $authHash = $osMeta['auth_hash'];

        $docTitle = 'Ordem de Serviço & Execução de Produção';
    } else {
        // Rental MegaFilmes
        $rawItems = !empty($rental['items_json']) ? json_decode($rental['items_json'], true) : [];
        $items = is_array($rawItems) ? $rawItems : [];

        $rawDoc = $rental['client_document'] ?? '';
        $digits = preg_replace('/\D/', '', $rawDoc);
        if (strlen($digits) === 11) {
            $maskedDoc = '***.' . substr($digits, 3, 3) . '.' . substr($digits, 6, 3) . '-**';
        } elseif (strlen($digits) === 14) {
            $maskedDoc = substr($digits, 0, 2) . '.***.***/' . substr($digits, 8, 4) . '-**';
        } else {
            $maskedDoc = $rawDoc;
        }

        $authorizer = !empty($rental['created_by']) ? $rental['created_by'] : 'Gestão MegaFilmes';

        if (!empty($rental['auth_signature'])) {
            $authHash = $rental['auth_signature'];
        } else {
            $rawAmount = (float)$rental['total_amount'];
            $amtStr = ($rawAmount == (int)$rawAmount) ? (string)((int)$rawAmount) : number_format($rawAmount, 2, '.', '');
            $strForHash = $rental['code'] . '-' . $amtStr . '-' . $rental['start_date'] . '-' . $authorizer;
            $authHash = calculateSystemicHash($strForHash);
        }

        $isReserved = ($rental['status'] === 'reserved');
        $docTitle = $isReserved ? 'Comprovante de Agendamento & Reserva' : 'Contrato de Locação & Termo de Responsabilidade';
    }
}
?>
<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title><?= $isValid ? 'Autenticidade Confirmada • ' . htmlspecialchars($quote['code'] ?? $sale['code'] ?? $rental['code'] ?? $issuedDoc['code'] ?? $code) : 'Validação de Documento • GestorMF' ?></title>
  <link rel="icon" type="image/png" href="/favicon.png">
  <meta name="theme-color" content="#0b1120">
  <style>
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
      -webkit-font-smoothing: antialiased;
    }

    body {
      background: #0b1120;
      color: #f1f5f9;
      font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
      min-height: 100vh;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: flex-start;
      padding: 24px 16px;
      line-height: 1.5;
    }

    .verifier-wrap {
      width: 100%;
      max-width: 680px;
      margin: 0 auto;
    }

    /* Topo com Logo e Marca */
    .verifier-header {
      display: flex;
      flex-direction: column;
      align-items: center;
      margin-bottom: 24px;
      text-align: center;
    }

    .brand-logo {
      height: 84px;
      width: auto;
      max-width: 380px;
      object-fit: contain;
      margin-bottom: 14px;
      filter: drop-shadow(0 4px 16px rgba(0, 0, 0, 0.55));
    }

    .brand-system {
      font-size: 0.92rem;
      font-weight: 700;
      color: #94a3b8;
      letter-spacing: 1.5px;
      text-transform: uppercase;
    }

    /* Cartão Principal de Certificação */
    .cert-card {
      background: #0f172a;
      border: 1px solid rgba(255, 255, 255, 0.12);
      border-radius: 20px;
      box-shadow: 0 25px 60px rgba(0, 0, 0, 0.65), 0 0 0 1px rgba(255, 255, 255, 0.05);
      overflow: hidden;
      margin-bottom: 20px;
    }

    /* Faixa de Status (Válido ou Inválido) */
    .cert-status-hero {
      padding: 28px 24px;
      text-align: center;
      position: relative;
    }

    .cert-status-hero.valid {
      background: linear-gradient(180deg, rgba(16, 185, 129, 0.18) 0%, rgba(15, 23, 42, 0) 100%);
      border-bottom: 1px solid rgba(16, 185, 129, 0.25);
    }

    .cert-status-hero.invalid {
      background: linear-gradient(180deg, rgba(239, 68, 68, 0.18) 0%, rgba(15, 23, 42, 0) 100%);
      border-bottom: 1px solid rgba(239, 68, 68, 0.25);
    }

    .status-icon-bubble {
      width: 64px;
      height: 64px;
      border-radius: 50%;
      margin: 0 auto 16px;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 8px 24px rgba(0, 0, 0, 0.4);
    }

    .valid .status-icon-bubble {
      background: linear-gradient(135deg, #10b981 0%, #059669 100%);
      color: #ffffff;
      box-shadow: 0 0 30px rgba(16, 185, 129, 0.45);
    }

    .invalid .status-icon-bubble {
      background: linear-gradient(135deg, #ef4444 0%, #dc2626 100%);
      color: #ffffff;
      box-shadow: 0 0 30px rgba(239, 68, 68, 0.45);
    }

    .status-badge-pill {
      display: inline-block;
      font-size: 0.72rem;
      font-weight: 800;
      letter-spacing: 1px;
      text-transform: uppercase;
      padding: 4px 12px;
      border-radius: 999px;
      margin-bottom: 8px;
    }

    .valid .status-badge-pill {
      background: rgba(16, 185, 129, 0.2);
      color: #34d399;
      border: 1px solid rgba(16, 185, 129, 0.4);
    }

    .invalid .status-badge-pill {
      background: rgba(239, 68, 68, 0.2);
      color: #f87171;
      border: 1px solid rgba(239, 68, 68, 0.4);
    }

    .cert-title {
      font-size: 1.45rem;
      font-weight: 900;
      color: #ffffff;
      letter-spacing: -0.5px;
      margin-bottom: 8px;
    }

    .invalid .cert-title {
      color: #fca5a5;
    }

    .cert-subtitle {
      font-size: 0.88rem;
      color: #94a3b8;
      max-width: 480px;
      margin: 0 auto;
    }

    /* Conteúdo dos Dados */
    .cert-body {
      padding: 24px;
    }

    .cert-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 12px;
      margin-bottom: 20px;
    }

    @media (max-width: 520px) {
      .cert-grid {
        grid-template-columns: 1fr;
      }
    }

    .cert-field {
      background: rgba(255, 255, 255, 0.03);
      border: 1px solid rgba(255, 255, 255, 0.07);
      border-radius: 12px;
      padding: 12px 14px;
    }

    .field-lbl {
      display: block;
      font-size: 0.7rem;
      font-weight: 700;
      color: #94a3b8;
      text-transform: uppercase;
      letter-spacing: 0.5px;
      margin-bottom: 3px;
    }

    .field-val {
      font-size: 0.95rem;
      font-weight: 700;
      color: #f8fafc;
      word-break: break-word;
    }

    .field-val.highlight {
      color: #fbbf24;
      font-size: 1.15rem;
      font-weight: 900;
      letter-spacing: 0.5px;
    }

    .field-val.code {
      font-family: monospace;
      color: #38bdf8;
      font-weight: 800;
    }

    /* Seção de Itens Autorizados */
    .items-card {
      background: rgba(255, 255, 255, 0.02);
      border: 1px solid rgba(255, 255, 255, 0.07);
      border-radius: 14px;
      padding: 16px;
      margin-bottom: 20px;
    }

    .items-card-title {
      font-size: 0.8rem;
      font-weight: 800;
      color: #94a3b8;
      text-transform: uppercase;
      letter-spacing: 0.6px;
      margin-bottom: 12px;
      display: flex;
      align-items: center;
      gap: 6px;
    }

    .item-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 9px 0;
      border-bottom: 1px solid rgba(255, 255, 255, 0.06);
      font-size: 0.88rem;
    }

    .item-row:last-child {
      border-bottom: none;
      padding-bottom: 0;
    }

    .item-name {
      font-weight: 700;
      color: #f1f5f9;
    }

    .item-qty {
      background: rgba(245, 158, 11, 0.15);
      color: #fbbf24;
      border: 1px solid rgba(245, 158, 11, 0.35);
      padding: 2px 8px;
      border-radius: 6px;
      font-size: 0.75rem;
      font-weight: 800;
    }

    /* Chancela e Legislação */
    .legal-seal {
      background: rgba(30, 41, 59, 0.6);
      border: 1px solid rgba(255, 255, 255, 0.08);
      border-radius: 14px;
      padding: 16px;
      display: flex;
      align-items: flex-start;
      gap: 12px;
      margin-bottom: 20px;
    }

    .seal-icon {
      font-size: 1.6rem;
      line-height: 1;
    }

    .seal-text {
      font-size: 0.78rem;
      color: #cbd5e1;
      line-height: 1.5;
    }

    .seal-text strong {
      color: #ffffff;
    }

    /* Botão de Retorno */
    .btn-return {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      gap: 8px;
      padding: 12px 24px;
      background: #1e293b;
      color: #ffffff;
      text-decoration: none;
      font-size: 0.9rem;
      font-weight: 700;
      border-radius: 12px;
      border: 1px solid rgba(255, 255, 255, 0.1);
      transition: all 0.2s ease;
      margin-top: 10px;
    }

    .btn-return:hover {
      background: #334155;
      border-color: rgba(255, 255, 255, 0.25);
    }

    /* Rodapé da Página */
    .verifier-footer {
      text-align: center;
      font-size: 0.78rem;
      color: #64748b;
      line-height: 1.6;
      padding-top: 10px;
    }

    .verifier-footer strong {
      color: #94a3b8;
    }
  </style>
</head>
<body>

  <div class="verifier-wrap">
    
    <!-- Cabeçalho com Logo Oficial do Sistema -->
    <header class="verifier-header">
      <?php
        $isQuoteMegaFilmes = $docCategory === 'megaprint_quote' && (
            strtolower(trim((string)($quote['company'] ?? ''))) === 'megafilmes'
            || stripos((string)($quote['code'] ?? ''), 'MF-') === 0
        );
        $isSaleMegaFilmes = $docCategory === 'megaprint_sale' && (
            strtolower(trim((string)($sale['company'] ?? ''))) === 'megafilmes'
            || stripos((string)($sale['code'] ?? ''), 'MFV-') === 0
        );
        $isNotFoundMegaFilmes = (
            stripos($code, 'MF-') === 0
            || stripos($code, 'MFV-') === 0
            || stripos($code, 'REL-MF-') === 0
        );
        $isMegaPrintBrand = (
            ($docCategory === 'megaprint_quote' && !$isQuoteMegaFilmes)
            || ($docCategory === 'megaprint_sale' && !$isSaleMegaFilmes)
            || ($docCategory === 'issued_document' && (($issuedDoc['brand'] ?? '') === 'megaprint'))
            || (!$isValid && !$isNotFoundMegaFilmes && (
                stripos($code, 'MP-') !== false
                || stripos($code, 'VND-') !== false
                || (stripos($code, 'REL-') !== false && stripos($code, 'REL-MF-') !== 0)
                || $type === 'report'
                || $type === 'quote'
                || ($type === 'service_order' && stripos($code, 'MFV-') !== 0)
            ))
        );
      ?>
      <?php if ($isMegaPrintBrand): ?>
        <img src="/assets/megaprint-logo-dark.png" alt="Mega Print" class="brand-logo" onerror="this.onerror=null;this.src='/images/logo-megagestao.png';">
        <span class="brand-system" style="color: #ff8533;">Mega Print • Comunicação Visual &amp; Gráfica Rápida</span>
      <?php else: ?>
        <img src="/images/logo-megagestao.png" alt="Mega Gestão" class="brand-logo" onerror="this.onerror=null;this.src='/logo.png';">
        <span class="brand-system">Mega Gestão • Certificação Digital de Documentos</span>
      <?php endif; ?>
    </header>

    <?php if ($isValid && $docCategory === 'issued_document' && $issuedDoc): ?>
      <?php $isMpIssued = (($issuedDoc['brand'] ?? '') === 'megaprint'); ?>
      <main class="cert-card">
        <div class="cert-status-hero valid">
          <div class="status-icon-bubble">
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
              <path d="m9 12 2 2 4-4"/>
            </svg>
          </div>
          <span class="status-badge-pill" <?= $isMpIssued ? 'style="background: rgba(255, 102, 0, 0.2); color: #ff8533; border: 1px solid rgba(255, 102, 0, 0.4);"' : '' ?>>
            Autenticidade Confirmada • <?= $isMpIssued ? 'Mega Print' : 'Mega Gestão' ?>
          </span>
          <h1 class="cert-title"><?= htmlspecialchars($docTitle) ?></h1>
          <p class="cert-subtitle">Registro eletrônico validado na base oficial do sistema <?= $isMpIssued ? 'Mega Print Comunicação Visual' : 'MegaFilmes / GestorMF' ?>.</p>
        </div>

        <div class="cert-body">
          <div class="cert-grid">
            <div class="cert-field">
              <span class="field-lbl">Código do Documento</span>
              <span class="field-val highlight" <?= $isMpIssued ? 'style="color: #ff8533;"' : '' ?>><?= htmlspecialchars($issuedDoc['code']) ?></span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Situação / Status</span>
              <span class="field-val"><?= htmlspecialchars($issuedDoc['status_label'] ?: 'Emitido Oficialmente') ?></span>
            </div>

            <?php if (!empty($issuedDoc['holder_name'])): ?>
            <div class="cert-field">
              <span class="field-lbl">Titular / Unidade</span>
              <span class="field-val"><?= htmlspecialchars($issuedDoc['holder_name']) ?></span>
            </div>
            <?php endif; ?>

            <?php if (!empty($issuedDoc['holder_role'])): ?>
            <div class="cert-field">
              <span class="field-lbl">Função / Escopo</span>
              <span class="field-val"><?= htmlspecialchars($issuedDoc['holder_role']) ?></span>
            </div>
            <?php endif; ?>

            <?php if (!empty($issuedDoc['reference_period'])): ?>
            <div class="cert-field">
              <span class="field-lbl">Período / Competência</span>
              <span class="field-val"><?= htmlspecialchars($issuedDoc['reference_period']) ?></span>
            </div>
            <?php endif; ?>

            <?php if ($issuedDoc['total_amount'] !== null): ?>
            <div class="cert-field">
              <span class="field-lbl">Valor Consolidado</span>
              <span class="field-val">R$ <?= number_format((float)$issuedDoc['total_amount'], 2, ',', '.') ?></span>
            </div>
            <?php endif; ?>

            <div class="cert-field">
              <span class="field-lbl">Emitido / Validado em</span>
              <span class="field-val"><?= htmlspecialchars($issuedDoc['issued_at_label'] ?: date('d/m/Y H:i')) ?></span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Responsável / Autorização</span>
              <span class="field-val"><?= htmlspecialchars($authorizer) ?><?= !empty($issuedDoc['authorizer_role']) ? ' (' . htmlspecialchars($issuedDoc['authorizer_role']) . ')' : '' ?></span>
            </div>
          </div>

          <?php if (!empty($items)): ?>
          <div class="items-card">
            <div class="items-header">Resumo Técnico do Documento (Proteção LGPD)</div>
            <?php foreach ($items as $row): ?>
              <?php if (is_array($row) && !empty($row['label'])): ?>
              <div class="item-row">
                <span class="item-name"><?= htmlspecialchars($row['label']) ?></span>
                <span class="item-qty"><?= htmlspecialchars((string)($row['value'] ?? '—')) ?></span>
              </div>
              <?php endif; ?>
            <?php endforeach; ?>
          </div>
          <?php endif; ?>

          <div class="legal-seal">
            <div class="legal-seal-title">Selo Criptográfico &amp; Integridade Documental</div>
            <div class="auth-hash-box"><?= htmlspecialchars($authHash) ?></div>
            <p class="legal-note">
              Assinatura eletrônica emitida pelo módulo administrativo do GestorMF com validade comprobatória interna e registro auditável.
            </p>
          </div>
        </div>
      </main>

    <?php elseif ($isValid && $docCategory === 'megaprint_quote'): ?>
      <?php $quoteAccent = $isQuoteMegaFilmes ? '#38bdf8' : '#ff8533'; ?>
      <!-- Cartão quando é ORÇAMENTO / PROPOSTA COMERCIAL (MEGAFILMES OU MEGA PRINT) -->
      <main class="cert-card">
        <div class="cert-status-hero valid">
          <div class="status-icon-bubble">
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
              <path d="m9 12 2 2 4-4"/>
            </svg>
          </div>
          <span
            class="status-badge-pill"
            style="<?= $isQuoteMegaFilmes
              ? 'background: rgba(56, 189, 248, 0.16); color: #38bdf8; border: 1px solid rgba(56, 189, 248, 0.4);'
              : 'background: rgba(255, 102, 0, 0.2); color: #ff8533; border: 1px solid rgba(255, 102, 0, 0.4);' ?>"
          >
            Autenticidade Confirmada • <?= $isQuoteMegaFilmes ? 'MegaFilmes' : 'Mega Print' ?>
          </span>
          <h1 class="cert-title">Proposta Comercial Autêntica &amp; Válida</h1>
          <p class="cert-subtitle">
            Registro eletrônico confirmado na base de dados oficial da
            <?= $isQuoteMegaFilmes
              ? 'MegaFilmes Produções Audiovisuais (RG DA SILVA - ME)'
              : 'Mega Print Comunicação Visual &amp; Gráfica Rápida' ?>.
          </p>
        </div>

        <div class="cert-body">
          <div class="cert-grid">
            <div class="cert-field">
              <span class="field-lbl">Tipo de Instrumento</span>
              <span class="field-val"><?= htmlspecialchars($docTitle) ?></span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Código do Orçamento</span>
              <span class="field-val highlight" style="color: <?= $quoteAccent ?>;">#<?= htmlspecialchars($quote['code']) ?></span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Cliente / Contratante</span>
              <span class="field-val"><?= htmlspecialchars($quote['client_name']) ?></span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">CPF / CNPJ (Proteção LGPD)</span>
              <span class="field-val code"><?= htmlspecialchars($maskedDoc ?: 'Não informado') ?></span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Data de Emissão</span>
              <span class="field-val"><?= date('d/m/Y', strtotime($quote['issue_date'])) ?></span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Validade da Proposta</span>
              <span class="field-val">Até <?= date('d/m/Y', strtotime($quote['expiry_date'])) ?></span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Forma de Pagamento</span>
              <span class="field-val"><?= htmlspecialchars($quote['payment_method'] ?: '50% Entrada + 50% na Entrega') ?></span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Prazo de Produção / Entrega</span>
              <span class="field-val"><?= htmlspecialchars($quote['delivery_deadline'] ?: '2 a 3 dias úteis') ?></span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Situação do Orçamento</span>
              <span class="field-val">
                <?php
                  $st = $quote['status'] ?? 'Pendente';
                  if ($st === 'Aprovado') echo '🟢 Aprovado / Venda Gerada';
                  elseif ($st === 'Vencido') echo '🔴 Proposta Vencida';
                  elseif ($st === 'Cancelado' || $st === 'Recusado') echo '⚫ Cancelado';
                  else echo '🟡 Proposta Ativa / Aguardando Aprovação';
                ?>
              </span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Valor Total da Proposta</span>
              <span class="field-val" style="color: #34d399; font-size: 1.15rem; font-weight: 900;">
                R$ <?= number_format((float)$quote['total'], 2, ',', '.') ?>
                <?php if (!empty($quote['discount']) && (float)$quote['discount'] > 0): ?>
                  <small style="display: block; font-size: 0.72rem; color: #94a3b8; font-weight: 500;">
                    (Subtotal: R$ <?= number_format((float)$quote['subtotal'], 2, ',', '.') ?> | Desconto: - R$ <?= number_format((float)$quote['discount'], 2, ',', '.') ?>)
                  </small>
                <?php endif; ?>
              </span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Responsável / Consultor Comercial</span>
              <span class="field-val"><?= htmlspecialchars($authorizer) ?></span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Chave de Autenticação Digital</span>
              <span class="field-val code" style="color: <?= $quoteAccent ?>;"><?= htmlspecialchars($authHash) ?></span>
            </div>
          </div>

          <!-- Relação de Itens / Materiais / Serviços da Proposta -->
          <?php if (!empty($items)): ?>
            <div class="items-card">
              <div class="items-card-title" style="color: <?= $quoteAccent ?>;">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="m7.5 4.27 9 5.15"/>
                  <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/>
                  <path d="m3.3 7 8.7 5 8.7-5"/>
                  <path d="M12 22V12"/>
                </svg>
                <?= $isQuoteMegaFilmes
                  ? 'Serviços e Especificações Constantes na Proposta'
                  : 'Produtos, Medidas e Acabamentos Constantes na Proposta' ?> (<?= count($items) ?> <?= count($items) === 1 ? 'item' : 'itens' ?>)
              </div>
              <?php foreach ($items as $it): ?>
                <div class="item-row" style="flex-direction: column; align-items: flex-start; gap: 4px; padding: 10px 0;">
                  <div style="display: flex; justify-content: space-between; width: 100%; align-items: center; flex-wrap: wrap; gap: 6px;">
                    <span class="item-name" style="font-size: 0.95rem;"><?= htmlspecialchars($it['name'] ?? ($isQuoteMegaFilmes ? 'Serviço Audiovisual' : 'Produto Gráfico')) ?></span>
                    <span
                      class="item-qty"
                      style="<?= $isQuoteMegaFilmes
                        ? 'background: rgba(56, 189, 248, 0.14); color: #38bdf8; border-color: rgba(56, 189, 248, 0.35);'
                        : 'background: rgba(255, 102, 0, 0.15); color: #ff8533; border-color: rgba(255, 102, 0, 0.35);' ?>"
                    >
                      <?= (int)($it['quantity'] ?? 1) ?> <?= ($it['calc_type'] ?? '') === 'm2' ? 'peça(s)' : 'un.' ?>
                    </span>
                  </div>
                  <div style="display: flex; flex-wrap: wrap; gap: 6px; font-size: 0.78rem; width: 100%; align-items: center;">
                    <?php if (($it['calc_type'] ?? '') === 'm2' && !empty($it['width']) && !empty($it['height'])): ?>
                      <span style="color: #38bdf8; background: rgba(56, 189, 248, 0.12); padding: 2px 7px; border-radius: 4px; font-weight: 600;">
                        📐 <?= htmlspecialchars($it['width']) ?>m × <?= htmlspecialchars($it['height']) ?>m (<?= htmlspecialchars($it['m2'] ?? '') ?> m²)
                      </span>
                    <?php endif; ?>
                    <?php if (!empty($it['finishing'])): ?>
                      <span style="color: #fbbf24; background: rgba(251, 191, 36, 0.12); padding: 2px 7px; border-radius: 4px; font-weight: 600;">
                        ✂️ Acabamento: <?= htmlspecialchars($it['finishing']) ?>
                      </span>
                    <?php endif; ?>
                    <?php if (!empty($it['total'])): ?>
                      <span style="color: #34d399; margin-left: auto; font-weight: 800; font-size: 0.88rem;">
                        R$ <?= number_format((float)$it['total'], 2, ',', '.') ?>
                      </span>
                    <?php endif; ?>
                  </div>
                </div>
              <?php endforeach; ?>
            </div>
          <?php endif; ?>

          <?php if (!empty($quote['notes'])): ?>
            <div style="margin-bottom: 20px; padding: 12px 14px; background: rgba(255,255,255,0.03); border: 1px dashed rgba(255,255,255,0.12); border-radius: 12px; font-size: 0.85rem; color: #cbd5e1;">
              <strong style="color: <?= $quoteAccent ?>;">📝 Observações da Proposta Comercial:</strong><br>
              <?= nl2br(htmlspecialchars($quote['notes'])) ?>
            </div>
          <?php endif; ?>

          <!-- Selo de Validade Jurídica Gráfica -->
          <div class="legal-seal">
            <span class="seal-icon">⚖️</span>
            <div class="seal-text">
              <strong>Validade Jurídica &amp; Certificação Sistêmica:</strong><br>
              Esta Proposta Comercial e Orçamento Técnico possui plena eficácia probatória em todo o território nacional, fundamentada na 
              <strong>Lei Federal nº 10.406/2002 (Código Civil Brasileiro)</strong> e na 
              <strong>Lei Federal nº 14.063/2020</strong> (Padrões de Assinaturas Eletrônicas Avançadas).
            </div>
          </div>
        </div>
      </main>

    <?php elseif ($isValid && $docCategory === 'megaprint_sale' && $sale): ?>
      <?php
        $osStage = $sale['production_status'] ?? 'Aguardando Arte';
        $osStageBadge = '🎨 1. Aguardando Arte';
        if ($osStage === 'Em Produção' || $osStage === 'Na Máquina') $osStageBadge = '🖨️ 2. Em Produção / Na Máquina';
        elseif ($osStage === 'Acabamento') $osStageBadge = '✂️ 3. Acabamento';
        elseif ($osStage === 'Pronto para Retirada') $osStageBadge = '📦 4. Pronto para Retirada';
        elseif ($osStage === 'Entregue') $osStageBadge = '✅ 5. Entregue & Concluída';

        $osPriorityRaw = strtolower(trim((string)($sale['production_priority'] ?? 'normal')));
        $osPriorityBadge = $osPriorityRaw === 'urgent'
            ? '🚨 Urgente'
            : ($osPriorityRaw === 'high' ? '🔥 Alta Prioridade' : '⏳ Normal');

        $osTotal = (float)($sale['total'] ?? 0);
        $osPaid = (float)($sale['paid_amount'] ?? 0);
        $osRemaining = max(0, $osTotal - $osPaid);
        $osStartDate = !empty($sale['production_start_date']) ? $sale['production_start_date'] : ($sale['sale_date'] ?? '');
        $osDeadlineText = !empty($sale['delivery_deadline'])
            ? $sale['delivery_deadline']
            : (!empty($linkedQuote['delivery_deadline']) ? $linkedQuote['delivery_deadline'] : 'Conforme programação');
        $osPaymentMethod = !empty($sale['payment_method'])
            ? $sale['payment_method']
            : (!empty($linkedQuote['payment_method']) ? $linkedQuote['payment_method'] : 'Conforme aprovado');
        $osSeller = !empty($sale['seller_name'])
            ? $sale['seller_name']
            : (!empty($linkedQuote['seller_name']) ? $linkedQuote['seller_name'] : $authorizer);
        $osAccent = $isMegaPrintBrand ? '#ff8533' : '#38bdf8';
      ?>
      <!-- Cartão quando é ORDEM DE SERVIÇO (MEGA PRINT OU MEGAFILMES) -->
      <main class="cert-card">
        <div class="cert-status-hero valid">
          <div class="status-icon-bubble">
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
              <path d="m9 12 2 2 4-4"/>
            </svg>
          </div>
          <span class="status-badge-pill" <?= $isMegaPrintBrand ? 'style="background: rgba(255, 102, 0, 0.2); color: #ff8533; border: 1px solid rgba(255, 102, 0, 0.4);"' : '' ?>>
            Ordem de Serviço Autenticada • <?= $isMegaPrintBrand ? 'Mega Print' : 'MegaFilmes' ?>
          </span>
          <h1 class="cert-title">Ordem de Serviço Autêntica &amp; Válida</h1>
          <p class="cert-subtitle">
            Registro operacional e protocolo de execução confirmados na base oficial da
            <?= $isMegaPrintBrand ? 'Mega Print Comunicação Visual &amp; Gráfica Rápida' : 'MegaFilmes Produções Audiovisuais' ?>.
          </p>
        </div>

        <div class="cert-body">
          <div class="cert-grid">
            <div class="cert-field">
              <span class="field-lbl">Tipo de Instrumento</span>
              <span class="field-val"><?= htmlspecialchars($docTitle) ?></span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Código da Ordem de Serviço</span>
              <span class="field-val highlight" style="color: <?= $osAccent ?>;">
                #<?= htmlspecialchars($sale['code']) ?>
                <?php if (!empty($linkedQuote['code'])): ?>
                  <small style="display: block; font-size: 0.72rem; color: #94a3b8; font-weight: 600;">
                    Ref. Orçamento #<?= htmlspecialchars($linkedQuote['code']) ?>
                  </small>
                <?php endif; ?>
              </span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Cliente / Solicitante</span>
              <span class="field-val">
                <?= htmlspecialchars($sale['client_name']) ?>
                <?php if (!empty($maskedPhone)): ?>
                  <small style="display: block; font-size: 0.75rem; color: #94a3b8; font-weight: 500;">
                    Contato: <?= htmlspecialchars($maskedPhone) ?>
                  </small>
                <?php endif; ?>
              </span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">CPF / CNPJ (Proteção LGPD)</span>
              <span class="field-val code"><?= htmlspecialchars($maskedDoc ?: 'Não informado') ?></span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Status Atual na Produção</span>
              <span class="field-val"><?= $osStageBadge ?></span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Prioridade Operacional</span>
              <span class="field-val"><?= $osPriorityBadge ?></span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Aprovação / Início na Fila</span>
              <span class="field-val">
                <?= !empty($sale['sale_date']) ? date('d/m/Y', strtotime($sale['sale_date'])) : '—' ?>
                <?php if (!empty($osStartDate) && $osStartDate !== ($sale['sale_date'] ?? '')): ?>
                  <small style="display: block; font-size: 0.74rem; color: #94a3b8; font-weight: 500;">
                    Fila: <?= date('d/m/Y', strtotime($osStartDate)) ?>
                  </small>
                <?php endif; ?>
              </span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Previsão / Prazo de Entrega</span>
              <span class="field-val">
                <?= !empty($sale['delivery_date']) ? date('d/m/Y', strtotime($sale['delivery_date'])) : 'A combinar' ?>
                <small style="display: block; font-size: 0.74rem; color: #94a3b8; font-weight: 500;">
                  Prazo: <?= htmlspecialchars($osDeadlineText) ?>
                </small>
              </span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Condição de Pagamento</span>
              <span class="field-val">
                <?= htmlspecialchars($osPaymentMethod) ?>
                <small style="display: block; font-size: 0.74rem; color: #94a3b8; font-weight: 500;">
                  Situação: <?= htmlspecialchars($sale['payment_status'] ?: ($osRemaining <= 0.01 ? 'Pago' : 'Pendente')) ?>
                </small>
              </span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Resumo Financeiro da O.S.</span>
              <span class="field-val" style="color: #34d399; font-size: 1.12rem; font-weight: 900;">
                R$ <?= number_format($osTotal, 2, ',', '.') ?>
                <small style="display: block; font-size: 0.73rem; color: <?= $osRemaining > 0.01 ? '#fbbf24' : '#34d399' ?>; font-weight: 700;">
                  Sinal/Pago: R$ <?= number_format($osPaid, 2, ',', '.') ?> • Saldo: R$ <?= number_format($osRemaining, 2, ',', '.') ?>
                </small>
              </span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Consultor / Autenticação</span>
              <span class="field-val">
                <?= htmlspecialchars($authorizer) ?>
                <?php if (!empty($osSeller) && strcasecmp($osSeller, $authorizer) !== 0): ?>
                  <small style="display: block; font-size: 0.74rem; color: #94a3b8; font-weight: 500;">
                    Consultor Comercial: <?= htmlspecialchars($osSeller) ?>
                  </small>
                <?php endif; ?>
              </span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Selo Criptográfico da O.S.</span>
              <span class="field-val code" style="color: <?= $osAccent ?>;"><?= htmlspecialchars($authHash) ?></span>
            </div>
          </div>

          <!-- Relação de Produtos, Medidas e Acabamentos da Ordem de Serviço -->
          <?php if (!empty($items)): ?>
            <div class="items-card">
              <div class="items-card-title" style="color: <?= $osAccent ?>;">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="m7.5 4.27 9 5.15"/>
                  <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/>
                  <path d="m3.3 7 8.7 5 8.7-5"/>
                  <path d="M12 22V12"/>
                </svg>
                Produtos, Medidas e Acabamentos da Ordem de Serviço (<?= count($items) ?> <?= count($items) === 1 ? 'item' : 'itens' ?>)
              </div>
              <?php foreach ($items as $it): ?>
                <div class="item-row" style="flex-direction: column; align-items: flex-start; gap: 4px; padding: 10px 0;">
                  <div style="display: flex; justify-content: space-between; width: 100%; align-items: center; flex-wrap: wrap; gap: 6px;">
                    <span class="item-name" style="font-size: 0.95rem;"><?= htmlspecialchars($it['name'] ?? 'Produto / Serviço') ?></span>
                    <span class="item-qty" style="background: rgba(56, 189, 248, 0.14); color: <?= $osAccent ?>; border-color: rgba(56, 189, 248, 0.3);">
                      <?= (int)($it['quantity'] ?? 1) ?> <?= ($it['calc_type'] ?? '') === 'm2' ? 'peça(s)' : 'un.' ?>
                    </span>
                  </div>
                  <div style="display: flex; flex-wrap: wrap; gap: 6px; font-size: 0.78rem; width: 100%; align-items: center;">
                    <?php if (($it['calc_type'] ?? '') === 'm2' && !empty($it['width']) && !empty($it['height'])): ?>
                      <span style="color: #38bdf8; background: rgba(56, 189, 248, 0.12); padding: 2px 7px; border-radius: 4px; font-weight: 600;">
                        📐 <?= htmlspecialchars($it['width']) ?>m × <?= htmlspecialchars($it['height']) ?>m (<?= htmlspecialchars($it['m2'] ?? '') ?> m²)
                      </span>
                    <?php endif; ?>
                    <?php if (!empty($it['finishing'])): ?>
                      <span style="color: #fbbf24; background: rgba(251, 191, 36, 0.12); padding: 2px 7px; border-radius: 4px; font-weight: 600;">
                        ✂️ Acabamento: <?= htmlspecialchars($it['finishing']) ?>
                      </span>
                    <?php endif; ?>
                    <?php if (!empty($it['total'])): ?>
                      <span style="color: #34d399; margin-left: auto; font-weight: 800; font-size: 0.88rem;">
                        R$ <?= number_format((float)$it['total'], 2, ',', '.') ?>
                      </span>
                    <?php endif; ?>
                  </div>
                </div>
              <?php endforeach; ?>
            </div>
          <?php endif; ?>

          <?php if (!empty($sale['notes']) || !empty($sale['production_notes'])): ?>
            <div style="margin-bottom: 20px; padding: 12px 14px; background: rgba(255,255,255,0.03); border: 1px dashed rgba(255,255,255,0.12); border-radius: 12px; font-size: 0.85rem; color: #cbd5e1;">
              <strong style="color: <?= $osAccent ?>;">📝 Observações da Ordem de Serviço:</strong><br>
              <?php if (!empty($sale['notes'])): ?>
                <?= nl2br(htmlspecialchars($sale['notes'])) ?>
              <?php endif; ?>
              <?php if (!empty($sale['production_notes'])): ?>
                <?= !empty($sale['notes']) ? '<br>' : '' ?>
                <?= nl2br(htmlspecialchars($sale['production_notes'])) ?>
              <?php endif; ?>
            </div>
          <?php endif; ?>

          <div class="legal-seal">
            <span class="seal-icon">⚖️</span>
            <div class="seal-text">
              <strong>Validade Jurídica &amp; Certificação Sistêmica:</strong><br>
              Esta Ordem de Serviço e Protocolo de Execução possui plena eficácia probatória em todo o território nacional, fundamentada na
              <strong>Lei Federal nº 10.406/2002 (Código Civil Brasileiro)</strong> e na
              <strong>Lei Federal nº 14.063/2020</strong> (Padrões de Assinaturas Eletrônicas Avançadas).
            </div>
          </div>
        </div>
      </main>

    <?php elseif ($isValid && $rental): ?>
      <!-- Cartão quando o documento é AUTÊNTICO e VÁLIDO (MEGAFILMES) -->
      <main class="cert-card">
        
        <div class="cert-status-hero valid">
          <div class="status-icon-bubble">
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
              <path d="m9 12 2 2 4-4"/>
            </svg>
          </div>
          <span class="status-badge-pill">Verificação Concluída</span>
          <h1 class="cert-title">Documento Autêntico &amp; Válido</h1>
          <p class="cert-subtitle">Registro eletrônico confirmado na base de dados oficial da MegaFilmes Produções Audiovisuais.</p>
        </div>

        <div class="cert-body">
          
          <div class="cert-grid">
            <div class="cert-field">
              <span class="field-lbl">Tipo de Instrumento</span>
              <span class="field-val"><?= htmlspecialchars($docTitle) ?></span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Código do Documento</span>
              <span class="field-val highlight"><?= htmlspecialchars($rental['code']) ?></span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Locatário(a) / Solicitante</span>
              <span class="field-val"><?= htmlspecialchars($rental['client_name']) ?></span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">CPF / CNPJ (Proteção LGPD)</span>
              <span class="field-val code"><?= htmlspecialchars($maskedDoc ?: 'Não informado') ?></span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Período Autorizado</span>
              <span class="field-val">
                <?= date('d/m/Y', strtotime($rental['start_date'])) ?> às <?= htmlspecialchars($rental['start_time'] ?? '08:00') ?><br>
                até <?= date('d/m/Y', strtotime($rental['end_date'])) ?> às <?= htmlspecialchars($rental['end_time'] ?? '18:00') ?>
                (<?= (int)$rental['total_days'] ?> <?= (int)$rental['total_days'] === 1 ? 'diária' : 'diárias' ?>)
              </span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Status da Operação</span>
              <span class="field-val">
                <?php
                  $st = $rental['status'];
                  if ($st === 'active') echo '🟢 Locação Ativa / Em Andamento';
                  elseif ($st === 'reserved') echo '🟡 Reserva Prévia Agendada';
                  elseif ($st === 'returned') echo '🔵 Devolvido & Finalizado';
                  elseif ($st === 'overdue') echo '🔴 Prazo Vencido';
                  else echo htmlspecialchars(ucfirst($st));
                ?>
              </span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Autenticado Eletronicamente Por</span>
              <span class="field-val"><?= htmlspecialchars($authorizer) ?></span>
            </div>

            <div class="cert-field">
              <span class="field-lbl">Chave de Assinatura Digital</span>
              <span class="field-val code"><?= htmlspecialchars($authHash) ?></span>
            </div>
          </div>

          <!-- Relação de Itens Autorizados -->
          <?php if (!empty($items)): ?>
            <div class="items-card">
              <div class="items-card-title">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                  <path d="m7.5 4.27 9 5.15"/>
                  <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z"/>
                  <path d="m3.3 7 8.7 5 8.7-5"/>
                  <path d="M12 22V12"/>
                </svg>
                Equipamentos Constantes no Documento
              </div>
              <?php foreach ($items as $it): ?>
                <div class="item-row">
                  <span class="item-name"><?= htmlspecialchars($it['name'] ?? 'Equipamento') ?></span>
                  <span class="item-qty"><?= (int)($it['quantity'] ?? 1) ?> un.</span>
                </div>
              <?php endforeach; ?>
            </div>
          <?php endif; ?>

          <?php if (!empty($rental['payment_receipt_url'])): ?>
            <div style="margin-bottom: 20px; padding: 14px; background: rgba(16, 185, 129, 0.08); border: 1px solid rgba(16, 185, 129, 0.3); border-radius: 12px; display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 10px;">
              <div style="display: flex; align-items: center; gap: 8px;">
                <span style="font-size: 1.2rem;">📄</span>
                <div>
                  <div style="font-size: 0.82rem; font-weight: 700; color: #34d399;">Comprovante de Pagamento Anexado</div>
                  <div style="font-size: 0.72rem; color: #94a3b8;">Documento conferido e associado ao contrato.</div>
                </div>
              </div>
              <a href="<?= htmlspecialchars($rental['payment_receipt_url']) ?>" target="_blank" rel="noopener noreferrer" style="display: inline-flex; align-items: center; gap: 6px; padding: 6px 14px; background: #059669; color: #ffffff; text-decoration: none; border-radius: 8px; font-size: 0.78rem; font-weight: 700;">
                Visualizar / Baixar Comprovante
              </a>
            </div>
          <?php endif; ?>

          <!-- Selo de Validade Jurídica -->
          <div class="legal-seal">
            <span class="seal-icon">⚖️</span>
            <div class="seal-text">
              <strong>Validade Jurídica &amp; Certificação Sistêmica:</strong><br>
              Este documento possui plena eficácia probatória em todo o território nacional, fundamentado nos 
              <strong>Arts. 565 a 578 da Lei Federal nº 10.406/2002 (Código Civil Brasileiro)</strong> e 
              <strong>Lei Federal nº 14.063/2020</strong> (Assinaturas Eletrônicas Avançadas).
            </div>
          </div>

        </div>

      </main>

    <?php else: ?>

      <!-- Cartão quando o documento é INVÁLIDO ou NÃO ENCONTRADO -->
      <main class="cert-card">
        <div class="cert-status-hero invalid">
          <div class="status-icon-bubble">
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <path d="m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3Z"/>
              <line x1="12" y1="9" x2="12" y2="13"/>
              <line x1="12" y1="17" x2="12.01" y2="17"/>
            </svg>
          </div>
          <span class="status-badge-pill">Verificação Negativa</span>
          <h1 class="cert-title">Documento Não Localizado</h1>
          <p class="cert-subtitle"><?= htmlspecialchars($errorMessage) ?></p>
        </div>

        <div class="cert-body" style="text-align: center;">
          <p style="font-size: 0.9rem; color: #94a3b8; margin-bottom: 16px;">
            <?php if (!empty($isMegaPrintBrand)): ?>
              Se você está com um documento impresso ou digital da <strong>Mega Print</strong> em mãos, verifique se o QR Code foi lido corretamente ou entre em contato com a nossa administração para suporte.
            <?php else: ?>
              Se você está com um documento impresso ou digital da <strong>MegaFilmes</strong> em mãos, verifique se o QR Code foi lido corretamente ou entre em contato com a nossa administração para suporte.
            <?php endif; ?>
          </p>

          <a href="/" class="btn-return">
            Ir para a Página Inicial
          </a>
        </div>
      </main>

    <?php endif; ?>

    <!-- Rodapé Oficial -->
    <?php if (!empty($isMegaPrintBrand)): ?>
      <footer class="verifier-footer">
        <strong>MEGA PRINT COMUNICAÇÃO VISUAL (S. O. DO NASCIMENTO)</strong><br>
        CNPJ: 54.901.981/0001-77 • Rua Sardinha, 1051, Santa Tereza - Boa Vista / RR<br>
        Fone / WhatsApp: (95) 98121-3537 • megaprintrr@gmail.com<br>
        Sistema Integrado de Gestão Empresarial GestorMF
      </footer>
    <?php else: ?>
      <footer class="verifier-footer">
        <strong>Mega Filmes e Fotografia (RG DA SILVA - ME)</strong><br>
        CNPJ: 21.973.641/0001-00 • Alameda dos Tatus, 155 - Dr. Silvio Leite, Boa Vista - RR<br>
        Sistema de Gestão &amp; Locações GestorMF
      </footer>
    <?php endif; ?>

  </div>

</body>
</html>
