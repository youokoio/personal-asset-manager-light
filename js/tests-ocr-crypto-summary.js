"use strict";

/* ---------- B-2a 暗号資産OCR口座全体候補テスト ---------- */

function registerCryptoOcrSummaryTests(context) {
  const {assert,runTest} = context;

  function makeCard(costBasis,pnl,extra = {}) {
    return {
      status:"recognized",
      resolution:"new",
      selected:true,
      value:1000,
      costBasis,
      pnl,
      ...extra
    };
  }

  runTest("B-2a①：全商品に取得額・損益がある",() => {
    const result = cryptoOcrCalculateAccountSummaryCandidates([
      makeCard(600,400),
      makeCard(300,200,{value:500})
    ],{inputValue:1500});

    assert(result.valueTotal === 1500,
      "商品別評価額合計が1500円になっていません。");
    assert(result.effectivePrincipal === 900,
      "有効元本候補が900円になっていません。");
    assert(result.pnl === 600,
      "評価損益候補が600円になっていません。");
    assert(result.pnlCheck && result.pnlCheck.matches,
      "評価額1500円－有効元本900円と損益600円が一致しません。");
    assert(result.inputValueCheck && result.inputValueCheck.matches,
      "商品別合計と入力値1500円が一致していません。");
  });

  runTest("B-2a②：取得額が1件nullなら有効元本は算出不能",() => {
    const result = cryptoOcrCalculateAccountSummaryCandidates([
      makeCard(600,400),
      makeCard(null,200)
    ]);

    assert(result.effectivePrincipal === null,
      "取得額欠損があるのに有効元本候補が算出されています。");
    assert(result.effectivePrincipalReasons.length > 0,
      "算出不能の理由がありません。");
    assert(result.pnl === 600,
      "取得額欠損によって確定済み損益まで算出不能になっています。");
  });

  runTest("B-2a③：商品別pnlが1件nullなら損益は算出不能",() => {
    const result = cryptoOcrCalculateAccountSummaryCandidates([
      makeCard(600,400),
      makeCard(300,null)
    ]);

    assert(result.pnl === null,
      "pnl欠損があるのに評価損益候補が算出されています。");
    assert(result.pnlReasons.length > 0,
      "評価損益の算出不能理由がありません。");
    assert(result.effectivePrincipal === 900,
      "pnl欠損によって有効元本まで算出不能になっています。");
  });

  runTest("B-2a④：取得額・pnlが全件null",() => {
    const result = cryptoOcrCalculateAccountSummaryCandidates([
      makeCard(null,null),
      makeCard(null,null)
    ]);

    assert(result.effectivePrincipal === null,
      "取得額が全件nullなのに有効元本候補が算出されています。");
    assert(result.pnl === null,
      "pnlが全件nullなのに評価損益候補が算出されています。");
  });

  runTest("B-2a⑤：取得額0円・pnl0円は有効値",() => {
    const result = cryptoOcrCalculateAccountSummaryCandidates([
      makeCard(0,0,{value:0})
    ]);

    assert(result.effectivePrincipal === 0,
      "取得額0円が欠損扱いになっています。");
    assert(result.pnl === 0,
      "pnl 0円が欠損扱いになっています。");
    assert(result.pnlCheck && result.pnlCheck.matches,
      "0円同士の検算が一致していません。");
  });

  runTest("B-2a⑥：今回は除外の商品があれば両候補は算出不能",() => {
    const result = cryptoOcrCalculateAccountSummaryCandidates([
      makeCard(600,400),
      makeCard(300,200,{excludedByUser:true,selected:false})
    ]);

    assert(result.effectivePrincipal === null,
      "除外商品があるのに有効元本候補が算出されています。");
    assert(result.pnl === null,
      "除外商品があるのに評価損益候補が算出されています。");
    assert(result.excludedCount === 1,
      "除外件数が1件になっていません。");
  });

  runTest("B-2a⑦：今回のOCRで未確認の商品があれば両候補は算出不能",() => {
    const result = cryptoOcrCalculateAccountSummaryCandidates([
      makeCard(600,400)
    ],{hasUnconfirmed:true});

    assert(result.effectivePrincipal === null,
      "未確認商品があるのに有効元本候補が算出されています。");
    assert(result.pnl === null,
      "未確認商品があるのに評価損益候補が算出されています。");
    assert(result.effectivePrincipalReasons.some(reason =>
      reason.includes("未確認")
    ),"未確認の理由が表示対象に含まれていません。");
  });

  runTest("B-2a⑧：未確定カードが残る場合は両候補を算出しない",() => {
    const result = cryptoOcrCalculateAccountSummaryCandidates([
      makeCard(600,400),
      makeCard(300,200,{status:"unconfirmed",resolution:null})
    ]);

    assert(result.effectivePrincipal === null,
      "未確定カードがあるのに有効元本候補が算出されています。");
    assert(result.pnl === null,
      "未確定カードがあるのに評価損益候補が算出されています。");
  });

  runTest("B-2a⑨：商品別合計と入力値の差額を表示",() => {
    const result = cryptoOcrCalculateAccountSummaryCandidates([
      makeCard(600,400),
      makeCard(300,200,{value:500})
    ],{inputValue:1600});

    assert(result.inputValueCheck !== null,
      "商品別合計と入力値の比較結果がありません。");
    assert(result.inputValueCheck.difference === -100,
      "商品別合計1500円－入力値1600円の差額が-100円ではありません。");
    assert(result.inputValueCheck.matches === false,
      "差額があるのに一致扱いになっています。");
  });

  runTest("B-2a⑩：安全な整数円の範囲を超える合計は算出不能",() => {
    const result = cryptoOcrCalculateAccountSummaryCandidates([
      makeCard(Number.MAX_SAFE_INTEGER,0),
      makeCard(1,0)
    ]);

    assert(result.effectivePrincipal === null,
      "安全な整数円の範囲を超えた有効元本が返されています。");
    assert(result.effectivePrincipalReasons.some(reason =>
      reason.includes("範囲")
    ),"数値範囲超過の理由がありません。");
  });

  runTest("B-2a⑪：合計後に1回だけ整数円へ丸める",() => {
    const result = cryptoOcrCalculateAccountSummaryCandidates([
      makeCard(100.4,0.4,{value:150.4}),
      makeCard(100.4,0.4,{value:150.4})
    ]);

    assert(result.effectivePrincipal === 201,
      "取得額合計200.8円を合計後に201円へ丸めていません。");
    assert(result.pnl === 1,
      "pnl合計0.8円を合計後に1円へ丸めていません。");
  });

  runTest("B-2a⑫：候補計算で入力カードを変更しない",() => {
    const cards = [makeCard(600,400)];
    const before = JSON.stringify(cards);

    cryptoOcrCalculateAccountSummaryCandidates(cards,{
      inputValue:1000
    });

    assert(JSON.stringify(cards) === before,
      "候補計算で入力カードが変更されています。");
  });

  runTest("B-2b保存①：snapshotの有効元本と評価損益を保存",() => {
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

    const result = saveCryptoOcrImport(
      account.id,
      "2026-12-12",
      [],
      {
        storage,
        saveHoldings:false,
        addAccountSnapshot:true,
        value:25000,
        effectivePrincipal:32000,
        pnl:-7000,
        recordedAt:"2026-12-12T10:00:00.000Z",
        idFactory:() => "fictional-crypto-summary-snapshot"
      }
    );

    const saved = JSON.parse(values.get(STORAGE_KEY));
    const snapshot = saved.snapshots.find(item =>
      item.id === "fictional-crypto-summary-snapshot"
    );

    assert(result.addedSnapshot,
      "口座全体のsnapshotが保存されていません。");
    assert(snapshot !== undefined,
      "保存したsnapshotが見つかりません。");
    assert(snapshot.effectivePrincipal === 32000,
      "有効元本32,000円が保存されていません。");
    assert(snapshot.pnl === -7000,
      "評価損益-7,000円が保存されていません。");
    assert(snapshot.realizedPnlTotal === null,
      "realizedPnlTotalがnull以外に変更されています。");
  });

}
