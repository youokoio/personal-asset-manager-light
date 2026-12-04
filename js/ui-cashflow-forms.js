"use strict";

function cashflowUiFormError(section) {
  const error = el("div","error hidden");
  section.appendChild(error);
  return error;
}

function cashflowUiShowFormError(box,error) {
  box.textContent = error && error.message
    ? error.message
    : "収支を保存できませんでした。";
  box.classList.remove("hidden");
}

function cashflowUiFormValue(form,name) {
  const input = form.querySelector('[name="' + name + '"]');
  return input ? input.value.trim() : "";
}

function cashflowUiFormAmount(form,name) {
  const value = cashflowUiFormValue(form,name);
  const amount = toNumberOrNull(value);
  if (amount === null || !Number.isSafeInteger(amount) || amount < 0) {
    throw new Error("金額は0以上の整数で入力してください。");
  }
  return amount;
}

function cashflowUiDoubleCountNote(container) {
  container.appendChild(el("div","help","カード代金の銀行口座からの引落は登録しないでください（カードの利用が二重に計上されます）。口座引落は、公共料金・保険料など、カードを経由しない直接の引落だけです。"));
}

function cashflowUiSelectField(form,label,name,items,selected,required = true) {
  const wrapper = el("div","field");
  const labelNode = el("label","",label);
  labelNode.htmlFor = "field-" + name;
  const select = document.createElement("select");
  select.id = "field-" + name;
  select.name = name;
  select.required = required;

  function setOptions(nextItems,nextSelected) {
    select.replaceChildren();
    const placeholder = document.createElement("option");
    placeholder.value = "";
    placeholder.textContent = "選択してください";
    select.appendChild(placeholder);

    const sorted = nextItems.slice().sort((a,b) =>
      (a.sortOrder || 0) - (b.sortOrder || 0) ||
      String(a.name || "").localeCompare(String(b.name || ""),"ja")
    );
    const selectedItem = sorted.find(item => item.id === nextSelected);
    if (selectedItem && selectedItem.active !== true) {
      const option = document.createElement("option");
      option.value = selectedItem.id;
      option.textContent = selectedItem.name + "（無効）";
      option.disabled = true;
      select.appendChild(option);
    }

    for (const item of sorted) {
      if (item.active !== true) continue;
      const option = document.createElement("option");
      option.value = item.id;
      option.textContent = item.name;
      select.appendChild(option);
    }

    select.value = nextSelected &&
      Array.from(select.options).some(option => option.value === nextSelected)
        ? nextSelected
        : "";
    select.required = required &&
      (!selectedItem || selectedItem.active === true);
  }

  wrapper.append(labelNode,select);
  form.appendChild(wrapper);
  setOptions(items,selected || "");
  return {wrapper,select,setOptions};
}

function cashflowUiFamilyField(form,data,selected) {
  const field = cashflowUiSelectField(form,"家族","familyId",data.cashflowFamilies || [],selected || CASHFLOW_COMMON_FAMILY_ID);
  field.setSelected = value => field.setOptions(data.cashflowFamilies || [],value);
  return field;
}

function cashflowUiCategoryField(form,data,kind,selected) {
  const field = cashflowUiSelectField(form,"分類","categoryId",(data.cashflowCategories || []).filter(item => item.kind === kind),selected || "");
  field.setSelected = (nextKind,value) => field.setOptions(
    (data.cashflowCategories || []).filter(item => item.kind === nextKind),
    value || ""
  );
  return field;
}

function cashflowUiLatestCardConfigs(data) {
  const latestById = new Map();
  for (const card of data.cashflowCards || []) {
    if (!card || typeof card.cardId !== "string") continue;
    const current = latestById.get(card.cardId);
    if (!current || card.effectiveFrom > current.effectiveFrom) latestById.set(card.cardId,card);
  }
  return Array.from(latestById.values()).sort((a,b) =>
    String(a.name || "").localeCompare(String(b.name || ""),"ja")
  );
}

