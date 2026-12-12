
"use strict";

/* ---------- S11b 株式の月次更新画面 ---------- */

function stockOcrGetCandidateOptionsStateStock(card,field) {
  if (!card || card.duplicate || card.batchDuplicate) return [];

  const candidates = card[field + "Candidates"];
  if (Array.isArray(candidates)) {
    return candidates
      .filter(candidate =>
        typeof candidate === "string" ||
        typeof candidate === "number" ||
        candidate &&
        candidate.value !== null &&
        candidate.value !== undefined
      )
      .map(candidate => {
        const value = candidate &&
          typeof candidate === "object"
            ? candidate.value
            : candidate;
        return {
          value,
          label:candidate &&
            typeof candidate === "object" &&
            typeof candidate.label === "string"
              ? candidate.label
              : String(value)
        };
      });
  }

  if (field === "amountPair" &&
      Array.isArray(card.candidatePairs) &&
      Array.isArray(card.amountCandidates)) {
    return card.candidatePairs.map(pair => {
      const valueTokens = card.amountCandidates.filter(token =>
        pair.valueLineNumber !== undefined
          ? token.lineNumber === pair.valueLineNumber
          : token.original === pair.valueOriginal &&
            typeof token.value === "number" &&
            Number.isFinite(token.value)
      );
      const pnlTokens = card.amountCandidates.filter(token =>
        pair.pnlLineNumber !== undefined
          ? token.lineNumber === pair.pnlLineNumber
          : token.original === pair.pnlOriginal &&
            typeof token.value === "number" &&
            Number.isFinite(token.value)
      );

      if (valueTokens.length !== 1 || pnlTokens.length !== 1) {
        return null;
      }

      const value = valueTokens[0].value;
      const pnl = pair.signInferred
        ? pair.expectedRate < 0
          ? -Math.abs(pnlTokens[0].value)
          : Math.abs(pnlTokens[0].value)
        : pnlTokens[0].value;
      const costBasis = value - pnl;

      if (![value,pnl,costBasis].every(Number.isFinite)) {
        return null;
      }

      return {
        value:{value,pnl,costBasis},
        label:"評価額 " + formatYen(value) +
          " ／ 評価損益 " + formatSignedYen(pnl) +
          " ／ 取得額 " + formatYen(costBasis) +
          (typeof pair.difference === "number"
            ? " ／ 率の差 " + pair.difference.toFixed(2) + "ポイント"
            : "")
      };
    }).filter(Boolean);
  }

  return [];
}

function stockOcrCaptureCandidateOriginalsStateStock(card) {
  const fields = {};
  for (const [key,value] of Object.entries(card.fields || {})) {
    fields[key] = value && typeof value === "object"
      ? {...value}
      : value;
  }

  return {
    name:card.name,
    wrapper:card.wrapper,
    value:card.value,
    pnl:card.pnl,
    costBasis:card.costBasis,
    costBasisSource:card.costBasisSource,
    fields,
    reasons:Array.isArray(card.reasons)
      ? card.reasons.slice()
      : []
  };
}

