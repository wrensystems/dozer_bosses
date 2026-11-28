# Alberta public emergency feeds

The map reads four independent, same-origin Django endpoints. Each route is read-only and anonymous. Its only inputs are the fixed provincial services below. Existing evacuation notices continue to use the separate application route `/api/notices/active/`.

| Route | Publisher and content | Verified retrieval, UTC, 2026-11-28 |
| --- | --- | --- |
| `/api/map/feeds/wildfires/` | Government of Alberta, Alberta Wildfire. Active provincial, mutual-aid and municipal fire locations. | 17:17:22, 0 features |
| `/api/map/feeds/perimeters/` | Government of Alberta, Alberta Wildfire. Active provincial and mutual-aid wildfire perimeters. | 17:17:22, 0 features |
| `/api/map/feeds/orders/` | Alberta Emergency Management Agency, municipality-issued evacuation order boundaries. | 17:17:22, 0 features |
| `/api/map/feeds/alerts/` | Government of Alberta, Alberta Emergency Alert, with individual CAP issuing authorities. | 17:17:21, 0 features. Publisher Atom timestamp 17:06:02. |

These are observations of the returned inventories at retrieval. Municipal reporting coverage varies. A published wildfire point can lack a perimeter. Emergency alert administrators determine which situations warrant a warning. A blank map cannot establish conditions or safety at a location. [Wildfire status](https://www.alberta.ca/wildfire-status) · [Emergency alerts](https://www.alberta.ca/about-emergency-alerts)

## Why the previous emergency view had no wildfire markers

On November 28 at 17:15 UTC the raw service reported zero features in each active layer. The running production preview returned successful cached snapshots with zero wildfire locations and perimeters. The separate inactive inventories contained 59 turned-over or assistance-ended locations, 834 extinguished locations, 284 inactive or extinguished municipal locations, five assistance-ended perimeters and 118 extinguished perimeters. These counts describe service features; a wildfire can have both a location and a perimeter. Checking historical or inactive layers can therefore produce an apparently populated map on a day with a genuinely empty active inventory. The map keeps those layers separate.

The previous map already enabled live wildfire points, perimeters and CAP alerts at provincial zoom. Its generic circle/cluster symbols, numerous geography overlays and background labels gave little prominence to emergency information, while actual empty feeds left only geographic content on the map. The verified absence of points at this check came from the source inventories. The independent fresh-response checks below used the normal Django HTTP handlers, including each feed’s validation and caching.

| Source | Fresh request elapsed | Subsequent request |
| --- | ---: | --- |
| Wildfire points | 1.88 s | HTTP 200 cached |
| Wildfire perimeters | 1.25 s | HTTP 200 cached |
| AEA CAP alerts | 0.41 s | HTTP 200 cached |
| AEMA evacuation orders | 1.50 s | HTTP 200 cached |

These wall-clock timings are from the host on November 28, 2026 with parallel test-client requests. They include network fetches. Each source can independently become stale or unavailable.

## Wildfire service

The Alberta Fire Status by Category Group MapServer, ArcGIS Server 11.3, exposes ten layers. The map consumes active point layers 0, 1 and 8 and polygon layers 4 and 5. Alberta Wildfire's own jurisdiction covers the Forest Protection Area. The separate assistance layers cover incidents to which it lends support. Municipal reports supply points. Layers 2, 3, 6, 7 and 9 contain turned-over, extinguished, assistance-ended or otherwise inactive fires. The historical map uses the independent research assets. [Service directory and field schemas](https://geospatial.alberta.ca/mimas/rest/services/wildfire/alberta_fire_status_by_category_group/MapServer/layers) · [Provincial wildfire data](https://www.alberta.ca/wildfire-maps-and-data)

Each query requests the complete ArcGIS object-ID inventory. A null or empty inventory must also yield an explicit zero count. The adapter sorts IDs and asks for up to 50 per request, checks every ID against the requested page and rejects missing, repeated or malformed features. It requests GeoJSON in EPSG:4326 longitude–latitude. Perimeter queries request a display tolerance of 0.00015 degrees, approximately 17 metres north–south. The adapter retries with the original geometry if a simplified page fails validation. A partial layer invalidates that feed's refresh. Explicit inactive statuses are also suppressed if an incident changes classification between the ID query and the page read. The optional `observation_type` identifies what the source timestamp actually measures. Perimeter-specific geometry and capture dates were checked against a real extinguished record outside the current feed. The municipality and provincial fire point schema were checked the same way.

| Property | Provincial and mutual-aid points | Municipal points | Perimeters |
| --- | --- | --- | --- |
| `incident_id` | LABEL, fallback FIRE_NUMBER | MRFireNumber | FireNumber |
| `status` | FIRE_STATUS | FireIncidentStatus | FIRE_STATUS |
| `size_ha` | AREA_ESTIMATE | Hectares | AREA_ESTIMATE |
| `observed_at` | Initial assessment or assistance date | Estimated start date | Perimeter capture date |
| `updated_at` | Null | GISFeatureLastUpdated_MT, converted from Alberta local time | GISFeatureLastUpdated, numeric ArcGIS date |
| `status_date_local` | FIRE_STATUS_DATE, as published | Null | FIRE_STATUS_DATE, as published |

The adapter preserves official status strings, zero-hectare estimates, the source’s responsible area or local government, and the reported geometry. The administrative responsibility field is separate from the point location. ArcGIS numeric timestamps are milliseconds since the Unix epoch. The text status date carries no explicit timezone. Retrieval time is separately identified. Dataset metadata grants the Open Government Licence – Alberta for *Alberta wildfire status*. The corresponding MapServer item identifies Crown copyright, states its terms of use and supplies no separate express offline licence. The live adapter attributes the source. The pack builder omits these dynamic feeds; check service-specific rights before shipping historical copies of its geometries. [Provincial catalogue and licence metadata](https://open.alberta.ca/opendata/d3231d3f-1a83-4af3-b3d4-8c105f0e4929) · [Service item terms](https://geospatial.alberta.ca/mimas/rest/services/wildfire/alberta_fire_status_by_category_group/MapServer/info/iteminfo) · [Open Government Licence – Alberta](https://open.alberta.ca/licence)

## Alberta Emergency Alert

Alberta.ca links the official Atom index. The adapter reads embedded Common Alerting Protocol documents or follows CAP bulletins on the province's HTTPS host under the dated bulletin path. The live index was empty during verification. Archived, authoritative CAP 1.2 examples verified the geometry and message lifecycle. The August 11 thunderstorm update had two English information blocks with distinct published coverage. The October 5 cancellation referred to its predecessor. The November 18 public system test used CAP status Actual with a test event code. [Alert index and original bulletins](https://www.alberta.ca/alberta-emergency-alert.aspx) · [Official Atom feed](https://www.alberta.ca/data/aea/rss/feed-full.atom) · [Official archive](https://www.alberta.ca/aea/archives/default.aspx)

Only public, actual, in-effect messages enter the response. Update and cancel references suppress superseded bulletins regardless of feed ordering. Known test events, exercises and expired messages are excluded. The adapter selects English information blocks when supplied, otherwise the first available language. Each feature represents one CAP information block. Multiple warning areas may share that block. CAP polygons are transformed from latitude–longitude to GeoJSON longitude–latitude. Circles use a 72-segment geodesic approximation. A geocode-only area stays unmapped and contributes to `unmapped_areas`. The public properties carry the event type, official severity, issuing organization, effective time, issuance time, expiry, coded geographic coverage and a link to the authoritative bulletin. The map omits free-text descriptions, instructions, private addresses and media. Unknown layouts, missing required times and unhandled pagination invalidate a refresh.

Alberta.ca permits non-commercial reproduction of unmodified material with attribution and due diligence. Third-party issuers may retain rights in their warning text. The adapter supplies factual fields and an official link. Alert text, recordings, logos and archival bulletin copies are excluded from downloadable assets. Commercial reproduction of protected materials requires permission. [Alberta.ca copyright terms](https://www.alberta.ca/disclaimer)

## Evacuation orders and alert coverage

The fourth endpoint reads layer 0 of the province’s PSES Alberta Evacuation Orders public FeatureServer. AEMA maintains these polygons from municipal instructions. Active and Expired are the publisher’s status classes. The service returned an empty ID list and an independent active count of zero. The entire layer also returned zero at the time of inspection. Polling uses the same bounded ID paging and cache policy as wildfire data. WGS84 order polygons preserve the full published geometry with no display simplification. Order records are checked against issuance time and any published expiry on every response, including stale-cache reads. A missing expiry remains unknown. A currently listed Active order can remain in effect without a scheduled end. [AEMA public layer and field domains](https://geospatial.alberta.ca/mimas/rest/services/PSES/alberta_evacuation_orders_public/FeatureServer/0) · [Provincial guidance on orders and alerts](https://www.alberta.ca/evacuation)

Each order carries `area_role=order_boundary`, `evacuation_type=order`, issuer, hazard type, issue time, expiry and the issuing bulletin link where available. Original free-form comments and editor details are excluded. The AEMA portal item lists its terms as “None” and credits the MIR Branch in Public Safety and Emergency Services. Live attributable use is kept separate from offline copies. No open licence for redistribution of an AEMA order archive was identified. [AEMA item metadata](https://geospatial.alberta.ca/portal/sharing/rest/content/items/5d1843e46cf8401e98b37b85bcb42a06?f=pjson)

All CAP polygons or circles have `area_role=warning_coverage`. These shapes describe the bulletin's distribution area. A CAP event explicitly named “Evacuation Alert” or “Evacuation Order” receives the corresponding `evacuation_type`. Other event names leave this field null. Alert severity and `response_types` are preserved as issued. A municipal wildfire bulletin from May 29 used CAP response type Prepare while its instructions described an ongoing evacuation order for a particular subdivision. The map presents the issuer link for this distinction and keeps municipality-supplied order boundaries as a separate source. A text-only or geocoded CAP bulletin remains available to read without a made-up polygon. [Archived County of Barrhead bulletin](https://www.alberta.ca/aea/cap/2026/05/29/2026-05-29T10_39_48-06_00=CountyofBarrheadNo.11=619ED9F3-A8FC-4B48-92F7-4D6DAB491491.htm) · [CAP 1.2 response semantics](https://docs.oasis-open.org/emergency/cap/v1.2/CAP-v1.2.html)

## Official reception centres and shelter availability

The provincial active-emergencies page directs evacuees to municipal notices and Alberta Emergency Alert for current designations. Both the official CAP index and AEMA order polygons were empty at the check above. The provincial PSES services directory had no public reception-centre inventory. No current, geolocated evacuee reception centre was confirmed from these sources. Local authorities can announce centres through other channels. The provincial shelter directory identifies separate homelessness and family-violence services, while shelter usage reports are aggregate occupancy measures. A listing, prior event address, bed capacity figure or check of an online directory cannot verify current evacuee intake. [Official active emergency updates](https://www.alberta.ca/emergency) · [Reception centre guidance](https://www.alberta.ca/evacuation) · [Provincial shelter directory](https://www.alberta.ca/find-shelters) · [Shelter usage statistics](https://www.alberta.ca/shelter-usage-in-alberta)

## Freshness and response contract

A feed returns a GeoJSON FeatureCollection with `state`, `count`, `source`, `source_url`, `retrieved_at`, `checked_at`, optional `source_updated_at` and `message`. ISO timestamps use UTC. The per-feed lock and cache operate within each backend process. The isolated preview's default Gunicorn deployment uses one worker. In a multi-worker deployment, coordinate refreshes in shared storage before increasing request volume.

| State | Meaning |
| --- | --- |
| fresh | A complete upstream refresh succeeded for this request. |
| cached | The last successful refresh is within the five-minute polling window. |
| stale | The latest check failed. The previous complete snapshot is less than six hours old. A successful read of a publisher index aged six hours or more is also labelled stale. |
| unavailable | HTTP 503. A recent complete snapshot is unavailable. `count` is null. |

Failed refreshes have a two-minute retry interval. A refresh has an 18-second total budget, a four-second per-I/O timeout, a 16 MiB response budget and a maximum of 100 requests. Redirects are disabled. Exceeding a bound yields a failed refresh. Cached CAP features and municipal evacuation orders are rechecked against their applicable start and expiry times on every response. Browser clients should drop expired alerts while offline and label the timestamp of any retained snapshot. No API credentials are used here.

## Road closures and conditions

511 Alberta publishes an authorized API for traffic events, alerts and road conditions. It requires an account and a developer key and permits ten calls per 60 seconds. No key was supplied. On November 28 the official winterroads endpoint returned HTTP 400 with “Invalid Key” for the uncredentialed request. The map links the official public service for current restrictions and keeps static transportation geography separate. An authorized future adapter should keep credentials server-side and verify its redistribution terms before adding road data to a pack. [511 Alberta](https://511.alberta.ca/) · [Developer API documentation](https://511.alberta.ca/developers/doc)


The Alberta511 ArcGIS redistribution is published by Esri Canada using a notebook and the provincial 511 API. At the November 28 check, the public service held 194 event points and 26 event lines updated around 17:16 UTC, while the winter road-condition layer’s last edit was November 26 at 16:01 UTC. These are secondary, differently timed inventories. The Esri item permits non-commercial or educational copying and requires written permission for commercial distribution. The app defers machine ingestion of this mirror and directs residents to the provincial source. An unavailable in-app road report does not imply a road is open. [Esri Canada mirror item and terms](https://www.arcgis.com/home/item.html?id=092290a24e14457fad68ca404f00b477) · [511 Alberta official road reports](https://511.alberta.ca/)

MAP-04 applies source-specific field and geometry rules to the device’s latest public report, with independent retrieval, sync and feature-expiry times. The versioned static map package excludes these dynamic responses. [Browser synchronization, upstream reuse evidence and offline fields](synchronization.md)