function cashflowUiCardField(form,data,selected) {
  const items = cashflowUiLatestCardConfigs(data).map((card,index) => ({
    id:card.cardId,name:card.name,sortOrder:index,active:card.status === "有効"
  }));
  const field = cashflowUiSelectField(form,"カード","cardId",items,selected || "",false);
  field.setSelected = value => field.setOptions(items,value || "");
  return field;
}

function cashflowUiFamilyName(data,familyId) {
  const family = (data.cashflowFamilies || []).find(item => item && item.id === familyId);
  return family ? family.name : "家族不明";
}

function cashflowUiCategoryName(data,categoryId,legacyName) {
  const category = (data.cashflowCategories || []).find(item => item && item.id === categoryId);
  return category ? category.name : legacyName || "分類不明";
}

function cashflowUiCardName(data,cardId) {
  const card = cashflowUiLatestCardConfigs(data).find(item => item.cardId === cardId);
  return card ? card.name : "カード不明";
}

function cashflowUiPaymentMethodLabel(data,record) {
  if (record.kind !== "支出") return "—";
  if (record.paymentMethod === "カード") return "カード（" + cashflowUiCardName(data,record.cardId) + "）";
  return record.paymentMethod || "未設定";
}

function cashflowUiUpdatePaymentVisibility(kindField,paymentMethodField,cardField) {
  const isExpense = kindField.input.value === "支出";
  if (!isExpense) {
    paymentMethodField.input.value = "";
    paymentMethodField.updateActive();
  }
  if (paymentMethodField.input.value !== "カード") cardField.select.value = "";
  paymentMethodField.wrapper.hidden = !isExpense;
  cardField.wrapper.hidden = !isExpense || paymentMethodField.input.value !== "カード";
  cardField.select.required = isExpense &&
    paymentMethodField.input.value === "カード" &&
    !cardField.select.value;
}

function cashflowUiValidatePayment(data,kind,paymentMethod,cardId,date,expectedPeriodKey) {
  if (kind === "収入") return {paymentMethod:null,cardId:null};

  const normalizedMethod = paymentMethod || null;
  if (normalizedMethod !== null && !CASHFLOW_PAYMENT_METHODS.includes(normalizedMethod)) {
    throw new Error("支払方法を正しく選択してください。");
  }
  if (normalizedMethod !== "カード") return {paymentMethod:normalizedMethod,cardId:null};
  if (!cardId) throw new Error("カードを選択してください。");

  const periodKey = cashflowCardPeriodKeyForDate(data.cashflowCards || [],cardId,date);
  if (!periodKey) {
    throw new Error("利用日が選択したカードの有効な集計期間に入りません。カードの適用開始月と停止状態を確認してください。");
  }
  if (expectedPeriodKey && periodKey !== expectedPeriodKey) {
    throw new Error("適用開始月が選択したカードの集計期間に入りません。カードの締め日・適用開始月を確認してください。");
  }
  return {paymentMethod:normalizedMethod,cardId};
}

function cashflowUiChoiceField(form,label,name,values,selected) {
  const wrapper = el("div","field");
  wrapper.appendChild(el("label","",label));
  const group = el("div","cashflow-choice-buttons");
  const input = document.createElement("input");
  input.type = "hidden";
  input.name = name;
  input.value = selected || "";

  function updateActive() {
    group.querySelectorAll("button").forEach(button => {
      const active = button.dataset.value === input.value;
      button.className = active ? "primary small" : "secondary small";
      button.setAttribute("aria-pressed",String(active));
    });
  }

  function setOptions(nextValues,nextSelected) {
    group.replaceChildren();
    for (const value of nextValues) {
      const button = el("button", "secondary small", value);
      button.type = "button";
      button.dataset.value = value;
      button.setAttribute("aria-pressed","false");
      button.addEventListener("click",() => {
        input.value = value;
        updateActive();
        input.dispatchEvent(new Event("change",{bubbles:true}));
      });
      group.appendChild(button);
    }
    input.value = nextValues.includes(nextSelected) ? nextSelected : "";
    updateActive();
  }

  wrapper.append(group,input);
  form.appendChild(wrapper);
  setOptions(values,selected || "");
  return {wrapper,input,setOptions,updateActive};
}

