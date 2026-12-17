"use strict";

/* ---------- S24b 暗号資産OCR更新画面の状態・操作 ---------- */

let cryptoOcrUpdateReturnTab = "crypto";
let cryptoOcrUpdateReturnAccountId = null;
let cryptoOcrUpdateAccountId = "";
let cryptoOcrUpdateTargetDate = "";
let cryptoOcrUpdatePasteText = "";
let cryptoOcrUpdateCards = [];
let cryptoOcrUpdateComparison = null;
let cryptoOcrUpdateMissingPriorValues = {};
let cryptoOcrUpdateMissingPriorError = "";
let cryptoOcrUpdateSnapshotEnabled = true;
let cryptoOcrUpdateSnapshotValue = "";
let cryptoOcrUpdateSnapshotManuallyEdited = false;
let cryptoOcrUpdateEffectivePrincipal = "";
let cryptoOcrUpdateSnapshotPnl = "";
let cryptoOcrUpdateMessage = "";
let cryptoOcrUpdateError = "";

function openCryptoOcrUpdate(accountId = null) {
  cryptoOcrUpdateReturnTab = currentTab;
  cryptoOcrUpdateReturnAccountId = selectedAccountId;
  currentTab = "crypto-update";
  selectedAccountId = null;
  cryptoOcrUpdateAccountId = accountId || "";
  cryptoOcrUpdateTargetDate = "";
  cryptoOcrUpdatePasteText = "";
  cryptoOcrUpdateCards = [];
  cryptoOcrUpdateComparison = null;
  cryptoOcrUpdateMissingPriorValues = {};
  cryptoOcrUpdateMissingPriorError = "";
  cryptoOcrUpdateSnapshotEnabled = true;
  cryptoOcrUpdateSnapshotValue = "";
  cryptoOcrUpdateSnapshotManuallyEdited = false;
  cryptoOcrUpdateEffectivePrincipal = "";
  cryptoOcrUpdateSnapshotPnl = "";
  cryptoOcrUpdateMessage = "";
  cryptoOcrUpdateError = "";
}

function closeCryptoOcrUpdate() {
  currentTab = cryptoOcrUpdateReturnTab;
  selectedAccountId = cryptoOcrUpdateReturnAccountId;
  cryptoOcrUpdateError = "";
  cryptoOcrUpdateMessage = "";
}

function cryptoOcrUpdateGetAccount(accountId = cryptoOcrUpdateAccountId) {
  return appData.accounts.find(account =>
    account.id === accountId &&
    account.type === "crypto" &&
    account.category === "crypto"
  ) || null;
}

function cryptoOcrUpdateGetAccounts() {
  return appData.accounts.filter(account =>
    account.type === "crypto" && account.category === "crypto"
  );
}

function cryptoOcrUpdateMarkBatchDuplicates() {
  const groups = new Map();

  for (const card of cryptoOcrUpdateCards) {
    if (!card) continue;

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
        card.selected = original.selected !== false;
        delete card.batchDuplicateOriginal;
      }
    }
    card.batchDuplicate = false;

    if (card.duplicate === true ||
        card.selected === false ||
        card.excludedByUser === true) continue;

    const code = cryptoOcrNormalizeCode(card.code || "");
    const name = cryptoOcrNormalizeName(
      card.productName || card.name || ""
    );
    const key = code ? "code:" + code : name ? "name:" + name : "";
    if (!key) continue;
    if (!groups.has(key)) groups.set(key,[]);
    groups.get(key).push(card);
  }

  for (const group of groups.values()) {
    if (group.length < 2) continue;
    for (const card of group) {
      card.batchDuplicateOriginal = {
        status:card.status,
        manualConfirmed:card.manualConfirmed,
        reasons:Array.isArray(card.reasons) ? card.reasons.slice() : [],
        resolution:card.resolution || null,
        resolvedPriorHoldingId:card.resolvedPriorHoldingId || null,
        selected:card.selected !== false
      };
      card.batchDuplicate = true;
      card.manualConfirmed = false;
      card.status = "unconfirmed";
      card.resolution = null;
      card.resolvedPriorHoldingId = null;
      card.reasons = ["同じ銘柄コードまたは商品名のカードが複数あります。内容を確認し、重複カードは今回は除外してください。"];
    }
  }
}

