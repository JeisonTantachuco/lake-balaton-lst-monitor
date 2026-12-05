"""SPACE-003 - derive the 4 traditional Balaton basins (Keszthely/Szigliget/Szemes/
Siofok, labeled I/II/III/IV) from the already-approved SPACE-002 eroded lake polygon,
by finding the 3 most prominent cross-lake width-minima along its long axis and cutting
the polygon there. No basin geometry is digitized from a figure or invented; everything
is computed from the single authoritative polygon already in production use.

The lake geometry itself is fetched transiently (never written to the repository) to do
the shapely width-profile analysis, matching the project's coordinate-free discipline;
only the final 5 regions (whole lake + 4 basins) are exported as an Earth Engine table
asset, the same precedent already set for `lake_boundary` under SPACE-002/ARCH-001.

Usage: .venv-geometry-audit/Scripts/python.exe tools/build_basin_boundaries.py --project ee-jtantaroman
"""
from __future__ import annotations
import argparse, json, sys
from pathlib import Path

import numpy as np
from pyproj import Transformer
from scipy.signal import find_peaks
from shapely.geometry import Polygon, MultiPolygon, LineString, Point, box
from shapely.ops import transform as shp_transform, unary_union

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from run_anomaly_engine_ee import _init_ee  # noqa: E402

ASSET_SUBFOLDER = "balaton_anomaly"
BASIN_NAMES = {
    "I": "Keszthely", "II": "Szigliget", "III": "Szemes", "IV": "Siofok",
}
PROMINENCE_M = 500.0
MIN_SEPARATION_KM = 3.0


def width_profile(poly: Polygon):
    pts = np.array(poly.exterior.coords)
    idx = np.linspace(0, len(pts) - 1, 1500).astype(int)
    sub = pts[idx]
    d2 = ((sub[:, None, :] - sub[None, :, :]) ** 2).sum(axis=2)
    i, j = np.unravel_index(np.argmax(d2), d2.shape)
    p0, p1 = sub[i], sub[j]
    if p0[0] > p1[0]:
        p0, p1 = p1, p0
    axis_vec = p1 - p0
    axis_len = float(np.linalg.norm(axis_vec))
    axis_unit = axis_vec / axis_len
    perp_unit = np.array([-axis_unit[1], axis_unit[0]])

    step = 100.0
    half_width = 20000.0
    positions = np.arange(500, axis_len - 500, step)
    widths = np.zeros(len(positions))
    for k, t in enumerate(positions):
        center = p0 + axis_unit * t
        a = center - perp_unit * half_width
        b = center + perp_unit * half_width
        line = LineString([a, b])
        inter = poly.intersection(line)
        if inter.is_empty:
            continue
        geoms = list(inter.geoms) if hasattr(inter, "geoms") else [inter]
        cpt = Point(center)
        best = min(geoms, key=lambda g: g.distance(cpt))
        widths[k] = best.length
    win = 21
    smoothed = np.convolve(widths, np.ones(win) / win, mode="same")
    return p0, p1, axis_unit, perp_unit, axis_len, positions, smoothed


