"use strict";

function runAllTests() {
  const results = [];

  function assert(condition,message) {
    if (!condition) {
      throw new Error(message);
    }
  }

  function runTest(name,testFunction) {
    try {
      testFunction();
      results.push({name,success:true,message:"合格"});
    } catch (error) {
      let diagnostic = "";

      if (name === "S5a追補：建玉フォーム（新規）の描画" ||
          name === "S5a追補：建玉フォーム（編集）の保存値描画") {
        const descriptor = Object.getOwnPropertyDescriptor(
          globalThis,
          "appData"
        );
        const descriptorText = descriptor
          ? "configurable=" + descriptor.configurable +
            ", writable=" +
              ("writable" in descriptor ? descriptor.writable : "accessor") +
            ", valueType=" +
              ("value" in descriptor ? typeof descriptor.value : "accessor")
          : "なし";
        const runner = document.body &&
          document.body.dataset.testRunner === "true"
            ? "test.html"
            : "アプリ内";
        diagnostic = " / 診断：" + runner +
          "、typeof appData=" + typeof appData +
          "、typeof globalThis.appData=" + typeof globalThis.appData +
          "、globalThis.appData属性={" + descriptorText + "}";
      }

      results.push({
        name,
        success:false,
        message:(error && error.name ? error.name : "Error") + ": " +
          (error && error.message ? error.message : String(error)) +
          (error && error.stack ? "\n" + error.stack : "") + diagnostic
      });
    }
  }

  function makeAccount(id,name,type,category) {
    return {
      id,
      name,
      type,
      category,
      sortOrder:0,
      memo:"",
      lossCutRatio:null,
      marginRatePct:null,
      fieldLabels:{
        value:null,
        effectivePrincipal:null,
        pnl:null,
        swapTotal:null
      },
      autoCalc:null,
      createdAt:"2026-01-01T00:00:00.000Z",
      updatedAt:"2026-01-01T00:00:00.000Z"
    };
  }

  function makeSnapshot(
    id,accountId,asOfDate,recordedAt,value,extra = {}
  ) {
    return {
      id,
      accountId,
      asOfDate,
      recordedAt,
      value,
      cumulativeInvested:null,
      effectivePrincipal:null,
      pnl:null,
      realizedPnlTotal:null,
      memo:"",
      ...extra
    };
  }

  function makeFxOcrRateMockStorage(failKey = null) {
    let mainRaw = JSON.stringify(createInitialData());
    const backups = {};

    return {
      getItem(key) {
        if (key === STORAGE_KEY) return mainRaw;
        return Object.prototype.hasOwnProperty.call(backups,key)
          ? backups[key]
          : null;
      },
      setItem(key,value) {
        if (key === failKey) {
          throw new Error("模擬保存失敗");
        }
        if (key === STORAGE_KEY) {
          mainRaw = String(value);
        } else {
          backups[key] = String(value);
        }
      }
    };
  }

  const context = {
    assert,
    runTest,
    makeAccount,
    makeSnapshot
  };

  registerMigrationTests(context);
  registerCashflowDataTests(context);
  registerCashflowTests(context);
  registerSummaryTests(context);
  registerInputTests(context);
  registerBulkTests(context);
  registerBulkSwapTests(context);
  registerChartTests(context);
  registerChartUiTests(context);
  registerHoldingsTests(context);
  registerFxTests(context);
  registerFxSettlementTests(context);
  registerFxSettlementSimulationTests(context);
  registerFxSwapAllocationTests(context);
  registerFxSwapEstimateTests(context);

  runTest("A-2b：建玉確認前は第2段階へ進めない",() => {
    const state = createFxOcrRateReviewState();

    assert(state.step === 1,
      "初期段階が第1段階になっていません。");
    assert(canProceedFxOcrRateReview(state) === false,
      "建玉確認前に第2段階へ進める状態です。");

    assert(confirmFxOcrRateReviewPositions(state) === true,
      "建玉確認を完了できませんでした。");
    assert(state.step === 2,
      "確認後に第2段階へ進んでいません。");
    assert(canProceedFxOcrRateReview(state) === true,
      "建玉確認後に第2段階へ進める状態になっていません。");
  });

  runTest("A-2b：バックアップ失敗時は本体を書かない",() => {
    const storage = makeFxOcrRateMockStorage("pam2_pre_bulk");
    const original = storage.getItem(STORAGE_KEY);
    const data = JSON.parse(original);
    const account = data.accounts.find(item => item.type === "fx");

    assert(account !== undefined,"テスト用FX口座がありません。");

    let thrown = false;
    try {
      saveFxOcrRateUpdates([{
        accountId:account.id,
        pair:"TRY/JPY",
        rate:3.1431,
        asOfDate:"2026-12-10"
      }],storage);
    } catch (error) {
      thrown = true;
    }

    assert(thrown,"バックアップ失敗が検出されていません。");
    assert(storage.getItem(STORAGE_KEY) === original,
      "バックアップ失敗時に本体データが変更されています。");
    assert(storage.getItem("pam2_pre_bulk") === null,
      "バックアップ失敗時にバックアップが作成されています。");
  });

  runTest("A-2b：本体保存失敗時は本体の値を維持",() => {
    const storage = makeFxOcrRateMockStorage(STORAGE_KEY);
    const original = storage.getItem(STORAGE_KEY);
    const data = JSON.parse(original);
    const account = data.accounts.find(item => item.type === "fx");

    assert(account !== undefined,"テスト用FX口座がありません。");

    let thrown = false;
    try {
      saveFxOcrRateUpdates([{
        accountId:account.id,
        pair:"TRY/JPY",
        rate:3.1431,
        asOfDate:"2026-12-10"
      }],storage);
    } catch (error) {
      thrown = true;
    }

    assert(thrown,"本体保存失敗が検出されていません。");
    assert(storage.getItem(STORAGE_KEY) === original,
      "本体保存失敗時に本体データが変更されています。");
    assert(storage.getItem("pam2_pre_bulk") === original,
      "本体保存失敗時に元データのバックアップが残っていません。");
  });

  runTest("A-2b：正常時はfxRatesだけを反映",() => {
    const storage = makeFxOcrRateMockStorage();
    const original = storage.getItem(STORAGE_KEY);
    const originalData = JSON.parse(original);
    const account = originalData.accounts.find(item => item.type === "fx");

    assert(account !== undefined,"テスト用FX口座がありません。");

    const saved = saveFxOcrRateUpdates([{
      accountId:account.id,
      pair:"TRY/JPY",
      rate:3.1431,
      asOfDate:"2026-12-10"
    }],storage,{
      recordedAt:"2026-12-16T00:00:00.000Z"
    });

    const storedRaw = storage.getItem(STORAGE_KEY);
    const stored = JSON.parse(storedRaw);
    const backup = storage.getItem("pam2_pre_bulk");

    assert(backup === original,
      "正常保存時に変更前データがバックアップされていません。");

    const rate = stored.fxRates.find(item =>
      item.accountId === account.id && item.pair === "TRY/JPY"
    );

    assert(rate !== undefined,"FX評価レートが保存されていません。");
    assert(rate.rate === 3.1431,
      "保存されたレートが3.1431ではありません。");
    assert(rate.asOfDate === "2026-12-10",
      "保存された対象日が一致しません。");

    const originalWithoutRates = {...originalData};
    const storedWithoutRates = {...stored};
    delete originalWithoutRates.fxRates;
    delete storedWithoutRates.fxRates;

    assert(
      JSON.stringify(storedWithoutRates) ===
        JSON.stringify(originalWithoutRates),
      "fxRates以外の保存データが変更されています。"
    );
    assert(JSON.stringify(saved) === storedRaw,
      "戻り値と保存データが一致していません。");
    validateData(stored);
  });

  runTest("C-2b：対象日nullの既存レートを更新しid・createdAtを保持",() => {
    const data = createInitialData();
    const account = data.accounts.find(item => item.type === "fx");

    assert(account !== undefined,"テスト用FX口座がありません。");

    const existingRate = {
      id:"c2b-existing-rate",
      accountId:account.id,
      pair:"TRY/JPY",
      rate:null,
      asOfDate:null,
      createdAt:"2026-11-01T00:00:00.000Z",
      updatedAt:"2026-11-01T00:00:00.000Z",
      memo:"保持確認"
    };

    data.fxRates = [existingRate];

    const original = JSON.stringify(data);
    const originalWithoutRates = {...data};
    delete originalWithoutRates.fxRates;

    const storageMap = new Map([[STORAGE_KEY,original]]);
    const fakeStorage = {
      getItem(key) {
        return storageMap.has(key) ? storageMap.get(key) : null;
      },
      setItem(key,value) {
        storageMap.set(key,String(value));
      }
    };

    saveFxOcrRateUpdates([{
      accountId:account.id,
      pair:"TRY/JPY",
      rate:3.1431,
      asOfDate:"2026-12-10"
    }],fakeStorage,{
      recordedAt:"2026-12-16T00:00:00.000Z"
    });

    const storedRaw = fakeStorage.getItem(STORAGE_KEY);
    const stored = JSON.parse(storedRaw);
    const updatedRate = stored.fxRates.find(item =>
      item.accountId === account.id && item.pair === "TRY/JPY"
    );

    assert(updatedRate !== undefined,"既存FX評価レートが見つかりません。");
    assert(updatedRate.id === existingRate.id,
      "既存レートのidが保持されていません。");
    assert(updatedRate.createdAt === existingRate.createdAt,
      "既存レートのcreatedAtが保持されていません。");
    assert(updatedRate.rate === 3.1431,
      "既存レートのrateが更新されていません。");
    assert(updatedRate.asOfDate === "2026-12-10",
      "既存レートのasOfDateが更新されていません。");
    assert(updatedRate.updatedAt === "2026-12-16T00:00:00.000Z",
      "既存レートのupdatedAtが更新されていません。");
    assert(updatedRate.memo === "保持確認",
      "既存レートのその他の項目が保持されていません。");

    const expectedRate = {
      ...existingRate,
      rate:3.1431,
      asOfDate:"2026-12-10",
      updatedAt:"2026-12-16T00:00:00.000Z"
    };

    assert(
      JSON.stringify(updatedRate) === JSON.stringify(expectedRate),
      "既存レートの更新対象外の項目が変更されています。"
    );

    const storedWithoutRates = {...stored};
    delete storedWithoutRates.fxRates;

    assert(
      JSON.stringify(storedWithoutRates) ===
        JSON.stringify(originalWithoutRates),
      "fxRates以外の保存データが変更されています。"
    );
    assert(fakeStorage.getItem("pam2_pre_bulk") === original,
      "変更前データのバックアップが保存されていません。");
    validateData(stored);
  });

  registerFxPositionBatchTests(context);
  registerLoanTests(context);
  registerSnapshotEditTests(context);
  registerOcrTests(context);
  registerStockOcrTests(context);
  registerStockOcrComparisonTests(context);
  registerCryptoOcrTests(context);
  registerStockOcrRenderTests(context);
  registerStockOcrStateTests(context);
  registerBulkOcrRenderTests(context);
  registerContributionTests(context);
  registerContributionRenderTests(context);
  registerSaleCheckTests(context);
  registerSaleCheckRenderTests(context);
  registerCashflowCardTests(context);
  registerHistoryEditS20Tests(context);
  registerStorageDiagnosticsTests(context);
  registerStorageQuotaTests(context);

  return results;
}

