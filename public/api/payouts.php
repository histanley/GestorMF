<?php
// ==============================================================================
// GestorMF API - Fechamento de Diárias, Banco de Horas e Folha (Admin)
// ==============================================================================
require_once __DIR__ . '/config.php';

$method = $_SERVER['REQUEST_METHOD'];
$db = getDB();

// Garante tabela de fechamentos de pagamentos mensais via migração versionada (DB-01)
function ensurePayoutsTable($db) {
    runVersionedMigration($db, 'schema_payout_closures_v2', function($pdo) {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS payout_closures (
                id VARCHAR(64) PRIMARY KEY,
                month_key VARCHAR(7) NOT NULL,
                member_id VARCHAR(64) NOT NULL,
                status VARCHAR(20) DEFAULT 'Pendente',
                paid_at DATETIME NULL,
                paid_amount DECIMAL(10,2) DEFAULT 0.00,
                hours_cleared DECIMAL(6,1) DEFAULT 0.0,
                cleared_at DATETIME NULL,
                notes TEXT NULL,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY uq_month_member (month_key, member_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");
        try { $pdo->exec("ALTER TABLE payout_closures ADD COLUMN hours_cleared DECIMAL(6,1) DEFAULT 0.0"); } catch (Exception $e) {}
        try { $pdo->exec("ALTER TABLE payout_closures ADD COLUMN cleared_at DATETIME NULL"); } catch (Exception $e) {}
    });
    runVersionedMigration($db, 'schema_payout_closures_v3', function($pdo) {
        try { $pdo->exec("ALTER TABLE payout_closures ADD COLUMN payments_json LONGTEXT NULL"); } catch (Exception $e) {}
    });
}
ensurePayoutsTable($db);

function formatPayoutClosureRow($r) {
    $payments = [];
    if (!empty($r['payments_json'])) {
        $decoded = json_decode($r['payments_json'], true);
        if (is_array($decoded)) $payments = $decoded;
    }
    return [
        'id'           => $r['id'],
        'monthKey'     => $r['month_key'],
        'memberId'     => $r['member_id'],
        'status'       => $r['status'] ?? 'Pendente',
        'paidAt'       => $r['paid_at'],
        'paidAmount'   => (float)($r['paid_amount'] ?? 0),
        'hoursCleared' => (float)($r['hours_cleared'] ?? 0),
        'clearedAt'    => $r['cleared_at'],
        'notes'        => $r['notes'] ?? '',
        'payments'     => $payments,
        'updatedAt'    => $r['updated_at'] ?? null
    ];
}

// GET /api/payouts.php?month=YYYY-MM (SEG-03: Isolamento financeiro por perfil)
if ($method === 'GET') {
    $user = requireAuth();
    $monthKey = trim($_GET['month'] ?? date('Y-m'));
    if (!preg_match('/^\d{4}-\d{2}$/', $monthKey)) {
        jsonResponse(['success' => false, 'error' => 'Formato de mês inválido. Use YYYY-MM.'], 400);
    }

    $role = strtoupper(trim($user['role'] ?? 'USER'));
    $requestedMemberId = trim($_GET['memberId'] ?? $_GET['member_id'] ?? '');

    if (in_array($role, ['ADMIN', 'MANAGER'], true)) {
        if (!empty($requestedMemberId)) {
            $stmt = $db->prepare("SELECT * FROM payout_closures WHERE month_key = ? AND member_id = ?");
            $stmt->execute([$monthKey, $requestedMemberId]);
        } else {
            $stmt = $db->prepare("SELECT * FROM payout_closures WHERE month_key = ?");
            $stmt->execute([$monthKey]);
        }
        $rows = $stmt->fetchAll();
    } else {
        // Colaborador comum: acessa EXCLUSIVAMENTE seu próprio registro vinculado por user_id
        $myMember = resolveAuthenticatedMember($db, $user);
        $myMemberId = $myMember ? $myMember['id'] : null;

        if (!empty($requestedMemberId) && $requestedMemberId !== $myMemberId) {
            jsonResponse(['success' => false, 'error' => 'Acesso negado: você só pode consultar seu próprio fechamento financeiro.'], 403);
        }

        if (!$myMemberId) {
            jsonResponse([
                'success'  => true,
                'month'    => $monthKey,
                'closures' => new stdClass()
            ]);
        }

        $stmt = $db->prepare("SELECT * FROM payout_closures WHERE month_key = ? AND member_id = ?");
        $stmt->execute([$monthKey, $myMemberId]);
        $rows = $stmt->fetchAll();
    }

    $closures = [];
    foreach ($rows as $r) {
        $closures[$r['member_id']] = formatPayoutClosureRow($r);
    }

    jsonResponse([
        'success'  => true,
        'month'    => $monthKey,
        'closures' => $closures
    ]);
}

// POST /api/payouts.php (Apenas Admin)
if ($method === 'POST') {
    $user = requireAuth(['ADMIN']);
    $data = getJsonInput();
    $action = trim($_GET['action'] ?? ($data['action'] ?? ''));

    $monthKey = trim($data['monthKey'] ?? ($data['month'] ?? date('Y-m')));
    $memberId = trim($data['memberId'] ?? '');

    if (empty($memberId)) {
        jsonResponse(['error' => 'Identificador do colaborador não fornecido.'], 400);
    }

    $closureId = "pay-{$monthKey}-{$memberId}";

    // AÇÃO 1: Registrar pagamento (parcial ou total) acumulativo com histórico
    if ($action === 'record_payment') {
        $amount = round((float)($data['amount'] ?? 0), 2);
        $expectedNetTotal = round((float)($data['expectedNetTotal'] ?? 0), 2);
        $hoursTotal = (float)($data['hoursTotal'] ?? 0);
        $methodLabel = trim($data['paymentMethod'] ?? 'PIX');
        $note = trim($data['note'] ?? '');

        if ($amount <= 0) {
            jsonResponse(['success' => false, 'error' => 'Informe um valor de pagamento maior que zero.'], 422);
        }

        $stmtCur = $db->prepare("SELECT * FROM payout_closures WHERE month_key = ? AND member_id = ? LIMIT 1");
        $stmtCur->execute([$monthKey, $memberId]);
        $curRow = $stmtCur->fetch();

        $payments = [];
        if ($curRow && !empty($curRow['payments_json'])) {
            $decoded = json_decode($curRow['payments_json'], true);
            if (is_array($decoded)) $payments = $decoded;
        } elseif ($curRow && (float)($curRow['paid_amount'] ?? 0) > 0 && ($curRow['status'] ?? '') === 'Pago') {
            $payments[] = [
                'id'       => 'pmt-legacy-' . substr(md5($closureId), 0, 8),
                'amount'   => round((float)$curRow['paid_amount'], 2),
                'method'   => 'PIX',
                'note'     => $curRow['notes'] ?: 'Pagamento anterior registrado',
                'paidAt'   => $curRow['paid_at'] ?: date('Y-m-d H:i:s'),
                'paidBy'   => 'Administrador',
            ];
        }

        $nowSql = date('Y-m-d H:i:s');
        $newPayment = [
            'id'     => 'pmt-' . bin2hex(random_bytes(5)),
            'amount' => $amount,
            'method' => $methodLabel ?: 'PIX',
            'note'   => $note,
            'paidAt' => $nowSql,
            'paidBy' => $user['name'] ?? 'Administrador',
        ];
        $payments[] = $newPayment;

        $totalPaid = 0.0;
        foreach ($payments as $p) {
            $totalPaid += (float)($p['amount'] ?? 0);
        }
        $totalPaid = round($totalPaid, 2);

        // Se o total pago quitou o saldo esperado (margem de 1 centavo), marca como Pago; senão, Parcial
        $isFullSettled = ($expectedNetTotal <= 0) || ($totalPaid >= ($expectedNetTotal - 0.01));
        $newStatus = $isFullSettled ? 'Pago' : 'Parcial';
        $paidAt = $nowSql;
        $clearedAt = $isFullSettled ? $nowSql : null;
        $hoursCleared = $isFullSettled ? $hoursTotal : 0.0;
        $notesMerged = trim($data['notes'] ?? ($curRow['notes'] ?? ''));

        $stmtUp = $db->prepare("
            INSERT INTO payout_closures (id, month_key, member_id, status, paid_at, paid_amount, hours_cleared, cleared_at, notes, payments_json)
            VALUES (:id, :month_key, :member_id, :status, :paid_at, :paid_amount, :hours_cleared, :cleared_at, :notes, :payments_json)
            ON DUPLICATE KEY UPDATE
                status = VALUES(status),
                paid_at = VALUES(paid_at),
                paid_amount = VALUES(paid_amount),
                hours_cleared = VALUES(hours_cleared),
                cleared_at = VALUES(cleared_at),
                notes = VALUES(notes),
                payments_json = VALUES(payments_json)
        ");
        $stmtUp->execute([
            ':id'            => $closureId,
            ':month_key'     => $monthKey,
            ':member_id'     => $memberId,
            ':status'        => $newStatus,
            ':paid_at'       => $paidAt,
            ':paid_amount'   => $totalPaid,
            ':hours_cleared' => $hoursCleared,
            ':cleared_at'    => $clearedAt,
            ':notes'         => $notesMerged,
            ':payments_json' => json_encode($payments, JSON_UNESCAPED_UNICODE),
        ]);

        $kindTxt = $isFullSettled ? 'Pagamento Total (Quitado)' : 'Pagamento Parcial';
        logAudit('PAYOUT_PAYMENT', 'FINANCE', $closureId, "{$kindTxt} de R$ {$amount} via {$methodLabel} para {$memberId} em {$monthKey} (acumulado: R$ {$totalPaid}).", $user['id'], $user['name']);

        $stmtFetch = $db->prepare("SELECT * FROM payout_closures WHERE id = ? LIMIT 1");
        $stmtFetch->execute([$closureId]);
        $savedRow = $stmtFetch->fetch();

        jsonResponse([
            'success' => true,
            'isFullSettled' => $isFullSettled,
            'payment' => $newPayment,
            'closure' => $savedRow ? formatPayoutClosureRow($savedRow) : null,
            'message' => $isFullSettled
                ? "Pagamento de R$ " . number_format($amount, 2, ',', '.') . " registrado — saldo zerado!"
                : "Pagamento parcial de R$ " . number_format($amount, 2, ',', '.') . " registrado! Saldo restante mantido para o colaborador.",
        ]);
    }

    // AÇÃO 2: Estornar/remover um pagamento específico do histórico
    if ($action === 'delete_payment') {
        $paymentId = trim($data['paymentId'] ?? '');
        $expectedNetTotal = round((float)($data['expectedNetTotal'] ?? 0), 2);
        $hoursTotal = (float)($data['hoursTotal'] ?? 0);

        $stmtCur = $db->prepare("SELECT * FROM payout_closures WHERE month_key = ? AND member_id = ? LIMIT 1");
        $stmtCur->execute([$monthKey, $memberId]);
        $curRow = $stmtCur->fetch();
        if (!$curRow) {
            jsonResponse(['success' => false, 'error' => 'Fechamento não encontrado.'], 404);
        }

        $payments = !empty($curRow['payments_json']) ? json_decode($curRow['payments_json'], true) : [];
        if (!is_array($payments)) $payments = [];

        $filtered = array_values(array_filter($payments, fn($p) => ($p['id'] ?? '') !== $paymentId));
        $totalPaid = 0.0;
        foreach ($filtered as $p) {
            $totalPaid += (float)($p['amount'] ?? 0);
        }
        $totalPaid = round($totalPaid, 2);

        if ($totalPaid <= 0) {
            $newStatus = 'Pendente';
            $paidAt = null;
            $clearedAt = null;
            $hoursCleared = 0.0;
        } elseif ($expectedNetTotal > 0 && $totalPaid >= ($expectedNetTotal - 0.01)) {
            $newStatus = 'Pago';
            $paidAt = $curRow['paid_at'] ?: date('Y-m-d H:i:s');
            $clearedAt = $curRow['cleared_at'] ?: date('Y-m-d H:i:s');
            $hoursCleared = $hoursTotal;
        } else {
            $newStatus = 'Parcial';
            $paidAt = $curRow['paid_at'] ?: date('Y-m-d H:i:s');
            $clearedAt = null;
            $hoursCleared = 0.0;
        }

        $stmtUp = $db->prepare("
            UPDATE payout_closures
            SET status = ?, paid_at = ?, paid_amount = ?, hours_cleared = ?, cleared_at = ?, payments_json = ?
            WHERE id = ?
        ");
        $stmtUp->execute([
            $newStatus,
            $paidAt,
            $totalPaid,
            $hoursCleared,
            $clearedAt,
            json_encode($filtered, JSON_UNESCAPED_UNICODE),
            $curRow['id'],
        ]);

        logAudit('PAYOUT_PAYMENT_DELETE', 'FINANCE', $curRow['id'], "Pagamento {$paymentId} estornado para {$memberId} em {$monthKey} (novo acumulado: R$ {$totalPaid}, status: {$newStatus}).", $user['id'], $user['name']);

        $stmtFetch = $db->prepare("SELECT * FROM payout_closures WHERE id = ? LIMIT 1");
        $stmtFetch->execute([$curRow['id']]);
        $savedRow = $stmtFetch->fetch();

        jsonResponse([
            'success' => true,
            'closure' => $savedRow ? formatPayoutClosureRow($savedRow) : null,
            'message' => 'Pagamento estornado com sucesso.',
        ]);
    }

    $status = trim($data['status'] ?? 'Pendente');
    $paidAmount = isset($data['paidAmount']) ? (float)$data['paidAmount'] : 0.00;
    $hoursCleared = isset($data['hoursCleared']) ? (float)$data['hoursCleared'] : 0.0;
    $clearedAt = !empty($data['clearedAt']) ? $data['clearedAt'] : ($status === 'Pago' ? date('Y-m-d H:i:s') : null);
    $notes = trim($data['notes'] ?? '');
    $paymentsJson = null;
    if (isset($data['payments']) && is_array($data['payments'])) {
        $paymentsJson = json_encode($data['payments'], JSON_UNESCAPED_UNICODE);
    } elseif ($status === 'Pendente' && $paidAmount <= 0) {
        $paymentsJson = '[]';
    }

    $paidAt = ($status === 'Pago' || $status === 'Parcial') ? ($data['paidAt'] ?? date('Y-m-d H:i:s')) : null;

    $stmt = $db->prepare("
        INSERT INTO payout_closures (id, month_key, member_id, status, paid_at, paid_amount, hours_cleared, cleared_at, notes, payments_json)
        VALUES (:id, :month_key, :member_id, :status, :paid_at, :paid_amount, :hours_cleared, :cleared_at, :notes, :payments_json)
        ON DUPLICATE KEY UPDATE
            status = VALUES(status),
            paid_at = VALUES(paid_at),
            paid_amount = VALUES(paid_amount),
            hours_cleared = VALUES(hours_cleared),
            cleared_at = VALUES(cleared_at),
            notes = VALUES(notes),
            payments_json = COALESCE(VALUES(payments_json), payments_json)
    ");

    $stmt->execute([
        ':id'            => $closureId,
        ':month_key'     => $monthKey,
        ':member_id'     => $memberId,
        ':status'        => $status,
        ':paid_at'       => $paidAt,
        ':paid_amount'   => $paidAmount,
        ':hours_cleared' => $hoursCleared,
        ':cleared_at'    => $clearedAt,
        ':notes'         => $notes,
        ':payments_json' => $paymentsJson,
    ]);

    logAudit('PAYOUT_CLOSURE', 'FINANCE', $closureId, "Fechamento de diárias de {$memberId} para {$monthKey}: status={$status}, pago={$paidAmount}, horas_zeradas={$hoursCleared}.", $user['id'], $user['name']);

    $stmtFetch = $db->prepare("SELECT * FROM payout_closures WHERE id = ? LIMIT 1");
    $stmtFetch->execute([$closureId]);
    $savedRow = $stmtFetch->fetch();

    jsonResponse([
        'success' => true,
        'closure' => $savedRow ? formatPayoutClosureRow($savedRow) : [
            'id'           => $closureId,
            'monthKey'     => $monthKey,
            'memberId'     => $memberId,
            'status'       => $status,
            'paidAt'       => $paidAt,
            'paidAmount'   => $paidAmount,
            'hoursCleared' => $hoursCleared,
            'clearedAt'    => $clearedAt,
            'notes'        => $notes,
            'payments'     => [],
        ]
    ]);
}

jsonResponse(['error' => 'Método não suportado.'], 405);

