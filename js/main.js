"use strict";

/* ---------- アプリ状態・起動 ---------- */

let appData;
let currentTab = "home";
let selectedAccountId = null;
let editingSnapshotId = null;
let messageText = "";
let errorText = "";
let deleteAllArmed = false;
let chartWorkingPreferences = null;

try {
  appData = loadData();

  try {
    const completion = applyCashflowAutoCompletion(
      appData,
      localDateString()
    );
    appData = completion.data;
  } catch (error) {
    showMessage(
      error.message || "定期収支の補完に失敗しました。",
      true
    );
  }
} catch (error) {
  errorText = error.message || "データを読み込めませんでした。";
}

/* ---------- 画面切り替え ---------- */

function render() {
  if (!appData) {
    clearApp();
    app.appendChild(el("div","error",errorText || "データを読み込めません。"));
    updateNavigation();
    return;
  }

  updateNavigation();
  clearApp();
  addMessage(app);

  if (currentTab === "home") {
    renderDashboard();
    renderChartEntryButton();
  } else if ([ "fx","stock","crypto","bank" ].includes(currentTab)) {
    if (selectedAccountId) {
      renderAccountDetail();
      renderAccountChartEntryButton();

      if (currentTab === "fx") {
        renderFxManagementSection(selectedAccountId);
      }
    } else {
      renderCategoryAccountList(currentTab);

      if (currentTab === "fx") {
        renderFxManagementSection();
      }
    }
  } else if (currentTab === "chart") {
    renderChartScreen();
  } else if (currentTab === "data") {
    renderDataManagement();
  } else if (currentTab === "bulk") {
    renderBulkInput();
  } else if (currentTab === "cashflow") {
    app.appendChild(renderCashflowScreen(appData));
  } else if (currentTab === "loan") {
    renderLoanScreen();
  } else if (currentTab === "stock-update") {
    renderStockOcrUpdate();
  } else if (currentTab === "crypto-update") {
    renderCryptoOcrUpdate();
  }
}

function renderChartEntryButton() {
  const card = el("section","card chart-entry-card");
  card.appendChild(el("h3","","資産推移"));
  card.appendChild(el(
    "div",
    "help",
    "口座・分類・全体の履歴をグラフで確認します。"
  ));
  card.appendChild(makeButton(
    "グラフを開く",
    "open-chart"
  ));
  app.appendChild(card);
}

function renderAccountChartEntryButton() {
  const card = el("section","card chart-entry-card");
  card.appendChild(el("h3","","この口座の推移"));
  card.appendChild(makeButton(
    "この口座のグラフを開く",
    "open-account-chart"
  ));
  app.appendChild(card);
}

function closeHeaderMenu() {
  const menu = document.getElementById("header-menu");
  const button = document.getElementById("header-menu-button");
  if (menu) menu.hidden = true;
  if (button) button.setAttribute("aria-expanded","false");
}

/* ---------- ヘッダーメニュー ---------- */

const headerMenuButton = document.getElementById("header-menu-button");
const headerMenu = document.getElementById("header-menu");

headerMenuButton.addEventListener("click",() => {
  const willOpen = headerMenu.hidden;
  headerMenu.hidden = !willOpen;
  headerMenuButton.setAttribute("aria-expanded",String(willOpen));
});

headerMenu.addEventListener("click",event => {
  const button = event.target.closest("button[data-menu-action]");
  if (!button) return;

  if (button.dataset.menuAction === "open-data") {
    currentTab = "data";
    selectedAccountId = null;
    editingSnapshotId = null;
    deleteAllArmed = false;
    chartWorkingPreferences = null;
    showMessage("");
    closeHeaderMenu();
    render();
    window.scrollTo(0,0);
  } else if (button.dataset.menuAction === "open-bulk") {
    currentTab = "bulk";
    selectedAccountId = null;
    editingSnapshotId = null;
    deleteAllArmed = false;
    chartWorkingPreferences = null;
    showMessage("");
    closeHeaderMenu();
    render();
    window.scrollTo(0,0);
  } else if (button.dataset.menuAction === "open-chart") {
    currentTab = "chart";
    selectedAccountId = null;
    chartWorkingPreferences = getChartPreferences();
    chartVisibleSeries = {};
    resetChartZoom();
    chartSelectedPointText =
      "グラフ上の点を選択すると、日付と金額を表示します。";
    showMessage("");
    closeHeaderMenu();
    render();
    window.scrollTo(0,0);
  } else if (button.dataset.menuAction === "open-cashflow") {
    currentTab = "cashflow";
    selectedAccountId = null;
    editingSnapshotId = null;
    deleteAllArmed = false;
    chartWorkingPreferences = null;
    cashflowFormState = null;
    showMessage("");
    closeHeaderMenu();
    render();
    window.scrollTo(0,0);
  } else if (button.dataset.menuAction === "open-loan") {
    currentTab = "loan";
    selectedAccountId = null;
    editingSnapshotId = null;
    loanEditingId = null;
    loanSnapshotTargetId = null;
    showMessage("");
    closeHeaderMenu();
    render();
    window.scrollTo(0,0);
  } else if (button.dataset.menuAction === "open-stock-update") {
    closeHeaderMenu();
    openStockOcrUpdate(null);
    showMessage("");
    render();
    window.scrollTo(0,0);
  }
});