function registerBulkSwapTests(context) {
  const {assert,runTest} = context;

  runTest("S12a⑩：FX累計スワップの数値入力と保存",() => {
    const data = createInitialData();
    const tsv = [
      "対象日\t口座名\t総資産\t有効元本\t評価損益\t累積確定損益\t現金\tメモ\t累計スワップ",
      "2026-11-05\tLIGHT FX\t1012245\t1000000\t-100\t200\t100000\tテスト\t12345"
    ].join("\n");

    const parsed = parseBulkImportTsv(tsv);
    assert(parsed.error === null,"FX累計スワップのTSV解析に失敗しました。");

    const rows = classifyBulkImportRows(
      parsed.rows,
      data.accounts,
      data.snapshots
    );

    assert(rows[0].status === "planned",
      "FXの累計スワップ数値が取込予定になっていません。");
    assert(rows[0].swapTotal === 12345,
      "FX累計スワップ数値が12345として解析されていません。");

    const rawBefore = JSON.stringify(data);
    const storageMap = new Map([[STORAGE_KEY,rawBefore]]);
    const fakeStorage = {
      getItem(key) {
        return storageMap.has(key) ? storageMap.get(key) : null;
      },
      setItem(key,value) {
        storageMap.set(key,String(value));
      }
    };

    const saved = saveBulkImportRows(
      data,
      rows,
      fakeStorage,
      {
        recordedAt:"2026-11-13T10:00:00.000Z",
        idFactory:() => "bulk-swap-numeric"
      }
    );

    assert(saved.addedCount === 1,"FX履歴が1件保存されていません。");

    const snapshot = saved.data.snapshots.find(
      item => item.id === "bulk-swap-numeric"
    );
    assert(snapshot.swapTotal === 12345,
      "累計スワップ12345が保存データに反映されていません。");
    validateData(saved.data);
  });

  runTest("S12a⑪：FX累計スワップの空欄",() => {
    const data = createInitialData();
    const tsv = [
      "対象日\t口座名\t総資産\t有効元本\t評価損益\t累積確定損益\t現金\tメモ\t累計スワップ",
      "2026-11-05\tLIGHT FX\t5000000\t1000000\t-100\t200\t100000\tテスト\t"
    ].join("\n");

    const parsed = parseBulkImportTsv(tsv);
    assert(parsed.error === null,"空欄のTSV解析に失敗しました。");

    const rows = classifyBulkImportRows(
      parsed.rows,
      data.accounts,
      data.snapshots
    );

    assert(rows[0].status === "planned",
      "FX累計スワップの空欄が取込予定になっていません。");
    assert(rows[0].swapTotal === null,
      "FX累計スワップの空欄がnullになっていません。");
  });

  runTest("S12a⑫：FX累計スワップの不正値",() => {
    const data = createInitialData();
    const tsv = [
      "対象日\t口座名\t総資産\t有効元本\t評価損益\t累積確定損益\t現金\tメモ\t累計スワップ",
      "2026-11-05\tLIGHT FX\t5000000\t1000000\t-100\t200\t100000\tテスト\tabc"
    ].join("\n");

    const parsed = parseBulkImportTsv(tsv);
    assert(parsed.error === null,"不正値テストのTSV解析自体が失敗しました。");

    const rows = classifyBulkImportRows(
      parsed.rows,
      data.accounts,
      data.snapshots
    );

    assert(rows[0].status === "error",
      "FX累計スワップの不正値がエラーになっていません。");
  });

  runTest("S12a⑬：銀行口座の累計スワップ入力制限",() => {
    const data = createInitialData();
    const tsv = [
      "対象日\t口座名\t総資産\t有効元本\t評価損益\t累積確定損益\t現金\tメモ\t累計スワップ",
      "2026-11-05\tUFJ1\t100000\t\t\t\t100000\tテスト\t100"
    ].join("\n");

    const parsed = parseBulkImportTsv(tsv);
    assert(parsed.error === null,"銀行口座テストのTSV解析に失敗しました。");

    const rows = classifyBulkImportRows(
      parsed.rows,
      data.accounts,
      data.snapshots
    );

    assert(rows[0].status === "error",
      "銀行口座の累計スワップ入力がエラーになっていません。");
  });

  runTest("S12a⑭：証券口座など非FX口座の累計スワップ入力制限",() => {
    const data = createInitialData();
    const account = data.accounts.find(
      item => item.name === "楽天証券"
    );

    assert(account !== undefined,"テスト対象の楽天証券口座がありません。");

    const tsv = [
      "対象日\t口座名\t総資産\t有効元本\t評価損益\t累積確定損益\t現金\tメモ\t累計スワップ",
      "2026-11-05\t楽天証券\t1000000\t800000\t200000\t\t\tテスト\t100"
    ].join("\n");

    const parsed = parseBulkImportTsv(tsv);
    assert(parsed.error === null,"証券口座テストのTSV解析に失敗しました。");

    const rows = classifyBulkImportRows(
      parsed.rows,
      data.accounts,
      data.snapshots
    );

    assert(rows[0].status === "error",
      "非FX口座の累計スワップ入力がエラーになっていません。");
  });

  runTest("S12a⑮：従来の8列TSVとの互換性",() => {
    const data = createInitialData();
    const tsv = [
      "対象日\t口座名\t総資産\t有効元本\t評価損益\t累積確定損益\t現金\tメモ",
      "2026-11-05\tLIGHT FX\t5000000\t1000000\t-100\t200\t100000\t従来形式"
    ].join("\n");

    const parsed = parseBulkImportTsv(tsv);
    assert(parsed.error === null,"従来8列TSVの解析に失敗しました。");
    assert(parsed.rows.length === 1,"従来8列TSVが1行に展開されていません。");

    const rows = classifyBulkImportRows(
      parsed.rows,
      data.accounts,
      data.snapshots
    );

    assert(rows[0].status === "planned",
      "従来8列TSVが取込予定になっていません。");
    assert(rows[0].memo === "従来形式",
      "従来8列TSVのメモが保持されていません。");
    assert(rows[0].swapTotal === null,
      "従来8列TSVの累計スワップがnullになっていません。");
  });

  runTest("S12a⑯：10列以上のTSVをエラーにする",() => {
    const tsv =
      "2026-11-05\tLIGHT FX\t5000000\t1000000\t-100\t200\t100000\tテスト\t12345\t余分";

    const parsed = parseBulkImportTsv(tsv);
    assert(parsed.error === null,
      "10列TSVの行解析自体が失敗しました。");

    const data = createInitialData();
    const rows = classifyBulkImportRows(
      parsed.rows,
      data.accounts,
      data.snapshots
    );

    assert(rows.length === 1,
      "10列TSVが1行として解析されていません。");
    assert(rows[0].status === "error",
      "10列のTSVが行単位のエラーになっていません。");
    assert(rows[0].reasons.includes("列が9列を超えています。"),
      "10列目が余分な列として検出されていません。");
  });
}