function cashflowUiCandidatePicker(form,data,month,onSelected) {
  const details = el("details","cashflow-candidates");
  details.appendChild(el("summary","","過去の項目から選ぶ"));
  const candidates = getCashflowItemCandidates(
    cashflowUiSafeData(data),
    isValidCashflowMonth(month) ? month : localDateString().slice(0,7)
  );

  if (candidates.length === 0) {
    details.appendChild(el("div","empty","候補はありません。"));
  } else {
    const list = el("div","cashflow-candidate-list");
    for (const candidate of candidates) {
      const row = el("div","cashflow-candidate-row");
      const button = el(
        "button",
        "secondary small",
        candidate.kind + "／" + candidate.itemName + "／" + candidate.category
      );
      button.type = "button";
      button.addEventListener("click",() => onSelected(candidate,row));
      row.appendChild(button);
      row.appendChild(el(
        "div",
        "cashflow-candidate-meta",
        "種別候補：" + (candidate.type || "未設定")
      ));
      list.appendChild(row);
    }
    details.appendChild(list);
  }

  form.appendChild(details);
}

function cashflowUiApplyCandidate(form,kindField,categoryField,familyField,paymentMethodField,cardField,candidate,row) {
  const nameInput = form.querySelector('[name="itemName"]');
  kindField.input.value = candidate.kind;
  kindField.updateActive();
  kindField.input.dispatchEvent(new Event("change",{bubbles:true}));
  nameInput.value = candidate.itemName;
  categoryField.setSelected(candidate.kind,candidate.categoryId);
  familyField.setSelected(candidate.familyId || CASHFLOW_COMMON_FAMILY_ID);
  paymentMethodField.input.value = candidate.kind === "支出" ? candidate.paymentMethod || "" : "";
  paymentMethodField.updateActive();
  paymentMethodField.input.dispatchEvent(new Event("change",{bubbles:true}));
  cardField.setSelected(candidate.kind === "支出" && candidate.paymentMethod === "カード" ? candidate.cardId : "");
  cashflowUiUpdatePaymentVisibility(kindField,paymentMethodField,cardField);

  const oldHint = row.querySelector(".cashflow-previous-value");
  if (oldHint) oldHint.remove();
  const previousAmount = candidate.previousAmount !== null
    ? candidate.previousAmount
    : candidate.ruleAmount;
  if (previousAmount === null || previousAmount === undefined) return;

  const hint = el("div","cashflow-previous-value");
  hint.appendChild(el(
    "span",
    "",
    "前回の金額：" + formatYen(previousAmount)
  ));
  const apply = makeButton("反映","cashflow-candidate-apply","secondary small");
  apply.addEventListener("click",() => {
    const amountInput = form.querySelector('[name="amount"]');
    if (amountInput) amountInput.value = String(previousAmount);
  });
  hint.appendChild(apply);
  row.appendChild(hint);
}

