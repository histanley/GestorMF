<?php
// ==============================================================================
// GestorMF API - Mega: Assistente Inteligente (Gemini + Function Calling)
// ------------------------------------------------------------------------------
// - A chave do Gemini fica SOMENTE no servidor, no arquivo gestormf-secrets.php
//   (fora do public_html), na chave 'gemini_api_key'. Nunca vai para o navegador/APK.
// - Toda consulta ao banco é somente leitura e isolada pelo perfil do usuário logado:
//   colaborador (USER) só enxerga os próprios dados; ADMIN/MANAGER enxergam a operação.
// ==============================================================================
require_once __DIR__ . '/config.php';

const MEGA_DEFAULT_MODEL = 'gemini-2.5-flash';
const MEGA_MAX_TOOL_ROUNDS = 5;
const MEGA_MAX_HISTORY = 12;
const MEGA_MAX_MESSAGE_CHARS = 2000;

$method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
$db = getDB();
$user = requireAuth();
$role = strtoupper(trim($user['role'] ?? 'USER'));
$isManager = in_array($role, ['ADMIN', 'MANAGER'], true);
$isAdmin = ($role === 'ADMIN');

ensureMegaChatTable($db);

$secrets = loadAppSecrets();
$apiKey = trim((string) ($secrets['gemini_api_key'] ?? (getenv('GEMINI_API_KEY') ?: '')));
$model = trim((string) ($secrets['gemini_model'] ?? '')) ?: MEGA_DEFAULT_MODEL;
$dailyLimit = (int) ($secrets['mega_daily_limit'] ?? ($isManager ? 300 : 80));
if ($dailyLimit <= 0) $dailyLimit = $isManager ? 300 : 80;

// ------------------------------------------------------------------------------
// GET: status (frontend descobre se a Mega está conectada e quanto resta do limite)
// ------------------------------------------------------------------------------
if ($method === 'GET') {
    $used = megaCountToday($db, $user['id']);
    jsonResponse([
        'success' => true,
        'configured' => $apiKey !== '',
        'model' => $model,
        'dailyLimit' => $dailyLimit,
        'usedToday' => $used,
    ]);
}

if ($method !== 'POST') {
    jsonResponse(['success' => false, 'error' => 'Método não suportado.'], 405);
}

$input = getJsonInput();
$message = trim((string) ($input['message'] ?? ''));
if ($message === '') {
    jsonResponse(['success' => false, 'error' => 'Escreva uma mensagem para a Mega.'], 400);
}
if (mb_strlen($message) > MEGA_MAX_MESSAGE_CHARS) {
    $message = mb_substr($message, 0, MEGA_MAX_MESSAGE_CHARS);
}

if ($apiKey === '') {
    jsonResponse([
        'success' => true,
        'configured' => false,
        'reply' => "Ainda não estou conectada ao meu cérebro de IA. 😅\nO administrador precisa cadastrar a chave do Google AI Studio (Gemini) no arquivo de configuração do servidor (gestormf-secrets.php → 'gemini_api_key'). Assim que isso for feito, eu já começo a responder com os dados reais do sistema!",
        'expression' => 'sad',
        'actions' => [],
    ]);
}

$used = megaCountToday($db, $user['id']);
if ($used >= $dailyLimit) {
    jsonResponse([
        'success' => true,
        'configured' => true,
        'limitReached' => true,
        'reply' => "Você atingiu o limite diário de {$dailyLimit} perguntas para a Mega. Amanhã eu volto com energia total! ⚡",
        'expression' => 'sleep',
        'actions' => [],
    ]);
}

// ------------------------------------------------------------------------------
// Contexto do usuário
// ------------------------------------------------------------------------------
$member = megaResolveMember($db, $user);
$tz = new DateTimeZone('America/Boa_Vista');
$now = new DateTimeImmutable('now', $tz);
$activeTab = preg_replace('/[^a-z_]/', '', strtolower((string) ($input['context']['activeTab'] ?? '')));

$allowedTabs = megaAllowedTabs($role);
$systemPrompt = megaBuildSystemPrompt($user, $member, $role, $now, $activeTab, $allowedTabs);

// Histórico recente da conversa (somente texto)
$contents = [];
$history = is_array($input['history'] ?? null) ? array_slice($input['history'], -MEGA_MAX_HISTORY) : [];
foreach ($history as $h) {
    $hRole = (($h['role'] ?? '') === 'model') ? 'model' : 'user';
    $hText = trim((string) ($h['text'] ?? ''));
    if ($hText === '') continue;
    $contents[] = ['role' => $hRole, 'parts' => [['text' => mb_substr($hText, 0, 1500)]]];
}
$contents[] = ['role' => 'user', 'parts' => [['text' => $message]]];

$toolDeclarations = megaToolDeclarations($isManager, $isAdmin);
$toolsUsed = [];
$finalText = '';
$errorMsg = null;

