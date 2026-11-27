const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const vm = require('node:vm');
const source = readFileSync(require('node:path').join(__dirname, '../index.js'), 'utf8');

function loadApp(get = async () => ({ data: [] })) {
  let options;
  const Vue = {
    createApp(value) {
      options = value;
      return { mount() {} };
    },
  };
  const axios = { get };
  const context = vm.createContext({ window: { Vue, axios, setInterval, clearInterval }, Vue, axios, AbortController });
  vm.runInContext(source, context);
  const app = options.data();
  for (const [key, method] of Object.entries(options.methods)) app[key] = method.bind(app);
  for (const [key, compute] of Object.entries(options.computed)) Object.defineProperty(app, key, { get: compute.bind(app) });
  return { app, normalize: vm.runInContext('normalizeSpaces', context) };
}

test('Kortet følger skitsens 44 unikke pladser uden plads 40', () => {
  const { app } = loadApp();
  const ids = app.spaces.map((space) => space.id);
  assert.equal(ids.length, 44);
  assert.equal(new Set(ids).size, 44);
  assert.equal(ids.includes(40), false);
  assert.equal(app.rows.length, 6);
  assert.ok(app.spaces.every((space) => space.status === 'unknown'));
});

test('Backendens true, false og null giver optaget, ledig og ukendt', () => {
  const { normalize } = loadApp();
  const spaces = normalize([
    { id: 1, isOccupied: false, lastSensorLog: '2026-11-26T10:30:00Z' },
    { id: 2, isOccupied: true, lastSensorLog: '2026-11-26T12:00:00Z' },
    { id: 3, isOccupied: null, lastSensorLog: null },
    { id: 4, isOccupied: 'false' },
  ]);
  assert.equal(spaces[0].status, 'available');
  assert.equal(spaces[0].lastSensorLog, '2026-11-26T10:30:00Z');
  assert.equal(spaces[1].status, 'occupied');
  assert.equal(spaces[2].status, 'unknown');
  assert.equal(spaces[3].status, 'unknown');
  assert.equal(spaces[4].status, 'unknown');
});

test('Ugyldige svar og dubletter afvises', () => {
  const { normalize } = loadApp();
  assert.throws(() => normalize('<html>Not found</html>'));
  assert.throws(() => normalize([null]));
  assert.throws(() => normalize([{ id: 1 }, { id: 1 }]));
});

test('Axios henter GET /Parking og opdaterer pladserne', async () => {
  const { app } = loadApp(async (url, config) => {
    assert.equal(url, 'https://localhost:7054/Parking');
    assert.equal(config.timeout, 8000);
    return { data: [{ id: 1, isOccupied: false }, { id: 2, isOccupied: true }] };
  });
  await app.fetchSpaces();
  assert.equal(app.spacesById[1].status, 'available');
  assert.equal(app.spacesById[2].status, 'occupied');
  assert.equal(app.spacesById[3].status, 'unknown');
  assert.equal(app.loading, false);
});

test('Forbindelsesfejl gør pladserne grå; næste hentning genopretter status', async () => {
  let fail = false;
  const { app } = loadApp(async () => {
    if (fail) throw new Error('Netværksfejl');
    return { data: [{ id: 1, isOccupied: false }] };
  });
  await app.fetchSpaces();
  assert.equal(app.spacesById[1].status, 'available');
  fail = true;
  await app.fetchSpaces();
  assert.ok(app.spaces.every((space) => space.status === 'unknown'));
  fail = false;
  await app.fetchSpaces();
  assert.equal(app.spacesById[1].status, 'available');
});

test('Hentninger overlapper ikke', async () => {
  let resolveRequest;
  let calls = 0;
  const { app } = loadApp(() => {
    calls++;
    return new Promise((resolve) => { resolveRequest = resolve; });
  });
  const pending = app.fetchSpaces();
  await app.fetchSpaces();
  assert.equal(calls, 1);
  resolveRequest({ data: [] });
  await pending;
  assert.equal(app.loading, false);
});