function cashflowUiRenderRecordForm(data,record) {
  const safeData = cashflowUiSafeData(data);
  const section = el("section","card cashflow-form-card");
  section.appendChild(el("h3","",record ? "収支の訂正" : "単発の収支を追加"));
  cashflowUiDoubleCountNote(section);
  const errorBox = cashflowUiFormError(section);
  const form = el("form","cashflow-form");
  const kindField = cashflowUiChoiceField(form,"区分","kind",CASHFLOW_KINDS,record ? record.kind : "");
  form.appendChild(makeField("項目名","itemName",record ? record.itemName : "",{type:"text",required:true}));
  const familyField = cashflowUiFamilyField(form,safeData,record ? record.familyId : CASHFLOW_COMMON_FAMILY_ID);
  const categoryField = cashflowUiCategoryField(form,safeData,record ? record.kind : "",record ? record.categoryId : "");
  form.appendChild(makeNumericField("金額（円）","amount",record ? record.amount : ""));
  form.appendChild(makeField("発生日","date",record ? record.date : "",{type:"date",required:true}));
  const paymentMethodField = cashflowUiChoiceField(
    form,"支払方法","paymentMethod",CASHFLOW_PAYMENT_METHODS,
    record && record.kind === "支出" ? record.paymentMethod : ""
  );
  const cardField = cashflowUiCardField(form,safeData,record && record.cardId ? record.cardId : "");
  kindField.input.addEventListener("change",() => {
    categoryField.setSelected(kindField.input.value,"");
    cashflowUiUpdatePaymentVisibility(kindField,paymentMethodField,cardField);
  });
  paymentMethodField.input.addEventListener("change",() => {
    cashflowUiUpdatePaymentVisibility(kindField,paymentMethodField,cardField);
  });
  cashflowUiUpdatePaymentVisibility(kindField,paymentMethodField,cardField);
  form.appendChild(makeField("メモ","memo",record ? record.memo : "",{type:"text"}));
  form.appendChild(el("div","help",record
    ? "種別：" + record.type + (record.type === "定期" ? "（対象月は変更できません）" : "")
    : "種別：単発。定期の収支は「定期」タブから登録してください。"
  ));

  cashflowUiCandidatePicker(form,safeData,cashflowSelectedMonth,(candidate,sourceRow) => {
    cashflowUiApplyCandidate(form,kindField,categoryField,familyField,paymentMethodField,cardField,candidate,sourceRow);
  });

  const actions = el("div","form-actions");
  const save = makeButton(record ? "訂正を保存" : "追加する","cashflow-submit","primary");
  save.type = "submit";
  actions.appendChild(save);
  actions.appendChild(makeButton("キャンセル","cashflow-form-cancel","secondary"));
  form.appendChild(actions);

  form.addEventListener("submit",event => {
    event.preventDefault();
    errorBox.textContent = "";
    errorBox.classList.add("hidden");

    try {
      const kind = cashflowUiFormValue(form,"kind");
      const itemName = cashflowUiFormValue(form,"itemName");
      const categoryId = cashflowUiFormValue(form,"categoryId");
      const familyId = cashflowUiFormValue(form,"familyId");
      const paymentMethod = cashflowUiFormValue(form,"paymentMethod");
      const cardId = cashflowUiFormValue(form,"cardId");
      const amount = cashflowUiFormAmount(form,"amount");
      const date = cashflowUiFormValue(form,"date");
      const memo = cashflowUiFormValue(form,"memo");

      if (!CASHFLOW_KINDS.includes(kind) || !itemName) {
        throw new Error("区分・項目名を正しく入力してください。");
      }
      if (!isValidCashflowDate(date)) throw new Error("発生日を正しく入力してください。");
      if (record && record.type === "定期" && date.slice(0,7) !== record.month) {
        throw new Error("定期実績の日付は対象月の中で指定してください。");
      }

      const categoryItem = safeData.cashflowCategories.find(item =>
        item.id === categoryId && item.kind === kind
      );
      if (!categoryItem || (!categoryItem.active &&
          (!record || record.categoryId !== categoryId))) {
        throw new Error("有効な分類を選択してください。");
      }
      const familyItem = safeData.cashflowFamilies.find(item => item.id === familyId);
      if (!familyItem || (!familyItem.active &&
          (!record || record.familyId !== familyId))) {
        throw new Error("有効な家族を選択してください。");
      }
      const payment = cashflowUiValidatePayment(safeData,kind,paymentMethod,cardId,date);

      const now = new Date().toISOString();
      const nextRecord = record
        ? {
            ...record,
            kind,
            itemName,
            category:categoryItem.name,
            categoryId,
            familyId,
            paymentMethod:payment.paymentMethod,
            cardId:payment.cardId,
            amount,
            date,
            memo,
            updatedAt:now
          }
        : {
            id:createId(),
            kind,
            itemName,
            category:categoryItem.name,
            categoryId,
            familyId,
            paymentMethod:payment.paymentMethod,
            cardId:payment.cardId,
            amount,
            date,
            type:"単発",
            seriesId:null,
            month:null,
            cancelled:false,
            memo,
            createdAt:now,
            updatedAt:now
          };

      const saved = saveCashflowData(nextData => {
        if (record) {
          const index = nextData.cashflowRecords.findIndex(item => item.id === record.id);
          if (index < 0) throw new Error("訂正する収支記録が見つかりません。");
          nextData.cashflowRecords[index] = nextRecord;
        } else {
          nextData.cashflowRecords.push(nextRecord);
        }
      });

      appData = saved;
      cashflowFormState = null;
      cashflowSelectedMonth = date.slice(0,7);
      showMessage(record ? "収支を訂正しました。" : "収支を追加しました。");
      render();
    } catch (error) {
      cashflowUiShowFormError(errorBox,error);
    }
  });

  section.appendChild(form);
  return section;
}

