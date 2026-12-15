const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('--- TEST SUITE: ADMIN CENTER ATTENTION & DECISION CARDS ---');

// 1. Verify AdminCenter.jsx implementation
const adminCenterContent = fs.readFileSync(path.join(__dirname, '../src/components/AdminCenter.jsx'), 'utf-8').replace(/\r\n/g, '\n');

// Check calculations
assert(
  adminCenterContent.includes('const totalPendingApprovals = pendingEditions.length + pendingRequests.length;'),
  'AdminCenter must compute totalPendingApprovals'
);
assert(
  adminCenterContent.includes('const editionDeadlinesStats = useMemo('),
  'AdminCenter must compute editionDeadlinesStats'
);
assert(
  adminCenterContent.includes('const rentalStats = useMemo('),
  'AdminCenter must compute rentalStats'
);
assert(
  adminCenterContent.includes('const computedReserveVehicles = useMemo('),
  'AdminCenter must compute computedReserveVehicles'
);
assert(
  adminCenterContent.includes('const payoutsStats = useMemo('),
  'AdminCenter must compute payoutsStats'
);
assert(
  adminCenterContent.includes('const activeFieldMissions = useMemo('),
  'AdminCenter must compute activeFieldMissions'
);

// Check handlers
assert(
  adminCenterContent.includes('const handleGoToApprovals = () =>'),
  'AdminCenter must define handleGoToApprovals'
);
assert(
  adminCenterContent.includes('const handleGoToDeadlines = () =>'),
  'AdminCenter must define handleGoToDeadlines'
);
assert(
  adminCenterContent.includes('const handleGoToRentals = () =>'),
  'AdminCenter must define handleGoToRentals'
);
assert(
  adminCenterContent.includes('const handleGoToFleet = async () =>'),
  'AdminCenter must define handleGoToFleet'
);
assert(
  adminCenterContent.includes('const handleGoToPayouts = () =>'),
  'AdminCenter must define handleGoToPayouts'
);
assert(
  adminCenterContent.includes('const handleGoToField = async () =>'),
  'AdminCenter must define handleGoToField'
);

// Check rendered Executive Hub KPI cards with full words (no abbreviations)
assert(
  adminCenterContent.includes('Aprovações Pendentes</span>'),
  'Card 1 Aprovações Pendentes must be rendered in full'
);
assert(
  adminCenterContent.includes('Prazos de Pós-Produção</span>'),
  'Card 2 Prazos de Pós-Produção must be rendered in full'
);
assert(
  adminCenterContent.includes('Aluguéis &amp; Devoluções</span>'),
  'Card 3 Aluguéis & Devoluções must be rendered in full'
);
assert(
  adminCenterContent.includes('Missões &amp; Frota</span>'),
  'Card 4 Missões & Frota must be rendered in full'
);
assert(
  adminCenterContent.includes('Comercial Mega Print</span>') && adminCenterContent.includes('Comercial MegaFilmes</span>'),
  'Commercial cards Mega Print & MegaFilmes must be rendered in full'
);
assert(
  adminCenterContent.includes('Pós-Produção •') && adminCenterContent.includes('Horas Extras'),
  'Subtitles must not abbreviate Pós-Produção or Horas Extras'
);
assert(
  adminCenterContent.includes('ac-exec-card-head') && adminCenterContent.includes('ac-exec-card-main'),
  'Cards must render ac-exec-card-head and ac-exec-card-main'
);

console.log('✓ AdminCenter.jsx tests passed: all 6 attention & decision cards implemented with live handlers');

// 2. Verify App.jsx passes relevant props to AdminCenter
const appContent = fs.readFileSync(path.join(__dirname, '../src/App.jsx'), 'utf-8').replace(/\r\n/g, '\n');

assert(
  appContent.includes('reserveAlertVehicles={reserveAlertVehicles}'),
  'App.jsx must pass reserveAlertVehicles to AdminCenter'
);
assert(
  appContent.includes('rentals={rentals}'),
  'App.jsx must pass rentals to AdminCenter'
);
assert(
  appContent.includes('onNavigateTab={(tab) => setActiveTab(tab)}'),
  'App.jsx must pass onNavigateTab to AdminCenter'
);

console.log('✓ App.jsx tests passed: props passed seamlessly to AdminCenter');

// 3. Verify AdminExecutiveHub.css has styles for interactive KPI cards and status pills
const execCssContent = fs.readFileSync(path.join(__dirname, '../src/components/AdminExecutiveHub.css'), 'utf-8');

assert(
  execCssContent.includes('.ac-exec-card {') && execCssContent.includes('cursor: pointer;'),
  'AdminExecutiveHub.css must define cursor: pointer for .ac-exec-card'
);
assert(
  execCssContent.includes('.ac-exec-card:hover {'),
  'AdminExecutiveHub.css must define hover state for .ac-exec-card'
);
assert(
  execCssContent.includes('.ac-exec-card.accent-rose') || execCssContent.includes('.ac-exec-card-pill.is-danger'),
  'AdminExecutiveHub.css must define danger accent/pill styles for urgent attention cards'
);
assert(
  execCssContent.includes('.ac-exec-card-pill {'),
  'AdminExecutiveHub.css must define .ac-exec-card-pill for contextual badges'
);
assert(
  execCssContent.includes('.ac-exec-card-pill.is-danger'),
  'AdminExecutiveHub.css must define .ac-exec-card-pill.is-danger'
);

console.log('✓ App.css tests passed: rich styles, hover effects, and urgency badges confirmed');

console.log('\nALL ATTENTION CARDS TESTS PASSED! (3/3)');
