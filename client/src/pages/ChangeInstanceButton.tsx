import { useTranslation } from "react-i18next";
import { clearInstance } from "../instance";

/**
 * The desktop shell's escape hatch when the chosen instance is the
 * problem: drop the choice and reload — first-run picker follows.
 * (Instance-scoped tokens die with the choice; namespaced display
 * names survive it.) Browsers never render this — they *are* their
 * instance.
 */
export function ChangeInstanceButton() {
  const { t } = useTranslation();

  return (
    <button
      type="button"
      className="text-primary-strong underline"
      onClick={() => {
        clearInstance();
        window.location.reload();
      }}
    >
      {t("settings.changeInstance")}
    </button>
  );
}
