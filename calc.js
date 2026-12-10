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

  var DEFAULT_RATES = { KRW: 1, JPY: 9.2, USD: 1380 };
  var CURRENCY_ORDER = ["KRW", "JPY", "USD"];
  var CURRENCY_SYMBOL = { KRW: "원", JPY: "엔", USD: "$" };
  var DUTY_LIMIT_USD = 800;

  function toNumber(value) {
    if (typeof value === "number") {
      return isFinite(value) ? value : 0;
    }
    if (typeof value === "string") {
      var cleaned = value.replace(/,/g, "").replace(/[^0-9.\-]/g, "");
      var parsed = parseFloat(cleaned);
      return isFinite(parsed) ? parsed : 0;
    }
    return 0;
  }

  function isCurrency(code) {
    return CURRENCY_ORDER.indexOf(code) !== -1;
  }

  function clampRate(value, fallback) {
    var n = toNumber(value);
    if (!isFinite(n) || n <= 0 || n > 1000000) return fallback;
    return n;
  }

  /** 환율 객체를 안전한 값으로 정리한다. KRW는 항상 1. */
  function sanitizeRates(input) {
    var src = input && typeof input === "object" ? input : {};
    return {
      KRW: 1,
      JPY: clampRate(src.JPY, DEFAULT_RATES.JPY),
      USD: clampRate(src.USD, DEFAULT_RATES.USD)
    };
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
    if (code === "USD") return "$" + formatInt(value, 2).replace(/\.00$/, "");
    return formatInt(value) + CURRENCY_SYMBOL[code];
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
          payer: typeof item.payer === "string" ? item.payer.trim() : ""
        };
      })
      .filter(function (e) {
        return e.title.length > 0 && e.amount > 0;
      });
  }

  /**
   * 1/N 정산을 계산한다.
   * - 멤버 목록에 없는 사람이 결제한 지출은 정산에서 빼고 orphan으로 알린다.
   * - 송금 내역은 원 단위 정수이며, 각자의 차액과 정확히 일치한다.
   */
  function buildSettlement(members, expenses, rates) {
    var names = normalizeMembers(members);
    var list = normalizeExpenses(expenses);
    var safeRates = sanitizeRates(rates);
    var paidMap = Object.create(null);
    names.forEach(function (n) {
      paidMap[n] = 0;
    });

    var counted = [];
    var total = 0;
    var orphanCount = 0;
    var orphanTotal = 0;

    list.forEach(function (e) {
      var krw = toKrw(e.amount, e.currency, safeRates);
      if (!(e.payer in paidMap)) {
        orphanCount += 1;
        orphanTotal += krw;
        return;
      }
      paidMap[e.payer] += krw;
      total += krw;
      counted.push({
        id: e.id,
        title: e.title,
        amount: e.amount,
        currency: e.currency,
        payer: e.payer,
        krw: krw
      });
    });

    var count = counted.length;
    var perPerson = names.length ? total / names.length : 0;
    var balances = names.map(function (name) {
      return {
        name: name,
        paid: paidMap[name],
        share: perPerson,
        balance: paidMap[name] - perPerson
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
        transfers.push({ from: debtor.name, to: creditor.name, amount: amount });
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
      perPerson: Math.round(perPerson),
      balances: balances,
      transfers: transfers,
      orphan: { count: orphanCount, total: orphanTotal }
    };
  }

  function rateLine(rates) {
    var safe = sanitizeRates(rates);
    return "환율 ¥100=" + formatInt(safe.JPY * 100) + "원 · $1=" + formatInt(safe.USD) + "원";
  }

  /** 단톡방에 붙여넣을 정산 공유 문구. */
  function buildShareText(settlement, options) {
    var s = settlement || buildSettlement([], [], DEFAULT_RATES);
    var opts = options && typeof options === "object" ? options : {};
    var dateLabel = typeof opts.dateLabel === "string" ? opts.dateLabel : "";
    var lines = [];

    lines.push("🧳 트립킷 정산" + (dateLabel ? " · " + dateLabel : ""));
    if (s.count) {
      lines.push(
        "총 " + formatWon(s.total) + " · " + s.members.length + "명 · 1인 " + formatWon(s.perPerson)
      );
    } else {
      lines.push("아직 적은 지출이 없어요.");
    }
    lines.push(rateLine(s.rates));
    lines.push("");

    if (s.transfers && s.transfers.length) {
      lines.push("💸 보낼 돈");
      s.transfers.forEach(function (t) {
        lines.push("· " + t.from + " → " + t.to + " " + formatWon(t.amount));
      });
    } else {
      lines.push("💸 보낼 돈 없음");
    }

    if (s.expenses && s.expenses.length) {
      lines.push("");
      lines.push("🧾 지출 내역");
      s.expenses.forEach(function (e) {
        lines.push("· " + e.title + " " + formatMoney(e.amount, e.currency) + " (" + e.payer + " 결제)");
      });
    }

    if (s.orphan && s.orphan.count) {
      lines.push("");
      lines.push("※ 결제자가 멤버에 없는 지출 " + s.orphan.count + "건은 빠져 있어요.");
    }

    return lines.join("\n");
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

  return {
    DEFAULT_RATES: DEFAULT_RATES,
    CURRENCY_ORDER: CURRENCY_ORDER,
    DUTY_LIMIT_USD: DUTY_LIMIT_USD,
    toNumber: toNumber,
    isCurrency: isCurrency,
    sanitizeRates: sanitizeRates,
    rateOf: rateOf,
    toKrw: toKrw,
    formatInt: formatInt,
    formatWon: formatWon,
    formatMoney: formatMoney,
    normalizeMembers: normalizeMembers,
    normalizeExpenses: normalizeExpenses,
    buildSettlement: buildSettlement,
    buildShareText: buildShareText,
    rateLine: rateLine,
    dutyStatus: dutyStatus
  };
});
