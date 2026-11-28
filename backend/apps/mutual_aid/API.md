# Mutual aid API

## Public reads

| Method and path | Result |
| --- | --- |
| `GET /api/requests/` | `200` with an array of requests |
| `GET /api/requests/{id}/` | `200` with one request, including a historical demonstration if requested by ID. `404` if the ID does not exist. |
| `GET /api/offers/` | `200` with an array of offers |
| `GET /api/offers/{id}/` | Public offer details. The verified provider also receives `can_edit` and private `interested_request_ids`. |
| `GET /api/mutual-aid/map/` | `200` with a GeoJSON `FeatureCollection` of current requests and eligible general offers that have public points. |
| `GET /api/requests/{id}/matches/` | Ranked current offers, each with `entry` and a list of human-readable `reasons`. |
| `GET /api/offers/{id}/matches/` | Ranked current requests in the same format. |

Public reads require no credentials. Lists are ordered by stored creation time, newest first, then by descending ID for ties. Both lists accept these query parameters.

| Parameter | Accepted values and behavior |
| --- | --- |
| `is_demonstration` | `false` (default) includes submitted entries only. `true` opts in to historical demonstrations only. |
| `priority` | `high`, `medium`, `low`, or `unclassified` |
| `category` | Exact match against any aid type, including detected categories on live requests |

Filters are combined with AND. An invalid value for a supported filter returns `400`. For example, `GET /api/requests/?category=food_water&priority=high` lists submitted high-priority requests with the `food_water` category.

### Mutual aid map

The map endpoint needs no credentials and sends `Cache-Control: no-store` as part of its cache policy. It serves `application/geo+json` by default and also accepts `application/json`. The collection includes submitted requests and general offers with a public point. Map offers must be available now or by arrangement, with positive capacity or unspecified capacity. Historical demonstrations, direct offers, unavailable offers, and offers with zero capacity are excluded. An empty result has `"features": []`.

Each feature has a string ID of `request-{id}` or `offer-{id}` and a `Point` geometry with `[longitude, latitude]` rounded to 0.1°. The feature properties are:

| Field | Meaning |
| --- | --- |
| `kind`, `id` | `request` or `offer` and the numeric ID for its public detail endpoint |
| `provider_type` | `individual` for requests, or the offer's `individual`, `business`, or `organization` provider type |
| `provider_name` | A safe public business or organization name when available, or an empty string |
| `aid_types` | Primary and selected categories in order, followed by detected categories for requests, with duplicates removed |
| `priority` | Stored effective priority used by the dashboard |
| `priority_source` | `automatic`, `staff`, or `legacy` for requests, and `null` for offers |
| `availability` | `available_now` or `by_arrangement` for offers, and `null` for requests |

The projection omits descriptions, limitations, exact coordinates, private community labels, household and source data, and offer-capacity or coordination details.

### Response fields

| Field | Meaning |
| --- | --- |
| `id` | Entry ID |
| `primary_aid_type` | Primary category |
| `aid_types` | Selected categories, falling back to the primary category. Historical entries retain their original classifications. |
| `description` | Public text for the entry, including available resources on offers |
| `classification` | Live requests only. Read-only results for the current description include additional `inferred_aid_types`, `suggested_priority`, a brief `priority_explanation`, and boolean `emergency_guidance`. A true flag prompts the client to direct the resident to emergency services. It causes no dispatch. |
| `priority` | Effective priority used by the board, API filters, and matching. Values are `high`, `medium`, `low`, and `unclassified`. |
| `priority_source` | Live requests only. `automatic` indicates a provisional rule-based assessment, `staff` a staff decision, and `legacy` a pre-existing priority whose source was never recorded. |
| `is_demonstration` | Whether the entry comes from the historical dataset |
| `status` | `historical_demonstration` or `submitted`. These statuses describe the entry and imply no emergency dispatch. |
| `location` | `null` or an object with only `latitude` and `longitude`, each rounded to 0.1 degrees |
| `source` | `null` or a historical classification object with only `event_id`, `date_week`, `direction`, `primary_aid_type`, `aid_types`, and `urgency` |
| `created_at` | Submission timestamp for a live entry or `null` for a historical demonstration |
| `aid_request` | Offers only. The linked request ID for a direct offer, or `null` for a general offer. |

