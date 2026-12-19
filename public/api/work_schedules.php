<?php
// ==============================================================================
// GestorMF API - Escala Semanal Comercial (Folga Segunda <-> Trabalho Sábado)
// Regra Trabalhista Brasil 2027 (a partir de 04/01/2027)
// ==============================================================================
require_once __DIR__ . '/config.php';

$method = $_SERVER['REQUEST_METHOD'];
$action = trim($_GET['action'] ?? '');
$db = getDB();

function ensureWorkSchedulesTable($db)
{
    runVersionedMigration($db, 'schema_weekly_work_scales_v1', function ($pdo) {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS weekly_work_scales (
                week_start_date DATE PRIMARY KEY,
                monday_off_member_ids LONGTEXT NOT NULL,
                notes TEXT NULL,
                updated_by VARCHAR(120) NULL,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");
    });
}

function isManagerOrAdminScheduleUser($user)
{
    $role = strtolower(trim((string) ($user['role'] ?? '')));
    return in_array($role, ['admin', 'administrador', 'manager', 'gestor'], true);
}

ensureWorkSchedulesTable($db);

// 1. LISTAR TODAS AS ESCALAS SEMANAIS (GET ?action=list ou padrão)
if ($method === 'GET' && ($action === '' || $action === 'list')) {
    requireAuth();

    $stmt = $db->query("SELECT * FROM weekly_work_scales ORDER BY week_start_date ASC");
    $rows = $stmt ? $stmt->fetchAll(PDO::FETCH_ASSOC) : [];

    $schedules = [];
    foreach ($rows as $row) {
        $ids = json_decode($row['monday_off_member_ids'] ?? '[]', true);
        if (!is_array($ids)) $ids = [];
        $schedules[] = [
            'weekStartDate' => $row['week_start_date'],
            'mondayOffMemberIds' => array_values(array_unique(array_map('strval', $ids))),
            'notes' => $row['notes'] ?? '',
            'updatedBy' => $row['updated_by'] ?? '',
            'updatedAt' => $row['updated_at'] ?? null,
        ];
    }

    jsonResponse([
        'success' => true,
        'startDatePolicy' => '2027-01-04',
        'schedules' => $schedules,
    ]);
}

// 2. SALVAR ESCALA DE UMA SEMANA (POST ?action=save)
if ($method === 'POST' && ($action === '' || $action === 'save')) {
    $user = requireAuth();
    if (!isManagerOrAdminScheduleUser($user)) {
        jsonError('Apenas Gestores e Administradores podem alterar a escala semanal.', 403);
    }

    $data = getJsonInput();
    $weekStartDate = trim((string) ($data['weekStartDate'] ?? $data['week_start_date'] ?? ''));
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $weekStartDate)) {
        jsonError('Data da segunda-feira da semana inválida (use YYYY-MM-DD).', 422);
    }

    $rawIds = $data['mondayOffMemberIds'] ?? $data['monday_off_member_ids'] ?? [];
    $cleanIds = [];
    if (is_array($rawIds)) {
        foreach ($rawIds as $mid) {
            $s = trim((string) $mid);
            if ($s !== '' && !in_array($s, $cleanIds, true)) {
                $cleanIds[] = $s;
            }
        }
    }

    $notes = trim((string) ($data['notes'] ?? ''));
    $actor = $user['name'] ?? ($user['username'] ?? 'Gestão');

    $stmt = $db->prepare("
        INSERT INTO weekly_work_scales (week_start_date, monday_off_member_ids, notes, updated_by)
        VALUES (?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
            monday_off_member_ids = VALUES(monday_off_member_ids),
            notes = VALUES(notes),
            updated_by = VALUES(updated_by),
            updated_at = CURRENT_TIMESTAMP
    ");
    $stmt->execute([
        $weekStartDate,
        json_encode($cleanIds, JSON_UNESCAPED_UNICODE),
        $notes !== '' ? $notes : null,
        $actor,
    ]);

    jsonResponse([
        'success' => true,
        'schedule' => [
            'weekStartDate' => $weekStartDate,
            'mondayOffMemberIds' => $cleanIds,
            'notes' => $notes,
            'updatedBy' => $actor,
            'updatedAt' => date('Y-m-d H:i:s'),
        ],
        'message' => 'Escala semanal salva com sucesso!',
    ]);
}

jsonError('Ação ou método não suportado.', 405);
