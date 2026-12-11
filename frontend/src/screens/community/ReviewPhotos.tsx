import React from 'react';
import { Image, ScrollView, StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { useConfigStore } from '../../store/configStore';
import { tokens } from '../../app/ui';
import { mockReviewPhotos } from '../../api/mocks/community';
import { reviewImageUrl } from './reviewImages';

export default function ReviewPhotos({
  paths,
  large = false,
  feed = false,
  sample = false,
}: {
  paths?: string[];
  large?: boolean;
  feed?: boolean;
  sample?: boolean;
}) {
  const baseUrl = useConfigStore(state => state.backendUrl);
  const photos = (paths ?? [])
    .slice(0, 3)
    .map(path => reviewImageUrl(path, baseUrl))
    .filter((uri): uri is string => !!uri);
  if (!photos.length && !sample) return null;
  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.row}
    >
      {photos.map((uri, index) => (
        <Image
          key={uri}
          source={{ uri }}
          style={[styles.photo, feed && styles.feed, large && styles.large]}
          accessibilityLabel={`리뷰 사진 ${index + 1}`}
          resizeMode="cover"
        />
      ))}
      {sample &&
        mockReviewPhotos.map(([from, to]) => (
          <View key={from} style={[styles.photo, styles.feed, styles.crop]}>
            <Svg width="100%" height="100%">
              <Defs>
                <LinearGradient
                  id="review-preview"
                  x1="0%"
                  y1="0%"
                  x2="100%"
                  y2="100%"
                >
                  <Stop offset="0%" stopColor={from} />
                  <Stop offset="100%" stopColor={to} />
                </LinearGradient>
              </Defs>
              <Rect width="100%" height="100%" fill="url(#review-preview)" />
            </Svg>
          </View>
        ))}
    </ScrollView>
  );
}
const styles = StyleSheet.create({
  row: { gap: 8 },
  photo: {
    width: 84,
    height: 84,
    borderRadius: 10,
    backgroundColor: tokens.brownLight,
  },
  feed: { width: 100, height: 100, borderRadius: 14 },
  crop: { overflow: 'hidden' },
  large: { width: 240, height: 240 },
});
