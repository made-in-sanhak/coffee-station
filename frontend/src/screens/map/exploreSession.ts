import { create } from 'zustand';
import type { Cafe, Coordinate } from '../../app/domain';
import { resolveApiBaseUrl } from '../../config/buildEnvironment';
import { useConfigStore } from '../../store/configStore';

export type MapPin = Coordinate & { name?: string };

export type MapCommand =
  | { id: number; type: 'search'; query: string }
  | {
      id: number;
      type: 'center';
      coordinate: Coordinate;
      currentLocation?: boolean;
    };

// 위치 권한이 없거나 위치를 확인할 수 없을 때의 탐색 기준점입니다. 현위치 핀으로 쓰지 않습니다.
export const DEFAULT_MAP_CENTER: Coordinate = {
  latitude: 37.6119,
  longitude: 126.8341,
};

interface ExploreSession {
  center: Coordinate;
  cafes: Cafe[];
  placeName: string;
  pin: MapPin | null;
  command: MapCommand | null;
  updateCenter: (center: Coordinate) => void;
  setCafes: (cafes: Cafe[]) => void;
  finishSearch: (id: number, place?: Coordinate & { name: string }) => boolean;
  search: (query: string) => void;
  recenter: (center: Coordinate, currentLocation?: boolean) => void;
}

// 구조적 타입의 Coordinate에도 카카오 장소의 주소·전화번호나 기기 위치의 정확도가 남을 수 있다.
// 여러 화면에서 중심 좌표를 API 요청에 펼치므로 저장 시점에 허용한 두 값만 복사한다.
const coordinates = ({ latitude, longitude }: Coordinate): Coordinate => ({ latitude, longitude });

let sequence = 0;
// 지도 탐색 상태만 메모리에 둡니다. 이동 경로와 검색 이력은 저장하지 않습니다.
export const useExploreSession = create<ExploreSession>((set, get) => ({
  center: DEFAULT_MAP_CENTER,
  cafes: [],
  placeName: '',
  pin: null,
  command: null,
  updateCenter: center => {
    // 검색 핀의 위치와 사용자가 옮긴 지도 중심은 다르다. 원래 영역에 돌아오면 장소명도 복원한다.
    const { pin } = get();
    const nearPin = pin && Math.hypot(center.latitude - pin.latitude,
      (center.longitude - pin.longitude) * Math.cos(center.latitude * Math.PI / 180)) < 0.001;
    set({ center: coordinates(center), placeName: nearPin ? pin.name ?? '' : '', command: null });
  },
  setCafes: cafes => set({ cafes }),
  finishSearch: (id, place) => {
    const { command } = get();
    if (command?.type !== 'search' || command.id !== id) return false;
    if (place) {
      const center = coordinates(place);
      set({ center, placeName: place.name, pin: { ...center, name: place.name }, command: null });
    } else {
      set({ command: null });
    }
    return true;
  },
  search: query =>
    set({ command: { id: ++sequence, type: 'search', query: query.trim() } }),
  recenter: (point, currentLocation = false) => {
    const coordinate = coordinates(point);
    set({
      center: coordinate,
      pin: currentLocation ? coordinate : null,
      placeName: '',
      command: { id: ++sequence, type: 'center', coordinate, currentLocation },
    });
  },
}));

if (__DEV__) {
  useConfigStore.subscribe(({ backendUrl }, previous) => {
    if (resolveApiBaseUrl(true, backendUrl) !== resolveApiBaseUrl(true, previous.backendUrl)) {
      // 가격 비교에 이전 서버에서 받은 지도 카페 목록을 넘기지 않습니다.
      useExploreSession.getState().setCafes([]);
    }
  });
}