function stockOcrGetCandidateIssuesStateStock(card) {
  const selections = card.candidateSelections || {};
  const candidateReasons = new Set([
    "金額候補を読み取れないため、確認してください。",
    "金額の符号を判別できないため、評価額と評価損益を確認してください。",
    "評価額と評価損益の組み合わせが複数あります。候補を確認してください。",
    "評価損益率がないため、検算できません。金額を確認してください。",
    "評価額と評価損益の組み合わせを検算で確定できません。候補を確認してください。",
    "評価損益を確認してください。",
    "評価額・取得額・評価損益・率の整合が取れません。"
  ]);
  const issues = (Array.isArray(card.reasons) ? card.reasons : [])
    .filter(reason => {
      if (selections.name && reason === "商品名を確定できません。") {
        return false;
      }
      if (selections.wrapper && reason === "wrapperを確定できません。") {
        return false;
      }
      if (selections.kind && reason === "種別を確定できません。") {
        return false;
      }
      if (selections.value && reason === "評価額を確定できません。") {
        return false;
      }
      if (selections.pnl && reason === "評価損益を確認してください。") {
        return false;
      }
      if (selections.amountPair && candidateReasons.has(reason)) {
        return false;
      }
      return true;
    });

  for (const [label,key] of [
    ["商品名","name"],
    ["wrapper","wrapper"],
    ["種別","kind"],
    ["評価額","value"]
  ]) {
    const item = card.fields && card.fields[key];
    if (!item || item.status !== "recognized") {
      issues.push(label + "を確定できません。");
    }
  }

  const pnlField = card.fields && card.fields.pnl;
  const costBasisField = card.fields && card.fields.costBasis;

  if (pnlField &&
      ["unreadable","multiple"].includes(pnlField.status)) {
    issues.push("評価損益を確認してください。");
  }

  if (costBasisField &&
      costBasisField.status === "missing" &&
      pnlField &&
      pnlField.status === "recognized") {
    issues.push("取得額を算出できません。");
  }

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
    issues.push("評価額・取得額・評価損益・率の整合が取れません。");
  }

  return {
    issues:Array.from(new Set(issues)),
    integrity
  };
}

function stockOcrSelectCandidateStateStock(
  card,field,candidateIndex
) {
  const options = stockOcrGetCandidateOptionsStateStock(
    card,field
  );

  if (!Number.isInteger(candidateIndex) ||
      candidateIndex < 0 ||
      candidateIndex >= options.length) return null;

  const option = options[candidateIndex];
  const next = {
    ...card,
    fields:{...(card.fields || {})},
    candidateSelections:{...(card.candidateSelections || {})},
    candidateOriginals:card.candidateOriginals ||
      stockOcrCaptureCandidateOriginalsStateStock(card)
  };

  if (field === "amountPair") {
    next.value = option.value.value;
    next.pnl = option.value.pnl;
    next.costBasis = option.value.costBasis;
    next.costBasisSource = "value-minus-pnl";

    next.fields.value = {
      ...(next.fields.value || {}),
      value:next.value,
      status:"recognized",
      source:"candidate"
    };
    next.fields.pnl = {
      ...(next.fields.pnl || {}),
      value:next.pnl,
      status:"recognized",
      source:"candidate"
    };
    next.fields.costBasis = {
      ...(next.fields.costBasis || {}),
      value:next.costBasis,
      status:"calculated",
      source:"value-minus-pnl"
    };
  } else {
    next[field] = option.value;
    next.fields[field] = {
      ...(next.fields[field] || {}),
      value:option.value,
      status:"recognized",
      source:"candidate"
    };
  }

  next.candidateSelections[field] = {
    value:option.value,
    label:option.label
  };

  const result = stockOcrGetCandidateIssuesStateStock(next);
  next.integrity = result.integrity;
  next.reasons = result.issues;
  next.status = result.issues.length === 0
    ? "recognized"
    : "needs-confirmation";
  next.manualConfirmed = next.status === "recognized";

  return next;
}

function stockOcrClearCandidateStateStock(card,field) {
  if (!card || !card.candidateSelections ||
      !Object.prototype.hasOwnProperty.call(
        card.candidateSelections,field
      )) return null;

  const original = card.candidateOriginals ||
    stockOcrCaptureCandidateOriginalsStateStock(card);
  const next = {
    ...card,
    fields:{...(card.fields || {})},
    candidateSelections:{...card.candidateSelections}
  };

  if (field === "amountPair") {
    next.value = original.value;
    next.pnl = original.pnl;
    next.costBasis = original.costBasis;
    next.costBasisSource = original.costBasisSource;
    for (const key of ["value","pnl","costBasis"]) {
      if (Object.prototype.hasOwnProperty.call(original.fields,key)) {
        next.fields[key] = original.fields[key];
      } else {
        delete next.fields[key];
      }
    }
  } else {
    next[field] = original[field];
    if (Object.prototype.hasOwnProperty.call(original.fields,field)) {
      next.fields[field] = original.fields[field];
    } else {
      delete next.fields[field];
    }
  }

  delete next.candidateSelections[field];
  if (Object.keys(next.candidateSelections).length === 0) {
    delete next.candidateSelections;
    delete next.candidateOriginals;
  }

  const result = stockOcrGetCandidateIssuesStateStock(next);
  next.integrity = result.integrity;
  next.reasons = result.issues;
  next.status = result.issues.length === 0
    ? "recognized"
    : "needs-confirmation";
  next.manualConfirmed = next.status === "recognized";

  return next;
}

