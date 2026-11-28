# Supplied research for the Alberta map

The Wildfire Collective Hackathon package, documented by Ramneet Hunjan on November 24, 2026, contains 17 research files totalling 581,089,282 bytes, excluding Finder metadata. It was read from the supplied November 28 folder. The publisher's original retrieval timestamps are unavailable. The context build is dated November 22, 2026 at 02:24:50 UTC and the Google Trends extraction August 28, 2026 at 19:50:14 UTC. The map publishes geographic derivatives and event-level findings. The source files stay in the original folder.

## Inventory

| Supplied file in the package | Records | Bytes | Use |
| --- | ---: | ---: | --- |
| wildfire_mutual_aid_wcan_2021_2026.csv | 208 | 103,621 | Four historical event samples with 147 records, including 143 aid-bearing records |
| context/ab_wildfire_season_2021_2025.csv | 6,257 | 433,222 | All ignition-area points, partitioned by detection year |
| context/communities.csv | 113 | 10,058 | 43 verified representative-point matches from 55 Alberta-event entries |
| context/community_fire_distance.csv | 106 | 8,406 | Original proximity bands for those same 43 matches |
| context/perimeters_ab_2023_spring.geojson | 460 | 318,077,840 | Spatial selection and deduplication |
| context/perimeters_ab_2024_fortmcmurray.geojson | 158 | 62,628,879 | Spatial selection and deduplication |
| context/perimeters_ab_2024_jasper.geojson | 359 | 15,232,388 | Spatial selection and deduplication |
| context/perimeters_ab_2025_north.geojson | 110 | 17,885,709 | Spatial selection and deduplication |
| context/perimeters_bc_2021_lytton.geojson | 229 | 8,257,132 | Checked for Alberta intersections |
| context/perimeters_bc_2023_okanagan_shuswap.geojson | 117 | 4,743,867 | Checked for Alberta intersections |
| context/perimeters_sk_2025_north.geojson | 221 | 153,147,180 | Checked for Alberta intersections |
| context/jasper_search_attention.csv | 109 | 2,684 | Three daily Alberta search-interest series |
| context/jasper_search_aid_term_coverage.csv | 6 | 209 | Original six-term query coverage, peak and days with signal |
| context/SOURCES.json | 1 document | 2,015 | Input counts, upstream sources, licences and gazetteer caveat |
| context/SEARCH_NOTES.json | 1 document | 716 | Window, geography, extraction and interpretation |
| Wildfire Mutual Aid Dataset — Data Sources.pdf | 7 pages | 212,865 | Methods, provenance, licences, coverage and participant obligations |
| Wildfire Mutual Aid Dataset — Data Dictionary.pdf | 6 pages | 342,491 | Columns, coding, validation and disclosure control |

Source schemas were inspected directly. The aid CSV covers dataset and event IDs, coding tier, event assignment, province, platform/source, date/week, origin/destination regions and evidence, keyword groups, engagement/reply/text-length buckets, generalisation and paraphrase flags, direction, aid categories, actor and beneficiary, organisation/animal flags, urgency, confidence and paraphrase. The builder reads only the event ID, province label, direction and pipe-delimited aid types for its aggregates. Fire rows supply year, fire number, final area, size class, start date, cause, latitude and longitude. Place rows include source community, province, event, role, geographic coordinates, matched name, gazetteer name and feature type. Distance rows include place, event, province, role, coordinates, point type, kilometres and distance band.

The perimeter schema contains year, national fire ID, source products/method, cause, hotspot and agency dates, capture date, polygon and adjusted hectares, adjustment flag, administering agency and division, prescribed-fire indicator, version and GID. The public map retains the GID, source polygon area and capture date where present. Search inputs contain date, region and three named index columns, or term, coverage flag, peak and days with signal.

## Sources, methods and limitations

**Historical ignition locations.** The Government of Alberta CSV covers the provincial Forest Protection Area. The historical source records the fire number, detection year, confirmed ignition-area GPS position and reported final area burned. The Jasper Complex on federal land is outside this series. The supplied CSV expresses coordinates as geographic decimal degrees without an explicit datum field. The builder validates each longitude/latitude pair and its Alberta footprint and emits longitude first for WGS84 display. An incident's start may precede its detection year. All 6,257 records have unique year/fire-number pairs. Of their start dates, 149 are absent and three give implausible years (0220, 0240 and 1021). These dates are null in the output. Historical points and polygons use separate source identifiers. [Supplied provincial source](https://open.alberta.ca/dataset/a221e7a0-4f46-4be7-9c5a-e29de9a3447e/resource/80480824-0c50-456c-9723-f9d4fc136141/download/fp-historical-wildfire-data-2006-2025.csv) · [Provincial field dictionary](https://open.alberta.ca/dataset/a221e7a0-4f46-4be7-9c5a-e29de9a3447e/resource/1b635b8b-a937-4be4-857e-8aeef77365d2/download/fp-historical-wildfire-data-dictionary-2006-2023.pdf) · [Open Government Licence – Alberta](https://open.alberta.ca/licence)

