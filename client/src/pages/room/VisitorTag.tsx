import { useTranslation } from "react-i18next";

/**
 * The visitor tag (audit L3): a server-stamped "this name is
 * anonymous". Its absence is the signal — a badge-less name is a
 * name the server resolved from a verified session, so a visitor can
 * never pass as an account. Rendered wherever a peer name shows
 * (roster rows, tile chips); the string mirrors the navbar's
 * self-tag vocabulary.
 */
export function VisitorTag({ className = "" }: { className?: string }) {
  const { t } = useTranslation();

  return (
    <span className={`text-xs font-normal text-neutral-500 ${className}`}>
      {t("room.live.visitorTag")}
    </span>
  );
}
