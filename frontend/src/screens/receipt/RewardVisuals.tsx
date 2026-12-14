import { tokens } from '../../app/ui';
import { sampleReceiptTime } from '../../api/mocks/rewards';
import React, { useState } from 'react';
import { ReceiptText } from 'lucide-react-native';
import {
  Image,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg';

const receiptBars = [
  1, 2, 1, 1, 3, 1, 2, 2, 1, 3, 1, 2, 1, 1, 3, 2, 1, 1, 2, 3, 1, 2, 1, 1, 3, 1,
  2, 2, 1, 3, 1, 2, 1, 1, 3, 2, 1, 1, 2, 3, 1, 2, 1, 1, 3, 2, 1, 1,
];

function ReceiptPaper() {
  return (
    <View
      style={s.receipt}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <View style={s.paper}>
        <Text style={s.receiptTitle}>메가MGC커피</Text>
        <Text style={s.branch}>OO역점</Text>
        <Text style={s.tinyCenter}>서울 중구 세종대로 110</Text>
        <Text style={s.tinyCenter}>사업자 123-45-67890 TEL 02-123-4567</Text>
        <Image
          source={require('../../assets/figma/rewards/0ded3.png')}
          style={s.paperLine}
        />
        <Text style={s.tiny}>{sampleReceiptTime()} POS 01</Text>
        <Image
          source={require('../../assets/figma/rewards/0ded3.png')}
          style={s.paperLine}
        />
        <View style={s.paperRow}>
          <Text style={s.paperLabel}>메뉴</Text>
          <Text style={s.tiny}>수량 금액</Text>
        </View>
        <View style={s.paperRow}>
          <Text style={s.paperLabel}>아이스 아메리카노(L)</Text>
          <Text style={s.tiny}>1 2,000</Text>
        </View>
        <View style={s.paperRow}>
          <Text style={s.paperLabel}>카페라떼(R)</Text>
          <Text style={s.tiny}>1 2,900</Text>
        </View>
        <Image
          source={require('../../assets/figma/rewards/0ded3.png')}
          style={s.paperLine}
        />
        <View style={s.paperRow}>
          <Text style={s.paperTotal}>합계</Text>
          <Text style={s.paperTotal}>4,900</Text>
        </View>
        <View style={s.paperRow}>
          <Text style={s.paperLabel}>신한카드 결제</Text>
          <Text style={s.tiny}>4,900</Text>
        </View>
        <Text style={s.tiny}>승인번호 30182746 일시불</Text>
        <Image
          source={require('../../assets/figma/rewards/0ded3.png')}
          style={s.paperLine}
        />
        <View style={s.paperBarcode}>
          {receiptBars.map((width, index) => (
            <View
              key={index}
              style={[
                s.receiptBar,
                index % 2 === 0 ? s.blackBar : s.whiteBar,
                { width: width * 1.518 },
              ]}
            />
          ))}
        </View>
        <Text style={s.tinyCenter}>감사합니다. 또 방문해 주세요</Text>
      </View>
      <Image
        source={require('../../assets/figma/rewards/09d77.png')}
        style={s.torn}
      />
    </View>
  );
}

// 점선. 쿠폰 절취선과 예시 영수증 구분선에 씁니다. 부모 크기만큼 잘려 보여요.
export function DashedLine({
  color,
  vertical = false,
  thickness = 1,
  style,
}: {
  color: string;
  vertical?: boolean;
  thickness?: number;
  style?: StyleProp<ViewStyle>;
}) {
  const dash = vertical
    ? { width: thickness, height: 4, backgroundColor: color }
    : { height: thickness, width: 4, backgroundColor: color };
  return (
    <View
      pointerEvents="none"
      style={[
        vertical ? s.dashedColumn : s.dashedRow,
        vertical ? { width: thickness } : { height: thickness },
        style,
      ]}
    >
      {Array.from({ length: 90 }, (_, index) => (
        <View key={index} style={dash} />
      ))}
    </View>
  );
}

// 07 카메라 화면과 08 썸네일의 예시 영수증. 디자인 좌표(234 폭) 그대로입니다.
function CameraReceiptPaper() {
  return (
    <View
      style={p.paper}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Text style={p.store}>메가MGC커피 OO역점</Text>
      <Text style={p.address}>
        서울 중구 세종대로 110{'\n'}사업자 123-45-67890 TEL 02-123-4567
      </Text>
      <View style={[p.row, p.meta]}>
        <Text style={p.muted}>{sampleReceiptTime()}</Text>
        <Text style={p.muted}>POS 01</Text>
      </View>
      <DashedLine color={tokens.reward.paperRule} style={p.rule} />
      <View style={[p.row, p.head]}>
        <Text style={p.strong}>메뉴</Text>
        <Text style={p.strong}>수량 · 금액</Text>
      </View>
      <View style={p.row}>
        <Text style={p.item}>아이스 아메리카노(L)</Text>
        <Text style={p.item}>1 · 2,000</Text>
      </View>
      <View style={p.row}>
        <Text style={p.item}>카페라떼(R)</Text>
        <Text style={p.item}>1 · 2,900</Text>
      </View>
      <DashedLine color={tokens.reward.paperRule} style={p.rule} />
      <View style={[p.row, p.totalRow]}>
        <Text style={p.total}>합계</Text>
        <Text style={p.total}>4,900</Text>
      </View>
      <View style={p.row}>
        <Text style={p.muted}>신한카드 일시불</Text>
        <Text style={p.muted}>승인 30182746</Text>
      </View>
      <Text style={[p.muted, p.thanks]}>감사합니다. 또 방문해 주세요</Text>
    </View>
  );
}

// 08 인식 결과 확인 왼쪽 위 원본 영수증(74x96).
export function ReceiptThumbnail({ imageUri, sample }: { imageUri?: string; sample?: boolean }) {
  if (!imageUri && !sample) {
    return (
      <View style={[s.thumbnail, s.noPhoto]}>
        <ReceiptText color={tokens.green} size={32} />
      </View>
    );
  }
  return (
    <View style={s.thumbnail}>
      {imageUri ? (
        <Image
          source={{ uri: imageUri }}
          style={StyleSheet.absoluteFill}
          resizeMode="contain"
          accessibilityLabel="영수증 원본"
        />
      ) : (
        <View style={s.thumbnailPaper}>
          <CameraReceiptPaper />
        </View>
      )}
    </View>
  );
}

// 07 영수증 찍기 화면 전체 바탕. 가운데가 밝은 갈색이고 가장자리로 갈수록 어두워져요.
export function CameraBackdrop() {
  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <Svg width="100%" height="100%">
        <Defs>
          <RadialGradient
            id="receipt-camera-backdrop"
            cx="50%"
            cy="39%"
            rx="119%"
            ry="78%"
          >
            <Stop offset="0" stopColor={tokens.reward.camera} />
            <Stop offset="0.75" stopColor={tokens.reward.cameraEdge} />
          </RadialGradient>
        </Defs>
        <Rect
          width="100%"
          height="100%"
          fill="url(#receipt-camera-backdrop)"
        />
      </Svg>
    </View>
  );
}

