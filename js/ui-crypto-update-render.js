"use strict";

/* ---------- S24b 暗号資産OCR：画面・商品カード描画 ---------- */

function cryptoOcrUpdateMakeInput(
  index,field,labelText,value,options = {}
) {
  const wrapper = el("div","field");
  const inputId = "crypto-ocr-" + index + "-" + field;
  const label = el("label","",labelText);
  label.htmlFor = inputId;

  const input = document.createElement("input");
  input.type = "text";
  input.id = inputId;
  input.name = field;
  input.autocomplete = "off";

  if (options.numeric) {
    input.inputMode = "decimal";
    input.value = value === null || value === undefined
      ? ""
      : formatInputNumber(value);
  } else {
    input.value = value === null || value === undefined
      ? ""
      : String(value);
  }

  input.dataset.cryptoOcrIndex = String(index);
  input.dataset.cryptoOcrField = field;
  wrapper.append(label,input);
  return wrapper;
}

function cryptoOcrUpdateRenderPriorHoldingSelect(
  section,card,index
) {
  if (card.duplicate === true ||
      card.batchDuplicate === true ||
      card.excludedByUser === true) {
    return;
  }

  const exactPrior = card.resolution === "exact" &&
    card.previousHolding &&
    typeof card.previousHolding.costBasis === "number" &&
    Number.isFinite(card.previousHolding.costBasis) &&
    card.previousHolding.costBasis >= 0;

  if (card.resolution === "exact" && !exactPrior) return;

  const account = cryptoOcrUpdateGetAccount();
  if (!account) return;

  let options = cryptoOcrGetPriorHoldingOptions(
    appData,
    account.id,
    cryptoOcrUpdateTargetDate,
    cryptoOcrUpdateCards,
    index
  );

  if (exactPrior) {
    options = options.filter(item =>
      item.id === card.previousHolding.id
    );
  }

  if (options.length === 0) return;

  const wrapper = el("div","field");
  const selectId = "crypto-ocr-" + index + "-prior-holding";
  const label = el(
    "label",
    "",
    exactPrior ? "前回の取得額を引用" : "過去商品との照合"
  );
  label.htmlFor = selectId;

  const select = document.createElement("select");
  select.id = selectId;
  select.name = "priorHolding";
  select.dataset.cryptoOcrIndex = String(index);
  select.dataset.cryptoOcrPriorSelect = "true";

  const blank = document.createElement("option");
  blank.value = "";
  blank.textContent = exactPrior
    ? "前回取得額を確認して選択"
    : "過去商品から選択";
  select.appendChild(blank);

  for (const item of options) {
    const option = document.createElement("option");
    option.value = item.id;
    option.textContent =
      item.name + " ・最終記録 " + item.asOfDate +
      (typeof item.costBasis === "number"
        ? " ・取得額 " + formatYen(item.costBasis)
        : "") +
      (item.used ? " ・他カードで選択中" : "");
    option.disabled = item.used === true;
    select.appendChild(option);
  }

  select.value = exactPrior
    ? ""
    : card.resolvedPriorHoldingId || "";
  wrapper.append(label,select);
  section.appendChild(wrapper);
}

function cryptoOcrUpdateRenderResolutionActions(
  section,card,index
) {
  const resolutionLabels = {
    exact:"銘柄コードが一致する過去商品",
    similar:"類似名称候補から選択済み",
    prior:"過去商品から選択済み",
    new:"新規商品として確定"
  };

  const resolutionLabel = card.excludedByUser === true
    ? "今回は除外"
    : resolutionLabels[card.resolution] || "未確定";

  section.appendChild(el(
    "div",
    card.resolution || card.excludedByUser
      ? "success"
      : "help",
    "過去商品との照合：" + resolutionLabel
  ));

  if (card.duplicate === true ||
      card.batchDuplicate === true) {
    return;
  }

  if (card.excludedByUser === true) {
    const includeButton = makeButton(
      "保存対象に戻す",
      "crypto-ocr-include-card",
      "secondary"
    );
    includeButton.dataset.index = String(index);
    section.appendChild(includeButton);
    return;
  }

  if (card.status === "recognized" &&
      card.resolution !== "exact" &&
      card.resolution !== "new") {
    const newButton = makeButton(
      "新規商品として確定",
      "crypto-ocr-new",
      "secondary"
    );
    newButton.dataset.index = String(index);
    section.appendChild(newButton);
  }

  const excludeButton = makeButton(
    "今回は除外",
    "crypto-ocr-exclude-card",
    "secondary"
  );
  excludeButton.dataset.index = String(index);
  section.appendChild(excludeButton);
}

