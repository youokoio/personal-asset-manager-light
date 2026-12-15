"use strict";

/* ---------- FX OCR後の評価レート確認 ---------- */

let fxOcrRateReviewSessions = [];

function createFxOcrRateReviewState() {
  return {
    step:1,
    positionsConfirmed:false,
    deviationConfirmed:false,
    selectedRates:{},
    reflectedPairs:[]
  };
}

function confirmFxOcrRateReviewPositions(state) {
  if (!state || state.step !== 1) return false;
  state.positionsConfirmed = true;
  state.step = 2;
  return true;
}

function canProceedFxOcrRateReview(state) {
  return Boolean(state && state.step === 2 &&
    state.positionsConfirmed === true);
}

function getFxOcrRateReviewTargetDatePositions(session) {
  if (!isValidFxOcrRateDate(session.targetDate)) return [];
  return (appData.fxPositions || []).filter(position =>
    position &&
    position.accountId === session.accountId &&
    isValidFxOcrRateDate(String(position.openDate || "").slice(0,10)) &&
    String(position.openDate).slice(0,10) <= session.targetDate &&
    (position.status === "保有中" ||
      (position.status === "決済済" &&
       isValidFxOcrRateDate(String(position.closeDate || "").slice(0,10)) &&
       String(position.closeDate).slice(0,10) > session.targetDate))
  );
}

function getFxOcrRateReviewFields(session) {
  return session.ocrFields || null;
}

function getFxOcrRateReviewAnalysis(session) {
  return analyzeFxOcrRatePositions(
    appData.fxPositions,
    session.accountId,
    session.targetDate,
    session.pnl,
    getFxOcrRateReviewFields(session)
  );
}

function getFxOcrRateReviewPositionSignature(session) {
  return JSON.stringify(getFxOcrRateReviewTargetDatePositions(session).map(position => ({
    id:position.id,
    pair:position.pair,
    side:position.side,
    quantity:position.quantity,
    openRate:position.openRate,
    openDate:position.openDate,
    status:position.status,
    closeDate:position.closeDate
  })));
}

function getFxOcrRateReviewPairs(session) {
  return [...new Set(getFxOcrRateReviewTargetDatePositions(session)
    .map(position => position.pair)
    .filter(pair => typeof pair === "string" && pair))].sort();
}

function getFxOcrRateReviewCandidates(session,pair) {
  return (appData.fxRates || []).filter(record =>
    record && record.accountId !== session.accountId && record.pair === pair
  ).map(record => {
    const account = appData.accounts.find(item => item.id === record.accountId);
    const permission = canSelectOtherFxOcrRate(
      record,session.accountId,pair,session.targetDate
    );
    return {
      record,
      accountName:account ? account.name : "不明な口座",
      canSelect:permission.canSelect,
      reason:permission.reason
    };
  });
}

