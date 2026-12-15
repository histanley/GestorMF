const assert = require('assert');
const fs = require('fs');
const path = require('path');

console.log('--- TEST: Ciclo de Fechamento Dia 05 & Saldo do Mês Anterior ---');

async function runTests() {
  const {
    computeCollaboratorFinancialData,
    resolveMemberMissionsForCycle,
    getDefaultFinancialMonthKey,
  } = await import('../src/utils/collaboratorFinance.js');

  const memberA = {
    id: 'mem-a',
    name: 'João Pedro',
    role: 'Cinegrafista',
    hourlyRate: 50,
    dailyRate: 200,
  };

  const memberB = {
    id: 'mem-b',
    name: 'Mateus Henrique',
    role: 'Cinegrafista',
    hourlyRate: 50,
    dailyRate: 200,
  };

  // Missões:
  // - Outubro (legado, não deve contaminar Novembro)
  // - Novembro (2 missões de R$ 200)
  // - Dezembro 03 (R$ 200 — janela dia 05 de Novembro!)
  // - Dezembro 05 manhã 09:00-11:00 domingo/noite (vamos usar domingo 06? Não, sábado 05/12/2026 após 12:00 = 14:00-18:00 = 4h extras = R$ 200!)
  // - Dezembro 05 noite 20:00-22:00 (2h extras = R$ 100 — pós-fechamento para mem-a que recebeu às 16:00!)
  // - Dezembro 10 noite 19:00-21:00 (2h extras = R$ 100)
  const missions = [
    {
      id: 'm-oct',
      date: '2026-10-15',
      remunerationType: 'daily',
      missionStatus: 'Finalizada',
      teamIds: ['mem-a', 'mem-b'],
    },
    {
      id: 'm-nov-1',
      date: '2026-11-10',
      remunerationType: 'daily',
      missionStatus: 'Finalizada',
      teamIds: ['mem-a', 'mem-b'],
    },
    {
      id: 'm-nov-2',
      date: '2026-11-22',
      remunerationType: 'daily',
      missionStatus: 'Finalizada',
      teamIds: ['mem-a'],
    },
    {
      id: 'm-dec-03',
      date: '2026-12-03',
      remunerationType: 'daily',
      missionStatus: 'Finalizada',
      teamIds: ['mem-a', 'mem-b'],
    },
    {
      id: 'm-dec-05-evening',
      date: '2026-12-05',
      departureTime: '19:00',
      returnTimeEstimated: '21:00',
      eventStartTime: '19:00',
      eventEndTime: '21:00',
      remunerationType: 'off_hours',
      missionStatus: 'Finalizada',
      teamIds: ['mem-a'],
    },
    {
      id: 'm-dec-10',
      date: '2026-12-10',
      departureTime: '19:00',
      returnTimeEstimated: '21:00',
      eventStartTime: '19:00',
      eventEndTime: '21:00',
      remunerationType: 'off_hours',
      missionStatus: 'Finalizada',
      teamIds: ['mem-b'],
    },
  ];

  // 1. Default month em 03/12/2026 abre Novembro (2026-11)
  assert.strictEqual(
    getDefaultFinancialMonthKey(new Date(2026, 11, 3, 10, 0, 0)),
    '2026-11',
    'Em 03/12 deve abrir na folha de Novembro (2026-11)'
  );
  assert.strictEqual(
    getDefaultFinancialMonthKey(new Date(2026, 11, 6, 10, 0, 0)),
    '2026-12',
    'Em 06/12 deve abrir na folha de Dezembro (2026-12)'
  );
  console.log('✓ 1. Competência padrão respeita janela do Dia 05.');

  // 2. Em 03/12/2026 com Novembro Pendente: Novembro puxa Dec 03 e ignora Outubro legado
  const novPending = computeCollaboratorFinancialData(
    memberA,
    missions,
    '2026-11',
    {},
    [],
    { referenceNow: new Date(2026, 11, 3, 12, 0, 0) }
  );
  // m-nov-1 (200) + m-nov-2 (200) + m-dec-03 (200) + m-dec-05-evening (100, já marcada Finalizada no mock) = 700
  assert.strictEqual(novPending.summary.currentMonthGross, 700, 'Novembro pendente soma missões até dia 05 juntos');
  assert.strictEqual(novPending.summary.previousBalanceAmount, 0, 'Não puxa Outubro legado para Novembro');
  console.log('✓ 2. Novembro pendente agrupa missões de 01 a 05 de Dezembro sem contaminar com Outubro.');

  // 3. Em 03/12/2026, Dezembro não duplica Dec 03 (que está na janela aberta de Novembro) e exibe pendência
  const decDuringWindow = computeCollaboratorFinancialData(
    memberB,
    missions,
    '2026-12',
    {},
    [],
    { referenceNow: new Date(2026, 11, 3, 12, 0, 0) }
  );
  assert.strictEqual(decDuringWindow.summary.previousBalanceAmount, 0, 'Até dia 05 ainda está na janela de Novembro');
  assert(decDuringWindow.summary.pendingWindowPrevMonth, 'Informa pendência aberta de Novembro até dia 05');
  assert.strictEqual(decDuringWindow.summary.currentMonthGross, 100, 'Dezembro conta apenas 06..31 (m-dec-10 = 100)');
  console.log('✓ 3. Até dia 05, missões de 01–05 não são cobradas em duplicidade em Dezembro.');

  // 4. Em 05/12 às 16:00, memberA é quitado em Novembro (R$ 600), e às 19:00–21:00 faz m-dec-05-evening (R$ 100)
  const closuresPaidMorning = {
    '2026-11': {
      'mem-a': {
        status: 'Pago',
        paidAmount: 600,
        clearedAt: '2026-12-05T16:00:00',
      },
    },
  };
  const novPaidA = computeCollaboratorFinancialData(
    memberA,
    missions,
    '2026-11',
    closuresPaidMorning['2026-11'],
    [],
    { closuresByMonth: closuresPaidMorning, referenceNow: new Date(2026, 11, 6, 10, 0, 0) }
  );
  assert.strictEqual(novPaidA.summary.currentMonthGross, 600, 'Recibo pago de Novembro preserva apenas até 16:00 (600)');

  const decAfterPaidA = computeCollaboratorFinancialData(
    memberA,
    missions,
    '2026-12',
    {},
    [],
    { closuresByMonth: closuresPaidMorning, referenceNow: new Date(2026, 11, 6, 10, 0, 0) }
  );
  assert.strictEqual(decAfterPaidA.summary.unpaidPrevMonthAmount, 0, 'Novembro foi quitado');
  assert.strictEqual(decAfterPaidA.summary.postClosureDay5Amount, 100, 'Missão da noite do dia 05 após quitação cai como Saldo Mês Anterior');
  assert.strictEqual(decAfterPaidA.summary.netTotal, 100, 'Dezembro soma R$ 100 da missão do dia 05 pós-fechamento');
  console.log('✓ 4. Missão do Dia 05 após quitação entra automaticamente em Dezembro como Saldo Anterior.');

  // 5. Em 06/12 (pós-dia 05), memberB NÃO foi pago em Novembro e teve um Vale de R$ 150 em Novembro
  //    Novembro de memberB = m-nov-1 (200) + m-dec-03 (200) = 400 bruto - 150 vale = 250 líquido não pago
  //    Dezembro de memberB = m-dec-10 (100) + Saldo Anterior (250) = 350!
  const decUnpaidCarryoverB = computeCollaboratorFinancialData(
    memberB,
    missions,
    '2026-12',
    {},
    [],
    {
      closuresByMonth: closuresPaidMorning,
      advancesByMonth: {
        '2026-11': [{ id: 'adv-1', memberId: 'mem-b', date: '2026-11-20', amount: 150 }],
      },
      referenceNow: new Date(2026, 11, 6, 10, 0, 0),
    }
  );
  assert.strictEqual(decUnpaidCarryoverB.summary.unpaidPrevMonthAmount, 250, 'Saldo não pago de Novembro descontado de vale (400 - 150 = 250)');
  assert.strictEqual(decUnpaidCarryoverB.summary.currentMonthGross, 100, 'Créditos próprios de Dezembro = 100');
  assert.strictEqual(decUnpaidCarryoverB.summary.netTotal, 350, 'Total em Dezembro = 100 + 250 Saldo Anterior = 350');
  console.log('✓ 5. Novembro não pago após dia 05 soma em Dezembro como Saldo do Mês Anterior (já descontando vales).');

  // 6. Quando Dezembro quita em conjunto (Novembro marcado com CARRYOVER_SETTLED_IN:2026-12),
  //    Dezembro preserva os 350 e Janeiro 2027 não recebe duplicidade (0 de saldo anterior).
  const closuresSettledTogether = {
    '2026-11': {
      'mem-b': { status: 'Pago', paidAmount: 0, notes: 'CARRYOVER_SETTLED_IN:2026-12' },
    },
    '2026-12': {
      'mem-b': { status: 'Pago', paidAmount: 350, clearedAt: '2027-01-05T15:00:00' },
    },
  };
  const decSettledB = computeCollaboratorFinancialData(
    memberB,
    missions,
    '2026-12',
    closuresSettledTogether['2026-12'],
    [],
    {
      closuresByMonth: closuresSettledTogether,
      advancesByMonth: {
        '2026-11': [{ id: 'adv-1', memberId: 'mem-b', date: '2026-11-20', amount: 150 }],
      },
      referenceNow: new Date(2027, 0, 6, 10, 0, 0),
    }
  );
  assert.strictEqual(decSettledB.summary.netTotal, 350, 'Dezembro quitado preserva exatamente 350');

  const janB = computeCollaboratorFinancialData(
    memberB,
    missions,
    '2027-01',
    {},
    [],
    {
      closuresByMonth: closuresSettledTogether,
      advancesByMonth: {
        '2026-11': [{ id: 'adv-1', memberId: 'mem-b', date: '2026-11-20', amount: 150 }],
      },
      referenceNow: new Date(2027, 0, 6, 10, 0, 0),
    }
  );
  assert.strictEqual(janB.summary.previousBalanceAmount, 0, 'Janeiro inicia zerado após quitação conjunta em Dezembro');
  console.log('✓ 6. Quitação conjunta em Dezembro preserva recibo e zera Saldo Anterior para Janeiro.');

  console.log('\n🎉 TODOS OS 6 CENÁRIOS DE FECHAMENTO DIA 05 E SALDO ANTERIOR PASSARAM!\n');
}

runTests().catch((err) => {
  console.error('❌ Falha no teste:', err);
  process.exit(1);
});
