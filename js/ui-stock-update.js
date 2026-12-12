
"use strict";

/* ---------- S11b 株式の月次更新画面 ---------- */

let stockOcrUpdateReturnTab = "stock";
let stockOcrUpdateReturnAccountId = null;
let stockOcrUpdateAccountId = "";
let stockOcrUpdateTargetDate = "";
let stockOcrUpdatePasteText = "";
let stockOcrUpdateCards = [];
let stockOcrUpdateComparison = null;
let stockOcrUpdateMissingPriorValues = {};
let stockOcrUpdateMissingPriorError = "";
let stockOcrUpdateSnapshotEnabled = true;
let stockOcrUpdateSnapshotValue = "";
let stockOcrUpdateSnapshotManual = false;
let stockOcrUpdateSnapshotState = null;
let stockOcrUpdateMessage = "";
let stockOcrUpdateError = "";

function openStockOcrUpdate(accountId = null) {
  stockOcrUpdateReturnTab = currentTab;
  stockOcrUpdateReturnAccountId = selectedAccountId;
  currentTab = "stock-update";
  selectedAccountId = null;
  stockOcrUpdateAccountId = accountId || "";
  stockOcrUpdateTargetDate = "";
  stockOcrUpdatePasteText = "";
  stockOcrUpdateCards = [];
  stockOcrUpdateComparison = null;
  stockOcrUpdateMissingPriorValues = {};
  stockOcrUpdateMissingPriorError = "";
  stockOcrUpdateSnapshotEnabled = true;
  stockOcrUpdateSnapshotValue = "";
  stockOcrUpdateSnapshotManual = false;
  stockOcrUpdateSnapshotState = null;
  stockOcrUpdateMessage = "";
  stockOcrUpdateError = "";
}

function closeStockOcrUpdate() {
  currentTab = stockOcrUpdateReturnTab;
  selectedAccountId = stockOcrUpdateReturnAccountId;
  stockOcrUpdateError = "";
  stockOcrUpdateMessage = "";
}

function stockOcrUpdateGetAccount(accountId = stockOcrUpdateAccountId) {
  return appData.accounts.find(account =>
    account.id === accountId &&
    account.category === "stock" &&
    STOCK_OCR_RULES.some(rule =>
      rule.accountNames.includes(account.name)
    )
  ) || null;
}

function stockOcrUpdateGetRule(account) {
  if (!account) return null;
  return STOCK_OCR_RULES.find(rule =>
    rule.accountNames.includes(account.name)
  ) || null;
}

function stockOcrUpdateGetAccounts() {
  return appData.accounts.filter(account =>
    account.category === "stock" &&
    STOCK_OCR_RULES.some(rule =>
      rule.accountNames.includes(account.name)
    )
  );
}

function stockOcrUpdateRefreshSnapshotState() {
  const account = stockOcrUpdateGetAccount();

  stockOcrUpdateSnapshotState =
    stockOcrBuildAccountSnapshotStateStock(
      appData,
      account ? account.id : stockOcrUpdateAccountId,
      stockOcrUpdateTargetDate,
      stockOcrUpdateCards
    );

  if (!stockOcrUpdateSnapshotManual) {
    stockOcrUpdateSnapshotValue =
      stockOcrUpdateSnapshotState.canAutoFill
        ? String(stockOcrUpdateSnapshotState.autoValue)
        : "";
  }

  return stockOcrUpdateSnapshotState;
}

function stockOcrUpdateGetCardIssues(card) {
  const issues = [];

  if (card.batchDuplicate) {
    issues.push("同じ商品名・wrapperのカードが複数あります。");
  }
  if (typeof card.name !== "string" || !card.name.trim()) {
    issues.push("商品名を確定してください。");
  }
  if (!HOLDING_WRAPPERS.includes(card.wrapper)) {
    issues.push("wrapperを確定してください。");
  }
  if (!HOLDING_KINDS.includes(card.kind)) {
    issues.push("商品種別を確定してください。");
  }
  if (typeof card.value !== "number" ||
      !Number.isFinite(card.value)) {
    issues.push("評価額を数値で確定してください。");
  }

  if (typeof card.value === "number" &&
      typeof card.costBasis === "number" &&
      typeof card.pnl === "number") {
    const integrity = stockOcrCheckIntegrityStock(
      card.value,
      card.pnl,
      card.costBasis,
      card.rate === null || card.rate === undefined
        ? null
        : {value:card.rate}
    );

    if (integrity.status === "mismatch" ||
        integrity.status === "rate-mismatch") {
      issues.push("評価額・取得額・評価損益・率の整合を確認してください。");
    }
  }

  return issues;
}