function renderFxOcrRateReviewPositions(session,analysis) {
  const positions = getFxOcrRateReviewTargetDatePositions(session);
  const section = el("section","fx-ocr-review-section");
  section.appendChild(el("h4","","対象日時点の建玉"));
  if (!positions.length) {
    section.appendChild(el("p","help","対象日時点の建玉はありません。"));
    return section;
  }

  const summaries = new Map();
  for (const position of positions) {
    const key = JSON.stringify([position.pair,position.side]);
    if (!summaries.has(key)) summaries.set(key,[]);
    summaries.get(key).push(position);
  }

  const summaryTable = el("table","data-table");
  const summaryHead = el("tr","");
  ["通貨ペア","売買","件数","数量合計","平均openRate"].forEach(label =>
    summaryHead.appendChild(el("th","",label))
  );
  const summaryThead = el("thead","");
  summaryThead.appendChild(summaryHead);
  summaryTable.appendChild(summaryThead);

  const summaryBody = el("tbody","");
  for (const group of summaries.values()) {
    const quantity = group.reduce((sum,item) => sum + item.quantity,0);
    const weighted = group.reduce((sum,item) => sum + item.quantity * item.openRate,0);
    const row = el("tr","");
    [
      group[0].pair,
      group[0].side,
      String(group.length),
      formatFxQuantity(quantity),
      Number.isFinite(quantity) && quantity > 0
        ? String(weighted / quantity)
        : "—"
    ].forEach(value => row.appendChild(el("td","",value)));
    summaryBody.appendChild(row);
  }
  summaryTable.appendChild(summaryBody);
  section.appendChild(summaryTable);

  const table = el("table","data-table");
  const head = el("tr","");
  ["通貨ペア","売買","数量","新規レート","新規日","状態"].forEach(label =>
    head.appendChild(el("th","",label))
  );
  const thead = el("thead","");
  thead.appendChild(head);
  table.appendChild(thead);

  const body = el("tbody","");
  for (const position of positions) {
    const row = el("tr","");
    [
      position.pair,
      position.side,
      formatFxQuantity(position.quantity),
      String(position.openRate),
      String(position.openDate),
      position.status === "決済済" ? "対象日後に決済" : "保有中"
    ].forEach(value =>
      row.appendChild(el("td","",value))
    );
    body.appendChild(row);
  }
  table.appendChild(body);
  section.appendChild(table);

  if (analysis.reasons.length) {
    section.appendChild(el(
      "p",
      "help",
      "逆算判定では、対象日後の開設・決済などを確認します。"
    ));
  }
  return section;
}

function renderFxOcrRateReviewReasons(analysis) {
  const section = el("div","notice");
  section.appendChild(el("strong","","逆算できない理由"));
  for (const reason of analysis.reasons) {
    section.appendChild(el("p","",reason.message));
  }
  return section;
}

function renderFxOcrRateReviewStepOne(session,analysis) {
  const card = el("section","card fx-ocr-review-card");
  card.appendChild(el("h3","","FX OCR：第1段階 建玉確認"));
  card.appendChild(el(
    "p",
    "help",
    session.accountName + " ／ 対象日 " + session.targetDate +
    " ／ OCR評価損益 " + (Number.isFinite(session.pnl)
      ? formatSignedYen(session.pnl)
      : "未取得")
  ));
  card.appendChild(renderFxOcrRateReviewPositions(session,analysis));

  if (session.invalidated) {
    card.appendChild(el(
      "p",
      "error",
      "OCR表の口座・対象日・評価損益が編集されています。この確認は無効です。OCR行を再度追加してください。"
    ));
    return card;
  }

  if (session.positionSignature !== getFxOcrRateReviewPositionSignature(session)) {
    card.appendChild(el(
      "p",
      "error",
      "確認後に建玉が変更されています。最初から確認し直してください。"
    ));
    session.positionSignature = getFxOcrRateReviewPositionSignature(session);
    session.reviewState = createFxOcrRateReviewState();
  }

  card.appendChild(el(
    "p",
    "help",
    "建玉に変更がある場合は、この画面では修正せず、先に建玉を修正してください。"
  ));

  const nextButton = makeButton(
    "建玉に変更なし（次へ）",
    "fx-ocr-rate-confirm-positions"
  );
  nextButton.dataset.sessionId = session.id;
  card.appendChild(nextButton);
  return card;
}

function renderFxOcrRateReviewExistingRate(section,record) {
  section.appendChild(el(
    "p",
    "help",
    record
      ? "既存のfxRates：" + record.rate + "（対象日 " + (record.asOfDate || "不明") + "）"
      : "既存のfxRates：登録なし"
  ));
}

