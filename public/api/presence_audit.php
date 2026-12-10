<?php
// ==============================================================================
// GestorMF API - Motor de Auditoria de Presença & Saída GPS por Missão (Geofence)
// Resolve horários reais de saída do local, saídas temporárias (retorno à base
// para buscar equipamento) e consenso multi-aparelho para auditoria do Admin.
// ==============================================================================
require_once __DIR__ . '/config.php';

define('PRESENCE_DEFAULT_EVENT_RADIUS_M', 400); // Raio padrão do evento: 400m (campus/fazendas/espaços amplos)
define('PRESENCE_BASE_RADIUS_M', 250);          // Raio da Base Sede
define('PRESENCE_LEAVE_CONFIRM_SEC', 1500);     // 25 minutos fora do local para confirmar saída definitiva

function getPresenceTimezone() {
    static $tz = null;
    if ($tz === null) {
        $tz = new DateTimeZone('America/Boa_Vista');
    }
    return $tz;
}

function presenceNowBv($ageSeconds = 0) {
    $age = max(0, (int) $ageSeconds);
    $dt = new DateTimeImmutable('now', getPresenceTimezone());
    if ($age > 0) {
        $dt = $dt->modify("-{$age} seconds");
    }
    return $dt->format('Y-m-d H:i:s');
}

function parseBvTimestamp($dtStr) {
    if (empty($dtStr)) return null;
    $ts = strtotime(trim((string) $dtStr) . ' -04:00');
    return $ts !== false ? $ts : null;
}

function formatBvTimeShort($dtStr) {
    if (empty($dtStr)) return null;
    $ts = parseBvTimestamp($dtStr);
    if (!$ts) return null;
    $dt = (new DateTimeImmutable('@' . $ts))->setTimezone(getPresenceTimezone());
    return $dt->format('H:i');
}

function formatBvIso($dtStr) {
    if (empty($dtStr)) return null;
    $ts = parseBvTimestamp($dtStr);
    if (!$ts) return null;
    $dt = (new DateTimeImmutable('@' . $ts))->setTimezone(getPresenceTimezone());
    return $dt->format('Y-m-d\TH:i:sP');
}

/**
 * Garante tabela `mission_presence_audit` e coluna `presence_radius_m` em `missions`.
 */
