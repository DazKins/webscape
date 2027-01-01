import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import ts from 'typescript';
import { spawn } from 'node:child_process';
import { chromium } from 'playwright';

const source = await readFile(new URL('../main.ts', import.meta.url), 'utf8');
const loop = ts.transpile(source.slice(source.indexOf('// Avoid rendering')));
for (const hz of [30, 60, 120, 144, 240]) {
  let callback, visibilityChanged;
  const deltas = [];
  const document = { hidden: false, addEventListener: (_, fn) => { visibilityChanged = fn; } };
  vm.runInNewContext(loop, {
    document, registration: { phase: 'registered' }, game: { update: delta => deltas.push(delta) },
    requestAnimationFrame: fn => { callback = fn; return 1; },
    cancelAnimationFrame: () => { callback = undefined; },
  });
  for (let i = 0; i < hz * 10; i++) callback(i * 1000 / hz);
  assert.ok(Math.abs(deltas.length - Math.min(hz, 60) * 10) <= 2);
  assert.ok(Math.abs(deltas.reduce((a, b) => a + b, 0) - 10) < 0.05);
  document.hidden = true;
  visibilityChanged();
  assert.equal(callback, undefined);
  document.hidden = false;
  visibilityChanged();
  callback(60000);
  assert.equal(deltas.at(-1), 0);
}