function stockOcrResetCandidateStateStock(card) {
  if (!card) return null;

  const original = card.candidateOriginals;
  if (!original) return {...card};

  const next = {
    ...card,
    name:original.name,
    wrapper:original.wrapper,
    value:original.value,
    pnl:original.pnl,
    costBasis:original.costBasis,
    costBasisSource:original.costBasisSource,
    fields:{...original.fields},
    reasons:original.reasons.slice()
  };
  delete next.candidateSelections;
  delete next.candidateOriginals;

  const result = stockOcrGetCandidateIssuesStateStock(next);
  next.integrity = result.integrity;
  next.reasons = result.issues;
  next.status = result.issues.length === 0
    ? "recognized"
    : "needs-confirmation";
  next.manualConfirmed = next.status === "recognized";

  return next;
}

const STOCK_OCR_RESOLUTIONS_STATE = [
  "exact",
  "similar",
  "prior",
  "new"
];

function stockOcrIsResolvedCardStateStock(card) {
  if (!card ||
      card.status !== "recognized" ||
      card.batchDuplicate === true) {
    return false;
  }

  if (card.duplicate === true) return true;
  return STOCK_OCR_RESOLUTIONS_STATE.includes(card.resolution);
}

function stockOcrGetHoldingsSaveStateStateStock(cards) {
  const cardList = Array.isArray(cards) ? cards : [];
  const selectedCards = cardList.filter(card =>
    card &&
    card.duplicate !== true &&
    card.selected !== false &&
    card.excludedByUser !== true
  );
  const unresolvedCards = selectedCards.filter(card =>
    !stockOcrIsResolvedCardStateStock(card)
  );

  return {
    selectedCards,
    unresolvedCards,
    canSaveHoldings:selectedCards.length > 0 &&
      unresolvedCards.length === 0
  };
}

function stockOcrGetPriorHoldingOptionsStateStock(
  data,accountId,targetDate
) {
  if (!data ||
      !Array.isArray(data.holdings) ||
      !isValidFxDateForStorage(targetDate)) {
    return [];
  }

  const latestByProduct = new Map();

  for (const item of data.holdings) {
    if (!item ||
        item.accountId !== accountId ||
        typeof item.id !== "string" ||
        !item.id ||
        typeof item.name !== "string" ||
        !item.name.trim() ||
        !HOLDING_WRAPPERS.includes(item.wrapper) ||
        !isValidFxDateForStorage(item.asOfDate) ||
        item.asOfDate >= targetDate) {
      continue;
    }

    const normalizedName =
      stockOcrNormalizeCompareNameStock(item.name);
    if (!normalizedName) continue;

    const key = JSON.stringify([normalizedName,item.wrapper]);
    const current = latestByProduct.get(key);

    if (!current ||
        item.asOfDate > current.asOfDate ||
        (item.asOfDate === current.asOfDate &&
         String(item.recordedAt || "") >
           String(current.recordedAt || ""))) {
      latestByProduct.set(key,{
        id:item.id,
        name:item.name,
        wrapper:item.wrapper,
        kind:item.kind || null,
        asOfDate:item.asOfDate,
        recordedAt:item.recordedAt || null
      });
    }
  }

  return Array.from(latestByProduct.values()).sort((a,b) =>
    a.name.localeCompare(b.name,"ja") ||
    a.wrapper.localeCompare(b.wrapper,"ja")
  );
}

