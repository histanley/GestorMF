<?php
// ==============================================================================
// GestorMF API - Backup Integral (Dados + Imagens) e Restauração Atômica
// ==============================================================================
require_once __DIR__ . '/config.php';

@ini_set('memory_limit', '512M');
@set_time_limit(180);

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$action = $_GET['action'] ?? 'download';
$db = getDB();

$secrets = loadAppSecrets();

// ------------------------------------------------------------------------------
// ROTINA DE BACKUP AUTOMÁTICO (EXCLUSIVAMENTE CLI - BLOQUEIA ACESSO VIA WEB/HTTP)
// ------------------------------------------------------------------------------
if ($action === 'auto' || php_sapi_name() === 'cli') {
    if (php_sapi_name() !== 'cli') {
        jsonResponse([
            'success' => false,
            'error'   => 'Acesso negado: rotina automática desativada via HTTP. Execute exclusivamente via CLI no Cron do cPanel.'
        ], 403);
    }

    $backupDir = dirname(__DIR__, 2) . '/backups';
    if (!is_dir($backupDir)) {
        @mkdir($backupDir, 0750, true);
    }

    $backupData = generateFullBackupData($db);
    $filename = 'gestormf_auto_' . date('Y-m-d_H-i-s') . '.json';
    $filepath = $backupDir . '/' . $filename;
    $tmpFile  = $filepath . '.tmp.' . bin2hex(random_bytes(6));

    $jsonStr = json_encode($backupData, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);

    $written = @file_put_contents($tmpFile, $jsonStr, LOCK_EX);
    if ($written === false || $written !== strlen($jsonStr)) {
        @unlink($tmpFile);
        error_log("[GestorMF Backup Error] Falha de integridade ao gravar backup temporário em {$tmpFile}");
        echo "Erro ao gravar backup no disco.\n";
        exit(1);
    }

    if (!@rename($tmpFile, $filepath)) {
        @unlink($tmpFile);
        error_log("[GestorMF Backup Error] Falha ao mover arquivo temporário para {$filepath}");
        echo "Erro ao finalizar arquivo de backup.\n";
        exit(1);
    }

    $files = glob($backupDir . '/gestormf_auto_*.json');
    if (is_array($files) && count($files) > 14) {
        usort($files, function($a, $b) { return filemtime($a) - filemtime($b); });
        while (count($files) > 14) {
            @unlink(array_shift($files));
        }
    }

    logAudit('AUTO_BACKUP', 'BACKUP', $filename, "Backup automático gerado via rotina de servidor (CLI).", 'system', 'Cron');
    echo "Backup automático gerado com sucesso: {$filename}\n";
    exit(0);
}

// Exige autenticação como ADMINISTRADOR para consultas, downloads e restaurações
$user = requireAuth(['ADMIN']);

// Derivação isolada de chaves de criptografia e assinatura digital para snapshots
function getBackupKeys($secrets) {
    $secret = $secrets['app_secret'] ?? '';
    if (empty($secret)) {
        throw new Exception('Chave app_secret não configurada no servidor.');
    }
    $encKey = hash_hkdf('sha256', $secret, 32, 'gestormf-backup-encryption-key-v1');
    $sigKey = hash_hkdf('sha256', $secret, 32, 'gestormf-backup-signature-key-v1');
    return [$encKey, $sigKey];
}

// Localiza diretório base de imagens físicas (/images)
function resolveImagesBaseDir($createIfMissing = false) {
    $docRoot = !empty($_SERVER['DOCUMENT_ROOT']) ? rtrim($_SERVER['DOCUMENT_ROOT'], '/\\') : dirname(__DIR__);
    $possibleBases = array_unique([
        $docRoot,
        dirname(__DIR__),
        dirname(__DIR__, 2) . '/public_html',
        dirname(__DIR__, 2) . '/gestormf.shop'
    ]);

    foreach ($possibleBases as $b) {
        if (!empty($b) && is_dir($b . '/images')) {
            return $b . '/images';
        }
    }

    $fallback = dirname(__DIR__) . '/images';
    if ($createIfMissing && !is_dir($fallback)) {
        @mkdir($fallback, 0755, true);
    }
    return $fallback;
}

// Coleta segura de contagem por tabela
function safeTableCount($db, $tableName) {
    try {
        $stmt = $db->query("SELECT COUNT(*) FROM `{$tableName}`");
        return $stmt ? (int)$stmt->fetchColumn() : 0;
    } catch (Exception $e) {
        return 0;
    }
}

// Coleta segura de tabela inteira
function safeFetchAllTable($db, $sql) {
    try {
        $stmt = $db->query($sql);
        return $stmt ? ($stmt->fetchAll(PDO::FETCH_ASSOC) ?: []) : [];
    } catch (Exception $e) {
        return [];
    }
}

// Coleta estatísticas rápidas de arquivos físicos em /images/**
function collectUploadedFilesStats() {
    $baseImagesDir = resolveImagesBaseDir(false);
    $count = 0;
    $totalBytes = 0;

    if (!is_dir($baseImagesDir)) {
        return ['count' => 0, 'totalBytes' => 0];
    }

    try {
        $it = new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator($baseImagesDir, FilesystemIterator::SKIP_DOTS)
        );
        $allowedExt = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg', 'pdf', 'mp4', 'webm'];
        foreach ($it as $fileInfo) {
            if (!$fileInfo->isFile()) continue;
            $name = $fileInfo->getFilename();
            if (strpos($name, '.') === 0) continue;
            $ext = strtolower(pathinfo($name, PATHINFO_EXTENSION));
            if (!in_array($ext, $allowedExt, true)) continue;
            $size = (int)$fileInfo->getSize();
            if ($size > 0 && $size <= 15728640) {
                $count++;
                $totalBytes += $size;
            }
        }
    } catch (Exception $e) {
        error_log('[GestorMF Backup Stats Error] ' . $e->getMessage());
    }

    return ['count' => $count, 'totalBytes' => $totalBytes];
}

