/* 트립킷 TripKit — 화면 동작
   계산은 calc.js(순수 함수)로, 여기서는 DOM만 다룬다.
   사용자가 넣은 값은 모두 textContent로만 그려서 스크립트가 실행되지 않게 한다. */
(function () {
  "use strict";

  var Calc = window.TripKitCalc;
  if (!Calc) return;

  var KEYS = {
    members: "tripkit.members.v1",
    expenses: "tripkit.expenses.v1",
    rates: "tripkit.rates.v1",
    course: "tripkit.course.v1",
    stops: "tripkit.stops.v1",
    checks: "tripkit.checks.v1",
    duty: "tripkit.duty.v1",
    panel: "tripkit.panel.v1",
    lastEntry: "tripkit.lastEntry.v1"
  };

  var DEFAULT_MEMBERS = ["나", "친구 1", "친구 2"];

  /* ---------------- 저장소 (localStorage 안전 래퍼) ---------------- */
  var memory = {};

  function readJSON(key, fallback) {
    var raw = null;
    try {
      raw = window.localStorage.getItem(key);
    } catch (e) {
      raw = null;
    }
    if (raw === null || raw === undefined) {
      return Object.prototype.hasOwnProperty.call(memory, key) ? memory[key] : fallback;
    }
    try {
      var parsed = JSON.parse(raw);
      return parsed === null ? fallback : parsed;
    } catch (e) {
      return fallback;
    }
  }

  function writeJSON(key, value) {
    memory[key] = value;
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (e) {
      /* 사생활 보호 모드·용량 초과: 메모리 사본만 유지한다 */
    }
  }

  /* ---------------- 작은 도우미 ---------------- */
  function $(id) {
    return document.getElementById(id);
  }

  function el(tag, className, text) {
    var node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  var toastTimer = null;
  function toast(message) {
    var box = $("toast");
    if (!box) return;
    box.textContent = message;
    box.classList.add("show");
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(function () {
      box.classList.remove("show");
    }, 2600);
  }

  function todayLabel() {
    var d = new Date();
    var mm = String(d.getMonth() + 1);
    var dd = String(d.getDate());
    return d.getFullYear() + "." + mm + "." + dd;
  }

  /* ---------------- 두 번 누르기 방지 ---------------- */
  /* 모바일에서 같은 항목을 빠르게 두 번 누르면 클릭이 두 번 들어와
     체크가 켜졌다가 곧바로 꺼진다. 같은 항목은 짧은 시간 안의 두 번째 누름을 무시한다. */
  var TAP_GUARD_MS = 400;
  var lastTap = Object.create(null);

  function tapAllowed(key) {
    var now = Date.now();
    if (lastTap[key] && now - lastTap[key] < TAP_GUARD_MS) return false;
    lastTap[key] = now;
    return true;
  }

  /* ---------------- 상태 ---------------- */
  var state = {
    members: Calc.normalizeMembers(readJSON(KEYS.members, DEFAULT_MEMBERS)),
    expenses: readJSON(KEYS.expenses, []),
    rates: Calc.sanitizeRates(readJSON(KEYS.rates, Calc.DEFAULT_RATES)),
    settlement: null
  };
  if (!state.members.length) state.members = DEFAULT_MEMBERS.slice();

  function saveLedger() {
    writeJSON(KEYS.members, state.members);
    writeJSON(KEYS.expenses, state.expenses);
    writeJSON(KEYS.rates, state.rates);
  }

  /* ---------------- 코스 데이터 ---------------- */
  var CITIES = [
    { id: "matsuyama", name: "마쓰야마", flag: "🇯🇵", span: "당일", note: "도고 온천 · 도미밥" },
    { id: "takamatsu", name: "다카마쓰", flag: "🇯🇵", span: "1박 2일", note: "사누키 우동 · 세토내해" },
    { id: "fukuoka", name: "후쿠오카", flag: "🇯🇵", span: "1박 2일", note: "야타이 · 라멘" },
    { id: "osaka", name: "오사카", flag: "🇯🇵", span: "2박 3일", note: "도톤보리 · 쿠시카쓰" },
    { id: "gangneung", name: "강릉", flag: "🌊", span: "당일", note: "바다 · 커피거리" },
    { id: "gyeongju", name: "경주", flag: "🏛️", span: "1박 2일", note: "야경 · 한옥" },
    { id: "busan", name: "부산", flag: "🌉", span: "1박 2일", note: "바다 · 시장" }
  ];

  var STYLES = [
    { id: "food", name: "🍜 맛집·카페" },
    { id: "photo", name: "📸 풍경·인생샷" },
    { id: "night", name: "🌙 야경·한잔" }
  ];

  var COURSES = {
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
    }
  };

  var AIRLINES = [
    { id: "jeju", name: "제주항공", carry: "10kg (1개 + 소형 1개)", check: "15kg (특가 운임 제외)", size: "55×40×20cm", tip: "보조배터리는 기내만" },
    { id: "jin", name: "진에어", carry: "10kg (1개)", check: "15kg 기본 포함", size: "55×40×20cm", tip: "국제선 15kg 무료" },
    { id: "tway", name: "티웨이", carry: "10kg (1개)", check: "15kg (이벤트 운임 제외)", size: "55×40×20cm", tip: "온라인 사전 추가가 저렴" },
    { id: "ke", name: "대한항공", carry: "10kg (1개 + 개인 1개)", check: "23kg 1개 기본", size: "55×40×20cm", tip: "일반석도 23kg 넉넉" },
    { id: "oz", name: "아시아나", carry: "10kg (1개 + 소형 1개)", check: "23kg 1개 기본", size: "55×40×20cm", tip: "마일리지 승급 시 추가" }
  ];

  var CHECKS = [
    { key: "passport", label: "여권 유효기간 6개월 이상 확인" },
    { key: "battery", label: "보조배터리·라이터는 기내 가방에" },
    { key: "liquid", label: "액체류 100ml 이하, 1L 지퍼백에" },
    { key: "esim", label: "eSIM·로밍 준비, 트래블카드 환전" },
    { key: "offline", label: "항공권·숙소 바우처 오프라인 저장" },
    { key: "entry", label: "입국신고 QR(Visit Japan Web 등) 미리 작성" }
  ];

  /* ---------------- 탭 ---------------- */
  var PANELS = ["split", "course", "bag"];

  function activatePanel(id, options) {
    if (PANELS.indexOf(id) === -1) id = "split";
    PANELS.forEach(function (p) {
      var panel = $("panel-" + p);
      var btn = $("tab-" + p);
      var on = p === id;
      if (panel) panel.classList.toggle("active", on);
      if (btn) {
        btn.classList.toggle("active", on);
        btn.setAttribute("aria-selected", on ? "true" : "false");
        btn.tabIndex = on ? 0 : -1;
      }
    });
    writeJSON(KEYS.panel, id);
    if (!options || options.scroll !== false) window.scrollTo(0, 0);
  }

  function setupTabs() {
    var buttons = PANELS.map(function (p) {
      return $("tab-" + p);
    }).filter(Boolean);

    buttons.forEach(function (btn, index) {
      btn.addEventListener("click", function () {
        activatePanel(btn.getAttribute("data-panel"));
      });
      btn.addEventListener("keydown", function (ev) {
        var step = ev.key === "ArrowRight" ? 1 : ev.key === "ArrowLeft" ? -1 : 0;
        if (!step) return;
        ev.preventDefault();
        var next = buttons[(index + step + buttons.length) % buttons.length];
        next.focus();
        activatePanel(next.getAttribute("data-panel"), { scroll: false });
      });
    });

    window.addEventListener("hashchange", function () {
      activatePanel((window.location.hash || "").replace("#", ""), { scroll: false });
    });
  }

  /* ---------------- 멤버 ---------------- */
  function renderMembers() {
    var chips = $("memberChips");
    chips.textContent = "";
    state.members.forEach(function (name) {
      var li = document.createElement("li");
      var btn = el("button", "chip chip-mem");
      btn.type = "button";
      btn.setAttribute("aria-label", name + " 삭제");
      btn.appendChild(el("span", "chip-name", name));
      btn.appendChild(el("span", "chip-x", "✕"));
      li.appendChild(btn);
      chips.appendChild(li);
    });
    $("memberCount").textContent = state.members.length + "명";

    var select = $("expensePayer");
    var previous = select.value;
    select.textContent = "";
    state.members.forEach(function (name) {
      var option = document.createElement("option");
      option.value = name;
      option.textContent = name;
      select.appendChild(option);
    });
    if (previous && state.members.indexOf(previous) !== -1) select.value = previous;
  }

  function setupMembers() {
    $("memberForm").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var input = $("memberInput");
      var name = input.value.trim().replace(/\s+/g, " ");
      if (!name) {
        input.focus();
        return;
      }
      if (state.members.length >= 12) {
        toast("멤버는 12명까지 넣을 수 있어요.");
        return;
      }
      if (state.members.indexOf(name) !== -1) {
        toast("이미 있는 이름이에요.");
        input.select();
        return;
      }
      state.members.push(name);
      saveLedger();
      input.value = "";
      renderMembers();
      renderSettlement();
      toast(name + " 님을 추가했어요.");
    });

    $("memberChips").addEventListener("click", function (ev) {
      var btn = ev.target.closest ? ev.target.closest(".chip-mem") : null;
      if (!btn) return;
      var name = btn.querySelector(".chip-name").textContent;
      if (state.members.length <= 1) {
        toast("최소 한 명은 있어야 해요.");
        return;
      }
      var owned = state.expenses.filter(function (e) {
        return e && e.payer === name;
      });
      if (owned.length) {
        var ok = window.confirm(
          name + " 님이 결제한 지출 " + owned.length + "건도 같이 지울까요?\n(정산 금액이 바뀝니다)"
        );
        if (!ok) return;
        state.expenses = state.expenses.filter(function (e) {
          return !e || e.payer !== name;
        });
      }
      state.members = state.members.filter(function (m) {
        return m !== name;
      });
      saveLedger();
      renderAll();
      toast(name + " 님을 목록에서 뺐어요.");
    });
  }

  /* ---------------- 지출 ---------------- */
  function setupExpenses() {
    var form = $("expenseForm");
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var titleInput = $("expenseTitle");
      var amountInput = $("expenseAmount");
      var title = titleInput.value.trim();
      var rawAmount = amountInput.value.trim();
      var amount = Calc.toNumber(rawAmount);

      if (!title) {
        titleInput.focus();
        toast("무엇에 썼는지 적어주세요.");
        return;
      }
      if (rawAmount && !Calc.isPlainNumber(rawAmount)) {
        amountInput.focus();
        toast("금액은 숫자로만 적어주세요. (예: 12000)");
        return;
      }
      if (!(amount > 0)) {
        amountInput.focus();
        toast("금액을 0보다 크게 적어주세요.");
        return;
      }
      if (amount > 100000000) {
        amountInput.focus();
        toast("금액이 너무 커요. 1억 미만으로 적어주세요.");
        return;
      }
      var payer = $("expensePayer").value;
      if (!payer) {
        toast("결제한 멤버를 먼저 추가해주세요.");
        return;
      }

      state.expenses.unshift({
        id: "ex-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7),
        title: title.slice(0, 40),
        amount: Math.round(amount * 100) / 100,
        currency: $("expenseCurrency").value,
        payer: payer
      });
      writeJSON(KEYS.lastEntry, { currency: $("expenseCurrency").value, payer: payer });
      saveLedger();
      renderSettlement();

      titleInput.value = "";
      amountInput.value = "";
      titleInput.focus();
      toast("지출을 추가했어요.");
    });

    $("expenseList").addEventListener("click", function (ev) {
      var btn = ev.target.closest ? ev.target.closest(".del-btn") : null;
      if (!btn) return;
      var id = btn.getAttribute("data-id");
      state.expenses = state.expenses.filter(function (e) {
        return !e || String(e.id) !== id;
      });
      saveLedger();
      renderSettlement();
      toast("지출을 지웠어요.");
    });

    $("clearBtn").addEventListener("click", function () {
      if (!state.expenses.length) {
        toast("지울 지출이 없어요.");
        return;
      }
      if (!window.confirm("지출 내역 " + state.expenses.length + "건을 모두 지울까요? 되돌릴 수 없어요.")) return;
      state.expenses = [];
      saveLedger();
      renderSettlement();
      toast("지출 내역을 비웠어요.");
    });

    $("copyBtn").addEventListener("click", function () {
      var text = Calc.buildShareText(state.settlement || Calc.buildSettlement(state.members, state.expenses, state.rates), {
        dateLabel: todayLabel()
      });
      copyText(text);
    });
  }

  /* ---------------- 정산 렌더 ---------------- */
  function renderSettlement() {
    var s = Calc.buildSettlement(state.members, state.expenses, state.rates);
    state.settlement = s;

    $("totalPill").textContent = s.count ? "총 " + Calc.formatWon(s.total) : "아직 지출 없음";
    $("ratePill").textContent = "¥100 " + Calc.formatInt(s.rates.JPY * 100) + "원";

    var box = $("settleBox");
    box.textContent = "";

    if (!s.count) {
      box.appendChild(el("p", "empty", "지출을 적으면 누가 누구에게 얼마 보낼지 바로 계산해요."));
    } else {
      var head = el("div", "settle-row");
      head.appendChild(el("span", "settle-k", "1인당"));
      head.appendChild(el("span", "mono", Calc.formatWon(s.perPerson) + " · " + s.members.length + "명"));
      box.appendChild(head);

      if (s.transfers.length) {
        s.transfers.forEach(function (t) {
          var row = el("div", "settle-row");
          var who = el("span", "settle-who");
          who.appendChild(el("b", null, t.from));
          who.appendChild(document.createTextNode(" → "));
          who.appendChild(el("b", null, t.to));
          row.appendChild(who);
          row.appendChild(el("span", "mono settle-amt", Calc.formatWon(t.amount)));
          box.appendChild(row);
        });
      } else {
        box.appendChild(el("p", "empty", "보낼 돈이 없어요. 이미 딱 맞았어요!"));
      }

      if (s.orphan.count) {
        box.appendChild(
          el("p", "empty", "결제자가 멤버 목록에 없는 지출 " + s.orphan.count + "건은 정산에서 빠졌어요.")
        );
      }
    }

    $("shareText").textContent = Calc.buildShareText(s, { dateLabel: todayLabel() });
    renderExpenseList(s);
  }

  function renderExpenseList(settlement) {
    var list = $("expenseList");
    list.textContent = "";
    if (!settlement.expenses.length) return;

    settlement.expenses.forEach(function (e) {
      var li = document.createElement("li");
      li.className = "exp-item";

      var body = el("div", "exp-body");
      body.appendChild(el("div", "exp-title", e.title));
      body.appendChild(
        el("div", "exp-sub", e.payer + " 결제 · " + Calc.formatMoney(e.amount, e.currency))
      );
      li.appendChild(body);

      var right = el("div", "exp-right");
      right.appendChild(el("span", "mono exp-krw", Calc.formatWon(e.krw)));
      var del = el("button", "del-btn", "✕");
      del.type = "button";
      del.setAttribute("data-id", e.id);
      del.setAttribute("aria-label", e.title + " 삭제");
      right.appendChild(del);
      li.appendChild(right);

      list.appendChild(li);
    });
  }

  /* ---------------- 환율 ---------------- */
  function rateText(rates) {
    return "¥100 " + Calc.formatInt(rates.JPY * 100) + "원 · $1 " + Calc.formatInt(rates.USD) + "원";
  }

  function renderRates() {
    $("rateJpy").value = String(Math.round(state.rates.JPY * 100 * 10) / 10);
    $("rateUsd").value = String(Math.round(state.rates.USD));
    $("ratePillSub").textContent = rateText(state.rates);
    $("ratePill").textContent = "¥100 " + Calc.formatInt(state.rates.JPY * 100) + "원";
    renderRateFallback({ jpy: false, usd: false });
  }

  function rateFallbackNotice(fallback) {
    var parts = [];
    if (fallback.jpy) parts.push("¥100 " + Calc.formatWon(Calc.DEFAULT_RATES.JPY * 100));
    if (fallback.usd) parts.push("$1 " + Calc.formatWon(Calc.DEFAULT_RATES.USD));
    if (!parts.length) return "";
    return "빈 칸·0은 기본 환율(" + parts.join(" · ") + ")로 계산해요.";
  }

  function renderRateFallback(fallback) {
    var hint = $("rateHint");
    if (!hint) return;
    var message = rateFallbackNotice(fallback);
    hint.textContent = message;
    hint.hidden = !message;
  }

  function setupRates() {
    function apply() {
      var result = Calc.ratesFromInputs($("rateJpy").value, $("rateUsd").value);
      state.rates = result.rates;
      saveLedger();
      $("ratePill").textContent = "¥100 " + Calc.formatInt(state.rates.JPY * 100) + "원";
      $("ratePillSub").textContent = rateText(state.rates);
      renderRateFallback(result.fallback);
      renderSettlement();
      renderDuty();
      return result;
    }

    // 칸을 비우거나 0을 적으면 계산은 기본 환율로 하는데 칸은 비어 있어 결과가 어긋났다.
    // 입력 중에는 안내를 띄우고, 칸에서 손을 떼면 실제 계산에 쓰는 값을 칸에 되돌려 둔다.
    function commit(input) {
      var result = apply();
      if (input === $("rateJpy") && result.fallback.jpy) {
        $("rateJpy").value = String(Math.round(result.shown.jpy * 10) / 10);
        renderRateFallback({ jpy: false, usd: result.fallback.usd });
        toast("빈 칸·0은 기본 환율로 채워서 계산해요.");
      } else if (input === $("rateUsd") && result.fallback.usd) {
        $("rateUsd").value = String(Math.round(result.shown.usd));
        renderRateFallback({ jpy: result.fallback.jpy, usd: false });
        toast("빈 칸·0은 기본 환율로 채워서 계산해요.");
      }
    }

    ["rateJpy", "rateUsd"].forEach(function (id) {
      var input = $(id);
      input.addEventListener("input", function () {
        apply();
      });
      input.addEventListener("change", function () {
        commit(input);
      });
    });

    $("rateReset").addEventListener("click", function () {
      state.rates = Calc.sanitizeRates(Calc.DEFAULT_RATES);
      saveLedger();
      renderRates();
      renderRateFallback({ jpy: false, usd: false });
      renderSettlement();
      renderDuty();
      toast("기본 환율로 되돌렸어요.");
    });
  }

  /* ---------------- 코스 ---------------- */
  var courseUI = readJSON(KEYS.course, null);
  if (!courseUI || typeof courseUI !== "object" || !COURSES[courseUI.city]) {
    courseUI = { city: "matsuyama", style: "food" };
  }
  if (!STYLES.some(function (s) {
    return s.id === courseUI.style;
  })) {
    courseUI.style = "food";
  }

  function stopKey(city, style, index) {
    return city + "|" + style + "|" + index;
  }

  function renderCourseChips() {
    var cityBox = $("cityChips");
    cityBox.textContent = "";
    CITIES.forEach(function (city) {
      var btn = el("button", "chip", city.flag + " " + city.name);
      btn.type = "button";
      btn.setAttribute("aria-pressed", city.id === courseUI.city ? "true" : "false");
      btn.classList.toggle("active", city.id === courseUI.city);
      btn.addEventListener("click", function () {
        courseUI.city = city.id;
        writeJSON(KEYS.course, courseUI);
        renderCourseChips();
        renderCourse();
      });
      cityBox.appendChild(btn);
    });

    var styleBox = $("styleChips");
    styleBox.textContent = "";
    STYLES.forEach(function (style) {
      var btn = el("button", "chip", style.name);
      btn.type = "button";
      btn.setAttribute("aria-pressed", style.id === courseUI.style ? "true" : "false");
      btn.classList.toggle("active", style.id === courseUI.style);
      btn.addEventListener("click", function () {
        courseUI.style = style.id;
        writeJSON(KEYS.course, courseUI);
        renderCourseChips();
        renderCourse();
      });
      styleBox.appendChild(btn);
    });
  }

  function renderCourse() {
    var city = CITIES.filter(function (c) {
      return c.id === courseUI.city;
    })[0] || CITIES[0];
    var stops = (COURSES[city.id] && COURSES[city.id][courseUI.style]) || [];
    var doneMap = readJSON(KEYS.stops, {});
    if (!doneMap || typeof doneMap !== "object") doneMap = {};

    $("courseSpan").textContent = city.span;
    $("courseNote").textContent = city.flag + " " + city.name + " · " + city.note;

    var list = $("courseList");
    list.textContent = "";
    var done = 0;

    stops.forEach(function (stop, index) {
      var key = stopKey(city.id, courseUI.style, index);
      var isDone = doneMap[key] === true;
      if (isDone) done += 1;

      var li = document.createElement("li");
      li.className = "stop-item" + (isDone ? " stop-done" : "");

      var toggle = el("button", "stop-toggle");
      toggle.type = "button";
      toggle.setAttribute("aria-pressed", isDone ? "true" : "false");
      toggle.setAttribute("aria-label", stop.n + (isDone ? " 방문 완료, 누르면 해제" : " 방문 체크"));
      toggle.appendChild(el("span", "stop-time", stop.t));
      var body = el("span", "stop-body");
      body.appendChild(el("span", "stop-name", stop.n));
      body.appendChild(el("span", "stop-desc", stop.d));
      toggle.appendChild(body);
      toggle.addEventListener("click", function () {
        if (!tapAllowed("stop:" + key)) return;
        var next = readJSON(KEYS.stops, {});
        if (!next || typeof next !== "object") next = {};
        if (next[key] === true) delete next[key];
        else next[key] = true;
        writeJSON(KEYS.stops, next);
        renderCourse();
      });
      li.appendChild(toggle);

      var map = el("a", "stop-map", "지도");
      map.href = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(city.name + " " + stop.n);
      map.target = "_blank";
      map.rel = "noopener noreferrer";
      map.setAttribute("aria-label", stop.n + " 지도에서 열기");
      li.appendChild(map);

      list.appendChild(li);
    });

    $("courseProgress").textContent = done + " / " + stops.length;
    $("courseBar").style.width = stops.length ? Math.round((done / stops.length) * 100) + "%" : "0%";
  }

  /* ---------------- 수하물 ---------------- */
  var airUI = readJSON("tripkit.air.v1", "jeju");
  if (!AIRLINES.some(function (a) {
    return a.id === airUI;
  })) {
    airUI = AIRLINES[0].id;
  }

  function renderAirChips() {
    var box = $("airChips");
    box.textContent = "";
    AIRLINES.forEach(function (air) {
      var btn = el("button", "chip", air.name);
      btn.type = "button";
      btn.classList.toggle("active", air.id === airUI);
      btn.setAttribute("aria-pressed", air.id === airUI ? "true" : "false");
      btn.addEventListener("click", function () {
        airUI = air.id;
        writeJSON("tripkit.air.v1", airUI);
        renderAirChips();
        renderAir();
      });
      box.appendChild(btn);
    });
  }

  function renderAir() {
    var air = AIRLINES.filter(function (a) {
      return a.id === airUI;
    })[0] || AIRLINES[0];
    var grid = $("airInfo");
    grid.textContent = "";
    [
      ["기내 수하물", air.carry],
      ["위탁 수하물", air.check],
      ["기내 크기", air.size],
      ["핵심 팁", air.tip]
    ].forEach(function (pair) {
      var box = el("div", "rule-box");
      box.appendChild(el("div", "rule-k", pair[0]));
      box.appendChild(el("div", "rule-v", pair[1]));
      grid.appendChild(box);
    });
  }

  /* ---------------- 면세 ---------------- */
  function renderDuty() {
    var input = $("dutySpent");
    var spent = Calc.toNumber(input.value);
    var status = Calc.dutyStatus(spent, Calc.DUTY_LIMIT_USD);
    var box = $("dutyStatus");
    box.className = "duty-status " + status.level;
    box.textContent = "";

    var main =
      status.over > 0
        ? Calc.formatMoney(status.over, "USD") + " 초과"
        : Calc.formatMoney(status.remaining, "USD") + " 여유";
    box.appendChild(el("strong", "duty-main", main));
    box.appendChild(
      el(
        "span",
        "duty-sub",
        "한도 " + Calc.formatMoney(status.limit, "USD") + " · 구매 " + Calc.formatMoney(status.spent, "USD") +
          " ≈ " + Calc.formatWon(status.spent * state.rates.USD)
      )
    );
    if (status.over > 0) {
      box.appendChild(el("span", "duty-sub", "초과분은 입국장에서 자진신고해야 해요."));
    } else if (status.level === "warn") {
      box.appendChild(el("span", "duty-sub", "한도에 거의 닿았어요."));
    }
  }

  function setupDuty() {
    var saved = readJSON(KEYS.duty, 420);
    var input = $("dutySpent");
    input.value = String(Calc.toNumber(saved));
    input.addEventListener("input", function () {
      writeJSON(KEYS.duty, Calc.toNumber(input.value));
      renderDuty();
    });
    // "1e5"처럼 숫자가 아닌 값은 0으로 계산되므로 칸도 비워 화면과 계산을 맞춘다.
    input.addEventListener("change", function () {
      var raw = input.value.trim();
      writeJSON(KEYS.duty, Calc.toNumber(raw));
      if (raw && !Calc.isPlainNumber(raw)) {
        input.value = "";
        toast("면세 구매액은 숫자로만 적어주세요.");
      }
      renderDuty();
    });
  }

  /* ---------------- 체크리스트 ---------------- */
  function renderChecks() {
    var doneMap = readJSON(KEYS.checks, {});
    if (!doneMap || typeof doneMap !== "object") doneMap = {};
    var list = $("checkList");
    list.textContent = "";
    var done = 0;

    CHECKS.forEach(function (item) {
      var isDone = doneMap[item.key] === true;
      if (isDone) done += 1;
      var li = document.createElement("li");
      var btn = el("button", "check-item" + (isDone ? " done" : ""));
      btn.type = "button";
      btn.setAttribute("aria-pressed", isDone ? "true" : "false");
      btn.appendChild(el("span", "check-dot", "✓"));
      btn.appendChild(el("span", "check-label", item.label));
      btn.addEventListener("click", function () {
        if (!tapAllowed("check:" + item.key)) return;
        var next = readJSON(KEYS.checks, {});
        if (!next || typeof next !== "object") next = {};
        if (next[item.key] === true) delete next[item.key];
        else next[item.key] = true;
        writeJSON(KEYS.checks, next);
        renderChecks();
      });
      li.appendChild(btn);
      list.appendChild(li);
    });

    $("checkProgress").textContent = done + " / " + CHECKS.length;
  }

  function setupChecks() {
    $("checkReset").addEventListener("click", function () {
      writeJSON(KEYS.checks, {});
      renderChecks();
      toast("체크를 초기화했어요.");
    });
  }

  /* ---------------- 클립보드 ---------------- */
  function legacyCopy(text) {
    return new Promise(function (resolve) {
      try {
        var area = document.createElement("textarea");
        area.value = text;
        area.setAttribute("readonly", "");
        area.style.position = "fixed";
        area.style.top = "-1000px";
        area.style.opacity = "0";
        document.body.appendChild(area);
        area.select();
        area.setSelectionRange(0, text.length);
        var ok = document.execCommand("copy");
        document.body.removeChild(area);
        resolve(!!ok);
      } catch (e) {
        resolve(false);
      }
    });
  }

  function copyText(text) {
    function finish(ok) {
      toast(ok ? "복사했어요. 단톡방에 붙여넣으세요!" : "복사가 막혔어요. ‘공유 문구 미리 보기’를 길게 눌러 복사해 주세요.");
      return ok;
    }
    if (navigator.clipboard && navigator.clipboard.writeText && window.isSecureContext) {
      return navigator.clipboard.writeText(text).then(
        function () {
          return finish(true);
        },
        function () {
          return legacyCopy(text).then(finish);
        }
      );
    }
    return legacyCopy(text).then(finish);
  }

  /* ---------------- 네트워크 상태 ---------------- */
  function setupNetwork() {
    var pill = $("netPill");
    function update() {
      // 온라인이면 hidden — CSS 의 .net-pill display 규칙에 지지 않도록 [hidden] 규칙을 함께 두었다.
      pill.hidden = !Calc.shouldShowOfflineBanner(navigator.onLine);
    }
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    update();
  }

  /* ---------------- 서비스 워커 ---------------- */
  function setupServiceWorker() {
    if (!("serviceWorker" in navigator) || window.location.protocol === "file:") return;
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("./sw.js").catch(function () {
        /* 오프라인 저장은 덤이라 실패해도 앱은 그대로 동작한다 */
      });
    });
  }

  /* ---------------- 전체 렌더 ---------------- */
  function renderAll() {
    renderMembers();
    renderRates();
    renderSettlement();
    renderCourseChips();
    renderCourse();
    renderAirChips();
    renderAir();
    renderDuty();
    renderChecks();
  }

  function init() {
    setupTabs();
    setupMembers();
    setupExpenses();
    setupRates();
    setupDuty();
    setupChecks();
    setupNetwork();
    setupServiceWorker();

    renderAll();

    // 지난번에 쓴 통화와 결제자를 그대로 켜 둔다 (여행 중 반복 입력 편의)
    var last = readJSON(KEYS.lastEntry, null);
    if (last && typeof last === "object") {
      if (Calc.isCurrency(last.currency)) $("expenseCurrency").value = last.currency;
      if (typeof last.payer === "string" && state.members.indexOf(last.payer) !== -1) {
        $("expensePayer").value = last.payer;
      }
    }

    var fromHash = (window.location.hash || "").replace("#", "");
    var savedPanel = readJSON(KEYS.panel, "split");
    activatePanel(fromHash || (PANELS.indexOf(savedPanel) !== -1 ? savedPanel : "split"), { scroll: false });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