// 07 카메라 뷰파인더: 278x388 노란 귀퉁이 안에 예시 영수증, 아래에 맞춤 안내.
function CameraViewfinder({
  imageUri,
  hint,
  imageLabel,
  placeholder,
  corners,
  overlay,
}: {
  imageUri?: string;
  hint: string | null;
  imageLabel: string;
  placeholder?: React.ReactNode;
  corners: boolean;
  overlay?: React.ReactNode;
}) {
  return (
    <View style={s.cameraFinder}>
      {overlay}
      <View style={s.cameraFrame}>
        {imageUri ? (
          <Image
            source={{ uri: imageUri }}
            style={s.cameraPhoto}
            resizeMode="contain"
            accessibilityLabel={imageLabel}
          />
        ) : (
          placeholder ?? (
            <View style={s.cameraPaper}>
              <CameraReceiptPaper />
            </View>
          )
        )}
        {corners && (
          <>
            <View style={[s.bracket, s.bracketTopLeft]} />
            <View style={[s.bracket, s.bracketTopRight]} />
            <View style={[s.bracket, s.bracketBottomLeft]} />
            <View style={[s.bracket, s.bracketBottomRight]} />
          </>
        )}
      </View>
      {hint !== null && (
        <View style={s.cameraHint}>
          <Text style={s.cameraHintText}>{hint}</Text>
        </View>
      )}
    </View>
  );
}

