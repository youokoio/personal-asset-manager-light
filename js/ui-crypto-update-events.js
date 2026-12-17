"use strict";

/* ---------- S24b 暗号資産OCR：画面イベント ---------- */

app.addEventListener("input",event => {
  const target = event.target;

  if (target.dataset.cryptoOcrMissingId !== undefined &&
      target.dataset.cryptoOcrMissingField) {
    cryptoOcrUpdateSetMissingPriorValue(
      target.dataset.cryptoOcrMissingId,
      target.dataset.cryptoOcrMissingField,
      target.value
    );
    return;
  }

  if (target.id === "crypto-ocr-paste") {
    cryptoOcrUpdatePasteText = target.value;
  } else if (target.id === "crypto-ocr-snapshot-value") {
    cryptoOcrUpdateSnapshotValue = target.value;
    cryptoOcrUpdateSnapshotManuallyEdited = true;
  } else if (target.id === "crypto-ocr-effective-principal") {
    cryptoOcrUpdateEffectivePrincipal = target.value;
  } else if (target.id === "crypto-ocr-snapshot-pnl") {
    cryptoOcrUpdateSnapshotPnl = target.value;
  }
});

app.addEventListener("change",event => {
  const target = event.target;

  if (target.dataset.cryptoOcrAccount === "true") {
    cryptoOcrUpdateAccountId = target.value;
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
    render();
    return;
  }

  if (target.id === "crypto-ocr-target-date") {
    cryptoOcrUpdateTargetDate = target.value;

    cryptoOcrUpdateCards = cryptoOcrUpdateCards.map(card => {
      const restored = {...card};

      if (card.priorSelectionOriginal) {
        restored.productName =
          card.priorSelectionOriginal.productName;
        restored.code = card.priorSelectionOriginal.code;
        restored.name = card.priorSelectionOriginal.name;
        delete restored.priorSelectionOriginal;
      }

      restored.resolution = null;
      restored.resolvedPriorHoldingId = null;
      return restored;
    });

    cryptoOcrUpdateSnapshotValue = "";
    cryptoOcrUpdateSnapshotManuallyEdited = false;
    cryptoOcrUpdateEffectivePrincipal = "";
    cryptoOcrUpdateSnapshotPnl = "";
    cryptoOcrUpdateMissingPriorValues = {};
    cryptoOcrUpdateMissingPriorError = "";

    cryptoOcrUpdateError = "";

    cryptoOcrUpdateMarkBatchDuplicates();
    cryptoOcrUpdateRefreshComparison();
    render();
    return;
  }

  if (target.id === "crypto-ocr-snapshot-value") {
    render();
    return;
  }

  if (target.id === "crypto-ocr-snapshot-enabled") {
    cryptoOcrUpdateSnapshotEnabled = target.checked;
    render();
    return;
  }

  if (target.dataset.cryptoOcrIndex !== undefined &&
      target.dataset.cryptoOcrPriorSelect === "true") {
    const index = Number(target.dataset.cryptoOcrIndex);

    if (target.value) {
      cryptoOcrUpdateSelectPriorHolding(index,target.value);
    } else {
      const card = cryptoOcrUpdateCards[index];

      if (card && card.priorSelectionOriginal) {
        const restored = {...card};
        restored.productName =
          card.priorSelectionOriginal.productName;
        restored.code = card.priorSelectionOriginal.code;
        restored.name = card.priorSelectionOriginal.name;
        delete restored.priorSelectionOriginal;
        restored.resolution = null;
        restored.resolvedPriorHoldingId = null;

        cryptoOcrUpdateCards[index] = restored;
        cryptoOcrUpdateMarkBatchDuplicates();
        cryptoOcrUpdateRefreshComparison();
        render();
      }
    }
    return;
  }

  if (target.dataset.cryptoOcrIndex !== undefined &&
      target.dataset.cryptoOcrField) {
    cryptoOcrUpdateApplyCardEdit(
      Number(target.dataset.cryptoOcrIndex),
      target.dataset.cryptoOcrField,
      target.value
    );
  }
});

app.addEventListener("click",event => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const action = button.dataset.action;

  if (action === "crypto-ocr-missing-add") {
    cryptoOcrUpdateAddMissingPriorHolding(
      button.dataset.holdingId
    );
  } else if (action === "crypto-ocr-back") {
    closeCryptoOcrUpdate();
    render();
    window.scrollTo(0,0);
  } else if (action === "crypto-ocr-parse") {
    cryptoOcrUpdateParse();
  } else if (action === "crypto-ocr-clear") {
    cryptoOcrUpdateClear();
  } else if (action === "crypto-ocr-confirm-card") {
    cryptoOcrUpdateConfirmCard(Number(button.dataset.index));
  } else if (action === "crypto-ocr-new") {
    cryptoOcrUpdateSetNew(Number(button.dataset.index));
  } else if (action === "crypto-ocr-exclude-card") {
    cryptoOcrUpdateExcludeCard(
      Number(button.dataset.index),
      true
    );
  } else if (action === "crypto-ocr-include-card") {
    cryptoOcrUpdateExcludeCard(
      Number(button.dataset.index),
      false
    );
  } else if (action === "crypto-ocr-apply-calculated-pnl") {
    cryptoOcrUpdateApplyCalculatedPnl(
      Number(button.dataset.index)
    );
  } else if (action === "crypto-ocr-apply-summary-effective-principal") {
    cryptoOcrUpdateApplySummaryCandidate("effectivePrincipal");
  } else if (action === "crypto-ocr-apply-summary-pnl") {
    cryptoOcrUpdateApplySummaryCandidate("pnl");
  } else if (action === "crypto-ocr-save") {
    cryptoOcrUpdateSave();
  }
});
