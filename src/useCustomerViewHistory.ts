import { useEffect, useLayoutEffect, useRef } from "react";

type ScrollPoint = {x: number; y: number; containers: {selector: string; top: number; left: number}[]};
type Frame<T> = {id: string; route: string; value: T; scroll: ScrollPoint; layer?: {close: () => void; blocked: () => boolean; active: boolean}};
type Meta = {session: string; frame: string};
const stateKey = "__brandsubCustomerNavigationV2";
let active: ViewHistory<unknown> | null = null;
function id() { return crypto.randomUUID(); }
function readScroll(): ScrollPoint {
  const selectors = [".cd-content", ".cd-shell", ".cd-sheet-body"];
  return {x: window.scrollX, y: window.scrollY, containers: selectors.map(selector => {
    const element = document.querySelector<HTMLElement>(selector);
    return {selector, top: element?.scrollTop ?? 0, left: element?.scrollLeft ?? 0};
  })};
}
function restoreScroll(point: ScrollPoint) {
  const apply = () => {
    window.scrollTo(point.x, point.y);
    for (const item of point.containers) {
      const element = document.querySelector<HTMLElement>(item.selector);
      if (element) { element.scrollTop = item.top; element.scrollLeft = item.left; }
    }
  };
  requestAnimationFrame(() => { apply(); requestAnimationFrame(apply); });
}