function registerStorageDiagnosticsTests(context) {
  const {assert,runTest} = context;

  runTest("D1：容量診断の文字数・UTF-8バイト数",() => {
    const result = calculateLocalStorageDiagnostics([
      {key:"pam2",value:"日本😀"},
      {key:"pam2_pre_crypto_ocr",value:""},
      {key:"memo",value:"abc"},
      {key:"pam2_pre_old",value:"あ"},
      {key:"large",value:"x".repeat(10000)}
    ]);

    assert(result.total.keyCount === 5,
      "全キー数が5件になっていません。");
    assert(result.total.characterCount === 10008,
      "全体の文字数が10008になっていません。");
    assert(result.total.utf8ByteCount === 10016,
      "全体のUTF-8バイト数が10016になっていません。");

    assert(result.application.keyCount === 3,
      "アプリ関連キー数が3件になっていません。");
    assert(result.application.characterCount === 5,
      "アプリ関連キーの文字数が5になっていません。");
    assert(result.application.utf8ByteCount === 13,
      "アプリ関連キーのUTF-8バイト数が13になっていません。");
  });

  runTest("D1：容量診断の並び順と暗号資産OCRバックアップ検出",() => {
    const result = calculateLocalStorageDiagnostics([
      {key:"pam2",value:"日本😀"},
      {key:"pam2_pre_crypto_ocr",value:""},
      {key:"memo",value:"abc"},
      {key:"pam2_pre_old",value:"あ"},
      {key:"large",value:"x".repeat(10000)}
    ]);

    assert(result.items[0].key === "large",
      "最大サイズのキーが先頭になっていません。");
    assert(result.items[1].key === "pam2",
      "2番目のキーがpam2になっていません。");
    assert(result.items[result.items.length - 1].key ===
      "pam2_pre_crypto_ocr",
      "空の暗号資産OCRバックアップが末尾になっていません。");
    assert(result.hasCryptoOcrBackup === true,
      "暗号資産OCRバックアップキーが検出されていません。");
  });

  runTest("D1：容量診断で元データを変更しない",() => {
    const entries = [
      {key:"pam2",value:"日本😀"},
      {key:"memo",value:"abc"}
    ];
    const before = JSON.stringify(entries);

    calculateLocalStorageDiagnostics(entries);

    assert(JSON.stringify(entries) === before,
      "容量診断によって入力データが変更されています。");
  });

  runTest("D1：localStorage読み取り診断は読み取り専用",() => {
    const storageMap = new Map([
      ["pam2","仮"],
      ["pam2_pre_crypto_ocr","😀"]
    ]);
    const before = JSON.stringify(Array.from(storageMap.entries()));

    const fakeStorage = {
      get length() {
        return storageMap.size;
      },
      key(index) {
        return Array.from(storageMap.keys())[index] ?? null;
      },
      getItem(key) {
        return storageMap.has(key) ? storageMap.get(key) : null;
      }
    };

    const result = readLocalStorageDiagnostics(fakeStorage);

    assert(result.total.keyCount === 2,
      "読み取り対象のキー数が2件になっていません。");
    assert(result.total.characterCount === 3,
      "読み取り対象の文字数が3になっていません。");
    assert(result.total.utf8ByteCount === 7,
      "読み取り対象のUTF-8バイト数が7になっていません。");
    assert(result.hasCryptoOcrBackup === true,
      "暗号資産OCRバックアップキーが検出されていません。");
    assert(JSON.stringify(Array.from(storageMap.entries())) === before,
      "読み取り診断によって保存データが変更されています。");
  });

  runTest("D1：診断中にキーが読み取れない場合はエラー",() => {
    const fakeStorage = {
      length:1,
      key() {
        return null;
      },
      getItem() {
        return null;
      }
    };

    let thrown = false;

    try {
      readLocalStorageDiagnostics(fakeStorage);
    } catch (error) {
      thrown = true;
    }

    assert(thrown,
      "キーが読み取れない場合にエラーになっていません。");
  });

  runTest("D1：診断中に値が読み取れない場合はエラー",() => {
    const fakeStorage = {
      length:1,
      key() {
        return "pam2";
      },
      getItem() {
        return null;
      }
    };

    let thrown = false;

    try {
      readLocalStorageDiagnostics(fakeStorage);
    } catch (error) {
      thrown = true;
    }

    assert(thrown,
      "値が読み取れない場合にエラーになっていません。");
  });
}

