/*!
 * 트립킷(TripKit) 계산 로직
 * UI와 분리된 순수 함수 모음. 브라우저에서는 window.TripKitCalc,
 * Node에서는 require()로 쓸 수 있다.
 */
(function (root, factory) {
  "use strict";
  if (typeof module === "object" && module.exports) {
    module.exports = factory();
  } else {
    root.TripKitCalc = factory();
  }
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  /* ---------------- 기본값 ---------------- */
  /* rates는 "1단위당 원화" 값이다. (100엔=920원이면 JPY: 9.2) */
  var DEFAULT_RATES = { KRW: 1, JPY: 9.2, USD: 1380, TWD: 43, EUR: 1490, THB: 39, VND: 0.055 };
  var CURRENCY_ORDER = ["KRW", "JPY", "USD", "TWD", "EUR", "THB", "VND"];
  var CURRENCY_INFO = {
    KRW: { symbol: "₩", name: "대한민국 원", unit: 1 },
    JPY: { symbol: "¥", name: "일본 엔", unit: 100 },
    USD: { symbol: "$", name: "미국 달러", unit: 1 },
    TWD: { symbol: "NT$", name: "대만 달러", unit: 1 },
    EUR: { symbol: "€", name: "유로", unit: 1 },
    THB: { symbol: "฿", name: "태국 바트", unit: 1 },
    VND: { symbol: "₫", name: "베트남 동", unit: 100 }
  };
  var DUTY_LIMIT_USD = 800;
  var MAX_RATE = 1000000;
  var MAX_TRIPS = 20;
  var DEFAULT_MEMBERS = ["나", "친구 1", "친구 2"];

  var CATEGORIES = [
    { id: "food", name: "식비", emoji: "🍜" },
    { id: "transport", name: "교통", emoji: "🚕" },
    { id: "stay", name: "숙소", emoji: "🏨" },
    { id: "shop", name: "쇼핑", emoji: "🛍️" },
    { id: "ticket", name: "관광·입장", emoji: "🎫" },
    { id: "etc", name: "기타", emoji: "🧾" }
  ];

  /* 여행지 원터치 프리셋 — 누르면 통화·환율·면세 한도·현지 안내가 한 번에 맞춰진다.
     rates는 "1단위당 원화" 기본값이며, 이미 실시간 환율을 받아 두었으면 앱이 그대로 둔다. */
  var PRESETS = [
    {
      id: "japan",
      name: "일본",
      currency: "JPY",
      dutyLimit: 800,
      rates: { JPY: 9.2 },
      tip: "소비세 10% · 5,000엔 이상 매장에서 텍스프리 · 면세점 구매 $800까지"
    },
    {
      id: "usa",
      name: "미국",
      currency: "USD",
      dutyLimit: 800,
      rates: { USD: 1380 },
      tip: "표시가에 주(州) 판매세 별도 · 식당 팁 18~20% · 면세점 구매 $800까지"
    },
    {
      id: "europe",
      name: "유럽",
      currency: "EUR",
      dutyLimit: 800,
      rates: { EUR: 1490 },
      tip: "부가세 환급 12~15%(Tax Free) · 팁 5~10% · 면세점 구매 $800까지"
    },
    {
      id: "taiwan",
      name: "대만",
      currency: "TWD",
      dutyLimit: 800,
      rates: { TWD: 43 },
      tip: "부가세 5% · 2,000 TWD 이상 환급 · 야시장은 현금 준비"
    },
    {
      id: "thailand",
      name: "태국",
      currency: "THB",
      dutyLimit: 800,
      rates: { THB: 39 },
      tip: "부가세 7% · 2,000 THB 이상 환급 · 팁 20~50바트"
    },
    {
      id: "vietnam",
      name: "베트남",
      currency: "VND",
      dutyLimit: 800,
      rates: { VND: 0.055 },
      tip: "부가세 8~10% · 2,000,000동 이상 환급 · 0이 많은 지폐 주의"
    },
    {
      id: "korea",
      name: "국내",
      currency: "KRW",
      dutyLimit: 800,
      rates: {},
      tip: "팁 없음 · 카드 소액결제가 편해요"
    }
  ];

  /* 30초 코스 — 도시마다 여행 스타일 3가지 코스를 둔다.
     preset은 1/N 정산의 여행지 프리셋 id라서, 프리셋을 고르면 기본 도시를 이어서 맞춘다. */
  var COURSE_STYLES = [
    { id: "food", name: "🍜 맛집·카페" },
    { id: "photo", name: "📸 풍경·인생샷" },
    { id: "night", name: "🌙 야경·한잔" }
  ];

  var COURSE_CITIES = [
    /* 일본 */
    { id: "tokyo", name: "도쿄", flag: "🇯🇵", preset: "japan", span: "2박 3일", note: "도심·라멘·야경" },
    { id: "osaka", name: "오사카", flag: "🇯🇵", preset: "japan", span: "2박 3일", note: "도톤보리 · 쿠시카쓰" },
    { id: "kyoto", name: "교토", flag: "🇯🇵", preset: "japan", span: "2박 3일", note: "가모강 · 정원 · 기온" },
    { id: "fukuoka", name: "후쿠오카", flag: "🇯🇵", preset: "japan", span: "1박 2일", note: "야타이 · 라멘" },
    { id: "matsuyama", name: "마쓰야마", flag: "🇯🇵", preset: "japan", span: "당일", note: "도고 온천 · 도미밥" },
    { id: "takamatsu", name: "다카마쓰", flag: "🇯🇵", preset: "japan", span: "1박 2일", note: "사누키 우동 · 세토내해" },
    /* 미국 */
    { id: "newyork", name: "뉴욕", flag: "🇺🇸", preset: "usa", span: "3박 4일", note: "타임스퀘어 · 공원 · 피자" },
    { id: "losangeles", name: "로스앤젤레스", flag: "🇺🇸", preset: "usa", span: "3박 4일", note: "해변 · 할리우드 · 타코" },
    /* 유럽 */
    { id: "paris", name: "파리", flag: "🇫🇷", preset: "europe", span: "3박 4일", note: "미술관 · 센강 · 카페" },
    { id: "london", name: "런던", flag: "🇬🇧", preset: "europe", span: "3박 4일", note: "박물관 · 템스 · 펍" },
    { id: "barcelona", name: "바르셀로나", flag: "🇪🇸", preset: "europe", span: "3박 4일", note: "가우디 · 해변 · 타파스" },
    /* 대만 */
    { id: "taipei", name: "타이베이", flag: "🇹🇼", preset: "taiwan", span: "2박 3일", note: "야시장 · 온천 · 야경" },
    /* 태국 */
    { id: "bangkok", name: "방콕", flag: "🇹🇭", preset: "thailand", span: "2박 3일", note: "사원 · 야시장 · 루프탑" },
    /* 베트남 */
    { id: "danang", name: "다낭", flag: "🇻🇳", preset: "vietnam", span: "2박 3일", note: "바다 · 호이안 · 야시장" },
    { id: "hochiminh", name: "호찌민", flag: "🇻🇳", preset: "vietnam", span: "2박 3일", note: "카페 · 시장 · 루프탑" },
    /* 국내 */
    { id: "seoul", name: "서울", flag: "🇰🇷", preset: "korea", span: "당일", note: "궁 · 시장 · 야경" },
    { id: "busan", name: "부산", flag: "🌉", preset: "korea", span: "1박 2일", note: "바다 · 시장" },
    { id: "jeju", name: "제주", flag: "🍊", preset: "korea", span: "2박 3일", note: "바다 · 오름 · 감귤" },
    { id: "gangneung", name: "강릉", flag: "🌊", preset: "korea", span: "당일", note: "바다 · 커피거리" },
    { id: "gyeongju", name: "경주", flag: "🏛️", preset: "korea", span: "1박 2일", note: "야경 · 한옥" }
  ];

  var COURSES = {
    tokyo: {
      food: [
        { t: "11:00", n: "도요스 시장 스시", d: "아침 시장 안 스시집에서 첫 끼" },
        { t: "14:30", n: "하라주쿠 카페", d: "오모테산도 골목 구경하며 디저트" },
        { t: "19:00", n: "오모이데요코초", d: "신주쿠 골목 야키토리와 한잔" }
      ],
      photo: [
        { t: "09:30", n: "메이지 신궁", d: "도심 숲 참배길 산책" },
        { t: "13:00", n: "시부야 스크램블", d: "교차로 위에서 내려다보는 인파" },
        { t: "17:00", n: "도쿄타워", d: "해 질 녘 전망대에서 시내 한 컷" }
      ],
      night: [
        { t: "19:30", n: "시부야 스카이", d: "옥상에서 보는 도쿄 야경" },
        { t: "21:30", n: "신주쿠 골든가이", d: "6평 골목 술집 골목" }
      ]
    },
    osaka: {
      food: [
        { t: "11:30", n: "신세카이 쿠시카쓰", d: "소스 두 번 찍기 금지, 그 맛" },
        { t: "14:00", n: "구로몬 시장", d: "참치·우니·타코야키 먹거리" },
        { t: "19:00", n: "도톤보리", d: "타코야키와 오코노미야키" }
      ],
      photo: [
        { t: "10:00", n: "오사카성", d: "성 앞 광장과 해자 산책" },
        { t: "14:00", n: "우메다 공중정원", d: "건물 사이로 열린 하늘 전망" },
        { t: "17:00", n: "아베노 하루카스", d: "해 질 녘 300m 전망대" }
      ],
      night: [
        { t: "19:00", n: "도톤보리 글리코상", d: "오사카 야경의 기본 인증샷" },
        { t: "21:30", n: "우라난바 골목", d: "관광객 적은 술집 골목" }
      ]
    },
    kyoto: {
      food: [
        { t: "10:30", n: "니시키 시장", d: "교토 절임·타마고야키 먹거리" },
        { t: "13:30", n: "우지 말차 디저트", d: "녹차 파르페와 말차 한 잔" },
        { t: "18:30", n: "기온 오반자이", d: "카운터 작은 접시 요리" }
      ],
      photo: [
        { t: "09:00", n: "후시미 이나리", d: "사람 적은 오전에 도리이 터널" },
        { t: "13:00", n: "아라시야마 대나무숲", d: "죽림길과 도게쓰교" },
        { t: "17:00", n: "기요미즈데라", d: "무대에서 보는 교토 시내 노을" }
      ],
      night: [
        { t: "19:30", n: "가모강 산책", d: "기온 거리와 강변 야경" },
        { t: "21:00", n: "폰토초 골목", d: "작은 술집이 늘어선 골목" }
      ]
    },
    fukuoka: {
      food: [
        { t: "11:00", n: "하카타 이치란 본점", d: "돈코츠 라멘 한 그릇으로 시작" },
        { t: "14:30", n: "야나기바시 멘타이코", d: "명란 먹거리 골목 구경" },
        { t: "19:00", n: "나카스 야타이", d: "강변 포장마차에서 하카타 야키토리" }
      ],
      photo: [
        { t: "10:00", n: "오호리 공원", d: "호수 둘레 산책과 보트" },
        { t: "14:00", n: "모모치 해변", d: "후쿠오카 타워가 한 컷에" },
        { t: "17:30", n: "후쿠오카 타워", d: "해 질 녘 바다 전망대" }
      ],
      night: [
        { t: "19:30", n: "나카스 야타이 거리", d: "포장마차 10여 곳 중 골라 앉기" },
        { t: "22:00", n: "텐진 이자카야", d: "2차로 가볍게 한잔" }
      ]
    },
    matsuyama: {
      food: [
        { t: "10:30", n: "도미밥 아키요시", d: "우와지마식 도미덮밥으로 첫 끼" },
        { t: "13:00", n: "오카이도 상점가", d: "수도꼭지에서 나오는 귤주스 한 잔" },
        { t: "16:30", n: "도고 온천 본관", d: "온천욕 뒤 봇짱 경단 간식" },
        { t: "19:30", n: "로바다야키 야키토리", d: "시내 이자카야에서 마무리" }
      ],
      photo: [
        { t: "10:00", n: "마쓰야마 성", d: "리프트 타고 성곽에서 시내 전망" },
        { t: "13:30", n: "반스이소", d: "봇짱 열차와 바다가 같이 담기는 곳" },
        { t: "16:30", n: "시모나다역", d: "바로 옆이 바다인 무인역 노을" }
      ],
      night: [
        { t: "18:00", n: "도고 온천 상점가", d: "유카타 입고 골목 산책" },
        { t: "20:00", n: "마쓰야마 시내 이자카야", d: "현지 사케와 안키모 한 접시" }
      ]
    },
    takamatsu: {
      food: [
        { t: "10:00", n: "바카이치다이", d: "버터 가마타마 사누키 우동" },
        { t: "13:30", n: "기타하마 앨리", d: "항구 창고 개조 카페에서 디저트" },
        { t: "18:30", n: "이치카쿠", d: "다카마쓰 명물 뼈붙은 닭구이" }
      ],
      photo: [
        { t: "09:30", n: "리쓰린 공원", d: "세토내해 배경 일본 정원과 말차" },
        { t: "13:00", n: "메기지마", d: "페리 20분, 세토내해 바다 산책" },
        { t: "17:30", n: "선포트 다카마쓰", d: "붉은 유리 등대와 야경" }
      ],
      night: [
        { t: "19:00", n: "기타하마 앨리", d: "골목마다 작은 술집이 이어지는 곳" },
        { t: "21:00", n: "다카마쓰 야키토리 골목", d: "현지인 가득한 닭구이 골목" }
      ]
    },
    newyork: {
      food: [
        { t: "11:00", n: "브루클린 피자", d: "조각 피자 한 판으로 가볍게" },
        { t: "14:30", n: "첼시 마켓", d: "창고 시장에서 타코·디저트" },
        { t: "19:00", n: "이스트빌리지 델리", d: "뉴욕식 델리 샌드위치" },
        { t: "09:00", n: "브루클린 베이글 브런치", d: "체크아웃 뒤 마지막 뉴욕 아침", day: 4 },
        { t: "12:30", n: "공항 가기 전 피자 한 조각", d: "뉴욕 피자로 여행 마무리", day: 4 }
      ],
      photo: [
        { t: "09:30", n: "센트럴파크", d: "호수와 스카이라인을 함께 담기" },
        { t: "13:00", n: "브루클린 브리지", d: "다리 위에서 맨해튼 스카이라인" },
        { t: "17:00", n: "탑오브더락", d: "해 질 녘 70층 전망대" },
        { t: "09:30", n: "덤보 거리 마지막 한 컷", d: "브루클린 다리와 맨해튼을 배경으로", day: 4 },
        { t: "12:00", n: "브루클린 하이츠 산책", d: "체크아웃 뒤 강변 산책로 한 바퀴", day: 4 }
      ],
      night: [
        { t: "19:30", n: "타임스퀘어", d: "전광판 불빛 아래 한 바퀴" },
        { t: "21:30", n: "그리니치빌리지 재즈바", d: "작은 클럽 라이브" },
        { t: "10:00", n: "센트럴파크 마지막 산책", d: "출국 전 여유롭게 공원 한 바퀴", day: 4 },
        { t: "13:00", n: "브루클린 양조장 견학", d: "출국 전 가볍게 맥주 한 잔", day: 4 }
      ]
    },
    losangeles: {
      food: [
        { t: "11:00", n: "그랜드 센트럴 마켓", d: "다운타운 푸드홀에서 점심" },
        { t: "14:30", n: "베니스 비치 카페", d: "보드워크 구경하며 커피" },
        { t: "19:00", n: "타코 트럭", d: "현지인이 줄 서는 길거리 타코" },
        { t: "09:00", n: "멜로즈 파머스 마켓", d: "체크아웃 뒤 신선한 과일과 커피", day: 4 },
        { t: "12:30", n: "인앤아웃 버거", d: "공항 가기 전 LA 마지막 한 끼", day: 4 }
      ],
      photo: [
        { t: "10:00", n: "그리피스 천문대", d: "할리우드 사인과 시내 전망" },
        { t: "14:00", n: "산타모니카 피어", d: "관람차와 넓은 해변" },
        { t: "17:30", n: "말리부 노을", d: "태평양으로 지는 해" },
        { t: "09:30", n: "멀홀랜드 드라이브", d: "체크아웃 뒤 전망대 도로 한 바퀴", day: 4 },
        { t: "12:00", n: "베니스 운하 산책", d: "조용한 운하 주택가 한 바퀴", day: 4 }
      ],
      night: [
        { t: "19:30", n: "할리우드대로", d: "명예의 거리 야경 산책" },
        { t: "21:00", n: "루프탑 바", d: "다운타운 스카이라인 한잔" },
        { t: "10:00", n: "산타모니카 부두 아침", d: "출국 전 바다 바람 한 번", day: 4 },
        { t: "12:30", n: "베니스 보드워크", d: "마지막 기념품 쇼핑", day: 4 }
      ]
    },
    paris: {
      food: [
        { t: "10:30", n: "마레 지구 브런치", d: "골목 카페에서 크루아상과 커피" },
        { t: "14:00", n: "생제르맹 카페", d: "테라스에서 사람 구경" },
        { t: "19:00", n: "비스트로 저녁", d: "스테이크 프리트 한 접시" },
        { t: "09:00", n: "몽토르게이 시장", d: "체크아웃 뒤 치즈와 빵으로 아침", day: 4 },
        { t: "12:30", n: "뤽상부르 공원 피크닉", d: "바게트 사서 공항 전 한 끼", day: 4 }
      ],
      photo: [
        { t: "09:30", n: "트로카데로", d: "에펠탑이 한 장에 담기는 자리" },
        { t: "13:00", n: "루브르 박물관", d: "유리 피라미드와 명작 산책" },
        { t: "17:30", n: "센강 노을", d: "퐁뇌프 다리에서 노을" },
        { t: "09:30", n: "생마르탱 운하", d: "체크아웃 뒤 조용한 운하 산책", day: 4 },
        { t: "12:00", n: "팔레 루아얄 정원", d: "마지막 파리 한 컷", day: 4 }
      ],
      night: [
        { t: "19:30", n: "센강 유람선", d: "불 켜진 다리와 에펠탑" },
        { t: "21:30", n: "몽마르트르", d: "사크레쾨르 앞 파리 야경" },
        { t: "10:00", n: "생쉬피스 광장", d: "출국 전 파리 시민처럼 아침", day: 4 },
        { t: "12:30", n: "라틴 지구 서점 구경", d: "영어책 모서리와 기념 엽서", day: 4 }
      ]
    },
    london: {
      food: [
        { t: "11:00", n: "보로 마켓", d: "치즈·빵·길거리 음식 투어" },
        { t: "14:30", n: "소호 카페", d: "쇼핑 골목 사이 애프터눈 티" },
        { t: "19:00", n: "템스 강변 펍", d: "피시앤칩스에 맥주 한 파인트" },
        { t: "09:00", n: "브릭 레인 베이글", d: "체크아웃 뒤 유명 베이글 가게 아침", day: 4 },
        { t: "12:30", n: "차이나타운 딤섬", d: "공항 가기 전 든든한 점심", day: 4 }
      ],
      photo: [
        { t: "09:30", n: "타워브리지", d: "템스강과 다리를 한 컷에" },
        { t: "13:00", n: "대영박물관", d: "무료 입장, 로제타석부터" },
        { t: "17:00", n: "사우스뱅크", d: "런던아이와 강변 노을" },
        { t: "09:30", n: "노팅힐 파스텔 거리", d: "체크아웃 뒤 알록달록 집들 사이 한 컷", day: 4 },
        { t: "12:00", n: "리젠츠 운하 산책", d: "물가를 따라 여유로운 마무리", day: 4 }
      ],
      night: [
        { t: "19:30", n: "웨스트엔드", d: "뮤지컬 극장가 불빛" },
        { t: "21:30", n: "캠던 펍", d: "라이브 음악 있는 동네 펍" },
        { t: "10:00", n: "버로우 마켓", d: "출국 전 시장 구경과 커피", day: 4 },
        { t: "13:00", n: "사우스뱅크 마지막 한 잔", d: "템스강 보며 펍에서 맥주 한 파인트", day: 4 }
      ]
    },
    barcelona: {
      food: [
        { t: "11:00", n: "보케리아 시장", d: "하몽·올리브·주스 한 잔" },
        { t: "14:30", n: "해변 파에야", d: "바르셀로네타 앞 파에야 점심" },
        { t: "19:30", n: "타파스 바", d: "한 접시씩 골라 먹는 저녁" },
        { t: "09:00", n: "산타카테리나 시장", d: "체크아웃 뒤 현지 시장 아침", day: 4 },
        { t: "12:30", n: "산 미겔 시장 점심", d: "타파스 몇 접시로 공항 전 한 끼", day: 4 }
      ],
      photo: [
        { t: "09:30", n: "사그라다 파밀리아", d: "오전 빛이 좋은 가우디 성당" },
        { t: "13:00", n: "구엘 공원", d: "모자이크 곡선과 시내 전망" },
        { t: "17:30", n: "몬주익", d: "항구와 시내가 내려다보이는 노을" },
        { t: "09:30", n: "보른 지구 골목", d: "체크아웃 뒤 구시가지 산책", day: 4 },
        { t: "12:00", n: "시우타데야 공원", d: "분수 앞에서 마지막 한 컷", day: 4 }
      ],
      night: [
        { t: "19:30", n: "고딕 지구", d: "좁은 골목과 성당 야경" },
        { t: "21:30", n: "바르셀로네타 해변", d: "밤 바다와 해변 바" },
        { t: "10:00", n: "라 람블라 아침 산책", d: "출국 전 한적한 대로", day: 4 },
        { t: "12:30", n: "산타마리아 델 마르", d: "바다 마을 골목과 마지막 점심", day: 4 }
      ]
    },
    taipei: {
      food: [
        { t: "11:00", n: "딘타이펑", d: "샤오롱바오 한 바구니로 시작" },
        { t: "14:30", n: "시먼딩 망고빙수", d: "더위 식히는 대만 디저트" },
        { t: "19:00", n: "스린 야시장", d: "치킨·버블티·오징어구이" }
      ],
      photo: [
        { t: "10:00", n: "타이베이 101", d: "89층 전망대에서 시내 한 컷" },
        { t: "14:00", n: "지우펀", d: "산비탈 골목과 홍등" },
        { t: "17:30", n: "샹산", d: "101이 보이는 노을 명소" }
      ],
      night: [
        { t: "19:30", n: "스린 야시장", d: "야시장 먹거리 한 바퀴" },
        { t: "21:30", n: "시먼딩", d: "네온 거리 야경 산책" }
      ]
    },
    bangkok: {
      food: [
        { t: "11:00", n: "팟타이 노점", d: "왓포 근처 노점 팟타이" },
        { t: "14:30", n: "아이콘시암 카페", d: "강변 몰에서 망고 스티키라이스" },
        { t: "19:00", n: "야오와랏 차이나타운", d: "길거리 해산물과 맥주" }
      ],
      photo: [
        { t: "09:30", n: "왓아룬", d: "차오프라야강 건너 새벽 사원" },
        { t: "13:00", n: "왓포", d: "누워 있는 와불상" },
        { t: "17:30", n: "왓사켓 금산", d: "금빛 탑에서 보는 노을" }
      ],
      night: [
        { t: "19:30", n: "짜뚜짝 야시장", d: "주말 저녁에만 열리는 시장" },
        { t: "21:30", n: "루프탑 바", d: "스카이라인 보며 한잔" }
      ]
    },
    danang: {
      food: [
        { t: "10:30", n: "미케 해변 반미", d: "바다 앞에서 반미 하나" },
        { t: "14:00", n: "호이안 카오라우", d: "호이안식 국수 한 그릇" },
        { t: "18:30", n: "한시장 해산물", d: "게·새우 구이에 맥주" }
      ],
      photo: [
        { t: "09:00", n: "오행산", d: "동굴 사원과 전망대" },
        { t: "13:30", n: "호이안 고대도시", d: "노란 벽 골목과 등불" },
        { t: "17:30", n: "미케 해변", d: "동해로 지는 해" }
      ],
      night: [
        { t: "19:30", n: "호이안 등불 야시장", d: "강에 등불 띄우기" },
        { t: "21:00", n: "한강 용다리", d: "주말 불꽃쇼와 야경" }
      ]
    },
    hochiminh: {
      food: [
        { t: "11:00", n: "벤탄시장 쌀국수", d: "시장 안 로컬 쌀국수" },
        { t: "14:30", n: "카페 아파트", d: "옛 아파트가 카페로 바뀐 건물" },
        { t: "19:00", n: "사이공 야시장", d: "먹거리 골목 한 바퀴" }
      ],
      photo: [
        { t: "09:30", n: "통일궁", d: "베트남 현대사의 현장" },
        { t: "13:00", n: "중앙우체국", d: "노트르담 성당과 함께 한 컷" },
        { t: "17:00", n: "랜드마크81", d: "전망대에서 보는 사이강 노을" }
      ],
      night: [
        { t: "19:30", n: "응우옌후에 거리", d: "보행 거리 야경 산책" },
        { t: "21:30", n: "루프탑 바", d: "고층 빌딩 사이 한잔" }
      ]
    },
    seoul: {
      food: [
        { t: "11:00", n: "광장시장", d: "육회·빈대떡에 막걸리" },
        { t: "14:00", n: "익선동 한옥 카페", d: "골목 한옥 개조 카페" },
        { t: "19:00", n: "을지로 노가리골목", d: "노가리와 생맥주" }
      ],
      photo: [
        { t: "10:00", n: "경복궁", d: "수문장 교대식과 북촌 골목" },
        { t: "13:30", n: "남산 N서울타워", d: "케이블카 타고 도시 전망" },
        { t: "17:30", n: "반포 한강공원", d: "달빛무지개분수와 노을" }
      ],
      night: [
        { t: "19:30", n: "을지로 골목", d: "골목 술집 골라 앉기" },
        { t: "21:30", n: "여의도 한강", d: "강변 야경과 치맥" }
      ]
    },
    busan: {
      food: [
        { t: "11:00", n: "해운대 밀면", d: "시원한 밀면으로 시작" },
        { t: "14:00", n: "부평깡통시장", d: "씨앗호떡·어묵·튀김 투어" },
        { t: "18:30", n: "광안리 회센터", d: "회 한 접시에 소주 한잔" }
      ],
      photo: [
        { t: "10:00", n: "감천문화마을", d: "알록달록 골목 오르막 뷰" },
        { t: "13:30", n: "흰여울문화마을", d: "절벽 아래 바다 산책로" },
        { t: "17:30", n: "광안대교", d: "광안리에서 보는 다리 야경" }
      ],
      night: [
        { t: "19:00", n: "광안리 해변 포차", d: "다리 뷰로 한잔" },
        { t: "21:30", n: "서면 술집골목", d: "2차로 부산 로컬 술집" }
      ]
    },
    jeju: {
      food: [
        { t: "11:00", n: "서귀포 올레국수", d: "멸치 육수 국수 한 그릇" },
        { t: "14:30", n: "애월 카페", d: "바다 보이는 창가 자리" },
        { t: "18:30", n: "흑돼지 구이", d: "제주 흑돼지 한 상" }
      ],
      photo: [
        { t: "09:30", n: "성산일출봉", d: "오전에 오르면 사람이 적어요" },
        { t: "13:00", n: "우도", d: "배 15분, 섬 한 바퀴" },
        { t: "17:00", n: "새연교", d: "다리 위에서 보는 노을" }
      ],
      night: [
        { t: "19:30", n: "동문 야시장", d: "고기국수·감귤 디저트" },
        { t: "21:00", n: "애월 바다 카페", d: "밤바다 보며 마무리" }
      ]
    },
    gangneung: {
      food: [
        { t: "10:30", n: "초당 순두부", d: "웨이팅 적은 오전에 짬뽕순두부" },
        { t: "14:00", n: "안목해변 커피거리", d: "바다 보며 드립커피 한 잔" },
        { t: "17:30", n: "강릉 중앙시장", d: "닭강정·배니·어묵고로케" }
      ],
      photo: [
        { t: "10:00", n: "경포호", d: "소나무 숲길 자전거 산책" },
        { t: "13:30", n: "주문진 방파제", d: "파도와 등대가 같이 담기는 자리" },
        { t: "16:30", n: "강문해변 포토존", d: "해 질 녘 하늘 색이 제일 예쁜 때" }
      ],
      night: [
        { t: "19:00", n: "안목해변 야경", d: "카페 창가에서 바다 야경" },
        { t: "21:00", n: "강릉 단오장 막걸리", d: "파전에 막걸리로 마무리" }
      ]
    },
    gyeongju: {
      food: [
        { t: "11:30", n: "황리단길 한옥 브런치", d: "십원빵·찰보리빵 디저트까지" },
        { t: "15:00", n: "황남동 로스터리", d: "기와 뷰 테라스 카페" },
        { t: "19:00", n: "교동 쌈밥", d: "한정식 스타일 저녁" }
      ],
      photo: [
        { t: "10:30", n: "대릉원 천마총", d: "능선과 소나무 숲 포토존" },
        { t: "15:30", n: "첨성대", d: "교촌마을까지 이어지는 산책 코스" },
        { t: "18:30", n: "동궁과 월지", d: "경주 필수 야경, 반영이 예술" }
      ],
      night: [
        { t: "19:30", n: "동궁과 월지 야경", d: "해 진 뒤 조명 켜진 연못" },
        { t: "21:00", n: "황리단길 야식", d: "영업 늦게까지 하는 포차" }
      ]
    }
  };

  /* 프리셋을 고르면 30초 코스의 기본 도시를 이 id로 맞춘다. */
  var PRESET_CITY = {
    japan: "tokyo",
    usa: "newyork",
    europe: "paris",
    taiwan: "taipei",
    thailand: "bangkok",
    vietnam: "danang",
    korea: "seoul"
  };

  function cityById(id) {
    for (var i = 0; i < COURSE_CITIES.length; i += 1) {
      if (COURSE_CITIES[i].id === id) return COURSE_CITIES[i];
    }
    return null;
  }

  function courseStops(cityId, styleId) {
    var city = COURSES[cityId];
    var stops = city && city[styleId];
    return Array.isArray(stops) ? stops : [];
  }

  /* ---------------- 한국어 조사 ---------------- */
  /** 마지막 글자의 받침 번호(ㄱ=1 … ㅎ=27). 받침이 없거나 한글 음절이 아니면 0, ㄹ 받침은 8. */
  function finalConsonant(word) {
    var text = typeof word === "string" ? word.replace(/\s+$/, "") : "";
    if (!text) return 0;
    var code = text.charCodeAt(text.length - 1);
    if (code < 0xac00 || code > 0xd7a3) return 0;
    return (code - 0xac00) % 28;
  }

  /** 마지막 글자에 받침이 있는지. */
  function hasBatchim(word) {
    return finalConsonant(word) !== 0;
  }

  /** 받침에 맞는 조사를 붙인다. 예) withJosa("도쿄", "이에요", "예요") → "도쿄예요" */
  function withJosa(word, afterBatchim, afterVowel) {
    return String(word) + (hasBatchim(word) ? afterBatchim : afterVowel);
  }

  /** ‘으로/로’ — 받침이 없거나 ㄹ 받침이면 ‘로’. 예) withRo("뉴욕") → "뉴욕으로", withRo("서울") → "서울로" */
  function withRo(word) {
    var jong = finalConsonant(word);
    return String(word) + (jong !== 0 && jong !== 8 ? "으로" : "로");
  }

  /** ‘이에요/예요’ — 받침이 있으면 ‘이에요’. 예) withIeyo("방콕") → "방콕이에요", withIeyo("도쿄") → "도쿄예요" */
  function withIeyo(word) {
    return String(word) + (hasBatchim(word) ? "이에요" : "예요");
  }

  /** 여행지 프리셋에 맞는 기본 코스 도시 (없으면 그 프리셋의 첫 도시). */
  function presetCity(presetId) {
    var wanted = PRESET_CITY[presetId];
    var city = cityById(wanted);
    if (city && city.preset === presetId) return city.id;
    for (var i = 0; i < COURSE_CITIES.length; i += 1) {
      if (COURSE_CITIES[i].preset === presetId) return COURSE_CITIES[i].id;
    }
    return "";
  }

  /** 코스 화면의 도시 묶음 — 1/N 정산의 여행지 프리셋 순서를 그대로 따른다. */
  function courseGroups() {
    var groups = [];
    PRESETS.forEach(function (preset) {
      var cities = COURSE_CITIES.filter(function (city) {
        return city.preset === preset.id;
      });
      if (cities.length) groups.push({ preset: preset, cities: cities });
    });
    return groups;
  }

  /** 이 나라 묶음이 코스에 있는지 (접었다 펼 때 잘못된 값 방어). */
  function hasCourseGroup(presetId) {
    if (typeof presetId !== "string" || !presetId) return false;
    for (var i = 0; i < COURSE_CITIES.length; i += 1) {
      if (COURSE_CITIES[i].preset === presetId) return true;
    }
    return false;
  }

  /**
   * 코스 화면 상태를 안전한 모양으로 정리한다.
   * open은 지금 펼쳐 둔 나라 묶음(preset id)이고, ""이면 모두 접힌 상태다.
   * 예전 저장본처럼 open이 없으면 지금 고른 도시가 속한 나라를 펼친다.
   */
  function normalizeCourse(raw) {
    var course = raw && typeof raw === "object" && !Array.isArray(raw) ? raw : {};
    var city = typeof course.city === "string" ? course.city : "";
    if (!cityById(city)) city = "";
    var style = "";
    for (var i = 0; i < COURSE_STYLES.length; i += 1) {
      if (COURSE_STYLES[i].id === course.style) style = COURSE_STYLES[i].id;
    }
    if (!style) style = COURSE_STYLES[0].id;

    var open = typeof course.open === "string" ? course.open : null;
    if (open && !hasCourseGroup(open)) open = null;
    if (open === null) {
      var picked = cityById(city);
      open = picked ? picked.preset : "";
    }
    /* day는 화면에서 고른 일차 필터다. 0이면 전체 보기, 1~MAX_COURSE_DAYS는 그 일차만. */
    var day = Math.round(Number(course.day));
    if (!isFinite(day) || day < 0 || day > MAX_COURSE_DAYS) day = 0;
    /* extraDays는 ‘＋ Day 추가’로 늘린 일차 수 지도(city|style → 일수)다. */
    var extraDays = normalizeCourseDays(course.extraDays);
    return {
      city: city,
      style: style,
      cityPicked: course.cityPicked === true,
      open: open,
      day: day,
      extraDays: extraDays
    };
  }

  /* ---------------- 30초 코스 — 일정 직접 추가·수정 ---------------- */
  var STOP_NAME_MAX = 40;
  var STOP_DESC_MAX = 60;
  var MAX_CUSTOM_STOPS = 12;
  /* 코스 일차 — 도시 기간(span)에서 읽는다. 예: "3박 4일" → Day 1~4, "당일" → Day 1.
     기간을 읽지 못한 도시만 COURSE_DAYS(3일)로 본다. ‘＋ Day 추가’로 더 붙일 수 있어 최대 MAX_COURSE_DAYS까지. */
  var COURSE_DAYS = 3;
  var MAX_COURSE_DAYS = 10;

  /** 도시 기간 글("당일", "2박 3일")에서 일차 수(1~MAX_COURSE_DAYS)를 읽는다. */
  function spanDayCount(span) {
    var text = typeof span === "string" ? span.trim() : "";
    if (!text) return COURSE_DAYS;
    if (text.indexOf("당일") !== -1) return 1;
    var match = /(\d+)\s*일/.exec(text);
    var days = match ? Math.round(Number(match[1])) : 0;
    if (!isFinite(days) || days < 1) return COURSE_DAYS;
    if (days > MAX_COURSE_DAYS) return MAX_COURSE_DAYS;
    return days;
  }

  /** 도시의 기본 일차 수 — 도시 기간에서 읽는다. 모르는 도시는 COURSE_DAYS. */
  function cityDayCount(cityId) {
    var city = cityById(cityId);
    return city ? spanDayCount(city.span) : COURSE_DAYS;
  }

  /** ‘일차 더 추가’ 지도(city|style → 일수)를 안전한 모양으로 정리한다. */
  function normalizeCourseDays(raw) {
    var out = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    Object.keys(raw).forEach(function (key) {
      var parts = key.split("|");
      if (parts.length !== 2) return;
      if (!cityById(parts[0])) return;
      var styleOk = COURSE_STYLES.some(function (style) {
        return style.id === parts[1];
      });
      if (!styleOk) return;
      var days = Math.round(Number(raw[key]));
      if (!isFinite(days) || days < 1) return;
      if (days > MAX_COURSE_DAYS) days = MAX_COURSE_DAYS;
      out[key] = days;
    });
    return out;
  }

  /** 이 코스가 보여 줄 일차 수 — 도시 기간 · 더 추가한 일차 · 일정에 쓰인 가장 늦은 일차 중 가장 큰 값. */
  function courseDays(cityId, styleId, options) {
    var opts = options && typeof options === "object" ? options : {};
    var days = cityDayCount(cityId);
    var extra = normalizeCourseDays(opts.extraDays)[courseKey(cityId, styleId)] || 0;
    if (extra > days) days = extra;
    courseStopView(cityId, styleId, {
      customStops: opts.customStops,
      stopEdits: opts.stopEdits,
      stopHidden: opts.stopHidden
    }).forEach(function (stop) {
      var day = normalizeDay(stop.day);
      if (day > days) days = day;
    });
    if (days > MAX_COURSE_DAYS) days = MAX_COURSE_DAYS;
    return Math.max(1, days);
  }

  /** 이 코스에 다음 일차를 하나 더 붙인다. { ok, map, day } */
  function extendCourseDay(extraDays, cityId, styleId, options) {
    var opts = options && typeof options === "object" ? options : {};
    var current = normalizeCourseDays(extraDays);
    if (!cityById(cityId)) return { ok: false, map: current, day: 1 };
    var styleOk = COURSE_STYLES.some(function (style) {
      return style.id === styleId;
    });
    if (!styleOk) return { ok: false, map: current, day: 1 };
    var count = courseDays(cityId, styleId, {
      customStops: opts.customStops,
      stopEdits: opts.stopEdits,
      stopHidden: opts.stopHidden,
      extraDays: current
    });
    if (count >= MAX_COURSE_DAYS) return { ok: false, map: current, day: count };
    var next = copyStopMap(current);
    next[courseKey(cityId, styleId)] = count + 1;
    return { ok: true, map: next, day: count + 1 };
  }

  /** ‘＋ Day 추가’로 늘린 빈 일차인지 — 기본 일차 수(도시 기간)보다 뒤이고, 그 날에 보여 줄 일정이 없어야 한다. */
  function isRemovableCourseDay(cityId, styleId, day, options) {
    var opts = options && typeof options === "object" ? options : {};
    if (!cityById(cityId)) return false;
    var styleOk = COURSE_STYLES.some(function (style) {
      return style.id === styleId;
    });
    if (!styleOk) return false;
    var target = Math.round(Number(day));
    if (!isFinite(target) || target < 1 || target > MAX_COURSE_DAYS) return false;
    if (target <= cityDayCount(cityId)) return false;
    var count = courseDays(cityId, styleId, {
      customStops: opts.customStops,
      stopEdits: opts.stopEdits,
      stopHidden: opts.stopHidden,
      extraDays: opts.extraDays
    });
    if (target > count) return false;
    var stops = courseStopView(cityId, styleId, {
      customStops: opts.customStops,
      stopEdits: opts.stopEdits,
      stopHidden: opts.stopHidden
    });
    return !stops.some(function (stop) {
      return normalizeDay(stop.day) === target;
    });
  }

  /** 빈 추가 일차를 지운다 — 뒤 일차에 있는 일정·수정은 한 칸씩 앞으로 당기고, 더 추가한 일차 수도 줄인다.
      { ok, extraDays, customStops, stopEdits, day, moved, count, reason } */
  function removeCourseDay(cityId, styleId, day, options) {
    var opts = options && typeof options === "object" ? options : {};
    var extraDays = normalizeCourseDays(opts.extraDays);
    var customStops = normalizeCustomStops(opts.customStops);
    var stopEdits = normalizeStopEdits(opts.stopEdits);
    var stopHidden = opts.stopHidden;
    var target = Math.round(Number(day));
    var failed = {
      ok: false,
      extraDays: extraDays,
      customStops: customStops,
      stopEdits: stopEdits,
      day: target,
      moved: false,
      count: 0,
      reason: ""
    };
    if (!isRemovableCourseDay(cityId, styleId, target, {
      customStops: customStops,
      stopEdits: stopEdits,
      stopHidden: stopHidden,
      extraDays: extraDays
    })) {
      failed.reason = target <= cityDayCount(cityId) ? "builtin-day" : "not-empty";
      return failed;
    }

    var key = courseKey(cityId, styleId);
    var count = courseDays(cityId, styleId, {
      customStops: customStops,
      stopEdits: stopEdits,
      stopHidden: stopHidden,
      extraDays: extraDays
    });
    var moved = false;
    var list = customStops[key];
    if (list && list.length) {
      customStops[key] = list.map(function (item) {
        if (item.day > target) {
          moved = true;
          return { id: item.id, t: item.t, n: item.n, d: item.d, day: item.day - 1 };
        }
        return item;
      });
    }
    var prefix = key + "|";
    Object.keys(stopEdits).forEach(function (editKey) {
      if (editKey.indexOf(prefix) !== 0) return;
      var edit = stopEdits[editKey];
      if (edit.day > target) {
        stopEdits[editKey] = { t: edit.t, n: edit.n, d: edit.d, day: edit.day - 1 };
        moved = true;
      }
    });

    var base = cityDayCount(cityId);
    var nextCount = count - 1;
    if (nextCount > base) extraDays[key] = nextCount;
    else delete extraDays[key];

    return {
      ok: true,
      extraDays: extraDays,
      customStops: customStops,
      stopEdits: stopEdits,
      day: target,
      moved: moved,
      count: nextCount,
      reason: ""
    };
  }

  /** 일차 번호를 1~MAX_COURSE_DAYS 안으로 맞춘다. 비었거나 이상한 값은 Day 1. */
  function normalizeDay(value) {
    if (value === undefined || value === null || value === "") return 1;
    var day = Math.round(Number(value));
    if (!isFinite(day) || day < 1) return 1;
    if (day > MAX_COURSE_DAYS) return MAX_COURSE_DAYS;
    return day;
  }

  function dayLabel(day) {
    return "Day " + normalizeDay(day);
  }

  /** 일정 목록을 일차별로 묶는다 — Day 1부터 차례대로, 들어 있는 일차만. */
  function groupStopsByDay(stops) {
    var groups = [];
    var byDay = Object.create(null);
    (Array.isArray(stops) ? stops : []).forEach(function (stop) {
      var day = normalizeDay(stop && stop.day);
      if (!byDay[day]) {
        byDay[day] = { day: day, label: dayLabel(day), stops: [] };
        groups.push(byDay[day]);
      }
      byDay[day].stops.push(stop);
    });
    groups.sort(function (a, b) {
      return a.day - b.day;
    });
    return groups;
  }

  /** 한 코스(도시+스타일)를 가리키는 열쇠. */
  function courseKey(cityId, styleId) {
    return String(cityId) + "|" + String(styleId);
  }

  /** 기본 일정 하나의 열쇠 — 예전 버전 체크 표시(city|style|index)와 같은 모양을 유지한다. */
  function stopBaseKey(cityId, styleId, index) {
    return courseKey(cityId, styleId) + "|" + String(index);
  }

  /** 직접 추가한 일정의 열쇠 — 기본 일정 번호와 겹치지 않게 cs:를 붙인다. */
  function customStopKey(cityId, styleId, id) {
    return courseKey(cityId, styleId) + "|cs:" + String(id);
  }

  function cleanStopText(value) {
    return typeof value === "string" ? value.replace(/\s+/g, " ").trim() : "";
  }

  /** 같은 장소인지 비교할 때 쓰는 열쇠 — 앞뒤 공백·연속 공백·대소문자를 가린다. */
  function stopNameKey(text) {
    return cleanStopText(text).toLowerCase();
  }

  /** "09:00"·"9:05" 같은 시간을 "09:00" 꼴로 맞춘다. 빈 값은 "", 잘못된 값은 null. */
  function normalizeStopTime(value) {
    if (value === undefined || value === null) return "";
    if (typeof value !== "string") return null;
    var text = value.trim();
    if (!text) return "";
    var match = /^(\d{1,2}):(\d{2})$/.exec(text);
    if (!match) return null;
    var hh = Number(match[1]);
    var mm = Number(match[2]);
    if (!isFinite(hh) || !isFinite(mm) || hh > 23 || mm > 59) return null;
    return (hh < 10 ? "0" + hh : String(hh)) + ":" + (mm < 10 ? "0" + mm : String(mm));
  }

  /** 일정 칸(시간·장소·메모)을 살핀다. existingNames에는 같은 코스의 다른 일정 이름을 넘긴다. */
  function validateStopInput(input, existingNames) {
    var raw = input && typeof input === "object" ? input : {};
    var time = normalizeStopTime(raw.t === undefined ? "" : raw.t);
    if (time === null) return { ok: false, error: "시간은 00:00~23:59 사이로 적어 주세요." };
    var name = cleanStopText(raw.n);
    if (!name) return { ok: false, error: "장소 이름을 적어 주세요." };
    if (name.length > STOP_NAME_MAX) {
      return { ok: false, error: "장소는 " + STOP_NAME_MAX + "자까지 적을 수 있어요." };
    }
    var desc = cleanStopText(raw.d);
    if (desc.length > STOP_DESC_MAX) {
      return { ok: false, error: "메모는 " + STOP_DESC_MAX + "자까지 적을 수 있어요." };
    }
    var key = stopNameKey(name);
    var names = Array.isArray(existingNames) ? existingNames : [];
    for (var i = 0; i < names.length; i += 1) {
      if (typeof names[i] === "string" && stopNameKey(names[i]) === key) {
        return { ok: false, error: "이미 코스에 있는 장소예요." };
      }
    }
    return { ok: true, value: { t: time, n: name, d: desc, day: normalizeDay(raw.day) }, error: "" };
  }

  /** 저장된 직접 추가 일정을 안전한 모양으로 정리한다. (빈 값·초장문·중복 도시는 버린다) */
  function normalizeCustomStops(raw) {
    var out = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    Object.keys(raw).forEach(function (key) {
      var parts = key.split("|");
      if (parts.length !== 2) return;
      if (!cityById(parts[0])) return;
      var styleOk = COURSE_STYLES.some(function (style) {
        return style.id === parts[1];
      });
      if (!styleOk) return;
      var list = raw[key];
      if (!Array.isArray(list)) return;
      var clean = [];
      var seenNames = Object.create(null);
      var seenIds = Object.create(null);
      list.forEach(function (item) {
        if (clean.length >= MAX_CUSTOM_STOPS) return;
        if (!item || typeof item !== "object" || Array.isArray(item)) return;
        var name = cleanStopText(item.n);
        if (!name || name.length > STOP_NAME_MAX) return;
        var nameKey = stopNameKey(name);
        if (seenNames[nameKey]) return;
        var time = normalizeStopTime(item.t);
        if (time === null) time = "";
        var desc = cleanStopText(item.d);
        if (desc.length > STOP_DESC_MAX) desc = desc.slice(0, STOP_DESC_MAX).trim();
        var id = typeof item.id === "string" && /^s[a-z0-9-]{1,14}$/.test(item.id) ? item.id : "";
        if (!id || seenIds[id]) id = makeCustomStopId(clean);
        seenNames[nameKey] = true;
        seenIds[id] = true;
        clean.push({ id: id, t: time, n: name, d: desc, day: normalizeDay(item.day) });
      });
      if (clean.length) out[key] = clean;
    });
    return out;
  }

  /** 저장된 기본 일정 수정값(stopEdits)을 안전한 모양으로 정리한다. 기본값과 같으면 저장하지 않는다. */
  function normalizeStopEdits(raw) {
    var out = {};
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return out;
    Object.keys(raw).forEach(function (key) {
      var parts = key.split("|");
      if (parts.length !== 3) return;
      if (!cityById(parts[0])) return;
      var styleOk = COURSE_STYLES.some(function (style) {
        return style.id === parts[1];
      });
      if (!styleOk) return;
      if (!/^\d{1,2}$/.test(parts[2])) return;
      var base = courseStops(parts[0], parts[1])[Number(parts[2])];
      if (!base) return;
      var patch = raw[key];
      if (!patch || typeof patch !== "object" || Array.isArray(patch)) return;

      var name = cleanStopText(patch.n) || base.n;
      if (name.length > STOP_NAME_MAX) name = base.n;
      var time = patch.t === undefined ? base.t : normalizeStopTime(patch.t);
      if (time === null) time = base.t;
      var desc = patch.d === undefined ? base.d : cleanStopText(patch.d);
      if (desc.length > STOP_DESC_MAX) desc = base.d;
      var day = patch.day === undefined ? normalizeDay(base.day) : normalizeDay(patch.day);
      if (name === base.n && time === base.t && desc === base.d && day === normalizeDay(base.day)) return;
      out[key] = { t: time, n: name, d: desc, day: day };
    });
    return out;
  }

  /** 직접 추가 일정에 쓸 id — 같은 목록에 이미 있으면 뒤에 번호를 붙인다. */
  function makeCustomStopId(existing, options) {
    var opts = options && typeof options === "object" ? options : {};
    var seed =
      typeof opts.seed === "string" && opts.seed
        ? opts.seed
        : Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    var base = ("s" + seed.replace(/[^a-z0-9]/gi, "").toLowerCase()).slice(0, 12);
    if (base.length < 2) base = "s" + Date.now().toString(36).slice(-6);
    var taken = Object.create(null);
    (Array.isArray(existing) ? existing : []).forEach(function (item) {
      if (item && typeof item.id === "string") taken[item.id] = true;
    });
    var id = base;
    var n = 2;
    while (taken[id]) {
      id = base + "-" + n;
      n += 1;
    }
    return id;
  }

  /** 일차가 이른 순, 같은 일차에서는 시간이 이른 순으로 정렬한다.
      시간이 없는 일정은 그 일차 맨 뒤로, 같은 시간은 원래 차례대로. */
  function sortCourseStops(list) {
    return (Array.isArray(list) ? list : [])
      .map(function (item, index) {
        return { item: item, index: index };
      })
      .sort(function (a, b) {
        var ad = normalizeDay(a.item.day);
        var bd = normalizeDay(b.item.day);
        if (ad !== bd) return ad - bd;
        var at = typeof a.item.t === "string" ? a.item.t : "";
        var bt = typeof b.item.t === "string" ? b.item.t : "";
        if (!at && !bt) return a.index - b.index;
        if (!at) return 1;
        if (!bt) return -1;
        if (at !== bt) return at < bt ? -1 : 1;
        return a.index - b.index;
      })
      .map(function (row) {
        return row.item;
      });
  }

  /**
   * 코스 화면에 그릴 일정 목록 (순수 함수).
   * 기본 일정에 수정(stopEdits)·숨김(stopHidden)을 반영하고 직접 추가한 일정을 더해 시간 순으로 돌려준다.
   * key는 방문 체크를 저장하는 열쇠라서, 기본 일정은 예전 저장본과 같은 모양을 유지한다.
   */
  function courseStopView(cityId, styleId, options) {
    var opts = options && typeof options === "object" ? options : {};
    var edits = normalizeStopEdits(opts.stopEdits);
    var hidden = normalizeFlagMap(opts.stopHidden);
    var custom = normalizeCustomStops(opts.customStops);
    var out = [];

    courseStops(cityId, styleId).forEach(function (stop, index) {
      var key = stopBaseKey(cityId, styleId, index);
      if (hidden[key] === true) return;
      var patch = edits[key];
      out.push({
        key: key,
        kind: "builtin",
        index: index,
        id: "",
        t: patch ? patch.t : stop.t,
        n: patch ? patch.n : stop.n,
        d: patch ? patch.d : stop.d,
        day: normalizeDay(patch && patch.day !== undefined ? patch.day : stop.day)
      });
    });

    var added = custom[courseKey(cityId, styleId)] || [];
    added.forEach(function (item) {
      out.push({
        key: customStopKey(cityId, styleId, item.id),
        kind: "custom",
        index: -1,
        id: item.id,
        t: item.t,
        n: item.n,
        d: item.d,
        day: normalizeDay(item.day)
      });
    });

    return sortCourseStops(out);
  }

  /**
   * 30초 코스 일정을 메모·단톡방에 붙여넣기 좋은 글로 만든다 (화면에 보이는 순서 그대로).
   * 직접 추가·수정·숨김을 반영하고, 일차가 둘 이상이면 “Day 1 / Day 2” 머리글을 넣는다.
   * options.days에 일차 번호 배열을 넣으면 그 일차만 적는다.
   */
  function buildCourseText(cityId, styleId, options) {
    var opts = options && typeof options === "object" ? options : {};
    var city = cityById(cityId);
    if (!city) return "";
    var style = null;
    for (var i = 0; i < COURSE_STYLES.length; i += 1) {
      if (COURSE_STYLES[i].id === styleId) style = COURSE_STYLES[i];
    }
    if (!style) style = COURSE_STYLES[0];
    var stops = courseStopView(city.id, style.id, opts);
    if (Array.isArray(opts.days) && opts.days.length) {
      var wanted = opts.days.map(normalizeDay);
      stops = stops.filter(function (stop) {
        return wanted.indexOf(normalizeDay(stop.day)) !== -1;
      });
    }
    var lines = [city.flag + " " + city.name + " · " + style.name + " (" + city.span + ")"];
    if (!stops.length) {
      lines.push("아직 일정이 없어요.");
      return lines.join("\n");
    }
    /* 하루짜리 코스는 예전과 같은 글로(머리글만), 여러 날이면 일차별로 나눠 적는다. */
    var groups = groupStopsByDay(stops);
    var multi = groups.length > 1;
    groups.forEach(function (group, index) {
      if (multi) {
        if (index > 0) lines.push("");
        lines.push(group.label);
      }
      group.stops.forEach(function (stop) {
        var line = (stop.t || "미정") + " " + stop.n;
        if (stop.d) line += " — " + stop.d;
        lines.push(line);
      });
    });
    return lines.join("\n");
  }

  /** 같은 코스에서 이미 쓰는 장소 이름 (exceptKey에 넘긴 일정은 뺀다). */
  function courseStopNames(cityId, styleId, options) {
    var opts = options && typeof options === "object" ? options : {};
    return courseStopView(cityId, styleId, opts)
      .filter(function (item) {
        return !opts.exceptKey || item.key !== opts.exceptKey;
      })
      .map(function (item) {
        return item.n;
      });
  }

  function copyStopMap(map) {
    var next = {};
    Object.keys(map || {}).forEach(function (key) {
      next[key] = map[key];
    });
    return next;
  }

  /** 일정을 하나 더한다. { ok, item, map, error } */
  function addCustomStop(customStops, cityId, styleId, input, options) {
    var opts = options && typeof options === "object" ? options : {};
    var current = normalizeCustomStops(customStops);
    if (!cityById(cityId)) return { ok: false, error: "코스 도시를 먼저 골라 주세요.", map: current, item: null };
    var key = courseKey(cityId, styleId);
    var list = current[key] || [];
    if (list.length >= MAX_CUSTOM_STOPS) {
      return {
        ok: false,
        error: "직접 추가는 한 코스에 " + MAX_CUSTOM_STOPS + "개까지 할 수 있어요.",
        map: current,
        item: null
      };
    }
    var names = courseStopNames(cityId, styleId, {
      customStops: current,
      stopEdits: opts.stopEdits,
      stopHidden: opts.stopHidden
    });
    var check = validateStopInput(input, names);
    if (!check.ok) return { ok: false, error: check.error, map: current, item: null };

    var item = { id: makeCustomStopId(list, opts), t: check.value.t, n: check.value.n, d: check.value.d, day: check.value.day };
    var next = copyStopMap(current);
    next[key] = list.concat([item]);
    return { ok: true, item: item, map: next, error: "" };
  }

  /** 직접 추가한 일정을 고친다. { ok, item, map, error } */
  function updateCustomStop(customStops, cityId, styleId, id, input, options) {
    var opts = options && typeof options === "object" ? options : {};
    var current = normalizeCustomStops(customStops);
    var key = courseKey(cityId, styleId);
    var list = current[key] || [];
    var at = -1;
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].id === id) at = i;
    }
    if (at === -1) return { ok: false, error: "고칠 일정을 찾지 못했어요.", map: current, item: null };

    var names = courseStopNames(cityId, styleId, {
      customStops: current,
      stopEdits: opts.stopEdits,
      stopHidden: opts.stopHidden,
      exceptKey: customStopKey(cityId, styleId, id)
    });
    var check = validateStopInput(input, names);
    if (!check.ok) return { ok: false, error: check.error, map: current, item: null };

    var item = { id: id, t: check.value.t, n: check.value.n, d: check.value.d, day: check.value.day };
    var nextList = list.slice();
    nextList[at] = item;
    var next = copyStopMap(current);
    next[key] = nextList;
    return { ok: true, item: item, map: next, error: "" };
  }

  /** 직접 추가한 일정을 지운다. { map, item, index } — 되돌릴 때 index를 쓴다. */
  function removeCustomStop(customStops, cityId, styleId, id) {
    var current = normalizeCustomStops(customStops);
    var key = courseKey(cityId, styleId);
    var list = current[key] || [];
    for (var i = 0; i < list.length; i += 1) {
      if (list[i].id === id) {
        var next = copyStopMap(current);
        var rest = list.slice(0, i).concat(list.slice(i + 1));
        if (rest.length) next[key] = rest;
        else delete next[key];
        return { map: next, item: list[i], index: i };
      }
    }
    return { map: current, item: null, index: -1 };
  }

  /** 지운 일정을 원래 자리에 되돌린다. 이미 같은 일정이 있으면 그대로 둔다. */
  function restoreCustomStop(customStops, cityId, styleId, item, index) {
    var current = normalizeCustomStops(customStops);
    if (!item || typeof item !== "object") return current;
    var key = courseKey(cityId, styleId);
    var list = current[key] || [];
    if (list.length >= MAX_CUSTOM_STOPS) return current;
    var seen = Object.create(null);
    list.forEach(function (row) {
      seen[stopNameKey(row.n)] = true;
    });
    var name = cleanStopText(item.n);
    if (!name || name.length > STOP_NAME_MAX || seen[stopNameKey(name)]) return current;
    var time = normalizeStopTime(item.t);
    if (time === null) time = "";
    var desc = cleanStopText(item.d);
    if (desc.length > STOP_DESC_MAX) desc = desc.slice(0, STOP_DESC_MAX).trim();
    var wanted = typeof item.id === "string" && /^s[a-z0-9-]{1,14}$/.test(item.id) ? item.id : "";
    var idTaken = wanted
      ? list.some(function (row) {
          return row.id === wanted;
        })
      : false;
    var id = wanted && !idTaken ? wanted : makeCustomStopId(list, { seed: wanted });
    var at = typeof index === "number" && index >= 0 && index <= list.length ? Math.floor(index) : list.length;
    var next = copyStopMap(current);
    next[key] = list.slice(0, at).concat([{ id: id, t: time, n: name, d: desc, day: normalizeDay(item.day) }]).concat(list.slice(at));
    return next;
  }

  /** 기본 일정 하나를 고친다. 기본값과 같아지면 수정값을 지운다. { ok, map, edit, error } */
  function applyStopEdit(stopEdits, cityId, styleId, index, input, options) {
    var opts = options && typeof options === "object" ? options : {};
    var current = normalizeStopEdits(stopEdits);
    var base = courseStops(cityId, styleId)[index];
    if (!base) return { ok: false, error: "고칠 일정을 찾지 못했어요.", map: current, edit: null };
    var key = stopBaseKey(cityId, styleId, index);
    var names = courseStopNames(cityId, styleId, {
      customStops: opts.customStops,
      stopEdits: current,
      stopHidden: opts.stopHidden,
      exceptKey: key
    });
    var check = validateStopInput(input, names);
    if (!check.ok) return { ok: false, error: check.error, map: current, edit: null };

    var edit = { t: check.value.t, n: check.value.n, d: check.value.d, day: check.value.day };
    var next = copyStopMap(current);
    if (
      edit.t === base.t &&
      edit.n === base.n &&
      edit.d === base.d &&
      edit.day === normalizeDay(base.day)
    ) {
      delete next[key];
    } else {
      next[key] = edit;
    }
    return { ok: true, map: next, edit: edit, error: "" };
  }

  /** 기본 일정 하나를 목록에서 숨긴다(지우기). */
  function hideStop(stopHidden, cityId, styleId, index) {
    var current = normalizeFlagMap(stopHidden);
    var next = copyStopMap(current);
    next[stopBaseKey(cityId, styleId, index)] = true;
    return next;
  }

  /** 숨긴 기본 일정을 다시 보이게 한다. */
  function unhideStop(stopHidden, cityId, styleId, index) {
    var next = copyStopMap(normalizeFlagMap(stopHidden));
    delete next[stopBaseKey(cityId, styleId, index)];
    return next;
  }

  /** 이 코스에 직접 만든 흔적(추가·수정·숨김·일차 더 추가)이 있는지. */
  function courseHasCustom(cityId, styleId, options) {
    var opts = options && typeof options === "object" ? options : {};
    var key = courseKey(cityId, styleId);
    var prefix = key + "|";
    if ((normalizeCustomStops(opts.customStops)[key] || []).length) return true;
    if (normalizeCourseDays(opts.extraDays)[key]) return true;
    var lists = [normalizeStopEdits(opts.stopEdits), normalizeFlagMap(opts.stopHidden)];
    for (var i = 0; i < lists.length; i += 1) {
      var keys = Object.keys(lists[i]);
      for (var j = 0; j < keys.length; j += 1) {
        if (keys[j].indexOf(prefix) === 0) return true;
      }
    }
    return false;
  }

  /** 한 코스의 직접 추가·수정·숨김·더 추가한 일차를 모두 지운다(기본 일정으로 되돌리기).
      { customStops, stopEdits, stopHidden, extraDays, changed } */
  function resetCourseStops(options) {
    var opts = options && typeof options === "object" ? options : {};
    var key = courseKey(opts.city, opts.style);
    var prefix = key + "|";
    var customStops = normalizeCustomStops(opts.customStops);
    var stopEdits = normalizeStopEdits(opts.stopEdits);
    var stopHidden = normalizeFlagMap(opts.stopHidden);
    var extraDays = normalizeCourseDays(opts.extraDays);
    var changed = false;

    if (customStops[key]) {
      delete customStops[key];
      changed = true;
    }
    if (extraDays[key]) {
      delete extraDays[key];
      changed = true;
    }
    [stopEdits, stopHidden].forEach(function (map) {
      Object.keys(map).forEach(function (mapKey) {
        if (mapKey.indexOf(prefix) === 0) {
          delete map[mapKey];
          changed = true;
        }
      });
    });
    return {
      customStops: customStops,
      stopEdits: stopEdits,
      stopHidden: stopHidden,
      extraDays: extraDays,
      changed: changed
    };
  }

  /* 숫자 하나만 남는 모양. 지수(1e5)·글자 섞인 값은 여기서 걸러 낸다. */
  var NUMBER_SHAPE = /^-?(?:\d+(?:\.\d*)?|\.\d+)$/;
  var DATE_SHAPE = /^(\d{4})-(\d{2})-(\d{2})$/;

  /** 금액·환율 문자열에서 사람이 붙인 쉼표·공백·통화 기호만 지운다. */
  function cleanNumberText(value) {
    if (typeof value !== "string") return "";
    return value
      .replace(/NT\$/gi, "")
      .replace(/,/g, "")
      .replace(/[\s₩$¥원엔€฿₫동]/g, "");
  }

  /**
   * 숫자로 읽는다. 잘못된 값은 0.
   * "1e5"(지수)·"12abc"처럼 숫자가 아닌 글자가 남으면 앞부분만 잘라 읽지 않고 0으로 둔다.
   */
  function toNumber(value) {
    if (typeof value === "number") {
      return isFinite(value) ? value : 0;
    }
    if (typeof value !== "string") return 0;
    var cleaned = cleanNumberText(value);
    if (!NUMBER_SHAPE.test(cleaned)) return 0;
    var parsed = parseFloat(cleaned);
    return isFinite(parsed) ? parsed : 0;
  }

  /** 사람이 적은 금액·환율이 제대로 된 숫자인지 (쉼표·통화 기호는 허용). */
  function isPlainNumber(value) {
    if (typeof value === "number") return isFinite(value);
    if (typeof value !== "string") return false;
    return NUMBER_SHAPE.test(cleanNumberText(value));
  }

  function isCurrency(code) {
    return CURRENCY_ORDER.indexOf(code) !== -1;
  }

  function currencyInfo(code) {
    return isCurrency(code) ? CURRENCY_INFO[code] : CURRENCY_INFO.KRW;
  }

  /** 환율 칸에 쓰는 단위 (엔은 100엔, 동은 100동 기준). */
  function rateUnit(code) {
    return currencyInfo(code).unit;
  }

  /** 환율 칸 라벨: ¥100 · $1 · NT$1 · €1 · ฿1 · 100동 */
  function rateLabel(code) {
    var info = currencyInfo(code);
    if (code === "JPY") return "¥" + info.unit;
    if (code === "VND") return info.unit + "동";
    return info.symbol + info.unit;
  }

  function isCategory(id) {
    for (var i = 0; i < CATEGORIES.length; i += 1) {
      if (CATEGORIES[i].id === id) return true;
    }
    return false;
  }

  function categoryOf(id) {
    for (var i = 0; i < CATEGORIES.length; i += 1) {
      if (CATEGORIES[i].id === id) return CATEGORIES[i];
    }
    return CATEGORIES[CATEGORIES.length - 1];
  }

  function presetById(id) {
    for (var i = 0; i < PRESETS.length; i += 1) {
      if (PRESETS[i].id === id) return PRESETS[i];
    }
    return null;
  }

  function isPreset(id) {
    return !!presetById(id);
  }

  /* ---------------- 출발 전 필수 체크 ---------------- */
  var CHECK_MAX_LEN = 40;
  var MAX_CUSTOM_CHECKS = 20;

  /* 기본으로 들어 있는 점검 항목. 사용자가 직접 넣은 항목은 여행 장부(trip.customChecks)에 따로 저장한다. */
  var DEFAULT_CHECKS = [
    { key: "passport", label: "여권 유효기간 6개월 이상 확인" },
    { key: "battery", label: "보조배터리·라이터는 기내 가방에" },
    { key: "liquid", label: "액체류 100ml 이하, 1L 지퍼백에" },
    { key: "esim", label: "eSIM·로밍 준비, 트래블카드 환전" },
    { key: "offline", label: "항공권·숙소 바우처 오프라인 저장" },
    { key: "entry", label: "입국신고 QR(Visit Japan Web 등) 미리 작성" }
  ];

  /** 같은 항목인지 비교할 때 쓰는 열쇠 — 앞뒤 공백·연속 공백·대소문자를 가린다. */
  function checkLabelKey(text) {
    return typeof text === "string" ? text.trim().replace(/\s+/g, " ").toLowerCase() : "";
  }

  /**
   * 사용자가 적은 체크 항목이 쓸 수 있는지 본다.
   * existing에는 이미 직접 넣은 항목의 label 목록을 넘긴다(기본 항목과도 겹치면 거절).
   */
  function validateCheckLabel(text, existing) {
    var value = typeof text === "string" ? text.replace(/\s+/g, " ").trim() : "";
    if (!value) return { ok: false, error: "체크할 내용을 적어 주세요." };
    if (value.length > CHECK_MAX_LEN) {
      return { ok: false, error: "체크 항목은 " + CHECK_MAX_LEN + "자까지 적을 수 있어요." };
    }
    var key = checkLabelKey(value);
    var labels = DEFAULT_CHECKS.map(function (item) {
      return item.label;
    });
    if (Array.isArray(existing)) labels = labels.concat(existing);
    for (var i = 0; i < labels.length; i += 1) {
      if (typeof labels[i] === "string" && checkLabelKey(labels[i]) === key) {
        return { ok: false, error: "이미 체크 목록에 있는 항목이에요." };
      }
    }
    return { ok: true, value: value };
  }

  /** 저장된 직접 추가 항목을 안전한 모양으로 정리한다. (빈 값·초장문·중복은 버린다) */
  function normalizeCustomChecks(list) {
    var out = [];
    if (!Array.isArray(list)) return out;
    var seenLabels = Object.create(null);
    var seenIds = Object.create(null);
    DEFAULT_CHECKS.forEach(function (item) {
      seenLabels[checkLabelKey(item.label)] = true;
    });
    list.forEach(function (raw) {
      if (out.length >= MAX_CUSTOM_CHECKS) return;
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) return;
      var label = typeof raw.label === "string" ? raw.label.trim().replace(/\s+/g, " ") : "";
      if (!label || label.length > CHECK_MAX_LEN) return;
      var key = checkLabelKey(label);
      if (seenLabels[key]) return;
      var id = typeof raw.id === "string" && /^c[a-z0-9-]{1,14}$/.test(raw.id) ? raw.id : "";
      if (!id || seenIds[id]) {
        var base = "c" + (out.length + 1).toString(36);
        id = base;
        var n = 2;
        while (seenIds[id]) {
          id = base + "-" + n;
          n += 1;
        }
      }
      seenLabels[key] = true;
      seenIds[id] = true;
      out.push({ id: id, label: label });
    });
    return out;
  }

  /** 직접 추가 항목에 쓸 id — 같은 목록에 이미 있으면 뒤에 번호를 붙인다. */
  function makeCustomCheckId(existing, options) {
    var opts = options && typeof options === "object" ? options : {};
    var seed =
      typeof opts.seed === "string" && opts.seed
        ? opts.seed
        : Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    var base = ("c" + seed.replace(/[^a-z0-9]/gi, "").toLowerCase()).slice(0, 12);
    if (base.length < 2) base = "c" + Date.now().toString(36).slice(-6);
    var taken = Object.create(null);
    (Array.isArray(existing) ? existing : []).forEach(function (item) {
      if (item && typeof item.id === "string") taken[item.id] = true;
    });
    var id = base;
    var n = 2;
    while (taken[id]) {
      id = base + "-" + n;
      n += 1;
    }
    return id;
  }

  /** 체크 항목을 하나 더한다. { ok, item, list, error } */
  function addCustomCheck(list, text, options) {
    var current = normalizeCustomChecks(list);
    if (current.length >= MAX_CUSTOM_CHECKS) {
      return { ok: false, error: "직접 추가는 " + MAX_CUSTOM_CHECKS + "개까지 할 수 있어요.", list: current, item: null };
    }
    var labels = current.map(function (item) {
      return item.label;
    });
    var check = validateCheckLabel(text, labels);
    if (!check.ok) return { ok: false, error: check.error, list: current, item: null };
    var item = { id: makeCustomCheckId(current, options), label: check.value };
    return { ok: true, item: item, list: current.concat([item]), error: "" };
  }

  /** 체크 항목을 지운다. { list, item, index } — 되돌릴 때 index를 쓴다. */
  function removeCustomCheck(list, id) {
    var current = normalizeCustomChecks(list);
    for (var i = 0; i < current.length; i += 1) {
      if (current[i].id === id) {
        return {
          list: current.slice(0, i).concat(current.slice(i + 1)),
          item: current[i],
          index: i
        };
      }
    }
    return { list: current, item: null, index: -1 };
  }

  /** 지운 항목을 원래 자리에 되돌린다. 이미 같은 항목이 있으면 그대로 둔다. */
  function restoreCustomCheck(list, item, index) {
    var current = normalizeCustomChecks(list);
    if (!item || typeof item !== "object") return current;
    var label = typeof item.label === "string" ? item.label.trim().replace(/\s+/g, " ") : "";
    if (!label) return current;
    if (current.length >= MAX_CUSTOM_CHECKS) return current;
    var normalized = normalizeCustomChecks([{ id: item.id, label: label }]);
    if (!normalized.length) return current;
    var restored = normalized[0];
    var taken = Object.create(null);
    for (var i = 0; i < current.length; i += 1) {
      if (current[i].id === restored.id) taken[current[i].id] = true;
      if (checkLabelKey(current[i].label) === checkLabelKey(restored.label)) return current;
    }
    if (taken[restored.id]) restored = { id: makeCustomCheckId(current, { seed: restored.id }), label: restored.label };
    var at = typeof index === "number" && index >= 0 && index <= current.length ? Math.floor(index) : current.length;
    return current.slice(0, at).concat([restored]).concat(current.slice(at));
  }

  /** 체크 표시를 저장할 때 쓰는 열쇠 (기본 항목 key와 겹치지 않는다). */
  function customCheckKey(id) {
    return "custom:" + id;
  }

  /** "2026-12-13" 모양만 받는다. 달력에 없는 날짜(2026-02-31)는 버린다. */
  function normalizeDate(value) {
    if (typeof value !== "string") return "";
    var text = value.trim();
    var m = DATE_SHAPE.exec(text);
    if (!m) return "";
    var y = parseInt(m[1], 10);
    var mo = parseInt(m[2], 10);
    var d = parseInt(m[3], 10);
    var probe = new Date(Date.UTC(y, mo - 1, d));
    if (probe.getUTCFullYear() !== y || probe.getUTCMonth() !== mo - 1 || probe.getUTCDate() !== d) return "";
    return text;
  }

  /** "2026-12-13" → "12.13" */
  function shortDate(value) {
    var date = normalizeDate(value);
    if (!date) return "";
    return date.slice(5, 7).replace(/^0/, "") + "." + date.slice(8, 10).replace(/^0/, "");
  }

  /**
   * 환율 하나를 읽는다. 비었거나 0 이하거나 너무 크면 기본값으로 대체하고,
   * 대체했는지를 fallback으로 함께 알려 화면에서도 같은 값을 보여 줄 수 있게 한다.
   */
  function rateOrFallback(value, fallback) {
    var n = toNumber(value);
    if (!isFinite(n) || n <= 0 || n > MAX_RATE) return { value: fallback, fallback: true };
    return { value: n, fallback: false };
  }

  function clampRate(value, fallback) {
    return rateOrFallback(value, fallback).value;
  }

  /** 환율 객체를 안전한 값으로 정리한다. KRW는 항상 1, 빠진 통화는 기본값. */
  function sanitizeRates(input) {
    var src = input && typeof input === "object" ? input : {};
    var out = { KRW: 1 };
    CURRENCY_ORDER.forEach(function (code) {
      if (code === "KRW") return;
      out[code] = clampRate(src[code], DEFAULT_RATES[code]);
    });
    return out;
  }

  /** 네트워크 상태 배너를 띄울지. 온라인일 때는 반드시 숨긴다(hidden). */
  function shouldShowOfflineBanner(onLine) {
    return onLine === false;
  }

  /**
   * 환율 입력칸(통화별) → 실제 계산에 쓰는 환율.
   * fields는 화면 단위 그대로다: {JPY: 920(=¥100), USD: 1380, VND: 5.5(=100동)}.
   * 빈 칸·0·잘못된 값은 기본 환율로 채우고, 화면이 같은 값을 보여 주도록 shown을 돌려준다.
   */
  function ratesFromFields(fields) {
    var src = fields && typeof fields === "object" ? fields : {};
    var rates = { KRW: 1 };
    var fallback = {};
    var shown = {};
    CURRENCY_ORDER.forEach(function (code) {
      if (code === "KRW") return;
      var unit = rateUnit(code);
      var defaultValue = DEFAULT_RATES[code] * unit;
      var read = rateOrFallback(src[code], defaultValue);
      rates[code] = Math.round((read.value / unit) * 1000000) / 1000000;
      fallback[code] = read.fallback;
      shown[code] = Math.round(read.value * 100) / 100;
    });
    return { rates: sanitizeRates(rates), fallback: fallback, shown: shown };
  }

  /**
   * 예전 화면(¥100·$1 두 칸) 호환. 새 화면은 ratesFromFields를 쓴다.
   * (예전에는 칸은 비어 있는데 계산만 920원 기준이어서 결과가 어긋났다.)
   */
  function ratesFromInputs(jpy100, usd) {
    var all = ratesFromFields({ JPY: jpy100, USD: usd });
    return {
      rates: all.rates,
      fallback: { jpy: all.fallback.JPY, usd: all.fallback.USD },
      // 화면에 그대로 다시 적을 값이라 끝자리 부동소수점 오차를 없앤다 (9.2*100 = 919.9999…)
      shown: { jpy: all.shown.JPY, usd: all.shown.USD }
    };
  }

  /**
   * 공개 환율 API(open.er-api.com, base=KRW) 응답 → 1단위당 원화.
   * 응답 모양이 다르거나 통화가 2개 미만이면 ok:false 로 실패를 알린다(호출부가 기본 환율을 쓴다).
   */
  function ratesFromApi(payload) {
    var failed = { ok: false, rates: null, updatedAt: "", source: "" };
    if (!payload || typeof payload !== "object") return failed;
    if (payload.result && payload.result !== "success") return failed;
    var base = typeof payload.base_code === "string" ? payload.base_code.toUpperCase() : "";
    if (base && base !== "KRW") return failed;
    var table = payload.rates;
    if (!table || typeof table !== "object") return failed;

    var rates = { KRW: 1 };
    var got = 0;
    CURRENCY_ORDER.forEach(function (code) {
      if (code === "KRW") return;
      var perKrw = toNumber(table[code]); // 1원 = perKrw 단위
      if (!(perKrw > 0)) return;
      var krwPerUnit = 1 / perKrw;
      if (!isFinite(krwPerUnit) || krwPerUnit <= 0 || krwPerUnit > MAX_RATE) return;
      rates[code] = Math.round(krwPerUnit * 1000000) / 1000000;
      got += 1;
    });
    if (got < 2) return failed;

    var updatedAt = "";
    if (typeof payload.time_last_update_utc === "string") updatedAt = payload.time_last_update_utc;
    else if (typeof payload.time_last_update_unix === "number") {
      updatedAt = new Date(payload.time_last_update_unix * 1000).toISOString();
    }
    return { ok: true, rates: sanitizeRates(rates), updatedAt: updatedAt, source: "open.er-api.com" };
  }

  /** 여행지 프리셋의 기본 환율을 지금 환율 위에 얹는다. */
  function applyPreset(preset, currentRates) {
    var p = typeof preset === "string" ? presetById(preset) : preset;
    var base = sanitizeRates(currentRates);
    if (!p) return base;
    Object.keys(p.rates || {}).forEach(function (code) {
      if (isCurrency(code) && p.rates[code] > 0) base[code] = p.rates[code];
    });
    return sanitizeRates(base);
  }

  function presetLabel(preset) {
    var p = typeof preset === "string" ? presetById(preset) : preset;
    return p ? p.name : "";
  }

  /** 프리셋 칩에 붙는 통화 표시 (예: 일본 ¥, 대만 NT$). */
  function presetMark(preset) {
    var p = typeof preset === "string" ? presetById(preset) : preset;
    return p ? currencyInfo(p.currency).symbol : "";
  }

  /**
   * 여행 장부의 대표 통화 — 여행지 프리셋이 있으면 그 통화, 없으면 기본 JPY.
   * 상단 환율 배지와 지출 입력칸 통화 기본값이 같은 이 값을 써서 서로 어긋나지 않는다.
   */
  function tripCurrency(presetId) {
    var p = typeof presetId === "string" ? presetById(presetId) : presetId;
    return p && isCurrency(p.currency) ? p.currency : "JPY";
  }

  /** 대표 통화와 환율로 만든 환율 배지 문구 (예: "¥100 920원", "$1 1,380원", "원화 장부"). */
  function rateSummary(presetId, rates) {
    var code = tripCurrency(presetId);
    if (code === "KRW") return "원화 장부";
    var safe = sanitizeRates(rates);
    var unit = rateUnit(code);
    return rateLabel(code) + " " + formatInt(safe[code] * unit, 2) + "원";
  }

  function rateOf(currency, rates) {
    var safe = rates ? sanitizeRates(rates) : DEFAULT_RATES;
    if (!isCurrency(currency)) return 1;
    return safe[currency];
  }

  /** 금액을 원화(정수)로 환산한다. 잘못된 값은 0. */
  function toKrw(amount, currency, rates) {
    var value = toNumber(amount);
    if (!isFinite(value) || value < 0) return 0;
    return Math.round(value * rateOf(currency, rates));
  }

  /** 외화 금액을 통화 표기와 함께 문자열로 만든다. */
  function formatMoney(amount, currency) {
    var value = toNumber(amount);
    var code = isCurrency(currency) ? currency : "KRW";
    if (code === "KRW") return formatInt(value) + "원";
    if (code === "JPY") return formatInt(value) + "엔";
    if (code === "VND") return formatInt(value) + "동";
    return currencyInfo(code).symbol + formatInt(value, 2).replace(/\.00$/, "");
  }

  function formatInt(value, maxDigits) {
    var n = toNumber(value);
    var digits = typeof maxDigits === "number" ? Math.max(0, Math.min(6, maxDigits)) : 0;
    var factor = Math.pow(10, digits);
    var rounded = Math.round(n * factor) / factor;
    var negative = rounded < 0;
    var text = Math.abs(rounded).toFixed(digits);
    if (digits > 0 && text.indexOf(".") !== -1) {
      text = text.replace(/0+$/, "").replace(/\.$/, "");
    }
    text = text.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    return (negative ? "-" : "") + text;
  }

  function formatWon(amount) {
    return formatInt(amount) + "원";
  }

  /**
   * 1원 단수가 있는 금액 폭을 한 칸에 보여 준다.
   * 같으면 "33,333원", 다르면 "33,333~33,334원".
   */
  function moneyRange(from, to) {
    var lo = Math.round(toNumber(from));
    var hi = Math.round(toNumber(to));
    if (hi <= lo) return formatWon(lo);
    return formatInt(lo) + "~" + formatWon(hi);
  }

  /**
   * 총액을 인원수로 나눈 1인당 몫.
   * 반올림만 하면 "1인당 × 인원"이 총액과 1원 어긋나므로 내림 몫과 나머지를 함께 돌려준다.
   * perPerson × count + remainder === total 이 항상 성립한다.
   */
  function splitPerPerson(total, count) {
    var n = Math.floor(toNumber(count));
    var amount = Math.max(0, Math.round(toNumber(total)));
    if (!(n > 0)) return { perPerson: 0, perPersonMax: 0, remainder: 0, total: amount, count: 0 };
    var per = Math.floor(amount / n);
    var remainder = amount - per * n;
    return {
      perPerson: per,
      perPersonMax: remainder > 0 ? per + 1 : per,
      remainder: remainder,
      total: amount,
      count: n
    };
  }

  /**
   * 공유 문구(상세·요약)·정산표 이미지에 쓰는 1인 부담 안내.
   * - 전원이 나눈 지출만 있으면: 총액 ÷ 인원 평균과 1원 단수 폭(moneyRange(perPerson, perPersonMax)).
   * - 일부만 나눈 지출이 있으면: 실제 개인별 부담액의 최소~최대(burdenMin~burdenMax).
   *   최소와 최대가 같으면 moneyRange가 단일 금액으로 보여 준다.
   */
  function perPersonSummary(s) {
    if (s && s.partial) {
      return "1인 " + moneyRange(s.burdenMin, s.burdenMax) + " (일부만 나눈 지출 포함)";
    }
    return "1인 " + moneyRange(s.perPerson, s.perPersonMax);
  }

  /**
   * 지출 금액 입력 검증. 화면은 이 결과의 문구를 그대로 안내 토스트로 띄운다.
   * 0원·음수도 "무반응"이 아니라 이유를 알려 줘야 하므로 code로 갈라 둔다.
   */
  function validateAmountInput(raw) {
    var text = raw === undefined || raw === null ? "" : String(raw).trim();
    if (!text) return { ok: false, code: "empty", message: "금액을 적어주세요. (예: 12000)" };
    if (!isPlainNumber(text)) {
      return { ok: false, code: "nan", message: "금액은 숫자로만 적어주세요. (예: 12000)" };
    }
    var value = toNumber(text);
    if (!(value > 0)) {
      return {
        ok: false,
        code: value < 0 ? "negative" : "zero",
        message: value < 0 ? "금액은 0원보다 커야 해요. 마이너스는 적을 수 없어요." : "금액은 0원보다 크게 적어주세요."
      };
    }
    if (value > 100000000) {
      return { ok: false, code: "big", message: "금액이 너무 커요. 1억 미만으로 적어주세요." };
    }
    return { ok: true, code: "ok", amount: Math.round(value * 100) / 100, message: "" };
  }

  function normalizeMembers(members) {
    var out = [];
    var seen = Object.create(null);
    (Array.isArray(members) ? members : []).forEach(function (m) {
      var name = typeof m === "string" ? m.trim().replace(/\s+/g, " ") : "";
      if (!name || name.length > 20) return;
      if (seen[name]) return;
      seen[name] = true;
      out.push(name);
    });
    return out;
  }

  /** 지출 참여자 목록(부분 정산). 비어 있으면 "전원"이라는 뜻으로 다룬다. */
  function normalizeParticipants(list) {
    return normalizeMembers(list);
  }

  function normalizeExpenses(expenses) {
    return (Array.isArray(expenses) ? expenses : [])
      .map(function (e) {
        var item = e && typeof e === "object" ? e : {};
        var title = typeof item.title === "string" ? item.title.trim() : "";
        var amount = toNumber(item.amount);
        return {
          id: item.id != null ? String(item.id) : "",
          title: title,
          amount: amount > 0 ? Math.round(amount * 100) / 100 : 0,
          currency: isCurrency(item.currency) ? item.currency : "KRW",
          payer: typeof item.payer === "string" ? item.payer.trim() : "",
          date: normalizeDate(item.date),
          category: isCategory(item.category) ? item.category : "etc",
          participants: normalizeParticipants(item.participants)
        };
      })
      .filter(function (e) {
        return e.title.length > 0 && e.amount > 0;
      });
  }

  /**
   * 1/N 정산을 계산한다.
   * - 멤버 목록에 없는 사람이 결제한 지출은 정산에서 빼고 orphan으로 알린다.
   * - 지출마다 참여자(participants)를 고를 수 있고, 그 지출은 참여자끼리만 나눈다.
   *   참여자가 비어 있으면 전원이 나눈다.
   * - 송금 내역은 원 단위 정수이며, 각자의 차액과 정확히 일치한다.
   */
  function buildSettlement(members, expenses, rates) {
    var names = normalizeMembers(members);
    var list = normalizeExpenses(expenses);
    var safeRates = sanitizeRates(rates);
    var paidMap = Object.create(null);
    var shareMap = Object.create(null);
    names.forEach(function (n) {
      paidMap[n] = 0;
      shareMap[n] = 0;
    });

    var counted = [];
    var total = 0;
    var orphanCount = 0;
    var orphanTotal = 0;
    var partial = false;

    list.forEach(function (e) {
      var krw = toKrw(e.amount, e.currency, safeRates);
      if (!(e.payer in paidMap)) {
        orphanCount += 1;
        orphanTotal += krw;
        return;
      }
      var parts = e.participants.filter(function (n) {
        return n in paidMap;
      });
      if (!parts.length) parts = names.slice();
      if (parts.length < names.length) partial = true;

      paidMap[e.payer] += krw;
      total += krw;
      var share = parts.length ? krw / parts.length : 0;
      parts.forEach(function (n) {
        shareMap[n] += share;
      });

      counted.push({
        id: e.id,
        title: e.title,
        amount: e.amount,
        currency: e.currency,
        payer: e.payer,
        date: e.date,
        category: e.category,
        participants: parts,
        krw: krw,
        share: share
      });
    });

    var count = counted.length;
    /* 1인당은 내림 몫 + 나머지로 나눠, 1인당 × 인원이 총액과 1원도 어긋나지 않게 한다. */
    var perShare = splitPerPerson(total, names.length);
    var balances = names.map(function (name) {
      return {
        name: name,
        paid: paidMap[name],
        share: shareMap[name],
        balance: paidMap[name] - shareMap[name]
      };
    });

    var diffs = balances.map(function (b) {
      return { name: b.name, value: Math.round(b.balance) };
    });
    var drift = diffs.reduce(function (sum, d) {
      return sum + d.value;
    }, 0);
    if (drift !== 0 && diffs.length) {
      var biggest = 0;
      for (var k = 1; k < diffs.length; k += 1) {
        if (Math.abs(diffs[k].value) > Math.abs(diffs[biggest].value)) biggest = k;
      }
      diffs[biggest].value -= drift;
    }

    /* 실제 개인별 부담액 — 송금액과 1원까지 맞도록 반올림·보정된 차액에서 역산한다.
       (부담액 = 결제한 돈 − 받을 돈/보낼 돈의 차액, 합계는 총액과 같다)
       일부만 나눈 지출이 있으면 1인당 평균 대신 이 최소~최대를 안내한다. */
    var burdenValues = diffs.map(function (d, idx) {
      var burden = Math.round(paidMap[d.name]) - d.value;
      if (balances[idx]) balances[idx].burden = burden;
      return burden;
    });
    var burdenMin = burdenValues.length ? Math.min.apply(null, burdenValues) : 0;
    var burdenMax = burdenValues.length ? Math.max.apply(null, burdenValues) : 0;

    var debtors = diffs
      .filter(function (d) {
        return d.value < 0;
      })
      .map(function (d) {
        return { name: d.name, amount: -d.value };
      })
      .sort(function (a, b) {
        return b.amount - a.amount;
      });
    var creditors = diffs
      .filter(function (d) {
        return d.value > 0;
      })
      .map(function (d) {
        return { name: d.name, amount: d.value };
      })
      .sort(function (a, b) {
        return b.amount - a.amount;
      });

    var transfers = [];
    var i = 0;
    var j = 0;
    while (i < debtors.length && j < creditors.length) {
      var debtor = debtors[i];
      var creditor = creditors[j];
      var pay = Math.min(debtor.amount, creditor.amount);
      var amount = Math.round(pay);
      if (amount > 0) {
        transfers.push({
          from: debtor.name,
          to: creditor.name,
          amount: amount,
          key: debtor.name + "→" + creditor.name
        });
      }
      debtor.amount -= pay;
      creditor.amount -= pay;
      if (debtor.amount < 0.5) i += 1;
      if (creditor.amount < 0.5) j += 1;
    }

    return {
      members: names,
      expenses: counted,
      rates: safeRates,
      total: Math.round(total),
      count: count,
      perPerson: perShare.perPerson,
      perPersonMax: perShare.perPersonMax,
      perPersonRemainder: perShare.remainder,
      burdenMin: burdenMin,
      burdenMax: burdenMax,
      partial: partial,
      balances: balances,
      transfers: transfers,
      orphan: { count: orphanCount, total: orphanTotal }
    };
  }

  /**
   * 지출을 분류(식비·교통·숙소·쇼핑·관광·기타)별로 묶어 합계와 비중을 낸다.
   * 합계는 정산 총액과 1원까지, 비중은 100%까지 맞춘다(남는 차이는 가장 큰 분류에 준다).
   * 결제자가 멤버에 없어 정산에서 빠진 지출은 여기서도 모든다.
   */
  function categoryTotals(settlement) {
    var s = settlement || buildSettlement([], [], DEFAULT_RATES);
    var buckets = Object.create(null);
    var seen = [];
    ((s.expenses || [])).forEach(function (e) {
      var id = isCategory(e.category) ? e.category : "etc";
      if (!buckets[id]) {
        buckets[id] = { id: id, total: 0, count: 0 };
        seen.push(id);
      }
      buckets[id].total += toNumber(e.krw);
      buckets[id].count += 1;
    });
    if (!seen.length) return { total: 0, count: 0, rows: [] };

    var ranks = Object.create(null);
    CATEGORIES.forEach(function (cat, index) {
      ranks[cat.id] = index;
    });

    var rows = seen.map(function (id) {
      var cat = categoryOf(id);
      return {
        id: id,
        name: cat.name,
        emoji: cat.emoji,
        total: Math.round(buckets[id].total),
        count: buckets[id].count
      };
    });
    rows.sort(function (a, b) {
      if (b.total !== a.total) return b.total - a.total;
      return ranks[a.id] - ranks[b.id];
    });

    var total = Math.round(((s.expenses || [])).reduce(function (sum, e) {
      return sum + toNumber(e.krw);
    }, 0));
    /* 반올림 오차는 가장 큰 분류에 몰아 합계가 총액과 어긋나지 않게 한다. */
    var summed = rows.reduce(function (sum, row) {
      return sum + row.total;
    }, 0);
    if (summed !== total) rows[0].total += total - summed;

    if (total > 0) {
      var floorSum = 0;
      var leftovers = rows.map(function (row, index) {
        var exact = (row.total / total) * 100;
        var base = Math.floor(exact);
        row.percent = base;
        floorSum += base;
        return { index: index, rest: exact - base };
      });
      leftovers.sort(function (a, b) {
        return b.rest - a.rest;
      });
      var remain = 100 - floorSum;
      for (var i = 0; i < remain && i < leftovers.length; i += 1) {
        rows[leftovers[i].index].percent += 1;
      }
    } else {
      rows.forEach(function (row) {
        row.percent = 0;
      });
    }

    return {
      total: total,
      count: (s.expenses || []).length,
      rows: rows
    };
  }

  /** 지출에 실제로 쓰인 통화 목록 (환율 안내 줄에 쓴다). */
  function usedCurrencies(settlement) {
    var seen = Object.create(null);
    var out = [];
    ((settlement && settlement.expenses) || []).forEach(function (e) {
      if (isCurrency(e.currency) && !seen[e.currency]) {
        seen[e.currency] = true;
        out.push(e.currency);
      }
    });
    return out;
  }

  /**
   * "환율 ¥100=920원 · $1=1,380원" 한 줄.
   * 보여 줄 외화가 하나도 없으면(원화만 쓴 장부) 빈 "환율 " 줄이 남지 않도록 ""를 돌려준다.
   */
  function rateLine(rates, codes) {
    var safe = sanitizeRates(rates);
    var list = Array.isArray(codes) && codes.length ? codes.filter(isCurrency) : ["JPY", "USD"];
    var parts = [];
    list.forEach(function (code) {
      if (code === "KRW") return;
      var unit = rateUnit(code);
      var value = safe[code] * unit;
      parts.push(rateLabel(code) + "=" + formatInt(value, 2) + "원");
    });
    if (!parts.length) return "";
    return "환율 " + parts.join(" · ");
  }

  /**
   * 요약형 공유 문구 — 지출이 많아도 단톡방에 짧게 붙도록 핵심만 남긴다.
   * 여행 이름·총액·1인당·보낼 돈 위주이고, 지출 내역은 건수만 알려 준다.
   */
  function buildShareBrief(settlement, options) {
    var s = settlement || buildSettlement([], [], DEFAULT_RATES);
    var opts = options && typeof options === "object" ? options : {};
    var dateLabel = typeof opts.dateLabel === "string" ? opts.dateLabel : "";
    var tripName = typeof opts.tripName === "string" ? opts.tripName.trim() : "";
    var settled = opts.settled && typeof opts.settled === "object" ? opts.settled : {};
    var head = "🧳 트립킷 정산";
    if (tripName) head += " · " + tripName;
    if (dateLabel) head += " · " + dateLabel;
    var lines = [head];

    if (!s.count) {
      lines.push("아직 적은 지출이 없어요.");
      return lines.join("\n");
    }

    lines.push("총 " + formatWon(s.total) + " · " + s.members.length + "명 · " + perPersonSummary(s));

    if (s.transfers && s.transfers.length) {
      lines.push("💸 보낼 돈");
      s.transfers.forEach(function (t) {
        var sent = toNumber(settled[t.key]) === t.amount;
        lines.push("· " + t.from + " → " + t.to + " " + formatWon(t.amount) + (sent ? " ✓ 완료" : ""));
      });
    } else {
      lines.push("💸 보낼 돈 없음");
    }

    if (s.orphan && s.orphan.count) {
      lines.push("※ 결제자가 멤버에 없는 지출 " + s.orphan.count + "건은 빠져 있어요.");
    }
    lines.push("지출 " + s.expenses.length + "건 · 자세한 내역은 트립킷에서");
    return lines.join("\n");
  }

  /** 단톡방에 붙여넣을 정산 공유 문구. options.mode가 "brief"면 요약형으로 쓴다. */
  function buildShareText(settlement, options) {
    var s = settlement || buildSettlement([], [], DEFAULT_RATES);
    var opts = options && typeof options === "object" ? options : {};
    if (opts.mode === "brief") return buildShareBrief(s, opts);
    var dateLabel = typeof opts.dateLabel === "string" ? opts.dateLabel : "";
    var tripName = typeof opts.tripName === "string" ? opts.tripName.trim() : "";
    var settled = opts.settled && typeof opts.settled === "object" ? opts.settled : {};
    var head = "🧳 트립킷 정산";
    if (tripName) head += " · " + tripName;
    if (dateLabel) head += " · " + dateLabel;
    var lines = [head];

    if (s.count) {
      lines.push("총 " + formatWon(s.total) + " · " + s.members.length + "명 · " + perPersonSummary(s));
    } else {
      lines.push("아직 적은 지출이 없어요.");
    }
    var rateText = rateLine(s.rates, usedCurrencies(s));
    if (rateText) lines.push(rateText);
    lines.push("");

    if (s.transfers && s.transfers.length) {
      lines.push("💸 보낼 돈");
      s.transfers.forEach(function (t) {
        var sent = toNumber(settled[t.key]) === t.amount;
        lines.push("· " + t.from + " → " + t.to + " " + formatWon(t.amount) + (sent ? " ✓ 완료" : ""));
      });
    } else {
      lines.push("💸 보낼 돈 없음");
    }

    if (s.expenses && s.expenses.length) {
      lines.push("");
      lines.push("🧾 지출 내역");
      s.expenses.forEach(function (e) {
        var cat = categoryOf(e.category);
        var when = shortDate(e.date);
        var extra = e.participants && e.participants.length && e.participants.length < s.members.length
          ? " · " + e.participants.length + "명"
          : "";
        lines.push(
          "· " + (when ? when + " " : "") + cat.emoji + " " + e.title + " " + formatMoney(e.amount, e.currency) +
            " (" + e.payer + " 결제" + extra + ")"
        );
      });
    }

    if (s.orphan && s.orphan.count) {
      lines.push("");
      lines.push("※ 결제자가 멤버에 없는 지출 " + s.orphan.count + "건은 빠져 있어요.");
    }

    return lines.join("\n");
  }

  /**
   * 카톡 공유용 정산표 이미지에 그릴 내용(순수 데이터).
   * 실제 그리기는 화면(app.js)이 Canvas로 한다.
   */
  function buildSettlementImage(settlement, options) {
    var s = settlement || buildSettlement([], [], DEFAULT_RATES);
    var opts = options && typeof options === "object" ? options : {};
    var settled = opts.settled && typeof opts.settled === "object" ? opts.settled : {};
    var tripName = typeof opts.tripName === "string" ? opts.tripName.trim() : "";
    var dateLabel = typeof opts.dateLabel === "string" ? opts.dateLabel : "";

    var maxRows = 14;
    var expenses = s.expenses.slice(0, maxRows).map(function (e) {
      var cat = categoryOf(e.category);
      return {
        date: shortDate(e.date),
        title: e.title,
        category: cat.name,
        emoji: cat.emoji,
        amount: formatMoney(e.amount, e.currency),
        payer: e.payer,
        krw: formatWon(e.krw),
        participants: e.participants && e.participants.length < s.members.length ? e.participants.length + "명" : ""
      };
    });

    return {
      tripName: tripName,
      dateLabel: dateLabel,
      title: "트립킷 정산",
      headline: s.count ? "총 " + formatWon(s.total) : "지출 없음",
      subline: s.count
        ? s.members.length + "명 · " + perPersonSummary(s)
        : "지출을 적으면 여기에 정산표가 만들어져요",
      rateText: s.count ? rateLine(s.rates, usedCurrencies(s)) : "",
      transfers: s.transfers.map(function (t) {
        return { text: t.from + " → " + t.to, amount: formatWon(t.amount), done: toNumber(settled[t.key]) === t.amount };
      }),
      expenses: expenses,
      moreCount: s.expenses.length > maxRows ? s.expenses.length - maxRows : 0,
      footer: "모든 기록은 이 기기에만 저장돼요"
    };
  }

  /* ---------------- 엑셀(CSV) 내려받기 ---------------- */
  /* 한국 엑셀은 UTF-8 BOM이 없으면 한글을 깨뜨린다. 파일 맨 앞에 반드시 붙인다. */
  var CSV_BOM = "\uFEFF";
  var BACKUP_MAX_CHARS = 4000000;

  /** CSV 한 칸. 쉼표·따옴표·줄바꿈·앞뒤 공백이 있으면 따옴표로 감싸고, 따옴표는 두 번 쓴다. */
  function csvCell(value) {
    var text = value === undefined || value === null ? "" : String(value);
    if (/[",\r\n]/.test(text) || /^\s|\s$/.test(text)) {
      return '"' + text.replace(/"/g, '""') + '"';
    }
    return text;
  }

  function csvRow(cells) {
    return cells.map(csvCell).join(",");
  }

  /** 엑셀에서 바로 더할 수 있게 기호·쉼표 없이 숫자만 남긴다(소수 2자리). */
  function csvNumber(value) {
    var n = toNumber(value);
    if (!isFinite(n)) n = 0;
    return String(Math.round(n * 100) / 100);
  }

  /** 파일 이름에 쓸 수 없는 문자를 걷어내고 공백은 하이픈으로 바꾼다. */
  function fileNamePart(name) {
    var text = typeof name === "string" ? name.trim() : "";
    text = text
      .replace(/[\\/:*?"<>|\u0000-\u001f]/g, " ")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^-+|-+$/g, "");
    return text.slice(0, 40) || "여행";
  }

  /** "2026-12-13" → "20261213". 날짜가 없으면 오늘. */
  function compactDate(value) {
    var text = typeof value === "string" ? value.trim() : "";
    var m = text.match(/^(\d{4})-?(\d{2})-?(\d{2})/);
    if (m) return m[1] + m[2] + m[3];
    var d = new Date();
    var mm = String(d.getMonth() + 1);
    var dd = String(d.getDate());
    if (mm.length < 2) mm = "0" + mm;
    if (dd.length < 2) dd = "0" + dd;
    return d.getFullYear() + mm + dd;
  }

  function csvFileName(tripName, dateValue) {
    return "tripkit-" + fileNamePart(tripName) + "-" + compactDate(dateValue) + ".csv";
  }

  function backupFileName(dateValue) {
    return "tripkit-backup-" + compactDate(dateValue) + ".json";
  }

  /**
   * 정산 결과를 엑셀용 CSV 한 장으로 만든다.
   * 여행 정보 → 정산 요약 → 지출 상세 순서, 줄바꿈은 엑셀이 잘 읽는 CRLF, 맨 앞에 BOM.
   */
  function buildCsv(settlement, options) {
    var s = settlement || buildSettlement([], [], DEFAULT_RATES);
    var opts = options && typeof options === "object" ? options : {};
    var tripName = typeof opts.tripName === "string" ? opts.tripName.trim() : "";
    var dateLabel = typeof opts.dateLabel === "string" ? opts.dateLabel : "";
    var settled = opts.settled && typeof opts.settled === "object" ? opts.settled : {};

    var rows = [];
    rows.push(csvRow(["트립킷 정산 장부"]));
    rows.push(csvRow(["여행 이름", tripName]));
    rows.push(csvRow(["정산 날짜", dateLabel]));
    rows.push(csvRow(["인원", s.members.length + "명"]));
    var rateText = "지출 없음";
    if (s.count) {
      rateText = rateLine(s.rates, usedCurrencies(s)).replace(/^환율\s*/, "").trim();
      if (!rateText) rateText = "원화 장부";
    }
    rows.push(csvRow(["환율", rateText]));
    rows.push(csvRow(["총 지출액(원)", csvNumber(s.total)]));
    if (s.partial) {
      rows.push(
        csvRow(["1인당(원)", csvNumber(s.burdenMin) + "~" + csvNumber(s.burdenMax) + " (일부만 나눈 지출 포함)"])
      );
    } else {
      rows.push(csvRow(["1인당(원)", csvNumber(s.perPerson)]));
    }
    rows.push("");

    rows.push(csvRow(["정산 요약"]));
    rows.push(csvRow(["보내는 사람", "받는 사람", "금액(원)", "상태"]));
    if (s.transfers.length) {
      s.transfers.forEach(function (t) {
        rows.push(csvRow([t.from, t.to, csvNumber(t.amount), toNumber(settled[t.key]) === t.amount ? "완료" : "미완료"]));
      });
    } else {
      rows.push(csvRow(["보낼 돈 없음"]));
    }
    rows.push("");

    rows.push(csvRow(["지출 상세"]));
    rows.push(
      csvRow([
        "날짜",
        "카테고리",
        "내용",
        "통화",
        "외화 금액",
        "환산 원화(원)",
        "결제자",
        "참여 인원",
        "참여자",
        "1인당 부담금(원)"
      ])
    );
    // 장부는 날짜 순(이른 날 먼저)으로 적는다. 날짜 없는 지출은 맨 뒤로.
    var ordered = s.expenses.slice().sort(function (a, b) {
      var da = a.date || "9999-99-99";
      var db = b.date || "9999-99-99";
      if (da === db) return 0;
      return da < db ? -1 : 1;
    });
    ordered.forEach(function (e) {
      var cat = categoryOf(e.category);
      rows.push(
        csvRow([
          e.date || "",
          cat.name,
          e.title,
          e.currency,
          csvNumber(e.amount),
          csvNumber(e.krw),
          e.payer,
          e.participants.length,
          e.participants.join(" / "),
          csvNumber(e.share)
        ])
      );
    });

    if (s.orphan && s.orphan.count) {
      rows.push("");
      rows.push(csvRow(["※ 결제자가 멤버 목록에 없는 지출 " + s.orphan.count + "건은 정산에서 빠졌어요."]));
    }
    rows.push("");
    rows.push(csvRow(["트립킷 · 모든 기록은 이 기기에만 저장돼요"]));
    return CSV_BOM + rows.join("\r\n") + "\r\n";
  }

  /* ---------------- 장부 백업 · 불러오기 ---------------- */

  /** 저장된 여행 장부 전부를 백업 JSON 한 장으로 만든다. */
  function buildBackup(store, options) {
    var opts = options && typeof options === "object" ? options : {};
    var normalized = normalizeStore(store);
    if (!normalized) return "";
    var now = typeof opts.now === "number" ? opts.now : Date.now();
    var payload = {
      app: "tripkit",
      kind: "backup",
      version: normalized.version,
      exportedAt: new Date(now).toISOString(),
      tripCount: normalized.trips.length,
      activeId: normalized.activeId,
      trips: normalized.trips
    };
    return JSON.stringify(payload, null, 2);
  }

  /**
   * 백업 파일 글자를 검사해 장부 저장소로 되돌린다.
   * 형식이 다르면 { ok:false, error:이유 }, 맞으면 { ok:true, store, tripCount, expenseCount }.
   */
  function parseBackup(text, options) {
    var opts = options && typeof options === "object" ? options : {};
    var maxChars = typeof opts.maxChars === "number" ? opts.maxChars : BACKUP_MAX_CHARS;
    if (typeof text !== "string" || !text.trim()) {
      return { ok: false, error: "파일이 비어 있어요." };
    }
    if (text.length > maxChars) {
      return { ok: false, error: "파일이 너무 커요. 4MB 이하 백업 파일만 불러올 수 있어요." };
    }
    var data;
    try {
      data = JSON.parse(text.replace(/^\uFEFF/, ""));
    } catch (e) {
      return { ok: false, error: "JSON 형식이 아니에요. 트립킷에서 백업한 .json 파일인지 확인해 주세요." };
    }
    if (!data || typeof data !== "object" || Array.isArray(data)) {
      return { ok: false, error: "트립킷 장부 백업 파일이 아니에요." };
    }
    if (!Array.isArray(data.trips)) {
      return { ok: false, error: "장부 목록(trips)이 없어요. 트립킷에서 내려받은 백업 파일인지 확인해 주세요." };
    }
    var items = data.trips.filter(function (trip) {
      return trip && typeof trip === "object" && !Array.isArray(trip);
    });
    if (!items.length) {
      return { ok: false, error: "장부가 하나도 없는 파일이에요." };
    }
    if (items.length > MAX_TRIPS) {
      return { ok: false, error: "여행이 " + MAX_TRIPS + "개를 넘어 불러올 수 없어요." };
    }
    var store = normalizeStore({ version: 2, activeId: data.activeId, trips: items });
    if (!store) {
      return { ok: false, error: "장부 내용을 읽을 수 없어요. 파일이 손상됐을 수 있어요." };
    }
    var expenseCount = store.trips.reduce(function (total, trip) {
      return total + trip.expenses.length;
    }, 0);
    return { ok: true, store: store, tripCount: store.trips.length, expenseCount: expenseCount };
  }

  /** $800 기본 면세 한도 계산. */
  function dutyStatus(spentUsd, limitUsd) {
    var limit = toNumber(limitUsd) > 0 ? toNumber(limitUsd) : DUTY_LIMIT_USD;
    var raw = toNumber(spentUsd);
    var spent = raw < 0 ? 0 : raw;
    var remaining = limit - spent;
    var over = remaining < 0 ? -remaining : 0;
    return {
      spent: Math.round(spent * 100) / 100,
      limit: limit,
      remaining: remaining > 0 ? Math.round(remaining * 100) / 100 : 0,
      over: Math.round(over * 100) / 100,
      level: over > 0 ? "over" : remaining <= limit * 0.15 ? "warn" : "ok"
    };
  }

  /** 면세 구매액(달러)의 원화 환산 — 1/N 정산의 USD 환율을 따른다. */
  function dutyKrw(spentUsd, usdRate) {
    var rate = toNumber(usdRate) > 0 ? toNumber(usdRate) : DEFAULT_RATES.USD;
    var spent = toNumber(spentUsd);
    if (spent < 0) spent = 0;
    return Math.round(spent * rate);
  }

  /* ---------------- 여행 장부(트립) ---------------- */

  /** 체크 표시용 참/거짓 지도만 남긴다. */
  function normalizeFlagMap(map) {
    var out = {};
    if (!map || typeof map !== "object") return out;
    Object.keys(map).forEach(function (key) {
      if (map[key] === true) out[key] = true;
    });
    return out;
  }

  /**
   * 정산 완료 표시. 송금 하나를 "보냄"으로 체크하면 그때의 금액을 함께 적어 둔다.
   * 금액이 바뀌면 예전 체크는 더 이상 맞지 않으므로 화면에서 저절로 풀린다.
   */
  function normalizeSettled(map) {
    var out = {};
    if (!map || typeof map !== "object") return out;
    Object.keys(map).forEach(function (key) {
      var amount = toNumber(map[key]);
      if (amount > 0) out[key] = Math.round(amount);
    });
    return out;
  }

  function normalizeName(value, fallback) {
    var name = typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
    if (!name) return fallback;
    return name.slice(0, 24);
  }

  /** 여행 하나를 만든다. legacy는 예전 버전에 있던 값(마이그레이션용). */
  function makeTrip(options) {
    var opts = options && typeof options === "object" ? options : {};
    var legacy = opts.legacy && typeof opts.legacy === "object" ? opts.legacy : {};
    var now = typeof opts.now === "number" ? opts.now : Date.now();
    var id = typeof opts.id === "string" && opts.id ? opts.id : "t" + now.toString(36) + Math.random().toString(36).slice(2, 5);
    var members = normalizeMembers(legacy.members);
    if (!members.length) members = DEFAULT_MEMBERS.slice();
    var course = legacy.course && typeof legacy.course === "object" ? legacy.course : {};

    return {
      id: id,
      name: normalizeName(opts.name || legacy.name, "내 여행"),
      preset: isPreset(opts.preset) ? opts.preset : "",
      createdAt: typeof legacy.createdAt === "number" ? legacy.createdAt : now,
      members: members,
      expenses: normalizeExpenses(legacy.expenses),
      rates: sanitizeRates(legacy.rates),
      rateSource: "default",
      rateUpdatedAt: "",
      duty: Math.max(0, toNumber(legacy.duty)),
      dutyLimit: DUTY_LIMIT_USD,
      course: normalizeCourse(course),
      stops: normalizeFlagMap(legacy.stops),
      checks: normalizeFlagMap(legacy.checks),
      customChecks: normalizeCustomChecks(legacy.customChecks),
      customStops: normalizeCustomStops(legacy.customStops),
      stopEdits: normalizeStopEdits(legacy.stopEdits),
      stopHidden: normalizeFlagMap(legacy.stopHidden),
      settled: normalizeSettled(legacy.settled)
    };
  }

  /** 저장된 여행 하나를 안전한 모양으로 정리한다. */
  function normalizeTrip(raw) {
    var trip = makeTrip({
      id: raw && raw.id != null ? String(raw.id) : "",
      name: raw && raw.name,
      preset: raw && raw.preset,
      now: raw && typeof raw.createdAt === "number" ? raw.createdAt : Date.now(),
      legacy: raw || {}
    });
    if (raw && typeof raw.rateSource === "string" && ["default", "manual", "live", "preset"].indexOf(raw.rateSource) !== -1) {
      trip.rateSource = raw.rateSource;
    }
    if (raw && typeof raw.rateUpdatedAt === "string") trip.rateUpdatedAt = raw.rateUpdatedAt;
    if (raw && toNumber(raw.dutyLimit) > 0) trip.dutyLimit = toNumber(raw.dutyLimit);
    return trip;
  }

  /** 예전 버전(단일 장부) 값 → 여행 장부 저장소. 처음 설치한 사람은 기본 여행 하나가 생긴다. */
  function migrateLegacy(legacy, options) {
    var opts = options && typeof options === "object" ? options : {};
    var trip = makeTrip({
      name: opts.name || "내 여행",
      now: opts.now,
      legacy: legacy || {}
    });
    return { version: 2, activeId: trip.id, trips: [trip] };
  }

  function normalizeStore(raw) {
    if (!raw || typeof raw !== "object" || !Array.isArray(raw.trips) || !raw.trips.length) return null;
    var seen = Object.create(null);
    var trips = [];
    raw.trips.slice(0, MAX_TRIPS).forEach(function (item, index) {
      var trip = normalizeTrip(item);
      if (seen[trip.id]) trip.id = trip.id + "-" + index;
      seen[trip.id] = true;
      trips.push(trip);
    });
    var activeId = typeof raw.activeId === "string" && seen[raw.activeId] ? raw.activeId : trips[0].id;
    return { version: 2, activeId: activeId, trips: trips };
  }

  function findTrip(store, id) {
    if (!store || !Array.isArray(store.trips)) return null;
    for (var i = 0; i < store.trips.length; i += 1) {
      if (store.trips[i].id === id) return store.trips[i];
    }
    return null;
  }

  return {
    DEFAULT_RATES: DEFAULT_RATES,
    CURRENCY_ORDER: CURRENCY_ORDER,
    CURRENCY_INFO: CURRENCY_INFO,
    DUTY_LIMIT_USD: DUTY_LIMIT_USD,
    MAX_RATE: MAX_RATE,
    MAX_TRIPS: MAX_TRIPS,
    DEFAULT_MEMBERS: DEFAULT_MEMBERS,
    CATEGORIES: CATEGORIES,
    PRESETS: PRESETS,
    COURSE_STYLES: COURSE_STYLES,
    COURSE_CITIES: COURSE_CITIES,
    COURSES: COURSES,
    PRESET_CITY: PRESET_CITY,
    cityById: cityById,
    courseStops: courseStops,
    finalConsonant: finalConsonant,
    hasBatchim: hasBatchim,
    withJosa: withJosa,
    withRo: withRo,
    withIeyo: withIeyo,
    buildCourseText: buildCourseText,
    presetCity: presetCity,
    courseGroups: courseGroups,
    hasCourseGroup: hasCourseGroup,
    normalizeCourse: normalizeCourse,
    courseKey: courseKey,
    stopBaseKey: stopBaseKey,
    customStopKey: customStopKey,
    STOP_NAME_MAX: STOP_NAME_MAX,
    STOP_DESC_MAX: STOP_DESC_MAX,
    MAX_CUSTOM_STOPS: MAX_CUSTOM_STOPS,
    COURSE_DAYS: COURSE_DAYS,
    MAX_COURSE_DAYS: MAX_COURSE_DAYS,
    spanDayCount: spanDayCount,
    cityDayCount: cityDayCount,
    normalizeCourseDays: normalizeCourseDays,
    courseDays: courseDays,
    extendCourseDay: extendCourseDay,
    isRemovableCourseDay: isRemovableCourseDay,
    removeCourseDay: removeCourseDay,
    normalizeDay: normalizeDay,
    dayLabel: dayLabel,
    groupStopsByDay: groupStopsByDay,
    normalizeStopTime: normalizeStopTime,
    validateStopInput: validateStopInput,
    normalizeCustomStops: normalizeCustomStops,
    normalizeStopEdits: normalizeStopEdits,
    makeCustomStopId: makeCustomStopId,
    courseStopView: courseStopView,
    courseStopNames: courseStopNames,
    addCustomStop: addCustomStop,
    updateCustomStop: updateCustomStop,
    removeCustomStop: removeCustomStop,
    restoreCustomStop: restoreCustomStop,
    applyStopEdit: applyStopEdit,
    hideStop: hideStop,
    unhideStop: unhideStop,
    courseHasCustom: courseHasCustom,
    resetCourseStops: resetCourseStops,
    CHECK_MAX_LEN: CHECK_MAX_LEN,
    MAX_CUSTOM_CHECKS: MAX_CUSTOM_CHECKS,
    DEFAULT_CHECKS: DEFAULT_CHECKS,
    validateCheckLabel: validateCheckLabel,
    normalizeCustomChecks: normalizeCustomChecks,
    makeCustomCheckId: makeCustomCheckId,
    addCustomCheck: addCustomCheck,
    removeCustomCheck: removeCustomCheck,
    restoreCustomCheck: restoreCustomCheck,
    customCheckKey: customCheckKey,
    toNumber: toNumber,
    isPlainNumber: isPlainNumber,
    ratesFromInputs: ratesFromInputs,
    ratesFromFields: ratesFromFields,
    ratesFromApi: ratesFromApi,
    shouldShowOfflineBanner: shouldShowOfflineBanner,
    isCurrency: isCurrency,
    currencyInfo: currencyInfo,
    rateUnit: rateUnit,
    rateLabel: rateLabel,
    isCategory: isCategory,
    categoryOf: categoryOf,
    isPreset: isPreset,
    presetById: presetById,
    presetLabel: presetLabel,
    presetMark: presetMark,
    tripCurrency: tripCurrency,
    rateSummary: rateSummary,
    applyPreset: applyPreset,
    normalizeDate: normalizeDate,
    shortDate: shortDate,
    sanitizeRates: sanitizeRates,
    rateOf: rateOf,
    toKrw: toKrw,
    formatInt: formatInt,
    formatWon: formatWon,
    formatMoney: formatMoney,
    moneyRange: moneyRange,
    splitPerPerson: splitPerPerson,
    validateAmountInput: validateAmountInput,
    normalizeMembers: normalizeMembers,
    normalizeExpenses: normalizeExpenses,
    buildSettlement: buildSettlement,
    categoryTotals: categoryTotals,
    usedCurrencies: usedCurrencies,
    buildShareText: buildShareText,
    buildShareBrief: buildShareBrief,
    buildSettlementImage: buildSettlementImage,
    CSV_BOM: CSV_BOM,
    csvCell: csvCell,
    buildCsv: buildCsv,
    csvFileName: csvFileName,
    backupFileName: backupFileName,
    buildBackup: buildBackup,
    parseBackup: parseBackup,
    rateLine: rateLine,
    dutyStatus: dutyStatus,
    dutyKrw: dutyKrw,
    normalizeFlagMap: normalizeFlagMap,
    normalizeSettled: normalizeSettled,
    makeTrip: makeTrip,
    normalizeTrip: normalizeTrip,
    migrateLegacy: migrateLegacy,
    normalizeStore: normalizeStore,
    findTrip: findTrip
  };
});
