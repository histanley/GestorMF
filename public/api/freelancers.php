<?php
// ==============================================================================
// GestorMF API - Banco de Dados & Avaliações de Freelancers (Admin / Gestor)
// ==============================================================================
require_once __DIR__ . '/config.php';

$method = $_SERVER['REQUEST_METHOD'];
$action = trim($_GET['action'] ?? '');
$db = getDB();

function ensureFreelancersTables($db)
{
    runVersionedMigration($db, 'schema_freelancers_v1', function ($pdo) {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS freelancers (
                id VARCHAR(64) PRIMARY KEY,
                name VARCHAR(191) NOT NULL,
                phone VARCHAR(64) NULL,
                email VARCHAR(191) NULL,
                pix_key VARCHAR(191) NULL,
                photo_url LONGTEXT NULL,
                specialties_json TEXT NULL,
                daily_rate DECIMAL(10, 2) DEFAULT 0.00,
                notes TEXT NULL,
                active TINYINT(1) NOT NULL DEFAULT 1,
                created_by VARCHAR(120) NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_freelancer_active_name (active, name)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");

        $pdo->exec("
            CREATE TABLE IF NOT EXISTS freelancer_reviews (
                id VARCHAR(64) PRIMARY KEY,
                freelancer_id VARCHAR(64) NOT NULL,
                mission_id VARCHAR(64) NULL,
                mission_code VARCHAR(64) NULL,
                mission_title VARCHAR(255) NULL,
                rating TINYINT NOT NULL DEFAULT 5,
                comment TEXT NULL,
                reviewer_id VARCHAR(64) NULL,
                reviewer_name VARCHAR(191) NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_fr_rev_freelancer (freelancer_id),
                INDEX idx_fr_rev_mission (mission_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");
    });
}

function isManagerOrAdminUser($user)
{
    $role = strtolower(trim((string) ($user['role'] ?? '')));
    return in_array($role, ['admin', 'administrador', 'manager', 'gestor'], true);
}

function formatFreelancerRow($row, $reviewsByFreelancer = [])
{
    $id = (string) ($row['id'] ?? '');
    $specialties = [];
    if (!empty($row['specialties_json'])) {
        $dec = json_decode($row['specialties_json'], true);
        if (is_array($dec)) {
            $specialties = array_values(array_filter(array_map('trim', $dec)));
        }
    }

    $revs = $reviewsByFreelancer[$id] ?? [];
    $revCount = count($revs);
    $sum = 0;
    foreach ($revs as $r) {
        $sum += (int) ($r['rating'] ?? 0);
    }
    $avgRating = $revCount > 0 ? round($sum / $revCount, 2) : 0;

    return [
        'id' => $id,
        'name' => $row['name'] ?? '',
        'phone' => $row['phone'] ?? '',
        'email' => $row['email'] ?? '',
        'pixKey' => $row['pix_key'] ?? '',
        'photoUrl' => $row['photo_url'] ?? '',
        'specialties' => $specialties,
        'dailyRate' => (float) ($row['daily_rate'] ?? 0),
        'notes' => $row['notes'] ?? '',
        'active' => (int) ($row['active'] ?? 1) === 1,
        'avgRating' => $avgRating,
        'reviewsCount' => $revCount,
        'reviews' => $revs,
        'createdBy' => $row['created_by'] ?? '',
        'createdAt' => $row['created_at'] ?? null,
        'updatedAt' => $row['updated_at'] ?? null,
    ];
}

ensureFreelancersTables($db);

// 1. LISTAR FREELANCERS + AVALIAÇÕES (GET ?action=list ou padrão)
if ($method === 'GET' && ($action === '' || $action === 'list')) {
    $user = requireAuth();
    if (!isManagerOrAdminUser($user)) {
        jsonError('Acesso restrito a Gestores e Administradores.', 403);
    }

    $stmtF = $db->query("SELECT * FROM freelancers WHERE active = 1 ORDER BY name ASC");
    $rows = $stmtF ? $stmtF->fetchAll(PDO::FETCH_ASSOC) : [];

    $stmtR = $db->query("SELECT * FROM freelancer_reviews ORDER BY created_at DESC");
    $revRows = $stmtR ? $stmtR->fetchAll(PDO::FETCH_ASSOC) : [];

    $reviewsByFreelancer = [];
    foreach ($revRows as $rr) {
        $fid = (string) ($rr['freelancer_id'] ?? '');
        if ($fid === '') continue;
        $reviewsByFreelancer[$fid][] = [
            'id' => $rr['id'],
            'freelancerId' => $fid,
            'missionId' => $rr['mission_id'] ?? '',
            'missionCode' => $rr['mission_code'] ?? '',
            'missionTitle' => $rr['mission_title'] ?? '',
            'rating' => max(1, min(5, (int) ($rr['rating'] ?? 5))),
            'comment' => $rr['comment'] ?? '',
            'reviewerId' => $rr['reviewer_id'] ?? '',
            'reviewerName' => $rr['reviewer_name'] ?? 'Gestão',
            'createdAt' => $rr['created_at'] ?? null,
        ];
    }

    $list = [];
    foreach ($rows as $row) {
        $list[] = formatFreelancerRow($row, $reviewsByFreelancer);
    }

    jsonResponse([
        'success' => true,
        'freelancers' => $list,
    ]);
}

// 2. CRIAR / ATUALIZAR FREELANCER (POST ?action=save)
if ($method === 'POST' && $action === 'save') {
    $user = requireAuth();
    if (!isManagerOrAdminUser($user)) {
        jsonError('Apenas Gestores e Administradores podem gerenciar freelancers.', 403);
    }

    $data = getJsonInput();
    $name = trim((string) ($data['name'] ?? ''));
    if ($name === '') {
        jsonError('Informe o nome do freelancer.', 422);
    }

    $id = trim((string) ($data['id'] ?? ''));
    $isNew = ($id === '');
    if ($isNew) {
        $id = 'fr-' . round(microtime(true) * 1000) . '-' . mt_rand(100, 999);
    }

    $phone = trim((string) ($data['phone'] ?? ''));
    $email = trim((string) ($data['email'] ?? ''));
    $pixKey = trim((string) ($data['pixKey'] ?? $data['pix_key'] ?? ''));
    $photoUrl = (string) ($data['photoUrl'] ?? $data['photo_url'] ?? '');
    $dailyRate = max(0, round((float) ($data['dailyRate'] ?? $data['daily_rate'] ?? 0), 2));
    $notes = trim((string) ($data['notes'] ?? ''));

    $rawSpecs = $data['specialties'] ?? [];
    $cleanSpecs = [];
    if (is_array($rawSpecs)) {
        foreach ($rawSpecs as $sp) {
            $s = trim((string) $sp);
            if ($s !== '' && !in_array($s, $cleanSpecs, true)) {
                $cleanSpecs[] = $s;
            }
        }
    }
    $specsJson = json_encode($cleanSpecs, JSON_UNESCAPED_UNICODE);

    if ($isNew) {
        $stmt = $db->prepare("
            INSERT INTO freelancers (
                id, name, phone, email, pix_key, photo_url, specialties_json, daily_rate, notes, active, created_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
        ");
        $stmt->execute([
            $id,
            $name,
            $phone !== '' ? $phone : null,
            $email !== '' ? $email : null,
            $pixKey !== '' ? $pixKey : null,
            $photoUrl !== '' ? $photoUrl : null,
            $specsJson,
            $dailyRate,
            $notes !== '' ? $notes : null,
            $user['name'] ?? ($user['username'] ?? 'Gestão'),
        ]);
    } else {
        $stmt = $db->prepare("
            UPDATE freelancers
            SET name = ?,
                phone = ?,
                email = ?,
                pix_key = ?,
                photo_url = ?,
                specialties_json = ?,
                daily_rate = ?,
                notes = ?,
                active = 1
            WHERE id = ?
        ");
        $stmt->execute([
            $name,
            $phone !== '' ? $phone : null,
            $email !== '' ? $email : null,
            $pixKey !== '' ? $pixKey : null,
            $photoUrl !== '' ? $photoUrl : null,
            $specsJson,
            $dailyRate,
            $notes !== '' ? $notes : null,
            $id,
        ]);
    }

    $stmtGet = $db->prepare("SELECT * FROM freelancers WHERE id = ? LIMIT 1");
    $stmtGet->execute([$id]);
    $savedRow = $stmtGet->fetch(PDO::FETCH_ASSOC);

    $stmtRev = $db->prepare("SELECT * FROM freelancer_reviews WHERE freelancer_id = ? ORDER BY created_at DESC");
    $stmtRev->execute([$id]);
    $revs = [];
    foreach ($stmtRev->fetchAll(PDO::FETCH_ASSOC) as $rr) {
        $revs[] = [
            'id' => $rr['id'],
            'freelancerId' => $id,
            'missionId' => $rr['mission_id'] ?? '',
            'missionCode' => $rr['mission_code'] ?? '',
            'missionTitle' => $rr['mission_title'] ?? '',
            'rating' => max(1, min(5, (int) ($rr['rating'] ?? 5))),
            'comment' => $rr['comment'] ?? '',
            'reviewerId' => $rr['reviewer_id'] ?? '',
            'reviewerName' => $rr['reviewer_name'] ?? 'Gestão',
            'createdAt' => $rr['created_at'] ?? null,
        ];
    }

    jsonResponse([
        'success' => true,
        'freelancer' => $savedRow ? formatFreelancerRow($savedRow, [$id => $revs]) : null,
        'message' => $isNew ? 'Freelancer cadastrado com sucesso!' : 'Dados do freelancer atualizados!',
    ]);
}

// 3. EXCLUIR / DESATIVAR FREELANCER (POST ?action=delete)
if ($method === 'POST' && $action === 'delete') {
    $user = requireAuth();
    if (!isManagerOrAdminUser($user)) {
        jsonError('Apenas Gestores e Administradores podem remover freelancers.', 403);
    }

    $data = getJsonInput();
    $id = trim((string) ($data['id'] ?? ''));
    if ($id === '') {
        jsonError('ID do freelancer não informado.', 422);
    }

    $stmt = $db->prepare("UPDATE freelancers SET active = 0 WHERE id = ?");
    $stmt->execute([$id]);

    jsonResponse([
        'success' => true,
        'message' => 'Freelancer removido do banco de dados.',
    ]);
}

// 4. SALVAR AVALIAÇÃO EM ESTRELAS (1 a 5) (POST ?action=save_review)
if ($method === 'POST' && $action === 'save_review') {
    $user = requireAuth();
    if (!isManagerOrAdminUser($user)) {
        jsonError('Apenas Gestores e Administradores podem avaliar freelancers.', 403);
    }

    $data = getJsonInput();
    $freelancerId = trim((string) ($data['freelancerId'] ?? $data['freelancer_id'] ?? ''));
    $rating = (int) ($data['rating'] ?? 0);

    if ($freelancerId === '') {
        jsonError('Freelancer não informado.', 422);
    }
    if ($rating < 1 || $rating > 5) {
        jsonError('A avaliação deve ser entre 1 e 5 estrelas.', 422);
    }

    $missionId = trim((string) ($data['missionId'] ?? $data['mission_id'] ?? ''));
    $missionCode = trim((string) ($data['missionCode'] ?? $data['mission_code'] ?? ''));
    $missionTitle = trim((string) ($data['missionTitle'] ?? $data['mission_title'] ?? ''));
    $comment = trim((string) ($data['comment'] ?? ''));
    $revId = 'frev-' . round(microtime(true) * 1000) . '-' . mt_rand(100, 999);

    $stmt = $db->prepare("
        INSERT INTO freelancer_reviews (
            id, freelancer_id, mission_id, mission_code, mission_title, rating, comment, reviewer_id, reviewer_name
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ");
    $stmt->execute([
        $revId,
        $freelancerId,
        $missionId !== '' ? $missionId : null,
        $missionCode !== '' ? $missionCode : null,
        $missionTitle !== '' ? $missionTitle : null,
        $rating,
        $comment !== '' ? $comment : null,
        $user['id'] ?? null,
        $user['name'] ?? ($user['username'] ?? 'Gestão'),
    ]);

    jsonResponse([
        'success' => true,
        'review' => [
            'id' => $revId,
            'freelancerId' => $freelancerId,
            'missionId' => $missionId,
            'missionCode' => $missionCode,
            'missionTitle' => $missionTitle,
            'rating' => $rating,
            'comment' => $comment,
            'reviewerId' => $user['id'] ?? '',
            'reviewerName' => $user['name'] ?? ($user['username'] ?? 'Gestão'),
            'createdAt' => date('Y-m-d H:i:s'),
        ],
        'message' => 'Avaliação registrada com sucesso!',
    ]);
}

// 5. EXCLUIR AVALIAÇÃO (POST ?action=delete_review)
if ($method === 'POST' && $action === 'delete_review') {
    $user = requireAuth();
    if (!isManagerOrAdminUser($user)) {
        jsonError('Apenas Gestores e Administradores podem remover avaliações.', 403);
    }

    $data = getJsonInput();
    $reviewId = trim((string) ($data['id'] ?? ''));
    if ($reviewId === '') {
        jsonError('ID da avaliação não informado.', 422);
    }

    $stmt = $db->prepare("DELETE FROM freelancer_reviews WHERE id = ?");
    $stmt->execute([$reviewId]);

    jsonResponse([
        'success' => true,
        'message' => 'Avaliação removida.',
    ]);
}

// 6. IMPORTAÇÃO RÁPIDA DE FREELANCERS EM LOTE (ex.: das missões já cadastradas)
if ($method === 'POST' && $action === 'import_batch') {
    $user = requireAuth();
    if (!isManagerOrAdminUser($user)) {
        jsonError('Apenas Gestores e Administradores podem importar freelancers.', 403);
    }

    $data = getJsonInput();
    $candidates = is_array($data['freelancers'] ?? null) ? $data['freelancers'] : [];
    if (count($candidates) === 0) {
        jsonResponse(['success' => true, 'imported' => 0]);
    }

    $existingStmt = $db->query("SELECT LOWER(TRIM(name)) AS lname FROM freelancers WHERE active = 1");
    $existingSet = [];
    if ($existingStmt) {
        while ($r = $existingStmt->fetch(PDO::FETCH_ASSOC)) {
            $existingSet[$r['lname']] = true;
        }
    }

    $ins = $db->prepare("
        INSERT INTO freelancers (id, name, specialties_json, active, created_by)
        VALUES (?, ?, ?, 1, ?)
    ");

    $imported = 0;
    $actor = $user['name'] ?? ($user['username'] ?? 'Gestão');
    foreach ($candidates as $idx => $cand) {
        $nm = trim((string) ($cand['name'] ?? ''));
        if ($nm === '') continue;
        $key = mb_strtolower($nm, 'UTF-8');
        if (isset($existingSet[$key])) continue;
        $existingSet[$key] = true;

        $specs = is_array($cand['specialties'] ?? null)
            ? array_values(array_unique(array_filter(array_map('trim', $cand['specialties']))))
            : [];
        $fid = 'fr-imp-' . round(microtime(true) * 1000) . '-' . $idx . '-' . mt_rand(10, 99);
        $ins->execute([
            $fid,
            $nm,
            json_encode($specs, JSON_UNESCAPED_UNICODE),
            $actor,
        ]);
        $imported++;
    }

    jsonResponse([
        'success' => true,
        'imported' => $imported,
        'message' => "{$imported} freelancer(s) importado(s) para o banco de dados.",
    ]);
}

jsonError('Ação ou método não suportado.', 405);
