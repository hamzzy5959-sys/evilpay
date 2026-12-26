import { loadSite, frame } from "./common.js";
import { t } from "./copy.js";
// 없는 주소 화면: 푸터 사업자 문구와 치비 상담 버튼을 붙인다. 이 화면의 탭 제목만 서버가 아니라 여기서 바꾼다(주소를 미리 알 수 없다)
loadSite().then(({ settings }) => { frame(settings); document.title = t("notfound.head"); }).catch(() => {});