function renderFxOcrRateReviewInverse(session,analysis,inverse) {
  const card = el("section","fx-ocr-review-section");
  card.appendChild(el("h4","", "逆算レートの確認（" + analysis.pair + "）"));
  card.appendChild(el("p","", "逆算レート：" + inverse.rate));

  const verification = verifyFxOcrRatePnl(analysis,inverse.rate,session.pnl);
  if (verification.canVerify) {
    card.appendChild(el(
      "p",
      "help",
      "丸め後レートでの再計算pnl：" + formatSignedYen(verification.calculatedPnl) +
      " ／ OCRとの差：" + formatSignedYen(verification.difference)
    ));
  } else {
    card.appendChild(el("p","error","逆算レートの検算ができません。"));
  }

  const existing = getFxRateRecord(appData,session.accountId,analysis.pair);
  renderFxOcrRateReviewExistingRate(card,existing);

  const deviation = evaluateFxOcrRateDeviation(inverse.rate,existing);
  const permission = canSaveFxOcrRate(
    appData.fxRates,session.accountId,analysis.pair,session.targetDate
  );

  if (!permission.canSave) {
    card.appendChild(el("p","error",permission.reason));
  }

  if (deviation.warning) {
    card.appendChild(el(
      "p",
      "error",
      "既存レートから10%超乖離しています。値を確認してから反映してください。"
    ));
    if (!session.reviewState.deviationConfirmed) {
      const confirmButton = makeButton(
        "乖離を確認して反映を許可",
        "fx-ocr-rate-confirm-deviation",
        "secondary"
      );
      confirmButton.dataset.sessionId = session.id;
      card.appendChild(confirmButton);
    } else {
      card.appendChild(el("p","help","乖離の確認済みです。"));
    }
  }

  const canReflect = permission.canSave && verification.canVerify &&
    (!deviation.warning || session.reviewState.deviationConfirmed);

  const reflect = makeButton("このレートを反映","fx-ocr-rate-reflect-inverse");
  reflect.disabled = !canReflect;
  reflect.dataset.sessionId = session.id;
  reflect.dataset.pair = analysis.pair;
  reflect.dataset.rate = String(inverse.rate);
  card.appendChild(reflect);
  return card;
}

function getFxOcrRateReviewReference(session,pairs) {
  const positions = getFxOcrRateReviewTargetDatePositions(session);
  if (!Number.isFinite(session.pnl) || !pairs.length || pairs.some(pair =>
    !Number.isFinite(session.reviewState.selectedRates[pair])
  )) return null;

  let calculatedPnl = 0;
  for (const position of positions) {
    const rate = session.reviewState.selectedRates[position.pair];
    const pnl = calculateFxPositionExchangeProfit(position,rate);
    if (!Number.isFinite(pnl)) return null;
    calculatedPnl += pnl;
  }
  if (!Number.isFinite(calculatedPnl)) return null;
  return {calculatedPnl,difference:calculatedPnl - session.pnl};
}

function renderFxOcrRateReviewOtherAccountPair(session,pair) {
  const section = el("section","fx-ocr-review-section");
  section.appendChild(el("h4","",pair + "：他口座の評価レート"));

  const candidates = getFxOcrRateReviewCandidates(session,pair);
  const select = document.createElement("select");
  select.dataset.fxOcrRatePair = pair;
  select.dataset.sessionId = session.id;

  const empty = document.createElement("option");
  empty.value = "";
  empty.textContent = "選択してください（自動選択なし）";
  select.appendChild(empty);

  for (let index = 0; index < candidates.length; index += 1) {
    const candidate = candidates[index];
    const record = candidate.record;
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = candidate.accountName + "：" + record.rate +
      " ／ " + (record.asOfDate || "対象日不明") +
      (candidate.canSelect ? "" : "（選択不可：対象日不一致等）");
    option.disabled = !candidate.canSelect;
    option.selected = session.reviewState.selectedRates[pair] === record.rate &&
      session.reviewState.selectedRateIds &&
      session.reviewState.selectedRateIds[pair] === record.accountId;
    select.appendChild(option);
  }

  section.appendChild(select);

  if (!candidates.length) {
    section.appendChild(el("p","help","同じ通貨ペアの他口座レートがありません。"));
  }

  const selected = session.reviewState.selectedRates[pair];
  if (Number.isFinite(selected)) {
    section.appendChild(el(
      "p",
      "help",
      "選択中：" + selected + "（口座ごとにレートが異なり得る近似値）"
    ));

    const permission = canSaveFxOcrRate(
      appData.fxRates,session.accountId,pair,session.targetDate
    );
    const button = makeButton(
      "この口座・通貨ペアに反映",
      "fx-ocr-rate-reflect-other"
    );
    button.dataset.sessionId = session.id;
    button.dataset.pair = pair;
    button.dataset.rate = String(selected);
    button.disabled = !permission.canSave ||
      session.reviewState.reflectedPairs.includes(pair);
    section.appendChild(button);

    if (!permission.canSave) {
      section.appendChild(el("p","error",permission.reason));
    }
  }
  return section;
}

