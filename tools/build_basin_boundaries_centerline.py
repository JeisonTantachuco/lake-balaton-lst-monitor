"""SPACE-003 (revision) -- exploratory script to rebuild the 4-basin dividers using a
*curved* centerline (medial axis) instead of one straight global long-axis line.

Why: the first SPACE-003 implementation (tools/build_basin_boundaries.py) slices the
lake perpendicular to a single straight line (the farthest-apart boundary-point pair).
That is a good approximation where the lake is straight, but Balaton bends noticeably
around Badacsony/Szigliget, so "perpendicular to the global straight axis" drifts away
from "actually across the lake" there -- and the II/III divider landed near Révfülöp
instead of the real geomorphological pinch near Badacsony that Li et al. (2024) and
Hatvani et al. (2020) both show.

This script instead:
  1. Builds the lake's medial-axis skeleton via a Voronoi diagram of densely sampled
     shoreline points, keeping only Voronoi vertices that fall inside the polygon.
  2. Finds the shortest path across that skeleton between the lake's two farthest-apart
     points -- this is the curved centerline, and it bends with the real shoreline.
  3. Measures width perpendicular to the *local* centerline tangent at each point along
     it (not a fixed global direction), smooths, and finds width-minima the same way as
     before (scipy.signal.find_peaks, prominence >=500 m, >=3 km apart).
  4. Cuts the polygon at each divider using the true local shore-to-shore chord at that
     point (found by probing a long perpendicular line and keeping only the crossing
     points nearest the centerline), not a coordinate-based box.

READ-ONLY / exploratory: this script does not export anything or touch Earth Engine
assets. It only fetches the already-approved lake polygon transiently (same as
build_basin_boundaries.py) and renders a comparison PNG for visual review before any
decision to adopt it.

Usage: .venv-geometry-audit/Scripts/python.exe tools/build_basin_boundaries_centerline.py \
    --project ee-jtantaroman --out /path/to/centerline_check.png
"""
from __future__ import annotations
import argparse, json, sys
from pathlib import Path

import numpy as np
from scipy.signal import find_peaks
from scipy.spatial import Voronoi
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import shortest_path, connected_components
from shapely import contains_xy
from shapely.geometry import Polygon, LineString, Point
from shapely.ops import transform as shp_transform, unary_union, split as shp_split

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(Path(__file__).resolve().parent))
from run_anomaly_engine_ee import _init_ee  # noqa: E402
from build_basin_boundaries import width_profile as straight_width_profile  # noqa: E402
from build_basin_boundaries import find_dividers_km as straight_find_dividers  # noqa: E402

BASIN_NAMES = {"I": "Keszthely", "II": "Szigliget", "III": "Szemes", "IV": "Siofok"}
PROMINENCE_M = 500.0
MIN_SEPARATION_KM = 3.0
PROBE_HALF_WIDTH_M = 20000.0


def farthest_pair(poly: Polygon):
    pts = np.array(poly.exterior.coords)
    idx = np.linspace(0, len(pts) - 1, 1500).astype(int)
    sub = pts[idx]
    d2 = ((sub[:, None, :] - sub[None, :, :]) ** 2).sum(axis=2)
    i, j = np.unravel_index(np.argmax(d2), d2.shape)
    p0, p1 = sub[i], sub[j]
    if p0[0] > p1[0]:
        p0, p1 = p1, p0
    return p0, p1


def build_medial_axis_graph(poly: Polygon, boundary_step_m: float = 60.0):
    """Voronoi diagram of densely sampled shoreline points; keep only vertices inside
    the polygon. Returns (vertices_inside[k,2], sparse_adjacency[k,k] of edge lengths)."""
    length = poly.exterior.length
    n_bnd = max(800, int(length / boundary_step_m))
    s_vals = np.linspace(0, length, n_bnd, endpoint=False)
    bnd_pts = np.array([poly.exterior.interpolate(float(s)).coords[0] for s in s_vals])

    vor = Voronoi(bnd_pts)
    inside = contains_xy(poly, vor.vertices[:, 0], vor.vertices[:, 1])
    keep_idx = np.nonzero(inside)[0]
    remap = -np.ones(len(vor.vertices), dtype=int)
    remap[keep_idx] = np.arange(len(keep_idx))

    rows, cols, weights = [], [], []
    for a, b in vor.ridge_vertices:
        if a == -1 or b == -1:
            continue
        if not inside[a] or not inside[b]:
            continue
        ra, rb = remap[a], remap[b]
        w = float(np.linalg.norm(vor.vertices[a] - vor.vertices[b]))
        rows += [ra, rb]
        cols += [rb, ra]
        weights += [w, w]

    n = len(keep_idx)
    graph = csr_matrix((weights, (rows, cols)), shape=(n, n))
    return vor.vertices[keep_idx], graph


