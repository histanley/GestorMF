<?php
// ==============================================================================
// GestorMF API - Gestão de Viaturas & Combustível (com Auditoria & Tempo Real)
// ==============================================================================
require_once __DIR__ . '/config.php';

$method = $_SERVER['REQUEST_METHOD'];
$db = getDB();
$action = $_GET['action'] ?? '';

function ensureVehicleArchiveSchema($db) {
    $cols = [
        'is_archived' => 'TINYINT(1) NOT NULL DEFAULT 0',
        'archived_at' => 'TIMESTAMP NULL',
        'archived_by' => 'VARCHAR(150) NULL',
    ];
    foreach ($cols as $col => $def) {
        try {
            $chk = $db->query("SHOW COLUMNS FROM vehicles LIKE '{$col}'")->fetch();
            if (!$chk) {
                $db->exec("ALTER TABLE vehicles ADD COLUMN {$col} {$def}");
            }
        } catch (Exception $e) {}
    }
}

function formatVehicleRow($v) {
    $fLogs = [];
    if (!empty($v['fuel_logs'])) {
        $decoded = json_decode($v['fuel_logs'], true);
        if (is_array($decoded)) {
            $fLogs = $decoded;
        } elseif (is_string($decoded)) {
            $second = json_decode($decoded, true);
            if (is_array($second)) $fLogs = $second;
        }
    }

    return [
        'id'                 => $v['id'],
        'name'               => $v['name'],
        'plate'              => $v['plate'],
        'company'            => $v['company'],
        'type'               => $v['type'],
        'fuelType'           => $v['fuel_type'],
        'autonomyKmPerLiter' => (float)$v['autonomy_km_per_liter'],
        'tankCapacity'       => (float)$v['tank_capacity'],
        'currentFuelPercent' => (float)$v['current_fuel_percent'],
        'currentKm'          => (int)$v['current_km'],
        'status'             => $v['status'],
        'fuelLogs'           => $fLogs,
        'isArchived'         => !empty($v['is_archived']) && (int)$v['is_archived'] === 1,
        'archivedAt'         => $v['archived_at'] ?? null,
        'archivedBy'         => $v['archived_by'] ?? null,
        'createdAt'          => $v['created_at'],
        'updatedAt'          => $v['updated_at']
    ];
}

ensureVehicleArchiveSchema($db);

// LISTAR VIATURAS (GET)
if ($method === 'GET') {
    $user = requireAuth();
    $stmt = $db->query("SELECT * FROM vehicles ORDER BY name ASC");
    $raw = $stmt->fetchAll();

    $activeVehicles = [];
    $archivedVehicles = [];
    foreach ($raw as $row) {
        $formatted = formatVehicleRow($row);
        if ($formatted['isArchived']) {
            $archivedVehicles[] = $formatted;
        } else {
            $activeVehicles[] = $formatted;
        }
    }

    jsonResponse([
        'success'          => true,
        'vehicles'         => $activeVehicles,
        'archivedVehicles' => $archivedVehicles
    ]);
}

