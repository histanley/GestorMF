const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('--- TEST: MegaPrint Warehouse Search/Modal Lock & Quick Sale ---');

const warehousePath = path.join(__dirname, '../src/components/MegaPrintWarehouseSection.jsx');
const quickSalePath = path.join(__dirname, '../src/components/MegaPrintQuickSaleModal.jsx');
const greetingPath = path.join(__dirname, '../src/components/SmartHeaderGreeting.jsx');
const managerPath = path.join(__dirname, '../src/components/MegaPrintManager.jsx');
const appPath = path.join(__dirname, '../src/App.jsx');
const apiJsPath = path.join(__dirname, '../src/utils/api.js');
const megaprintPhpPath = path.join(__dirname, '../public/api/megaprint.php');

const warehouseSrc = fs.readFileSync(warehousePath, 'utf8');
const quickSaleSrc = fs.readFileSync(quickSalePath, 'utf8');
const greetingSrc = fs.readFileSync(greetingPath, 'utf8');
const managerSrc = fs.readFileSync(managerPath, 'utf8');
const appSrc = fs.readFileSync(appPath, 'utf8');
const apiJsSrc = fs.readFileSync(apiJsPath, 'utf8');
const megaprintPhpSrc = fs.readFileSync(megaprintPhpPath, 'utf8');

// 1. Warehouse modal must NOT close when clicking outside (overlay)
assert(
  !warehouseSrc.includes('className="mp-modal-overlay" onClick='),
  'Warehouse modal overlays must not close on outside click'
);
assert(
  warehouseSrc.includes('className="mp-btn-close" onClick={() => setIsStockModalOpen(false)}'),
  'Warehouse stock modal must close via X button'
);
console.log('✓ 1. Warehouse modals close only via X/Cancelar (never on outside click).');

// 2. Warehouse modal must have live search field auto-filtering linked catalog products
assert(
  warehouseSrc.includes('catalogLinkSearch') &&
  warehouseSrc.includes('filteredLinkCatalogItems') &&
  warehouseSrc.includes('mp-wh-catalog-search-input'),
  'Warehouse modal must provide a live search input that auto-loads matching catalog items'
);
console.log('✓ 2. Warehouse modal live catalog search & auto-load verified.');

// 3. Quick Sale modal must exist, avoid outside-click close, and call apiCreateDirectSale
assert(
  !quickSaleSrc.includes('className="mp-modal-overlay" onClick='),
  'Quick Sale modal overlay must not close on outside click'
);
assert(
  quickSaleSrc.includes('apiCreateDirectSale') &&
  quickSaleSrc.includes('clientDocument') &&
  quickSaleSrc.includes('clientEmail') &&
  quickSaleSrc.includes('clientAddress') &&
  quickSaleSrc.includes('clientNotes') &&
  quickSaleSrc.includes('formatCpfCnpj') &&
  quickSaleSrc.includes('client_document:') &&
  quickSaleSrc.includes('client_email:') &&
  quickSaleSrc.includes('client_address:') &&
  quickSaleSrc.includes('client_notes:'),
  'Quick Sale modal must submit full client fields via apiCreateDirectSale'
);
assert(
  apiJsSrc.includes('export async function apiCreateDirectSale(') &&
  apiJsSrc.includes('action=save_direct_sale'),
  'api.js must export apiCreateDirectSale calling save_direct_sale'
);
console.log('✓ 3. MegaPrintQuickSaleModal (full client fields) and apiCreateDirectSale verified.');

// 4. Welcome bar Quick Sale button strictly gated to Mega Print collaborators
assert(
  greetingSrc.includes("isMegaPrintOnly && typeof onOpenQuickSale === 'function'") &&
  greetingSrc.includes('quick-sale-mode') &&
  greetingSrc.includes('Venda Rápida'),
  'SmartHeaderGreeting must render Venda Rápida strictly for Mega Print collaborators'
);
assert(
  appSrc.includes('onOpenQuickSale={isMegaPrintOnlyUser ? handleOpenQuickSale : null}') &&
  appSrc.includes('<MegaPrintQuickSaleModal'),
  'App.jsx must pass onOpenQuickSale only for isMegaPrintOnlyUser to SmartHeaderGreeting and mount MegaPrintQuickSaleModal'
);
console.log('✓ 4. Welcome bar Quick Sale button restricted strictly to Mega Print collaborators.');

// 5. Central Comercial (Mega Print) integration + direct sale label
assert(
  managerSrc.includes('mp-btn-quick-sale') &&
  managerSrc.includes('is-direct-sale'),
  'MegaPrintManager must expose Quick Sale action and badge for direct sales'
);

// 6. Backend save_direct_sale endpoint with stock debit, client details migration, and NULL quote_id
assert(
  megaprintPhpSrc.includes("if ($method === 'POST' && $action === 'save_direct_sale')") &&
  megaprintPhpSrc.includes('schema_megaprint_v9_sale_client_details') &&
  megaprintPhpSrc.includes('function debitMegaPrintStockForSale(') &&
  megaprintPhpSrc.includes('quote_id, client_id') &&
  megaprintPhpSrc.includes('NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL'),
  'megaprint.php must implement save_direct_sale with stock debit, client details schema, and quote_id = NULL'
);
console.log('✓ 5. Backend save_direct_sale and Central Comercial integration verified.');

console.log('\n🎉 ALL WAREHOUSE & QUICK SALE TESTS PASSED!');
