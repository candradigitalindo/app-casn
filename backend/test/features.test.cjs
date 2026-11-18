const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  allocationCost,
  sellingPrice,
  capacityTier,
} = require('../src/modules/projects/project-cost');
const {
  validateFileSignature,
  SAFE_FILENAME,
} = require('../src/modules/uploads/file-types');
const { clientIp } = require('../src/common/utils/client-ip.util');

test('readiness mengembalikan 503 saat koneksi Redis menggantung', async () => {
  const {
    OperationsController,
  } = require('../src/modules/operations/operations.controller');
  const controller = new OperationsController(
    { $queryRaw: async () => [] },
    { waitUntilReady: () => new Promise(() => {}) },
  );
  const started = Date.now();
  await assert.rejects(controller.ready(), { status: 503 });
  assert.ok(Date.now() - started < 4000);
});

test('biaya desimal membedakan harga harian/event dan pembulatan markup', () => {
  assert.equal(allocationCost(3, '0.10', 'PER_HARI', 5).toFixed(2), '1.50');
  assert.equal(allocationCost(3, '0.10', 'PER_EVENT', 5).toFixed(2), '0.30');
  assert.equal(sellingPrice('1.05', '10').toFixed(2), '1.16');
  assert.equal(sellingPrice('170', '20').toFixed(2), '204.00');
});
test('tier kebutuhan membulatkan kapasitas ke standar di atasnya', () => {
  assert.deepEqual(
    [1, 100, 101, 200, 201, 499, 500].map(capacityTier),
    [100, 100, 200, 200, 300, 500, 500],
  );
});
test('nama dan signature unggahan menolak path traversal, HTML dan SVG tersamar', () => {
  assert.equal(SAFE_FILENAME.test('../secret.pdf'), false);
  assert.equal(
    SAFE_FILENAME.test('12345678-1234-1234-1234-123456789abc.svg'),
    false,
  );
  for (const extension of [
    '.jpg',
    '.png',
    '.gif',
    '.pdf',
    '.mp4',
    '.webm',
    '.docx',
  ]) {
    assert.throws(
      () =>
        validateFileSignature(
          extension,
          Buffer.from('<html>palsu</html>'),
          Buffer.alloc(0),
        ),
      { status: 400 },
    );
  }
  assert.doesNotThrow(() =>
    validateFileSignature(
      '.png',
      Buffer.from('89504e470d0a1a0a', 'hex'),
      Buffer.alloc(0),
    ),
  );
  assert.doesNotThrow(() =>
    validateFileSignature('.pdf', Buffer.from('%PDF-1.4'), Buffer.alloc(0)),
  );
});
test('IP pengguna hanya mempercayai header Cloudflare dari rentang proxy resmi', () => {
  assert.equal(
    clientIp({
      ip: '::ffff:203.0.113.9',
      headers: { 'cf-connecting-ip': '192.0.2.1' },
    }),
    '203.0.113.9',
  );
  assert.equal(
    clientIp({
      ip: '104.16.1.2',
      headers: { 'cf-connecting-ip': '192.0.2.1' },
    }),
    '192.0.2.1',
  );
  assert.equal(
    clientIp({ ip: '104.16.1.2', headers: { 'cf-connecting-ip': 'invalid' } }),
    '104.16.1.2',
  );
});

test('harga RAB per event dan anggaran lokasi menggabungkan alokasi serta biaya non-barang', () => {
  const { perEventPrice, locationBudget } = require('../src/modules/projects/project-cost');
  assert.equal(perEventPrice('300000', 'PER_HARI', 5).toFixed(2), '1500000.00');
  assert.equal(perEventPrice('750000', 'PER_EVENT', 5).toFixed(2), '750000.00');
  const budget = locationBudget({
    days: 5,
    requirements: [{ allocations: [{ qty: 2, unitPrice: '1000', priceUnit: 'PER_HARI' }] }],
    costLines: [
      { category: 'TENAGA_TEKNIS', qty: 2, unitPrice: '200', priceUnit: 'PER_HARI' },
      { category: 'TRANSPORTASI', qty: 1, unitPrice: '500', priceUnit: 'PER_EVENT' },
      { category: 'SEWA_SARPRAS', qty: 1, unitPrice: '50', priceUnit: 'PER_EVENT' },
    ],
  });
  assert.equal(budget.SEWA_SARPRAS.toFixed(2), '10050.00');
  assert.equal(budget.TENAGA_TEKNIS.toFixed(2), '2000.00');
  assert.equal(budget.TRANSPORTASI.toFixed(2), '500.00');
  assert.equal(budget.OVERHEAD.toFixed(2), '0.00');
});

test('ekspor xlsx menghasilkan zip valid, sheet unik, rupiah, dan teks yang di-escape', () => {
  const zlib = require('zlib');
  const { buildXlsx } = require('../src/common/utils/xlsx.util');
  const buffer = buildXlsx([
    { name: 'RAB [uji]', rows: [[{ value: 'A & <B>', bold: true }, { value: '1500.5', money: true }]] },
    { name: 'RAB [uji]', rows: [[1, null, 'x']] },
  ]);
  const files = {};
  for (let offset = 0; buffer.readUInt32LE(offset) === 0x04034b50; ) {
    const size = buffer.readUInt32LE(offset + 18);
    const nameLength = buffer.readUInt16LE(offset + 26);
    const start = offset + 30 + nameLength;
    const name = buffer.subarray(offset + 30, start).toString();
    files[name] = zlib.inflateRawSync(buffer.subarray(start, start + size)).toString();
    assert.equal(Buffer.byteLength(files[name]), buffer.readUInt32LE(offset + 22));
    offset = start + size;
  }
  assert.match(files['xl/workbook.xml'], /name="RAB  uji".*name="RAB  uji \(2\)"/);
  assert.match(files['xl/worksheets/sheet1.xml'], /<c r="A1" s="1" t="inlineStr"><is><t xml:space="preserve">A &amp; &lt;B&gt;<\/t>/);
  assert.match(files['xl/worksheets/sheet1.xml'], /<c r="B1" s="2"><v>1500.5<\/v><\/c>/);
  assert.match(files['xl/worksheets/sheet2.xml'], /<c r="A1"><v>1<\/v><\/c><c r="C1" t="inlineStr">/);
  assert.ok(files['[Content_Types].xml'].includes('/xl/worksheets/sheet2.xml'));
});
