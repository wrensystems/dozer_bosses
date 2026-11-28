def clean_polygon(raw):
    """Validate [[lat, lng], ...] (at least 3 points) and return it as float pairs, or raise ValueError."""
    if not isinstance(raw, (list, tuple)) or len(raw) < 3 or len(raw) > 500:
        raise ValueError("Draw an area with at least 3 points.")
    points = []
    for pair in raw:
        if not isinstance(pair, (list, tuple)) or len(pair) != 2:
            raise ValueError("Each point must be [latitude, longitude].")
        try:
            lat, lng = float(pair[0]), float(pair[1])
        except (TypeError, ValueError):
            raise ValueError("Each point must be [latitude, longitude].")
        if not (-90 <= lat <= 90 and -180 <= lng <= 180):
            raise ValueError("Point is outside valid latitude/longitude range.")
        points.append([lat, lng])
    return points


def point_in_polygon(lat, lng, polygon):
    """Ray casting; polygon is [[lat, lng], ...]. Points exactly on an edge may fall either way."""
    inside = False
    j = len(polygon) - 1
    for i in range(len(polygon)):
        yi, xi = polygon[i]
        yj, xj = polygon[j]
        if (yi > lat) != (yj > lat) and lng < (xj - xi) * (lat - yi) / (yj - yi) + xi:
            inside = not inside
        j = i
    return inside
