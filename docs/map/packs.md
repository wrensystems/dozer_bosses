# Alberta map data packs

The index at `/map-data/alberta/manifest.json` records the 136 published static assets. Each entry records its URL, SHA-256, byte size, measured gzip size, source catalogue, semantic kind and feature count or bounds where applicable. Asset paths resolve against `/map-data/`. Coordinates use west, south, east, north in WGS84. The provincial boundary spans −120.0014°, 48.9967° to −110.0051°, 60.0005°. The backdrop has its own larger geographic extent, while its pixels use Web Mercator.

The manifest version is derived from the full content inventory, source catalogues, pack membership and dynamic endpoint paths. Source catalogues include dates, original licences, processing notes and field limitations. Feature counts apply within a layer. A community can occur in both a reference layer and a research layer; summing feature counts across layers measures storage records.

## Measurements

These ZIPs were built and verified in the worktree on 2026-11-28 for manifest `map-03-34c4868cf8e5095b`. Raw bytes cover the member assets. Each archive also stores its generated `pack.json` and ZIP headers. Gzip sums compress each member individually at level 9. ZIP bytes are measured directly from the output files.

| Export | Assets | Vector features | Raw asset bytes | Gzip sum | ZIP bytes |
| --- | ---: | ---: | ---: | ---: | ---: |
| Alberta Essentials | 12 | 3,249 | 2,675,459 | 1,344,543 | 1,347,370 |
| Full Alberta geography, public infrastructure and research | 130 | 10,402 | 14,873,975 | 4,159,851 | 4,189,059 |
| Fort McMurray regional vector supplement | 23 | 293 | 349,714 | 86,607 | 92,542 |
| Separate Fort McMurray demonstration | 6 | 14 | 1,217,342 | 1,205,757 | 1,207,296 |

Essentials includes the provincial reference geography, communities, terrain and source catalogues. The ten selected hospital reference sites have their own small public infrastructure asset. The 8,766 ordinary public listings are excluded from the deployed map, index and downloads. The original Statistics Canada inventory remains in the reference pack for historical profiles.

The Full Alberta ZIP adds 107 one-degree road partitions and the existing research assets. It includes 311 grouped OSM line features built from 72,818 ways and 542 historical wildfire perimeter features. The previous MAP-02.1 archive measurements were 972,237 bytes for Essentials and 2,651,110 bytes for Full. With the new coverage, both packages remain below the provisional 30 MB Essentials budget.

The region measurement uses `[-112.3382, 56.25, -110.5118, 57.35]`. It retains 280 geographic and research features and 13 grouped road features. The regional package at these source resolutions fits well inside the 10–50 MB target. The separate Fort McMurray demonstration retains its own historical and simulated layers.