// 영수증·메뉴판 촬영 화면이 함께 씁니다. placeholder 로 빈 화면 그림을, hint 로 안내 문구를 바꿀 수 있어요.
export function ReceiptViewfinder({
  imageUri,
  hint = '영수증 전체가 보이게 맞춰 주세요',
  imageLabel = '선택한 영수증',
  placeholder,
  corners = true,
  overlay,
  full = false,
}: {
  imageUri?: string;
  hint?: string | null;
  imageLabel?: string;
  placeholder?: React.ReactNode;
  corners?: boolean;
  overlay?: React.ReactNode;
  full?: boolean;
}) {
  const [width, setWidth] = useState(350);
  if (full)
    return (
      <CameraViewfinder
        imageUri={imageUri}
        hint={hint}
        imageLabel={imageLabel}
        placeholder={placeholder}
        corners={corners}
        overlay={overlay}
      />
    );
  const gradient = Array.from({ length: 72 }, (_, index) => {
    const y = -250 + index * 12;
    const position =
      ((0.57735 * width) / 2 + 0.8165 * y) / (0.57735 * width + 0.8165 * 330);
    const fraction = Math.max(0, Math.min(1, (position - 0.14286) / 0.71428));
    const start = [107, 84, 66],
      end = [46, 34, 26];
    const color = `rgb(${start
      .map((value, component) =>
        Math.round(value + (end[component] - value) * fraction),
      )
      .join(',')})`;
    return (
      <View
        key={index}
        style={[
          s.gradientBand,
          { left: width / 2 - 750, top: y - 6, backgroundColor: color },
        ]}
      />
    );
  });
  return (
    <View
      style={s.finder}
      onLayout={event => setWidth(event.nativeEvent.layout.width)}
    >
      {imageUri ? (
        <Image
          source={{ uri: imageUri }}
          style={StyleSheet.absoluteFill}
          resizeMode="contain"
          accessibilityLabel={imageLabel}
        />
      ) : (
        <>
          {gradient}
          {[7, 153, 318].map((top, index) => (
            <View key={index} style={[s.grain, { top }]} />
          ))}
          {placeholder ?? <ReceiptPaper />}
        </>
      )}
      {corners && (
        <>
          <Image
            source={require('../../assets/figma/rewards/a7020.png')}
            style={[s.corner, s.topLeft]}
          />
          <Image
            source={require('../../assets/figma/rewards/73d37.png')}
            style={[s.corner, s.topRight]}
          />
          <Image
            source={require('../../assets/figma/rewards/caf14.png')}
            style={[s.corner, s.bottomRight]}
          />
          <Image
            source={require('../../assets/figma/rewards/c5947.png')}
            style={[s.corner, s.bottomLeft]}
          />
        </>
      )}
      {overlay}
      {hint !== null && (
        <View style={s.hint}>
          <Text style={s.hintText}>{hint}</Text>
        </View>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  receiptBar: { height: 19.32 },
  blackBar: { backgroundColor: '#2a2723' },
  whiteBar: { backgroundColor: 'white' },
  finder: {
    height: 330,
    borderRadius: 20,
    backgroundColor: '#2E221A',
    overflow: 'hidden',
    alignItems: 'center',
  },
  thumbnail: {
    width: 74,
    height: 96,
    borderRadius: 12,
    backgroundColor: tokens.reward.camera,
    overflow: 'hidden',
  },
  noPhoto: { backgroundColor: tokens.greenLight, alignItems: 'center', justifyContent: 'center' },
  // 234 폭 예시 영수증을 72 폭으로 줄여 왼쪽 4, 위 6 에 둡니다.
  thumbnailPaper: {
    position: 'absolute',
    top: 6,
    left: 4,
    transform: [{ scale: 72 / 234 }],
    transformOrigin: 'top left',
  },
  dashedRow: { flexDirection: 'row', gap: 3, overflow: 'hidden' },
  dashedColumn: { flexDirection: 'column', gap: 3, overflow: 'hidden' },
  cameraFinder: { flex: 1, alignItems: 'center', paddingTop: 60 },
  cameraFrame: {
    width: 278,
    height: 388,
    flexShrink: 1,
    minHeight: 200,
    overflow: 'hidden',
  },
  cameraPhoto: { position: 'absolute', top: 8, right: 8, bottom: 8, left: 8 },
  cameraPaper: { position: 'absolute', top: 16, left: 22 },
  bracket: {
    position: 'absolute',
    width: 34,
    height: 34,
    borderColor: tokens.deal,
  },
  bracketTopLeft: {
    top: 0,
    left: 0,
    borderTopWidth: 4,
    borderLeftWidth: 4,
    borderTopLeftRadius: 14,
  },
  bracketTopRight: {
    top: 0,
    right: 0,
    borderTopWidth: 4,
    borderRightWidth: 4,
    borderTopRightRadius: 14,
  },
  bracketBottomLeft: {
    bottom: 0,
    left: 0,
    borderBottomWidth: 4,
    borderLeftWidth: 4,
    borderBottomLeftRadius: 14,
  },
  bracketBottomRight: {
    right: 0,
    bottom: 0,
    borderRightWidth: 4,
    borderBottomWidth: 4,
    borderBottomRightRadius: 14,
  },
  cameraHint: {
    marginTop: 22,
    borderRadius: 18.15,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: tokens.reward.cameraHint,
  },
  cameraHintText: {
    color: tokens.white,
    fontFamily: tokens.font,
    fontWeight: '700',
    fontSize: 14,
    lineHeight: 20.3,
    letterSpacing: -0.18,
  },
  gradientBand: {
    position: 'absolute',
    width: 1500,
    height: 12,
    transform: [{ rotate: '-35.264deg' }],
  },
  woodGlow: {
    position: 'absolute',
    width: 500,
    height: 500,
    left: -210,
    top: -280,
    borderRadius: 250,
    backgroundColor: '#6B5442',
    opacity: 0.76,
  },
  grain: {
    position: 'absolute',
    width: 520,
    height: 2,
    left: -80,
    backgroundColor: '#00000012',
    transform: [{ rotate: '6deg' }],
  },
  receipt: {
    position: 'absolute',
    top: 46,
    width: 147.66,
    transform: [{ rotate: '5deg' }],
  },
  paper: {
    width: 147.66,
    backgroundColor: '#F5F3EC',
    paddingHorizontal: 9.66,
    paddingTop: 12.42,
    paddingBottom: 6.9,
    gap: 3.45,
    elevation: 8,
  },
  receiptTitle: {
    color: '#36332e',
    fontFamily: tokens.font,
    fontSize: 10.35,
    lineHeight: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
  branch: {
    color: '#36332e',
    fontFamily: tokens.font,
    fontSize: 7.245,
    lineHeight: 9,
    textAlign: 'center',
  },
  tiny: {
    color: '#6f6a62',
    fontFamily: tokens.font,
    fontSize: 6.21,
    lineHeight: 8,
  },
  tinyCenter: {
    color: '#6f6a62',
    fontFamily: tokens.font,
    fontSize: 6.21,
    lineHeight: 8,
    textAlign: 'center',
  },
  paperLine: { width: 128.34, height: 0.69 },
  paperRow: { flexDirection: 'row', backgroundColor: 'white' },
  paperLabel: {
    flex: 1,
    color: '#36332e',
    fontFamily: tokens.font,
    fontSize: 6.555,
    lineHeight: 9,
  },
  paperTotal: {
    flex: 1,
    color: '#36332e',
    fontFamily: tokens.font,
    fontSize: 8.97,
    lineHeight: 12,
    fontWeight: '700',
  },
  paperBarcode: {
    flexDirection: 'row',
    justifyContent: 'center',
    overflow: 'hidden',
    backgroundColor: 'white',
  },
  torn: { width: 147.66, height: 4.83 },
  corner: { position: 'absolute', width: 32, height: 32 },
  topLeft: { top: 28, left: '16.57%' },
  topRight: { top: 28, right: '16.57%', transform: [{ rotate: '90deg' }] },
  bottomRight: {
    bottom: 28,
    right: '16.57%',
    transform: [{ rotate: '180deg' }],
  },
  bottomLeft: { bottom: 28, left: '16.57%', transform: [{ rotate: '-90deg' }] },
  hint: {
    position: 'absolute',
    bottom: 18,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#0000008C',
  },
  hintText: {
    color: 'white',
    fontFamily: tokens.font,
    fontSize: 12,
    lineHeight: 17,
  },
});

// 예시 영수증 종이 (07 디자인 좌표: 234x243, 위 15 · 옆 14 · 아래 20 여백)
const paperText = {
  fontFamily: tokens.font,
  fontSize: 10.5,
  lineHeight: 16.27,
  letterSpacing: -0.18,
};
const p = StyleSheet.create({
  paper: {
    width: 234,
    paddingTop: 15.4,
    paddingHorizontal: 14,
    paddingBottom: 20.3,
    borderRadius: 4,
    backgroundColor: tokens.reward.paper,
  },
  store: {
    color: tokens.reward.paperInk,
    fontFamily: tokens.fontExtrabold,
    fontSize: 13,
    lineHeight: 20.15,
    letterSpacing: -0.18,
    textAlign: 'center',
  },
  address: {
    ...paperText,
    marginHorizontal: -1,
    color: tokens.reward.paperMuted,
    textAlign: 'center',
  },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  meta: { marginTop: 6 },
  rule: { marginTop: 6.6 },
  head: { marginTop: 5.4 },
  totalRow: { marginTop: 5.7 },
  muted: { ...paperText, color: tokens.reward.paperMuted },
  strong: { ...paperText, fontWeight: '700', color: tokens.reward.paperInk },
  item: { ...paperText, color: tokens.reward.paperInk },
  total: {
    color: tokens.reward.paperInk,
    fontFamily: tokens.fontExtrabold,
    fontSize: 12,
    lineHeight: 18.6,
    letterSpacing: -0.18,
  },
  thanks: { marginTop: 6, textAlign: 'center' },
});
