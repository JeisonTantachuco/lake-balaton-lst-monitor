// Lake Balaton: Landsat monthly surface temperature check (paste into the GEE Code Editor).
// Reproduces exactly how the validation computed one Landsat monthly value:
//   1. all Landsat 5/7/8/9 Collection 2 Level-2 scenes touching the lake in that month
//   2. surface temperature: DN * 0.00341802 + 149.0 - 273.15  (deg C)
//   3. cloud, dilated cloud and cloud shadow removed (QA_PIXEL bits 3, 1, 4)
//   4. per-pixel mean over all scenes of the month, then mean over the lake
//      (lake = published polygon shrunk inward by 926.6 m, one MODIS pixel)
// Compare the printed value with the validation table (e.g. 2024-08 = 25.58 C).
// Note: the validation covers 2003-2024; later months can be run but have no reference value.

var YEAR = 2024;
var MONTH = 8;

var lake = ee.FeatureCollection('projects/ee-jtantaroman/assets/balaton_anomaly/lake_boundary')
  .geometry().buffer(-926.6254331387497);

var BANDS = {
  'LANDSAT/LT05/C02/T1_L2': 'ST_B6',
  'LANDSAT/LE07/C02/T1_L2': 'ST_B6',
  'LANDSAT/LC08/C02/T1_L2': 'ST_B10',
  'LANDSAT/LC09/C02/T1_L2': 'ST_B10'
};
var start = ee.Date.fromYMD(YEAR, MONTH, 1);
var end = start.advance(1, 'month');

function prep(band) {
  return function (img) {
    var qa = img.select('QA_PIXEL');
    var clear = qa.bitwiseAnd(1 << 1).eq(0)    // dilated cloud
      .and(qa.bitwiseAnd(1 << 3).eq(0))          // cloud
      .and(qa.bitwiseAnd(1 << 4).eq(0));         // cloud shadow
    var stC = img.select(band).multiply(0.00341802).add(149.0).subtract(273.15)
      .updateMask(clear).rename('st_c');
    var clearPct = ee.Number(stC.mask().reduceRegion({
      reducer: ee.Reducer.mean(), geometry: lake, scale: 100, maxPixels: 5e6, bestEffort: true
    }).get('st_c')).multiply(100);
    var lakeMean = stC.reduceRegion({
      reducer: ee.Reducer.mean(), geometry: lake, scale: 100, maxPixels: 5e6, bestEffort: true
    }).get('st_c');
    return stC.set({
      date: img.date().format('YYYY-MM-dd HH:mm'), satellite: img.get('SPACECRAFT_ID'),
      lake_clear_pct: clearPct, lake_mean_c: lakeMean
    });
  };
}

var scenes = ee.ImageCollection([]);
Object.keys(BANDS).forEach(function (id) {
  scenes = scenes.merge(ee.ImageCollection(id).filterBounds(lake).filterDate(start, end)
    .map(prep(BANDS[id])));
});
scenes = scenes.sort('system:time_start');

var monthly = scenes.mean().clip(lake);
var value = monthly.reduceRegion({
  reducer: ee.Reducer.mean(), geometry: lake, scale: 100, maxPixels: 5e6, bestEffort: true
}).get('st_c');

print('Month', YEAR + '-' + MONTH);
print('Scenes used (incl. cloudy ones)', scenes.size());
print('Landsat monthly lake mean (deg C)  <- compare with validation', value);
print('Per scene: date (UTC), satellite, % of lake clear, lake mean of the clear part',
  scenes.toList(100).map(function (i) {
    i = ee.Image(i);
    return [i.get('date'), i.get('satellite'), i.get('lake_clear_pct'), i.get('lake_mean_c')];
  }));
print(ui.Chart.image.histogram(monthly, lake, 100).setOptions({
  title: 'Monthly Landsat temperature, lake pixels', hAxis: {title: 'deg C'}, legend: {position: 'none'}
}));

var mm = ee.Dictionary(monthly.reduceRegion({
  reducer: ee.Reducer.percentile([2, 98]), geometry: lake, scale: 100, maxPixels: 5e6, bestEffort: true
}));
mm.evaluate(function (d) {
  var vis = {min: Math.floor(d.st_c_p2), max: Math.ceil(d.st_c_p98),
    palette: ['313695', '4575b4', '74add1', 'abd9e9', 'fee090', 'fdae61', 'f46d43', 'd73027', 'a50026']};
  Map.addLayer(monthly, vis, 'Landsat monthly mean ' + YEAR + '-' + MONTH + ' (' + vis.min + ' to ' + vis.max + ' C)');
  print('Map colour range (deg C)', vis.min + ' to ' + vis.max);
});
Map.addLayer(ee.Image().paint(lake, 0, 2), {palette: ['000000']}, 'Lake used (shrunk 926.6 m)');
Map.centerObject(lake, 10);
// Click any pixel with the Inspector tab to read its temperature.
