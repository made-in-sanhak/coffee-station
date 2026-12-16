# Android 설치 아이콘

APK 설치 화면·홈 화면·앱 목록에 로그인 화면의 노란색 커피잔 로고를 사용한다.

표시 이름은 debug·release 모두 **커피 주유소**다. `res/values/strings.xml`의 `app_name`을 application과 시작 activity가 함께 참조한다. Gradle에서 영어 이름을 덮어쓰지 않으며 기기의 언어 설정과 관계없이 같은 이름을 표시한다.

- 디자인 원본: `frontend/assets/branding/app-icon.svg`. 로그인 화면과 같은 `#FFB21E` 배경, `#15120F` 커피잔, 44dp 배경/22dp Coffee 비율이다.
- Android 7.x(API 24~25): `mipmap-{mdpi,hdpi,xhdpi,xxhdpi,xxxhdpi}`의 기본·원형 PNG. 크기는 각각 48, 72, 96, 144, 192px이다.
- Android 8+(API 26+): `mipmap-anydpi-v26`의 adaptive icon. 배경색과 투명 커피잔 전경을 나누며 기기의 원형·둥근 사각형 마스크에 맞춘다. 실제 외곽 모양은 런처 설정을 따른다.
- Android 13+(API 33+): `mipmap-anydpi-v33`에 monochrome 레이어를 제공한다. 사용자가 테마 아이콘을 켜면 배경화면 테마 색으로 표시될 수 있다.
- 전경 벡터: `drawable/ic_launcher_foreground.xml`, 배경색: `values/ic_launcher_colors.xml`.

기존 Manifest의 `android:icon="@mipmap/ic_launcher"`, `android:roundIcon="@mipmap/ic_launcher_round"` 참조를 유지하므로 debug·release APK에 모두 적용된다.

변경 후 APK를 다시 빌드해 설치해야 한다. 이미 배포된 APK 파일은 자동으로 바뀌지 않는다. 업데이트 설치는 같은 applicationId와 기존 서명을 사용한다. 설치 후 이전 아이콘이 남으면 런처 캐시일 수 있으므로 먼저 앱 목록이나 설치된 앱 정보를 확인한다. 아이콘 때문에 앱 데이터 삭제를 요구하지 않는다.

공식 규격: [Android adaptive icons](https://developer.android.com/develop/ui/views/launch/icon_design_adaptive).