function stockOcrGetMissingPriorHoldingsStateStock(
  data,accountId,targetDate,cards
) {
  const cardList = Array.isArray(cards) ? cards : [];
  const currentKeys = new Set();
  const usedIds = new Set();

  for (const card of cardList) {
    if (!card) continue;

    if (typeof card.name === "string" &&
        card.name.trim() &&
        card.wrapper) {
      currentKeys.add(JSON.stringify([
        stockOcrNormalizeCompareNameStock(card.name),
        card.wrapper
      ]));
    }

    const originalId = card.batchDuplicateOriginal
      ? card.batchDuplicateOriginal.resolvedPriorHoldingId
      : null;
    const exactId = card.resolution === "exact" &&
      card.previousHolding
        ? card.previousHolding.id
        : null;
    const holdingId = card.resolvedPriorHoldingId ||
      originalId ||
      exactId;

    if (typeof holdingId === "string" && holdingId) {
      usedIds.add(holdingId);
    }
  }

  return stockOcrGetPriorHoldingOptionsStateStock(
    data,accountId,targetDate
  ).filter(item =>
    !currentKeys.has(JSON.stringify([
      stockOcrNormalizeCompareNameStock(item.name),
      item.wrapper
    ])) &&
    !usedIds.has(item.id)
  );
}

function stockOcrCreateMissingPriorHoldingCardStateStock(
  holding,values
) {
  if (!holding ||
      typeof holding.id !== "string" ||
      !holding.id ||
      typeof holding.name !== "string" ||
      !holding.name.trim() ||
      !HOLDING_WRAPPERS.includes(holding.wrapper) ||
      !isValidFxDateForStorage(holding.asOfDate) ||
      !values ||
      typeof values.name !== "string" ||
      !values.name.trim() ||
      !HOLDING_WRAPPERS.includes(values.wrapper) ||
      !HOLDING_KINDS.includes(values.kind) ||
      typeof values.value !== "number" ||
      !Number.isFinite(values.value)) {
    return null;
  }

  const name = values.name.trim();

  return {
    name,
    wrapper:values.wrapper,
    kind:values.kind,
    value:values.value,
    quantity:null,
    costBasis:null,
    pnl:null,
    rate:null,
    status:"recognized",
    resolution:"prior",
    resolvedPriorHoldingId:holding.id,
    selected:true,
    duplicate:false,
    batchDuplicate:false,
    excludedByUser:false,
    manualConfirmed:true,
    fields:{
      name:{
        value:name,
        status:"recognized",
        source:"manual-missing"
      },
      wrapper:{
        value:values.wrapper,
        status:"recognized",
        source:"manual-missing"
      },
      kind:{
        value:values.kind,
        status:"recognized",
        source:"manual-missing"
      },
      value:{
        value:values.value,
        status:"recognized",
        source:"manual-missing"
      }
    },
    reasons:[]
  };
}

function stockOcrGetAvailablePriorHoldingOptionsStateStock(
  data,accountId,targetDate,cards,currentIndex
) {
  const usedIds = new Set();

  (Array.isArray(cards) ? cards : []).forEach((card,index) => {
    if (!card ||
        index === currentIndex ||
        card.selected === false ||
        card.excludedByUser === true) {
      return;
    }

    const originalId = card.batchDuplicateOriginal
      ? card.batchDuplicateOriginal.resolvedPriorHoldingId
      : null;
    const originalExactId = card.batchDuplicateOriginal &&
      card.batchDuplicateOriginal.resolution === "exact" &&
      card.previousHolding
        ? card.previousHolding.id
        : null;
    const exactId = card.resolution === "exact" &&
      card.previousHolding
        ? card.previousHolding.id
        : null;
    const holdingId = card.resolvedPriorHoldingId ||
      originalId ||
      originalExactId ||
      exactId;

    if (typeof holdingId === "string" && holdingId) {
      usedIds.add(holdingId);
    }
  });

  return stockOcrGetPriorHoldingOptionsStateStock(
    data,accountId,targetDate
  ).map(item => ({
    ...item,
    used:usedIds.has(item.id)
  }));
}

