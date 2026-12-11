import TerminalPage from "./terminal";

// /check/ остаётся рабочим адресом терминала: главная (/) рендерит тот же
// компонент, поэтому обе страницы ведут себя идентично.
export default function Page() {
  return <TerminalPage />;
}
