import styles from "./nameplate.module.css";

export default function Nameplate({ text, local }: { text: string; local: boolean }) {
  return <div data-local={local} className={styles.nameplate}>{text}</div>;
}
