"use strict";

/* ---------- S24b 暗号資産OCR：未確認商品・保存欄 ---------- */

function cryptoOcrUpdateRenderMissingPriorHoldings() {
  const holdings = cryptoOcrUpdateGetMissingPriorHoldings();
  if (!Array.isArray(holdings) || holdings.length === 0) return;

  const section = el("section","card");
  section.appendChild(el("h3","","今回のOCRで未確認"));
  section.appendChild(el(
    "div",
    "help",
    "過去の保有商品が今回のOCRにありません。保有終了とは扱いません。現在も保有している場合のみ、今回の評価額を入力して追加してください。"
  ));

  for (const holding of holdings) {
    const item = el("div","field");
    item.appendChild(el(
      "div",
      "metric-sub",
      holding.name + " ・最終記録 " + holding.asOfDate
    ));

    const values =
      cryptoOcrUpdateGetMissingPriorValues(holding);

    const nameField = el("div","field");
    const nameId =
      "crypto-ocr-missing-" + holding.id + "-name";
    const nameLabel = el("label","","銘柄名");
    nameLabel.htmlFor = nameId;

    const nameInput = document.createElement("input");
    nameInput.type = "text";
    nameInput.id = nameId;
    nameInput.autocomplete = "off";
    nameInput.value = values.name || "";
    nameInput.dataset.cryptoOcrMissingId = holding.id;
    nameInput.dataset.cryptoOcrMissingField = "name";

    nameField.append(nameLabel,nameInput);
    item.appendChild(nameField);

    const valueField = el("div","field");
    const valueId =
      "crypto-ocr-missing-" + holding.id + "-value";
    const valueLabel = el("label","","今回の評価額（円）");
    valueLabel.htmlFor = valueId;

    const valueInput = document.createElement("input");
    valueInput.type = "text";
    valueInput.id = valueId;
    valueInput.inputMode = "decimal";
    valueInput.autocomplete = "off";
    valueInput.value =
      values.value === null || values.value === undefined
        ? ""
        : String(values.value);
    valueInput.dataset.cryptoOcrMissingId = holding.id;
    valueInput.dataset.cryptoOcrMissingField = "value";

    valueField.append(valueLabel,valueInput);
    item.appendChild(valueField);

    item.appendChild(el(
      "div",
      "help",
      "商品区分は「なし／暗号資産」として追加します。数量・取得額・評価損益は未入力のままです。"
    ));

    const addButton = makeButton(
      "今回の保有商品として追加",
      "crypto-ocr-missing-add",
      "secondary"
    );
    addButton.dataset.holdingId = holding.id;
    item.appendChild(addButton);

    section.appendChild(item);
  }

  if (cryptoOcrUpdateMissingPriorError) {
    section.appendChild(el(
      "div",
      "error",
      cryptoOcrUpdateMissingPriorError
    ));
  }

  app.appendChild(section);
}

