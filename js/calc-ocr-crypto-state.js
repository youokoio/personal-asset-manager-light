"use strict";

/* ---------- S24b 暗号資産OCRの確定状態 ---------- */

const CRYPTO_OCR_RESOLUTIONS_STATE = [
  "exact",
  "similar",
  "prior",
  "new"
];

function cryptoOcrIsResolvedCardState(card) {
  if (!card || card.status !== "recognized" ||
      card.batchDuplicate === true) {
    return false;
  }
  if (card.duplicate === true) return true;
  return CRYPTO_OCR_RESOLUTIONS_STATE.includes(card.resolution);
}

function cryptoOcrGetHoldingsSaveState(cards) {
  const cardList = Array.isArray(cards) ? cards : [];
  const selectedCards = cardList.filter(card =>
    card && card.duplicate !== true &&
    card.selected !== false && card.excludedByUser !== true
  );
  const unresolvedCards = selectedCards.filter(card =>
    !cryptoOcrIsResolvedCardState(card)
  );
  return {
    selectedCards,
    unresolvedCards,
    canSaveHoldings:selectedCards.length > 0 &&
      unresolvedCards.length === 0
  };
}

function cryptoOcrCalculateSnapshotTotal(cards) {
  const cardList = Array.isArray(cards) ? cards : [];
  const selectedCards = cardList.filter(card =>
    card && card.selected !== false &&
    card.excludedByUser !== true
  );
  const duplicateCards = selectedCards.filter(card =>
    card.duplicate === true || card.batchDuplicate === true
  );
  const validCards = selectedCards.filter(card =>
    card.duplicate !== true &&
    card.batchDuplicate !== true &&
    typeof card.value === "number" &&
    Number.isFinite(card.value) &&
    card.value >= 0
  );
  const missingValueCards = selectedCards.filter(card =>
    card.duplicate !== true &&
    card.batchDuplicate !== true &&
    (typeof card.value !== "number" ||
     !Number.isFinite(card.value) ||
     card.value < 0)
  );

  return {
    total:validCards.length > 0
      ? validCards.reduce((sum,card) => sum + card.value,0)
      : null,
    includedCount:validCards.length,
    missingValueCount:missingValueCards.length,
    excludedCount:cardList.length - selectedCards.length,
    duplicateCount:duplicateCards.length
  };
}

function cryptoOcrCalculatePnlFromCostBasis(value,costBasis) {
  if (typeof value !== "number" ||
      !Number.isFinite(value) ||
      value < 0 ||
      typeof costBasis !== "number" ||
      !Number.isFinite(costBasis) ||
      costBasis < 0) {
    return null;
  }

  return value - costBasis;
}

function cryptoOcrGetCalculationSuggestions(card) {
  if (!card || typeof card !== "object") {
    return {pnl:null,unitPrice:null};
  }

  const pnl = card.pnl === null || card.pnl === undefined
    ? cryptoOcrCalculatePnlFromCostBasis(
        card.value,
        card.costBasis
      )
    : null;
  const unitPrice =
    typeof card.value === "number" &&
    Number.isFinite(card.value) &&
    card.value >= 0 &&
    typeof card.quantity === "number" &&
    Number.isFinite(card.quantity) &&
    card.quantity > 0
      ? card.value / card.quantity
      : null;

  return {pnl,unitPrice};
}

function cryptoOcrApplyCalculatedPnlState(card) {
  const suggestions = cryptoOcrGetCalculationSuggestions(card);
  if (suggestions.pnl === null) return null;

  return {
    ...card,
    pnl:suggestions.pnl,
    pnlCalculatedFromCostBasis:true
  };
}

function cryptoOcrApplyPriorCostBasisState(card,holding) {
  if (!card || !holding ||
      typeof holding.id !== "string" ||
      typeof holding.costBasis !== "number" ||
      !Number.isFinite(holding.costBasis) ||
      holding.costBasis < 0) {
    return null;
  }

  return {
    ...card,
    costBasis:holding.costBasis,
    costBasisSource:"prior",
    costBasisPriorHoldingId:holding.id,
    costBasisPriorDate:holding.asOfDate || null,
    pnlCalculatedFromCostBasis:false
  };
}

function cryptoOcrGetPriorHoldingOptions(
  data,accountId,targetDate,cards = [],currentIndex = -1
) {
  if (!data || !Array.isArray(data.holdings) ||
      !isValidFxDateForStorage(targetDate)) return [];

  const latestByName = new Map();
  for (const item of data.holdings) {
    if (!item || item.accountId !== accountId ||
        typeof item.id !== "string" || !item.id ||
        typeof item.name !== "string" || !item.name.trim() ||
        item.wrapper !== "なし" || item.kind !== "暗号資産" ||
        !isValidFxDateForStorage(item.asOfDate) ||
        item.asOfDate >= targetDate) continue;

    const key = cryptoOcrNormalizeName(item.name);
    if (!key) continue;
    const current = latestByName.get(key);
    if (!current || item.asOfDate > current.asOfDate ||
        (item.asOfDate === current.asOfDate &&
         String(item.recordedAt || "") >
         String(current.recordedAt || ""))) {
      latestByName.set(key,item);
    }
  }

  const usedIds = new Set(
    cards.filter((card,index) => index !== currentIndex && card &&
      card.selected !== false && card.excludedByUser !== true)
      .map(card => card && card.resolvedPriorHoldingId)
      .filter(Boolean)
  );

  return Array.from(latestByName.values())
    .sort((a,b) =>
      b.asOfDate.localeCompare(a.asOfDate) ||
      a.name.localeCompare(b.name,"ja")
    )
    .map(item => ({
      id:item.id,
      name:item.name,
      wrapper:item.wrapper,
      asOfDate:item.asOfDate,
      quantity:item.quantity === undefined ? null : item.quantity,
      costBasis:item.costBasis === undefined ? null : item.costBasis,
      pnl:item.pnl === undefined ? null : item.pnl,
      recordedAt:item.recordedAt || null,
      used:usedIds.has(item.id)
    }));
}