function cryptoOcrUpdateRefreshSnapshotTotal() {
  const summary = cryptoOcrCalculateSnapshotTotal(cryptoOcrUpdateCards);
  if (!cryptoOcrUpdateSnapshotManuallyEdited) {
    cryptoOcrUpdateSnapshotValue = summary.total === null
      ? ""
      : String(summary.total);
  }
  return summary;
}

function cryptoOcrUpdateGetSummaryCandidates() {
  const saveState = cryptoOcrGetHoldingsSaveState(
    cryptoOcrUpdateCards
  );
  const hasUnconfirmed = saveState.unresolvedCards.length > 0 ||
    cryptoOcrUpdateGetMissingPriorHoldings().length > 0;

  return cryptoOcrCalculateAccountSummaryCandidates(
    cryptoOcrUpdateCards,
    {
      hasUnconfirmed,
      inputValue:toNumberOrNull(cryptoOcrUpdateSnapshotValue)
    }
  );
}

function cryptoOcrUpdateApplySummaryCandidate(field) {
  const summary = cryptoOcrUpdateGetSummaryCandidates();

  if (field === "effectivePrincipal" &&
      summary.effectivePrincipal !== null) {
    cryptoOcrUpdateEffectivePrincipal =
      String(summary.effectivePrincipal);
    cryptoOcrUpdateMessage = "有効元本の候補を入力欄に反映しました。保存前に確認してください。";
    cryptoOcrUpdateError = "";
  } else if (field === "pnl" && summary.pnl !== null) {
    cryptoOcrUpdateSnapshotPnl = String(summary.pnl);
    cryptoOcrUpdateMessage = "評価損益の候補を入力欄に反映しました。保存前に確認してください。";
    cryptoOcrUpdateError = "";
  } else {
    cryptoOcrUpdateError = "候補を算出できないため、入力欄に反映できません。";
  }

  render();
}

function cryptoOcrUpdateClearPriorCostBasis(card) {
  if (!card || card.costBasisSource !== "prior") return card;
  card.costBasis = null;
  if (card.pnlCalculatedFromCostBasis === true) card.pnl = null;
  delete card.costBasisSource;
  delete card.costBasisPriorHoldingId;
  delete card.costBasisPriorDate;
  delete card.pnlCalculatedFromCostBasis;
  delete card.costBasisCarryForwardConfirmed;
  delete card.costBasisCarryForwardDeclined;
  delete card.costBasisQuantityChanged;
  delete card.costBasisQuantityPrior;
  delete card.costBasisQuantityCurrent;
  return card;
}

function cryptoOcrUpdateRefreshComparison() {
  const account = cryptoOcrUpdateGetAccount();

  if (!account ||
      !isValidFxDateForStorage(cryptoOcrUpdateTargetDate) ||
      cryptoOcrUpdateCards.length === 0) {
    cryptoOcrUpdateComparison = null;
    cryptoOcrUpdateRefreshSnapshotTotal();
    return null;
  }

  const currentCards = cryptoOcrUpdateCards;
  const result = compareCryptoOcrHoldings(
    appData,
    account.id,
    currentCards,
    cryptoOcrUpdateTargetDate
  );

  cryptoOcrUpdateCards = result.cards.map((card,index) => {
    const previous = currentCards[index] || {};
    const exactMatch = Boolean(
      card.previousHolding &&
      previous.status === "recognized" &&
      previous.batchDuplicate !== true
    );

    return {
      ...card,
      selected:card.duplicate === true
        ? false
        : previous.selected !== false,
      excludedByUser:previous.excludedByUser === true,
      manualConfirmed:previous.manualConfirmed === true,
      batchDuplicate:previous.batchDuplicate === true,
      batchDuplicateOriginal:previous.batchDuplicateOriginal,
      status:previous.status || card.status,
      reasons:Array.isArray(previous.reasons)
        ? previous.reasons.slice()
        : (Array.isArray(card.reasons) ? card.reasons.slice() : []),
      resolution:previous.resolution ||
        (exactMatch ? "exact" : null),
      resolvedPriorHoldingId:previous.resolvedPriorHoldingId ||
        (exactMatch ? card.previousHolding.id : null),
      previousHolding:previous.resolution === "prior" &&
        previous.previousHolding &&
        previous.resolvedPriorHoldingId === previous.previousHolding.id
          ? previous.previousHolding
          : card.previousHolding,
      priorSelectionOriginal:previous.priorSelectionOriginal
    };
  });

  cryptoOcrUpdateComparison = result;
  cryptoOcrUpdateRefreshSnapshotTotal();
  return result;
}

