"use strict";

function cryptoOcrNormalizeLine(value) {
  return String(value === null || value === undefined ? "" : value)
    .normalize("NFKC")
    .replace(/[\u200B-\u200D\uFEFF]/g, "")
    .trim();
}

function cryptoOcrNormalizeCode(value) {
  return cryptoOcrNormalizeLine(value)
    .toUpperCase()
    .replace(/[\s\u3000]/g, "");
}

function cryptoOcrIsCodeLine(value) {
  const text = cryptoOcrNormalizeCode(value);
  if (["USD","JPY","EUR","GBP","CNY","HKD","AUD","CAD","CHF","SGD"]
    .includes(text)) return false;
  return /^(?=.*[A-Z])[A-Z0-9]{2,12}$/.test(text);
}

function cryptoOcrIsExcludedLine(value) {
  return /レバレッジ|証拠金|貸暗号資産|ステーキング|注文履歴|入出金履歴|取引履歴/.test(
    cryptoOcrNormalizeLine(value)
  );
}

function cryptoOcrIsNumericSlot(value) {
  const text = cryptoOcrNormalizeLine(value)
    .replace(/[>›→]$/g, "")
    .trim();
  return /^(?:[¥￥]\s*)?[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:\.\.\.|…|⋯)?(?:\s*円)?$/
    .test(text) ||
    /^(?:[¥￥]\s*)?[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?(?:\.\.\.|…|⋯)$/.test(text);
}

function cryptoOcrHasTrailingArrow(value) {
  return /[>›→]$/.test(cryptoOcrNormalizeLine(value));
}

function cryptoOcrParseLabeledAmount(lines,labelPattern) {
  const matches = [];

  for (let index = 0; index < lines.length; index += 1) {
    const text = cryptoOcrNormalizeLine(lines[index].text);
    const match = text.match(labelPattern);
    if (!match) continue;

    const remainder = text.slice(match[0].length).trim();
    const valueSource = remainder ||
      (lines[index + 1] ? cryptoOcrNormalizeLine(lines[index + 1].text) : "");
    matches.push(cryptoOcrParseLabeledNumber(valueSource));
  }

  return matches.length === 1 ? matches[0] : null;
}

function cryptoOcrParseLabeledNumber(value) {
  const source = cryptoOcrNormalizeLine(value);
  if (!source || /USD|USDT|USDC|ドル|\$/.test(source)) return null;
  const match = source.match(/[+-]?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/);
  if (!match) return null;
  const number = Number(match[0].replace(/,/g,""));
  return Number.isFinite(number) ? number : null;
}

function cryptoOcrParseNumericValue(value) {
  const source = cryptoOcrNormalizeLine(value);
  if (!source || /USD|USDT|USDC|ドル|\$/.test(source)) return null;
  if (/\.\.\.|…|⋯/.test(source)) return null;

  const normalized = source
    .replace(/[>›→]$/g, "")
    .replace(/[¥￥円,\s]/g, "");
  if (!/^[+-]?\d+(?:\.\d+)?$/.test(normalized)) return null;

  const number = Number(normalized);
  return Number.isFinite(number) ? number : null;
}

function cryptoOcrBuildCard(code,name,amountSlots,labeledAmounts) {
  const arrowValues = amountSlots.filter(cryptoOcrHasTrailingArrow);
  let quantity = null;
  let value = labeledAmounts.valueFound
    ? labeledAmounts.value
    : null;

  if (!labeledAmounts.valueFound) {
    if (amountSlots.length === 3) {
      quantity = cryptoOcrParseNumericValue(amountSlots[1]);
      value = cryptoOcrParseNumericValue(amountSlots[2]);
    } else if (amountSlots.length === 2 && arrowValues.length === 1 &&
               amountSlots[1] === arrowValues[0]) {
      value = cryptoOcrParseNumericValue(arrowValues[0]);
    } else if (amountSlots.length > 3 && arrowValues.length === 1) {
      value = cryptoOcrParseNumericValue(arrowValues[0]);
    } else if (amountSlots.length === 1 && arrowValues.length === 1) {
      value = cryptoOcrParseNumericValue(arrowValues[0]);
    }
  } else if (amountSlots.length >= 2) {
    quantity = cryptoOcrParseNumericValue(amountSlots[1]);
  }
  const productName = name
    ? code + "（" + name + "）"
    : code;
  const reasons = [];

  if (value === null) {
    reasons.push("評価額（円）を読み取れません。");
  }

  return {
    code,
    name:name || null,
    productName,
    wrapper:"なし",
    kind:"暗号資産",
    quantity,
    value,
    costBasis:labeledAmounts.costBasis,
    pnl:labeledAmounts.pnl,
    status:value === null ? "unconfirmed" : "recognized",
    reasons
  };
}

function parseCryptoOcrText(text) {
  const source = String(text === null || text === undefined ? "" : text);
  const lines = source.split(/\r\n|\n|\r/)
    .map((value,index) => ({lineNumber:index + 1,text:cryptoOcrNormalizeLine(value)}))
    .filter(line => line.text !== "");
  const codeIndexes = [];

  for (let index = 0; index < lines.length; index += 1) {
    if (cryptoOcrIsCodeLine(lines[index].text)) {
      codeIndexes.push(index);
    }
  }

  const cards = [];
  let ignoredCount = 0;
  const recognizedExcludedLines = new Set();

  for (let position = 0; position < codeIndexes.length; position += 1) {
    const start = codeIndexes[position];
    const end = position + 1 < codeIndexes.length
      ? codeIndexes[position + 1]
      : lines.length;
    const block = lines.slice(start,end);
    const excluded = block.some(line => cryptoOcrIsExcludedLine(line.text));

    if (excluded) {
      ignoredCount += 1;
      for (const line of block) recognizedExcludedLines.add(line.lineNumber);
      continue;
    }

    const code = cryptoOcrNormalizeCode(lines[start].text);
    const nameLine = lines[start + 1];
    const name = nameLine && !cryptoOcrIsNumericSlot(nameLine.text) &&
      !cryptoOcrIsCodeLine(nameLine.text)
        ? nameLine.text
        : null;
    const amountStart = name ? start + 2 : start + 1;
    const blockLines = lines.slice(start,end);
    const valueLabel = cryptoOcrParseLabeledAmount(
      blockLines,/^(?:評価額合計|評価額(?:（円）|\(円\))?)\s*[:：]?/
    );
    const costBasisLabel = cryptoOcrParseLabeledAmount(
      blockLines,/^(?:取得価額累計|取得額累計|取得金額|取得価額|取得額)(?:（円）|\(円\))?\s*[:：]?/
    );
    const pnlLabel = cryptoOcrParseLabeledAmount(
      blockLines,/^(?:評価損益|損益)(?!率)(?:（円・率|（円）|\(円\))?）?\s*[:：]?/
    );
    const labeledAmounts = {
      valueFound:blockLines.some(line => /^(?:評価額|評価額合計)/.test(line.text)),
      value:valueLabel,
      costBasis:costBasisLabel,
      pnl:pnlLabel
    };
    const amountSlots = [];
    const labeledIndexes = new Set();

    for (let index = 0; index < blockLines.length; index += 1) {
      const text = blockLines[index].text;
      if (/^(?:評価額|評価額合計|取得額|取得金額|取得価額|取得価額累計|取得額累計|評価損益|損益)/.test(text)) {
        labeledIndexes.add(index);
        labeledIndexes.add(index + 1);
      }
    }

    for (let index = amountStart; index < end; index += 1) {
      const line = lines[index];
      if (labeledIndexes.has(index - start)) continue;
      if (cryptoOcrIsNumericSlot(line.text) ||
          /USD|USDT|USDC|ドル|\$/.test(line.text)) {
        amountSlots.push(line.text);
      }
    }

    cards.push(cryptoOcrBuildCard(code,name,amountSlots,labeledAmounts));
  }

  for (const line of lines) {
    if (!recognizedExcludedLines.has(line.lineNumber) &&
        cryptoOcrIsExcludedLine(line.text)) {
      ignoredCount += 1;
      recognizedExcludedLines.add(line.lineNumber);
    }
  }

  return {
    success:true,
    status:cards.length > 0 ? "parsed" : "no-holdings",
    cards,
    ignoredCount
  };
}
