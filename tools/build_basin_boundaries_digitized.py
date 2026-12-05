"""SPACE-003 (revision 2) -- cut the I/II and II/III basin dividers using lines digitized
from Li et al. (2024)'s published figure (per the supervisor's explicit approval to
digitize, superseding the earlier "derive everything from the polygon, never digitize"
constraint for these two lines specifically).

Why digitize at all: neither Li et al. (2024), Hatvani et al. (2020), nor the 2012 paper
they both ultimately cite (Kovacs et al., J. Environ. Manage. 110) publishes a reproducible
rule for where the traditional I/II/III/IV basin lines sit -- they are long-standing
Hungarian limnological convention, not a computed quantity. A pure width-minimum search on
the shoreline (the first SPACE-003 attempt) does not reproduce them: it measurably violates
the basins' own literature-stated area ordering (area must increase monotonically west to
east, per Hatvani et al. 2020's text), because the real II/III line sits in a long, shallow,
nearly-flat stretch of the shoreline with no sharp geometric pinch for the algorithm to find.

Why Li (2024) was chosen as the source to digitize from (not Hatvani 2020): Li's figure
prints actual longitude/latitude gridlines, so pixel positions convert to real coordinates
with ruler-level precision (verified against the printed tick labels). Hatvani's figure only
has a schematic "0-10 km" scale bar with no coordinate grid, which would force a much less
precise, shape-matched digitization.

What "digitize" means here, precisely: only the two divider LINES' approximate position and
orientation are taken from the figure (two endpoint pixels per line, converted to lon/lat via
a linear fit to the figure's own printed axis ticks). The actual basin polygon perimeters are
NOT redrawn from the figure -- they still exactly follow the already-approved SPACE-002
eroded lake polygon. The digitized line is only used to choose *where* to slice that polygon;
the slice itself snaps to the real shoreline nearest the digitized line (see `chord_at`,
reused from build_basin_boundaries_centerline.py), so every basin's outer perimeter still
fits the authoritative inner lake boundary exactly, pixel for pixel.

The I/II line is redigitized the same way for consistency (not because it was flagged as
wrong -- it was only ~4-5 km off, much smaller than II/III's ~10-12 km miss -- but to avoid
mixing a computed line with a digitized one). The III/IV line is NOT touched: it is not a
judgment call at all, it is the lake physically disconnecting into two polygon pieces at the
Tihany channel under the one-pixel erosion already approved in SPACE-002, and it already
matches both published figures closely.

Revision 3 (shipped): the first digitized attempt used the two endpoint pixels of each
hand-drawn line directly -- both their position AND their angle -- to build the cut. That
line is only ~35 px long in a low-resolution schematic figure, so its angle carries real
pixel noise; probing the real lake polygon along that noisy angle let the cut drift onto a
stretch of shore several km away from the intended narrows (visually confirmed against the
user's own side-by-side screenshot of our render next to Li's figure: our I/II line sat
east of Li's, and II/III missed the visible shoreline bottleneck). Fix: the digitized line's
endpoints are now used only to pick an approximate along-lake ANCHOR position; the actual
cut direction and exact position are computed from the real polygon's own medial-axis
centerline and local width profile (the same machinery as the width-minimum method, imported
from build_basin_boundaries_centerline.py), snapped to the nearest real local width-minimum
near that anchor. This keeps the result tied to real, reproducible lake geometry rather than
a noisy hand-drawn angle, while still using the literature figure to choose which of several
real geometric candidates is the intended one (confirmed: a secondary, less-prominent pinch
exists near the literature's II/III position that the pure prominence search had skipped in
favor of a deeper, more prominent one 10 km further east).

Exports the result as the new `basin_boundaries` EE asset, replacing the one built by
build_basin_boundaries.py.

Usage: .venv-geometry-audit/Scripts/python.exe tools/build_basin_boundaries_digitized.py \
    --project ee-jtantaroman --out /path/to/digitized_check.png [--export]
"""
from __future__ import annotations
import argparse, json, sys
from pathlib import Path

import numpy as np
from pyproj import Transformer
from shapely.geometry import Polygon
from shapely.ops import unary_union

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from run_anomaly_engine_ee import _init_ee  # noqa: E402
from build_basin_boundaries_centerline import (  # noqa: E402
    chord_at, cut_sequential, farthest_pair, extract_centerline, resample_centerline,
    local_tangents, width_profile_curved,
)

ASSET_SUBFOLDER = "balaton_anomaly"
BASIN_NAMES = {"I": "Keszthely", "II": "Szigliget", "III": "Szemes", "IV": "Siofok"}