def extract_centerline(poly: Polygon, p0_approx, p1_approx):
    vertices, graph = build_medial_axis_graph(poly)
    n_components, labels = connected_components(graph, directed=False)
    # keep only the largest connected component of the skeleton
    sizes = np.bincount(labels)
    main_label = int(np.argmax(sizes))
    comp_idx = np.nonzero(labels == main_label)[0]
    comp_vertices = vertices[comp_idx]

    start_local = int(np.argmin(np.linalg.norm(comp_vertices - p0_approx, axis=1)))
    end_local = int(np.argmin(np.linalg.norm(comp_vertices - p1_approx, axis=1)))

    sub_graph = graph[comp_idx][:, comp_idx]
    dist, predecessors = shortest_path(sub_graph, method="D", directed=False,
                                        indices=start_local, return_predecessors=True)
    if not np.isfinite(dist[end_local]):
        raise RuntimeError("medial-axis skeleton is disconnected between the two lake ends")

    path_local = [end_local]
    while path_local[-1] != start_local:
        path_local.append(int(predecessors[path_local[-1]]))
    path_local.reverse()
    path_pts = comp_vertices[path_local]
    return path_pts, vertices, comp_vertices


def resample_centerline(path_pts: np.ndarray, step_m: float = 100.0):
    seg = np.linalg.norm(np.diff(path_pts, axis=0), axis=1)
    cum = np.concatenate([[0.0], np.cumsum(seg)])
    total = cum[-1]
    s_grid = np.arange(0.0, total, step_m)
    x = np.interp(s_grid, cum, path_pts[:, 0])
    y = np.interp(s_grid, cum, path_pts[:, 1])
    return s_grid, np.column_stack([x, y]), total


def local_tangents(centerline: np.ndarray, step_m: float, window_m: float = 600.0):
    win = max(1, int(window_m / step_m))
    n = len(centerline)
    tangents = np.zeros_like(centerline)
    for k in range(n):
        a = max(0, k - win)
        b = min(n - 1, k + win)
        v = centerline[b] - centerline[a]
        norm = np.linalg.norm(v)
        tangents[k] = v / norm if norm > 0 else np.array([1.0, 0.0])
    return tangents


def width_profile_curved(poly: Polygon, centerline: np.ndarray, tangents: np.ndarray,
                          margin_steps: int = 10):
    n = len(centerline)
    widths = np.zeros(n)
    for k in range(margin_steps, n - margin_steps):
        center = centerline[k]
        t = tangents[k]
        perp = np.array([-t[1], t[0]])
        a = center - perp * PROBE_HALF_WIDTH_M
        b = center + perp * PROBE_HALF_WIDTH_M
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
    return widths, smoothed


def find_dividers_idx(smoothed: np.ndarray, step_m: float, n: int) -> list[int]:
    distance_steps = int(MIN_SEPARATION_KM * 1000 / step_m)
    peaks, props = find_peaks(-smoothed, prominence=PROMINENCE_M, distance=distance_steps)
    order = np.argsort(-props["prominences"])[:n]
    chosen = sorted(peaks[order])
    if len(chosen) != n:
        raise RuntimeError(f"expected {n} significant narrows, found {len(chosen)}")
    return chosen


