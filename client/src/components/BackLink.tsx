import { Link, useLocation, useNavigate } from "react-router";
import { ArrowLeft } from "lucide-react";

/**
 * The app's one back affordance: with app history behind the
 * current entry it goes history-back (consuming the stack); a deep
 * link (first history entry, key "default") falls through to the
 * Link's own push toward the fixed parent. Pages must not roll
 * their own back links — a pushed "back" grows the history stack
 * and ping-pongs against every history-back (the settings↔about
 * bug).
 */
export function BackLink({ to, label }: { to: string; label: string }) {
  const location = useLocation();
  const navigate = useNavigate();

  const hasAppHistory = location.key !== "default";

  return (
    <Link
      to={to}
      onClick={(e) => {
        if (!hasAppHistory) return;
        e.preventDefault();
        navigate(-1);
      }}
      className="inline-flex items-center gap-1.5 text-sm text-neutral-400 transition hover:text-neutral-200"
    >
      <ArrowLeft className="size-4" aria-hidden />
      {label}
    </Link>
  );
}