// Coleta recursivamente TODOS os arquivos de imagens, fotos, comprovantes e PDFs em /images/**
function collectUploadedFilesForBackup() {
    $baseImagesDir = resolveImagesBaseDir(false);
    $filesManifest = [];
    $seenPaths = [];

    if (!is_dir($baseImagesDir)) {
        return $filesManifest;
    }

    $allowedExt = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg', 'pdf', 'mp4', 'webm'];
    $baseLen = strlen(rtrim(str_replace('\\', '/', $baseImagesDir), '/'));

    try {
        $it = new RecursiveIteratorIterator(
            new RecursiveDirectoryIterator($baseImagesDir, FilesystemIterator::SKIP_DOTS)
        );

        foreach ($it as $fileInfo) {
            if (!$fileInfo->isFile()) continue;
            $filename = $fileInfo->getFilename();
            if (strpos($filename, '.') === 0) continue;

            $ext = strtolower(pathinfo($filename, PATHINFO_EXTENSION));
            if (!in_array($ext, $allowedExt, true)) continue;

            $absPath = str_replace('\\', '/', $fileInfo->getPathname());
            $subRel = ltrim(substr($absPath, $baseLen), '/');
            if ($subRel === '' || strpos($subRel, '..') !== false) continue;

            $rel = '/images/' . $subRel;
            if (isset($seenPaths[$rel])) continue;
            $seenPaths[$rel] = true;

            $size = (int)$fileInfo->getSize();
            if ($size > 0 && $size <= 15728640) { // até 15MB por arquivo
                $content = @file_get_contents($fileInfo->getPathname());
                if ($content !== false) {
                    $filesManifest[] = [
                        'relative_path'  => $rel,
                        'size'           => $size,
                        'sha256'         => hash('sha256', $content),
                        'content_base64' => base64_encode($content)
                    ];
                }
            }
        }
    } catch (Exception $e) {
        error_log('[GestorMF Upload Scan Error] ' . $e->getMessage());
    }

    return $filesManifest;
}

// Coleta todas as 19 tabelas do sistema + imagens físicas
function collectAllDatabaseTables($db) {
    return [
        'system'               => 'GestorMF',
        'format'               => 'json-complete',
        'version'              => '7.5',
        'exportedAt'           => date('c'),
        'settings'             => safeFetchAllTable($db, "SELECT * FROM settings WHERE id = 1")[0] ?? [],
        'vehicles'             => safeFetchAllTable($db, "SELECT * FROM vehicles"),
        'members'              => safeFetchAllTable($db, "SELECT * FROM members"),
        'missions'             => safeFetchAllTable($db, "SELECT * FROM missions"),
        'users'                => safeFetchAllTable($db, "SELECT id, name, email, password_hash, role, title, department, phone, avatar, pix_key, created_at FROM users"),
        'equipment'            => safeFetchAllTable($db, "SELECT * FROM equipment"),
        'rentals'              => safeFetchAllTable($db, "SELECT * FROM rentals"),
        'payout_closures'      => safeFetchAllTable($db, "SELECT * FROM payout_closures"),
        'salary_advances'      => safeFetchAllTable($db, "SELECT * FROM salary_advances"),
        'system_messages'      => safeFetchAllTable($db, "SELECT * FROM system_messages"),
        'push_subscriptions'   => safeFetchAllTable($db, "SELECT * FROM push_subscriptions"),
        'audit_logs'           => safeFetchAllTable($db, "SELECT id, user_id, user_name, action, module, entity_id, details, ip_address, created_at FROM audit_logs ORDER BY id DESC LIMIT 5000"),
        'gps_locations'        => safeFetchAllTable($db, "SELECT id, member_id, member_name, mission_id, lat, lon, speed, heading, accuracy, battery_percent, captured_at, is_active, updated_at FROM gps_locations"),
        'system_migrations'    => safeFetchAllTable($db, "SELECT * FROM system_migrations"),
        'megaprint_clients'    => safeFetchAllTable($db, "SELECT * FROM megaprint_clients"),
        'megaprint_items'      => safeFetchAllTable($db, "SELECT * FROM megaprint_items"),
        'megaprint_quotes'     => safeFetchAllTable($db, "SELECT * FROM megaprint_quotes"),
        'megaprint_sales'      => safeFetchAllTable($db, "SELECT * FROM megaprint_sales"),
        'megaprint_purchases'  => safeFetchAllTable($db, "SELECT * FROM megaprint_purchases"),
        'uploaded_files'       => collectUploadedFilesForBackup()
    ];
}

