import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Pressable } from '../common/Pressable';
import { WebView, WebViewMessageEvent } from 'react-native-webview';
import type { Coordinate } from '../../types/store';
import { useKakaoSettingsStore } from '../../store/kakaoSettingsStore';
import { colors } from '../../utils/theme';
import { buildKakaoMapHtml } from './kakaoMapHtml';
import { KAKAO_MAP_BASE_URL, KAKAO_MAP_LOAD_TIMEOUT_MS } from './mapConfig';
import type { MapCommand, MapPin } from '../../screens/map/exploreSession';

export interface MapMarker extends Coordinate {
  id: number | string;
  label: string;
  title?: string;
  // 핀 왼쪽 로고 글자와 색(storeBrand). 없으면 title 첫 글자와 기본 색을 씁니다.
  initial?: string;
  color?: string;
  lowest?: boolean;
}

export interface KakaoPlace extends Coordinate {
  id: string;
  name: string;
  address: string;
  distance?: number;
  phone?: string;
  placeUrl?: string;
}

const coordinateIsValid = (value: Record<string, unknown>) =>
  typeof value.latitude === 'number' &&
  typeof value.longitude === 'number' &&
  Number.isFinite(value.latitude) &&
  Number.isFinite(value.longitude) &&
  Math.abs(value.latitude) <= 90 &&
  Math.abs(value.longitude) <= 180;

function readPlace(value: unknown): KakaoPlace | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const place = value as Record<string, unknown>;
  if (
    typeof place.id !== 'string' ||
    !place.id ||
    typeof place.name !== 'string' ||
    typeof place.address !== 'string' ||
    !coordinateIsValid(place)
  )
    return null;
  return {
    id: place.id,
    name: place.name,
    address: place.address,
    latitude: place.latitude as number,
    longitude: place.longitude as number,
    ...(typeof place.distance === 'number' &&
    Number.isFinite(place.distance) &&
    place.distance >= 0
      ? { distance: place.distance }
      : {}),
    ...(typeof place.phone === 'string' ? { phone: place.phone } : {}),
    ...(typeof place.placeUrl === 'string' ? { placeUrl: place.placeUrl } : {}),
  };
}

type MapFailure = 'sdk-load' | 'sdk-timeout' | 'map-create' | 'network';

const failureMessages: Record<MapFailure, string> = {
  'sdk-load': '지도 서비스에 연결하지 못했습니다',
  'sdk-timeout': '지도 응답 시간이 초과되었습니다',
  'map-create': '지도를 표시하지 못했습니다',
  network: '인터넷 연결을 확인해 주세요',
};

interface Props {
  initialCenter: Coordinate;
  focused?: boolean;
  showListHint?: boolean;
  noticeInsets?: { top: number; bottom: number };
  markers: MapMarker[];
  selectedId: number | string | null;
  onMarkerPress: (id: number | string) => void;
  onMapPress: () => void;
  // 지도 이동·확대가 끝났을 때의 중심 좌표
  onCenterChange: (center: Coordinate) => void;
  command?: MapCommand | null;
  pin?: MapPin | null;
  browseNearby?: boolean;
  onPlaces?: (places: KakaoPlace[]) => void;
  onSearchResult?: (place: KakaoPlace, commandId: number) => void;
  onSearchError?: (message: string, commandId: number) => void;
  onPlacesError?: (message: string) => void;
}

export default function KakaoMapView(props: Props) {
  const appKey = useKakaoSettingsStore(state => state.settings.kakaoMapJsKey);
  const [attempt, setAttempt] = useState(0);
  return (
    <MapDocument
      key={`${appKey}:${attempt}`}
      {...props}
      appKey={appKey}
      onRetry={() => setAttempt(previous => previous + 1)}
    />
  );
}