# Digitized from li2024_map_zoom.png: pixel positions of the two divider lines' endpoints,
# converted to lon/lat via a linear fit to the figure's own printed longitude/latitude tick
# labels (verified against the printed ticks to ~0.01 deg, ~1 km). Used only as an approximate
# along-lake ANCHOR to pick which real width-minimum candidate is intended -- see module
# docstring "Revision 3". See DECISIONS.md SPACE-003 revision-2/3 entries for provenance.
DIGITIZED_LINES_LONLAT = {
    "I_II": [(17.390357370561617, 46.74169135524417), (17.382403871627634, 46.71355614317771)],
    "II_III": [(17.540250235086674, 46.777933323329776), (17.593477497183326, 46.75027497926445)],
}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--project", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--export", action="store_true",
                     help="also export the result as the basin_boundaries EE asset")
    args = ap.parse_args()
    import ee
    ee.Initialize(project=args.project)
    _ee, _a, runner, _gj, context = _init_ee(args.project)
    geom = context["geometry"]
    geom_crs = geom.projection().crs().getInfo()
    if geom_crs != "EPSG:3035":
        raise RuntimeError(f"expected context geometry in EPSG:3035, got {geom_crs}")
    ring = geom.getInfo()

    if ring["type"] == "Polygon":
        part_rings = [ring["coordinates"][0]]
    elif ring["type"] == "MultiPolygon":
        part_rings = [part[0] for part in ring["coordinates"]]
    else:
        raise RuntimeError(f"unexpected geometry type: {ring['type']}")
    planar_parts = [Polygon(r) for r in part_rings]
    poly_multi = unary_union(planar_parts)
    lake_area_km2 = poly_multi.area / 1e6

    if len(planar_parts) != 2:
        raise RuntimeError(f"expected the SPACE-002 erosion to disconnect the lake into 2 "
                            f"parts (Tihany channel), found {len(planar_parts)}")
    main_part, east_part = sorted(planar_parts, key=lambda g: g.centroid.x)

    to_planar = Transformer.from_crs("EPSG:4326", "EPSG:3035", always_xy=True)
    to_geo = Transformer.from_crs("EPSG:3035", "EPSG:4326", always_xy=True)

    # Real medial-axis centerline + local width profile of the actual approved polygon --
    # the digitized figure lines are only used below to pick an anchor arc-length position
    # on this, never to dictate the cut's exact position or angle (see module docstring).
    p0_approx, p1_approx = farthest_pair(main_part)
    path_pts, _vertices, _comp_vertices = extract_centerline(main_part, p0_approx, p1_approx)
    s_grid, centerline, _total_len = resample_centerline(path_pts, step_m=100.0)
    tangents = local_tangents(centerline, step_m=100.0)
    _widths, smoothed = width_profile_curved(main_part, centerline, tangents)

    def nearest_real_minimum(lonlat_pair, search_half_km: float):
        """Anchor arc-length position from the digitized line's midpoint, then snap to the
        nearest local width-minimum on the REAL polygon within `search_half_km` of it."""
        (lon0, lat0), (lon1, lat1) = lonlat_pair
        x0, y0 = to_planar.transform(lon0, lat0)
        x1, y1 = to_planar.transform(lon1, lat1)
        anchor = (np.array([x0, y0]) + np.array([x1, y1])) / 2.0
        anchor_arc_km = float(s_grid[int(np.argmin(np.linalg.norm(centerline - anchor, axis=1)))] / 1000.0)
        lo, hi = anchor_arc_km - search_half_km, anchor_arc_km + search_half_km
        mask = (s_grid / 1000.0 >= lo) & (s_grid / 1000.0 <= hi)
        idxs = np.nonzero(mask)[0]
        local_min_idx = int(idxs[np.argmin(smoothed[idxs])])
        return centerline[local_min_idx], tangents[local_min_idx], float(s_grid[local_min_idx] / 1000.0)

    # Search windows sized to each anchor's own distance to its real local minimum, found
    # during review (I/II: anchor ~10.5 km, real minimum at 7.0 km; II/III: anchor ~25.7 km,
    # real minimum at 22.5 km -- a secondary pinch the pure-prominence search had skipped).
    c1, t1, arc1 = nearest_real_minimum(DIGITIZED_LINES_LONLAT["I_II"], search_half_km=5.0)
    c2, t2, arc2 = nearest_real_minimum(DIGITIZED_LINES_LONLAT["II_III"], search_half_km=5.0)
    print(json.dumps({"SNAPPED_DIVIDER_ARC_KM": {"I_II": round(arc1, 2), "II_III": round(arc2, 2)},
                       "SNAPPED_DIVIDER_LONLAT": {
                           "I_II": [round(v, 4) for v in to_geo.transform(*c1)],
                           "II_III": [round(v, 4) for v in to_geo.transform(*c2)]}},
                      sort_keys=True), flush=True)

    # order west->east along the lake's long axis so cut_sequential peels basins off correctly
    dividers_in_order = sorted([("I_II", c1, t1, arc1), ("II_III", c2, t2, arc2)],
                                key=lambda d: d[3])
    dividers = [(d[1], d[2]) for d in dividers_in_order]
    labels = ["I", "II", "III"]

    far_ref_point = p1_approx
    basins = cut_sequential(main_part, dividers, far_ref_point, labels)
    basins["IV"] = east_part

    areas = {k: v.area / 1e6 for k, v in basins.items()}
    total = sum(areas.values())
    monotonic = areas["I"] < areas["II"] < areas["III"] < areas["IV"]
    print(json.dumps({
        "DIGITIZED_BASIN_AREAS_KM2": {k: round(v, 2) for k, v in areas.items()},
        "AREA_SUM_KM2": round(total, 2), "LAKE_AREA_KM2": round(lake_area_km2, 2),
        "MONOTONIC_INCREASE_I_LT_II_LT_III_LT_IV": monotonic,
    }, sort_keys=True, indent=2), flush=True)
    if abs(total - lake_area_km2) > 1.0:
        raise RuntimeError(f"basin area sum {total:.2f} != lake area {lake_area_km2:.2f}")

    _render(args.out, basins, dividers)

    if args.export:
        _export(ee, args.project, basins, poly_multi, to_geo)
    return 0