**Historical burned areas.** Natural Resources Canada's National Burned Area Composite (NBAC) combines satellite and agency mapping. All seven supplied geographic extracts identify OGC CRS84, longitude first, version 20260513. Each feature was tested for intersection with Alberta's boundary, including features from files named for other provinces. The same GID can have distinct agency geometries. A combined original GID and geometry fingerprint removes 135 exact repeated polygon records across the selection windows. Of 1,519 distinct geometries, 542 for 530 national fire IDs intersect Alberta. Twelve features cross the generalized boundary and are clipped to it before display. Small slivers along a provincial border reflect the precision of those source boundaries. One invalid input geometry was repaired. The reported hectares field always refers to the full source polygon, including its out-of-province portion. Each feature preserves the names of source selection windows. The membership of a window has no incident-level attribution value. This selection of annual burns covers only supplied windows and omits other parts of Alberta. There is no supplied Alberta perimeter coverage for 2021 or 2022. [NRCan methodology](https://natural-resources.canada.ca/climate-change/climate-change-impacts-forests/disturbance-monitoring) · [NBAC downloads](https://cwfis.cfs.nrcan.gc.ca/downloads/nbac/) · [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada)

For display, polygons are projected into Alberta 10-TM Forest (EPSG:3400). Douglas–Peucker simplification starts at the smaller of 100 m and the square root of the feature's planar area divided by 15. The tolerance decreases until change in geometric area falls within 5%. This cartographic generalisation can omit small islands and holes. The output is transformed back to WGS84, snapped to a 0.00001° grid or finer with an area check, oriented and validated. Display area is never used for the source area field. The test of spatial inclusion uses the source geometry before simplification. For boundary-crossing features the area check uses the Alberta portion.

**Research places and proximity.** The supplied research event IDs and original community labels form the composite key. These keys are retained in each observation and in the withheld-match register. For an Alberta event the builder accepts the source match only when the named place was the actual search target, its gazetteer feature type is consistent and its representative point is inside the province. This leaves 42 settlement/administrative records and one separately classified park reference. There are 58 non-Alberta-event source entries. Twelve further place and distance matches are excluded from map geometry. Their event roles and source labels remain inspectable in the context file.

| Reason | Source names affected |
| --- | --- |
| Proxy returned the containing or neighbouring place | Whitefish River, Aitkameg, Abasand, Beacon Hill, Grayling Terrace |
| Community matched to a watercourse or lake | Prairie Creek, McBride, Loon River First Nation |
| Valid host point outside the Alberta boundary | Valemount, Prince George, Dunster, Tete Jaune Cache |

Only original distance bands are carried forward. They describe the distance from the representative point to a mapped burn in the source event selection. An administrative-area point can be kilometres from its townsite. Jasper's representative point is about 7 km from its townsite, so its 0–25 km band is the suitable display resolution. The source's host and evacuated roles refer to that past event. Neither role is a current notice. The 2026 Summerland study event has no supplied NBAC perimeter or derived distance observations. [Canadian Geographical Names Database](https://geonames.nrcan.gc.ca/search-place-names/search.php?lang=en) · [Open Government Licence – Canada](https://open.canada.ca/en/open-government-licence-canada)

**Historical assistance.** The November 24, 2026 Wildfire Collective Hackathon mutual-aid release contains 208 sampled public posts, comments, videos or articles. Four Alberta event IDs account for 147 records. Independently, 147 rows carry the AB province label, but these two sets differ by two rows. The event identifier controls membership here. The four directions in the Data Dictionary that qualify as aid-bearing are offer, request, coordination and reports_on_aid. This gives 143 records across the four Alberta events. Four records coded both are excluded from assistance pattern counts. The catalogue retains both denominators. Records do not represent a headcount or an estimate of requests for assistance.

| Study event and source window | Sampled / aid-bearing | Historical roles (evacuated / host) | Mapped roles (evacuated / host) | NBAC geometries in supplied selection after Alberta clipping |
| --- | ---: | ---: | ---: | ---: |
| Alberta spring, May–July 2023 | 15 / 15 | 16 / 11 | 14 / 11 | 263 |
| Fort McMurray, May–June 2024 | 2 / 2 | 5 / 3 | 1 / 3 | 137 |
| Jasper, July–October 2024 | 125 / 122 | 5 / 7 | 5 / 2 | 65 |
| Northern Alberta, May–August 2025 | 5 / 4 | 7 / 1 | 6 / 1 | 110 |

The month-level windows come from page 1 of the supplied Data Sources PDF. The windows represent the scope of each study. Exact evacuation-order dates are unavailable in that table. Jasper's NBAC selection includes federal land. The 2024 windows intersect, so one geometry can belong to both supplied selections. Year-level display assets retain the original membership array and one copy of each unique fire/polygon pair. Geometric proximity alone cannot establish the identity of a particular fire.

The selected event extent is the bounding box of its mapped evacuated and host community points. The 33 historically evacuated and 22 historically designated host community-event records include 26 evacuated and 17 host positions suitable for the Alberta map. All twelve unmatched or out-of-province source labels retain their historical roles in the event register. The four valid out-of-province hosts also retain their original distance bands. Eight mismatched or water-feature results have no reliable community position or attached band. The event summary's band counts describe its mapped community points only.

Each assistance pattern counts eligible records with at least one of the group’s source codes. A record can contribute to several categories. Only one-dimensional event totals are published. Fort McMurray has two eligible sample records with one mention each for accommodation, food/water and transportation. These small counts have substantial sampling uncertainty. For Jasper, 59 of the 122 eligible records mention information/navigation and 44 mention accommodation. Neither the eligibility totals nor the category counts describe current needs.

The operational categories cover eleven forms of assistance. The historical summaries also preserve employment, emotional/social support and other assistance when the researchers coded them. Medical includes medical_health and chronic_care_medication. Transportation combines transportation and accessible_transport. Essential supplies combines supplies_goods, equipment_tools and in_kind_donation. Each other category follows its own source code.

The researchers used approved APIs and permitted public fetches. Facebook, TikTok, private channels and certain regional news outlets are outside the sample. Event attribution can derive from the collection context. Relevance was hand-checked on 32 records, including ten positives. Individual model-generated aid labels were not independently validated. The dictionary gives examples from an older release, including a zero Fort McMurray count. The current figures come directly from the actual CSV. The research-only release permits aggregated findings. No individual aid IDs, text, paraphrases, dates, accounts, locations or cross-tabulations are distributed.

**Jasper search attention.** Google Trends was sampled with pytrends 4.9.2 for Alberta (CA-AB), July 15 through October 31, 2024. The 109 daily rows cover “Jasper wildfire,” “Jasper Alberta” and “Jasper evacuation.” Their observed peaks were 100, 51 and 26, with 24, 43 and four days of signal respectively. The six aid-term checks yielded four below the reporting threshold and two with one day of signal. Index values express relative interest across Alberta during this window. The data do not support estimates of actual searches, local aid-seeking or comparisons across disasters. No individual-level search data is included. [Google Trends](https://trends.google.com/trends/) · [Google's reuse and attribution instructions](https://support.google.com/trends/answer/4365538) · [Index methodology](https://support.google.com/trends/answer/4365533)

## Public files and offline planning

`frontend/public/map-data/alberta/research/catalog.json` lists version, sources, coverage, full input inventory with SHA-256, source timestamps and checksums, byte counts, counts and WGS84 bounding boxes for each published asset. Extents are west, south, east, north. Gzip numbers are measured per-file estimates with level 9 and a zero gzip timestamp. Actual transfer size depends on server compression.

| Asset | Count | Bytes | Gzip bytes |
| --- | ---: | ---: | ---: |
| Research place features, including park | 43 | 17,464 | 2,167 |
| Research context (event summaries, withheld matches, search statistics) | 4 events | 11,234 | 2,433 |
| Historical fire origins, 2021 | 1,342 | 403,426 | 31,691 |
| Historical fire origins, 2022 | 1,276 | 383,171 | 29,959 |
| Historical fire origins, 2023 | 1,132 | 340,510 | 27,409 |
| Historical fire origins, 2024 | 1,230 | 369,779 | 29,358 |
| Historical fire origins, 2025 | 1,277 | 384,358 | 31,036 |
| NBAC perimeters, 2023 | 263 | 4,274,695 | 1,148,452 |
| NBAC perimeters, 2024 | 169 | 720,328 | 188,536 |
| NBAC perimeters, 2025 | 110 | 687,209 | 183,077 |

The ten data files total 7,592,174 bytes or 1,674,118 bytes compressed individually. The catalogue adds 10,757 bytes for a total of 7,602,931 bytes. The Full pack includes the research assets. The interactive historical view can load the two geographic assets for a selected year on demand. The largest contains 190,719 generalized coordinate positions in 263 features. Future regional packs can select features by spatial intersection and preserve the same identifiers for de-duplication across pack boundaries.

## Reproduction

From the worktree root, use a separate Python 3.12 environment for the builder. Run the existing base-geography builder first to create the checked-in provincial boundary if necessary.

```sh
python -m pip install 'shapely==2.1.2' 'pyproj==3.7.2' 'ijson==3.4.0.post0'
python tools/map/build_research.py "$RESEARCH_INPUT_DIR"
```

The build stages all outputs, validates original CRS declarations, metadata row counts, observation joins, unique feature IDs and nonempty valid published geometries, then installs the catalogue last. The public input inventory allows later rebuilds to detect changed upstream files. Dates without an upstream publication or retrieval timestamp are left unknown. `--output` supports checking an independent rebuild without touching the published assets.

## Verification of this release

An independent source-to-output check re-read all seven perimeter extracts and verified every included geometry fingerprint, source-window membership and area against the corresponding Alberta portion. All 542 polygon features pass. The maximum observed area change is 4.973% and the median is 1.496%. The selected source geometries after boundary clipping contain 7,685,186 coordinate positions, compared with 250,573 in the display files. All asset lengths, checksums, extents, event totals, place-distance joins, daily index lengths and exclusion of sensitive aid fields passed. A second build into a separate directory produced 11 byte-identical output files. Malformed CSV headers and rows, out-of-range and nonfinite coordinates, repeated public IDs and unexpected projected input CRS were rejected in error-path checks.