document.addEventListener("click",event => {
  if (!event.target.closest(".header-menu-wrap")) closeHeaderMenu();
});

/* ---------- 画面イベント ---------- */

document.querySelector(".bottom-nav").addEventListener("click",event => {
  const button = event.target.closest("button[data-tab]");
  if (!button) return;
  currentTab = button.dataset.tab;
  selectedAccountId = null;
  editingSnapshotId = null;
  deleteAllArmed = false;
  chartWorkingPreferences = null;
  loanEditingId = null;
  loanSnapshotTargetId = null;
  showMessage("");
  closeHeaderMenu();
  render();
  window.scrollTo(0,0);
});

app.addEventListener("click",event => {
  const button = event.target.closest("button[data-action]");
  if (!button) return;
  const action = button.dataset.action;
  const id = button.dataset.id;

  if (action === "open-account") {
    selectedAccountId = id;
    render();
  } else if (action === "bank-account-add") {
    addBankAccountFromForm();
  } else if (action === "open-stock-update-account") {
    openStockOcrUpdate(id);
    render();
    window.scrollTo(0,0);
  } else if (action === "edit-snapshot") {
    editSnapshot(id);
  } else if (action === "delete-snapshot") {
    deleteSnapshot(id);
  } else if (action === "back-accounts") {
    selectedAccountId = null;
    editingSnapshotId = null;
    showMessage("");
    render();
  } else if (action === "cancel-edit") {
    editingSnapshotId = null;
    showMessage("");
    render();
  } else if (action === "open-chart") {
    currentTab = "chart";
    selectedAccountId = null;
    chartWorkingPreferences = getChartPreferences();
    chartVisibleSeries = {};
    resetChartZoom();
    chartSelectedPointText =
      "グラフ上の点を選択すると、日付と金額を表示します。";
    showMessage("");
    render();
    window.scrollTo(0,0);
  } else if (action === "open-account-chart") {
    const accountId = selectedAccountId;
    const account = appData.accounts.find(item =>
      item.id === accountId
    );

    if (!account) return;

    currentTab = "chart";
    chartWorkingPreferences = {
      series:[{
        target:"account:" + account.id,
        field:"value"
      }],
      period:"all",
      startDate:"",
      endDate:""
    };
    chartVisibleSeries = {};
    resetChartZoom();
    chartSelectedPointText =
      "グラフ上の点を選択すると、日付と金額を表示します。";
    showMessage("");
    render();
    window.scrollTo(0,0);
  } else if (action === "close-chart") {
    resetChartZoom();
    currentTab = "home";
    chartWorkingPreferences = null;
    showMessage("");
    render();
    window.scrollTo(0,0);
  } else if (action === "add-chart-series") {
    if (chartWorkingPreferences &&
        chartWorkingPreferences.series.length < 6) {
      chartWorkingPreferences.series.push({
        target:"all",
        field:"value"
      });
      resetChartZoom();
      render();
    }
  } else if (action === "remove-chart-series") {
    const index = Number(button.dataset.index);
    if (chartWorkingPreferences &&
        Number.isInteger(index) &&
        index >= 0 &&
        index < chartWorkingPreferences.series.length) {
      chartWorkingPreferences.series.splice(index,1);
      chartVisibleSeries = {};
      resetChartZoom();
      render();
    }
  } else if (action === "save-chart-preferences") {
    try {
      saveChartPreferences(chartWorkingPreferences ||
        getChartPreferences());
      showMessage("グラフの選択内容を保存しました。");
    } catch (error) {
      showMessage(
        error.message || "グラフの選択内容を保存できませんでした。",
        true
      );
    }
    render();
  } else if (action === "reset-chart-zoom") {
    resetChartZoom();
    render();
  } else if (action === "toggle-chart-series") {
    const index = Number(button.dataset.index);
    chartVisibleSeries[index] =
      chartVisibleSeries[index] === false;
    render();
  } else if (action === "export-json") {
    exportBackupJson().catch(error => {
      showMessage(error.message || "バックアップを書き出せませんでした。",true);
      render();
    });
  } else if (action === "delete-temp-backups") {
    deleteTemporaryBackups();
  } else if (action === "arm-delete-all") {
    deleteAllArmed = true;
    render();
  } else if (action === "confirm-delete-all") {
    deleteAllApplicationData();
  } else if (action === "cancel-delete-all") {
    deleteAllArmed = false;
    render();
  } else if (action === "run-self-diagnosis") {
    runSelfDiagnosisAndRender();
  } else if (action === "run-tests") {
    runTestsAndRender();
  } else if (action === "preview-fx-mapping") {
    previewFxDataMappingAndRender();
  } else if (action === "apply-fx-mapping") {
    executeFxDataMappingAndRender();
  } else if (action === "bulk-expand") {
    expandBulkImportText();
  } else if (action === "bulk-clear-table") {
    clearBulkImportTable();
  } else if (action === "bulk-add-row") {
    addBulkImportEmptyRow();
  } else if (action === "bulk-delete-row") {
    removeBulkImportRow(id);
  } else if (action === "bulk-auto-calculate") {
    executeBulkAutoCalculationS21();
  } else if (action === "bulk-import-save") {
    executeBulkImport();
  } else if (action === "loan-new") {
    try {
      startNewLoan();
    } catch (error) {
      showMessage(error.message || "住宅ローンを登録できませんでした。",true);
      render();
    }
  } else if (action === "loan-edit") {
    startEditLoan(id);
  } else if (action === "loan-add-snapshot") {
    startLoanSnapshot(id);
  } else if (action === "loan-cancel" ||
             action === "loan-snapshot-cancel") {
    cancelLoanEditor();
  } else if (action === "loan-save") {
    try {
      saveLoanFromForm();
    } catch (error) {
      showMessage(error.message || "住宅ローンを登録できませんでした。",true);
      render();
    }
  } else if (action === "loan-snapshot-save") {
    try {
      saveLoanSnapshotFromForm();
    } catch (error) {
      showMessage(error.message || "残高・金利を保存できませんでした。",true);
      render();
    }
  }
});