function stockOcrSelectPriorHoldingStateStock(
  card,holding,resolution = "prior"
) {
  if (!card ||
      !holding ||
      typeof holding.id !== "string" ||
      !holding.id ||
      typeof holding.name !== "string" ||
      !holding.name.trim() ||
      !HOLDING_WRAPPERS.includes(holding.wrapper) ||
      !["similar","prior"].includes(resolution)) {
    return null;
  }

  const original = card.priorSelectionOriginal || {
    name:card.name,
    wrapper:card.wrapper,
    nameField:card.fields && card.fields.name
      ? {...card.fields.name}
      : null,
    wrapperField:card.fields && card.fields.wrapper
      ? {...card.fields.wrapper}
      : null,
    reasons:Array.isArray(card.reasons)
      ? card.reasons.slice()
      : []
  };
  const next = {
    ...card,
    fields:{...(card.fields || {})},
    priorSelectionOriginal:original,
    name:holding.name,
    wrapper:holding.wrapper,
    resolution,
    resolvedPriorHoldingId:holding.id,
    reasons:(Array.isArray(card.reasons) ? card.reasons : [])
      .filter(reason =>
        reason !== "商品名を確定できません。" &&
        reason !== "商品名を確定してください。" &&
        reason !== "wrapperを確定できません。" &&
        reason !== "wrapperを確定してください。"
      )
  };

  if (next.candidateSelections) {
    delete next.candidateSelections.name;
    delete next.candidateSelections.wrapper;
    if (Object.keys(next.candidateSelections).length === 0) {
      delete next.candidateSelections;
      delete next.candidateOriginals;
    }
  }

  next.fields.name = {
    ...(next.fields.name || {}),
    value:next.name,
    status:"recognized",
    source:"manual-prior"
  };
  next.fields.wrapper = {
    ...(next.fields.wrapper || {}),
    value:next.wrapper,
    status:"recognized",
    source:"manual-prior"
  };

  const result = stockOcrGetCandidateIssuesStateStock(next);
  next.integrity = result.integrity;
  next.reasons = result.issues;
  next.status = result.issues.length === 0
    ? "recognized"
    : "needs-confirmation";
  next.manualConfirmed = next.status === "recognized";

  return next;
}

function stockOcrRestorePriorSelectionStateStock(card) {
  if (!card) return null;

  const original = card.priorSelectionOriginal;
  if (!original) {
    return {
      ...card,
      resolution:null,
      resolvedPriorHoldingId:null
    };
  }

  const next = {
    ...card,
    name:original.name,
    wrapper:original.wrapper,
    fields:{...(card.fields || {})},
    reasons:Array.isArray(original.reasons)
      ? original.reasons.slice()
      : [],
    resolution:null,
    resolvedPriorHoldingId:null
  };
  if (original.nameField) {
    next.fields.name = {...original.nameField};
  } else {
    delete next.fields.name;
  }
  if (original.wrapperField) {
    next.fields.wrapper = {...original.wrapperField};
  } else {
    delete next.fields.wrapper;
  }
  delete next.priorSelectionOriginal;

  const result = stockOcrGetCandidateIssuesStateStock(next);
  next.integrity = result.integrity;
  next.reasons = result.issues;
  next.status = result.issues.length === 0
    ? "recognized"
    : "needs-confirmation";
  next.manualConfirmed = next.status === "recognized";

  return next;
}

/* ---------- 口座全体snapshot ---------- */

