import React from 'react';
import {
  Animated,
  Easing,
  Image,
  useAnimatedValue,
  type LayoutRectangle,
  StyleSheet,
  Text as NativeText,
  View,
  type TextProps,
} from 'react-native';
import { Pressable, useReducedMotion } from '../../components/common/Pressable';
import { tokens } from '../../app/ui';
import CommunityIcon from './CommunityIcon';

export function SocialText({ style, ...props }: TextProps) {
  return <NativeText {...props} style={[{ fontFamily: tokens.font }, style]} />;
}
const Text = SocialText;

const images = {
  mic: [require('../../assets/figma/social/recommend-mic.png'), 20],
  coffee: [require('../../assets/figma/social/recommend-coffee.png'), 22],
  sparkles: [require('../../assets/figma/social/recommend-sparkles.png'), 16],
  navigation: [
    require('../../assets/figma/social/recommend-navigation.png'),
    16,
  ],
  shield: [require('../../assets/figma/social/shield.png'), 14],
  pin: [require('../../assets/figma/social/review-pin.png'), 14],
  star: [require('../../assets/figma/social/review-star.png'), 12],
  starEmpty: [require('../../assets/figma/social/review-star-partial.png'), 12],
  reviewCoffee: [require('../../assets/figma/social/review-coffee.png'), 20],
  heart: [require('../../assets/figma/social/review-heart.png'), 16],
  comment: [require('../../assets/figma/social/review-comment.png'), 16],
  reviewsActive: [require('../../assets/figma/social/reviews-active.png'), 16],
  reviewsInactive: [
    require('../../assets/figma/social/reviews-inactive.png'),
    16,
  ],
  groupsActive: [require('../../assets/figma/social/groups-active.png'), 16],
  groupsInactive: [
    require('../../assets/figma/social/groups-inactive.png'),
    16,
  ],
  news: [require('../../assets/figma/social/review-news.png'), 22],
  chevron: [require('../../assets/figma/social/review-chevron.png'), 18],
  reviewPlus: [require('../../assets/figma/social/review-plus.png'), 26],
  groupPin: [require('../../assets/figma/social/group-pin.png'), 16],
  down: [require('../../assets/figma/social/group-chevron-down.png'), 14],
  clock: [require('../../assets/figma/social/group-clock.png'), 13],
  groupPlus: [require('../../assets/figma/social/group-plus.png'), 18],
  detailClock: [require('../../assets/figma/social/detail-clock.png'), 16],
  detailCoffee: [require('../../assets/figma/social/detail-coffee.png'), 16],
  detailPlus: [require('../../assets/figma/social/detail-plus.png'), 16],
  detailChevron: [require('../../assets/figma/social/detail-chevron.png'), 14],
  detailHeart: [require('../../assets/figma/social/detail-heart.png'), 22],
} as const;

export function SocialIcon({ name }: { name: keyof typeof images }) {
  const [source, size] = images[name];
  return (
    <Image
      source={source}
      style={{ width: size, height: size }}
      accessibilityIgnoresInvertColors
    />
  );
}

export function Badge({
  label,
  neutral = false,
}: {
  label: string;
  neutral?: boolean;
}) {
  return (
    <View style={[styles.badge, neutral && styles.neutralBadge]}>
      <Text style={[styles.badgeText, neutral && styles.neutralText]}>
        {label}
      </Text>
    </View>
  );
}

export function Avatar({
  name,
  green = false,
  size = 36,
}: {
  name: string;
  green?: boolean;
  size?: number;
}) {
  return (
    <View
      style={[
        styles.avatar,
        { width: size, height: size, borderRadius: size / 2 },
        green && styles.greenAvatar,
      ]}
    >
      <Text
        style={[
          styles.avatarText,
          { fontSize: size * 0.42 },
          green && styles.greenText,
        ]}
      >
        {name.slice(0, 1) || '커'}
      </Text>
    </View>
  );
}

export function PageTitle({
  title,
  subtitle,
}: {
  title: string;
  subtitle: string;
}) {
  return (
    <View style={styles.pageTitle}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.subtitle}>{subtitle}</Text>
    </View>
  );
}

