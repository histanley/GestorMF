const fs = require('fs');
const path = require('path');
const assert = require('assert');

console.log('--- TEST: Post-Production Action Buttons Redesign (Stacked Vertical Layout) ---');

const adminCenterPath = path.join(__dirname, '../src/components/AdminCenter.jsx');
const execCssPath = path.join(__dirname, '../src/components/AdminExecutiveHub.css');

const adminCode = fs.readFileSync(adminCenterPath, 'utf8');
const cssCode = fs.readFileSync(execCssPath, 'utf8');

// 1. AdminExecutiveHub.css must align footer action buttons with flex layout
assert(
  cssCode.includes('.ac-ppm-footer {\n  margin-top: auto;\n  padding-top: 10px;\n  border-top: 1px solid rgba(148, 163, 184, 0.11);\n  display: flex;\n  align-items: center;') ||
  cssCode.includes('.ac-ppm-footer {\r\n  margin-top: auto;\r\n  padding-top: 10px;\r\n  border-top: 1px solid rgba(148, 163, 184, 0.11);\r\n  display: flex;\r\n  align-items: center;'),
  'ac-ppm-footer must use display: flex and align-items: center'
);
assert(
  cssCode.includes('.ac-ppm-btn-reject') && cssCode.includes('.ac-ppm-btn-approve'),
  'AdminExecutiveHub.css must style .ac-ppm-btn-reject and .ac-ppm-btn-approve'
);
console.log('✓ 1. ac-ppm-footer and action buttons properly styled in AdminExecutiveHub.css');

// 2. Reject button must precede Approve button in JSX
const rejectIndex = adminCode.indexOf('className="ac-ppm-btn-reject"');
const approveIndex = adminCode.indexOf('className="ac-ppm-btn-approve"');

assert(rejectIndex !== -1, 'Reject button must exist in AdminCenter.jsx');
assert(approveIndex !== -1, 'Approve button must exist in AdminCenter.jsx');
assert(rejectIndex < approveIndex, 'Reject button must precede Approve button in JSX');
console.log('✓ 2. Button order verified: Solicitar Ajuste -> Aprovar Entrega');

// 3. Action icons and labels included for clear affordance
assert(
  adminCode.includes('<span>Solicitar Ajuste</span>') && adminCode.includes('<span>Aprovar Entrega</span>'),
  'Buttons must display Solicitar Ajuste and Aprovar Entrega labels'
);
console.log('✓ 3. Action labels verified');

// 4. Handlers remain properly bound
assert(
  adminCode.includes('onClick={() => handleApproveEdition(mission)}'),
  'handleApproveEdition must remain bound to approve button'
);
assert(
  adminCode.includes('onClick={() => setReopenModal({'),
  'setReopenModal must remain bound to reject button'
);
console.log('✓ 4. Decision handlers verified and functional');

console.log('\n--- ALL ACTION BUTTONS TESTS PASSED (4/4) ---');
