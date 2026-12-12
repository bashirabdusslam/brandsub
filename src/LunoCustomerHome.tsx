import { useState } from "react";
import type { ReactNode } from "react";

type Service = "Data" | "Airtime" | "Cable TV" | "Electricity";
type IconName = "data" | "airtime" | "cable" | "electricity" | "eye" | "eyeOff" | "bell" | "plus" | "history" | "arrow";

function LunoIcon({ name }: { name: IconName }) {
  const shapes: Record<IconName, ReactNode> = {
    data: <><path d="M5 18a10 10 0 0 1 14 0"/><path d="M8 15a6 6 0 0 1 8 0"/><path d="M2 11a15 15 0 0 1 20 0"/><circle cx="12" cy="19" r="1" fill="currentColor"/></>,
    airtime: <path d="M6 3H3v3c0 8 7 15 15 15h3v-4l-5-2-2 2a17 17 0 0 1-7-7l2-2-3-5Z"/>,
    cable: <><rect x="2" y="5" width="20" height="13" rx="2"/><path d="M8 22h8M12 18v4M8 2l4 3 4-3"/></>,
    electricity: <path d="m13 2-8 12h6l-1 8 9-13h-6l1-7Z"/>,
    eye: <><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></>,
    eyeOff: <><path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3 3.9M6.1 6.1A17 17 0 0 0 2 12s3.5 7 10 7a9.6 9.6 0 0 0 4-.9"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></>,
    bell: <path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5l-2 3ZM10 21h4"/>,
    plus: <path d="M12 5v14M5 12h14"/>,
    history: <><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5M12 7v5l3 2"/></>,
    arrow: <path d="M5 12h14m-5-5 5 5-5 5"/>,
  };
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{shapes[name]}</svg>;
}

const tiles: { name: Service; icon: IconName }[] = [
  { name: "Data", icon: "data" },
  { name: "Airtime", icon: "airtime" },
  { name: "Cable TV", icon: "cable" },
  { name: "Electricity", icon: "electricity" },
];
const networks = ["MTN", "Airtel", "Glo", "9mobile"];

/** "LunoSub" layout: black-and-white home with a white wallet card; provider colours are accents only. */
export default function LunoCustomerHome(props: {
  businessName: string; customerName: string; logoUrl: string | null;
  greeting: string;
  balance: string; hidden: boolean; fundingOpen: boolean; busy: boolean;
  funding: ReactNode; walletMessage: string | null;
  serviceReady: (service: Service) => boolean | null;
  recent: ReactNode;
  onToggleBalance: () => void; onToggleFunding: () => void;
  onProfile: () => void; onNotifications: () => void; onHistory: () => void;
  unreadNotifications?: number;
  onService: (service: Service, network?: string) => void;
}) {
  const [failedLogo, setFailedLogo] = useState(false);
  const unread = props.unreadNotifications ?? 0;
  const firstName = props.customerName.trim().split(/\s+/)[0] ?? "";
  const initial = props.businessName.trim().slice(0, 1).toUpperCase() || "B";
  return <div className="ls-home">
    <header className="ls-header">
      <button type="button" className="ls-brand" onClick={props.onProfile} aria-label="Open profile">
        <span className={`ls-logo${props.logoUrl && !failedLogo ? " has-image" : ""}`}>{props.logoUrl && !failedLogo ? <img src={props.logoUrl} alt="" onError={() => setFailedLogo(true)}/> : initial}</span>
        <span className="ls-hello"><small>{props.greeting}{firstName ? `, ${firstName}` : ""}</small><strong>{props.businessName}</strong></span>
      </button>
      <button type="button" className="ls-icon-button" aria-label={`Open notifications, ${unread} unread`} onClick={props.onNotifications}>
        <LunoIcon name="bell"/>{unread > 0 && <span className="bn-badge">{unread > 99 ? "99+" : unread}</span>}
      </button>
    </header>

    <section className="ls-wallet" aria-label="Wallet balance">
      <div className="ls-wallet-top">
        <span className="ls-wallet-label"><i aria-hidden="true"/>Wallet balance</span>
        <button type="button" onClick={props.onToggleBalance} aria-pressed={props.hidden} aria-label={props.hidden ? "Show wallet balance" : "Hide wallet balance"}><LunoIcon name={props.hidden ? "eyeOff" : "eye"}/></button>
      </div>
      <strong className="ls-balance" aria-live="polite">{props.hidden ? "₦ ••••••" : props.balance}</strong>
      <div className="ls-wallet-actions">
        <button type="button" className="ls-fund" disabled={props.busy} onClick={props.onToggleFunding} aria-expanded={props.fundingOpen}><LunoIcon name="plus"/>{props.fundingOpen ? "Close" : "Add money"}</button>
        <button type="button" className="ls-ghost" onClick={props.onHistory}><LunoIcon name="history"/>History</button>
      </div>
    </section>
    {props.walletMessage && <p className="ls-status">{props.walletMessage}</p>}
    {props.funding}

    <section aria-label="Services">
      <div className="ls-grid">{tiles.map(tile => {
        const ready = props.serviceReady(tile.name);
        return <button type="button" key={tile.name} className={`ls-tile ls-tile-${tile.icon}`} onClick={() => props.onService(tile.name)}>
          <span className="ls-tile-icon"><LunoIcon name={tile.icon}/></span>
          <span className="ls-tile-label">{tile.name}</span>
          {ready === false && <span className="ls-soon">Soon</span>}
        </button>;
      })}</div>
    </section>

    <section className="ls-promo">
      <div className="ls-promo-copy">
        <small>Fast. Secure. Affordable.</small>
        <h2>Get the best data deals</h2>
        <p>Stay connected with {props.businessName}.</p>
        <button type="button" onClick={() => props.onService("Data")}>Buy data <LunoIcon name="arrow"/></button>
      </div>
      <div className="ls-sim" aria-hidden="true"><strong>{initial}</strong><span className="ls-chip"><i/></span></div>
    </section>

    <section aria-label="Buy data by network">
      <h2 className="ls-title">Buy data by network</h2>
      <div className="ls-networks">{networks.map(network => <button type="button" key={network} onClick={() => props.onService("Data", network)}>
        <span className={`ls-net ls-net-${network.toLowerCase()}`} aria-hidden="true">{network === "9mobile" ? "9m" : network.slice(0, 1)}</span>{network}
      </button>)}</div>
    </section>

    <section aria-label="Recent activity">
      <div className="ls-title-row"><h2 className="ls-title">Recent activity</h2><button type="button" onClick={props.onHistory}>See all</button></div>
      <div className="ls-recent">{props.recent}</div>
    </section>
  </div>;
}