// ACTION DEDICADA: ADICIONAR REGISTRO DE ABASTECIMENTO (POST ?action=add_fuel_log) — Atômico com FOR UPDATE (DB-04)
if ($method === 'POST' && $action === 'add_fuel_log') {
    $user = requireAuth(); // Admins, Managers e Colaboradores autorizados
    $data = getJsonInput();
    $vehicleId = trim($data['vehicleId'] ?? $data['id'] ?? '');
    $log = $data['fuelLog'] ?? $data['log'] ?? null;

    if (empty($vehicleId) || empty($log) || !is_array($log)) {
        jsonResponse(['success' => false, 'error' => 'ID da viatura e dados do abastecimento são obrigatórios.'], 400);
    }

    if (empty($log['id'])) {
        $log['id'] = 'fuel-' . bin2hex(random_bytes(8));
    }
    $log['registeredById'] = $user['id'];
    $log['registeredByName'] = $user['name'];

    $db->beginTransaction();
    try {
        $stmt = $db->prepare("SELECT id, name, plate, current_km, fuel_logs FROM vehicles WHERE id = ? OR (plate = ? AND COALESCE(is_archived, 0) = 0) FOR UPDATE");
        $stmt->execute([$vehicleId, $vehicleId]);
        $veh = $stmt->fetch();

        if (!$veh) {
            $db->rollBack();
            jsonResponse(['success' => false, 'error' => 'Viatura não encontrada.'], 404);
        }

        $currentLogs = [];
        if (!empty($veh['fuel_logs'])) {
            $decoded = json_decode($veh['fuel_logs'], true);
            if (is_array($decoded)) {
                $currentLogs = $decoded;
            } elseif (is_string($decoded)) {
                $second = json_decode($decoded, true);
                if (is_array($second)) $currentLogs = $second;
            }
        }

        // Idempotência: evita duplicar o mesmo ID caso haja reenvio de rede
        $alreadyExists = false;
        foreach ($currentLogs as $existingLog) {
            if (!empty($existingLog['id']) && (string)$existingLog['id'] === (string)$log['id']) {
                $alreadyExists = true;
                break;
            }
        }

        if (!$alreadyExists) {
            $currentLogs[] = $log;
        }

        $logKm = (int)($log['km'] ?? 0);
        $newKm = max((int)$veh['current_km'], $logKm);
        $newPercent = isset($data['currentFuelPercent']) ? (float)$data['currentFuelPercent'] : null;

        if ($newPercent !== null) {
            $stmtUp = $db->prepare("UPDATE vehicles SET fuel_logs = :logs, current_km = :km, current_fuel_percent = :percent WHERE id = :id");
            $stmtUp->execute([
                ':logs'    => json_encode($currentLogs, JSON_UNESCAPED_UNICODE),
                ':km'      => $newKm,
                ':percent' => $newPercent,
                ':id'      => $veh['id']
            ]);
        } else {
            $stmtUp = $db->prepare("UPDATE vehicles SET fuel_logs = :logs, current_km = :km WHERE id = :id");
            $stmtUp->execute([
                ':logs' => json_encode($currentLogs, JSON_UNESCAPED_UNICODE),
                ':km'   => $newKm,
                ':id'   => $veh['id']
            ]);
        }

        $db->commit();
    } catch (Exception $e) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        error_log('[GestorMF Fuel Log Error] ' . $e->getMessage());
        jsonResponse(['success' => false, 'error' => 'Falha transacional ao registrar abastecimento: ' . $e->getMessage()], 500);
    }

    $liters = $log['liters'] ?? 0;
    $amount = $log['amountSpent'] ?? 0;
    logAudit('ADD_FUEL_LOG', 'FLEET', $vehicleId, "Abastecimento de {$liters}L (R$ {$amount}) registrado na viatura {$veh['name']} ({$veh['plate']}) por {$user['name']}.", $user['id'], $user['name']);
    bumpSyncVersion("fuel_{$vehicleId}");

    jsonResponse([
        'success'   => true,
        'message'   => 'Abastecimento gravado com sucesso no servidor!',
        'vehicleId' => $vehicleId,
        'fuelLogs'  => $currentLogs,
        'currentKm' => $newKm
    ]);
}

// ACTION DEDICADA: EXCLUIR REGISTRO DE ABASTECIMENTO (POST ?action=delete_fuel_log) — Atômico com FOR UPDATE (DB-04)
if ($method === 'POST' && $action === 'delete_fuel_log') {
    $user = requireAuth(['ADMIN', 'MANAGER']);
    $data = getJsonInput();
    $vehicleId = trim($data['vehicleId'] ?? $data['id'] ?? '');
    $logId = trim($data['fuelLogId'] ?? $data['logId'] ?? '');

    if (empty($vehicleId) || empty($logId)) {
        jsonResponse(['success' => false, 'error' => 'ID da viatura e ID do abastecimento são obrigatórios.'], 400);
    }

    $db->beginTransaction();
    try {
        $stmt = $db->prepare("SELECT id, name, plate, fuel_logs FROM vehicles WHERE id = ? OR (plate = ? AND COALESCE(is_archived, 0) = 0) FOR UPDATE");
        $stmt->execute([$vehicleId, $vehicleId]);
        $veh = $stmt->fetch();

        if (!$veh) {
            $db->rollBack();
            jsonResponse(['success' => false, 'error' => 'Viatura não encontrada.'], 404);
        }

        $currentLogs = [];
        if (!empty($veh['fuel_logs'])) {
            $decoded = json_decode($veh['fuel_logs'], true);
            if (is_array($decoded)) {
                $currentLogs = $decoded;
            } elseif (is_string($decoded)) {
                $second = json_decode($decoded, true);
                if (is_array($second)) $currentLogs = $second;
            }
        }

        $filteredLogs = array_values(array_filter($currentLogs, function($l) use ($logId) {
            return (string)($l['id'] ?? '') !== (string)$logId;
        }));

        $stmtUp = $db->prepare("UPDATE vehicles SET fuel_logs = :logs WHERE id = :id");
        $stmtUp->execute([
            ':logs' => !empty($filteredLogs) ? json_encode($filteredLogs, JSON_UNESCAPED_UNICODE) : null,
            ':id'   => $veh['id']
        ]);

        $db->commit();
    } catch (Exception $e) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        error_log('[GestorMF Delete Fuel Log Error] ' . $e->getMessage());
        jsonResponse(['success' => false, 'error' => 'Falha transacional ao excluir abastecimento.'], 500);
    }

    logAudit('DELETE_FUEL_LOG', 'FLEET', $vehicleId, "Registro de abastecimento {$logId} excluído na viatura {$veh['name']} ({$veh['plate']}) por {$user['name']}.", $user['id'], $user['name']);
    bumpSyncVersion("fuel_del_{$vehicleId}");

    jsonResponse([
        'success'   => true,
        'message'   => 'Abastecimento excluído com sucesso!',
        'vehicleId' => $vehicleId,
        'fuelLogs'  => $filteredLogs
    ]);
}

