<?php
// ==============================================================================
// GestorMF API - Gestão de Missões e Deslocamentos (com Auditoria & Tempo Real)
// ==============================================================================
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/presence_audit.php';

/**
 * Resolve o perfil de colaborador (tabela members) vinculado ao usuário autenticado.
 */
function resolveMissionMemberForUser($db, $user, $fallbackMemberId = null) {
    $memberId = null;
    $memberName = $user['name'] ?? 'Colaborador';
    try {
        $stmt = $db->prepare("SELECT id, name FROM members WHERE user_id = ? AND active = 1 LIMIT 1");
        $stmt->execute([$user['id']]);
        $row = $stmt->fetch();
        if ($row) {
            return ['id' => $row['id'], 'name' => $row['name']];
        }
        if (!empty($user['name'])) {
            $stmtName = $db->prepare("SELECT id, name FROM members WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) AND active = 1 LIMIT 1");
            $stmtName->execute([$user['name']]);
            $rowName = $stmtName->fetch();
            if ($rowName) {
                return ['id' => $rowName['id'], 'name' => $rowName['name']];
            }
        }
    } catch (Exception $e) {}

    return [
        'id' => !empty($fallbackMemberId) ? trim((string) $fallbackMemberId) : ($user['id'] ?? 'unknown'),
        'name' => $memberName,
    ];
}

$method = $_SERVER['REQUEST_METHOD'];
$db = getDB();

// Garante colunas de schema logo na inicialização
ensureMissionColumnsExist($db);

