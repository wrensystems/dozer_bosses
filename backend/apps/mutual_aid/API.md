# Mutual aid API

## Public reads

| Method and path | Result |
| --- | --- |
| `GET /api/requests/` | `200` with an array of requests |
| `GET /api/requests/{id}/` | `200` with one request, including a historical demonstration if requested by ID. `404` if the ID does not exist. |
| `GET /api/offers/` | `200` with an array of offers |

Public reads require no credentials. Lists are ordered by stored creation time, newest first, then by descending ID for ties. Both lists accept these query parameters.

| Parameter | Accepted values and behavior |
| --- | --- |
| `is_demonstration` | `false` (default) includes submitted entries only. `true` opts in to historical demonstrations only. |
| `priority` | `high`, `medium`, `low`, or `unclassified` |
| `category` | Exact match against any aid type, including the primary aid type |

Filters are combined with AND. An invalid value for a supported filter returns `400`. For example, `GET /api/requests/?category=food_water&priority=high` lists submitted high-priority requests with the `food_water` category.

### Response fields

| Field | Meaning |
| --- | --- |
| `id` | Entry ID |
| `primary_aid_type` | Primary category |
| `aid_types` | Requests return their stored category array, falling back to the primary category when the array is empty. Offers include the primary category and any retained historical categories. |
| `description` | Public text for the entry |
| `priority` | `high`, `medium`, `low`, or `unclassified` |
| `is_demonstration` | Whether the entry comes from the historical dataset |
| `status` | `historical_demonstration` or `submitted`. These statuses describe the entry and imply no emergency dispatch. |
| `location` | `null` or an object with only `latitude` and `longitude`, each rounded to 0.1 degrees |
| `source` | `null` or a historical classification object with only `event_id`, `date_week`, `direction`, `primary_aid_type`, `aid_types`, and `urgency` |
| `created_at` | Submission timestamp for a live entry or `null` for a historical demonstration |
| `aid_request` | Offers only. The linked request ID for a direct offer, or `null` for a general offer. |

The `source` object preserves the historical classification. Public responses omit raw coordinates, free-text community, household IDs, source record IDs, credentials, and all source metadata outside the listed fields.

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

## Staff priority updates

`PATCH /api/requests/{id}/` requires `Authorization: Token <staff-token>` and a JSON object containing only `priority`.

```json
{"priority": "medium"}
```

| Status | Result |
| --- | --- |
| `200` | The updated request in the public response format |
| `400` | Missing or invalid priority, or extra fields |
| `401` | Missing credentials |
| `403` | Non-staff token or an attempt to update a historical demonstration |
| `404` | Request ID does not exist |

## Resident write integration

`POST /api/requests/` and `POST /api/offers/` currently return `503` and perform no writes.

```json
{"code": "household_token_unavailable", "detail": "Household-token verification is unavailable."}
```

On `louis`, the evacuation app lacks `evacuation.views.household_from_request` and the `Household.access_token` UUID field. The local `origin/main` reference contains both, including `evacuation` migration `0002_household_access_token`. Resident `PATCH` is also unavailable. The active `PATCH` endpoint is staff-only.

### Intended POST inputs after integration

These examples describe the intended payloads for the household-token integration. The current endpoints return the `503` response above for both. The intended credential is `X-Household-Token`. The server assigns the household from that token and rejects client-supplied ownership fields.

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

The request category array includes the primary category. Request priority is omitted and defaults to `unclassified` after integration.

Example direct offer body for `POST /api/offers/`.

```json
{
  "primary_aid_type": "food_water",
  "description": "I can provide bottled water.",
  "aid_request": 42
}
```

A live offer takes one category in `primary_aid_type`. A direct offer supplies a submitted request ID. A general offer can omit `aid_request` or send `null`. For both endpoints, `description` is public text intended to exclude exact addresses and contact details. The optional `community` label is private. Supply WGS84 `latitude` and `longitude` together or omit both.
