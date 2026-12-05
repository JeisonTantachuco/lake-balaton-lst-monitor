/*
 * First MODIS preprocessing diagnostic prototype.
 *
 * Controlling specification: docs/FIRST_PROTOTYPE_SPECIFICATION.md
 * (PROTO-001 as amended by PROTO-002).
 * This file intentionally contains no UI, Export, asset, deployment, climatology,
 * anomaly, percentile, classification, aggregation, Landsat, or ERA5-Land code.
 *
 * Earth Engine Code Editor: paste this file first, then the test file. Nothing is
 * executed automatically. Node.js may require this file for pure-JavaScript tests.
 */

var ModisPreprocessingPrototype = (function () {
  'use strict';

  var VERSION = {
    schema: 'modis_diagnostic_schema_v2_sparse_omission',
    rule: 'strict_engineering_qa_v1',
    specification: 'PROTO-001+PROTO-002_2026-08-17',
    implementation: 'modis_preprocessing_prototype_v2',
    geometry: 'szemesi_station_250m_v0',
    histogram: 'fixed_index_array_v1'
  };

  var DATE_START = '2024-07-01';
  var DATE_END_EXCLUSIVE = '2024-07-15';
  var WATER_SEMANTICS = 'provisional_geometry_proxy_not_authoritative_water_mask';
  var WATER_WARNING = 'ROI is a provisional geometry proxy, not an authoritative water mask or application-grade coverage denominator.';
  var NUMERIC_RANGE_WARNING = 'Provider numeric ranges only; no physical-plausibility temperature threshold is applied.';
  var TIME_WARNING = 'View time is per-pixel local solar hour; no local observation datetime or rollover is constructed.';

  var STREAM_CONFIGS = [
    {
      stream_id: 'terra_day', platform: 'Terra', phase: 'day',
      collection_id: 'MODIS/061/MOD11A1', lst_band: 'LST_Day_1km',
      qc_band: 'QC_Day', view_time_band: 'Day_view_time',
      view_angle_band: 'Day_view_angle', clear_coverage_band: 'Clear_day_cov'
    },
    {
      stream_id: 'terra_night', platform: 'Terra', phase: 'night',
      collection_id: 'MODIS/061/MOD11A1', lst_band: 'LST_Night_1km',
      qc_band: 'QC_Night', view_time_band: 'Night_view_time',
      view_angle_band: 'Night_view_angle', clear_coverage_band: 'Clear_night_cov'
    },
    {
      stream_id: 'aqua_day', platform: 'Aqua', phase: 'day',
      collection_id: 'MODIS/061/MYD11A1', lst_band: 'LST_Day_1km',
      qc_band: 'QC_Day', view_time_band: 'Day_view_time',
      view_angle_band: 'Day_view_angle', clear_coverage_band: 'Clear_day_cov'
    },
    {
      stream_id: 'aqua_night', platform: 'Aqua', phase: 'night',
      collection_id: 'MODIS/061/MYD11A1', lst_band: 'LST_Night_1km',
      qc_band: 'QC_Night', view_time_band: 'Night_view_time',
      view_angle_band: 'Night_view_angle', clear_coverage_band: 'Clear_night_cov'
    }
  ];

  function schemaField(name, type, nullable) {
    return Object.freeze ? Object.freeze({name: name, type: type, nullable: nullable}) :
      {name: name, type: type, nullable: nullable};
  }

  var SCHEMA_MANIFEST = [
    schemaField('schema_version', 'string', false),
    schemaField('rule_version', 'string', false),
    schemaField('specification_version', 'string', false),
    schemaField('implementation_version_or_hash', 'string', false),
    schemaField('run_timestamp_utc', 'string', false),
    schemaField('date_utc', 'string', false),
    schemaField('stream_id', 'string', false),
    schemaField('platform', 'string', false),
    schemaField('phase', 'string', false),
    schemaField('collection_id', 'string', false),
    schemaField('lst_band', 'string', false),
    schemaField('qc_band', 'string', false),
    schemaField('view_time_band', 'string', false),
    schemaField('view_angle_band', 'string', false),
    schemaField('clear_coverage_band', 'string', false),
    schemaField('projection_reference_image_id', 'string', false),
    schemaField('source_image_count', 'int64', false),
    schemaField('source_image_id', 'string', true),
    schemaField('source_system_time_start', 'int64', true),
    schemaField('source_image_ids_if_duplicate', 'list<string>', false),
    schemaField('geometry_id', 'string', false),
    schemaField('geometry_status', 'string', false),
    schemaField('geometry_source_citation', 'string', false),
    schemaField('geometry_coordinate_normalization_note', 'string', false),
    schemaField('geometry_area_m2', 'float64', false),
    schemaField('source_crs', 'string', false),
    schemaField('source_crs_transform', 'list<float64>[6]', false),
    schemaField('nominal_scale_m', 'float64', false),
    schemaField('reducer_scale_or_transform', 'list<float64>[6]', false),
    schemaField('best_effort', 'boolean', false),
    schemaField('resampling_policy', 'string', false),
    schemaField('eligible_roi_area_m2', 'float64', false),
    schemaField('accepted_roi_fraction', 'float64', true),
    schemaField('provisional_eligible_water_area_m2', 'float64', false),
    schemaField('provisional_valid_water_area_m2', 'float64', true),
    schemaField('provisional_valid_water_coverage_fraction', 'float64', true),
    schemaField('water_area_semantics', 'string', false),
    schemaField('qc_observed_area_m2', 'float64', true),
    schemaField('produced_lst_area_m2', 'float64', true),
    schemaField('accepted_area_m2', 'float64', true),
    schemaField('produced_rejected_area_m2', 'float64', true),
    schemaField('cloud_area_m2', 'float64', true),
    schemaField('noncloud_no_retrieval_area_m2', 'float64', true),
    schemaField('missing_qc_area_m2', 'float64', true),
    schemaField('unclassified_area_m2', 'float64', true),
    schemaField('overlap_excess_area_m2', 'float64', true),
    schemaField('area_partition_sum_m2', 'float64', true),
    schemaField('area_partition_residual_m2', 'float64', true),
    schemaField('area_partition_absolute_error_m2', 'float64', true),
    schemaField('area_partition_relative_error', 'float64', true),
    schemaField('area_partition_tolerance_m2', 'float64', true),
    schemaField('area_partition_pass', 'boolean', true),
    schemaField('eligible_pixel_center_count', 'int64', true),
    schemaField('qc_observed_pixel_center_count', 'int64', true),
    schemaField('produced_lst_pixel_center_count', 'int64', true),
    schemaField('accepted_pixel_center_count', 'int64', true),
    schemaField('produced_rejected_pixel_center_count', 'int64', true),
    schemaField('cloud_pixel_center_count', 'int64', true),
    schemaField('noncloud_no_retrieval_pixel_center_count', 'int64', true),
    schemaField('missing_qc_pixel_center_count', 'int64', true),
    schemaField('temperature_k_mean', 'float64', true),
    schemaField('temperature_k_min', 'float64', true),
    schemaField('temperature_k_max', 'float64', true),
    schemaField('temperature_c_mean', 'float64', true),
    schemaField('temperature_c_min', 'float64', true),
    schemaField('temperature_c_max', 'float64', true),
    schemaField('provider_numeric_range_only', 'boolean', false),
    schemaField('view_time_basis', 'string', false),
    schemaField('view_time_local_solar_hour_area_weighted_mean', 'float64', true),
    schemaField('view_time_local_solar_hour_min', 'float64', true),
    schemaField('view_time_local_solar_hour_max', 'float64', true),
    schemaField('view_angle_degrees_area_weighted_mean', 'float64', true),
    schemaField('view_angle_degrees_min', 'float64', true),
    schemaField('view_angle_degrees_max', 'float64', true),
    schemaField('clear_coverage_semantics', 'string', false),
    schemaField('clear_coverage_scaled_mean', 'float64', true),
    schemaField('clear_coverage_scaled_min', 'float64', true),
    schemaField('clear_coverage_scaled_max', 'float64', true),
    schemaField('qc_byte_histogram', 'list<int64>[256]', true),
    schemaField('mandatory_qa_count_histogram', 'list<int64>[4]', true),
    schemaField('mandatory_qa_area_histogram_m2', 'list<float64>[4]', true),
    schemaField('data_quality_count_histogram', 'list<int64>[4]', true),
    schemaField('data_quality_area_histogram_m2', 'list<float64>[4]', true),
    schemaField('emissivity_error_count_histogram', 'list<int64>[4]', true),
    schemaField('emissivity_error_area_histogram_m2', 'list<float64>[4]', true),
    schemaField('lst_error_count_histogram', 'list<int64>[4]', true),
    schemaField('lst_error_area_histogram_m2', 'list<float64>[4]', true),
    schemaField('histogram_serialization_version', 'string', false),
    schemaField('row_state', 'string', false),
    schemaField('state_reason', 'string', false),
    schemaField('has_cloud', 'boolean', true),
    schemaField('has_rejected_qa', 'boolean', true),
    schemaField('has_noncloud_no_retrieval', 'boolean', true),
    schemaField('has_missing_qc', 'boolean', true),
    schemaField('failure_reason_count', 'int64', true),
    schemaField('has_mixed_failure_reasons', 'boolean', true),
    schemaField('null_reason', 'string', true),
    schemaField('validation_errors', 'list<string>', false),
    schemaField('validation_warnings', 'list<string>', false),
    schemaField('notes', 'string', true)
  ];

  function getSchemaManifest() {
    return SCHEMA_MANIFEST.map(function (entry) {
      return {name: entry.name, type: entry.type, nullable: entry.nullable};
    });
  }

  function getOrderedSchemaSelectors() {
    return SCHEMA_MANIFEST.map(function (entry) { return entry.name; });
  }

  function getRequiredSchemaSelectors() {
    return SCHEMA_MANIFEST.filter(function (entry) { return !entry.nullable; })
      .map(function (entry) { return entry.name; });
  }

  function numericPredicateToBoolean(condition) {
    return ee.Algorithms.IsEqual(ee.Number(ee.Algorithms.If(condition, 1, 0)), 1);
  }

  function asDoubleList(values) {
    return ee.List(values).map(function (value) { return ee.Number(value).toDouble(); });
  }

  function getStreamConfigurations() {
    return STREAM_CONFIGS.map(function (config) {
      var copy = {};
      Object.keys(config).forEach(function (key) { copy[key] = config[key]; });
      copy.lst_scale = 0.02;
      copy.lst_offset_c = -273.15;
      copy.lst_raw_min = 7500;
      copy.lst_raw_max = 65535;
      copy.view_time_scale = 0.1;
      copy.view_time_raw_min = 0;
      copy.view_time_raw_max = 240;
      copy.view_angle_offset = -65;
      copy.view_angle_raw_min = 0;
      copy.view_angle_raw_max = 130;
      copy.clear_coverage_scale = 0.0005;
      copy.clear_coverage_raw_min = 1;
      copy.clear_coverage_raw_max = 65535;
      return Object.freeze ? Object.freeze(copy) : copy;
    });
  }

  function parseIsoDateUtc(text) {
    var parts = text.split('-').map(Number);
    return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
  }

  function formatIsoDateUtc(date) {
    return date.toISOString().slice(0, 10);
  }

  function buildExpectedDateStreamKeys(start, endExclusive, streamConfigs) {
    var startDate = parseIsoDateUtc(start);
    var endDate = parseIsoDateUtc(endExclusive);
    var configs = streamConfigs || getStreamConfigurations();
    var keys = [];
    for (var time = startDate.getTime(); time < endDate.getTime(); time += 86400000) {
      var dateText = formatIsoDateUtc(new Date(time));
      configs.forEach(function (config) {
        keys.push({date_utc: dateText, stream_id: config.stream_id});
      });
    }
    return keys;
  }

  function decodeQcValue(q) {
    var value = q & 255;
    return {
      mandatory_qa: value & 3,
      data_quality: (value >> 2) & 3,
      emissivity_error: (value >> 4) & 3,
      lst_error: (value >> 6) & 3
    };
  }

  function convertRawValues(rawLst, rawViewTime, rawViewAngle, rawClearCoverage) {
    return {
      temperature_k: rawLst * 0.02,
      temperature_c: rawLst * 0.02 - 273.15,
      view_time_local_solar_hour: rawViewTime * 0.1,
      view_angle_degrees: rawViewAngle - 65,
      clear_coverage_scaled: rawClearCoverage * 0.0005
    };
  }

  function strictQaAccepted(q) {
    var decoded = decodeQcValue(q);
    return decoded.mandatory_qa === 0 && decoded.data_quality === 0 &&
      decoded.emissivity_error === 0 && decoded.lst_error === 0;
  }

  function categoryMembership(input) {
    var E = !!input.E;
    var Q = !!input.Q;
    var L = !!input.L;
    var Vt = !!input.Vt;
    var Va = !!input.Va;
    var decoded = decodeQcValue(input.q || 0);
    var produced = E && Q && (decoded.mandatory_qa === 0 || decoded.mandatory_qa === 1) && L;
    var accepted = produced && Vt && Va && strictQaAccepted(input.q || 0);
    return {
      produced_lst: produced,
      accepted: accepted,
      produced_rejected: produced && !accepted,
      cloud: E && Q && decoded.mandatory_qa === 2,
      noncloud_no_retrieval: E && Q && !produced && decoded.mandatory_qa !== 2,
      missing_qc: E && !Q
    };
  }

  function calculatePartitionMetrics(eligible, accepted, rejected, cloud, noRetrieval, missingQc) {
    if (!(eligible > 0)) { return null; }
    var sum = accepted + rejected + cloud + noRetrieval + missingQc;
    var residual = eligible - sum;
    var absolute = Math.abs(residual);
    var tolerance = Math.max(1.0, eligible * 0.000001);
    return {
      produced_lst_area_m2: accepted + rejected,
      area_partition_sum_m2: sum,
      area_partition_residual_m2: residual,
      area_partition_absolute_error_m2: absolute,
      area_partition_relative_error: absolute / eligible,
      area_partition_tolerance_m2: tolerance,
      area_partition_pass: absolute <= tolerance,
      unclassified_area_m2: Math.max(residual, 0),
      overlap_excess_area_m2: Math.max(-residual, 0)
    };
  }

  function classifyRowStatePure(sourceCount, acceptedArea, producedArea, cloudArea, noRetrievalArea) {
    if (sourceCount === 0) { return 'NO_SOURCE_IMAGE'; }
    if (sourceCount > 1) { return 'DUPLICATE_SOURCE_IMAGES'; }
    if (acceptedArea > 0) { return 'ACCEPTED'; }
    if (producedArea > 0) { return 'SOURCE_PRESENT_REJECTED_QA'; }
    if (cloudArea > 0 && noRetrievalArea === 0 && producedArea === 0) {
      return 'SOURCE_PRESENT_CLOUD';
    }
    return 'SOURCE_PRESENT_NO_RETRIEVAL';
  }

  function requireEe() {
    if (typeof ee === 'undefined') {
      throw new Error('Earth Engine runtime is required for this operation.');
    }
  }

  function createProvisionalGeometry() {
    requireEe();
    return ee.Geometry.Point([17.7498611, 46.8516944]).buffer(250);
  }

  function reducerOptions(geometry, projectionContext) {
    return {
      geometry: geometry,
      crs: projectionContext.crs,
      crsTransform: projectionContext.transform,
      bestEffort: false,
      maxPixels: 1000000,
      tileScale: 1
    };
  }

  function reduceRegion(image, reducer, geometry, projectionContext) {
    var options = reducerOptions(geometry, projectionContext);
    options.reducer = reducer;
    return image.reduceRegion(options);
  }

  function firstValue(dictionary, bandName, fallback) {
    return ee.Dictionary(dictionary).get(bandName, fallback);
  }

  function sumMaskedArea(mask, geometry, projectionContext, name) {
    var area = ee.Image.pixelArea().rename(name).updateMask(mask);
    var reduced = reduceRegion(area, ee.Reducer.sum(), geometry, projectionContext);
    return ee.Number(firstValue(reduced, name, 0)).toDouble();
  }

  function countMask(mask, geometry, projectionContext, name) {
    var image = ee.Image.constant(1).rename(name).updateMask(mask);
    var reduced = reduceRegion(image, ee.Reducer.count().unweighted(), geometry, projectionContext);
    return ee.Number(firstValue(reduced, name, 0)).toInt64();
  }

  function decodeQc(qcBand) {
    requireEe();
    var q = qcBand.toUint8();
    return ee.Image.cat([
      q.bitwiseAnd(3).rename('mandatory_qa'),
      q.rightShift(2).bitwiseAnd(3).rename('data_quality'),
      q.rightShift(4).bitwiseAnd(3).rename('emissivity_error'),
      q.rightShift(6).bitwiseAnd(3).rename('lst_error')
    ]).updateMask(qcBand.mask());
  }

  function totalValidity(rawBand, minimum, maximum) {
    var present = rawBand.mask().unmask(0).gt(0);
    var inRange = rawBand.gte(minimum).and(rawBand.lte(maximum)).unmask(0);
    return present.and(inRange).unmask(0).neq(0);
  }

  function buildDiagnosticMasks(image, streamConfig) {
    requireEe();
    var rawLst = image.select(streamConfig.lst_band);
    var rawQc = image.select(streamConfig.qc_band);
    var rawTime = image.select(streamConfig.view_time_band);
    var rawAngle = image.select(streamConfig.view_angle_band);
    var decoded = decodeQc(rawQc);
    var E = ee.Image.constant(1).eq(1);
    var Q = rawQc.mask().unmask(0).gt(0);
    var L = totalValidity(rawLst, 7500, 65535);
    var Vt = totalValidity(rawTime, 0, 240);
    var Va = totalValidity(rawAngle, 0, 130);
    var mandatory = decoded.select('mandatory_qa').unmask(0);
    var dataQuality = decoded.select('data_quality').unmask(0);
    var emissivityError = decoded.select('emissivity_error').unmask(0);
    var lstError = decoded.select('lst_error').unmask(0);
    var produced = E.and(Q).and(mandatory.eq(0).or(mandatory.eq(1))).and(L).unmask(0);
    var accepted = produced.and(Vt).and(Va).and(mandatory.eq(0))
      .and(dataQuality.eq(0)).and(emissivityError.eq(0)).and(lstError.eq(0)).unmask(0);
    return {
      E: E, Q: Q, L: L, Vt: Vt, Va: Va, decoded: decoded,
      produced_lst: produced,
      accepted: accepted,
      produced_rejected: produced.and(accepted.not()).unmask(0),
      cloud: E.and(Q).and(mandatory.eq(2)).unmask(0),
      noncloud_no_retrieval: E.and(Q).and(produced.not()).and(mandatory.neq(2)).unmask(0),
      missing_qc: E.and(Q.not()).unmask(0)
    };
  }

  function convertPhysicalBands(image, streamConfig) {
    requireEe();
    var rawLst = image.select(streamConfig.lst_band);
    var rawTime = image.select(streamConfig.view_time_band);
    var rawAngle = image.select(streamConfig.view_angle_band);
    var rawClear = image.select(streamConfig.clear_coverage_band);
    return ee.Image.cat([
      rawLst.rename('raw_lst'),
      rawTime.rename('raw_view_time'),
      rawAngle.rename('raw_view_angle'),
      rawClear.rename('raw_clear_coverage'),
      rawLst.multiply(0.02).rename('temperature_k'),
      rawLst.multiply(0.02).subtract(273.15).rename('temperature_c'),
      rawTime.multiply(0.1).rename('view_time_local_solar_hour'),
      rawAngle.subtract(65).toDouble().rename('view_angle_degrees'),
      rawClear.multiply(0.0005).rename('clear_coverage_scaled')
    ]);
  }

  function resolveProjectionContext(streamConfig, geometry) {
    requireEe();
    var collection = ee.ImageCollection(streamConfig.collection_id)
      .filterBounds(geometry).map(function (image) {
        image = ee.Image(image);
        var timeKey = ee.Number(image.get('system:time_start')).format('%013d');
        var indexKey = ee.String(image.get('system:index'));
        return image.set('_prototype_canonical_order_key', timeKey.cat('|').cat(indexKey));
      }).sort('_prototype_canonical_order_key');
    var reference = ee.Image(collection.first());
    var projection = reference.select(streamConfig.lst_band).projection();
    // Projection.transform() is WKT, not the numeric affine transform required
    // by reduceRegion(crsTransform). One deliberate synchronous metadata read
    // obtains the exact six-number affine transform for this short prototype.
    var projectionInfo = projection.getInfo();
    if (!projectionInfo || !projectionInfo.crs || !projectionInfo.transform ||
        projectionInfo.transform.length !== 6) {
      throw new Error('Canonical projection metadata did not contain a six-number affine transform for ' +
        streamConfig.stream_id + '.');
    }
    var affine = projectionInfo.transform.map(function (value) { return Number(value); });
    affine.forEach(function (value) {
      if (!isFinite(value)) { throw new Error('Canonical affine transform contains a non-finite value.'); }
    });
    var crs = projectionInfo.crs;
    var transform = asDoubleList(affine);
    var transformWkt = projection.transform();
    var context = {crs: crs, transform: transform};
    var eligible = sumMaskedArea(ee.Image.constant(1), geometry, context, 'eligible_roi_area_m2');
    var eligibleCount = countMask(ee.Image.constant(1), geometry, context, 'eligible_pixel_center_count');
    return {
      reference_image_id: ee.String(reference.id()),
      crs: crs,
      transform: transform,
      transform_wkt: transformWkt,
      nominal_scale_m: projection.nominalScale().toDouble(),
      eligible_roi_area_m2: eligible,
      eligible_pixel_center_count: eligibleCount
    };
  }

  function selectSourceImage(dateUtc, streamConfig, collectionOverride) {
    requireEe();
    var start = ee.Date(dateUtc);
    var sourceCollection = collectionOverride
      ? ee.ImageCollection(collectionOverride)
      : ee.ImageCollection(streamConfig.collection_id);
    var filtered = sourceCollection
      .filterDate(start, start.advance(1, 'day')).sort('system:time_start');
    return {collection: filtered, count: filtered.size()};
  }

  function baseProperties(dateUtc, streamConfig, projectionContext, geometryArea, runTimestamp) {
    var properties = {};
    var identity = {
      schema_version: VERSION.schema,
      rule_version: VERSION.rule,
      specification_version: VERSION.specification,
      implementation_version_or_hash: VERSION.implementation,
      run_timestamp_utc: runTimestamp,
      date_utc: dateUtc,
      stream_id: streamConfig.stream_id,
      platform: streamConfig.platform,
      phase: streamConfig.phase,
      collection_id: streamConfig.collection_id,
      lst_band: streamConfig.lst_band,
      qc_band: streamConfig.qc_band,
      view_time_band: streamConfig.view_time_band,
      view_angle_band: streamConfig.view_angle_band,
      clear_coverage_band: streamConfig.clear_coverage_band,
      projection_reference_image_id: projectionContext.reference_image_id,
      source_image_count: ee.Number(0).toInt64(),
      source_image_ids_if_duplicate: ee.List([]),
      geometry_id: VERSION.geometry,
      geometry_status: 'provisional_presumed_open_water_engineering_fixture',
      geometry_source_citation: 'Blix et al. (2018), https://doi.org/10.3390/w10101428',
      geometry_coordinate_normalization_note: '46°50′66.1″ N normalized to 46.8516944° N; visually verify before interpretive use.',
      geometry_area_m2: ee.Number(geometryArea).toDouble(),
      source_crs: projectionContext.crs,
      source_crs_transform: projectionContext.transform,
      nominal_scale_m: projectionContext.nominal_scale_m,
      reducer_scale_or_transform: projectionContext.transform,
      best_effort: false,
      resampling_policy: 'none_exact_native_crs_transform',
      eligible_roi_area_m2: ee.Number(projectionContext.eligible_roi_area_m2).toDouble(),
      provisional_eligible_water_area_m2:
        ee.Number(projectionContext.eligible_roi_area_m2).toDouble(),
      water_area_semantics: WATER_SEMANTICS,
      provider_numeric_range_only: true,
      view_time_basis: 'local_solar_hour',
      clear_coverage_semantics: 'scaled_unitless_uninterpreted',
      histogram_serialization_version: VERSION.histogram,
      row_state: 'NO_SOURCE_IMAGE',
      state_reason: 'No source image in the one-day half-open UTC interval.',
      validation_errors: ee.List([]),
      validation_warnings: ee.List([NUMERIC_RANGE_WARNING, TIME_WARNING, WATER_WARNING]).sort(),
      notes: 'Diagnostic prototype only; geometry and water aliases are provisional.'
    };
    Object.keys(identity).forEach(function (key) { properties[key] = identity[key]; });
    return ee.Feature(null, properties);
  }

  function frequencyArray(image, mask, length, geometry, projectionContext) {
    var named = image.rename('frequency_value').updateMask(mask);
    var reduced = reduceRegion(named, ee.Reducer.frequencyHistogram().unweighted(), geometry, projectionContext);
    var histogram = ee.Dictionary(firstValue(reduced, 'frequency_value', ee.Dictionary({})));
    return ee.List.sequence(0, length - 1).map(function (value) {
      var key = ee.Number(value).format('%d');
      return ee.Number(histogram.get(key, 0)).toInt64();
    });
  }

  function areaArray(component, qcMask, geometry, projectionContext) {
    return ee.List.sequence(0, 3).map(function (value) {
      return sumMaskedArea(qcMask.and(component.eq(ee.Number(value))), geometry,
        projectionContext, 'component_area_m2');
    });
  }

  function areaWeightedMean(image, mask, area, geometry, projectionContext, name) {
    var numeratorBand = image.multiply(ee.Image.pixelArea()).rename(name).updateMask(mask);
    var reduced = reduceRegion(numeratorBand, ee.Reducer.sum(), geometry, projectionContext);
    var numerator = ee.Number(firstValue(reduced, name, 0));
    return ee.Algorithms.If(ee.Number(area).gt(0), numerator.divide(area), null);
  }

  function minMax(image, mask, geometry, projectionContext, name) {
    var named = image.rename(name).updateMask(mask);
    var reduced = reduceRegion(named, ee.Reducer.minMax(), geometry, projectionContext);
    return {
      min: reduced.get(name + '_min'),
      max: reduced.get(name + '_max')
    };
  }

  function appendConditional(list, condition, message) {
    return ee.List(ee.Algorithms.If(condition, ee.List(list).add(message), list));
  }

  function classifyRowState(summary) {
    var accepted = ee.Number(summary.get('accepted_area_m2'));
    var produced = ee.Number(summary.get('produced_lst_area_m2'));
    var cloud = ee.Number(summary.get('cloud_area_m2'));
    var noRetrieval = ee.Number(summary.get('noncloud_no_retrieval_area_m2'));
    return ee.String(ee.Algorithms.If(accepted.gt(0), 'ACCEPTED',
      ee.Algorithms.If(produced.gt(0), 'SOURCE_PRESENT_REJECTED_QA',
        ee.Algorithms.If(cloud.gt(0).and(noRetrieval.eq(0)), 'SOURCE_PRESENT_CLOUD',
          'SOURCE_PRESENT_NO_RETRIEVAL'))));
  }

  function stateReason(state) {
    return ee.String(ee.Dictionary({
      ACCEPTED: 'Accepted area is greater than zero.',
      SOURCE_PRESENT_REJECTED_QA: 'No accepted area; produced LST area is present.',
      SOURCE_PRESENT_CLOUD: 'No accepted or produced LST area; cloud is the sole observed retrieval failure.',
      SOURCE_PRESENT_NO_RETRIEVAL: 'Source exists but no accepted retrieval; remaining failure conditions apply.'
    }).get(state));
  }

  function processSingleSource(image, base, streamConfig, projectionContext, geometry) {
    var sourceProjection = image.select(streamConfig.lst_band).projection();
    var crsMatches = ee.Algorithms.IsEqual(sourceProjection.crs(), projectionContext.crs);
    var transformMatches = ee.Algorithms.IsEqual(sourceProjection.transform(), projectionContext.transform_wkt);
    var projectionMatches = ee.Algorithms.If(crsMatches, transformMatches, false);

    var masks = buildDiagnosticMasks(image, streamConfig);
    var physical = convertPhysicalBands(image, streamConfig);
    var decoded = masks.decoded;
    var areaImage = ee.Image.cat([
      ee.Image.pixelArea().rename('qc_observed_area_m2').updateMask(masks.Q),
      ee.Image.pixelArea().rename('produced_lst_area_m2').updateMask(masks.produced_lst),
      ee.Image.pixelArea().rename('accepted_area_m2').updateMask(masks.accepted),
      ee.Image.pixelArea().rename('produced_rejected_area_m2').updateMask(masks.produced_rejected),
      ee.Image.pixelArea().rename('cloud_area_m2').updateMask(masks.cloud),
      ee.Image.pixelArea().rename('noncloud_no_retrieval_area_m2').updateMask(masks.noncloud_no_retrieval),
      ee.Image.pixelArea().rename('missing_qc_area_m2').updateMask(masks.missing_qc)
    ]);
    var reducedAreasRaw = reduceRegion(areaImage, ee.Reducer.sum(), geometry, projectionContext);
    function area(name) { return ee.Number(firstValue(reducedAreasRaw, name, 0)).toDouble(); }
    var qcArea = area('qc_observed_area_m2');
    var producedArea = area('produced_lst_area_m2');
    var acceptedArea = area('accepted_area_m2');
    var rejectedArea = area('produced_rejected_area_m2');
    var cloudArea = area('cloud_area_m2');
    var noRetrievalArea = area('noncloud_no_retrieval_area_m2');
    var missingQcArea = area('missing_qc_area_m2');
    var eligibleArea = ee.Number(projectionContext.eligible_roi_area_m2);
    var partitionSum = acceptedArea.add(rejectedArea).add(cloudArea).add(noRetrievalArea).add(missingQcArea);
    var residual = eligibleArea.subtract(partitionSum);
    var absoluteError = residual.abs();
    var tolerance = eligibleArea.multiply(0.000001).max(1.0);
    var partitionPass = absoluteError.lte(tolerance);
    var acceptedFraction = acceptedArea.divide(eligibleArea);

    var acceptedMask = masks.accepted;
    var tempK = physical.select('temperature_k');
    var tempC = physical.select('temperature_c');
    var viewTime = physical.select('view_time_local_solar_hour');
    var viewAngle = physical.select('view_angle_degrees');
    var clearRaw = image.select(streamConfig.clear_coverage_band);
    var clearMask = acceptedMask.and(totalValidity(clearRaw, 1, 65535));
    var clearScaled = physical.select('clear_coverage_scaled');
    var tempKRange = minMax(tempK, acceptedMask, geometry, projectionContext, 'temperature_k');
    var tempCRange = minMax(tempC, acceptedMask, geometry, projectionContext, 'temperature_c');
    var timeRange = minMax(viewTime, acceptedMask, geometry, projectionContext, 'view_time_local_solar_hour');
    var angleRange = minMax(viewAngle, acceptedMask, geometry, projectionContext, 'view_angle_degrees');
    var clearRange = minMax(clearScaled, clearMask, geometry, projectionContext, 'clear_coverage_scaled');

    var hasCloud = cloudArea.gt(0);
    var hasRejected = rejectedArea.gt(0);
    var hasNoRetrieval = noRetrievalArea.gt(0);
    var hasMissingQc = missingQcArea.gt(0);
    var failureCount = ee.Number(ee.Algorithms.If(hasCloud, 1, 0))
      .add(ee.Number(ee.Algorithms.If(hasRejected, 1, 0)))
      .add(ee.Number(ee.Algorithms.If(hasNoRetrieval, 1, 0)))
      .add(ee.Number(ee.Algorithms.If(hasMissingQc, 1, 0))).toInt64();

    var qcObservedCount = countMask(masks.Q, geometry, projectionContext, 'qc_count');
    var producedCount = countMask(masks.produced_lst, geometry, projectionContext, 'produced_count');
    var acceptedCount = countMask(acceptedMask, geometry, projectionContext, 'accepted_count');
    var rejectedCount = countMask(masks.produced_rejected, geometry, projectionContext, 'rejected_count');
    var cloudCount = countMask(masks.cloud, geometry, projectionContext, 'cloud_count');
    var noRetrievalCount = countMask(masks.noncloud_no_retrieval, geometry, projectionContext, 'no_retrieval_count');
    var missingQcCount = countMask(masks.missing_qc, geometry, projectionContext, 'missing_qc_count');
    var qcHistogram = frequencyArray(image.select(streamConfig.qc_band).toUint8(), masks.Q, 256, geometry, projectionContext);
    var mandatoryCountHistogram = frequencyArray(decoded.select('mandatory_qa'), masks.Q, 4, geometry, projectionContext);
    var mandatoryAreaHistogram = areaArray(decoded.select('mandatory_qa'), masks.Q, geometry, projectionContext);
    var qualityCountHistogram = frequencyArray(decoded.select('data_quality'), masks.Q, 4, geometry, projectionContext);
    var qualityAreaHistogram = areaArray(decoded.select('data_quality'), masks.Q, geometry, projectionContext);
    var emissivityCountHistogram = frequencyArray(decoded.select('emissivity_error'), masks.Q, 4, geometry, projectionContext);
    var emissivityAreaHistogram = areaArray(decoded.select('emissivity_error'), masks.Q, geometry, projectionContext);
    var lstErrorCountHistogram = frequencyArray(decoded.select('lst_error'), masks.Q, 4, geometry, projectionContext);
    var lstErrorAreaHistogram = areaArray(decoded.select('lst_error'), masks.Q, geometry, projectionContext);
    function listSum(list) { return ee.Number(ee.List(list).reduce(ee.Reducer.sum())); }
    var countHistogramsPass = listSum(qcHistogram).eq(qcObservedCount)
      .and(listSum(mandatoryCountHistogram).eq(qcObservedCount))
      .and(listSum(qualityCountHistogram).eq(qcObservedCount))
      .and(listSum(emissivityCountHistogram).eq(qcObservedCount))
      .and(listSum(lstErrorCountHistogram).eq(qcObservedCount));
    var areaHistogramsPass = listSum(mandatoryAreaHistogram).subtract(qcArea).abs().lte(tolerance)
      .and(listSum(qualityAreaHistogram).subtract(qcArea).abs().lte(tolerance))
      .and(listSum(emissivityAreaHistogram).subtract(qcArea).abs().lte(tolerance))
      .and(listSum(lstErrorAreaHistogram).subtract(qcArea).abs().lte(tolerance));

    var producedIdentityPass = producedArea.subtract(acceptedArea.add(rejectedArea)).abs().lte(tolerance);
    var errors = ee.List([]);
    errors = appendConditional(errors, eligibleArea.lte(0), 'NONPOSITIVE_ELIGIBLE_ROI_AREA');
    errors = appendConditional(errors, partitionPass.not(), 'AREA_PARTITION_RESIDUAL_EXCEEDS_TOLERANCE');
    errors = appendConditional(errors, producedIdentityPass.not(), 'PRODUCED_LST_AREA_INCONSISTENT');
    errors = appendConditional(errors, countHistogramsPass.not(), 'COUNT_HISTOGRAM_SUM_MISMATCH');
    errors = appendConditional(errors, areaHistogramsPass.not(), 'AREA_HISTOGRAM_SUM_MISMATCH');
    var values = ee.Dictionary({
      source_image_count: ee.Number(1).toInt64(),
      source_image_id: image.id(),
      source_system_time_start: ee.Number(image.get('system:time_start')).toInt64(),
      source_image_ids_if_duplicate: ee.List([]),
      accepted_roi_fraction: acceptedFraction,
      provisional_valid_water_area_m2: acceptedArea,
      provisional_valid_water_coverage_fraction: acceptedFraction,
      qc_observed_area_m2: qcArea,
      produced_lst_area_m2: producedArea,
      accepted_area_m2: acceptedArea,
      produced_rejected_area_m2: rejectedArea,
      cloud_area_m2: cloudArea,
      noncloud_no_retrieval_area_m2: noRetrievalArea,
      missing_qc_area_m2: missingQcArea,
      unclassified_area_m2: residual.max(0),
      overlap_excess_area_m2: residual.multiply(-1).max(0),
      area_partition_sum_m2: partitionSum,
      area_partition_residual_m2: residual,
      area_partition_absolute_error_m2: absoluteError,
      area_partition_relative_error: absoluteError.divide(eligibleArea),
      area_partition_tolerance_m2: tolerance,
      area_partition_pass: numericPredicateToBoolean(partitionPass),
      eligible_pixel_center_count: projectionContext.eligible_pixel_center_count,
      qc_observed_pixel_center_count: qcObservedCount,
      produced_lst_pixel_center_count: producedCount,
      accepted_pixel_center_count: acceptedCount,
      produced_rejected_pixel_center_count: rejectedCount,
      cloud_pixel_center_count: cloudCount,
      noncloud_no_retrieval_pixel_center_count: noRetrievalCount,
      missing_qc_pixel_center_count: missingQcCount,
      temperature_k_mean: areaWeightedMean(tempK, acceptedMask, acceptedArea, geometry, projectionContext, 'temperature_k_weighted'),
      temperature_k_min: tempKRange.min,
      temperature_k_max: tempKRange.max,
      temperature_c_mean: areaWeightedMean(tempC, acceptedMask, acceptedArea, geometry, projectionContext, 'temperature_c_weighted'),
      temperature_c_min: tempCRange.min,
      temperature_c_max: tempCRange.max,
      view_time_local_solar_hour_area_weighted_mean: areaWeightedMean(viewTime, acceptedMask, acceptedArea, geometry, projectionContext, 'view_time_weighted'),
      view_time_local_solar_hour_min: timeRange.min,
      view_time_local_solar_hour_max: timeRange.max,
      view_angle_degrees_area_weighted_mean: areaWeightedMean(viewAngle, acceptedMask, acceptedArea, geometry, projectionContext, 'view_angle_weighted'),
      view_angle_degrees_min: angleRange.min,
      view_angle_degrees_max: angleRange.max,
      clear_coverage_scaled_mean: areaWeightedMean(clearScaled, clearMask,
        sumMaskedArea(clearMask, geometry, projectionContext, 'clear_area'), geometry, projectionContext, 'clear_weighted'),
      clear_coverage_scaled_min: clearRange.min,
      clear_coverage_scaled_max: clearRange.max,
      qc_byte_histogram: qcHistogram,
      mandatory_qa_count_histogram: mandatoryCountHistogram,
      mandatory_qa_area_histogram_m2: mandatoryAreaHistogram,
      data_quality_count_histogram: qualityCountHistogram,
      data_quality_area_histogram_m2: qualityAreaHistogram,
      emissivity_error_count_histogram: emissivityCountHistogram,
      emissivity_error_area_histogram_m2: emissivityAreaHistogram,
      lst_error_count_histogram: lstErrorCountHistogram,
      lst_error_area_histogram_m2: lstErrorAreaHistogram,
      has_cloud: numericPredicateToBoolean(hasCloud),
      has_rejected_qa: numericPredicateToBoolean(hasRejected),
      has_noncloud_no_retrieval: numericPredicateToBoolean(hasNoRetrieval),
      has_missing_qc: numericPredicateToBoolean(hasMissingQc),
      failure_reason_count: failureCount,
      has_mixed_failure_reasons: numericPredicateToBoolean(failureCount.gte(2)),
      validation_errors: errors.distinct().sort()
    });
    var state = classifyRowState(values);
    values = values.set('row_state', state).set('state_reason', stateReason(state));

    var validFeature = ee.Feature(base).set(values);
    var mismatchErrors = ee.List(['SOURCE_PROJECTION_MISMATCH']);
    var mismatch = ee.Feature(base).set(ee.Dictionary({
      source_image_count: ee.Number(1).toInt64(),
      source_image_id: image.id(),
      source_system_time_start: ee.Number(image.get('system:time_start')).toInt64(),
      row_state: 'SOURCE_PRESENT_NO_RETRIEVAL',
      state_reason: 'Source projection differs from the canonical stream projection; diagnostics were not computed.',
      null_reason: 'projection_mismatch',
      validation_errors: mismatchErrors,
      notes: ee.String('Canonical CRS/affine provenance retained. Mismatched source transform WKT: ')
        .cat(sourceProjection.transform())
    }));
    var nonpositive = ee.Feature(base).set(ee.Dictionary({
      source_image_count: ee.Number(1).toInt64(),
      source_image_id: image.id(),
      source_system_time_start: ee.Number(image.get('system:time_start')).toInt64(),
      row_state: 'SOURCE_PRESENT_NO_RETRIEVAL',
      state_reason: 'Eligible ROI area is nonpositive; diagnostics were not computed.',
      null_reason: 'nonpositive_eligible_roi_area',
      validation_errors: ee.List(['NONPOSITIVE_ELIGIBLE_ROI_AREA'])
    }));
    return ee.Feature(ee.Algorithms.If(projectionMatches,
      ee.Algorithms.If(eligibleArea.gt(0), validFeature, nonpositive),
      mismatch));
  }

  function summarizeDateStream(dateUtc, streamConfig, geometry, projectionContext, runTimestamp,
                               collectionOverride) {
    requireEe();
    var geometryArea = ee.Number(geometry.area(1)).toDouble();
    var base = baseProperties(dateUtc, streamConfig, projectionContext, geometryArea, runTimestamp);
    var selection = selectSourceImage(dateUtc, streamConfig, collectionOverride);
    var count = ee.Number(selection.count);
    var requiredBands = [streamConfig.lst_band, streamConfig.qc_band,
      streamConfig.view_time_band, streamConfig.view_angle_band, streamConfig.clear_coverage_band];
    var fallback = ee.Image.constant([0, 0, 0, 0, 0]).rename(requiredBands).updateMask(ee.Image.constant(0));
    var safeImage = ee.Image(ee.Algorithms.If(count.eq(1), selection.collection.first(), fallback));
    var processed = processSingleSource(safeImage, base, streamConfig, projectionContext, geometry);

    var duplicateIds = ee.List(selection.collection.aggregate_array('system:index')).sort();
    var noSource = ee.Feature(base).set(ee.Dictionary({
      source_image_count: ee.Number(0).toInt64(),
      null_reason: 'no_source_image'
    }));
    var duplicate = ee.Feature(base).set(ee.Dictionary({
      source_image_count: count.toInt64(),
      source_image_ids_if_duplicate: duplicateIds,
      row_state: 'DUPLICATE_SOURCE_IMAGES',
      state_reason: 'More than one source image exists for the date-stream key; no mosaic or scientific result was produced.',
      null_reason: 'duplicate_source_images',
      validation_errors: ee.List(['DUPLICATE_SOURCE_IMAGES'])
    }));
    return ee.Feature(ee.Algorithms.If(count.eq(0), noSource,
      ee.Algorithms.If(count.eq(1), processed, duplicate)));
  }

  function runPrototypeDiagnostics() {
    requireEe();
    var geometry = createProvisionalGeometry();
    var configs = getStreamConfigurations();
    var keys = buildExpectedDateStreamKeys(DATE_START, DATE_END_EXCLUSIVE, configs);
    var runTimestamp = ee.Date(Date.now()).format("yyyy-MM-dd'T'HH:mm:ss'Z'", 'UTC');
    var contexts = {};
    configs.forEach(function (config) {
      contexts[config.stream_id] = resolveProjectionContext(config, geometry);
    });
    var configById = {};
    configs.forEach(function (config) { configById[config.stream_id] = config; });
    var features = keys.map(function (key) {
      var config = configById[key.stream_id];
      return summarizeDateStream(key.date_utc, config, geometry, contexts[key.stream_id], runTimestamp);
    });
    var rows = ee.FeatureCollection(features);
    var distinctKeys = rows.map(function (feature) {
      feature = ee.Feature(feature);
      return feature.set('date_stream_key', ee.String(feature.get('date_utc')).cat('|').cat(feature.get('stream_id')));
    }).distinct(['date_stream_key']).size();
    function userDefinedPropertyNames(feature) {
      return ee.Feature(feature).propertyNames().remove('system:index');
    }
    var schemaSignatures = rows.map(function (feature) {
      feature = ee.Feature(feature);
      return ee.Feature(null, {signature: userDefinedPropertyNames(feature).sort().join('|')});
    }).distinct(['signature']).size();
    var orderedSelectors = ee.List(getOrderedSchemaSelectors());
    var requiredSelectors = ee.List(getRequiredSchemaSelectors());
    var logicalShapeRows = rows.map(function (feature) {
      feature = ee.Feature(feature);
      var names = userDefinedPropertyNames(feature);
      var undeclaredCount = names.removeAll(orderedSelectors).length();
      var missingRequiredCount = requiredSelectors.removeAll(names).length();
      return feature.set({
        _schema_undeclared_property_count: undeclaredCount,
        _schema_missing_required_property_count: missingRequiredCount,
        _logical_schema_shape_pass: numericPredicateToBoolean(
          undeclaredCount.eq(0).and(missingRequiredCount.eq(0)))
      });
    });
    var logicalShapeFailures = logicalShapeRows
      .filter(ee.Filter.eq('_logical_schema_shape_pass', false)).size();
    var rowsWithErrorCount = rows.map(function (feature) {
      feature = ee.Feature(feature);
      return feature.set('_validation_error_count', ee.List(feature.get('validation_errors')).length());
    });
    var validationErrorRows = rowsWithErrorCount.filter(ee.Filter.gt('_validation_error_count', 0));
    var eligibleAreaByStream = ee.FeatureCollection(configs.map(function (config) {
      var context = contexts[config.stream_id];
      return ee.Feature(null, {
        stream_id: config.stream_id,
        collection_id: config.collection_id,
        projection_reference_image_id: context.reference_image_id,
        source_crs: context.crs,
        source_crs_transform: context.transform,
        eligible_roi_area_m2: context.eligible_roi_area_m2
      });
    }));
    var minimumEligible = ee.Number(eligibleAreaByStream.aggregate_min('eligible_roi_area_m2'));
    var maximumEligible = ee.Number(eligibleAreaByStream.aggregate_max('eligible_roi_area_m2'));
    var validationSummary = ee.Dictionary({
      expected_row_count: 56,
      actual_row_count: rows.size(),
      unique_date_stream_key_count: distinctKeys,
      row_count_pass: rows.size().eq(56),
      unique_key_pass: distinctKeys.eq(56),
      physical_schema_signature_count: schemaSignatures,
      physical_schema_note: 'User-defined physical property sets may differ through omission of unavailable nullable values; Earth Engine-managed system:index is excluded and logical manifest conformance is authoritative.',
      logical_schema_manifest_field_count: SCHEMA_MANIFEST.length,
      logical_schema_shape_failure_count: logicalShapeFailures,
      logical_schema_shape_pass: numericPredicateToBoolean(logicalShapeFailures.eq(0)),
      rows_with_validation_errors: validationErrorRows.size(),
      minimum_stream_eligible_roi_area_m2: minimumEligible,
      maximum_stream_eligible_roi_area_m2: maximumEligible,
      stream_eligible_roi_area_range_m2: maximumEligible.subtract(minimumEligible),
      stream_denominator_difference_note: 'Any difference is a canonical-grid rasterization diagnostic, not a water-area difference.'
    });
    return {
      geometry: geometry,
      projection_contexts: contexts,
      eligible_area_by_stream: eligibleAreaByStream,
      rows: rows,
      validation_summary: validationSummary,
      schema_consistency: ee.Dictionary({
        distinct_property_set_count: schemaSignatures,
        physical_signatures_are_diagnostic_only: true,
        logical_schema_manifest_version: VERSION.schema,
        logical_schema_shape_failure_count: logicalShapeFailures,
        logical_schema_shape_pass: numericPredicateToBoolean(logicalShapeFailures.eq(0))
      }),
      schema_manifest: ee.FeatureCollection(SCHEMA_MANIFEST.map(function (entry, index) {
        return ee.Feature(null, {
          ordinal: index,
          name: entry.name,
          logical_type: entry.type,
          nullable: entry.nullable
        });
      })),
      ordered_schema_selectors: orderedSelectors,
      test_failures: validationErrorRows
    };
  }

  return {
    VERSION: VERSION,
    DATE_START: DATE_START,
    DATE_END_EXCLUSIVE: DATE_END_EXCLUSIVE,
    getSchemaManifest: getSchemaManifest,
    getOrderedSchemaSelectors: getOrderedSchemaSelectors,
    getStreamConfigurations: getStreamConfigurations,
    buildExpectedDateStreamKeys: buildExpectedDateStreamKeys,
    decodeQcValue: decodeQcValue,
    convertRawValues: convertRawValues,
    strictQaAccepted: strictQaAccepted,
    categoryMembership: categoryMembership,
    calculatePartitionMetrics: calculatePartitionMetrics,
    classifyRowStatePure: classifyRowStatePure,
    createProvisionalGeometry: createProvisionalGeometry,
    decodeQc: decodeQc,
    buildDiagnosticMasks: buildDiagnosticMasks,
    convertPhysicalBands: convertPhysicalBands,
    resolveProjectionContext: resolveProjectionContext,
    selectSourceImage: selectSourceImage,
    summarizeDateStream: summarizeDateStream,
    classifyRowState: classifyRowState,
    runPrototypeDiagnostics: runPrototypeDiagnostics,
    _test: {
      totalValidity: totalValidity,
      processSingleSource: processSingleSource,
      baseProperties: baseProperties,
      numericPredicateToBoolean: numericPredicateToBoolean
    }
  };
}());

if (typeof module !== 'undefined' && module.exports) {
  module.exports = ModisPreprocessingPrototype;
}