The `source` object preserves the historical classification. Public responses omit raw coordinates, free-text community, household IDs, source record IDs, credentials, and all source metadata outside the listed fields.

The automatic assessment recognizes timing and concrete circumstances. For example, running out of insulin suggests medium priority, while having already run out suggests high. Being stranded during evacuation can suggest high without a deadline. Mixed urgent and flexible signals yield `unclassified`. An explicit current threat can still set `emergency_guidance` even if the stored priority is lower. Historical requests keep their imported priority and omit both live assessment fields.

When a household or authorization header is present, the request detail GET also returns two booleans. `can_edit` indicates the household can edit the submitted request. `can_set_priority` indicates a staff user can change its priority. Historical requests return false for both. A stale staff token also yields false for both because PATCH rejects that token. Treat absent flags as false. The detail response uses private, no-store caching and varies on both credential headers.

Example historical request from `GET /api/requests/{id}/`.

```json
{
  "id": 42,
  "primary_aid_type": "accommodation",
  "aid_types": ["accommodation", "transportation"],
  "description": "An evacuee sought temporary accommodation.",
  "priority": "high",
  "is_demonstration": true,
  "status": "historical_demonstration",
  "location": null,
  "source": {
    "event_id": "example_wildfire",
    "date_week": "2023-W33",
    "direction": "request",
    "primary_aid_type": "accommodation",
    "aid_types": ["accommodation", "transportation"],
    "urgency": "immediate"
  },
  "created_at": null
}
```

## Resident submissions

`POST /api/requests/` and `POST /api/offers/` require a JSON object and `X-Household-Token: <household-access-uuid>`. The evacuation household resolver verifies the token. A staff `Authorization` header alone yields the same missing-household response.

The server assigns ownership to the resolved household, applies the suggested priority provisionally to a new request (offers start as `unclassified`), and creates a submitted entry with `is_demonstration` set to `false` and `source` set to `null`. Both endpoints accept only the fields listed below. Extra fields, including client-supplied ownership, priority, demonstration, or source fields, return `400`.

| Field | Accepted values |
| --- | --- |
| `primary_aid_type` | A snake_case category code up to 32 characters. Required for offers. Requests may omit it when supplying categories or a description. The first selected category becomes primary, or `other` for a description alone. |
| `aid_types` | Optional array of category codes for requests or offers. A nonempty array must contain unique values and include `primary_aid_type`. An omitted or empty array yields an array with only the primary category in the response. |
| `description` | Optional public text up to 2,000 characters. Keep personal information, contact details, the private community label, exact addresses, and precise coordinates out of this field. |
| `community` | Optional private text up to 120 characters. |
| `latitude` and `longitude` | Optional private WGS84 coordinates. Supply both as finite numbers. Latitude ranges from −90 to 90 and longitude from −180 to 180, inclusive. |
| `aid_request` | Offers only. Omit it or send `null` for a general offer. For a direct offer, supply the positive integer ID of an existing submitted request. An unknown ID or a historical demonstration returns `400`. |

Live offers also accept `provider_type` (`individual`, `business`, or `organization`), `provider_name` (required public name for a business or organization, blank for individuals), `availability` (`available_now`, `by_arrangement`, or `unavailable`), `capacity` (households, a nonnegative integer or null), and `limitations` (up to 500 characters of public text). An offer can include up to 32 categories. Existing individual offers default to availability by arrangement.

