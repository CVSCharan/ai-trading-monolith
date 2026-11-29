import * as React from 'react';
import * as SelectPrimitive from '@radix-ui/react-select';
import { Check, ChevronDown } from 'lucide-react';
import { cn } from '../../lib/utils';

const EMPTY_SENTINEL = '__EMPTY__';

interface ParsedOption {
  value: string;
  label: React.ReactNode;
  disabled?: boolean;
}

function extractOptions(children: React.ReactNode): ParsedOption[] {
  const result: ParsedOption[] = [];
  React.Children.forEach(children, (child) => {
    if (!React.isValidElement(child)) return;
    if (child.type === 'option') {
      const props = child.props as React.OptionHTMLAttributes<HTMLOptionElement>;
      const rawValue = props.value !== undefined ? String(props.value) : String(props.children ?? '');
      result.push({
        value: rawValue === '' ? EMPTY_SENTINEL : rawValue,
        label: props.children,
        disabled: props.disabled,
      });
    } else if (child.type === React.Fragment || child.type === 'optgroup') {
      const props = child.props as { children?: React.ReactNode };
      result.push(...extractOptions(props.children));
    }
  });
  return result;
}

export interface SelectProps {
  value?: string | number;
  defaultValue?: string | number;
  onChange?: (event: React.ChangeEvent<HTMLSelectElement>) => void;
  onValueChange?: (value: string) => void;
  disabled?: boolean;
  className?: string;
  id?: string;
  name?: string;
  'aria-label'?: string;
  placeholder?: string;
  children?: React.ReactNode;
}

/**
 * Shadcn / Radix Select — backwards-compatible with `<option>` children and `onChange`.
 */
