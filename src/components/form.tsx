"use client";

import { CircleAlert, LoaderCircle } from "lucide-react";
import { useRouter } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
  type ComponentProps,
  type FormEvent,
  type ReactNode,
  type RefObject,
} from "react";
import type { ActionResult } from "@/server/action";
import { useI18n } from "./i18n-provider";
import { useToast } from "./toaster";

export type FormAction = (input: FormData) => Promise<ActionResult>;

interface FormState {
  errors: Record<string, string>;
  pending: boolean;
  /** Counts as an unsaved entry. For buttons that fill in several fields at once. */
  touch: () => void;
}
const FormContext = createContext<FormState>({ errors: {}, pending: false, touch: () => {} });
export const useFormState = () => useContext(FormContext);

const subscribeNever = () => () => {};
/** False in the server's HTML and true once the page can respond, so nothing is submitted too early. */
export const useReady = () =>
  useSyncExternalStore(
    subscribeNever,
    () => true,
    () => false,
  );

function Dialog({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby={titleId}
      className="m-auto w-[min(32rem,calc(100vw-2rem))] rounded-lg bg-white p-5 text-ink shadow-xl"
    >
      <h2 id={titleId} className="text-lg font-bold">
        {title}
      </h2>
      {open && <div className="mt-3">{children}</div>}
    </dialog>
  );
}

/** Asks before unsaved entries are lost, both on in-app links and when the tab closes. */
function useUnsavedGuard(dirtyRef: RefObject<boolean>, active: boolean) {
  const router = useRouter();
  const { t } = useI18n();
  const [target, setTarget] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (dirtyRef.current) event.preventDefault();
    };
    const click = (event: MouseEvent) => {
      if (!dirtyRef.current || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const url = new URL(link.href);
      if (url.origin !== location.origin || (url.pathname === location.pathname && url.search === location.search)) return;
      event.preventDefault();
      event.stopPropagation();
      setTarget(url.pathname + url.search + url.hash);
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("click", click, true);
    };
  }, [active, dirtyRef]);

  return (
    <Dialog open={target !== null} onClose={() => setTarget(null)} title={t("form.leaveTitle")}>
      <p>{t("form.leaveBody")}</p>
      <div className="mt-5 flex flex-wrap gap-3">
        <button type="button" className="btn btn-primary" onClick={() => setTarget(null)}>
          {t("form.stay")}
        </button>
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() => {
            dirtyRef.current = false;
            const next = target;
            setTarget(null);
            if (next) router.push(next);
          }}
        >
          {t("form.leave")}
        </button>
      </div>
    </Dialog>
  );
}

type Failure = Extract<ActionResult, { ok: false }> & { loose: [string, string][] };

/**
 * Finds a file that was saved again or moved after it was chosen. Browsers
 * refuse to send such a file, and Firefox waits for ever without saying so.
 */
async function changedFile(data: FormData): Promise<string | undefined> {
  for (const [name, value] of data) {
    if (!(value instanceof File)) continue;
    // Chrome and Safari no longer read it. Firefox reads the new content but still knows the old size.
    const length = await value.arrayBuffer().then(
      (content) => content.byteLength,
      () => -1,
    );
    if (length !== value.size) return name;
  }
}

