import React from 'react';
import Svg, { Defs, LinearGradient, Pattern, Rect, Stop } from 'react-native-svg';
import {
  ActivityIndicator,
  Animated,
  Easing,
  Image,
  KeyboardAvoidingView,
  Platform,
  useAnimatedValue,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { Pressable, useReducedMotion } from '../components/common/Pressable';
import { useDelayedBusy } from '../components/common/useDelayedBusy';
import { native } from './native';
import { ScreenInsets, useScreenInsets } from '../components/common/ScreenInsets';
import { KeyboardScrollOffset, KeyboardScrollView } from '../components/common/KeyboardScrollView';
import { KeyboardTextInput as TextInput } from '../components/common/KeyboardTextInput';
import { useKeyboardVisible } from '../components/common/useKeyboardVisible';
import { House, Map, MessageCircle, Sparkles, User } from 'lucide-react-native';

const palette = {
  sand: '#F5F2EC',
  green: '#0F5A43',
  ink: '#15120F',
  muted: '#857B72',
  line: '#E5DED3',
  surfaceTint: '#EFEAE2',
  greenLight: '#E5F1EA',
  textSecondary: '#4E463F',
  textFaint: '#B8AFA5',
  amberInk: '#8A5800',
};
export const tokens = {
  ...palette,
  bg: palette.sand,
  text: palette.ink,
  border: palette.line,
  card: palette.surfaceTint,
  white: '#FFFFFF',
  brown: '#8B5E3C',
  brownLight: '#E9D8C4',
  background: palette.sand,
  surface: '#FFFFFF',
  primary: palette.green,
  textMuted: palette.muted,
  red: '#9B2A1C',
  kakao: '#FEE500',
  kakaoInk: '#1A1600',
  font: 'Pretendard',
  fontMedium: 'Pretendard-Medium',
  fontSemibold: 'Pretendard-SemiBold',
  fontExtrabold: 'Pretendard-ExtraBold',
  fontNumbers: 'BarlowCondensed-Bold',
  fontNumbersStrong: 'BarlowCondensed-ExtraBold',
  fontNumbersSemibold: 'BarlowCondensed-SemiBold',
  // 가격판과 점주 센터
  board: '#0A2C21',
  boardDark: '#1B1714',
  boardDigit: '#1E3D32',
  inkSoft: '#34302B',
  deal: '#FFB21E',
  dealSoft: '#FFF1D2',
  sale: '#DF3F2C',
  saleSoft: '#FBE9E7',
  errorInk: '#9B2A1C',
  errorBg: '#FCE8E4',
  errorTint: '#FFFBFA',
  chartMint: '#CBE3D6',
  chartRed: '#FF6B57',
  greenBright: '#177151',
  coachDark: '#06140F',
  scrim: 'rgba(10,8,6,0.6)',
  onDarkMuted: 'rgba(255,255,255,0.62)',
  onDarkFaint: 'rgba(255,255,255,0.4)',
  onDarkLine: 'rgba(255,255,255,0.1)',
  onDarkFill: 'rgba(255,255,255,0.08)',
  onDarkStrong: 'rgba(255,255,255,0.72)',
  onDarkCard: 'rgba(255,255,255,0.16)',
  // 시작하기·점주 로그인 (01 · 14-0-1)
  onDarkBody: 'rgba(255,255,255,0.68)',
  onDarkHint: 'rgba(255,255,255,0.5)',
  onDarkPanel: 'rgba(255,255,255,0.06)',
  v2: {
    muted: palette.muted,
    faint: palette.textFaint,
    label: palette.textSecondary,
    stroke: palette.line,
    canvas: palette.sand,
    greenTint: palette.greenLight,
    pale: palette.surfaceTint,
    map: '#E9E5DC',
    warm: palette.amberInk,
    success: '#177151',
    logos: ['#6B4E36', '#3F5C6F', '#34302B', '#36507E', '#7A6448'],
    communityAvatars: ['#C08A5B', '#8B9B6E', '#7E8FB0', '#9C7FB0'],
    communityCafe: '#A05F3C',
    onBoardSubtle: 'rgba(255,255,255,0.65)',
    whiteAlpha: 'rgba(255,255,255,0.12)',
  },
  // 영수증 찍기·인식 결과·쿠폰함·구매 캘린더 (07·08·09·10·22)
  reward: {
    camera: '#3A332C',
    cameraEdge: '#0D0B09',
    onCamera: 'rgba(255,255,255,0.14)',
    cameraHint: 'rgba(0,0,0,0.5)',
    stampEmpty: 'rgba(255,255,255,0.3)',
    paper: '#FBFAF6',
    paperInk: '#2A2622',
    paperMuted: '#7A736B',
    paperRule: '#BBBBBB',
    noteInk: '#6B4500',
    overDays: '#FF8A78',
    perforation: 'rgba(255,255,255,0.35)',
    sheetScrim: 'rgba(10,8,6,0.52)',
  },
  // 홈 타임딜 팝업·AI 추천 (15-A·05·06·21-8)
  recommend: {
    highlight: 'rgba(255,178,30,0.14)',
    highlightLine: 'rgba(255,178,30,0.5)',
    reasonInk: '#0D3B2D',
    onDarkClose: 'rgba(255,255,255,0.14)',
    dialogScrim: 'rgba(10,8,6,0.52)',
  },
  // 점주 센터·메뉴판 등록과 갱신·주문 접수 (13·14·14-1~14-8·20)
  owner: {
    noticeInk: '#0D3B2D',
    warnFill: '#FFF7E6',
    warnLine: '#E89400',
    requestInk: '#6B4500',
    camera: '#3A332C',
    cameraEdge: '#0D0B09',
    onCamera: 'rgba(255,255,255,0.14)',
    cameraHint: 'rgba(0,0,0,0.5)',
    cameraTip: 'rgba(255,255,255,0.55)',
    boardFill: '#2B2723',
    boardFrame: '#4A3F35',
    boardInk: '#F3EEE6',
    illustTop: '#E9E1D4',
    illustBottom: '#D8CCB9',
    shadow: '#000000',
  },
  // 주문서·결제 대기·결제 실패·주문 완료·주문에서 마신 양 기록 (16~19·21-6·21-7)
  order: {
    storeMark: '#A05F3C',
    noticeInk: '#0D3B2D',
  },
  // 오늘 카페인·마신 음료 기록·카페인 코치 (21-1~21-5·22-3~22-6)
  caffeine: {
    dealTint: 'rgba(255,178,30,0.15)',
    micHalo: 'rgba(255,178,30,0.2)',
    wave: '#E89400',
    lockGlow: '#1E5A45',
    noticeInk: '#0D3B2D',
    shadow: '#000000',
    // 큰 숫자 둘레의 은은한 빛, 리포트 막대, 잠금화면 알림 버튼, 스위치 손잡이 그림자
    dealGlow: 'rgba(255,178,30,0.35)',
    whiteGlow: 'rgba(255,255,255,0.2)',
    bar: 'rgba(255,255,255,0.32)',
    lockButton: 'rgba(255,255,255,0.9)',
    lockButtonQuiet: 'rgba(255,255,255,0.18)',
    knobShadow: 'rgba(0,0,0,0.25)',
  },
  // 지도·카페 상세·메뉴 가격 비교 (02·02-C·02-D·02-F·03·03-1·03-2·03-B·04)
  explore: {
    myLocation: '#2F6FDB',
    logoPaik: '#8C6A26',
    reviewAvatar: '#B79D7C',
    sheetScrim: 'rgba(10,8,6,0.52)',
  },
  radius: { chip: 999, control: 16, tile: 18, card: 20, board: 22 },
  space: { xs: 4, sm: 8, compact: 10, md: 12, card: 16, board: 18, page: 20, wide: 24 },
  size: { header: 56, action: 56, tabBar: 62, tabPillWidth: 56, tabPillHeight: 32, tabIcon: 22 },
};
export const formatMoney = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isFinite(value)
    ? `${Math.round(value).toLocaleString('ko-KR')}원`
    : '가격 미등록';
export const formatDate = (
  value: string,
  options?: Intl.DateTimeFormatOptions,
) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleDateString(
        'ko-KR',
        options ?? { month: 'long', day: 'numeric' },
      );
};

