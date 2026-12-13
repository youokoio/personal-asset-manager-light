"use strict";

function cryptoOcrExtractCodeFromHoldingName(value) {
  const name = cryptoOcrNormalizeLine(value);
  const match = name.match(/^([A-Za-z0-9]{2,12})(?:（.*）|\(.*\))?$/);
  return match ? cryptoOcrNormalizeCode(match[1]) : null;
}

function cryptoOcrNormalizeName(value) {
  return cryptoOcrNormalizeLine(value)
    .normalize("NFKC")
    .toLocaleLowerCase("ja")
    .replace(/[\s\u3000]/g,"")
    .replace(/[・･.,，．:：/／\\()（）［］\[\]{}「」『』【】_-]/g,"")
    .trim();
}

function cryptoOcrNameDistance(first,second) {
  const rows = first.length + 1;
  const columns = second.length + 1;
  const matrix = Array.from(
    {length:rows},
    () => Array(columns).fill(0)
  );

  for (let row = 0; row < rows; row += 1) {
    matrix[row][0] = row;
  }
  for (let column = 0; column < columns; column += 1) {
    matrix[0][column] = column;
  }

  for (let row = 1; row < rows; row += 1) {
    for (let column = 1; column < columns; column += 1) {
      const cost = first[row - 1] === second[column - 1] ? 0 : 1;
      matrix[row][column] = Math.min(
        matrix[row - 1][column] + 1,
        matrix[row][column - 1] + 1,
        matrix[row - 1][column - 1] + cost
      );
    }
  }

  return matrix[first.length][second.length];
}

function cryptoOcrFindNameCandidates(data,accountId,card,targetDate) {
  const normalizedName = cryptoOcrNormalizeName(
    card.name || card.productName || ""
  );
  if (normalizedName.length < 2) return [];

  const prior = data.holdings.filter(item =>
    item.accountId === accountId &&
    item.asOfDate < targetDate
  );
  if (prior.length === 0) return [];

  const latestDate = prior.reduce((latest,item) =>
    !latest || item.asOfDate > latest ? item.asOfDate : latest,
    null
  );

  const candidates = prior.filter(item =>
    item.asOfDate === latestDate
  );
  const found = new Map();

  for (const item of candidates) {
    const candidateName = cryptoOcrNormalizeName(item.name || "");
    if (!candidateName || candidateName === normalizedName) continue;

    const distance = cryptoOcrNameDistance(
      normalizedName,
      candidateName
    );

    if (distance <= 2) {
      found.set(candidateName,{
        id:item.id,
        name:item.name,
        asOfDate:item.asOfDate
      });
    }
  }

  return Array.from(found.values());
}

function compareCryptoOcrHoldings(data,accountId,cards,targetDate) {
  if (!data || !Array.isArray(data.accounts) ||
      !Array.isArray(data.holdings) || !Array.isArray(cards)) {
    throw new Error("暗号資産OCRの比較データが正しくありません。");
  }

  if (typeof accountId !== "string" || !accountId ||
      typeof targetDate !== "string" ||
      !/^\d{4}-\d{2}-\d{2}$/.test(targetDate)) {
    throw new Error("比較対象の口座または対象日が正しくありません。");
  }

  const account = data.accounts.find(item =>
    item.id === accountId &&
    (item.category === "crypto" ||
     item.category === "cryptocurrency")
  );

  if (!account) {
    throw new Error("比較対象の暗号資産口座がありません。");
  }

  const comparedCards = cards.map(card => {
    const code = cryptoOcrNormalizeCode(card.code || "");
    const previous = code
      ? data.holdings
          .filter(item =>
            item.accountId === accountId &&
            item.asOfDate < targetDate &&
            cryptoOcrExtractCodeFromHoldingName(item.name) === code
          )
          .sort((a,b) =>
            b.asOfDate.localeCompare(a.asOfDate) ||
            String(b.recordedAt || "").localeCompare(
              String(a.recordedAt || "")
            )
          )[0] || null
      : null;

    const nameCandidates = previous
      ? []
      : cryptoOcrFindNameCandidates(
          data,accountId,card,targetDate
        );

    const identityStatus = previous
      ? "confirmed"
      : nameCandidates.length > 0
        ? "candidate"
        : "new";

    const duplicate = data.holdings.some(item =>
      item.accountId === accountId &&
      item.asOfDate === targetDate &&
      cryptoOcrExtractCodeFromHoldingName(item.name) === code &&
      code !== ""
    );

    return {
      ...card,
      code,
      identityStatus,
      previousHolding:previous,
      nameCandidates,
      duplicate
    };
  });

  return {
    accountId,
    accountName:account.name,
    targetDate,
    cards:comparedCards
  };
}
