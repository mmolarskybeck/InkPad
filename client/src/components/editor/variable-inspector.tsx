import { List, XCircle } from "lucide-react";
import { isListVariableValue, type ListVariableValue } from "@/lib/ink-variable-utils";

interface InkVariable {
  name: string;
  value: any;
  type: 'string' | 'number' | 'boolean' | 'list';
}

interface VariableInspectorProps {
  variables: InkVariable[];
  showHeader?: boolean;
  isStale?: boolean;
  hasErrors?: boolean;
  /** True before the first compile result: an empty list is not yet "No variables declared". */
  pending?: boolean;
}

const MAX_LIST_ITEMS = 3;
const VALUE_CLASS = "min-w-0 truncate font-mono text-[0.8125rem] leading-5";

function formatListItems(items: string[]): string {
  if (items.length <= MAX_LIST_ITEMS) return items.join(', ');
  const visible = items.slice(0, MAX_LIST_ITEMS - 1);
  return `${visible.join(', ')} +${items.length - visible.length}`;
}

function ListValue({ value }: { value: ListVariableValue | any }) {
  if (!isListVariableValue(value)) {
    return <span className={`${VALUE_CLASS} text-text-secondary`}>(empty)</span>;
  }

  const { active, possible } = value;

  if (active.length > 0) {
    return <span className={`${VALUE_CLASS} text-text-primary`} title={active.join(', ')}>{formatListItems(active)}</span>;
  }

  if (possible.length > 0) {
    return (
      <span className={`${VALUE_CLASS} text-text-secondary`} title={possible.join(', ')}>
        ({formatListItems(possible)})
      </span>
    );
  }

  return <span className={`${VALUE_CLASS} text-text-secondary`}>(empty)</span>;
}

function getTypeLabel(type: string): { code: string; label: string } {
  switch (type) {
    case 'number':
      return { code: "NUM", label: "Number" };
    case 'list':
      return { code: "LIST", label: "List" };
    case 'boolean':
      return { code: "BOOL", label: "Boolean" };
    case 'string':
    default:
      return { code: "STR", label: "String" };
  }
}

function formatValue(value: any, type: string): string {
  switch (type) {
    case 'string':
      return `"${value}"`;
    case 'number':
      return value.toString();
    case 'boolean':
      return value ? 'true' : 'false';
    default:
      return JSON.stringify(value);
  }
}

function getValueClass(type: string): string {
  switch (type) {
    case 'number':
      return 'text-syntax-number';
    case 'string':
      return 'text-syntax-string';
    case 'boolean':
      return 'text-syntax-keyword';
    default:
      return 'text-text-primary';
  }
}

export function VariableInspector({ variables, showHeader = true, isStale = false, hasErrors = false, pending = false }: VariableInspectorProps) {
  const showError = isStale && hasErrors;
  const emptyMessage = showError
    ? "Unavailable until errors are fixed"
    : pending
      ? "Checking variables…"
      : isStale
        ? "Waiting for a successful compile"
        : "No variables declared";
  return (
    <div className="flex flex-col h-full">
      {showHeader && (
        <div className="bg-panel-bg px-4 h-11 shrink-0 border-b border-border-color flex items-center gap-2">
          <List className="shrink-0 text-sm text-accent-blue" />
          <span className="text-[0.875rem] font-medium tracking-[0.01em] text-text-emphasis">Variables</span>
          {variables.length > 0 && (
            <span className="text-[0.75rem] tabular-nums text-text-secondary">{variables.length}</span>
          )}
        </div>
      )}

      <div className="flex-1 overflow-auto bg-editor-bg">
        {isStale && variables.length > 0 && (
          <p role="status" className="border-b border-border-color px-4 py-2 text-[0.75rem] text-text-secondary">
            From the last successful compile
          </p>
        )}
        {variables.length === 0 ? (
          <div className="flex h-full min-h-[6rem] items-center justify-center gap-2 p-4 text-center text-[0.875rem] text-text-secondary">
            {showError && <XCircle className="h-4 w-4 shrink-0 text-error" aria-hidden="true" />}
            {emptyMessage}
          </div>
        ) : (
          <dl
            className="grid grid-cols-[minmax(0,max-content)_minmax(0,1fr)] p-2"
            aria-label="Story variables"
          >
            {variables.map((variable) => {
              const typeLabel = getTypeLabel(variable.type);
              return (
              <div
                key={variable.name}
                className="col-span-2 grid grid-cols-subgrid items-center gap-x-4 rounded px-2 py-1.5 transition-colors hover:bg-accent"
              >
                <dt className="flex min-w-0 max-w-[18rem] items-center gap-2.5">
                  <span
                    className="w-10 shrink-0 pt-px font-mono text-[0.6875rem] font-medium leading-5 tracking-wider text-text-secondary"
                    aria-label={typeLabel.label}
                  >
                    {typeLabel.code}
                  </span>
                  <span className="truncate font-mono text-[0.8125rem] leading-5 text-text-emphasis" title={variable.name}>
                    {variable.name}
                  </span>
                </dt>
                <dd className="flex min-w-0">
                  {variable.type === 'list'
                    ? <ListValue value={variable.value} />
                    : (
                      <span className={`${VALUE_CLASS} tabular-nums ${getValueClass(variable.type)}`}>
                        {formatValue(variable.value, variable.type)}
                      </span>
                    )
                  }
                </dd>
              </div>
              );
            })}
          </dl>
        )}
      </div>
    </div>
  );
}