type Navigation = {
  navigate: (...args: any[]) => void;
  goBack: () => void;
  canGoBack?: () => boolean;
  isFocused?: () => boolean;
  addListener?: (event: 'focus' | 'blur', listener: () => void) => () => void;
  popTo?: (...args: any[]) => void;
  getState?: () => { index?: number; routes: ReadonlyArray<{ name: string; params?: object }> };
};
export type TabName = '홈' | '지도' | 'AI 추천' | '휴게소' | '내 기록';

const TABS = [
  { name: '홈' as const, Icon: House },
  { name: '지도' as const, Icon: Map },
  { name: 'AI 추천' as const, Icon: Sparkles },
  { name: '휴게소' as const, Icon: MessageCircle },
  { name: '내 기록' as const, Icon: User },
];

interface BottomTabBarProps {
  activeTab: TabName | undefined;
  onTabPress?: (tab: TabName) => void;
}

export function BottomTabBar({
  activeTab,
  onTabPress,
}: BottomTabBarProps) {
  return (
    <View style={bottomNavigationStyles.container}>
      {TABS.map(tab => {
        const isActive = activeTab === tab.name;
        const Icon = tab.Icon;

        return (
          <Pressable
            key={tab.name}
            style={bottomNavigationStyles.tab}
            onPress={() => {
              if (!onTabPress) return;
              native.tabFeedback?.();
              onTabPress(tab.name);
            }}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            accessibilityLabel={tab.name}
          >
            <View style={[bottomNavigationStyles.pill, isActive && bottomNavigationStyles.activePill]}>
              <Icon
                size={tokens.size.tabIcon}
                strokeWidth={isActive ? 2.4 : 1.8}
                color={isActive ? tokens.deal : tokens.textFaint}
              />
            </View>

            <Text
              style={[
                bottomNavigationStyles.label,
                isActive && bottomNavigationStyles.activeLabel,
              ]}
            >
              {tab.name}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export type AppTab = 'home' | 'map' | 'recommend' | 'community' | 'record';
const bottomNavigationStyles = StyleSheet.create({
  container: {
    height: tokens.size.tabBar,
    paddingHorizontal: tokens.space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: tokens.surface,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: tokens.line,
  },
  tab: { flex: 1, alignItems: 'center', gap: 2 },
  pill: {
    width: tokens.size.tabPillWidth,
    height: tokens.size.tabPillHeight,
    borderRadius: tokens.radius.control,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activePill: { backgroundColor: tokens.board },
  label: { fontFamily: tokens.fontSemibold, fontSize: 11.5, color: tokens.textFaint },
  activeLabel: { fontFamily: tokens.fontExtrabold, color: tokens.ink },
});
const tabLabels: Record<AppTab, TabName> = {
  home: '홈', map: '지도', recommend: 'AI 추천', community: '휴게소', record: '내 기록',
};
const tabRoutes: Record<TabName, string> = {
  홈: 'Home', 지도: 'Map', 'AI 추천': 'Recommend', 휴게소: 'Community', '내 기록': 'Calendar',
};
const tabScreens = new Set([...Object.values(tabRoutes), 'Recommendation', 'RecommendationResult', 'Events']);
export const isTabRoute = (name: string) => tabScreens.has(name);

export function TabBar({ navigation, active }: { navigation: Navigation; active?: AppTab }) {
  return <BottomTabBar activeTab={active ? tabLabels[active] : undefined}
    onTabPress={label => {
      const state = navigation.getState?.();
      const current = state?.routes[state.index ?? state.routes.length - 1];
      const target = tabRoutes[label];
      if (current?.name === target && !current.params) return;
      // 상세에서 누른 탭은 루트로 돌아가고, 같은 탭을 여러 개 쌓지 않는다.
      const existing = state?.routes.some(route => route.name === target);
      if (label === '지도' && navigation.popTo && (!state || existing)) {
        navigation.popTo('Map');
      } else if (label === '홈') {
        navigation.navigate('Home', undefined, { pop: true });
      } else if (label === '내 기록') {
        navigation.navigate('Calendar', undefined, { pop: true });
      } else {
        if (existing) navigation.navigate(target, undefined, { pop: true });
        else navigation.navigate(target);
      }
    }} />;
}
export function HeaderMain({ navigation }: { navigation: Navigation }) {
  return (
    <View style={styles.mainHeader}>
      <View style={styles.brand}>
        <Image
          source={require('../assets/figma/common/brand-coffee.png')}
          style={styles.brandIcon}
        />
        <Text style={styles.brandLabel}>커피 주유소</Text>
      </View>
      <View style={styles.mainActions}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="지역 검색"
          hitSlop={10}
          onPress={() => navigation.navigate('PlaceSearch')}
        >
          <Image
            source={require('../assets/figma/common/search.png')}
            style={styles.actionIcon}
          />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="알림"
          hitSlop={10}
          onPress={() => navigation.navigate('Notification')}
        >
          <Image
            source={require('../assets/figma/common/bell.png')}
            style={styles.actionIcon}
          />
        </Pressable>
      </View>
    </View>
  );
}
// 탭의 머리와 본문만 움직이고, 하단 바와 시스템 여백은 같은 자리에 둔다.
const tabOffset = 10;
function TabContent({ navigation, children }: React.PropsWithChildren<{ navigation: Navigation }>) {
  const reduced = useReducedMotion();
  const offset = useAnimatedValue(reduced ? 0 : tabOffset);
  const active = React.useRef(false);
  const replay = React.useRef(true);
  React.useLayoutEffect(() => {
    const enter = () => {
      if (active.current) return;
      active.current = true;
      if (reduced || !replay.current) {
        offset.setValue(0);
        return;
      }
      offset.setValue(tabOffset);
      Animated.timing(offset, {
        toValue: 0, duration: 185, easing: Easing.out(Easing.cubic),
        useNativeDriver: true, isInteraction: false,
      }).start();
    };
    const leave = () => {
      active.current = false;
      const state = navigation.getState?.();
      const next = state?.routes[state.index ?? state.routes.length - 1]?.name;
      // 상세를 닫을 때는 뒤에 보이는 지도까지 다시 움직이지 않는다.
      replay.current = !next || isTabRoute(next);
      offset.setValue(0);
    };
    if (reduced) offset.setValue(0);
    if (navigation.isFocused?.() !== false) enter();
    const focus = navigation.addListener?.('focus', enter);
    const blur = navigation.addListener?.('blur', leave);
    return () => {
      focus?.();
      blur?.();
      offset.stopAnimation();
    };
  }, [navigation, offset, reduced]);

  return (
    <View style={styles.tabViewport}>
      <Animated.View testID="tab-content" style={[styles.flex, { transform: [{ translateY: offset }] }]}>
        {children}
      </Animated.View>
    </View>
  );
}

export function Screen({
  title,
  navigation,
  children,
  tab,
  scroll = true,
  scrollProps,
  avoidKeyboard = true,
  hideFooterOnKeyboard = false,
  header = true,
  headerTone,
  headerRight,
  footer,
  floating,
  contentStyle,
  surface,
}: {
  title?: string;
  navigation: Navigation;
  children: React.ReactNode;
  tab?: AppTab;
  scroll?: boolean;
  scrollProps?: Pick<React.ComponentPropsWithRef<typeof ScrollView>,
    'ref' | 'onLayout' | 'onContentSizeChange' | 'onScrollBeginDrag'>;
  avoidKeyboard?: boolean;
  hideFooterOnKeyboard?: boolean;
  header?: boolean;
  headerTone?: 'dark';
  headerRight?: React.ReactNode;
  footer?: React.ReactNode;
  // 본문 위에 떠 있는 요소(예: 플로팅 버튼). 하단 탭 바로 위 영역에 배치됩니다.
  floating?: React.ReactNode;
  contentStyle?: StyleProp<ViewStyle>;
  // 디자인 바탕이 흰색인 화면(카페 상세·모임 상세)은 상태 표시줄과 아래 안전 영역까지 흰색으로 칠한다.
  // 'dark'는 카메라 화면처럼 본문까지 검은 화면이다. 머리만 검은 화면은 아래 안전 영역을 본문 바탕색으로 둔다.
  surface?: 'white' | 'dark';
}) {
  const keyboardOpen = useKeyboardVisible(navigation, avoidKeyboard);
  const [footerHeight, setFooterHeight] = React.useState(0);
  const visibleFooter = !(hideFooterOnKeyboard && keyboardOpen) && footer;
  const white = surface === 'white' && headerTone !== 'dark';
  // 아래 안전 영역(제스처 바 자리)은 바로 위에 닿는 면과 같은 색으로 칠한다.
  const bottomArea = tab
    ? styles.tabBottomArea
    : surface === 'dark'
      ? styles.darkScreen
      : white
        ? styles.whiteScreen
        : styles.screenBackground;
  const body = (
    <KeyboardScrollOffset.Provider value={(visibleFooter ? footerHeight : 0) + tokens.space.sm}>
      {header ? (
        title !== undefined ? (
          <View style={[styles.header, headerTone === 'dark' && styles.darkHeader]}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="이전 화면"
              hitSlop={12}
              onPress={() =>
                navigation.canGoBack?.()
                  ? navigation.goBack()
                  : navigation.navigate('Home')
              }
              style={styles.back}
            >
              <Image
                source={require('../assets/figma/common/back.png')}
                style={[styles.tabIcon, headerTone === 'dark' && styles.darkIcon]}
              />
            </Pressable>
            <Text numberOfLines={1} style={[styles.title, headerTone === 'dark' && styles.darkTitle]}>
              {title}
            </Text>
            {headerRight ?? <View style={styles.headerSpacer} />}
          </View>
        ) : (
          <HeaderMain navigation={navigation} />
        )
      ) : null}
      <View style={[styles.flex, styles.screenBackground, white && styles.whiteScreen]}>
        {scroll ? (
          <KeyboardScrollView
            {...scrollProps}
            navigation={navigation}
            keyboardOffset={(visibleFooter ? footerHeight : 0) + tokens.space.sm}
            style={styles.flex}
            contentContainerStyle={[styles.content, contentStyle]}
            keyboardShouldPersistTaps="handled"
          >
            {children}
          </KeyboardScrollView>
        ) : (
          <View style={[styles.flex, styles.content, contentStyle]}>
            {children}
          </View>
        )}
        {floating}
      </View>
      {visibleFooter && <View onLayout={event => setFooterHeight(event.nativeEvent.layout.height)}>{visibleFooter}</View>}
    </KeyboardScrollOffset.Provider>
  );
  const screen = (
    <ScreenInsets
      style={[styles.screen, headerTone === 'dark' && styles.darkScreen, white && styles.whiteScreen]}
      edges={['top', 'left', 'right']}
    >
      {/* 머리가 검은 화면은 상태 표시줄 글씨를 흰색으로 둔다. 화면마다 두어 뒤로 가면 원래 색으로 돌아간다. */}
      <StatusBar barStyle={headerTone === 'dark' ? 'light-content' : 'dark-content'} />
      {tab ? <TabContent navigation={navigation}>{body}</TabContent> : body}
      {tab && !keyboardOpen ? <TabBar navigation={navigation} active={tab} /> : null}
      {!keyboardOpen && <ScreenInsets edges={['bottom']} style={bottomArea} />}
    </ScreenInsets>
  );
  // 키보드가 열리면 바닥 안전 여백 대신 입력 영역이 키보드 위에 바로 닿는다.
  return avoidKeyboard ? (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      {screen}
    </KeyboardAvoidingView>
  ) : screen;
}
// 바닥 시트(Modal)는 화면 맨 아래까지 그려져 제스처 바·내비게이션 바와 겹친다.
// 시트 내용 맨 끝에서도 앱 최상단이 측정한 여백을 사용한다.
export function SheetBottomInset() {
  const height = useScreenInsets().bottom;
  return <View style={{ height }} />;
}
export function Card({
  children,
  style,
  testID,
  accessibilityLabel,
}: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  testID?: string;
  accessibilityLabel?: string;
}) {
  return (
    <View testID={testID} accessibilityLabel={accessibilityLabel} style={[styles.card, style]}>
      {children}
    </View>
  );
}
export function Button({
  label,
  onPress,
  variant = 'primary',
  disabled,
  loading,
  style,
  textStyle,
  testID,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void | Promise<void>;
  variant?: 'primary' | 'outline' | 'kakao' | 'quiet' | 'soft';
  disabled?: boolean;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
  textStyle?: StyleProp<TextStyle>;
  testID?: string;
  accessibilityLabel?: string;
}) {
  const showProgress = useDelayedBusy(!!loading);
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{
        disabled: !!disabled || !!loading,
        busy: !!loading,
      }}
      disabled={disabled || loading}
      onPress={onPress}
      style={[
        styles.button,
        variant === 'outline' && styles.outline,
        variant === 'kakao' && styles.kakao,
        variant === 'quiet' && styles.quiet,
        variant === 'soft' && styles.soft,
        (loading ? showProgress : disabled) && styles.dim,
        style,
      ]}
    >
      <Text
        style={[
          styles.buttonLabel,
          variant !== 'primary' && styles.darkButtonLabel,
          (variant === 'outline' || variant === 'soft') && { color: tokens.green },
          textStyle,
          showProgress && styles.hiddenLabel,
        ]}
      >
        {label}
      </Text>
      {showProgress && (
        <ActivityIndicator
          style={StyleSheet.absoluteFill}
          color={variant === 'primary' ? tokens.white : tokens.green}
        />
      )}
    </Pressable>
  );
}
export function Chip({
  label,
  selected,
  disabled = false,
  onPress,
  style,
  testID,
}: {
  label: string;
  selected?: boolean;
  disabled?: boolean;
  onPress: () => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ selected: !!selected, disabled }}
      disabled={disabled}
      onPress={disabled ? undefined : onPress}
      style={[styles.chip, selected && styles.selectedChip, style]}
    >
      <Text style={[styles.chipLabel, selected && styles.selectedChipLabel]}>
        {label}
      </Text>
    </Pressable>
  );
}
export function Field({
  label,
  style,
  ...props
}: TextInputProps & { label: string }) {
  return (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        placeholderTextColor={tokens.muted}
        style={[styles.input, style]}
        {...props}
      />
    </View>
  );
}
export function Empty({
  message,
  onRetry,
}: {
  message: string;
  onRetry?: () => void;
}) {
  return (
    <View style={styles.empty}>
      <Text accessibilityLiveRegion="polite" style={styles.emptyText}>
        {message}
      </Text>
      {onRetry ? (
        <Button label="다시 시도" variant="outline" onPress={onRetry} />
      ) : null}
    </View>
  );
}
export function Notice({ children }: { children: React.ReactNode }) {
  return (
    <View style={styles.notice}>
      <Text style={styles.noticeText}>{children}</Text>
    </View>
  );
}
export function Board({ children, style, accessibilityLabel }: {
  children: React.ReactNode;
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}) {
  return (
    <View accessibilityLabel={accessibilityLabel} style={[styles.board, style]}>
      <View pointerEvents="none" style={StyleSheet.absoluteFill}>
        <Svg width="100%" height="100%">
          <Defs>
            {/* 디자인 가격판: 위에서 40%까지 흰 6% 광택 + 5px 점무늬 */}
            <LinearGradient id="board-gloss" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={tokens.white} stopOpacity={0.06} />
              <Stop offset="0.4" stopColor={tokens.white} stopOpacity={0} />
            </LinearGradient>
            <Pattern id="board-dots" width={5} height={5} patternUnits="userSpaceOnUse">
              <Rect width={1} height={1} fill={tokens.onDarkFill} />
            </Pattern>
          </Defs>
          <Rect width="100%" height="100%" fill="url(#board-gloss)" />
          <Rect width="100%" height="100%" fill="url(#board-dots)" />
        </Svg>
      </View>
      {children}
    </View>
  );
}
export function BoardDigits({ value, compact, unit = '원' }: {
  value: number;
  compact?: boolean;
  unit?: string;
}) {
  return (
    <View style={styles.digitRow} accessible accessibilityLabel={value.toLocaleString('ko-KR') + unit}>
      {Array.from(value.toLocaleString('ko-KR')).map((digit, index) => (
        <Text
          key={index}
          style={[
            styles.boardDigit,
            compact && styles.boardDigitCompact,
            digit === ',' && styles.boardComma,
          ]}
        >{digit}</Text>
      ))}
      <Text style={styles.boardUnit}>{unit}</Text>
    </View>
  );
}
export const styles = StyleSheet.create({
  flex: { flex: 1 },
  tabViewport: { flex: 1, overflow: 'hidden' },
  screen: { flex: 1, backgroundColor: tokens.bg },
  screenBackground: { backgroundColor: tokens.bg },
  darkScreen: { backgroundColor: tokens.ink },
  whiteScreen: { backgroundColor: tokens.white },
  tabBottomArea: { backgroundColor: tokens.surface },
  darkHeader: { backgroundColor: tokens.ink },
  darkIcon: { tintColor: tokens.white },
  darkTitle: { color: tokens.white },
  header: {
    height: tokens.size.header,
    paddingHorizontal: tokens.space.card,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  back: { width: 24, justifyContent: 'center', alignItems: 'center' },
  backLabel: { fontSize: 36, lineHeight: 40, color: tokens.text },
  title: {
    flex: 1,
    fontFamily: tokens.font,
    fontSize: 17,
    fontWeight: '700',
    color: tokens.text,
    textAlign: 'center',
  },
  headerSpacer: { width: 24 },
  mainHeader: {
    height: 56,
    paddingHorizontal: 20,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  brand: { flexDirection: 'row', gap: 8, alignItems: 'center' },
  brandIcon: { width: 24, height: 24 },
  brandLabel: {
    fontFamily: tokens.font,
    fontSize: 18,
    fontWeight: '700',
    color: tokens.text,
  },
  mainActions: { flexDirection: 'row', gap: 16 },
  actionIcon: { width: 22, height: 22 },
  content: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 8,
    paddingBottom: 24,
    gap: 14,
  },
  card: {
    backgroundColor: tokens.white,
    borderWidth: 1,
    borderColor: tokens.border,
    borderRadius: tokens.radius.card,
    padding: 16,
    gap: 12,
  },
  button: {
    minHeight: tokens.size.action,
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: tokens.radius.control,
    backgroundColor: tokens.green,
    alignItems: 'center',
    justifyContent: 'center',
  },
  outline: {
    backgroundColor: tokens.white,
    borderWidth: 1,
    borderColor: tokens.green,
  },
  kakao: { backgroundColor: tokens.kakao },
  quiet: { backgroundColor: 'transparent' },
  soft: { backgroundColor: tokens.greenLight },
  dim: { opacity: 0.5 },
  hiddenLabel: { opacity: 0 },
  buttonLabel: {
    fontFamily: tokens.font,
    color: tokens.white,
    fontWeight: '700',
    fontSize: 17,
  },
  darkButtonLabel: { color: tokens.text },
  chip: {
    borderWidth: 1,
    borderColor: tokens.border,
    backgroundColor: tokens.white,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 7,
    minHeight: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  selectedChip: { borderColor: tokens.green, backgroundColor: tokens.green },
  chipLabel: {
    fontFamily: tokens.font,
    color: tokens.text,
    fontSize: 13,
    lineHeight: 18.2,
  },
  selectedChipLabel: { color: tokens.white, fontWeight: '700' },
  field: { gap: 6 },
  fieldLabel: {
    fontFamily: tokens.font,
    fontSize: 13,
    fontWeight: '600',
    color: tokens.muted,
  },
  input: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: tokens.border,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: tokens.white,
    color: tokens.text,
    fontFamily: tokens.font,
    fontSize: 14,
  },
  empty: {
    padding: 20,
    gap: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyText: {
    fontFamily: tokens.font,
    fontSize: 14,
    lineHeight: 22,
    textAlign: 'center',
    color: tokens.muted,
  },
  notice: { padding: 14, borderRadius: 14, backgroundColor: tokens.greenLight },
  noticeText: {
    fontFamily: tokens.font,
    color: tokens.green,
    fontSize: 12,
    lineHeight: 19,
  },
  tabIcon: { width: 24, height: 24 },
  board: {
    padding: tokens.space.board,
    borderRadius: tokens.radius.board,
    backgroundColor: tokens.board,
    overflow: 'hidden',
    gap: tokens.space.md,
  },
  digitRow: { flexDirection: 'row', alignItems: 'flex-end', gap: 3 },
  boardDigit: {
    width: 36,
    height: 58,
    borderRadius: 6,
    backgroundColor: tokens.boardDigit,
    fontFamily: tokens.fontNumbersStrong,
    fontSize: 51,
    color: tokens.deal,
    includeFontPadding: false,
    textAlign: 'center',
  },
  boardDigitCompact: { width: 31, height: 50, fontSize: 44 },
  boardComma: { width: 12, backgroundColor: 'transparent', marginBottom: 2 },
  boardUnit: {
    marginLeft: 3, marginBottom: 4, color: tokens.deal,
    fontFamily: tokens.font, fontWeight: '700', fontSize: 16,
  },
});
export function V2Price({ amount, size = 28, color = tokens.ink, textTestID }: {
  amount: number | null | undefined;
  size?: number;
  color?: string;
  textTestID?: string;
}) {
  const known = typeof amount === 'number' && Number.isFinite(amount);
  return (
    <Text
      testID={textTestID}
      style={[v2Styles.digits, { fontSize: known ? size : size / 2, color }]}
      numberOfLines={1}
      adjustsFontSizeToFit
    >
      {textTestID ? formatMoney(amount) : known ? (
        <>
          {Math.round(amount).toLocaleString('ko-KR')}
          <Text style={[v2Styles.unit, { color, fontSize: size / 2 }]}>원</Text>
        </>
      ) : '–'}
    </Text>
  );
}

type V2PriceSummary = { min: number | null; average: number | null; max: number | null };
export function V2PriceBoard({ summary, compact, children, averageTestID }: {
  summary: V2PriceSummary;
  compact?: boolean;
  children?: React.ReactNode;
  averageTestID?: string;
}) {
  const values = [
    { label: '최저', amount: summary.min, color: tokens.deal },
    { label: '평균', amount: summary.average, color: tokens.white },
    { label: '최고', amount: summary.max, color: tokens.white },
  ];
  return (
    <View style={v2Styles.board}>
      <View style={v2Styles.boardStats}>
        {values.map(({ label, amount, color }, index) => (
          <View key={label} style={[v2Styles.boardCell, index > 0 && v2Styles.boardCellDivider]}>
            <Text style={v2Styles.boardLabel}>{label}</Text>
            <V2Price amount={amount} size={compact ? 28 : 36} color={color} textTestID={index === 1 ? averageTestID : undefined} />
          </View>
        ))}
      </View>
      {children}
    </View>
  );
}

export function V2Segment<T extends string>({ items, value, onChange, dark = false }: {
  items: ReadonlyArray<{ value: T; label: string; disabled?: boolean }>;
  value: T | null | undefined;
  onChange: (value: T) => void;
  dark?: boolean;
}) {
  return (
    <View style={[v2Styles.segment, dark && v2Styles.segmentCompact]}>
      {items.map(item => (
        <Pressable
          key={item.value}
          accessibilityRole="button"
          accessibilityLabel={item.label}
          accessibilityState={{ selected: item.value === value, disabled: item.disabled }}
          disabled={item.disabled}
          onPress={() => onChange(item.value)}
          style={[
            v2Styles.segmentItem,
            dark && v2Styles.segmentItemCompact,
            item.value === value && (dark ? v2Styles.segmentActiveDark : v2Styles.segmentActive),
          ]}
        >
          <Text numberOfLines={1} style={[
            v2Styles.segmentText,
            item.value === value && v2Styles.segmentTextActive,
            dark && item.value === value && v2Styles.segmentTextActiveDark,
            item.disabled && v2Styles.segmentTextDisabled,
          ]}>{item.label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

export function V2StoreLogo({ name, size = 40 }: { name: string; size?: number }) {
  const brand = name.trim().charAt(0);
  const brands = ['컴', '더', '메', '이', '스'];
  const index = brands.indexOf(brand);
  return (
    <View style={[v2Styles.storeLogo, {
      width: size,
      height: size,
      backgroundColor: tokens.v2.logos[index < 0 ? 0 : index],
    }]}>
      <Text style={[v2Styles.storeLogoText, { fontSize: size * 0.4 }]}>{brand === '더' ? '벤' : brand}</Text>
    </View>
  );
}

export function V2PriceRow({
  name, meta, badge, price, rank, average, lowest, onPress, expanded, testID, accessibilityLabel,
}: {
  name: string;
  meta: string;
  badge?: string;
  price: number | null;
  rank?: number;
  average?: number | null;
  lowest?: boolean;
  onPress: () => void;
  expanded?: boolean;
  testID?: string;
  accessibilityLabel: string;
}) {
  const delta = average != null && price != null ? price - average : null;
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ expanded }}
      onPress={onPress}
      style={v2Styles.priceRow}
    >
      {rank != null && <Text style={[v2Styles.rank, lowest && v2Styles.rankLowest]}>{rank}</Text>}
      <V2StoreLogo name={name} />
      <View style={v2Styles.priceInfo}>
        <Text numberOfLines={1} style={v2Styles.storeName}>{name}</Text>
        <Text numberOfLines={2} style={v2Styles.storeMeta}>{meta}</Text>
        {badge && <Text style={v2Styles.storeBadge}>{badge}</Text>}
      </View>
      <View style={v2Styles.priceRight}>
        {price === null
          ? <Text style={v2Styles.storeMeta}>가격 미등록</Text>
          : <V2Price amount={price} color={lowest ? tokens.green : tokens.ink} />}
        {delta != null && (
          <Text style={[v2Styles.priceDelta, { color: delta > 0 ? tokens.sale : tokens.v2.success }]}>
            {delta === 0 ? '평균과 같아요' : '평균보다 ' + (delta < 0 ? '−' : '+') + Math.abs(delta).toLocaleString('ko-KR')}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

const v2Styles = StyleSheet.create({
  digits: { fontFamily: tokens.fontNumbersStrong, letterSpacing: 0.2, includeFontPadding: false },
  unit: { fontFamily: tokens.font, fontWeight: '700', letterSpacing: 0 },
  board: { borderRadius: 18, paddingVertical: 12, paddingHorizontal: 12, backgroundColor: tokens.board, gap: 14 },
  boardStats: { flexDirection: 'row' },
  boardCell: { flex: 1, paddingHorizontal: 4, gap: 5 },
  boardCellDivider: { borderLeftWidth: 1, borderLeftColor: tokens.v2.whiteAlpha, paddingLeft: 11 },
  boardLabel: { fontFamily: tokens.font, fontSize: 13, fontWeight: '600', color: tokens.onDarkMuted },
  segment: { flexDirection: 'row', gap: 4, borderRadius: 14, padding: 4, backgroundColor: tokens.v2.pale },
  segmentCompact: { borderRadius: 24, backgroundColor: tokens.white },
  segmentItem: { flex: 1, minHeight: 38, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 6 },
  segmentItemCompact: { flex: 0, minHeight: 30, paddingHorizontal: 10, borderRadius: 18 },
  segmentActive: { backgroundColor: tokens.white },
  segmentActiveDark: { backgroundColor: tokens.ink },
  segmentText: { fontFamily: tokens.font, fontSize: 15, fontWeight: '700', color: tokens.v2.muted },
  segmentTextActive: { color: tokens.ink },
  segmentTextActiveDark: { color: tokens.white },
  segmentTextDisabled: { opacity: 0.45 },
  storeLogo: { borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  // Android는 Pretendard에 굵기 800을 주면 Bold 파일을 쓰므로 ExtraBold 글꼴을 직접 고른다.
  storeLogoText: { fontFamily: tokens.fontExtrabold, color: tokens.white },
  priceRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 68, paddingVertical: 8, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: tokens.v2.stroke },
  rank: { minWidth: 22, fontFamily: tokens.fontNumbersStrong, color: tokens.v2.faint, fontSize: 22, textAlign: 'center' },
  rankLowest: { color: tokens.green },
  priceInfo: { flex: 1, gap: 2 },
  storeName: { fontFamily: tokens.font, color: tokens.ink, fontWeight: '700', fontSize: 16 },
  storeMeta: { fontFamily: tokens.font, color: tokens.v2.muted, fontSize: 13 },
  storeBadge: { fontFamily: tokens.font, color: tokens.green, fontWeight: '700', fontSize: 11 },
  priceRight: { alignItems: 'flex-end', flexShrink: 1, gap: 1 },
  priceDelta: { fontFamily: tokens.font, fontWeight: '700', fontSize: 12.5 },
});
