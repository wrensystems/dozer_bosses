# MAP-02.1 review · Alberta emergency map

The [production preview](http://localhost:3001/map/) and [development preview](http://localhost:5174/map/) run under the isolated Compose project `louis-map`. Alberta is the default. The map-view selector also opens the approved [Fort McMurray demonstration](http://localhost:3001/map/?scenario=fort-mcmurray). The independent entry remains accessible during a Django evacuation notice.

Browser qualification screenshots were generated locally under `artifacts/`.

## Map capabilities

Search 1,659 distinct community, administrative and research locations, 904 public healthcare listings, numbered routes, geographic features and wildfire records. Community profiles show the published classification and coordinates, nearby directory facilities with straight-line distances, historical fires within 25 km for the selected season, and reported wildfire points within 50 km when a snapshot is available. Source-matched research adds historical roles, distance bands, event-level aid counts and Jasper search attention. Related places with different positions or classifications retain separate identities.

The map supports pan and zoom, independently selectable layers, year-filtered historical records and opt-in device location with an accuracy circle. Changing a layer preserves the selected feature and map position. Official fire locations, official perimeters, Alberta Emergency Alerts and internal evacuation notices are individually identified. The provincial view contains genuine geographic records. The separate exercise contains the six synthetic resource sites and two approximate mutual-aid requests from the approved prototype.

## Source inventory

| Input | Integrated result and scope |
|---|---|
| Supplied Alberta fire seasons, 2021–2025 | 6,257 source rows and 6,257 historical locations. Coverage follows the Forest Protection Area. Missing or unusable start dates stay unknown. |
| Seven supplied perimeter extracts | 1,654 input features yielded 542 distinct Alberta-intersecting geometries for 530 NBAC fire IDs. Selections contain 263 geometries for 2023, 169 for 2024 and 110 for 2025. The processor compared geometry as well as ID, clipped 12 boundary crossings and retained source areas. |
| Supplied community and fire-distance research | 113 community rows and 106 distance rows. The map retains 43 supported Alberta observations and their research IDs. Of these, 37 join to nearby official namesakes and six retain separate identities. Fifty-eight rows refer to other events. Twelve Alberta-event rows had an unreliable geographic match or an out-of-province position. These have a documented exclusion reason. |
| Supplied mutual-aid research | 147 of 208 records relate to four Alberta events. Their event-level counts are 15, 2, 125 and 5. These are counts of sampled public records across each event. Raw posts, names, contacts, paraphrases and private locations stay out of the map. |
| Supplied Jasper attention and aid terms | 109 daily observations of three province-wide Google Trends series and six aid-query coverage records. Profiles summarize the original indices and query coverage. Event sampling and search attention cannot establish household demand or future risk. |
| NRCan and Indigenous geographic references | 1,605 CGNDB locations from the November 2026 Alberta extract, including eight Métis Settlements matched to provincial codes. A further 48 ISC administrative points represent office or reference locations. |
| Statistics Canada ODHF v2.0 | 904 Alberta facilities from 22,154 national records. Released September 24, 2026. The build transformed 901 points from EPSG:3347 and selected interior points for three facility polygons. Provider and source classifications are retained, including 21 hospitals, 21 health centres and 35 clinics. |
| Geographic context | One Alberta outline, 79 selected rural or specialized municipal boundaries, 389 numbered road routes, seven road ferries and 206 mapped water features. The local NRCan raster provides orientation. Road and hydrography archives date to 2019. |
| Official reports | Alberta Wildfire active point layers 0, 1 and 8 and perimeter layers 4 and 5. Alberta Emergency Alert uses official CAP data. The backend validates complete snapshots. Each of the three production snapshots retrieved at approximately 11:02 a.m. MST on November 28, 2026 contained zero published features. |

All seven supplied research groups contributed. Geographic exclusions, exact source filenames, transformations, record keys and redistribution terms are documented in the [research inventory](research.md). Government geographic sources use the applicable Canadian or Alberta Open Government Licence. The supplied mutual-aid material permits sharing aggregate research findings. The attention series carries Google Trends attribution. Official-feed terms and provider coverage are documented separately. [Public reference sources](reference.md) · [Base geography](geography.md) · [Official feeds](feeds.md)

## Size and offline preparation

The supplied package occupied **581,089,282 bytes** across 17 research and documentation files. The derived research release occupies **7,596,251 bytes** with its catalogue. The provincial base layers and catalogue occupy **1,501,476 bytes**. Reference communities, facilities and their catalogue occupy **774,254 bytes**. Supplementary source inputs include the 22,585,060-byte CanVec transport archive, 5,945,417-byte hydrography archive and 2,292,416-byte national healthcare archive. Processing archives are outside Git.

| Measured export | Uncompressed asset bytes | ZIP bytes |
|---|---:|---:|
| Alberta Essentials | 2,275,730 | 972,237 |
| Full provincial release at the implemented scales | 9,871,981 | 2,651,110 |
| Clipped Fort McMurray regional vector supplement | 256,032 | 64,049 |
| Independent Fort McMurray demonstration | 1,217,342 | 1,207,297 |

The pack builder verifies source files, clips regional geometry and writes content checksums. The versioned manifest indexes 26 assets across the two map views. The ZIPs are engineering measurements in ignored scratch storage. These measurements cover static data. Detailed street-scale cartography and retained official snapshots will change the device storage budget. [Pack measurements and reproduction](packs.md) · [Manifest](../../frontend/public/map-data/alberta/manifest.json)

## Verification

| Check | Observed result |
|---|---|
| Focused frontend suites | 17 passed |
| Full frontend suite | 44 passed in 12 files |
| Django in the isolated container | 36 passed. Django system check reported zero issues. |
| Production Vite build | Both app and map HTML entries built. The map JS chunk was 58.37 kB gzip. |
| Asset integrity | All 26 production HTTP assets matched the manifest sizes and SHA-256 values. All five base-geography assets and all 11 supplied-research outputs reproduced with matching checksums. |
| Browser smoke | Development and production passed in Chrome at 1440×960 and 390×844. Checks covered pan, zoom, extent reset, real community and healthcare search, historical season changes, feature details, retained selection, provenance, geolocation grant/denial, the simulation and an injected official-feed 503. |
| Active notice | A temporary notice in the isolated Django database was returned by both origins and displayed alongside the working production map. The test removed its own notice. |
| Performance | Final localhost production smoke observed local content ready at 196 ms desktop and 132 ms mobile-width. Each overview had 45 map DOM descendants, one Canvas and 12 geographic labels. All 83 HTTP requests across the multi-navigation test used the app origin. These observations use desktop hardware and browser emulation. |
| Isolation | The application worktree stayed on local `louis-map` at `4ac80eca1cb2e676794774e0b0d9225dcfff756d`. Docker exposed only frontend ports 3001 and 5174 for this project. The backend remained internal. |

## Files and review scope

The province interface and renderer live in [the map module](../../frontend/src/map/province/). [AtlasWorkspace](../../frontend/src/map/AtlasWorkspace.jsx) selects the province or the existing demonstration. The [Django mapping app](../../backend/apps/mapping/) owns the three public endpoints under `/api/map/feeds/`. Province data files and provenance are under [alberta/](../../frontend/public/map-data/alberta/). [Build and smoke tools](../../tools/map/) reproduce the local assets, packs and browser checks. [Compose configuration](../../docker-compose.map.yml) keeps this workstream isolated.

The baseline also contains the earlier uncommitted MAP-01/02 work. Relative to HEAD the cumulative tracked diff is seven files, 25 insertions and four deletions. The worktree also has 69 untracked files covering implementation, tests, geographic assets, screenshots and documentation. Shared application navigation has no diff. The branch is local and uncommitted for review.

## Remaining gaps and next batches

- **Public operational coverage.** Provider coverage is uneven, particularly outside Calgary and Edmonton. A directory listing establishes a documented location. Opening hours, receiving capacity, emergency-department status and announced reception centres require independent sources. Alberta Wildfire jurisdiction and the supplied historical perimeter selections leave gaps.
- **Parallel and external integrations.** Production mutual-aid requests await the producer-owned public feed. The map continues to use the privacy-safe contract in the Fort McMurray scenario. An authorized 511 API key and confirmed reuse terms are needed for road conditions.
- **MAP-03.** Install the shell and selected packs into staged Cache Storage and IndexedDB, verify each checksum, switch versions atomically and test quota exhaustion, cancellation and a cold offline launch on physical phones.
- **MAP-04.** Revalidate each feed independently on reconnection and foregrounding. Persist successful retrieval separately from observation time, enforce alert expiry and retention, and display last successful synchronization, stale and unavailable states when a device restarts offline.
