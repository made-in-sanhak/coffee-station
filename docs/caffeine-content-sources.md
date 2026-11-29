# 행신 추천 메뉴 카페인 함량

2026년 11월 29일 확인. [행신 메뉴 초기 데이터](../backend/sql/seeds/haengsin.sql)에 있는 옵션 중 브랜드 공식 페이지에서 카페인 함량이 0mg을 초과하는 음료를 정리했다. 용량은 공식 페이지의 컵 또는 제공량 표기이며, 카페인 함량은 기본 제공 음료 1잔 기준이다.

| 매장 코드 | 브랜드 | 초기 데이터 메뉴명 | 사이즈 | 온도 | 용량(mL) | 카페인(mg/잔) | 출처 |
| --- | --- | --- | --- | --- | ---: | ---: | --- |
| HS007 | 빽다방 | 아메리카노 | 기본 | HOT | 510 | 197 | [공식 커피 메뉴][paik-coffee] |
| HS007 | 빽다방 | 아메리카노 | 기본 | ICE | 660 | 166 | [공식 커피 메뉴][paik-coffee] |
| HS007 | 빽다방 | 빽사이즈 아메리카노 | 빽사이즈 | ICE | 990 | 293 | [공식 커피 메뉴][paik-coffee] |
| HS007 | 빽다방 | 카페라떼 | 기본 | HOT | 510 | 152 | [공식 커피 메뉴][paik-coffee] |
| HS007 | 빽다방 | 카페라떼 | 기본 | ICE | 660 | 163 | [공식 커피 메뉴][paik-coffee] |
| HS007 | 빽다방 | 빽사이즈 카페라떼 | 빽사이즈 | ICE | 990 | 286 | [공식 커피 메뉴][paik-coffee] |
| HS007 | 빽다방 | 콜드브루 | 기본 | HOT | 510 | 174 | [공식 커피 메뉴][paik-coffee] |
| HS007 | 빽다방 | 콜드브루 | 기본 | ICE | 660 | 177.8 | [공식 커피 메뉴][paik-coffee] |
| HS007 | 빽다방 | 콜드브루라떼 | 기본 | HOT | 510 | 202 | [공식 커피 메뉴][paik-coffee] |
| HS007 | 빽다방 | 콜드브루라떼 | 기본 | ICE | 660 | 171 | [공식 커피 메뉴][paik-coffee] |
| HS007 | 빽다방 | 원조커피 | 기본 | HOT | 510 | 345 | [공식 커피 메뉴][paik-coffee] |
| HS007 | 빽다방 | 원조커피 | 기본 | ICE | 660 | 346 | [공식 커피 메뉴][paik-coffee] |
| HS007 | 빽다방 | 아이스티샷추가(아샷추) | 기본 | ICE | 660 | 100 | [공식 커피 메뉴][paik-coffee] |
| HS007 | 빽다방 | 말차라떼 | 기본 | HOT | 510 | 130.5 | [공식 음료 메뉴][paik-drink] |
| HS007 | 빽다방 | 말차라떼 | 기본 | ICE | 660 | 104.4 | [공식 음료 메뉴][paik-drink] |
| HS003 | 메가MGC커피 | 아메리카노 | 기본 | HOT | 591 | 236.0 | [공식 메뉴][mega-menu-5] |
| HS003 | 메가MGC커피 | 아메리카노 | 기본 | ICE | 710 | 236.0 | [공식 메뉴][mega-menu-7] |
| HS003 | 메가MGC커피 | 메가리카노 | 왕메가 | ICE | 946 | 354.0 | [공식 메뉴][mega-menu-6] |
| HS003 | 메가MGC커피 | 카페라떼 | 기본 | HOT | 591 | 236.0 | [공식 메뉴][mega-menu-6] |
| HS003 | 메가MGC커피 | 카페라떼 | 기본 | ICE | 591 | 236.0 | [공식 메뉴][mega-menu-6] |
| HS003 | 메가MGC커피 | 왕메가카페라떼 | 왕메가 | ICE | 946 | 354.0 | [공식 메뉴][mega-menu-2] |
| HS003 | 메가MGC커피 | 헛개리카노 | 기본 | ICE | 710 | 236.0 | [공식 메뉴][mega-menu-2] |
| HS003 | 메가MGC커피 | 헤이즐넛아메리카노 | 기본 | HOT | 591 | 236.0 | [공식 메뉴][mega-menu-6] |
| HS003 | 메가MGC커피 | 헤이즐넛아메리카노 | 기본 | ICE | 710 | 236.0 | [공식 메뉴][mega-menu-7] |
| HS003 | 메가MGC커피 | 바닐라아메리카노 | 기본 | HOT | 591 | 236.0 | [공식 메뉴][mega-menu-6] |
| HS003 | 메가MGC커피 | 바닐라아메리카노 | 기본 | ICE | 710 | 236.0 | [공식 메뉴][mega-menu-6] |
| HS003 | 메가MGC커피 | 꿀아메리카노 | 기본 | HOT | 591 | 236.0 | [공식 메뉴][mega-menu-6] |
| HS003 | 메가MGC커피 | 꿀아메리카노 | 기본 | ICE | 710 | 236.0 | [공식 메뉴][mega-menu-6] |
| HS003 | 메가MGC커피 | 콜드브루 | 기본 | HOT | 591 | 210.0 | [공식 메뉴][mega-menu-6] |
| HS003 | 메가MGC커피 | 콜드브루 | 기본 | ICE | 591 | 157.5 | [공식 메뉴][mega-menu-7] |
| HS003 | 메가MGC커피 | 디카페인 콜드브루 | 기본 | HOT | 591 | 8.7 | [공식 메뉴][mega-menu-4] |
| HS003 | 메가MGC커피 | 디카페인 콜드브루 | 기본 | ICE | 591 | 6.5 | [공식 메뉴][mega-menu-4] |
| HS003 | 메가MGC커피 | 콜드브루 라떼 | 기본 | HOT | 591 | 210.0 | [공식 메뉴][mega-menu-6] |
| HS003 | 메가MGC커피 | 콜드브루 라떼 | 기본 | ICE | 591 | 157.5 | [공식 메뉴][mega-menu-7] |
| HS003 | 메가MGC커피 | 디카페인 콜드브루 라떼 | 기본 | HOT | 591 | 8.7 | [공식 메뉴][mega-menu-4] |
| HS003 | 메가MGC커피 | 디카페인 콜드브루 라떼 | 기본 | ICE | 591 | 6.5 | [공식 메뉴][mega-menu-4] |
| HS003 | 메가MGC커피 | 카푸치노 | 기본 | HOT | 591 | 236.0 | [공식 메뉴][mega-menu-6] |
| HS003 | 메가MGC커피 | 카푸치노 | 기본 | ICE | 591 | 236.0 | [공식 메뉴][mega-menu-6] |
| HS003 | 메가MGC커피 | 바닐라라떼 | 기본 | HOT | 591 | 236.0 | [공식 메뉴][mega-menu-6] |
| HS003 | 메가MGC커피 | 바닐라라떼 | 기본 | ICE | 591 | 236.0 | [공식 메뉴][mega-menu-6] |
| HS003 | 메가MGC커피 | 헤이즐넛라떼 | 기본 | HOT | 591 | 236.0 | [공식 메뉴][mega-menu-6] |
| HS003 | 메가MGC커피 | 헤이즐넛라떼 | 기본 | ICE | 591 | 236.0 | [공식 메뉴][mega-menu-7] |
| HS003 | 메가MGC커피 | 연유라떼 | 기본 | HOT | 591 | 236.0 | [공식 메뉴][mega-menu-6] |
| HS003 | 메가MGC커피 | 연유라떼 | 기본 | ICE | 591 | 236.0 | [공식 메뉴][mega-menu-3] |
| HS003 | 메가MGC커피 | 카라멜마끼아또 | 기본 | HOT | 591 | 236.0 | [공식 메뉴][mega-menu-6] |
| HS003 | 메가MGC커피 | 카라멜마끼아또 | 기본 | ICE | 591 | 236.0 | [공식 메뉴][mega-menu-6] |
| HS003 | 메가MGC커피 | 카페모카 | 기본 | HOT | 591 | 237.9 | [공식 메뉴][mega-menu-6] |
| HS003 | 메가MGC커피 | 카페모카 | 기본 | ICE | 591 | 237.9 | [공식 메뉴][mega-menu-6] |
| HS003 | 메가MGC커피 | 녹차라떼 | 기본 | HOT | 591 | 57.0 | [공식 메뉴][mega-menu-5] |
| HS003 | 메가MGC커피 | 녹차라떼 | 기본 | ICE | 591 | 72.5 | [공식 메뉴][mega-menu-5] |
| HS003 | 메가MGC커피 | 로얄밀크티 | 기본 | HOT | 591 | 74.7 | [공식 메뉴][mega-menu-5] |
| HS003 | 메가MGC커피 | 로얄밀크티 | 기본 | ICE | 591 | 74.7 | [공식 메뉴][mega-menu-5] |
| HS003 | 메가MGC커피 | 토피넛라떼 | 기본 | HOT | 591 | 49.3 | [공식 메뉴][mega-menu-5] |
| HS003 | 메가MGC커피 | 토피넛라떼 | 기본 | ICE | 591 | 49.3 | [공식 메뉴][mega-menu-5] |
| HS003 | 메가MGC커피 | 허니자몽블랙티 | 기본 | HOT | 591 | 37.2 | [공식 메뉴][mega-menu-8] |
| HS003 | 메가MGC커피 | 허니자몽블랙티 | 기본 | ICE | 710 | 37.0 | [공식 메뉴][mega-menu-9] |
| HS003 | 메가MGC커피 | 녹차 | 기본 | HOT | 591 | 30.6 | [공식 메뉴][mega-menu-8] |
| HS003 | 메가MGC커피 | 녹차 | 기본 | ICE | 710 | 54.3 | [공식 메뉴][mega-menu-8] |
| HS003 | 메가MGC커피 | 얼그레이 | 기본 | HOT | 591 | 50.4 | [공식 메뉴][mega-menu-8] |
| HS003 | 메가MGC커피 | 얼그레이 | 기본 | ICE | 710 | 67.2 | [공식 메뉴][mega-menu-8] |
| HS003 | 메가MGC커피 | 핫초코 | 기본 | HOT | 591 | 4.5 | [공식 메뉴][mega-menu-5] |
| HS003 | 메가MGC커피 | 큐브라떼 | 기본 | ICE | 591 | 393.3 | [공식 메뉴][mega-menu-7] |
| HS003 | 메가MGC커피 | 라이트 바닐라 아몬드라떼 | 기본 | ICE | 591 | 236.0 | [공식 메뉴][mega-menu-2] |
| HS003 | 메가MGC커피 | 할메가커피 | 기본 | ICE | 591 | 176.5 | [공식 메뉴][mega-menu-3] |
| HS003 | 메가MGC커피 | 할메가미숫커피 | 기본 | ICE | 591 | 176.5 | [공식 메뉴][mega-menu-2] |
| HS003 | 메가MGC커피 | 아이스초코 | 기본 | ICE | 591 | 2.8 | [공식 메뉴][mega-menu-5] |
| HS003 | 메가MGC커피 | 흑당밀크티라떼 | 기본 | ICE | 591 | 8.1 | [공식 메뉴][mega-menu-5] |
| HS003 | 메가MGC커피 | 흑당버블밀크티라떼 | 기본 | ICE | 591 | 14.3 | [공식 메뉴][mega-menu-5] |
| HS003 | 메가MGC커피 | 녹차 프라페 | 기본 | ICE | 591 | 158.2 | [공식 메뉴][mega-menu-7] |
| HS003 | 메가MGC커피 | 리얼초코 프라페 | 기본 | ICE | 591 | 3.5 | [공식 메뉴][mega-menu-7] |
| HS003 | 메가MGC커피 | 커피 프라페 | 기본 | ICE | 591 | 236.0 | [공식 메뉴][mega-menu-7] |
| HS003 | 메가MGC커피 | 코코넛 커피 스무디 | 기본 | ICE | 591 | 236.0 | [공식 메뉴][mega-menu-3] |
| HS003 | 메가MGC커피 | 복숭아아이스티 | 기본 | ICE | 710 | 24.0 | [공식 메뉴][mega-menu-8] |
| HS003 | 메가MGC커피 | 제로복숭아아이스티 | 기본 | ICE | 710 | 13.0 | [공식 메뉴][mega-menu-3] |
| HS003 | 메가MGC커피 | 왕메가 헛개리카노 | 왕메가 | ICE | 946 | 354.0 | [공식 메뉴][mega-menu-2] |
| HS003 | 메가MGC커피 | 왕할메가커피 | 왕메가 | ICE | 946 | 279.5 | [공식 메뉴][mega-menu-3] |
| HS003 | 메가MGC커피 | 왕메가초코 | 왕메가 | ICE | 946 | 4.3 | [공식 메뉴][mega-menu-3] |
| HS003 | 메가MGC커피 | 왕메가아이스티 | 왕메가 | ICE | 946 | 41.2 | [공식 메뉴][mega-menu-3] |
| HS002 | 스타벅스 | 카페 아메리카노 | Tall | HOT | 355 | 150 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 카페 아메리카노 | Tall | ICE | 355 | 150 | [공식 제품 상세][starbucks-americano] |
| HS002 | 스타벅스 | 카페 라떼 | Tall | HOT | 355 | 75 | [공식 제품 상세][starbucks-latte] |
| HS002 | 스타벅스 | 카페 라떼 | Tall | ICE | 355 | 75 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 스타벅스 자몽 허니 에어로카노 | Tall | ICE | 355 | 150 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 아이스 스타벅스 돌체 라떼 | Tall | ICE | 355 | 150 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 아이스 카라멜 마키아또 | Tall | ICE | 355 | 75 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 아이스 화이트 초콜릿 모카 | Tall | ICE | 355 | 75 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 밀크카라멜 라떼 | Tall | HOT | 355 | 75 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 스위트 밀크 커피 | Tall | ICE | 355 | 60 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 아이스 카페 모카 | Tall | ICE | 355 | 95 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 아이스 바닐라 라떼 | Tall | ICE | 355 | 75 | [공식 영양정보][starbucks-menu] |
| HS002 | 스타벅스 | 아이스 카푸치노 | Tall | ICE | 355 | 75 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 스타벅스 에어로카노 | Tall | ICE | 355 | 150 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 프렌치 바닐라 콜드 브루 | Tall | ICE | 355 | 65 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 돌체 콜드 브루 | Tall | ICE | 355 | 130 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 바닐라 아인슈페너 콜드브루 | Tall | ICE | 355 | 134 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 바닐라 크림 콜드 브루 | Tall | ICE | 355 | 135 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 베르가못 콜드 브루 | Tall | ICE | 355 | 130 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 오트 콜드 브루 | Tall | ICE | 355 | 65 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 콜드 브루 | Tall | ICE | 355 | 155 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 아이스 퓨어 말차 | Tall | ICE | 355 | 60 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 아이스 퓨어 호지차 | Tall | ICE | 355 | 20 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 더블 에스프레소 칩 프라푸치노 | Tall | ICE | 355 | 130 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 자바 칩 프라푸치노 | Tall | ICE | 355 | 100 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 제주 말차 크림 프라푸치노 | Tall | ICE | 355 | 80 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 망고 패션 프루트 블렌디드 | Tall | ICE | 355 | 10 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 쿨 라임 피지오 | Tall | ICE | 355 | 100 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 피치 딸기 피지오 | Tall | ICE | 355 | 30 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 시그니처 핫 초콜릿 | Tall | HOT | 355 | 40 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 딸기 아사이 레모네이드 | Tall | ICE | 355 | 30 | [공식 영양정보][starbucks-list] |
| HS002 | 스타벅스 | 제주 말차 라떼 | Tall | ICE | 355 | 80 | [공식 영양정보][starbucks-menu] |
| HS002 | 스타벅스 | 자몽 허니 블랙 티 | Tall | ICE | 355 | 30 | [공식 제품 상세][starbucks-grapefruit-tea] |
| HS002 | 스타벅스 | 얼 그레이 티 | Tall | HOT | 355 | 70 | [공식 영양정보][starbucks-menu] |
| HS002 | 스타벅스 | 유스베리 티 | Tall | HOT | 355 | 20 | [공식 영양정보][starbucks-menu] |
| HS001 | 투썸플레이스 | 아메리카노 | Regular | HOT | 355 | 186 | [공식 영양정보][twosome-10100001] |
| HS001 | 투썸플레이스 | 아메리카노 | Large | HOT | 473 | 279 | [공식 영양정보][twosome-10100001] |
| HS001 | 투썸플레이스 | 아메리카노 | Regular | ICE | 414 | 186 | [공식 영양정보][twosome-10100001] |
| HS001 | 투썸플레이스 | 아메리카노 | Large | ICE | 473 | 279 | [공식 영양정보][twosome-10100001] |
| HS001 | 투썸플레이스 | 카페라떼 | Regular | HOT | 355 | 186 | [공식 영양정보][twosome-10100002] |
| HS001 | 투썸플레이스 | 카페라떼 | Large | HOT | 473 | 279 | [공식 영양정보][twosome-10100002] |
| HS001 | 투썸플레이스 | 카페라떼 | Regular | ICE | 414 | 186 | [공식 영양정보][twosome-10100002] |
| HS001 | 투썸플레이스 | 카페라떼 | Large | ICE | 473 | 279 | [공식 영양정보][twosome-10100002] |
| HS001 | 투썸플레이스 | 바닐라 라떼 | Regular | ICE | 414 | 186 | [공식 영양정보][twosome-10100004] |
| HS001 | 투썸플레이스 | 바닐라 라떼 | Large | ICE | 473 | 279 | [공식 영양정보][twosome-10100004] |
| HS001 | 투썸플레이스 | 카페 모카 | Regular | ICE | 414 | 192 | [공식 영양정보][twosome-10100005] |
| HS001 | 투썸플레이스 | 카페 모카 | Large | ICE | 473 | 219 | [공식 영양정보][twosome-10100005] |
| HS001 | 투썸플레이스 | 카라멜 마키아또 | Regular | ICE | 414 | 186 | [공식 영양정보][twosome-10100007] |
| HS001 | 투썸플레이스 | 카라멜 마키아또 | Large | ICE | 473 | 279 | [공식 영양정보][twosome-10100007] |
| HS001 | 투썸플레이스 | 스페니쉬 연유 라떼 | Regular | ICE | 414 | 186 | [공식 영양정보][twosome-10100017] |
| HS001 | 투썸플레이스 | 스페니쉬 연유 라떼 | Large | ICE | 473 | 279 | [공식 영양정보][twosome-10100017] |
| HS001 | 투썸플레이스 | 바닐라빈 라떼 | Regular | ICE | 414 | 186 | [공식 영양정보][twosome-10192139] |
| HS001 | 투썸플레이스 | 바닐라빈 라떼 | Large | ICE | 473 | 279 | [공식 영양정보][twosome-10192139] |
| HS001 | 투썸플레이스 | 숏 라떼 | Short | ICE | 296 | 186 | [공식 영양정보][twosome-10100009] |
| HS001 | 투썸플레이스 | 롱 블랙 | Short | ICE | 296 | 186 | [공식 영양정보][twosome-10100008] |
| HS001 | 투썸플레이스 | 아샷추 (피치) | Max | ICE | 591 | 93 | [공식 영양정보][twosome-10191950] |
| HS001 | 투썸플레이스 | 콜드브루 | Regular | ICE | 414 | 204 | [공식 영양정보][twosome-10100021] |
| HS001 | 투썸플레이스 | 콜드브루 | Large | ICE | 473 | 234 | [공식 영양정보][twosome-10100021] |
| HS001 | 투썸플레이스 | 콜드브루 라떼 | Regular | ICE | 414 | 204 | [공식 영양정보][twosome-10100022] |
| HS001 | 투썸플레이스 | 콜드브루 라떼 | Large | ICE | 473 | 234 | [공식 영양정보][twosome-10100022] |
| HS001 | 투썸플레이스 | 바닐라빈 콜드브루 라떼 | Regular | ICE | 414 | 132 | [공식 영양정보][twosome-10192129] |
| HS001 | 투썸플레이스 | 바닐라빈 콜드브루 라떼 | Large | ICE | 473 | 150 | [공식 영양정보][twosome-10192129] |
| HS001 | 투썸플레이스 | 디카페인 콜드브루 | Regular | ICE | 414 | 8 | [공식 영양정보][twosome-10191489] |
| HS001 | 투썸플레이스 | 디카페인 콜드브루 | Large | ICE | 473 | 9 | [공식 영양정보][twosome-10191489] |
| HS001 | 투썸플레이스 | 디카페인 콜드브루 라떼 | Regular | ICE | 414 | 13 | [공식 영양정보][twosome-10192140] |
| HS001 | 투썸플레이스 | 디카페인 콜드브루 라떼 | Large | ICE | 473 | 15 | [공식 영양정보][twosome-10192140] |
| HS001 | 투썸플레이스 | 아이스티 (피치) | Max | ICE | 591 | 22 | [공식 영양정보][twosome-10201896] |
| HS001 | 투썸플레이스 | 얼그레이 | Large | ICE | 473 | 72 | [공식 영양정보][twosome-10200027] |
| HS001 | 투썸플레이스 | 그나와 민트 | Large | ICE | 473 | 49 | [공식 영양정보][twosome-10200028] |
| HS001 | 투썸플레이스 | 그린티 라떼 | Regular | ICE | 414 | 77 | [공식 영양정보][twosome-10200034] |
| HS001 | 투썸플레이스 | 그린티 라떼 | Large | ICE | 473 | 88 | [공식 영양정보][twosome-10200034] |
| HS001 | 투썸플레이스 | 로얄 밀크티 | Regular | ICE | 414 | 196 | [공식 영양정보][twosome-10200033] |
| HS001 | 투썸플레이스 | 로얄 밀크티 | Large | ICE | 473 | 224 | [공식 영양정보][twosome-10200033] |
| HS001 | 투썸플레이스 | 애플 민트티 | Regular | ICE | 414 | 43 | [공식 영양정보][twosome-10200029] |
| HS001 | 투썸플레이스 | 허니 레몬티 | Regular | ICE | 414 | 63 | [공식 영양정보][twosome-10200030] |
| HS001 | 투썸플레이스 | 쿠키 쉐이크 | Regular | ICE | 414 | 4 | [공식 영양정보][twosome-10302336] |
| HS001 | 투썸플레이스 | 쿠키 쉐이크 | Large | ICE | 473 | 5 | [공식 영양정보][twosome-10302336] |
| HS001 | 투썸플레이스 | 밀크티 쉐이크 | Regular | ICE | 414 | 77 | [공식 영양정보][twosome-10302854] |
| HS001 | 투썸플레이스 | 밀크티 쉐이크 | Large | ICE | 473 | 88 | [공식 영양정보][twosome-10302854] |
| HS001 | 투썸플레이스 | 초콜릿 라떼 | Regular | ICE | 414 | 12 | [공식 영양정보][twosome-10300036] |
| HS001 | 투썸플레이스 | 초콜릿 라떼 | Large | ICE | 473 | 16 | [공식 영양정보][twosome-10300036] |
| HS004 | 컴포즈커피 | 아메리카노 | 기본 | HOT | 591 | 185.81 | [공식 영양정보][compose-303751] |
| HS004 | 컴포즈커피 | 아메리카노 | 기본 | ICE | 591 | 185.81 | [공식 영양정보][compose-303753] |
| HS004 | 컴포즈커피 | 빅포즈 아메리카노 | 빅포즈 | ICE | 946 | 371.62 | [공식 영양정보][compose-303758] |
| HS004 | 컴포즈커피 | 카페라떼 | 기본 | HOT | 591 | 247.75 | [공식 영양정보][compose-303760] |
| HS004 | 컴포즈커피 | 카페라떼 | 기본 | ICE | 591 | 247.75 | [공식 영양정보][compose-303762] |
| HS004 | 컴포즈커피 | 빅포즈 카페라떼 | 빅포즈 | ICE | 946 | 495.49 | [공식 영양정보][compose-303802] |
| HS004 | 컴포즈커피 | 에스프레소 | 기본 | HOT | 45 | 185.81 | [공식 영양정보][compose-303749] |
| HS004 | 컴포즈커피 | 카푸치노 | 기본 | HOT | 591 | 247.75 | [공식 영양정보][compose-303764] |
| HS004 | 컴포즈커피 | 바닐라라떼 | 기본 | HOT | 591 | 247.75 | [공식 영양정보][compose-303766] |
| HS004 | 컴포즈커피 | 바닐라라떼 | 기본 | ICE | 591 | 247.75 | [공식 영양정보][compose-303768] |
| HS004 | 컴포즈커피 | 바닐라라떼 | 빅포즈 | ICE | 946 | 495.49 | [공식 영양정보][compose-303804] |
| HS004 | 컴포즈커피 | 헤이즐넛라떼 | 기본 | HOT | 591 | 247.75 | [공식 영양정보][compose-303770] |
| HS004 | 컴포즈커피 | 헤이즐넛라떼 | 기본 | ICE | 591 | 247.75 | [공식 영양정보][compose-303772] |
| HS004 | 컴포즈커피 | 헤이즐넛라떼 | 빅포즈 | ICE | 946 | 495.49 | [공식 영양정보][compose-303806] |
| HS004 | 컴포즈커피 | 카라멜마끼아또 | 기본 | HOT | 591 | 247.75 | [공식 영양정보][compose-303780] |
| HS004 | 컴포즈커피 | 카라멜마끼아또 | 기본 | ICE | 591 | 247.75 | [공식 영양정보][compose-303782] |
| HS004 | 컴포즈커피 | 카페모카 | 기본 | HOT | 591 | 253.56 | [공식 영양정보][compose-303784] |
| HS004 | 컴포즈커피 | 카페모카 | 기본 | ICE | 591 | 253.56 | [공식 영양정보][compose-303786] |
| HS004 | 컴포즈커피 | 아샷추 | 기본 | ICE | 591 | 201.45 | [공식 영양정보][compose-303798] |
| HS004 | 컴포즈커피 | 아샷추 | 빅포즈 | ICE | 946 | 209.26 | [공식 영양정보][compose-303800] |
| HS004 | 컴포즈커피 | 돌체라떼 | 기본 | HOT | 591 | 247.75 | [공식 영양정보][compose-303774] |
| HS004 | 컴포즈커피 | 돌체라떼 | 기본 | ICE | 591 | 247.75 | [공식 영양정보][compose-303776] |
| HS004 | 컴포즈커피 | 돌체라떼 | 빅포즈 | ICE | 946 | 495.49 | [공식 영양정보][compose-303808] |
| HS004 | 컴포즈커피 | 흑당 카페라떼 | 기본 | ICE | 591 | 123.87 | [공식 영양정보][compose-303778] |
| HS004 | 컴포즈커피 | 달고나라떼 | 기본 | ICE | 591 | 185.81 | [공식 영양정보][compose-303788] |
| HS004 | 컴포즈커피 | 콜드브루 | 기본 | HOT | 591 | 181.00 | [공식 영양정보][compose-303826] |
| HS004 | 컴포즈커피 | 콜드브루 | 기본 | ICE | 591 | 181.00 | [공식 영양정보][compose-303828] |
| HS004 | 컴포즈커피 | 콜드브루 라떼 | 기본 | HOT | 591 | 181.00 | [공식 영양정보][compose-303830] |
| HS004 | 컴포즈커피 | 콜드브루 라떼 | 기본 | ICE | 591 | 181.00 | [공식 영양정보][compose-303832] |
| HS004 | 컴포즈커피 | 디카페인 아메리카노 | 기본 | HOT | 591 | 9.16 | [공식 영양정보][compose-303842] |
| HS004 | 컴포즈커피 | 디카페인 아메리카노 | 기본 | ICE | 591 | 9.16 | [공식 영양정보][compose-303844] |
| HS004 | 컴포즈커피 | 디카페인 아메리카노 | 빅포즈 | ICE | 946 | 18.32 | [공식 영양정보][compose-303846] |
| HS004 | 컴포즈커피 | 디카페인 콜드브루 | 기본 | HOT | 591 | 8.50 | [공식 영양정보][compose-303834] |
| HS004 | 컴포즈커피 | 디카페인 콜드브루 | 기본 | ICE | 591 | 8.50 | [공식 영양정보][compose-303836] |
| HS004 | 컴포즈커피 | 디카페인 콜드브루 라떼 | 기본 | HOT | 591 | 8.50 | [공식 영양정보][compose-303838] |
| HS004 | 컴포즈커피 | 디카페인 콜드브루 라떼 | 기본 | ICE | 591 | 8.50 | [공식 영양정보][compose-303840] |
| HS004 | 컴포즈커피 | 더블초코라떼 | 기본 | HOT | 591 | 10.69 | [공식 영양정보][compose-303878] |
| HS004 | 컴포즈커피 | 더블초코라떼 | 기본 | ICE | 591 | 9.14 | [공식 영양정보][compose-303880] |
| HS004 | 컴포즈커피 | 그린티라떼 | 기본 | HOT | 591 | 112.67 | [공식 영양정보][compose-303886] |
| HS004 | 컴포즈커피 | 그린티라떼 | 기본 | ICE | 591 | 112.67 | [공식 영양정보][compose-303888] |
| HS004 | 컴포즈커피 | 쿠키초코라떼 | 기본 | HOT | 591 | 0.78 | [공식 영양정보][compose-303890] |
| HS004 | 컴포즈커피 | 쿠키초코라떼 | 기본 | ICE | 591 | 0.78 | [공식 영양정보][compose-303892] |
| HS004 | 컴포즈커피 | 밀크티 | 기본 | HOT | 591 | 123.53 | [공식 영양정보][compose-303894] |
| HS004 | 컴포즈커피 | 밀크티 | 기본 | ICE | 591 | 123.53 | [공식 영양정보][compose-303896] |
| HS004 | 컴포즈커피 | 복숭아티 | 기본 | HOT | 591 | 15.64 | [공식 영양정보][compose-304002] |
| HS004 | 컴포즈커피 | 복숭아티 | 기본 | ICE | 591 | 15.64 | [공식 영양정보][compose-304004] |
| HS004 | 컴포즈커피 | 복숭아티 | 빅포즈 | ICE | 946 | 23.45 | [공식 영양정보][compose-304006] |
| HS004 | 컴포즈커피 | 자몽허니블랙티 | 기본 | HOT | 591 | 28.07 | [공식 영양정보][compose-304024] |
| HS004 | 컴포즈커피 | 자몽허니블랙티 | 기본 | ICE | 591 | 28.07 | [공식 영양정보][compose-304026] |
| HS004 | 컴포즈커피 | 아망추 | 기본 | ICE | 591 | 15.64 | [공식 영양정보][compose-304020] |
| HS004 | 컴포즈커피 | 아망추 | 빅포즈 | ICE | 946 | 23.45 | [공식 영양정보][compose-304022] |
| HS004 | 컴포즈커피 | 얼그레이 | 기본 | HOT | 591 | 26.86 | [공식 영양정보][compose-303992] |
| HS004 | 컴포즈커피 | 블랙퍼스트 | 기본 | HOT | 591 | 28.07 | [공식 영양정보][compose-303996] |
| HS004 | 컴포즈커피 | 얼그레이 | 기본 | ICE | 591 | 26.86 | [공식 영양정보][compose-303994] |
| HS004 | 컴포즈커피 | 블랙퍼스트 | 기본 | ICE | 591 | 28.07 | [공식 영양정보][compose-303998] |
| HS004 | 컴포즈커피 | 쿠키초코 프라페 | 기본 | ICE | 591 | 0.78 | [공식 영양정보][compose-303958] |
| HS004 | 컴포즈커피 | 그린티 프라페 | 기본 | ICE | 591 | 196.36 | [공식 영양정보][compose-303962] |
| HS004 | 컴포즈커피 | 모카 자바칩 프라페 | 기본 | ICE | 591 | 200.22 | [공식 영양정보][compose-303960] |
| HS004 | 컴포즈커피 | 커피 밀크쉐이크 | 기본 | ICE | 591 | 185.81 | [공식 영양정보][compose-303950] |
| HS004 | 컴포즈커피 | 쫀득카노 | 기본 | ICE | 591 | 185.81 | [공식 영양정보][compose-303822] |
| HS004 | 컴포즈커피 | 리얼초코자바칩 프라페 | 기본 | ICE | 591 | 14.41 | [공식 영양정보][compose-303956] |
| HS006 | 우지커피 | 아메리카노 | 기본 | HOT | 591 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 아메리카노 | 기본 | ICE | 710 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 아메리터 1L | 아메리터 1L | ICE | 946 | 279.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 카페라떼 | 기본 | HOT | 591 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 카페라떼 | 기본 | ICE | 591 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 커피오렌망 | 10oz | ICE | 296 | 74.4 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 헤이즐넛 아메리카노 | 기본 | HOT | 591 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 헤이즐넛 아메리카노 | 기본 | ICE | 710 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 꿀 아메리카노 | 기본 | HOT | 591 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 꿀 아메리카노 | 기본 | ICE | 710 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 콜드브루커피 | 기본 | ICE | 591 | 165.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 콜드브루라떼 | 기본 | ICE | 591 | 165.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 오렌지크리미슈페너 | 10oz | ICE | 296 | 110.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 바닐라크림 콜드브루 | 기본 | ICE | 591 | 165.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 연유크리미슈페너 | 기본 | ICE | 591 | 165.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 딥 카페라떼 | 기본 | HOT | 591 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 딥 카페라떼 | 기본 | ICE | 591 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 피넛크림라떼 | 10oz | ICE | 296 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 우지믹스커피 | 기본 | ICE | 710 | 110.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 카푸치노 | 기본 | HOT | 591 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 카푸치노 | 기본 | ICE | 591 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 시나몬슈가 카푸치노 | 기본 | HOT | 591 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 시나몬슈가 카푸치노 | 기본 | ICE | 591 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 바닐라라떼 | 기본 | HOT | 591 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 바닐라라떼 | 기본 | ICE | 591 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 연유라떼 | 기본 | HOT | 591 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 연유라떼 | 기본 | ICE | 591 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 카라멜마끼아또 | 기본 | HOT | 591 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 카라멜마끼아또 | 기본 | ICE | 591 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 헤이즐넛라떼 | 기본 | HOT | 591 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 헤이즐넛라떼 | 기본 | ICE | 591 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 아이스크림라떼 | 기본 | ICE | 591 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 연유큐브라떼 | 기본 | ICE | 591 | 263.5 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 카페모카 | 기본 | HOT | 591 | 201.2 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 카페모카 | 기본 | ICE | 591 | 201.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 고구마 카페라떼 | 기본 | HOT | 591 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 고구마 카페라떼 | 기본 | ICE | 591 | 186.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 초코라떼 | 기본 | HOT | 591 | 30.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 초코라떼 | 기본 | ICE | 591 | 25.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 얼그레이 초코라떼 | 기본 | HOT | 591 | 60.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 얼그레이 초코라떼 | 기본 | ICE | 591 | 62.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 녹차라떼 | 기본 | HOT | 591 | 85.3 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 녹차라떼 | 기본 | ICE | 591 | 80.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 밀크티 | 기본 | HOT | 591 | 122.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 밀크티 | 기본 | ICE | 591 | 124.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 리얼초코라떼 | 기본 | HOT | 591 | 30.4 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 리얼초코라떼 | 기본 | ICE | 591 | 25.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 체리콕 | 기본 | ICE | 710 | 25.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 자바칩 프라페 | 기본 | ICE | 591 | 20.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 녹차 프라페 | 기본 | ICE | 591 | 106.5 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 망고오렌망 | 기본 | ICE | 591 | 146.8 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 복숭아 아이스티 | 기본 | ICE | 710 | 21.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 석류 아이스티 | 기본 | ICE | 710 | 30.0 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 얼그레이 | 기본 | HOT | 591 | 146.8 | [공식 영양성분표][oozy-nutrition] |
| HS006 | 우지커피 | 얼그레이 | 기본 | ICE | 710 | 293.6 | [공식 영양성분표][oozy-nutrition] |
| HS005 | 백억커피 | 아메리카노 | 기본 | HOT | 380 | 234.33 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 아메리카노 | 기본 | ICE | 473 | 234.33 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 꿀 아메리카노 | 기본 | HOT | 380 | 192.15 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 꿀 아메리카노 | 기본 | ICE | 473 | 192.15 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 바닐라 아메리카노 | 기본 | HOT | 380 | 210.95 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 바닐라 아메리카노 | 기본 | ICE | 473 | 210.95 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 헤이즐넛 아메리카노 | 기본 | HOT | 380 | 234.06 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 헤이즐넛 아메리카노 | 기본 | ICE | 473 | 234.06 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 백억 리치 라떼 | 기본 | HOT | 380 | 213.90 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 백억 리치 라떼 | 기본 | ICE | 473 | 213.90 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 카페라떼 | 기본 | HOT | 380 | 209.22 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 카페라떼 | 기본 | ICE | 473 | 209.22 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 꿀 카페라떼 | 기본 | HOT | 380 | 192.80 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 꿀 카페라떼 | 기본 | ICE | 473 | 192.80 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 바닐라라떼 | 기본 | HOT | 380 | 212.97 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 바닐라라떼 | 기본 | ICE | 473 | 212.97 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 카페모카 | 기본 | HOT | 380 | 207.45 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 카페모카 | 기본 | ICE | 473 | 207.45 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 카라멜마끼아또 | 기본 | HOT | 380 | 190.00 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 카라멜마끼아또 | 기본 | ICE | 473 | 190.00 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 연유라떼 | 기본 | HOT | 380 | 244.19 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 연유라떼 | 기본 | ICE | 473 | 244.19 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 백억커피 | 기본 | HOT | 380 | 203.97 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 백억커피 | 기본 | ICE | 473 | 203.97 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 콜드브루 | 기본 | ICE | 473 | 161.58 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 콜드브루 라떼 | 기본 | ICE | 473 | 151.26 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 콜드브루 연유라떼 | 기본 | ICE | 473 | 149.08 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 디카페인 아메리카노 | 기본 | HOT | 380 | 8.22 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 디카페인 아메리카노 | 기본 | ICE | 473 | 8.22 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 디카페인 꿀 아메리카노 | 기본 | HOT | 380 | 7.15 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 디카페인 꿀 아메리카노 | 기본 | ICE | 473 | 7.15 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 디카페인 바닐라 아메리카노 | 기본 | HOT | 380 | 10.91 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 디카페인 바닐라 아메리카노 | 기본 | ICE | 473 | 10.91 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 디카페인 헤이즐넛 아메리카노 | 기본 | HOT | 380 | 8.51 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 디카페인 헤이즐넛 아메리카노 | 기본 | ICE | 473 | 8.51 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 디카페인 백억 리치 라떼 | 기본 | HOT | 380 | 9.09 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 디카페인 백억 리치 라떼 | 기본 | ICE | 473 | 9.09 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 디카페인 카페라떼 | 기본 | HOT | 380 | 10.91 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 디카페인 카페라떼 | 기본 | ICE | 473 | 10.91 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 디카페인 꿀 카페라떼 | 기본 | HOT | 380 | 5.75 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 디카페인 꿀 카페라떼 | 기본 | ICE | 473 | 5.75 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 디카페인 바닐라라떼 | 기본 | HOT | 380 | 7.88 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 디카페인 바닐라라떼 | 기본 | ICE | 473 | 7.88 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 디카페인 카페모카 | 기본 | HOT | 380 | 6.90 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 디카페인 카페모카 | 기본 | ICE | 473 | 6.90 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 디카페인 카라멜마끼아또 | 기본 | HOT | 380 | 13.61 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 디카페인 카라멜마끼아또 | 기본 | ICE | 473 | 13.61 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 디카페인 연유라떼 | 기본 | HOT | 380 | 14.08 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 디카페인 연유라떼 | 기본 | ICE | 473 | 14.08 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 초코 라떼 | 기본 | HOT | 380 | 13.97 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 초코 라떼 | 기본 | ICE | 473 | 13.97 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 말차 라떼 | 기본 | HOT | 380 | 82.76 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 말차 라떼 | 기본 | ICE | 473 | 82.76 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 민트 초코 라떼 | 기본 | HOT | 380 | 19.84 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 민트 초코 라떼 | 기본 | ICE | 473 | 19.84 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 토피넛 라떼 | 기본 | HOT | 380 | 38.84 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 토피넛 라떼 | 기본 | ICE | 473 | 38.84 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 보성 홍차 밀크티 | 기본 | HOT | 380 | 48.41 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 보성 홍차 밀크티 | 기본 | ICE | 473 | 48.41 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 백억 슈퍼 드링크 | 기본 | ICE | 473 | 105.31 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 백억커피 스무디 | 기본 | ICE | 473 | 149.28 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 초코 스무디 | 기본 | ICE | 473 | 17.27 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 민트초코 스무디 | 기본 | ICE | 473 | 22.16 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 말차 스무디 | 기본 | ICE | 473 | 108.14 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 복숭아 아이스티 | 기본 | ICE | 473 | 24.09 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 아샷추 | 기본 | ICE | 473 | 75.24 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 자몽 허니 블랙티 | 기본 | HOT | 380 | 49.38 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 자몽 허니 블랙티 | 기본 | ICE | 473 | 49.38 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 얼그레이 티 | 기본 | HOT | 380 | 60.05 | [공식 메뉴 영양정보][baekeok-menu] |
| HS005 | 백억커피 | 얼그레이 티 | 기본 | ICE | 473 | 60.05 | [공식 메뉴 영양정보][baekeok-menu] |
| HS008 | 더벤티 | 아메리카노 | Large | HOT | 600 | 168 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 아메리카노 | Large | ICE | 600 | 168 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 아메리카노 | Jumbo | ICE | 960 | 336 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 카페라떼 | Large | HOT | 600 | 266 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 카페라떼 | Large | ICE | 600 | 266 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 카페라떼 | Jumbo | ICE | 960 | 532 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 오트카페라떼 | Large | HOT | 600 | 266 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 오트카페라떼 | Large | ICE | 600 | 266 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 오트카페라떼 | Jumbo | ICE | 960 | 532 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 바닐라딥라떼 | Large | HOT | 600 | 266 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 바닐라딥라떼 | Large | ICE | 600 | 266 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 바닐라딥라떼 | Jumbo | ICE | 960 | 532 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 헤이즐넛딥라떼 | Large | HOT | 600 | 266 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 헤이즐넛딥라떼 | Large | ICE | 600 | 266 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 헤이즐넛딥라떼 | Jumbo | ICE | 960 | 532 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 카라멜마끼아또 | Large | HOT | 600 | 266 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 카라멜마끼아또 | Large | ICE | 600 | 266 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 카라멜마끼아또 | Jumbo | ICE | 960 | 532 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 믹스커피 | Large | HOT | 600 | 134 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 믹스커피 | Large | ICE | 600 | 134 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 믹스커피 | Jumbo | ICE | 960 | 202 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 토피넛라떼 | Large | HOT | 600 | 10 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 토피넛라떼 | Large | ICE | 600 | 10 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 토피넛라떼 | Jumbo | ICE | 960 | 17 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 연유라떼 | Large | HOT | 600 | 266 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 연유라떼 | Large | ICE | 600 | 266 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 연유라떼 | Jumbo | ICE | 960 | 532 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 카페모카 | Large | HOT | 600 | 273 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 카페모카 | Large | ICE | 600 | 273 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 카페모카 | Jumbo | ICE | 960 | 544 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 코코넛라떼 | Large | HOT | 600 | 266 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 코코넛라떼 | Large | ICE | 600 | 266 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 코코넛라떼 | Jumbo | ICE | 960 | 532 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 콜드브루 | Large | ICE | 600 | 222 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 콜드브루 | Jumbo | ICE | 960 | 381 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 콜드브루라떼 | Large | ICE | 600 | 222 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 콜드브루라떼 | Jumbo | ICE | 960 | 381 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 바닐라크림 콜드브루 | Large | ICE | 600 | 191 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 바닐라크림 콜드브루 | Jumbo | ICE | 960 | 318 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 헤이즐넛크림 콜드브루 | Large | ICE | 600 | 191 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 헤이즐넛크림 콜드브루 | Jumbo | ICE | 960 | 318 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 아인슈페너 | Medium | ICE | 420 | 266 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 아인슈페너 | Large | ICE | 600 | 532 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 말차 아인슈페너 | Medium | ICE | 420 | 23 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 말차 아인슈페너 | Large | ICE | 600 | 46 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 말차라떼 | Large | HOT | 600 | 69 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 말차라떼 | Large | ICE | 600 | 69 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 말차라떼 | Jumbo | ICE | 960 | 115 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 로얄밀크티 | Large | HOT | 600 | 41 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 로얄밀크티 | Large | ICE | 600 | 41 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 로얄밀크티 | Jumbo | ICE | 960 | 68 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 초코라떼 | Large | HOT | 600 | 10 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 초코라떼 | Large | ICE | 600 | 10 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 초코라떼 | Jumbo | ICE | 960 | 17 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 멜팅초코 | Large | HOT | 600 | 10 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 멜팅초코 | Large | ICE | 600 | 10 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 멜팅초코 | Jumbo | ICE | 960 | 13 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 복숭아아이스티 | Large | ICE | 600 | 20 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 복숭아아이스티 | Jumbo | ICE | 960 | 32 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 자몽허니블랙티 | Large | HOT | 600 | 16 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 자몽허니블랙티 | Large | ICE | 600 | 16 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 자몽허니블랙티 | Jumbo | ICE | 960 | 32 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 초코 쉐이크 | Large | ICE | 600 | 10 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 초코 쉐이크 | Jumbo | ICE | 960 | 17 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 에스프레소 쉐이크 | Large | ICE | 600 | 266 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 에스프레소 쉐이크 | Jumbo | ICE | 960 | 532 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 자바칩 프라페 | Large | ICE | 600 | 30 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 자바칩 프라페 | Jumbo | ICE | 960 | 45 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 코코넛커피프라페 | Large | ICE | 600 | 26 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 코코넛커피프라페 | Jumbo | ICE | 960 | 53 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 말차프라페 | Large | ICE | 600 | 72 | [공식 상시메뉴 영양성분표][venti-nutrition] |
| HS008 | 더벤티 | 말차프라페 | Jumbo | ICE | 960 | 145 | [공식 상시메뉴 영양성분표][venti-nutrition] |

