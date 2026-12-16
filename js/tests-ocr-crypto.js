
"use strict";

/* ---------- S24a・S24b・S24c 暗号資産OCRテスト ---------- */

function cryptoOcrMakeHoldingTest(
  id,accountId,name,asOfDate,value,quantity = null
) {
  return {
    id,
    accountId,
    name,
    wrapper:"なし",
    kind:"暗号資産",
    asOfDate,
    recordedAt:asOfDate + "T10:00:00.000Z",
    value,
    quantity,
    costBasis:null,
    pnl:null,
    memo:"",
    createdAt:asOfDate + "T10:00:00.000Z",
    updatedAt:asOfDate + "T10:00:00.000Z"
  };
}

function cryptoOcrMakeDataTest(holdings = []) {
  return {
    accounts:[
      {
        id:"crypto-account-a",
        category:"crypto",
        name:"架空暗号資産口座A"
      },
      {
        id:"crypto-account-b",
        category:"crypto",
        name:"架空暗号資産口座B"
      }
    ],
    holdings
  };
}

function cryptoOcrMakeCardTest(code,name) {
  return {
    code,
    name,
    productName:name ? code + "（" + name + "）" : code,
    wrapper:"なし",
    kind:"暗号資産",
    quantity:1,
    value:10000,
    costBasis:null,
    pnl:null,
    status:"recognized",
    reasons:[]
  };
}

