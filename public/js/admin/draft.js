// 저장하지 않은 임시본 (#T-26). 화면이 없어도 시험할 수 있게 DOM을 쓰지 않는다
// 고치기 시작했을 때의 값(base)과 저장 번호(revs, versions)를 함께 들고 있어, 그 사이 다른 사람이 바꾼 글을 말없이 덮어쓰지 않는다
const drafts = {}, same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const dirty = (d) => !!d && JSON.stringify(d.list) !== d.base;
export const anyDirty = () => Object.values(drafts).some(dirty);

// saved: 지금 서버 값, data: 그 값을 받은 응답. 고친 것이 없거나 서버 값이 그대로면 새로 받은 값과 번호로 맞춘다
export function draftOf(key, saved, data) {
  const now = JSON.stringify(saved), d = drafts[key];
  if (!dirty(d) || JSON.stringify(d.list) === now) drafts[key] = { list: JSON.parse(now), base: now, revs: data.revs, versions: data.versions };
  else if (d.base === now) Object.assign(d, { revs: data.revs, versions: data.versions });
  const mine = drafts[key];
  return { list: mine.list, base: JSON.parse(mine.base), revs: mine.revs, versions: mine.versions, late: mine.base !== now, dirty: () => dirty(mine), reset: () => { delete drafts[key]; } };
}
// 여러 글을 한 화면에서 고칠 때, 내가 고친 글만 고른다
export const changedTexts = (list, base) => Object.fromEntries(Object.entries(list).map(([k, v]) => [k, v.trim()]).filter(([k, v]) => v !== base[k].trim()));

// 문구 칸: 고치기 시작할 때의 값(bases)과 지금 서버 값이 다른 칸. 내 글과 이미 같으면 겹친 것이 아니다
export const clashes = (edits, bases, saved) => Object.keys(edits).filter((k) => !same(bases[k] ?? null, saved[k] ?? null) && !same(edits[k], saved[k] ?? null));