const server = spawn('node_modules/.bin/vite', ['--host', '127.0.0.1', '--port', '0'], {
  cwd: new URL('..', import.meta.url), stdio: ['ignore', 'pipe', 'pipe'],
});
let browser;
try {
  const url = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Vite startup timed out')), 15000);
    server.stdout.on('data', data => {
      const match = data.toString().match(/http:\/\/127\.0\.0\.1:\d+/);
      if (match) { clearTimeout(timer); resolve(match[0]); }
    });
    server.on('error', reject);
  });
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 800, height: 600 }, deviceScaleFactor: 2 });
  const errors = [];
  page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
  page.on('pageerror', error => errors.push(error.message));
  await page.route(`${url}/main.js`, route => route.fulfill({ contentType: 'text/javascript', body: '' }));
  await page.goto(url);
  const result = await page.evaluate(async () => {
    const { default: Game } = await import('/game/game.ts');
    const { default: Camera } = await import('/game/camera.ts');
    const game = new Game(document.getElementById('sceneLayerRoot'), document.getElementById('hudLayerRoot'));
    const input = { isPointerBlocked: () => false, getPointerPosition: () => ({ x: 400, y: 300 }), getKey: key => key === 'arrowleft' };
    const viewport = { width: 800, height: 600 };
    const positions = [30, 60, 144].map(fps => {
      const camera = new Camera(input, viewport);
      const target = camera.getPosition().clone().set(2, 0, 2);
      for (let i = 0; i < fps; i++) camera.update(target, {}, 1 / fps);
      return camera.getPosition().toArray();
    });
    game.registerWorld({ chunkSize: { x: 4, y: 4 } });
    const world = game.world;
    world.applyChunkUpdate({ load: [{
      coordinate: { x: 0, y: 0 }, terrain: Array(16).fill('grass'), heights: Array(16).fill(0),
      blockedTiles: [2], walls: [{ id: 'wall', type: 'stone', x: 3, y: 0 }],
    }] });
    // Wait for worker-built terrain to be installed before testing raycasts.
    for (let attempt = 0; !world.isReady(); attempt++) {
      if (attempt >= 500 || world.hasBuildError()) throw new Error('terrain failed to load');
      world.update(game.camera, 0.016, { ...viewport, canHover: false });
      await new Promise(resolve => setTimeout(resolve, 10));
    }
    game.loadingWorld = false;
    game.setRegistrationBlocked(false);
    game.input.pointerPosition = { x: 400, y: 300 };
    game.scene.updateMatrixWorld(true);
    const camera = game.camera.getInnerCamera();
    camera.position.set(0.5, 5, 0.5);
    camera.lookAt(0.5, 0, 0.5);
    let count = 0;
    const raycaster = world.pointerRaycaster;
    const intersect = raycaster.intersectObjects.bind(raycaster);
    raycaster.intersectObjects = (...args) => { count++; return intersect(...args); };
    const tile = world.getPointerTile(game.camera, viewport);
    for (let i = 0; i < 100; i++) world.getPointerTile(game.camera, viewport);
    const stationary = count;
    camera.position.x += 0.1;
    world.getPointerTile(game.camera, viewport);
    const moved = count;
    const moves = [];
    game.registerWsClient({ sendMessage: command => moves.push(command) });
    const hover = (dt = 0.016) => world.update(game.camera, dt, { ...viewport, canHover: true });
    const aim = (x, y, offset = 0) => {
      camera.position.set(x + 0.5, 5, y + 0.5 + offset);
      camera.lookAt(x + 0.5, 0, y + 0.5);
      hover();
    };
    const tap = (pointerType = 'mouse') => {
      for (const event of ['pointerdown', 'pointerup']) {
        window.dispatchEvent(new PointerEvent(event, { pointerType, clientX: 400, clientY: 300, button: 0 }));
      }
    };
    const checkBlocked = name => {
      tap();
      if (world.hover.mesh.visible || world.click.mesh.visible || moves.length) throw new Error(name + ' allowed movement');
    };
    aim(2, 0);
    checkBlocked('terrain');
    aim(3, 0);
    checkBlocked('wall');
    const update = components => game.handleGameUpdate({
      entities: Object.entries(components).map(([componentId, data]) => ({ entityId: 'object', componentId, data })),
    });
    update({ position: { x: 0, y: 1 }, metadata: { blocksMovement: true }, renderable: { type: 'tree' } });
    game.entityRenderSystem.update(game.entities, 0);
    game.scene.updateMatrixWorld(true);
    aim(0, 0, 5);
    checkBlocked('tree over clear ground');
    game.getEntity('object').setAvailableInteractions(['chop']);
    let menuTarget;
    game.addEventListener('interactionMenuOpen', event => { menuTarget = event.entityId; });
    window.dispatchEvent(new MouseEvent('contextmenu', { clientX: 400, clientY: 300, button: 2 }));
    if (menuTarget !== 'object') throw new Error('tree interactions were blocked');
    update({ renderable: null, metadata: { blocksMovement: true, width: 2, height: 2 } });
    aim(1, 2);
    checkBlocked('footprint');
    update({ openable: { isOpen: false } });
    aim(1, 2);
    checkBlocked('closed door');
    update({ openable: { isOpen: true } });
    hover();
    if (!world.hover.mesh.visible) throw new Error('stationary pointer missed opened door');
    tap();
    hover(0.08);
    game.renderer.render(game.scene, camera);
    aim(1, 0);
    if (world.hover.tile?.y !== 0 || world.click.tile?.y !== 2) throw new Error('click followed hover');
    hover(0.35);
    if (world.click.mesh.visible || !world.hover.mesh.visible) throw new Error('click did not expire independently');
    update({ openable: null, metadata: null, position: null });
    aim(1, 2);
    tap('touch');
    world.update(game.camera, 0.03, { ...viewport, canHover: false, isCoarsePointer: true });
    if (world.hover.mesh.visible || !world.click.mesh.visible) throw new Error('touch feedback missing');
    const beforeUnload = count;
    world.applyChunkUpdate({ unload: [{ x: 0, y: 0 }] });
    const unloaded = world.getPointerTile(game.camera, viewport);
    if (world.click.mesh.visible) throw new Error('click remained on unloaded chunk');
    if (game.getEntity('object') || game.entities.length) throw new Error('removed object still visible');

    // Replacing the last component in one delta must preserve identity and order.
    const apply = (...changes) => game.handleGameUpdate({
      entities: changes.map(([entityId, componentId, data]) => ({ entityId, componentId, data })),
    });
    game.registerMyPlayerId('player');
    apply(['player', 'health', {}], ['npc', 'metadata', {}]);
    const player = game.getMyEntity();
    let duringUpdate, afterUpdate;
    game.addEventListener('questlogupdate', () => { duringUpdate = game.getMyEntity(); }, { once: true });
    game.addEventListener('playerVitalsUpdate', () => { afterUpdate = game.getMyEntity(); }, { once: true });
    apply(['player', 'health', null], ['player', 'questlog', {}], ['player', 'inventory', {}]);
    if (!player || player !== duringUpdate || player !== afterUpdate || player !== game.entities[0]) {
      throw new Error('player changed during component replacement');
    }
    game.addEventListener('inventoryUpdate', () => { afterUpdate = game.getMyEntity(); }, { once: true });
    apply(['player', 'questlog', null], ['player', 'inventory', null]);
    if (afterUpdate || game.getMyEntity() || game.entities.length !== 1) throw new Error('empty player survived removal');
    apply(['player', 'health', {}]);
    const returned = game.getMyEntity();
    if (!returned || returned === player || returned !== game.entities[1]) throw new Error('invalid player re-entry');

    const inventoryMoves = [];
    game.registerWsClient({ isConnected: true, sendMessage: command => inventoryMoves.push(command.data.sequence) });
    const inventory = (slot, inventoryMoveSequence) => game.handleGameUpdate({
      inventoryMoveSequence,
      entities: [{ entityId: 'player', componentId: 'inventory', data: { width: 4, height: 5, items: [{ id: 'a', slot }] } }],
    });
    const previewSlot = () => game.projectInventoryItems(game.getMyEntity().getComponent('inventory').items, 20)[0].slot;
    inventory(0, 0);
    game.handleInventoryMove('a', 19);
    inventory(19, 1);
    game.handleInventoryMove('a', 18); // Still in flight when the portal changes streams.
    game.registerWorld({ environment: 'dungeon' });
    if (game.getEntity('npc') || game.getMyEntity() || game.entities.length) throw new Error('stale world entities');
    apply(['player', 'health', {}]);
    if (!game.getMyEntity() || game.getMyEntity() === returned) throw new Error('invalid player after transfer');
    inventory(19, 1);
    if (previewSlot() !== 19) throw new Error('old inventory preview survived transfer');
    game.handleInventoryMove('a', 17);
    if (inventoryMoves.at(-1) !== 3 || previewSlot() !== 17) throw new Error('inventory move sequence or preview lost after transfer');
    game.handleGameUpdate({ entities: [], inventoryMoveSequence: 3 });
    if (previewSlot() !== 19) throw new Error('destination acknowledgement ignored');
    game.clearSession();
    if (game.getEntity('player') || game.entities.length) throw new Error('stale session entities');
    game.registerWorld({});
    game.registerMyPlayerId('player');
    inventory(19, 0);
    game.handleInventoryMove('a', 18);
    if (inventoryMoves.at(-1) !== 1) throw new Error('inventory sequence survived disconnect');
    game.clearSession();
    const pixelRatio = game.renderer.getPixelRatio();
    game.renderer.dispose();
    return { positions, tile, stationary, moved, count, beforeUnload, moves, unloaded, pixelRatio };
  });
  assert.equal(result.pixelRatio, 1.5);
  for (const position of result.positions) position.forEach((value, axis) => assert.ok(Math.abs(value - result.positions[0][axis]) < 1e-9));
  assert.deepEqual(result.tile, { x: 0, y: 0 });
  assert.equal(result.stationary, 1);
  assert.equal(result.moved, 2);
  assert.deepEqual(errors, []);
  assert.deepEqual(result.moves, Array(2).fill({ type: 'move', data: { x: 1, y: 2 } }));
  assert.equal(result.count, result.beforeUnload + 1);
  assert.equal(result.unloaded, undefined);
  console.log('Performance checks passed: frame cap, tab suspension, camera timing, pixel ratio, terrain picking cache, movement blockers, click feedback and entity lifecycle.');
} finally {
  await browser?.close();
  server.kill();
}
