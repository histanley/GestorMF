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
        $cnt = (int)$db->query("SELECT COUNT(*) FROM megaprint_items")->fetchColumn();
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
        } catch (Exception $e) {}
        try {
            $db->exec("ALTER TABLE megaprint_quotes ADD COLUMN art_url LONGTEXT NULL");
        } catch (Exception $e) {}
        try {
            $db->exec("ALTER TABLE megaprint_sales ADD COLUMN production_notes TEXT NULL");
        } catch (Exception $e) {}
    });

    // Migração V4 para registro histórico de operadores por etapa (Arte, Impressão, Acabamento, Entrega)
    runVersionedMigration($db, 'schema_megaprint_v4_stage_history', function ($db) {
        try {
            $db->exec("ALTER TABLE megaprint_sales ADD COLUMN stage_history LONGTEXT NULL");
        } catch (Exception $e) {}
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
            } catch (Exception $e) {}
            try {
                $db->exec("ALTER TABLE {$tbl} ADD INDEX idx_{$tbl}_company (company)");
            } catch (Exception $e) {}
        }
    });

    // Migração V7: Endereço e Observação/Detalhes do Cliente nos Orçamentos
    runVersionedMigration($db, 'schema_megaprint_v7_quote_client_details', function ($db) {
        try {
            $db->exec("ALTER TABLE megaprint_quotes ADD COLUMN client_address VARCHAR(255) NULL AFTER client_document");
        } catch (Exception $e) {}
        try {
            $db->exec("ALTER TABLE megaprint_quotes ADD COLUMN client_notes TEXT NULL AFTER client_address");
        } catch (Exception $e) {}
    });
}

