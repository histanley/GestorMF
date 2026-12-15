const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('🧪 Iniciando testes de filtros da Central de Notificações...');

const notifJsx = fs.readFileSync(path.join(__dirname, '..', 'src', 'components', 'NotificationsCenter.jsx'), 'utf8');
const appCss = fs.readFileSync(path.join(__dirname, '..', 'src', 'App.css'), 'utf8');

// 1. Abas e referências em NotificationsCenter.jsx
assert(notifJsx.includes('handleTabsWheel'), 'NotificationsCenter deve ter handleTabsWheel para rolagem com a rodinha do mouse');
assert(notifJsx.includes('segmentedBarRef'), 'NotificationsCenter deve ter segmentedBarRef');
assert(notifJsx.includes("id: 'mission'"), 'Filtro de missões deve estar presente');
assert(notifJsx.includes("id: 'messages'"), 'Filtro de avisos/mensagens deve estar presente');
assert(notifJsx.includes("id: 'fuel'"), 'Filtro de frota/combustível deve estar presente');
assert(notifJsx.includes("id: 'rental'"), 'Filtro de aluguéis deve estar presente');

// 2. CSS em App.css
assert(appCss.includes('.notif-modern-tabs'), 'App.css deve estilizar .notif-modern-tabs');
assert(appCss.includes('.notif-modern-tabs::-webkit-scrollbar'), 'App.css deve conter scrollbar estilizada para a barra de abas');
assert(appCss.includes('width: 448px;'), 'Painel moderno de notificações deve ter largura adequada');

console.log('✅ TODOS OS TESTES DOS FILTROS DA CENTRAL DE NOTIFICAÇÕES PASSARAM COM SUCESSO!');