for ($round = 0; $round <= MEGA_MAX_TOOL_ROUNDS; $round++) {
    $payload = [
        'systemInstruction' => ['parts' => [['text' => $systemPrompt]]],
        'contents' => $contents,
        'tools' => [['functionDeclarations' => $toolDeclarations]],
        'generationConfig' => [
            'temperature' => 0.4,
            'maxOutputTokens' => 1400,
            'thinkingConfig' => ['thinkingBudget' => (int) ($secrets['mega_thinking_budget'] ?? 0)],
        ],
    ];

    $resp = megaCallGemini($apiKey, $model, $payload);
    if (!$resp['ok']) {
        $errorMsg = $resp['error'];
        break;
    }

    $candidate = $resp['data']['candidates'][0]['content'] ?? null;
    $parts = is_array($candidate['parts'] ?? null) ? $candidate['parts'] : [];
    if (empty($parts)) {
        $finishReason = $resp['data']['candidates'][0]['finishReason'] ?? 'desconhecido';
        $errorMsg = "A IA não retornou conteúdo (motivo: {$finishReason}).";
        break;
    }

    $functionCalls = [];
    $textChunks = [];
    foreach ($parts as $p) {
        if (isset($p['functionCall'])) {
            $functionCalls[] = $p['functionCall'];
        } elseif (isset($p['text']) && empty($p['thought'])) {
            $textChunks[] = $p['text'];
        }
    }

    if (empty($functionCalls)) {
        $finalText = trim(implode("\n", $textChunks));
        break;
    }

    // Mantém o turno do modelo exatamente como veio (preserva assinaturas de raciocínio)
    $contents[] = ['role' => 'model', 'parts' => $parts];

    $responseParts = [];
    foreach ($functionCalls as $fc) {
        $fname = (string) ($fc['name'] ?? '');
        $fargs = is_array($fc['args'] ?? null) ? $fc['args'] : [];
        $toolsUsed[] = $fname;
        $result = megaExecuteTool($db, $fname, $fargs, $user, $member, $role, $now);
        $responseParts[] = [
            'functionResponse' => [
                'name' => $fname,
                'response' => ['result' => $result],
            ],
        ];
    }
    $contents[] = ['role' => 'user', 'parts' => $responseParts];
}

if ($finalText === '' && $errorMsg === null) {
    $errorMsg = 'A Mega não conseguiu concluir a resposta a tempo.';
}

if ($errorMsg !== null) {
    error_log('[GestorMF Mega] ' . $errorMsg);
    megaLog($db, $user, $role, $message, '[ERRO] ' . $errorMsg, $toolsUsed);
    jsonResponse([
        'success' => true,
        'configured' => true,
        'aiError' => true,
        'reply' => 'Tive um probleminha para pensar agora. 😴 Tente novamente em alguns segundos.' . ($isAdmin ? "\n\n(Detalhe técnico para o Admin: {$errorMsg})" : ''),
        'expression' => 'sleep',
        'actions' => [],
    ]);
}

$parsed = megaParseReply($finalText, $allowedTabs, $isManager);
megaLog($db, $user, $role, $message, $parsed['reply'], $toolsUsed);

jsonResponse([
    'success' => true,
    'configured' => true,
    'reply' => $parsed['reply'],
    'expression' => $parsed['expression'],
    'actions' => $parsed['actions'],
    'toolsUsed' => array_values(array_unique($toolsUsed)),
    'usedToday' => $used + 1,
    'dailyLimit' => $dailyLimit,
]);

// ==============================================================================
// FUNÇÕES
// ==============================================================================