function stockOcrUpdateMarkBatchDuplicates() {
  const groups = new Map();

  for (const card of stockOcrUpdateCards) {
    if (card.batchDuplicate === true) {
      const original = card.batchDuplicateOriginal;
      if (original) {
        card.status = original.status;
        card.manualConfirmed = original.manualConfirmed;
        card.reasons = Array.isArray(original.reasons)
          ? original.reasons.slice()
          : [];
        card.resolution = original.resolution || null;
        card.resolvedPriorHoldingId =
          original.resolvedPriorHoldingId || null;
        delete card.batchDuplicateOriginal;
      } else {
        const result = stockOcrGetCandidateIssuesStateStock({
          ...card,
          batchDuplicate:false
        });
        card.status = result.issues.length === 0
          ? "recognized"
          : "needs-confirmation";
        card.manualConfirmed = card.status === "recognized";
        card.reasons = result.issues;
        card.resolution = null;
        card.resolvedPriorHoldingId = null;
      }
    }

    card.batchDuplicate = false;

    if (card.selected === false ||
        card.excludedByUser === true ||
        card.duplicate === true ||
        !card.name ||
        !card.wrapper) {
      continue;
    }

    const key = JSON.stringify([
      stockOcrNormalizeCompareNameStock(card.name),
      card.wrapper
    ]);
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(card);
  }

  for (const group of groups.values()) {
    if (group.length < 2) continue;

    for (const card of group) {
      card.batchDuplicateOriginal = {
        status:card.status,
        manualConfirmed:card.manualConfirmed,
        reasons:Array.isArray(card.reasons)
          ? card.reasons.slice()
          : [],
        resolution:card.resolution || null,
        resolvedPriorHoldingId:
          card.resolvedPriorHoldingId || null
      };
      card.batchDuplicate = true;
      card.manualConfirmed = false;
      card.status = "needs-confirmation";
      card.resolution = null;
      card.resolvedPriorHoldingId = null;
      card.reasons = ["同じ商品名・wrapperのカードが複数あります。"];
    }
  }
}

function stockOcrUpdateRefreshComparison() {
  const account = stockOcrUpdateGetAccount();

  if (!account ||
      !isValidFxDateForStorage(stockOcrUpdateTargetDate) ||
      stockOcrUpdateCards.length === 0) {
    stockOcrUpdateComparison = null;
    stockOcrUpdateRefreshSnapshotState();
    return;
  }

  const currentCards = stockOcrUpdateCards;
  const result = stockOcrCompareCardsStock(
    appData,
    account.id,
    currentCards,
    stockOcrUpdateTargetDate
  );

  stockOcrUpdateCards = result.cards.map((card,index) => {
    const previous = currentCards[index];
    const exactMatch = Boolean(
      card.previousHolding &&
      previous.status === "recognized" &&
      previous.batchDuplicate !== true
    );

    return {
      ...card,
      manualConfirmed:previous.manualConfirmed === true,
      batchDuplicate:previous.batchDuplicate === true,
      batchDuplicateOriginal:previous.batchDuplicateOriginal,
      excludedByUser:previous.excludedByUser === true,
      selected:card.duplicate
        ? false
        : previous.selected !== false,
      status:previous.status,
      reasons:Array.isArray(previous.reasons)
        ? previous.reasons.slice()
        : [],
      resolution:previous.resolution ||
        (exactMatch ? "exact" : null),
      resolvedPriorHoldingId:
        previous.resolvedPriorHoldingId ||
        (exactMatch ? card.previousHolding.id : null),
      priorSelectionOriginal:previous.priorSelectionOriginal
    };
  });

  stockOcrUpdateComparison = result;
  stockOcrUpdateRefreshSnapshotState();
}

