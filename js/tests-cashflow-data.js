
"use strict";

function registerCashflowDataTests(context) {
  const {assert,runTest} = context;

  function makeV4Data() {
    const data = createInitialData();
    data.schemaVersion = 4;
    delete data.cashflowRules;
    delete data.cashflowRecords;
    delete data.cashflowFamilies;
    delete data.cashflowCategories;
    delete data.cashflowCards;
    delete data.cashflowCardTotals;
    return data;
  }

  function makeRule(overrides = {}) {
    return {
      id:"rule-test-1",
      seriesId:"series-test-1",
      effectiveFrom:"2026-01",
      status:"有効",
      kind:"支出",
      itemName:"テスト食費",
      category:"食費",
      categoryId:"cfcat-支出-食費",
      familyId:CASHFLOW_COMMON_FAMILY_ID,
      paymentMethod:null,
      cardId:null,
      amount:10000,
      day:31,
      memo:"架空データ",
      createdAt:"2026-01-01T00:00:00.000Z",
      updatedAt:"2026-01-01T00:00:00.000Z",
      ...overrides
    };
  }

  function makeRecord(overrides = {}) {
    return {
      id:"record-test-1",
      kind:"支出",
      itemName:"テスト食費",
      category:"食費",
      categoryId:"cfcat-支出-食費",
      familyId:CASHFLOW_COMMON_FAMILY_ID,
      paymentMethod:null,
      cardId:null,
      amount:10000,
      date:"2026-01-31",
      type:"定期",
      seriesId:"series-test-1",
      month:"2026-01",
      cancelled:false,
      memo:"架空データ",
      createdAt:"2026-01-31T00:00:00.000Z",
      updatedAt:"2026-01-31T00:00:00.000Z",
      ...overrides
    };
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

  runTest("S15a：初期データに収支コレクションを追加",() => {
    const data = createInitialData();

    assert(data.schemaVersion === 6,"初期データのschemaVersionが6ではありません。");
    assert(Array.isArray(data.cashflowRules),"cashflowRulesが配列ではありません。");
    assert(Array.isArray(data.cashflowRecords),"cashflowRecordsが配列ではありません。");
    assert(data.cashflowRules.length === 0,"初期cashflowRulesが空ではありません。");
    assert(data.cashflowRecords.length === 0,"初期cashflowRecordsが空ではありません。");
    assert(Array.isArray(data.cashflowFamilies),"cashflowFamiliesが配列ではありません。");
    assert(Array.isArray(data.cashflowCategories),"cashflowCategoriesが配列ではありません。");
    assert(Array.isArray(data.cashflowCards),"cashflowCardsが配列ではありません。");
    assert(Array.isArray(data.cashflowCardTotals),"cashflowCardTotalsが配列ではありません。");
    validateData(data);
  });

  runTest("S15a：v4からv6への移行は既存値を保持",() => {
    const v4 = makeV4Data();
    const expected = JSON.parse(JSON.stringify(v4));
    expected.schemaVersion = 6;
    expected.cashflowRules = [];
    expected.cashflowRecords = [];
    expected.cashflowFamilies = [
      {
        id:CASHFLOW_COMMON_FAMILY_ID,
        name:"家族共通",
        sortOrder:0,
        active:true,
        isCommon:true,
        createdAt:expected.cashflowFamilies
          ? expected.cashflowFamilies[0].createdAt
          : undefined,
        updatedAt:expected.cashflowFamilies
          ? expected.cashflowFamilies[0].updatedAt
          : undefined
      }
    ];
    expected.cashflowCategories = INITIAL_CASHFLOW_CATEGORIES.map(category => ({
      ...category,
      createdAt:expected.createdAt || "2026-01-01T00:00:00.000Z",
      updatedAt:expected.updatedAt || "2026-01-01T00:00:00.000Z"
    }));
    expected.cashflowCards = [];
    expected.cashflowCardTotals = [];

    const migrated = migrateDataV4ToV5(v4);
    const migratedV6 = migrateDataV5ToV6(migrated);

    assert(migratedV6.schemaVersion === 6,"v4→v6移行されていません。");
    assert(migratedV6.cashflowRules.length === 0,"移行後のcashflowRulesが空ではありません。");
    assert(migratedV6.cashflowRecords.length === 0,"移行後のcashflowRecordsが空ではありません。");
    assert(migratedV6.cashflowFamilies.length === 1,"家族共通が1件ではありません。");
    assert(migratedV6.cashflowCategories.length === INITIAL_CASHFLOW_CATEGORIES.length,
      "初期分類が正しく追加されていません。");
    assert(Array.isArray(migratedV6.cashflowCards),"cashflowCardsがありません。");
    assert(Array.isArray(migratedV6.cashflowCardTotals),"cashflowCardTotalsがありません。");
    assert(
      JSON.stringify(
        Object.fromEntries(
          Object.entries(v4).filter(([key]) =>
            !["schemaVersion","cashflowRules","cashflowRecords",
              "cashflowFamilies","cashflowCategories",
              "cashflowCards","cashflowCardTotals"].includes(key)
          )
        )
      ) === JSON.stringify(
        Object.fromEntries(
          Object.entries(migratedV6).filter(([key]) =>
            !["schemaVersion","cashflowRules","cashflowRecords",
              "cashflowFamilies","cashflowCategories",
              "cashflowCards","cashflowCardTotals"].includes(key)
          )
        )
      ),
      "v4→v6移行で既存データが変化しています。"
    );
    assert(v4.schemaVersion === 4,"移行元データが変更されています。");
    assert(!Object.prototype.hasOwnProperty.call(v4,"cashflowRules"),
      "移行元にcashflowRulesが追加されています。");
    validateData(migratedV6);
  });

  runTest("S15a：v4の起動時移行と移行前バックアップ",() => {
    const v4 = makeV4Data();
    const rawV4 = JSON.stringify(v4);
    const storage = makeFakeStorage(rawV4);

    const migrated = loadData(storage);

    assert(migrated.schemaVersion === 6,"起動時にv6へ移行されていません。");
    assert(storage.getItem("pam2_pre_v5") === rawV4,
      "移行前のv4データがpam2_pre_v5に保存されていません。");

    const expectedV5 = migrateDataV4ToV5(v4);
    assert(
      storage.getItem("pam2_pre_v6") === JSON.stringify(expectedV5),
      "v6移行直前のv5データがpam2_pre_v6に保存されていません。"
    );
    assert(JSON.parse(storage.getItem(STORAGE_KEY)).schemaVersion === 6,
      "本体データがv6で保存されていません。");
    validateData(migrated);
  });

  runTest("S15a：v2からv6まで連続移行",() => {
    const v2 = makeV4Data();
    v2.schemaVersion = 2;
    const storage = makeFakeStorage(JSON.stringify(v2));

    const migrated = loadData(storage);

    assert(migrated.schemaVersion === 6,"v2からv6まで移行されていません。");
    assert(Array.isArray(migrated.cashflowRules),"v2移行後のcashflowRulesがありません。");
    assert(Array.isArray(migrated.cashflowRecords),"v2移行後のcashflowRecordsがありません。");
    validateData(migrated);
  });

  runTest("S15a：v3からv6まで連続移行",() => {
    const v3 = makeV4Data();
    v3.schemaVersion = 3;
    const storage = makeFakeStorage(JSON.stringify(v3));

    const migrated = loadData(storage);

    assert(migrated.schemaVersion === 6,"v3からv6まで移行されていません。");
    assert(Array.isArray(migrated.cashflowRules),"v3移行後のcashflowRulesがありません。");
    assert(Array.isArray(migrated.cashflowRecords),"v3移行後のcashflowRecordsがありません。");
    validateData(migrated);
  });

  runTest("S15a：JSON v4読み込みは移行してから検証",() => {
    const imported = prepareImportedData(makeV4Data());

    assert(imported.schemaVersion === 6,"JSON v4がv6へ移行されていません。");
    assert(imported.cashflowRules.length === 0,"JSON移行後のcashflowRulesが空ではありません。");
    assert(imported.cashflowRecords.length === 0,"JSON移行後のcashflowRecordsが空ではありません。");
    validateData(imported);
  });

  runTest("S15a：収支の日付・月・分類の固定判定",() => {
    assert(isValidCashflowMonth("2026-01"),"正しい月が無効になっています。");
    assert(!isValidCashflowMonth("2026-13"),"13月が有効になっています。");
    assert(!isValidCashflowMonth("2026-1"),"ゼロ埋めなしの月が有効になっています。");
    assert(isValidCashflowDate("2028-02-29"),"うるう日の判定に失敗しました。");
    assert(!isValidCashflowDate("2027-02-29"),"存在しない日付が有効になっています。");
    assert(getCashflowMonthFromDate("2026-04-30") === "2026-04",
      "日付から月を取り出せません。");
    assert(getCashflowMonthFromDate("2026-04-31") === null,
      "不正な日付から月が取り出されています。");
    assert(isValidCashflowKindCategory("収入","給与"),
      "収入の給与分類が有効になっていません。");
    assert(!isValidCashflowKindCategory("支出","給与"),
      "支出の給与分類が有効になっています。");
  });

  runTest("S15a：正しい定期登録・収支実績を検証",() => {
    const data = createInitialData();
    data.cashflowRules.push(makeRule());
    data.cashflowRecords.push(makeRecord());

    assert(getCashflowRuleUniqueKey(makeRule()) !== null,
      "定期登録の一意キーを作成できません。");
    assert(getCashflowRecordUniqueKey(makeRecord()) !== null,
      "定期実績の一意キーを作成できません。");
    validateData(data);
  });

  runTest("S15a：金額・日付・月・必須項目の不正を拒否",() => {
    const invalidRules = [
      makeRule({amount:-1}),
      makeRule({amount:1.5}),
      makeRule({day:0}),
      makeRule({day:32}),
      makeRule({effectiveFrom:"2026-13"}),
      makeRule({status:"無効"})
    ];

    for (const rule of invalidRules) {
      const data = createInitialData();
      data.cashflowRules.push(rule);
      assertThrows(() => validateData(data),
        "不正な定期登録を検証で拒否できません。");
    }

    const invalidRecords = [
      makeRecord({amount:-1}),
      makeRecord({amount:1.5}),
      makeRecord({date:"2026-02-30"}),
      makeRecord({month:"2026-13"}),
      makeRecord({type:"その他"})
    ];

    for (const record of invalidRecords) {
      const data = createInitialData();
      data.cashflowRecords.push(record);
      assertThrows(() => validateData(data),
        "不正な収支実績を検証で拒否できません。");
    }
  });

  runTest("S15a：kindとcategoryIdの不一致を拒否",() => {
    const ruleData = createInitialData();
    ruleData.cashflowRules.push(makeRule({
      kind:"支出",
      categoryId:"cfcat-収入-給与"
    }));
    assertThrows(() => validateData(ruleData),
      "支出に給与分類を指定した定期登録が拒否されません。");

    const recordData = createInitialData();
    recordData.cashflowRecords.push(makeRecord({
      kind:"支出",
      categoryId:"cfcat-収入-給与"
    }));
    assertThrows(() => validateData(recordData),
      "支出に給与分類を指定した実績が拒否されません。");
  });

  runTest("S15a：定期と単発のseriesId・month条件",() => {
    const invalidRecurring = createInitialData();
    invalidRecurring.cashflowRecords.push(makeRecord({
      seriesId:null
    }));
    assertThrows(() => validateData(invalidRecurring),
      "seriesIdのない定期実績が拒否されません。");

    const invalidSingle = createInitialData();
    invalidSingle.cashflowRecords.push(makeRecord({
      type:"単発",
      seriesId:"series-test-1",
      month:"2026-01"
    }));
    assertThrows(() => validateData(invalidSingle),
      "seriesIdが設定された単発実績が拒否されません。");

    const invalidMonth = createInitialData();
    invalidMonth.cashflowRecords.push(makeRecord({
      month:"2026-02"
    }));
    assertThrows(() => validateData(invalidMonth),
      "dateとmonthの不一致が拒否されません。");
  });

  runTest("S15a：取消済みを含む定期実績の重複を拒否",() => {
    const data = createInitialData();
    data.cashflowRecords.push(makeRecord());
    data.cashflowRecords.push(makeRecord({
      id:"record-test-2",
      cancelled:true
    }));

    assertThrows(() => validateData(data),
      "取消済みを含むseriesId＋monthの重複が拒否されません。");
  });

  runTest("S15a：自己診断は登録のないseriesIdを注意表示",() => {
    const data = createInitialData();
    data.cashflowRecords.push(makeRecord());

    const result = runCashflowDataSelfDiagnosis(data);

    assert(result.errors.length === 0,"正常な実績が自己診断エラーになっています。");
    assert(result.warnings.length === 1,"登録のないseriesIdが注意表示されません。");
  });

  runTest("S15a：収支共通保存はバックアップ後に本体へ1回書き込む",() => {
    const data = createInitialData();
    const raw = JSON.stringify(data);
    const storage = makeFakeStorage(raw);

    const saved = saveCashflowData(nextData => {
      nextData.cashflowRules.push(makeRule());
    },storage);

    assert(storage.getItem("pam2_pre_cashflow") === raw,
      "収支保存前のバックアップが一致しません。");
    assert(storage.writes.filter(key => key === STORAGE_KEY).length === 1,
      "本体データへの書き込みが1回ではありません。");
    assert(storage.writes[0] === "pam2_pre_cashflow",
      "本体データより先にバックアップが作成されていません。");
    assert(saved.cashflowRules.length === 1,"保存結果に定期登録がありません。");
    validateData(saved);
  });

  runTest("S15a：バックアップ保存失敗時は本体を書き換えない",() => {
    const raw = JSON.stringify(createInitialData());
    const storage = makeFakeStorage(raw,"pam2_pre_cashflow");

    assertThrows(() => saveCashflowData(nextData => {
      nextData.cashflowRules.push(makeRule());
    },storage),"バックアップ保存失敗が例外になりません。");

    assert(storage.getItem(STORAGE_KEY) === raw,
      "バックアップ失敗時に本体データが変わっています。");
    assert(storage.writes.filter(key => key === STORAGE_KEY).length === 0,
      "バックアップ失敗後に本体へ書き込みました。");
  });

  runTest("S15a：本体保存失敗時は元データを保持",() => {
    const raw = JSON.stringify(createInitialData());
    const storage = makeFakeStorage(raw,STORAGE_KEY);

    assertThrows(() => saveCashflowData(nextData => {
      nextData.cashflowRules.push(makeRule());
    },storage),"本体保存失敗が例外になりません。");

    assert(storage.getItem(STORAGE_KEY) === raw,
      "本体保存失敗時に元データが変わっています。");
    assert(storage.getItem("pam2_pre_cashflow") === raw,
      "本体保存失敗時にバックアップが残っていません。");
  });

  runTest("S17a：家族・分類の参照先不正を拒否",() => {
    const invalidFamily = createInitialData();
    invalidFamily.cashflowRules.push(makeRule({
      familyId:"cffam-missing"
    }));
    assertThrows(() => validateData(invalidFamily),
      "存在しない家族IDが拒否されません。");

    const invalidCategory = createInitialData();
    invalidCategory.cashflowRecords.push(makeRecord({
      categoryId:"cfcat-missing"
    }));
    assertThrows(() => validateData(invalidCategory),
      "存在しない分類IDが拒否されません。");
  });

  runTest("S17a：支払方法とカードIDの組み合わせを検証",() => {
    const invalidCash = createInitialData();
    invalidCash.cashflowRules.push(makeRule({
      paymentMethod:"現金",
      cardId:"card-missing"
    }));
    assertThrows(() => validateData(invalidCash),
      "現金にカードIDを設定した定期登録が拒否されません。");

    const invalidIncome = createInitialData();
    invalidIncome.cashflowRules.push(makeRule({
      kind:"収入",
      category:"給与",
      categoryId:"cfcat-収入-給与",
      paymentMethod:"現金"
    }));
    assertThrows(() => validateData(invalidIncome),
      "収入に支払方法を設定した定期登録が拒否されません。");

    const invalidMethod = createInitialData();
    invalidMethod.cashflowRecords.push(makeRecord({
      paymentMethod:"電子マネー"
    }));
    assertThrows(() => validateData(invalidMethod),
      "未定義の支払方法が拒否されません。");
  });
}