function renderFxOcrRateReviewOtherAccount(session,pairs) {
  const card = el("section","card fx-ocr-review-card");
  card.appendChild(el("h4","","他口座から選択"));
  card.appendChild(el(
    "p",
    "help",
    "同じ通貨ペア・同じ対象日のレートだけ選択できます。口座ごとにレートが異なり得る近似値です。"
  ));

  for (const pair of pairs) {
    card.appendChild(renderFxOcrRateReviewOtherAccountPair(session,pair));
  }

  const reference = getFxOcrRateReviewReference(session,pairs);
  if (reference) {
    card.appendChild(el(
      "p",
      "notice",
      "参考検算（反映可否には使用しません）：再計算pnl " +
      formatSignedYen(reference.calculatedPnl) + " ／ OCRとの差 " +
      formatSignedYen(reference.difference)
    ));
  }
  return card;
}

function hasFxOcrRateReviewHardBlocker(analysis) {
  return analysis.reasons.some(reason =>
    ["pnl_missing","ocr_identity_mismatch","target_date_invalid",
      "account_invalid","positions_invalid"].includes(reason.code)
  );
}

function renderFxOcrRateReviewStepTwo(session,analysis) {
  const card = el("section","card fx-ocr-review-card");
  card.appendChild(el("h3","","FX OCR：第2段階 レート確認"));

  if (session.invalidated) {
    card.appendChild(el(
      "p",
      "error",
      "OCR表の口座・対象日・評価損益が編集されています。この確認は無効です。"
    ));
    return card;
  }

  if (analysis.reasons.length) {
    card.appendChild(renderFxOcrRateReviewReasons(analysis));
  }

  if (hasFxOcrRateReviewHardBlocker(analysis)) {
    card.appendChild(el(
      "p",
      "error",
      "OCR項目または対象日を確認できないため、他口座レートを含め反映できません。手入力に戻ってください。"
    ));
    return card;
  }

  const inverse = analysis.canCalculate
    ? calculateFxOcrRateFromPnl(analysis,session.pnl)
    : {canCalculate:false};

  if (inverse.canCalculate) {
    card.appendChild(renderFxOcrRateReviewInverse(session,analysis,inverse));
  } else {
    if (!inverse.canCalculate && analysis.canCalculate) {
      card.appendChild(el("p","error",inverse.reason || "逆算できません。"));
    }

    const pairs = getFxOcrRateReviewPairs(session);
    if (pairs.length) {
      card.appendChild(renderFxOcrRateReviewOtherAccount(session,pairs));
    } else {
      card.appendChild(el(
        "p",
        "help",
        "対象日の通貨ペアがないため、他口座レートを選択できません。"
      ));
    }
  }
  return card;
}