function ensureMegaChatTable($db)
{
    runVersionedMigration($db, 'schema_mega_chat_logs_v1', function ($pdo) {
        $pdo->exec("
            CREATE TABLE IF NOT EXISTS mega_chat_logs (
                id INT AUTO_INCREMENT PRIMARY KEY,
                user_id VARCHAR(64) NOT NULL,
                user_name VARCHAR(150) NULL,
                user_role VARCHAR(20) NULL,
                question TEXT NOT NULL,
                answer MEDIUMTEXT NULL,
                tools_used VARCHAR(500) NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                INDEX idx_mega_user_date (user_id, created_at)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
        ");
    });
}

function megaCountToday($db, $userId)
{
    try {
        $stmt = $db->prepare("SELECT COUNT(*) FROM mega_chat_logs WHERE user_id = ? AND created_at >= CURDATE()");
        $stmt->execute([$userId]);
        return (int) $stmt->fetchColumn();
    } catch (Exception $e) {
        return 0;
    }
}

function megaLog($db, $user, $role, $question, $answer, $toolsUsed)
{
    try {
        $stmt = $db->prepare("INSERT INTO mega_chat_logs (user_id, user_name, user_role, question, answer, tools_used) VALUES (?, ?, ?, ?, ?, ?)");
        $stmt->execute([
            $user['id'],
            $user['name'] ?? '',
            $role,
            $question,
            $answer,
            mb_substr(implode(',', array_unique($toolsUsed)), 0, 500),
        ]);
    } catch (Exception $e) {
        error_log('[GestorMF Mega Log] ' . $e->getMessage());
    }
}

function megaResolveMember($db, $user)
{
    try {
        $stmt = $db->prepare("SELECT id, name, role FROM members WHERE user_id = ? AND active = 1 LIMIT 1");
        $stmt->execute([$user['id']]);
        $row = $stmt->fetch();
        if ($row) return $row;
        if (!empty($user['name'])) {
            $stmt = $db->prepare("SELECT id, name, role FROM members WHERE LOWER(TRIM(name)) = LOWER(TRIM(?)) AND active = 1 LIMIT 1");
            $stmt->execute([$user['name']]);
            $row = $stmt->fetch();
            if ($row) return $row;
        }
    } catch (Exception $e) {}
    return null;
}

function megaAllowedTabs($role)
{
    $tabs = [
        'map' => 'Mapa & Frotas',
        'board' => 'Tabela de Serviço',
        'me' => 'Meu Espaço',
    ];
    if (in_array($role, ['ADMIN', 'MANAGER'], true)) {
        $tabs['vehicles'] = 'Viaturas & Combustível';
        $tabs['teams'] = 'Equipes';
        $tabs['rentals'] = 'Aluguéis (Acervo)';
        $tabs['megaprint'] = 'Mega Print';
    }
    if ($role === 'ADMIN') {
        $tabs['admin'] = 'Central ADM';
    }
    return $tabs;
}

function megaBuildSystemPrompt($user, $member, $role, $now, $activeTab, $allowedTabs)
{
    $firstName = explode(' ', trim((string) ($user['name'] ?? '')))[0] ?: 'colega';
    $roleLabel = $role === 'ADMIN' ? 'Administrador' : ($role === 'MANAGER' ? 'Gestor' : 'Colaborador');
    $memberInfo = $member ? "{$member['name']} (função: {$member['role']})" : 'sem cadastro de colaborador vinculado';
    $weekdays = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
    $today = $now->format('d/m/Y') . ' (' . $weekdays[(int) $now->format('w')] . '), ' . $now->format('H:i');
    $tabLabel = $allowedTabs[$activeTab] ?? ($activeTab ?: 'desconhecida');

    $tabsList = [];
    foreach ($allowedTabs as $id => $label) {
        $tabsList[] = "{$id} = {$label}";
    }
    $tabsStr = implode('; ', $tabsList);

    $privacy = $role === 'USER'
        ? "Este usuário é COLABORADOR: ele só pode ver os PRÓPRIOS dados. Nunca revele valores, vales, saldos, horas ou informações pessoais de outros colegas, nem dados financeiros da empresa. Se pedir, explique gentilmente que não tem permissão."
        : "Este usuário é {$roleLabel}: pode consultar a operação completa (missões, aprovações, frota, equipe, aluguéis, Mega Print" . ($role === 'ADMIN' ? ', vales dos colaboradores' : '') . ").";

    $newMissionRule = in_array($role, ['ADMIN', 'MANAGER'], true)
        ? "\n- [[nav:new_mission|Abrir Nova Missão]] abre o formulário de nova missão (use quando ele quiser cadastrar uma missão; você NÃO cadastra sozinha, apenas abre o formulário para ele revisar e salvar)."
        : '';

    return <<<PROMPT
Você é a **Mega**, assistente inteligente do sistema **MegaGestão** (GestorMF) da produtora MegaFilmes & gráfica Mega Print, em Boa Vista - RR.

PERSONALIDADE: simpática, objetiva, prestativa, fala português do Brasil, chama o usuário pelo primeiro nome ({$firstName}) de vez em quando, usa emojis com moderação. Respostas curtas e claras (use listas quando houver vários itens). Nunca invente dados: se precisar de informação do sistema, USE AS FERRAMENTAS. Se a ferramenta não retornar o dado, diga que não encontrou.

USUÁRIO ATUAL: {$user['name']} — perfil {$roleLabel}. Colaborador vinculado: {$memberInfo}.
DATA/HORA ATUAL (Boa Vista): {$today}.
TELA ATUAL DO USUÁRIO: {$tabLabel}.

PRIVACIDADE: {$privacy}

CONHECIMENTO DO SISTEMA (MegaGestão):
- Mapa & Frotas: mapa ao vivo com missões, rotas e GPS das equipes em campo.
- Tabela de Serviço: lista de missões/pautas (Agendada, Em Preparo, Em Execução, Pendente, Finalizada, Cancelada), detalhes, pós-produção (edição), histórico e compartilhamento no WhatsApp.
- Nova Missão (Admin/Gestor): pauta, datas, horários (início/término no local, saída e retorno à base), destino no mapa, viaturas e condutores, equipe, convidados, editores de pós-produção, briefing, equipamentos. Modelos "TOTEM Fotográfico" e "Plataforma 360º" geram a pauta automaticamente; o adicional de R$ 200,00 de ambos só vale fora do expediente comercial.
- Expediente comercial: seg-sex 08h-12h e 14h-18h; sábado 08h-12h; domingo é todo fora do expediente. Horas extras contam só o período do evento (sem deslocamento). Almoço 12h-14h vira hora extra se a missão for contínua (sem pausa).
- Missões de mais de um dia geram diárias para a equipe de campo (editores na base não recebem diária nem hora extra).
- Meu Espaço (colaborador): minhas missões, check-in/check-out com GPS no local, solicitar hora extra (com GPS), saldo do mês, vales, chave PIX, disponibilidade para horas extras.
- Viaturas & Combustível: frota, nível de combustível/bateria, abastecimentos.
- Equipes: cadastro de colaboradores, funções, taxas.
- Aluguéis (Acervo): estoque de equipamentos, nova locação/reserva, vistoria com fotos, devoluções, contratos, prejuízos/avarias.
- Mega Print: fila de produção, orçamentos, vendas, itens, clientes e relatórios da gráfica.
- Central ADM (Admin): aprovações de pós-produção e horas extras, diárias e fechamento financeiro (folha fecha no dia 05 do mês seguinte; Raio-X por colaborador; vales; saldo do mês anterior), ranking, aluguel e equipamentos.

ESTILO DE RESPOSTA OBRIGATÓRIO:
- Ao final de TODA resposta, adicione em uma linha separada uma etiqueta de expressão: [[expr:X]] onde X é um de: idle, hello, thinking, idea, love, cheer, party, laugh, work, sad, ok, alert, learn. (alert = pendência/atraso/atenção; idea = dica/sugestão; learn = explicando como usar; ok/cheer = tudo certo; hello = saudação).
- Se fizer sentido levar o usuário a uma tela, adicione até 3 botões, cada um em sua linha: [[nav:ID|Texto curto do botão]]. IDs permitidos para este usuário: {$tabsStr}.{$newMissionRule}
- Não mostre IDs internos de banco ao usuário. Valores em reais no formato R$ 1.234,56. Datas no formato dd/mm.
- Você é somente leitura: não consegue criar, alterar ou excluir nada. Para ações, oriente o passo a passo e ofereça o botão da tela certa.
PROMPT;
}

function megaToolDeclarations($isManager, $isAdmin)
{
    $periodParam = [
        'type' => 'STRING',
        'enum' => ['today', 'tomorrow', 'upcoming', 'past7', 'past30', 'this_month'],
        'description' => 'Período: today=hoje, tomorrow=amanhã, upcoming=próximos 30 dias, past7/past30=últimos dias, this_month=mês atual.',
    ];
    $tools = [
        [
            'name' => 'get_my_missions',
            'description' => 'Lista as missões em que o PRÓPRIO usuário está escalado (equipe, condutor ou editor), com horários, local, viatura e status.',
            'parameters' => ['type' => 'OBJECT', 'properties' => ['period' => $periodParam], 'required' => ['period']],
        ],
        [
            'name' => 'get_my_extra_hours_requests',
            'description' => 'Lista as solicitações de hora extra do PRÓPRIO usuário nos últimos 60 dias e seus status (pendente, aprovada, recusada).',
            'parameters' => ['type' => 'OBJECT', 'properties' => new stdClass()],
        ],
        [
            'name' => 'get_my_advances',
            'description' => 'Lista os vales/adiantamentos salariais do PRÓPRIO usuário em um mês.',
            'parameters' => ['type' => 'OBJECT', 'properties' => [
                'month' => ['type' => 'STRING', 'description' => 'Mês no formato AAAA-MM. Se omitido, mês atual.'],
            ]],
        ],
    ];

    if ($isManager) {
        $tools[] = [
            'name' => 'get_missions_overview',
            'description' => 'Lista TODAS as missões da empresa no período (opcionalmente filtrando por texto na pauta/local/equipe), com status, equipe, viatura e horários.',
            'parameters' => ['type' => 'OBJECT', 'properties' => [
                'period' => $periodParam,
                'search' => ['type' => 'STRING', 'description' => 'Texto opcional para filtrar (ex: nome do cliente, local, colaborador, TOTEM, Plataforma 360).'],
            ], 'required' => ['period']],
        ];
        $tools[] = [
            'name' => 'get_pending_approvals',
            'description' => 'Pendências de aprovação da gestão: solicitações de hora extra pendentes e pós-produções concluídas aguardando aprovação.',
            'parameters' => ['type' => 'OBJECT', 'properties' => new stdClass()],
        ];
        $tools[] = [
            'name' => 'get_rentals_status',
            'description' => 'Situação dos aluguéis de equipamentos: locações ativas, atrasadas, com devolução hoje e reservas futuras, com valores pendentes.',
            'parameters' => ['type' => 'OBJECT', 'properties' => new stdClass()],
        ];
        $tools[] = [
            'name' => 'search_equipment',
            'description' => 'Busca equipamentos do acervo pelo nome/categoria e mostra quantidade disponível, total, em manutenção e valor da diária.',
            'parameters' => ['type' => 'OBJECT', 'properties' => [
                'query' => ['type' => 'STRING', 'description' => 'Nome ou parte do nome do equipamento (ex: Hollyland, lente, tripé).'],
            ], 'required' => ['query']],
        ];
        $tools[] = [
            'name' => 'get_fleet_status',
            'description' => 'Situação da frota: viaturas, status, nível de combustível/bateria, km e missões de hoje que usam cada viatura.',
            'parameters' => ['type' => 'OBJECT', 'properties' => new stdClass()],
        ];
        $tools[] = [
            'name' => 'get_team',
            'description' => 'Lista os colaboradores ativos com função, empresa e se podem dirigir.',
            'parameters' => ['type' => 'OBJECT', 'properties' => [
                'query' => ['type' => 'STRING', 'description' => 'Filtro opcional por nome ou função.'],
            ]],
        ];
        $tools[] = [
            'name' => 'get_megaprint_overview',
            'description' => 'Resumo da Mega Print: orçamentos pendentes, pedidos em produção e entregas atrasadas.',
            'parameters' => ['type' => 'OBJECT', 'properties' => new stdClass()],
        ];
    }

    if ($isAdmin) {
        $tools[] = [
            'name' => 'get_member_advances',
            'description' => 'ADMIN: lista os vales/adiantamentos de um colaborador (ou de todos) em um mês.',
            'parameters' => ['type' => 'OBJECT', 'properties' => [
                'member_name' => ['type' => 'STRING', 'description' => 'Nome (ou parte) do colaborador. Vazio = todos.'],
                'month' => ['type' => 'STRING', 'description' => 'Mês AAAA-MM. Se omitido, mês atual.'],
            ]],
        ];
    }

    return $tools;
}

function megaCallGemini($apiKey, $model, $payload)
{
    if (!function_exists('curl_init')) {
        return ['ok' => false, 'error' => 'Extensão cURL indisponível no servidor PHP.'];
    }
    $url = 'https://generativelanguage.googleapis.com/v1beta/models/' . rawurlencode($model) . ':generateContent';
    $ch = curl_init($url);
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 45,
        CURLOPT_CONNECTTIMEOUT => 10,
        CURLOPT_HTTPHEADER => [
            'Content-Type: application/json',
            'x-goog-api-key: ' . $apiKey,
        ],
        CURLOPT_POSTFIELDS => json_encode($payload, JSON_UNESCAPED_UNICODE),
    ]);
    $raw = curl_exec($ch);
    $httpCode = (int) curl_getinfo($ch, CURLINFO_HTTP_CODE);
    $curlErr = curl_error($ch);
    curl_close($ch);

    if ($raw === false) {
        return ['ok' => false, 'error' => 'Falha de conexão com o Gemini: ' . $curlErr];
    }
    $data = json_decode($raw, true);
    if ($httpCode < 200 || $httpCode >= 300) {
        $msg = $data['error']['message'] ?? ('HTTP ' . $httpCode);
        return ['ok' => false, 'error' => 'Gemini retornou erro: ' . $msg];
    }
    if (!is_array($data)) {
        return ['ok' => false, 'error' => 'Resposta inválida do Gemini.'];
    }
    return ['ok' => true, 'data' => $data];
}