function cryptoOcrUpdateRenderCard(card,index) {
  const section = el("section","card");

  section.appendChild(el(
    "h3",
    "",
    card.productName && card.productName.trim()
      ? card.productName
      : "銘柄名未取得（要確認）"
  ));

  const statusLabel = card.duplicate
    ? "同じ対象日の過去商品と重複・追加しません"
    : card.batchDuplicate
      ? "OCR内で重複・要確認"
      : card.status === "recognized"
        ? "認識・確認済み"
        : "要確認";

  section.appendChild(el(
    "div",
    card.status === "recognized" &&
      !card.batchDuplicate
        ? "success"
        : "help",
    "状態：" + statusLabel
  ));

  cryptoOcrUpdateRenderResolutionActions(
    section,
    card,
    index
  );

  section.appendChild(cryptoOcrUpdateMakeInput(
    index,
    "productName",
    "銘柄名",
    card.productName
  ));

  section.appendChild(cryptoOcrUpdateMakeInput(
    index,
    "value",
    "評価額（円）",
    card.value,
    {numeric:true}
  ));

  section.appendChild(cryptoOcrUpdateMakeInput(
    index,
    "quantity",
    "数量",
    card.quantity,
    {numeric:true}
  ));

  section.appendChild(cryptoOcrUpdateMakeInput(
    index,
    "costBasis",
    "取得額（円）",
    card.costBasis,
    {numeric:true}
  ));

  section.appendChild(cryptoOcrUpdateMakeInput(
    index,
    "pnl",
    "評価損益（円）",
    card.pnl,
    {numeric:true}
  ));

  const suggestions = cryptoOcrGetCalculationSuggestions(card);

  if (suggestions.pnl !== null) {
    section.appendChild(el(
      "div",
      "help",
      "評価損益の計算候補（評価額 − 取得額）： " +
        formatYen(suggestions.pnl)
    ));

    const applyPnlButton = makeButton(
      "計算した評価損益を採用",
      "crypto-ocr-apply-calculated-pnl",
      "secondary"
    );
    applyPnlButton.dataset.index = String(index);
    section.appendChild(applyPnlButton);
  }

  if (suggestions.unitPrice !== null) {
    section.appendChild(el(
      "div",
      "metric-sub",
      "参考単価（評価額 ÷ 数量）： " +
        String(suggestions.unitPrice) + "円"
    ));
  }

  if (card.costBasisSource === "prior" &&
      card.costBasisCarryForwardConfirmed === true) {
    section.appendChild(el(
      "div",
      "success",
      "取得額を過去記録から引き継ぎました。記録日：" +
        (card.costBasisPriorDate || "不明") +
        "／引継額：" + formatYen(card.costBasis)
    ));

    if (card.costBasisQuantityChanged === true) {
      section.appendChild(el(
        "div",
        "help",
        "前回数量：" +
          (card.costBasisQuantityPrior === null ||
           card.costBasisQuantityPrior === undefined
            ? "未記録"
            : String(card.costBasisQuantityPrior)) +
          "／今回数量：" +
          (card.costBasisQuantityCurrent === null ||
           card.costBasisQuantityCurrent === undefined
            ? "未記録"
            : String(card.costBasisQuantityCurrent)) +
          "。数量が異なるため、引継額が今回の保有数量に対応するか確認してください。"
      ));
    }
  } else if (card.costBasisCarryForwardDeclined === true) {
    section.appendChild(el(
      "div",
      "help",
      "過去記録の取得額は引き継いでいません。必要な場合は取得額を入力してください。"
    ));
  }

  if (card.pnlCalculatedFromCostBasis === true) {
    section.appendChild(el(
      "div",
      "metric-sub",
      "評価損益は「評価額 − 取得額」で計算しています。"
    ));
  }

  section.appendChild(el(
    "div",
    "metric-sub",
    "銘柄コード：" + (card.code || "未取得")
  ));

  section.appendChild(el(
    "div",
    "metric-sub",
    "商品区分：現物暗号資産"
  ));

  if (card.previousHolding) {
    section.appendChild(el(
      "div",
      "success",
      "銘柄コードが一致する過去商品：" +
        card.previousHolding.name +
        "（最終記録 " + card.previousHolding.asOfDate + "）"
    ));
  }

  if (Array.isArray(card.nameCandidates) &&
      card.nameCandidates.length > 0) {
    section.appendChild(el(
      "div",
      "help",
      "類似名称候補：" +
        card.nameCandidates.map(item => item.name).join("、") +
        "。名称だけでは自動統合しません。"
    ));
  }

  cryptoOcrUpdateRenderPriorHoldingSelect(
    section,
    card,
    index
  );

  if (card.status !== "recognized" ||
      card.batchDuplicate === true) {
    const confirmButton = makeButton(
      "内容を確認して確定",
      "crypto-ocr-confirm-card",
      "secondary"
    );
    confirmButton.dataset.index = String(index);
    section.appendChild(confirmButton);
  }

  if (card.reasons && card.reasons.length > 0) {
    for (const reason of card.reasons) {
      section.appendChild(el("div","error",reason));
    }
  }

  if (Array.isArray(card.safeLines) &&
      card.safeLines.length > 0) {
    const details = document.createElement("details");
    details.appendChild(el(
      "summary",
      "",
      "OCR行（伏せ字処理済み）"
    ));

    for (const line of card.safeLines) {
      details.appendChild(el(
        "div",
        "metric-sub",
        line.lineNumber + "行目：" + line.text
      ));
    }

    section.appendChild(details);
  }

  return section;
}

