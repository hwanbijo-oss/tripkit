/* 트립킷 TripKit — 화면 동작
   계산은 calc.js(순수 함수)로, 여기서는 DOM만 다룬다.
   사용자가 넣은 값은 모두 textContent로만 그려서 스크립트가 실행되지 않게 한다. */
(function () {
  "use strict";

  var Calc = window.TripKitCalc;
  if (!Calc) return;

  var KEYS = {
    store: "tripkit.trips.v2",
    panel: "tripkit.panel.v1",
    lastEntry: "tripkit.lastEntry.v1",
    air: "tripkit.air.v1",
    shareMode: "tripkit.shareMode.v1",
    legacy: {
      members: "tripkit.members.v1",
      expenses: "tripkit.expenses.v1",
      rates: "tripkit.rates.v1",
      course: "tripkit.course.v1",
      stops: "tripkit.stops.v1",
      checks: "tripkit.checks.v1",
      duty: "tripkit.duty.v1"
    }
  };

  var RATE_API = "https://open.er-api.com/v6/latest/KRW";

  var DEFAULT_MEMBERS = Calc.DEFAULT_MEMBERS;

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

  function todayValue() {
    var d = new Date();
    var mm = String(d.getMonth() + 1);
    var dd = String(d.getDate());
    if (mm.length < 2) mm = "0" + mm;
    if (dd.length < 2) dd = "0" + dd;
    return d.getFullYear() + "-" + mm + "-" + dd;
  }

  function todayLabel() {
    return todayValue().replace(/-/g, ".");
  }

  /* ---------------- 토스트 (되돌리기 버튼 지원) ---------------- */
  var toastTimer = null;
  var toastAction = null;

  function hideToast() {
    var box = $("toast");
    var act = $("toastAct");
    if (box) box.classList.remove("show");
    if (act) act.hidden = true;
    toastAction = null;
  }

  function toast(message, options) {
    var box = $("toast");
    var label = $("toastMsg");
    var act = $("toastAct");
    if (!box || !label || !act) return;
    var opts = options && typeof options === "object" ? options : {};
    label.textContent = message;
    if (typeof opts.action === "function") {
      act.hidden = false;
      act.textContent = opts.actionLabel || "되돌리기";
      toastAction = opts.action;
    } else {
      act.hidden = true;
      toastAction = null;
    }
    box.classList.add("show");
    if (toastTimer) window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(hideToast, opts.duration || (toastAction ? 4000 : 2600));
  }

  /* 잘못 적은 칸을 붉게 강조하고 안내 토스트를 띄운다.
     폰에서는 칸이 키보드에 가리는 경우가 많아 화면 가운데로 끌어올린 뒤 초점을 준다. */
  var fieldFlagTimer = null;

  function flagField(input, message) {
    if (!input) return;
    input.setAttribute("aria-invalid", "true");
    input.classList.remove("field-bad");
    void input.offsetWidth; /* 같은 칸을 다시 누를 때도 강조 애니메이션이 처음부터 돈다 */
    input.classList.add("field-bad");
    if (input.scrollIntoView) {
      try {
        input.scrollIntoView({ block: "center", behavior: "smooth" });
      } catch (e) {
        input.scrollIntoView();
      }
    }
    input.focus();
    if (fieldFlagTimer) window.clearTimeout(fieldFlagTimer);
    fieldFlagTimer = window.setTimeout(function () {
      input.classList.remove("field-bad");
      input.removeAttribute("aria-invalid");
    }, 2400);
    toast(message, { duration: 3200 });
  }

  function setupToast() {
    var act = $("toastAct");
    if (!act) return;
    act.addEventListener("click", function () {
      var run = toastAction;
      hideToast();
      if (run) run();
    });
  }

  /* ---------------- 두 번 누르기 방지 ---------------- */
  /* 모바일에서 같은 항목을 빠르게 두 번 누르면 클릭이 두 번 들어와
     체크가 켜졌다가 곧바로 꺼진다. 같은 항목은 짧은 시간 안의 두 번째 누름을 무시한다.
     지출 ✕는 목록이 다시 그려져 아래 항목이 그 자리로 올라오므로 "삭제" 자체를 잠깐 잠근다. */
  var TAP_GUARD_MS = 400;
  var lastTap = Object.create(null);

  function tapAllowed(key) {
    var now = Date.now();
    if (lastTap[key] && now - lastTap[key] < TAP_GUARD_MS) return false;
    lastTap[key] = now;
    return true;
  }

  /* ---------------- 여행 장부 저장소 ---------------- */
  var store = Calc.normalizeStore(readJSON(KEYS.store, null));
  if (!store) {
    // 처음 쓰거나 예전 버전(단일 장부)에서 올라온 사람: 한 번만 옮겨 담는다.
    var legacySeed = {};
    Object.keys(KEYS.legacy).forEach(function (name) {
      legacySeed[name] = readJSON(KEYS.legacy[name], null);
    });
    store = Calc.migrateLegacy(legacySeed, { name: "내 여행", now: Date.now() });
    writeJSON(KEYS.store, store);
  }

  function currentTrip() {
    var trip = Calc.findTrip(store, store.activeId);
    if (!trip) {
      trip = store.trips[0];
      store.activeId = trip.id;
    }
    return trip;
  }

  function saveStore() {
    writeJSON(KEYS.store, store);
  }

  /* 화면이 쓰는 값은 지금 여행 하나의 사본이다. 바꾼 뒤 saveLedger()로 여행에 되돌려 담는다. */
  var state = {
    members: [],
    expenses: [],
    rates: Calc.sanitizeRates(null),
    settled: {},
    stops: {},
    checks: {},
    customChecks: [],
    customStops: {},
    stopEdits: {},
    stopHidden: {},
    course: { city: "", style: "", cityPicked: false, open: "" },
    duty: 0,
    dutyLimit: Calc.DUTY_LIMIT_USD,
    preset: "",
    rateSource: "default",
    rateUpdatedAt: "",
    settlement: null
  };

  function pullTrip() {
    var trip = currentTrip();
    state.members = trip.members;
    state.expenses = trip.expenses;
    state.rates = trip.rates;
    state.settled = trip.settled;
    state.stops = trip.stops;
    state.checks = trip.checks;
    state.customChecks = trip.customChecks;
    state.customStops = trip.customStops;
    state.stopEdits = trip.stopEdits;
    state.stopHidden = trip.stopHidden;
    state.course = trip.course;
    state.duty = trip.duty;
    state.dutyLimit = trip.dutyLimit;
    state.preset = trip.preset;
    state.rateSource = trip.rateSource;
    state.rateUpdatedAt = trip.rateUpdatedAt;
  }

  function pushTrip() {
    var trip = currentTrip();
    trip.members = state.members;
    trip.expenses = state.expenses;
    trip.rates = state.rates;
    trip.settled = state.settled;
    trip.stops = state.stops;
    trip.checks = state.checks;
    trip.customChecks = state.customChecks;
    trip.customStops = state.customStops;
    trip.stopEdits = state.stopEdits;
    trip.stopHidden = state.stopHidden;
    trip.course = state.course;
    trip.duty = state.duty;
    trip.dutyLimit = state.dutyLimit;
    trip.preset = state.preset;
    trip.rateSource = state.rateSource;
    trip.rateUpdatedAt = state.rateUpdatedAt;
    saveStore();
  }

  function saveLedger() {
    pushTrip();
  }

  /* ---------------- 코스 데이터 (calc.js와 같은 자료를 쓴다) ---------------- */
  var CITIES = Calc.COURSE_CITIES;
  var STYLES = Calc.COURSE_STYLES;

  var AIRLINES = [
    { id: "jeju", name: "제주항공", carry: "10kg (1개 + 소형 1개)", check: "15kg (특가 운임 제외)", size: "55×40×20cm", tip: "보조배터리는 기내만" },
    { id: "jin", name: "진에어", carry: "10kg (1개)", check: "15kg 기본 포함", size: "55×40×20cm", tip: "국제선 15kg 무료" },
    { id: "tway", name: "티웨이", carry: "10kg (1개)", check: "15kg (이벤트 운임 제외)", size: "55×40×20cm", tip: "온라인 사전 추가가 저렴" },
    { id: "ke", name: "대한항공", carry: "10kg (1개 + 개인 1개)", check: "23kg 1개 기본", size: "55×40×20cm", tip: "일반석도 23kg 넉넉" },
    { id: "oz", name: "아시아나", carry: "10kg (1개 + 소형 1개)", check: "23kg 1개 기본", size: "55×40×20cm", tip: "마일리지 승급 시 추가" }
  ];

  var CHECKS = Calc.DEFAULT_CHECKS;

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

  /* ---------------- 여행 장부 ---------------- */
  function renderTrips() {
    var box = $("tripChips");
    box.textContent = "";
    store.trips.forEach(function (trip) {
      var li = document.createElement("li");
      var active = trip.id === store.activeId;
      var btn = el("button", "chip chip-trip" + (active ? " active" : ""));
      btn.type = "button";
      btn.setAttribute("aria-pressed", active ? "true" : "false");
      btn.setAttribute("aria-label", trip.name + (active ? " (지금 장부)" : " 장부로 바꾸기"));
      btn.appendChild(el("span", "chip-name", trip.name));
      if (trip.expenses.length) btn.appendChild(el("span", "chip-num", trip.expenses.length));
      btn.addEventListener("click", function () {
        if (trip.id === store.activeId) return;
        store.activeId = trip.id;
        saveStore();
        pullTrip();
        normalizeTripUI();
        renderAll();
        resetExpenseForm();
        toast("'" + trip.name + "' 여행으로 바뀌었어요");
      });
      li.appendChild(btn);
      box.appendChild(li);
    });
    $("tripCount").textContent = store.trips.length + "개";
    $("tripDelete").hidden = store.trips.length < 2;
    $("tripTag").textContent = currentTrip().name;
  }

  function addTrip(name) {
    var trip = Calc.makeTrip({ name: name, now: Date.now() });
    store.trips.push(trip);
    store.activeId = trip.id;
    saveStore();
    pullTrip();
    normalizeTripUI();
    renderAll();
    resetExpenseForm();
    toast("'" + trip.name + "' 여행 장부를 만들었어요");
  }

  function deleteTrip() {
    if (store.trips.length <= 1) {
      toast("여행이 하나뿐이라 지울 수 없어요. 새 여행을 먼저 만들어 주세요.");
      return;
    }
    var trip = currentTrip();
    var ask =
      "'" + trip.name + "' 여행을 지울까요?\n" +
      "지출 " + trip.expenses.length + "건 · 코스 체크 " + Object.keys(trip.stops).length + "개 · 체크리스트 기록도 함께 지워져요.";
    if (!window.confirm(ask)) return;

    var index = store.trips.indexOf(trip);
    store.trips.splice(index, 1);
    store.activeId = store.trips[Math.min(index, store.trips.length - 1)].id;
    saveStore();
    pullTrip();
    normalizeTripUI();
    renderAll();
    resetExpenseForm();
    toast("'" + trip.name + "' 여행을 지웠어요", {
      actionLabel: "↩︎ 되돌리기",
      action: function () {
        if (Calc.findTrip(store, trip.id)) {
          toast("이미 되돌렸어요.");
          return;
        }
        if (store.trips.length >= Calc.MAX_TRIPS) {
          toast("여행이 너무 많아 되돌릴 수 없어요.");
          return;
        }
        store.trips.splice(Math.min(index, store.trips.length), 0, trip);
        store.activeId = trip.id;
        saveStore();
        pullTrip();
        normalizeTripUI();
        renderAll();
        resetExpenseForm();
        toast("'" + trip.name + "' 여행을 되돌렸어요");
      },
      duration: 5000
    });
  }

  function setupTrips() {
    $("tripForm").addEventListener("submit", function (ev) {
      ev.preventDefault();
      var input = $("tripInput");
      var name = input.value.trim().replace(/\s+/g, " ");
      if (!name) {
        input.focus();
        toast("여행 이름을 적어 주세요.");
        return;
      }
      if (store.trips.length >= Calc.MAX_TRIPS) {
        toast("여행은 " + Calc.MAX_TRIPS + "개까지 만들 수 있어요.");
        return;
      }
      var dup = store.trips.some(function (t) {
        return t.name === name;
      });
      if (dup) {
        toast("같은 이름의 여행이 있어요. 다른 이름으로 만들어 주세요.");
        input.select();
        return;
      }
      input.value = "";
      addTrip(name);
    });

    $("tripDelete").addEventListener("click", deleteTrip);
  }

  /* ---------------- 여행지 프리셋 ---------------- */
  function renderPresets() {
    var box = $("presetChips");
    box.textContent = "";
    Calc.PRESETS.forEach(function (preset) {
      var on = state.preset === preset.id;
      var btn = el("button", "chip" + (on ? " active" : ""), preset.name + " " + Calc.presetMark(preset));
      btn.type = "button";
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.addEventListener("click", function () {
        usePreset(preset);
      });
      box.appendChild(btn);
    });
    var preset = Calc.presetById(state.preset);
    $("presetPill").textContent = preset ? preset.name + " · " + Calc.presetMark(preset) : "선택 안 함";
    $("presetNote").textContent = preset
      ? preset.tip + " · 면세 한도 $" + state.dutyLimit
      : "여행지를 한 번 누르면 통화·환율·면세 한도·현지 팁이 한 번에 맞춰져요.";
  }

  function usePreset(preset) {
    if (!tapAllowed("preset:" + preset.id)) return;
    var keptLive = state.rateSource === "live" && preset.id !== "korea";
    if (!keptLive) {
      state.rates = Calc.applyPreset(preset, state.rates);
      state.rateSource = "preset";
      state.rateUpdatedAt = "";
    }
    state.preset = preset.id;
    state.dutyLimit = preset.dutyLimit > 0 ? preset.dutyLimit : Calc.DUTY_LIMIT_USD;

    /* 30초 코스도 같은 여행지로 맞춘다. 코스 도시를 직접 고른 적이 있으면 건드리지 않는다. */
    var courseNote = "";
    var targetCity = Calc.cityById(Calc.presetCity(preset.id));
    if (targetCity) {
      if (!state.course.cityPicked) {
        if (state.course.city !== targetCity.id) courseNote = " · 30초 코스는 " + targetCity.name;
        state.course.city = targetCity.id;
        state.course.open = targetCity.preset;
      } else {
        var pickedCity = Calc.cityById(state.course.city);
        if (!pickedCity || pickedCity.preset !== preset.id) {
          courseNote = " · 코스 도시는 " + (pickedCity ? pickedCity.name : "직접 고른 도시") + " 그대로";
        }
      }
    }
    editingStopKey = "";

    saveLedger();
    renderPresets();
    renderRates();
    renderSettlement();
    renderDuty();
    renderCourseChips();
    renderCourse();
    resetExpenseForm();
    if (Calc.isCurrency(preset.currency)) $("expenseCurrency").value = preset.currency;
    toast(preset.name + " 세팅을 적용했어요" + (keptLive ? " · 실시간 환율은 그대로" : "") + courseNote);
  }

  function setupPresets() {
    // 칩은 renderPresets에서 만들며 각자 핸들러를 가진다.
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
      renderParticipants();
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
      delete picks[name];
      saveLedger();
      renderAll();
      toast(name + " 님을 목록에서 뺐어요.");
    });
  }

  /* ---------------- 지출 참여자 고르기 ---------------- */
  var picks = Object.create(null); // 이름 → false 로 두면 "이번 지출에서 빠짐"

  function participantNames() {
    return state.members.filter(function (name) {
      return picks[name] !== false;
    });
  }

  function renderParticipants() {
    var box = $("partChips");
    box.textContent = "";
    state.members.forEach(function (name) {
      var on = picks[name] !== false;
      var btn = el("button", "chip part-chip" + (on ? " active" : ""), (on ? "✓ " : "") + name);
      btn.type = "button";
      btn.setAttribute("aria-pressed", on ? "true" : "false");
      btn.setAttribute("aria-label", name + (on ? " 참여, 누르면 빼기" : " 빠짐, 누르면 넣기"));
      btn.addEventListener("click", function () {
        if (!tapAllowed("part:" + name)) return;
        if (picks[name] === false) delete picks[name];
        else picks[name] = false;
        renderParticipants();
      });
      box.appendChild(btn);
    });

    var all = participantNames().length;
    var chip = el("button", "chip part-all" + (all === state.members.length ? " active" : ""), "전원");
    chip.type = "button";
    chip.setAttribute("aria-pressed", all === state.members.length ? "true" : "false");
    chip.addEventListener("click", function () {
      picks = Object.create(null);
      renderParticipants();
    });
    box.appendChild(chip);

    $("partCount").textContent = all + "명";
  }

  /* ---------------- 지출 ---------------- */
  function renderCurrencyOptions() {
    var select = $("expenseCurrency");
    var previous = select.value;
    select.textContent = "";
    Calc.CURRENCY_ORDER.forEach(function (code) {
      var info = Calc.CURRENCY_INFO[code];
      var option = document.createElement("option");
      option.value = code;
      option.textContent = info.symbol + " " + info.name.replace(/^(대한민국|미국|일본|대만|태국|베트남)\s*/, "");
      select.appendChild(option);
    });
    if (previous && Calc.isCurrency(previous)) select.value = previous;
  }

  function renderCategoryOptions() {
    var select = $("expenseCategory");
    var previous = select.value;
    select.textContent = "";
    Calc.CATEGORIES.forEach(function (cat) {
      var option = document.createElement("option");
      option.value = cat.id;
      option.textContent = cat.emoji + " " + cat.name;
      select.appendChild(option);
    });
    select.value = Calc.isCategory(previous) ? previous : "food";
  }

  function resetExpenseForm() {
    $("expenseDate").value = todayValue();
    var last = readJSON(KEYS.lastEntry, null);
    /* 통화 기본값은 상단 환율 배지와 같은 대표 통화(프리셋 통화, 없으면 JPY).
       다른 여행 장부의 직전 통화를 물려받으면 배지와 어긋난다. */
    $("expenseCurrency").value = mainCurrency();
    $("expenseCategory").value = last && Calc.isCategory(last.category) ? last.category : "food";
    picks = Object.create(null);
    renderParticipants();
    var payerSelect = $("expensePayer");
    if (last && typeof last.payer === "string" && state.members.indexOf(last.payer) !== -1) {
      payerSelect.value = last.payer;
    }
  }

  function setupExpenses() {
    var form = $("expenseForm");
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var titleInput = $("expenseTitle");
      var amountInput = $("expenseAmount");
      var title = titleInput.value.trim();
      var rawAmount = amountInput.value.trim();

      if (!title) {
        flagField(titleInput, "무엇에 썼는지 적어주세요.");
        return;
      }
      // 0원·음수·글자·너무 큰 금액은 칸을 강조하고 토스트로 이유를 알린다.
      // (예전에는 폰 기본 검증이 먼저 막아 토스트 없이 멈춘 것처럼 보였다.)
      var amountCheck = Calc.validateAmountInput(rawAmount);
      if (!amountCheck.ok) {
        flagField(amountInput, amountCheck.message);
        return;
      }
      var amount = amountCheck.amount;
      if (amountInput.classList.contains("field-bad")) {
        amountInput.classList.remove("field-bad");
        amountInput.removeAttribute("aria-invalid");
      }
      var payer = $("expensePayer").value;
      if (!payer) {
        toast("결제한 멤버를 먼저 추가해주세요.");
        return;
      }
      var parts = participantNames();
      if (!parts.length) {
        toast("정산에 참여할 사람을 한 명 이상 골라 주세요.");
        return;
      }

      var category = $("expenseCategory").value;
      var date = Calc.normalizeDate($("expenseDate").value);
      state.expenses.unshift({
        id: "ex-" + Date.now() + "-" + Math.random().toString(36).slice(2, 7),
        title: title.slice(0, 40),
        amount: Math.round(amount * 100) / 100,
        currency: $("expenseCurrency").value,
        payer: payer,
        date: date,
        category: Calc.isCategory(category) ? category : "etc",
        participants: parts
      });
      writeJSON(KEYS.lastEntry, {
        currency: $("expenseCurrency").value,
        payer: payer,
        category: Calc.isCategory(category) ? category : "etc"
      });
      saveLedger();
      renderSettlement();

      // 다음 지출은 다시 전원으로 시작한다. 앞 지출에서 뺀 사람이 말없이 계속 빠지면
      // 나눠야 할 사람이 빠진 채로 정산되기 때문이다.
      picks = Object.create(null);
      renderParticipants();

      titleInput.value = "";
      amountInput.value = "";
      titleInput.focus();
      toast(parts.length < state.members.length ? parts.length + "명끼리 나눌 지출로 추가했어요." : "지출을 추가했어요.");
    });

    $("expenseList").addEventListener("click", function (ev) {
      var btn = ev.target.closest ? ev.target.closest(".del-btn") : null;
      if (!btn) return;
      deleteExpense(btn.getAttribute("data-id"));
    });

    $("clearBtn").addEventListener("click", function () {
      if (!state.expenses.length) {
        toast("지울 지출이 없어요.");
        return;
      }
      if (!window.confirm("지출 내역 " + state.expenses.length + "건을 모두 지울까요?")) return;
      var backup = state.expenses.slice();
      state.expenses = [];
      saveLedger();
      renderSettlement();
      toast(backup.length + "건을 지웠어요", {
        actionLabel: "↩︎ 되돌리기",
        action: function () {
          if (state.expenses.length) {
            toast("이미 다른 지출을 적었어요. 되돌리지 않았어요.");
            return;
          }
          state.expenses = backup;
          saveLedger();
          renderSettlement();
          toast("지출 " + backup.length + "건을 되돌렸어요");
        },
        duration: 4000
      });
    });

    $("copyBtn").addEventListener("click", function () {
      copyText(currentShareText());
    });

    $("imgBtn").addEventListener("click", saveSettlementImage);
  }

  /* ---------------- 공유 문구 (상세·요약) ---------------- */
  var shareMode = "detail";

  function currentShareText(settlement) {
    var s =
      settlement ||
      state.settlement ||
      Calc.buildSettlement(state.members, state.expenses, state.rates);
    return Calc.buildShareText(s, {
      dateLabel: todayLabel(),
      tripName: currentTrip().name,
      settled: state.settled,
      mode: shareMode
    });
  }

  function renderShareMode() {
    var detailBtn = $("shareModeDetail");
    var briefBtn = $("shareModeBrief");
    if (detailBtn && briefBtn) {
      [[detailBtn, "detail"], [briefBtn, "brief"]].forEach(function (pair) {
        var on = shareMode === pair[1];
        pair[0].classList.toggle("active", on);
        pair[0].setAttribute("aria-pressed", on ? "true" : "false");
      });
    }
    $("shareText").textContent = currentShareText();
  }

  function setShareMode(mode) {
    var next = mode === "brief" ? "brief" : "detail";
    if (next === shareMode) {
      renderShareMode();
      return;
    }
    shareMode = next;
    writeJSON(KEYS.shareMode, shareMode);
    renderShareMode();
    toast(
      shareMode === "brief" ? "짧은 요약 문구로 바꿨어요." : "지출 내역까지 담은 상세 문구로 바꿨어요."
    );
  }

  function setupShareMode() {
    shareMode = readJSON(KEYS.shareMode, "detail") === "brief" ? "brief" : "detail";
    var detailBtn = $("shareModeDetail");
    var briefBtn = $("shareModeBrief");
    if (detailBtn) {
      detailBtn.addEventListener("click", function () {
        setShareMode("detail");
      });
    }
    if (briefBtn) {
      briefBtn.addEventListener("click", function () {
        setShareMode("brief");
      });
    }
    renderShareMode();
  }

  function deleteExpense(id) {
    // 목록이 다시 그려지면 아래 항목이 ✕ 자리로 올라온다. 연속 클릭은 통째로 무시한다.
    if (!tapAllowed("del") || !tapAllowed("del:" + id)) return;
    var index = -1;
    for (var i = 0; i < state.expenses.length; i += 1) {
      if (String(state.expenses[i].id) === String(id)) {
        index = i;
        break;
      }
    }
    if (index === -1) return;

    var removed = state.expenses[index];
    state.expenses = state.expenses.slice(0, index).concat(state.expenses.slice(index + 1));
    saveLedger();
    renderSettlement();

    toast("‘" + removed.title + "’ 지출을 지웠어요", {
      actionLabel: "↩︎ 되돌리기",
      action: function () {
        var exists = state.expenses.some(function (e) {
          return String(e.id) === String(removed.id);
        });
        if (exists) {
          toast("이미 되돌렸어요.");
          return;
        }
        var next = state.expenses.slice();
        next.splice(Math.min(index, next.length), 0, removed);
        state.expenses = next;
        saveLedger();
        renderSettlement();
        toast("지출을 되돌렸어요");
      },
      duration: 4000
    });
  }

  /* ---------------- 정산 렌더 ---------------- */
  /* 분류별 합계 — 쓴 분류만 큰 금액 순으로, 막대와 비중으로 한눈에 보여 준다. */
  function percentText(row) {
    if (row.percent > 0) return row.percent + "%";
    return row.total > 0 ? "1%↓" : "0%";
  }

  function renderCategorySummary(settlement) {
    var box = $("catSummary");
    var list = $("catRows");
    var bar = $("catBar");
    if (!box || !list || !bar) return;
    var sum = Calc.categoryTotals(settlement);
    list.textContent = "";
    bar.textContent = "";
    if (!sum.rows.length) {
      box.hidden = true;
      return;
    }
    box.hidden = false;
    $("catTotal").textContent = "총 " + Calc.formatWon(sum.total) + " · " + sum.count + "건";

    sum.rows.forEach(function (row) {
      var seg = el("span", "cat-seg cat-" + row.id);
      seg.style.width = row.percent + "%";
      bar.appendChild(seg);

      var li = document.createElement("li");
      li.className = "cat-row";
      li.setAttribute("data-cat", row.id);
      li.appendChild(el("span", "cat-emoji", row.emoji));
      li.appendChild(el("span", "cat-name", row.name));
      li.appendChild(el("span", "cat-amt mono", Calc.formatWon(row.total)));
      li.appendChild(el("span", "cat-pct", percentText(row)));
      list.appendChild(li);
    });
  }

  function renderSettlement() {
    var s = Calc.buildSettlement(state.members, state.expenses, state.rates);
    state.settlement = s;

    $("totalPill").textContent = s.count ? "총 " + Calc.formatWon(s.total) : "아직 지출 없음";
    renderRatePills();

    var box = $("settleBox");
    box.textContent = "";

    if (!s.count) {
      box.appendChild(el("p", "empty", "지출을 적으면 누가 누구에게 얼마 보낼지 바로 계산해요."));
    } else {
      var partial = !!s.partial;
      var head = el("div", "settle-row");
      head.appendChild(el("span", "settle-k", partial ? "개인 부담" : "1인당"));
      head.appendChild(
        el(
          "span",
          "mono",
          (partial ? Calc.moneyRange(s.burdenMin, s.burdenMax) : Calc.moneyRange(s.perPerson, s.perPersonMax)) +
            " · " + s.members.length + "명"
        )
      );
      box.appendChild(head);
      if (partial) {
        /* 일부만 나눈 지출이 섞여 있으면 1인당 평균은 실제 부담액과 다르므로,
           사람마다 실제로 내는 부담액의 최소~최대를 보여 주고 1원 단수 안내는 쓰지 않는다. */
        box.appendChild(
          el(
            "p",
            "empty",
            s.burdenMax > s.burdenMin
              ? "일부만 나눈 지출이 있어 사람마다 부담액이 달라요. 부담액 합계는 총액과 같아요."
              : "일부만 나눈 지출이 있지만 사람마다 부담액은 같아요. 부담액 합계는 총액과 같아요."
          )
        );
      } else if (s.perPersonRemainder > 0) {
        box.appendChild(
          el(
            "p",
            "empty",
            "총액이 딱 나눠지지 않아 " + s.perPersonRemainder + "명이 1원씩 더 내요. 송금 합계는 총액과 같아요."
          )
        );
      }

      if (s.transfers.length) {
        s.transfers.forEach(function (t) {
          var done = Calc.toNumber(state.settled[t.key]) === t.amount;
          var row = el("div", "settle-row transfer" + (done ? " transfer-done" : ""));
          var who = el("span", "settle-who");
          who.appendChild(el("b", null, t.from));
          who.appendChild(document.createTextNode(" → "));
          who.appendChild(el("b", null, t.to));
          row.appendChild(who);
          var right = el("span", "transfer-right");
          right.appendChild(el("span", "mono settle-amt", Calc.formatWon(t.amount)));
          var toggle = el("button", "settle-done" + (done ? " on" : ""), done ? "✓ 완료" : "완료");
          toggle.type = "button";
          toggle.setAttribute("aria-pressed", done ? "true" : "false");
          toggle.setAttribute("aria-label", t.from + " → " + t.to + " " + Calc.formatWon(t.amount) + (done ? " 보냄 취소" : " 보냄 체크"));
          toggle.addEventListener("click", function () {
            if (!tapAllowed("settle:" + t.key)) return;
            if (Calc.toNumber(state.settled[t.key]) === t.amount) delete state.settled[t.key];
            else state.settled[t.key] = t.amount;
            saveLedger();
            renderSettlement();
          });
          right.appendChild(toggle);
          row.appendChild(right);
          box.appendChild(row);
        });

        var remaining = s.transfers.filter(function (t) {
          return Calc.toNumber(state.settled[t.key]) !== t.amount;
        }).length;
        if (!remaining) {
          box.appendChild(el("p", "settle-all-done", "🎉 정산 완료! 보낼 돈을 모두 보냈어요."));
        } else {
          box.appendChild(
            el("p", "empty", "‘완료’를 누르면 보낸 돈으로 표시돼요. " + (s.transfers.length - remaining) + " / " + s.transfers.length + " 완료")
          );
        }
      } else {
        box.appendChild(el("p", "empty", "보낼 돈이 없어요. 이미 딱 맞았어요!"));
      }

      if (s.orphan.count) {
        box.appendChild(
          el("p", "empty", "결제자가 멤버 목록에 없는 지출 " + s.orphan.count + "건은 정산에서 빠졌어요.")
        );
      }
    }

    renderShareMode();
    renderCategorySummary(s);
    renderExpenseList(s);
  }

  function renderExpenseList(settlement) {
    var list = $("expenseList");
    list.textContent = "";
    if (!settlement.expenses.length) return;

    settlement.expenses.forEach(function (e) {
      var li = document.createElement("li");
      li.className = "exp-item";

      var cat = Calc.categoryOf(e.category);
      var when = Calc.shortDate(e.date);
      var money = e.currency !== "KRW" ? Calc.formatMoney(e.amount, e.currency) : "";
      var shareNote =
        e.participants.length && e.participants.length < settlement.members.length
          ? " · " + e.participants.length + "명이 나눔"
          : "";

      var body = el("div", "exp-body");
      body.appendChild(el("div", "exp-title", e.title));
      body.appendChild(
        el(
          "div",
          "exp-sub",
          [when, cat.emoji + " " + cat.name, money, e.payer + " 결제" + shareNote]
            .filter(function (part) {
              return !!part;
            })
            .join(" · ")
        )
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

  /* ---------------- 정산표 이미지 (Canvas → PNG) ---------------- */
  var IMG = {
    width: 720,
    pad: 40,
    header: 176,
    gapTop: 16,
    sub: 28,
    rateGap: 8,
    rate: 22,
    divider: 22,
    sectionHead: 34,
    transferRow: 42,
    expenseRow: 46,
    moreRow: 26,
    footer: 62,
    scale: 2
  };

  function imageFont(size, weight) {
    return (weight || 700) + " " + size + "px " +
      "-apple-system, BlinkMacSystemFont, \"Apple SD Gothic Neo\", \"Noto Sans KR\", \"Malgun Gothic\", sans-serif";
  }

  function limitText(ctx, text, maxWidth) {
    var value = String(text === undefined || text === null ? "" : text);
    if (ctx.measureText(value).width <= maxWidth) return value;
    var cut = value;
    while (cut.length > 1 && ctx.measureText(cut + "…").width > maxWidth) cut = cut.slice(0, -1);
    return cut + "…";
  }

  function roundRect(ctx, x, y, w, h, r) {
    var radius = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }

  function measureSettlementImage(model) {
    var y = IMG.header + IMG.gapTop;
    if (model.subline) y += IMG.sub;
    if (model.rateText) y += IMG.rateGap + IMG.rate;
    y += IMG.divider;
    y += IMG.sectionHead;
    y += model.transfers.length ? model.transfers.length * IMG.transferRow : 26;
    if (model.expenses.length) {
      y += 14 + IMG.sectionHead;
      y += model.expenses.length * IMG.expenseRow;
      if (model.moreCount) y += IMG.moreRow;
    }
    y += IMG.footer;
    return Math.round(y);
  }

  function drawSettlementImage(model) {
    var W = IMG.width;
    var pad = IMG.pad;
    var innerW = W - pad * 2;
    var H = measureSettlementImage(model);
    var scale = IMG.scale;

    var canvas = document.createElement("canvas");
    canvas.width = Math.round(W * scale);
    canvas.height = Math.round(H * scale);
    var ctx = canvas.getContext("2d");
    if (!ctx) return canvas;
    ctx.scale(scale, scale);
    ctx.textBaseline = "alphabetic";

    // 바탕 (둥근 모서리)
    roundRect(ctx, 0, 0, W, H, 26);
    ctx.save();
    ctx.clip();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, W, H);

    // 상단 띠
    var grad = ctx.createLinearGradient(0, 0, W, IMG.header);
    grad.addColorStop(0, "#0c4a6e");
    grad.addColorStop(1, "#0369a1");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, IMG.header);

    ctx.fillStyle = "rgba(255,255,255,0.78)";
    ctx.font = imageFont(14, 800);
    ctx.fillText("TRIPKIT · 여행 정산표", pad, 44);

    ctx.fillStyle = "#ffffff";
    ctx.font = imageFont(27, 800);
    ctx.fillText(limitText(ctx, model.tripName || "내 여행", innerW), pad, 82);

    ctx.fillStyle = "rgba(255,255,255,0.82)";
    ctx.font = imageFont(15, 600);
    ctx.fillText(model.dateLabel || "", pad, 108);

    ctx.fillStyle = "#ffffff";
    ctx.font = imageFont(38, 900);
    ctx.fillText(limitText(ctx, model.headline, innerW), pad, 158);

    var cursor = IMG.header + IMG.gapTop;
    ctx.fillStyle = "#5b687a";
    ctx.font = imageFont(15, 600);
    if (model.subline) {
      cursor += IMG.sub;
      ctx.fillText(limitText(ctx, model.subline, innerW), pad, cursor);
    }
    if (model.rateText) {
      cursor += IMG.rateGap;
      ctx.fillStyle = "#8794a5";
      ctx.font = imageFont(13, 600);
      cursor += IMG.rate;
      ctx.fillText(limitText(ctx, model.rateText, innerW), pad, cursor);
    }

    cursor += IMG.divider;
    ctx.strokeStyle = "rgba(15,23,42,0.10)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(pad, cursor);
    ctx.lineTo(W - pad, cursor);
    ctx.stroke();

    // 보낼 돈
    cursor += IMG.sectionHead;
    ctx.fillStyle = "#0f172a";
    ctx.font = imageFont(17, 800);
    ctx.fillText("보낼 돈", pad, cursor);

    if (!model.transfers.length) {
      cursor += 26;
      ctx.fillStyle = "#5b687a";
      ctx.font = imageFont(14, 600);
      ctx.fillText("보낼 돈이 없어요", pad, cursor);
    } else {
      model.transfers.forEach(function (t) {
        var rowTop = cursor + 6;
        if (t.done) {
          ctx.fillStyle = "#0d9488";
          ctx.font = imageFont(14, 800);
          ctx.fillText("✓", pad, rowTop + 22);
        }
        ctx.fillStyle = t.done ? "#5b687a" : "#0f172a";
        ctx.font = imageFont(16, 700);
        ctx.fillText(limitText(ctx, t.text, innerW - 200), pad + 24, rowTop + 22);
        ctx.fillStyle = t.done ? "#5b687a" : "#0369a1";
        ctx.font = imageFont(17, 800);
        var amountW = ctx.measureText(t.amount).width;
        ctx.fillText(t.amount, W - pad - amountW, rowTop + 22);
        cursor += IMG.transferRow;
      });
    }

    // 지출 내역
    if (model.expenses.length) {
      cursor += 14 + IMG.sectionHead;
      ctx.fillStyle = "#0f172a";
      ctx.font = imageFont(17, 800);
      ctx.fillText("지출 내역", pad, cursor);

      model.expenses.forEach(function (e) {
        var rowTop = cursor + 4;
        ctx.fillStyle = "#0f172a";
        ctx.font = imageFont(15, 700);
        ctx.fillText(limitText(ctx, e.title, innerW - 190), pad, rowTop + 18);

        var sub = [e.date, e.category].filter(Boolean).join(" · ") + " · " + e.payer + " 결제" + (e.participants ? " · " + e.participants : "");
        ctx.fillStyle = "#8794a5";
        ctx.font = imageFont(12, 600);
        ctx.fillText(limitText(ctx, sub, innerW - 190), pad, rowTop + 36);

        ctx.fillStyle = "#0f172a";
        ctx.font = imageFont(15, 800);
        var amtW = ctx.measureText(e.amount).width;
        ctx.fillText(e.amount, W - pad - amtW, rowTop + 18);
        if (e.krw) {
          ctx.fillStyle = "#8794a5";
          ctx.font = imageFont(11, 600);
          var krwW = ctx.measureText(e.krw).width;
          ctx.fillText(e.krw, W - pad - krwW, rowTop + 35);
        }
        cursor += IMG.expenseRow;
      });

      if (model.moreCount) {
        cursor += IMG.moreRow;
        ctx.fillStyle = "#5b687a";
        ctx.font = imageFont(12, 600);
        ctx.fillText("외 " + model.moreCount + "건", pad, cursor - 6);
      }
    }

    // 꼬리말
    cursor += IMG.footer - 30;
    ctx.strokeStyle = "rgba(15,23,42,0.10)";
    ctx.beginPath();
    ctx.moveTo(pad, cursor);
    ctx.lineTo(W - pad, cursor);
    ctx.stroke();
    ctx.fillStyle = "#8794a5";
    ctx.font = imageFont(12, 600);
    ctx.fillText(limitText(ctx, "트립킷 · " + model.footer, innerW), pad, cursor + 26);

    ctx.restore();
    return canvas;
  }

  function saveSettlementImage() {
    var settlement = state.settlement || Calc.buildSettlement(state.members, state.expenses, state.rates);
    if (!settlement.count) {
      toast("지출을 먼저 적어 주세요.");
      return;
    }
    var model = Calc.buildSettlementImage(settlement, {
      tripName: currentTrip().name,
      dateLabel: todayLabel(),
      settled: state.settled
    });
    var canvas;
    try {
      canvas = drawSettlementImage(model);
    } catch (e) {
      toast("이미지를 만들지 못했어요. 공유 문구를 대신 복사해 주세요.");
      return;
    }
    var url = canvas.toDataURL("image/png");
    var preview = $("shotPreview");
    if (preview) {
      preview.src = url;
      $("shotPreviewWrap").hidden = false;
    }
    try {
      var link = document.createElement("a");
      link.href = url;
      link.download = "tripkit-settlement-" + todayValue().replace(/-/g, "") + ".png";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (e) {
      /* 다운로드가 막히면 미리 보기 이미지를 길게 눌러 저장하게 둔다 */
    }
    toast("정산표 이미지를 만들었어요. 아래 미리 보기에서 길게 눌러 저장할 수도 있어요.");
  }

  /* ---------------- 엑셀(CSV) · 장부 백업 ---------------- */
  /* 파일 하나를 내려받는다. iOS Safari는 a[download] 대신 새 창으로 열릴 수 있어
     만들어 둔 파일을 바로 지우지 않고 5초 뒤에 정리한다. */
  function downloadTextFile(fileName, text, mime) {
    var type = mime || "text/plain;charset=utf-8";
    var url;
    if (window.URL && window.URL.createObjectURL) {
      url = window.URL.createObjectURL(new Blob([text], { type: type }));
    } else {
      url = "data:" + type + "," + encodeURIComponent(text);
    }
    var link = document.createElement("a");
    link.href = url;
    link.download = fileName;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    if (window.URL && window.URL.revokeObjectURL && url.indexOf("blob:") === 0) {
      window.setTimeout(function () {
        window.URL.revokeObjectURL(url);
      }, 5000);
    }
  }

  function saveCsv() {
    if (!tapAllowed("csv")) return;
    var settlement = state.settlement || Calc.buildSettlement(state.members, state.expenses, state.rates);
    if (!settlement.count) {
      toast("지출을 먼저 적어 주세요.");
      return;
    }
    var trip = currentTrip();
    var csv;
    try {
      csv = Calc.buildCsv(settlement, { tripName: trip.name, dateLabel: todayLabel(), settled: state.settled });
    } catch (e) {
      toast("CSV를 만들지 못했어요. 정산 결과 복사로 대신해 주세요.");
      return;
    }
    var name = Calc.csvFileName(trip.name, todayValue());
    try {
      downloadTextFile(name, csv, "text/csv;charset=utf-8");
    } catch (e) {
      toast("CSV 저장이 막혔어요. 브라우저에서 다운로드를 허용해 주세요.");
      return;
    }
    toast("엑셀(CSV) 파일을 내려받았어요 · " + name, { duration: 3600 });
  }

  function backupLedger() {
    if (!tapAllowed("backup")) return;
    var text;
    try {
      text = Calc.buildBackup(store, { now: Date.now() });
    } catch (e) {
      text = "";
    }
    if (!text) {
      toast("백업할 장부가 없어요.");
      return;
    }
    var name = Calc.backupFileName(todayValue());
    try {
      downloadTextFile(name, text, "application/json;charset=utf-8");
    } catch (e) {
      toast("백업 파일을 만들지 못했어요. 잠시 뒤 다시 시도해 주세요.");
      return;
    }
    toast("여행 장부 " + store.trips.length + "개를 백업했어요 · " + name, { duration: 3600 });
  }

  function applyRestoredStore(nextStore) {
    store = nextStore;
    saveStore();
    pullTrip();
    normalizeTripUI();
    renderAll();
    resetExpenseForm();
  }

  function restoreLedger(text) {
    var result = Calc.parseBackup(text);
    if (!result.ok) {
      toast(result.error, { duration: 4000 });
      return;
    }
    var previous = store;
    applyRestoredStore(result.store);
    toast("장부 " + result.tripCount + "개 · 지출 " + result.expenseCount + "건을 불러왔어요", {
      actionLabel: "↩︎ 되돌리기",
      duration: 5000,
      action: function () {
        applyRestoredStore(previous);
        toast("불러오기 전 장부로 되돌렸어요");
      }
    });
  }

  function readBackupFile(file) {
    if (!file) return;
    if (typeof file.size === "number" && file.size > 4000000) {
      toast("파일이 너무 커요. 4MB 이하 백업 파일만 불러올 수 있어요.", { duration: 4000 });
      return;
    }
    if (!window.FileReader) {
      toast("이 브라우저에서는 파일을 읽을 수 없어요.");
      return;
    }
    var reader = new FileReader();
    reader.onload = function () {
      restoreLedger(String(reader.result === null || reader.result === undefined ? "" : reader.result));
    };
    reader.onerror = function () {
      toast("파일을 읽지 못했어요. 다른 파일로 다시 시도해 주세요.");
    };
    reader.readAsText(file);
  }

  function setupBackup() {
    var csvBtn = $("csvBtn");
    if (csvBtn) csvBtn.addEventListener("click", saveCsv);

    var backupBtn = $("backupBtn");
    if (backupBtn) backupBtn.addEventListener("click", backupLedger);

    var restoreBtn = $("restoreBtn");
    var restoreInput = $("restoreInput");
    if (restoreBtn && restoreInput) {
      restoreBtn.addEventListener("click", function () {
        if (!tapAllowed("restore")) return;
        restoreInput.click();
      });
      restoreInput.addEventListener("change", function (ev) {
        var input = ev.target;
        var file = input.files && input.files[0] ? input.files[0] : null;
        input.value = "";
        readBackupFile(file);
      });
    }
  }

  /* ---------------- 환율 ---------------- */
  function rateDisplayValue(code) {
    var unit = Calc.rateUnit(code);
    var value = state.rates[code] * unit;
    return String(Math.round(value * 1000) / 1000);
  }

  function mainCurrency() {
    return Calc.tripCurrency(state.preset);
  }

  function rateSummary() {
    return Calc.rateSummary(state.preset, state.rates);
  }

  function renderRatePills() {
    $("ratePillSub").textContent = rateSummary();
    $("ratePill").textContent = rateSummary();
    var updated = $("rateUpdated");
    if (!updated) return;
    if (state.rateSource === "live" && state.rateUpdatedAt) {
      updated.textContent = "실시간 환율 · " + state.rateUpdatedAt;
    } else if (state.rateSource === "manual") {
      updated.textContent = "직접 입력한 환율";
    } else if (state.rateSource === "preset") {
      updated.textContent = "프리셋 기본 환율 · 자동 조회로 실제 환율을 받아오세요";
    } else {
      updated.textContent = "기본 환율";
    }
  }

  function renderRateFields() {
    var box = $("rateFields");
    box.textContent = "";
    Calc.CURRENCY_ORDER.forEach(function (code) {
      if (code === "KRW") return;
      var field = el("div", "field");
      var id = "rate" + code;
      var label = el("label", "label", Calc.rateLabel(code) + " 당 원");
      label.setAttribute("for", id);
      var input = document.createElement("input");
      input.className = "input";
      input.id = id;
      input.type = "number";
      input.inputMode = "decimal";
      input.min = "0.001";
      input.step = "0.001";
      input.setAttribute("aria-label", Calc.rateLabel(code) + " 당 원화 환율");
      field.appendChild(label);
      field.appendChild(input);
      box.appendChild(field);
    });
  }

  function renderRates() {
    Calc.CURRENCY_ORDER.forEach(function (code) {
      if (code === "KRW") return;
      var input = $("rate" + code);
      if (input) input.value = rateDisplayValue(code);
    });
    renderRatePills();
    renderRateFallback({});
  }

  function rateFallbackNotice(fallback) {
    var parts = [];
    Calc.CURRENCY_ORDER.forEach(function (code) {
      if (code === "KRW" || !fallback[code]) return;
      var unit = Calc.rateUnit(code);
      parts.push(Calc.rateLabel(code) + " " + Calc.formatInt(Calc.DEFAULT_RATES[code] * unit, 2) + "원");
    });
    if (!parts.length) return "";
    return "빈 칸·0은 기본 환율(" + parts.join(" · ") + ")로 계산해요.";
  }

  function renderRateFallback(fallback) {
    var hint = $("rateHint");
    if (!hint) return;
    var message = rateFallbackNotice(fallback && typeof fallback === "object" ? fallback : {});
    hint.textContent = message;
    hint.hidden = !message;
  }

  function setupRates() {
    renderRateFields();

    function readFields() {
      var fields = {};
      Calc.CURRENCY_ORDER.forEach(function (code) {
        if (code === "KRW") return;
        var input = $("rate" + code);
        fields[code] = input ? input.value : "";
      });
      return fields;
    }

    function apply() {
      var result = Calc.ratesFromFields(readFields());
      state.rates = result.rates;
      saveLedger();
      renderRatePills();
      renderRateFallback(result.fallback);
      renderSettlement();
      renderDuty();
      return result;
    }

    Calc.CURRENCY_ORDER.forEach(function (code) {
      if (code === "KRW") return;
      var input = $("rate" + code);
      if (!input) return;
      input.addEventListener("input", function () {
        state.rateSource = "manual";
        apply();
      });
      input.addEventListener("change", function () {
        var result = apply();
        if (result.fallback[code]) {
          input.value = rateDisplayValue(code);
          renderRateFallback({});
          toast("빈 칸·0은 기본 환율로 채워서 계산해요.");
        }
      });
    });

    $("rateReset").addEventListener("click", function () {
      state.rates = Calc.sanitizeRates(Calc.DEFAULT_RATES);
      state.rateSource = "default";
      state.rateUpdatedAt = "";
      saveLedger();
      renderRates();
      renderSettlement();
      renderDuty();
      toast("기본 환율로 되돌렸어요.");
    });

    $("rateFetch").addEventListener("click", fetchLiveRates);
  }

  var rateFetching = false;

  function fetchLiveRates() {
    if (rateFetching) return;
    var btn = $("rateFetch");
    rateFetching = true;
    btn.disabled = true;
    var label = btn.textContent;
    btn.textContent = "환율 불러오는 중…";

    function finish(message) {
      rateFetching = false;
      btn.disabled = false;
      btn.textContent = label;
      if (message) toast(message);
    }

    var controller = null;
    var timer = null;
    if (typeof window.AbortController === "function") {
      controller = new window.AbortController();
      timer = window.setTimeout(function () {
        controller.abort();
      }, 8000);
    }

    var init = { cache: "no-store" };
    if (controller) init.signal = controller.signal;

    window
      .fetch(RATE_API, init)
      .then(function (res) {
        if (!res || !res.ok) throw new Error("HTTP " + (res ? res.status : "?"));
        return res.json();
      })
      .then(function (data) {
        var parsed = Calc.ratesFromApi(data);
        if (!parsed.ok) throw new Error("환율 응답을 읽지 못했어요");
        state.rates = parsed.rates;
        state.rateSource = "live";
        state.rateUpdatedAt = parsed.updatedAt || new Date().toISOString();
        saveLedger();
        renderRates();
        renderSettlement();
        renderDuty();
        finish("실시간 환율로 바꿨어요. 필요하면 직접 고칠 수 있어요.");
      })
      .catch(function () {
        renderRatePills();
        finish("환율을 못 불러왔어요. 저장된 환율로 계산해요.");
      })
      .then(function () {
        if (timer) window.clearTimeout(timer);
      });
  }

  /* ---------------- 코스 ---------------- */
  /* 일정을 고치는 중인 열쇠 — 저장하지 않고 화면 상태로만 둔다. */
  var editingStopKey = "";

  function normalizeTripUI() {
    if (!state.members.length) state.members = DEFAULT_MEMBERS.slice();
    if (!state.course || typeof state.course !== "object") state.course = { city: "", style: "", cityPicked: false, open: "" };
    /* 코스는 도시·스타일·펼친 나라를 한 번에 정리한다. */
    state.course = Calc.normalizeCourse(state.course);
    if (!Calc.cityById(state.course.city)) {
      state.course.city = Calc.presetCity(state.preset) || "matsuyama";
      /* 저장된 도시가 없었으면 그 도시가 속한 나라를 펼쳐 둔다. */
      var fallbackCity = Calc.cityById(state.course.city);
      if (fallbackCity && !state.course.open) state.course.open = fallbackCity.preset;
    }
    if (!(state.dutyLimit > 0)) state.dutyLimit = Calc.DUTY_LIMIT_USD;
    if (!Calc.isPreset(state.preset)) state.preset = "";
    state.checks = state.checks && typeof state.checks === "object" ? state.checks : {};
    state.customChecks = Calc.normalizeCustomChecks(state.customChecks);
    state.customStops = Calc.normalizeCustomStops(state.customStops);
    state.stopEdits = Calc.normalizeStopEdits(state.stopEdits);
    state.stopHidden = Calc.normalizeFlagMap(state.stopHidden);
    state.rates = Calc.sanitizeRates(state.rates);
  }

  /** 코스 도시를 고른다 — 고른 도시가 속한 나라가 펼쳐진다. */
  function selectCourseCity(id) {
    var info = Calc.cityById(id);
    if (!info) return;
    state.course.city = info.id;
    state.course.cityPicked = true;
    state.course.open = info.preset;
    editingStopKey = "";
  }

  /** 나라 묶음 하나만 펼치는 아코디언 — 펼친 것을 다시 누르면 모두 접힌다. */
  function toggleCourseGroup(presetId) {
    state.course.open = state.course.open === presetId ? "" : presetId;
    editingStopKey = "";
    saveLedger();
    renderCourseChips();
    renderCourse();
  }

  /* 여행지 프리셋과 코스 도시가 다른 지역이면 한 번에 맞출 수 있게 안내한다. */
  function renderCoursePresetNote() {
    var note = $("coursePresetNote");
    if (!note) return;
    var preset = Calc.presetById(state.preset);
    var city = Calc.cityById(state.course.city);
    if (!preset || !city || city.preset === preset.id) {
      note.hidden = true;
      return;
    }
    var targetCity = Calc.cityById(Calc.presetCity(preset.id));
    if (!targetCity) {
      note.hidden = true;
      return;
    }
    $("coursePresetText").textContent = "여행지 프리셋은 " + preset.name + "인데 코스는 " + Calc.withIeyo(city.name) + ".";
    var btn = $("coursePresetBtn");
    btn.hidden = false;
    btn.textContent = Calc.withRo(targetCity.name) + " 맞추기";
    btn.onclick = function () {
      selectCourseCity(targetCity.id);
      saveLedger();
      renderCourseChips();
      renderCourse();
      toast("코스 도시를 " + Calc.withRo(targetCity.name) + " 맞췄어요");
    };
    note.hidden = false;
  }

  function renderCourseChips() {
    var cityBox = $("cityChips");
    cityBox.textContent = "";

    var groups = Calc.courseGroups();
    if (!Calc.hasCourseGroup(state.course.open)) state.course.open = "";
    var current = Calc.cityById(state.course.city);

    /* 펼친 나라를 맨 앞에 두어, 모바일에서 아래로 길게 내리지 않아도 되게 한다. */
    groups.sort(function (a, b) {
      var ao = a.preset.id === state.course.open ? 0 : 1;
      var bo = b.preset.id === state.course.open ? 0 : 1;
      return ao - bo;
    });

    groups.forEach(function (group) {
      var isOpen = group.preset.id === state.course.open;
      var wrap = el("div", "city-group" + (group.preset.id === state.preset ? " city-group-on" : "") + (isOpen ? " city-group-open" : ""));

      var head = el("button", "city-group-head");
      head.type = "button";
      head.setAttribute("aria-expanded", isOpen ? "true" : "false");
      head.appendChild(el("span", "city-group-label", group.preset.name));
      head.appendChild(el("span", "city-group-count", group.cities.length + "곳"));
      if (!isOpen && current && current.preset === group.preset.id) {
        head.appendChild(el("span", "city-group-now", current.flag + " " + current.name));
      }
      head.appendChild(el("span", "city-group-caret", "▾"));
      head.addEventListener("click", function () {
        toggleCourseGroup(group.preset.id);
      });
      wrap.appendChild(head);

      var row = el("div", "chips city-group-cities");
      row.id = "cityRow-" + group.preset.id;
      row.hidden = !isOpen;
      head.setAttribute("aria-controls", row.id);
      group.cities.forEach(function (city) {
        var btn = el("button", "chip", city.flag + " " + city.name);
        btn.type = "button";
        btn.setAttribute("aria-pressed", city.id === state.course.city ? "true" : "false");
        btn.classList.toggle("active", city.id === state.course.city);
        btn.addEventListener("click", function () {
          selectCourseCity(city.id);
          saveLedger();
          renderCourseChips();
          renderCourse();
        });
        row.appendChild(btn);
      });
      wrap.appendChild(row);
      cityBox.appendChild(wrap);
    });

    var styleBox = $("styleChips");
    styleBox.textContent = "";
    STYLES.forEach(function (style) {
      var btn = el("button", "chip", style.name);
      btn.type = "button";
      btn.setAttribute("aria-pressed", style.id === state.course.style ? "true" : "false");
      btn.classList.toggle("active", style.id === state.course.style);
      btn.addEventListener("click", function () {
        state.course.style = style.id;
        editingStopKey = "";
        saveLedger();
        renderCourseChips();
        renderCourse();
      });
      styleBox.appendChild(btn);
    });

    renderCoursePresetNote();
  }

  /* 지금 코스가 보여 주는 일차 수 — 도시 기간(“3박 4일” → 4) · 더 추가한 일차 · 일정에 쓰인 가장 늦은 일차 중 가장 큰 값. */
  function currentCourseDayCount() {
    var city = Calc.cityById(state.course.city) || CITIES[0];
    return Calc.courseDays(city.id, state.course.style, {
      customStops: state.customStops,
      stopEdits: state.stopEdits,
      stopHidden: state.stopHidden,
      extraDays: state.course.extraDays
    });
  }

  /* 일차 고르는 칸 (Day 1~이 코스의 일차 수). */
  function makeDaySelect(selected) {
    var select = document.createElement("select");
    select.className = "select stop-edit-day";
    select.setAttribute("aria-label", "일차");
    var wanted = Calc.normalizeDay(selected);
    var total = Math.max(currentCourseDayCount(), wanted);
    for (var day = 1; day <= total; day += 1) {
      var option = document.createElement("option");
      option.value = String(day);
      option.textContent = Calc.dayLabel(day);
      select.appendChild(option);
    }
    select.value = String(wanted);
    return select;
  }

  /* 일정 한 줄을 고치는 입력 칸 (일차·시간·장소·메모 + 저장/취소). */
  function stopEditor(stop) {
    var li = document.createElement("li");
    li.className = "stop-item stop-editing";

    var form = el("form", "stop-edit");
    form.setAttribute("novalidate", "");

    var top = el("div", "stop-edit-row");
    var day = makeDaySelect(stop.day);
    var time = document.createElement("input");
    time.type = "time";
    time.className = "input stop-edit-time";
    time.value = stop.t || "";
    time.setAttribute("aria-label", "시간");
    var name = document.createElement("input");
    name.type = "text";
    name.className = "input";
    name.maxLength = Calc.STOP_NAME_MAX;
    name.value = stop.n;
    name.placeholder = "장소";
    name.setAttribute("aria-label", "장소");
    name.enterKeyHint = "next";
    top.appendChild(day);
    top.appendChild(time);

    var desc = document.createElement("input");
    desc.type = "text";
    desc.className = "input";
    desc.maxLength = Calc.STOP_DESC_MAX;
    desc.value = stop.d || "";
    desc.placeholder = "메모 (선택)";
    desc.setAttribute("aria-label", "메모");
    desc.enterKeyHint = "done";

    var acts = el("div", "stop-edit-acts");
    var save = el("button", "btn primary sm", "저장");
    save.type = "submit";
    var cancel = el("button", "btn ghost sm", "취소");
    cancel.type = "button";
    cancel.addEventListener("click", function () {
      editingStopKey = "";
      renderCourse();
    });
    acts.appendChild(save);
    acts.appendChild(cancel);

    form.appendChild(top);
    form.appendChild(name);
    form.appendChild(desc);
    form.appendChild(acts);
    form.addEventListener("submit", function (event) {
      event.preventDefault();
      saveStopEdit(stop, name, { t: time.value, n: name.value, d: desc.value, day: day.value });
    });

    li.appendChild(form);
    return li;
  }

  /* 일차 필터 칩 — 전체 + Day 1~이 코스의 일차 수, 그리고 ‘＋ Day 추가’. 칩에 그 날 일정 개수를 함께 보여 준다. */
  function renderDayChips(stops, dayCount) {
    var box = $("dayChips");
    if (!box) return;
    box.textContent = "";
    var total = dayCount || currentCourseDayCount();
    var counts = Object.create(null);
    stops.forEach(function (stop) {
      var day = Calc.normalizeDay(stop.day);
      counts[day] = (counts[day] || 0) + 1;
    });

    var all = el("button", "chip day-chip" + (state.course.day === 0 ? " active" : ""), "전체 " + stops.length);
    all.type = "button";
    all.setAttribute("aria-pressed", state.course.day === 0 ? "true" : "false");
    all.addEventListener("click", function () {
      setCourseDay(0);
    });
    box.appendChild(all);

    for (var day = 1; day <= total; day += 1) {
      (function (picked) {
        var on = state.course.day === picked;
        var chip = el("button", "chip day-chip" + (on ? " active" : ""), Calc.dayLabel(picked) + " · " + (counts[picked] || 0));
        chip.type = "button";
        chip.setAttribute("aria-pressed", on ? "true" : "false");
        chip.setAttribute("aria-label", Calc.dayLabel(picked) + " 일정 " + (counts[picked] || 0) + "개 보기");
        chip.addEventListener("click", function () {
          setCourseDay(picked);
        });
        box.appendChild(chip);
      })(day);
    }

    if (total < Calc.MAX_COURSE_DAYS) {
      var add = el("button", "chip day-add", "＋ Day 추가");
      add.type = "button";
      add.setAttribute("aria-label", Calc.dayLabel(total + 1) + " 일차 추가");
      add.addEventListener("click", addCourseDay);
      box.appendChild(add);
    }
  }

  /** 일차 필터를 바꾼다 — 같은 일차를 다시 누르면 전체 보기로 돌아간다. */
  function setCourseDay(day) {
    var next = day === 0 ? 0 : Calc.normalizeDay(day);
    if (next !== 0 && next === state.course.day) next = 0;
    state.course.day = next;
    editingStopKey = "";
    saveLedger();
    renderDaySelect(next || 1);
    renderCourse();
    toast(next ? Calc.dayLabel(next) + " 일정만 보고 있어요" : "모든 일차를 보고 있어요");
  }

  /** 이 코스에 다음 일차를 하나 더 붙이고 그 일차를 바로 보여 준다. */
  function addCourseDay() {
    if (!tapAllowed("addday")) return;
    var city = Calc.cityById(state.course.city) || CITIES[0];
    var result = Calc.extendCourseDay(state.course.extraDays, city.id, state.course.style, {
      customStops: state.customStops,
      stopEdits: state.stopEdits,
      stopHidden: state.stopHidden
    });
    if (!result.ok) {
      toast(Calc.dayLabel(Calc.MAX_COURSE_DAYS) + "까지 만들 수 있어요.");
      return;
    }
    state.course.extraDays = result.map;
    state.course.day = result.day;
    editingStopKey = "";
    saveLedger();
    renderDaySelect(result.day);
    renderCourse();
    toast(Calc.dayLabel(result.day) + " 칸을 추가했어요. 일정을 넣어 보세요.");
  }

  /** ‘＋ Day 추가’로 늘린 빈 일차를 지우고, 실수하면 되돌릴 수 있게 토스트를 띄운다. */
  function deleteCourseDay(day) {
    if (!tapAllowed("delday") || !tapAllowed("delday:" + day)) return;
    var city = Calc.cityById(state.course.city) || CITIES[0];
    var styleId = state.course.style;
    var tripId = currentTrip().id;
    var before = {
      extraDays: state.course.extraDays,
      customStops: state.customStops,
      stopEdits: state.stopEdits,
      day: state.course.day
    };
    var result = Calc.removeCourseDay(city.id, styleId, day, {
      extraDays: state.course.extraDays,
      customStops: state.customStops,
      stopEdits: state.stopEdits,
      stopHidden: state.stopHidden
    });
    if (!result.ok) {
      toast(
        result.reason === "builtin-day"
          ? "기본 일차는 지울 수 없어요. 일정만 비울 수 있어요."
          : Calc.dayLabel(day) + "에는 일정이 있어 지울 수 없어요. 일정을 먼저 지워 주세요."
      );
      return;
    }
    state.course.extraDays = result.extraDays;
    state.customStops = result.customStops;
    state.stopEdits = result.stopEdits;
    if (state.course.day === result.day) state.course.day = 0;
    else if (state.course.day > result.day) state.course.day = state.course.day - 1;
    editingStopKey = "";
    saveLedger();
    renderDaySelect(state.course.day || 1);
    renderCourse();
    toast(Calc.dayLabel(result.day) + " 빈 일차를 지웠어요", {
      actionLabel: "↩︎ 되돌리기",
      duration: 6000,
      action: function () {
        if (currentTrip().id !== tripId) return;
        state.course.extraDays = before.extraDays;
        state.customStops = before.customStops;
        state.stopEdits = before.stopEdits;
        state.course.day = before.day;
        saveLedger();
        renderDaySelect(state.course.day || 1);
        renderCourse();
        toast(Calc.dayLabel(result.day) + " 빈 일차를 되돌렸어요");
      }
    });
  }

  /** 빈 일차에서 바로 일정을 적을 수 있게 추가 칸을 열고 그 일차로 맞춘다. */
  function openStopAdd(day) {
    var details = $("stopAdd");
    var nameInput = $("stopName");
    renderDaySelect(Calc.normalizeDay(day));
    if (details) details.open = true;
    if (nameInput) {
      if (nameInput.scrollIntoView) {
        try {
          nameInput.scrollIntoView({ block: "center", behavior: "smooth" });
        } catch (e) {
          nameInput.scrollIntoView();
        }
      }
      nameInput.focus();
    }
  }

  /* 추가 칸의 일차 고르기 — 옮길 selected가 없으면 지금 보고 있는 일차를 따른다. */
  function renderDaySelect(selected) {
    var select = $("stopDay");
    if (!select) return;
    var count = currentCourseDayCount();
    var previous = selected !== undefined ? selected : select.value;
    var wanted = Calc.normalizeDay(previous || state.course.day || 1);
    if (wanted > count) wanted = state.course.day && state.course.day <= count ? state.course.day : 1;
    select.textContent = "";
    for (var day = 1; day <= count; day += 1) {
      var option = document.createElement("option");
      option.value = String(day);
      option.textContent = Calc.dayLabel(day);
      select.appendChild(option);
    }
    select.value = String(wanted);
  }

  /** 일정 한 줄 (방문 체크 · 지도 · 수정 · 삭제). */
  function stopRow(stop, city) {
    var doneMap = state.stops || {};
    var key = stop.key;
    var isDone = doneMap[key] === true;
    var li = document.createElement("li");
    li.className = "stop-item" + (isDone ? " stop-done" : "");

    var toggle = el("button", "stop-toggle");
    toggle.type = "button";
    toggle.setAttribute("aria-pressed", isDone ? "true" : "false");
    toggle.setAttribute("aria-label", stop.n + (isDone ? " 방문 완료, 누르면 해제" : " 방문 체크"));
    toggle.appendChild(el("span", "stop-time", stop.t || "미정"));
    var body = el("span", "stop-body");
    body.appendChild(el("span", "stop-name", stop.n));
    if (stop.d) body.appendChild(el("span", "stop-desc", stop.d));
    if (stop.kind === "custom") body.appendChild(el("span", "stop-tag", "내 일정"));
    toggle.appendChild(body);
    toggle.addEventListener("click", function () {
      if (!tapAllowed("stop:" + key)) return;
      if (state.stops[key] === true) delete state.stops[key];
      else state.stops[key] = true;
      saveLedger();
      renderCourse();
    });
    li.appendChild(toggle);

    var edit = el("button", "stop-act", "✎");
    edit.type = "button";
    edit.setAttribute("aria-label", stop.n + " 일정 수정");
    edit.addEventListener("click", function () {
      editingStopKey = key;
      renderCourse();
    });
    li.appendChild(edit);

    var del = el("button", "stop-act stop-del", "✕");
    del.type = "button";
    del.setAttribute("aria-label", stop.n + " 일정 삭제");
    del.addEventListener("click", function () {
      if (!tapAllowed("stopdel:" + key)) return;
      deleteStop(stop, city);
    });
    li.appendChild(del);

    var map = el("a", "stop-map", "지도");
    map.href = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(city.name + " " + stop.n);
    map.target = "_blank";
    map.rel = "noopener noreferrer";
    map.setAttribute("aria-label", stop.n + " 지도에서 열기");
    li.appendChild(map);

    return li;
  }

  /* 일차 묶음 머리글 — Day 2 · 3개 · 1 완료 */
  function dayHeadRow(group) {
    var li = document.createElement("li");
    li.className = "day-head";
    li.appendChild(el("span", "day-name", group.label));
    var doneMap = state.stops || {};
    var doneCount = group.stops.filter(function (stop) {
      return doneMap[stop.key] === true;
    }).length;
    var meta = group.stops.length
      ? group.stops.length + "개" + (doneCount ? " · " + doneCount + " 완료" : "")
      : "아직 일정 없음";
    li.appendChild(el("span", "day-meta", meta));
    return li;
  }

  /* 일정이 없는 일차에 바로 추가할 수 있는 줄. ‘＋ Day 추가’로 늘린 빈 일차면 지우기 버튼도 함께 둔다. */
  function emptyDayRow(day, removable) {
    var li = document.createElement("li");
    li.className = "day-empty";
    li.appendChild(el("span", "day-empty-msg", Calc.dayLabel(day) + "에 아직 일정이 없어요."));
    var acts = el("span", "day-empty-acts");
    var btn = el("button", "btn ghost sm", "＋ " + Calc.dayLabel(day) + " 일정 추가");
    btn.type = "button";
    btn.addEventListener("click", function () {
      openStopAdd(day);
    });
    acts.appendChild(btn);
    if (removable) {
      var del = el("button", "btn ghost sm day-del", Calc.dayLabel(day) + " 삭제");
      del.type = "button";
      del.setAttribute("aria-label", Calc.dayLabel(day) + " 빈 일차 삭제");
      del.addEventListener("click", function () {
        deleteCourseDay(day);
      });
      acts.appendChild(del);
    }
    li.appendChild(acts);
    return li;
  }

  function renderCourse() {
    var city = Calc.cityById(state.course.city) || CITIES[0];
    var styleId = state.course.style;
    var stops = Calc.courseStopView(city.id, styleId, {
      customStops: state.customStops,
      stopEdits: state.stopEdits,
      stopHidden: state.stopHidden
    });
    var dayCount = Calc.courseDays(city.id, styleId, {
      customStops: state.customStops,
      stopEdits: state.stopEdits,
      stopHidden: state.stopHidden,
      extraDays: state.course.extraDays
    });
    /* 도시를 바꿔 일차 수가 줄면 골라 둔 일차 필터는 전체 보기로 돌아간다. */
    if (state.course.day > dayCount) {
      state.course.day = 0;
      saveLedger();
    }
    var doneMap = state.stops || {};
    if (!doneMap || typeof doneMap !== "object") doneMap = {};

    $("courseSpan").textContent = city.span;
    $("courseNote").textContent = city.flag + " " + city.name + " · " + city.note;
    renderDayChips(stops, dayCount);
    var daySelect = $("stopDay");
    if (daySelect && daySelect.options.length !== dayCount) {
      renderDaySelect(daySelect.value || state.course.day || 1);
    }

    var visible = state.course.day
      ? stops.filter(function (stop) {
          return Calc.normalizeDay(stop.day) === state.course.day;
        })
      : stops;

    var list = $("courseList");
    list.textContent = "";
    var done = 0;
    stops.forEach(function (stop) {
      if (doneMap[stop.key] === true) done += 1;
    });

    var groups = Calc.groupStopsByDay(visible);
    if (state.course.day) {
      /* 일차를 골랐는데 그 날이 비어 있으면, 바로 추가할 수 있게 빈 일차 줄을 남긴다. */
      if (!groups.length) {
        groups = [{ day: state.course.day, label: Calc.dayLabel(state.course.day), stops: [] }];
      }
    } else if (dayCount > 1) {
      /* 전체 보기에서도 비어 있는 일차를 안내해 그 자리에서 바로 추가할 수 있게 한다. */
      var byDay = Object.create(null);
      groups.forEach(function (group) {
        byDay[group.day] = group;
      });
      var allDays = [];
      for (var d = 1; d <= dayCount; d += 1) {
        allDays.push(byDay[d] || { day: d, label: Calc.dayLabel(d), stops: [] });
      }
      groups = allDays;
    }
    groups.forEach(function (group) {
      list.appendChild(dayHeadRow(group));
      if (!group.stops.length) {
        var removable = Calc.isRemovableCourseDay(city.id, styleId, group.day, {
          customStops: state.customStops,
          stopEdits: state.stopEdits,
          stopHidden: state.stopHidden,
          extraDays: state.course.extraDays
        });
        list.appendChild(emptyDayRow(group.day, removable));
      }
      group.stops.forEach(function (stop) {
        if (editingStopKey === stop.key) list.appendChild(stopEditor(stop));
        else list.appendChild(stopRow(stop, city));
      });
    });

    $("courseProgress").textContent = done + " / " + stops.length;
    $("courseBar").style.width = stops.length ? Math.round((done / stops.length) * 100) + "%" : "0%";

    var reset = $("courseReset");
    if (reset) {
      reset.hidden = !Calc.courseHasCustom(city.id, styleId, {
        customStops: state.customStops,
        stopEdits: state.stopEdits,
        stopHidden: state.stopHidden,
        extraDays: state.course.extraDays
      });
    }
    var empty = $("courseEmpty");
    if (empty) empty.hidden = stops.length > 0;
  }

  function saveStopEdit(stop, nameInput, input) {
    var city = Calc.cityById(state.course.city) || CITIES[0];
    var styleId = state.course.style;
    var opts = { customStops: state.customStops, stopEdits: state.stopEdits, stopHidden: state.stopHidden };
    var result;
    if (stop.kind === "custom") {
      result = Calc.updateCustomStop(state.customStops, city.id, styleId, stop.id, input, opts);
    } else {
      result = Calc.applyStopEdit(state.stopEdits, city.id, styleId, stop.index, input, opts);
    }
    if (!result.ok) {
      flagField(nameInput, result.error);
      return;
    }
    if (stop.kind === "custom") state.customStops = result.map;
    else state.stopEdits = result.map;
    editingStopKey = "";
    saveLedger();
    renderCourse();
    toast("일정을 고쳤어요");
  }

  /** 일정을 지운다. 기본 일정은 숨기고, 내가 추가한 일정은 목록에서 빼고 되돌릴 수 있게 한다. */
  function deleteStop(stop, city) {
    var styleId = state.course.style;
    var wasDone = state.stops[stop.key] === true;
    var tripId = currentTrip().id;
    var key = stop.key;

    if (stop.kind === "custom") {
      var removed = Calc.removeCustomStop(state.customStops, city.id, styleId, stop.id);
      if (!removed.item) return;
      state.customStops = removed.map;
      delete state.stops[key];
      saveLedger();
      renderCourse();
      toast("‘" + stop.n + "’ 일정을 지웠어요", {
        actionLabel: "되돌리기",
        duration: 6000,
        action: function () {
          if (currentTrip().id !== tripId) return;
          state.customStops = Calc.restoreCustomStop(state.customStops, city.id, styleId, removed.item, removed.index);
          if (wasDone) state.stops[key] = true;
          saveLedger();
          renderCourse();
          toast("일정을 되돌렸어요");
        }
      });
      return;
    }

    state.stopHidden = Calc.hideStop(state.stopHidden, city.id, styleId, stop.index);
    delete state.stops[key];
    saveLedger();
    renderCourse();
    toast("‘" + stop.n + "’ 기본 일정을 뺐어요", {
      actionLabel: "되돌리기",
      duration: 6000,
      action: function () {
        if (currentTrip().id !== tripId) return;
        state.stopHidden = Calc.unhideStop(state.stopHidden, city.id, styleId, stop.index);
        if (wasDone) state.stops[key] = true;
        saveLedger();
        renderCourse();
        toast("일정을 되돌렸어요");
      }
    });
  }

  /** 내 일정 추가 칸의 값을 읽어 한 줄 더한다. */
  function addStopFromForm() {
    var timeInput = $("stopTime");
    var nameInput = $("stopName");
    var descInput = $("stopDesc");
    var dayInput = $("stopDay");
    if (!nameInput) return;
    var city = Calc.cityById(state.course.city) || CITIES[0];
    var result = Calc.addCustomStop(state.customStops, city.id, state.course.style, {
      t: timeInput ? timeInput.value : "",
      n: nameInput.value,
      d: descInput ? descInput.value : "",
      day: dayInput ? dayInput.value : ""
    }, { stopEdits: state.stopEdits, stopHidden: state.stopHidden });
    if (!result.ok) {
      flagField(nameInput, result.error);
      return;
    }
    state.customStops = result.map;
    nameInput.value = "";
    if (timeInput) timeInput.value = "";
    if (descInput) descInput.value = "";
    saveLedger();
    renderCourse();
    toast("‘" + result.item.n + "’ 일정을 " + Calc.dayLabel(result.item.day) + "에 추가했어요");
  }

  /** 지금 보고 있는 30초 코스 일정을 글로 복사한다. (일차를 골랐으면 그 날만) */
  function copyCourse() {
    if (!tapAllowed("coursecopy")) return;
    var city = Calc.cityById(state.course.city) || CITIES[0];
    var opts = { customStops: state.customStops, stopEdits: state.stopEdits, stopHidden: state.stopHidden };
    var stops = Calc.courseStopView(city.id, state.course.style, opts);
    if (!stops.length) {
      toast("이 코스에 복사할 일정이 없어요.");
      return;
    }
    if (state.course.day) {
      opts.days = [state.course.day];
      var dayStops = stops.filter(function (stop) {
        return Calc.normalizeDay(stop.day) === state.course.day;
      });
      if (!dayStops.length) {
        toast(Calc.dayLabel(state.course.day) + "에 복사할 일정이 없어요.");
        return;
      }
    }
    var text = Calc.buildCourseText(city.id, state.course.style, opts);
    copyText(text, {
      done: "‘" + city.name + "’ " + (state.course.day ? Calc.dayLabel(state.course.day) + " 코스" : "코스") + "를 복사했어요. 메모·단톡방에 붙여넣어 보세요!",
      fail: "복사가 막혔어요. 브라우저의 클립보드 권한을 확인해 주세요."
    });
  }

  /** 이 코스만 기본 일정으로 되돌린다 (직접 추가·수정·숨김·더 추가한 일차 모두 지우고 되돌리기 제공). */
  function resetCourseStops() {
    var city = Calc.cityById(state.course.city) || CITIES[0];
    var styleId = state.course.style;
    var tripId = currentTrip().id;
    var before = {
      customStops: state.customStops,
      stopEdits: state.stopEdits,
      stopHidden: state.stopHidden,
      extraDays: state.course.extraDays
    };
    var result = Calc.resetCourseStops({
      city: city.id,
      style: styleId,
      customStops: state.customStops,
      stopEdits: state.stopEdits,
      stopHidden: state.stopHidden,
      extraDays: state.course.extraDays
    });
    if (!result.changed) {
      toast("이 코스는 기본 일정 그대로예요.");
      return;
    }
    state.customStops = result.customStops;
    state.stopEdits = result.stopEdits;
    state.stopHidden = result.stopHidden;
    state.course.extraDays = result.extraDays;
    editingStopKey = "";
    saveLedger();
    renderCourse();
    toast(city.name + " 코스를 기본 일정으로 되돌렸어요", {
      actionLabel: "되돌리기",
      duration: 6000,
      action: function () {
        if (currentTrip().id !== tripId) return;
        state.customStops = before.customStops;
        state.stopEdits = before.stopEdits;
        state.stopHidden = before.stopHidden;
        state.course.extraDays = before.extraDays;
        saveLedger();
        renderCourse();
        toast("내 일정을 되돌렸어요");
      }
    });
  }

  function setupCourse() {
    renderDaySelect();
    var form = $("stopForm");
    if (form) {
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        addStopFromForm();
      });
    }
    var reset = $("courseReset");
    if (reset) reset.addEventListener("click", resetCourseStops);
    var copyBtn = $("courseCopyBtn");
    if (copyBtn) copyBtn.addEventListener("click", copyCourse);
  }

  /* ---------------- 수하물 ---------------- */
  var airUI = readJSON(KEYS.air, "jeju");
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
        writeJSON(KEYS.air, airUI);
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
    var limit = state.dutyLimit > 0 ? state.dutyLimit : Calc.DUTY_LIMIT_USD;
    var status = Calc.dutyStatus(spent, limit);
    var box = $("dutyStatus");
    box.className = "duty-status " + status.level;
    box.textContent = "";

    /* 원화 환산은 1/N 정산의 USD 환율 설정값을 그대로 따른다. */
    var usdRate = Calc.toNumber(state.rates.USD) > 0 ? Calc.toNumber(state.rates.USD) : Calc.DEFAULT_RATES.USD;
    var won = Calc.dutyKrw(status.spent, usdRate);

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
          " ≈ " + Calc.formatWon(won) + " ($1=" + Calc.formatInt(usdRate) + "원)"
      )
    );
    if (status.over > 0) {
      box.appendChild(el("span", "duty-sub", "초과분은 입국장에서 자진신고해야 해요."));
    } else if (status.level === "warn") {
      box.appendChild(el("span", "duty-sub", "한도에 거의 닿았어요."));
    }

    $("dutyLimitPill").textContent = "한도 $" + Calc.formatMoney(limit, "USD").replace("$", "");
    /* 초과 안내는 결과 영역에서 한 번만 보여 준다. 고정 설명 줄은 초과하지 않았을 때만 남긴다. */
    var hint = $("dutyHint");
    if (hint) hint.hidden = status.over > 0;
    var preset = Calc.presetById(state.preset);
    $("dutyTip").textContent = preset
      ? preset.tip
      : "술 2병(2L·$400 이하)·담배 200개비·향수 100ml는 $800과 별도로 면세예요.";
  }

  function setupDuty() {
    var input = $("dutySpent");
    input.value = String(Calc.toNumber(state.duty));
    input.addEventListener("input", function () {
      state.duty = Calc.toNumber(input.value);
      saveLedger();
      renderDuty();
    });
    // "1e5"처럼 숫자가 아닌 값은 0으로 계산되므로 칸도 비워 화면과 계산을 맞춘다.
    input.addEventListener("change", function () {
      var raw = input.value.trim();
      state.duty = Calc.toNumber(raw);
      saveLedger();
      if (raw && !Calc.isPlainNumber(raw)) {
        input.value = "";
        toast("면세 구매액은 숫자로만 적어주세요.");
      }
      renderDuty();
    });
  }

  /* ---------------- 체크리스트 ---------------- */
  function checkRow(doneMap, key, label, itemKey, onToggle) {
    var isDone = doneMap[key] === true;
    var btn = el("button", "check-item" + (isDone ? " done" : ""));
    btn.type = "button";
    btn.setAttribute("aria-pressed", isDone ? "true" : "false");
    btn.appendChild(el("span", "check-dot", "✓"));
    btn.appendChild(el("span", "check-label", label));
    btn.addEventListener("click", function () {
      if (!tapAllowed("check:" + itemKey)) return;
      onToggle();
    });
    return { node: btn, done: isDone };
  }

  function renderChecks() {
    var doneMap = state.checks || {};
    if (!doneMap || typeof doneMap !== "object") doneMap = {};
    if (!Array.isArray(state.customChecks)) state.customChecks = Calc.normalizeCustomChecks(state.customChecks);
    var list = $("checkList");
    list.textContent = "";
    var done = 0;

    CHECKS.forEach(function (item) {
      var row = checkRow(doneMap, item.key, item.label, item.key, function () {
        if (state.checks[item.key] === true) delete state.checks[item.key];
        else state.checks[item.key] = true;
        saveLedger();
        renderChecks();
      });
      if (row.done) done += 1;
      var li = document.createElement("li");
      li.className = "check-row";
      li.appendChild(row.node);
      list.appendChild(li);
    });

    /* 직접 추가한 항목 — ✕로 지우고 바로 되돌릴 수 있다. */
    state.customChecks.forEach(function (item) {
      var key = Calc.customCheckKey(item.id);
      var row = checkRow(doneMap, key, item.label, "custom:" + item.id, function () {
        if (state.checks[key] === true) delete state.checks[key];
        else state.checks[key] = true;
        saveLedger();
        renderChecks();
      });
      if (row.done) done += 1;
      var li = document.createElement("li");
      li.className = "check-row check-row-custom";
      li.appendChild(row.node);

      var del = el("button", "check-del", "✕");
      del.type = "button";
      del.setAttribute("aria-label", item.label + " 항목 삭제");
      del.addEventListener("click", function () {
        if (!tapAllowed("checkdel:" + item.id)) return;
        deleteCustomCheck(item.id);
      });
      li.appendChild(del);
      list.appendChild(li);
    });

    $("checkProgress").textContent = done + " / " + (CHECKS.length + state.customChecks.length);
  }

  function deleteCustomCheck(id) {
    var result = Calc.removeCustomCheck(state.customChecks, id);
    if (!result.item) return;
    var key = Calc.customCheckKey(id);
    var wasChecked = state.checks[key] === true;
    var tripId = currentTrip().id;
    var item = result.item;
    var index = result.index;
    state.customChecks = result.list;
    delete state.checks[key];
    saveLedger();
    renderChecks();
    toast("‘" + item.label + "’ 항목을 지웠어요", {
      actionLabel: "되돌리기",
      duration: 6000,
      action: function () {
        if (currentTrip().id !== tripId) return;
        state.customChecks = Calc.restoreCustomCheck(state.customChecks, item, index);
        if (wasChecked) state.checks[key] = true;
        saveLedger();
        renderChecks();
        toast("항목을 되돌렸어요");
      }
    });
  }

  function addCheckFromInput() {
    var input = $("checkInput");
    if (!input) return;
    var result = Calc.addCustomCheck(state.customChecks, input.value);
    if (!result.ok) {
      flagField(input, result.error);
      return;
    }
    state.customChecks = result.list;
    input.value = "";
    saveLedger();
    renderChecks();
    toast("체크 항목을 추가했어요");
  }

  function setupChecks() {
    var form = $("checkForm");
    if (form) {
      form.addEventListener("submit", function (event) {
        event.preventDefault();
        addCheckFromInput();
      });
    }
    $("checkReset").addEventListener("click", function () {
      var had = Object.keys(state.checks || {}).length > 0;
      state.checks = {};
      saveLedger();
      renderChecks();
      toast(had ? "체크 표시를 초기화했어요. 직접 넣은 항목은 그대로예요." : "아직 체크한 항목이 없어요.");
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

  function copyText(text, options) {
    var opts = options && typeof options === "object" ? options : {};
    var doneMessage = typeof opts.done === "string" ? opts.done : "복사했어요. 단톡방에 붙여넣으세요!";
    var failMessage =
      typeof opts.fail === "string" ? opts.fail : "복사가 막혔어요. ‘공유 문구 미리 보기’를 길게 눌러 복사해 주세요.";
    function finish(ok) {
      toast(ok ? doneMessage : failMessage);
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
    renderTrips();
    renderPresets();
    renderMembers();
    renderParticipants();
    renderCurrencyOptions();
    renderCategoryOptions();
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
    pullTrip();
    normalizeTripUI();

    setupTabs();
    setupToast();
    setupShareMode();
    setupTrips();
    setupPresets();
    setupMembers();
    setupExpenses();
    setupBackup();
    setupRates();
    setupCourse();
    setupDuty();
    setupChecks();
    setupNetwork();
    setupServiceWorker();

    renderAll();
    resetExpenseForm();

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