def _export(ee, project: str, basins: dict, poly_multi, to_geo) -> None:
    from shapely.ops import transform as shp_transform

    def to_lonlat_geojson(basin_poly) -> dict:
        geoms = [basin_poly] if basin_poly.geom_type == "Polygon" else list(basin_poly.geoms)
        geoms = [g for g in geoms if g.area > 1000.0]  # drop stray slivers from the cut
        lonlat_geoms = [shp_transform(lambda x, y: to_geo.transform(x, y), g) for g in geoms]
        if len(lonlat_geoms) == 1:
            return {"type": "Polygon", "coordinates": [list(lonlat_geoms[0].exterior.coords)]}
        return {"type": "MultiPolygon",
                "coordinates": [[list(g.exterior.coords)] for g in lonlat_geoms]}

    folder = f"projects/{project}/assets/{ASSET_SUBFOLDER}"
    asset_id = folder + "/basin_boundaries"

    whole_lake_geojson = to_lonlat_geojson(poly_multi)
    region_features = [ee.Feature(ee.Geometry(whole_lake_geojson), {
        "region_id": "whole_lake", "region_name": "Whole lake", "role": "whole_lake"})]
    for label in ("I", "II", "III", "IV"):
        basin_geojson = to_lonlat_geojson(basins[label])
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


def _asset_exists(ee, asset_id: str) -> bool:
    try:
        ee.data.getAsset(asset_id)
        return True
    except Exception:
        return False


def _render(out_path, basins, dividers):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    fig, ax = plt.subplots(figsize=(10, 8))
    colors = {"I": "#fee08b", "II": "#fc8d59", "III": "#99d594", "IV": "#3288bd"}
    for label, poly in basins.items():
        geoms = [poly] if poly.geom_type == "Polygon" else list(poly.geoms)
        for g in geoms:
            gx, gy = g.exterior.xy
            ax.fill(gx, gy, color=colors[label], alpha=0.6, label=f"Basin {label}")
            ax.plot(gx, gy, color="black", lw=0.8)
    for center, tangent in dividers:
        perp = np.array([-tangent[1], tangent[0]])
        a = center - perp * 20000.0
        b = center + perp * 20000.0
        ax.plot([a[0], b[0]], [a[1], b[1]], color="red", lw=1.5)
    ax.set_title("Basins cut from digitized Li (2024) divider lines")
    ax.set_aspect("equal")
    handles, labels_ = ax.get_legend_handles_labels()
    by_label = dict(zip(labels_, handles))
    ax.legend(by_label.values(), by_label.keys(), loc="lower right", fontsize=9)
    fig.tight_layout()
    fig.savefig(out_path, dpi=140)
    print(json.dumps({"RENDERED": str(out_path)}))


if __name__ == "__main__":
    sys.exit(main())