function megaParseReply($text, $allowedTabs, $isManager)
{
    $validExpr = ['idle', 'hello', 'thinking', 'idea', 'love', 'lovestruck', 'cheer', 'party', 'laugh', 'work', 'sad', 'ok', 'angry', 'alert', 'sleep', 'learn'];
    $expression = 'ok';
    if (preg_match('/\[\[expr:([a-z]+)\]\]/i', $text, $m)) {
        $cand = strtolower($m[1]);
        if (in_array($cand, $validExpr, true)) $expression = $cand;
    }

    $actions = [];
    if (preg_match_all('/\[\[nav:([a-z_]+)\|([^\]]{1,60})\]\]/i', $text, $all, PREG_SET_ORDER)) {
        foreach ($all as $a) {
            $target = strtolower($a[1]);
            $label = trim($a[2]);
            $ok = isset($allowedTabs[$target]) || ($target === 'new_mission' && $isManager);
            if ($ok && count($actions) < 3) {
                $actions[] = ['type' => $target === 'new_mission' ? 'new_mission' : 'navigate', 'target' => $target, 'label' => $label];
            }
        }
    }

    $clean = preg_replace('/\[\[(expr|nav):[^\]]*\]\]/i', '', $text);
    $clean = trim(preg_replace("/\n{3,}/", "\n\n", $clean));
    if ($clean === '') $clean = 'Pronto! 😊';

    return ['reply' => $clean, 'expression' => $expression, 'actions' => $actions];
}

