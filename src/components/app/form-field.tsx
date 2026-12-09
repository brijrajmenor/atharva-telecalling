import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { cn } from "@/lib/utils";

/** Label + control + help + error, wired for screen readers via ids on the control. */
export function FormField({
  label,
  htmlFor,
  description,
  error,
  optional,
  children,
  className,
}: {
  label: React.ReactNode;
  htmlFor: string;
  description?: React.ReactNode;
  error?: string;
  optional?: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <Field data-invalid={!!error || undefined} className={cn("gap-1.5", className)}>
      <FieldLabel htmlFor={htmlFor}>
        {label}
        {optional && <span className="font-normal text-muted-foreground">(optional)</span>}
      </FieldLabel>
      {children}
      {description && !error && (
        <FieldDescription id={`${htmlFor}-help`} className="text-xs">
          {description}
        </FieldDescription>
      )}
      {error && (
        <FieldError id={`${htmlFor}-error`} className="text-xs text-destructive-ink">
          {error}
        </FieldError>
      )}
    </Field>
  );
}

/** aria props for a control inside FormField. */
export function fieldAria(id: string, error?: string, hasHelp?: boolean) {
  return {
    id,
    "aria-invalid": error ? true : undefined,
    "aria-describedby": error ? `${id}-error` : hasHelp ? `${id}-help` : undefined,
  } as const;
}
