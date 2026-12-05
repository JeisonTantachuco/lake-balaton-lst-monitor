/*
 * Tests for the approved first MODIS preprocessing diagnostic prototype.
 *
 * Node.js executes the pure-JavaScript suite. In the Earth Engine Code Editor,
 * paste this file after modis_preprocessing_prototype.js so the already-defined
 * ModisPreprocessingPrototype namespace is reused, then call
 * ModisPreprocessingTests.runAllEarthEngineTests(). No exports or assets are made.
 */

var ModisPreprocessingTests = (function () {
  'use strict';

  var prototype;
  if (typeof ModisPreprocessingPrototype !== 'undefined') {
    prototype = ModisPreprocessingPrototype;
  } else if (typeof module !== 'undefined' && module.exports &&
      typeof module['require'] === 'function') {
    prototype = module['require']('./modis_preprocessing_prototype.js');
  } else {
    throw new Error(
      'Prototype namespace unavailable. In Earth Engine, paste ' +
      'modis_preprocessing_prototype.js before this test file.');
  }

  function assert(condition, message) {
    if (!condition) { throw new Error(message); }
  }

  function approximatelyEqual(actual, expected, tolerance) {
    return Math.abs(actual - expected) <= tolerance;
  }

  function runLocalTests() {
    var passed = [];
    var configs = prototype.getStreamConfigurations();
    assert(configs.length === 4, 'Exactly four stream configurations are required.');
    assert(new Set(configs.map(function (c) { return c.stream_id; })).size === 4,
      'Stream identifiers must be unique.');
    configs.forEach(function (config) {
      var expectedCollection = config.platform === 'Terra'
        ? 'MODIS/061/MOD11A1' : 'MODIS/061/MYD11A1';
      assert(config.collection_id === expectedCollection, 'Collection mismatch for ' + config.stream_id);
      var suffix = config.phase === 'day' ? 'Day' : 'Night';
      assert(config.lst_band === 'LST_' + suffix + '_1km', 'LST band mismatch.');
      assert(config.qc_band === 'QC_' + suffix, 'QC band mismatch.');
      assert(config.view_time_band === suffix + '_view_time', 'View-time band mismatch.');
      assert(config.view_angle_band === suffix + '_view_angle', 'View-angle band mismatch.');
      assert(config.clear_coverage_band === 'Clear_' + config.phase + '_cov', 'Clear-coverage band mismatch.');
    });
    passed.push('configuration_and_stream_separation');

    var keys = prototype.buildExpectedDateStreamKeys(
      prototype.DATE_START, prototype.DATE_END_EXCLUSIVE, configs);
    assert(keys.length === 56, 'Expected exactly 56 date-stream keys.');
    assert(new Set(keys.map(function (key) { return key.date_utc + '|' + key.stream_id; })).size === 56,
      'Expected keys must be unique.');
    assert(new Set(keys.map(function (key) { return key.date_utc; })).size === 14,
      'Expected exactly 14 UTC dates.');
    passed.push('date_grid_14_dates_56_unique_keys');

    var values = prototype.convertRawValues(15000, 135, 0, 2000);
    assert(approximatelyEqual(values.temperature_k, 300, 1e-12), 'LST Kelvin scale failed.');
    assert(approximatelyEqual(values.temperature_c, 26.85, 1e-12), 'LST Celsius scale failed.');
    assert(approximatelyEqual(values.view_time_local_solar_hour, 13.5, 1e-12), 'View-time scale failed.');
    assert(values.view_angle_degrees === -65, 'View-angle zero offset failed.');
    assert(approximatelyEqual(values.clear_coverage_scaled, 1.0, 1e-12), 'Clear scale failed.');
    assert(prototype.convertRawValues(15000, 135, 65, 2000).view_angle_degrees === 0,
      'View-angle midpoint failed.');
    assert(prototype.convertRawValues(15000, 135, 130, 2000).view_angle_degrees === 65,
      'View-angle maximum failed.');
    var maxLst = prototype.convertRawValues(65535, 135, 65, 2000);
    assert(approximatelyEqual(maxLst.temperature_k, 1310.70, 1e-9), 'Maximum LST Kelvin scale failed.');
    assert(approximatelyEqual(maxLst.temperature_c, 1037.55, 1e-9), 'Maximum LST Celsius scale failed.');
    assert(prototype.strictQaAccepted(0), 'QC zero must pass strict QA.');
    passed.push('scale_offset_and_provider_range_only');

    var counts = {
      mandatory_qa: [0, 0, 0, 0], data_quality: [0, 0, 0, 0],
      emissivity_error: [0, 0, 0, 0], lst_error: [0, 0, 0, 0]
    };
    for (var q = 0; q <= 255; q += 1) {
      var decoded = prototype.decodeQcValue(q);
      Object.keys(counts).forEach(function (field) {
        assert(decoded[field] >= 0 && decoded[field] <= 3, 'Decoded component outside 0..3.');
        counts[field][decoded[field]] += 1;
      });
      assert(prototype.strictQaAccepted(q) === (q === 0), 'Strict acceptance must be q == 0 only.');
    }
    Object.keys(counts).forEach(function (field) {
      counts[field].forEach(function (count) { assert(count === 64, field + ' is not balanced.'); });
    });
    passed.push('exhaustive_qc_0_255');

    var booleanStates = [false, true];
    booleanStates.forEach(function (E) {
      booleanStates.forEach(function (Q) {
        booleanStates.forEach(function (L) {
          booleanStates.forEach(function (Vt) {
            booleanStates.forEach(function (Va) {
              for (var byte = 0; byte <= 255; byte += 1) {
                var membership = prototype.categoryMembership({E: E, Q: Q, L: L, Vt: Vt, Va: Va, q: byte});
                var categories = [membership.accepted, membership.produced_rejected, membership.cloud,
                  membership.noncloud_no_retrieval, membership.missing_qc];
                var categoryCount = categories.filter(Boolean).length;
                assert(categoryCount === (E ? 1 : 0), 'Categories must partition E exactly.');
                assert(membership.produced_lst === (membership.accepted || membership.produced_rejected),
                  'Produced LST must equal accepted union produced-rejected.');
              }
            });
          });
        });
      });
    });
    passed.push('exhaustive_total_mask_partition');

    var partition = prototype.calculatePartitionMetrics(1000000, 100000, 200000, 300000, 250000, 150000);
    assert(partition.area_partition_sum_m2 === 1000000, 'Partition sum failed.');
    assert(partition.area_partition_residual_m2 === 0, 'Partition residual failed.');
    assert(partition.area_partition_tolerance_m2 === 1, 'Exact tolerance formula failed.');
    assert(partition.area_partition_pass, 'Exact partition should pass.');
    assert(prototype.calculatePartitionMetrics(0, 0, 0, 0, 0, 0) === null,
      'Nonpositive eligible area must return null partition metrics.');
    passed.push('partition_formula_and_tolerance');

    assert(prototype.classifyRowStatePure(0, 0, 0, 0, 0) === 'NO_SOURCE_IMAGE', 'No-source state failed.');
    assert(prototype.classifyRowStatePure(2, 0, 0, 0, 0) === 'DUPLICATE_SOURCE_IMAGES', 'Duplicate state failed.');
    assert(prototype.classifyRowStatePure(1, 1, 1, 0, 0) === 'ACCEPTED', 'Accepted state failed.');
    assert(prototype.classifyRowStatePure(1, 0, 1, 0, 0) === 'SOURCE_PRESENT_REJECTED_QA', 'Rejected state failed.');
    assert(prototype.classifyRowStatePure(1, 0, 0, 1, 0) === 'SOURCE_PRESENT_CLOUD', 'Cloud state failed.');
    assert(prototype.classifyRowStatePure(1, 0, 0, 0, 1) === 'SOURCE_PRESENT_NO_RETRIEVAL', 'No-retrieval state failed.');
    passed.push('row_state_precedence');

    var manifest = prototype.getSchemaManifest();
    var selectors = prototype.getOrderedSchemaSelectors();
    assert(manifest.length === 100, 'The authoritative logical schema must contain 100 fields.');
    assert(selectors.length === manifest.length, 'Selector and manifest lengths must match.');
    assert(new Set(selectors).size === selectors.length, 'Schema field names must be unique.');
    assert(JSON.stringify(selectors) === JSON.stringify(manifest.map(function (entry) { return entry.name; })),
      'Ordered selectors must be derived from manifest order.');
    manifest.forEach(function (entry) {
      assert(typeof entry.name === 'string' && entry.name.length > 0, 'Manifest field name is required.');
      assert(typeof entry.type === 'string' && entry.type.length > 0, 'Manifest logical type is required.');
      assert(typeof entry.nullable === 'boolean', 'Manifest nullability must be Boolean.');
      assert(!Object.prototype.hasOwnProperty.call(entry, 'sentinel'), 'Schema must not define sentinels.');
    });
    passed.push('authoritative_sparse_schema_manifest');

    return {passed: passed.length, failed: 0, tests: passed};
  }

  function eeTest(testId, condition, actual, expected, environment) {
    return ee.Feature(null, {
      test_id: testId,
      pass: ee.Algorithms.IsEqual(eeBoolean(condition), 1),
      actual: actual,
      expected: expected,
      execution_environment: environment || 'authenticated_earth_engine'
    });
  }

  function eeBoolean(condition) {
    return ee.Number(ee.Algorithms.If(condition, 1, 0));
  }

  function expectedEarthEngineObjectType(logicalType) {
    if (logicalType === 'string') { return 'String'; }
    if (logicalType === 'int64') { return 'Long'; }
    if (logicalType === 'float64') { return 'Float'; }
    if (logicalType === 'boolean') { return 'Boolean'; }
    if (logicalType.indexOf('list<') === 0) { return 'List'; }
    throw new Error('Unsupported logical schema type: ' + logicalType);
  }

  function logicalSchemaDiagnostics(feature) {
    feature = ee.Feature(feature);
    var manifest = prototype.getSchemaManifest();
    var selectors = ee.List(prototype.getOrderedSchemaSelectors());
    var required = ee.List(manifest.filter(function (entry) { return !entry.nullable; })
      .map(function (entry) { return entry.name; }));
    var names = feature.propertyNames().remove('system:index');
    var declaredPass = eeBoolean(names.removeAll(selectors).length().eq(0));
    var requiredPass = eeBoolean(required.removeAll(names).length().eq(0));
    var typePass = ee.Number(1);
    var omissionPass = ee.Number(1);
    var topLevelTypeMismatchFields = ee.List([]);
    var listElementTypeMismatchFields = ee.List([]);
    var fixedLengthMismatchFields = ee.List([]);
    manifest.forEach(function (entry) {
      var present = names.contains(entry.name);
      var topLevelTypeMatches = ee.String(ee.Algorithms.ObjectType(feature.get(entry.name)))
        .equals(expectedEarthEngineObjectType(entry.type));
      var valueTypePass = eeBoolean(topLevelTypeMatches);
      var presentFlag = eeBoolean(present);
      var topLevelTypeMatchesFlag = eeBoolean(topLevelTypeMatches);
      var topLevelMismatch = presentFlag.and(topLevelTypeMatchesFlag.not());
      topLevelTypeMismatchFields = ee.List(ee.Algorithms.If(
        topLevelMismatch, topLevelTypeMismatchFields.add(entry.name), topLevelTypeMismatchFields));
      if (entry.type.indexOf('list<') === 0) {
        var presentList = presentFlag.and(topLevelTypeMatchesFlag);
        var safeList = ee.List(ee.Algorithms.If(
          presentList, feature.get(entry.name), ee.List([])));
        var elementLogicalType = entry.type.slice(5, entry.type.indexOf('>'));
        var expectedElementType = expectedEarthEngineObjectType(elementLogicalType);
        var elementFlags = safeList.map(function (value) {
          return eeBoolean(ee.String(ee.Algorithms.ObjectType(value)).equals(expectedElementType));
        });
        var elementTypePass = ee.Number(ee.Algorithms.If(
          safeList.length().eq(0), 1, ee.Number(elementFlags.reduce(ee.Reducer.min()))));
        var lengthMatch = entry.type.match(/\[(\d+)\]$/);
        var lengthPass = lengthMatch
          ? eeBoolean(safeList.length().eq(Number(lengthMatch[1]))) : ee.Number(1);
        valueTypePass = valueTypePass.multiply(elementTypePass).multiply(lengthPass);
        var elementMismatch = presentList
          .and(eeBoolean(safeList.length().gt(0)))
          .and(elementTypePass.not());
        listElementTypeMismatchFields = ee.List(ee.Algorithms.If(
          elementMismatch,
          listElementTypeMismatchFields.add(entry.name),
          listElementTypeMismatchFields));
        var lengthMismatch = presentList
          .and(lengthMatch ? lengthPass.not() : ee.Number(0));
        fixedLengthMismatchFields = ee.List(ee.Algorithms.If(
          lengthMismatch,
          fixedLengthMismatchFields.add(entry.name),
          fixedLengthMismatchFields));
      }
      typePass = typePass.multiply(eeBoolean(ee.Algorithms.If(present, valueTypePass, true)));
      omissionPass = omissionPass.multiply(eeBoolean(ee.Algorithms.If(
        present, true,
        entry.nullable && ee.Algorithms.IsEqual(feature.get(entry.name), null))));
    });
    return {
      declared_pass: declaredPass,
      required_pass: requiredPass,
      type_pass: typePass,
      omission_pass: omissionPass,
      top_level_type_mismatch_fields: topLevelTypeMismatchFields,
      list_element_type_mismatch_fields: listElementTypeMismatchFields,
      fixed_length_mismatch_fields: fixedLengthMismatchFields,
      combined_pass: declaredPass.multiply(requiredPass).multiply(typePass).multiply(omissionPass)
    };
  }

  function logicalSchemaDiagnosticActual(diagnostic) {
    return ee.Dictionary({
      declared_pass: diagnostic.declared_pass,
      required_pass: diagnostic.required_pass,
      type_pass: diagnostic.type_pass,
      omission_pass: diagnostic.omission_pass,
      top_level_type_mismatch_fields: diagnostic.top_level_type_mismatch_fields,
      list_element_type_mismatch_fields: diagnostic.list_element_type_mismatch_fields,
      fixed_length_mismatch_fields: diagnostic.fixed_length_mismatch_fields,
      combined_pass: diagnostic.combined_pass
    });
  }

  function syntheticContext(geometry, projection, affineTransform, eligibleOverride) {
    var transform = ee.List(affineTransform).map(function (value) {
      return ee.Number(value).toDouble();
    });
    var options = {
      reducer: ee.Reducer.sum(), geometry: geometry, crs: projection.crs(),
      crsTransform: transform, bestEffort: false, maxPixels: 1000000
    };
    var eligible = ee.Number(ee.Image.pixelArea().rename('area').reduceRegion(options).get('area'));
    return {
      reference_image_id: 'synthetic_projection_reference',
      crs: projection.crs(), transform: transform,
      transform_wkt: projection.transform(),
      nominal_scale_m: projection.nominalScale(),
      eligible_roi_area_m2: eligibleOverride === undefined
        ? eligible.toDouble() : ee.Number(eligibleOverride).toDouble(),
      eligible_pixel_center_count: ee.Number(1).toInt64()
    };
  }

  function syntheticBand(value, name, present, projection) {
    var band = ee.Image.constant(value).rename(name).setDefaultProjection(projection);
    return present ? band : band.updateMask(ee.Image.constant(0));
  }

  function syntheticImage(config, values, projection, lstProjection) {
    var image = ee.Image.cat([
      syntheticBand(values.lst, config.lst_band, values.lst_present, lstProjection || projection),
      syntheticBand(values.qc, config.qc_band, values.qc_present, projection),
      syntheticBand(values.time, config.view_time_band, values.time_present, projection),
      syntheticBand(values.angle, config.view_angle_band, values.angle_present, projection),
      syntheticBand(values.clear, config.clear_coverage_band, values.clear_present, projection)
    ]);
    return image.set({
      'system:time_start': ee.Date('2024-07-01').millis(),
      'system:index': values.id || 'synthetic_source'
    });
  }

  function summarizeFixture(config, geometry, projection, context, values, lstProjection) {
    var image = syntheticImage(config, values, projection, lstProjection);
    var base = prototype._test.baseProperties(
      '2024-07-01', config, context, geometry.area(1), '2026-08-17T00:00:00Z');
    return prototype._test.processSingleSource(image, base, config, context, geometry);
  }

  function defaultFixture(overrides) {
    var values = {
      lst: 15000, qc: 0, time: 135, angle: 65, clear: 2000,
      lst_present: true, qc_present: true, time_present: true,
      angle_present: true, clear_present: true, id: 'synthetic_source'
    };
    Object.keys(overrides || {}).forEach(function (key) { values[key] = overrides[key]; });
    return values;
  }

  function runSyntheticEarthEngineTests() {
    if (typeof ee === 'undefined') { throw new Error('Authenticated Earth Engine runtime is required.'); }
    var config = prototype.getStreamConfigurations()[0];
    var geometry = ee.Geometry.Rectangle([17.70, 46.82, 17.80, 46.88], null, true);
    var syntheticAffine = [1000, 0, 0, 0, -1000, 0];
    var projection = ee.Projection('EPSG:3857', syntheticAffine);
    var context = syntheticContext(geometry, projection, syntheticAffine);
    var accepted = summarizeFixture(config, geometry, projection, context, defaultFixture());
    var cloud = summarizeFixture(config, geometry, projection, context,
      defaultFixture({qc: 2, lst_present: false}));
    var rejected = summarizeFixture(config, geometry, projection, context,
      defaultFixture({qc: 1}));
    var noRetrieval = summarizeFixture(config, geometry, projection, context,
      defaultFixture({qc: 3, lst_present: false}));
    var missingQc = summarizeFixture(config, geometry, projection, context,
      defaultFixture({qc_present: false}));
    var fillTime = summarizeFixture(config, geometry, projection, context,
      defaultFixture({time: 255}));
    var maximumLst = summarizeFixture(config, geometry, projection, context,
      defaultFixture({lst: 65535}));
    var mixedSelector = ee.Image.pixelLonLat().select('longitude').lt(17.75)
      .reproject(projection);
    var mixedQc = ee.Image.constant(2).rename(config.qc_band)
      .setDefaultProjection(projection).where(mixedSelector, 1);
    var mixedImage = ee.Image.cat([
      syntheticBand(15000, config.lst_band, true, projection),
      mixedQc,
      syntheticBand(135, config.view_time_band, true, projection),
      syntheticBand(65, config.view_angle_band, true, projection),
      syntheticBand(2000, config.clear_coverage_band, true, projection)
    ]).set({'system:time_start': ee.Date('2024-07-01').millis(), 'system:index': 'synthetic_mixed'});
    var mixedBase = prototype._test.baseProperties(
      '2024-07-01', config, context, geometry.area(1), '2026-08-17T00:00:00Z');
    var mixed = prototype._test.processSingleSource(mixedImage, mixedBase, config, context, geometry);
    var mismatchProjection = ee.Projection('EPSG:3857', [500, 0, 0, 0, -500, 0]);
    var mismatch = summarizeFixture(config, geometry, projection, context,
      defaultFixture(), mismatchProjection);
    var zeroContext = syntheticContext(geometry, projection, syntheticAffine, 0);
    var nonpositive = summarizeFixture(config, geometry, projection, zeroContext, defaultFixture());
    var cardinalityImage = syntheticImage(config, defaultFixture(), projection);
    var emptyCollectionCount = ee.ImageCollection([]).size();
    var duplicateCollection = ee.ImageCollection([
      cardinalityImage.set('system:index', 'synthetic_b'),
      cardinalityImage.set('system:index', 'synthetic_a')
    ]);
    var duplicateCollectionCount = duplicateCollection.size();
    var noSourceRow = prototype.summarizeDateStream(
      '2024-07-01', config, geometry, context, '2026-08-17T00:00:00Z', ee.ImageCollection([]));
    var duplicateRow = prototype.summarizeDateStream(
      '2024-07-01', config, geometry, context, '2026-08-17T00:00:00Z', duplicateCollection);
    function histogramAreaPass(feature, field) {
      var difference = ee.Number(ee.List(feature.get(field)).reduce(ee.Reducer.sum()))
        .subtract(feature.get('qc_observed_area_m2')).abs();
      return difference.lte(feature.get('area_partition_tolerance_m2'));
    }
    var acceptedSchema = logicalSchemaDiagnostics(accepted);
    var noSourceSchema = logicalSchemaDiagnostics(noSourceRow);
    var noRetrievalSchema = logicalSchemaDiagnostics(noRetrieval);
    var duplicateSchema = logicalSchemaDiagnostics(duplicateRow);
    var nonpositiveSchema = logicalSchemaDiagnostics(nonpositive);

    var tests = [
      eeTest('fixture_accepted_state', ee.String(accepted.get('row_state')).equals('ACCEPTED'),
        accepted.get('row_state'), 'ACCEPTED'),
      eeTest('fixture_accepted_scale_k', ee.Number(accepted.get('temperature_k_mean')).subtract(300).abs().lt(1e-9),
        accepted.get('temperature_k_mean'), 300),
      eeTest('fixture_accepted_scale_c', ee.Number(accepted.get('temperature_c_mean')).subtract(26.85).abs().lt(1e-9),
        accepted.get('temperature_c_mean'), 26.85),
      eeTest('fixture_view_time', ee.Number(accepted.get('view_time_local_solar_hour_area_weighted_mean')).subtract(13.5).abs().lt(1e-9),
        accepted.get('view_time_local_solar_hour_area_weighted_mean'), 13.5),
      eeTest('fixture_view_angle', ee.Number(accepted.get('view_angle_degrees_area_weighted_mean')).eq(0),
        accepted.get('view_angle_degrees_area_weighted_mean'), 0),
      eeTest('fixture_view_angle_runtime_types',
        eeBoolean(ee.String(ee.Algorithms.ObjectType(
          accepted.get('view_angle_degrees_area_weighted_mean'))).equals('Float'))
          .and(eeBoolean(ee.String(ee.Algorithms.ObjectType(
            accepted.get('view_angle_degrees_min'))).equals('Float')))
          .and(eeBoolean(ee.String(ee.Algorithms.ObjectType(
            accepted.get('view_angle_degrees_max'))).equals('Float'))),
        ee.List([
          ee.Algorithms.ObjectType(accepted.get('view_angle_degrees_area_weighted_mean')),
          ee.Algorithms.ObjectType(accepted.get('view_angle_degrees_min')),
          ee.Algorithms.ObjectType(accepted.get('view_angle_degrees_max'))
        ]),
        ['Float', 'Float', 'Float']),
      eeTest('fixture_clear_scaled', ee.Number(accepted.get('clear_coverage_scaled_mean')).subtract(1).abs().lt(1e-9),
        accepted.get('clear_coverage_scaled_mean'), 1),
      eeTest('fixture_cloud_state', ee.String(cloud.get('row_state')).equals('SOURCE_PRESENT_CLOUD'),
        cloud.get('row_state'), 'SOURCE_PRESENT_CLOUD'),
      eeTest('fixture_cloud_retained_without_lst', ee.Number(cloud.get('cloud_area_m2')).gt(0),
        cloud.get('cloud_area_m2'), '> 0'),
      eeTest('fixture_rejected_state', ee.String(rejected.get('row_state')).equals('SOURCE_PRESENT_REJECTED_QA'),
        rejected.get('row_state'), 'SOURCE_PRESENT_REJECTED_QA'),
      eeTest('fixture_no_retrieval_state', ee.String(noRetrieval.get('row_state')).equals('SOURCE_PRESENT_NO_RETRIEVAL'),
        noRetrieval.get('row_state'), 'SOURCE_PRESENT_NO_RETRIEVAL'),
      eeTest('fixture_missing_qc_area', ee.Number(missingQc.get('missing_qc_area_m2')).gt(0),
        missingQc.get('missing_qc_area_m2'), '> 0'),
      eeTest('fixture_view_time_fill_rejected',
        eeBoolean(ee.Number(fillTime.get('accepted_area_m2')).eq(0))
          .and(eeBoolean(ee.Number(fillTime.get('produced_rejected_area_m2')).gt(0))),
        fillTime.get('row_state'), 'SOURCE_PRESENT_REJECTED_QA'),
      eeTest('fixture_provider_maximum_retained',
        ee.Number(maximumLst.get('temperature_k_mean')).subtract(1310.70).abs().lt(1e-9),
        maximumLst.get('temperature_k_mean'), 1310.70),
      eeTest('fixture_provider_range_warning',
        ee.List(maximumLst.get('validation_warnings')).contains(
          'Provider numeric ranges only; no physical-plausibility temperature threshold is applied.'),
        maximumLst.get('validation_warnings'), 'provider-range warning present'),
      eeTest('fixture_mixed_failure_flag', ee.Algorithms.IsEqual(mixed.get('has_mixed_failure_reasons'), true),
        mixed.get('has_mixed_failure_reasons'), true),
      eeTest('fixture_mixed_contains_cloud_area', ee.Number(mixed.get('cloud_area_m2')).gt(0),
        mixed.get('cloud_area_m2'), '> 0'),
      eeTest('fixture_mixed_contains_produced_rejected_area',
        ee.Number(mixed.get('produced_rejected_area_m2')).gt(0),
        mixed.get('produced_rejected_area_m2'), '> 0'),
      eeTest('fixture_mixed_failure_primary_state',
        ee.String(mixed.get('row_state')).equals('SOURCE_PRESENT_REJECTED_QA'),
        mixed.get('row_state'), 'SOURCE_PRESENT_REJECTED_QA'),
      eeTest('fixture_no_source_cardinality', emptyCollectionCount.eq(0), emptyCollectionCount, 0),
      eeTest('fixture_duplicate_cardinality', duplicateCollectionCount.gt(1), duplicateCollectionCount, '> 1'),
      eeTest('fixture_no_source_actual_state',
        ee.String(noSourceRow.get('row_state')).equals('NO_SOURCE_IMAGE'),
        noSourceRow.get('row_state'), 'NO_SOURCE_IMAGE'),
      eeTest('fixture_no_source_unavailable_property_omitted',
        eeBoolean(noSourceRow.propertyNames().contains('accepted_area_m2')).not(),
        noSourceRow.propertyNames().contains('accepted_area_m2'), false),
      eeTest('fixture_no_source_absence_reads_as_null',
        ee.Algorithms.IsEqual(noSourceRow.get('accepted_area_m2'), null),
        noSourceRow.get('accepted_area_m2'), null),
      eeTest('fixture_no_source_logical_manifest_conformance', noSourceSchema.combined_pass,
        logicalSchemaDiagnosticActual(noSourceSchema), 1),
      eeTest('fixture_duplicate_actual_state',
        ee.String(duplicateRow.get('row_state')).equals('DUPLICATE_SOURCE_IMAGES'),
        duplicateRow.get('row_state'), 'DUPLICATE_SOURCE_IMAGES'),
      eeTest('fixture_duplicate_ids_sorted',
        ee.Algorithms.IsEqual(duplicateRow.get('source_image_ids_if_duplicate'),
          ee.List(['synthetic_a', 'synthetic_b'])),
        duplicateRow.get('source_image_ids_if_duplicate'), ['synthetic_a', 'synthetic_b']),
      eeTest('fixture_duplicate_error',
        ee.List(duplicateRow.get('validation_errors')).contains('DUPLICATE_SOURCE_IMAGES'),
        duplicateRow.get('validation_errors'), ['DUPLICATE_SOURCE_IMAGES']),
      eeTest('fixture_duplicate_science_is_null',
        ee.Algorithms.IsEqual(duplicateRow.get('temperature_k_mean'), null),
        duplicateRow.get('temperature_k_mean'), null),
      eeTest('fixture_no_retrieval_unavailable_stat_omitted',
        eeBoolean(noRetrieval.propertyNames().contains('temperature_k_mean')).not(),
        noRetrieval.propertyNames().contains('temperature_k_mean'), false),
      eeTest('fixture_no_retrieval_absence_reads_as_null',
        ee.Algorithms.IsEqual(noRetrieval.get('temperature_k_mean'), null),
        noRetrieval.get('temperature_k_mean'), null),
      eeTest('fixture_no_retrieval_logical_manifest_conformance', noRetrievalSchema.combined_pass,
        logicalSchemaDiagnosticActual(noRetrievalSchema), 1),
      eeTest('fixture_projection_mismatch_error', ee.List(mismatch.get('validation_errors')).contains('SOURCE_PROJECTION_MISMATCH'),
        mismatch.get('validation_errors'), ['SOURCE_PROJECTION_MISMATCH']),
      eeTest('fixture_projection_mismatch_null_diagnostics', ee.Algorithms.IsEqual(mismatch.get('accepted_area_m2'), null),
        mismatch.get('accepted_area_m2'), null),
      eeTest('fixture_projection_mismatch_retains_canonical_affine',
        ee.Algorithms.IsEqual(mismatch.get('source_crs_transform'), context.transform),
        mismatch.get('source_crs_transform'), context.transform),
      eeTest('fixture_nonpositive_error', ee.List(nonpositive.get('validation_errors')).contains('NONPOSITIVE_ELIGIBLE_ROI_AREA'),
        nonpositive.get('validation_errors'), ['NONPOSITIVE_ELIGIBLE_ROI_AREA']),
      eeTest('fixture_nonpositive_null_partition', ee.Algorithms.IsEqual(nonpositive.get('area_partition_pass'), null),
        nonpositive.get('area_partition_pass'), null),
      eeTest('fixture_nonpositive_logical_manifest_conformance', nonpositiveSchema.combined_pass,
        logicalSchemaDiagnosticActual(nonpositiveSchema), 1),
      eeTest('fixture_partition_pass', ee.Algorithms.IsEqual(accepted.get('area_partition_pass'), true),
        accepted.get('area_partition_pass'), true),
      eeTest('fixture_processed_null_reason_omitted',
        eeBoolean(accepted.propertyNames().contains('null_reason')).not(),
        accepted.propertyNames().contains('null_reason'), false),
      eeTest('fixture_processed_absence_reads_as_null',
        ee.Algorithms.IsEqual(accepted.get('null_reason'), null),
        accepted.get('null_reason'), null),
      eeTest('fixture_processed_logical_manifest_conformance', acceptedSchema.combined_pass,
        logicalSchemaDiagnosticActual(acceptedSchema), 1),
      eeTest('fixture_duplicate_logical_manifest_conformance', duplicateSchema.combined_pass,
        logicalSchemaDiagnosticActual(duplicateSchema), 1),
      eeTest('fixture_ordered_selectors_match_manifest',
        ee.Algorithms.IsEqual(ee.List(prototype.getOrderedSchemaSelectors()),
          ee.List(prototype.getSchemaManifest().map(function (entry) { return entry.name; }))),
        prototype.getOrderedSchemaSelectors(), 'manifest names in order'),
      eeTest('fixture_schema_manifest_defines_no_sentinel',
        prototype.getSchemaManifest().every(function (entry) {
          return !Object.prototype.hasOwnProperty.call(entry, 'sentinel');
        }), 'no sentinel definitions', 'no sentinel definitions'),
      eeTest('fixture_normative_runtime_types',
        eeBoolean(ee.String(ee.Algorithms.ObjectType(accepted.get('source_image_count'))).equals('Long'))
          .and(eeBoolean(ee.String(ee.Algorithms.ObjectType(
            accepted.get('geometry_area_m2'))).equals('Float')))
          .and(eeBoolean(ee.String(ee.Algorithms.ObjectType(
            accepted.get('best_effort'))).equals('Boolean')))
          .and(eeBoolean(ee.String(ee.Algorithms.ObjectType(
            accepted.get('qc_byte_histogram'))).equals('List')))
          .and(eeBoolean(ee.String(ee.Algorithms.ObjectType(
            accepted.get('date_utc'))).equals('String'))),
        ee.List([
          ee.Algorithms.ObjectType(accepted.get('source_image_count')),
          ee.Algorithms.ObjectType(accepted.get('geometry_area_m2')),
          ee.Algorithms.ObjectType(accepted.get('best_effort')),
          ee.Algorithms.ObjectType(accepted.get('qc_byte_histogram')),
          ee.Algorithms.ObjectType(accepted.get('date_utc'))
        ]), ['Long', 'Float', 'Boolean', 'List', 'String']),
      eeTest('fixture_all_six_output_flags_are_boolean',
        eeBoolean(ee.String(ee.Algorithms.ObjectType(accepted.get('area_partition_pass'))).equals('Boolean'))
          .and(eeBoolean(ee.String(ee.Algorithms.ObjectType(accepted.get('has_cloud'))).equals('Boolean')))
          .and(eeBoolean(ee.String(ee.Algorithms.ObjectType(accepted.get('has_rejected_qa'))).equals('Boolean')))
          .and(eeBoolean(ee.String(ee.Algorithms.ObjectType(accepted.get('has_noncloud_no_retrieval'))).equals('Boolean')))
          .and(eeBoolean(ee.String(ee.Algorithms.ObjectType(accepted.get('has_missing_qc'))).equals('Boolean')))
          .and(eeBoolean(ee.String(ee.Algorithms.ObjectType(accepted.get('has_mixed_failure_reasons'))).equals('Boolean'))),
        ee.List([
          ee.Algorithms.ObjectType(accepted.get('area_partition_pass')),
          ee.Algorithms.ObjectType(accepted.get('has_cloud')),
          ee.Algorithms.ObjectType(accepted.get('has_rejected_qa')),
          ee.Algorithms.ObjectType(accepted.get('has_noncloud_no_retrieval')),
          ee.Algorithms.ObjectType(accepted.get('has_missing_qc')),
          ee.Algorithms.ObjectType(accepted.get('has_mixed_failure_reasons'))
        ]), ['Boolean', 'Boolean', 'Boolean', 'Boolean', 'Boolean', 'Boolean']),
      eeTest('fixture_histogram_length_256', ee.List(accepted.get('qc_byte_histogram')).length().eq(256),
        ee.List(accepted.get('qc_byte_histogram')).length(), 256),
      eeTest('fixture_component_histogram_length_4', ee.List(accepted.get('mandatory_qa_count_histogram')).length().eq(4),
        ee.List(accepted.get('mandatory_qa_count_histogram')).length(), 4),
      eeTest('fixture_qc_histogram_sum',
        ee.Number(ee.List(accepted.get('qc_byte_histogram')).reduce(ee.Reducer.sum()))
          .eq(accepted.get('qc_observed_pixel_center_count')),
        ee.List(accepted.get('qc_byte_histogram')).reduce(ee.Reducer.sum()),
        accepted.get('qc_observed_pixel_center_count')),
      eeTest('fixture_mandatory_area_histogram_sum',
        histogramAreaPass(accepted, 'mandatory_qa_area_histogram_m2'),
        ee.List(accepted.get('mandatory_qa_area_histogram_m2')).reduce(ee.Reducer.sum()),
        accepted.get('qc_observed_area_m2')),
      eeTest('fixture_quality_area_histogram_sum',
        histogramAreaPass(accepted, 'data_quality_area_histogram_m2'),
        ee.List(accepted.get('data_quality_area_histogram_m2')).reduce(ee.Reducer.sum()),
        accepted.get('qc_observed_area_m2')),
      eeTest('fixture_emissivity_area_histogram_sum',
        histogramAreaPass(accepted, 'emissivity_error_area_histogram_m2'),
        ee.List(accepted.get('emissivity_error_area_histogram_m2')).reduce(ee.Reducer.sum()),
        accepted.get('qc_observed_area_m2')),
      eeTest('fixture_lst_error_area_histogram_sum',
        histogramAreaPass(accepted, 'lst_error_area_histogram_m2'),
        ee.List(accepted.get('lst_error_area_histogram_m2')).reduce(ee.Reducer.sum()),
        accepted.get('qc_observed_area_m2')),
      eeTest('fixture_provisional_area_alias',
        ee.Number(accepted.get('provisional_valid_water_area_m2')).eq(accepted.get('accepted_area_m2')),
        accepted.get('provisional_valid_water_area_m2'), accepted.get('accepted_area_m2')),
      eeTest('fixture_best_effort_false', ee.Algorithms.IsEqual(accepted.get('best_effort'), false),
        accepted.get('best_effort'), false),
      eeTest('fixture_transform_length_six', ee.List(accepted.get('source_crs_transform')).length().eq(6),
        ee.List(accepted.get('source_crs_transform')).length(), 6)
    ];
    return ee.FeatureCollection(tests);
  }

  function runNaturalEarthEngineTests(result) {
    if (typeof ee === 'undefined') { throw new Error('Authenticated Earth Engine runtime is required.'); }
    var run = result || prototype.runPrototypeDiagnostics();
    var rows = run.rows;
    var signatures = rows.map(function (feature) {
      feature = ee.Feature(feature);
      return ee.Feature(null, {
        signature: feature.propertyNames().remove('system:index').sort().join('|')
      });
    }).distinct(['signature']).size();
    var schemaCheckedRows = rows.map(function (feature) {
      feature = ee.Feature(feature);
      var diagnostic = logicalSchemaDiagnostics(feature);
      return feature.set({
        _schema_declared_pass: diagnostic.declared_pass,
        _schema_required_pass: diagnostic.required_pass,
        _schema_type_pass: diagnostic.type_pass,
        _schema_omission_pass: diagnostic.omission_pass,
        _schema_top_level_type_mismatch_fields: diagnostic.top_level_type_mismatch_fields,
        _schema_list_element_type_mismatch_fields: diagnostic.list_element_type_mismatch_fields,
        _schema_fixed_length_mismatch_fields: diagnostic.fixed_length_mismatch_fields,
        _logical_schema_pass: diagnostic.combined_pass
      });
    });
    var naturalTypeFailureCount = schemaCheckedRows
      .filter(ee.Filter.neq('_schema_type_pass', 1)).size();
    var naturalTypeDiagnosticActual = ee.Dictionary({
      failure_count: naturalTypeFailureCount,
      top_level_type_mismatch_fields: ee.List(schemaCheckedRows.aggregate_array(
        '_schema_top_level_type_mismatch_fields')).flatten().distinct().sort(),
      list_element_type_mismatch_fields: ee.List(schemaCheckedRows.aggregate_array(
        '_schema_list_element_type_mismatch_fields')).flatten().distinct().sort(),
      fixed_length_mismatch_fields: ee.List(schemaCheckedRows.aggregate_array(
        '_schema_fixed_length_mismatch_fields')).flatten().distinct().sort()
    });
    var keyCount = rows.map(function (feature) {
      feature = ee.Feature(feature);
      return feature.set('key', ee.String(feature.get('date_utc')).cat('|').cat(feature.get('stream_id')));
    }).distinct(['key']).size();
    var projectionIdMissing = rows.filter(ee.Filter.or(
      ee.Filter.eq('projection_reference_image_id', null),
      ee.Filter.eq('projection_reference_image_id', ''))).size();
    function asFlag(condition) { return eeBoolean(condition); }
    var rowsWithErrorCount = rows.map(function (feature) {
      feature = ee.Feature(feature);
      return feature.set('_error_count', ee.List(feature.get('validation_errors')).length());
    });
    var healthyRows = rowsWithErrorCount.filter(ee.Filter.eq('source_image_count', 1))
      .filter(ee.Filter.eq('_error_count', 0));
    var numericFields = [
      'geometry_area_m2', 'eligible_roi_area_m2', 'provisional_eligible_water_area_m2',
      'accepted_roi_fraction', 'accepted_area_m2', 'produced_lst_area_m2',
      'produced_rejected_area_m2', 'cloud_area_m2', 'noncloud_no_retrieval_area_m2',
      'missing_qc_area_m2', 'area_partition_sum_m2', 'area_partition_residual_m2',
      'area_partition_absolute_error_m2', 'area_partition_relative_error',
      'area_partition_tolerance_m2', 'temperature_k_mean', 'temperature_c_mean',
      'view_time_local_solar_hour_area_weighted_mean'
    ];
    var checkedRows = healthyRows.map(function (feature) {
      feature = ee.Feature(feature);
      var tolerance = ee.Number(feature.get('area_partition_tolerance_m2'));
      var eligible = ee.Number(feature.get('eligible_roi_area_m2'));
      var accepted = ee.Number(feature.get('accepted_area_m2'));
      var rejected = ee.Number(feature.get('produced_rejected_area_m2'));
      var produced = ee.Number(feature.get('produced_lst_area_m2'));
      var partitionSum = ee.Number(feature.get('area_partition_sum_m2'));
      var residual = ee.Number(feature.get('area_partition_residual_m2'));
      var toleranceFormulaPass = asFlag(tolerance.eq(eligible.multiply(0.000001).max(1.0)));
      var residualFormulaPass = asFlag(residual.eq(eligible.subtract(partitionSum)));
      var producedIdentityPass = asFlag(
        produced.subtract(accepted.add(rejected)).abs().lte(tolerance));
      var acceptedLowerPass = asFlag(accepted.gte(0));
      var acceptedUpperPass = asFlag(accepted.lte(eligible));
      var fractionLowerPass = asFlag(ee.Number(feature.get('accepted_roi_fraction')).gte(0));
      var fractionUpperPass = asFlag(ee.Number(feature.get('accepted_roi_fraction')).lte(1));
      var eligibleAliasPass = asFlag(
        ee.Number(feature.get('provisional_eligible_water_area_m2')).eq(eligible));
      var validAliasPass = asFlag(
        ee.Number(feature.get('provisional_valid_water_area_m2')).eq(accepted));
      var coverageAliasPass = asFlag(
        ee.Number(feature.get('provisional_valid_water_coverage_fraction'))
          .eq(feature.get('accepted_roi_fraction')));
      var qcMissingPartitionPass = asFlag(ee.Number(feature.get('qc_observed_area_m2'))
        .add(feature.get('missing_qc_area_m2')).subtract(eligible).abs().lte(tolerance));
      var partitionBooleanPass = asFlag(
        ee.Algorithms.IsEqual(feature.get('area_partition_pass'), true));
      var pass = toleranceFormulaPass.multiply(residualFormulaPass)
        .multiply(producedIdentityPass).multiply(acceptedLowerPass)
        .multiply(acceptedUpperPass).multiply(fractionLowerPass)
        .multiply(fractionUpperPass).multiply(eligibleAliasPass)
        .multiply(validAliasPass).multiply(coverageAliasPass)
        .multiply(qcMissingPartitionPass).multiply(partitionBooleanPass);
      var countHistogramFields = [
        'qc_byte_histogram', 'mandatory_qa_count_histogram',
        'data_quality_count_histogram', 'emissivity_error_count_histogram',
        'lst_error_count_histogram'
      ];
      var areaHistogramFields = [
        'mandatory_qa_area_histogram_m2', 'data_quality_area_histogram_m2',
        'emissivity_error_area_histogram_m2', 'lst_error_area_histogram_m2'
      ];
      var histPass = asFlag(ee.List(feature.get('qc_byte_histogram')).length().eq(256));
      countHistogramFields.forEach(function (field, index) {
        var histogram = ee.List(feature.get(field));
        var expectedLength = index === 0 ? 256 : 4;
        histPass = histPass.multiply(asFlag(histogram.length().eq(expectedLength)))
          .multiply(asFlag(ee.Number(histogram.reduce(ee.Reducer.sum()))
            .eq(feature.get('qc_observed_pixel_center_count'))));
      });
      areaHistogramFields.forEach(function (field) {
        var histogram = ee.List(feature.get(field));
        histPass = histPass.multiply(asFlag(histogram.length().eq(4)))
          .multiply(asFlag(ee.Number(histogram.reduce(ee.Reducer.sum()))
            .subtract(feature.get('qc_observed_area_m2')).abs().lte(tolerance)));
      });
      var finitePass = ee.Number(1);
      numericFields.forEach(function (field) {
        var value = feature.get(field);
        var isNull = ee.Algorithms.IsEqual(value, null);
        var finiteWhenPresent = eeBoolean(ee.Number(value).eq(value))
          .and(eeBoolean(ee.Number(value).abs().lte(1e300)));
        finitePass = finitePass.multiply(asFlag(ee.Algorithms.If(isNull, true, finiteWhenPresent)));
      });
      var warningPass = ee.List(feature.get('validation_warnings')).contains(
        'ROI is a provisional geometry proxy, not an authoritative water mask or application-grade coverage denominator.');
      var timePass = eeBoolean(ee.String(feature.get('date_utc')).length().eq(10))
        .and(eeBoolean(ee.String(feature.get('view_time_basis')).equals('local_solar_hour')))
        .and(eeBoolean(feature.propertyNames().contains('local_observation_datetime')).not());
      var meanViewTime = feature.get('view_time_local_solar_hour_area_weighted_mean');
      timePass = eeBoolean(timePass).and(eeBoolean(ee.Algorithms.If(
        ee.Algorithms.IsEqual(meanViewTime, null), true,
        eeBoolean(ee.Number(meanViewTime).gte(0))
          .and(eeBoolean(ee.Number(meanViewTime).lte(24))))));
      var projectionPass = eeBoolean(
        ee.List(feature.get('source_crs_transform')).length().eq(6))
        .and(eeBoolean(
          ee.List(feature.get('reducer_scale_or_transform')).length().eq(6)));
      return feature.set({
        _formula_pass: pass,
        _tolerance_formula_pass: toleranceFormulaPass,
        _residual_formula_pass: residualFormulaPass,
        _produced_identity_pass: producedIdentityPass,
        _accepted_lower_bound_pass: acceptedLowerPass,
        _accepted_upper_bound_pass: acceptedUpperPass,
        _fraction_lower_bound_pass: fractionLowerPass,
        _fraction_upper_bound_pass: fractionUpperPass,
        _eligible_alias_pass: eligibleAliasPass,
        _valid_alias_pass: validAliasPass,
        _coverage_alias_pass: coverageAliasPass,
        _qc_missing_partition_pass: qcMissingPartitionPass,
        _partition_boolean_pass: partitionBooleanPass,
        _histogram_pass: histPass,
        _finite_pass: finitePass,
        _warning_pass: asFlag(warningPass),
        _time_pass: asFlag(timePass),
        _projection_pass: asFlag(projectionPass),
        _null_reason_pass: asFlag(ee.Algorithms.IsEqual(feature.get('null_reason'), null))
      });
    });
    var denominatorConstant = ee.Number(1);
    prototype.getStreamConfigurations().forEach(function (config) {
      var distinctDenominators = rows.filter(ee.Filter.eq('stream_id', config.stream_id))
        .aggregate_array('eligible_roi_area_m2').distinct().size();
      denominatorConstant = denominatorConstant.multiply(
        ee.Number(ee.Algorithms.If(distinctDenominators.eq(1), 1, 0)));
    });
    var tests = [
      eeTest('natural_exactly_56_rows', rows.size().eq(56), rows.size(), 56),
      eeTest('natural_exactly_56_unique_keys', keyCount.eq(56), keyCount, 56),
      eeTest('natural_physical_property_signatures_diagnostic_only', signatures.gte(1), signatures, '>= 1'),
      eeTest('natural_all_physical_properties_declared',
        schemaCheckedRows.filter(ee.Filter.neq('_schema_declared_pass', 1)).size().eq(0),
        schemaCheckedRows.filter(ee.Filter.neq('_schema_declared_pass', 1)).size(), 0),
      eeTest('natural_all_required_properties_present',
        schemaCheckedRows.filter(ee.Filter.neq('_schema_required_pass', 1)).size().eq(0),
        schemaCheckedRows.filter(ee.Filter.neq('_schema_required_pass', 1)).size(), 0),
      eeTest('natural_all_present_values_match_manifest_types',
        naturalTypeFailureCount.eq(0), naturalTypeDiagnosticActual,
        ee.Dictionary({
          failure_count: 0,
          top_level_type_mismatch_fields: [],
          list_element_type_mismatch_fields: [],
          fixed_length_mismatch_fields: []
        })),
      eeTest('natural_all_absences_are_nullable_and_read_null',
        schemaCheckedRows.filter(ee.Filter.neq('_schema_omission_pass', 1)).size().eq(0),
        schemaCheckedRows.filter(ee.Filter.neq('_schema_omission_pass', 1)).size(), 0),
      eeTest('natural_all_rows_logically_conform_to_manifest',
        schemaCheckedRows.filter(ee.Filter.neq('_logical_schema_pass', 1)).size().eq(0),
        schemaCheckedRows.filter(ee.Filter.neq('_logical_schema_pass', 1)).size(), 0),
      eeTest('natural_four_streams', rows.aggregate_array('stream_id').distinct().size().eq(4),
        rows.aggregate_array('stream_id').distinct().size(), 4),
      eeTest('natural_projection_reference_populated', projectionIdMissing.eq(0), projectionIdMissing, 0),
      eeTest('natural_no_validation_errors',
        rowsWithErrorCount.filter(ee.Filter.gt('_error_count', 0)).size().eq(0),
        rowsWithErrorCount.filter(ee.Filter.gt('_error_count', 0)).size(), 0),
      eeTest('natural_all_single_source_rows_checked', healthyRows.size().eq(56), healthyRows.size(), 56),
      eeTest('natural_area_alias_formula_bounds',
        checkedRows.filter(ee.Filter.neq('_formula_pass', 1)).size().eq(0),
        checkedRows.filter(ee.Filter.neq('_formula_pass', 1)).size(), 0),
      eeTest('natural_tolerance_formula',
        checkedRows.filter(ee.Filter.neq('_tolerance_formula_pass', 1)).size().eq(0),
        checkedRows.filter(ee.Filter.neq('_tolerance_formula_pass', 1)).size(), 0),
      eeTest('natural_residual_formula',
        checkedRows.filter(ee.Filter.neq('_residual_formula_pass', 1)).size().eq(0),
        checkedRows.filter(ee.Filter.neq('_residual_formula_pass', 1)).size(), 0),
      eeTest('natural_produced_identity',
        checkedRows.filter(ee.Filter.neq('_produced_identity_pass', 1)).size().eq(0),
        checkedRows.filter(ee.Filter.neq('_produced_identity_pass', 1)).size(), 0),
      eeTest('natural_accepted_lower_bound',
        checkedRows.filter(ee.Filter.neq('_accepted_lower_bound_pass', 1)).size().eq(0),
        checkedRows.filter(ee.Filter.neq('_accepted_lower_bound_pass', 1)).size(), 0),
      eeTest('natural_accepted_upper_bound',
        checkedRows.filter(ee.Filter.neq('_accepted_upper_bound_pass', 1)).size().eq(0),
        checkedRows.filter(ee.Filter.neq('_accepted_upper_bound_pass', 1)).size(), 0),
      eeTest('natural_fraction_lower_bound',
        checkedRows.filter(ee.Filter.neq('_fraction_lower_bound_pass', 1)).size().eq(0),
        checkedRows.filter(ee.Filter.neq('_fraction_lower_bound_pass', 1)).size(), 0),
      eeTest('natural_fraction_upper_bound',
        checkedRows.filter(ee.Filter.neq('_fraction_upper_bound_pass', 1)).size().eq(0),
        checkedRows.filter(ee.Filter.neq('_fraction_upper_bound_pass', 1)).size(), 0),
      eeTest('natural_eligible_alias',
        checkedRows.filter(ee.Filter.neq('_eligible_alias_pass', 1)).size().eq(0),
        checkedRows.filter(ee.Filter.neq('_eligible_alias_pass', 1)).size(), 0),
      eeTest('natural_valid_alias',
        checkedRows.filter(ee.Filter.neq('_valid_alias_pass', 1)).size().eq(0),
        checkedRows.filter(ee.Filter.neq('_valid_alias_pass', 1)).size(), 0),
      eeTest('natural_coverage_alias',
        checkedRows.filter(ee.Filter.neq('_coverage_alias_pass', 1)).size().eq(0),
        checkedRows.filter(ee.Filter.neq('_coverage_alias_pass', 1)).size(), 0),
      eeTest('natural_qc_missing_partition',
        checkedRows.filter(ee.Filter.neq('_qc_missing_partition_pass', 1)).size().eq(0),
        checkedRows.filter(ee.Filter.neq('_qc_missing_partition_pass', 1)).size(), 0),
      eeTest('natural_partition_pass_is_boolean_true',
        checkedRows.filter(ee.Filter.neq('_partition_boolean_pass', 1)).size().eq(0),
        checkedRows.filter(ee.Filter.neq('_partition_boolean_pass', 1)).size(), 0),
      eeTest('natural_all_histogram_lengths_and_sums',
        checkedRows.filter(ee.Filter.neq('_histogram_pass', 1)).size().eq(0),
        checkedRows.filter(ee.Filter.neq('_histogram_pass', 1)).size(), 0),
      eeTest('natural_numeric_values_no_nan_or_infinity',
        checkedRows.filter(ee.Filter.neq('_finite_pass', 1)).size().eq(0),
        checkedRows.filter(ee.Filter.neq('_finite_pass', 1)).size(), 0),
      eeTest('natural_water_warning_every_row',
        checkedRows.filter(ee.Filter.neq('_warning_pass', 1)).size().eq(0),
        checkedRows.filter(ee.Filter.neq('_warning_pass', 1)).size(), 0),
      eeTest('natural_utc_and_local_solar_time_separate',
        checkedRows.filter(ee.Filter.neq('_time_pass', 1)).size().eq(0),
        checkedRows.filter(ee.Filter.neq('_time_pass', 1)).size(), 0),
      eeTest('natural_projection_affine_lists_length_six',
        checkedRows.filter(ee.Filter.neq('_projection_pass', 1)).size().eq(0),
        checkedRows.filter(ee.Filter.neq('_projection_pass', 1)).size(), 0),
      eeTest('natural_processed_null_reason_is_null',
        checkedRows.filter(ee.Filter.neq('_null_reason_pass', 1)).size().eq(0),
        checkedRows.filter(ee.Filter.neq('_null_reason_pass', 1)).size(), 0),
      eeTest('natural_geometry_version_populated', rows.filter(ee.Filter.neq('geometry_id', prototype.VERSION.geometry)).size().eq(0),
        rows.filter(ee.Filter.neq('geometry_id', prototype.VERSION.geometry)).size(), 0),
      eeTest('natural_best_effort_false', rows.filter(ee.Filter.neq('best_effort', false)).size().eq(0),
        rows.filter(ee.Filter.neq('best_effort', false)).size(), 0),
      eeTest('natural_denominator_constant_within_stream', denominatorConstant.eq(1),
        denominatorConstant, 1),
      eeTest('natural_no_duplicate_keys', rows.filter(ee.Filter.eq('row_state', 'DUPLICATE_SOURCE_IMAGES')).size().eq(0),
        rows.filter(ee.Filter.eq('row_state', 'DUPLICATE_SOURCE_IMAGES')).size(), 0)
    ];
    return ee.FeatureCollection(tests);
  }

  function runAllEarthEngineTests() {
    var result = prototype.runPrototypeDiagnostics();
    return {
      diagnostic_result: result,
      synthetic_tests: runSyntheticEarthEngineTests(),
      natural_tests: runNaturalEarthEngineTests(result)
    };
  }

  return {
    runLocalTests: runLocalTests,
    runSyntheticEarthEngineTests: runSyntheticEarthEngineTests,
    runNaturalEarthEngineTests: runNaturalEarthEngineTests,
    runAllEarthEngineTests: runAllEarthEngineTests
  };
}());

if (typeof module !== 'undefined' && module.exports) {
  module.exports = ModisPreprocessingTests;
  if (module.parent === null) {
    var localResult = ModisPreprocessingTests.runLocalTests();
    process.stdout.write(JSON.stringify(localResult, null, 2) + '\n');
  }
}
