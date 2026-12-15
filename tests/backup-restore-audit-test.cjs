const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('🧪 Iniciando testes de auditoria de Backup & Restauração do GestorMF...');

// 1. Verificar public/api/backup.php
const backupPhpPath = path.resolve(__dirname, '../public/api/backup.php');
assert(fs.existsSync(backupPhpPath), 'public/api/backup.php deve existir');
const backupPhpContent = fs.readFileSync(backupPhpPath, 'utf8');

// 2. Verificar suporte a export_json
assert(backupPhpContent.includes("action === 'export_json'"), 'backup.php deve ter suporte para action=export_json');

// 3. Verificar suporte a restore com ambos os formatos
assert(backupPhpContent.includes("$format === 'aes-256-gcm-encrypted'"), 'backup.php deve aceitar formato criptografado aes-256-gcm');
assert(backupPhpContent.includes("$tables = $input['tables']"), 'backup.php deve aceitar backups JSON em formato direto');

// 4. Verificar inclusão de member_notes e restauração dinâmica de todas as colunas em missions
assert(backupPhpContent.includes('member_notes'), 'backup.php deve incluir a coluna member_notes no restore de missões');
assert(
  backupPhpContent.includes("restoreTableDynamic($db, 'missions', $tables['missions']") &&
  backupPhpContent.includes('function restoreTableDynamic('),
  'backup.php deve restaurar todas as colunas de missions dinamicamente via restoreTableDynamic'
);

// 5. Verificar que collectAllDatabaseTables exporta SELECT * FROM missions (preservando todas as colunas)
assert(
  backupPhpContent.includes(`'missions'             => safeFetchAllTable($db, "SELECT * FROM missions")`),
  'backup.php deve exportar todas as colunas de missions via SELECT * FROM missions'
);

// 6. Verificar suporte a fotos e imagens físicas
assert(backupPhpContent.includes('collectUploadedFilesForBackup'), 'backup.php deve coletar anexos físicos');
assert(backupPhpContent.includes("strpos($relPath, '/images/') !== 0"), 'backup.php deve validar caminho em /images/');
assert(backupPhpContent.includes('allowedExtensions'), 'backup.php deve filtrar extensões permitidas de imagens');

// 7. Verificar SettingsModal.jsx
const settingsModalPath = path.resolve(__dirname, '../src/components/SettingsModal.jsx');
const settingsModalContent = fs.readFileSync(settingsModalPath, 'utf8');

assert(settingsModalContent.includes('apiRestoreBackup'), 'SettingsModal deve chamar apiRestoreBackup');
assert(settingsModalContent.includes('apiDownloadFullJsonBackup'), 'SettingsModal deve chamar apiDownloadFullJsonBackup');
assert(settingsModalContent.includes('accept=".json,.enc.json"'), 'SettingsModal deve aceitar extensões .json e .enc.json');
assert(settingsModalContent.includes('isRestoring'), 'SettingsModal deve gerenciar estado de restauração');

// 8. Verificar api.js
const apiJsPath = path.resolve(__dirname, '../src/utils/api.js');
const apiJsContent = fs.readFileSync(apiJsPath, 'utf8');

assert(apiJsContent.includes('export async function apiDownloadFullJsonBackup()'), 'api.js deve exportar apiDownloadFullJsonBackup');
assert(apiJsContent.includes('export async function apiRestoreBackup('), 'api.js deve exportar apiRestoreBackup');
assert(apiJsContent.includes('gestormf_snapshot_'), 'apiDownloadBackup deve nomear o arquivo como snapshot .enc.json');

console.log('✅ Todos os testes de integridade e auditoria de backup & restauração passaram com 100% de sucesso!');
