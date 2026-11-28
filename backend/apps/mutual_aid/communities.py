"""Public town-centre grid cells used for exercise staging and coarse area labels."""

COMMUNITY_CELLS = {
    "Jasper": (52.9, -118.1),
    "Hinton": (53.4, -117.6),
    "Valemount": (52.8, -119.3),
    "Edson": (53.6, -116.4),
    "McBride": (53.3, -120.2),
    "Grande Cache": (53.9, -119.1),
}
AREA_BY_CELL = {cell: name for name, cell in COMMUNITY_CELLS.items()}
