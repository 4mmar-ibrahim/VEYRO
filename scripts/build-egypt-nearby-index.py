"""Build the Egypt nearby-service index from a Geofabrik OpenStreetMap PBF.

Run with Python and the osmium package:
python scripts/build-egypt-nearby-index.py egypt-latest.osm.pbf src/lib/maps/data/egypt-nearby.json
"""

import argparse
import json
from pathlib import Path

import osmium


class PlaceIndex:
    def __init__(self):
        self.places = {"gas_stations": [], "mechanics": [], "rest_stops": []}

    def node(self, node):
        if node.location.valid():
            self.add_place("node", node, node.location.lat, node.location.lon)

    def way(self, way):
        if not self.category(way.tags):
            return
        if way.nodes and all(node.location.valid() for node in way.nodes):
            latitudes = [node.location.lat for node in way.nodes]
            longitudes = [node.location.lon for node in way.nodes]
            self.add_place("way", way, (min(latitudes) + max(latitudes)) / 2,
                           (min(longitudes) + max(longitudes)) / 2)

    @staticmethod
    def category(tags):
        if tags.get("amenity") == "fuel":
            return "gas_stations"
        if tags.get("shop") == "car_repair" or tags.get("craft") == "mechanic":
            return "mechanics"
        if tags.get("highway") in ("rest_area", "services"):
            return "rest_stops"
        if tags.get("tourism") == "picnic_site" and tags.get("motor_vehicle") != "no":
            return "rest_stops"
        return None

    def add_place(self, kind, element, lat, lon):
        category = self.category(element.tags)
        if not category:
            return
        labels = ("name", "name:ar", "name:en", "brand", "operator")
        details = ("addr:full", "addr:housenumber", "addr:street", "addr:city")
        contacts = ("contact:phone", "phone") if category == "mechanics" else ()
        tags = {key: value for key in labels + details + contacts if (value := element.tags.get(key))}
        self.places[category].append({
            "type": kind, "id": element.id, "lat": round(lat, 6), "lon": round(lon, 6), "tags": tags,
        })


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("extract", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    index = PlaceIndex()
    places = osmium.FileProcessor(str(args.extract), osmium.osm.NODE | osmium.osm.WAY).with_locations()
    places.with_filter(osmium.filter.TagFilter(
        ("amenity", "fuel"), ("shop", "car_repair"), ("craft", "mechanic"),
        ("highway", "rest_area"), ("highway", "services"), ("tourism", "picnic_site"),
    ))
    for place in places:
        if place.is_node():
            index.node(place)
        else:
            index.way(place)
    with args.output.open("w", encoding="utf-8") as output:
        json.dump(index.places, output, ensure_ascii=False, separators=(",", ":"))
        output.write("\n")
    print({category: len(places) for category, places in index.places.items()})


if __name__ == "__main__":
    main()
