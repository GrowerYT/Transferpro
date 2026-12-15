# Retail Tycoon — Verified Invariants & Lessons

1. **Atomic Reservations Prevent Stock Deletion & Overselling**:
   - Customers decrement `slot.qty` atomically on pick; abandoned queues or unreachable exits call `returnCustomerBasketSafely` (origin display -> compatible rack -> `receivingBuffer`).
   - Stockers reserve both `sourceRack.reservedOutBySku` and `displaySlot.incomingStockerQty` simultaneously; cancelling/moving/selling a fixture releases or migrates reservations via `prepareFixtureRemovalOrMove` / `cleanupActorsReferencingFixture`.
2. **Pre-Dispatch Cancellation & Grant Anti-Exploit**:
   - Orders can cancel for a 100% refund only in `'ordered'` or `'processing'` status; `'dispatched'` blocks cancellation.
   - `claimRecoveryGrant` requires `cashCents < 5000`, `!recoveryGrantUsedToday`, AND `getRefundableInTransitCents(state) === 0` so players cannot park cash in cancellable orders to farm grants.
3. **Room Topology & Pathing Caching**:
   - `detectRooms` splits on both `wall` and `door` edges; the entrance vestibule room is locked to `'retail'`.
   - `validateEdgeEdit` blocks removing a wall if doing so merges incompatible `retail` and `storage` fixtures or merges storage racks into the entrance room.
   - Employees encountering unreachable Storage Racks enter `'blocked_idle'` cached by `topologyVersion` so unreachable layouts do not run repeated BFS ticks.
4. **Software WebGL Stability**:
   - Headless/software renderers (`SwiftShader`, `llvmpipe`, `softpipe`) force `'low'` quality, `dpr = 1`, and `WebGL2` `fenceSync` + `80ms` `afterDraw` pacing in `RetailSceneEngine`.
5. **Migration & Reconciliation Safety**:
   - `reconcileLoadedState` clamps all SKU prices, strips invalid SKU IDs, recalculates `reservedIncomingUnits` strictly from active `orders[].rackAllocations`, and preserves `retail_tycoon_save_v1_backup`.