function cryptoOcrUpdateParse() {
  const account = cryptoOcrUpdateGetAccount();

  if (!account) {
    cryptoOcrUpdateError = "暗号資産口座を選択してください。";
    render();
    return;
  }
  if (!isValidFxDateForStorage(cryptoOcrUpdateTargetDate)) {
    cryptoOcrUpdateError = "対象日を入力してください。";
    render();
    return;
  }
  if (!cryptoOcrUpdatePasteText.trim()) {
    cryptoOcrUpdateError = "OCRテキストを貼り付けてください。";
    render();
    return;
  }

  cryptoOcrUpdateMissingPriorValues = {};
  cryptoOcrUpdateMissingPriorError = "";
  cryptoOcrUpdateSnapshotValue = "";
  cryptoOcrUpdateSnapshotManuallyEdited = false;
  cryptoOcrUpdateEffectivePrincipal = "";
  cryptoOcrUpdateSnapshotPnl = "";

  try {
    const parsed = parseCryptoOcrText(cryptoOcrUpdatePasteText);
    if (!parsed.success || parsed.cards.length === 0) {
      cryptoOcrUpdateCards = [];
      cryptoOcrUpdateComparison = null;
      cryptoOcrUpdateError = parsed.reasons && parsed.reasons.length > 0
        ? parsed.reasons.join(" ")
        : "現物の保有商品を読み取れませんでした。対象画面を確認してください。";
      render();
      return;
    }

    cryptoOcrUpdateCards = parsed.cards.map(card => ({
      ...card,
      selected:true,
      excludedByUser:false,
      manualConfirmed:card.status === "recognized",
      batchDuplicate:false,
      resolution:null,
      resolvedPriorHoldingId:null
    }));

    cryptoOcrUpdateMarkBatchDuplicates();
    cryptoOcrUpdateRefreshComparison();
    cryptoOcrUpdateError = "";
    cryptoOcrUpdateMessage =
      cryptoOcrUpdateCards.length + "件の商品カードを解析しました。" +
      (parsed.ignoredCount > 0
        ? " 対象外 " + parsed.ignoredCount + "件は取り込みませんでした。"
        : "");
  } catch (error) {
    cryptoOcrUpdateCards = [];
    cryptoOcrUpdateComparison = null;
    cryptoOcrUpdateError = error.message ||
      "暗号資産OCRテキストを解析できませんでした。";
  }

  render();
}

function cryptoOcrUpdateGetCardIssues(card) {
  const issues = [];
  if (!card || typeof card.productName !== "string" ||
      !card.productName.trim()) {
    issues.push("銘柄名を確定してください。");
  }
  if (!card || card.wrapper !== "なし" ||
      card.kind !== "暗号資産") {
    issues.push("商品区分が正しくありません。");
  }
  if (!card || typeof card.value !== "number" ||
      !Number.isFinite(card.value) || card.value < 0) {
    issues.push("評価額（円）を数値で確定してください。");
  }
  if (card && card.batchDuplicate === true) {
    issues.push("重複カードを解消してください。");
  }
  return issues;
}

