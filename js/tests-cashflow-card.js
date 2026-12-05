"use strict";

function registerCashflowCardTests(context) {
  const {assert,runTest} = context;

  function assertThrows(callback,message) {
    let thrown = false;
    try {
      callback();
    } catch (error) {
      thrown = true;
    }
    assert(thrown,message);
  }

  function makeTotal(cardId,periodKey,totalAmount) {
    return {
      id:"cftotal-" + cardId + "-" + periodKey,
      cardId,
      periodKey,
      totalAmount,
      memo:"",
      createdAt:"2026-01-01T00:00:00.000Z",
      updatedAt:"2026-01-01T00:00:00.000Z"
    };
  }

  runTest("S17c①：締め日方式の期間定義",() => {
    const data = makeCashflowCardTestData();
    const rakuten = cashflowCardGetPeriod(
      data.cashflowCards,
      "cfcard-rakuten",
      "2026-11"
    );
    const bCard = cashflowCardGetPeriod(
      data.cashflowCards,
      "cfcard-b",
      "2026-11"
    );

    assert(rakuten.startDate === "2026-11-01" &&
      rakuten.endDate === "2026-11-30",
      "末日締めの期間が11月1日〜30日になっていません。");
    assert(rakuten.paymentDate === "2026-12-27",
      "楽天カードの引落日が2026-12-27になっていません。");
    assert(bCard.startDate === "2026-10-16" &&
      bCard.endDate === "2026-11-15",
      "15日締めの期間が10月16日〜11月15日になっていません。");
    assert(bCard.paymentDate === "2026-12-10",
      "Bカードの引落日が2026-12-10になっていません。");

    const close31 = data.cashflowCards.map(card => ({
      ...card,
      cardId:"close31",
      closeDay:31
    }));
    const feb31 = cashflowCardGetPeriod(close31,"close31","2026-02");
    const mar31 = cashflowCardGetPeriod(close31,"close31","2026-03");
    assert(feb31.startDate === "2026-02-01" &&
      feb31.endDate === "2026-02-28",
      "31日締めの2026年2月が2月1日〜28日になっていません。");
    assert(mar31.startDate === "2026-03-01" &&
      mar31.endDate === "2026-03-31",
      "31日締めの2026年3月が3月1日〜31日になっていません。");

    const close30 = data.cashflowCards.map(card => ({
      ...card,
      cardId:"close30",
      closeDay:30
    }));
    const feb30 = cashflowCardGetPeriod(close30,"close30","2026-02");
    const mar30 = cashflowCardGetPeriod(close30,"close30","2026-03");
    assert(feb30.startDate === "2026-01-31" &&
      feb30.endDate === "2026-02-28",
      "30日締めの2月が前月末から連続する期間になっていません。");
    assert(mar30.startDate === "2026-03-01" &&
      mar30.endDate === "2026-03-30",
      "30日締めの2026年3月が3月1日〜30日になっていません。");

    const leap = close31.map(card => ({
      ...card,
      effectiveFrom:"2028-01"
    }));
    const leapFeb = cashflowCardGetPeriod(leap,"close31","2028-02");
    assert(leapFeb.startDate === "2028-02-01" &&
      leapFeb.endDate === "2028-02-29",
      "うるう年の2月末日が29日になっていません。");
  });

  runTest("S17c②：引落日の月加算と末日補正",() => {
    const data = makeCashflowCardTestData();
    const endOfMonth = data.cashflowCards.map(card => ({
      ...card,
      cardId:"pay-end",
      effectiveFrom:"2026-01",
      payOffsetMonths:1,
      payDay:0
    }));
    const day31 = data.cashflowCards.map(card => ({
      ...card,
      cardId:"pay-31",
      effectiveFrom:"2026-01",
      payOffsetMonths:1,
      payDay:31
    }));

    assert(cashflowCardGetPeriod(endOfMonth,"pay-end","2026-01").paymentDate ===
      "2026-02-28",
      "末日指定の引落日が2026-02-28になっていません。");
    assert(cashflowCardGetPeriod(day31,"pay-31","2026-01").paymentDate ===
      "2026-02-28",
      "2月に存在しない31日の引落日が末日に補正されていません。");
  });

  runTest("S17c③：利用日から期間キーを求める",() => {
    const data = makeCashflowCardTestData();
    const cards = data.cashflowCards;

    assert(cashflowCardPeriodKeyForDate(cards,"cfcard-rakuten","2026-11-30") ===
      "2026-11",
      "末日締めの11月30日が11月期間になっていません。");
    assert(cashflowCardPeriodKeyForDate(cards,"cfcard-rakuten","2026-12-01") ===
      "2026-12",
      "末日締めの12月1日が12月期間になっていません。");
    assert(cashflowCardPeriodKeyForDate(cards,"cfcard-b","2026-11-15") ===
      "2026-11",
      "15日締めの11月15日が11月期間になっていません。");
    assert(cashflowCardPeriodKeyForDate(cards,"cfcard-b","2026-11-16") ===
      "2026-12",
      "15日締めの11月16日が12月期間になっていません。");
    assert(cashflowCardPeriodKeyForDate(cards,"cfcard-b","2026-10-16") ===
      "2026-11",
      "15日締めの10月16日が11月期間になっていません。");
    assert(cashflowCardPeriodKeyForDate(cards,"cfcard-b","2026-10-15") ===
      "2026-10",
      "15日締めの10月15日が10月期間になっていません。");
    assert(cashflowCardPeriodKeyForDate(cards,"cfcard-rakuten","2025-12-31") ===
      null,
      "最初の適用開始月より前の日付が期間に含まれています。");
  });

  runTest("S17c④：個別支出とその他の計算",() => {
    const data = makeCashflowCardTestData();
    data.cashflowCardTotals.push(makeTotal(
      "cfcard-rakuten",
      "2026-11",
      100000
    ));
    data.cashflowRecords = [
      makeCashflowCardTestRecord({
        id:"card-food-1",
        itemName:"架空スーパー",
        amount:15000,
        date:"2026-11-03"
      }),
      makeCashflowCardTestRecord({
        id:"card-food-2",
        itemName:"架空ガソリン",
        amount:8000,
        date:"2026-11-10"
      }),
      makeCashflowCardTestRecord({
        id:"card-food-3",
        itemName:"架空家電",
        amount:20000,
        date:"2026-11-20"
      })
    ];

    const result = cashflowCardCalculatePeriod(
      data,
      "cfcard-rakuten",
      "2026-11"
    );

    assert(result.individualTotal === 43000,
      "個別合計が43,000円になっていません。");
    assert(result.individualCount === 3,
      "個別支出の件数が3件になっていません。");
    assert(result.otherAmount === 57000,
      "その他が57,000円になっていません。");
    assert(result.status === "正常",
      "状態が正常になっていません。");
    assert(result.otherRecord.familyId === CASHFLOW_COMMON_FAMILY_ID &&
      result.otherRecord.categoryId === "cfcat-支出-その他" &&
      result.otherRecord.paymentMethod === "カード" &&
      result.otherRecord.cardId === "cfcard-rakuten" &&
      result.otherRecord.date === "2026-11-30",
      "その他の属性が仕様どおりになっていません。");
  });

  runTest("S17c⑤：追加・編集・取消・復元・削除後の再計算",() => {
    const data = makeCashflowCardTestData();
    data.cashflowCardTotals.push(makeTotal(
      "cfcard-rakuten",
      "2026-11",
      100000
    ));
    data.cashflowRecords = [
      makeCashflowCardTestRecord({
        id:"card-food-1",
        amount:15000,
        date:"2026-11-03"
      }),
      makeCashflowCardTestRecord({
        id:"card-food-2",
        amount:8000,
        date:"2026-11-10"
      }),
      makeCashflowCardTestRecord({
        id:"card-food-3",
        amount:20000,
        date:"2026-11-20"
      })
    ];

    data.cashflowRecords.push(makeCashflowCardTestRecord({
      id:"card-food-4",
      amount:10000,
      date:"2026-11-25"
    }));
    assert(cashflowCardCalculatePeriod(data,"cfcard-rakuten","2026-11").otherAmount ===
      47000,
      "10,000円の追加後、その他が47,000円になっていません。");

    data.cashflowRecords.find(record => record.id === "card-food-3").amount = 30000;
    assert(cashflowCardCalculatePeriod(data,"cfcard-rakuten","2026-11").otherAmount ===
      37000,
      "20,000円から30,000円への編集後、その他が37,000円になっていません。");

    data.cashflowRecords.find(record => record.id === "card-food-2").cancelled = true;
    assert(cashflowCardCalculatePeriod(data,"cfcard-rakuten","2026-11").otherAmount ===
      45000,
      "取消後、その他が45,000円になっていません。");

    data.cashflowRecords.find(record => record.id === "card-food-2").cancelled = false;
    assert(cashflowCardCalculatePeriod(data,"cfcard-rakuten","2026-11").otherAmount ===
      37000,
      "復元後、その他が37,000円になっていません。");

    data.cashflowRecords = data.cashflowRecords.filter(record =>
      record.id !== "card-food-4"
    );
    assert(cashflowCardCalculatePeriod(data,"cfcard-rakuten","2026-11").otherAmount ===
      47000,
      "単発記録の削除後、その他が47,000円になっていません。");
  });

  runTest("S17c⑥：超過時はその他0円で超過額を表示",() => {
    const data = makeCashflowCardTestData();
    data.cashflowCardTotals.push(makeTotal(
      "cfcard-rakuten",
      "2026-11",
      50000
    ));
    data.cashflowRecords = [
      makeCashflowCardTestRecord({id:"over-1",amount:53000})
    ];

    const over = cashflowCardCalculatePeriod(
      data,
      "cfcard-rakuten",
      "2026-11"
    );
    assert(over.otherAmount === 0 && over.overAmount === 3000 &&
      over.status === "超過",
      "総額50,000円・個別53,000円の超過計算が正しくありません。");

    data.cashflowCardTotals[0].totalAmount = 60000;
    const corrected = cashflowCardCalculatePeriod(
      data,
      "cfcard-rakuten",
      "2026-11"
    );
    assert(corrected.otherAmount === 7000 &&
      corrected.overAmount === 0 &&
      corrected.status === "正常",
      "総額60,000円への訂正後、その他7,000円になっていません。");
  });

  runTest("S17c⑦：総額未入力と0円の区別・総額保存",() => {
    const data = makeCashflowCardTestData();
    data.cashflowRecords = [
      makeCashflowCardTestRecord({id:"no-total",amount:10000})
    ];

    const missing = cashflowCardCalculatePeriod(
      data,
      "cfcard-rakuten",
      "2026-11"
    );
    assert(missing.status === "総額未入力" &&
      missing.otherAmount === null &&
      missing.individualTotal === 10000,
      "総額未入力が0円として扱われています。");

    data.cashflowCardTotals.push(makeTotal(
      "cfcard-rakuten",
      "2026-11",
      0
    ));
    data.cashflowRecords = [];
    const zero = cashflowCardCalculatePeriod(
      data,
      "cfcard-rakuten",
      "2026-11"
    );
    assert(zero.status === "正常" && zero.otherAmount === 0,
      "総額0円・個別なしが0円になっていません。");

    const storage = makeCashflowCardTestStorage(data);
    saveCashflowCardTotal(
      "cfcard-rakuten",
      "2026-11",
      100000,
      "架空の総額",
      storage
    );
    let saved = JSON.parse(storage.getItem(STORAGE_KEY));
    assert(saved.cashflowCardTotals[0].totalAmount === 100000,
      "カード総額が保存されていません。");

    saveCashflowCardTotal(
      "cfcard-rakuten",
      "2026-11",
      null,
      "",
      storage
    );
    saved = JSON.parse(storage.getItem(STORAGE_KEY));
    assert(saved.cashflowCardTotals.length === 0,
      "空欄保存で総額が未入力に戻っていません。");
  });

  runTest("S17c⑧：利用日・カード変更時の期間振り分け",() => {
    const data = makeCashflowCardTestData();
    data.cashflowCardTotals.push(
      makeTotal("cfcard-rakuten","2026-11",90000),
      makeTotal("cfcard-rakuten","2026-12",50000),
      makeTotal("cfcard-b","2026-12",50000)
    );
    const record = makeCashflowCardTestRecord({
      id:"move-record",
      amount:10000,
      date:"2026-11-30"
    });
    data.cashflowRecords = [record];

    assert(cashflowCardCalculatePeriod(data,"cfcard-rakuten","2026-11").individualTotal ===
      10000,
      "変更前の11月個別合計が10,000円になっていません。");

    record.date = "2026-12-01";
    assert(cashflowCardCalculatePeriod(data,"cfcard-rakuten","2026-11").individualTotal ===
      0 &&
      cashflowCardCalculatePeriod(data,"cfcard-rakuten","2026-12").individualTotal ===
      10000,
      "利用日を12月1日に変えた後、期間の振り分けが変わっていません。");

    record.cardId = "cfcard-b";
    record.date = "2026-11-20";
    assert(cashflowCardCalculatePeriod(data,"cfcard-b","2026-12").individualTotal ===
      10000 &&
      cashflowCardCalculatePeriod(data,"cfcard-rakuten","2026-12").individualTotal ===
      0,
      "カード変更後の個別合計がカードごとに独立していません。");
  });

  runTest("S17c⑨：適用開始前・停止後は期間なし",() => {
    const data = makeCashflowCardTestData();
    assert(cashflowCardPeriodKeyForDate(
      data.cashflowCards,
      "cfcard-rakuten",
      "2025-12-31"
    ) === null,
    "最初の適用開始月より前の日付に期間が割り当てられています。");

    data.cashflowCards.push({
      id:"cfcard-stop-2027-01",
      cardId:"cfcard-rakuten",
      effectiveFrom:"2027-01",
      status:"停止",
      name:"楽天カード",
      closeDay:0,
      payOffsetMonths:1,
      payDay:27,
      memo:"",
      createdAt:"2027-01-01T00:00:00.000Z",
      updatedAt:"2027-01-01T00:00:00.000Z"
    });

    assert(cashflowCardPeriodKeyForDate(
      data.cashflowCards,
      "cfcard-rakuten",
      "2026-12-31"
    ) === "2026-12",
    "停止前の2026-12-31が有効な期間に含まれていません。");
    assert(cashflowCardPeriodKeyForDate(
      data.cashflowCards,
      "cfcard-rakuten",
      "2027-01-01"
    ) === null,
    "停止後の2027-01-01に期間が割り当てられています。");
  });

  runTest("S17c⑩：カード設定変更の影響検査と履歴保存",() => {
    const data = makeCashflowCardTestData();
    data.cashflowRecords = [
      makeCashflowCardTestRecord({
        id:"change-check-record",
        amount:10000,
        date:"2026-12-20"
      })
    ];

    const unsafe = {
      id:"cfcard-setting-change-unsafe",
      cardId:"cfcard-rakuten",
      effectiveFrom:"2026-12",
      status:"有効",
      name:"楽天カード",
      closeDay:15,
      payOffsetMonths:1,
      payDay:27,
      memo:"",
      createdAt:"2026-12-01T00:00:00.000Z",
      updatedAt:"2026-12-01T00:00:00.000Z"
    };
    const rejected = validateCashflowCardSettingChange(data,unsafe);
    assert(!rejected.valid && rejected.changedCount === 1 &&
      rejected.firstChange.type === "個別支出",
      "既存の個別支出の期間が変わる設定変更を検出できていません。");

    const safe = {
      ...unsafe,
      id:"cfcard-setting-change-safe",
      effectiveFrom:"2027-02"
    };
    const accepted = validateCashflowCardSettingChange(data,safe);
    assert(accepted.valid,
      "既存記録のない2027-02からの締め日変更が拒否されています。");
    const february = cashflowCardGetPeriod(
      data.cashflowCards.concat([safe]),
      "cfcard-rakuten",
      "2027-02"
    );
    assert(february.startDate === "2027-02-01",
      "新設定の適用開始期間が前期間の翌日から始まっていません。");

    const nameOnly = {
      ...unsafe,
      id:"cfcard-setting-change-name",
      name:"楽天カード新名称",
      closeDay:0
    };
    assert(validateCashflowCardSettingChange(data,nameOnly).valid,
      "名称だけの変更が拒否されています。");

    const storage = makeCashflowCardTestStorage(makeCashflowCardTestData());
    let saved = saveCashflowCardSetting({
      effectiveFrom:"2026-01",
      status:"有効",
      name:"架空の新カード",
      closeDay:0,
      payOffsetMonths:1,
      payDay:27,
      memo:"架空データ"
    },storage);
    const newCardId = saved.cashflowCards.find(card =>
      card.name === "架空の新カード" &&
      card.effectiveFrom === "2026-01"
    ).cardId;
    assert(saved.cashflowCards.length === 3 &&
      saved.cashflowCards.some(card => card.cardId === newCardId),
      "新規カード設定が履歴として保存されていません。");

    saved = saveCashflowCardSetting({
      cardId:newCardId,
      effectiveFrom:"2026-02",
      status:"停止",
      name:"架空の新カード",
      closeDay:0,
      payOffsetMonths:1,
      payDay:27,
      memo:"停止"
    },storage);
    assert(saved.cashflowCards.length === 4 &&
      saved.cashflowCards.some(card =>
        card.cardId === newCardId &&
        card.effectiveFrom === "2026-02" &&
        card.status === "停止"
      ),
      "停止が新しい履歴として保存されていません。");

    saved = saveCashflowCardSetting({
      cardId:newCardId,
      effectiveFrom:"2026-03",
      status:"有効",
      name:"架空の新カード",
      closeDay:0,
      payOffsetMonths:1,
      payDay:27,
      memo:"再開"
    },storage);
    assert(saved.cashflowCards.length === 5 &&
      saved.cashflowCards.some(card =>
        card.cardId === newCardId &&
        card.effectiveFrom === "2026-03" &&
        card.status === "有効"
      ),
      "再開が新しい履歴として保存されていません。");
  });

  runTest("S17c⑳：バックアップ・本体保存の失敗で既存データを保持",() => {
    const base = makeCashflowCardTestData();
    const rawBefore = JSON.stringify(base);

    const backupFailure = makeCashflowCardTestStorage(
      base,
      "pam2_pre_cashflow"
    );
    assertThrows(() => saveCashflowCardTotal(
      "cfcard-rakuten",
      "2026-11",
      100000,
      "",
      backupFailure
    ),"バックアップ失敗がエラーになっていません。");
    assert(backupFailure.getItem(STORAGE_KEY) === rawBefore,
      "バックアップ失敗時に本体データが変わっています。");

    const mainFailure = makeCashflowCardTestStorage(
      base,
      STORAGE_KEY
    );
    assertThrows(() => saveCashflowCardTotal(
      "cfcard-rakuten",
      "2026-11",
      100000,
      "",
      mainFailure
    ),"本体保存失敗がエラーになっていません。");
    assert(mainFailure.getItem(STORAGE_KEY) === rawBefore,
      "本体保存失敗時に既存データが変わっています。");

    const cardFailure = makeCashflowCardTestStorage(
      base,
      STORAGE_KEY
    );
    assertThrows(() => saveCashflowCardSetting({
      effectiveFrom:"2026-01",
      status:"有効",
      name:"架空カード",
      closeDay:0,
      payOffsetMonths:1,
      payDay:27,
      memo:""
    },cardFailure),"カード設定の本体保存失敗がエラーになっていません。");
    assert(cardFailure.getItem(STORAGE_KEY) === rawBefore,
      "カード設定の保存失敗時に既存データが変わっています。");
  });

  runTest("S17d2⑪：月次の家族別・分類別・支払方法別の合計一致",() => {
    const data = makeCashflowCardTestData();
    const personId = "cffam-test-person";

    data.cashflowCardTotals.push(makeTotal(
      "cfcard-rakuten",
      "2026-11",
      100000
    ));

    data.cashflowRecords = [
      makeCashflowCardTestRecord({
        id:"monthly-cash",
        itemName:"架空食費",
        amount:5000,
        date:"2026-11-05",
        familyId:personId,
        category:"食費",
        categoryId:"cfcat-支出-食費",
        paymentMethod:"現金",
        cardId:null
      }),
      makeCashflowCardTestRecord({
        id:"monthly-bank",
        itemName:"架空光熱費",
        amount:12000,
        date:"2026-11-20",
        familyId:CASHFLOW_COMMON_FAMILY_ID,
        category:"光熱費",
        categoryId:"cfcat-支出-光熱費",
        paymentMethod:"口座引落",
        cardId:null
      }),
      makeCashflowCardTestRecord({
        id:"monthly-card-1",
        amount:15000,
        date:"2026-11-03"
      }),
      makeCashflowCardTestRecord({
        id:"monthly-card-2",
        amount:8000,
        date:"2026-11-10"
      }),
      makeCashflowCardTestRecord({
        id:"monthly-card-3",
        amount:20000,
        date:"2026-11-20"
      })
    ];

    const summary = calculateCashflowMonthlySummary(data,"2026-11");
    const commonFamily = summary.familyTotals.find(item =>
      item.familyId === CASHFLOW_COMMON_FAMILY_ID
    );
    const personFamily = summary.familyTotals.find(item =>
      item.familyId === personId
    );
    const payment = method => summary.paymentMethodTotals.find(item =>
      item.paymentMethod === method
    );
    const categoryTotal = summary.categories.reduce(
      (sum,item) => sum + item.amount,
      0
    );

    assert(summary.expenseTotal === 117000,
      "支出合計が117,000円になっていません。");
    assert(summary.recurringExpenseTotal === 0 &&
      summary.oneOffExpenseTotal === 60000 &&
      summary.cardUnregisteredExpenseTotal === 57000,
      "定期・単発・カード未登録分の内訳が一致していません。");
    assert(commonFamily && commonFamily.expenseTotal === 112000 &&
      personFamily && personFamily.expenseTotal === 5000,
      "家族別の合計が支出合計と一致していません。");
    assert(categoryTotal === summary.expenseTotal,
      "分類別の合計が支出合計と一致していません。");
    assert(payment("現金").amount === 5000 &&
      payment("口座引落").amount === 12000 &&
      payment("カード").amount === 100000 &&
      payment("未設定").amount === 0,
      "支払方法別の合計が支出合計と一致していません。");
  });

  runTest("S17d2⑫：個別支出とその他の計上月",() => {
    const data = makeCashflowCardTestData();
    data.cashflowCardTotals.push(makeTotal(
      "cfcard-b",
      "2026-12",
      50000
    ));
    data.cashflowRecords = [
      makeCashflowCardTestRecord({
        id:"b-card-november",
        amount:10000,
        date:"2026-11-20",
        cardId:"cfcard-b"
      })
    ];

    const november = calculateCashflowMonthlySummary(data,"2026-11");
    const december = calculateCashflowMonthlySummary(data,"2026-12");

    assert(november.expenseTotal === 10000 &&
      november.cardUnregisteredExpenseTotal === 0,
      "11月20日の個別支出が利用日の11月に計上されていません。");
    assert(december.expenseTotal === 40000 &&
      december.cardUnregisteredExpenseTotal === 40000,
      "期間終了日12月15日のその他が12月に計上されていません。");
  });

  runTest("S17d2⑬：カード代金の引落による二重計上をしない",() => {
    const data = makeCashflowCardTestData();
    data.cashflowCardTotals.push(makeTotal(
      "cfcard-rakuten",
      "2026-11",
      100000
    ));
    data.cashflowRecords = [
      makeCashflowCardTestRecord({
        id:"double-check-1",
        amount:15000,
        date:"2026-11-03"
      }),
      makeCashflowCardTestRecord({
        id:"double-check-2",
        amount:8000,
        date:"2026-11-10"
      }),
      makeCashflowCardTestRecord({
        id:"double-check-3",
        amount:20000,
        date:"2026-11-20"
      })
    ];

    const november = calculateCashflowMonthlySummary(data,"2026-11");
    const december = calculateCashflowMonthlySummary(data,"2026-12");

    assert(november.expenseTotal === 100000 &&
      november.paymentMethodTotals.find(item =>
        item.paymentMethod === "カード"
      ).amount === 100000,
      "カード利用総額が個別支出とその他の合計で1回だけ計上されていません。");
    assert(december.expenseTotal === 0,
      "カード代金の銀行引落が自動で支出に追加されています。");
    assert(data.cashflowRecords.length === 3,
      "月次集計のために保存データへ架空のその他記録が追加されています。");
  });

  runTest("S19①：年次集計の合計・月別・分類別・家族別・支払方法別",() => {
    const data = makeCashflowCardTestData();
    const personId = "cffam-test-person";

    data.cashflowCardTotals.push(makeTotal(
      "cfcard-rakuten",
      "2026-12",
      50000
    ));

    data.cashflowRecords = [
      makeCashflowCardTestRecord({
        id:"annual-income",
        kind:"収入",
        itemName:"架空給与",
        category:"給与",
        categoryId:"cfcat-収入-給与",
        familyId:personId,
        paymentMethod:"口座引落",
        cardId:null,
        amount:300000,
        date:"2026-01-10"
      }),
      makeCashflowCardTestRecord({
        id:"annual-january-cash",
        itemName:"架空1月食費",
        category:"食費",
        categoryId:"cfcat-支出-食費",
        familyId:CASHFLOW_COMMON_FAMILY_ID,
        paymentMethod:"現金",
        cardId:null,
        amount:10000,
        date:"2026-01-15"
      }),
      makeCashflowCardTestRecord({
        id:"annual-december-card",
        itemName:"架空12月カード利用",
        amount:10000,
        date:"2026-12-03"
      }),
      makeCashflowCardTestRecord({
        id:"annual-december-cash",
        itemName:"架空12月現金支出",
        category:"食費",
        categoryId:"cfcat-支出-食費",
        familyId:CASHFLOW_COMMON_FAMILY_ID,
        paymentMethod:"現金",
        cardId:null,
        amount:5000,
        date:"2026-12-10"
      })
    ];

    const summary = calculateCashflowAnnualSummary(data,2026);
    const january = summary.months[0];
    const february = summary.months[1];
    const december = summary.months[11];
    const personFamily = summary.familyTotals.find(item =>
      item.familyId === personId
    );
    const commonFamily = summary.familyTotals.find(item =>
      item.familyId === CASHFLOW_COMMON_FAMILY_ID
    );
    const payment = method => summary.paymentMethodTotals.find(item =>
      item.paymentMethod === method
    );
    const categoryTotal = summary.categories.reduce(
      (sum,item) => sum + item.amount,
      0
    );
    const familyIncomeTotal = summary.familyTotals.reduce(
      (sum,item) => sum + item.incomeTotal,
      0
    );
    const familyExpenseTotal = summary.familyTotals.reduce(
      (sum,item) => sum + item.expenseTotal,
      0
    );
    const paymentTotal = summary.paymentMethodTotals.reduce(
      (sum,item) => sum + item.amount,
      0
    );

    assert(summary.hasRecords &&
      summary.incomeTotal === 300000 &&
      summary.expenseTotal === 65000 &&
      summary.balance === 235000,
      "年次の収入300,000円・支出65,000円・差引235,000円になっていません。");
    assert(january.hasRecords &&
      january.incomeTotal === 300000 &&
      january.expenseTotal === 10000,
      "1月の収入・支出が正しく集計されていません。");
    assert(!february.hasRecords,
      "記録のない2月が記録ありとして扱われています。");
    assert(december.expenseTotal === 55000 &&
      december.cardUnregisteredExpenseTotal === 40000,
      "12月のカード未登録分40,000円を含む支出55,000円になっていません。");
    assert(categoryTotal === 65000,
      "年次の分類別合計が支出合計65,000円と一致していません。");
    assert(personFamily &&
      personFamily.incomeTotal === 300000 &&
      personFamily.expenseTotal === 0 &&
      commonFamily &&
      commonFamily.incomeTotal === 0 &&
      commonFamily.expenseTotal === 65000 &&
      familyIncomeTotal === summary.incomeTotal &&
      familyExpenseTotal === summary.expenseTotal,
      "年次の家族別合計が収入・支出合計と一致していません。");
    assert(payment("現金").amount === 15000 &&
      payment("カード").amount === 50000 &&
      paymentTotal === summary.expenseTotal,
      "年次の支払方法別合計が支出合計65,000円と一致していません。");
  });

  runTest("S17d2⑲：収支の変更で資産管理データを変更しない",() => {
    const data = makeCashflowCardTestData();
    const assetFields = [
      "snapshots",
      "holdings",
      "fxPositions",
      "loans",
      "loanSnapshots",
      "settings"
    ];
    const before = JSON.stringify(
      Object.fromEntries(assetFields.map(field => [field,data[field]]))
    );
    const storage = makeCashflowCardTestStorage(data);
    const now = "2026-12-03T00:00:00.000Z";

    saveCashflowCardSetting({
      effectiveFrom:"2027-01",
      status:"有効",
      name:"独立確認カード",
      closeDay:0,
      payOffsetMonths:1,
      payDay:27,
      memo:"架空データ"
    },storage);

    let saved = JSON.parse(storage.getItem(STORAGE_KEY));
    const newCard = saved.cashflowCards.find(card =>
      card.name === "独立確認カード"
    );

    saveCashflowCardSetting({
      cardId:newCard.cardId,
      effectiveFrom:"2027-02",
      status:"有効",
      name:"独立確認カード変更",
      closeDay:15,
      payOffsetMonths:2,
      payDay:10,
      memo:"変更"
    },storage);

    saveCashflowCardTotal(
      "cfcard-rakuten",
      "2026-11",
      100000,
      "架空総額",
      storage
    );

    saveCashflowData(nextData => {
      cashflowSettingsAdd(
        nextData,
        "family",
        "独立確認家族",
        now,
        () => "cffam-independent"
      );
      cashflowSettingsRename(
        nextData,
        "family",
        "cffam-independent",
        "独立確認家族変更",
        now
      );
      cashflowSettingsAdd(
        nextData,
        "expense",
        "独立確認分類",
        now,
        () => "cfcat-支出-独立確認"
      );
    },storage);

    saved = JSON.parse(storage.getItem(STORAGE_KEY));
    const after = JSON.stringify(
      Object.fromEntries(assetFields.map(field => [field,saved[field]]))
    );

    assert(before === after,
      "カード・家族・分類・総額の変更で資産管理データが変わっています。");
  });

  runTest("S17d2㉒：5タブの描画（現在・初期・欠けの多いデータ）",() => {
    const currentData = typeof appData !== "undefined"
      ? appData
      : createInitialData();
    const initialData = createInitialData();
    const sparseData = makeCashflowCardTestData();
    sparseData.cashflowCards = [];
    sparseData.cashflowCardTotals = [];
    sparseData.cashflowRecords = [];
    sparseData.cashflowRules = [];

    const scenarios = [
      {name:"現在データ",data:currentData},
      {name:"初期データ",data:initialData},
      {name:"カード・総額なし",data:sparseData}
    ];
    const tabs = ["monthly","list","rules","cards","settings"];
    const expectedLabels = "月次,一覧,定期,カード,設定";

    for (const scenario of scenarios) {
      for (const tab of tabs) {
        const screen = renderCashflowScreen(
          scenario.data,
          tab,
          "2026-11",
          null
        );
        const buttons = Array.from(
          screen.querySelectorAll(".cashflow-tabs button[data-tab]")
        );
        const labels = buttons.map(button => button.textContent).join(",");

        assert(labels === expectedLabels,
          scenario.name + "の" + tab + "タブで5タブが正しく描画されていません。");
      }
    }
  });
}
