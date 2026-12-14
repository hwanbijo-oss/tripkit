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
      partial: partial,
      balances: balances,
      transfers: transfers,
      orphan: { count: orphanCount, total: orphanTotal }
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

    lines.push(
      "총 " + formatWon(s.total) + " · " + s.members.length + "명 · 1인 " + moneyRange(s.perPerson, s.perPersonMax) +
        (s.partial ? " (일부만 나눈 지출 포함)" : "")
    );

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
      lines.push(
        "총 " + formatWon(s.total) + " · " + s.members.length + "명 · 1인 " +
          moneyRange(s.perPerson, s.perPersonMax) + (s.partial ? " (일부만 나눈 지출 포함)" : "")
      );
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
        ? s.members.length + "명 · 1인 " + moneyRange(s.perPerson, s.perPersonMax) +
          (s.partial ? " (일부만 나눈 지출 포함)" : "")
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
    rows.push(csvRow(["1인당(원)", csvNumber(s.perPerson) + (s.partial ? " (일부만 나눈 지출 포함)" : "")]));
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
      course: {
        city: typeof course.city === "string" ? course.city : "",
        style: typeof course.style === "string" ? course.style : ""
      },
      stops: normalizeFlagMap(legacy.stops),
      checks: normalizeFlagMap(legacy.checks),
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
    normalizeFlagMap: normalizeFlagMap,
    normalizeSettled: normalizeSettled,
    makeTrip: makeTrip,
    normalizeTrip: normalizeTrip,
    migrateLegacy: migrateLegacy,
    normalizeStore: normalizeStore,
    findTrip: findTrip
  };
});