function cryptoOcrUpdateApplyCardEdit(index,field,value) {
  const card = cryptoOcrUpdateCards[index];
  if (!card || !["productName","value","quantity","costBasis","pnl"].includes(field)) return;

  if (["value","quantity","costBasis","pnl"].includes(field)) {
    card[field] = toNumberOrNull(value);
  } else {
    card[field] = String(value);
  }

  if (field === "productName") {
    cryptoOcrUpdateClearPriorCostBasis(card);
    card.resolution = null;
    card.resolvedPriorHoldingId = null;
    delete card.priorSelectionOriginal;
  }

  if (["value","costBasis"].includes(field) &&
      card.pnlCalculatedFromCostBasis === true) {
    card.pnl = null;
    delete card.pnlCalculatedFromCostBasis;
  }
  if (field === "quantity" && card.costBasisSource === "prior" &&
      card.previousHolding &&
      typeof card.previousHolding.quantity === "number" &&
      Number.isFinite(card.previousHolding.quantity) &&
      card.quantity !== card.previousHolding.quantity) {
    const keepCostBasis = window.confirm(
      "数量が前回の記録と異なります。引き継いだ取得額をこのまま使用しますか？\n前回数量：" +
      card.previousHolding.quantity + "\n今回数量：" + card.quantity
    );
    card.costBasisQuantityChanged = true;
    card.costBasisQuantityPrior = card.previousHolding.quantity;
    card.costBasisQuantityCurrent = card.quantity;
    if (!keepCostBasis) {
      cryptoOcrUpdateClearPriorCostBasis(card);
      card.costBasisQuantityChanged = true;
      card.costBasisQuantityPrior = card.previousHolding.quantity;
      card.costBasisQuantityCurrent = card.quantity;
    }
  }
  if (field === "costBasis") {
    const wasCalculated = card.pnlCalculatedFromCostBasis === true;
    const enteredCostBasis = card.costBasis;
    cryptoOcrUpdateClearPriorCostBasis(card);
    card.costBasis = enteredCostBasis;
    if (wasCalculated) {
      card.pnl = null;
      delete card.pnlCalculatedFromCostBasis;
    }
  }
  if (field === "pnl") {
    delete card.pnlCalculatedFromCostBasis;
  }

  card.manualConfirmed = false;
  card.status = "unconfirmed";
  card.reasons = cryptoOcrUpdateGetCardIssues(card);
  cryptoOcrUpdateMarkBatchDuplicates();
  cryptoOcrUpdateRefreshComparison();
  cryptoOcrUpdateError = "";
  render();
}

function cryptoOcrUpdateConfirmCard(index) {
  const card = cryptoOcrUpdateCards[index];
  if (!card) return;

  const issues = cryptoOcrUpdateGetCardIssues(card);
  if (issues.length > 0) {
    card.status = "unconfirmed";
    card.manualConfirmed = false;
    card.reasons = issues;
    cryptoOcrUpdateError = issues.join(" ");
    render();
    return;
  }

  card.status = "recognized";
  card.manualConfirmed = true;
  card.reasons = [];
  cryptoOcrUpdateRefreshComparison();
  cryptoOcrUpdateError = "";
  render();
}