function registerCryptoOcrTests(context) {
  const {assert,runTest} = context;

  runTest("S24aパーサ①：BTC・SOLの基本読み取り",() => {
    const text = [
      "BTC",
      "ビットコイン",
      "7,439,596",
      "0.02446",
      "181,972 >",
      "SOL",
      "ソラナ",
      "8,993",
      "2.452223..",
      "22,052 >"
    ].join("\n");

    const result = parseCryptoOcrText(text);

    assert(result.cards.length === 2,
      "BTC・SOLの2銘柄を取得できていません。");
    assert(result.cards[0].code === "BTC",
      "BTCの銘柄コードが一致しません。");
    assert(result.cards[0].productName === "BTC（ビットコイン）",
      "BTCの商品名が指定形式になっていません。");
    assert(result.cards[0].quantity === 0.02446,
      "BTCの数量0.02446が一致しません。");
    assert(result.cards[0].value === 181972,
      "BTCの評価額181,972円が一致しません。");
    assert(result.cards[1].code === "SOL",
      "SOLの銘柄コードが一致しません。");
    assert(result.cards[1].quantity === 2.452223,
      "省略表示されたSOL数量の数字部分2.452223を取得できていません。");
    assert(result.cards[1].value === 22052,
      "SOLの評価額22,052円が一致しません。");
  });

  runTest("S24aパーサ②：取得額・損益の未表示はnull",() => {
    const result = parseCryptoOcrText([
      "AAA",
      "架空コイン",
      "1,234",
      "2.5",
      "3,000 >"
    ].join("\n"));

    const card = result.cards[0];

    assert(card.costBasis === null,
      "取得額が未表示なのに値が設定されています。");
    assert(card.pnl === null,
      "損益が未表示なのに値が設定されています。");
  });

  runTest("S24aパーサ③：明示ラベルの取得額・損益",() => {
    const result = parseCryptoOcrText([
      "AAA",
      "架空コイン",
      "評価額（円）",
      "3,000",
      "取得価額",
      "2,500",
      "評価損益",
      "+500"
    ].join("\n"));

    const card = result.cards[0];

    assert(card.value === 3000,
      "ラベル付き評価額3,000円が取得できていません。");
    assert(card.costBasis === 2500,
      "ラベル付き取得額2,500円が取得できていません。");
    assert(card.pnl === 500,
      "ラベル付き損益500円が取得できていません。");
  });

  runTest("S24aパーサ④：USD表示を評価額にしない",() => {
    const result = parseCryptoOcrText([
      "AAA",
      "架空コイン",
      "USD",
      "20.5"
    ].join("\n"));

    assert(result.cards.length === 1,
      "USD表示の銘柄カードが取得できていません。");
    assert(result.cards[0].value === null,
      "USD表示を円の評価額として取り込んでいます。");
    assert(result.cards[0].status === "unconfirmed",
      "円評価額が不明なのに未確定になっていません。");
  });

  runTest("S24aパーサ⑤：ステーキング・貸暗号資産を除外",() => {
    const result = parseCryptoOcrText([
      "AAA",
      "架空コイン",
      "1,000",
      "1",
      "1,000 >",
      "BBB",
      "貸暗号資産",
      "2,000",
      "CCC",
      "ステーキング",
      "3,000"
    ].join("\n"));

    assert(result.cards.length === 1,
      "対象外の貸暗号資産・ステーキングが取り込まれています。");
    assert(result.ignoredCount === 2,
      "対象外の2行が除外件数に計上されていません。");
  });

  runTest("S24aパーサ⑥：数量の精度を維持",() => {
    const result = parseCryptoOcrText([
      "AAA",
      "架空コイン",
      "1,000",
      "0.02446",
      "500 >"
    ].join("\n"));

    assert(result.cards[0].quantity === 0.02446,
      "数量が丸められているか、数値として取得できていません。");
  });

  runTest("S24a照合①：同一コードの過去保有を自動確定",() => {
    const previous = cryptoOcrMakeHoldingTest(
      "previous-a",
      "crypto-account-a",
      "AAA（架空コイン）",
      "2026-11-30",
      9000,
      1
    );
    const card = cryptoOcrMakeCardTest("AAA","架空コイン");

    const result = compareCryptoOcrHoldings(
      cryptoOcrMakeDataTest([previous]),
      "crypto-account-a",
      [card],
      "2026-12-12"
    );

    assert(result.cards[0].identityStatus === "confirmed",
      "同一コードの過去保有が自動確定されていません。");
    assert(result.cards[0].previousHolding.id === "previous-a",
      "照合された過去保有が一致しません。");
  });

  runTest("S24a照合②：名称表記が違ってもコード一致で確定",() => {
    const previous = cryptoOcrMakeHoldingTest(
      "previous-b",
      "crypto-account-a",
      "AAA（架空コイン）",
      "2026-11-30",
      9000
    );
    const card = cryptoOcrMakeCardTest("ＡＡＡ","かくうコイン");

    const result = compareCryptoOcrHoldings(
      cryptoOcrMakeDataTest([previous]),
      "crypto-account-a",
      [card],
      "2026-12-12"
    );

    assert(result.cards[0].identityStatus === "confirmed",
      "NFKC正規化後のコード一致が確定されていません。");
  });

  runTest("S24a照合③：コード不一致・名称類似は候補のみ",() => {
    const previous = cryptoOcrMakeHoldingTest(
      "previous-c",
      "crypto-account-a",
      "架空コイン",
      "2026-11-30",
      9000
    );
    const card = cryptoOcrMakeCardTest("BBB","架空コイン");

    const result = compareCryptoOcrHoldings(
      cryptoOcrMakeDataTest([previous]),
      "crypto-account-a",
      [card],
      "2026-12-12"
    );

    assert(result.cards[0].identityStatus !== "confirmed",
      "コードが異なる銘柄を自動確定しています。");
    assert(result.cards[0].nameCandidates.length > 0,
      "名称類似候補が表示されていません。");
  });

  runTest("S24a照合④：別口座の同コードは照合しない",() => {
    const previous = cryptoOcrMakeHoldingTest(
      "previous-d",
      "crypto-account-b",
      "AAA（架空コイン）",
      "2026-11-30",
      9000
    );
    const card = cryptoOcrMakeCardTest("AAA","架空コイン");

    const result = compareCryptoOcrHoldings(
      cryptoOcrMakeDataTest([previous]),
      "crypto-account-a",
      [card],
      "2026-12-12"
    );

    assert(result.cards[0].identityStatus === "new",
      "別口座の銘柄を自動確定しています。");
    assert(result.cards[0].nameCandidates.length === 0,
      "別口座の銘柄が候補に含まれています。");
  });

  runTest("S24a照合⑤：同日・未来日の過去保有は対象外",() => {
    const holdings = [
      cryptoOcrMakeHoldingTest(
        "same-day",
        "crypto-account-a",
        "AAA（架空コイン）",
        "2026-12-12",
        9000
      ),
      cryptoOcrMakeHoldingTest(
        "future",
        "crypto-account-a",
        "AAA（架空コイン）",
        "2026-12-13",
        10000
      )
    ];
    const result = compareCryptoOcrHoldings(
      cryptoOcrMakeDataTest(holdings),
      "crypto-account-a",
      [cryptoOcrMakeCardTest("AAA","架空コイン")],
      "2026-12-12"
    );

    assert(result.cards[0].identityStatus === "new",
      "対象日と同日または未来日の保有を照合しています。");
  });

  runTest("S24a照合⑥：コードを取り出せない過去商品は候補のみ",() => {
    const previous = cryptoOcrMakeHoldingTest(
      "previous-f",
      "crypto-account-a",
      "架空コイン",
      "2026-11-30",
      9000
    );
    const result = compareCryptoOcrHoldings(
      cryptoOcrMakeDataTest([previous]),
      "crypto-account-a",
      [cryptoOcrMakeCardTest("AAA","架空コイン")],
      "2026-12-12"
    );

    assert(result.cards[0].identityStatus !== "confirmed",
      "コードを取り出せない過去商品を自動確定しています。");
    assert(result.cards[0].nameCandidates.length > 0,
      "コードを取り出せない過去商品が候補表示されていません。");
  });

  runTest("S24a照合⑦：比較処理で入力データを変更しない",() => {
    const data = cryptoOcrMakeDataTest([
      cryptoOcrMakeHoldingTest(
        "previous-g",
        "crypto-account-a",
        "AAA（架空コイン）",
        "2026-11-30",
        9000
      )
    ]);
    const cards = [
      cryptoOcrMakeCardTest("AAA","架空コイン")
    ];
    const beforeData = JSON.stringify(data);
    const beforeCards = JSON.stringify(cards);

    compareCryptoOcrHoldings(
      data,
      "crypto-account-a",
      cards,
      "2026-12-12"
    );

    assert(JSON.stringify(data) === beforeData,
      "比較処理で既存holdingsまたは口座データが変更されています。");
    assert(JSON.stringify(cards) === beforeCards,
      "比較処理でOCRカードが変更されています。");
  });

  runTest("S24b状態①：未確定カードは商品別保存不可",() => {
    const cards = [
      {
        ...cryptoOcrMakeCardTest("AAA","架空コイン"),
        status:"unconfirmed",
        resolution:null
      }
    ];

    const state = cryptoOcrGetHoldingsSaveState(cards);

    assert(!state.canSaveHoldings,
      "未確定カードが商品別保存可能になっています。");
    assert(state.unresolvedCards.length === 1,
      "未確定カードが正しく抽出されていません。");
  });

  runTest("S24b状態②：確定済みカードは商品別保存可能",() => {
    const cards = [
      {
        ...cryptoOcrMakeCardTest("AAA","架空コイン"),
        resolution:"new"
      }
    ];

    const state = cryptoOcrGetHoldingsSaveState(cards);

    assert(state.canSaveHoldings,
      "確定済みカードが商品別保存可能になっていません。");
    assert(state.unresolvedCards.length === 0,
      "確定済みカードが未確定として扱われています。");
  });

  runTest("S24b状態③：除外カードは未確定でも保存対象外",() => {
    const cards = [
      {
        ...cryptoOcrMakeCardTest("AAA","架空コイン"),
        status:"unconfirmed",
        selected:false,
        excludedByUser:true
      }
    ];

    const state = cryptoOcrGetHoldingsSaveState(cards);

    assert(state.selectedCards.length === 0,
      "除外カードが保存対象に残っています。");
    assert(state.unresolvedCards.length === 0,
      "除外カードが未確定カードとして残っています。");
    assert(!state.canSaveHoldings,
      "保存対象がないのに商品別保存可能になっています。");
  });

  runTest("S24b状態④：同一口座の過去商品だけを候補にする",() => {
    const data = cryptoOcrMakeDataTest([
      cryptoOcrMakeHoldingTest(
        "latest",
        "crypto-account-a",
        "AAA（架空コイン）",
        "2026-12-01",
        9000
      ),
      cryptoOcrMakeHoldingTest(
        "older",
        "crypto-account-a",
        "AAA（架空コイン）",
        "2026-11-01",
        8000
      ),
      cryptoOcrMakeHoldingTest(
        "other-account",
        "crypto-account-b",
        "BBB（別口座コイン）",
        "2026-12-02",
        7000
      )
    ]);

    data.holdings.push({
      ...cryptoOcrMakeHoldingTest(
        "same-date",
        "crypto-account-a",
        "CCC（同日コイン）",
        "2026-12-12",
        6000
      )
    });

    const options = cryptoOcrGetPriorHoldingOptions(
      data,
      "crypto-account-a",
      "2026-12-12",
      [],
      -1
    );

    assert(options.length === 1,
      "別口座・同日・古い重複履歴が候補に含まれています。");
    assert(options[0].id === "latest",
      "同一商品の最新履歴が候補になっていません。");
  });

  runTest("S24b状態⑤：他カードで選択済みの過去商品を使用中にする",() => {
    const data = cryptoOcrMakeDataTest([
      cryptoOcrMakeHoldingTest(
        "used-holding",
        "crypto-account-a",
        "AAA（架空コイン）",
        "2026-12-01",
        9000
      )
    ]);
    const cards = [
      {resolvedPriorHoldingId:"used-holding",selected:true}
    ];

    const options = cryptoOcrGetPriorHoldingOptions(
      data,
      "crypto-account-a",
      "2026-12-12",
      cards,
      -1
    );

    assert(options.length === 1,
      "過去商品候補が取得できていません。");
    assert(options[0].used === true,
      "他カードで選択済みの商品が使用中になっていません。");
  });

  runTest("S24b状態⑥：未照合の過去商品を抽出する",() => {
    const data = cryptoOcrMakeDataTest([
      cryptoOcrMakeHoldingTest(
        "missing-a",
        "crypto-account-a",
        "AAA（架空コイン）",
        "2026-12-01",
        9000
      ),
      cryptoOcrMakeHoldingTest(
        "matched-b",
        "crypto-account-a",
        "BBB（別の架空コイン）",
        "2026-12-01",
        8000
      )
    ]);
    const cards = [
      {
        ...cryptoOcrMakeCardTest("BBB","別の架空コイン"),
        resolvedPriorHoldingId:"matched-b"
      }
    ];

    const missing = cryptoOcrGetMissingPriorHoldings(
      data,
      "crypto-account-a",
      "2026-12-12",
      cards
    );

    assert(missing.length === 1,
      "未照合の商品だけが抽出されていません。");
    assert(missing[0].id === "missing-a",
      "未照合の商品IDが一致しません。");
  });

  runTest("S24b状態⑦：今回の保有として追加するカードの値を保持",() => {
    const holding = cryptoOcrMakeHoldingTest(
      "missing-card",
      "crypto-account-a",
      "AAA（架空コイン）",
      "2026-12-01",
      9000
    );
    const card = cryptoOcrCreateMissingPriorHoldingCard(
      holding,
      {
        name:"AAA（架空コイン）",
        wrapper:"なし",
        kind:"暗号資産",
        value:12345
      }
    );

    assert(card !== null,
      "今回の保有カードを作成できません。");
    assert(card.value === 12345,
      "今回入力した評価額が保持されていません。");
    assert(card.quantity === null &&
      card.costBasis === null &&
      card.pnl === null,
      "未表示項目がnullになっていません。");
    assert(card.resolution === "prior",
      "過去商品としての確認状態が設定されていません。");
  });

  runTest("S24b保存①：確定済み商品を保存し数量精度とnullを保持",() => {
    const data = createInitialData();
    const account = data.accounts.find(item =>
      item.type === "crypto" && item.category === "crypto"
    );
    assert(account !== undefined,
      "テスト用暗号資産口座がありません。");

    const values = new Map([
      [STORAGE_KEY,JSON.stringify(data)]
    ]);
    const storage = {
      getItem(key) {
        return values.has(key) ? values.get(key) : null;
      },
      setItem(key,value) {
        values.set(key,String(value));
      }
    };

    const card = {
      ...cryptoOcrMakeCardTest("AAA","架空コイン"),
      productName:"AAA（架空コイン）",
      quantity:0.02446,
      value:12000,
      costBasis:null,
      pnl:null,
      status:"recognized",
      resolution:"new"
    };

    const result = saveCryptoOcrImport(
      account.id,
      "2026-12-12",
      [card],
      {
        storage,
        saveHoldings:true,
        requireResolution:true,
        recordedAt:"2026-12-12T10:00:00.000Z",
        idFactory:() => "fictional-crypto-holding"
      }
    );

    const saved = JSON.parse(values.get(STORAGE_KEY));
    const holding = saved.holdings.find(item =>
      item.id === "fictional-crypto-holding"
    );

    assert(result.addedHoldings === 1,
      "商品別保有が1件保存されていません。");
    assert(holding !== undefined,
      "保存した商品別保有が見つかりません。");
    assert(holding.quantity === 0.02446,
      "数量の小数精度が保持されていません。");
    assert(holding.costBasis === null && holding.pnl === null,
      "未表示項目がnullで保存されていません。");
    assert(holding.value === 12000,
      "評価額が一致しません。");
  });

  runTest("S24b保存②：未確定カードの商品別保存を拒否",() => {
    const data = createInitialData();
    const account = data.accounts.find(item =>
      item.type === "crypto" && item.category === "crypto"
    );
    const raw = JSON.stringify(data);
    const values = new Map([[STORAGE_KEY,raw]]);
    const storage = {
      getItem(key) {
        return values.has(key) ? values.get(key) : null;
      },
      setItem(key,value) {
        values.set(key,String(value));
      }
    };

    const card = {
      ...cryptoOcrMakeCardTest("AAA","架空コイン"),
      status:"unconfirmed",
      resolution:null
    };

    let failed = false;
    try {
      saveCryptoOcrImport(
        account.id,
        "2026-12-12",
        [card],
        {
          storage,
          saveHoldings:true,
          requireResolution:true
        }
      );
    } catch (error) {
      failed = true;
    }

    assert(failed,
      "未確定カードの商品別保存が拒否されていません。");
    assert(values.get(STORAGE_KEY) === raw,
      "保存拒否時に本体データが変更されています。");
  });

  runTest("S24b保存③：商品別合計とsnapshot評価額の不一致を拒否",() => {
    const data = createInitialData();
    const account = data.accounts.find(item =>
      item.type === "crypto" && item.category === "crypto"
    );
    const raw = JSON.stringify(data);
    const values = new Map([[STORAGE_KEY,raw]]);
    const storage = {
      getItem(key) {
        return values.has(key) ? values.get(key) : null;
      },
      setItem(key,value) {
        values.set(key,String(value));
      }
    };

    const card = {
      ...cryptoOcrMakeCardTest("AAA","架空コイン"),
      status:"recognized",
      resolution:"new",
      value:12000
    };

    let failed = false;
    try {
      saveCryptoOcrImport(
        account.id,
        "2026-12-12",
        [card],
        {
          storage,
          saveHoldings:true,
          addAccountSnapshot:true,
          value:12001,
          effectivePrincipal:9000,
          requireResolution:true
        }
      );
    } catch (error) {
      failed = true;
    }

    assert(failed,
      "商品別合計とsnapshot評価額の不一致が拒否されていません。");
    assert(values.get(STORAGE_KEY) === raw,
      "不一致による保存拒否時に本体データが変更されています。");
  });

  runTest("S24b保存④：snapshot-only保存で実効元本の入力値を保持",() => {
    const data = createInitialData();
    const account = data.accounts.find(item =>
      item.type === "crypto" && item.category === "crypto"
    );
    const values = new Map([
      [STORAGE_KEY,JSON.stringify(data)]
    ]);
    const storage = {
      getItem(key) {
        return values.has(key) ? values.get(key) : null;
      },
      setItem(key,value) {
        values.set(key,String(value));
      }
    };

    const result = saveCryptoOcrImport(
      account.id,
      "2026-12-12",
      [],
      {
        storage,
        saveHoldings:false,
        addAccountSnapshot:true,
        value:25000,
        effectivePrincipal:18000,
        recordedAt:"2026-12-12T10:00:00.000Z",
        idFactory:() => "fictional-crypto-snapshot"
      }
    );

    const saved = JSON.parse(values.get(STORAGE_KEY));
    const snapshot = saved.snapshots.find(item =>
      item.id === "fictional-crypto-snapshot"
    );

    assert(result.addedSnapshot,
      "snapshot-only保存が完了していません。");
    assert(result.addedHoldings === 0,
      "snapshot-only保存で商品別保有が追加されています。");
    assert(snapshot.value === 25000,
      "口座全体の評価額が一致しません。");
    assert(snapshot.effectivePrincipal === 18000,
      "入力した実効元本がそのまま保存されていません。");
    assert(snapshot.pnl === null,
      "評価損益が自動計算されています。");
  });

  runTest("S24b状態⑧：選択カードの有効評価額を合計し不完全件数を返す",() => {
    const result = cryptoOcrCalculateSnapshotTotal([
      {value:12000},
      {value:8000},
      {value:5000,selected:false},
      {value:7000,batchDuplicate:true},
      {value:null}
    ]);

    assert(result.total === 20000,
      "有効な2商品の評価額合計20,000円が一致しません。");
    assert(result.includedCount === 2,
      "合計対象の商品数2件が一致しません。");
    assert(result.missingValueCount === 1,
      "評価額未入力の商品1件が検出されていません。");
    assert(result.excludedCount === 1,
      "除外済みの商品1件が検出されていません。");
    assert(result.duplicateCount === 1,
      "重複商品1件が検出されていません。");
  });

  runTest("S24c状態⑨：過去取得額の引継ぎは損益を自動反映しない",() => {
    const card = {
      ...cryptoOcrMakeCardTest("AAA","架空コイン"),
      value:10000,
      costBasis:null,
      pnl:null
    };
    const holding = {
      id:"prior-cost-basis",
      asOfDate:"2026-12-01",
      costBasis:8500
    };

    const next = cryptoOcrApplyPriorCostBasisState(card,holding);
    const suggestions = cryptoOcrGetCalculationSuggestions(next);

    assert(next.costBasis === 8500,
      "過去取得額8,500円が引き継がれていません。");
    assert(next.pnl === null,
      "過去取得額の引継ぎだけで損益が自動反映されています。");
    assert(suggestions.pnl === 1500,
      "評価額10,000円－取得額8,500円＝損益候補1,500円になっていません。");
    assert(next.costBasisSource === "prior" &&
      next.costBasisPriorHoldingId === "prior-cost-basis" &&
      next.costBasisPriorDate === "2026-12-01",
      "取得額の引継ぎ元情報が保持されていません。");
    assert(next.pnlCalculatedFromCostBasis === false,
      "未承認の損益が反映済みとして扱われています。");
    assert(card.costBasis === null && card.pnl === null,
      "元のカードが変更されています。");
  });

  runTest("S24c状態⑩：既存損益は計算候補で上書きしない",() => {
    const card = {
      ...cryptoOcrMakeCardTest("AAA","架空コイン"),
      value:10000,
      costBasis:null,
      pnl:1200
    };
    const next = cryptoOcrApplyPriorCostBasisState(card,{
      id:"prior-cost-basis-existing-pnl",
      asOfDate:"2026-12-01",
      costBasis:8500
    });

    assert(next.costBasis === 8500,
      "過去取得額8,500円が引き継がれていません。");
    assert(next.pnl === 1200,
      "既存の損益が自動計算値で上書きされています。");
    assert(next.pnlCalculatedFromCostBasis === false,
      "既存損益が保持された状態になっていません。");
  });

  runTest("S24c保存⑤：ユーザーが反映した損益を商品別保有に保存",() => {
    const data = createInitialData();
    const account = data.accounts.find(item =>
      item.type === "crypto" && item.category === "crypto"
    );
    assert(account !== undefined,
      "テスト用暗号資産口座がありません。");

    const values = new Map([
      [STORAGE_KEY,JSON.stringify(data)]
    ]);
    const storage = {
      getItem(key) {
        return values.has(key) ? values.get(key) : null;
      },
      setItem(key,value) {
        values.set(key,String(value));
      }
    };

    const cardBase = {
      ...cryptoOcrMakeCardTest("AAA","架空コイン"),
      productName:"AAA（架空コイン）",
      quantity:1,
      value:10000,
      costBasis:8500,
      pnl:null,
      status:"recognized",
      resolution:"prior"
    };
    const card = cryptoOcrApplyCalculatedPnlState(cardBase);
    assert(card !== null && card.pnl === 1500,
      "ユーザーが反映した損益1,500円を準備できません。");

    saveCryptoOcrImport(
      account.id,
      "2026-12-12",
      [card],
      {
        storage,
        saveHoldings:true,
        requireResolution:true,
        recordedAt:"2026-12-12T10:00:00.000Z",
        idFactory:() => "fictional-crypto-cost-basis"
      }
    );

    const saved = JSON.parse(values.get(STORAGE_KEY));
    const holding = saved.holdings.find(item =>
      item.id === "fictional-crypto-cost-basis"
    );

    assert(holding !== undefined,
      "取得額を引き継いだ商品別保有が保存されていません。");
    assert(holding.costBasis === 8500,
      "取得額8,500円が保存されていません。");
    assert(holding.pnl === 1500,
      "計算損益1,500円が保存されていません。");
  });

  runTest("S24c状態⑪：損益候補は評価額－取得額",() => {
    const suggestions = cryptoOcrGetCalculationSuggestions({
      value:181972,
      costBasis:300000,
      pnl:null,
      quantity:0.02446
    });

    assert(suggestions.pnl === -118028,
      "181,972円－300,000円＝-118,028円の損益候補になっていません。");
    assert(suggestions.unitPrice === 181972 / 0.02446,
      "評価額÷数量の参考単価が一致しません。");
  });

  runTest("S24c状態⑫：損益入力済みなら計算候補を出さない",() => {
    const suggestions = cryptoOcrGetCalculationSuggestions({
      value:10000,
      costBasis:8500,
      pnl:1200,
      quantity:1
    });

    assert(suggestions.pnl === null,
      "入力済み損益に対して計算候補が表示されています。");
  });

  runTest("S24c状態⑬：数量ゼロ・未入力では参考単価を出さない",() => {
    const zero = cryptoOcrGetCalculationSuggestions({
      value:10000,
      costBasis:8500,
      pnl:null,
      quantity:0
    });
    const missing = cryptoOcrGetCalculationSuggestions({
      value:10000,
      costBasis:8500,
      pnl:null,
      quantity:null
    });

    assert(zero.unitPrice === null,
      "数量ゼロで参考単価が計算されています。");
    assert(missing.unitPrice === null,
      "数量未入力で参考単価が計算されています。");
  });

  runTest("S24c状態⑭：損益候補の反映は明示的な関数呼出し後",() => {
    const card = {
      ...cryptoOcrMakeCardTest("AAA","架空コイン"),
      value:10000,
      costBasis:8500,
      pnl:null
    };
    const next = cryptoOcrApplyCalculatedPnlState(card);

    assert(card.pnl === null,
      "元カードの損益が変更されています。");
    assert(next !== null && next.pnl === 1500,
      "明示反映後の損益1,500円が一致しません。");
    assert(next.pnlCalculatedFromCostBasis === true,
      "取得額を元に計算した損益として記録されていません。");
  });

  registerCryptoOcrSummaryTests(context);
}