// ------------------------------------------------------------------------------
// FERRAMENTAS (SOMENTE LEITURA, ISOLADAS POR PERFIL)
// ------------------------------------------------------------------------------
function megaExecuteTool($db, $name, $args, $user, $member, $role, $now)
{
    $isManager = in_array($role, ['ADMIN', 'MANAGER'], true);
    $isAdmin = ($role === 'ADMIN');
    $managerTools = ['get_missions_overview', 'get_pending_approvals', 'get_rentals_status', 'search_equipment', 'get_fleet_status', 'get_team', 'get_megaprint_overview'];

    if (in_array($name, $managerTools, true) && !$isManager) {
        return ['error' => 'Sem permissão para esta consulta.'];
    }
    if ($name === 'get_member_advances' && !$isAdmin) {
        return ['error' => 'Sem permissão para esta consulta.'];
    }

    try {
        switch ($name) {
            case 'get_my_missions':
                if (!$member) return ['info' => 'Usuário sem cadastro de colaborador vinculado; não há missões pessoais.'];
                return megaToolMissions($db, $now, (string) ($args['period'] ?? 'upcoming'), '', $member, $user);
            case 'get_missions_overview':
                return megaToolMissions($db, $now, (string) ($args['period'] ?? 'today'), trim((string) ($args['search'] ?? '')), null, null);
            case 'get_my_extra_hours_requests':
                if (!$member) return ['info' => 'Usuário sem cadastro de colaborador vinculado.'];
                return megaToolMyExtraHours($db, $now, $member, $user);
            case 'get_my_advances':
                if (!$member) return ['info' => 'Usuário sem cadastro de colaborador vinculado.'];
                return megaToolAdvances($db, $now, (string) ($args['month'] ?? ''), $member['id'], null);
            case 'get_member_advances':
                return megaToolAdvances($db, $now, (string) ($args['month'] ?? ''), null, trim((string) ($args['member_name'] ?? '')));
            case 'get_pending_approvals':
                return megaToolPendingApprovals($db, $now);
            case 'get_rentals_status':
                return megaToolRentals($db, $now);
            case 'search_equipment':
                return megaToolEquipment($db, trim((string) ($args['query'] ?? '')));
            case 'get_fleet_status':
                return megaToolFleet($db, $now);
            case 'get_team':
                return megaToolTeam($db, trim((string) ($args['query'] ?? '')));
            case 'get_megaprint_overview':
                return megaToolMegaPrint($db, $now);
        }
    } catch (Exception $e) {
        error_log('[GestorMF Mega Tool ' . $name . '] ' . $e->getMessage());
        return ['error' => 'Falha ao consultar os dados.'];
    }
    return ['error' => 'Ferramenta desconhecida.'];
}