function cryptoOcrUpdateSelectPriorHolding(index,holdingId) {
  const card = cryptoOcrUpdateCards[index];
  const account = cryptoOcrUpdateGetAccount();
  if (!card || !account || !holdingId) return;

  const options = cryptoOcrGetPriorHoldingOptions(
    appData,
    account.id,
    cryptoOcrUpdateTargetDate,
    cryptoOcrUpdateCards,
    index
  );
  const holding = options.find(item =>
    item.id === holdingId && item.used !== true
  );

  if (!holding) {
    cryptoOcrUpdateError = "この過去商品は別のカードで選択済みか、選択できません。";
    render();
    return;
  }

  if (!card.priorSelectionOriginal) {
    card.priorSelectionOriginal = {
      productName:card.productName,
      code:card.code,
      name:card.name
    };
  }

  let next = cryptoOcrSelectPriorHoldingState(
    card,
    holding,
    "prior"
  );
  if (!next) {
    cryptoOcrUpdateError = "過去商品を選択できませんでした。";
    render();
    return;
  }

  if (next.costBasis === null || next.costBasis === undefined) {
    const priorCostBasis = holding.costBasis;
    const validPriorCostBasis = typeof priorCostBasis === "number" &&
      Number.isFinite(priorCostBasis) && priorCostBasis >= 0;
    if (validPriorCostBasis) {
      const quantityChanged = typeof card.quantity === "number" &&
        Number.isFinite(card.quantity) &&
        typeof holding.quantity === "number" &&
        Number.isFinite(holding.quantity) &&
        card.quantity !== holding.quantity;
      const quantityNote = quantityChanged
        ? "\n数量が前回と異なります（前回：" + holding.quantity +
          "／今回：" + card.quantity + "）。数量差を確認したうえで引き継いでください。"
        : "";
      const confirmed = window.confirm(
        "過去の取得額を引き継ぎますか？\n記録日：" +
        (holding.asOfDate || "不明") +
        "\n取得額：" + formatYen(priorCostBasis) +
        quantityNote +
        "\n引き継ぐ場合は「OK」を選択してください。"
      );
      next.costBasisQuantityChanged = quantityChanged;
      next.costBasisQuantityPrior = holding.quantity === undefined
        ? null : holding.quantity;
      next.costBasisQuantityCurrent = card.quantity === undefined
        ? null : card.quantity;
      if (confirmed) {
        next = cryptoOcrApplyPriorCostBasisState(next,holding) || next;
        next.costBasisCarryForwardConfirmed = true;
      } else {
        next.costBasisCarryForwardDeclined = true;
      }
    }
  }

  cryptoOcrUpdateCards[index] = next;
  cryptoOcrUpdateMarkBatchDuplicates();
  cryptoOcrUpdateRefreshComparison();
  cryptoOcrUpdateError = "";
  render();
}

function cryptoOcrUpdateApplyCalculatedPnl(index) {
  const card = cryptoOcrUpdateCards[index];
  if (!card) return;

  const suggestions = cryptoOcrGetCalculationSuggestions(card);
  if (suggestions.pnl === null) {
    cryptoOcrUpdateError = "評価額と取得額がそろっていないため、損益を計算できません。";
    render();
    return;
  }

  const next = cryptoOcrApplyCalculatedPnlState(card);
  if (!next) {
    cryptoOcrUpdateError = "損益の計算候補を作成できませんでした。";
    render();
    return;
  }

  cryptoOcrUpdateCards[index] = next;
  cryptoOcrUpdateError = "";
  cryptoOcrUpdateMessage = "損益の計算結果を採用しました。保存前に内容を確認してください。";
  render();
}

function cryptoOcrUpdateSetNew(index) {
  const card = cryptoOcrUpdateCards[index];
  if (!card || card.status !== "recognized" ||
      card.duplicate === true || card.batchDuplicate === true ||
      card.excludedByUser === true) return;

  const restored = {...card};
  cryptoOcrUpdateClearPriorCostBasis(restored);
  if (card.priorSelectionOriginal) {
    restored.productName = card.priorSelectionOriginal.productName;
    restored.code = card.priorSelectionOriginal.code;
    restored.name = card.priorSelectionOriginal.name;
    delete restored.priorSelectionOriginal;
  }

  const previous = restored.code
    ? appData.holdings
        .filter(item => item.accountId === cryptoOcrUpdateAccountId &&
          item.asOfDate < cryptoOcrUpdateTargetDate &&
          cryptoOcrExtractCodeFromHoldingName(item.name) ===
            cryptoOcrNormalizeCode(restored.code))
        .sort((a,b) => b.asOfDate.localeCompare(a.asOfDate) ||
          String(b.recordedAt || "").localeCompare(String(a.recordedAt || "")))[0] || null
    : null;

  restored.resolution = previous ? "exact" : "new";
  restored.resolvedPriorHoldingId = previous ? previous.id : null;
  cryptoOcrUpdateCards[index] = restored;
  cryptoOcrUpdateMarkBatchDuplicates();
  cryptoOcrUpdateRefreshComparison();
  cryptoOcrUpdateError = "";
  render();
}

function cryptoOcrUpdateExcludeCard(index,excluded) {
  const card = cryptoOcrUpdateCards[index];
  if (!card || card.duplicate === true) return;
  card.excludedByUser = excluded === true;
  card.selected = excluded !== true;
  cryptoOcrUpdateMarkBatchDuplicates();
  cryptoOcrUpdateRefreshComparison();
  cryptoOcrUpdateError = "";
  render();
}

