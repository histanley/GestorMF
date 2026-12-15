<?php
// ==============================================================================
// GestorMF API - Registro & Verificação Pública de Documentos Oficiais Emitidos
// Suporta: Extratos Individuais (EXT-*), Folha Consolidada (FOLHA-*) e
// Relatórios Gerenciais Mega Print (REL-*)
// ==============================================================================
require_once __DIR__ . '/config.php';

/**
 * Garante a existência da tabela issued_documents via migração versionada.
 */
function ensureIssuedDocumentsTable($db) {
    runVersionedMigration($db, 'schema_issued_documents_v1', function ($pdo) {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS issued_documents (
                id VARCHAR(64) PRIMARY KEY,
                code VARCHAR(96) NOT NULL,
                doc_type VARCHAR(48) NOT NULL DEFAULT 'official_document',
                brand VARCHAR(32) NOT NULL DEFAULT 'megafilmes',
                title VARCHAR(255) NOT NULL,
                holder_name VARCHAR(191) NOT NULL DEFAULT '',
                holder_role VARCHAR(191) NOT NULL DEFAULT '',
                reference_period VARCHAR(120) NOT NULL DEFAULT '',
                status_label VARCHAR(80) NOT NULL DEFAULT 'Emitido Oficialmente',
                total_amount DECIMAL(12, 2) NULL,
                authorizer_name VARCHAR(191) NOT NULL DEFAULT 'Gestão Oficial',
                authorizer_role VARCHAR(191) NOT NULL DEFAULT '',
                auth_signature VARCHAR(120) NOT NULL,
                issued_at_label VARCHAR(64) NOT NULL DEFAULT '',
                summary_json LONGTEXT NULL,
                created_by VARCHAR(64) NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY uq_issued_doc_code (code),
                INDEX idx_issued_doc_auth (auth_signature),
                INDEX idx_issued_doc_type (doc_type)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");
    });
}

/**
 * Retorna nome do mês em português a partir de MM (01..12).
 */
function getPortugueseMonthName($monthNum) {
    $months = [
        '01' => 'Janeiro',
        '02' => 'Fevereiro',
        '03' => 'Março',
        '04' => 'Abril',
        '05' => 'Maio',
        '06' => 'Junho',
        '07' => 'Julho',
        '08' => 'Agosto',
        '09' => 'Setembro',
        '10' => 'Outubro',
        '11' => 'Novembro',
        '12' => 'Dezembro',
    ];
    $key = str_pad((string) intval($monthNum), 2, '0', STR_PAD_LEFT);
    return $months[$key] ?? $key;
}

/**
 * Emula exatamente o algoritmo de hash int32 do JavaScript:
 *   hash = (hash << 5) - hash + str.charCodeAt(i); hash |= 0;
 * inclusive para nomes com acentuação (unidades UTF-16).
 */
function calculateJs32BitHexHash($str, $prefix = 'OS-AUTH-') {
    $raw = (string) $str;
    if (function_exists('mb_convert_encoding')) {
        $utf16 = mb_convert_encoding($raw, 'UTF-16BE', 'UTF-8');
        $unpacked = unpack('n*', $utf16);
        $units = is_array($unpacked) ? array_values($unpacked) : [];
    } else {
        $units = array_map('ord', str_split($raw));
    }

    $hash = 0;
    foreach ($units as $codeUnit) {
        $hash = ($hash * 31 + (int) $codeUnit);
        $hash = ((($hash + 2147483648) % 4294967296) + 4294967296) % 4294967296 - 2147483648;
    }
    $absHash = abs((int) $hash);
    return $prefix . strtoupper(str_pad(dechex($absHash), 8, '0', STR_PAD_LEFT));
}

/**
 * Coleta candidatos reais de emissores/autorizadores (usuários e membros) para
 * reconciliar selos OS-AUTH-* e AUTH-MP-* gerados pelo usuário logado no momento do PDF.
 */
function collectSystemAuthorizerCandidates($db, $extraNames = []) {
    $seen = [];
    $list = [];
    $push = function ($name) use (&$seen, &$list) {
        $clean = trim((string) $name);
        if ($clean === '') return;
        $key = mb_strtolower($clean, 'UTF-8');
        if (isset($seen[$key])) return;
        $seen[$key] = true;
        $list[] = $clean;
    };

    foreach ($extraNames as $n) {
        $push($n);
    }

    foreach (['users', 'members'] as $tbl) {
        try {
            $st = $db->query("SELECT name FROM {$tbl} WHERE name IS NOT NULL AND name != ''");
            if ($st) {
                while ($r = $st->fetch()) {
                    $push($r['name'] ?? '');
                }
            }
        } catch (Exception $e) {
            // Tabela opcional
        }
    }

    foreach (['Rodrigo Guedes', 'Gestão Mega Print', 'Diretoria MegaFilmes', 'Gestão Oficial'] as $fallback) {
        $push($fallback);
    }

    return $list;
}

/**
 * Resolve o autorizador e o selo criptográfico (OS-AUTH-XXXXXXXX) de uma Ordem de Serviço.
 */
function resolveServiceOrderVerificationMeta($db, $sale, $linkedQuote = null, $authParam = '') {
    $saleCode = trim((string) ($sale['code'] ?? 'OS'));
    $totalFixed = number_format((float) ($sale['total'] ?? 0), 2, '.', '');
    $saleDate = trim((string) ($sale['sale_date'] ?? ''));
    $cleanAuth = strtoupper(trim((string) $authParam));

    $isMf = strtolower(trim((string) ($sale['company'] ?? ''))) === 'megafilmes'
        || stripos($saleCode, 'MFV-') === 0
        || stripos($saleCode, 'MF-') === 0;
    $defaultAuthorizer = trim((string) ($sale['seller_name'] ?? ''))
        ?: trim((string) ($linkedQuote['seller_name'] ?? ''))
        ?: ($isMf ? 'Diretoria MegaFilmes' : 'Gestão Mega Print');

    // 1. Verifica se há registro explícito em issued_documents para esta O.S.
    try {
        ensureIssuedDocumentsTable($db);
        $stIssued = $db->prepare("SELECT authorizer_name, authorizer_role, auth_signature FROM issued_documents WHERE UPPER(TRIM(code)) = UPPER(TRIM(?)) LIMIT 1");
        $stIssued->execute([$saleCode]);
        $issRow = $stIssued->fetch();
        if ($issRow && !empty($issRow['auth_signature'])) {
            $storedSig = strtoupper(trim((string) $issRow['auth_signature']));
            if ($cleanAuth === '' || $cleanAuth === $storedSig) {
                return [
                    'authorizer' => !empty($issRow['authorizer_name']) ? $issRow['authorizer_name'] : $defaultAuthorizer,
                    'authorizer_role' => $issRow['authorizer_role'] ?? '',
                    'auth_hash' => $storedSig,
                ];
            }
        }
    } catch (Exception $e) {
    }

    // 2. Reconciliação criptográfica determinística com o selo impresso no QR Code (OS-AUTH-XXXXXXXX)
    if ($cleanAuth !== '' && preg_match('/^OS-AUTH-[0-9A-F]{8}$/', $cleanAuth)) {
        $candidates = collectSystemAuthorizerCandidates($db, [
            $sale['seller_name'] ?? '',
            $linkedQuote['seller_name'] ?? '',
            $defaultAuthorizer,
        ]);
        foreach ($candidates as $cand) {
            $computed = calculateJs32BitHexHash("OS-{$saleCode}-{$totalFixed}-{$saleDate}-{$cand}", 'OS-AUTH-');
            if ($computed === $cleanAuth) {
                return [
                    'authorizer' => $cand,
                    'authorizer_role' => '',
                    'auth_hash' => $cleanAuth,
                ];
            }
        }
        return [
            'authorizer' => $defaultAuthorizer,
            'authorizer_role' => '',
            'auth_hash' => $cleanAuth,
        ];
    }

    return [
        'authorizer' => $defaultAuthorizer,
        'authorizer_role' => '',
        'auth_hash' => calculateJs32BitHexHash("OS-{$saleCode}-{$totalFixed}-{$saleDate}-{$defaultAuthorizer}", 'OS-AUTH-'),
    ];
}

/**
 * Resolve o autorizador e o selo criptográfico (AUTH-MF-XXXXXXXX ou AUTH-MP-XXXXXXXX) de um Orçamento / Proposta Comercial.
 */
function resolveQuoteVerificationMeta($db, $quote, $authParam = '') {
    $quoteCode = trim((string) ($quote['code'] ?? 'MP'));
    $totalFixed = number_format((float) ($quote['total'] ?? 0), 2, '.', '');
    $issueDate = trim((string) ($quote['issue_date'] ?? ''));
    $cleanAuth = strtoupper(trim((string) $authParam));
    $isMfQuote = strtolower(trim((string) ($quote['company'] ?? ''))) === 'megafilmes'
        || stripos($quoteCode, 'MF-') === 0;
    $defaultAuthorizer = trim((string) ($quote['seller_name'] ?? '')) ?: 'Rodrigo Guedes';
    $preferredPrefix = $isMfQuote ? 'AUTH-MF-' : 'AUTH-MP-';

    // 1. Verifica se há registro explícito em issued_documents para este orçamento
    try {
        ensureIssuedDocumentsTable($db);
        $stIssued = $db->prepare("SELECT authorizer_name, authorizer_role, auth_signature FROM issued_documents WHERE UPPER(TRIM(code)) = UPPER(TRIM(?)) LIMIT 1");
        $stIssued->execute([$quoteCode]);
        $issRow = $stIssued->fetch();
        if ($issRow && !empty($issRow['auth_signature'])) {
            $storedSig = strtoupper(trim((string) $issRow['auth_signature']));
            if ($cleanAuth === '' || $cleanAuth === $storedSig) {
                return [
                    'authorizer' => !empty($issRow['authorizer_name']) ? $issRow['authorizer_name'] : $defaultAuthorizer,
                    'authorizer_role' => $issRow['authorizer_role'] ?? '',
                    'auth_hash' => $storedSig,
                ];
            }
        }
    } catch (Exception $e) {
    }

    // 2. Reconciliação determinística com o selo impresso no QR Code (AUTH-MF-* ou AUTH-MP-*)
    if ($cleanAuth !== '' && preg_match('/^AUTH-(MF|MP)-[0-9A-F]{8}$/', $cleanAuth)) {
        $candidates = collectSystemAuthorizerCandidates($db, [
            $quote['seller_name'] ?? '',
            'Rodrigo Guedes',
        ]);
        foreach ($candidates as $cand) {
            foreach ([$preferredPrefix, 'AUTH-MP-', 'AUTH-MF-'] as $prefix) {
                $computed = calculateJs32BitHexHash("{$quoteCode}-{$totalFixed}-{$issueDate}-{$cand}", $prefix);
                if ($computed === $cleanAuth) {
                    return [
                        'authorizer' => $cand,
                        'authorizer_role' => '',
                        'auth_hash' => $cleanAuth,
                    ];
                }
            }
        }
        return [
            'authorizer' => $defaultAuthorizer,
            'authorizer_role' => '',
            'auth_hash' => $cleanAuth,
        ];
    }

    return [
        'authorizer' => $defaultAuthorizer,
        'authorizer_role' => '',
        'auth_hash' => calculateJs32BitHexHash("{$quoteCode}-{$totalFixed}-{$issueDate}-{$defaultAuthorizer}", $preferredPrefix),
    ];
}

/**
 * Registra ou atualiza (idempotente por `code`) um documento oficial emitido pelo sistema.
 */
function registerIssuedDocumentRecord($db, $user, $input) {
    ensureIssuedDocumentsTable($db);

    $code = strtoupper(trim((string) ($input['code'] ?? '')));
    $authSignature = strtoupper(trim((string) ($input['authSignature'] ?? $input['auth_signature'] ?? '')));

    if ($code === '' || strlen($code) > 96) {
        return ['success' => false, 'error' => 'Código do documento inválido.', 'status' => 400];
    }
    if ($authSignature === '' || strlen($authSignature) > 120) {
        return ['success' => false, 'error' => 'Assinatura digital inválida.', 'status' => 400];
    }

    $docType = substr(trim((string) ($input['docType'] ?? $input['doc_type'] ?? 'official_document')), 0, 48);
    $brand = strtolower(trim((string) ($input['brand'] ?? 'megafilmes')));
    if (!in_array($brand, ['megafilmes', 'megaprint'], true)) {
        $brand = 'megafilmes';
    }

    $title = mb_substr(trim((string) ($input['title'] ?? 'Documento Oficial Emitido')), 0, 255);
    $holderName = mb_substr(trim((string) ($input['holderName'] ?? $input['holder_name'] ?? '')), 0, 191);
    $holderRole = mb_substr(trim((string) ($input['holderRole'] ?? $input['holder_role'] ?? '')), 0, 191);
    $referencePeriod = mb_substr(trim((string) ($input['referencePeriod'] ?? $input['reference_period'] ?? '')), 0, 120);
    $statusLabel = mb_substr(trim((string) ($input['statusLabel'] ?? $input['status_label'] ?? 'Emitido Oficialmente')), 0, 80);
    $totalAmount = (isset($input['totalAmount']) && $input['totalAmount'] !== '' && $input['totalAmount'] !== null)
        ? round((float) $input['totalAmount'], 2)
        : null;
    $authorizerName = mb_substr(trim((string) ($input['authorizerName'] ?? $input['authorizer_name'] ?? ($user['name'] ?? 'Gestão Oficial'))), 0, 191);
    $authorizerRole = mb_substr(trim((string) ($input['authorizerRole'] ?? $input['authorizer_role'] ?? '')), 0, 191);
    $issuedAtLabel = mb_substr(trim((string) ($input['issuedAtLabel'] ?? $input['issued_at_label'] ?? date('d/m/Y H:i'))), 0, 64);

    // Sanitiza itens de resumo LGPD-safe (apenas label e value textuais)
    $rawSummary = $input['summaryItems'] ?? $input['summary'] ?? [];
    $cleanSummary = [];
    if (is_array($rawSummary)) {
        foreach (array_slice($rawSummary, 0, 16) as $row) {
            if (!is_array($row)) continue;
            $lbl = trim((string) ($row['label'] ?? ''));
            $val = trim((string) ($row['value'] ?? ''));
            if ($lbl !== '' && $val !== '') {
                $cleanSummary[] = [
                    'label' => mb_substr($lbl, 0, 80),
                    'value' => mb_substr($val, 0, 180),
                ];
            }
        }
    }
    $summaryJson = !empty($cleanSummary) ? json_encode($cleanSummary, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : null;

    $id = 'doc-' . substr(sha1($code), 0, 20);
    $createdBy = trim((string) ($user['id'] ?? ''));

    $stmt = $db->prepare("
        INSERT INTO issued_documents (
            id, code, doc_type, brand, title, holder_name, holder_role,
            reference_period, status_label, total_amount, authorizer_name,
            authorizer_role, auth_signature, issued_at_label, summary_json, created_by
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
            doc_type = VALUES(doc_type),
            brand = VALUES(brand),
            title = VALUES(title),
            holder_name = VALUES(holder_name),
            holder_role = VALUES(holder_role),
            reference_period = VALUES(reference_period),
            status_label = VALUES(status_label),
            total_amount = VALUES(total_amount),
            authorizer_name = VALUES(authorizer_name),
            authorizer_role = VALUES(authorizer_role),
            auth_signature = VALUES(auth_signature),
            issued_at_label = VALUES(issued_at_label),
            summary_json = VALUES(summary_json),
            updated_at = CURRENT_TIMESTAMP
    ");

    $stmt->execute([
        $id,
        $code,
        $docType,
        $brand,
        $title,
        $holderName,
        $holderRole,
        $referencePeriod,
        $statusLabel,
        $totalAmount,
        $authorizerName,
        $authorizerRole,
        $authSignature,
        $issuedAtLabel,
        $summaryJson,
        $createdBy !== '' ? $createdBy : null,
    ]);

    return [
        'success' => true,
        'id' => $id,
        'code' => $code,
        'authSignature' => $authSignature,
    ];
}

/**
 * Localiza um documento oficial emitido na tabela `issued_documents` ou,
 * para compatibilidade retroativa com PDFs já gerados antes do registro automático
 * (`EXT-YYYYMM-NNN` e `FOLHA-YYYYMM-MF`), valida contra os dados reais de `members` e `payout_closures`.
 */
function resolveIssuedDocumentForVerification($db, $code, $authParam = '') {
    ensureIssuedDocumentsTable($db);

    $cleanCode = strtoupper(trim((string) $code));
    $cleanAuth = strtoupper(trim((string) $authParam));

    if ($cleanCode === '') {
        return null;
    }

    // 1. Consulta direta na tabela oficial issued_documents
    $stmt = $db->prepare("
        SELECT *
        FROM issued_documents
        WHERE UPPER(TRIM(code)) = ?
           OR UPPER(TRIM(auth_signature)) = ?
        LIMIT 1
    ");
    $stmt->execute([$cleanCode, $cleanCode]);
    $row = $stmt->fetch();

    if ($row) {
        $storedAuth = strtoupper(trim((string) ($row['auth_signature'] ?? '')));
        if ($cleanAuth !== '' && $cleanAuth !== $cleanCode && $storedAuth !== '' && $storedAuth !== $cleanAuth) {
            return ['mismatch' => true];
        }

        $summary = !empty($row['summary_json']) ? json_decode($row['summary_json'], true) : [];
        return [
            'id' => $row['id'],
            'code' => $row['code'],
            'doc_type' => $row['doc_type'],
            'brand' => $row['brand'] ?: 'megafilmes',
            'title' => $row['title'],
            'holder_name' => $row['holder_name'],
            'holder_role' => $row['holder_role'],
            'reference_period' => $row['reference_period'],
            'status_label' => $row['status_label'],
            'total_amount' => $row['total_amount'] !== null ? (float) $row['total_amount'] : null,
            'authorizer_name' => $row['authorizer_name'] ?: 'Gestão Oficial',
            'authorizer_role' => $row['authorizer_role'] ?: '',
            'auth_signature' => $row['auth_signature'],
            'issued_at_label' => $row['issued_at_label'] ?: (!empty($row['created_at']) ? date('d/m/Y H:i', strtotime($row['created_at'])) : ''),
            'created_at' => $row['created_at'] ?? null,
            'summary' => is_array($summary) ? $summary : [],
            'is_legacy_verified' => false,
        ];
    }

    // 2. Fallback inteligente retroativo: Extrato Individual (EXT-YYYYMM-NNN)
    if (preg_match('/^EXT-(\d{4})(\d{2})-(\d{3})$/', $cleanCode, $m)) {
        $year = $m[1];
        $month = $m[2];
        $idSuffix = $m[3];
        $monthInt = intval($month);
        if ($monthInt < 1 || $monthInt > 12) {
            return null;
        }
        if ($cleanAuth !== '' && $cleanAuth !== $cleanCode && strpos($cleanAuth, 'AUTH-FIN-') !== 0) {
            return ['mismatch' => true];
        }

        $ym = $year . '-' . $month;
        $monthLabel = getPortugueseMonthName($month) . ' / ' . $year;

        try {
            $stmtMembers = $db->query("SELECT id, name, role, company, active FROM members");
            $members = $stmtMembers ? $stmtMembers->fetchAll() : [];
        } catch (Exception $e) {
            $members = [];
        }

        $candidates = [];
        foreach ($members as $mem) {
            $digits = preg_replace('/\D/', '', (string) ($mem['id'] ?? ''));
            $memSuffix = str_pad(substr($digits !== '' ? $digits : '1', -3), 3, '0', STR_PAD_LEFT);
            if ($memSuffix === $idSuffix) {
                $candidates[] = $mem;
            }
        }

        if (!empty($candidates)) {
            $matchedMember = $candidates[0];
            $matchedClosure = null;

            foreach ($candidates as $cand) {
                try {
                    $stmtClos = $db->prepare("SELECT * FROM payout_closures WHERE month_key = ? AND member_id = ? LIMIT 1");
                    $stmtClos->execute([$ym, $cand['id']]);
                    $closRow = $stmtClos->fetch();
                    if ($closRow) {
                        $matchedMember = $cand;
                        $matchedClosure = $closRow;
                        break;
                    }
                } catch (Exception $e) {
                    // payout_closures pode não existir ainda
                }
                if ((int) ($cand['active'] ?? 1) === 1 && (int) ($matchedMember['active'] ?? 1) !== 1) {
                    $matchedMember = $cand;
                }
            }

            $isPaid = $matchedClosure && (($matchedClosure['status'] ?? '') === 'Pago');
            $paidAmt = ($matchedClosure && isset($matchedClosure['paid_amount']) && (float) $matchedClosure['paid_amount'] > 0)
                ? (float) $matchedClosure['paid_amount']
                : null;

            $summary = [
                ['label' => 'Unidade / Empresa', 'value' => !empty($matchedMember['company']) ? $matchedMember['company'] : 'MegaFilmes'],
                ['label' => 'Competência de Referência', 'value' => $monthLabel],
                ['label' => 'Situação no Fechamento', 'value' => $isPaid ? 'Quitado / Pago' : 'Apuração Oficial em Aberto'],
            ];
            if ($isPaid && !empty($matchedClosure['paid_at'])) {
                $summary[] = ['label' => 'Data da Quitação', 'value' => date('d/m/Y H:i', strtotime($matchedClosure['paid_at']))];
            }

            return [
                'id' => 'legacy-' . $cleanCode,
                'code' => $cleanCode,
                'doc_type' => 'financial_statement',
                'brand' => 'megafilmes',
                'title' => 'Detalhamento & Fechamento Financeiro (Raio-X)',
                'holder_name' => $matchedMember['name'] ?? 'Colaborador MegaFilmes',
                'holder_role' => !empty($matchedMember['role']) ? $matchedMember['role'] : 'Colaborador Operacional',
                'reference_period' => $monthLabel,
                'status_label' => $isPaid ? 'Quitado' : 'Em Aberto / Conferência',
                'total_amount' => $paidAmt,
                'authorizer_name' => 'Gestão Oficial MegaFilmes',
                'authorizer_role' => 'Administração & Financeiro',
                'auth_signature' => $cleanAuth !== '' ? $cleanAuth : ('AUTH-FIN-' . $year . $month . '-' . $idSuffix),
                'issued_at_label' => ($isPaid && !empty($matchedClosure['paid_at']))
                    ? date('d/m/Y H:i', strtotime($matchedClosure['paid_at']))
                    : ('Competência ' . $month . '/' . $year),
                'created_at' => $matchedClosure['paid_at'] ?? null,
                'summary' => $summary,
                'is_legacy_verified' => true,
            ];
        }
    }

    // 3. Fallback inteligente retroativo: Folha Consolidada (FOLHA-YYYYMM-MF)
    if (preg_match('/^FOLHA-(\d{4})(\d{2})-MF$/', $cleanCode, $m)) {
        $year = $m[1];
        $month = $m[2];
        $monthInt = intval($month);
        if ($monthInt < 1 || $monthInt > 12) {
            return null;
        }
        if ($cleanAuth !== '' && $cleanAuth !== $cleanCode && strpos($cleanAuth, 'AUTH-FOLHA-') !== 0) {
            return ['mismatch' => true];
        }

        $ym = $year . '-' . $month;
        $monthLabel = getPortugueseMonthName($month) . ' / ' . $year;
        $paidTotal = null;
        $paidCount = 0;
        $closuresCount = 0;

        try {
            $stmtAgg = $db->prepare("
                SELECT COUNT(*) AS total_rows,
                       SUM(CASE WHEN status = 'Pago' THEN 1 ELSE 0 END) AS paid_rows,
                       SUM(CASE WHEN status = 'Pago' THEN COALESCE(paid_amount, 0) ELSE 0 END) AS paid_sum
                FROM payout_closures
                WHERE month_key = ?
            ");
            $stmtAgg->execute([$ym]);
            $agg = $stmtAgg->fetch();
            if ($agg) {
                $closuresCount = (int) ($agg['total_rows'] ?? 0);
                $paidCount = (int) ($agg['paid_rows'] ?? 0);
                if ((float) ($agg['paid_sum'] ?? 0) > 0) {
                    $paidTotal = (float) $agg['paid_sum'];
                }
            }
        } catch (Exception $e) {
            // Ignora se payout_closures não existir ainda
        }

        $summary = [
            ['label' => 'Competência de Referência', 'value' => $monthLabel],
            ['label' => 'Registros de Fechamento', 'value' => $closuresCount > 0 ? ($paidCount . ' quitado(s) de ' . $closuresCount . ' registro(s)') : 'Apuração consolidada ativa'],
        ];

        return [
            'id' => 'legacy-' . $cleanCode,
            'code' => $cleanCode,
            'doc_type' => 'payroll_statement',
            'brand' => 'megafilmes',
            'title' => 'Fechamento Geral da Folha Consolidada',
            'holder_name' => 'Folha Mensal — Equipe MegaFilmes',
            'holder_role' => 'Consolidação Financeira Operacional',
            'reference_period' => $monthLabel,
            'status_label' => ($closuresCount > 0 && $paidCount >= $closuresCount) ? 'Folha Quitada' : 'Conferência Oficial',
            'total_amount' => $paidTotal,
            'authorizer_name' => 'Gestão Oficial MegaFilmes',
            'authorizer_role' => 'Administração & Financeiro',
            'auth_signature' => $cleanAuth !== '' ? $cleanAuth : ('AUTH-FOLHA-' . $year . $month),
            'issued_at_label' => 'Competência ' . $month . '/' . $year,
            'created_at' => null,
            'summary' => $summary,
            'is_legacy_verified' => true,
        ];
    }

    // 4. Fallback inteligente: Ordem de Serviço / Venda em Produção (megaprint_sales: VND-*, MFV-*)
    try {
        $stmtSale = $db->prepare("
            SELECT *
            FROM megaprint_sales
            WHERE UPPER(TRIM(code)) = ?
               OR UPPER(TRIM(id)) = ?
               OR UPPER(TRIM(quote_id)) = ?
            LIMIT 1
        ");
        $stmtSale->execute([$cleanCode, $cleanCode, $cleanCode]);
        $saleRow = $stmtSale->fetch();

        if ($saleRow) {
            $linkedQuote = null;
            if (!empty($saleRow['quote_id'])) {
                try {
                    $stLq = $db->prepare("SELECT * FROM megaprint_quotes WHERE id = ? OR code = ? LIMIT 1");
                    $stLq->execute([$saleRow['quote_id'], $saleRow['quote_id']]);
                    $linkedQuote = $stLq->fetch() ?: null;
                } catch (Exception $e) {
                }
            }

            $saleCode = $saleRow['code'] ?: $cleanCode;
            $isMfSale = strtolower(trim((string) ($saleRow['company'] ?? ''))) === 'megafilmes'
                || stripos($saleCode, 'MFV-') === 0;
            $meta = resolveServiceOrderVerificationMeta($db, $saleRow, $linkedQuote, $cleanAuth);

            $rawItems = !empty($saleRow['items_json']) ? json_decode($saleRow['items_json'], true) : [];
            $parsedItems = is_array($rawItems) ? $rawItems : [];

            $prodStatus = $saleRow['production_status'] ?: 'Aguardando Arte';
            $prioRaw = strtolower(trim((string) ($saleRow['production_priority'] ?? 'normal')));
            $prioLabel = $prioRaw === 'urgent' ? 'Urgente' : ($prioRaw === 'high' ? 'Alta Prioridade' : 'Normal');

            $summary = [
                ['label' => 'Cliente / Solicitante', 'value' => $saleRow['client_name'] ?: 'Cliente Comercial'],
                ['label' => 'Estágio na Produção', 'value' => $prodStatus . ' (' . $prioLabel . ')'],
            ];
            if (!empty($linkedQuote['code'])) {
                $summary[] = ['label' => 'Orçamento de Origem', 'value' => '#' . $linkedQuote['code']];
            }
            if (!empty($saleRow['delivery_date'])) {
                $summary[] = ['label' => 'Previsão de Entrega', 'value' => date('d/m/Y', strtotime($saleRow['delivery_date']))];
            }
            foreach (array_slice($parsedItems, 0, 10) as $idx => $it) {
                $itName = trim((string) ($it['name'] ?? 'Item da O.S.'));
                $itQty = (int) ($it['quantity'] ?? 1);
                $itFin = !empty($it['finishing']) ? (' • ' . $it['finishing']) : '';
                $summary[] = [
                    'label' => 'Item ' . ($idx + 1) . ': ' . $itName,
                    'value' => $itQty . ' un.' . $itFin,
                ];
            }

            $saleDateFormatted = !empty($saleRow['sale_date'])
                ? date('d/m/Y', strtotime($saleRow['sale_date']))
                : date('d/m/Y');

            return [
                'id' => 'sale-' . $saleRow['id'],
                'code' => $saleCode,
                'doc_type' => 'service_order',
                'brand' => $isMfSale ? 'megafilmes' : 'megaprint',
                'title' => 'Ordem de Serviço & Execução de Produção',
                'holder_name' => $saleRow['client_name'] ?: 'Cliente Comercial',
                'holder_role' => !empty($saleRow['seller_name']) ? ('Consultor: ' . $saleRow['seller_name']) : 'Ordem de Serviço Oficial',
                'reference_period' => 'Emissão: ' . $saleDateFormatted . (!empty($saleRow['delivery_date']) ? (' • Entrega: ' . date('d/m/Y', strtotime($saleRow['delivery_date']))) : ''),
                'status_label' => $prodStatus,
                'total_amount' => isset($saleRow['total']) ? (float) $saleRow['total'] : null,
                'authorizer_name' => $meta['authorizer'],
                'authorizer_role' => $meta['authorizer_role'] ?: ($isMfSale ? 'Direção Comercial • MegaFilmes' : 'Direção Comercial & Produção • Mega Print'),
                'auth_signature' => $meta['auth_hash'],
                'issued_at_label' => $saleDateFormatted,
                'created_at' => $saleRow['created_at'] ?? null,
                'summary' => $summary,
                'is_legacy_verified' => false,
            ];
        }
    } catch (Exception $e) {
        // Tabela megaprint_sales pode ainda não estar inicializada
    }

    // 5. Fallback inteligente: Orçamento / Proposta Comercial (megaprint_quotes: MF-*, MP-*)
    try {
        $stmtQuote = $db->prepare("
            SELECT *
            FROM megaprint_quotes
            WHERE UPPER(TRIM(code)) = ?
               OR UPPER(TRIM(id)) = ?
            LIMIT 1
        ");
        $stmtQuote->execute([$cleanCode, $cleanCode]);
        $quoteRow = $stmtQuote->fetch();

        if ($quoteRow) {
            $quoteCode = $quoteRow['code'] ?: $cleanCode;
            $isMfQuote = strtolower(trim((string) ($quoteRow['company'] ?? ''))) === 'megafilmes'
                || stripos($quoteCode, 'MF-') === 0;
            $meta = resolveQuoteVerificationMeta($db, $quoteRow, $cleanAuth);

            $rawItems = !empty($quoteRow['items_json']) ? json_decode($quoteRow['items_json'], true) : [];
            $parsedItems = is_array($rawItems) ? $rawItems : [];

            $summary = [
                ['label' => 'Cliente / Contratante', 'value' => $quoteRow['client_name'] ?: 'Cliente Comercial'],
                ['label' => 'Situação da Proposta', 'value' => $quoteRow['status'] ?: 'Pendente'],
            ];
            if (!empty($quoteRow['expiry_date'])) {
                $summary[] = ['label' => 'Validade da Proposta', 'value' => 'Até ' . date('d/m/Y', strtotime($quoteRow['expiry_date']))];
            }
            if (!empty($quoteRow['delivery_deadline'])) {
                $summary[] = ['label' => 'Prazo de Entrega', 'value' => $quoteRow['delivery_deadline']];
            }
            foreach (array_slice($parsedItems, 0, 10) as $idx => $it) {
                $itName = trim((string) ($it['name'] ?? ($isMfQuote ? 'Serviço Audiovisual' : 'Produto Gráfico')));
                $itQty = (int) ($it['quantity'] ?? 1);
                $itFin = !empty($it['finishing']) ? (' • ' . $it['finishing']) : '';
                $summary[] = [
                    'label' => 'Item ' . ($idx + 1) . ': ' . $itName,
                    'value' => $itQty . ' un.' . $itFin,
                ];
            }

            $issueDateFormatted = !empty($quoteRow['issue_date'])
                ? date('d/m/Y', strtotime($quoteRow['issue_date']))
                : date('d/m/Y');

            return [
                'id' => 'quote-' . $quoteRow['id'],
                'code' => $quoteCode,
                'doc_type' => 'quote',
                'brand' => $isMfQuote ? 'megafilmes' : 'megaprint',
                'title' => $isMfQuote
                    ? 'Proposta Comercial de Serviços Audiovisuais & Produção'
                    : 'Proposta Comercial de Fornecimento & Serviços Gráficos',
                'holder_name' => $quoteRow['client_name'] ?: 'Cliente Comercial',
                'holder_role' => !empty($quoteRow['seller_name']) ? ('Consultor: ' . $quoteRow['seller_name']) : 'Proposta Comercial',
                'reference_period' => 'Emissão: ' . $issueDateFormatted . (!empty($quoteRow['expiry_date']) ? (' • Validade: ' . date('d/m/Y', strtotime($quoteRow['expiry_date']))) : ''),
                'status_label' => $quoteRow['status'] ?: 'Pendente',
                'total_amount' => isset($quoteRow['total']) ? (float) $quoteRow['total'] : null,
                'authorizer_name' => $meta['authorizer'],
                'authorizer_role' => $meta['authorizer_role'] ?: ($isMfQuote ? 'Direção Comercial • MegaFilmes' : 'Direção Comercial & Produção • Mega Print'),
                'auth_signature' => $meta['auth_hash'],
                'issued_at_label' => $issueDateFormatted,
                'created_at' => $quoteRow['created_at'] ?? null,
                'summary' => $summary,
                'is_legacy_verified' => false,
            ];
        }
    } catch (Exception $e) {
        // Tabela megaprint_quotes pode ainda não estar inicializada
    }

    return null;
}

// Execução direta via endpoint HTTP /api/documents.php
if (basename($_SERVER['SCRIPT_FILENAME'] ?? '') === 'documents.php') {
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    $action = trim($_GET['action'] ?? '');
    $db = getDB();

    if ($method === 'POST' && $action === 'register') {
        $user = requireAuth();
        $input = getJsonInput();
        $result = registerIssuedDocumentRecord($db, $user, $input);
        $status = $result['status'] ?? ($result['success'] ? 200 : 400);
        unset($result['status']);
        jsonResponse($result, $status);
    }

    if ($method === 'GET' && $action === 'verify') {
        $code = trim($_GET['code'] ?? $_GET['doc'] ?? $_GET['auth'] ?? '');
        $authParam = trim($_GET['auth'] ?? $_GET['sig'] ?? '');
        $doc = resolveIssuedDocumentForVerification($db, $code, $authParam);

        if (!$doc || !empty($doc['mismatch'])) {
            jsonResponse([
                'success' => true,
                'valid' => false,
                'message' => !empty($doc['mismatch'])
                    ? 'A assinatura digital informada não confere com o documento oficial.'
                    : 'Documento não localizado na base oficial de registros do sistema.',
            ]);
        }

        jsonResponse([
            'success' => true,
            'valid' => true,
            'document' => $doc,
        ]);
    }

    jsonResponse(['success' => false, 'error' => 'Ação ou método não suportado.'], 405);
}