// History contains only opaque identifiers. Form drafts remain in memory;
// passwords, transaction PINs, OTPs and auth tokens are never recorded here.
class ViewHistory<T> {
  private session = id();
  private frames: Frame<T>[] = [];
  private index = 0;
  private started = false;
  private pending = false;
  private restoring = false;
  private restoreTarget: string | null = null;
  private restoreTimer: number | undefined;
  private oldScrollRestoration: ScrollRestoration = "auto";
  private callbacks: {restore: (value: T) => void; blocked: () => boolean};
  constructor(callbacks: {restore: (value: T) => void; blocked: () => boolean}) {
    this.callbacks = callbacks;
  }
  private meta(frame: Frame<T>): Meta { return {session:this.session, frame:frame.id}; }
  private state(frame: Frame<T>) { return {...(window.history.state ?? {}), [stateKey]:this.meta(frame)}; }
  private current() { return this.frames[this.index]; }
  private capture = () => {
    if (this.started && !this.restoring && !this.callbacks.blocked() && this.current()) this.current().scroll = readScroll();
  };
  private pop = (event: PopStateEvent) => {
    const meta = event.state?.[stateKey] as Meta | undefined;
    if (!meta || meta.session !== this.session) return; // Normal browser exit from the root remains available.
    const target = this.frames.findIndex(frame => frame.id === meta.frame);
    if (target < 0) return;
    if (this.restoreTarget === meta.frame) {
      this.restoreTarget = null; this.pending = false;
      return;
    }
    const blockers = this.frames.slice(Math.min(target,this.index),this.index+1);
    if (this.callbacks.blocked() || blockers.some(frame=>frame.layer?.active && frame.layer.blocked())) {
      const delta = this.index - target;
      if (delta) { this.restoreTarget = this.current().id; window.history.go(delta); }
      else this.pending = false;
      return;
    }
    this.pending = false;
    this.restoring = true;
    window.clearTimeout(this.restoreTimer);
    for (let n=this.index;n>target;n--) {
      const layer=this.frames[n].layer;
      if (layer?.active) { layer.active=false; layer.close(); }
    }
    this.index = target;
    let frame = this.current();
    // Forward cannot resurrect a closed modal's local security-sensitive form.
    if (frame.layer && !frame.layer.active) {
      while (this.index>0 && this.current().layer) this.index--;
      frame=this.current();
      window.history.replaceState(this.state(frame), "");
    }
    this.callbacks.restore(frame.value);
    restoreScroll(frame.scroll);
    this.restoreTimer = window.setTimeout(()=>{this.restoring=false;},100);
  };
  private nativeBack = (event: Event) => {
    if (this.back()) { event.preventDefault(); event.stopImmediatePropagation(); }
  };
  start(route: string, value: T, root?: {route: string; snapshot: T}) {
    if (this.started) return;
    this.started = true;
    if (!this.frames.length) {
      if(root && root.route !== route) {
        this.frames.push({id:id(),route:root.route,value:root.snapshot,scroll:{x:0,y:0,containers:[]}});
        window.history.replaceState(this.state(this.current()), "");
        this.frames.push({id:id(),route,value,scroll:readScroll()}); this.index=1;
        window.history.pushState(this.state(this.current()), "");
      } else this.frames.push({id:id(),route,value,scroll:readScroll()});
    }
    window.history.replaceState(this.state(this.current()), "");
    this.oldScrollRestoration = window.history.scrollRestoration;
    window.history.scrollRestoration = "manual";
    window.addEventListener("popstate",this.pop);
    window.addEventListener("brandsub:customer-back",this.nativeBack,true);
    window.addEventListener("scroll",this.capture,true);
    document.addEventListener("click",this.capture,true);
    active = this as ViewHistory<unknown>;
  }
  stop() {
    this.started=false;
    window.clearTimeout(this.restoreTimer);
    window.removeEventListener("popstate",this.pop);
    window.removeEventListener("brandsub:customer-back",this.nativeBack,true);
    window.removeEventListener("scroll",this.capture,true);
    document.removeEventListener("click",this.capture,true);
    window.history.scrollRestoration=this.oldScrollRestoration;
    if(active === (this as ViewHistory<unknown>)) active=null;
  }
  sync(route: string, value: T) {
    if (!this.started || this.restoring) return;
    const current=this.current();
    if (current.layer) return;
    if (current.route === route) { current.value=value; return; }
    // Explicit Close Funding/Show Less returns through the same history entry.
    const previous=this.frames[this.index-1];
    if(previous && !previous.layer && previous.route === route) { this.back(); return; }
    const frame: Frame<T>={id:id(),route,value,scroll:{x:0,y:0,containers:[]}};
    this.frames=this.frames.slice(0,this.index+1);
    this.frames.push(frame);this.index++;
    window.history.pushState(this.state(frame), "");
    // Reset in the layout phase, allowing a caller's next-frame anchor scroll.
    window.scrollTo(0,0);
    for(const selector of [".cd-content", ".cd-shell", ".cd-sheet-body"]) {
      const element=document.querySelector<HTMLElement>(selector);
      if(element) {element.scrollTop=0;element.scrollLeft=0;}
    }
    frame.scroll=readScroll();
  }
  back = (): boolean => {
    if(!this.started) return false;
    if(this.pending || this.callbacks.blocked() || this.current()?.layer?.blocked()) return true;
    if(this.index<=0) return false;
    this.capture();this.pending=true;
    window.history.back();
    return true;
  };
  layer(close: () => void, blocked: () => boolean) {
    if(!this.started) return () => {};
    this.capture();
    const frame: Frame<T>={id:id(),route:this.current().route,value:this.current().value,scroll:readScroll(),layer:{close,blocked,active:true}};
    this.frames=this.frames.slice(0,this.index+1);this.frames.push(frame);this.index++;
    window.history.pushState(this.state(frame), "");
    return () => {
      if(!frame.layer?.active) return;
      frame.layer.active=false;
      if(this.started && this.current()===frame && !this.restoring) { this.pending=true;window.history.back(); }
    };
  }
}

export function useCustomerViewHistory<T>(options: {route: string; snapshot: T; restore: (value: T) => void; blocked: boolean; root?: {route: string; snapshot: T}}) {
  const latest=useRef(options);latest.current=options;
  const controller=useRef<ViewHistory<T> | null>(null);
  if(!controller.current) controller.current=new ViewHistory<T>({restore:value=>latest.current.restore(value),blocked:()=>latest.current.blocked});
  const history=controller.current;
  useLayoutEffect(()=>{history.start(latest.current.route,latest.current.snapshot,latest.current.root);return()=>history.stop();},[history]);
  useLayoutEffect(()=>{history.sync(options.route,options.snapshot);});
  return {back:history.back};
}

export function useCustomerBackLayer(open: boolean, onClose: () => void, blocked = false) {
  const latest=useRef({onClose,blocked});latest.current={onClose,blocked};
  useEffect(()=>{
    if(!open) return;
    let cancelled=false;
    let release: (()=>void) | undefined;
    // StrictMode's trial mount must not create an extra browser history entry.
    queueMicrotask(()=>{if(!cancelled) release=active?.layer(()=>latest.current.onClose(),()=>latest.current.blocked);});
    return()=>{cancelled=true;release?.();};
  },[open]);
}