def find_dividers_km(positions: np.ndarray, smoothed: np.ndarray, n: int) -> list[float]:
    distance_steps = int(MIN_SEPARATION_KM * 1000 / 100)
    peaks, props = find_peaks(-smoothed, prominence=PROMINENCE_M, distance=distance_steps)
    order = np.argsort(-props["prominences"])[:n]
    chosen = sorted(peaks[order])
    if len(chosen) != n:
        raise RuntimeError(f"expected {n} significant narrows, found {len(chosen)}")
    return [positions[p] / 1000.0 for p in chosen]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--project", required=True)
    args = ap.parse_args()
    import ee
    ee.Initialize(project=args.project)
    _ee, _audit010, runner, _gj, context = _init_ee(args.project)
    geom = context["geometry"]  # SPACE-002 eroded lake geometry, server-side

    # context["geometry"] (SPACE-002 eroded) carries an explicit EPSG:3035 projection --
    # the erosion itself is done planar -- so its GeoJSON coordinates are already metres,
    # not lon/lat. Confirm that rather than assume it, then skip the lon/lat->planar step.
    geom_crs = geom.projection().crs().getInfo()
    if geom_crs != "EPSG:3035":
        raise RuntimeError(f"expected context geometry in EPSG:3035, got {geom_crs}")
    ring = geom.getInfo()
    to_geo = Transformer.from_crs("EPSG:3035", "EPSG:4326", always_xy=True)

    # The one-MODIS-pixel (926.63 m) inward erosion (SPACE-002) can pinch the lake apart
    # at its narrowest point (the Tihany channel), so the eroded geometry may legitimately
    # come back as a MultiPolygon rather than a single ring -- handle both.
    if ring["type"] == "Polygon":
        part_rings = [ring["coordinates"][0]]
    elif ring["type"] == "MultiPolygon":
        part_rings = [part[0] for part in ring["coordinates"]]
    else:
        raise RuntimeError(f"unexpected geometry type: {ring['type']}")

    planar_parts = [Polygon(r) for r in part_rings]
    poly_multi = unary_union(planar_parts)
    lake_area_km2 = poly_multi.area / 1e6
    print(json.dumps({"ERODED_GEOMETRY_PARTS": {
        "part_count": len(planar_parts), "part_areas_km2": [round(p.area / 1e6, 2) for p in planar_parts]}},
        sort_keys=True), flush=True)

    if len(planar_parts) == 1:
        # The one-pixel erosion did not disconnect the lake: find all 3 dividers
        # (I/II, II/III, III/IV) by width-minima on the single remaining body.
        main_part = planar_parts[0]
        east_part = None
        n_dividers = 3
    elif len(planar_parts) == 2:
        # The one-pixel erosion (SPACE-002) is enough to sever the lake at its narrowest
        # point -- the Tihany channel, the real III/IV boundary -- into two disconnected
        # bodies. That severed gap IS the III/IV divider, so no width-minima search is
        # needed for it: the whole eastern piece becomes basin IV outright, and only the
        # western piece (basins I+II+III) still needs 2 width-minima dividers.
        main_part, east_part = sorted(planar_parts, key=lambda g: g.centroid.x)
        n_dividers = 2
    else:
        raise RuntimeError(f"expected 1 or 2 disconnected parts after erosion, found {len(planar_parts)}")

    p0, p1, axis_unit, perp_unit, axis_len, positions, smoothed = width_profile(main_part)
    dividers_km = find_dividers_km(positions, smoothed, n_dividers)
    print(json.dumps({"BASIN_DIVIDERS_FOUND": {
        "axis_len_km": round(axis_len / 1000, 2), "dividers_km": [round(d, 2) for d in dividers_km],
        "lake_area_km2": round(lake_area_km2, 2)}}, sort_keys=True), flush=True)

    # Build cutting boxes along the main part's axis, each spanning one basin's stretch,
    # far wider than the lake so the intersection with `main_part` is clean on both sides.
    main_labels = ("I", "II", "III") if east_part is not None else ("I", "II", "III", "IV")
    boundaries_m = [0.0] + dividers_km + [axis_len / 1000.0]
    boundaries_m = [b * 1000.0 for b in boundaries_m]
    half_width = 20000.0
    basin_polys_3035 = {}
    for label, t0, t1 in zip(main_labels, boundaries_m[:-1], boundaries_m[1:]):
        c0 = p0 + axis_unit * t0
        c1 = p0 + axis_unit * t1
        corners = [
            c0 - perp_unit * half_width, c1 - perp_unit * half_width,
            c1 + perp_unit * half_width, c0 + perp_unit * half_width,
        ]
        cut_box = Polygon(corners)
        basin_poly = main_part.intersection(cut_box)
        basin_polys_3035[label] = basin_poly
    if east_part is not None:
        basin_polys_3035["IV"] = east_part

    total_basin_area = sum(g.area for g in basin_polys_3035.values()) / 1e6
    print(json.dumps({"BASIN_AREAS_KM2": {
        label: round(g.area / 1e6, 2) for label, g in basin_polys_3035.items()
    } | {"sum": round(total_basin_area, 2), "lake": round(lake_area_km2, 2)}},
        sort_keys=True), flush=True)
    if abs(total_basin_area - lake_area_km2) > 1.0:
        raise RuntimeError(f"basin area sum {total_basin_area:.2f} != lake area {lake_area_km2:.2f}")

    def to_lonlat_geojson(basin_poly) -> dict:
        geoms = [basin_poly] if basin_poly.geom_type == "Polygon" else list(basin_poly.geoms)
        geoms = [g for g in geoms if g.area > 1000.0]  # drop stray slivers from the cut
        lonlat_geoms = [shp_transform(lambda x, y: to_geo.transform(x, y), g) for g in geoms]
        if len(lonlat_geoms) == 1:
            return {"type": "Polygon", "coordinates": [list(lonlat_geoms[0].exterior.coords)]}
        return {"type": "MultiPolygon",
                "coordinates": [[list(g.exterior.coords)] for g in lonlat_geoms]}

    folder = f"projects/{args.project}/assets/{ASSET_SUBFOLDER}"
    asset_id = folder + "/basin_boundaries"

    whole_lake_geojson = to_lonlat_geojson(poly_multi)
    region_features = [ee.Feature(ee.Geometry(whole_lake_geojson), {
        "region_id": "whole_lake", "region_name": "Whole lake", "role": "whole_lake"})]
    for label in ("I", "II", "III", "IV"):
        basin_geojson = to_lonlat_geojson(basin_polys_3035[label])
        region_features.append(ee.Feature(ee.Geometry(basin_geojson), {
            "region_id": label, "region_name": f"Basin {label} ({BASIN_NAMES[label]})",
            "role": "basin",
        }))

    fc = ee.FeatureCollection(region_features)

    if _asset_exists(ee, asset_id):
        ee.data.deleteAsset(asset_id)
    task = ee.batch.Export.table.toAsset(collection=fc, description="balaton_basin_boundaries",
                                          assetId=asset_id)
    task.start()
    print(json.dumps({"EXPORT_STARTED": asset_id}), flush=True)
    import time
    while True:
        status = task.status()
        state = status.get("state")
        if state == "COMPLETED":
            break
        if state in ("FAILED", "CANCELLED"):
            raise RuntimeError(f"export failed: {status}")
        time.sleep(10)
    ee.data.setAssetAcl(asset_id, {"all_users_can_read": True})
    count = int(ee.FeatureCollection(asset_id).size().getInfo())
    print(json.dumps({"BASIN_BOUNDARIES_EXPORTED": {"asset_id": asset_id, "feature_count": count}},
                      sort_keys=True), flush=True)
    if count != 5:
        raise RuntimeError(f"expected 5 features, got {count}")
    return 0


def _asset_exists(ee, asset_id: str) -> bool:
    try:
        ee.data.getAsset(asset_id)
        return True
    except Exception:
        return False


if __name__ == "__main__":
    sys.exit(main())
