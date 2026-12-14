"use strict";

/* ---------- localStorage容量診断 ---------- */

function calculateLocalStorageDiagnostics(entries) {
  const encoder = new TextEncoder();
  const items = entries.map(entry => {
    const key = String(entry.key);
    const value = String(entry.value);
    return {
      key,
      characterCount:value.length,
      utf8ByteCount:encoder.encode(value).length
    };
  }).sort((a,b) => b.utf8ByteCount - a.utf8ByteCount);

  const summarize = rows => rows.reduce((total,item) => ({
    keyCount:total.keyCount + 1,
    characterCount:total.characterCount + item.characterCount,
    utf8ByteCount:total.utf8ByteCount + item.utf8ByteCount
  }),{
    keyCount:0,
    characterCount:0,
    utf8ByteCount:0
  });

  const applicationItems = items.filter(item =>
    item.key === "pam2" || item.key.startsWith("pam2_pre_")
  );

  return {
    items,
    total:summarize(items),
    application:summarize(applicationItems),
    hasCryptoOcrBackup:items.some(item =>
      item.key === "pam2_pre_crypto_ocr"
    )
  };
}

function readLocalStorageDiagnostics(storage) {
  const entries = [];

  for (let index = 0; index < storage.length; index += 1) {
    const key = storage.key(index);
    if (key === null) {
      throw new Error("診断中にキーを読み取れませんでした。");
    }

    const value = storage.getItem(key);
    if (value === null) {
      throw new Error("診断中に値を読み取れませんでした。");
    }

    entries.push({key,value});
  }

  return calculateLocalStorageDiagnostics(entries);
}
