"use strict";

function registerCashflowTests(context) {
  const {assert,runTest} = context;

  function makeRule(overrides = {}) {
    const rule = {
      id:"cashflow-rule-test-1",
      seriesId:"cashflow-series-test-1",
      effectiveFrom:"2026-01",
      status:"有効",
      kind:"支出",
      itemName:"架空の食費",
      category:"食費",
      categoryId:"cfcat-支出-食費",
      familyId:CASHFLOW_COMMON_FAMILY_ID,
      paymentMethod:null,
      cardId:null,
      amount:80000,
      day:5,
      memo:"架空データ",
      createdAt:"2026-01-01T00:00:00.000Z",
      updatedAt:"2026-01-01T00:00:00.000Z",
      ...overrides
    };

    if (!Object.prototype.hasOwnProperty.call(overrides,"categoryId")) {
      rule.categoryId = "cfcat-" + rule.kind + "-" + rule.category;
    }

    return rule;
  }

  function makeRecord(overrides = {}) {
    const record = {
      id:"cashflow-record-test-1",
      kind:"支出",
      itemName:"架空の食費",
      category:"食費",
      categoryId:"cfcat-支出-食費",
      familyId:CASHFLOW_COMMON_FAMILY_ID,
      paymentMethod:null,
      cardId:null,
      amount:80000,
      date:"2026-01-05",
      type:"定期",
      seriesId:"cashflow-series-test-1",
      month:"2026-01",
      cancelled:false,
      memo:"架空データ",
      createdAt:"2026-01-05T00:00:00.000Z",
      updatedAt:"2026-01-05T00:00:00.000Z",
      ...overrides
    };

    if (!Object.prototype.hasOwnProperty.call(overrides,"categoryId")) {
      record.categoryId = "cfcat-" + record.kind + "-" + record.category;
    }

    return record;
  }

  function makeData(rules = [],records = []) {
    const data = createInitialData();
    data.cashflowRules = rules;
    data.cashflowRecords = records;
    return data;
  }

  function makeFakeStorage(initialRaw,failKey = null) {
    const values = new Map([[STORAGE_KEY,initialRaw]]);
    const writes = [];

    return {
      values,
      writes,
      getItem(key) {
        return values.has(key) ? values.get(key) : null;
      },
      setItem(key,value) {
        writes.push(key);
        if (key === failKey) {
          throw new Error("テスト用の保存失敗");
        }
        values.set(key,String(value));
      }
    };
  }

  function assertThrows(callback,message) {
    let thrown = false;

    try {
      callback();
    } catch (error) {
      thrown = true;
    }

    assert(thrown,message);
  }

  function countRecords(records,seriesId) {
    return records.filter(record =>
      record.seriesId === seriesId
    ).length;
  }

  runTest("S15b①：月末日と2月のうるう年処理",() => {
    const rule = makeRule({day:31});
    const data = makeData([rule]);

    const january = generateCashflowRecords("2026-01-31",data);
    const february = generateCashflowRecords("2026-02-28",data);
    const april = generateCashflowRecords("2026-04-30",data);
    const leapFebruary = generateCashflowRecords(
      "2028-02-29",
      makeData([makeRule({
        effectiveFrom:"2028-01",
        day:31
      })])
    );

    assert(
      january.find(record => record.month === "2026-01").date === "2026-01-31",
      "1月31日の発生日が正しくありません。"
    );
    assert(
      february.find(record => record.month === "2026-02").date === "2026-02-28",
      "2026年2月の発生日が28日になっていません。"
    );
    assert(
      april.find(record => record.month === "2026-04").date === "2026-04-30",
      "4月の発生日が30日になっていません。"
    );
    assert(
      leapFebruary.find(record => record.month === "2028-02").date === "2028-02-29",
      "2028年2月の発生日が29日になっていません。"
    );
  });

  runTest("S15b②：同じ月の補完を繰り返しても重複しない",() => {
    const data = makeData([makeRule()]);
    const first = generateCashflowRecords("2026-01-10",data);

    const withFirst = makeData(
      data.cashflowRules,
      data.cashflowRecords.concat(first)
    );
    const second = generateCashflowRecords("2026-01-10",withFirst);

    const withSecond = makeData(
      withFirst.cashflowRules,
      withFirst.cashflowRecords.concat(second)
    );
    const third = generateCashflowRecords("2026-01-10",withSecond);

    assert(first.length === 1,"初回の補完で1件作成されていません。");
    assert(second.length === 0,"2回目の補完で重複が発生しています。");
    assert(third.length === 0,"3回目の補完で重複が発生しています。");
  });

  runTest("S15b③：数か月分を補完し今月の未来日を作らない",() => {
    const data = makeData([makeRule({
      day:5,
      amount:80000
    })]);

    const may10 = generateCashflowRecords("2026-05-10",data);
    const may3 = generateCashflowRecords("2026-05-03",data);

    assert(may10.length === 5,
      "5月10日時点で1〜5月の5件が作成されていません。");
    assert(may3.length === 4,
      "5月3日時点で1〜4月の4件になっていません。");
    assert(
      !may3.some(record => record.month === "2026-05"),
      "発生日が未来の5月分が作成されています。"
    );
  });

  runTest("S15b④：適用開始月から金額変更を反映し過去実績を維持",() => {
    const firstRule = makeRule({
      amount:80000,
      effectiveFrom:"2026-01"
    });
    const secondRule = makeRule({
      id:"cashflow-rule-test-2",
      amount:90000,
      effectiveFrom:"2026-03"
    });
    const data = makeData([firstRule,secondRule]);

    const generated = generateCashflowRecords("2026-05-10",data);
    const january = generated.find(record => record.month === "2026-01");
    const february = generated.find(record => record.month === "2026-02");
    const march = generated.find(record => record.month === "2026-03");
    const may = generated.find(record => record.month === "2026-05");

    assert(generated.length === 5,"1〜5月の5件が作成されていません。");
    assert(january.amount === 80000,"1月の金額が80,000円ではありません。");
    assert(february.amount === 80000,"2月の金額が80,000円ではありません。");
    assert(march.amount === 90000,"3月の金額が90,000円ではありません。");
    assert(may.amount === 90000,"5月の金額が90,000円ではありません。");

    const existingJanuary = makeRecord({
      date:"2026-01-05",
      month:"2026-01",
      amount:75000
    });
    const existingData = makeData(
      [firstRule,secondRule],
      [existingJanuary]
    );
    const afterChange = generateCashflowRecords("2026-05-10",existingData);

    assert(
      !afterChange.some(record => record.month === "2026-01"),
      "作成済みの1月分が再作成されています。"
    );
    assert(
      existingData.cashflowRecords[0].amount === 75000,
      "作成済みの1月分の金額が変更されています。"
    );
  });

  runTest("S15b⑤：停止期間は作らず再開月から再作成",() => {
    const rules = [
      makeRule({
        amount:80000,
        effectiveFrom:"2026-01"
      }),
      makeRule({
        id:"cashflow-rule-test-stop",
        status:"停止",
        effectiveFrom:"2026-04"
      }),
      makeRule({
        id:"cashflow-rule-test-restart",
        amount:70000,
        status:"有効",
        effectiveFrom:"2026-07"
      })
    ];
    const data = makeData(rules);
    const generated = generateCashflowRecords("2026-07-10",data);

    assert(
      generated.filter(record => record.month <= "2026-03").length === 3,
      "停止前の1〜3月分が残っていません。"
    );
    assert(
      !generated.some(record =>
        record.month >= "2026-04" && record.month <= "2026-06"
      ),
      "停止期間の4〜6月分が作成されています。"
    );
    assert(
      generated.find(record => record.month === "2026-07").amount === 70000,
      "再開した7月分の金額が70,000円ではありません。"
    );
  });

  runTest("S15b⑥：取消済みの記録は再作成せず集計から除外",() => {
    const cancelledRecord = makeRecord({
      cancelled:true
    });
    const data = makeData(
      [makeRule()],
      [cancelledRecord]
    );

    const generated = generateCashflowRecords("2026-01-10",data);

    assert(generated.length === 0,
      "取消済みの定期実績が再作成されています。");

    const summary = calculateCashflowMonthlySummary(data,"2026-01");
    assert(
      !JSON.stringify(summary).includes("80000"),
      "取消済みの金額が月次集計に含まれています。"
    );

    const restored = makeData(
      [makeRule()],
      [makeRecord({cancelled:false})]
    );
    const restoredSummary =
      calculateCashflowMonthlySummary(restored,"2026-01");

    assert(
      JSON.stringify(restoredSummary).includes("80000"),
      "取消を解除した金額が月次集計に戻っていません。"
    );
  });

  runTest("S15b⑦：月次集計の合計と定期割合",() => {
    const records = [
      makeRecord({
        id:"monthly-income",
        kind:"収入",
        itemName:"架空の給与",
        category:"給与",
        amount:450000,
        date:"2026-01-25",
        type:"単発",
        seriesId:null,
        month:null
      }),
      makeRecord({
        id:"monthly-recurring-expense",
        amount:182000,
        date:"2026-01-05"
      }),
      makeRecord({
        id:"monthly-oneoff-expense",
        itemName:"架空の臨時支出",
        category:"その他",
        amount:188000,
        date:"2026-01-20",
        type:"単発",
        seriesId:null,
        month:null
      })
    ];
    const data = makeData([],records);
    const summary = calculateCashflowMonthlySummary(data,"2026-01");
    const serialized = JSON.stringify(summary);

    assert(serialized.includes("450000"),
      "月次集計に収入450,000円がありません。");
    assert(serialized.includes("370000"),
      "月次集計に支出370,000円がありません。");
    assert(serialized.includes("80000"),
      "月次集計に収支差額80,000円がありません。");
    assert(serialized.includes("182000"),
      "月次集計に定期支出182,000円がありません。");
    assert(serialized.includes("188000"),
      "月次集計に単発支出188,000円がありません。");
    assert(serialized.includes("49.19"),
      "定期支出の割合49.19%がありません。");
  });

  runTest("S15b⑧：項目別累積は取消を除外し収入と支出を分ける",() => {
    const records = [
      makeRecord({
        id:"food-jan",
        amount:25000,
        date:"2026-01-05",
        month:"2026-01"
      }),
      makeRecord({
        id:"food-feb",
        amount:26000,
        date:"2026-02-05",
        month:"2026-02"
      }),
      makeRecord({
        id:"food-mar",
        amount:24000,
        date:"2026-03-05",
        month:"2026-03"
      }),
      makeRecord({
        id:"food-cancelled",
        amount:10000,
        date:"2026-03-15",
        month:"2026-03",
        cancelled:true
      })
    ];
    const data = makeData([],records);
    const cumulative = calculateCashflowCumulative(data,"2026-03");
    const serialized = JSON.stringify(cumulative);

    assert(serialized.includes("75000"),
      "累積金額75,000円がありません。");
    assert(serialized.includes("3"),
      "累積件数3件がありません。");
    assert(!serialized.includes("10000"),
      "取消済みの10,000円が累積に含まれています。");
  });

  runTest("S15b⑨：項目候補は空白を除いて照合し収入・支出を分ける",() => {
    const rules = [
      makeRule({
        itemName:"架空の食費",
        amount:30000,
        category:"食費"
      })
    ];
    const records = [
      makeRecord({
        id:"candidate-space",
        itemName:" 架空の食費 ",
        amount:25000,
        date:"2026-01-05",
        month:"2026-01"
      }),
      makeRecord({
        id:"candidate-income",
        kind:"収入",
        itemName:"架空の食費",
        category:"その他収入",
        amount:50000,
        date:"2026-01-10",
        type:"単発",
        seriesId:null,
        month:null
      })
    ];
    const data = makeData(rules,records);
    const candidates = getCashflowItemCandidates(data,"2026-01");
    const serialized = JSON.stringify(candidates);

    assert(serialized.includes("架空の食費"),
      "項目名の候補に架空の食費がありません。");
    assert(serialized.includes("30000"),
      "定期登録の前回金額が候補にありません。");
    assert(serialized.includes("25000"),
      "実績の金額が候補にありません。");
    assert(serialized.includes("50000"),
      "収入側の同名項目が候補にありません。");
  });

  runTest("S15b⑩：補完は資産管理データと入力データを変更しない",() => {
    const data = makeData([makeRule()]);
    const before = JSON.stringify(data);
    const assetBefore = JSON.stringify({
      snapshots:data.snapshots,
      holdings:data.holdings,
      fxPositions:data.fxPositions,
      loans:data.loans,
      settings:data.settings
    });

    generateCashflowRecords("2026-05-10",data);

    const assetAfter = JSON.stringify({
      snapshots:data.snapshots,
      holdings:data.holdings,
      fxPositions:data.fxPositions,
      loans:data.loans,
      settings:data.settings
    });

    assert(JSON.stringify(data) === before,
      "補完の純粋関数が入力データを変更しています。");
    assert(assetAfter === assetBefore,
      "資産管理データが変更されています。");
  });

  runTest("S15b⑪：保存不要のときは書き込みを行わない",() => {
    const data = makeData([makeRule()],[ 
      makeRecord()
    ]);
    const storage = makeFakeStorage(JSON.stringify(data));

    const result = applyCashflowAutoCompletion(
      data,
      "2026-01-10",
      storage
    );

    assert(result.createdCount === 0,
      "補完不要なのに作成件数が0ではありません。");
    assert(storage.writes.length === 0,
      "補完不要なのに保存処理が実行されています。");
  });

  runTest("S15b⑫：補完時はバックアップ後に本体へ1回保存",() => {
    const data = makeData([makeRule()]);
    const raw = JSON.stringify(data);
    const storage = makeFakeStorage(raw);

    const result = applyCashflowAutoCompletion(
      data,
      "2026-01-10",
      storage
    );

    assert(result.createdCount === 1,
      "補完で1件作成されていません。");
    assert(storage.getItem("pam2_pre_cashflow") === raw,
      "補完前データがpam2_pre_cashflowに保存されていません。");
    assert(
      storage.writes.filter(key => key === STORAGE_KEY).length === 1,
      "本体データへの書き込みが1回ではありません。"
    );
    assert(
      JSON.parse(storage.getItem(STORAGE_KEY)).cashflowRecords.length === 1,
      "補完後の実績が本体データに保存されていません。"
    );
  });

  runTest("S15b⑬：バックアップまたは本体保存失敗時は元データを維持",() => {
    const data = makeData([makeRule()]);
    const raw = JSON.stringify(data);

    const backupFailure = makeFakeStorage(
      raw,
      "pam2_pre_cashflow"
    );

    assertThrows(() => applyCashflowAutoCompletion(
      data,
      "2026-01-10",
      backupFailure
    ),"バックアップ失敗が通知されていません。");

    assert(
      backupFailure.getItem(STORAGE_KEY) === raw,
      "バックアップ失敗時に本体データが変更されています。"
    );

    const mainFailure = makeFakeStorage(raw,STORAGE_KEY);

    assertThrows(() => applyCashflowAutoCompletion(
      data,
      "2026-01-10",
      mainFailure
    ),"本体保存失敗が通知されていません。");

    assert(
      mainFailure.getItem(STORAGE_KEY) === raw,
      "本体保存失敗時に本体データが変更されています。"
    );
  });

  runTest("S17b①：家族・分類の追加と名称変更でIDを維持",() => {
    const data = createInitialData();
    const now = "2026-12-03T00:00:00.000Z";

    cashflowSettingsAdd(
      data,
      "family",
      "架空の追加家族",
      now,
      () => "family-test-1"
    );
    cashflowSettingsAdd(
      data,
      "expense",
      "架空の追加分類",
      now,
      () => "category-test-1"
    );

    const family = data.cashflowFamilies.find(item =>
      item.id === "family-test-1"
    );
    const category = data.cashflowCategories.find(item =>
      item.id === "category-test-1"
    );

    assert(family && category,"家族または分類が追加されていません。");

    cashflowSettingsRename(
      data,
      "family",
      family.id,
      "架空の変更後家族",
      now
    );
    cashflowSettingsRename(
      data,
      "expense",
      category.id,
      "架空の変更後分類",
      now
    );

    assert(family.id === "family-test-1",
      "家族の名称変更でIDが変わっています。");
    assert(category.id === "category-test-1",
      "分類の名称変更でIDが変わっています。");
    assert(family.name === "架空の変更後家族",
      "家族の名称が変更されていません。");
    assert(category.name === "架空の変更後分類",
      "分類の名称が変更されていません。");

    const root = cashflowSettingsRender(data);
    assert(root.textContent.includes("架空の変更後家族"),
      "設定画面に変更後の家族名が表示されていません。");
    assert(root.textContent.includes("架空の変更後分類"),
      "設定画面に変更後の分類名が表示されていません。");
  });

  runTest("S17b②：家族・分類の無効化と有効化",() => {
    const data = createInitialData();
    const now = "2026-12-03T00:00:00.000Z";

    cashflowSettingsAdd(
      data,
      "family",
      "架空の無効化家族",
      now,
      () => "family-toggle-test"
    );
    cashflowSettingsAdd(
      data,
      "expense",
      "架空の無効化分類",
      now,
      () => "category-toggle-test"
    );

    cashflowSettingsToggle(
      data,
      "family",
      "family-toggle-test",
      now
    );
    cashflowSettingsToggle(
      data,
      "expense",
      "category-toggle-test",
      now
    );

    assert(
      data.cashflowFamilies.find(item =>
        item.id === "family-toggle-test"
      ).active === false,
      "家族を無効化できていません。"
    );
    assert(
      data.cashflowCategories.find(item =>
        item.id === "category-toggle-test"
      ).active === false,
      "分類を無効化できていません。"
    );

    cashflowSettingsToggle(
      data,
      "family",
      "family-toggle-test",
      now
    );
    cashflowSettingsToggle(
      data,
      "expense",
      "category-toggle-test",
      now
    );

    assert(
      data.cashflowFamilies.find(item =>
        item.id === "family-toggle-test"
      ).active === true,
      "家族を再有効化できていません。"
    );
    assert(
      data.cashflowCategories.find(item =>
        item.id === "category-toggle-test"
      ).active === true,
      "分類を再有効化できていません。"
    );

    assertThrows(() => cashflowSettingsToggle(
      data,
      "family",
      CASHFLOW_COMMON_FAMILY_ID,
      now
    ),"家族共通を無効化できてしまいます。");

    const otherCategory = data.cashflowCategories.find(item =>
      item.isOther === true && item.kind === "支出"
    );
    assert(otherCategory,"支出のその他が初期データにありません。");

    assertThrows(() => cashflowSettingsToggle(
      data,
      "expense",
      otherCategory.id,
      now
    ),"支出のその他を無効化できてしまいます。");
  });

  runTest("S17b③：名称の完全一致重複を保存しない",() => {
    const data = createInitialData();
    const now = "2026-12-03T00:00:00.000Z";

    cashflowSettingsAdd(
      data,
      "family",
      "架空の重複確認",
      now,
      () => "family-duplicate-test"
    );

    assertThrows(() => cashflowSettingsAdd(
      data,
      "family",
      "架空の重複確認",
      now,
      () => "family-duplicate-test-2"
    ),"同じ名称の家族が追加できてしまいます。");

    assertThrows(() => cashflowSettingsAdd(
      data,
      "expense",
      "食費",
      now,
      () => "category-duplicate-test"
    ),"既存の支出分類と同じ名称を追加できてしまいます。");
  });

  runTest("S17b④：設定保存はバックアップ後に本体へ1回書き込む",() => {
    const data = createInitialData();
    const raw = JSON.stringify(data);
    const storage = makeFakeStorage(raw);

    const saved = cashflowSettingsSave(nextData => {
      cashflowSettingsAdd(
        nextData,
        "family",
        "架空の保存確認",
        "2026-12-03T00:00:00.000Z",
        () => "family-save-test"
      );
    },storage);

    assert(
      storage.getItem("pam2_pre_cashflow") === raw,
      "保存前のデータがpam2_pre_cashflowに複製されていません。"
    );
    assert(
      storage.writes.filter(key => key === STORAGE_KEY).length === 1,
      "本体データへの書き込みが1回ではありません。"
    );
    assert(
      saved.cashflowFamilies.some(item =>
        item.id === "family-save-test"
      ),
      "追加した家族が保存結果にありません。"
    );
  });

  runTest("S17b⑤：設定保存失敗時は本体データを維持",() => {
    const data = createInitialData();
    const raw = JSON.stringify(data);
    const storage = makeFakeStorage(
      raw,
      "pam2_pre_cashflow"
    );

    assertThrows(() => cashflowSettingsSave(nextData => {
      cashflowSettingsAdd(
        nextData,
        "family",
        "架空の保存失敗確認",
        "2026-12-03T00:00:00.000Z",
        () => "family-save-failure-test"
      );
    },storage),"バックアップ失敗が通知されていません。");

    assert(
      storage.getItem(STORAGE_KEY) === raw,
      "保存失敗時に本体データが変更されています。"
    );
  });

  runTest("S17b⑥：収支設定の変更は資産管理データに影響しない",() => {
    const data = createInitialData();
    const assetBefore = JSON.stringify({
      snapshots:data.snapshots,
      holdings:data.holdings,
      fxPositions:data.fxPositions,
      loans:data.loans,
      loanSnapshots:data.loanSnapshots,
      settings:data.settings
    });

    cashflowSettingsAdd(
      data,
      "family",
      "架空の独立性確認",
      "2026-12-03T00:00:00.000Z",
      () => "family-independence-test"
    );

    const assetAfter = JSON.stringify({
      snapshots:data.snapshots,
      holdings:data.holdings,
      fxPositions:data.fxPositions,
      loans:data.loans,
      loanSnapshots:data.loanSnapshots,
      settings:data.settings
    });

    assert(assetAfter === assetBefore,
      "収支設定の変更で資産管理データが変わっています。");
  });

  runTest("S17b⑦：家族・分類の並び順を変更",() => {
    const data = createInitialData();
    const now = "2026-12-03T00:00:00.000Z";

    cashflowSettingsAdd(
      data,
      "family",
      "架空の並び順A",
      now,
      () => "family-order-a"
    );
    cashflowSettingsAdd(
      data,
      "family",
      "架空の並び順B",
      now,
      () => "family-order-b"
    );

    const before = cashflowSettingsGetItems(data,"family");
    const beforeIndex = before.findIndex(item =>
      item.id === "family-order-b"
    );

    cashflowSettingsMove(
      data,
      "family",
      "family-order-b",
      -1,
      now
    );

    const after = cashflowSettingsGetItems(data,"family");
    const afterIndex = after.findIndex(item =>
      item.id === "family-order-b"
    );

    assert(afterIndex === beforeIndex - 1,
      "家族の並び順が変更されていません。");
  });

  runTest("S17d1①：定期補完で新項目を引き継ぎ既存記録を変更しない",() => {
    const rule = makeRule({
      familyId:"family-test-taro",
      categoryId:"category-test-food",
      paymentMethod:"カード",
      cardId:"card-test-a"
    });
    const existing = makeRecord({
      date:"2026-01-05",
      familyId:"family-test-old",
      categoryId:"category-test-old",
      paymentMethod:"現金",
      amount:70000
    });
    const before = JSON.stringify(existing);
    const created = generateCashflowRecords("2026-02-10",makeData([rule],[existing]));
    const february = created.find(record => record.month === "2026-02");

    assert(february,"2月分が補完されていません。");
    assert(february.familyId === "family-test-taro" &&
      february.categoryId === "category-test-food" &&
      february.paymentMethod === "カード" &&
      february.cardId === "card-test-a",
      "家族・分類・支払方法・カードが補完記録に引き継がれていません。");
    assert(JSON.stringify(existing) === before,
      "作成済みの記録が変更されています。");
  });

  runTest("S17d1②：期間外でも補完し、定期登録時はカード期間を検査",() => {
    const rule = makeRule({
      paymentMethod:"カード",
      cardId:"card-test-missing"
    });
    const created = generateCashflowRecords("2026-02-10",makeData([rule]));

    assert(created.length === 2 &&
      created.every(record => record.cardId === "card-test-missing"),
      "カード期間外の定期補完が作成されていません。");
    assertThrows(() => cashflowUiValidatePayment(
      {cashflowCards:[]},"支出","カード",null,"2026-01-01","2026-01"
    ),"カード未選択がエラーになりません。");
    assertThrows(() => cashflowUiValidatePayment(
      {cashflowCards:[]},"支出","カード","card-test-missing","2026-01-01","2026-01"
    ),"期間のないカードの定期登録がエラーになりません。");
  });

  runTest("S17d1③：候補選択は最新記録の家族・分類・支払方法・カードを使う",() => {
    const records = [
      makeRecord({
        date:"2026-01-05",
        familyId:"family-test-old",
        categoryId:"category-test-old",
        paymentMethod:"現金"
      }),
      makeRecord({
        date:"2026-02-05",
        familyId:"family-test-latest",
        categoryId:"category-test-latest",
        paymentMethod:"カード",
        cardId:"card-test-latest"
      })
    ];
    const candidates = getCashflowItemCandidates(makeData([],records),"2026-02");
    const candidate = candidates.find(item => item.itemName === "架空の食費");

    assert(candidate &&
      candidate.familyId === "family-test-latest" &&
      candidate.categoryId === "category-test-latest" &&
      candidate.paymentMethod === "カード" &&
      candidate.cardId === "card-test-latest",
      "最新記録の新項目が候補に反映されていません。");
  });

  const renderDatasets = [
    {
      label:"現在データ",
      data:makeData(
        [makeRule()],
        [makeRecord()]
      )
    },
    {
      label:"初期データ",
      data:createInitialData()
    },
    {
      label:"欠けの多いデータ",
      data:{
        cashflowRules:null,
        cashflowRecords:null
      }
    }
  ];
  const renderTabs = [
    {value:"monthly",label:"月次",heading:"月次収支"},
    {value:"list",label:"一覧",heading:"収支一覧"},
    {value:"rules",label:"定期",heading:"定期登録"},
    {value:"settings",label:"設定",heading:"収支設定"}
  ];

  for (const dataset of renderDatasets) {
    for (const tab of renderTabs) {
      runTest(
        "S15c・S17b：収支画面描画（" + dataset.label + "／" + tab.label + "）",
        () => {
          const root = renderCashflowScreen(
            dataset.data,
            tab.value,
            "2026-01",
            null
          );
          assert(
            root && root.textContent.includes(tab.heading),
            dataset.label + "の" + tab.label + "タブに見出しがありません。"
          );
          assert(
            root.children.length >= 2,
            dataset.label + "の" + tab.label + "タブに本文がありません。"
          );
        }
      );
    }
  }

  runTest("S18-2①：同一キーの定期登録を検索",() => {
    const first = makeRule({
      id:"s18-rule-1",
      seriesId:"s18-series-1",
      effectiveFrom:"2026-01"
    });
    const second = makeRule({
      id:"s18-rule-2",
      seriesId:"s18-series-1",
      effectiveFrom:"2026-03"
    });
    const data = makeData([first,second]);

    assert(
      cashflowFindRuleSameKey(data,"s18-series-1","2026-01").id === "s18-rule-1",
      "同じシリーズ・適用開始月の登録を取得できません。"
    );
    assert(
      cashflowFindRuleSameKey(data,"s18-series-1","2026-02") === null,
      "異なる適用開始月の登録を同一キーとして扱っています。"
    );
    assert(
      cashflowFindRuleSameKey(data,"s18-series-2","2026-01") === null,
      "異なるシリーズの登録を同一キーとして扱っています。"
    );
  });

  runTest("S18-2②：支払方法の補完対象件数と条件",() => {
    const ruleS1 = makeRule({
      id:"s18-rule-s1",
      seriesId:"S1",
      effectiveFrom:"2026-01",
      paymentMethod:"口座引落"
    });
    const ruleS2 = makeRule({
      id:"s18-rule-s2",
      seriesId:"S2",
      effectiveFrom:"2026-02",
      paymentMethod:"現金"
    });
    const records = [];

    for (const month of [
      "2026-01","2026-02","2026-03","2026-04","2026-05"
    ]) {
      records.push(makeRecord({
        id:"s18-s1-" + month,
        seriesId:"S1",
        month,
        date:month + "-05",
        cancelled:month === "2026-03"
      }));
    }

    for (const month of [
      "2026-02","2026-03","2026-04"
    ]) {
      records.push(makeRecord({
        id:"s18-s2-" + month,
        seriesId:"S2",
        month,
        date:month + "-05"
      }));
    }

    records.push(
      makeRecord({
        id:"s18-s1-already-set",
        seriesId:"S1",
        month:"2026-06",
        date:"2026-06-05",
        paymentMethod:"現金"
      }),
      makeRecord({
        id:"s18-s1-single",
        seriesId:"S1",
        month:"2026-07",
        date:"2026-07-05",
        type:"単発"
      }),
      makeRecord({
        id:"s18-other-series",
        seriesId:"S3",
        month:"2026-01",
        date:"2026-01-05"
      })
    );

    const data = makeData([ruleS1,ruleS2],records);
    const s1Plan = cashflowPlanRulePaymentBackfill(data,ruleS1);
    const s2Plan = cashflowPlanRulePaymentBackfill(data,ruleS2);
    const cardPlan = cashflowPlanRulePaymentBackfill(
      data,
      {...ruleS1,paymentMethod:"カード"}
    );
    const unsetPlan = cashflowPlanRulePaymentBackfill(
      data,
      {...ruleS1,paymentMethod:null}
    );

    assert(s1Plan.count === 5 && s1Plan.records.length === 5,
      "S1の対象件数が5件ではありません。");
    assert(s2Plan.count === 3 && s2Plan.records.length === 3,
      "S2の対象件数が3件ではありません。");
    assert(s1Plan.records.some(record => record.cancelled),
      "取消済みの定期実績が対象から除外されています。");
    assert(cardPlan.count === 0 && cardPlan.records.length === 0,
      "カードの場合に支払方法の補完対象が発生しています。");
    assert(unsetPlan.count === 0 && unsetPlan.records.length === 0,
      "支払方法未設定の場合に補完対象が発生しています。");
    assert(!s1Plan.records.some(record =>
      record.id === "s18-s1-already-set" ||
      record.id === "s18-s1-single" ||
      record.id === "s18-other-series"
    ),"対象外の実績が補完対象に含まれています。");
  });

  runTest("S18-2③：上書きはルール属性を置換しID等を維持",() => {
    const oldRule = makeRule({
      id:"s18-overwrite-original",
      seriesId:"S1",
      effectiveFrom:"2026-01",
      paymentMethod:null,
      createdAt:"2026-01-01T00:00:00.000Z",
      updatedAt:"2026-01-02T00:00:00.000Z"
    });
    const records = [
      makeRecord({
        id:"s18-overwrite-record-1",
        seriesId:"S1",
        month:"2026-01",
        date:"2026-01-05",
        updatedAt:"2026-01-05T00:00:00.000Z"
      }),
      makeRecord({
        id:"s18-overwrite-record-2",
        seriesId:"S1",
        month:"2026-02",
        date:"2026-02-05",
        cancelled:true,
        updatedAt:"2026-02-05T00:00:00.000Z"
      }),
      makeRecord({
        id:"s18-overwrite-record-3",
        seriesId:"S2",
        month:"2026-01",
        date:"2026-01-05"
      })
    ];
    const data = makeData([oldRule],records);
    const before = JSON.stringify(data);
    const recordBefore = data.cashflowRecords.map(record => ({...record}));
    const updatedAt = "2026-12-04T00:00:00.000Z";
    const incomingRule = makeRule({
      id:"s18-overwrite-new-id",
      seriesId:"S1",
      effectiveFrom:"2026-01",
      kind:"支出",
      itemName:"架空の変更後食費",
      category:"その他",
      categoryId:"cfcat-支出-その他",
      familyId:CASHFLOW_COMMON_FAMILY_ID,
      paymentMethod:"口座引落",
      cardId:null,
      amount:90000,
      day:10,
      status:"有効",
      memo:"上書き後",
      createdAt:"2026-12-04T00:00:00.000Z",
      updatedAt
    });

    const result = cashflowApplyRuleOverwrite(data,incomingRule);
    const savedRule = result.cashflowRules[0];

    assert(savedRule.id === oldRule.id &&
      savedRule.seriesId === oldRule.seriesId &&
      savedRule.effectiveFrom === oldRule.effectiveFrom &&
      savedRule.createdAt === oldRule.createdAt,
      "ルールのID・シリーズ・適用開始月・作成日時が維持されていません。");
    assert(savedRule.updatedAt === updatedAt &&
      savedRule.itemName === incomingRule.itemName &&
      savedRule.category === incomingRule.category &&
      savedRule.categoryId === incomingRule.categoryId &&
      savedRule.familyId === incomingRule.familyId &&
      savedRule.paymentMethod === incomingRule.paymentMethod &&
      savedRule.cardId === incomingRule.cardId &&
      savedRule.amount === incomingRule.amount &&
      savedRule.day === incomingRule.day &&
      savedRule.status === incomingRule.status &&
      savedRule.memo === incomingRule.memo,
      "上書き対象のルール属性が新しい内容に置き換わっていません。");

    for (let i=0;i<result.cashflowRecords.length;i+=1) {
      const after = result.cashflowRecords[i];
      const beforeRecord = recordBefore[i];

      if (beforeRecord.seriesId === "S1") {
        assert(after.paymentMethod === "口座引落",
          "対象の定期実績の支払方法が更新されていません。");
        const comparable = {...after,paymentMethod:beforeRecord.paymentMethod};
        assert(JSON.stringify(comparable) === JSON.stringify(beforeRecord),
          "対象実績の支払方法以外の項目が変更されています。");
      } else {
        assert(JSON.stringify(after) === JSON.stringify(beforeRecord),
          "対象外の実績が変更されています。");
      }
    }

    assert(result.cashflowRecords[1].cancelled === true,
      "取消済みの実績状態が維持されていません。");
    assert(JSON.stringify(data) === before,
      "上書き処理が入力データを変更しています。");
  });

  runTest("S18-2④：上書き保存はバックアップ後に本体へ1回書き込む",() => {
    const oldRule = makeRule({
      id:"s18-save-rule",
      seriesId:"S1",
      effectiveFrom:"2026-01",
      paymentMethod:null
    });
    const records = [
      makeRecord({
        id:"s18-save-record-1",
        seriesId:"S1",
        month:"2026-01",
        date:"2026-01-05"
      }),
      makeRecord({
        id:"s18-save-record-2",
        seriesId:"S1",
        month:"2026-02",
        date:"2026-02-05",
        cancelled:true
      })
    ];
    const data = makeData([oldRule],records);
    const raw = JSON.stringify(data);
    const storage = makeFakeStorage(raw);
    const incomingRule = makeRule({
      id:"s18-save-new-id",
      seriesId:"S1",
      effectiveFrom:"2026-01",
      paymentMethod:"現金",
      updatedAt:"2026-12-04T00:00:00.000Z"
    });

    const saved = saveCashflowData(nextData => {
      Object.assign(
        nextData,
        cashflowApplyRuleOverwrite(nextData,incomingRule)
      );
    },storage);

    validateData(saved);

    assert(storage.getItem("pam2_pre_cashflow") === raw,
      "上書き前のデータがpam2_pre_cashflowに保存されていません。");
    assert(storage.writes.filter(key => key === STORAGE_KEY).length === 1,
      "本体データへの書き込みが1回ではありません。");
    assert(storage.writes.filter(key => key === "pam2_pre_cashflow").length === 1,
      "バックアップへの書き込みが1回ではありません。");
    assert(saved.cashflowRules[0].id === oldRule.id &&
      saved.cashflowRecords.every(record =>
        record.paymentMethod === "現金"
      ),
      "ルールと対象実績が同時に保存されていません。");

    const assetFields = [
      "accounts",
      "snapshots",
      "holdings",
      "fxPositions",
      "fxRates",
      "fxSwapLedger",
      "loans",
      "loanSnapshots",
      "contributionPlans",
      "contributions",
      "saleChecks",
      "settings"
    ];
    for (const field of assetFields) {
      assert(
        JSON.stringify(saved[field]) === JSON.stringify(data[field]),
        field + "が上書き保存で変更されています。"
      );
    }

    const beforeSummary = calculateCashflowMonthlySummary(data,"2026-01");
    const afterSummary = calculateCashflowMonthlySummary(saved,"2026-01");
    assert(beforeSummary.expenseTotal === afterSummary.expenseTotal &&
      beforeSummary.incomeTotal === afterSummary.incomeTotal &&
      beforeSummary.balance === afterSummary.balance &&
      JSON.stringify(beforeSummary.categories) ===
        JSON.stringify(afterSummary.categories),
      "支払方法の更新で金額集計が変わっています。");
  });

  runTest("S18-2⑤：バックアップ失敗・本体保存失敗時に元データを維持",() => {
    const oldRule = makeRule({
      id:"s18-failure-rule",
      seriesId:"S1",
      effectiveFrom:"2026-01",
      paymentMethod:null
    });
    const data = makeData([oldRule],[
      makeRecord({
        id:"s18-failure-record",
        seriesId:"S1",
        month:"2026-01",
        date:"2026-01-05"
      })
    ]);
    const raw = JSON.stringify(data);
    const incomingRule = makeRule({
      id:"s18-failure-new-id",
      seriesId:"S1",
      effectiveFrom:"2026-01",
      paymentMethod:"口座引落",
      updatedAt:"2026-12-04T00:00:00.000Z"
    });
    const update = nextData => {
      Object.assign(
        nextData,
        cashflowApplyRuleOverwrite(nextData,incomingRule)
      );
    };

    const backupFailure = makeFakeStorage(
      raw,
      "pam2_pre_cashflow"
    );
    assertThrows(() => saveCashflowData(update,backupFailure),
      "バックアップ失敗がエラーになっていません。");
    assert(backupFailure.getItem(STORAGE_KEY) === raw,
      "バックアップ失敗時に本体データが変更されています。");

    const mainFailure = makeFakeStorage(raw,STORAGE_KEY);
    assertThrows(() => saveCashflowData(update,mainFailure),
      "本体保存失敗がエラーになっていません。");
    assert(mainFailure.getItem(STORAGE_KEY) === raw,
      "本体保存失敗時に本体データが変更されています。");
  });

  runTest("S18-2⑥：初期データ・現在データで検索と対象計画が安全に動く",() => {
    const initialData = createInitialData();
    const initialBefore = JSON.stringify(initialData);
    const initialRule = makeRule({
      seriesId:"initial-test-series",
      effectiveFrom:"2026-01",
      paymentMethod:"口座引落"
    });

    assert(
      cashflowFindRuleSameKey(
        initialData,
        initialRule.seriesId,
        initialRule.effectiveFrom
      ) === null,
      "初期データに存在しない定期登録が見つかっています。"
    );
    assert(
      cashflowPlanRulePaymentBackfill(initialData,initialRule).count === 0,
      "初期データに存在しない実績が補完対象になっています。"
    );
    validateData(initialData);
    assert(JSON.stringify(initialData) === initialBefore,
      "初期データの検索・対象計画でデータが変更されています。");

    const currentData = typeof appData !== "undefined" && appData
      ? appData
      : initialData;
    const currentBefore = JSON.stringify(currentData);
    const currentRule = currentData.cashflowRules[0] || initialRule;

    cashflowFindRuleSameKey(
      currentData,
      currentRule.seriesId,
      currentRule.effectiveFrom
    );
    cashflowPlanRulePaymentBackfill(currentData,{
      ...currentRule,
      paymentMethod:"口座引落"
    });
    validateData(currentData);

    assert(JSON.stringify(currentData) === currentBefore,
      "現在データの検索・対象計画でデータが変更されています。");
  });
}