// Gera snapshot integral criptografado (AES-256-GCM + HMAC-SHA256)
function generateFullBackupData($db) {
    $sec = loadAppSecrets();
    list($encKey, $sigKey) = getBackupKeys($sec);

    $tables = collectAllDatabaseTables($db);
    $plainJson = json_encode($tables, JSON_UNESCAPED_UNICODE | JSON_THROW_ON_ERROR);
    $checksum = hash('sha256', $plainJson);

    $iv = random_bytes(12);
    $tag = '';
    $ciphertext = openssl_encrypt($plainJson, 'aes-256-gcm', $encKey, OPENSSL_RAW_DATA, $iv, $tag);
    if ($ciphertext === false) {
        throw new Exception('Falha ao criptografar dados do backup com AES-256-GCM.');
    }

    $b64Cipher = base64_encode($ciphertext);
    $b64Iv = base64_encode($iv);
    $b64Tag = base64_encode($tag);

    $signedPayload = "{$b64Cipher}|{$b64Iv}|{$b64Tag}|{$checksum}";
    $signature = hash_hmac('sha256', $signedPayload, $sigKey);

    return [
        'system'     => 'GestorMF',
        'format'     => 'aes-256-gcm-encrypted',
        'version'    => '7.5',
        'exportedAt' => date('c'),
        'checksum'   => $checksum,
        'iv'         => $b64Iv,
        'tag'        => $b64Tag,
        'signature'  => $signature,
        'payload'    => $b64Cipher
    ];
}

