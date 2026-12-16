// 로컬·운영 모두 같은 시드를 순서대로 읽고 이미 적용한 부분의 원문과 체크섬을 보존한다.
function haengsinSeedParts(sql, kind) {
  const marker = `-- production-haengsin-${kind}-v2`;
  const at = sql.indexOf(marker);
  if (at < 1 || sql[at - 1] !== '\n' || at !== sql.lastIndexOf(marker))
    throw new Error('행신 시드의 v2 경계를 확인하세요.');
  return [sql.slice(0, at), sql.slice(at)];
}

module.exports = { haengsinSeedParts };