function registerStorageQuotaTests(context) {
  const {assert,runTest} = context;

  runTest("S-a：容量エラーの判定",() => {
    assert(
      isQuotaExceededError({name:"QuotaExceededError"}),
      "QuotaExceededErrorが判定されていません。"
    );
    assert(
      isQuotaExceededError({code:22}),
      "code 22の容量エラーが判定されていません。"
    );
    assert(
      isQuotaExceededError({code:1014}),
      "code 1014の容量エラーが判定されていません。"
    );
    assert(
      !isQuotaExceededError(new Error("通常の保存エラー")),
      "通常のエラーが容量エラーとして判定されています。"
    );
  });

  runTest("S-a：バックアップ保存時の容量エラー表示",() => {
    const sourceError = new Error("容量超過");
    sourceError.name = "QuotaExceededError";

    const normalized = normalizeStorageSaveError(sourceError,"backup");

    assert(
      normalized.message === STORAGE_QUOTA_EXCEEDED_MESSAGE +
        "（バックアップ保存時）",
      "バックアップ保存時の容量エラーメッセージが一致しません。"
    );
    assert(
      normalized.name === "QuotaExceededError",
      "正規化後のエラー名が保持されていません。"
    );
    assert(
      normalized.storageSaveStage === "backup",
      "バックアップ保存段階が保持されていません。"
    );
  });

  runTest("S-a：本体保存時の容量エラー表示",() => {
    const sourceError = new Error("容量超過");
    sourceError.code = 22;

    const normalized = normalizeStorageSaveError(sourceError,"main");

    assert(
      normalized.message === STORAGE_QUOTA_EXCEEDED_MESSAGE +
        "（本体保存時）",
      "本体保存時の容量エラーメッセージが一致しません。"
    );
    assert(
      normalized.code === 22,
      "正規化後のエラーコードが保持されていません。"
    );
    assert(
      normalized.storageSaveStage === "main",
      "本体保存段階が保持されていません。"
    );
  });

  runTest("S-a：通常エラーは元のエラーを維持",() => {
    const sourceError = new Error("通常の保存エラー");
    const normalized = normalizeStorageSaveError(sourceError,"backup");

    assert(
      normalized === sourceError,
      "容量エラー以外のエラーが元のオブジェクトのまま返されていません。"
    );
    assert(
      normalized.message === "通常の保存エラー",
      "通常エラーのメッセージが変更されています。"
    );
  });
}

if (document.body && document.body.dataset.testRunner === "true") {
  const results = runAllTests();
  const resultsElement = document.getElementById("test-results");
  const summaryElement = document.getElementById("test-summary");

  for (const result of results) {
    const item = document.createElement("li");
    item.textContent = `${result.success ? "合格" : "不合格"}：${result.name} — ${result.message}`;
    resultsElement.appendChild(item);
  }

  const passed = results.filter(result => result.success).length;
  const failed = results.length - passed;
  summaryElement.textContent = `${passed}件合格 / ${failed}件不合格（全${results.length}件）`;
}