function stockOcrUpdateParse() {
  const account = stockOcrUpdateGetAccount();
  const rule = stockOcrUpdateGetRule(account);

  if (!account || !rule) {
    stockOcrUpdateError = "口座を選択してください。";
    render();
    return;
  }
  if (!isValidFxDateForStorage(stockOcrUpdateTargetDate)) {
    stockOcrUpdateError = "対象日を入力してください。";
    render();
    return;
  }
  if (!stockOcrUpdatePasteText.trim()) {
    stockOcrUpdateError = "OCRテキストを貼り付けてください。";
    render();
    return;
  }

  stockOcrUpdateSnapshotManual = false;
  stockOcrUpdateSnapshotValue = "";
  stockOcrUpdateMissingPriorValues = {};
  stockOcrUpdateMissingPriorError = "";

  try {
    const parsed = parseStockOcrText(
      stockOcrUpdatePasteText,
      rule
    );

    if (!parsed.success) {
      stockOcrUpdateCards = [];
      stockOcrUpdateComparison = null;
      stockOcrUpdateRefreshSnapshotState();
      stockOcrUpdateError = parsed.reasons.join(" ") ||
        "OCRテキストを解析できませんでした。";
      render();
      return;
    }

    stockOcrUpdateCards = parsed.cards.map(card => ({
      ...card,
      selected:true,
      excludedByUser:false,
      manualConfirmed:card.status === "recognized",
      batchDuplicate:false,
      resolution:null,
      resolvedPriorHoldingId:null
    }));

    stockOcrUpdateMarkBatchDuplicates();
    stockOcrUpdateRefreshComparison();

    stockOcrUpdateError = "";
    stockOcrUpdateMessage =
      stockOcrUpdateCards.length + "件の商品カードを解析しました。";
  } catch (error) {
    stockOcrUpdateCards = [];
    stockOcrUpdateComparison = null;
    stockOcrUpdateRefreshSnapshotState();
    stockOcrUpdateError = error.message ||
      "OCRテキストを解析できませんでした。";
  }

  render();
}

function stockOcrUpdateApplyCardEdit(index,field,value) {
  const card = stockOcrUpdateCards[index];
  if (!card) return;

  if (["value","pnl","costBasis","quantity"].includes(field)) {
    card[field] = toNumberOrNull(value);
    if (field === "costBasis") {
      card.costBasisSource = "manual";
    }
  } else {
    card[field] = value;
  }

  if ((field === "value" || field === "pnl") &&
      card.costBasisSource === "value-minus-pnl") {
    card.costBasis =
      typeof card.value === "number" &&
      typeof card.pnl === "number"
        ? card.value - card.pnl
        : null;
  }

  if (field === "name" || field === "wrapper") {
    card.resolution = null;
    card.resolvedPriorHoldingId = null;
    delete card.priorSelectionOriginal;

    if (card.candidateSelections) {
      delete card.candidateSelections[field];
      if (Object.keys(card.candidateSelections).length === 0) {
        delete card.candidateSelections;
        delete card.candidateOriginals;
      }
    }

    if (card.batchDuplicateOriginal) {
      card.batchDuplicateOriginal.resolution = null;
      card.batchDuplicateOriginal.resolvedPriorHoldingId = null;
    }
  }

  card.manualConfirmed = false;
  card.status = "needs-confirmation";

  const editIssues = stockOcrUpdateGetCardIssues({
    ...card,
    batchDuplicate:false
  });
  card.reasons = card.batchDuplicate
    ? ["同じ商品名・wrapperのカードが複数あります。"]
    : editIssues;

  stockOcrUpdateMarkBatchDuplicates();
  stockOcrUpdateRefreshComparison();
  render();
}