function ensureMissionPresenceAuditTable($db) {
    runVersionedMigration($db, 'schema_mission_presence_audit_v1', function ($pdo) {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS mission_presence_audit (
                id VARCHAR(64) PRIMARY KEY,
                mission_id VARCHAR(64) NOT NULL,
                member_id VARCHAR(64) NOT NULL,
                member_name VARCHAR(191) NOT NULL DEFAULT '',
                arrived_site_at DATETIME NULL,
                last_seen_site_at DATETIME NULL,
                left_site_candidate_at DATETIME NULL,
                left_site_confirmed_at DATETIME NULL,
                arrived_base_at DATETIME NULL,
                temp_exits_count INT NOT NULL DEFAULT 0,
                manual_checkin_at DATETIME NULL,
                manual_checkin_lat DECIMAL(10, 7) NULL,
                manual_checkin_lon DECIMAL(10, 7) NULL,
                manual_checkin_dist_m INT NULL,
                manual_checkout_at DATETIME NULL,
                manual_checkout_lat DECIMAL(10, 7) NULL,
                manual_checkout_lon DECIMAL(10, 7) NULL,
                manual_checkout_dist_m INT NULL,
                last_ping_at DATETIME NULL,
                last_lat DECIMAL(10, 7) NULL,
                last_lon DECIMAL(10, 7) NULL,
                last_zone VARCHAR(32) NOT NULL DEFAULT 'unknown',
                last_distance_site_m INT NULL,
                last_distance_base_m INT NULL,
                timeline_json LONGTEXT NULL,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                UNIQUE KEY uq_mpa_mission_member (mission_id, member_id),
                INDEX idx_mpa_mission (mission_id),
                INDEX idx_mpa_member (member_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");

        try {
            $pdo->exec("ALTER TABLE missions ADD COLUMN presence_radius_m INT NULL DEFAULT 400");
        } catch (Exception $e) {}
    });

    runVersionedMigration($db, 'schema_mission_presence_audit_v2', function ($pdo) {
        $cols = [
            "ALTER TABLE missions ADD COLUMN actual_event_end_time VARCHAR(10) NULL",
            "ALTER TABLE missions ADD COLUMN actual_return_time VARCHAR(10) NULL",
            "ALTER TABLE missions ADD COLUMN closing_source VARCHAR(32) NULL",
            "ALTER TABLE missions ADD COLUMN closing_homologated_at DATETIME NULL",
            "ALTER TABLE missions ADD COLUMN closing_homologated_by VARCHAR(120) NULL",
        ];
        foreach ($cols as $sql) {
            try {
                $pdo->exec($sql);
            } catch (Exception $e) {}
        }
    });

    runVersionedMigration($db, 'schema_mission_presence_audit_v3', function ($pdo) {
        $cols = [
            "ALTER TABLE missions ADD COLUMN planned_event_end_time VARCHAR(10) NULL",
            "ALTER TABLE missions ADD COLUMN planned_return_time VARCHAR(10) NULL",
        ];
        foreach ($cols as $sql) {
            try {
                $pdo->exec($sql);
            } catch (Exception $e) {}
        }
    });

    // Autocorreção: desfaz qualquer auto-ajuste GPS corrompido cujo horário de saída ficou ANTES do início do evento (ex: 08:47 < 09:00)
    runVersionedMigration($db, 'fix_corrupted_auto_gps_end_before_start_v1', function ($pdo) {
        try {
            $stmt = $pdo->query("
                SELECT id, event_start_time, planned_event_end_time, planned_return_time, actual_event_end_time, closing_source
                FROM missions
                WHERE closing_source = 'auto_gps_geofence'
                  AND actual_event_end_time IS NOT NULL
                  AND event_start_time IS NOT NULL
                  AND event_start_time != ''
            ");
            if ($stmt) {
                $rows = $stmt->fetchAll();
                $up = $pdo->prepare("
                    UPDATE missions
                    SET event_end_time = COALESCE(NULLIF(planned_event_end_time, ''), event_end_time),
                        return_time_estimated = COALESCE(NULLIF(planned_return_time, ''), return_time_estimated),
                        actual_event_end_time = NULL,
                        actual_return_time = NULL,
                        closing_source = NULL,
                        closing_homologated_at = NULL,
                        closing_homologated_by = NULL,
                        version = version + 1,
                        updated_at = NOW()
                    WHERE id = ?
                ");
                foreach ($rows as $r) {
                    $st = trim((string) $r['event_start_time']);
                    $ae = trim((string) $r['actual_event_end_time']);
                    $pe = trim((string) ($r['planned_event_end_time'] ?? ''));
                    if (strpos($st, ':') === false || strpos($ae, ':') === false) continue;
                    [$sh, $sm] = array_map('intval', explode(':', $st));
                    [$ah, $am] = array_map('intval', explode(':', $ae));
                    $startMin = $sh * 60 + $sm;
                    $actualMin = $ah * 60 + $am;
                    // Se o horário planejado original era no mesmo dia (>= startMin) mas o GPS gravou ANTES do início + 15min
                    $isPlannedOvernight = false;
                    if ($pe !== '' && strpos($pe, ':') !== false) {
                        [$ph, $pm] = array_map('intval', explode(':', $pe));
                        $isPlannedOvernight = (($ph * 60 + $pm) < $startMin);
                    }
                    if (!$isPlannedOvernight && $actualMin < ($startMin + 15)) {
                        $up->execute([$r['id']]);
                    }
                }
            }
        } catch (Exception $e) {
            error_log('[GestorMF Auto-Heal GPS] ' . $e->getMessage());
        }
    });
}

/**
 * Distância geodésica em metros (Fórmula de Haversine).
 */
function calculateHaversineMeters($lat1, $lon1, $lat2, $lon2) {
    $earthRadius = 6371000.0;
    $dLat = deg2rad((float) $lat2 - (float) $lat1);
    $dLon = deg2rad((float) $lon2 - (float) $lon1);
    $a = sin($dLat / 2) * sin($dLat / 2)
        + cos(deg2rad((float) $lat1)) * cos(deg2rad((float) $lat2))
        * sin($dLon / 2) * sin($dLon / 2);
    $c = 2 * atan2(sqrt($a), sqrt(max(0.0, 1.0 - $a)));
    return (int) round($earthRadius * $c);
}

/**
 * Lê coordenada da Base Sede em `settings`.
 */
function getPresenceBaseLocation($db) {
    static $cachedBase = null;
    if ($cachedBase !== null) return $cachedBase;

    $default = [
        'lat' => 2.8293822995808733,
        'lon' => -60.730887232802566,
    ];

    try {
        $stmt = $db->query("SELECT base_location FROM settings WHERE id = 1 LIMIT 1");
        $row = $stmt ? $stmt->fetch() : null;
        if ($row && !empty($row['base_location'])) {
            $parsed = json_decode($row['base_location'], true);
            if (is_array($parsed) && isset($parsed['lat'], $parsed['lon'])) {
                $cachedBase = ['lat' => (float) $parsed['lat'], 'lon' => (float) $parsed['lon']];
                return $cachedBase;
            }
        }
    } catch (Exception $e) {}

    $cachedBase = $default;
    return $cachedBase;
}

/**
 * Extrai a janela planejada do evento (início, término no local e retorno à base) em America/Boa_Vista.
 */
function resolveMissionPlannedEventWindow($m) {
    $startDate = !empty($m['date']) ? trim((string) $m['date']) : date('Y-m-d');
    $endDate = !empty($m['end_date']) ? trim((string) $m['end_date']) : $startDate;
    $depTime = !empty($m['departure_time']) ? trim((string) $m['departure_time']) : '08:00';
    $eventStartStr = !empty($m['event_start_time'])
        ? trim((string) $m['event_start_time'])
        : (!empty($m['arrival_time_estimated']) ? trim((string) $m['arrival_time_estimated']) : $depTime);

    $eventEndStr = !empty($m['planned_event_end_time'])
        ? trim((string) $m['planned_event_end_time'])
        : (!empty($m['event_end_time']) ? trim((string) $m['event_end_time']) : null);
    $returnTimeStr = !empty($m['planned_return_time'])
        ? trim((string) $m['planned_return_time'])
        : (!empty($m['return_time_estimated']) ? trim((string) $m['return_time_estimated']) : null);

    if (!$eventEndStr && $returnTimeStr && strpos($returnTimeStr, ':') !== false) {
        $oneWayMin = !empty($m['driving_duration_minutes'])
            ? (int) $m['driving_duration_minutes']
            : (!empty($m['round_trip_duration_minutes']) ? (int) round(((int) $m['round_trip_duration_minutes']) / 2) : 0);
        if ($oneWayMin > 0) {
            [$rh, $rm] = array_map('intval', explode(':', $returnTimeStr));
            $endMin = ($rh * 60 + $rm) - $oneWayMin;
            if ($endMin >= 0) {
                $eventEndStr = sprintf('%02d:%02d', intdiv($endMin, 60), $endMin % 60);
            } else {
                $eventEndStr = $returnTimeStr;
            }
        } else {
            $eventEndStr = $returnTimeStr;
        }
    }

    $depTs = parseBvTimestamp("{$startDate} {$depTime}:00");
    $evStartTs = parseBvTimestamp("{$startDate} {$eventStartStr}:00");
    $evEndTs = $eventEndStr ? parseBvTimestamp("{$endDate} {$eventEndStr}:00") : null;
    $retTs = $returnTimeStr ? parseBvTimestamp("{$endDate} {$returnTimeStr}:00") : $evEndTs;

    if ($depTs && $evEndTs && $evEndTs < $depTs && $endDate === $startDate) {
        $evEndTs += 86400;
    }
    if ($depTs && $retTs && $retTs < $depTs && $endDate === $startDate) {
        $retTs += 86400;
    }

    return [
        'departureTs'   => $depTs,
        'eventStartTs'  => $evStartTs ?: $depTs,
        'eventEndTs'    => $evEndTs ?: $retTs,
        'returnTs'      => $retTs ?: $evEndTs,
        'eventStartStr' => $eventStartStr,
        'eventEndStr'   => $eventEndStr,
        'returnTimeStr' => $returnTimeStr,
    ];
}

/**
 * Extrai todos os member_ids vinculados à missão (equipe + motoristas).
 */
function extractMissionParticipantIds($m) {
    $ids = [];
    if (!empty($m['driver_id'])) {
        $ids[] = (string) $m['driver_id'];
    }
    if (!empty($m['team_ids'])) {
        $team = is_string($m['team_ids']) ? json_decode($m['team_ids'], true) : $m['team_ids'];
        if (is_array($team)) {
            foreach ($team as $tid) {
                if (!empty($tid)) $ids[] = (string) $tid;
            }
        }
    }
    if (!empty($m['vehicle_allocations'])) {
        $allocs = is_string($m['vehicle_allocations']) ? json_decode($m['vehicle_allocations'], true) : $m['vehicle_allocations'];
        if (is_array($allocs)) {
            foreach ($allocs as $al) {
                if (!empty($al['driverId'])) $ids[] = (string) $al['driverId'];
            }
        }
    }
    return array_values(array_unique(array_filter($ids)));
}

/**
 * Busca missões monitoráveis para o colaborador no momento do ping GPS.
 * Inclui também missões recentemente finalizadas (janela de 5h pós-retorno)
 * para capturar o horário real de retorno à Base mesmo após finalização automática.
 */
function findMonitorableMissionsForMember($db, $memberId, $pingTs, $explicitMissionId = null) {
    $bvToday = (new DateTimeImmutable('@' . $pingTs))->setTimezone(getPresenceTimezone());
    $minDate = $bvToday->modify('-2 days')->format('Y-m-d');
    $maxDate = $bvToday->modify('+1 day')->format('Y-m-d');

    $stmt = $db->prepare("
        SELECT *
        FROM missions
        WHERE lat IS NOT NULL
          AND lon IS NOT NULL
          AND date >= ?
          AND date <= ?
          AND mission_status IN ('Em Preparo', 'Em Execução', 'Pendente', 'Finalizada', 'Agendada')
        ORDER BY date DESC, departure_time DESC
    ");
    $stmt->execute([$minDate, $maxDate]);
    $rows = $stmt->fetchAll();

    $matched = [];
    foreach ($rows as $row) {
        $participants = extractMissionParticipantIds($row);
        $isExplicit = ($explicitMissionId && $row['id'] === $explicitMissionId);
        if (!$isExplicit && !in_array((string) $memberId, $participants, true)) {
            continue;
        }

        $win = resolveMissionPlannedEventWindow($row);
        $status = $row['mission_status'] ?? 'Agendada';

        if ($status === 'Agendada' && !$isExplicit) {
            if ($win['departureTs'] && $pingTs < ($win['departureTs'] - 5400)) {
                continue; // Mais de 1h30 antes da saída prevista
            }
        }
        if (in_array($status, ['Finalizada', 'Pendente'], true) && !$isExplicit) {
            $cutoffTs = ($win['returnTs'] ?: ($win['eventEndTs'] ?: $pingTs)) + 18000; // +5h após retorno previsto
            if ($pingTs > $cutoffTs) {
                continue;
            }
        }

        $matched[] = $row;
    }

    return $matched;
}

function appendPresenceTimeline(&$timeline, $type, $label, $atStr, $distanceM = null, $zone = '') {
    if (!is_array($timeline)) $timeline = [];
    // Evita spam consecutivo do mesmo tipo dentro de 2 minutos
    $last = !empty($timeline) ? $timeline[count($timeline) - 1] : null;
    if ($last && ($last['type'] ?? '') === $type) {
        $prevTs = parseBvTimestamp($last['at'] ?? '');
        $currTs = parseBvTimestamp($atStr);
        if ($prevTs && $currTs && abs($currTs - $prevTs) < 120) {
            return;
        }
    }
    $timeline[] = [
        'type' => $type,
        'label' => $label,
        'at' => $atStr,
        'time' => formatBvTimeShort($atStr),
        'distanceM' => $distanceM !== null ? (int) $distanceM : null,
        'zone' => $zone,
    ];
    if (count($timeline) > 25) {
        $timeline = array_slice($timeline, -25);
    }
}

/**
 * Atualiza a máquina de estados de geofence da missão a partir de um ping GPS.
 */
function applyPingToMissionPresenceRow($db, $missionRow, $memberId, $memberName, $lat, $lon, $ageSeconds = 0) {
    ensureMissionPresenceAuditTable($db);

    $pingDt = presenceNowBv($ageSeconds);
    $pingTs = parseBvTimestamp($pingDt);
    $baseLoc = getPresenceBaseLocation($db);

    $mLat = (float) $missionRow['lat'];
    $mLon = (float) $missionRow['lon'];
    $eventRadiusM = !empty($missionRow['presence_radius_m'])
        ? max(150, min(2000, (int) $missionRow['presence_radius_m']))
        : PRESENCE_DEFAULT_EVENT_RADIUS_M;
    $oneWayTravelMin = !empty($missionRow['driving_duration_minutes'])
        ? max(0, (int) $missionRow['driving_duration_minutes'])
        : (!empty($missionRow['round_trip_duration_minutes']) ? max(0, (int) round(((int) $missionRow['round_trip_duration_minutes']) / 2)) : 0);

    $distSiteM = calculateHaversineMeters($lat, $lon, $mLat, $mLon);
    $distBaseM = calculateHaversineMeters($lat, $lon, $baseLoc['lat'], $baseLoc['lon']);

    if ($distSiteM <= $eventRadiusM) {
        $zone = 'on_site';
    } elseif ($distBaseM <= PRESENCE_BASE_RADIUS_M) {
        $zone = 'at_base';
    } else {
        $zone = 'in_transit';
    }

    $missionId = $missionRow['id'];
    $stmt = $db->prepare("SELECT * FROM mission_presence_audit WHERE mission_id = ? AND member_id = ? LIMIT 1");
    $stmt->execute([$missionId, $memberId]);
    $row = $stmt->fetch();

    // Ignora pings antigos da fila offline que chegaram fora de ordem cronológica
    if ($row && !empty($row['last_ping_at'])) {
        $prevPingTs = parseBvTimestamp($row['last_ping_at']);
        if ($prevPingTs && $pingTs < ($prevPingTs - 10)) {
            return $row;
        }
    }

    $win = resolveMissionPlannedEventWindow($missionRow);
    $arrivedSiteAt = $row['arrived_site_at'] ?? null;
    $lastSeenSiteAt = $row['last_seen_site_at'] ?? null;
    $leftCandidateAt = $row['left_site_candidate_at'] ?? null;
    $leftConfirmedAt = $row['left_site_confirmed_at'] ?? null;
    $arrivedBaseAt = $row['arrived_base_at'] ?? null;
    $tempExitsCount = (int) ($row['temp_exits_count'] ?? 0);
    $manualCheckinAt = $row['manual_checkin_at'] ?? null;
    $timeline = !empty($row['timeline_json']) ? json_decode($row['timeline_json'], true) : [];
    if (!is_array($timeline)) $timeline = [];

    if ($zone === 'on_site') {
        if (!$arrivedSiteAt) {
            $arrivedSiteAt = $pingDt;
            appendPresenceTimeline($timeline, 'arrived_site', 'Entrada automática detectada no local do evento', $pingDt, $distSiteM, $zone);
        }
        // Se havia saído do raio e retornou ao local (ex.: voltou da base com equipamento), cancela saída anterior!
        if ($leftCandidateAt || $leftConfirmedAt) {
            $tempExitsCount += 1;
            $leftCandidateAt = null;
            $leftConfirmedAt = null;
            appendPresenceTimeline($timeline, 'returned_site', 'Retornou ao local do evento após saída temporária', $pingDt, $distSiteM, $zone);
        }
        $lastSeenSiteAt = $pingDt;
    } else {
        // Só registra saída do local APÓS o evento ter efetivamente iniciado (evita falso-positivo de pulo de GPS antes do início)
        $eventAlreadyStarted = (!$win['eventStartTs'] || $pingTs >= ($win['eventStartTs'] + 300));
        $wasAtEvent = ($arrivedSiteAt !== null || $manualCheckinAt !== null);
        if ($wasAtEvent && $eventAlreadyStarted) {
            if (!$leftCandidateAt) {
                $leftCandidateAt = $pingDt;
                appendPresenceTimeline(
                    $timeline,
                    'left_site_candidate',
                    $zone === 'at_base'
                        ? 'Detectado na Base após presença no evento'
                        : 'Afastamento detectado do raio do evento',
                    $pingDt,
                    $distSiteM,
                    $zone
                );
            }

            if (!$leftConfirmedAt && $leftCandidateAt) {
                $candTs = parseBvTimestamp($leftCandidateAt);
                $awaySec = $candTs ? max(0, $pingTs - $candTs) : 0;
                $atBaseAfterEvent = ($zone === 'at_base' && $awaySec >= 300);
                if ($awaySec >= PRESENCE_LEAVE_CONFIRM_SEC || $atBaseAfterEvent) {
                    $leftConfirmedAt = $leftCandidateAt;
                    appendPresenceTimeline(
                        $timeline,
                        'left_site_confirmed',
                        'Saída definitiva confirmada (>25 min fora ou retorno à Base)',
                        $pingDt,
                        $distSiteM,
                        $zone
                    );
                }
            }
        }

        if ($zone === 'at_base') {
            $prevZone = $row['last_zone'] ?? 'unknown';
            $missionStarted = (!$win['departureTs'] || $pingTs >= ($win['departureTs'] + 600));
            $afterEventStart30m = (!$win['eventStartTs'] || $pingTs >= ($win['eventStartTs'] + 1800));
            $returnedFromField = ($prevZone === 'in_transit' || $prevZone === 'on_site') && $afterEventStart30m;
            $afterLeavingOrEnd = (($wasAtEvent && $afterEventStart30m) || $returnedFromField || ($win['eventEndTs'] && $pingTs >= ($win['eventEndTs'] - 1800)));
            if ($missionStarted && $afterLeavingOrEnd) {
                $candTs = $leftCandidateAt ? parseBvTimestamp($leftCandidateAt) : null;
                $prevBaseTs = $arrivedBaseAt ? parseBvTimestamp($arrivedBaseAt) : null;
                if (!$arrivedBaseAt || ($candTs && $prevBaseTs && $prevBaseTs < $candTs)) {
                    $arrivedBaseAt = $pingDt;
                    appendPresenceTimeline($timeline, 'arrived_base', 'Retorno detectado na Base Sede', $pingDt, $distBaseM, $zone);
                }
            }
        }
    }

    $id = $row['id'] ?? ('mpa-' . substr(sha1($missionId . '|' . $memberId), 0, 20));
    $timelineJson = json_encode($timeline, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

    $stmtUpsert = $db->prepare("
        INSERT INTO mission_presence_audit (
            id, mission_id, member_id, member_name,
            arrived_site_at, last_seen_site_at, left_site_candidate_at, left_site_confirmed_at,
            arrived_base_at, temp_exits_count,
            last_ping_at, last_lat, last_lon, last_zone, last_distance_site_m, last_distance_base_m, timeline_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
            member_name = VALUES(member_name),
            arrived_site_at = COALESCE(arrived_site_at, VALUES(arrived_site_at)),
            last_seen_site_at = VALUES(last_seen_site_at),
            left_site_candidate_at = VALUES(left_site_candidate_at),
            left_site_confirmed_at = VALUES(left_site_confirmed_at),
            arrived_base_at = VALUES(arrived_base_at),
            temp_exits_count = VALUES(temp_exits_count),
            last_ping_at = VALUES(last_ping_at),
            last_lat = VALUES(last_lat),
            last_lon = VALUES(last_lon),
            last_zone = VALUES(last_zone),
            last_distance_site_m = VALUES(last_distance_site_m),
            last_distance_base_m = VALUES(last_distance_base_m),
            timeline_json = VALUES(timeline_json),
            updated_at = CURRENT_TIMESTAMP
    ");

    $stmtUpsert->execute([
        $id,
        $missionId,
        $memberId,
        $memberName,
        $arrivedSiteAt,
        $lastSeenSiteAt,
        $leftCandidateAt,
        $leftConfirmedAt,
        $arrivedBaseAt,
        $tempExitsCount,
        $pingDt,
        $lat,
        $lon,
        $zone,
        $distSiteM,
        $distBaseM,
        $timelineJson,
    ]);

    return [
        'mission_id' => $missionId,
        'member_id' => $memberId,
        'zone' => $zone,
        'distance_site_m' => $distSiteM,
        'distance_base_m' => $distBaseM,
    ];
}

/**
 * Processa um ping GPS e atualiza a auditoria de presença de todas as missões ativas/recentes do colaborador.
 */
function processMissionPresenceFromPing($db, $memberId, $memberName, $lat, $lon, $ageSeconds = 0, $explicitMissionId = null) {
    ensureMissionPresenceAuditTable($db);
    $pingDt = presenceNowBv($ageSeconds);
    $pingTs = parseBvTimestamp($pingDt);
    $missions = findMonitorableMissionsForMember($db, $memberId, $pingTs, $explicitMissionId);
    $results = [];
    foreach ($missions as $mRow) {
        $res = applyPingToMissionPresenceRow($db, $mRow, $memberId, $memberName, $lat, $lon, $ageSeconds);
        $results[] = $res;
        try {
            maybeAutoHomologateMissionEndTime($db, $mRow);
        } catch (Exception $eAuto) {
            error_log('[GestorMF Auto-Homologate GPS] ' . $eAuto->getMessage());
        }
    }
    return $results;
}

/**
 * Auto-homologa o horário real de encerramento da missão pela Cerca Virtual GPS
 * quando a equipe encerra e sai do local ANTES do horário previsto (evita horas extras indevidas).
 * - Nunca sobrescreve uma homologação manual do Administrador (`manual_admin` / `gps_geofence` / `gps_consensus`).
 * - Exige saída confirmada (>25 min fora do raio ou retorno à Base) e nenhum membro monitorado ainda no local.
 * - Só ajusta automaticamente quando a saída real foi >= 5 min mais cedo que o previsto (hora extra a mais exige solicitação).
 */
function maybeAutoHomologateMissionEndTime($db, $missionRow) {
    if (empty($missionRow['id'])) return false;

    $closingSource = trim((string) ($missionRow['closing_source'] ?? ''));
    if ($closingSource !== '' && $closingSource !== 'auto_gps_geofence') {
        return false; // Já homologado manualmente pelo Admin — preserva decisão humana
    }

    $stmt = $db->prepare("SELECT * FROM mission_presence_audit WHERE mission_id = ?");
    $stmt->execute([$missionRow['id']]);
    $auditRows = $stmt->fetchAll();
    if (empty($auditRows)) return false;

    $audit = buildMissionPresenceAuditFromRows($missionRow, $auditRows);
    $sourceType = $audit['consensusSource'] ?? 'none';
    $validSources = ['multi_device_consensus', 'multi_device_partial', 'single_device_confirmed', 'last_seen_fallback'];
    if (!in_array($sourceType, $validSources, true)) {
        return false; // Todos os registros GPS falhos/ausentes: mantém horário original da criação
    }

    $estExitTime = $audit['estimatedEventEndTime'] ?? null;
    $estExitAt = $audit['estimatedEventEndAt'] ?? null;
    $divMin = $audit['divergenceMinutes'] ?? null;
    if (!$estExitTime || !$estExitAt || $divMin === null || $divMin > -5) {
        return false; // Não saiu mais cedo (>= 5 min) ou sem horário válido
    }

    $nowTs = parseBvTimestamp(presenceNowBv(0));
    $estExitTs = strtotime($estExitAt);
    $win = resolveMissionPlannedEventWindow($missionRow);

    // Proteção Anti-Glitch: NUNCA auto-ajusta para um horário anterior ao início do evento + 15 min
    // (evita que um salto de GPS antes do evento gere horário < início e cause cálculo de virada de 24h!)
    if ($win['eventStartTs'] && $estExitTs && $estExitTs < ($win['eventStartTs'] + 900)) {
        return false;
    }
    $status = trim((string) ($missionRow['mission_status'] ?? 'Agendada'));
    $isMissionEndedOrPast = in_array($status, ['Pendente', 'Finalizada', 'Finalizado', 'Concluída'], true)
        || ($win['eventEndTs'] && $nowTs && $nowTs >= $win['eventEndTs']);

    if ($sourceType === 'last_seen_fallback') {
        // Quando o sinal encerrou silenciosamente no local (ex: app fechado ao sair),
        // só ajusta automaticamente após o término previsto (ou status Pendente/Finalizada) e >= 25 min sem novo sinal
        if (!$isMissionEndedOrPast || !$nowTs || !$estExitTs || ($nowTs - $estExitTs) < PRESENCE_LEAVE_CONFIRM_SEC) {
            return false;
        }
    } else {
        // Garante que nenhum integrante rastreado ainda está ativo dentro da cerca após a saída estimada
        foreach ($auditRows as $ar) {
            if (($ar['last_zone'] ?? '') === 'on_site') {
                $lpTs = parseBvTimestamp($ar['last_ping_at'] ?? null);
                if ($lpTs && $estExitTs && $lpTs >= ($estExitTs - 120)) {
                    return false;
                }
            }
        }
    }

    // Se já gravou exatamente o mesmo horário automático, evita UPDATE redundante
    if ($closingSource === 'auto_gps_geofence' && ($missionRow['actual_event_end_time'] ?? '') === $estExitTime) {
        return false;
    }

    $oneWayMin = (int) ($audit['oneWayTravelMinutes'] ?? 0);
    [$eh, $em] = array_map('intval', explode(':', $estExitTime));
    $totalRetMin = ($eh * 60 + $em + $oneWayMin) % 1440;
    $actualReturnTime = sprintf('%02d:%02d', intdiv($totalRetMin, 60), $totalRetMin % 60);
    $nowBv = presenceNowBv(0);

    // Preserva o horário original da criação da missão antes de aplicar o horário corrigido
    $origEventEnd = !empty($missionRow['planned_event_end_time'])
        ? $missionRow['planned_event_end_time']
        : ($audit['plannedEventEndTime'] ?? ($missionRow['event_end_time'] ?? null));
    $origReturn = !empty($missionRow['planned_return_time'])
        ? $missionRow['planned_return_time']
        : ($audit['plannedReturnTime'] ?? ($missionRow['return_time_estimated'] ?? null));

    $stmtUp = $db->prepare("
        UPDATE missions
        SET planned_event_end_time = COALESCE(planned_event_end_time, ?),
            planned_return_time = COALESCE(planned_return_time, ?),
            actual_event_end_time = ?,
            actual_return_time = ?,
            closing_source = 'auto_gps_geofence',
            closing_homologated_at = ?,
            closing_homologated_by = 'Sistema GPS (Automático)',
            event_end_time = ?,
            return_time_estimated = ?,
            version = version + 1,
            updated_at = NOW()
        WHERE id = ?
    ");
    $stmtUp->execute([
        $origEventEnd,
        $origReturn,
        $estExitTime,
        $actualReturnTime,
        $nowBv,
        $estExitTime,
        $actualReturnTime,
        $missionRow['id'],
    ]);

    $plannedEnd = $origEventEnd ?: '--:--';
    logAudit(
        'MISSION_AUTO_GPS_CLOSING',
        'MISSIONS',
        $missionRow['id'],
        "Sistema ajustou encerramento automaticamente pelo GPS: original {$plannedEnd} → corrigido {$estExitTime} ({$divMin} min) | retorno oficial (+{$oneWayMin} min): {$actualReturnTime}.",
        'system-gps',
        'Sistema GPS (Automático)'
    );
    if (function_exists('bumpSyncVersion')) {
        bumpSyncVersion("mission_{$missionRow['id']}");
    }
    return true;
}

/**
 * Registra Check-in ou Check-out manual com captura GPS obrigatória no local da missão.
 */
function recordMissionCheckpoint($db, $memberId, $memberName, $missionRow, $type, $lat, $lon) {
    ensureMissionPresenceAuditTable($db);

    $nowDt = presenceNowBv(0);
    $missionId = $missionRow['id'];
    $baseLoc = getPresenceBaseLocation($db);

    $hasMissionCoords = isset($missionRow['lat'], $missionRow['lon']) && $missionRow['lat'] !== null && $missionRow['lon'] !== null;
    $distSiteM = $hasMissionCoords
        ? calculateHaversineMeters($lat, $lon, (float) $missionRow['lat'], (float) $missionRow['lon'])
        : null;
    $distBaseM = calculateHaversineMeters($lat, $lon, $baseLoc['lat'], $baseLoc['lon']);
    $eventRadiusM = !empty($missionRow['presence_radius_m'])
        ? max(150, min(2000, (int) $missionRow['presence_radius_m']))
        : PRESENCE_DEFAULT_EVENT_RADIUS_M;
    $oneWayTravelMin = !empty($missionRow['driving_duration_minutes'])
        ? max(0, (int) $missionRow['driving_duration_minutes'])
        : (!empty($missionRow['round_trip_duration_minutes']) ? max(0, (int) round(((int) $missionRow['round_trip_duration_minutes']) / 2)) : 0);

    if ($hasMissionCoords) {
        applyPingToMissionPresenceRow($db, $missionRow, $memberId, $memberName, $lat, $lon, 0);
    }

    $stmt = $db->prepare("SELECT * FROM mission_presence_audit WHERE mission_id = ? AND member_id = ? LIMIT 1");
    $stmt->execute([$missionId, $memberId]);
    $row = $stmt->fetch();

    $timeline = ($row && !empty($row['timeline_json'])) ? json_decode($row['timeline_json'], true) : [];
    if (!is_array($timeline)) $timeline = [];

    $id = $row['id'] ?? ('mpa-' . substr(sha1($missionId . '|' . $memberId), 0, 20));
    $zone = ($distSiteM !== null && $distSiteM <= $eventRadiusM)
        ? 'on_site'
        : (($distBaseM <= PRESENCE_BASE_RADIUS_M) ? 'at_base' : 'in_transit');

    if ($type === 'checkin') {
        $distTxt = $distSiteM !== null ? ($distSiteM <= $eventRadiusM ? "no local (±{$distSiteM}m)" : "a {$distSiteM}m do ponto") : 'sem coords destino';
        appendPresenceTimeline($timeline, 'manual_checkin', "Check-in manual realizado ({$distTxt})", $nowDt, $distSiteM, $zone);
        $timelineJson = json_encode($timeline, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

        $stmtUp = $db->prepare("
            INSERT INTO mission_presence_audit (
                id, mission_id, member_id, member_name,
                arrived_site_at, last_seen_site_at,
                manual_checkin_at, manual_checkin_lat, manual_checkin_lon, manual_checkin_dist_m,
                last_ping_at, last_lat, last_lon, last_zone, last_distance_site_m, last_distance_base_m, timeline_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
                member_name = VALUES(member_name),
                arrived_site_at = COALESCE(arrived_site_at, VALUES(arrived_site_at)),
                last_seen_site_at = CASE WHEN ? = 'on_site' THEN VALUES(last_seen_site_at) ELSE last_seen_site_at END,
                manual_checkin_at = VALUES(manual_checkin_at),
                manual_checkin_lat = VALUES(manual_checkin_lat),
                manual_checkin_lon = VALUES(manual_checkin_lon),
                manual_checkin_dist_m = VALUES(manual_checkin_dist_m),
                last_ping_at = VALUES(last_ping_at),
                last_lat = VALUES(last_lat),
                last_lon = VALUES(last_lon),
                last_zone = VALUES(last_zone),
                last_distance_site_m = VALUES(last_distance_site_m),
                last_distance_base_m = VALUES(last_distance_base_m),
                timeline_json = VALUES(timeline_json),
                updated_at = CURRENT_TIMESTAMP
        ");
        $siteTsVal = ($zone === 'on_site') ? $nowDt : null;
        $stmtUp->execute([
            $id, $missionId, $memberId, $memberName,
            $siteTsVal, $siteTsVal,
            $nowDt, $lat, $lon, $distSiteM,
            $nowDt, $lat, $lon, $zone, $distSiteM, $distBaseM, $timelineJson,
            $zone
        ]);
    } else {
        $isOffSiteCheckout = ($distSiteM !== null && $distSiteM > $eventRadiusM);
        $distTxt = $distSiteM !== null ? ($distSiteM <= $eventRadiusM ? "no local (±{$distSiteM}m)" : "FORA da cerca a {$distSiteM}m") : 'sem coords destino';
        $hasPriorSiteEvidence = ($row && (!empty($row['left_site_confirmed_at']) || !empty($row['left_site_candidate_at']) || !empty($row['last_seen_site_at'])));
        $checkoutNote = $isOffSiteCheckout && $hasPriorSiteEvidence
            ? "⚠️ Check-out manual FORA da cerca ({$distTxt}) — saída real da cerca GPS preservada"
            : "Check-out manual: encerramento de campo ({$distTxt})";
        appendPresenceTimeline($timeline, $isOffSiteCheckout ? 'manual_checkout_offsite' : 'manual_checkout', $checkoutNote, $nowDt, $distSiteM, $zone);
        $timelineJson = json_encode($timeline, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

        // Regra Anti-Fraude: se o check-out manual foi feito FORA da cerca e já existe evidência de saída/último sinal na cerca,
        // NÃO sobrescreve nem preenche left_site_confirmed_at com o horário tardio de casa/base.
        $confirmedValForInsert = ($isOffSiteCheckout && $hasPriorSiteEvidence) ? null : $nowDt;

        $stmtUp = $db->prepare("
            INSERT INTO mission_presence_audit (
                id, mission_id, member_id, member_name,
                manual_checkout_at, manual_checkout_lat, manual_checkout_lon, manual_checkout_dist_m,
                left_site_confirmed_at,
                last_ping_at, last_lat, last_lon, last_zone, last_distance_site_m, last_distance_base_m, timeline_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ON DUPLICATE KEY UPDATE
                member_name = VALUES(member_name),
                manual_checkout_at = VALUES(manual_checkout_at),
                manual_checkout_lat = VALUES(manual_checkout_lat),
                manual_checkout_lon = VALUES(manual_checkout_lon),
                manual_checkout_dist_m = VALUES(manual_checkout_dist_m),
                left_site_confirmed_at = COALESCE(left_site_confirmed_at, VALUES(left_site_confirmed_at)),
                last_ping_at = VALUES(last_ping_at),
                last_lat = VALUES(last_lat),
                last_lon = VALUES(last_lon),
                last_zone = VALUES(last_zone),
                last_distance_site_m = VALUES(last_distance_site_m),
                last_distance_base_m = VALUES(last_distance_base_m),
                timeline_json = VALUES(timeline_json),
                updated_at = CURRENT_TIMESTAMP
        ");
        $stmtUp->execute([
            $id, $missionId, $memberId, $memberName,
            $nowDt, $lat, $lon, $distSiteM,
            $confirmedValForInsert,
            $nowDt, $lat, $lon, $zone, $distSiteM, $distBaseM, $timelineJson,
        ]);
    }

    return [
        'type' => $type,
        'recordedAt' => formatBvIso($nowDt),
        'recordedTime' => formatBvTimeShort($nowDt),
        'distanceSiteM' => $distSiteM,
        'distanceBaseM' => $distBaseM,
        'withinEventRadius' => ($distSiteM !== null && $distSiteM <= $eventRadiusM),
        'eventRadiusM' => $eventRadiusM,
        'zone' => $zone,
    ];
}

/**
 * Monta análise consolidada de presença, consenso multi-aparelho e alertas de auditoria para uma missão.
 */
function buildMissionPresenceAuditFromRows($missionRow, $auditRows) {
    $win = resolveMissionPlannedEventWindow($missionRow);
    $participants = extractMissionParticipantIds($missionRow);
    $teamSize = max(count($participants), count($auditRows));
    $isMultiMember = ($teamSize >= 2);
    $nowTs = parseBvTimestamp(presenceNowBv(0));
    $eventRadiusM = !empty($missionRow['presence_radius_m'])
        ? max(150, min(2000, (int) $missionRow['presence_radius_m']))
        : PRESENCE_DEFAULT_EVENT_RADIUS_M;
    $oneWayTravelMin = !empty($missionRow['driving_duration_minutes'])
        ? max(0, (int) $missionRow['driving_duration_minutes'])
        : (!empty($missionRow['round_trip_duration_minutes']) ? max(0, (int) round(((int) $missionRow['round_trip_duration_minutes']) / 2)) : 0);

    $memberEntries = [];
    $confirmedExitTsList = [];
    $lastSiteTsList = [];
    $signalDropMembers = [];
    $offSiteCheckoutMembers = [];

    foreach ($auditRows as $r) {
        $candTs = parseBvTimestamp($r['left_site_candidate_at'] ?? null);
        $confTs = parseBvTimestamp($r['left_site_confirmed_at'] ?? null);
        $lastPingTs = parseBvTimestamp($r['last_ping_at'] ?? null);
        $lastSiteTs = parseBvTimestamp($r['last_seen_site_at'] ?? null);
        $chkInTs = parseBvTimestamp($r['manual_checkin_at'] ?? null);
        $chkOutTs = parseBvTimestamp($r['manual_checkout_at'] ?? null);
        $chkOutDistM = isset($r['manual_checkout_dist_m']) && $r['manual_checkout_dist_m'] !== null ? (int) $r['manual_checkout_dist_m'] : null;
        $manualCheckoutOffSite = ($chkOutTs !== null && $chkOutDistM !== null && $chkOutDistM > $eventRadiusM);
        $baseTs = parseBvTimestamp($r['arrived_base_at'] ?? null);

        if ($manualCheckoutOffSite) {
            $offSiteCheckoutMembers[] = [
                'memberId' => $r['member_id'],
                'memberName' => $r['member_name'],
                'checkoutTime' => formatBvTimeShort($r['manual_checkout_at']),
                'distanceM' => $chkOutDistM,
            ];
        }

        // Se saiu do raio e não houve mais ping há >= 25 min, o afastamento inicial se confirma retroativamente
        $effectiveConfirmedExitTs = $confTs;
        if (!$effectiveConfirmedExitTs && $candTs && $nowTs && ($nowTs - $candTs) >= PRESENCE_LEAVE_CONFIRM_SEC) {
            if (!$lastPingTs || $lastPingTs <= $candTs || ($r['last_zone'] ?? '') !== 'on_site') {
                $effectiveConfirmedExitTs = $candTs;
            }
        }

        // Melhor estimativa de encerramento individual no local do evento (Regra Anti-Fraude):
        // 1) Check-out manual DENTRO da cerca do evento
        // 2) Saída confirmada automaticamente pela cerca virtual GPS
        // 3) Se check-out manual foi feito FORA da cerca >15 min após último sinal no local, prevalece o último sinal no local!
        // 4) Se não registrou dentro da cerca do evento mas retornou à Base Sede após o início, deduz (chegada na Base - deslocamento de volta)
        if ($chkOutTs && !$manualCheckoutOffSite) {
            $bestDepartureTs = $chkOutTs;
        } elseif ($effectiveConfirmedExitTs) {
            $bestDepartureTs = $effectiveConfirmedExitTs;
        } elseif ($chkOutTs && $manualCheckoutOffSite && $lastSiteTs && $chkOutTs > ($lastSiteTs + 900)) {
            $bestDepartureTs = $lastSiteTs;
        } elseif ($baseTs && (!$win['eventStartTs'] || $baseTs >= ($win['eventStartTs'] + 1800))) {
            $derivedFromBase = $baseTs - ($oneWayTravelMin * 60);
            $bestDepartureTs = $win['eventStartTs'] ? max($win['eventStartTs'], $derivedFromBase) : $derivedFromBase;
        } else {
            $bestDepartureTs = $chkOutTs ?: null;
        }
        $signalLostSilently = false;
        if (!$bestDepartureTs && $lastSiteTs && $nowTs) {
            $silenceSec = $nowTs - ($lastPingTs ?: $lastSiteTs);
            $pastEventOrQuiet = ($silenceSec >= 1200) && ($win['eventEndTs'] && $nowTs >= ($win['eventEndTs'] - 1800) || $silenceSec >= 2700);
            if ($pastEventOrQuiet) {
                $signalLostSilently = true;
                $signalDropMembers[] = [
                    'memberId' => $r['member_id'],
                    'memberName' => $r['member_name'],
                    'lastSeenTime' => formatBvTimeShort($r['last_seen_site_at']),
                ];
            }
        }

        if ($bestDepartureTs) {
            // Descarta saídas registradas antes do início do evento (salto de GPS pré-evento)
            if (!$win['eventStartTs'] || $bestDepartureTs >= ($win['eventStartTs'] + 900)) {
                $confirmedExitTsList[] = $bestDepartureTs;
            } else {
                $bestDepartureTs = null;
            }
        }
        if ($lastSiteTs) {
            $lastSiteTsList[] = $lastSiteTs;
        }

        $timeline = !empty($r['timeline_json']) ? json_decode($r['timeline_json'], true) : [];
        if (!is_array($timeline)) $timeline = [];

        $memberEntries[] = [
            'memberId' => $r['member_id'],
            'memberName' => $r['member_name'],
            'arrivedSiteAt' => formatBvIso($r['arrived_site_at'] ?? null),
            'arrivedSiteTime' => formatBvTimeShort($r['arrived_site_at'] ?? null),
            'lastSeenSiteAt' => formatBvIso($r['last_seen_site_at'] ?? null),
            'lastSeenSiteTime' => formatBvTimeShort($r['last_seen_site_at'] ?? null),
            'leftSiteConfirmedAt' => $effectiveConfirmedExitTs ? date('c', $effectiveConfirmedExitTs) : null,
            'leftSiteConfirmedTime' => $effectiveConfirmedExitTs ? (new DateTimeImmutable('@' . $effectiveConfirmedExitTs))->setTimezone(getPresenceTimezone())->format('H:i') : null,
            'arrivedBaseAt' => formatBvIso($r['arrived_base_at'] ?? null),
            'arrivedBaseTime' => formatBvTimeShort($r['arrived_base_at'] ?? null),
            'tempExitsCount' => (int) ($r['temp_exits_count'] ?? 0),
            'manualCheckinAt' => formatBvIso($r['manual_checkin_at'] ?? null),
            'manualCheckinTime' => formatBvTimeShort($r['manual_checkin_at'] ?? null),
            'manualCheckinDistM' => isset($r['manual_checkin_dist_m']) && $r['manual_checkin_dist_m'] !== null ? (int) $r['manual_checkin_dist_m'] : null,
            'manualCheckoutAt' => formatBvIso($r['manual_checkout_at'] ?? null),
            'manualCheckoutTime' => formatBvTimeShort($r['manual_checkout_at'] ?? null),
            'manualCheckoutDistM' => $chkOutDistM,
            'manualCheckoutOffSite' => $manualCheckoutOffSite,
            'lastPingAt' => formatBvIso($r['last_ping_at'] ?? null),
            'lastPingTime' => formatBvTimeShort($r['last_ping_at'] ?? null),
            'lastZone' => $r['last_zone'] ?? 'unknown',
            'lastDistanceSiteM' => isset($r['last_distance_site_m']) && $r['last_distance_site_m'] !== null ? (int) $r['last_distance_site_m'] : null,
            'lastDistanceBaseM' => isset($r['last_distance_base_m']) && $r['last_distance_base_m'] !== null ? (int) $r['last_distance_base_m'] : null,
            'signalLostSilently' => $signalLostSilently,
            'bestDepartureTime' => $bestDepartureTs ? (new DateTimeImmutable('@' . $bestDepartureTs))->setTimezone(getPresenceTimezone())->format('H:i') : null,
            'timeline' => $timeline,
        ];
    }

    // Cálculo do consenso de saída do grupo ou do único integrante
    $estimatedExitTs = null;
    $consensusSource = 'none'; // 'multi_device_consensus' | 'single_device_confirmed' | 'last_seen_fallback' | 'none'

    if (!empty($confirmedExitTsList)) {
        sort($confirmedExitTsList);
        if ($isMultiMember && count($confirmedExitTsList) >= 2) {
            // Consenso multi-aparelho: mediana das saídas confirmadas (resiste a 1 pessoa saindo mais cedo para buscar equipamento)
            $mid = intdiv(count($confirmedExitTsList), 2);
            $estimatedExitTs = $confirmedExitTsList[$mid];
            $consensusSource = 'multi_device_consensus';
        } elseif ($isMultiMember && count($confirmedExitTsList) === 1 && !empty($lastSiteTsList)) {
            $maxLastSite = max($lastSiteTsList);
            $estimatedExitTs = max($confirmedExitTsList[0], $maxLastSite);
            $consensusSource = 'multi_device_partial';
        } else {
            $estimatedExitTs = $confirmedExitTsList[0];
            $consensusSource = $isMultiMember ? 'multi_device_partial' : 'single_device_confirmed';
        }
    } elseif (!empty($lastSiteTsList) && !empty($signalDropMembers)) {
        $estimatedExitTs = max($lastSiteTsList);
        $consensusSource = 'last_seen_fallback';
    }

    $estimatedExitTime = $estimatedExitTs
        ? (new DateTimeImmutable('@' . $estimatedExitTs))->setTimezone(getPresenceTimezone())->format('H:i')
        : null;

    // Opção A: Horário oficial de retorno = Saída real do local do evento + tempo de deslocamento de volta
    $estimatedReturnWithTravelTs = $estimatedExitTs ? ($estimatedExitTs + ($oneWayTravelMin * 60)) : null;
    $estimatedReturnTimeWithTravel = $estimatedReturnWithTravelTs
        ? (new DateTimeImmutable('@' . $estimatedReturnWithTravelTs))->setTimezone(getPresenceTimezone())->format('H:i')
        : null;

    $divergenceMinutes = null;
    $earlyDepartureAlert = false;
    if ($estimatedExitTs && $win['eventEndTs']) {
        $divergenceMinutes = (int) round(($estimatedExitTs - $win['eventEndTs']) / 60);
        if ($divergenceMinutes <= -20) {
            $earlyDepartureAlert = true;
        }
    }

    $signalDropAlert = !empty($signalDropMembers) && empty($confirmedExitTsList) && $win['eventEndTs'] && $lastSiteTsList
        && (max($lastSiteTsList) <= ($win['eventEndTs'] - 1800));
    $offSiteCheckoutAlert = !empty($offSiteCheckoutMembers);

    $tempExitsTotal = 0;
    foreach ($memberEntries as $me) {
        $tempExitsTotal += $me['tempExitsCount'];
    }

    return [
        'missionId' => $missionRow['id'],
        'eventRadiusM' => $eventRadiusM,
        'teamSize' => $teamSize,
        'isMultiMember' => $isMultiMember,
        'trackedCount' => count($memberEntries),
        'plannedEventEndTime' => $win['eventEndStr'],
        'plannedReturnTime' => $win['returnTimeStr'],
        'oneWayTravelMinutes' => $oneWayTravelMin,
        'estimatedEventEndTime' => $estimatedExitTime,
        'estimatedEventEndAt' => $estimatedExitTs ? date('c', $estimatedExitTs) : null,
        'estimatedReturnTimeWithTravel' => $estimatedReturnTimeWithTravel,
        'actualEventEndTime' => $missionRow['actual_event_end_time'] ?? null,
        'actualReturnTime' => $missionRow['actual_return_time'] ?? null,
        'closingSource' => $missionRow['closing_source'] ?? null,
        'closingHomologatedAt' => $missionRow['closing_homologated_at'] ?? null,
        'closingHomologatedBy' => $missionRow['closing_homologated_by'] ?? null,
        'consensusSource' => $consensusSource,
        'divergenceMinutes' => $divergenceMinutes,
        'earlyDepartureAlert' => $earlyDepartureAlert,
        'signalDropAlert' => $signalDropAlert,
        'signalDropMembers' => $signalDropMembers,
        'offSiteCheckoutAlert' => $offSiteCheckoutAlert,
        'offSiteCheckoutMembers' => $offSiteCheckoutMembers,
        'tempExitsTotal' => $tempExitsTotal,
        'members' => $memberEntries,
    ];
}

/**
 * Busca auditoria completa de uma missão (para MissionDetailModal).
 */
function buildMissionPresenceAudit($db, $missionRow) {
    ensureMissionPresenceAuditTable($db);
    // Verifica se alguma saída já cruzou o limite retroativo de 25 min e pode ser auto-homologada
    try {
        if (maybeAutoHomologateMissionEndTime($db, $missionRow)) {
            $stmtFresh = $db->prepare("SELECT * FROM missions WHERE id = ? LIMIT 1");
            $stmtFresh->execute([$missionRow['id']]);
            $fresh = $stmtFresh->fetch();
            if ($fresh) {
                $missionRow = $fresh;
            }
        }
    } catch (Exception $eAutoRead) {}
    $stmt = $db->prepare("SELECT * FROM mission_presence_audit WHERE mission_id = ? ORDER BY arrived_site_at ASC, updated_at DESC");
    $stmt->execute([$missionRow['id']]);
    $rows = $stmt->fetchAll();
    return buildMissionPresenceAuditFromRows($missionRow, $rows);
}

/**
 * Anexa resumo leve de auditoria em lote para evitar consultas N+1 no GET /api/missions.php.
 */
function getPresenceAuditBatchForMissions($db, $missionRows, $currentMemberId = null, $canViewAdminAudit = false) {
    if (empty($missionRows)) return ['summaries' => [], 'myPresence' => []];
    ensureMissionPresenceAuditTable($db);

    $ids = array_values(array_unique(array_filter(array_map(fn($r) => $r['id'] ?? null, $missionRows))));
    if (empty($ids)) return ['summaries' => [], 'myPresence' => []];

    $placeholders = implode(',', array_fill(0, count($ids), '?'));
    $stmt = $db->prepare("SELECT * FROM mission_presence_audit WHERE mission_id IN ({$placeholders})");
    $stmt->execute($ids);
    $allAuditRows = $stmt->fetchAll();

    $grouped = [];
    $myPresence = [];
    foreach ($allAuditRows as $r) {
        $mid = $r['mission_id'];
        $grouped[$mid][] = $r;
        if ($currentMemberId && (string) $r['member_id'] === (string) $currentMemberId) {
            $myPresence[$mid] = [
                'arrivedSiteTime' => formatBvTimeShort($r['arrived_site_at'] ?? null),
                'lastSeenSiteTime' => formatBvTimeShort($r['last_seen_site_at'] ?? null),
                'manualCheckinTime' => formatBvTimeShort($r['manual_checkin_at'] ?? null),
                'manualCheckinDistM' => isset($r['manual_checkin_dist_m']) && $r['manual_checkin_dist_m'] !== null ? (int) $r['manual_checkin_dist_m'] : null,
                'manualCheckoutTime' => formatBvTimeShort($r['manual_checkout_at'] ?? null),
                'manualCheckoutDistM' => isset($r['manual_checkout_dist_m']) && $r['manual_checkout_dist_m'] !== null ? (int) $r['manual_checkout_dist_m'] : null,
                'lastZone' => $r['last_zone'] ?? 'unknown',
                'tempExitsCount' => (int) ($r['temp_exits_count'] ?? 0),
            ];
        }
    }

    $summaries = [];
    foreach ($missionRows as $mRow) {
        $mid = $mRow['id'];
        $rows = $grouped[$mid] ?? [];
        if (empty($rows)) continue;
        // Executa auto-ajuste GPS em lote para missões recentes/encerradas mesmo antes de o Admin abrir o modal
        $closingSrc = trim((string) ($mRow['closing_source'] ?? ''));
        if ($closingSrc === '' || $closingSrc === 'auto_gps_geofence') {
            try {
                maybeAutoHomologateMissionEndTime($db, $mRow);
            } catch (Exception $eAutoBatch) {}
        }
        if ($canViewAdminAudit) {
            $full = buildMissionPresenceAuditFromRows($mRow, $rows);
            unset($full['members']); // Mantém payload do GET geral leve
            $summaries[$mid] = $full;
        }
    }

    return ['summaries' => $summaries, 'myPresence' => $myPresence];
}