function stockOcrBuildAccountSnapshotStateStock(
  data,accountId,targetDate,cards
) {
  const account = data && Array.isArray(data.accounts)
    ? data.accounts.find(item =>
        item.id === accountId && item.category === "stock"
      )
    : null;

  const validDate = isValidFxDateForStorage(targetDate);
  const cardList = Array.isArray(cards) ? cards : [];

  const allConfirmed = cardList.length > 0 &&
    cardList.every(card =>
      card &&
      stockOcrIsResolvedCardStateStock(card)
    );

  const allSelected = cardList.length > 0 &&
    cardList.every(card =>
      card &&
      (card.duplicate === true || card.selected !== false) &&
      card.excludedByUser !== true
    );

  const canAutoFill = Boolean(
    account && validDate && allConfirmed && allSelected
  );

  const autoValue = canAutoFill
    ? stockOcrSumFieldStock(cardList,"value")
    : null;

  const existingSnapshot = account && validDate
    ? getAccountSnapshots(data,accountId).find(snapshot =>
        snapshot.asOfDate === targetDate
      ) || null
    : null;

  let reason = "";
  if (!account) {
    reason = "対象の株式口座を確認してください。";
  } else if (!validDate) {
    reason = "対象日を入力してください。";
  } else if (!allConfirmed) {
    reason = "未確定の商品カードまたは同一OCR内の重複カードがあります。確定後に反映します。";
  } else if (!allSelected) {
    reason = "保存対象から外した商品カードがあります。";
  } else if (autoValue === null) {
    reason = "商品別評価額の合計を計算できません。";
  }

  return {
    account,
    validDate,
    allConfirmed,
    allSelected,
    canAutoFill:canAutoFill && autoValue !== null,
    autoValue,
    existingSnapshot,
    reason
  };
}

function stockOcrBuildAccountSnapshotStock(
  data,accountId,targetDate,cards,options = {}
) {
  const state = stockOcrBuildAccountSnapshotStateStock(
    data,accountId,targetDate,cards
  );

  if (!state.account || !state.validDate) {
    return {
      eligible:false,
      snapshot:null,
      reason:state.reason
    };
  }

  const hasManualValue = typeof options.value === "number" &&
    Number.isFinite(options.value);
  const value = hasManualValue
    ? options.value
    : state.canAutoFill
      ? state.autoValue
      : null;

  if (typeof value !== "number" || !Number.isFinite(value)) {
    return {
      eligible:false,
      snapshot:null,
      reason:state.reason ||
        "口座全体の評価額を入力してください。"
    };
  }

  if (typeof options.id !== "string" || !options.id ||
      typeof options.recordedAt !== "string" ||
      !options.recordedAt) {
    return {
      eligible:false,
      snapshot:null,
      reason:"snapshotのIDまたは登録日時がありません。"
    };
  }

  const totalValue = state.canAutoFill
    ? stockOcrSumFieldStock(cards,"value")
    : null;
  const totalCostBasis = state.canAutoFill
    ? stockOcrSumFieldStock(cards,"costBasis")
    : null;
  const totalPnl = state.canAutoFill
    ? stockOcrSumFieldStock(cards,"pnl")
    : null;

  const effectivePrincipal = state.canAutoFill
    ? totalCostBasis !== null
      ? totalCostBasis
      : state.account.name === "iDeCo" &&
        totalValue !== null && totalPnl !== null
          ? totalValue - totalPnl
          : null
    : null;

  const pnl = state.canAutoFill ? totalPnl : null;

  return {
    eligible:true,
    reason:"",
    snapshot:{
      id:options.id,
      accountId,
      asOfDate:targetDate,
      recordedAt:options.recordedAt,
      value,
      cash:null,
      pnl,
      principal:null,
      cumulativeInvested:null,
      effectivePrincipal,
      realizedPnlTotal:null,
      realizedPnlDaily:null,
      swapTotal:null,
      requiredMargin:null,
      memo:""
    }
  };
}
