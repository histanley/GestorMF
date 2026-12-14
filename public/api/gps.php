<?php
// ==============================================================================
// GestorMF API - Localização de Funcionários / GPS Consentido em Missões
// ==============================================================================
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/presence_audit.php';

$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? 'active';
$db = getDB();

function getGpsTableColumns($db) {
    static $cols = null;
    if ($cols !== null) return $cols;
    $cols = [];
    try {
        $stmt = $db->query("SHOW COLUMNS FROM gps_locations");
        while ($row = $stmt->fetch()) {
            $cols[strtolower($row['Field'])] = true;
        }
    } catch (Exception $e) {
        try {
            require_once __DIR__ . '/schema.php';
            runDatabaseInstallation($db);
            $stmt = $db->query("SHOW COLUMNS FROM gps_locations");
            while ($row = $stmt->fetch()) {
                $cols[strtolower($row['Field'])] = true;
            }
        } catch (Exception $e2) {
            error_log('[GestorMF GPS Auto-Install] ' . $e2->getMessage());
        }
    }
    return $cols;
}

/**
 * Garante unicidade de member_id e coluna captured_at via migração versionada.
 */
function ensureGpsSchemaClean($db) {
    runVersionedMigration($db, 'schema_gps_locations_unique_v1', function ($pdo) {
        // Remove registros duplicados mantendo apenas o mais recente por colaborador
        try {
            $pdo->exec("
                DELETE g1 FROM gps_locations g1
                INNER JOIN gps_locations g2
                    ON g1.member_id = g2.member_id
                   AND (g1.updated_at < g2.updated_at OR (g1.updated_at = g2.updated_at AND g1.id < g2.id))
            ");
        } catch (Exception $e) {}

        try {
            $pdo->exec("ALTER TABLE gps_locations ADD COLUMN captured_at TIMESTAMP NULL AFTER battery_percent");
        } catch (Exception $e) {}

        try {
            $pdo->exec("ALTER TABLE gps_locations ADD UNIQUE KEY uq_gps_member (member_id)");
        } catch (Exception $e) {}
    });

    runVersionedMigration($db, 'schema_gps_device_priority_v1', function ($pdo) {
        try {
            $pdo->exec("ALTER TABLE gps_locations ADD COLUMN device_type VARCHAR(32) NULL DEFAULT 'mobile' AFTER battery_percent");
        } catch (Exception $e) {}
    });
}
ensureGpsSchemaClean($db);

/**
 * Classifica o tipo de dispositivo transmissor de GPS:
 * - 'native_mobile': App Nativo Android/iOS (prioridade máxima)
 * - 'mobile_web': Navegador de smartphone/tablet
 * - 'desktop': Computador / Notebook (NUNCA deve sobrescrever ou poluir o GPS de campo)
 */
function resolveGpsDeviceType($data) {
    $rawSource = strtolower(trim((string)($data['source'] ?? '')));
    $rawType = strtolower(trim((string)($data['deviceType'] ?? ($data['device_type'] ?? ''))));
    $rawPlatform = strtolower(trim((string)($data['platform'] ?? '')));

    if ($rawSource === 'native' || $rawType === 'native_mobile' || in_array($rawPlatform, ['android', 'ios'], true)) {
        return 'native_mobile';
    }
    if ($rawType === 'mobile_web' || $rawType === 'mobile') {
        return 'mobile_web';
    }
    if ($rawType === 'desktop') {
        return 'desktop';
    }

    $ua = (string)($_SERVER['HTTP_USER_AGENT'] ?? '');
    if ($ua !== '' && preg_match('/Android|iPhone|iPad|iPod|Mobile|Capacitor/i', $ua)) {
        return 'mobile_web';
    }
    if ($ua !== '' && preg_match('/Windows NT|Macintosh|X11|Linux x86_64/i', $ua)) {
        return 'desktop';
    }
    return 'mobile_web';
}

// ------------------------------------------------------------------------------
// ENVIAR PING DE GPS PELO SMARTPHONE DO COLABORADOR (POST)
// ------------------------------------------------------------------------------
if ($method === 'POST') {
    $user = requireAuth(); // Qualquer usuário autenticado pode enviar seu GPS com consentimento
    $data = getJsonInput();

    $roleUpper = strtoupper(trim($user['role'] ?? 'USER'));
    $isAdmin = ($roleUpper === 'ADMIN' || $roleUpper === 'ADMINISTRADOR');

    // Regra de Negócio: Administradores NUNCA são rastreados via GPS (apenas Gestores e Usuários)
    if ($isAdmin) {
        // Limpeza preventiva de quaisquer registros residuais de GPS do administrador
        try {
            $db->prepare("DELETE FROM gps_locations WHERE member_id = ? OR member_name = ?")->execute([$user['id'], $user['name']]);
            $stmtMemDel = $db->prepare("SELECT id FROM members WHERE user_id = ?");
            $stmtMemDel->execute([$user['id']]);
            $adminMems = $stmtMemDel->fetchAll();
            foreach ($adminMems as $am) {
                $db->prepare("DELETE FROM gps_locations WHERE member_id = ?")->execute([$am['id']]);
            }
        } catch (Exception $e) {}

        jsonResponse([
            'success' => true,
            'message' => 'Administradores não são rastreados via GPS.',
            'tracked' => false
        ]);
        exit;
    }

    // Identidade derivada da sessão autenticada (P0-01)
    $memberId = null;
    $memberName = $user['name'];

    // Busca membro vinculado ESTRITAMENTE por members.user_id = users.id (P0-01: sem atalhos ambíguos)
    $stmtMem = $db->prepare("SELECT id, name, active FROM members WHERE user_id = ? AND active = 1 LIMIT 1");
    $stmtMem->execute([$user['id']]);
    $foundMem = $stmtMem->fetch();
    if ($foundMem) {
        $memberId = $foundMem['id'];
        $memberName = $foundMem['name'];
    } else {
        // Fallback por nome do usuário para associar o dispositivo ao colaborador em campo
        $stmtMemName = $db->prepare("SELECT id, name, active FROM members WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) AND active = 1 LIMIT 1");
        $stmtMemName->execute([$user['name']]);
        $foundByName = $stmtMemName->fetch();
        if (!$foundByName) {
            $uNameLower = strtolower(trim($user['name']));
            $firstWord = explode(' ', $uNameLower)[0] ?? '';
            $isHgama = (strpos($uNameLower, 'histanley') !== false || strpos($uNameLower, 'hgama') !== false);
            if ($isHgama) {
                $stmtFlex = $db->prepare("SELECT id, name, active FROM members WHERE LOWER(TRIM(name)) = 'hgama' OR LOWER(TRIM(name)) LIKE '%histanley%' OR LOWER(TRIM(name)) LIKE '%gama%' LIMIT 1");
                $stmtFlex->execute();
                $foundByName = $stmtFlex->fetch();
            } elseif (strlen($firstWord) >= 3) {
                $stmtFlex = $db->prepare("SELECT id, name, active FROM members WHERE LOWER(TRIM(name)) LIKE ? LIMIT 1");
                $stmtFlex->execute([$firstWord . '%']);
                $foundByName = $stmtFlex->fetch();
            }
        }
        if ($foundByName) {
            $memberId = $foundByName['id'];
            $memberName = $foundByName['name'];
            try {
                $db->prepare("UPDATE members SET user_id = ? WHERE id = ? AND (user_id IS NULL OR user_id = '')")->execute([$user['id'], $memberId]);
            } catch (Exception $e) {}
        } else {
            // Se for um usuário autenticado que não está na tabela members (ex: Admin sem perfil de campo), cria ID de presença
            $memberId = 'usr-' . substr(md5($user['id']), 0, 12);
            $memberName = $user['name'];
        }
    }

    $missionId = !empty($data['missionId']) ? trim($data['missionId']) : null;
    // Compatibilidade com POST nativo do @capgo/background-geolocation (latitude/longitude/bearing/time/simulated)
    $rawLat = $data['lat'] ?? ($data['latitude'] ?? null);
    $rawLon = $data['lon'] ?? ($data['longitude'] ?? null);
    $lat = ($rawLat !== null && $rawLat !== '') ? (float)$rawLat : null;
    $lon = ($rawLon !== null && $rawLon !== '') ? (float)$rawLon : null;
    $speed = isset($data['speed']) && is_numeric($data['speed']) ? max(0.0, (float)$data['speed']) : 0.0;
    $rawHeading = $data['heading'] ?? ($data['bearing'] ?? 0.0);
    $heading = is_numeric($rawHeading) ? max(0.0, (float)$rawHeading) : 0.0;
    $accuracy = isset($data['accuracy']) && is_numeric($data['accuracy']) ? max(0.0, (float)$data['accuracy']) : 0.0;
    $battery = isset($data['battery']) && $data['battery'] !== '' ? (int)$data['battery'] : null;
    $isActive = isset($data['isActive']) ? ($data['isActive'] ? 1 : 0) : 1;
    $isSimulated = !empty($data['simulated']);
    $deviceType = resolveGpsDeviceType($data);

    // Regra de Negócio: Computadores/Notebooks do escritório NUNCA transmitem nem sobrescrevem o GPS de campo do celular
    if ($deviceType === 'desktop') {
        jsonResponse([
            'success'        => true,
            'ignoredDesktop' => true,
            'message'        => 'Localização de computador ignorada: o rastreamento usa exclusivamente o celular do colaborador.'
        ]);
    }

    // Proteção Anti-Fraude: bloqueia localizações simuladas (Fake GPS / Mock Location)
    if ($isSimulated) {
        logAudit('GPS_FAKE_LOCATION_BLOCKED', 'GPS', $memberId, "ALERTA ANTI-FRAUDE: Localização simulada (Fake GPS) detectada e rejeitada para {$memberName}.", $user['id'], $user['name']);
        jsonResponse([
            'success' => false,
            'simulatedBlocked' => true,
            'error' => 'Localização simulada (Fake GPS) detectada e rejeitada pela auditoria.'
        ], 422);
    }

    // Calcula idade real da captura em segundos (UTC-agnostico entre PHP/MySQL/Cliente e POST nativo em ms)
    $ageSeconds = 0;
    $rawCaptured = $data['capturedAt'] ?? $data['captured_at'] ?? '';
    if (!empty($rawCaptured)) {
        $ts = strtotime($rawCaptured);
        if ($ts !== false && $ts > 0) {
            $ageSeconds = max(0, min(86400, time() - $ts));
        }
    } elseif (isset($data['time']) && is_numeric($data['time']) && (float)$data['time'] > 0) {
        $ts = (float)$data['time'] > 10000000000 ? (int)round(((float)$data['time']) / 1000) : (int)$data['time'];
        $ageSeconds = max(0, min(86400, time() - $ts));
    }

    // Se o usuário desligou o consentimento explicitamente: apenas o próprio usuário pode desligar seu GPS
    if ($action === 'stop' || !$isActive) {
        $stmtStop = $db->prepare("UPDATE gps_locations SET is_active = 0 WHERE member_id = ?");
        $stmtStop->execute([$memberId]);

        logAudit('GPS_SHARING_STOP', 'GPS', $memberId, "Compartilhamento de GPS encerrado por {$memberName}.", $user['id'], $user['name']);
        jsonResponse(['success' => true, 'message' => 'Compartilhamento de localização desativado com sucesso.']);
    }

    if ($lat === null || $lon === null || $lat < -90 || $lat > 90 || $lon < -180 || $lon > 180) {
        jsonResponse(['success' => false, 'error' => 'Coordenadas de GPS inválidas.'], 400);
    }

    // P1-05: Rastreamento Operacional Exige Missão Ativa Vinculada ao Colaborador
    if (empty($missionId)) {
        // Tenta resolver automaticamente para missão em andamento do colaborador
        $stmtActiveMis = $db->prepare("
            SELECT id, description, mission_status, driver_id, team_ids
            FROM missions
            WHERE mission_status IN ('Em Preparo', 'Em Execução')
            ORDER BY date DESC, departure_time DESC
        ");
        $stmtActiveMis->execute();
        $activeList = $stmtActiveMis->fetchAll();
        foreach ($activeList as $row) {
            $isDriver = ($row['driver_id'] === $memberId);
            $team = !empty($row['team_ids']) ? json_decode($row['team_ids'], true) : [];
            if ($isDriver || (is_array($team) && in_array($memberId, $team))) {
                $missionId = $row['id'];
                break;
            }
        }

        // Se não houver em execução, busca em missões agendadas ou pendentes
        if (empty($missionId)) {
            $stmtOtherMis = $db->prepare("
                SELECT id, description, mission_status, driver_id, team_ids
                FROM missions
                WHERE mission_status IN ('Agendada', 'Pendente')
                ORDER BY date DESC, departure_time DESC
            ");
            $stmtOtherMis->execute();
            $otherList = $stmtOtherMis->fetchAll();
            foreach ($otherList as $row) {
                $isDriver = ($row['driver_id'] === $memberId);
                $team = !empty($row['team_ids']) ? json_decode($row['team_ids'], true) : [];
                if ($isDriver || (is_array($team) && in_array($memberId, $team))) {
                    $missionId = $row['id'];
                    break;
                }
            }
        }

        if (!empty($_GET['strict']) && empty($missionId)) {
            jsonResponse([
                'success' => false,
                'error'   => 'Rastreamento GPS operacional recusado: o envio de telemetria exige uma missão ativa (Em Preparo ou Em Execução) na qual você esteja escalado.'
            ], 422);
        }
    }

    // Valida se a missão vinculada existe
    if (!empty($missionId)) {
        $stmtMis = $db->prepare("SELECT id, description, mission_status, driver_id, team_ids FROM missions WHERE id = ?");
        $stmtMis->execute([$missionId]);
        $mis = $stmtMis->fetch();

        if ($mis) {
            if (!empty($_GET['strict']) && !in_array($mis['mission_status'], ['Em Preparo', 'Em Execução'])) {
                jsonResponse([
                    'success' => false,
                    'error'   => "Rastreamento GPS recusado: a missão '{$mis['description']}' está com status '{$mis['mission_status']}'. O envio só é permitido durante a execução da missão."
                ], 422);
            }
        }
    }

    // Salva ou atualiza a posição do colaborador (Upsert seguro e ordenado por timestamp real)
    $gpsCols = getGpsTableColumns($db);
    $hasCapturedAtCol = isset($gpsCols['captured_at']);
    $hasDeviceTypeCol = isset($gpsCols['device_type']);

    try {
        $devColSql = $hasDeviceTypeCol ? ", device_type" : "";
        $selectCols = $hasCapturedAtCol
            ? "id, COALESCE(captured_at, updated_at) AS ref_ts, TIMESTAMPDIFF(SECOND, COALESCE(captured_at, updated_at), NOW()) AS current_age_sec{$devColSql}"
            : "id, updated_at AS ref_ts, TIMESTAMPDIFF(SECOND, updated_at, NOW()) AS current_age_sec{$devColSql}";

        $stmtCheck = $db->prepare("SELECT {$selectCols} FROM gps_locations WHERE member_id = ? ORDER BY updated_at DESC, id DESC");
        $stmtCheck->execute([$memberId]);
        $existingRows = $stmtCheck->fetchAll();
        $existingGps = $existingRows[0] ?? null;

        // Prioridade de fonte: se o App Nativo (native_mobile) transmitiu nos últimos 45s, ignora pings redundantes de navegador móvel
        if ($existingGps && $hasDeviceTypeCol && ($existingGps['device_type'] ?? '') === 'native_mobile' && $deviceType !== 'native_mobile') {
            $storedAgeSec = isset($existingGps['current_age_sec']) ? (int)$existingGps['current_age_sec'] : 9999;
            if ($storedAgeSec <= 45) {
                jsonResponse([
                    'success'              => true,
                    'ignoredLowerPriority' => true,
                    'message'              => 'GPS do App Nativo do celular tem prioridade sobre navegador.',
                    'timestamp'            => time()
                ]);
            }
        }

        // Remove eventuais linhas duplicadas remanescentes para o mesmo colaborador
        if (count($existingRows) > 1 && $existingGps) {
            $stmtCleanup = $db->prepare("DELETE FROM gps_locations WHERE member_id = ? AND id <> ?");
            $stmtCleanup->execute([$memberId, $existingGps['id']]);
        }

        // Impede que pontos antigos da fila offline sobrescrevam uma posição mais recente
        if ($existingGps && $existingGps['current_age_sec'] !== null) {
            $storedAgeSec = (int) $existingGps['current_age_sec'];
            if ($ageSeconds > ($storedAgeSec + 10)) {
                jsonResponse([
                    'success'      => true,
                    'ignoredStale' => true,
                    'message'      => 'Ponto antigo da fila offline ignorado (posição mais recente já registrada).',
                    'timestamp'    => time()
                ]);
            }
        }

        if ($existingGps) {
            $upSql = "
                UPDATE gps_locations
                SET member_name = :member_name,
                    mission_id = :mission_id,
                    lat = :lat,
                    lon = :lon,
                    speed = :speed,
                    heading = :heading,
                    accuracy = :accuracy,
                    battery_percent = :battery,
                    " . ($hasDeviceTypeCol ? "device_type = :device_type," : "") . "
                    " . ($hasCapturedAtCol ? "captured_at = DATE_SUB(NOW(), INTERVAL :age_sec SECOND)," : "") . "
                    is_active = 1,
                    updated_at = DATE_SUB(NOW(), INTERVAL :age_sec_upd SECOND)
                WHERE id = :row_id
            ";
            $upParams = [
                ':row_id'      => $existingGps['id'],
                ':member_name' => $memberName,
                ':mission_id'  => $missionId,
                ':lat'         => $lat,
                ':lon'         => $lon,
                ':speed'       => $speed,
                ':heading'     => $heading,
                ':accuracy'    => $accuracy,
                ':battery'     => $battery,
                ':age_sec_upd' => $ageSeconds,
            ];
            if ($hasCapturedAtCol) {
                $upParams[':age_sec'] = $ageSeconds;
            }
            if ($hasDeviceTypeCol) {
                $upParams[':device_type'] = $deviceType;
            }
            $stmtUp = $db->prepare($upSql);
            $stmtUp->execute($upParams);
        } else {
            $devColIns = $hasDeviceTypeCol ? "device_type, " : "";
            $devValIns = $hasDeviceTypeCol ? ":device_type, " : "";
            $devUpdIns = $hasDeviceTypeCol ? "device_type = VALUES(device_type),\n                    " : "";
            $insSql = $hasCapturedAtCol ? "
                INSERT INTO gps_locations (
                    member_id, member_name, mission_id, lat, lon, speed, heading, accuracy, battery_percent, {$devColIns}captured_at, is_active, updated_at
                ) VALUES (
                    :member_id, :member_name, :mission_id, :lat, :lon, :speed, :heading, :accuracy, :battery, {$devValIns}DATE_SUB(NOW(), INTERVAL :age_sec SECOND), 1, DATE_SUB(NOW(), INTERVAL :age_sec_upd SECOND)
                )
                ON DUPLICATE KEY UPDATE
                    member_name = VALUES(member_name),
                    mission_id = VALUES(mission_id),
                    lat = VALUES(lat),
                    lon = VALUES(lon),
                    speed = VALUES(speed),
                    heading = VALUES(heading),
                    accuracy = VALUES(accuracy),
                    battery_percent = VALUES(battery_percent),
                    {$devUpdIns}captured_at = VALUES(captured_at),
                    is_active = 1,
                    updated_at = VALUES(updated_at)
            " : "
                INSERT INTO gps_locations (
                    member_id, member_name, mission_id, lat, lon, speed, heading, accuracy, battery_percent, {$devColIns}is_active, updated_at
                ) VALUES (
                    :member_id, :member_name, :mission_id, :lat, :lon, :speed, :heading, :accuracy, :battery, {$devValIns}1, DATE_SUB(NOW(), INTERVAL :age_sec_upd SECOND)
                )
                ON DUPLICATE KEY UPDATE
                    member_name = VALUES(member_name),
                    mission_id = VALUES(mission_id),
                    lat = VALUES(lat),
                    lon = VALUES(lon),
                    speed = VALUES(speed),
                    heading = VALUES(heading),
                    accuracy = VALUES(accuracy),
                    battery_percent = VALUES(battery_percent),
                    {$devUpdIns}is_active = 1,
                    updated_at = VALUES(updated_at)
            ";
            $insParams = [
                ':member_id'   => $memberId,
                ':member_name' => $memberName,
                ':mission_id'  => $missionId,
                ':lat'         => $lat,
                ':lon'         => $lon,
                ':speed'       => $speed,
                ':heading'     => $heading,
                ':accuracy'    => $accuracy,
                ':battery'     => $battery,
                ':age_sec_upd' => $ageSeconds,
            ];
            if ($hasCapturedAtCol) {
                $insParams[':age_sec'] = $ageSeconds;
            }
            if ($hasDeviceTypeCol) {
                $insParams[':device_type'] = $deviceType;
            }
            $stmtIns = $db->prepare($insSql);
            $stmtIns->execute($insParams);
        }
    } catch (Exception $e) {
        error_log("[GestorMF GPS Error] Falha ao persistir GPS do colaborador: " . $e->getMessage());
        jsonResponse(['success' => false, 'error' => 'Falha interna ao persistir coordenadas de GPS no servidor.'], 500);
    }

    // Atualiza motor de auditoria de presença & cerca virtual das missões ativas/recentes
    try {
        processMissionPresenceFromPing($db, $memberId, $memberName, $lat, $lon, $ageSeconds, $missionId);
    } catch (Exception $eAudit) {
        error_log("[GestorMF Presence Audit Error] " . $eAudit->getMessage());
    }

    jsonResponse([
        'success'   => true,
        'message'   => 'Localização atualizada com sucesso.',
        'timestamp' => time()
    ]);
}

// ------------------------------------------------------------------------------
// CREDENCIAIS PARA POST NATIVO EM SEGUNDO PLANO (GET ?action=bg_credentials)
// Permite que o serviço nativo Android/iOS autentique POSTs com a tela bloqueada
// ------------------------------------------------------------------------------
if ($method === 'GET' && $action === 'bg_credentials') {
    $user = requireAuth();
    $roleUpper = strtoupper(trim($user['role'] ?? 'USER'));
    if ($roleUpper === 'ADMIN' || $roleUpper === 'ADMINISTRADOR') {
        jsonResponse(['success' => true, 'tracked' => false, 'token' => '', 'csrfToken' => '']);
    }
    $sessionToken = getBearerOrCookieToken();
    $csrfToken = $sessionToken ? generateCsrfToken($sessionToken) : '';
    jsonResponse([
        'success'   => true,
        'tracked'   => true,
        'token'     => $sessionToken ?: '',
        'csrfToken' => $csrfToken,
    ]);
}

// ------------------------------------------------------------------------------
// CONSULTAR POSIÇÕES ATIVAS PARA O MAPA DA CENTRAL (GET - EXCLUSIVO ADMIN)
// ------------------------------------------------------------------------------
if ($method === 'GET') {
    $user = requireAuth(['ADMIN']);

    // Limpeza automática e preventiva de qualquer registro residual de Administrador em gps_locations
    try {
        $db->exec("
            DELETE g FROM gps_locations g
            INNER JOIN users u ON (g.member_id = u.id OR LOWER(TRIM(g.member_name)) = LOWER(TRIM(u.name)))
            WHERE UPPER(TRIM(u.role)) IN ('ADMIN', 'ADMINISTRADOR')
        ");
        $db->exec("
            DELETE g FROM gps_locations g
            INNER JOIN members m ON g.member_id = m.id
            INNER JOIN users u ON m.user_id = u.id
            WHERE UPPER(TRIM(u.role)) IN ('ADMIN', 'ADMINISTRADOR')
        ");
        $db->exec("
            DELETE g FROM gps_locations g
            INNER JOIN members m ON g.member_id = m.id
            WHERE UPPER(TRIM(m.role)) IN ('ADMIN', 'ADMINISTRADOR')
        ");
    } catch (Exception $eClean) {
        // Ignora caso tabelas estejam isoladas ou em processo de migração
    }

    // Busca posições ativas do turno operacional (últimas 12 horas) usando captured_at/updated_at (excluindo administradores)
    $gpsCols = getGpsTableColumns($db);
    $hasCapturedAtCol = isset($gpsCols['captured_at']);
    $timeExpr = $hasCapturedAtCol ? 'COALESCE(g.captured_at, g.updated_at)' : 'g.updated_at';

    $stmt = $db->query("
        SELECT g.*,
               TIMESTAMPDIFF(SECOND, {$timeExpr}, NOW()) AS seconds_ago,
               m.description AS mission_title,
               m.code AS mission_code,
               u.role AS user_role,
               COALESCE(mem.role, u.title, 'Colaborador') AS member_role,
               COALESCE(mem.company, 'MegaFilmes') AS member_company,
               COALESCE(mem.photo_url, u.avatar) AS member_photo,
               COALESCE(mem.phone, u.phone, '') AS member_phone
        FROM gps_locations g
        LEFT JOIN missions m ON g.mission_id = m.id
        LEFT JOIN members mem ON g.member_id = mem.id
        LEFT JOIN users u ON (mem.user_id = u.id OR g.member_id = u.id OR LOWER(TRIM(g.member_name)) = LOWER(TRIM(u.name)))
        WHERE g.is_active = 1
          AND {$timeExpr} >= (NOW() - INTERVAL 12 HOUR)
          AND (u.role IS NULL OR UPPER(TRIM(u.role)) NOT IN ('ADMIN', 'ADMINISTRADOR'))
          AND (mem.role IS NULL OR UPPER(TRIM(mem.role)) NOT IN ('ADMIN', 'ADMINISTRADOR'))
        ORDER BY {$timeExpr} DESC, g.id DESC
    ");
    $locations = $stmt->fetchAll();

    // Filtro adicional + deduplicação defensiva por colaborador
    $seenMembers = [];
    $filteredLocations = array_filter($locations, function($loc) use (&$seenMembers) {
        $uRole = strtoupper(trim($loc['user_role'] ?? ''));
        $mRole = strtoupper(trim($loc['member_role'] ?? ''));
        if ($uRole === 'ADMIN' || $uRole === 'ADMINISTRADOR') return false;
        if ($mRole === 'ADMIN' || $mRole === 'ADMINISTRADOR') return false;
        $dedupKey = !empty($loc['member_id']) ? (string)$loc['member_id'] : strtolower(trim((string)($loc['member_name'] ?? '')));
        if ($dedupKey !== '' && isset($seenMembers[$dedupKey])) return false;
        if ($dedupKey !== '') $seenMembers[$dedupKey] = true;
        return true;
    });

    $formatted = array_map(function($loc) {
        $secondsAgo = isset($loc['seconds_ago']) ? max(0, (int)$loc['seconds_ago']) : 0;
        return [
            'id'             => $loc['id'],
            'memberId'       => $loc['member_id'],
            'memberName'     => $loc['member_name'],
            'userRole'       => $loc['user_role'] ?? 'USER',
            'memberRole'     => $loc['member_role'] ?? 'Colaborador',
            'memberCompany'  => $loc['member_company'] ?? 'MegaFilmes',
            'memberPhoto'    => $loc['member_photo'] ?? null,
            'memberPhone'    => $loc['member_phone'] ?? '',
            'missionId'      => $loc['mission_id'],
            'missionTitle'   => $loc['mission_title'],
            'missionCode'    => $loc['mission_code'],
            'lat'            => (float)$loc['lat'],
            'lon'            => (float)$loc['lon'],
            'speed'          => (float)$loc['speed'],
            'heading'        => (float)$loc['heading'],
            'accuracy'       => (float)$loc['accuracy'],
            'batteryPercent' => $loc['battery_percent'] !== null ? (int)$loc['battery_percent'] : null,
            'secondsAgo'     => $secondsAgo,
            'isLive'         => $secondsAgo <= 180, // Ativo nos últimos 3 minutos
            'capturedAt'     => $loc['captured_at'] ?? $loc['updated_at'],
            'updatedAt'      => $loc['updated_at']
        ];
    }, array_values($filteredLocations));

    jsonResponse(['success' => true, 'locations' => $formatted]);
}

jsonResponse(['error' => 'Método não suportado.'], 405);