function stockOcrUpdateConfirmCard(index) {
  const card = stockOcrUpdateCards[index];
  if (!card) return;

  const issues = stockOcrUpdateGetCardIssues(card);
  if (issues.length > 0) {
    card.status = "needs-confirmation";
    card.manualConfirmed = false;
    card.reasons = issues;
    stockOcrUpdateError = issues.join(" ");
    stockOcrUpdateRefreshSnapshotState();
    render();
    return;
  }

  card.status = "recognized";
  card.manualConfirmed = true;
  card.reasons = [];
  stockOcrUpdateError = "";
  stockOcrUpdateRefreshComparison();
  render();
}

function stockOcrUpdateSelectPriorHolding(index,holdingId) {
  const card = stockOcrUpdateCards[index];
  const account = stockOcrUpdateGetAccount();
  if (!card || !account || !holdingId) return;

  const options =
    stockOcrGetAvailablePriorHoldingOptionsStateStock(
      appData,
      account.id,
      stockOcrUpdateTargetDate,
      stockOcrUpdateCards,
      index
    );
  const holding = options.find(item =>
    item.id === holdingId && item.used !== true
  );

  if (!holding) {
    stockOcrUpdateError =
      "この過去商品は別のカードで選択済みか、選択できません。";
    render();
    return;
  }

  const similarNames = Array.isArray(card.similarNames)
    ? card.similarNames
    : [];
  const normalizedName =
    stockOcrNormalizeCompareNameStock(holding.name);
  const isSimilar = similarNames.some(name =>
    stockOcrNormalizeCompareNameStock(name) === normalizedName
  ) && card.wrapper === holding.wrapper;

  const next = stockOcrSelectPriorHoldingStateStock(
    card,
    holding,
    isSimilar ? "similar" : "prior"
  );

  if (!next) {
    stockOcrUpdateError = "過去商品を選択できませんでした。";
    render();
    return;
  }

  stockOcrUpdateCards[index] = next;
  stockOcrUpdateMarkBatchDuplicates();
  stockOcrUpdateRefreshComparison();
  stockOcrUpdateError = "";
  render();
}

function stockOcrUpdateSetNew(index) {
  const card = stockOcrUpdateCards[index];
  const account = stockOcrUpdateGetAccount();
  if (!card ||
      !account ||
      card.status !== "recognized" ||
      card.duplicate === true ||
      card.batchDuplicate === true ||
      card.excludedByUser === true) {
    return;
  }

  const restored = stockOcrRestorePriorSelectionStateStock(card);
  if (!restored ||
      restored.status !== "recognized") {
    stockOcrUpdateError =
      "新規商品として確定する前に、OCRの商品名とwrapperを確認してください。";
    stockOcrUpdateCards[index] = restored || card;
    stockOcrUpdateRefreshComparison();
    render();
    return;
  }

  const previous = stockOcrGetPreviousHoldingStock(
    appData,
    account.id,
    restored.name,
    restored.wrapper,
    stockOcrUpdateTargetDate
  );

  if (previous) {
    restored.resolution = "exact";
    restored.resolvedPriorHoldingId = previous.id;
  } else {
    restored.resolution = "new";
    restored.resolvedPriorHoldingId = null;
  }

  stockOcrUpdateCards[index] = restored;
  stockOcrUpdateMarkBatchDuplicates();
  stockOcrUpdateRefreshComparison();
  stockOcrUpdateError = "";
  render();
}

function stockOcrUpdateExcludeCard(index,excluded) {
  const card = stockOcrUpdateCards[index];
  if (!card || card.duplicate === true) return;

  card.excludedByUser = excluded === true;
  card.selected = excluded !== true;

  stockOcrUpdateMarkBatchDuplicates();
  stockOcrUpdateRefreshComparison();
  stockOcrUpdateError = "";
  render();
}

function stockOcrUpdateGetMissingPriorHoldings() {
  const account = stockOcrUpdateGetAccount();
  if (!account ||
      !isValidFxDateForStorage(stockOcrUpdateTargetDate)) {
    return [];
  }

  return stockOcrGetMissingPriorHoldingsStateStock(
    appData,
    account.id,
    stockOcrUpdateTargetDate,
    stockOcrUpdateCards
  );
}

function stockOcrUpdateGetMissingPriorValues(holding) {
  if (!holding || typeof holding.id !== "string") return null;

  return stockOcrUpdateMissingPriorValues[holding.id] || {
    name:holding.name,
    wrapper:holding.wrapper,
    kind:"",
    value:""
  };
}

