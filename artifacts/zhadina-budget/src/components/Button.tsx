import type { ButtonHTMLAttributes } from "react";
import { Icon, type IconName } from "@/components/Icon";

type Props = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "danger" | "hud";
  icon?: IconName;
};

// The look of each variant is under "Buttons" in globals.css.
export function Button({ className = "", variant = "primary", icon, children, ...props }: Props) {
  return (
    <button className={`btn ${className}`} data-variant={variant} {...props}>
      {icon && <Icon name={icon} className="size-4" />}
      {children}
    </button>
  );
}