def chord_at(poly: Polygon, center: np.ndarray, tangent: np.ndarray) -> LineString:
    """The true local shore-to-shore cross-section at `center`, found by probing a long
    perpendicular line and keeping the two polygon-boundary crossings nearest `center`
    on each side, then extending slightly past the shore for a clean split."""
    perp = np.array([-tangent[1], tangent[0]])
    a = center - perp * PROBE_HALF_WIDTH_M
    b = center + perp * PROBE_HALF_WIDTH_M
    probe = LineString([a, b])
    boundary_inter = poly.exterior.intersection(probe)
    pts = list(boundary_inter.geoms) if hasattr(boundary_inter, "geoms") else [boundary_inter]
    pts = [p for p in pts if p.geom_type == "Point"]
    if len(pts) < 2:
        raise RuntimeError(f"expected >=2 shore crossings at a divider, found {len(pts)}")
    cpt = Point(center)
    signed = []
    for p in pts:
        vec = np.array(p.coords[0]) - center
        signed.append((float(np.dot(vec, perp)), p))
    neg = [s for s in signed if s[0] < 0]
    pos = [s for s in signed if s[0] > 0]
    if not neg or not pos:
        raise RuntimeError("divider probe did not cross the shore on both sides")
    p_minus = max(neg, key=lambda s: s[0])[1]
    p_plus = min(pos, key=lambda s: s[0])[1]
    # extend 20 m past each true shore crossing so the split line cleanly exits the polygon
    v = np.array(p_plus.coords[0]) - np.array(p_minus.coords[0])
    v_unit = v / np.linalg.norm(v)
    a_ext = np.array(p_minus.coords[0]) - v_unit * 20.0
    b_ext = np.array(p_plus.coords[0]) + v_unit * 20.0
    return LineString([a_ext, b_ext])


def cut_sequential(poly: Polygon, dividers: list[tuple[np.ndarray, np.ndarray]],
                    far_ref_point: np.ndarray, labels: list[str]) -> dict[str, Polygon]:
    """Cut `poly` at each divider (center, tangent), in ascending-arclength order,
    peeling off one basin at a time from the near (p0) end."""
    remaining = poly
    basins: dict[str, Polygon] = {}
    for label, (center, tangent) in zip(labels[:-1], dividers):
        chord = chord_at(poly, center, tangent)
        pieces = list(shp_split(remaining, chord).geoms)
        if len(pieces) != 2:
            raise RuntimeError(f"expected a clean 2-way split at divider {label}, got {len(pieces)} pieces")
        far_pt = Point(far_ref_point)
        contains_far = [p.buffer(1.0).contains(far_pt) for p in pieces]
        if sum(contains_far) != 1:
            raise RuntimeError(f"ambiguous split classification at divider {label}")
        after = pieces[contains_far.index(True)]
        before = pieces[contains_far.index(False)]
        basins[label] = before
        remaining = after
    basins[labels[-1]] = remaining
    return basins


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--project", required=True)
    ap.add_argument("--out", required=True, help="output PNG path for visual review")
    args = ap.parse_args()
    import ee
    ee.Initialize(project=args.project)
    _ee, _audit010, runner, _gj, context = _init_ee(args.project)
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

    if len(planar_parts) == 1:
        main_part = planar_parts[0]
        east_part = None
        n_dividers = 3
        main_labels = ("I", "II", "III", "IV")
    elif len(planar_parts) == 2:
        main_part, east_part = sorted(planar_parts, key=lambda g: g.centroid.x)
        n_dividers = 2
        main_labels = ("I", "II", "III")
    else:
        raise RuntimeError(f"expected 1 or 2 disconnected parts after erosion, found {len(planar_parts)}")

    # old (straight-axis) result, for the side-by-side comparison plot
    old_p0, old_p1, old_axis_unit, old_perp_unit, old_axis_len, old_positions, old_smoothed = \
        straight_width_profile(main_part)
    old_dividers_km = straight_find_dividers(old_positions, old_smoothed, n_dividers)

    # new (curved centerline) result
    p0_approx, p1_approx = farthest_pair(main_part)
    path_pts, all_skeleton_vertices, comp_vertices = extract_centerline(main_part, p0_approx, p1_approx)
    step_m = 100.0
    s_grid, centerline, total_len = resample_centerline(path_pts, step_m=step_m)
    tangents = local_tangents(centerline, step_m)
    widths, smoothed = width_profile_curved(main_part, centerline, tangents)
    margin_steps = int(500.0 / step_m)
    divider_idx = find_dividers_idx(smoothed[margin_steps:-margin_steps], step_m, n_dividers)
    divider_idx = [i + margin_steps for i in divider_idx]

    dividers = [(centerline[i], tangents[i]) for i in divider_idx]
    far_ref_point = centerline[-1] + tangents[-1] * 1000.0  # just past the far end, inside-ish
    # use the actual far end point of main_part's own farthest pair instead (guaranteed inside)
    far_ref_point = p1_approx
    basins_curved = cut_sequential(main_part, dividers, far_ref_point, list(main_labels))
    if east_part is not None:
        basins_curved["IV"] = east_part

    total_curved_area = sum(g.area for g in basins_curved.values()) / 1e6
    print(json.dumps({
        "OLD_STRAIGHT_AXIS_DIVIDERS_KM": [round(d, 2) for d in old_dividers_km],
        "NEW_CENTERLINE_DIVIDERS_KM": [round(s_grid[i] / 1000.0, 2) for i in divider_idx],
        "CENTERLINE_TOTAL_LEN_KM": round(total_len / 1000.0, 2),
        "OLD_AXIS_LEN_KM": round(old_axis_len / 1000.0, 2),
        "NEW_BASIN_AREAS_KM2": {k: round(v.area / 1e6, 2) for k, v in basins_curved.items()},
        "NEW_AREA_SUM_KM2": round(total_curved_area, 2),
        "LAKE_AREA_KM2": round(lake_area_km2, 2),
    }, sort_keys=True, indent=2), flush=True)
    if abs(total_curved_area - lake_area_km2) > 1.0:
        raise RuntimeError(f"basin area sum {total_curved_area:.2f} != lake area {lake_area_km2:.2f}")

    _render(args.out, poly_multi, main_part, east_part,
            old_p0, old_axis_unit, old_perp_unit, old_axis_len, old_dividers_km,
            centerline, dividers, basins_curved)
    return 0