function cryptoOcrUpdateGetMissingPriorHoldings() {
  const account = cryptoOcrUpdateGetAccount();
  if (!account || !isValidFxDateForStorage(cryptoOcrUpdateTargetDate)) return [];
  return cryptoOcrGetMissingPriorHoldings(
    appData,
    account.id,
    cryptoOcrUpdateTargetDate,
    cryptoOcrUpdateCards
  );
}

function cryptoOcrUpdateGetMissingPriorValues(holding) {
  if (!holding || typeof holding.id !== "string") return null;
  return cryptoOcrUpdateMissingPriorValues[holding.id] || {
    name:holding.name,
    wrapper:"なし",
    kind:"暗号資産",
    value:""
  };
}

function cryptoOcrUpdateSetMissingPriorValue(holdingId,field,value) {
  if (!["name","wrapper","kind","value"].includes(field)) return;
  const holding = cryptoOcrUpdateGetMissingPriorHoldings().find(item =>
    item.id === holdingId
  );
  if (!holding) return;
  const current = cryptoOcrUpdateGetMissingPriorValues(holding);
  current[field] = value;
  cryptoOcrUpdateMissingPriorValues[holdingId] = current;
  cryptoOcrUpdateMissingPriorError = "";
}

function cryptoOcrUpdateAddMissingPriorHolding(holdingId) {
  const holding = cryptoOcrUpdateGetMissingPriorHoldings().find(item =>
    item.id === holdingId
  );
  if (!holding) {
    cryptoOcrUpdateMissingPriorError = "今回の保有として追加できる過去商品が見つかりません。";
    render();
    return;
  }

  const entered = cryptoOcrUpdateGetMissingPriorValues(holding);
  const values = {
    name:typeof entered.name === "string" ? entered.name.trim() : "",
    wrapper:entered.wrapper,
    kind:entered.kind,
    value:toNumberOrNull(entered.value)
  };

  if (!values.name || values.wrapper !== "なし" ||
      values.kind !== "暗号資産" || values.value === null ||
      values.value < 0) {
    cryptoOcrUpdateMissingPriorError = "銘柄名と評価額（円）を入力・確認してください。";
    render();
    return;
  }

  const card = cryptoOcrCreateMissingPriorHoldingCard(holding,values);
  if (!card) {
    cryptoOcrUpdateMissingPriorError = "入力内容を確認してください。";
    render();
    return;
  }

  cryptoOcrUpdateCards.push(card);
  delete cryptoOcrUpdateMissingPriorValues[holdingId];
  cryptoOcrUpdateMissingPriorError = "";
  cryptoOcrUpdateMarkBatchDuplicates();
  cryptoOcrUpdateRefreshComparison();
  cryptoOcrUpdateMessage = "過去商品「" + card.productName +
    "」を今回の保有候補に追加しました。評価額は今回入力した値です。";
  render();
}

function cryptoOcrUpdateClear() {
  cryptoOcrUpdatePasteText = "";
  cryptoOcrUpdateCards = [];
  cryptoOcrUpdateComparison = null;
  cryptoOcrUpdateMissingPriorValues = {};
  cryptoOcrUpdateMissingPriorError = "";
  cryptoOcrUpdateSnapshotEnabled = true;
  cryptoOcrUpdateSnapshotValue = "";
  cryptoOcrUpdateSnapshotManuallyEdited = false;
  cryptoOcrUpdateEffectivePrincipal = "";
  cryptoOcrUpdateSnapshotPnl = "";
  cryptoOcrUpdateMessage = "";
  cryptoOcrUpdateError = "";
  render();
}

