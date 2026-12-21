import {
  useEffect,
  useRef,
  type ReactNode,
  type MouseEventHandler,
} from "react";
import {
  X,
  Heart,
  Dumbbell,
  Plane,
  ShoppingBag,
  Flower2,
  TreePalm,
  Eclipse,
  Monitor,
  Bookmark,
  BookMarked,
  Origami,
  Shapes,
  Save,
  MoonStar,
  Newspaper,
  Gem,
  Flower,
  Feather,
  BriefcaseBusiness,
  Users,
  Moon,
  BookOpen,
  Tag,
  type LucideIcon,
} from "lucide-react";
import type { Category } from "../lib/planner";

const categoryIcons: Record<Category, LucideIcon> = {
  Health: Dumbbell,
  Travel: Plane,
  Errands: ShoppingBag,
  Personal: Heart,
  Content: Feather,
  Work: BriefcaseBusiness,
  Social: Users,
  Routine: Moon,
  Learning: BookOpen,
};
export function catIcon(category: Category) {
  return Object.hasOwn(categoryIcons, category) ? categoryIcons[category] : Tag;
}
export function SectionLoading() {
  return (
    <p className="section-loading" role="status">
      Loading…
    </p>
  );
}
export function IconBtn({
  icon: Icon,
  label,
  onClick,
  active = false,
  disabled = false,
}: {
  icon: LucideIcon;
  label: string;
  onClick: MouseEventHandler<HTMLButtonElement>;
  active?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      title={label}
      aria-label={label}
      disabled={disabled}
      className={"ib" + (active ? " active" : "")}
      onClick={onClick}
    >
      <Icon size={17} />
    </button>
  );
}
export function Modal({
  title,
  close,
  children,
  wide = false,
  variant,
}: {
  title: string;
  close: () => void;
  children: ReactNode;
  wide?: boolean;
  variant?: "panel" | "quick";
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const el = ref.current!;
    el.showModal();
    el.querySelector<HTMLInputElement>(".ei-title input, .qt input")?.focus();
    return () => el.close();
  }, []);
  return (
    <dialog
      className={"modal" + (wide ? " gallery-modal" : "")}
      data-editor={variant}
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close();
      }}
    >
      <div className="dialog-body">
        <div className="modal-title">
          <h2>{title}</h2>
          <IconBtn icon={X} label="Close" onClick={close} />
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Mark({ theme }: { theme: string }) {
  const Icon: LucideIcon | undefined = (
    {
      romance: Heart,
      zen: Flower2,
      coast: TreePalm,
      linear: Eclipse,
      mac: Monitor,
      library: BookMarked,
      clean: Bookmark,
      retro: Save,
      city: MoonStar,
      luxe: Gem,
      swiss: Shapes,
      diary: Flower,
      pop: Origami,
      press: Newspaper,
    } as Record<string, LucideIcon>
  )[theme];
  if (Icon) return <Icon size={31} fill="var(--accent)" strokeWidth={1.6} />;

  return (
    <svg
      viewBox="0 0 46 46"
      width="40"
      height="40"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeWidth="2"
      aria-hidden="true"
    >
      <path d="M23 2v5m11-2-3 5m10 2-5 3m8 8h-5m2 10-5-2m-2 10-3-5m-8 8v-5m-11 2 3-5M5 34l5-3m-8-8h5M5 12l5 3m2-10 3 5" />
      <circle cx="23" cy="23" r="12.4" fill="var(--accent)" />
      <path d="M19 21v1m8-1v1m-8 4q4 5 8 0" strokeWidth="1.9" />
    </svg>
  );
}