// Garante tabelas auxiliares/colunas ANTES de iniciar transação MySQL (DDL fora de transação!)
function ensureBackupRestoreSchema($db) {
    $settingsCols = [
        'company_name2'          => 'VARCHAR(150) NULL',
        'tagline'                => 'VARCHAR(255) NULL',
        'phone'                  => 'VARCHAR(50) NULL',
        'email'                  => 'VARCHAR(150) NULL',
        'website'                => 'VARCHAR(255) NULL',
        'cnpj'                   => 'VARCHAR(50) NULL',
        'electric_price_per_kwh' => 'DECIMAL(6,2) DEFAULT 0.95',
        'default_autonomy'       => 'DECIMAL(6,2) DEFAULT 10.00',
        'roles'                  => 'LONGTEXT NULL',
        'accent_color'           => 'VARCHAR(30) NULL',
        'accent_color_secondary' => 'VARCHAR(30) NULL',
        'logo_url'               => 'LONGTEXT NULL',
        'companies'              => 'LONGTEXT NULL',
        'mission_statuses'       => 'LONGTEXT NULL',
        'edition_statuses'       => 'LONGTEXT NULL',
        'vehicle_types'          => 'LONGTEXT NULL',
        'mega_avatar_model'      => "VARCHAR(32) DEFAULT 'model1'"
    ];
    foreach ($settingsCols as $col => $def) {
        try {
            $chk = $db->query("SHOW COLUMNS FROM settings LIKE '{$col}'")->fetch();
            if (!$chk) {
                $db->exec("ALTER TABLE settings ADD COLUMN `{$col}` {$def}");
            }
        } catch (Exception $e) {}
    }

    try {
        $chkNotes = $db->query("SHOW COLUMNS FROM missions LIKE 'member_notes'")->fetch();
        if (!$chkNotes) {
            $db->exec("ALTER TABLE missions ADD COLUMN member_notes LONGTEXT NULL AFTER equipment_allocations");
        }
    } catch (Exception $e) {}

    try {
        $chkPix = $db->query("SHOW COLUMNS FROM users LIKE 'pix_key'")->fetch();
        if (!$chkPix) {
            $db->exec("ALTER TABLE users ADD COLUMN pix_key VARCHAR(100) NULL AFTER phone");
        }
    } catch (Exception $e) {}

    // Garante tabelas do módulo Mega Print caso restaurando em base limpa
    try {
        $db->exec("
            CREATE TABLE IF NOT EXISTS megaprint_clients (
                id VARCHAR(64) PRIMARY KEY,
                name VARCHAR(191) NOT NULL,
                cpf_cnpj VARCHAR(64) NULL,
                phone VARCHAR(64) NULL,
                email VARCHAR(191) NULL,
                address TEXT NULL,
                notes TEXT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");
        $db->exec("
            CREATE TABLE IF NOT EXISTS megaprint_items (
                id VARCHAR(64) PRIMARY KEY,
                name VARCHAR(191) NOT NULL,
                type VARCHAR(32) NOT NULL DEFAULT 'product',
                calc_type VARCHAR(32) NOT NULL DEFAULT 'unit',
                category VARCHAR(64) NOT NULL DEFAULT 'Impressão',
                price DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
                cost DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
                unit_label VARCHAR(32) NOT NULL DEFAULT 'un',
                min_m2 DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
                description TEXT NULL,
                stock_qty INT NOT NULL DEFAULT 0,
                active TINYINT(1) NOT NULL DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");
        $db->exec("
            CREATE TABLE IF NOT EXISTS megaprint_quotes (
                id VARCHAR(64) PRIMARY KEY,
                code VARCHAR(32) NOT NULL UNIQUE,
                client_id VARCHAR(64) NULL,
                client_name VARCHAR(191) NOT NULL,
                client_phone VARCHAR(64) NULL,
                client_email VARCHAR(191) NULL,
                client_document VARCHAR(64) NULL,
                seller_id VARCHAR(64) NULL,
                seller_name VARCHAR(191) NULL,
                issue_date DATE NOT NULL,
                expiry_date DATE NOT NULL,
                items_json LONGTEXT NOT NULL,
                subtotal DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
                discount DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
                total DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
                status VARCHAR(32) NOT NULL DEFAULT 'Pendente',
                sale_id VARCHAR(64) NULL,
                payment_method VARCHAR(64) NULL,
                delivery_deadline VARCHAR(64) NULL,
                notes TEXT NULL,
                created_by VARCHAR(64) NULL,
                art_url LONGTEXT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");
        $db->exec("
            CREATE TABLE IF NOT EXISTS megaprint_sales (
                id VARCHAR(64) PRIMARY KEY,
                code VARCHAR(32) NOT NULL UNIQUE,
                quote_id VARCHAR(64) NULL,
                client_id VARCHAR(64) NULL,
                client_name VARCHAR(191) NOT NULL,
                client_phone VARCHAR(64) NULL,
                seller_name VARCHAR(191) NULL,
                sale_date DATE NOT NULL,
                delivery_date DATE NULL,
                items_json LONGTEXT NOT NULL,
                total DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
                paid_amount DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
                payment_status VARCHAR(32) NOT NULL DEFAULT 'Pendente',
                production_status VARCHAR(32) NOT NULL DEFAULT 'Em Produção',
                sale_type VARCHAR(32) NOT NULL DEFAULT 'Sob Encomenda',
                notes TEXT NULL,
                art_url LONGTEXT NULL,
                production_notes TEXT NULL,
                stage_history LONGTEXT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");
        $db->exec("
            CREATE TABLE IF NOT EXISTS megaprint_purchases (
                id VARCHAR(64) PRIMARY KEY,
                item_id VARCHAR(64) NULL,
                material_name VARCHAR(191) NOT NULL,
                category VARCHAR(64) NOT NULL DEFAULT 'Lonas & Banners',
                supplier VARCHAR(191) NULL,
                purchase_date DATE NOT NULL,
                unit_type VARCHAR(16) NOT NULL DEFAULT 'm2',
                quantity_bought DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
                total_cost DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
                invoice_code VARCHAR(64) NULL,
                notes TEXT NULL,
                created_by VARCHAR(191) NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");
    } catch (Exception $e) {}
}

// Helper dinâmico para restaurar qualquer tabela respeitando as colunas existentes no schema atual
function restoreTableDynamic($db, $tableName, $rows, $options = []) {
    if (!is_array($rows)) return 0;

    $colsStmt = $db->query("SHOW COLUMNS FROM `{$tableName}`");
    if (!$colsStmt) return 0;
    $colMeta = $colsStmt->fetchAll(PDO::FETCH_ASSOC);
    if (empty($colMeta)) return 0;

    $db->exec("DELETE FROM `{$tableName}`");
    if (empty($rows)) return 0;

    $colNames = array_map(function($c) { return $c['Field']; }, $colMeta);
    $placeholders = implode(', ', array_fill(0, count($colNames), '?'));
    $quotedCols = implode(', ', array_map(function($c) { return "`{$c}`"; }, $colNames));
    $stmt = $db->prepare("INSERT INTO `{$tableName}` ({$quotedCols}) VALUES ({$placeholders})");

    $requiredKey = $options['requireField'] ?? 'id';
    $booleanCols = $options['booleanCols'] ?? [];
    $extraCamelMap = $options['aliases'] ?? [];

    $inserted = 0;
    foreach ($rows as $row) {
        if (!is_array($row)) continue;
        if ($requiredKey && empty($row[$requiredKey])) continue;

        $params = [];
        foreach ($colMeta as $meta) {
            $col = $meta['Field'];
            $camel = lcfirst(str_replace(' ', '', ucwords(str_replace('_', ' ', $col))));
            $val = null;
            $found = false;

            if (array_key_exists($col, $row)) {
                $val = $row[$col];
                $found = true;
            } elseif (array_key_exists($camel, $row)) {
                $val = $row[$camel];
                $found = true;
            } elseif (isset($extraCamelMap[$col])) {
                foreach ((array)$extraCamelMap[$col] as $alt) {
                    if (array_key_exists($alt, $row)) {
                        $val = $row[$alt];
                        $found = true;
                        break;
                    }
                }
            }

            if (!$found || $val === null) {
                $typeLower = strtolower($meta['Type'] ?? '');
                $isNullable = strtoupper($meta['Null'] ?? 'YES') === 'YES';
                if (!$isNullable) {
                    $defaultVal = $meta['Default'] ?? null;
                    if ($defaultVal !== null) {
                        $val = $defaultVal;
                    } elseif (strpos($typeLower, 'int') !== false || strpos($typeLower, 'decimal') !== false || strpos($typeLower, 'float') !== false) {
                        $val = 0;
                    } elseif (strpos($typeLower, 'date') === 0) {
                        $val = date('Y-m-d');
                    } elseif (strpos($typeLower, 'timestamp') !== false || strpos($typeLower, 'datetime') !== false) {
                        $val = date('Y-m-d H:i:s');
                    } else {
                        $val = '';
                    }
                } else {
                    $val = null;
                }
            } else {
                if (is_array($val)) {
                    $val = json_encode($val, JSON_UNESCAPED_UNICODE);
                } elseif (in_array($col, $booleanCols, true) || is_bool($val)) {
                    $val = $val ? 1 : 0;
                }
            }
            $params[] = $val;
        }

        $stmt->execute($params);
        $inserted++;
    }

    return $inserted;
}

// ------------------------------------------------------------------------------
// CONSULTAR ESTATÍSTICAS REAIS DE BACKUP DO SERVIDOR (GET action=stats)
// ------------------------------------------------------------------------------
if ($method === 'GET' && $action === 'stats') {
    $fileStats = collectUploadedFilesStats();

    // Conta também imagens embutidas em base64 (avatares, logos, artes, recibos, etc.)
    $inlineImagesCount = 0;
    try {
        $inlineImagesCount += (int)$db->query("SELECT COUNT(*) FROM settings WHERE id = 1 AND logo_url IS NOT NULL AND logo_url != ''")->fetchColumn();
        $inlineImagesCount += (int)$db->query("SELECT COUNT(*) FROM users WHERE avatar IS NOT NULL AND avatar != ''")->fetchColumn();
        $inlineImagesCount += (int)$db->query("SELECT COUNT(*) FROM members WHERE photo_url IS NOT NULL AND photo_url != ''")->fetchColumn();
        $inlineImagesCount += (int)$db->query("SELECT COUNT(*) FROM equipment WHERE (photo_url IS NOT NULL AND photo_url != '') OR (photo_backup IS NOT NULL AND photo_backup != '')")->fetchColumn();
        $inlineImagesCount += (int)$db->query("SELECT COUNT(*) FROM rentals WHERE (pickup_photos_json IS NOT NULL AND pickup_photos_json != '' AND pickup_photos_json != '[]') OR (return_photos_json IS NOT NULL AND return_photos_json != '' AND return_photos_json != '[]') OR (payment_receipt_url IS NOT NULL AND payment_receipt_url != '')")->fetchColumn();
        $inlineImagesCount += (int)$db->query("SELECT COUNT(*) FROM salary_advances WHERE receipt_url IS NOT NULL AND receipt_url != ''")->fetchColumn();
        $inlineImagesCount += (int)$db->query("SELECT COUNT(*) FROM megaprint_quotes WHERE art_url IS NOT NULL AND art_url != ''")->fetchColumn();
        $inlineImagesCount += (int)$db->query("SELECT COUNT(*) FROM megaprint_sales WHERE art_url IS NOT NULL AND art_url != ''")->fetchColumn();
    } catch (Exception $e) {}

    jsonResponse([
        'success' => true,
        'stats' => [
            'missions'              => safeTableCount($db, 'missions'),
            'vehicles'              => safeTableCount($db, 'vehicles'),
            'members'               => safeTableCount($db, 'members'),
            'users'                 => safeTableCount($db, 'users'),
            'equipment'             => safeTableCount($db, 'equipment'),
            'rentals'               => safeTableCount($db, 'rentals'),
            'payoutClosures'        => safeTableCount($db, 'payout_closures'),
            'salaryAdvances'        => safeTableCount($db, 'salary_advances'),
            'megaprintClients'      => safeTableCount($db, 'megaprint_clients'),
            'megaprintItems'        => safeTableCount($db, 'megaprint_items'),
            'megaprintQuotes'       => safeTableCount($db, 'megaprint_quotes'),
            'megaprintSales'        => safeTableCount($db, 'megaprint_sales'),
            'megaprintPurchases'    => safeTableCount($db, 'megaprint_purchases'),
            'uploadedFilesCount'    => $fileStats['count'],
            'uploadedFilesBytes'    => $fileStats['totalBytes'],
            'inlineImagesCount'     => $inlineImagesCount,
            'totalImagesCount'      => $fileStats['count'] + $inlineImagesCount
        ]
    ]);
}

// ------------------------------------------------------------------------------
// DOWNLOAD MANUAL DE BACKUP COMPLETO JSON (DADOS + TODAS AS IMAGENS)
// ------------------------------------------------------------------------------
if ($method === 'GET' && ($action === 'export_json' || $action === 'export')) {
    $backupData = collectAllDatabaseTables($db);
    $filename = 'gestormf_backup_total_' . date('Y-m-d_H-i') . '.json';

    logAudit('BACKUP_DOWNLOAD_JSON', 'BACKUP', $filename, "Download de backup integral (dados + " . count($backupData['uploaded_files']) . " imagens físicas) realizado por {$user['name']}.", $user['id'], $user['name']);

    header('Content-Type: application/json; charset=utf-8');
    header('Content-Disposition: attachment; filename="' . $filename . '"');
    echo json_encode($backupData, JSON_UNESCAPED_UNICODE);
    exit();
}

// ------------------------------------------------------------------------------
// DOWNLOAD MANUAL DE SNAPSHOT CRIPTOGRAFADO OFICIAL (AES-256-GCM)
// ------------------------------------------------------------------------------
if ($method === 'GET' && $action === 'download') {
    $backupData = generateFullBackupData($db);
    $filename = 'gestormf_snapshot_' . date('Y-m-d_H-i') . '.enc.json';

    logAudit('BACKUP_DOWNLOAD', 'BACKUP', $filename, "Download de snapshot integral criptografado (AES-256-GCM) realizado por {$user['name']}.", $user['id'], $user['name']);

    header('Content-Type: application/json; charset=utf-8');
    header('Content-Disposition: attachment; filename="' . $filename . '"');
    echo json_encode($backupData, JSON_UNESCAPED_UNICODE);
    exit();
}

// ------------------------------------------------------------------------------
// RESTAURAÇÃO DE BACKUP INTEGRAL (DADOS + IMAGENS FÍSICAS)
// ------------------------------------------------------------------------------
if ($method === 'POST' && $action === 'restore') {
    $input = null;

    if (isset($_FILES['backup_file']) && is_uploaded_file($_FILES['backup_file']['tmp_name'])) {
        $raw = file_get_contents($_FILES['backup_file']['tmp_name']);
        $input = json_decode($raw, true);
    } else {
        $input = getJsonInput();
    }

    if (!is_array($input)) {
        jsonResponse(['success' => false, 'error' => 'Arquivo de backup inválido ou ilegível.'], 400);
    }

    $format = $input['format'] ?? '';
    $tables = null;

    if ($format === 'aes-256-gcm-encrypted') {
        if (empty($input['payload']) || empty($input['iv']) || empty($input['tag']) || empty($input['signature'])) {
            jsonResponse([
                'success' => false,
                'error'   => 'Arquivo de snapshot criptografado corrompido ou incompleto.'
            ], 400);
        }

        try {
            list($encKey, $sigKey) = getBackupKeys($secrets);
        } catch (Exception $e) {
            jsonResponse(['success' => false, 'error' => 'Chave de segurança do servidor ausente ou mal configurada.'], 500);
        }

        $signedPayload = "{$input['payload']}|{$input['iv']}|{$input['tag']}|" . ($input['checksum'] ?? '');
        $expectedSig = hash_hmac('sha256', $signedPayload, $sigKey);

        if (!hash_equals($expectedSig, (string)$input['signature'])) {
            jsonResponse([
                'success' => false,
                'error'   => 'Falha crítica de segurança: assinatura digital HMAC rejeitada.'
            ], 403);
        }

        $ciphertext = base64_decode($input['payload']);
        $iv = base64_decode($input['iv']);
        $tag = base64_decode($input['tag']);
        $decrypted = openssl_decrypt($ciphertext, 'aes-256-gcm', $encKey, OPENSSL_RAW_DATA, $iv, $tag);

        if ($decrypted === false) {
            jsonResponse([
                'success' => false,
                'error'   => 'Falha de integridade criptográfica AES-256-GCM. Conteúdo corrompido.'
            ], 400);
        }

        if (!empty($input['checksum'])) {
            $computedChecksum = hash('sha256', $decrypted);
            if (!hash_equals($input['checksum'], $computedChecksum)) {
                jsonResponse(['success' => false, 'error' => 'Checksum SHA-256 inválido para o backup descriptografado.'], 400);
            }
        }

        $tables = json_decode($decrypted, true);
    } else {
        if (isset($input['tables']) && is_array($input['tables'])) {
            $tables = $input['tables'];
        } elseif (isset($input['data']) && is_array($input['data'])) {
            $tables = $input['data'];
        } else {
            $tables = $input;
        }
    }

    if (!is_array($tables) || (!isset($tables['missions']) && !isset($tables['vehicles']) && !isset($tables['settings']) && !isset($tables['megaprint_sales']))) {
        jsonResponse([
            'success' => false,
            'error'   => 'Estrutura JSON inválida: o arquivo não contém coleções compatíveis com o GestorMF.'
        ], 400);
    }

    // DDL de esquema sempre ANTES da transação para evitar auto-commit no MySQL
    ensureBackupRestoreSchema($db);

    $restoredCounts = [
        'missions'           => 0,
        'vehicles'           => 0,
        'members'            => 0,
        'users'              => 0,
        'equipment'          => 0,
        'rentals'            => 0,
        'payoutClosures'     => 0,
        'salaryAdvances'     => 0,
        'megaprintClients'   => 0,
        'megaprintItems'     => 0,
        'megaprintQuotes'    => 0,
        'megaprintSales'     => 0,
        'megaprintPurchases' => 0,
        'uploadedFiles'      => 0
    ];

    $db->beginTransaction();

    try {
        // 1. Configurações (incluindo logo e cores visuais)
        if (isset($tables['settings']) && !empty($tables['settings'])) {
            $s = $tables['settings'];
            $comp = $s['company_name'] ?? ($s['companyName'] ?? 'MegaFilmes & Mega Print');
            $comp2 = $s['company_name2'] ?? ($s['companyName2'] ?? 'Mega Print');
            $tagline = $s['tagline'] ?? 'Sistema de Agendas, Equipes e Viaturas';
            $phone = $s['phone'] ?? '(95) 99999-9999';
            $email = $s['email'] ?? 'contato@megafilmes.com.br';
            $website = $s['website'] ?? 'https://megafilmes.com.br';
            $cnpj = $s['cnpj'] ?? '00.000.000/0001-00';
            $fuel = $s['fuel_price_per_liter'] ?? ($s['fuelPricePerLiter'] ?? 6.45);
            $gas = $s['gasoline_price_per_liter'] ?? ($s['gasolinePricePerLiter'] ?? 6.45);
            $die = $s['diesel_price_per_liter'] ?? ($s['dieselPricePerLiter'] ?? 6.89);
            $elec = $s['electric_price_per_kwh'] ?? ($s['electricPricePerKwh'] ?? 0.95);
            $auto = $s['default_autonomy'] ?? ($s['defaultAutonomy'] ?? 10.0);
            $baseLoc = $s['base_location'] ?? ($s['baseLocation'] ?? null);
            $roles = $s['roles'] ?? [];
            $accentColor = $s['accent_color'] ?? ($s['accentColor'] ?? '#f59e0b');
            $accentSec = $s['accent_color_secondary'] ?? ($s['accentColorSecondary'] ?? '#06b6d4');
            $logoUrl = $s['logo_url'] ?? ($s['logoUrl'] ?? null);
            $companies = $s['companies'] ?? null;
            $misStatuses = $s['mission_statuses'] ?? ($s['missionStatuses'] ?? null);
            $editStatuses = $s['edition_statuses'] ?? ($s['editionStatuses'] ?? null);
            $vehTypes = $s['vehicle_types'] ?? ($s['vehicleTypes'] ?? null);
            $megaAvatarModel = $s['mega_avatar_model'] ?? ($s['megaAvatarModel'] ?? 'model1');

            $stmtSet = $db->prepare("
                REPLACE INTO settings (
                    id, company_name, company_name2, tagline, phone, email, website, cnpj,
                    fuel_price_per_liter, gasoline_price_per_liter, diesel_price_per_liter, electric_price_per_kwh, default_autonomy,
                    base_location, roles, accent_color, accent_color_secondary, logo_url, companies, mission_statuses, edition_statuses, vehicle_types, mega_avatar_model
                )
                VALUES (1, :comp, :comp2, :tagline, :phone, :email, :website, :cnpj, :fuel, :gas, :die, :elec, :auto, :base, :roles, :accent, :accent_sec, :logo, :companies, :mis_stat, :edit_stat, :veh_types, :mega_model)
            ");
            $stmtSet->execute([
                ':comp'       => $comp,
                ':comp2'      => $comp2,
                ':tagline'    => $tagline,
                ':phone'      => $phone,
                ':email'      => $email,
                ':website'    => $website,
                ':cnpj'       => $cnpj,
                ':fuel'       => $fuel,
                ':gas'        => $gas,
                ':die'        => $die,
                ':elec'       => $elec,
                ':auto'       => $auto,
                ':base'       => is_array($baseLoc) ? json_encode($baseLoc, JSON_UNESCAPED_UNICODE) : $baseLoc,
                ':roles'      => is_array($roles) ? json_encode($roles, JSON_UNESCAPED_UNICODE) : $roles,
                ':accent'     => $accentColor,
                ':accent_sec' => $accentSec,
                ':logo'       => $logoUrl,
                ':companies'  => is_array($companies) ? json_encode($companies, JSON_UNESCAPED_UNICODE) : $companies,
                ':mis_stat'   => is_array($misStatuses) ? json_encode($misStatuses, JSON_UNESCAPED_UNICODE) : $misStatuses,
                ':edit_stat'  => is_array($editStatuses) ? json_encode($editStatuses, JSON_UNESCAPED_UNICODE) : $editStatuses,
                ':veh_types'  => is_array($vehTypes) ? json_encode($vehTypes, JSON_UNESCAPED_UNICODE) : $vehTypes,
                ':mega_model' => $megaAvatarModel
            ]);
        }

        // 2. Viaturas
        if (isset($tables['vehicles'])) {
            $restoredCounts['vehicles'] = restoreTableDynamic($db, 'vehicles', $tables['vehicles'], [
                'booleanCols' => ['is_archived']
            ]);
        }

        // 3. Colaboradores (incluindo photo_url em base64/URL)
        if (isset($tables['members'])) {
            $restoredCounts['members'] = restoreTableDynamic($db, 'members', $tables['members'], [
                'booleanCols' => ['can_drive', 'active'],
                'aliases' => ['photo_url' => ['avatar']]
            ]);
        }

        // 4. Missões (todas as colunas dinamicamente)
        if (isset($tables['missions'])) {
            $restoredCounts['missions'] = restoreTableDynamic($db, 'missions', $tables['missions'], [
                'booleanCols' => ['is_round_trip', 'is_overdue', 'is_recurring', 'is_multi_day', 'has_lunch_break']
            ]);
        }

        // 5. Contas de Usuários (em loop único sem duplicação)
        if (isset($tables['users']) && is_array($tables['users']) && !empty($tables['users'])) {
            $db->exec("DELETE FROM users");
            $stmtUser = $db->prepare("
                INSERT INTO users (id, name, email, password_hash, role, title, department, phone, avatar, pix_key, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            ");
            foreach ($tables['users'] as $uRow) {
                if (empty($uRow['id']) || empty($uRow['email']) || empty($uRow['password_hash'])) continue;
                $stmtUser->execute([
                    $uRow['id'],
                    $uRow['name'] ?? 'Usuário',
                    $uRow['email'],
                    $uRow['password_hash'],
                    $uRow['role'] ?? 'USER',
                    $uRow['title'] ?? '',
                    $uRow['department'] ?? '',
                    $uRow['phone'] ?? '',
                    $uRow['avatar'] ?? null,
                    $uRow['pix_key'] ?? ($uRow['pixKey'] ?? null),
                    $uRow['created_at'] ?? date('Y-m-d H:i:s')
                ]);
                $restoredCounts['users']++;
            }

            // Mantém apenas a sessão atual válida após reconstrução de usuários
            $allHeaders = getallheaders();
            $authHeader = $allHeaders['Authorization'] ?? $allHeaders['authorization'] ?? '';
            $activeHash = null;
            if (preg_match('/Bearer\s+(\S+)/i', $authHeader, $matches)) {
                $activeHash = hash('sha256', $matches[1]);
            } elseif (!empty($_COOKIE['gestormf_session'])) {
                $activeHash = hash('sha256', $_COOKIE['gestormf_session']);
            }
            if ($activeHash) {
                $db->prepare("DELETE FROM user_sessions WHERE token_hash != ?")->execute([$activeHash]);
            } else {
                $db->exec("DELETE FROM user_sessions");
            }
        }

        // 6. Auditoria & Telemetria GPS
        if (isset($tables['audit_logs'])) {
            restoreTableDynamic($db, 'audit_logs', $tables['audit_logs'], ['requireField' => null]);
        }
        if (isset($tables['gps_locations'])) {
            restoreTableDynamic($db, 'gps_locations', $tables['gps_locations'], [
                'requireField' => 'member_id',
                'booleanCols' => ['is_active']
            ]);
        }

        // 7. Acervo de Equipamentos & Locações
        if (isset($tables['equipment'])) {
            $restoredCounts['equipment'] = restoreTableDynamic($db, 'equipment', $tables['equipment']);
        }
        if (isset($tables['rentals'])) {
            $restoredCounts['rentals'] = restoreTableDynamic($db, 'rentals', $tables['rentals'], [
                'booleanCols' => ['has_damage']
            ]);
        }

        // 8. Fechamentos & Vales
        if (isset($tables['payout_closures'])) {
            $restoredCounts['payoutClosures'] = restoreTableDynamic($db, 'payout_closures', $tables['payout_closures']);
        }
        if (isset($tables['salary_advances'])) {
            $restoredCounts['salaryAdvances'] = restoreTableDynamic($db, 'salary_advances', $tables['salary_advances']);
        }

        // 9. Mensagens & Push Subscriptions
        if (isset($tables['system_messages'])) {
            restoreTableDynamic($db, 'system_messages', $tables['system_messages']);
        }
        if (isset($tables['push_subscriptions'])) {
            restoreTableDynamic($db, 'push_subscriptions', $tables['push_subscriptions'], ['requireField' => 'endpoint']);
        }

        // 10. Módulo Completo Mega Print (Clientes, Produtos/Serviços, Orçamentos, Vendas/Artes, Compras)
        if (isset($tables['megaprint_clients'])) {
            $restoredCounts['megaprintClients'] = restoreTableDynamic($db, 'megaprint_clients', $tables['megaprint_clients']);
        }
        if (isset($tables['megaprint_items'])) {
            $restoredCounts['megaprintItems'] = restoreTableDynamic($db, 'megaprint_items', $tables['megaprint_items'], [
                'booleanCols' => ['active']
            ]);
        }
        if (isset($tables['megaprint_quotes'])) {
            $restoredCounts['megaprintQuotes'] = restoreTableDynamic($db, 'megaprint_quotes', $tables['megaprint_quotes']);
        }
        if (isset($tables['megaprint_sales'])) {
            $restoredCounts['megaprintSales'] = restoreTableDynamic($db, 'megaprint_sales', $tables['megaprint_sales']);
        }
        if (isset($tables['megaprint_purchases'])) {
            $restoredCounts['megaprintPurchases'] = restoreTableDynamic($db, 'megaprint_purchases', $tables['megaprint_purchases']);
        }

        // 11. Anexos Físicos (/images/**)
        if (isset($tables['uploaded_files']) && is_array($tables['uploaded_files'])) {
            $baseImagesDir = resolveImagesBaseDir(true);
            $allowedExtensions = ['jpg', 'jpeg', 'png', 'webp', 'gif', 'svg', 'pdf', 'mp4', 'webm'];

            foreach ($tables['uploaded_files'] as $fItem) {
                $relPath = $fItem['relative_path'] ?? '';
                $b64Content = $fItem['content_base64'] ?? '';
                if (empty($relPath) || empty($b64Content)) continue;

                if (strpos($relPath, '/images/') !== 0 || strpos($relPath, '..') !== false) {
                    continue;
                }

                $subPath = ltrim(substr($relPath, strlen('/images/')), '/\\');
                $ext = strtolower(pathinfo($subPath, PATHINFO_EXTENSION));
                if (!in_array($ext, $allowedExtensions, true)) {
                    continue;
                }

                $targetFile = $baseImagesDir . '/' . $subPath;
                $targetDir = dirname($targetFile);
                if (!is_dir($targetDir)) {
                    @mkdir($targetDir, 0755, true);
                }

                $rawBin = base64_decode($b64Content, true);
                if ($rawBin !== false && strlen($rawBin) > 0 && stripos($rawBin, '<?php') === false && stripos($rawBin, '<script') === false) {
                    if (@file_put_contents($targetFile, $rawBin) !== false) {
                        @chmod($targetFile, 0644);
                        $restoredCounts['uploadedFiles']++;
                    }
                }
            }
        }

        $db->commit();

        logAudit(
            'BACKUP_RESTORE',
            'BACKUP',
            'all',
            "Backup integral restaurado por {$user['name']} ({$restoredCounts['missions']} missões, {$restoredCounts['members']} colaboradores, {$restoredCounts['megaprintSales']} vendas Mega Print, {$restoredCounts['uploadedFiles']} imagens físicas).",
            $user['id'],
            $user['name']
        );
        bumpSyncVersion("backup_restored");

        jsonResponse([
            'success' => true,
            'restoredCounts' => $restoredCounts,
            'message' => 'Backup integral restaurado com 100% de sucesso!'
        ]);
    } catch (Exception $e) {
        if ($db->inTransaction()) {
            $db->rollBack();
        }
        error_log('[GestorMF Restore Error] ' . $e->getMessage());
        jsonResponse([
            'success' => false,
            'error'   => 'Falha na restauração do backup: ' . $e->getMessage()
        ], 500);
    }
}

jsonResponse(['error' => 'Ação não permitida.'], 400);
