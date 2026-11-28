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

The server assigns ownership to the resolved household, sets `priority` to `unclassified`, and creates a submitted entry with `is_demonstration` set to `false` and `source` set to `null`. Both endpoints accept only the fields listed below. Extra fields, including client-supplied ownership, priority, demonstration, or source fields, return `400`.

| Field | Accepted values |
| --- | --- |
| `primary_aid_type` | Required on create. A snake_case category code up to 32 characters. |
| `aid_types` | Requests only. An optional array of category codes. A nonempty array must contain unique values and include `primary_aid_type`. An omitted or empty array yields an array with only the primary category in the response. |
| `description` | Optional public text up to 2,000 characters. Keep personal information, contact details, the private community label, exact addresses, and precise coordinates out of this field. |
| `community` | Optional private text up to 120 characters. |
| `latitude` and `longitude` | Optional private WGS84 coordinates. Supply both as finite numbers. Latitude ranges from −90 to 90 and longitude from −180 to 180, inclusive. |
| `aid_request` | Offers only. Omit it or send `null` for a general offer. For a direct offer, supply the positive integer ID of an existing submitted request. An unknown ID or a historical demonstration returns `400`. |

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

## Resident request updates

`PATCH /api/requests/{id}/` with `X-Household-Token: <household-access-uuid>` lets a household update its own submitted request. The JSON body must contain at least one writable request field from the submissions table. Omitted fields keep their stored values. The server validates categories against the final primary category. Send both coordinates together to change the location, or send both as `null` to clear it. Ownership and priority stay as stored.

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

Staff use `Authorization: Token <staff-token>` on `PATCH /api/requests/{id}/` with a JSON object containing only `priority`. The accepted values are `high`, `medium`, `low`, and `unclassified`. When both headers are present, a payload with `priority` uses staff authorization, and other edits use household ownership.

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