export function ActionForm({
  action,
  children,
  className = "space-y-5",
  guard = true,
  resetOnDone = false,
  onDone,
  label,
}: {
  action: FormAction;
  children: ReactNode;
  className?: string;
  /** Warn before leaving with unsaved entries. */
  guard?: boolean;
  resetOnDone?: boolean;
  onDone?: (result: Extract<ActionResult, { ok: true }>) => void;
  label?: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const { t } = useI18n();
  const form = useRef<HTMLFormElement>(null);
  const summary = useRef<HTMLDivElement>(null);
  const dirtyRef = useRef(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [pending, start] = useTransition();
  const leaveDialog = useUnsavedGuard(dirtyRef, guard);
  const errors = failure?.fieldErrors ?? {};
  const touch = useCallback(() => {
    dirtyRef.current = true;
  }, []);

  useEffect(() => {
    if (!failure) return;
    const first = form.current?.querySelector<HTMLElement>('[aria-invalid="true"], [data-invalid]');
    (first ?? summary.current)?.focus();
  }, [failure]);

  const submit = useCallback(
    (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const element = event.currentTarget;
      const submitter = (event.nativeEvent as SubmitEvent).submitter;
      const data = new FormData(element, submitter);
      start(async () => {
        let result: ActionResult;
        const changed = await changedFile(data);
        try {
          result = changed ? { ok: false, fieldErrors: { [changed]: t("errors.fileChanged") } } : await action(data);
        } catch {
          // Entries stay in the form, so pressing the button again is a retry.
          result = { ok: false, formError: t("errors.network") };
        }
        if (!result.ok) {
          // Errors for values without a visible field are listed at the top instead.
          const loose = Object.entries(result.fieldErrors ?? {}).filter(([name]) => {
            const field = element.elements.namedItem(name);
            return !field || (field instanceof HTMLInputElement && field.type === "hidden");
          });
          setFailure({ ...result, loose });
          return;
        }
        setFailure(null);
        dirtyRef.current = false;
        if (result.message) toast(result.message);
        if (resetOnDone) element.reset();
        onDone?.(result);
        if (result.redirectTo) router.push(result.redirectTo);
      });
    },
    [action, onDone, resetOnDone, router, t, toast],
  );

  return (
    <FormContext value={{ errors, pending, touch }}>
      <form
        ref={form}
        method="post"
        noValidate
        aria-label={label}
        aria-busy={pending}
        className={className}
        onSubmit={submit}
        onInput={touch}
      >
        {failure && (
          <div ref={summary} tabIndex={-1} role="alert" className="flex gap-3 rounded-md border border-danger bg-danger-wash p-3 text-danger">
            <CircleAlert aria-hidden className="mt-0.5 size-5 shrink-0" />
            <div>
              <p className="font-semibold">{failure.formError ?? t("errors.checkForm")}</p>
              {failure.loose.length > 0 && (
                <ul className="mt-1 list-disc pl-5">
                  {failure.loose.map(([name, text]) => (
                    <li key={name}>{text}</li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
        {children}
      </form>
      {leaveDialog}
    </FormContext>
  );
}

export function SubmitButton({
  children,
  tone = "primary",
  small = false,
  disabled,
  ...props
}: { tone?: "primary" | "secondary" | "danger"; small?: boolean } & ComponentProps<"button">) {
  const { pending } = useFormState();
  const ready = useReady();
  return (
    <button type="submit" {...props} disabled={!ready || pending || disabled} className={`btn btn-${tone} ${small ? "btn-small" : ""} ${props.className ?? ""}`}>
      {pending && <LoaderCircle aria-hidden className="size-4 animate-spin" />}
      {children}
    </button>
  );
}

interface FieldShellProps {
  name: string;
  label: ReactNode;
  hint?: ReactNode;
  optional?: boolean;
  className?: string;
}

function useField(name: string, hint: ReactNode) {
  const id = useId();
  const error = useFormState().errors[name];
  const describedBy = [hint ? `${id}-hint` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined;
  return { id, error, control: { id, name, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy } as const };
}

function Shell({ id, label, hint, error, optional, className, children }: FieldShellProps & { id: string; error?: string; children: ReactNode }) {
  const { t } = useI18n();
  return (
    <div className={className}>
      <label htmlFor={id} className="mb-1 block font-semibold text-navy">
        {label}
        {optional && <span className="font-normal text-muted"> ({t("form.optional")})</span>}
      </label>
      {hint && (
        <p id={`${id}-hint`} className="mb-1.5 text-sm text-muted">
          {hint}
        </p>
      )}
      {children}
      {error && (
        <p id={`${id}-error`} className="mt-1.5 flex items-start gap-1.5 text-sm font-semibold text-danger">
          <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}
    </div>
  );
}

type InputProps = FieldShellProps & Omit<ComponentProps<"input">, "name" | "id">;

export function TextField({ name, label, hint, optional, className, ...props }: InputProps) {
  const { id, error, control } = useField(name, hint);
  return (
    <Shell {...{ id, name, label, hint, optional, className, error }}>
      <input type="text" className="input" autoComplete="off" aria-required={!optional} {...props} {...control} />
    </Shell>
  );
}

export function TextAreaField({ name, label, hint, optional, className, ...props }: FieldShellProps & Omit<ComponentProps<"textarea">, "name" | "id">) {
  const { id, error, control } = useField(name, hint);
  return (
    <Shell {...{ id, name, label, hint, optional, className, error }}>
      <textarea className="input" rows={4} aria-required={!optional} {...props} {...control} />
    </Shell>
  );
}

export function SelectField({
  name,
  label,
  hint,
  optional,
  className,
  options,
  placeholder,
  ...props
}: FieldShellProps & Omit<ComponentProps<"select">, "name" | "id" | "children"> & { options: { value: string; label: string }[]; placeholder?: string }) {
  const { id, error, control } = useField(name, hint);
  return (
    <Shell {...{ id, name, label, hint, optional, className, error }}>
      <select className="input" aria-required={!optional} {...props} {...control}>
        {placeholder !== undefined && <option value="">{placeholder}</option>}
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </Shell>
  );
}

/** `problem` is an error found in the browser, before anything is sent. */
export function FileField({ name, label, hint, className, accept, problem, onFile }: FieldShellProps & { accept: string; problem?: string | null; onFile?: (file: File | undefined) => void }) {
  const { id, error, control } = useField(name, hint);
  const { errors } = useFormState();
  const input = useRef<HTMLInputElement>(null);
  const before = useRef<FileList | null>(null);
  // What the server said about an earlier file says nothing about the one chosen after it.
  const [answered, setAnswered] = useState<object | null>(null);
  const shown = problem ?? (answered === errors ? undefined : error);

  useEffect(() => {
    const element = input.current!;
    const restore = () => {
      if (before.current) element.files = before.current;
    };
    element.addEventListener("cancel", restore);
    return () => element.removeEventListener("cancel", restore);
  }, []);

  return (
    <Shell {...{ id, name, label, hint, className }} error={shown}>
      <input
        ref={input}
        type="file"
        accept={accept}
        className="input h-auto py-2 file:mr-3 file:rounded file:border-0 file:bg-brand-wash file:px-3 file:py-1.5 file:font-semibold file:text-brand-dark"
        aria-required
        {...control}
        aria-invalid={shown ? true : undefined}
        onClick={(event) => {
          // A browser says nothing when the same file is chosen again, even if it was corrected in the meantime.
          // So the field is emptied first, and filled again if the person closes the dialog without choosing.
          const copy = new DataTransfer();
          for (const file of event.currentTarget.files ?? []) copy.items.add(file);
          before.current = copy.files;
          event.currentTarget.value = "";
        }}
        onChange={(event) => {
          setAnswered(errors);
          onFile?.(event.target.files?.[0]);
        }}
      />
    </Shell>
  );
}

/**
 * The browser decides how these boxes look, and some show today's date or the
 * present time in an empty one. The line below says in words what was chosen,
 * so 3/4 is never a guess and an empty box is never taken for a filled one.
 */
function SpelledField({ type, name, label, hint, optional, className, defaultValue, onChange, ...props }: InputProps & { type: "date" | "time" }) {
  const { id, error, control } = useField(name, hint);
  const { t, dateLong, time } = useI18n();
  const [value, setValue] = useState(String(defaultValue ?? ""));
  const words = () => {
    if (!value) return t(type === "date" ? "form.noDate" : "form.noTime");
    if (type === "time") return time(value);
    return /^\d{4}-\d{2}-\d{2}$/.test(value) ? dateLong(value) : "";
  };
  return (
    <Shell {...{ id, name, label, hint, optional, className, error }}>
      <input
        type={type}
        className="input"
        aria-required={!optional}
        defaultValue={defaultValue}
        onChange={(event) => {
          setValue(event.target.value);
          onChange?.(event);
        }}
        {...props}
        {...control}
      />
      <p className="mt-1 min-h-5 text-sm text-muted" aria-live="polite">
        {words()}
      </p>
    </Shell>
  );
}

export const DateField = (props: InputProps) => <SpelledField {...props} type="date" />;
export const TimeField = (props: InputProps) => <SpelledField {...props} type="time" />;

export function ChoiceField({
  name,
  label,
  hint,
  options,
  defaultValue,
  onChange,
  className,
}: {
  name: string;
  label: ReactNode;
  hint?: ReactNode;
  options: { value: string; label: string; hint?: string }[];
  defaultValue?: string;
  onChange?: (value: string) => void;
  className?: string;
}) {
  const { id, error, control } = useField(name, hint);
  return (
    <fieldset className={className} aria-describedby={control["aria-describedby"]}>
      <legend className="mb-1.5 font-semibold text-navy">{label}</legend>
      {hint && (
        <div id={`${id}-hint`} className="mb-1.5 text-sm text-muted">
          {hint}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label
            key={option.value}
            className="flex min-h-11 cursor-pointer items-center gap-2 rounded-md border border-field bg-white px-3 py-2 has-checked:border-brand has-checked:bg-brand-wash has-checked:font-semibold has-focus-visible:outline-3 has-focus-visible:outline-offset-2 has-focus-visible:outline-[#1d6fe0]"
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              defaultChecked={option.value === defaultValue}
              onChange={() => onChange?.(option.value)}
              data-invalid={error ? "" : undefined}
              className="size-4 shrink-0 accent-brand"
            />
            <span>
              {option.label}
              {option.hint && <span className="block text-sm font-normal text-muted">{option.hint}</span>}
            </span>
          </label>
        ))}
      </div>
      {error && (
        <p id={`${id}-error`} className="mt-1.5 text-sm font-semibold text-danger">
          {error}
        </p>
      )}
    </fieldset>
  );
}

export function CheckField({ name, label, hint, value = "yes", ...props }: { name: string; label: ReactNode; hint?: ReactNode } & Omit<ComponentProps<"input">, "name">) {
  const { id, error, control } = useField(name, hint);
  return (
    <div>
      <label className={`flex cursor-pointer items-start gap-3 pt-2 ${hint ? "min-h-8" : "min-h-11 pb-2"}`}>
        <input type="checkbox" value={value} className="mt-0.5 size-5 shrink-0 accent-brand" {...props} {...control} />
        <span>{label}</span>
      </label>
      {/* Outside the label, so a screen reader says the name first and the hint after it. */}
      {hint && (
        <p id={`${id}-hint`} className="pl-8 text-sm text-muted">
          {hint}
        </p>
      )}
      {error && (
        <p id={`${id}-error`} className="text-sm font-semibold text-danger">
          {error}
        </p>
      )}
    </div>
  );
}

/** A button that runs one action straight away. */
export function ActionButton({
  action,
  fields = {},
  children,
  tone = "secondary",
  small = true,
  label,
  onDone,
}: {
  action: FormAction;
  fields?: Record<string, string>;
  children: ReactNode;
  tone?: "primary" | "secondary" | "danger";
  small?: boolean;
  label?: string;
  onDone?: (result: Extract<ActionResult, { ok: true }>) => void;
}) {
  return (
    <ActionForm action={action} guard={false} className="inline-block space-y-2" onDone={onDone}>
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <SubmitButton tone={tone} small={small} aria-label={label}>
        {children}
      </SubmitButton>
    </ActionForm>
  );
}

/** A button that opens a dialog first, for steps that need a reason or cannot be undone lightly. */
export function DialogButton({
  action,
  fields = {},
  trigger,
  title,
  body,
  confirm,
  tone = "secondary",
  small = true,
  label,
  children,
}: {
  action: FormAction;
  fields?: Record<string, string>;
  trigger: ReactNode;
  /** Full name of the button for screen readers, where several buttons show the same words. */
  label?: string;
  title: string;
  body?: ReactNode;
  confirm: string;
  tone?: "primary" | "secondary" | "danger";
  small?: boolean;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const { t } = useI18n();
  const ready = useReady();
  return (
    <>
      <button type="button" disabled={!ready} aria-label={label} className={`btn btn-${tone} ${small ? "btn-small" : ""}`} onClick={() => setOpen(true)}>
        {trigger}
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} title={title}>
        <ActionForm action={action} guard={false} onDone={() => setOpen(false)}>
          {body && <div className="space-y-2">{body}</div>}
          {Object.entries(fields).map(([name, value]) => (
            <input key={name} type="hidden" name={name} value={value} />
          ))}
          {children}
          <div className="flex flex-wrap gap-3">
            <SubmitButton tone={tone === "secondary" ? "primary" : tone}>{confirm}</SubmitButton>
            <button type="button" className="btn btn-secondary" onClick={() => setOpen(false)}>
              {t("common.cancel")}
            </button>
          </div>
        </ActionForm>
      </Dialog>
    </>
  );
}