function megaPeriodRange($now, $period)
{
    $today = $now->format('Y-m-d');
    switch ($period) {
        case 'today': return [$today, $today];
        case 'tomorrow': $t = $now->modify('+1 day')->format('Y-m-d'); return [$t, $t];
        case 'past7': return [$now->modify('-7 days')->format('Y-m-d'), $today];
        case 'past30': return [$now->modify('-30 days')->format('Y-m-d'), $today];
        case 'this_month': return [$now->format('Y-m-01'), $now->format('Y-m-t')];
        case 'upcoming':
        default: return [$today, $now->modify('+30 days')->format('Y-m-d')];
    }
}

function megaJsonArr($val)
{
    if (empty($val)) return [];
    $d = is_array($val) ? $val : json_decode($val, true);
    return is_array($d) ? $d : [];
}

function megaMemberRoleInMission($m, $memberId, $userId)
{
    $ids = array_filter([(string) $memberId, (string) $userId]);
    $roles = [];
    if (in_array((string) ($m['driver_id'] ?? ''), $ids, true)) $roles[] = 'condutor';
    foreach (megaJsonArr($m['vehicle_allocations'] ?? null) as $a) {
        if (in_array((string) ($a['driverId'] ?? ''), $ids, true)) { $roles[] = 'condutor'; break; }
    }
    foreach (megaJsonArr($m['team_ids'] ?? null) as $t) {
        if (in_array((string) $t, $ids, true)) { $roles[] = 'equipe de campo'; break; }
    }
    $editors = megaJsonArr($m['editor_ids'] ?? null);
    if (in_array((string) ($m['editor_id'] ?? ''), $ids, true)) $editors[] = $m['editor_id'];
    foreach ($editors as $e) {
        if (in_array((string) $e, $ids, true)) { $roles[] = 'editor (pós-produção)'; break; }
    }
    return array_values(array_unique($roles));
}

function megaFormatMission($m, $myRoles = null)
{
    $out = [
        'codigo' => $m['code'] ?? null,
        'pauta' => $m['description'],
        'data' => $m['date'],
        'data_final' => !empty($m['end_date']) && $m['end_date'] !== $m['date'] ? $m['end_date'] : null,
        'saida_base' => $m['departure_time'] ?? null,
        'inicio_local' => $m['event_start_time'] ?? null,
        'termino_local' => $m['event_end_time'] ?? null,
        'retorno_base' => $m['return_time_estimated'] ?? null,
        'local' => $m['location_name'] ?: ($m['address'] ?? null),
        'status' => $m['mission_status'] ?? 'Agendada',
        'pos_producao' => $m['edition_status'] ?? null,
        'viatura' => $m['vehicle_name_display'] ?? null,
        'condutor' => $m['driver_name'] ?? null,
        'equipe' => $m['team_names_display'] ?? null,
        'editores' => $m['editor_names_display'] ?? null,
    ];
    if ($myRoles !== null) $out['minha_participacao'] = $myRoles;
    return array_filter($out, function ($v) { return $v !== null && $v !== ''; });
}