function stockOcrUpdateSetMissingPriorValue(
  holdingId,field,value
) {
  if (!["name","wrapper","kind","value"].includes(field)) return;

  const holding = stockOcrUpdateGetMissingPriorHoldings().find(
    item => item.id === holdingId
  );
  if (!holding) return;

  const current = stockOcrUpdateGetMissingPriorValues(holding);
  current[field] = value;
  stockOcrUpdateMissingPriorValues[holdingId] = current;
  stockOcrUpdateMissingPriorError = "";
}

function stockOcrUpdateAddMissingPriorHolding(holdingId) {
  const account = stockOcrUpdateGetAccount();
  const holding = stockOcrUpdateGetMissingPriorHoldings().find(
    item => item.id === holdingId
  );

  if (!account || !holding) {
    stockOcrUpdateMissingPriorError =
      "今回の保有として追加できる過去商品が見つかりません。";
    render();
    return;
  }

  const entered = stockOcrUpdateGetMissingPriorValues(holding);
  const values = {
    name:typeof entered.name === "string"
      ? entered.name.trim()
      : "",
    wrapper:entered.wrapper,
    kind:entered.kind,
    value:toNumberOrNull(entered.value)
  };

  if (!values.name ||
      !HOLDING_WRAPPERS.includes(values.wrapper) ||
      !HOLDING_KINDS.includes(values.kind) ||
      values.value === null) {
    stockOcrUpdateMissingPriorError =
      "商品名・wrapper・種別・評価額をすべて確認・入力してください。";
    render();
    return;
  }

  const card = stockOcrCreateMissingPriorHoldingCardStateStock(
    holding,
    values
  );

  if (!card) {
    stockOcrUpdateMissingPriorError =
      "入力内容を確認してください。";
    render();
    return;
  }

  stockOcrUpdateCards.push(card);
  delete stockOcrUpdateMissingPriorValues[holdingId];
  stockOcrUpdateMissingPriorError = "";
  stockOcrUpdateMarkBatchDuplicates();
  stockOcrUpdateRefreshComparison();
  stockOcrUpdateMessage =
    "過去商品「" + card.name +
    "」を今回の保有候補に追加しました。評価額は今回入力した値です。";
  render();
}

function stockOcrUpdateClear() {
  stockOcrUpdatePasteText = "";
  stockOcrUpdateCards = [];
  stockOcrUpdateComparison = null;
  stockOcrUpdateMissingPriorValues = {};
  stockOcrUpdateMissingPriorError = "";
  stockOcrUpdateSnapshotEnabled = true;
  stockOcrUpdateSnapshotValue = "";
  stockOcrUpdateSnapshotManual = false;
  stockOcrUpdateSnapshotState = null;
  stockOcrUpdateMessage = "";
  stockOcrUpdateError = "";
  render();
}