function MapDocument({
  initialCenter,
  focused = true,
  noticeInsets,
  showListHint = false,
  markers,
  selectedId,
  onMarkerPress,
  onMapPress,
  onCenterChange,
  appKey,
  onRetry,
  command,
  pin,
  browseNearby,
  onPlaces,
  onSearchResult,
  onSearchError,
  onPlacesError,
}: Props & { appKey: string; onRetry: () => void }) {
  const webViewRef = useRef<WebView<{}>>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>(
    'loading',
  );
  const statusRef = useRef(status);
  const [started, setStarted] = useState(focused);
  useEffect(() => {
    if (focused) setStarted(true);
  }, [focused]);
  const [failure, setFailure] = useState<MapFailure>('sdk-load');
  const fail = (reason: MapFailure) => {
    if (statusRef.current === 'error') return;
    statusRef.current = 'error';
    setFailure(reason);
    setStatus('error');
  };

  // 처음 중심 좌표로 한 번만 만듭니다. (다시 만들면 지도가 새로고침됨)
  const source = useMemo(
    () => ({
      html: buildKakaoMapHtml(appKey, initialCenter),
      // JavaScript 키에 등록한 도메인과 일치해야 합니다.
      baseUrl: KAKAO_MAP_BASE_URL,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    if (!focused || !appKey || status !== 'loading') return;
    const timeout = setTimeout(() => {
      if (statusRef.current === 'loading') {
        statusRef.current = 'error';
        setFailure('sdk-timeout');
        setStatus('error');
      }
    }, KAKAO_MAP_LOAD_TIMEOUT_MS);
    return () => clearTimeout(timeout);
  }, [appKey, focused, status]);

  const markerData = useMemo(() => JSON.stringify(markers), [markers]);
  useEffect(() => {
    if (status === 'ready') {
      webViewRef.current?.injectJavaScript(
        `window.coffeeMap.setMarkers(${markerData}); true;`,
      );
    }
  }, [status, markerData]);

  useEffect(() => {
    if (status === 'ready') {
      webViewRef.current?.injectJavaScript(
        `window.coffeeMap.select(${JSON.stringify(selectedId)}); true;`,
      );
    }
  }, [status, selectedId]);

  useEffect(() => {
    if (status === 'ready')
      webViewRef.current?.injectJavaScript(
        `window.coffeeMap.setBrowseNearby(${browseNearby === true}); true;`,
      );
  }, [status, browseNearby]);

  // 화면 좌표를 매 프레임 주고받지 않고 지도 SDK가 위경도에 고정된 핀을 직접 이동한다.
  useEffect(() => {
    if (status !== 'ready') return;
    webViewRef.current?.injectJavaScript(
      `window.coffeeMap.setPin(${JSON.stringify(pin ?? null)}); true;`,
    );
  }, [status, pin]);

  useEffect(() => {
    if (status !== 'ready' || !command) return;
    const script =
      command.type === 'search'
        ? `window.coffeeMap.search(${JSON.stringify(command.query)}, ${command.id}); true;`
        : `window.coffeeMap.setCenter(${JSON.stringify(command.coordinate)}); true;`;
    webViewRef.current?.injectJavaScript(script);
  }, [status, command]);

  const handleMessage = (event: WebViewMessageEvent) => {
    if (statusRef.current === 'error') return;
    let message: Record<string, unknown>;
    try {
      const value = JSON.parse(event.nativeEvent.data);
      if (!value || typeof value !== 'object' || Array.isArray(value)) return;
      message = value;
    } catch {
      return;
    }
    switch (message.type) {
      case 'ready':
        statusRef.current = 'ready';
        setStatus('ready');
        break;
      case 'error':
        fail(
          message.reason === 'sdk-timeout' || message.reason === 'map-create'
            ? message.reason
            : 'sdk-load',
        );
        break;
      case 'markerPress':
        if (
          statusRef.current === 'ready' &&
          ((typeof message.id === 'number' &&
            Number.isSafeInteger(message.id)) ||
            (typeof message.id === 'string' && message.id.length > 0))
        ) {
          onMarkerPress(message.id);
        }
        break;
      case 'mapPress':
        if (statusRef.current === 'ready') onMapPress();
        break;
      case 'idle':
        if (
          statusRef.current !== 'ready' ||
          typeof message.latitude !== 'number' ||
          typeof message.longitude !== 'number' ||
          !Number.isFinite(message.latitude) ||
          !Number.isFinite(message.longitude) ||
          Math.abs(message.latitude) > 90 ||
          Math.abs(message.longitude) > 180
        )
          return;
        onCenterChange({
          latitude: message.latitude,
          longitude: message.longitude,
        });
        break;
      case 'places':
        if (statusRef.current === 'ready' && Array.isArray(message.places)) {
          onPlaces?.(
            message.places
              .map(readPlace)
              .filter((place): place is KakaoPlace => place !== null),
          );
        }
        break;
      case 'placeSearch': {
        const place = readPlace(message.place);
        if (statusRef.current === 'ready' && place && typeof message.commandId === 'number') {
          onSearchResult?.(place, message.commandId);
        }
        break;
      }
      case 'searchError':
        if (statusRef.current === 'ready' && typeof message.message === 'string' && typeof message.commandId === 'number') {
          onSearchError?.(message.message, message.commandId);
        }
        break;
      case 'placesError':
        if (typeof message.message === 'string')
          onPlacesError?.(message.message);
        break;
    }
  };

  // 점주 센터 아래에 미리 열린 지도는 화면에 보일 때 WebView를 시작합니다.
  if (!focused && !started) return <View style={styles.map} />;

  if (!appKey || status === 'error') {
    return (
      <ScrollView
        testID="map-fallback"
        style={[styles.fallbackViewport, noticeInsets]}
        contentContainerStyle={styles.fallback}
        accessibilityLiveRegion="polite"
      >
        <Text style={styles.fallbackTitle}>
          {appKey ? failureMessages[failure] : '지도를 불러오지 못했습니다'}
        </Text>
        {appKey ? (
          <Pressable
            testID="map-retry"
            accessibilityRole="button"
            accessibilityLabel="지도 다시 불러오기"
            onPress={onRetry}
            style={styles.retry}
          >
            <Text style={styles.retryLabel}>다시 시도</Text>
          </Pressable>
        ) : (
          showListHint && <Text style={styles.fallbackText}>아래 매장 목록을 확인해 주세요.</Text>
        )}
      </ScrollView>
    );
  }

  return (
    <View style={styles.map}>
      <WebView
        ref={webViewRef}
        style={styles.map}
        originWhitelist={['*']}
        source={source}
        onMessage={handleMessage}
        onError={() => fail('network')}
        onHttpError={() => fail('sdk-load')}
        onRenderProcessGone={() => fail('map-create')}
        mixedContentMode="never"
        overScrollMode="never"
      />
      {status === 'loading' ? (
        <View
          testID="map-loading"
          style={[styles.loading, noticeInsets]}
          pointerEvents="none"
          accessibilityLiveRegion="polite"
        >
          <ActivityIndicator color={colors.primary} />
          <Text style={styles.fallbackText}>지도를 불러오는 중입니다.</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  map: {
    flex: 1,
    backgroundColor: colors.background,
    overflow: 'hidden',
  },
  fallbackViewport: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: colors.background,
  },
  fallback: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 2,
  },
  fallbackTitle: {
    textAlign: 'center',
    fontSize: 16,
    fontWeight: '700',
    color: colors.text,
  },
  fallbackText: {
    marginTop: 8,
    fontSize: 14,
    lineHeight: 20,
    textAlign: 'center',
    color: colors.textMuted,
  },
  loading: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  retry: {
    paddingHorizontal: 22,
    minHeight: 44,
    justifyContent: 'center',
  },
  retryLabel: { color: colors.primary, fontSize: 15, fontWeight: '600' },
});
