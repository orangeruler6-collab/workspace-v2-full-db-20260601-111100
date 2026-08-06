const test = require('node:test');
const assert = require('node:assert/strict');
const { parseProjectTextForTest } = require('./trafficPlanV2.cjs');

function parse(lines) {
  return parseProjectTextForTest(lines.join('\n'), '');
}

test('parses product, talent, schedule, duration, and direct fee from a business brief', () => {
  const result = parse([
    '\u4ea7\u54c1\uff1a\u4ff1\u4e50\u5927\u73a9\u5bb6',
    '\u5e73\u53f0\uff1a\u6296\u97f3\uff08\u5546\u5355\uff09',
    '\u8fbe\u4eba\uff1a\u5929\u673a\u59b9',
    '\u6863\u671f\uff1a2026.7.30',
    '\u4e8c\u3001\u5408\u4f5c\u8d39\u7528\uff1a',
    '\u5929\u673a\u59b960s+\uff1a12600\u5143'
  ]);
  assert.equal(result.projectName, '\u4ff1\u4e50\u5927\u73a9\u5bb6');
  assert.equal(result.platform, 'douyin');
  assert.equal(result.scheduleDate, '2026-07-30');
  assert.deepEqual(result.accounts.map(item => [item.accountName, item.priceTier, item.discountedPrice]), [
    ['\u5929\u673a\u59b9', 'long', 12600]
  ]);
});

test('parses multiple talent fees in one business brief', () => {
  const result = parse([
    '\u4ea7\u54c1\uff1a\u65b0\u5929\u9f99\u516b\u90e8\uff08\u4fdd\u5bc6\u9879\u76ee\uff09',
    '\u8fbe\u4eba\uff1a\u5929\u673a\u59b9\u3001\u6700\u6e38\u8bdd\u8bf4\u3001\u6728\u6e38\u8bdd\u8bf4\u3001\u9ea6\u51ac\u51ac',
    '\u5e73\u53f0\uff1a\u6296\u97f3\uff08\u5e73\u53f0\uff09',
    '\u6863\u671f\uff1a2026.8.1',
    '\u8d39\u7528\uff1a\u5929\u673a\u59b960s+18000\u5143\uff0c\u6700\u6e38\u8bdd\u8bf460s+14300\u5143\uff0c\u6728\u6e38\u8bdd\u8bf460s+12000\u5143\uff0c\u9ea6\u51ac\u51ac60s+12500\u5143'
  ]);
  assert.equal(result.accounts.length, 4);
  assert.deepEqual(result.accounts.map(item => [item.accountName, item.priceTier, item.discountedPrice]), [
    ['\u5929\u673a\u59b9', 'long', 18000],
    ['\u6700\u6e38\u8bdd\u8bf4', 'long', 14300],
    ['\u6728\u6e38\u8bdd\u8bf4', 'long', 12000],
    ['\u9ea6\u51ac\u51ac', 'long', 12500]
  ]);
});

test('uses the calculated final amount and infers a missing year for a short schedule', () => {
  const result = parse([
    '\u4ea7\u54c1\uff1a\u8f6c\u8f6cAPP',
    '\u5e73\u53f0\uff1a\u6296\u97f3',
    '\u8fbe\u4eba\uff1a\u57f9\u5b9dRu',
    '\u6863\u671f\uff1a8.18',
    '\u5408\u4f5c\u5f62\u5f0f\uff1a60s+',
    '\u8d39\u7528\uff1a\u57f9\u5b9dRu15000*0.8*0.7*0.95=7980\u5143'
  ]);
  assert.equal(result.scheduleDate, `${new Date().getFullYear()}-08-18`);
  assert.deepEqual(result.accounts.map(item => [item.accountName, item.originalPrice, item.discountedPrice]), [
    ['\u57f9\u5b9dRu', 15000, 7980]
  ]);
});

test('parses a Bilibili custom video with rebate formula without treating the rebate as the deal price', () => {
  const result = parse([
    '\u6807\u7684\uff1a\u6d77\u4fe1E5SPro\u5c0f\u58a8\u3001\u6d77\u4fe1E5QPro',
    '\u8fbe\u4eba\uff1a\u96f7\u9e2dFist',
    '\u5e73\u53f0\uff1aB\u7ad9',
    '\u5408\u4f5c\u5f62\u5f0f\uff1a\u5b9a\u5236\u89c6\u9891',
    '\u6863\u671f\uff1a7.24',
    '\u5408\u4f5c\u8d39\u7528\uff1a\u96f7\u9e2dFist\uff1a\u82b1\u706b\u5e73\u53f0\u62a5\u4ef718000\u5143\uff0c\u8fd4\u70b930%\uff0c\u5b9e\u9645\u5408\u4f5c\u8d39\u752818000*\uff081-30%\uff09=12600\u5143\uff0c\u5171\u8fd45400\u5143\u3002'
  ]);
  assert.equal(result.projectName, '\u6d77\u4fe1E5SPro\u5c0f\u58a8\u3001\u6d77\u4fe1E5QPro');
  assert.equal(result.platform, 'bilibili');
  assert.equal(result.scheduleDate, `${new Date().getFullYear()}-07-24`);
  assert.deepEqual(result.accounts.map(item => [item.accountName, item.priceTier, item.originalPrice, item.discountRate, item.discountedPrice]), [
    ['\u96f7\u9e2dFist', 'long', 18000, 70, 12600]
  ]);
});

test('a declared single platform overrides incidental platform words in account price notes', () => {
  const result = parse([
    '\u4ea7\u54c1\uff1a\u4ed9\u9047',
    '\u5e73\u53f0\uff1a\u6296\u97f3',
    '\u8fbe\u4eba\uff1a\u7b56\u5212\u514b\u661f\u963f\u5f3a\u3001\u6728\u6e38\u8bdd\u8bf4',
    '\u6863\u671f\uff1a2026.8.1',
    '\u8d39\u7528\uff1a\u7b56\u5212\u514b\u661f\u963f\u5f3a B\u7ad9\u6e20\u9053\u62a5\u4ef78000\u5143\uff0c\u6298\u540e6400\u5143',
    '\u6728\u6e38\u8bdd\u8bf4\u62a5\u4ef710000\u5143\uff0c\u6298\u540e8000\u5143'
  ]);
  assert.equal(result.platform, 'douyin');
  assert.deepEqual(result.accounts.map(item => [item.accountName, item.platform, item.discountedPrice]), [
    ['\u7b56\u5212\u514b\u661f\u963f\u5f3a', 'douyin', 6400],
    ['\u6728\u6e38\u8bdd\u8bf4', 'douyin', 8000]
  ]);
});
