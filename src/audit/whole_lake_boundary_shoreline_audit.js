/*
 * AUDIT-001 whole-lake boundary and shoreline sensitivity audit.
 *
 * Earth Engine: paste the verified transient WISE geometry declaration, the
 * prototype, this file, and the test file into one scratch script.  This file
 * creates no UI, Export, asset, repository module, or deployment.
 */

var WholeLakeBoundaryShorelineAudit = (function () {
  'use strict';

  var prototype;
  if (typeof ModisPreprocessingPrototype !== 'undefined') {
    prototype = ModisPreprocessingPrototype;
  } else if (typeof module !== 'undefined' && module.exports &&
      typeof module['require'] === 'function') {
    prototype = module['require']('../prototype/modis_preprocessing_prototype.js');
  } else {
    throw new Error('ModisPreprocessingPrototype must be loaded before the audit.');
  }

  var VERSION = {
    schema: 'whole_lake_shoreline_audit_v1',
    vector_schema: 'whole_lake_vector_manifest_v1_34_fields',
    coverage_schema: 'whole_lake_coverage_manifest_v1_45_fields',
    specification: 'AUDIT-001_AUDIT-003_2026-08-18',
    implementation: 'whole_lake_boundary_shoreline_audit_v8_single_candidate_phases'
  };
  var OPERATION_PROJECTION = 'EPSG:3035';
  var OPERATION_ERROR_M = 1;
  var OPERATION_ERROR_UNIT = 'projected';
  var SYNCHRONOUS_PROJECTION_METADATA_READ_COUNT = 4;
  var PROTOTYPE_WATER_WARNING =
    'ROI is a provisional geometry proxy, not an authoritative water mask or application-grade coverage denominator.';
  var AUDIT_WARNING =
    'The verified unrounded WISE HUAIH049 polygon and inward buffers are candidate whole-lake sensitivity geometries for AUDIT-001 only; no final boundary, erosion distance, or coverage threshold is approved.';
  var SOURCE_CITATION =
    'EEA WISE WFD v1.9 (September 2025), unrounded WFD2022 SurfaceWaterBody_polygon HUAIH049 (cYear 2022), cross-checked against the original Hungarian EPSG:3035 CDR GML.';

  var WINDOWS = [
    {window_id: 'winter_2024', season: 'winter', start: '2024-01-15', end_exclusive: '2024-01-29'},
    {window_id: 'spring_2024', season: 'spring', start: '2024-04-15', end_exclusive: '2024-04-29'},
    {window_id: 'summer_2024', season: 'summer', start: '2024-07-15', end_exclusive: '2024-07-29'},
    {window_id: 'autumn_2024', season: 'autumn', start: '2024-10-15', end_exclusive: '2024-10-29'}
  ];
  var TREATMENTS = [
    {erosion_id: 'EROSION_0000M', geometry_suffix: 'erosion_0000m', distance_m: 0},
    {erosion_id: 'EROSION_0463_3127M', geometry_suffix: 'erosion_0463_3127m', distance_m: 463.31271656937485},
    {erosion_id: 'EROSION_0500M', geometry_suffix: 'erosion_0500m', distance_m: 500},
    {erosion_id: 'EROSION_0926_6254M', geometry_suffix: 'erosion_0926_6254m', distance_m: 926.6254331387497}
  ];

  var EXPECTED_SOURCE = {
    requested_url: 'https://water.discomap.eea.europa.eu/arcgis/rest/services/WISE_WFD/WFD2022_SurfaceWaterBody_WM/MapServer/17/query?where=thematicIdIdentifier%3D%27HUAIH049%27%20AND%20cYear%3D2022&outFields=OBJECTID%2CinspireIdLocalId%2CinspireIdNamespace%2CinspireIdVersionId%2CthematicIdIdentifier%2CthematicIdIdentifierScheme%2CnameTextInternational%2CnameText%2CnameLanguage%2CsizeValue%2CsizeUom%2CmeanDepth%2Clat%2Clon%2CcYear%2CcountryCode%2Clink&returnGeometry=true&outSR=4326&f=geojson',
    final_url: 'https://water.discomap.eea.europa.eu/arcgis/rest/services/WISE_WFD/WFD2022_SurfaceWaterBody_WM/MapServer/17/query?where=thematicIdIdentifier%3D%27HUAIH049%27%20AND%20cYear%3D2022&outFields=OBJECTID%2CinspireIdLocalId%2CinspireIdNamespace%2CinspireIdVersionId%2CthematicIdIdentifier%2CthematicIdIdentifierScheme%2CnameTextInternational%2CnameText%2CnameLanguage%2CsizeValue%2CsizeUom%2CmeanDepth%2Clat%2Clon%2CcYear%2CcountryCode%2Clink&returnGeometry=true&outSR=4326&f=geojson',
    redirect_count: 0,
    status: 200,
    content_type: 'application/geo+json; charset=UTF-8',
    content_encoding: '',
    decompressed_bytes: 438617,
    raw_sha256: '5d5f9c8edfced710fcc8657a6aceb398f14cd815d1c5e41a7df9f00601f312d8',
    canonical_bytes: 427942,
    canonical_sha256: '394a929617bb975d2f3e3aa627abe26dbcc98f42fa48fe038757b3e734c35020',
    feature_count: 1,
    source_feature_id: 28586,
    geometry_type: 'Polygon',
    ring_count: 1,
    coordinate_tuple_count_including_closure: 11012,
    ring_is_closed: true,
    bbox_wgs84: [17.24328753321951, 46.70340589559091, 18.16856173871584, 47.06299246599697],
    geometry_is_valid: true,
    geometry_is_simple: true,
    thematic_id: 'HUAIH049',
    reporting_year: 2022,
    size_value: 594.327,
    size_uom: 'km2',
    operational_use: 'AUDIT-001_only_unrounded_WISE_HUAIH049_2022',
    coordinate_rounding_applied: false,
    coordinates_persisted: false,
    source_documents_persisted: false,
    properties: {
      OBJECTID: 28586,
      inspireIdLocalId: 'HUAIH049',
      inspireIdNamespace: 'HU',
      inspireIdVersionId: 'v1.0',
      thematicIdIdentifier: 'HUAIH049',
      thematicIdIdentifierScheme: 'euSurfaceWaterBodyCode',
      nameTextInternational: 'LAKE BALATON',
      nameText: 'BALATON',
      nameLanguage: 'hun',
      sizeValue: 594.327,
      sizeUom: 'km2',
      meanDepth: 3.4,
      lat: 46.8832,
      lon: 17.84576,
      cYear: 2022,
      countryCode: 'HU',
      link: 'http://www.vizeink.hu'
    }
  };

  var EXPECTED_SOURCE_EVIDENCE = {
    cdr_metadata: {
      requested_url: 'https://sdi.eea.europa.eu/datashare/public.php/dav/files/dfCFqcjkNYEK7wY/CDR_metadata.csv',
      final_url: 'https://sdi.eea.europa.eu/datashare/public.php/dav/files/dfCFqcjkNYEK7wY/CDR_metadata.csv',
      redirect_count: 0, status: 200, content_type: 'text/csv;charset=UTF-8',
      content_encoding: '', bytes: 1994517,
      sha256: '79663d602b8c20e64d97f59061766dc22a86e02063729b3a752f09c033875006',
      selected_row: {
        accessConstraints: 'otherRestrictions', cYear: '2022', countryCode: 'HU',
        dataset: 'SurfaceWaterBody', isRestricted: '0', title: 'SurfaceWaterBody_HU_20220322',
        envUrl: 'https://cdr.eionet.europa.eu/hu/eu/wfd2022/spatial/envzrahxw',
        fileUrl: 'https://cdr.eionet.europa.eu/hu/eu/wfd2022/spatial/envzrahxw/SurfaceWaterBody_HU_20220322.gml',
        metadataUrl: 'https://cdr.eionet.europa.eu/hu/eu/wfd2022/spatial/envzrahxw/SurfaceWaterBody_HU_20220322.xml',
        useLimitation: 'no conditions apply to access and use',
        otherConstraints: 'no conditions to access and use / no limitations to public access / no limitations on public access'
      }
    },
    original_gml: {
      requested_url: 'https://cdr.eionet.europa.eu/hu/eu/wfd2022/spatial/envzrahxw/SurfaceWaterBody_HU_20220322.gml',
      final_url: 'https://cdr.eionet.europa.eu/hu/eu/wfd2022/spatial/envzrahxw/SurfaceWaterBody_HU_20220322.gml',
      redirect_count: 0, status: 200, content_type: 'text/xml', content_encoding: '',
      last_modified: 'Fri, 29 Sep 2023 10:15:07 GMT', bytes: 4735017,
      sha256: '0604c6c3073dfb06faf98d0bce5b093be834c5de5a9ad78b326b30f094e809f2',
      parsed: {
        axis_order_in_document: 'northing_easting', axis_swap_applied: true,
        srs_name: 'urn:ogc:def:crs:EPSG::3035', geometry_type: 'Polygon',
        part_count: 1, hole_count: 0, coordinate_tuple_count_including_closure: 11012,
        is_empty: false, is_valid: true, is_simple: true,
        identity: {
          inspireIdLocalId: 'HUAIH049', inspireIdNamespace: 'HU',
          inspireIdVersionId: 'v1.0', thematicIdIdentifier: 'HUAIH049',
          thematicIdIdentifierScheme: 'euSurfaceWaterBodyCode',
          nameTextInternational: 'Lake Balaton', nameText: 'Balaton', nameLanguage: 'hun',
          sizeValue: '594.265', sizeUom: 'km2', meanDepth: '3.4',
          wiseEvolutionType: 'noChange', specialisedZoneType: 'lakeWaterBody',
          link: 'http://www.vizeink.hu'
        }
      },
      metrics_epsg3035: {
        area_m2: 594326718.1165043, perimeter_m: 273998.4655011837,
        geometry_type: 'Polygon', part_count: 1, hole_count: 0,
        vertex_count_including_ring_closure: 11012,
        is_empty: false, is_valid: true, is_simple: true
      }
    },
    unrounded_metrics_epsg3035: {
      area_m2: 594326718.0574977, perimeter_m: 273998.46545718645,
      geometry_type: 'Polygon', part_count: 1, hole_count: 0,
      vertex_count_including_ring_closure: 11012,
      is_empty: false, is_valid: true, is_simple: true
    },
    gml_vs_unrounded_cross_check: {
      absolute_area_difference_m2: 0.059006571769714355,
      absolute_area_difference_percent_of_gml: 9.928305420411447e-09,
      symmetric_difference_m2: 11.503473830219795,
      symmetric_difference_percent_of_gml: 1.9355471459664038e-06,
      hausdorff_distance_m: 9.942694772289642e-05
    },
    runtime: {
      shapely: '2.1.1', geos: '3.13.1', pyproj: '3.7.2', proj: '9.5.1'
    },
    seven_decimal_history: {
      operational_input: false,
      status: 'retained_as_invalid_rounding_failure_evidence_only',
      self_intersection_wgs84: [18.0186091006542, 47.0275257639479]
    }
  };

  function field(name, type, nullable) {
    return {name: name, type: type, nullable: !!nullable};
  }

  var VECTOR_MANIFEST = [
    field('schema_version', 'string'), field('specification_version', 'string'),
    field('implementation_version_or_hash', 'string'), field('run_timestamp_utc', 'string'),
    field('source_dataset_version', 'string'), field('source_layer_id', 'string'),
    field('source_requested_url', 'string'), field('source_raw_sha256', 'string'),
    field('source_canonical_sha256', 'string'), field('source_feature_id', 'int64'),
    field('source_thematic_id', 'string'), field('source_reporting_year', 'int64'),
    field('source_name_international', 'string'), field('source_name', 'string'),
    field('source_size_value', 'float64'), field('source_size_uom', 'string'),
    field('source_mean_depth_reported_value', 'float64'),
    field('source_mean_depth_unit_interpretation', 'string'),
    field('source_geometry_type', 'string'), field('source_ring_count', 'int64'),
    field('source_coordinate_tuple_count_including_closure', 'int64'),
    field('source_bbox_wgs84', 'list<float64>[4]'), field('source_geometry_valid', 'boolean'),
    field('source_geometry_simple', 'boolean'), field('erosion_id', 'string'),
    field('erosion_distance_m', 'float64'), field('vector_area_epsg3035_m2', 'float64'),
    field('retained_area_fraction', 'float64'), field('removed_area_m2', 'float64'),
    field('area_balance_residual_m2', 'float64'), field('outside_source_area_m2', 'float64'),
    field('weaker_candidate_containment_area_m2', 'float64', true),
    field('opening_loss_area_m2', 'float64'), field('validation_errors', 'list<string>')
  ];

  var COVERAGE_MANIFEST = [
    field('schema_version', 'string'), field('specification_version', 'string'),
    field('implementation_version_or_hash', 'string'), field('run_timestamp_utc', 'string'),
    field('summary_id', 'string'), field('window_id', 'string'), field('season', 'string'),
    field('window_start_utc', 'string'), field('window_end_exclusive_utc', 'string'),
    field('stream_id', 'string'), field('platform', 'string'), field('phase', 'string'),
    field('collection_id', 'string'), field('erosion_id', 'string'),
    field('erosion_distance_m', 'float64'), field('geometry_id', 'string'),
    field('expected_date_count', 'int64'), field('row_count', 'int64'),
    field('source_image_count_sum', 'int64'), field('source_present_row_count', 'int64'),
    field('no_source_row_count', 'int64'), field('duplicate_source_row_count', 'int64'),
    field('validation_error_row_count', 'int64'), field('state_accepted_count', 'int64'),
    field('state_cloud_count', 'int64'), field('state_rejected_count', 'int64'),
    field('state_no_retrieval_count', 'int64'), field('state_other_count', 'int64'),
    field('coverage_observation_count', 'int64'), field('coverage_missing_count', 'int64'),
    field('coverage_mean', 'float64', true), field('coverage_population_sd', 'float64', true),
    field('coverage_min', 'float64', true), field('coverage_q05_type7', 'float64', true),
    field('coverage_q25_type7', 'float64', true), field('coverage_q50_type7', 'float64', true),
    field('coverage_max', 'float64', true), field('marker_ge_005_count', 'int64'),
    field('marker_ge_025_count', 'int64'), field('marker_ge_050_count', 'int64'),
    field('eligible_roi_area_m2', 'float64'), field('coverage_definition', 'string'),
    field('quantile_method', 'string'), field('physical_schema_note', 'string'),
    field('validation_errors', 'list<string>')
  ];

  function getWindows() { return WINDOWS.map(function (x) { return Object.assign({}, x); }); }
  function getTreatments() { return TREATMENTS.map(function (x) { return Object.assign({}, x); }); }
  function getVectorManifest() { return VECTOR_MANIFEST.map(function (x) { return Object.assign({}, x); }); }
  function getCoverageManifest() { return COVERAGE_MANIFEST.map(function (x) { return Object.assign({}, x); }); }

  function stableSerialize(value) {
    if (Array.isArray(value)) {
      return '[' + value.map(stableSerialize).join(',') + ']';
    }
    if (value && typeof value === 'object') {
      return '{' + Object.keys(value).sort().map(function (key) {
        return JSON.stringify(key) + ':' + stableSerialize(value[key]);
      }).join(',') + '}';
    }
    return JSON.stringify(value);
  }

  function verifySourceRecord(record) {
    var failures = [];
    Object.keys(EXPECTED_SOURCE).forEach(function (key) {
      var actual = record[key];
      var expected = EXPECTED_SOURCE[key];
      var matches = (expected && typeof expected === 'object')
        ? stableSerialize(actual) === stableSerialize(expected)
        : actual === expected;
      if (!matches) { failures.push(key); }
    });
    function verifySubset(actual, expected, path) {
      Object.keys(expected).forEach(function (key) {
        var nextPath = path ? path + '.' + key : key;
        var expectedValue = expected[key];
        var actualValue = actual && actual[key];
        if (expectedValue && typeof expectedValue === 'object' && !Array.isArray(expectedValue)) {
          if (!actualValue || typeof actualValue !== 'object' || Array.isArray(actualValue)) {
            failures.push(nextPath);
          } else {
            verifySubset(actualValue, expectedValue, nextPath);
          }
        } else if (stableSerialize(actualValue) !== stableSerialize(expectedValue)) {
          failures.push(nextPath);
        }
      });
    }
    verifySubset(record, EXPECTED_SOURCE_EVIDENCE, '');
    if (record.verification_pass !== true) { failures.push('verification_pass'); }
    if (record.requested_url.indexOf('geometryPrecision') !== -1) {
      failures.push('requested_url.geometryPrecision');
    }
    if (failures.length) {
      throw new Error('WISE_SOURCE_VERIFICATION_FAILED: ' + failures.sort().join(','));
    }
    return true;
  }

  function type7QuantilePure(values, probability) {
    if (!values.length) { return null; }
    var sorted = values.slice().sort(function (a, b) { return a - b; });
    var h = (sorted.length - 1) * probability;
    var lower = Math.floor(h);
    var upper = Math.ceil(h);
    return sorted[lower] + (h - lower) * (sorted[upper] - sorted[lower]);
  }

  function populationSdPure(values) {
    if (!values.length) { return null; }
    var mean = values.reduce(function (a, b) { return a + b; }, 0) / values.length;
    return Math.sqrt(values.reduce(function (sum, value) {
      return sum + Math.pow(value - mean, 2);
    }, 0) / values.length);
  }

  function requireEe() {
    if (typeof ee === 'undefined') { throw new Error('Authenticated Earth Engine runtime required.'); }
  }

  function projectedErrorMargin() {
    return ee.ErrorMargin(OPERATION_ERROR_M, OPERATION_ERROR_UNIT);
  }

  function planar3035(geometry) {
    return ee.Geometry(geometry).transform({
      proj: OPERATION_PROJECTION, maxError: projectedErrorMargin(), geodesic: false
    });
  }

  function createCandidateGeometries(sourceWgs84) {
    requireEe();
    var source3035 = ee.Geometry(sourceWgs84).transform({
      proj: OPERATION_PROJECTION, maxError: projectedErrorMargin(), geodesic: false
    });
    return TREATMENTS.map(function (treatment) {
      return createSingleCandidate(source3035, treatment, true);
    });
  }

  function createSingleCandidate(sourceGeometry, treatment, sourceAlready3035) {
    requireEe();
    var source3035 = sourceAlready3035 ? ee.Geometry(sourceGeometry) :
      ee.Geometry(sourceGeometry).transform({
        proj: OPERATION_PROJECTION, maxError: projectedErrorMargin(), geodesic: false
      });
    var candidate = treatment.distance_m === 0 ? source3035 : planar3035(source3035.buffer({
      distance: -treatment.distance_m,
      maxError: projectedErrorMargin(),
      proj: OPERATION_PROJECTION
    }));
    return {treatment: treatment, geometry: candidate};
  }

  function vectorArea(geometry) {
    return ee.Number(ee.Geometry(geometry).area({
      maxError: projectedErrorMargin(), proj: OPERATION_PROJECTION
    })).toDouble();
  }

  function deriveProjectionContext(baseContext, geometry) {
    var reducerOptions = {
      geometry: geometry,
      crs: baseContext.crs,
      crsTransform: baseContext.transform,
      bestEffort: false,
      maxPixels: 1000000,
      tileScale: 1
    };
    var areaOptions = Object.assign({}, reducerOptions, {reducer: ee.Reducer.sum()});
    var countOptions = Object.assign({}, reducerOptions,
      {reducer: ee.Reducer.count().unweighted()});
    var area = ee.Dictionary(ee.Image.pixelArea().rename('eligible_roi_area_m2')
      .reduceRegion(areaOptions)).get('eligible_roi_area_m2', 0);
    var count = ee.Dictionary(ee.Image.constant(1).rename('eligible_pixel_center_count')
      .reduceRegion(countOptions)).get('eligible_pixel_center_count', 0);
    return {
      reference_image_id: baseContext.reference_image_id,
      crs: baseContext.crs,
      transform: baseContext.transform,
      transform_wkt: baseContext.transform_wkt,
      nominal_scale_m: baseContext.nominal_scale_m,
      eligible_roi_area_m2: ee.Number(area).toDouble(),
      eligible_pixel_center_count: ee.Number(count).toInt64()
    };
  }

  function metadataOnlyProjectionContext(context) {
    return {
      reference_image_id: context.reference_image_id,
      crs: context.crs,
      transform: context.transform,
      transform_wkt: context.transform_wkt,
      nominal_scale_m: context.nominal_scale_m
    };
  }

  function resolveProjectionMetadataContext(streamConfig, geometry) {
    var collection = ee.ImageCollection(streamConfig.collection_id)
      .filterBounds(geometry).map(function (image) {
        image = ee.Image(image);
        var timeKey = ee.Number(image.get('system:time_start')).format('%013d');
        var indexKey = ee.String(image.get('system:index'));
        return image.set('_prototype_canonical_order_key', timeKey.cat('|').cat(indexKey));
      }).sort('_prototype_canonical_order_key');
    var reference = ee.Image(collection.first());
    var projection = reference.select(streamConfig.lst_band).projection();
    var projectionInfo = projection.getInfo();
    if (!projectionInfo || !projectionInfo.crs || !projectionInfo.transform ||
        projectionInfo.transform.length !== 6) {
      throw new Error('Canonical projection metadata did not contain a six-number affine transform for ' +
        streamConfig.stream_id + '.');
    }
    var affine = projectionInfo.transform.map(function (value) { return Number(value); });
    affine.forEach(function (value) {
      if (!isFinite(value)) {
        throw new Error('Canonical affine transform contains a non-finite value.');
      }
    });
    return metadataOnlyProjectionContext({
      reference_image_id: ee.String(reference.id()),
      crs: projectionInfo.crs,
      transform: ee.List(affine).map(function (value) { return ee.Number(value).toDouble(); }),
      transform_wkt: projection.transform(),
      nominal_scale_m: projection.nominalScale().toDouble()
    });
  }

  function buildVectorDiagnostics(sourceWgs84, sourceRecord, candidates, runTimestamp) {
    var source3035 = planar3035(sourceWgs84);
    var sourceArea = vectorArea(source3035);
    var tolerance = sourceArea.multiply(0.000001).max(100);
    return ee.FeatureCollection(candidates.map(function (entry, index) {
      var treatment = entry.treatment;
      var candidate = entry.geometry;
      var area = vectorArea(candidate);
      var removed = sourceArea.subtract(area);
      var balance = sourceArea.subtract(area.add(removed));
      var outside = vectorArea(candidate.difference({
        right: source3035, maxError: projectedErrorMargin(), proj: OPERATION_PROJECTION
      }));
      var opened = treatment.distance_m === 0 ? source3035 : planar3035(candidate.buffer({
        distance: treatment.distance_m,
        maxError: projectedErrorMargin(),
        proj: OPERATION_PROJECTION
      }));
      var openingLoss = sourceArea.subtract(vectorArea(opened.intersection({
        right: source3035, maxError: projectedErrorMargin(), proj: OPERATION_PROJECTION
      }))).max(0);
      var errors = ee.List([]);
      errors = ee.List(ee.Algorithms.If(area.lte(0), errors.add('EMPTY_OR_NONPOSITIVE_CANDIDATE'), errors));
      errors = ee.List(ee.Algorithms.If(balance.abs().gt(tolerance), errors.add('VECTOR_AREA_BALANCE_FAILED'), errors));
      errors = ee.List(ee.Algorithms.If(outside.gt(tolerance), errors.add('CANDIDATE_OUTSIDE_SOURCE'), errors));
      var properties = {
        schema_version: VERSION.vector_schema,
        specification_version: VERSION.specification,
        implementation_version_or_hash: VERSION.implementation,
        run_timestamp_utc: runTimestamp,
        source_dataset_version: 'WISE_WFD_v1.9_2025-09',
        source_layer_id: '17_SurfaceWaterBody_polygon',
        source_requested_url: sourceRecord.requested_url,
        source_raw_sha256: sourceRecord.raw_sha256,
        source_canonical_sha256: sourceRecord.canonical_sha256,
        source_feature_id: ee.Number(sourceRecord.properties.OBJECTID).toInt64(),
        source_thematic_id: sourceRecord.thematic_id,
        source_reporting_year: ee.Number(sourceRecord.reporting_year).toInt64(),
        source_name_international: sourceRecord.properties.nameTextInternational,
        source_name: sourceRecord.properties.nameText,
        source_size_value: ee.Number(sourceRecord.size_value).toDouble(),
        source_size_uom: sourceRecord.size_uom,
        source_mean_depth_reported_value: ee.Number(sourceRecord.properties.meanDepth).toDouble(),
        source_mean_depth_unit_interpretation: 'provider_field_meanDepth_reported_without_unit_in_service_response',
        source_geometry_type: sourceRecord.geometry_type,
        source_ring_count: ee.Number(sourceRecord.ring_count).toInt64(),
        source_coordinate_tuple_count_including_closure:
          ee.Number(sourceRecord.coordinate_tuple_count_including_closure).toInt64(),
        source_bbox_wgs84: ee.List(sourceRecord.bbox_wgs84).map(function (v) { return ee.Number(v).toDouble(); }),
        source_geometry_valid: sourceRecord.geometry_is_valid === true,
        source_geometry_simple: sourceRecord.geometry_is_simple === true,
        erosion_id: treatment.erosion_id,
        erosion_distance_m: ee.Number(treatment.distance_m).toDouble(),
        vector_area_epsg3035_m2: area,
        retained_area_fraction: area.divide(sourceArea),
        removed_area_m2: removed,
        area_balance_residual_m2: balance,
        outside_source_area_m2: outside,
        opening_loss_area_m2: openingLoss,
        validation_errors: errors.distinct().sort()
      };
      if (index > 0) {
        properties.weaker_candidate_containment_area_m2 = vectorArea(candidate.difference({
          right: candidates[index - 1].geometry,
          maxError: projectedErrorMargin(),
          proj: OPERATION_PROJECTION
        }));
      }
      return ee.Feature(null, properties);
    }));
  }

  function overwriteAuditProvenance(feature, window, treatment, geometry) {
    feature = ee.Feature(feature);
    var warnings = ee.List(feature.get('validation_warnings')).remove(PROTOTYPE_WATER_WARNING)
      .add(AUDIT_WARNING).distinct().sort();
    return feature.set({
      specification_version: VERSION.specification,
      implementation_version_or_hash: VERSION.implementation,
      audit_window_id: window.window_id,
      audit_season: window.season,
      erosion_id: treatment.erosion_id,
      erosion_distance_m: ee.Number(treatment.distance_m).toDouble(),
      geometry_id: 'wise_wfd_v1_9_huaih049_2022_unrounded__' + treatment.geometry_suffix,
      geometry_status: 'candidate_whole_lake_boundary_sensitivity_only_not_approved',
      geometry_source_citation: SOURCE_CITATION,
      geometry_coordinate_normalization_note:
        'Verified unrounded WISE WGS84 coordinates, cross-checked against the original Hungarian EPSG:3035 CDR GML, transformed to EPSG:3035 for planar inward buffering; no coordinate rounding; 1 m maximum operation error.',
      geometry_area_m2: vectorArea(geometry),
      water_area_semantics: 'candidate_geometry_proxy_not_approved_water_mask',
      validation_warnings: warnings,
      notes: 'AUDIT-001 sensitivity diagnostic only; no boundary, erosion distance, or coverage threshold is approved.'
    });
  }

  function makeChunk(window, candidate, runTimestamp, contexts) {
    var configs = prototype.getStreamConfigurations();
    var keys = prototype.buildExpectedDateStreamKeys(window.start, window.end_exclusive, configs);
    var byId = {};
    configs.forEach(function (config) { byId[config.stream_id] = config; });
    return ee.FeatureCollection(keys.map(function (key) {
      var config = byId[key.stream_id];
      var row = prototype.summarizeDateStream(
        key.date_utc, config, candidate.geometry, contexts[key.stream_id], runTimestamp);
      return overwriteAuditProvenance(row, window, candidate.treatment, candidate.geometry);
    }));
  }

  function type7QuantileEe(sortedValues, probability) {
    sortedValues = ee.List(sortedValues);
    var n = sortedValues.length();
    var h = ee.Number(n).subtract(1).multiply(probability);
    var lower = h.floor();
    var upper = h.ceil();
    return ee.Algorithms.If(n.eq(0), null,
      ee.Number(sortedValues.get(lower)).add(
        h.subtract(lower).multiply(
          ee.Number(sortedValues.get(upper)).subtract(sortedValues.get(lower)))));
  }

  function populationSdEe(values) {
    values = ee.List(values);
    var n = values.length();
    var mean = ee.Number(ee.Algorithms.If(n.gt(0), values.reduce(ee.Reducer.mean()), 0));
    var squared = values.map(function (value) {
      return ee.Number(value).subtract(mean).pow(2);
    });
    return ee.Algorithms.If(n.eq(0), null,
      ee.Number(squared.reduce(ee.Reducer.sum())).divide(n).sqrt());
  }

  function countState(rows, state) { return rows.filter(ee.Filter.eq('row_state', state)).size(); }

  function summarizeCoverage(rows, windowId, season, start, endExclusive, expectedDates,
                             config, treatment, geometryId, runTimestamp) {
    rows = ee.FeatureCollection(rows).filter(ee.Filter.eq('stream_id', config.stream_id))
      .filter(ee.Filter.eq('erosion_id', treatment.erosion_id));
    if (windowId !== 'all_windows_2024') {
      rows = rows.filter(ee.Filter.eq('audit_window_id', windowId));
    }
    var withErrorCount = rows.map(function (feature) {
      feature = ee.Feature(feature);
      return feature.set('_audit_error_count', ee.List(feature.get('validation_errors')).length());
    });
    var eligibleRows = withErrorCount.filter(ee.Filter.eq('source_image_count', 1))
      .filter(ee.Filter.eq('_audit_error_count', 0))
      .filter(ee.Filter.gt('eligible_roi_area_m2', 0));
    var values = ee.List(eligibleRows.aggregate_array('accepted_roi_fraction')).sort();
    var n = values.length();
    var missing = ee.Number(expectedDates).subtract(n);
    var stateKnown = countState(rows, 'ACCEPTED').add(countState(rows, 'SOURCE_PRESENT_CLOUD'))
      .add(countState(rows, 'SOURCE_PRESENT_REJECTED_QA'))
      .add(countState(rows, 'SOURCE_PRESENT_NO_RETRIEVAL'));
    var errors = ee.List([]);
    errors = ee.List(ee.Algorithms.If(rows.size().neq(expectedDates), errors.add('SUMMARY_ROW_COUNT_MISMATCH'), errors));
    errors = ee.List(ee.Algorithms.If(n.gt(expectedDates), errors.add('COVERAGE_OBSERVATION_COUNT_EXCEEDS_EXPECTED'), errors));
    var props = {
      schema_version: VERSION.coverage_schema,
      specification_version: VERSION.specification,
      implementation_version_or_hash: VERSION.implementation,
      run_timestamp_utc: runTimestamp,
      summary_id: windowId + '__' + config.stream_id + '__' + treatment.erosion_id,
      window_id: windowId, season: season, window_start_utc: start,
      window_end_exclusive_utc: endExclusive, stream_id: config.stream_id,
      platform: config.platform, phase: config.phase, collection_id: config.collection_id,
      erosion_id: treatment.erosion_id,
      erosion_distance_m: ee.Number(treatment.distance_m).toDouble(),
      geometry_id: geometryId, expected_date_count: ee.Number(expectedDates).toInt64(),
      row_count: rows.size().toInt64(),
      source_image_count_sum: ee.Number(rows.aggregate_sum('source_image_count')).toInt64(),
      source_present_row_count: rows.filter(ee.Filter.eq('source_image_count', 1)).size().toInt64(),
      no_source_row_count: countState(rows, 'NO_SOURCE_IMAGE').toInt64(),
      duplicate_source_row_count: countState(rows, 'DUPLICATE_SOURCE_IMAGES').toInt64(),
      validation_error_row_count: withErrorCount.filter(ee.Filter.gt('_audit_error_count', 0)).size().toInt64(),
      state_accepted_count: countState(rows, 'ACCEPTED').toInt64(),
      state_cloud_count: countState(rows, 'SOURCE_PRESENT_CLOUD').toInt64(),
      state_rejected_count: countState(rows, 'SOURCE_PRESENT_REJECTED_QA').toInt64(),
      state_no_retrieval_count: countState(rows, 'SOURCE_PRESENT_NO_RETRIEVAL').toInt64(),
      state_other_count: rows.size().subtract(stateKnown).toInt64(),
      coverage_observation_count: n.toInt64(), coverage_missing_count: missing.toInt64(),
      marker_ge_005_count: eligibleRows.filter(ee.Filter.gte('accepted_roi_fraction', 0.05)).size().toInt64(),
      marker_ge_025_count: eligibleRows.filter(ee.Filter.gte('accepted_roi_fraction', 0.25)).size().toInt64(),
      marker_ge_050_count: eligibleRows.filter(ee.Filter.gte('accepted_roi_fraction', 0.50)).size().toInt64(),
      eligible_roi_area_m2: ee.Number(rows.first().get('eligible_roi_area_m2')).toDouble(),
      coverage_definition: 'accepted_area_m2 / eligible_roi_area_m2; values exist only for one source image, positive eligible area, and no validation error',
      quantile_method: 'Hyndman-Fan Type 7: h=(n-1)p with linear interpolation; population SD divisor n',
      physical_schema_note: 'Unavailable nullable distribution values are omitted; no sentinel values.',
      validation_errors: errors.distinct().sort()
    };
    props.coverage_mean = ee.Algorithms.If(n.eq(0), null, values.reduce(ee.Reducer.mean()));
    props.coverage_population_sd = populationSdEe(values);
    props.coverage_min = ee.Algorithms.If(n.eq(0), null, values.get(0));
    props.coverage_q05_type7 = type7QuantileEe(values, 0.05);
    props.coverage_q25_type7 = type7QuantileEe(values, 0.25);
    props.coverage_q50_type7 = type7QuantileEe(values, 0.50);
    props.coverage_max = ee.Algorithms.If(n.eq(0), null, values.get(n.subtract(1)));
    return ee.Feature(null, props);
  }

  function runAudit(sourceWgs84, sourceRecord) {
    requireEe();
    verifySourceRecord(sourceRecord);
    var runTimestamp = ee.Date(Date.now()).format("yyyy-MM-dd'T'HH:mm:ss'Z'", 'UTC');
    var candidates = createCandidateGeometries(sourceWgs84);
    var configs = prototype.getStreamConfigurations();
    candidates.forEach(function (candidate) { candidate.projection_contexts = {}; });
    configs.forEach(function (config) {
      var baseContext = prototype.resolveProjectionContext(config, candidates[0].geometry);
      candidates.forEach(function (candidate, index) {
        candidate.projection_contexts[config.stream_id] = index === 0
          ? baseContext : deriveProjectionContext(baseContext, candidate.geometry);
      });
    });
    var chunks = [];
    var chunksById = {};
    WINDOWS.forEach(function (window) {
      candidates.forEach(function (candidate) {
        var chunk = {
          chunk_id: window.window_id + '__' + candidate.treatment.erosion_id,
          window: window, treatment: candidate.treatment,
          geometry: candidate.geometry,
          rows: makeChunk(window, candidate, runTimestamp, candidate.projection_contexts)
        };
        chunks.push(chunk);
        chunksById[chunk.chunk_id] = chunk;
      });
    });
    var allRows = ee.FeatureCollection([]);
    chunks.forEach(function (chunk) { allRows = allRows.merge(chunk.rows); });
    var summaries = [];
    var summaryGroups = [];
    candidates.forEach(function (candidate) {
      var treatmentSummaries = [];
      var treatmentRows = ee.FeatureCollection([]);
      WINDOWS.forEach(function (window) {
        treatmentRows = treatmentRows.merge(
          chunksById[window.window_id + '__' + candidate.treatment.erosion_id].rows);
      });
      configs.forEach(function (config) {
        WINDOWS.forEach(function (window) {
          var windowRows = chunksById[
            window.window_id + '__' + candidate.treatment.erosion_id].rows;
          treatmentSummaries.push(summarizeCoverage(windowRows, window.window_id, window.season,
            window.start, window.end_exclusive, 14, config, candidate.treatment,
            'wise_wfd_v1_9_huaih049_2022_unrounded__' + candidate.treatment.geometry_suffix,
            runTimestamp));
        });
        treatmentSummaries.push(summarizeCoverage(treatmentRows, 'all_windows_2024',
          'all_selected_seasons',
          WINDOWS[0].start, WINDOWS[WINDOWS.length - 1].end_exclusive, 56, config,
          candidate.treatment, 'wise_wfd_v1_9_huaih049_2022_unrounded__' +
          candidate.treatment.geometry_suffix,
          runTimestamp));
      });
      summaries = summaries.concat(treatmentSummaries);
      summaryGroups.push({
        erosion_id: candidate.treatment.erosion_id,
        summaries: ee.FeatureCollection(treatmentSummaries)
      });
    });
    return {
      source_geometry_wgs84: sourceWgs84,
      candidate_geometries: candidates,
      vector_diagnostics: buildVectorDiagnostics(sourceWgs84, sourceRecord, candidates, runTimestamp),
      chunks: chunks,
      rows: allRows,
      coverage_summaries: ee.FeatureCollection(summaries),
      coverage_summary_groups: summaryGroups,
      vector_manifest: getVectorManifest(), coverage_manifest: getCoverageManifest(),
      run_timestamp_utc: runTimestamp
    };
  }

  /*
   * Authenticated Code Editor execution must not call runAudit(): that legacy
   * compatibility entry point eagerly builds all 16 chunks.  The lazy API
   * below retains only the source geometry and four metadata-only projection
   * contexts in the client,
   * then constructs one 56-row chunk when the preceding evaluation has
   * completed.  Evaluated values, not Earth Engine graphs, are accumulated by
   * Launcher B.
   */
  function createLazySession(sourceWgs84, sourceRecord) {
    requireEe();
    verifySourceRecord(sourceRecord);
    var runTimestamp = ee.Date(Date.now()).format("yyyy-MM-dd'T'HH:mm:ss'Z'", 'UTC');
    var configs = prototype.getStreamConfigurations();
    var baseProjectionContexts = {};
    configs.forEach(function (config) {
      baseProjectionContexts[config.stream_id] =
        resolveProjectionMetadataContext(config, sourceWgs84);
    });
    var descriptors = [];
    WINDOWS.forEach(function (window) {
      TREATMENTS.forEach(function (treatment) {
        descriptors.push({
          chunk_id: window.window_id + '__' + treatment.erosion_id,
          window: window,
          treatment: treatment
        });
      });
    });
    return {
      source_geometry_wgs84: sourceWgs84,
      source_record: sourceRecord,
      run_timestamp_utc: runTimestamp,
      configs: configs,
      base_projection_contexts: baseProjectionContexts,
      chunk_descriptors: descriptors
    };
  }

  function lazyWindow(windowId) {
    for (var i = 0; i < WINDOWS.length; i += 1) {
      if (WINDOWS[i].window_id === windowId) { return WINDOWS[i]; }
    }
    throw new Error('Unknown window_id: ' + windowId);
  }

  function buildLazyChunk(session, windowId, erosionId) {
    var window = lazyWindow(windowId);
    var treatment = null;
    TREATMENTS.forEach(function (entry) {
      if (entry.erosion_id === erosionId) { treatment = entry; }
    });
    if (!treatment) { throw new Error('Unknown erosion_id: ' + erosionId); }
    var candidate = createSingleCandidate(session.source_geometry_wgs84, treatment, false);
    var contexts = {};
    session.configs.forEach(function (config) {
      var baseContext = session.base_projection_contexts[config.stream_id];
      contexts[config.stream_id] = deriveProjectionContext(baseContext, candidate.geometry);
    });
    return {
      chunk_id: window.window_id + '__' + candidate.treatment.erosion_id,
      window: window,
      treatment: candidate.treatment,
      geometry: candidate.geometry,
      rows: makeChunk(window, candidate, session.run_timestamp_utc,
        contexts)
    };
  }

  function buildLazyVectorEvaluation(session, treatmentIndex) {
    if (treatmentIndex < 0 || treatmentIndex >= TREATMENTS.length) {
      throw new Error('Invalid treatment index: ' + treatmentIndex);
    }
    var source3035 = planar3035(session.source_geometry_wgs84);
    var candidate = createSingleCandidate(source3035, TREATMENTS[treatmentIndex], true);
    var sourceArea = vectorArea(source3035);
    var tolerance = sourceArea.multiply(0.000001).max(100);
    var area = vectorArea(candidate.geometry);
    var removed = sourceArea.subtract(area);
    var balance = sourceArea.subtract(area.add(removed));
    var outside = vectorArea(candidate.geometry.difference({
      right: source3035, maxError: projectedErrorMargin(), proj: OPERATION_PROJECTION
    }));
    var opened = candidate.treatment.distance_m === 0 ? source3035 :
      planar3035(candidate.geometry.buffer({
        distance: candidate.treatment.distance_m,
        maxError: projectedErrorMargin(), proj: OPERATION_PROJECTION
      }));
    var openingLoss = sourceArea.subtract(vectorArea(opened.intersection({
      right: source3035, maxError: projectedErrorMargin(), proj: OPERATION_PROJECTION
    }))).max(0);
    var errors = ee.List([]);
    errors = ee.List(ee.Algorithms.If(area.lte(0),
      errors.add('EMPTY_OR_NONPOSITIVE_CANDIDATE'), errors));
    errors = ee.List(ee.Algorithms.If(balance.abs().gt(tolerance),
      errors.add('VECTOR_AREA_BALANCE_FAILED'), errors));
    errors = ee.List(ee.Algorithms.If(outside.gt(tolerance),
      errors.add('CANDIDATE_OUTSIDE_SOURCE'), errors));
    var treatment = candidate.treatment;
    var record = session.source_record;
    var properties = {
      schema_version: VERSION.vector_schema,
      specification_version: VERSION.specification,
      implementation_version_or_hash: VERSION.implementation,
      run_timestamp_utc: session.run_timestamp_utc,
      source_dataset_version: 'WISE_WFD_v1.9_2025-09',
      source_layer_id: '17_SurfaceWaterBody_polygon',
      source_requested_url: record.requested_url,
      source_raw_sha256: record.raw_sha256,
      source_canonical_sha256: record.canonical_sha256,
      source_feature_id: ee.Number(record.properties.OBJECTID).toInt64(),
      source_thematic_id: record.thematic_id,
      source_reporting_year: ee.Number(record.reporting_year).toInt64(),
      source_name_international: record.properties.nameTextInternational,
      source_name: record.properties.nameText,
      source_size_value: ee.Number(record.size_value).toDouble(),
      source_size_uom: record.size_uom,
      source_mean_depth_reported_value: ee.Number(record.properties.meanDepth).toDouble(),
      source_mean_depth_unit_interpretation:
        'provider_field_meanDepth_reported_without_unit_in_service_response',
      source_geometry_type: record.geometry_type,
      source_ring_count: ee.Number(record.ring_count).toInt64(),
      source_coordinate_tuple_count_including_closure:
        ee.Number(record.coordinate_tuple_count_including_closure).toInt64(),
      source_bbox_wgs84: ee.List(record.bbox_wgs84).map(function (v) {
        return ee.Number(v).toDouble();
      }),
      source_geometry_valid: record.geometry_is_valid === true,
      source_geometry_simple: record.geometry_is_simple === true,
      erosion_id: treatment.erosion_id,
      erosion_distance_m: ee.Number(treatment.distance_m).toDouble(),
      vector_area_epsg3035_m2: area,
      retained_area_fraction: area.divide(sourceArea),
      removed_area_m2: removed,
      area_balance_residual_m2: balance,
      outside_source_area_m2: outside,
      opening_loss_area_m2: openingLoss,
      validation_errors: errors.distinct().sort()
    };
    if (treatmentIndex > 0) {
      var weaker = createSingleCandidate(source3035, TREATMENTS[treatmentIndex - 1], true);
      properties.weaker_candidate_containment_area_m2 = vectorArea(
        candidate.geometry.difference({
          right: weaker.geometry, maxError: projectedErrorMargin(),
          proj: OPERATION_PROJECTION
        }));
    }
    return ee.Feature(null, properties);
  }

  function buildLazyChunkEvaluation(session, descriptor) {
    var chunk = buildLazyChunk(session, descriptor.window.window_id,
      descriptor.treatment.erosion_id);
    var keyed = chunk.rows.map(function (feature) {
      feature = ee.Feature(feature);
      return feature.set('_audit_lazy_key', ee.String(feature.get('date_utc')).cat('|')
        .cat(feature.get('stream_id')).cat('|').cat(feature.get('erosion_id')))
        .set('_audit_lazy_error_count',
          ee.List(feature.get('validation_errors')).length());
    });
    var seasonalSummaries = session.configs.map(function (config) {
      return summarizeCoverage(keyed, chunk.window.window_id, chunk.window.season,
        chunk.window.start, chunk.window.end_exclusive, 14, config, chunk.treatment,
        'wise_wfd_v1_9_huaih049_2022_unrounded__' +
          chunk.treatment.geometry_suffix,
        session.run_timestamp_utc);
    });
    var coverageValues = {};
    session.configs.forEach(function (config) {
      coverageValues[config.stream_id] = keyed
        .filter(ee.Filter.eq('stream_id', config.stream_id))
        .filter(ee.Filter.eq('source_image_count', 1))
        .filter(ee.Filter.eq('_audit_lazy_error_count', 0))
        .filter(ee.Filter.gt('eligible_roi_area_m2', 0))
        .aggregate_array('accepted_roi_fraction');
    });
    var forbiddenProvenanceCount = keyed.filter(ee.Filter.or(
      ee.Filter.stringContains('geometry_id', 'szemesi'),
      ee.Filter.stringContains('geometry_id', 'station_250m'),
      ee.Filter.stringContains('geometry_id', '250m_v0'),
      ee.Filter.stringContains('geometry_source_citation', 'Blix'),
      ee.Filter.stringContains('geometry_source_citation', '10.3390'),
      ee.Filter.stringContains('geometry_coordinate_normalization_note', '46°50'),
      ee.Filter.stringContains('geometry_coordinate_normalization_note', '17.7498611'),
      ee.Filter.stringContains('geometry_coordinate_normalization_note', '46.8516944'),
      ee.Filter.listContains('validation_warnings', PROTOTYPE_WATER_WARNING)
    )).size();
    var requiredProvenanceFailures = keyed.filter(ee.Filter.or(
      ee.Filter.neq('geometry_status',
        'candidate_whole_lake_boundary_sensitivity_only_not_approved'),
      ee.Filter.neq('geometry_source_citation', SOURCE_CITATION),
      ee.Filter.neq('water_area_semantics',
        'candidate_geometry_proxy_not_approved_water_mask'),
      ee.Filter.neq('notes',
        'AUDIT-001 sensitivity diagnostic only; no boundary, erosion distance, or coverage threshold is approved.')
    )).size();
    return ee.Dictionary({
      chunk_id: chunk.chunk_id,
      row_count: keyed.size(),
      row_keys: keyed.aggregate_array('_audit_lazy_key'),
      unique_key_count: keyed.distinct(['_audit_lazy_key']).size(),
      validation_error_row_count:
        keyed.filter(ee.Filter.gt('_audit_lazy_error_count', 0)).size(),
      stream_count: keyed.aggregate_array('stream_id').distinct().size(),
      treatment_count: keyed.aggregate_array('erosion_id').distinct().size(),
      season_count: keyed.aggregate_array('audit_season').distinct().size(),
      forbidden_provenance_row_count: forbiddenProvenanceCount,
      required_provenance_failure_row_count: requiredProvenanceFailures,
      coverage_values_by_stream: ee.Dictionary(coverageValues),
      seasonal_summaries: ee.FeatureCollection(seasonalSummaries)
    });
  }

  function combineEvaluatedSeasonalSummaries(seasonalFeatures, coverageValues,
                                               treatment) {
    var byStream = {};
    seasonalFeatures.forEach(function (feature) {
      var properties = feature.properties || feature;
      var streamId = properties.stream_id;
      if (!byStream[streamId]) { byStream[streamId] = []; }
      byStream[streamId].push(properties);
    });
    return Object.keys(byStream).sort().map(function (streamId) {
      var seasons = byStream[streamId];
      var first = seasons[0];
      var values = (coverageValues[streamId] || []).slice().sort(function (a, b) {
        return a - b;
      });
      function sum(name) {
        return seasons.reduce(function (total, row) { return total + row[name]; }, 0);
      }
      var props = {
        schema_version: first.schema_version,
        specification_version: first.specification_version,
        implementation_version_or_hash: first.implementation_version_or_hash,
        run_timestamp_utc: first.run_timestamp_utc,
        summary_id: 'all_windows_2024__' + streamId + '__' + treatment.erosion_id,
        window_id: 'all_windows_2024', season: 'all_selected_seasons',
        window_start_utc: WINDOWS[0].start,
        window_end_exclusive_utc: WINDOWS[WINDOWS.length - 1].end_exclusive,
        stream_id: streamId, platform: first.platform, phase: first.phase,
        collection_id: first.collection_id, erosion_id: treatment.erosion_id,
        erosion_distance_m: treatment.distance_m, geometry_id: first.geometry_id,
        expected_date_count: 56, row_count: sum('row_count'),
        source_image_count_sum: sum('source_image_count_sum'),
        source_present_row_count: sum('source_present_row_count'),
        no_source_row_count: sum('no_source_row_count'),
        duplicate_source_row_count: sum('duplicate_source_row_count'),
        validation_error_row_count: sum('validation_error_row_count'),
        state_accepted_count: sum('state_accepted_count'),
        state_cloud_count: sum('state_cloud_count'),
        state_rejected_count: sum('state_rejected_count'),
        state_no_retrieval_count: sum('state_no_retrieval_count'),
        state_other_count: sum('state_other_count'),
        coverage_observation_count: values.length,
        coverage_missing_count: 56 - values.length,
        marker_ge_005_count: values.filter(function (x) { return x >= 0.05; }).length,
        marker_ge_025_count: values.filter(function (x) { return x >= 0.25; }).length,
        marker_ge_050_count: values.filter(function (x) { return x >= 0.50; }).length,
        eligible_roi_area_m2: first.eligible_roi_area_m2,
        coverage_definition: first.coverage_definition,
        quantile_method: first.quantile_method,
        physical_schema_note: first.physical_schema_note,
        validation_errors: []
      };
      if (props.row_count !== 56) { props.validation_errors.push('SUMMARY_ROW_COUNT_MISMATCH'); }
      if (values.length > 56) {
        props.validation_errors.push('COVERAGE_OBSERVATION_COUNT_EXCEEDS_EXPECTED');
      }
      if (values.length) {
        props.coverage_mean = values.reduce(function (a, b) { return a + b; }, 0) /
          values.length;
        props.coverage_population_sd = populationSdPure(values);
        props.coverage_min = values[0];
        props.coverage_q05_type7 = type7QuantilePure(values, 0.05);
        props.coverage_q25_type7 = type7QuantilePure(values, 0.25);
        props.coverage_q50_type7 = type7QuantilePure(values, 0.50);
        props.coverage_max = values[values.length - 1];
      }
      return {type: 'Feature', geometry: null, properties: props};
    });
  }

  return {
    VERSION: VERSION, WINDOWS: WINDOWS, TREATMENTS: TREATMENTS,
    EXPECTED_SOURCE: EXPECTED_SOURCE, EXPECTED_SOURCE_EVIDENCE: EXPECTED_SOURCE_EVIDENCE,
    getWindows: getWindows, getTreatments: getTreatments,
    getVectorManifest: getVectorManifest, getCoverageManifest: getCoverageManifest,
    verifySourceRecord: verifySourceRecord, type7QuantilePure: type7QuantilePure,
    populationSdPure: populationSdPure, createCandidateGeometries: createCandidateGeometries,
    createSingleCandidate: createSingleCandidate,
    metadataOnlyProjectionContext: metadataOnlyProjectionContext,
    resolveProjectionMetadataContext: resolveProjectionMetadataContext,
    runAudit: runAudit, createLazySession: createLazySession,
    buildLazyChunk: buildLazyChunk,
    buildLazyVectorEvaluation: buildLazyVectorEvaluation,
    buildLazyChunkEvaluation: buildLazyChunkEvaluation,
    combineEvaluatedSeasonalSummaries: combineEvaluatedSeasonalSummaries,
    _test: {type7QuantileEe: type7QuantileEe, populationSdEe: populationSdEe,
      planar3035: planar3035, operationProjection: OPERATION_PROJECTION,
      operationErrorValue: OPERATION_ERROR_M, operationErrorUnit: OPERATION_ERROR_UNIT,
      synchronousProjectionMetadataReadCount: SYNCHRONOUS_PROJECTION_METADATA_READ_COUNT}
  };
}());

if (typeof module !== 'undefined' && module.exports) {
  module.exports = WholeLakeBoundaryShorelineAudit;
}
