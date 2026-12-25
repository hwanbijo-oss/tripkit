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

  function summedByCategory(rows) {
    return sum(rows, function (row) {
      return row.total;
    });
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
        ok(text.indexOf("환율") === -1, "원화만 쓴 장부에는 환율 줄 없음");
      }
    },
    {
      name: "[환율줄] 원화(₩) 지출만 있으면 공유 문구·이미지·CSV에 빈 환율 줄이 없다",
      run: function (calc) {
        var s = calc.buildSettlement(
          ["나", "지훈", "민지"],
          [
            { id: "1", title: "숙소", amount: 300000, currency: "KRW", payer: "나", date: "2026-12-13", category: "stay" },
            { id: "2", title: "택시", amount: 24000, currency: "KRW", payer: "지훈", date: "2026-12-13", category: "transport" }
          ],
          calc.DEFAULT_RATES
        );
        var text = calc.buildShareText(s, { tripName: "부산 2박", dateLabel: "2026.12.13" });
        eq(/^환율/m.test(text), false, "공유 문구에 환율 줄 없음");
        eq(/\n환율\s*(\n|$)/.test(text), false, "빈 환율 줄 없음");
        eq(text.split("\n").some(function (line) {
          return line.replace(/\s/g, "") === "환율";
        }), false, "공백만 남은 환율 줄 없음");
        ok(text.indexOf("1인 ") !== -1, "1인 정산 줄은 그대로");
        ok(text.indexOf("환율") === -1, "환율 글자 자체가 없음");

        var model = calc.buildSettlementImage(s, { tripName: "부산 2박" });
        eq(model.rateText, "", "정산표 이미지에 환율 줄 없음");

        var csv = calc.buildCsv(s, { tripName: "부산 2박", dateLabel: "2026.12.13", settled: {} });
        ok(csv.indexOf("환율,원화 장부") !== -1, "CSV는 원화 장부로 표기");
        eq(/(^|\r\n)환율,\s*(\r\n|$)/.test(csv), false, "CSV에 빈 환율 값 없음");
      }
    },
    {
      name: "[환율줄] 외화 지출이 있으면 환율 줄이 그대로 나온다",
      run: function (calc) {
        var jpy = calc.buildSettlement(
          ["나", "지훈"],
          [
            { id: "1", title: "라멘", amount: 1800, currency: "JPY", payer: "나" },
            { id: "2", title: "택시", amount: 20000, currency: "KRW", payer: "지훈" }
          ],
          calc.DEFAULT_RATES
        );
        var jpyText = calc.buildShareText(jpy, { dateLabel: "2026.12.13" });
        ok(jpyText.indexOf("환율 ") !== -1, "환율 줄 있음(엔)");
        ok(jpyText.indexOf("¥100=920원") !== -1, "엔 환율 표시");
        eq(jpyText.indexOf("$1="), -1, "안 쓴 달러는 넣지 않음");
        ok(calc.buildSettlementImage(jpy, {}).rateText.indexOf("¥100") !== -1, "이미지 환율 줄(엔)");

        var usd = calc.buildSettlement(
          ["나", "지훈"],
          [{ id: "1", title: "커피", amount: 12, currency: "USD", payer: "나" }],
          calc.DEFAULT_RATES
        );
        var usdText = calc.buildShareText(usd, {});
        ok(usdText.indexOf("$1=1,380원") !== -1, "달러 환율 표시");

        var mixedRates = calc.sanitizeRates({ JPY: 9.5, USD: 1320 });
        var mixed = calc.buildSettlement(
          ["나", "지훈"],
          [
            { id: "1", title: "라멘", amount: 1000, currency: "JPY", payer: "나" },
            { id: "2", title: "커피", amount: 5, currency: "USD", payer: "나" }
          ],
          mixedRates
        );
        var mixedText = calc.buildShareText(mixed, {});
        ok(mixedText.indexOf("¥100=950원") !== -1, "엔 환율(직접 입력)");
        ok(mixedText.indexOf("$1=1,320원") !== -1, "달러 환율(직접 입력)");
        eq(calc.rateLine(mixedRates, ["KRW"]), "", "원화만 넘기면 빈 줄 대신 빈 문자열");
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
    },

    /* ================= v3 추가 기능 (2026-12-13) ================= */

    /* ---- 1. 여행별 장부 분리 ---- */
    {
      name: "[여행] 예전 단일 장부가 여행 하나로 옮겨진다 (마이그레이션)",
      run: function (calc) {
        var store = calc.migrateLegacy(
          {
            members: ["나", "지훈"],
            expenses: [{ id: "1", title: "숙소", amount: 100000, currency: "KRW", payer: "나" }],
            rates: { JPY: 10 },
            course: { city: "osaka", style: "night" },
            stops: { "osaka|night|0": true },
            checks: { passport: true },
            duty: 350
          },
          { name: "오사카", now: 1765000000000 }
        );
        eq(store.trips.length, 1, "여행 수");
        eq(store.activeId, store.trips[0].id, "활성 여행");
        var trip = store.trips[0];
        eq(trip.name, "오사카", "여행 이름");
        eq(trip.members.length, 2, "멤버");
        eq(trip.expenses.length, 1, "지출");
        eq(trip.expenses[0].title, "숙소", "지출 제목");
        eq(trip.rates.JPY, 10, "직접 넣은 환율 유지");
        eq(trip.rates.EUR, calc.DEFAULT_RATES.EUR, "빠진 통화는 기본값");
        eq(trip.course.city, "osaka", "코스 도시");
        eq(trip.course.style, "night", "코스 스타일");
        eq(trip.stops["osaka|night|0"], true, "코스 체크");
        eq(trip.checks.passport, true, "체크리스트");
        eq(trip.duty, 350, "면세 구매액");
        eq(trip.dutyLimit, 800, "면세 한도");
        var s = calc.buildSettlement(trip.members, trip.expenses, trip.rates);
        eq(s.total, 100000, "옮긴 지출이 정산에 들어간다");
      }
    },
    {
      name: "[여행] 처음 설치하면 기본 여행 하나만 생긴다",
      run: function (calc) {
        var store = calc.migrateLegacy(null, { now: 1765000000000 });
        eq(store.trips.length, 1, "여행 수");
        eq(store.trips[0].expenses.length, 0, "지출 없음");
        eq(store.trips[0].members.length, 3, "기본 멤버 3명");
        eq(store.trips[0].name, "내 여행", "기본 이름");
        eq(calc.normalizeStore(null), null, "빈 저장소");
        eq(calc.normalizeStore({ trips: [] }), null, "여행 없는 저장소");
        eq(calc.normalizeStore({ trips: "x" }), null, "잘못된 저장소");
      }
    },
    {
      name: "[여행] 저장소를 읽을 때 활성 여행·중복 id를 정리한다",
      run: function (calc) {
        var store = calc.normalizeStore({
          activeId: "nope",
          trips: [
            { id: "a", name: "도쿄", expenses: [{ title: "라멘", amount: 1000, currency: "JPY", payer: "나" }] },
            { id: "b", name: "오사카" },
            { id: "b", name: "중복" }
          ]
        });
        eq(store.trips.length, 3, "여행 수");
        eq(store.activeId, "a", "없는 활성 id는 첫 여행으로");
        eq(store.trips[0].expenses.length, 1, "지출 유지");
        ok(store.trips[1].id !== store.trips[2].id, "중복 id를 분리");
      }
    },
    {
      name: "[여행] 여행마다 지출·멤버가 따로 쌓인다",
      run: function (calc) {
        var tokyo = calc.makeTrip({
          id: "t1",
          name: "도쿄",
          now: 1000,
          legacy: {
            members: ["나", "지훈"],
            expenses: [{ id: "e1", title: "스시", amount: 5000, currency: "JPY", payer: "나" }]
          }
        });
        var osaka = calc.makeTrip({
          id: "t2",
          name: "오사카",
          now: 2000,
          legacy: {
            members: ["나", "서연"],
            expenses: [{ id: "e2", title: "숙소", amount: 100000, currency: "KRW", payer: "서연" }]
          }
        });
        eq(calc.buildSettlement(tokyo.members, tokyo.expenses, tokyo.rates).total, 46000, "도쿄 총액");
        eq(calc.buildSettlement(osaka.members, osaka.expenses, osaka.rates).total, 100000, "오사카 총액");
        eq(tokyo.members[1], "지훈", "도쿄 멤버");
        eq(osaka.members[1], "서연", "오사카 멤버");
        var store = { version: 2, activeId: "t1", trips: [tokyo, osaka] };
        eq(calc.findTrip(store, "t2").name, "오사카", "findTrip");
        eq(calc.findTrip(store, "없음"), null, "없는 여행");
      }
    },

    /* ---- 2. 지출 날짜·카테고리·참여자 ---- */
    {
      name: "[지출] 날짜·카테고리를 읽고 잘못된 값은 안전하게 바꾼다",
      run: function (calc) {
        var list = calc.normalizeExpenses([
          { id: "1", title: "라멘", amount: 1200, currency: "JPY", payer: "나", date: "2026-12-13", category: "food", participants: ["나", "지훈"] },
          { id: "2", title: "택시", amount: 30000, currency: "KRW", payer: "나", date: "2026-13-40", category: "space" },
          { id: "3", title: "기념품", amount: 10000, currency: "KRW", payer: "나", date: "2026-02-31" },
          { id: "4", title: "커피", amount: 5000, currency: "KRW", payer: "나", category: "transport" }
        ]);
        eq(list[0].date, "2026-12-13", "날짜");
        eq(list[0].category, "food", "분류");
        eq(list[0].participants.length, 2, "참여자");
        eq(list[1].date, "", "13월 40일은 버린다");
        eq(list[1].category, "etc", "모르는 분류는 기타");
        eq(list[2].date, "", "2월 31일은 버린다");
        eq(list[3].date, "", "날짜 없음");
        eq(list[3].category, "transport", "분류 유지");
        eq(calc.normalizeDate("2026-1-5"), "", "두 자리 아님");
        eq(calc.shortDate("2026-12-03"), "12.3", "짧은 날짜");
      }
    },
    {
      name: "[지출] 참여자끼리만 1/N로 나눈다",
      run: function (calc) {
        var s = calc.buildSettlement(
          ["나", "지훈", "서연"],
          [
            { id: "1", title: "라멘", amount: 30000, currency: "KRW", payer: "나", participants: ["나", "지훈"] },
            { id: "2", title: "숙소", amount: 90000, currency: "KRW", payer: "나", participants: ["나", "지훈", "서연"] }
          ],
          calc.DEFAULT_RATES
        );
        eq(s.total, 120000, "총액");
        eq(s.partial, true, "일부만 나눈 지출");
        eq(s.expenses[0].participants.length, 2, "라멘 참여자");
        var share = {};
        s.balances.forEach(function (b) {
          share[b.name] = Math.round(b.share);
        });
        eq(share["나"], 45000, "나 부담");
        eq(share["지훈"], 45000, "지훈 부담");
        eq(share["서연"], 30000, "서연 부담");
        var bal = {};
        s.balances.forEach(function (b) {
          bal[b.name] = Math.round(b.balance);
        });
        eq(bal["나"], 75000, "나 받을 돈");
        eq(bal["지훈"], -45000, "지훈 보낼 돈");
        eq(bal["서연"], -30000, "서연 보낼 돈");
        var out = 0;
        s.transfers.forEach(function (t) {
          out += t.amount;
          eq(t.to, "나", "받는 사람");
        });
        eq(out, 75000, "송금 합계");
      }
    },
    {
      name: "[지출] 참여자가 없거나 모르는 이름이면 전원이 나누고, 혼자면 혼자 낸다",
      run: function (calc) {
        var all = calc.buildSettlement(
          ["나", "지훈"],
          [{ id: "1", title: "커피", amount: 10000, currency: "KRW", payer: "나" }],
          calc.DEFAULT_RATES
        );
        eq(all.expenses[0].participants.length, 2, "참여자 없으면 전원");
        eq(all.partial, false, "전원이 나눴다");

        var outsider = calc.buildSettlement(
          ["나", "지훈"],
          [{ id: "1", title: "기념품", amount: 10000, currency: "KRW", payer: "나", participants: ["나", "모르는 사람"] }],
          calc.DEFAULT_RATES
        );
        eq(outsider.expenses[0].participants.length, 1, "멤버 아닌 참여자는 뺀다");
        eq(outsider.expenses[0].participants[0], "나", "남은 참여자");
        eq(outsider.partial, true, "일부만 나눈 지출");
        eq(outsider.balances[1].balance, 0, "빠진 사람은 부담 없음");

        var alone = calc.buildSettlement(
          ["나", "지훈"],
          [{ id: "1", title: "내 커피", amount: 5000, currency: "KRW", payer: "나", participants: ["나"] }],
          calc.DEFAULT_RATES
        );
        eq(alone.transfers.length, 0, "혼자 낸 지출은 송금 없음");
        eq(alone.balances[0].balance, 0, "나 차액 0");
        eq(alone.balances[1].balance, 0, "지훈 차액 0");
      }
    },

    /* ---- 4. 통화 추가 + 환율 자동 조회 ---- */
    {
      name: "[통화] 대만·유럽·태국·베트남 통화가 추가되고 금액 표기가 맞다",
      run: function (calc) {
        eq(calc.CURRENCY_ORDER.length, 7, "통화 수");
        ["TWD", "EUR", "THB", "VND"].forEach(function (code) {
          eq(calc.isCurrency(code), true, code + " 추가");
        });
        eq(calc.formatMoney(1200, "TWD"), "NT$1,200", "대만");
        eq(calc.formatMoney(35.5, "THB"), "฿35.5", "태국");
        eq(calc.formatMoney(50000, "VND"), "50,000동", "베트남");
        eq(calc.formatMoney(12.5, "EUR"), "€12.5", "유로");
        eq(calc.toKrw(1000, "TWD", calc.DEFAULT_RATES), 43000, "대만 환산");
        eq(calc.toKrw(100, "EUR", calc.DEFAULT_RATES), 149000, "유로 환산");
        eq(calc.toKrw(1000, "THB", calc.DEFAULT_RATES), 39000, "바트 환산");
        eq(calc.toKrw(100000, "VND", calc.DEFAULT_RATES), 5500, "동 환산");
        eq(calc.rateLabel("JPY"), "¥100", "엔 라벨");
        eq(calc.rateLabel("TWD"), "NT$1", "대만 라벨");
        eq(calc.rateLabel("VND"), "100동", "동 라벨");
        var s = calc.buildSettlement(
          ["나", "지훈"],
          [
            { id: "1", title: "야시장", amount: 300, currency: "TWD", payer: "나" },
            { id: "2", title: "버스", amount: 100000, currency: "VND", payer: "지훈" }
          ],
          calc.DEFAULT_RATES
        );
        eq(s.total, 12900 + 5500, "새 통화 합계");
      }
    },
    {
      name: "[통화] 환율 칸(여러 통화)과 기본값 대체",
      run: function (calc) {
        var result = calc.ratesFromFields({ JPY: "1000", USD: "1400", TWD: "50", EUR: "1500", THB: "", VND: "6" });
        eq(result.rates.JPY, 10, "¥100=1000원");
        eq(result.rates.USD, 1400, "$1=1400원");
        eq(result.rates.TWD, 50, "NT$1=50원");
        eq(result.rates.EUR, 1500, "€1=1500원");
        eq(result.rates.THB, calc.DEFAULT_RATES.THB, "빈 칸은 기본값");
        eq(result.fallback.THB, true, "기본값 사용 표시");
        eq(result.rates.VND, 0.06, "100동=6원");
        eq(result.shown.VND, 6, "칸에 되돌릴 값");
        eq(result.shown.JPY, 1000, "엔 칸 값");

        var empty = calc.ratesFromFields({});
        eq(empty.fallback.JPY, true, "빈 값");
        eq(empty.shown.JPY, 920, "기본 ¥100");
        var rates = calc.sanitizeRates({ JPY: 0, TWD: -3 });
        eq(rates.JPY, calc.DEFAULT_RATES.JPY, "0은 기본값");
        eq(rates.TWD, calc.DEFAULT_RATES.TWD, "음수는 기본값");
        eq(rates.VND, calc.DEFAULT_RATES.VND, "빠진 통화");
      }
    },
    {
      name: "[통화] 공개 환율 API 응답을 읽고, 실패하면 실패로 알린다",
      run: function (calc) {
        var payload = {
          result: "success",
          base_code: "KRW",
          time_last_update_utc: "Sun, 13 Dec 2026 00:02:32 +0000",
          rates: {
            KRW: 1,
            USD: 0.000755,
            JPY: 0.121671,
            TWD: 0.024953,
            EUR: 0.000698,
            THB: 0.025618,
            VND: 19.660149
          }
        };
        var good = calc.ratesFromApi(payload);
        eq(good.ok, true, "성공");
        near(good.rates.USD, 1324.5, 1, "달러");
        near(good.rates.JPY, 8.22, 0.02, "엔");
        near(good.rates.TWD, 40.08, 0.05, "대만");
        near(good.rates.VND, 0.0509, 0.001, "동");
        ok(good.updatedAt.indexOf("2026") !== -1, "갱신 시각");

        eq(calc.ratesFromApi(null).ok, false, "빈 응답");
        eq(calc.ratesFromApi({ result: "error" }).ok, false, "오류 응답");
        eq(calc.ratesFromApi({ base_code: "USD", rates: { USD: 1, JPY: 150 } }).ok, false, "기준 통화가 다르면 실패");
        eq(calc.ratesFromApi({ base_code: "KRW", rates: { USD: 0.0007 } }).ok, false, "통화가 하나뿐이면 실패");
        eq(calc.ratesFromApi({ base_code: "KRW", rates: "x" }).ok, false, "rates 모양 오류");

        var partial = calc.ratesFromApi({ base_code: "KRW", rates: { USD: 0.000755, JPY: 0.121671 } });
        eq(partial.ok, true, "일부 통화만 와도 성공");
        eq(partial.rates.TWD, calc.DEFAULT_RATES.TWD, "빠진 통화는 기본값");
      }
    },

    /* ---- 5. 여행지 원터치 프리셋 ---- */
    {
      name: "[프리셋] 일본·미국·유럽·대만·태국·베트남이 통화·한도·팁을 갖춘다",
      run: function (calc) {
        var ids = {};
        var wanted = ["japan", "usa", "europe", "taiwan", "thailand", "vietnam"];
        wanted.forEach(function (id) {
          var preset = calc.presetById(id);
          ok(preset, id + " 프리셋");
          eq(calc.isCurrency(preset.currency), true, id + " 통화");
          ok(preset.dutyLimit > 0, id + " 면세 한도");
          ok(preset.tip.length > 3, id + " 현지 팁");
          ok(ids[preset.id] === undefined, "id 중복 없음");
          ids[preset.id] = true;
          Object.keys(preset.rates).forEach(function (code) {
            eq(calc.isCurrency(code), true, id + " 환율 통화 " + code);
            ok(preset.rates[code] > 0, id + " 환율 값");
          });
        });
        eq(calc.presetById("japan").currency, "JPY", "일본 통화");
        eq(calc.presetById("europe").currency, "EUR", "유럽 통화");
        eq(calc.presetById("vietnam").currency, "VND", "베트남 통화");
        eq(calc.presetLabel("taiwan"), "대만", "라벨");
        eq(calc.presetMark("taiwan"), "NT$", "통화 표시");
        eq(calc.presetMark("japan"), "¥", "통화 표시2");
        eq(calc.isPreset("없는곳"), false, "모르는 프리셋");
      }
    },
    {
      name: "[프리셋] 프리셋을 누르면 그 통화 환율만 바뀌고 나머지는 유지된다",
      run: function (calc) {
        var applied = calc.applyPreset("taiwan", { JPY: 9, TWD: 0 });
        eq(applied.TWD, calc.DEFAULT_RATES.TWD, "대만 환율 적용");
        eq(applied.JPY, 9, "다른 통화 유지");
        eq(applied.USD, calc.DEFAULT_RATES.USD, "빈 통화는 기본값");

        var kept = calc.applyPreset("usa", { USD: 1320 });
        eq(kept.USD, calc.DEFAULT_RATES.USD, "프리셋 기본 환율로");
        eq(calc.applyPreset("없음", { USD: 1300 }).USD, 1300, "모르는 프리셋은 그대로");
        eq(calc.presetById("korea").dutyLimit, calc.DUTY_LIMIT_USD, "국내 한도");
      }
    },

    /* ---- 6. 정산 완료 체크 + 이미지 저장 ---- */
    {
      name: "[정산완료] 보낸 돈 체크는 금액이 바뀌면 저절로 풀린다",
      run: function (calc) {
        var s = calc.buildSettlement(
          ["나", "지훈"],
          [{ id: "1", title: "숙소", amount: 10000, currency: "KRW", payer: "나" }],
          calc.DEFAULT_RATES
        );
        eq(s.transfers.length, 1, "송금 1건");
        eq(s.transfers[0].key, "지훈→나", "송금 키");
        eq(s.transfers[0].amount, 5000, "송금액");

        var done = calc.buildSettlementImage(s, { settled: { "지훈→나": 5000 } });
        eq(done.transfers[0].done, true, "보냄 체크");

        var changed = calc.buildSettlementImage(s, { settled: { "지훈→나": 4000 } });
        eq(changed.transfers[0].done, false, "금액이 바뀌면 체크 해제");

        var map = calc.normalizeSettled({ "a→b": 5000, "c→d": 0, "e→f": "x", "g→h": true });
        eq(Object.keys(map).length, 1, "숫자 금액만 남긴다");
        eq(map["a→b"], 5000, "금액");
        eq(calc.normalizeSettled(null).constructor, Object, "null");
      }
    },
    {
      name: "[이미지] 정산표 이미지 내용(제목·송금·지출·꼬리말)이 만들어진다",
      run: function (calc) {
        var s = calc.buildSettlement(
          ["나", "지훈"],
          [
            { id: "1", title: "라멘", amount: 1000, currency: "JPY", payer: "나", date: "2026-12-13", category: "food", participants: ["나", "지훈"] },
            { id: "2", title: "택시", amount: 20000, currency: "KRW", payer: "나", date: "2026-12-13", category: "transport" }
          ],
          calc.DEFAULT_RATES
        );
        var model = calc.buildSettlementImage(s, {
          tripName: "도쿄 3박",
          dateLabel: "2026.12.13",
          settled: { "지훈→나": 10000 }
        });
        eq(model.tripName, "도쿄 3박", "여행 이름");
        eq(model.title, "트립킷 정산", "제목");
        ok(model.headline.indexOf("총") === 0, "총액 줄");
        ok(model.subline.indexOf("2명") !== -1, "인원 줄");
        ok(model.rateText.indexOf("¥100") !== -1, "환율 줄");
        eq(model.transfers.length, 1, "송금");
        eq(model.expenses.length, 2, "지출");
        eq(model.expenses[0].date, "12.13", "지출 날짜");
        eq(model.expenses[0].category, "식비", "지출 분류");
        eq(model.expenses[1].category, "교통", "지출 분류2");
        ok(model.footer.indexOf("기기") !== -1, "꼬리말");

        var many = [];
        var i;
        for (i = 0; i < 20; i += 1) {
          many.push({ id: "x" + i, title: "지출" + i, amount: 1000, currency: "KRW", payer: "나" });
        }
        var capped = calc.buildSettlementImage(
          calc.buildSettlement(["나", "지훈"], many, calc.DEFAULT_RATES),
          { tripName: "긴 여행" }
        );
        eq(capped.expenses.length, 14, "이미지 지출은 14건까지");
        eq(capped.moreCount, 6, "나머지는 외 N건");
      }
    },
    {
      name: "[공유] 정산 완료·여행 이름이 공유 문구에 담긴다",
      run: function (calc) {
        var s = calc.buildSettlement(
          ["나", "지훈"],
          [{ id: "1", title: "숙소", amount: 10000, currency: "KRW", payer: "나", date: "2026-12-13", category: "stay" }],
          calc.DEFAULT_RATES
        );
        var text = calc.buildShareText(s, { tripName: "도쿄 3박", dateLabel: "2026.12.13", settled: { "지훈→나": 5000 } });
        ok(text.indexOf("도쿄 3박") !== -1, "여행 이름");
        ok(text.indexOf("✓ 완료") !== -1, "보냄 표시");
        ok(text.indexOf("🏨") !== -1, "분류 표시");
        ok(text.indexOf("12.13") !== -1, "날짜 표시");
        eq(text.indexOf("✓ 완료", text.indexOf("✓ 완료") + 1), -1, "완료 표시는 한 번");
      }
    },

    /* ---- 7. 엑셀(CSV) 다운로드 ---- */
    {
      name: "[CSV] BOM·여행 정보·정산 요약·지출 상세가 엑셀 형식으로 만들어진다",
      run: function (calc) {
        var s = calc.buildSettlement(
          ["나", "지훈", "민지"],
          [
            { id: "1", title: "숙소", amount: 300000, currency: "KRW", payer: "나", date: "2026-12-13", category: "stay" },
            { id: "2", title: "라멘", amount: 4500, currency: "JPY", payer: "나", date: "2026-12-13", category: "food" }
          ],
          calc.DEFAULT_RATES
        );
        var csv = calc.buildCsv(s, { tripName: "도쿄 3박", dateLabel: "2026.12.13", settled: {} });

        eq(csv.charCodeAt(0), 0xfeff, "맨 앞 BOM");
        ok(csv.indexOf("\r\n") !== -1, "CRLF 줄바꿈");
        ok(csv.indexOf("여행 이름,도쿄 3박") !== -1, "여행 이름");
        ok(csv.indexOf("정산 날짜,2026.12.13") !== -1, "정산 날짜");
        ok(csv.indexOf("인원,3명") !== -1, "인원");
        ok(csv.indexOf("환율,¥100=920원") !== -1, "환율");
        ok(csv.indexOf("총 지출액(원),341400") !== -1, "총 지출액");
        ok(csv.indexOf("1인당(원),113800") !== -1, "1인당");
        ok(csv.indexOf("총 지출액(원),NaN") === -1, "숫자 없음");
        ok(csv.indexOf("undefined") === -1, "undefined 없음");

        ok(csv.indexOf("보내는 사람,받는 사람,금액(원),상태") !== -1, "정산 요약 헤더");
        ok(csv.indexOf("지훈,나,113800,미완료") !== -1, "정산 송금");
        ok(csv.indexOf("민지,나,113800,미완료") !== -1, "정산 송금2");

        var header = "날짜,카테고리,내용,통화,외화 금액,환산 원화(원),결제자,참여 인원,참여자,1인당 부담금(원)";
        ok(csv.indexOf(header) !== -1, "지출 상세 헤더 10개 열");
        ok(csv.indexOf("2026-12-13,숙소,숙소,KRW,300000,300000,나,3,나 / 지훈 / 민지,100000") !== -1, "지출 행");
        ok(csv.indexOf("2026-12-13,식비,라멘,JPY,4500,41400,나,3,나 / 지훈 / 민지,13800") !== -1, "엔화 지출 행");

        var done = calc.buildCsv(s, { settled: { "지훈→나": 113800 } });
        ok(done.indexOf("지훈,나,113800,완료") !== -1, "보냄 완료 표시");
      }
    },
    {
      name: "[CSV] 쉼표·따옴표·줄바꿈이 들어간 내용도 엑셀이 깨지지 않는다",
      run: function (calc) {
        eq(calc.csvCell("a,b"), '"a,b"', "쉼표");
        eq(calc.csvCell('그가 "좋아"라고 했다'), '"그가 ""좋아""라고 했다"', "따움표");
        eq(calc.csvCell("첫째 줄\n둘째 줄"), '"첫째 줄\n둘째 줄"', "줄바꿈");
        eq(calc.csvCell(" 앞 공백"), '" 앞 공백"', "앞 공백");
        eq(calc.csvCell(4500), "4500", "숫자");
        eq(calc.csvCell(null), "", "null");
        eq(calc.csvCell(undefined), "", "undefined");

        var s = calc.buildSettlement(
          ["나", "지훈"],
          [
            {
              id: "1",
              title: '기념품, "특선"',
              amount: 12000,
              currency: "KRW",
              payer: "지훈",
              date: "2026-12-12",
              category: "shop",
              participants: ["나", "지훈"]
            }
          ],
          calc.DEFAULT_RATES
        );
        var csv = calc.buildCsv(s, { tripName: "이름, 쉼표" });
        ok(csv.indexOf('"기념품, ""특선"""') !== -1, "제목 이스케이프");
        ok(csv.indexOf("여행 이름,\"이름, 쉼표\"") !== -1, "여행 이름 이스케이프");
        ok(csv.indexOf("나,지훈,6000,미완료") !== -1, "송금 행");

        var empty = calc.buildCsv(calc.buildSettlement(["나"], [], calc.DEFAULT_RATES), { tripName: "빈 여행" });
        ok(empty.indexOf("보낼 돈 없음") !== -1, "지출 없음 안내");
        eq(empty.charCodeAt(0), 0xfeff, "빈 장부도 BOM");

        var chrono = calc.buildSettlement(
          ["나"],
          [
            { id: "a", title: "나중", amount: 1000, currency: "KRW", payer: "나", date: "2026-12-13", category: "etc" },
            { id: "b", title: "먼저", amount: 1000, currency: "KRW", payer: "나", date: "2026-12-11", category: "etc" }
          ],
          calc.DEFAULT_RATES
        );
        var chronoCsv = calc.buildCsv(chrono, {});
        ok(chronoCsv.indexOf("2026-12-11,기타,먼저") < chronoCsv.indexOf("2026-12-13,기타,나중"), "날짜 순 정렬");
        ok(chronoCsv.indexOf("환율,원화 장부") !== -1, "원화만 쓴 장부");
      }
    },
    {
      name: "[CSV] 파일 이름은 여행 이름과 날짜로 안전하게 만든다",
      run: function (calc) {
        eq(calc.csvFileName("도쿄 3박", "2026-12-13"), "tripkit-도쿄-3박-20261213.csv", "기본 이름");
        eq(calc.csvFileName("a/b:c*?", "2026-12-13"), "tripkit-a-b-c-20261213.csv", "위험 문자 제거");
        eq(calc.csvFileName("", "2026-01-02"), "tripkit-여행-20260102.csv", "이름 없음");
        eq(calc.csvFileName("   ", "2026-01-02"), "tripkit-여행-20260102.csv", "공백 이름");
        eq(calc.backupFileName("2026-12-13"), "tripkit-backup-20261213.json", "백업 이름");
        ok(/^tripkit-backup-\d{8}\.json$/.test(calc.backupFileName("")), "오늘 날짜 백업 이름");
        ok(calc.csvFileName("아주 긴 여행 이름을 계속해서 길게 적은 경우 정말 길다", "2026-12-13").length < 80, "이름 길이 제한");
      }
    },

    /* ---- 8. 장부 백업 · 불러오기 ---- */
    {
      name: "[백업] 장부 전체를 JSON으로 내보내고 그대로 다시 불러온다",
      run: function (calc) {
        var store = {
          version: 2,
          activeId: "t1",
          trips: [
            {
              id: "t1",
              name: "도쿄 3박",
              members: ["나", "지훈"],
              expenses: [
                { id: "e1", title: "라멘", amount: 4500, currency: "JPY", payer: "나", date: "2026-12-13", category: "food" }
              ],
              rates: { JPY: 9.5 },
              duty: 120,
              checks: { passport: true }
            },
            { id: "t2", name: "부산", members: ["나"], expenses: [] }
          ]
        };
        var text = calc.buildBackup(store, { now: 1797152400000 });
        var data = JSON.parse(text);
        eq(data.app, "tripkit", "앱 이름");
        eq(data.kind, "backup", "파일 종류");
        eq(data.tripCount, 2, "여행 수");
        eq(data.trips.length, 2, "여행 목록");
        eq(data.activeId, "t1", "지금 장부");
        ok(typeof data.exportedAt === "string" && data.exportedAt.indexOf("2026") === 0, "내보낸 시각");

        var back = calc.parseBackup(text);
        eq(back.ok, true, "불러오기 성공");
        eq(back.tripCount, 2, "불러온 여행 수");
        eq(back.expenseCount, 1, "불러온 지출 수");
        eq(back.store.activeId, "t1", "지금 장부 유지");

        var trip = calc.findTrip(back.store, "t1");
        eq(trip.name, "도쿄 3박", "여행 이름");
        eq(trip.expenses.length, 1, "지출");
        eq(trip.expenses[0].title, "라멘", "지출 내용");
        eq(trip.rates.JPY, 9.5, "환율");
        eq(trip.duty, 120, "면세 구매액");
        eq(trip.checks.passport, true, "체크리스트");
        eq(calc.findTrip(back.store, "t2").name, "부산", "두 번째 여행");

        eq(calc.buildBackup(null), "", "빈 장부는 백업하지 않음");
        eq(calc.buildBackup({ trips: [] }), "", "여행 없는 장부");
      }
    },
    {
      name: "[백업] 잘못된 파일은 이유를 알려주고 거부한다",
      run: function (calc) {
        var bad = ["", "   ", "not json", "[]", "null", '"문자"', "123"];
        bad.forEach(function (text) {
          eq(calc.parseBackup(text).ok, false, "거부: " + JSON.stringify(text));
          ok(calc.parseBackup(text).error.length > 3, "이유 문구: " + JSON.stringify(text));
        });
        eq(calc.parseBackup('{"hello":1}').ok, false, "trips 없음");
        ok(calc.parseBackup('{"hello":1}').error.indexOf("trips") !== -1, "trips 안내");
        eq(calc.parseBackup('{"trips":[]}').ok, false, "빈 목록");
        eq(calc.parseBackup('{"trips":[1,2,3]}').ok, false, "객체가 아닌 항목");
        eq(calc.parseBackup('{"trips":"x"}').ok, false, "목록 모양 오류");

        var many = [];
        var i;
        for (i = 0; i < calc.MAX_TRIPS + 1; i += 1) many.push({ name: "여행" + i });
        var tooMany = calc.parseBackup(JSON.stringify({ trips: many }));
        eq(tooMany.ok, false, "여행 20개 초과");
        ok(tooMany.error.indexOf(String(calc.MAX_TRIPS)) !== -1, "개수 안내");

        var longText = '';
        for (i = 0; i < 20; i += 1) longText += '{"trips":[]}';
        eq(calc.parseBackup(longText, { maxChars: 10 }).ok, false, "용량 초과");

        var bom = calc.CSV_BOM + JSON.stringify({ trips: [{ name: "BOM 여행", expenses: [] }] });
        eq(calc.parseBackup(bom).ok, true, "BOM 붙은 JSON도 읽는다");
        eq(calc.parseBackup(bom).tripCount, 1, "BOM 파일 여행 수");
      }
    },
    {
      name: "[1원] 1인당 × 인원이 총액과 1원도 어긋나지 않는다",
      run: function (calc) {
        var cases = [
          { total: 10000, n: 3 },
          { total: 10001, n: 3 },
          { total: 100, n: 7 },
          { total: 12345, n: 4 },
          { total: 1, n: 3 },
          { total: 0, n: 3 },
          { total: 9999, n: 2 }
        ];
        cases.forEach(function (c) {
          var split = calc.splitPerPerson(c.total, c.n);
          eq(split.perPerson * c.n + split.remainder, Math.round(c.total), "총액 " + c.total + " · " + c.n + "명");
          ok(split.remainder >= 0 && split.remainder < c.n, "나머지 범위 " + c.total);
          eq(split.perPersonMax, split.perPerson + (split.remainder > 0 ? 1 : 0), "1원 더 내는 몫 " + c.total);
        });
        eq(calc.splitPerPerson(10000, 0).perPerson, 0, "인원 0명");
        eq(calc.splitPerPerson(-100, 3).perPerson, 0, "음수 총액");
      }
    },
    {
      name: "[1원] 장부의 1인당·송금 금액이 총액과 맞는다",
      run: function (calc) {
        [
          [10000, ["가", "나", "다"]],
          [10001, ["가", "나", "다"]],
          [12345, ["가", "나", "다", "라"]],
          [999, ["가", "나"]]
        ].forEach(function (pair) {
          var members = pair[1];
          var s = calc.buildSettlement(
            members,
            [{ id: "x", title: "테스트", amount: pair[0], currency: "KRW", payer: members[0] }],
            calc.DEFAULT_RATES
          );
          eq(s.total, pair[0], "총액 " + pair[0]);
          eq(s.perPerson * members.length + s.perPersonRemainder, pair[0], "1인당×인원+나머지 " + pair[0]);
          // 결제한 사람도 자기 몫을 부담하므로, 송금 합계는 총액에서 자기 몫을 뺀 금액이다 (±1원 단수).
          near(
            sum(s.transfers, function (t) {
              return t.amount;
            }),
            Math.round(pair[0] - pair[0] / members.length),
            1,
            "받을 돈 합계 " + pair[0]
          );
          var text = calc.buildShareText(s, { dateLabel: "12/14", settled: {} });
          ok(text.indexOf(calc.moneyRange(s.perPerson, s.perPersonMax)) !== -1, "공유 문구의 1인당 " + pair[0]);
        });
        var even = calc.buildSettlement(
          ["가", "나"],
          [{ id: "y", title: "짝", amount: 10000, currency: "KRW", payer: "가" }],
          calc.DEFAULT_RATES
        );
        eq(even.perPersonRemainder, 0, "딱 떨어지는 총액의 나머지");
        eq(even.perPersonMax, even.perPerson, "딱 떨어질 때 1원 폭 없음");
      }
    },
    {
      name: "[공유] 요약 문구는 짧고 핵심만 담는다",
      run: function (calc) {
        var members = ["나", "지훈", "서연"];
        var expenses = [];
        for (var i = 0; i < 6; i += 1) {
          expenses.push({
            id: "e" + i,
            title: "지출 " + i,
            amount: 12000,
            currency: "KRW",
            payer: i % 2 ? "지훈" : "나",
            date: "2026-12-14",
            category: "food"
          });
        }
        var s = calc.buildSettlement(members, expenses, calc.DEFAULT_RATES);
        var detail = calc.buildShareText(s, { tripName: "도쿄 3박", dateLabel: "12/14", settled: {} });
        var brief = calc.buildShareText(s, { tripName: "도쿄 3박", dateLabel: "12/14", settled: {}, mode: "brief" });
        ok(brief.indexOf("도쿄 3박") !== -1, "여행 이름");
        ok(brief.indexOf("총 " + calc.formatWon(s.total)) !== -1, "총액");
        ok(brief.indexOf("1인 " + calc.moneyRange(s.perPerson, s.perPersonMax)) !== -1, "1인당");
        ok(brief.indexOf("💸 보낼 돈") !== -1, "송금 안내");
        ok(brief.indexOf("🧾 지출 내역") === -1, "지출 목록 없음");
        ok(brief.indexOf("지출 6건") !== -1, "지출 건수 안내");
        ok(brief.length < detail.length, "상세보다 짧다");
        ok(brief.split("\n").length <= 7, "줄 수 7줄 이하");
        ok(calc.buildShareBrief(s, { tripName: "도쿄 3박" }).indexOf("도쿄 3박") !== -1, "buildShareBrief 직접 호출");
        var empty = calc.buildShareBrief(calc.buildSettlement([], [], calc.DEFAULT_RATES), {});
        ok(empty.indexOf("아직 적은 지출이 없어요") !== -1, "빈 장부 요약");
      }
    },
    {
      name: "[입력] 0원·음수·빈칸 금액은 이유를 알려준다",
      run: function (calc) {
        eq(calc.validateAmountInput("0").ok, false, "0원 거부");
        eq(calc.validateAmountInput("0").code, "zero", "0원 코드");
        ok(calc.validateAmountInput("0").message.length > 5, "0원 안내 문구");
        eq(calc.validateAmountInput("-5000").code, "negative", "음수 코드");
        eq(calc.validateAmountInput("-5000").ok, false, "음수 거부");
        eq(calc.validateAmountInput("  ").code, "empty", "빈칸");
        eq(calc.validateAmountInput("12abc").code, "nan", "글자 섞임");
        eq(calc.validateAmountInput("1e5").code, "nan", "지수 표기");
        eq(calc.validateAmountInput("200000000").code, "big", "너무 큰 값");
        eq(calc.validateAmountInput("12000").ok, true, "정상 금액");
        eq(calc.validateAmountInput("12000").amount, 12000, "정상 금액 값");
        eq(calc.validateAmountInput(" 1,200 ").amount, 1200, "쉬표 허용");
        eq(calc.validateAmountInput("45.5").amount, 45.5, "소수 금액");
      }
    },
    {
      name: "[금액] 1원 폭 표기",
      run: function (calc) {
        eq(calc.moneyRange(33333, 33333), "33,333원", "같은 금액");
        eq(calc.moneyRange(33333, 33334), "33,333~33,334원", "1원 폭");
        eq(calc.moneyRange(0, 1), "0~1원", "0원대");
      }
    },

    /* ================= v4 추가 기능 (2026-12-16) ================= */

    /* ---- 1. 30초 코스 해외 도시 확장 ---- */
    {
      name: "[코스] 모든 도시에 3가지 코스가 들어 있다",
      run: function (calc) {
        var cities = calc.COURSE_CITIES;
        ok(cities.length >= 15, "도시 수 " + cities.length);
        var ids = {};
        cities.forEach(function (city) {
          ok(!!city.id, "도시 id");
          ok(!ids[city.id], "id 중복 없음: " + city.id);
          ids[city.id] = true;
          ok(city.name.length > 0, city.id + " 이름");
          ok(city.flag.length > 0, city.id + " 국기");
          ok(city.span.length > 0, city.id + " 기간");
          ok(city.note.length > 1, city.id + " 한 줄 소개");
          eq(calc.isPreset(city.preset), true, city.id + " 여행지 프리셋 연결");
          calc.COURSE_STYLES.forEach(function (style) {
            var stops = calc.courseStops(city.id, style.id);
            ok(stops.length >= 2, city.id + " · " + style.id + " 코스");
            stops.forEach(function (stop) {
              ok(/^[0-2]\d:[0-5]\d$/.test(stop.t), city.id + " 시간 " + stop.t);
              ok(stop.n.length > 1, city.id + " 장소 이름");
              ok(stop.d.length > 3, city.id + " 설명");
            });
          });
        });
        eq(calc.courseStops("없는도시", "food").length, 0, "없는 도시");
        eq(calc.courseStops("tokyo", "없는스타일").length, 0, "없는 스타일");
        eq(calc.cityById("tokyo").name, "도쿄", "도쿄");
        eq(calc.cityById("없는도시"), null, "없는 도시 조회");
      }
    },
    {
      name: "[코스] 타이베이·방콕·다낭·뉴욕·파리와 서울·제주·도쿄가 있다",
      run: function (calc) {
        var wanted = ["taipei", "bangkok", "danang", "newyork", "paris", "seoul", "jeju", "tokyo", "osaka", "busan", "kyoto", "london"];
        wanted.forEach(function (id) {
          ok(!!calc.cityById(id), id + " 도시");
        });
        eq(calc.cityById("taipei").preset, "taiwan", "타이베이 프리셋");
        eq(calc.cityById("bangkok").preset, "thailand", "방콕 프리셋");
        eq(calc.cityById("danang").preset, "vietnam", "다낭 프리셋");
        eq(calc.cityById("newyork").preset, "usa", "뉴욕 프리셋");
        eq(calc.cityById("paris").preset, "europe", "파리 프리셋");
        eq(calc.cityById("seoul").preset, "korea", "서울 프리셋");
        eq(calc.COURSE_STYLES.length, 3, "여행 스타일 3가지");
      }
    },
    {
      name: "[코스] 여행지 프리셋을 고르면 기본 코스 도시가 이어진다",
      run: function (calc) {
        eq(calc.presetCity("japan"), "tokyo", "일본");
        eq(calc.presetCity("usa"), "newyork", "미국");
        eq(calc.presetCity("europe"), "paris", "유럽");
        eq(calc.presetCity("taiwan"), "taipei", "대만");
        eq(calc.presetCity("thailand"), "bangkok", "태국");
        eq(calc.presetCity("vietnam"), "danang", "베트남");
        eq(calc.presetCity("korea"), "seoul", "국내");
        eq(calc.presetCity("없는프리셋"), "", "없는 프리셋");
        var groups = calc.courseGroups();
        eq(groups.length, calc.PRESETS.length, "프리셋마다 도시 묶음");
        groups.forEach(function (group) {
          ok(group.cities.length > 0, group.preset.id + " 도시 있음");
          group.cities.forEach(function (city) {
            eq(city.preset, group.preset.id, city.id + " 묶음 일치");
          });
          var first = calc.presetCity(group.preset.id);
          eq(group.cities.filter(function (city) {
            return city.id === first;
          }).length, 1, group.preset.id + " 기본 도시가 묶음 안에");
        });
      }
    },

    /* ---- 2. 출발 전 필수 체크 직접 추가 ---- */
    {
      name: "[체크] 빈칸·중복·초장문은 추가하지 않는다",
      run: function (calc) {
        eq(calc.validateCheckLabel("").ok, false, "빈칸");
        eq(calc.validateCheckLabel("   ").ok, false, "공백만");
        ok(calc.validateCheckLabel("").error.length > 3, "빈칸 안내");
        eq(calc.validateCheckLabel("여권 유효기간 6개월 이상 확인").ok, false, "기본 항목과 중복");
        eq(calc.validateCheckLabel("  우산   챙기기 ").value, "우산 챙기기", "공백 정리");
        eq(calc.validateCheckLabel("가".repeat(calc.CHECK_MAX_LEN)).ok, true, "최대 길이");
        eq(calc.validateCheckLabel("가".repeat(calc.CHECK_MAX_LEN + 1)).ok, false, "한 글자 초과");
        eq(calc.validateCheckLabel("우산", ["우산"]).ok, false, "직접 추가끼리 중복");
        eq(calc.validateCheckLabel("우산", ["  우산 "]).ok, false, "공백 달라도 중복");
        eq(calc.addCustomCheck([{ id: "ca", label: "우산" }], "우산").ok, false, "add 중복");
        eq(calc.addCustomCheck([], "우산", { seed: "a1" }).ok, true, "add 정상");
      }
    },
    {
      name: "[체크] 추가·삭제·되돌리기가 순서를 지킨다",
      run: function (calc) {
        var one = calc.addCustomCheck([], "우산 챙기기", { seed: "aaa1" });
        eq(one.ok, true, "첫 항목");
        eq(one.item.id, "caaa1", "id");
        eq(one.list.length, 1, "목록 길이");
        var two = calc.addCustomCheck(one.list, "멀미약", { seed: "bbb2" });
        eq(two.list.length, 2, "두 항목");
        eq(two.list[1].label, "멀미약", "두 번째 항목");

        var removed = calc.removeCustomCheck(two.list, "caaa1");
        eq(removed.item.label, "우산 챙기기", "지운 항목");
        eq(removed.index, 0, "지운 자리");
        eq(removed.list.length, 1, "남은 항목");
        eq(removed.list[0].label, "멀미약", "남은 항목 내용");

        var back = calc.restoreCustomCheck(removed.list, removed.item, removed.index);
        eq(back.length, 2, "되돌린 뒤 길이");
        eq(back[0].label, "우산 챙기기", "원래 자리로");
        eq(back[1].label, "멀미약", "뒤 항목 유지");
        eq(calc.restoreCustomCheck(back, removed.item, 0).length, 2, "이미 있으면 그대로");
        eq(calc.removeCustomCheck(two.list, "없는id").item, null, "없는 항목");
        eq(calc.restoreCustomCheck(back, null, 0).length, 2, "빈 항목은 무시");

        var many = [];
        for (var i = 0; i < calc.MAX_CUSTOM_CHECKS; i += 1) many.push({ id: "cm" + i, label: "항목 " + i });
        var full = calc.normalizeCustomChecks(many);
        eq(full.length, calc.MAX_CUSTOM_CHECKS, "최대 개수");
        eq(calc.addCustomCheck(full, "새 항목").ok, false, "최대 넘김");
        eq(calc.restoreCustomCheck(full, { id: "cx", label: "새 항목" }, 0).length, calc.MAX_CUSTOM_CHECKS, "최대엔 되돌리지 않음");
      }
    },
    {
      name: "[체크] 저장된 값이 이상해도 안전한 모양으로 정리한다",
      run: function (calc) {
        var list = calc.normalizeCustomChecks([
          { id: "c1", label: "  우산  " },
          { id: "c1", label: "멀미약" },
          { id: "", label: "여권 유효기간 6개월 이상 확인" },
          { id: "cx", label: "" },
          { id: "cy", label: "가".repeat(calc.CHECK_MAX_LEN + 1) },
          null,
          "문자",
          3,
          { id: "cz", label: "멀미약" }
        ]);
        eq(list.length, 2, "남은 항목");
        eq(list[0].label, "우산", "공백 정리");
        eq(list[1].label, "멀미약", "중복 내용은 한 번만");
        ok(list[1].id !== "c1", "id 중복은 새 id");
        eq(calc.normalizeCustomChecks(null).length, 0, "null");
        eq(calc.normalizeCustomChecks("x").length, 0, "문자");
        eq(calc.normalizeCustomChecks([{ id: "c9", label: "<img src=x>" }])[0].label, "<img src=x>", "글자는 그대로 둔다");
      }
    },
    {
      name: "[체크] 직접 추가 항목이 장부·백업에 함께 저장된다",
      run: function (calc) {
        var store = calc.normalizeStore({
          version: 2,
          trips: [
            {
              id: "t1",
              name: "오사카",
              customChecks: [{ id: "c1", label: "우산 챙기기" }],
              checks: { "custom:c1": true, passport: true }
            }
          ]
        });
        eq(store.trips[0].customChecks.length, 1, "장부에 저장");
        eq(store.trips[0].customChecks[0].label, "우산 챙기기", "항목 내용");
        eq(store.trips[0].checks[calc.customCheckKey("c1")], true, "체크 표시 열쇠");
        eq(calc.customCheckKey("c1"), "custom:c1", "열쇠 모양");

        var text = calc.buildBackup(store, { now: 1797152400000 });
        var restored = calc.parseBackup(text);
        eq(restored.ok, true, "백업 읽기");
        eq(restored.store.trips[0].customChecks.length, 1, "백업 왕복 항목");
        eq(restored.store.trips[0].customChecks[0].label, "우산 챙기기", "백업 왕복 내용");
        eq(restored.store.trips[0].checks["custom:c1"], true, "백업 왕복 체크");

        var trip = calc.makeTrip({
          legacy: {
            customChecks: [{ id: "c1", label: "가".repeat(calc.CHECK_MAX_LEN + 1) }, { id: "c2", label: "우산" }],
            course: { city: "paris", style: "photo", cityPicked: true }
          }
        });
        eq(trip.customChecks.length, 1, "잘못된 항목은 버린다");
        eq(trip.customChecks[0].label, "우산", "남은 항목");
        eq(trip.course.cityPicked, true, "직접 고른 도시 표시");
        eq(calc.makeTrip({ legacy: {} }).course.cityPicked, false, "기본은 직접 고르지 않음");
      }
    },

    /* ---- 3. 면세 원화 환산이 정산 환율을 따른다 ---- */
    {
      name: "[면세] 원화 환산은 1/N 정산의 달러 환율을 따른다",
      run: function (calc) {
        eq(calc.dutyKrw(420, 1380), 579600, "기본 환율");
        eq(calc.dutyKrw(420, 1500), 630000, "바꾼 환율");
        eq(calc.dutyKrw(420, 0), 579600, "0은 기본 환율");
        eq(calc.dutyKrw(420, calc.DEFAULT_RATES.USD), calc.dutyKrw(420, 1380), "기본값과 같다");
        eq(calc.dutyKrw("100", "1400"), 140000, "문자도 읽는다");
        eq(calc.dutyKrw(-5, 1400), 0, "음수는 0");
        eq(calc.dutyKrw(0, 1400), 0, "0달러");
      }
    },

    /* ---- 4. 나라별로 접었다 펼치는 코스 ---- */
    {
      name: "[코스] 나라 묶음은 7개이고 지금 고른 도시의 나라를 펼친다",
      run: function (calc) {
        var groups = calc.courseGroups();
        eq(groups.length, 7, "나라 수");
        eq(sum(groups, function (g) {
          return g.cities.length;
        }), 20, "도시 수");

        var course = calc.normalizeCourse({ city: "osaka", style: "photo" });
        eq(course.open, "japan", "오사카의 나라가 펼쳐진다");
        eq(course.style, "photo", "스타일 유지");
        eq(course.cityPicked, false, "직접 고르지 않음");

        eq(calc.normalizeCourse({ city: "seoul", style: "food", open: "korea" }).open, "korea", "저장된 펼침");
        eq(calc.normalizeCourse({ city: "seoul", style: "food", open: "" }).open, "", "모두 접은 상태는 그대로");
        eq(calc.normalizeCourse({ city: "seoul", style: "food", open: "atlantis" }).open, "korea", "없는 나라는 도시 기준으로");
        eq(calc.normalizeCourse({ city: "", style: "x" }).open, "", "도시가 없으면 접힌 채로");
        eq(calc.normalizeCourse({ city: "nowhere", style: "night" }).city, "", "없는 도시는 비운다");
        eq(calc.normalizeCourse(null).style, "food", "기본 스타일");
        eq(calc.hasCourseGroup("japan"), true, "일본 있음");
        eq(calc.hasCourseGroup(""), false, "빈 값은 없음");
        eq(calc.hasCourseGroup("atlantis"), false, "없는 나라");
      }
    },

    /* ---- 5. 코스 일정 직접 추가·수정·삭제 ---- */
    {
      name: "[코스] 일정 시간은 00:00~23:59 꼴로 맞춘다",
      run: function (calc) {
        eq(calc.normalizeStopTime("9:05"), "09:05", "한 자리 시");
        eq(calc.normalizeStopTime(" 18:30 "), "18:30", "앞뒤 공백");
        eq(calc.normalizeStopTime(""), "", "빈 값");
        eq(calc.normalizeStopTime(undefined), "", "없는 값");
        eq(calc.normalizeStopTime("24:00"), null, "24시");
        eq(calc.normalizeStopTime("12:60"), null, "60분");
        eq(calc.normalizeStopTime("저녁"), null, "글자");

        var bad = calc.validateStopInput({ t: "25:00", n: "카페" }, []);
        eq(bad.ok, false, "잘못된 시간");
        eq(calc.validateStopInput({ t: "10:00", n: "  " }, []).ok, false, "빈 장소");
        eq(calc.validateStopInput({ n: "가".repeat(calc.STOP_NAME_MAX + 1) }, []).ok, false, "긴 장소");
        eq(calc.validateStopInput({ n: "카페", d: "가".repeat(calc.STOP_DESC_MAX + 1) }, []).ok, false, "긴 메모");
        eq(calc.validateStopInput({ n: "  도톤보리   산책 " }, ["도톤보리 산책"]).ok, false, "중복 장소");
        var good = calc.validateStopInput({ t: "9:5", n: "  도톤보리  산책 ", d: "  야경  " }, []);
        eq(good.ok, false, "두 자리 아닌 분은 거절");
        var good2 = calc.validateStopInput({ t: "9:05", n: "  도톤보리  산책 ", d: "  야경  " }, []);
        eq(good2.ok, true, "정상 입력");
        eq(good2.value.t, "09:05", "시간 정리");
        eq(good2.value.n, "도톤보리 산책", "공백 정리");
        eq(good2.value.d, "야경", "메모 정리");
      }
    },
    {
      name: "[코스] 일정 추가·수정·삭제·되돌리기가 시간 순서를 지킨다",
      run: function (calc) {
        var added = calc.addCustomStop({}, "osaka", "food", { t: "12:00", n: "타코야키", d: "간식" }, { seed: "a1" });
        eq(added.ok, true, "추가");
        eq(added.map["osaka|food"].length, 1, "저장");
        eq(added.item.id, "sa1", "id");

        var dup = calc.addCustomStop(added.map, "osaka", "food", { t: "12:30", n: "타코야키" });
        eq(dup.ok, false, "같은 이름 거절");
        var dupBase = calc.addCustomStop(added.map, "osaka", "food", { t: "12:30", n: "신세카이 쿠시카쓰" });
        eq(dupBase.ok, false, "기본 일정과도 겹치면 거절");

        var baseLen = calc.courseStops("osaka", "food").length;
        var view = calc.courseStopView("osaka", "food", { customStops: added.map });
        eq(baseLen, 9, "오사카 맛집 기본 9개(Day 1~3 각 3개)");
        eq(view.length, baseLen + 1, "기본 9 + 내 일정 1");
        eq(view[1].n, "타코야키", "11:30 다음 12:00에 들어간다");
        eq(view[1].kind, "custom", "내 일정 표시");
        eq(view[1].key, "osaka|food|cs:sa1", "열쇠");
        eq(view[0].key, "osaka|food|0", "기본 일정 열쇠는 예전 그대로");

        var zero = calc.addCustomStop(added.map, "osaka", "food", { n: "시간 미정 장소" }, { seed: "a2" });
        var zeroView = calc.courseStopView("osaka", "food", { customStops: zero.map });
        var zeroDay1 = zeroView.filter(function (stop) { return stop.day === 1; });
        eq(zeroDay1[zeroDay1.length - 1].n, "시간 미정 장소", "같은 날 안에서 시간 없는 일정은 맨 뒤");
        eq(zeroDay1[zeroDay1.length - 1].t, "", "시간 없음 유지");
        eq(zeroView[zeroView.length - 1].day, 3, "뒤 일차 일정은 그대로 뒤에");

        var edited = calc.updateCustomStop(added.map, "osaka", "food", "sa1", { t: "15:00", n: "타코야키", d: "줄 서기" }, {});
        eq(edited.ok, true, "수정");
        var editView = calc.courseStopView("osaka", "food", { customStops: edited.map });
        eq(editView[2].n, "타코야키", "바뀐 시간 자리");
        eq(editView[2].d, "줄 서기", "바뀐 메모");
        eq(calc.updateCustomStop(added.map, "osaka", "food", "없음", { n: "x" }).ok, false, "없는 id");

        var removed = calc.removeCustomStop(added.map, "osaka", "food", "sa1");
        eq(removed.item.n, "타코야키", "지운 항목");
        eq(removed.index, 0, "지운 자리");
        eq(calc.courseStopView("osaka", "food", { customStops: removed.map }).length, baseLen, "지우면 기본만");

        var restored = calc.restoreCustomStop(removed.map, "osaka", "food", removed.item, removed.index);
        var restView = calc.courseStopView("osaka", "food", { customStops: restored });
        eq(restView.length, baseLen + 1, "되돌리면 다시 기본 + 1개");
        eq(restView[1].n, "타코야키", "원래 시간 자리");
        eq(restView[1].id, "sa1", "같은 id로 되돌린다");
      }
    },
    {
      name: "[코스] 기본 일정 수정·숨김과 방문 체크 열쇠",
      run: function (calc) {
        var base = calc.courseStopView("osaka", "food", {});
        eq(base[0].n, "신세카이 쿠시카쓰", "첫 일정");

        var edit = calc.applyStopEdit({}, "osaka", "food", 0, { t: "10:30", n: "신세카이 쿠시카쓰", d: "오픈런" }, {});
        eq(edit.ok, true, "수정");
        eq(calc.courseStopView("osaka", "food", { stopEdits: edit.map })[0].d, "오픈런", "수정 반영");
        eq(calc.courseStopView("osaka", "food", { stopEdits: edit.map })[0].key, base[0].key, "수정해도 체크 열쇠는 그대로");

        var same = calc.applyStopEdit(edit.map, "osaka", "food", 0, { t: base[0].t, n: base[0].n, d: base[0].d }, {});
        eq(same.ok, true, "기본값으로 되돌리기");
        eq(Object.keys(same.map).length, 0, "기본값과 같아지면 저장하지 않는다");
        eq(calc.applyStopEdit({}, "osaka", "food", base.length, { n: "x" }).ok, false, "없는 기본 일정");

        var collide = calc.applyStopEdit({}, "osaka", "food", 0, { t: "10:00", n: "구로몬 시장" }, {});
        eq(collide.ok, false, "다른 일정과 같은 이름은 거절");
        var selfName = calc.applyStopEdit({}, "osaka", "food", 0, { t: "10:00", n: "신세카이 쿠시카쓰" }, {});
        eq(selfName.ok, true, "자기 이름은 그대로 둘 수 있다");

        var hidden = calc.hideStop({}, "osaka", "food", 0);
        var hiddenView = calc.courseStopView("osaka", "food", { stopHidden: hidden });
        eq(hiddenView.length, base.length - 1, "숨기면 기본 9개 중 1개 빠짐");
        eq(hiddenView[0].n, "구로몬 시장", "다음 일정이 올라온다");
        eq(hiddenView[0].key, "osaka|food|1", "열쇠는 원래 번호 유지");
        eq(calc.courseStopView("osaka", "food", { stopHidden: calc.unhideStop(hidden, "osaka", "food", 0) }).length, base.length, "되돌리면 기본 그대로");
      }
    },
    {
      name: "[코스] 직접 만든 일정은 코스별로 저장되고 기본으로 되돌릴 수 있다",
      run: function (calc) {
        var map = calc.addCustomStop({}, "osaka", "food", { t: "12:00", n: "타코야키" }, { seed: "b1" }).map;
        map = calc.addCustomStop(map, "osaka", "night", { t: "23:00", n: "야식" }, { seed: "b2" }).map;
        map = calc.addCustomStop(map, "tokyo", "food", { t: "08:00", n: "아침" }, { seed: "b3" }).map;
        eq(Object.keys(map).length, 3, "코스마다 따로 저장");
        eq(calc.courseStopView("osaka", "food", { customStops: map }).length, calc.courseStops("osaka", "food").length + 1, "오사카 맛집 기본 + 1");
        eq(calc.courseStopView("osaka", "night", { customStops: map }).length, calc.courseStops("osaka", "night").length + 1, "오사카 야경 기본 + 1");
        eq(calc.courseStopView("kyoto", "food", { customStops: map }).length, calc.courseStops("kyoto", "food").length, "다른 도시는 그대로");

        var edits = calc.applyStopEdit({}, "osaka", "food", 0, { t: "10:30", n: "신세카이 쿠시카쓰" }, {}).map;
        var hidden = calc.hideStop({}, "osaka", "food", 1);
        eq(calc.courseHasCustom("osaka", "food", { customStops: map, stopEdits: edits, stopHidden: hidden }), true, "흔적 있음");
        eq(calc.courseHasCustom("kyoto", "food", { customStops: map }), false, "교토는 흔적 없음");

        var reset = calc.resetCourseStops({ city: "osaka", style: "food", customStops: map, stopEdits: edits, stopHidden: hidden });
        eq(reset.changed, true, "바뀜");
        eq(calc.courseStopView("osaka", "food", reset).length, calc.courseStops("osaka", "food").length, "기본 일정으로");
        eq(calc.courseStopView("osaka", "night", reset).length, calc.courseStops("osaka", "night").length + 1, "다른 코스는 그대로(기본 + 직접 추가 1)");
        eq(calc.resetCourseStops({ city: "kyoto", style: "food", customStops: reset.customStops }).changed, false, "바꿀 게 없으면 false");
      }
    },
    {
      name: "[코스] 일정이 장부·백업에 함께 저장된다",
      run: function (calc) {
        var store = calc.normalizeStore({
          version: 2,
          trips: [
            {
              id: "t1",
              name: "오사카",
              course: { city: "osaka", style: "food", cityPicked: true, open: "japan" },
              customStops: { "osaka|food": [{ id: "s1", t: "12:00", n: "타코야키", d: "간식" }] },
              stopEdits: { "osaka|food|0": { t: "10:30", n: "신세카이 쿠시카쓰", d: "오픈런" } },
              stopHidden: { "osaka|food|2": true },
              stops: { "osaka|food|0": true, "osaka|food|cs:s1": true }
            }
          ]
        });
        var trip = store.trips[0];
        eq(trip.course.open, "japan", "펼친 나라 저장");
        eq(trip.customStops["osaka|food"][0].n, "타코야키", "내 일정 저장");
        eq(trip.stopEdits["osaka|food|0"].d, "오픈런", "수정 저장");
        eq(trip.stopHidden["osaka|food|2"], true, "숨김 저장");

        var view = calc.courseStopView(trip.course.city, trip.course.style, trip);
        eq(view.length, calc.courseStops("osaka", "food").length, "수정·숨김·추가 반영(기본 - 1 + 1)");
        eq(view[0].d, "오픈런", "수정 반영");
        eq(view[1].n, "타코야키", "내 일정 반영");
        eq(view[1].key, "osaka|food|cs:s1", "내 일정 열쇠");

        var backup = calc.parseBackup(calc.buildBackup(store, { now: 1797152400000 }));
        eq(backup.ok, true, "백업 읽기");
        var back = backup.store.trips[0];
        eq(back.course.open, "japan", "백업 왕복 펼침");
        eq(back.customStops["osaka|food"][0].n, "타코야키", "백업 왕복 내 일정");
        eq(back.stopEdits["osaka|food|0"].t, "10:30", "백업 왕복 수정");
        eq(back.stopHidden["osaka|food|2"], true, "백업 왕복 숨김");

        var messy = calc.makeTrip({
          legacy: {
            customStops: { "osaka|food": [{ id: "x!", n: "  타코야키 " }, { n: "타코야키" }, { n: "가".repeat(calc.STOP_NAME_MAX + 1) }, { n: "커피" }], "atlantis|food": [{ n: "무시" }] },
            stopEdits: { "osaka|food|0": { t: "99:99", n: "" }, "osaka|food|99": { n: "없음" }, "bad|food|0": { n: "x" } },
            stopHidden: { "osaka|food|1": true, "osaka|food|junk": true }
          }
        });
        eq(messy.customStops["osaka|food"].length, 2, "중복·초장문은 버린다");
        eq(messy.customStops["atlantis|food"], undefined, "없는 도시는 버린다");
        eq(messy.customStops["osaka|food"][0].n, "타코야키", "공백 정리");
        eq(Object.keys(messy.stopEdits).length, 0, "잘못된 수정값은 버린다");
        eq(Object.keys(messy.stopHidden).length, 2, "숨김은 그대로");
      }
    },
    {
      name: "[코스] 도시 이름 뒤 한국어 조사가 받침에 맞게 바뀐다",
      run: function (calc) {
        eq(calc.hasBatchim("뉴욕"), true, "뉴욕은 받침 있음");
        eq(calc.hasBatchim("도쿄"), false, "도쿄는 받침 없음");
        eq(calc.withRo("뉴욕"), "뉴욕으로", "뉴욕 + 으로");
        eq(calc.withRo("방콕"), "방콕으로", "방콕 + 으로");
        eq(calc.withRo("도쿄"), "도쿄로", "도쿄 + 로");
        eq(calc.withRo("파리"), "파리로", "파리 + 로");
        eq(calc.withRo("서울"), "서울로", "ㄹ 받침 뒤에는 로");
        eq(calc.withIeyo("도쿄"), "도쿄예요", "도쿄 + 예요");
        eq(calc.withIeyo("방콕"), "방콕이에요", "방콕 + 이에요");
        eq(calc.withIeyo("뉴욕"), "뉴욕이에요", "뉴욕 + 이에요");
        eq(calc.withIeyo("서울"), "서울이에요", "ㄹ 받침 뒤에는 이에요");
        eq(calc.withJosa("부산", "이", "가"), "부산이", "withJosa 받침");
        eq(calc.withJosa("제주", "이", "가"), "제주가", "withJosa 모음");
        eq(calc.withRo(""), "로", "빈 이름");
      }
    },
    {
      name: "[코스] 코스 일정을 붙여넣기 좋은 글로 만든다",
      run: function (calc) {
        var text = calc.buildCourseText("tokyo", "photo", {});
        var lines = text.split("\n");
        eq(lines[0], "🇯🇵 도쿄 · 📸 풍경·인생샷 (2박 3일)", "머리글");
        eq(lines[1], "Day 1", "Day 1 머리글");
        eq(lines[2], "09:30 메이지 신궁 — 도심 숲 참배길 산책", "첫 일정");
        eq(lines[3], "13:00 시부야 스크램블 — 교차로 위에서 내려다보는 인파", "둘째 일정");
        eq(lines[4], "17:00 도쿄타워 — 해 질 녘 전망대에서 시내 한 컷", "셋째 일정");
        eq(lines[5], "", "일차 사이 빈 줄");
        eq(lines[6], "Day 2", "Day 2 머리글");
        eq(lines[7], "09:00 아사쿠사 센소지 — 이른 아침 등불 아래 한적한 본당", "Day 2 첫 일정");
        eq(lines.indexOf("Day 3"), 11, "Day 3 머리글");
        eq(lines[12], "09:30 우에노 공원 — 체크아웃 뒤 산책하며 마지막 한 컷", "Day 3 첫 일정");
        eq(lines[lines.length - 1], "14:30 하네다 공항 전망 데크 — 이륙하는 비행기 보며 여행 마무리", "마지막 일정");
        eq(lines.length, 15, "머리글 + Day 1~3 각 3줄 + 빈 줄 2개");

        /* 하루짜리 도시는 예전 그대로 머리글 + 일정 줄만 */
        var oneDay = calc.buildCourseText("seoul", "food", {}).split("\n");
        eq(oneDay.length, 4, "하루 코스는 머리글 + 3줄");
        eq(oneDay[0], "🇰🇷 서울 · 🍜 맛집·카페 (당일)", "하루 코스 머리글");
        eq(oneDay[1], "11:00 광장시장 — 육회·빈대떡에 막걸리", "하루 코스 첫 일정");
        eq(oneDay.join("\n").indexOf("Day"), -1, "하루 코스에는 Day 머리글이 없다");

        var opts = {
          stopEdits: { "tokyo|photo|0": { t: "09:00", n: "메이지 신궁", d: "이른 아침" } },
          stopHidden: { "tokyo|photo|1": true },
          customStops: { "tokyo|photo": [{ id: "c1", t: "20:00", n: "야식", d: "라멘" }, { id: "c2", t: "", n: "산책", d: "" }] }
        };
        var edited = calc.buildCourseText("tokyo", "photo", opts).split("\n");
        eq(edited.length, 16, "숨김 1개 반영 + 직접 추가 2개");
        eq(edited[1], "Day 1", "수정본 Day 1 머리글");
        eq(edited[2], "09:00 메이지 신궁 — 이른 아침", "수정 반영");
        eq(edited[3], "17:00 도쿄타워 — 해 질 녘 전망대에서 시내 한 컷", "숨김 반영");
        eq(edited[4], "20:00 야식 — 라멘", "시간 있는 직접 추가");
        eq(edited[5], "미정 산책", "시간 없는 일정은 같은 날 맨 뒤에");
        eq(edited[6], "", "Day 1 다음 빈 줄");
        eq(edited[7], "Day 2", "Day 2 머리글 유지");
        ok(text.indexOf("시부야 스크램블") !== -1, "기본 코스에 있던 장소");
        ok(edited.join("\n").indexOf("시부야 스크램블") === -1, "숨긴 장소는 빠진다");

        /* 모든 기본 일정을 숨기면 빈 안내 (하루짜리 도시) */
        var hiddenAll = {};
        for (var i = 0; i < calc.courseStops("seoul", "food").length; i += 1) hiddenAll["seoul|food|" + i] = true;
        eq(
          calc.buildCourseText("seoul", "food", { stopHidden: hiddenAll }),
          "🇰🇷 서울 · 🍜 맛집·카페 (당일)\n아직 일정이 없어요.",
          "일정이 없을 때"
        );
        eq(calc.buildCourseText("atlantis", "photo"), "", "없는 도시");
      }
    },
    {
      name: "[분류] 카테고리별 합계·비중이 총액과 100%에 맞는다",
      run: function (calc) {
        var s = calc.buildSettlement(
          ["나", "친구 1"],
          [
            { id: "e1", title: "호텔", amount: 240000, currency: "KRW", payer: "나", date: "2026-12-15", category: "stay", participants: ["나", "친구 1"] },
            { id: "e2", title: "라멘", amount: 4000, currency: "JPY", payer: "나", date: "2026-12-15", category: "food", participants: ["나", "친구 1"] },
            { id: "e3", title: "택시", amount: 30000, currency: "KRW", payer: "친구 1", date: "2026-12-16", category: "transport", participants: ["나", "친구 1"] },
            { id: "e4", title: "기념품", amount: 12000, currency: "KRW", payer: "나", date: "2026-12-16", category: "shop", participants: ["나", "친구 1"] },
            { id: "e5", title: "편의점", amount: 3000, currency: "KRW", payer: "나", date: "2026-12-16", category: "food", participants: ["나", "친구 1"] }
          ],
          { JPY: 9.2 }
        );
        var sum = calc.categoryTotals(s);
        eq(sum.rows.length, 4, "쓴 분류 4개");
        eq(sum.rows[0].id, "stay", "가장 큰 분류가 먼저");
        eq(sum.rows[0].emoji, "🏨", "분류 이모지");
        eq(sum.total, s.total, "합계는 정산 총액과 같다");
        eq(summedByCategory(sum.rows), s.total, "분류 합계 = 총액");
        eq(
          sum.rows.reduce(function (a, r) {
            return a + r.percent;
          }, 0),
          100,
          "비중 합 = 100%"
        );
        var food = null;
        sum.rows.forEach(function (r) {
          if (r.id === "food") food = r;
        });
        eq(food.count, 2, "같은 분류는 합쳐서 2건");
        eq(food.total, 36800 + 3000, "같은 분류 금액 합산(엔 4,000 → 36,800원)");

        /* 반올림해도 합계·비중이 어긋나지 않는다 */
        var tiny = calc.categoryTotals(
          calc.buildSettlement(
            ["나"],
            [
              { id: "t1", title: "a", amount: 1, currency: "KRW", payer: "나", category: "food", participants: ["나"] },
              { id: "t2", title: "b", amount: 1, currency: "KRW", payer: "나", category: "transport", participants: ["나"] },
              { id: "t3", title: "c", amount: 1, currency: "KRW", payer: "나", category: "stay", participants: ["나"] }
            ],
            {}
          )
        );
        eq(summedByCategory(tiny.rows), 3, "1원씩 3건도 합이 맞는다");
        eq(
          tiny.rows.reduce(function (a, r) {
            return a + r.percent;
          }, 0),
          100,
          "비중 합 100%"
        );
        eq(tiny.rows[0].total, 1, "1원 분류");

        /* 결제자가 멤버에 없는 지출은 정산과 마찬가지로 빠진다 */
        var orphan = calc.categoryTotals(
          calc.buildSettlement(
            ["나"],
            [{ id: "o1", title: "유령", amount: 50000, currency: "KRW", payer: "모르는 사람", category: "shop", participants: ["나"] }],
            {}
          )
        );
        eq(orphan.rows.length, 0, "빠진 지출만 있으면 분류도 비어 있다");
        eq(orphan.total, 0, "합계 0");
        eq(calc.categoryTotals(calc.buildSettlement([], [], {})).rows.length, 0, "지출 없음");

        /* 환율이 바뀌면 금액·비중도 따라 바뀐다 */
        var yenOnly = [
          { id: "y1", title: "스시", amount: 10000, currency: "JPY", payer: "나", category: "food", participants: ["나"] },
          { id: "y2", title: "버스", amount: 1000, currency: "JPY", payer: "나", category: "transport", participants: ["나"] }
        ];
        var cheap = calc.categoryTotals(calc.buildSettlement(["나"], yenOnly, { JPY: 9.2 }));
        var pricey = calc.categoryTotals(calc.buildSettlement(["나"], yenOnly, { JPY: 10 }));
        eq(cheap.total, 101200, "9.2원 기준");
        eq(pricey.total, 110000, "10원 기준");
        eq(cheap.rows[0].total, 92000, "분류 금액도 환율을 따른다");
        eq(pricey.rows[0].total, 100000, "바뀐 환율 반영");
        eq(cheap.rows[0].percent, pricey.rows[0].percent, "같은 비율이면 비중은 그대로");

        var mixed = calc.categoryTotals(
          calc.buildSettlement(
            ["나"],
            yenOnly.concat([
              { id: "k1", title: "커피", amount: 10000, currency: "KRW", payer: "나", category: "food", participants: ["나"] }
            ]),
            { JPY: 9.2 }
          )
        );
        ok(mixed.rows[0].percent > cheap.rows[0].percent, "같은 분류 지출이 늘면 비중도 커진다");      }
    },
    {
      name: "[코스] 일정은 일차별로 나뉘고 일차 → 시간 순서로 보인다",
      run: function (calc) {
        eq(calc.COURSE_DAYS, 3, "기간을 모를 때 기본 3일");
        ok(calc.MAX_COURSE_DAYS >= 4, "최대 일차는 4 이상");
        eq(calc.normalizeDay(0), 1, "0은 Day 1");
        eq(calc.normalizeDay(2), 2, "Day 2");
        eq(calc.normalizeDay("3"), 3, "문자도 읽는다");
        eq(calc.normalizeDay(9), 9, "Day 9도 그대로");
        eq(calc.normalizeDay(999), calc.MAX_COURSE_DAYS, "최대를 넘으면 마지막 날");
        eq(calc.normalizeDay("abc"), 1, "이상한 값은 Day 1");
        eq(calc.normalizeDay(undefined), 1, "빈 값은 Day 1");
        eq(calc.dayLabel(2), "Day 2", "일차 이름");

        var base = calc.courseStopView("osaka", "food", {});
        eq(base[0].day, 1, "기본 일정은 Day 1");
        eq(base[1].day, 1, "기본 일정은 Day 1");
        var baseLen = base.length;
        var day1Base = base.filter(function (stop) { return stop.day === 1; }).length;
        eq(day1Base, 3, "오사카 맛집 Day 1 기본 3개");
        eq(baseLen, 9, "오사카 맛집 기본 9개(Day 1~3 각 3개)");

        var map = calc.addCustomStop({}, "osaka", "food", { t: "09:00", n: "2일차 아침", d: "호텔 조식", day: 2 }, { seed: "d1" }).map;
        eq(map["osaka|food"][0].day, 2, "추가한 일차가 저장된다");
        map = calc.addCustomStop(map, "osaka", "food", { t: "07:30", n: "3일차 조조", day: 3 }, { seed: "d2" }).map;
        map = calc.addCustomStop(map, "osaka", "food", { t: "20:00", n: "첫날 야식" }, { seed: "d3" }).map;
        eq(map["osaka|food"][2].day, 1, "일차를 안 고르면 Day 1");

        var view = calc.courseStopView("osaka", "food", { customStops: map });
        eq(view.length, baseLen + 3, "기본 9 + 내 일정 3");
        eq(view[day1Base].n, "첫날 야식", "Day 1 시간 순서대로 뒤에");
        eq(view[day1Base].day, 1, "Day 1");
        eq(view[day1Base + 1].n, "기타신치 카페 아침", "Day 2가 Day 1 다음");
        eq(view[day1Base + 2].n, "2일차 아침", "Day 2 기본 08:30 다음 09:00 자리");
        eq(view[day1Base + 2].day, 2, "Day 2");
        var day3Start = view.filter(function (stop) { return stop.day < 3; }).length;
        eq(view[day3Start].n, "3일차 조조", "Day 3은 같은 날 안에서 이른 시간이 먼저");
        eq(view[day3Start].day, 3, "Day 3");

        var groups = calc.groupStopsByDay(view);
        eq(groups.length, 3, "일차 묶음 3개");
        eq(groups[0].label, "Day 1", "첫 묶음 이름");
        eq(groups[0].stops.length, day1Base + 1, "Day 1은 기본 3 + 야식");
        eq(groups[1].stops.length, 4, "Day 2는 기본 3 + 아침 1");
        eq(groups[2].stops[0].n, "3일차 조조", "Day 3 내용");

        var moved = calc.updateCustomStop(map, "osaka", "food", "sd1", { t: "09:00", n: "2일차 아침", d: "호텔 조식", day: 3 }, {});
        eq(moved.ok, true, "수정");
        eq(moved.item.day, 3, "수정으로 일차를 옮긴다");
        var movedView = calc.courseStopView("osaka", "food", { customStops: moved.map });
        var movedDay3 = movedView.filter(function (stop) { return stop.day === 3; });
        eq(movedDay3[0].n, "3일차 조조", "Day 3 이른 시간 먼저");
        eq(movedDay3[1].n, "2일차 아침", "같은 날 안에서 시간 순서");
        eq(movedView.filter(function (stop) { return stop.day === 2; }).length, 3, "Day 2는 기본 3개 그대로");

        var bad = calc.addCustomStop(map, "osaka", "food", { t: "09:00", n: "아침", day: 99 }, { seed: "d4" });
        eq(bad.item.day, calc.MAX_COURSE_DAYS, "넘치는 일차는 최대 일차로 맞춘다");
      }
    },
    {
      name: "[코스] 기본 일정도 수정하며 일차를 옮길 수 있다",
      run: function (calc) {
        var edit = calc.applyStopEdit({}, "osaka", "food", 0, { t: "11:30", n: "신세카이 쿠시카쓰", d: "소스 두 번 찍기 금지, 그 맛", day: 2 }, {});
        eq(edit.ok, true, "수정");
        eq(edit.map["osaka|food|0"].day, 2, "바꾼 일차가 저장된다");
        var view = calc.courseStopView("osaka", "food", { stopEdits: edit.map });
        eq(view[0].n, "구로몬 시장", "Day 2로 옮긴 일정은 뒤로 간다");
        eq(view[0].key, "osaka|food|1", "Day 1 첫 자리는 원래 둘째 일정");
        var movedStop = view.filter(function (stop) { return stop.key === "osaka|food|0"; })[0];
        eq(movedStop.day, 2, "옮긴 일정은 Day 2");
        eq(movedStop.key, "osaka|food|0", "옮겨도 체크 열쇠는 그대로");
        var movedDay2 = view.filter(function (stop) { return stop.day === 2; });
        eq(movedDay2.length, 4, "Day 2는 기본 3 + 옮긴 1");
        eq(movedDay2[1].n, "신세카이 쿠시카쓰", "Day 2 안에서도 시간 순서");

        var same = calc.applyStopEdit(edit.map, "osaka", "food", 0, { t: "11:30", n: "신세카이 쿠시카쓰", d: "소스 두 번 찍기 금지, 그 맛" }, {});
        eq(same.ok, true, "일차를 원래대로");
        eq(Object.keys(same.map).length, 0, "일차까지 기본값과 같으면 저장하지 않는다");

        var messy = calc.makeTrip({
          legacy: {
            customStops: {
              "osaka|food": [
                { id: "s1", n: "2일차 점심", day: 2 },
                { id: "s2", n: "이상한 날", day: 42 },
                { id: "s3", n: "빈 날" }
              ]
            },
            stopEdits: { "osaka|food|1": { day: 3 } }
          }
        });
        eq(messy.customStops["osaka|food"][0].day, 2, "저장된 일차 유지");
        eq(messy.customStops["osaka|food"][1].day, calc.MAX_COURSE_DAYS, "넘치는 값은 최대 일차로");
        eq(messy.customStops["osaka|food"][2].day, 1, "없는 값은 Day 1");
        eq(messy.stopEdits["osaka|food|1"].day, 3, "기본 일정 수정의 일차");
        eq(messy.course.day, 0, "일차 필터 기본은 전체");
        eq(calc.normalizeCourse({ city: "osaka", style: "food", day: 2 }).day, 2, "일차 필터 저장");
        eq(calc.normalizeCourse({ city: "osaka", style: "food", day: 4 }).day, 4, "Day 4 필터도 저장");
        eq(calc.normalizeCourse({ city: "osaka", style: "food", day: 99 }).day, 0, "최대를 넘는 필터는 전체");
      }
    },
    {
      name: "[코스] 일차별 코스 복사 — 여러 날이면 Day 머리글, 하루면 예전 그대로",
      run: function (calc) {
        var multi = {
          customStops: {
            "tokyo|photo": [
              { id: "c1", t: "10:00", n: "2일차 산책", d: "", day: 2 },
              { id: "c2", t: "09:00", n: "3일차 시장", d: "아침", day: 3 }
            ]
          }
        };
        var lines = calc.buildCourseText("tokyo", "photo", multi).split("\n");
        eq(lines[0], "🇯🇵 도쿄 · 📸 풍경·인생샷 (2박 3일)", "머리글");
        eq(lines[1], "Day 1", "Day 1 머리글");
        eq(lines[2], "09:30 메이지 신궁 — 도심 숲 참배길 산책", "Day 1 첫 일정");
        eq(lines[5], "", "일차 사이 빈 줄");
        eq(lines[6], "Day 2", "Day 2 머리글");
        eq(lines[7], "09:00 아사쿠사 센소지 — 이른 아침 등불 아래 한적한 본당", "Day 2 기본 첫 일정");
        eq(lines[8], "10:00 2일차 산책", "Day 2 직접 추가 일정이 시간 자리에");
        var day3Head = lines.indexOf("Day 3");
        ok(day3Head > 8, "Day 3 머리글");
        eq(lines[day3Head + 1], "09:00 3일차 시장 — 아침", "Day 3 직접 추가 일정");
        eq(lines[day3Head + 2], "09:30 우에노 공원 — 체크아웃 뒤 산책하며 마지막 한 컷", "Day 3 기본 일정이 이어짐");
        eq(lines.length, 1 + (1 + 3) + 1 + (1 + 4) + 1 + (1 + 4), "머리글 + 3일치(직접 추가 2개 포함)");

        var onlyDay2 = calc.buildCourseText("tokyo", "photo", {
          customStops: multi.customStops,
          days: [2]
        }).split("\n");
        eq(onlyDay2.length, 5, "고른 일차만 적는다(머리글 + Day 2 4줄)");
        eq(onlyDay2[1], "09:00 아사쿠사 센소지 — 이른 아침 등불 아래 한적한 본당", "Day 2 기본 첫 줄");
        eq(onlyDay2[2], "10:00 2일차 산책", "Day 2 한 줄");
        eq(onlyDay2.indexOf("Day 2"), -1, "한 일차만 고르면 일차 머리글 생략");

        var emptyDay = calc.buildCourseText("tokyo", "photo", { days: [4] });
        eq(emptyDay, "🇯🇵 도쿄 · 📸 풍경·인생샷 (2박 3일)\n아직 일정이 없어요.", "비어 있는 일차");

        /* 하루짜리 코스는 예전과 똑같은 글 */
        eq(
          calc.buildCourseText("seoul", "food", {}).split("\n").length,
          4,
          "하루 코스는 머리글 + 3줄"
        );
        eq(
          calc.buildCourseText("seoul", "food", {}).indexOf("Day"),
          -1,
          "하루 코스에는 Day 머리글이 없다"
        );
        eq(
          calc.buildCourseText("tokyo", "photo", { customStops: multi.customStops, days: [1] }).indexOf("Day 1"),
          -1,
          "한 일차만 골라도 머리글은 넣지 않는다"
        );
      }
    },

    /* ================= v12 회귀: 통화 select ↔ 환율 배지 ================= */
    {
      name: "[장부] 미국 $ 장부에서 새 여행을 추가해도 통화 기본값과 환율 배지가 같은 통화로 맞춰진다",
      run: function (calc) {
        /* 미국 $ 프리셋 장부와 기본 환율 */
        var usTrip = calc.makeTrip({ name: "미국 출장", preset: "usa", now: 1765000000000 });
        var usRates = calc.applyPreset(usTrip.preset, usTrip.rates);
        eq(calc.tripCurrency(usTrip.preset), "USD", "미국 장부 대표 통화");
        eq(calc.rateSummary(usTrip.preset, usRates), "$1 1,380원", "미국 장부 환율 배지");

        /* 새 여행 장부 — 프리셋 없음, 기본 환율 */
        var newTrip = calc.makeTrip({ name: "새 여행", now: 1765000001000 });
        eq(newTrip.preset, "", "새 장부는 프리셋 없음");
        var defaultCurrency = calc.tripCurrency(newTrip.preset);
        var badge = calc.rateSummary(newTrip.preset, newTrip.rates);
        eq(defaultCurrency, "JPY", "통화 칸 기본값");
        ok(defaultCurrency !== "USD", "직전 장부 통화를 물려받지 않는다");
        eq(badge, "¥100 920원", "환율 배지 기본값");
        eq(badge.indexOf(calc.rateLabel(defaultCurrency)), 0, "배지 통화 = 통화 칸 기본값");
        eq(calc.rateLabel(defaultCurrency), "¥100", "통화 칸에 보이는 표시");
        eq(newTrip.rates.JPY, calc.DEFAULT_RATES.JPY, "새 장부 JPY 기본 환율");
        eq(newTrip.rates.USD, calc.DEFAULT_RATES.USD, "새 장부 USD 기본 환율");

        /* 새 장부의 환율을 직접 바꾸면 배지에도 같은 값이 나온다 */
        var manual = calc.sanitizeRates({ JPY: 10.5 });
        eq(calc.rateSummary(newTrip.preset, manual), "¥100 1,050원", "바뀐 환율이 배지에 반영");
      }
    },
    {
      name: "[프리셋] 모든 프리셋에서 통화 기본값과 환율 배지가 프리셋 통화로 일치한다",
      run: function (calc) {
        calc.PRESETS.forEach(function (preset) {
          var trip = calc.makeTrip({ name: preset.name, preset: preset.id, now: 1765000000000 });
          var rates = calc.applyPreset(preset, trip.rates);
          eq(calc.tripCurrency(preset.id), preset.currency, preset.id + " 대표 통화");
          var badge = calc.rateSummary(preset.id, rates);
          if (preset.currency === "KRW") {
            eq(badge, "원화 장부", "국내 장부 배지");
          } else {
            eq(badge.indexOf(calc.rateLabel(preset.currency)), 0, preset.id + " 배지 통화");
            var unit = calc.rateUnit(preset.currency);
            var expected = calc.rateLabel(preset.currency) + " " + calc.formatInt(rates[preset.currency] * unit, 2) + "원";
            eq(badge, expected, preset.id + " 배지 환율");
          }
        });
        eq(calc.tripCurrency("없는곳"), "JPY", "모르는 프리셋은 기본 JPY");
        eq(calc.tripCurrency(""), "JPY", "프리셋 없음은 기본 JPY");
        eq(calc.rateSummary("", calc.sanitizeRates(null)), "¥100 920원", "기본 배지");
        eq(calc.rateSummary("korea", { KRW: 1 }), "원화 장부", "국내 배지");
      }
    },

    /* ================= v13: 일부만 나눈 지출이 있을 때 개인별 부담액 안내 ================= */
    {
      name: "[부분정산] 일부만 나눈 지출이 있으면 1인당 평균 대신 실제 부담액 범위를 안내한다",
      run: function (calc) {
        /* 라멘 12,000원(3명 전원) + 카페 8,000원(나·친구 1만) */
        var s = calc.buildSettlement(
          ["나", "친구 1", "친구 2"],
          [
            { id: "1", title: "라멘", amount: 12000, currency: "KRW", payer: "나" },
            { id: "2", title: "카페", amount: 8000, currency: "KRW", payer: "나", participants: ["나", "친구 1"] }
          ],
          calc.DEFAULT_RATES
        );
        eq(s.total, 20000, "총액");
        eq(s.partial, true, "일부만 나눈 지출 포함");
        eq(s.burdenMin, 4000, "최소 부담액");
        eq(s.burdenMax, 8000, "최대 부담액");
        var burdenSum = 0;
        s.balances.forEach(function (b) {
          burdenSum += b.burden;
        });
        eq(burdenSum, s.total, "부담액 합계 = 총액");

        var amounts = {};
        s.transfers.forEach(function (t) {
          amounts[t.from] = t.amount;
          eq(t.to, "나", "받는 사람");
        });
        eq(s.transfers.length, 2, "송금 2건");
        eq(amounts["친구 1"], 8000, "친구 1 송금액");
        eq(amounts["친구 2"], 4000, "친구 2 송금액");

        var detail = calc.buildShareText(s, { dateLabel: "12/22", settled: {} });
        ok(detail.indexOf("1인 4,000~8,000원 (일부만 나눈 지출 포함)") !== -1, "상세 공유 문구에 실제 부담 범위");
        eq(detail.indexOf("6,666"), -1, "1인당 평균 금액이 남지 않는다");
        eq(detail.indexOf("전원 기준"), -1, "전원 기준 문구 없음");

        var brief = calc.buildShareBrief(s, { dateLabel: "12/22" });
        ok(brief.indexOf("1인 4,000~8,000원 (일부만 나눈 지출 포함)") !== -1, "요약 공유 문구에도 부담 범위");
        eq(brief.indexOf("6,666"), -1, "요약 문구에 평균 없음");

        var model = calc.buildSettlementImage(s, { tripName: "부산" });
        ok(model.subline.indexOf("1인 4,000~8,000원 (일부만 나눈 지출 포함)") !== -1, "이미지 문구에도 부담 범위");
        eq(model.subline.indexOf("6,666"), -1, "이미지 문구에 평균 없음");

        var csv = calc.buildCsv(s, { tripName: "부산", dateLabel: "12/22", settled: {} });
        ok(csv.indexOf("1인당(원),4000~8000 (일부만 나눈 지출 포함)") !== -1, "CSV에도 부담 범위");
        eq(csv.indexOf("6666"), -1, "CSV에 평균 없음");
      }
    },
    {
      name: "[부분정산] 부담액이 같으면 단일 금액, 전원 정산은 기존 1인당·1원 안내 그대로",
      run: function (calc) {
        /* 서로 다른 두 명끼리 나눈 지출 3건 → 세 사람 부담액이 모두 10,000원으로 같아진다 */
        var equal = calc.buildSettlement(
          ["가", "나", "다"],
          [
            { id: "1", title: "첫째 날", amount: 10000, currency: "KRW", payer: "가", participants: ["가", "나"] },
            { id: "2", title: "둘째 날", amount: 10000, currency: "KRW", payer: "가", participants: ["나", "다"] },
            { id: "3", title: "셋째 날", amount: 10000, currency: "KRW", payer: "가", participants: ["가", "다"] }
          ],
          calc.DEFAULT_RATES
        );
        eq(equal.partial, true, "일부만 나눈 지출");
        eq(equal.burdenMin, 10000, "최소 부담");
        eq(equal.burdenMax, 10000, "최대 부담");
        ok(
          calc.buildShareText(equal, {}).indexOf("1인 10,000원 (일부만 나눈 지출 포함)") !== -1,
          "부담액이 같으면 단일 금액"
        );

        /* 10,000원을 4명 중 3명만 나누면 1원 단수가 생긴다 — 반올림·보정 뒤에도 부담액 합계는 총액 */
        var rounded = calc.buildSettlement(
          ["가", "나", "다", "라"],
          [{ id: "1", title: "간식", amount: 10000, currency: "KRW", payer: "가", participants: ["가", "나", "다"] }],
          calc.DEFAULT_RATES
        );
        eq(rounded.partial, true, "일부 참여");
        eq(rounded.burdenMin, 0, "안 낸 사람 부담 0");
        eq(rounded.burdenMax, 3334, "1원 보정된 최대 부담");
        var roundedSum = 0;
        rounded.balances.forEach(function (b) {
          roundedSum += b.burden;
        });
        eq(roundedSum, rounded.total, "부담액 합계 = 총액");

        /* 전원이 나눈 10,001원(3명)은 기존처럼 평균과 1원 단수 안내를 쓴다 */
        var full = calc.buildSettlement(
          ["가", "나", "다"],
          [{ id: "1", title: "숙소", amount: 10001, currency: "KRW", payer: "가" }],
          calc.DEFAULT_RATES
        );
        eq(full.partial, false, "전원 참여");
        eq(full.perPersonRemainder, 2, "1원 단수 그대로");
        var fullText = calc.buildShareText(full, {});
        ok(
          fullText.indexOf("1인 " + calc.moneyRange(full.perPerson, full.perPersonMax)) !== -1,
          "전원 정산은 기존 1인당·단수 표기"
        );
        eq(fullText.indexOf("일부만 나눈 지출 포함"), -1, "부분 정산 문구 없음");
        ok(calc.buildCsv(full, {}).indexOf("1인당(원),3333") !== -1, "전원 정산 CSV는 기존 1인당 숫자");
      }
    },

    /* ================= v14: Day 4+ 일정 확장 ================= */
    {
      name: "[코스] 도시 기간에 맞춰 일차가 늘어난다 — 3박 4일 뉴욕은 Day 4 기본 일정까지",
      run: function (calc) {
        eq(calc.spanDayCount("3박 4일"), 4, "3박 4일 → 4일");
        eq(calc.spanDayCount("2박 3일"), 3, "2박 3일 → 3일");
        eq(calc.spanDayCount("1박 2일"), 2, "1박 2일 → 2일");
        eq(calc.spanDayCount("당일"), 1, "당일 → 1일");
        eq(calc.spanDayCount(""), 3, "기간을 모르면 기본 3일");
        eq(calc.cityDayCount("newyork"), 4, "뉴욕 4일");
        eq(calc.cityDayCount("osaka"), 3, "오사카 3일");
        eq(calc.cityDayCount("fukuoka"), 2, "후쿠오카 2일");
        eq(calc.cityDayCount("seoul"), 1, "서울 당일");

        /* 3박 4일 도시 5곳은 세 스타일 모두 Day 4 기본 예시 일정이 있고, 일차 수가 4다 */
        ["newyork", "losangeles", "paris", "london", "barcelona"].forEach(function (id) {
          eq(calc.cityDayCount(id), 4, id + " 4일");
          calc.COURSE_STYLES.forEach(function (style) {
            eq(calc.courseDays(id, style.id), 4, id + "·" + style.id + " Day 1~4");
            var view = calc.courseStopView(id, style.id, {});
            ok(view.some(function (stop) { return stop.day === 1; }), id + "·" + style.id + " Day 1 일정");
            var day4 = view.filter(function (stop) { return stop.day === 4; });
            ok(day4.length >= 2, id + "·" + style.id + " Day 4 예시 일정 2개 이상");
          });
        });
        eq(calc.courseDays("newyork", "food"), 4, "뉴욕 맛집 Day 1~4");
        eq(calc.courseDays("osaka", "food"), 3, "오사카 맛집 Day 1~3");
        eq(calc.courseDays("seoul", "food"), 1, "서울 당일 Day 1");

        /* 뉴욕 코스 복사 글에는 Day 4 머리글과 예시 일정이 들어간다 */
        var lines = calc.buildCourseText("newyork", "food", {}).split("\n");
        ok(lines.indexOf("Day 4") !== -1, "복사 글에 Day 4 머리글");
        ok(lines.indexOf("09:00 브루클린 베이글 브런치 — 체크아웃 뒤 마지막 뉴욕 아침") !== -1, "Day 4 예시 일정");
        eq(calc.buildCourseText("newyork", "food", { days: [4] }).indexOf("Day 4"), -1, "Day 4만 고르면 일차 머리글은 생략");

        /* 기존 저장본(일차 3까지)은 그대로 읽힌다 */
        var legacy = calc.makeTrip({ legacy: { course: { city: "osaka", style: "food", day: 2 } } });
        eq(legacy.course.day, 2, "기존 일차 필터 유지");
        eq(legacy.course.extraDays["osaka|food"], undefined, "기존 저장본에는 더 추가한 일차 없음");
      }
    },
    {
      name: "[코스] Day 4 일정 추가·‘＋ Day 추가’로 일차를 더 붙이고 저장 형식도 호환된다",
      run: function (calc) {
        /* 뉴욕(3박 4일) Day 4에 직접 일정 추가 */
        var added = calc.addCustomStop({}, "newyork", "food", { t: "17:00", n: "공항 가기 전 면세점", d: "기념품 마지막 쇼핑", day: 4 }, { seed: "n4" });
        eq(added.ok, true, "Day 4 일정 추가");
        eq(added.item.day, 4, "Day 4로 저장");
        var view = calc.courseStopView("newyork", "food", { customStops: added.map });
        eq(view[view.length - 1].n, "공항 가기 전 면세점", "Day 4 맨 뒤에 붙는다");
        eq(calc.groupStopsByDay(view).length, 4, "Day 1~4 네 묶음");
        eq(calc.courseDays("newyork", "food", { customStops: added.map }), 4, "일차 수 그대로 4");

        /* 오사카(2박 3일)에 ‘＋ Day 추가’ → Day 4 */
        var ext = calc.extendCourseDay({}, "osaka", "food");
        eq(ext.ok, true, "Day 4 추가");
        eq(ext.day, 4, "새 일차 번호");
        eq(ext.map["osaka|food"], 4, "추가한 일차 수 저장");
        eq(calc.courseDays("osaka", "food", { extraDays: ext.map }), 4, "오사카가 Day 4까지");
        eq(calc.courseDays("osaka", "photo", { extraDays: ext.map }), 3, "다른 스타일은 그대로 3일");
        eq(calc.courseDays("osaka", "food"), 3, "다른 저장본에는 영향 없음");

        var ext2 = calc.extendCourseDay(ext.map, "osaka", "food");
        eq(ext2.day, 5, "한 번 더 Day 5");
        var day5 = calc.addCustomStop({}, "osaka", "food", { t: "10:00", n: "5일차 시장", day: 5 }, { seed: "o5" });
        eq(day5.item.day, 5, "Day 5 일정도 받는다");
        eq(calc.courseDays("osaka", "food", { customStops: day5.map }), 5, "일정만으로도 일차가 늘어난다");

        /* 최대 일차를 넘으면 더 붙지 않는다 */
        var maxExtra = { "osaka|food": calc.MAX_COURSE_DAYS };
        var full = calc.extendCourseDay(maxExtra, "osaka", "food");
        eq(full.ok, false, "최대에서 멈춤");
        eq(full.day, calc.MAX_COURSE_DAYS, "최대 일차");
        eq(calc.normalizeDay(999), calc.MAX_COURSE_DAYS, "넘는 일차는 최대로");

        /* 더 추가한 일차는 코스 상태에 저장·복원되고, 되돌리기에서도 지워진다 */
        var course = calc.normalizeCourse({ city: "osaka", style: "food", day: 4, extraDays: ext.map });
        eq(course.day, 4, "Day 4 필터 저장");
        eq(course.extraDays["osaka|food"], 4, "더 추가한 일차 저장");
        var mixed = calc.normalizeCourse({
          city: "osaka",
          style: "food",
          extraDays: { "없는도시|food": 6, "osaka|없는스타일": 6, "osaka|food": 99 }
        });
        eq(mixed.extraDays["osaka|food"], calc.MAX_COURSE_DAYS, "잘못된 열쇠는 버리고 최대는 맞춘다");
        eq(Object.keys(mixed.extraDays).length, 1, "잘못된 열쇠는 버린다");

        var trip = calc.makeTrip({ legacy: { course: course } });
        eq(trip.course.extraDays["osaka|food"], 4, "여행 장부에 저장");
        var restored = calc.normalizeTrip(JSON.parse(JSON.stringify(trip)));
        eq(restored.course.extraDays["osaka|food"], 4, "저장 후 다시 읽어도 유지");

        eq(calc.courseHasCustom("osaka", "food", { extraDays: ext.map }), true, "일차만 더해도 되돌릴 것 있음");
        eq(calc.courseHasCustom("osaka", "photo", { extraDays: ext.map }), false, "다른 코스는 그대로");
        var reset = calc.resetCourseStops({ city: "osaka", style: "food", extraDays: ext.map, customStops: day5.map });
        eq(reset.extraDays["osaka|food"], undefined, "기본으로 되돌리면 더 추가한 일차도 지운다");
        eq(reset.changed, true, "바뀜");
      }
    },

    /* ================= v15: 빈 추가 일차 삭제 ================= */
    {
      name: "[코스] ‘＋ Day 추가’로 늘린 빈 일차만 지울 수 있고, 지우면 일차 수·저장이 줄어든다",
      run: function (calc) {
        var ext = calc.extendCourseDay({}, "osaka", "food");
        var state = { extraDays: ext.map, customStops: {}, stopEdits: {}, stopHidden: {} };

        /* 기본 일차(도시 기간 안)는 비어 있어도 지울 수 없다 */
        eq(calc.isRemovableCourseDay("osaka", "food", 1, state), false, "기본 Day 1은 못 지움");
        eq(calc.isRemovableCourseDay("osaka", "food", 3, state), false, "기본 Day 3은 못 지움");
        eq(calc.removeCourseDay("osaka", "food", 2, state).reason, "builtin-day", "기본 일차 이유");
        eq(calc.removeCourseDay("osaka", "food", 2, state).ok, false, "기본 일차 삭제 거부");

        /* 추가한 빈 Day 4는 지울 수 있고 extraDays에서 빠진다 */
        eq(calc.isRemovableCourseDay("osaka", "food", 4, state), true, "빈 Day 4는 지울 수 있음");
        eq(calc.isRemovableCourseDay("osaka", "photo", 4, state), false, "다른 스타일은 그대로");
        eq(calc.isRemovableCourseDay("없는도시", "food", 4, state), false, "없는 도시는 거부");
        var removed = calc.removeCourseDay("osaka", "food", 4, state);
        eq(removed.ok, true, "빈 Day 4 삭제");
        eq(removed.moved, false, "뒤 일차 없음");
        eq(removed.count, 3, "일차 수 3");
        eq(removed.extraDays["osaka|food"], undefined, "extraDays에서 빠짐");
        eq(calc.courseDays("osaka", "food", { extraDays: removed.extraDays }), 3, "다시 Day 1~3");
        eq(calc.courseHasCustom("osaka", "food", { extraDays: removed.extraDays }), false, "되돌릴 것 없음");
        eq(Object.keys(ext.map).length, 1, "원래 지도는 그대로(되돌리기용)");
        eq(ext.map["osaka|food"], 4, "원래 지도 값 유지");

        /* 다시 붙이면 같은 Day 4로 돌아온다(되돌리기와 같은 결과) */
        var again = calc.extendCourseDay(removed.extraDays, "osaka", "food");
        eq(again.day, 4, "다시 Day 4");
        eq(calc.courseDays("osaka", "food", { extraDays: again.map }), 4, "되돌린 뒤 Day 4까지");

        /* 3박 4일 뉴욕은 Day 4가 기본 일차라 지울 수 없고, 더한 Day 5는 지울 수 있다 */
        var nyExt = calc.extendCourseDay({}, "newyork", "food");
        eq(nyExt.day, 5, "뉴욕 Day 5 추가");
        var nyState = { extraDays: nyExt.map, customStops: {}, stopEdits: {}, stopHidden: {} };
        eq(calc.cityDayCount("newyork"), 4, "뉴욕 기본 4일");
        eq(calc.isRemovableCourseDay("newyork", "food", 4, nyState), false, "뉴욕 Day 4는 기본 일차");
        eq(calc.isRemovableCourseDay("newyork", "food", 5, nyState), true, "뉴욕 Day 5는 추가 일차");
        eq(calc.removeCourseDay("newyork", "food", 5, nyState).extraDays["newyork|food"], undefined, "Day 5만 빠지고 원래 4일");
        eq(calc.courseDays("newyork", "food", { extraDays: calc.removeCourseDay("newyork", "food", 5, nyState).extraDays }), 4, "뉴욕 일차 수 4");

        /* 기본 일차의 일정을 모두 빼도(숨김·삭제) 기본 일차는 지울 수 없다 */
        var hidden = {};
        calc.courseStopView("osaka", "food", {}).forEach(function (stop) {
          if (stop.day === 3) hidden[stop.key] = true;
        });
        eq(calc.isRemovableCourseDay("osaka", "food", 3, { extraDays: ext.map, stopHidden: hidden }), false, "기본 Day 3은 비어도 유지");

        /* 일정이 있는 추가 일차는 지울 수 없다 */
        var stop4 = calc.addCustomStop({}, "osaka", "food", { t: "10:00", n: "4일차 시장", day: 4 }, { seed: "o4" });
        var withStop = { extraDays: ext.map, customStops: stop4.map, stopEdits: {}, stopHidden: {} };
        eq(calc.isRemovableCourseDay("osaka", "food", 4, withStop), false, "일정 있는 Day 4는 못 지움");
        var blocked = calc.removeCourseDay("osaka", "food", 4, withStop);
        eq(blocked.ok, false, "삭제 거부");
        eq(blocked.reason, "not-empty", "이유: 일정 있음");
        eq(blocked.extraDays["osaka|food"], 4, "거부되면 extraDays 그대로");

        /* 저장·복원 호환 — extraDays와 필터가 JSON 왕복을 견딘다 */
        var trip = calc.makeTrip({ legacy: { course: { city: "osaka", style: "food", day: 4, extraDays: ext.map } } });
        var restored = calc.normalizeTrip(JSON.parse(JSON.stringify(trip)));
        eq(restored.course.extraDays["osaka|food"], 4, "저장본에 추가 일차 유지");
        var afterDelete = calc.normalizeTrip({
          trips: [
            {
              id: trip.id,
              name: trip.name,
              expenses: trip.expenses,
              course: { city: "osaka", style: "food", day: 0, extraDays: removed.extraDays },
              customStops: removed.customStops,
              stopEdits: removed.stopEdits,
              stopHidden: trip.stopHidden,
              stops: trip.stops,
              checks: trip.checks,
              customChecks: trip.customChecks
            }
          ],
          activeId: trip.id
        });
        eq(afterDelete.course.extraDays["osaka|food"], undefined, "삭제 결과가 새로고침에도 남는다");
        eq(calc.courseDays("osaka", "food", { extraDays: afterDelete.course.extraDays }), 3, "삭제 뒤 일차 수 3");
      }
    },
    {
      name: "[코스] 가운데 빈 추가 일차를 지우면 뒤 일차의 일정·수정이 한 칸씩 당겨진다",
      run: function (calc) {
        /* 오사카(2박 3일)에 Day 4·Day 5를 붙이고 Day 5에 일정·기본 일정 수정을 둔 뒤 Day 4를 지운다 */
        var ext1 = calc.extendCourseDay({}, "osaka", "food");
        var ext2 = calc.extendCourseDay(ext1.map, "osaka", "food");
        eq(ext2.map["osaka|food"], 5, "Day 5까지");
        var stop5 = calc.addCustomStop({}, "osaka", "food", { t: "19:00", n: "5일차 야경", day: 5 }, { seed: "o5" });
        eq(stop5.ok, true, "Day 5 직접 일정 추가");
        var edits = { "osaka|food|0": { t: "09:00", n: "고친 첫 일정", d: "", day: 5 } };
        var middle = {
          extraDays: ext2.map,
          customStops: stop5.map,
          stopEdits: edits,
          stopHidden: {}
        };
        eq(calc.isRemovableCourseDay("osaka", "food", 4, middle), true, "가운데 빈 Day 4도 지울 수 있음");
        eq(calc.isRemovableCourseDay("osaka", "food", 5, middle), false, "일정 있는 Day 5는 못 지움");

        var shifted = calc.removeCourseDay("osaka", "food", 4, middle);
        eq(shifted.ok, true, "Day 4 삭제");
        eq(shifted.moved, true, "뒤 일차를 당김");
        eq(shifted.count, 4, "일차 수 4");
        eq(shifted.extraDays["osaka|food"], 4, "extraDays 4");
        eq(shifted.customStops["osaka|food"][0].day, 4, "직접 일정이 Day 4로");
        eq(shifted.stopEdits["osaka|food|0"].day, 4, "기본 일정 수정도 Day 4로");
        eq(calc.courseDays("osaka", "food", {
          extraDays: shifted.extraDays,
          customStops: shifted.customStops,
          stopEdits: shifted.stopEdits
        }), 4, "당김 뒤 일차 수 4");
        var view = calc.courseStopView("osaka", "food", { customStops: shifted.customStops, stopEdits: shifted.stopEdits });
        ok(view.some(function (stop) { return stop.n === "5일차 야경" && stop.day === 4; }), "일정이 Day 4에 보임");
        ok(view.some(function (stop) { return stop.n === "고친 첫 일정" && stop.day === 4; }), "수정 일정도 Day 4에 보임");
        eq(calc.isRemovableCourseDay("osaka", "food", 4, {
          extraDays: shifted.extraDays,
          customStops: shifted.customStops,
          stopEdits: shifted.stopEdits
        }), false, "당겨진 Day 4는 일정이 있어 못 지움");

        /* 원래 지도는 건드리지 않는다(되돌리기 스냅샷 유지) */
        eq(ext2.map["osaka|food"], 5, "원래 extraDays 유지");
        eq(stop5.map["osaka|food"][0].day, 5, "원래 일정 일차 유지");
        eq(edits["osaka|food|0"].day, 5, "원래 수정 일차 유지");

        /* 최대 일차(10)에서도 지우면 9로 줄고, 다시 붙이면 10 */
        var maxState = { extraDays: { "osaka|food": calc.MAX_COURSE_DAYS } };
        var maxRemoved = calc.removeCourseDay("osaka", "food", calc.MAX_COURSE_DAYS, maxState);
        eq(maxRemoved.ok, true, "최대 일차 삭제");
        eq(maxRemoved.extraDays["osaka|food"], 9, "9일로");
        eq(calc.extendCourseDay(maxRemoved.extraDays, "osaka", "food").day, calc.MAX_COURSE_DAYS, "다시 10일");
      }
    },

    /* ================= v16: Day 2·3 기본 일정 채우기 ================= */
    {
      name: "[코스] 기간이 있는 모든 도시의 Day 2·3에 기본 일정이 채워져 있다",
      run: function (calc) {
        var multiCities = 0;
        calc.COURSE_CITIES.forEach(function (city) {
          var days = calc.cityDayCount(city.id);
          if (days >= 2) multiCities += 1;
          calc.COURSE_STYLES.forEach(function (style) {
            var view = calc.courseStopView(city.id, style.id, {});
            var groups = calc.groupStopsByDay(view);
            eq(groups.length, days, city.id + "·" + style.id + " 일차 묶음 " + days + "개");
            for (var d = 1; d <= days; d += 1) {
              var stops = view.filter(function (stop) { return stop.day === d; });
              ok(stops.length >= 2, city.id + "·" + style.id + " Day " + d + " 기본 일정 2개 이상");
              ok(stops.every(function (stop) { return stop.kind === "builtin"; }), city.id + "·" + style.id + " Day " + d + " 기본 일정");
            }
            var seen = {};
            view.forEach(function (stop) {
              ok(!seen[stop.n], city.id + "·" + style.id + " 장소 이름 중복 없음: " + stop.n);
              seen[stop.n] = true;
              ok(/^[0-2]\d:[0-5]\d$/.test(stop.t), city.id + "·" + style.id + " 시간 형식: " + stop.t);
            });
          });
        });
        eq(multiCities, 17, "여러 날 도시 17곳");
        /* 당일 도시는 Day 1만 둔다 */
        ["matsuyama", "seoul", "gangneung"].forEach(function (id) {
          eq(calc.cityDayCount(id), 1, id + " 당일 1일");
          calc.COURSE_STYLES.forEach(function (style) {
            eq(calc.courseStopView(id, style.id, {}).every(function (stop) { return stop.day === 1; }), true, id + "·" + style.id + " Day 1만");
          });
        });
      }
    },
    {
      name: "[코스] 채운 Day 2·3 기본 일정도 체크 열쇠·수정·숨김·기본 되돌리기와 기존 저장본 호환이 그대로다",
      run: function (calc) {
        /* 도쿄(2박 3일) 맛집 — 기존 Day 1 열쇠(0~2)는 그대로, 새 Day 2 일정은 이어지는 번호 */
        var view = calc.courseStopView("tokyo", "food", {});
        eq(view[0].n, "도요스 시장 스시", "기존 Day 1 첫 일정 이름 유지");
        eq(view[0].key, "tokyo|food|0", "기존 Day 1 열쇠 유지");
        eq(view[2].key, "tokyo|food|2", "기존 Day 1 마지막 열쇠 유지");
        var day2 = view.filter(function (stop) { return stop.day === 2; });
        ok(day2.length >= 2, "도쿄 맛집 Day 2 기본 일정");
        eq(day2[0].key, "tokyo|food|3", "Day 2 첫 일정 열쇠는 Day 1 다음 번호");

        /* 3박 4일 도시의 기존 Day 4 열쇠(3·4)도 그대로 — 새 Day 2·3은 뒤에 붙는다 */
        var ny = calc.courseStopView("newyork", "food", {});
        eq(ny.filter(function (stop) { return stop.key === "newyork|food|3"; })[0].n, "브루클린 베이글 브런치", "뉴욕 Day 4 열쇠 유지");
        eq(ny.filter(function (stop) { return stop.key === "newyork|food|4"; })[0].n, "공항 가기 전 피자 한 조각", "뉴욕 Day 4 둘째 열쇠 유지");
        eq(ny.filter(function (stop) { return stop.day === 2; })[0].key, "newyork|food|5", "뉴욕 Day 2는 기존 다음 번호");

        /* Day 2 기본 일정을 Day 3으로 옮기고 숨긴 뒤 기본으로 되돌리기 */
        var edit = calc.applyStopEdit({}, "tokyo", "food", 3, { t: day2[0].t, n: day2[0].n, d: day2[0].d, day: 3 }, {});
        eq(edit.ok, true, "Day 2 기본 일정을 Day 3으로 수정");
        var moved = calc.courseStopView("tokyo", "food", { stopEdits: edit.map });
        ok(moved.filter(function (stop) { return stop.day === 3; }).some(function (stop) { return stop.key === "tokyo|food|3"; }), "옮긴 일정이 Day 3에 보임");
        var hidden = calc.hideStop({}, "tokyo", "food", 3);
        var hiddenView = calc.courseStopView("tokyo", "food", { stopHidden: hidden });
        eq(hiddenView.filter(function (stop) { return stop.day === 2; }).length, day2.length - 1, "Day 2 일정 숨김");
        var reset = calc.resetCourseStops({ city: "tokyo", style: "food", stopEdits: edit.map, stopHidden: hidden });
        eq(reset.changed, true, "되돌릴 것 있음");
        eq(calc.courseStopView("tokyo", "food", reset).length, view.length, "기본 일정으로 되돌리면 채운 Day 2·3 그대로");
        eq(calc.courseHasCustom("tokyo", "food", reset), false, "되돌린 뒤 흔적 없음");

        /* Day 2·3이 기본 일정으로 차 있어도 ‘＋ Day 추가’는 도시 기간 다음(Day 4)부터 붙는다 */
        var ext = calc.extendCourseDay({}, "tokyo", "food");
        eq(ext.day, 4, "도쿄 Day 4 추가");
        var state = { extraDays: ext.map, customStops: {}, stopEdits: {}, stopHidden: {} };
        eq(calc.isRemovableCourseDay("tokyo", "food", 2, state), false, "채운 Day 2는 기본 일차라 못 지움");
        eq(calc.isRemovableCourseDay("tokyo", "food", 3, state), false, "채운 Day 3은 기본 일차라 못 지움");
        eq(calc.isRemovableCourseDay("tokyo", "food", 4, state), true, "빈 Day 4는 지울 수 있음");

        /* 1박 2일 도시(부산)도 Day 2가 차 있고 빈 일차가 없다 */
        eq(calc.cityDayCount("busan"), 2, "부산 1박 2일");
        var busan = calc.courseStopView("busan", "photo", {});
        eq(calc.groupStopsByDay(busan).length, 2, "부산 Day 1·Day 2 묶음");
        ok(busan.filter(function (stop) { return stop.day === 2; }).length >= 2, "부산 Day 2 기본 일정");

        /* 기존 저장본·백업 왕복 — 저장된 값이 없어도 기본 Day 2·3이 함께 보인다 */
        var trip = calc.makeTrip({ legacy: { course: { city: "tokyo", style: "food" }, stops: { "tokyo|food|0": true } } });
        eq(Object.keys(trip.customStops).length, 0, "기존 저장본에는 직접 추가 없음");
        eq(trip.stops["tokyo|food|0"], true, "기존 Day 1 체크 유지");
        var restored = calc.normalizeTrip(JSON.parse(JSON.stringify(trip)));
        eq(calc.courseStopView(restored.course.city, restored.course.style, restored).length, view.length, "복원 뒤에도 Day 2·3 기본 일정 유지");
        var backup = calc.parseBackup(calc.buildBackup(calc.normalizeStore({ version: 2, trips: [trip] }), { now: 1797152400000 }));
        eq(backup.ok, true, "백업 읽기");
        eq(backup.store.trips[0].stops["tokyo|food|0"], true, "백업 왕복 체크 유지");
      }
    }
  ];

  if (typeof module === "object" && module.exports) {
    module.exports = tests;
  } else {
    root.TRIPKIT_TESTS = tests;
  }
})(typeof self !== "undefined" ? self : this);