app.addEventListener("change",event => {
  const input = event.target.closest(
    "input[data-bulk-row-id][data-bulk-field]"
  );
  if (!input) return;

  editBulkImportCell(
    input.dataset.bulkRowId,
    input.dataset.bulkField,
    input.value
  );
});

/* ---------- S2b 自己診断・テスト実行 ---------- */

async function runSelfDiagnosisAndRender() {
  let registered = false;
  try {
    if ("serviceWorker" in navigator) {
      const registration = await navigator.serviceWorker.getRegistration();
      registered = Boolean(registration);
    }
  } catch (error) {
    registered = false;
  }

  dataDiagnosisResults = runDataSelfDiagnosis(appData,registered);
  showMessage("");
  render();
}

function appendChartCalculationTests(results) {
  if (typeof runChartCalculationTests !== "function") {
    return results;
  }

  return results.concat(runChartCalculationTests());
}

async function loadTestScript(src) {
  await new Promise((resolve,reject) => {
    const script = document.createElement("script");
    script.src = src;
    script.onload = resolve;
    script.onerror = () => reject(
      new Error(src + " を読み込めませんでした。")
    );
    document.head.appendChild(script);
  });
}

async function runTestsAndRender() {
  if (typeof runAllTests === "function") {
    dataTestResults = appendChartCalculationTests(runAllTests());
    dataTestLoading = false;
    render();
    return;
  }

  if (dataTestLoading) return;
  dataTestLoading = true;
  render();

  const testScripts = [
    "./js/tests-migration.js",
    "./js/tests-cashflow-data.js",
    "./js/tests-summary.js",
    "./js/tests-input.js",
    "./js/tests-bulk.js",
    "./js/tests-chart.js",
    "./js/tests-holdings.js",
    "./js/tests-fx.js",
    "./js/tests-fx-daily.js",
    "./js/tests-losscut.js",
    "./js/tests-snapshot-edit.js",
    "./js/tests-fx-settlement.js",
    "./js/tests-fx-settlement-simulation.js",
    "./js/tests-fx-swap-allocation.js",
    "./js/tests-fx-swap-estimate.js",
    "./js/tests-fx-position-batch.js",
    "./js/tests-loan.js",
    "./js/tests-ocr-data.js",
    "./js/tests-ocr.js",
    "./js/tests-bulk-ocr.js",
    "./js/tests-contrib.js",
    "./js/tests-contrib-render.js",
    "./js/tests-salecheck.js",
    "./js/tests-salecheck-render.js",
    "./js/tests-ocr-stock-data.js",
    "./js/tests-ocr-stock.js",
    "./js/tests-ocr-stock-compare.js",
    "./js/tests-ocr-stock-render.js",
    "./js/tests-ocr-stock-state.js",
    "./js/tests-ocr-crypto.js",
    "./js/tests-chart-ui.js",
    "./js/tests-cashflow.js",
    "./js/tests-cashflow-card-data.js",
    "./js/tests-cashflow-card.js",
    "./js/tests-history-edit-s20.js",
    "./js/tests.js"
  ];

  try {
    for (const src of testScripts) {
      await loadTestScript(src);
    }

    if (typeof runAllTests === "function") {
      dataTestResults = appendChartCalculationTests(runAllTests());
    } else {
      dataTestResults = [{
        name:"テスト関数の読み込み",
        success:false,
        message:"runAllTests() が見つかりません。"
      }];
    }
  } catch (error) {
    dataTestResults = [{
      name:"テストファイルの読み込み",
      success:false,
      message:error.message || "テストファイルを読み込めませんでした。"
    }];
  }

  dataTestLoading = false;
  render();
}

/* ---------- PWA ---------- */

if ("serviceWorker" in navigator) {
  window.addEventListener("load",() => {
    navigator.serviceWorker.register("./sw.js").catch(error => {
      console.error("Service Worker registration failed:",error);
    });
  });
}

render();
