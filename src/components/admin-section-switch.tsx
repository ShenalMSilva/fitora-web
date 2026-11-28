import styles from "./fulfillment-panel.module.css";

export function AdminSectionSwitch<T extends string>({ label, value, options, change }: {
  label: string; value: T; options: ReadonlyArray<readonly [T, string]>; change: (value: T) => void;
}) {
  return <nav aria-label={label} className={styles.sectionSwitch}>
    {options.map(([key, name]) => <button key={key} type="button" aria-pressed={key === value}
      onClick={() => change(key)}>{name}</button>)}
  </nav>;
}
