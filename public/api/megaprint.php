<?php
// ==============================================================================
// GestorMF API - Sistema Comercial Mega Print (Orçamentos, Vendas e Produtos)
// ==============================================================================
require_once __DIR__ . '/config.php';

$method = $_SERVER['REQUEST_METHOD'];
$db = getDB();

// 1. Garantir tabelas do módulo Mega Print via migração versionada
function ensureMegaPrintTables($db)
{
    runVersionedMigration($db, 'schema_megaprint_v1', function ($db) {
        // Tabela de Clientes da Mega Print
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
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_mp_client_name (name)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");

        // Tabela de Produtos e Serviços Gráficos (suporta m² e unidade)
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
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_mp_items_cat (category),
                INDEX idx_mp_items_type (type)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");

        // Tabela de Orçamentos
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
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_mp_quote_status (status),
                INDEX idx_mp_quote_date (issue_date)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");

        // Tabela de Vendas e Pedidos em Produção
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
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_mp_sale_prod (production_status),
                INDEX idx_mp_sale_pay (payment_status)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");

        // Seed inicial de itens essenciais caso tabela vazia
        $cnt = (int) $db->query("SELECT COUNT(*) FROM megaprint_items")->fetchColumn();
        if ($cnt === 0) {
            seedDefaultMegaPrintItems($db, true);
        }
    });

    // Migração V2 para garantir a carga do catálogo completo e definitivo no banco de dados
    runVersionedMigration($db, 'schema_megaprint_v2_comprehensive_catalog', function ($db) {
        seedDefaultMegaPrintItems($db, true);
    });

    // Migração V3 para suporte a anexos de arte e observações técnicas da produção
    runVersionedMigration($db, 'schema_megaprint_v3_art_attachments', function ($db) {
        try {
            $db->exec("ALTER TABLE megaprint_sales ADD COLUMN art_url LONGTEXT NULL");
        } catch (Exception $e) {
        }
        try {
            $db->exec("ALTER TABLE megaprint_quotes ADD COLUMN art_url LONGTEXT NULL");
        } catch (Exception $e) {
        }
        try {
            $db->exec("ALTER TABLE megaprint_sales ADD COLUMN production_notes TEXT NULL");
        } catch (Exception $e) {
        }
    });

    // Migração V4 para registro histórico de operadores por etapa (Arte, Impressão, Acabamento, Entrega)
    runVersionedMigration($db, 'schema_megaprint_v4_stage_history', function ($db) {
        try {
            $db->exec("ALTER TABLE megaprint_sales ADD COLUMN stage_history LONGTEXT NULL");
        } catch (Exception $e) {
        }
    });

    // Migração V5 para controle de compras de materiais e insumos (Custo Real x Receita Gerada)
    runVersionedMigration($db, 'schema_megaprint_v5_material_purchases', function ($db) {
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
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_mp_purch_date (purchase_date),
                INDEX idx_mp_purch_item (item_id),
                INDEX idx_mp_purch_cat (category)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");
    });

    // Migração V6: Suporte Multi-Empresa na Central Comercial (Mega Print + MegaFilmes)
    runVersionedMigration($db, 'schema_megaprint_v6_company_split', function ($db) {
        $tables = [
            'megaprint_clients',
            'megaprint_items',
            'megaprint_quotes',
            'megaprint_sales',
            'megaprint_purchases',
        ];
        foreach ($tables as $tbl) {
            try {
                $db->exec("ALTER TABLE {$tbl} ADD COLUMN company VARCHAR(32) NOT NULL DEFAULT 'megaprint'");
            } catch (Exception $e) {
            }
            try {
                $db->exec("ALTER TABLE {$tbl} ADD INDEX idx_{$tbl}_company (company)");
            } catch (Exception $e) {
            }
        }
    });

    // Migração V7: Endereço e Observação/Detalhes do Cliente nos Orçamentos
    runVersionedMigration($db, 'schema_megaprint_v7_quote_client_details', function ($db) {
        try {
            $db->exec("ALTER TABLE megaprint_quotes ADD COLUMN client_address VARCHAR(255) NULL AFTER client_document");
        } catch (Exception $e) {
        }
        try {
            $db->exec("ALTER TABLE megaprint_quotes ADD COLUMN client_notes TEXT NULL AFTER client_address");
        } catch (Exception $e) {
        }
    });

    // Migração V8: Almoxarifado / Estoque Interligado à Produção + Prazos de O.S. (Início na Fila e Entrega)
    runVersionedMigration($db, 'schema_megaprint_v8_warehouse_and_os_schedule', function ($db) {
        $db->exec("
            CREATE TABLE IF NOT EXISTS megaprint_stock (
                id VARCHAR(64) PRIMARY KEY,
                company VARCHAR(32) NOT NULL DEFAULT 'megaprint',
                name VARCHAR(191) NOT NULL,
                category VARCHAR(64) NOT NULL DEFAULT 'Insumos Gerais',
                unit VARCHAR(32) NOT NULL DEFAULT 'un',
                current_qty DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
                min_qty DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
                reference_qty DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
                unit_cost DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
                supplier VARCHAR(191) NULL,
                notes TEXT NULL,
                active TINYINT(1) NOT NULL DEFAULT 1,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                INDEX idx_mp_stock_company (company),
                INDEX idx_mp_stock_cat (category)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");

        $db->exec("
            CREATE TABLE IF NOT EXISTS megaprint_stock_movements (
                id VARCHAR(64) PRIMARY KEY,
                company VARCHAR(32) NOT NULL DEFAULT 'megaprint',
                stock_id VARCHAR(64) NOT NULL,
                stock_name VARCHAR(191) NOT NULL,
                movement_type VARCHAR(24) NOT NULL DEFAULT 'entry',
                qty_delta DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
                balance_after DECIMAL(12, 2) NOT NULL DEFAULT 0.00,
                reference_code VARCHAR(64) NULL,
                sale_id VARCHAR(64) NULL,
                purchase_id VARCHAR(64) NULL,
                notes TEXT NULL,
                actor_name VARCHAR(191) NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_mp_stmov_company (company),
                INDEX idx_mp_stmov_stock (stock_id),
                INDEX idx_mp_stmov_sale (sale_id)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");

        try {
            $db->exec("ALTER TABLE megaprint_items ADD COLUMN stock_item_id VARCHAR(64) NULL");
        } catch (Exception $e) {
        }
        try {
            $db->exec("ALTER TABLE megaprint_items ADD COLUMN stock_consumption DECIMAL(10, 4) NOT NULL DEFAULT 1.0000");
        } catch (Exception $e) {
        }

        try {
            $db->exec("ALTER TABLE megaprint_sales ADD COLUMN production_start_date DATE NULL AFTER sale_date");
        } catch (Exception $e) {
        }
        try {
            $db->exec("ALTER TABLE megaprint_sales ADD COLUMN delivery_deadline VARCHAR(64) NULL AFTER delivery_date");
        } catch (Exception $e) {
        }
        try {
            $db->exec("ALTER TABLE megaprint_sales ADD COLUMN payment_method VARCHAR(64) NULL AFTER payment_status");
        } catch (Exception $e) {
        }

        try {
            $db->exec("ALTER TABLE megaprint_purchases ADD COLUMN stock_id VARCHAR(64) NULL AFTER item_id");
        } catch (Exception $e) {
        }

        // Carga inicial de insumos essenciais do Almoxarifado Mega Print se estiver vazio
        $cntStock = (int) $db->query("SELECT COUNT(*) FROM megaprint_stock WHERE company = 'megaprint'")->fetchColumn();
        if ($cntStock === 0) {
            $defaultStock = [
                ['mps-lona-440', 'Bobina Lona Frontlight 440g', 'Lonas & Banners', 'm2', 50.00, 8.00, 50.00, 18.00, 'Bobina padrão para banners, faixas e painéis'],
                ['mps-adesivo-vinil', 'Bobina Adesivo Vinil Brilho / Fosco', 'Adesivos & Vinis', 'm2', 50.00, 8.00, 50.00, 16.00, 'Vinil adesivo branco para impressão digital e recorte'],
                ['mps-adesivo-perf', 'Bobina Adesivo Perfurado p/ Vidro', 'Adesivos & Vinis', 'm2', 30.00, 5.00, 30.00, 28.00, 'Película perfurada para vitrines e veículos'],
                ['mps-papel-a4', 'Papel Sulfite A4 75g / 90g', 'Papelaria & Impressão', 'folha', 500.00, 100.00, 500.00, 0.08, 'Folhas A4 avulsas/resmas para impressão rápida'],
                ['mps-papel-foto', 'Papel Fotográfico Glossy A4', 'Papelaria & Impressão', 'folha', 100.00, 20.00, 100.00, 0.65, 'Papel fotográfico brilho alta resolução'],
                ['mps-chapa-acrilico', 'Chapa de Acrílico Cristal / Branco', 'Placas & Sinalização', 'm2', 10.00, 2.00, 10.00, 145.00, 'Acrílico para placas PIX, troféus e letreiros'],
                ['mps-chapa-ps-pvc', 'Chapa PS / PVC Expandido', 'Placas & Sinalização', 'm2', 15.00, 3.00, 15.00, 48.00, 'Placas de sinalização interna e externa'],
                ['mps-caneca-sub', 'Caneca Branca Sublimática 325ml', 'Brindes & Promocional', 'un', 36.00, 10.00, 36.00, 11.50, 'Caneca de porcelana resinada para personalização'],
            ];
            $insSt = $db->prepare("
                INSERT IGNORE INTO megaprint_stock (id, company, name, category, unit, current_qty, min_qty, reference_qty, unit_cost, notes, active)
                VALUES (?, 'megaprint', ?, ?, ?, ?, ?, ?, ?, ?, 1)
            ");
            foreach ($defaultStock as $ds) {
                $insSt->execute($ds);
            }

            // Vincula automaticamente itens existentes do catálogo compatíveis que ainda não tenham vínculo
            $autoLinks = [
                ['%perfurado%', 'mps-adesivo-perf'],
                ['%adesivo%', 'mps-adesivo-vinil'],
                ['%lona%', 'mps-lona-440'],
                ['%banner%', 'mps-lona-440'],
                ['%faixa%', 'mps-lona-440'],
                ['%fotograf%', 'mps-papel-foto'],
                ['%sulfite%', 'mps-papel-a4'],
                ['%a4%', 'mps-papel-a4'],
                ['%acrilic%', 'mps-chapa-acrilico'],
                ['%placa pix%', 'mps-chapa-acrilico'],
                ['%pvc%', 'mps-chapa-ps-pvc'],
                ['%placa ps%', 'mps-chapa-ps-pvc'],
                ['%caneca%', 'mps-caneca-sub'],
            ];
            $updLink = $db->prepare("UPDATE megaprint_items SET stock_item_id = ? WHERE company = 'megaprint' AND stock_item_id IS NULL AND LOWER(name) LIKE ?");
            foreach ($autoLinks as $al) {
                $updLink->execute([$al[1], $al[0]]);
            }
        }
    });

    // Migração V9: Nível explícito de prioridade na produção (normal | high | urgent)
    runVersionedMigration($db, 'schema_megaprint_v9_production_priority', function ($db) {
        try {
            $db->exec("ALTER TABLE megaprint_sales ADD COLUMN production_priority VARCHAR(24) NOT NULL DEFAULT 'normal' AFTER production_status");
        } catch (Exception $e) {
        }
    });

    // Migração V10: Link / Caminho do Servidor MegaPrint nas Ordens de Serviço
    runVersionedMigration($db, 'schema_megaprint_v10_server_link', function ($db) {
        try {
            $db->exec("ALTER TABLE megaprint_sales ADD COLUMN server_link TEXT NULL AFTER art_url");
        } catch (Exception $e) {
        }
    });

    // Migração V11: Dados cadastrais completos do cliente nas vendas / O.S.
    runVersionedMigration($db, 'schema_megaprint_v9_sale_client_details', function ($db) {
        $cols = [
            'client_document' => "VARCHAR(64) NULL AFTER client_phone",
            'client_email'    => "VARCHAR(191) NULL AFTER client_document",
            'client_address'  => "VARCHAR(255) NULL AFTER client_email",
            'client_notes'    => "TEXT NULL AFTER client_address",
        ];
        foreach ($cols as $col => $def) {
            try {
                $db->exec("ALTER TABLE megaprint_sales ADD COLUMN {$col} {$def}");
            } catch (Exception $e) {
            }
        }
    });

    // Migração V12: Histórico detalhado de pagamentos / parcelas recebidas por O.S.
    runVersionedMigration($db, 'schema_megaprint_v12_payment_history', function ($db) {
        try {
            $db->exec("ALTER TABLE megaprint_sales ADD COLUMN payment_history LONGTEXT NULL AFTER stage_history");
        } catch (Exception $e) {
        }
    });
}

function computeMegaPrintStockMetrics($row)
{
    $curr = round((float) ($row['current_qty'] ?? 0), 2);
    $min = round((float) ($row['min_qty'] ?? 0), 2);
    $ref = round((float) ($row['reference_qty'] ?? 0), 2);
    $cost = round((float) ($row['unit_cost'] ?? 0), 2);
    $effectiveMin = $min > 0 ? $min : ($ref > 0 ? round($ref * 0.15, 2) : 0);

    $isOut = $curr <= 0;
    $isLow = !$isOut && $effectiveMin > 0 && $curr <= $effectiveMin;
    $status = $isOut ? 'out' : ($isLow ? 'low' : 'ok');

    $row['current_qty'] = $curr;
    $row['min_qty'] = $min;
    $row['reference_qty'] = $ref;
    $row['effective_min_qty'] = $effectiveMin;
    $row['unit_cost'] = $cost;
    $row['is_out_of_stock'] = $isOut;
    $row['is_low_stock'] = $isLow;
    $row['stock_status'] = $status;
    $row['active'] = (bool) ($row['active'] ?? 1);
    return $row;
}

function resolveCommercialCompany($user, $data = null)
{
    $raw = '';
    if (is_array($data) && !empty($data['company'])) {
        $raw = (string) $data['company'];
    } elseif (!empty($_GET['company'])) {
        $raw = (string) $_GET['company'];
    }
    $clean = strtolower(trim($raw));
    $company = ($clean === 'megafilmes' || $clean === 'mega_filmes' || $clean === 'filmes')
        ? 'megafilmes'
        : 'megaprint';

    if ($company === 'megafilmes') {
        $role = strtoupper(trim((string) ($user['role'] ?? 'USER')));
        if ($role !== 'ADMIN') {
            jsonError('Acesso restrito: a Central Comercial da MegaFilmes é exclusiva para Administradores.', 403);
        }
    }
    return $company;
}

function generateUniqueMegaPrintSaleCode($db, $company, $dateStr = null)
{
    $ts = $dateStr ? strtotime($dateStr) : time();
    if (!$ts)
        $ts = time();
    $prefix = ($company === 'megafilmes' ? 'MFV-' : 'VND-') . date('Ym', $ts);
    $stmtSeq = $db->prepare("SELECT COUNT(*) FROM megaprint_sales WHERE code LIKE ?");
    $stmtSeq->execute(["{$prefix}%"]);
    $seq = (int) $stmtSeq->fetchColumn() + 1;

    $stmtCheck = $db->prepare("SELECT id FROM megaprint_sales WHERE code = ? LIMIT 1");
    for ($attempt = 0; $attempt < 50; $attempt++) {
        $candidate = sprintf("%s-%03d", $prefix, $seq + $attempt);
        $stmtCheck->execute([$candidate]);
        if (!$stmtCheck->fetch()) {
            return $candidate;
        }
    }
    return sprintf("%s-%s", $prefix, substr((string) round(microtime(true) * 1000), -5));
}

function debitMegaPrintStockForSale($db, $company, $saleId, $saleCode, $clientName, $soldItems, $actorName)
{
    $stockDebited = [];
    $stockAlerts = [];
    if (!is_array($soldItems) || count($soldItems) === 0) {
        return ['stock_debited' => [], 'stock_alerts' => []];
    }

    try {
        foreach ($soldItems as $idx => $sItem) {
            $stockRow = null;
            $consumptionFactor = 1.0;

            // 1. Tenta pelo stock_item_id direto no item
            if (!empty($sItem['stock_item_id'])) {
                $st = $db->prepare("SELECT * FROM megaprint_stock WHERE id = ? AND active = 1 LIMIT 1");
                $st->execute([$sItem['stock_item_id']]);
                $stockRow = $st->fetch(PDO::FETCH_ASSOC) ?: null;
                if (!empty($sItem['stock_consumption']) && (float) $sItem['stock_consumption'] > 0) {
                    $consumptionFactor = (float) $sItem['stock_consumption'];
                }
            }

            // 2. Tenta pelo item_id do catálogo
            if (!$stockRow && !empty($sItem['item_id'])) {
                $stCat = $db->prepare("SELECT stock_item_id, stock_consumption FROM megaprint_items WHERE id = ? LIMIT 1");
                $stCat->execute([$sItem['item_id']]);
                $catRow = $stCat->fetch(PDO::FETCH_ASSOC);
                if (!empty($catRow['stock_item_id'])) {
                    $st = $db->prepare("SELECT * FROM megaprint_stock WHERE id = ? AND active = 1 LIMIT 1");
                    $st->execute([$catRow['stock_item_id']]);
                    $stockRow = $st->fetch(PDO::FETCH_ASSOC) ?: null;
                    if (!empty($catRow['stock_consumption']) && (float) $catRow['stock_consumption'] > 0) {
                        $consumptionFactor = (float) $catRow['stock_consumption'];
                    }
                }
            }

            // 3. Tenta pelo nome exato do item no catálogo ou diretamente no Almoxarifado
            $soldName = trim((string) ($sItem['name'] ?? ''));
            if (!$stockRow && $soldName !== '') {
                $stCatN = $db->prepare("SELECT stock_item_id, stock_consumption FROM megaprint_items WHERE company = ? AND LOWER(name) = LOWER(?) AND stock_item_id IS NOT NULL AND stock_item_id != '' LIMIT 1");
                $stCatN->execute([$company, $soldName]);
                $catRowN = $stCatN->fetch(PDO::FETCH_ASSOC);
                if (!empty($catRowN['stock_item_id'])) {
                    $st = $db->prepare("SELECT * FROM megaprint_stock WHERE id = ? AND active = 1 LIMIT 1");
                    $st->execute([$catRowN['stock_item_id']]);
                    $stockRow = $st->fetch(PDO::FETCH_ASSOC) ?: null;
                    if (!empty($catRowN['stock_consumption']) && (float) $catRowN['stock_consumption'] > 0) {
                        $consumptionFactor = (float) $catRowN['stock_consumption'];
                    }
                }

                if (!$stockRow) {
                    $stDirect = $db->prepare("SELECT * FROM megaprint_stock WHERE company = ? AND active = 1 AND LOWER(name) = LOWER(?) LIMIT 1");
                    $stDirect->execute([$company, $soldName]);
                    $stockRow = $stDirect->fetch(PDO::FETCH_ASSOC) ?: null;
                }
            }

            if ($stockRow) {
                $qty = max(0.01, (float) ($sItem['quantity'] ?? 1));
                $calcType = (string) ($sItem['calc_type'] ?? 'unit');
                $w = (float) ($sItem['width'] ?? 0);
                $h = (float) ($sItem['height'] ?? 0);
                $m2Val = (float) ($sItem['m2'] ?? 0);
                if ($m2Val <= 0 && $w > 0 && $h > 0) {
                    $m2Val = $w * $h;
                }

                if ($calcType === 'm2' || ($stockRow['unit'] === 'm2' && $m2Val > 0)) {
                    $baseAmount = ($m2Val > 0 ? $m2Val : 1.0) * $qty;
                } else {
                    $baseAmount = $qty;
                }

                $debitQty = round($baseAmount * $consumptionFactor, 2);
                if ($debitQty > 0) {
                    $updSt = $db->prepare("UPDATE megaprint_stock SET current_qty = current_qty - ? WHERE id = ?");
                    $updSt->execute([$debitQty, $stockRow['id']]);

                    try {
                        $updCatLegacy = $db->prepare("UPDATE megaprint_items SET stock_qty = GREATEST(0, ROUND(?)) WHERE stock_item_id = ?");
                        $updCatLegacy->execute([(float) $stockRow['current_qty'] - $debitQty, $stockRow['id']]);
                    } catch (Exception $eLeg) {
                    }

                    $reSt = $db->prepare("SELECT * FROM megaprint_stock WHERE id = ? LIMIT 1");
                    $reSt->execute([$stockRow['id']]);
                    $afterRow = computeMegaPrintStockMetrics($reSt->fetch(PDO::FETCH_ASSOC) ?: $stockRow);

                    $movId = 'mpsm-' . round(microtime(true) * 1000) . '-' . $idx . '-' . mt_rand(10, 99);
                    $insMov = $db->prepare("
                        INSERT INTO megaprint_stock_movements (
                            id, company, stock_id, stock_name, movement_type, qty_delta, balance_after,
                            reference_code, sale_id, notes, actor_name
                        ) VALUES (?, ?, ?, ?, 'sale_debit', ?, ?, ?, ?, ?, ?)
                    ");
                    $insMov->execute([
                        $movId,
                        $company,
                        $stockRow['id'],
                        $stockRow['name'],
                        -$debitQty,
                        $afterRow['current_qty'],
                        $saleCode,
                        $saleId,
                        "Baixa automática O.S. #{$saleCode} ({$clientName}) • {$soldName}",
                        $actorName,
                    ]);

                    $stockDebited[] = [
                        'stock_id' => $stockRow['id'],
                        'name' => $stockRow['name'],
                        'unit' => $stockRow['unit'],
                        'debited' => $debitQty,
                        'balance_after' => $afterRow['current_qty'],
                        'status' => $afterRow['stock_status'],
                    ];

                    if ($afterRow['stock_status'] === 'out' || $afterRow['stock_status'] === 'low') {
                        $stockAlerts[$stockRow['id']] = [
                            'stock_id' => $stockRow['id'],
                            'name' => $stockRow['name'],
                            'unit' => $stockRow['unit'],
                            'current_qty' => $afterRow['current_qty'],
                            'min_qty' => $afterRow['effective_min_qty'],
                            'status' => $afterRow['stock_status'],
                        ];
                    }
                }
            }
        }
    } catch (Exception $eStock) {
        // Nunca bloqueia a criação da venda por falha auxiliar de estoque
    }

    return [
        'stock_debited' => $stockDebited,
        'stock_alerts' => array_values($stockAlerts),
    ];
}

function getMegaFilmesDefaultItems()
{
    return [
        [
            'id' => 'mf-item-cobertura-foto',
            'name' => 'Cobertura Fotográfica de Evento (Até 4h)',
            'type' => 'service',
            'calc_type' => 'unit',
            'category' => 'Fotografia',
            'price' => 1200.00,
            'cost' => 350.00,
            'unit_label' => 'serviço',
            'min_m2' => 0,
            'description' => 'Cobertura fotográfica profissional em alta resolução com tratamento e entrega digital.',
            'stock_qty' => 0,
        ],
        [
            'id' => 'mf-item-filmagem-4k',
            'name' => 'Filmagem 4K & Aftermovie de Evento',
            'type' => 'service',
            'calc_type' => 'unit',
            'category' => 'Filmagem & Vídeo',
            'price' => 2400.00,
            'cost' => 650.00,
            'unit_label' => 'serviço',
            'min_m2' => 0,
            'description' => 'Captação cinematográfica 4K com estabilizador, edição completa, color grading e trilha sonora.',
            'stock_qty' => 0,
        ],
        [
            'id' => 'mf-item-drone-4k',
            'name' => 'Captação Aérea com Drone 4K',
            'type' => 'service',
            'calc_type' => 'unit',
            'category' => 'Drone & Aéreo',
            'price' => 950.00,
            'cost' => 250.00,
            'unit_label' => 'diária',
            'min_m2' => 0,
            'description' => 'Imagens aéreas estabilizadas em 4K com piloto habilitado para eventos, obras e institucionais.',
            'stock_qty' => 0,
        ],
        [
            'id' => 'mf-item-live-streaming',
            'name' => 'Transmissão Ao Vivo (Live Multi-Câmera)',
            'type' => 'service',
            'calc_type' => 'unit',
            'category' => 'Transmissão Ao Vivo',
            'price' => 3200.00,
            'cost' => 900.00,
            'unit_label' => 'evento',
            'min_m2' => 0,
            'description' => 'Estrutura completa de switcher, múltiplas câmeras, áudio direto e transmissão YouTube/Instagram.',
            'stock_qty' => 0,
        ],
        [
            'id' => 'mf-item-video-institucional',
            'name' => 'Vídeo Institucional / Comercial Corporativo',
            'type' => 'service',
            'calc_type' => 'unit',
            'category' => 'Institucional & Publicidade',
            'price' => 3800.00,
            'cost' => 950.00,
            'unit_label' => 'projeto',
            'min_m2' => 0,
            'description' => 'Roteiro, captação com iluminação cênica, locução/entrevistas, motion graphics e finalização.',
            'stock_qty' => 0,
        ],
        [
            'id' => 'mf-item-pacote-reels',
            'name' => 'Pacote de Reels / Conteúdo Vertical (4 vídeos)',
            'type' => 'service',
            'calc_type' => 'unit',
            'category' => 'Social Media',
            'price' => 1400.00,
            'cost' => 350.00,
            'unit_label' => 'pacote',
            'min_m2' => 0,
            'description' => 'Captação e edição dinâmica de 4 vídeos verticais otimizados para Instagram, TikTok e Reels.',
            'stock_qty' => 0,
        ],
        [
            'id' => 'mf-item-totem-evento',
            'name' => 'Totem Fotográfico Interativo em Evento (4h)',
            'type' => 'service',
            'calc_type' => 'unit',
            'category' => 'Totem Fotográfico',
            'price' => 1500.00,
            'cost' => 380.00,
            'unit_label' => 'evento',
            'min_m2' => 0,
            'description' => 'Totem fotográfico com moldura personalizada, impressões ilimitadas e operador dedicado no local.',
            'stock_qty' => 0,
        ],
        [
            'id' => 'mf-item-formatura-completa',
            'name' => 'Cobertura Completa de Formatura (Foto + Vídeo)',
            'type' => 'service',
            'calc_type' => 'unit',
            'category' => 'Eventos & Formaturas',
            'price' => 4500.00,
            'cost' => 1300.00,
            'unit_label' => 'evento',
            'min_m2' => 0,
            'description' => 'Equipe completa de fotógrafos e cinegrafistas para colação e baile com entrega editada.',
            'stock_qty' => 0,
        ],
        [
            'id' => 'mf-item-ensaio-corporativo',
            'name' => 'Ensaio Fotográfico Corporativo / Retratos',
            'type' => 'service',
            'calc_type' => 'unit',
            'category' => 'Fotografia',
            'price' => 850.00,
            'cost' => 200.00,
            'unit_label' => 'sessão',
            'min_m2' => 0,
            'description' => 'Sessão de retratos profissionais com iluminação de estúdio portátil e tratamento fino.',
            'stock_qty' => 0,
        ],
        [
            'id' => 'mf-item-edicao-avulsa',
            'name' => 'Edição & Pós-Produção de Vídeo (Avulso)',
            'type' => 'service',
            'calc_type' => 'unit',
            'category' => 'Pós-Produção',
            'price' => 450.00,
            'cost' => 120.00,
            'unit_label' => 'vídeo',
            'min_m2' => 0,
            'description' => 'Montagem, cortes, legendas, correção de cor e finalização em alta definição.',
            'stock_qty' => 0,
        ],
    ];
}

function seedDefaultMegaFilmesItems($db, $force = false)
{
    $items = getMegaFilmesDefaultItems();
    $stmt = $db->prepare("
        INSERT INTO megaprint_items (id, company, name, type, calc_type, category, price, cost, unit_label, min_m2, description, stock_qty, active)
        VALUES (:id, 'megafilmes', :name, :type, :calc_type, :category, :price, :cost, :unit_label, :min_m2, :description, :stock_qty, 1)
        ON DUPLICATE KEY UPDATE
            company = 'megafilmes',
            name = VALUES(name),
            category = VALUES(category),
            unit_label = VALUES(unit_label),
            description = VALUES(description),
            active = 1
    ");
    foreach ($items as $it) {
        $stmt->execute([
            ':id' => $it['id'],
            ':name' => $it['name'],
            ':type' => $it['type'],
            ':calc_type' => $it['calc_type'],
            ':category' => $it['category'],
            ':price' => $it['price'],
            ':cost' => $it['cost'],
            ':unit_label' => $it['unit_label'],
            ':min_m2' => $it['min_m2'],
            ':description' => $it['description'],
            ':stock_qty' => $it['stock_qty'],
        ]);
    }
}

// Catálogo padrão profissional de produtos e serviços gráficos da Mega Print
function getMegaPrintDefaultItems()
{
    return [
        // --- 1. LONAS & BANNERS ---
        [
            'id' => 'mp-item-lona-front-440',
            'name' => 'Lona Frontlight 440g (Banner / Fachada)',
            'type' => 'product',
            'calc_type' => 'm2',
            'category' => 'Lonas & Banners',
            'price' => 55.00,
            'cost' => 22.00,
            'unit_label' => 'm²',
            'min_m2' => 0.50,
            'description' => 'Impressão digital solvente/eco em lona 440g com acabamento em bastão e ponteiras ou ilhós metálicos antiferrugem nas bordas.'
        ],
        [
            'id' => 'mp-item-lona-back-440',
            'name' => 'Lona Backlight 440g (Luminosos / Painéis)',
            'type' => 'product',
            'calc_type' => 'm2',
            'category' => 'Lonas & Banners',
            'price' => 75.00,
            'cost' => 32.00,
            'unit_label' => 'm²',
            'min_m2' => 0.50,
            'description' => 'Lona translúcida de alta difusão de luz para backlights, caixas de luz e fachadas luminosas internas e externas.'
        ],
        [
            'id' => 'mp-item-lona-mesh-vento',
            'name' => 'Lona Mesh Microperfurada (Anti-vento)',
            'type' => 'product',
            'calc_type' => 'm2',
            'category' => 'Lonas & Banners',
            'price' => 85.00,
            'cost' => 36.00,
            'unit_label' => 'm²',
            'min_m2' => 1.00,
            'description' => 'Lona perfurada permeável ao vento, indicada para grandes fachadas, empenas de edifícios, palcos e locais com forte corrente de ar.'
        ],
        [
            'id' => 'mp-item-lona-fosca-cenario',
            'name' => 'Lona Fosca 440g Anti-reflexo (Backdrop / Cenário)',
            'type' => 'product',
            'calc_type' => 'm2',
            'category' => 'Lonas & Banners',
            'price' => 65.00,
            'cost' => 26.00,
            'unit_label' => 'm²',
            'min_m2' => 1.00,
            'description' => 'Lona com acabamento totalmente fosco sem reflexo, ideal para fundos de palco, coletivas de imprensa, formaturas e ensaios fotográficos.'
        ],
        [
            'id' => 'mp-item-banner-rollup-80x200',
            'name' => 'Banner Roll-Up Retrátil 80x200cm Completo',
            'type' => 'product',
            'calc_type' => 'unit',
            'category' => 'Lonas & Banners',
            'price' => 180.00,
            'cost' => 85.00,
            'unit_label' => 'un',
            'min_m2' => 0.00,
            'description' => 'Estrutura retrátil em alumínio escovado com lona fotográfica 440g instalada e bolsa para transporte inclusa.'
        ],
        [
            'id' => 'mp-item-wind-banner-comp',
            'name' => 'Wind Banner / Fly Banner Completo (Haste + Base)',
            'type' => 'product',
            'calc_type' => 'unit',
            'category' => 'Lonas & Banners',
            'price' => 240.00,
            'cost' => 110.00,
            'unit_label' => 'un',
            'min_m2' => 0.00,
            'description' => 'Bandeira em tecido poliéster microperfurado estampa dupla-face por sublimação, haste em fibra articulada e base plástica para água/areia.'
        ],
        [
            'id' => 'mp-item-faixa-lona-madeira',
            'name' => 'Faixa Promocional em Lona com Madeira e Cordão',
            'type' => 'product',
            'calc_type' => 'm2',
            'category' => 'Lonas & Banners',
            'price' => 50.00,
            'cost' => 20.00,
            'unit_label' => 'm²',
            'min_m2' => 0.50,
            'description' => 'Faixa comercial para anúncios rápidos, inaugurações e promoções em lona com sarrafos de madeira grampeados nas pontas.'
        ],

        // --- 2. ADESIVOS & PELÍCULAS ---
        [
            'id' => 'mp-item-adesivo-vinil-brilho',
            'name' => 'Adesivo Vinil Brilho / Fosco (Impressão Digital)',
            'type' => 'product',
            'calc_type' => 'm2',
            'category' => 'Adesivos & Vinis',
            'price' => 68.00,
            'cost' => 25.00,
            'unit_label' => 'm²',
            'min_m2' => 0.20,
            'description' => 'Vinil autoadesivo monomérico premium para superfícies lisas, paredes, chapas e comunicação visual geral com corte reto.'
        ],
        [
            'id' => 'mp-item-adesivo-contorno-corte',
            'name' => 'Adesivo com Recorte Eletrônico / Contorno Digital',
            'type' => 'product',
            'calc_type' => 'm2',
            'category' => 'Adesivos & Vinis',
            'price' => 95.00,
            'cost' => 35.00,
            'unit_label' => 'm²',
            'min_m2' => 0.30,
            'description' => 'Adesivos com corte digital de precisão no contorno exato da arte (rótulos de produtos, brindes, stickers e selos).'
        ],
        [
            'id' => 'mp-item-adesivo-perfurado-vidro',
            'name' => 'Adesivo Perfurado p/ Vidros e Veículos',
            'type' => 'product',
            'calc_type' => 'm2',
            'category' => 'Adesivos & Vinis',
            'price' => 85.00,
            'cost' => 35.00,
            'unit_label' => 'm²',
            'min_m2' => 0.50,
            'description' => 'Película perfurada com visão de dentro para fora e arte visível por fora, ideal para vidros traseiros automotivos e vitrines comerciais.'
        ],
        [
            'id' => 'mp-item-adesivo-transparente-cristal',
            'name' => 'Adesivo Vinil Transparente Cristal',
            'type' => 'product',
            'calc_type' => 'm2',
            'category' => 'Adesivos & Vinis',
            'price' => 80.00,
            'cost' => 30.00,
            'unit_label' => 'm²',
            'min_m2' => 0.30,
            'description' => 'Adesivo de fundo incolor para vitrines, copos transparentes e superfícies translúcidas com destaque das cores.'
        ],
        [
            'id' => 'mp-item-adesivo-jateado-privacidade',
            'name' => 'Adesivo Jateado para Divisórias e Vidros',
            'type' => 'product',
            'calc_type' => 'm2',
            'category' => 'Adesivos & Vinis',
            'price' => 90.00,
            'cost' => 38.00,
            'unit_label' => 'm²',
            'min_m2' => 0.50,
            'description' => 'Película com efeito de vidro jateado para privacidade em salas de reunião, escritórios, consultórios e janelas residenciais.'
        ],
        [
            'id' => 'mp-item-adesivo-piso-antiderrapante',
            'name' => 'Adesivo para Piso com Laminação Antiderrapante',
            'type' => 'product',
            'calc_type' => 'm2',
            'category' => 'Adesivos & Vinis',
            'price' => 110.00,
            'cost' => 45.00,
            'unit_label' => 'm²',
            'min_m2' => 0.50,
            'description' => 'Vinil de alta aderência com laminação protetora grossa antiderrapante e resistente a tráfego intenso de pedestres e limpeza.'
        ],
        [
            'id' => 'mp-item-adesivo-automotivo-envelop',
            'name' => 'Adesivo Automotivo / Envelopamento Comercial',
            'type' => 'product',
            'calc_type' => 'm2',
            'category' => 'Adesivos & Vinis',
            'price' => 125.00,
            'cost' => 50.00,
            'unit_label' => 'm²',
            'min_m2' => 0.50,
            'description' => 'Vinil polimérico automotivo moldável com laminação protetora contra raios UV e riscos para envelopamento de frotas.'
        ],
        [
            'id' => 'mp-item-rotulo-bopp-folha-a4',
            'name' => 'Rótulos Adesivos em Folha A4/A3 com Recorte Digital',
            'type' => 'product',
            'calc_type' => 'unit',
            'category' => 'Adesivos & Vinis',
            'price' => 5.00,
            'cost' => 1.80,
            'unit_label' => 'folha',
            'min_m2' => 0.00,
            'description' => 'Folha impressa em alta resolução à prova dágua com dezenas de adesivos cortados prontos para destacar e colar.'
        ],

        // --- 3. FACHADAS & PLACAS RÍGIDAS ---
        [
            'id' => 'mp-item-placa-ps-2mm',
            'name' => 'Placa Rígida em PS / PVC Expandido 2mm',
            'type' => 'product',
            'calc_type' => 'm2',
            'category' => 'Placas & Sinalização',
            'price' => 140.00,
            'cost' => 50.00,
            'unit_label' => 'm²',
            'min_m2' => 0.25,
            'description' => 'Chapa leve de poliestireno (PS) 2mm com vinil impresso laminado, ideal para sinalização interna, quadros e avisos.'
        ],
        [
            'id' => 'mp-item-placa-ps-3mm',
            'name' => 'Placa Rígida em PS / PVC Expandido 3mm',
            'type' => 'product',
            'calc_type' => 'm2',
            'category' => 'Placas & Sinalização',
            'price' => 180.00,
            'cost' => 65.00,
            'unit_label' => 'm²',
            'min_m2' => 0.25,
            'description' => 'Chapa de maior espessura e rigidez com adesivo laminado protetor para sinalização externa de lojas, obras e avisos.'
        ],
        [
            'id' => 'mp-item-fachada-acm-3mm',
            'name' => 'Placa / Revestimento em ACM 3mm com Vinil Laminado',
            'type' => 'product',
            'calc_type' => 'm2',
            'category' => 'Fachadas & ACM',
            'price' => 280.00,
            'cost' => 110.00,
            'unit_label' => 'm²',
            'min_m2' => 0.50,
            'description' => 'Painel de alumínio composto (ACM) 3mm premium de máxima durabilidade contra sol e intempéries para fachadas corporativas.'
        ],
        [
            'id' => 'mp-item-letras-caixa-pvc',
            'name' => 'Letras Caixa em PVC Expandido 10mm / 20mm',
            'type' => 'product',
            'calc_type' => 'm2',
            'category' => 'Fachadas & ACM',
            'price' => 390.00,
            'cost' => 150.00,
            'unit_label' => 'm²',
            'min_m2' => 0.50,
            'description' => 'Letras e logotipos em alto relevo 3D usinados em router de precisão com acabamento em pintura automotiva fosca ou brilhante.'
        ],
        [
            'id' => 'mp-item-placa-acrilico-cristal-inox',
            'name' => 'Placa em Acrílico Cristal 3mm com Espaçadores Inox',
            'type' => 'product',
            'calc_type' => 'm2',
            'category' => 'Placas & Sinalização',
            'price' => 350.00,
            'cost' => 140.00,
            'unit_label' => 'm²',
            'min_m2' => 0.20,
            'description' => 'Placa nobre de acrílico cristal virgem com impressão espelhada no verso e kit de prolongadores em inox para recepção e consultórios.'
        ],
        [
            'id' => 'mp-item-placa-seguranca-fotolum',
            'name' => 'Placa de Sinalização Fotoluminescente (ABNT / Bombeiros)',
            'type' => 'product',
            'calc_type' => 'unit',
            'category' => 'Placas & Sinalização',
            'price' => 35.00,
            'cost' => 12.00,
            'unit_label' => 'un',
            'min_m2' => 0.00,
            'description' => 'Placa de rota de fuga, extintores e hidrantes com pigmento fotoluminescente que brilha na escuridão por até 8 horas.'
        ],
        [
            'id' => 'mp-item-cavalete-metalon-duplo',
            'name' => 'Cavalete Comercial em Metalon com Lona Dupla Face',
            'type' => 'product',
            'calc_type' => 'unit',
            'category' => 'Placas & Sinalização',
            'price' => 220.00,
            'cost' => 95.00,
            'unit_label' => 'un',
            'min_m2' => 0.00,
            'description' => 'Cavalete de calçada dobrável em ferro metalon soldado com pintura protetora e lonas 440g aplicadas nos dois lados.'
        ],

        // --- 4. IMPRESSOS GRÁFICOS & PAPELARIA ---
        [
            'id' => 'mp-item-cartao-visita-4x4-verniz',
            'name' => 'Cartão de Visita 4x4 Couchê 300g (1.000 un)',
            'type' => 'product',
            'calc_type' => 'unit',
            'category' => 'Papelaria & Cartões',
            'price' => 95.00,
            'cost' => 40.00,
            'unit_label' => 'milheiro',
            'min_m2' => 0.00,
            'description' => 'Cartão de visita 9x5cm em papel couchê 300g premium, impressão colorida frente e verso (4x4) com verniz UV total frente.'
        ],
        [
            'id' => 'mp-item-cartao-visita-fosco-localizado',
            'name' => 'Cartão c/ Laminação Fosca + Verniz Localizado (1.000 un)',
            'type' => 'product',
            'calc_type' => 'unit',
            'category' => 'Papelaria & Cartões',
            'price' => 150.00,
            'cost' => 65.00,
            'unit_label' => 'milheiro',
            'min_m2' => 0.00,
            'description' => 'Cartão executivo couchê 300g com toque aveludado fosco (Soft Touch) e verniz brilhante aplicado pontualmente no logo.'
        ],
        [
            'id' => 'mp-item-panfleto-10x14-2500',
            'name' => 'Panfleto / Flyer 10x14cm Couchê 90g (2.500 un)',
            'type' => 'product',
            'calc_type' => 'unit',
            'category' => 'Papelaria & Cartões',
            'price' => 210.00,
            'cost' => 90.00,
            'unit_label' => 'pacote',
            'min_m2' => 0.00,
            'description' => 'Panfletos promocionais coloridos frente e verso (4x4) em papel couchê brilho 90g para distribuição em massa.'
        ],
        [
            'id' => 'mp-item-panfleto-15x21-a5-1000',
            'name' => 'Panfleto / Flyer 15x21cm (A5) Couchê 115g (1.000 un)',
            'type' => 'product',
            'calc_type' => 'unit',
            'category' => 'Papelaria & Cartões',
            'price' => 190.00,
            'cost' => 85.00,
            'unit_label' => 'milheiro',
            'min_m2' => 0.00,
            'description' => 'Flyer formato A5 espaçoso para cardápios, tabelas de preços, encartes e comunicados corporativos.'
        ],
        [
            'id' => 'mp-item-pasta-corporativa-bolsa-100',
            'name' => 'Pasta Corporativa com Bolsa Interna Couchê 300g (100 un)',
            'type' => 'product',
            'calc_type' => 'unit',
            'category' => 'Papelaria & Cartões',
            'price' => 380.00,
            'cost' => 160.00,
            'unit_label' => 'pacote',
            'min_m2' => 0.00,
            'description' => 'Pastas comerciais com bolsa interna porta-propostas, vinco duplo e corte especial para cartão de visita.'
        ],
        [
            'id' => 'mp-item-bloco-receituario-15x21',
            'name' => 'Bloco de Pedidos / Receituário 15x21cm (50 folhas)',
            'type' => 'product',
            'calc_type' => 'unit',
            'category' => 'Papelaria & Cartões',
            'price' => 25.00,
            'cost' => 8.00,
            'unit_label' => 'bloco',
            'min_m2' => 0.00,
            'description' => 'Blocos em papel offset 75g colados no topo, impressão 1 cor ou colorida para pedidos e receitas médicas.'
        ],
        [
            'id' => 'mp-item-talao-2vias-carbonado',
            'name' => 'Talão 2 Vias Numerado Auto-copiativo (50 jogos)',
            'type' => 'product',
            'calc_type' => 'unit',
            'category' => 'Papelaria & Cartões',
            'price' => 45.00,
            'cost' => 18.00,
            'unit_label' => 'talão',
            'min_m2' => 0.00,
            'description' => 'Talão de recibo e ordem de serviço com papel auto-copiativo (sem carbono solto), numeração sequencial e picote.'
        ],
        [
            'id' => 'mp-item-cracha-pvc-cordao',
            'name' => 'Crachá em PVC 0,76mm com Cordão Sublimado',
            'type' => 'product',
            'calc_type' => 'unit',
            'category' => 'Papelaria & Cartões',
            'price' => 28.00,
            'cost' => 10.00,
            'unit_label' => 'un',
            'min_m2' => 0.00,
            'description' => 'Crachá de identificação durável em PVC rígido padrão cartão bancário com cordão acetinado personalizado com fecho.'
        ],
        [
            'id' => 'mp-item-tag-promocional-1000',
            'name' => 'Tag Promocional / Etiqueta de Roupa Couchê 300g (1.000 un)',
            'type' => 'product',
            'calc_type' => 'unit',
            'category' => 'Papelaria & Cartões',
            'price' => 120.00,
            'cost' => 50.00,
            'unit_label' => 'milheiro',
            'min_m2' => 0.00,
            'description' => 'Tags personalizadas em couchê grosso com furo circular de 4mm para cordão de preços e roupas.'
        ],

        // --- 5. BRINDES, TOTENS & EVENTOS ---
        [
            'id' => 'mp-item-caneca-ceramica-sublimada',
            'name' => 'Caneca de Cerâmica Resinada Personalizada 325ml',
            'type' => 'product',
            'calc_type' => 'unit',
            'category' => 'Brindes & Promocional',
            'price' => 35.00,
            'cost' => 14.00,
            'unit_label' => 'un',
            'min_m2' => 0.00,
            'description' => 'Caneca classe AAA branca resinada com arte colorida em alta definição por termotransferência (resistente a micro-ondas).'
        ],
        [
            'id' => 'mp-item-copo-longdrink-50un',
            'name' => 'Copos Long Drink / Twister Personalizados (Pacote c/ 50 un)',
            'type' => 'product',
            'calc_type' => 'unit',
            'category' => 'Brindes & Promocional',
            'price' => 190.00,
            'cost' => 80.00,
            'unit_label' => 'pacote',
            'min_m2' => 0.00,
            'description' => 'Copos acrílicos resistentes com estampa em serigrafia ou transfer laser para aniversários, casamentos e formaturas.'
        ],
        [
            'id' => 'mp-item-totem-fotografico-evento',
            'name' => 'Totem Fotográfico / Display em Tamanho Real',
            'type' => 'product',
            'calc_type' => 'unit',
            'category' => 'Brindes & Promocional',
            'price' => 350.00,
            'cost' => 120.00,
            'unit_label' => 'un',
            'min_m2' => 0.00,
            'description' => 'Totem display em chapa rígida com impressão fotográfica laminada e suporte traseiro dobrável para fotos e ativações.'
        ],

        // --- 6. SERVIÇOS TÉCNICOS & INSTALAÇÃO ---
        [
            'id' => 'mp-item-criacao-arte-grafica',
            'name' => 'Criação / Ajuste Profissional de Arte Gráfica',
            'type' => 'service',
            'calc_type' => 'unit',
            'category' => 'Serviços & Instalação',
            'price' => 60.00,
            'cost' => 0.00,
            'unit_label' => 'un',
            'min_m2' => 0.00,
            'description' => 'Criação de layout exclusivo por designer profissional com envio de prova virtual e até 3 alterações inclusas.'
        ],
        [
            'id' => 'mp-item-vetorizacao-logotipo',
            'name' => 'Vetorização e Redesenho Técnico de Logotipo',
            'type' => 'service',
            'calc_type' => 'unit',
            'category' => 'Serviços & Instalação',
            'price' => 50.00,
            'cost' => 0.00,
            'unit_label' => 'un',
            'min_m2' => 0.00,
            'description' => 'Redesenho em curvas vetoriais (PDF, CDR, AI e EPS) para logotipos em baixa resolução, permitindo impressão sem perda de qualidade.'
        ],
        [
            'id' => 'mp-item-instalacao-lona-adesivo-campo',
            'name' => 'Instalação e Aplicação de Adesivo / Lona (Em Campo)',
            'type' => 'service',
            'calc_type' => 'unit',
            'category' => 'Serviços & Instalação',
            'price' => 120.00,
            'cost' => 30.00,
            'unit_label' => 'serviço',
            'min_m2' => 0.00,
            'description' => 'Deslocamento de equipe especializada para aplicação no local do cliente (perímetro urbano) em altura térrea ou até 3 metros.'
        ],
        [
            'id' => 'mp-item-instalacao-fachada-m2',
            'name' => 'Instalação / Montagem de Fachada e Estrutura Metálica',
            'type' => 'service',
            'calc_type' => 'm2',
            'category' => 'Serviços & Instalação',
            'price' => 90.00,
            'cost' => 35.00,
            'unit_label' => 'm²',
            'min_m2' => 1.00,
            'description' => 'Serviço de fixação, ancoragem e acabamento estrutural de fachadas em alvenaria e estruturas de ferro.'
        ],
        [
            'id' => 'mp-item-remocao-limpeza-adesivo',
            'name' => 'Remoção de Adesivo Antigo e Limpeza de Superfície',
            'type' => 'service',
            'calc_type' => 'm2',
            'category' => 'Serviços & Instalação',
            'price' => 35.00,
            'cost' => 10.00,
            'unit_label' => 'm²',
            'min_m2' => 1.00,
            'description' => 'Remoção química e mecânica de películas antigas, resíduos de cola em vidros, latarias e paredes para receber nova aplicação.'
        ],
    ];
}

// Executa a inserção definitiva dos itens no banco de dados MySQL
function seedDefaultMegaPrintItems($db, $force = false)
{
    $items = getMegaPrintDefaultItems();
    $sql = "
        INSERT INTO megaprint_items (
            id, name, type, calc_type, category, price, cost, unit_label, min_m2, description, active
        ) VALUES (
            :id, :name, :type, :calc_type, :category, :price, :cost, :unit_label, :min_m2, :description, 1
        )
        ON DUPLICATE KEY UPDATE
            name = VALUES(name),
            type = VALUES(type),
            calc_type = VALUES(calc_type),
            category = VALUES(category),
            unit_label = VALUES(unit_label),
            min_m2 = VALUES(min_m2),
            description = VALUES(description),
            active = 1
    ";

    if ($force) {
        $sql .= ", price = VALUES(price), cost = VALUES(cost)";
    }

    $stmt = $db->prepare($sql);
    foreach ($items as $it) {
        $stmt->execute([
            ':id' => $it['id'],
            ':name' => $it['name'],
            ':type' => $it['type'],
            ':calc_type' => $it['calc_type'],
            ':category' => $it['category'],
            ':price' => $it['price'],
            ':cost' => $it['cost'],
            ':unit_label' => $it['unit_label'],
            ':min_m2' => $it['min_m2'],
            ':description' => $it['description'],
        ]);
    }
}

ensureMegaPrintTables($db);

$action = $_GET['action'] ?? '';

// 2. BOOTSTRAP / LISTAR DADOS GERAIS
if ($method === 'GET' && ($action === '' || $action === 'bootstrap')) {
    $user = requireAuth();
    $company = resolveCommercialCompany($user);

    // Orçamentos
    $stmtQ = $db->prepare("SELECT * FROM megaprint_quotes WHERE company = ? ORDER BY issue_date DESC, created_at DESC LIMIT 2000");
    $stmtQ->execute([$company]);
    $quotes = $stmtQ->fetchAll(PDO::FETCH_ASSOC);
    foreach ($quotes as &$q) {
        $q['items'] = json_decode($q['items_json'] ?? '[]', true) ?: [];
        $q['subtotal'] = (float) $q['subtotal'];
        $q['discount'] = (float) $q['discount'];
        $q['total'] = (float) $q['total'];
    }

    // Vendas
    $stmtS = $db->prepare("SELECT * FROM megaprint_sales WHERE company = ? ORDER BY sale_date DESC, created_at DESC LIMIT 2000");
    $stmtS->execute([$company]);
    $sales = $stmtS->fetchAll(PDO::FETCH_ASSOC);
    foreach ($sales as &$s) {
        $s['items'] = json_decode($s['items_json'] ?? '[]', true) ?: [];
        $s['stage_history'] = json_decode($s['stage_history'] ?? '[]', true) ?: [];
        $s['payment_history'] = json_decode($s['payment_history'] ?? '[]', true) ?: [];
        $s['total'] = (float) $s['total'];
        $s['paid_amount'] = (float) $s['paid_amount'];
    }

    // Itens (Produtos & Serviços)
    $stmtI = $db->prepare("SELECT * FROM megaprint_items WHERE active = 1 AND company = ? ORDER BY category ASC, name ASC");
    $stmtI->execute([$company]);
    $items = $stmtI->fetchAll(PDO::FETCH_ASSOC);

    // Se o catálogo estiver vazio no banco de dados, efetua a carga padrão da empresa selecionada
    if (empty($items)) {
        if ($company === 'megafilmes') {
            seedDefaultMegaFilmesItems($db, true);
        } else {
            seedDefaultMegaPrintItems($db, true);
        }
        $stmtI = $db->prepare("SELECT * FROM megaprint_items WHERE active = 1 AND company = ? ORDER BY category ASC, name ASC");
        $stmtI->execute([$company]);
        $items = $stmtI->fetchAll(PDO::FETCH_ASSOC);
    }
    foreach ($items as &$it) {
        $it['price'] = (float) $it['price'];
        $it['cost'] = (float) $it['cost'];
        $it['min_m2'] = (float) $it['min_m2'];
        $it['stock_qty'] = (int) $it['stock_qty'];
        $it['stock_item_id'] = !empty($it['stock_item_id']) ? (string) $it['stock_item_id'] : '';
        $it['stock_consumption'] = isset($it['stock_consumption']) && (float) $it['stock_consumption'] > 0 ? (float) $it['stock_consumption'] : 1.0;
        $it['active'] = (bool) $it['active'];
    }

    // Clientes
    $stmtC = $db->prepare("SELECT * FROM megaprint_clients WHERE company = ? ORDER BY name ASC LIMIT 1000");
    $stmtC->execute([$company]);
    $clients = $stmtC->fetchAll(PDO::FETCH_ASSOC);

    // Enriquecer vendas com dados completos do cliente cadastrado caso ausentes na linha da venda
    $clientsById = [];
    $clientsByName = [];
    foreach ($clients as $clRow) {
        if (!empty($clRow['id'])) {
            $clientsById[(string) $clRow['id']] = $clRow;
        }
        $clNameKey = strtolower(trim((string) ($clRow['name'] ?? '')));
        if ($clNameKey !== '' && !isset($clientsByName[$clNameKey])) {
            $clientsByName[$clNameKey] = $clRow;
        }
    }
    foreach ($sales as &$sRow) {
        $matchedCl = null;
        if (!empty($sRow['client_id']) && isset($clientsById[(string) $sRow['client_id']])) {
            $matchedCl = $clientsById[(string) $sRow['client_id']];
        } else {
            $sNameKey = strtolower(trim((string) ($sRow['client_name'] ?? '')));
            if ($sNameKey !== '' && isset($clientsByName[$sNameKey])) {
                $matchedCl = $clientsByName[$sNameKey];
            }
        }
        if ($matchedCl) {
            if (empty($sRow['client_phone']) && !empty($matchedCl['phone'])) {
                $sRow['client_phone'] = $matchedCl['phone'];
            }
            if (empty($sRow['client_document']) && !empty($matchedCl['cpf_cnpj'])) {
                $sRow['client_document'] = $matchedCl['cpf_cnpj'];
            }
            if (empty($sRow['client_email']) && !empty($matchedCl['email'])) {
                $sRow['client_email'] = $matchedCl['email'];
            }
            if (empty($sRow['client_address']) && !empty($matchedCl['address'])) {
                $sRow['client_address'] = $matchedCl['address'];
            }
            if (empty($sRow['client_notes']) && !empty($matchedCl['notes'])) {
                $sRow['client_notes'] = $matchedCl['notes'];
            }
        }
    }
    unset($sRow);

    // Compras de Materiais / Insumos
    $purchases = [];
    try {
        $stmtP = $db->prepare("SELECT * FROM megaprint_purchases WHERE company = ? ORDER BY purchase_date DESC, created_at DESC LIMIT 1000");
        $stmtP->execute([$company]);
        $purchases = $stmtP->fetchAll(PDO::FETCH_ASSOC);
        foreach ($purchases as &$p) {
            $p['quantity_bought'] = (float) $p['quantity_bought'];
            $p['total_cost'] = (float) $p['total_cost'];
        }
    } catch (Exception $e) {
        $purchases = [];
    }

    // Almoxarifado / Estoque de Insumos & Movimentações
    $stock = [];
    $stockMovements = [];
    try {
        $stmtSt = $db->prepare("SELECT * FROM megaprint_stock WHERE active = 1 AND company = ? ORDER BY category ASC, name ASC");
        $stmtSt->execute([$company]);
        $rawStock = $stmtSt->fetchAll(PDO::FETCH_ASSOC);
        foreach ($rawStock as $stRow) {
            $stock[] = computeMegaPrintStockMetrics($stRow);
        }

        $stmtMov = $db->prepare("SELECT * FROM megaprint_stock_movements WHERE company = ? ORDER BY created_at DESC LIMIT 300");
        $stmtMov->execute([$company]);
        $stockMovements = $stmtMov->fetchAll(PDO::FETCH_ASSOC);
        foreach ($stockMovements as &$mv) {
            $mv['qty_delta'] = (float) $mv['qty_delta'];
            $mv['balance_after'] = (float) $mv['balance_after'];
        }
    } catch (Exception $e) {
        $stock = [];
        $stockMovements = [];
    }

    jsonResponse([
        'success' => true,
        'company' => $company,
        'quotes' => $quotes,
        'sales' => $sales,
        'items' => $items,
        'clients' => $clients,
        'purchases' => $purchases,
        'stock' => $stock,
        'stock_movements' => $stockMovements,
    ]);
}

// 3. SALVAR OU ATUALIZAR ORÇAMENTO (POST ?action=save_quote)
if ($method === 'POST' && $action === 'save_quote') {
    $user = requireAuth();
    $data = json_decode(file_get_contents('php://input'), true);
    $company = resolveCommercialCompany($user, $data);

    if (!$data || empty($data['client_name'])) {
        jsonError('Nome do cliente é obrigatório.', 422);
    }

    $idPrefix = $company === 'megafilmes' ? 'mfq-' : 'mpq-';
    $id = !empty($data['id']) ? $data['id'] : $idPrefix . round(microtime(true) * 1000);
    $items = is_array($data['items'] ?? null) ? $data['items'] : [];
    $itemsJson = json_encode($items, JSON_UNESCAPED_UNICODE);

    $issueDate = !empty($data['issue_date']) ? $data['issue_date'] : date('Y-m-d');
    $expiryDate = !empty($data['expiry_date']) ? $data['expiry_date'] : date('Y-m-d', strtotime('+30 days'));

    $subtotal = 0;
    foreach ($items as $it) {
        $subtotal += (float) ($it['total'] ?? $it['subtotal'] ?? 0);
    }
    $discount = (float) ($data['discount'] ?? 0);
    $total = max(0, $subtotal - $discount);

    // Gerar código único se não existir
    $code = !empty($data['code']) ? $data['code'] : null;
    if (!$code) {
        $codeTag = $company === 'megafilmes' ? 'MF-' : 'MP-';
        $prefix = $codeTag . date('Ym', strtotime($issueDate));
        $stmtSeq = $db->prepare("SELECT COUNT(*) FROM megaprint_quotes WHERE code LIKE ?");
        $stmtSeq->execute(["{$prefix}%"]);
        $seq = (int) $stmtSeq->fetchColumn() + 1;
        $code = sprintf("%s-%03d", $prefix, $seq);
    }

    // Upsert
    $stmt = $db->prepare("
        INSERT INTO megaprint_quotes (
            id, company, code, client_id, client_name, client_phone, client_email, client_document, client_address, client_notes,
            seller_id, seller_name, issue_date, expiry_date, items_json,
            subtotal, discount, total, status, payment_method, delivery_deadline, notes, created_by
        ) VALUES (
            :id, :company, :code, :client_id, :client_name, :client_phone, :client_email, :client_document, :client_address, :client_notes,
            :seller_id, :seller_name, :issue_date, :expiry_date, :items_json,
            :subtotal, :discount, :total, :status, :payment_method, :delivery_deadline, :notes, :created_by
        )
        ON DUPLICATE KEY UPDATE
            company = VALUES(company),
            client_id = VALUES(client_id),
            client_name = VALUES(client_name),
            client_phone = VALUES(client_phone),
            client_email = VALUES(client_email),
            client_document = VALUES(client_document),
            client_address = VALUES(client_address),
            client_notes = VALUES(client_notes),
            seller_id = VALUES(seller_id),
            seller_name = VALUES(seller_name),
            issue_date = VALUES(issue_date),
            expiry_date = VALUES(expiry_date),
            items_json = VALUES(items_json),
            subtotal = VALUES(subtotal),
            discount = VALUES(discount),
            total = VALUES(total),
            status = VALUES(status),
            payment_method = VALUES(payment_method),
            delivery_deadline = VALUES(delivery_deadline),
            notes = VALUES(notes)
    ");

    $defaultSeller = $company === 'megafilmes' ? 'MegaFilmes' : 'Mega Print';
    $clientAddressVal = trim((string) ($data['client_address'] ?? ''));
    $clientNotesVal = trim((string) ($data['client_notes'] ?? ''));
    $stmt->execute([
        ':id' => $id,
        ':company' => $company,
        ':code' => $code,
        ':client_id' => $data['client_id'] ?? null,
        ':client_name' => trim($data['client_name']),
        ':client_phone' => $data['client_phone'] ?? null,
        ':client_email' => $data['client_email'] ?? null,
        ':client_document' => $data['client_document'] ?? null,
        ':client_address' => $clientAddressVal !== '' ? $clientAddressVal : null,
        ':client_notes' => $clientNotesVal !== '' ? $clientNotesVal : null,
        ':seller_id' => $data['seller_id'] ?? $user['id'] ?? null,
        ':seller_name' => $data['seller_name'] ?? $user['name'] ?? $defaultSeller,
        ':issue_date' => $issueDate,
        ':expiry_date' => $expiryDate,
        ':items_json' => $itemsJson,
        ':subtotal' => $subtotal,
        ':discount' => $discount,
        ':total' => $total,
        ':status' => $data['status'] ?? 'Pendente',
        ':payment_method' => $data['payment_method'] ?? 'À Vista / Pix',
        ':delivery_deadline' => $data['delivery_deadline'] ?? ($company === 'megafilmes' ? '5 a 7 dias úteis' : '2 a 3 dias úteis'),
        ':notes' => $data['notes'] ?? '',
        ':created_by' => $user['id'] ?? null,
    ]);

    // Se cliente tiver nome e ainda não existir no cadastro desta empresa, salvar automaticamente (incluindo endereço e observações)
    if (!empty($data['client_name'])) {
        $stmtChkCl = $db->prepare("SELECT id, address, notes FROM megaprint_clients WHERE LOWER(name) = ? AND company = ? LIMIT 1");
        $stmtChkCl->execute([strtolower(trim($data['client_name'])), $company]);
        $existingCl = $stmtChkCl->fetch();
        if (!$existingCl) {
            $clPrefix = $company === 'megafilmes' ? 'mfc-' : 'mpc-';
            $clId = $clPrefix . round(microtime(true) * 1000);
            $stmtNewCl = $db->prepare("INSERT INTO megaprint_clients (id, company, name, cpf_cnpj, phone, email, address, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
            $stmtNewCl->execute([
                $clId,
                $company,
                trim($data['client_name']),
                $data['client_document'] ?? null,
                $data['client_phone'] ?? null,
                $data['client_email'] ?? null,
                $clientAddressVal !== '' ? $clientAddressVal : null,
                $clientNotesVal !== '' ? $clientNotesVal : null
            ]);
        } elseif ($clientAddressVal !== '' || $clientNotesVal !== '') {
            // Enriquece o cadastro do cliente caso endereço/observações tenham sido preenchidos no orçamento
            $stmtUpdCl = $db->prepare("
                UPDATE megaprint_clients
                SET address = CASE WHEN ? <> '' THEN ? ELSE address END,
                    notes = CASE WHEN ? <> '' THEN ? ELSE notes END
                WHERE id = ?
            ");
            $stmtUpdCl->execute([$clientAddressVal, $clientAddressVal, $clientNotesVal, $clientNotesVal, $existingCl['id']]);
        }
    }

    jsonResponse([
        'success' => true,
        'id' => $id,
        'code' => $code,
        'company' => $company,
        'message' => 'Orçamento salvo com sucesso!'
    ]);
}

// 4. CONVERTER ORÇAMENTO EM VENDA / PEDIDO (POST ?action=convert_to_sale)
if ($method === 'POST' && $action === 'convert_to_sale') {
    $user = requireAuth();
    $data = json_decode(file_get_contents('php://input'), true);

    $quoteId = $data['quote_id'] ?? '';
    if (!$quoteId) {
        jsonError('ID do orçamento não informado.', 422);
    }

    $stmtQ = $db->prepare("SELECT * FROM megaprint_quotes WHERE id = ? LIMIT 1");
    $stmtQ->execute([$quoteId]);
    $quote = $stmtQ->fetch(PDO::FETCH_ASSOC);

    if (!$quote) {
        jsonError('Orçamento não encontrado.', 404);
    }

    $company = resolveCommercialCompany($user, ['company' => $quote['company'] ?? ($data['company'] ?? 'megaprint')]);

    // Criar Venda vinculada
    $saleId = ($company === 'megafilmes' ? 'mfs-' : 'mps-') . round(microtime(true) * 1000);
    $saleCode = generateUniqueMegaPrintSaleCode($db, $company);

    $stmtInsS = $db->prepare("
        INSERT INTO megaprint_sales (
            id, company, code, quote_id, client_id, client_name, client_phone, seller_name,
            sale_date, production_start_date, delivery_date, delivery_deadline, items_json,
            total, paid_amount, payment_status, payment_method,
            production_status, production_priority, sale_type, notes, production_notes, art_url
        ) VALUES (
            ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        )
    ");

    $productionStartDate = !empty($data['production_start_date']) ? $data['production_start_date'] : date('Y-m-d');
    $deliveryDate = !empty($data['delivery_date']) ? $data['delivery_date'] : date('Y-m-d', strtotime($productionStartDate . ' +3 days'));
    $deliveryDeadline = !empty($data['delivery_deadline']) ? $data['delivery_deadline'] : ($quote['delivery_deadline'] ?? null);
    $paymentMethod = !empty($data['payment_method']) ? $data['payment_method'] : ($quote['payment_method'] ?? null);
    $paidAmount = isset($data['paid_amount']) ? (float) $data['paid_amount'] : (float) $quote['total'];
    $paymentStatus = $paidAmount >= (float) $quote['total'] ? 'Pago' : ($paidAmount > 0 ? 'Parcial' : 'Pendente');
    $productionStatus = !empty($data['production_status']) ? $data['production_status'] : 'Aguardando Arte';
    $rawPriority = strtolower(trim((string) ($data['production_priority'] ?? 'normal')));
    $productionPriority = in_array($rawPriority, ['normal', 'high', 'urgent'], true) ? $rawPriority : 'normal';
    $artUrl = !empty($data['art_url']) ? $data['art_url'] : ($quote['art_url'] ?? null);
    $productionNotes = isset($data['production_notes']) && trim((string) $data['production_notes']) !== '' ? trim((string) $data['production_notes']) : null;

    $stmtInsS->execute([
        $saleId,
        $company,
        $saleCode,
        $quoteId,
        $quote['client_id'],
        $quote['client_name'],
        $quote['client_phone'],
        $quote['seller_name'],
        date('Y-m-d'),
        $productionStartDate,
        $deliveryDate,
        $deliveryDeadline,
        $quote['items_json'],
        (float) $quote['total'],
        $paidAmount,
        $paymentStatus,
        $paymentMethod,
        $productionStatus,
        $productionPriority,
        'Sob Encomenda',
        "Gerado a partir do Orçamento #{$quote['code']}. " . ($quote['notes'] ?? ''),
        $productionNotes,
        $artUrl
    ]);

    // Atualizar Orçamento para Aprovado e linkar com a venda
    $stmtUpdQ = $db->prepare("UPDATE megaprint_quotes SET status = 'Aprovado', sale_id = ? WHERE id = ?");
    $stmtUpdQ->execute([$saleId, $quoteId]);

    try {
        $stmtSaleExtra = $db->prepare("UPDATE megaprint_sales SET client_document = ?, client_email = ?, client_address = ?, client_notes = ? WHERE id = ?");
        $stmtSaleExtra->execute([
            !empty($quote['client_document']) ? $quote['client_document'] : null,
            !empty($quote['client_email']) ? $quote['client_email'] : null,
            !empty($quote['client_address']) ? $quote['client_address'] : null,
            !empty($quote['client_notes']) ? $quote['client_notes'] : null,
            $saleId,
        ]);
    } catch (Exception $eExtra) {
    }

    $soldItems = json_decode($quote['items_json'] ?? '[]', true) ?: [];
    $actorName = $user['name'] ?? ($user['username'] ?? 'Sistema');
    $stockResult = debitMegaPrintStockForSale($db, $company, $saleId, $saleCode, $quote['client_name'], $soldItems, $actorName);

    jsonResponse([
        'success' => true,
        'sale_id' => $saleId,
        'sale_code' => $saleCode,
        'production_start_date' => $productionStartDate,
        'delivery_date' => $deliveryDate,
        'stock_debited' => $stockResult['stock_debited'],
        'stock_alerts' => $stockResult['stock_alerts'],
        'message' => "Orçamento aprovado com sucesso! Ordem de Serviço #{$saleCode} gerada e programada para a produção."
    ]);
}

// 4B. VENDA RÁPIDA DIRETA SEM ORÇAMENTO PRÉVIO (POST ?action=save_direct_sale)
if ($method === 'POST' && $action === 'save_direct_sale') {
    $user = requireAuth();
    $data = json_decode(file_get_contents('php://input'), true);
    $company = resolveCommercialCompany($user, $data);

    $items = is_array($data['items'] ?? null) ? $data['items'] : [];
    if (count($items) === 0) {
        jsonError('Adicione pelo menos 1 produto ou serviço para concluir a venda rápida.', 422);
    }

    $clientName = trim((string) ($data['client_name'] ?? ''));
    if ($clientName === '') {
        $clientName = 'Cliente Balcão';
    }
    $clientPhone = trim((string) ($data['client_phone'] ?? ''));
    $clientDocument = trim((string) ($data['client_document'] ?? ''));
    $clientEmail = trim((string) ($data['client_email'] ?? ''));
    $clientAddress = trim((string) ($data['client_address'] ?? ''));
    $clientNotes = trim((string) ($data['client_notes'] ?? ''));
    $clientId = !empty($data['client_id']) ? trim((string) $data['client_id']) : null;

    if ($clientName !== 'Cliente Balcão') {
        try {
            $existingCl = null;
            if ($clientId) {
                $stmtChkId = $db->prepare("SELECT id, phone, cpf_cnpj, email, address, notes FROM megaprint_clients WHERE id = ? AND company = ? LIMIT 1");
                $stmtChkId->execute([$clientId, $company]);
                $existingCl = $stmtChkId->fetch(PDO::FETCH_ASSOC);
            }
            if (!$existingCl) {
                $stmtChkCl = $db->prepare("SELECT id, phone, cpf_cnpj, email, address, notes FROM megaprint_clients WHERE LOWER(name) = ? AND company = ? LIMIT 1");
                $stmtChkCl->execute([strtolower($clientName), $company]);
                $existingCl = $stmtChkCl->fetch(PDO::FETCH_ASSOC);
            }
            if ($existingCl) {
                $clientId = $existingCl['id'];
                if ($clientPhone === '' && !empty($existingCl['phone'])) {
                    $clientPhone = $existingCl['phone'];
                }
                if ($clientDocument === '' && !empty($existingCl['cpf_cnpj'])) {
                    $clientDocument = $existingCl['cpf_cnpj'];
                }
                if ($clientEmail === '' && !empty($existingCl['email'])) {
                    $clientEmail = $existingCl['email'];
                }
                if ($clientAddress === '' && !empty($existingCl['address'])) {
                    $clientAddress = $existingCl['address'];
                }
                if ($clientNotes === '' && !empty($existingCl['notes'])) {
                    $clientNotes = $existingCl['notes'];
                }
                if ($clientPhone !== '' || $clientDocument !== '' || $clientEmail !== '' || $clientAddress !== '' || $clientNotes !== '') {
                    $stmtUpdCl = $db->prepare("
                        UPDATE megaprint_clients
                        SET phone = CASE WHEN ? <> '' THEN ? ELSE phone END,
                            cpf_cnpj = CASE WHEN ? <> '' THEN ? ELSE cpf_cnpj END,
                            email = CASE WHEN ? <> '' THEN ? ELSE email END,
                            address = CASE WHEN ? <> '' THEN ? ELSE address END,
                            notes = CASE WHEN ? <> '' THEN ? ELSE notes END
                        WHERE id = ?
                    ");
                    $stmtUpdCl->execute([
                        $clientPhone, $clientPhone,
                        $clientDocument, $clientDocument,
                        $clientEmail, $clientEmail,
                        $clientAddress, $clientAddress,
                        $clientNotes, $clientNotes,
                        $clientId,
                    ]);
                }
            } else {
                $clPrefix = $company === 'megafilmes' ? 'mfc-' : 'mpc-';
                $clientId = $clPrefix . round(microtime(true) * 1000);
                $stmtNewCl = $db->prepare("INSERT INTO megaprint_clients (id, company, name, cpf_cnpj, phone, email, address, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?)");
                $stmtNewCl->execute([
                    $clientId,
                    $company,
                    $clientName,
                    $clientDocument !== '' ? $clientDocument : null,
                    $clientPhone !== '' ? $clientPhone : null,
                    $clientEmail !== '' ? $clientEmail : null,
                    $clientAddress !== '' ? $clientAddress : null,
                    $clientNotes !== '' ? $clientNotes : null,
                ]);
            }
        } catch (Exception $eCl) {
            // Auxiliar de cadastro não bloqueia venda rápida
        }
    }

    $subtotal = 0.0;
    foreach ($items as $it) {
        $subtotal += (float) ($it['total'] ?? $it['subtotal'] ?? 0);
    }
    $discount = max(0.0, (float) ($data['discount'] ?? 0));
    $total = max(0.0, round($subtotal - $discount, 2));

    $saleDate = !empty($data['sale_date']) ? $data['sale_date'] : date('Y-m-d');
    $productionStartDate = !empty($data['production_start_date']) ? $data['production_start_date'] : $saleDate;
    $deliveryDate = !empty($data['delivery_date']) ? $data['delivery_date'] : $saleDate;
    $deliveryDeadline = !empty($data['delivery_deadline']) ? trim((string) $data['delivery_deadline']) : 'Pronta Entrega (mesmo dia)';
    $paymentMethod = !empty($data['payment_method']) ? trim((string) $data['payment_method']) : 'Pix à Vista';

    $paidAmount = isset($data['paid_amount']) ? max(0.0, (float) $data['paid_amount']) : $total;
    $paymentStatus = ($total <= 0 || $paidAmount >= $total) ? 'Pago' : ($paidAmount > 0 ? 'Parcial' : 'Pendente');

    $allowedStages = ['Aguardando Arte', 'Em Produção', 'Acabamento', 'Pronto para Retirada', 'Entregue'];
    $rawStage = trim((string) ($data['production_status'] ?? 'Entregue'));
    $productionStatus = in_array($rawStage, $allowedStages, true) ? $rawStage : 'Entregue';

    $rawPriority = strtolower(trim((string) ($data['production_priority'] ?? 'normal')));
    $productionPriority = in_array($rawPriority, ['normal', 'high', 'urgent'], true) ? $rawPriority : 'normal';

    $saleType = !empty($data['sale_type']) ? trim((string) $data['sale_type']) : 'Venda Rápida';
    $notes = trim((string) ($data['notes'] ?? ''));
    if ($notes === '') {
        $notes = 'Venda Rápida / Balcão (sem emissão de orçamento).';
    }
    $productionNotes = isset($data['production_notes']) && trim((string) $data['production_notes']) !== ''
        ? trim((string) $data['production_notes'])
        : null;

    $defaultSeller = $company === 'megafilmes' ? 'MegaFilmes' : 'Mega Print';
    $sellerName = !empty($data['seller_name']) ? trim((string) $data['seller_name']) : ($user['name'] ?? $defaultSeller);

    $saleId = ($company === 'megafilmes' ? 'mfs-' : 'mps-') . round(microtime(true) * 1000);
    $saleCode = generateUniqueMegaPrintSaleCode($db, $company, $saleDate);
    $itemsJson = json_encode($items, JSON_UNESCAPED_UNICODE);

    $stmtInsS = $db->prepare("
        INSERT INTO megaprint_sales (
            id, company, code, quote_id, client_id, client_name, client_phone, seller_name,
            sale_date, production_start_date, delivery_date, delivery_deadline, items_json,
            total, paid_amount, payment_status, payment_method,
            production_status, production_priority, sale_type, notes, production_notes, art_url
        ) VALUES (
            ?, ?, ?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL
        )
    ");

    $stmtInsS->execute([
        $saleId,
        $company,
        $saleCode,
        $clientId,
        $clientName,
        $clientPhone !== '' ? $clientPhone : null,
        $sellerName,
        $saleDate,
        $productionStartDate,
        $deliveryDate,
        $deliveryDeadline,
        $itemsJson,
        $total,
        $paidAmount,
        $paymentStatus,
        $paymentMethod,
        $productionStatus,
        $productionPriority,
        $saleType,
        $notes,
        $productionNotes
    ]);

    try {
        $stmtSaleDetails = $db->prepare("UPDATE megaprint_sales SET client_document = ?, client_email = ?, client_address = ?, client_notes = ? WHERE id = ?");
        $stmtSaleDetails->execute([
            $clientDocument !== '' ? $clientDocument : null,
            $clientEmail !== '' ? $clientEmail : null,
            $clientAddress !== '' ? $clientAddress : null,
            $clientNotes !== '' ? $clientNotes : null,
            $saleId,
        ]);
    } catch (Exception $eDet) {
    }

    $actorName = $user['name'] ?? ($user['username'] ?? 'Sistema');
    $stockResult = debitMegaPrintStockForSale($db, $company, $saleId, $saleCode, $clientName, $items, $actorName);

    jsonResponse([
        'success' => true,
        'sale_id' => $saleId,
        'sale_code' => $saleCode,
        'total' => $total,
        'paid_amount' => $paidAmount,
        'payment_status' => $paymentStatus,
        'production_status' => $productionStatus,
        'production_start_date' => $productionStartDate,
        'delivery_date' => $deliveryDate,
        'stock_debited' => $stockResult['stock_debited'],
        'stock_alerts' => $stockResult['stock_alerts'],
        'message' => "Venda Rápida #{$saleCode} registrada com sucesso!"
    ]);
}

// 5. EXCLUIR ORÇAMENTO (POST ?action=delete_quote)
if ($method === 'POST' && $action === 'delete_quote') {
    $user = requireAuth();
    $data = json_decode(file_get_contents('php://input'), true);
    $id = $data['id'] ?? '';
    if (!$id)
        jsonError('ID não informado', 422);

    $stmt = $db->prepare("DELETE FROM megaprint_quotes WHERE id = ?");
    $stmt->execute([$id]);

    jsonResponse(['success' => true, 'message' => 'Orçamento excluído com sucesso.']);
}

// 6. ATUALIZAR STATUS DE PRODUÇÃO / PAGAMENTO / EDIÇÃO COMPLETA DA O.S. (POST ?action=update_sale_status)
if ($method === 'POST' && $action === 'update_sale_status') {
    $user = requireAuth();
    $data = json_decode(file_get_contents('php://input'), true);
    $id = $data['id'] ?? '';
    if (!$id)
        jsonError('ID não informado', 422);

    $stmtCurSale = $db->prepare("SELECT * FROM megaprint_sales WHERE id = ? LIMIT 1");
    $stmtCurSale->execute([$id]);
    $currentSale = $stmtCurSale->fetch(PDO::FETCH_ASSOC);
    if (!$currentSale) {
        jsonError('Ordem de Serviço não encontrada.', 404);
    }

    $updates = [];
    $params = [];

    if (isset($data['client_name'])) {
        $cleanName = trim((string) $data['client_name']);
        if ($cleanName !== '') {
            $updates[] = "client_name = ?";
            $params[] = $cleanName;
        }
    }
    if (array_key_exists('client_phone', $data)) {
        $cleanPhone = trim((string) ($data['client_phone'] ?? ''));
        $updates[] = "client_phone = ?";
        $params[] = $cleanPhone !== '' ? $cleanPhone : null;
    }
    if (array_key_exists('client_document', $data)) {
        $cleanDoc = trim((string) ($data['client_document'] ?? ''));
        $updates[] = "client_document = ?";
        $params[] = $cleanDoc !== '' ? $cleanDoc : null;
    }
    if (array_key_exists('client_email', $data)) {
        $cleanEmail = trim((string) ($data['client_email'] ?? ''));
        $updates[] = "client_email = ?";
        $params[] = $cleanEmail !== '' ? $cleanEmail : null;
    }
    if (array_key_exists('client_address', $data)) {
        $cleanAddr = trim((string) ($data['client_address'] ?? ''));
        $updates[] = "client_address = ?";
        $params[] = $cleanAddr !== '' ? $cleanAddr : null;
    }
    if (array_key_exists('client_notes', $data)) {
        $cleanCN = trim((string) ($data['client_notes'] ?? ''));
        $updates[] = "client_notes = ?";
        $params[] = $cleanCN !== '' ? $cleanCN : null;
    }
    if (!empty($data['sale_date'])) {
        $updates[] = "sale_date = ?";
        $params[] = trim((string) $data['sale_date']);
    }
    if (isset($data['production_status'])) {
        $updates[] = "production_status = ?";
        $params[] = $data['production_status'];
    }
    if (isset($data['art_url'])) {
        $updates[] = "art_url = ?";
        $params[] = $data['art_url'];
    }
    if (isset($data['server_link'])) {
        $cleanSrv = trim((string) $data['server_link']);
        $updates[] = "server_link = ?";
        $params[] = $cleanSrv !== '' ? $cleanSrv : null;
    }
    if (array_key_exists('notes', $data)) {
        $updates[] = "notes = ?";
        $params[] = $data['notes'];
    }
    if (array_key_exists('production_notes', $data)) {
        $cleanPN = trim((string) ($data['production_notes'] ?? ''));
        $updates[] = "production_notes = ?";
        $params[] = $cleanPN !== '' ? $cleanPN : null;
    }
    if (isset($data['delivery_date']) && trim((string) $data['delivery_date']) !== '') {
        $updates[] = "delivery_date = ?";
        $params[] = trim((string) $data['delivery_date']);
    }
    if (isset($data['production_start_date']) && trim((string) $data['production_start_date']) !== '') {
        $updates[] = "production_start_date = ?";
        $params[] = trim((string) $data['production_start_date']);
    }
    if (array_key_exists('delivery_deadline', $data)) {
        $cleanDl = trim((string) ($data['delivery_deadline'] ?? ''));
        $updates[] = "delivery_deadline = ?";
        $params[] = $cleanDl !== '' ? $cleanDl : null;
    }
    if (array_key_exists('payment_method', $data)) {
        $cleanPm = trim((string) ($data['payment_method'] ?? ''));
        $updates[] = "payment_method = ?";
        $params[] = $cleanPm !== '' ? $cleanPm : null;
    }
    if (isset($data['production_priority'])) {
        $rawPrio = strtolower(trim((string) $data['production_priority']));
        $cleanPrio = in_array($rawPrio, ['normal', 'high', 'urgent'], true) ? $rawPrio : 'normal';
        $updates[] = "production_priority = ?";
        $params[] = $cleanPrio;
    }

    // Edição de itens e valor total da O.S.
    $effectiveTotal = (float) ($currentSale['total'] ?? 0);
    if (isset($data['items']) && is_array($data['items'])) {
        $updates[] = "items_json = ?";
        $params[] = json_encode($data['items'], JSON_UNESCAPED_UNICODE);
        if (!isset($data['total'])) {
            $calcTotal = 0.0;
            foreach ($data['items'] as $it) {
                $calcTotal += (float) ($it['total'] ?? ((float) ($it['unit_price'] ?? 0) * (float) ($it['quantity'] ?? 1)));
            }
            $effectiveTotal = round($calcTotal, 2);
            $updates[] = "total = ?";
            $params[] = $effectiveTotal;
        }
    }
    if (isset($data['total'])) {
        $effectiveTotal = max(0.0, round((float) $data['total'], 2));
        $updates[] = "total = ?";
        $params[] = $effectiveTotal;
    }

    // Controle financeiro: adicionar pagamento/complemento, estornar lançamento ou atualizar valor pago
    $effectivePaid = (float) ($currentSale['paid_amount'] ?? 0);
    $payHist = [];
    if (!empty($currentSale['payment_history'])) {
        $decPay = json_decode($currentSale['payment_history'], true);
        if (is_array($decPay)) {
            $payHist = $decPay;
        }
    }
    $paymentTouched = false;

    if (isset($data['add_payment']) && is_array($data['add_payment'])) {
        $addAmt = round((float) ($data['add_payment']['amount'] ?? 0), 2);
        if ($addAmt <= 0) {
            jsonError('Informe um valor de pagamento maior que R$ 0,00.', 422);
        }
        $addMethod = trim((string) ($data['add_payment']['method'] ?? ($currentSale['payment_method'] ?? 'Pix')));
        $addDate = trim((string) ($data['add_payment']['date'] ?? date('Y-m-d')));
        $addNote = trim((string) ($data['add_payment']['note'] ?? ''));

        // Se já havia pagamento anterior sem histórico registrado, preserva como entrada inicial no histórico
        if (count($payHist) === 0 && $effectivePaid > 0.009) {
            $payHist[] = [
                'id' => 'pay-init-' . substr(md5($id), 0, 8),
                'amount' => round($effectivePaid, 2),
                'method' => $currentSale['payment_method'] ?: 'Entrada / Sinal',
                'date' => $currentSale['sale_date'] ?: date('Y-m-d'),
                'note' => 'Pagamento inicial registrado na emissão da O.S.',
                'actorName' => $currentSale['seller_name'] ?: 'Sistema',
                'createdAt' => $currentSale['created_at'] ?: date('c'),
            ];
        }

        $payHist[] = [
            'id' => 'pay-' . round(microtime(true) * 1000) . '-' . mt_rand(10, 99),
            'amount' => $addAmt,
            'method' => $addMethod !== '' ? $addMethod : 'Pix',
            'date' => $addDate !== '' ? $addDate : date('Y-m-d'),
            'note' => $addNote,
            'actorName' => $user['name'] ?? ($user['username'] ?? 'Gestão'),
            'createdAt' => date('c'),
        ];

        $effectivePaid = round($effectivePaid + $addAmt, 2);
        $updates[] = "paid_amount = ?";
        $params[] = $effectivePaid;
        $updates[] = "payment_history = ?";
        $params[] = json_encode($payHist, JSON_UNESCAPED_UNICODE);
        $paymentTouched = true;
    } elseif (!empty($data['delete_payment_id'])) {
        $delPayId = trim((string) $data['delete_payment_id']);
        $removedAmt = 0.0;
        $nextHist = [];
        foreach ($payHist as $ph) {
            if ((string) ($ph['id'] ?? '') === $delPayId) {
                $removedAmt += (float) ($ph['amount'] ?? 0);
            } else {
                $nextHist[] = $ph;
            }
        }
        $payHist = $nextHist;
        $effectivePaid = max(0.0, round($effectivePaid - $removedAmt, 2));
        $updates[] = "paid_amount = ?";
        $params[] = $effectivePaid;
        $updates[] = "payment_history = ?";
        $params[] = json_encode($payHist, JSON_UNESCAPED_UNICODE);
        $paymentTouched = true;
    } elseif (isset($data['paid_amount'])) {
        $effectivePaid = max(0.0, round((float) $data['paid_amount'], 2));
        $updates[] = "paid_amount = ?";
        $params[] = $effectivePaid;
        $paymentTouched = true;
    }

    if (isset($data['payment_status']) && !$paymentTouched) {
        $updates[] = "payment_status = ?";
        $params[] = $data['payment_status'];
    } elseif ($paymentTouched || isset($data['total']) || (isset($data['items']) && is_array($data['items']))) {
        $autoPayStatus = ($effectiveTotal > 0 && $effectivePaid >= ($effectiveTotal - 0.009))
            ? 'Pago'
            : ($effectivePaid > 0.009 ? 'Parcial' : 'Pendente');
        $finalPayStatus = !empty($data['payment_status']) && !isset($data['add_payment']) && empty($data['delete_payment_id'])
            ? $data['payment_status']
            : $autoPayStatus;
        $updates[] = "payment_status = ?";
        $params[] = $finalPayStatus;
    }

    // Registra histórico de operador por etapa (Arte Anexada, Em Produção, Acabamento, Pronto para Retirada, Entregue)
    $stageEvent = $data['stage_event'] ?? null;
    if (empty($stageEvent) && isset($data['production_status'])) {
        $stageEvent = ['stage' => $data['production_status']];
    } elseif (
        empty($stageEvent) &&
        (
            (isset($data['art_url']) && trim((string) $data['art_url']) !== '') ||
            (isset($data['server_link']) && trim((string) $data['server_link']) !== '')
        )
    ) {
        $stageEvent = ['stage' => 'Arte Anexada'];
    }

    if (is_array($stageEvent) && !empty($stageEvent['stage'])) {
        try {
            $histArr = [];
            if (!empty($currentSale['stage_history'])) {
                $decH = json_decode($currentSale['stage_history'], true);
                if (is_array($decH))
                    $histArr = $decH;
            }
            $histArr[] = [
                'stage' => (string) $stageEvent['stage'],
                'actorId' => $stageEvent['actorId'] ?? ($user['id'] ?? null),
                'actorName' => $stageEvent['actorName'] ?? ($user['name'] ?? 'Colaborador Mega Print'),
                'actorRole' => $stageEvent['actorRole'] ?? ($user['title'] ?? ($user['role'] ?? '')),
                'timestamp' => date('c')
            ];
            $updates[] = "stage_history = ?";
            $params[] = json_encode($histArr, JSON_UNESCAPED_UNICODE);
        } catch (Exception $eSt) {
        }
    }

    if (!empty($updates)) {
        $params[] = $id;
        $sql = "UPDATE megaprint_sales SET " . implode(', ', $updates) . " WHERE id = ?";
        $stmt = $db->prepare($sql);
        $stmt->execute($params);
    }

    $stmtAfter = $db->prepare("SELECT * FROM megaprint_sales WHERE id = ? LIMIT 1");
    $stmtAfter->execute([$id]);
    $updatedSale = $stmtAfter->fetch(PDO::FETCH_ASSOC);
    if ($updatedSale) {
        $updatedSale['items'] = json_decode($updatedSale['items_json'] ?? '[]', true) ?: [];
        $updatedSale['stage_history'] = json_decode($updatedSale['stage_history'] ?? '[]', true) ?: [];
        $updatedSale['payment_history'] = json_decode($updatedSale['payment_history'] ?? '[]', true) ?: [];
        $updatedSale['total'] = (float) $updatedSale['total'];
        $updatedSale['paid_amount'] = (float) $updatedSale['paid_amount'];
    }

    jsonResponse([
        'success' => true,
        'sale' => $updatedSale,
        'message' => 'Ordem de Serviço atualizada com sucesso.'
    ]);
}

// 7. EXCLUIR VENDA (POST ?action=delete_sale)
if ($method === 'POST' && $action === 'delete_sale') {
    $user = requireAuth();
    $data = json_decode(file_get_contents('php://input'), true);
    $id = $data['id'] ?? '';
    if (!$id)
        jsonError('ID não informado', 422);

    // Estorna automaticamente os insumos debitados no Almoxarifado por esta O.S.
    try {
        $stMovs = $db->prepare("SELECT * FROM megaprint_stock_movements WHERE sale_id = ? AND movement_type = 'sale_debit'");
        $stMovs->execute([$id]);
        $debits = $stMovs->fetchAll(PDO::FETCH_ASSOC);
        $actorName = $user['name'] ?? ($user['username'] ?? 'Sistema');

        foreach ($debits as $k => $deb) {
            $restoreQty = abs((float) $deb['qty_delta']);
            if ($restoreQty > 0) {
                $upd = $db->prepare("UPDATE megaprint_stock SET current_qty = current_qty + ? WHERE id = ?");
                $upd->execute([$restoreQty, $deb['stock_id']]);

                $re = $db->prepare("SELECT current_qty FROM megaprint_stock WHERE id = ? LIMIT 1");
                $re->execute([$deb['stock_id']]);
                $bal = (float) $re->fetchColumn();

                $revId = 'mpsm-rev-' . round(microtime(true) * 1000) . '-' . $k;
                $insRev = $db->prepare("
                    INSERT INTO megaprint_stock_movements (
                        id, company, stock_id, stock_name, movement_type, qty_delta, balance_after,
                        reference_code, sale_id, notes, actor_name
                    ) VALUES (?, ?, ?, ?, 'sale_reversal', ?, ?, ?, ?, ?, ?)
                ");
                $insRev->execute([
                    $revId,
                    $deb['company'] ?? 'megaprint',
                    $deb['stock_id'],
                    $deb['stock_name'],
                    $restoreQty,
                    $bal,
                    $deb['reference_code'],
                    $id,
                    "Estorno automático por exclusão da O.S. #{$deb['reference_code']}",
                    $actorName,
                ]);
            }
        }
    } catch (Exception $eRev) {
    }

    $stmt = $db->prepare("DELETE FROM megaprint_sales WHERE id = ?");
    $stmt->execute([$id]);

    jsonResponse(['success' => true, 'message' => 'Venda excluída e estoque estornado com sucesso.']);
}

// 8. SALVAR ITEM (PRODUTO / SERVIÇO) (POST ?action=save_item)
if ($method === 'POST' && $action === 'save_item') {
    $user = requireAuth();
    $data = json_decode(file_get_contents('php://input'), true);
    $company = resolveCommercialCompany($user, $data);
    if (!$data || empty($data['name']))
        jsonError('Nome do item é obrigatório.', 422);

    $idPrefix = $company === 'megafilmes' ? 'mfi-' : 'mpi-';
    $id = !empty($data['id']) ? $data['id'] : $idPrefix . round(microtime(true) * 1000);

    $stockItemId = !empty($data['stock_item_id']) ? trim((string) $data['stock_item_id']) : null;
    $stockConsumption = isset($data['stock_consumption']) && (float) $data['stock_consumption'] > 0
        ? (float) $data['stock_consumption']
        : 1.0;

    // Criação/atualização integrada de item próprio no Almoxarifado direto pela janela do Catálogo
    if (!empty($data['auto_create_stock'])) {
        $calcType = $data['calc_type'] ?? 'unit';
        $stockUnit = !empty($data['stock_unit']) ? $data['stock_unit'] : ($calcType === 'm2' ? 'm2' : 'un');
        $initQty = round((float) ($data['stock_current_qty'] ?? ($data['stock_qty'] ?? 0)), 2);
        $minQty = round((float) ($data['stock_min_qty'] ?? 0), 2);
        $refQty = max($initQty, $minQty > 0 ? $minQty * 4 : $initQty);
        $actorName = $user['name'] ?? ($user['username'] ?? 'Gestor');

        if ($stockItemId) {
            $updOwnSt = $db->prepare("
                UPDATE megaprint_stock
                SET name = ?, category = ?, unit = ?, current_qty = ?, min_qty = ?, reference_qty = GREATEST(reference_qty, ?), unit_cost = ?, active = 1
                WHERE id = ?
            ");
            $updOwnSt->execute([
                trim($data['name']),
                $data['category'] ?? 'Impressão',
                $stockUnit,
                $initQty,
                $minQty,
                $initQty,
                (float) ($data['cost'] ?? 0),
                $stockItemId,
            ]);
        } else {
            $stockItemId = 'mps-' . round(microtime(true) * 1000);
            $insOwnSt = $db->prepare("
                INSERT INTO megaprint_stock (
                    id, company, name, category, unit, current_qty, min_qty, reference_qty, unit_cost, notes, active
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)
            ");
            $insOwnSt->execute([
                $stockItemId,
                $company,
                trim($data['name']),
                $data['category'] ?? 'Impressão',
                $stockUnit,
                $initQty,
                $minQty,
                $refQty,
                (float) ($data['cost'] ?? 0),
                'Criado automaticamente a partir do Catálogo de Produtos & Serviços',
            ]);

            if ($initQty > 0) {
                $movId = 'mpsm-init-' . round(microtime(true) * 1000);
                $insMov = $db->prepare("
                    INSERT INTO megaprint_stock_movements (
                        id, company, stock_id, stock_name, movement_type, qty_delta, balance_after, notes, actor_name
                    ) VALUES (?, ?, ?, ?, 'entry', ?, ?, 'Saldo inicial cadastrado pelo Catálogo', ?)
                ");
                $insMov->execute([$movId, $company, $stockItemId, trim($data['name']), $initQty, $initQty, $actorName]);
            }
        }
    }

    $stmt = $db->prepare("
        INSERT INTO megaprint_items (
            id, company, name, type, calc_type, category, price, cost, unit_label, min_m2, description, stock_qty, stock_item_id, stock_consumption, active
        ) VALUES (
            :id, :company, :name, :type, :calc_type, :category, :price, :cost, :unit_label, :min_m2, :description, :stock_qty, :stock_item_id, :stock_consumption, :active
        )
        ON DUPLICATE KEY UPDATE
            company = VALUES(company),
            name = VALUES(name),
            type = VALUES(type),
            calc_type = VALUES(calc_type),
            category = VALUES(category),
            price = VALUES(price),
            cost = VALUES(cost),
            unit_label = VALUES(unit_label),
            min_m2 = VALUES(min_m2),
            description = VALUES(description),
            stock_qty = VALUES(stock_qty),
            stock_item_id = VALUES(stock_item_id),
            stock_consumption = VALUES(stock_consumption),
            active = VALUES(active)
    ");

    $stmt->execute([
        ':id' => $id,
        ':company' => $company,
        ':name' => trim($data['name']),
        ':type' => $data['type'] ?? ($company === 'megafilmes' ? 'service' : 'product'),
        ':calc_type' => $data['calc_type'] ?? 'unit',
        ':category' => $data['category'] ?? ($company === 'megafilmes' ? 'Filmagem & Vídeo' : 'Impressão'),
        ':price' => (float) ($data['price'] ?? 0),
        ':cost' => (float) ($data['cost'] ?? 0),
        ':unit_label' => $data['unit_label'] ?? ($company === 'megafilmes' ? 'serviço' : 'un'),
        ':min_m2' => (float) ($data['min_m2'] ?? 0),
        ':description' => $data['description'] ?? '',
        ':stock_qty' => (int) ($data['stock_qty'] ?? ($data['stock_current_qty'] ?? 0)),
        ':stock_item_id' => $stockItemId,
        ':stock_consumption' => $stockConsumption,
        ':active' => isset($data['active']) ? (int) $data['active'] : 1
    ]);

    jsonResponse(['success' => true, 'id' => $id, 'stock_item_id' => $stockItemId, 'company' => $company, 'message' => 'Item salvo com sucesso!']);
}

// 9. EXCLUIR ITEM (POST ?action=delete_item)
if ($method === 'POST' && $action === 'delete_item') {
    $user = requireAuth();
    $data = json_decode(file_get_contents('php://input'), true);
    $id = $data['id'] ?? '';
    if (!$id)
        jsonError('ID não informado', 422);

    $stmt = $db->prepare("UPDATE megaprint_items SET active = 0 WHERE id = ?");
    $stmt->execute([$id]);

    jsonResponse(['success' => true, 'message' => 'Item desativado com sucesso.']);
}

// 10. SALVAR CLIENTE (POST ?action=save_client)
if ($method === 'POST' && $action === 'save_client') {
    $user = requireAuth();
    $data = json_decode(file_get_contents('php://input'), true);
    $company = resolveCommercialCompany($user, $data);
    if (!$data || empty($data['name']))
        jsonError('Nome do cliente é obrigatório.', 422);

    $idPrefix = $company === 'megafilmes' ? 'mfc-' : 'mpc-';
    $id = !empty($data['id']) ? $data['id'] : $idPrefix . round(microtime(true) * 1000);

    $stmt = $db->prepare("
        INSERT INTO megaprint_clients (id, company, name, cpf_cnpj, phone, email, address, notes)
        VALUES (:id, :company, :name, :cpf_cnpj, :phone, :email, :address, :notes)
        ON DUPLICATE KEY UPDATE
            company = VALUES(company),
            name = VALUES(name),
            cpf_cnpj = VALUES(cpf_cnpj),
            phone = VALUES(phone),
            email = VALUES(email),
            address = VALUES(address),
            notes = VALUES(notes)
    ");

    $stmt->execute([
        ':id' => $id,
        ':company' => $company,
        ':name' => trim($data['name']),
        ':cpf_cnpj' => $data['cpf_cnpj'] ?? null,
        ':phone' => $data['phone'] ?? null,
        ':email' => $data['email'] ?? null,
        ':address' => $data['address'] ?? null,
        ':notes' => $data['notes'] ?? null
    ]);

    jsonResponse(['success' => true, 'id' => $id, 'company' => $company, 'message' => 'Cliente salvo com sucesso!']);
}

// 12. EXCLUIR CLIENTE (POST ?action=delete_client) - Administradores, Gestores e Colaboradores Mega Print
if ($method === 'POST' && $action === 'delete_client') {
    $user = requireAuth();
    $role = strtolower($user['role'] ?? '');
    $isManagerOrAdmin = ($role === 'admin' || $role === 'gestor');

    $isMegaPrintStaff = false;
    if (!$isManagerOrAdmin) {
        $dept = strtolower((string) ($user['department'] ?? ''));
        $title = strtolower((string) ($user['title'] ?? ''));
        if (strpos($dept, 'print') !== false || strpos($title, 'print') !== false) {
            $isMegaPrintStaff = true;
        } else {
            $member = resolveAuthenticatedMember($db, $user);
            if ($member && stripos((string) ($member['company'] ?? ''), 'print') !== false) {
                $isMegaPrintStaff = true;
            }
        }
    }

    if (!$isManagerOrAdmin && !$isMegaPrintStaff) {
        jsonError('Apenas administradores ou colaboradores da Mega Print podem excluir clientes do cadastro.', 403);
    }

    $data = json_decode(file_get_contents('php://input'), true);
    $id = $data['id'] ?? null;
    if (!$id)
        jsonError('ID do cliente é obrigatório.', 422);

    $stmt = $db->prepare("DELETE FROM megaprint_clients WHERE id = ?");
    $stmt->execute([$id]);

    jsonResponse(['success' => true, 'message' => 'Cliente excluído com sucesso!']);
}

// 11. CARGA / RESTAURAÇÃO DO CATÁLOGO PADRÃO (POST ?action=seed_default_items)
if ($method === 'POST' && $action === 'seed_default_items') {
    $user = requireAuth();
    $data = json_decode(file_get_contents('php://input'), true) ?: [];
    $company = resolveCommercialCompany($user, $data);

    if ($company === 'megafilmes') {
        seedDefaultMegaFilmesItems($db, true);
    } else {
        seedDefaultMegaPrintItems($db, true);
    }

    $stmtI = $db->prepare("SELECT * FROM megaprint_items WHERE active = 1 AND company = ? ORDER BY category ASC, name ASC");
    $stmtI->execute([$company]);
    $items = $stmtI->fetchAll(PDO::FETCH_ASSOC);
    foreach ($items as &$it) {
        $it['price'] = (float) $it['price'];
        $it['cost'] = (float) $it['cost'];
        $it['min_m2'] = (float) $it['min_m2'];
        $it['stock_qty'] = (int) $it['stock_qty'];
        $it['active'] = (bool) $it['active'];
    }

    jsonResponse([
        'success' => true,
        'company' => $company,
        'message' => 'Catálogo oficial de produtos e serviços inserido com sucesso no banco de dados!',
        'count' => count($items),
        'items' => $items
    ]);
}

// 13. SALVAR COMPRA DE MATERIAL / INSUMO (POST ?action=save_purchase)
if ($method === 'POST' && $action === 'save_purchase') {
    $user = requireAuth();
    $data = json_decode(file_get_contents('php://input'), true);
    $company = resolveCommercialCompany($user, $data);
    if (!$data || empty($data['material_name'])) {
        jsonError('Nome do material comprado é obrigatório.', 422);
    }

    $isNewPurchase = empty($data['id']);
    $id = !$isNewPurchase ? $data['id'] : ($company === 'megafilmes' ? 'mfp-' : 'mpp-') . round(microtime(true) * 1000);
    $purchaseDate = !empty($data['purchase_date']) ? $data['purchase_date'] : date('Y-m-d');
    $qty = (float) ($data['quantity_bought'] ?? 0);
    $totalCost = (float) ($data['total_cost'] ?? 0);
    $stockId = !empty($data['stock_id']) ? trim((string) $data['stock_id']) : null;

    if (!$stockId && !empty($data['item_id'])) {
        $stCat = $db->prepare("SELECT stock_item_id FROM megaprint_items WHERE id = ? LIMIT 1");
        $stCat->execute([$data['item_id']]);
        $linkedSt = $stCat->fetchColumn();
        if (!empty($linkedSt)) {
            $stockId = (string) $linkedSt;
        }
    }

    $stmt = $db->prepare("
        INSERT INTO megaprint_purchases (
            id, company, item_id, stock_id, material_name, category, supplier, purchase_date,
            unit_type, quantity_bought, total_cost, invoice_code, notes, created_by
        ) VALUES (
            :id, :company, :item_id, :stock_id, :material_name, :category, :supplier, :purchase_date,
            :unit_type, :quantity_bought, :total_cost, :invoice_code, :notes, :created_by
        )
        ON DUPLICATE KEY UPDATE
            company = VALUES(company),
            item_id = VALUES(item_id),
            stock_id = VALUES(stock_id),
            material_name = VALUES(material_name),
            category = VALUES(category),
            supplier = VALUES(supplier),
            purchase_date = VALUES(purchase_date),
            unit_type = VALUES(unit_type),
            quantity_bought = VALUES(quantity_bought),
            total_cost = VALUES(total_cost),
            invoice_code = VALUES(invoice_code),
            notes = VALUES(notes)
    ");

    $actorName = $user['name'] ?? ($user['username'] ?? 'Gestor');

    $stmt->execute([
        ':id' => $id,
        ':company' => $company,
        ':item_id' => !empty($data['item_id']) ? $data['item_id'] : null,
        ':stock_id' => $stockId,
        ':material_name' => trim($data['material_name']),
        ':category' => !empty($data['category']) ? trim($data['category']) : 'Outros Serviços',
        ':supplier' => !empty($data['supplier']) ? trim($data['supplier']) : null,
        ':purchase_date' => $purchaseDate,
        ':unit_type' => !empty($data['unit_type']) ? $data['unit_type'] : 'm2',
        ':quantity_bought' => $qty,
        ':total_cost' => $totalCost,
        ':invoice_code' => !empty($data['invoice_code']) ? trim($data['invoice_code']) : null,
        ':notes' => $data['notes'] ?? null,
        ':created_by' => $actorName,
    ]);

    // Se for uma nova compra vinculada ao Almoxarifado (ou solicitada entrada automática no estoque), soma no saldo!
    if ($isNewPurchase && $qty > 0) {
        try {
            if (!$stockId && !empty($data['add_to_stock'])) {
                $stMatch = $db->prepare("SELECT id FROM megaprint_stock WHERE company = ? AND active = 1 AND LOWER(name) = LOWER(?) LIMIT 1");
                $stMatch->execute([$company, trim($data['material_name'])]);
                $foundId = $stMatch->fetchColumn();
                if ($foundId) {
                    $stockId = (string) $foundId;
                } else {
                    $stockId = 'mps-' . round(microtime(true) * 1000);
                    $unitCostCalc = $qty > 0 && $totalCost > 0 ? round($totalCost / $qty, 2) : 0;
                    $insNewSt = $db->prepare("
                        INSERT INTO megaprint_stock (
                            id, company, name, category, unit, current_qty, min_qty, reference_qty, unit_cost, supplier, active
                        ) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?, ?, 1)
                    ");
                    $insNewSt->execute([
                        $stockId,
                        $company,
                        trim($data['material_name']),
                        !empty($data['category']) ? trim($data['category']) : 'Insumos Gerais',
                        !empty($data['unit_type']) ? $data['unit_type'] : 'm2',
                        round($qty * 0.15, 2),
                        $qty,
                        $unitCostCalc,
                        !empty($data['supplier']) ? trim($data['supplier']) : null,
                    ]);
                }
                $db->prepare("UPDATE megaprint_purchases SET stock_id = ? WHERE id = ?")->execute([$stockId, $id]);
            }

            if ($stockId) {
                $unitCostUpd = ($qty > 0 && $totalCost > 0) ? round($totalCost / $qty, 2) : null;
                if ($unitCostUpd !== null) {
                    $updSt = $db->prepare("
                        UPDATE megaprint_stock
                        SET current_qty = current_qty + ?,
                            reference_qty = GREATEST(reference_qty, current_qty + ?),
                            unit_cost = ?,
                            supplier = COALESCE(?, supplier)
                        WHERE id = ?
                    ");
                    $updSt->execute([$qty, $qty, $unitCostUpd, !empty($data['supplier']) ? trim($data['supplier']) : null, $stockId]);
                } else {
                    $updSt = $db->prepare("
                        UPDATE megaprint_stock
                        SET current_qty = current_qty + ?,
                            reference_qty = GREATEST(reference_qty, current_qty + ?)
                        WHERE id = ?
                    ");
                    $updSt->execute([$qty, $qty, $stockId]);
                }

                $reSt = $db->prepare("SELECT name, current_qty FROM megaprint_stock WHERE id = ? LIMIT 1");
                $reSt->execute([$stockId]);
                $stAfter = $reSt->fetch(PDO::FETCH_ASSOC);
                if ($stAfter) {
                    $movId = 'mpsm-pur-' . round(microtime(true) * 1000);
                    $insMov = $db->prepare("
                        INSERT INTO megaprint_stock_movements (
                            id, company, stock_id, stock_name, movement_type, qty_delta, balance_after,
                            reference_code, purchase_id, notes, actor_name
                        ) VALUES (?, ?, ?, ?, 'entry', ?, ?, ?, ?, ?, ?)
                    ");
                    $insMov->execute([
                        $movId,
                        $company,
                        $stockId,
                        $stAfter['name'],
                        $qty,
                        (float) $stAfter['current_qty'],
                        !empty($data['invoice_code']) ? trim($data['invoice_code']) : 'COMPRA',
                        $id,
                        'Entrada por compra de material' . (!empty($data['supplier']) ? " ({$data['supplier']})" : ''),
                        $actorName,
                    ]);
                }
            }
        } catch (Exception $ePurSt) {
        }
    }

    jsonResponse(['success' => true, 'id' => $id, 'stock_id' => $stockId, 'company' => $company, 'message' => 'Compra de material registrada com sucesso!']);
}

// 14. EXCLUIR COMPRA DE MATERIAL (POST ?action=delete_purchase)
if ($method === 'POST' && $action === 'delete_purchase') {
    $user = requireAuth();
    $data = json_decode(file_get_contents('php://input'), true);
    $id = $data['id'] ?? '';
    if (!$id)
        jsonError('ID da compra não informado.', 422);

    $stmt = $db->prepare("DELETE FROM megaprint_purchases WHERE id = ?");
    $stmt->execute([$id]);

    jsonResponse(['success' => true, 'message' => 'Registro de compra removido com sucesso.']);
}

// 15. SALVAR / CONFIGURAR ITEM DO ALMOXARIFADO (POST ?action=save_stock_item)
if ($method === 'POST' && $action === 'save_stock_item') {
    $user = requireAuth();
    $data = json_decode(file_get_contents('php://input'), true);
    $company = resolveCommercialCompany($user, $data);
    if (!$data || empty($data['name'])) {
        jsonError('Nome do insumo/produto do almoxarifado é obrigatório.', 422);
    }

    $isNew = empty($data['id']);
    $id = !$isNew ? trim((string) $data['id']) : 'mps-' . round(microtime(true) * 1000);
    $name = trim((string) $data['name']);
    $category = !empty($data['category']) ? trim((string) $data['category']) : 'Insumos Gerais';
    $unit = !empty($data['unit']) ? trim((string) $data['unit']) : 'un';
    $currQty = round((float) ($data['current_qty'] ?? 0), 2);
    $minQty = round((float) ($data['min_qty'] ?? 0), 2);
    $refQty = isset($data['reference_qty']) && (float) $data['reference_qty'] > 0
        ? round((float) $data['reference_qty'], 2)
        : max($currQty, $minQty > 0 ? round($minQty / 0.15, 2) : 0);
    $unitCost = round((float) ($data['unit_cost'] ?? 0), 2);
    $supplier = !empty($data['supplier']) ? trim((string) $data['supplier']) : null;
    $notes = $data['notes'] ?? null;
    $actorName = $user['name'] ?? ($user['username'] ?? 'Gestor');

    $prevQty = null;
    if (!$isNew) {
        $stPrev = $db->prepare("SELECT current_qty FROM megaprint_stock WHERE id = ? LIMIT 1");
        $stPrev->execute([$id]);
        $foundPrev = $stPrev->fetchColumn();
        if ($foundPrev !== false)
            $prevQty = round((float) $foundPrev, 2);
    }

    $stmt = $db->prepare("
        INSERT INTO megaprint_stock (
            id, company, name, category, unit, current_qty, min_qty, reference_qty, unit_cost, supplier, notes, active
        ) VALUES (
            :id, :company, :name, :category, :unit, :current_qty, :min_qty, :reference_qty, :unit_cost, :supplier, :notes, 1
        )
        ON DUPLICATE KEY UPDATE
            name = VALUES(name),
            category = VALUES(category),
            unit = VALUES(unit),
            current_qty = VALUES(current_qty),
            min_qty = VALUES(min_qty),
            reference_qty = GREATEST(reference_qty, VALUES(current_qty)),
            unit_cost = VALUES(unit_cost),
            supplier = VALUES(supplier),
            notes = VALUES(notes),
            active = 1
    ");
    $stmt->execute([
        ':id' => $id,
        ':company' => $company,
        ':name' => $name,
        ':category' => $category,
        ':unit' => $unit,
        ':current_qty' => $currQty,
        ':min_qty' => $minQty,
        ':reference_qty' => $refQty,
        ':unit_cost' => $unitCost,
        ':supplier' => $supplier,
        ':notes' => $notes,
    ]);

    if ($isNew && $currQty != 0) {
        $movId = 'mpsm-' . round(microtime(true) * 1000);
        $db->prepare("
            INSERT INTO megaprint_stock_movements (id, company, stock_id, stock_name, movement_type, qty_delta, balance_after, notes, actor_name)
            VALUES (?, ?, ?, ?, 'entry', ?, ?, 'Saldo inicial cadastrado no Almoxarifado', ?)
        ")->execute([$movId, $company, $id, $name, $currQty, $currQty, $actorName]);
    } elseif ($prevQty !== null && abs($currQty - $prevQty) >= 0.01) {
        $delta = round($currQty - $prevQty, 2);
        $movId = 'mpsm-' . round(microtime(true) * 1000);
        $db->prepare("
            INSERT INTO megaprint_stock_movements (id, company, stock_id, stock_name, movement_type, qty_delta, balance_after, notes, actor_name)
            VALUES (?, ?, ?, ?, 'adjustment', ?, ?, 'Ajuste manual de inventário', ?)
        ")->execute([$movId, $company, $id, $name, $delta, $currQty, $actorName]);
    }

    if (!empty($data['linked_catalog_ids']) && is_array($data['linked_catalog_ids'])) {
        $updCat = $db->prepare("UPDATE megaprint_items SET stock_item_id = ? WHERE id = ? AND company = ?");
        foreach ($data['linked_catalog_ids'] as $catId) {
            if ($catId)
                $updCat->execute([$id, $catId, $company]);
        }
    }

    jsonResponse(['success' => true, 'id' => $id, 'message' => 'Item do Almoxarifado salvo com sucesso!']);
}

// 16. MOVIMENTAR ESTOQUE DO ALMOXARIFADO: ENTRADA / SAÍDA / AJUSTE (POST ?action=adjust_stock)
if ($method === 'POST' && $action === 'adjust_stock') {
    $user = requireAuth();
    $data = json_decode(file_get_contents('php://input'), true);
    $company = resolveCommercialCompany($user, $data);
    $stockId = $data['stock_id'] ?? '';
    $mode = $data['mode'] ?? 'entry'; // 'entry' | 'out' | 'set'
    $qty = round((float) ($data['quantity'] ?? 0), 2);

    if (!$stockId)
        jsonError('Item do almoxarifado não informado.', 422);
    if ($mode !== 'set' && $qty <= 0)
        jsonError('Informe uma quantidade maior que zero.', 422);

    $st = $db->prepare("SELECT * FROM megaprint_stock WHERE id = ? AND company = ? LIMIT 1");
    $st->execute([$stockId, $company]);
    $row = $st->fetch(PDO::FETCH_ASSOC);
    if (!$row)
        jsonError('Insumo não encontrado no almoxarifado.', 404);

    $prev = round((float) $row['current_qty'], 2);
    if ($mode === 'entry') {
        $delta = $qty;
        $next = round($prev + $qty, 2);
        $movType = 'entry';
    } elseif ($mode === 'out') {
        $delta = -$qty;
        $next = round($prev - $qty, 2);
        $movType = 'adjustment';
    } else {
        $next = $qty;
        $delta = round($next - $prev, 2);
        $movType = 'adjustment';
    }

    $newRef = $mode === 'entry' ? max((float) $row['reference_qty'], $next) : (float) $row['reference_qty'];
    $totalCost = round((float) ($data['total_cost'] ?? 0), 2);
    $newUnitCost = ($mode === 'entry' && $totalCost > 0 && $qty > 0)
        ? round($totalCost / $qty, 2)
        : (float) $row['unit_cost'];
    $supplier = !empty($data['supplier']) ? trim((string) $data['supplier']) : $row['supplier'];

    $db->prepare("
        UPDATE megaprint_stock
        SET current_qty = ?, reference_qty = ?, unit_cost = ?, supplier = ?
        WHERE id = ?
    ")->execute([$next, $newRef, $newUnitCost, $supplier, $stockId]);

    $actorName = $user['name'] ?? ($user['username'] ?? 'Gestor');
    $purchaseId = null;

    // Se for entrada com valor pago > 0, também registra em megaprint_purchases para integrar com Relatórios Financeiros!
    if ($mode === 'entry' && $totalCost > 0 && !empty($data['record_purchase'])) {
        $purchaseId = ($company === 'megafilmes' ? 'mfp-' : 'mpp-') . round(microtime(true) * 1000);
        $db->prepare("
            INSERT INTO megaprint_purchases (
                id, company, stock_id, material_name, category, supplier, purchase_date,
                unit_type, quantity_bought, total_cost, invoice_code, notes, created_by
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ")->execute([
                    $purchaseId,
                    $company,
                    $stockId,
                    $row['name'],
                    $row['category'],
                    $supplier,
                    !empty($data['purchase_date']) ? $data['purchase_date'] : date('Y-m-d'),
                    $row['unit'] === 'm2' ? 'm2' : 'un',
                    $qty,
                    $totalCost,
                    !empty($data['invoice_code']) ? trim((string) $data['invoice_code']) : null,
                    $data['notes'] ?? 'Reposição lançada via Almoxarifado',
                    $actorName,
                ]);
    }

    $movId = 'mpsm-' . round(microtime(true) * 1000);
    $db->prepare("
        INSERT INTO megaprint_stock_movements (
            id, company, stock_id, stock_name, movement_type, qty_delta, balance_after,
            reference_code, purchase_id, notes, actor_name
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ")->execute([
                $movId,
                $company,
                $stockId,
                $row['name'],
                $movType,
                $delta,
                $next,
                !empty($data['invoice_code']) ? trim((string) $data['invoice_code']) : ($mode === 'entry' ? 'ENTRADA' : 'AJUSTE'),
                $purchaseId,
                !empty($data['notes']) ? trim((string) $data['notes']) : ($mode === 'entry' ? 'Entrada / Reposição de estoque' : 'Ajuste de estoque'),
                $actorName,
            ]);

    jsonResponse(['success' => true, 'balance_after' => $next, 'message' => 'Estoque atualizado com sucesso!']);
}

// 17. EXCLUIR ITEM DO ALMOXARIFADO (POST ?action=delete_stock_item)
if ($method === 'POST' && $action === 'delete_stock_item') {
    $user = requireAuth();
    $data = json_decode(file_get_contents('php://input'), true);
    $id = $data['id'] ?? '';
    if (!$id)
        jsonError('ID não informado.', 422);

    $db->prepare("UPDATE megaprint_stock SET active = 0 WHERE id = ?")->execute([$id]);
    $db->prepare("UPDATE megaprint_items SET stock_item_id = NULL WHERE stock_item_id = ?")->execute([$id]);

    jsonResponse(['success' => true, 'message' => 'Item removido do almoxarifado.']);
}

// Se nenhuma ação coincidir
jsonError('Ação inválida ou não suportada.', 400);