function renderFxOcrRateReviewSession(session) {
  const analysis = getFxOcrRateReviewAnalysis(session);
  const wrapper = el("div","fx-ocr-rate-review-session");

  if (session.reviewState.step === 1) {
    wrapper.appendChild(renderFxOcrRateReviewStepOne(session,analysis));
  } else if (canProceedFxOcrRateReview(session.reviewState)) {
    wrapper.appendChild(renderFxOcrRateReviewStepTwo(session,analysis));
  }

  if (session.reviewState.reflectedPairs.length) {
    wrapper.appendChild(el(
      "p",
      "success",
      "反映済み：" + session.reviewState.reflectedPairs.join("、")
    ));
  }
  return wrapper;
}

function renderFxOcrRateReviewPanel() {
  if (!fxOcrRateReviewSessions.length) return;

  const panel = el("section","fx-ocr-rate-review-panel");
  panel.appendChild(el("h2","","FX OCR 評価レートの確認"));
  panel.appendChild(el(
    "p",
    "help",
    "OCRの履歴保存とは別の操作です。「反映」を押すまでfxRatesは変更されません。"
  ));

  for (const session of fxOcrRateReviewSessions) {
    panel.appendChild(renderFxOcrRateReviewSession(session));
  }
  app.appendChild(panel);
}

function addFxOcrRateReviewSession(row,ocrFields) {
  const account = appData.accounts.find(item =>
    item.name === row.accountName && item.type === "fx"
  );
  if (!account || !isValidFxOcrRateDate(row.asOfDate)) return;

  const session = {
    id:createId(),
    rowId:row.id,
    accountId:account.id,
    accountName:account.name,
    targetDate:row.asOfDate,
    pnl:row.pnl,
    ocrFields:ocrFields ? {
      value:ocrFields.value,
      effectivePrincipal:ocrFields.effectivePrincipal,
      pnl:ocrFields.pnl,
      swapTotal:ocrFields.swapTotal
    } : null,
    reviewState:createFxOcrRateReviewState(),
    positionSignature:"",
    invalidated:false
  };

  session.positionSignature = getFxOcrRateReviewPositionSignature(session);
  fxOcrRateReviewSessions.push(session);
}

function findFxOcrRateReviewSession(sessionId) {
  return fxOcrRateReviewSessions.find(session =>
    session.id === sessionId
  ) || null;
}

function findFxOcrRateReviewSessionByRowId(rowId) {
  return fxOcrRateReviewSessions.find(session =>
    session.rowId === rowId
  ) || null;
}

function saveFxOcrRateReviewUpdate(session,update) {
  try {
    const nextData = saveFxOcrRateUpdates([update],localStorage,{
      recordedAt:new Date().toISOString()
    });
    appData = nextData;

    if (!session.reviewState.reflectedPairs.includes(update.pair)) {
      session.reviewState.reflectedPairs.push(update.pair);
    }
    showMessage(update.pair + " の評価レートを反映しました。");
  } catch (error) {
    showMessage(
      error.message || "評価レートを反映できませんでした。保存データは変更していません。",
      true
    );
  }
  render();
}

const bulkOcrAddToTableBeforeFxOcrRateReview = bulkOcrAddToTable;
bulkOcrAddToTable = function() {
  const beforeIds = new Set(bulkImportRows.map(row => row.id));
  const fields = bulkOcrResult && bulkOcrResult.fields
    ? Object.fromEntries(Object.keys(bulkOcrResult.fields).map(name => [
      name,
      bulkOcrResult.fields[name].value
    ]))
    : null;

  bulkOcrAddToTableBeforeFxOcrRateReview();

  const addedRow = bulkImportRows.find(row => !beforeIds.has(row.id));
  if (addedRow && addedRow.accountId) {
    const account = appData.accounts.find(item =>
      item.id === addedRow.accountId
    );
    if (account && account.type === "fx") {
      addFxOcrRateReviewSession(addedRow,fields);
    }
  }
  render();
};

const removeBulkImportRowBeforeFxOcrRateReview = removeBulkImportRow;
removeBulkImportRow = function(rowId) {
  const session = findFxOcrRateReviewSessionByRowId(rowId);
  if (session) session.invalidated = true;
  removeBulkImportRowBeforeFxOcrRateReview(rowId);
};

