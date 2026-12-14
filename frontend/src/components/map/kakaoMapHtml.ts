import type { Coordinate } from '../../types/store';
import { tokens } from '../../app/ui';
import { KAKAO_MAP_LOAD_TIMEOUT_MS } from './mapConfig';
import { withAlpha } from './storeBrand';

// WebView 안에서 카카오 지도 JavaScript SDK 를 띄우는 페이지입니다.
// 앱 → 지도: window.coffeeMap.* 호출 (KakaoMapView 가 injectJavaScript 로 실행)
// 지도 → 앱: window.ReactNativeWebView.postMessage(JSON)
export const buildKakaoMapHtml = (appKey: string, center: Coordinate) => `
<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
<style>
  html, body, #map { background: ${tokens.bg}; margin: 0; padding: 0; width: 100%; height: 100%; }
  .search-pin, .gps-pin { pointer-events: none; }
  .search-pin { position: relative; padding-bottom: 9px; }
  .search-pin span {
    display: block;
    max-width: 150px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    border-radius: 14px;
    padding: 6px 12px 6px 31px;
    font: 700 13px/18px sans-serif;
    background: ${tokens.sale};
    color: ${tokens.white};
  }
  .search-pin::before {
    content: '';
    position: absolute;
    left: 12px;
    top: 9px;
    width: 8px;
    height: 8px;
    border: 1.5px solid ${tokens.white};
    background: radial-gradient(circle, ${tokens.white} 1.4px, transparent 1.6px);
    border-radius: 50% 50% 50% 0;
    transform: rotate(-45deg);
  }
  .search-pin::after {
    content: '';
    position: absolute;
    left: calc(50% - 4px);
    bottom: -4px;
    width: 6px;
    height: 6px;
    border-radius: 50%;
    border: 1px solid ${tokens.white};
    background: ${tokens.sale};
  }
  .gps-pin {
    width: 16px;
    height: 16px;
    border: 3px solid ${tokens.white};
    border-radius: 50%;
    background: ${tokens.explore.myLocation};
    box-shadow: 0 2px 6px ${withAlpha(tokens.ink, 0.2)};
  }
  /* 지도 가격 핀(02): 흰 핀 · 최저는 가격판 색과 '최저' 꼬리표 · 고른 핀은 검정 */
  .price-marker {
    position: relative;
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 5px 7px 5px 6px;
    border-radius: 12px;
    border: 0;
    background: ${tokens.white};
    color: ${tokens.ink};
    font: 800 19px/20px 'Barlow Condensed', 'Roboto Condensed', sans-serif-condensed, sans-serif;
    font-variant-numeric: tabular-nums;
    box-shadow: 0 4px 12px ${withAlpha(tokens.ink, 0.16)};
    white-space: nowrap;
    -webkit-tap-highlight-color: transparent;
  }
  .price-marker::after {
    content: '';
    position: absolute;
    left: calc(50% - 6px);
    bottom: -5px;
    width: 12px;
    height: 12px;
    border-bottom-right-radius: 3px;
    transform: rotate(45deg);
    background: inherit;
  }
  .price-marker.lowest { background: ${tokens.board}; color: ${tokens.deal}; }
  .price-marker.selected { background: ${tokens.ink}; color: ${tokens.white}; }
  .price-marker.lowest.selected { color: ${tokens.deal}; }
  .price-marker.lowest::before {
    content: '최저';
    position: absolute;
    top: -14px;
    left: 50%;
    transform: translateX(-50%);
    padding: 2px 6px;
    border-radius: 6px;
    background: ${tokens.deal};
    color: ${tokens.ink};
    font: 800 11px/16px sans-serif;
    letter-spacing: -0.18px;
  }
  .marker-title {
    width: 20px;
    height: 20px;
    border-radius: 6px;
    display: grid;
    place-items: center;
    background: ${tokens.v2.logos[0]};
    color: ${tokens.white};
    font: 800 8px/20px sans-serif;
    letter-spacing: -0.18px;
  }
</style>
</head>
<body>
<div id="map"></div>
<script>
(function () {
  var settled = false;
  function post(message) {
    window.ReactNativeWebView.postMessage(JSON.stringify(message));
  }
  function fail(reason) {
    if (settled) return;
    settled = true;
    clearTimeout(timeout);
    post({ type: 'error', reason: reason });
  }
  var timeout = setTimeout(function () {
    fail('sdk-timeout');
  }, ${KAKAO_MAP_LOAD_TIMEOUT_MS});

  var sdk = document.createElement('script');
  sdk.src = ${JSON.stringify(
    `https://dapi.kakao.com/v2/maps/sdk.js?appkey=${encodeURIComponent(
      appKey,
    )}&autoload=false&libraries=services`,
  )};
  sdk.onerror = function () { fail('sdk-load'); };
  sdk.onload = function () {
    if (settled) return;
    if (!window.kakao || !kakao.maps || typeof kakao.maps.load !== 'function') {
      fail('sdk-load');
      return;
    }

  try {
  kakao.maps.load(function () {
    if (settled) return;
    try {
    var map = new kakao.maps.Map(document.getElementById('map'), {
      center: new kakao.maps.LatLng(${center.latitude}, ${center.longitude}),
      level: 4,
    });
    var overlays = {};
    var selectedId = null;
    var browseNearby = false;
    var browseSequence = 0;
    var searchSequence = 0;
    var browseTimer = null;
    var pinOverlay = null;
    var gpsDot = null;
    var places = kakao.maps.services && kakao.maps.services.Places ? new kakao.maps.services.Places() : null;

    function validCoordinate(value) {
      return value && typeof value.latitude === 'number' && typeof value.longitude === 'number' &&
        isFinite(value.latitude) && isFinite(value.longitude) && Math.abs(value.latitude) <= 90 && Math.abs(value.longitude) <= 180;
    }
    function normalizePlace(value) {
      var result = {
        id: String(value.id || ''), name: value.place_name,
        address: value.road_address_name || value.address_name || '',
        latitude: Number(value.y), longitude: Number(value.x)
      };
      if (!result.id || typeof result.name !== 'string' || !validCoordinate(result)) return null;
      if (value.distance !== undefined && value.distance !== '' && isFinite(Number(value.distance))) result.distance = Number(value.distance);
      if (value.phone) result.phone = value.phone;
      if (value.place_url) result.placeUrl = value.place_url;
      return result;
    }
    // 카카오 지도는 레벨이 클수록 축소된다. 광역 지도에서는 위치 점을 숨긴다.
    function sizeLocation() {
      if (!gpsDot) return;
      var level = map.getLevel();
      var scale = Math.min(1, Math.pow(0.70, level - 4));
      gpsDot.style.transform = 'scale(' + scale + ')';
      gpsDot.style.visibility = level >= 10 ? 'hidden' : 'visible';
    }
    function setPin(pin) {
      if (pinOverlay) pinOverlay.setMap(null);
      pinOverlay = null;
      gpsDot = null;
      if (!validCoordinate(pin)) return;
      var el = document.createElement('div');
      el.className = pin.name ? 'search-pin' : 'gps-pin';
      if (pin.name) {
        var label = document.createElement('span');
        label.textContent = pin.name;
        el.appendChild(label);
      } else {
        gpsDot = el;
        sizeLocation();
      }
      pinOverlay = new kakao.maps.CustomOverlay({
        map: map,
        position: new kakao.maps.LatLng(pin.latitude, pin.longitude),
        content: el, xAnchor: 0.5, yAnchor: pin.name ? 1 : 0.5,
        zIndex: 4, clickable: false
      });
    }
    function discoverNearby() {
      if (!browseNearby) return;
      if (!places) { post({ type: 'placesError', message: '지도 장소 검색을 사용할 수 없습니다. 카카오맵 설정을 확인해 주세요.' }); return; }
      var request = ++browseSequence;
      places.categorySearch('CE7', function (data, status) {
        if (request !== browseSequence) return;
        if (status === kakao.maps.services.Status.OK) {
          post({ type: 'places', places: data.map(normalizePlace).filter(function (item) { return item !== null; }) });
        } else if (status === kakao.maps.services.Status.ZERO_RESULT) {
          post({ type: 'places', places: [] });
        } else {
          post({ type: 'placesError', message: '주변 카페를 조회하지 못했습니다. 카카오맵 사용 설정과 인터넷 연결을 확인해 주세요.' });
        }
      }, { location: map.getCenter(), radius: 1000, sort: kakao.maps.services.SortBy.DISTANCE });
    }

    function applySelection() {
      Object.keys(overlays).forEach(function (id) {
        var selected = String(selectedId) === id;
        overlays[id].getContent().classList.toggle('selected', selected);
        overlays[id].setZIndex(selected ? 3 : overlays[id].getContent().classList.contains('lowest') ? 2 : 1);
      });
    }

    window.coffeeMap = {
      setPin: setPin,
      setMarkers: function (markers) {
        Object.keys(overlays).forEach(function (id) {
          overlays[id].setMap(null);
        });
        overlays = {};
        markers.forEach(function (marker) {
          if (!validCoordinate(marker)) return;
          var el = document.createElement('button');
          el.type = 'button';
          el.className = 'price-marker' + (marker.lowest ? ' lowest' : '');
          el.setAttribute('aria-label', [marker.title, marker.label].filter(Boolean).join(' '));
          if (marker.title || marker.initial) {
            var title = document.createElement('span');
            title.className = 'marker-title';
            title.textContent = marker.initial || marker.title.trim().charAt(0);
            if (marker.color) title.style.background = marker.color;
            el.appendChild(title);
          }
          var label = document.createElement('span');
          label.textContent = marker.label;
          el.appendChild(label);
          el.addEventListener('click', function () {
            post({ type: 'markerPress', id: marker.id });
          });
          overlays[marker.id] = new kakao.maps.CustomOverlay({
            map: map,
            position: new kakao.maps.LatLng(marker.latitude, marker.longitude),
            content: el,
            yAnchor: 1,
            clickable: true,
          });
        });
        applySelection();
      },
      select: function (id) {
        selectedId = id;
        applySelection();
      },
      setBrowseNearby: function (enabled) {
        browseNearby = !!enabled;
        discoverNearby();
      },
      setCenter: function (coordinate) {
        if (!validCoordinate(coordinate)) return;
        ++searchSequence;
        ++browseSequence;
        map.setCenter(new kakao.maps.LatLng(coordinate.latitude, coordinate.longitude));
        discoverNearby();
      },
      search: function (query, commandId) {
        if (!places || typeof query !== 'string' || !query.trim()) {
          post({ type: 'searchError', commandId: commandId, message: '검색할 장소를 입력해 주세요.' });
          return;
        }
        ++browseSequence;
        var request = ++searchSequence;
        places.keywordSearch(query.trim(), function (data, status) {
          if (request !== searchSequence) return;
          var result = status === kakao.maps.services.Status.OK && data.length ? normalizePlace(data[0]) : null;
          if (!result) {
            post({ type: 'searchError', commandId: commandId, message: status === kakao.maps.services.Status.ZERO_RESULT ? '검색한 장소를 찾지 못했습니다. 역이나 동네 이름을 확인해 주세요.' : '장소를 검색하지 못했어요. 연결을 확인한 뒤 다시 시도해 주세요.' });
            return;
          }
          map.setCenter(new kakao.maps.LatLng(result.latitude, result.longitude));
          post({ type: 'placeSearch', commandId: commandId, place: result });
          discoverNearby();
        });
      },
    };

    kakao.maps.event.addListener(map, 'click', function () {
      post({ type: 'mapPress' });
    });
    kakao.maps.event.addListener(map, 'zoom_changed', sizeLocation);
    kakao.maps.event.addListener(map, 'idle', function () {
      var c = map.getCenter();
      post({ type: 'idle', latitude: c.getLat(), longitude: c.getLng() });
      clearTimeout(browseTimer);
      browseTimer = setTimeout(discoverNearby, 350);
    });

    settled = true;
    clearTimeout(timeout);
    post({ type: 'ready' });
    } catch (_) { fail('map-create'); }
  });
  } catch (_) { fail('sdk-load'); }
  };
  document.head.appendChild(sdk);
})();
</script>
</body>
</html>
`;
