const assert = require('assert');
const fs = require('fs');
const path = require('path');

async function main() {
  const { pathToFileURL } = require('url');
  const workHoursUrl = pathToFileURL(path.resolve(__dirname, '../src/utils/workHours.js')).href;
  const {
    evaluateMissionExtension,
    resolveEffectiveMissionEndTimeStr,
    getLocalTodayIso,
  } = await import(workHoursUrl);

  // 1. Extensão 100% dentro do expediente (Seg-Sex 15:00 + 1h -> 16:00)
  const resIn = evaluateMissionExtension('2026-12-03', '15:00', 1.0);
  assert.strictEqual(resIn.isFullInHours, true, '15:00->16:00 deve ser integralmente no expediente');
  assert.strictEqual(resIn.isMixedExtension, false);
  assert.strictEqual(resIn.offHoursExtensionHours, 0);
  assert.strictEqual(resIn.newEndTimeStr, '16:00');
  assert.strictEqual(resIn.inHoursCapTimeStr, null);

  // 2. Extensão até a borda exata do expediente (17:00 + 1h -> 18:00)
  const resEdge = evaluateMissionExtension('2026-12-03', '17:00', 1.0);
  assert.strictEqual(resEdge.isFullInHours, true, '17:00->18:00 deve ficar 100% no expediente');
  assert.strictEqual(resEdge.offHoursExtensionHours, 0);
  assert.strictEqual(resEdge.newEndTimeStr, '18:00');

  // 3. Extensão mista Seg-Sex (17:30 + 1h -> 18:30): apenas 0.5h extra
  const resMixed = evaluateMissionExtension('2026-12-03', '17:30', 1.0);
  assert.strictEqual(resMixed.isFullInHours, false);
  assert.strictEqual(resMixed.isMixedExtension, true);
  assert.strictEqual(resMixed.inHoursCapTimeStr, '18:00');
  assert.strictEqual(resMixed.offHoursExtensionHours, 0.5, '17:30->18:30 deve cobrar apenas 0.5h extra');
  assert.strictEqual(resMixed.newEndTimeStr, '18:30');

  // 4. Extensão mista no Sábado (2026-12-05 é sábado: 11:30 + 1h -> 12:30): apenas 0.5h extra
  const resSatMixed = evaluateMissionExtension('2026-12-05', '11:30', 1.0);
  assert.strictEqual(resSatMixed.isFullInHours, false);
  assert.strictEqual(resSatMixed.isMixedExtension, true);
  assert.strictEqual(resSatMixed.inHoursCapTimeStr, '12:00');
  assert.strictEqual(resSatMixed.offHoursExtensionHours, 0.5);
  assert.strictEqual(resSatMixed.newEndTimeStr, '12:30');

  // 5. Extensão 100% fora do expediente (18:00 + 1h -> 19:00)
  const resOff = evaluateMissionExtension('2026-12-03', '18:00', 1.0);
  assert.strictEqual(resOff.isFullInHours, false);
  assert.strictEqual(resOff.isMixedExtension, false);
  assert.strictEqual(resOff.inHoursCapTimeStr, null);
  assert.strictEqual(resOff.offHoursExtensionHours, 1.0);
  assert.strictEqual(resOff.newEndTimeStr, '19:00');

  // 6. Segunda prorrogação considera extraHoursApproved já aprovado
  const effEnd = resolveEffectiveMissionEndTimeStr({
    date: '2026-12-03',
    returnTimeEstimated: '18:00',
    extraHoursApproved: 1.5,
  });
  assert.strictEqual(effEnd, '19:30');

  const resSecond = evaluateMissionExtension('2026-12-03', effEnd, 1.0);
  assert.strictEqual(resSecond.newEndTimeStr, '20:30');
  assert.strictEqual(resSecond.offHoursExtensionHours, 1.0);

  // 7. Data local tarde da noite (23:30 local não vira dia seguinte UTC)
  const lateLocal = new Date(2026, 11, 3, 23, 30, 0);
  assert.strictEqual(getLocalTodayIso(lateLocal), '2026-12-03');

  // 8. Sanity check em public/api/missions.php
  const php = fs.readFileSync(path.resolve(__dirname, '../public/api/missions.php'), 'utf8');
  assert.ok(php.includes('$alreadyProcessed'), 'missions.php deve prevenir dupla aprovação idempotente');
  assert.ok(php.includes('inHoursReturnTime'), 'missions.php deve suportar ajuste da borda in-hours em pedidos mistos');

  console.log('ALL 8 EXTRA-HOURS REGRESSION CHECKS PASSED!');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
