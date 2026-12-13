import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arcNetworkForRoute, networks, workspaceEscrow, workspacePath } from '../src/networks.js';
import sharedArc from '../src/shared-arc.json' with { type: 'json' };

test('both roles open the deployed shared Mainnet escrow without setup', () => {
  assert.equal(sharedArc.chainId, 5042);
  assert.match(sharedArc.address, /^0x[0-9a-f]{40}$/i);
  assert.match(sharedArc.transactionHash, /^0x[0-9a-f]{64}$/i);
  for (const query of ['', 'view=client', 'view=freelancer', 'setup=1']) {
    const selection = workspaceEscrow(arcNetworkForRoute('/app?' + query), new URLSearchParams(query));
    assert.deepEqual(selection, { address: sharedArc.address, conflict: false });
  }
});

test('new sessions and role-specific workspaces start on Arc Mainnet', () => {
  for (const route of ['', '/app', '/app?view=client', '/app?view=freelancer', '/app?setup=1']) {
    assert.equal(networks[arcNetworkForRoute(route)].arcId, 5042);
  }
});

test('switching networks and opening a project preserve the chosen chain', () => {
  for (const network of ['mainnet', 'testnet']) {
    const dashboard = workspacePath(network);
    assert.equal(dashboard, '#/app?network=' + network);
    assert.equal(arcNetworkForRoute(dashboard.slice(1)), network);
    const invite = workspacePath(network, '0x1234', 0n, 0, 'client');
    assert.equal(invite, '#/app/0?network=' + network + '&escrow=0x1234&milestone=0&view=client');
    assert.equal(arcNetworkForRoute(invite.slice(1)), network);
  }
});

test('older links never move a Testnet project onto Mainnet', () => {
  for (const route of ['/app/0', '/app/15?escrow=0x1234&milestone=1', '/app?escrow=0x1234&view=client']) {
    assert.equal(arcNetworkForRoute(route), 'testnet');
  }
  assert.equal(arcNetworkForRoute('/app/15?network=mainnet&escrow=0x1234'), 'mainnet');
});

test('shared escrow selection ignores setup flags and blocks other Mainnet contracts', () => {
  const config = { escrow: '', defaultEscrow: '0xabc' };
  const resolve = query => workspaceEscrow('mainnet', new URLSearchParams(query), config);
  for (const query of ['', 'setup=1', 'escrow=0xABC']) {
    assert.deepEqual(resolve(query), { address: '0xabc', conflict: false });
  }
  assert.deepEqual(resolve('escrow=0xdef'), { address: '', conflict: true });
  config.escrow = '0xdef';
  assert.equal(resolve('').address, '0xdef');
  config.escrow = config.defaultEscrow = '';
  assert.equal(resolve('').address, '');
  assert.equal(resolve('escrow=0xabc').address, '');
  assert.equal(workspaceEscrow('testnet', new URLSearchParams('escrow=0xabc')).address, '0xabc');
});
