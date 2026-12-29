import type { ReactNode } from 'react';

export interface FormFieldProps {
  /** 受控输入控件。 */
  children: ReactNode;
  /** 字段下方的补充说明；可选。 */
  hint?: ReactNode;
  /** 字段标签文本。 */
  label: string;
}

/**
 * 抽屉表单的字段布局：标签、输入控件与可选说明。
 * @param props 字段标签与控件
 */
export function FormField({ children, hint, label }: FormFieldProps) {
  return (
    <div className="mb-16px flex flex-col gap-6px">
      <div className="text-12px text-secondary">{label}</div>
      {children}
      {hint ? <div className="font-mono text-11px text-tertiary">{hint}</div> : null}
    </div>
  );
}