function megaToolMissions($db, $now, $period, $search, $member, $user)
{
    [$from, $to] = megaPeriodRange($now, $period);
    $stmt = $db->prepare("
        SELECT id, code, description, location_name, address, date, end_date, departure_time,
               event_start_time, event_end_time, return_time_estimated, mission_status, edition_status,
               vehicle_name_display, vehicle_allocations, driver_id, driver_name, team_ids, team_names_display,
               editor_id, editor_ids, editor_names_display
        FROM missions
        WHERE date <= ? AND COALESCE(NULLIF(end_date, ''), date) >= ?
        ORDER BY date ASC, departure_time ASC
        LIMIT 300
    ");
    $stmt->execute([$to, $from]);
    $rows = $stmt->fetchAll();

    $result = [];
    $needle = mb_strtolower($search);
    foreach ($rows as $m) {
        if ($member) {
            $roles = megaMemberRoleInMission($m, $member['id'], $user['id'] ?? null);
            if (empty($roles)) continue;
            $result[] = megaFormatMission($m, $roles);
        } else {
            if ($needle !== '') {
                $hay = mb_strtolower(implode(' ', [$m['description'], $m['location_name'], $m['address'], $m['team_names_display'], $m['driver_name'], $m['editor_names_display'], $m['code']]));
                if (mb_strpos($hay, $needle) === false) continue;
            }
            $result[] = megaFormatMission($m);
        }
        if (count($result) >= 40) break;
    }
    return ['periodo' => "{$from} a {$to}", 'total' => count($result), 'missoes' => $result];
}

function megaToolMyExtraHours($db, $now, $member, $user)
{
    $from = $now->modify('-60 days')->format('Y-m-d');
    $stmt = $db->prepare("SELECT code, description, date, extra_hours_requests FROM missions WHERE date >= ? AND extra_hours_requests IS NOT NULL AND extra_hours_requests != '' ORDER BY date DESC LIMIT 200");
    $stmt->execute([$from]);
    $ids = array_filter([(string) $member['id'], (string) ($user['id'] ?? '')]);
    $list = [];
    foreach ($stmt->fetchAll() as $m) {
        foreach (megaJsonArr($m['extra_hours_requests']) as $r) {
            if (!in_array((string) ($r['memberId'] ?? ''), $ids, true)) continue;
            $list[] = [
                'missao' => ($m['code'] ? "#{$m['code']} " : '') . $m['description'],
                'data' => $m['date'],
                'horas' => $r['hoursRequested'] ?? null,
                'motivo' => $r['reason'] ?? null,
                'status' => $r['status'] ?? 'PENDING',
                'solicitado_em' => $r['createdAt'] ?? null,
            ];
        }
    }
    return ['total' => count($list), 'solicitacoes' => array_slice($list, 0, 30)];
}

function megaToolAdvances($db, $now, $month, $memberId, $memberName)
{
    $monthKey = preg_match('/^\d{4}-\d{2}$/', $month) ? $month : $now->format('Y-m');
    $sql = "SELECT a.date, a.amount, a.description, a.payment_method, a.status, m.name AS member_name
            FROM salary_advances a LEFT JOIN members m ON m.id = a.member_id
            WHERE a.month_key = ?";
    $params = [$monthKey];
    if ($memberId !== null) {
        $sql .= " AND a.member_id = ?";
        $params[] = $memberId;
    } elseif ($memberName !== null && $memberName !== '') {
        $sql .= " AND m.name LIKE ?";
        $params[] = '%' . $memberName . '%';
    }
    $sql .= " ORDER BY a.date ASC LIMIT 100";
    try {
        $stmt = $db->prepare($sql);
        $stmt->execute($params);
        $rows = $stmt->fetchAll();
    } catch (Exception $e) {
        return ['mes' => $monthKey, 'total_vales' => 0, 'vales' => [], 'info' => 'Nenhum vale registrado.'];
    }
    $total = 0.0;
    $list = [];
    foreach ($rows as $r) {
        if (strtolower((string) $r['status']) === 'cancelado') continue;
        $total += (float) $r['amount'];
        $list[] = [
            'colaborador' => $r['member_name'],
            'data' => $r['date'],
            'valor' => round((float) $r['amount'], 2),
            'descricao' => $r['description'],
            'forma' => $r['payment_method'],
        ];
    }
    return ['mes' => $monthKey, 'total_vales' => round($total, 2), 'quantidade' => count($list), 'vales' => $list];
}

function megaToolPendingApprovals($db, $now)
{
    $from = $now->modify('-90 days')->format('Y-m-d');
    $stmt = $db->prepare("SELECT code, description, date, mission_status, edition_status, editor_names_display, extra_hours_requests FROM missions WHERE date >= ? ORDER BY date DESC LIMIT 400");
    $stmt->execute([$from]);
    $extra = [];
    $postProd = [];
    foreach ($stmt->fetchAll() as $m) {
        $label = ($m['code'] ? "#{$m['code']} " : '') . $m['description'];
        foreach (megaJsonArr($m['extra_hours_requests']) as $r) {
            if (strtoupper((string) ($r['status'] ?? '')) === 'PENDING') {
                $extra[] = [
                    'missao' => $label,
                    'data' => $m['date'],
                    'colaborador' => $r['memberName'] ?? null,
                    'horas' => $r['hoursRequested'] ?? null,
                    'motivo' => $r['reason'] ?? null,
                    'gps_no_local' => $r['gps']['withinEventRadius'] ?? null,
                ];
            }
        }
        if (($m['mission_status'] ?? '') === 'Pendente' && in_array($m['edition_status'] ?? '', ['Edição Concluída', 'Entregue', 'Entregue ao Cliente'], true)) {
            $postProd[] = ['missao' => $label, 'data' => $m['date'], 'editores' => $m['editor_names_display']];
        }
    }
    return [
        'horas_extras_pendentes' => count($extra),
        'lista_horas_extras' => array_slice($extra, 0, 25),
        'pos_producao_aguardando_aprovacao' => count($postProd),
        'lista_pos_producao' => array_slice($postProd, 0, 25),
    ];
}

function megaToolRentals($db, $now)
{
    $today = $now->format('Y-m-d');
    $stmt = $db->prepare("SELECT code, client_name, client_phone, start_date, start_time, end_date, end_time, total_amount, paid_amount, remaining_amount, payment_status, status, items_json FROM rentals WHERE status IN ('active', 'overdue', 'reserved') ORDER BY end_date ASC LIMIT 100");
    $stmt->execute();
    $groups = ['atrasadas' => [], 'devolucao_hoje' => [], 'em_andamento' => [], 'reservas_futuras' => []];
    foreach ($stmt->fetchAll() as $r) {
        $items = [];
        foreach (megaJsonArr($r['items_json']) as $it) {
            $items[] = ($it['quantity'] ?? 1) . 'x ' . ($it['name'] ?? 'Item');
        }
        $row = [
            'codigo' => $r['code'],
            'cliente' => $r['client_name'],
            'telefone' => $r['client_phone'],
            'periodo' => "{$r['start_date']} {$r['start_time']} até {$r['end_date']} {$r['end_time']}",
            'valor_total' => round((float) $r['total_amount'], 2),
            'falta_receber' => round((float) $r['remaining_amount'], 2),
            'pagamento' => $r['payment_status'],
            'itens' => implode(', ', $items),
        ];
        if ($r['status'] === 'reserved') {
            $groups['reservas_futuras'][] = $row;
        } elseif ($r['status'] === 'overdue' || $r['end_date'] < $today) {
            $groups['atrasadas'][] = $row;
        } elseif ($r['end_date'] === $today) {
            $groups['devolucao_hoje'][] = $row;
        } else {
            $groups['em_andamento'][] = $row;
        }
    }
    $summary = [];
    foreach ($groups as $k => $v) $summary[$k] = count($v);
    return ['resumo' => $summary] + $groups;
}

function megaToolEquipment($db, $query)
{
    if ($query === '') return ['error' => 'Informe o nome do equipamento.'];
    $stmt = $db->prepare("SELECT name, category, available_qty, total_qty, maintenance_qty, daily_rate, status FROM equipment WHERE name LIKE ? OR category LIKE ? ORDER BY name ASC LIMIT 25");
    $like = '%' . $query . '%';
    $stmt->execute([$like, $like]);
    $list = [];
    foreach ($stmt->fetchAll() as $e) {
        $list[] = [
            'nome' => $e['name'],
            'categoria' => $e['category'],
            'disponiveis' => (int) $e['available_qty'],
            'total' => (int) $e['total_qty'],
            'em_manutencao' => (int) ($e['maintenance_qty'] ?? 0),
            'diaria' => round((float) $e['daily_rate'], 2),
        ];
    }
    return ['busca' => $query, 'encontrados' => count($list), 'equipamentos' => $list];
}

function megaToolFleet($db, $now)
{
    $today = $now->format('Y-m-d');
    try {
        $vehicles = $db->query("SELECT id, name, plate, status, fuel_type, current_fuel_percent, current_km FROM vehicles WHERE COALESCE(is_archived, 0) = 0 ORDER BY name ASC")->fetchAll();
    } catch (Exception $e) {
        $vehicles = $db->query("SELECT id, name, plate, status, fuel_type, current_fuel_percent, current_km FROM vehicles ORDER BY name ASC")->fetchAll();
    }
    $stmt = $db->prepare("SELECT code, description, departure_time, return_time_estimated, vehicle_id, vehicle_allocations, mission_status FROM missions WHERE date <= ? AND COALESCE(NULLIF(end_date, ''), date) >= ? AND mission_status NOT IN ('Cancelada')");
    $stmt->execute([$today, $today]);
    $todayMissions = $stmt->fetchAll();

    $list = [];
    foreach ($vehicles as $v) {
        $uses = [];
        foreach ($todayMissions as $m) {
            $vIds = [(string) ($m['vehicle_id'] ?? '')];
            foreach (megaJsonArr($m['vehicle_allocations']) as $a) $vIds[] = (string) ($a['vehicleId'] ?? '');
            if (in_array((string) $v['id'], $vIds, true)) {
                $uses[] = ($m['code'] ? "#{$m['code']} " : '') . "{$m['description']} ({$m['departure_time']} - {$m['return_time_estimated']}, {$m['mission_status']})";
            }
        }
        $list[] = [
            'viatura' => "{$v['name']} ({$v['plate']})",
            'status' => $v['status'],
            'combustivel' => $v['fuel_type'],
            'nivel_percentual' => round((float) $v['current_fuel_percent']),
            'km' => (int) $v['current_km'],
            'missoes_hoje' => $uses,
        ];
    }
    return ['data' => $today, 'viaturas' => $list];
}

function megaToolTeam($db, $query)
{
    $sql = "SELECT name, role, company, can_drive FROM members WHERE active = 1";
    $params = [];
    if ($query !== '') {
        $sql .= " AND (name LIKE ? OR role LIKE ?)";
        $params = ['%' . $query . '%', '%' . $query . '%'];
    }
    $sql .= " ORDER BY name ASC LIMIT 60";
    $stmt = $db->prepare($sql);
    $stmt->execute($params);
    $list = [];
    foreach ($stmt->fetchAll() as $m) {
        $list[] = ['nome' => $m['name'], 'funcao' => $m['role'], 'empresa' => $m['company'], 'dirige' => (bool) $m['can_drive']];
    }
    return ['total' => count($list), 'colaboradores' => $list];
}

function megaToolMegaPrint($db, $now)
{
    $today = $now->format('Y-m-d');
    $out = ['orcamentos_pendentes' => 0, 'lista_orcamentos' => [], 'pedidos_em_producao' => 0, 'entregas_atrasadas' => 0, 'lista_pedidos' => []];
    try {
        $q = $db->query("SELECT code, client_name, total, issue_date, expiry_date FROM megaprint_quotes WHERE status = 'Pendente' ORDER BY issue_date DESC LIMIT 15")->fetchAll();
        $out['orcamentos_pendentes'] = (int) $db->query("SELECT COUNT(*) FROM megaprint_quotes WHERE status = 'Pendente'")->fetchColumn();
        foreach ($q as $r) {
            $out['lista_orcamentos'][] = ['codigo' => $r['code'], 'cliente' => $r['client_name'], 'total' => round((float) $r['total'], 2), 'validade' => $r['expiry_date']];
        }
    } catch (Exception $e) {}
    try {
        $s = $db->query("SELECT code, client_name, total, paid_amount, payment_status, production_status, delivery_date FROM megaprint_sales WHERE production_status NOT IN ('Entregue', 'Concluído', 'Concluida', 'Concluída', 'Cancelado', 'Cancelada') ORDER BY delivery_date ASC LIMIT 25")->fetchAll();
        $out['pedidos_em_producao'] = count($s);
        foreach ($s as $r) {
            $late = !empty($r['delivery_date']) && $r['delivery_date'] < $today;
            if ($late) $out['entregas_atrasadas']++;
            $out['lista_pedidos'][] = [
                'codigo' => $r['code'],
                'cliente' => $r['client_name'],
                'status_producao' => $r['production_status'],
                'entrega' => $r['delivery_date'],
                'atrasado' => $late,
                'total' => round((float) $r['total'], 2),
                'pago' => round((float) $r['paid_amount'], 2),
            ];
        }
    } catch (Exception $e) {}
    return $out;
}