`기본`은 초기 데이터의 사이즈 이름이다. 표의 용량은 브랜드 공시 기준이며, 스타벅스는 Tall의 표준 제공량을 사용했다. 매장별 실측 용량은 확인하지 않았다. 샷 추가나 공식 함량이 확인되지 않은 옵션은 [카페인 API 명세](caffeine-intake-api.md)에 따라 함량 미확인(`null`)으로 처리한다.

- 메가MGC커피는 공식 전체 메뉴의 음료 상세 표기값을 사용했다. 전체 메뉴와 별도로 검색되는 카테고리 페이지의 일부 값이 달랐다. 예를 들어 아이스 카페라떼는 전체 메뉴에서 236.0mg, 카테고리 페이지에서 199.1mg으로 확인됐다. [공식 전체 메뉴][mega-menu-6] · [공식 카테고리 메뉴][mega-category]
- 초기 데이터의 `콜드브루`, `로얄밀크티`, `디카페인 콜드브루`, `디카페인 콜드브루 라떼`는 각각 공식 메뉴의 `콜드브루오리지널`, `로얄밀크티라떼`, `콜드브루디카페인`, `콜드브루디카페인라떼`에 대응시켰다. [공식 메뉴 4][mega-menu-4] · [공식 메뉴 5][mega-menu-5] · [공식 메뉴 6][mega-menu-6] · [공식 메뉴 7][mega-menu-7]
- 녹차라떼는 원료 전환 기간에 해당한다. 표에는 기본 영양정보 값을 적었다. 공식 안내의 변경 원료 기준은 HOT 82.9mg, ICE 94.2mg이고, 행신역점의 사용 원료는 확인하지 않았다. [공식 메뉴][mega-menu-5]
- 헛개리카노 HOT의 공식 전체 메뉴에는 카페인 단위가 `g`로 표기돼 있어 수록을 보류했다. [공식 메뉴][mega-menu-2]
- 스타벅스 행신역점은 공식 영양표에서 함량을 확인한 Tall 옵션을 수록했다. Short·Grande·Venti의 함량은 별도 확인이 필요하다. `딸기 아사이 레모네이드`는 공식 메뉴의 `딸기 아사이 레모네이드 스타벅스 리프레셔`에 대응시켰다. [스타벅스 공식 영양정보][starbucks-list]
- 투썸플레이스 행신역점은 투썸하트 제품별 영양정보에서 온도와 사이즈를 선택해 표시된 값을 사용했다. 원두 선택이 있는 에스프레소 음료는 블랙그라운드 기준이다. 아메리카노는 아로마노트로 바꾸면 Regular 214mg, Large 321mg으로 안내된다. [아메리카노 공식 영양정보][twosome-10100001]
- 아이스 카페 모카 Large는 해당 옵션의 영양표에 표시된 219mg을 수록했다. 같은 페이지의 제품 설명에서는 온도 구분 없이 Large 255mg으로 안내된다. 카푸치노는 공식 영양표에 HOT만 표시돼 초기 데이터의 ICE 옵션을 보류했다. [카페 모카 공식 영양정보][twosome-10100005] · [카푸치노 공식 영양정보][twosome-cappuccino]
- 초기 데이터의 `아샷추 (피치)`, `아이스티 (피치)`, `밀크티 쉐이크`는 공식 메뉴의 `피치 아샷추`, `피치 아이스티`, `로얄 밀크티 쉐이크`에 대응시켰다. [피치 아샷추][twosome-10191950] · [피치 아이스티][twosome-10201896] · [로얄 밀크티 쉐이크][twosome-10302854]
- 컴포즈커피 고양행신점은 공식 상세 페이지의 `H-`와 `I-`를 각각 HOT과 ICE로 대응시켰다. 빅포즈는 별도 제품 상세의 용량과 카페인 함량을 사용했다. [일반 아이스 카페라떼][compose-303762] · [빅포즈 아이스 카페라떼][compose-303802]
- 초기 데이터의 `카라멜마끼아또`는 공식 메뉴의 `캬라멜마끼아또`, `복숭아티`는 복숭아가 표시된 `아이스티`에 대응시켰다. [캬라멜마끼아또][compose-303782] · [아이스티][compose-304004]
- 우지커피 행신역점은 2026년 11월 본사 영양성분표를 사용했다. 표의 용량은 공시된 컵 사이즈를 미국 액량 온스 기준으로 환산해 반올림한 값이다. 10oz는 약 296mL, 20oz는 약 591mL, 24oz는 약 710mL, 32oz는 약 946mL다. 초기 데이터의 `아메리터 1L`는 공식 영양성분표의 `아메리터` ICE 32oz에 대응시켰다. 일반 메뉴에 사이즈가 여러 개 있으면 초기 데이터의 `기본`에 작은 기본 컵 옵션을 연결했다. [공식 영양성분 안내][oozy-nutrition]
- 우지커피 공시표에서 0mg인 메뉴는 이 표의 카페인 함유 음료 집계에서 제외했다. `말차콜드브루 라떼`와 `더블커피칩 프라페` 등은 공시표에서 동일 메뉴인지 확인되지 않아 수록을 보류했다. [공식 영양성분 안내][oozy-nutrition]
- 백억커피 행신점은 공식 메뉴에서 제품별 영양정보에 표시된 HOT·ICED 값을 사용했다. 확인한 기본 용량은 HOT 380mL, ICE 473mL다. 초기 데이터의 `콜드브루 연유라떼`는 공식 메뉴의 `연유 콜드브루 라떼`에 대응시켰다. 1L 제품과 HOT 콜드브루는 해당 용량이나 온도의 공식 카페인 함량을 확인하지 못해 수록을 보류했다. [백억커피 공식 메뉴][baekeok-menu]
- 더벤티 행신역점은 2026년 11월 27일자 공지 첨부 PDF의 첫 페이지에 실린 상시메뉴 영양성분표를 사용했다. 해당 페이지의 업데이트 표기는 2026년 10월 14일이다. 공식 제공량을 기준으로 Medium 420mL, Large 600mL, Jumbo 960mL를 연결했다. 초기 데이터의 `자몽허니블랙티`는 공시표의 `자몽허니블랙블렌딩티`에 대응시켰다. [더벤티 공식 영양성분 공지][venti-nutrition]
- 원두를 선택할 수 있는 음료는 공시표에 기록된 원두의 함량을 사용했다. 아메리카노는 시그니처 로스트, 카페라떼는 다크 로스트 기준이다. 카페라떼 상품 상세에는 라지 2샷 기준으로 시그니처 168mg, 다크 266mg이 안내돼 있다. [공식 영양성분 공지][venti-nutrition] · [카페라떼 공식 메뉴][venti-latte]