// SALVAR OU ATUALIZAR VIATURA (POST / PUT)
if ($method === 'POST' || $method === 'PUT') {
    $user = requireAuth(['ADMIN', 'MANAGER']);
    $data = getJsonInput();

    $id = trim($data['id'] ?? '');
    if (empty($id)) {
        $id = 'v-' . bin2hex(random_bytes(8));
    }

    $name = trim($data['name'] ?? '');
    $plate = strtoupper(trim($data['plate'] ?? ''));

    if (empty($name) || empty($plate)) {
        jsonResponse(['success' => false, 'error' => 'Nome do veículo e placa são obrigatórios.'], 400);
    }

    $stmtCheck = $db->prepare("SELECT id, name FROM vehicles WHERE id = ?");
    $stmtCheck->execute([$id]);
    $existing = $stmtCheck->fetch();

    $fuelLogsPayload = null;
    if (isset($data['fuelLogs']) && is_array($data['fuelLogs']) && !empty($data['fuelLogs'])) {
        $fuelLogsPayload = json_encode(array_values($data['fuelLogs']), JSON_UNESCAPED_UNICODE);
    } elseif ($existing) {
        // Se a requisição não enviou fuelLogs explicitamente, mantém o que já existia no banco
        $stmtExistingLogs = $db->prepare("SELECT fuel_logs FROM vehicles WHERE id = ?");
        $stmtExistingLogs->execute([$id]);
        $rowLogs = $stmtExistingLogs->fetch();
        $fuelLogsPayload = $rowLogs['fuel_logs'] ?? null;
    }

    $sql = "
        INSERT INTO vehicles (
            id, name, plate, company, type, fuel_type,
            autonomy_km_per_liter, tank_capacity, current_fuel_percent,
            current_km, status, fuel_logs
        ) VALUES (
            :id, :name, :plate, :company, :type, :fuel_type,
            :autonomy_km_per_liter, :tank_capacity, :current_fuel_percent,
            :current_km, :status, :fuel_logs
        )
        ON DUPLICATE KEY UPDATE
            name = VALUES(name),
            plate = VALUES(plate),
            company = VALUES(company),
            type = VALUES(type),
            fuel_type = VALUES(fuel_type),
            autonomy_km_per_liter = VALUES(autonomy_km_per_liter),
            tank_capacity = VALUES(tank_capacity),
            current_fuel_percent = VALUES(current_fuel_percent),
            current_km = VALUES(current_km),
            status = VALUES(status),
            fuel_logs = VALUES(fuel_logs)
    ";

    $stmtSave = $db->prepare($sql);
    $stmtSave->execute([
        ':id'                    => $id,
        ':name'                  => $name,
        ':plate'                 => $plate,
        ':company'               => $data['company'] ?? 'MegaFilmes',
        ':type'                  => $data['type'] ?? '',
        ':fuel_type'             => $data['fuelType'] ?? 'Gasolina',
        ':autonomy_km_per_liter' => (float)($data['autonomyKmPerLiter'] ?? 10.0),
        ':tank_capacity'         => (float)($data['tankCapacity'] ?? 50.0),
        ':current_fuel_percent'  => (float)($data['currentFuelPercent'] ?? 100.0),
        ':current_km'            => (int)($data['currentKm'] ?? 0),
        ':status'                => $data['status'] ?? 'Disponível',
        ':fuel_logs'             => $fuelLogsPayload
    ]);

    $actionName = $existing ? 'UPDATE_VEHICLE' : 'CREATE_VEHICLE';
    $auditMsg = "Viatura '{$name}' ({$plate}) salva por {$user['name']}.";
    logAudit($actionName, 'FLEET', $id, $auditMsg, $user['id'], $user['name']);
    bumpSyncVersion("vehicle_{$id}");

    jsonResponse(['success' => true, 'message' => 'Viatura salva com sucesso!', 'id' => $id]);
}

