import { useState } from "react";
import type { ReactNode } from "react";

type Service = "Data" | "Airtime" | "Cable TV" | "Electricity";
function LunoIcon({name}: {name: "data" | "airtime" | "bills" | "grid" | "eye" | "bell" | "plus"}) {
  return <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {name === "data" ? <><rect x="3" y="3" width="18" height="7" rx="2"/><rect x="3" y="14" width="18" height="7" rx="2"/><path d="M7 6.5h.01M7 17.5h.01M12 6.5h5M12 17.5h5"/></> : name === "airtime" ? <path d="M6 3H3v3c0 8 7 15 15 15h3v-4l-5-2-2 2a17 17 0 0 1-7-7l2-2-3-5Z"/> : name === "bills" ? <><path d="M5 2h10l4 4v16H5V2ZM14 2v6h5M8 12h8M8 16h8"/></> : name === "grid" ? <><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></> : name === "eye" ? <><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/></> : name === "bell" ? <><path d="M5 17h14l-2-3V9a5 5 0 0 0-10 0v5l-2 3ZM10 21h4M12 2v2"/></> : <path d="M12 4v16M4 12h16"/>}
  </svg>;
}
export default function LunoCustomerHome(props: {
  businessName: string; customerName: string; logoUrl: string | null;
  balance: string; hidden: boolean; fundingOpen: boolean; busy: boolean;
  moreServicesOpen: boolean; onMoreServicesChange: (open: boolean) => void;
  funding: ReactNode; walletMessage: string | null;
  onToggleBalance: () => void; onToggleFunding: () => void;
  onProfile: () => void; onNotifications: () => void; onHistory: () => void;
  unreadNotifications?: number;
  onService: (service: Service, network?: string) => void;
}) {
  const showServices = props.moreServicesOpen;
  const setShowServices = props.onMoreServicesChange;
  const [failedLogo, setFailedLogo] = useState(false);
  return <div className="ls-home">
    <header className="ls-header"><button type="button" className="ls-brand" onClick={props.onProfile} aria-label="Open profile">
      <span className="ls-brand-mark">{props.logoUrl && !failedLogo ? <img src={props.logoUrl} alt="" onError={() => setFailedLogo(true)}/> : props.businessName.slice(0,1).toUpperCase()}</span>
      <strong>{props.businessName}</strong>
    </button><button type="button" className="ls-bell" aria-label={`Open notifications, ${props.unreadNotifications ?? 0} unread`} onClick={props.onNotifications}><LunoIcon name="bell"/>{(props.unreadNotifications ?? 0) > 0 && <span className="bn-badge">{(props.unreadNotifications ?? 0) > 99 ? "99+" : props.unreadNotifications}</span>}</button></header>
    <p className="ls-welcome">Welcome{props.customerName ? `, ${props.customerName}` : ""}</p>
    <section className="ls-wallet" aria-label="Wallet balance"><div className="ls-wallet-info">
      <button type="button" className="ls-balance-toggle" onClick={props.onToggleBalance} aria-label={props.hidden ? "Show wallet balance" : "Hide wallet balance"} aria-pressed={props.hidden}>Wallet Balance <LunoIcon name="eye"/></button>
      <strong className="ls-balance" aria-live="polite">{props.hidden ? "••••••" : props.balance}</strong>
    </div><button type="button" className="ls-fund" disabled={props.busy} onClick={props.onToggleFunding} aria-expanded={props.fundingOpen}><span><LunoIcon name="plus"/></span>{props.fundingOpen ? "Close Funding" : "Fund Wallet"}</button></section>
    {props.walletMessage && <p className="ls-status">{props.walletMessage}</p>}
    {props.funding}
    <div className="ls-actions">{([
      {label:"Buy Data",icon:"data",run:()=>props.onService("Data")},
      {label:"Airtime Top Up",icon:"airtime",run:()=>props.onService("Airtime")},
      {label:"Pay Bills",icon:"bills",run:()=>props.onService("Electricity")},
      {label:"More Services",icon:"grid",run:()=>setShowServices(!showServices)},
    ] as const).map(item=><button key={item.label} type="button" onClick={item.run} {...(item.icon === "grid" ? {"aria-expanded":showServices} : {})}><LunoIcon name={item.icon}/><span>{item.label}</span></button>)}</div>
    {showServices && <section className="ls-service-panel"><div className="ls-section-heading"><h2>Our Services</h2><button type="button" onClick={()=>setShowServices(false)}>Show less ↑</button></div><div className="ls-services">{(["Data","Airtime","Cable TV","Electricity"] as const).map(name=><button type="button" key={name} onClick={()=>props.onService(name)}><LunoIcon name={name === "Data" ? "data" : name === "Airtime" ? "airtime" : "bills"}/><span>{name}</span></button>)}</div></section>}
    <section className="ls-promo"><div className="ls-promo-copy"><small>FAST. SECURE. AFFORDABLE.</small><h2>Get the Best<br/>Data Deals</h2><p>Stay connected always<br/>with {props.businessName}.</p><button type="button" onClick={()=>props.onService("Data")}>Buy Data Now <span aria-hidden="true">→</span></button></div><div className="ls-sim" aria-hidden="true"><strong>{props.businessName.slice(0,1).toUpperCase()}</strong><span className="ls-chip"><i/></span></div></section>
    <div className="ls-dots" aria-hidden="true"><span/><span/></div>
    <div className="ls-section-heading"><h2>Popular Services</h2><button type="button" onClick={()=>setShowServices(true)}>See All ›</button></div>
    <div className="ls-networks">{["MTN","Airtel","Glo","9mobile"].map(network=><button type="button" key={network} onClick={()=>props.onService("Data",network)}><strong className={`ls-network-logo ls-network-${network.toLowerCase()}`}>{network === "9mobile" ? "9" : network}</strong><span>{network} Data</span></button>)}</div>
    <button type="button" className="ls-history-link" onClick={props.onHistory}>View Transaction History <span aria-hidden="true">→</span></button>
  </div>;
}