[paik-coffee]: https://paikdabang.com/menu/menu_coffee/
[paik-drink]: https://paikdabang.com/menu/menu_drink/
[mega-menu-2]: https://www.mega-mgccoffee.com/menu/menu.php?page=2
[mega-menu-3]: https://www.mega-mgccoffee.com/menu/menu.php?page=3
[mega-menu-4]: https://www.mega-mgccoffee.com/menu/menu.php?page=4
[mega-menu-5]: https://www.mega-mgccoffee.com/menu/menu.php?page=5
[mega-menu-6]: https://www.mega-mgccoffee.com/menu/menu.php?page=6
[mega-menu-7]: https://www.mega-mgccoffee.com/menu/menu.php?page=7
[mega-menu-8]: https://www.mega-mgccoffee.com/menu/menu.php?page=8
[mega-menu-9]: https://www.mega-mgccoffee.com/menu/menu.php?page=9
[mega-category]: https://www.mega-mgccoffee.com/menu/menu.php?category=1&menu_category1=1&menu_category2=1&page=2
[starbucks-americano]: https://www.starbucks.co.kr/menu/drink_view.do?product_cd=110563
[starbucks-list]: https://www.starbucks.co.kr/menu/drink_list.do
[starbucks-menu]: https://www.starbucks.co.kr/menu/drink_list.do?CATE_CD=product_cate0011
[starbucks-latte]: https://www.starbucks.co.kr/menu/drink_view.do?product_cd=41
[starbucks-grapefruit-tea]: https://www.starbucks.co.kr/menu/drink_view.do?product_cd=9200000000190
[twosome-10100001]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10100001
[twosome-10100002]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10100002
[twosome-10100004]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10100004
[twosome-10100005]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10100005
[twosome-10100007]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10100007
[twosome-10100017]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10100017
[twosome-10192139]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10192139
[twosome-10100009]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10100009
[twosome-10100008]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10100008
[twosome-10191950]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10191950
[twosome-10100021]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10100021
[twosome-10100022]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10100022
[twosome-10192129]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10192129
[twosome-10191489]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10191489
[twosome-10192140]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10192140
[twosome-10201896]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10201896
[twosome-10200027]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10200027
[twosome-10200028]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10200028
[twosome-10200034]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10200034
[twosome-10200033]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10200033
[twosome-10200029]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10200029
[twosome-10200030]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10200030
[twosome-10302336]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10302336
[twosome-10302854]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10302854
[twosome-10300036]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10300036
[twosome-cappuccino]: https://mo.twosome.co.kr/mn/menuInfoDetail.do?menuCd=10100003
[compose-303751]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303751
[compose-303753]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303753
[compose-303758]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303758
[compose-303760]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303760
[compose-303762]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303762
[compose-303802]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303802
[compose-303749]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303749
[compose-303764]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303764
[compose-303766]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303766
[compose-303768]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303768
[compose-303804]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303804
[compose-303770]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303770
[compose-303772]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303772
[compose-303806]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303806
[compose-303780]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303780
[compose-303782]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303782
[compose-303784]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303784
[compose-303786]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303786
[compose-303798]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303798
[compose-303800]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303800
[compose-303774]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303774
[compose-303776]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303776
[compose-303808]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303808
[compose-303778]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303778
[compose-303788]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303788
[compose-303826]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303826
[compose-303828]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303828
[compose-303830]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303830
[compose-303832]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303832
[compose-303842]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303842
[compose-303844]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303844
[compose-303846]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303846
[compose-303834]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303834
[compose-303836]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303836
[compose-303838]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303838
[compose-303840]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303840
[compose-303878]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303365&item_srl=303878
[compose-303880]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303365&item_srl=303880
[compose-303886]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303365&item_srl=303886
[compose-303888]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303365&item_srl=303888
[compose-303890]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303365&item_srl=303890
[compose-303892]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303365&item_srl=303892
[compose-303894]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303365&item_srl=303894
[compose-303896]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303365&item_srl=303896
[compose-304002]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303369&item_srl=304002
[compose-304004]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303369&item_srl=304004
[compose-304006]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303369&item_srl=304006
[compose-304024]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303369&item_srl=304024
[compose-304026]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303369&item_srl=304026
[compose-304020]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303369&item_srl=304020
[compose-304022]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303369&item_srl=304022
[compose-303992]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303369&item_srl=303992
[compose-303996]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303369&item_srl=303996
[compose-303994]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303369&item_srl=303994
[compose-303998]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303369&item_srl=303998
[compose-303958]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303366&item_srl=303958
[compose-303962]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303366&item_srl=303962
[compose-303960]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303366&item_srl=303960
[compose-303950]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303367&item_srl=303950
[compose-303822]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303364&item_srl=303822
[compose-303956]: https://composecoffee.com/index.php?mid=compose&act=dispCafemenuGalleryItem&category_srl=303366&item_srl=303956
[oozy-nutrition]: https://oozycoffee.com/83/?bmode=view&idx=18209046
[baekeok-menu]: https://10billioncoffee.co.kr/menu
[venti-nutrition]: https://www.theventi.co.kr/new2022/news/notice.html?bmain=view&uid=46
[venti-latte]: https://www.theventi.co.kr/new2022/menu/all-view.new.html?uid=363