function cryptoOcrUpdateSave() {
  const account = cryptoOcrUpdateGetAccount();
  if (!account || !isValidFxDateForStorage(cryptoOcrUpdateTargetDate)) {
    cryptoOcrUpdateError = "口座と対象日を確認してください。";
    render();
    return;
  }

  const saveState = cryptoOcrGetHoldingsSaveState(cryptoOcrUpdateCards);
  const canSaveHoldings = saveState.canSaveHoldings;
  const unresolvedCount = saveState.unresolvedCards.length;
  const snapshotValue = cryptoOcrUpdateSnapshotEnabled
    ? toNumberOrNull(cryptoOcrUpdateSnapshotValue)
    : null;
  const effectivePrincipal = cryptoOcrUpdateSnapshotEnabled
    ? toNumberOrNull(cryptoOcrUpdateEffectivePrincipal)
    : null;
  const pnl = cryptoOcrUpdateSnapshotEnabled
    ? toNumberOrNull(cryptoOcrUpdateSnapshotPnl)
    : null;

  if (cryptoOcrUpdateSnapshotEnabled &&
      (snapshotValue === null || snapshotValue < 0)) {
    cryptoOcrUpdateError = "口座全体の評価額を入力してください。";
    render();
    return;
  }
  if (cryptoOcrUpdateSnapshotEnabled &&
      cryptoOcrUpdateEffectivePrincipal !== "" &&
      (effectivePrincipal === null || effectivePrincipal < 0)) {
    cryptoOcrUpdateError = "実効元本の入力値が正しくありません。";
    render();
    return;
  }
  if (cryptoOcrUpdateSnapshotEnabled &&
      cryptoOcrUpdateSnapshotPnl !== "" && pnl === null) {
    cryptoOcrUpdateError = "評価損益の入力値が正しくありません。";
    render();
    return;
  }
  if (!canSaveHoldings && !cryptoOcrUpdateSnapshotEnabled) {
    cryptoOcrUpdateError = unresolvedCount > 0
      ? "未確定カードがあります。確認するか、今回は除外してください。"
      : "保存対象を選択してください。";
    render();
    return;
  }

  const addSnapshot = cryptoOcrUpdateSnapshotEnabled;
  const saveHoldings = canSaveHoldings;
  const saveCards = cryptoOcrUpdateCards.map(card => ({
    ...card,
    selected:saveHoldings && card.selected !== false &&
      cryptoOcrIsResolvedCardState(card) &&
      card.duplicate !== true && card.excludedByUser !== true
  }));

  const message =
    (saveHoldings ? "商品別保有を" + saveState.selectedCards.length + "件追加します。" : "商品別保有は追加しません。") +
    (unresolvedCount > 0 ? " 未確定カード " + unresolvedCount + "件は商品別に保存しません。" : "") +
    (addSnapshot ? "\n口座全体の履歴を1件追加します。評価額：" + formatYen(snapshotValue) : "") +
    (addSnapshot && effectivePrincipal !== null
      ? "\n有効元本：" + formatYen(effectivePrincipal)
      : "") +
    (addSnapshot && pnl !== null
      ? "\n評価損益：" + formatSignedYen(pnl)
      : "") +
    "\n保存しますか？";

  if (!window.confirm(message)) return;

  try {
    const result = saveCryptoOcrImport(
      account.id,
      cryptoOcrUpdateTargetDate,
      saveCards,
      {
        saveHoldings,
        addAccountSnapshot:addSnapshot,
        requireResolution:true,
        value:snapshotValue,
        effectivePrincipal,
        pnl
      }
    );

    appData = loadData();
    cryptoOcrUpdateMessage =
      "商品別保有 " + result.addedHoldings + "件、口座全体の履歴 " +
      (result.addedSnapshot ? "1件" : "0件") + "を追加しました。";
    if (unresolvedCount > 0) {
      cryptoOcrUpdateMessage += " 未確定カードは商品別に保存していません。";
    }
    cryptoOcrUpdatePasteText = "";
    cryptoOcrUpdateCards = [];
    cryptoOcrUpdateComparison = null;
    cryptoOcrUpdateMissingPriorValues = {};
    cryptoOcrUpdateSnapshotEnabled = true;
    cryptoOcrUpdateSnapshotValue = "";
    cryptoOcrUpdateSnapshotManuallyEdited = false;
    cryptoOcrUpdateEffectivePrincipal = "";
    cryptoOcrUpdateSnapshotPnl = "";
    cryptoOcrUpdateError = "";
  } catch (error) {
    cryptoOcrUpdateError = error.message || "暗号資産OCRの保存に失敗しました。";
  }

  render();
}
