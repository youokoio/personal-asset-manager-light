
/* ---------- S11b 画面イベント ---------- */

app.addEventListener("input",event => {
  const target = event.target;

  if (target.dataset.stockOcrMissingId !== undefined &&
      target.dataset.stockOcrMissingField) {
    stockOcrUpdateSetMissingPriorValue(
      target.dataset.stockOcrMissingId,
      target.dataset.stockOcrMissingField,
      target.value
    );
    return;
  }

  if (target.id === "stock-ocr-paste") {
    stockOcrUpdatePasteText = target.value;
  } else if (target.id === "stock-ocr-snapshot-value") {
    stockOcrUpdateSnapshotValue = target.value;
    stockOcrUpdateSnapshotManual = true;

    const saveButton = app.querySelector(
      'button[data-action="stock-ocr-save"]'
    );
    if (saveButton) {
      const saveState =
        stockOcrGetHoldingsSaveStateStateStock(
          stockOcrUpdateCards
        );
      const selectedCount = saveState.canSaveHoldings
        ? saveState.selectedCards.length
        : 0;
      saveButton.disabled =
        (stockOcrUpdateSnapshotEnabled &&
          toNumberOrNull(stockOcrUpdateSnapshotValue) === null) ||
        (selectedCount === 0 &&
          !stockOcrUpdateSnapshotEnabled);
    }
  }
});

app.addEventListener("change",event => {
  const target = event.target;

  if (target.dataset.stockOcrAccount === "true") {
    stockOcrUpdateAccountId = target.value;
    stockOcrUpdateCards = [];
    stockOcrUpdateComparison = null;
    stockOcrUpdateError = "";
    stockOcrUpdateMessage = "";
    stockOcrUpdateSnapshotManual = false;
    stockOcrUpdateSnapshotValue = "";
    stockOcrUpdateRefreshSnapshotState();
    render();
    return;
  }

  if (target.id === "stock-ocr-target-date") {
    stockOcrUpdateTargetDate = target.value;
    stockOcrUpdateSnapshotManual = false;
    stockOcrUpdateSnapshotValue = "";

    stockOcrUpdateCards = stockOcrUpdateCards.map(card => {
      const restored =
        stockOcrRestorePriorSelectionStateStock(card);

      if (restored && restored.batchDuplicateOriginal) {
        restored.batchDuplicateOriginal.resolution = null;
        restored.batchDuplicateOriginal.resolvedPriorHoldingId = null;
      }

      return restored || card;
    });

    stockOcrUpdateMarkBatchDuplicates();
    stockOcrUpdateRefreshComparison();
    render();
    return;
  }

  if (target.id === "stock-ocr-snapshot-enabled") {
    stockOcrUpdateSnapshotEnabled = target.checked;
    render();
    return;
  }

  if (target.dataset.stockOcrIndex !== undefined &&
      target.dataset.stockOcrPriorSelect === "true") {
    const index = Number(target.dataset.stockOcrIndex);

    if (target.value) {
      stockOcrUpdateSelectPriorHolding(index,target.value);
    } else {
      const card = stockOcrUpdateCards[index];
      if (card && card.priorSelectionOriginal) {
        stockOcrUpdateCards[index] =
          stockOcrRestorePriorSelectionStateStock(card);
        stockOcrUpdateMarkBatchDuplicates();
        stockOcrUpdateRefreshComparison();
        render();
      }
    }
    return;
  }

  if (target.dataset.stockOcrIndex !== undefined &&
      target.dataset.stockOcrSelect === "true") {
    const index = Number(target.dataset.stockOcrIndex);
    if (stockOcrUpdateCards[index]) {
      const card = stockOcrUpdateCards[index];
      card.selected = target.checked;

      if (!card.duplicate) {
        card.excludedByUser = !target.checked;
      }

      stockOcrUpdateMarkBatchDuplicates();
      stockOcrUpdateRefreshComparison();
      render();
    }
    return;
  }

  if (target.dataset.stockOcrIndex !== undefined &&
      target.dataset.stockOcrField) {
    stockOcrUpdateApplyCardEdit(
      Number(target.dataset.stockOcrIndex),
      target.dataset.stockOcrField,
      target.value
    );
  }
});

app.addEventListener("click",event => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;

  const action = button.dataset.action;

  if (action === "stock-ocr-missing-add") {
    stockOcrUpdateAddMissingPriorHolding(
      button.dataset.holdingId
    );
  } else if (action === "stock-ocr-back") {
    closeStockOcrUpdate();
    render();
    window.scrollTo(0,0);
  } else if (action === "stock-ocr-parse") {
    stockOcrUpdateParse();
  } else if (action === "stock-ocr-clear") {
    stockOcrUpdateClear();
  } else if (action === "stock-ocr-confirm-card") {
    stockOcrUpdateConfirmCard(Number(button.dataset.index));
  } else if (action === "stock-ocr-new") {
    stockOcrUpdateSetNew(Number(button.dataset.index));
  } else if (action === "stock-ocr-exclude-card") {
    stockOcrUpdateExcludeCard(
      Number(button.dataset.index),
      true
    );
  } else if (action === "stock-ocr-include-card") {
    stockOcrUpdateExcludeCard(
      Number(button.dataset.index),
      false
    );
  } else if (action === "stock-ocr-candidate") {
    const index = Number(button.dataset.index);
    const field = button.dataset.field;
    const candidateIndex = Number(button.dataset.candidateIndex);
    const card = stockOcrUpdateCards[index];

    if (card && field &&
        Number.isInteger(candidateIndex)) {
      const next = stockOcrSelectCandidateStateStock(
        card,
        field,
        candidateIndex
      );

      if (next && (field === "name" || field === "wrapper")) {
        next.resolution = null;
        next.resolvedPriorHoldingId = null;
        delete next.priorSelectionOriginal;

        if (next.batchDuplicateOriginal) {
          next.batchDuplicateOriginal.resolution = null;
          next.batchDuplicateOriginal.resolvedPriorHoldingId = null;
        }
      }

      stockOcrUpdateCards[index] = next;
      stockOcrUpdateMarkBatchDuplicates();
      stockOcrUpdateRefreshComparison();
      render();
    }
  } else if (action === "stock-ocr-candidate-clear") {
    const index = Number(button.dataset.index);
    const field = button.dataset.field;
    const card = stockOcrUpdateCards[index];

    if (card && field) {
      const next = stockOcrClearCandidateStateStock(card,field);

      if (next && (field === "name" || field === "wrapper")) {
        next.resolution = null;
        next.resolvedPriorHoldingId = null;
        delete next.priorSelectionOriginal;

        if (next.batchDuplicateOriginal) {
          next.batchDuplicateOriginal.resolution = null;
          next.batchDuplicateOriginal.resolvedPriorHoldingId = null;
        }
      }

      stockOcrUpdateCards[index] = next;
      stockOcrUpdateMarkBatchDuplicates();
      stockOcrUpdateRefreshComparison();
      render();
    }
  } else if (action === "stock-ocr-save") {
    stockOcrUpdateSave();
  }
});