function cashflowUiRenderRuleForm(data,formState) {
  const safeData = cashflowUiSafeData(data);
  const seriesRules = formState.seriesId
    ? safeData.cashflowRules.filter(rule => rule.seriesId === formState.seriesId)
    : [];
  const latest = cashflowUiLatestRule(seriesRules);
  const section = el("section","card cashflow-form-card");
  section.appendChild(el("h3","",latest ? "定期登録の変更" : "定期登録の追加"));
  section.appendChild(el(
    "div",
    "help",
    "変更・停止・再開は、適用開始月を指定して新しい履歴として登録します。過去の登録内容は変更しません。"
  ));
  cashflowUiDoubleCountNote(section);
  const errorBox = cashflowUiFormError(section);
  const form = el("form","cashflow-form");
  const kindField = cashflowUiChoiceField(form,"区分","kind",CASHFLOW_KINDS,latest ? latest.kind : "");
  form.appendChild(makeField("項目名","itemName",latest ? latest.itemName : "",{type:"text",required:true}));
  const familyField = cashflowUiFamilyField(form,safeData,latest ? latest.familyId : CASHFLOW_COMMON_FAMILY_ID);
  const categoryField = cashflowUiCategoryField(form,safeData,latest ? latest.kind : "",latest ? latest.categoryId : "");
  form.appendChild(makeNumericField("金額（円）","amount",latest ? latest.amount : ""));
  form.appendChild(makeNumericField("発生日（日）","day",latest ? latest.day : ""));
  form.appendChild(makeField("適用開始月","effectiveFrom","",{type:"month",required:true}));
  const paymentMethodField = cashflowUiChoiceField(
    form,"支払方法","paymentMethod",CASHFLOW_PAYMENT_METHODS,
    latest && latest.kind === "支出" ? latest.paymentMethod : ""
  );
  const cardField = cashflowUiCardField(form,safeData,latest && latest.cardId ? latest.cardId : "");
  kindField.input.addEventListener("change",() => {
    categoryField.setSelected(kindField.input.value,"");
    cashflowUiUpdatePaymentVisibility(kindField,paymentMethodField,cardField);
  });
  paymentMethodField.input.addEventListener("change",() => {
    cashflowUiUpdatePaymentVisibility(kindField,paymentMethodField,cardField);
  });
  cashflowUiUpdatePaymentVisibility(kindField,paymentMethodField,cardField);
  form.appendChild(makeField("メモ","memo",latest ? latest.memo : "",{type:"text"}));
  form.appendChild(el("div","help","登録状態：" + formState.status));

  cashflowUiCandidatePicker(form,safeData,cashflowSelectedMonth,(candidate,sourceRow) => {
    cashflowUiApplyCandidate(form,kindField,categoryField,familyField,paymentMethodField,cardField,candidate,sourceRow);
  });

  const actions = el("div","form-actions");
  const save = makeButton("この内容で登録","cashflow-submit","primary");
  save.type = "submit";
  actions.appendChild(save);
  actions.appendChild(makeButton("キャンセル","cashflow-form-cancel","secondary"));
  form.appendChild(actions);

  form.addEventListener("submit",event => {
    event.preventDefault();
    errorBox.textContent = "";
    errorBox.classList.add("hidden");

    try {
      const kind = cashflowUiFormValue(form,"kind");
      const itemName = cashflowUiFormValue(form,"itemName");
      const categoryId = cashflowUiFormValue(form,"categoryId");
      const familyId = cashflowUiFormValue(form,"familyId");
      const paymentMethod = cashflowUiFormValue(form,"paymentMethod");
      const cardId = cashflowUiFormValue(form,"cardId");
      const amount = cashflowUiFormAmount(form,"amount");
      const day = toNumberOrNull(cashflowUiFormValue(form,"day"));
      const effectiveFrom = cashflowUiFormValue(form,"effectiveFrom");
      const memo = cashflowUiFormValue(form,"memo");

      if (!CASHFLOW_KINDS.includes(kind) || !itemName) {
        throw new Error("区分・項目名を正しく入力してください。");
      }
      const categoryItem = safeData.cashflowCategories.find(item =>
        item.id === categoryId && item.kind === kind
      );
      if (!categoryItem || (!categoryItem.active &&
          (!latest || latest.categoryId !== categoryId))) {
        throw new Error("有効な分類を選択してください。");
      }
      const familyItem = safeData.cashflowFamilies.find(item => item.id === familyId);
      if (!familyItem || (!familyItem.active &&
          (!latest || latest.familyId !== familyId))) {
        throw new Error("有効な家族を選択してください。");
      }
      if (!Number.isInteger(day) || day < 1 || day > 31) {
        throw new Error("発生日は1〜31の整数で入力してください。");
      }
      if (!isValidCashflowMonth(effectiveFrom)) {
        throw new Error("適用開始月を正しく入力してください。");
      }
      const payment = cashflowUiValidatePayment(
        safeData,kind,paymentMethod,cardId,effectiveFrom + "-01",effectiveFrom
      );

      const seriesId = formState.seriesId || createId();
      const sameRule = cashflowFindRuleSameKey(
        safeData,
        seriesId,
        effectiveFrom
      );
      const now = new Date().toISOString();
      const rule = {
        id:sameRule ? sameRule.id : createId(),
        seriesId,
        effectiveFrom,
        status:formState.status,
        kind,
        itemName,
        category:categoryItem.name,
        categoryId,
        familyId,
        paymentMethod:payment.paymentMethod,
        cardId:payment.cardId,
        amount,
        day,
        memo,
        createdAt:sameRule ? sameRule.createdAt : now,
        updatedAt:now
      };

      if (sameRule) {
        const backfill = cashflowPlanRulePaymentBackfill(safeData,rule);
        let confirmationMessage = "定期登録を更新します。";

        if (payment.paymentMethod === "カード") {
          confirmationMessage += "既存の実績は変更しません。";
        } else if (backfill.count > 0) {
          confirmationMessage =
            "定期登録を更新します。同じ定期支払いの既存実績" +
            backfill.count +
            "件についても、支払方法を" +
            payment.paymentMethod +
            "に変更します。金額・発生日などは変更しません。";
        }

        if (!window.confirm(confirmationMessage)) return;

        const saved = saveCashflowData(nextData => {
          const overwritten = cashflowApplyRuleOverwrite(nextData,rule);
          nextData.cashflowRules = overwritten.cashflowRules;
          nextData.cashflowRecords = overwritten.cashflowRecords;
        });

        appData = saved;
        cashflowFormState = null;
        cashflowSelectedTab = "rules";
        showMessage("定期登録を更新しました。");
        render();
        return;
      }

      const today = localDateString();
      const preview = previewCashflowRule(rule,safeData,today);
      const generated = generateCashflowRecords(today,{
        ...safeData,
        cashflowRules:safeData.cashflowRules.concat([rule])
      });

      if (preview.count > 0) {
        const monthText = preview.months.join("、");
        const confirmed = window.confirm(
          "この登録により、未作成の過去・当月分を" + preview.count +
          "件補完します。\n対象月：" + monthText + "\n続けますか？"
        );
        if (!confirmed) return;
      }

      const saved = saveCashflowData(nextData => {
        nextData.cashflowRules.push(rule);
        nextData.cashflowRecords.push(...generated);
      });

      appData = saved;
      cashflowFormState = null;
      cashflowSelectedTab = "rules";
      showMessage(
        preview.count > 0
          ? "定期登録を保存し、" + preview.count + "件の実績を補完しました。"
          : "定期登録を保存しました。"
      );
      render();
    } catch (error) {
      cashflowUiShowFormError(errorBox,error);
    }
  });

  section.appendChild(form);
  return section;
}