The arterial database credits © OpenStreetMap contributors and carries ODbL 1.0. The hospital and healthcare reference catalogue carries the Statistics Canada attribution. Each pack includes the relevant source catalogues. Other source assets retain their original licences and attributions. [OpenStreetMap copyright and attribution](https://www.openstreetmap.org/copyright) · [Open Database Licence](https://opendatacommons.org/licenses/odbl/1-0/)

## Build and verify

Use Python 3.9 or later and Shapely 2. The MAP-03 ZIP exports were measured with Python 3.12.14 and Shapely 2.1.2. Run the base, reference, research and emergency-basemap builders before refreshing this index. The pack builder consumes the published assets and requires no external network or credentials.

```sh
python tools/map/build_packs.py
python tools/map/build_packs.py --check
python tools/map/build_packs.py --check --pack essentials --output .venv/map-packs/response-essentials.zip
python tools/map/build_packs.py --check --pack full --output .venv/map-packs/response-full.zip
python tools/map/build_packs.py --check --pack scenario --output .venv/map-packs/response-scenario.zip
python tools/map/build_packs.py --check --bbox -112.3382 56.25 -110.5118 57.35 --output .venv/map-packs/response-regional.zip
```

The default invocation atomically updates the manifest. `--check` compares its exact bytes with a fresh inventory and fails on a stale manifest, duplicate feature IDs, unlisted assets or a source-catalogue checksum/count mismatch. ZIP generation uses deterministic member order and timestamps, checks every source hash during export, rereads the finished archive and validates every member against its checksum. All ZIPs above reside in ignored scratch storage.

Regional extraction intersects each actual vector geometry with the supplied bounding box. Clipping preserves feature IDs and original properties. A source fire's reported hectares still describe the source incident or perimeter. The export preserves line or polygon dimensions and excludes shapes that only touch the region at a lower-dimensional boundary. Add `--years 2023 2024` to constrain historical layers. The compressed region includes copies of the original catalogues under `source/`, per-geometry-file parent hashes, clipped bounds and clipped counts. Base imagery comes from the Essentials download; research narrative and scenario fixtures are separate downloads. The regional result was independently compared with the source intersections in MAP-02.3. MAP-03 validates package membership, ZIP integrity and member checksums including the removed archive paths.

## Browser download and installation

The production map downloads the full Alberta pack. Each Vite build runs `frontend/offlinePackBuild.mjs` with Node's built-in gzip and SHA-256 implementations. It reads the checked-in geographic inventory, rejects unapproved paths, and verifies each file's length and checksum. The resulting compressed archive and transfer manifest are generated in `dist/map/offline-data/`. A source checkout needs neither the generated archive nor a second geographic database.

The published transfer catalogue is `/map/offline-data/catalog.json`. Its version, asset count, installed payload bytes, compressed archive bytes and content-addressed URLs describe that particular build. The host build of version `map-03-34c4868cf8e5095b` produced a 4,125,070-byte gzip archive containing 14,949,573 bytes across 131 files. The pack adds the 75,598-byte public geographic inventory to the ZIP export's 130 source assets. The application reads sizes from the deployed catalogue, including when the compression library differs. Installed payload size counts cached geographic file bodies. Browser allocation overhead, the application shell, feed snapshots, small transfer manifests and HTTP headers are separate.

Format 1 concatenates the unmodified member bytes in manifest order and gzip-compresses that stream. The server delivers the compressed payload as opaque binary with the suffix `.pack.bin` so the browser can verify the archive bytes before decompression. The Web Crypto API checks the transfer manifest and archive SHA-256. Before storage, the installer compares membership against the embedded geographic inventory and verifies each member's own SHA-256. After writing a member, it rereads the cached response and verifies its digest. It confirms the final key set before publishing.

`frontend/src/map/offline/pack.js` exports `getAvailablePack`, `getPackStatus`, `installPack({signal, onProgress})`, `deletePack` and `subscribePackChanges`. The installer requests a verified shell from `ensureMapWorkerReady`. A Web Lock serializes installations and deletions across tabs. Each download stages into a fresh `iapgo-map-pack-data-v1-<uuid>` cache. A single Cache Storage write publishes the complete active record under `/map/offline/active-pack` in `iapgo-map-pack-state-v1`. Readers resolve that pointer before reading. Browser tabs receive a change broadcast after activation or removal. No private responses, identity tokens, household coordinates, ordinary business listings or third-party raw records belong in the approved static pack. Map requests use same-origin, credential-free archive downloads with bounded time and byte limits.

A failed installation or cancellation leaves the previous complete cache available. A new installation reclaims abandoned stages and checks the storage estimate if the browser exposes it. A write-time quota error has the same rollback path. An intentional retry downloads the archive again. Opening the map checks that active cache keys are present and flags missing files for repair. Remove downloaded map clears the pack pointer, data caches and orphan stages. The separately scoped shell and public feed snapshots have their own lifecycles. Browser-managed site-data eviction and user clearing of browser data can remove stored content.

The full pack covers the Alberta emergency and historical views. The Fort McMurray demonstration is a separate ZIP export. Four public feed endpoints have independent synchronization and freshness rules. [Live feed rights and timing](feeds.md)
