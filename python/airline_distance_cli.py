"""Compute distance between two airports (Python CLI)

Usage:
  1. Install deps:  pip install -r requirements.txt
  2. Run:          python airline_distance_cli.py

This script:
  - Loads airport coordinates from world_airport_coords.csv
  - Asks for two airport IDs (e.g. JFK-NewYork, LAX-LosAngeles)
  - Prints great-circle distance in miles
"""

import pandas as pd
import math
from pathlib import Path

BASE = Path(__file__).resolve().parent.parent
DATA_DIR = BASE / "web" / "datasets"
COORDS_CSV = DATA_DIR / "world_airport_coords.csv"


def haversine_miles(lat1, lon1, lat2, lon2):
    R = 3958.8
    to_rad = math.radians
    lat1, lon1, lat2, lon2 = map(to_rad, (lat1, lon1, lat2, lon2))
    dlat = lat2 - lat1
    dlon = lon2 - lon1
    a = math.sin(dlat / 2) ** 2 + math.cos(lat1) * math.cos(lat2) * math.sin(dlon / 2) ** 2
    c = 2 * math.asin(math.sqrt(a))
    return R * c


def main():
    df = pd.read_csv(COORDS_CSV)
    coords = {row["airport"]: (row["lat"], row["lon"]) for _, row in df.iterrows()}
    print(f"Loaded {len(coords)} airports from {COORDS_CSV}")
    print("Example IDs:", ", ".join(list(coords.keys())[:8]), "...")

    a = input("Enter FROM airport (e.g., JFK-NewYork): ").strip()
    b = input("Enter TO airport (e.g., LAX-LosAngeles): ").strip()

    if a not in coords:
        print(f"{a} not found in coordinates.")
        return
    if b not in coords:
        print(f"{b} not found in coordinates.")
        return

    (lat1, lon1) = coords[a]
    (lat2, lon2) = coords[b]

    d = haversine_miles(lat1, lon1, lat2, lon2)
    print(f"Great-circle distance between {a} and {b}: {d:.1f} miles")


if __name__ == "__main__":
    main()