// Auto-garantia de colunas de pós-produção, histórico e versionamento via migração versionada controlada (DB-01)
function ensureMissionColumnsExist($db)
{
    static $ensured = false;
    if ($ensured)
        return;
    $ensured = true;

    // Auto-garantia imediata da coluna member_notes antes de qualquer operação
    try {
        $chk = $db->query("SHOW COLUMNS FROM missions LIKE 'member_notes'")->fetch();
        if (!$chk) {
            $db->exec("ALTER TABLE missions ADD COLUMN member_notes LONGTEXT NULL AFTER equipment_allocations");
        }
    } catch (Exception $e) {}

    runVersionedMigration($db, 'schema_missions_cols_v4', function ($pdo) {
        $cols = [
            'code' => 'VARCHAR(50) NULL',
            'editor_id' => 'VARCHAR(64) NULL',
            'editor_name' => 'VARCHAR(150) NULL',
            'editor_ids' => 'LONGTEXT NULL',
            'editor_names_display' => 'VARCHAR(255) NULL',
            'delivery_deadline_date' => 'VARCHAR(20) NULL',
            'delivery_deadline_time' => 'VARCHAR(10) NULL',
            'edition_completed_at' => 'VARCHAR(35) NULL',
            'edition_completed_by' => 'VARCHAR(150) NULL',
            'is_overdue' => 'TINYINT(1) DEFAULT 0',
            'edition_delivery_status' => 'VARCHAR(30) NULL',
            'reopen_reason' => 'TEXT NULL',
            'edition_history' => 'LONGTEXT NULL',
            'edition_status' => "VARCHAR(50) DEFAULT 'Pendente'",
            'mission_status' => "VARCHAR(50) DEFAULT 'Agendada'",
            'event_start_time' => 'VARCHAR(10) NULL',
            'event_end_time' => 'VARCHAR(10) NULL',
            'antecedence_minutes' => 'INT DEFAULT 30',
            'suggested_departure_time' => 'VARCHAR(10) NULL',
            'guests' => 'LONGTEXT NULL',
            'server_file_path' => 'VARCHAR(500) NULL',
            'raw_files_path' => 'VARCHAR(500) NULL',
            'is_recurring' => 'TINYINT(1) DEFAULT 0',
            'recurrence_id' => 'VARCHAR(64) NULL',
            'recurrence_rule' => 'VARCHAR(255) NULL',
            'recurrence_days' => 'VARCHAR(100) NULL',
            'is_multi_day' => 'TINYINT(1) DEFAULT 0',
            'end_date' => 'VARCHAR(20) NULL',
            'custom_rates' => 'LONGTEXT NULL',
            'off_hours' => 'DECIMAL(5,1) DEFAULT 0.0',
            'remuneration_type' => "VARCHAR(20) DEFAULT 'off_hours'",
            'member_remuneration_types' => 'LONGTEXT NULL',
            'member_roles' => 'LONGTEXT NULL',
            'equipment_allocations' => 'LONGTEXT NULL',
            'member_notes' => 'LONGTEXT NULL',
            'extra_hours_planned' => 'DECIMAL(6,2) DEFAULT 0.00',
            'extra_hours_approved' => 'DECIMAL(6,2) DEFAULT 0.00',
            'extra_hours_requests' => 'LONGTEXT NULL',
            'editors_delivery' => 'LONGTEXT NULL',
            'editor_tasks' => 'LONGTEXT NULL',
            'created_by' => 'VARCHAR(100) NULL',
            'created_by_name' => 'VARCHAR(150) NULL',
            'version' => 'INT NOT NULL DEFAULT 1'
        ];

        $existingCols = [];
        $stmt = $pdo->query("SHOW COLUMNS FROM missions");
        if ($stmt) {
            while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
                $existingCols[strtolower($row['Field'])] = true;
            }
        }
        foreach ($cols as $colName => $colDef) {
            if (!isset($existingCols[strtolower($colName)])) {
                try {
                    $pdo->exec("ALTER TABLE missions ADD COLUMN {$colName} {$colDef}");
                } catch (Exception $ex) {
                }
            }
        }
        try {
            $pdo->exec("UPDATE missions SET version = 1 WHERE version IS NULL OR version = 0");
        } catch (Exception $ex) {
        }
    });

    runVersionedMigration($db, 'schema_missions_editor_tasks_v1', function ($pdo) {
        try {
            $pdo->exec("ALTER TABLE missions ADD COLUMN editor_tasks LONGTEXT NULL");
        } catch (Exception $ex) {
        }
    });

    runVersionedMigration($db, 'schema_missions_cols_v5_lunch', function ($pdo) {
        $cols = [
            'lunch_break_option' => "VARCHAR(30) DEFAULT 'no_break'",
            'has_lunch_break' => 'TINYINT(1) DEFAULT 0',
            'meal_allowance_option' => "VARCHAR(40) DEFAULT 'none'",
            'meal_allowance_cost' => 'DECIMAL(10,2) DEFAULT 0.00',
            'meal_allowance_notes' => 'TEXT NULL'
        ];
        $existingCols = [];
        $stmt = $pdo->query("SHOW COLUMNS FROM missions");
        if ($stmt) {
            while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
                $existingCols[strtolower($row['Field'])] = true;
            }
        }
        foreach ($cols as $colName => $colDef) {
            if (!isset($existingCols[strtolower($colName)])) {
                try {
                    $pdo->exec("ALTER TABLE missions ADD COLUMN {$colName} {$colDef}");
                } catch (Exception $ex) {}
            }
        }
    });

    runVersionedMigration($db, 'schema_missions_cols_v6_transport', function ($pdo) {
        $cols = [
            'transport_type' => "VARCHAR(40) DEFAULT 'company_vehicle'"
        ];
        $existingCols = [];
        $stmt = $pdo->query("SHOW COLUMNS FROM missions");
        if ($stmt) {
            while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
                $existingCols[strtolower($row['Field'])] = true;
            }
        }
        foreach ($cols as $colName => $colDef) {
            if (!isset($existingCols[strtolower($colName)])) {
                try {
                    $pdo->exec("ALTER TABLE missions ADD COLUMN {$colName} {$colDef}");
                } catch (Exception $ex) {}
            }
        }

        // Auto-cura e higienização para missões onde o colaborador foi levado pelo contratante em viatura própria
        // (ex: TJ Turma Recursal / Rorainópolis, eliminando dedução indevida de bateria e conflito de veículos)
        try {
            $pdo->exec("
                UPDATE missions
                SET transport_type = 'client_vehicle',
                    vehicle_id = NULL,
                    vehicle_name_display = '🤝 Viatura do Contratante',
                    vehicle_allocations = '[]',
                    estimated_fuel_liters = 0,
                    estimated_fuel_cost = 0
                WHERE (
                    code IN ('202611251', '202611301', '202611252', '202611244')
                    OR description LIKE '%RORAINOPOLIS%'
                    OR description LIKE '%SESSÕES TURMA RECURSAL%'
                    OR description LIKE '%SESSÃO TURMA RECURSAL%'
                )
                AND (vehicle_name_display LIKE '%Spark%' OR vehicle_name_display LIKE '%Chev%' OR transport_type = 'company_vehicle' OR transport_type IS NULL)
            ");
        } catch (Exception $ex) {}
    });

    runVersionedMigration($db, 'schema_missions_cols_v7_multiday_schedules', function ($pdo) {
        $cols = [
            'daily_event_start_time' => "VARCHAR(10) NULL",
            'daily_event_end_time' => "VARCHAR(10) NULL",
            'daily_event_schedules' => "LONGTEXT NULL"
        ];
        $existingCols = [];
        $stmt = $pdo->query("SHOW COLUMNS FROM missions");
        if ($stmt) {
            while ($row = $stmt->fetch(PDO::FETCH_ASSOC)) {
                $existingCols[strtolower($row['Field'])] = true;
            }
        }
        foreach ($cols as $colName => $colDef) {
            if (!isset($existingCols[strtolower($colName)])) {
                try {
                    $pdo->exec("ALTER TABLE missions ADD COLUMN {$colName} {$colDef}");
                } catch (Exception $ex) {}
            }
        }

        // Para missões multi-dia em andamento (ex: #202611251 - Rorainópolis), garantir horários diários padrão de atividade se não estiverem definidos
        try {
            $pdo->exec("
                UPDATE missions
                SET 
                    daily_event_start_time = COALESCE(NULLIF(daily_event_start_time, ''), NULLIF(event_start_time, ''), '08:00'),
                    daily_event_end_time = COALESCE(NULLIF(daily_event_end_time, ''), NULLIF(event_end_time, ''), '18:00')
                WHERE (is_multi_day = 1 OR (end_date IS NOT NULL AND end_date != '' AND end_date != date))
                  AND (daily_event_end_time IS NULL OR daily_event_end_time = '')
            ");
        } catch (Exception $e) {}
    });

    runVersionedMigration($db, 'schema_missions_cols_v8_client_vehicle_cleanup', function ($pdo) {
        try {
            $pdo->exec("
                UPDATE missions
                SET driver_id = NULL,
                    driver_name = 'Motorista do Contratante',
                    vehicle_id = NULL,
                    vehicle_name_display = '🤝 Viatura do Contratante',
                    vehicle_allocations = '[]',
                    estimated_fuel_liters = 0,
                    estimated_fuel_cost = 0
                WHERE transport_type = 'client_vehicle'
                   OR code IN ('202611251', '202611301', '202611252', '202611244')
                   OR description LIKE '%RORAINOPOLIS%'
                   OR description LIKE '%SESSÕES TURMA RECURSAL%'
                   OR description LIKE '%SESSÃO TURMA RECURSAL%'
            ");
        } catch (Exception $ex) {}
    });

    // Migração de recálculo retroativo de horas extras de almoço para missões finalizadas e existentes (Regra MegaFilmes)
    runVersionedMigration($db, 'recalc_finalized_missions_lunch_v3', function ($pdo) {
        // 1. Garante que qualquer missão sem opção de almoço definida receba 'no_break' e has_lunch_break = 0
        $pdo->exec("
            UPDATE missions
            SET lunch_break_option = 'no_break',
                has_lunch_break = 0
            WHERE lunch_break_option IS NULL OR lunch_break_option = ''
        ");

        // 2. Recalcula o off_hours das missões considerando o intervalo de almoço contínuo (12h às 14h)
        $stmt = $pdo->query("SELECT id, date, departure_time, arrival_time_estimated, return_time_estimated, event_start_time, event_end_time, is_multi_day, end_date, lunch_break_option, off_hours FROM missions");
        if ($stmt) {
            $missions = $stmt->fetchAll(PDO::FETCH_ASSOC);
            $upStmt = $pdo->prepare("UPDATE missions SET off_hours = ? WHERE id = ?");
            foreach ($missions as $m) {
                $start = $m['event_start_time'] ?: ($m['arrival_time_estimated'] ?: $m['departure_time']);
                $end = $m['event_end_time'] ?: $m['return_time_estimated'];
                if (!$start || !$end || empty($m['date'])) continue;

                $opt = $m['lunch_break_option'] ?? 'no_break';
                $calcOff = calculateMissionOffHoursPHP($m['date'], $start, $m['end_date'] ?: $m['date'], $end, (bool)$m['is_multi_day'], $opt);
                if ($calcOff !== null) {
                    $upStmt->execute([$calcOff, $m['id']]);
                }
            }
        }
    });

    // Migração de regularização da missão 202611251 (Manoel atua estritamente na pós-produção na base, sem diária de viagem)
    runVersionedMigration($db, 'fix_mission_202611251_manoel_editor_only', function ($pdo) {
        $stmt = $pdo->query("SELECT id, team_ids, editor_ids, editor_names_display FROM missions WHERE code = '202611251' OR description LIKE '%ram 8gb%' OR description LIKE '%202611251%'");
        if ($stmt) {
            $missions = $stmt->fetchAll(PDO::FETCH_ASSOC);
            $stmtM = $pdo->query("SELECT id, name FROM members WHERE LOWER(name) LIKE '%manoel%' LIMIT 1");
            $manoel = $stmtM ? $stmtM->fetch(PDO::FETCH_ASSOC) : null;
            $manoelId = $manoel ? (string)$manoel['id'] : null;

            foreach ($missions as $m) {
                $teamIds = !empty($m['team_ids']) ? json_decode($m['team_ids'], true) : [];
                if (!is_array($teamIds)) $teamIds = [];

                $editorIds = !empty($m['editor_ids']) ? json_decode($m['editor_ids'], true) : [];
                if (!is_array($editorIds)) $editorIds = [];

                if ($manoelId) {
                    // Remove da equipe de campo de viagem
                    $teamIds = array_values(array_filter($teamIds, function($id) use ($manoelId) {
                        return (string)$id !== $manoelId;
                    }));
                    // Garante na lista de editores de pós-produção
                    if (!in_array($manoelId, $editorIds)) {
                        $editorIds[] = $manoelId;
                    }
                }

                $editorDisplay = $m['editor_names_display'] ?: ($manoel ? $manoel['name'] : 'Manoel');
                $upStmt = $pdo->prepare("UPDATE missions SET team_ids = ?, editor_ids = ?, editor_names_display = ? WHERE id = ?");
                $upStmt->execute([
                    json_encode($teamIds, JSON_UNESCAPED_UNICODE),
                    json_encode($editorIds, JSON_UNESCAPED_UNICODE),
                    $editorDisplay,
                    $m['id']
                ]);
            }
        }
    });
}

/**
 * Função utilitária no PHP para cálculo de off_hours de evento de acordo com a regra oficial MegaFilmes:
 * - Seg a Sex: 08:00 às 12:00 e 14:00 às 18:00 (Comercial)
 * - 12:00 às 14:00 (Almoço): se contínuo (no_break), vira hora extra!
 * - Sábado: 08:00 às 12:00 (Comercial), após 12h é hora extra
 * - Domingo: 100% hora extra
 */
function calculateMissionOffHoursPHP($startDateStr, $startTime, $endDateStr, $endTime, $isMultiDay = false, $lunchBreakOption = 'no_break')
{
    if (!$startDateStr || !$startTime || !$endTime)
        return 0.0;
    $effEnd = ($isMultiDay && $endDateStr) ? $endDateStr : $startDateStr;
    $startTs = strtotime("{$startDateStr} {$startTime}:00");
    $endTs = strtotime("{$effEnd} {$endTime}:00");
    if ($endTs <= $startTs && $startDateStr === $effEnd) {
        $endTs += 86400; // virou a meia-noite
    }
    if ($endTs <= $startTs)
        return 0.0;

    $offMinutes = 0;
    $isContinuous = ($lunchBreakOption !== 'with_break');
    $cur = $startTs;
    while ($cur < $endTs) {
        $dow = (int) date('w', $cur); // 0 = Domingo, 1 = Segunda ... 6 = Sabado
        $hour = (int) date('G', $cur);
        $min = (int) date('i', $cur);
        $minOfDay = $hour * 60 + $min;

        $isWork = false;
        if ($dow >= 1 && $dow <= 5) {
            if ($minOfDay >= 480 && $minOfDay < 720) {
                $isWork = true;
            } elseif ($minOfDay >= 720 && $minOfDay < 840) {
                // Almoço: se contínuo vira hora extra
                $isWork = false;
            } elseif ($minOfDay >= 840 && $minOfDay < 1080) {
                $isWork = true;
            }
        } elseif ($dow === 6) {
            if ($minOfDay >= 480 && $minOfDay < 720) {
                $isWork = true;
            }
        }

        if (!$isWork) {
            $offMinutes++;
        }
        $cur += 60;
    }
    return round($offMinutes / 60, 1);
}

// ------------------------------------------------------------------------------
// LISTAR MISSÕES (GET) - Exige autenticação de sessão
// ------------------------------------------------------------------------------
if ($method === 'GET') {
    $user = requireAuth();
    $getAction = trim($_GET['action'] ?? '');

    if ($getAction === 'presence_audit') {
        $roleUpper = strtoupper(trim($user['role'] ?? 'USER'));
        if (!in_array($roleUpper, ['ADMIN', 'ADMINISTRADOR'], true)) {
            jsonResponse(['success' => false, 'error' => 'Apenas Administradores podem consultar a auditoria GPS e localização dos colaboradores.'], 403);
        }
        $missionId = trim($_GET['missionId'] ?? '');
        if ($missionId === '') {
            jsonResponse(['success' => false, 'error' => 'ID da missão é obrigatório.'], 400);
        }
        ensureMissionColumnsExist($db);
        $stmtM = $db->prepare("SELECT * FROM missions WHERE id = ? LIMIT 1");
        $stmtM->execute([$missionId]);
        $mRow = $stmtM->fetch();
        if (!$mRow) {
            jsonResponse(['success' => false, 'error' => 'Missão não encontrada.'], 404);
        }
        $audit = buildMissionPresenceAudit($db, $mRow);
        jsonResponse(['success' => true, 'audit' => $audit]);
    }

    if ($getAction === 'mission_expenses') {
        ensureMissionExpensesTable($db);
        $missionId = trim($_GET['missionId'] ?? '');
        $roleUpper = strtoupper(trim($user['role'] ?? 'USER'));
        $isAdminOrMgr = in_array($roleUpper, ['ADMIN', 'MANAGER', 'ADMINISTRADOR', 'GESTOR'], true);

        if ($missionId === '') {
            if (!$isAdminOrMgr) {
                jsonResponse(['success' => false, 'error' => 'ID da missão é obrigatório.'], 400);
            }
            $stmtExp = $db->query("SELECT * FROM mission_expenses ORDER BY created_at DESC LIMIT 300");
            $rows = $stmtExp->fetchAll();
        } else {
            $stmtExp = $db->prepare("SELECT * FROM mission_expenses WHERE mission_id = ? ORDER BY created_at DESC");
            $stmtExp->execute([$missionId]);
            $rows = $stmtExp->fetchAll();
        }

        $expenses = array_map('formatMissionExpenseRow', $rows);
        $totalAmount = 0.0;
        $reimbursePending = 0.0;
        $approvedAmount = 0.0;
        $pendingCount = 0;
        foreach ($expenses as $e) {
            if ($e['status'] !== 'REJECTED') {
                $totalAmount += $e['amount'];
            }
            if ($e['status'] === 'PENDING') {
                $pendingCount++;
            }
            if ($e['status'] === 'APPROVED' || $e['status'] === 'REIMBURSED') {
                $approvedAmount += $e['amount'];
            }
            if ($e['paidBy'] === 'collaborator' && in_array($e['status'], ['PENDING', 'APPROVED'], true)) {
                $reimbursePending += $e['amount'];
            }
        }

        jsonResponse([
            'success' => true,
            'expenses' => $expenses,
            'summary' => [
                'count' => count($expenses),
                'pendingCount' => $pendingCount,
                'totalAmount' => round($totalAmount, 2),
                'approvedAmount' => round($approvedAmount, 2),
                'reimbursePendingAmount' => round($reimbursePending, 2),
            ],
        ]);
    }

    // Auto-finalização e atualização de status em tempo real baseado nos horários da escala (fuso America/Boa_Vista, UTC-4)
    try {
        $bvNowObj = new DateTimeImmutable('now', new DateTimeZone('America/Boa_Vista'));
        $todayDate = $bvNowObj->format('Y-m-d');
        $nowTime = $bvNowObj->format('H:i:s');

        // Condições de pós-produção:
        // Missões com pós-produção (vídeo/edição) exigem validação e aprovação explícita do administrador para serem finalizadas.
        $hasPostProdCond = "edition_status IS NOT NULL AND edition_status != '' AND edition_status NOT IN ('Não se aplica', 'Não se aplica (Mega Print / Instalação)')";
        $noPostProdCond = "(edition_status IS NULL OR edition_status = '' OR edition_status IN ('Não se aplica', 'Não se aplica (Mega Print / Instalação)'))";

        // Expressão de horário e data final efetiva com suporte a virada de meia-noite (ex: saída 21:30 -> término 00:00 / retorno 00:16)
        $endTimeExpr = "COALESCE(NULLIF(return_time_estimated, ''), NULLIF(arrival_time_estimated, ''), NULLIF(event_end_time, ''))";
        $effectiveEndDateExpr = "(CASE WHEN COALESCE(NULLIF(end_date, ''), date) = date AND {$endTimeExpr} IS NOT NULL AND departure_time IS NOT NULL AND departure_time != '' AND {$endTimeExpr} <= departure_time THEN DATE_ADD(date, INTERVAL 1 DAY) ELSE COALESCE(NULLIF(end_date, ''), date) END)";

        // 0. Autocorreção: missões noturnas (virada de meia-noite) cuja saída ainda NÃO ocorreu não podem ficar Finalizadas prematuramente
        $db->exec("
            UPDATE missions
            SET mission_status = 'Agendada', updated_at = NOW()
            WHERE date >= '{$todayDate}'
              AND (date > '{$todayDate}' OR (date = '{$todayDate}' AND departure_time IS NOT NULL AND departure_time != '' AND departure_time > '{$nowTime}'))
              AND {$effectiveEndDateExpr} > '{$todayDate}'
              AND mission_status IN ('Finalizada', 'Finalizado')
        ");

        // 1. Qualquer missão cuja data final efetiva já ficou no passado (anterior a hoje):
        // - Se tem pós-produção e ainda não foi aprovada pela gestão -> vai para 'Pendente'
        $db->exec("
            UPDATE missions
            SET mission_status = 'Pendente', updated_at = NOW()
            WHERE {$effectiveEndDateExpr} < '{$todayDate}'
              AND {$hasPostProdCond}
              AND (edition_history NOT LIKE '%\"type\":\"APPROVED\"%' OR edition_history IS NULL)
              AND mission_status NOT IN ('Pendente', 'Cancelada')
        ");
        // - Se NÃO tem pós-produção -> vai para 'Finalizada' automaticamente
        $db->exec("
            UPDATE missions
            SET mission_status = 'Finalizada', updated_at = NOW()
            WHERE {$effectiveEndDateExpr} < '{$todayDate}'
              AND {$noPostProdCond}
              AND mission_status NOT IN ('Finalizada', 'Finalizado', 'Cancelada')
        ");

        // 2. Missões cuja data final efetiva é hoje e cujo horário previsto de retorno/término já chegou:
        // - Se tem pós-produção e ainda não foi aprovada pela gestão -> vai para 'Pendente'
        $db->exec("
            UPDATE missions
            SET mission_status = 'Pendente', updated_at = NOW()
            WHERE {$effectiveEndDateExpr} = '{$todayDate}'
              AND {$endTimeExpr} IS NOT NULL
              AND {$endTimeExpr} <= '{$nowTime}'
              AND {$hasPostProdCond}
              AND (edition_history NOT LIKE '%\"type\":\"APPROVED\"%' OR edition_history IS NULL)
              AND mission_status NOT IN ('Pendente', 'Cancelada')
        ");
        // - Se NÃO tem pós-produção -> vai para 'Finalizada' automaticamente
        $db->exec("
            UPDATE missions
            SET mission_status = 'Finalizada', updated_at = NOW()
            WHERE {$effectiveEndDateExpr} = '{$todayDate}'
              AND {$endTimeExpr} IS NOT NULL
              AND {$endTimeExpr} <= '{$nowTime}'
              AND {$noPostProdCond}
              AND mission_status NOT IN ('Finalizada', 'Finalizado', 'Cancelada')
        ");

        // 3. Missões em andamento (Em Execução):
        // 3a. Missões iniciadas hoje (inclusive noturnas com virada de meia-noite) cujo horário de saída já chegou e ainda não encerraram:
        $db->exec("
            UPDATE missions
            SET mission_status = 'Em Execução', updated_at = NOW()
            WHERE date = '{$todayDate}'
              AND departure_time <= '{$nowTime}'
              AND (
                  {$effectiveEndDateExpr} > '{$todayDate}'
                  OR {$endTimeExpr} IS NULL
                  OR {$endTimeExpr} > '{$nowTime}'
              )
              AND mission_status IN ('Agendada', 'Finalizada', 'Finalizado')
        ");

        // 3a-extra. Missões noturnas iniciadas ontem que atravessam a meia-noite e ainda não atingiram o retorno hoje:
        $db->exec("
            UPDATE missions
            SET mission_status = 'Em Execução', updated_at = NOW()
            WHERE date < '{$todayDate}'
              AND {$effectiveEndDateExpr} = '{$todayDate}'
              AND {$endTimeExpr} IS NOT NULL
              AND {$endTimeExpr} > '{$nowTime}'
              AND mission_status IN ('Agendada', 'Finalizada', 'Finalizado')
        ");

        // 3b. Missões de múltiplos dias que iniciaram em dias anteriores e continuam ativas hoje:
        // (Restaura e mantém em execução qualquer missão multi-dia ainda não concluída em seu período de validade)
        $db->exec("
            UPDATE missions
            SET mission_status = 'Em Execução', updated_at = NOW()
            WHERE (is_multi_day = 1 OR (end_date IS NOT NULL AND end_date != '' AND end_date > date))
              AND date < '{$todayDate}'
              AND (
                  COALESCE(NULLIF(end_date, ''), date) > '{$todayDate}'
                  OR (
                      COALESCE(NULLIF(end_date, ''), date) = '{$todayDate}'
                      AND (
                          (return_time_estimated IS NOT NULL AND return_time_estimated != '' AND return_time_estimated > '{$nowTime}')
                          OR
                          ((return_time_estimated IS NULL OR return_time_estimated = '') AND (arrival_time_estimated IS NULL OR arrival_time_estimated = '' OR arrival_time_estimated > '{$nowTime}'))
                      )
                  )
              )
              AND mission_status NOT IN ('Cancelada', 'Em Execução')
        ");
    } catch (Exception $e) {
        error_log('[GestorMF Auto-Status Error] ' . $e->getMessage());
    }

    $stmt = $db->query("
        SELECT * FROM missions 
        ORDER BY 
            CASE 
                WHEN mission_status IN ('Em Execução', 'Em Preparo', 'Saiu', 'Em Deslocamento') THEN 1 
                WHEN mission_status = 'Pendente' THEN 2 
                WHEN mission_status = 'Agendada' OR mission_status IS NULL THEN 3 
                WHEN mission_status IN ('Finalizada', 'Finalizado', 'Concluída') THEN 4 
                ELSE 5 
            END ASC, 
            date DESC, 
            departure_time ASC,
            id DESC
    ");
    $rawMissions = $stmt->fetchAll();

    $resolvedUserMember = resolveMissionMemberForUser($db, $user);
    $roleUpperGet = strtoupper(trim($user['role'] ?? 'USER'));
    $canViewPresenceAudit = in_array($roleUpperGet, ['ADMIN', 'ADMINISTRADOR'], true);
    $presenceBatch = ['summaries' => [], 'myPresence' => []];
    try {
        $presenceBatch = getPresenceAuditBatchForMissions($db, $rawMissions, $resolvedUserMember['id'] ?? null, $canViewPresenceAudit);
    } catch (Exception $eAuditBatch) {
        error_log('[GestorMF Presence Batch Error] ' . $eAuditBatch->getMessage());
    }

    // Resumo leve + lista leve (sem imagem) de despesas/gastos imprevistos por missão (evita consultas N+1)
    $expensesBatch = [];
    $missionExpensesLight = [];
    try {
        ensureMissionExpensesTable($db);
        $stmtExpAll = $db->query("
            SELECT id, mission_id, member_id, member_name, category, urgency, amount, paid_by, payment_method, description, status, created_at
            FROM mission_expenses
            ORDER BY created_at DESC
        ");
        while ($er = $stmtExpAll->fetch()) {
            $mid = $er['mission_id'];
            $amt = round((float) ($er['amount'] ?? 0), 2);
            $st = $er['status'] ?? 'PENDING';
            $pb = $er['paid_by'] ?? 'collaborator';

            if (!isset($expensesBatch[$mid])) {
                $expensesBatch[$mid] = [
                    'count' => 0,
                    'pendingCount' => 0,
                    'totalAmount' => 0.0,
                    'reimburseAmount' => 0.0,
                ];
            }
            $expensesBatch[$mid]['count']++;
            if ($st === 'PENDING') $expensesBatch[$mid]['pendingCount']++;
            if ($st !== 'REJECTED') $expensesBatch[$mid]['totalAmount'] = round($expensesBatch[$mid]['totalAmount'] + $amt, 2);
            if ($pb === 'collaborator' && $st === 'APPROVED') {
                $expensesBatch[$mid]['reimburseAmount'] = round($expensesBatch[$mid]['reimburseAmount'] + $amt, 2);
            }

            $missionExpensesLight[$mid][] = [
                'id'            => $er['id'],
                'missionId'     => $mid,
                'memberId'      => $er['member_id'],
                'memberName'    => $er['member_name'] ?? '',
                'category'      => $er['category'] ?? 'outros',
                'urgency'       => $er['urgency'] ?? 'normal',
                'amount'        => $amt,
                'paidBy'        => $pb,
                'paymentMethod' => $er['payment_method'] ?? 'PIX',
                'description'   => $er['description'] ?? '',
                'status'        => $st,
                'createdAt'     => $er['created_at'] ?? null,
            ];
        }
    } catch (Exception $eExpBatch) {
        error_log('[GestorMF Expenses Batch Error] ' . $eExpBatch->getMessage());
    }

    $missions = array_map(function ($m) use ($db, $presenceBatch, $canViewPresenceAudit, $expensesBatch, $missionExpensesLight) {
        $editorsDelivery = !empty($m['editors_delivery']) ? json_decode($m['editors_delivery'], true) : [];
        if (!is_array($editorsDelivery))
            $editorsDelivery = [];

        $isAlreadyFinished = in_array($m['mission_status'] ?? '', ['Finalizada', 'Finalizado', 'Concluída']);
        $edHistory = !empty($m['edition_history']) ? json_decode($m['edition_history'], true) : [];
        if (is_array($edHistory) && !empty($edHistory)) {
            for ($i = count($edHistory) - 1; $i >= 0; $i--) {
                $evType = $edHistory[$i]['type'] ?? '';
                if ($evType === 'REOPENED') {
                    $isAlreadyFinished = false;
                    break;
                }
                if ($evType === 'APPROVED') {
                    $isAlreadyFinished = true;
                    break;
                }
            }
        }

        // Regra universal para qualquer missão com editores designados (único ou múltiplos):
        $assignedEditorIds = !empty($m['editor_ids']) ? json_decode($m['editor_ids'], true) : [];
        if (!is_array($assignedEditorIds))
            $assignedEditorIds = [];
        if (empty($assignedEditorIds) && !empty($m['editor_id'])) {
            $assignedEditorIds = [(string) $m['editor_id']];
        }

        // Sanitização automática de falsos positivos gerados anteriormente por eventos ASSIGNED
        // ("Editor responsável: ... Prazo estipulado: ...") que não correspondem a uma entrega real do editor.
        $wasSanitized = false;
        if (!empty($editorsDelivery) && is_array($editorsDelivery)) {
            foreach ($editorsDelivery as $edKey => $edEntry) {
                if (!is_array($edEntry)) continue;
                $noteStr = trim((string)($edEntry['notes'] ?? ''));
                $pathStr = trim((string)($edEntry['serverFilePath'] ?? ''));
                $isFakeAssignedNote = (
                    stripos($noteStr, 'Editor responsável:') !== false ||
                    stripos($noteStr, 'Prazo estipulado:') !== false ||
                    stripos($noteStr, 'Novo(s) editor(es) atribuído(s):') !== false
                );
                if ($isFakeAssignedNote && $pathStr === '') {
                    // Verifica se existe um evento real de entrega (COMPLETED / PARTIAL_COMPLETED / CONCLUDED) deste editor no histórico
                    $hasRealDeliveryInHist = false;
                    $edNameLower = strtolower(trim((string)($edEntry['editorName'] ?? '')));
                    if (is_array($edHistory)) {
                        foreach ($edHistory as $hEv) {
                            $hType = strtoupper(trim($hEv['type'] ?? ''));
                            if (in_array($hType, ['COMPLETED', 'PARTIAL_COMPLETED', 'CONCLUDED'], true)) {
                                $hUser = strtolower(trim($hEv['user'] ?? ''));
                                $hTitle = strtolower(trim($hEv['title'] ?? ''));
                                if ($edNameLower !== '' && (strpos($hUser, $edNameLower) !== false || strpos($hTitle, $edNameLower) !== false)) {
                                    $hasRealDeliveryInHist = true;
                                    break;
                                }
                            }
                        }
                    }
                    if (!$hasRealDeliveryInHist) {
                        $editorsDelivery[$edKey] = [
                            'editorId' => (string)($edEntry['editorId'] ?? $edKey),
                            'editorName' => $edEntry['editorName'] ?? '',
                            'status' => 'pending',
                            'deliveredAt' => null,
                            'serverFilePath' => null,
                            'notes' => null,
                            'isLate' => false
                        ];
                        $wasSanitized = true;
                    }
                }
            }
        }

        // Auto-recuperação: se houver entregas reais (COMPLETED / PARTIAL_COMPLETED / CONCLUDED) registradas no edition_history que não estejam no editors_delivery
        // (NUNCA sobrescreve se o editor já tiver entrada explícita em editors_delivery, p.ex. 'pending' após reabertura ou sanitização)
        if (is_array($edHistory) && !empty($edHistory) && !empty($assignedEditorIds)) {
            foreach ($edHistory as $hist) {
                if (empty($hist) || !is_array($hist))
                    continue;
                $hType = strtoupper(trim($hist['type'] ?? ''));
                if (!in_array($hType, ['COMPLETED', 'PARTIAL_COMPLETED', 'CONCLUDED'], true))
                    continue;
                $hUser = strtolower(trim($hist['user'] ?? ''));
                $hDesc = strtolower(trim($hist['description'] ?? ''));
                $hTitle = strtolower(trim($hist['title'] ?? ''));
                foreach ($assignedEditorIds as $aId) {
                    $aIdStr = (string) $aId;
                    if (!isset($editorsDelivery[$aIdStr])) {
                        try {
                            $memStmt = $db->prepare("SELECT id, name FROM members WHERE id = ?");
                            $memStmt->execute([$aIdStr]);
                            $memRow = $memStmt->fetch();
                            if ($memRow) {
                                $memName = strtolower(trim($memRow['name']));
                                $firstWord = explode(' ', $memName)[0];
                                if (
                                    ($memName !== '' && (strpos($hUser, $memName) !== false || strpos($hDesc, $memName) !== false || strpos($hTitle, $memName) !== false)) ||
                                    ($firstWord && strlen($firstWord) >= 3 && (strpos($hUser, $firstWord) !== false || strpos($hDesc, $firstWord) !== false || strpos($hTitle, $firstWord) !== false))
                                ) {
                                    $editorsDelivery[$aIdStr] = [
                                        'editorId' => $aIdStr,
                                        'editorName' => $memRow['name'],
                                        'status' => 'delivered',
                                        'deliveredAt' => $hist['timestamp'] ?? date('c'),
                                        'serverFilePath' => $hist['serverFilePath'] ?? $m['server_file_path'] ?? null,
                                        'notes' => $hist['message'] ?? $hist['description'] ?? null,
                                        'isLate' => !empty($hist['isOverdue'])
                                    ];
                                }
                            }
                        } catch (Exception $eH) {
                        }
                    }
                }
            }
        }

        if (!$isAlreadyFinished && !empty($editorsDelivery)) {
            $hasPendingEditor = false;
            $deliveredEditorsCount = 0;
            if (count($assignedEditorIds) >= 1) {
                foreach ($assignedEditorIds as $aId) {
                    $aIdStr = (string) $aId;
                    $deliv = $editorsDelivery[$aIdStr] ?? null;
                    if (!$deliv) {
                        foreach ($editorsDelivery as $item) {
                            if (($item['editorId'] ?? '') === $aIdStr) {
                                $deliv = $item;
                                break;
                            }
                        }
                    }
                    if (empty($deliv) || ($deliv['status'] ?? '') !== 'delivered') {
                        $hasPendingEditor = true;
                    } else {
                        $deliveredEditorsCount++;
                    }
                }
            } else {
                foreach ($editorsDelivery as $edItem) {
                    if (empty($edItem['status']) || $edItem['status'] !== 'delivered') {
                        $hasPendingEditor = true;
                    } else {
                        $deliveredEditorsCount++;
                    }
                }
            }

            if ($hasPendingEditor && (in_array($m['edition_status'], ['Edição Concluída', 'Entregue']) || $wasSanitized)) {
                $nextEdStatus = $deliveredEditorsCount > 0 ? 'Em Edição' : 'Pendente';
                $m['edition_status'] = $nextEdStatus;
                $db->prepare("UPDATE missions SET edition_status = ?, editors_delivery = ? WHERE id = ?")->execute([
                    $nextEdStatus,
                    json_encode($editorsDelivery, JSON_UNESCAPED_UNICODE),
                    $m['id']
                ]);
            } elseif (!$hasPendingEditor && $deliveredEditorsCount > 0 && in_array($m['edition_status'], ['Em Edição', 'Pendente'])) {
                $m['edition_status'] = 'Edição Concluída';
                $db->prepare("UPDATE missions SET edition_status = 'Edição Concluída', editors_delivery = ? WHERE id = ?")->execute([
                    json_encode($editorsDelivery, JSON_UNESCAPED_UNICODE),
                    $m['id']
                ]);
            }
        }

        return [
            'id' => $m['id'],
            'code' => $m['code'],
            'description' => $m['description'],
            'locationName' => $m['location_name'],
            'address' => $m['address'],
            'lat' => $m['lat'] !== null ? (float) $m['lat'] : null,
            'lon' => $m['lon'] !== null ? (float) $m['lon'] : null,
            'date' => $m['date'],
            'departureTime' => $m['departure_time'],
            'arrivalTimeEstimated' => $m['arrival_time_estimated'],
            'returnTimeEstimated' => $m['return_time_estimated'],
            'eventStartTime' => $m['event_start_time'] ?? null,
            'eventEndTime' => $m['event_end_time'] ?? null,
            'antecedenceMinutes' => isset($m['antecedence_minutes']) && $m['antecedence_minutes'] !== null ? (int) $m['antecedence_minutes'] : 30,
            'suggestedDepartureTime' => $m['suggested_departure_time'] ?? null,
            'vehicleId' => $m['vehicle_id'],
            'vehicleNameDisplay' => $m['vehicle_name_display'],
            'vehicleAllocations' => !empty($m['vehicle_allocations']) ? json_decode($m['vehicle_allocations'], true) : [],
            'driverId' => $m['driver_id'],
            'driverName' => $m['driver_name'],
            'teamIds' => !empty($m['team_ids']) ? json_decode($m['team_ids'], true) : [],
            'teamNamesDisplay' => $m['team_names_display'],
            'guests' => !empty($m['guests']) ? json_decode($m['guests'], true) : [],
            'editorId' => $m['editor_id'] ?? null,
            'editorName' => $m['editor_name'] ?? null,
            'editorIds' => !empty($m['editor_ids']) ? json_decode($m['editor_ids'], true) : [],
            'editorNamesDisplay' => $m['editor_names_display'] ?? null,
            'deliveryDeadlineDate' => $m['delivery_deadline_date'] ?? null,
            'deliveryDeadlineTime' => $m['delivery_deadline_time'] ?? null,
            'editionCompletedAt' => $m['edition_completed_at'] ?? null,
            'editionCompletedBy' => $m['edition_completed_by'] ?? null,
            'isOverdue' => !empty($m['is_overdue']),
            'editionDeliveryStatus' => $m['edition_delivery_status'] ?? null,
            'serverFilePath' => $m['server_file_path'] ?? null,
            'rawFilesPath' => $m['raw_files_path'] ?? null,
            'reopenReason' => $m['reopen_reason'] ?? null,
            'editionHistory' => !empty($m['edition_history']) ? json_decode($m['edition_history'], true) : [],
            'editorsDelivery' => !empty($editorsDelivery) ? $editorsDelivery : (!empty($m['editors_delivery']) ? json_decode($m['editors_delivery'], true) : new stdClass()),
            'editorTasks' => !empty($m['editor_tasks']) ? json_decode($m['editor_tasks'], true) : new stdClass(),
            'editionStatus' => $m['edition_status'] ?? 'Pendente',
            'missionStatus' => $m['mission_status'] ?? 'Agendada',
            'isRoundTrip' => (bool) $m['is_round_trip'],
            'distanceKm' => (float) $m['distance_km'],
            'totalDistanceKm' => (float) $m['total_distance_km'],
            'drivingDurationMinutes' => (int) $m['driving_duration_minutes'],
            'roundTripDurationMinutes' => (int) $m['round_trip_duration_minutes'],
            'estimatedFuelLiters' => (float) $m['estimated_fuel_liters'],
            'estimatedFuelCost' => (float) $m['estimated_fuel_cost'],
            'routeCoordinates' => !empty($m['route_coordinates']) ? json_decode($m['route_coordinates'], true) : [],
            'returnCoordinates' => !empty($m['return_coordinates']) ? json_decode($m['return_coordinates'], true) : [],
            'notes' => $m['notes'],
            'isRecurring' => !empty($m['is_recurring']),
            'recurrenceId' => $m['recurrence_id'] ?? null,
            'recurrenceRule' => $m['recurrence_rule'] ?? null,
            'recurrenceDays' => $m['recurrence_days'] ?? null,
            'isMultiDay' => !empty($m['is_multi_day']),
            'endDate' => $m['end_date'] ?? null,
            'dailyEventStartTime' => $m['daily_event_start_time'] ?? ($m['event_start_time'] ?? null),
            'dailyEventEndTime' => $m['daily_event_end_time'] ?? ($m['event_end_time'] ?? null),
            'dailyEventSchedules' => !empty($m['daily_event_schedules']) ? (is_string($m['daily_event_schedules']) ? json_decode($m['daily_event_schedules'], true) : $m['daily_event_schedules']) : null,
            'transportType' => $m['transport_type'] ?? 'company_vehicle',
            'customRates' => !empty($m['custom_rates']) ? json_decode($m['custom_rates'], true) : null,
            'offHours' => isset($m['off_hours']) ? (float) $m['off_hours'] : 0.0,
            'remunerationType' => $m['remuneration_type'] ?? (!empty($m['is_multi_day']) ? 'daily' : 'off_hours'),
            'memberRemunerationTypes' => !empty($m['member_remuneration_types']) ? json_decode($m['member_remuneration_types'], true) : new stdClass(),
            'memberRoles' => !empty($m['member_roles']) ? json_decode($m['member_roles'], true) : new stdClass(),
            'equipmentAllocations' => !empty($m['equipment_allocations']) ? json_decode($m['equipment_allocations'], true) : [],
            'memberNotes' => !empty($m['member_notes']) ? json_decode($m['member_notes'], true) : new stdClass(),
            'extraHoursPlanned' => isset($m['extra_hours_planned']) ? (float) $m['extra_hours_planned'] : 0.0,
            'extraHoursApproved' => isset($m['extra_hours_approved']) ? (float) $m['extra_hours_approved'] : 0.0,
            'extraHoursRequests' => !empty($m['extra_hours_requests']) ? json_decode($m['extra_hours_requests'], true) : [],
            'lunchBreakOption' => $m['lunch_break_option'] ?? ($m['has_lunch_break'] === '0' || $m['has_lunch_break'] === 0 ? 'no_break' : ($m['has_lunch_break'] === '1' || $m['has_lunch_break'] === 1 ? 'with_break' : (stripos($m['code'] ?? '', '202611242') !== false || stripos($m['description'] ?? '', 'tjrr') !== false ? 'no_break' : 'no_break'))),
            'hasLunchBreak' => isset($m['has_lunch_break']) && $m['has_lunch_break'] !== null ? (bool) $m['has_lunch_break'] : ($m['lunch_break_option'] === 'with_break' ? true : false),
            'mealAllowanceOption' => $m['meal_allowance_option'] ?? 'none',
            'mealAllowanceCost' => isset($m['meal_allowance_cost']) ? (float) $m['meal_allowance_cost'] : 0.0,
            'mealAllowanceNotes' => $m['meal_allowance_notes'] ?? null,
            'version' => (int) ($m['version'] ?? 1),
            'presenceRadiusM' => isset($m['presence_radius_m']) && $m['presence_radius_m'] ? (int) $m['presence_radius_m'] : 400,
            'plannedEventEndTime' => $m['planned_event_end_time'] ?? null,
            'plannedReturnTime' => $m['planned_return_time'] ?? null,
            'actualEventEndTime' => $m['actual_event_end_time'] ?? null,
            'actualReturnTime' => $m['actual_return_time'] ?? null,
            'closingSource' => $m['closing_source'] ?? null,
            'closingHomologatedAt' => $m['closing_homologated_at'] ?? null,
            'closingHomologatedBy' => $m['closing_homologated_by'] ?? null,
            'presenceAuditSummary' => $canViewPresenceAudit ? ($presenceBatch['summaries'][$m['id']] ?? null) : null,
            'myPresence' => $presenceBatch['myPresence'][$m['id']] ?? null,
            'expensesSummary' => $expensesBatch[$m['id']] ?? null,
            'missionExpenses' => $missionExpensesLight[$m['id']] ?? [],
            'createdAt' => $m['created_at'],
            'updatedAt' => $m['updated_at'],
            'createdBy' => $m['created_by'] ?? null,
            'createdByName' => $m['created_by_name'] ?? null
        ];
    }, $rawMissions);

    jsonResponse(['success' => true, 'missions' => $missions]);
}

// ==============================================================================
// FUNÇÕES AUXILIARES DE CONFLITOS DE ESCALA (RODADA 2 - ROBUSTA E ATÔMICA)
// ==============================================================================
function getMissionTimeRangeTs($date, $depTime, $retTime, $endDate = null)
{
    $dateStr = !empty($date) ? trim($date) : date('Y-m-d');
    $depTimeStr = !empty($depTime) ? trim($depTime) : '08:00';
    $depTs = strtotime("{$dateStr} {$depTimeStr}");
    if (!$depTs)
        $depTs = strtotime("{$dateStr} 08:00:00");

    $retDateStr = !empty($endDate) ? trim($endDate) : $dateStr;
    if (!empty($retTime)) {
        $retTimeStr = trim($retTime);
        $retTs = strtotime("{$retDateStr} {$retTimeStr}");
        if ($retTs <= $depTs) {
            $retTs = strtotime("{$retDateStr} {$retTimeStr}") + 86400; // Atravessa a meia-noite (dia seguinte)
        }
    } else {
        $retTs = strtotime("{$retDateStr} 23:59:59"); // Fim do dia final previsto
    }
    return [$depTs, $retTs];
}

function checkRosterConflicts($db, $targetMissionId, $data)
{
    $date = $data['date'] ?? date('Y-m-d');
    $endDate = !empty($data['endDate']) ? $data['endDate'] : $date;
    $depTime = $data['departureTime'] ?? '08:00';
    $retTime = $data['returnTimeEstimated'] ?? $data['arrivalTimeEstimated'] ?? null;
    list($depTs, $retTs) = getMissionTimeRangeTs($date, $depTime, $retTime, $endDate);

    // Coleta todos os veículos da missão
    $vehicles = [];
    if (!empty($data['vehicleAllocations']) && is_array($data['vehicleAllocations'])) {
        foreach ($data['vehicleAllocations'] as $alloc) {
            if (!empty($alloc['vehicleId']))
                $vehicles[] = $alloc['vehicleId'];
        }
    }
    if (!empty($data['vehicleId']))
        $vehicles[] = $data['vehicleId'];
    $vehicles = array_unique(array_filter($vehicles));

    // Coleta todos os condutores da missão
    $drivers = [];
    if (!empty($data['vehicleAllocations']) && is_array($data['vehicleAllocations'])) {
        foreach ($data['vehicleAllocations'] as $alloc) {
            if (!empty($alloc['driverId']))
                $drivers[] = $alloc['driverId'];
        }
    }
    if (!empty($data['driverId']))
        $drivers[] = $data['driverId'];
    $drivers = array_unique(array_filter($drivers));

    // Coleta equipe escalada
    $team = !empty($data['teamIds']) && is_array($data['teamIds']) ? $data['teamIds'] : [];
    $team = array_unique(array_filter($team));

    if (empty($vehicles) && empty($drivers) && empty($team)) {
        return null;
    }

    $minDate = date('Y-m-d', $depTs - 86400);
    $maxDate = date('Y-m-d', $retTs + 86400);

    $stmtOther = $db->prepare("
        SELECT id, code, description, date, end_date, departure_time, return_time_estimated, arrival_time_estimated,
               vehicle_id, vehicle_name_display, vehicle_allocations,
               driver_id, driver_name, team_ids, team_names_display
        FROM missions
        WHERE id != ?
          AND mission_status NOT IN ('Finalizada', 'Cancelada', 'Pendente')
          AND date <= ?
          AND COALESCE(NULLIF(end_date, ''), date) >= ?
        FOR UPDATE
    ");
    $stmtOther->execute([$targetMissionId, $maxDate, $minDate]);
    $otherMissions = $stmtOther->fetchAll();

    foreach ($otherMissions as $other) {
        $oDate = $other['date'] ?? $date;
        $oEndDate = $other['end_date'] ?? null;
        $oDepTime = $other['departure_time'] ?? '08:00';
        $oRetTime = $other['return_time_estimated'] ?: ($other['arrival_time_estimated'] ?: null);
        list($oDepTs, $oRetTs) = getMissionTimeRangeTs($oDate, $oDepTime, $oRetTime, $oEndDate);

        // Verifica sobreposição temporal exata: max(A, C) < min(B, D)
        $overlap = max($depTs, $oDepTs) < min($retTs, $oRetTs);
        if (!$overlap)
            continue;

        $otherTimeRange = ($other['departure_time'] ?: '??') . ' às ' . ($oRetTime ?: '??');
        $otherTitle = !empty($other['code']) ? "#{$other['code']} - {$other['description']}" : $other['description'];

        // 1. Checa conflito de viatura
        $otherVehicles = [];
        if (!empty($other['vehicle_allocations'])) {
            $otherAlloc = json_decode($other['vehicle_allocations'], true);
            if (is_array($otherAlloc)) {
                foreach ($otherAlloc as $oa) {
                    if (!empty($oa['vehicleId']))
                        $otherVehicles[] = $oa['vehicleId'];
                }
            }
        }
        if (!empty($other['vehicle_id']))
            $otherVehicles[] = $other['vehicle_id'];

        foreach ($vehicles as $vId) {
            if (in_array($vId, $otherVehicles)) {
                $vehName = $data['vehicleNameDisplay'] ?? 'selecionada';
                return [
                    'type' => 'VEHICLE',
                    'message' => "A viatura '{$vehName}' já está escalada na missão '{$otherTitle}' no mesmo horário ({$otherTimeRange})."
                ];
            }
        }

        // 2. Checa conflito de condutor
        $otherDrivers = [];
        if (!empty($other['vehicle_allocations'])) {
            $otherAlloc = json_decode($other['vehicle_allocations'], true);
            if (is_array($otherAlloc)) {
                foreach ($otherAlloc as $oa) {
                    if (!empty($oa['driverId']))
                        $otherDrivers[] = $oa['driverId'];
                }
            }
        }
        if (!empty($other['driver_id']))
            $otherDrivers[] = $other['driver_id'];

        foreach ($drivers as $dId) {
            if (in_array($dId, $otherDrivers)) {
                $driverName = $data['driverName'] ?? 'selecionado';
                return [
                    'type' => 'DRIVER',
                    'message' => "O condutor '{$driverName}' já está escalado na missão '{$otherTitle}' no mesmo horário ({$otherTimeRange})."
                ];
            }
        }

        // 3. Checa conflito de equipe de campo
        $otherTeam = !empty($other['team_ids']) ? json_decode($other['team_ids'], true) : [];
        if (is_array($otherTeam)) {
            foreach ($team as $mId) {
                if (in_array($mId, $otherTeam)) {
                    return [
                        'type' => 'TEAM_MEMBER',
                        'message' => "Um ou mais colaboradores escalados já fazem parte da missão '{$otherTitle}' no mesmo horário ({$otherTimeRange})."
                    ];
                }
            }
        }
    }

    return null;
}

// ------------------------------------------------------------------------------
// SALVAR OU ATUALIZAR MISSÃO (POST / PUT)
// ------------------------------------------------------------------------------
$action = $_GET['action'] ?? '';

// ==============================================================================
// DESPESAS & GASTOS IMPREVISTOS EM MISSÃO (COMBUSTÍVEL, ALIMENTAÇÃO, SAÚDE, ETC.)
// ==============================================================================
function ensureMissionExpensesTable($db)
{
    runVersionedMigration($db, 'schema_mission_expenses_v1', function ($pdo) {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS mission_expenses (
                id VARCHAR(64) PRIMARY KEY,
                mission_id VARCHAR(64) NOT NULL,
                member_id VARCHAR(64) NOT NULL,
                member_name VARCHAR(191) NOT NULL DEFAULT '',
                category VARCHAR(48) NOT NULL DEFAULT 'outros',
                amount DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
                paid_by VARCHAR(32) NOT NULL DEFAULT 'collaborator',
                payment_method VARCHAR(32) NOT NULL DEFAULT 'PIX',
                description TEXT NULL,
                receipt_image LONGTEXT NULL,
                gps_lat DECIMAL(10, 7) NULL,
                gps_lon DECIMAL(10, 7) NULL,
                status VARCHAR(24) NOT NULL DEFAULT 'PENDING',
                reviewed_by VARCHAR(120) NULL,
                reviewed_at DATETIME NULL,
                review_note TEXT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_me_mission (mission_id),
                INDEX idx_me_member (member_id),
                INDEX idx_me_status (status)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");
    });

    runVersionedMigration($db, 'schema_mission_expenses_v2_urgency', function ($pdo) {
        try {
            $pdo->exec("ALTER TABLE mission_expenses ADD COLUMN urgency VARCHAR(16) NOT NULL DEFAULT 'normal' AFTER category");
        } catch (Exception $e) {}
    });
}

function formatMissionExpenseRow($r)
{
    return [
        'id'            => $r['id'],
        'missionId'     => $r['mission_id'],
        'memberId'      => $r['member_id'],
        'memberName'    => $r['member_name'] ?? '',
        'category'      => $r['category'] ?? 'outros',
        'urgency'       => $r['urgency'] ?? 'normal',
        'amount'        => round((float) ($r['amount'] ?? 0), 2),
        'paidBy'        => $r['paid_by'] ?? 'collaborator',
        'paymentMethod' => $r['payment_method'] ?? 'PIX',
        'description'   => $r['description'] ?? '',
        'receiptImage'  => $r['receipt_image'] ?? null,
        'gpsLat'        => isset($r['gps_lat']) && $r['gps_lat'] !== null ? (float) $r['gps_lat'] : null,
        'gpsLon'        => isset($r['gps_lon']) && $r['gps_lon'] !== null ? (float) $r['gps_lon'] : null,
        'status'        => $r['status'] ?? 'PENDING',
        'reviewedBy'    => $r['reviewed_by'] ?? null,
        'reviewedAt'    => $r['reviewed_at'] ?? null,
        'reviewNote'    => $r['review_note'] ?? null,
        'createdAt'     => $r['created_at'] ?? null,
    ];
}

// REGISTRAR GASTO / DESPESA IMPREVISTA NA MISSÃO (QUALQUER INTEGRANTE DA MISSÃO OU ADMIN/GESTOR)
if ($method === 'POST' && $action === 'add_mission_expense') {
    $user = requireAuth();
    $data = getJsonInput();
    $missionId = trim($data['missionId'] ?? '');
    $category = trim($data['category'] ?? 'outros');
    $urgency = in_array(strtolower(trim($data['urgency'] ?? 'normal')), ['urgent', 'normal'], true)
        ? strtolower(trim($data['urgency'] ?? 'normal'))
        : 'normal';
    $amount = round((float) ($data['amount'] ?? 0), 2);
    $paidBy = in_array($data['paidBy'] ?? '', ['collaborator', 'company_card'], true) ? $data['paidBy'] : 'collaborator';
    $paymentMethod = trim($data['paymentMethod'] ?? 'PIX');
    $description = trim($data['description'] ?? '');
    $receiptImage = !empty($data['receiptImage']) ? (string) $data['receiptImage'] : null;
    $gpsLat = isset($data['gpsLat']) && is_numeric($data['gpsLat']) ? (float) $data['gpsLat'] : null;
    $gpsLon = isset($data['gpsLon']) && is_numeric($data['gpsLon']) ? (float) $data['gpsLon'] : null;

    if ($missionId === '') {
        jsonResponse(['success' => false, 'error' => 'ID da missão é obrigatório.'], 400);
    }
    if ($amount <= 0) {
        jsonResponse(['success' => false, 'error' => 'Informe um valor de despesa maior que zero.'], 422);
    }
    if ($receiptImage !== null && strlen($receiptImage) > 2500000) {
        jsonResponse(['success' => false, 'error' => 'Imagem do comprovante muito grande (limite ~1.8MB).'], 422);
    }

    ensureMissionColumnsExist($db);
    ensureMissionExpensesTable($db);

    $stmtM = $db->prepare("SELECT * FROM missions WHERE id = ? LIMIT 1");
    $stmtM->execute([$missionId]);
    $mRow = $stmtM->fetch();
    if (!$mRow) {
        jsonResponse(['success' => false, 'error' => 'Missão não encontrada.'], 404);
    }

    $memberInfo = resolveMissionMemberForUser($db, $user, $data['memberId'] ?? null);
    $roleUpper = strtoupper(trim($user['role'] ?? 'USER'));
    $isStrictAdmin = in_array($roleUpper, ['ADMIN', 'ADMINISTRADOR'], true);
    $isAdminOrMgr = in_array($roleUpper, ['ADMIN', 'MANAGER', 'ADMINISTRADOR', 'GESTOR'], true);

    if (!$isAdminOrMgr) {
        $participants = extractMissionParticipantIds($mRow);
        if (!empty($participants) && !in_array((string) $memberInfo['id'], $participants, true)) {
            jsonResponse(['success' => false, 'error' => 'Apenas colaboradores escalados nesta missão podem registrar despesas nela.'], 403);
        }
    }

    $expId = 'mexp-' . bin2hex(random_bytes(6));
    // Regra de Urgência:
    // - Se for Admin, ou se for marcada como URGENTE (emergência imediata em campo): entra já APROVADA e dispara alerta URGENTE para auditoria.
    // - Se for NÃO URGENTE por colaborador/gestor: fica PENDENTE e envia notificação para o Administrador aprovar antes de somar no reembolso.
    $isAutoApproved = $isStrictAdmin || ($urgency === 'urgent');
    $initialStatus = $isAutoApproved ? 'APPROVED' : 'PENDING';
    $reviewedBy = $isStrictAdmin ? ($user['name'] ?? 'Administrador') : ($urgency === 'urgent' ? 'Aprovação Emergencial (Urgente)' : null);
    $reviewedAt = $isAutoApproved ? date('Y-m-d H:i:s') : null;

    $stmtIns = $db->prepare("
        INSERT INTO mission_expenses (
            id, mission_id, member_id, member_name, category, urgency, amount, paid_by, payment_method,
            description, receipt_image, gps_lat, gps_lon, status, reviewed_by, reviewed_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ");
    $stmtIns->execute([
        $expId,
        $missionId,
        $memberInfo['id'],
        $memberInfo['name'],
        $category,
        $urgency,
        $amount,
        $paidBy,
        $paymentMethod ?: 'PIX',
        $description,
        $receiptImage,
        $gpsLat,
        $gpsLon,
        $initialStatus,
        $reviewedBy,
        $reviewedAt,
    ]);

    $catLabels = [
        'combustivel' => 'Combustível Extra',
        'alimentacao' => 'Alimentação / Lanche',
        'medicamentos' => 'Medicamentos / Saúde',
        'manutencao' => 'Manutenção / Borracharia',
        'pedagio_estacionamento' => 'Estacionamento / Pedágio',
        'hospedagem' => 'Hospedagem / Pernoite',
        'materiais' => 'Materiais / Cabos / Pilhas',
        'outros' => 'Imprevisto / Outros',
    ];
    $catName = $catLabels[$category] ?? ucfirst($category);
    $amountFmt = 'R$ ' . number_format($amount, 2, ',', '.');
    $paidByLabel = $paidBy === 'collaborator' ? 'Reembolsar colaborador' : 'Verba/Cartão da empresa';
    $mCodeLabel = !empty($mRow['code']) ? "#{$mRow['code']}" : "#{$missionId}";

    if (!$isStrictAdmin) {
        if ($urgency === 'urgent') {
            notifyAdminsAndManagersSystemMessage(
                $db,
                $user,
                "🚨 Despesa URGENTE em Campo: {$amountFmt} ({$mCodeLabel})",
                "{$memberInfo['name']} registrou gasto URGENTE de {$catName} ({$amountFmt} — {$paidByLabel}) na missão '{$mRow['description']}'. " . ($description ?: 'Sem observações.'),
                'URGENT',
                'Despesas de Campo'
            );
        } else {
            notifyAdminsAndManagersSystemMessage(
                $db,
                $user,
                "🧾 Aprovação de Despesa (Não Urgente): {$amountFmt} ({$mCodeLabel})",
                "{$memberInfo['name']} solicitou aprovação de despesa de {$catName} ({$amountFmt} — {$paidByLabel}) na missão '{$mRow['description']}'. Acesse a ficha da missão para aprovar ou recusar. " . ($description ? "Obs: {$description}" : ''),
                'NORMAL',
                'Aprovação de Despesas'
            );
        }
    }

    $urgLog = $urgency === 'urgent' ? 'URGENTE' : 'NÃO URGENTE (aguardando aprovação)';
    logAudit('MISSION_EXPENSE_ADD', 'MISSIONS', $missionId, "{$memberInfo['name']} lançou despesa [{$urgLog}] de {$catName}: {$amountFmt} ({$paidByLabel}).", $user['id'], $user['name']);
    bumpSyncVersion("mission_{$missionId}");

    $stmtGet = $db->prepare("SELECT * FROM mission_expenses WHERE id = ? LIMIT 1");
    $stmtGet->execute([$expId]);
    $saved = $stmtGet->fetch();

    jsonResponse([
        'success' => true,
        'expense' => $saved ? formatMissionExpenseRow($saved) : null,
        'message' => $initialStatus === 'PENDING'
            ? "Despesa de {$amountFmt} ({$catName}) enviada para aprovação do Administrador!"
            : "Despesa urgente de {$amountFmt} ({$catName}) registrada com sucesso!",
    ]);
}

// APROVAR, MARCAR REEMBOLSADO OU RECUSAR DESPESA DE CAMPO (ADMIN / GESTOR)
if ($method === 'POST' && $action === 'review_mission_expense') {
    $user = requireAuth(['ADMIN', 'MANAGER']);
    $data = getJsonInput();
    $expenseId = trim($data['expenseId'] ?? '');
    $newStatus = strtoupper(trim($data['status'] ?? 'APPROVED'));
    $reviewNote = trim($data['reviewNote'] ?? '');

    if ($expenseId === '' || !in_array($newStatus, ['APPROVED', 'REIMBURSED', 'REJECTED', 'PENDING'], true)) {
        jsonResponse(['success' => false, 'error' => 'Parâmetros inválidos para revisão da despesa.'], 400);
    }

    ensureMissionExpensesTable($db);
    $stmtCur = $db->prepare("SELECT * FROM mission_expenses WHERE id = ? LIMIT 1");
    $stmtCur->execute([$expenseId]);
    $cur = $stmtCur->fetch();
    if (!$cur) {
        jsonResponse(['success' => false, 'error' => 'Despesa não encontrada.'], 404);
    }

    $stmtUp = $db->prepare("
        UPDATE mission_expenses
        SET status = ?, reviewed_by = ?, reviewed_at = ?, review_note = ?
        WHERE id = ?
    ");
    $stmtUp->execute([$newStatus, $user['name'] ?? 'Administrador', date('Y-m-d H:i:s'), $reviewNote, $expenseId]);

    logAudit('MISSION_EXPENSE_REVIEW', 'MISSIONS', $cur['mission_id'], "{$user['name']} alterou despesa {$expenseId} (R$ {$cur['amount']}) para {$newStatus}.", $user['id'], $user['name']);
    bumpSyncVersion("mission_{$cur['mission_id']}");

    $stmtGet = $db->prepare("SELECT * FROM mission_expenses WHERE id = ? LIMIT 1");
    $stmtGet->execute([$expenseId]);
    $updated = $stmtGet->fetch();

    jsonResponse([
        'success' => true,
        'expense' => $updated ? formatMissionExpenseRow($updated) : null,
        'message' => 'Status da despesa atualizado com sucesso!',
    ]);
}

// EXCLUIR DESPESA DE CAMPO (DONO SE PENDENTE, OU ADMIN/GESTOR)
if ($method === 'POST' && $action === 'delete_mission_expense') {
    $user = requireAuth();
    $data = getJsonInput();
    $expenseId = trim($data['expenseId'] ?? '');

    if ($expenseId === '') {
        jsonResponse(['success' => false, 'error' => 'ID da despesa é obrigatório.'], 400);
    }

    ensureMissionExpensesTable($db);
    $stmtCur = $db->prepare("SELECT * FROM mission_expenses WHERE id = ? LIMIT 1");
    $stmtCur->execute([$expenseId]);
    $cur = $stmtCur->fetch();
    if (!$cur) {
        jsonResponse(['success' => false, 'error' => 'Despesa não encontrada.'], 404);
    }

    $roleUpper = strtoupper(trim($user['role'] ?? 'USER'));
    $isAdminOrMgr = in_array($roleUpper, ['ADMIN', 'MANAGER', 'ADMINISTRADOR', 'GESTOR'], true);
    $memberInfo = resolveMissionMemberForUser($db, $user);

    if (!$isAdminOrMgr) {
        if ((string) $cur['member_id'] !== (string) $memberInfo['id'] || ($cur['status'] ?? '') === 'REIMBURSED') {
            jsonResponse(['success' => false, 'error' => 'Você só pode excluir despesas lançadas por você que ainda não foram reembolsadas.'], 403);
        }
    }

    $db->prepare("DELETE FROM mission_expenses WHERE id = ?")->execute([$expenseId]);
    logAudit('MISSION_EXPENSE_DELETE', 'MISSIONS', $cur['mission_id'], "{$user['name']} excluiu despesa {$expenseId} (R$ {$cur['amount']}).", $user['id'], $user['name']);
    bumpSyncVersion("mission_{$cur['mission_id']}");

    jsonResponse(['success' => true, 'message' => 'Despesa removida com sucesso.']);
}

// CHECK-IN / CHECK-OUT MANUAL NO LOCAL COM CAPTURA GPS OBRIGATÓRIA
if ($method === 'POST' && $action === 'checkpoint') {
    $user = requireAuth();
    $data = getJsonInput();
    $missionId = trim($data['missionId'] ?? '');
    $type = strtolower(trim($data['type'] ?? ''));

    if (empty($missionId) || !in_array($type, ['checkin', 'checkout'], true)) {
        jsonResponse(['success' => false, 'error' => 'Missão e tipo de ponto (checkin/checkout) são obrigatórios.'], 400);
    }

    $lat = isset($data['lat']) && is_numeric($data['lat']) ? (float) $data['lat'] : null;
    $lon = isset($data['lon']) && is_numeric($data['lon']) ? (float) $data['lon'] : null;
    if ($lat === null || $lon === null || $lat < -90 || $lat > 90 || $lon < -180 || $lon > 180) {
        jsonResponse(['success' => false, 'error' => 'Captura de localização GPS válida é obrigatória para registrar check-in/check-out.'], 422);
    }

    ensureMissionColumnsExist($db);
    $stmt = $db->prepare("SELECT * FROM missions WHERE id = ? LIMIT 1");
    $stmt->execute([$missionId]);
    $mRow = $stmt->fetch();
    if (!$mRow) {
        jsonResponse(['success' => false, 'error' => 'Missão não encontrada.'], 404);
    }

    $memberInfo = resolveMissionMemberForUser($db, $user, $data['memberId'] ?? null);
    $cpResult = recordMissionCheckpoint($db, $memberInfo['id'], $memberInfo['name'], $mRow, $type, $lat, $lon);

    $actionLabel = $type === 'checkin' ? 'CHECKIN' : 'CHECKOUT';
    $distDesc = $cpResult['distanceSiteM'] !== null ? " (distância do local: {$cpResult['distanceSiteM']}m)" : '';
    logAudit("MISSION_{$actionLabel}_GPS", 'MISSIONS', $missionId, "{$memberInfo['name']} registrou {$type} com GPS às {$cpResult['recordedTime']}{$distDesc}.", $user['id'], $user['name']);
    bumpSyncVersion("mission_{$missionId}");

    jsonResponse([
        'success' => true,
        'checkpoint' => $cpResult,
        'message' => ($type === 'checkin' ? 'Check-in registrado' : 'Check-out registrado') . " às {$cpResult['recordedTime']}{$distDesc}."
    ]);
}

// AJUSTAR RAIO DA CERCA VIRTUAL GPS (GEOFENCE) DE UMA MISSÃO (EXCLUSIVO ADMIN)
if ($method === 'POST' && $action === 'update_presence_radius') {
    $user = requireAuth(['ADMIN']);
    $data = getJsonInput();
    $missionId = trim($data['missionId'] ?? '');
    $radiusM = max(150, min(2000, (int) ($data['radiusM'] ?? 400)));

    if (empty($missionId)) {
        jsonResponse(['success' => false, 'error' => 'ID da missão é obrigatório.'], 400);
    }

    ensureMissionColumnsExist($db);
    ensureMissionPresenceAuditTable($db);
    $stmtUp = $db->prepare("UPDATE missions SET presence_radius_m = ?, version = version + 1 WHERE id = ?");
    $stmtUp->execute([$radiusM, $missionId]);

    $stmtM = $db->prepare("SELECT * FROM missions WHERE id = ? LIMIT 1");
    $stmtM->execute([$missionId]);
    $mRow = $stmtM->fetch();
    $audit = $mRow ? buildMissionPresenceAudit($db, $mRow) : null;

    bumpSyncVersion("mission_{$missionId}");
    jsonResponse(['success' => true, 'radiusM' => $radiusM, 'audit' => $audit]);
}

// HOMOLOGAR HORÁRIO REAL DE ENCERRAMENTO DA MISSÃO (OPÇÃO A: SAÍDA DO EVENTO + DESLOCAMENTO DE VOLTA - EXCLUSIVO ADMIN)
if ($method === 'POST' && $action === 'homologate_end_time') {
    $user = requireAuth(['ADMIN']);
    $data = getJsonInput();
    $missionId = trim($data['missionId'] ?? '');
    $source = trim($data['source'] ?? 'gps_geofence');
    $notes = trim($data['notes'] ?? '');

    if (empty($missionId)) {
        jsonResponse(['success' => false, 'error' => 'ID da missão é obrigatório.'], 400);
    }

    ensureMissionColumnsExist($db);
    ensureMissionPresenceAuditTable($db);
    $stmtM = $db->prepare("SELECT * FROM missions WHERE id = ? LIMIT 1");
    $stmtM->execute([$missionId]);
    $mRow = $stmtM->fetch();
    if (!$mRow) {
        jsonResponse(['success' => false, 'error' => 'Missão não encontrada.'], 404);
    }

    $audit = buildMissionPresenceAudit($db, $mRow);
    $actualEventEnd = trim((string) ($data['actualEventEndTime'] ?? ($audit['estimatedEventEndTime'] ?? '')));
    if (!preg_match('/^\d{2}:\d{2}$/', $actualEventEnd)) {
        jsonResponse(['success' => false, 'error' => 'Horário real de saída do evento inválido (use HH:MM).'], 422);
    }

    $oneWayMin = !empty($mRow['driving_duration_minutes'])
        ? max(0, (int) $mRow['driving_duration_minutes'])
        : (!empty($mRow['round_trip_duration_minutes']) ? max(0, (int) round(((int) $mRow['round_trip_duration_minutes']) / 2)) : 0);

    [$eh, $em] = array_map('intval', explode(':', $actualEventEnd));
    $totalRetMin = ($eh * 60 + $em + $oneWayMin) % 1440;
    $actualReturnTime = sprintf('%02d:%02d', intdiv($totalRetMin, 60), $totalRetMin % 60);
    $nowBv = presenceNowBv(0);

    $origEventEnd = !empty($mRow['planned_event_end_time'])
        ? $mRow['planned_event_end_time']
        : ($audit['plannedEventEndTime'] ?? ($mRow['event_end_time'] ?? null));
    $origReturn = !empty($mRow['planned_return_time'])
        ? $mRow['planned_return_time']
        : ($audit['plannedReturnTime'] ?? ($mRow['return_time_estimated'] ?? null));

    $stmtUp = $db->prepare("
        UPDATE missions
        SET planned_event_end_time = COALESCE(planned_event_end_time, ?),
            planned_return_time = COALESCE(planned_return_time, ?),
            actual_event_end_time = ?,
            actual_return_time = ?,
            closing_source = ?,
            closing_homologated_at = ?,
            closing_homologated_by = ?,
            event_end_time = ?,
            return_time_estimated = ?,
            version = version + 1,
            updated_at = NOW()
        WHERE id = ?
    ");
    $stmtUp->execute([
        $origEventEnd,
        $origReturn,
        $actualEventEnd,
        $actualReturnTime,
        $source,
        $nowBv,
        $user['name'],
        $actualEventEnd,
        $actualReturnTime,
        $missionId,
    ]);

    $noteSuffix = $notes !== '' ? " | Obs: {$notes}" : '';
    logAudit(
        'MISSION_HOMOLOGATE_END_TIME',
        'MISSIONS',
        $missionId,
        "{$user['name']} homologou encerramento real da missão: saída do evento às {$actualEventEnd} + {$oneWayMin} min de retorno = {$actualReturnTime} (fonte: {$source}){$noteSuffix}.",
        $user['id'],
        $user['name']
    );

    $stmtM2 = $db->prepare("SELECT * FROM missions WHERE id = ? LIMIT 1");
    $stmtM2->execute([$missionId]);
    $mRowUpdated = $stmtM2->fetch();
    $updatedAudit = $mRowUpdated ? buildMissionPresenceAudit($db, $mRowUpdated) : $audit;

    bumpSyncVersion("mission_{$missionId}");
    jsonResponse([
        'success' => true,
        'actualEventEndTime' => $actualEventEnd,
        'actualReturnTime' => $actualReturnTime,
        'oneWayTravelMinutes' => $oneWayMin,
        'audit' => $updatedAudit,
        'message' => "Encerramento real homologado: saída do local às {$actualEventEnd} (+{$oneWayMin} min deslocamento = retorno {$actualReturnTime}).",
    ]);
}

// SOLICITAR HORAS EXTRAS ADICIONAIS (+1h, +2h) PELO COLABORADOR EM CAMPO
if ($method === 'POST' && $action === 'request_extra_hours') {
    $user = requireAuth();
    $data = getJsonInput();
    $missionId = trim($data['missionId'] ?? '');
    $hours = max(0.25, (float) ($data['hoursRequested'] ?? 1.0));
    $totalExtHours = isset($data['totalExtensionHours']) && $data['totalExtensionHours'] !== null
        ? max($hours, (float) $data['totalExtensionHours'])
        : $hours;
    $inHoursReturnTime = !empty($data['inHoursReturnTime']) ? trim((string) $data['inHoursReturnTime']) : null;
    $reason = trim($data['reason'] ?? 'Necessário tempo adicional para finalizar os trabalhos.');

    if (empty($missionId)) {
        jsonResponse(['success' => false, 'error' => 'ID da missão é obrigatório.'], 400);
    }

    // Regra de Auditoria: exige captura GPS no momento da solicitação de hora extra
    $gpsLat = isset($data['gpsLat']) && is_numeric($data['gpsLat']) ? (float) $data['gpsLat'] : null;
    $gpsLon = isset($data['gpsLon']) && is_numeric($data['gpsLon']) ? (float) $data['gpsLon'] : null;
    $gpsAccuracy = isset($data['gpsAccuracy']) && is_numeric($data['gpsAccuracy']) ? round((float) $data['gpsAccuracy']) : null;
    if ($gpsLat === null || $gpsLon === null || $gpsLat < -90 || $gpsLat > 90 || $gpsLon < -180 || $gpsLon > 180) {
        jsonResponse([
            'success' => false,
            'error' => 'É obrigatório ativar e capturar a localização GPS do aparelho no momento da solicitação de hora extra.'
        ], 422);
    }

    ensureMissionColumnsExist($db);
    $stmt = $db->prepare("SELECT * FROM missions WHERE id = ?");
    $stmt->execute([$missionId]);
    $m = $stmt->fetch();
    if (!$m) {
        jsonResponse(['success' => false, 'error' => 'Missão não encontrada.'], 404);
    }

    $memberInfo = resolveMissionMemberForUser($db, $user, $data['memberId'] ?? null);
    $baseLoc = getPresenceBaseLocation($db);
    $hasMissionCoords = isset($m['lat'], $m['lon']) && $m['lat'] !== null && $m['lon'] !== null;
    $distSiteM = $hasMissionCoords ? calculateHaversineMeters($gpsLat, $gpsLon, (float) $m['lat'], (float) $m['lon']) : null;
    $distBaseM = calculateHaversineMeters($gpsLat, $gpsLon, $baseLoc['lat'], $baseLoc['lon']);
    $eventRadiusM = !empty($m['presence_radius_m']) ? max(150, min(2000, (int) $m['presence_radius_m'])) : PRESENCE_DEFAULT_EVENT_RADIUS_M;
    $withinSite = ($distSiteM !== null && $distSiteM <= $eventRadiusM);
    $gpsZone = $withinSite ? 'on_site' : ($distBaseM <= PRESENCE_BASE_RADIUS_M ? 'at_base' : 'in_transit');

    try {
        processMissionPresenceFromPing($db, $memberInfo['id'], $memberInfo['name'], $gpsLat, $gpsLon, 0, $missionId);
    } catch (Exception $ePing) {}

    $existingRequests = !empty($m['extra_hours_requests']) ? json_decode($m['extra_hours_requests'], true) : [];
    if (!is_array($existingRequests))
        $existingRequests = [];

    $newReq = [
        'id' => 'ehr-' . bin2hex(random_bytes(6)),
        'memberId' => $memberInfo['id'],
        'memberName' => !empty($data['memberName']) ? $data['memberName'] : $memberInfo['name'],
        'hoursRequested' => $hours,
        'totalExtensionHours' => $totalExtHours,
        'inHoursReturnTime' => $inHoursReturnTime,
        'reason' => $reason,
        'gps' => [
            'lat' => $gpsLat,
            'lon' => $gpsLon,
            'accuracy' => $gpsAccuracy,
            'distanceSiteM' => $distSiteM,
            'distanceBaseM' => $distBaseM,
            'withinEventRadius' => $withinSite,
            'eventRadiusM' => $eventRadiusM,
            'zone' => $gpsZone,
            'capturedAt' => presenceNowBv(0),
        ],
        'status' => 'PENDING',
        'createdAt' => date('Y-m-d H:i:s')
    ];
    $existingRequests[] = $newReq;

    $stmtUp = $db->prepare("UPDATE missions SET extra_hours_requests = ?, version = version + 1 WHERE id = ?");
    $stmtUp->execute([json_encode($existingRequests, JSON_UNESCAPED_UNICODE), $missionId]);

    // Notifica todos os Administradores e Gestores via tabela real system_messages
    $reqMemberName = trim((string) ($newReq['memberName'] ?? ($user['name'] ?? 'Colaborador')));
    $mCodeLabel = !empty($m['code']) ? "#{$m['code']}" : "#{$missionId}";
    $gpsNote = $distSiteM !== null
        ? ($withinSite ? " [GPS confirmado no local: ±{$distSiteM}m]" : " [ALERTA GPS: solicitado fora do local a {$distSiteM}m]")
        : '';
    notifyAdminsAndManagersSystemMessage(
        $db,
        $user,
        "⏱️ Solicitação de Hora Extra: +{$hours}h ({$mCodeLabel})",
        "{$reqMemberName} solicitou +{$hours}h extra na missão '{$m['description']}'. Motivo: {$reason}{$gpsNote}",
        'URGENT',
        'Colaborador em Campo'
    );

    logAudit('REQUEST_EXTRA_HOURS', 'MISSIONS', $missionId, "{$user['name']} solicitou +{$hours}h de hora extra{$gpsNote}.", $user['id'], $user['name']);
    bumpSyncVersion("mission_{$missionId}");

    jsonResponse(['success' => true, 'request' => $newReq, 'message' => 'Solicitação de hora extra enviada para a gestão.']);
}

// PRORROGAR HORÁRIO DE RETORNO DA PAUTA EM CAMPO (DENTRO DO EXPEDIENTE REGULAR)
if ($method === 'POST' && $action === 'extend_return_time') {
    $user = requireAuth();
    $data = getJsonInput();
    $missionId = trim($data['missionId'] ?? '');
    $newReturnTime = trim($data['newReturnTime'] ?? '');
    $hoursAdded = (float) ($data['hoursAdded'] ?? 1.0);
    $reason = trim($data['reason'] ?? 'Prorrogação de tempo em campo dentro do expediente regular.');

    if (empty($missionId) || empty($newReturnTime)) {
        jsonResponse(['success' => false, 'error' => 'ID da missão e novo horário de retorno são obrigatórios.'], 400);
    }

    ensureMissionColumnsExist($db);
    $stmt = $db->prepare("SELECT * FROM missions WHERE id = ?");
    $stmt->execute([$missionId]);
    $m = $stmt->fetch();
    if (!$m) {
        jsonResponse(['success' => false, 'error' => 'Missão não encontrada.'], 404);
    }

    $oldReturn = $m['return_time_estimated'] ?: ($m['arrival_time_estimated'] ?: 'previsto');

    $stmtUp = $db->prepare("
        UPDATE missions 
        SET return_time_estimated = ?, arrival_time_estimated = ?, version = version + 1, updated_at = NOW()
        WHERE id = ?
    ");
    $stmtUp->execute([$newReturnTime, $newReturnTime, $missionId]);

    // Notifica Administradores e Gestores informando a prorrogação dentro do expediente
    $extMemberName = trim((string) ($data['memberName'] ?? ($user['name'] ?? 'Colaborador')));
    notifyAdminsAndManagersSystemMessage(
        $db,
        $user,
        "⏱️ Prorrogação de Retorno: {$m['description']}",
        "{$extMemberName} prorrogou a previsão de retorno em campo de {$oldReturn} para às {$newReturnTime} (+{$hoursAdded}h dentro do expediente). Motivo: {$reason}",
        'NORMAL',
        'Colaborador em Campo'
    );

    logAudit('EXTEND_RETURN_TIME', 'MISSIONS', $missionId, "{$user['name']} prorrogou retorno para {$newReturnTime} (+{$hoursAdded}h). Motivo: {$reason}", $user['id'], $user['name']);
    bumpSyncVersion("mission_{$missionId}");

    jsonResponse([
        'success' => true,
        'newReturnTime' => $newReturnTime,
        'message' => "Horário de retorno da pauta estendido para as {$newReturnTime} com sucesso!"
    ]);
}

// GESTÃO APROVA OU RECUSA HORA EXTRA ADICIONAL
if ($method === 'POST' && $action === 'respond_extra_hours') {
    $user = requireAuth(['ADMIN', 'MANAGER']);
    $data = getJsonInput();
    $missionId = trim($data['missionId'] ?? '');
    $requestId = trim($data['requestId'] ?? '');
    $decision = strtoupper(trim($data['decision'] ?? 'APPROVE')); // 'APPROVE' or 'REJECT'
    $manualOverrideJustification = trim((string) ($data['manualOverrideJustification'] ?? ''));

    if (empty($missionId) || empty($requestId)) {
        jsonResponse(['success' => false, 'error' => 'Parâmetros incompletos.'], 400);
    }

    ensureMissionColumnsExist($db);
    ensureMissionPresenceAuditTable($db);
    $stmt = $db->prepare("SELECT * FROM missions WHERE id = ?");
    $stmt->execute([$missionId]);
    $m = $stmt->fetch();
    if (!$m) {
        jsonResponse(['success' => false, 'error' => 'Missão não encontrada.'], 404);
    }

    $presenceAudit = buildMissionPresenceAudit($db, $m);

    $existingRequests = !empty($m['extra_hours_requests']) ? json_decode($m['extra_hours_requests'], true) : [];
    if (!is_array($existingRequests))
        $existingRequests = [];

    $found = false;
    $alreadyProcessed = false;
    $approvedHoursDelta = 0.0;
    $inHoursReturnTime = null;
    $targetReqHours = 0.0;
    $targetMemberId = null;
    $targetMemberName = null;
    foreach ($existingRequests as &$req) {
        if ($req['id'] === $requestId) {
            $found = true;
            if (($req['status'] ?? 'PENDING') !== 'PENDING') {
                $alreadyProcessed = true;
                break;
            }
            // Regra Anti-Fraude: bloqueia aprovação automática se houve queda silenciosa de GPS ou solicitação fora da cerca,
            // exigindo justificativa manual explícita do Administrador para liberação.
            $reqOutsideGeofence = isset($req['gps']['withinEventRadius']) && $req['gps']['withinEventRadius'] === false;
            $hasSignalDrop = !empty($presenceAudit['signalDropAlert']);
            if ($decision === 'APPROVE' && ($hasSignalDrop || $reqOutsideGeofence) && strlen($manualOverrideJustification) < 8) {
                $blockReason = $hasSignalDrop
                    ? 'O sinal GPS foi interrompido silenciosamente antes do término previsto.'
                    : 'A solicitação de hora extra foi feita FORA da cerca virtual do evento.';
                jsonResponse([
                    'success' => false,
                    'requiresManualReview' => true,
                    'error' => "Aprovação automática bloqueada: {$blockReason} Informe uma justificativa administrativa (mín. 8 caracteres) para liberar manualmente."
                ], 422);
            }
            $req['status'] = ($decision === 'APPROVE') ? 'APPROVED' : 'REJECTED';
            $req['respondedAt'] = date('Y-m-d H:i:s');
            $req['respondedBy'] = $user['name'];
            if ($manualOverrideJustification !== '') {
                $req['manualOverrideJustification'] = $manualOverrideJustification;
            }
            $targetReqHours = (float) ($req['hoursRequested'] ?? 1.0);
            $targetMemberId = $req['memberId'] ?? null;
            $targetMemberName = $req['memberName'] ?? null;
            if ($decision === 'APPROVE') {
                $approvedHoursDelta = $targetReqHours;
                if (!empty($req['inHoursReturnTime'])) {
                    $inHoursReturnTime = trim((string) $req['inHoursReturnTime']);
                }
            }
            break;
        }
    }

    if (!$found) {
        jsonResponse(['success' => false, 'error' => 'Solicitação não encontrada nesta missão.'], 404);
    }

    if ($alreadyProcessed) {
        jsonResponse(['success' => false, 'error' => 'Esta solicitação já foi avaliada anteriormente.'], 409);
    }

    $newApproved = (float) ($m['extra_hours_approved'] ?? 0.0) + $approvedHoursDelta;
    $newReturnTimeEst = $m['return_time_estimated'];
    $newArrivalTimeEst = $m['arrival_time_estimated'];
    if ($inHoursReturnTime && preg_match('/^\d{2}:\d{2}$/', $inHoursReturnTime)) {
        if (empty($newReturnTimeEst) || strcmp($inHoursReturnTime, $newReturnTimeEst) > 0) {
            $newReturnTimeEst = $inHoursReturnTime;
        }
        if (empty($newArrivalTimeEst) || strcmp($inHoursReturnTime, $newArrivalTimeEst) > 0) {
            $newArrivalTimeEst = $inHoursReturnTime;
        }
    }

    $stmtUp = $db->prepare("
        UPDATE missions
        SET extra_hours_requests = ?, extra_hours_approved = ?, return_time_estimated = ?, arrival_time_estimated = ?, version = version + 1
        WHERE id = ?
    ");
    $stmtUp->execute([
        json_encode($existingRequests, JSON_UNESCAPED_UNICODE),
        $newApproved,
        $newReturnTimeEst,
        $newArrivalTimeEst,
        $missionId
    ]);

    logAudit('RESPOND_EXTRA_HOURS', 'MISSIONS', $missionId, "Gestão {$decision} solicitação {$requestId} de {$approvedHoursDelta}h.", $user['id'], $user['name']);
    bumpSyncVersion("mission_{$missionId}");

    // Notifica o colaborador solicitante sobre aprovação ou recusa da hora extra
    try {
        $recMemberId = $targetMemberId;
        $recUserId = null;
        $recName = $targetMemberName ?: 'Colaborador';
        if ($targetMemberId || $targetMemberName) {
            $stMem = $db->prepare("SELECT id, user_id, name FROM members WHERE id = ? OR LOWER(TRIM(name)) = LOWER(TRIM(?)) LIMIT 1");
            $stMem->execute([(string) ($targetMemberId ?? ''), (string) ($targetMemberName ?? '')]);
            $mRow = $stMem->fetch();
            if ($mRow) {
                $recMemberId = $mRow['id'] ?: $recMemberId;
                $recUserId = !empty($mRow['user_id']) ? $mRow['user_id'] : null;
                $recName = $mRow['name'] ?: $recName;
            }
        }
        $targetRecipientId = $recMemberId ?: $recUserId;
        if ($targetRecipientId) {
            $isApproved = ($decision === 'APPROVE');
            $mCodeLabel = !empty($m['code']) ? "#{$m['code']}" : "#{$missionId}";
            $respTitle = $isApproved
                ? "✅ Hora Extra Aprovada: +{$targetReqHours}h ({$mCodeLabel})"
                : "❌ Hora Extra Recusada: +{$targetReqHours}h ({$mCodeLabel})";
            $respMsg = $isApproved
                ? "{$user['name']} aprovou sua solicitação de +{$targetReqHours}h extra na missão '{$m['description']}'."
                : "{$user['name']} recusou sua solicitação de +{$targetReqHours}h extra na missão '{$m['description']}'.";
            insertSystemMessageTargeted(
                $db,
                $user,
                'INDIVIDUAL',
                $targetRecipientId,
                $recUserId,
                $recName,
                $respTitle,
                $respMsg,
                $isApproved ? 'HIGH' : 'NORMAL',
                'Gestor/Admin'
            );
        }
    } catch (Exception $eNotifyResp) {
        error_log('[GestorMF Notify ExtraHours Response Error] ' . $eNotifyResp->getMessage());
    }

    jsonResponse([
        'success' => true,
        'approvedHours' => $newApproved,
        'message' => 'Solicitação de hora extra ' . ($decision === 'APPROVE' ? 'aprovada' : 'recusada') . ' com sucesso.'
    ]);
}

if ($method === 'POST' || $method === 'PUT') {
    $user = requireAuth();
    $data = getJsonInput();

    $id = trim($data['id'] ?? '');
    if (empty($id)) {
        $id = 'mis-' . date('Ymd') . '-' . bin2hex(random_bytes(6));
    }

    $description = trim($data['description'] ?? '');
    if (empty($description)) {
        jsonResponse(['success' => false, 'error' => 'A descrição/pauta da missão é obrigatória.'], 400);
    }

    ensureMissionColumnsExist($db);
    $stmtCheck = $db->prepare("SELECT * FROM missions WHERE id = ?");
    $stmtCheck->execute([$id]);
    $existing = $stmtCheck->fetch();

    // Controle de Concorrência Otimista (HTTP 409 Conflict)
    if ($existing && !empty($data['updatedAt']) && empty($data['forceOverwrite'])) {
        $serverUpdatedTs = strtotime($existing['updated_at']);
        $clientUpdatedTs = strtotime($data['updatedAt']);
        if ($serverUpdatedTs > ($clientUpdatedTs + 3)) {
            jsonResponse([
                'success' => false,
                'conflict' => true,
                'serverUpdatedAt' => $existing['updated_at'],
                'error' => "Conflito de concorrência: Esta missão foi alterada por outro usuário às " . date('H:i:s', $serverUpdatedTs) . ". Deseja recarregar a versão mais recente para não sobrescrever dados?"
            ], 409);
        }
    }

    // Se for missão nova, apenas ADMIN ou MANAGER podem cadastrar
    if (!$existing && !in_array($user['role'], ['ADMIN', 'MANAGER'])) {
        jsonResponse(['success' => false, 'error' => 'Apenas Administradores e Gestores podem cadastrar novas missões.'], 403);
    }

    // Se for usuário operacional (USER) atualizando uma missão existente:
    // Ele só tem permissão se for integrante da missão e APENAS para campos operacionais (allowlist)
    if ($existing && $user['role'] === 'USER') {
        $uId = $user['id'];
        $uName = strtolower(trim($user['name']));

        // Resolve o colaborador vinculado a esta conta de usuário (por user_id ou id, com fallback por nome)
        $userMember = null;
        try {
            $stmtMember = $db->prepare("SELECT id, name FROM members WHERE user_id = ? OR id = ? LIMIT 1");
            $stmtMember->execute([$uId, $uId]);
            $userMember = $stmtMember->fetch();
        } catch (Throwable $ex) {
            error_log('[GestorMF Member Lookup by ID Error] ' . $ex->getMessage());
        }

        if (!$userMember && !empty($user['name'])) {
            try {
                $stmtMemName = $db->prepare("SELECT id, name FROM members WHERE LOWER(TRIM(name)) = ? LIMIT 1");
                $stmtMemName->execute([strtolower(trim($user['name']))]);
                $userMember = $stmtMemName->fetch();
            } catch (Throwable $ex) {
                error_log('[GestorMF Member Lookup by Name Error] ' . $ex->getMessage());
            }
        }

        $mId = $userMember['id'] ?? null;
        $mName = !empty($userMember['name']) ? strtolower(trim($userMember['name'])) : $uName;

        // Verifica vínculo com a missão (como motorista, equipe escalada ou editor)
        $isDriver = ($existing['driver_id'] === $uId || ($mId && $existing['driver_id'] === $mId));
        $team = !empty($existing['team_ids']) ? json_decode($existing['team_ids'], true) : [];
        $isTeam = is_array($team) && (in_array($uId, $team) || ($mId && in_array($mId, $team)));
        $editors = !empty($existing['editor_ids']) ? json_decode($existing['editor_ids'], true) : [];
        $incomingEditors = !empty($data['editorIds']) ? (is_array($data['editorIds']) ? $data['editorIds'] : json_decode($data['editorIds'], true)) : [];
        $allEditorIds = array_merge(is_array($editors) ? $editors : [], is_array($incomingEditors) ? $incomingEditors : []);

        $isEditor = ($existing['editor_id'] === $uId || ($mId && $existing['editor_id'] === $mId)) ||
            (!empty($data['editorId']) && ($data['editorId'] === $uId || ($mId && $data['editorId'] === $mId))) ||
            in_array($uId, $allEditorIds) || ($mId && in_array($mId, $allEditorIds));

        // Verificação textual abrangente por nome de editor caso IDs sejam heterogêneos
        if (!$isEditor) {
            $targetEdNames = strtolower(trim(
                ($existing['editor_names_display'] ?? '') . ' ' .
                ($data['editorNamesDisplay'] ?? '') . ' ' .
                ($existing['editor_name'] ?? '') . ' ' .
                ($data['editorName'] ?? '')
            ));

            if (!empty($targetEdNames)) {
                // Checa nome completo do usuário ou membro
                if (
                    ($uName !== '' && strpos($targetEdNames, $uName) !== false) ||
                    ($mName !== '' && strpos($targetEdNames, $mName) !== false)
                ) {
                    $isEditor = true;
                } else {
                    // Checa tokens de nome (ex: "jonathan", "jordan") e prefixo do e-mail
                    $emailPrefix = !empty($user['email']) ? strtolower(explode('@', $user['email'])[0]) : '';
                    $rawTokens = array_merge(
                        explode(' ', str_replace(['.', '-', '_'], ' ', $uName)),
                        explode(' ', str_replace(['.', '-', '_'], ' ', $mName)),
                        [$emailPrefix]
                    );

                    foreach ($rawTokens as $token) {
                        $clean = trim($token);
                        if (strlen($clean) >= 3 && strpos($targetEdNames, $clean) !== false) {
                            $isEditor = true;
                            break;
                        }
                    }
                }
            }
        }

        if (!$isDriver && !$isTeam && !$isEditor) {
            jsonResponse(['success' => false, 'error' => 'Você não faz parte desta missão para atualizá-la.'], 403);
        }

        // ALLOWLIST ESTRITA (P2 / P1-09): USER nunca pode alterar descrição, destino, datas, viatura, equipe ou custos
        $newMissionStatus = $existing['mission_status'];
        $newEditionStatus = $existing['edition_status'] ?? 'Pendente';
        $editionCompletedAt = $existing['edition_completed_at'] ?? null;
        $editionCompletedBy = $existing['edition_completed_by'] ?? null;
        $serverFilePath = $data['serverFilePath'] ?? $existing['server_file_path'] ?? null;
        $rawFilesPath = array_key_exists('rawFilesPath', $data) ? $data['rawFilesPath'] : ($existing['raw_files_path'] ?? null);
        $editionDeliveryStatus = $data['editionDeliveryStatus'] ?? $existing['edition_delivery_status'] ?? null;
        $isOverdue = isset($data['isOverdue']) ? (int) $data['isOverdue'] : ($existing['is_overdue'] ?? 0);
        $editionHistory = isset($data['editionHistory']) ? (is_array($data['editionHistory']) ? json_encode($data['editionHistory'], JSON_UNESCAPED_UNICODE) : $data['editionHistory']) : ($existing['edition_history'] ?? null);
        $notes = $existing['notes'] ?? '';

        // FSM Operacional: 'Agendada' -> 'Em Execução' -> 'Pendente' / 'Finalizada' (USER não pode Cancelar ou retroceder)
        if (($isDriver || $isTeam) && isset($data['missionStatus'])) {
            $requestedStatus = $data['missionStatus'];
            $currentStatus = $existing['mission_status'] ?? 'Agendada';
            if ($requestedStatus !== $currentStatus) {
                $validTransitions = [
                    'Agendada' => ['Em Execução'],
                    'Em Execução' => ['Pendente', 'Finalizada'],
                    'Pendente' => ['Finalizada'],
                    'Finalizada' => []
                ];
                $allowedNext = $validTransitions[$currentStatus] ?? [];
                if (!in_array($requestedStatus, $allowedNext)) {
                    jsonResponse([
                        'success' => false,
                        'error' => "Transição de status operacional não autorizada para usuário de campo: de '{$currentStatus}' para '{$requestedStatus}'."
                    ], 403);
                }
                // Se a missão possui pós-produção e o colaborador concluiu o deslocamento em campo:
                $hasEdition = !empty($existing['edition_status']) && !in_array($existing['edition_status'], ['Não se aplica', 'Não se aplica (Mega Print / Instalação)']);
                if ($requestedStatus === 'Finalizada' && $hasEdition) {
                    $newMissionStatus = 'Pendente';
                } else {
                    $newMissionStatus = $requestedStatus;
                }
            }
        }

        $existingDelivery = !empty($existing['editors_delivery']) ? json_decode($existing['editors_delivery'], true) : [];
        if (!is_array($existingDelivery)) {
            $existingDelivery = [];
        }

        $incomingDelivery = !empty($data['editorsDelivery'])
            ? (is_array($data['editorsDelivery']) ? $data['editorsDelivery'] : json_decode($data['editorsDelivery'], true))
            : [];
        if (!is_array($incomingDelivery)) {
            $incomingDelivery = [];
        }

        // Mescla com segurança as entregas existentes para preservar o que já foi entregue por outros editores
        $mergedDelivery = $existingDelivery;
        foreach ($incomingDelivery as $k => $v) {
            $mergedDelivery[$k] = $v;
        }

        // Valida editores designados
        $assignedIds = !empty($existing['editor_ids']) ? json_decode($existing['editor_ids'], true) : [];
        if (!is_array($assignedIds) || empty($assignedIds)) {
            if (!empty($existing['editor_id'])) {
                $assignedIds = [(string) $existing['editor_id']];
            }
        }

        $allDelivered = false;
        if (!empty($mergedDelivery)) {
            if (!empty($assignedIds)) {
                $allDelivered = true;
                foreach ($assignedIds as $aId) {
                    $aIdStr = (string) $aId;
                    $item = $mergedDelivery[$aIdStr] ?? null;
                    if (!$item) {
                        foreach ($mergedDelivery as $mVal) {
                            if (($mVal['editorId'] ?? '') === $aIdStr) {
                                $item = $mVal;
                                break;
                            }
                        }
                    }
                    if (empty($item) || ($item['status'] ?? '') !== 'delivered') {
                        $allDelivered = false;
                        break;
                    }
                }
            } else {
                $allDelivered = true;
                foreach ($mergedDelivery as $mItem) {
                    if (empty($mItem['status']) || ($mItem['status'] ?? '') !== 'delivered') {
                        $allDelivered = false;
                        break;
                    }
                }
            }
        }

        if ($allDelivered) {
            $newEditionStatus = 'Edição Concluída';
            $editionCompletedAt = date('Y-m-d H:i:s');
            $editionCompletedBy = $user['name'];
            $newMissionStatus = 'Pendente';
        } elseif (!empty($mergedDelivery)) {
            $newEditionStatus = 'Em Edição';
            $newMissionStatus = 'Pendente';
        } elseif ($isEditor && isset($data['editionStatus'])) {
            $allowedEdition = ['Pendente', 'Em Edição', 'Edição Concluída', 'Entregue', 'Entregue ao Cliente', 'Não se aplica', 'Não se aplica (Mega Print / Instalação)'];
            if (in_array($data['editionStatus'], $allowedEdition)) {
                $newEditionStatus = $data['editionStatus'];
                if ($newEditionStatus === 'Edição Concluída' || $newEditionStatus === 'Entregue' || $newEditionStatus === 'Entregue ao Cliente') {
                    $editionCompletedAt = date('Y-m-d H:i:s');
                    $editionCompletedBy = $user['name'];
                    // Para o editor, o status da missão PERMANECE 'Pendente' até confirmação explícita da gestão!
                    $newMissionStatus = 'Pendente';
                } elseif (in_array($newEditionStatus, ['Pendente', 'Em Edição'])) {
                    $newMissionStatus = 'Pendente';
                }
            }
        }

        $editorsDeliveryJson = !empty($mergedDelivery) ? json_encode($mergedDelivery, JSON_UNESCAPED_UNICODE) : ($existing['editors_delivery'] ?? null);

        // Histórico de notas append-only com autor e carimbo de data/hora
        if (isset($data['notes']) && trim($data['notes']) !== '') {
            $incomingNote = trim($data['notes']);
            $currentNotes = trim($existing['notes'] ?? '');
            $authorTag = "[{$user['name']} - " . date('d/m/Y H:i') . "]: ";
            if ($currentNotes !== '' && strpos($currentNotes, $incomingNote) === false) {
                $notes = $currentNotes . "\n" . $authorTag . $incomingNote;
            } elseif ($currentNotes === '') {
                $notes = $authorTag . $incomingNote;
            } else {
                $notes = $currentNotes;
            }
        }

        $reopenReason = ($newEditionStatus === 'Edição Concluída') ? '' : ($existing['reopen_reason'] ?? '');

        // P0-02: Concorrência Operacional Atômica com verificação estrita de version
        if (!isset($data['version'])) {
            jsonResponse([
                'success' => false,
                'error' => 'Parâmetro version é obrigatório para atualização de status operacional.'
            ], 400);
        }
        $expectedOpVer = (int) $data['version'];

        $db->beginTransaction();
        try {
            $stmtOp = $db->prepare("
                UPDATE missions
                SET mission_status = ?,
                    edition_status = ?,
                    edition_delivery_status = ?,
                    is_overdue = ?,
                    edition_history = ?,
                    edition_completed_at = ?,
                    edition_completed_by = ?,
                    server_file_path = ?,
                    raw_files_path = ?,
                    reopen_reason = ?,
                    notes = ?,
                    editors_delivery = ?,
                    version = version + 1,
                    updated_at = NOW()
                WHERE id = ? AND version = ?
            ");
            $stmtOp->execute([$newMissionStatus, $newEditionStatus, $editionDeliveryStatus, $isOverdue, $editionHistory, $editionCompletedAt, $editionCompletedBy, $serverFilePath, $rawFilesPath, $reopenReason, $notes, $editorsDeliveryJson, $id, $expectedOpVer]);

            if ($stmtOp->rowCount() === 0) {
                $db->rollBack();
                $stmtCurVer = $db->prepare("SELECT version FROM missions WHERE id = ?");
                $stmtCurVer->execute([$id]);
                $cRow = $stmtCurVer->fetch();
                $cVer = (int) ($cRow['version'] ?? 1);
                jsonResponse([
                    'success' => false,
                    'conflict' => true,
                    'currentVersion' => $cVer,
                    'error' => 'Conflito de Concorrência: A missão foi alterada por outro usuário simultaneamente. Recarregue os dados antes de prosseguir.'
                ], 409);
            }

            $newVersion = $expectedOpVer + 1;
            $db->commit();

            // Notifica os administradores se todos os editores finalizaram
            if ($allDelivered && ($existing['edition_status'] ?? '') !== 'Edição Concluída') {
                try {
                    $msgId = 'msg-pp-' . substr(md5($id . microtime()), 0, 10);
                    $msgCode = !empty($existing['code']) ? "#{$existing['code']}" : "#{$id}";
                    $msgTitle = "🎬 Pós-Produção Concluída para Avaliação: {$msgCode}";
                    $editorNames = !empty($existing['editor_names_display']) ? $existing['editor_names_display'] : $user['name'];
                    $msgBody = "Todos os editores escalados ({$editorNames}) concluíram a pós-produção da missão '{$existing['description']}'. Material pronto para avaliação e aprovação da diretoria na Central do Administrador.";

                    $colsSM = [];
                    try {
                        $stCols = $db->query("SHOW COLUMNS FROM system_messages");
                        while ($cRow = $stCols->fetch()) {
                            $colsSM[strtolower($cRow['Field'])] = true;
                        }
                    } catch (Exception $eCols) {
                    }

                    $hasDismissedCol = isset($colsSM['dismissed_by']);
                    if ($hasDismissedCol) {
                        $stmtMsg = $db->prepare("
                            INSERT INTO system_messages (
                                id, sender_id, sender_name, sender_role, recipient_type, recipient_id, recipient_name, title, message, priority, read_by, dismissed_by, created_at
                            ) VALUES (
                                ?, ?, ?, 'Editor', 'ALL', NULL, NULL, ?, ?, 'HIGH', '[]', '[]', NOW()
                            )
                        ");
                        $stmtMsg->execute([$msgId, $user['id'], $user['name'], $msgTitle, $msgBody]);
                    } else {
                        $stmtMsg = $db->prepare("
                            INSERT INTO system_messages (
                                id, sender_id, sender_name, sender_role, recipient_type, recipient_id, recipient_name, title, message, priority, read_by, created_at
                            ) VALUES (
                                ?, ?, ?, 'Editor', 'ALL', NULL, NULL, ?, ?, 'HIGH', '[]', NOW()
                            )
                        ");
                        $stmtMsg->execute([$msgId, $user['id'], $user['name'], $msgTitle, $msgBody]);
                    }
                } catch (Exception $eMsg) {
                    error_log('[GestorMF PP Completed Message Error] ' . $eMsg->getMessage());
                }
            }
        } catch (Throwable $e) {
            if ($db->inTransaction()) {
                $db->rollBack();
            }
            error_log('[GestorMF Operational Update Exception] ' . $e->getMessage());
            jsonResponse([
                'success' => false,
                'error' => 'Falha ao salvar status operacional: ' . $e->getMessage()
            ], 500);
        }

        logAudit('OPERATIONAL_UPDATE_MISSION', 'MISSIONS', $id, "Status operacional atualizado por {$user['name']} (Missão: {$newMissionStatus}, Edição: {$newEditionStatus}).", $user['id'], $user['name']);
        bumpSyncVersion("mission_{$id}");

        jsonResponse([
            'success' => true,
            'message' => 'Status da missão atualizado com sucesso!',
            'id' => $id,
            'version' => $newVersion,
            'updatedAt' => date('Y-m-d H:i:s')
        ]);
    }

    // Apenas ADMIN ou MANAGER podem alterar os dados cadastrais completos da missão
    if (!in_array($user['role'], ['ADMIN', 'MANAGER'])) {
        jsonResponse(['success' => false, 'error' => 'Acesso negado: apenas Administradores e Gestores podem alterar dados cadastrais da missão.'], 403);
    }

    // Regra Específica: Missões já finalizadas só podem ser editadas por ADMINISTRADORES
    if ($existing && in_array($existing['mission_status'], ['Finalizada', 'Finalizado', 'Concluída']) && $user['role'] !== 'ADMIN') {
        jsonResponse(['success' => false, 'error' => 'Acesso negado: missões finalizadas só podem ser editadas por Administradores.'], 403);
    }

    // Inicia transação atômica para checagem e gravação concorrente (P0-01 e P0-02)
    $db->beginTransaction();

    try {
        // Checagem Atômica de Conflitos de Escala com FOR UPDATE (P0-02 e P1-05)
        $conflict = checkRosterConflicts($db, $id, $data);
        if ($conflict) {
            $hasOverride = !empty($data['ignoreConflicts']) || !empty($data['forceSharedResources']) || !empty($data['forceOverwrite']) || in_array($data['missionStatus'] ?? '', ['Finalizada', 'Finalizado', 'Concluída']);
            if ($hasOverride) {
                logAudit('OVERRIDE_ROSTER_CONFLICT', 'MISSIONS', $id, [
                    'conflict' => $conflict['message'],
                    'reason' => !empty($data['overrideReason']) ? trim($data['overrideReason']) : 'Participação compartilhada de viatura/colaborador forçada e autorizada pelo gestor'
                ], $user['id'], $user['name']);
            } else {
                $db->rollBack();
                jsonResponse([
                    'success' => false,
                    'hasConflict' => true,
                    'conflictType' => $conflict['type'],
                    'conflictMessage' => $conflict['message'],
                    'error' => "Conflito de Escala: " . $conflict['message']
                ], 422);
            }
        }

        // Concorrência Otimista com verificação estrita de version (P0-04)
        if ($existing) {
            $stmtVer = $db->prepare("SELECT version, updated_at, description FROM missions WHERE id = ? FOR UPDATE");
            $stmtVer->execute([$id]);
            $currentVerRow = $stmtVer->fetch();
            $dbVersion = (int) ($currentVerRow['version'] ?? 1);

            $expectedVersion = isset($data['version']) ? (int) $data['version'] : null;
            $adminForce = !empty($data['forceOverwrite']) && $user['role'] === 'ADMIN';

            // Concorrência Otimista estrita: exige igualdade exata de versão (dbVersion === expectedVersion)
            if (!$adminForce && ($expectedVersion === null || $dbVersion !== $expectedVersion)) {
                $db->rollBack();
                jsonResponse([
                    'success' => false,
                    'conflict' => true,
                    'currentVersion' => $dbVersion,
                    'updatedAt' => $currentVerRow['updated_at'],
                    'error' => 'Esta missão foi alterada por outro usuário ou está desatualizada no seu navegador. Recarregue os dados para evitar sobreposição.'
                ], 409);
            }

            if ($adminForce && $expectedVersion !== null && $dbVersion !== $expectedVersion) {
                logAudit('FORCE_OVERWRITE_MISSION', 'MISSIONS', $id, "Sobrescrita forçada de versão ({$expectedVersion} -> {$dbVersion}) por Administrador ({$user['name']})", $user['id'], $user['name']);
            }
        }

        $isRecurring = !empty($data['isRecurring']) ? 1 : 0;
        $recurrenceId = !empty($data['recurrenceId']) ? trim($data['recurrenceId']) : ($isRecurring ? ('rec-' . bin2hex(random_bytes(8))) : null);
        $recurrenceRule = !empty($data['recurrenceRule']) ? trim($data['recurrenceRule']) : null;
        $recurrenceDays = !empty($data['recurrenceDays']) ? (is_array($data['recurrenceDays']) ? implode(', ', $data['recurrenceDays']) : trim($data['recurrenceDays'])) : null;
        $isMultiDay = !empty($data['isMultiDay']) ? 1 : 0;
        $endDate = !empty($data['endDate']) ? trim($data['endDate']) : null;
        if (!$isMultiDay) {
            $endDate = null;
        }

        $sql = "
        INSERT INTO missions (
            id, code, description, location_name, address, lat, lon, date,
            departure_time, arrival_time_estimated, return_time_estimated,
            event_start_time, event_end_time, antecedence_minutes, suggested_departure_time,
            vehicle_id, vehicle_name_display, vehicle_allocations,
            driver_id, driver_name, team_ids, team_names_display, guests,
            editor_id, editor_name, editor_ids, editor_names_display,
            delivery_deadline_date, delivery_deadline_time,
            edition_completed_at, edition_completed_by, is_overdue, edition_delivery_status, server_file_path, raw_files_path, reopen_reason, edition_history,
            edition_status, mission_status, is_round_trip,
            distance_km, total_distance_km, driving_duration_minutes, round_trip_duration_minutes,
            estimated_fuel_liters, estimated_fuel_cost,
            route_coordinates, return_coordinates, notes,
            is_recurring, recurrence_id, recurrence_rule, recurrence_days,
            is_multi_day, end_date, daily_event_start_time, daily_event_end_time, daily_event_schedules, transport_type,
            custom_rates, off_hours,
            remuneration_type, member_remuneration_types, member_roles, equipment_allocations, member_notes, extra_hours_planned, extra_hours_approved, extra_hours_requests,
            lunch_break_option, has_lunch_break, meal_allowance_option, meal_allowance_cost, meal_allowance_notes,
            editors_delivery,
            editor_tasks,
            created_by,
            created_by_name
        ) VALUES (
            :id, :code, :description, :location_name, :address, :lat, :lon, :date,
            :departure_time, :arrival_time_estimated, :return_time_estimated,
            :event_start_time, :event_end_time, :antecedence_minutes, :suggested_departure_time,
            :vehicle_id, :vehicle_name_display, :vehicle_allocations,
            :driver_id, :driver_name, :team_ids, :team_names_display, :guests,
            :editor_id, :editor_name, :editor_ids, :editor_names_display,
            :delivery_deadline_date, :delivery_deadline_time,
            :edition_completed_at, :edition_completed_by, :is_overdue, :edition_delivery_status, :server_file_path, :raw_files_path, :reopen_reason, :edition_history,
            :edition_status, :mission_status, :is_round_trip,
            :distance_km, :total_distance_km, :driving_duration_minutes, :round_trip_duration_minutes,
            :estimated_fuel_liters, :estimated_fuel_cost,
            :route_coordinates, :return_coordinates, :notes,
            :is_recurring, :recurrence_id, :recurrence_rule, :recurrence_days,
            :is_multi_day, :end_date, :daily_event_start_time, :daily_event_end_time, :daily_event_schedules, :transport_type,
            :custom_rates, :off_hours,
            :remuneration_type, :member_remuneration_types, :member_roles, :equipment_allocations, :member_notes, :extra_hours_planned, :extra_hours_approved, :extra_hours_requests,
            :lunch_break_option, :has_lunch_break, :meal_allowance_option, :meal_allowance_cost, :meal_allowance_notes,
            :editors_delivery,
            :editor_tasks,
            :created_by,
            :created_by_name
        )
        ON DUPLICATE KEY UPDATE
            version = version + 1,
            created_by_name = COALESCE(created_by_name, VALUES(created_by_name)),
            code = VALUES(code),
            description = VALUES(description),
            location_name = VALUES(location_name),
            address = VALUES(address),
            lat = VALUES(lat),
            lon = VALUES(lon),
            date = VALUES(date),
            departure_time = VALUES(departure_time),
            arrival_time_estimated = VALUES(arrival_time_estimated),
            return_time_estimated = VALUES(return_time_estimated),
            event_start_time = VALUES(event_start_time),
            event_end_time = VALUES(event_end_time),
            antecedence_minutes = VALUES(antecedence_minutes),
            suggested_departure_time = VALUES(suggested_departure_time),
            vehicle_id = VALUES(vehicle_id),
            vehicle_name_display = VALUES(vehicle_name_display),
            vehicle_allocations = VALUES(vehicle_allocations),
            driver_id = VALUES(driver_id),
            driver_name = VALUES(driver_name),
            team_ids = VALUES(team_ids),
            team_names_display = VALUES(team_names_display),
            guests = VALUES(guests),
            editor_id = VALUES(editor_id),
            editor_name = VALUES(editor_name),
            editor_ids = VALUES(editor_ids),
            editor_names_display = VALUES(editor_names_display),
            delivery_deadline_date = VALUES(delivery_deadline_date),
            delivery_deadline_time = VALUES(delivery_deadline_time),
            edition_completed_at = VALUES(edition_completed_at),
            edition_completed_by = VALUES(edition_completed_by),
            is_overdue = VALUES(is_overdue),
            edition_delivery_status = VALUES(edition_delivery_status),
            server_file_path = VALUES(server_file_path),
            raw_files_path = VALUES(raw_files_path),
            reopen_reason = VALUES(reopen_reason),
            edition_history = VALUES(edition_history),
            edition_status = VALUES(edition_status),
            mission_status = VALUES(mission_status),
            is_round_trip = VALUES(is_round_trip),
            distance_km = VALUES(distance_km),
            total_distance_km = VALUES(total_distance_km),
            driving_duration_minutes = VALUES(driving_duration_minutes),
            round_trip_duration_minutes = VALUES(round_trip_duration_minutes),
            estimated_fuel_liters = VALUES(estimated_fuel_liters),
            estimated_fuel_cost = VALUES(estimated_fuel_cost),
            route_coordinates = VALUES(route_coordinates),
            return_coordinates = VALUES(return_coordinates),
            notes = VALUES(notes),
            is_recurring = VALUES(is_recurring),
            recurrence_id = VALUES(recurrence_id),
            recurrence_rule = VALUES(recurrence_rule),
            recurrence_days = VALUES(recurrence_days),
            is_multi_day = VALUES(is_multi_day),
            end_date = VALUES(end_date),
            daily_event_start_time = VALUES(daily_event_start_time),
            daily_event_end_time = VALUES(daily_event_end_time),
            daily_event_schedules = VALUES(daily_event_schedules),
            transport_type = VALUES(transport_type),
            custom_rates = VALUES(custom_rates),
            off_hours = VALUES(off_hours),
            remuneration_type = VALUES(remuneration_type),
            member_remuneration_types = VALUES(member_remuneration_types),
            member_roles = VALUES(member_roles),
            equipment_allocations = VALUES(equipment_allocations),
            member_notes = VALUES(member_notes),
            extra_hours_planned = VALUES(extra_hours_planned),
            extra_hours_approved = VALUES(extra_hours_approved),
            extra_hours_requests = VALUES(extra_hours_requests),
            lunch_break_option = VALUES(lunch_break_option),
            has_lunch_break = VALUES(has_lunch_break),
            meal_allowance_option = VALUES(meal_allowance_option),
            meal_allowance_cost = VALUES(meal_allowance_cost),
            meal_allowance_notes = VALUES(meal_allowance_notes),
            editors_delivery = VALUES(editors_delivery),
            editor_tasks = VALUES(editor_tasks)
    ";

        // Blindagem de Pós-Produção para múltiplos editores:
        $effectiveEditionStatus = $data['editionStatus'] ?? 'Pendente';
        $incomingMissionStatus = $data['missionStatus'] ?? 'Agendada';
        $isBeingFinalized = in_array($incomingMissionStatus, ['Finalizada', 'Finalizado', 'Concluída']);
        $rawEditorsDelivery = !empty($data['editorsDelivery']) ? (is_array($data['editorsDelivery']) ? $data['editorsDelivery'] : json_decode($data['editorsDelivery'], true)) : [];
        if ($isBeingFinalized && !empty($rawEditorsDelivery) && is_array($rawEditorsDelivery)) {
            foreach ($rawEditorsDelivery as $edKey => &$edVal) {
                if (is_array($edVal)) {
                    $edVal['status'] = 'delivered';
                    if (empty($edVal['deliveredAt'])) {
                        $edVal['deliveredAt'] = date('c');
                    }
                }
            }
            unset($edVal);
            $data['editorsDelivery'] = $rawEditorsDelivery;
        } elseif (!$isBeingFinalized && !empty($rawEditorsDelivery) && is_array($rawEditorsDelivery)) {
            $hasPendingEditor = false;
            foreach ($rawEditorsDelivery as $edCheck) {
                if (empty($edCheck['status']) || $edCheck['status'] !== 'delivered') {
                    $hasPendingEditor = true;
                    break;
                }
            }
            if ($hasPendingEditor && in_array($effectiveEditionStatus, ['Edição Concluída', 'Entregue'])) {
                $effectiveEditionStatus = 'Em Edição';
            }
        }

        $saveParams = [
            ':id' => $id,
            ':code' => $data['code'] ?? null,
            ':description' => $description,
            ':location_name' => $data['locationName'] ?? null,
            ':address' => $data['address'] ?? null,
            ':lat' => isset($data['lat']) && $data['lat'] !== '' ? $data['lat'] : null,
            ':lon' => isset($data['lon']) && $data['lon'] !== '' ? $data['lon'] : null,
            ':date' => $data['date'] ?? date('Y-m-d'),
            ':departure_time' => $data['departureTime'] ?? '08:00',
            ':arrival_time_estimated' => $data['arrivalTimeEstimated'] ?? null,
            ':return_time_estimated' => $data['returnTimeEstimated'] ?? null,
            ':event_start_time' => $data['eventStartTime'] ?? null,
            ':event_end_time' => $data['eventEndTime'] ?? null,
            ':antecedence_minutes' => isset($data['antecedenceMinutes']) ? (int) $data['antecedenceMinutes'] : 30,
            ':suggested_departure_time' => $data['suggestedDepartureTime'] ?? null,
            ':vehicle_id' => $data['vehicleId'] ?? null,
            ':vehicle_name_display' => $data['vehicleNameDisplay'] ?? null,
            ':vehicle_allocations' => !empty($data['vehicleAllocations']) ? json_encode($data['vehicleAllocations'], JSON_UNESCAPED_UNICODE) : null,
            ':driver_id' => $data['driverId'] ?? null,
            ':driver_name' => $data['driverName'] ?? null,
            ':team_ids' => !empty($data['teamIds']) ? json_encode($data['teamIds'], JSON_UNESCAPED_UNICODE) : null,
            ':team_names_display' => $data['teamNamesDisplay'] ?? null,
            ':guests' => !empty($data['guests']) ? (is_array($data['guests']) ? json_encode($data['guests'], JSON_UNESCAPED_UNICODE) : $data['guests']) : null,
            ':editor_id' => $data['editorId'] ?? null,
            ':editor_name' => $data['editorName'] ?? null,
            ':editor_ids' => !empty($data['editorIds']) ? json_encode($data['editorIds'], JSON_UNESCAPED_UNICODE) : null,
            ':editor_names_display' => $data['editorNamesDisplay'] ?? null,
            ':delivery_deadline_date' => $data['deliveryDeadlineDate'] ?? null,
            ':delivery_deadline_time' => $data['deliveryDeadlineTime'] ?? null,
            ':edition_completed_at' => $data['editionCompletedAt'] ?? null,
            ':edition_completed_by' => $data['editionCompletedBy'] ?? null,
            ':is_overdue' => !empty($data['isOverdue']) ? 1 : 0,
            ':edition_delivery_status' => $data['editionDeliveryStatus'] ?? null,
            ':server_file_path' => $data['serverFilePath'] ?? null,
            ':raw_files_path' => $data['rawFilesPath'] ?? null,
            ':reopen_reason' => $data['reopenReason'] ?? null,
            ':edition_history' => !empty($data['editionHistory']) ? json_encode($data['editionHistory'], JSON_UNESCAPED_UNICODE) : null,
            ':edition_status' => $effectiveEditionStatus,
            ':mission_status' => $data['missionStatus'] ?? 'Agendada',
            ':is_round_trip' => !empty($data['isRoundTrip']) ? 1 : 0,
            ':distance_km' => (float) ($data['distanceKm'] ?? 0),
            ':total_distance_km' => (float) ($data['totalDistanceKm'] ?? 0),
            ':driving_duration_minutes' => (int) ($data['drivingDurationMinutes'] ?? 0),
            ':round_trip_duration_minutes' => (int) ($data['roundTripDurationMinutes'] ?? 0),
            ':estimated_fuel_liters' => (float) ($data['estimatedFuelLiters'] ?? 0),
            ':estimated_fuel_cost' => (float) ($data['estimatedFuelCost'] ?? 0),
            ':route_coordinates' => !empty($data['routeCoordinates']) ? json_encode($data['routeCoordinates'], JSON_UNESCAPED_UNICODE) : null,
            ':return_coordinates' => !empty($data['returnCoordinates']) ? json_encode($data['returnCoordinates'], JSON_UNESCAPED_UNICODE) : null,
            ':notes' => $data['notes'] ?? null,
            ':is_recurring' => !empty($data['isRecurring']) ? 1 : 0,
            ':recurrence_id' => $data['recurrenceId'] ?? null,
            ':recurrence_rule' => $data['recurrenceRule'] ?? null,
            ':recurrence_days' => $data['recurrenceDays'] ?? null,
            ':is_multi_day' => !empty($data['isMultiDay']) ? 1 : 0,
            ':end_date' => $data['endDate'] ?? null,
            ':daily_event_start_time' => $data['dailyEventStartTime'] ?? ($data['eventStartTime'] ?? null),
            ':daily_event_end_time' => $data['dailyEventEndTime'] ?? ($data['eventEndTime'] ?? null),
            ':daily_event_schedules' => !empty($data['dailyEventSchedules']) ? (is_string($data['dailyEventSchedules']) ? $data['dailyEventSchedules'] : json_encode($data['dailyEventSchedules'], JSON_UNESCAPED_UNICODE)) : null,
            ':transport_type' => $data['transportType'] ?? 'company_vehicle',
            ':custom_rates' => !empty($data['customRates']) ? json_encode($data['customRates'], JSON_UNESCAPED_UNICODE) : null,
            ':off_hours' => isset($data['offHours']) ? (float) $data['offHours'] : 0.0,
            ':remuneration_type' => $data['remunerationType'] ?? (!empty($data['isMultiDay']) ? 'daily' : 'off_hours'),
            ':member_remuneration_types' => !empty($data['memberRemunerationTypes']) ? (is_string($data['memberRemunerationTypes']) ? $data['memberRemunerationTypes'] : json_encode($data['memberRemunerationTypes'], JSON_UNESCAPED_UNICODE)) : null,
            ':member_roles' => !empty($data['memberRoles']) ? (is_string($data['memberRoles']) ? $data['memberRoles'] : json_encode($data['memberRoles'], JSON_UNESCAPED_UNICODE)) : null,
            ':equipment_allocations' => !empty($data['equipmentAllocations']) ? (is_string($data['equipmentAllocations']) ? $data['equipmentAllocations'] : json_encode($data['equipmentAllocations'], JSON_UNESCAPED_UNICODE)) : null,
            ':member_notes' => !empty($data['memberNotes']) ? (is_string($data['memberNotes']) ? $data['memberNotes'] : json_encode($data['memberNotes'], JSON_UNESCAPED_UNICODE)) : null,
            ':extra_hours_planned' => isset($data['extraHoursPlanned']) ? (float) $data['extraHoursPlanned'] : 0.0,
            ':extra_hours_approved' => isset($data['extraHoursApproved']) ? (float) $data['extraHoursApproved'] : 0.0,
            ':extra_hours_requests' => !empty($data['extraHoursRequests']) ? (is_string($data['extraHoursRequests']) ? $data['extraHoursRequests'] : json_encode($data['extraHoursRequests'], JSON_UNESCAPED_UNICODE)) : null,
            ':lunch_break_option' => $data['lunchBreakOption'] ?? (!empty($data['hasLunchBreak']) ? 'with_break' : 'no_break'),
            ':has_lunch_break' => isset($data['hasLunchBreak']) ? ($data['hasLunchBreak'] ? 1 : 0) : (($data['lunchBreakOption'] ?? '') === 'with_break' ? 1 : 0),
            ':meal_allowance_option' => $data['mealAllowanceOption'] ?? 'none',
            ':meal_allowance_cost' => isset($data['mealAllowanceCost']) ? (float) $data['mealAllowanceCost'] : 0.0,
            ':meal_allowance_notes' => $data['mealAllowanceNotes'] ?? null,
            ':editors_delivery' => !empty($data['editorsDelivery']) ? (is_string($data['editorsDelivery']) ? $data['editorsDelivery'] : json_encode($data['editorsDelivery'], JSON_UNESCAPED_UNICODE)) : null,
            ':editor_tasks' => !empty($data['editorTasks']) ? (is_string($data['editorTasks']) ? $data['editorTasks'] : json_encode($data['editorTasks'], JSON_UNESCAPED_UNICODE)) : null,
            ':created_by' => $data['createdBy'] ?? ($user['id'] ?? null),
            ':created_by_name' => $data['createdByName'] ?? ($user['name'] ?? 'Administrador')
        ];

        // Blindagem de transporte: se viatura do contratante ou sem viatura, anular viatura e motorista próprio
        if (($data['transportType'] ?? '') === 'client_vehicle') {
            $saveParams[':driver_id'] = null;
            $saveParams[':driver_name'] = 'Motorista do Contratante';
            $saveParams[':vehicle_id'] = null;
            $saveParams[':vehicle_name_display'] = '🤝 Viatura do Contratante';
            $saveParams[':vehicle_allocations'] = '[]';
            $saveParams[':estimated_fuel_liters'] = 0;
            $saveParams[':estimated_fuel_cost'] = 0;
        } else if (($data['transportType'] ?? '') === 'no_vehicle') {
            $saveParams[':driver_id'] = null;
            $saveParams[':driver_name'] = null;
            $saveParams[':vehicle_id'] = null;
            $saveParams[':vehicle_name_display'] = '🚶 Sem Viatura (Transporte Próprio)';
            $saveParams[':vehicle_allocations'] = '[]';
            $saveParams[':estimated_fuel_liters'] = 0;
            $saveParams[':estimated_fuel_cost'] = 0;
        }

        try {
            $stmtSave = $db->prepare($sql);
            $stmtSave->execute($saveParams);
        } catch (PDOException $e) {
            // Auto-cura caso a coluna member_notes ainda não tenha sido criada no MySQL
            if (strpos($e->getMessage(), 'member_notes') !== false || $e->getCode() === '42S22') {
                try {
                    $db->exec("ALTER TABLE missions ADD COLUMN member_notes LONGTEXT NULL AFTER equipment_allocations");
                    $stmtSave = $db->prepare($sql);
                    $stmtSave->execute($saveParams);
                } catch (Exception $retryEx) {
                    throw $e;
                }
            } else {
                throw $e;
            }
        }

        $createdMissions = [];
        // Se for cadastro de nova missão recorrente (com múltiplas datas programadas)
        if (!$existing && $isRecurring && !empty($data['recurringDates']) && is_array($data['recurringDates'])) {
            $baseDate = $data['date'] ?? date('Y-m-d');
            $baseDateTs = strtotime($baseDate);
            $deadlineTs = !empty($data['deliveryDeadlineDate']) ? strtotime($data['deliveryDeadlineDate']) : $baseDateTs;
            $diffDays = max(0, (int) round(($deadlineTs - $baseDateTs) / 86400));

            foreach ($data['recurringDates'] as $rDate) {
                $rDate = trim($rDate);
                if ($rDate === $baseDate || empty($rDate))
                    continue;

                $childId = 'mis-rec-' . bin2hex(random_bytes(6));
                $cleanDate = preg_replace('/\D/', '', $rDate);
                $datePrefix = strlen($cleanDate) >= 8 ? substr($cleanDate, 0, 8) : date('Ymd');

                $stmtCount = $db->prepare("SELECT COUNT(*) FROM missions WHERE date = ?");
                $stmtCount->execute([$rDate]);
                $dCount = (int) $stmtCount->fetchColumn();
                $childCode = $datePrefix . ($dCount + 1);
                $childDeadlineDate = date('Y-m-d', strtotime("{$rDate} + {$diffDays} days"));

                $childParams = $saveParams;
                $childParams[':id'] = $childId;
                $childParams[':code'] = $childCode;
                $childParams[':date'] = $rDate;
                $childParams[':delivery_deadline_date'] = $childDeadlineDate;

                $stmtSave->execute($childParams);

                $childObj = $data;
                $childObj['id'] = $childId;
                $childObj['code'] = $childCode;
                $childObj['date'] = $rDate;
                $childObj['deliveryDeadlineDate'] = $childDeadlineDate;
                $childObj['isRecurring'] = true;
                $childObj['recurrenceId'] = $recurrenceId;
                $childObj['recurrenceRule'] = $recurrenceRule;
                $childObj['recurrenceDays'] = $recurrenceDays;
                $childObj['version'] = 1;
                $childObj['createdAt'] = date('Y-m-d H:i:s');
                $childObj['updatedAt'] = date('Y-m-d H:i:s');
                $createdMissions[] = $childObj;
            }
        }

        // Se estiver editando e optar por atualizar todas as futuras missões da série
        if ($existing && !empty($existing['recurrence_id']) && !empty($data['updateSeries'])) {
            $stmtUpSeries = $db->prepare("
            UPDATE missions
            SET description = ?,
                location_name = ?,
                address = ?,
                lat = ?,
                lon = ?,
                departure_time = ?,
                arrival_time_estimated = ?,
                return_time_estimated = ?,
                event_start_time = ?,
                event_end_time = ?,
                antecedence_minutes = ?,
                suggested_departure_time = ?,
                vehicle_id = ?,
                vehicle_name_display = ?,
                vehicle_allocations = ?,
                driver_id = ?,
                driver_name = ?,
                team_ids = ?,
                team_names_display = ?,
                editor_id = ?,
                editor_name = ?,
                editor_ids = ?,
                editor_names_display = ?,
                editor_tasks = ?,
                delivery_deadline_time = ?,
                distance_km = ?,
                total_distance_km = ?,
                driving_duration_minutes = ?,
                round_trip_duration_minutes = ?,
                estimated_fuel_liters = ?,
                estimated_fuel_cost = ?,
                route_coordinates = ?,
                return_coordinates = ?,
                notes = ?,
                version = version + 1,
                updated_at = NOW()
            WHERE recurrence_id = ? AND date > ? AND id != ?
        ");
            $stmtUpSeries->execute([
                $description,
                $data['locationName'] ?? null,
                $data['address'] ?? null,
                isset($data['lat']) && $data['lat'] !== '' ? $data['lat'] : null,
                isset($data['lon']) && $data['lon'] !== '' ? $data['lon'] : null,
                $data['departureTime'] ?? '08:00',
                $data['arrivalTimeEstimated'] ?? null,
                $data['returnTimeEstimated'] ?? null,
                $data['eventStartTime'] ?? null,
                $data['eventEndTime'] ?? null,
                isset($data['antecedenceMinutes']) ? (int) $data['antecedenceMinutes'] : 30,
                $data['suggestedDepartureTime'] ?? null,
                $data['vehicleId'] ?? null,
                $data['vehicleNameDisplay'] ?? null,
                !empty($data['vehicleAllocations']) ? json_encode($data['vehicleAllocations'], JSON_UNESCAPED_UNICODE) : null,
                $data['driverId'] ?? null,
                $data['driverName'] ?? null,
                !empty($data['teamIds']) ? json_encode($data['teamIds'], JSON_UNESCAPED_UNICODE) : null,
                $data['teamNamesDisplay'] ?? null,
                $data['editorId'] ?? null,
                $data['editorName'] ?? null,
                !empty($data['editorIds']) ? json_encode($data['editorIds'], JSON_UNESCAPED_UNICODE) : null,
                $data['editorNamesDisplay'] ?? null,
                !empty($data['editorTasks']) ? (is_string($data['editorTasks']) ? $data['editorTasks'] : json_encode($data['editorTasks'], JSON_UNESCAPED_UNICODE)) : null,
                $data['deliveryDeadlineTime'] ?? null,
                (float) ($data['distanceKm'] ?? 0),
                (float) ($data['totalDistanceKm'] ?? 0),
                (int) ($data['drivingDurationMinutes'] ?? 0),
                (int) ($data['roundTripDurationMinutes'] ?? 0),
                (float) ($data['estimatedFuelLiters'] ?? 0),
                (float) ($data['estimatedFuelCost'] ?? 0),
                !empty($data['routeCoordinates']) ? json_encode($data['routeCoordinates']) : null,
                !empty($data['returnCoordinates']) ? json_encode($data['returnCoordinates']) : null,
                $data['notes'] ?? null,
                $existing['recurrence_id'],
                $data['date'] ?? date('Y-m-d'),
                $id
            ]);
            $seriesCount = $stmtUpSeries->rowCount();
            logAudit('UPDATE_MISSION_SERIES', 'MISSIONS', $id, "{$seriesCount} ocorrências futuras da série recorrente foram atualizadas.", $user['id'], $user['name']);
        }

        $db->commit();

        $actionName = $existing ? 'UPDATE_MISSION' : 'CREATE_MISSION';
        $auditMsg = $existing
            ? "Missão '{$description}' (#{$id}) atualizada. Status: " . ($data['missionStatus'] ?? 'Agendada')
            : "Nova missão criada: '{$description}' (#{$id})" . ($isRecurring ? " [Recorrente - " . count($createdMissions) . " ocorrências adicionais]" : "") . ".";

        logAudit($actionName, 'MISSIONS', $id, $auditMsg, $user['id'], $user['name']);
        bumpSyncVersion("mission_{$id}");

        // Dispara mensagem automática de comunicado para que toda a equipe receba na Central de Notificações
        if (!$existing) {
            try {
                $msgId = 'msg-mis-' . substr(md5($id . microtime()), 0, 10);
                $msgCode = !empty($code) ? "#{$code}" : "#{$id}";
                $msgTitle = "📅 Nova Missão Cadastrada: {$msgCode}";
                $destLoc = !empty($data['locationName']) ? $data['locationName'] : (!empty($data['address']) ? $data['address'] : 'Local Definido');
                $depTime = !empty($data['departureTime']) ? " Saída prevista às {$data['departureTime']}." : "";
                $msgBody = "Nova pauta criada: '{$description}' com destino a {$destLoc}.{$depTime}";

                $colsSM = [];
                try {
                    $stCols = $db->query("SHOW COLUMNS FROM system_messages");
                    while ($cRow = $stCols->fetch()) {
                        $colsSM[strtolower($cRow['Field'])] = true;
                    }
                } catch (Exception $eCols) {
                }

                $hasDismissedCol = isset($colsSM['dismissed_by']);
                if ($hasDismissedCol) {
                    $stmtMsg = $db->prepare("
                    INSERT INTO system_messages (
                        id, sender_id, sender_name, sender_role, recipient_type, recipient_id, recipient_name, title, message, priority, read_by, dismissed_by, created_at
                    ) VALUES (
                        ?, ?, ?, 'Gestor/Admin', 'ALL', NULL, NULL, ?, ?, 'NORMAL', '[]', '[]', NOW()
                    )
                ");
                    $stmtMsg->execute([$msgId, $user['id'], $user['name'], $msgTitle, $msgBody]);
                } else {
                    $stmtMsg = $db->prepare("
                    INSERT INTO system_messages (
                        id, sender_id, sender_name, sender_role, recipient_type, recipient_id, recipient_name, title, message, priority, read_by, created_at
                    ) VALUES (
                        ?, ?, ?, 'Gestor/Admin', 'ALL', NULL, NULL, ?, ?, 'NORMAL', '[]', NOW()
                    )
                ");
                    $stmtMsg->execute([$msgId, $user['id'], $user['name'], $msgTitle, $msgBody]);
                }
            } catch (Exception $eMsg) {
                error_log('[GestorMF Auto Message Mission] ' . $eMsg->getMessage());
            }
        }

        $nowUpdated = date('Y-m-d H:i:s');
        $newVersion = $existing ? ($dbVersion + 1) : 1;
        jsonResponse([
            'success' => true,
            'message' => $isRecurring && count($createdMissions) > 0
                ? "Missão e " . (count($createdMissions) + 1) . " agendamentos recorrentes salvos com sucesso!"
                : 'Missão salva com sucesso!',
            'id' => $id,
            'version' => $newVersion,
            'updatedAt' => $nowUpdated,
            'createdMissions' => $createdMissions,
            'recurrenceId' => $recurrenceId
        ]);
    } catch (Exception $e) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }

        // Auto-cura de banco se faltar alguma coluna ou tabela no MySQL do servidor
        $errMsg = $e->getMessage();
        $isMissingColOrTable = ($e instanceof PDOException) && (
            $e->getCode() === '42S22' ||
            $e->getCode() === '42S02' ||
            strpos($errMsg, 'Unknown column') !== false ||
            strpos($errMsg, "Table doesn't exist") !== false
        );

        if ($isMissingColOrTable && !defined('GESTORMF_MISSION_RETRY_DONE')) {
            define('GESTORMF_MISSION_RETRY_DONE', true);
            try {
                require_once __DIR__ . '/schema.php';
                runDatabaseInstallation($db);

                $db->beginTransaction();
                $stmtRetry = $db->prepare($sql);
                $stmtRetry->execute($saveParams);
                $db->commit();

                $actionName = $existing ? 'UPDATE_MISSION' : 'CREATE_MISSION';
                $auditMsg = $existing
                    ? "Missão '{$description}' (#{$id}) atualizada. Status: " . ($data['missionStatus'] ?? 'Agendada')
                    : "Nova missão criada: '{$description}' (#{$id}).";

                logAudit($actionName, 'MISSIONS', $id, $auditMsg, $user['id'], $user['name']);
                bumpSyncVersion("mission_{$id}");

                $nowUpdated = date('Y-m-d H:i:s');
                $newVersion = $existing ? (($dbVersion ?? 1) + 1) : 1;
                jsonResponse([
                    'success' => true,
                    'message' => 'Missão salva com sucesso após auto-recuperação do banco!',
                    'id' => $id,
                    'version' => $newVersion,
                    'updatedAt' => $nowUpdated
                ]);
                exit;
            } catch (Exception $e2) {
                if ($db->inTransaction()) {
                    $db->rollBack();
                }
                $e = $e2;
            }
        }

        $incidentCode = 'ERR-MIS-' . bin2hex(random_bytes(4));
        error_log("[GestorMF Incident {$incidentCode}] Erro ao salvar missão: " . $e->getMessage());
        $displayError = ($user['role'] === 'ADMIN')
            ? "Erro no servidor ao processar missão (Protocolo {$incidentCode}): " . $e->getMessage()
            : "Erro interno no servidor ao processar missão (Protocolo: {$incidentCode}).";
        jsonResponse(['success' => false, 'error' => $displayError, 'incidentCode' => $incidentCode], 500);
    }
}

// ------------------------------------------------------------------------------
// EXCLUIR MISSÃO (DELETE - Administrador e Gestor)
// ------------------------------------------------------------------------------
if ($method === 'DELETE') {
    $user = requireAuth(['ADMIN', 'MANAGER']);
    $id = $_GET['id'] ?? '';
    if (empty($id)) {
        $input = getJsonInput();
        $id = $input['id'] ?? '';
    }

    if (empty($id)) {
        jsonResponse(['success' => false, 'error' => 'ID da missão não informado.'], 400);
    }

    $deleteSeries = !empty($_GET['deleteSeries']) || !empty($_GET['deleteAllRecurring']);

    $stmtGet = $db->prepare("SELECT description, recurrence_id, date FROM missions WHERE id = ?");
    $stmtGet->execute([$id]);
    $mis = $stmtGet->fetch();

    if ($mis && $deleteSeries && !empty($mis['recurrence_id'])) {
        $stmtDel = $db->prepare("DELETE FROM missions WHERE recurrence_id = ? AND date >= ?");
        $stmtDel->execute([$mis['recurrence_id'], $mis['date']]);
        $deletedCount = $stmtDel->rowCount();
        logAudit('DELETE_MISSION_SERIES', 'MISSIONS', $id, "Série recorrente da missão '{$mis['description']}' excluída ({$deletedCount} ocorrências).", $user['id'], $user['name']);
        jsonResponse([
            'success' => true,
            'message' => "{$deletedCount} agendamentos da série recorrente foram excluídos com sucesso.",
            'deletedCount' => $deletedCount,
            'deleteSeries' => true,
            'recurrenceId' => $mis['recurrence_id']
        ]);
    } else {
        $stmtDel = $db->prepare("DELETE FROM missions WHERE id = ?");
        $stmtDel->execute([$id]);
        $desc = $mis ? $mis['description'] : $id;
        logAudit('DELETE_MISSION', 'MISSIONS', $id, "Missão '{$desc}' excluída.", $user['id'], $user['name']);
        jsonResponse(['success' => true, 'message' => 'Missão excluída com sucesso.']);
    }
}

jsonResponse(['error' => 'Método não suportado.'], 405);
