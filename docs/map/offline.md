# Alberta offline map integration handoff

The production entry is [the Alberta map](http://localhost:3001/map/). Open **Download Alberta Map**, then **Download map to device**. Wait for **Map downloaded** before disconnecting. The same settings show the installed version and provide update, repair and removal controls. A cancelled transfer or failed update can be retried from the start.

## Offline coverage

The download includes provincial geography, close-scale road partitions, community search, hospital reference, historical fire seasons, four event workspaces, NBAC perimeters, historical host and evacuated community roles, distance bands and permitted aggregate assistance. The separate Fort McMurray exercise is online-only. Attribution is available under **Offline coverage and licences** and at [the local licence page](http://localhost:3001/map/licences.html). Device position and accuracy stay in page memory. Location availability depends on the device and browser.

Version `map-03-34c4868cf8e5095b` comprises 131 files. The production archive measures 4,125,070 bytes. Its validated geographic contents occupy 14,949,573 bytes. The public catalogue reports the exact size of each deployed build. The qualified build adds 519,190 bytes across eight shell files. Chrome estimated 15,582,191 bytes of origin storage after installation and synchronization. This measurement includes browser overhead and varies by device and report count. [Pack format, checksums and source inventory](packs.md)

## Interfaces

| Interface | Contract |
| --- | --- |
| `/map/sw.js` | The production worker controls `/map/`. The build enumerates and hashes the final HTML, JavaScript, CSS and licence page, including lazy historical views. Authentication, internal notices and general API traffic bypass map caching. |
| `ensureMapWorkerReady({signal})` | Waits for a controlling worker and verifies the complete shell. The pack installer calls it before activation. Development Vite serves the online UI. Use the production build on localhost or HTTPS to test installation. |
| `getAvailablePack`, `getPackStatus`, `installPack`, `subscribePackChanges`, `deletePack` | The installer verifies the archive and every stored member. One Cache Storage pointer publishes the complete version under a writer lock. Update and repair stage a separate copy, requiring space for both versions. Removal deletes downloaded geography. |
| `startOfficialFeedSync()`, `requestOfficialSync()`, `useOfficialFeeds()` | The map starts one shared coordinator per page. Its start function returns a release callback. The hook exposes per-source synchronization, freshness and timestamps. A future integration can consume this UI contract while adding a separately reviewed public feed schema. |
| `/api/map/feeds/{wildfires,perimeters,alerts,orders}/` | Each successful, validated public projection replaces its own snapshot in an IndexedDB transaction. `iap-map-public-feeds-v1` contains `feeds` for snapshots and `attempts` for failures. A failed fetch retains the last successful timestamp and data. |

The coordinator checks on opening, reconnect, foreground return, manual refresh and every five minutes while the map is visible. Checks have a 40-second deadline and one delayed retry after two minutes. Per-feed status distinguishes a successful zero from a failed or unavailable feed. Retrieval age of ten minutes or a failed check marks an earlier result stale. A six-hour limit and source-specific effective/expiry times suppress old hazards. Historical perimeters and assistance retain their historical labels. [Synchronization contract and publisher-specific storage rules](synchronization.md)

The offline projection retains factual report fields, wildfire points and provincial wildfire perimeters. CAP coverage, evacuation-order boundaries and mutual-aid wildfire perimeter geometry are available online. Road restrictions link to 511. Automatic checks run while the map is open and visible. A browser can evict site storage. Reopen online to repair missing files or reinstall after eviction.

The emergency map reads current community submissions from `/api/mutual-aid/map/` while online. This anonymous projection contains approximate points for current requests and available general offers. The map removes those markers when the connection or refresh fails. The service worker caches the public map shell and installed geographic assets. The official-feed store accepts only its four provincial sources.

## Qualification on November 28, 2026

All 86 frontend tests and 45 Django tests passed. The focused offline and synchronization suite passed 28 tests. The focused Django public-feed suite passed 28 tests. The source inventory check verified 136 indexed assets. The local Vite build and isolated Docker production build passed.

The existing Chrome suite passed 18 scenarios with zero JavaScript exceptions. A separate fresh-profile run on the production Docker preview verified the complete pack byte-for-byte. Chrome reopened offline, selected a previously unvisited High Level region, displayed local roads and terrain, and opened all four historical event workspaces and attribution. The four publisher feeds successfully reported zero features during this run. Simulated HTTP 503 failures preserved all four snapshots and timestamps. Restoring connectivity advanced each timestamp automatically. An isolated nonempty wildfire replay was also recovered offline.

Cancellation, corrupt archive, failed version update, insufficient quota, missing-file repair and deletion all passed. Storage inspection after an authenticated request and a simulated device-location grant found only allowlisted cache entries and public records. A separate check verified that the resident application remained outside the map worker's scope.

## Reproduce the checkpoint

From this worktree, confirm that ports 3001 and 5174 are available or belong to the `louis-map` project. The backend is internal to that project.

```sh
docker compose -p louis-map -f docker-compose.map.yml up --build -d
(cd frontend && npm ci && npm test && npm run build)
docker compose -p louis-map -f docker-compose.map.yml exec -T backend python -m pytest -q
node tools/map/smoke.mjs http://localhost:3001/map/
node tools/map/offline-smoke.cjs http://localhost:3001/map/
```

The offline harness uses installed Chrome and Playwright Core 1.62.1. Set `PLAYWRIGHT_CORE` to the absolute path of that Node module when it is installed outside the project. Both browser harnesses accept `CHROME_BIN`. The offline harness creates a fresh disposable browser profile, audits production checksums, exercises install and failure paths, closes Chrome, and reopens the same profile offline. It uses real public feeds and separately labelled browser-only replays. The mobile check uses a 390 × 844 browser viewport. Physical device and Safari behavior require separate qualification.
