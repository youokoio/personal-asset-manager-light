
"use strict";

/* ---------- B-2a 暗号資産OCRの口座全体候補 ---------- */

function cryptoOcrSummaryRoundYen(value) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }

  const rounded = Math.round(value);
  return Number.isSafeInteger(rounded) ? rounded : null;
}

function cryptoOcrSummarySumYen(values) {
  if (!Array.isArray(values) || values.length === 0) return null;
  if (values.some(value =>
    typeof value !== "number" || !Number.isFinite(value)
  )) return null;

  return cryptoOcrSummaryRoundYen(
    values.reduce((sum,value) => sum + value,0)
  );
}

function cryptoOcrSummaryIsResolvedCard(card) {
  if (!card || card.status !== "recognized" ||
      card.batchDuplicate === true) {
    return false;
  }
  if (card.duplicate === true) return true;
  return ["exact","similar","prior","new"].includes(card.resolution);
}

function cryptoOcrCalculateAccountSummaryCandidates(cards,options = {}) {
  const cardList = Array.isArray(cards) ? cards : [];
  const settings = options && typeof options === "object" ? options : {};
  const valueSelectedCards = cardList.filter(card =>
    card && card.selected !== false && card.excludedByUser !== true
  );
  const selectedCards = valueSelectedCards.filter(card =>
    card.duplicate !== true
  );
  const excludedCount = cardList.filter(card =>
    card && card.duplicate !== true &&
    (card.excludedByUser === true || card.selected === false)
  ).length;
  const unresolvedCards = selectedCards.filter(card =>
    !cryptoOcrSummaryIsResolvedCard(card)
  );
  const hasUnconfirmed = settings.hasUnconfirmed === true ||
    unresolvedCards.length > 0;
  const duplicateCards = valueSelectedCards.filter(card =>
    card.duplicate === true || card.batchDuplicate === true
  );
  const validValueCards = valueSelectedCards.filter(card =>
    card.duplicate !== true && card.batchDuplicate !== true &&
    typeof card.value === "number" && Number.isFinite(card.value) &&
    card.value >= 0
  );
  const missingValueCount = valueSelectedCards.filter(card =>
    card.duplicate !== true && card.batchDuplicate !== true &&
    (typeof card.value !== "number" ||
     !Number.isFinite(card.value) || card.value < 0)
  ).length;
  const rawValueTotal = validValueCards.length > 0
    ? validValueCards.reduce((sum,card) => sum + card.value,0)
    : null;
  const valueTotal = typeof rawValueTotal === "number" &&
    Number.isFinite(rawValueTotal) ? rawValueTotal : null;
  const valueTotalComplete = valueTotal !== null &&
    missingValueCount === 0 &&
    cryptoOcrSummaryRoundYen(valueTotal) !== null &&
    cardList.length - valueSelectedCards.length === 0 &&
    duplicateCards.length === 0;

  const commonReasons = [];
  if (selectedCards.length === 0) {
    commonReasons.push("今回保存する商品がありません。");
  }
  if (excludedCount > 0) {
    commonReasons.push("今回は除外した商品があります。");
  }
  if (hasUnconfirmed) {
    commonReasons.push("今回のOCRで未確認の商品があります。");
  }

  const costBasisMissingCount = selectedCards.filter(card =>
    typeof card.costBasis !== "number" ||
    !Number.isFinite(card.costBasis) || card.costBasis < 0
  ).length;
  const pnlMissingCount = selectedCards.filter(card =>
    typeof card.pnl !== "number" || !Number.isFinite(card.pnl)
  ).length;

  const effectivePrincipalReasons = commonReasons.slice();
  if (costBasisMissingCount > 0) {
    effectivePrincipalReasons.push(
      "取得額が未入力または不正の商品があります（" +
        costBasisMissingCount + "件）。"
    );
  }

  const pnlReasons = commonReasons.slice();
  if (pnlMissingCount > 0) {
    pnlReasons.push(
      "商品別評価損益が未確定の商品があります（" +
        pnlMissingCount + "件）。"
    );
  }

  const effectivePrincipalValues = selectedCards.map(card =>
    card.costBasis
  );
  const pnlValues = selectedCards.map(card => card.pnl);

  let effectivePrincipal = null;
  if (effectivePrincipalReasons.length === 0) {
    effectivePrincipal = cryptoOcrSummarySumYen(
      effectivePrincipalValues
    );
    if (effectivePrincipal === null) {
      effectivePrincipalReasons.push(
        "有効元本の合計が安全に扱える整数円の範囲を超えています。"
      );
    }
  }

  let pnl = null;
  if (pnlReasons.length === 0) {
    pnl = cryptoOcrSummarySumYen(pnlValues);
    if (pnl === null) {
      pnlReasons.push(
        "評価損益の合計が安全に扱える整数円の範囲を超えています。"
      );
    }
  }

  let pnlCheck = null;
  if (effectivePrincipal !== null && pnl !== null &&
      valueTotalComplete) {
    const expectedPnl = cryptoOcrSummaryRoundYen(
      valueTotal - effectivePrincipal
    );
    if (expectedPnl !== null) {
      const difference = expectedPnl - pnl;
      pnlCheck = {
        expectedPnl,
        pnl,
        difference,
        matches:difference === 0
      };
    }
  }

  let inputValueCheck = null;
  if (valueTotalComplete &&
      typeof settings.inputValue === "number" &&
      Number.isFinite(settings.inputValue) &&
      settings.inputValue >= 0) {
    const difference = cryptoOcrSummaryRoundYen(
      valueTotal - settings.inputValue
    );
    if (difference !== null) {
      inputValueCheck = {
        valueTotal,
        inputValue:settings.inputValue,
        difference,
        matches:difference === 0
      };
    }
  }

  return {
    valueTotal,
    valueTotalComplete,
    effectivePrincipal,
    effectivePrincipalReasons,
    pnl,
    pnlReasons,
    pnlCheck,
    inputValueCheck,
    includedCount:selectedCards.length,
    excludedCount,
    unresolvedCount:unresolvedCards.length,
    hasUnconfirmed
  };
}
