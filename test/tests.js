/* 트립킷 테스트 — 계산 로직(calc.js) 검증
   Node: node test/run.js
   브라우저: test/test.html */
(function (root) {
  "use strict";

  function fail(message) {
    throw new Error(message);
  }

  function eq(actual, expected, label) {
    if (actual !== expected) {
      fail((label || "값") + " 기대 " + JSON.stringify(expected) + " · 실제 " + JSON.stringify(actual));
    }
  }

  function near(actual, expected, tolerance, label) {
    if (Math.abs(actual - expected) > tolerance) {
      fail((label || "값") + " 기대 " + expected + "±" + tolerance + " · 실제 " + actual);
    }
  }

  function ok(value, label) {
    if (!value) fail((label || "조건") + "이 참이 아니에요");
  }

  function sum(list, pick) {
    return list.reduce(function (total, item) {
      return total + pick(item);
    }, 0);
  }

  var tests = [
    {
      name: "엔화를 원화로 환산한다",
      run: function (calc) {
        eq(calc.toKrw(4500, "JPY", { JPY: 9.2 }), 41400, "4500엔");
        eq(calc.toKrw(1000, "JPY", calc.DEFAULT_RATES), 9200, "1000엔");
      }
    },
    {
      name: "달러·원화 환산과 잘못된 입력 방어",
      run: function (calc) {
        eq(calc.toKrw(100, "USD", { USD: 1380 }), 138000, "100달러");
        eq(calc.toKrw(5000, "KRW"), 5000, "5000원");
        eq(calc.toKrw("abc"), 0, "문자");
        eq(calc.toKrw(-5000), 0, "음수");
        eq(calc.toKrw("1,200", "KRW"), 1200, "쉼표 포함");
      }
    },
    {
      name: "환율은 이상한 값이면 기본값으로 돌아간다",
      run: function (calc) {
        var rates = calc.sanitizeRates({ KRW: 500, JPY: 0, USD: -3 });
        eq(rates.KRW, 1, "KRW");
        eq(rates.JPY, calc.DEFAULT_RATES.JPY, "JPY");
        eq(rates.USD, calc.DEFAULT_RATES.USD, "USD");
        eq(calc.sanitizeRates(null).USD, calc.DEFAULT_RATES.USD, "null 입력");
      }
    },
    {
      name: "3명 중 한 명이 결제하면 두 건이 나간다",
      run: function (calc) {
        var s = calc.buildSettlement(
          ["가", "나", "다"],
          [{ id: "a", title: "숙소", amount: 60000, currency: "KRW", payer: "가" }],
          calc.DEFAULT_RATES
        );
        eq(s.total, 60000, "총액");
        eq(s.perPerson, 20000, "1인당");
        eq(s.transfers.length, 2, "송금 건수");
        s.transfers.forEach(function (t) {
          eq(t.to, "가", "받는 사람");
          eq(t.amount, 20000, "송금액");
        });
      }
    },
    {
      name: "장부가 맞는다 (나간 돈 = 받은 돈)",
      run: function (calc) {
        var members = ["나", "지훈", "서연", "민수"];
        var expenses = [
          { id: "1", title: "숙소", amount: 240000, currency: "KRW", payer: "나" },
          { id: "2", title: "라멘", amount: 5400, currency: "JPY", payer: "지훈" },
          { id: "3", title: "택시", amount: 32, currency: "USD", payer: "서연" },
          { id: "4", title: "커피", amount: 12000, currency: "KRW", payer: "나" }
        ];
        var s = calc.buildSettlement(members, expenses, calc.DEFAULT_RATES);

        eq(s.total, 240000 + 49680 + 44160 + 12000, "총액");
        var out = sum(s.transfers, function (t) {
          return t.amount;
        });
        var owed = sum(s.balances, function (b) {
          return b.balance < 0 ? -Math.round(b.balance) : 0;
        });
        near(out, owed, 2, "송금 합계와 빚 합계");

        var net = {};
        members.forEach(function (m) {
          net[m] = 0;
        });
        s.transfers.forEach(function (t) {
          net[t.from] -= t.amount;
          net[t.to] += t.amount;
        });
        s.balances.forEach(function (b) {
          near(net[b.name], b.balance, 1, b.name + " 받은 돈과 차액");
        });
      }
    },
    {
      name: "4명 불균등 결제도 정확히 나눈다",
      run: function (calc) {
        var s = calc.buildSettlement(
          ["A", "B", "C", "D"],
          [
            { id: "1", title: "1", amount: 10000, currency: "KRW", payer: "A" },
            { id: "2", title: "2", amount: 20000, currency: "KRW", payer: "B" }
          ],
          calc.DEFAULT_RATES
        );
        eq(s.total, 30000, "총액");
        eq(s.perPerson, 7500, "1인당");
        var out = sum(s.transfers, function (t) {
          return t.amount;
        });
        eq(out, 15000, "빚 총액");
        eq(s.balances.filter(function (b) {
          return b.name === "A";
        })[0].balance, 2500, "A 잔액");
      }
    },
    {
      name: "결제자가 멤버에 없으면 정산에서 빼고 알린다",
      run: function (calc) {
        var s = calc.buildSettlement(
          ["나", "지훈"],
          [{ id: "1", title: "기념품", amount: 20000, currency: "KRW", payer: "모르는 사람" }],
          calc.DEFAULT_RATES
        );
        eq(s.total, 0, "총액");
        eq(s.count, 0, "포함된 지출");
        eq(s.orphan.count, 1, "빠진 지출 수");
        eq(s.orphan.total, 20000, "빠진 금액");
        eq(s.transfers.length, 0, "송금");
      }
    },
    {
      name: "지출이 없거나 혼자면 송금이 없다",
      run: function (calc) {
        var empty = calc.buildSettlement(["나", "지훈"], [], calc.DEFAULT_RATES);
        eq(empty.total, 0, "빈 총액");
        eq(empty.transfers.length, 0, "빈 송금");

        var alone = calc.buildSettlement(
          ["나"],
          [{ id: "1", title: "커피", amount: 5000, currency: "KRW", payer: "나" }],
          calc.DEFAULT_RATES
        );
        eq(alone.total, 5000, "혼자 총액");
        eq(alone.transfers.length, 0, "혼자 송금");
      }
    },
    {
      name: "멤버 이름은 비우거나 중복되면 정리된다",
      run: function (calc) {
        var names = calc.normalizeMembers(["  나  ", "나", "", "지훈", null, "지훈"]);
        eq(names.length, 2, "인원");
        eq(names[0], "나", "첫 이름");
        eq(names[1], "지훈", "둘째 이름");
        eq(calc.normalizeMembers(null).length, 0, "null");
      }
    },
    {
      name: "금액 표시는 통화에 맞게 나온다",
      run: function (calc) {
        eq(calc.formatMoney(4500, "JPY"), "4,500엔", "엔");
        eq(calc.formatMoney(120, "USD"), "$120", "달러");
        eq(calc.formatMoney(12000, "KRW"), "12,000원", "원");
        eq(calc.formatWon(41400), "41,400원", "formatWon");
        eq(calc.formatMoney(800.5, "USD"), "$800.5", "소수 달러");
      }
    },

    /* ---- P1 회귀 테스트 (2026-12-12 100회 점검 F1~F5) ---- */
    {
      name: "[F5] 1e5 같은 지수 표기를 숫자로 오해하지 않는다",
      run: function (calc) {
        eq(calc.toNumber("1e5"), 0, "1e5");
        eq(calc.toNumber("1E5"), 0, "1E5");
        eq(calc.toNumber("5e"), 0, "5e");
        eq(calc.toNumber("12abc"), 0, "12abc");
        eq(calc.toNumber("1.2.3"), 0, "점 두 개");
        eq(calc.toNumber("1,200"), 1200, "쉼표");
        eq(calc.toNumber("₩12,000"), 12000, "원 기호");
        eq(calc.toNumber("4500엔"), 4500, "엔 단위");
        eq(calc.toNumber("$50"), 50, "달러 기호");
        eq(calc.toNumber("0.5"), 0.5, "소수");
        eq(calc.toNumber(""), 0, "빈 값");
        eq(calc.toNumber("  "), 0, "공백");
        eq(calc.isPlainNumber("1e5"), false, "isPlainNumber 1e5");
        eq(calc.isPlainNumber("12000"), true, "isPlainNumber 12000");
        eq(calc.isPlainNumber("1,200"), true, "isPlainNumber 쉼표");

        var s = calc.buildSettlement(
          ["나", "지훈"],
          [{ id: "1", title: "커피", amount: "1e5", currency: "KRW", payer: "나" }],
          calc.DEFAULT_RATES
        );
        eq(s.total, 0, "지수 표기 지출은 정산에 들어가지 않는다");
        eq(s.count, 0, "포함된 지출");
      }
    },
    {
      name: "[F4] 면세 800.5달러는 0.5달러 초과로 정확히 표시한다",
      run: function (calc) {
        var s = calc.dutyStatus(800.5, 800);
        eq(s.spent, 800.5, "구매 금액");
        eq(s.over, 0.5, "초과 금액");
        eq(s.remaining, 0, "남은 한도");
        eq(calc.formatMoney(s.over, "USD"), "$0.5", "초과 표시");
        eq(calc.formatMoney(s.spent, "USD"), "$800.5", "구매 표시");

        var just = calc.dutyStatus(800.01, 800);
        eq(calc.formatMoney(just.over, "USD"), "$0.01", "1센트 초과");

        var under = calc.dutyStatus(799.95, 800);
        eq(calc.formatMoney(under.remaining, "USD"), "$0.05", "남은 5센트");
        eq(under.over, 0, "초과 없음");

        eq(calc.formatMoney(calc.dutyStatus(920, 800).over, "USD"), "$120", "정수 초과는 그대로");
      }
    },
    {
      name: "[F3] 환율 빈 칸·0은 기본 환율로 계산하고 그 값을 함께 알린다",
      run: function (calc) {
        var empty = calc.ratesFromInputs("", "");
        eq(empty.rates.JPY, calc.DEFAULT_RATES.JPY, "빈 값 JPY");
        eq(empty.rates.USD, calc.DEFAULT_RATES.USD, "빈 값 USD");
        eq(empty.fallback.jpy, true, "JPY 기본값 사용");
        eq(empty.fallback.usd, true, "USD 기본값 사용");
        eq(empty.shown.jpy, 920, "칸에 되돌릴 ¥100 값");
        eq(empty.shown.usd, 1380, "칸에 되돌릴 $1 값");
        eq(calc.toKrw(1000, "JPY", empty.rates), 9200, "계산도 920원 기준");

        var zero = calc.ratesFromInputs("0", "0");
        eq(zero.fallback.jpy, true, "0도 기본값");
        eq(zero.rates.JPY, calc.DEFAULT_RATES.JPY, "0 JPY 계산");
        eq(zero.rates.USD, calc.DEFAULT_RATES.USD, "0 USD 계산");

        var text = calc.ratesFromInputs("abc", "1e5");
        eq(text.fallback.jpy, true, "문자 JPY");
        eq(text.fallback.usd, true, "지수 USD");

        var custom = calc.ratesFromInputs("1000", "1400");
        eq(custom.fallback.jpy, false, "직접 입력");
        eq(custom.rates.JPY, 10, "¥100=1000원");
        eq(custom.rates.USD, 1400, "$1=1400원");
        eq(custom.shown.jpy, 1000, "칸 값 유지");
        eq(custom.shown.usd, 1400, "칸 값 유지(달러)");
      }
    },
    {
      name: "[F1] 배너는 오프라인일 때만 보여 줄 상태가 된다",
      run: function (calc) {
        eq(calc.shouldShowOfflineBanner(false), true, "오프라인");
        eq(calc.shouldShowOfflineBanner(true), false, "온라인");
      }
    },
    {
      name: "공유 문구에 송금과 지출이 담긴다",
      run: function (calc) {
        var s = calc.buildSettlement(
          ["나", "지훈"],
          [{ id: "1", title: "택시", amount: 30000, currency: "KRW", payer: "나" }],
          calc.DEFAULT_RATES
        );
        var text = calc.buildShareText(s, { dateLabel: "2026.12.10" });
        ok(text.indexOf("트립킷 정산") !== -1, "제목");
        ok(text.indexOf("지훈 → 나") !== -1, "송금 줄");
        ok(text.indexOf("15,000원") !== -1, "송금액");
        ok(text.indexOf("택시") !== -1, "지출 항목");
        ok(text.indexOf("환율") !== -1, "환율");
      }
    },
    {
      name: "면세 한도 계산",
      run: function (calc) {
        var under = calc.dutyStatus(420, 800);
        eq(under.remaining, 380, "남은 한도");
        eq(under.over, 0, "초과 없음");
        eq(under.level, "ok", "상태");

        var exact = calc.dutyStatus(800, 800);
        eq(exact.remaining, 0, "딱 한도");
        eq(exact.level, "warn", "경고 단계");

        var over = calc.dutyStatus(920, 800);
        eq(over.over, 120, "초과 금액");
        eq(over.level, "over", "초과 상태");

        var weird = calc.dutyStatus("abc", 800);
        eq(weird.spent, 0, "문자 입력");
      }
    },
    {
      name: "통화가 섞여도 총액이 맞는다",
      run: function (calc) {
        var s = calc.buildSettlement(
          ["나", "지훈"],
          [
            { id: "1", title: "우동", amount: 1000, currency: "JPY", payer: "나" },
            { id: "2", title: "기념품", amount: 10, currency: "USD", payer: "지훈" },
            { id: "3", title: "커피", amount: 5000, currency: "KRW", payer: "나" }
          ],
          calc.DEFAULT_RATES
        );
        eq(s.total, 9200 + 13800 + 5000, "총액");
        eq(s.perPerson, Math.round((9200 + 13800 + 5000) / 2), "1인당");
      }
    },
    {
      name: "지출 값은 정리된다 (0원·빈 이름 제외)",
      run: function (calc) {
        var list = calc.normalizeExpenses([
          { id: "1", title: "  ", amount: 5000, currency: "KRW", payer: "나" },
          { id: "2", title: "커피", amount: 0, currency: "KRW", payer: "나" },
          { id: "3", title: "우동", amount: "1200", currency: "JPY", payer: "나" },
          null
        ]);
        eq(list.length, 1, "남은 지출");
        eq(list[0].amount, 1200, "금액");
        eq(list[0].currency, "JPY", "통화");
      }
    }
  ];

  if (typeof module === "object" && module.exports) {
    module.exports = tests;
  } else {
    root.TRIPKIT_TESTS = tests;
  }
})(typeof self !== "undefined" ? self : this);
