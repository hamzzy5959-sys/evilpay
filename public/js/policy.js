import { $, loadSite, frame } from "./common.js";
import { t } from "./copy.js";
const box = $("#policy");
loadSite().then(({ settings }) => { frame(settings); box.textContent = settings[box.dataset.key] || t("common.empty_2"); })
  .catch(() => { box.textContent = t("common.error_10"); });