function cryptoOcrSelectPriorHoldingState(card,holding,resolution) {
  if (!card || !holding ||
      !["similar","prior"].includes(resolution) ||
      typeof holding.name !== "string" || !holding.name.trim()) {
    return null;
  }

  const next = {
    ...card,
    productName:holding.name,
    wrapper:"なし",
    kind:"暗号資産",
    status:typeof card.value === "number" && Number.isFinite(card.value)
      ? "recognized" : "unconfirmed",
    manualConfirmed:typeof card.value === "number" &&
      Number.isFinite(card.value),
    reasons:typeof card.value === "number" && Number.isFinite(card.value)
      ? [] : ["評価額（円）を確認してください。"],
    resolution,
    resolvedPriorHoldingId:holding.id,
    previousHolding:holding,
    excludedByUser:false,
    selected:true
  };

  if (next.costBasisSource === "prior" &&
      next.costBasisPriorHoldingId !== holding.id) {
    next.costBasis = null;
    if (next.pnlCalculatedFromCostBasis === true) {
      next.pnl = null;
    }
    delete next.costBasisSource;
    delete next.costBasisPriorHoldingId;
    delete next.costBasisPriorDate;
    delete next.pnlCalculatedFromCostBasis;
  }

  return next;
}

function cryptoOcrGetMissingPriorHoldings(
  data,accountId,targetDate,cards
) {
  if (!data || !Array.isArray(data.holdings) ||
      !Array.isArray(cards) ||
      !isValidFxDateForStorage(targetDate)) return [];

  const latestByName = new Map();
  for (const item of data.holdings) {
    if (!item || item.accountId !== accountId ||
        typeof item.name !== "string" || !item.name.trim() ||
        item.wrapper !== "なし" || item.kind !== "暗号資産" ||
        !isValidFxDateForStorage(item.asOfDate) ||
        item.asOfDate >= targetDate) continue;
    const key = cryptoOcrNormalizeName(item.name);
    if (!key) continue;
    const current = latestByName.get(key);
    if (!current || item.asOfDate > current.asOfDate ||
        (item.asOfDate === current.asOfDate &&
         String(item.recordedAt || "") >
         String(current.recordedAt || ""))) {
      latestByName.set(key,item);
    }
  }

  return Array.from(latestByName.values())
    .filter(holding => !cards.some(card => {
      if (!card) return false;
      if (card.resolvedPriorHoldingId === holding.id) return true;
      const holdingCode = cryptoOcrExtractCodeFromHoldingName(
        holding.name
      );
      const cardCode = cryptoOcrNormalizeCode(card.code || "");
      if (holdingCode && cardCode && holdingCode === cardCode) {
        return true;
      }
      const holdingName = cryptoOcrNormalizeName(holding.name);
      const cardNames = [card.productName,card.name]
        .map(cryptoOcrNormalizeName)
        .filter(Boolean);
      if (holdingName && cardNames.includes(holdingName)) {
        return true;
      }
      return Array.isArray(card.nameCandidates) &&
        card.nameCandidates.some(candidate =>
          candidate && candidate.id === holding.id
        );
    }))
    .sort((a,b) =>
      b.asOfDate.localeCompare(a.asOfDate) ||
      a.name.localeCompare(b.name,"ja")
    );
}

function cryptoOcrCreateMissingPriorHoldingCard(holding,values) {
  if (!holding || !values ||
      typeof values.name !== "string" || !values.name.trim() ||
      values.wrapper !== "なし" ||
      values.kind !== "暗号資産" ||
      typeof values.value !== "number" ||
      !Number.isFinite(values.value)) return null;

  return {
    code:cryptoOcrExtractCodeFromHoldingName(values.name),
    name:values.name.trim(),
    productName:values.name.trim(),
    wrapper:"なし",
    kind:"暗号資産",
    quantity:null,
    value:values.value,
    costBasis:null,
    pnl:null,
    status:"recognized",
    manualConfirmed:true,
    reasons:[],
    identityStatus:"confirmed-by-user",
    previousHolding:holding,
    nameCandidates:[],
    duplicate:false,
    selected:true,
    excludedByUser:false,
    resolution:"prior",
    resolvedPriorHoldingId:holding.id,
    fromMissingPrior:true
  };
}
