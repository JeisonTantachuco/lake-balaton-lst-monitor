/* Tests for approved AUDIT-001. No UI, Export, asset, or deployment calls. */

var WholeLakeBoundaryShorelineTests = (function () {
  'use strict';

  var audit;
  if (typeof WholeLakeBoundaryShorelineAudit !== 'undefined') {
    audit = WholeLakeBoundaryShorelineAudit;
  } else if (typeof module !== 'undefined' && module.exports &&
      typeof module['require'] === 'function') {
    audit = module['require']('./whole_lake_boundary_shoreline_audit.js');
  } else {
    throw new Error('WholeLakeBoundaryShorelineAudit must be loaded before its tests.');
  }

  function assert(condition, message) { if (!condition) { throw new Error(message); } }
  function close(actual, expected, tolerance) { return Math.abs(actual - expected) <= tolerance; }

  var VECTOR_NAMES = ('schema_version specification_version implementation_version_or_hash ' +
    'run_timestamp_utc source_dataset_version source_layer_id source_requested_url ' +
    'source_raw_sha256 source_canonical_sha256 source_feature_id source_thematic_id ' +
    'source_reporting_year source_name_international source_name source_size_value ' +
    'source_size_uom source_mean_depth_reported_value source_mean_depth_unit_interpretation ' +
    'source_geometry_type source_ring_count source_coordinate_tuple_count_including_closure ' +
    'source_bbox_wgs84 source_geometry_valid source_geometry_simple erosion_id ' +
    'erosion_distance_m vector_area_epsg3035_m2 retained_area_fraction removed_area_m2 ' +
    'area_balance_residual_m2 outside_source_area_m2 weaker_candidate_containment_area_m2 ' +
    'opening_loss_area_m2 validation_errors').split(' ');
  var COVERAGE_NAMES = ('schema_version specification_version implementation_version_or_hash ' +
    'run_timestamp_utc summary_id window_id season window_start_utc window_end_exclusive_utc ' +
    'stream_id platform phase collection_id erosion_id erosion_distance_m geometry_id ' +
    'expected_date_count row_count source_image_count_sum source_present_row_count ' +
    'no_source_row_count duplicate_source_row_count validation_error_row_count ' +
    'state_accepted_count state_cloud_count state_rejected_count state_no_retrieval_count ' +
    'state_other_count coverage_observation_count coverage_missing_count coverage_mean ' +
    'coverage_population_sd coverage_min coverage_q05_type7 coverage_q25_type7 ' +
    'coverage_q50_type7 coverage_max marker_ge_005_count marker_ge_025_count ' +
    'marker_ge_050_count eligible_roi_area_m2 coverage_definition quantile_method ' +
    'physical_schema_note validation_errors').split(' ');
  var VECTOR_TYPES = ('string string string string string string string string string int64 ' +
    'string int64 string string float64 string float64 string string int64 int64 ' +
    'list<float64>[4] boolean boolean string float64 float64 float64 float64 float64 ' +
    'float64 float64 float64 list<string>').split(' ');
  var COVERAGE_TYPES = ('string string string string string string string string string string ' +
    'string string string string float64 string int64 int64 int64 int64 int64 int64 int64 ' +
    'int64 int64 int64 int64 int64 int64 int64 float64 float64 float64 float64 float64 ' +
    'float64 float64 int64 int64 int64 float64 string string string list<string>').split(' ');

  function sourceRecordFixture() {
    var exact = JSON.parse(JSON.stringify(audit.EXPECTED_SOURCE));
    var evidence = JSON.parse(JSON.stringify(audit.EXPECTED_SOURCE_EVIDENCE));
    Object.keys(evidence).forEach(function (key) { exact[key] = evidence[key]; });
    exact.verification_pass = true;
    return exact;
  }

  function runLocalTests() {
    var passed = [];
    var windows = audit.getWindows();
    var treatments = audit.getTreatments();
    assert(windows.length === 4, 'Exactly four seasonal windows required.');
    windows.forEach(function (window) {
      var days = (Date.parse(window.end_exclusive + 'T00:00:00Z') -
        Date.parse(window.start + 'T00:00:00Z')) / 86400000;
      assert(days === 14, window.window_id + ' must contain 14 dates.');
    });
    passed.push('four_exact_14_day_windows');
    assert(treatments.length === 4, 'Exactly four shoreline treatments required.');
    assert(JSON.stringify(treatments.map(function (x) { return x.distance_m; })) ===
      JSON.stringify([0, 463.31271656937485, 500, 926.6254331387497]),
    'Treatment distances changed.');
    passed.push('four_exact_treatment_distances');
    assert(4 * 14 * 4 * 4 === 896, 'Expected diagnostic-row arithmetic changed.');
    assert((4 * 4 * 4) + (4 * 4) === 80, 'Expected coverage-summary arithmetic changed.');
    passed.push('expected_896_rows_80_summaries');
    assert(audit._test.operationProjection === 'EPSG:3035',
      'Geometry-operation projection changed.');
    assert(audit._test.operationErrorValue === 1 &&
      audit._test.operationErrorUnit === 'projected',
    'EPSG:3035 geometry operations require a 1-unit projected ErrorMargin.');
    assert(audit._test.planar3035.toString().indexOf('projectedErrorMargin()') !== -1 &&
      audit.createCandidateGeometries.toString().indexOf('projectedErrorMargin()') !== -1,
    'Transform and buffer paths must use the projected ErrorMargin helper.');
    passed.push('epsg3035_projected_error_margin_contract');
    var runAuditCode = audit.runAudit.toString();
    assert(audit._test.synchronousProjectionMetadataReadCount === 4,
      'Exactly one synchronous canonical-projection metadata read per stream is required.');
    assert((runAuditCode.match(/prototype\.resolveProjectionContext/g) || []).length === 1,
      'runAudit must contain one projection-context resolution call site.');
    assert(runAuditCode.indexOf('coverage_summary_groups: summaryGroups') !== -1 &&
      runAuditCode.indexOf('chunksById') !== -1,
    'Audit summaries must retain deterministic chunk/group execution structure.');
    passed.push('phased_execution_structure');
    var lazySessionCode = audit.createLazySession.toString();
    var lazyChunkCode = audit.buildLazyChunkEvaluation.toString();
    assert((lazySessionCode.match(/resolveProjectionMetadataContext/g) || []).length === 1 &&
      lazySessionCode.indexOf('prototype.resolveProjectionContext') === -1,
      'Lazy session must use the reducer-free projection-metadata resolver.');
    assert(lazySessionCode.indexOf('makeChunk(') === -1 &&
      lazySessionCode.indexOf('runAudit(') === -1 &&
      lazySessionCode.indexOf('buildVectorDiagnostics(') === -1 &&
      lazySessionCode.indexOf('deriveProjectionContext(') === -1 &&
      lazySessionCode.indexOf('createCandidateGeometries(') === -1 &&
      lazySessionCode.indexOf('createSingleCandidate(') === -1,
    'Lazy session must not construct chunk, vector, candidate, or denominator graphs.');
    var metadataResolverCode = audit.resolveProjectionMetadataContext.toString();
    assert((metadataResolverCode.match(/projection\.getInfo\(\)/g) || []).length === 1 &&
      metadataResolverCode.indexOf('reduceRegion') === -1 &&
      metadataResolverCode.indexOf('eligible_roi_area_m2') === -1 &&
      metadataResolverCode.indexOf('eligible_pixel_center_count') === -1,
    'Projection metadata resolution must perform one metadata read and no denominator reduction.');
    assert(lazyChunkCode.indexOf('buildLazyChunk(') !== -1 &&
      lazyChunkCode.indexOf('seasonal_summaries') !== -1 &&
      lazyChunkCode.indexOf('coverage_values_by_stream') !== -1,
    'Lazy evaluation must construct exactly its selected chunk evidence and summaries.');
    assert(audit.buildLazyChunk.toString().indexOf('deriveProjectionContext(') !== -1 &&
      audit.buildLazyChunk.toString().indexOf('createSingleCandidate(') !== -1 &&
      audit.buildLazyVectorEvaluation.toString().indexOf('createSingleCandidate(') !== -1 &&
      audit.buildLazyVectorEvaluation.toString().indexOf('return ee.Feature(') !== -1 &&
      audit.buildLazyVectorEvaluation.toString().indexOf('ee.FeatureCollection(') === -1,
    'Candidate, denominator, and one-row vector graphs must be phase-local.');
    var storedProjectionContext = audit.metadataOnlyProjectionContext({
      reference_image_id: 'image', crs: 'crs', transform: [1, 0, 0, 0, -1, 0],
      transform_wkt: 'wkt', nominal_scale_m: 1000,
      eligible_roi_area_m2: 'forbidden-retained-area-graph',
      eligible_pixel_center_count: 'forbidden-retained-count-graph'
    });
    assert(!Object.prototype.hasOwnProperty.call(
      storedProjectionContext, 'eligible_roi_area_m2') &&
      !Object.prototype.hasOwnProperty.call(
        storedProjectionContext, 'eligible_pixel_center_count'),
    'Lazy session projection contexts must retain metadata only, not denominator graphs.');
    var buildLazyChunkCode = audit.buildLazyChunk.toString();
    assert((buildLazyChunkCode.match(/deriveProjectionContext\(/g) || []).length === 1 &&
      buildLazyChunkCode.indexOf('candidate.treatment.distance_m === 0') === -1,
    'Every candidate, including 0 m, must derive its denominator inside the owning chunk.');
    passed.push('lazy_chunk_isolation_structure');
    var vector = audit.getVectorManifest();
    var coverage = audit.getCoverageManifest();
    assert(vector.length === 34, 'Vector manifest must contain exactly 34 fields.');
    assert(coverage.length === 45, 'Coverage manifest must contain exactly 45 fields.');
    assert(JSON.stringify(vector.map(function (x) { return x.name; })) === JSON.stringify(VECTOR_NAMES),
      'Vector manifest order/names differ from the normative literal list.');
    assert(JSON.stringify(coverage.map(function (x) { return x.name; })) === JSON.stringify(COVERAGE_NAMES),
      'Coverage manifest order/names differ from the normative literal list.');
    assert(JSON.stringify(vector.map(function (x) { return x.type; })) === JSON.stringify(VECTOR_TYPES),
      'Vector manifest logical types differ from the normative literal list.');
    assert(JSON.stringify(coverage.map(function (x) { return x.type; })) === JSON.stringify(COVERAGE_TYPES),
      'Coverage manifest logical types differ from the normative literal list.');
    [vector, coverage].forEach(function (manifest) {
      var names = manifest.map(function (entry) { return entry.name; });
      assert(new Set(names).size === names.length, 'Manifest names must be unique.');
      manifest.forEach(function (entry) {
        assert(typeof entry.type === 'string' && typeof entry.nullable === 'boolean',
          'Manifest types/nullability must be explicit.');
      });
    });
    passed.push('exact_unique_typed_manifests');
    var values = [0, 10, 20, 30, 40];
    assert(close(audit.type7QuantilePure(values, 0.05), 2, 1e-12), 'Type-7 q05 failed.');
    assert(close(audit.type7QuantilePure(values, 0.25), 10, 1e-12), 'Type-7 q25 failed.');
    assert(close(audit.type7QuantilePure(values, 0.50), 20, 1e-12), 'Type-7 median failed.');
    passed.push('type7_quantiles');
    assert(close(audit.populationSdPure([0, 2]), 1, 1e-12), 'Population SD must use divisor n.');
    assert(audit.populationSdPure([]) === null, 'Empty population SD must be unavailable.');
    passed.push('population_standard_deviation');
    var seasonal = ['winter', 'spring', 'summer', 'autumn'].map(function (season, index) {
      return {type: 'Feature', geometry: null, properties: {
        schema_version: 'whole_lake_coverage_manifest_v1_45_fields',
        specification_version: 'AUDIT-001_AUDIT-003_2026-08-18',
        implementation_version_or_hash: audit.VERSION.implementation,
        run_timestamp_utc: '2026-08-19T00:00:00Z',
        stream_id: 'terra_day', platform: 'Terra', phase: 'day',
        collection_id: 'MODIS/061/MOD11A1',
        geometry_id: 'wise_wfd_v1_9_huaih049_2022_unrounded__erosion_0000m',
        row_count: 14, source_image_count_sum: 14,
        source_present_row_count: 14, no_source_row_count: 0,
        duplicate_source_row_count: 0, validation_error_row_count: 0,
        state_accepted_count: 14, state_cloud_count: 0,
        state_rejected_count: 0, state_no_retrieval_count: 0,
        state_other_count: 0, coverage_observation_count: 14,
        coverage_missing_count: 0, eligible_roi_area_m2: 1,
        coverage_definition: 'accepted_area_m2 / eligible_roi_area_m2; values exist only for one source image, positive eligible area, and no validation error',
        quantile_method: 'Hyndman-Fan Type 7: h=(n-1)p with linear interpolation; population SD divisor n',
        physical_schema_note: 'Unavailable nullable distribution values are omitted; no sentinel values.',
        validation_errors: [], season: season, marker_ge_005_count: 14,
        marker_ge_025_count: 14, marker_ge_050_count: index < 4 ? 14 : 0
      }};
    });
    var coverageValues = {terra_day: Array.from({length: 56}, function (_, index) {
      return index / 55;
    })};
    var combined = audit.combineEvaluatedSeasonalSummaries(
      seasonal, coverageValues, treatments[0]);
    assert(combined.length === 1, 'One stream fixture must yield one overall summary.');
    assert(combined[0].properties.row_count === 56 &&
      combined[0].properties.coverage_observation_count === 56,
    'Overall summary must aggregate four 14-date seasons exactly.');
    assert(close(combined[0].properties.coverage_q50_type7, 0.5, 1e-12),
      'Client aggregation must retain the approved Type-7 median.');
    assert(new Set(Object.keys(combined[0].properties)).size === 45 &&
      COVERAGE_NAMES.every(function (name) {
        return Object.prototype.hasOwnProperty.call(combined[0].properties, name);
      }), 'Nonempty lazy overall summary must retain the exact 45-field manifest.');
    passed.push('lazy_overall_summary_equivalence');
    assert(audit.verifySourceRecord(sourceRecordFixture()), 'Matching source record must pass.');
    var changed = sourceRecordFixture();
    changed.decompressed_bytes += 1;
    var failedClosed = false;
    try { audit.verifySourceRecord(changed); } catch (error) {
      failedClosed = error.message.indexOf('WISE_SOURCE_VERIFICATION_FAILED') === 0;
    }
    assert(failedClosed, 'A changed source record must fail closed.');
    var rounded = sourceRecordFixture();
    rounded.requested_url += '&geometryPrecision=7';
    rounded.final_url = rounded.requested_url;
    var roundedFailedClosed = false;
    try { audit.verifySourceRecord(rounded); } catch (error) {
      roundedFailedClosed = error.message.indexOf('WISE_SOURCE_VERIFICATION_FAILED') === 0;
    }
    assert(roundedFailedClosed, 'A rounded operational source URL must fail closed.');
    var changedGml = sourceRecordFixture();
    changedGml.original_gml.sha256 = '0'.repeat(64);
    var gmlFailedClosed = false;
    try { audit.verifySourceRecord(changedGml); } catch (error) {
      gmlFailedClosed = error.message.indexOf('WISE_SOURCE_VERIFICATION_FAILED') === 0;
    }
    assert(gmlFailedClosed, 'A changed original-GML provenance record must fail closed.');
    var incompleteFailedClosed = false;
    try {
      audit.verifySourceRecord({
        verification_pass: true,
        requested_url: 'https://example.invalid/exact',
        final_url: 'https://example.invalid/exact',
        redirect_count: 0
      });
    } catch (error) {
      incompleteFailedClosed = error.message.indexOf('WISE_SOURCE_VERIFICATION_FAILED') === 0;
    }
    assert(incompleteFailedClosed, 'An incomplete example.invalid source record must fail closed.');
    passed.push('source_record_fail_closed');
    assert(runAuditCode.indexOf('Export.') === -1 && runAuditCode.indexOf('ui.') === -1 &&
      lazySessionCode.indexOf('Export.') === -1 && lazySessionCode.indexOf('ui.') === -1,
      'Audit entry point must contain no export or UI calls.');
    var authenticatedFunctionsCode = [audit.createLazySession, audit.buildLazyChunk,
      audit.buildLazyChunkEvaluation, audit.buildLazyVectorEvaluation].map(function (fn) {
      return fn.toString();
    }).join('\n');
    assert(!/\b(setTimeout|setInterval|Promise|globalThis)\b|\bdocument\s*\./.test(
      authenticatedFunctionsCode),
    'Authenticated audit functions must not depend on browser-only asynchronous globals.');
    passed.push('entry_point_scope_guard');
    return {passed: passed.length, failed: 0, tests: passed};
  }

  function flag(condition) { return ee.Number(ee.Algorithms.If(condition, 1, 0)); }
  function eeTest(id, condition, actual, expected) {
    return ee.Feature(null, {test_id: id, pass: ee.Algorithms.IsEqual(flag(condition), 1),
      actual: actual, expected: expected, execution_environment: 'authenticated_earth_engine'});
  }

  function runEarthEngineTests(result) {
    if (typeof ee === 'undefined') { throw new Error('Authenticated Earth Engine runtime required.'); }
    var rows = result.rows;
    var summaries = result.coverage_summaries;
    var vectors = result.vector_diagnostics;
    var rowsWithErrors = rows.map(function (feature) {
      feature = ee.Feature(feature);
      return feature.set('_error_count', ee.List(feature.get('validation_errors')).length());
    });
    var summariesWithErrors = summaries.map(function (feature) {
      feature = ee.Feature(feature);
      return feature.set('_error_count', ee.List(feature.get('validation_errors')).length());
    });
    var vectorsWithErrors = vectors.map(function (feature) {
      feature = ee.Feature(feature);
      return feature.set('_error_count', ee.List(feature.get('validation_errors')).length());
    });
    var keyCount = rows.map(function (feature) {
      feature = ee.Feature(feature);
      return feature.set('_key', ee.String(feature.get('date_utc')).cat('|')
        .cat(feature.get('stream_id')).cat('|').cat(feature.get('erosion_id')));
    }).distinct(['_key']).size();
    var summaryKeyCount = summaries.distinct(['summary_id']).size();
    var areaOrder = vectors.sort('erosion_distance_m').aggregate_array('vector_area_epsg3035_m2');
    var nonIncreasing = ee.Number(1);
    [0, 1, 2].forEach(function (index) {
      nonIncreasing = nonIncreasing.multiply(flag(
        ee.Number(areaOrder.get(index)).gte(areaOrder.get(index + 1))));
    });

    function runtimeManifest(manifest) {
      return ee.FeatureCollection(manifest.map(function (entry, ordinal) {
        return ee.Feature(null, {
          ordinal: ordinal, name: entry.name, logical_type: entry.type, nullable: entry.nullable
        });
      }));
    }
    function manifestRuntimeTypeFailures(collection) {
      return collection.map(function (feature) {
        feature = ee.Feature(feature);
        var pass = flag(ee.String(ee.Algorithms.ObjectType(feature.get('name'))).equals('String'))
          .multiply(flag(ee.String(ee.Algorithms.ObjectType(
            feature.get('logical_type'))).equals('String')))
          .multiply(flag(ee.String(ee.Algorithms.ObjectType(
            feature.get('nullable'))).equals('Boolean')));
        return feature.set('_runtime_type_pass', pass);
      }).filter(ee.Filter.neq('_runtime_type_pass', 1)).size();
    }
    var vectorManifest = runtimeManifest(result.vector_manifest).sort('ordinal');
    var coverageManifest = runtimeManifest(result.coverage_manifest).sort('ordinal');
    var vectorManifestNames = vectorManifest.aggregate_array('name');
    var coverageManifestNames = coverageManifest.aggregate_array('name');
    var vectorManifestTypes = vectorManifest.aggregate_array('logical_type');
    var coverageManifestTypes = coverageManifest.aggregate_array('logical_type');
    var vectorNullableNames = vectorManifest.filter(ee.Filter.eq('nullable', true))
      .sort('ordinal').aggregate_array('name');
    var coverageNullableNames = coverageManifest.filter(ee.Filter.eq('nullable', true))
      .sort('ordinal').aggregate_array('name');

    var type7Values = ee.List([0, 10, 20, 30, 40]);
    var type7Runtime = ee.List([
      audit._test.type7QuantileEe(type7Values, 0.05),
      audit._test.type7QuantileEe(type7Values, 0.25),
      audit._test.type7QuantileEe(type7Values, 0.50)
    ]);
    var type7RuntimePass = flag(ee.Number(type7Runtime.get(0)).eq(2))
      .multiply(flag(ee.Number(type7Runtime.get(1)).eq(10)))
      .multiply(flag(ee.Number(type7Runtime.get(2)).eq(20)));
    var populationSdRuntime = ee.Number(audit._test.populationSdEe(ee.List([0, 2])));

    var sourceVectorArea = ee.Number(areaOrder.get(0));
    var vectorTolerance = sourceVectorArea.multiply(0.000001).max(100);
    var checkedVectors = vectors.map(function (feature) {
      feature = ee.Feature(feature);
      var area = ee.Number(feature.get('vector_area_epsg3035_m2'));
      var retained = ee.Number(feature.get('retained_area_fraction'));
      var removed = ee.Number(feature.get('removed_area_m2'));
      var balance = ee.Number(feature.get('area_balance_residual_m2'));
      var outside = ee.Number(feature.get('outside_source_area_m2'));
      var opening = ee.Number(feature.get('opening_loss_area_m2'));
      var zeroTreatment = ee.Number(feature.get('erosion_distance_m')).eq(0);
      var weakerPresent = feature.propertyNames().contains(
        'weaker_candidate_containment_area_m2');
      var weakerPass = ee.Algorithms.If(zeroTreatment,
        flag(weakerPresent).not(),
        flag(weakerPresent).and(flag(ee.Number(
          feature.get('weaker_candidate_containment_area_m2')).lte(vectorTolerance))));
      var formulaPass = flag(area.gt(0))
        .multiply(flag(retained.subtract(area.divide(sourceVectorArea)).abs().lte(1e-12)))
        .multiply(flag(removed.subtract(sourceVectorArea.subtract(area)).abs().lte(vectorTolerance)))
        .multiply(flag(balance.subtract(sourceVectorArea.subtract(area.add(removed))).abs()
          .lte(vectorTolerance)))
        .multiply(flag(outside.gte(0)).and(flag(outside.lte(vectorTolerance))))
        .multiply(flag(opening.gte(0)).and(flag(opening.lte(sourceVectorArea))))
        .multiply(flag(weakerPass));
      return feature.set('_vector_formula_pass', formulaPass);
    });
    var vectorFormulaFailures = checkedVectors.filter(
      ee.Filter.neq('_vector_formula_pass', 1)).size();

    var checkedSummaries = summaries.map(function (feature) {
      feature = ee.Feature(feature);
      var expected = ee.Number(feature.get('expected_date_count'));
      var rowCount = ee.Number(feature.get('row_count'));
      var sourcePresent = ee.Number(feature.get('source_present_row_count'));
      var noSource = ee.Number(feature.get('no_source_row_count'));
      var duplicate = ee.Number(feature.get('duplicate_source_row_count'));
      var observations = ee.Number(feature.get('coverage_observation_count'));
      var missing = ee.Number(feature.get('coverage_missing_count'));
      var stateSum = ee.Number(feature.get('state_accepted_count'))
        .add(feature.get('state_cloud_count')).add(feature.get('state_rejected_count'))
        .add(feature.get('state_no_retrieval_count')).add(feature.get('state_other_count'));
      var marker5 = ee.Number(feature.get('marker_ge_005_count'));
      var marker25 = ee.Number(feature.get('marker_ge_025_count'));
      var marker50 = ee.Number(feature.get('marker_ge_050_count'));
      var pass = flag(rowCount.eq(expected))
        .multiply(flag(observations.add(missing).eq(expected)))
        .multiply(flag(sourcePresent.add(noSource).add(duplicate).eq(rowCount)))
        .multiply(flag(stateSum.eq(rowCount)))
        .multiply(flag(ee.Number(feature.get('state_other_count')).eq(noSource.add(duplicate))))
        .multiply(flag(observations.lte(sourcePresent)))
        .multiply(flag(ee.Number(feature.get('source_image_count_sum')).gte(sourcePresent)))
        .multiply(flag(marker5.gte(marker25)).and(flag(marker25.gte(marker50))))
        .multiply(flag(marker5.lte(observations)))
        .multiply(flag(ee.Number(feature.get('eligible_roi_area_m2')).gt(0)));
      return feature.set('_coverage_identity_pass', pass);
    });
    var coverageIdentityFailures = checkedSummaries.filter(
      ee.Filter.neq('_coverage_identity_pass', 1)).size();

    var forbiddenProvenanceCount = rows.filter(ee.Filter.or(
      ee.Filter.stringContains('geometry_id', 'szemesi'),
      ee.Filter.stringContains('geometry_id', 'station_250m'),
      ee.Filter.stringContains('geometry_id', '250m_v0'),
      ee.Filter.stringContains('geometry_source_citation', 'Blix'),
      ee.Filter.stringContains('geometry_source_citation', '10.3390'),
      ee.Filter.stringContains('geometry_coordinate_normalization_note', '46°50'),
      ee.Filter.stringContains('geometry_coordinate_normalization_note', '17.7498611'),
      ee.Filter.stringContains('geometry_coordinate_normalization_note', '46.8516944'),
      ee.Filter.listContains('validation_warnings',
        'ROI is a provisional geometry proxy, not an authoritative water mask or application-grade coverage denominator.')
    )).size();
    var requiredProvenanceFailures = rows.filter(ee.Filter.or(
      ee.Filter.neq('geometry_status',
        'candidate_whole_lake_boundary_sensitivity_only_not_approved'),
      ee.Filter.neq('geometry_source_citation',
        'EEA WISE WFD v1.9 (September 2025), unrounded WFD2022 SurfaceWaterBody_polygon HUAIH049 (cYear 2022), cross-checked against the original Hungarian EPSG:3035 CDR GML.'),
      ee.Filter.neq('water_area_semantics',
        'candidate_geometry_proxy_not_approved_water_mask'),
      ee.Filter.neq('notes',
        'AUDIT-001 sensitivity diagnostic only; no boundary, erosion distance, or coverage threshold is approved.')
    )).size();
    var tests = [
      eeTest('audit_exactly_896_rows', rows.size().eq(896), rows.size(), 896),
      eeTest('audit_exactly_896_unique_keys', keyCount.eq(896), keyCount, 896),
      eeTest('audit_exactly_16_chunks', result.chunks.length === 16, result.chunks.length, 16),
      eeTest('audit_every_chunk_has_56_rows',
        ee.Number(ee.List(result.chunks.map(function (chunk) { return chunk.rows.size(); }))
          .reduce(ee.Reducer.min())).eq(56),
        result.chunks.map(function (chunk) { return chunk.rows.size(); }), 'all 56'),
      eeTest('audit_exactly_80_coverage_summaries', summaries.size().eq(80), summaries.size(), 80),
      eeTest('audit_exactly_4_coverage_summary_groups',
        result.coverage_summary_groups.length === 4,
        result.coverage_summary_groups.length, 4),
      eeTest('audit_every_coverage_summary_group_has_20_rows',
        ee.Number(ee.List(result.coverage_summary_groups.map(function (group) {
          return group.summaries.size();
        })).reduce(ee.Reducer.min())).eq(20),
        result.coverage_summary_groups.map(function (group) { return group.summaries.size(); }),
        'all 20'),
      eeTest('audit_exactly_80_unique_summary_ids', summaryKeyCount.eq(80), summaryKeyCount, 80),
      eeTest('audit_exactly_4_vector_rows', vectors.size().eq(4), vectors.size(), 4),
      eeTest('audit_no_row_validation_errors',
        rowsWithErrors.filter(ee.Filter.gt('_error_count', 0)).size().eq(0),
        rowsWithErrors.filter(ee.Filter.gt('_error_count', 0)).size(), 0),
      eeTest('audit_no_summary_validation_errors',
        summariesWithErrors.filter(ee.Filter.gt('_error_count', 0)).size().eq(0),
        summariesWithErrors.filter(ee.Filter.gt('_error_count', 0)).size(), 0),
      eeTest('audit_no_vector_validation_errors',
        vectorsWithErrors.filter(ee.Filter.gt('_error_count', 0)).size().eq(0),
        vectorsWithErrors.filter(ee.Filter.gt('_error_count', 0)).size(), 0),
      eeTest('audit_candidate_areas_nonincreasing', nonIncreasing.eq(1), areaOrder, 'nonincreasing'),
      eeTest('audit_server_type7_quantiles', type7RuntimePass.eq(1), type7Runtime, [2, 10, 20]),
      eeTest('audit_server_population_sd', populationSdRuntime.subtract(1).abs().lte(1e-12),
        populationSdRuntime, 1),
      eeTest('audit_vector_formulas', vectorFormulaFailures.eq(0), vectorFormulaFailures, 0),
      eeTest('audit_coverage_count_and_state_identities', coverageIdentityFailures.eq(0),
        coverageIdentityFailures, 0),
      eeTest('audit_four_streams_separate', rows.aggregate_array('stream_id').distinct().size().eq(4),
        rows.aggregate_array('stream_id').distinct().size(), 4),
      eeTest('audit_four_treatments_separate', rows.aggregate_array('erosion_id').distinct().size().eq(4),
        rows.aggregate_array('erosion_id').distinct().size(), 4),
      eeTest('audit_four_seasons_separate', rows.aggregate_array('audit_season').distinct().size().eq(4),
        rows.aggregate_array('audit_season').distinct().size(), 4),
      eeTest('audit_no_forbidden_prototype_provenance', forbiddenProvenanceCount.eq(0),
        forbiddenProvenanceCount, 0),
      eeTest('audit_required_provenance_exact', requiredProvenanceFailures.eq(0),
        requiredProvenanceFailures, 0),
      eeTest('audit_34_field_vector_manifest', vectorManifest.size().eq(34),
        vectorManifest.size(), 34),
      eeTest('audit_vector_manifest_exact_ordered_names',
        ee.Algorithms.IsEqual(vectorManifestNames, ee.List(VECTOR_NAMES)),
        vectorManifestNames, VECTOR_NAMES),
      eeTest('audit_vector_manifest_unique_names',
        ee.List(vectorManifestNames).distinct().length().eq(34),
        ee.List(vectorManifestNames).distinct().length(), 34),
      eeTest('audit_vector_manifest_exact_ordered_types',
        ee.Algorithms.IsEqual(vectorManifestTypes, ee.List(VECTOR_TYPES)),
        vectorManifestTypes, VECTOR_TYPES),
      eeTest('audit_vector_manifest_runtime_types',
        manifestRuntimeTypeFailures(vectorManifest).eq(0),
        manifestRuntimeTypeFailures(vectorManifest), 0),
      eeTest('audit_vector_manifest_exact_nullability',
        ee.Algorithms.IsEqual(vectorNullableNames,
          ee.List(['weaker_candidate_containment_area_m2'])),
        vectorNullableNames, ['weaker_candidate_containment_area_m2']),
      eeTest('audit_45_field_coverage_manifest', coverageManifest.size().eq(45),
        coverageManifest.size(), 45),
      eeTest('audit_coverage_manifest_exact_ordered_names',
        ee.Algorithms.IsEqual(coverageManifestNames, ee.List(COVERAGE_NAMES)),
        coverageManifestNames, COVERAGE_NAMES),
      eeTest('audit_coverage_manifest_unique_names',
        ee.List(coverageManifestNames).distinct().length().eq(45),
        ee.List(coverageManifestNames).distinct().length(), 45),
      eeTest('audit_coverage_manifest_exact_ordered_types',
        ee.Algorithms.IsEqual(coverageManifestTypes, ee.List(COVERAGE_TYPES)),
        coverageManifestTypes, COVERAGE_TYPES),
      eeTest('audit_coverage_manifest_runtime_types',
        manifestRuntimeTypeFailures(coverageManifest).eq(0),
        manifestRuntimeTypeFailures(coverageManifest), 0),
      eeTest('audit_coverage_manifest_exact_nullability',
        ee.Algorithms.IsEqual(coverageNullableNames, ee.List([
          'coverage_mean', 'coverage_population_sd', 'coverage_min',
          'coverage_q05_type7', 'coverage_q25_type7', 'coverage_q50_type7', 'coverage_max'
        ])), coverageNullableNames,
        ['coverage_mean', 'coverage_population_sd', 'coverage_min',
          'coverage_q05_type7', 'coverage_q25_type7', 'coverage_q50_type7', 'coverage_max'])
    ];
    return ee.FeatureCollection(tests);
  }

  return {runLocalTests: runLocalTests, runEarthEngineTests: runEarthEngineTests};
}());

if (typeof module !== 'undefined' && module.exports) {
  module.exports = WholeLakeBoundaryShorelineTests;
  if (module.parent === null) {
    process.stdout.write(JSON.stringify(WholeLakeBoundaryShorelineTests.runLocalTests(), null, 2) + '\n');
  }
}