function stockOcrUpdateSave() {
  const account = stockOcrUpdateGetAccount();

  if (!account ||
      !isValidFxDateForStorage(stockOcrUpdateTargetDate)) {
    stockOcrUpdateError = "口座と対象日を確認してください。";
    render();
    return;
  }

  if (stockOcrUpdateCards.length === 0) {
    stockOcrUpdateError = "商品カードがありません。";
    render();
    return;
  }

  const saveState =
    stockOcrGetHoldingsSaveStateStateStock(
      stockOcrUpdateCards
    );
  const selectedCards = saveState.selectedCards;
  const selectedUnconfirmedCount =
    saveState.unresolvedCards.length;
  const canSaveHoldings = saveState.canSaveHoldings;
  const selectedConfirmedCards = canSaveHoldings
    ? selectedCards
    : [];

  const selectedCount = selectedConfirmedCards.length;
  const duplicateCount = stockOcrUpdateCards.filter(card =>
    card.duplicate
  ).length;

  const snapshotState = stockOcrUpdateRefreshSnapshotState();
  const snapshotValue = stockOcrUpdateSnapshotEnabled
    ? stockOcrUpdateSnapshotManual
      ? toNumberOrNull(stockOcrUpdateSnapshotValue)
      : snapshotState.canAutoFill
        ? snapshotState.autoValue
        : toNumberOrNull(stockOcrUpdateSnapshotValue)
    : null;

  if (stockOcrUpdateSnapshotEnabled && snapshotValue === null) {
    stockOcrUpdateError =
      "口座全体の評価額を入力してください。";
    render();
    return;
  }

  if (selectedUnconfirmedCount > 0 &&
      !stockOcrUpdateSnapshotEnabled) {
    stockOcrUpdateError =
      "選択中の未確定カードがあります。確認するか、今回は除外してください。";
    render();
    return;
  }

  if (!canSaveHoldings && !stockOcrUpdateSnapshotEnabled) {
    stockOcrUpdateError = "保存対象を選択してください。";
    render();
    return;
  }

  const existingSnapshot = snapshotState.existingSnapshot;
  const existingSnapshotMessage = existingSnapshot
    ? "\n同じ対象日の既存記録: " +
      formatYen(existingSnapshot.value) +
      "\n登録日時: " +
      (existingSnapshot.recordedAt
        ? new Date(existingSnapshot.recordedAt).toLocaleString("ja-JP")
        : "不明") +
      "\n今回の値が口座全体の評価額として採用されます。既存の記録は残ります。"
    : "\n同じ対象日の既存記録: ありません。";

  const unconfirmedMessage = selectedUnconfirmedCount > 0
    ? "\n未確定カード " + selectedUnconfirmedCount +
      "件は商品別保有に保存しません。"
    : "";

  const confirmed = window.confirm(
    "商品別保有を" + selectedCount + "件追加します。" +
    "重複は" + duplicateCount + "件です。" +
    unconfirmedMessage +
    (stockOcrUpdateSnapshotEnabled
      ? "\n口座全体の履歴を1件追加します。" +
        "\n口座全体の評価額: " + formatYen(snapshotValue)
      : "") +
    (stockOcrUpdateSnapshotEnabled
      ? existingSnapshotMessage
      : "") +
    "\n保存しますか？"
  );
  if (!confirmed) return;

  try {
    const saveCards = stockOcrUpdateCards.map(card => ({
      ...card,
      selected:canSaveHoldings &&
        card.selected !== false &&
        stockOcrIsResolvedCardStateStock(card) &&
        !card.duplicate &&
        card.excludedByUser !== true
    }));

    const result = saveStockOcrImportStock(
      account.id,
      stockOcrUpdateTargetDate,
      saveCards,
      {
        requireResolution:true,
        addAccountSnapshot:stockOcrUpdateSnapshotEnabled,
        value:snapshotValue,
        effectivePrincipal:selectedConfirmedCards.length > 0
          ? stockOcrSumFieldStock(selectedConfirmedCards,"costBasis")
          : null,
        pnl:selectedConfirmedCards.length > 0
          ? stockOcrSumFieldStock(selectedConfirmedCards,"pnl")
          : null
      }
    );

    if (result.saved) {
      appData = loadData();

      stockOcrUpdateMessage =
        "商品別保有 " + result.addedHoldings + "件を追加しました。" +
        " 重複 " + duplicateCount + "件。" +
        (selectedUnconfirmedCount > 0
          ? " 未確定カードは商品別に保存していません。"
          : "") +
        (result.addedSnapshot
          ? " 口座全体の履歴も追加しました。"
          : "");

      stockOcrUpdatePasteText = "";
      stockOcrUpdateCards = [];
      stockOcrUpdateComparison = null;
      stockOcrUpdateSnapshotEnabled = true;
      stockOcrUpdateSnapshotValue = "";
      stockOcrUpdateSnapshotManual = false;
      stockOcrUpdateSnapshotState = null;
      stockOcrUpdateError = "";
    } else {
      stockOcrUpdateMessage =
        "追加されたデータはありません。重複 " +
        duplicateCount + "件。";
    }
  } catch (error) {
    stockOcrUpdateError = error.message ||
      "株式OCRの保存に失敗しました。";
  }

  render();
}