function resolveCommercialCompany($user, $data = null)
{
    $raw = '';
    if (is_array($data) && !empty($data['company'])) {
        $raw = (string)$data['company'];
    } elseif (!empty($_GET['company'])) {
        $raw = (string)$_GET['company'];
    }
    $clean = strtolower(trim($raw));
    $company = ($clean === 'megafilmes' || $clean === 'mega_filmes' || $clean === 'filmes')
        ? 'megafilmes'
        : 'megaprint';

    if ($company === 'megafilmes') {
        $role = strtoupper(trim((string)($user['role'] ?? 'USER')));
        if ($role !== 'ADMIN') {
            jsonError('Acesso restrito: a Central Comercial da MegaFilmes é exclusiva para Administradores.', 403);
        }
    }
    return $company;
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
    $stmtQ = $db->prepare("SELECT * FROM megaprint_quotes WHERE company = ? ORDER BY issue_date DESC, created_at DESC LIMIT 500");
    $stmtQ->execute([$company]);
    $quotes = $stmtQ->fetchAll(PDO::FETCH_ASSOC);
    foreach ($quotes as &$q) {
        $q['items'] = json_decode($q['items_json'] ?? '[]', true) ?: [];
        $q['subtotal'] = (float)$q['subtotal'];
        $q['discount'] = (float)$q['discount'];
        $q['total'] = (float)$q['total'];
    }

    // Vendas
    $stmtS = $db->prepare("SELECT * FROM megaprint_sales WHERE company = ? ORDER BY sale_date DESC, created_at DESC LIMIT 500");
    $stmtS->execute([$company]);
    $sales = $stmtS->fetchAll(PDO::FETCH_ASSOC);
    foreach ($sales as &$s) {
        $s['items'] = json_decode($s['items_json'] ?? '[]', true) ?: [];
        $s['stage_history'] = json_decode($s['stage_history'] ?? '[]', true) ?: [];
        $s['total'] = (float)$s['total'];
        $s['paid_amount'] = (float)$s['paid_amount'];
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
        $it['price'] = (float)$it['price'];
        $it['cost'] = (float)$it['cost'];
        $it['min_m2'] = (float)$it['min_m2'];
        $it['stock_qty'] = (int)$it['stock_qty'];
        $it['active'] = (bool)$it['active'];
    }

    // Clientes
    $stmtC = $db->prepare("SELECT * FROM megaprint_clients WHERE company = ? ORDER BY name ASC LIMIT 1000");
    $stmtC->execute([$company]);
    $clients = $stmtC->fetchAll(PDO::FETCH_ASSOC);

    // Compras de Materiais / Insumos
    $purchases = [];
    try {
        $stmtP = $db->prepare("SELECT * FROM megaprint_purchases WHERE company = ? ORDER BY purchase_date DESC, created_at DESC LIMIT 1000");
        $stmtP->execute([$company]);
        $purchases = $stmtP->fetchAll(PDO::FETCH_ASSOC);
        foreach ($purchases as &$p) {
            $p['quantity_bought'] = (float)$p['quantity_bought'];
            $p['total_cost'] = (float)$p['total_cost'];
        }
    } catch (Exception $e) {
        $purchases = [];
    }

    jsonResponse([
        'success' => true,
        'company' => $company,
        'quotes' => $quotes,
        'sales' => $sales,
        'items' => $items,
        'clients' => $clients,
        'purchases' => $purchases,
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
        $subtotal += (float)($it['total'] ?? $it['subtotal'] ?? 0);
    }
    $discount = (float)($data['discount'] ?? 0);
    $total = max(0, $subtotal - $discount);

    // Gerar código único se não existir
    $code = !empty($data['code']) ? $data['code'] : null;
    if (!$code) {
        $codeTag = $company === 'megafilmes' ? 'MF-' : 'MP-';
        $prefix = $codeTag . date('Ym', strtotime($issueDate));
        $stmtSeq = $db->prepare("SELECT COUNT(*) FROM megaprint_quotes WHERE code LIKE ?");
        $stmtSeq->execute(["{$prefix}%"]);
        $seq = (int)$stmtSeq->fetchColumn() + 1;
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
    $clientAddressVal = trim((string)($data['client_address'] ?? ''));
    $clientNotesVal = trim((string)($data['client_notes'] ?? ''));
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
    $prefix = ($company === 'megafilmes' ? 'MFV-' : 'VND-') . date('Ym');
    $stmtSeq = $db->prepare("SELECT COUNT(*) FROM megaprint_sales WHERE code LIKE ?");
    $stmtSeq->execute(["{$prefix}%"]);
    $seq = (int)$stmtSeq->fetchColumn() + 1;
    $saleCode = sprintf("%s-%03d", $prefix, $seq);

    $stmtInsS = $db->prepare("
        INSERT INTO megaprint_sales (
            id, company, code, quote_id, client_id, client_name, client_phone, seller_name,
            sale_date, delivery_date, items_json, total, paid_amount, payment_status,
            production_status, sale_type, notes, art_url
        ) VALUES (
            ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
        )
    ");

    $deliveryDate = !empty($data['delivery_date']) ? $data['delivery_date'] : date('Y-m-d', strtotime('+3 days'));
    $paidAmount = isset($data['paid_amount']) ? (float)$data['paid_amount'] : (float)$quote['total'];
    $paymentStatus = $paidAmount >= (float)$quote['total'] ? 'Pago' : ($paidAmount > 0 ? 'Parcial' : 'Pendente');
    $productionStatus = !empty($data['production_status']) ? $data['production_status'] : 'Aguardando Arte';
    $artUrl = !empty($data['art_url']) ? $data['art_url'] : ($quote['art_url'] ?? null);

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
        $deliveryDate,
        $quote['items_json'],
        (float)$quote['total'],
        $paidAmount,
        $paymentStatus,
        $productionStatus,
        'Sob Encomenda',
        "Gerado a partir do Orçamento #{$quote['code']}. " . ($quote['notes'] ?? ''),
        $artUrl
    ]);

    // Atualizar Orçamento para Aprovado e linkar com a venda
    $stmtUpdQ = $db->prepare("UPDATE megaprint_quotes SET status = 'Aprovado', sale_id = ? WHERE id = ?");
    $stmtUpdQ->execute([$saleId, $quoteId]);

    jsonResponse([
        'success' => true,
        'sale_id' => $saleId,
        'sale_code' => $saleCode,
        'message' => "Orçamento aprovado com sucesso! Pedido de Venda #{$saleCode} gerado e enviado para a produção."
    ]);
}

// 5. EXCLUIR ORÇAMENTO (POST ?action=delete_quote)
if ($method === 'POST' && $action === 'delete_quote') {
    $user = requireAuth();
    $data = json_decode(file_get_contents('php://input'), true);
    $id = $data['id'] ?? '';
    if (!$id) jsonError('ID não informado', 422);

    $stmt = $db->prepare("DELETE FROM megaprint_quotes WHERE id = ?");
    $stmt->execute([$id]);

    jsonResponse(['success' => true, 'message' => 'Orçamento excluído com sucesso.']);
}

// 6. ATUALIZAR STATUS DE PRODUÇÃO / PAGAMENTO DA VENDA (POST ?action=update_sale_status)
if ($method === 'POST' && $action === 'update_sale_status') {
    $user = requireAuth();
    $data = json_decode(file_get_contents('php://input'), true);
    $id = $data['id'] ?? '';
    if (!$id) jsonError('ID não informado', 422);

    $updates = [];
    $params = [];

    if (isset($data['production_status'])) {
        $updates[] = "production_status = ?";
        $params[] = $data['production_status'];
    }
    if (isset($data['payment_status'])) {
        $updates[] = "payment_status = ?";
        $params[] = $data['payment_status'];
    }
    if (isset($data['paid_amount'])) {
        $updates[] = "paid_amount = ?";
        $params[] = (float)$data['paid_amount'];
    }
    if (isset($data['art_url'])) {
        $updates[] = "art_url = ?";
        $params[] = $data['art_url'];
    }
    if (isset($data['notes'])) {
        $updates[] = "notes = ?";
        $params[] = $data['notes'];
    }
    if (isset($data['production_notes'])) {
        $updates[] = "production_notes = ?";
        $params[] = $data['production_notes'];
    }
    if (isset($data['delivery_date'])) {
        $updates[] = "delivery_date = ?";
        $params[] = $data['delivery_date'];
    }

    // Registra histórico de operador por etapa (Arte Anexada, Em Produção, Acabamento, Pronto para Retirada, Entregue)
    $stageEvent = $data['stage_event'] ?? null;
    if (empty($stageEvent) && isset($data['production_status'])) {
        $stageEvent = ['stage' => $data['production_status']];
    } elseif (empty($stageEvent) && isset($data['art_url']) && trim((string)$data['art_url']) !== '') {
        $stageEvent = ['stage' => 'Arte Anexada'];
    }

    if (is_array($stageEvent) && !empty($stageEvent['stage'])) {
        try {
            $stmtCur = $db->prepare("SELECT stage_history FROM megaprint_sales WHERE id = ?");
            $stmtCur->execute([$id]);
            $curRow = $stmtCur->fetch(PDO::FETCH_ASSOC);
            $histArr = [];
            if (!empty($curRow['stage_history'])) {
                $decH = json_decode($curRow['stage_history'], true);
                if (is_array($decH)) $histArr = $decH;
            }
            $histArr[] = [
                'stage'     => (string)$stageEvent['stage'],
                'actorId'   => $stageEvent['actorId'] ?? ($user['id'] ?? null),
                'actorName' => $stageEvent['actorName'] ?? ($user['name'] ?? 'Colaborador Mega Print'),
                'actorRole' => $stageEvent['actorRole'] ?? ($user['title'] ?? ($user['role'] ?? '')),
                'timestamp' => date('c')
            ];
            $updates[] = "stage_history = ?";
            $params[] = json_encode($histArr, JSON_UNESCAPED_UNICODE);
        } catch (Exception $eSt) {}
    }

    if (!empty($updates)) {
        $params[] = $id;
        $sql = "UPDATE megaprint_sales SET " . implode(', ', $updates) . " WHERE id = ?";
        $stmt = $db->prepare($sql);
        $stmt->execute($params);
    }

    jsonResponse(['success' => true, 'message' => 'Venda atualizada com sucesso.']);
}

// 7. EXCLUIR VENDA (POST ?action=delete_sale)
if ($method === 'POST' && $action === 'delete_sale') {
    $user = requireAuth();
    $data = json_decode(file_get_contents('php://input'), true);
    $id = $data['id'] ?? '';
    if (!$id) jsonError('ID não informado', 422);

    $stmt = $db->prepare("DELETE FROM megaprint_sales WHERE id = ?");
    $stmt->execute([$id]);

    jsonResponse(['success' => true, 'message' => 'Venda excluída com sucesso.']);
}

// 8. SALVAR ITEM (PRODUTO / SERVIÇO) (POST ?action=save_item)
if ($method === 'POST' && $action === 'save_item') {
    $user = requireAuth();
    $data = json_decode(file_get_contents('php://input'), true);
    $company = resolveCommercialCompany($user, $data);
    if (!$data || empty($data['name'])) jsonError('Nome do item é obrigatório.', 422);

    $idPrefix = $company === 'megafilmes' ? 'mfi-' : 'mpi-';
    $id = !empty($data['id']) ? $data['id'] : $idPrefix . round(microtime(true) * 1000);

    $stmt = $db->prepare("
        INSERT INTO megaprint_items (
            id, company, name, type, calc_type, category, price, cost, unit_label, min_m2, description, stock_qty, active
        ) VALUES (
            :id, :company, :name, :type, :calc_type, :category, :price, :cost, :unit_label, :min_m2, :description, :stock_qty, :active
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
            active = VALUES(active)
    ");

    $stmt->execute([
        ':id' => $id,
        ':company' => $company,
        ':name' => trim($data['name']),
        ':type' => $data['type'] ?? ($company === 'megafilmes' ? 'service' : 'product'),
        ':calc_type' => $data['calc_type'] ?? 'unit',
        ':category' => $data['category'] ?? ($company === 'megafilmes' ? 'Filmagem & Vídeo' : 'Impressão'),
        ':price' => (float)($data['price'] ?? 0),
        ':cost' => (float)($data['cost'] ?? 0),
        ':unit_label' => $data['unit_label'] ?? ($company === 'megafilmes' ? 'serviço' : 'un'),
        ':min_m2' => (float)($data['min_m2'] ?? 0),
        ':description' => $data['description'] ?? '',
        ':stock_qty' => (int)($data['stock_qty'] ?? 0),
        ':active' => isset($data['active']) ? (int)$data['active'] : 1
    ]);

    jsonResponse(['success' => true, 'id' => $id, 'company' => $company, 'message' => 'Item salvo com sucesso!']);
}

// 9. EXCLUIR ITEM (POST ?action=delete_item)
if ($method === 'POST' && $action === 'delete_item') {
    $user = requireAuth();
    $data = json_decode(file_get_contents('php://input'), true);
    $id = $data['id'] ?? '';
    if (!$id) jsonError('ID não informado', 422);

    $stmt = $db->prepare("UPDATE megaprint_items SET active = 0 WHERE id = ?");
    $stmt->execute([$id]);

    jsonResponse(['success' => true, 'message' => 'Item desativado com sucesso.']);
}

// 10. SALVAR CLIENTE (POST ?action=save_client)
if ($method === 'POST' && $action === 'save_client') {
    $user = requireAuth();
    $data = json_decode(file_get_contents('php://input'), true);
    $company = resolveCommercialCompany($user, $data);
    if (!$data || empty($data['name'])) jsonError('Nome do cliente é obrigatório.', 422);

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
        $dept = strtolower((string)($user['department'] ?? ''));
        $title = strtolower((string)($user['title'] ?? ''));
        if (strpos($dept, 'print') !== false || strpos($title, 'print') !== false) {
            $isMegaPrintStaff = true;
        } else {
            $member = resolveAuthenticatedMember($db, $user);
            if ($member && stripos((string)($member['company'] ?? ''), 'print') !== false) {
                $isMegaPrintStaff = true;
            }
        }
    }

    if (!$isManagerOrAdmin && !$isMegaPrintStaff) {
        jsonError('Apenas administradores ou colaboradores da Mega Print podem excluir clientes do cadastro.', 403);
    }

    $data = json_decode(file_get_contents('php://input'), true);
    $id = $data['id'] ?? null;
    if (!$id) jsonError('ID do cliente é obrigatório.', 422);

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
        $it['price'] = (float)$it['price'];
        $it['cost'] = (float)$it['cost'];
        $it['min_m2'] = (float)$it['min_m2'];
        $it['stock_qty'] = (int)$it['stock_qty'];
        $it['active'] = (bool)$it['active'];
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

    $id = !empty($data['id']) ? $data['id'] : ($company === 'megafilmes' ? 'mfp-' : 'mpp-') . round(microtime(true) * 1000);
    $purchaseDate = !empty($data['purchase_date']) ? $data['purchase_date'] : date('Y-m-d');
    $qty = (float)($data['quantity_bought'] ?? 0);
    $totalCost = (float)($data['total_cost'] ?? 0);

    $stmt = $db->prepare("
        INSERT INTO megaprint_purchases (
            id, company, item_id, material_name, category, supplier, purchase_date,
            unit_type, quantity_bought, total_cost, invoice_code, notes, created_by
        ) VALUES (
            :id, :company, :item_id, :material_name, :category, :supplier, :purchase_date,
            :unit_type, :quantity_bought, :total_cost, :invoice_code, :notes, :created_by
        )
        ON DUPLICATE KEY UPDATE
            company = VALUES(company),
            item_id = VALUES(item_id),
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

    $stmt->execute([
        ':id' => $id,
        ':company' => $company,
        ':item_id' => !empty($data['item_id']) ? $data['item_id'] : null,
        ':material_name' => trim($data['material_name']),
        ':category' => !empty($data['category']) ? trim($data['category']) : 'Outros Serviços',
        ':supplier' => !empty($data['supplier']) ? trim($data['supplier']) : null,
        ':purchase_date' => $purchaseDate,
        ':unit_type' => !empty($data['unit_type']) ? $data['unit_type'] : 'm2',
        ':quantity_bought' => $qty,
        ':total_cost' => $totalCost,
        ':invoice_code' => !empty($data['invoice_code']) ? trim($data['invoice_code']) : null,
        ':notes' => $data['notes'] ?? null,
        ':created_by' => $user['name'] ?? ($user['username'] ?? 'Gestor'),
    ]);

    jsonResponse(['success' => true, 'id' => $id, 'company' => $company, 'message' => 'Compra de material registrada com sucesso!']);
}

// 14. EXCLUIR COMPRA DE MATERIAL (POST ?action=delete_purchase)
if ($method === 'POST' && $action === 'delete_purchase') {
    $user = requireAuth();
    $data = json_decode(file_get_contents('php://input'), true);
    $id = $data['id'] ?? '';
    if (!$id) jsonError('ID da compra não informado.', 422);

    $stmt = $db->prepare("DELETE FROM megaprint_purchases WHERE id = ?");
    $stmt->execute([$id]);

    jsonResponse(['success' => true, 'message' => 'Registro de compra removido com sucesso.']);
}

// Se nenhuma ação coincidir
jsonError('Ação inválida ou não suportada.', 400);