export const Select = React.forwardRef<HTMLButtonElement, SelectProps>(
  (
    {
      value,
      defaultValue,
      onChange,
      onValueChange,
      disabled,
      className,
      id,
      'aria-label': ariaLabel,
      placeholder = 'Select…',
      children,
    },
    ref
  ) => {
    const options = React.useMemo(() => extractOptions(children), [children]);

    const encode = (v: string | number | undefined) => {
      if (v === undefined) return undefined;
      const s = String(v);
      return s === '' ? EMPTY_SENTINEL : s;
    };

    const handleValueChange = (next: string) => {
      const decoded = next === EMPTY_SENTINEL ? '' : next;
      onValueChange?.(decoded);
      if (onChange) {
        onChange({
          target: { value: decoded },
          currentTarget: { value: decoded },
        } as React.ChangeEvent<HTMLSelectElement>);
      }
    };

    return (
      <SelectPrimitive.Root
        value={encode(value)}
        defaultValue={encode(defaultValue)}
        onValueChange={handleValueChange}
        disabled={disabled}
      >
        <SelectPrimitive.Trigger
          ref={ref}
          id={id}
          aria-label={ariaLabel}
          className={cn(
            'inline-flex h-9 w-full items-center justify-between gap-2 rounded-lg border border-slate-700/85 bg-slate-950/90 px-3 py-1.5 text-left text-xs sm:text-sm text-slate-100 shadow-sm transition-colors hover:border-slate-600 focus:border-sky-500 focus:outline-none focus:ring-2 focus:ring-sky-500/20 disabled:cursor-not-allowed disabled:opacity-50 [&>span]:truncate',
            className
          )}
        >
          <SelectPrimitive.Value placeholder={placeholder} />
          <SelectPrimitive.Icon asChild>
            <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-400" />
          </SelectPrimitive.Icon>
        </SelectPrimitive.Trigger>

        <SelectPrimitive.Portal>
          <SelectPrimitive.Content
            position="popper"
            sideOffset={5}
            className="z-50 max-h-72 min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-xl border border-slate-800 bg-slate-900/95 text-slate-100 shadow-2xl backdrop-blur-xl data-[state=open]:animate-in data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=open]:fade-in-0 data-[state=closed]:zoom-out-95 data-[state=open]:zoom-in-95"
          >
            <SelectPrimitive.Viewport className="p-1 thin-scrollbar overflow-y-auto max-h-72">
              {options.map((opt) => (
                <SelectPrimitive.Item
                  key={opt.value}
                  value={opt.value}
                  disabled={opt.disabled}
                  className="relative flex w-full cursor-pointer select-none items-center justify-between gap-2 rounded-lg py-1.5 pl-2.5 pr-8 text-xs text-slate-200 outline-none transition-colors hover:bg-slate-800/90 focus:bg-slate-800/90 focus:text-white data-[state=checked]:bg-sky-500/10 data-[state=checked]:font-medium data-[state=checked]:text-sky-300 data-[disabled]:pointer-events-none data-[disabled]:opacity-50"
                >
                  <SelectPrimitive.ItemText>{opt.label}</SelectPrimitive.ItemText>
                  <SelectPrimitive.ItemIndicator className="absolute right-2 flex h-3.5 w-3.5 items-center justify-center">
                    <Check className="h-3.5 w-3.5 text-sky-400" />
                  </SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.Viewport>
          </SelectPrimitive.Content>
        </SelectPrimitive.Portal>
      </SelectPrimitive.Root>
    );
  }
);
Select.displayName = 'Select';

/**
 * Compound Custom Select for Rich Popover-based Dropdowns
 */
interface CustomSelectContextValue {
  value: string;
  onValueChange: (val: string) => void;
  open: boolean;
  setOpen: (open: boolean) => void;
}

const CustomSelectContext = React.createContext<CustomSelectContextValue | null>(null);

export function CustomSelect({
  value,
  onValueChange,
  children,
}: {
  value: string;
  onValueChange: (val: string) => void;
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  const containerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    if (open) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [open]);

  return (
    <CustomSelectContext.Provider value={{ value, onValueChange, open, setOpen }}>
      <div ref={containerRef} className="relative w-full">
        {children}
      </div>
    </CustomSelectContext.Provider>
  );
}

export function SelectTrigger({
  className,
  children,
  disabled,
}: {
  className?: string;
  children: React.ReactNode;
  disabled?: boolean;
}) {
  const ctx = React.useContext(CustomSelectContext);
  if (!ctx) throw new Error('SelectTrigger must be within CustomSelect');

  return (
    <button
      type="button"
      role="combobox"
      aria-expanded={ctx.open}
      disabled={disabled}
      onClick={() => ctx.setOpen(!ctx.open)}
      className={cn(
        'flex h-9 w-full items-center justify-between rounded-lg border border-slate-700/90 bg-slate-950/90 px-3 py-1.5 text-sm text-white transition-colors focus:border-sky-500 focus:outline-none focus:ring-1 focus:ring-sky-500/40 disabled:cursor-not-allowed disabled:opacity-50',
        className
      )}
    >
      <span className="truncate">{children}</span>
      <ChevronDown className="h-4 w-4 shrink-0 text-slate-400 opacity-60" />
    </button>
  );
}

export function SelectContent({
  className,
  children,
}: {
  className?: string;
  children: React.ReactNode;
}) {
  const ctx = React.useContext(CustomSelectContext);
  if (!ctx || !ctx.open) return null;

  return (
    <div
      className={cn(
        'absolute z-50 mt-1 max-h-60 w-full overflow-auto rounded-xl border border-slate-800 bg-slate-900/95 p-1 text-slate-200 shadow-2xl backdrop-blur-xl animate-in fade-in-80 zoom-in-95 duration-100',
        className
      )}
    >
      {children}
    </div>
  );
}

export function SelectItem({
  value,
  children,
  className,
}: {
  value: string;
  children: React.ReactNode;
  className?: string;
}) {
  const ctx = React.useContext(CustomSelectContext);
  if (!ctx) throw new Error('SelectItem must be within CustomSelect');
  const isSelected = ctx.value === value;

  return (
    <div
      role="option"
      aria-selected={isSelected}
      onClick={() => {
        ctx.onValueChange(value);
        ctx.setOpen(false);
      }}
      className={cn(
        'flex w-full cursor-pointer items-center justify-between rounded-lg px-2.5 py-1.5 text-xs text-slate-200 hover:bg-slate-800 hover:text-white transition-colors',
        isSelected && 'bg-sky-500/10 font-medium text-sky-400',
        className
      )}
    >
      <span>{children}</span>
      {isSelected && <Check className="h-3.5 w-3.5 text-sky-400" />}
    </div>
  );
}

export function SelectLabel({ className, children }: { className?: string; children: React.ReactNode }) {
  return <div className={cn('px-2.5 py-1 text-xs font-semibold text-slate-400', className)}>{children}</div>;
}

export function SelectSeparator({ className }: { className?: string }) {
  return <div className={cn('-mx-1 my-1 h-px bg-slate-800', className)} />;
}

export function SelectValue({
  placeholder,
  className,
}: {
  placeholder?: string;
  className?: string;
}) {
  const ctx = React.useContext(CustomSelectContext);
  const text = ctx?.value || placeholder;
  return (
    <span className={cn('truncate', !ctx?.value && 'text-slate-400', className)}>
      {text}
    </span>
  );
}