// 화면 폭 전체에 깔리는 1px 선 위에, 고른 탭만 글자 폭만큼 3px 밑줄을 긋는다.
export function CommunitySegment({
  active,
  onChange,
}: {
  active: 'reviews' | 'meetups';
  onChange: (tab: 'reviews' | 'meetups') => void;
}) {
  const reduced = useReducedMotion();
  const progress = useAnimatedValue(active === 'reviews' ? 0 : 1);
  const [bounds, setBounds] = React.useState<Partial<Record<typeof active, LayoutRectangle>>>({});
  const { reviews, meetups } = bounds;
  const measured = reviews && meetups && reviews.width > 0 && meetups.width > 0;
  React.useEffect(() => {
    const toValue = active === 'reviews' ? 0 : 1;
    if (reduced || !measured) {
      progress.setValue(toValue);
      return;
    }
    const slide = Animated.timing(progress, {
      toValue, duration: 130, easing: Easing.out(Easing.cubic),
      useNativeDriver: true, isInteraction: false,
    });
    slide.start();
    return () => slide.stop();
  }, [active, measured, progress, reduced]);

  return (
    <View style={styles.segment}>
      <View pointerEvents="none" style={styles.segmentLine} />
      {measured && (
        <Animated.View
          testID="community-underline"
          pointerEvents="none"
          style={[styles.underline, {
            width: reviews.width,
            transform: [
              { translateX: progress.interpolate({
                inputRange: [0, 1],
                outputRange: [reviews.x, meetups.x + (meetups.width - reviews.width) / 2],
              }) },
              { scaleX: progress.interpolate({
                inputRange: [0, 1], outputRange: [1, meetups.width / reviews.width],
              }) },
            ],
          }]}
        />
      )}
      {(['reviews', 'meetups'] as const).map(tab => (
        <Pressable
          key={tab}
          accessibilityRole="tab"
          accessibilityState={{ selected: active === tab }}
          accessibilityLabel={tab === 'reviews' ? '이야기' : '모임'}
          hitSlop={{ left: 9, right: 9 }}
          onPress={() => onChange(tab)}
          onLayout={({ nativeEvent: { layout } }) => setBounds(previous => {
            const old = previous[tab];
            return old?.x === layout.x && old.width === layout.width
              ? previous : { ...previous, [tab]: layout };
          })}
          style={[styles.segmentItem, !measured && active === tab && styles.segmentActive]}
        >
          <Text
            style={[
              styles.segmentText,
              active === tab && styles.segmentActiveText,
            ]}
          >
            {tab === 'reviews' ? '이야기' : '모임'}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

// 같은 사람은 이야기·모임·모임 상세 어디서나 같은 색으로 보이게 닉네임으로 색을 고른다.
// 시안의 라떼러버(갈색)·카공족(올리브)·브런치러버(파랑)·커피투어(보라)와 맞도록 두 칸 돌려 시작한다.
export function communityAvatarColor(name: string) {
  const colors = tokens.v2.communityAvatars;
  let hash = 0;
  for (const char of name.trim())
    hash = (hash * 31 + (char.codePointAt(0) ?? 0)) % 2 ** 32;
  return colors[(Math.floor(hash / 2 ** 24) + 2) % colors.length];
}

export function CommunityAvatar({
  name,
  size,
}: {
  name: string;
  size: number;
}) {
  return (
    <View
      style={[
        styles.communityAvatar,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
          backgroundColor: communityAvatarColor(name),
        },
      ]}
    >
      <Text
        style={[
          styles.communityAvatarLabel,
          { fontSize: Math.round(size * 0.42) },
        ]}
      >
        {name.trim().charAt(0) || '커'}
      </Text>
    </View>
  );
}

export function CommunityBadge({
  label,
  tone = 'positive',
  roomy = false,
  icon,
}: {
  label: string;
  tone?: 'positive' | 'neutral' | 'urgent' | 'outline';
  roomy?: boolean;
  icon?: 'receipt' | 'circle-check';
}) {
  const color =
    tone === 'positive'
      ? tokens.green
      : tone === 'urgent'
      ? tokens.sale
      : tokens.textSecondary;
  return (
    <View
      style={[
        styles.communityBadge,
        tone === 'positive' && styles.communityPositive,
        tone === 'neutral' && styles.neutralBadge,
        tone === 'urgent' && styles.communityUrgent,
        tone === 'outline' && styles.communityOutline,
        roomy && styles.communityBadgeRoomy,
        // 테두리 1px도 안쪽 여백에 넣어 글자 위치를 시안과 같게 둔다.
        tone === 'outline' && {
          paddingHorizontal: (roomy ? 9 : 7) - outlineWidth,
        },
      ]}
    >
      {icon && <CommunityIcon name={icon} color={color} size={16} />}
      <Text
        style={[
          styles.communityBadgeLabel,
          { color },
          roomy && styles.communityBadgeLarge,
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

// 휴게소 분류 칩: 고른 칩은 먹색, 나머지는 흰 바탕에 1.5px 테두리(시안 12·12-B).
export function CommunityChip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <Text style={[styles.chipLabel, selected && styles.chipLabelSelected]}>
        {label}
      </Text>
    </Pressable>
  );
}

export function CommunityCafeLogo({
  name,
  compact = false,
}: {
  name: string;
  compact?: boolean;
}) {
  const label =
    name
      .trim()
      .replace(/^카페\s+/, '')
      .charAt(0) || '커';
  const color = label === '메' ? tokens.inkSoft : tokens.v2.communityCafe;
  return (
    <View
      style={[
        styles.communityLogo,
        compact && styles.communityLogoSmall,
        { backgroundColor: color },
      ]}
    >
      <Text
        style={[
          styles.communityLogoLabel,
          compact && styles.communityLogoLabelSmall,
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

const outlineWidth = 1;

export const socialStyles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  title: {
    color: tokens.text,
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 20,
  },
  body: { color: tokens.text, fontSize: 13, lineHeight: 20 },
  muted: { color: tokens.muted, fontSize: 12, lineHeight: 17 },
  tiny: { color: tokens.muted, fontSize: 11, lineHeight: 16 },
  grow: { flex: 1 },
  gap: { gap: 14 },
});

const styles = StyleSheet.create({
  badge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: tokens.greenLight,
    alignSelf: 'flex-start',
  },
  neutralBadge: { backgroundColor: tokens.card },
  badgeText: {
    fontSize: 11,
    lineHeight: 15,
    fontWeight: '700',
    color: tokens.green,
  },
  neutralText: { color: tokens.muted },
  avatar: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: tokens.brownLight,
  },
  greenAvatar: { backgroundColor: tokens.greenLight },
  avatarText: { fontWeight: '700', color: tokens.brown },
  greenText: { color: tokens.green },
  pageTitle: { gap: 4 },
  title: {
    fontSize: 22,
    lineHeight: 31,
    fontWeight: '700',
    color: tokens.text,
  },
  subtitle: { color: tokens.muted, fontSize: 13, lineHeight: 19 },
  segment: {
    flexDirection: 'row',
    gap: 22,
    height: 46,
    marginHorizontal: -tokens.space.page,
    paddingHorizontal: tokens.space.page,
  },
  segmentLine: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: 1,
    backgroundColor: tokens.border,
  },
  underline: {
    position: 'absolute',
    left: 0,
    bottom: 0,
    height: 3,
    backgroundColor: tokens.text,
  },
  segmentItem: {
    alignItems: 'center',
    justifyContent: 'center',
    // 위아래 3px을 같이 비워 글자를 줄 전체 높이의 가운데에 둔다.
    paddingTop: 3,
    borderBottomWidth: 3,
    borderBottomColor: 'transparent',
  },
  segmentActive: {
    borderBottomColor: tokens.text,
  },
  segmentText: {
    color: tokens.textFaint,
    fontSize: 16,
    lineHeight: 23.2,
    fontWeight: '700',
    letterSpacing: -0.18,
  },
  segmentActiveText: { color: tokens.text },
  chip: {
    height: 38,
    borderRadius: 19,
    borderWidth: 1.5,
    borderColor: tokens.border,
    backgroundColor: tokens.white,
    // 테두리 1.5px을 더해 글자가 칩 끝에서 15px 떨어진다.
    paddingHorizontal: 13.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  chipSelected: { backgroundColor: tokens.text, borderColor: tokens.text },
  chipLabel: {
    color: tokens.textSecondary,
    fontFamily: tokens.fontSemibold,
    fontSize: 15,
    lineHeight: 21.75,
    letterSpacing: -0.18,
  },
  chipLabelSelected: { color: tokens.white },
  communityAvatar: { alignItems: 'center', justifyContent: 'center' },
  communityAvatarLabel: {
    color: tokens.white,
    fontFamily: tokens.fontExtrabold,
  },
  communityLogo: {
    width: 36,
    height: 36,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  communityLogoSmall: { width: 24, height: 24, borderRadius: 7 },
  communityLogoLabel: {
    color: tokens.white,
    fontFamily: tokens.fontExtrabold,
    fontSize: 14,
  },
  communityLogoLabelSmall: { fontSize: 10 },
  communityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    minHeight: 22,
    paddingHorizontal: 7,
    borderRadius: 6,
  },
  communityPositive: { backgroundColor: tokens.greenLight },
  communityUrgent: { backgroundColor: tokens.errorBg },
  communityOutline: { borderWidth: outlineWidth, borderColor: tokens.border },
  communityBadgeLabel: {
    fontSize: 12,
    lineHeight: 17.4,
    letterSpacing: -0.12,
    fontWeight: '700',
  },
  communityBadgeRoomy: {
    minHeight: 26,
    borderRadius: tokens.space.sm,
    paddingHorizontal: 9,
  },
  communityBadgeLarge: {
    fontSize: 13,
    lineHeight: 18.85,
    letterSpacing: -0.13,
  },
});
