import { createElement, useId, type InputHTMLAttributes, type PropsWithChildren, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";
import "./ui.css";

type InputState = "default" | "error" | "success" | "warning";

interface SharedProps {
  fullWidth?: boolean;
  className?: string;
  state?: InputState;
  error?: string;
  helper?: string;
}

type InputProps =
  | (SharedProps & PropsWithChildren & InputHTMLAttributes<HTMLInputElement> & { as?: "input" })
  | (SharedProps & PropsWithChildren & TextareaHTMLAttributes<HTMLTextAreaElement> & { as: "textarea" })
  | (SharedProps & PropsWithChildren & SelectHTMLAttributes<HTMLSelectElement> & { as: "select" });

function buildClassName(className?: string, fullWidth?: boolean, state?: InputState) {
  return [
    "rb-input",
    state && state !== "default" ? `rb-input--${state}` : null,
    fullWidth ? "w-full" : null,
    className
  ].filter(Boolean).join(" ");
}

export function Input({
  as = "input",
  fullWidth = true,
  className,
  children,
  state = "default",
  error,
  helper,
  "aria-invalid": ariaInvalid,
  "aria-describedby": ariaDescribedBy,
  ...rest
}: InputProps) {
  const tag = as;
  const generatedId = useId();
  const errorId = `${generatedId}-error`;
  const helperId = `${generatedId}-helper`;
  const isError = state === "error" || !!error;
  const effectiveState: InputState = isError ? "error" : state;
  const describedBy = [ariaDescribedBy, error ? errorId : helper ? helperId : undefined]
    .filter(Boolean)
    .join(" ") || undefined;

  return (
    <div>
      {createElement(
        tag,
        {
          className: buildClassName(className, fullWidth, effectiveState),
          "aria-invalid": isError || ariaInvalid,
          "aria-describedby": describedBy,
          ...rest,
        },
        children,
      )}
      {error && (
        <p id={errorId} className="rb-input__error" role="alert">
          {error}
        </p>
      )}
      {helper && !error && (
        <p id={helperId} className="rb-input__helper">
          {helper}
        </p>
      )}
    </div>
  );
}