function cryptoOcrUpdateRenderSnapshotSave() {
  const section = el("section","card");
  section.appendChild(el("h3","","口座全体の履歴"));

  const snapshotLabel = el(
    "label",
    "",
    "口座全体の履歴も追加する"
  );
  const snapshotCheckbox = document.createElement("input");
  snapshotCheckbox.type = "checkbox";
  snapshotCheckbox.id = "crypto-ocr-snapshot-enabled";
  snapshotCheckbox.checked = cryptoOcrUpdateSnapshotEnabled;
  snapshotLabel.appendChild(snapshotCheckbox);
  section.appendChild(snapshotLabel);

  const saveState =
    cryptoOcrGetHoldingsSaveState(cryptoOcrUpdateCards);
  const snapshotSummary =
    cryptoOcrCalculateSnapshotTotal(cryptoOcrUpdateCards);
  const snapshotTotalMayBeIncomplete =
    snapshotSummary.total === null ||
    snapshotSummary.missingValueCount > 0 ||
    snapshotSummary.excludedCount > 0 ||
    snapshotSummary.duplicateCount > 0 ||
    saveState.unresolvedCards.length > 0;

  if (snapshotTotalMayBeIncomplete) {
    const reasons = [];
    if (snapshotSummary.total === null) {
      reasons.push("合計できる評価額がありません");
    }
    if (snapshotSummary.missingValueCount > 0) {
      reasons.push("評価額未入力 " + snapshotSummary.missingValueCount + "件");
    }
    if (snapshotSummary.excludedCount > 0) {
      reasons.push("除外 " + snapshotSummary.excludedCount + "件");
    }
    if (snapshotSummary.duplicateCount > 0) {
      reasons.push("重複 " + snapshotSummary.duplicateCount + "件");
    }
    if (saveState.unresolvedCards.length > 0) {
      reasons.push("未確定 " + saveState.unresolvedCards.length + "件");
    }
    section.appendChild(el(
      "div",
      "help",
      "商品カードの評価額合計は不完全な可能性があります（" +
        reasons.join("、") +
        "）。口座全体の評価額を確認し、必要に応じて修正してください。"
    ));
  }

  if (saveState.unresolvedCards.length > 0) {
    section.appendChild(el(
      "div",
      "help",
      "未確定の商品カードが残っています。商品別保有は保存されません。口座全体の履歴だけを追加することもできます。"
    ));
  }

  const snapshotValueField = makeField(
    "口座全体の評価額（円）",
    "cryptoOcrSnapshotValue",
    cryptoOcrUpdateSnapshotValue,
    {type:"text",inputmode:"decimal"}
  );
  const snapshotValueInput =
    snapshotValueField.querySelector("input");
  snapshotValueInput.id = "crypto-ocr-snapshot-value";
  snapshotValueInput.inputMode = "decimal";
  section.appendChild(snapshotValueField);

  const principalField = makeField(
    "実効元本（円・任意）",
    "cryptoOcrEffectivePrincipal",
    cryptoOcrUpdateEffectivePrincipal,
    {type:"text",inputmode:"decimal"}
  );
  const principalInput = principalField.querySelector("input");
  principalInput.id = "crypto-ocr-effective-principal";
  principalInput.inputMode = "decimal";
  section.appendChild(principalField);

  const pnlField = makeField(
    "評価損益（円・任意）",
    "cryptoOcrSnapshotPnl",
    cryptoOcrUpdateSnapshotPnl,
    {type:"text",inputmode:"decimal"}
  );
  const pnlInput = pnlField.querySelector("input");
  pnlInput.id = "crypto-ocr-snapshot-pnl";
  pnlInput.inputMode = "decimal";
  section.appendChild(pnlField);

  section.appendChild(el(
    "div",
    "help",
    "有効元本と評価損益は、候補を採用するか手入力した値だけを保存します。未入力の場合は未入力として扱います。"
  ));

  const candidates = cryptoOcrUpdateGetSummaryCandidates();
  const candidateSection = el("div","field");
  candidateSection.appendChild(el(
    "h3",
    "",
    "商品別データからの候補"
  ));

  if (candidates.valueTotalComplete) {
    candidateSection.appendChild(el(
      "div",
      "metric-sub",
      "商品別評価額合計：" + formatYen(candidates.valueTotal)
    ));
  } else {
    candidateSection.appendChild(el(
      "div",
      "help",
      "商品別評価額合計は未確定です。評価額の欠損・除外・重複を確認してください。"
    ));
  }

  if (candidates.effectivePrincipal !== null) {
    candidateSection.appendChild(el(
      "div",
      "metric-sub",
      "有効元本候補：" + formatYen(candidates.effectivePrincipal)
    ));
    candidateSection.appendChild(makeButton(
      "有効元本候補を採用",
      "crypto-ocr-apply-summary-effective-principal",
      "secondary"
    ));
  } else {
    candidateSection.appendChild(el(
      "div",
      "help",
      "有効元本：算出不能"
    ));
    for (const reason of candidates.effectivePrincipalReasons) {
      candidateSection.appendChild(el("div","help",reason));
    }
  }

  if (candidates.pnl !== null) {
    candidateSection.appendChild(el(
      "div",
      "metric-sub",
      "評価損益候補：" + formatSignedYen(candidates.pnl)
    ));
    candidateSection.appendChild(makeButton(
      "評価損益候補を採用",
      "crypto-ocr-apply-summary-pnl",
      "secondary"
    ));
  } else {
    candidateSection.appendChild(el(
      "div",
      "help",
      "評価損益：算出不能"
    ));
    for (const reason of candidates.pnlReasons) {
      candidateSection.appendChild(el("div","help",reason));
    }
  }

  if (candidates.pnlCheck) {
    candidateSection.appendChild(el(
      candidates.pnlCheck.matches ? "success" : "help",
      "",
      "評価額 − 有効元本：" +
        formatSignedYen(candidates.pnlCheck.expectedPnl) +
        "／評価損益候補：" +
        formatSignedYen(candidates.pnlCheck.pnl) +
        (candidates.pnlCheck.matches
          ? "（一致）"
          : "（差額：" +
            formatSignedYen(candidates.pnlCheck.difference) + "）")
    ));
  }

  if (candidates.inputValueCheck) {
    candidateSection.appendChild(el(
      candidates.inputValueCheck.matches ? "success" : "help",
      "",
      "商品別評価額合計と口座全体の評価額入力値：" +
        (candidates.inputValueCheck.matches
          ? "一致"
          : "差額 " +
            formatSignedYen(candidates.inputValueCheck.difference))
    ));
  }

  section.appendChild(candidateSection);
  app.appendChild(section);

  const selectedCount = saveState.canSaveHoldings
    ? saveState.selectedCards.length
    : 0;
  const snapshotValue = toNumberOrNull(
    cryptoOcrUpdateSnapshotValue
  );

  const saveButton = makeButton(
    "保存（商品別 " + selectedCount + "件）",
    "crypto-ocr-save"
  );
  saveButton.disabled =
    (cryptoOcrUpdateSnapshotEnabled &&
      (snapshotValue === null || snapshotValue < 0)) ||
    (selectedCount === 0 &&
      !cryptoOcrUpdateSnapshotEnabled);

  app.appendChild(saveButton);
}