// EXCLUIR / BAIXAR VIATURA (DELETE - Apenas Administrador)
// Preserva o registro e a vinculação histórica de todas as missões (especialmente finalizadas)
if ($method === 'DELETE') {
    $user = requireAuth(['ADMIN']);
    $id = $_GET['id'] ?? '';
    if (empty($id)) {
        $input = getJsonInput();
        $id = $input['id'] ?? '';
    }

    if (empty($id)) {
        jsonResponse(['success' => false, 'error' => 'ID da viatura não informado.'], 400);
    }

    $stmtGet = $db->prepare("SELECT * FROM vehicles WHERE id = ?");
    $stmtGet->execute([$id]);
    $veh = $stmtGet->fetch();

    if (!$veh) {
        jsonResponse(['success' => false, 'error' => 'Viatura não encontrada.'], 404);
    }

    $label = "{$veh['name']} ({$veh['plate']})";

    // Snapshot da viatura nas missões vinculadas para nunca perder identificação
    $missionCount = 0;
    try {
        $stmtMis = $db->prepare("SELECT id, vehicle_id, vehicle_name_display, vehicle_allocations, mission_status FROM missions WHERE vehicle_id = ? OR vehicle_allocations LIKE ?");
        $stmtMis->execute([$id, '%' . $id . '%']);
        $linkedMissions = $stmtMis->fetchAll();

        foreach ($linkedMissions as $lm) {
            if (($lm['mission_status'] ?? '') !== 'Cancelada') {
                $missionCount++;
            }

            $needsUpdate = false;
            $curDisp = trim((string)($lm['vehicle_name_display'] ?? ''));
            if ($curDisp === '' || $curDisp === 'Viatura' || $curDisp === 'Não alocada') {
                $curDisp = $label;
                $needsUpdate = true;
            }

            $allocs = [];
            if (!empty($lm['vehicle_allocations'])) {
                $decoded = json_decode($lm['vehicle_allocations'], true);
                if (is_array($decoded)) {
                    $allocs = $decoded;
                    foreach ($allocs as $aIdx => $al) {
                        if (is_array($al) && (string)($al['vehicleId'] ?? '') === (string)$id) {
                            $aName = trim((string)($al['vehicleName'] ?? ''));
                            if ($aName === '' || $aName === 'Viatura') {
                                $allocs[$aIdx]['vehicleName'] = $label;
                                $needsUpdate = true;
                            }
                            if (empty($allocs[$aIdx]['fuelType'])) {
                                $allocs[$aIdx]['fuelType'] = $veh['fuel_type'] ?? 'Gasolina';
                                $needsUpdate = true;
                            }
                        }
                    }
                }
            }

            if ($needsUpdate) {
                $stmtUpMis = $db->prepare("UPDATE missions SET vehicle_name_display = ?, vehicle_allocations = ? WHERE id = ?");
                $stmtUpMis->execute([
                    $curDisp,
                    !empty($allocs) ? json_encode($allocs, JSON_UNESCAPED_UNICODE) : ($lm['vehicle_allocations'] ?? null),
                    $lm['id']
                ]);
            }
        }
    } catch (Exception $eMis) {
        error_log('[GestorMF Archive Vehicle Snapshot] ' . $eMis->getMessage());
    }

    $fuelLogsArr = [];
    if (!empty($veh['fuel_logs'])) {
        $decLogs = json_decode($veh['fuel_logs'], true);
        if (is_array($decLogs)) $fuelLogsArr = $decLogs;
    }

    if ($missionCount > 0 || count($fuelLogsArr) > 0) {
        // Baixa lógica (arquivamento): sai da frota ativa, mas mantém missões finalizadas e histórico intactos
        $stmtArch = $db->prepare("UPDATE vehicles SET is_archived = 1, archived_at = NOW(), archived_by = ?, status = 'Baixada' WHERE id = ?");
        $stmtArch->execute([$user['name'] ?? $user['id'], $id]);

        $stmtReload = $db->prepare("SELECT * FROM vehicles WHERE id = ?");
        $stmtReload->execute([$id]);
        $archivedRow = $stmtReload->fetch();

        logAudit('ARCHIVE_VEHICLE', 'FLEET', $id, "Viatura '{$label}' baixada da frota ativa com preservação de {$missionCount} missões.", $user['id'], $user['name']);
        bumpSyncVersion("delete_vehicle_{$id}");

        jsonResponse([
            'success'         => true,
            'archived'        => true,
            'archivedVehicle' => $archivedRow ? formatVehicleRow($archivedRow) : null,
            'message'         => 'Viatura removida da frota ativa. Registros de missões finalizadas e histórico foram preservados.'
        ]);
    }

    // Sem missões ou abastecimentos vinculados: exclusão limpa
    $stmtDel = $db->prepare("DELETE FROM vehicles WHERE id = ?");
    $stmtDel->execute([$id]);

    logAudit('DELETE_VEHICLE', 'FLEET', $id, "Viatura '{$label}' removida (sem missões vinculadas).", $user['id'], $user['name']);
    bumpSyncVersion("delete_vehicle_{$id}");

    jsonResponse([
        'success'  => true,
        'archived' => false,
        'message'  => 'Viatura excluída com sucesso.'
    ]);
}

jsonResponse(['error' => 'Método não suportado.'], 405);
