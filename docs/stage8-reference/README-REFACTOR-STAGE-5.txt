APOTEK SMART POS — MODULAR REFACTOR STAGE 5
===========================================

STAGE GOAL
Event Listener & Resource Lifecycle Management.

WHAT WAS ADDED
- js_lifecycle_manager.html: a small classic-script lifecycle manager loaded after layout and before js_global_core.html.
- ApotekLifecycle API:
  - listen(target, type, handler, options, config)
  - interval(callback, delay, config)
  - timeout(callback, delay, config)
  - observe(observer, scope, key)
  - track(disposer, scope, key)
  - disposeScope(scope)
  - disposeAll()
  - clearKey(key)
  - stats()

RESOURCE OWNERSHIP
- Resources can be assigned to named scopes (app, session, page:<menu>, page-transient).
- Keyed resources prevent duplicate registration.
- disposeScope() releases listeners, timers, observers, and custom cleanup callbacks registered to that scope.
- page() now disposes page:<previousPage> on an actual page transition.
- pagehide releases page-transient resources, while BFCache persisted pagehide is intentionally preserved.

INTEGRATED RESOURCES
Named intervals:
- global-data-revision-poll
- offline-sales-sync
- session-idle-watchdog
- header-clock (pauses work while document is hidden)
- sales-notification-poll

Named listeners:
- user activity listeners (click, keydown, mousemove, touchstart, scroll)
- network online/offline
- barcode viewport resize/scroll and window resize
- barcode queue visibility and online events
- cashier draft beforeunload

Tracked observers:
- inline SVG mutation observer
- medicine badge observer
- searchable-select observer instances
- searchable-select view observer
- summary-bar observer

Logout:
- doLogout() now stops the role-specific sales notification listener to prevent its polling interval continuing after logout.

SAFETY / SCOPE
- API Bridge, authentication/session validation implementation, offline queue processing logic, barcode decoding, camera selection, cashier cart logic, server price/stock verification, FEFO, batch allocation, and transaction posting code were not rewritten.
- Existing global function names and classic-script execution are retained.
- The lifecycle manager is an ownership utility; it does not automatically rewrite all 60+ historical listeners. Existing listeners not yet registered with ApotekLifecycle remain in their previous behavior.
- Page-scoped disposal is ready for feature modules to register transient resources under page:<menu>. Existing permanent observers/listeners are app-scoped and intentionally survive menu navigation.
- Avoid calling disposeAll() during logout: several session-aware polling loops are long-lived and are designed to resume automatically after a later login.

LOAD ORDER
1. js_head / CSS / bootstrap assets
2. layout
3. js_lifecycle_manager
4. js_global_core
5. shared helpers
6. feature modules
7. system health / integrity modules
8. js_runtime_bootstrap (last)

VALIDATION
- 27 active source script blocks parsed.
- 585 top-level function declarations; 585 unique; no duplicate function declarations.
- 25 Apps Script include references; all resolve.
- No unresolved include directive in static bundle.
- HTML ID multiset unchanged vs Stage 4: 559 before and after.
- Inline event handler multiset unchanged vs Stage 4: 429 before and after.
- Code.gs syntax check passed.
- Lifecycle manager smoke test passed: listener dispatch, observer disconnect, scope cleanup (2 resources), zero remaining resources.
- Runtime coordinator smoke test passed: DOMContentLoaded gate, exactly one bootstrap call, exactly one sidebar initialization, READY state.
- Bundle rebuild reproducible.

TEST LIMITATION
These are static parser and isolated smoke tests. No live Apps Script deployment, real browser navigation, iOS/Android camera, scanner popup, offline queue, multi-tenant session, server API, stock, or transaction tests were performed. Test the deployed application before replacing the production version.
