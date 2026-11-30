#!/usr/bin/env node
'use strict';
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '..');
const bundlePath = path.join(root, 'dist/pwa/index.bundle.html');
const lifecyclePath = path.join(root, 'src/runtime/lifecycle/js_lifecycle_manager.html');
const corePath = path.join(root, 'src/runtime/legacy-core/js_global_core.html');
const bundle = fs.readFileSync(bundlePath, 'utf8');
const lifecycle = fs.readFileSync(lifecyclePath, 'utf8');
const core = fs.readFileSync(corePath, 'utf8');
function assert(ok, message) { if (!ok) throw new Error(message); }

assert(lifecycle.includes('global.APOTEK_LIFECYCLE=global.ApotekLifecycle'),
  'Lifecycle compatibility alias is missing.');
assert(/if\(global\.ApotekLifecycle && global\.ApotekLifecycle\.version >= 1\)\{[\s\S]*?exposeLegacyLifecycleAlias_\(\);[\s\S]*?return;/.test(lifecycle),
  'Lifecycle idempotent path does not publish the compatibility alias.');
assert(core.indexOf('let FEATURE_ACCESS={};') >= 0, 'FEATURE_ACCESS state is missing.');
assert(core.indexOf('let FEATURE_ACCESS={};') < core.indexOf('function applyAdminMenuVisibility()'),
  'FEATURE_ACCESS must be initialized before sidebar functions.');
assert(core.indexOf('let FEATURE_ACCESS_READY=false;') < core.indexOf('function applyAdminMenuVisibility()'),
  'FEATURE_ACCESS_READY must be initialized before sidebar functions.');
const aliasPos = bundle.indexOf('global.APOTEK_LIFECYCLE=global.ApotekLifecycle');
const corePos = bundle.indexOf('const APOTEK_PWA_MODE');
const accessPos = bundle.indexOf('let FEATURE_ACCESS={};');
const sidebarPos = bundle.indexOf('function applyAdminMenuVisibility()');
const bootstrapPos = bundle.indexOf('function startRuntimeBootstrap_()');
assert(aliasPos >= 0 && aliasPos < corePos, 'Lifecycle alias must load before legacy core.');
assert(accessPos > corePos && accessPos < sidebarPos, 'Feature access state must precede sidebar usage.');
assert(bootstrapPos > sidebarPos, 'Runtime bootstrap must follow core/sidebar definitions.');
console.log('M6.1 RUNTIME INITIALIZATION SMOKE: PASS');
console.log(' - Lifecycle legacy alias published before core execution');
console.log(' - FEATURE_ACCESS state initialized before sidebar callbacks');
console.log(' - Runtime bootstrap remains after core definitions');