The dashboard uses `food`, `water`, `bathroom_access`, `internet_access`, `accommodation` (shelter), `gas`, `transportation`, `medication` and `other`. A request's first selected category becomes its primary type. Historical categories such as `food_water` retain their original meaning. The dashboard rounds device coordinates to 0.1° before submission and sends a manually chosen community through the private `community` field.

| Status | Result |
| --- | --- |
| `201` | The created entry in the public response format |
| `400` | Invalid JSON object, invalid field value, or extra fields |
| `404` | Missing, malformed, or unknown household token. The response is `{"detail": "Household not found."}`. |
| `415` | Unsupported request media type |

Example request body for `POST /api/requests/`.

```json
{
  "primary_aid_type": "food_water",
  "aid_types": ["food_water", "transportation"],
  "description": "Looking for bottled water and a ride to the reception centre.",
  "community": "Example community",
  "latitude": 53.5461,
  "longitude": -113.4938
}
```

Example direct offer body for `POST /api/offers/`, where `123` is the ID of an existing submitted request.

```json
{
  "primary_aid_type": "food_water",
  "description": "I can provide bottled water.",
  "aid_request": 123
}
```

## Matching and provider follow-up

Matches consider selected and detected categories, direct-offer targets, assigned priority, availability, and distance between the public rounded points. Stable IDs break ties. Historical entries, unavailable offers, offers with zero capacity, and pairs owned by the same household are excluded. An offer linked to one request is eligible only for that request.

- A request owner can send `POST /api/requests/{id}/offers/{offer_id}/interest/` with `{}` and their household token to ask about an eligible general offer. The response contains `request_id` and `offer_id`. Repeating the action records one expression of interest. The requesting household sees `asked_offer_ids` in its private request detail. The provider can review and explicitly submit a direct offer.
- A provider can send `PATCH /api/offers/{id}/` with their household token and, for example, `{"availability":"unavailable","capacity":0}`. Availability and capacity take effect on the next match lookup. The provider updates capacity manually.

## Resident request updates

`PATCH /api/requests/{id}/` with `X-Household-Token: <household-access-uuid>` lets a household update its own submitted request. The JSON body must contain at least one writable request field from the submissions table. Omitted fields keep their stored values. The server validates categories against the final primary category. Send both coordinates together to change the location, or send both as `null` to clear it. A description edit updates a provisional priority, including returning it to `unclassified` when evidence is insufficient or conflicting. Staff and legacy priorities retain their stored values. The latest suggestion and emergency guidance are still recomputed.

Example body that updates the public description and clears the location.

```json
{
  "description": "We still need a ride to the reception centre.",
  "latitude": null,
  "longitude": null
}
```

| Status | Result |
| --- | --- |
| `200` | The updated request in the public response format |
| `400` | Empty or invalid JSON object, invalid field values, or extra fields |
| `401` | Invalid DRF `Authorization: Token` credentials, even if a household token is present |
| `403` | The request belongs to another household, is a historical demonstration, or the household attempted to set `priority` |
| `404` | Missing, malformed, or unknown household token, or a request ID that does not exist. A household-token failure returns `{"detail": "Household not found."}`. |
| `415` | Unsupported request media type |

## Staff priority updates

Staff use `Authorization: Token <staff-token>` on `PATCH /api/requests/{id}/` with a JSON object containing only `priority`. Saving any value, including the current value or `unclassified`, records a staff decision and protects it from subsequent automatic changes. The accepted values are `high`, `medium`, `low`, and `unclassified`. When both headers are present, a payload with `priority` uses staff authorization, and other edits use household ownership.

```json
{"priority": "medium"}
```

| Status | Result |
| --- | --- |
| `200` | The updated request in the public response format |
| `400` | Missing or invalid priority, or extra fields |
| `401` | Invalid DRF `Authorization: Token` credentials |
| `403` | Attempt to update a historical demonstration |
| `404` | Request ID does not exist |
| `415` | Unsupported request media type |
