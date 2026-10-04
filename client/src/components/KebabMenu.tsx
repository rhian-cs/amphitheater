import * as DropdownMenu from "@radix-ui/react-dropdown-menu";

export type MenuItem = {
  /** Stable key the parent's onSelect switches on. */
  key: string;
  label: string;
  /** Renders in the destructive color (irreversible actions). */
  isDanger?: boolean;
};

/**
 * The three-dots overflow menu. Radix dropdown-menu supplies the
 * fiddly parts — outside-click and Escape dismissal, arrow-key
 * navigation, aria-haspopup/menu/item wiring — that we'd otherwise
 * hand-roll and test.
 */
export function KebabMenu({
  ariaLabel,
  isDisabled = false,
  items,
  onSelect,
}: {
  ariaLabel: string;
  isDisabled?: boolean;
  items: readonly MenuItem[];
  onSelect: (key: string) => void;
}) {
  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          aria-label={ariaLabel}
          disabled={isDisabled}
          className="rounded p-1 text-neutral-400 hover:bg-neutral-800 hover:text-neutral-100 disabled:opacity-50"
        >
          <svg
            aria-hidden="true"
            width="16"
            height="16"
            viewBox="0 0 16 16"
            fill="currentColor"
          >
            <circle cx="8" cy="3" r="1.5" />
            <circle cx="8" cy="8" r="1.5" />
            <circle cx="8" cy="13" r="1.5" />
          </svg>
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          className="z-50 min-w-44 rounded-md border border-neutral-800 bg-neutral-900 py-1 shadow-lg"
        >
          {items.map((item) => (
            <DropdownMenu.Item
              key={item.key}
              onSelect={() => onSelect(item.key)}
              className={
                "flex cursor-pointer px-3 py-1.5 text-sm outline-none data-[highlighted]:bg-neutral-800 " +
                (item.isDanger ? "text-red-400" : "text-neutral-100")
              }
            >
              {item.label}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}