const clearBulkImportTableBeforeFxOcrRateReview = clearBulkImportTable;
clearBulkImportTable = function() {
  const hadRows = bulkImportRows.length > 0;
  clearBulkImportTableBeforeFxOcrRateReview();
  if (hadRows && bulkImportRows.length === 0) {
    for (const session of fxOcrRateReviewSessions) {
      session.invalidated = true;
    }
  }
};

const editBulkImportCellBeforeFxOcrRateReview = editBulkImportCell;
editBulkImportCell = function(rowId,field,value) {
  if (["accountName","asOfDate","pnl"].includes(field)) {
    const session = findFxOcrRateReviewSessionByRowId(rowId);
    if (session) session.invalidated = true;
  }
  editBulkImportCellBeforeFxOcrRateReview(rowId,field,value);
};

const renderBulkInputBeforeFxOcrRateReview = renderBulkInput;
renderBulkInput = function() {
  renderBulkInputBeforeFxOcrRateReview();
  renderFxOcrRateReviewPanel();
};

app.addEventListener("click",event => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const action = button.dataset.action;
  const session = button.dataset.sessionId
    ? findFxOcrRateReviewSession(button.dataset.sessionId)
    : null;
  if (!session) return;

  if (action === "fx-ocr-rate-confirm-positions") {
    confirmFxOcrRateReviewPositions(session.reviewState);
    render();
  } else if (action === "fx-ocr-rate-confirm-deviation") {
    session.reviewState.deviationConfirmed = true;
    render();
  } else if (action === "fx-ocr-rate-reflect-inverse" ||
      action === "fx-ocr-rate-reflect-other") {
    if (!canProceedFxOcrRateReview(session.reviewState)) {
      showMessage("先に建玉確認を完了してください。",true);
      render();
      return;
    }

    const pair = button.dataset.pair;
    const rate = Number(button.dataset.rate);
    if (!pair || !Number.isFinite(rate) || rate <= 0) return;

    if (action === "fx-ocr-rate-reflect-inverse") {
      const analysis = getFxOcrRateReviewAnalysis(session);
      const inverse = calculateFxOcrRateFromPnl(analysis,session.pnl);
      const deviation = evaluateFxOcrRateDeviation(
        inverse.rate,getFxRateRecord(appData,session.accountId,pair)
      );

      if (!inverse.canCalculate || inverse.rate !== rate ||
          (deviation.warning && !session.reviewState.deviationConfirmed)) {
        showMessage(
          "レート確認の状態が変わりました。再確認してください。",
          true
        );
        render();
        return;
      }
    }

    saveFxOcrRateReviewUpdate(session,{
      accountId:session.accountId,
      pair,
      rate,
      asOfDate:session.targetDate
    });
  }
});

app.addEventListener("change",event => {
  const pair = event.target.dataset.fxOcrRatePair;
  if (!pair) return;

  const session = findFxOcrRateReviewSession(event.target.dataset.sessionId);
  if (!session || !canProceedFxOcrRateReview(session.reviewState)) return;

  const candidates = getFxOcrRateReviewCandidates(session,pair);
  const index = event.target.value === "" ? -1 : Number(event.target.value);
  const candidate = Number.isInteger(index) && index >= 0
    ? candidates[index]
    : null;

  if (!candidate || !candidate.canSelect) {
    delete session.reviewState.selectedRates[pair];
    if (session.reviewState.selectedRateIds) {
      delete session.reviewState.selectedRateIds[pair];
    }
  } else {
    session.reviewState.selectedRates[pair] = candidate.record.rate;
    session.reviewState.selectedRateIds =
      session.reviewState.selectedRateIds || {};
    session.reviewState.selectedRateIds[pair] = candidate.record.accountId;
  }
  render();
});
