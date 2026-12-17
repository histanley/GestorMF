const assert = require('assert');
const fs = require('fs');
const path = require('path');

async function run() {
  console.log('====================================================');
  console.log(' TESTE: PLATAFORMA 360º (POLÍTICA, CACHÊ R$200, MESCLAGEM & XP)');
  console.log('====================================================');

  const workHours = await import('../src/utils/workHours.js');
  const finance = await import('../src/utils/collaboratorFinance.js');
  const roles = await import('../src/utils/companyRoles.js');

  // 1. Helpers de identificação Plataforma 360º
  assert.strictEqual(workHours.isPlataforma360RoleName('Operador de Plataforma 360º'), true);
  assert.strictEqual(workHours.isPlataforma360RoleName('Plataforma 360'), true);
  assert.strictEqual(workHours.isPlataforma360RoleName('Cinegrafista'), false);
  assert.strictEqual(workHours.isEventEquipmentRoleName('Operador de Plataforma 360º'), true);
  assert.strictEqual(workHours.isEventEquipmentRoleName('Operador de Totem'), true);

  const standaloneP360Mission = {
    id: 'mis-p360-1',
    description: 'PLATAFORMA 360º — Espaço Jardins',
    date: '2026-12-20', // Domingo -> fora do expediente
    eventStartTime: '19:00',
    eventEndTime: '22:00',
    departureTime: '18:30',
    returnTimeEstimated: '22:30',
    missionStatus: 'Finalizada',
    teamIds: ['m1'],
    memberRoles: { m1: ['Operador de Plataforma 360º'] },
  };
  assert.strictEqual(workHours.isStandalonePlataforma360Mission(standaloneP360Mission), true);
  assert.strictEqual(workHours.isStandaloneTotemMission(standaloneP360Mission), false);
  assert.strictEqual(workHours.missionHasAnyPlataforma360(standaloneP360Mission), true);
  assert.strictEqual(workHours.isMemberPlataforma360InMission(standaloneP360Mission, 'm1'), true);
  console.log('[PASS] 01. Detecção standalone e por função de Plataforma 360º validada.');

  // 2. Financeiro standalone fora do expediente => R$ 200,00
  const memberOp = { id: 'm1', name: 'Carlos', role: 'Operador de Plataforma 360º', hourlyRate: 50, dailyRate: 200 };
  const detailsOffHours = finance.computeMissionMemberDetails(memberOp, standaloneP360Mission);
  assert.strictEqual(detailsOffHours.memberMode, 'custom');
  assert.strictEqual(detailsOffHours.amount, 200);
  assert.strictEqual(detailsOffHours.categoryLabel, 'Plataforma 360º (Fora Exped.)');

  // 3. Financeiro standalone dentro do expediente comercial => R$ 0,00
  const inHoursP360Mission = {
    ...standaloneP360Mission,
    id: 'mis-p360-2',
    date: '2026-12-17', // Quinta-feira
    eventStartTime: '09:00',
    eventEndTime: '11:00',
    departureTime: '08:40',
    returnTimeEstimated: '11:20',
  };
  const detailsInHours = finance.computeMissionMemberDetails(memberOp, inHoursP360Mission);
  assert.strictEqual(detailsInHours.memberMode, 'custom');
  assert.strictEqual(detailsInHours.amount, 0);
  assert.strictEqual(detailsInHours.categoryLabel, 'Plataforma 360º (Expediente)');
  console.log('[PASS] 02. Regra financeira R$ 200 fora do expediente / R$ 0 em expediente validada.');

  // 4. Missão regular mesclada: Operador de Plataforma 360º ganha R$ 200, Cinegrafista ganha hora extra normal
  const memberCine = { id: 'm2', name: 'João', role: 'Cinegrafista', hourlyRate: 50, dailyRate: 200 };
  const mergedMission = {
    id: 'mis-merged-360',
    description: 'Cobertura Formatura Medicina',
    date: '2026-12-18', // Sexta à noite
    eventStartTime: '19:00',
    eventEndTime: '21:00',
    departureTime: '18:30',
    returnTimeEstimated: '21:30',
    missionStatus: 'Finalizada',
    remunerationType: 'off_hours',
    teamIds: ['m1', 'm2'],
    memberRoles: {
      m1: ['Operador de Plataforma 360º'],
      m2: ['Cinegrafista'],
    },
  };
  assert.strictEqual(workHours.isStandalonePlataforma360Mission(mergedMission), false);
  assert.strictEqual(workHours.missionHasAnyPlataforma360(mergedMission), true);

  const opMergedFinance = finance.computeMissionMemberDetails(memberOp, mergedMission);
  const cineMergedFinance = finance.computeMissionMemberDetails(memberCine, mergedMission);
  assert.strictEqual(opMergedFinance.memberMode, 'custom');
  assert.strictEqual(opMergedFinance.amount, 200);
  assert.strictEqual(cineMergedFinance.memberMode, 'off_hours');
  assert(cineMergedFinance.amount > 0, 'Cinegrafista deve receber horas extras normalmente');

  // 5. Mesclagem simultânea Totem + Plataforma 360º no mesmo colaborador
  const bothMission = {
    ...mergedMission,
    id: 'mis-both',
    memberRoles: { m1: ['Operador de Totem', 'Operador de Plataforma 360º'] },
  };
  const bothFinance = finance.computeMissionMemberDetails(memberOp, bothMission);
  assert.strictEqual(bothFinance.memberMode, 'custom');
  assert.strictEqual(bothFinance.amount, 200);
  assert.strictEqual(bothFinance.categoryLabel, 'Totem + 360º (Fora Exped.)');
  console.log('[PASS] 03. Mesclagem com pauta livre e simultânea Totem + 360º validada.');

  // 6. Cargos oficiais, XP e Conquista
  assert(roles.OFFICIAL_COMPANY_ROLES.includes('Operador de Plataforma 360º'));
  assert.strictEqual(roles.ROLE_XP_POINTS['Operador de Plataforma 360º'], 25);
  assert.strictEqual(roles.normalizeToOfficialRole('Plataforma 360º'), 'Operador de Plataforma 360º');
  const prof = roles.calculateMemberPerformanceProfile(memberOp, [standaloneP360Mission]);
  assert.strictEqual(prof.allAchievements.length, 16, 'Mantém exatas 16 conquistas');
  const totemAch = prof.allAchievements.find((a) => a.id === 'totem-gold');
  assert(totemAch && totemAch.isUnlocked, 'Conquista de Totem & 360º deve desbloquear via Plataforma 360º');
  console.log('[PASS] 04. Cargo oficial, XP igual ao Totem e conquista validados.');

  // 7. Integração estática nos arquivos do projeto
  const root = path.join(__dirname, '..');
  const modalSrc = fs.readFileSync(path.join(root, 'src/components/MissionModal.jsx'), 'utf8');
  const boardSrc = fs.readFileSync(path.join(root, 'src/components/ServiceBoard.jsx'), 'utf8');
  const payoutsSrc = fs.readFileSync(path.join(root, 'src/components/TeamPayoutsDashboard.jsx'), 'utf8');
  const appSrc = fs.readFileSync(path.join(root, 'src/App.jsx'), 'utf8');
  const initSrc = fs.readFileSync(path.join(root, 'src/utils/initialData.js'), 'utf8');
  const schemaSrc = fs.readFileSync(path.join(root, 'public/api/schema.php'), 'utf8');

  assert(modalSrc.includes('Plataforma 360º'), 'MissionModal deve exibir card e toggle Plataforma 360º');
  assert(modalSrc.includes("handleSelectMissionTemplate('plataforma360')"), 'MissionModal deve selecionar template plataforma360');
  assert(modalSrc.includes('Incluir Plataforma 360º nesta missão (Mesclar Pauta)'), 'MissionModal deve ter switch de mesclagem Plataforma 360º');
  assert(boardSrc.includes('missionHasAnyPlataforma360'), 'ServiceBoard deve exibir badge + 360º');
  assert(payoutsSrc.includes('isMemberPlataforma360InMission'), 'TeamPayoutsDashboard deve considerar Plataforma 360º');
  assert(appSrc.includes('Operador de Plataforma 360º'), 'App.jsx deve garantir Operador de Plataforma 360º em requiredExtras');
  assert(initSrc.includes('Operador de Plataforma 360º'), 'initialData.js deve incluir Operador de Plataforma 360º');
  assert(schemaSrc.includes('Operador de Plataforma 360º'), 'schema.php deve incluir Operador de Plataforma 360º');
  console.log('[PASS] 05. Integração em componentes, App, initialData e schema verificada.');

  console.log('\nTODOS OS TESTES DE PLATAFORMA 360º PASSARAM COM SUCESSO!\n');
}

run().catch((err) => {
  console.error('FALHA NO TESTE:', err);
  process.exit(1);
});