function cryptoOcrUpdateRenderComparison() {
  if (!cryptoOcrUpdateComparison) return;

  const section = el("section","card");
  section.appendChild(el("h3","","過去記録との照合"));

  const cards = cryptoOcrUpdateCards;
  const exactCount = cards.filter(card =>
    card.resolution === "exact"
  ).length;
  const selectedCount = cards.filter(card =>
    card.selected !== false &&
    card.excludedByUser !== true &&
    card.duplicate !== true
  ).length;

  section.appendChild(el(
    "div",
    "metric-sub",
    "対象日：" +
      formatDateWithWeekday(cryptoOcrUpdateTargetDate)
  ));

  section.appendChild(el(
    "div",
    "metric-sub",
    "銘柄コード一致：" + exactCount + "件"
  ));

  section.appendChild(el(
    "div",
    "metric-sub",
    "確認対象：" + selectedCount + "件"
  ));

  section.appendChild(el(
    "div",
    "help",
    "銘柄コードが一致する場合は過去商品と照合します。類似名称は候補として表示し、自動統合しません。"
  ));

  app.appendChild(section);

  cryptoOcrUpdateRenderMissingPriorHoldings();
}

function renderCryptoOcrUpdate() {
  app.appendChild(makeButton(
    "← 戻る",
    "crypto-ocr-back",
    "secondary"
  ));

  app.appendChild(heading("暗号資産の月次更新"));

  app.appendChild(el(
    "div",
    "help",
    "暗号資産口座の現物保有画面からコピーしたOCRテキストを貼り付けて解析します。信用・レバレッジ、貸暗号資産、ステーキング、注文・入出金履歴は取り込みません。解析・比較だけでは保存されません。貼り付けた原文は保存しません。"
  ));

  const accountField = el("div","field");
  const accountLabel = el("label","","口座");
  accountLabel.htmlFor = "crypto-ocr-account";

  const accountSelect = document.createElement("select");
  accountSelect.id = "crypto-ocr-account";
  accountSelect.dataset.cryptoOcrAccount = "true";

  const blankOption = document.createElement("option");
  blankOption.value = "";
  blankOption.textContent = "口座を選択";
  accountSelect.appendChild(blankOption);

  for (const account of cryptoOcrUpdateGetAccounts()) {
    const option = document.createElement("option");
    option.value = account.id;
    option.textContent = account.name;
    accountSelect.appendChild(option);
  }

  accountSelect.value = cryptoOcrUpdateAccountId;
  accountField.append(accountLabel,accountSelect);
  app.appendChild(accountField);

  const dateField = makeField(
    "対象日",
    "cryptoOcrTargetDate",
    cryptoOcrUpdateTargetDate,
    {type:"date",required:true}
  );
  dateField.querySelector("input").id =
    "crypto-ocr-target-date";
  app.appendChild(dateField);

  const pasteField = makeField(
    "OCRテキスト",
    "cryptoOcrPasteText",
    cryptoOcrUpdatePasteText,
    {
      textarea:true,
      help:"取引所の現物保有画面からコピーしたテキストを貼り付けてください。評価額は円表示の情報を使用してください。"
    }
  );

  const textarea = pasteField.querySelector("textarea");
  textarea.id = "crypto-ocr-paste";
  textarea.rows = 8;
  app.appendChild(pasteField);

  const actions = el("div","form-actions");
  actions.appendChild(makeButton(
    "解析",
    "crypto-ocr-parse"
  ));
  actions.appendChild(makeButton(
    "消去",
    "crypto-ocr-clear",
    "secondary"
  ));
  app.appendChild(actions);

  if (cryptoOcrUpdateMessage) {
    app.appendChild(el(
      "div",
      "success",
      cryptoOcrUpdateMessage
    ));
  }

  if (cryptoOcrUpdateError) {
    app.appendChild(el(
      "div",
      "error",
      cryptoOcrUpdateError
    ));
  }

  if (cryptoOcrUpdateCards.length === 0) return;

  app.appendChild(el(
    "h3",
    "",
    "商品カード " + cryptoOcrUpdateCards.length + "件"
  ));

  for (let index = 0;
       index < cryptoOcrUpdateCards.length;
       index += 1) {
    app.appendChild(cryptoOcrUpdateRenderCard(
      cryptoOcrUpdateCards[index],
      index
    ));
  }

  cryptoOcrUpdateRenderComparison();
  cryptoOcrUpdateRenderSnapshotSave();
}
