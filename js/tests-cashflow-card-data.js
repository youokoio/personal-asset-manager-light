"use strict";

function makeCashflowCardTestData() {
  const data = createInitialData();
  const now = "2026-01-01T00:00:00.000Z";

  data.cashflowFamilies.push({
    id:"cffam-test-person",
    name:"太郎",
    sortOrder:1,
    active:true,
    isCommon:false,
    createdAt:now,
    updatedAt:now
  });

  data.cashflowCards = [
    {
      id:"cfcard-setting-rakuten-2026-01",
      cardId:"cfcard-rakuten",
      effectiveFrom:"2026-01",
      status:"有効",
      name:"楽天カード",
      closeDay:0,
      payOffsetMonths:1,
      payDay:27,
      memo:"",
      createdAt:now,
      updatedAt:now
    },
    {
      id:"cfcard-setting-b-2026-01",
      cardId:"cfcard-b",
      effectiveFrom:"2026-01",
      status:"有効",
      name:"Bカード",
      closeDay:15,
      payOffsetMonths:1,
      payDay:10,
      memo:"",
      createdAt:now,
      updatedAt:now
    }
  ];

  return data;
}

function makeCashflowCardTestRecord(overrides = {}) {
  return {
    id:"cfrecord-card-test-1",
    kind:"支出",
    itemName:"架空の買い物",
    category:"食費",
    categoryId:"cfcat-支出-食費",
    familyId:CASHFLOW_COMMON_FAMILY_ID,
    paymentMethod:"カード",
    cardId:"cfcard-rakuten",
    amount:10000,
    date:"2026-11-03",
    type:"単発",
    seriesId:null,
    month:null,
    cancelled:false,
    memo:"架空データ",
    createdAt:"2026-11-03T00:00:00.000Z",
    updatedAt:"2026-11-03T00:00:00.000Z",
    ...overrides
  };
}

function makeCashflowCardTestStorage(data,failKey = null) {
  const values = new Map([[STORAGE_KEY,JSON.stringify(data)]]);
  const writes = [];

  return {
    values,
    writes,
    getItem(key) {
      return values.has(key) ? values.get(key) : null;
    },
    setItem(key,value) {
      writes.push(key);
      if (key === failKey) {
        throw new Error("テスト用の保存失敗");
      }
      values.set(key,String(value));
    }
  };
}