def _render(out_path, poly_multi, main_part, east_part,
            old_p0, old_axis_unit, old_perp_unit, old_axis_len, old_dividers_km,
            centerline, dividers, basins_curved):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    fig, axes = plt.subplots(1, 2, figsize=(16, 8))
    colors = {"I": "#fee08b", "II": "#fc8d59", "III": "#99d594", "IV": "#3288bd"}

    def plot_poly(ax, poly, **kw):
        if poly.geom_type == "Polygon":
            xs, ys = poly.exterior.xy
            ax.plot(xs, ys, **kw)
        else:
            for g in poly.geoms:
                xs, ys = g.exterior.xy
                ax.plot(xs, ys, **kw)

    ax = axes[0]
    ax.set_title("OLD: straight global axis")
    plot_poly(ax, poly_multi, color="black", lw=1)
    for t_km in old_dividers_km:
        t = t_km * 1000.0
        c = old_p0 + old_axis_unit * t
        a = c - old_perp_unit * PROBE_HALF_WIDTH_M
        b = c + old_perp_unit * PROBE_HALF_WIDTH_M
        ax.plot([a[0], b[0]], [a[1], b[1]], color="red", lw=1.5)
    axis_a = old_p0
    axis_b = old_p0 + old_axis_unit * old_axis_len
    ax.plot([axis_a[0], axis_b[0]], [axis_a[1], axis_b[1]], color="blue", lw=0.8, ls="--")
    ax.set_aspect("equal")

    ax = axes[1]
    ax.set_title("NEW: curved centerline (medial axis)")
    for label, poly in basins_curved.items():
        xs, ys = ([], [])
        geoms = [poly] if poly.geom_type == "Polygon" else list(poly.geoms)
        for g in geoms:
            gx, gy = g.exterior.xy
            ax.fill(gx, gy, color=colors[label], alpha=0.5, label=f"Basin {label}")
            ax.plot(gx, gy, color="black", lw=0.8)
    ax.plot(centerline[:, 0], centerline[:, 1], color="blue", lw=1.2, ls="--", label="centerline")
    for center, tangent in dividers:
        perp = np.array([-tangent[1], tangent[0]])
        a = center - perp * PROBE_HALF_WIDTH_M
        b = center + perp * PROBE_HALF_WIDTH_M
        ax.plot([a[0], b[0]], [a[1], b[1]], color="red", lw=1.5)
    ax.set_aspect("equal")
    ax.legend(loc="lower right", fontsize=8)

    fig.tight_layout()
    fig.savefig(out_path, dpi=140)
    print(json.dumps({"RENDERED": str(out_path)}))


if __name__ == "__main__":
    sys.exit(main())
